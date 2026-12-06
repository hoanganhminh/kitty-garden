import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SoundEngine } from '../src/audio/SoundEngine.ts';
import { platform } from '../src/platform/PlatformAdapter.ts';
import { mobileBridge } from '../src/systems/mobileBridge.ts';
import {
  COTTAGE_FLOOR_MAX_X,
  COTTAGE_FLOOR_MAX_Y,
  COTTAGE_FLOOR_MIN_X,
  COTTAGE_FLOOR_MIN_Y,
  COTTAGE_WALL_MAX_X,
  COTTAGE_WALL_MAX_Y,
  COTTAGE_WALL_MIN_X,
  COTTAGE_WALL_MIN_Y,
  FLOORINGS,
  FURNITURE_CATALOG,
  FURNITURE_MAP,
  RUGS,
  WALLPAPERS,
  buyOrSelectSurface,
  buyOrToggleFurniture,
  clampFurniturePosition,
  computeCottageCozyScore,
  createDefaultCottageState,
  movePlacedFurniture,
  sanitizeCottageState,
  togglePlacedFurnitureFlip,
} from '../src/systems/cottageLayout.ts';
import {
  computePortraitStageLayout,
  isLandscapePhoneViewport,
  isPortraitViewport,
  togglePortraitFrameMode,
} from '../src/systems/viewportLayout.ts';
import {
  CAMPAIGN_MAP_NODES,
  SANCTUARY_LANDMARKS,
  getChapterProgress,
  getFishingSpotProgress,
  getFrontierChapter,
  projectWorldToMap,
  unprojectMapToWorld,
} from '../src/systems/worldMap.ts';
import { ACHIEVEMENTS } from '../src/data/achievements.ts';
import {
  CAVERN_PROP_FRAME,
  ORE_DEFS,
  PICKAXE_DEFS,
  RELIC_CATALOG,
  computeRelicPerks,
} from '../src/data/relics.ts';
import {
  MOLE_TIPS,
  SPRING_HEAL_AMOUNT,
  applyNodeSwing,
  buyOrEquipPickaxe,
  createDefaultCavernState,
  createExpeditionState,
  descendCavernFloor,
  evaluateSwingTiming,
  generateCavernRoom,
  getMaxCavernStamina,
  interactCavernCameo,
  previewOreSellValue,
  sanitizeCavernState,
  sellAllCavernOres,
  useCrystalSpring,
} from '../src/systems/cavernSim.ts';
import {
  BONSAI_SPECIES,
  MAX_BONSAI_TROPHIES,
  buyOrSelectBonsaiSpecies,
  createBonsaiSession,
  createDefaultBonsaiState,
  finalizeBonsaiSession,
  mistBonsaiCanopy,
  sanitizeBonsaiState,
  snipBonsaiTwig,
} from '../src/systems/bonsaiSim.ts';
import {
  BOAT_SKINS,
  COURSE_LENGTH,
  REGATTA_PROP_FRAME,
  applyRegattaResult,
  buyOrSelectBoat,
  computeRegattaRank,
  createDefaultRegattaState,
  createRegattaRun,
  generateRegattaCourse,
  sanitizeRegattaState,
  stepRegattaRun,
} from '../src/systems/regattaSim.ts';
import {
  FESTIVALS,
  FESTIVAL_PROP_FRAME,
  createDefaultFestivalState,
  getSuggestedFestival,
  hostSanctuaryFestival,
  isValidFestival,
  sanitizeFestivalState,
} from '../src/systems/festivals.ts';
import {
  KITTEN_COATS,
  KITTEN_TRAITS,
  MAX_ADOPTED_KITTENS,
  PRESET_KITTEN_NAMES,
  adoptKitten,
  computeKittenPerks,
  createDefaultNurseryState,
  feedNurseryMilkBowl,
  getKittenFrame,
  inheritKittenCoat,
  petAdoptedKitten,
  sanitizeNurseryState,
} from '../src/systems/kittenTraits.ts';
import {
  MAX_SCRAPBOOK_PHOTOS,
  MAX_THUMB_CHARS,
  PHOTO_FILTERS,
  PHOTO_FRAMES,
  PHOTO_STICKERS,
  PRESET_CAPTIONS,
  addScrapbookEntry,
  clampStickerPos,
  createDefaultScrapbookState,
  deleteScrapbookEntry,
  sanitizeScrapbookState,
  toggleScrapbookPin,
} from '../src/systems/scrapbook.ts';
import { GamepadPoller, applyAxisDeadzone } from '../src/systems/gamepadInput.ts';
import { CAPTAIN_TITLES, computePrestigeSummary, formatStars, getCatPrestigeStars } from '../src/systems/prestige.ts';
import {
  ARENA_MODIFIERS,
  aggregateArenaModifiers,
  createDefaultWeeklyArenaState,
  evaluateArenaMedal,
  getIsoWeekKey,
  getWeeklyChallenge,
  recordWeeklyArenaScore,
  sanitizeWeeklyArenaState,
} from '../src/systems/weeklyArena.ts';
import { BENTO_CATALOG } from '../src/data/bento.ts';
import { CAT_BREEDS, pickCatBark, type CatBarkContext } from '../src/data/cats.ts';
import { HATS, HAT_MAP, SEASONAL_HAT_IDS, TRAILS, WEAPONS, WEAPON_MAP } from '../src/data/cosmetics.ts';
import { DECOR_CATALOG, DECOR_FRAME_MAP, DECOR_MAP, type DecorCategory } from '../src/data/decor.ts';
import { BAITS, FISH_CATALOG, FISH_MAP, FISHING_SPOTS, RODS } from '../src/data/fish.ts';
import { t, type I18nKey } from '../src/data/i18n.ts';
import { CHAPTERS, ENEMIES, STAGES } from '../src/data/stages.ts';
import {
  BOSS_BANTER_BY_CHAPTER,
  BOSS_BANTER_CH1,
  CH2_AQUEDUCT_BEATS,
  CH3_HARBOR_BEATS,
  CH4_SAKURA_BEATS,
  CH6_VOLCANO_BEATS,
  CH7_GLACIER_BEATS,
  CH8_STARLIGHT_BEATS,
  CH9_CORAL_BEATS,
  CH10_SKY_BEATS,
  ENDING_FEAST_BEATS,
  PROLOGUE_BEATS,
  VICTORY_STORY_CH1,
  type StoryArtKey,
} from '../src/data/story.ts';
import { evaluateAchievements } from '../src/systems/achievements.ts';
import { SEASON_MAP, SEASON_ORDER, isValidSeason, nextSeason, type SeasonId } from '../src/systems/seasons.ts';
import {
  AMBIENT_CHANNELS,
  JUKEBOX_TRACKS,
  countActiveAmbient,
  defaultAmbientMix,
  getJukeboxTrack,
  isValidJukeboxTrack,
  nextJukeboxTrack,
  sanitizeAmbientMix,
  type JukeboxTrackId,
} from '../src/systems/jukebox.ts';
import { ObjectPool } from '../src/systems/objectPool.ts';
import { stepBoids, type Boid } from '../src/systems/boids.ts';
import {
  BOSS_RUSH_ORDER,
  SNACK_ENERGY_BONUS,
  SNACK_HERO_HEAL_PCT,
  SNACK_WAGON_HEAL_PCT,
  advanceBossRush,
  computeBossRushRewards,
  createBossRushState,
  formatRushTime,
  getCurrentRushEntry,
} from '../src/systems/bossRushSim.ts';
import {
  GARDEN_ZONES,
  SANCTUARY_H,
  SANCTUARY_W,
  VIEW_H,
  VIEW_W,
  ZOOM_LEVELS,
  canTriggerInteract,
  computeDeadzoneFollow,
  computeZoomScroll,
  getZoneAtPoint,
  nextGardenZone,
  nextZoomLevel,
  stepZoomByWheel,
} from '../src/systems/cameraZoom.ts';
import {
  applyChillSpeed,
  applyEnemyArmor,
  applyKnockbackResist,
  buildEndlessWave,
  calculateAttackDamage,
  calculateCannonDamage,
  calculateEnergyRate,
  calculateMaxEnergy,
  computeEndlessCoins,
  workerUpgradeCost,
} from '../src/systems/combatMath.ts';
import {
  DAILY_QUEST_POOL,
  claimQuestReward,
  countClaimableQuests,
  createDailyQuestBoard,
  getQuestProgress,
  getTodayKey,
  type QuestMetric,
} from '../src/systems/dailyQuests.ts';
import {
  FIREFLY_BURR_PENALTY_SEC,
  catchFireflyAt,
  computeFireflySummary,
  createFireflyGame,
  stepFireflyGame,
  type FireflyTarget,
} from '../src/systems/fireflySim.ts';
import {
  computeCatchValues,
  computeSizeCrown,
  createReelState,
  openSunkenTreasure,
  pickFishForSpot,
  rollFishWeight,
  rollShinyVariant,
  rollTreasureHook,
  stepReelMiniGame,
} from '../src/systems/fishingSim.ts';
import {
  DECOR_MAX_X,
  DECOR_MAX_Y,
  DECOR_MIN_X,
  DECOR_MIN_Y,
  MAX_SQUAD_DECK,
  addCaughtFish,
  applyBossRushResult,
  applyDeckPreset,
  applyFireflyResult,
  applyLilyHopResult,
  applyTreasureLoot,
  buyBaitPack,
  buyOrEquipCosmetic,
  buyOrEquipRod,
  buyOrToggleDecor,
  collectGrassSecret,
  consumeActiveBait,
  createInitialGameState,
  feedFishToCat,
  getCatCombatStats,
  getEffectiveBattleDeck,
  getFishingLuckBonus,
  getSanctuaryPassiveBonuses,
  movePlacedDecor,
  petCat,
  recruitCat,
  sellAllFish,
  toggleDeckCat,
  togglePlacedDecorFlip,
  xpNeededForLevel,
} from '../src/systems/gameState.ts';
import { createGrassTuft, stepGrassTufts } from '../src/systems/grassPhysics.ts';
import {
  LILY_LANES,
  LILY_MAX_TIME,
  LILY_PLAY_LEFT,
  LILY_PLAY_RIGHT,
  LILY_START_LIVES,
  LILY_STEP_X,
  computeLilyRank,
  computeLilyRewards,
  createLilyHopState,
  stepLilyHop,
  tryHop,
} from '../src/systems/lilyHopSim.ts';
import {
  PAIR_BONDS,
  areBondedPair,
  combinePairBondBonuses,
  getActivePairBonds,
  getBondsForBreed,
} from '../src/systems/pairBonds.ts';
import {
  DEFAULT_SECRET_LIFE,
  MIN_SECRET_SPACING,
  spawnGrassSecret,
  stepGrassSecrets,
  tryCollectGrassSecret,
} from '../src/systems/grassSecrets.ts';
import {
  buildBentoFromGrill,
  createGrillState,
  stepGrillState,
  triggerGrillFlip,
} from '../src/systems/grillSim.ts';
import { deserializeState, serializeState } from '../src/systems/saveSystem.ts';
import { store } from '../src/systems/store.ts';
import {
  computeJoystickVector,
  computePanFocus,
  computePinchZoomTarget,
  nextTouchMode,
  shouldShowTouchControls,
} from '../src/systems/touchInput.ts';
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
  it('validates 24 decor items with unique sheet:frame indices, EN/VI text, and spots outside pond ellipse', () => {
    expect(DECOR_CATALOG).toHaveLength(24);
    const sheetFrames = new Set<string>();
    const pondCx = 332;
    const pondCy = 148;
    const pondRx = 82;
    const pondRy = 46;

    for (const d of DECOR_CATALOG) {
      expect(Number.isInteger(d.frame)).toBe(true);
      expect(d.frame).toBeGreaterThanOrEqual(0);
      const maxFrame = d.sheet === 'decor' ? 7 : 15;
      expect(d.frame, `decor ${d.id} frame <= ${maxFrame}`).toBeLessThanOrEqual(maxFrame);
      sheetFrames.add(`${d.sheet}:${d.frame}`);

      expect(d.name.trim().length, `decor ${d.id} name`).toBeGreaterThan(0);
      expect(d.nameVi.trim().length, `decor ${d.id} nameVi`).toBeGreaterThan(0);
      expect(d.flavor.trim().length, `decor ${d.id} flavor`).toBeGreaterThan(0);
      expect(d.flavorVi.trim().length, `decor ${d.id} flavorVi`).toBeGreaterThan(0);

      const normDistSq =
        Math.pow((d.slotX - pondCx) / pondRx, 2) + Math.pow((d.slotY - pondCy) / pondRy, 2);
      expect(normDistSq, `decor ${d.id} outside pond`).toBeGreaterThan(1);
    }
    expect(sheetFrames.size).toBe(24);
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

describe('Fishing Expansion (Biomes, Gear, Variants, Treasure & Achievements)', () => {
  it('defines 8 fishing biomes and 40 unique species with >= 5 species per biome', () => {
    expect(FISHING_SPOTS.map((s) => s.id)).toEqual([
      'harbor',
      'pond',
      'sakura',
      'lagoon',
      'moat',
      'reef',
      'glacier',
      'volcano',
    ]);
    expect(FISH_CATALOG).toHaveLength(40);

    const ids = new Set<string>();
    for (const fish of FISH_CATALOG) {
      ids.add(fish.id);
      expect(fish.name.trim().length, `${fish.id} name`).toBeGreaterThan(0);
      expect(fish.nameVi.trim().length, `${fish.id} nameVi`).toBeGreaterThan(0);
      expect(fish.flavor.trim().length, `${fish.id} flavor`).toBeGreaterThan(0);
      expect(fish.flavorVi.trim().length, `${fish.id} flavorVi`).toBeGreaterThan(0);
      expect(fish.frame).toBeGreaterThanOrEqual(0);
      const maxFrame = fish.sheet === 'fish_sheet_3' ? 15 : 11;
      expect(fish.frame, `${fish.id} frame <= ${maxFrame}`).toBeLessThanOrEqual(maxFrame);
    }
    expect(ids.size).toBe(40);

    for (const spot of FISHING_SPOTS) {
      const count = FISH_CATALOG.filter((f) => f.spots.includes(spot.id)).length;
      expect(count, `biome ${spot.id} species count`).toBeGreaterThanOrEqual(5);
    }
  });

  it('validates 5 rods & 4 baits, gear economy helpers, and saveSystem round-trip', () => {
    expect(RODS).toHaveLength(5);
    expect(BAITS).toHaveLength(4);
    for (let i = 1; i < RODS.length; i++) {
      expect(RODS[i].cost).toBeGreaterThan(RODS[i - 1].cost);
      expect(RODS[i].barBonus).toBeGreaterThan(RODS[i - 1].barBonus);
      expect(RODS[i].luckBonus).toBeGreaterThan(RODS[i - 1].luckBonus);
    }
    for (const r of RODS) {
      expect(r.name.trim().length).toBeGreaterThan(0);
      expect(r.nameVi.trim().length).toBeGreaterThan(0);
      expect(r.flavorVi.trim().length).toBeGreaterThan(0);
    }
    for (const b of BAITS) {
      expect(b.name.trim().length).toBeGreaterThan(0);
      expect(b.nameVi.trim().length).toBeGreaterThan(0);
      expect(b.flavorVi.trim().length).toBeGreaterThan(0);
    }

    const s = createInitialGameState();
    s.coins = 20;
    expect(buyOrEquipRod(s, 'oak')).toEqual({ ok: false, bought: false });

    s.coins = 250;
    expect(buyOrEquipRod(s, 'oak')).toEqual({ ok: true, bought: true });
    expect(s.equippedRod).toBe('oak');
    expect(s.ownedRods).toContain('oak');
    // Re-equipping owned rod does not charge coins
    const afterRodCoins = s.coins;
    expect(buyOrEquipRod(s, 'bamboo')).toEqual({ ok: true, bought: false });
    expect(buyOrEquipRod(s, 'oak')).toEqual({ ok: true, bought: false });
    expect(s.coins).toBe(afterRodCoins);

    // Bait purchase & consumption (accounts for starter worms in initial state)
    expect(buyBaitPack(s, 'none')).toBe(false);
    const startWorms = s.baitBag.worm ?? 0;
    expect(buyBaitPack(s, 'worm')).toBe(true);
    expect(s.activeBait).toBe('worm');
    expect(s.baitBag.worm).toBe(startWorms + 5);
    expect(consumeActiveBait(s)).toBe('worm');
    expect(s.baitBag.worm).toBe(startWorms + 4);
    for (let i = 0; i < startWorms + 4; i++) expect(consumeActiveBait(s)).toBe('worm');
    expect(s.activeBait).toBe('none');
    expect(consumeActiveBait(s)).toBe('none');

    // Treasure loot application
    const coinsBeforeLoot = s.coins;
    applyTreasureLoot(s, 55, 'royal', 3);
    expect(s.coins).toBe(coinsBeforeLoot + 55);
    expect(s.baitBag.royal).toBe(3);
    expect(s.stats.totalTreasuresOpened).toBe(1);

    // Save / load round-trip preserves rods, baits, dex crowns & shiny state
    s.activeBait = 'royal';
    addCaughtFish(s, 'moon_ray', 14.8, true, 'KING');
    const restored = deserializeState(serializeState(s));
    expect(restored.ownedRods).toEqual(s.ownedRods);
    expect(restored.equippedRod).toBe('oak');
    expect(restored.activeBait).toBe('royal');
    expect(restored.baitBag.royal).toBe(3);
    expect(restored.stats.totalTreasuresOpened).toBe(1);
    expect(restored.stats.totalShinyCaught).toBe(1);
    expect(restored.fishDex.moon_ray?.hasShiny).toBe(true);
    expect(restored.fishDex.moon_ray?.bestCrown).toBe('KING');
  });

  it('computes size crowns, shiny/treasure rolls, catch multipliers, and sunken treasure loot', () => {
    const tuna = FISH_MAP.tuna; // minWeight 8, maxWeight 22, sellValue 68, xpValue 65
    expect(computeSizeCrown(tuna, 8.5)).toBe('S');
    expect(computeSizeCrown(tuna, 13.0)).toBe('M');
    expect(computeSizeCrown(tuna, 18.0)).toBe('L');
    expect(computeSizeCrown(tuna, 21.5)).toBe('KING');

    // Shiny variant roll (base 6%, capped at 45%)
    expect(rollShinyVariant(0, 0, () => 0.05)).toBe(true);
    expect(rollShinyVariant(0, 0, () => 0.07)).toBe(false);
    expect(rollShinyVariant(5, 0.5, () => 0.44)).toBe(true);
    expect(rollShinyVariant(5, 0.5, () => 0.46)).toBe(false);

    // Catch value multipliers (shiny 2.2x coins / 1.6x xp, KING 1.35x)
    const baseVal = computeCatchValues(tuna, false, 'M');
    expect(baseVal).toEqual({ sellValue: tuna.sellValue, xpValue: tuna.xpValue });
    const shinyVal = computeCatchValues(tuna, true, 'M');
    expect(shinyVal.sellValue).toBe(Math.round(tuna.sellValue * 2.2));
    expect(shinyVal.xpValue).toBe(Math.round(tuna.xpValue * 1.6));
    const kingVal = computeCatchValues(tuna, false, 'KING');
    expect(kingVal.sellValue).toBe(Math.round(tuna.sellValue * 1.35));
    const shinyKingVal = computeCatchValues(tuna, true, 'KING');
    expect(shinyKingVal.sellValue).toBe(Math.round(tuna.sellValue * 2.2 * 1.35));

    // Treasure hook roll (base 11%, capped at 38%)
    expect(rollTreasureHook(0, () => 0.10)).toBe(true);
    expect(rollTreasureHook(0, () => 0.12)).toBe(false);
    expect(rollTreasureHook(0.9, () => 0.37)).toBe(true);
    expect(rollTreasureHook(0.9, () => 0.39)).toBe(false);

    // Sunken treasure scales with spot tier & produces valid bait + localized title
    const lowTier = openSunkenTreasure(0, () => 0.1);
    const highTier = openSunkenTreasure(4, () => 0.6);
    expect(highTier.coins).toBeGreaterThan(lowTier.coins);
    expect(['worm', 'shrimp', 'royal']).toContain(lowTier.bonusBaitId);
    expect(highTier.bonusBaitId).toBe('royal');
    expect(lowTier.bonusBaitQty).toBeGreaterThanOrEqual(2);
    expect(lowTier.bonusBaitQty).toBeLessThanOrEqual(3);
    expect(lowTier.title.trim().length).toBeGreaterThan(0);
    expect(lowTier.titleVi.trim().length).toBeGreaterThan(0);
  });

  it('unlocks master_angler, shiny_hunter, and treasure_diver achievements', () => {
    const s = createInitialGameState();
    for (let i = 0; i < 14; i++) {
      const f = FISH_CATALOG[i];
      addCaughtFish(s, f.id, f.maxWeight, i === 0, i === 0 ? 'KING' : 'M');
    }
    applyTreasureLoot(s, 40, 'shrimp', 2);

    const unlocked = evaluateAchievements(s).map((a) => a.id);
    expect(unlocked).toContain('master_angler');
    expect(unlocked).toContain('shiny_hunter');
    expect(unlocked).toContain('treasure_diver');
  });
});

describe('Campaign Expansion, Endless Mode, Cat Cannon & Ending Story', () => {
  it('defines 10 chapters, 30 stages (3 per chapter), X-3 chapter bosses, and King Mudslime splitting', () => {
    expect(CHAPTERS).toHaveLength(10);
    expect(STAGES).toHaveLength(30);

    const expectedBosses = [
      'baron_crow',
      'king_slime',
      'admiral_crab',
      'ronin_raccoon',
      'emperor_seagull',
      'magma_tortoise',
      'yeti_penguin',
      'astral_owl',
      'kraken_chef',
      'celestial_dragon',
    ] as const;

    for (let ch = 1; ch <= 10; ch++) {
      const chMeta = CHAPTERS[ch - 1];
      expect(chMeta.id).toBe(ch);
      expect(chMeta.name.trim().length).toBeGreaterThan(0);
      expect(chMeta.nameVi.trim().length).toBeGreaterThan(0);

      const chStages = STAGES.filter((s) => s.chapter === ch);
      expect(chStages).toHaveLength(3);
      expect(chStages.map((s) => s.number)).toEqual([1, 2, 3]);

      const bossStage = chStages[2];
      const expectedBoss = expectedBosses[ch - 1];
      expect(bossStage.id).toBe(`ch${ch}_3`);
      expect(bossStage.bossId).toBe(expectedBoss);
      expect(bossStage.waves.some((w) => w.enemyId === expectedBoss)).toBe(true);
      expect(ENEMIES[expectedBoss].isBoss).toBe(true);
    }

    expect(ENEMIES.king_slime.splitsInto).toBe('slime');
    expect(ENEMIES.king_slime.splitCount).toBeGreaterThanOrEqual(2);
  });

  it('scales buildEndlessWave HP/ATK, rotates bosses every 3rd wave, and computes cannon & endless coins', () => {
    const w1 = buildEndlessWave(1);
    const w2 = buildEndlessWave(2);
    const w5 = buildEndlessWave(5);
    expect(w2[0].hpScale).toBeGreaterThan(w1[0].hpScale);
    expect(w2[0].atkScale).toBeGreaterThan(w1[0].atkScale);
    expect(w5[0].hpScale).toBeGreaterThan(w2[0].hpScale);
    expect(w5[0].atkScale).toBeGreaterThan(w2[0].atkScale);

    const bosses = [
      'baron_crow',
      'king_slime',
      'admiral_crab',
      'ronin_raccoon',
      'emperor_seagull',
      'magma_tortoise',
      'yeti_penguin',
      'astral_owl',
      'kraken_chef',
      'celestial_dragon',
    ] as const;
    for (const nonBossWave of [1, 2, 4, 5]) {
      const entries = buildEndlessWave(nonBossWave);
      expect(entries.some((e) => (bosses as readonly string[]).includes(e.enemyId))).toBe(false);
    }

    const rotationChecks: readonly [number, (typeof bosses)[number]][] = [
      [3, 'baron_crow'],
      [6, 'king_slime'],
      [9, 'admiral_crab'],
      [12, 'ronin_raccoon'],
      [15, 'emperor_seagull'],
      [18, 'magma_tortoise'],
      [21, 'yeti_penguin'],
      [24, 'astral_owl'],
      [27, 'kraken_chef'],
      [30, 'celestial_dragon'],
      [33, 'baron_crow'],
    ];
    for (const [waveNum, bossId] of rotationChecks) {
      const entries = buildEndlessWave(waveNum);
      const last = entries[entries.length - 1];
      expect(last.enemyId, `wave ${waveNum} boss`).toBe(bossId);
      expect(last.count).toBe(1);
    }

    // Sardine Splash Cat Cannon damage scales with squad average level & worker level
    const cBase = calculateCannonDamage(1, 1);
    expect(cBase).toBe(82);
    expect(calculateCannonDamage(5, 1)).toBeGreaterThan(cBase);
    expect(calculateCannonDamage(1, 4)).toBeGreaterThan(cBase);

    // Endless Mode coin rewards scale with wave + every-3rd-wave boss bonus
    expect(computeEndlessCoins(0)).toBe(0);
    expect(computeEndlessCoins(2)).toBe(56);
    expect(computeEndlessCoins(3)).toBe(3 * 28 + 45);
    expect(computeEndlessCoins(6)).toBe(6 * 28 + 90);
  });

  it('unlocks slime_buster, crown_reclaimed, and endless_survivor achievements', () => {
    const s = createInitialGameState();
    s.stats.bestEndlessWave = 5;
    expect(evaluateAchievements(s).map((a) => a.id)).not.toContain('endless_survivor');

    s.stats.defeatedBosses = ['king_slime', 'emperor_seagull'];
    s.stats.bestEndlessWave = 6;
    const unlocked = evaluateAchievements(s).map((a) => a.id);
    expect(unlocked).toContain('slime_buster');
    expect(unlocked).toContain('crown_reclaimed');
    expect(unlocked).toContain('endless_survivor');
  });

  it('validates ENDING_FEAST_BEATS portrait frames (0..7), artKey, and EN/VI dialogue', () => {
    expect(ENDING_FEAST_BEATS.length).toBeGreaterThanOrEqual(4);
    for (const beat of ENDING_FEAST_BEATS) {
      expect(beat.artKey).toBe('art_ending_feast');
      expect(Number.isInteger(beat.portraitFrame)).toBe(true);
      expect(beat.portraitFrame).toBeGreaterThanOrEqual(0);
      expect(beat.portraitFrame).toBeLessThanOrEqual(7);
      expect(beat.speaker.trim().length).toBeGreaterThan(0);
      expect(beat.speakerVi.trim().length).toBeGreaterThan(0);
      expect(beat.text.trim().length).toBeGreaterThan(0);
      expect(beat.textVi.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('Wardrobe Expansion, Cat Roster, Bentos & Hibachi Fish Grill', () => {
  it('validates 32 hats, 16 weapons, 8 trails, 11 cat breeds, and 4 bento recipes with exact expansion frames', () => {
    expect(HATS).toHaveLength(32);
    expect(WEAPONS).toHaveLength(16);
    expect(TRAILS).toHaveLength(8);
    expect(CAT_BREEDS).toHaveLength(11);
    expect(BENTO_CATALOG).toHaveLength(4);

    const expectedHatFrames: Record<string, number> = {
      chef_toque: 0,
      samurai_kabuto: 1,
      mushroom_cap: 2,
      bee_hood: 3,
      witch_bow: 4,
      lantern_hat: 5,
      flower_wreath: 6,
      melon_helm: 7,
    };
    const hatSheet2 = HATS.filter((h) => h.sheet === 'hats_sheet_2');
    expect(hatSheet2).toHaveLength(8);
    const seenHatFrames = new Set<number>();
    for (const [id, frame] of Object.entries(expectedHatFrames)) {
      const def = HAT_MAP[id];
      expect(def?.sheet, `hat ${id} sheet`).toBe('hats_sheet_2');
      expect(def?.frame, `hat ${id} frame`).toBe(frame);
      seenHatFrames.add(def.frame);
    }
    expect(seenHatFrames.size).toBe(8);

    const expectedWeaponFrames: Record<string, number> = {
      spatula: 0,
      sakura_fan: 1,
      golden_katana: 2,
      giant_spoon: 3,
    };
    const weaponSheet2 = WEAPONS.filter((w) => w.sheet === 'weapons_sheet_2');
    expect(weaponSheet2).toHaveLength(4);
    const seenWeaponFrames = new Set<number>();
    for (const [id, frame] of Object.entries(expectedWeaponFrames)) {
      const def = WEAPON_MAP[id];
      expect(def?.sheet, `weapon ${id} sheet`).toBe('weapons_sheet_2');
      expect(def?.frame, `weapon ${id} frame`).toBe(frame);
      seenWeaponFrames.add(def.frame);
    }
    expect(seenWeaponFrames.size).toBe(4);

    expect(new Set(CAT_BREEDS.map((c) => c.id)).size).toBe(11);
    for (const c of CAT_BREEDS) {
      expect(c.nameVi.trim().length).toBeGreaterThan(0);
      expect(c.bioVi.trim().length).toBeGreaterThan(0);
    }

    expect(BENTO_CATALOG.map((b) => [b.id, b.frame])).toEqual([
      ['grilled', 0],
      ['soup', 1],
      ['sushi', 2],
      ['feast', 3],
    ]);
    for (const b of BENTO_CATALOG) {
      expect(b.name.trim().length).toBeGreaterThan(0);
      expect(b.nameVi.trim().length).toBeGreaterThan(0);
      expect(b.desc.trim().length).toBeGreaterThan(0);
      expect(b.descVi.trim().length).toBeGreaterThan(0);
    }
  });

  it('bounces grill cursor cleanly within [0, 1] and evaluates perfect/good/charred 3-round finishes', () => {
    const practice = createGrillState('sardine', true, 'common');
    const real = createGrillState('sardine', false, 'common');
    expect(practice.speed).toBeLessThan(real.speed);
    expect(practice.perfectHalf).toBeGreaterThan(real.perfectHalf);

    // Oscillate across both ends and verify clamping & direction flips
    let sawLeftBounce = false;
    let sawRightBounce = false;
    for (let i = 0; i < 60; i++) {
      const prevDir = real.dir;
      stepGrillState(real, 0.08);
      expect(real.cursor).toBeGreaterThanOrEqual(0);
      expect(real.cursor).toBeLessThanOrEqual(1);
      if (prevDir === 1 && real.dir === -1) sawRightBounce = true;
      if (prevDir === -1 && real.dir === 1) sawLeftBounce = true;
    }
    expect(sawRightBounce).toBe(true);
    expect(sawLeftBounce).toBe(true);

    // 3x PERFECT run
    const gPerf = createGrillState('tuna', false, 'rare');
    for (let r = 1; r <= 3; r++) {
      gPerf.cursor = gPerf.targetCenter;
      const res = triggerGrillFlip(gPerf, () => 0.5);
      expect(res.grade).toBe('perfect');
      expect(res.finished).toBe(r === 3);
      if (r < 3) {
        expect(gPerf.targetCenter).toBeGreaterThanOrEqual(0.32);
        expect(gPerf.targetCenter).toBeLessThanOrEqual(0.68);
      }
    }
    expect(gPerf.finished).toBe(true);
    expect(gPerf.finalGrade).toBe('perfect');

    // GOOD run (2 good + 1 charred)
    const gGood = createGrillState('salmon', false, 'uncommon');
    gGood.cursor = gGood.targetCenter + gGood.perfectHalf + 0.02;
    expect(triggerGrillFlip(gGood, () => 0.5).grade).toBe('good');
    gGood.cursor = gGood.targetCenter + gGood.perfectHalf + 0.02;
    expect(triggerGrillFlip(gGood, () => 0.5).grade).toBe('good');
    gGood.cursor = 0.01;
    expect(triggerGrillFlip(gGood, () => 0.5)).toEqual({ grade: 'charred', finished: true });
    expect(gGood.finalGrade).toBe('good');

    // CHARRED run (2 charred + 1 perfect)
    const gChar = createGrillState('minnow', false, 'common');
    gChar.cursor = 0.0;
    expect(triggerGrillFlip(gChar, () => 0.5).grade).toBe('charred');
    gChar.cursor = 1.0;
    expect(triggerGrillFlip(gChar, () => 0.5).grade).toBe('charred');
    gChar.cursor = gChar.targetCenter;
    expect(triggerGrillFlip(gChar, () => 0.5)).toEqual({ grade: 'perfect', finished: true });
    expect(gChar.finalGrade).toBe('charred');
  });

  it('maps rarity + grade to grilled/soup/sushi/feast bentos and scales multipliers', () => {
    const commonPerf = buildBentoFromGrill('common', 'perfect', false);
    const commonGood = buildBentoFromGrill('common', 'good', false);
    const commonChar = buildBentoFromGrill('common', 'charred', false);
    expect(commonPerf.buff.kind).toBe('grilled');
    expect(commonPerf.bonusCoins).toBeGreaterThan(commonGood.bonusCoins);
    expect(commonGood.bonusCoins).toBeGreaterThan(commonChar.bonusCoins);
    expect(commonPerf.buff.atkMult).toBeGreaterThan(commonGood.buff.atkMult);
    expect(commonGood.buff.atkMult).toBeGreaterThan(commonChar.buff.atkMult);

    expect(buildBentoFromGrill('uncommon', 'good', false).buff.kind).toBe('soup');
    expect(buildBentoFromGrill('rare', 'good', false).buff.kind).toBe('sushi');
    expect(buildBentoFromGrill('rare', 'perfect', false).buff.kind).toBe('feast');
    const legendFeast = buildBentoFromGrill('legendary', 'perfect', false);
    expect(legendFeast.buff.kind).toBe('feast');
    expect(legendFeast.buff.battlesLeft).toBe(3);

    // Practice cooks cap buff duration at 1 battle and award snack rewards
    const practiceFeast = buildBentoFromGrill('legendary', 'perfect', true);
    expect(practiceFeast.buff.battlesLeft).toBe(1);
    expect(practiceFeast.bonusCoins).toBeLessThan(legendFeast.bonusCoins);
  });

  it('has 48 achievements total and unlocks master_chef & wardrobe_royalty properly', () => {
    expect(ACHIEVEMENTS).toHaveLength(48);

    const s = createInitialGameState();
    // Initial non-'none' cosmetics = 2 (knight_helm, knight_sword). Add 5 more -> 7 (still locked)
    s.ownedHats.push('chef_toque', 'mushroom_cap', 'bee_hood');
    s.ownedWeapons.push('spatula');
    s.ownedTrails.push('petal');
    expect(evaluateAchievements(s).map((a) => a.id)).not.toContain('wardrobe_royalty');

    // 8th non-'none' cosmetic + 1 perfect bento unlock both achievements
    s.ownedTrails.push('heart_trail');
    s.stats.perfectBentosCooked = 1;
    const unlocked = evaluateAchievements(s).map((a) => a.id);
    expect(unlocked).toContain('master_chef');
    expect(unlocked).toContain('wardrobe_royalty');
  });
});

describe('Daily Quests & Save Export/Import Integrity', () => {
  it('generates deterministic 3-quest boards per dateKey, varies across dates, tracks deltas, and pays once', () => {
    expect(getTodayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(getTodayKey(new Date(2026, 11, 25))).toBe('2026-12-25');

    const baseStats: Record<QuestMetric, number> = {
      totalPets: 10,
      totalFishCaught: 4,
      totalFishFed: 2,
      totalBattlesWon: 1,
      totalGrassRustles: 20,
      totalGrassSecrets: 0,
      perfectBentosCooked: 0,
    };

    const boardA1 = createDailyQuestBoard('2026-12-05', baseStats);
    const boardA2 = createDailyQuestBoard('2026-12-05', baseStats);
    expect(boardA1.dateKey).toBe('2026-12-05');
    expect(boardA1.quests).toHaveLength(3);
    expect(new Set(boardA1.quests.map((q) => q.id)).size).toBe(3);
    expect(boardA1.quests.map((q) => q.id)).toEqual(boardA2.quests.map((q) => q.id));

    // Confirm board selection varies across distinct dates
    const signatures = new Set<string>();
    for (let day = 1; day <= 10; day++) {
      const key = `2026-12-${String(day).padStart(2, '0')}`;
      signatures.add(createDailyQuestBoard(key, baseStats).quests.map((q) => q.id).join(','));
    }
    expect(signatures.size).toBeGreaterThan(1);

    // Baseline delta clamping to [0, targetDelta]
    const q0 = boardA1.quests[0];
    const stats = { ...baseStats };
    stats[q0.metric] = Math.max(0, q0.baseline - 5);
    expect(getQuestProgress(q0, stats)).toEqual({ current: 0, goal: q0.targetDelta, done: false });
    expect(countClaimableQuests(boardA1, stats)).toBe(0);
    expect(claimQuestReward(boardA1, q0.id, stats)).toBe(0);

    // Exceeding goal clamps current to targetDelta and marks claimable
    stats[q0.metric] = q0.baseline + q0.targetDelta + 99;
    expect(getQuestProgress(q0, stats)).toEqual({
      current: q0.targetDelta,
      goal: q0.targetDelta,
      done: true,
    });
    expect(countClaimableQuests(boardA1, stats)).toBe(1);

    // Claiming pays exactly once; re-claiming returns 0
    const payout = claimQuestReward(boardA1, q0.id, stats);
    expect(payout).toBe(q0.rewardCoins);
    expect(payout).toBeGreaterThan(0);
    expect(q0.claimed).toBe(true);
    expect(claimQuestReward(boardA1, q0.id, stats)).toBe(0);
    expect(countClaimableQuests(boardA1, stats)).toBe(0);
    expect(claimQuestReward(boardA1, 'unknown_quest', stats)).toBe(0);
  });

  it('round-trips valid dailyQuests in saveSystem and drops malformed dailyQuests safely', () => {
    const s = createInitialGameState();
    s.dailyQuests = createDailyQuestBoard('2026-12-05', s.stats);
    const restored = deserializeState(serializeState(s));
    expect(restored.dailyQuests).toEqual(s.dailyQuests);

    const malformedPayloads = [
      { coins: 100, dailyQuests: 'not-an-object' },
      { coins: 100, dailyQuests: { dateKey: 123, quests: [] } },
      { coins: 100, dailyQuests: { dateKey: '2026-12-05', quests: 'bad' } },
      {
        coins: 100,
        dailyQuests: {
          dateKey: '2026-12-05',
          quests: [{ id: 'pet_cats', metric: 'totalPets', baseline: 'NaN' }],
        },
      },
    ];
    for (const payload of malformedPayloads) {
      const cleaned = deserializeState(JSON.stringify(payload));
      expect(cleaned.dailyQuests).toBeNull();
      expect(cleaned.coins).toBe(100);
    }
  });

  it('rejects invalid payloads in store.importSaveJson without corrupting state and accepts valid exports', () => {
    const snapshot = serializeState(store.state);
    try {
      const base = createInitialGameState();
      base.coins = 321;
      expect(store.importSaveJson(serializeState(base))).toBe(true);
      expect(store.state.coins).toBe(321);

      const badInputs = [
        '',
        '   ',
        '{broken json',
        'null',
        '42',
        '"hello"',
        '[1,2,3]',
        JSON.stringify({ hello: 'world' }), // missing both version & coins
        JSON.stringify({ version: '1', coins: '999' }), // wrong types
      ];
      for (const bad of badInputs) {
        expect(store.importSaveJson(bad), `reject ${bad}`).toBe(false);
        expect(store.state.coins).toBe(321);
      }

      const valid = createInitialGameState();
      valid.coins = 888;
      valid.clearedStages = ['ch1_1', 'ch1_2'];
      valid.dailyQuests = createDailyQuestBoard('2026-12-05', valid.stats);
      expect(store.importSaveJson(serializeState(valid))).toBe(true);
      expect(store.state.coins).toBe(888);
      expect(store.state.clearedStages).toEqual(['ch1_1', 'ch1_2']);
      expect(store.state.dailyQuests?.dateKey).toBe('2026-12-05');
    } finally {
      store.importSaveJson(snapshot);
    }
  });
});

describe('Garden Camera Zoom & Prop Interaction Cooldowns', () => {
  it('cycles ZOOM_LEVELS [1, 1.5, 2] cleanly and clamps wheel zoom steps', () => {
    expect(ZOOM_LEVELS).toEqual([1, 1.5, 2]);
    expect(nextZoomLevel(1)).toBe(1.5);
    expect(nextZoomLevel(1.5)).toBe(2);
    expect(nextZoomLevel(2)).toBe(1);
    expect(nextZoomLevel(1.48)).toBe(2); // nearest snap

    // Negative deltaY zooms in; clamps at 2
    expect(stepZoomByWheel(1, -120)).toBe(1.5);
    expect(stepZoomByWheel(1.5, -120)).toBe(2);
    expect(stepZoomByWheel(2, -120)).toBe(2);

    // Positive deltaY zooms out; clamps at 1
    expect(stepZoomByWheel(2, 120)).toBe(1.5);
    expect(stepZoomByWheel(1.5, 120)).toBe(1);
    expect(stepZoomByWheel(1, 120)).toBe(1);

    // Zero or non-finite wheel delta stays on current level
    expect(stepZoomByWheel(1.5, 0)).toBe(1.5);
    expect(stepZoomByWheel(1.5, Number.NaN)).toBe(1.5);
  });

  it('clamps computeZoomScroll inside world edges with zero -0 for zoom 1, 1.5, and 2', () => {
    for (const [fx, fy] of [
      [0, 0],
      [240, 135],
      [480, 270],
      [-100, 999],
    ]) {
      const z1 = computeZoomScroll(fx, fy, 1);
      expect(z1).toEqual({ scrollX: 0, scrollY: 0 });
      expect(Object.is(z1.scrollX, -0)).toBe(false);
      expect(Object.is(z1.scrollY, -0)).toBe(false);
    }

    // zoom = 1.5 (vis 320x180, half 160x90)
    expect(computeZoomScroll(0, 0, 1.5)).toEqual({ scrollX: -80, scrollY: -45 });
    expect(computeZoomScroll(480, 270, 1.5)).toEqual({ scrollX: 80, scrollY: 45 });
    const z15Center = computeZoomScroll(240, 135, 1.5);
    expect(z15Center).toEqual({ scrollX: 0, scrollY: 0 });
    expect(Object.is(z15Center.scrollX, -0)).toBe(false);
    expect(Object.is(z15Center.scrollY, -0)).toBe(false);

    // zoom = 2 (vis 240x135, half 120x67.5)
    expect(computeZoomScroll(-40, -30, 2)).toEqual({ scrollX: -120, scrollY: -67.5 });
    expect(computeZoomScroll(550, 340, 2)).toEqual({ scrollX: 120, scrollY: 67.5 });
    const z2Center = computeZoomScroll(240, 135, 2);
    expect(z2Center).toEqual({ scrollX: 0, scrollY: 0 });
    expect(Object.is(z2Center.scrollX, -0)).toBe(false);
    expect(Object.is(z2Center.scrollY, -0)).toBe(false);

    // Invariant: visible camera rect never peeks outside [0, 480] x [0, 270]
    for (const zoom of ZOOM_LEVELS) {
      const visW = 480 / zoom;
      const visH = 270 / zoom;
      for (const fx of [-200, 0, 110, 240, 390, 480, 700]) {
        for (const fy of [-100, 0, 60, 135, 220, 270, 500]) {
          const { scrollX, scrollY } = computeZoomScroll(fx, fy, zoom);
          const left = scrollX + 240 - visW / 2;
          const right = scrollX + 240 + visW / 2;
          const top = scrollY + 135 - visH / 2;
          const bottom = scrollY + 135 + visH / 2;
          expect(left).toBeGreaterThanOrEqual(-1e-9);
          expect(right).toBeLessThanOrEqual(480 + 1e-9);
          expect(top).toBeGreaterThanOrEqual(-1e-9);
          expect(bottom).toBeLessThanOrEqual(270 + 1e-9);
        }
      }
    }
  });

  it('evaluates canTriggerInteract cooldown boundaries accurately', () => {
    expect(canTriggerInteract(Number.NEGATIVE_INFINITY, 0, 2.5)).toBe(true);
    expect(canTriggerInteract(10, 11.99, 2.0)).toBe(false);
    expect(canTriggerInteract(10, 12.0, 2.0)).toBe(true);
    expect(canTriggerInteract(10, 15.5, 2.0)).toBe(true);
    expect(canTriggerInteract(10, 10, 0)).toBe(true);
    expect(canTriggerInteract(10, 10, -1)).toBe(true);
    expect(canTriggerInteract(Number.NaN, 12, 2)).toBe(false);
    expect(canTriggerInteract(10, Number.NaN, 2)).toBe(false);
    expect(canTriggerInteract(10, 12, Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('BMFont Glyph Coverage & Vietnamese Typography Integrity', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const fontsDir = join(rootDir, 'public', 'assets', 'fonts');
  const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;

  function parseBmFontIds(fileName: string): { declaredCount: number; ids: Set<number> } {
    const xml = readFileSync(join(fontsDir, fileName), 'utf8');
    const countMatch = xml.match(/<chars\s+count="(\d+)"/);
    expect(countMatch, `${fileName} <chars count="...">`).not.toBeNull();
    const declaredCount = Number(countMatch![1]);
    const ids = new Set<number>();
    for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) {
      ids.add(Number(m[1]));
    }
    return { declaredCount, ids };
  }

  function collectStrings(value: unknown, out: string[]): void {
    if (typeof value === 'string') {
      out.push(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) collectStrings(item, out);
      return;
    }
    if (value && typeof value === 'object') {
      for (const v of Object.values(value)) collectStrings(v, out);
    }
  }

  it('parses all 3 BMFont XMLs with matching 254-glyph sets covering ASCII, 134 Vietnamese letters & BMP symbols', () => {
    const parsed = fontFiles.map((f) => ({ name: f, ...parseBmFontIds(f) }));
    for (const font of parsed) {
      expect(font.declaredCount, `${font.name} declared count`).toBe(254);
      expect(font.ids.size, `${font.name} unique char count`).toBe(font.declaredCount);
    }

    const baseIds = parsed[0].ids;
    const baseSorted = Array.from(baseIds).sort((a, b) => a - b);
    for (const font of parsed.slice(1)) {
      expect(Array.from(font.ids).sort((a, b) => a - b), `${font.name} matches outline glyph set`).toEqual(
        baseSorted,
      );
    }

    // Printable ASCII 32..126
    for (let cp = 32; cp <= 126; cp++) {
      expect(baseIds.has(cp), `ASCII ${cp} (${String.fromCharCode(cp)})`).toBe(true);
    }

    // All 134 canonical precomposed Vietnamese accented letters (67 upper + 67 lower)
    const vietUpper =
      'ÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬ' +
      'ÈÉẺẼẸÊỀẾỂỄỆ' +
      'ÌÍỈĨỊ' +
      'ÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢ' +
      'ÙÚỦŨỤƯỪỨỬỮỰ' +
      'ỲÝỶỸỴ' +
      'Đ';
    const vietLower = vietUpper.toLowerCase();
    const allViet = Array.from(vietUpper + vietLower);
    expect(new Set(allViet).size).toBe(134);
    for (const ch of allViet) {
      const cp = ch.codePointAt(0)!;
      expect(baseIds.has(cp), `Vietnamese glyph U+${cp.toString(16).toUpperCase()} (${ch})`).toBe(true);
    }

    // Key BMP UI & typography symbols
    const symbols = Array.from('★♥▶◀∞•×→⚡✓✨⚙–—');
    for (const sym of symbols) {
      const cp = sym.codePointAt(0)!;
      expect(baseIds.has(cp), `Symbol U+${cp.toString(16).toUpperCase()} (${sym})`).toBe(true);
    }
  });

  it('covers every BMP character used across EN/VI i18n and all game data catalogs with 0 missing glyphs', () => {
    const { ids } = parseBmFontIds('pixel_sm_outline.xml');

    // Extract every key from EN table in src/data/i18n.ts and exercise runtime t('en', k) & t('vi', k)
    const i18nSrc = readFileSync(join(rootDir, 'src', 'data', 'i18n.ts'), 'utf8');
    const enBlock = i18nSrc.match(/const EN = \{([\s\S]*?)\} as const;/);
    expect(enBlock, 'EN table in src/data/i18n.ts').not.toBeNull();
    const i18nKeys = Array.from(enBlock![1].matchAll(/^\s*([A-Za-z0-9_]+)\s*:/gm), (m) => m[1] as I18nKey);
    expect(i18nKeys.length).toBeGreaterThan(80);

    const corpus: string[] = [];
    for (const key of i18nKeys) {
      corpus.push(t('en', key), t('vi', key));
    }

    // Walk all gameplay data modules (EN & VI text, flavor, bios, story beats, quests, achievements, decor, stages, weather)
    collectStrings(
      [
        FISHING_SPOTS,
        FISH_CATALOG,
        RODS,
        BAITS,
        HATS,
        WEAPONS,
        TRAILS,
        PROLOGUE_BEATS,
        BOSS_BANTER_CH1,
        VICTORY_STORY_CH1,
        CH2_AQUEDUCT_BEATS,
        CH3_HARBOR_BEATS,
        CH4_SAKURA_BEATS,
        CH6_VOLCANO_BEATS,
        CH7_GLACIER_BEATS,
        CH8_STARLIGHT_BEATS,
        CH9_CORAL_BEATS,
        CH10_SKY_BEATS,
        ENDING_FEAST_BEATS,
        BOSS_BANTER_BY_CHAPTER,
        CAT_BREEDS,
        PAIR_BONDS,
        (['clear', 'drizzle', 'petals', 'night', 'buddy', 'idle'] as const).flatMap((ctx) =>
          (['en', 'vi'] as const).flatMap((lang) =>
            [0.01, 0.34, 0.67, 0.99].map((r) => {
              let call = 0;
              return pickCatBark('mochi', lang, ctx, undefined, () => (call++ === 0 ? 0.0 : r));
            }),
          ),
        ),
        BENTO_CATALOG,
        DECOR_CATALOG,
        ACHIEVEMENTS,
        CHAPTERS,
        ENEMIES,
        STAGES,
        DAILY_QUEST_POOL,
        WEATHER_ORDER.flatMap((w) => [getWeatherLabel(w, 'en'), getWeatherLabel(w, 'vi')]),
      ],
      corpus,
    );

    const missing = new Map<number, string>();
    for (const str of corpus) {
      for (const ch of str.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp === 10 || cp === 13 || cp === 9) continue; // ignore \n \r \t
        if (cp > 0xffff) continue; // skip non-BMP surrogate emojis if any
        if (!ids.has(cp) && !missing.has(cp)) {
          missing.set(cp, `${ch} (U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
        }
      }
    }

    expect(Array.from(missing.values()), 'missing BMP glyphs in pixel_sm_outline.xml').toEqual([]);
  });
});

describe('Mobile Touch Input, Pinch Zoom, Pan Focus & Settings Migration', () => {
  it('cycles nextTouchMode auto -> on -> off -> auto and evaluates shouldShowTouchControls', () => {
    expect(nextTouchMode('auto')).toBe('on');
    expect(nextTouchMode('on')).toBe('off');
    expect(nextTouchMode('off')).toBe('auto');

    // 'on' always true regardless of pointer/keyboard state
    expect(shouldShowTouchControls('on', false, true)).toBe(true);
    expect(shouldShowTouchControls('on', true, false)).toBe(true);

    // 'off' always false
    expect(shouldShowTouchControls('off', true, false)).toBe(false);
    expect(shouldShowTouchControls('off', false, false)).toBe(false);

    // 'auto' true iff touch device AND last input was not keyboard
    expect(shouldShowTouchControls('auto', true, false)).toBe(true);
    expect(shouldShowTouchControls('auto', true, true)).toBe(false);
    expect(shouldShowTouchControls('auto', false, false)).toBe(false);
    expect(shouldShowTouchControls('auto', false, true)).toBe(false);
  });

  it('computes joystick deadzone, smooth rescale, normalized vector, and circular clamping', () => {
    // At origin & inside deadzone -> inactive & zero vector
    const center = computeJoystickVector(50, 50, 50, 50, 18, 3.5);
    expect(center).toEqual({ dx: 0, dy: 0, magnitude: 0, knobX: 0, knobY: 0, active: false });

    const inside = computeJoystickVector(50, 50, 52, 52, 18, 3.5); // dist ~2.83 <= 3.5
    expect(inside.active).toBe(false);
    expect(inside.dx).toBe(0);
    expect(inside.dy).toBe(0);
    expect(inside.magnitude).toBe(0);

    // Mid-way past deadzone -> smoothly rescaled magnitude in (0, 1)
    const mid = computeJoystickVector(50, 50, 60.75, 50, 18, 3.5); // (10.75 - 3.5) / (18 - 3.5) = 0.5
    expect(mid.active).toBe(true);
    expect(mid.magnitude).toBeCloseTo(0.5, 5);
    expect(mid.dx).toBeCloseTo(0.5, 5);
    expect(mid.dy).toBe(0);
    expect(mid.knobX).toBeCloseTo(10.75, 5);
    expect(mid.knobY).toBe(0);

    // Extreme diagonal -> knob clamped to circular maxRadius, magnitude === 1, normalized dx/dy
    const diag = computeJoystickVector(50, 50, 500, -400, 18, 3.5);
    expect(diag.active).toBe(true);
    expect(diag.magnitude).toBe(1);
    expect(Math.hypot(diag.knobX, diag.knobY)).toBeLessThanOrEqual(18 + 1e-9);
    expect(Math.hypot(diag.knobX, diag.knobY)).toBeCloseTo(18, 5);
    expect(Math.hypot(diag.dx, diag.dy)).toBeCloseTo(1, 5);
    expect(diag.dx).toBeCloseTo(Math.SQRT1_2, 5);
    expect(diag.dy).toBeCloseTo(-Math.SQRT1_2, 5);

    // Invalid inputs guard
    expect(computeJoystickVector(Number.NaN, 0, 10, 10, 18, 3.5).active).toBe(false);
    expect(computeJoystickVector(0, 0, 10, 10, 0, 3.5).active).toBe(false);
  });

  it('applies pinch-zoom hysteresis thresholds and guards invalid distances', () => {
    // Inside deadband (0.80 < ratio < 1.24) stays at startZoom
    expect(computePinchZoomTarget(100, 100, 1)).toBe(1);
    expect(computePinchZoomTarget(100, 120, 1)).toBe(1);
    expect(computePinchZoomTarget(100, 85, 1.5)).toBe(1.5);
    expect(computePinchZoomTarget(100, 123, 1.5)).toBe(1.5);

    // Step up at >= 1.24
    expect(computePinchZoomTarget(100, 124, 1)).toBe(1.5);
    expect(computePinchZoomTarget(100, 124, 1.5)).toBe(2);
    expect(computePinchZoomTarget(100, 124, 2)).toBe(2);

    // Jump straight to max (2) at >= 1.65
    expect(computePinchZoomTarget(100, 165, 1)).toBe(2);
    expect(computePinchZoomTarget(100, 220, 1)).toBe(2);

    // Step down at <= 0.80
    expect(computePinchZoomTarget(100, 80, 2)).toBe(1.5);
    expect(computePinchZoomTarget(100, 80, 1.5)).toBe(1);
    expect(computePinchZoomTarget(100, 80, 1)).toBe(1);

    // Drop straight to min (1) at <= 0.60
    expect(computePinchZoomTarget(100, 60, 2)).toBe(1);
    expect(computePinchZoomTarget(100, 40, 2)).toBe(1);

    // Guards startDist <= 0, currDist <= 0, NaN
    expect(computePinchZoomTarget(0, 150, 1.5)).toBe(1.5);
    expect(computePinchZoomTarget(-20, 150, 1.5)).toBe(1.5);
    expect(computePinchZoomTarget(100, 0, 2)).toBe(2);
    expect(computePinchZoomTarget(Number.NaN, 150, 1.5)).toBe(1.5);
    expect(computePinchZoomTarget(100, Number.NaN, 1.5)).toBe(1.5);
  });

  it('computes clamped grab-and-drag pan focus scaled by 1/zoom with zero -0', () => {
    // At zoom = 1 always returns exact world center {240, 135}
    const z1 = computePanFocus(100, 80, 50, -30, 1);
    expect(z1).toEqual({ x: 240, y: 135 });
    expect(Object.is(z1.x, -0)).toBe(false);
    expect(Object.is(z1.y, -0)).toBe(false);

    // At zoom = 2, dragging right (+40px) shifts focus left (-20px)
    expect(computePanFocus(240, 135, 40, -20, 2)).toEqual({ x: 220, y: 145 });

    // Exact clamping at [halfViewW..worldW - halfViewW] (zoom=2 -> [120..360] x [67.5..202.5])
    expect(computePanFocus(240, 135, 9999, 9999, 2)).toEqual({ x: 120, y: 67.5 });
    expect(computePanFocus(240, 135, -9999, -9999, 2)).toEqual({ x: 360, y: 202.5 });

    // Clamping at zoom=1.5 -> [160..320] x [90..180]
    expect(computePanFocus(240, 135, 9999, -9999, 1.5)).toEqual({ x: 160, y: 180 });
    expect(computePanFocus(240, 135, -9999, 9999, 1.5)).toEqual({ x: 320, y: 90 });

    // Zero -0 guard when subtracting negative zero
    const zeroCheck = computePanFocus(0, 0, -0, -0, 2, 0, 0);
    expect(Object.is(zeroCheck.x, -0)).toBe(false);
    expect(Object.is(zeroCheck.y, -0)).toBe(false);
  });

  it('migrates missing or invalid settings.touchControls to auto and preserves valid on/off', () => {
    const missing = deserializeState(JSON.stringify({ coins: 90, settings: { muted: true } }));
    expect(missing.settings.touchControls).toBe('auto');

    const invalid = deserializeState(JSON.stringify({ coins: 90, settings: { touchControls: 'turbo' } }));
    expect(invalid.settings.touchControls).toBe('auto');

    const onState = deserializeState(JSON.stringify({ coins: 90, settings: { touchControls: 'on' } }));
    expect(onState.settings.touchControls).toBe('on');

    const offState = deserializeState(JSON.stringify({ coins: 90, settings: { touchControls: 'off' } }));
    expect(offState.settings.touchControls).toBe('off');
  });
});

describe('Sprint 12 Bespoke Biomes, Chapter Story Arcs & Boss Banter', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const validArtKeys = new Set<StoryArtKey>([
    'art_story_crow',
    'art_title_hero',
    'art_ending_feast',
    'story_ch2_aqueduct',
    'story_ch3_harbor',
    'story_ch4_sakura',
  ]);

  it('validates CH2_AQUEDUCT_BEATS, CH3_HARBOR_BEATS & CH4_SAKURA_BEATS structure, text, portraits & artKey', () => {
    const arcs = [
      { name: 'CH2_AQUEDUCT_BEATS', beats: CH2_AQUEDUCT_BEATS, expectedArt: 'story_ch2_aqueduct' },
      { name: 'CH3_HARBOR_BEATS', beats: CH3_HARBOR_BEATS, expectedArt: 'story_ch3_harbor' },
      { name: 'CH4_SAKURA_BEATS', beats: CH4_SAKURA_BEATS, expectedArt: 'story_ch4_sakura' },
    ] as const;

    for (const arc of arcs) {
      expect(arc.beats.length, `${arc.name} length >= 3`).toBeGreaterThanOrEqual(3);
      for (const beat of arc.beats) {
        expect(beat.speaker.trim().length, `${arc.name} speaker`).toBeGreaterThan(0);
        expect(beat.speakerVi.trim().length, `${arc.name} speakerVi`).toBeGreaterThan(0);
        expect(beat.text.trim().length, `${arc.name} text`).toBeGreaterThan(0);
        expect(beat.textVi.trim().length, `${arc.name} textVi`).toBeGreaterThan(0);
        expect(validArtKeys.has(beat.artKey), `${arc.name} valid artKey`).toBe(true);
        expect(beat.artKey, `${arc.name} expected artKey`).toBe(arc.expectedArt);
        expect(Number.isInteger(beat.portraitFrame)).toBe(true);
        expect(beat.portraitFrame).toBeGreaterThanOrEqual(0);
        const sheet = beat.portraitSheet ?? 'portraits';
        expect(sheet === 'portraits' || sheet === 'boss_portraits', `${arc.name} valid portraitSheet`).toBe(true);
        const maxFrame = sheet === 'boss_portraits' ? 3 : 7;
        expect(beat.portraitFrame, `${arc.name} ${beat.speaker} frame <= ${maxFrame}`).toBeLessThanOrEqual(maxFrame);
      }
    }
  });

  it('validates BOSS_BANTER_BY_CHAPTER covers chapters 1..10 with valid boss portraits & EN/VI lines', () => {
    const keys = Object.keys(BOSS_BANTER_BY_CHAPTER).map(Number).sort((a, b) => a - b);
    expect(keys).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    for (const ch of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const entry = BOSS_BANTER_BY_CHAPTER[ch];
      expect(entry.speakerEn.trim().length, `ch${ch} speakerEn`).toBeGreaterThan(0);
      expect(entry.speakerVi.trim().length, `ch${ch} speakerVi`).toBeGreaterThan(0);
      expect(entry.lineEn.trim().length, `ch${ch} lineEn`).toBeGreaterThan(0);
      expect(entry.lineVi.trim().length, `ch${ch} lineVi`).toBeGreaterThan(0);
      expect(Number.isInteger(entry.portraitFrame)).toBe(true);
      expect(entry.portraitFrame).toBeGreaterThanOrEqual(0);
      const maxFrame =
        entry.portraitSheet === 'boss_portraits_3'
          ? 2
          : entry.portraitSheet === 'boss_portraits_2'
            ? 1
            : entry.portraitSheet === 'boss_portraits'
              ? 3
              : 7;
      expect(entry.portraitFrame, `ch${ch} frame`).toBeLessThanOrEqual(maxFrame);
      if (ch >= 2 && ch <= 5) {
        expect(entry.portraitSheet, `ch${ch} uses boss_portraits`).toBe('boss_portraits');
        expect(entry.portraitFrame, `ch${ch} boss bust index`).toBe(ch - 2);
      } else if (ch >= 6 && ch <= 7) {
        expect(entry.portraitSheet, `ch${ch} uses boss_portraits_2`).toBe('boss_portraits_2');
        expect(entry.portraitFrame, `ch${ch} boss_2 bust index`).toBe(ch - 6);
      } else if (ch >= 8) {
        expect(entry.portraitSheet, `ch${ch} uses boss_portraits_3`).toBe('boss_portraits_3');
        expect(entry.portraitFrame, `ch${ch} boss_3 bust index`).toBe(ch - 8);
      }
    }
  });

  it('verifies all 12 Ch.2-5 parallax layers, boss_portraits_sheet & 3 chapter story cards exist on disk', () => {
    const requiredAssets: string[] = [];
    for (const ch of [2, 3, 4, 5]) {
      for (const layer of ['far', 'mid', 'road']) {
        requiredAssets.push(join('public', 'assets', 'bg', `bg_ch${ch}_${layer}.png`));
      }
    }
    requiredAssets.push(join('public', 'assets', 'sprites', 'boss_portraits_sheet.png'));
    requiredAssets.push(join('public', 'assets', 'art', 'story_ch2_aqueduct.png'));
    requiredAssets.push(join('public', 'assets', 'art', 'story_ch3_harbor.png'));
    requiredAssets.push(join('public', 'assets', 'art', 'story_ch4_sakura.png'));

    expect(requiredAssets).toHaveLength(16);
    for (const rel of requiredAssets) {
      const full = join(rootDir, rel);
      expect(existsSync(full), `missing asset: ${rel}`).toBe(true);
      expect(statSync(full).size, `empty asset: ${rel}`).toBeGreaterThan(0);
    }
  });
});

describe('Sprint 13 4-Zone Woodland Sanctuary, Camera & 24-Item Decor Expansion', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('covers exact frames 0..7 on decor and 0..15 on decor_2 with valid categories, maps & 0 missing BMFont glyphs', () => {
    const validCategories = new Set<DecorCategory>(['cozy', 'nature', 'water', 'fun']);
    const sheet1 = DECOR_CATALOG.filter((d) => d.sheet === 'decor');
    const sheet2 = DECOR_CATALOG.filter((d) => d.sheet === 'decor_2');

    expect(DECOR_CATALOG).toHaveLength(24);
    expect(sheet1).toHaveLength(8);
    expect(sheet2).toHaveLength(16);
    expect(sheet1.map((d) => d.frame).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(sheet2.map((d) => d.frame).sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    ]);

    expect(Object.keys(DECOR_MAP)).toHaveLength(24);
    expect(Object.keys(DECOR_FRAME_MAP)).toHaveLength(24);

    // Load BMFont glyph IDs from all 3 bitmap fonts
    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) {
        ids.add(Number(m[1]));
      }
      return { fileName, ids };
    });

    const missing: string[] = [];
    for (const d of DECOR_CATALOG) {
      expect(validCategories.has(d.category), `decor ${d.id} category`).toBe(true);
      expect(DECOR_MAP[d.id]).toBe(d);
      expect(DECOR_FRAME_MAP[d.id]).toEqual({ sheet: d.sheet, frame: d.frame });

      for (const field of [d.name, d.nameVi, d.flavor, d.flavorVi]) {
        for (const ch of field.normalize('NFC')) {
          const cp = ch.codePointAt(0)!;
          if (cp === 10 || cp === 13 || cp === 9 || cp > 0xffff) continue;
          for (const font of fontSets) {
            if (!font.ids.has(cp)) {
              missing.push(`${font.fileName}:${d.id}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
            }
          }
        }
      }
    }
    expect(missing, 'missing BMFont glyphs in DECOR_CATALOG').toEqual([]);
  });

  it('defines 960x540 sanctuary dimensions, 4 unique GARDEN_ZONES, quadrant lookup & zone cycling', () => {
    expect(SANCTUARY_W).toBe(960);
    expect(SANCTUARY_H).toBe(540);
    expect(GARDEN_ZONES).toHaveLength(4);

    const ids = GARDEN_ZONES.map((z) => z.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).toEqual(['meadow', 'orchard', 'cottage', 'cove']);

    // Quadrant lookup & boundaries
    expect(getZoneAtPoint(0, 0)).toBe('meadow');
    expect(getZoneAtPoint(240, 135)).toBe('meadow');
    expect(getZoneAtPoint(479, 269)).toBe('meadow');
    expect(getZoneAtPoint(480, 0)).toBe('orchard');
    expect(getZoneAtPoint(720, 135)).toBe('orchard');
    expect(getZoneAtPoint(959, 269)).toBe('orchard');
    expect(getZoneAtPoint(0, 270)).toBe('cottage');
    expect(getZoneAtPoint(240, 405)).toBe('cottage');
    expect(getZoneAtPoint(479, 539)).toBe('cottage');
    expect(getZoneAtPoint(480, 270)).toBe('cove');
    expect(getZoneAtPoint(720, 405)).toBe('cove');
    expect(getZoneAtPoint(959, 539)).toBe('cove');

    // Cycling all 4 zones returns to meadow
    const z1 = nextGardenZone('meadow');
    const z2 = nextGardenZone(z1.id);
    const z3 = nextGardenZone(z2.id);
    const z4 = nextGardenZone(z3.id);
    expect([z1.id, z2.id, z3.id, z4.id]).toEqual(['orchard', 'cottage', 'cove', 'meadow']);
  });

  it('clamps computeZoomScroll inside [0, 960] x [0, 540] at zoom = 1, 1.5, 2 with zero -0', () => {
    const samplePoints = [
      [-500, -500],
      [0, 0],
      [240, 135],
      [480, 270],
      [720, 405],
      [960, 540],
      [1500, 1200],
    ] as const;

    for (const zoom of [1, 1.5, 2]) {
      const visW = VIEW_W / zoom;
      const visH = VIEW_H / zoom;
      for (const [fx, fy] of samplePoints) {
        const res = computeZoomScroll(fx, fy, zoom, VIEW_W, VIEW_H, SANCTUARY_W, SANCTUARY_H);
        expect(Object.is(res.scrollX, -0), `scrollX -0 at zoom=${zoom}`).toBe(false);
        expect(Object.is(res.scrollY, -0), `scrollY -0 at zoom=${zoom}`).toBe(false);

        const centerX = res.scrollX + VIEW_W * 0.5;
        const centerY = res.scrollY + VIEW_H * 0.5;
        const left = centerX - visW * 0.5;
        const right = centerX + visW * 0.5;
        const top = centerY - visH * 0.5;
        const bottom = centerY + visH * 0.5;
        expect(left, `left>=0 z=${zoom} f=(${fx},${fy})`).toBeGreaterThanOrEqual(-1e-6);
        expect(right, `right<=960 z=${zoom} f=(${fx},${fy})`).toBeLessThanOrEqual(SANCTUARY_W + 1e-6);
        expect(top, `top>=0 z=${zoom} f=(${fx},${fy})`).toBeGreaterThanOrEqual(-1e-6);
        expect(bottom, `bottom<=540 z=${zoom} f=(${fx},${fy})`).toBeLessThanOrEqual(SANCTUARY_H + 1e-6);
      }
    }

    // Exact corner scroll verification at zoom = 1
    expect(computeZoomScroll(0, 0, 1, VIEW_W, VIEW_H, SANCTUARY_W, SANCTUARY_H)).toEqual({
      scrollX: 0,
      scrollY: 0,
    });
    expect(computeZoomScroll(960, 540, 1, VIEW_W, VIEW_H, SANCTUARY_W, SANCTUARY_H)).toEqual({
      scrollX: 480,
      scrollY: 270,
    });
  });

  it('keeps computeDeadzoneFollow still inside deadzone and tracks smoothly outside deadzone', () => {
    // Strictly inside and on deadzone borders (default deadX=48, deadY=26)
    expect(computeDeadzoneFollow(240, 135, 240, 135)).toEqual({ x: 240, y: 135 });
    expect(computeDeadzoneFollow(240, 135, 270, 150)).toEqual({ x: 240, y: 135 });
    expect(computeDeadzoneFollow(240, 135, 288, 161)).toEqual({ x: 240, y: 135 });
    expect(computeDeadzoneFollow(240, 135, 192, 109)).toEqual({ x: 240, y: 135 });

    // Outside deadzone tracks by exact excess distance
    expect(computeDeadzoneFollow(240, 135, 310, 135)).toEqual({ x: 262, y: 135 });
    expect(computeDeadzoneFollow(240, 135, 170, 135)).toEqual({ x: 218, y: 135 });
    expect(computeDeadzoneFollow(240, 135, 240, 180)).toEqual({ x: 240, y: 154 });
    expect(computeDeadzoneFollow(240, 135, 240, 80)).toEqual({ x: 240, y: 106 });

    // Custom deadzone & no -0
    const zero = computeDeadzoneFollow(-0, -0, 5, -5, 10, 10);
    expect(Object.is(zero.x, -0)).toBe(false);
    expect(Object.is(zero.y, -0)).toBe(false);
    expect(zero).toEqual({ x: 0, y: 0 });
  });

  it('toggles placed decor flipX and preserves flipX & clamps coordinates [24..936]x[36..504] on deserialize', () => {
    expect(DECOR_MIN_X).toBe(24);
    expect(DECOR_MAX_X).toBe(936);
    expect(DECOR_MIN_Y).toBe(36);
    expect(DECOR_MAX_Y).toBe(504);

    const s = createInitialGameState();
    expect(togglePlacedDecorFlip(s, 'nonexistent_decor')).toBeNull();

    s.coins = 500;
    buyOrToggleDecor(s, 'hammock', 65, 620, 390);
    expect(s.placedDecor.find((p) => p.id === 'hammock')?.flipX).toBeUndefined();

    // Toggle undefined/false -> true -> false
    expect(togglePlacedDecorFlip(s, 'hammock')).toBe(true);
    expect(s.placedDecor.find((p) => p.id === 'hammock')?.flipX).toBe(true);
    expect(togglePlacedDecorFlip(s, 'hammock')).toBe(false);
    expect(s.placedDecor.find((p) => p.id === 'hammock')?.flipX).toBe(false);
    expect(togglePlacedDecorFlip(s, 'hammock')).toBe(true);

    // Deserialize preserves flipX (true/false/omitted) and clamps out-of-bounds coordinates
    const payload = JSON.stringify({
      placedDecor: [
        { id: 'hammock', x: -50, y: 10, flipX: true },
        { id: 'birdbath', x: 1200, y: 900, flipX: false },
        { id: 'mini_windmill', x: 700.4, y: 410.6 },
      ],
    });
    const restored = deserializeState(payload);
    expect(restored.placedDecor).toEqual([
      { id: 'hammock', x: 24, y: 36, flipX: true },
      { id: 'birdbath', x: 936, y: 504, flipX: false },
      { id: 'mini_windmill', x: 700, y: 411 },
    ]);
  });

  it('verifies all 4 Sprint 13 binary-alpha pixel sprite sheets exist on disk and are non-empty', () => {
    const sheets = [
      'trees_sheet.png',
      'structures_sheet.png',
      'decor_sheet_2.png',
      'critters_extra.png',
    ] as const;
    for (const file of sheets) {
      const full = join(rootDir, 'public', 'assets', 'sprites', file);
      expect(existsSync(full), `missing sprite sheet: ${file}`).toBe(true);
      expect(statSync(full).size, `empty sprite sheet: ${file}`).toBeGreaterThan(0);
    }
  });
});

describe('Sprint 14 Lily Pad Hop, Pair Bonds, Cat Barks & Achievements', () => {
  const fixedRng = (seq: readonly number[]): (() => number) => {
    let i = 0;
    return () => seq[i++ % seq.length];
  };

  it('initializes LilyHopState with 7 lanes, 3 lives, 45s timer, all 4 pad kinds & 2-3 dragonflies', () => {
    expect(LILY_LANES).toBe(7);
    expect(LILY_START_LIVES).toBe(3);
    expect(LILY_MAX_TIME).toBe(45);

    const state = createLilyHopState(fixedRng([0.5, 0.25, 0.75, 0.1, 0.9]));
    expect(state.phase).toBe('playing');
    expect(state.lives).toBe(LILY_START_LIVES);
    expect(state.timeLeft).toBe(LILY_MAX_TIME);
    expect(state.wave).toBe(1);
    expect(state.crossings).toBe(0);
    expect(state.playerRow).toBe(0);
    expect(state.laneSpeeds).toHaveLength(LILY_LANES);
    expect(state.laneSpeeds[0]).toBe(0);
    expect(state.laneSpeeds[LILY_LANES - 1]).toBe(0);

    const kinds = new Set(state.pads.map((p) => p.kind));
    expect(kinds.has('normal')).toBe(true);
    expect(kinds.has('lotus')).toBe(true);
    expect(kinds.has('wobble')).toBe(true);
    expect(kinds.has('koi_boost')).toBe(true);
    expect(state.dragonflies.length).toBeGreaterThanOrEqual(2);
    expect(state.dragonflies.length).toBeLessThanOrEqual(3);
  });

  it('handles normal pad landing, lotus bonus, koi_boost vault, finish crossing & safe south bank bounds', () => {
    const state = createLilyHopState(() => 0.5);
    // Down on starting bank is a no-op
    expect(tryHop(state, 'down')).toBe('none');
    // Left/right on south bank stays safe and clamps inside play area
    expect(tryHop(state, 'left')).toBe('hop');
    expect(state.playerX).toBe(240 - LILY_STEP_X);
    state.playerX = LILY_PLAY_LEFT;
    expect(tryHop(state, 'left')).toBe('none');
    state.playerX = LILY_PLAY_RIGHT;
    expect(tryHop(state, 'right')).toBe('none');

    // Controlled deterministic pond layout for exact mechanic assertions
    state.playerRow = 0;
    state.playerX = 200;
    state.score = 0;
    state.combo = 0;
    state.dragonflies = [];
    state.laneSpeeds = [0, 20, -20, 20, -20, 20, 0];
    state.pads = [
      { id: 101, row: 1, x: 200, radius: 21, kind: 'normal', wobbleTimer: 0, sunk: false, respawnTimer: 0 },
      { id: 102, row: 2, x: 200, radius: 21, kind: 'lotus', wobbleTimer: 0, sunk: false, respawnTimer: 0 },
      { id: 103, row: 3, x: 200, radius: 20, kind: 'koi_boost', wobbleTimer: 0, sunk: false, respawnTimer: 0 },
      { id: 104, row: 5, x: 200, radius: 21, kind: 'normal', wobbleTimer: 0, sunk: false, respawnTimer: 0 },
    ];

    // Normal pad landing: combo 1 -> +15
    expect(tryHop(state, 'up')).toBe('hop');
    expect(state.playerRow).toBe(1);
    expect(state.ridingPadId).toBe(101);
    expect(state.combo).toBe(1);
    expect(state.score).toBe(15);

    // Lotus pad landing: combo 2 -> +30 hop + 30 lotus bonus = +60 (total 75)
    expect(tryHop(state, 'up')).toBe('lotus');
    expect(state.playerRow).toBe(2);
    expect(state.combo).toBe(2);
    expect(state.score).toBe(75);

    // Koi boost pad at row 3 vaults +2 lanes to row 5 pad: combo 3 -> +45 (total 120)
    expect(tryHop(state, 'up')).toBe('koi');
    expect(state.playerRow).toBe(5);
    expect(state.ridingPadId).toBe(104);
    expect(state.score).toBe(120);

    // Finish row crossing from row 5 -> row 6: +120 + wave(1)*20 = +140 (total 260), wave advances to 2
    expect(tryHop(state, 'up', () => 0.5)).toBe('cross');
    expect(state.crossings).toBe(1);
    expect(state.wave).toBe(2);
    expect(state.playerRow).toBe(0);
    expect(state.ridingPadId).toBeNull();
    expect(state.score).toBe(260);
    expect(state.maxCombo).toBe(4);
  });

  it('sinks and respawns wobble pads, collects dragonflies, and ends run at 0 lives or timer expiry', () => {
    const state = createLilyHopState(() => 0.5);
    state.laneSpeeds = [0, 0, 0, 0, 0, 0, 0];
    state.pads = [
      { id: 201, row: 1, x: 240, radius: 19, kind: 'wobble', wobbleTimer: 0, sunk: false, respawnTimer: 0 },
      { id: 202, row: 2, x: 240, radius: 21, kind: 'normal', wobbleTimer: 0, sunk: false, respawnTimer: 0 },
    ];
    state.dragonflies = [
      { id: 301, row: 2, x: 240, speed: 0, collected: false, phase: 0 },
      { id: 302, row: 1, x: 266, speed: -20, collected: false, phase: 0 },
    ];

    // Step onto wobble pad -> wobbleTimer starts
    expect(tryHop(state, 'up')).toBe('hop');
    const wobble = state.pads[0];
    expect(wobble.wobbleTimer).toBeGreaterThan(0);

    // Drifting dragonfly crosses into pickup distance during stepLilyHop
    const bugEvt = stepLilyHop(state, 0.3);
    expect(bugEvt).toBe('bug');
    expect(state.dragonfliesCaught).toBe(1);
    expect(state.dragonflies[1].collected).toBe(true);

    // Waiting past sink duration (1.15s total) sinks pad & triggers splash (-1 life)
    const sinkEvt = stepLilyHop(state, 0.95);
    expect(sinkEvt).toBe('splash');
    expect(wobble.sunk).toBe(true);
    expect(state.lives).toBe(LILY_START_LIVES - 1);
    expect(state.combo).toBe(0);
    expect(state.playerRow).toBe(0);

    // Cannot land on sunk pad (triggers splash -1 life -> 1 life left)
    expect(tryHop(state, 'up')).toBe('splash');
    expect(state.lives).toBe(1);

    // Waiting past respawn duration (2.2s) restores pad cleanly
    stepLilyHop(state, 2.3);
    expect(wobble.sunk).toBe(false);
    expect(wobble.respawnTimer).toBe(0);

    // Hop onto row 1 then row 2 to catch dragonfly 301 directly on hop
    expect(tryHop(state, 'up')).toBe('hop');
    expect(tryHop(state, 'up')).toBe('bug');
    expect(state.dragonfliesCaught).toBe(2);

    // Hop left into open water with last life -> splash & phase === 'done'
    expect(tryHop(state, 'left')).toBe('splash');
    expect(state.lives).toBe(0);
    expect(state.phase).toBe('done');
    expect(tryHop(state, 'up')).toBe('none');

    // Timer expiry also transitions phase to 'done'
    const timed = createLilyHopState(() => 0.5);
    stepLilyHop(timed, LILY_MAX_TIME + 1);
    expect(timed.timeLeft).toBe(0);
    expect(timed.phase).toBe('done');
  });

  it('computes S/A/B/C Lily Pad Hop ranks & bounded coin/XP rewards', () => {
    expect(computeLilyRank(550)).toBe('S');
    expect(computeLilyRank(720)).toBe('S');
    expect(computeLilyRank(549)).toBe('A');
    expect(computeLilyRank(320)).toBe('A');
    expect(computeLilyRank(319)).toBe('B');
    expect(computeLilyRank(150)).toBe('B');
    expect(computeLilyRank(149)).toBe('C');
    expect(computeLilyRank(0)).toBe('C');

    // Minimum floor & NaN/negative safety
    expect(computeLilyRewards(0, 0, 0)).toEqual({ coins: 8, xp: 6 });
    expect(computeLilyRewards(-100, Number.NaN, -5)).toEqual({ coins: 8, xp: 6 });

    const good = computeLilyRewards(380, 2, 3);
    expect(good.coins).toBe(Math.round(380 / 11) + 16 + 12);
    expect(good.xp).toBe(Math.round(380 / 18) + 12);
  });

  it('validates all 7 PAIR_BONDS reference valid CAT_BREEDS, combine cleanly & support symmetric lookup', () => {
    expect(PAIR_BONDS).toHaveLength(7);
    const validIds = new Set<string>(CAT_BREEDS.map((b) => b.id));
    const uniqueBondIds = new Set<string>();
    const coveredBreeds = new Set<string>();

    for (const bond of PAIR_BONDS) {
      expect(uniqueBondIds.has(bond.id), `duplicate bond ${bond.id}`).toBe(false);
      uniqueBondIds.add(bond.id);
      expect(validIds.has(bond.breeds[0]), `unknown breed ${bond.breeds[0]}`).toBe(true);
      expect(validIds.has(bond.breeds[1]), `unknown breed ${bond.breeds[1]}`).toBe(true);
      expect(bond.breeds[0]).not.toBe(bond.breeds[1]);
      expect(bond.name.trim().length).toBeGreaterThan(0);
      expect(bond.nameVi.trim().length).toBeGreaterThan(0);
      expect(bond.shortTag.trim().length).toBeGreaterThan(0);
      expect(bond.shortTagVi.trim().length).toBeGreaterThan(0);
      coveredBreeds.add(bond.breeds[0]);
      coveredBreeds.add(bond.breeds[1]);
    }
    expect(coveredBreeds.size).toBe(CAT_BREEDS.length);

    // Active bond filtering & deduplication
    expect(getActivePairBonds(['mochi'])).toEqual([]);
    const twoActive = getActivePairBonds(['mochi', 'sesame', 'matcha', 'mochi']);
    expect(twoActive.map((b) => b.id)).toEqual(['stripe_brigade', 'tea_and_mochi']);

    // Combine bonuses: empty -> neutral 1.0 multipliers, subset -> exact sum
    expect(combinePairBondBonuses([])).toEqual({ hpMult: 1, atkMult: 1, critBonus: 0, coinMult: 1 });
    expect(combinePairBondBonuses(twoActive)).toEqual({
      hpMult: 1.08,
      atkMult: 1.06,
      critBonus: 0,
      coinMult: 1,
    });
    expect(combinePairBondBonuses(PAIR_BONDS)).toEqual({
      hpMult: 1.2,
      atkMult: 1.2,
      critBonus: 0.08,
      coinMult: 1.12,
    });

    // Breed lookup & symmetric areBondedPair
    expect(getBondsForBreed('mochi').map((b) => b.id)).toEqual(['stripe_brigade', 'tea_and_mochi', 'rose_court']);
    expect(getBondsForBreed('golden').map((b) => b.id)).toEqual(['sunset_mariners']);
    expect(areBondedPair('mochi', 'sesame')?.id).toBe('stripe_brigade');
    expect(areBondedPair('sesame', 'mochi')?.id).toBe('stripe_brigade');
    expect(areBondedPair('golden', 'jade')?.id).toBe('sunset_mariners');
    expect(areBondedPair('jade', 'golden')?.id).toBe('sunset_mariners');
    expect(areBondedPair('mochi', 'mochi')).toBeUndefined();
    expect(areBondedPair('mochi', 'jade')).toBeUndefined();
  });

  it('ensures all 11 CAT_BREEDS have non-empty EN/VI bios & >= 3 barks, and pickCatBark avoids repeats', () => {
    expect(CAT_BREEDS).toHaveLength(11);
    for (const breed of CAT_BREEDS) {
      expect(breed.bio.trim().length, `${breed.id} bio`).toBeGreaterThan(0);
      expect(breed.bioVi.trim().length, `${breed.id} bioVi`).toBeGreaterThan(0);
      expect(breed.barks.length, `${breed.id} barks >= 3`).toBeGreaterThanOrEqual(3);
      expect(breed.barksVi.length, `${breed.id} barksVi >= 3`).toBeGreaterThanOrEqual(3);
      for (const line of [...breed.barks, ...breed.barksVi]) {
        expect(line.trim().length, `${breed.id} bark text`).toBeGreaterThan(0);
      }
    }

    const contexts: readonly CatBarkContext[] = ['idle', 'clear', 'drizzle', 'petals', 'night', 'buddy'];
    for (const lang of ['en', 'vi'] as const) {
      for (const ctx of contexts) {
        const first = pickCatBark('mochi', lang, ctx, undefined, () => 0.0);
        const second = pickCatBark('mochi', lang, ctx, first, () => 0.0);
        expect(first.length).toBeGreaterThan(0);
        expect(second.length).toBeGreaterThan(0);
        expect(second, `${lang}/${ctx} should not repeat lastBark`).not.toBe(first);
      }
    }

    // Unknown breed safely falls back to first breed (Mochi)
    const fallbackBark = pickCatBark('nonexistent_cat', 'en', 'idle', undefined, () => 0.0);
    expect(CAT_BREEDS[0].barks).toContain(fallbackBark);
  });

  it('unlocks lily_hopper & golden_frog_ace via applyLilyHopResult + evaluateAchievements and safely migrates save stats', () => {
    const s = createInitialGameState();
    const startCoins = s.coins;

    // Below both thresholds (0 crossings, score 180)
    const firstBest = applyLilyHopResult(s, 180, 24, 15, 0);
    expect(firstBest).toBe(true);
    expect(s.stats.lilyHopGames).toBe(1);
    expect(s.stats.lilyHopCrossings).toBe(0);
    expect(s.stats.bestLilyHopScore).toBe(180);
    expect(s.coins).toBe(startCoins + 24);
    let unlocked = evaluateAchievements(s).map((a) => a.id);
    expect(unlocked).not.toContain('lily_hopper');
    expect(unlocked).not.toContain('golden_frog_ace');

    // First crossing with lower score -> unlocks lily_hopper only, best score preserved
    const secondBest = applyLilyHopResult(s, 140, 20, 12, 1);
    expect(secondBest).toBe(false);
    expect(s.stats.bestLilyHopScore).toBe(180);
    expect(s.stats.lilyHopCrossings).toBe(1);
    unlocked = evaluateAchievements(s).map((a) => a.id);
    expect(unlocked).toContain('lily_hopper');
    expect(unlocked).not.toContain('golden_frog_ace');

    // Score 350+ -> unlocks golden_frog_ace
    const thirdBest = applyLilyHopResult(s, 360, 48, 28, 2);
    expect(thirdBest).toBe(true);
    expect(s.stats.bestLilyHopScore).toBe(360);
    expect(s.stats.lilyHopCrossings).toBe(3);
    expect(s.stats.lilyHopGames).toBe(3);
    unlocked = evaluateAchievements(s).map((a) => a.id);
    expect(unlocked).toContain('golden_frog_ace');

    // Save migration: missing, negative, NaN/null/string stats sanitize cleanly to 0
    const missing = deserializeState(JSON.stringify({ coins: 50, stats: { totalPets: 3 } }));
    expect(missing.stats.bestLilyHopScore).toBe(0);
    expect(missing.stats.lilyHopGames).toBe(0);
    expect(missing.stats.lilyHopCrossings).toBe(0);

    const badStats = deserializeState(
      JSON.stringify({
        coins: 50,
        stats: { bestLilyHopScore: -42, lilyHopGames: 'oops', lilyHopCrossings: null },
      }),
    );
    expect(badStats.stats.bestLilyHopScore).toBe(0);
    expect(badStats.stats.lilyHopGames).toBe(0);
    expect(badStats.stats.lilyHopCrossings).toBe(0);

    const nanStats = deserializeState(
      JSON.stringify({
        coins: 50,
        stats: { bestLilyHopScore: Number.NaN, lilyHopGames: Number.POSITIVE_INFINITY, lilyHopCrossings: -1 },
      }),
    );
    expect(nanStats.stats.bestLilyHopScore).toBe(0);
    expect(nanStats.stats.lilyHopGames).toBe(0);
    expect(nanStats.stats.lilyHopCrossings).toBe(0);

    const validFloats = deserializeState(
      JSON.stringify({
        coins: 50,
        stats: { bestLilyHopScore: 412.9, lilyHopGames: 5.7, lilyHopCrossings: 9.2 },
      }),
    );
    expect(validFloats.stats.bestLilyHopScore).toBe(412);
    expect(validFloats.stats.lilyHopGames).toBe(5);
    expect(validFloats.stats.lilyHopCrossings).toBe(9);
  });
});

describe('Sprint 15 Campaign Expansion Pt.1 — Ch.6 Volcano Forge & Ch.7 Frost Glacier', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('defines 4 new enemies on enemies_2 (rows 0..3) and 2 bosses on bosses_2 (rows 0..1) with traits', () => {
    const regulars = [
      ['ember_beetle', 0],
      ['cinder_imp', 1],
      ['frost_puffin', 2],
      ['glacier_walrus', 3],
    ] as const;
    for (const [id, row] of regulars) {
      const def = ENEMIES[id];
      expect(def.sheet, `${id} sheet`).toBe('enemies_2');
      expect(def.rowIndex, `${id} rowIndex`).toBe(row);
      expect(def.name.trim().length).toBeGreaterThan(0);
      expect(def.nameVi.trim().length).toBeGreaterThan(0);
      expect(def.isBoss).toBeFalsy();
      expect(def.hp).toBeGreaterThan(100);
      expect(def.atk).toBeGreaterThan(20);
    }
    expect(ENEMIES.ember_beetle.armor).toBeGreaterThan(0);
    expect(ENEMIES.cinder_imp.moveSpeed).toBeGreaterThan(ENEMIES.ember_beetle.moveSpeed);
    expect(ENEMIES.frost_puffin.attackRange).toBeGreaterThanOrEqual(50);
    expect(ENEMIES.frost_puffin.chillSlow).toBeGreaterThan(0);
    expect(ENEMIES.glacier_walrus.knockbackResist).toBeGreaterThanOrEqual(0.6);

    expect(ENEMIES.magma_tortoise.sheet).toBe('bosses_2');
    expect(ENEMIES.magma_tortoise.rowIndex).toBe(0);
    expect(ENEMIES.magma_tortoise.isBoss).toBe(true);
    expect(ENEMIES.magma_tortoise.armor).toBeGreaterThan(0);
    expect(ENEMIES.magma_tortoise.knockbackResist).toBeGreaterThanOrEqual(0.75);

    expect(ENEMIES.yeti_penguin.sheet).toBe('bosses_2');
    expect(ENEMIES.yeti_penguin.rowIndex).toBe(1);
    expect(ENEMIES.yeti_penguin.isBoss).toBe(true);
    expect(ENEMIES.yeti_penguin.chillSlow).toBeGreaterThan(0);
    expect(ENEMIES.yeti_penguin.hp).toBeGreaterThan(ENEMIES.magma_tortoise.hp);
  });

  it('maintains smooth monotonic base HP, recommended level & economy progression across all 30 stages', () => {
    expect(STAGES).toHaveLength(30);
    for (let i = 0; i < STAGES.length; i++) {
      const st = STAGES[i];
      expect(st.name.trim().length).toBeGreaterThan(0);
      expect(st.nameVi.trim().length).toBeGreaterThan(0);
      expect(st.waves.length).toBeGreaterThanOrEqual(4);
      expect(st.rewardCoins).toBeGreaterThan(0);
      expect(st.firstClearBonus).toBeGreaterThan(0);
      for (const w of st.waves) {
        expect(ENEMIES[w.enemyId], `${st.id} enemy ${w.enemyId}`).toBeDefined();
        expect(w.count).toBeGreaterThan(0);
        expect(w.spacingSec).toBeGreaterThan(0);
      }
      if (i > 0) {
        const prev = STAGES[i - 1];
        expect(st.enemyBaseHp, `${st.id} base HP > ${prev.id}`).toBeGreaterThan(prev.enemyBaseHp);
        expect(st.recommendedLv, `${st.id} recLv >= ${prev.id}`).toBeGreaterThanOrEqual(prev.recommendedLv);
      }
    }

    // Within each chapter, X-3 boss stage offers strictly higher reward & firstClearBonus than X-1 and X-2
    for (let ch = 1; ch <= 10; ch++) {
      const [s1, s2, s3] = STAGES.filter((s) => s.chapter === ch);
      expect(s2.rewardCoins, `ch${ch} s2 > s1 coins`).toBeGreaterThan(s1.rewardCoins);
      expect(s3.rewardCoins, `ch${ch} s3 > s2 coins`).toBeGreaterThan(s2.rewardCoins);
      expect(s3.firstClearBonus, `ch${ch} s3 > s2 bonus`).toBeGreaterThan(s2.firstClearBonus);
    }

    // Chapter boss coin rewards climb cleanly from Ch.1 through Ch.10
    for (let ch = 2; ch <= 10; ch++) {
      const prevBoss = STAGES.find((s) => s.id === `ch${ch - 1}_3`)!;
      const curBoss = STAGES.find((s) => s.id === `ch${ch}_3`)!;
      expect(curBoss.rewardCoins, `ch${ch}_3 reward > ch${ch - 1}_3`).toBeGreaterThan(prevBoss.rewardCoins);
    }
  });

  it('computes pure enemy armor, knockback resistance, chill slow, and Endless wave regular gating', () => {
    expect(applyEnemyArmor(100, 0)).toBe(100);
    expect(applyEnemyArmor(100, 0.25)).toBe(75);
    expect(applyEnemyArmor(100, 0.28)).toBe(72);
    expect(applyEnemyArmor(1, 0.75)).toBe(1);
    expect(applyEnemyArmor(100, 99)).toBe(25); // clamped to 0.75
    expect(applyEnemyArmor(Number.NaN, -5)).toBe(1);

    expect(applyKnockbackResist(20, 0, false)).toBe(20);
    expect(applyKnockbackResist(20, 0.35, false)).toBe(13);
    expect(applyKnockbackResist(20, 0.7, false)).toBe(6);
    expect(applyKnockbackResist(20, 0, true)).toBe(7); // baseline boss stability (0.65 resist)
    expect(applyKnockbackResist(20, 0.8, true)).toBe(4); // Pyroclast 0.8 resist
    expect(applyKnockbackResist(20, 0.75, true)).toBe(5); // Lord Shiver 0.75 resist

    expect(applyChillSpeed(80, 0, 0.35)).toBe(80);
    expect(applyChillSpeed(80, -1, 0.35)).toBe(80);
    expect(applyChillSpeed(80, 2.0, 0.25)).toBe(60);
    expect(applyChillSpeed(80, 2.6, 0.35)).toBe(52);
    expect(applyChillSpeed(100, 1.5, 0.99)).toBe(35); // clamped to 0.65

    // Early Endless waves stay classic (Ch.1-5 regulars); Wave 6+ rotates in Ch.6-7 enemies!
    const earlySet = new Set(['crow', 'slime', 'crab', 'raccoon']);
    for (const wn of [1, 2, 4, 5]) {
      for (const ent of buildEndlessWave(wn)) {
        expect(earlySet.has(ent.enemyId), `wave ${wn} early pool ${ent.enemyId}`).toBe(true);
      }
    }
    const lateSeen = new Set<string>();
    for (const wn of [6, 7, 8, 9, 10]) {
      for (const ent of buildEndlessWave(wn)) lateSeen.add(ent.enemyId);
    }
    expect(lateSeen.has('ember_beetle') || lateSeen.has('cinder_imp')).toBe(true);
    expect(lateSeen.has('frost_puffin') || lateSeen.has('glacier_walrus')).toBe(true);
  });

  it('unlocks magma_cracker & frost_thawer achievements via defeatedBosses or clearedStages', () => {
    const s1 = createInitialGameState();
    s1.stats.defeatedBosses = ['magma_tortoise'];
    let unlocked = evaluateAchievements(s1).map((a) => a.id);
    expect(unlocked).toContain('magma_cracker');
    expect(unlocked).not.toContain('frost_thawer');

    const s2 = createInitialGameState();
    s2.clearedStages.push('ch7_3');
    unlocked = evaluateAchievements(s2).map((a) => a.id);
    expect(unlocked).toContain('frost_thawer');
    expect(unlocked).not.toContain('magma_cracker');
  });

  it('validates CH6_VOLCANO_BEATS, CH7_GLACIER_BEATS, i18n keys, and all 11 Sprint 15 assets on disk', () => {
    for (const k of ['storyCh6', 'storyCh7', 'storyCh6Title', 'storyCh7Title'] as const) {
      expect(t('en', k).trim().length).toBeGreaterThan(0);
      expect(t('vi', k).trim().length).toBeGreaterThan(0);
    }

    const arcs = [
      { name: 'CH6_VOLCANO_BEATS', beats: CH6_VOLCANO_BEATS, art: 'story_ch6_volcano', bossFrame: 0 },
      { name: 'CH7_GLACIER_BEATS', beats: CH7_GLACIER_BEATS, art: 'story_ch7_glacier', bossFrame: 1 },
    ] as const;
    for (const arc of arcs) {
      expect(arc.beats.length).toBeGreaterThanOrEqual(3);
      let sawBossBust = false;
      for (const beat of arc.beats) {
        expect(beat.artKey).toBe(arc.art);
        expect(beat.speaker.trim().length).toBeGreaterThan(0);
        expect(beat.speakerVi.trim().length).toBeGreaterThan(0);
        expect(beat.text.trim().length).toBeGreaterThan(0);
        expect(beat.textVi.trim().length).toBeGreaterThan(0);
        if (beat.portraitSheet === 'boss_portraits_2') {
          expect(beat.portraitFrame).toBe(arc.bossFrame);
          sawBossBust = true;
        }
      }
      expect(sawBossBust, `${arc.name} includes boss_portraits_2 beat`).toBe(true);
    }

    const requiredAssets = [
      join('public', 'assets', 'bg', 'bg_ch6_far.png'),
      join('public', 'assets', 'bg', 'bg_ch6_mid.png'),
      join('public', 'assets', 'bg', 'bg_ch6_road.png'),
      join('public', 'assets', 'bg', 'bg_ch7_far.png'),
      join('public', 'assets', 'bg', 'bg_ch7_mid.png'),
      join('public', 'assets', 'bg', 'bg_ch7_road.png'),
      join('public', 'assets', 'sprites', 'enemies_sheet_2.png'),
      join('public', 'assets', 'sprites', 'bosses_sheet_2.png'),
      join('public', 'assets', 'sprites', 'boss_portraits_2.png'),
      join('public', 'assets', 'art', 'story_ch6_volcano.png'),
      join('public', 'assets', 'art', 'story_ch7_glacier.png'),
    ];
    for (const rel of requiredAssets) {
      const full = join(rootDir, rel);
      expect(existsSync(full), `missing Sprint 15 asset: ${rel}`).toBe(true);
      expect(statSync(full).size, `empty Sprint 15 asset: ${rel}`).toBeGreaterThan(0);
    }
  });
});

describe('Sprint 16 Grand Finale — Ch.8-10, 10-Boss Rush & 6-Slot Squad Deck', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('validates CH8_STARLIGHT_BEATS, CH9_CORAL_BEATS & CH10_SKY_BEATS portraits, artKeys & 0 missing glyphs across all 3 BMFont XMLs', () => {
    const arcs = [
      { name: 'CH8_STARLIGHT_BEATS', beats: CH8_STARLIGHT_BEATS, art: 'story_ch8_starlight', bossFrame: 0 },
      { name: 'CH9_CORAL_BEATS', beats: CH9_CORAL_BEATS, art: 'story_ch9_coral', bossFrame: 1 },
      { name: 'CH10_SKY_BEATS', beats: CH10_SKY_BEATS, art: 'story_ch10_sky', bossFrame: 2 },
    ] as const;

    const validSheets = new Set(['portraits', 'boss_portraits', 'boss_portraits_2', 'boss_portraits_3']);
    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });

    const missing: string[] = [];
    for (const arc of arcs) {
      expect(arc.beats.length, `${arc.name} >= 3 beats`).toBeGreaterThanOrEqual(3);
      let sawBossBust = false;
      for (const beat of arc.beats) {
        expect(beat.artKey, `${arc.name} artKey`).toBe(arc.art);
        expect(beat.speaker.trim().length).toBeGreaterThan(0);
        expect(beat.speakerVi.trim().length).toBeGreaterThan(0);
        expect(beat.text.trim().length).toBeGreaterThan(0);
        expect(beat.textVi.trim().length).toBeGreaterThan(0);

        const sheet = beat.portraitSheet ?? 'portraits';
        expect(validSheets.has(sheet), `${arc.name} valid sheet ${sheet}`).toBe(true);
        expect(Number.isInteger(beat.portraitFrame)).toBe(true);
        expect(beat.portraitFrame).toBeGreaterThanOrEqual(0);
        if (sheet === 'boss_portraits_3') {
          expect(beat.portraitFrame).toBeLessThanOrEqual(2);
          expect(beat.portraitFrame).toBe(arc.bossFrame);
          sawBossBust = true;
        } else if (sheet === 'boss_portraits_2') {
          expect(beat.portraitFrame).toBeLessThanOrEqual(1);
        } else if (sheet === 'boss_portraits') {
          expect(beat.portraitFrame).toBeLessThanOrEqual(3);
        } else {
          expect(beat.portraitFrame).toBeLessThanOrEqual(7);
        }

        for (const field of [beat.speaker, beat.speakerVi, beat.text, beat.textVi]) {
          for (const ch of field.normalize('NFC')) {
            const cp = ch.codePointAt(0)!;
            if (cp === 10 || cp === 13 || cp === 9 || cp > 0xffff) continue;
            for (const font of fontSets) {
              if (!font.ids.has(cp)) {
                missing.push(`${font.fileName}:${arc.name}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
              }
            }
          }
        }
      }
      expect(sawBossBust, `${arc.name} uses boss_portraits_3`).toBe(true);
    }

    // Also verify Ch.8-10 boss banter lines across all 3 BMFont XMLs
    for (const ch of [8, 9, 10]) {
      const b = BOSS_BANTER_BY_CHAPTER[ch];
      for (const field of [b.speakerEn, b.speakerVi, b.lineEn, b.lineVi]) {
        for (const c of field.normalize('NFC')) {
          const cp = c.codePointAt(0)!;
          if (cp === 10 || cp === 13 || cp === 9 || cp > 0xffff) continue;
          for (const font of fontSets) {
            if (!font.ids.has(cp)) {
              missing.push(`${font.fileName}:banter_ch${ch}:${c}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
            }
          }
        }
      }
    }
    expect(missing, 'missing EN/VI BMFont glyphs in Ch.8-10 arcs/banter').toEqual([]);
  });

  it('unlocks star_scholar, reef_gourmet, sky_champion & boss_rush_legend achievements cleanly', () => {
    const s1 = createInitialGameState();
    s1.stats.defeatedBosses = ['astral_owl'];
    let unlocked = evaluateAchievements(s1).map((a) => a.id);
    expect(unlocked).toContain('star_scholar');
    expect(unlocked).not.toContain('reef_gourmet');

    const s2 = createInitialGameState();
    s2.clearedStages.push('ch9_3');
    unlocked = evaluateAchievements(s2).map((a) => a.id);
    expect(unlocked).toContain('reef_gourmet');
    expect(unlocked).not.toContain('sky_champion');

    const s3 = createInitialGameState();
    s3.stats.defeatedBosses = ['celestial_dragon'];
    unlocked = evaluateAchievements(s3).map((a) => a.id);
    expect(unlocked).toContain('sky_champion');

    const s4 = createInitialGameState();
    s4.stats.bestBossRushCleared = 9;
    expect(evaluateAchievements(s4).map((a) => a.id)).not.toContain('boss_rush_legend');
    s4.stats.bestBossRushCleared = 10;
    expect(evaluateAchievements(s4).map((a) => a.id)).toContain('boss_rush_legend');
  });

  it('validates BOSS_RUSH_ORDER (10 chapters, valid IDs, monotonic scaling), advanceBossRush, formatRushTime & rewards', () => {
    expect(BOSS_RUSH_ORDER).toHaveLength(10);
    expect(SNACK_WAGON_HEAL_PCT).toBeGreaterThan(0);
    expect(SNACK_HERO_HEAL_PCT).toBeGreaterThan(0);
    expect(SNACK_ENERGY_BONUS).toBeGreaterThan(0);

    for (let i = 0; i < BOSS_RUSH_ORDER.length; i++) {
      const e = BOSS_RUSH_ORDER[i];
      expect(e.index).toBe(i);
      expect(e.chapter).toBe(i + 1);
      expect(ENEMIES[e.bossId as keyof typeof ENEMIES]?.isBoss, `boss ${e.bossId}`).toBe(true);
      expect(ENEMIES[e.escortId as keyof typeof ENEMIES], `escort ${e.escortId}`).toBeDefined();
      if (i > 0) {
        const prev = BOSS_RUSH_ORDER[i - 1];
        expect(e.hpScale, `rush[${i}] hpScale >= prev`).toBeGreaterThanOrEqual(prev.hpScale);
        expect(e.atkScale, `rush[${i}] atkScale >= prev`).toBeGreaterThanOrEqual(prev.atkScale);
      }
    }

    // Classic tier (5 bosses)
    const classic = createBossRushState('classic');
    expect(classic.tier).toBe('classic');
    expect(classic.totalBosses).toBe(5);
    expect(classic.finished).toBe(false);
    expect(getCurrentRushEntry(classic)?.bossId).toBe('baron_crow');
    for (let i = 0; i < 4; i++) {
      classic.elapsedSec = (i + 1) * 12.5;
      expect(advanceBossRush(classic)).toEqual({ completed: false, snackHeal: true });
    }
    classic.elapsedSec = 65.25;
    expect(advanceBossRush(classic)).toEqual({ completed: true, snackHeal: false });
    expect(classic.finished).toBe(true);
    expect(classic.clearedCount).toBe(5);
    expect(classic.splitsSec).toHaveLength(5);
    expect(getCurrentRushEntry(classic)).toBeNull();
    // Idempotent once finished
    expect(advanceBossRush(classic)).toEqual({ completed: true, snackHeal: false });
    expect(classic.clearedCount).toBe(5);
    expect(classic.splitsSec).toHaveLength(5);

    // Full tier (10 bosses)
    const full = createBossRushState('full');
    expect(full.totalBosses).toBe(10);
    for (let i = 0; i < 9; i++) {
      full.elapsedSec = (i + 1) * 15;
      expect(advanceBossRush(full)).toEqual({ completed: false, snackHeal: true });
    }
    expect(getCurrentRushEntry(full)?.bossId).toBe('celestial_dragon');
    full.elapsedSec = 160;
    expect(advanceBossRush(full)).toEqual({ completed: true, snackHeal: false });
    expect(full.clearedCount).toBe(10);
    expect(advanceBossRush(full)).toEqual({ completed: true, snackHeal: false });
    expect(full.clearedCount).toBe(10);

    // formatRushTime formatting & edge clamping
    expect(formatRushTime(0)).toBe('00:00');
    expect(formatRushTime(9.9)).toBe('00:09');
    expect(formatRushTime(75)).toBe('01:15');
    expect(formatRushTime(605)).toBe('10:05');
    expect(formatRushTime(-25)).toBe('00:00');
    expect(formatRushTime(Number.NaN)).toBe('00:00');

    // computeBossRushRewards bounds, completion bonuses & scaling
    expect(computeBossRushRewards(0, false, 'full')).toEqual({ coins: 0, xp: 0 });
    expect(computeBossRushRewards(-3, false, 'classic')).toEqual({ coins: 0, xp: 0 });
    const fullPartial = computeBossRushRewards(5, false, 'full');
    const fullClear = computeBossRushRewards(10, true, 'full');
    const classicClear = computeBossRushRewards(5, true, 'classic');
    expect(fullPartial.coins).toBeGreaterThan(0);
    expect(classicClear.coins).toBeGreaterThan(computeBossRushRewards(5, false, 'classic').coins);
    expect(fullClear.coins).toBeGreaterThan(classicClear.coins);
    expect(fullClear.xp).toBeGreaterThan(classicClear.xp);
    // Clamped above max bosses
    expect(computeBossRushRewards(99, true, 'full')).toEqual(fullClear);
    expect(computeBossRushRewards(99, true, 'classic')).toEqual(classicClear);
  });

  it('validates 6-slot squad deck ops, recruitCat auto-add up to 6, presets, applyBossRushResult & save migration', () => {
    expect(MAX_SQUAD_DECK).toBe(6);

    const s = createInitialGameState();
    expect(getEffectiveBattleDeck(s)).toEqual(['mochi']);

    // Cannot toggle unowned or remove last remaining cat
    expect(toggleDeckCat(s, 'sesame')).toEqual({ ok: false, inDeck: false, reason: 'not_owned' });
    expect(toggleDeckCat(s, 'mochi')).toEqual({ ok: false, inDeck: true, reason: 'min_one' });

    // Recruit 6 more cats (7 owned total) -> squadDeck auto-adds only up to MAX_SQUAD_DECK (6)
    s.coins = 50000;
    const toRecruit = ['sesame', 'matcha', 'cloud', 'midnight', 'sakura', 'golden'] as const;
    for (const id of toRecruit) {
      expect(recruitCat(s, id), `recruit ${id}`).toBe(true);
    }
    expect(s.ownedCats).toHaveLength(7);
    expect(s.squadDeck).toHaveLength(6);
    expect(s.squadDeck).not.toContain('golden');

    // Full deck blocks adding 7th until one is removed
    expect(toggleDeckCat(s, 'golden')).toEqual({ ok: false, inDeck: false, reason: 'full' });
    expect(toggleDeckCat(s, 'cloud')).toEqual({ ok: true, inDeck: false });
    expect(s.squadDeck).toHaveLength(5);
    expect(toggleDeckCat(s, 'golden')).toEqual({ ok: true, inDeck: true });
    expect(s.squadDeck).toHaveLength(6);
    expect(s.squadDeck).toContain('golden');

    // Presets ('balanced' prioritizes diverse high-power roles; 'fast' picks lowest deployCost)
    const fastDeck = applyDeckPreset(s, 'fast');
    expect(fastDeck).toHaveLength(6);
    expect(s.squadDeck).toEqual(fastDeck);
    expect(fastDeck[0]).toBe('mochi'); // 30 energy cheapest
    expect(fastDeck).not.toContain('golden'); // 90 energy costliest

    const balDeck = applyDeckPreset(s, 'balanced');
    expect(balDeck).toHaveLength(6);
    expect(s.squadDeck).toEqual(balDeck);
    expect(balDeck).toContain('golden'); // high-power legend included

    // applyBossRushResult updates bestBossRushCleared & fastest full clear time only when strictly faster
    const coinsBefore = s.coins;
    applyBossRushResult(s, 6, 95.5, false, 300, 40);
    expect(s.coins).toBe(coinsBefore + 300);
    expect(s.stats.bestBossRushCleared).toBe(6);
    expect(s.stats.bestBossRushTimeSec).toBe(0); // incomplete run does not set fastest full time

    applyBossRushResult(s, 10, 182.456, true, 1200, 120);
    expect(s.stats.bestBossRushCleared).toBe(10);
    expect(s.stats.bestBossRushTimeSec).toBe(182.46);

    applyBossRushResult(s, 10, 210.0, true, 1200, 0); // slower -> keep 182.46
    expect(s.stats.bestBossRushTimeSec).toBe(182.46);

    applyBossRushResult(s, 10, 149.12, true, 1200, 0); // faster -> update!
    expect(s.stats.bestBossRushTimeSec).toBe(149.12);

    applyBossRushResult(s, 4, 40.0, false, 100, 0); // lower cleared -> keep 10 & 149.12
    expect(s.stats.bestBossRushCleared).toBe(10);
    expect(s.stats.bestBossRushTimeSec).toBe(149.12);

    // deserializeState legacy save migration & sanitization
    const legacy = deserializeState(
      JSON.stringify({
        coins: 200,
        ownedCats: ['mochi', 'sesame', 'matcha', 'cloud', 'midnight', 'sakura', 'golden'],
      }),
    );
    expect(legacy.squadDeck).toEqual(['mochi', 'sesame', 'matcha', 'cloud', 'midnight', 'sakura']);
    expect(legacy.stats.bestBossRushCleared).toBe(0);
    expect(legacy.stats.bestBossRushTimeSec).toBe(0);

    const messy = deserializeState(
      JSON.stringify({
        ownedCats: ['mochi', 'sesame', 'matcha'],
        squadDeck: ['ghost_cat', 'sesame', 'sesame', 'jade', 'matcha', 123],
        stats: { bestBossRushCleared: 42, bestBossRushTimeSec: -99 },
      }),
    );
    expect(messy.squadDeck).toEqual(['sesame', 'matcha']);
    expect(messy.stats.bestBossRushCleared).toBe(10); // clamped to 10
    expect(messy.stats.bestBossRushTimeSec).toBe(0); // negative clamped to 0

    const emptyDeckFallback = deserializeState(
      JSON.stringify({
        ownedCats: ['mochi', 'sesame'],
        squadDeck: ['unowned_only'],
        stats: { bestBossRushCleared: -5, bestBossRushTimeSec: 'bad' },
      }),
    );
    expect(emptyDeckFallback.squadDeck).toEqual(['mochi', 'sesame']);
    expect(emptyDeckFallback.stats.bestBossRushCleared).toBe(0);
    expect(emptyDeckFallback.stats.bestBossRushTimeSec).toBe(0);
  });

  it('verifies all 15 Sprint 16 active PNG assets exist on disk and are non-empty', () => {
    const requiredAssets = [
      join('public', 'assets', 'bg', 'bg_ch8_far.png'),
      join('public', 'assets', 'bg', 'bg_ch8_mid.png'),
      join('public', 'assets', 'bg', 'bg_ch8_road.png'),
      join('public', 'assets', 'bg', 'bg_ch9_far.png'),
      join('public', 'assets', 'bg', 'bg_ch9_mid.png'),
      join('public', 'assets', 'bg', 'bg_ch9_road.png'),
      join('public', 'assets', 'bg', 'bg_ch10_far.png'),
      join('public', 'assets', 'bg', 'bg_ch10_mid.png'),
      join('public', 'assets', 'bg', 'bg_ch10_road.png'),
      join('public', 'assets', 'sprites', 'enemies_sheet_3.png'),
      join('public', 'assets', 'sprites', 'bosses_sheet_3.png'),
      join('public', 'assets', 'sprites', 'boss_portraits_3.png'),
      join('public', 'assets', 'art', 'story_ch8_starlight.png'),
      join('public', 'assets', 'art', 'story_ch9_coral.png'),
      join('public', 'assets', 'art', 'story_ch10_sky.png'),
    ];
    expect(requiredAssets).toHaveLength(15);
    for (const rel of requiredAssets) {
      const full = join(rootDir, rel);
      expect(existsSync(full), `missing Sprint 16 asset: ${rel}`).toBe(true);
      expect(statSync(full).size, `empty Sprint 16 asset: ${rel}`).toBeGreaterThan(0);
    }
  });
});

describe('Sprint 17 Mega-Pack — 8 Biomes/40 Fish, 32 Hats (Tết Pack), 16 Weapons & 5 Seasons', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('covers all 16 fish_sheet_3 frames (0..15), 14 hats_sheet_3 frames (0..13) & 6 weapons_sheet_3 frames (0..5)', () => {
    expect(FISHING_SPOTS).toHaveLength(8);
    expect(FISH_CATALOG).toHaveLength(40);
    const fishSheet3 = FISH_CATALOG.filter((f) => f.sheet === 'fish_sheet_3');
    expect(fishSheet3).toHaveLength(16);
    expect(fishSheet3.map((f) => f.frame).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 16 }, (_, i) => i),
    );
    for (const spot of FISHING_SPOTS) {
      const pool = FISH_CATALOG.filter((f) => f.spots.includes(spot.id));
      expect(pool.length, `spot ${spot.id} >= 5 fish`).toBeGreaterThanOrEqual(5);
    }

    expect(HATS).toHaveLength(32);
    expect(new Set(HATS.map((h) => h.id)).size).toBe(32);
    const hatsSheet3 = HATS.filter((h) => h.sheet === 'hats_sheet_3');
    expect(hatsSheet3).toHaveLength(14);
    expect(hatsSheet3.map((h) => h.frame).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 14 }, (_, i) => i),
    );
    // Vietnamese Tết & festival hats verified
    for (const id of ['non_la', 'khan_dong', 'tet_blossom', 'star_lantern'] as const) {
      expect(HAT_MAP[id]?.sheet, `hat ${id}`).toBe('hats_sheet_3');
    }
    expect(SEASONAL_HAT_IDS.length).toBeGreaterThanOrEqual(4);
    for (const id of SEASONAL_HAT_IDS) {
      expect(HAT_MAP[id], `SEASONAL_HAT_IDS contains real hat ${id}`).toBeDefined();
    }

    expect(WEAPONS).toHaveLength(16);
    expect(new Set(WEAPONS.map((w) => w.id)).size).toBe(16);
    const weaponsSheet3 = WEAPONS.filter((w) => w.sheet === 'weapons_sheet_3');
    expect(weaponsSheet3).toHaveLength(6);
    expect(weaponsSheet3.map((w) => w.frame).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(WEAPON_MAP.li_xi_fan?.sheet).toBe('weapons_sheet_3');
    expect(WEAPON_MAP.li_xi_fan?.frame).toBe(0);
  });

  it('validates 5 seasons (SEASON_ORDER, SEASON_MAP, isValidSeason, nextSeason full wrap cycle)', () => {
    expect(SEASON_ORDER).toEqual(['summer', 'spring', 'autumn', 'winter', 'tet']);
    expect(Object.keys(SEASON_MAP).sort()).toEqual(['autumn', 'spring', 'summer', 'tet', 'winter']);

    for (const id of SEASON_ORDER) {
      const cfg = SEASON_MAP[id];
      expect(cfg.id).toBe(id);
      expect(cfg.overlayAlpha).toBeGreaterThanOrEqual(0);
      expect(cfg.overlayAlpha).toBeLessThanOrEqual(0.22);
      expect(cfg.particleColors.length).toBeGreaterThanOrEqual(3);
      expect(t('en', cfg.i18nKey).trim().length).toBeGreaterThan(0);
      expect(t('vi', cfg.i18nKey).trim().length).toBeGreaterThan(0);
      expect(isValidSeason(id)).toBe(true);
    }

    expect(isValidSeason('monsoon')).toBe(false);
    expect(isValidSeason('')).toBe(false);
    expect(isValidSeason(null)).toBe(false);
    expect(isValidSeason(42)).toBe(false);

    // Full wrap-around cycle
    let cur: SeasonId = 'summer';
    const visited: SeasonId[] = [];
    for (let i = 0; i < 5; i++) {
      cur = nextSeason(cur);
      visited.push(cur);
    }
    expect(visited).toEqual(['spring', 'autumn', 'winter', 'tet', 'summer']);
    expect(nextSeason('unknown' as SeasonId)).toBe('summer');
  });

  it('migrates legacy & invalid settings.season and stats.seasonsChanged safely on deserializeState', () => {
    const missing = deserializeState(JSON.stringify({ coins: 100, settings: { muted: false } }));
    expect(missing.settings.season).toBe('summer');
    expect(missing.stats.seasonsChanged).toBe(0);

    const invalid = deserializeState(
      JSON.stringify({
        settings: { season: 'eclipse' },
        stats: { seasonsChanged: -7 },
      }),
    );
    expect(invalid.settings.season).toBe('summer');
    expect(invalid.stats.seasonsChanged).toBe(0);

    const tetSaved = deserializeState(
      JSON.stringify({
        settings: { season: 'tet' },
        stats: { seasonsChanged: 4.8 },
      }),
    );
    expect(tetSaved.settings.season).toBe('tet');
    expect(tetSaved.stats.seasonsChanged).toBe(4);

    const winterSaved = deserializeState(JSON.stringify({ settings: { season: 'winter' } }));
    expect(winterSaved.settings.season).toBe('winter');
  });

  it('unlocks fish_master_40, tet_fashionista & season_traveler achievements cleanly', () => {
    // fish_master_40: requires >= 30 unique fishDex entries
    const sFish = createInitialGameState();
    for (let i = 0; i < 29; i++) {
      sFish.fishDex[FISH_CATALOG[i].id] = { bestWeight: 1, caughtCount: 1 };
    }
    expect(evaluateAchievements(sFish).map((a) => a.id)).not.toContain('fish_master_40');
    sFish.fishDex[FISH_CATALOG[29].id] = { bestWeight: 1, caughtCount: 1 };
    expect(evaluateAchievements(sFish).map((a) => a.id)).toContain('fish_master_40');

    // tet_fashionista: requires >= 3 unique SEASONAL_HAT_IDS owned
    const sHat = createInitialGameState();
    sHat.ownedHats.push(SEASONAL_HAT_IDS[0], SEASONAL_HAT_IDS[1], SEASONAL_HAT_IDS[0]); // duplicate doesn't count
    expect(evaluateAchievements(sHat).map((a) => a.id)).not.toContain('tet_fashionista');
    sHat.ownedHats.push(SEASONAL_HAT_IDS[2]);
    expect(evaluateAchievements(sHat).map((a) => a.id)).toContain('tet_fashionista');

    // season_traveler: requires seasonsChanged >= 1
    const sSeason = createInitialGameState();
    expect(evaluateAchievements(sSeason).map((a) => a.id)).not.toContain('season_traveler');
    sSeason.stats.seasonsChanged = 1;
    expect(evaluateAchievements(sSeason).map((a) => a.id)).toContain('season_traveler');
  });

  it('verifies fish_sheet_3, hats_sheet_3 & weapons_sheet_3 exist on disk and 0 missing EN/VI BMFont glyphs across all 3 XMLs', () => {
    for (const file of ['fish_sheet_3.png', 'hats_sheet_3.png', 'weapons_sheet_3.png'] as const) {
      const full = join(rootDir, 'public', 'assets', 'sprites', file);
      expect(existsSync(full), `missing Sprint 17 sheet: ${file}`).toBe(true);
      expect(statSync(full).size, `empty Sprint 17 sheet: ${file}`).toBeGreaterThan(0);
    }

    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });

    const texts: string[] = [];
    for (const s of FISHING_SPOTS) texts.push(s.name, s.nameVi, s.description);
    for (const f of FISH_CATALOG) texts.push(f.name, f.nameVi, f.flavor, f.flavorVi);
    for (const h of HATS) texts.push(h.name, h.nameVi, h.flavor, h.flavorVi);
    for (const w of WEAPONS) texts.push(w.name, w.nameVi, w.flavor, w.flavorVi);
    for (const a of ACHIEVEMENTS) texts.push(a.title, a.titleVi, a.desc, a.descVi);
    for (const sid of SEASON_ORDER) texts.push(t('en', SEASON_MAP[sid].i18nKey), t('vi', SEASON_MAP[sid].i18nKey));

    const missing: string[] = [];
    for (const str of texts) {
      for (const ch of str.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp === 10 || cp === 13 || cp === 9 || cp > 0xffff) continue;
        for (const font of fontSets) {
          if (!font.ids.has(cp)) {
            missing.push(`${font.fileName}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
          }
        }
      }
    }
    expect(missing, 'missing EN/VI BMFont glyphs in Sprint 17 mega-pack').toEqual([]);
  });
});

describe('Sprint 18 Grand Polish — Jukebox, 5-Channel Ambient Mixer & ObjectPool', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('validates JUKEBOX_TRACKS (9 entries), AMBIENT_CHANNELS (5), cycling, lookup, ambient coercion & 0 missing BMFont glyphs', () => {
    expect(JUKEBOX_TRACKS).toHaveLength(9);
    expect(JUKEBOX_TRACKS[0].id).toBe('auto');
    expect(new Set(JUKEBOX_TRACKS.map((tr) => tr.id)).size).toBe(9);
    expect(AMBIENT_CHANNELS).toEqual(['waves', 'campfire', 'rain', 'crickets', 'breeze']);
    expect(AMBIENT_CHANNELS).toHaveLength(5);

    for (const tr of JUKEBOX_TRACKS) {
      expect(isValidJukeboxTrack(tr.id), `valid track ${tr.id}`).toBe(true);
      expect(tr.name.trim().length, `${tr.id} name`).toBeGreaterThan(0);
      expect(tr.nameVi.trim().length, `${tr.id} nameVi`).toBeGreaterThan(0);
      expect(tr.bpm).toBeGreaterThanOrEqual(0);
      expect(getJukeboxTrack(tr.id)).toBe(tr);
    }
    expect(isValidJukeboxTrack('dubstep')).toBe(false);
    expect(isValidJukeboxTrack('')).toBe(false);
    expect(isValidJukeboxTrack(null)).toBe(false);
    expect(isValidJukeboxTrack(99)).toBe(false);
    expect(getJukeboxTrack('nonexistent' as JukeboxTrackId)).toBe(JUKEBOX_TRACKS[0]);

    // Forward (+1) full wrap cycle across all 9 tracks
    let cur: JukeboxTrackId = 'auto';
    const fwd: JukeboxTrackId[] = [];
    for (let i = 0; i < JUKEBOX_TRACKS.length; i++) {
      cur = nextJukeboxTrack(cur, 1);
      fwd.push(cur);
    }
    expect(fwd).toEqual([
      'garden',
      'fishing',
      'battle',
      'boss',
      'sakura',
      'glacier',
      'volcano',
      'tet',
      'auto',
    ]);

    // Backward (-1) full wrap cycle across all 9 tracks
    cur = 'auto';
    const bwd: JukeboxTrackId[] = [];
    for (let i = 0; i < JUKEBOX_TRACKS.length; i++) {
      cur = nextJukeboxTrack(cur, -1);
      bwd.push(cur);
    }
    expect(bwd).toEqual([
      'tet',
      'volcano',
      'glacier',
      'sakura',
      'boss',
      'battle',
      'fishing',
      'garden',
      'auto',
    ]);
    expect(nextJukeboxTrack('unknown' as JukeboxTrackId, 1)).toBe('auto');

    // Default ambient mix & countActiveAmbient
    const def = defaultAmbientMix();
    expect(def).toEqual({
      waves: false,
      campfire: false,
      rain: false,
      crickets: false,
      breeze: false,
    });
    expect(countActiveAmbient(def)).toBe(0);
    // Returns distinct object instances
    def.waves = true;
    expect(defaultAmbientMix().waves).toBe(false);

    // sanitizeAmbientMix handles null, primitives, arrays, partial & truthy non-booleans strictly
    expect(sanitizeAmbientMix(null)).toEqual(defaultAmbientMix());
    expect(sanitizeAmbientMix(undefined)).toEqual(defaultAmbientMix());
    expect(sanitizeAmbientMix('rain')).toEqual(defaultAmbientMix());
    expect(sanitizeAmbientMix(['waves', 'rain'])).toEqual(defaultAmbientMix());
    const coerced = sanitizeAmbientMix({
      waves: true,
      campfire: 1, // strict === true => false
      rain: 'true', // strict === true => false
      crickets: true,
      extraNoise: true,
    });
    expect(coerced).toEqual({
      waves: true,
      campfire: false,
      rain: false,
      crickets: true,
      breeze: false,
    });
    expect(countActiveAmbient(coerced)).toBe(2);

    // Verify 0 missing EN/VI BMFont glyphs across all 3 XMLs for Jukebox tracks + i18n music/ambient strings
    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });

    const texts: string[] = [];
    for (const tr of JUKEBOX_TRACKS) texts.push(tr.name, tr.nameVi);
    const missing: string[] = [];
    for (const str of texts) {
      for (const ch of str.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp === 10 || cp === 13 || cp === 9 || cp > 0xffff) continue;
        for (const font of fontSets) {
          if (!font.ids.has(cp)) {
            missing.push(`${font.fileName}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
          }
        }
      }
    }
    expect(missing, 'missing EN/VI BMFont glyphs in JUKEBOX_TRACKS').toEqual([]);
  });

  it('exercises ObjectPool acquire, release, double-release guard, prewarm, maxIdle cap, releaseAll, getStats & clear', () => {
    let seq = 0;
    const resets: number[] = [];
    const pool = new ObjectPool<{ id: number; dirty: boolean }>(
      () => ({ id: ++seq, dirty: false }),
      (item) => {
        item.dirty = false;
        resets.push(item.id);
      },
      3, // maxIdle = 3
    );

    // prewarm bounded by maxIdle (asking for 5 creates only 3)
    pool.prewarm(5);
    expect(pool.getStats()).toEqual({
      active: 0,
      idle: 3,
      peakActive: 0,
      created: 3,
      reused: 0,
    });
    pool.prewarm(-2);
    pool.prewarm(Number.NaN);
    expect(pool.getStats().idle).toBe(3);

    // acquire reuses all 3 prewarmed items, then creates a 4th & 5th
    const a = pool.acquire();
    const b = pool.acquire();
    const c = pool.acquire();
    const d = pool.acquire();
    const e = pool.acquire();
    a.dirty = true;
    b.dirty = true;
    expect(pool.getStats()).toEqual({
      active: 5,
      idle: 0,
      peakActive: 5,
      created: 5,
      reused: 3,
    });

    // release runs reset & O(1) double-release guard ignores duplicate release
    const resetsBefore = resets.length;
    pool.release(a);
    expect(a.dirty).toBe(false);
    expect(resets.length).toBe(resetsBefore + 1);
    expect(pool.getStats().active).toBe(4);
    expect(pool.getStats().idle).toBe(1);

    pool.release(a); // duplicate! must be a complete no-op
    expect(resets.length).toBe(resetsBefore + 1);
    expect(pool.getStats().active).toBe(4);
    expect(pool.getStats().idle).toBe(1);

    // releaseAll drains passed array and respects maxIdle = 3 cap (evicts overflow items)
    const activeBatch = [b, c, d, e];
    pool.releaseAll(activeBatch);
    expect(activeBatch).toHaveLength(0);
    expect(pool.getStats()).toEqual({
      active: 0,
      idle: 3,
      peakActive: 5,
      created: 5,
      reused: 3,
    });

    // clear drops idle references & resets all counters
    pool.clear();
    expect(pool.getStats()).toEqual({
      active: 0,
      idle: 0,
      peakActive: 0,
      created: 0,
      reused: 0,
    });
    const fresh = pool.acquire();
    expect(fresh.id).toBe(6);
    expect(pool.getStats()).toEqual({
      active: 1,
      idle: 0,
      peakActive: 1,
      created: 1,
      reused: 0,
    });
  });

  it('migrates legacy & dirty settings.jukeboxTrack and settings.ambientMix safely on deserializeState', () => {
    const legacy = deserializeState(JSON.stringify({ coins: 50, settings: { muted: false } }));
    expect(legacy.settings.jukeboxTrack).toBe('auto');
    expect(legacy.settings.ambientMix).toEqual(defaultAmbientMix());

    const invalid = deserializeState(
      JSON.stringify({
        settings: {
          jukeboxTrack: 'heavy_metal',
          ambientMix: { waves: 'yes', campfire: true, rain: 1, crickets: null, breeze: true, alien: true },
        },
      }),
    );
    expect(invalid.settings.jukeboxTrack).toBe('auto');
    expect(invalid.settings.ambientMix).toEqual({
      waves: false,
      campfire: true,
      rain: false,
      crickets: false,
      breeze: true,
    });

    const validTet = deserializeState(
      JSON.stringify({
        settings: {
          jukeboxTrack: 'tet',
          ambientMix: { waves: true, campfire: false, rain: true, crickets: false, breeze: false },
        },
      }),
    );
    expect(validTet.settings.jukeboxTrack).toBe('tet');
    expect(validTet.settings.ambientMix).toEqual({
      waves: true,
      campfire: false,
      rain: true,
      crickets: false,
      breeze: false,
    });
  });
});

describe('Sprint 19 Mobile Portrait Layout, MobileBridge, Interactive World Map & Packaging', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('classifies landscape vs portrait viewports and computes clamped FILL/FIT stage rects with zero black gaps', () => {
    expect(isPortraitViewport(960, 540)).toBe(false);
    expect(isPortraitViewport(844, 390)).toBe(false);
    expect(isPortraitViewport(1280, 720)).toBe(false);
    expect(isPortraitViewport(1024, 1280)).toBe(true); // iPad-class portrait within 1280
    expect(isPortraitViewport(1024, 1366)).toBe(true);
    expect(isPortraitViewport(1400, 1800)).toBe(false);
    expect(isPortraitViewport(1024, 1100)).toBe(false); // tall, but not past the 1.12 ratio
    expect(isPortraitViewport(390, 844)).toBe(true);
    expect(isPortraitViewport(412, 915)).toBe(true);
    expect(isPortraitViewport(360, 780)).toBe(true);
    expect(isPortraitViewport(0, 800)).toBe(false);
    expect(isPortraitViewport(Number.NaN, 844)).toBe(false);

    // Desktop landscape centers 16:9 exact fit with zero header/deck
    const desk = computePortraitStageLayout(960, 540, 'fill', false, 0.5);
    expect(desk.mode).toBe('landscape');
    expect(desk.headerH).toBe(0);
    expect(desk.deckH).toBe(0);
    expect(desk.canvasW).toBe(960);
    expect(desk.canvasH).toBe(540);
    expect(desk.offsetX).toBe(0);
    expect(desk.offsetY).toBe(0);

    // Mobile portrait FILL fills full height taller than 16:9 strip & clamps pan within [-(canvasW-stageW)..0]
    const fillLeft = computePortraitStageLayout(390, 844, 'fill', false, 0.0);
    const fillCenter = computePortraitStageLayout(390, 844, 'fill', false, 0.5);
    const fillRight = computePortraitStageLayout(390, 844, 'fill', false, 1.0);
    expect(fillCenter.mode).toBe('portrait');
    expect(fillCenter.effectiveFrame).toBe('fill');
    expect(fillCenter.headerH).toBeGreaterThan(0);
    expect(fillCenter.deckH).toBeGreaterThanOrEqual(260);
    expect(fillCenter.headerH + fillCenter.stageH + fillCenter.deckH).toBe(844);
    expect(fillCenter.stageH).toBeGreaterThan(300); // much taller than old 219px strip!
    expect(fillCenter.canvasW).toBeGreaterThan(390);
    expect(fillLeft.offsetX).toBe(0);
    expect(fillCenter.offsetX).toBeLessThan(0);
    expect(fillRight.offsetX).toBe(-(fillRight.canvasW - 390));

    // forceFit auto-switches portrait FILL -> FIT when modal/story/title opens
    const forced = computePortraitStageLayout(390, 844, 'fill', true, 0.2);
    expect(forced.effectiveFrame).toBe('fit');
    expect(forced.canvasW).toBe(390);
    expect(forced.canvasH).toBe(Math.round((270 * 390) / 480));
    expect(forced.offsetX).toBe(0);

    expect(togglePortraitFrameMode('fill')).toBe('fit');
    expect(togglePortraitFrameMode('fit')).toBe('fill');

    // Tablet portrait fits the full 16:9 frame to the width and gives the deck the rest
    const tablet = computePortraitStageLayout(768, 1024, 'fill', false, 0.2);
    expect(tablet.mode).toBe('portrait');
    expect(tablet.profile).toBe('tablet');
    expect(tablet.effectiveFrame).toBe('fit');
    expect(tablet.canvasW).toBe(768);
    expect(tablet.canvasH).toBe(Math.round((270 * 768) / 480));
    expect(tablet.offsetX).toBe(0);
    expect(tablet.headerH + tablet.stageH + tablet.deckH).toBe(1024);
    expect(tablet.deckH).toBeGreaterThanOrEqual(180);

    const ipad = computePortraitStageLayout(1024, 1366, 'fill', false, 0.5);
    expect(ipad.profile).toBe('tablet');
    expect(ipad.mode).toBe('portrait');
    expect(ipad.headerH + ipad.stageH + ipad.deckH).toBe(1366);
    expect(ipad.canvasW).toBe(1024);

    // Sideways phones stay on the landscape FIT canvas; the corner cluster is not a third scale mode
    expect(isLandscapePhoneViewport(844, 390, true)).toBe(true);
    expect(isLandscapePhoneViewport(844, 390, false)).toBe(false);
    expect(isLandscapePhoneViewport(390, 844, true)).toBe(false);
    expect(isLandscapePhoneViewport(960, 540, true)).toBe(false);
    const land = computePortraitStageLayout(844, 390, 'fill', false, 0.5);
    expect(land.mode).toBe('landscape');
    expect(land.profile).toBe('desktop');
    expect(land.deckH).toBe(0);
    expect(land.headerH).toBe(0);
  });

  it('projects/unprojects sanctuary map coordinates and computes 10-chapter & 8-biome map progress accurately', () => {
    expect(SANCTUARY_LANDMARKS.length).toBeGreaterThanOrEqual(8);
    for (const lm of SANCTUARY_LANDMARKS) {
      expect(lm.x).toBeGreaterThanOrEqual(0);
      expect(lm.x).toBeLessThanOrEqual(SANCTUARY_W);
      expect(lm.y).toBeGreaterThanOrEqual(0);
      expect(lm.y).toBeLessThanOrEqual(SANCTUARY_H);
      expect(lm.label.trim().length).toBeGreaterThan(0);
      expect(lm.labelVi.trim().length).toBeGreaterThan(0);
    }

    const pCenter = projectWorldToMap(480, 270, 10, 20, 400, 200);
    expect(pCenter).toEqual({ x: 210, y: 120 });
    const wCenter = unprojectMapToWorld(210, 120, 10, 20, 400, 200);
    expect(wCenter).toEqual({ x: 480, y: 270 });

    // Clamps out-of-bounds taps cleanly to safe walkable sanctuary bounds
    const wClampMin = unprojectMapToWorld(-999, -999, 10, 20, 400, 200);
    const wClampMax = unprojectMapToWorld(9999, 9999, 10, 20, 400, 200);
    expect(wClampMin.x).toBe(28);
    expect(wClampMin.y).toBe(46);
    expect(wClampMax.x).toBe(SANCTUARY_W - 28);
    expect(wClampMax.y).toBe(SANCTUARY_H - 36);

    // All 10 campaign nodes reference valid chapters & bosses
    expect(CAMPAIGN_MAP_NODES).toHaveLength(10);
    for (let i = 0; i < 10; i++) {
      const node = CAMPAIGN_MAP_NODES[i];
      expect(node.chapter).toBe(i + 1);
      expect(ENEMIES[node.bossId]?.isBoss, `ch${node.chapter} boss ${node.bossId}`).toBe(true);
      expect(node.nx).toBeGreaterThan(0);
      expect(node.nx).toBeLessThan(1);
      expect(node.ny).toBeGreaterThan(0);
      expect(node.ny).toBeLessThan(1);
    }

    expect(getFrontierChapter([])).toBe(1);
    expect(getFrontierChapter(['ch1_1', 'ch1_2', 'ch1_3'])).toBe(2);
    expect(getFrontierChapter(STAGES.map((s) => s.id))).toBe(10);

    const ch1Prog = getChapterProgress(1, ['ch1_1', 'ch1_3']);
    expect(ch1Prog.clearedCount).toBe(2);
    expect(ch1Prog.totalCount).toBe(3);
    expect(ch1Prog.bossCleared).toBe(true);
    expect(ch1Prog.allCleared).toBe(false);

    // Fishing biome progress tracks caught species & hasShiny accurately
    const harborFish = FISH_CATALOG.filter((f) => f.spots.includes('harbor'));
    const dex = {
      [harborFish[0].id]: { caughtCount: 3, bestWeight: 1.4, hasShiny: true },
      [harborFish[1].id]: { caughtCount: 1, bestWeight: 0.8, hasShiny: false },
    };
    const fp = getFishingSpotProgress('harbor', dex);
    expect(fp.totalSpecies).toBe(harborFish.length);
    expect(fp.caughtSpecies).toBe(2);
    expect(fp.shinySpecies).toBe(1);
    expect(fp.complete).toBe(false);
  });

  it('syncs MobileBridge stick clamping, scene reset, portrait state & validates packaging templates + BMFont glyphs', () => {
    mobileBridge.reset();
    let seenScene = '';
    const unsub = mobileBridge.subscribe((snap) => {
      seenScene = snap.scene;
    });
    mobileBridge.setScene('GardenScene', {}, { coins: 250, zoneLabel: 'MEADOW' });
    expect(seenScene).toBe('GardenScene');
    expect(mobileBridge.getSnapshot().coins).toBe(250);
    expect(mobileBridge.getSnapshot().forceFit).toBe(false);

    mobileBridge.setPortraitActive(true);
    expect(mobileBridge.isPortraitActive()).toBe(true);
    mobileBridge.setStick(2.5, -0.5, true);
    expect(mobileBridge.getStick().dx).toBe(1);
    expect(mobileBridge.getStick().dy).toBe(-0.5);
    expect(mobileBridge.getStick().active).toBe(true);
    mobileBridge.setPortraitActive(false);
    expect(mobileBridge.getStick().active).toBe(false);

    mobileBridge.setLandscapeClusterActive(true);
    expect(mobileBridge.isLandscapeClusterActive()).toBe(true);
    expect(mobileBridge.hidesCanvasTouch()).toBe(true);
    mobileBridge.setStick(0.4, 0.2, true);
    mobileBridge.setLandscapeClusterActive(false);
    expect(mobileBridge.isLandscapeClusterActive()).toBe(false);
    expect(mobileBridge.hidesCanvasTouch()).toBe(false);
    expect(mobileBridge.getStick().active).toBe(false);
    unsub();
    mobileBridge.reset();

    // PlatformAdapter relative asset resolution & Steam Tauri/SteamPipe templates
    expect(platform.resolveAssetUrl('/assets/art/title_hero.png')).toBe('./assets/art/title_hero.png');
    expect(platform.resolveAssetUrl('./assets/sprites/cats_sheet.png')).toBe('./assets/sprites/cats_sheet.png');
    expect(existsSync(join(rootDir, 'packaging', 'steam', 'tauri.conf.json'))).toBe(true);
    expect(existsSync(join(rootDir, 'packaging', 'steam', 'app_build.vdf'))).toBe(true);

    // All Sprint 19 landmark & campaign node EN/VI labels have 0 missing BMFont glyphs
    const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', 'pixel_sm_outline.xml'), 'utf8');
    const ids = new Set<number>();
    for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
    const strs: string[] = [
      ...SANCTUARY_LANDMARKS.flatMap((l) => [l.label, l.labelVi]),
      ...CAMPAIGN_MAP_NODES.flatMap((n) => [n.shortTag, n.shortTagVi]),
    ];
    const missing: string[] = [];
    for (const s of strs) {
      for (const ch of s.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp <= 0xffff && !ids.has(cp)) missing.push(`${ch}(U+${cp.toString(16)})`);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('Sprint 20 (GOAL-19) — Cozy Cat Cottage Interior Decorator', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('covers all 12 furniture frames (0..11), 5 wallpapers, 4 floorings & 5 rugs with exact clamping', () => {
    expect(WALLPAPERS).toHaveLength(5);
    expect(FLOORINGS).toHaveLength(4);
    expect(RUGS).toHaveLength(5);
    expect(FURNITURE_CATALOG).toHaveLength(12);
    expect(FURNITURE_CATALOG.map((f) => f.frame).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 12 }, (_, i) => i),
    );
    expect(new Set(FURNITURE_CATALOG.map((f) => f.id)).size).toBe(12);

    // Wall items clamp to wall bounds; floor items clamp to floor bounds
    expect(FURNITURE_MAP.polaroid_wall.placement).toBe('wall');
    expect(FURNITURE_MAP.fish_plaque.placement).toBe('wall');
    const wallMin = clampFurniturePosition('polaroid_wall', -50, -20);
    expect(wallMin).toEqual({ x: COTTAGE_WALL_MIN_X, y: COTTAGE_WALL_MIN_Y });
    const wallMax = clampFurniturePosition('fish_plaque', 999, 999);
    expect(wallMax).toEqual({ x: COTTAGE_WALL_MAX_X, y: COTTAGE_WALL_MAX_Y });

    const floorMin = clampFurniturePosition('kotatsu', 0, 0);
    expect(floorMin).toEqual({ x: COTTAGE_FLOOR_MIN_X, y: COTTAGE_FLOOR_MIN_Y });
    const floorMax = clampFurniturePosition('cat_tree', 999, 999);
    expect(floorMax).toEqual({ x: COTTAGE_FLOOR_MAX_X, y: COTTAGE_FLOOR_MAX_Y });

    // Non-finite coords fall back safely to default coordinates
    const fallbackPos = clampFurniturePosition('fireplace', Number.NaN, Number.POSITIVE_INFINITY);
    expect(fallbackPos).toEqual({
      x: FURNITURE_MAP.fireplace.defaultX,
      y: FURNITURE_MAP.fireplace.defaultY,
    });
  });

  it('handles buying, selecting surfaces, toggling/moving/flipping furniture, cozy score & achievements', () => {
    const cottage = createDefaultCottageState();
    const baseCozy = computeCottageCozyScore(cottage);
    // cream_timber(5) + warm_oak(5) + terracotta_weave(10) + fireplace(24) + kotatsu(18) + nap_basket(14) = 76
    expect(baseCozy).toBe(76);

    // Insufficient coins rejected cleanly
    const failWall = buyOrSelectSurface(cottage, 20, 'wallpaper', 'sage_botanical');
    expect(failWall).toEqual({ ok: false, purchased: false, nextCoins: 20 });

    // Buy + select wallpaper, re-selecting owned is free
    const buyWall = buyOrSelectSurface(cottage, 200, 'wallpaper', 'sage_botanical');
    expect(buyWall).toEqual({ ok: true, purchased: true, nextCoins: 125 });
    expect(cottage.wallpaper).toBe('sage_botanical');
    const resel = buyOrSelectSurface(cottage, 125, 'wallpaper', 'cream_timber');
    expect(resel).toEqual({ ok: true, purchased: false, nextCoins: 125 });
    expect(buyOrSelectSurface(cottage, 125, 'wallpaper', 'sage_botanical').nextCoins).toBe(125);

    // Buy & toggle furniture + move + flip
    const buyTree = buyOrToggleFurniture(cottage, 300, 'cat_tree');
    expect(buyTree).toEqual({ ok: true, purchased: true, placed: true, nextCoins: 205 });
    expect(movePlacedFurniture(cottage, 'cat_tree', 380, 170)).toBe(true);
    expect(togglePlacedFurnitureFlip(cottage, 'cat_tree')).toBe(true);
    expect(togglePlacedFurnitureFlip(cottage, 'cat_tree')).toBe(false);
    const hideTree = buyOrToggleFurniture(cottage, 205, 'cat_tree');
    expect(hideTree).toEqual({ ok: true, purchased: false, placed: false, nextCoins: 205 });
    expect(movePlacedFurniture(cottage, 'cat_tree', 200, 180)).toBe(false);

    // Put back cat_tree + buy aquarium -> pushes cozy score over 110
    buyOrToggleFurniture(cottage, 205, 'cat_tree');
    const buyAqua = buyOrToggleFurniture(cottage, 205, 'aquarium');
    expect(buyAqua.ok).toBe(true);
    expect(computeCottageCozyScore(cottage)).toBeGreaterThanOrEqual(110);

    // Achievements: home_sweet_meow & interior_designer
    const gs = createInitialGameState();
    expect(evaluateAchievements(gs).map((a) => a.id)).not.toContain('home_sweet_meow');
    gs.cottage.visits = 1;
    const unlocked1 = evaluateAchievements(gs).map((a) => a.id);
    expect(unlocked1).toContain('home_sweet_meow');
    expect(unlocked1).not.toContain('interior_designer');

    gs.cottage = cottage;
    gs.cottage.visits = 1;
    expect(evaluateAchievements(gs).map((a) => a.id)).toContain('interior_designer');
  });

  it('migrates legacy & corrupted cottage save data safely and verifies cottage_furniture.png + BMFont glyphs', () => {
    const legacy = deserializeState(JSON.stringify({ coins: 150 }));
    expect(legacy.cottage.wallpaper).toBe('cream_timber');
    expect(legacy.cottage.placedFurniture).toHaveLength(3);
    expect(legacy.cottage.visits).toBe(0);

    const messy = sanitizeCottageState({
      wallpaper: 'unowned_gold',
      flooring: 'bad_floor',
      rug: 'koi_teal',
      ownedRugs: ['koi_teal', 'fake_rug'],
      ownedFurniture: ['bookshelf', 'ghost_chair'],
      placedFurniture: [
        { id: 'bookshelf', x: -999, y: 999, flipX: true },
        { id: 'bookshelf', x: 200, y: 180 }, // duplicate ignored
        { id: 'aquarium', x: 300, y: 150 }, // unowned ignored
      ],
      visits: 7.9,
    });
    expect(messy.wallpaper).toBe('cream_timber');
    expect(messy.flooring).toBe('warm_oak');
    expect(messy.rug).toBe('koi_teal');
    expect(messy.placedFurniture).toEqual([
      { id: 'bookshelf', x: COTTAGE_FLOOR_MIN_X, y: COTTAGE_FLOOR_MAX_Y, flipX: true },
    ]);
    expect(messy.visits).toBe(7);

    // cottage_furniture.png exists & is non-empty
    const sheetPath = join(rootDir, 'public', 'assets', 'sprites', 'cottage_furniture.png');
    expect(existsSync(sheetPath), 'missing public/assets/sprites/cottage_furniture.png').toBe(true);
    expect(statSync(sheetPath).size, 'empty cottage_furniture.png').toBeGreaterThan(0);

    // Cat Cottage quickScene mapped on Sanctuary Map
    const cotLm = SANCTUARY_LANDMARKS.find((l) => l.id === 'cat_cottage');
    expect(cotLm?.quickScene).toBe('CottageScene');

    // Zero missing EN/VI BMFont glyphs across all cottage surfaces, furniture & i18n keys
    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });
    const keys: I18nKey[] = [
      'cottageBtn',
      'cottageTitle',
      'cottageDecor',
      'cottageExit',
      'cottageCozy',
      'cottageWall',
      'cottageFloor',
      'cottageRug',
      'cottageFurn',
      'cottageEnterHint',
      'cottageDragHint',
    ];
    const texts: string[] = [
      ...WALLPAPERS.flatMap((w) => [w.name, w.nameVi]),
      ...FLOORINGS.flatMap((f) => [f.name, f.nameVi]),
      ...RUGS.flatMap((r) => [r.name, r.nameVi]),
      ...FURNITURE_CATALOG.flatMap((f) => [f.name, f.nameVi, f.flavor, f.flavorVi]),
      ...keys.flatMap((k) => [t('en', k), t('vi', k)]),
    ];
    const missing: string[] = [];
    for (const s of texts) {
      for (const ch of s.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp <= 0xffff) {
          for (const font of fontSets) {
            if (!font.ids.has(cp)) {
              missing.push(`${font.fileName}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
            }
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('Sprint 21 (GOAL-20) — Crystal Cavern Expedition & Relic Mining', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('covers all 24 cavern_sheet.png frames (0..7 props, 8..11 pickaxes, 12..23 relics) and stacks relic perks cleanly', () => {
    expect(Object.values(CAVERN_PROP_FRAME).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(ORE_DEFS).toHaveLength(4);
    expect(ORE_DEFS.map((o) => o.frame)).toEqual([0, 1, 2, 3]);
    expect(PICKAXE_DEFS).toHaveLength(4);
    expect(PICKAXE_DEFS.map((p) => p.frame)).toEqual([8, 9, 10, 11]);
    expect(RELIC_CATALOG).toHaveLength(12);
    expect(RELIC_CATALOG.map((r) => r.frame).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 12 }, (_, i) => 12 + i),
    );
    expect(new Set(RELIC_CATALOG.map((r) => r.id)).size).toBe(12);

    const perks = computeRelicPerks([
      'sardine_fossil',
      'sardine_fossil',
      'coral_crown',
      'brass_compass',
      'mole_teacup',
      'singing_quartz',
      'amber_paw',
      'jade_seal',
      'nonexistent_relic',
    ]);
    expect(perks).toEqual({
      coinPct: 5,
      fishLuckPct: 10,
      battleAtkPct: 4,
      mineYieldPct: 8,
      staminaFlat: 14,
    });
  });

  it('simulates deterministic mining rooms, timing rings, geodes, springs, cameos, pickaxes, ore sales & 3 achievements', () => {
    const r1 = generateCavernRoom(1, 2026);
    const r2 = generateCavernRoom(1, 2026);
    expect(r1).toEqual(r2);
    expect(r1).toHaveLength(5);

    expect(evaluateSwingTiming(0.5, 'copper')).toBe('perfect');
    expect(evaluateSwingTiming(0.64, 'copper')).toBe('great');
    expect(evaluateSwingTiming(0.92, 'copper')).toBe('good');
    expect(evaluateSwingTiming(0.64, 'starlight')).toBe('perfect');

    const cavern = createDefaultCavernState();
    const failBuy = buyOrEquipPickaxe(cavern, 50, 'jade');
    expect(failBuy).toEqual({ ok: false, purchased: false, nextCoins: 50 });
    const buyJade = buyOrEquipPickaxe(cavern, 200, 'jade');
    expect(buyJade).toEqual({ ok: true, purchased: true, nextCoins: 80 });
    expect(cavern.equippedPickaxe).toBe('jade');
    expect(buyOrEquipPickaxe(cavern, 80, 'copper').nextCoins).toBe(80);
    buyOrEquipPickaxe(cavern, 80, 'jade');

    const exp = createExpeditionState(cavern, 42);
    expect(exp.maxStamina).toBe(getMaxCavernStamina(cavern));
    const vein = exp.nodes.find((n) => n.kind === 'vein')!;
    let swings = 0;
    while (!vein.depleted && swings < 10) {
      applyNodeSwing(exp, cavern, vein.id, 'perfect', () => 0.99);
      swings++;
    }
    expect(vein.depleted).toBe(true);
    expect(cavern.totalMined).toBe(1);

    exp.nodes.push({ id: 999, kind: 'geode', x: 240, frame: 4, hp: 1, maxHp: 1, depleted: false, interacted: false });
    const geodeRes = applyNodeSwing(exp, cavern, 999, 'perfect', () => 0.01);
    expect(geodeRes.broken).toBe(true);
    expect(cavern.geodesCracked).toBe(1);
    expect(geodeRes.relicFound).toBeDefined();
    expect(cavern.foundRelics).toHaveLength(1);

    exp.stamina = 10;
    exp.nodes.push({ id: 998, kind: 'spring', x: 300, frame: 5, hp: 1, maxHp: 1, depleted: false, interacted: false });
    expect(useCrystalSpring(exp, 998)).toBe(SPRING_HEAL_AMOUNT);
    expect(useCrystalSpring(exp, 998)).toBe(0);

    exp.nodes.push({ id: 997, kind: 'mole', x: 360, frame: 6, hp: 1, maxHp: 1, depleted: false, interacted: false });
    const moleRes = interactCavernCameo(exp, cavern, 997);
    expect(moleRes.ok).toBe(true);
    expect(moleRes.coins).toBeGreaterThan(0);
    expect(interactCavernCameo(exp, cavern, 997).ok).toBe(false);

    descendCavernFloor(exp, cavern);
    descendCavernFloor(exp, cavern);
    expect(exp.depth).toBe(3);
    expect(cavern.deepestFloor).toBe(3);

    cavern.ores = { quartz: 2, jade: 1, amethyst: 0, stargold: 0 };
    const expectedCoins = previewOreSellValue(cavern);
    const sold = sellAllCavernOres(cavern);
    expect(sold.totalSold).toBe(3);
    expect(sold.coinsEarned).toBe(expectedCoins);
    expect(previewOreSellValue(cavern)).toBe(0);

    const gs = createInitialGameState();
    gs.cavern.deepestFloor = 3;
    gs.cavern.geodesCracked = 1;
    gs.cavern.foundRelics = ['sardine_fossil', 'brass_compass', 'jade_seal', 'singing_quartz'];
    const unlocked = evaluateAchievements(gs).map((a) => a.id);
    expect(unlocked).toContain('crystal_delver');
    expect(unlocked).toContain('geode_cracker');
    expect(unlocked).toContain('relic_curator');
  });

  it('migrates legacy cavern save safely & verifies Sprint 21 assets + 0 missing EN/VI BMFont glyphs', () => {
    const legacy = deserializeState(JSON.stringify({ coins: 88 }));
    expect(legacy.cavern.equippedPickaxe).toBe('copper');
    expect(legacy.cavern.deepestFloor).toBe(1);
    expect(legacy.cavern.foundRelics).toEqual([]);

    const messy = sanitizeCavernState({
      equippedPickaxe: 'starlight',
      ownedPickaxes: ['jade', 'fake_pick'],
      ores: { quartz: 4.9, jade: -3, amethyst: 'bad', stargold: 2 },
      foundRelics: ['amber_paw', 'amber_paw', 'ghost_relic'],
      deepestFloor: 0,
      totalMined: 12.4,
      geodesCracked: -9,
      visits: 3.2,
    });
    expect(messy.equippedPickaxe).toBe('copper');
    expect(messy.ownedPickaxes).toEqual(['copper', 'jade']);
    expect(messy.ores).toEqual({ quartz: 4, jade: 0, amethyst: 0, stargold: 2 });
    expect(messy.foundRelics).toEqual(['amber_paw']);
    expect(messy.deepestFloor).toBe(1);
    expect(messy.totalMined).toBe(12);
    expect(messy.geodesCracked).toBe(0);
    expect(messy.visits).toBe(3);

    const reqAssets = [
      join('public', 'assets', 'bg', 'bg_cavern_far.png'),
      join('public', 'assets', 'bg', 'bg_cavern_mid.png'),
      join('public', 'assets', 'bg', 'bg_cavern_ground.png'),
      join('public', 'assets', 'sprites', 'cavern_sheet.png'),
    ];
    for (const rel of reqAssets) {
      const full = join(rootDir, rel);
      expect(existsSync(full), `missing Sprint 21 asset: ${rel}`).toBe(true);
      expect(statSync(full).size, `empty Sprint 21 asset: ${rel}`).toBeGreaterThan(0);
    }

    const caveLm = SANCTUARY_LANDMARKS.find((l) => l.id === 'crystal_arch');
    expect(caveLm?.quickScene).toBe('CavernScene');

    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });
    const keys: I18nKey[] = [
      'cavernBtn',
      'cavernTitle',
      'cavernMine',
      'cavernDeeper',
      'cavernForge',
      'cavernRelics',
      'cavernSellOres',
      'cavernFloor',
      'cavernStamina',
      'cavernEnterHint',
      'cavernWarpHome',
      'cavernHint',
    ];
    const texts: string[] = [
      ...ORE_DEFS.flatMap((o) => [o.name, o.nameVi]),
      ...PICKAXE_DEFS.flatMap((p) => [p.name, p.nameVi, p.desc, p.descVi]),
      ...RELIC_CATALOG.flatMap((r) => [r.name, r.nameVi, r.lore, r.loreVi, r.perkLabel, r.perkLabelVi]),
      ...MOLE_TIPS.flatMap((m) => [m.en, m.vi]),
      ...keys.flatMap((k) => [t('en', k), t('vi', k)]),
    ];
    const missing: string[] = [];
    for (const s of texts) {
      for (const ch of s.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp <= 0xffff) {
          for (const font of fontSets) {
            if (!font.ids.has(cp)) {
              missing.push(`${font.fileName}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
            }
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('Sprint 22 (GOAL-21) — Mini-Game #5: Paper Boat Regatta & Zen Bonsai Trim', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('covers all 12 regatta_sheet frames (0..11), 4 bonsai_sheet frames (0..3) & deterministic course generation', () => {
    expect(BOAT_SKINS).toHaveLength(4);
    expect(BOAT_SKINS.map((b) => b.frame).sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
    expect(Object.values(REGATTA_PROP_FRAME).sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);

    expect(BONSAI_SPECIES).toHaveLength(4);
    expect(BONSAI_SPECIES.map((s) => s.frame)).toEqual([0, 1, 2, 3]);

    const c1 = generateRegattaCourse(202622);
    const c2 = generateRegattaCourse(202622);
    expect(c1).toEqual(c2);
    expect(c1.length).toBeGreaterThan(20);
  });

  it('simulates Paper Boat Regatta boost/swirl/petal physics, boat purchases & rank rewards', () => {
    const save = createDefaultRegattaState();
    expect(buyOrSelectBoat(save, 40, 'sakura')).toEqual({ ok: false, purchased: false, nextCoins: 40 });
    const bought = buyOrSelectBoat(save, 200, 'sakura');
    expect(bought).toEqual({ ok: true, purchased: true, nextCoins: 110 });
    expect(save.selectedBoat).toBe('sakura');
    expect(save.pondBoat).toBe('sakura');

    const run = createRegattaRun('sakura', 777);
    run.entities = [
      { id: 1, kind: 'boost', x: 6, y: 140, radius: 15, frame: 10, collected: false, hitCooldown: 0 },
      { id: 2, kind: 'petal', x: 14, y: 140, radius: 13, frame: 5, collected: false, hitCooldown: 0 },
    ];
    const e1 = stepRegattaRun(run, 0.05, 0);
    expect(e1.boosted).toBe(true);
    expect(run.boostTimer).toBeGreaterThan(1);
    const e2 = stepRegattaRun(run, 0.05, 0);
    expect(e2.petalPicked || run.petalsCollected >= 1).toBe(true);

    // Swirl applies slow/spin timer
    run.entities.push({ id: 3, kind: 'swirl', x: run.x + 2, y: run.y, radius: 14, frame: 4, collected: false, hitCooldown: 0 });
    const e3 = stepRegattaRun(run, 0.04, 0);
    expect(e3.swirled).toBe(true);
    expect(run.spinTimer).toBeGreaterThan(0);

    // Crossing COURSE_LENGTH finalizes score, rank & best time
    run.x = COURSE_LENGTH - 1;
    run.rivals.forEach((rv) => {
      rv.x = COURSE_LENGTH - 200;
    });
    const fin = stepRegattaRun(run, 0.05, 0);
    expect(fin.justFinished).toBe(true);
    expect(run.finished).toBe(true);
    expect(run.place).toBe(1);
    expect(run.rewardCoins).toBeGreaterThanOrEqual(45);
    expect(computeRegattaRank(480, 1)).toBe('S');

    const rec = applyRegattaResult(save, run);
    expect(rec.isNewBestTime).toBe(true);
    expect(rec.isNewBestScore).toBe(true);
    expect(save.racesCompleted).toBe(1);
  });

  it('simulates Zen Bonsai trimming harmony, misting, 3-pot trophy cap, save migration, achievements & BMFont glyphs', () => {
    const save = createDefaultBonsaiState();
    expect(buyOrSelectBonsaiSpecies(save, 20, 'maple').ok).toBe(false);
    expect(buyOrSelectBonsaiSpecies(save, 200, 'maple')).toEqual({ ok: true, purchased: true, nextCoins: 120 });

    const sess = createBonsaiSession('maple', 101);
    for (const tw of sess.twigs.filter((x) => x.overgrown)) {
      const r = snipBonsaiTwig(sess, tw.id);
      expect(r.ok).toBe(true);
      expect(r.wasOvergrown).toBe(true);
    }
    expect(mistBonsaiCanopy(sess).ok).toBe(true);
    expect(mistBonsaiCanopy(sess).ok).toBe(true);
    expect(mistBonsaiCanopy(sess).ok).toBe(true);
    expect(mistBonsaiCanopy(sess).ok).toBe(false); // capped at 3

    const done = finalizeBonsaiSession(sess, save);
    expect(done.harmony).toBe(100);
    expect(done.rank).toBe('S');
    expect(save.savedTrophies).toEqual(['maple']);

    // Trophy shelf never exceeds MAX_BONSAI_TROPHIES (3)
    save.ownedSpecies.push('pine', 'plum');
    finalizeBonsaiSession(createBonsaiSession('sakura'), save);
    finalizeBonsaiSession(createBonsaiSession('pine'), save);
    finalizeBonsaiSession(createBonsaiSession('plum'), save);
    expect(save.savedTrophies).toHaveLength(MAX_BONSAI_TROPHIES);
    expect(save.savedTrophies).toEqual(['plum', 'pine', 'sakura']);

    // Achievements
    const gs = createInitialGameState();
    gs.regatta.racesCompleted = 1;
    gs.bonsai.bestHarmony = 92;
    const unlocked = evaluateAchievements(gs).map((a) => a.id);
    expect(unlocked).toContain('origami_skipper');
    expect(unlocked).toContain('zen_pruner');

    // Legacy & corrupted save migration
    const legacy = deserializeState(JSON.stringify({ coins: 50 }));
    expect(legacy.regatta.selectedBoat).toBe('newsprint');
    expect(legacy.bonsai.selectedSpecies).toBe('sakura');
    expect(sanitizeRegattaState({ selectedBoat: 'golden', ownedBoats: ['ghost'], bestTimeSec: -5 }).selectedBoat).toBe('newsprint');
    expect(sanitizeBonsaiState({ selectedSpecies: 'plum', savedTrophies: ['plum', 'sakura', 'sakura', 'sakura', 'sakura'] }).savedTrophies).toEqual(['sakura', 'sakura', 'sakura']);

    // PNG assets exist on disk
    for (const file of ['regatta_sheet.png', 'bonsai_sheet.png'] as const) {
      const full = join(rootDir, 'public', 'assets', 'sprites', file);
      expect(existsSync(full), `missing ${file}`).toBe(true);
      expect(statSync(full).size, `empty ${file}`).toBeGreaterThan(0);
    }

    // Zero missing EN/VI BMFont glyphs across all boats, bonsai species & Sprint 22 i18n keys
    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });
    const keys: I18nKey[] = [
      'regattaBtn',
      'regattaTitle',
      'regattaBoats',
      'regattaRace',
      'regattaHint',
      'bonsaiBtn',
      'bonsaiTitle',
      'bonsaiMist',
      'bonsaiFinish',
      'bonsaiSpecies',
      'bonsaiHarmony',
      'bonsaiHint',
    ];
    const texts: string[] = [
      ...BOAT_SKINS.flatMap((b) => [b.name, b.nameVi]),
      ...BONSAI_SPECIES.flatMap((s) => [s.name, s.nameVi, s.flavor, s.flavorVi]),
      ...keys.flatMap((k) => [t('en', k), t('vi', k)]),
    ];
    const missing: string[] = [];
    for (const s of texts) {
      for (const ch of s.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp <= 0xffff) {
          for (const font of fontSets) {
            if (!font.ids.has(cp)) {
              missing.push(`${font.fileName}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
            }
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('Sprint 23 (GOAL-22) — Kitten Nursery, Coat Genetics & Evening Sanctuary Festivals', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('validates 6 kitten coats (24 frames 0..23), 8 traits, deterministic coat inheritance, milk care & cap at 6', () => {
    expect(KITTEN_COATS).toHaveLength(6);
    expect(KITTEN_TRAITS).toHaveLength(8);
    expect(getKittenFrame('tuxedo', 0)).toBe(0);
    expect(getKittenFrame('starry_ginger', 3)).toBe(23);
    expect(Object.values(FESTIVAL_PROP_FRAME).sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);

    // Deterministic inheritance
    const c1 = inheritKittenCoat('mochi', 'sesame', 42);
    const c2 = inheritKittenCoat('mochi', 'sesame', 42);
    expect(c1).toBe(c2);

    const nursery = createDefaultNurseryState();
    // First kitten is 50% off! (tuxedo 80 -> 40g)
    expect(adoptKitten(nursery, 30, 'tuxedo', ['mochi']).ok).toBe(false);
    const first = adoptKitten(nursery, 100, 'tuxedo', ['mochi', 'sakura'], 5);
    expect(first.ok).toBe(true);
    expect(first.nextCoins).toBe(60);
    expect(first.kitten?.parents).toEqual(['mochi', 'sakura']);

    const petRes = petAdoptedKitten(nursery, first.kitten!.id);
    expect(petRes).toEqual({ ok: true, affectionGain: 6, coinGift: 3 });

    const milkRes = feedNurseryMilkBowl(nursery, 50);
    expect(milkRes).toEqual({ ok: true, fedCount: 1, nextCoins: 35 });
    expect(nursery.milkBowlsFilled).toBe(1);

    // Fill to MAX_ADOPTED_KITTENS (6) then reject 7th
    for (let i = 1; i < MAX_ADOPTED_KITTENS; i++) {
      expect(adoptKitten(nursery, 500, KITTEN_COATS[i].id, ['mochi'], i).ok).toBe(true);
    }
    expect(adoptKitten(nursery, 500, 'calico', ['mochi'], 9).reason).toBe('full');

    const perks = computeKittenPerks(nursery.kittens);
    expect(
      perks.coinBonusPct + perks.bondBonusFlat + perks.fishLuckPct + perks.cozyBonusFlat,
    ).toBeGreaterThan(0);
  });

  it('validates evening festivals, one-time keepsake rewards, save migration, achievements, PNGs & BMFont glyphs', () => {
    expect(FESTIVALS).toHaveLength(4);
    expect(isValidFestival('lantern_night')).toBe(true);
    expect(isValidFestival('disco_party')).toBe(false);
    expect(['lantern_night', 'sakura_picnic', 'harvest_moon']).toContain(getSuggestedFestival(new Date('2026-12-05')));

    const fest = createDefaultFestivalState();
    const firstHost = hostSanctuaryFestival(fest, 'lantern_night');
    expect(firstHost).toEqual({ firstTime: true, rewardCoins: 80 });
    const secondHost = hostSanctuaryFestival(fest, 'lantern_night');
    expect(secondHost).toEqual({ firstTime: false, rewardCoins: 0 });
    expect(fest.claimedKeepsakes).toEqual(['lantern_night']);

    // Achievements
    const gs = createInitialGameState();
    adoptKitten(gs.nursery, 500, 'calico', ['mochi']);
    hostSanctuaryFestival(gs.festivals, 'sakura_picnic');
    const unlocked = evaluateAchievements(gs).map((a) => a.id);
    expect(unlocked).toContain('kitten_keeper');
    expect(unlocked).toContain('festival_host');

    // Legacy & corrupted save migration
    const legacy = deserializeState(JSON.stringify({ coins: 100 }));
    expect(legacy.nursery.kittens).toEqual([]);
    expect(legacy.festivals.activeFestival).toBe('none');
    expect(sanitizeFestivalState({ activeFestival: 'bad', hostedFestivals: ['harvest_moon', 'harvest_moon', 'bogus'] })).toEqual({
      activeFestival: 'none',
      hostedFestivals: ['harvest_moon'],
      claimedKeepsakes: [],
      lanternsReleased: 0,
    });
    const cleanNurs = sanitizeNurseryState({
      kittens: Array.from({ length: 10 }, (_, i) => ({ id: `k${i}`, coat: 'ghost', trait: 'bad', name: 'Mew' })),
      milkBowlsFilled: -4,
    });
    expect(cleanNurs.kittens).toHaveLength(MAX_ADOPTED_KITTENS);
    expect(cleanNurs.kittens[0].coat).toBe('calico');
    expect(cleanNurs.milkBowlsFilled).toBe(0);

    // Assets exist
    for (const file of ['kittens_sheet.png', 'festival_props.png'] as const) {
      const full = join(rootDir, 'public', 'assets', 'sprites', file);
      expect(existsSync(full), `missing ${file}`).toBe(true);
      expect(statSync(full).size, `empty ${file}`).toBeGreaterThan(0);
    }

    // Zero missing EN/VI BMFont glyphs
    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });
    const keys: I18nKey[] = [
      'nurseryBtn',
      'nurseryTitle',
      'festivalBtn',
      'festivalTitle',
      'milkBowlBtn',
      'adoptBtn',
      'hostBtn',
      'activeTag',
      'geneticsBtn',
    ];
    const texts: string[] = [
      ...KITTEN_COATS.flatMap((c) => [c.name, c.nameVi]),
      ...KITTEN_TRAITS.flatMap((tr) => [tr.name, tr.nameVi, tr.perkEn, tr.perkVi]),
      ...PRESET_KITTEN_NAMES.flatMap((n) => [n.en, n.vi]),
      ...FESTIVALS.flatMap((f) => [f.name, f.nameVi, f.desc, f.descVi, f.keepsakeEn, f.keepsakeVi]),
      ...keys.flatMap((k) => [t('en', k), t('vi', k)]),
    ];
    const missing: string[] = [];
    for (const s of texts) {
      for (const ch of s.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp <= 0xffff) {
          for (const font of fontSets) {
            if (!font.ids.has(cp)) {
              missing.push(`${font.fileName}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
            }
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('Sprint 24 (GOAL-23) — Photo Studio 2.0 (16 Stickers, 5 Frames, 4 Filters & Scrapbook Album)', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('covers all 16 sticker frames (0..15), 5 frames, 4 filters, 12-photo quota w/ pin protection & save migration', () => {
    expect(PHOTO_STICKERS).toHaveLength(16);
    expect(PHOTO_STICKERS.map((s) => s.frame)).toEqual(Array.from({ length: 16 }, (_, i) => i));
    expect(PHOTO_FRAMES).toHaveLength(5);
    expect(PHOTO_FILTERS).toHaveLength(4);
    expect(clampStickerPos(-10, 999)).toEqual({ x: 24, y: 220 });

    const sb = createDefaultScrapbookState();
    const first = addScrapbookEntry(sb, {
      createdAt: '2026-12-05',
      scene: 'garden',
      zoneLabel: 'MEADOW',
      caption: 'SUNNY MEADOW NAP',
      frameId: 'pressed_sakura',
      filterId: 'pastel',
      stickerCount: 4,
      thumbDataUrl: 'data:image/png;base64,AA==',
    });
    expect(toggleScrapbookPin(sb, first.id)).toBe(true);

    // Fill past MAX_SCRAPBOOK_PHOTOS (12) — pinned `first` MUST survive eviction!
    for (let i = 0; i < 15; i++) {
      addScrapbookEntry(sb, {
        createdAt: '2026-12-05',
        scene: i % 2 === 0 ? 'garden' : 'cottage',
        zoneLabel: 'COTTAGE',
        caption: `SHOT ${i}`,
        frameId: 'walnut_brass',
        filterId: 'sepia',
        stickerCount: i,
        thumbDataUrl: '',
      });
    }
    expect(sb.entries).toHaveLength(MAX_SCRAPBOOK_PHOTOS);
    expect(sb.entries.some((e) => e.id === first.id)).toBe(true);
    expect(sb.totalSnapshots).toBe(16);

    expect(deleteScrapbookEntry(sb, first.id)).toBe(true);
    expect(deleteScrapbookEntry(sb, 'missing')).toBe(false);

    // Oversized or non-data URL thumbnails are stripped cleanly
    const clean = sanitizeScrapbookState({
      lastFrame: 'bogus',
      lastFilter: 'noir',
      entries: [
        { id: 'x', thumbDataUrl: 'http://evil.example/x.png', frameId: 'walnut_brass', stickerCount: 99 },
        { id: 'y', thumbDataUrl: `data:image/png;base64,${'A'.repeat(MAX_THUMB_CHARS)}`, scene: 'cottage' },
      ],
    });
    expect(clean.lastFrame).toBe('classic_cream');
    expect(clean.lastFilter).toBe('natural');
    expect(clean.entries[0].thumbDataUrl).toBe('');
    expect(clean.entries[1].thumbDataUrl).toBe('');
    expect(clean.entries[0].stickerCount).toBe(16);

    const legacy = deserializeState(JSON.stringify({ coins: 10 }));
    expect(legacy.scrapbook.entries).toEqual([]);

    // Achievement memory_keeper
    const gs = createInitialGameState();
    expect(evaluateAchievements(gs).map((a) => a.id)).not.toContain('memory_keeper');
    addScrapbookEntry(gs.scrapbook, {
      createdAt: '2026-12-05',
      scene: 'garden',
      zoneLabel: 'MEADOW',
      caption: 'HI',
      frameId: 'classic_cream',
      filterId: 'natural',
      stickerCount: 1,
      thumbDataUrl: '',
    });
    expect(evaluateAchievements(gs).map((a) => a.id)).toContain('memory_keeper');

    // photo_stickers.png on disk
    const path = join(rootDir, 'public', 'assets', 'sprites', 'photo_stickers.png');
    expect(existsSync(path)).toBe(true);
    expect(statSync(path).size).toBeGreaterThan(0);

    // Zero missing EN/VI BMFont glyphs
    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });
    const keys: I18nKey[] = [
      'studioFrame',
      'studioFilter',
      'studioCaption',
      'studioStickers',
      'studioAlbum',
      'studioSnap',
      'studioExport',
      'studioUndo',
      'studioClear',
      'studioEmpty',
      'studioSaved',
    ];
    const texts: string[] = [
      ...PHOTO_STICKERS.flatMap((s) => [s.name, s.nameVi]),
      ...PHOTO_FRAMES.flatMap((f) => [f.name, f.nameVi]),
      ...PHOTO_FILTERS.flatMap((f) => [f.name, f.nameVi]),
      ...PRESET_CAPTIONS.flatMap((c) => [c.en, c.vi]),
      ...keys.flatMap((k) => [t('en', k), t('vi', k)]),
    ];
    const missing: string[] = [];
    for (const s of texts) {
      for (const ch of s.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp <= 0xffff) {
          for (const font of fontSets) {
            if (!font.ids.has(cp)) {
              missing.push(`${font.fileName}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
            }
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('Sprint 25 (GOAL-24 / v2.0.0) — Weekly Arena, Mastery Prestige, Gamepad API & Accessibility', () => {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

  it('generates deterministic ISO-week seeded challenges, medals, differential payouts & save migration', () => {
    expect(ARENA_MODIFIERS).toHaveLength(6);
    const wk = getIsoWeekKey(new Date('2026-12-05T12:00:00Z'));
    expect(wk).toMatch(/^\d{4}-W\d{2}$/);
    const s1 = getWeeklyChallenge(wk);
    const s2 = getWeeklyChallenge(wk);
    expect(s1).toEqual(s2);
    expect(s1.chapter).toBeGreaterThanOrEqual(1);
    expect(s1.chapter).toBeLessThanOrEqual(10);
    expect(s1.modifiers.length).toBeGreaterThanOrEqual(2);
    expect(evaluateArenaMedal(1200, s1)).toBe('crown');

    const save = createDefaultWeeklyArenaState();
    const bronzeRun = recordWeeklyArenaScore(save, wk, 220);
    expect(['bronze', 'silver', 'gold']).toContain(bronzeRun.medal);
    expect(bronzeRun.rewardCoins).toBeGreaterThan(0);

    // Repeating a lower score awards 0 duplicate medal payout
    const repeat = recordWeeklyArenaScore(save, wk, 100);
    expect(repeat.rewardCoins).toBe(0);

    // Upgrading to Crown awards ONLY the positive difference up to 400g
    const crownRun = recordWeeklyArenaScore(save, wk, 999);
    expect(crownRun.medal).toBe('crown');
    expect(bronzeRun.rewardCoins + crownRun.rewardCoins).toBe(400);
    expect(save.crownCount).toBe(1);

    const messy = sanitizeWeeklyArenaState({
      bestByWeek: {
        'not-a-week': { score: 999, medal: 'crown', claimed: true },
        '2026-W49': { score: 500, medal: 'silver', claimed: true },
      },
      runsCompleted: -2,
    });
    expect(Object.keys(messy.bestByWeek)).toEqual(['2026-W49']);
    expect(messy.totalMedals).toBe(1);
    expect(messy.runsCompleted).toBe(0);
  });

  it('computes Mastery Prestige stars, 100% Codex Crowns, Captain Vanity Titles & v2.0 achievements', () => {
    expect(CAPTAIN_TITLES).toHaveLength(6);
    expect(getCatPrestigeStars(1)).toBe(0);
    expect(getCatPrestigeStars(5)).toBe(1);
    expect(getCatPrestigeStars(20)).toBe(5);
    expect(formatStars(3)).toBe('★★★');

    const gs = createInitialGameState();
    gs.cats.mochi.level = 17; // 5 stars!
    gs.ownedRods.push(RODS[1].id, RODS[2].id);
    gs.clearedStages = STAGES.map((s) => s.id);
    recordWeeklyArenaScore(gs.weeklyArena, '2026-W49', 900);

    const summary = computePrestigeSummary(gs);
    expect(summary.totalStars).toBeGreaterThanOrEqual(5);
    expect(summary.crowns.campaign).toBe(true);
    expect(summary.crowns.totalCrowns).toBeGreaterThanOrEqual(1);
    expect(summary.unlockedTitles).toContain('sardine_sovereign');

    const unlocked = evaluateAchievements(gs).map((a) => a.id);
    expect(unlocked).toContain('weekly_challenger');
    expect(unlocked).toContain('grand_prestige');
  });

  it('filters Gamepad analog deadzones, detects rising edges, migrates accessibility flags & verifies BMFont glyphs', () => {
    expect(applyAxisDeadzone(0.1)).toBe(0);
    expect(applyAxisDeadzone(-0.22)).toBe(0);
    expect(applyAxisDeadzone(1)).toBe(1);
    expect(applyAxisDeadzone(-1)).toBe(-1);

    const poller = new GamepadPoller();
    expect(poller.poll(null).connected).toBe(false);

    const makePad = (aDown: boolean, ax0: number) => ({
      connected: true,
      id: 'CozyPad',
      axes: [ax0, 0],
      buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 0 ? aDown : false })),
    });
    const p1 = poller.poll(makePad(true, 0.8));
    expect(p1.connected).toBe(true);
    expect(p1.confirmJustPressed).toBe(true);
    expect(p1.moveX).toBeGreaterThan(0.5);
    // Holding A on next frame does NOT re-trigger rising edge
    expect(poller.poll(makePad(true, 0.8)).confirmJustPressed).toBe(false);
    // Releasing then pressing again triggers rising edge
    poller.poll(makePad(false, 0));
    expect(poller.poll(makePad(true, 0)).confirmJustPressed).toBe(true);

    // Accessibility booleans migrate cleanly on legacy save
    const legacy = deserializeState(JSON.stringify({ coins: 42 }));
    expect(legacy.settings.highContrast).toBe(false);
    expect(legacy.settings.reducedMotion).toBe(false);
    expect(legacy.settings.colorblindBar).toBe(false);
    expect(legacy.settings.captainTitle).toBe('meadow_squire');

    // Zero missing EN/VI BMFont glyphs across modifiers, titles & Sprint 25 i18n keys
    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(rootDir, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });
    const keys: I18nKey[] = [
      'arenaBtn',
      'arenaTitle',
      'prestigeBtn',
      'prestigeTitle',
      'arenaLaunch',
      'accContrast',
      'accMotion',
      'accColorblind',
    ];
    const texts: string[] = [
      ...ARENA_MODIFIERS.flatMap((m) => [m.name, m.nameVi, m.desc, m.descVi]),
      ...CAPTAIN_TITLES.flatMap((ct) => [ct.name, ct.nameVi, ct.reqEn, ct.reqVi]),
      ...keys.flatMap((k) => [t('en', k), t('vi', k)]),
    ];
    const missing: string[] = [];
    for (const s of texts) {
      for (const ch of s.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        if (cp <= 0xffff) {
          for (const font of fontSets) {
            if (!font.ids.has(cp)) {
              missing.push(`${font.fileName}:${ch}(U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
            }
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('P0/P1 Stability, Cross-System Perks & Audio Fallback', () => {
  it('stacks Relic & Kitten passive bonuses into combat, coin, and fishing luck', () => {
    const s = createInitialGameState();
    const baseLuck = getFishingLuckBonus(s);
    const basePassives = getSanctuaryPassiveBonuses(s);
    expect(basePassives.battleAtkMult).toBe(1);
    expect(basePassives.coinMult).toBe(1);
    expect(basePassives.fishLuckAdd).toBe(0);

    const atkRelic = RELIC_CATALOG.find((r) => r.perkKind === 'battleAtkPct')!;
    const coinRelic = RELIC_CATALOG.find((r) => r.perkKind === 'coinPct')!;
    const luckRelic = RELIC_CATALOG.find((r) => r.perkKind === 'fishLuckPct')!;
    s.cavern.foundRelics = [atkRelic.id, coinRelic.id, luckRelic.id, atkRelic.id]; // duplicate ignored
    s.nursery.kittens.push({
      id: 'k_test_1',
      name: 'Pip',
      nameVi: 'Pip',
      coat: 'starry_ginger',
      trait: 'lucky_paws',
      mentorCatId: 'mochi',
      affection: 10,
      fedCount: 0,
      parents: ['mochi', 'golden'],
    });

    const stacked = getSanctuaryPassiveBonuses(s);
    expect(stacked.battleAtkMult).toBeCloseTo(1 + atkRelic.perkValue / 100, 3);
    expect(stacked.coinMult).toBeGreaterThan(1);
    expect(stacked.fishLuckAdd).toBeGreaterThanOrEqual(luckRelic.perkValue / 100);
    expect(getFishingLuckBonus(s)).toBeCloseTo(baseLuck + stacked.fishLuckAdd, 4);
  });

  it('aggregates Weekly Arena modifiers into concrete BattleScene multipliers', () => {
    expect(aggregateArenaModifiers(null)).toEqual({
      deployCostMult: 1,
      enemyHpMult: 1,
      enemyAtkMult: 1,
      heroAtkMult: 1,
      disableCannon: false,
      doubleBoss: false,
    });
    const combined = aggregateArenaModifiers({
      weekKey: '2026-W50',
      chapter: 4,
      title: 'Test',
      titleVi: 'Thử',
      modifiers: [...ARENA_MODIFIERS],
      totalScoreMult: 2,
      thresholds: { bronze: 250, silver: 450, gold: 700, crown: 980 },
    });
    expect(combined.deployCostMult).toBeCloseTo(0.65, 3);
    expect(combined.disableCannon).toBe(true);
    expect(combined.doubleBoss).toBe(true);
    expect(combined.heroAtkMult).toBeGreaterThan(2);
    expect(combined.enemyHpMult).toBeGreaterThan(2);
    expect(combined.enemyAtkMult).toBeGreaterThan(2);
  });

  it('sanitizes corrupt saves: unknown breeds, missing cat entries, non-array defeatedBosses & bad bento', () => {
    const corrupt = JSON.stringify({
      ownedCats: ['ghost_cat', 'sesame', 'sesame', 123, 'whisker'],
      selectedCatId: 'ghost_cat',
      cats: { ghost_cat: { breedId: 'ghost_cat', level: -5 }, sesame: { breedId: 'sesame', level: 3 } },
      activeBento: { grade: 'poison', atkMult: 'NaN', battlesLeft: 0 },
      clearedStages: ['ch1_1', 42, null],
      stats: { defeatedBosses: 'not-an-array' },
    });
    const clean = deserializeState(corrupt);
    expect(clean.ownedCats).toEqual(['sesame', 'whisker']);
    expect(clean.selectedCatId).toBe('sesame');
    expect(clean.cats.whisker?.breedId).toBe('whisker');
    expect(clean.cats.whisker?.level).toBe(1);
    expect(clean.cats.sesame?.level).toBe(3);
    expect(clean.cats.ghost_cat).toBeUndefined();
    expect(clean.activeBento).toBeNull();
    expect(clean.clearedStages).toEqual(['ch1_1']);
    expect(clean.stats.defeatedBosses).toEqual([]);
  });

  it('recovers procedural BGM when external YouTube track triggers fallback, checks Endless Ch.8-10 & landmark sync', () => {
    const eng = new SoundEngine();
    eng.applySettings({
      ...createInitialGameState().settings,
      musicLibrary: [{ videoId: 'dQw4w9WgXcQ', title: 'Test Song', artist: 'Band' }],
      jukeboxTrack: 'yt:dQw4w9WgXcQ',
    });
    eng.playBgm('garden');
    expect(eng.getCurrentTrack()).toBe('none');
    eng.setExternalBgmFallback(true);
    expect(eng.getCurrentTrack()).toBe('garden');
    eng.setExternalBgmFallback(false);
    expect(eng.getCurrentTrack()).toBe('none');

    // Late Endless (Wave 11+) includes Ch.8-10 regular enemies
    const latePool = new Set<string>();
    for (let w = 11; w <= 22; w++) {
      for (const e of buildEndlessWave(w)) latePool.add(e.enemyId);
    }
    expect(latePool.has('astral_moth')).toBe(true);
    expect(latePool.has('cloud_griffin')).toBe(true);

    // Aligned landmark coords (campfire actually lives in SE cove)
    const camp = SANCTUARY_LANDMARKS.find((l) => l.id === 'campfire')!;
    expect(camp.zone).toBe('cove');
    expect(camp.x).toBe(598);
    expect(camp.y).toBe(406);
    expect(mobileBridge.getSnapshot().totalCats).toBe(CAT_BREEDS.length);

    // Verify all newly introduced EN/VI BMFont UI strings have zero missing glyphs
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const fontFiles = ['pixel_sm_outline.xml', 'pixel_sm_plain.xml', 'pixel_lg_outline.xml'] as const;
    const fontSets = fontFiles.map((fileName) => {
      const xml = readFileSync(join(repoRoot, 'public', 'assets', 'fonts', fileName), 'utf8');
      const ids = new Set<number>();
      for (const m of xml.matchAll(/<char\s+id="(\d+)"/g)) ids.add(Number(m[1]));
      return { fileName, ids };
    });
    const newUiTexts = [
      'CẤM PHÁO TUẦN NÀY!',
      'SONG TRÙM!',
      'HẠ TRÙM TRƯỚC!',
      'TẬP HỢP • TRÙM 2/10',
      'ẢI SAU ▶',
      'KHÓA PHÁO',
      'TRUYỆN ▶',
      'ĐẠI TIỆC ▶',
      '* CHẠM BẤT KỲ ĐÂU ĐỂ BẬT NHẠC *',
      '* TAP OR PRESS KEY FOR MUSIC *',
    ];
    const missing: string[] = [];
    for (const txt of newUiTexts) {
      for (const ch of txt.normalize('NFC')) {
        const cp = ch.codePointAt(0)!;
        for (const f of fontSets) {
          if (!f.ids.has(cp)) missing.push(`${f.fileName}:${ch}(U+${cp.toString(16).toUpperCase()})`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
