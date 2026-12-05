export type BonsaiSpeciesId = 'sakura' | 'maple' | 'pine' | 'plum';
export type BonsaiRank = 'S' | 'A' | 'B';

export interface BonsaiSpeciesDef {
  id: BonsaiSpeciesId;
  frame: number; // 0..3 in bonsai_sheet.png (48x48, 4x1, grounded y=44)
  name: string;
  nameVi: string;
  cost: number;
  leafColor: number;
  leafHi: number;
  leafDark: number;
  blossomColor: number;
  flavor: string;
  flavorVi: string;
}

export interface BonsaiSaveState {
  selectedSpecies: BonsaiSpeciesId;
  ownedSpecies: BonsaiSpeciesId[];
  savedTrophies: BonsaiSpeciesId[]; // up to 3 trimmed bonsai pots displayed on Cottage/Garden shelf!
  totalTrimmed: number;
  bestHarmony: number;
}

export interface BonsaiTwig {
  id: number;
  /** Offset relative to scaled bonsai center (in virtual screen px around 240, 142) */
  dx: number;
  dy: number;
  side: 'left' | 'right' | 'top';
  overgrown: boolean; // true = should be snipped!
  snipped: boolean;
  misted: boolean;
  angle: number;
  length: number;
}

export interface BonsaiSessionState {
  speciesId: BonsaiSpeciesId;
  twigs: BonsaiTwig[];
  overgrownTotal: number;
  overgrownSnipped: number;
  healthySnipped: number;
  mistCount: number;
  targetMists: number;
  harmonyScore: number; // 0..100
  completed: boolean;
  rank: BonsaiRank;
  rewardCoins: number;
}

export const MAX_BONSAI_TROPHIES = 3;

export const BONSAI_SPECIES: readonly BonsaiSpeciesDef[] = [
  {
    id: 'sakura',
    frame: 0,
    name: 'Sakura Cloud',
    nameVi: 'Anh Đào Mây Hồng',
    cost: 0,
    leafColor: 0xf49ec0,
    leafHi: 0xffd9e9,
    leafDark: 0xb85a82,
    blossomColor: 0xfff0f7,
    flavor: 'Soft spring petals hush every passing breeze.',
    flavorVi: 'Cánh hoa xuân dịu dàng ru êm từng cơn gió.',
  },
  {
    id: 'maple',
    frame: 1,
    name: 'Autumn Maple',
    nameVi: 'Phong Thu Đỏ Thắm',
    cost: 80,
    leafColor: 0xe66532,
    leafHi: 0xffb84d,
    leafDark: 0x942f1f,
    blossomColor: 0xffe082,
    flavor: 'Windswept ember leaves shaped like tiny paws.',
    flavorVi: 'Lá phong uốn gió đỏ rực tựa dấu chân mèo nhỏ.',
  },
  {
    id: 'pine',
    frame: 2,
    name: 'Jade Zen Pine',
    nameVi: 'Tùng Ngọc Thiền Định',
    cost: 110,
    leafColor: 0x4ca66b,
    leafHi: 0x8be09e,
    leafDark: 0x265c3e,
    blossomColor: 0xd9ffdf,
    flavor: 'Ancient patience resting inside a clay bowl.',
    flavorVi: 'Vẻ tĩnh tại cổ xưa nằm gọn trong chậu gốm ấm.',
  },
  {
    id: 'plum',
    frame: 3,
    name: 'Golden Hoa Mai',
    nameVi: 'Mai Vàng Ngày Tết',
    cost: 150,
    leafColor: 0xffcf40,
    leafHi: 0xfff2a6,
    leafDark: 0xc97e1c,
    blossomColor: 0xfffaeb,
    flavor: 'Lucky five-petal blooms welcoming a cozy year!',
    flavorVi: 'Hoa mai năm cánh rực rỡ đón năm mới an lành!',
  },
];

export const BONSAI_SPECIES_MAP: Record<BonsaiSpeciesId, BonsaiSpeciesDef> = Object.fromEntries(
  BONSAI_SPECIES.map((s) => [s.id, s]),
) as Record<BonsaiSpeciesId, BonsaiSpeciesDef>;

