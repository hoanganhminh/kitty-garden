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
  | 'baron_crow'
  | 'king_slime'
  | 'admiral_crab'
  | 'ronin_raccoon'
  | 'emperor_seagull';

export interface EndlessWaveEntry {
  enemyId: EndlessEnemyId;
  count: number;
  spacingSec: number;
  hpScale: number;
  atkScale: number;
}

const ENDLESS_REGULARS: readonly EndlessEnemyId[] = ['crow', 'slime', 'crab', 'raccoon'];
const ENDLESS_BOSSES: readonly EndlessEnemyId[] = [
  'baron_crow',
  'king_slime',
  'admiral_crab',
  'ronin_raccoon',
  'emperor_seagull',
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

  const entries: EndlessWaveEntry[] = [
    {
      enemyId: ENDLESS_REGULARS[(w - 1) % ENDLESS_REGULARS.length],
      count: 3 + Math.min(8, Math.floor(w * 0.7)),
      spacingSec: Math.max(0.85, Math.round((2.2 - w * 0.08) * 100) / 100),
      hpScale,
      atkScale,
    },
    {
      enemyId: ENDLESS_REGULARS[w % ENDLESS_REGULARS.length],
      count: 2 + Math.min(7, Math.floor((w + 1) * 0.55)),
      spacingSec: Math.max(0.95, Math.round((2.5 - w * 0.07) * 100) / 100),
      hpScale,
      atkScale,
    },
  ];

  if (w >= 2) {
    entries.push({
      enemyId: ENDLESS_REGULARS[(w + 1) % ENDLESS_REGULARS.length],
      count: 1 + Math.min(6, Math.floor(w * 0.45)),
      spacingSec: Math.max(1.1, Math.round((2.8 - w * 0.06) * 100) / 100),
      hpScale,
      atkScale,
    });
  }

  if (w >= 5) {
    entries.push({
      enemyId: ENDLESS_REGULARS[(w + 2) % ENDLESS_REGULARS.length],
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
