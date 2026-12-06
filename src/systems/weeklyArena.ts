export type ArenaModifierId =
  | 'tiny_swarm'
  | 'double_boss'
  | 'no_cannon'
  | 'bento_overdrive'
  | 'gale_knockback'
  | 'glass_whiskers';

export type ArenaMedal = 'none' | 'bronze' | 'silver' | 'gold' | 'crown';

export interface ArenaModifierDef {
  id: ArenaModifierId;
  name: string;
  nameVi: string;
  desc: string;
  descVi: string;
  scoreMult: number;
  accentHex: number;
  deployCostMult?: number;
  enemyHpMult?: number;
  enemyAtkMult?: number;
  heroAtkMult?: number;
  disableCannon?: boolean;
  doubleBoss?: boolean;
}

export interface WeeklyChallengeSpec {
  weekKey: string; // e.g. "2026-W49"
  chapter: number; // 1..10
  title: string;
  titleVi: string;
  modifiers: ArenaModifierDef[];
  totalScoreMult: number;
  thresholds: { bronze: number; silver: number; gold: number; crown: number };
}

export interface WeeklyArenaSaveState {
  bestByWeek: Record<string, { score: number; medal: ArenaMedal; claimed: boolean }>;
  totalMedals: number;
  crownCount: number;
  runsCompleted: number;
}

export const ARENA_MODIFIERS: readonly ArenaModifierDef[] = [
  {
    id: 'tiny_swarm',
    name: 'Tiny-Cost Swarm',
    nameVi: 'Bão Mèo Siêu Rẻ',
    desc: 'Cat deploy cost -35%, enemies +20% HP.',
    descVi: 'Phí gọi mèo -35%, máu quái +20%.',
    scoreMult: 1.15,
    accentHex: 0x5be39d,
    deployCostMult: 0.65,
    enemyHpMult: 1.2,
  },
  {
    id: 'double_boss',
    name: 'Double Boss Tag',
    nameVi: 'Song Trùm Liên Thủ',
    desc: 'Boss arrives with +45% tough armor!',
    descVi: 'Trùm ra trận với +45% giáp siêu cứng!',
    scoreMult: 1.35,
    accentHex: 0xff6b6b,
    enemyHpMult: 1.45,
    doubleBoss: true,
  },
  {
    id: 'no_cannon',
    name: 'No Cannon Purist',
    nameVi: 'Thuần Kiếm Cấm Pháo',
    desc: 'Sardine Cannon disabled; +30% score.',
    descVi: 'Khóa Pháo Cá Mòi; thưởng +30% điểm.',
    scoreMult: 1.3,
    accentHex: 0xc585ff,
    disableCannon: true,
  },
  {
    id: 'bento_overdrive',
    name: 'Bento Overdrive',
    nameVi: 'Cơm Hộp Siêu Cấp',
    desc: 'Hero & squad ATK +40%, enemy ATK +30%.',
    descVi: 'Công đội mèo +40%, công quái +30%.',
    scoreMult: 1.2,
    accentHex: 0xffb84d,
    heroAtkMult: 1.4,
    enemyAtkMult: 1.3,
  },
  {
    id: 'gale_knockback',
    name: 'Gale Knockback',
    nameVi: 'Gió Lốc Đẩy Lùi',
    desc: 'Brisk gusts test frontline stamina (+25% HP).',
    descVi: 'Gió lớn thử thách tiền tuyến (+25% máu quái).',
    scoreMult: 1.2,
    accentHex: 0x7ce6ff,
    enemyHpMult: 1.25,
  },
  {
    id: 'glass_whiskers',
    name: 'Glass Whiskers',
    nameVi: 'Ria Pha Lê Hiểm',
    desc: 'High stakes: +55% ATK, enemies hit +55%!',
    descVi: 'Kịch tính: Công +55%, quái đánh +55%!',
    scoreMult: 1.4,
    accentHex: 0xffe266,
    heroAtkMult: 1.55,
    enemyAtkMult: 1.55,
  },
];

export const MEDAL_REWARDS: Record<Exclude<ArenaMedal, 'none'>, number> = {
  bronze: 80,
  silver: 140,
  gold: 240,
  crown: 400,
};

