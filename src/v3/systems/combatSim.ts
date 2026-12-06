/**
 * Pure TypeScript real-time top-down Action RPG simulation engine for Kitty Garden v3.
 * ZERO Phaser imports — 100% deterministic & unit-testable in Vitest.
 *
 * Implements Milestone M1 core loop per `docs/v3/features/action-combat/design.md`:
 * - 8-directional Hero movement with 16x16 grid axis-sliding
 * - 3-hit sword combo (1.0 / 1.15 / 1.45x ATK, 0.55s chain window, 0.14s input buffer)
 * - Dash with i-frames (0.22s) + Perfect Dodge (slow-mo +20 Ult energy)
 * - Telegraphed enemy attacks (circle / line / cone, wind-up >= 0.60s)
 * - Boss/heavy Poise & Stagger (3.0s stun, 1.5x vulnerability)
 * - Real Companion Party AI (tank taunt, mage projectiles, support heal circle, rogue flank,
 *   Mythic Dragon Cat 2.5x flying over water + 120px flame cone Ultimate w/ Burn DoT!)
 * - Map interactables (chests, waystone heal, campfire rest, NPC dialogue)
 */
import type { V3EnemySpawnDef, V3InteractableDef, V3RegionData } from '../data/ch1Regions.ts';
import {
  V3_COMPANION_MAP,
  V3_DEFAULT_PARTY,
  V3_HERO_CONFIG,
  type V3CompanionDef,
} from '../data/skills.ts';
import { findNearestSafePoint, moveWithSlide } from './worldGrid.ts';

export type V3EnemyKind = V3EnemySpawnDef['enemyType'];

export interface V3EnemyArchetype {
  kind: V3EnemyKind;
  nameEn: string;
  nameVi: string;
  sheet: 'enemies_sheet' | 'bosses_sheet';
  rowIndex: number;
  scale: number;
  isBoss: boolean;
  maxHp: number;
  maxPoise: number;
  atk: number;
  moveSpeed: number;
  aggroRadius: number;
  attackRange: number;
  attackCooldownSec: number;
  telegraphKind: 'circle' | 'line' | 'cone';
  telegraphWindupSec: number;
  telegraphRadius: number;
  telegraphLength: number;
  rewardCoins: number;
  ultGain: number;
}

export const V3_ENEMY_ARCHETYPES: Record<V3EnemyKind, V3EnemyArchetype> = {
  crow: {
    kind: 'crow',
    nameEn: 'Grumpy Crow',
    nameVi: 'Quạ Quạu',
    sheet: 'enemies_sheet',
    rowIndex: 0,
    scale: 1.0,
    isBoss: false,
    maxHp: 78,
    maxPoise: 45,
    atk: 12,
    moveSpeed: 48,
    aggroRadius: 155,
    attackRange: 34,
    attackCooldownSec: 1.9,
    telegraphKind: 'line',
    telegraphWindupSec: 0.68,
    telegraphRadius: 13,
    telegraphLength: 42,
    rewardCoins: 10,
    ultGain: 8,
  },
  slime: {
    kind: 'slime',
    nameEn: 'Moss Slime',
    nameVi: 'Slime Rêu',
    sheet: 'enemies_sheet',
    rowIndex: 1,
    scale: 1.05,
    isBoss: false,
    maxHp: 118,
    maxPoise: 65,
    atk: 15,
    moveSpeed: 34,
    aggroRadius: 135,
    attackRange: 36,
    attackCooldownSec: 2.35,
    telegraphKind: 'circle',
    telegraphWindupSec: 0.78,
    telegraphRadius: 34,
    telegraphLength: 0,
    rewardCoins: 14,
    ultGain: 10,
  },
  vanguard_crow: {
    kind: 'vanguard_crow',
    nameEn: 'Crow Vanguard',
    nameVi: 'Quạ Tiên Phong',
    sheet: 'enemies_sheet',
    rowIndex: 0,
    scale: 1.28,
    isBoss: false,
    maxHp: 210,
    maxPoise: 95,
    atk: 20,
    moveSpeed: 54,
    aggroRadius: 175,
    attackRange: 48,
    attackCooldownSec: 2.0,
    telegraphKind: 'cone',
    telegraphWindupSec: 0.75,
    telegraphRadius: 56,
    telegraphLength: 56,
    rewardCoins: 28,
    ultGain: 16,
  },
  baron_crow_preview: {
    kind: 'baron_crow_preview',
    nameEn: 'Baron Crow',
    nameVi: 'Bá Tước Quạ',
    sheet: 'enemies_sheet',
    rowIndex: 4,
    scale: 1.58,
    isBoss: true,
    maxHp: 680,
    maxPoise: 150,
    atk: 24,
    moveSpeed: 52,
    aggroRadius: 360,
    attackRange: 58,
    attackCooldownSec: 1.85,
    telegraphKind: 'circle',
    telegraphWindupSec: 0.84,
    telegraphRadius: 48,
    telegraphLength: 68,
    rewardCoins: 140,
    ultGain: 35,
  },
};

export interface V3HeroState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimAngle: number;
  facingRight: boolean;
  hp: number;
  maxHp: number;
  atk: number;
  critChance: number;
  comboStep: number; // 0, 1, 2 (next hit index)
  comboResetT: number;
  attackCdT: number;
  attackPoseT: number;
  attackBufferT: number;
  dashT: number;
  dashDirX: number;
  dashDirY: number;
  dashCdT: number;
  iframeT: number;
  hurtT: number;
  perfectDodges: number;
}

export interface V3CompanionState {
  slot: number;
  def: V3CompanionDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingRight: boolean;
  hp: number;
  maxHp: number;
  downedT: number;
  atkCdT: number;
  attackPoseT: number;
  healCdT: number;
  hurtT: number;
  hoverPhase: number;
}

export interface V3EnemyState {
  id: string;
  arch: V3EnemyArchetype;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  facingRight: boolean;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  staggerT: number;
  phase: 1 | 2;
  attackCounter: number;
  atkCdT: number;
  hurtT: number;
  burnT: number;
  burnDps: number;
  burnTickT: number;
  castingTelegraphId: number | null;
}

export interface V3Telegraph {
  id: number;
  enemyId: string;
  kind: 'circle' | 'line' | 'cone';
  x: number;
  y: number;
  angle: number;
  radius: number;
  length: number;
  halfAngleRad: number;
  elapsed: number;
  duration: number;
  damage: number;
  perfectDodged: boolean;
}

export interface V3Projectile {
  id: number;
  fromAlly: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  poiseDamage: number;
  critChance: number;
  color: number;
  splashRadius: number;
  burnDpsPct: number;
  ttl: number;
}

