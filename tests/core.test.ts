import { describe, expect, it } from 'vitest';
import { HATS, TRAILS, WEAPONS } from '../src/data/cosmetics.ts';
import { DECOR_CATALOG } from '../src/data/decor.ts';
import { FISH_CATALOG } from '../src/data/fish.ts';
import { t, type I18nKey } from '../src/data/i18n.ts';
import { BOSS_BANTER_CH1, PROLOGUE_BEATS, VICTORY_STORY_CH1 } from '../src/data/story.ts';
import { evaluateAchievements } from '../src/systems/achievements.ts';
import { stepBoids, type Boid } from '../src/systems/boids.ts';
import { calculateAttackDamage, calculateEnergyRate, calculateMaxEnergy, workerUpgradeCost } from '../src/systems/combatMath.ts';
import {
  FIREFLY_BURR_PENALTY_SEC,
  catchFireflyAt,
  computeFireflySummary,
  createFireflyGame,
  stepFireflyGame,
  type FireflyTarget,
} from '../src/systems/fireflySim.ts';
import { createReelState, pickFishForSpot, rollFishWeight, stepReelMiniGame } from '../src/systems/fishingSim.ts';
import {
  addCaughtFish,
  applyFireflyResult,
  buyOrEquipCosmetic,
  buyOrToggleDecor,
  collectGrassSecret,
  createInitialGameState,
  feedFishToCat,
  getCatCombatStats,
  movePlacedDecor,
  petCat,
  recruitCat,
  sellAllFish,
  xpNeededForLevel,
} from '../src/systems/gameState.ts';
import { createGrassTuft, stepGrassTufts } from '../src/systems/grassPhysics.ts';
import {
  DEFAULT_SECRET_LIFE,
  MIN_SECRET_SPACING,
  spawnGrassSecret,
  stepGrassSecrets,
  tryCollectGrassSecret,
} from '../src/systems/grassSecrets.ts';
import { deserializeState, serializeState } from '../src/systems/saveSystem.ts';
import {
  WEATHER_ORDER,
  createWeatherDrops,
  getWeatherLabel,
  getWeatherMist,
  getWeatherWindMultiplier,
  nextWeather,
  stepWeatherDrops,
} from '../src/systems/weather.ts';

describe('GameState & Economy', () => {
  it('initializes with starter Mochi wearing knight helmet & sword', () => {
    const s = createInitialGameState();
    expect(s.ownedCats).toEqual(['mochi']);
    expect(s.cats.mochi.hatId).toBe('knight_helm');
    expect(s.cats.mochi.weaponId).toBe('knight_sword');
    const st = getCatCombatStats(s.cats.mochi);
    expect(st.maxHp).toBeGreaterThan(110);
    expect(st.atk).toBeGreaterThan(16);
  });

  it('pets cats, increases bond/mood, and awards achievement', () => {
    const s = createInitialGameState();
    petCat(s, 'mochi');
    expect(s.stats.totalPets).toBe(1);
    const unlocked = evaluateAchievements(s);
    expect(unlocked.some((a) => a.id === 'first_pet')).toBe(true);
  });

  it('catches fish, updates Fishdex records, feeds to level up, and sells remainder', () => {
    const s = createInitialGameState();
    const c1 = addCaughtFish(s, 'tuna', 12.5);
    expect(c1.isNewSpecies).toBe(true);
    expect(c1.isNewRecord).toBe(true);
    const c2 = addCaughtFish(s, 'tuna', 18.2);
    expect(c2.isNewSpecies).toBe(false);
    expect(c2.isNewRecord).toBe(true);
    expect(s.fishDex.tuna.bestWeight).toBe(18.2);

    const fed = feedFishToCat(s, 'mochi', 'tuna');
    expect(fed.ok).toBe(true);
    expect(fed.leveledUp).toBe(true);
    expect(s.cats.mochi.level).toBeGreaterThanOrEqual(2);
    expect(xpNeededForLevel(2)).toBeGreaterThan(xpNeededForLevel(1));

    const coinsBefore = s.coins;
    const sold = sellAllFish(s);
    expect(sold.count).toBe(2); // 1 starter sardine + 1 remaining tuna
    expect(s.coins).toBe(coinsBefore + sold.coinsEarned);
  });

  it('buys cosmetics & recruits cats while enforcing coin balance', () => {
    const s = createInitialGameState();
    s.coins = 10;
    expect(recruitCat(s, 'sesame')).toBe(false);
    s.coins = 500;
    expect(recruitCat(s, 'sesame')).toBe(true);
    expect(s.ownedCats).toContain('sesame');

    const buy = buyOrEquipCosmetic(s, 'mochi', 'hat', 'frog_hood');
    expect(buy).toEqual({ ok: true, bought: true });
    expect(s.cats.mochi.hatId).toBe('frog_hood');
    const reEquip = buyOrEquipCosmetic(s, 'mochi', 'hat', 'frog_hood');
    expect(reEquip).toEqual({ ok: true, bought: false });
  });
});

