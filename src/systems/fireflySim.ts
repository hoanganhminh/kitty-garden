export type FireflyTargetKind = 'firefly' | 'leaf' | 'moon_moth' | 'burr';

export type FireflyRank = 'S' | 'A' | 'B' | 'C';

export interface FireflyTarget {
  id: number;
  kind: FireflyTargetKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  points: number;
  coins: number;
  life: number;
  maxLife: number;
}

export interface FireflyGameState {
  score: number;
  coinsEarned: number;
  combo: number;
  maxCombo: number;
  timeLeft: number;
  duration: number;
  spawnTimer: number;
  nextId: number;
  targets: FireflyTarget[];
  caughtCount: number;
  finished: boolean;
}

export interface FireflyCatchResult {
  hit: FireflyTarget | null;
  pointsDelta: number;
  coinsDelta: number;
  isHazard: boolean;
}

export interface FireflySummary {
  finalCoins: number;
  isNewBest: boolean;
  rank: FireflyRank;
}

export const FIREFLY_MIN_X = 36;
export const FIREFLY_MAX_X = 444;
export const FIREFLY_MIN_Y = 48;
export const FIREFLY_MAX_Y = 212;
export const FIREFLY_MAX_TARGETS = 11;
export const FIREFLY_BURR_PENALTY_SEC = 2;

const MAX_ACTIVE_BURRS = 3;
const TWO_PI = Math.PI * 2;

const RANK_BONUS_COINS: Record<FireflyRank, number> = {
  S: 28,
  A: 16,
  B: 8,
  C: 2,
};

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value >= 1) return 0.999999;
  return value;
}

function clampRange(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function spawnTarget(state: FireflyGameState, rng: () => number): FireflyTarget {
  const id = state.nextId;
  state.nextId += 1;

  let activeBurrs = 0;
  for (let i = 0; i < state.targets.length; i++) {
    if (state.targets[i].kind === 'burr') activeBurrs += 1;
  }

  const roll = clampUnit(rng());
  let kind: FireflyTargetKind;
  if (roll < 0.52) {
    kind = 'firefly';
  } else if (roll < 0.75) {
    kind = 'leaf';
  } else if (roll < 0.86) {
    kind = 'moon_moth';
  } else {
    kind = activeBurrs >= MAX_ACTIVE_BURRS ? 'firefly' : 'burr';
  }

  const x = FIREFLY_MIN_X + clampUnit(rng()) * (FIREFLY_MAX_X - FIREFLY_MIN_X);
  const y = FIREFLY_MIN_Y + clampUnit(rng()) * (FIREFLY_MAX_Y - FIREFLY_MIN_Y);
  const signX = rng() < 0.5 ? -1 : 1;
  const signY = rng() < 0.5 ? -1 : 1;
  const phase = clampUnit(rng()) * TWO_PI;

  switch (kind) {
    case 'firefly': {
      const maxLife = 5.2 + clampUnit(rng()) * 1.8;
      return {
        id,
        kind,
        x,
        y,
        vx: signX * (14 + clampUnit(rng()) * 14),
        vy: signY * (8 + clampUnit(rng()) * 8),
        radius: 11,
        phase,
        points: 1,
        coins: 2,
        life: maxLife,
        maxLife,
      };
    }

    case 'leaf': {
      const maxLife = 4.8 + clampUnit(rng()) * 1.6;
      return {
        id,
        kind,
        x,
        y: FIREFLY_MIN_Y + clampUnit(rng()) * ((FIREFLY_MAX_Y - FIREFLY_MIN_Y) * 0.55),
        vx: signX * (18 + clampUnit(rng()) * 16),
        vy: 14 + clampUnit(rng()) * 10,
        radius: 11,
        phase,
        points: 2,
        coins: 4,
        life: maxLife,
        maxLife,
      };
    }

    case 'moon_moth': {
      const maxLife = 3.8 + clampUnit(rng()) * 1.2;
      return {
        id,
        kind,
        x,
        y,
        vx: signX * (28 + clampUnit(rng()) * 16),
        vy: signY * (14 + clampUnit(rng()) * 12),
        radius: 10,
        phase,
        points: 4,
        coins: 9,
        life: maxLife,
        maxLife,
      };
    }

    case 'burr': {
      const maxLife = 4.6 + clampUnit(rng()) * 1.8;
      return {
        id,
        kind,
        x,
        y,
        vx: signX * (11 + clampUnit(rng()) * 10),
        vy: signY * (8 + clampUnit(rng()) * 8),
        radius: 10,
        phase,
        points: 0,
        coins: 0,
        life: maxLife,
        maxLife,
      };
    }
  }
}

function getSpawnInterval(state: FireflyGameState): number {
  const progress = state.duration > 0 ? clampRange(1 - state.timeLeft / state.duration, 0, 1) : 1;
  // Slightly livelier pacing toward the final seconds of the 30s twilight clearing
  return 0.56 - progress * 0.2;
}

export function createFireflyGame(durationSec = 30): FireflyGameState {
  const duration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 30;
  return {
    score: 0,
    coinsEarned: 0,
    combo: 0,
    maxCombo: 0,
    timeLeft: duration,
    duration,
    spawnTimer: 0.05,
    nextId: 1,
    targets: [],
    caughtCount: 0,
    finished: false,
  };
}

export function stepFireflyGame(
  state: FireflyGameState,
  dt: number,
  rng: () => number = Math.random,
): void {
  if (state.finished || !(dt > 0)) return;

  state.timeLeft = Math.max(0, state.timeLeft - dt);
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    state.finished = true;
    return;
  }

  const moveDt = Math.min(dt, 0.1);

  for (let i = state.targets.length - 1; i >= 0; i--) {
    const t = state.targets[i];
    t.life -= dt;
    if (t.life <= 0) {
      state.targets.splice(i, 1);
      continue;
    }

    let freq = 3.2;
    let swayX = 12;
    let swayY = 16;
    if (t.kind === 'leaf') {
      freq = 2.9;
      swayX = 22;
      swayY = 8;
    } else if (t.kind === 'moon_moth') {
      freq = 5.4;
      swayX = 18;
      swayY = 24;
    } else if (t.kind === 'burr') {
      freq = 1.9;
      swayX = 6;
      swayY = 6;
    }

    t.phase = (t.phase + moveDt * freq) % TWO_PI;
    t.x += (t.vx + Math.cos(t.phase * 0.75) * swayX) * moveDt;
    t.y += (t.vy + Math.sin(t.phase) * swayY) * moveDt;

    if (t.x < FIREFLY_MIN_X) {
      t.x = FIREFLY_MIN_X;
      t.vx = Math.abs(t.vx);
    } else if (t.x > FIREFLY_MAX_X) {
      t.x = FIREFLY_MAX_X;
      t.vx = -Math.abs(t.vx);
    }

    if (t.y < FIREFLY_MIN_Y) {
      t.y = FIREFLY_MIN_Y;
      t.vy = Math.abs(t.vy);
    } else if (t.y > FIREFLY_MAX_Y) {
      t.y = FIREFLY_MAX_Y;
      t.vy = -Math.abs(t.vy);
    }
  }

  state.spawnTimer -= dt;
  const interval = getSpawnInterval(state);
  let spawnedThisStep = 0;
  while (state.spawnTimer <= 0 && state.targets.length < FIREFLY_MAX_TARGETS && spawnedThisStep < 4) {
    state.targets.push(spawnTarget(state, rng));
    state.spawnTimer += interval * (0.8 + clampUnit(rng()) * 0.4);
    spawnedThisStep += 1;
  }
  if (state.targets.length >= FIREFLY_MAX_TARGETS && state.spawnTimer < 0) {
    state.spawnTimer = interval * 0.5;
  }
}

