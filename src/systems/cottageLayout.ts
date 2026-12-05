export type WallpaperId = 'cream_timber' | 'sage_botanical' | 'sakura_blush' | 'twilight_star' | 'tet_gold';
export type FlooringId = 'warm_oak' | 'tatami_mat' | 'honey_herring' | 'slate_hearth';
export type RugId = 'none' | 'terracotta_weave' | 'sakura_round' | 'koi_teal' | 'starlight_runner';

export type FurnitureId =
  | 'kotatsu'
  | 'cat_tree'
  | 'fireplace'
  | 'aquarium'
  | 'bookshelf'
  | 'tea_stove'
  | 'polaroid_wall'
  | 'fish_plaque'
  | 'monstera'
  | 'floor_lamp'
  | 'yarn_chest'
  | 'nap_basket';

export interface SurfaceDef<T extends string> {
  id: T;
  name: string;
  nameVi: string;
  cost: number;
  primaryHex: number;
  secondaryHex: number;
  accentHex: number;
  cozyPts: number;
}

export interface FurnitureDef {
  id: FurnitureId;
  frame: number; // 0..11 in public/assets/sprites/cottage_furniture.png (48x48, 6x2)
  name: string;
  nameVi: string;
  flavor: string;
  flavorVi: string;
  cost: number;
  cozyPts: number;
  placement: 'floor' | 'wall';
  defaultX: number;
  defaultY: number;
  hasGlow?: boolean;
  catPerch?: boolean;
  perchOffsetY?: number;
}

export interface PlacedFurniture {
  id: FurnitureId;
  x: number;
  y: number;
  flipX?: boolean;
}

export interface CottageSaveState {
  wallpaper: WallpaperId;
  flooring: FlooringId;
  rug: RugId;
  ownedWallpapers: WallpaperId[];
  ownedFloorings: FlooringId[];
  ownedRugs: RugId[];
  ownedFurniture: FurnitureId[];
  placedFurniture: PlacedFurniture[];
  visits: number;
}

export const COTTAGE_FLOOR_MIN_X = 48;
export const COTTAGE_FLOOR_MAX_X = 432;
export const COTTAGE_FLOOR_MIN_Y = 136;
export const COTTAGE_FLOOR_MAX_Y = 218;
export const COTTAGE_WALL_MIN_X = 62;
export const COTTAGE_WALL_MAX_X = 418;
export const COTTAGE_WALL_MIN_Y = 66;
export const COTTAGE_WALL_MAX_Y = 104;

export const WALLPAPERS: readonly SurfaceDef<WallpaperId>[] = [
  { id: 'cream_timber', name: 'Warm Cream', nameVi: 'Kem Gỗ Ấm', cost: 0, primaryHex: 0xebd9be, secondaryHex: 0xdec7a4, accentHex: 0x7d5336, cozyPts: 5 },
  { id: 'sage_botanical', name: 'Sage Leaf', nameVi: 'Xanh Lá Xô', cost: 75, primaryHex: 0xb8cca4, secondaryHex: 0xa4ba8f, accentHex: 0x5c754d, cozyPts: 12 },
  { id: 'sakura_blush', name: 'Sakura Silk', nameVi: 'Lụa Anh Đào', cost: 110, primaryHex: 0xf2d2dc, secondaryHex: 0xe6bcc9, accentHex: 0x9c5a72, cozyPts: 16 },
  { id: 'twilight_star', name: 'Starlight', nameVi: 'Đêm Đầy Sao', cost: 140, primaryHex: 0x3b3d66, secondaryHex: 0x2f3154, accentHex: 0xffe48c, cozyPts: 20 },
  { id: 'tet_gold', name: 'Tet Brocade', nameVi: 'Gấm Đỏ Tết', cost: 160, primaryHex: 0x8f2d2b, secondaryHex: 0x782322, accentHex: 0xffd54a, cozyPts: 24 },
];