export interface V3GroundZone {
  id: number;
  kind: 'heal' | 'flame_cone';
  x: number;
  y: number;
  angle: number;
  radius: number;
  halfAngleRad: number;
  color: number;
  ttl: number;
  maxTtl: number;
  pulseT: number;
  pulseInterval: number;
  amount: number;
}

export interface V3InputFrame {
  moveX: number;
  moveY: number;
  attackPressed: boolean;
  dashPressed: boolean;
  interactPressed: boolean;
  ultSlotPressed: 0 | 1 | 2 | null;
  /** Optional explicit aim angle (radians) from mouse pointer; ignored if null. */
  aimAngle?: number | null;
  /** Enables ±25° soft auto-aim toward closest enemy (ideal on mobile touch). */
  softAutoAim?: boolean;
}

export type V3CombatEvent =
  | { type: 'hero_slash'; x: number; y: number; angle: number; comboIdx: number; reach: number }
  | { type: 'hit_enemy'; enemyId: string; x: number; y: number; amount: number; crit: boolean; staggered: boolean; source: 'hero' | 'companion' | 'burn' | 'ult' }
  | { type: 'enemy_stagger'; enemyId: string; x: number; y: number }
  | { type: 'boss_phase2'; enemyId: string; x: number; y: number }
  | { type: 'enemy_ko'; enemyId: string; x: number; y: number; isBoss: boolean; coins: number }
  | { type: 'hero_dash'; x: number; y: number; angle: number }
  | { type: 'perfect_dodge'; x: number; y: number }
  | { type: 'hero_hurt'; x: number; y: number; amount: number }
  | { type: 'hero_respawn'; x: number; y: number }
  | { type: 'companion_ult'; slot: number; defId: string; nameEn: string; nameVi: string; x: number; y: number; angle: number; color: number; kind: V3CompanionDef['ultimate']['kind'] }
  | { type: 'heal_pulse'; x: number; y: number; amount: number }
  | { type: 'telegraph_boom'; kind: V3Telegraph['kind']; x: number; y: number; angle: number; radius: number; length: number }
  | { type: 'chest_opened'; id: string; x: number; y: number; coins: number; tickets: number }
  | { type: 'waystone_heal'; id: string; x: number; y: number }
  | { type: 'open_dialogue'; interactable: V3InteractableDef }
  | { type: 'boss_spawned'; enemyId: string; x: number; y: number }
  | { type: 'boss_defeated'; enemyId: string; coins: number; tickets: number };

export interface V3SimState {
  region: V3RegionData;
  hero: V3HeroState;
  companions: V3CompanionState[];
  enemies: V3EnemyState[];
  telegraphs: V3Telegraph[];
  projectiles: V3Projectile[];
  zones: V3GroundZone[];
  ultEnergy: number;
  coinsEarned: number;
  ticketsEarned: number;
  enemiesDefeated: number;
  patrolsRemaining: number;
  bossSpawned: boolean;
  bossDefeated: boolean;
  openedChests: Set<string>;
  talkedNpcs: Set<string>;
  lastSafeX: number;
  lastSafeY: number;
  hitstopT: number;
  slowMoT: number;
  elapsedSec: number;
  paused: boolean;
  nextId: number;
  nearestInteractableId: string | null;
}

export function createV3SimState(
  region: V3RegionData,
  partyIds: readonly string[] = V3_DEFAULT_PARTY,
): V3SimState {
  const safeHero = findNearestSafePoint(region.grid, region.heroSpawn.x, region.heroSpawn.y, 7, false);
  const hero: V3HeroState = {
    x: safeHero.x,
    y: safeHero.y,
    vx: 0,
    vy: 0,
    aimAngle: 0,
    facingRight: true,
    hp: V3_HERO_CONFIG.maxHp,
    maxHp: V3_HERO_CONFIG.maxHp,
    atk: V3_HERO_CONFIG.baseAtk,
    critChance: V3_HERO_CONFIG.critChance,
    comboStep: 0,
    comboResetT: 0,
    attackCdT: 0,
    attackPoseT: 0,
    attackBufferT: 0,
    dashT: 0,
    dashDirX: 1,
    dashDirY: 0,
    dashCdT: 0,
    iframeT: 0,
    hurtT: 0,
    perfectDodges: 0,
  };

  const state: V3SimState = {
    region,
    hero,
    companions: [],
    enemies: [],
    telegraphs: [],
    projectiles: [],
    zones: [],
    ultEnergy: 45, // start nearly half-charged so players feel an Ult within first fight!
    coinsEarned: 0,
    ticketsEarned: 0,
    enemiesDefeated: 0,
    patrolsRemaining: 0,
    bossSpawned: false,
    bossDefeated: false,
    openedChests: new Set(),
    talkedNpcs: new Set(),
    lastSafeX: safeHero.x,
    lastSafeY: safeHero.y,
    hitstopT: 0,
    slowMoT: 0,
    elapsedSec: 0,
    paused: false,
    nextId: 1,
    nearestInteractableId: null,
  };

  setV3Party(state, partyIds);
  spawnWaveGroup(state, 'patrol');
  state.patrolsRemaining = state.enemies.length;
  return state;
}

export function setV3Party(state: V3SimState, partyIds: readonly string[]): void {
  const validDefs = partyIds
    .map((id) => V3_COMPANION_MAP[id])
    .filter((d): d is V3CompanionDef => Boolean(d))
    .slice(0, 3);
  const offsets: readonly [number, number][] = [
    [-26, -18],
    [-28, 18],
    [-46, 0],
  ];
  state.companions = validDefs.map((def, slot) => {
    const [ox, oy] = offsets[slot] ?? [-28, 0];
    const safe = findNearestSafePoint(
      state.region.grid,
      state.hero.x + ox,
      state.hero.y + oy,
      def.ignoresWater ? 6 : 7,
      def.ignoresWater,
    );
    return {
      slot,
      def,
      x: safe.x,
      y: safe.y,
      vx: 0,
      vy: 0,
      facingRight: state.hero.facingRight,
      hp: def.maxHp,
      maxHp: def.maxHp,
      downedT: 0,
      atkCdT: 0.25 * slot,
      attackPoseT: 0,
      healCdT: 2.0,
      hurtT: 0,
      hoverPhase: slot * 1.9,
    };
  });
}

