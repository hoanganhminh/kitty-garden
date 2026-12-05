import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { t, type Lang } from '../data/i18n.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { attachAtmospherePostFX, updateAtmosphereUniforms, type AtmosphereMood } from '../fx/PixelShaders.ts';
import { playSceneEnterTransition, transitionToScene, type TransitionStyle } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import {
  computeLilyRank,
  computeLilyRewards,
  createLilyHopState,
  LILY_LANES,
  LILY_MAX_TIME,
  LILY_PLAY_LEFT,
  LILY_PLAY_RIGHT,
  LILY_START_LIVES,
  stepLilyHop,
  tryHop,
  type HopDir,
  type LilyHopState,
  type LilyPad,
  type LilyRank,
} from '../systems/lilyHopSim.ts';
import { totalBagFishCount } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { store } from '../systems/store.ts';
import { detectCoarsePointer, shouldShowTouchControls, type TouchMode } from '../systems/touchInput.ts';
import {
  bindAchievementToast,
  createCatRig,
  cssColorToHex,
  drawWoodPanel,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
  sanitizePixelText,
  type CatAvatarRig,
} from '../ui/PixelUi.ts';

interface WaterRipple {
  x: number;
  y: number;
  age: number;
  life: number;
  startRx: number;
  maxRx: number;
  color: number;
  alpha: number;
}

interface KoiShadow {
  x: number;
  y: number;
  speed: number;
  len: number;
  phase: number;
  color: number;
  spotColor: number;
  alpha: number;
}

interface WaterGlint {
  x: number;
  y: number;
  w: number;
  phase: number;
  speed: number;
  bright: boolean;
}

interface PollenMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  color: number;
}

interface HopAnim {
  active: boolean;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  elapsed: number;
  duration: number;
  height: number;
  isCrossing: boolean;
  isKoi: boolean;
}

const GAME_W = 480;
const GAME_H = 270;
const NORTH_BANK_TOP = 26;
const NORTH_BANK_BASE_Y = 60;
const SOUTH_BANK_BASE_Y = 219;
const WATER_TOP = 60;
const WATER_BOTTOM = 222;
const SWIPE_THRESHOLD_PX = 18;
const WOBBLE_MAX_SEC = 1.15;

// Lane center Y positions: row 0 = south safe bank, rows 1..5 = 5 drifting pond lanes, row 6 = north golden finish bank
const ROW_Y: readonly number[] = [237, 199, 171, 143, 115, 87, 50];

const TIME_BAR_X = 227;
const TIME_BAR_Y = 10;
const TIME_BAR_W = 78;
const TIME_BAR_H = 8;

const RANK_STYLE: Record<LilyRank, { hex: string; num: number }> = {
  S: { hex: '#ffe45e', num: 0xffe45e },
  A: { hex: '#7efaff', num: 0x7efaff },
  B: { hex: '#a8eb72', num: 0xa8eb72 },
  C: { hex: '#eadcc5', num: 0xd8c3a5 },
};

const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

function rowToY(row: number): number {
  return ROW_Y[Math.max(0, Math.min(LILY_LANES - 1, row))] ?? ROW_Y[0];
}

function northShoreY(x: number): number {
  return NORTH_BANK_BASE_Y + Math.round(Math.sin(x * 0.045 + 0.4) * 2 + Math.cos(x * 0.11 + 1.1) * 1.2);
}

function southShoreY(x: number): number {
  return SOUTH_BANK_BASE_Y + Math.round(Math.sin(x * 0.052 + 0.7) * 1.7 + Math.cos(x * 0.13) * 1.1);
}

function padBobOffset(timeSec: number, padId: number): number {
  return Math.sin(timeSec * 2.5 + padId * 1.37) * 0.85;
}

/**
 * Mini-Game #4: Lily Pad Hop — cozy recessed woodland koi-pond crossing arcade game.
 */
export class LilyHopScene extends Phaser.Scene {
  private sim!: LilyHopState;
  private prevBest = 0;
  private resultsShown = false;
  private resultRecorded = false;

  private catRig!: CatAvatarRig;
  private catAnimTimer = 0;
  private invulnTimer = 0;
  private crossReturnTimer = 0;
  private hopAnim: HopAnim = {
    active: false,
    fromX: 240,
    fromY: ROW_Y[0],
    toX: 240,
    toY: ROW_Y[0],
    elapsed: 0,
    duration: 0.14,
    height: 16,
    isCrossing: false,
    isKoi: false,
  };

  private waterFxGfx!: Phaser.GameObjects.Graphics;
  private rippleGfx!: Phaser.GameObjects.Graphics;
  private garlandGlowGfx!: Phaser.GameObjects.Graphics;
  private padAuraGfx!: Phaser.GameObjects.Graphics;
  private padsGfx!: Phaser.GameObjects.Graphics;
  private bugGlowGfx!: Phaser.GameObjects.Graphics;
  private ambientGfx!: Phaser.GameObjects.Graphics;
  private timeBarGfx!: Phaser.GameObjects.Graphics;
  private hoverPadGfx!: Phaser.GameObjects.Graphics;

  private lotusSprites = new Map<number, Phaser.GameObjects.Image>();
  private bugSprites = new Map<number, Phaser.GameObjects.Image>();
  private swayReeds: { img: Phaser.GameObjects.Image; baseX: number; phase: number; amp: number }[] = [];
  private frogSprite: Phaser.GameObjects.Image | null = null;
  private butterflySprite: Phaser.GameObjects.Image | null = null;

  private ripples: WaterRipple[] = [];
  private koiShadows: KoiShadow[] = [];
  private glints: WaterGlint[] = [];
  private pollen: PollenMote[] = [];
  private ambientRippleTimer = 0.6;
  private wobbleRippleTimer = 0;

  private scoreTxt!: Phaser.GameObjects.BitmapText;
  private comboTxt!: Phaser.GameObjects.BitmapText;
  private timeTxt!: Phaser.GameObjects.BitmapText;
  private bestTxt!: Phaser.GameObjects.BitmapText;
  private goalTxt!: Phaser.GameObjects.BitmapText;
  private heartIcons: Phaser.GameObjects.Image[] = [];

  private touchPadContainer: Phaser.GameObjects.Container | null = null;
  private isTouchDevice = false;
  private lastInputWasKeyboard = false;
  private pointerDownId: number | null = null;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private swipeConsumed = false;
  private hoverX = -1;
  private hoverY = -1;
  private onTouchModeEvt?: (evt: Event) => void;

  constructor() {
    super('LilyHopScene');
  }