describe('SaveSystem', () => {
  it('round-trips serialized state and safely recovers from corrupt JSON', () => {
    const s = createInitialGameState();
    s.coins = 777;
    s.clearedStages.push('ch1_1');
    const restored = deserializeState(serializeState(s));
    expect(restored.coins).toBe(777);
    expect(restored.clearedStages).toEqual(['ch1_1']);

    const fallback = deserializeState('{broken json');
    expect(fallback.ownedCats).toEqual(['mochi']);
    expect(fallback.coins).toBe(65);
  });

  it('migrates legacy paper_lantern decor ids to lantern in ownedDecor and placedDecor', () => {
    const legacyRaw = JSON.stringify({
      coins: 120,
      ownedDecor: ['paper_lantern', 'cushion'],
      placedDecor: [
        { id: 'paper_lantern', x: 240, y: 120 },
        { id: 'cushion', x: 186, y: 174 },
      ],
    });
    const migrated = deserializeState(legacyRaw);
    expect(migrated.ownedDecor).toContain('lantern');
    expect(migrated.ownedDecor).toContain('cushion');
    expect(migrated.ownedDecor).not.toContain('paper_lantern');
    expect(migrated.ownedDecor.filter((d) => d === 'lantern')).toHaveLength(1);
    expect(migrated.placedDecor).toEqual([
      { id: 'lantern', x: 240, y: 120 },
      { id: 'cushion', x: 186, y: 174 },
    ]);
  });
});

describe('Boids Simulation', () => {
  it('keeps birds/fish moving smoothly within bounds with wrapX', () => {
    const boids: Boid[] = [
      { id: 0, x: 475, y: 80, vx: 30, vy: 0, maxSpeed: 34, phase: 0 },
      { id: 1, x: 476, y: 81, vx: 28, vy: 1, maxSpeed: 34, phase: 1 },
    ];
    for (let i = 0; i < 30; i++) {
      stepBoids(
        boids,
        { minX: 0, maxX: 480, minY: 20, maxY: 120, wrapX: true },
        {
          neighborRadius: 40,
          separationRadius: 12,
          separationWeight: 40,
          alignmentWeight: 1.5,
          cohesionWeight: 0.6,
          boundsMargin: 10,
          boundsTurnForce: 30,
          verticalDamping: 0.8,
        },
        0.03,
      );
    }
    expect(boids[0].x).toBeGreaterThanOrEqual(-12);
    expect(boids[0].x).toBeLessThanOrEqual(492);
    expect(boids[0].y).toBeGreaterThanOrEqual(20);
    expect(boids[0].y).toBeLessThanOrEqual(120);
  });
});

describe('Interactive Tall Grass Physics', () => {
  it('bends tufts and fires rustle callback when a cat walks through', () => {
    const tuft = createGrassTuft(100, 100, 0);
    const rustles = stepGrassTufts(
      [tuft],
      [{ x: 96, y: 100, vx: 60, vy: 0, radius: 18 }],
      1.0,
      0.03,
    );
    expect(rustles).toBe(1);
    expect(tuft.lean).toBeGreaterThan(0);
    expect(tuft.trample).toBeGreaterThan(0);
  });

  it('scales ambient grass sway lean with windMultiplier (breeze > clear)', () => {
    const clearTuft = createGrassTuft(120, 140, 1);
    const breezeTuft = createGrassTuft(120, 140, 1);
    const clearWind = getWeatherWindMultiplier('clear');
    const breezeWind = getWeatherWindMultiplier('breeze');
    expect(breezeWind).toBeGreaterThan(clearWind);

    let maxClearLean = 0;
    let maxBreezeLean = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 240; i++) {
      const timeSec = i * dt;
      stepGrassTufts([clearTuft], [], timeSec, dt, undefined, clearWind);
      stepGrassTufts([breezeTuft], [], timeSec, dt, undefined, breezeWind);
      maxClearLean = Math.max(maxClearLean, Math.abs(clearTuft.lean));
      maxBreezeLean = Math.max(maxBreezeLean, Math.abs(breezeTuft.lean));
    }

    expect(maxClearLean).toBeGreaterThan(0.5);
    expect(maxBreezeLean).toBeGreaterThan(maxClearLean * 1.5);
  });
});

