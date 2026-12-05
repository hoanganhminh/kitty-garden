import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { t, type Lang } from '../data/i18n.ts';
import { VIEW_H, VIEW_W } from '../systems/cameraZoom.ts';
import {
  MAX_PLACED_STICKERS,
  MAX_SCRAPBOOK_PHOTOS,
  PHOTO_FILTERS,
  PHOTO_FILTER_MAP,
  PHOTO_FRAMES,
  PHOTO_FRAME_MAP,
  PHOTO_STICKERS,
  PRESET_CAPTIONS,
  clampStickerPos,
  type PhotoFilterDef,
  type PhotoFilterId,
  type PhotoFrameDef,
  type PhotoFrameId,
  type PlacedSticker,
  type ScrapbookEntry,
} from '../systems/scrapbook.ts';
import { store } from '../systems/store.ts';
import {
  drawWoodPanel,
  fitPixelText,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
  setAchievementToastsVisible,
} from './PixelUi.ts';

export interface PhotoStudioCallbacks {
  sceneKind: 'garden' | 'cottage';
  getZoneLabel: () => string;
  getMetaStamp: () => string;
  onMount?: (root: Phaser.GameObjects.Container) => void;
  onExit: () => void;
}

const STUDIO_DEPTH = 955;
const ALBUM_DEPTH = 975;

// Inner photo aperture inside the 480x270 virtual Polaroid frame
const APERTURE_X = 10;
const APERTURE_Y = 8;
const APERTURE_W = 460;
const APERTURE_H = 220;
const MAT_TOP_Y = APERTURE_Y + APERTURE_H; // 228
const MAT_H = VIEW_H - MAT_TOP_Y; // 42

// Floating sticker strip tray (8 per page x 2 pages = 16 photo_stickers)
const STICKERS_PER_PAGE = 8;
const STICKER_PAGE_COUNT = Math.max(1, Math.ceil(PHOTO_STICKERS.length / STICKERS_PER_PAGE));

// Scrapbook corkboard modal geometry (420x212 centered at (30, 29))
const ALBUM_X = 30;
const ALBUM_Y = 29;
const ALBUM_W = 420;
const ALBUM_H = 212;
const ALBUM_COLS = 3;
const ALBUM_ROWS = 2;
const ALBUM_PER_PAGE = ALBUM_COLS * ALBUM_ROWS; // 6
const ALBUM_MAX_PAGES = Math.max(1, Math.ceil(MAX_SCRAPBOOK_PHOTOS / ALBUM_PER_PAGE)); // 2
const CARD_W = 124;
const CARD_H = 71;
const THUMB_W = 76;
const THUMB_H = 42;

// Exported thumbnail compression targets (< 38 KB, strictly under MAX_THUMB_CHARS = 42000)
const THUMB_EXPORT_W = 160;
const THUMB_EXPORT_H = 90;
const MAX_EXPORT_DATA_URL_CHARS = 37800;

// Pleasant perimeter drop slots so newly tapped stickers frame the center hero without stacking
const STICKER_DROP_RING: readonly { x: number; y: number }[] = [
  { x: 52, y: 92 },
  { x: 428, y: 92 },
  { x: 52, y: 196 },
  { x: 428, y: 196 },
  { x: 108, y: 86 },
  { x: 372, y: 86 },
  { x: 108, y: 200 },
  { x: 372, y: 200 },
  { x: 40, y: 144 },
  { x: 440, y: 144 },
  { x: 168, y: 84 },
  { x: 312, y: 84 },
  { x: 168, y: 202 },
  { x: 312, y: 202 },
  { x: 86, y: 144 },
  { x: 394, y: 144 },
];

const DARK_MAT_FRAMES = new Set<PhotoFrameId>(['walnut_brass', 'starlight_stamp']);

function clampTextWidth(
  bt: Phaser.GameObjects.BitmapText,
  maxWidthPx: number,
): Phaser.GameObjects.BitmapText {
  fitPixelText(bt, maxWidthPx);
  if (maxWidthPx <= 0) return bt;
  const full = bt.text;
  if (bt.getTextBounds(false).local.width <= maxWidthPx) return bt;
  let end = full.length - 1;
  while (end > 1) {
    bt.setText(`${full.slice(0, end).trimEnd()}..`);
    if (bt.getTextBounds(false).local.width <= maxWidthPx) return bt;
    end -= 1;
  }
  return bt;
}

function getIsoDateStamp(): string {
  try {
    return new Date().toISOString().slice(0, 10);
  } catch {
    return '2026-12-05';
  }
}

function formatShortDate(raw: string): string {
  const clean = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(clean)) {
    return clean.slice(5, 10);
  }
  return clean.slice(0, 10) || '12-05';
}

function getStickerFrameById(id: string): number {
  const found = PHOTO_STICKERS.find((s) => s.id === id);
  return found ? found.frame : 0;
}

function drawTinySakuraBlossom(g: Phaser.GameObjects.Graphics, cx: number, cy: number): void {
  const x = Math.round(cx);
  const y = Math.round(cy);
  // Subtle plum petal shadow
  g.fillStyle(0xb5597d, 0.9);
  g.fillRect(x - 1, y + 2, 3, 1);
  // 4 crisp cross petals + tiny diagonal fill
  g.fillStyle(0xf28db8, 1);
  g.fillRect(x - 1, y - 2, 3, 2);
  g.fillRect(x - 1, y + 1, 3, 1);
  g.fillRect(x - 2, y - 1, 2, 2);
  g.fillRect(x + 1, y - 1, 2, 2);
  // Highlight flecks
  g.fillStyle(0xfff5fa, 1);
  g.fillRect(x, y - 2, 1, 1);
  g.fillRect(x - 2, y - 1, 1, 1);
  // Warm golden stamen dot
  g.fillStyle(0xffd966, 1);
  g.fillRect(x, y, 1, 1);
}

function drawTinyGoldStar(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  big = false,
): void {
  const x = Math.round(cx);
  const y = Math.round(cy);
  g.fillStyle(0xffe484, 1);
  if (big) {
    g.fillRect(x, y - 2, 1, 5);
    g.fillRect(x - 2, y, 5, 1);
    g.fillStyle(0xfff9db, 1);
    g.fillRect(x, y, 1, 1);
  } else {
    g.fillRect(x, y - 1, 1, 3);
    g.fillRect(x - 1, y, 3, 1);
    g.fillStyle(0xfff9db, 1);
    g.fillRect(x, y, 1, 1);
  }
}

function drawBrassRivet(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  g.fillStyle(0x1c1420, 1);
  g.fillRect(rx, ry, 4, 4);
  g.fillStyle(0xc98f26, 1);
  g.fillRect(rx + 1, ry + 1, 2, 2);
  g.fillStyle(0xfff0a8, 1);
  g.fillRect(rx + 1, ry + 1, 1, 1);
}

function downscaleImageToDataUrl(img: HTMLImageElement): string {
  try {
    if (typeof document === 'undefined') return '';
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_EXPORT_W;
    canvas.height = THUMB_EXPORT_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#1c1420';
    ctx.fillRect(0, 0, THUMB_EXPORT_W, THUMB_EXPORT_H);
    ctx.drawImage(img, 0, 0, THUMB_EXPORT_W, THUMB_EXPORT_H);

    // Try progressive JPEG qualities first for tiny, crisp localStorage thumbnails (< 38 KB)
    for (const q of [0.8, 0.65, 0.5, 0.36]) {
      const jpg = canvas.toDataURL('image/jpeg', q);
      if (jpg.startsWith('data:image/') && jpg.length <= MAX_EXPORT_DATA_URL_CHARS) {
        return jpg;
      }
    }
    const png = canvas.toDataURL('image/png');
    if (png.startsWith('data:image/') && png.length <= MAX_EXPORT_DATA_URL_CHARS) {
      return png;
    }
  } catch {
    // Graceful fallback in headless or restricted canvas contexts
  }
  return '';
}

function drawPostcardPlaceholder(
  g: Phaser.GameObjects.Graphics,
  sceneKind: 'garden' | 'cottage',
  filterDef: PhotoFilterDef,
  w: number,
  h: number,
): void {
  if (sceneKind === 'cottage') {
    // Warm cottage wood interior vignette
    g.fillStyle(0x5a392a, 1);
    g.fillRect(0, 0, w, Math.round(h * 0.58));
    g.fillStyle(0x6d4734, 1);
    for (let x = 0; x < w; x += 8) {
      g.fillRect(x, 0, 1, Math.round(h * 0.58));
    }
    // Wood baseboard & warm plank floor
    g.fillStyle(0x3a231c, 1);
    g.fillRect(0, Math.round(h * 0.58), w, 2);
    g.fillStyle(0x7c5032, 1);
    g.fillRect(0, Math.round(h * 0.62), w, h - Math.round(h * 0.62));
    g.fillStyle(0x664028, 1);
    g.fillRect(0, Math.round(h * 0.78), w, 1);
    g.fillRect(0, Math.round(h * 0.91), w, 1);
    // Glowing sunset bay window
    g.fillStyle(0x331f1a, 1);
    g.fillRect(24, 5, 30, 17);
    g.fillStyle(0xd97d54, 1);
    g.fillRect(26, 7, 26, 6);
    g.fillStyle(0xf7c97e, 1);
    g.fillRect(26, 13, 26, 7);
    g.fillStyle(0xf2e4cc, 1);
    g.fillRect(38, 7, 2, 13);
    g.fillRect(25, 20, 28, 2);
    // Soft hearth glow on left via concentric circles
    g.fillStyle(0xffb84d, 0.14);
    g.fillCircle(12, 23, 10);
    g.fillStyle(0xffd570, 0.22);
    g.fillCircle(12, 23, 5);
    g.fillStyle(0xff9f40, 0.9);
    g.fillCircle(12, 24, 2);
    // Cozy woven rug
    g.fillStyle(0x9e3f46, 1);
    g.fillRect(20, 31, 38, 9);
    g.fillStyle(0xe8be6b, 1);
    g.fillRect(22, 33, 34, 5);
    g.fillStyle(0xb55057, 1);
    g.fillRect(24, 34, 30, 3);
  } else {
    // Cozy sunset meadow + koi pond vignette
    g.fillStyle(0x413c6e, 1);
    g.fillRect(0, 0, w, 7);
    g.fillStyle(0x8c506b, 1);
    g.fillRect(0, 7, w, 6);
    g.fillStyle(0xe68a5c, 1);
    g.fillRect(0, 13, w, 6);
    g.fillStyle(0xf7cc82, 1);
    g.fillRect(0, 19, w, 5);
    // Concentric sunset sun glow
    g.fillStyle(0xffe89e, 0.24);
    g.fillCircle(58, 17, 10);
    g.fillStyle(0xfff2ba, 0.4);
    g.fillCircle(58, 17, 6);
    g.fillStyle(0xfff9db, 1);
    g.fillCircle(58, 17, 3);
    // Distant woodland silhouette hills
    g.fillStyle(0x3f5e4b, 1);
    g.fillCircle(16, 26, 14);
    g.fillCircle(42, 27, 16);
    g.fillCircle(70, 26, 13);
    // Lush olive meadow
    g.fillStyle(0x5b8248, 1);
    g.fillRect(0, 23, w, h - 23);
    g.fillStyle(0x6e9854, 1);
    g.fillRect(0, 23, w, 3);
    // Tiny teal koi pond
    g.fillStyle(0x285f6b, 1);
    g.fillEllipse(44, 36, 36, 11);
    g.fillStyle(0x3b8491, 1);
    g.fillEllipse(43, 35, 28, 7);
    g.fillStyle(0xffe6a6, 0.7);
    g.fillRect(48, 34, 6, 1);
    g.fillRect(36, 36, 4, 1);
  }

  // Tiny charming cat-head silhouette peeking in bottom-left
  g.fillStyle(0x261a24, 0.85);
  g.fillRect(10, 31, 8, 7);
  g.fillTriangle(10, 31, 12, 28, 13, 31);
  g.fillTriangle(15, 31, 16, 28, 18, 31);
  g.fillStyle(0xf5a64a, 1);
  g.fillRect(11, 32, 6, 5);
  g.fillStyle(0x261a24, 1);
  g.fillRect(12, 34, 1, 1);
  g.fillRect(15, 34, 1, 1);

  if (filterDef.tintAlpha > 0) {
    g.fillStyle(filterDef.tintHex, filterDef.tintAlpha);
    g.fillRect(0, 0, w, h);
  }
}

