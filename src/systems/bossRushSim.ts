export type BossRushTier = 'classic' | 'full';

export interface BossRushEntry {
  index: number; // 0..9
  chapter: number; // 1..10
  bossId: string; // exact enemy IDs from stages.ts
  escortId: string; // thematic regular mob ID
  hpScale: number; // gentle gauntlet balance curve
  atkScale: number;
}

export const BOSS_RUSH_ORDER: readonly BossRushEntry[] = [
  { index: 0, chapter: 1, bossId: 'baron_crow', escortId: 'crow', hpScale: 0.75, atkScale: 0.8 },
  { index: 1, chapter: 2, bossId: 'king_slime', escortId: 'slime', hpScale: 0.78, atkScale: 0.82 },
  { index: 2, chapter: 3, bossId: 'admiral_crab', escortId: 'crab', hpScale: 0.8, atkScale: 0.84 },
  { index: 3, chapter: 4, bossId: 'ronin_raccoon', escortId: 'raccoon', hpScale: 0.83, atkScale: 0.86 },
  { index: 4, chapter: 5, bossId: 'emperor_seagull', escortId: 'crow', hpScale: 0.85, atkScale: 0.88 },
  { index: 5, chapter: 6, bossId: 'magma_tortoise', escortId: 'ember_beetle', hpScale: 0.88, atkScale: 0.9 },
  { index: 6, chapter: 7, bossId: 'yeti_penguin', escortId: 'frost_puffin', hpScale: 0.9, atkScale: 0.92 },
  { index: 7, chapter: 8, bossId: 'astral_owl', escortId: 'astral_moth', hpScale: 0.93, atkScale: 0.94 },
  { index: 8, chapter: 9, bossId: 'kraken_chef', escortId: 'reef_lancer', hpScale: 0.96, atkScale: 0.97 },
  { index: 9, chapter: 10, bossId: 'celestial_dragon', escortId: 'cloud_griffin', hpScale: 1.0, atkScale: 1.0 },
];

export interface BossRushState {
  tier: 'classic' | 'full'; // classic=5 bosses (Ch.1-5), full=10 bosses (Ch.1-10)
  totalBosses: number;
  currentIndex: number; // 0-based active boss
  clearedCount: number;
  elapsedSec: number;
  splitsSec: number[];
  finished: boolean;
}

export const SNACK_WAGON_HEAL_PCT = 0.30;
export const SNACK_HERO_HEAL_PCT = 0.40;
export const SNACK_ENERGY_BONUS = 60;

export function createBossRushState(tier: 'classic' | 'full' = 'full'): BossRushState {
  const normalizedTier: 'classic' | 'full' = tier === 'classic' ? 'classic' : 'full';
  const totalBosses = normalizedTier === 'classic' ? 5 : BOSS_RUSH_ORDER.length;
  return {
    tier: normalizedTier,
    totalBosses,
    currentIndex: 0,
    clearedCount: 0,
    elapsedSec: 0,
    splitsSec: [],
    finished: false,
  };
}

export function getCurrentRushEntry(state: BossRushState): BossRushEntry | null {
  if (state.finished) return null;
  if (state.currentIndex < 0 || state.currentIndex >= state.totalBosses) return null;
  if (state.currentIndex >= BOSS_RUSH_ORDER.length) return null;
  return BOSS_RUSH_ORDER[state.currentIndex];
}

export function advanceBossRush(state: BossRushState): { completed: boolean; snackHeal: boolean } {
  if (state.finished || state.clearedCount >= state.totalBosses) {
    state.finished = true;
    return { completed: true, snackHeal: false };
  }

  const split = Number.isFinite(state.elapsedSec)
    ? Math.max(0, Math.round(state.elapsedSec * 100) / 100)
    : 0;
  state.splitsSec.push(split);
  state.clearedCount += 1;
  state.currentIndex += 1;

  const completed = state.clearedCount >= state.totalBosses || state.currentIndex >= state.totalBosses;
  if (completed) {
    state.finished = true;
    return { completed: true, snackHeal: false };
  }

  return { completed: false, snackHeal: true };
}

export function formatRushTime(sec: number): string {
  const total = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  const mins = Math.floor(total / 60);
  const remSec = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
}

export function computeBossRushRewards(
  clearedCount: number,
  completed: boolean,
  tier: 'classic' | 'full',
): { coins: number; xp: number } {
  const maxBosses = tier === 'classic' ? 5 : BOSS_RUSH_ORDER.length;
  const safeCleared = Number.isFinite(clearedCount)
    ? Math.max(0, Math.min(maxBosses, Math.floor(clearedCount)))
    : 0;

  if (safeCleared <= 0) {
    return { coins: 0, xp: 0 };
  }

  const isFull = tier === 'full';
  const baseCoins = isFull ? 80 : 65;
  const stepCoins = isFull ? 24 : 18;
  const baseXp = isFull ? 24 : 18;
  const stepXp = isFull ? 8 : 6;

  const ramp = (safeCleared * (safeCleared - 1)) / 2;
  const completionCoins = completed ? (isFull ? 850 : 280) : 0;
  const completionXp = completed ? (isFull ? 320 : 120) : 0;

  return {
    coins: Math.round(safeCleared * baseCoins + ramp * stepCoins + completionCoins),
    xp: Math.round(safeCleared * baseXp + ramp * stepXp + completionXp),
  };
}
