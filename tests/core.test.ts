import { describe, expect, it } from 'vitest';
import { evaluateAchievements } from '../src/systems/achievements.ts';
import { stepBoids, type Boid } from '../src/systems/boids.ts';
import { calculateAttackDamage, calculateEnergyRate, calculateMaxEnergy, workerUpgradeCost } from '../src/systems/combatMath.ts';
import { createReelState, pickFishForSpot, rollFishWeight, stepReelMiniGame } from '../src/systems/fishingSim.ts';
import {
  addCaughtFish,
  buyOrEquipCosmetic,
  createInitialGameState,
  feedFishToCat,
  getCatCombatStats,
  petCat,
  recruitCat,
  sellAllFish,
  xpNeededForLevel,
} from '../src/systems/gameState.ts';
import { createGrassTuft, stepGrassTufts } from '../src/systems/grassPhysics.ts';
import { deserializeState, serializeState } from '../src/systems/saveSystem.ts';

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
