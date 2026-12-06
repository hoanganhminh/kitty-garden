export interface DamageRoll {
  amount: number;
  isCrit: boolean;
  knockbackPx: number;
}

export function calculateAttackDamage(
  baseAtk: number,
  critChance: number,
  isSpecial = false,
  rng: () => number = Math.random,
): DamageRoll {
  const variance = 0.9 + rng() * 0.2;
  const isCrit = rng() < critChance || (isSpecial && rng() < 0.45);
  const mult = (isSpecial ? 1.75 : 1.0) * (isCrit ? 1.65 : 1.0);
  const amount = Math.max(1, Math.round(baseAtk * variance * mult));
  const knockbackPx = isSpecial ? 26 : isCrit ? 16 : 7;
  return { amount, isCrit, knockbackPx };
}

/**
 * Reduces incoming damage by enemy fractional armor (clamped to 0..0.75), always dealing at least 1 damage.
 */
export function applyEnemyArmor(rawDamage: number, armor = 0): number {
  const safeRaw = Number.isFinite(rawDamage) ? Math.max(1, rawDamage) : 1;
  const safeArmor = Number.isFinite(armor) ? Math.min(0.75, Math.max(0, armor)) : 0;
  return Math.max(1, Math.round(safeRaw * (1 - safeArmor)));
}

/**
 * Computes effective knockback pixels after enemy knockback resistance (and baseline boss stability).
 */
export function applyKnockbackResist(knockbackPx: number, resist = 0, isBoss = false): number {
  const safeKb = Number.isFinite(knockbackPx) ? Math.max(0, knockbackPx) : 0;
  const clampedResist = Number.isFinite(resist) ? Math.min(1, Math.max(0, resist)) : 0;
  const effectiveResist = isBoss ? Math.max(0.65, clampedResist) : clampedResist;
  return Math.round(safeKb * (1 - effectiveResist) * 100) / 100;
}

/**
 * Computes ally movement speed factoring in an active frost chill slow debuff.
 */
export function applyChillSpeed(baseSpeed: number, chillTimerSec: number, chillSlow = 0): number {
  const safeSpeed = Number.isFinite(baseSpeed) ? Math.max(0, baseSpeed) : 0;
  if (!Number.isFinite(chillTimerSec) || chillTimerSec <= 0) return safeSpeed;
  const clampedSlow = Number.isFinite(chillSlow) ? Math.min(0.65, Math.max(0, chillSlow)) : 0;
  return Math.round(safeSpeed * (1 - clampedSlow) * 100) / 100;
}

export function calculateEnergyRate(workerLevel: number): number {
  return 11 + (workerLevel - 1) * 4.5;
}

export function calculateMaxEnergy(workerLevel: number): number {
  return 120 + (workerLevel - 1) * 45;
}

export function workerUpgradeCost(workerLevel: number): number {
  return Math.round(45 + (workerLevel - 1) * 35);
}

export const CANNON_COOLDOWN_SEC = 18;

export type EndlessEnemyId =
  | 'crow'
  | 'slime'
  | 'crab'
  | 'raccoon'
  | 'ember_beetle'
  | 'cinder_imp'
  | 'frost_puffin'
  | 'glacier_walrus'
  | 'astral_moth'
  | 'starlight_golem'
  | 'reef_lancer'
  | 'cloud_griffin'
  | 'baron_crow'
  | 'king_slime'
  | 'admiral_crab'
  | 'ronin_raccoon'
  | 'emperor_seagull'
  | 'magma_tortoise'
  | 'yeti_penguin'
  | 'astral_owl'
  | 'kraken_chef'
  | 'celestial_dragon';

export interface EndlessWaveEntry {
  enemyId: EndlessEnemyId;
  count: number;
  spacingSec: number;
  hpScale: number;
  atkScale: number;
}

