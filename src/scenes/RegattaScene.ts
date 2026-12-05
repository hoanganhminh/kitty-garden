import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { CAT_BREEDS } from '../data/cats.ts';
import { t, type Lang } from '../data/i18n.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import {
  playSceneEnterTransition,
  transitionToScene,
  type TransitionStyle,
} from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { totalBagFishCount } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import {
  BASE_BOAT_SPEED,
  BOAT_SKIN_MAP,
  BOAT_SKINS,
  BROOK_MAX_Y,
  BROOK_MIN_Y,
  COURSE_LENGTH,
  createRegattaRun,
  REGATTA_PROP_FRAME,
  stepRegattaRun,
  type BoatSkinId,
  type RegattaEntity,
  type RegattaRank,
  type RegattaRunState,
} from '../systems/regattaSim.ts';
import { store } from '../systems/store.ts';
import {
  bindAchievementToast,
  drawWoodPanel,
  fitPixelText,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
} from '../ui/PixelUi.ts';

const VIEW_W = 480;
const VIEW_H = 270;

const TOP_BANK_H = 62;
const BOT_BANK_Y = 218;
const PLAYER_SCREEN_X = 108;
const START_LINE_X = 24;
const BANK_LOOP = 640;

const DOCK_W = 392;
const DOCK_H = 164;
const DOCK_X = Math.round((VIEW_W - DOCK_W) / 2);
const DOCK_Y = Math.round((VIEW_H - DOCK_H) / 2);

const RES_W = 298;
const RES_H = 180;

const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

const RANK_STYLE: Record<RegattaRank, { text: string; hex: number; ring: number; fill: number }> = {
  S: { text: '#ffe45e', hex: 0xffe45e, ring: 0xf5b836, fill: 0x4a341a },
  A: { text: '#7efaff', hex: 0x7efaff, ring: 0x4cc7d6, fill: 0x1b3c47 },
  B: { text: '#a8eb72', hex: 0xa8eb72, ring: 0x6cb84c, fill: 0x243d22 },
  C: { text: '#f2dec2', hex: 0xf2dec2, ring: 0xb8966e, fill: 0x3b2c25 },
};

const MILESTONE_XS: readonly { x: number; label: string }[] = [
  { x: 650, label: '25%' },
  { x: 1300, label: '50%' },
  { x: 1950, label: '75%' },
];

interface RegattaSceneData {
  __transStyle?: TransitionStyle;
  openBoats?: boolean;
}

interface BankPropVisual {
  img: Phaser.GameObjects.Image;
  loopX: number;
  baseY: number;
  swayAmp: number;
  swaySpeed: number;
  phase: number;
}

interface SunkenPebble {
  loopX: number;
  y: number;
  rx: number;
  ry: number;
  color: number;
  highlight: boolean;
}

interface WaterGlint {
  loopX: number;
  y: number;
  w: number;
  phase: number;
  speed: number;
  cross: boolean;
}

interface UnderwaterKoi {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  phase: number;
  bodyHex: number;
  spotHex: number;
}

interface DriftingPetal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
  color: number;
}

interface WakeDrop {
  wx: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: number;
}

interface WaterRipple {
  wx: number;
  y: number;
  age: number;
  life: number;
  startR: number;
  maxR: number;
  color: number;
  alpha: number;
}

interface SpeedStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
  color: number;
}

interface EntityVisual {
  sprite: Phaser.GameObjects.Image;
  kind: RegattaEntity['kind'];
}

interface RivalVisual {
  id: 'duck' | 'frog';
  sprite: Phaser.GameObjects.Image;
  tagBg: Phaser.GameObjects.Graphics;
  tagTxt: Phaser.GameObjects.BitmapText;
  edgePip: Phaser.GameObjects.Graphics;
}

function posMod(v: number, m: number): number {
  return ((v % m) + m) % m;
}

function topShoreY(worldX: number): number {
  return TOP_BANK_H + Math.round(Math.sin(worldX * 0.024) * 1.5 + Math.cos(worldX * 0.068 + 0.6) * 0.9);
}

function botShoreY(worldX: number): number {
  return BOT_BANK_Y + Math.round(Math.sin(worldX * 0.028 + 1.5) * 1.4 + Math.cos(worldX * 0.072 + 0.3) * 0.9);
}

function formatPlace(place: number, lang: Lang): string {
  if (lang === 'vi') return `H${place}/3`;
  if (place === 1) return '1ST/3';
  if (place === 2) return '2ND/3';
  return '3RD/3';
}

function formatPlaceBanner(place: number, lang: Lang): string {
  if (lang === 'vi') {
    if (place === 1) return 'HẠNG 1!';
    if (place === 2) return 'HẠNG 2';
    return 'HẠNG 3';
  }
  if (place === 1) return '1ST!';
  if (place === 2) return '2ND';
  return '3RD';
}

function placeColorHex(place: number): string {
  if (place === 1) return '#ffe45e';
  if (place === 2) return '#9ee8ff';
  return '#ffd2a6';
}

function formatBonusTag(speedBonus: number, turnBonus: number, lang: Lang): string {
  const spd = Math.round((speedBonus - 1) * 100);
  const trn = Math.round((turnBonus - 1) * 100);
  if (spd === 0 && trn === 0) {
    return lang === 'vi' ? '• THUYỀN CƠ BẢN' : '• CLASSIC HULL';
  }
  return lang === 'vi' ? `⚡+${spd}% • LÁI+${trn}%` : `⚡+${spd}% • TRN+${trn}%`;
}

/**
 * Mini-Game #5A: Paper Boat Regatta (`480x270`).
 * Cozy side-scrolling Blossom Orchard koi brook racing with 4 origami boat hulls
 * (also floated live on the GardenScene Koi Pond!), friendly duck & frog rivals,
 * glowing cyan chevron boosts, rotating lotus swirls, golden star petals,
 * smooth keyboard / touch-drag / portrait deck controls, and crisp pixel UI.
 */
export class RegattaScene extends Phaser.Scene {
  private enterTransStyle: TransitionStyle = 'bayer';
  private pendingOpenBoats = false;

  private run!: RegattaRunState;
  private raceSeedCounter = 0;
  private elapsedVisualSec = 0;
  private petalCombo = 0;
  private petalComboTimer = 0;
  private wakeSpawnTimer = 0;
  private rivalWakeTimer = 0;
  private rippleSpawnTimer = 0;
  private boostStreakTimer = 0;
  private mobileSyncTimer = 0;
  private hintTimer = 0;
  private hintSteerAccum = 0;
  private hintDismissed = false;
  private demoFrozen = false;
  private resultRecorded = false;
  private exiting = false;
  private cleanedUp = false;
  private pointerConsumedByUi = false;

  // Input state
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null;
  private keyW: Phaser.Input.Keyboard.Key | null = null;
  private keyS: Phaser.Input.Keyboard.Key | null = null;
  private dragActive = false;
  private dragPointerId: number | null = null;
  private dragTargetY: number | null = null;
  private tapTargetY: number | null = null;
  private mobileUpHeld = false;
  private mobileDownHeld = false;

  // World graphics & pooled visual layers
  private waterBaseGfx!: Phaser.GameObjects.Graphics;
  private waterDynamicGfx!: Phaser.GameObjects.Graphics;
  private koiGfx!: Phaser.GameObjects.Graphics;
  private wakeGfx!: Phaser.GameObjects.Graphics;
  private entityUnderGfx!: Phaser.GameObjects.Graphics;
  private lineGfx!: Phaser.GameObjects.Graphics;
  private topBankGfx!: Phaser.GameObjects.Graphics;
  private botBankGfx!: Phaser.GameObjects.Graphics;
  private boostFxGfx!: Phaser.GameObjects.Graphics;
  private petalGfx!: Phaser.GameObjects.Graphics;
  private playerShadowGfx!: Phaser.GameObjects.Graphics;
  private playerDizzyGfx!: Phaser.GameObjects.Graphics;

  private topBankProps: BankPropVisual[] = [];
  private botBankProps: BankPropVisual[] = [];
  private pebbles: SunkenPebble[] = [];
  private glints: WaterGlint[] = [];
  private kois: UnderwaterKoi[] = [];
  private petals: DriftingPetal[] = [];
  private wakeDrops: WakeDrop[] = [];
  private ripples: WaterRipple[] = [];
  private speedStreaks: SpeedStreak[] = [];

  private playerSprite!: Phaser.GameObjects.Image;
  private playerBoatFlashTimer = 0;
  private finishBuoyTop: Phaser.GameObjects.Image | null = null;
  private finishBuoyBot: Phaser.GameObjects.Image | null = null;
  private milestoneTags: { worldX: number; txt: Phaser.GameObjects.BitmapText }[] = [];

  private entityVisuals = new Map<number, EntityVisual>();
  private rivalVisuals: RivalVisual[] = [];

  // Compact HUD (hidden when portrait deck is active)
  private hudRoot!: Phaser.GameObjects.Container;
  private placeTxt!: Phaser.GameObjects.BitmapText;
  private timeTxt!: Phaser.GameObjects.BitmapText;
  private scoreTxt!: Phaser.GameObjects.BitmapText;
  private petalsTxt!: Phaser.GameObjects.BitmapText;
  private progressBarGfx!: Phaser.GameObjects.Graphics;
  private hintContainer!: Phaser.GameObjects.Container;
  private hintTxt!: Phaser.GameObjects.BitmapText;

  // Overlays
  private boatDockOpen = false;
  private boatDockRoot: Phaser.GameObjects.Container | null = null;
  private dockBody: Phaser.GameObjects.Container | null = null;
  private dockCoinTxt: Phaser.GameObjects.BitmapText | null = null;
  private dockPreviewSprites: { img: Phaser.GameObjects.Image; baseY: number; phase: number }[] = [];

  private resultsOpen = false;
  private resultsRoot: Phaser.GameObjects.Container | null = null;

  // Subscriptions
  private unsubStore: (() => void) | null = null;
  private unsubPortrait: (() => void) | null = null;

  constructor() {
    super('RegattaScene');
  }

  init(data?: RegattaSceneData): void {
    this.enterTransStyle = data?.__transStyle ?? 'bayer';
    this.pendingOpenBoats = Boolean(data?.openBoats);
  }

  create(): void {
    this.cleanedUp = false;
    this.exiting = false;
    this.boatDockOpen = false;
    this.boatDockRoot = null;
    this.dockBody = null;
    this.dockCoinTxt = null;
    this.dockPreviewSprites = [];
    this.resultsOpen = false;
    this.resultsRoot = null;
    this.demoFrozen = false;
    this.pointerConsumedByUi = false;
    this.mobileUpHeld = false;
    this.mobileDownHeld = false;
    this.dragActive = false;
    this.dragPointerId = null;
    this.dragTargetY = null;
    this.tapTargetY = null;
    this.elapsedVisualSec = 0;
    this.playerBoatFlashTimer = 0;
    this.entityVisuals.clear();
    this.rivalVisuals = [];
    this.topBankProps = [];
    this.botBankProps = [];
    this.milestoneTags = [];
    this.wakeDrops = [];
    this.ripples = [];
    this.speedStreaks = [];

    this.cameras.main.setBackgroundColor(0x286f80);
    platform.setPresence('Racing Paper Boats on Koi Brook');
    playSceneEnterTransition(this, this.enterTransStyle, 250);

    sound.setRainAmbience(false);
    sound.playBgm('sakura');
    this.input.once('pointerdown', () => {
      sound.unlock();
      sound.playBgm('sakura');
    });

    this.seedAmbientPools();
    this.buildWorldLayers();
    this.buildHud();
    this.bindInput();
    this.startNewRace(false);

    bindAchievementToast(
      this,
      (fn) => store.onAchievement(fn),
      () => store.state.settings.lang,
    );

    this.unsubStore = store.subscribe(() => {
      if (!this.sys.isActive()) return;
      this.refreshHud();
      if (this.boatDockOpen) this.renderBoatDockBody();
      this.pushMobileSnapshot();
    });

    this.unsubPortrait = mobileBridge.onPortraitChange(() => {
      if (!this.sys.isActive()) return;
      this.syncPortraitVisibility();
    });

    this.registerMobileBridge();
    this.syncPortraitVisibility();
    this.exposeDebugHooks();

    if (this.pendingOpenBoats) {
      this.pendingOpenBoats = false;
      this.openBoatDock();
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.cleanup, this);
  }

  // ---------------------------------------------------------------------------
  // Race Lifecycle
  // ---------------------------------------------------------------------------

  private startNewRace(showGoBanner = true): void {
    this.closeBoatDock(true);
    this.closeResultsModal(true);

    this.demoFrozen = false;
    this.resultRecorded = false;
    this.petalCombo = 0;
    this.petalComboTimer = 0;
    this.wakeSpawnTimer = 0;
    this.rivalWakeTimer = 0;
    this.rippleSpawnTimer = 0.3;
    this.boostStreakTimer = 0;
    this.hintTimer = 0;
    this.hintSteerAccum = 0;
    this.hintDismissed = false;
    this.dragActive = false;
    this.dragPointerId = null;
    this.dragTargetY = null;
    this.tapTargetY = null;
    this.wakeDrops = [];
    this.ripples = [];
    this.speedStreaks = [];

    const boatId = store.state.regatta.selectedBoat;
    const seed = 202622 + this.raceSeedCounter * 7919 + store.state.regatta.racesCompleted * 131;
    this.raceSeedCounter += 1;
    this.run = createRegattaRun(boatId, seed);

    this.syncPlayerBoatTexture();
    this.playerSprite.setScale(1, 1).setAngle(0).clearTint();
    this.rebuildEntitySprites();
    this.rebuildRivalSprites();

    if (this.hintContainer?.active) {
      this.tweens.killTweensOf(this.hintContainer);
      this.hintContainer.setAlpha(1);
      this.hintContainer.setVisible(!mobileBridge.isPortraitActive());
    }

    // Prime a few gentle ripples at start
    this.wakeDrops.push(
      { wx: -8, y: this.run.y - 3, vx: -18, vy: -8, age: 0.1, life: 0.55, size: 2, color: 0xf4fcff },
      { wx: -8, y: this.run.y + 3, vx: -18, vy: 8, age: 0.1, life: 0.55, size: 2, color: 0xf4fcff },
    );

    this.redrawScrollingScene();
    this.refreshHud();
    this.pushMobileSnapshot();

    if (showGoBanner) {
      const lang = store.state.settings.lang;
      const label = lang === 'vi' ? '★ XUẤT PHÁT! ★' : '★ GO! ★';
      spawnFloatingText(this, VIEW_W * 0.5, 130, label, '#ffe45e', 12, 18, 680);
    }
  }

  private worldToScreenX(wx: number): number {
    return PLAYER_SCREEN_X + (wx - this.run.x);
  }

  private getActiveLang(): Lang {
    return store.state.settings.lang;
  }

  private syncPlayerBoatTexture(): void {
    const def = BOAT_SKIN_MAP[this.run.boatId] ?? BOAT_SKIN_MAP.newsprint;
    if (this.playerSprite?.active && this.textures.exists('regatta_sheet')) {
      this.playerSprite.setTexture('regatta_sheet', def.frame);
    }
  }

  // ---------------------------------------------------------------------------
  // Ambient Seeding & World Layer Construction
  // ---------------------------------------------------------------------------

