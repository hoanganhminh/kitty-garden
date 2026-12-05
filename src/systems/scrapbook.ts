export type PhotoFrameId =
  | 'classic_cream'
  | 'pressed_sakura'
  | 'walnut_brass'
  | 'starlight_stamp'
  | 'sunset_postcard';

export type PhotoFilterId = 'natural' | 'sepia' | 'twilight' | 'pastel';

export interface StickerDef {
  id: string;
  frame: number; // 0..15 in photo_stickers.png (96x96, 4x4 of 24x24)
  name: string;
  nameVi: string;
}

export interface PhotoFrameDef {
  id: PhotoFrameId;
  name: string;
  nameVi: string;
  matHex: number;
  borderHex: number;
  accentHex: number;
  captionColor: string;
  subColor: string;
}

export interface PhotoFilterDef {
  id: PhotoFilterId;
  name: string;
  nameVi: string;
  tintHex: number;
  tintAlpha: number;
}

export interface PlacedSticker {
  uid: number;
  frame: number;
  x: number;
  y: number;
  flipX?: boolean;
}

export interface ScrapbookEntry {
  id: string;
  createdAt: string;
  scene: 'garden' | 'cottage';
  zoneLabel: string;
  caption: string;
  frameId: PhotoFrameId;
  filterId: PhotoFilterId;
  stickerCount: number;
  pinned: boolean;
  thumbDataUrl: string;
}

export interface ScrapbookSaveState {
  entries: ScrapbookEntry[];
  totalSnapshots: number;
  lastFrame: PhotoFrameId;
  lastFilter: PhotoFilterId;
}

export const MAX_SCRAPBOOK_PHOTOS = 12;
export const MAX_PLACED_STICKERS = 16;
export const MAX_THUMB_CHARS = 42000;

export const PHOTO_STICKERS: readonly StickerDef[] = [
  { id: 'paw', frame: 0, name: 'Pink Paw', nameVi: 'Dấu Chân Mèo' },
  { id: 'heart', frame: 1, name: 'Rose Heart', nameVi: 'Trái Tim Hồng' },
  { id: 'stars', frame: 2, name: 'Sparkles', nameVi: 'Sao Lấp Lánh' },
  { id: 'crown', frame: 3, name: 'Sardine Crown', nameVi: 'Vương Miện' },
  { id: 'sardine', frame: 4, name: 'Gold Sardine', nameVi: 'Cá Mòi Vàng' },
  { id: 'sakura', frame: 5, name: 'Sakura Bloom', nameVi: 'Hoa Anh Đào' },
  { id: 'zzz', frame: 6, name: 'Sleepy zZ', nameVi: 'Buồn Ngủ zZ' },
  { id: 'bang', frame: 7, name: 'Comic Pop !', nameVi: 'Bất Ngờ !' },
  { id: 'matcha', frame: 8, name: 'Matcha Cup', nameVi: 'Trà Matcha' },
  { id: 'moth', frame: 9, name: 'Moon Moth', nameVi: 'Bướm Trăng' },
  { id: 'camera', frame: 10, name: 'Mini Cam', nameVi: 'Máy Ảnh' },
  { id: 'music', frame: 11, name: 'Cozy Notes', nameVi: 'Nốt Nhạc' },
  { id: 'rainbow', frame: 12, name: 'Rainbow', nameVi: 'Cầu Vồng' },
  { id: 'lantern', frame: 13, name: 'Tet Lantern', nameVi: 'Đèn Lồng Tết' },
  { id: 'yarn', frame: 14, name: 'Yarn Ball', nameVi: 'Cuộn Len' },
  { id: 'moon', frame: 15, name: 'Happy Moon', nameVi: 'Trăng Khuyết' },
];

