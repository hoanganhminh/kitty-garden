import { FISH_CATALOG, type FishDef, type FishRarity, type FishingSpotId } from '../data/fish.ts';

export type SizeCrown = 'S' | 'M' | 'L' | 'KING';

export type BonusBaitId = 'worm' | 'shrimp' | 'royal';

export interface TreasureLoot {
  coins: number;
  bonusBaitId: BonusBaitId;
  bonusBaitQty: number;
  title: string;
  titleVi: string;
}

const RARITY_WEIGHTS: Record<FishRarity, number> = {
  common: 58,
  uncommon: 28,
  rare: 11,
  legendary: 3,
};

const TREASURE_TITLES: Record<BonusBaitId, readonly { title: string; titleVi: string }[]> = {
  worm: [
    { title: 'Mossy Tackle Crate', titleVi: 'Hòm Đồ Câu Phủ Rêu' },
    { title: 'Driftwood Relic Box', titleVi: 'Hộp Gỗ Trôi Cổ Xưa' },
  ],
  shrimp: [
    { title: 'Barnacle Brass Box', titleVi: 'Hộp Đồng Phủ Hàu Biển' },
    { title: 'Coral Tide Strongbox', titleVi: 'Tráp San Hô Thủy Triều' },
  ],
  royal: [
    { title: 'Gilded Sardine Coffer', titleVi: 'Rương Cá Mòi Mạ Vàng' },
    { title: "Captain Whisker's Chest", titleVi: 'Rương Thuyền Trưởng Ria' },
  ],
};

function clampUnit(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (value >= 1) return 0.999999;
  return value;
}

