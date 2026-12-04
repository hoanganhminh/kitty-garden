import { FISH_CATALOG, type FishDef, type FishRarity, type FishingSpotId } from '../data/fish.ts';

const RARITY_WEIGHTS: Record<FishRarity, number> = {
  common: 58,
  uncommon: 28,
  rare: 11,
  legendary: 3,
};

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

export function createReelState(pullStrength: number): ReelState {
  return {
    progress: 0.28,
    barPos: 0.5,
    barVel: 0,
    barHeight: Math.max(0.22, 0.36 - pullStrength * 0.1),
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
    state.progress = Math.min(1, state.progress + safeDt * (0.36 - pullStrength * 0.07));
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