export function spawnWaveGroup(state: V3SimState, group: 'patrol' | 'boss_preview'): V3EnemyState[] {
  const spawned: V3EnemyState[] = [];
  for (const sp of state.region.enemySpawns) {
    if (sp.waveGroup !== group) continue;
    if (state.enemies.some((e) => e.id === sp.id)) continue;
    const arch = V3_ENEMY_ARCHETYPES[sp.enemyType];
    const safe = findNearestSafePoint(state.region.grid, sp.x, sp.y, arch.isBoss ? 10 : 7, false);
    const enemy: V3EnemyState = {
      id: sp.id,
      arch,
      x: safe.x,
      y: safe.y,
      homeX: safe.x,
      homeY: safe.y,
      facingRight: false,
      hp: arch.maxHp,
      maxHp: arch.maxHp,
      poise: arch.maxPoise,
      maxPoise: arch.maxPoise,
      staggerT: 0,
      phase: 1,
      attackCounter: 0,
      atkCdT: 0.75,
      hurtT: 0,
      burnT: 0,
      burnDps: 0,
      burnTickT: 0,
      castingTelegraphId: null,
    };
    state.enemies.push(enemy);
    spawned.push(enemy);
    if (arch.isBoss) state.bossSpawned = true;
  }
  return spawned;
}

export function triggerBossPreview(state: V3SimState): V3CombatEvent[] {
  if (state.enemies.some((e) => e.arch.isBoss)) return [];
  state.bossDefeated = false;
  const spawned = spawnWaveGroup(state, 'boss_preview');
  return spawned.map((b) => ({ type: 'boss_spawned', enemyId: b.id, x: b.x, y: b.y }));
}

export function resetM1Encounters(state: V3SimState): void {
  state.enemies = [];
  state.telegraphs = [];
  state.projectiles = [];
  state.zones = [];
  state.bossSpawned = false;
  state.bossDefeated = false;
  state.hero.hp = state.hero.maxHp;
  for (const c of state.companions) {
    c.hp = c.maxHp;
    c.downedT = 0;
  }
  spawnWaveGroup(state, 'patrol');
  state.patrolsRemaining = state.enemies.length;
}

export function isPointInsideTelegraph(px: number, py: number, tg: V3Telegraph): boolean {
  const dx = px - tg.x;
  const dy = py - tg.y;
  if (tg.kind === 'circle') {
    return dx * dx + dy * dy <= tg.radius * tg.radius;
  }
  if (tg.kind === 'cone') {
    const dist = Math.hypot(dx, dy);
    if (dist > tg.radius) return false;
    if (dist < 4) return true;
    const diff = normalizeAngle(Math.atan2(dy, dx) - tg.angle);
    return Math.abs(diff) <= tg.halfAngleRad;
  }
  // Line capsule from (tg.x, tg.y) along tg.angle of length tg.length with half-width tg.radius
  const ux = Math.cos(tg.angle);
  const uy = Math.sin(tg.angle);
  const proj = Math.max(0, Math.min(tg.length, dx * ux + dy * uy));
  const cx = tg.x + ux * proj;
  const cy = tg.y + uy * proj;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey <= tg.radius * tg.radius;
}

