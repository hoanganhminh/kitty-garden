import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import {
  FISH_CATALOG,
  FISHING_SPOTS,
  ROD_MAP,
  type FishingSpotDef,
  type FishingSpotId,
} from '../data/fish.ts';
import { t, type Lang } from '../data/i18n.ts';
import { CHAPTERS, ENEMIES, STAGES } from '../data/stages.ts';
import {
  GARDEN_ZONES,
  SANCTUARY_H,
  SANCTUARY_W,
  VIEW_H,
  VIEW_W,
  getZoneAtPoint,
  type GardenZoneId,
} from '../systems/cameraZoom.ts';
import { store } from '../systems/store.ts';
import {
  CAMPAIGN_MAP_NODES,
  SANCTUARY_LANDMARKS,
  getChapterProgress,
  getFishingSpotProgress,
  getFrontierChapter,
  projectWorldToMap,
  unprojectMapToWorld,
  type SanctuaryLandmarkDef,
} from '../systems/worldMap.ts';
import {
  drawWoodPanel,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
} from './PixelUi.ts';

export type MapTab = 'sanctuary' | 'campaign' | 'fishing';

export interface SanctuaryMapLiveState {
  heroX: number;
  heroY: number;
  cats: readonly { x: number; y: number; breedId: string }[];
  placedDecor: readonly { x: number; y: number }[];
  camScrollX: number;
  camScrollY: number;
  camZoom: number;
}

export interface MapModalCallbacks {
  getSanctuaryLive?: () => SanctuaryMapLiveState | null;
  onWarpSanctuary?: (worldX: number, worldY: number) => void;
  onGoStage: (stageIdx: number, opts?: { endless?: boolean; bossRush?: boolean }) => void;
  onGoFishing: (spotId: FishingSpotId) => void;
  onGoGarden?: () => void;
  onMount?: (root: Phaser.GameObjects.Container) => void;
  onMountContainer?: (root: Phaser.GameObjects.Container) => void;
  onClose?: () => void;
  onStateChange?: (open: boolean) => void;
}

const MODAL_DEPTH = 990;
const PANEL_X = 22;
const PANEL_Y = 22;
const PANEL_W = 436;
const PANEL_H = 226;

// Matches real GardenScene sanctuary water & cottage geometry (960x540 world)
const POND_CX = 332;
const POND_CY = 148;
const POND_RX = 82;
const POND_RY = 46;
const COVE_CX = 790;
const COVE_CY = 418;
const COVE_RX = 88;
const COVE_RY = 48;
const COTTAGE_X = 220;
const COTTAGE_Y = 386;
const BRIDGE_X = 735;
const BRIDGE_Y = 166;

const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

const ZONE_BUTTON_META: Record<
  GardenZoneId,
  {
    en: string;
    vi: string;
    fillHex: number;
    hoverHex: number;
    borderHex: number;
  }
> = {
  meadow: {
    en: "Mochi's Meadow",
    vi: 'Bãi Cỏ Mochi',
    fillHex: 0x456e38,
    hoverHex: 0x578746,
    borderHex: 0x9cd46e,
  },
  orchard: {
    en: 'Blossom Orchard',
    vi: 'Vườn Hoa Đào',
    fillHex: 0x7d4460,
    hoverHex: 0x995677,
    borderHex: 0xffa8cb,
  },
  cottage: {
    en: 'Cottage Hill',
    vi: 'Đồi Nhà Mèo',
    fillHex: 0x7d4d32,
    hoverHex: 0x99603f,
    borderHex: 0xf0b565,
  },
  cove: {
    en: 'Pine Cove',
    vi: 'Vịnh Thông',
    fillHex: 0x2c5e61,
    hoverHex: 0x39787c,
    borderHex: 0x6ec9c4,
  },
};

const LANDMARK_LABEL_OFFSET: Record<string, { ox: number; oy: number }> = {
  campfire: { ox: 0, oy: 10 },
  well: { ox: 0, oy: 9 },
  koi_pond: { ox: 0, oy: 10 },
  castle_gate: { ox: 0, oy: -10 },
  sakura_arch: { ox: 0, oy: -10 },
  brook_bridge: { ox: 0, oy: 10 },
  cat_cottage: { ox: 0, oy: 12 },
  cove_pond: { ox: 0, oy: 10 },
  crystal_arch: { ox: 0, oy: -10 },
};

const CAMPAIGN_BAND_COLORS: readonly number[] = [
  0x5f7a42, // Ch.1 Sunset Gate meadow
  0x466d54, // Ch.2 Mossy Aqueduct
  0x36647d, // Ch.3 Sunset Harbor
  0x8c5672, // Ch.4 Sakura Bridge
  0x80663b, // Ch.5 Golden Belfry
  0x4d2d2e, // Ch.6 Volcano Forge
  0x3f6e87, // Ch.7 Frost Glacier
  0x3c3066, // Ch.8 Starlight Ruin
  0x266b68, // Ch.9 Coral Citadel
  0x91733f, // Ch.10 Sky Palace
];

const SKY_SWATCH_STOPS: Record<FishingSpotDef['skyPreset'], [number, number, number, number]> = {
  sunset: [0xb04370, 0xdd686c, 0xf49868, 0xffeeb8],
  day: [0x4c91c6, 0x72b4da, 0xa4d4e6, 0xf8f5dc],
  sakura: [0x885c9c, 0xc67ca8, 0xf2a8be, 0xfff0e0],
  night: [0x13142c, 0x1e2346, 0x2d3862, 0x5a7092],
  dusk: [0x5c3668, 0x984a72, 0xd16a66, 0xf8d494],
  coral: [0x0e4d63, 0x1c7b8e, 0x3498a3, 0x7ce0dc],
  aurora: [0x101636, 0x1c3a62, 0x2e7d7b, 0x76d6c4],
  volcano: [0x6c2438, 0xb03e3e, 0xe46640, 0xffe08a],
};

function brookCenterX(y: number): number {
  return 728 + Math.sin(y * 0.017) * 16 - (y - 140) * 0.09;
}

/**
 * Interactive 3-tab walnut-brass World Map overlay (`sanctuary` | `campaign` | `fishing`).
 * Always renders at `scrollFactor(0)` and `depth >= 990` so it works cleanly over
 * GardenScene's un-zoomed `uiCam`, BattleScene, and FishingScene.
 */
export class MapModalController {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: MapModalCallbacks;
  private root: Phaser.GameObjects.Container | null = null;
  private activeTab: MapTab = 'sanctuary';
  private selectedChapter = 1;
  private hasSelectedChapter = false;
  private activeTweens: Phaser.Tweens.Tween[] = [];
  private destroyed = false;

  private readonly handleSceneShutdown = (): void => {
    this.clearRoot();
  };