export const PHOTO_FRAMES: readonly PhotoFrameDef[] = [
  {
    id: 'classic_cream',
    name: 'Classic Cream',
    nameVi: 'Polaroid Kem',
    matHex: 0xf7efe0,
    borderHex: 0x1c1420,
    accentHex: 0xc9a97c,
    captionColor: '#2c1e26',
    subColor: '#6b4d3e',
  },
  {
    id: 'pressed_sakura',
    name: 'Sakura Press',
    nameVi: 'Khung Anh Đào',
    matHex: 0xffe6f0,
    borderHex: 0x70344e,
    accentHex: 0xf29ec0,
    captionColor: '#4f1e35',
    subColor: '#8c4966',
  },
  {
    id: 'walnut_brass',
    name: 'Walnut Brass',
    nameVi: 'Gỗ Óc Chó',
    matHex: 0x3b251c,
    borderHex: 0x1c1420,
    accentHex: 0xffd54a,
    captionColor: '#ffe79e',
    subColor: '#d4b483',
  },
  {
    id: 'starlight_stamp',
    name: 'Starlight',
    nameVi: 'Tem Ánh Sao',
    matHex: 0x242245,
    borderHex: 0x120f24,
    accentHex: 0xffe484,
    captionColor: '#fff0b3',
    subColor: '#a8b4eb',
  },
  {
    id: 'sunset_postcard',
    name: 'Sunset Card',
    nameVi: 'Bưu Thiếp Chiều',
    matHex: 0xf7d5b0,
    borderHex: 0x5c2c24,
    accentHex: 0xd96b43,
    captionColor: '#451d1a',
    subColor: '#874534',
  },
];

export const PHOTO_FRAME_MAP: Record<PhotoFrameId, PhotoFrameDef> = Object.fromEntries(
  PHOTO_FRAMES.map((f) => [f.id, f]),
) as Record<PhotoFrameId, PhotoFrameDef>;

export const PHOTO_FILTERS: readonly PhotoFilterDef[] = [
  { id: 'natural', name: 'Natural', nameVi: 'Tự Nhiên', tintHex: 0x000000, tintAlpha: 0 },
  { id: 'sepia', name: 'Warm Sepia', nameVi: 'Nâu Cổ Điển', tintHex: 0x8c5a2b, tintAlpha: 0.2 },
  { id: 'twilight', name: 'Twilight', nameVi: 'Chạng Vạng', tintHex: 0x2e3570, tintAlpha: 0.22 },
  { id: 'pastel', name: 'Sakura Soft', nameVi: 'Phấn Hồng', tintHex: 0xffb8d4, tintAlpha: 0.14 },
];

export const PHOTO_FILTER_MAP: Record<PhotoFilterId, PhotoFilterDef> = Object.fromEntries(
  PHOTO_FILTERS.map((f) => [f.id, f]),
) as Record<PhotoFilterId, PhotoFilterDef>;

export const PRESET_CAPTIONS: readonly { en: string; vi: string }[] = [
  { en: 'SUNNY MEADOW NAP', vi: 'GIẤC NGỦ VƯỜN NẮNG' },
  { en: 'FOR THE SARDINES!', vi: 'VÌ CÁ MÒI THÂN YÊU!' },
  { en: 'PURR-FECT DAY ★', vi: 'NGÀY TUYỆT VỜI ★' },
  { en: 'COZY WHISKERS ♥', vi: 'RIA MÈO ẤM ÁP ♥' },
  { en: 'BEST SQUAD EVER!', vi: 'BIỆT ĐỘI MÈO ĐỈNH!' },
];

const FRAME_IDS = new Set<string>(PHOTO_FRAMES.map((f) => f.id));
const FILTER_IDS = new Set<string>(PHOTO_FILTERS.map((f) => f.id));

export function createDefaultScrapbookState(): ScrapbookSaveState {
  return {
    entries: [],
    totalSnapshots: 0,
    lastFrame: 'classic_cream',
    lastFilter: 'natural',
  };
}

export function clampStickerPos(x: number, y: number): { x: number; y: number } {
  const sx = Number.isFinite(x) ? x : 240;
  const sy = Number.isFinite(y) ? y : 120;
  return {
    x: Math.round(Math.max(24, Math.min(456, sx))),
    y: Math.round(Math.max(20, Math.min(220, sy))),
  };
}

