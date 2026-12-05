/**
 * Bento recipes cooked at Grandpa Biscuit's Fish Grill (`KG-061`).
 * Frame indices correspond to `bento_sheet.png`:
 * 0 = grilled, 1 = soup, 2 = sushi, 3 = feast
 */
export type BentoId = 'grilled' | 'soup' | 'sushi' | 'feast';

export interface BentoDef {
  id: BentoId;
  name: string;
  nameVi: string;
  frame: number;
  atkMult: number;
  hpMult: number;
  critBonus: number;
  coinMult: number;
  battles: number;
  desc: string;
  descVi: string;
}

export const BENTO_CATALOG: readonly BentoDef[] = [
  {
    id: 'grilled',
    name: 'Grilled Fish Bento',
    nameVi: 'Cơm Cá Nướng',
    frame: 0,
    atkMult: 1.25,
    hpMult: 1.0,
    critBonus: 0,
    coinMult: 1.0,
    battles: 2,
    desc: '+25% ATK for 2 battles',
    descVi: '+25% CÔNG trong 2 trận',
  },
  {
    id: 'soup',
    name: 'Cozy Fish Soup',
    nameVi: 'Súp Cá Ấm Bụng',
    frame: 1,
    atkMult: 1.0,
    hpMult: 1.3,
    critBonus: 0,
    coinMult: 1.0,
    battles: 2,
    desc: '+30% HP for 2 battles',
    descVi: '+30% MÁU trong 2 trận',
  },
  {
    id: 'sushi',
    name: 'Sunset Sushi Box',
    nameVi: 'Hộp Sushi Hoàng Hôn',
    frame: 2,
    atkMult: 1.1,
    hpMult: 1.0,
    critBonus: 0.18,
    coinMult: 1.0,
    battles: 2,
    desc: '+18% CRIT & +10% ATK (2 battles)',
    descVi: '+18% CHÍ MẠNG & +10% CÔNG (2 trận)',
  },
  {
    id: 'feast',
    name: 'Royal Sardine Feast',
    nameVi: 'Đại Tiệc Cá Mòi',
    frame: 3,
    atkMult: 1.25,
    hpMult: 1.25,
    critBonus: 0,
    coinMult: 1.2,
    battles: 3,
    desc: '+25% ATK & HP, +20% Coins (3 battles)',
    descVi: '+25% CÔNG & MÁU, +20% Xu (3 trận)',
  },
];

export const BENTO_MAP: Record<BentoId, BentoDef> = Object.fromEntries(
  BENTO_CATALOG.map((b) => [b.id, b]),
) as Record<BentoId, BentoDef>;