  create(data?: { __transStyle?: TransitionStyle }): void {
    const lang = store.state.settings.lang;
    platform.setPresence('Hopping Across the Koi Pond');
    playSceneEnterTransition(this, data?.__transStyle ?? 'iris', 260);
    sound.setRainAmbience(false);
    sound.playBgm('garden');

    this.input.once('pointerdown', () => {
      sound.unlock();
      sound.playBgm('garden');
    });

    this.prevBest = store.state.stats.bestLilyHopScore ?? 0;
    this.sim = createLilyHopState();
    this.resultsShown = false;
    this.resultRecorded = false;
    this.catAnimTimer = 0;
    this.invulnTimer = 0;
    this.crossReturnTimer = 0;
    this.hopAnim.active = false;
    this.ripples = [];
    this.swayReeds = [];
    this.heartIcons = [];
    this.lotusSprites.clear();
    this.bugSprites.clear();
    this.frogSprite = null;
    this.butterflySprite = null;
    this.touchPadContainer = null;
    this.isTouchDevice = detectCoarsePointer();
    this.lastInputWasKeyboard = false;
    this.pointerDownId = null;
    this.swipeConsumed = false;
    this.hoverX = -1;
    this.hoverY = -1;
    this.ambientRippleTimer = 0.5;
    this.wobbleRippleTimer = 0;

    this.buildPondBackdrop(lang);
    this.buildPlayerCat();
    this.buildHud(lang);
    this.buildTouchArrowPad();
    this.setupInput();
    this.seedAmbientLife();

    // Subtle WebGL atmospheric grading & vignette (gracefully no-ops in Canvas / SwiftShader)
    if (store.state.settings.shadersEnabled) {
      const fx = attachAtmospherePostFX(this);
      const rawMood = store.state.settings.skyMood;
      const mood: AtmosphereMood = rawMood === 'auto' ? 'sunset' : rawMood;
      updateAtmosphereUniforms(fx, mood, 0);
    }

    bindAchievementToast(
      this,
      (fn) => store.onAchievement(fn),
      () => store.state.settings.lang,
    );

    this.onTouchModeEvt = (evt: Event) => {
      const ce = evt as CustomEvent<TouchMode>;
      if (ce.detail === 'on') this.lastInputWasKeyboard = false;
      this.syncTouchControlsVisibility();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('kitty:touch-mode', this.onTouchModeEvt);
    }

    const unsubPortrait = mobileBridge.onPortraitChange(() => this.syncTouchControlsVisibility());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubPortrait();
      if (typeof window !== 'undefined' && this.onTouchModeEvt) {
        window.removeEventListener('kitty:touch-mode', this.onTouchModeEvt);
      }
      this.clearSpritePools();
    });

    const lilyLang = store.state.settings.lang;
    mobileBridge.setScene(
      'LilyHopScene',
      {
        onHopDir: (dir) => {
          sound.unlock();
          this.performHop(dir);
        },
        onAction: () => {
          sound.unlock();
          this.performHop('up');
        },
        onGoScene: (sceneKey, payload) => transitionToScene(this, sceneKey, payload ?? {}, 'iris'),
        onToggleLang: () => {
          store.updateSettings({ lang: store.state.settings.lang === 'en' ? 'vi' : 'en' });
          this.scene.restart();
        },
      },
      {
        lang: lilyLang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        zoneLabel: lilyLang === 'vi' ? 'NHẢY LÁ SEN' : 'LILY HOP',
        actionLabel: lilyLang === 'vi' ? 'NHẢY ▲' : 'HOP ▲',
        forceFit: false,
        focusNormX: 0.5,
      },
    );

    // Expose deterministic debug hooks (merged cleanly without clobbering existing helpers)
    const win = window as unknown as { __kittyDebug?: Record<string, unknown> };
    win.__kittyDebug = {
      ...(win.__kittyDebug ?? {}),
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      lilyHop: (dir: HopDir) => this.performHop(dir),
      finishLilyHop: () => this.finishLilyHopDemo(),
      setTouchMode: (mode: TouchMode) => {
        store.state.settings.touchControls = mode;
        if (mode === 'on') this.lastInputWasKeyboard = false;
        this.syncTouchControlsVisibility();
      },
    };

    // Draw initial crisp frame immediately so first paint sparkles cleanly
    this.syncTouchControlsVisibility();
    this.renderFrame(0);
    this.refreshHud();
  }

  private createNineSliceOrWood(
    x: number,
    y: number,
    w: number,
    h: number,
    frame: 0 | 1 | 2,
    depth?: number,
  ): Phaser.GameObjects.GameObject {
    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      return makeNineSlicePanel(this, x, y, w, h, frame, depth);
    }
    const g = this.add.graphics();
    if (depth !== undefined) g.setDepth(depth);
    const fill = frame === 2 ? 0x261a2e : frame === 1 ? 0xd8c7a4 : 0x2c1d24;
    const border = frame === 2 ? 0xe0b24c : 0x8f5d38;
    drawWoodPanel(g, x, y, w, h, fill, border, 0.96);
    return g;
  }

  private clearSpritePools(): void {
    this.lotusSprites.forEach((img) => img.destroy());
    this.lotusSprites.clear();
    this.bugSprites.forEach((img) => img.destroy());
    this.bugSprites.clear();
  }

  private buildPondBackdrop(lang: Lang): void {
    // 1. Stepped multi-band reflective emerald-to-deep-teal pond basin with 4x4 Bayer seams
    const base = this.add.graphics().setDepth(0);
    const bands: readonly { y: number; h: number; color: number; next?: number }[] = [
      { y: WATER_TOP, h: 18, color: 0x1a3a49, next: 0x224e5f },
      { y: 78, h: 24, color: 0x224e5f, next: 0x2b6575 },
      { y: 102, h: 28, color: 0x2b6575, next: 0x377a89 },
      { y: 130, h: 36, color: 0x377a89, next: 0x458e9b },
      { y: 166, h: 34, color: 0x458e9b, next: 0x57a2ac },
      { y: 200, h: 24, color: 0x57a2ac },
    ];
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      base.fillStyle(b.color, 1);
      base.fillRect(0, b.y, GAME_W, b.h);
      if (b.next !== undefined) {
        // 4px ordered Bayer-dithered pixel seam between stepped depth zones
        base.fillStyle(b.next, 1);
        const seamY = b.y + b.h - 4;
        for (let dy = 0; dy < 4; dy++) {
          const threshold = (dy + 1) * 3.6;
          for (let x = 0; x < GAME_W; x += 2) {
            const bx = (x >> 1) & 3;
            const by = dy & 3;
            if (BAYER_4X4[by * 4 + bx] < threshold) {
              base.fillRect(x, seamY + dy, 2, 1);
            }
          }
        }
      }
    }

    // Soft sunlit mid-pond emerald-aqua pool highlights
    base.fillStyle(0x63b2b8, 0.24);
    this.fillPixelEllipse(base, 240, 174, 156, 36);
    base.fillStyle(0x74c2c4, 0.16);
    this.fillPixelEllipse(base, 246, 186, 98, 22);

    // Dynamic animated water & ripple layers
    this.waterFxGfx = this.add.graphics().setDepth(2);
    this.rippleGfx = this.add.graphics().setDepth(5);

    // 2. Tiled `meadow_tiles_hd` mossy north (y=26..62) & south (y=218..270) grassy banks
    const hasMeadow = this.textures.exists('meadow_tiles_hd');
    if (hasMeadow) {
      // North bank tiles
      for (let tx = 0; tx < GAME_W; tx += 32) {
        const fTop = ((tx / 32) * 3 + 1) % 4;
        const fBot = ((tx / 32) * 5 + 2) % 4;
        this.add.image(tx, NORTH_BANK_TOP, 'meadow_tiles_hd', fTop).setOrigin(0, 0).setDepth(8);
        this.add.image(tx, 30, 'meadow_tiles_hd', fBot).setOrigin(0, 0).setDepth(8);
      }
      // South bank tiles
      for (let tx = 0; tx < GAME_W; tx += 32) {
        const fTop = ((tx / 32) * 7) % 4;
        const fBot = ((tx / 32) * 3 + 2) % 4;
        this.add.image(tx, 218, 'meadow_tiles_hd', fTop).setOrigin(0, 0).setDepth(8);
        this.add.image(tx, 238, 'meadow_tiles_hd', fBot).setOrigin(0, 0).setDepth(8);
      }
    } else {
      const bankFallback = this.add.graphics().setDepth(8);
      bankFallback.fillStyle(0x567231, 1);
      bankFallback.fillRect(0, NORTH_BANK_TOP, GAME_W, 36);
      bankFallback.fillRect(0, 218, GAME_W, GAME_H - 218);
    }

    // 3. Organic pixel-sculpted earthen shore rims (inspired by ref_04_woodland_pond_water.jpg)
    const rim = this.add.graphics().setDepth(10);

    // Warm sunlit moss band + subtle upper shade on north bank
    rim.fillStyle(0x284026, 0.36);
    rim.fillRect(0, NORTH_BANK_TOP, GAME_W, 7);
    rim.fillStyle(0x7e9639, 0.25);
    rim.fillRect(46, 46, GAME_W - 92, 10);

    // North bank irregular overhanging olive lip + dark #1c1420 outline + recessed earthen cliff wall
    for (let x = 0; x < GAME_W; x += 2) {
      const sy = northShoreY(x);
      const cliffH = 6 + ((x * 7) % 3 === 0 ? 1 : 0);

      // Fill any small dip between tile bottom and contour with moss grass
      rim.fillStyle(0x5c7530, 1);
      rim.fillRect(x, Math.min(56, sy - 4), 2, Math.max(4, sy - 54));
      // Sunlit overhanging grass tuft edge
      rim.fillStyle((x & 4) === 0 ? 0x89a13c : 0x6f8932, 1);
      rim.fillRect(x, sy - 2, 2, 2);
      // Crisp dark ink top edge of earthen cliff
      rim.fillStyle(0x1c1420, 1);
      rim.fillRect(x, sy, 2, 1);
      // Recessed vertical earthen clay/root wall
      rim.fillStyle(0x5b3f2e, 1);
      rim.fillRect(x, sy + 1, 2, 2);
      rim.fillStyle(0x412b22, 1);
      rim.fillRect(x, sy + 3, 2, cliffH - 3);
      // Occasional dark exposed tree-root vertical crevices
      if ((x + 6) % 14 === 0 || (x + 2) % 22 === 0) {
        rim.fillStyle(0x26181c, 1);
        rim.fillRect(x, sy + 1, 1, cliffH - 1);
      } else if (x % 18 === 0) {
        rim.fillStyle(0x73513a, 1);
        rim.fillRect(x, sy + 1, 1, 2);
      }
      // Crisp waterline dark ink border
      rim.fillStyle(0x1c1420, 1);
      rim.fillRect(x, sy + cliffH, 2, 1);
      // Soft dark reflected shadow shelf right below north bank
      rim.fillStyle(0x112834, 0.55);
      rim.fillRect(x, sy + cliffH + 1, 2, 3 + ((x >> 2) & 1));
    }

    // Soft south sunlit shallow edge foam + crisp #1c1420 south moss lip
    for (let x = 0; x < GAME_W; x += 2) {
      const sy = southShoreY(x);
      rim.fillStyle(0x88d4d4, 0.42);
      rim.fillRect(x, sy - 2, 2, 1);
      rim.fillStyle(0x6bbbc0, 0.35);
      rim.fillRect(x, sy - 1, 2, 1);
      rim.fillStyle(0x1c1420, 1);
      rim.fillRect(x, sy, 2, 1);
      rim.fillStyle((x & 4) === 0 ? 0x90a83f : 0x768f34, 1);
      rim.fillRect(x, sy + 1, 2, 2);
      rim.fillStyle(0x5c7631, 1);
      rim.fillRect(x, sy + 3, 2, Math.max(1, 224 - (sy + 3)));
    }

    // Left & right recessed mossy pond basin margins (strictly outside LILY_PLAY_LEFT..RIGHT!)
    for (let y = NORTH_BANK_BASE_Y; y <= SOUTH_BANK_BASE_Y + 2; y += 2) {
      const tNorm = (y - NORTH_BANK_BASE_Y) / (SOUTH_BANK_BASE_Y - NORTH_BANK_BASE_Y);
      const curve = Math.sin(tNorm * Math.PI);
      const leftEdge = Math.round(13 - curve * 7 + Math.sin(y * 0.14) * 1.4);
      const rightEdge = Math.round(GAME_W - 13 + curve * 7 - Math.cos(y * 0.13) * 1.4);

      rim.fillStyle(0x3a5429, 1);
      rim.fillRect(0, y, Math.max(1, leftEdge - 3), 2);
      rim.fillStyle(0x55702f, 1);
      rim.fillRect(Math.max(0, leftEdge - 4), y, 2, 2);
      rim.fillStyle(0x463024, 1);
      rim.fillRect(Math.max(0, leftEdge - 2), y, 2, 2);
      rim.fillStyle(0x1c1420, 1);
      rim.fillRect(leftEdge, y, 1, 2);
      rim.fillStyle(0x142f3c, 0.38);
      rim.fillRect(leftEdge + 1, y, 3, 2);

      rim.fillStyle(0x3a5429, 1);
      rim.fillRect(rightEdge + 3, y, GAME_W - (rightEdge + 3), 2);
      rim.fillStyle(0x55702f, 1);
      rim.fillRect(rightEdge + 2, y, 2, 2);
      rim.fillStyle(0x463024, 1);
      rim.fillRect(rightEdge + 1, y, 2, 2);
      rim.fillStyle(0x1c1420, 1);
      rim.fillRect(rightEdge, y, 1, 2);
      rim.fillStyle(0x142f3c, 0.38);
      rim.fillRect(rightEdge - 3, y, 3, 2);
    }

    // Subtle shaded bottom edge strip so the white outlined hint text reads like crystal
    rim.fillStyle(0x1a2c1d, 0.56);
    rim.fillRect(0, 250, GAME_W, 20);
    rim.fillStyle(0x132016, 0.45);
    rim.fillRect(0, 254, GAME_W, 16);

    // Cozy miniature wooden launch dock right under Mochi's starting spot (x = 240, y = 224)
    this.drawStartDock(rim, 240, 224);

    // Finish ivy runner along north golden-lotus bank
    rim.fillStyle(0x365928, 0.72);
    rim.fillRect(62, 50, GAME_W - 124, 3);
    rim.fillStyle(0x6f9937, 0.85);
    for (let gx = 68; gx <= GAME_W - 68; gx += 12) {
      rim.fillRect(gx, 49, 6, 2);
      rim.fillRect(gx + 3, 52, 4, 1);
    }

    // Two cozy stone garden lanterns framing the north finish garland
    this.drawStoneLantern(rim, 74, 44);
    this.drawStoneLantern(rim, GAME_W - 74, 44);

    // Dynamic soft circular glow halos for north golden-lotus garland & stone lanterns
    this.garlandGlowGfx = this.add.graphics().setDepth(12);

    // 4. North bank golden-lotus finish garland + stepping pebbles
    if (this.textures.exists('pond_rim_details')) {
      for (const sx of [218, 240, 262]) {
        this.add.image(sx, 49, 'pond_rim_details', 4).setDepth(13).setAlpha(0.92);
      }
      const garlandXs = [100, 138, 178, 240, 302, 342, 380];
      for (let i = 0; i < garlandXs.length; i++) {
        const isGold = i % 2 === 0 || i === 3;
        const lotus = this.add
          .image(garlandXs[i], i === 3 ? 54 : 52 + (i % 2) * 2, 'pond_rim_details', 5)
          .setDepth(14);
        if (isGold) {
          lotus.setTint(0xffe57f);
        }
      }
      this.add.image(34, 58, 'pond_rim_details', 2).setDepth(14);
      this.add.image(446, 58, 'pond_rim_details', 1).setDepth(14);
      this.add.image(118, 60, 'pond_rim_details', 2).setDepth(14).setAlpha(0.9);
      this.add.image(362, 60, 'pond_rim_details', 1).setDepth(14).setAlpha(0.9);
      this.add.image(56, 57, 'pond_rim_details', 0).setDepth(14);
      this.add.image(424, 57, 'pond_rim_details', 0).setFlipX(true).setDepth(14);
      this.add.image(158, 224, 'pond_rim_details', 0).setDepth(14);
      this.add.image(324, 224, 'pond_rim_details', 0).setFlipX(true).setDepth(14);
      this.add.image(56, 68, 'pond_rim_details', 3).setDepth(6).setAlpha(0.5);
      this.add.image(424, 68, 'pond_rim_details', 3).setDepth(6).setAlpha(0.5);
    }

    // Crisp subtle goal indicator on north bank (`★ +140 • WAVE 1`)
    const waveLbl = t(lang, 'wave');
    const goalBonus = 120 + this.sim.wave * 20;
    this.goalTxt = makePixelText(this, GAME_W / 2, 36, `★ +${goalBonus} • ${waveLbl} ${this.sim.wave}`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe88a',
      originX: 0.5,
      originY: 0.5,
      depth: 16,
    });

    if (this.textures.exists('rock_moss')) {
      this.add.image(28, 52, 'rock_moss', 0).setDepth(14);
      this.add.image(452, 52, 'rock_moss', 1).setDepth(14);
      this.add.image(42, 228, 'rock_moss', 1).setDepth(14);
      this.add.image(434, 229, 'rock_moss', 0).setDepth(14);
    }

    if (this.textures.exists('flowers')) {
      const flowerSpots: readonly [number, number, number][] = [
        [88, 39, 1], [122, 41, 0], [160, 38, 2], [320, 38, 2], [358, 41, 0], [392, 39, 1],
        [72, 238, 1], [108, 232, 0], [142, 241, 3], [190, 234, 2],
        [292, 234, 2], [340, 240, 3], [376, 232, 0], [408, 239, 1],
      ];
      for (const [fx, fy, frame] of flowerSpots) {
        this.add.image(fx, fy, 'flowers', frame).setDepth(14);
      }
    }

    if (this.textures.exists('grass_tufts')) {
      const tuftSpots: readonly [number, number, number][] = [
        [52, 44, 0], [194, 42, 1], [286, 42, 0], [428, 44, 1],
        [88, 229, 0], [174, 242, 1], [308, 242, 0], [392, 229, 1],
      ];
      for (const [gx, gy, frame] of tuftSpots) {
        this.add.image(gx, gy, 'grass_tufts', frame).setDepth(13).setAlpha(0.92);
      }
    }

    // Swaying pond cattails & reeds tucked snugly along the banks (never blocking playfield lanes)
    if (this.textures.exists('cattail')) {
      const reedSpecs: readonly { x: number; y: number; frame: number; depth: number; flip?: boolean }[] = [
        { x: 14, y: 66, frame: 0, depth: 26 },
        { x: 46, y: 61, frame: 1, depth: 26 },
        { x: 434, y: 61, frame: 0, depth: 26, flip: true },
        { x: 466, y: 66, frame: 1, depth: 26, flip: true },
        { x: 9, y: 128, frame: 0, depth: 44 },
        { x: 471, y: 146, frame: 1, depth: 44, flip: true },
        { x: 18, y: 226, frame: 1, depth: 44 },
        { x: 60, y: 229, frame: 0, depth: 44 },
        { x: 418, y: 229, frame: 1, depth: 44, flip: true },
        { x: 462, y: 226, frame: 0, depth: 44, flip: true },
      ];
      for (let i = 0; i < reedSpecs.length; i++) {
        const r = reedSpecs[i];
        const img = this.add
          .image(r.x, r.y, 'cattail', r.frame)
          .setOrigin(0.5, 0.92)
          .setFlipX(Boolean(r.flip))
          .setDepth(r.depth);
        this.swayReeds.push({ img, baseX: r.x, phase: i * 0.95, amp: 2.2 });
      }
    }

    // Lush framing woodland trees & mossy bushes anchored at outer screen corners
    if (this.textures.exists('trees_sheet')) {
      this.add.image(2, 62, 'trees_sheet', 2).setOrigin(0.5, 0.9).setDepth(45);
      this.add.image(GAME_W - 2, 62, 'trees_sheet', 2).setOrigin(0.5, 0.9).setFlipX(true).setDepth(45);
      this.add.image(-4, 256, 'trees_sheet', 0).setOrigin(0.5, 0.9).setDepth(46);
      this.add.image(GAME_W + 4, 256, 'trees_sheet', 0).setOrigin(0.5, 0.9).setFlipX(true).setDepth(46);
    }
    if (this.textures.exists('bush_moss')) {
      this.add.image(14, 246, 'bush_moss').setOrigin(0.5, 0.85).setDepth(45);
      this.add.image(GAME_W - 14, 246, 'bush_moss').setOrigin(0.5, 0.85).setFlipX(true).setDepth(45);
    }

    // Cute ambient pond frog relaxing on the mossy south-right shore stone + corner butterfly
    if (this.textures.exists('critters_sheet')) {
      this.frogSprite = this.add
        .image(434, 220, 'critters_sheet', 4)
        .setFlipX(true)
        .setDepth(16);
      this.butterflySprite = this.add
        .image(96, 236, 'critters_sheet', 0)
        .setDepth(51);
    }

    // Dynamic gameplay rendering layers
    this.hoverPadGfx = this.add.graphics().setDepth(17);
    this.padAuraGfx = this.add.graphics().setDepth(18);
    this.padsGfx = this.add.graphics().setDepth(20);
    this.bugGlowGfx = this.add.graphics().setDepth(30);
    this.ambientGfx = this.add.graphics().setDepth(50);
  }

  private drawStartDock(g: Phaser.GameObjects.Graphics, cx: number, topY: number): void {
    const w = 44;
    const h = 21;
    const left = Math.round(cx - w * 0.5);
    g.fillStyle(0x162418, 0.45);
    g.fillRect(left + 2, topY + 2, w, h);
    g.fillStyle(0x1c1420, 1);
    g.fillRect(left, topY, w, h);
    for (let row = 0; row < 4; row++) {
      const py = topY + 1 + row * 5;
      g.fillStyle(row % 2 === 0 ? 0x8f5d38 : 0x7d4f2f, 1);
      g.fillRect(left + 1, py, w - 2, 4);
      g.fillStyle(0xb57c49, 0.8);
      g.fillRect(left + 2, py, w - 4, 1);
      g.fillStyle(0x2c1b18, 1);
      if (row < 3) g.fillRect(left + 1, py + 4, w - 2, 1);
    }
    for (const px of [left + 2, left + w - 5]) {
      for (const py of [topY + 1, topY + h - 4]) {
        g.fillStyle(0x1c1420, 1);
        g.fillRect(px, py, 3, 3);
        g.fillStyle(0xc99659, 1);
        g.fillRect(px + 1, py + 1, 1, 1);
      }
    }
    g.fillStyle(0xffe6a3, 0.72);
    g.fillRect(cx - 1, topY - 4, 2, 1);
    g.fillRect(cx - 2, topY - 3, 4, 1);
  }

  private drawStoneLantern(g: Phaser.GameObjects.Graphics, cx: number, baseY: number): void {
    g.fillStyle(0x18261a, 0.5);
    g.fillRect(cx - 5, baseY + 1, 10, 3);
    g.fillStyle(0x1c1420, 1);
    g.fillRect(cx - 4, baseY - 2, 8, 4);
    g.fillRect(cx - 2, baseY - 6, 4, 5);
    g.fillRect(cx - 4, baseY - 12, 8, 6);
    g.fillRect(cx - 6, baseY - 15, 12, 3);
    g.fillRect(cx - 3, baseY - 17, 6, 2);
    g.fillStyle(0x7c8b89, 1);
    g.fillRect(cx - 3, baseY - 1, 6, 2);
    g.fillRect(cx - 1, baseY - 5, 2, 4);
    g.fillRect(cx - 5, baseY - 14, 10, 1);
    g.fillStyle(0x6b8c3b, 1);
    g.fillRect(cx - 2, baseY - 16, 4, 1);
    g.fillStyle(0xffcb5c, 1);
    g.fillRect(cx - 2, baseY - 11, 4, 4);
    g.fillStyle(0xfff7cc, 1);
    g.fillRect(cx - 1, baseY - 10, 2, 2);
  }

  private seedAmbientLife(): void {
    this.koiShadows = [
      { x: 90, y: 98, speed: 11, len: 18, phase: 0.4, color: 0xc96a38, spotColor: 0xffe4b8, alpha: 0.28 },
      { x: 350, y: 128, speed: -9.5, len: 16, phase: 1.9, color: 0xe6d6ad, spotColor: 0xc95232, alpha: 0.24 },
      { x: 180, y: 158, speed: 12.5, len: 20, phase: 3.1, color: 0x16313e, spotColor: 0x2a5a68, alpha: 0.34 },
      { x: 400, y: 186, speed: -10.5, len: 15, phase: 4.5, color: 0xd9863b, spotColor: 0xfff0c8, alpha: 0.26 },
      { x: 120, y: 206, speed: 8.5, len: 14, phase: 2.3, color: 0x183847, spotColor: 0x4b8794, alpha: 0.26 },
    ];

    this.glints = Array.from({ length: 28 }, (_, i) => ({
      x: 24 + ((i * 67 + 19) % (GAME_W - 48)),
      y: 74 + ((i * 23 + 7) % 138),
      w: i % 4 === 0 ? 5 : i % 2 === 0 ? 3 : 2,
      phase: i * 1.13,
      speed: 1.4 + (i % 4) * 0.55,
      bright: i % 5 === 0,
    }));

    this.pollen = Array.from({ length: 12 }, (_, i) => ({
      x: 24 + ((i * 41) % (GAME_W - 48)),
      y: 36 + ((i * 29) % 200),
      vx: 3.5 + (i % 3) * 1.6,
      vy: 1.2 + (i % 2) * 0.9,
      phase: i * 0.85,
      color: i % 3 === 0 ? 0xffe98a : i % 3 === 1 ? 0xdff7be : 0xffd1e0,
    }));

    this.ripples.push({
      x: 154,
      y: 154,
      age: 0.18,
      life: 1.1,
      startRx: 6,
      maxRx: 20,
      color: 0xaef0ed,
      alpha: 0.45,
    });
  }

  private buildPlayerCat(): void {
    const selectedId = store.state.selectedCatId;
    const catState =
      store.state.cats[selectedId] ??
      store.state.cats.mochi ??
      Object.values(store.state.cats)[0];
    this.catRig = createCatRig(this, this.sim.playerX, rowToY(this.sim.playerRow), catState, 1);
    this.catRig.container.setDepth(34);
    this.catRig.setFrame(0);
  }

  private buildHud(lang: Lang): void {
    const bar = this.createNineSliceOrWood(4, 2, GAME_W - 8, 24, 0, 90);
    if ('setScrollFactor' in bar && typeof bar.setScrollFactor === 'function') {
      (bar as Phaser.GameObjects.NineSlice).setScrollFactor(0);
    }

    makeWoodButton(this, {
      x: 41,
      y: 14,
      w: 64,
      h: 16,
      label: `◀ ${t(lang, 'garden')}`,
      fontSize: 6,
      fillHex: 0x3b6944,
      hoverHex: 0x4c8256,
      depth: 96,
      onClick: () => transitionToScene(this, 'GardenScene', {}, 'iris'),
    });

    if (this.textures.exists('icons')) {
      this.add.image(81, 14, 'icons', 6).setScale(0.68).setDepth(95).setScrollFactor(0);
    }

    this.scoreTxt = makePixelText(this, 89, 14, `${t(lang, 'score')} 0`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      originX: 0,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    this.comboTxt = makePixelText(this, 185, 14, `${t(lang, 'combo')} x0`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#b7abc2',
      originX: 0.5,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    this.timeBarGfx = this.add.graphics().setDepth(94).setScrollFactor(0);
    this.timeTxt = makePixelText(this, TIME_BAR_X + TIME_BAR_W + 4, 14, `${LILY_MAX_TIME}s`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffd54a',
      originX: 0,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    // Three crisp outlined ♥ hearts (`particles` frame 0 is native 8x8 dark-outlined heart!)
    for (let i = 0; i < LILY_START_LIVES; i++) {
      const hx = 351 + i * 11;
      if (this.textures.exists('particles')) {
        const heart = this.add
          .image(hx, 14, 'particles', 0)
          .setDepth(95)
          .setScrollFactor(0);
        this.heartIcons.push(heart);
      }
    }

    this.bestTxt = makePixelText(this, 467, 14, `${t(lang, 'best')} ${this.prevBest}`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#9ce8f0',
      originX: 1,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    // Crisp bottom hint line using exact i18n key & native 1:1 size 13 font
    makePixelText(this, GAME_W / 2, 260, t(lang, 'lilyHint'), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      originX: 0.5,
      originY: 0.5,
      depth: 60,
    }).setScrollFactor(0);
  }

  private buildTouchArrowPad(): void {
    const pad = this.add.container(422, 224).setDepth(86).setScrollFactor(0);
    const dirs: readonly { dir: HopDir; dx: number; dy: number; glyph: string }[] = [
      { dir: 'up', dx: 0, dy: -20, glyph: '↑' },
      { dir: 'down', dx: 0, dy: 20, glyph: '↓' },
      { dir: 'left', dx: -24, dy: 0, glyph: '←' },
      { dir: 'right', dx: 24, dy: 0, glyph: '→' },
    ];
    for (const d of dirs) {
      const btn = this.add.container(d.dx, d.dy);
      const bg = this.add.graphics();
      const redraw = (pressed: boolean) => {
        bg.clear();
        bg.fillStyle(0x1c1420, 0.85);
        bg.fillRect(-11, -10 + (pressed ? 1 : 0), 22, 20);
        bg.fillStyle(pressed ? 0xf5c242 : 0x8f5d38, 0.92);
        bg.fillRect(-10, -9 + (pressed ? 1 : 0), 20, 18);
        bg.fillStyle(pressed ? 0x4f895a : 0x2f4d36, 0.88);
        bg.fillRect(-9, -8 + (pressed ? 1 : 0), 18, 16);
      };
      redraw(false);
      const txt = makePixelText(this, 0, -1, d.glyph, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#fff6df',
        originX: 0.5,
        originY: 0.5,
      });
      const hit = this.add.rectangle(0, 0, 22, 20, 0x000000, 0).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
        this.notePointerType(ptr);
        sound.unlock();
        redraw(true);
        this.performHop(d.dir);
      });
      hit.on('pointerup', () => redraw(false));
      hit.on('pointerout', () => redraw(false));
      btn.add([bg, txt, hit]);
      pad.add(btn);
    }
    this.touchPadContainer = pad;
  }

  private notePointerType(ptr: Phaser.Input.Pointer): void {
    const evt = ptr.event as PointerEvent | undefined;
    if (evt?.pointerType === 'touch' || ptr.wasTouch) {
      this.isTouchDevice = true;
      this.lastInputWasKeyboard = false;
    }
  }

  private syncTouchControlsVisibility(): void {
    if (!this.touchPadContainer) return;
    const visible =
      this.sim.phase === 'playing' &&
      !this.resultsShown &&
      !mobileBridge.isPortraitActive() &&
      shouldShowTouchControls(
        store.state.settings.touchControls,
        this.isTouchDevice,
        this.lastInputWasKeyboard,
      );
    this.touchPadContainer.setVisible(visible);
  }

  private setupInput(): void {
    const kb = this.input.keyboard;
    if (kb) {
      const bindDir = (eventName: string, dir: HopDir) => {
        kb.on(eventName, () => {
          this.lastInputWasKeyboard = true;
          sound.unlock();
          this.performHop(dir);
        });
      };
      bindDir('keydown-UP', 'up');
      bindDir('keydown-W', 'up');
      bindDir('keydown-SPACE', 'up');
      bindDir('keydown-DOWN', 'down');
      bindDir('keydown-S', 'down');
      bindDir('keydown-LEFT', 'left');
      bindDir('keydown-A', 'left');
      bindDir('keydown-RIGHT', 'right');
      bindDir('keydown-D', 'right');
      kb.on('keydown-ESC', () => {
        transitionToScene(this, 'GardenScene', {}, 'iris');
      });
    }

    this.input.on('pointermove', (ptr: Phaser.Input.Pointer) => {
      this.notePointerType(ptr);
      this.hoverX = ptr.x;
      this.hoverY = ptr.y;

      if (
        this.pointerDownId === ptr.id &&
        !this.swipeConsumed &&
        this.sim.phase === 'playing' &&
        !this.resultsShown
      ) {
        const dx = ptr.x - this.pointerDownX;
        const dy = ptr.y - this.pointerDownY;
        if (Math.hypot(dx, dy) >= SWIPE_THRESHOLD_PX) {
          this.swipeConsumed = true;
          const dir: HopDir =
            Math.abs(dx) > Math.abs(dy)
              ? dx > 0
                ? 'right'
                : 'left'
              : dy < 0
                ? 'up'
                : 'down';
          this.performHop(dir);
        }
      }
    });

    this.input.on(
      'pointerdown',
      (ptr: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
        this.notePointerType(ptr);
        if (this.sim.phase !== 'playing' || this.resultsShown) return;
        if (currentlyOver.length > 0 || ptr.y < 28) return;
        this.pointerDownId = ptr.id;
        this.pointerDownX = ptr.x;
        this.pointerDownY = ptr.y;
        this.swipeConsumed = false;
      },
    );

    this.input.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      if (this.pointerDownId !== ptr.id) return;
      this.pointerDownId = null;
      if (this.swipeConsumed || this.sim.phase !== 'playing' || this.resultsShown) return;

      const dx = ptr.x - this.pointerDownX;
      const dy = ptr.y - this.pointerDownY;
      if (Math.hypot(dx, dy) >= SWIPE_THRESHOLD_PX) {
        const dir: HopDir =
          Math.abs(dx) > Math.abs(dy)
            ? dx > 0
              ? 'right'
              : 'left'
            : dy < 0
              ? 'up'
              : 'down';
        this.performHop(dir);
        return;
      }

      // Tap / click relative to Mochi (supports tapping target pad ahead or beside!)
      const catX = this.sim.playerX;
      const catY = rowToY(this.sim.playerRow);
      const rdx = ptr.x - catX;
      const rdy = ptr.y - catY;

      let dir: HopDir = 'up';
      if (rdy <= -12 && Math.abs(rdy) >= Math.abs(rdx) * 0.55) {
        dir = 'up';
      } else if (rdy >= 12 && Math.abs(rdy) >= Math.abs(rdx) * 0.55) {
        dir = 'down';
      } else if (rdx < -12) {
        dir = 'left';
      } else if (rdx > 12) {
        dir = 'right';
      }
      this.performHop(dir);
    });
  }

  private performHop(dir: HopDir): void {
    if (this.sim.phase !== 'playing' || this.resultsShown) return;

    const lang = store.state.settings.lang;
    const prevRow = this.sim.playerRow;
    const prevX = this.sim.playerX;
    const prevScore = this.sim.score;
    const prevWave = this.sim.wave;
    const startVisX = this.crossReturnTimer > 0 ? prevX : this.catRig.container.x;
    const startVisY = rowToY(prevRow);
    this.crossReturnTimer = 0;

    if (dir === 'left') {
      this.catRig.setFacing(false);
    } else if (dir === 'right') {
      this.catRig.setFacing(true);
    }

    const evt = tryHop(this.sim, dir);
    if (evt === 'none') return;

    const deltaScore = this.sim.score - prevScore;
    const attemptedRow =
      dir === 'up'
        ? Math.min(LILY_LANES - 1, prevRow + 1)
        : dir === 'down'
          ? Math.max(0, prevRow - 1)
          : prevRow;
    const attemptedX =
      dir === 'left'
        ? Math.max(LILY_PLAY_LEFT, prevX - 36)
        : dir === 'right'
          ? Math.min(LILY_PLAY_RIGHT, prevX + 36)
          : prevX;

    if (evt === 'splash') {
      this.triggerSplashFx(attemptedX, rowToY(attemptedRow), lang);
      this.refreshHud();
      if (this.sim.lives <= 0 || this.isRoundDone()) {
        this.completeRound(true);
      }
      return;
    }

    if (evt === 'cross') {
      const finishX = Phaser.Math.Clamp(prevX, 72, GAME_W - 72);
      const finishY = rowToY(LILY_LANES - 1);
      this.startHopArc(startVisX, startVisY, finishX, finishY, 0.16, 22, true, false);
      this.crossReturnTimer = 0.28;
      this.catRig.squash(0.82, 1.26);
      sound.fishCatch(false);
      sound.coin();
      sound.meow();
      this.spawnRipple(finishX, NORTH_BANK_BASE_Y + 10, 8, 28, 0xffe885, 0.8);
      spawnParticleBurst(this, finishX, finishY - 4, 2, 10, 0xffe45e, 36, 420);
      spawnParticleBurst(this, finishX, finishY - 4, 4, 6, 0xffb3d1, 28, 420);
      const crossLabel =
        lang === 'vi' ? `★ QUA AO ${prevWave}! +${deltaScore}` : `★ CROSSED! +${deltaScore}`;
      spawnFloatingText(this, Phaser.Math.Clamp(finishX, 78, GAME_W - 78), 46, crossLabel, '#ffe878', 11, 20, 960);
      this.popComboText();
      this.refreshHud();
      return;
    }

    const landX = this.sim.playerX;
    const landY = rowToY(this.sim.playerRow);
    const isKoi = evt === 'koi';
    this.startHopArc(startVisX, startVisY, landX, landY, isKoi ? 0.22 : 0.125, isKoi ? 34 : 16, false, isKoi);
    this.catRig.squash(0.84, 1.22);

    if (this.sim.playerRow === 0) {
      sound.grassRustle();
      this.refreshHud();
      return;
    }

    if (evt === 'koi') {
      sound.levelUp();
      sound.koiSplash();
      this.spawnRipple(attemptedX, rowToY(attemptedRow), 8, 30, 0x7efaff, 0.85);
      this.spawnRipple(landX, landY, 6, 26, 0xffe45e, 0.78);
      spawnParticleBurst(this, attemptedX, rowToY(attemptedRow), 3, 7, 0x7efaff, 30, 400);
      spawnParticleBurst(this, landX, landY - 4, 2, 8, 0xffe45e, 32, 400);
      spawnFloatingText(
        this,
        Phaser.Math.Clamp(landX, 58, GAME_W - 58),
        landY - 12,
        lang === 'vi' ? `CÁ KOI +2! +${deltaScore}` : `KOI VAULT! +${deltaScore}`,
        '#7efaff',
        9,
        24,
        820,
      );
    } else if (evt === 'bug') {
      sound.comboChime(this.sim.combo, true);
      sound.coin();
      this.spawnRipple(landX, landY, 7, 24, 0xffe878, 0.72);
      spawnParticleBurst(this, landX, landY - 6, 2, 9, 0xffe45e, 32, 410);
      spawnFloatingText(
        this,
        Phaser.Math.Clamp(landX, 56, GAME_W - 56),
        landY - 12,
        `★ +${deltaScore}`,
        '#ffe45e',
        10,
        24,
        800,
      );
    } else if (evt === 'lotus') {
      sound.comboChime(this.sim.combo, false);
      this.spawnRipple(landX, landY, 7, 24, 0xffb8d9, 0.76);
      spawnParticleBurst(this, landX, landY - 4, 4, 7, 0xffb3d6, 26, 400);
      spawnFloatingText(
        this,
        Phaser.Math.Clamp(landX, 54, GAME_W - 54),
        landY - 10,
        lang === 'vi' ? `SEN +${deltaScore}` : `LOTUS +${deltaScore}`,
        '#ffc2e0',
        9,
        22,
        740,
      );
    } else {
      sound.koiSplash();
      this.spawnRipple(landX, landY, 6, 21, 0xb8f5f0, 0.62);
      if (deltaScore > 0) {
        spawnFloatingText(this, landX, landY - 10, `+${deltaScore}`, '#e8fff4', 8, 18, 600);
      }
    }

    if (this.sim.combo >= 4 && this.sim.combo % 4 === 0) {
      this.popComboText();
    }
    this.refreshHud();
  }

  private triggerSplashFx(sx: number, sy: number, lang: Lang): void {
    const cx = Phaser.Math.Clamp(sx, 18, GAME_W - 18);
    sound.waterPlop();
    sound.mothBonk();
    this.spawnRipple(cx, sy, 4, 30, 0xe8ffff, 0.92, 0.72);
    this.spawnRipple(cx, sy, 2, 20, 0x8be8f0, 0.8, 0.52);
    spawnParticleBurst(this, cx, sy, 3, 10, 0xc9faff, 34, 410);
    spawnFloatingText(
      this,
      Phaser.Math.Clamp(cx, 54, GAME_W - 54),
      sy - 8,
      lang === 'vi' ? 'TŨM! -1 ♥' : 'SPLASH! -1 ♥',
      '#ff8598',
      9,
      24,
      820,
    );
    if (store.state.settings.screenShake) {
      this.cameras.main.shake(115, 0.006);
    }
    this.hopAnim.active = false;
    this.crossReturnTimer = 0;
    this.invulnTimer = 0.65;
    this.catRig.flashWhite(120);
    this.catRig.squash(1.26, 0.74);
    this.catRig.container.setPosition(Math.round(this.sim.playerX), Math.round(rowToY(this.sim.playerRow)));
    this.catRig.shadow.setY(1).setScale(1, 1);
  }

  private startHopArc(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    duration: number,
    height: number,
    isCrossing: boolean,
    isKoi: boolean,
  ): void {
    this.hopAnim = {
      active: true,
      fromX,
      fromY,
      toX,
      toY,
      elapsed: 0,
      duration,
      height,
      isCrossing,
      isKoi,
    };
  }

  private spawnRipple(
    x: number,
    y: number,
    startRx: number,
    maxRx: number,
    color: number,
    alpha: number,
    life = 0.65,
  ): void {
    this.ripples.push({ x, y, age: 0, life, startRx, maxRx, color, alpha });
    if (this.ripples.length > 26) {
      this.ripples.shift();
    }
  }

  private popComboText(): void {
    this.tweens.killTweensOf(this.comboTxt);
    this.comboTxt.setScale(1.24);
    this.tweens.add({
      targets: this.comboTxt,
      scaleX: 1,
      scaleY: 1,
      duration: 180,
      ease: 'Back.Out',
    });
  }

  update(time: number, delta: number): void {
    const dt = Math.min(Math.max(delta / 1000, 0), 0.05);
    const timeSec = time / 1000;

    if (this.sim.phase === 'playing' && !this.resultsShown) {
      const prevRow = this.sim.playerRow;
      const prevX = this.sim.playerX;
      const prevScore = this.sim.score;
      const stepEvt = stepLilyHop(this.sim, dt);

      if (stepEvt === 'splash') {
        this.triggerSplashFx(prevX, rowToY(prevRow), store.state.settings.lang);
      } else if (stepEvt === 'bug') {
        const gain = this.sim.score - prevScore;
        sound.comboChime(Math.max(1, this.sim.combo), true);
        sound.coin();
        spawnParticleBurst(this, this.sim.playerX, rowToY(this.sim.playerRow) - 6, 2, 8, 0xffe45e, 30, 410);
        spawnFloatingText(
          this,
          Phaser.Math.Clamp(this.sim.playerX, 54, GAME_W - 54),
          rowToY(this.sim.playerRow) - 12,
          `★ +${gain}`,
          '#ffe45e',
          10,
          24,
          780,
        );
      }

      if (this.isRoundDone()) {
        this.completeRound(true);
      }
      this.refreshHud();
    }

    this.stepAmbient(dt, timeSec);
    this.updateCatVisual(dt, timeSec);
    this.syncTouchControlsVisibility();
    this.renderFrame(timeSec);
  }

  private stepAmbient(dt: number, timeSec: number): void {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += dt;
      if (this.ripples[i].age >= this.ripples[i].life) {
        this.ripples.splice(i, 1);
      }
    }

    this.ambientRippleTimer -= dt;
    if (this.ambientRippleTimer <= 0) {
      this.ambientRippleTimer = 1.15 + Math.random() * 1.1;
      const rx = 54 + Math.random() * (GAME_W - 108);
      const ry = 82 + Math.random() * 124;
      this.spawnRipple(rx, ry, 3, 15, 0xa8edea, 0.34, 1.0);
    }

    this.wobbleRippleTimer -= dt;
    if (this.wobbleRippleTimer <= 0) {
      this.wobbleRippleTimer = 0.24;
      for (let i = 0; i < this.sim.pads.length; i++) {
        const p = this.sim.pads[i];
        if (!p.sunk && p.kind === 'wobble' && p.wobbleTimer > 0) {
          const urgent = p.wobbleTimer < 0.45;
          this.spawnRipple(
            p.x,
            rowToY(p.row),
            p.radius * 0.8,
            p.radius + 9,
            urgent ? 0xff9f66 : 0xffe478,
            urgent ? 0.72 : 0.5,
            0.38,
          );
        }
      }
    }

    for (let i = 0; i < this.koiShadows.length; i++) {
      const k = this.koiShadows[i];
      k.x += k.speed * dt;
      k.phase += dt * 4.4;
      if (k.speed > 0 && k.x > GAME_W + 26) k.x = -26;
      else if (k.speed < 0 && k.x < -26) k.x = GAME_W + 26;
    }

    for (let i = 0; i < this.pollen.length; i++) {
      const m = this.pollen[i];
      m.x += (m.vx + Math.sin(timeSec * 1.2 + m.phase) * 2.5) * dt;
      m.y += (m.vy + Math.cos(timeSec * 0.9 + m.phase) * 1.4) * dt;
      if (m.x > GAME_W + 8) m.x = -8;
      if (m.y > GAME_H - 12) m.y = 32;
    }

    for (let i = 0; i < this.swayReeds.length; i++) {
      const r = this.swayReeds[i];
      r.img.setAngle(Math.sin(timeSec * 1.9 + r.phase) * r.amp);
    }

    if (this.frogSprite) {
      const puff = Math.sin(timeSec * 1.35) > 0.78;
      this.frogSprite.setFrame(puff ? 10 : 4);
    }

    if (this.butterflySprite) {
      const bx = Math.round(92 + Math.sin(timeSec * 0.65) * 34);
      const by = Math.round(234 + Math.sin(timeSec * 2.4) * 5);
      this.butterflySprite.setPosition(bx, by);
      this.butterflySprite.setFrame(Math.floor(timeSec * 9) % 2 === 0 ? 0 : 6);
      this.butterflySprite.setFlipX(Math.cos(timeSec * 0.65) < 0);
    }
  }

  private updateCatVisual(dt: number, timeSec: number): void {
    this.catAnimTimer += dt;
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.catRig.container.setAlpha(Math.floor(this.invulnTimer * 18) % 2 === 0 ? 0.45 : 1);
      if (this.invulnTimer === 0) this.catRig.container.setAlpha(1);
    }

    if (this.hopAnim.active) {
      this.hopAnim.elapsed += dt;
      const tNorm = Math.min(1, this.hopAnim.elapsed / this.hopAnim.duration);
      if (!this.hopAnim.isCrossing) {
        this.hopAnim.toX = this.sim.playerX;
        this.hopAnim.toY = rowToY(this.sim.playerRow);
      }
      const ease = 1 - Math.pow(1 - tNorm, 2);
      const curX = this.hopAnim.fromX + (this.hopAnim.toX - this.hopAnim.fromX) * ease;
      const baseY = this.hopAnim.fromY + (this.hopAnim.toY - this.hopAnim.fromY) * ease;
      const lift = Math.sin(tNorm * Math.PI) * this.hopAnim.height;

      this.catRig.container.setPosition(Math.round(curX), Math.round(baseY - lift));
      this.catRig.shadow.setY(Math.round(1 + lift));
      const sScale = Math.max(0.55, 1 - lift * 0.015);
      this.catRig.shadow.setScale(sScale, sScale);
      this.catRig.setFrame(2);

      if (tNorm >= 1) {
        this.hopAnim.active = false;
        this.catRig.shadow.setY(1).setScale(1, 1);
        this.catRig.squash(1.24, 0.78);
      }
      return;
    }

    if (this.crossReturnTimer > 0) {
      this.crossReturnTimer = Math.max(0, this.crossReturnTimer - dt);
      this.catRig.setFrame(4);
      if (this.crossReturnTimer === 0) {
        this.catRig.container.setPosition(Math.round(this.sim.playerX), Math.round(rowToY(this.sim.playerRow)));
        this.catRig.squash(0.86, 1.2);
        spawnParticleBurst(this, this.sim.playerX, rowToY(this.sim.playerRow) - 4, 2, 5, 0xffe88a, 20, 400);
      }
      return;
    }

    let bobY = 0;
    let jitterX = 0;
    if (this.sim.ridingPadId !== null) {
      const pad = this.sim.pads.find((p) => p.id === this.sim.ridingPadId);
      if (pad && !pad.sunk) {
        bobY = padBobOffset(timeSec, pad.id);
        if (pad.kind === 'wobble' && pad.wobbleTimer > 0) {
          const u = 1 - pad.wobbleTimer / WOBBLE_MAX_SEC;
          jitterX = Math.sin(timeSec * (26 + u * 26) + pad.id) * (1 + u * 1.6);
          bobY += u * 2.2;
        }
      }
    }

    this.catRig.container.setPosition(
      Math.round(this.sim.playerX + jitterX),
      Math.round(rowToY(this.sim.playerRow) + bobY),
    );
    this.catRig.shadow.setY(1).setScale(1, 1);
    this.catRig.setFrame(Math.floor(this.catAnimTimer * 2.4) % 2 === 0 ? 0 : 1);
  }

  private renderFrame(timeSec: number): void {
    this.drawDynamicWater(timeSec);
    this.drawRipples();
    this.drawGarlandGlows(timeSec);
    this.drawHoverHint(timeSec);
    this.drawPadsAndLotuses(timeSec);
    this.drawDragonflies(timeSec);
    this.drawAmbientPollen(timeSec);
  }

  private drawDynamicWater(timeSec: number): void {
    const g = this.waterFxGfx;
    g.clear();

    // 1. Horizontally scanline-shifted dark woodland canopy reflections (ref_04 inspired!)
    const reflections: readonly { cx: number; cy: number; rx: number; ry: number; color: number; alpha: number }[] = [
      { cx: 52, cy: 96, rx: 46, ry: 26, color: 0x15313e, alpha: 0.42 },
      { cx: 132, cy: 84, rx: 38, ry: 14, color: 0x173544, alpha: 0.34 },
      { cx: 422, cy: 98, rx: 48, ry: 24, color: 0x15313e, alpha: 0.4 },
      { cx: 112, cy: 162, rx: 52, ry: 20, color: 0x1e4757, alpha: 0.28 },
      { cx: 368, cy: 152, rx: 44, ry: 18, color: 0x1e4757, alpha: 0.25 },
    ];
    for (let i = 0; i < reflections.length; i++) {
      const ref = reflections[i];
      g.fillStyle(ref.color, ref.alpha);
      for (let dy = -ref.ry; dy <= ref.ry; dy += 2) {
        const y = Math.round(ref.cy + dy);
        if (y < WATER_TOP + 6 || y > WATER_BOTTOM - 2) continue;
        const tFrac = dy / ref.ry;
        const span = Math.round(ref.rx * Math.sqrt(Math.max(0, 1 - tFrac * tFrac)));
        if (span <= 1) continue;
        const waveShift = Math.round(Math.sin(timeSec * 2.1 + y * 0.35 + i) * 1.6);
        g.fillRect(Math.round(ref.cx - span + waveShift), y, span * 2, 2);
      }
    }

    // 2. Soft reflected golden lantern shimmers under the two north stone lanterns
    for (const lx of [74, GAME_W - 74]) {
      const flick = 0.85 + 0.15 * Math.sin(timeSec * 4.2 + lx);
      g.fillStyle(0xffdc78, 0.2 * flick);
      for (let row = 0; row < 6; row++) {
        const ry = 71 + row * 3;
        const w = Math.max(2, 8 - row);
        const sx = Math.round(lx - w * 0.5 + Math.sin(timeSec * 3.1 + row * 1.1) * 1.4);
        g.fillRect(sx, ry, w, 1);
      }
    }

    // 3. Articulated underwater cruising koi shadows
    for (let i = 0; i < this.koiShadows.length; i++) {
      const k = this.koiShadows[i];
      const dir = k.speed >= 0 ? 1 : -1;
      const segs = 5;
      for (let s = 0; s < segs; s++) {
        const back = s * (k.len / segs);
        const sway = Math.sin(k.phase - s * 0.85) * (s * 0.55);
        const sx = Math.round(k.x - dir * back);
        const sy = Math.round(k.y + sway);
        const r = s === 0 ? 3 : s === 1 ? 3 : s === 2 ? 2 : 1;
        g.fillStyle(s === 1 ? k.spotColor : k.color, k.alpha);
        g.fillRect(sx - r, sy - Math.max(1, r - 1), r * 2, Math.max(2, r * 2 - 2));
      }
      const tailX = Math.round(k.x - dir * (k.len + 2));
      const tailY = Math.round(k.y + Math.sin(k.phase - 4.2) * 3.2);
      g.fillStyle(k.color, k.alpha * 0.8);
      g.fillRect(tailX - 1, tailY - 2, 2, 4);
    }

    // 4. Delicate sinusoidal current flow threads (telegraphing each lane's drift direction!)
    for (let row = 1; row < LILY_LANES - 1; row++) {
      const ly = rowToY(row);
      const speed = this.sim.laneSpeeds[row] ?? 0;
      const dir = speed >= 0 ? 1 : -1;
      g.fillStyle(0x88deda, 0.16);
      for (let i = 0; i < 6; i++) {
        const raw = ((i * 84 + timeSec * speed * 0.55) % (GAME_W + 40) + (GAME_W + 40)) % (GAME_W + 40) - 20;
        const rx = Math.round(raw);
        const ry = ly + (i % 2 === 0 ? -9 : 9);
        g.fillRect(rx, ry, 10, 1);
        g.fillRect(rx + (dir > 0 ? 11 : -3), ry, 2, 1);
      }
    }

    // 5. Crisp twinkling horizontal pixel water glints
    for (let i = 0; i < this.glints.length; i++) {
      const gl = this.glints[i];
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * gl.speed + gl.phase);
      if (pulse < 0.42) continue;
      const gx = Math.round(gl.x + Math.sin(timeSec * 0.8 + gl.phase) * 2.5);
      const alpha = (pulse - 0.42) * (gl.bright ? 0.92 : 0.48);
      g.fillStyle(gl.bright ? 0xf2ffff : 0xa5e8e6, alpha);
      g.fillRect(gx, gl.y, gl.w, 1);
    }
  }

  private drawRipples(): void {
    const g = this.rippleGfx;
    g.clear();
    for (let i = 0; i < this.ripples.length; i++) {
      const rp = this.ripples[i];
      const frac = Math.min(1, rp.age / rp.life);
      const eased = 1 - Math.pow(1 - frac, 2);
      const rx = Math.round(rp.startRx + (rp.maxRx - rp.startRx) * eased);
      const ry = Math.max(2, Math.round(rx * 0.48));
      const alpha = (1 - frac) * rp.alpha;
      if (alpha <= 0.02) continue;
      this.strokePixelEllipse(g, Math.round(rp.x), Math.round(rp.y), rx, ry, rp.color, alpha);
    }
  }

  private drawGarlandGlows(timeSec: number): void {
    const g = this.garlandGlowGfx;
    g.clear();

    // Soft concentric circular warm candlelight halos around north stone lanterns (NEVER fillRect!)
    for (const lx of [74, GAME_W - 74]) {
      const f = 0.88 + 0.12 * Math.sin(timeSec * 4.5 + lx * 0.1);
      g.fillStyle(0xffc95e, 0.1 * f);
      g.fillCircle(lx, 35, 16);
      g.fillStyle(0xffe18a, 0.18 * f);
      g.fillCircle(lx, 35, 10);
      g.fillStyle(0xfff6c2, 0.26 * f);
      g.fillCircle(lx, 35, 5);
    }

    // Soft concentric circular halos under golden finish lotuses along the north shore
    const goldenXs = [100, 178, 240, 302, 380];
    for (let i = 0; i < goldenXs.length; i++) {
      const gx = goldenXs[i];
      const gy = i === 2 ? 53 : 52;
      const pulse = 0.78 + 0.22 * Math.sin(timeSec * 2.8 + i * 1.1);
      g.fillStyle(0xffe169, (i === 2 ? 0.14 : 0.09) * pulse);
      g.fillCircle(gx, gy, i === 2 ? 15 : 11);
      g.fillStyle(0xfff3ad, (i === 2 ? 0.22 : 0.15) * pulse);
      g.fillCircle(gx, gy, i === 2 ? 8 : 6);
    }
  }

  private drawHoverHint(timeSec: number): void {
    const g = this.hoverPadGfx;
    g.clear();
    if (this.sim.phase !== 'playing' || this.resultsShown) return;
    if (this.hoverY < 66 || this.hoverY > 218 || this.hoverX < 0) return;

    const pulse = 0.55 + 0.35 * Math.sin(timeSec * 6);
    for (let i = 0; i < this.sim.pads.length; i++) {
      const p = this.sim.pads[i];
      if (p.sunk || Math.abs(p.row - this.sim.playerRow) > 1) continue;
      const py = rowToY(p.row);
      const rx = p.radius;
      const ry = Math.round(rx * 0.5);
      if (Math.abs(this.hoverX - p.x) <= rx + 4 && Math.abs(this.hoverY - py) <= ry + 4) {
        this.strokePixelEllipse(g, Math.round(p.x), py, rx + 3, ry + 2, 0xfff7c2, 0.55 * pulse);
        break;
      }
    }
  }

  private drawPadsAndLotuses(timeSec: number): void {
    const auraG = this.padAuraGfx;
    const g = this.padsGfx;
    auraG.clear();
    g.clear();

    const activeLotusIds = new Set<number>();
    const hasLotusTex = this.textures.exists('pond_rim_details');

    for (let i = 0; i < this.sim.pads.length; i++) {
      const pad = this.sim.pads[i];
      const baseY = rowToY(pad.row);
      const rx = Math.round(pad.radius);
      const ry = Math.max(7, Math.round(rx * 0.49));

      if (pad.sunk) {
        this.drawSunkPadGhost(g, Math.round(pad.x), baseY, rx, ry, pad, timeSec);
        continue;
      }

      const bob = padBobOffset(timeSec, pad.id);
      let jx = 0;
      let sinkY = 0;
      let urgency = 0;
      if (pad.kind === 'wobble' && pad.wobbleTimer > 0) {
        urgency = Phaser.Math.Clamp(1 - pad.wobbleTimer / WOBBLE_MAX_SEC, 0, 1);
        jx = Math.round(Math.sin(timeSec * (26 + urgency * 26) + pad.id) * (1 + urgency * 1.7));
        sinkY = Math.round(urgency * 2.4);
      }

      const px = Math.round(pad.x + jx);
      const py = Math.round(baseY + bob + sinkY);

      // Soft concentric circular water glows under special pads (NEVER fillRect!)
      if (pad.kind === 'koi_boost') {
        const pulse = 0.78 + 0.22 * Math.sin(timeSec * 5.2 + pad.id);
        auraG.fillStyle(0x4bf0e2, 0.12 * pulse);
        auraG.fillCircle(px, py, rx + 5);
        auraG.fillStyle(0x7efaff, 0.18 * pulse);
        auraG.fillCircle(px, py, rx - 1);
        auraG.fillStyle(0xffe878, 0.14 * pulse);
        auraG.fillCircle(px, py, Math.round(rx * 0.55));
      } else if (pad.kind === 'lotus') {
        const pulse = 0.8 + 0.2 * Math.sin(timeSec * 3.4 + pad.id);
        auraG.fillStyle(0xff9ec7, 0.1 * pulse);
        auraG.fillCircle(px, py - 1, rx + 2);
        auraG.fillStyle(0xffd2e6, 0.15 * pulse);
        auraG.fillCircle(px, py - 1, Math.round(rx * 0.68));
      } else if (pad.kind === 'wobble' && pad.wobbleTimer > 0) {
        const warn = 0.55 + 0.45 * Math.sin(timeSec * 16);
        auraG.fillStyle(urgency > 0.55 ? 0xff704d : 0xffd54a, 0.18 * warn);
        auraG.fillCircle(px, py, rx + 2);
      }

      this.drawSinglePad(g, px, py, rx, ry, pad, urgency, timeSec);

      // Sync pooled blooming pink lotus topper sprite (`pond_rim_details` frame 5)
      if (pad.kind === 'lotus' && hasLotusTex) {
        activeLotusIds.add(pad.id);
        let sprite = this.lotusSprites.get(pad.id);
        if (!sprite) {
          sprite = this.add.image(px, py - 4, 'pond_rim_details', 5).setDepth(22);
          this.lotusSprites.set(pad.id, sprite);
        }
        const offsetSide = pad.id % 2 === 0 ? 7 : -7;
        sprite.setPosition(px + offsetSide, py - 4).setVisible(true);
      }
    }

    this.lotusSprites.forEach((sprite, id) => {
      if (!activeLotusIds.has(id)) {
        sprite.destroy();
        this.lotusSprites.delete(id);
      }
    });
  }

  private drawSunkPadGhost(
    g: Phaser.GameObjects.Graphics,
    px: number,
    py: number,
    rx: number,
    ry: number,
    pad: LilyPad,
    timeSec: number,
  ): void {
    const comingBack = pad.respawnTimer < 0.65;
    const alpha = comingBack ? 0.25 + (1 - pad.respawnTimer / 0.65) * 0.28 : 0.16;
    g.fillStyle(0x163842, alpha);
    this.fillPixelEllipse(g, px, py + 1, Math.round(rx * 0.82), Math.round(ry * 0.78));
    this.strokePixelEllipse(
      g,
      px,
      py,
      Math.round(rx * (0.65 + 0.12 * Math.sin(timeSec * 5 + pad.id))),
      Math.max(2, Math.round(ry * 0.65)),
      comingBack ? 0xffe48a : 0x9de8eb,
      alpha + 0.12,
    );
    g.fillStyle(0xd8ffff, alpha + 0.22);
    const bx1 = px - 5 + Math.round(Math.sin(timeSec * 4 + pad.id) * 2);
    const bx2 = px + 4 + Math.round(Math.cos(timeSec * 3.5 + pad.id) * 2);
    g.fillRect(bx1, py - Math.round((timeSec * 8 + pad.id) % 4), 2, 2);
    g.fillRect(bx2, py - Math.round((timeSec * 6 + pad.id * 2) % 4), 1, 1);
  }

  private drawSinglePad(
    g: Phaser.GameObjects.Graphics,
    px: number,
    py: number,
    rx: number,
    ry: number,
    pad: LilyPad,
    urgency: number,
    timeSec: number,
  ): void {
    let rimDark = 0x2d5c2b;
    let bodyCol = 0x4d8734;
    let hiCol = 0x7cb03f;
    let specCol = 0xa2cf57;
    let veinCol = 0x35692c;

    if (pad.kind === 'lotus') {
      rimDark = 0x245735;
      bodyCol = 0x3c7d41;
      hiCol = 0x67a852;
      specCol = 0x99d16e;
      veinCol = 0x2a6133;
    } else if (pad.kind === 'wobble') {
      const hotFlash = urgency > 0.5 && Math.sin(timeSec * 22) > 0;
      rimDark = hotFlash ? 0x8f4124 : 0x7d6e22;
      bodyCol = hotFlash ? 0xd47a35 : 0xbba432;
      hiCol = hotFlash ? 0xffb357 : 0xe3cb4d;
      specCol = 0xfff08a;
      veinCol = hotFlash ? 0x7a341c : 0x8a7724;
    } else if (pad.kind === 'koi_boost') {
      rimDark = 0x1a5f66;
      bodyCol = 0x2b9c98;
      hiCol = 0x5cd4c4;
      specCol = 0xb5fff0;
      veinCol = 0x20797a;
    }

    // Underwater dark contact shadow + soft sunlit pale-aqua foam curve underneath
    g.fillStyle(0x102834, 0.52);
    this.fillPixelEllipse(g, px, py + 3, rx, ry);
    g.fillStyle(0x8de0dc, 0.36);
    g.fillRect(px - Math.round(rx * 0.55), py + ry + 1, Math.round(rx * 1.1), 1);

    // 1px crisp #1c1420 dark ink pixel outline
    g.fillStyle(0x1c1420, 1);
    this.fillPixelEllipse(g, px, py, rx + 1, ry + 1);

    // Shaded lower rim
    g.fillStyle(rimDark, 1);
    this.fillPixelEllipse(g, px, py, rx, ry);

    // Rich main pad body shifted up 1px for crisp 2.5D thickness
    g.fillStyle(bodyCol, 1);
    this.fillPixelEllipse(g, px, py - 1, rx - 1, ry - 1);

    // Sunlit upper-left olive-lime / crystal crescent highlight
    g.fillStyle(hiCol, 1);
    this.fillPixelEllipse(g, px - 2, py - 2, Math.max(4, rx - 5), Math.max(3, ry - 3));
    g.fillStyle(specCol, 0.88);
    g.fillRect(px - Math.round(rx * 0.45), py - ry + 2, Math.round(rx * 0.48), 1);
    g.fillRect(px - Math.round(rx * 0.58), py - ry + 3, 4, 1);

    // Radial leaf vein pixels radiating softly from center
    g.fillStyle(veinCol, 0.85);
    g.fillRect(px - Math.round(rx * 0.55), py - 1, Math.round(rx * 0.42), 1);
    g.fillRect(px + 2, py - 4, Math.round(rx * 0.32), 1);
    g.fillRect(px - 4, py + 2, 1, Math.max(2, ry - 4));
    g.fillRect(px - 1, py - ry + 3, 1, ry - 3);
    g.fillRect(px + 3, py + 2, Math.round(rx * 0.3), 1);

    // Iconic triangular V-notch cut symmetrically into the lily pad edge
    const notchDir = pad.id % 2 === 0 ? 1 : -1;
    const edgeX = px + notchDir * (rx - 1);
    g.fillStyle(0x1c1420, 1);
    for (let k = 0; k < 5; k++) {
      const nx = edgeX - notchDir * k;
      const halfH = Math.max(0, 2 - Math.floor(k * 0.5));
      g.fillRect(nx, py - 1 - halfH, 1, halfH * 2 + 1);
    }
    g.fillStyle(0x2d6978, 1);
    g.fillRect(notchDir > 0 ? edgeX : edgeX - 1, py - 2, 2, 3);
    g.fillRect(edgeX - notchDir, py - 1, 1, 2);

    if (pad.kind === 'koi_boost') {
      // Shimmering golden upward double-chevron emblem (`▲` vault +2 rows!)
      const bobChev = Math.sin(timeSec * 7 + pad.id) > 0 ? -1 : 0;
      const drawChevron = (cy: number, col: number) => {
        g.fillStyle(0x1c1420, 0.9);
        g.fillRect(px - 5, cy + 3, 10, 1);
        g.fillRect(px - 1, cy - 1, 2, 2);
        g.fillStyle(col, 1);
        g.fillRect(px - 1, cy, 2, 1);
        g.fillRect(px - 3, cy + 1, 6, 1);
        g.fillRect(px - 5, cy + 2, 3, 1);
        g.fillRect(px + 2, cy + 2, 3, 1);
      };
      drawChevron(py - 5 + bobChev, 0xfff6b8);
      drawChevron(py - 1 + bobChev, 0xffe047);
      const ang = timeSec * 3.6 + pad.id;
      g.fillStyle(0xfffbe0, 0.95);
      g.fillRect(Math.round(px + Math.cos(ang) * (rx - 4)), Math.round(py + Math.sin(ang) * (ry - 2)), 1, 1);
      g.fillRect(Math.round(px - Math.cos(ang) * (rx - 4)), Math.round(py - Math.sin(ang) * (ry - 2)), 1, 1);
    } else if (pad.kind === 'wobble') {
      g.fillStyle(0x523f18, 0.9);
      g.fillRect(px - 6, py - 3, 3, 1);
      g.fillRect(px - 4, py - 2, 2, 1);
      g.fillRect(px + 3, py + 1, 3, 1);
      g.fillStyle(0xfff08a, 0.9);
      g.fillRect(px - 1, py - 1, 2, 2);
    }
  }

  private drawDragonflies(timeSec: number): void {
    const g = this.bugGlowGfx;
    g.clear();

    const activeIds = new Set<number>();
    const hasCritters = this.textures.exists('critters_sheet');

    for (let i = 0; i < this.sim.dragonflies.length; i++) {
      const bug = this.sim.dragonflies[i];
      if (bug.collected) continue;

      const bx = Math.round(bug.x);
      const laneY = rowToY(bug.row);
      const hover = Math.round(Math.sin(bug.phase) * 2.6);
      const by = laneY - 6 + hover;
      const pulse = 0.76 + 0.24 * Math.sin(timeSec * 8 + bug.phase);

      // Tiny water shadow directly on lane surface
      g.fillStyle(0x102834, 0.36);
      g.fillRect(bx - 3, laneY + 2, 6, 2);

      // Soft concentric circular golden aura glow (NEVER square fillRect halos!)
      g.fillStyle(0xffd23f, 0.13 * pulse);
      g.fillCircle(bx, by, 11);
      g.fillStyle(0xffe970, 0.22 * pulse);
      g.fillCircle(bx, by, 7);
      g.fillStyle(0xfff8bf, 0.32 * pulse);
      g.fillCircle(bx, by, 4);

      if (hasCritters) {
        activeIds.add(bug.id);
        let sprite = this.bugSprites.get(bug.id);
        if (!sprite) {
          sprite = this.add.image(bx, by, 'critters_sheet', 3).setDepth(38);
          this.bugSprites.set(bug.id, sprite);
        }
        const wingFrame = Math.floor(timeSec * 14 + bug.phase) % 2 === 0 ? 3 : 9;
        sprite
          .setPosition(bx, by)
          .setFrame(wingFrame)
          .setFlipX(bug.speed < 0)
          .setTint(pulse > 0.88 ? 0xfff5a8 : 0xffdc4a)
          .setVisible(true);
      } else {
        g.fillStyle(0x1c1420, 1);
        g.fillRect(bx - 4, by - 1, 8, 3);
        g.fillStyle(0xffe45e, 1);
        g.fillRect(bx - 3, by, 6, 1);
      }
    }

    this.bugSprites.forEach((sprite, id) => {
      if (!activeIds.has(id)) {
        sprite.destroy();
        this.bugSprites.delete(id);
      }
    });
  }

  private drawAmbientPollen(timeSec: number): void {
    const g = this.ambientGfx;
    g.clear();
    for (let i = 0; i < this.pollen.length; i++) {
      const m = this.pollen[i];
      const a = 0.24 + 0.3 * (0.5 + 0.5 * Math.sin(timeSec * 2.2 + m.phase));
      g.fillStyle(m.color, a);
      g.fillRect(Math.round(m.x), Math.round(m.y), 1, 1);
    }
  }

  private fillPixelEllipse(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
  ): void {
    if (rx <= 0 || ry <= 0) return;
    for (let dy = -ry; dy <= ry; dy++) {
      const norm = dy / (ry + 0.35);
      const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - norm * norm)));
      if (span > 0) {
        g.fillRect(cx - span, cy + dy, span * 2, 1);
      }
    }
  }

  private strokePixelEllipse(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    color: number,
    alpha: number,
  ): void {
    if (rx <= 0 || ry <= 0) return;
    g.fillStyle(color, alpha);
    const steps = Math.max(16, Math.round((rx + ry) * 2.2));
    for (let i = 0; i < steps; i++) {
      const a = (Math.PI * 2 * i) / steps;
      const px = Math.round(cx + Math.cos(a) * rx);
      const py = Math.round(cy + Math.sin(a) * ry);
      g.fillRect(px, py, 1, 1);
    }
  }

  private refreshHud(): void {
    const lang = store.state.settings.lang;
    this.scoreTxt.setText(sanitizePixelText(`${t(lang, 'score')} ${this.sim.score}`));

    if (this.sim.combo >= 10) {
      this.comboTxt.setTint(cssColorToHex('#ff9ad5'));
    } else if (this.sim.combo >= 6) {
      this.comboTxt.setTint(cssColorToHex('#7efaff'));
    } else if (this.sim.combo >= 3) {
      this.comboTxt.setTint(cssColorToHex('#ffe45e'));
    } else if (this.sim.combo > 0) {
      this.comboTxt.setTint(cssColorToHex('#fff4dc'));
    } else {
      this.comboTxt.setTint(cssColorToHex('#a99cb5'));
    }
    this.comboTxt.setText(sanitizePixelText(`${t(lang, 'combo')} x${this.sim.combo}`));

    const displayBest = Math.max(this.prevBest, this.sim.score);
    this.bestTxt.setText(sanitizePixelText(`${t(lang, 'best')} ${displayBest}`));
    this.bestTxt.setTint(cssColorToHex(this.sim.score > this.prevBest ? '#ffe45e' : '#9ce8f0'));

    const goalBonus = 120 + this.sim.wave * 20;
    this.goalTxt.setText(sanitizePixelText(`★ +${goalBonus} • ${t(lang, 'wave')} ${this.sim.wave}`));

    for (let i = 0; i < this.heartIcons.length; i++) {
      const alive = i < this.sim.lives;
      this.heartIcons[i].setTint(alive ? 0xffffff : 0x3b2c40).setAlpha(alive ? 1 : 0.48);
    }

    const ratio = Phaser.Math.Clamp(this.sim.timeLeft / LILY_MAX_TIME, 0, 1);
    const lowTime = this.sim.timeLeft <= 8;
    const secLabel =
      this.sim.timeLeft < 10 && this.sim.timeLeft > 0
        ? `${this.sim.timeLeft.toFixed(1)}s`
        : `${Math.ceil(this.sim.timeLeft)}s`;
    this.timeTxt.setText(sanitizePixelText(secLabel));
    this.timeTxt.setTint(cssColorToHex(lowTime ? '#ff7c6e' : '#ffd54a'));

    const g = this.timeBarGfx;
    g.clear();
    g.fillStyle(0x140d1a, 1);
    g.fillRect(TIME_BAR_X - 1, TIME_BAR_Y - 1, TIME_BAR_W + 2, TIME_BAR_H + 2);
    g.fillStyle(0x2c1f33, 1);
    g.fillRect(TIME_BAR_X, TIME_BAR_Y, TIME_BAR_W, TIME_BAR_H);

    const fillW = Math.round(TIME_BAR_W * ratio);
    if (fillW > 0) {
      g.fillStyle(lowTime ? 0xe85a4f : 0xe8a82e, 1);
      g.fillRect(TIME_BAR_X, TIME_BAR_Y, fillW, TIME_BAR_H);
      g.fillStyle(lowTime ? 0xff9482 : 0xffe169, 1);
      g.fillRect(TIME_BAR_X, TIME_BAR_Y + 1, fillW, 3);
    }
  }

  private isRoundDone(): boolean {
    return this.sim.phase === 'done';
  }

  private completeRound(persist: boolean): void {
    if (this.resultsShown) return;
    this.resultsShown = true;
    this.sim.phase = 'done';

    const rank = computeLilyRank(this.sim.score);
    const rewards = computeLilyRewards(
      this.sim.score,
      this.sim.crossings,
      this.sim.dragonfliesCaught,
    );
    const isNewBest = this.sim.score > this.prevBest;

    if (persist && !this.resultRecorded) {
      this.resultRecorded = true;
      store.recordLilyHopResult(
        this.sim.score,
        this.sim.crossings,
        rewards.coins,
        rewards.xp,
      );
    }

    if (this.sim.crossings > 0 || this.sim.score >= 150) {
      sound.victory();
      if (isNewBest) sound.meow();
    } else {
      sound.defeat();
    }

    this.syncTouchControlsVisibility();
    this.refreshHud();
    this.showSummaryCard(rank, rewards, isNewBest);
  }

  private finishLilyHopDemo(): void {
    if (this.resultsShown) return;
    this.sim.score = 380;
    this.sim.crossings = 2;
    this.sim.dragonfliesCaught = 3;
    this.sim.maxCombo = Math.max(this.sim.maxCombo, 6);
    this.sim.timeLeft = 0;
    this.sim.phase = 'done';
    this.completeRound(false);
  }

  private showSummaryCard(
    rank: LilyRank,
    rewards: { coins: number; xp: number },
    isNewBest: boolean,
  ): void {
    const lang = store.state.settings.lang;
    const rankStyle = RANK_STYLE[rank];
    const displayBest = Math.max(this.prevBest, this.sim.score);

    const overlay = this.add.container(0, 0).setDepth(200).setScrollFactor(0);
    const scrim = this.add
      .rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x0b0714, 0.58)
      .setInteractive();
    overlay.add(scrim);

    const card = this.add.container(GAME_W / 2, 140);
    const cardFrame = this.createNineSliceOrWood(-142, -82, 284, 164, 2);
    const deco = this.add.graphics();

    // Decorative left Rank crest box
    drawWoodPanel(deco, -126, -34, 74, 76, 0x1c1324, rankStyle.num, 0.98);
    deco.fillStyle(rankStyle.num, 0.14);
    deco.fillRect(-120, -28, 62, 64);
    // Warm golden header divider
    deco.fillStyle(0xb57c49, 0.85);
    deco.fillRect(-126, -42, 252, 1);
    card.add([cardFrame, deco]);

    card.add(
      makePixelText(this, 0, isNewBest ? -66 : -59, t(lang, 'lilyDone'), {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe47a',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    if (isNewBest) {
      card.add(
        makePixelText(this, 0, -50, `★ ${t(lang, 'newBest')} ★`, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#7efaff',
          originX: 0.5,
          originY: 0.5,
        }),
      );
    }

    card.add(
      makePixelText(this, -89, -19, lang === 'vi' ? 'HẠNG' : 'RANK', {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#d8cbe0',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    // Exact 2x integer native size (32 = 2 * 16) for razor-sharp Rank letter!
    card.add(
      makePixelText(this, -89, 11, rank, {
        font: 'pixel_lg_outline',
        size: 32,
        color: rankStyle.hex,
        originX: 0.5,
        originY: 0.5,
      }),
    );

    const rows: readonly [string, string, string][] = [
      [t(lang, 'score'), `${this.sim.score}`, '#fff6df'],
      [t(lang, 'lilyCrossings'), `${this.sim.crossings}`, '#a8eb72'],
      [t(lang, 'lilyBugs'), `${this.sim.dragonfliesCaught}`, '#ffe45e'],
      [t(lang, 'best'), `${displayBest}`, '#7efaff'],
      [lang === 'vi' ? 'THƯỞNG' : 'REWARD', `+${rewards.coins}g  +${rewards.xp} XP`, '#ffd54a'],
    ];

    for (let i = 0; i < rows.length; i++) {
      const [label, value, color] = rows[i];
      const ry = -26 + i * 15;
      card.add(
        makePixelText(this, -40, ry, label, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#d0c2d8',
          originX: 0,
          originY: 0.5,
        }),
      );
      card.add(
        makePixelText(this, 126, ry, value, {
          font: 'pixel_sm_outline',
          size: 13,
          color,
          originX: 1,
          originY: 0.5,
        }),
      );
    }

    const playAgainBtn = makeWoodButton(this, {
      x: -58,
      y: 60,
      w: 104,
      h: 21,
      label: t(lang, 'playAgain'),
      fontSize: 7,
      fillHex: 0x3b6944,
      hoverHex: 0x4f895a,
      borderHex: 0xf5c242,
      depth: 205,
      onClick: () => this.scene.restart(),
    });
    const gardenBtn = makeWoodButton(this, {
      x: 58,
      y: 60,
      w: 104,
      h: 21,
      label: t(lang, 'garden'),
      fontSize: 7,
      fillHex: 0x5c3a28,
      hoverHex: 0x7d5034,
      depth: 205,
      onClick: () => transitionToScene(this, 'GardenScene', {}, 'iris'),
    });
    card.add([playAgainBtn, gardenBtn]);

    overlay.add(card);

    card.setScale(0.84).setAlpha(0);
    this.tweens.add({
      targets: card,
      scaleX: 1,
      scaleY: 1,
      alpha: 1,
      duration: 230,
      ease: 'Back.Out',
    });
  }
}