  private seedAmbientPools(): void {
    // Deterministic sunken smooth riverbed pebbles
    this.pebbles = [];
    const pebColors = [0x174555, 0x1a4c5e, 0x1d5466, 0x153e4d];
    for (let i = 0; i < 36; i++) {
      const h = (i * 197 + 43) % 640;
      const y = 70 + ((i * 89 + 19) % 140);
      this.pebbles.push({
        loopX: h,
        y,
        rx: 4 + (i % 5) * 2,
        ry: 2 + (i % 3),
        color: pebColors[i % pebColors.length],
        highlight: i % 3 === 0,
      });
    }

    // Sparkling sky glint speckles across water
    this.glints = [];
    for (let i = 0; i < 28; i++) {
      this.glints.push({
        loopX: (i * 173 + 29) % 640,
        y: 72 + ((i * 53 + 11) % 134),
        w: i % 4 === 0 ? 5 : i % 2 === 0 ? 3 : 2,
        phase: i * 1.17,
        speed: 2.2 + (i % 4) * 0.55,
        cross: i % 6 === 0,
      });
    }

    // Tiny darting koi silhouettes swimming peacefully underneath boats
    this.kois = [
      { x: 64, y: 112, vx: 14, vy: 2.5, len: 11, phase: 0.3, bodyHex: 0xe87b3e, spotHex: 0xfff0d6 },
      { x: 196, y: 168, vx: -11, vy: -1.8, len: 10, phase: 1.9, bodyHex: 0xf0c24b, spotHex: 0xfff6d1 },
      { x: 312, y: 122, vx: 17, vy: -2.2, len: 12, phase: 3.1, bodyHex: 0xe6f2f5, spotHex: 0xd94c4c },
      { x: 408, y: 186, vx: -13, vy: 2.0, len: 9, phase: 4.4, bodyHex: 0xe87b3e, spotHex: 0xffffff },
      { x: 252, y: 92, vx: 12, vy: 1.5, len: 10, phase: 5.2, bodyHex: 0xf09250, spotHex: 0xffe8c2 },
      { x: 452, y: 146, vx: -15, vy: -1.6, len: 11, phase: 2.6, bodyHex: 0xf4cf62, spotHex: 0xe87b3e },
    ];

    // Drifting pink sakura blossom petals
    const petalColors = [0xffd9e9, 0xf5a9c8, 0xffc6df, 0xffeaf3];
    this.petals = [];
    for (let i = 0; i < 22; i++) {
      this.petals.push({
        x: (i * 59 + 17) % VIEW_W,
        y: (i * 37 + 23) % VIEW_H,
        vx: -26 - (i % 5) * 9,
        vy: 6 + (i % 4) * 3.5,
        phase: i * 0.87,
        size: i % 3 === 0 ? 3 : 2,
        color: petalColors[i % petalColors.length],
      });
    }
  }

  private buildWorldLayers(): void {
    // 1. Static Bayer-dithered stepped koi-brook water depth gradient
    this.waterBaseGfx = this.add.graphics().setDepth(2);
    this.paintStaticWaterDepth();

    // 2. Dynamic scrolling river pebbles, reflections, sinusoidal ribbons & bank foam
    this.waterDynamicGfx = this.add.graphics().setDepth(12);

    // 3. Underwater gliding koi silhouettes
    this.koiGfx = this.add.graphics().setDepth(20);

    // 4. Start & Finish line floating water banners
    this.lineGfx = this.add.graphics().setDepth(28);

    // 5. White pixel V-wake droplets, concentric ripple rings & drag target ring
    this.wakeGfx = this.add.graphics().setDepth(34);

    // 6. Soft shadows, concentric star-petal glows & ripple-boost halos under entities
    this.entityUnderGfx = this.add.graphics().setDepth(36);

    // 7. Top grassy riverbank (overhangs water behind HUD)
    this.topBankGfx = this.add.graphics().setDepth(6);
    this.buildTopBankSprites();

    // 8. Milestone tag labels along top bank (25% / 50% / 75%)
    for (const ms of MILESTONE_XS) {
      const txt = makePixelText(this, -100, 39, ms.label, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe8a8',
        originX: 0.5,
        originY: 0.5,
        depth: 10,
      }).setVisible(false);
      this.milestoneTags.push({ worldX: ms.x, txt });
    }

    // 9. Buoyant Finish Line buoys (crisp 1:1 native scale regatta_sheet frame 11!)
    if (this.textures.exists('regatta_sheet')) {
      this.finishBuoyTop = this.add
        .image(-60, 67, 'regatta_sheet', REGATTA_PROP_FRAME.buoy)
        .setOrigin(0.5, 0.72)
        .setDepth(45)
        .setVisible(false);
      this.finishBuoyBot = this.add
        .image(-60, 213, 'regatta_sheet', REGATTA_PROP_FRAME.buoy)
        .setOrigin(0.5, 0.72)
        .setDepth(259)
        .setVisible(false);
    }

    // 10. Player origami boat & shadow + spin stars
    this.playerShadowGfx = this.add.graphics().setDepth(140);
    this.playerSprite = this.add
      .image(PLAYER_SCREEN_X, 140, 'regatta_sheet', 0)
      .setOrigin(0.5, 0.56)
      .setDepth(190);
    this.playerDizzyGfx = this.add.graphics().setDepth(255);

    // 11. Foreground bottom grassy riverbank (gives cozy recessed brook depth)
    this.botBankGfx = this.add.graphics().setDepth(262);
    this.buildBottomBankSprites();

