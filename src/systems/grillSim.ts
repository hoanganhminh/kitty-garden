export type GrillFishRarity = 'common' | 'uncommon' | 'rare' | 'legendary';

export type FlipGrade = 'perfect' | 'good' | 'charred';

export type GrillBentoKind = 'grilled' | 'soup' | 'sushi' | 'feast';

export interface ActiveBentoBuff {
  kind: GrillBentoKind;
  grade: FlipGrade;
  atkMult: number;
  hpMult: number;
  critBonus: number;
  coinMult: number;
  battlesLeft: number;
}

export interface GrillState {
  fishId: string;
  usingPractice: boolean;
  round: number;
  totalRounds: number;
  cursor: number;
  dir: 1 | -1;
  speed: number;
  targetCenter: number;
  goodHalf: number;
  perfectHalf: number;
  grades: FlipGrade[];
  finished: boolean;
  finalGrade: FlipGrade | null;
}

export interface GrillFlipResult {
  grade: FlipGrade;
  finished: boolean;
}

export interface GrillBentoResult {
  buff: ActiveBentoBuff;
  bonusCoins: number;
  xpBonus: number;
}

interface RarityDifficulty {
  readonly speed: number;
  readonly goodHalf: number;
  readonly perfectHalf: number;
  readonly baseCoins: number;
  readonly baseXp: number;
}

const RARITY_TUNING: Record<GrillFishRarity, RarityDifficulty> = {
  common: { speed: 0.92, goodHalf: 0.19, perfectHalf: 0.068, baseCoins: 12, baseXp: 16 },
  uncommon: { speed: 1.04, goodHalf: 0.175, perfectHalf: 0.062, baseCoins: 22, baseXp: 28 },
  rare: { speed: 1.16, goodHalf: 0.16, perfectHalf: 0.056, baseCoins: 38, baseXp: 46 },
  legendary: { speed: 1.28, goodHalf: 0.15, perfectHalf: 0.05, baseCoins: 64, baseXp: 76 },
};

const TOTAL_ROUNDS = 3;
const ROUND_SPEED_RAMP = 1.16;
const TARGET_MIN = 0.32;
const TARGET_MAX = 0.68;

