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