function drawThemedPolaroidFrame(
  g: Phaser.GameObjects.Graphics,
  def: PhotoFrameDef,
): void {
  g.clear();

  // Solid mat surrounding aperture (10..470, 8..228)
  g.fillStyle(def.matHex, 1);
  g.fillRect(0, 0, VIEW_W, APERTURE_Y); // top 0..8
  g.fillRect(0, APERTURE_Y, APERTURE_X, APERTURE_H); // left 0..10
  g.fillRect(APERTURE_X + APERTURE_W, APERTURE_Y, VIEW_W - (APERTURE_X + APERTURE_W), APERTURE_H); // right 470..480
  g.fillRect(0, MAT_TOP_Y, VIEW_W, MAT_H); // bottom chin 228..270

  // Per-theme base surface detail before aperture edge & corner ornaments
  if (def.id === 'classic_cream') {
    g.fillStyle(0xfffaf0, 0.9);
    g.fillRect(1, MAT_TOP_Y + 1, VIEW_W - 2, 1);
    g.fillStyle(0xe5d6bc, 1);
    g.fillRect(1, VIEW_H - 3, VIEW_W - 2, 2);
    g.fillStyle(def.accentHex, 0.5);
    g.fillRect(18, 250, VIEW_W - 36, 1);
  } else if (def.id === 'pressed_sakura') {
    // Soft blush rim sheen + stitched lace border in bottom mat
    g.fillStyle(0xfff3f8, 0.95);
    g.fillRect(1, MAT_TOP_Y + 1, VIEW_W - 2, 1);
    g.fillStyle(0xfad2e3, 1);
    g.fillRect(1, VIEW_H - 3, VIEW_W - 2, 2);
    g.fillStyle(def.accentHex, 0.85);
    for (let x = 14; x < VIEW_W - 14; x += 6) {
      g.fillRect(x, MAT_TOP_Y + 3, 3, 1);
      g.fillRect(x, VIEW_H - 5, 3, 1);
    }
    g.fillStyle(0xf29ec0, 0.45);
    g.fillRect(18, 250, VIEW_W - 36, 1);
  } else if (def.id === 'walnut_brass') {
    // Subtle handcrafted horizontal pixel wood grain on mat
    g.fillStyle(0x4a2f24, 0.72);
    g.fillRect(2, 232, VIEW_W - 4, 2);
    g.fillRect(2, 241, VIEW_W - 4, 1);
    g.fillRect(2, 253, VIEW_W - 4, 2);
    g.fillRect(2, 263, VIEW_W - 4, 1);
    g.fillStyle(0x2c1a14, 0.7);
    g.fillRect(2, 237, VIEW_W - 4, 1);
    g.fillRect(2, 248, VIEW_W - 4, 1);
    g.fillRect(2, 259, VIEW_W - 4, 1);
    // Double brass inlay hairline around outer frame
    g.fillStyle(0xb5802d, 1);
    g.fillRect(2, 2, VIEW_W - 4, 1);
    g.fillRect(2, VIEW_H - 3, VIEW_W - 4, 1);
    g.fillRect(2, 2, 1, VIEW_H - 4);
    g.fillRect(VIEW_W - 3, 2, 1, VIEW_H - 4);
    g.fillStyle(def.accentHex, 0.85);
    g.fillRect(3, 2, VIEW_W - 6, 1);
    g.fillRect(18, 250, VIEW_W - 36, 1);
  } else if (def.id === 'starlight_stamp') {
    // Inner twilight-blue wash band + tiny dotted postage perforation line
    g.fillStyle(0x2d2b57, 0.75);
    g.fillRect(4, MAT_TOP_Y + 2, VIEW_W - 8, MAT_H - 6);
    g.fillStyle(0x7c88c4, 0.65);
    for (let x = 14; x < VIEW_W - 14; x += 5) {
      g.fillRect(x, MAT_TOP_Y + 3, 2, 1);
      g.fillRect(x, VIEW_H - 5, 2, 1);
    }
    // Subtle vintage wavy pixel postmark cancel lines near lower-right mat
    g.fillStyle(0x525b91, 0.55);
    for (let row = 0; row < 3; row++) {
      const baseY = 236 + row * 4;
      for (let dx = 0; dx < 38; dx += 2) {
        const wy = baseY + (Math.floor(dx / 4) % 2 === 0 ? 0 : 1);
        g.fillRect(262 + dx, wy, 2, 1);
      }
    }
    g.lineStyle(1, 0x5d67a1, 0.45);
    g.strokeCircle(254, 241, 6);
  } else if (def.id === 'sunset_postcard') {
    // Vintage warm paper bevel + alternating airmail coral/cream/teal stripe trim
    g.fillStyle(0xffe9cf, 0.85);
    g.fillRect(1, MAT_TOP_Y + 1, VIEW_W - 2, 1);
    const stripeColors = [0xd96b43, 0xfff1d9, 0x3b6978, 0xfff1d9];
    let idx = 0;
    for (let x = 1; x < VIEW_W - 1; x += 8) {
      const segW = Math.min(8, VIEW_W - 1 - x);
      const col = stripeColors[idx % stripeColors.length];
      g.fillStyle(col, 1);
      g.fillRect(x, 1, segW, 3);
      g.fillRect(x, VIEW_H - 4, segW, 3);
      idx += 1;
    }
    for (let y = 4; y < VIEW_H - 4; y += 8) {
      const segH = Math.min(8, VIEW_H - 4 - y);
      const col = stripeColors[idx % stripeColors.length];
      g.fillStyle(col, 1);
      g.fillRect(1, y, 3, segH);
      g.fillRect(VIEW_W - 4, y, 3, segH);
      idx += 1;
    }
    // Crisp dark rule separating postcard caption from right stamp
    g.fillStyle(def.accentHex, 0.65);
    g.fillRect(18, 250, VIEW_W - 36, 1);
    g.fillStyle(0x874534, 0.55);
    g.fillRect(256, 234, 1, 29);
  }

  // Subtle recessed inner drop-shadow along top & left of photo aperture
  g.fillStyle(0x120c16, 0.22);
  g.fillRect(APERTURE_X, APERTURE_Y, APERTURE_W, 1);
  g.fillRect(APERTURE_X, APERTURE_Y, 1, APERTURE_H);

  // Inner accent bevel framing aperture
  g.fillStyle(def.accentHex, 1);
  g.fillRect(APERTURE_X - 2, APERTURE_Y - 2, APERTURE_W + 4, 1);
  g.fillRect(APERTURE_X - 2, APERTURE_Y + APERTURE_H + 1, APERTURE_W + 4, 1);
  g.fillRect(APERTURE_X - 2, APERTURE_Y - 2, 1, APERTURE_H + 4);
  g.fillRect(APERTURE_X + APERTURE_W + 1, APERTURE_Y - 2, 1, APERTURE_H + 4);

  // Crisp 1px inner ink border right around aperture
  g.fillStyle(def.borderHex, 1);
  g.fillRect(APERTURE_X - 1, APERTURE_Y - 1, APERTURE_W + 2, 1);
  g.fillRect(APERTURE_X - 1, APERTURE_Y + APERTURE_H, APERTURE_W + 2, 1);
  g.fillRect(APERTURE_X - 1, APERTURE_Y - 1, 1, APERTURE_H + 2);
  g.fillRect(APERTURE_X + APERTURE_W, APERTURE_Y - 1, 1, APERTURE_H + 2);

  // Outer 1px crisp border on canvas perimeter
  g.fillStyle(def.borderHex, 1);
  g.fillRect(0, 0, VIEW_W, 1);
  g.fillRect(0, VIEW_H - 1, VIEW_W, 1);
  g.fillRect(0, 0, 1, VIEW_H);
  g.fillRect(VIEW_W - 1, 0, 1, VIEW_H);

  // Per-theme signature corner ornaments
  if (def.id === 'classic_cream') {
    // Classic walnut corner photo-mount tabs + gold pin flecks
    g.fillStyle(0x6b452e, 0.92);
    g.fillTriangle(APERTURE_X, APERTURE_Y, APERTURE_X + 10, APERTURE_Y, APERTURE_X, APERTURE_Y + 10);
    g.fillTriangle(APERTURE_X + APERTURE_W, APERTURE_Y, APERTURE_X + APERTURE_W - 10, APERTURE_Y, APERTURE_X + APERTURE_W, APERTURE_Y + 10);
    g.fillTriangle(APERTURE_X, MAT_TOP_Y, APERTURE_X + 10, MAT_TOP_Y, APERTURE_X, MAT_TOP_Y - 10);
    g.fillTriangle(APERTURE_X + APERTURE_W, MAT_TOP_Y, APERTURE_X + APERTURE_W - 10, MAT_TOP_Y, APERTURE_X + APERTURE_W, MAT_TOP_Y - 10);
    g.fillStyle(0xebd07a, 0.95);
    g.fillRect(APERTURE_X + 1, APERTURE_Y + 1, 2, 2);
    g.fillRect(APERTURE_X + APERTURE_W - 3, APERTURE_Y + 1, 2, 2);
    g.fillRect(APERTURE_X + 1, MAT_TOP_Y - 3, 2, 2);
    g.fillRect(APERTURE_X + APERTURE_W - 3, MAT_TOP_Y - 3, 2, 2);
  } else if (def.id === 'pressed_sakura') {
    // Delicate spring leaf accents behind bottom corner blossoms
    g.fillStyle(0x6ca36d, 1);
    g.fillRect(10, 260, 4, 2);
    g.fillRect(5, 255, 2, 4);
    g.fillRect(VIEW_W - 14, 260, 4, 2);
    g.fillRect(VIEW_W - 7, 255, 2, 4);
    // Tiny corner pixel sakura petals / blossoms
    drawTinySakuraBlossom(g, 5, 4);
    drawTinySakuraBlossom(g, VIEW_W - 6, 4);
    drawTinySakuraBlossom(g, 8, 261);
    drawTinySakuraBlossom(g, VIEW_W - 9, 261);
    drawTinySakuraBlossom(g, 8, 234);
    drawTinySakuraBlossom(g, VIEW_W - 9, 234);
    // Soft drifting pressed petals on side mats
    const sidePetals: readonly [number, number][] = [
      [4, 48],
      [5, 118],
      [4, 184],
      [VIEW_W - 6, 62],
      [VIEW_W - 5, 136],
      [VIEW_W - 6, 198],
    ];
    for (const [px, py] of sidePetals) {
      g.fillStyle(0xf28db8, 1);
      g.fillRect(px, py, 2, 3);
      g.fillStyle(0xfff5fa, 1);
      g.fillRect(px, py, 1, 1);
    }
    // Delicate inner aperture corner petal buds
    g.fillStyle(0xf59ec3, 0.95);
    g.fillRect(APERTURE_X + 1, APERTURE_Y + 1, 3, 2);
    g.fillRect(APERTURE_X + 1, APERTURE_Y + 3, 2, 1);
    g.fillRect(APERTURE_X + APERTURE_W - 4, APERTURE_Y + 1, 3, 2);
    g.fillRect(APERTURE_X + APERTURE_W - 3, APERTURE_Y + 3, 2, 1);
    g.fillRect(APERTURE_X + 1, MAT_TOP_Y - 3, 3, 2);
    g.fillRect(APERTURE_X + APERTURE_W - 4, MAT_TOP_Y - 3, 3, 2);
  } else if (def.id === 'walnut_brass') {
    // Corner L-brackets + 3D pixel brass rivets
    g.fillStyle(0xd99e2b, 1);
    // Top-left & top-right brackets
    g.fillRect(1, 1, 14, 2);
    g.fillRect(1, 1, 2, 14);
    g.fillRect(VIEW_W - 15, 1, 14, 2);
    g.fillRect(VIEW_W - 3, 1, 2, 14);
    // Bottom-left & bottom-right brackets
    g.fillRect(1, VIEW_H - 3, 14, 2);
    g.fillRect(1, VIEW_H - 15, 2, 14);
    g.fillRect(VIEW_W - 15, VIEW_H - 3, 14, 2);
    g.fillRect(VIEW_W - 3, VIEW_H - 15, 2, 14);
    // Domed brass rivets in all 4 outer corners & side midpoints
    drawBrassRivet(g, 3, 3);
    drawBrassRivet(g, VIEW_W - 7, 3);
    drawBrassRivet(g, 3, VIEW_H - 7);
    drawBrassRivet(g, VIEW_W - 7, VIEW_H - 7);
    drawBrassRivet(g, 3, 116);
    drawBrassRivet(g, VIEW_W - 7, 116);
    drawBrassRivet(g, 3, 232);
    drawBrassRivet(g, VIEW_W - 7, 232);
  } else if (def.id === 'starlight_stamp') {
    // Perforated postage stamp teeth around ALL 4 outer edges
    g.fillStyle(0x120f24, 1);
    for (let x = 6; x < VIEW_W - 4; x += 10) {
      g.fillRect(x, 0, 4, 2);
      g.fillRect(x + 1, 2, 2, 1);
      g.fillRect(x, VIEW_H - 2, 4, 2);
      g.fillRect(x + 1, VIEW_H - 3, 2, 1);
    }
    for (let y = 6; y < VIEW_H - 4; y += 10) {
      g.fillRect(0, y, 2, 4);
      g.fillRect(2, y + 1, 1, 2);
      g.fillRect(VIEW_W - 2, y, 2, 4);
      g.fillRect(VIEW_W - 3, y + 1, 1, 2);
    }
    // Tiny twinkling gold pixel stars in corners, side rails & bottom mat
    drawTinyGoldStar(g, 6, 238, true);
    drawTinyGoldStar(g, VIEW_W - 7, 238, true);
    drawTinyGoldStar(g, 11, 260, false);
    drawTinyGoldStar(g, VIEW_W - 12, 260, false);
    drawTinyGoldStar(g, 5, 42, false);
    drawTinyGoldStar(g, 5, 118, true);
    drawTinyGoldStar(g, 5, 192, false);
    drawTinyGoldStar(g, VIEW_W - 6, 56, false);
    drawTinyGoldStar(g, VIEW_W - 6, 132, true);
    drawTinyGoldStar(g, VIEW_W - 6, 200, false);
    // Tiny lavender starlight specks
    g.fillStyle(0xa8b4eb, 0.9);
    g.fillRect(6, 80, 1, 1);
    g.fillRect(4, 156, 1, 1);
    g.fillRect(VIEW_W - 5, 94, 1, 1);
    g.fillRect(VIEW_W - 6, 168, 1, 1);
    g.fillRect(240, 236, 1, 1);
    g.fillRect(246, 257, 1, 1);
  } else if (def.id === 'sunset_postcard') {
    // Corner diagonal accent badges inside aperture corners
    g.fillStyle(0xd96b43, 0.95);
    g.fillRect(4, 4, 4, 4);
    g.fillRect(VIEW_W - 8, 4, 4, 4);
    g.fillRect(4, VIEW_H - 8, 4, 4);
    g.fillRect(VIEW_W - 8, VIEW_H - 8, 4, 4);
    g.fillStyle(0x3b6978, 1);
    g.fillRect(5, 5, 2, 2);
    g.fillRect(VIEW_W - 7, 5, 2, 2);
    g.fillRect(5, VIEW_H - 7, 2, 2);
    g.fillRect(VIEW_W - 7, VIEW_H - 7, 2, 2);
    // Tiny stamped sunset crest centered above mat divider
    g.fillStyle(0xd96b43, 0.85);
    g.fillRect(253, 240, 7, 3);
    g.fillStyle(0xfff1d9, 0.95);
    g.fillRect(255, 241, 3, 2);
    g.fillStyle(0x3b6978, 0.9);
    g.fillRect(252, 244, 9, 1);
  }
}