  constructor(scene: Phaser.Scene, callbacks: MapModalCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneShutdown);
    this.scene.events.once(Phaser.Scenes.Events.DESTROY, this.handleSceneShutdown);
  }

  open(tab?: MapTab, highlightChapter?: number): void {
    if (this.destroyed || !this.scene.sys.isActive()) return;
    const wasOpen = this.root !== null;
    if (tab !== undefined) {
      this.activeTab = tab;
    }
    if (highlightChapter !== undefined && Number.isFinite(highlightChapter)) {
      const clamped = Math.max(1, Math.min(CHAPTERS.length, Math.round(highlightChapter)));
      this.selectedChapter = clamped;
      this.hasSelectedChapter = true;
    } else if (!wasOpen || !this.hasSelectedChapter) {
      this.selectedChapter = getFrontierChapter(store.state.clearedStages);
      this.hasSelectedChapter = true;
    }
    this.render();
    if (!wasOpen) {
      this.callbacks.onStateChange?.(true);
    }
  }

  close(): void {
    if (!this.root) return;
    this.clearRoot();
    this.callbacks.onStateChange?.(false);
    this.callbacks.onClose?.();
  }

  refresh(): void {
    if (!this.root || this.destroyed || !this.scene.sys.isActive()) return;
    this.render();
  }

  isOpen(): boolean {
    return this.root !== null;
  }

  getActiveTab(): MapTab {
    return this.activeTab;
  }

  getRootContainer(): Phaser.GameObjects.Container | null {
    return this.root;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneShutdown);
    this.scene.events.off(Phaser.Scenes.Events.DESTROY, this.handleSceneShutdown);
    this.clearRoot();
  }

  private clearRoot(): void {
    for (const tw of this.activeTweens) {
      tw.stop();
      tw.remove();
    }
    this.activeTweens = [];
    if (this.root) {
      this.root.destroy(true);
      this.root = null;
    }
  }

  private render(): void {
    this.clearRoot();
    const s = this.scene;
    const lang = store.state.settings.lang;
    const root = s.add.container(0, 0).setDepth(MODAL_DEPTH).setScrollFactor(0);
    this.root = root;

    // Dim backdrop blocking clicks underneath; outside tap closes cleanly
    let veilPressed = false;
    const veil = s.add
      .rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0c0810, 0.62)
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
    veil.on(
      'pointerup',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
        if (!veilPressed) return;
        veilPressed = false;
        sound.unlock();
        sound.uiClick();
        this.close();
      },
    );
    root.add(veil);

    // Click blocker inside panel frame
    const blocker = s.add
      .rectangle(PANEL_X + PANEL_W / 2, PANEL_Y + PANEL_H / 2, PANEL_W, PANEL_H, 0x000000, 0)
      .setInteractive();
    blocker.on(
      'pointerdown',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        veilPressed = false;
        ev.stopPropagation();
      },
    );
    blocker.on(
      'pointerup',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
      },
    );
    root.add(blocker);

    // Soft pixel drop shadow
    const shadowG = s.add.graphics();
    shadowG.fillStyle(0x09050e, 0.54);
    shadowG.fillRect(PANEL_X + 3, PANEL_Y + 3, PANEL_W, PANEL_H);
    root.add(shadowG);

    // Main 9-slice walnut-brass RPG panel
    if (s.textures.exists('ui_frames') && s.game.renderer.type === Phaser.WEBGL) {
      root.add(makeNineSlicePanel(s, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 0));
    } else {
      const fb = s.add.graphics();
      drawWoodPanel(fb, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 0x2f2027, 0x9b663d, 0.98);
      root.add(fb);
    }

    // Recessed walnut header ribbon
    const headerG = s.add.graphics();
    headerG.fillStyle(0x472d2d, 0.94);
    headerG.fillRect(PANEL_X + 5, PANEL_Y + 5, PANEL_W - 10, 22);
    headerG.fillStyle(0x1c1420, 1);
    headerG.fillRect(PANEL_X + 5, PANEL_Y + 27, PANEL_W - 10, 1);
    headerG.fillStyle(0xb57c49, 0.35);
    headerG.fillRect(PANEL_X + 6, PANEL_Y + 28, PANEL_W - 12, 1);
    root.add(headerG);

    this.renderHeader(root, lang);

    if (this.activeTab === 'sanctuary') {
      this.renderSanctuaryTab(root, lang);
    } else if (this.activeTab === 'campaign') {
      this.renderCampaignTab(root, lang);
    } else {
      this.renderFishingTab(root, lang);
    }

    // Notify host AFTER every child is mounted so `worldCam.ignore(root)` covers the entire subtree
    this.callbacks.onMount?.(root);
    this.callbacks.onMountContainer?.(root);
  }

  private renderHeader(root: Phaser.GameObjects.Container, lang: Lang): void {
    const s = this.scene;
    const hy = PANEL_Y + 15;

    // Atlas title icon (`icons`, frame 7)
    if (s.textures.exists('icons')) {
      root.add(s.add.image(PANEL_X + 19, hy, 'icons', 7).setScale(1));
    }

    // 3 spacious tab pills
    const tabSpecs: readonly { id: MapTab; label: string; w: number; x: number }[] = [
      { id: 'sanctuary', label: t(lang, 'mapTabSanctuary'), w: 92, x: PANEL_X + 78 },
      { id: 'campaign', label: t(lang, 'mapTabCampaign'), w: 92, x: PANEL_X + 176 },
      { id: 'fishing', label: t(lang, 'mapTabFishing'), w: 80, x: PANEL_X + 268 },
    ];

    const accentG = s.add.graphics();
    for (const tb of tabSpecs) {
      const active = tb.id === this.activeTab;
      const btn = makeWoodButton(s, {
        x: tb.x,
        y: hy,
        w: tb.w,
        h: 18,
        label: tb.label,
        fontSize: 8,
        fillHex: active ? 0x3b7348 : 0x4c312b,
        hoverHex: active ? 0x4a8c59 : 0x694438,
        borderHex: active ? 0xffd54a : 0x8c5a37,
        textColor: active ? '#fff8df' : '#dfd0ba',
        onClick: () => {
          if (this.activeTab === tb.id) return;
          this.activeTab = tb.id;
          this.render();
        },
      });
      root.add(btn);
      if (active) {
        accentG.fillStyle(0xffd54a, 1);
        accentG.fillRect(Math.round(tb.x - tb.w / 2 + 4), PANEL_Y + 26, tb.w - 8, 2);
      }
    }
    root.add(accentG);

    // Right-aligned Coin chip
    const coinPillW = 66;
    const coinPillX = PANEL_X + PANEL_W - 30 - coinPillW;
    const coinPillY = hy - 8;
    const chipG = s.add.graphics();
    chipG.fillStyle(0x1c1420, 1);
    chipG.fillRect(coinPillX, coinPillY, coinPillW, 16);
    chipG.fillStyle(0x7a4f30, 1);
    chipG.fillRect(coinPillX + 1, coinPillY + 1, coinPillW - 2, 14);
    chipG.fillStyle(0x26171f, 1);
    chipG.fillRect(coinPillX + 2, coinPillY + 2, coinPillW - 4, 12);
    root.add(chipG);

    if (s.textures.exists('icons')) {
      root.add(s.add.image(coinPillX + 9, hy, 'icons', 0).setScale(0.75));
    }
    root.add(
      makePixelText(s, coinPillX + coinPillW - 5, hy - 1, `${store.state.coins}g`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd54a',
        originX: 1,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // Crisp X close button (`px + pw - 16, py + 15`, 20x18)
    root.add(
      makeWoodButton(s, {
        x: PANEL_X + PANEL_W - 16,
        y: hy,
        w: 20,
        h: 18,
        label: 'X',
        fontSize: 8,
        fillHex: 0x8c3535,
        hoverHex: 0xb54545,
        borderHex: 0xd6967a,
        textColor: '#fff5e6',
        onClick: () => this.close(),
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // TAB 1: SANCTUARY — 4-Zone Live Woodland Map
  // ---------------------------------------------------------------------------
  private renderSanctuaryTab(root: Phaser.GameObjects.Container, lang: Lang): void {
    const s = this.scene;
    const mx = PANEL_X + 14;
    const my = PANEL_Y + 34;
    const mw = 408;
    const mh = 136;
    const hw = Math.floor(mw / 2);
    const hh = Math.floor(mh / 2);
    const live = this.callbacks.getSanctuaryLive?.() ?? null;

    const g = s.add.graphics();

    // Outer brass & dark-ink map frame
    g.fillStyle(0x100a14, 0.5);
    g.fillRect(mx - 1, my, mw + 4, mh + 4);
    g.fillStyle(0x1c1420, 1);
    g.fillRect(mx - 2, my - 2, mw + 4, mh + 4);
    g.fillStyle(0xc48f4b, 1);
    g.fillRect(mx - 1, my - 1, mw + 2, mh + 2);
    g.fillStyle(0x1c1420, 1);
    g.fillRect(mx, my, mw, mh);

    // 2x2 Zone quadrants with earthy palette tints
    // NW: Mochi's Meadow
    g.fillStyle(0x5c7a3d, 1);
    g.fillRect(mx, my, hw, hh);
    g.fillStyle(0x6b8c47, 1);
    g.fillEllipse(mx + 64, my + 34, 86, 36);
    g.fillEllipse(mx + 144, my + 24, 58, 26);
    g.fillStyle(0x4d6933, 1);
    g.fillRect(mx, my, hw, 6);
    g.fillRect(mx, my, 8, hh);

    // NE: Blossom Orchard
    g.fillStyle(0x6b7c46, 1);
    g.fillRect(mx + hw, my, mw - hw, hh);
    g.fillStyle(0x7b8f50, 1);
    g.fillEllipse(mx + hw + 62, my + 34, 90, 34);
    g.fillEllipse(mx + hw + 156, my + 32, 68, 30);
    g.fillStyle(0x586938, 1);
    g.fillRect(mx + hw, my, mw - hw, 6);

    // SW: Cottage Hill
    g.fillStyle(0x546e3c, 1);
    g.fillRect(mx, my + hh, hw, mh - hh);
    g.fillStyle(0x628046, 1);
    g.fillEllipse(mx + 92, my + hh + 28, 108, 42);
    g.fillStyle(0x455c31, 1);
    g.fillRect(mx, my + mh - 7, hw, 7);
    g.fillRect(mx, my + hh, 8, mh - hh);

    // SE: Pine Cove
    g.fillStyle(0x3e5e46, 1);
    g.fillRect(mx + hw, my + hh, mw - hw, mh - hh);
    g.fillStyle(0x496d51, 1);
    g.fillEllipse(mx + hw + 96, my + hh + 34, 126, 44);
    g.fillStyle(0x2f4a37, 1);
    g.fillRect(mx + hw, my + mh - 7, mw - hw, 7);
    g.fillRect(mx + mw - 8, my + hh, 8, mh - hh);

    // Subtle Bayer-dither blend seam between adjacent quadrants
    for (let y = 0; y < mh; y += 2) {
      const thresh = BAYER_4X4[((y >> 1) & 3) * 4];
      if (thresh < 8) {
        g.fillStyle(y < hh ? 0x6b7c46 : 0x3e5e46, 0.55);
        g.fillRect(mx + hw - 2, my + y, 2, 2);
      } else {
        g.fillStyle(y < hh ? 0x5c7a3d : 0x546e3c, 0.55);
        g.fillRect(mx + hw, my + y, 2, 2);
      }
    }

    // Meandering sandy-ochre dirt paths connecting all 4 zones
    const pathRoutes: readonly (readonly [number, number][])[] = [
      // Main E-W garden road
      [
        [68, 146],
        [140, 144],
        [222, 148],
        [278, 198],
        [360, 206],
        [436, 152],
        [524, 146],
        [616, 138],
        [735, 166],
        [854, 164],
      ],
      // Castle road north spur
      [
        [436, 152],
        [438, 112],
        [462, 82],
      ],
      // West N-S lane (Well -> Campfire -> Cat Cottage)
      [
        [152, 66],
        [188, 112],
        [222, 148],
        [214, 240],
        [212, 336],
        [226, 412],
        [258, 466],
      ],
      // South E-W lane (Cottage Hill -> Pine Tide Cove)
      [
        [226, 412],
        [370, 424],
        [520, 410],
        [668, 404],
      ],
      // East N-S lane (Cedar Bridge -> Pine Ridge & Tide Cove)
      [
        [735, 166],
        [784, 250],
        [868, 324],
      ],
      [
        [784, 250],
        [706, 334],
        [668, 404],
      ],
    ];

    const drawPathStroke = (width: number, color: number, alpha = 1) => {
      g.lineStyle(width, color, alpha);
      for (const route of pathRoutes) {
        g.beginPath();
        route.forEach(([wx, wy], i) => {
          const p = projectWorldToMap(wx, wy, mx, my, mw, mh);
          if (i === 0) g.moveTo(p.x, p.y);
          else g.lineTo(p.x, p.y);
        });
        g.strokePath();
      }
    };
    drawPathStroke(6, 0x785c3c, 0.95);
    drawPathStroke(4, 0x9c7b54, 1);
    drawPathStroke(1, 0xb89668, 0.55);

    // Subtle stepping-stone plaza in front of Cat Cottage
    const cotPt = projectWorldToMap(COTTAGE_X, COTTAGE_Y, mx, my, mw, mh);
    g.fillStyle(0x785c3c, 1);
    g.fillEllipse(cotPt.x + 2, cotPt.y + 8, 26, 10);
    g.fillStyle(0xa88a63, 1);
    g.fillEllipse(cotPt.x + 2, cotPt.y + 8, 22, 7);

    // NW Koi Pond ellipse
    const pondPt = projectWorldToMap(POND_CX, POND_CY, mx, my, mw, mh);
    const pondW = Math.round((POND_RX * 2 / SANCTUARY_W) * mw);
    const pondH = Math.round((POND_RY * 2 / SANCTUARY_H) * mh);
    g.fillStyle(0x283622, 0.9);
    g.fillEllipse(pondPt.x, pondPt.y, pondW + 4, pondH + 4);
    g.fillStyle(0x8e8357, 1);
    g.fillEllipse(pondPt.x, pondPt.y, pondW + 2, pondH + 2);
    g.fillStyle(0x5eb2bd, 1);
    g.fillEllipse(pondPt.x, pondPt.y, pondW, pondH);
    g.fillStyle(0x2f7e91, 1);
    g.fillEllipse(pondPt.x, pondPt.y + 1, pondW - 6, pondH - 4);
    g.fillStyle(0x215c6e, 0.8);
    g.fillEllipse(pondPt.x + 2, pondPt.y + 2, Math.max(8, pondW - 22), Math.max(4, pondH - 10));
    // Shimmer ticks & tiny green lily pad dots
    g.fillStyle(0xd6f6fa, 0.75);
    g.fillRect(pondPt.x - 14, pondPt.y - 3, 5, 1);
    g.fillRect(pondPt.x + 6, pondPt.y + 2, 4, 1);
    g.fillStyle(0x5ca64e, 1);
    g.fillCircle(pondPt.x - 18, pondPt.y + 2, 2);
    g.fillCircle(pondPt.x + 15, pondPt.y - 3, 2);
    g.fillCircle(pondPt.x + 19, pondPt.y + 1, 1.5);
    g.fillStyle(0xffb3cd, 1);
    g.fillRect(pondPt.x + 15, pondPt.y - 4, 1, 1);

    // NE Koi Brook stream ribbon + Cedar Bridge
    const drawBrook = (wPx: number, color: number, alpha = 1) => {
      g.lineStyle(wPx, color, alpha);
      g.beginPath();
      for (let wy = 4; wy <= 262; wy += 14) {
        const p = projectWorldToMap(brookCenterX(wy), wy, mx, my, mw, mh);
        if (wy === 4) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      }
      g.strokePath();
    };
    drawBrook(13, 0x26382b, 0.85);
    drawBrook(11, 0x5eb2bd, 1);
    drawBrook(7, 0x2f7e91, 1);
    // Stream sparkles
    g.fillStyle(0xdcf9ff, 0.7);
    for (let wy = 24; wy <= 230; wy += 48) {
      const p = projectWorldToMap(brookCenterX(wy), wy, mx, my, mw, mh);
      g.fillRect(p.x - 1, p.y, 2, 1);
    }
    // Little cedar bridge across the brook
    const brPt = projectWorldToMap(BRIDGE_X, BRIDGE_Y, mx, my, mw, mh);
    g.fillStyle(0x1c1420, 1);
    g.fillRect(brPt.x - 9, brPt.y - 4, 18, 8);
    g.fillStyle(0xb87e48, 1);
    g.fillRect(brPt.x - 8, brPt.y - 3, 16, 6);
    g.fillStyle(0x7d4f28, 1);
    for (let bx = -5; bx <= 5; bx += 3) {
      g.fillRect(brPt.x + bx, brPt.y - 3, 1, 6);
    }
    g.fillStyle(0xf0c98d, 0.8);
    g.fillRect(brPt.x - 8, brPt.y - 3, 16, 1);

    // SE Pine Tide Cove pond ellipse
    const covePt = projectWorldToMap(COVE_CX, COVE_CY, mx, my, mw, mh);
    const coveW = Math.round((COVE_RX * 2 / SANCTUARY_W) * mw);
    const coveH = Math.round((COVE_RY * 2 / SANCTUARY_H) * mh);
    g.fillStyle(0x1f332c, 0.9);
    g.fillEllipse(covePt.x, covePt.y, coveW + 4, coveH + 4);
    g.fillStyle(0x707e6c, 1);
    g.fillEllipse(covePt.x, covePt.y, coveW + 2, coveH + 2);
    g.fillStyle(0x4b99ab, 1);
    g.fillEllipse(covePt.x, covePt.y, coveW, coveH);
    g.fillStyle(0x266b80, 1);
    g.fillEllipse(covePt.x, covePt.y + 1, coveW - 6, coveH - 4);
    g.fillStyle(0x194b5e, 0.85);
    g.fillEllipse(covePt.x + 4, covePt.y + 2, Math.max(8, coveW - 24), Math.max(4, coveH - 10));
    g.fillStyle(0xc8f4fa, 0.7);
    g.fillRect(covePt.x - 10, covePt.y - 2, 5, 1);
    g.fillRect(covePt.x + 12, covePt.y + 3, 4, 1);
    g.fillStyle(0x4e9450, 1);
    g.fillCircle(covePt.x - 16, covePt.y + 3, 2);
    g.fillCircle(covePt.x + 18, covePt.y - 2, 2);

    // Charming stylized canopy & foliage clusters per zone
    // NW Oak trees + wildflowers
    const oakPts: readonly [number, number, number][] = [
      [26, 20, 6], [42, 16, 5], [108, 12, 5], [18, 48, 5], [32, 60, 4], [190, 14, 5],
    ];
    for (const [ox, oy, r] of oakPts) {
      g.fillStyle(0x26381c, 0.65);
      g.fillCircle(mx + ox + 1, my + oy + 1, r);
      g.fillStyle(0x3a5929, 1);
      g.fillCircle(mx + ox, my + oy, r);
      g.fillStyle(0x578038, 1);
      g.fillCircle(mx + ox - 1, my + oy - 1, Math.max(2, r - 2));
    }
    const flowerDots: readonly [number, number, number][] = [
      [48, 38, 0xfff0a8], [74, 50, 0xffb7cc], [120, 56, 0xfff0a8], [160, 52, 0xd6efff],
      [62, 28, 0xfff5c4], [104, 48, 0xffd1e0],
    ];
    for (const [fx, fy, col] of flowerDots) {
      g.fillStyle(col, 0.9);
      g.fillRect(mx + fx, my + fy, 2, 2);
    }

    // NE Sakura canopy cluster dots
    const sakuraPts: readonly [number, number, number][] = [
      [226, 18, 6], [244, 14, 5], [234, 48, 5], [260, 52, 4], [286, 18, 5],
      [348, 16, 6], [364, 24, 5], [386, 28, 6], [358, 52, 5], [388, 54, 4],
    ];
    for (const [sx, sy, r] of sakuraPts) {
      g.fillStyle(0x45353c, 0.55);
      g.fillCircle(mx + sx + 1, my + sy + 1, r);
      g.fillStyle(0xe889b0, 1);
      g.fillCircle(mx + sx, my + sy, r);
      g.fillStyle(0xffc2db, 1);
      g.fillCircle(mx + sx - 1, my + sy - 1, Math.max(2, r - 2));
      g.fillStyle(0xffeaf2, 0.85);
      g.fillRect(mx + sx - 2, my + sy - 2, 2, 1);
    }

    // SW Cottage Hill warm Cat Cottage top-down roof + cozy garden trees
    const hillTrees: readonly [number, number, number][] = [
      [22, 84, 6], [38, 102, 5], [148, 86, 5], [176, 98, 6], [164, 118, 5], [60, 118, 4],
    ];
    for (const [tx, ty, r] of hillTrees) {
      g.fillStyle(0x24361d, 0.6);
      g.fillCircle(mx + tx + 1, my + ty + 1, r);
      g.fillStyle(0x3a572c, 1);
      g.fillCircle(mx + tx, my + ty, r);
      g.fillStyle(0x52783c, 1);
      g.fillCircle(mx + tx - 1, my + ty - 1, Math.max(2, r - 2));
    }
    // Warm Cat Cottage roof rectangle
    g.fillStyle(0x1c1420, 0.6);
    g.fillRect(cotPt.x - 10, cotPt.y - 6, 22, 15);
    g.fillStyle(0x1c1420, 1);
    g.fillRect(cotPt.x - 11, cotPt.y - 8, 22, 14);
    g.fillStyle(0xa84d34, 1);
    g.fillRect(cotPt.x - 10, cotPt.y - 7, 20, 12);
    g.fillStyle(0xd46f4a, 1);
    g.fillRect(cotPt.x - 10, cotPt.y - 7, 20, 6);
    g.fillStyle(0xffd27a, 1);
    g.fillRect(cotPt.x - 10, cotPt.y - 2, 20, 1);
    // Tiny chimney & glowing warm hearth window dots
    g.fillStyle(0x5c4c52, 1);
    g.fillRect(cotPt.x + 5, cotPt.y - 10, 4, 4);
    g.fillStyle(0xffe694, 1);
    g.fillRect(cotPt.x - 6, cotPt.y + 4, 3, 2);
    g.fillRect(cotPt.x + 3, cotPt.y + 4, 3, 2);

    // SE Pine Cove dark evergreen pine canopy clusters
    const pinePts: readonly [number, number, number][] = [
      [224, 82, 6], [242, 92, 5], [220, 114, 6], [248, 120, 5], [278, 82, 5],
      [318, 78, 5], [346, 78, 5], [392, 88, 6], [392, 114, 5], [286, 122, 4],
    ];
    for (const [pxx, pyy, r] of pinePts) {
      g.fillStyle(0x16241d, 0.65);
      g.fillCircle(mx + pxx + 1, my + pyy + 1, r);
      g.fillStyle(0x213a2d, 1);
      g.fillCircle(mx + pxx, my + pyy, r);
      g.fillStyle(0x2f543e, 1);
      g.fillCircle(mx + pxx, my + pyy - 1, Math.max(2, r - 2));
      g.fillStyle(0x4c7d5c, 1);
      g.fillRect(mx + pxx - 1, my + pyy - 2, 2, 2);
    }

    // Subtle dashed 2x2 zone divider lines
    g.fillStyle(0xfff0cc, 0.25);
    for (let y = my + 3; y < my + mh - 3; y += 8) {
      g.fillRect(mx + hw, y, 1, Math.min(4, my + mh - 3 - y));
    }
    for (let x = mx + 3; x < mx + mw - 3; x += 8) {
      g.fillRect(x, my + hh, Math.min(4, mx + mw - 3 - x), 1);
    }

    // Placed decor micro-pips (2x2 warm cream)
    const decorList = live ? live.placedDecor : store.state.placedDecor;
    for (const d of decorList) {
      const p = projectWorldToMap(d.x, d.y, mx, my, mw, mh);
      g.fillStyle(0x1c1420, 0.8);
      g.fillRect(p.x - 1, p.y - 1, 3, 3);
      g.fillStyle(0xfff0c4, 0.95);
      g.fillRect(p.x - 1, p.y - 1, 2, 2);
    }

    // Companion squad cat pips (3x3 outlined soft rose-pink)
    if (live) {
      for (const c of live.cats) {
        const p = projectWorldToMap(c.x, c.y, mx, my, mw, mh);
        g.fillStyle(0x1c1420, 1);
        g.fillRect(p.x - 2, p.y - 2, 5, 5);
        g.fillStyle(0xff96b8, 1);
        g.fillRect(p.x - 1, p.y - 1, 3, 3);
        g.fillStyle(0xffe3ed, 0.9);
        g.fillRect(p.x - 1, p.y - 1, 1, 1);
      }
    }

    // Sanctuary landmark pips
    for (const lm of SANCTUARY_LANDMARKS) {
      const p = projectWorldToMap(lm.x, lm.y, mx, my, mw, mh);
      this.drawLandmarkPip(g, p.x, p.y, lm);
    }

    // Live camera viewport frame (if live state available)
    if (live) {
      const zoom = Number.isFinite(live.camZoom) && live.camZoom > 0 ? live.camZoom : 1;
      const visW = VIEW_W / zoom;
      const visH = VIEW_H / zoom;
      const cx = live.camScrollX + VIEW_W * 0.5;
      const cy = live.camScrollY + VIEW_H * 0.5;
      const left = Math.max(0, Math.min(SANCTUARY_W, cx - visW * 0.5));
      const top = Math.max(0, Math.min(SANCTUARY_H, cy - visH * 0.5));
      const right = Math.max(0, Math.min(SANCTUARY_W, cx + visW * 0.5));
      const bottom = Math.max(0, Math.min(SANCTUARY_H, cy + visH * 0.5));
      const tl = projectWorldToMap(left, top, mx, my, mw, mh);
      const br = projectWorldToMap(right, bottom, mx, my, mw, mh);
      const vw = Math.max(8, br.x - tl.x);
      const vh = Math.max(6, br.y - tl.y);
      g.lineStyle(1, 0x1c1420, 0.65);
      g.strokeRect(tl.x - 1, tl.y - 1, vw + 2, vh + 2);
      g.lineStyle(1, 0xfff2b8, 0.88);
      g.strokeRect(tl.x, tl.y, vw, vh);
      // Crisp bright gold corner brackets
      g.fillStyle(0xffd54a, 1);
      g.fillRect(tl.x, tl.y, 4, 1);
      g.fillRect(tl.x, tl.y, 1, 4);
      g.fillRect(tl.x + vw - 4, tl.y, 4, 1);
      g.fillRect(tl.x + vw - 1, tl.y, 1, 4);
      g.fillRect(tl.x, tl.y + vh - 1, 4, 1);
      g.fillRect(tl.x, tl.y + vh - 4, 1, 4);
      g.fillRect(tl.x + vw - 4, tl.y + vh - 1, 4, 1);
      g.fillRect(tl.x + vw - 1, tl.y + vh - 4, 1, 4);
    }

    // Inner subtle top vignette edge + gold frame corner rivets
    g.fillStyle(0x140d18, 0.25);
    g.fillRect(mx, my, mw, 1);
    g.fillStyle(0xffd54a, 1);
    g.fillRect(mx - 1, my - 1, 2, 2);
    g.fillRect(mx + mw - 1, my - 1, 2, 2);
    g.fillRect(mx - 1, my + mh - 1, 2, 2);
    g.fillRect(mx + mw - 1, my + mh - 1, 2, 2);

    root.add(g);

    // Subtle zone corner labels (tucked safely in outer corners)
    root.add(
      makePixelText(s, mx + 5, my + 2, t(lang, 'zoneMeadow'), {
        color: '#e6f5c9',
        originX: 0,
        originY: 0,
        letterSpacing: 0,
      }),
    );
    root.add(
      makePixelText(s, mx + mw - 5, my + 2, t(lang, 'zoneOrchard'), {
        color: '#ffd9e8',
        originX: 1,
        originY: 0,
        letterSpacing: 0,
      }),
    );
    root.add(
      makePixelText(s, mx + 5, my + mh - 2, t(lang, 'zoneCottage'), {
        color: '#ffe6b8',
        originX: 0,
        originY: 1,
        letterSpacing: 0,
      }),
    );
    root.add(
      makePixelText(s, mx + mw - 5, my + mh - 2, t(lang, 'zoneCove'), {
        color: '#b8f0d8',
        originX: 1,
        originY: 1,
        letterSpacing: 0,
      }),
    );

    // Non-overlapping landmark labels
    for (const lm of SANCTUARY_LANDMARKS) {
      const p = projectWorldToMap(lm.x, lm.y, mx, my, mw, mh);
      const off = LANDMARK_LABEL_OFFSET[lm.id] ?? { ox: 0, oy: 10 };
      const label = lang === 'vi' ? lm.labelVi : lm.label;
      const lx = Math.max(mx + 26, Math.min(mx + mw - 26, p.x + off.ox));
      const ly = Math.max(my + 8, Math.min(my + mh - 8, p.y + off.oy));
      root.add(
        makePixelText(s, lx, ly, label, {
          color: lm.quickScene ? '#fff7d4' : '#f0e8d8',
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );
    }

    // Pulsing Hero Mochi golden-white beacon
    const heroWX = live ? live.heroX : GARDEN_ZONES[0].spawnX;
    const heroWY = live ? live.heroY : GARDEN_ZONES[0].spawnY;
    const hp = projectWorldToMap(heroWX, heroWY, mx, my, mw, mh);

    const pulseRing = s.add.graphics({ x: hp.x, y: hp.y });
    pulseRing.fillStyle(0xffe97a, 0.22);
    pulseRing.fillCircle(0, 0, 8);
    pulseRing.lineStyle(1, 0xfff7c2, 0.9);
    pulseRing.strokeCircle(0, 0, 7);
    root.add(pulseRing);
    this.activeTweens.push(
      s.tweens.add({
        targets: pulseRing,
        scaleX: 1.45,
        scaleY: 1.45,
        alpha: 0.12,
        duration: 950,
        ease: 'Sine.InOut',
        yoyo: true,
        repeat: -1,
      }),
    );

    const heroDot = s.add.graphics({ x: hp.x, y: hp.y });
    // Mini golden cat-ear triangles + crisp outlined circle beacon (r=4)
    heroDot.fillStyle(0x1c1420, 1);
    heroDot.fillTriangle(-4, -2, -3, -6, -1, -3);
    heroDot.fillTriangle(4, -2, 3, -6, 1, -3);
    heroDot.fillCircle(0, 0, 5);
    heroDot.fillStyle(0xffd54a, 1);
    heroDot.fillCircle(0, 0, 4);
    heroDot.fillStyle(0xffffff, 1);
    heroDot.fillCircle(0, 0, 2);
    root.add(heroDot);

    // Subtle hover warp reticle
    const reticle = s.add.graphics().setVisible(false);
    reticle.lineStyle(1, 0x1c1420, 0.9);
    reticle.strokeCircle(0, 0, 6);
    reticle.lineStyle(1, 0xfff5c0, 0.95);
    reticle.strokeCircle(0, 0, 5);
    reticle.fillStyle(0xffd54a, 1);
    reticle.fillRect(-1, -1, 2, 2);
    root.add(reticle);

    // Interactive map hit zone covering entire map area
    const hit = s.add
      .rectangle(mx, my, mw, mh, 0x000000, 0)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });
    hit.on('pointermove', (p: Phaser.Input.Pointer, lx: number, ly: number) => {
      const rx = Number.isFinite(lx) ? mx + lx : p.x;
      const ry = Number.isFinite(ly) ? my + ly : p.y;
      reticle.setPosition(Math.round(rx), Math.round(ry)).setVisible(true);
    });
    hit.on('pointerout', () => {
      reticle.setVisible(false);
    });
    hit.on(
      'pointerup',
      (p: Phaser.Input.Pointer, lx: number, ly: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
        sound.unlock();
        sound.uiClick();
        const clickX = Number.isFinite(lx) ? mx + lx : p.x;
        const clickY = Number.isFinite(ly) ? my + ly : p.y;
        const worldPt = unprojectMapToWorld(clickX, clickY, mx, my, mw, mh);
        this.close();
        if (this.callbacks.onWarpSanctuary) {
          this.callbacks.onWarpSanctuary(worldPt.x, worldPt.y);
        } else {
          this.callbacks.onGoGarden?.();
        }
      },
    );
    root.add(hit);

    // Tap hint subtitle above fast-travel buttons
    root.add(
      makePixelText(s, PANEL_X + PANEL_W / 2, PANEL_Y + 178, t(lang, 'mapTapHint'), {
        color: '#e8d8be',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // 4 roomy colored fast-travel zone buttons (w=96, h=20, gap=8 -> 408px exact!)
    const activeZone = live ? getZoneAtPoint(live.heroX, live.heroY) : null;
    const btnW = 96;
    const btnH = 20;
    const gap = 8;
    const btnY = PANEL_Y + 198;
    GARDEN_ZONES.forEach((zone, idx) => {
      const meta = ZONE_BUTTON_META[zone.id];
      const bx = mx + btnW / 2 + idx * (btnW + gap);
      const isHere = activeZone === zone.id;
      root.add(
        makeWoodButton(s, {
          x: bx,
          y: btnY,
          w: btnW,
          h: btnH,
          label: lang === 'vi' ? meta.vi : meta.en,
          fontSize: 8,
          fillHex: meta.fillHex,
          hoverHex: meta.hoverHex,
          borderHex: isHere ? 0xffd54a : meta.borderHex,
          textColor: isHere ? '#fffbe6' : '#f7eedc',
          onClick: () => {
            this.close();
            if (this.callbacks.onWarpSanctuary) {
              this.callbacks.onWarpSanctuary(zone.spawnX, zone.spawnY);
            } else {
              this.callbacks.onGoGarden?.();
            }
          },
        }),
      );
    });
  }

  private drawLandmarkPip(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    lm: SanctuaryLandmarkDef,
  ): void {
    switch (lm.icon) {
      case 'campfire':
        g.fillStyle(0xff9b42, 0.25);
        g.fillCircle(x, y, 6);
        g.fillStyle(0x1c1420, 1);
        g.fillCircle(x, y, 4);
        g.fillStyle(0xff8c2b, 1);
        g.fillCircle(x, y, 3);
        g.fillStyle(0xfff0a0, 1);
        g.fillCircle(x, y, 1.5);
        break;
      case 'gate':
        // Golden diamond/star pin
        g.fillStyle(0x1c1420, 1);
        g.fillTriangle(x, y - 5, x + 5, y, x - 5, y);
        g.fillTriangle(x, y + 5, x + 5, y, x - 5, y);
        g.fillStyle(0xf5c242, 1);
        g.fillTriangle(x, y - 4, x + 4, y, x - 4, y);
        g.fillTriangle(x, y + 4, x + 4, y, x - 4, y);
        g.fillStyle(0xfffbe0, 1);
        g.fillRect(x - 1, y - 1, 2, 2);
        break;
      case 'cottage':
        g.fillStyle(0x1c1420, 1);
        g.fillTriangle(x, y - 4, x + 4, y, x - 4, y);
        g.fillRect(x - 3, y, 6, 3);
        g.fillStyle(0xffcf70, 1);
        g.fillTriangle(x, y - 3, x + 3, y, x - 3, y);
        g.fillStyle(0xfff3d4, 1);
        g.fillRect(x - 2, y, 4, 2);
        break;
      case 'pond':
        g.fillStyle(0x1c1420, 1);
        g.fillCircle(x, y, 4);
        g.fillStyle(lm.color, 1);
        g.fillCircle(x, y, 3);
        g.fillStyle(0xe6fbff, 1);
        g.fillRect(x - 1, y - 1, 1, 1);
        break;
      case 'arch':
        g.fillStyle(0x1c1420, 1);
        g.fillCircle(x, y, 4);
        g.fillStyle(0xffa8cb, 1);
        g.fillCircle(x, y, 3);
        g.fillStyle(0xfff2f7, 1);
        g.fillRect(x - 1, y - 1, 2, 2);
        break;
      case 'bridge':
        g.fillStyle(0x1c1420, 1);
        g.fillRect(x - 4, y - 2, 8, 5);
        g.fillStyle(0xe6ad6e, 1);
        g.fillRect(x - 3, y - 1, 6, 3);
        break;
      case 'cave':
        g.fillStyle(0x1c1420, 1);
        g.fillTriangle(x, y - 4, x + 4, y + 3, x - 4, y + 3);
        g.fillStyle(0x9fd696, 1);
        g.fillTriangle(x, y - 3, x + 3, y + 2, x - 3, y + 2);
        break;
      default:
        g.fillStyle(0x1c1420, 1);
        g.fillCircle(x, y, 3.5);
        g.fillStyle(lm.color, 1);
        g.fillCircle(x, y, 2.5);
        g.fillStyle(0xffffff, 0.9);
        g.fillRect(x - 1, y - 1, 1, 1);
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // TAB 2: CAMPAIGN — Illustrated 10-Chapter World Map (30 Stages!)
  // ---------------------------------------------------------------------------
  private renderCampaignTab(root: Phaser.GameObjects.Container, lang: Lang): void {
    const s = this.scene;
    const mx = PANEL_X + 14;
    const my = PANEL_Y + 34;
    const mw = 408;
    const mh = 112;
    const clearedStages = store.state.clearedStages;
    const clearedSet = new Set(clearedStages);
    const frontierCh = getFrontierChapter(clearedStages);

    const g = s.add.graphics();

    // Outer brass & dark-ink atlas frame
    g.fillStyle(0x100a14, 0.5);
    g.fillRect(mx - 1, my, mw + 4, mh + 4);
    g.fillStyle(0x1c1420, 1);
    g.fillRect(mx - 2, my - 2, mw + 4, mh + 4);
    g.fillStyle(0xc9934c, 1);
    g.fillRect(mx - 1, my - 1, mw + 2, mh + 2);
    g.fillStyle(0x281e24, 1);
    g.fillRect(mx, my, mw, mh);

    // 10 geographic biome bands with soft Bayer-dithered horizontal transitions
    const bandCount = CAMPAIGN_BAND_COLORS.length;
    const bandW = mw / bandCount;
    for (let i = 0; i < bandCount; i++) {
      const bx0 = Math.round(mx + i * bandW);
      const bx1 = Math.round(mx + (i + 1) * bandW);
      g.fillStyle(CAMPAIGN_BAND_COLORS[i], 1);
      g.fillRect(bx0, my, bx1 - bx0, mh);
      // Warm horizon highlight band across upper third
      g.fillStyle(0xfff0cf, i === 7 ? 0.04 : 0.08);
      g.fillRect(bx0, my, bx1 - bx0, 26);
      // Deeper grounding lower strip
      g.fillStyle(0x140d18, 0.14);
      g.fillRect(bx0, my + mh - 20, bx1 - bx0, 20);
    }
    // 4x4 Bayer dithering across band borders (2px cells)
    for (let i = 0; i < bandCount - 1; i++) {
      const seamX = Math.round(mx + (i + 1) * bandW);
      const leftCol = CAMPAIGN_BAND_COLORS[i];
      const rightCol = CAMPAIGN_BAND_COLORS[i + 1];
      for (let y = 0; y < mh; y += 2) {
        const row = (y >> 1) & 3;
        for (let ox = -6; ox < 6; ox += 2) {
          const tFrac = (ox + 6) / 12; // 0 = left, 1 = right
          const bayer = (BAYER_4X4[row * 4 + (((ox + 6) >> 1) & 3)] + 0.5) / 16;
          if (tFrac < 0.5 && tFrac > bayer * 0.65) {
            g.fillStyle(rightCol, 0.85);
            g.fillRect(seamX + ox, my + y, 2, 2);
          } else if (tFrac >= 0.5 && (1 - tFrac) > bayer * 0.65) {
            g.fillStyle(leftCol, 0.85);
            g.fillRect(seamX + ox, my + y, 2, 2);
          }
        }
      }
    }

    // Scenic mini atlas flourishes (hills, waves, petals, volcano peaks, glacier, stars, coral, clouds)
    // Meadow gentle hills (Ch.1-2)
    g.fillStyle(0x4b6333, 0.55);
    g.fillEllipse(mx + 28, my + 48, 36, 14);
    g.fillEllipse(mx + 68, my + 86, 40, 14);
    // Harbor ripples (Ch.3)
    g.fillStyle(0x9ceeff, 0.28);
    g.fillRect(mx + 92, my + 24, 14, 1);
    g.fillRect(mx + 104, my + 50, 16, 1);
    g.fillRect(mx + 96, my + 92, 12, 1);
    // Sakura floating petal cluster (Ch.4)
    g.fillStyle(0xffcce2, 0.6);
    g.fillRect(mx + 136, my + 62, 2, 2);
    g.fillRect(mx + 150, my + 82, 2, 2);
    g.fillRect(mx + 162, my + 56, 2, 2);
    g.fillRect(mx + 144, my + 22, 2, 2);
    // Volcano peak & embers (Ch.6)
    g.fillStyle(0x30191c, 0.6);
    g.fillTriangle(mx + 222, my + 98, mx + 238, my + 68, mx + 256, my + 98);
    g.fillStyle(0xff8442, 0.7);
    g.fillRect(mx + 236, my + 69, 4, 2);
    g.fillRect(mx + 230, my + 56, 2, 2);
    g.fillRect(mx + 248, my + 62, 2, 2);
    // Glacier ice shelves (Ch.7)
    g.fillStyle(0xb8f6ff, 0.35);
    g.fillTriangle(mx + 264, my + 52, mx + 276, my + 34, mx + 288, my + 52);
    g.fillTriangle(mx + 278, my + 52, mx + 290, my + 38, mx + 300, my + 52);
    // Starlight stars (Ch.8)
    g.fillStyle(0xf0e0ff, 0.78);
    const stars: readonly [number, number][] = [
      [300, 14], [312, 62], [326, 20], [334, 80], [306, 94], [324, 52],
    ];
    for (const [sx, sy] of stars) g.fillRect(mx + sx, my + sy, 2, 2);
    // Coral ripples (Ch.9)
    g.fillStyle(0x8efae8, 0.32);
    g.fillCircle(mx + 346, my + 30, 3);
    g.fillCircle(mx + 356, my + 48, 2);
    // Golden Sky Palace pixel clouds (Ch.10)
    g.fillStyle(0xfff4cf, 0.42);
    g.fillEllipse(mx + 386, my + 66, 30, 8);
    g.fillEllipse(mx + 374, my + 90, 26, 7);
    g.fillEllipse(mx + 394, my + 24, 20, 6);

    // Subtle parchment/cartography inner hairline & grid ticks
    g.lineStyle(1, 0xffe9bd, 0.14);
    g.strokeRect(mx + 3, my + 3, mw - 6, mh - 6);

    // Compute pixel coordinates for all 10 chapter nodes
    const nodePos = CAMPAIGN_MAP_NODES.map((node) => ({
      node,
      x: Math.round(mx + node.nx * mw),
      y: Math.round(my + 26 + node.ny * (mh - 46)),
      prog: getChapterProgress(node.chapter, clearedStages),
    }));

    // Winding dotted golden road connecting chapters 1 -> 2 -> ... -> 10
    for (let i = 0; i < nodePos.length - 1; i++) {
      const a = nodePos[i];
      const b = nodePos[i + 1];
      const isLit = a.prog.allCleared || a.prog.bossCleared;
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5 + (i % 2 === 0 ? -9 : 9);
      const steps = 11;
      for (let st = 1; st < steps; st++) {
        const u = st / steps;
        const inv = 1 - u;
        const dx = Math.round(inv * inv * a.x + 2 * inv * u * midX + u * u * b.x);
        const dy = Math.round(inv * inv * a.y + 2 * inv * u * midY + u * u * b.y);
        g.fillStyle(0x1c1420, 0.9);
        g.fillCircle(dx, dy, 2.2);
        g.fillStyle(isLit ? 0xffd54a : 0x8f7458, 1);
        g.fillCircle(dx, dy, 1.4);
      }
    }

    // Crisp Compass Rose in bottom-left corner (kept clear of Ch.1 emblem & pip bar)
    const crx = mx + 13;
    const cry = my + mh - 12;
    g.fillStyle(0x1c1420, 0.78);
    g.fillCircle(crx, cry, 8);
    g.lineStyle(1, 0xd4a45c, 0.75);
    g.strokeCircle(crx, cry, 7);
    // N / S / E / W diamond tips
    g.fillStyle(0xffd54a, 1);
    g.fillTriangle(crx, cry - 7, crx + 2, cry, crx - 2, cry);
    g.fillStyle(0xa87c4a, 1);
    g.fillTriangle(crx, cry + 7, crx + 2, cry, crx - 2, cry);
    g.fillTriangle(crx + 7, cry, crx, cry + 2, crx, cry - 2);
    g.fillTriangle(crx - 7, cry, crx, cry + 2, crx, cry - 2);
    g.fillStyle(0xfff7d4, 1);
    g.fillCircle(crx, cry, 1.5);

    // Subtle total progress pill in top-right (`X / 30 ★`)
    const pillW = 54;
    const pillH = 13;
    const pillX = mx + mw - pillW - 4;
    const pillY = my + 2;
    g.fillStyle(0x1c1420, 0.92);
    g.fillRect(pillX, pillY, pillW, pillH);
    g.lineStyle(1, 0xc9934c, 0.95);
    g.strokeRect(pillX, pillY, pillW, pillH);

    // Gold corner rivets on atlas frame
    g.fillStyle(0xffd54a, 1);
    g.fillRect(mx - 1, my - 1, 2, 2);
    g.fillRect(mx + mw - 1, my - 1, 2, 2);
    g.fillRect(mx - 1, my + mh - 1, 2, 2);
    g.fillRect(mx + mw - 1, my + mh - 1, 2, 2);

    root.add(g);

    // Total cleared text inside top-right pill
    const totalCleared = STAGES.reduce((acc, st) => acc + (clearedSet.has(st.id) ? 1 : 0), 0);
    root.add(
      makePixelText(s, pillX + pillW / 2, pillY + pillH / 2 - 1, `${totalCleared} / ${STAGES.length} ★`, {
        color: '#ffd54a',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // Render all 10 clickable chapter nodes
    for (const item of nodePos) {
      const { node, x, y, prog } = item;
      const isSelected = node.chapter === this.selectedChapter;
      const isFrontier = node.chapter === frontierCh;

      if (isSelected) {
        const ring = s.add.graphics({ x, y });
        ring.fillStyle(0xffd54a, 0.22);
        ring.fillCircle(0, 0, 16);
        ring.lineStyle(2, 0xffd54a, 0.95);
        ring.strokeCircle(0, 0, 15);
        root.add(ring);
        this.activeTweens.push(
          s.tweens.add({
            targets: ring,
            scaleX: 1.16,
            scaleY: 1.16,
            alpha: 0.45,
            duration: 820,
            ease: 'Sine.InOut',
            yoyo: true,
            repeat: -1,
          }),
        );
      }

      const ng = s.add.graphics();
      // Drop shadow
      ng.fillStyle(0x100814, 0.55);
      ng.fillCircle(x + 1, y + 2, 12);
      // Outer dark outline
      ng.fillStyle(0x1c1420, 1);
      ng.fillCircle(x, y, 12);
      // Biome ring (gold highlight if selected or mastered)
      ng.fillStyle(isSelected || prog.allCleared ? 0xffd54a : node.ringHex, 1);
      ng.fillCircle(x, y, 11);
      // Inner biome fill
      ng.fillStyle(node.fillHex, 1);
      ng.fillCircle(x, y, 9);
      // Soft top sheen crescent
      ng.fillStyle(0xffffff, 0.22);
      ng.fillEllipse(x, y - 4, 11, 4);

      // Tiny crown/frontier dot at top-right of emblem
      if (prog.allCleared) {
        ng.fillStyle(0x1c1420, 1);
        ng.fillCircle(x + 8, y - 8, 3.5);
        ng.fillStyle(0xffd54a, 1);
        ng.fillCircle(x + 8, y - 8, 2.3);
      } else if (isFrontier) {
        ng.fillStyle(0x1c1420, 1);
        ng.fillCircle(x + 8, y - 8, 3);
        ng.fillStyle(0x7ef2ff, 1);
        ng.fillCircle(x + 8, y - 8, 1.8);
      }

      // Mini 3-pip cleared bar directly beneath node
      const pipY = y + 14;
      for (let pi = 0; pi < 3; pi++) {
        const stIdx = prog.stageIndices[pi];
        const st = stIdx !== undefined ? STAGES[stIdx] : undefined;
        const done = st ? clearedSet.has(st.id) : false;
        const px0 = x - 10 + pi * 7;
        ng.fillStyle(0x1c1420, 1);
        ng.fillRect(px0, pipY, 6, 4);
        ng.fillStyle(done ? (pi === 2 ? 0xffd54a : 0x7ee068) : 0x3b2a2f, 1);
        ng.fillRect(px0 + 1, pipY + 1, 4, 2);
      }
      root.add(ng);

      // Crisp bold chapter number
      root.add(
        makePixelText(s, x, y - 1, String(node.chapter), {
          color: isSelected ? '#fffbe6' : '#fff4dc',
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );

      // Compact non-overlapping biome short tag
      const tagText = lang === 'vi' ? node.shortTagVi : node.shortTag;
      const isUpper = node.ny < 0.5;
      let tagX = x;
      let tagY = isUpper ? y - 20 : y + 25;
      if (node.chapter === 1) {
        // Keep well clear of the bottom-left compass rose
        tagY = y - 20;
      } else if (node.chapter === 10) {
        // Sit snugly between top-right progress pill (y=15) and node top (y=31)
        tagX = mx + mw - 4;
        tagY = y - 20;
      }
      root.add(
        makePixelText(s, tagX, tagY, tagText, {
          color: isSelected ? '#ffe88a' : '#f2e4cc',
          originX: node.chapter === 10 ? 1 : 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );

      // Interactive node hit zone
      const nHit = s.add
        .rectangle(x, y + 2, 28, 34, 0x000000, 0)
        .setInteractive({ useHandCursor: true });
      nHit.on(
        'pointerup',
        (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
          ev.stopPropagation();
          sound.unlock();
          sound.uiClick();
          if (this.selectedChapter !== node.chapter) {
            this.selectedChapter = node.chapter;
            this.render();
          }
        },
      );
      root.add(nHit);
    }

    // Bottom Selected Chapter Detail Strip (`y = py + 152 .. py + 214`, h=62)
    const dx = PANEL_X + 14;
    const dy = PANEL_Y + 152;
    const dw = 408;
    const dh = 62;
    const selNode =
      CAMPAIGN_MAP_NODES.find((n) => n.chapter === this.selectedChapter) ?? CAMPAIGN_MAP_NODES[0];
    const selProg = getChapterProgress(selNode.chapter, clearedStages);
    const bossDef = ENEMIES[selNode.bossId];

    const dg = s.add.graphics();
    drawWoodPanel(dg, dx, dy, dw, dh, 0x362328, 0xa16c40, 0.98);
    // Dark top info bar inside detail strip
    dg.fillStyle(0x26171e, 0.95);
    dg.fillRect(dx + 4, dy + 4, dw - 8, 21);
    dg.fillStyle(0x1c1420, 1);
    dg.fillRect(dx + 4, dy + 25, dw - 8, 1);
    // Colored chapter emblem pip next to title
    dg.fillStyle(0x1c1420, 1);
    dg.fillCircle(dx + 14, dy + 14, 5);
    dg.fillStyle(selNode.ringHex, 1);
    dg.fillCircle(dx + 14, dy + 14, 4);
    dg.fillStyle(selNode.fillHex, 1);
    dg.fillCircle(dx + 14, dy + 14, 3);
    // Vertical brass divider between 3 stage buttons and special modes
    dg.fillStyle(0x1c1420, 1);
    dg.fillRect(dx + 229, dy + 31, 2, 23);
    dg.fillStyle(0x8c5a37, 0.85);
    dg.fillRect(dx + 230, dy + 31, 1, 23);
    root.add(dg);

    const chName = lang === 'vi' ? selProg.nameVi : selProg.name;
    const chTitleTxt = makePixelText(s, dx + 23, dy + 14, `CH.${selProg.chapter} • ${chName}`, {
      color: '#ffe394',
      originX: 0,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(chTitleTxt);

    const bossTag = lang === 'vi' ? 'TRÙM' : 'BOSS';
    const bossName = bossDef ? (lang === 'vi' ? bossDef.nameVi : bossDef.name) : '';
    const bossX = Math.max(dx + 146, Math.round(chTitleTxt.x + chTitleTxt.getTextBounds(false).local.width + 14));
    root.add(
      makePixelText(s, bossX, dy + 14, `★ ${bossTag}: ${bossName}`, {
        color: '#ffbfa8',
        originX: 0,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    root.add(
      makePixelText(s, dx + dw - 10, dy + 14, `${selProg.clearedCount}/${selProg.totalCount} ★`, {
        color: selProg.allCleared ? '#8ef086' : '#ffd54a',
        originX: 1,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // Action button row (`y = py + 195`)
    const rowY = PANEL_Y + 195;
    const stBtnW = 66;
    const stBtnH = 22;
    selProg.stageIndices.slice(0, 3).forEach((stageIdx, i) => {
      const st = STAGES[stageIdx];
      const isCleared = clearedSet.has(st.id);
      const isBoss = Boolean(st.bossId);
      const code = `${st.chapter}-${st.number}`;
      const label = isBoss
        ? isCleared
          ? `${code} ★ ✓`
          : `${code} ★`
        : isCleared
          ? `${code} ✓`
          : code;

      const fillHex = isCleared ? 0x396b43 : isBoss ? 0x873038 : 0x6e3a32;
      const hoverHex = isCleared ? 0x488554 : isBoss ? 0xa63c46 : 0x8c4b41;
      const borderHex = isBoss ? 0xffd54a : isCleared ? 0x8ef086 : 0xd49664;
      const bx = dx + 10 + stBtnW / 2 + i * (stBtnW + 6);

      root.add(
        makeWoodButton(s, {
          x: bx,
          y: rowY,
          w: stBtnW,
          h: stBtnH,
          label,
          fontSize: 8,
          fillHex,
          hoverHex,
          borderHex,
          textColor: isBoss ? '#fff4c4' : '#fff5df',
          onClick: () => {
            this.close();
            this.callbacks.onGoStage(stageIdx);
          },
        }),
      );
    });

    // BOSS RUSH quick launch button (`w=78, h=22`, purple-gold)
    root.add(
      makeWoodButton(s, {
        x: dx + 240 + 39,
        y: rowY,
        w: 78,
        h: stBtnH,
        label: lang === 'vi' ? 'ĐẤU TRÙM' : 'BOSS RUSH',
        fontSize: 8,
        fillHex: 0x593475,
        hoverHex: 0x704394,
        borderHex: 0xffd54a,
        textColor: '#fff2c2',
        onClick: () => {
          this.close();
          this.callbacks.onGoStage(selProg.firstStageIdx, { bossRush: true });
        },
      }),
    );

    // Endless Wave quick launch button (`w=70, h=22`, indigo-cyan)
    root.add(
      makeWoodButton(s, {
        x: dx + 324 + 35,
        y: rowY,
        w: 70,
        h: stBtnH,
        label: lang === 'vi' ? '∞ ĐỢT' : '∞ WAVE',
        fontSize: 8,
        fillHex: 0x2b4d78,
        hoverHex: 0x39659c,
        borderHex: 0x7ee3ff,
        textColor: '#e6f9ff',
        onClick: () => {
          this.close();
          this.callbacks.onGoStage(selProg.firstStageIdx, { endless: true });
        },
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // TAB 3: FISHING — 8-Biome Fishing Atlas (4 cols x 2 rows)
  // ---------------------------------------------------------------------------
  private renderFishingTab(root: Phaser.GameObjects.Container, lang: Lang): void {
    const s = this.scene;
    const startX = PANEL_X + 14;
    const rowY0 = PANEL_Y + 36;
    const cardW = 96;
    const cardH = 76;
    const gapX = 8;
    const gapY = 8;

    const unlockedSet = new Set(store.state.unlockedSpots);
    const activeSpot = store.state.activeFishingSpot;
    const fishDex = store.state.fishDex;

    FISHING_SPOTS.slice(0, 8).forEach((spot, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const cx = startX + col * (cardW + gapX);
      const cy = rowY0 + row * (cardH + gapY);
      const isUnlocked = unlockedSet.has(spot.id);
      const isActive = activeSpot === spot.id;
      const prog = getFishingSpotProgress(spot.id, fishDex);
      const hasShiny =
        prog.shinySpecies > 0 ||
        FISH_CATALOG.some((f) => f.spots.includes(spot.id) && Boolean(fishDex[f.id]?.hasShiny));

      const card = s.add.container(cx, cy);
      const cg = s.add.graphics();

      // Card drop shadow & cozy wood frame
      cg.fillStyle(0x0f0914, 0.45);
      cg.fillRect(2, 2, cardW, cardH);
      cg.fillStyle(0x1c1420, 1);
      cg.fillRect(0, 0, cardW, cardH);
      cg.fillStyle(isActive ? 0xffd54a : isUnlocked ? 0x99653c : 0x594446, 1);
      cg.fillRect(1, 1, cardW - 2, cardH - 2);
      cg.fillStyle(isUnlocked ? 0x38252c : 0x291c23, 1);
      cg.fillRect(2, 2, cardW - 4, cardH - 4);

      // Mini cross-section sky + layered pixel water swatch band (`90x22`)
      this.drawSpotSwatch(cg, 3, 3, 90, 22, spot, isUnlocked, isActive);

      // Subtle brass corner rivets for active spot
      if (isActive) {
        cg.fillStyle(0xfff4b0, 1);
        cg.fillRect(1, 1, 2, 2);
        cg.fillRect(cardW - 3, 1, 2, 2);
        cg.fillRect(1, cardH - 3, 2, 2);
        cg.fillRect(cardW - 3, cardH - 3, 2, 2);
      }

      card.add(cg);

      // Spot name (EN/VI, crisp 13px native)
      const spotName = lang === 'vi' ? spot.nameVi : spot.name;
      card.add(
        makePixelText(s, cardW / 2, 33, spotName, {
          color: isUnlocked ? (isActive ? '#fff7d4' : '#f7ebd4') : '#c2b0a8',
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );

      // Species progress `caught/total` (+ ★ if complete, + golden dot if shiny caught!)
      const progLabel = prog.complete
        ? `${prog.caughtSpecies}/${prog.totalSpecies} ★`
        : `${prog.caughtSpecies}/${prog.totalSpecies}`;
      const progTxt = makePixelText(s, cardW / 2 - (hasShiny ? 4 : 0), 46, progLabel, {
        color: prog.complete ? '#8ef086' : isUnlocked ? '#a8e2ea' : '#968790',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      });
      card.add(progTxt);

      if (hasShiny) {
        const pwLocal = progTxt.getTextBounds(false).local.width;
        const dotX = Math.round(progTxt.x + pwLocal * 0.5 + 5);
        const sg = s.add.graphics();
        sg.fillStyle(0x1c1420, 1);
        sg.fillCircle(dotX, 46, 3);
        sg.fillStyle(0xffd54a, 1);
        sg.fillCircle(dotX, 46, 2);
        sg.fillStyle(0xffffff, 1);
        sg.fillRect(dotX - 1, 45, 1, 1);
        card.add(sg);
      }

      // Bottom action button (`FISH ▶` / `CÂU ▶` or unlock cost `${cost}g`)
      if (isUnlocked) {
        card.add(
          makeWoodButton(s, {
            x: cardW / 2,
            y: 62,
            w: 84,
            h: 18,
            label: t(lang, 'mapFishNow'),
            fontSize: 8,
            fillHex: isActive ? 0x2b7d82 : 0x255b69,
            hoverHex: isActive ? 0x379ba1 : 0x317687,
            borderHex: isActive ? 0xffd54a : 0x6ec9c4,
            textColor: isActive ? '#fffbe6' : '#e6f9fc',
            onClick: () => {
              store.setSpot(spot.id);
              this.close();
              this.callbacks.onGoFishing(spot.id);
            },
          }),
        );
      } else {
        const canAfford = store.state.coins >= spot.unlockCost;
        card.add(
          makeWoodButton(s, {
            x: cardW / 2,
            y: 62,
            w: 84,
            h: 18,
            label: `${spot.unlockCost}g`,
            fontSize: 8,
            fillHex: canAfford ? 0x7d5824 : 0x3d2c34,
            hoverHex: canAfford ? 0x9c6f2e : 0x4a363f,
            borderHex: canAfford ? 0xffd54a : 0x6b535c,
            textColor: canAfford ? '#fff5c4' : '#b59ba4',
            onClick: () => {
              const ok = store.unlockSpot(spot.id, spot.unlockCost);
              if (ok) {
                sound.coin();
                this.render();
              } else {
                // Brief tactile micro-shake when short on coins
                this.scene.tweens.killTweensOf(card);
                card.setX(cx);
                this.activeTweens.push(
                  this.scene.tweens.add({
                    targets: card,
                    x: cx + 3,
                    duration: 42,
                    yoyo: true,
                    repeat: 3,
                    ease: 'Sine.InOut',
                    onComplete: () => {
                      if (card.active) card.setX(cx);
                    },
                  }),
                );
              }
            },
          }),
        );
      }

      root.add(card);
    });

    // Compact bottom summary line (`y = py + 207`)
    const barY = PANEL_Y + 200;
    const bg = s.add.graphics();
    bg.fillStyle(0x1c1420, 1);
    bg.fillRect(startX, barY, 408, 17);
    bg.fillStyle(0x6e472f, 1);
    bg.fillRect(startX + 1, barY + 1, 406, 15);
    bg.fillStyle(0x25171f, 1);
    bg.fillRect(startX + 2, barY + 2, 404, 13);
    root.add(bg);

    const midY = barY + 8;
    const totalCaught = FISH_CATALOG.reduce(
      (acc, f) => acc + ((fishDex[f.id]?.caughtCount ?? 0) > 0 ? 1 : 0),
      0,
    );
    const totalShinies = FISH_CATALOG.reduce(
      (acc, f) => acc + (fishDex[f.id]?.hasShiny ? 1 : 0),
      0,
    );

    if (s.textures.exists('icons')) {
      root.add(s.add.image(startX + 11, midY, 'icons', 1).setScale(0.75));
    }
    const dexLabel = t(lang, 'dex');
    const summaryLeft =
      totalShinies > 0
        ? `${dexLabel}: ${totalCaught} / ${FISH_CATALOG.length} • ★ ${totalShinies}`
        : `${dexLabel}: ${totalCaught} / ${FISH_CATALOG.length}`;
    root.add(
      makePixelText(s, startX + 21, midY - 1, summaryLeft, {
        color: '#d4f2f7',
        originX: 0,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    const rodDef = ROD_MAP[store.state.equippedRod] ?? ROD_MAP.bamboo;
    const rodLabel = lang === 'vi' ? 'Cần' : 'Rod';
    const rodName = lang === 'vi' ? rodDef.nameVi : rodDef.name;
    root.add(
      makePixelText(s, startX + 400, midY - 1, `${rodLabel}: ${rodName}`, {
        color: rodDef.colorHex,
        originX: 1,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );
  }

  private drawSpotSwatch(
    g: Phaser.GameObjects.Graphics,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    spot: FishingSpotDef,
    isUnlocked: boolean,
    isActive: boolean,
  ): void {
    const sky = SKY_SWATCH_STOPS[spot.skyPreset] ?? SKY_SWATCH_STOPS.sunset;
    const [foam, shallow, mid, deep] = spot.waterColors;

    // Sky 4-band gradient (10px tall)
    g.fillStyle(sky[0], 1);
    g.fillRect(sx, sy, sw, 3);
    g.fillStyle(sky[1], 1);
    g.fillRect(sx, sy + 3, sw, 3);
    g.fillStyle(sky[2], 1);
    g.fillRect(sx, sy + 6, sw, 2);
    g.fillStyle(sky[3], 1);
    g.fillRect(sx, sy + 8, sw, 2);

    // Subtle sky celestial accents
    if (spot.skyPreset === 'sunset' || spot.skyPreset === 'dusk' || spot.skyPreset === 'day') {
      g.fillStyle(0xfff7cf, 0.9);
      g.fillCircle(sx + sw - 16, sy + 7, 3);
    } else if (spot.skyPreset === 'night') {
      g.fillStyle(0xe6f2ff, 0.95);
      g.fillCircle(sx + 16, sy + 4, 2);
      g.fillRect(sx + 42, sy + 2, 1, 1);
      g.fillRect(sx + 68, sy + 4, 1, 1);
      g.fillRect(sx + 56, sy + 6, 1, 1);
    } else if (spot.skyPreset === 'sakura') {
      g.fillStyle(0xffe0ec, 0.9);
      g.fillRect(sx + 14, sy + 3, 2, 1);
      g.fillRect(sx + 38, sy + 5, 2, 1);
      g.fillRect(sx + 64, sy + 2, 2, 1);
    } else if (spot.skyPreset === 'aurora') {
      g.fillStyle(0x7efad4, 0.55);
      g.fillRect(sx + 10, sy + 2, 26, 2);
      g.fillRect(sx + 28, sy + 4, 34, 2);
      g.fillStyle(0xe6fbff, 0.9);
      g.fillRect(sx + 74, sy + 2, 1, 1);
    } else if (spot.skyPreset === 'volcano') {
      g.fillStyle(0xffe08a, 0.85);
      g.fillRect(sx + 20, sy + 3, 1, 1);
      g.fillRect(sx + 48, sy + 2, 1, 1);
      g.fillRect(sx + 70, sy + 5, 1, 1);
    }

    // Layered cross-section pixel water (12px tall)
    g.fillStyle(shallow, 1);
    g.fillRect(sx, sy + 10, sw, 4);
    g.fillStyle(mid, 1);
    g.fillRect(sx, sy + 14, sw, 4);
    g.fillStyle(deep, 1);
    g.fillRect(sx, sy + 18, sw, sh - 18);

    // Scalloped pixel wave foam crest
    g.fillStyle(foam, 0.95);
    for (let x = 0; x < sw; x += 6) {
      const crestY = sy + 10 + ((x / 6) % 2 === 0 ? 0 : 1);
      g.fillRect(sx + x, crestY, 4, 1);
    }

    // Tiny fish silhouette & bottom kelp blades
    g.fillStyle(foam, 0.4);
    g.fillRect(sx + 24, sy + 15, 4, 2);
    g.fillRect(sx + 22, sy + 15, 1, 1);
    g.fillRect(sx + 62, sy + 17, 3, 1);
    g.fillStyle(0x162b26, 0.55);
    g.fillRect(sx + 9, sy + 18, 2, 4);
    g.fillRect(sx + 79, sy + 17, 2, 5);

    // Dim locked swatches for clear unlock hierarchy
    if (!isUnlocked) {
      g.fillStyle(0x0c0810, 0.42);
      g.fillRect(sx, sy, sw, sh);
    }

    // Crisp bottom divider under swatch
    g.fillStyle(0x1c1420, 1);
    g.fillRect(sx, sy + sh, sw, 1);

    // Active biome indicator dot in top-right corner of swatch
    if (isActive) {
      g.fillStyle(0x1c1420, 1);
      g.fillCircle(sx + sw - 5, sy + 5, 3);
      g.fillStyle(0xffd54a, 1);
      g.fillCircle(sx + sw - 5, sy + 5, 2);
    }
  }
}
