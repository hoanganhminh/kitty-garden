export type FestivalId = 'none' | 'lantern_night' | 'sakura_picnic' | 'harvest_moon';

export interface FestivalDef {
  id: FestivalId;
  name: string;
  nameVi: string;
  desc: string;
  descVi: string;
  propFrame?: number; // frame inside festival_props.png (32x32, 4x1)
  glowHex: number;
  accentHex: string;
  skyGlazeHex: number;
  skyGlazeAlpha: number;
  rewardCoins: number;
  keepsakeEn: string;
  keepsakeVi: string;
}

export interface FestivalSaveState {
  activeFestival: FestivalId;
  hostedFestivals: Exclude<FestivalId, 'none'>[];
  claimedKeepsakes: Exclude<FestivalId, 'none'>[];
  lanternsReleased: number;
}

export const FESTIVAL_PROP_FRAME = {
  milkBowl: 0,
  skyLantern: 1,
  picnicMat: 2,
  dangoStand: 3,
} as const;

export const FESTIVALS: readonly FestivalDef[] = [
  {
    id: 'none',
    name: 'Quiet Evening',
    nameVi: 'Tối Yên Bình',
    desc: 'Ordinary cozy woodland sky with peaceful crickets.',
    descVi: 'Khu vườn yên bình thường ngày với tiếng dế đêm.',
    glowHex: 0xffe494,
    accentHex: '#e6d8be',
    skyGlazeHex: 0x000000,
    skyGlazeAlpha: 0,
    rewardCoins: 0,
    keepsakeEn: '',
    keepsakeVi: '',
  },
  {
    id: 'lantern_night',
    name: 'Lantern Night',
    nameVi: 'Đêm Hoa Đăng',
    desc: 'Golden paper sky lanterns drift lazily above the pond.',
    descVi: 'Những chiếc đèn trời vàng ấm bay lững lờ trên mặt ao.',
    propFrame: FESTIVAL_PROP_FRAME.skyLantern,
    glowHex: 0xffb347,
    accentHex: '#ffdf80',
    skyGlazeHex: 0x2a183b,
    skyGlazeAlpha: 0.14,
    rewardCoins: 80,
    keepsakeEn: 'Amber Sky-Lantern Charm',
    keepsakeVi: 'Bùa Đèn Trời Hổ Phách',
  },
  {
    id: 'sakura_picnic',
    name: 'Sakura Picnic',
    nameVi: 'Tiệc Trà Anh Đào',
    desc: 'Gingham blossom blankets & swirling pink petal showers.',
    descVi: 'Thảm caro hồng, ấm trà matcha và mưa cánh hoa anh đào.',
    propFrame: FESTIVAL_PROP_FRAME.picnicMat,
    glowHex: 0xffa8cc,
    accentHex: '#ffd1e6',
    skyGlazeHex: 0x4f2440,
    skyGlazeAlpha: 0.1,
    rewardCoins: 80,
    keepsakeEn: 'Pressed Sakura Ribbon',
    keepsakeVi: 'Ruy-băng Hoa Đào Ép',
  },
  {
    id: 'harvest_moon',
    name: 'Harvest Moon',
    nameVi: 'Đêm Trăng Rằm',
    desc: 'Giant golden moon reflection & sweet tri-color dango!',
    descVi: 'Ánh trăng vàng soi đáy ao cùng bàn bánh dango ngọt lịm!',
    propFrame: FESTIVAL_PROP_FRAME.dangoStand,
    glowHex: 0xffe878,
    accentHex: '#fff0a6',
    skyGlazeHex: 0x21244a,
    skyGlazeAlpha: 0.15,
    rewardCoins: 95,
    keepsakeEn: 'Golden Dango Pin',
    keepsakeVi: 'Huy Hiệu Bánh Dango Vàng',
  },
];

export const FESTIVAL_MAP: Record<FestivalId, FestivalDef> = Object.fromEntries(
  FESTIVALS.map((f) => [f.id, f]),
) as Record<FestivalId, FestivalDef>;

const HOSTABLE_IDS = new Set<string>(['lantern_night', 'sakura_picnic', 'harvest_moon']);

export function isValidFestival(raw: unknown): raw is FestivalId {
  return raw === 'none' || (typeof raw === 'string' && HOSTABLE_IDS.has(raw));
}

export function getSuggestedFestival(date: Date = new Date()): Exclude<FestivalId, 'none'> {
  const order: readonly Exclude<FestivalId, 'none'>[] = ['lantern_night', 'sakura_picnic', 'harvest_moon'];
  const day = Math.floor(date.getTime() / 86400000);
  return order[Math.abs(day) % order.length];
}

export function createDefaultFestivalState(): FestivalSaveState {
  return {
    activeFestival: 'none',
    hostedFestivals: [],
    claimedKeepsakes: [],
    lanternsReleased: 0,
  };
}

export function sanitizeFestivalState(raw: unknown): FestivalSaveState {
  const def = createDefaultFestivalState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;
  const activeFestival: FestivalId = isValidFestival(r.activeFestival) ? r.activeFestival : 'none';
  const filterHostable = (arr: unknown): Exclude<FestivalId, 'none'>[] =>
    Array.isArray(arr)
      ? Array.from(
          new Set(
            arr.filter(
              (v): v is Exclude<FestivalId, 'none'> => typeof v === 'string' && HOSTABLE_IDS.has(v),
            ),
          ),
        )
      : [];
  const lanternsReleased =
    typeof r.lanternsReleased === 'number' && Number.isFinite(r.lanternsReleased) && r.lanternsReleased >= 0
      ? Math.floor(r.lanternsReleased)
      : 0;
  return {
    activeFestival,
    hostedFestivals: filterHostable(r.hostedFestivals),
    claimedKeepsakes: filterHostable(r.claimedKeepsakes),
    lanternsReleased,
  };
}

export function hostSanctuaryFestival(
  state: FestivalSaveState,
  id: FestivalId,
): { firstTime: boolean; rewardCoins: number } {
  state.activeFestival = id;
  if (id === 'none') return { firstTime: false, rewardCoins: 0 };
  const firstTime = !state.hostedFestivals.includes(id);
  if (firstTime) state.hostedFestivals.push(id);
  let rewardCoins = 0;
  if (!state.claimedKeepsakes.includes(id)) {
    state.claimedKeepsakes.push(id);
    rewardCoins = FESTIVAL_MAP[id].rewardCoins;
  }
  return { firstTime, rewardCoins };
}