describe('Weather System', () => {
  it('cycles through all weather modes in order and wraps back to clear', () => {
    expect(WEATHER_ORDER).toEqual(['clear', 'breeze', 'petals', 'drizzle']);
    expect(nextWeather('clear')).toBe('breeze');
    expect(nextWeather('breeze')).toBe('petals');
    expect(nextWeather('petals')).toBe('drizzle');
    expect(nextWeather('drizzle')).toBe('clear');
  });

  it('returns wind multipliers, EN/VI labels, mist opacity, and drop counts', () => {
    expect(getWeatherWindMultiplier('clear')).toBe(1.0);
    expect(getWeatherWindMultiplier('breeze')).toBeGreaterThan(getWeatherWindMultiplier('petals'));
    expect(getWeatherWindMultiplier('petals')).toBeGreaterThan(getWeatherWindMultiplier('drizzle'));
    expect(getWeatherWindMultiplier('drizzle')).toBeGreaterThan(getWeatherWindMultiplier('clear'));

    expect(getWeatherMist('clear')).toBe(0);
    expect(getWeatherMist('breeze')).toBe(0);
    expect(getWeatherMist('petals')).toBe(0);
    expect(getWeatherMist('drizzle')).toBeGreaterThan(0);

    const enLabels = new Set<string>();
    const viLabels = new Set<string>();
    for (const kind of WEATHER_ORDER) {
      const en = getWeatherLabel(kind, 'en');
      const vi = getWeatherLabel(kind, 'vi');
      expect(en.trim().length).toBeGreaterThan(0);
      expect(vi.trim().length).toBeGreaterThan(0);
      enLabels.add(en);
      viLabels.add(vi);
    }
    expect(enLabels.size).toBe(WEATHER_ORDER.length);
    expect(viLabels.size).toBe(WEATHER_ORDER.length);

    const rng = () => 0.5;
    expect(createWeatherDrops('clear', 480, 270, rng)).toHaveLength(10);
    expect(createWeatherDrops('breeze', 480, 270, rng)).toHaveLength(18);
    expect(createWeatherDrops('petals', 480, 270, rng)).toHaveLength(22);
    const drizzleDrops = createWeatherDrops('drizzle', 480, 270, rng);
    expect(drizzleDrops).toHaveLength(52);
    expect(drizzleDrops.every((d) => d.kind === 'drizzle')).toBe(true);
  });

  it('fires onSurfaceHit callbacks when drizzle drops land inside viewport bounds', () => {
    let seed = 0.25;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    const width = 480;
    const height = 270;
    const drops = createWeatherDrops('drizzle', width, height, rng);
    const hits: Array<{ x: number; y: number }> = [];

    for (let i = 0; i < 40; i++) {
      stepWeatherDrops(drops, 'drizzle', width, height, 0.05, (x, y) => hits.push({ x, y }), rng);
    }

    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) {
      expect(h.x).toBeGreaterThanOrEqual(0);
      expect(h.x).toBeLessThanOrEqual(width);
      expect(h.y).toBeGreaterThanOrEqual(0);
      expect(h.y).toBeLessThanOrEqual(height);
    }

    // Non-drizzle modes should not fire raindrop surface hit callbacks
    const petalDrops = createWeatherDrops('petals', width, height, rng);
    let petalHits = 0;
    for (let i = 0; i < 20; i++) {
      stepWeatherDrops(petalDrops, 'petals', width, height, 0.05, () => petalHits++, rng);
    }
    expect(petalHits).toBe(0);
  });
});