function clampUnit(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (value >= 1) return 0.999999;
  return value;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Initializes a 3-round timing-rhythm fish grill session scaled gently by rarity.
 */
export function createGrillState(
  fishId: string,
  usingPractice: boolean,
  rarity: GrillFishRarity = 'common',
): GrillState {
  const tuning = RARITY_TUNING[rarity];
  const speed = usingPractice ? round3(tuning.speed * 0.92) : tuning.speed;
  const goodHalf = usingPractice ? round3(tuning.goodHalf + 0.015) : tuning.goodHalf;
  const perfectHalf = usingPractice ? round3(tuning.perfectHalf + 0.008) : tuning.perfectHalf;

  return {
    fishId,
    usingPractice,
    round: 1,
    totalRounds: TOTAL_ROUNDS,
    cursor: 0.14,
    dir: 1,
    speed,
    targetCenter: 0.5,
    goodHalf,
    perfectHalf,
    grades: [],
    finished: false,
    finalGrade: null,
  };
}

/**
 * Smoothly oscillates `state.cursor` inside `[0, 1]`, reflecting cleanly off both ends.
 */
export function stepGrillState(state: GrillState, dt: number): void {
  if (state.finished || !(dt > 0)) return;
  const safeDt = Math.min(dt, 0.25);

  let pos = state.cursor + state.dir * state.speed * safeDt;
  let dir: 1 | -1 = state.dir;
  let guard = 0;

  while ((pos < 0 || pos > 1) && guard < 8) {
    if (pos > 1) {
      pos = 2 - pos;
      dir = -1;
    } else if (pos < 0) {
      pos = -pos;
      dir = 1;
    }
    guard += 1;
  }

  state.cursor = Math.max(0, Math.min(1, pos));
  state.dir = dir;
}

function computeFinalGrade(grades: readonly FlipGrade[]): FlipGrade {
  let perfects = 0;
  let goods = 0;
  let charreds = 0;
  for (let i = 0; i < grades.length; i++) {
    const g = grades[i];
    if (g === 'perfect') perfects += 1;
    else if (g === 'good') goods += 1;
    else charreds += 1;
  }
  if (perfects >= 2 && charreds === 0) return 'perfect';
  if (perfects + goods >= 2) return 'good';
  return 'charred';
}

/**
 * Evaluates a flip at the current cursor position, advances round (shifting target in
 * `[0.32, 0.68]` and boosting speed by `1.16x`), and finalizes grade after round 3.
 */
export function triggerGrillFlip(
  state: GrillState,
  rng: () => number = Math.random,
): GrillFlipResult {
  if (state.finished) {
    const fallback = state.finalGrade ?? state.grades[state.grades.length - 1] ?? 'good';
    return { grade: fallback, finished: true };
  }

  const dist = Math.abs(state.cursor - state.targetCenter);
  let grade: FlipGrade;
  if (dist <= state.perfectHalf) {
    grade = 'perfect';
  } else if (dist <= state.goodHalf) {
    grade = 'good';
  } else {
    grade = 'charred';
  }

  state.grades.push(grade);

  if (state.grades.length >= state.totalRounds) {
    state.finished = true;
    state.finalGrade = computeFinalGrade(state.grades);
    return { grade, finished: true };
  }

  state.round = state.grades.length + 1;
  state.speed = round3(state.speed * ROUND_SPEED_RAMP);
  state.targetCenter = round3(TARGET_MIN + clampUnit(rng()) * (TARGET_MAX - TARGET_MIN));
  return { grade, finished: false };
}

function resolveBentoKind(rarity: GrillFishRarity, grade: FlipGrade): GrillBentoKind {
  if (rarity === 'legendary' || (rarity === 'rare' && grade === 'perfect')) {
    return 'feast';
  }
  if (rarity === 'rare') return 'sushi';
  if (rarity === 'uncommon') return 'soup';
  return 'grilled';
}

const BENTO_BUFF_TABLE: Record<
  GrillBentoKind,
  Record<FlipGrade, Omit<ActiveBentoBuff, 'kind' | 'grade'>>
> = {
  grilled: {
    perfect: { atkMult: 1.25, hpMult: 1.15, critBonus: 0.08, coinMult: 1.12, battlesLeft: 2 },
    good: { atkMult: 1.12, hpMult: 1.08, critBonus: 0.04, coinMult: 1.06, battlesLeft: 2 },
    charred: { atkMult: 1.05, hpMult: 1.02, critBonus: 0.02, coinMult: 1.02, battlesLeft: 1 },
  },
  soup: {
    perfect: { atkMult: 1.25, hpMult: 1.28, critBonus: 0.07, coinMult: 1.16, battlesLeft: 2 },
    good: { atkMult: 1.14, hpMult: 1.16, critBonus: 0.04, coinMult: 1.08, battlesLeft: 2 },
    charred: { atkMult: 1.05, hpMult: 1.05, critBonus: 0.02, coinMult: 1.02, battlesLeft: 1 },
  },
  sushi: {
    perfect: { atkMult: 1.28, hpMult: 1.2, critBonus: 0.14, coinMult: 1.22, battlesLeft: 3 },
    good: { atkMult: 1.16, hpMult: 1.12, critBonus: 0.1, coinMult: 1.12, battlesLeft: 2 },
    charred: { atkMult: 1.05, hpMult: 1.04, critBonus: 0.04, coinMult: 1.04, battlesLeft: 1 },
  },
  feast: {
    perfect: { atkMult: 1.3, hpMult: 1.3, critBonus: 0.15, coinMult: 1.3, battlesLeft: 3 },
    good: { atkMult: 1.18, hpMult: 1.18, critBonus: 0.1, coinMult: 1.18, battlesLeft: 2 },
    charred: { atkMult: 1.05, hpMult: 1.05, critBonus: 0.03, coinMult: 1.05, battlesLeft: 1 },
  },
};

/**
 * Converts a finished fish grill session into a tactical Battle Bento buff, bonus coins & XP.
 * Practice cooks grant a 1-battle buff and modest snack coins/XP without consuming real fish.
 */
export function buildBentoFromGrill(
  rarity: GrillFishRarity,
  grade: FlipGrade,
  usingPractice: boolean,
): GrillBentoResult {
  const kind = resolveBentoKind(rarity, grade);
  const template = BENTO_BUFF_TABLE[kind][grade];

  const buff: ActiveBentoBuff = {
    kind,
    grade,
    atkMult: template.atkMult,
    hpMult: template.hpMult,
    critBonus: template.critBonus,
    coinMult: template.coinMult,
    battlesLeft: usingPractice ? 1 : template.battlesLeft,
  };

  if (usingPractice) {
    const practiceCoins = grade === 'perfect' ? 8 : grade === 'good' ? 5 : 2;
    const practiceXp = grade === 'perfect' ? 10 : grade === 'good' ? 6 : 3;
    return { buff, bonusCoins: practiceCoins, xpBonus: practiceXp };
  }

  const tuning = RARITY_TUNING[rarity];
  const coinGradeMult = grade === 'perfect' ? 1.6 : grade === 'good' ? 1.0 : 0.35;
  const xpGradeMult = grade === 'perfect' ? 1.5 : grade === 'good' ? 1.0 : 0.45;

  return {
    buff,
    bonusCoins: Math.max(4, Math.round(tuning.baseCoins * coinGradeMult)),
    xpBonus: Math.max(4, Math.round(tuning.baseXp * xpGradeMult)),
  };
}