export const FLOORINGS: readonly SurfaceDef<FlooringId>[] = [
  { id: 'warm_oak', name: 'Warm Oak', nameVi: 'Sàn Gỗ Sồi', cost: 0, primaryHex: 0xa67146, secondaryHex: 0x8c5b36, accentHex: 0x5e3a22, cozyPts: 5 },
  { id: 'tatami_mat', name: 'Zen Tatami', nameVi: 'Chiếu Tatami', cost: 85, primaryHex: 0xc2b878, secondaryHex: 0xb0a668, accentHex: 0x456342, cozyPts: 14 },
  { id: 'honey_herring', name: 'Honey Pine', nameVi: 'Gỗ Thông Mật', cost: 115, primaryHex: 0xc78f54, secondaryHex: 0xb07a42, accentHex: 0x6e4726, cozyPts: 18 },
  { id: 'slate_hearth', name: 'Cozy Slate', nameVi: 'Đá Phiến Ấm', cost: 130, primaryHex: 0x6e6a73, secondaryHex: 0x5a5661, accentHex: 0x38343d, cozyPts: 20 },
];

export const RUGS: readonly SurfaceDef<RugId>[] = [
  { id: 'none', name: 'Bare Floor', nameVi: 'Không Thảm', cost: 0, primaryHex: 0x000000, secondaryHex: 0x000000, accentHex: 0x000000, cozyPts: 0 },
  { id: 'terracotta_weave', name: 'Sunset Rug', nameVi: 'Thảm Hoàng Hôn', cost: 0, primaryHex: 0xb5533e, secondaryHex: 0xe6b56c, accentHex: 0x6e2e24, cozyPts: 10 },
  { id: 'sakura_round', name: 'Blossom Mat', nameVi: 'Thảm Hoa Đào', cost: 65, primaryHex: 0xe89eb8, secondaryHex: 0xfff0f5, accentHex: 0xa65371, cozyPts: 14 },
  { id: 'koi_teal', name: 'Koi Wave', nameVi: 'Thảm Sóng Koi', cost: 90, primaryHex: 0x2f7688, secondaryHex: 0x9ce3eb, accentHex: 0x1b4552, cozyPts: 18 },
  { id: 'starlight_runner', name: 'Astro Rug', nameVi: 'Thảm Ánh Sao', cost: 120, primaryHex: 0x4b3b75, secondaryHex: 0xffe484, accentHex: 0x281e42, cozyPts: 22 },
];