export function stepV3Sim(
  state: V3SimState,
  rawDt: number,
  input: V3InputFrame,
  rng: () => number = Math.random,
): V3CombatEvent[] {
  const events: V3CombatEvent[] = [];
  const clampedDt = Math.max(0, Math.min(rawDt, 0.05));
  if (state.paused || clampedDt <= 0) {
    state.hero.vx = 0;
    state.hero.vy = 0;
    return events;
  }

  // Hitstop freezes combat motion briefly on heavy hits / crits / ultimates for tactile punch!
  if (state.hitstopT > 0) {
    state.hitstopT = Math.max(0, state.hitstopT - clampedDt);
    if (input.attackPressed) state.hero.attackBufferT = V3_HERO_CONFIG.inputBufferSec;
    return events;
  }

  let dt = clampedDt;
  if (state.slowMoT > 0) {
    state.slowMoT = Math.max(0, state.slowMoT - clampedDt);
    dt = clampedDt * 0.35;
  }
  state.elapsedSec += dt;

  const h = state.hero;
  h.attackCdT = Math.max(0, h.attackCdT - dt);
  h.attackPoseT = Math.max(0, h.attackPoseT - dt);
  h.dashCdT = Math.max(0, h.dashCdT - dt);
  h.iframeT = Math.max(0, h.iframeT - dt);
  h.hurtT = Math.max(0, h.hurtT - dt);
  h.attackBufferT = Math.max(0, h.attackBufferT - dt);
  if (h.comboResetT > 0) {
    h.comboResetT = Math.max(0, h.comboResetT - dt);
    if (h.comboResetT === 0) h.comboStep = 0;
  }

  // Buffer attack input (0.14s window) so fast clicking feels ultra responsive
  if (input.attackPressed) {
    h.attackBufferT = V3_HERO_CONFIG.inputBufferSec;
  }

  // Normalize movement vector
  let mx = Number.isFinite(input.moveX) ? input.moveX : 0;
  let my = Number.isFinite(input.moveY) ? input.moveY : 0;
  const mLen = Math.hypot(mx, my);
  if (mLen > 1e-3) {
    const inv = mLen > 1 ? 1 / mLen : 1;
    mx *= inv;
    my *= inv;
    h.aimAngle = Math.atan2(my, mx);
    if (Math.abs(mx) > 0.12) h.facingRight = mx > 0;
  }
  if (typeof input.aimAngle === 'number' && Number.isFinite(input.aimAngle)) {
    h.aimAngle = input.aimAngle;
    if (Math.abs(Math.cos(input.aimAngle)) > 0.15) {
      h.facingRight = Math.cos(input.aimAngle) >= 0;
    }
  }

  // Dash trigger (+ Perfect Dodge check against about-to-detonate telegraphs!)
  if (input.dashPressed && h.dashCdT <= 0 && h.dashT <= 0) {
    const dirAngle = mLen > 0.1 ? Math.atan2(my, mx) : h.aimAngle;
    h.dashDirX = Math.cos(dirAngle);
    h.dashDirY = Math.sin(dirAngle);
    h.dashT = V3_HERO_CONFIG.dashDurationSec;
    h.iframeT = V3_HERO_CONFIG.dashIframeSec;
    h.dashCdT = V3_HERO_CONFIG.dashCooldownSec;
    events.push({ type: 'hero_dash', x: h.x, y: h.y, angle: dirAngle });

    for (const tg of state.telegraphs) {
      const rem = tg.duration - tg.elapsed;
      if (!tg.perfectDodged && rem >= 0 && rem <= V3_HERO_CONFIG.perfectDodgeWindowSec) {
        if (isPointInsideTelegraph(h.x, h.y, tg)) {
          tg.perfectDodged = true;
          h.perfectDodges += 1;
          state.slowMoT = Math.max(state.slowMoT, V3_HERO_CONFIG.perfectDodgeSlowSec);
          state.ultEnergy = Math.min(V3_HERO_CONFIG.maxUltEnergy, state.ultEnergy + V3_HERO_CONFIG.perfectDodgeUltBonus);
          h.dashCdT *= 0.5;
          events.push({ type: 'perfect_dodge', x: h.x, y: h.y });
          break;
        }
      }
    }
  }

  // Move hero (dash velocity or normal 8-dir walk)
  if (h.dashT > 0) {
    const stepT = Math.min(dt, h.dashT);
    const dashSpeed = V3_HERO_CONFIG.dashDistancePx / V3_HERO_CONFIG.dashDurationSec;
    const moved = moveWithSlide(state.region.grid, h.x, h.y, h.dashDirX * dashSpeed * stepT, h.dashDirY * dashSpeed * stepT, 7, false);
    h.x = moved.x;
    h.y = moved.y;
    h.vx = h.dashDirX * dashSpeed;
    h.vy = h.dashDirY * dashSpeed;
    h.dashT = Math.max(0, h.dashT - dt);
  } else {
    const attackSlow = h.attackPoseT > 0 ? 0.45 : 1;
    const spd = V3_HERO_CONFIG.baseSpeed * attackSlow;
    const moved = moveWithSlide(state.region.grid, h.x, h.y, mx * spd * dt, my * spd * dt, 7, false);
    h.vx = moved.blockedX ? 0 : mx * spd;
    h.vy = moved.blockedY ? 0 : my * spd;
    h.x = moved.x;
    h.y = moved.y;
  }

  // Execute buffered 3-hit Hero combo attack
  if (h.attackBufferT > 0 && h.attackCdT <= 0 && h.dashT <= 0) {
    h.attackBufferT = 0;
    const stepIdx = h.comboStep % 3;
    const swingAngle = computeHeroSwingAngle(state, Boolean(input.softAutoAim));
    h.aimAngle = swingAngle;
    if (Math.abs(Math.cos(swingAngle)) > 0.1) h.facingRight = Math.cos(swingAngle) >= 0;

    // Tactile forward micro-lunge
    const lunge = V3_HERO_CONFIG.comboLungePx[stepIdx];
    const lunged = moveWithSlide(state.region.grid, h.x, h.y, Math.cos(swingAngle) * lunge, Math.sin(swingAngle) * lunge, 7, false);
    h.x = lunged.x;
    h.y = lunged.y;

    const reach = V3_HERO_CONFIG.comboReach[stepIdx];
    const halfArc = V3_HERO_CONFIG.comboArcRad[stepIdx] / 2;
    const dmgMult = V3_HERO_CONFIG.comboMults[stepIdx];
    const poiseDmg = V3_HERO_CONFIG.comboPoise[stepIdx];

    h.attackCdT = V3_HERO_CONFIG.comboCooldowns[stepIdx];
    h.attackPoseT = stepIdx === 2 ? 0.24 : 0.16;
    h.comboStep = (stepIdx + 1) % 3;
    h.comboResetT = V3_HERO_CONFIG.comboWindowSec;

    events.push({ type: 'hero_slash', x: h.x, y: h.y, angle: swingAngle, comboIdx: stepIdx, reach });

    let anyCrit = false;
    let anyHit = false;
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const en = state.enemies[i];
      const dx = en.x - h.x;
      const dy = en.y - h.y;
      const dist = Math.hypot(dx, dy);
      const pad = en.arch.isBoss ? 14 : 8;
      if (dist > reach + pad) continue;
      if (dist > 8) {
        const diff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - swingAngle));
        if (diff > halfArc) continue;
      }
      const isCrit = rng() < h.critChance + (stepIdx === 2 ? 0.12 : 0);
      if (isCrit) anyCrit = true;
      anyHit = true;
      const rawDmg = h.atk * dmgMult * (isCrit ? 1.6 : 1);
      const kb = stepIdx === 2 ? (en.arch.isBoss ? 4 : 14) : en.arch.isBoss ? 1.5 : 6;
      const kbAngle = dist > 1 ? Math.atan2(dy, dx) : swingAngle;
      applyEnemyDamage(state, i, rawDmg, poiseDmg, isCrit, 'hero', kbAngle, kb, events);
      state.ultEnergy = Math.min(V3_HERO_CONFIG.maxUltEnergy, state.ultEnergy + (stepIdx === 2 ? 7 : 4));
    }
    if (anyHit) {
      state.hitstopT = Math.max(
        state.hitstopT,
        anyCrit || stepIdx === 2 ? V3_HERO_CONFIG.hitstopCritSec : V3_HERO_CONFIG.hitstopNormalSec,
      );
    }
  }

  // Companion Ultimate trigger (press 1 / 2 / 3 when ultEnergy >= 100)
  if (input.ultSlotPressed !== null && state.ultEnergy >= V3_HERO_CONFIG.maxUltEnergy) {
    const comp = state.companions[input.ultSlotPressed];
    if (comp && comp.downedT <= 0) {
      state.ultEnergy = 0;
      castCompanionUltimate(state, comp, rng, events);
    }
  }

  // Interactable proximity scan + interact trigger (`E`)
  updateInteractables(state, input.interactPressed, events);

  // Step companion AI (tank taunt, mage projectiles, support heal zone, rogue flank, Dragon flying!)
  stepCompanions(state, dt, rng, events);

  // Step enemies (burn DoT, stagger, chase, telegraph attacks)
  stepEnemies(state, dt, events);

  // Step telegraphs (detonate when elapsed >= duration)
  stepTelegraphs(state, dt, events);

  // Step projectiles (allied magic bolts & fireballs)
  stepProjectiles(state, dt, rng, events);

  // Step ground zones (emerald healing circles & lingering dragon flame cones)
  stepGroundZones(state, dt, events);

  // Update patrols remaining & auto-summon Baron Crow preview when all patrols cleared!
  const nonBossAlive = state.enemies.filter((e) => !e.arch.isBoss).length;
  state.patrolsRemaining = nonBossAlive;
  if (nonBossAlive === 0 && !state.bossSpawned && !state.bossDefeated) {
    events.push(...triggerBossPreview(state));
  }

  return events;
}