describe('Localization & Story Data', () => {
  it('provides non-empty EN and VI translations for new UI, weather, and story keys', () => {
    const sampleKeys: readonly I18nKey[] = [
      'hatsArmor',
      'weapons',
      'auraTrails',
      'biteAlert',
      'reelHoldHint',
      'newSpecies',
      'bossIncoming',
      'firstClear',
      'weather',
      'weatherClear',
      'weatherBreeze',
      'weatherPetals',
      'weatherDrizzle',
      'prologueHeader',
      'storyTitle',
      'pressContinue',
      'replayStory',
      'confirmReset',
    ];
    for (const k of sampleKeys) {
      expect(t('en', k).trim().length).toBeGreaterThan(0);
      expect(t('vi', k).trim().length).toBeGreaterThan(0);
    }
  });

  it('validates 6 prologue beats, boss banter, and chapter 1 epilogue portrait frames (0..7)', () => {
    expect(PROLOGUE_BEATS).toHaveLength(6);
    expect(BOSS_BANTER_CH1.length).toBeGreaterThanOrEqual(2);
    expect(VICTORY_STORY_CH1.length).toBeGreaterThanOrEqual(2);

    const allBeats = [...PROLOGUE_BEATS, ...BOSS_BANTER_CH1, ...VICTORY_STORY_CH1];
    for (const beat of allBeats) {
      expect(Number.isInteger(beat.portraitFrame)).toBe(true);
      expect(beat.portraitFrame).toBeGreaterThanOrEqual(0);
      expect(beat.portraitFrame).toBeLessThanOrEqual(7);
      expect(beat.speaker.trim().length).toBeGreaterThan(0);
      expect(beat.speakerVi.trim().length).toBeGreaterThan(0);
      expect(beat.text.trim().length).toBeGreaterThan(0);
      expect(beat.textVi.trim().length).toBeGreaterThan(0);
    }
  });

  it('includes non-empty flavorVi and nameVi on every fish and cosmetic item', () => {
    expect(FISH_CATALOG.length).toBeGreaterThan(0);
    for (const fish of FISH_CATALOG) {
      expect(fish.nameVi.trim().length, `fish ${fish.id} nameVi`).toBeGreaterThan(0);
      expect(fish.flavorVi.trim().length, `fish ${fish.id} flavorVi`).toBeGreaterThan(0);
    }
    for (const item of [...HATS, ...WEAPONS, ...TRAILS]) {
      expect(item.nameVi.trim().length, `cosmetic ${item.id} nameVi`).toBeGreaterThan(0);
      expect(item.flavorVi.trim().length, `cosmetic ${item.id} flavorVi`).toBeGreaterThan(0);
    }
  });
});

describe('Fishing & Combat Math', () => {
  it('picks spot-valid fish and resolves reel mini-game to caught when centered', () => {
    const fish = pickFishForSpot('harbor', 0.1, () => 0.42);
    expect(fish.spots).toContain('harbor');
    const w = rollFishWeight(fish, true, () => 0.5);
    expect(w).toBeGreaterThanOrEqual(fish.minWeight);
    expect(w).toBeLessThanOrEqual(fish.maxWeight);

    const rs = createReelState(0.4);
    for (let i = 0; i < 200 && rs.status === 'active'; i++) {
      const hold = rs.barPos < rs.fishPos;
      stepReelMiniGame(rs, hold, 0.4, 0.03, () => 0.5);
    }
    expect(rs.status).toBe('caught');
  });

  it('scales combat damage and worker energy cleanly', () => {
    const normal = calculateAttackDamage(20, 0, false, () => 0.5);
    const crit = calculateAttackDamage(20, 1, false, () => 0.5);
    expect(crit.isCrit).toBe(true);
    expect(crit.amount).toBeGreaterThan(normal.amount);
    expect(calculateEnergyRate(3)).toBeGreaterThan(calculateEnergyRate(1));
    expect(calculateMaxEnergy(3)).toBeGreaterThan(calculateMaxEnergy(1));
    expect(workerUpgradeCost(2)).toBeGreaterThan(workerUpgradeCost(1));
  });
});

