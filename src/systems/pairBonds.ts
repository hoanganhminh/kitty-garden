/**
 * Pure TypeScript Cat Pair Synergy Bonds (`GOAL-14`, zero Phaser imports).
 * Seven themed duos covering all 11 breeds in `src/data/cats.ts`.
 */
export interface PairBondDef {
  id: string;
  breeds: readonly [string, string]; // exact breed IDs from CAT_BREEDS
  /** Alias matching `breeds` for backward compatibility. */
  cats: readonly [string, string];
  name: string;
  nameVi: string;
  hpBonus: number; // e.g. 0.08 for +8% HP
  atkBonus: number; // e.g. 0.08 for +8% ATK
  critBonus: number; // e.g. 0.08 for +8% crit chance
  coinBonus: number; // e.g. 0.12 for +12% battle coins
  shortTag: string; // e.g. '+8% HP'
  shortTagVi: string; // e.g. '+8% MÁU'
  /** Alias matching `shortTag` for backward compatibility. */
  shortBuff: string;
  color: string;
}

export interface CombinedBondBonuses {
  hpMult: number;
  atkMult: number;
  critBonus: number;
  coinMult: number;
}

export interface PairBondBonuses extends CombinedBondBonuses {
  active: PairBondDef[];
}

export const PAIR_BONDS: readonly PairBondDef[] = [
  {
    id: 'stripe_brigade',
    breeds: ['mochi', 'sesame'],
    cats: ['mochi', 'sesame'],
    name: 'Stripe Brigade',
    nameVi: 'Biệt Đội Sân Vườn',
    hpBonus: 0,
    atkBonus: 0.06,
    critBonus: 0,
    coinBonus: 0,
    shortTag: '+6% ATK',
    shortTagVi: '+6% CÔNG',
    shortBuff: '+6% ATK',
    color: '#f49b42',
  },
  {
    id: 'tea_and_mochi',
    breeds: ['mochi', 'matcha'],
    cats: ['mochi', 'matcha'],
    name: 'Tea & Rice Cake',
    nameVi: 'Trà & Mochi',
    hpBonus: 0.08,
    atkBonus: 0,
    critBonus: 0,
    coinBonus: 0,
    shortTag: '+8% HP',
    shortTagVi: '+8% MÁU',
    shortBuff: '+8% HP',
    color: '#9ec46a',
  },
  {
    id: 'midnight_ninjas',
    breeds: ['sesame', 'midnight'],
    cats: ['sesame', 'midnight'],
    name: 'Midnight Ninjas',
    nameVi: 'Ninja Nửa Đêm',
    hpBonus: 0,
    atkBonus: 0,
    critBonus: 0.08,
    coinBonus: 0,
    shortTag: '+8% CRIT',
    shortTagVi: '+8% CHÍ MẠNG',
    shortBuff: '+8% CRIT',
    color: '#7b8ec2',
  },
  {
    id: 'bakery_buddies',
    breeds: ['cloud', 'cinnamon'],
    cats: ['cloud', 'cinnamon'],
    name: 'Bakery Buddies',
    nameVi: 'Bạn Tiệm Bánh',
    hpBonus: 0,
    atkBonus: 0.08,
    critBonus: 0,
    coinBonus: 0,
    shortTag: '+8% ATK',
    shortTagVi: '+8% CÔNG',
    shortBuff: '+8% ATK',
    color: '#e5b586',
  },
  {
    id: 'sakura_dreamers',
    breeds: ['sakura', 'lavender'],
    cats: ['sakura', 'lavender'],
    name: 'Sakura Dreamers',
    nameVi: 'Mộng Hoa Anh Đào',
    hpBonus: 0.06,
    atkBonus: 0.06,
    critBonus: 0,
    coinBonus: 0,
    shortTag: '+6% HP/ATK',
    shortTagVi: '+6% MÁU/CÔNG',
    shortBuff: '+6% HP/ATK',
    color: '#f29cb8',
  },
  {
    id: 'sunset_mariners',
    breeds: ['golden', 'jade'],
    cats: ['golden', 'jade'],
    name: 'Sunset Mariners',
    nameVi: 'Thủy Thủ Hoàng Hôn',
    hpBonus: 0,
    atkBonus: 0,
    critBonus: 0,
    coinBonus: 0.12,
    shortTag: '+12% COINS',
    shortTagVi: '+12% XU',
    shortBuff: '+12% COINS',
    color: '#f5c242',
  },
  {
    id: 'rose_court',
    breeds: ['mochi', 'whisker'],
    cats: ['mochi', 'whisker'],
    name: 'Rose Court',
    nameVi: 'Triều Đình Nơ Hồng',
    hpBonus: 0.06,
    atkBonus: 0,
    critBonus: 0,
    coinBonus: 0,
    shortTag: '+6% HP',
    shortTagVi: '+6% MÁU',
    shortBuff: '+6% HP',
    color: '#f278a0',
  },
];

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * Returns every duo bond where BOTH partner breeds are present in `breedIds`,
 * deduplicated in catalog order.
 */
export function getActivePairBonds(breedIds: readonly string[]): PairBondDef[] {
  const present = new Set(breedIds);
  const seen = new Set<string>();
  const active: PairBondDef[] = [];
  for (const bond of PAIR_BONDS) {
    if (seen.has(bond.id)) continue;
    if (present.has(bond.breeds[0]) && present.has(bond.breeds[1])) {
      seen.add(bond.id);
      active.push(bond);
    }
  }
  return active;
}

/**
 * Sums additive stat bonuses across a list of active pair bonds.
 */
export function combinePairBondBonuses(bonds: readonly PairBondDef[]): CombinedBondBonuses {
  let hpSum = 0;
  let atkSum = 0;
  let critSum = 0;
  let coinSum = 0;
  for (const bond of bonds) {
    hpSum += bond.hpBonus;
    atkSum += bond.atkBonus;
    critSum += bond.critBonus;
    coinSum += bond.coinBonus;
  }
  return {
    hpMult: round4(1 + hpSum),
    atkMult: round4(1 + atkSum),
    critBonus: round4(critSum),
    coinMult: round4(1 + coinSum),
  };
}

/**
 * Returns all duo bonds that include `breedId`.
 */
export function getBondsForBreed(breedId: string): PairBondDef[] {
  return PAIR_BONDS.filter((bond) => bond.breeds[0] === breedId || bond.breeds[1] === breedId);
}

/**
 * Returns the shared duo bond if `breedA` and `breedB` are bonded partners (order-independent).
 */
export function areBondedPair(breedA: string, breedB: string): PairBondDef | undefined {
  if (breedA === breedB) return undefined;
  return PAIR_BONDS.find(
    (bond) =>
      (bond.breeds[0] === breedA && bond.breeds[1] === breedB) ||
      (bond.breeds[0] === breedB && bond.breeds[1] === breedA),
  );
}

/** Convenience wrapper computing both active bonds and combined bonuses from `breedIds`. */
export function computePairBondBonuses(breedIds: readonly string[]): PairBondBonuses {
  const active = getActivePairBonds(breedIds);
  return {
    ...combinePairBondBonuses(active),
    active,
  };
}

/** Backward-compatible alias for `getBondsForBreed`. */
export function findPartnerBonds(breedId: string): PairBondDef[] {
  return getBondsForBreed(breedId);
}
