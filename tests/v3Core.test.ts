import { describe, expect, it } from 'vitest';
import { buildCh1MeadowSlice } from '../src/v3/data/ch1Regions.ts';
import { V3_COMPANION_MAP, V3_HERO_CONFIG, V3_MYTHIC_PARTY } from '../src/v3/data/skills.ts';
import {
  V3_ENEMY_ARCHETYPES,
  createV3SimState,
  isPointInsideTelegraph,
  setV3Party,
  stepV3Sim,
  triggerBossPreview,
  type V3InputFrame,
} from '../src/v3/systems/combatSim.ts';
import {
  TileKind,
  createWorldGrid,
  fillTileRect,
  findNearestSafePoint,
  isCirclePassable,
  moveWithSlide,
} from '../src/v3/systems/worldGrid.ts';

const IDLE_INPUT: V3InputFrame = {
  moveX: 0,
  moveY: 0,
  attackPressed: false,
  dashPressed: false,
  interactPressed: false,
  ultSlotPressed: null,
};

describe('Kitty Garden v3 — WorldGrid & Ch.1 Meadow Safety', () => {
  it('places hero, every interactable, and every enemy spawn on strictly walkable 16x16 tiles', () => {
    const region = buildCh1MeadowSlice();
    expect(isCirclePassable(region.grid, region.heroSpawn.x, region.heroSpawn.y, 7, false)).toBe(true);

    for (const item of region.interactables) {
      expect(
        isCirclePassable(region.grid, item.x, item.y, 6, false),
        `interactable ${item.id} (${item.x},${item.y}) must be walkable`,
      ).toBe(true);
    }
    for (const sp of region.enemySpawns) {
      expect(
        isCirclePassable(region.grid, sp.x, sp.y, 7, false),
        `enemy spawn ${sp.id} (${sp.x},${sp.y}) must be walkable`,
      ).toBe(true);
    }
    // Central pond interior blocks grounded units but allows aerial units (Mythic Dragon Cat!)
    expect(isCirclePassable(region.grid, region.pondCenter.x, region.pondCenter.y, 6, false)).toBe(false);
    expect(isCirclePassable(region.grid, region.pondCenter.x, region.pondCenter.y, 6, true)).toBe(true);
  });

  it('slides cleanly along walls diagonally and pushes trapped circles out of water', () => {
    const g = createWorldGrid(20, 20, TileKind.Grass);
    fillTileRect(g, 8, 5, 11, 14, TileKind.Water);

    // Pushing right-and-down against vertical water edge slides cleanly along Y!
    const res = moveWithSlide(g, 8 * 16 - 7, 10 * 16, 10, 12, 7, false);
    expect(res.blockedX).toBe(true);
    expect(res.blockedY).toBe(false);
    expect(res.y).toBeCloseTo(10 * 16 + 12, 2);

    // Circle spawned deep inside pond escapes automatically on first step or findNearestSafePoint
    const safe = findNearestSafePoint(g, 9.5 * 16, 9.5 * 16, 7, false);
    expect(isCirclePassable(g, safe.x, safe.y, 7, false)).toBe(true);
    const unstuck = moveWithSlide(g, 9.5 * 16, 9.5 * 16, 1, 0, 7, false);
    expect(isCirclePassable(g, unstuck.x, unstuck.y, 7, false)).toBe(true);
  });
});