function computeHeroSwingAngle(state: V3SimState, softAutoAim: boolean): number {
  const h = state.hero;
  if (!softAutoAim || state.enemies.length === 0) return h.aimAngle;
  let bestAngle = h.aimAngle;
  let bestDist: number = V3_HERO_CONFIG.softAimRangePx;
  for (const en of state.enemies) {
    const dx = en.x - h.x;
    const dy = en.y - h.y;
    const dist = Math.hypot(dx, dy);
    if (dist > bestDist || dist < 1) continue;
    const ang = Math.atan2(dy, dx);
    if (Math.abs(normalizeAngle(ang - h.aimAngle)) <= V3_HERO_CONFIG.softAimHalfRad) {
      bestDist = dist;
      bestAngle = ang;
    }
  }
  return bestAngle;
}

function castCompanionUltimate(
  state: V3SimState,
  comp: V3CompanionState,
  rng: () => number,
  events: V3CombatEvent[],
): void {
  const ult = comp.def.ultimate;
  const target = findClosestEnemy(state, comp.x, comp.y, 260);
  const angle = target ? Math.atan2(target.y - comp.y, target.x - comp.x) : state.hero.aimAngle;
  comp.facingRight = Math.cos(angle) >= 0;
  comp.attackPoseT = 0.45;
  state.hitstopT = Math.max(state.hitstopT, V3_HERO_CONFIG.hitstopUltSec);

  events.push({
    type: 'companion_ult',
    slot: comp.slot,
    defId: comp.def.id,
    nameEn: ult.name,
    nameVi: ult.nameVi,
    x: comp.x,
    y: comp.y,
    angle,
    color: ult.color,
    kind: ult.kind,
  });

  if (ult.kind === 'dragon_flame_cone') {
    // 120px roaring flame cone + Burn DoT (6% HP/s for 3s)!
    const halfCone = 0.56; // ~64 deg full cone
    state.zones.push({
      id: state.nextId++,
      kind: 'flame_cone',
      x: comp.x,
      y: comp.y - comp.def.flyHeightPx * 0.4,
      angle,
      radius: ult.range,
      halfAngleRad: halfCone,
      color: ult.color,
      ttl: 0.72,
      maxTtl: 0.72,
      pulseT: 0.9,
      pulseInterval: 0.9,
      amount: 0,
    });
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const en = state.enemies[i];
      const dx = en.x - comp.x;
      const dy = en.y - comp.y;
      const dist = Math.hypot(dx, dy);
      if (dist > ult.range + 16) continue;
      if (dist > 10 && Math.abs(normalizeAngle(Math.atan2(dy, dx) - angle)) > halfCone) continue;
      const isCrit = rng() < comp.def.critChance + 0.2;
      const dmg = comp.def.atk * ult.powerMult * (isCrit ? 1.5 : 1);
      en.burnT = Math.max(en.burnT, ult.burnDurationSec ?? 3.0);
      en.burnDps = Math.max(en.burnDps, Math.max(6, Math.round(en.maxHp * (ult.burnPctPerSec ?? 0.06))));
      applyEnemyDamage(state, i, dmg, ult.poiseDamage, isCrit, 'ult', angle, en.arch.isBoss ? 6 : 18, events);
    }
    return;
  }

  if (ult.kind === 'petal_sanctuary') {
    // Giant sanctuary heal circle centered on Hero + light AoE damage push!
    state.zones.push({
      id: state.nextId++,
      kind: 'heal',
      x: state.hero.x,
      y: state.hero.y,
      angle: 0,
      radius: ult.range,
      halfAngleRad: Math.PI,
      color: 0x5be39d,
      ttl: 4.2,
      maxTtl: 4.2,
      pulseT: 0.05,
      pulseInterval: 0.7,
      amount: 28,
    });
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const en = state.enemies[i];
      const d = Math.hypot(en.x - state.hero.x, en.y - state.hero.y);
      if (d <= ult.range + 10) {
        const ka = Math.atan2(en.y - state.hero.y, en.x - state.hero.x);
        applyEnemyDamage(state, i, comp.def.atk * ult.powerMult, ult.poiseDamage, false, 'ult', ka, 16, events);
      }
    }
    return;
  }

  if (ult.kind === 'star_barrage') {
    // Fan of 5 piercing sparkle tea-bolts!
    for (let k = -2; k <= 2; k++) {
      const a = angle + k * 0.22;
      state.projectiles.push({
        id: state.nextId++,
        fromAlly: true,
        x: comp.x,
        y: comp.y - 6,
        vx: Math.cos(a) * 215,
        vy: Math.sin(a) * 215,
        radius: 7,
        damage: comp.def.atk * ult.powerMult,
        poiseDamage: ult.poiseDamage,
        critChance: comp.def.critChance + 0.15,
        color: ult.color,
        splashRadius: 22,
        burnDpsPct: 0,
        ttl: 0.85,
      });
    }
    return;
  }

  if (ult.kind === 'shadow_flurry' && target) {
    const dest = findNearestSafePoint(state.region.grid, target.x - Math.cos(angle) * 18, target.y - Math.sin(angle) * 18, 7, false);
    comp.x = dest.x;
    comp.y = dest.y;
  }

  // Circle slam fallback (taunt_slam / shadow_flurry)
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const en = state.enemies[i];
    const d = Math.hypot(en.x - comp.x, en.y - comp.y);
    if (d <= ult.range + 12) {
      const ka = Math.atan2(en.y - comp.y, en.x - comp.x);
      applyEnemyDamage(state, i, comp.def.atk * ult.powerMult, ult.poiseDamage, rng() < comp.def.critChance + 0.2, 'ult', ka, 12, events);
    }
  }
}

function updateInteractables(
  state: V3SimState,
  interactPressed: boolean,
  events: V3CombatEvent[],
): void {
  const h = state.hero;
  let best: V3InteractableDef | null = null;
  let bestDist = 30;
  for (const item of state.region.interactables) {
    if (item.kind === 'chest' && state.openedChests.has(item.id)) continue;
    const d = Math.hypot(item.x - h.x, item.y - h.y);
    if (d <= bestDist) {
      bestDist = d;
      best = item;
    }
  }
  state.nearestInteractableId = best?.id ?? null;
  if (!interactPressed || !best) return;

  if (best.kind === 'chest') {
    state.openedChests.add(best.id);
    const coins = best.rewardCoins ?? 50;
    const tickets = best.rewardTickets ?? 1;
    state.coinsEarned += coins;
    state.ticketsEarned += tickets;
    events.push({ type: 'chest_opened', id: best.id, x: best.x, y: best.y, coins, tickets });
  } else if (best.kind === 'waystone' || best.kind === 'campfire') {
    state.hero.hp = state.hero.maxHp;
    state.lastSafeX = state.hero.x;
    state.lastSafeY = state.hero.y;
    for (const c of state.companions) {
      c.hp = c.maxHp;
      c.downedT = 0;
    }
    events.push({ type: 'waystone_heal', id: best.id, x: best.x, y: best.y });
  } else if (best.kind === 'npc' || best.kind === 'portal_locked') {
    if (best.kind === 'npc') state.talkedNpcs.add(best.id);
    events.push({ type: 'open_dialogue', interactable: best });
  }
}