const SPECIES_IDS = new Set<string>(BONSAI_SPECIES.map((s) => s.id));

function makeRng(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDefaultBonsaiState(): BonsaiSaveState {
  return {
    selectedSpecies: 'sakura',
    ownedSpecies: ['sakura'],
    savedTrophies: [],
    totalTrimmed: 0,
    bestHarmony: 0,
  };
}

export function sanitizeBonsaiState(raw: unknown): BonsaiSaveState {
  const def = createDefaultBonsaiState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;
  const ownedSpecies = Array.isArray(r.ownedSpecies)
    ? Array.from(
        new Set<BonsaiSpeciesId>([
          'sakura',
          ...r.ownedSpecies.filter((v): v is BonsaiSpeciesId => typeof v === 'string' && SPECIES_IDS.has(v)),
        ]),
      )
    : def.ownedSpecies;
  const selectedSpecies: BonsaiSpeciesId =
    typeof r.selectedSpecies === 'string' && ownedSpecies.includes(r.selectedSpecies as BonsaiSpeciesId)
      ? (r.selectedSpecies as BonsaiSpeciesId)
      : 'sakura';
  const savedTrophies = Array.isArray(r.savedTrophies)
    ? r.savedTrophies
        .filter((v): v is BonsaiSpeciesId => typeof v === 'string' && ownedSpecies.includes(v as BonsaiSpeciesId))
        .slice(0, MAX_BONSAI_TROPHIES)
    : [];
  const totalTrimmed =
    typeof r.totalTrimmed === 'number' && Number.isFinite(r.totalTrimmed) && r.totalTrimmed >= 0
      ? Math.floor(r.totalTrimmed)
      : 0;
  const bestHarmony =
    typeof r.bestHarmony === 'number' && Number.isFinite(r.bestHarmony) && r.bestHarmony >= 0
      ? Math.min(100, Math.floor(r.bestHarmony))
      : 0;
  return { selectedSpecies, ownedSpecies, savedTrophies, totalTrimmed, bestHarmony };
}

export function buyOrSelectBonsaiSpecies(
  save: BonsaiSaveState,
  coins: number,
  id: BonsaiSpeciesId,
): { ok: boolean; purchased: boolean; nextCoins: number } {
  const def = BONSAI_SPECIES_MAP[id];
  if (!def) return { ok: false, purchased: false, nextCoins: coins };
  if (save.ownedSpecies.includes(id)) {
    save.selectedSpecies = id;
    return { ok: true, purchased: false, nextCoins: coins };
  }
  if (coins < def.cost) return { ok: false, purchased: false, nextCoins: coins };
  save.ownedSpecies.push(id);
  save.selectedSpecies = id;
  return { ok: true, purchased: true, nextCoins: coins - def.cost };
}

export function createBonsaiSession(speciesId: BonsaiSpeciesId, seed = 2026): BonsaiSessionState {
  const rng = makeRng(seed + speciesId.length * 911);
  // Pre-balanced anchor ring hugging the 2x-scaled 48x48 bonsai canopy (~96x96!)
  const slots: Array<{ dx: number; dy: number; side: 'left' | 'right' | 'top'; angle: number; overgrown: boolean }> = [
    { dx: -44, dy: -16, side: 'left', angle: -2.6, overgrown: true },
    { dx: -36, dy: -36, side: 'left', angle: -2.2, overgrown: true },
    { dx: -12, dy: -46, side: 'top', angle: -1.7, overgrown: true },
    { dx: 18, dy: -44, side: 'top', angle: -1.2, overgrown: true },
    { dx: 40, dy: -30, side: 'right', angle: -0.7, overgrown: true },
    { dx: 46, dy: -8, side: 'right', angle: -0.25, overgrown: true },
    { dx: -38, dy: 4, side: 'left', angle: 2.9, overgrown: true },
    { dx: 34, dy: 8, side: 'right', angle: 0.35, overgrown: true },
    // 3 healthy inner buds (should be misted, not snipped!)
    { dx: -20, dy: -22, side: 'left', angle: -2.0, overgrown: false },
    { dx: 2, dy: -28, side: 'top', angle: -1.5, overgrown: false },
    { dx: 22, dy: -18, side: 'right', angle: -0.9, overgrown: false },
  ];

  const twigs: BonsaiTwig[] = slots.map((s, idx) => ({
    id: idx + 1,
    dx: s.dx + Math.round((rng() - 0.5) * 6),
    dy: s.dy + Math.round((rng() - 0.5) * 6),
    side: s.side,
    overgrown: s.overgrown,
    snipped: false,
    misted: false,
    angle: s.angle + (rng() - 0.5) * 0.2,
    length: s.overgrown ? 14 + Math.round(rng() * 5) : 7,
  }));

  return {
    speciesId,
    twigs,
    overgrownTotal: twigs.filter((t) => t.overgrown).length,
    overgrownSnipped: 0,
    healthySnipped: 0,
    mistCount: 0,
    targetMists: 3,
    harmonyScore: 20,
    completed: false,
    rank: 'B',
    rewardCoins: 0,
  };
}

export function computeBonsaiHarmony(session: BonsaiSessionState): number {
  const snipRatio = session.overgrownTotal > 0 ? session.overgrownSnipped / session.overgrownTotal : 1;
  const mistRatio = Math.min(1, session.mistCount / Math.max(1, session.targetMists));
  const raw = 20 + snipRatio * 56 + mistRatio * 24 - session.healthySnipped * 12;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function snipBonsaiTwig(
  session: BonsaiSessionState,
  twigId: number,
): { ok: boolean; wasOvergrown: boolean; harmony: number } {
  if (session.completed) return { ok: false, wasOvergrown: false, harmony: session.harmonyScore };
  const twig = session.twigs.find((t) => t.id === twigId);
  if (!twig || twig.snipped) return { ok: false, wasOvergrown: false, harmony: session.harmonyScore };
  twig.snipped = true;
  if (twig.overgrown) {
    session.overgrownSnipped += 1;
  } else {
    session.healthySnipped += 1;
  }
  session.harmonyScore = computeBonsaiHarmony(session);
  return { ok: true, wasOvergrown: twig.overgrown, harmony: session.harmonyScore };
}

export function mistBonsaiCanopy(session: BonsaiSessionState): { ok: boolean; harmony: number; mistCount: number } {
  if (session.completed) return { ok: false, harmony: session.harmonyScore, mistCount: session.mistCount };
  if (session.mistCount >= session.targetMists) {
    return { ok: false, harmony: session.harmonyScore, mistCount: session.mistCount };
  }
  session.mistCount += 1;
  for (const tw of session.twigs) {
    if (!tw.overgrown && !tw.snipped && !tw.misted) {
      tw.misted = true;
      break;
    }
  }
  session.harmonyScore = computeBonsaiHarmony(session);
  return { ok: true, harmony: session.harmonyScore, mistCount: session.mistCount };
}

export function finalizeBonsaiSession(
  session: BonsaiSessionState,
  save: BonsaiSaveState,
): { harmony: number; rank: BonsaiRank; rewardCoins: number; isNewBest: boolean } {
  session.harmonyScore = computeBonsaiHarmony(session);
  session.completed = true;
  session.rank = session.harmonyScore >= 92 ? 'S' : session.harmonyScore >= 72 ? 'A' : 'B';
  session.rewardCoins = session.rank === 'S' ? 75 : session.rank === 'A' ? 50 : 28;

  save.totalTrimmed += 1;
  const isNewBest = session.harmonyScore > save.bestHarmony;
  if (isNewBest) save.bestHarmony = session.harmonyScore;

  // Store latest trimmed bonsai in shelf trophies (keeps up to 3 newest unique-preferred!)
  const filtered = save.savedTrophies.filter((id) => id !== session.speciesId);
  filtered.unshift(session.speciesId);
  save.savedTrophies = filtered.slice(0, MAX_BONSAI_TROPHIES);

  return {
    harmony: session.harmonyScore,
    rank: session.rank,
    rewardCoins: session.rewardCoins,
    isNewBest,
  };
}