const MEDAL_RANK: Record<ArenaMedal, number> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
  crown: 4,
};

const VALID_MEDALS = new Set<string>(['none', 'bronze', 'silver', 'gold', 'crown']);

function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Computes canonical ISO-8601 week key (`YYYY-Www`) in UTC.
 */
export function getIsoWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

const CUP_TITLES: readonly { en: string; vi: string }[] = [
  { en: 'Sunset Sardine Cup', vi: 'Cúp Cá Mòi Hoàng Hôn' },
  { en: 'Whisker Vanguard Trial', vi: 'Thử Thách Tiên Phong' },
  { en: 'Golden Belltower Blitz', vi: 'Tốc Chiến Tháp Chuông' },
  { en: 'Velvet Paw Gauntlet', vi: 'Đấu Trường Móng Nhung' },
  { en: 'Starlight Crown Open', vi: 'Giải Vương Miện Sao' },
  { en: 'Moonlit Koi Classic', vi: 'Cúp Cá Koi Ánh Trăng' },
];

export function getWeeklyChallenge(weekKey: string = getIsoWeekKey()): WeeklyChallengeSpec {
  const seed = hashStr(weekKey);
  const chapter = (seed % 10) + 1;
  const titlePair = CUP_TITLES[(seed >>> 4) % CUP_TITLES.length];
  const modCount = (seed & 1) === 0 ? 2 : 3;

  const pool = [...ARENA_MODIFIERS];
  const chosen: ArenaModifierDef[] = [];
  let cursor = seed;
  for (let i = 0; i < modCount && pool.length > 0; i++) {
    cursor = (Math.imul(cursor, 1664525) + 1013904223) >>> 0;
    const idx = cursor % pool.length;
    chosen.push(pool.splice(idx, 1)[0]);
  }
  const totalScoreMult =
    Math.round(chosen.reduce((acc, m) => acc * m.scoreMult, 1) * 100) / 100;

  return {
    weekKey,
    chapter,
    title: titlePair.en,
    titleVi: titlePair.vi,
    modifiers: chosen,
    totalScoreMult,
    thresholds: { bronze: 250, silver: 450, gold: 700, crown: 980 },
  };
}

export interface CombinedArenaModifiers {
  deployCostMult: number;
  enemyHpMult: number;
  enemyAtkMult: number;
  heroAtkMult: number;
  disableCannon: boolean;
  doubleBoss: boolean;
}

export const DEFAULT_ARENA_MODIFIERS: Readonly<CombinedArenaModifiers> = {
  deployCostMult: 1,
  enemyHpMult: 1,
  enemyAtkMult: 1,
  heroAtkMult: 1,
  disableCannon: false,
  doubleBoss: false,
};

/**
 * Combines active Weekly Arena modifiers into concrete gameplay multipliers consumed by BattleScene.
 */
export function aggregateArenaModifiers(spec: WeeklyChallengeSpec | null): CombinedArenaModifiers {
  if (!spec || !Array.isArray(spec.modifiers) || spec.modifiers.length === 0) {
    return { ...DEFAULT_ARENA_MODIFIERS };
  }
  const out: CombinedArenaModifiers = { ...DEFAULT_ARENA_MODIFIERS };
  for (const mod of spec.modifiers) {
    if (typeof mod.deployCostMult === 'number' && Number.isFinite(mod.deployCostMult)) {
      out.deployCostMult *= mod.deployCostMult;
    }
    if (typeof mod.enemyHpMult === 'number' && Number.isFinite(mod.enemyHpMult)) {
      out.enemyHpMult *= mod.enemyHpMult;
    }
    if (typeof mod.enemyAtkMult === 'number' && Number.isFinite(mod.enemyAtkMult)) {
      out.enemyAtkMult *= mod.enemyAtkMult;
    }
    if (typeof mod.heroAtkMult === 'number' && Number.isFinite(mod.heroAtkMult)) {
      out.heroAtkMult *= mod.heroAtkMult;
    }
    if (mod.disableCannon) out.disableCannon = true;
    if (mod.doubleBoss) out.doubleBoss = true;
  }
  out.deployCostMult = Math.round(out.deployCostMult * 1000) / 1000;
  out.enemyHpMult = Math.round(out.enemyHpMult * 1000) / 1000;
  out.enemyAtkMult = Math.round(out.enemyAtkMult * 1000) / 1000;
  out.heroAtkMult = Math.round(out.heroAtkMult * 1000) / 1000;
  return out;
}