    // 12. Cyan boost speed lines & drifting pink sakura petals
    this.boostFxGfx = this.add.graphics().setDepth(274);
    this.petalGfx = this.add.graphics().setDepth(280);
  }

  private paintStaticWaterDepth(): void {
    const g = this.waterBaseGfx;
    g.clear();

    // Base fill
    g.fillStyle(0x287486, 1);
    g.fillRect(0, TOP_BANK_H - 4, VIEW_W, BOT_BANK_Y - TOP_BANK_H + 10);

    // Stepped bands with ordered 4x4 Bayer dithering (zero smooth blurry gradients)
    const bands: { y0: number; y1: number; colA: number; colB: number; dither: boolean }[] = [
      { y0: 58, y1: 68, colA: 0x194657, colB: 0x266c7e, dither: true },
      { y0: 68, y1: 82, colA: 0x3b93a3, colB: 0x308294, dither: true },
      { y0: 82, y1: 112, colA: 0x308294, colB: 0x277285, dither: true },
      { y0: 112, y1: 128, colA: 0x277285, colB: 0x1f6073, dither: true },
      { y0: 128, y1: 156, colA: 0x1f6073, colB: 0x1f6073, dither: false },
      { y0: 156, y1: 172, colA: 0x1f6073, colB: 0x277285, dither: true },
      { y0: 172, y1: 198, colA: 0x277285, colB: 0x318496, dither: true },
      { y0: 198, y1: 213, colA: 0x318496, colB: 0x3b93a3, dither: true },
      { y0: 213, y1: 222, colA: 0x25687a, colB: 0x194556, dither: true },
    ];

    for (const b of bands) {
      g.fillStyle(b.colA, 1);
      g.fillRect(0, b.y0, VIEW_W, b.y1 - b.y0);
      if (!b.dither) continue;
      const span = Math.max(1, b.y1 - b.y0);
      g.fillStyle(b.colB, 1);
      for (let y = b.y0; y < b.y1; y += 2) {
        const frac = (y - b.y0 + 0.5) / span;
        const row = (y >> 1) & 3;
        for (let x = 0; x < VIEW_W; x += 2) {
          const col = (x >> 1) & 3;
          if (frac > BAYER_4X4[row * 4 + col] / 16) {
            g.fillRect(x, y, 2, 2);
          }
        }
      }
    }
  }

  private buildTopBankSprites(): void {
    const hasTrees = this.textures.exists('trees_sheet');
    const hasGrass = this.textures.exists('grass_tufts');
    const hasFlowers = this.textures.exists('flowers');
    const hasCattail = this.textures.exists('cattail');
    const hasRocks = this.textures.exists('rock_moss');

    // Lush sakura / willow / birch orchard trees peeking along the upper bank
    if (hasTrees) {
      const treeSpecs: { x: number; y: number; frame: number }[] = [
        { x: 36, y: 38, frame: 3 },
        { x: 134, y: 34, frame: 3 },
        { x: 224, y: 39, frame: 2 },
        { x: 316, y: 35, frame: 3 },
        { x: 422, y: 37, frame: 1 },
        { x: 516, y: 35, frame: 3 },
        { x: 598, y: 38, frame: 3 },
      ];
      for (let i = 0; i < treeSpecs.length; i++) {
        const sp = treeSpecs[i];
        const img = this.add
          .image(sp.x, sp.y, 'trees_sheet', sp.frame)
          .setOrigin(0.5, 0.9)
          .setDepth(8);
        this.topBankProps.push({
          img,
          loopX: sp.x,
          baseY: sp.y,
          swayAmp: 0.7,
          swaySpeed: 1.5,
          phase: i * 1.1,
        });
      }
    }

    // Mossy river boulders nestled along the top stone rim
    if (hasRocks) {
      const rockXs = [82, 268, 376, 558];
      for (let i = 0; i < rockXs.length; i++) {
        const img = this.add
          .image(rockXs[i], 51, 'rock_moss', i % 2)
          .setOrigin(0.5, 0.8)
          .setDepth(8);
        this.topBankProps.push({
          img,
          loopX: rockXs[i],
          baseY: 51,
          swayAmp: 0,
          swaySpeed: 0,
          phase: 0,
        });
      }
    }

    // Cattails hugging the top embankment
    if (hasCattail) {
      const catXs = [14, 178, 294, 464, 616];
      for (let i = 0; i < catXs.length; i++) {
        const img = this.add
          .image(catXs[i], 56, 'cattail', i % 2)
          .setOrigin(0.5, 0.88)
          .setDepth(9);
        this.topBankProps.push({
          img,
          loopX: catXs[i],
          baseY: 56,
          swayAmp: 1.4,
          swaySpeed: 2.3,
          phase: i * 1.35,
        });
      }
    }

    // Interactive-feeling swaying grass tufts & wildflowers
    if (hasGrass) {
      const grassXs = [56, 114, 198, 246, 348, 404, 492, 538, 632];
      for (let i = 0; i < grassXs.length; i++) {
        const y = 44 + (i % 3) * 4;
        const img = this.add
          .image(grassXs[i], y, 'grass_tufts', i % 4)
          .setOrigin(0.5, 0.85)
          .setDepth(7);
        this.topBankProps.push({
          img,
          loopX: grassXs[i],
          baseY: y,
          swayAmp: 1.1,
          swaySpeed: 2.1,
          phase: i * 0.9,
        });
      }
    }

    if (hasFlowers) {
      const flowerSpecs = [
        { x: 24, y: 45, f: 2 },
        { x: 96, y: 40, f: 0 },
        { x: 158, y: 48, f: 2 },
        { x: 212, y: 43, f: 1 },
        { x: 282, y: 46, f: 2 },
        { x: 334, y: 42, f: 3 },
        { x: 392, y: 49, f: 2 },
        { x: 446, y: 42, f: 0 },
        { x: 506, y: 47, f: 1 },
        { x: 576, y: 44, f: 2 },
      ];
      for (let i = 0; i < flowerSpecs.length; i++) {
        const fs = flowerSpecs[i];
        const img = this.add
          .image(fs.x, fs.y, 'flowers', fs.f)
          .setOrigin(0.5, 0.85)
          .setDepth(9);
        this.topBankProps.push({
          img,
          loopX: fs.x,
          baseY: fs.y,
          swayAmp: 0.9,
          swaySpeed: 2.6,
          phase: i * 0.77,
        });
      }
    }
  }

  private buildBottomBankSprites(): void {
    const hasGrass = this.textures.exists('grass_tufts');
    const hasFlowers = this.textures.exists('flowers');
    const hasCattail = this.textures.exists('cattail');
    const hasRocks = this.textures.exists('rock_moss');

    if (hasRocks) {
      const rockXs = [48, 212, 392, 548];
      for (let i = 0; i < rockXs.length; i++) {
        const img = this.add
          .image(rockXs[i], 232, 'rock_moss', (i + 1) % 2)
          .setOrigin(0.5, 0.75)
          .setDepth(265);
        this.botBankProps.push({
          img,
          loopX: rockXs[i],
          baseY: 232,
          swayAmp: 0,
          swaySpeed: 0,
          phase: 0,
        });
      }
    }

    if (hasCattail) {
      const catXs = [126, 304, 474, 608];
      for (let i = 0; i < catXs.length; i++) {
        const img = this.add
          .image(catXs[i], 234, 'cattail', i % 2)
          .setOrigin(0.5, 0.88)
          .setDepth(266);
        this.botBankProps.push({
          img,
          loopX: catXs[i],
          baseY: 234,
          swayAmp: 1.4,
          swaySpeed: 2.2,
          phase: i * 1.4,
        });
      }
    }

    if (hasGrass) {
      const grassXs = [18, 92, 166, 252, 344, 434, 514, 586];
      for (let i = 0; i < grassXs.length; i++) {
        const y = 240 + (i % 3) * 6;
        const img = this.add
          .image(grassXs[i], y, 'grass_tufts', (i + 2) % 4)
          .setOrigin(0.5, 0.85)
          .setDepth(266);
        this.botBankProps.push({
          img,
          loopX: grassXs[i],
          baseY: y,
          swayAmp: 1.2,
          swaySpeed: 2.0,
          phase: i * 1.05,
        });
      }
    }

    if (hasFlowers) {
      const flowerSpecs = [
        { x: 34, y: 245, f: 2 },
        { x: 78, y: 237, f: 1 },
        { x: 148, y: 248, f: 0 },
        { x: 194, y: 239, f: 2 },
        { x: 274, y: 244, f: 3 },
        { x: 326, y: 237, f: 2 },
        { x: 372, y: 249, f: 1 },
        { x: 454, y: 240, f: 2 },
        { x: 528, y: 247, f: 0 },
        { x: 622, y: 241, f: 2 },
      ];
      for (let i = 0; i < flowerSpecs.length; i++) {
        const fs = flowerSpecs[i];
        const img = this.add
          .image(fs.x, fs.y, 'flowers', fs.f)
          .setOrigin(0.5, 0.85)
          .setDepth(267);
        this.botBankProps.push({
          img,
          loopX: fs.x,
          baseY: fs.y,
          swayAmp: 0.9,
          swaySpeed: 2.5,
          phase: i * 0.82,
        });
      }
    }
  }

  private rebuildEntitySprites(): void {
    for (const vis of this.entityVisuals.values()) {
      if (vis.sprite.active) vis.sprite.destroy();
    }
    this.entityVisuals.clear();
    if (!this.textures.exists('regatta_sheet')) return;

    for (const e of this.run.entities) {
      const isFlatSurface = e.kind === 'boost' || e.kind === 'swirl';
      const depth = isFlatSurface ? 38 : 50 + Math.round(e.y);
      const img = this.add
        .image(-100, e.y, 'regatta_sheet', e.frame)
        .setOrigin(0.5, 0.5)
        .setDepth(depth)
        .setVisible(false);
      this.entityVisuals.set(e.id, { sprite: img, kind: e.kind });
    }
  }

  private rebuildRivalSprites(): void {
    for (const rv of this.rivalVisuals) {
      if (rv.sprite.active) rv.sprite.destroy();
      if (rv.tagBg.active) rv.tagBg.destroy();
      if (rv.tagTxt.active) rv.tagTxt.destroy();
      if (rv.edgePip.active) rv.edgePip.destroy();
    }
    this.rivalVisuals = [];
    if (!this.textures.exists('regatta_sheet')) return;

    const lang = this.getActiveLang();
    for (const r of this.run.rivals) {
      const sprite = this.add
        .image(-100, r.y, 'regatta_sheet', r.frame)
        .setOrigin(0.5, 0.56)
        .setDepth(50 + Math.round(r.y));
      const tagBg = this.add.graphics().setDepth(248);
      const label = lang === 'vi' ? r.nameVi : r.name;
      const color = r.id === 'duck' ? '#ffeaa6' : '#b8f5a8';
      const tagTxt = makePixelText(this, -100, r.y - 18, label, {
        font: 'pixel_sm_outline',
        size: 13,
        color,
        originX: 0.5,
        originY: 0.5,
        depth: 249,
      });
      const edgePip = this.add.graphics().setDepth(250).setVisible(false);
      this.rivalVisuals.push({ id: r.id, sprite, tagBg, tagTxt, edgePip });
    }
  }

  // ---------------------------------------------------------------------------
  // Compact Top & Bottom HUD (hidden cleanly when Portrait Mode is active!)
  // ---------------------------------------------------------------------------

  private buildHud(): void {
    const lang = this.getActiveLang();
    this.hudRoot = this.add.container(0, 0).setDepth(800).setScrollFactor(0);

    // 1. Left: ◀ GARDEN button (x=4..80, y=3..24)
    const gardenBtn = makeWoodButton(this, {
      x: 42,
      y: 14,
      w: 76,
      h: 21,
      label: `◀ ${t(lang, 'cottageExit')}`,
      onClick: () => {
        this.pointerConsumedByUi = true;
        this.exitToGarden();
      },
      fillHex: 0x3b5c42,
      hoverHex: 0x4f7858,
      borderHex: 0x8ec47e,
      textColor: '#f4ffe8',
      depth: 805,
    });
    this.hudRoot.add(gardenBtn);

    // 2. Center live walnut race pill (x=85..285, w=200, h=22)
    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      this.hudRoot.add(makeNineSlicePanel(this, 85, 3, 200, 22, 0));
    } else {
      const g = this.add.graphics();
      drawWoodPanel(g, 85, 3, 200, 22, 0x3b2628, 0x9c6a42, 0.96);
      this.hudRoot.add(g);
    }

    this.placeTxt = makePixelText(this, 93, 13, formatPlace(1, lang), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe45e',
      originX: 0,
      originY: 0.5,
    });
    this.hudRoot.add(this.placeTxt);

    this.progressBarGfx = this.add.graphics();
    this.hudRoot.add(this.progressBarGfx);

    this.timeTxt = makePixelText(this, 277, 13, '0.0s', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff5db',
      originX: 1,
      originY: 0.5,
    });
    this.hudRoot.add(this.timeTxt);

    // 3. Score & Petals walnut pill (x=290..404, w=114, h=22)
    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      this.hudRoot.add(makeNineSlicePanel(this, 290, 3, 114, 22, 0));
    } else {
      const g = this.add.graphics();
      drawWoodPanel(g, 290, 3, 114, 22, 0x3b2628, 0x9c6a42, 0.96);
      this.hudRoot.add(g);
    }
    const divG = this.add.graphics();
    divG.fillStyle(0x1c1420, 0.85);
    divG.fillRect(349, 7, 1, 14);
    divG.fillStyle(0xb87d4b, 0.45);
    divG.fillRect(350, 7, 1, 14);
    this.hudRoot.add(divG);

    this.scoreTxt = makePixelText(this, 297, 13, '★0', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe45e',
      originX: 0,
      originY: 0.5,
    });
    this.hudRoot.add(this.scoreTxt);

    if (this.textures.exists('particles')) {
      const petalIco = this.add.image(359, 14, 'particles', 4).setOrigin(0.5, 0.5);
      this.hudRoot.add(petalIco);
    }
    this.petalsTxt = makePixelText(this, 366, 13, '0/0', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffd9e9',
      originX: 0,
      originY: 0.5,
    });
    this.hudRoot.add(this.petalsTxt);

    // 4. Right: BOATS button (x=408..476, w=68, h=21)
    const boatsBtn = makeWoodButton(this, {
      x: 442,
      y: 14,
      w: 68,
      h: 21,
      label: t(lang, 'regattaBoats'),
      onClick: () => {
        this.pointerConsumedByUi = true;
        if (this.boatDockOpen) this.closeBoatDock();
        else this.openBoatDock();
      },
      fillHex: 0x6b4130,
      hoverHex: 0x8d5840,
      borderHex: 0xe0a452,
      textColor: '#fff2cc',
      depth: 805,
    });
    this.hudRoot.add(boatsBtn);

    // 5. Auto-fading bottom hint strip
    this.hintContainer = this.add.container(0, 0).setDepth(795).setScrollFactor(0);
    const hintBg = this.add.graphics();
    hintBg.fillStyle(0x160f1c, 0.78);
    hintBg.fillRect(38, 246, 404, 18);
    hintBg.fillStyle(0x8c5a37, 0.9);
    hintBg.fillRect(39, 246, 402, 1);
    hintBg.fillRect(39, 263, 402, 1);
    hintBg.fillRect(38, 247, 1, 16);
    hintBg.fillRect(441, 247, 1, 16);
    this.hintContainer.add(hintBg);

    this.hintTxt = makePixelText(this, VIEW_W * 0.5, 254, t(lang, 'regattaHint'), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      originX: 0.5,
      originY: 0.5,
      align: 'center',
    });
    fitPixelText(this.hintTxt, 392);
    this.hintContainer.add(this.hintTxt);
  }

  private rebuildHudLanguage(): void {
    const lang = this.getActiveLang();
    if (this.hudRoot?.active) this.hudRoot.destroy(true);
    if (this.hintContainer?.active) this.hintContainer.destroy(true);
    this.buildHud();
    if (this.hintDismissed && this.hintContainer?.active) {
      this.hintContainer.setVisible(false);
    }
    for (const rv of this.rivalVisuals) {
      const model = this.run.rivals.find((m) => m.id === rv.id);
      if (model && rv.tagTxt.active) {
        rv.tagTxt.setText(lang === 'vi' ? model.nameVi : model.name);
      }
    }
    this.syncPortraitVisibility();
    this.refreshHud();
    if (this.boatDockOpen) {
      this.closeBoatDock(true);
      this.openBoatDock();
    }
    if (this.resultsOpen) {
      this.closeResultsModal(true);
      this.openResultsModal(false, false);
    }
  }

  private syncPortraitVisibility(): void {
    const portrait = mobileBridge.isPortraitActive();
    if (this.hudRoot?.active) {
      this.hudRoot.setVisible(!portrait);
    }
    if (this.hintContainer?.active) {
      const showHint = !portrait && !this.hintDismissed && !this.boatDockOpen && !this.resultsOpen;
      this.hintContainer.setVisible(showHint);
    }
  }

  private refreshHud(): void {
    if (!this.run || !this.placeTxt?.active) return;
    const lang = this.getActiveLang();

    const placeStr = formatPlace(this.run.place, lang);
    if (this.placeTxt.text !== placeStr) {
      this.placeTxt.setText(placeStr);
    }
    this.placeTxt.setTint(Phaser.Display.Color.HexStringToColor(placeColorHex(this.run.place)).color);

    const timeStr = `${this.run.elapsedSec.toFixed(1)}s`;
    if (this.timeTxt.text !== timeStr) {
      this.timeTxt.setText(timeStr);
    }

    const scoreStr = `★${this.run.score}`;
    if (this.scoreTxt.text !== scoreStr) {
      this.scoreTxt.setText(scoreStr);
    }

    const petalStr = `${this.run.petalsCollected}/${this.run.totalPetals}`;
    if (this.petalsTxt.text !== petalStr) {
      this.petalsTxt.setText(petalStr);
    }

    // Mini brook progress bar inside race pill (x=134..228, w=94)
    const g = this.progressBarGfx;
    g.clear();
    const bx = 135;
    const by = 11;
    const bw = 92;
    const bh = 6;
    const frac = Phaser.Math.Clamp(this.run.x / COURSE_LENGTH, 0, 1);

    // Recessed frame
    g.fillStyle(0x18101c, 1);
    g.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    g.fillStyle(0x1f4f5e, 1);
    g.fillRect(bx, by, bw, bh);
    // Water fill behind player
    const fillW = Math.max(0, Math.round(bw * frac));
    if (fillW > 0) {
      g.fillStyle(this.run.boostTimer > 0 ? 0x7efaff : 0x4cc4d4, 1);
      g.fillRect(bx, by + 1, fillW, bh - 2);
      g.fillStyle(0xdcfaff, 0.75);
      g.fillRect(bx, by + 1, fillW, 1);
    }
    // Checkered mini finish post on right end
    g.fillStyle(0xfff4dc, 1);
    g.fillRect(bx + bw - 2, by, 2, 2);
    g.fillRect(bx + bw - 2, by + 4, 2, 2);
    g.fillStyle(0xd94b4b, 1);
    g.fillRect(bx + bw - 2, by + 2, 2, 2);

    // Friendly rival dots
    for (const rv of this.run.rivals) {
      const rf = Phaser.Math.Clamp(rv.x / COURSE_LENGTH, 0, 1);
      const rx = bx + Math.round((bw - 4) * rf);
      const ry = rv.id === 'duck' ? by + 1 : by + 3;
      g.fillStyle(0x18101c, 1);
      g.fillRect(rx - 1, ry - 1, 4, 4);
      g.fillStyle(rv.id === 'duck' ? 0xffe066 : 0x7de074, 1);
      g.fillRect(rx, ry, 2, 2);
    }

    // Crisp mini origami boat marker at player position
    const px = bx + Math.round((bw - 4) * frac);
    g.fillStyle(0x18101c, 1);
    g.fillRect(px - 2, by - 2, 7, 9);
    g.fillStyle(this.run.boatId === 'sakura' ? 0xffb6d2 : this.run.boatId === 'golden' ? 0xffe45e : 0xfff7e6, 1);
    g.fillRect(px, by - 1, 2, 3);
    g.fillRect(px - 1, by + 2, 5, 3);
    g.fillStyle(0xd95757, 1);
    g.fillRect(px - 1, by + 4, 5, 1);
  }

  private dismissHint(): void {
    if (this.hintDismissed) return;
    this.hintDismissed = true;
    if (!this.hintContainer?.active) return;
    this.tweens.killTweensOf(this.hintContainer);
    this.tweens.add({
      targets: this.hintContainer,
      alpha: 0,
      duration: 380,
      ease: 'Quad.Out',
      onComplete: () => {
        if (this.hintContainer?.active) this.hintContainer.setVisible(false);
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Input Binding (Keyboard + Pointer/Touch Drag + Mobile Portrait Deck)
  // ---------------------------------------------------------------------------

  private bindInput(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.cursors = kb.createCursorKeys();
      this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
      this.keyS = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S);
      kb.on('keydown-ESC', this.onKeyEsc, this);
      kb.on('keydown-B', this.onKeyBoats, this);
      kb.on('keydown-SPACE', this.onKeyConfirm, this);
      kb.on('keydown-ENTER', this.onKeyConfirm, this);
      kb.on('keydown-R', this.onKeyRestart, this);
    }

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
  }

  private onKeyEsc(): void {
    if (this.boatDockOpen) {
      sound.uiClick();
      this.closeBoatDock();
      return;
    }
    this.exitToGarden();
  }

  private onKeyBoats(): void {
    if (this.resultsOpen || this.exiting) return;
    sound.uiClick();
    if (this.boatDockOpen) this.closeBoatDock();
    else this.openBoatDock();
  }

  private onKeyConfirm(): void {
    if (this.resultsOpen && !this.exiting) {
      sound.uiClick();
      this.startNewRace(true);
    }
  }

  private onKeyRestart(): void {
    if (this.resultsOpen && !this.exiting) {
      sound.uiClick();
      this.startNewRace(true);
    }
  }

  private onPointerDown(ptr: Phaser.Input.Pointer): void {
    if (this.pointerConsumedByUi) {
      this.pointerConsumedByUi = false;
      return;
    }
    if (this.boatDockOpen || this.resultsOpen || this.run.finished || this.exiting) return;
    // Ignore top HUD band clicks when HUD is visible
    if (!mobileBridge.isPortraitActive() && ptr.y <= 28) return;

    sound.unlock();
    this.demoFrozen = false;
    this.dragActive = true;
    this.dragPointerId = ptr.id;
    const clampedY = Phaser.Math.Clamp(ptr.y, BROOK_MIN_Y, BROOK_MAX_Y);
    this.dragTargetY = clampedY;
    this.tapTargetY = clampedY;
    this.hintSteerAccum += 0.35;

    // Gentle tactile surface ripple at touched brook lane
    this.spawnRipple(this.run.x + (ptr.x - PLAYER_SCREEN_X), clampedY, 3, 12, 0xd8faff, 0.55, 0.38);
  }

  private onPointerMove(ptr: Phaser.Input.Pointer): void {
    if (!this.dragActive || this.dragPointerId !== ptr.id) return;
    if (!ptr.isDown) {
      this.dragActive = false;
      this.dragPointerId = null;
      this.dragTargetY = null;
      return;
    }
    if (this.boatDockOpen || this.resultsOpen || this.run.finished) return;
    const clampedY = Phaser.Math.Clamp(ptr.y, BROOK_MIN_Y, BROOK_MAX_Y);
    this.dragTargetY = clampedY;
    this.tapTargetY = clampedY;
  }

  private onPointerUp(ptr: Phaser.Input.Pointer): void {
    if (this.dragPointerId === ptr.id) {
      this.dragActive = false;
      this.dragPointerId = null;
      this.dragTargetY = null;
    }
    this.pointerConsumedByUi = false;
  }

  // ---------------------------------------------------------------------------
  // Update Loop
  // ---------------------------------------------------------------------------

  update(_time: number, deltaMs: number): void {
    if (this.cleanedUp || this.exiting) return;
    const dt = Math.min(0.05, Math.max(0, deltaMs / 1000));
    this.elapsedVisualSec += dt;

    // Gentle boat preview bobbing inside Boat Dock drawer
    if (this.boatDockOpen) {
      for (const pv of this.dockPreviewSprites) {
        if (pv.img.active) {
          pv.img.setY(Math.round(pv.baseY + Math.sin(this.elapsedVisualSec * 3.8 + pv.phase) * 1.4));
        }
      }
      this.updateAmbientLife(dt, 0);
      this.redrawScrollingScene();
      return;
    }

    if (this.petalComboTimer > 0) {
      this.petalComboTimer = Math.max(0, this.petalComboTimer - dt);
      if (this.petalComboTimer === 0) this.petalCombo = 0;
    }

    if (this.playerBoatFlashTimer > 0) {
      this.playerBoatFlashTimer = Math.max(0, this.playerBoatFlashTimer - dt);
      if (this.playerBoatFlashTimer === 0 && this.playerSprite.active) {
        this.playerSprite.clearTint();
      }
    }

    let scrollVel = 0;

    if (!this.run.finished && !this.resultsOpen) {
      // Gather keyboard + mobile portrait stick / button steering
      let steerY = 0;
      const upKey = Boolean(this.cursors?.up?.isDown || this.keyW?.isDown);
      const downKey = Boolean(this.cursors?.down?.isDown || this.keyS?.isDown);
      if (upKey) steerY -= 1;
      if (downKey) steerY += 1;
      if (this.mobileUpHeld) steerY -= 1;
      if (this.mobileDownHeld) steerY += 1;

      const stick = mobileBridge.getStick();
      if (stick.active && Math.abs(stick.dy) > 0.08) {
        steerY = Phaser.Math.Clamp(stick.dy * 1.25, -1, 1);
      }
      steerY = Phaser.Math.Clamp(steerY, -1, 1);

      if (Math.abs(steerY) > 0.05) {
        this.demoFrozen = false;
        this.tapTargetY = null;
        this.dragTargetY = null;
        this.hintSteerAccum += dt;
      }

      if (!this.demoFrozen) {
        let targetY: number | null = null;
        if (this.dragActive && this.dragTargetY !== null) {
          targetY = this.dragTargetY;
          this.hintSteerAccum += dt;
        } else if (this.tapTargetY !== null) {
          if (Math.abs(this.tapTargetY - this.run.y) <= 2.5) {
            this.tapTargetY = null;
          } else {
            targetY = this.tapTargetY;
          }
        }

        const prevX = this.run.x;
        const ev = stepRegattaRun(this.run, dt, steerY, targetY);
        scrollVel = dt > 0 ? (this.run.x - prevX) / dt : this.run.speed;
        this.handleStepEvents(ev);

        // Auto-fade hint strip after 5.5s or once player steers comfortably
        this.hintTimer += dt;
        if (!this.hintDismissed && (this.hintTimer >= 5.5 || this.hintSteerAccum >= 1.2)) {
          this.dismissHint();
        }
      } else {
        // Keep liveliness while demo screenshot framing stays locked!
        scrollVel = this.run.speed * 0.65;
      }
    }

    this.updateWakesAndRipples(dt, scrollVel);
    this.updateAmbientLife(dt, scrollVel);
    this.redrawScrollingScene();
    this.refreshHud();

    this.mobileSyncTimer += dt;
    if (this.mobileSyncTimer >= 0.18) {
      this.mobileSyncTimer = 0;
      this.pushMobileSnapshot();
    }
  }

  private handleStepEvents(ev: ReturnType<typeof stepRegattaRun>): void {
    const lang = this.getActiveLang();
    const sx = PLAYER_SCREEN_X;
    const sy = Math.round(this.run.y);

    if (ev.petalPicked) {
      this.petalCombo = Math.min(8, this.petalCombo + 1);
      this.petalComboTimer = 3.2;
      sound.comboChime(this.petalCombo, this.petalCombo >= 4);
      spawnParticleBurst(this, sx + 4, sy - 2, 2, 6, 0xffe45e, 26, 420);
      spawnParticleBurst(this, sx + 2, sy - 2, 4, 3, 0xffc6df, 20, 420);
      spawnFloatingText(this, sx + 4, sy - 16, '+30 ★', '#ffe45e', 9, 20, 680);
      this.spawnRipple(this.run.x, this.run.y, 4, 18, 0xffe45e, 0.72, 0.42);
      this.popBoatScale(1.15, 0.88, 170);
    }

    if (ev.boosted) {
      sound.boatBoost();
      spawnParticleBurst(this, sx - 6, sy, 3, 7, 0x7efaff, 34, 420);
      spawnFloatingText(
        this,
        sx + 6,
        sy - 18,
        lang === 'vi' ? 'TĂNG TỐC! +20' : 'BOOST! +20',
        '#7efaff',
        9,
        22,
        740,
      );
      this.spawnRipple(this.run.x - 4, this.run.y, 5, 22, 0x7efaff, 0.82, 0.45);
      this.popBoatScale(1.24, 0.84, 210);
      // Immediate energetic cyan speed streak burst
      for (let i = 0; i < 6; i++) {
        this.speedStreaks.push({
          x: PLAYER_SCREEN_X + 60 + i * 58,
          y: 72 + ((i * 29 + 13) % 134),
          len: 18 + (i % 3) * 10,
          speed: 360 + (i % 3) * 70,
          alpha: 0.72,
          color: i % 2 === 0 ? 0x8efcff : 0xe8fdff,
        });
      }
    }

    if (ev.swirled) {
      this.petalCombo = 0;
      sound.waterPlop();
      spawnParticleBurst(this, sx, sy, 3, 6, 0x9ce8f0, 26, 420);
      spawnParticleBurst(this, sx, sy, 4, 3, 0xf5a9c8, 22, 420);
      spawnFloatingText(
        this,
        sx,
        sy - 17,
        lang === 'vi' ? 'XOÁY NƯỚC!' : 'SWIRL!',
        '#ffb8d2',
        9,
        18,
        700,
      );
      this.spawnRipple(this.run.x, this.run.y, 5, 21, 0xd8faff, 0.7, 0.46);
      if (store.state.settings.screenShake) {
        this.cameras.main.shake(110, 0.004);
      }
    }

    if (ev.bumped) {
      this.petalCombo = 0;
      sound.waterPlop();
      spawnParticleBurst(this, sx + 6, sy, 3, 5, 0xe8faff, 24, 420);
      spawnFloatingText(
        this,
        sx,
        sy - 15,
        lang === 'vi' ? 'CỘP!' : 'BONK!',
        '#ffd2a6',
        9,
        16,
        620,
      );
      this.spawnRipple(this.run.x + 6, this.run.y, 4, 17, 0xf0fcff, 0.75, 0.36);
      this.popBoatScale(0.84, 1.18, 170);
      if (this.playerSprite.active) {
        this.playerSprite.setTintFill(0xfff7e6);
        this.playerBoatFlashTimer = 0.075;
      }
      if (store.state.settings.screenShake) {
        this.cameras.main.shake(90, 0.0042);
      }
    }

    if (ev.justFinished) {
      this.handleRaceFinish();
    }
  }

  private popBoatScale(sx: number, sy: number, duration: number): void {
    if (!this.playerSprite?.active) return;
    this.tweens.killTweensOf(this.playerSprite);
    this.playerSprite.setScale(sx, sy);
    this.tweens.add({
      targets: this.playerSprite,
      scaleX: 1,
      scaleY: 1,
      duration,
      ease: 'Back.Out',
    });
  }

  private handleRaceFinish(): void {
    this.dragActive = false;
    this.dragPointerId = null;
    this.dragTargetY = null;
    this.tapTargetY = null;
    this.dismissHint();
    this.closeBoatDock(true);

    sound.victory();
    spawnParticleBurst(this, PLAYER_SCREEN_X + 8, this.run.y - 6, 2, 10, 0xffe45e, 44, 460);
    spawnParticleBurst(this, PLAYER_SCREEN_X + 4, this.run.y - 4, 4, 10, 0xffc6df, 42, 460);
    spawnParticleBurst(this, PLAYER_SCREEN_X + 12, this.run.y, 5, 6, 0xffffff, 36, 460);

    let isNewBestTime = false;
    let isNewBestScore = false;
    if (!this.resultRecorded) {
      this.resultRecorded = true;
      const res = store.recordRegattaFinish(this.run);
      isNewBestTime = res.isNewBestTime;
      isNewBestScore = res.isNewBestScore;
    }

    this.openResultsModal(isNewBestTime, isNewBestScore);
  }

  private spawnRipple(
    wx: number,
    y: number,
    startR: number,
    maxR: number,
    color: number,
    alpha: number,
    life: number,
  ): void {
    if (this.ripples.length >= 24) this.ripples.shift();
    this.ripples.push({ wx, y, age: 0, life, startR, maxR, color, alpha });
  }

  private updateWakesAndRipples(dt: number, scrollVel: number): void {
    // Player crisp white V-wake droplets
    if (!this.run.finished && scrollVel > 10) {
      const rate = this.run.boostTimer > 0 ? 0.032 : 0.055;
      this.wakeSpawnTimer -= dt;
      if (this.wakeSpawnTimer <= 0) {
        this.wakeSpawnTimer = rate;
        const boosted = this.run.boostTimer > 0;
        const wakeCol = boosted ? 0xcbfcff : 0xf2fbff;
        const spread = boosted ? 18 : 12;
        if (this.wakeDrops.length < 76) {
          this.wakeDrops.push({
            wx: this.run.x - 10,
            y: this.run.y + 4,
            vx: -14 - (boosted ? 22 : 0),
            vy: -spread - Math.random() * 5,
            age: 0,
            life: boosted ? 0.56 : 0.46,
            size: boosted ? 3 : 2,
            color: wakeCol,
          });
          this.wakeDrops.push({
            wx: this.run.x - 10,
            y: this.run.y + 5,
            vx: -14 - (boosted ? 22 : 0),
            vy: spread + Math.random() * 5,
            age: 0,
            life: boosted ? 0.56 : 0.46,
            size: boosted ? 3 : 2,
            color: wakeCol,
          });
        }
      }

      // Friendly rival wakes when near viewport
      this.rivalWakeTimer -= dt;
      if (this.rivalWakeTimer <= 0) {
        this.rivalWakeTimer = 0.095;
        for (const rv of this.run.rivals) {
          const sx = this.worldToScreenX(rv.x);
          if (sx < -24 || sx > VIEW_W + 24) continue;
          if (this.wakeDrops.length >= 76) break;
          this.wakeDrops.push(
            {
              wx: rv.x - 9,
              y: rv.y + 4,
              vx: -10,
              vy: -9,
              age: 0,
              life: 0.4,
              size: 2,
              color: 0xe6f8fc,
            },
            {
              wx: rv.x - 9,
              y: rv.y + 5,
              vx: -10,
              vy: 9,
              age: 0,
              life: 0.4,
              size: 2,
              color: 0xe6f8fc,
            },
          );
        }
      }

      // Gentle ambient brook drop ripples
      this.rippleSpawnTimer -= dt;
      if (this.rippleSpawnTimer <= 0) {
        this.rippleSpawnTimer = 0.72 + Math.random() * 0.65;
        this.spawnRipple(
          this.run.x + 80 + Math.random() * 320,
          76 + Math.random() * 124,
          2,
          10 + Math.random() * 4,
          0xb4eef5,
          0.32,
          0.68,
        );
      }
    }

    // Step wake drops
    for (let i = this.wakeDrops.length - 1; i >= 0; i--) {
      const d = this.wakeDrops[i];
      d.age += dt;
      if (d.age >= d.life) {
        this.wakeDrops.splice(i, 1);
        continue;
      }
      d.wx += d.vx * dt;
      d.y += d.vy * dt;
      if (this.demoFrozen) {
        d.wx -= scrollVel * dt * 0.7;
      }
    }

    // Step expanding ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.life) {
        this.ripples.splice(i, 1);
      }
    }

    // Cyan boost speed streaks
    if (this.run.boostTimer > 0 && !this.run.finished) {
      this.boostStreakTimer -= dt;
      if (this.boostStreakTimer <= 0 && this.speedStreaks.length < 18) {
        this.boostStreakTimer = 0.045;
        this.speedStreaks.push({
          x: VIEW_W + 12,
          y: 70 + Math.random() * 138,
          len: 16 + Math.floor(Math.random() * 18),
          speed: 330 + Math.random() * 130,
          alpha: 0.45 + Math.random() * 0.35,
          color: Math.random() < 0.65 ? 0x7efaff : 0xeaffff,
        });
      }
    }
    for (let i = this.speedStreaks.length - 1; i >= 0; i--) {
      const st = this.speedStreaks[i];
      st.x -= st.speed * dt;
      if (st.x + st.len < -8) {
        this.speedStreaks.splice(i, 1);
      }
    }
  }

  private updateAmbientLife(dt: number, scrollVel: number): void {
    // Gliding submerged koi silhouettes
    for (const k of this.kois) {
      k.x += (k.vx - scrollVel * 0.24) * dt;
      k.y += Math.sin(this.elapsedVisualSec * 1.4 + k.phase) * 4.5 * dt + k.vy * dt * 0.25;
      if (k.y < 78) k.y = 78;
      if (k.y > 202) k.y = 202;
      if (k.x < -28) k.x = VIEW_W + 24;
      if (k.x > VIEW_W + 28) k.x = -24;
    }

    // Drifting sakura petals
    for (const p of this.petals) {
      const flutter = Math.sin(this.elapsedVisualSec * 3.1 + p.phase) * 10;
      p.x += (p.vx - scrollVel * 0.32) * dt;
      p.y += (p.vy + flutter * 0.35) * dt;
      if (p.x < -10) {
        p.x = VIEW_W + 6 + Math.random() * 24;
        p.y = Math.random() * (VIEW_H - 20);
      }
      if (p.y > VIEW_H + 8) {
        p.y = -6;
        p.x = Math.random() * VIEW_W;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Crisp Pixel Scene Rendering
  // ---------------------------------------------------------------------------

  private redrawScrollingScene(): void {
    const tSec = this.elapsedVisualSec;
    const camX = this.run.x - PLAYER_SCREEN_X;

    this.drawDynamicWater(camX, tSec);
    this.drawUnderwaterKoi(tSec);
    this.drawTopRiverbank(camX, tSec);
    this.drawBottomRiverbank(camX, tSec);
    this.drawStartAndFinishLines(tSec);
    this.drawWakesAndRipples(tSec);
    this.drawEntitiesAndUnderFx(tSec);
    this.drawRivals(tSec);
    this.drawPlayerBoat(tSec);
    this.drawBoostStreaks();
    this.drawDriftingPetals(tSec);
  }

  private drawDynamicWater(camX: number, tSec: number): void {
    const g = this.waterDynamicGfx;
    g.clear();

    // 1. Sunken smooth river pebble shadows (subtle parallax 0.9x)
    const pebOffset = camX * 0.9;
    for (const pb of this.pebbles) {
      const sx = Math.round(posMod(pb.loopX - pebOffset, BANK_LOOP) - 80);
      if (sx < -16 || sx > VIEW_W + 16) continue;
      g.fillStyle(pb.color, 0.55);
      g.fillEllipse(sx, pb.y, pb.rx * 2, pb.ry * 2);
      if (pb.highlight) {
        g.fillStyle(0x3f91a0, 0.3);
        g.fillRect(sx - Math.floor(pb.rx * 0.4), pb.y - Math.max(1, Math.floor(pb.ry * 0.5)), Math.max(2, pb.rx - 2), 1);
      }
    }

    // 2. Scanline-shifted inverted reflections of pink sakura & olive canopy near top bank
    const canopyXs = [36, 134, 224, 316, 422, 516, 598];
    for (let i = 0; i < canopyXs.length; i++) {
      const baseSx = posMod(canopyXs[i] - camX, BANK_LOOP) - 80;
      if (baseSx < -44 || baseSx > VIEW_W + 44) continue;
      const isSakura = i !== 2 && i !== 4;
      const refCol = isSakura ? 0xe59ec0 : 0x3b7250;
      const refHi = isSakura ? 0xffd1e5 : 0x568d5e;
      for (let row = 0; row < 10; row++) {
        const y = 65 + row * 2;
        const w = Math.max(8, Math.round(36 * (1 - row / 11)));
        const shift = Math.round(Math.sin(tSec * 2.8 + row * 0.55 + i) * 1.6);
        const rx = Math.round(baseSx - w * 0.5 + shift);
        g.fillStyle(row % 3 === 0 ? refHi : refCol, 0.16 - row * 0.011);
        g.fillRect(rx, y, w, 1);
      }
    }

    // 3. Soft warm golden-peach orchard sky shimmer ribbon down center-top brook
    for (let i = 0; i < 14; i++) {
      const sx = Math.round(posMod(i * 49 - camX * 0.45 - tSec * 14, VIEW_W + 80) - 40);
      const sy = 96 + ((i * 19) % 34) + Math.round(Math.sin(tSec * 1.9 + i) * 1.2);
      const sw = 12 + (i % 4) * 7;
      g.fillStyle(0xffefc9, 0.11);
      g.fillRect(sx, sy, sw, 2);
      g.fillStyle(0xffffff, 0.14);
      g.fillRect(sx + 2, sy, Math.max(4, sw - 5), 1);
    }

    // 4. Layered scrolling sinusoidal pixel water ribbons (current direction streaks)
    const ribbonYs = [86, 118, 152, 188];
    const ribbonCols = [0x6fd0de, 0x58bdcf, 0x58bdcf, 0x6fd0de];
    for (let r = 0; r < ribbonYs.length; r++) {
      const baseY = ribbonYs[r];
      const speedMult = 1 + (r % 2) * 0.12;
      g.fillStyle(ribbonCols[r], 0.28);
      for (let sx = 0; sx < VIEW_W; sx += 12) {
        const wx = sx + camX * speedMult + tSec * (18 + r * 4);
        const wave = Math.sin(wx * 0.036 + r * 1.7);
        if (wave < -0.15) continue;
        const wy = Math.round(baseY + Math.sin(wx * 0.025 + tSec * 2.2 + r) * 2.5);
        const segW = wave > 0.45 ? 10 : 6;
        g.fillRect(sx, wy, segW, 1);
      }
    }

    // 5. Gentle shoreline white foam dashes hugging wavy top & bottom edges
    for (let sx = 0; sx < VIEW_W; sx += 16) {
      const wx = Math.floor(sx + camX);
      const pulse = Math.sin(wx * 0.08 + tSec * 3.1);
      if (pulse > -0.25) {
        const ty = topShoreY(wx) + 2;
        const fw = pulse > 0.4 ? 8 : 5;
        g.fillStyle(0xd8f8ff, 0.42);
        g.fillRect(sx, ty, fw, 1);
      }
      const pulseB = Math.sin(wx * 0.075 - tSec * 2.7 + 1.4);
      if (pulseB > -0.25) {
        const by = botShoreY(wx) - 2;
        const fw = pulseB > 0.4 ? 8 : 5;
        g.fillStyle(0xd8f8ff, 0.36);
        g.fillRect(sx + 4, by, fw, 1);
      }
    }

    // 6. Bright twinkling sky-glint pixels
    for (const gl of this.glints) {
      const sx = Math.round(posMod(gl.loopX - camX * 0.85, BANK_LOOP) - 80);
      if (sx < -6 || sx > VIEW_W + 6) continue;
      const tw = Math.sin(tSec * gl.speed + gl.phase);
      if (tw < 0.25) continue;
      const alpha = (tw - 0.25) * 0.9;
      g.fillStyle(0xecfeff, alpha);
      g.fillRect(sx, gl.y, gl.w, 1);
      if (gl.cross && tw > 0.72) {
        g.fillStyle(0xffffff, alpha);
        g.fillRect(sx + Math.floor(gl.w / 2), gl.y - 1, 1, 3);
      }
    }
  }

  private drawUnderwaterKoi(tSec: number): void {
    const g = this.koiGfx;
    g.clear();
    for (const k of this.kois) {
      const dir = k.vx >= 0 ? 1 : -1;
      const kx = Math.round(k.x);
      const ky = Math.round(k.y);
      const wag = Math.round(Math.sin(tSec * 7.2 + k.phase) * 1.4);

      // Soft submerged dark shadow
      g.fillStyle(0x0f3240, 0.36);
      g.fillEllipse(kx, ky + 2, k.len, 4);

      // Body silhouette
      g.fillStyle(k.bodyHex, 0.55);
      g.fillEllipse(kx, ky, k.len - 2, 4);
      // Calico dorsal spot
      g.fillStyle(k.spotHex, 0.55);
      g.fillRect(kx - dir, ky - 1, 3, 2);
      // Swaying tail fin
      g.fillStyle(k.bodyHex, 0.48);
      g.fillRect(kx - dir * Math.floor(k.len * 0.5), ky + wag - 1, 2, 2);
      g.fillRect(kx - dir * (Math.floor(k.len * 0.5) + 2), ky + wag - 1, 2, 3);
    }
  }

  private drawTopRiverbank(camX: number, tSec: number): void {
    const g = this.topBankGfx;
    g.clear();

    // Base warm olive-emerald meadow grass (y = 0..56)
    g.fillStyle(0x477339, 1);
    g.fillRect(0, 0, VIEW_W, 56);
    g.fillStyle(0x5b8a42, 1);
    g.fillRect(0, 26, VIEW_W, 28);
    g.fillStyle(0x6c9c4c, 1);
    g.fillRect(0, 44, VIEW_W, 11);

    // Subtle sunlit meadow dapple bands scrolling seamlessly
    for (let i = 0; i < 10; i++) {
      const sx = Math.round(posMod(i * 64 - camX, BANK_LOOP) - 80);
      if (sx < -60 || sx > VIEW_W + 60) continue;
      g.fillStyle(i % 2 === 0 ? 0x77a852 : 0x3b6131, 0.45);
      g.fillEllipse(sx + 18, 34 + (i % 3) * 5, 42, 12);
    }

    // Warm mossy stepping stones forming an orchard footpath along y = 39..45
    const stoneXs = [18, 54, 108, 162, 206, 256, 304, 358, 412, 458, 512, 564, 610];
    for (let i = 0; i < stoneXs.length; i++) {
      const sx = Math.round(posMod(stoneXs[i] - camX, BANK_LOOP) - 80);
      if (sx < -20 || sx > VIEW_W + 20) continue;
      const sy = 40 + (i % 2) * 3;
      const sw = 12 + (i % 3) * 4;
      g.fillStyle(0x2d4a27, 0.7);
      g.fillRect(sx - 1, sy + 4, sw + 2, 2);
      g.fillStyle(0x1c1420, 0.75);
      g.fillRect(sx - 1, sy - 1, sw + 2, 6);
      g.fillStyle(0x9a8f7c, 1);
      g.fillRect(sx, sy, sw, 4);
      g.fillStyle(0xbdb39d, 1);
      g.fillRect(sx + 1, sy, sw - 3, 2);
    }

    // Scattered fallen pink sakura petal speckles on grass
    for (let i = 0; i < 26; i++) {
      const sx = Math.round(posMod(i * 25 + 11 - camX, BANK_LOOP) - 80);
      if (sx < -4 || sx > VIEW_W + 4) continue;
      const sy = 28 + ((i * 17) % 24);
      g.fillStyle(i % 2 === 0 ? 0xffd6e7 : 0xf2a1c2, 0.9);
      g.fillRect(sx, sy, 2, 1);
    }

    // Wavy wooden/stone recessed embankment wall along y = 52..topShoreY
    const step = 4;
    for (let sx = 0; sx < VIEW_W; sx += step) {
      const wx = sx + camX;
      const sy = topShoreY(wx);
      // Dark ink shoreline waterline shadow
      g.fillStyle(0x1c1420, 1);
      g.fillRect(sx, sy - 1, step, 2);
      // Wet lower stone/wood face
      g.fillStyle(0x47342e, 1);
      g.fillRect(sx, sy - 6, step, 5);
      // Warm stone/timber mid ledge
      g.fillStyle(0x6e5344, 1);
      g.fillRect(sx, sy - 9, step, 3);
      // Grass overhanging lip + tiny dark seam
      g.fillStyle(0x1c1420, 0.85);
      g.fillRect(sx, sy - 10, step, 1);
      g.fillStyle(0x7fb055, 1);
      g.fillRect(sx, sy - 12, step, 2);
    }

    // Vertical timber stake pilings & stone mortar seams along top embankment
    for (let i = 0; i < 20; i++) {
      const sx = Math.round(posMod(i * 32 - camX, BANK_LOOP) - 80);
      if (sx < -8 || sx > VIEW_W + 8) continue;
      const sy = topShoreY(sx + camX);
      if (i % 3 === 0) {
        // Cute cozy wooden piling post
        g.fillStyle(0x1c1420, 1);
        g.fillRect(sx - 1, sy - 10, 6, 11);
        g.fillStyle(0x7a4e32, 1);
        g.fillRect(sx, sy - 9, 4, 9);
        g.fillStyle(0xa67046, 1);
        g.fillRect(sx, sy - 9, 2, 2);
      } else {
        // Stone seam + tiny moss drape
        g.fillStyle(0x2a1d20, 0.8);
        g.fillRect(sx, sy - 9, 1, 7);
        if (i % 2 === 0) {
          g.fillStyle(0x5e9141, 1);
          g.fillRect(sx + 3, sy - 10, 5, 2);
          g.fillRect(sx + 4, sy - 8, 2, 1);
        }
      }
    }

    // Soft overhanging pink sakura canopy boughs peeking down from the top border
    const boughXs = [22, 92, 186, 264, 354, 476, 568];
    for (let i = 0; i < boughXs.length; i++) {
      const sx = Math.round(posMod(boughXs[i] - camX, BANK_LOOP) - 80 + Math.sin(tSec * 1.4 + i) * 0.9);
      if (sx < -36 || sx > VIEW_W + 36) continue;
      const r = 10 + (i % 3) * 3;
      const by = 24 + (i % 2) * 5;
      g.fillStyle(0x1c1420, 0.35);
      g.fillCircle(sx, by + 4, r);
      g.fillStyle(0xd97ea6, 0.92);
      g.fillCircle(sx - 6, by + 1, r - 2);
      g.fillCircle(sx + 7, by, r - 3);
      g.fillStyle(0xf5a9c8, 1);
      g.fillCircle(sx, by - 2, r);
      g.fillStyle(0xffd9e9, 1);
      g.fillCircle(sx - 2, by - 5, Math.max(4, r - 4));
      g.fillCircle(sx + 5, by - 4, Math.max(3, r - 6));
    }

    // Orchard distance lantern mileposts (25% / 50% / 75%)
    for (let i = 0; i < MILESTONE_XS.length; i++) {
      const ms = MILESTONE_XS[i];
      const sx = Math.round(this.worldToScreenX(ms.x));
      const tag = this.milestoneTags[i];
      if (sx < -24 || sx > VIEW_W + 24) {
        if (tag?.txt.active) tag.txt.setVisible(false);
        continue;
      }
      const sy = topShoreY(ms.x);
      // Warm concentric paper-lantern glow (no fillRect halos!)
      const pulse = 0.9 + Math.sin(tSec * 3.5 + i) * 0.1;
      g.fillStyle(0xffd266, 0.14 * pulse);
      g.fillCircle(sx, sy - 20, 14);
      g.fillStyle(0xffe896, 0.22 * pulse);
      g.fillCircle(sx, sy - 20, 8);
      // Wooden post
      g.fillStyle(0x1c1420, 1);
      g.fillRect(sx - 2, sy - 26, 4, 20);
      g.fillStyle(0x7c4f31, 1);
      g.fillRect(sx - 1, sy - 25, 2, 18);
      // Tiny glowing lantern bulb
      g.fillStyle(0x1c1420, 1);
      g.fillRect(sx - 4, sy - 24, 8, 8);
      g.fillStyle(0xffbe52, 1);
      g.fillRect(sx - 3, sy - 23, 6, 6);
      g.fillStyle(0xfff4c2, 1);
      g.fillRect(sx - 1, sy - 22, 2, 4);

      if (tag?.txt.active) {
        tag.txt.setPosition(sx, sy - 29).setVisible(true);
      }
    }

    // Update top scrolling sprites (trees, cattails, rocks, grass, wildflowers)
    for (const p of this.topBankProps) {
      const sx = posMod(p.loopX - camX, BANK_LOOP) - 80;
      const sway = p.swayAmp > 0 ? Math.sin(tSec * p.swaySpeed + p.phase) * p.swayAmp : 0;
      p.img.setPosition(Math.round(sx + sway), p.baseY);
      p.img.setVisible(sx >= -40 && sx <= VIEW_W + 40);
    }
  }

  private drawBottomRiverbank(camX: number, tSec: number): void {
    const g = this.botBankGfx;
    g.clear();

    // Rich layered olive-emerald foreground meadow (y = 220..270)
    g.fillStyle(0x55833d, 1);
    g.fillRect(0, BOT_BANK_Y + 2, VIEW_W, VIEW_H - BOT_BANK_Y);
    g.fillStyle(0x456f36, 1);
    g.fillRect(0, BOT_BANK_Y + 22, VIEW_W, VIEW_H - BOT_BANK_Y - 20);
    g.fillStyle(0x36592d, 1);
    g.fillRect(0, BOT_BANK_Y + 38, VIEW_W, 16);

    // Wavy grass edge + crisp #1c1420 dark ink bank rim
    const step = 4;
    for (let sx = 0; sx < VIEW_W; sx += step) {
      const wx = sx + camX;
      const sy = botShoreY(wx);
      // Dark ink outer edge meeting water
      g.fillStyle(0x1c1420, 1);
      g.fillRect(sx, sy, step, 2);
      // Warm stone / earthy lip
      g.fillStyle(0x7d614d, 1);
      g.fillRect(sx, sy + 2, step, 2);
      g.fillStyle(0x523e34, 1);
      g.fillRect(sx, sy + 4, step, 1);
      // Sunlit grass highlight rim
      g.fillStyle(0x7eb056, 1);
      g.fillRect(sx, sy + 5, step, 4);
      g.fillStyle(0x6a9c4a, 1);
      g.fillRect(sx, sy + 9, step, 4);
    }

    // Dappled meadow grass highlights & mossy path stones
    for (let i = 0; i < 10; i++) {
      const sx = Math.round(posMod(i * 64 + 28 - camX, BANK_LOOP) - 80);
      if (sx < -50 || sx > VIEW_W + 50) continue;
      g.fillStyle(i % 2 === 0 ? 0x6f9e4c : 0x395e2f, 0.4);
      g.fillEllipse(sx + 16, 242 + (i % 2) * 8, 38, 12);
    }

    const botStones = [68, 154, 240, 332, 418, 504, 590];
    for (let i = 0; i < botStones.length; i++) {
      const sx = Math.round(posMod(botStones[i] - camX, BANK_LOOP) - 80);
      if (sx < -16 || sx > VIEW_W + 16) continue;
      const sy = 237 + (i % 2) * 5;
      g.fillStyle(0x1c1420, 0.72);
      g.fillRect(sx - 1, sy - 1, 13, 6);
      g.fillStyle(0x8e8473, 1);
      g.fillRect(sx, sy, 11, 4);
      g.fillStyle(0xb5aa96, 1);
      g.fillRect(sx + 1, sy, 8, 2);
    }

    // Fallen sakura petals decorating the foreground grass
    for (let i = 0; i < 24; i++) {
      const sx = Math.round(posMod(i * 27 + 7 - camX, BANK_LOOP) - 80);
      if (sx < -4 || sx > VIEW_W + 4) continue;
      const sy = 229 + ((i * 19) % 36);
      g.fillStyle(i % 2 === 0 ? 0xffd9e9 : 0xf5a9c8, 0.92);
      g.fillRect(sx, sy, 2, 1);
    }

    // Cozy scalloped pink sakura bush puffs bordering bottom edge (y=256..270)
    const bushXs = [0, 88, 182, 286, 382, 492, 574];
    for (let i = 0; i < bushXs.length; i++) {
      const sx = Math.round(posMod(bushXs[i] - camX, BANK_LOOP) - 80 + Math.sin(tSec * 1.5 + i) * 0.7);
      if (sx < -32 || sx > VIEW_W + 32) continue;
      const r = 9 + (i % 3) * 2;
      g.fillStyle(0x1c1420, 0.65);
      g.fillCircle(sx, 267, r + 1);
      g.fillStyle(0xd97ea6, 1);
      g.fillCircle(sx + 6, 268, r);
      g.fillStyle(0xf5a9c8, 1);
      g.fillCircle(sx, 268, r);
      g.fillStyle(0xffd9e9, 1);
      g.fillCircle(sx - 3, 265, Math.max(4, r - 4));
    }

    // Update bottom scrolling sprites
    for (const p of this.botBankProps) {
      const sx = posMod(p.loopX - camX, BANK_LOOP) - 80;
      const sway = p.swayAmp > 0 ? Math.sin(tSec * p.swaySpeed + p.phase) * p.swayAmp : 0;
      p.img.setPosition(Math.round(sx + sway), p.baseY);
      p.img.setVisible(sx >= -32 && sx <= VIEW_W + 32);
    }
  }

  private drawStartAndFinishLines(tSec: number): void {
    const g = this.lineGfx;
    g.clear();

    // --- Checkered Start Line at START_LINE_X ---
    const startSx = Math.round(this.worldToScreenX(START_LINE_X));
    if (startSx >= -24 && startSx <= VIEW_W + 24) {
      for (let y = 66; y < 214; y += 6) {
        const rippleX = Math.round(Math.sin(tSec * 3.0 + y * 0.08) * 1);
        const odd = ((y - 66) / 6) % 2 === 0;
        g.fillStyle(0x1c1420, 0.5);
        g.fillRect(startSx - 3 + rippleX, y, 7, 6);
        g.fillStyle(odd ? 0xfff5db : 0x2c2233, 0.88);
        g.fillRect(startSx - 2 + rippleX, y, 3, 6);
        g.fillStyle(odd ? 0x2c2233 : 0xfff5db, 0.88);
        g.fillRect(startSx + 1 + rippleX, y, 3, 6);
      }
      // Crisp wooden anchor posts with cream start pennants on top & bottom banks
      for (const py of [62, 214]) {
        g.fillStyle(0x1c1420, 1);
        g.fillRect(startSx - 3, py - 10, 6, 13);
        g.fillStyle(0x8c5a37, 1);
        g.fillRect(startSx - 2, py - 9, 4, 11);
        g.fillStyle(0xf5c242, 1);
        g.fillRect(startSx - 2, py - 10, 4, 2);
        g.fillStyle(0x1c1420, 0.9);
        g.fillTriangle(startSx + 2, py - 9, startSx + 2, py - 3, startSx + 11, py - 6);
        g.fillStyle(0xfff4dc, 1);
        g.fillTriangle(startSx + 3, py - 8, startSx + 3, py - 4, startSx + 10, py - 6);
      }
    }

    // --- Buoyant Festive Finish Line at COURSE_LENGTH ---
    const finSx = Math.round(this.worldToScreenX(COURSE_LENGTH));
    const showFinish = finSx >= -40 && finSx <= VIEW_W + 40;
    if (showFinish) {
      // Subtle golden concentric beacon aura around top & bottom finish buoys
      const glowPulse = 0.85 + Math.sin(tSec * 4.5) * 0.15;
      g.fillStyle(0xffe45e, 0.16 * glowPulse);
      g.fillCircle(finSx, 67, 16);
      g.fillCircle(finSx, 213, 16);
      g.fillStyle(0xfff5c0, 0.24 * glowPulse);
      g.fillCircle(finSx, 67, 9);
      g.fillCircle(finSx, 213, 9);

      // Floating red-cream checkered water banner across the whole brook!
      for (let y = 66; y < 214; y += 6) {
        const wave = Math.round(Math.sin(tSec * 4.2 + y * 0.09) * 1.5);
        const odd = ((y - 66) / 6) % 2 === 0;
        g.fillStyle(0x1c1420, 0.72);
        g.fillRect(finSx - 5 + wave, y, 10, 6);
        g.fillStyle(odd ? 0xd94b4b : 0xfff4dc, 0.96);
        g.fillRect(finSx - 4 + wave, y, 4, 6);
        g.fillStyle(odd ? 0xfff4dc : 0xd94b4b, 0.96);
        g.fillRect(finSx + wave, y, 4, 6);
      }

      // Floating red-cream triangular bunting flags streaming slightly downstream (right)
      for (let y = 74; y <= 204; y += 16) {
        const flutter = Math.round(Math.sin(tSec * 6.4 + y * 0.2) * 2);
        const isRed = ((y - 74) / 16) % 2 === 0;
        g.fillStyle(0x1c1420, 0.75);
        g.fillTriangle(finSx + 4, y - 4, finSx + 4, y + 4, finSx + 14 + flutter, y);
        g.fillStyle(isRed ? 0xe05252 : 0xfff4dc, 0.96);
        g.fillTriangle(finSx + 4, y - 3, finSx + 4, y + 3, finSx + 12 + flutter, y);
      }

      if (this.finishBuoyTop?.active) {
        const bob = Math.sin(tSec * 3.6) * 1.4;
        this.finishBuoyTop.setPosition(finSx, Math.round(67 + bob)).setVisible(true);
      }
      if (this.finishBuoyBot?.active) {
        const bob = Math.sin(tSec * 3.6 + 1.4) * 1.4;
        this.finishBuoyBot.setPosition(finSx, Math.round(213 + bob)).setVisible(true);
      }
    } else {
      this.finishBuoyTop?.setVisible(false);
      this.finishBuoyBot?.setVisible(false);
    }
  }

  private drawWakesAndRipples(tSec: number): void {
    const g = this.wakeGfx;
    g.clear();

    // Expanding concentric elliptical water ripples
    for (const rp of this.ripples) {
      const sx = Math.round(this.worldToScreenX(rp.wx));
      if (sx < -32 || sx > VIEW_W + 32) continue;
      const p = rp.age / rp.life;
      const r = rp.startR + (rp.maxR - rp.startR) * p;
      const a = rp.alpha * (1 - p);
      if (a <= 0.02) continue;
      g.lineStyle(1, rp.color, a);
      g.strokeEllipse(sx, Math.round(rp.y), Math.round(r * 2), Math.round(r * 1.05));
    }

    // Crisp V-wake white pixel ribbons right behind the player boat
    if (!this.run.finished) {
      const py = Math.round(this.run.y + 5);
      const boosted = this.run.boostTimer > 0;
      const wakeLen = boosted ? 34 : 22;
      const wakeCol = boosted ? 0xaafbff : 0xf0fcff;
      for (let d = 6; d <= wakeLen; d += 4) {
        const frac = d / wakeLen;
        const spread = Math.round(3 + frac * (boosted ? 12 : 9));
        const a = (1 - frac) * (boosted ? 0.85 : 0.62);
        const sz = frac < 0.45 ? 3 : 2;
        g.fillStyle(wakeCol, a);
        g.fillRect(PLAYER_SCREEN_X - d, py - spread, sz, 1);
        g.fillRect(PLAYER_SCREEN_X - d, py + spread, sz, 1);
        if (boosted && d % 8 === 6) {
          g.fillStyle(0xffffff, a * 0.9);
          g.fillRect(PLAYER_SCREEN_X - d - 2, py, 4, 1);
        }
      }
    }

    // Individual pixel V-wake droplets
    for (const d of this.wakeDrops) {
      const sx = Math.round(this.worldToScreenX(d.wx));
      if (sx < -12 || sx > VIEW_W + 12) continue;
      const a = (1 - d.age / d.life) * 0.82;
      if (a <= 0.04) continue;
      g.fillStyle(d.color, a);
      g.fillRect(sx, Math.round(d.y), d.size, Math.max(1, d.size - 1));
    }

    // Subtle tactile pointer/touch target lane ripple ring when gliding
    const activeTarget = this.dragActive ? this.dragTargetY : this.tapTargetY;
    if (activeTarget !== null && !this.run.finished && !this.boatDockOpen && !this.resultsOpen) {
      const pulse = 7 + Math.sin(tSec * 8) * 2;
      g.lineStyle(1, 0xe8fdff, 0.5);
      g.strokeEllipse(PLAYER_SCREEN_X + 24, Math.round(activeTarget), Math.round(pulse * 2), Math.round(pulse));
      g.fillStyle(0x7efaff, 0.55);
      g.fillCircle(PLAYER_SCREEN_X + 24, Math.round(activeTarget), 1.5);
    }
  }

  private drawEntitiesAndUnderFx(tSec: number): void {
    const g = this.entityUnderGfx;
    g.clear();

    for (const e of this.run.entities) {
      const vis = this.entityVisuals.get(e.id);
      if (!vis || !vis.sprite.active) continue;
      if (e.collected) {
        vis.sprite.setVisible(false);
        continue;
      }

      const sx = Math.round(this.worldToScreenX(e.x));
      if (sx < -28 || sx > VIEW_W + 28) {
        vis.sprite.setVisible(false);
        continue;
      }

      const sy = Math.round(e.y);
      vis.sprite.setVisible(true);

      if (e.kind === 'swirl') {
        // Gently rotating lotus whirlpool + concentric water ring
        const r = 13 + Math.sin(tSec * 3.6 + e.id) * 1.5;
        g.lineStyle(1, 0x9ef0f7, 0.42);
        g.strokeCircle(sx, sy, r);
        g.fillStyle(0x164657, 0.28);
        g.fillCircle(sx, sy, 11);
        vis.sprite.setPosition(sx, sy);
        vis.sprite.setAngle(((tSec * 72 + e.id * 41) % 360));
      } else if (e.kind === 'petal') {
        // Bobbing golden star petal with warm concentric fillCircle glow (NO fillRect halos!)
        const bob = Math.sin(tSec * 4.2 + e.id * 1.13) * 2.1;
        const pulse = 0.85 + Math.sin(tSec * 5.4 + e.id) * 0.15;
        const py = Math.round(sy + bob);
        g.fillStyle(0xffd54a, 0.14 * pulse);
        g.fillCircle(sx, py, 16);
        g.fillStyle(0xffe678, 0.24 * pulse);
        g.fillCircle(sx, py, 11);
        g.fillStyle(0xfff7c2, 0.34 * pulse);
        g.fillCircle(sx, py, 6);
        vis.sprite.setPosition(sx, py);
        vis.sprite.setAngle(Math.sin(tSec * 2.6 + e.id) * 8);
      } else if (e.kind === 'boost') {
        // Pulsing bright cyan ripple boost chevron
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 6.8 + e.id * 0.9);
        g.fillStyle(0x52f2ff, 0.12 + pulse * 0.12);
        g.fillCircle(sx, sy, 15 + pulse * 2);
        g.fillStyle(0xaefcff, 0.2 + pulse * 0.14);
        g.fillCircle(sx, sy, 9);
        const driftX = Math.round(Math.sin(tSec * 6.8 + e.id) * 1.4);
        vis.sprite.setPosition(sx + driftX, sy);
        vis.sprite.setAlpha(0.86 + pulse * 0.14);
      } else if (e.kind === 'rock') {
        // Soft water shadow & upstream white foam curl
        g.fillStyle(0x123947, 0.45);
        g.fillEllipse(sx, sy + 6, 24, 9);
        g.lineStyle(1, 0xdcfaff, 0.45);
        g.strokeEllipse(sx, sy + 6, 26 + Math.sin(tSec * 3.1 + e.id) * 2, 10);
        vis.sprite.setPosition(sx, sy);
        vis.sprite.setDepth(50 + sy);
      } else {
        // lily_cluster gently bobbing on pond
        const bob = Math.sin(tSec * 2.7 + e.id * 1.5) * 1.0;
        const py = Math.round(sy + bob);
        g.fillStyle(0x123947, 0.38);
        g.fillEllipse(sx, sy + 6, 24, 9);
        vis.sprite.setPosition(sx, py);
        vis.sprite.setDepth(50 + sy);
      }
    }
  }

  private drawRivals(tSec: number): void {
    for (const rv of this.rivalVisuals) {
      const model = this.run.rivals.find((m) => m.id === rv.id);
      if (!model) continue;

      const sx = Math.round(this.worldToScreenX(model.x));
      const bob = Math.sin(tSec * 4.8 + model.wavePhase) * 1.2;
      const sy = Math.round(model.y + bob);
      const onScreen = sx >= -22 && sx <= VIEW_W + 22;

      rv.sprite.setVisible(onScreen);
      if (onScreen) {
        rv.sprite.setPosition(sx, sy);
        rv.sprite.setDepth(50 + Math.round(model.y));
        const waveVy = Math.cos(this.run.elapsedSec * 1.3 + model.wavePhase) * 7;
        rv.sprite.setAngle(Phaser.Math.Clamp(waveVy, -8, 8));

        // Soft hull water shadow in under-layer
        this.entityUnderGfx.fillStyle(0x103645, 0.42);
        this.entityUnderGfx.fillEllipse(sx, Math.round(model.y + 7), 22, 8);

        // Subtle bobbing name tag when cleanly inside frame
        const showTag = sx >= 28 && sx <= VIEW_W - 28 && sy >= 74;
        rv.tagTxt.setVisible(showTag);
        rv.tagBg.setVisible(showTag);
        if (showTag) {
          const ty = Math.max(36, sy - 18);
          rv.tagTxt.setPosition(sx, ty);
          const tw = Math.max(26, Math.round(rv.tagTxt.getTextBounds(false).local.width) + 6);
          rv.tagBg.clear();
          rv.tagBg.fillStyle(0x18101c, 0.56);
          rv.tagBg.fillRect(Math.round(sx - tw * 0.5), ty - 5, tw, 10);
        }
        rv.edgePip.setVisible(false);
      } else {
        rv.tagTxt.setVisible(false);
        rv.tagBg.setVisible(false);
        // Subtle tiny ahead/behind edge indicator arrow
        rv.edgePip.clear();
        const col = model.id === 'duck' ? 0xffe066 : 0x86eb7a;
        const ey = Math.round(Phaser.Math.Clamp(model.y, 76, 204));
        if (sx > VIEW_W + 22 && !this.run.finished) {
          rv.edgePip.setVisible(true);
          rv.edgePip.fillStyle(0x1c1420, 0.85);
          rv.edgePip.fillTriangle(VIEW_W - 10, ey - 5, VIEW_W - 10, ey + 5, VIEW_W - 3, ey);
          rv.edgePip.fillStyle(col, 0.95);
          rv.edgePip.fillTriangle(VIEW_W - 9, ey - 3, VIEW_W - 9, ey + 3, VIEW_W - 4, ey);
        } else {
          rv.edgePip.setVisible(false);
        }
      }
    }
  }

  private drawPlayerBoat(tSec: number): void {
    const sx = PLAYER_SCREEN_X;
    const bob = Math.sin(tSec * 5.2) * (this.run.boostTimer > 0 ? 0.7 : 1.15);
    const sy = Math.round(this.run.y + bob);

    this.playerShadowGfx.clear();
    this.playerShadowGfx.setDepth(49 + Math.round(this.run.y));

    // Soft concentric cyan boost tailwind halo + twinkling pixel sparkles (zero fillRect halos!)
    if (this.run.boostTimer > 0 && !this.run.finished) {
      const pulse = 0.85 + Math.sin(tSec * 12) * 0.15;
      this.playerShadowGfx.fillStyle(0x52f2ff, 0.16 * pulse);
      this.playerShadowGfx.fillCircle(sx - 2, sy + 1, 21);
      this.playerShadowGfx.fillStyle(0xaefcff, 0.25 * pulse);
      this.playerShadowGfx.fillCircle(sx - 4, sy + 2, 13);
      for (let i = 0; i < 4; i++) {
        const spX = Math.round(sx - 15 - ((tSec * 52 + i * 11) % 24));
        const spY = Math.round(sy + Math.sin(tSec * 9 + i * 2.1) * 9);
        this.playerShadowGfx.fillStyle(i % 2 === 0 ? 0xffffff : 0xffe878, 0.9);
        this.playerShadowGfx.fillRect(spX, spY - 1, 1, 3);
        this.playerShadowGfx.fillRect(spX - 1, spY, 3, 1);
      }
    }

    // Soft water reflection contact shadow under origami hull
    this.playerShadowGfx.fillStyle(0x0f3240, 0.48);
    this.playerShadowGfx.fillEllipse(sx, Math.round(this.run.y + 7), 24, 8);

    this.playerSprite.setPosition(sx, sy);
    this.playerSprite.setDepth(50 + Math.round(this.run.y));

    if (this.run.spinTimer > 0) {
      // Playful dizzy whirlpool spin!
      const spinAngle = ((0.85 - this.run.spinTimer) * 560) % 360;
      this.playerSprite.setAngle(spinAngle);

      this.playerDizzyGfx.clear();
      this.playerDizzyGfx.setVisible(true);
      for (let i = 0; i < 3; i++) {
        const a = tSec * 7 + (Math.PI * 2 * i) / 3;
        const ox = Math.round(sx + Math.cos(a) * 11);
        const oy = Math.round(sy - 14 + Math.sin(a) * 3.5);
        this.playerDizzyGfx.fillStyle(0x1c1420, 0.9);
        this.playerDizzyGfx.fillRect(ox - 2, oy - 2, 4, 4);
        this.playerDizzyGfx.fillStyle(i === 0 ? 0xffe45e : 0xffc6df, 1);
        this.playerDizzyGfx.fillRect(ox - 1, oy - 1, 2, 2);
      }
    } else {
      const tilt = Phaser.Math.Clamp(this.run.vy * 0.09, -13, 13);
      this.playerSprite.setAngle(tilt);
      if (this.playerDizzyGfx.visible) {
        this.playerDizzyGfx.clear();
        this.playerDizzyGfx.setVisible(false);
      }
    }
  }

  private drawBoostStreaks(): void {
    const g = this.boostFxGfx;
    g.clear();
    if (this.speedStreaks.length === 0) return;
    for (const st of this.speedStreaks) {
      g.fillStyle(st.color, st.alpha);
      g.fillRect(Math.round(st.x), Math.round(st.y), Math.round(st.len), 1);
      g.fillStyle(0xffffff, st.alpha * 0.7);
      g.fillRect(Math.round(st.x), Math.round(st.y), Math.max(3, Math.round(st.len * 0.35)), 1);
    }
  }

  private drawDriftingPetals(tSec: number): void {
    const g = this.petalGfx;
    g.clear();
    for (const p of this.petals) {
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      const flip = Math.sin(tSec * 4.5 + p.phase) > 0;
      g.fillStyle(p.color, 0.88);
      if (flip) {
        g.fillRect(px, py, p.size, Math.max(1, p.size - 1));
        g.fillStyle(0xfff0f6, 0.75);
        g.fillRect(px, py, 1, 1);
      } else {
        g.fillRect(px, py, Math.max(1, p.size - 1), p.size);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Origami Boat Dock Drawer (depth = 920, 392x164)
  // ---------------------------------------------------------------------------

  private openBoatDock(): void {
    if (this.boatDockOpen || this.exiting) return;
    if (this.resultsOpen) this.closeResultsModal(true);

    this.boatDockOpen = true;
    this.dragActive = false;
    this.dragPointerId = null;
    this.dragTargetY = null;
    this.syncPortraitVisibility();

    const lang = this.getActiveLang();
    const root = this.add.container(0, 0).setDepth(920).setScrollFactor(0);
    this.boatDockRoot = root;

    // Dimmed click-outside backdrop
    const dim = this.add
      .rectangle(VIEW_W * 0.5, VIEW_H * 0.5, VIEW_W, VIEW_H, 0x120b18, 0.62)
      .setInteractive();
    dim.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      this.pointerConsumedByUi = true;
      const inside =
        ptr.x >= DOCK_X &&
        ptr.x <= DOCK_X + DOCK_W &&
        ptr.y >= DOCK_Y &&
        ptr.y <= DOCK_Y + DOCK_H;
      if (!inside) {
        sound.uiClick();
        this.closeBoatDock();
      }
    });
    root.add(dim);

    // Main cozy walnut-brass frame (392x164)
    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      root.add(makeNineSlicePanel(this, DOCK_X, DOCK_Y, DOCK_W, DOCK_H, 0));
    } else {
      const fg = this.add.graphics();
      drawWoodPanel(fg, DOCK_X, DOCK_Y, DOCK_W, DOCK_H, 0x3b2628, 0x9c6a42, 0.98);
      root.add(fg);
    }

    // Header brass hairline + recessed coin pill
    const hdrG = this.add.graphics();
    hdrG.fillStyle(0x1c1420, 0.9);
    hdrG.fillRect(DOCK_X + 8, DOCK_Y + 27, DOCK_W - 16, 1);
    hdrG.fillStyle(0xb87d4b, 0.55);
    hdrG.fillRect(DOCK_X + 8, DOCK_Y + 28, DOCK_W - 16, 1);

    // Coin badge pill
    const coinPillX = DOCK_X + DOCK_W - 110;
    const coinPillY = DOCK_Y + 8;
    hdrG.fillStyle(0x1c1420, 1);
    hdrG.fillRect(coinPillX, coinPillY, 72, 16);
    hdrG.fillStyle(0x7c5434, 1);
    hdrG.fillRect(coinPillX + 1, coinPillY + 1, 70, 14);
    hdrG.fillStyle(0x28191e, 1);
    hdrG.fillRect(coinPillX + 2, coinPillY + 2, 68, 12);
    root.add(hdrG);

    const titleLabel = lang === 'vi' ? '★ BẾN THUYỀN GIẤY' : '★ ORIGAMI BOAT DOCK';
    const titleTxt = makePixelText(this, DOCK_X + 12, DOCK_Y + 15, titleLabel, {
      font: 'pixel_lg_outline',
      size: 16,
      color: '#ffe48a',
      originX: 0,
      originY: 0.5,
    });
    fitPixelText(titleTxt, 250);
    root.add(titleTxt);

    if (this.textures.exists('particles')) {
      root.add(this.add.image(coinPillX + 9, coinPillY + 8, 'particles', 5).setOrigin(0.5, 0.5));
    }
    this.dockCoinTxt = makePixelText(this, coinPillX + 66, coinPillY + 7, `${store.state.coins}g`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe45e',
      originX: 1,
      originY: 0.5,
    });
    root.add(this.dockCoinTxt);

    // Crisp ASCII 'X' close button (no unsupported Unicode multiply glyph)
    const closeBtn = makeWoodButton(this, {
      x: DOCK_X + DOCK_W - 20,
      y: DOCK_Y + 16,
      w: 22,
      h: 17,
      label: 'X',
      onClick: () => {
        this.pointerConsumedByUi = true;
        this.closeBoatDock();
      },
      fillHex: 0x6e2f38,
      hoverHex: 0x8f3e49,
      borderHex: 0xc97b7b,
      textColor: '#fff2e6',
      depth: 925,
    });
    root.add(closeBtn);

    // Footer note explaining Garden Koi Pond live sync!
    const noteLabel =
      lang === 'vi'
        ? '• Cũng thả nổi trên Ao Cá Koi Vườn! •'
        : '• Also floats on Garden Koi Pond! •';
    const noteTxt = makePixelText(this, VIEW_W * 0.5, DOCK_Y + DOCK_H - 12, noteLabel, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#9ee8f0',
      originX: 0.5,
      originY: 0.5,
      align: 'center',
    });
    fitPixelText(noteTxt, DOCK_W - 24);
    root.add(noteTxt);

    this.dockBody = this.add.container(0, 0);
    root.add(this.dockBody);
    this.renderBoatDockBody();

    mobileBridge.updateHud({
      modalOpen: true,
      modalKind: 'decor',
      forceFit: true,
    });
  }

  private renderBoatDockBody(): void {
    if (!this.dockBody?.active) return;
    this.dockBody.removeAll(true);
    this.dockPreviewSprites = [];

    const lang = this.getActiveLang();
    const reg = store.state.regatta;
    const coins = store.state.coins;

    if (this.dockCoinTxt?.active) {
      this.dockCoinTxt.setText(`${coins}g`);
    }

    const cardW = 180;
    const cardH = 50;
    const gapX = 10;
    const gapY = 6;
    const startX = DOCK_X + 11;
    const startY = DOCK_Y + 34;

    for (let i = 0; i < BOAT_SKINS.length; i++) {
      const skin = BOAT_SKINS[i];
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = startX + col * (cardW + gapX);
      const cy = startY + row * (cardH + gapY);

      const owned = reg.ownedBoats.includes(skin.id);
      const active = reg.selectedBoat === skin.id;
      const canAfford = coins >= skin.cost;

      const cg = this.add.graphics();
      // Card bevel box
      cg.fillStyle(0x140d18, 0.55);
      cg.fillRect(cx + 1, cy + 2, cardW, cardH);
      cg.fillStyle(0x1c1420, 1);
      cg.fillRect(cx, cy, cardW, cardH);
      cg.fillStyle(active ? 0xf5c242 : owned ? 0x8c6244 : 0x5c4654, 1);
      cg.fillRect(cx + 1, cy + 1, cardW - 2, cardH - 2);
      cg.fillStyle(active ? 0x4b3424 : owned ? 0x352427 : 0x281c24, 1);
      cg.fillRect(cx + 2, cy + 2, cardW - 4, cardH - 4);
      if (active) {
        cg.fillStyle(0xffe896, 0.25);
        cg.fillRect(cx + 2, cy + 2, cardW - 4, 1);
      }

      // Recessed mini koi-brook pond window for crisp 32x32 boat preview
      const px = cx + 6;
      const py = cy + 6;
      cg.fillStyle(0x18101c, 1);
      cg.fillRect(px, py, 38, 38);
      cg.fillStyle(0x236778, 1);
      cg.fillRect(px + 1, py + 1, 36, 36);
      cg.fillStyle(0x2e8092, 1);
      cg.fillRect(px + 1, py + 1, 36, 12);
      cg.fillStyle(0x3a91a2, 1);
      cg.fillRect(px + 1, py + 28, 36, 9);
      cg.fillStyle(0x9cecf5, 0.45);
      cg.fillRect(px + 5, py + 31, 12, 1);
      cg.fillRect(px + 21, py + 29, 10, 1);
      cg.fillStyle(0xffeaf3, 0.65);
      cg.fillRect(px + 6, py + 7, 2, 1);
      cg.fillRect(px + 29, py + 10, 2, 1);
      this.dockBody.add(cg);

      if (this.textures.exists('regatta_sheet')) {
        const boatImg = this.add
          .image(px + 19, py + 19, 'regatta_sheet', skin.frame)
          .setOrigin(0.5, 0.5);
        this.dockBody.add(boatImg);
        this.dockPreviewSprites.push({ img: boatImg, baseY: py + 19, phase: i * 1.25 });
      }

      // Hull name
      const nameStr = lang === 'vi' ? skin.nameVi : skin.name;
      const nameTxt = makePixelText(this, cx + 49, cy + 10, nameStr, {
        font: 'pixel_sm_outline',
        size: 13,
        color: active ? '#ffe88a' : '#fff5db',
        originX: 0,
        originY: 0.5,
      });
      fitPixelText(nameTxt, cardW - 55);
      this.dockBody.add(nameTxt);

      // Speed / turn bonus tag
      const bonusStr = formatBonusTag(skin.speedBonus, skin.turnBonus, lang);
      const bonusTxt = makePixelText(this, cx + 49, cy + 22, bonusStr, {
        font: 'pixel_sm_outline',
        size: 13,
        color: skin.speedBonus > 1 ? '#9ef5ff' : '#d8ccb8',
        originX: 0,
        originY: 0.5,
      });
      fitPixelText(bonusTxt, cardW - 55);
      this.dockBody.add(bonusTxt);

      // Action button: ACTIVE ✓ / EQUIP / BUY XXg
      let btnLabel: string;
      let fillHex: number;
      let hoverHex: number;
      let borderHex: number;
      let textColor: string;
      if (active) {
        btnLabel = lang === 'vi' ? 'ĐANG DÙNG ✓' : 'ACTIVE ✓';
        fillHex = 0x2e6140;
        hoverHex = 0x356f49;
        borderHex = 0xf5cf56;
        textColor = '#e8ffd4';
      } else if (owned) {
        btnLabel = lang === 'vi' ? 'CHỌN' : 'EQUIP';
        fillHex = 0x2b5d6b;
        hoverHex = 0x397a8c;
        borderHex = 0x7fd4e0;
        textColor = '#e6fbff';
      } else if (canAfford) {
        btnLabel = lang === 'vi' ? `MUA ${skin.cost}g` : `BUY ${skin.cost}g`;
        fillHex = 0x7c4f24;
        hoverHex = 0x9c6530;
        borderHex = 0xf5c242;
        textColor = '#fff4c9';
      } else {
        btnLabel = lang === 'vi' ? `MUA ${skin.cost}g` : `BUY ${skin.cost}g`;
        fillHex = 0x302536;
        hoverHex = 0x3a2e42;
        borderHex = 0x625069;
        textColor = '#a89ab0';
      }

      const btn = makeWoodButton(this, {
        x: cx + 111,
        y: cy + 38,
        w: 122,
        h: 16,
        label: btnLabel,
        onClick: () => {
          this.pointerConsumedByUi = true;
          this.onPickBoat(skin.id, cx + 111, cy + 28);
        },
        fillHex,
        hoverHex,
        borderHex,
        textColor,
        depth: 924,
      });
      this.dockBody.add(btn);
    }
  }

  private onPickBoat(id: BoatSkinId, fxX: number, fxY: number): void {
    const lang = this.getActiveLang();
    const res = store.buyOrSelectBoat(id);
    if (!res.ok) {
      const msg = lang === 'vi' ? 'Chưa đủ xu!' : 'Need more coins!';
      spawnFloatingText(this, fxX, fxY, msg, '#ffb3b3', 9, 14, 650);
      return;
    }

    const skin = BOAT_SKIN_MAP[id];
    this.run.boatId = id;
    this.run.baseSpeed = BASE_BOAT_SPEED * skin.speedBonus;
    this.syncPlayerBoatTexture();

    if (res.purchased) {
      sound.coin();
      spawnParticleBurst(this, fxX - 58, fxY - 4, 2, 7, 0xffe45e, 24, 950);
      spawnFloatingText(
        this,
        fxX,
        fxY,
        lang === 'vi' ? 'ĐÃ MUA! ★' : 'UNLOCKED! ★',
        '#ffe45e',
        9,
        16,
        700,
      );
    }

    this.renderBoatDockBody();
    this.refreshHud();
    this.pushMobileSnapshot();
  }

  private closeBoatDock(silentHud = false): void {
    if (!this.boatDockOpen && !this.boatDockRoot) return;
    this.boatDockOpen = false;
    this.dockPreviewSprites = [];
    if (this.boatDockRoot?.active) {
      this.boatDockRoot.destroy(true);
    }
    this.boatDockRoot = null;
    this.dockBody = null;
    this.dockCoinTxt = null;
    this.pointerConsumedByUi = false;
    this.syncPortraitVisibility();
    if (!silentHud) {
      mobileBridge.updateHud({
        modalOpen: this.resultsOpen,
        modalKind: null,
        forceFit: this.resultsOpen,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Finish Results Modal (depth = 930)
  // ---------------------------------------------------------------------------

  private openResultsModal(isNewBestTime: boolean, isNewBestScore: boolean): void {
    this.closeResultsModal(true);
    this.resultsOpen = true;
    this.syncPortraitVisibility();

    const lang = this.getActiveLang();
    const root = this.add.container(0, 0).setDepth(930).setScrollFactor(0);
    this.resultsRoot = root;

    // Dimmed backdrop
    const dim = this.add
      .rectangle(VIEW_W * 0.5, VIEW_H * 0.5, VIEW_W, VIEW_H, 0x120b18, 0.64)
      .setInteractive();
    dim.on('pointerdown', () => {
      this.pointerConsumedByUi = true;
    });
    root.add(dim);

    // Animated pop-in card container centered at screen center
    const card = this.add.container(VIEW_W * 0.5, VIEW_H * 0.5);
    root.add(card);
    const ox = -Math.round(RES_W * 0.5);
    const oy = -Math.round(RES_H * 0.5);

    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      card.add(makeNineSlicePanel(this, ox, oy, RES_W, RES_H, 2));
    } else {
      const fg = this.add.graphics();
      drawWoodPanel(fg, ox, oy, RES_W, RES_H, 0x2d1f30, 0xf5c242, 0.98);
      card.add(fg);
    }

    // Header
    const headerStr = lang === 'vi' ? '★ VỀ ĐÍCH! ★' : '★ FINISH! ★';
    card.add(
      makePixelText(this, 0, oy + 17, headerStr, {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe48a',
        originX: 0.5,
        originY: 0.5,
        align: 'center',
      }),
    );

    const decG = this.add.graphics();
    // Brass divider beneath title
    decG.fillStyle(0x1c1420, 0.9);
    decG.fillRect(ox + 12, oy + 29, RES_W - 24, 1);
    decG.fillStyle(0xf5c242, 0.55);
    decG.fillRect(ox + 12, oy + 30, RES_W - 24, 1);

    // Huge golden/rank concentric badge on the left
    const rankStyle = RANK_STYLE[this.run.rank];
    const badgeX = ox + 56;
    const badgeY = oy + 68;
    decG.fillStyle(rankStyle.hex, 0.14);
    decG.fillCircle(badgeX, badgeY, 34);
    decG.fillStyle(rankStyle.hex, 0.22);
    decG.fillCircle(badgeX, badgeY, 29);
    decG.fillStyle(0x1c1420, 1);
    decG.fillCircle(badgeX, badgeY, 26);
    decG.fillStyle(rankStyle.ring, 1);
    decG.fillCircle(badgeX, badgeY, 24);
    decG.fillStyle(0x1c1420, 1);
    decG.fillCircle(badgeX, badgeY, 21);
    decG.fillStyle(rankStyle.fill, 1);
    decG.fillCircle(badgeX, badgeY, 20);
    // Tiny top sparkle dots inside badge
    decG.fillStyle(0xffffff, 0.65);
    decG.fillRect(badgeX - 10, badgeY - 12, 2, 2);
    decG.fillRect(badgeX + 9, badgeY - 10, 2, 2);

    // Recessed right stats box
    const statX = ox + 102;
    const statY = oy + 37;
    const statW = RES_W - 114;
    const statH = 98;
    decG.fillStyle(0x18101c, 1);
    decG.fillRect(statX, statY, statW, statH);
    decG.fillStyle(0x6e4e3d, 1);
    decG.fillRect(statX + 1, statY + 1, statW - 2, statH - 2);
    decG.fillStyle(0x241826, 1);
    decG.fillRect(statX + 2, statY + 2, statW - 4, statH - 4);

    // Golden reward row pill at bottom of stats box
    decG.fillStyle(0x18101c, 1);
    decG.fillRect(statX + 7, statY + 72, statW - 14, 20);
    decG.fillStyle(0xc99334, 1);
    decG.fillRect(statX + 8, statY + 73, statW - 16, 18);
    decG.fillStyle(0x3f2c1b, 1);
    decG.fillRect(statX + 9, statY + 74, statW - 18, 16);
    card.add(decG);

    // Huge crisp 2x native (32px) rank glyph
    card.add(
      makePixelText(this, badgeX, badgeY - 1, this.run.rank, {
        font: 'pixel_lg_outline',
        size: 32,
        color: rankStyle.text,
        originX: 0.5,
        originY: 0.5,
        align: 'center',
      }),
    );

    card.add(
      makePixelText(this, badgeX, badgeY + 34, lang === 'vi' ? 'XẾP HẠNG' : 'RANK', {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#e8d8be',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    // Winning hull mini sprite proudly displayed beneath rank label
    const skin = BOAT_SKIN_MAP[this.run.boatId] ?? BOAT_SKIN_MAP.newsprint;
    if (this.textures.exists('regatta_sheet')) {
      card.add(this.add.image(badgeX, badgeY + 56, 'regatta_sheet', skin.frame).setOrigin(0.5, 0.5));
    }

    // Placement heading
    const placeLabel = formatPlaceBanner(this.run.place, lang);
    card.add(
      makePixelText(this, statX + 9, statY + 12, placeLabel, {
        font: 'pixel_lg_outline',
        size: 16,
        color: placeColorHex(this.run.place),
        originX: 0,
        originY: 0.5,
      }),
    );

    if (isNewBestTime || isNewBestScore) {
      const nbStr = t(lang, 'newBest');
      card.add(
        makePixelText(this, statX + statW - 9, statY + 12, nbStr, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe45e',
          originX: 1,
          originY: 0.5,
        }),
      );
    }

    // Time row
    const labelCol = '#d8cbb8';
    const rowX = statX + 9;
    const valX = statX + statW - 9;
    card.add(
      makePixelText(this, rowX, statY + 30, lang === 'vi' ? 'THỜI GIAN' : 'TIME', {
        font: 'pixel_sm_outline',
        size: 13,
        color: labelCol,
        originX: 0,
        originY: 0.5,
      }),
    );
    card.add(
      makePixelText(this, valX, statY + 30, `${this.run.elapsedSec.toFixed(2)}s`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: isNewBestTime ? '#ffe45e' : '#fff5db',
        originX: 1,
        originY: 0.5,
      }),
    );

    // Star Petals row
    card.add(
      makePixelText(this, rowX, statY + 44, lang === 'vi' ? 'CÁNH SAO' : 'PETALS', {
        font: 'pixel_sm_outline',
        size: 13,
        color: labelCol,
        originX: 0,
        originY: 0.5,
      }),
    );
    card.add(
      makePixelText(this, valX, statY + 44, `${this.run.petalsCollected} / ${this.run.totalPetals}`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd6e9',
        originX: 1,
        originY: 0.5,
      }),
    );

    // Score row
    card.add(
      makePixelText(this, rowX, statY + 58, t(lang, 'score'), {
        font: 'pixel_sm_outline',
        size: 13,
        color: labelCol,
        originX: 0,
        originY: 0.5,
      }),
    );
    card.add(
      makePixelText(this, valX, statY + 58, `★ ${this.run.score}`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe45e',
        originX: 1,
        originY: 0.5,
      }),
    );

    // Coins earned pill
    const rewardLabel = lang === 'vi' ? 'THƯỞNG' : 'REWARD';
    card.add(
      makePixelText(this, statX + 14, statY + 81, rewardLabel, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#f5dfb8',
        originX: 0,
        originY: 0.5,
      }),
    );
    if (this.textures.exists('particles')) {
      card.add(this.add.image(statX + statW - 52, statY + 82, 'particles', 5).setOrigin(0.5, 0.5));
    }
    card.add(
      makePixelText(this, statX + statW - 14, statY + 81, `+${this.run.rewardCoins}g`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe45e',
        originX: 1,
        originY: 0.5,
      }),
    );

    // Bottom buttons: RACE AGAIN & ◀ GARDEN
    const btnY = oy + RES_H - 22;
    const raceAgainBtn = makeWoodButton(this, {
      x: -66,
      y: btnY,
      w: 120,
      h: 23,
      label: t(lang, 'regattaRace'),
      onClick: () => {
        this.pointerConsumedByUi = true;
        this.startNewRace(true);
      },
      fillHex: 0x346d49,
      hoverHex: 0x458c5f,
      borderHex: 0x9ce07e,
      textColor: '#f2ffe8',
      depth: 935,
    });
    card.add(raceAgainBtn);

    const gardenBtn = makeWoodButton(this, {
      x: 66,
      y: btnY,
      w: 116,
      h: 23,
      label: `◀ ${t(lang, 'cottageExit')}`,
      onClick: () => {
        this.pointerConsumedByUi = true;
        this.exitToGarden();
      },
      fillHex: 0x5c3a28,
      hoverHex: 0x7d5034,
      borderHex: 0xc99056,
      textColor: '#fff5db',
      depth: 935,
    });
    card.add(gardenBtn);

    card.setScale(0.9);
    this.tweens.add({
      targets: card,
      scaleX: 1,
      scaleY: 1,
      duration: 210,
      ease: 'Back.Out',
    });

    mobileBridge.updateHud({
      modalOpen: true,
      modalKind: null,
      forceFit: true,
    });
  }

  private closeResultsModal(silentHud = false): void {
    if (!this.resultsOpen && !this.resultsRoot) return;
    this.resultsOpen = false;
    if (this.resultsRoot?.active) {
      this.resultsRoot.destroy(true);
    }
    this.resultsRoot = null;
    this.pointerConsumedByUi = false;
    this.syncPortraitVisibility();
    if (!silentHud) {
      mobileBridge.updateHud({
        modalOpen: this.boatDockOpen,
        modalKind: this.boatDockOpen ? 'decor' : null,
        forceFit: this.boatDockOpen,
      });
    }
  }

  private exitToGarden(zone = 'orchard'): void {
    if (this.exiting) return;
    this.exiting = true;
    transitionToScene(this, 'GardenScene', { zone }, 'bayer', 250);
  }

  // ---------------------------------------------------------------------------
  // Mobile Portrait Bridge Registration
  // ---------------------------------------------------------------------------

  private registerMobileBridge(): void {
    const lang = this.getActiveLang();
    mobileBridge.setScene(
      'RegattaScene',
      {
        onMoveLeft: (held: boolean) => {
          this.mobileUpHeld = held;
          if (held) {
            this.demoFrozen = false;
            this.tapTargetY = null;
          }
        },
        onMoveRight: (held: boolean) => {
          this.mobileDownHeld = held;
          if (held) {
            this.demoFrozen = false;
            this.tapTargetY = null;
          }
        },
        onHopDir: (dir) => {
          if (this.boatDockOpen || this.resultsOpen || this.run.finished) return;
          if (dir === 'up') {
            this.demoFrozen = false;
            this.tapTargetY = Phaser.Math.Clamp(this.run.y - 26, BROOK_MIN_Y, BROOK_MAX_Y);
          } else if (dir === 'down') {
            this.demoFrozen = false;
            this.tapTargetY = Phaser.Math.Clamp(this.run.y + 26, BROOK_MIN_Y, BROOK_MAX_Y);
          }
        },
        onAction: () => {
          if (this.resultsOpen) {
            this.startNewRace(true);
          } else if (this.boatDockOpen) {
            this.closeBoatDock();
          } else {
            this.openBoatDock();
          }
        },
        onOpenModal: () => {
          if (this.boatDockOpen) this.closeBoatDock();
          else this.openBoatDock();
        },
        onCloseOverlay: () => {
          if (this.boatDockOpen) this.closeBoatDock();
          else if (this.resultsOpen) this.startNewRace(true);
        },
        onToggleLang: () => {
          const next: Lang = store.state.settings.lang === 'en' ? 'vi' : 'en';
          store.updateSettings({ lang: next });
          this.rebuildHudLanguage();
          this.pushMobileSnapshot();
        },
        onGoScene: (sceneKey: string, payload?: object) => {
          if (this.exiting) return;
          this.exiting = true;
          transitionToScene(this, sceneKey, payload, 'bayer', 250);
        },
      },
      {
        lang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        totalCats: CAT_BREEDS.length,
        zoneLabel: t(lang, 'regattaTitle'),
        seasonLabel: this.buildMobileTicker(),
        actionLabel: t(lang, 'regattaBoats'),
        focusNormX: 0.36,
        forceFit: false,
        modalOpen: false,
        modalKind: null,
      },
    );
  }

  private buildMobileTicker(): string {
    const lang = this.getActiveLang();
    return `${formatPlace(this.run.place, lang)} • ${this.run.elapsedSec.toFixed(1)}s • ★${this.run.score}`;
  }

  private pushMobileSnapshot(): void {
    const lang = this.getActiveLang();
    const anyModal = this.boatDockOpen || this.resultsOpen;
    mobileBridge.updateHud({
      lang,
      coins: store.state.coins,
      fishCount: totalBagFishCount(store.state),
      ownedCats: store.state.ownedCats.length,
      totalCats: CAT_BREEDS.length,
      zoneLabel: t(lang, 'regattaTitle'),
      seasonLabel: this.buildMobileTicker(),
      actionLabel: this.resultsOpen ? t(lang, 'regattaRace') : t(lang, 'regattaBoats'),
      focusNormX: 0.36,
      modalOpen: anyModal,
      modalKind: this.boatDockOpen ? 'decor' : null,
      forceFit: anyModal,
    });
  }

  // ---------------------------------------------------------------------------
  // Debug / Visual Verification Hooks (`window.__kittyDebug`)
  // ---------------------------------------------------------------------------

  private exposeDebugHooks(): void {
    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, data?: object) => {
        this.scene.start(sceneKey, data);
      },
      openBoats: () => {
        this.openBoatDock();
      },
      closeOverlays: () => {
        this.closeBoatDock();
        this.closeResultsModal();
      },
      demoMidRace: () => {
        // Pure in-memory crisp showcase framing (does NOT mutate persisted save!)
        this.closeBoatDock(true);
        this.closeResultsModal(true);

        this.demoFrozen = true;
        this.run.finished = false;
        this.run.x = 680;
        this.run.y = 132;
        this.run.vy = -14;
        this.run.speed = this.run.baseSpeed * 1.48;
        this.run.boostTimer = 1.15;
        this.run.spinTimer = 0;
        this.run.elapsedSec = 6.2;
        this.run.petalsCollected = 5;
        this.run.boostsHit = 2;
        this.run.hazardsHit = 0;
        this.run.score = 170;
        this.run.place = 2;

        // Place friendly rivals cleanly alongside player with zero overlap
        const duck = this.run.rivals.find((r) => r.id === 'duck');
        if (duck) {
          duck.x = 758; // screen x = 186 (slightly ahead, upper lane)
          duck.y = 96;
        }
        const frog = this.run.rivals.find((r) => r.id === 'frog');
        if (frog) {
          frog.x = 660; // screen x = 88 (close beside/behind, lower lane)
          frog.y = 182;
        }

        // Replace entities in visible frame [560..1080] with curated balanced race showcase
        this.run.entities = this.run.entities.filter((e) => e.x < 540 || e.x > 1100);
        const demoProps: RegattaEntity[] = [
          { id: 901, kind: 'boost', x: 804, y: 134, radius: 15, frame: REGATTA_PROP_FRAME.boost, collected: false, hitCooldown: 0 },
          { id: 902, kind: 'petal', x: 852, y: 134, radius: 13, frame: REGATTA_PROP_FRAME.petal, collected: false, hitCooldown: 0 },
          { id: 903, kind: 'swirl', x: 896, y: 178, radius: 13, frame: REGATTA_PROP_FRAME.swirl, collected: false, hitCooldown: 0 },
          { id: 904, kind: 'lily', x: 928, y: 95, radius: 12, frame: REGATTA_PROP_FRAME.lily, collected: false, hitCooldown: 0 },
          { id: 905, kind: 'petal', x: 966, y: 150, radius: 13, frame: REGATTA_PROP_FRAME.petal, collected: false, hitCooldown: 0 },
          { id: 906, kind: 'rock', x: 996, y: 112, radius: 12, frame: REGATTA_PROP_FRAME.rock, collected: false, hitCooldown: 0 },
          { id: 907, kind: 'boost', x: 1020, y: 180, radius: 15, frame: REGATTA_PROP_FRAME.boost, collected: false, hitCooldown: 0 },
        ];
        this.run.entities.push(...demoProps);
        this.rebuildEntitySprites();

        // Seed crisp white V-wake droplets, expanding ripples & cyan boost streaks
        this.wakeDrops = [
          { wx: 666, y: 132, vx: -28, vy: -14, age: 0.08, life: 0.55, size: 3, color: 0xcbfcff },
          { wx: 666, y: 141, vx: -28, vy: 14, age: 0.08, life: 0.55, size: 3, color: 0xcbfcff },
          { wx: 652, y: 126, vx: -26, vy: -15, age: 0.22, life: 0.55, size: 2, color: 0xf2fbff },
          { wx: 652, y: 147, vx: -26, vy: 15, age: 0.22, life: 0.55, size: 2, color: 0xf2fbff },
          { wx: 636, y: 121, vx: -22, vy: -12, age: 0.34, life: 0.55, size: 2, color: 0xf2fbff },
          { wx: 636, y: 152, vx: -22, vy: 12, age: 0.34, life: 0.55, size: 2, color: 0xf2fbff },
          { wx: 744, y: 97, vx: -12, vy: -8, age: 0.12, life: 0.45, size: 2, color: 0xe6f8fc },
          { wx: 744, y: 105, vx: -12, vy: 8, age: 0.12, life: 0.45, size: 2, color: 0xe6f8fc },
          { wx: 646, y: 183, vx: -12, vy: -8, age: 0.12, life: 0.45, size: 2, color: 0xe6f8fc },
          { wx: 646, y: 191, vx: -12, vy: 8, age: 0.12, life: 0.45, size: 2, color: 0xe6f8fc },
        ];
        this.ripples = [
          { wx: 664, y: 136, age: 0.12, life: 0.48, startR: 6, maxR: 22, color: 0x7efaff, alpha: 0.7 },
          { wx: 852, y: 134, age: 0.18, life: 0.65, startR: 4, maxR: 16, color: 0xffe45e, alpha: 0.55 },
        ];
        this.speedStreaks = [
          { x: 26, y: 118, len: 28, speed: 360, alpha: 0.72, color: 0x7efaff },
          { x: 44, y: 146, len: 24, speed: 390, alpha: 0.68, color: 0xeaffff },
          { x: 128, y: 124, len: 20, speed: 340, alpha: 0.55, color: 0x7efaff },
          { x: 296, y: 84, len: 22, speed: 370, alpha: 0.5, color: 0xeaffff },
          { x: 356, y: 164, len: 26, speed: 380, alpha: 0.58, color: 0x7efaff },
          { x: 410, y: 136, len: 18, speed: 350, alpha: 0.5, color: 0xeaffff },
        ];

        this.hintDismissed = true;
        if (this.hintContainer?.active) this.hintContainer.setVisible(false);

        this.redrawScrollingScene();
        this.refreshHud();
        this.pushMobileSnapshot();
      },
      finishDemo: () => {
        // Pure in-memory crisp Finish Results showcase (does NOT mutate persisted save!)
        this.closeBoatDock(true);
        this.demoFrozen = true;
        this.run.x = COURSE_LENGTH;
        this.run.y = 138;
        this.run.vy = 0;
        this.run.boostTimer = 0;
        this.run.spinTimer = 0;
        this.run.elapsedSec = 19.84;
        this.run.petalsCollected = Math.min(this.run.totalPetals, 11);
        this.run.boostsHit = 5;
        this.run.hazardsHit = 0;
        this.run.score = 465;
        this.run.place = 1;
        this.run.rank = 'S';
        this.run.rewardCoins = 95;
        this.run.finished = true;

        const duck = this.run.rivals.find((r) => r.id === 'duck');
        if (duck) {
          duck.x = COURSE_LENGTH - 52;
          duck.y = 98;
        }
        const frog = this.run.rivals.find((r) => r.id === 'frog');
        if (frog) {
          frog.x = COURSE_LENGTH - 34;
          frog.y = 180;
        }

        this.hintDismissed = true;
        if (this.hintContainer?.active) this.hintContainer.setVisible(false);
        this.redrawScrollingScene();
        this.refreshHud();
        this.openResultsModal(true, true);
        this.pushMobileSnapshot();
      },
      state: () => ({
        boatId: this.run.boatId,
        x: Math.round(this.run.x * 10) / 10,
        y: Math.round(this.run.y * 10) / 10,
        speed: Math.round(this.run.speed * 10) / 10,
        elapsedSec: this.run.elapsedSec,
        score: this.run.score,
        petalsCollected: this.run.petalsCollected,
        totalPetals: this.run.totalPetals,
        place: this.run.place,
        rank: this.run.rank,
        rewardCoins: this.run.rewardCoins,
        boostTimer: Math.round(this.run.boostTimer * 100) / 100,
        spinTimer: Math.round(this.run.spinTimer * 100) / 100,
        finished: this.run.finished,
        boatDockOpen: this.boatDockOpen,
        resultsOpen: this.resultsOpen,
        portrait: mobileBridge.isPortraitActive(),
        coins: store.state.coins,
        ownedBoats: [...store.state.regatta.ownedBoats],
        pondBoat: store.state.regatta.pondBoat,
        racesCompleted: store.state.regatta.racesCompleted,
        bestTimeSec: store.state.regatta.bestTimeSec,
        bestScore: store.state.regatta.bestScore,
      }),
    };
  }

  // ---------------------------------------------------------------------------
  // Clean Shutdown & Resource Teardown
  // ---------------------------------------------------------------------------

  private cleanup(): void {
    if (this.cleanedUp) return;
    this.cleanedUp = true;

    this.unsubStore?.();
    this.unsubStore = null;
    this.unsubPortrait?.();
    this.unsubPortrait = null;

    const kb = this.input?.keyboard;
    if (kb) {
      kb.off('keydown-ESC', this.onKeyEsc, this);
      kb.off('keydown-B', this.onKeyBoats, this);
      kb.off('keydown-SPACE', this.onKeyConfirm, this);
      kb.off('keydown-ENTER', this.onKeyConfirm, this);
      kb.off('keydown-R', this.onKeyRestart, this);
    }
    if (this.input) {
      this.input.off('pointerdown', this.onPointerDown, this);
      this.input.off('pointermove', this.onPointerMove, this);
      this.input.off('pointerup', this.onPointerUp, this);
      this.input.off('pointerupoutside', this.onPointerUp, this);
    }

    this.mobileUpHeld = false;
    this.mobileDownHeld = false;
    this.dragActive = false;
    this.dragPointerId = null;
    this.dragTargetY = null;
    this.tapTargetY = null;
    this.boatDockOpen = false;
    this.boatDockRoot = null;
    this.dockBody = null;
    this.dockCoinTxt = null;
    this.dockPreviewSprites = [];
    this.resultsOpen = false;
    this.resultsRoot = null;
    this.entityVisuals.clear();
    this.rivalVisuals = [];
    this.topBankProps = [];
    this.botBankProps = [];
    this.milestoneTags = [];
    this.pebbles = [];
    this.glints = [];
    this.kois = [];
    this.petals = [];
    this.wakeDrops = [];
    this.ripples = [];
    this.speedStreaks = [];
    this.finishBuoyTop = null;
    this.finishBuoyBot = null;
    this.cursors = null;
    this.keyW = null;
    this.keyS = null;
  }
}