describe('Dusk Firefly Mini-Game Simulation', () => {
  it('initializes, spawns targets via stepFireflyGame, and finishes at timeLeft 0', () => {
    const game = createFireflyGame(10);
    expect(game.timeLeft).toBe(10);
    expect(game.duration).toBe(10);
    expect(game.finished).toBe(false);
    expect(game.targets).toHaveLength(0);

    let seed = 13;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    stepFireflyGame(game, 0.6, rng);
    expect(game.targets.length).toBeGreaterThan(0);
    expect(game.finished).toBe(false);

    // Step until timer expires
    for (let i = 0; i < 20 && !game.finished; i++) {
      stepFireflyGame(game, 0.6, rng);
    }
    expect(game.finished).toBe(true);
    expect(game.timeLeft).toBe(0);
  });

  it('scores firefly/leaf/moon_moth with combo bonus and penalizes burr hazards', () => {
    const game = createFireflyGame(30);
    const makeTarget = (
      id: number,
      kind: FireflyTarget['kind'],
      x: number,
      y: number,
      points: number,
      coins: number,
    ): FireflyTarget => ({
      id,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: 10,
      phase: 0,
      points,
      coins,
      life: 5,
      maxLife: 5,
    });

    game.targets.push(
      makeTarget(1, 'firefly', 100, 100, 1, 2),
      makeTarget(2, 'leaf', 160, 100, 2, 4),
      makeTarget(3, 'firefly', 220, 100, 1, 2),
      makeTarget(4, 'moon_moth', 280, 100, 4, 9),
      makeTarget(5, 'burr', 340, 100, 0, 0),
    );

    const r1 = catchFireflyAt(game, 100, 100);
    expect(r1.isHazard).toBe(false);
    expect(r1.pointsDelta).toBe(1);
    expect(r1.coinsDelta).toBe(2);

    const r2 = catchFireflyAt(game, 160, 100);
    expect(r2.pointsDelta).toBe(2);
    expect(r2.coinsDelta).toBe(4);

    const r3 = catchFireflyAt(game, 220, 100);
    expect(r3.pointsDelta).toBe(1);

    // 4th consecutive catch awards comboBonus = Math.floor(4 / 4) = +1
    const r4 = catchFireflyAt(game, 280, 100);
    expect(r4.hit?.kind).toBe('moon_moth');
    expect(r4.pointsDelta).toBe(5); // 4 base + 1 combo bonus
    expect(r4.coinsDelta).toBe(9);
    expect(game.combo).toBe(4);
    expect(game.maxCombo).toBe(4);
    expect(game.score).toBe(9);
    expect(game.coinsEarned).toBe(17);

    // Hazard burr deducts 2s and resets active combo while preserving maxCombo
    const timeBefore = game.timeLeft;
    const r5 = catchFireflyAt(game, 340, 100);
    expect(r5.isHazard).toBe(true);
    expect(r5.pointsDelta).toBe(0);
    expect(r5.coinsDelta).toBe(0);
    expect(game.combo).toBe(0);
    expect(game.maxCombo).toBe(4);
    expect(game.timeLeft).toBe(timeBefore - FIREFLY_BURR_PENALTY_SEC);
  });

  it('computes S/A/B/C rank tiers, bonus coins, and isNewBest accurately', () => {
    const g = createFireflyGame(30);
    g.coinsEarned = 10;

    g.score = 5;
    expect(computeFireflySummary(g, 5)).toEqual({ finalCoins: 12, isNewBest: false, rank: 'C' });

    g.score = 10;
    expect(computeFireflySummary(g, 9)).toEqual({ finalCoins: 18, isNewBest: true, rank: 'B' });

    g.score = 18;
    expect(computeFireflySummary(g, 20)).toEqual({ finalCoins: 26, isNewBest: false, rank: 'A' });

    g.score = 28;
    expect(computeFireflySummary(g, 20)).toEqual({ finalCoins: 38, isNewBest: true, rank: 'S' });
  });
});

describe('Tall Grass Secrets', () => {
  it('enforces 26px min spacing, collects matching secret, and expires elapsed secrets', () => {
    expect(MIN_SECRET_SPACING).toBe(26);
    const candidates = [
      { x: 100, y: 100 },
      { x: 115, y: 105 }, // ~15.8px away -> blocked
      { x: 140, y: 100 }, // 40px away -> allowed
    ];

    const first = spawnGrassSecret(1, [candidates[0]], [], () => 0.2);
    expect(first).not.toBeNull();
    expect(first!.kind).toBe('coin');
    expect(first!.life).toBe(DEFAULT_SECRET_LIFE);

    // Too close candidate cannot spawn
    const blocked = spawnGrassSecret(2, [candidates[1]], [first!], () => 0.2);
    expect(blocked).toBeNull();

    // Candidate >= 26px away spawns cleanly
    const second = spawnGrassSecret(2, candidates, [first!], () => 0.7);
    expect(second).not.toBeNull();
    expect(second!.x).toBe(140);
    expect(second!.kind).toBe('beetle');

    const active = [first!, second!];
    expect(tryCollectGrassSecret(active, 300, 300)).toBeNull();
    const collected = tryCollectGrassSecret(active, 106, 100);
    expect(collected?.id).toBe(1);
    expect(active).toHaveLength(1);

    // Expire remaining secret when lifetime elapses
    expect(stepGrassSecrets(active, DEFAULT_SECRET_LIFE - 1)).toBe(0);
    expect(active).toHaveLength(1);
    expect(stepGrassSecrets(active, 2)).toBe(1);
    expect(active).toHaveLength(0);
  });
});