export const FURNITURE_CATALOG: readonly FurnitureDef[] = [
  {
    id: 'kotatsu',
    frame: 0,
    name: 'Kotatsu Table',
    nameVi: 'Bàn Sưởi Kotatsu',
    flavor: 'Guaranteed to summon sleepy paws beneath the quilt.',
    flavorVi: 'Đảm bảo hút mèo chui vào ngủ gật trong 3 giây.',
    cost: 0,
    cozyPts: 18,
    placement: 'floor',
    defaultX: 242,
    defaultY: 188,
    catPerch: true,
    perchOffsetY: -6,
  },
  {
    id: 'cat_tree',
    frame: 1,
    name: 'Tiered Cat Tree',
    nameVi: 'Cây Mèo 3 Tầng',
    flavor: 'The highest perch decides who rules the sardines.',
    flavorVi: 'Ai leo tầng cao nhất là trùm cá mòi trong nhà.',
    cost: 95,
    cozyPts: 22,
    placement: 'floor',
    defaultX: 392,
    defaultY: 158,
    catPerch: true,
    perchOffsetY: -22,
  },
  {
    id: 'fireplace',
    frame: 2,
    name: 'Brick Fireplace',
    nameVi: 'Lò Sưởi Gạch Ấm',
    flavor: 'Crackling oak logs warm every single whisker.',
    flavorVi: 'Củi sồi tách tách sưởi ấm từng cọng ria mèo.',
    cost: 0,
    cozyPts: 24,
    placement: 'floor',
    defaultX: 98,
    defaultY: 144,
    hasGlow: true,
    catPerch: true,
    perchOffsetY: 6,
  },
  {
    id: 'aquarium',
    frame: 3,
    name: 'Koi Aquarium',
    nameVi: 'Bể Cá Koi Mini',
    flavor: 'Strictly for cat television. No dipping paws!',
    flavorVi: 'Tivi giải trí cho mèo. Cấm thò tay bắt cá!',
    cost: 125,
    cozyPts: 26,
    placement: 'floor',
    defaultX: 326,
    defaultY: 146,
    hasGlow: true,
  },
  {
    id: 'bookshelf',
    frame: 4,
    name: 'Oak Bookshelf',
    nameVi: 'Kệ Sách Gỗ Sồi',
    flavor: 'Contains 42 volumes of "Naps Through History".',
    flavorVi: 'Chứa 42 tập bách khoa "Nghệ Thuật Ngủ Trưa".',
    cost: 70,
    cozyPts: 16,
    placement: 'floor',
    defaultX: 152,
    defaultY: 142,
  },
  {
    id: 'tea_stove',
    frame: 5,
    name: 'Tea Counter',
    nameVi: 'Bếp Trà Ấm Áp',
    flavor: 'Steaming matcha kettle always ready for guests.',
    flavorVi: 'Ấm trà matcha luôn bốc khói đón khách quý.',
    cost: 85,
    cozyPts: 18,
    placement: 'floor',
    defaultX: 410,
    defaultY: 196,
    hasGlow: true,
  },
  {
    id: 'polaroid_wall',
    frame: 6,
    name: 'Photo Board',
    nameVi: 'Bảng Ảnh Kỷ Niệm',
    flavor: 'Pinned snapshots from sunny meadow adventures.',
    flavorVi: 'Ghim đầy kỷ niệm những buổi dạo vườn nắng ấm.',
    cost: 55,
    cozyPts: 14,
    placement: 'wall',
    defaultX: 132,
    defaultY: 82,
  },
  {
    id: 'fish_plaque',
    frame: 7,
    name: 'Sardine Plaque',
    nameVi: 'Biển Cá Mòi Vàng',
    flavor: 'Proof the legendary catch was THIS big.',
    flavorVi: 'Bằng chứng con cá huyền thoại to ĐÚNG cỡ này.',
    cost: 110,
    cozyPts: 20,
    placement: 'wall',
    defaultX: 356,
    defaultY: 82,
  },
  {
    id: 'monstera',
    frame: 8,
    name: 'Potted Monstera',
    nameVi: 'Chậu Trầu Bà Lá Xẻ',
    flavor: 'Fresh woodland greens thriving by the bay window.',
    flavorVi: 'Mảng xanh tươi mát hứng nắng bên cửa sổ.',
    cost: 45,
    cozyPts: 12,
    placement: 'floor',
    defaultX: 60,
    defaultY: 188,
  },
  {
    id: 'floor_lamp',
    frame: 9,
    name: 'Paper Lamp',
    nameVi: 'Đèn Sàn Giấy Dó',
    flavor: 'Soft butter-gold glow for midnight storybook time.',
    flavorVi: 'Ánh sáng vàng dịu cho giờ đọc truyện đêm khuya.',
    cost: 60,
    cozyPts: 15,
    placement: 'floor',
    defaultX: 196,
    defaultY: 144,
    hasGlow: true,
  },
  {
    id: 'yarn_chest',
    frame: 10,
    name: 'Yarn Toy Chest',
    nameVi: 'Rương Cuộn Len',
    flavor: 'Overflowing with squeaky mice and tangled yarn.',
    flavorVi: 'Đầy ắp cuộn len đủ màu và cần câu lông vũ.',
    cost: 50,
    cozyPts: 13,
    placement: 'floor',
    defaultX: 144,
    defaultY: 208,
  },
  {
    id: 'nap_basket',
    frame: 11,
    name: 'Nap Basket',
    nameVi: 'Giỏ Mây Ngủ Trưa',
    flavor: 'Woven rattan lined with cloud-soft rose pillows.',
    flavorVi: 'Giỏ mây đan tay lót gối hồng êm như mây.',
    cost: 0,
    cozyPts: 14,
    placement: 'floor',
    defaultX: 318,
    defaultY: 204,
    catPerch: true,
    perchOffsetY: -2,
  },
];

export const FURNITURE_MAP: Record<FurnitureId, FurnitureDef> = Object.fromEntries(
  FURNITURE_CATALOG.map((f) => [f.id, f]),
) as Record<FurnitureId, FurnitureDef>;

const WALL_IDS = new Set<string>(WALLPAPERS.map((w) => w.id));
const FLOOR_IDS = new Set<string>(FLOORINGS.map((f) => f.id));
const RUG_IDS = new Set<string>(RUGS.map((r) => r.id));
const FURN_IDS = new Set<string>(FURNITURE_CATALOG.map((f) => f.id));

