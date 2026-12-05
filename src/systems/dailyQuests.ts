export type QuestMetric =
  | 'totalPets'
  | 'totalFishCaught'
  | 'totalFishFed'
  | 'totalBattlesWon'
  | 'totalGrassRustles'
  | 'totalGrassSecrets'
  | 'perfectBentosCooked';

export interface DailyQuestItem {
  id: string;
  metric: QuestMetric;
  title: string;
  titleVi: string;
  baseline: number;
  targetDelta: number;
  rewardCoins: number;
  claimed: boolean;
}

export interface DailyQuestBoard {
  dateKey: string;
  quests: DailyQuestItem[];
}

interface QuestTemplate {
  readonly id: string;
  readonly metric: QuestMetric;
  readonly title: string;
  readonly titleVi: string;
  readonly targetDelta: number;
  readonly rewardCoins: number;
}

export const DAILY_QUEST_POOL: readonly QuestTemplate[] = [
  {
    id: 'pet_cats',
    metric: 'totalPets',
    title: 'Pet cats 5 times',
    titleVi: 'Nựng mèo 5 lần',
    targetDelta: 5,
    rewardCoins: 35,
  },
  {
    id: 'catch_fish',
    metric: 'totalFishCaught',
    title: 'Catch 3 fish',
    titleVi: 'Câu được 3 con cá',
    targetDelta: 3,
    rewardCoins: 50,
  },
  {
    id: 'feed_cats',
    metric: 'totalFishFed',
    title: 'Feed a cat 2 times',
    titleVi: 'Đút cá cho mèo 2 lần',
    targetDelta: 2,
    rewardCoins: 40,
  },
  {
    id: 'win_castle',
    metric: 'totalBattlesWon',
    title: 'Win 1 Castle stage',
    titleVi: 'Thắng 1 màn Đường Thành',
    targetDelta: 1,
    rewardCoins: 60,
  },
  {
    id: 'rustle_grass',
    metric: 'totalGrassRustles',
    title: 'Rustle tall grass 15×',
    titleVi: 'Chạy qua cỏ cao 15 lần',
    targetDelta: 15,
    rewardCoins: 30,
  },
  {
    id: 'find_secret',
    metric: 'totalGrassSecrets',
    title: 'Find 1 grass secret',
    titleVi: 'Tìm 1 bí mật trong cỏ',
    targetDelta: 1,
    rewardCoins: 45,
  },
  {
    id: 'perfect_bento',
    metric: 'perfectBentosCooked',
    title: 'Cook 1 Perfect Bento',
    titleVi: 'Nướng 1 Cơm Hộp Hoàn Hảo',
    targetDelta: 1,
    rewardCoins: 65,
  },
];

const QUESTS_PER_DAY = 3;

/**
 * Returns a local calendar date key formatted as `YYYY-MM-DD`.
 */
export function getTodayKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function hashDateKey(dateKey: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically picks 3 distinct daily quests seeded from `dateKey`
 * and snapshots the player's current stat baseline for each metric.
 */
export function createDailyQuestBoard(
  dateKey: string,
  stats: Record<QuestMetric, number>,
): DailyQuestBoard {
  const rng = mulberry32(hashDateKey(dateKey));
  const pool = [...DAILY_QUEST_POOL];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const chosen = pool.slice(0, QUESTS_PER_DAY);
  const quests: DailyQuestItem[] = chosen.map((tpl) => {
    const rawBase = stats[tpl.metric] ?? 0;
    const baseline = Number.isFinite(rawBase) ? Math.max(0, Math.floor(rawBase)) : 0;
    return {
      id: tpl.id,
      metric: tpl.metric,
      title: tpl.title,
      titleVi: tpl.titleVi,
      baseline,
      targetDelta: tpl.targetDelta,
      rewardCoins: tpl.rewardCoins,
      claimed: false,
    };
  });

  return { dateKey, quests };
}

/**
 * Computes clamped completion progress for a single daily quest against current stats.
 */
export function getQuestProgress(
  q: DailyQuestItem,
  stats: Record<QuestMetric, number>,
): { current: number; goal: number; done: boolean } {
  const goal = Math.max(1, q.targetDelta);
  const raw = (stats[q.metric] ?? 0) - q.baseline;
  const current = Math.max(0, Math.min(goal, Number.isFinite(raw) ? raw : 0));
  return { current, goal, done: current >= goal };
}

/**
 * Marks `questId` claimed and returns its `rewardCoins` when complete and unclaimed; otherwise `0`.
 */
export function claimQuestReward(
  board: DailyQuestBoard,
  questId: string,
  stats: Record<QuestMetric, number>,
): number {
  const q = board.quests.find((item) => item.id === questId);
  if (!q || q.claimed) return 0;
  if (!getQuestProgress(q, stats).done) return 0;
  q.claimed = true;
  return q.rewardCoins;
}

/**
 * Counts how many quests on `board` are completed and ready to claim.
 */
export function countClaimableQuests(
  board: DailyQuestBoard,
  stats: Record<QuestMetric, number>,
): number {
  let count = 0;
  for (let i = 0; i < board.quests.length; i++) {
    const q = board.quests[i];
    if (!q.claimed && getQuestProgress(q, stats).done) count += 1;
  }
  return count;
}