describe('Garden Decor Catalog & Sprint 3 Achievements', () => {
  it('validates 8 decor items with unique frames 0..7, EN/VI text, and spots outside pond ellipse', () => {
    expect(DECOR_CATALOG).toHaveLength(8);
    const frames = new Set<number>();
    const pondCx = 332;
    const pondCy = 148;
    const pondRx = 82;
    const pondRy = 46;

    for (const d of DECOR_CATALOG) {
      expect(Number.isInteger(d.frame)).toBe(true);
      expect(d.frame).toBeGreaterThanOrEqual(0);
      expect(d.frame).toBeLessThanOrEqual(7);
      frames.add(d.frame);

      expect(d.name.trim().length, `decor ${d.id} name`).toBeGreaterThan(0);
      expect(d.nameVi.trim().length, `decor ${d.id} nameVi`).toBeGreaterThan(0);
      expect(d.flavor.trim().length, `decor ${d.id} flavor`).toBeGreaterThan(0);
      expect(d.flavorVi.trim().length, `decor ${d.id} flavorVi`).toBeGreaterThan(0);

      const normDistSq =
        Math.pow((d.slotX - pondCx) / pondRx, 2) + Math.pow((d.slotY - pondCy) / pondRy, 2);
      expect(normDistSq, `decor ${d.id} outside pond`).toBeGreaterThan(1);
    }
    expect(frames.size).toBe(8);
  });

  it('buys, toggles, moves decor and unlocks decor_cozy, grass_explorer, and firefly_ace', () => {
    const s = createInitialGameState();
    s.coins = 10;
    expect(buyOrToggleDecor(s, 'cushion', 45, 186, 174)).toEqual({
      ok: false,
      bought: false,
      placed: false,
    });

    s.coins = 200;
    expect(buyOrToggleDecor(s, 'cushion', 45, 186, 174)).toEqual({
      ok: true,
      bought: true,
      placed: true,
    });
    expect(s.coins).toBe(155);
    expect(s.ownedDecor).toContain('cushion');

    // Move placed decor rounds coordinates
    expect(movePlacedDecor(s, 'cushion', 192.6, 178.4)).toBe(true);
    expect(s.placedDecor.find((p) => p.id === 'cushion')).toEqual({ id: 'cushion', x: 193, y: 178 });
    expect(movePlacedDecor(s, 'nonexistent', 10, 10)).toBe(false);

    // Achievement decor_cozy unlocked when >=2 owned & >=1 placed
    const unlockedDecor = evaluateAchievements(s);
    expect(unlockedDecor.some((a) => a.id === 'decor_cozy')).toBe(true);

    // Toggle off & back on without charging coins again
    const coinsBeforeToggle = s.coins;
    expect(buyOrToggleDecor(s, 'cushion', 45, 186, 174)).toEqual({
      ok: true,
      bought: false,
      placed: false,
    });
    expect(buyOrToggleDecor(s, 'cushion', 45, 186, 174)).toEqual({
      ok: true,
      bought: false,
      placed: true,
    });
    expect(s.coins).toBe(coinsBeforeToggle);

    // 3 grass secrets unlock grass_explorer
    collectGrassSecret(s, 10);
    collectGrassSecret(s, 12);
    collectGrassSecret(s, 15);
    const unlockedGrass = evaluateAchievements(s);
    expect(unlockedGrass.some((a) => a.id === 'grass_explorer')).toBe(true);

    // Score 18+ unlocks firefly_ace
    expect(applyFireflyResult(s, 21, 30, 5)).toBe(true);
    expect(applyFireflyResult(s, 15, 10, 2)).toBe(false);
    const unlockedFirefly = evaluateAchievements(s);
    expect(unlockedFirefly.some((a) => a.id === 'firefly_ace')).toBe(true);
  });
});