export function pickFishForSpot(
  spot: FishingSpotId,
  luckBonus = 0,
  rng: () => number = Math.random,
): FishDef {
  const candidates = FISH_CATALOG.filter((f) => f.spots.includes(spot));
  const pool = candidates.length > 0 ? candidates : FISH_CATALOG;

  const weights = pool.map((f) => {
    const base = RARITY_WEIGHTS[f.rarity];
    if (f.rarity === 'legendary') return base * (1 + luckBonus * 2.5);
    if (f.rarity === 'rare') return base * (1 + luckBonus * 1.6);
    if (f.rarity === 'uncommon') return base * (1 + luckBonus * 0.6);
    return base;
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export function rollFishWeight(fish: FishDef, isPerfect: boolean, rng: () => number = Math.random): number {
  const t = Math.min(1, rng() * (isPerfect ? 0.65 : 0.9) + (isPerfect ? 0.35 : 0));
  const raw = fish.minWeight + (fish.maxWeight - fish.minWeight) * t;
  return Math.round(raw * 100) / 100;
}

/**
 * Computes the catch size crown badge from a fish's normalized weight range.
 * >= 0.90 -> KING, >= 0.65 -> L, >= 0.30 -> M, else S.
 */
export function computeSizeCrown(fish: FishDef, weight: number): SizeCrown {
  if (!Number.isFinite(weight)) return 'S';
  const span = Math.max(0.001, fish.maxWeight - fish.minWeight);
  const ratio = (weight - fish.minWeight) / span;
  if (ratio >= 0.9) return 'KING';
  if (ratio >= 0.65) return 'L';
  if (ratio >= 0.3) return 'M';
  return 'S';
}

/**
 * Rolls whether a caught fish is a sparkling shiny variant (6% base, max 45%).
 */
export function rollShinyVariant(
  luckBonus = 0,
  baitShinyBonus = 0,
  rng: () => number = Math.random,
): boolean {
  const safeLuck = Number.isFinite(luckBonus) ? Math.max(0, luckBonus) : 0;
  const safeBait = Number.isFinite(baitShinyBonus) ? Math.max(0, baitShinyBonus) : 0;
  const chance = Math.min(0.45, 0.06 + safeLuck * 0.15 + safeBait);
  return rng() < chance;
}

/**
 * Computes coin sell value and XP value including shiny & size-crown multipliers.
 * Shiny grants 2.2x coins & 1.6x XP; KING adds 1.35x, L adds 1.12x.
 */
export function computeCatchValues(
  fish: FishDef,
  isShiny: boolean,
  crown: SizeCrown,
): { sellValue: number; xpValue: number } {
  const crownMult = crown === 'KING' ? 1.35 : crown === 'L' ? 1.12 : 1;
  const coinMult = (isShiny ? 2.2 : 1) * crownMult;
  const xpMult = (isShiny ? 1.6 : 1) * crownMult;
  return {
    sellValue: Math.max(1, Math.round(fish.sellValue * coinMult)),
    xpValue: Math.max(1, Math.round(fish.xpValue * xpMult)),
  };
}

/**
 * Rolls whether a fishing cast hooks a sunken treasure chest (11% base, max 38%).
 */
export function rollTreasureHook(
  baitChestBonus = 0,
  rng: () => number = Math.random,
): boolean {
  const safeBonus = Number.isFinite(baitChestBonus) ? Math.max(0, baitChestBonus) : 0;
  const chance = Math.min(0.38, 0.11 + safeBonus);
  return rng() < chance;
}

/**
 * Opens a sunken treasure chest scaled by `spotTier`, awarding coins + 2-3 bonus bait.
 */
export function openSunkenTreasure(
  spotTier: number,
  rng: () => number = Math.random,
): TreasureLoot {
  const tier = Number.isFinite(spotTier) ? Math.max(0, Math.floor(spotTier)) : 0;
  const coins = 32 + tier * 16 + Math.floor(clampUnit(rng()) * 32);

  const baitScore = clampUnit(rng()) + tier * 0.14;
  let bonusBaitId: BonusBaitId;
  if (baitScore >= 0.78) {
    bonusBaitId = 'royal';
  } else if (baitScore >= 0.38) {
    bonusBaitId = 'shrimp';
  } else {
    bonusBaitId = 'worm';
  }

  const bonusBaitQty = 2 + (clampUnit(rng()) >= 0.5 ? 1 : 0);
  const titlePool = TREASURE_TITLES[bonusBaitId];
  const picked = titlePool[Math.floor(clampUnit(rng()) * titlePool.length)];

  return {
    coins,
    bonusBaitId,
    bonusBaitQty,
    title: picked.title,
    titleVi: picked.titleVi,
  };
}

export interface ReelState {
  progress: number; // 0..1 (1 = caught!)
  barPos: number; // 0..1 player sweet-spot center
  barVel: number;
  barHeight: number; // normalized width of player catch zone
  fishPos: number; // 0..1 target fish marker
  fishTarget: number;
  fishTimer: number;
  timeOutside: number;
  perfectSoFar: boolean;
  status: 'active' | 'caught' | 'escaped';
}

export function createReelState(pullStrength: number, barBonus = 0): ReelState {
  const safeBonus = Number.isFinite(barBonus) ? barBonus : 0;
  return {
    progress: 0.28,
    barPos: 0.5,
    barVel: 0,
    barHeight: Math.max(0.22, Math.min(0.56, 0.36 - pullStrength * 0.1 + safeBonus)),
    fishPos: 0.5,
    fishTarget: 0.5,
    fishTimer: 0.55,
    timeOutside: 0,
    perfectSoFar: true,
    status: 'active',
  };
}

/**
 * Cozy Stardew-inspired vertical/horizontal tension reel step.
 * Holding reel pushes `barPos` upward toward 1; releasing lets gravity bring it toward 0.
 */
export function stepReelMiniGame(
  state: ReelState,
  holdingReel: boolean,
  pullStrength: number,
  dt: number,
  rng: () => number = Math.random,
  reelSpeedMult = 1,
): void {
  if (state.status !== 'active') return;
  const safeDt = Math.min(Math.max(dt, 0), 0.05);

  // Move fish smoothly toward periodically picked target
  state.fishTimer -= safeDt;
  if (state.fishTimer <= 0) {
    state.fishTimer = Math.max(0.45, 1.35 - pullStrength * 0.55) + rng() * 0.45;
    const delta = (rng() - 0.5) * (0.45 + pullStrength * 0.42);
    state.fishTarget = Math.max(0.1, Math.min(0.9, state.fishPos + delta));
  }
  const fishSpeed = 0.55 + pullStrength * 0.72;
  const diff = state.fishTarget - state.fishPos;
  state.fishPos += Math.sign(diff) * Math.min(Math.abs(diff), fishSpeed * safeDt);

  // Player zone physics (responsive, bouncy at bottom/top)
  const accel = holdingReel ? 2.85 : -2.35;
  state.barVel += accel * safeDt;
  state.barVel *= Math.max(0, 1 - 2.6 * safeDt);
  state.barPos += state.barVel * safeDt;

  const half = state.barHeight * 0.5;
  if (state.barPos < half) {
    state.barPos = half;
    state.barVel = Math.abs(state.barVel) * 0.28;
  } else if (state.barPos > 1 - half) {
    state.barPos = 1 - half;
    state.barVel = -Math.abs(state.barVel) * 0.2;
  }

  const inside = Math.abs(state.fishPos - state.barPos) <= half + 0.03;
  if (inside) {
    const safeSpeedMult = Number.isFinite(reelSpeedMult) ? Math.max(0, reelSpeedMult) : 1;
    const baseGain = Math.max(0.05, 0.36 - pullStrength * 0.07);
    state.progress = Math.min(1, state.progress + safeDt * baseGain * safeSpeedMult);
  } else {
    state.timeOutside += safeDt;
    if (state.timeOutside > 0.7) state.perfectSoFar = false;
    state.progress = Math.max(0, state.progress - safeDt * (0.17 + pullStrength * 0.06));
  }

  if (state.progress >= 1) {
    state.status = 'caught';
  } else if (state.progress <= 0) {
    state.status = 'escaped';
  }
}