export function clampFurniturePosition(
  id: FurnitureId,
  x: number,
  y: number,
): { x: number; y: number } {
  const def = FURNITURE_MAP[id];
  const sx = Number.isFinite(x) ? x : def.defaultX;
  const sy = Number.isFinite(y) ? y : def.defaultY;
  if (def.placement === 'wall') {
    return {
      x: Math.round(Math.max(COTTAGE_WALL_MIN_X, Math.min(COTTAGE_WALL_MAX_X, sx))),
      y: Math.round(Math.max(COTTAGE_WALL_MIN_Y, Math.min(COTTAGE_WALL_MAX_Y, sy))),
    };
  }
  return {
    x: Math.round(Math.max(COTTAGE_FLOOR_MIN_X, Math.min(COTTAGE_FLOOR_MAX_X, sx))),
    y: Math.round(Math.max(COTTAGE_FLOOR_MIN_Y, Math.min(COTTAGE_FLOOR_MAX_Y, sy))),
  };
}

export function createDefaultCottageState(): CottageSaveState {
  return {
    wallpaper: 'cream_timber',
    flooring: 'warm_oak',
    rug: 'terracotta_weave',
    ownedWallpapers: ['cream_timber'],
    ownedFloorings: ['warm_oak'],
    ownedRugs: ['none', 'terracotta_weave'],
    ownedFurniture: ['fireplace', 'kotatsu', 'nap_basket'],
    placedFurniture: [
      { id: 'fireplace', x: 98, y: 144 },
      { id: 'kotatsu', x: 242, y: 188 },
      { id: 'nap_basket', x: 318, y: 204 },
    ],
    visits: 0,
  };
}

export function sanitizeCottageState(raw: unknown): CottageSaveState {
  const def = createDefaultCottageState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;

  const ownedWallpapers = Array.isArray(r.ownedWallpapers)
    ? Array.from(new Set<WallpaperId>(['cream_timber', ...r.ownedWallpapers.filter((v): v is WallpaperId => typeof v === 'string' && WALL_IDS.has(v))]))
    : def.ownedWallpapers;
  const ownedFloorings = Array.isArray(r.ownedFloorings)
    ? Array.from(new Set<FlooringId>(['warm_oak', ...r.ownedFloorings.filter((v): v is FlooringId => typeof v === 'string' && FLOOR_IDS.has(v))]))
    : def.ownedFloorings;
  const ownedRugs = Array.isArray(r.ownedRugs)
    ? Array.from(new Set<RugId>(['none', 'terracotta_weave', ...r.ownedRugs.filter((v): v is RugId => typeof v === 'string' && RUG_IDS.has(v))]))
    : def.ownedRugs;
  const ownedFurniture = Array.isArray(r.ownedFurniture)
    ? Array.from(
        new Set<FurnitureId>([
          'fireplace',
          'kotatsu',
          'nap_basket',
          ...r.ownedFurniture.filter((v): v is FurnitureId => typeof v === 'string' && FURN_IDS.has(v)),
        ]),
      )
    : def.ownedFurniture;

  const wallpaper: WallpaperId =
    typeof r.wallpaper === 'string' && ownedWallpapers.includes(r.wallpaper as WallpaperId)
      ? (r.wallpaper as WallpaperId)
      : 'cream_timber';
  const flooring: FlooringId =
    typeof r.flooring === 'string' && ownedFloorings.includes(r.flooring as FlooringId)
      ? (r.flooring as FlooringId)
      : 'warm_oak';
  const rug: RugId =
    typeof r.rug === 'string' && ownedRugs.includes(r.rug as RugId)
      ? (r.rug as RugId)
      : 'terracotta_weave';

  const seenPlaced = new Set<FurnitureId>();
  const placedFurniture: PlacedFurniture[] = [];
  if (Array.isArray(r.placedFurniture)) {
    for (const item of r.placedFurniture) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.id !== 'string' || !FURN_IDS.has(obj.id)) continue;
      const fid = obj.id as FurnitureId;
      if (!ownedFurniture.includes(fid) || seenPlaced.has(fid)) continue;
      seenPlaced.add(fid);
      const pos = clampFurniturePosition(fid, Number(obj.x), Number(obj.y));
      placedFurniture.push({
        id: fid,
        x: pos.x,
        y: pos.y,
        ...(obj.flipX === true ? { flipX: true } : {}),
      });
    }
  } else {
    placedFurniture.push(...def.placedFurniture);
  }

  const visits =
    typeof r.visits === 'number' && Number.isFinite(r.visits) && r.visits >= 0
      ? Math.floor(r.visits)
      : 0;

  return {
    wallpaper,
    flooring,
    rug,
    ownedWallpapers,
    ownedFloorings,
    ownedRugs,
    ownedFurniture,
    placedFurniture,
    visits,
  };
}

/**
 * Computes total Cozy Comfort rating of the current decorated Cat Cottage room.
 */