export function evaluateArenaMedal(score: number, spec: WeeklyChallengeSpec): ArenaMedal {
  if (score >= spec.thresholds.crown) return 'crown';
  if (score >= spec.thresholds.gold) return 'gold';
  if (score >= spec.thresholds.silver) return 'silver';
  if (score >= spec.thresholds.bronze) return 'bronze';
  return 'none';
}

export function createDefaultWeeklyArenaState(): WeeklyArenaSaveState {
  return {
    bestByWeek: {},
    totalMedals: 0,
    crownCount: 0,
    runsCompleted: 0,
  };
}

export function sanitizeWeeklyArenaState(raw: unknown): WeeklyArenaSaveState {
  const def = createDefaultWeeklyArenaState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;
  const bestByWeek: WeeklyArenaSaveState['bestByWeek'] = {};
  if (r.bestByWeek && typeof r.bestByWeek === 'object' && !Array.isArray(r.bestByWeek)) {
    const entries = Object.entries(r.bestByWeek as Record<string, unknown>).slice(-24);
    for (const [k, v] of entries) {
      if (!/^\d{4}-W\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
      const obj = v as Record<string, unknown>;
      const score =
        typeof obj.score === 'number' && Number.isFinite(obj.score) && obj.score >= 0
          ? Math.floor(obj.score)
          : 0;
      const medal: ArenaMedal =
        typeof obj.medal === 'string' && VALID_MEDALS.has(obj.medal)
          ? (obj.medal as ArenaMedal)
          : 'none';
      bestByWeek[k] = { score, medal, claimed: Boolean(obj.claimed) };
    }
  }
  let totalMedals = 0;
  let crownCount = 0;
  for (const row of Object.values(bestByWeek)) {
    if (row.medal !== 'none') totalMedals += 1;
    if (row.medal === 'crown') crownCount += 1;
  }
  const runsCompleted =
    typeof r.runsCompleted === 'number' && Number.isFinite(r.runsCompleted) && r.runsCompleted >= 0
      ? Math.floor(r.runsCompleted)
      : 0;
  return { bestByWeek, totalMedals, crownCount, runsCompleted };
}

export function recordWeeklyArenaScore(
  save: WeeklyArenaSaveState,
  weekKey: string,
  rawScore: number,
): { medal: ArenaMedal; finalScore: number; rewardCoins: number; isNewBest: boolean } {
  const spec = getWeeklyChallenge(weekKey);
  const finalScore = Math.max(0, Math.round(rawScore * spec.totalScoreMult));
  const medal = evaluateArenaMedal(finalScore, spec);
  save.runsCompleted += 1;

  const prev = save.bestByWeek[weekKey] ?? { score: 0, medal: 'none' as ArenaMedal, claimed: false };
  const isNewBest = finalScore > prev.score;
  const bestMedal: ArenaMedal = MEDAL_RANK[medal] > MEDAL_RANK[prev.medal] ? medal : prev.medal;

  let rewardCoins = 0;
  if (bestMedal !== 'none' && (!prev.claimed || MEDAL_RANK[bestMedal] > MEDAL_RANK[prev.medal])) {
    const prevPay = prev.claimed && prev.medal !== 'none' ? MEDAL_REWARDS[prev.medal] : 0;
    rewardCoins = Math.max(0, MEDAL_REWARDS[bestMedal] - prevPay);
    prev.claimed = true;
  }

  save.bestByWeek[weekKey] = {
    score: Math.max(prev.score, finalScore),
    medal: bestMedal,
    claimed: prev.claimed,
  };

  let totalMedals = 0;
  let crownCount = 0;
  for (const row of Object.values(save.bestByWeek)) {
    if (row.medal !== 'none') totalMedals += 1;
    if (row.medal === 'crown') crownCount += 1;
  }
  save.totalMedals = totalMedals;
  save.crownCount = crownCount;

  return { medal: bestMedal, finalScore, rewardCoins, isNewBest };
}