function drawMiniCardFrame(
  g: Phaser.GameObjects.Graphics,
  def: PhotoFrameDef,
  w: number,
  h: number,
): void {
  // Drop shadow on corkboard
  g.fillStyle(0x28170f, 0.48);
  g.fillRect(2, 2, w, h);
  // Outer dark border
  g.fillStyle(def.borderHex, 1);
  g.fillRect(0, 0, w, h);
  // Themed mat interior
  g.fillStyle(def.matHex, 1);
  g.fillRect(1, 1, w - 2, h - 2);

  // Subtle signature mini trim
  if (def.id === 'pressed_sakura') {
    g.fillStyle(def.accentHex, 1);
    g.fillRect(2, h - 3, w - 4, 1);
    g.fillRect(2, 2, 2, 2);
    g.fillRect(w - 4, 2, 2, 2);
    g.fillRect(2, h - 4, 2, 2);
    g.fillRect(w - 4, h - 4, 2, 2);
  } else if (def.id === 'walnut_brass') {
    g.fillStyle(def.accentHex, 0.9);
    g.fillRect(2, 2, 2, 2);
    g.fillRect(w - 4, 2, 2, 2);
    g.fillRect(2, h - 4, 2, 2);
    g.fillRect(w - 4, h - 4, 2, 2);
    g.fillStyle(0xb5802d, 0.7);
    g.fillRect(4, 2, w - 8, 1);
    g.fillRect(4, h - 3, w - 8, 1);
  } else if (def.id === 'starlight_stamp') {
    g.fillStyle(0x120f24, 1);
    for (let x = 4; x < w - 4; x += 6) {
      g.fillRect(x, 0, 2, 1);
      g.fillRect(x, h - 1, 2, 1);
    }
    for (let y = 4; y < h - 4; y += 6) {
      g.fillRect(0, y, 1, 2);
      g.fillRect(w - 1, y, 1, 2);
    }
    g.fillStyle(def.accentHex, 1);
    g.fillRect(w - 4, 2, 1, 1);
    g.fillRect(2, h - 3, 1, 1);
  } else if (def.id === 'sunset_postcard') {
    const cols = [0xd96b43, 0xfff1d9, 0x3b6978];
    let i = 0;
    for (let x = 2; x < w - 2; x += 6) {
      g.fillStyle(cols[i % cols.length], 1);
      g.fillRect(x, 1, Math.min(5, w - 2 - x), 1);
      g.fillRect(x, h - 2, Math.min(5, w - 2 - x), 1);
      i += 1;
    }
  } else {
    // classic_cream subtle bottom shade
    g.fillStyle(0xe5d6bc, 1);
    g.fillRect(1, h - 2, w - 2, 1);
  }

  // Thumbnail bezel at (4, 4, THUMB_W, THUMB_H)
  g.fillStyle(def.accentHex, 0.9);
  g.fillRect(3, 3, THUMB_W + 2, THUMB_H + 2);
  g.fillStyle(def.borderHex, 1);
  g.fillRect(4, 4, THUMB_W, THUMB_H);
}

/**
 * Reusable **Photo Studio 2.0 & Scrapbook Album** controller (`depth = 955`).
 * Works seamlessly inside both `GardenScene` (dual-camera `uiCam` via `onMount`)
 * and `CottageScene` (single camera) on the `480x270` virtual pixel art canvas.
 */
export class PhotoStudioController {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: PhotoStudioCallbacks;

  private root: Phaser.GameObjects.Container | null = null;
  private filterGlaze: Phaser.GameObjects.Rectangle | null = null;
  private filterEdge: Phaser.GameObjects.Graphics | null = null;
  private frameGfx: Phaser.GameObjects.Graphics | null = null;
  private matTextLayer: Phaser.GameObjects.Container | null = null;
  private stickerLayer: Phaser.GameObjects.Container | null = null;
  private dragReticle: Phaser.GameObjects.Graphics | null = null;
  private toolbarLayer: Phaser.GameObjects.Container | null = null;
  private trayLayer: Phaser.GameObjects.Container | null = null;
  private toastLayer: Phaser.GameObjects.Container | null = null;
  private flashRect: Phaser.GameObjects.Rectangle | null = null;

  private albumRoot: Phaser.GameObjects.Container | null = null;
  private albumPage = 0;

  private frameId: PhotoFrameId = 'classic_cream';
  private filterId: PhotoFilterId = 'natural';
  private captionIdx = 0;
  private stickerTrayOpen = false;
  private stickerPage = 0;
  private placedStickers: PlacedSticker[] = [];
  private stickerNodes = new Map<number, Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform>();
  private nextStickerUid = 1;
  private dropCursor = 0;

  private capturing = false;
  private destroyed = false;
  private thumbKeys = new Set<string>();
  private activeTweens: Phaser.Tweens.Tween[] = [];
  private activeTimers: Phaser.Time.TimerEvent[] = [];

  private readonly handleSceneTeardown = (): void => {
    this.teardownVisuals(true);
  };