export function computeCottageCozyScore(cottage: CottageSaveState): number {
  const wp = WALLPAPERS.find((w) => w.id === cottage.wallpaper)?.cozyPts ?? 0;
  const fl = FLOORINGS.find((f) => f.id === cottage.flooring)?.cozyPts ?? 0;
  const rg = RUGS.find((r) => r.id === cottage.rug)?.cozyPts ?? 0;
  let furn = 0;
  for (const p of cottage.placedFurniture) {
    furn += FURNITURE_MAP[p.id]?.cozyPts ?? 0;
  }
  return wp + fl + rg + furn;
}

export function buyOrSelectSurface(
  cottage: CottageSaveState,
  coins: number,
  kind: 'wallpaper' | 'flooring' | 'rug',
  id: string,
): { ok: boolean; purchased: boolean; nextCoins: number } {
  if (kind === 'wallpaper') {
    const def = WALLPAPERS.find((w) => w.id === id);
    if (!def) return { ok: false, purchased: false, nextCoins: coins };
    if (cottage.ownedWallpapers.includes(def.id)) {
      cottage.wallpaper = def.id;
      return { ok: true, purchased: false, nextCoins: coins };
    }
    if (coins < def.cost) return { ok: false, purchased: false, nextCoins: coins };
    cottage.ownedWallpapers.push(def.id);
    cottage.wallpaper = def.id;
    return { ok: true, purchased: true, nextCoins: coins - def.cost };
  }
  if (kind === 'flooring') {
    const def = FLOORINGS.find((f) => f.id === id);
    if (!def) return { ok: false, purchased: false, nextCoins: coins };
    if (cottage.ownedFloorings.includes(def.id)) {
      cottage.flooring = def.id;
      return { ok: true, purchased: false, nextCoins: coins };
    }
    if (coins < def.cost) return { ok: false, purchased: false, nextCoins: coins };
    cottage.ownedFloorings.push(def.id);
    cottage.flooring = def.id;
    return { ok: true, purchased: true, nextCoins: coins - def.cost };
  }
  const def = RUGS.find((r) => r.id === id);
  if (!def) return { ok: false, purchased: false, nextCoins: coins };
  if (cottage.ownedRugs.includes(def.id)) {
    cottage.rug = def.id;
    return { ok: true, purchased: false, nextCoins: coins };
  }
  if (coins < def.cost) return { ok: false, purchased: false, nextCoins: coins };
  cottage.ownedRugs.push(def.id);
  cottage.rug = def.id;
  return { ok: true, purchased: true, nextCoins: coins - def.cost };
}

export function buyOrToggleFurniture(
  cottage: CottageSaveState,
  coins: number,
  id: FurnitureId,
): { ok: boolean; purchased: boolean; placed: boolean; nextCoins: number } {
  const def = FURNITURE_MAP[id];
  if (!def) return { ok: false, purchased: false, placed: false, nextCoins: coins };

  let nextCoins = coins;
  let purchased = false;
  if (!cottage.ownedFurniture.includes(id)) {
    if (coins < def.cost) return { ok: false, purchased: false, placed: false, nextCoins: coins };
    nextCoins -= def.cost;
    cottage.ownedFurniture.push(id);
    purchased = true;
  }

  const existingIdx = cottage.placedFurniture.findIndex((p) => p.id === id);
  if (existingIdx >= 0 && !purchased) {
    cottage.placedFurniture.splice(existingIdx, 1);
    return { ok: true, purchased: false, placed: false, nextCoins };
  }
  if (existingIdx < 0) {
    const pos = clampFurniturePosition(id, def.defaultX, def.defaultY);
    cottage.placedFurniture.push({ id, x: pos.x, y: pos.y });
  }
  return { ok: true, purchased, placed: true, nextCoins };
}

export function movePlacedFurniture(
  cottage: CottageSaveState,
  id: FurnitureId,
  x: number,
  y: number,
): boolean {
  const node = cottage.placedFurniture.find((p) => p.id === id);
  if (!node) return false;
  const pos = clampFurniturePosition(id, x, y);
  node.x = pos.x;
  node.y = pos.y;
  return true;
}

export function togglePlacedFurnitureFlip(cottage: CottageSaveState, id: FurnitureId): boolean | null {
  const node = cottage.placedFurniture.find((p) => p.id === id);
  if (!node) return null;
  node.flipX = !node.flipX;
  return node.flipX;
}