describe('Kitty Garden v3 — Action Combat Simulation (M1)', () => {
  it('executes 3-hit combo with escalating 1.0 / 1.15 / 1.45x damage & resets after chain window', () => {
    const sim = createV3SimState(buildCh1MeadowSlice());
    sim.companions = []; // isolate hero hits
    sim.enemies = [];
    triggerBossPreview(sim);
    const boss = sim.enemies[0];
    boss.x = sim.hero.x + 24;
    boss.y = sim.hero.y;
    boss.atkCdT = 99;

    const noCrit = () => 0.99;
    const hitDmgs: number[] = [];

    for (let hit = 0; hit < 3; hit++) {
      const evs = stepV3Sim(sim, 0.016, { ...IDLE_INPUT, attackPressed: true, aimAngle: 0 }, noCrit);
      const dmgEv = evs.find((e) => e.type === 'hit_enemy');
      expect(dmgEv?.type).toBe('hit_enemy');
      if (dmgEv && dmgEv.type === 'hit_enemy') hitDmgs.push(dmgEv.amount);
      // Advance past hitstop & attack cooldown while keeping inside comboWindow (0.55s)
      for (let f = 0; f < 16; f++) stepV3Sim(sim, 0.02, IDLE_INPUT, noCrit);
      boss.x = sim.hero.x + 24; // undo micro knockback
    }

    expect(hitDmgs[0]).toBe(Math.round(V3_HERO_CONFIG.baseAtk * 1.0));
    expect(hitDmgs[1]).toBe(Math.round(V3_HERO_CONFIG.baseAtk * 1.15));
    expect(hitDmgs[2]).toBe(Math.round(V3_HERO_CONFIG.baseAtk * 1.45));

    // Wait past combo reset window -> resets back to comboStep 0
    for (let f = 0; f < 25; f++) stepV3Sim(sim, 0.04, IDLE_INPUT, noCrit);
    expect(sim.hero.comboStep).toBe(0);
  });

  it('grants dash i-frames and rewards Perfect Dodge with slow-mo & +20 Ult energy', () => {
    const sim = createV3SimState(buildCh1MeadowSlice());
    sim.enemies = [];
    sim.companions = [];
    sim.ultEnergy = 10;
    const startHp = sim.hero.hp;

    // Place a circle telegraph about to detonate in 0.08s right under the hero
    sim.telegraphs.push({
      id: 99,
      enemyId: 'fake',
      kind: 'circle',
      x: sim.hero.x,
      y: sim.hero.y,
      angle: 0,
      radius: 46,
      length: 0,
      halfAngleRad: Math.PI,
      elapsed: 0.72,
      duration: 0.8,
      damage: 40,
      perfectDodged: false,
    });
    expect(isPointInsideTelegraph(sim.hero.x, sim.hero.y, sim.telegraphs[0])).toBe(true);

    const evs = stepV3Sim(sim, 0.016, { ...IDLE_INPUT, moveX: 1, dashPressed: true });
    expect(evs.some((e) => e.type === 'perfect_dodge')).toBe(true);
    expect(sim.hero.perfectDodges).toBe(1);
    expect(sim.slowMoT).toBeGreaterThan(0);
    expect(sim.ultEnergy).toBe(30); // +20 bonus!

    // Advance until telegraph detonates while i-frame protects hero -> zero HP lost!
    for (let f = 0; f < 10; f++) stepV3Sim(sim, 0.03, IDLE_INPUT);
    expect(sim.hero.hp).toBe(startHp);
  });

  it('guarantees fair enemy telegraph wind-up >= 0.60s, breaks Poise for 1.5x Stagger, and triggers Boss Phase 2', () => {
    for (const arch of Object.values(V3_ENEMY_ARCHETYPES)) {
      expect(arch.telegraphWindupSec, arch.kind).toBeGreaterThanOrEqual(0.6);
    }

    const sim = createV3SimState(buildCh1MeadowSlice());
    sim.companions = [];
    sim.enemies = [];
    triggerBossPreview(sim);
    const boss = sim.enemies[0];
    boss.x = sim.hero.x + 22;
    boss.y = sim.hero.y;
    boss.poise = 10; // next hit breaks poise!
    boss.hp = Math.ceil(boss.maxHp * 0.5) + 5;
    boss.atkCdT = 99;

    const evs = stepV3Sim(sim, 0.016, { ...IDLE_INPUT, attackPressed: true, aimAngle: 0 }, () => 0.99);
    expect(evs.some((e) => e.type === 'enemy_stagger')).toBe(true);
    expect(evs.some((e) => e.type === 'boss_phase2')).toBe(true);
    expect(boss.staggerT).toBeCloseTo(3.0 - 0.016, 3);
    expect(boss.phase).toBe(2);

    // Next hit against staggered boss deals 1.5x vulnerability damage!
    for (let f = 0; f < 14; f++) stepV3Sim(sim, 0.02, IDLE_INPUT, () => 0.99);
    boss.x = sim.hero.x + 22;
    const evs2 = stepV3Sim(sim, 0.016, { ...IDLE_INPUT, attackPressed: true, aimAngle: 0 }, () => 0.99);
    const hit2 = evs2.find((e) => e.type === 'hit_enemy');
    expect(hit2?.type).toBe('hit_enemy');
    if (hit2 && hit2.type === 'hit_enemy') {
      expect(hit2.staggered).toBe(true);
      expect(hit2.amount).toBe(Math.round(V3_HERO_CONFIG.baseAtk * 1.15 * 1.5));
    }
  });

  it('runs distinct companion roles: Mage fires projectile, Support heals, Mythic Pyro Wyrm (2.5x) breathes Burn cone', () => {
    const sim = createV3SimState(buildCh1MeadowSlice());
    sim.enemies = [];
    triggerBossPreview(sim);
    const boss = sim.enemies[0];
    boss.x = sim.hero.x + 76;
    boss.y = sim.hero.y;
    boss.atkCdT = 99;

    // Injure hero so Sakura (slot 2 support) deploys an emerald heal circle
    sim.hero.hp = 110;
    const sakura = sim.companions.find((c) => c.def.id === 'sakura')!;
    sakura.healCdT = 0;
    const matcha = sim.companions.find((c) => c.def.id === 'matcha')!;
    matcha.atkCdT = 0;
    matcha.x = sim.hero.x;
    matcha.y = sim.hero.y;

    stepV3Sim(sim, 0.02, IDLE_INPUT, () => 0.99);
    expect(sim.projectiles.length).toBeGreaterThan(0); // Matcha shot a real ranged tea-bolt!
    expect(sim.zones.some((z) => z.kind === 'heal')).toBe(true); // Sakura placed heal circle!

    // Step slightly so heal zone pulses and restores hero HP
    for (let f = 0; f < 6; f++) stepV3Sim(sim, 0.02, IDLE_INPUT, () => 0.99);
    expect(sim.hero.hp).toBeGreaterThan(110);

    // Switch to Mythic party featuring Pyro Wyrm (scale 2.5x, flying over water!)
    expect(V3_COMPANION_MAP.pyro_wyrm.scale).toBe(2.5);
    expect(V3_COMPANION_MAP.pyro_wyrm.ignoresWater).toBe(true);
    setV3Party(sim, V3_MYTHIC_PARTY);
    sim.companions[0].x = sim.hero.x;
    sim.companions[0].y = sim.hero.y;
    sim.ultEnergy = 100;
    const hpBeforeBreath = boss.hp;

    const ultEvs = stepV3Sim(sim, 0.02, { ...IDLE_INPUT, ultSlotPressed: 0 }, () => 0.99);
    expect(ultEvs.some((e) => e.type === 'companion_ult' && e.kind === 'dragon_flame_cone')).toBe(true);
    expect(sim.zones.some((z) => z.kind === 'flame_cone' && z.radius === 120)).toBe(true);
    expect(boss.hp).toBeLessThan(hpBeforeBreath);
    expect(boss.burnT).toBeGreaterThan(2.5);
    expect(sim.ultEnergy).toBeLessThan(10); // consumed 100 -> 0 (plus any companion basic attack +3 in same tick)
  });

  it('opens chests once for coins + Golden Bell tickets and restores full HP at Waystone', () => {
    const region = buildCh1MeadowSlice();
    const sim = createV3SimState(region);
    const chest = region.interactables.find((i) => i.kind === 'chest')!;
    sim.hero.x = chest.x;
    sim.hero.y = chest.y;

    const ev1 = stepV3Sim(sim, 0.016, { ...IDLE_INPUT, interactPressed: true });
    expect(ev1.some((e) => e.type === 'chest_opened')).toBe(true);
    expect(sim.coinsEarned).toBe(chest.rewardCoins);
    expect(sim.ticketsEarned).toBe(chest.rewardTickets);

    // Pressing E again does NOT double-loot the opened chest
    const ev2 = stepV3Sim(sim, 0.016, { ...IDLE_INPUT, interactPressed: true });
    expect(ev2.some((e) => e.type === 'chest_opened')).toBe(false);
    expect(sim.ticketsEarned).toBe(chest.rewardTickets);

    // Waystone heals injured Hero & revives downed companion
    const way = region.interactables.find((i) => i.kind === 'waystone')!;
    sim.hero.x = way.x;
    sim.hero.y = way.y;
    sim.hero.hp = 40;
    sim.companions[0].downedT = 10;
    sim.companions[0].hp = 0;
    const ev3 = stepV3Sim(sim, 0.016, { ...IDLE_INPUT, interactPressed: true });
    expect(ev3.some((e) => e.type === 'waystone_heal')).toBe(true);
    expect(sim.hero.hp).toBe(sim.hero.maxHp);
    expect(sim.companions[0].downedT).toBe(0);
    expect(sim.companions[0].hp).toBe(sim.companions[0].maxHp);
  });
});