function stepCompanions(
  state: V3SimState,
  dt: number,
  rng: () => number,
  events: V3CombatEvent[],
): void {
  const h = state.hero;
  const followOffsets: readonly [number, number][] = [
    [-28, -20],
    [-32, 20],
    [-50, 0],
  ];

  for (const c of state.companions) {
    c.hoverPhase += dt * 3.1;
    c.hurtT = Math.max(0, c.hurtT - dt);
    c.attackPoseT = Math.max(0, c.attackPoseT - dt);
    if (c.downedT > 0) {
      c.downedT = Math.max(0, c.downedT - dt);
      if (c.downedT === 0) {
        c.hp = Math.round(c.maxHp * 0.75);
        const safe = findNearestSafePoint(state.region.grid, h.x - 20, h.y, 7, c.def.ignoresWater);
        c.x = safe.x;
        c.y = safe.y;
      }
      continue;
    }

    c.atkCdT = Math.max(0, c.atkCdT - dt);
    c.healCdT = Math.max(0, c.healCdT - dt);

    // Support passive: drop emerald healing circle under most injured ally!
    if (c.def.healAura && c.healCdT <= 0) {
      let injuredX: number | null = null;
      let injuredY: number | null = null;
      let worstRatio = 0.88;
      if (h.hp / h.maxHp < worstRatio) {
        worstRatio = h.hp / h.maxHp;
        injuredX = h.x;
        injuredY = h.y;
      }
      for (const ally of state.companions) {
        if (ally.downedT > 0) continue;
        const r = ally.hp / ally.maxHp;
        if (r < worstRatio) {
          worstRatio = r;
          injuredX = ally.x;
          injuredY = ally.y;
        }
      }
      if (injuredX !== null && injuredY !== null) {
        c.healCdT = c.def.healAura.cooldownSec;
        c.attackPoseT = 0.25;
        state.zones.push({
          id: state.nextId++,
          kind: 'heal',
          x: injuredX,
          y: injuredY,
          angle: 0,
          radius: c.def.healAura.radius,
          halfAngleRad: Math.PI,
          color: 0x5be39d,
          ttl: c.def.healAura.durationSec,
          maxTtl: c.def.healAura.durationSec,
          pulseT: 0.05,
          pulseInterval: c.def.healAura.pulseSec,
          amount: c.def.healAura.healPerPulse,
        });
      }
    }

    // Engage closest enemy near Hero
    const target = findClosestEnemy(state, h.x, h.y, 185);
    let moveDx = 0;
    let moveDy = 0;

    if (target) {
      const dx = target.x - c.x;
      const dy = target.y - c.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > 2) c.facingRight = dx >= 0;

      const isRanged = Boolean(c.def.projectile);
      if (dist > c.def.preferredRange + (target.arch.isBoss ? 12 : 4)) {
        const inv = 1 / Math.max(1, dist);
        moveDx = dx * inv * c.def.moveSpeed;
        moveDy = dy * inv * c.def.moveSpeed;
      } else if (isRanged && dist < c.def.preferredRange * 0.52) {
        // Kite smoothly backward to stay at mage/dragon range
        const inv = 1 / Math.max(1, dist);
        moveDx = -dx * inv * c.def.moveSpeed * 0.65;
        moveDy = -dy * inv * c.def.moveSpeed * 0.65;
      }

      if (dist <= c.def.preferredRange + 16 && c.atkCdT <= 0) {
        c.atkCdT = c.def.attackInterval;
        c.attackPoseT = 0.22;
        if (c.def.projectile) {
          const ang = Math.atan2(dy, dx);
          state.projectiles.push({
            id: state.nextId++,
            fromAlly: true,
            x: c.x + Math.cos(ang) * 8,
            y: c.y - c.def.flyHeightPx * 0.5 - 6,
            vx: Math.cos(ang) * c.def.projectile.speed,
            vy: Math.sin(ang) * c.def.projectile.speed,
            radius: c.def.projectile.radius,
            damage: c.def.atk,
            poiseDamage: c.def.role === 'mythic_aerial' ? 14 : 7,
            critChance: c.def.critChance,
            color: c.def.projectile.color,
            splashRadius: c.def.projectile.splashRadius ?? 0,
            burnDpsPct: c.def.projectile.burnDpsPct ?? 0,
            ttl: 1.25,
          });
        } else {
          const idx = state.enemies.indexOf(target);
          if (idx >= 0) {
            const isCrit = rng() < c.def.critChance;
            const dmg = c.def.atk * (isCrit ? 1.55 : 1);
            const ang = Math.atan2(dy, dx);
            applyEnemyDamage(state, idx, dmg, c.def.role === 'tank' ? 14 : 9, isCrit, 'companion', ang, 4, events);
          }
        }
        state.ultEnergy = Math.min(V3_HERO_CONFIG.maxUltEnergy, state.ultEnergy + 3);
      }
    } else {
      // Smooth formation follow behind Hero
      const [ox, oy] = followOffsets[c.slot] ?? [-30, 0];
      const faceSign = h.facingRight ? 1 : -1;
      const gx = h.x + ox * faceSign;
      const gy = h.y + oy;
      const dx = gx - c.x;
      const dy = gy - c.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 140) {
        // Gentle regroup if stuck way behind
        const safe = findNearestSafePoint(state.region.grid, gx, gy, 7, c.def.ignoresWater);
        c.x = safe.x;
        c.y = safe.y;
      } else if (dist > 8) {
        const spd = Math.min(c.def.moveSpeed * 1.18, dist * 3.8);
        moveDx = (dx / dist) * spd;
        moveDy = (dy / dist) * spd;
        if (Math.abs(dx) > 2) c.facingRight = dx >= 0;
      }
    }

    const moved = moveWithSlide(
      state.region.grid,
      c.x,
      c.y,
      moveDx * dt,
      moveDy * dt,
      c.def.ignoresWater ? 5 : 7,
      c.def.ignoresWater,
    );
    c.x = moved.x;
    c.y = moved.y;
    c.vx = moved.blockedX ? 0 : moveDx;
    c.vy = moved.blockedY ? 0 : moveDy;
  }
}