export function sanitizeScrapbookState(raw: unknown): ScrapbookSaveState {
  const def = createDefaultScrapbookState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;
  const lastFrame: PhotoFrameId =
    typeof r.lastFrame === 'string' && FRAME_IDS.has(r.lastFrame)
      ? (r.lastFrame as PhotoFrameId)
      : 'classic_cream';
  const lastFilter: PhotoFilterId =
    typeof r.lastFilter === 'string' && FILTER_IDS.has(r.lastFilter)
      ? (r.lastFilter as PhotoFilterId)
      : 'natural';

  const entries: ScrapbookEntry[] = [];
  const seen = new Set<string>();
  if (Array.isArray(r.entries)) {
    for (const item of r.entries) {
      if (entries.length >= MAX_SCRAPBOOK_PHOTOS) break;
      if (!item || typeof item !== 'object') continue;
      const e = item as Record<string, unknown>;
      const id = typeof e.id === 'string' && e.id.length > 0 ? e.id : `snap_${entries.length + 1}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const rawUrl = typeof e.thumbDataUrl === 'string' ? e.thumbDataUrl : '';
      const validUrl =
        rawUrl.startsWith('data:image/') && rawUrl.length <= MAX_THUMB_CHARS ? rawUrl : '';
      entries.push({
        id,
        createdAt: typeof e.createdAt === 'string' && e.createdAt.length > 0 ? e.createdAt.slice(0, 24) : '2026-12-05',
        scene: e.scene === 'cottage' ? 'cottage' : 'garden',
        zoneLabel: typeof e.zoneLabel === 'string' ? e.zoneLabel.slice(0, 18) : 'MEADOW',
        caption: typeof e.caption === 'string' ? e.caption.slice(0, 28) : 'PURR-FECT DAY ★',
        frameId: typeof e.frameId === 'string' && FRAME_IDS.has(e.frameId) ? (e.frameId as PhotoFrameId) : 'classic_cream',
        filterId: typeof e.filterId === 'string' && FILTER_IDS.has(e.filterId) ? (e.filterId as PhotoFilterId) : 'natural',
        stickerCount:
          typeof e.stickerCount === 'number' && Number.isFinite(e.stickerCount) && e.stickerCount >= 0
            ? Math.min(MAX_PLACED_STICKERS, Math.floor(e.stickerCount))
            : 0,
        pinned: Boolean(e.pinned),
        thumbDataUrl: validUrl,
      });
    }
  }
  const totalSnapshots =
    typeof r.totalSnapshots === 'number' && Number.isFinite(r.totalSnapshots) && r.totalSnapshots >= 0
      ? Math.max(entries.length, Math.floor(r.totalSnapshots))
      : entries.length;
  return { entries, totalSnapshots, lastFrame, lastFilter };
}

/**
 * Adds a new snapshot to the album, enforcing the 12-photo quota while sparing pinned favorites first.
 */
export function addScrapbookEntry(
  save: ScrapbookSaveState,
  entry: Omit<ScrapbookEntry, 'id' | 'pinned'>,
): ScrapbookEntry {
  const safeThumb =
    entry.thumbDataUrl.startsWith('data:image/') && entry.thumbDataUrl.length <= MAX_THUMB_CHARS
      ? entry.thumbDataUrl
      : '';
  const created: ScrapbookEntry = {
    ...entry,
    caption: entry.caption.slice(0, 28),
    zoneLabel: entry.zoneLabel.slice(0, 18),
    stickerCount: Math.max(0, Math.min(MAX_PLACED_STICKERS, Math.floor(entry.stickerCount))),
    thumbDataUrl: safeThumb,
    id: `snap_${Date.now().toString(36)}_${save.totalSnapshots + 1}`,
    pinned: false,
  };
  save.totalSnapshots += 1;
  save.lastFrame = created.frameId;
  save.lastFilter = created.filterId;
  save.entries.unshift(created);

  while (save.entries.length > MAX_SCRAPBOOK_PHOTOS) {
    // Evict oldest unpinned entry first; fall back to oldest entry if all 13 are pinned
    let evictIdx = -1;
    for (let i = save.entries.length - 1; i >= 0; i--) {
      if (!save.entries[i].pinned) {
        evictIdx = i;
        break;
      }
    }
    save.entries.splice(evictIdx >= 0 ? evictIdx : save.entries.length - 1, 1);
  }
  return created;
}

export function toggleScrapbookPin(save: ScrapbookSaveState, id: string): boolean | null {
  const item = save.entries.find((e) => e.id === id);
  if (!item) return null;
  item.pinned = !item.pinned;
  return item.pinned;
}

export function deleteScrapbookEntry(save: ScrapbookSaveState, id: string): boolean {
  const idx = save.entries.findIndex((e) => e.id === id);
  if (idx < 0) return false;
  save.entries.splice(idx, 1);
  return true;
}