const ENDLESS_EARLY_REGULARS: readonly EndlessEnemyId[] = ['crow', 'slime', 'crab', 'raccoon'];
const ENDLESS_REGULARS: readonly EndlessEnemyId[] = [
  'crow',
  'slime',
  'crab',
  'raccoon',
  'ember_beetle',
  'cinder_imp',
  'frost_puffin',
  'glacier_walrus',
];
const ENDLESS_LATE_REGULARS: readonly EndlessEnemyId[] = [
  'crow',
  'slime',
  'crab',
  'raccoon',
  'ember_beetle',
  'cinder_imp',
  'frost_puffin',
  'glacier_walrus',
  'astral_moth',
  'starlight_golem',
  'reef_lancer',
  'cloud_griffin',
];
const ENDLESS_BOSSES: readonly EndlessEnemyId[] = [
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
];

/**
 * Calculates base-defense Sardine Cannon shockwave damage from squad average level & worker level.
 */
export function calculateCannonDamage(avgCatLevel: number, workerLv: number): number {
  const safeAvgLv = Number.isFinite(avgCatLevel) ? Math.max(1, avgCatLevel) : 1;
  const safeWorkerLv = Number.isFinite(workerLv) ? Math.max(1, workerLv) : 1;
  return Math.round(52 + safeAvgLv * 18 + safeWorkerLv * 12);
}

/**
 * Builds an escalating Endless Mode wave with mixed enemies and a rotating boss every 3rd wave.
 */
export function buildEndlessWave(waveNum: number): EndlessWaveEntry[] {
  const w = Number.isFinite(waveNum) ? Math.max(1, Math.floor(waveNum)) : 1;
  const hpScale = Math.round((1 + (w - 1) * 0.16) * 1000) / 1000;
  const atkScale = Math.round((1 + (w - 1) * 0.12) * 1000) / 1000;

  const pool = w >= 11 ? ENDLESS_LATE_REGULARS : w >= 6 ? ENDLESS_REGULARS : ENDLESS_EARLY_REGULARS;

  const entries: EndlessWaveEntry[] = [
    {
      enemyId: pool[(w - 1) % pool.length],
      count: 3 + Math.min(8, Math.floor(w * 0.7)),
      spacingSec: Math.max(0.85, Math.round((2.2 - w * 0.08) * 100) / 100),
      hpScale,
      atkScale,
    },
    {
      enemyId: pool[w % pool.length],
      count: 2 + Math.min(7, Math.floor((w + 1) * 0.55)),
      spacingSec: Math.max(0.95, Math.round((2.5 - w * 0.07) * 100) / 100),
      hpScale,
      atkScale,
    },
  ];

  if (w >= 2) {
    entries.push({
      enemyId: pool[(w + 1) % pool.length],
      count: 1 + Math.min(6, Math.floor(w * 0.45)),
      spacingSec: Math.max(1.1, Math.round((2.8 - w * 0.06) * 100) / 100),
      hpScale,
      atkScale,
    });
  }

  if (w >= 5) {
    entries.push({
      enemyId: pool[(w + 2) % pool.length],
      count: 1 + Math.min(5, Math.floor((w - 3) * 0.4)),
      spacingSec: Math.max(1.2, Math.round((2.9 - w * 0.05) * 100) / 100),
      hpScale,
      atkScale,
    });
  }

  if (w % 3 === 0) {
    const bossIdx = (Math.floor(w / 3) - 1) % ENDLESS_BOSSES.length;
    entries.push({
      enemyId: ENDLESS_BOSSES[bossIdx],
      count: 1,
      spacingSec: 4.5,
      hpScale,
      atkScale,
    });
  }

  return entries;
}

/**
 * Calculates total Endless Mode coin reward for reaching/clearing `waveReached` waves.
 */
export function computeEndlessCoins(waveReached: number): number {
  const w = Number.isFinite(waveReached) ? Math.max(0, Math.floor(waveReached)) : 0;
  return Math.max(0, w * 28 + Math.floor(w / 3) * 45);
}