function stepEnemies(state: V3SimState, dt: number, events: V3CombatEvent[]): void {
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const en = state.enemies[i];
    en.hurtT = Math.max(0, en.hurtT - dt);
    en.atkCdT = Math.max(0, en.atkCdT - dt);

    // Burn DoT (from Pyro Wyrm fireballs & Solar Whisker Breath!)
    if (en.burnT > 0) {
      en.burnT = Math.max(0, en.burnT - dt);
      en.burnTickT -= dt;
      if (en.burnTickT <= 0) {
        en.burnTickT = 0.5;
        const tickDmg = Math.max(2, Math.round(en.burnDps * 0.5));
        applyEnemyDamage(state, i, tickDmg, 0, false, 'burn', 0, 0, events);
        if (state.enemies[i] !== en) continue; // enemy died from burn
      }
    }

    // Staggered (poise broken -> stunned 3.0s, 1.5x vulnerability!)
    if (en.staggerT > 0) {
      en.staggerT = Math.max(0, en.staggerT - dt);
      if (en.staggerT === 0) {
        en.poise = en.maxPoise;
      }
      continue;
    }

    // Wait while actively charging a telegraph
    if (en.castingTelegraphId !== null) continue;

    // Pick aggro target: tank companion with taunt inside radius takes priority over Hero!
    let targetX = state.hero.x;
    let targetY = state.hero.y;
    let bestD = Math.hypot(targetX - en.x, targetY - en.y);
    for (const c of state.companions) {
      if (c.downedT > 0) continue;
      const d = Math.hypot(c.x - en.x, c.y - en.y);
      if (c.def.tauntRadius > 0 && d <= c.def.tauntRadius) {
        targetX = c.x;
        targetY = c.y;
        bestD = d;
        break;
      }
      if (d < bestD * 0.78) {
        targetX = c.x;
        targetY = c.y;
        bestD = d;
      }
    }

    if (bestD > en.arch.aggroRadius) continue;

    const dx = targetX - en.x;
    const dy = targetY - en.y;
    if (Math.abs(dx) > 2) en.facingRight = dx >= 0;

    if (bestD > en.arch.attackRange) {
      const spd = en.arch.moveSpeed * (en.phase === 2 ? 1.18 : 1);
      const moved = moveWithSlide(
        state.region.grid,
        en.x,
        en.y,
        (dx / Math.max(1, bestD)) * spd * dt,
        (dy / Math.max(1, bestD)) * spd * dt,
        en.arch.isBoss ? 10 : 7,
        false,
      );
      en.x = moved.x;
      en.y = moved.y;
    } else if (en.atkCdT <= 0) {
      en.attackCounter += 1;
      const ang = Math.atan2(dy, dx);
      let kind: V3Telegraph['kind'] = en.arch.telegraphKind;
      let tx = en.x;
      let ty = en.y;
      let radius = en.arch.telegraphRadius;
      let length = en.arch.telegraphLength;
      let windup = en.arch.telegraphWindupSec;

      if (en.arch.isBoss) {
        // Multi-pattern Boss kit (Baron Crow preview: alternates Line Lunge, Feather Cone & Royal Dive!)
        const pat = en.attackCounter % 3;
        if (pat === 1) {
          kind = 'line';
          radius = 16;
          length = en.phase === 2 ? 96 : 78;
          windup = en.phase === 2 ? 0.64 : 0.74;
        } else if (pat === 2) {
          kind = 'cone';
          radius = en.phase === 2 ? 84 : 70;
          windup = en.phase === 2 ? 0.68 : 0.78;
        } else {
          kind = 'circle';
          tx = targetX;
          ty = targetY;
          radius = en.phase === 2 ? 54 : 46;
          windup = en.phase === 2 ? 0.78 : 0.88;
        }
      }

      const id = state.nextId++;
      en.castingTelegraphId = id;
      en.atkCdT = en.arch.attackCooldownSec * (en.phase === 2 ? 0.78 : 1);
      state.telegraphs.push({
        id,
        enemyId: en.id,
        kind,
        x: tx,
        y: ty,
        angle: ang,
        radius,
        length,
        halfAngleRad: 0.52,
        elapsed: 0,
        duration: Math.max(0.6, windup),
        damage: Math.round(en.arch.atk * (en.phase === 2 ? 1.22 : 1)),
        perfectDodged: false,
      });
    }
  }
}

function stepTelegraphs(state: V3SimState, dt: number, events: V3CombatEvent[]): void {
  const h = state.hero;
  for (let i = state.telegraphs.length - 1; i >= 0; i--) {
    const tg = state.telegraphs[i];
    tg.elapsed += dt;
    if (tg.elapsed < tg.duration) continue;

    // Detonate telegraph!
    const caster = state.enemies.find((e) => e.id === tg.enemyId);
    if (caster) caster.castingTelegraphId = null;

    events.push({
      type: 'telegraph_boom',
      kind: tg.kind,
      x: tg.x,
      y: tg.y,
      angle: tg.angle,
      radius: tg.radius,
      length: tg.length,
    });

    // If Boss cast a line lunge, smoothly advance Boss slightly along line!
    if (caster && caster.arch.isBoss && tg.kind === 'line') {
      const moved = moveWithSlide(
        state.region.grid,
        caster.x,
        caster.y,
        Math.cos(tg.angle) * 32,
        Math.sin(tg.angle) * 32,
        10,
        false,
      );
      caster.x = moved.x;
      caster.y = moved.y;
    }

    // Damage Hero unless dashing inside i-frames!
    if (h.iframeT <= 0 && isPointInsideTelegraph(h.x, h.y, tg)) {
      h.hp = Math.max(0, h.hp - tg.damage);
      h.hurtT = 0.22;
      events.push({ type: 'hero_hurt', x: h.x, y: h.y, amount: tg.damage });
      if (h.hp <= 0) {
        // Respawn gently at last Waystone/Campfire with 100% HP (per design.md edge cases!)
        h.hp = h.maxHp;
        h.x = state.lastSafeX;
        h.y = state.lastSafeY;
        h.iframeT = 1.2;
        events.push({ type: 'hero_respawn', x: h.x, y: h.y });
      }
    }

    // Damage grounded/nearby companions (respecting Tank damage reduction!)
    for (const c of state.companions) {
      if (c.downedT > 0) continue;
      if (isPointInsideTelegraph(c.x, c.y, tg)) {
        const reduced = Math.max(1, Math.round(tg.damage * (1 - c.def.damageReduce)));
        c.hp = Math.max(0, c.hp - reduced);
        c.hurtT = 0.2;
        if (c.hp <= 0) {
          c.downedT = V3_HERO_CONFIG.companionRespawnSec;
        }
      }
    }

    state.telegraphs.splice(i, 1);
  }
}