/**
 * Attempts to catch a target within `target.radius + netRadius` of `(x, y)`.
 * Prefers the nearest rewarding target over an overlapping hazard burr for fair feel.
 */
export function catchFireflyAt(
  state: FireflyGameState,
  x: number,
  y: number,
  netRadius = 20,
): FireflyCatchResult {
  if (state.finished || !(netRadius >= 0) || state.targets.length === 0) {
    return { hit: null, pointsDelta: 0, coinsDelta: 0, isHazard: false };
  }

  let bestSafeIdx = -1;
  let bestSafeDistSq = Number.POSITIVE_INFINITY;
  let bestHazardIdx = -1;
  let bestHazardDistSq = Number.POSITIVE_INFINITY;

  for (let i = 0; i < state.targets.length; i++) {
    const t = state.targets[i];
    const reach = t.radius + netRadius;
    const dx = t.x - x;
    const dy = t.y - y;
    const dSq = dx * dx + dy * dy;
    if (dSq > reach * reach) continue;

    if (t.kind === 'burr') {
      if (dSq < bestHazardDistSq) {
        bestHazardDistSq = dSq;
        bestHazardIdx = i;
      }
    } else if (dSq < bestSafeDistSq) {
      bestSafeDistSq = dSq;
      bestSafeIdx = i;
    }
  }

  const chosenIdx = bestSafeIdx >= 0 ? bestSafeIdx : bestHazardIdx;
  if (chosenIdx < 0) {
    return { hit: null, pointsDelta: 0, coinsDelta: 0, isHazard: false };
  }

  const hit = state.targets.splice(chosenIdx, 1)[0];
  if (hit.kind === 'burr') {
    state.combo = 0;
    state.timeLeft = Math.max(0, state.timeLeft - FIREFLY_BURR_PENALTY_SEC);
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.finished = true;
    }
    return { hit, pointsDelta: 0, coinsDelta: 0, isHazard: true };
  }

  state.combo += 1;
  if (state.combo > state.maxCombo) {
    state.maxCombo = state.combo;
  }
  state.caughtCount += 1;

  const comboBonus = Math.floor(state.combo / 4);
  const pointsDelta = hit.points + comboBonus;
  const coinsDelta = hit.coins;

  state.score += pointsDelta;
  state.coinsEarned += coinsDelta;

  return { hit, pointsDelta, coinsDelta, isHazard: false };
}

export function computeFireflySummary(
  state: FireflyGameState,
  prevBest: number,
): FireflySummary {
  let rank: FireflyRank;
  if (state.score >= 28) {
    rank = 'S';
  } else if (state.score >= 18) {
    rank = 'A';
  } else if (state.score >= 10) {
    rank = 'B';
  } else {
    rank = 'C';
  }

  const safePrevBest = Number.isFinite(prevBest) ? prevBest : 0;
  return {
    finalCoins: state.coinsEarned + RANK_BONUS_COINS[rank],
    isNewBest: state.score > safePrevBest,
    rank,
  };
}