  constructor(scene: Phaser.Scene, callbacks: PhotoStudioCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneTeardown);
    this.scene.events.once(Phaser.Scenes.Events.DESTROY, this.handleSceneTeardown);
  }

  isOpen(): boolean {
    return this.root !== null && this.root.active;
  }

  open(): void {
    if (this.destroyed || !this.scene.sys.isActive()) return;
    if (this.isOpen()) {
      this.refreshAllLayers();
      return;
    }

    // Load saved frame & filter preferences safely
    const savedFrame = store.state.scrapbook?.lastFrame;
    const savedFilter = store.state.scrapbook?.lastFilter;
    this.frameId = savedFrame && PHOTO_FRAME_MAP[savedFrame] ? savedFrame : 'classic_cream';
    this.filterId = savedFilter && PHOTO_FILTER_MAP[savedFilter] ? savedFilter : 'natural';
    this.stickerTrayOpen = false;
    this.stickerPage = 0;
    this.placedStickers = [];
    this.stickerNodes.clear();
    this.dropCursor = 0;
    this.capturing = false;

    setAchievementToastsVisible(this.scene, false);
    this.scene.input.mouse?.disableContextMenu();

    const s = this.scene;
    const root = s.add.container(0, 0).setDepth(STUDIO_DEPTH).setScrollFactor(0);
    this.root = root;

    // 1. Live color-grade filter glaze covering only inner aperture (10..470, 8..228)
    const glaze = s.add
      .rectangle(
        APERTURE_X + APERTURE_W / 2,
        APERTURE_Y + APERTURE_H / 2,
        APERTURE_W,
        APERTURE_H,
        0x000000,
        0,
      )
      .setOrigin(0.5);
    this.filterGlaze = glaze;
    const filterEdge = s.add.graphics();
    this.filterEdge = filterEdge;
    root.add([glaze, filterEdge]);

    // 2. Themed Polaroid / Postcard border & bottom mat
    const frameGfx = s.add.graphics();
    this.frameGfx = frameGfx;
    root.add(frameGfx);

    // Subtle pointer shield on bottom mat so stray mat clicks don't leak underneath
    const matShield = s.add
      .rectangle(VIEW_W / 2, MAT_TOP_Y + MAT_H / 2, VIEW_W, MAT_H, 0x000000, 0)
      .setInteractive();
    matShield.on(
      'pointerdown',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
      },
    );
    root.add(matShield);

    // 3. Bottom mat typography layer (caption + zone/meta/date stamp)
    const matTextLayer = s.add.container(0, 0);
    this.matTextLayer = matTextLayer;
    root.add(matTextLayer);

    // 4. Draggable, right-click-flippable sticker layer (above glaze & mat rim, below toolbar)
    const stickerLayer = s.add.container(0, 0);
    this.stickerLayer = stickerLayer;
    root.add(stickerLayer);

    // Dashed corner reticle shown only while actively dragging a sticker
    const dragReticle = s.add.graphics().setVisible(false);
    this.dragReticle = dragReticle;
    root.add(dragReticle);

    // 5. Compact top studio toolbar (y = 2..24, hidden during renderer.snapshot)
    const toolbarLayer = s.add.container(0, 0);
    this.toolbarLayer = toolbarLayer;
    root.add(toolbarLayer);

    // 6. Toggleable floating sticker strip tray (y = 28..60, hidden during renderer.snapshot)
    const trayLayer = s.add.container(0, 0).setVisible(false);
    this.trayLayer = trayLayer;
    root.add(trayLayer);

    // 7. Cozy feedback toast layer (hidden during renderer.snapshot)
    const toastLayer = s.add.container(0, 0);
    this.toastLayer = toastLayer;
    root.add(toastLayer);

    // 8. White shutter flash overlay (kept inside root so uiCam renders it!)
    const flashRect = s.add
      .rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0xfffdf2, 0)
      .setVisible(false);
    this.flashRect = flashRect;
    root.add(flashRect);

    this.refreshAllLayers();
    this.callbacks.onMount?.(root);
  }

  close(): void {
    if (!this.root && !this.albumRoot) {
      setAchievementToastsVisible(this.scene, true);
      return;
    }
    this.teardownVisuals(true);
  }

  /**
   * Configures a polished showcase shot: `pressed_sakura` frame, `pastel` filter,
   * 5 balanced corner stickers (`crown`, `stars`, `heart`, `sakura`, `sardine`)
   * leaving the center hero unobstructed, and opens the floating sticker tray (`1/2`).
   */
  demoDecoratedShot(): void {
    if (this.destroyed || !this.scene.sys.isActive()) return;
    if (!this.isOpen()) {
      this.open();
    }
    this.closeAlbum();

    this.frameId = 'pressed_sakura';
    this.filterId = 'pastel';
    this.captionIdx = 2; // PURR-FECT DAY ★ / NGÀY TUYỆT VỜI ★
    this.stickerTrayOpen = true;
    this.stickerPage = 0;

    // Clear existing stickers and stamp 5 crisp 1:1 corner stickers clear of tray (y<=60) & hero center
    this.clearStickers(false);
    const preset: readonly { id: string; x: number; y: number; flipX?: boolean }[] = [
      { id: 'crown', x: 36, y: 82 },
      { id: 'stars', x: 444, y: 82 },
      { id: 'heart', x: 406, y: 98 },
      { id: 'sakura', x: 36, y: 202 },
      { id: 'sardine', x: 442, y: 202, flipX: true },
    ];
    for (const item of preset) {
      const pos = clampStickerPos(item.x, item.y);
      const data: PlacedSticker = {
        uid: this.nextStickerUid++,
        frame: getStickerFrameById(item.id),
        x: pos.x,
        y: pos.y,
        flipX: Boolean(item.flipX),
      };
      this.placedStickers.push(data);
      this.mountStickerSprite(data, false);
    }

    this.refreshAllLayers();
    if (this.root) {
      this.callbacks.onMount?.(this.root);
    }
  }

  /**
   * Toggles the corkboard 2x3 paginated Scrapbook Album modal (`depth = 975`)
   * displaying up to 12 saved photos with PIN ★ and DEL X controls.
   */
  openAlbum(): void {
    if (this.destroyed || !this.scene.sys.isActive()) return;
    if (!this.isOpen()) {
      this.open();
      this.renderAlbum();
      return;
    }
    if (this.albumRoot?.active) {
      this.closeAlbum();
    } else {
      this.renderAlbum();
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneTeardown);
    this.scene.events.off(Phaser.Scenes.Events.DESTROY, this.handleSceneTeardown);
    this.teardownVisuals(true);
  }

  // ---------------------------------------------------------------------------
  // Internal Cleanup & Tracking
  // ---------------------------------------------------------------------------

  private trackTween(tw: Phaser.Tweens.Tween): Phaser.Tweens.Tween {
    this.activeTweens.push(tw);
    return tw;
  }

  private trackTimer(tm: Phaser.Time.TimerEvent): Phaser.Time.TimerEvent {
    this.activeTimers.push(tm);
    return tm;
  }

  private clearTweensAndTimers(): void {
    for (const tm of this.activeTimers) {
      try {
        tm.remove(false);
      } catch {
        // Ignore already-cleared timers
      }
    }
    this.activeTimers = [];
    for (const tw of this.activeTweens) {
      try {
        tw.stop();
        tw.remove();
      } catch {
        // Ignore already-cleared tweens
      }
    }
    this.activeTweens = [];
  }

  private freeAllThumbTextures(): void {
    for (const key of this.thumbKeys) {
      try {
        if (this.scene.textures?.exists(key)) {
          this.scene.textures.remove(key);
        }
      } catch {
        // Safe during scene shutdown/destroy
      }
    }
    this.thumbKeys.clear();
  }

  private freeThumbTexture(entryId: string): void {
    const key = `scrapbook_thumb_${entryId}`;
    this.thumbKeys.delete(key);
    try {
      if (this.scene.textures?.exists(key)) {
        this.scene.textures.remove(key);
      }
    } catch {
      // Safe no-op
    }
  }

  private closeAlbum(): void {
    if (this.albumRoot) {
      this.albumRoot.destroy(true);
      this.albumRoot = null;
    }
    this.freeAllThumbTextures();
  }

  private teardownVisuals(restoreToasts: boolean): void {
    this.capturing = false;
    this.clearTweensAndTimers();
    this.closeAlbum();

    if (this.root) {
      this.root.destroy(true);
      this.root = null;
    }
    this.filterGlaze = null;
    this.filterEdge = null;
    this.frameGfx = null;
    this.matTextLayer = null;
    this.stickerLayer = null;
    this.dragReticle = null;
    this.toolbarLayer = null;
    this.trayLayer = null;
    this.toastLayer = null;
    this.flashRect = null;
    this.stickerNodes.clear();

    if (restoreToasts) {
      try {
        setAchievementToastsVisible(this.scene, true);
      } catch {
        // Safe during final scene teardown
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Studio Layers (Filter, Frame, Bottom Mat, Toolbar, Sticker Tray)
  // ---------------------------------------------------------------------------

  private getLang(): Lang {
    return store.state.settings.lang === 'vi' ? 'vi' : 'en';
  }

  private refreshAllLayers(): void {
    this.renderFilter();
    this.renderFrame();
    this.renderMatText();
    this.renderToolbar();
    this.renderStickerTray();
  }

  private renderFilter(): void {
    if (!this.filterGlaze?.active || !this.filterEdge?.active) return;
    const def = PHOTO_FILTER_MAP[this.filterId] ?? PHOTO_FILTERS[0];
    this.filterEdge.clear();

    if (def.tintAlpha > 0) {
      this.filterGlaze.setFillStyle(def.tintHex, def.tintAlpha).setVisible(true);
      // Subtle 1px crisp film tint line hugging inside the aperture edge
      const rimHex =
        def.id === 'sepia' ? 0xdeb072 : def.id === 'twilight' ? 0x9aa9f2 : 0xffeef6;
      const rimAlpha = def.id === 'pastel' ? 0.36 : 0.3;
      this.filterEdge.fillStyle(rimHex, rimAlpha);
      this.filterEdge.fillRect(APERTURE_X + 1, APERTURE_Y + 1, APERTURE_W - 2, 1);
      this.filterEdge.fillRect(APERTURE_X + 1, MAT_TOP_Y - 2, APERTURE_W - 2, 1);
      this.filterEdge.fillRect(APERTURE_X + 1, APERTURE_Y + 1, 1, APERTURE_H - 2);
      this.filterEdge.fillRect(APERTURE_X + APERTURE_W - 2, APERTURE_Y + 1, 1, APERTURE_H - 2);
    } else {
      this.filterGlaze.setVisible(false);
    }
  }

  private renderFrame(): void {
    if (!this.frameGfx?.active) return;
    const def = PHOTO_FRAME_MAP[this.frameId] ?? PHOTO_FRAMES[0];
    drawThemedPolaroidFrame(this.frameGfx, def);
  }

  private getActiveCaption(lang: Lang): string {
    const cap = PRESET_CAPTIONS[this.captionIdx % PRESET_CAPTIONS.length] ?? PRESET_CAPTIONS[0];
    return lang === 'vi' ? cap.vi : cap.en;
  }

  private renderMatText(): void {
    if (!this.matTextLayer?.active) return;
    this.matTextLayer.removeAll(true);

    const s = this.scene;
    const lang = this.getLang();
    const frameDef = PHOTO_FRAME_MAP[this.frameId] ?? PHOTO_FRAMES[0];
    const filterDef = PHOTO_FILTER_MAP[this.filterId] ?? PHOTO_FILTERS[0];
    const fontKey = DARK_MAT_FRAMES.has(frameDef.id) ? 'pixel_sm_outline' : 'pixel_sm_plain';

    // Left-aligned Polaroid caption + studio signature
    const captionStr = this.getActiveCaption(lang);
    const captionBt = clampTextWidth(
      makePixelText(s, 18, 241, captionStr, {
        font: fontKey,
        size: 13,
        color: frameDef.captionColor,
        originX: 0,
        originY: 0.5,
      }),
      226,
    );

    const placeBrand =
      this.callbacks.sceneKind === 'cottage'
        ? lang === 'vi'
          ? 'NHÀ MÈO ẤM'
          : 'CAT COTTAGE'
        : 'KITTY GARDEN';
    const frameLabel = (lang === 'vi' ? frameDef.nameVi : frameDef.name).toUpperCase();
    const brandBt = clampTextWidth(
      makePixelText(s, 18, 257, `★ ${placeBrand} • ${frameLabel}`, {
        font: fontKey,
        size: 13,
        color: frameDef.subColor,
        originX: 0,
        originY: 0.5,
      }),
      226,
    );

    // Right-aligned zoneLabel • metaStamp + nostalgic date / filter stamp
    const zoneRaw = String(this.callbacks.getZoneLabel() || '').trim().toUpperCase();
    const metaRaw = String(this.callbacks.getMetaStamp() || '').trim().toUpperCase();
    const rightTopStr =
      zoneRaw && metaRaw ? `${zoneRaw} • ${metaRaw}` : zoneRaw || metaRaw || 'MEADOW';
    const rightTopBt = clampTextWidth(
      makePixelText(s, VIEW_W - 18, 241, rightTopStr, {
        font: fontKey,
        size: 13,
        color: frameDef.captionColor,
        originX: 1,
        originY: 0.5,
        align: 'right',
      }),
      196,
    );

    const filterLabel = (lang === 'vi' ? filterDef.nameVi : filterDef.name).toUpperCase();
    const dateStamp = getIsoDateStamp();
    const rightSubBt = clampTextWidth(
      makePixelText(s, VIEW_W - 18, 257, `${dateStamp} • ${filterLabel}`, {
        font: fontKey,
        size: 13,
        color: frameDef.subColor,
        originX: 1,
        originY: 0.5,
        align: 'right',
      }),
      196,
    );

    this.matTextLayer.add([captionBt, brandBt, rightTopBt, rightSubBt]);
  }

  private renderToolbar(): void {
    if (!this.toolbarLayer?.active) return;
    this.toolbarLayer.removeAll(true);

    const s = this.scene;
    const lang = this.getLang();
    const albumCount = store.state.scrapbook?.entries?.length ?? 0;

    // Sleek floating dark walnut ribbon bar (y = 2..24, centered symmetrically at x = 14..466)
    const bar = s.add.graphics();
    bar.fillStyle(0x100a14, 0.52);
    bar.fillRect(15, 4, 452, 22);
    bar.fillStyle(0x1c1420, 0.95);
    bar.fillRect(14, 2, 452, 22);
    bar.fillStyle(0x8c5a37, 0.95);
    bar.fillRect(15, 3, 450, 20);
    bar.fillStyle(0xc88d55, 0.65);
    bar.fillRect(16, 3, 448, 1);
    bar.fillStyle(0x261820, 0.92);
    bar.fillRect(16, 4, 448, 18);
    // Tiny brass corner pins
    bar.fillStyle(0xf5c242, 1);
    bar.fillRect(15, 3, 1, 1);
    bar.fillRect(464, 3, 1, 1);
    bar.fillRect(15, 21, 1, 1);
    bar.fillRect(464, 21, 1, 1);
    this.toolbarLayer.add(bar);

    // Block clicks on toolbar ribbon from reaching stickers/world underneath
    const barShield = s.add.rectangle(240, 13, 452, 22, 0x000000, 0).setInteractive();
    barShield.on(
      'pointerdown',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
      },
    );
    this.toolbarLayer.add(barShield);

    const btnY = 13;
    const btnH = 18;

    const addBtn = (
      cx: number,
      w: number,
      label: string,
      onClick: () => void,
      style: {
        fillHex?: number;
        hoverHex?: number;
        borderHex?: number;
        textColor?: string;
      } = {},
    ) => {
      const btn = makeWoodButton(s, {
        x: cx,
        y: btnY,
        w,
        h: btnH,
        label,
        fillHex: style.fillHex ?? 0x5c3a28,
        hoverHex: style.hoverHex ?? 0x7d5034,
        borderHex: style.borderHex ?? 0xb8814d,
        textColor: style.textColor ?? '#fff5db',
        depth: STUDIO_DEPTH + 4,
        onClick,
      });
      this.toolbarLayer!.add(btn);
    };

    // Exact symmetric layout: x = 18..462 (total 444px, 4px gaps, all EVEN widths!)
    addBtn(42, 48, t(lang, 'studioFrame'), () => this.cycleFrame());
    addBtn(96, 52, t(lang, 'studioFilter'), () => this.cycleFilter());
    addBtn(147, 42, t(lang, 'studioCaption'), () => this.cycleCaption());

    // STICKERS toggle lights up warm forest-gold when tray is open
    addBtn(
      204,
      64,
      t(lang, 'studioStickers'),
      () => {
        this.stickerTrayOpen = !this.stickerTrayOpen;
        this.renderToolbar();
        this.renderStickerTray();
      },
      this.stickerTrayOpen
        ? {
            fillHex: 0x3f6b47,
            hoverHex: 0x51855b,
            borderHex: 0xffe07a,
            textColor: '#fff9df',
          }
        : {},
    );

    // ALBUM (X/12)
    addBtn(
      281,
      82,
      `${t(lang, 'studioAlbum')} (${albumCount}/${MAX_SCRAPBOOK_PHOTOS})`,
      () => this.openAlbum(),
      {
        fillHex: 0x3b5566,
        hoverHex: 0x4d6f85,
        borderHex: 0xcba163,
        textColor: '#fff6e0',
      },
    );

    // Radiant Gold SNAP ★ button
    addBtn(358, 64, t(lang, 'studioSnap'), () => this.snapToAlbum(), {
      fillHex: 0xb87a1c,
      hoverHex: 0xd99626,
      borderHex: 0xffe484,
      textColor: '#fffbe6',
    });

    // PNG Export
    addBtn(413, 38, t(lang, 'studioExport'), () => this.exportPng(), {
      fillHex: 0x346144,
      hoverHex: 0x457d59,
      borderHex: 0x9cd19a,
      textColor: '#f2ffe8',
    });

    // Crimson ASCII X Exit
    addBtn(
      449,
      26,
      'X',
      () => {
        this.close();
        this.callbacks.onExit();
      },
      {
        fillHex: 0x822b32,
        hoverHex: 0xa63840,
        borderHex: 0xe68b8b,
        textColor: '#fff4f2',
      },
    );
  }

  private renderStickerTray(): void {
    if (!this.trayLayer?.active) return;
    this.trayLayer.removeAll(true);
    this.trayLayer.setVisible(this.stickerTrayOpen);
    if (!this.stickerTrayOpen) return;

    const s = this.scene;
    const lang = this.getLang();

    // Floating translucent dark walnut bar at y = 28..60 (h = 32), centered symmetrically (x = 43..437)
    const trayX = 43;
    const trayY = 28;
    const trayW = 394;
    const trayH = 32;

    const bg = s.add.graphics();
    bg.fillStyle(0x0f0912, 0.48);
    bg.fillRect(trayX + 1, trayY + 2, trayW, trayH);
    bg.fillStyle(0x1c1420, 0.92);
    bg.fillRect(trayX, trayY, trayW, trayH);
    bg.fillStyle(0x7c5032, 0.92);
    bg.fillRect(trayX + 1, trayY + 1, trayW - 2, trayH - 2);
    bg.fillStyle(0xb8814d, 0.55);
    bg.fillRect(trayX + 2, trayY + 1, trayW - 4, 1);
    bg.fillStyle(0x281921, 0.88);
    bg.fillRect(trayX + 2, trayY + 2, trayW - 4, trayH - 4);
    // Corner gold pins
    bg.fillStyle(0xf5c242, 1);
    bg.fillRect(trayX + 1, trayY + 1, 1, 1);
    bg.fillRect(trayX + trayW - 2, trayY + 1, 1, 1);
    bg.fillRect(trayX + 1, trayY + trayH - 2, 1, 1);
    bg.fillRect(trayX + trayW - 2, trayY + trayH - 2, 1, 1);
    this.trayLayer.add(bg);

    // Shield tray pointerdown
    const shield = s.add
      .rectangle(trayX + trayW / 2, trayY + trayH / 2, trayW, trayH, 0x000000, 0)
      .setInteractive();
    shield.on(
      'pointerdown',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
      },
    );
    this.trayLayer.add(shield);

    const midY = trayY + trayH / 2; // 44

    // Prev page ◀
    const prevBtn = makeWoodButton(s, {
      x: 59,
      y: midY,
      w: 18,
      h: 22,
      label: '◀',
      fillHex: 0x4e3224,
      hoverHex: 0x6e4733,
      borderHex: 0xb07a49,
      textColor: '#ffe484',
      onClick: () => {
        this.stickerPage = (this.stickerPage - 1 + STICKER_PAGE_COUNT) % STICKER_PAGE_COUNT;
        this.renderStickerTray();
      },
    });
    this.trayLayer.add(prevBtn);

    // 8 crisp 24x24 sticker slots per page
    const startIdx = this.stickerPage * STICKERS_PER_PAGE;
    const hasSheet = s.textures.exists('photo_stickers');
    for (let i = 0; i < STICKERS_PER_PAGE; i++) {
      const def = PHOTO_STICKERS[startIdx + i];
      if (!def) continue;
      const slotX = 72 + i * 28; // 26w + 2 gap -> 72..294
      const slotY = trayY + 3; // 31..57 (h = 26)
      const cx = slotX + 13;
      const cy = midY;

      const well = s.add.graphics();
      const drawWell = (hover: boolean) => {
        well.clear();
        well.fillStyle(0x160e18, 1);
        well.fillRect(slotX, slotY, 26, 26);
        well.fillStyle(hover ? 0xffe07a : 0x6b4732, 1);
        well.fillRect(slotX + 1, slotY + 1, 24, 24);
        well.fillStyle(hover ? 0x472e36 : 0x312029, 1);
        well.fillRect(slotX + 2, slotY + 2, 22, 22);
      };
      drawWell(false);
      this.trayLayer.add(well);

      let iconObj: Phaser.GameObjects.Image | Phaser.GameObjects.Arc;
      if (hasSheet) {
        iconObj = s.add.image(cx, cy, 'photo_stickers', def.frame).setOrigin(0.5);
      } else {
        iconObj = s.add.circle(cx, cy, 8, 0xffb8d4, 1);
      }
      this.trayLayer.add(iconObj);

      const hit = s.add
        .rectangle(cx, cy, 26, 26, 0x000000, 0)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => {
        drawWell(true);
        sound.uiHover();
        iconObj.setY(cy - 1);
      });
      hit.on('pointerout', () => {
        drawWell(false);
        iconObj.setY(cy);
      });
      hit.on(
        'pointerdown',
        (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
          ev.stopPropagation();
          sound.unlock();
          iconObj.setY(cy + 1);
        },
      );
      hit.on('pointerup', () => {
        iconObj.setY(cy);
        this.addSticker(def.frame);
      });
      this.trayLayer.add(hit);
    }

    // Next page ▶
    const nextBtn = makeWoodButton(s, {
      x: 307,
      y: midY,
      w: 18,
      h: 22,
      label: '▶',
      fillHex: 0x4e3224,
      hoverHex: 0x6e4733,
      borderHex: 0xb07a49,
      textColor: '#ffe484',
      onClick: () => {
        this.stickerPage = (this.stickerPage + 1) % STICKER_PAGE_COUNT;
        this.renderStickerTray();
      },
    });
    this.trayLayer.add(nextBtn);

    // Compact page indicator (1/2) & placed count (X/16)
    const pageTxt = makePixelText(
      s,
      333,
      38,
      `${this.stickerPage + 1}/${STICKER_PAGE_COUNT}`,
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe484',
        originX: 0.5,
        originY: 0.5,
      },
    );
    const countTxt = makePixelText(
      s,
      333,
      50,
      `${this.placedStickers.length}/${MAX_PLACED_STICKERS}`,
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: this.placedStickers.length >= MAX_PLACED_STICKERS ? '#ff9d9d' : '#d6c4aa',
        originX: 0.5,
        originY: 0.5,
      },
    );
    this.trayLayer.add([pageTxt, countTxt]);

    const hasPlaced = this.placedStickers.length > 0;
    const undoBtn = makeWoodButton(s, {
      x: 368,
      y: midY,
      w: 38,
      h: 22,
      label: t(lang, 'studioUndo'),
      fillHex: hasPlaced ? 0x5c3e2b : 0x3b2a24,
      hoverHex: hasPlaced ? 0x7c543a : 0x3b2a24,
      borderHex: hasPlaced ? 0xb5814f : 0x6b5344,
      textColor: hasPlaced ? '#fff5db' : '#9c8b7b',
      onClick: () => this.undoLastSticker(),
    });
    const clearBtn = makeWoodButton(s, {
      x: 411,
      y: midY,
      w: 40,
      h: 22,
      label: t(lang, 'studioClear'),
      fillHex: hasPlaced ? 0x753036 : 0x3b2628,
      hoverHex: hasPlaced ? 0x963f46 : 0x3b2628,
      borderHex: hasPlaced ? 0xd98686 : 0x6b4b4d,
      textColor: hasPlaced ? '#fff2f0' : '#9c8385',
      onClick: () => this.clearStickers(true),
    });
    this.trayLayer.add([undoBtn, clearBtn]);
  }

  // ---------------------------------------------------------------------------
  // Frame / Filter / Caption Controls
  // ---------------------------------------------------------------------------

  private cycleFrame(): void {
    const idx = PHOTO_FRAMES.findIndex((f) => f.id === this.frameId);
    const next = PHOTO_FRAMES[(idx + 1) % PHOTO_FRAMES.length] ?? PHOTO_FRAMES[0];
    this.frameId = next.id;
    store.setPhotoPrefs(this.frameId, this.filterId);
    this.renderFrame();
    this.renderMatText();
    const lang = this.getLang();
    const name = (lang === 'vi' ? next.nameVi : next.name).toUpperCase();
    this.showToast(`${t(lang, 'studioFrame')}: ${name}`, '#ffe79e', 1100);
  }

  private cycleFilter(): void {
    const idx = PHOTO_FILTERS.findIndex((f) => f.id === this.filterId);
    const next = PHOTO_FILTERS[(idx + 1) % PHOTO_FILTERS.length] ?? PHOTO_FILTERS[0];
    this.filterId = next.id;
    store.setPhotoPrefs(this.frameId, this.filterId);
    this.renderFilter();
    this.renderMatText();
    const lang = this.getLang();
    const name = (lang === 'vi' ? next.nameVi : next.name).toUpperCase();
    this.showToast(`${t(lang, 'studioFilter')}: ${name}`, '#ffd6e7', 1100);
  }

  private cycleCaption(): void {
    this.captionIdx = (this.captionIdx + 1) % PRESET_CAPTIONS.length;
    this.renderMatText();
    const lang = this.getLang();
    this.showToast(this.getActiveCaption(lang), '#fff4dc', 1000);
  }

  // ---------------------------------------------------------------------------
  // Draggable, Right-Click-Flippable Sticker Management
  // ---------------------------------------------------------------------------

  private addSticker(frame: number): void {
    const lang = this.getLang();
    if (this.placedStickers.length >= MAX_PLACED_STICKERS) {
      sound.uiClick();
      this.showToast(
        lang === 'vi'
          ? `TỐI ĐA ${MAX_PLACED_STICKERS} NHÃN!`
          : `MAX ${MAX_PLACED_STICKERS} STICKERS!`,
        '#ffb3b3',
        1200,
      );
      return;
    }

    const slot = STICKER_DROP_RING[this.dropCursor % STICKER_DROP_RING.length];
    this.dropCursor += 1;
    const pos = clampStickerPos(slot.x, slot.y);
    const entry: PlacedSticker = {
      uid: this.nextStickerUid++,
      frame,
      x: pos.x,
      y: pos.y,
      flipX: false,
    };
    this.placedStickers.push(entry);
    this.mountStickerSprite(entry, true);
    sound.stickerPop();
    this.renderStickerTray();
  }

  private mountStickerSprite(data: PlacedSticker, animatePop: boolean): void {
    if (!this.stickerLayer?.active) return;
    const s = this.scene;
    const hasSheet = s.textures.exists('photo_stickers');
    const sprite = hasSheet
      ? s.add.image(data.x, data.y, 'photo_stickers', data.frame).setOrigin(0.5)
      : s.add.circle(data.x, data.y, 10, 0xffb8d4, 1);

    if (sprite instanceof Phaser.GameObjects.Image) {
      sprite.setFlipX(Boolean(data.flipX));
    }
    sprite.setInteractive({ useHandCursor: true, draggable: true });

    let dragOffX = 0;
    let dragOffY = 0;
    let dragging = false;

    sprite.on(
      'pointerdown',
      (
        pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        ev: Phaser.Types.Input.EventData,
      ) => {
        ev.stopPropagation();
        sound.unlock();
        if (pointer.rightButtonDown()) {
          data.flipX = !data.flipX;
          if (sprite instanceof Phaser.GameObjects.Image) {
            sprite.setFlipX(data.flipX);
          }
          sound.stickerPop();
          s.tweens.killTweensOf(sprite);
          sprite.setScale(0.35, 1.08);
          this.trackTween(
            s.tweens.add({
              targets: sprite,
              scaleX: 1,
              scaleY: 1,
              duration: 150,
              ease: 'Back.Out',
              onComplete: () => {
                if (sprite.active) sprite.setScale(1, 1);
              },
            }),
          );
          return;
        }
        this.stickerLayer?.bringToTop(sprite);
      },
    );

    sprite.on('dragstart', (pointer: Phaser.Input.Pointer) => {
      if (pointer.rightButtonDown()) {
        dragging = false;
        return;
      }
      dragging = true;
      dragOffX = pointer.x - data.x;
      dragOffY = pointer.y - data.y;
      this.stickerLayer?.bringToTop(sprite);
      this.drawReticleAt(data.x, data.y);
    });

    sprite.on('drag', (pointer: Phaser.Input.Pointer) => {
      if (!dragging) return;
      const clamped = clampStickerPos(pointer.x - dragOffX, pointer.y - dragOffY);
      data.x = clamped.x;
      data.y = clamped.y;
      sprite.setPosition(clamped.x, clamped.y);
      this.drawReticleAt(clamped.x, clamped.y);
    });

    sprite.on('dragend', () => {
      if (!dragging) return;
      dragging = false;
      this.dragReticle?.setVisible(false);
      sprite.setPosition(Math.round(data.x), Math.round(data.y));
    });

    if (animatePop) {
      sprite.setScale(0.42);
      this.trackTween(
        s.tweens.add({
          targets: sprite,
          scaleX: 1,
          scaleY: 1,
          duration: 210,
          ease: 'Back.Out',
          onComplete: () => {
            if (sprite.active) sprite.setScale(1, 1);
          },
        }),
      );
    }

    this.stickerLayer.add(sprite);
    this.stickerNodes.set(data.uid, sprite);
  }

  private drawReticleAt(cx: number, cy: number): void {
    const g = this.dragReticle;
    if (!g?.active) return;
    const x = Math.round(cx) - 13;
    const y = Math.round(cy) - 13;
    const sz = 26;
    g.clear().setVisible(true);
    // Crisp 4-corner pixel selection brackets
    g.fillStyle(0x1c1420, 0.9);
    g.fillRect(x - 1, y - 1, 6, 2);
    g.fillRect(x - 1, y - 1, 2, 6);
    g.fillRect(x + sz - 5, y - 1, 6, 2);
    g.fillRect(x + sz - 1, y - 1, 2, 6);
    g.fillRect(x - 1, y + sz - 1, 6, 2);
    g.fillRect(x - 1, y + sz - 5, 2, 6);
    g.fillRect(x + sz - 5, y + sz - 1, 6, 2);
    g.fillRect(x + sz - 1, y + sz - 5, 2, 6);

    g.fillStyle(0xffe484, 1);
    g.fillRect(x, y, 4, 1);
    g.fillRect(x, y, 1, 4);
    g.fillRect(x + sz - 4, y, 4, 1);
    g.fillRect(x + sz - 1, y, 1, 4);
    g.fillRect(x, y + sz - 1, 4, 1);
    g.fillRect(x, y + sz - 4, 1, 4);
    g.fillRect(x + sz - 4, y + sz - 1, 4, 1);
    g.fillRect(x + sz - 1, y + sz - 4, 1, 4);
  }

  private undoLastSticker(): void {
    const removed = this.placedStickers.pop();
    if (!removed) return;
    const node = this.stickerNodes.get(removed.uid);
    if (node) {
      node.destroy();
      this.stickerNodes.delete(removed.uid);
    }
    this.dragReticle?.setVisible(false);
    this.renderStickerTray();
  }

  private clearStickers(refreshTray = true): void {
    if (this.placedStickers.length === 0) return;
    this.placedStickers = [];
    for (const node of this.stickerNodes.values()) {
      node.destroy();
    }
    this.stickerNodes.clear();
    this.dragReticle?.setVisible(false);
    this.dropCursor = 0;
    if (refreshTray) {
      this.renderStickerTray();
    }
  }

  // ---------------------------------------------------------------------------
  // Spotless Snapshot Capture (Save to Scrapbook Album / Export PNG)
  // ---------------------------------------------------------------------------

  private captureCleanFrame(onCaptured: (img: HTMLImageElement | null) => void): void {
    if (this.capturing || !this.isOpen()) return;
    this.capturing = true;

    const prevTrayVisible = this.stickerTrayOpen;
    const prevAlbumVisible = Boolean(this.albumRoot?.active && this.albumRoot.visible);
    this.toolbarLayer?.setVisible(false);
    this.trayLayer?.setVisible(false);
    this.dragReticle?.setVisible(false);
    this.toastLayer?.setVisible(false);
    this.flashRect?.setVisible(false);
    if (this.albumRoot?.active) this.albumRoot.setVisible(false);
    setAchievementToastsVisible(this.scene, false);

    let settled = false;
    const finish = (img: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      this.capturing = false;
      if (this.destroyed || !this.scene.sys.isActive() || !this.isOpen()) return;
      this.toolbarLayer?.setVisible(true);
      this.trayLayer?.setVisible(prevTrayVisible);
      this.toastLayer?.setVisible(true);
      if (this.albumRoot?.active) this.albumRoot.setVisible(prevAlbumVisible);
      onCaptured(img);
    };

    try {
      this.scene.game.renderer.snapshot((snap) => {
        const isImg = typeof HTMLImageElement !== 'undefined' && snap instanceof HTMLImageElement;
        if (!isImg) {
          finish(null);
          return;
        }
        if (snap.complete && snap.naturalWidth > 0) {
          finish(snap);
          return;
        }
        snap.onload = () => finish(snap);
        snap.onerror = () => finish(null);
      });
      // Headless/restricted renderer safety timeout
      this.trackTimer(
        this.scene.time.delayedCall(600, () => {
          finish(null);
        }),
      );
    } catch {
      finish(null);
    }
  }

  private playShutterFlash(): void {
    const flash = this.flashRect;
    if (!flash?.active) return;
    this.scene.tweens.killTweensOf(flash);
    flash.setAlpha(0.84).setVisible(true);
    this.trackTween(
      this.scene.tweens.add({
        targets: flash,
        alpha: 0,
        duration: 240,
        ease: 'Quad.Out',
        onComplete: () => {
          if (flash.active) flash.setVisible(false);
        },
      }),
    );
  }

  private snapToAlbum(): void {
    if (this.capturing || !this.isOpen()) return;
    sound.unlock();
    sound.shutterClick();

    const lang = this.getLang();
    const zoneLabel = String(this.callbacks.getZoneLabel() || 'MEADOW')
      .trim()
      .toUpperCase()
      .slice(0, 18);
    const caption = this.getActiveCaption(lang).slice(0, 28);
    const frameId = this.frameId;
    const filterId = this.filterId;
    const stickerCount = this.placedStickers.length;
    const sceneKind = this.callbacks.sceneKind;
    const createdAt = getIsoDateStamp();

    this.captureCleanFrame((img) => {
      const thumbDataUrl = img ? downscaleImageToDataUrl(img) : '';
      store.saveScrapbookPhoto({
        createdAt,
        scene: sceneKind,
        zoneLabel,
        caption,
        frameId,
        filterId,
        stickerCount,
        thumbDataUrl,
      });
      this.playShutterFlash();
      this.renderToolbar();
      this.showToast(t(this.getLang(), 'studioSaved'), '#ffe484', 1700);
    });
  }

  private exportPng(): void {
    if (this.capturing || !this.isOpen()) return;
    sound.unlock();
    sound.shutterClick();

    this.captureCleanFrame((img) => {
      try {
        if (img && img.src && typeof document !== 'undefined') {
          const link = document.createElement('a');
          link.href = img.src;
          link.download = `kitty-garden-${getIsoDateStamp()}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
      } catch {
        // Safe no-op in headless or sandboxed contexts
      }
      this.playShutterFlash();
      sound.coin();
      const lang = this.getLang();
      this.showToast(
        lang === 'vi' ? 'ĐÃ TẢI ẢNH PNG! ★' : 'PNG SAVED! ★',
        '#c2ffba',
        1500,
      );
    });
  }

  private showToast(message: string, color = '#ffe484', holdMs = 1350): void {
    if (!this.toastLayer?.active) return;
    this.toastLayer.removeAll(true);

    const s = this.scene;
    const pill = s.add.container(VIEW_W / 2, 210);
    const txt = makePixelText(s, 0, 0, message, {
      font: 'pixel_sm_outline',
      size: 13,
      color,
      originX: 0.5,
      originY: 0.5,
      align: 'center',
    });
    const textW = Math.ceil(txt.getTextBounds(false).local.width);
    const w = Math.max(96, Math.min(340, (textW + 20) + ((textW + 20) % 2)));
    const h = 20;

    const bg = s.add.graphics();
    drawWoodPanel(bg, -w / 2, -h / 2, w, h, 0x2c1b22, 0xd9a441, 0.96);
    pill.add([bg, txt]);
    pill.setAlpha(0).setY(216);
    this.toastLayer.add(pill);

    this.trackTween(
      s.tweens.add({
        targets: pill,
        alpha: 1,
        y: 208,
        duration: 160,
        ease: 'Back.Out',
        onComplete: () => {
          this.trackTimer(
            s.time.delayedCall(holdMs, () => {
              if (!pill.active) return;
              this.trackTween(
                s.tweens.add({
                  targets: pill,
                  alpha: 0,
                  y: 202,
                  duration: 200,
                  ease: 'Quad.In',
                  onComplete: () => {
                    if (pill.active) pill.destroy();
                  },
                }),
              );
            }),
          );
        },
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // Scrapbook Corkboard Album Modal (depth = 975, 420x212 at (30, 29))
  // ---------------------------------------------------------------------------

  private renderAlbum(): void {
    if (this.albumRoot) {
      this.albumRoot.destroy(true);
      this.albumRoot = null;
    }

    const s = this.scene;
    const lang = this.getLang();
    const entries = store.state.scrapbook?.entries ?? [];
    const totalSnaps = store.state.scrapbook?.totalSnapshots ?? entries.length;
    const totalPages = Math.max(1, Math.min(ALBUM_MAX_PAGES, Math.ceil(entries.length / ALBUM_PER_PAGE)));
    this.albumPage = Math.max(0, Math.min(this.albumPage, totalPages - 1));

    const modal = s.add.container(0, 0).setDepth(ALBUM_DEPTH).setScrollFactor(0);
    this.albumRoot = modal;

    // Full-screen interactive dark veil; tap outside closes album
    let veilPressed = false;
    const veil = s.add
      .rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0c0810, 0.68)
      .setInteractive();
    veil.on(
      'pointerdown',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        veilPressed = true;
        ev.stopPropagation();
      },
    );
    veil.on('pointerout', () => {
      veilPressed = false;
    });
    veil.on('pointerup', () => {
      if (!veilPressed) return;
      veilPressed = false;
      sound.uiClick();
      this.closeAlbum();
    });
    modal.add(veil);

    // Outer walnut-brass 9-slice panel (420x212 centered at (30, 29))
    if (s.textures.exists('ui_frames') && s.game.renderer.type === Phaser.WEBGL) {
      modal.add(makeNineSlicePanel(s, ALBUM_X, ALBUM_Y, ALBUM_W, ALBUM_H, 0));
    } else {
      const panelG = s.add.graphics();
      drawWoodPanel(panelG, ALBUM_X, ALBUM_Y, ALBUM_W, ALBUM_H, 0x3b251f, 0x9c663b, 0.99);
      modal.add(panelG);
    }

    // Panel body shield so inside taps never dismiss the modal
    const bodyShield = s.add
      .rectangle(ALBUM_X + ALBUM_W / 2, ALBUM_Y + ALBUM_H / 2, ALBUM_W, ALBUM_H, 0x000000, 0)
      .setInteractive();
    bodyShield.on(
      'pointerdown',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
      },
    );
    modal.add(bodyShield);

    // Header bar (y = 35..51, cy = 43)
    const pinnedCount = entries.filter((e) => e.pinned).length;
    const titleStr =
      lang === 'vi'
        ? `★ ALBUM KỶ NIỆM (${entries.length}/${MAX_SCRAPBOOK_PHOTOS})`
        : `★ SCRAPBOOK ALBUM (${entries.length}/${MAX_SCRAPBOOK_PHOTOS})`;
    modal.add(
      makePixelText(s, ALBUM_X + 14, ALBUM_Y + 14, titleStr, {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe484',
        originX: 0,
        originY: 0.5,
      }),
    );

    if (pinnedCount > 0) {
      const pinBadge =
        lang === 'vi' ? `• ${pinnedCount} GHIM ★` : `• ${pinnedCount} PINNED ★`;
      modal.add(
        makePixelText(s, ALBUM_X + 382, ALBUM_Y + 14, pinBadge, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffd54a',
          originX: 1,
          originY: 0.5,
          align: 'right',
        }),
      );
    }

    modal.add(
      makeWoodButton(s, {
        x: ALBUM_X + ALBUM_W - 18,
        y: ALBUM_Y + 14,
        w: 22,
        h: 16,
        label: 'X',
        fillHex: 0x822b32,
        hoverHex: 0xa63840,
        borderHex: 0xe68b8b,
        textColor: '#fff4f2',
        onClick: () => this.closeAlbum(),
      }),
    );

    // Warm textured pixel corkboard interior (x = 38, y = 54, w = 404, h = 158)
    const corkX = ALBUM_X + 8;
    const corkY = ALBUM_Y + 25;
    const corkW = ALBUM_W - 16;
    const corkH = 158;
    const cork = s.add.graphics();
    // Recessed oak bezel around corkboard
    cork.fillStyle(0x1c1218, 1);
    cork.fillRect(corkX - 1, corkY - 1, corkW + 2, corkH + 2);
    cork.fillStyle(0x8e6140, 1);
    cork.fillRect(corkX, corkY, corkW, corkH);
    // Top & left recessed wood shadow
    cork.fillStyle(0x523420, 0.72);
    cork.fillRect(corkX, corkY, corkW, 2);
    cork.fillRect(corkX, corkY, 2, corkH);
    // Bottom & right warm bevel highlight
    cork.fillStyle(0xb38258, 0.55);
    cork.fillRect(corkX + 1, corkY + corkH - 1, corkW - 1, 1);
    cork.fillRect(corkX + corkW - 1, corkY + 1, 1, corkH - 1);
    // Deterministic subtle pixel cork grain speckles
    for (let i = 0; i < 190; i++) {
      const hx = (i * 73 + (i % 7) * 19) % (corkW - 6);
      const hy = (i * 41 + (i % 11) * 13) % (corkH - 6);
      const tone = i % 3 === 0 ? 0xa3744f : i % 3 === 1 ? 0x784f33 : 0xb58660;
      cork.fillStyle(tone, i % 2 === 0 ? 0.45 : 0.35);
      cork.fillRect(corkX + 3 + hx, corkY + 3 + hy, i % 5 === 0 ? 2 : 1, 1);
    }
    // Delicate hanging display string lines across both card rows
    cork.fillStyle(0x4d301d, 0.38);
    cork.fillRect(corkX + 4, corkY + 6, corkW - 8, 1);
    cork.fillRect(corkX + 4, corkY + 83, corkW - 8, 1);
    modal.add(cork);

    if (entries.length === 0) {
      this.renderAlbumEmptyState(modal, corkX, corkY, corkW, corkH, lang);
    } else {
      const start = this.albumPage * ALBUM_PER_PAGE;
      const pageItems = entries.slice(start, start + ALBUM_PER_PAGE);
      for (let i = 0; i < pageItems.length; i++) {
        const col = i % ALBUM_COLS;
        const row = Math.floor(i / ALBUM_COLS);
        const cardX = corkX + 10 + col * (CARD_W + 6); // 48, 178, 308
        const cardY = corkY + 5 + row * (CARD_H + 6); // 59, 136
        this.renderAlbumCard(modal, pageItems[i], cardX, cardY, lang);
      }
    }

    // Footer bar (cy = 224 inside y = 213..235)
    const footY = ALBUM_Y + ALBUM_H - 17; // 224
    modal.add(
      makePixelText(
        s,
        ALBUM_X + 14,
        footY,
        lang === 'vi' ? '★ = GHIM GIỮ ẢNH' : '★ = KEEP FAVORITE',
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#d9c5a0',
          originX: 0,
          originY: 0.5,
        },
      ),
    );

    const canPrev = this.albumPage > 0;
    const canNext = this.albumPage < totalPages - 1;
    modal.add(
      makeWoodButton(s, {
        x: VIEW_W / 2 - 54,
        y: footY,
        w: 24,
        h: 16,
        label: '◀',
        fillHex: canPrev ? 0x5c3a28 : 0x3b2822,
        hoverHex: canPrev ? 0x7d5034 : 0x3b2822,
        borderHex: canPrev ? 0xc28a52 : 0x6b4f3d,
        textColor: canPrev ? '#ffe484' : '#8a7868',
        onClick: () => {
          if (!canPrev) return;
          this.albumPage -= 1;
          this.renderAlbum();
        },
      }),
    );

    modal.add(
      makePixelText(
        s,
        VIEW_W / 2,
        footY,
        `${t(lang, 'page')} ${this.albumPage + 1}/${totalPages}`,
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#fff4dc',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
        },
      ),
    );

    modal.add(
      makeWoodButton(s, {
        x: VIEW_W / 2 + 54,
        y: footY,
        w: 24,
        h: 16,
        label: '▶',
        fillHex: canNext ? 0x5c3a28 : 0x3b2822,
        hoverHex: canNext ? 0x7d5034 : 0x3b2822,
        borderHex: canNext ? 0xc28a52 : 0x6b4f3d,
        textColor: canNext ? '#ffe484' : '#8a7868',
        onClick: () => {
          if (!canNext) return;
          this.albumPage += 1;
          this.renderAlbum();
        },
      }),
    );

    modal.add(
      makePixelText(
        s,
        ALBUM_X + ALBUM_W - 14,
        footY,
        lang === 'vi' ? `TỔNG: ${totalSnaps}` : `TOTAL: ${totalSnaps}`,
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#d9c5a0',
          originX: 1,
          originY: 0.5,
          align: 'right',
        },
      ),
    );

    this.callbacks.onMount?.(modal);
  }

  private renderAlbumEmptyState(
    modal: Phaser.GameObjects.Container,
    corkX: number,
    corkY: number,
    corkW: number,
    corkH: number,
    lang: Lang,
  ): void {
    const s = this.scene;
    const cx = corkX + Math.round(corkW / 2);
    const cy = corkY + Math.round(corkH / 2) - 10;

    // Pinned blank Polaroid card mockup
    const cardW = 104;
    const cardH = 74;
    const x = cx - cardW / 2;
    const y = cy - cardH / 2 - 4;
    const g = s.add.graphics();
    g.fillStyle(0x28170f, 0.42);
    g.fillRect(x + 2, y + 2, cardW, cardH);
    g.fillStyle(0x2c1d24, 1);
    g.fillRect(x, y, cardW, cardH);
    g.fillStyle(0xf5ead5, 1);
    g.fillRect(x + 1, y + 1, cardW - 2, cardH - 2);
    g.fillStyle(0x3a2d3b, 0.88);
    g.fillRect(x + 6, y + 6, cardW - 12, 46);
    g.fillStyle(0x291e2b, 1);
    g.fillRect(x + 7, y + 7, cardW - 14, 44);
    // Tiny cute coral pushpin at top center
    g.fillStyle(0x1c1420, 1);
    g.fillCircle(cx, y, 4);
    g.fillStyle(0xd9534f, 1);
    g.fillCircle(cx, y, 3);
    g.fillStyle(0xffb8b5, 1);
    g.fillRect(cx - 1, y - 1, 1, 1);
    modal.add(g);

    if (s.textures.exists('photo_stickers')) {
      modal.add(s.add.image(cx, y + 29, 'photo_stickers', getStickerFrameById('camera')).setOrigin(0.5));
    }

    modal.add(
      makePixelText(s, cx, y + 62, 'KITTY GARDEN ★', {
        font: 'pixel_sm_plain',
        size: 13,
        color: '#6b4d3e',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    modal.add(
      makePixelText(s, cx, cy + 44, t(lang, 'studioEmpty'), {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#fff4dc',
        originX: 0.5,
        originY: 0.5,
        align: 'center',
      }),
    );

    modal.add(
      makeWoodButton(s, {
        x: cx,
        y: cy + 64,
        w: 76,
        h: 18,
        label: t(lang, 'studioSnap'),
        fillHex: 0xb87a1c,
        hoverHex: 0xd99626,
        borderHex: 0xffe484,
        textColor: '#fffbe6',
        onClick: () => {
          this.closeAlbum();
          this.snapToAlbum();
        },
      }),
    );
  }

  private renderAlbumCard(
    modal: Phaser.GameObjects.Container,
    entry: ScrapbookEntry,
    cardX: number,
    cardY: number,
    lang: Lang,
  ): void {
    const s = this.scene;
    const frameDef = PHOTO_FRAME_MAP[entry.frameId] ?? PHOTO_FRAMES[0];
    const filterDef = PHOTO_FILTER_MAP[entry.filterId] ?? PHOTO_FILTERS[0];
    const fontKey = DARK_MAT_FRAMES.has(frameDef.id) ? 'pixel_sm_outline' : 'pixel_sm_plain';

    const card = s.add.container(cardX, cardY);
    const frameG = s.add.graphics();
    drawMiniCardFrame(frameG, frameDef, CARD_W, CARD_H);
    card.add(frameG);

    // Thumbnail viewport slot centered at integer coordinates inside (4, 4, 76, 43)
    const thumbSlot = s.add.container(4 + Math.round(THUMB_W / 2), 4 + Math.round(THUMB_H / 2));
    card.add(thumbSlot);

    const texKey = `scrapbook_thumb_${entry.id}`;
    const hasUrl = typeof entry.thumbDataUrl === 'string' && entry.thumbDataUrl.startsWith('data:image/');

    if (hasUrl && s.textures.exists(texKey)) {
      this.thumbKeys.add(texKey);
      thumbSlot.add(
        s.add.image(0, 0, texKey).setOrigin(0.5).setDisplaySize(THUMB_W, THUMB_H),
      );
    } else {
      // Charming styled miniature postcard placeholder (also visible while async image decodes)
      const phG = s.add.graphics();
      drawPostcardPlaceholder(phG, entry.scene, filterDef, THUMB_W, THUMB_H);
      phG.setPosition(-THUMB_W / 2, -THUMB_H / 2);
      thumbSlot.add(phG);

      const sceneTag =
        entry.scene === 'cottage'
          ? lang === 'vi'
            ? 'NHÀ MÈO'
            : 'COTTAGE'
          : lang === 'vi'
            ? 'KHU VƯỜN'
            : 'GARDEN';
      thumbSlot.add(
        makePixelText(s, 0, -4, sceneTag, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#fff6e0',
          originX: 0.5,
          originY: 0.5,
        }),
      );
      thumbSlot.add(
        makePixelText(s, 0, 8, `★ ${entry.stickerCount}`, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe484',
          originX: 0.5,
          originY: 0.5,
        }),
      );

      if (hasUrl && typeof Image !== 'undefined') {
        try {
          const domImg = new Image();
          domImg.onload = () => {
            if (
              this.destroyed ||
              !this.scene.sys.isActive() ||
              !thumbSlot.active ||
              !this.albumRoot?.active
            ) {
              return;
            }
            try {
              if (!this.scene.textures.exists(texKey)) {
                this.scene.textures.addImage(texKey, domImg);
                this.thumbKeys.add(texKey);
              }
              thumbSlot.removeAll(true);
              thumbSlot.add(
                this.scene.add
                  .image(0, 0, texKey)
                  .setOrigin(0.5)
                  .setDisplaySize(THUMB_W, THUMB_H),
              );
            } catch {
              // Keep stylized placeholder on restricted/headless canvas
            }
          };
          domImg.src = entry.thumbDataUrl;
        } catch {
          // Keep stylized placeholder
        }
      }
    }

    // Right-side action column (4 + 76 + 4 = 84..120 -> w = 36, cx = 102)
    const pinBtn = makeWoodButton(s, {
      x: 102,
      y: 12,
      w: 36,
      h: 16,
      label: 'PIN ★',
      fillHex: entry.pinned ? 0xc48618 : 0x4b352a,
      hoverHex: entry.pinned ? 0xe09e24 : 0x694a3b,
      borderHex: entry.pinned ? 0xffe484 : 0x997454,
      textColor: entry.pinned ? '#fffbe6' : '#d6c3a8',
      onClick: () => {
        const next = store.toggleScrapbookPin(entry.id);
        if (next) {
          sound.coin();
        }
        this.renderAlbum();
      },
    });
    card.add(pinBtn);

    const delBtn = makeWoodButton(s, {
      x: 102,
      y: 30,
      w: 36,
      h: 16,
      label: 'DEL X',
      fillHex: 0x6e2b31,
      hoverHex: 0x943840,
      borderHex: 0xd48585,
      textColor: '#fff0ee',
      onClick: () => {
        store.deleteScrapbookPhoto(entry.id);
        this.freeThumbTexture(entry.id);
        this.renderToolbar();
        this.renderAlbum();
      },
    });
    card.add(delBtn);

    // Compact sticker count badge tucked under DEL X
    const stickerNote =
      entry.stickerCount > 0 ? `♥ ${entry.stickerCount}` : entry.scene === 'cottage' ? 'HOME' : 'PARK';
    card.add(
      makePixelText(s, 102, 44, stickerNote, {
        font: fontKey,
        size: 13,
        color: entry.pinned ? (DARK_MAT_FRAMES.has(frameDef.id) ? '#ffe484' : '#9c5a14') : frameDef.subColor,
        originX: 0.5,
        originY: 0.5,
      }),
    );

    // Bottom miniature Polaroid caption + zone/date stamp
    card.add(
      clampTextWidth(
        makePixelText(s, 5, 55, entry.caption || 'PURR-FECT DAY ★', {
          font: fontKey,
          size: 13,
          color: frameDef.captionColor,
          originX: 0,
          originY: 0.5,
        }),
        CARD_W - 10,
      ),
    );
    const metaLine = `${entry.zoneLabel || 'MEADOW'} • ${formatShortDate(entry.createdAt)}`;
    card.add(
      clampTextWidth(
        makePixelText(s, 5, 64, metaLine, {
          font: fontKey,
          size: 13,
          color: frameDef.subColor,
          originX: 0,
          originY: 0.5,
        }),
        CARD_W - 10,
      ),
    );

    // Cute pixel pushpin perched at top center of the card (gold when pinned!)
    const pinG = s.add.graphics();
    const pinX = Math.round(CARD_W / 2);
    pinG.fillStyle(0x1c1420, 0.95);
    pinG.fillCircle(pinX, 1, 3);
    pinG.fillStyle(entry.pinned ? 0xffd54a : 0xd9534f, 1);
    pinG.fillCircle(pinX, 1, 2);
    pinG.fillStyle(entry.pinned ? 0xfffad1 : 0xffb8b5, 1);
    pinG.fillRect(pinX - 1, 0, 1, 1);
    card.add(pinG);

    modal.add(card);
  }
}