function stepProjectiles(
  state: V3SimState,
  dt: number,
  rng: () => number,
  events: V3CombatEvent[],
): void {
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.ttl -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (
      p.ttl <= 0 ||
      p.x < 8 ||
      p.y < 8 ||
      p.x > state.region.grid.widthPx - 8 ||
      p.y > state.region.grid.heightPx - 8
    ) {
      state.projectiles.splice(i, 1);
      continue;
    }
    if (!p.fromAlly) continue;

    let hitIdx = -1;
    for (let j = 0; j < state.enemies.length; j++) {
      const en = state.enemies[j];
      const hitR = p.radius + (en.arch.isBoss ? 15 : 10);
      if (Math.hypot(en.x - p.x, en.y - p.y) <= hitR) {
        hitIdx = j;
        break;
      }
    }
    if (hitIdx < 0) continue;

    const ang = Math.atan2(p.vy, p.vx);
    if (p.splashRadius > 0) {
      for (let j = state.enemies.length - 1; j >= 0; j--) {
        const en = state.enemies[j];
        if (Math.hypot(en.x - p.x, en.y - p.y) <= p.splashRadius + (en.arch.isBoss ? 12 : 6)) {
          const crit = rng() < p.critChance;
          if (p.burnDpsPct > 0) {
            en.burnT = Math.max(en.burnT, 2.2);
            en.burnDps = Math.max(en.burnDps, Math.max(4, Math.round(en.maxHp * p.burnDpsPct)));
          }
          applyEnemyDamage(state, j, p.damage * (crit ? 1.5 : 1), p.poiseDamage, crit, 'companion', ang, 3, events);
        }
      }
    } else {
      const crit = rng() < p.critChance;
      applyEnemyDamage(state, hitIdx, p.damage * (crit ? 1.5 : 1), p.poiseDamage, crit, 'companion', ang, 2, events);
    }
    state.projectiles.splice(i, 1);
  }
}

function stepGroundZones(state: V3SimState, dt: number, events: V3CombatEvent[]): void {
  const h = state.hero;
  for (let i = state.zones.length - 1; i >= 0; i--) {
    const z = state.zones[i];
    z.ttl -= dt;
    if (z.kind === 'heal') {
      z.pulseT -= dt;
      if (z.pulseT <= 0) {
        z.pulseT = z.pulseInterval;
        let healedAny = false;
        if (Math.hypot(h.x - z.x, h.y - z.y) <= z.radius && h.hp < h.maxHp) {
          h.hp = Math.min(h.maxHp, h.hp + z.amount);
          healedAny = true;
        }
        for (const c of state.companions) {
          if (c.downedT > 0) continue;
          if (Math.hypot(c.x - z.x, c.y - z.y) <= z.radius && c.hp < c.maxHp) {
            c.hp = Math.min(c.maxHp, c.hp + z.amount);
            healedAny = true;
          }
        }
        if (healedAny) {
          events.push({ type: 'heal_pulse', x: z.x, y: z.y, amount: z.amount });
        }
      }
    }
    if (z.ttl <= 0) state.zones.splice(i, 1);
  }
}

function applyEnemyDamage(
  state: V3SimState,
  enemyIdx: number,
  rawDmg: number,
  poiseDmg: number,
  crit: boolean,
  source: 'hero' | 'companion' | 'burn' | 'ult',
  kbAngle: number,
  kbPx: number,
  events: V3CombatEvent[],
): void {
  const en = state.enemies[enemyIdx];
  if (!en) return;
  const staggered = en.staggerT > 0;
  const finalDmg = Math.max(1, Math.round(rawDmg * (staggered ? 1.5 : 1)));
  en.hp -= finalDmg;
  if (source !== 'burn') en.hurtT = 0.14;

  if (kbPx > 0) {
    const moved = moveWithSlide(
      state.region.grid,
      en.x,
      en.y,
      Math.cos(kbAngle) * kbPx,
      Math.sin(kbAngle) * kbPx,
      en.arch.isBoss ? 10 : 7,
      false,
    );
    en.x = moved.x;
    en.y = moved.y;
  }

  events.push({
    type: 'hit_enemy',
    enemyId: en.id,
    x: en.x,
    y: en.y,
    amount: finalDmg,
    crit,
    staggered,
    source,
  });

  // Boss Phase 2 transition at 50% HP!
  if (en.arch.isBoss && en.phase === 1 && en.hp > 0 && en.hp <= en.maxHp * 0.5) {
    en.phase = 2;
    events.push({ type: 'boss_phase2', enemyId: en.id, x: en.x, y: en.y });
  }

  // Poise break -> Stagger 3.0s (cancels active telegraph!)
  if (poiseDmg > 0 && en.staggerT <= 0 && en.hp > 0) {
    en.poise = Math.max(0, en.poise - poiseDmg);
    if (en.poise === 0) {
      en.staggerT = 3.0;
      if (en.castingTelegraphId !== null) {
        state.telegraphs = state.telegraphs.filter((t) => t.id !== en.castingTelegraphId);
        en.castingTelegraphId = null;
      }
      events.push({ type: 'enemy_stagger', enemyId: en.id, x: en.x, y: en.y });
    }
  }

  if (en.hp <= 0) {
    if (en.castingTelegraphId !== null) {
      state.telegraphs = state.telegraphs.filter((t) => t.id !== en.castingTelegraphId);
    }
    state.coinsEarned += en.arch.rewardCoins;
    state.enemiesDefeated += 1;
    state.ultEnergy = Math.min(V3_HERO_CONFIG.maxUltEnergy, state.ultEnergy + en.arch.ultGain);
    events.push({
      type: 'enemy_ko',
      enemyId: en.id,
      x: en.x,
      y: en.y,
      isBoss: en.arch.isBoss,
      coins: en.arch.rewardCoins,
    });
    if (en.arch.isBoss) {
      state.bossDefeated = true;
      state.ticketsEarned += 3;
      events.push({ type: 'boss_defeated', enemyId: en.id, coins: en.arch.rewardCoins, tickets: 3 });
    }
    state.enemies.splice(enemyIdx, 1);
  }
}

function findClosestEnemy(state: V3SimState, x: number, y: number, maxRange: number): V3EnemyState | null {
  let best: V3EnemyState | null = null;
  let bestD = maxRange;
  for (const en of state.enemies) {
    const d = Math.hypot(en.x - x, en.y - y);
    if (d <= bestD) {
      bestD = d;
      best = en;
    }
  }
  return best;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
