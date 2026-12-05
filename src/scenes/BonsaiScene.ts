import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { CAT_BREEDS } from '../data/cats.ts';
import { t, type Lang } from '../data/i18n.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import {
  attachAtmospherePostFX,
  detachPostFX,
  updateAtmosphereUniforms,
  type CozyAtmospherePostFX,
} from '../fx/PixelShaders.ts';
import {
  playSceneEnterTransition,
  transitionToScene,
  type TransitionStyle,
} from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import {
  BONSAI_SPECIES,
  BONSAI_SPECIES_MAP,
  MAX_BONSAI_TROPHIES,
  createBonsaiSession,
  mistBonsaiCanopy,
  snipBonsaiTwig,
  type BonsaiRank,
  type BonsaiSessionState,
  type BonsaiSpeciesDef,
  type BonsaiSpeciesId,
  type BonsaiTwig,
} from '../systems/bonsaiSim.ts';
import { totalBagFishCount } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { store } from '../systems/store.ts';
import {
  bindAchievementToast,
  drawWoodPanel,
  fitPixelText,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
} from '../ui/PixelUi.ts';

const GAME_W = 480;
const GAME_H = 270;

const SKY_TEX_KEY = 'bonsai_morning_sky_300x168';
const OPEN_LEFT = 90;
const OPEN_TOP = 28;
const OPEN_W = 300;
const OPEN_H = 168;

const BONSAI_X = 240;
const BONSAI_Y = 200;
const BONSAI_ORIGIN_Y = 44 / 48;
const CANOPY_CX = 240;
const CANOPY_CY = 148;

const TABLE_Y = 194;
const APRON_Y = 232;

const TEACUP_X = 104;
const TEACUP_Y = 213;
const TRAY_CX = 378;
const TRAY_CY = 214;
const MISTER_X = 430;
const MISTER_Y = 211;

const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

const MORNING_SKY_STOPS: readonly [number, number, number][] = [
  [208, 128, 134], // Tranquil rose-peach zenith
  [234, 158, 124], // Warm apricot blush
  [248, 196, 134], // Soft honey-peach
  [254, 227, 170], // Sunlit butter-gold
  [255, 246, 214], // Luminous warm cream horizon
];

interface BonsaiSceneData {
  __transStyle?: TransitionStyle;
  speciesId?: BonsaiSpeciesId;
  openSpecies?: boolean;
}

interface DriftCloud {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
  alpha: number;
}

interface BambooStalk {
  baseX: number;
  baseY: number;
  topY: number;
  width: number;
  swayAmp: number;
  phase: number;
  bodyHex: number;
  hiHex: number;
  leafHex: number;
  side: -1 | 1;
}

interface DriftPetal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
  color: number;
  hiColor: number;
  alpha: number;
  foreground: boolean;
}

interface SunMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
}

interface SteamWisp {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  age: number;
  life: number;
  r: number;
}

interface FallingTwig {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  length: number;
  age: number;
  life: number;
  leafColor: number;
  leafHi: number;
  leafDark: number;
}

interface DewDroplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: number;
}

interface MistCloud {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  maxR: number;
  age: number;
  life: number;
  color: number;
}

interface RingFlash {
  x: number;
  y: number;
  r0: number;
  r1: number;
  age: number;
  life: number;
  color: number;
}

interface ShearsClipFx {
  x: number;
  y: number;
  angle: number;
  age: number;
  life: number;
}

interface TwigHitRef {
  twigId: number;
  overgrown: boolean;
  zone: Phaser.GameObjects.Zone;
}

interface FinishSummary {
  harmony: number;
  rank: BonsaiRank;
  rewardCoins: number;
  isNewBest: boolean;
}

interface SpeciesChipRef {
  id: BonsaiSpeciesId;
  bg: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.BitmapText;
  x: number;
  y: number;
  w: number;
}

/**
 * Mini-Game #5B: Zen Bonsai Trim (`480x270` virtual pixel art).
 * Serene Japanese *engawa* cedar veranda with sliding cream shoji doors,
 * Bayer-dithered peach-gold morning sky, misty teal hills, swaying bamboo,
 * miniature alcove Trophy Shelf, steaming tea cup, pruning tray, interactive
 * overgrown wild twigs + inner blossom buds, refreshing dew mist spray,
 * 4-species picker drawer, and Cottage trophy-shelf completion card.
 */
export class BonsaiScene extends Phaser.Scene {
  private session!: BonsaiSessionState;
  private sessionSeed = 2026;
  private elapsedSec = 0;
  private snipCombo = 0;
  private hoverTwigId: number | null = null;
  private lastSnippedAngle: number | null = null;
  private hintTimerSec = 10.5;
  private hintDismissed = false;
  private shearsBusyTimer = 0;
  private misterHopTimer = 0;
  private steamSpawnTimer = 0;
  private petalSpawnTimer = 0;
  private lastFinishSummary: FinishSummary | null = null;
  private previewTrophies: BonsaiSpeciesId[] | null = null;

  private speciesOpen = false;
  private resultOpen = false;
  private exiting = false;
  private cleanedUp = false;

  private postFx: CozyAtmospherePostFX | null = null;
  private unsubStore: (() => void) | null = null;
  private unsubPortrait: (() => void) | null = null;

  // Dynamic Graphics & Sprites
  private cloudsGfx!: Phaser.GameObjects.Graphics;
  private pondGlintGfx!: Phaser.GameObjects.Graphics;
  private bambooGfx!: Phaser.GameObjects.Graphics;
  private backPetalsGfx!: Phaser.GameObjects.Graphics;
  private windChimeGfx!: Phaser.GameObjects.Graphics;
  private sunRaysGfx!: Phaser.GameObjects.Graphics;
  private tabletopDynamicGfx!: Phaser.GameObjects.Graphics;
  private auraGfx!: Phaser.GameObjects.Graphics;
  private bonsaiShadow!: Phaser.GameObjects.Graphics;
  private bonsaiSprite!: Phaser.GameObjects.Image;
  private twigsGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;
  private trophyContainer!: Phaser.GameObjects.Container;

  // HUD refs (all hidden cleanly in portrait mode)
  private hudNodes: Phaser.GameObjects.GameObject[] = [];
  private harmonyBarGfx!: Phaser.GameObjects.Graphics;
  private harmonyTxt!: Phaser.GameObjects.BitmapText;
  private twigsTxt!: Phaser.GameObjects.BitmapText;
  private speciesTagTxt!: Phaser.GameObjects.BitmapText;
  private mistBtnTxt: Phaser.GameObjects.BitmapText | null = null;
  private finishBtn!: Phaser.GameObjects.Container;
  private finishBtnTxt: Phaser.GameObjects.BitmapText | null = null;
  private finishPulseGfx!: Phaser.GameObjects.Graphics;
  private finishBtnBounds = { x: 402, y: 4, w: 74, h: 22 };
  private coinTxt!: Phaser.GameObjects.BitmapText;
  private bestTxt!: Phaser.GameObjects.BitmapText;
  private hintContainer!: Phaser.GameObjects.Container;
  private speciesChips: SpeciesChipRef[] = [];

  // Interactive twig hit zones
  private twigHits: TwigHitRef[] = [];

  // Modal overlays
  private speciesOverlay: Phaser.GameObjects.Container | null = null;
  private resultOverlay: Phaser.GameObjects.Container | null = null;

  // Ambient & particle pools
  private clouds: DriftCloud[] = [];
  private bamboo: BambooStalk[] = [];
  private petals: DriftPetal[] = [];
  private sunMotes: SunMote[] = [];
  private steamWisps: SteamWisp[] = [];
  private fallingTwigs: FallingTwig[] = [];
  private dewDrops: DewDroplet[] = [];
  private mistClouds: MistCloud[] = [];
  private ringFlashes: RingFlash[] = [];
  private shearsFx: ShearsClipFx[] = [];

  // Keyboard refs
  private keySpace?: Phaser.Input.Keyboard.Key;
  private keyMist?: Phaser.Input.Keyboard.Key;
  private keySpecies?: Phaser.Input.Keyboard.Key;
  private keyEnter?: Phaser.Input.Keyboard.Key;
  private keyEsc?: Phaser.Input.Keyboard.Key;

  constructor() {
    super('BonsaiScene');
  }

  create(data?: BonsaiSceneData): void {
    this.cleanedUp = false;
    this.exiting = false;
    this.speciesOpen = false;
    this.resultOpen = false;
    this.speciesOverlay = null;
    this.resultOverlay = null;
    this.hudNodes = [];
    this.twigHits = [];
    this.speciesChips = [];
    this.elapsedSec = 0;
    this.snipCombo = 0;
    this.hoverTwigId = null;
    this.lastSnippedAngle = null;
    this.hintTimerSec = 10.5;
    this.hintDismissed = false;
    this.shearsBusyTimer = 0;
    this.misterHopTimer = 0;
    this.steamSpawnTimer = 0;
    this.petalSpawnTimer = 0;
    this.lastFinishSummary = null;
    this.previewTrophies = null;
    this.sessionSeed = (Math.floor(Date.now() % 100000) || 2026);

    this.clouds = [];
    this.bamboo = [];
    this.petals = [];
    this.sunMotes = [];
    this.steamWisps = [];
    this.fallingTwigs = [];
    this.dewDrops = [];
    this.mistClouds = [];
    this.ringFlashes = [];
    this.shearsFx = [];

    this.cameras.main.setBackgroundColor(0x2a1c1e);
    platform.setPresence(t(this.getLang(), 'bonsaiTitle'));
    sound.setRainAmbience(false);
    sound.playBgm('sakura');

    this.input.once('pointerdown', () => {
      sound.unlock();
      sound.playBgm('sakura');
    });

    const requestedSpecies =
      data?.speciesId && store.state.bonsai.ownedSpecies.includes(data.speciesId)
        ? data.speciesId
        : store.state.bonsai.selectedSpecies;

    // 1. Build serene shoji-screen cedar veranda & garden vista
    this.buildVerandaBackdrop();
    this.buildTrophyAlcoves();
    this.buildCedarTableAndProps();
    this.buildHeroBonsai();
    this.buildHud();
    this.seedAmbientLife();

    // 2. Start trimming session
    this.startNewSession(requestedSpecies, this.sessionSeed, false);

    // 3. Subtle morning color grading (safe no-op in Canvas fallback)
    if (store.state.settings.shadersEnabled) {
      this.postFx = attachAtmospherePostFX(this);
      updateAtmosphereUniforms(this.postFx, 'day', 0);
    }

    // 4. Achievement toast binding
    bindAchievementToast(
      this,
      (fn) => store.onAchievement(fn),
      () => store.state.settings.lang,
    );

    // 5. Keyboard bindings
    this.bindKeyboard();

    // 6. Store & portrait subscriptions
    this.unsubStore = store.subscribe(() => {
      if (this.cleanedUp || !this.sys.isActive()) return;
      this.refreshHud();
      this.syncMobileBridgeHud();
    });
    this.unsubPortrait = mobileBridge.onPortraitChange(() => {
      if (this.cleanedUp || !this.sys.isActive()) return;
      this.syncHudPortraitVisibility();
    });
    this.syncHudPortraitVisibility();

    // 7. Mobile Portrait Deck bridge + debug hooks
    this.registerMobileBridge();
    this.exposeDebugHooks();

    // 8. Optional direct drawer launch
    if (data?.openSpecies) {
      this.openSpeciesDrawer();
    }

    // 9. Crisp initial frame draw + Bayer enter wipe
    this.renderAnimatedBackdrop(0);
    this.renderTabletopProps();
    this.renderAura();
    this.renderTwigsAndBuds();
    this.renderFxLayer();
    playSceneEnterTransition(this, data?.__transStyle ?? 'bayer', 260);

    // 10. Clean teardown hooks
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.cleanup, this);
  }

  update(_time: number, deltaMs: number): void {
    if (this.cleanedUp || !this.sys.isActive()) return;
    const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    this.elapsedSec += dt;

    if (this.shearsBusyTimer > 0) this.shearsBusyTimer = Math.max(0, this.shearsBusyTimer - dt);
    if (this.misterHopTimer > 0) this.misterHopTimer = Math.max(0, this.misterHopTimer - dt);

    // Subtle idle breath on hero bonsai (keeps pot base firmly seated on tatami!)
    if (this.bonsaiSprite?.active && !this.tweens.isTweening(this.bonsaiSprite)) {
      const breath = Math.sin(this.elapsedSec * 1.45) * 0.012;
      this.bonsaiSprite.setScale(2 + breath * 0.6, 2 - breath);
    }

    this.stepAmbientAndParticles(dt);
    this.renderAnimatedBackdrop(dt);
    this.renderTabletopProps();
    this.renderAura();
    this.renderTwigsAndBuds();
    this.renderFxLayer();
    this.renderFinishButtonPulse();
    this.stepHintStrip(dt);
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private getLang(): Lang {
    return store.state.settings.lang;
  }

  private getSpeciesDef(id: BonsaiSpeciesId = this.session.speciesId): BonsaiSpeciesDef {
    return BONSAI_SPECIES_MAP[id] ?? BONSAI_SPECIES[0];
  }

  private getSpeciesDisplayName(def: BonsaiSpeciesDef, lang: Lang): string {
    return lang === 'vi' ? def.nameVi : def.name;
  }

  private isReadyToFinish(): boolean {
    return (
      !this.session.completed &&
      this.session.overgrownSnipped >= this.session.overgrownTotal &&
      this.session.mistCount >= this.session.targetMists
    );
  }

  private hasActiveOverlay(): boolean {
    return this.speciesOpen || this.resultOpen;
  }

  private makePanelFrame(
    x: number,
    y: number,
    w: number,
    h: number,
    frame: 0 | 1 | 2 = 0,
    fillHex = 0x3b2628,
    borderHex = 0x8c5a37,
  ): Phaser.GameObjects.GameObject {
    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      return makeNineSlicePanel(this, x, y, w, h, frame);
    }
    const g = this.add.graphics();
    drawWoodPanel(g, x, y, w, h, fillHex, borderHex, 0.98);
    return g;
  }

  private getActiveTrophies(): BonsaiSpeciesId[] {
    if (this.previewTrophies) {
      return this.previewTrophies.slice(0, MAX_BONSAI_TROPHIES);
    }
    return store.state.bonsai.savedTrophies.slice(0, MAX_BONSAI_TROPHIES);
  }

  private extractButtonText(btn: Phaser.GameObjects.Container): Phaser.GameObjects.BitmapText | null {
    for (const child of btn.list) {
      if (child instanceof Phaser.GameObjects.BitmapText) return child;
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // 1. Serene Shoji-Screen Cedar Veranda Backdrop
  // ---------------------------------------------------------------------------

  private ensureVerandaSkyTexture(): string {
    if (this.textures.exists(SKY_TEX_KEY)) return SKY_TEX_KEY;
    const tex = this.textures.createCanvas(SKY_TEX_KEY, OPEN_W, OPEN_H);
    if (!tex) return SKY_TEX_KEY;
    const ctx = tex.getContext();
    const img = ctx.createImageData(OPEN_W, OPEN_H);
    const data = img.data;
    const segCount = MORNING_SKY_STOPS.length - 1;

    for (let y = 0; y < OPEN_H; y++) {
      const ratio = Math.min(0.9999, Math.max(0, y / Math.max(1, OPEN_H - 1)));
      const scaled = ratio * segCount;
      const idx = Math.floor(scaled);
      const frac = scaled - idx;
      const c0 = MORNING_SKY_STOPS[idx];
      const c1 = MORNING_SKY_STOPS[Math.min(segCount, idx + 1)];

      for (let x = 0; x < OPEN_W; x++) {
        const threshold = (BAYER_4X4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
        const pick = frac > threshold ? c1 : c0;
        const p = (y * OPEN_W + x) * 4;
        data[p] = pick[0];
        data[p + 1] = pick[1];
        data[p + 2] = pick[2];
        data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle crisp cirrus streaks across upper morning sky
    ctx.fillStyle = 'rgba(255, 248, 224, 0.44)';
    const streaks: readonly [number, number, number, number][] = [
      [14, 24, 66, 2],
      [26, 26, 40, 2],
      [182, 18, 78, 2],
      [204, 20, 48, 2],
      [112, 42, 58, 2],
      [226, 52, 52, 2],
    ];
    for (const [sx, sy, sw, sh] of streaks) {
      ctx.fillRect(sx, sy, sw, sh);
    }

    // Concentric pixel sun disc in upper-left vista aligning with diagonal morning rays
    const sunX = 72;
    const sunY = 54;
    this.paintPixelDisc(ctx, sunX, sunY, 32, 'rgba(255, 248, 214, 0.16)');
    this.paintPixelDisc(ctx, sunX, sunY, 22, 'rgba(255, 249, 220, 0.30)');
    this.paintPixelDisc(ctx, sunX, sunY, 14, 'rgba(255, 251, 228, 0.58)');
    this.paintPixelDisc(ctx, sunX, sunY, 9, '#fffbe6');

    tex.refresh();
    return SKY_TEX_KEY;
  }

  private paintPixelDisc(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    fill: string,
  ): void {
    ctx.fillStyle = fill;
    const step = 2;
    for (let dy = -r; dy <= r; dy += step) {
      for (let dx = -r; dx <= r; dx += step) {
        if (dx * dx + dy * dy <= r * r) {
          ctx.fillRect(cx + dx, cy + dy, step, step);
        }
      }
    }
  }

  private buildVerandaBackdrop(): void {
    // Depth 0: Bayer-dithered peach-gold morning sky
    const skyKey = this.ensureVerandaSkyTexture();
    this.add.image(OPEN_LEFT, OPEN_TOP, skyKey).setOrigin(0, 0).setDepth(0);

    // Depth 1: Soft drifting morning clouds
    this.cloudsGfx = this.add.graphics().setDepth(1);

    // Depth 2: Misty teal distant hills, pagoda silhouette, valley mist & garden pond
    const hills = this.add.graphics().setDepth(2);

    // Far misty ridge (soft dusty sage-teal)
    for (let x = OPEN_LEFT; x < OPEN_LEFT + OPEN_W; x += 2) {
      const nx = (x - OPEN_LEFT) / OPEN_W;
      const ridgeY = Math.round(
        118 -
          Math.sin(nx * Math.PI * 1.18 + 0.25) * 18 -
          Math.sin(nx * Math.PI * 3.1 + 1.1) * 7 -
          Math.cos(nx * Math.PI * 5.2) * 2,
      );
      hills.fillStyle(0x9fc2bc, 1);
      hills.fillRect(x, ridgeY, 2, 2);
      hills.fillStyle(0x7ca6a3, 1);
      hills.fillRect(x, ridgeY + 2, 2, 194 - ridgeY);
    }

    // Ordered Bayer-dithered warm cream mist separating far & mid hills
    for (let y = 114; y < 142; y += 2) {
      const tBand = 1 - Math.abs((y - 127) / 15);
      for (let x = OPEN_LEFT; x < OPEN_LEFT + OPEN_W; x += 2) {
        const thresh = (BAYER_4X4[((y >> 1) & 3) * 4 + ((x >> 1) & 3)] + 0.5) / 16;
        if (tBand * 0.42 > thresh) {
          hills.fillStyle(0xf8ecd2, 0.55);
          hills.fillRect(x, y, 2, 2);
        }
      }
    }

    // Tiny tranquil distant wooden pagoda silhouette tucked on far left slope
    this.drawDistantPagoda(hills, 146, 117);

    // Mid misty teal hills (rich figure-ground contrast behind all 4 bonsai palettes!)
    for (let x = OPEN_LEFT; x < OPEN_LEFT + OPEN_W; x += 2) {
      const nx = (x - OPEN_LEFT) / OPEN_W;
      const ridgeY = Math.round(
        134 -
          Math.sin(nx * Math.PI * 1.7 + 2.0) * 13 -
          Math.cos(nx * Math.PI * 2.8 - 0.5) * 7,
      );
      hills.fillStyle(0x699a96, 1);
      hills.fillRect(x, ridgeY, 2, 2);
      hills.fillStyle(0x4c7c7d, 1);
      hills.fillRect(x, ridgeY + 2, 2, 194 - ridgeY);
    }

    // Second gentle teal valley haze right above garden treeline
    for (let y = 142; y < 162; y += 2) {
      const tBand = 1 - Math.abs((y - 152) / 11);
      for (let x = OPEN_LEFT; x < OPEN_LEFT + OPEN_W; x += 2) {
        const thresh = (BAYER_4X4[((y >> 1) & 3) * 4 + ((x >> 1) & 3)] + 0.5) / 16;
        if (tBand * 0.34 > thresh) {
          hills.fillStyle(0xdde8dc, 0.45);
          hills.fillRect(x, y, 2, 2);
        }
      }
    }

    // Low rounded garden shrubbery treeline framing the distant pond
    for (let x = OPEN_LEFT; x < OPEN_LEFT + OPEN_W; x += 2) {
      const nx = (x - OPEN_LEFT) / OPEN_W;
      const shrubY = Math.round(
        158 -
          Math.abs(Math.sin(nx * Math.PI * 7.5 + 0.4)) * 7 -
          Math.sin(nx * Math.PI * 2.0) * 3,
      );
      hills.fillStyle(0x457468, 1);
      hills.fillRect(x, shrubY, 2, 2);
      hills.fillStyle(0x315c59, 1);
      hills.fillRect(x, shrubY + 2, 2, 174 - shrubY);
    }

    // Tiny stone garden lantern (toro) silhouette on the right shore
    this.drawStoneLantern(hills, 332, 162);

    // Serene tranquil koi pond strip reflecting warm morning peach-teal sky
    hills.fillStyle(0x28545c, 1);
    hills.fillRect(OPEN_LEFT, 168, OPEN_W, 18);
    hills.fillStyle(0x37727c, 1);
    hills.fillRect(OPEN_LEFT, 170, OPEN_W, 12);
    hills.fillStyle(0x528f94, 0.65);
    hills.fillRect(OPEN_LEFT + 34, 173, 180, 5);
    // Warm sunlit stepping stones & mossy far bank rim
    hills.fillStyle(0x5c7d52, 1);
    hills.fillRect(OPEN_LEFT, 166, OPEN_W, 3);
    hills.fillStyle(0x7c9c64, 1);
    hills.fillRect(OPEN_LEFT + 18, 166, 62, 1);
    hills.fillRect(OPEN_LEFT + 190, 166, 86, 1);

    // Outer veranda wooden deck edge (engawa walkway below railing)
    hills.fillStyle(0x1e1722, 1);
    hills.fillRect(OPEN_LEFT, 184, OPEN_W, 1);
    hills.fillStyle(0x8e5d38, 1);
    hills.fillRect(OPEN_LEFT, 185, OPEN_W, 4);
    hills.fillStyle(0x6e4427, 1);
    hills.fillRect(OPEN_LEFT, 189, OPEN_W, 6);

    // Low olive garden bushes peeking along left/right veranda railing
    this.drawLowGardenShrub(hills, 108, 182, 24);
    this.drawLowGardenShrub(hills, 134, 184, 18);
    this.drawLowGardenShrub(hills, 344, 184, 19);
    this.drawLowGardenShrub(hills, 370, 182, 24);

    // Depth 3: Pond shimmer ripples (animated)
    this.pondGlintGfx = this.add.graphics().setDepth(3);

    // Depth 5: Swaying bamboo stalks left & right of open veranda
    this.bambooGfx = this.add.graphics().setDepth(5);
    this.bamboo = [
      { baseX: 102, baseY: 194, topY: 34, width: 4, swayAmp: 2.2, phase: 0.2, bodyHex: 0x3b7256, hiHex: 0x6cb07e, leafHex: 0x4b8a64, side: 1 },
      { baseX: 112, baseY: 194, topY: 36, width: 3, swayAmp: 3.0, phase: 1.4, bodyHex: 0x4a8764, hiHex: 0x86c792, leafHex: 0x5ca172, side: 1 },
      { baseX: 123, baseY: 194, topY: 50, width: 2, swayAmp: 3.6, phase: 2.6, bodyHex: 0x33624d, hiHex: 0x5c9b72, leafHex: 0x457d5d, side: 1 },
      { baseX: 356, baseY: 194, topY: 52, width: 2, swayAmp: 3.4, phase: 0.9, bodyHex: 0x33624d, hiHex: 0x5c9b72, leafHex: 0x457d5d, side: -1 },
      { baseX: 366, baseY: 194, topY: 36, width: 3, swayAmp: 2.8, phase: 2.1, bodyHex: 0x4a8764, hiHex: 0x86c792, leafHex: 0x5ca172, side: -1 },
      { baseX: 377, baseY: 194, topY: 34, width: 4, swayAmp: 2.1, phase: 3.3, bodyHex: 0x3b7256, hiHex: 0x6cb07e, leafHex: 0x4b8a64, side: -1 },
    ];

    // Depth 6: Distant drifting petals outside the veranda
    this.backPetalsGfx = this.add.graphics().setDepth(6);

    // Depth 10: Static Shoji-Screen Sliding Doors, Cedar Posts, Lintel & Railing
    const arch = this.add.graphics().setDepth(10);
    this.drawVerandaArchitecture(arch);

    // Depth 12: Hanging glass wind chime (furin) swaying in upper-right opening
    this.windChimeGfx = this.add.graphics().setDepth(12);

    // Depth 14: Soft warm diagonal morning sunlight rays & drifting dust motes
    this.sunRaysGfx = this.add.graphics().setDepth(14);
  }

  private drawDistantPagoda(g: Phaser.GameObjects.Graphics, cx: number, baseY: number): void {
    const col = 0x5b8282;
    const hi = 0x7ea5a1;
    // Spire
    g.fillStyle(col, 1);
    g.fillRect(cx, baseY - 24, 1, 6);
    // 3 tiered eaves
    const tiers = [
      { y: baseY - 18, w: 10 },
      { y: baseY - 12, w: 14 },
      { y: baseY - 6, w: 18 },
    ];
    for (const tier of tiers) {
      g.fillStyle(hi, 1);
      g.fillRect(cx - tier.w / 2, tier.y, tier.w, 1);
      g.fillStyle(col, 1);
      g.fillRect(cx - tier.w / 2 - 1, tier.y + 1, tier.w + 2, 2);
      g.fillRect(cx - tier.w / 2 + 3, tier.y + 3, tier.w - 6, 3);
    }
  }

  private drawStoneLantern(g: Phaser.GameObjects.Graphics, cx: number, baseY: number): void {
    g.fillStyle(0x2d4f4f, 1);
    g.fillRect(cx - 2, baseY - 2, 5, 6);
    g.fillRect(cx - 4, baseY - 6, 9, 2);
    g.fillRect(cx - 3, baseY - 11, 7, 5);
    g.fillRect(cx - 6, baseY - 13, 13, 2);
    g.fillRect(cx - 4, baseY - 15, 9, 2);
    g.fillRect(cx - 1, baseY - 17, 3, 2);
    // Tiny warm amber candlelight dot
    g.fillStyle(0xffe194, 0.85);
    g.fillRect(cx - 1, baseY - 10, 3, 3);
  }

  private drawLowGardenShrub(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number): void {
    g.fillStyle(0x1e1722, 0.55);
    g.fillCircle(cx, cy + 2, Math.round(r * 0.58));
    g.fillStyle(0x345e46, 1);
    g.fillCircle(cx, cy, Math.round(r * 0.55));
    g.fillCircle(cx - Math.round(r * 0.35), cy + 3, Math.round(r * 0.42));
    g.fillCircle(cx + Math.round(r * 0.35), cy + 3, Math.round(r * 0.4));
    g.fillStyle(0x4d8259, 1);
    g.fillCircle(cx - 2, cy - 3, Math.round(r * 0.36));
    g.fillStyle(0x76ab6e, 0.9);
    g.fillCircle(cx - 4, cy - 5, Math.round(r * 0.2));
  }

  private drawVerandaArchitecture(g: Phaser.GameObjects.Graphics): void {
    // Subtle outer engawa handrail peeking across bottom of opening (above tabletop)
    g.fillStyle(0x1e1722, 1);
    g.fillRect(92, 179, 296, 1);
    g.fillStyle(0x9a653c, 1);
    g.fillRect(92, 180, 296, 1);
    g.fillStyle(0x6e4327, 1);
    g.fillRect(92, 181, 296, 3);
    g.fillStyle(0x1e1722, 1);
    g.fillRect(92, 184, 296, 1);
    const balusters = [138, 176, 304, 342];
    for (const bx of balusters) {
      g.fillStyle(0x1e1722, 1);
      g.fillRect(bx - 2, 184, 5, 11);
      g.fillStyle(0x5c3b24, 1);
      g.fillRect(bx - 1, 184, 3, 11);
      g.fillStyle(0x7c5132, 1);
      g.fillRect(bx - 1, 184, 1, 10);
    }

    // Recessed partially-slid secondary shoji edges for authentic layered depth
    this.drawShojiDoor(g, 0, 34, 88, 160, 'left');
    this.drawShojiDoor(g, 392, 34, 88, 160, 'right');

    // Structural cedar side pillars framing the open vista
    this.drawCedarPillar(g, 87, 32, 9, 163);
    this.drawCedarPillar(g, 384, 32, 9, 163);

    // Subtle shadowed eave drop right beneath upper lintel
    g.fillStyle(0x1a121c, 0.24);
    g.fillRect(96, 35, 288, 4);
    g.fillStyle(0x1a121c, 0.12);
    g.fillRect(96, 39, 288, 3);

    // Warm upper cedar veranda header lintel (neatly backs the top HUD!)
    g.fillStyle(0x3a2219, 1);
    g.fillRect(0, 0, GAME_W, 28);
    g.fillStyle(0x4c2e20, 1);
    g.fillRect(0, 2, GAME_W, 24);
    // Subtle wood grain lines
    g.fillStyle(0x5c3926, 0.85);
    g.fillRect(0, 6, GAME_W, 1);
    g.fillRect(0, 14, GAME_W, 1);
    g.fillRect(0, 21, GAME_W, 1);
    // Carved main horizontal kamoi track beam (y=28..35)
    g.fillStyle(0x1e1722, 1);
    g.fillRect(0, 27, GAME_W, 1);
    g.fillStyle(0x9c673e, 1);
    g.fillRect(0, 28, GAME_W, 2);
    g.fillStyle(0x744729, 1);
    g.fillRect(0, 30, GAME_W, 4);
    g.fillStyle(0x1e1722, 1);
    g.fillRect(0, 34, GAME_W, 1);
    // Decorative brass studs along the cedar lintel above the pillars
    for (const px of [6, 91, 388, 472]) {
      g.fillStyle(0xe8bc4e, 1);
      g.fillRect(px, 30, 2, 2);
    }
  }

  private drawCedarPillar(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    g.fillStyle(0x1e1722, 1);
    g.fillRect(x, y, w, h);
    g.fillStyle(0x5c3b24, 1);
    g.fillRect(x + 1, y, w - 2, h);
    g.fillStyle(0x7e5232, 1);
    g.fillRect(x + 2, y, 2, h);
    g.fillStyle(0xa06b42, 0.75);
    g.fillRect(x + 2, y, 1, h);
    g.fillStyle(0x422819, 1);
    g.fillRect(x + w - 2, y, 1, h);
  }

  private drawShojiDoor(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    side: 'left' | 'right',
  ): void {
    const kickY = y + h - 38; // Lower cedar kickboard (koshi-ita)

    // Outer walnut door frame with crisp dark ink edge
    g.fillStyle(0x1e1722, 1);
    g.fillRect(x, y, w, h);
    g.fillStyle(0x5c3b24, 1);
    g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle(0x7d5233, 1);
    g.fillRect(x + 2, y + 1, w - 4, 1);

    // Cream washi rice paper backing (#f2e6cf) with soft vertical warmth shift
    const paperX = x + 4;
    const paperY = y + 4;
    const paperW = w - 8;
    const paperH = kickY - paperY - 2;
    g.fillStyle(0xf2e6cf, 1);
    g.fillRect(paperX, paperY, paperW, paperH);
    // Warm sunlit upper glow on paper
    g.fillStyle(0xf9f0dc, 0.72);
    g.fillRect(paperX, paperY, paperW, Math.round(paperH * 0.45));
    // Soft warm parchment shade near lower half
    g.fillStyle(0xe6d6b8, 0.65);
    g.fillRect(paperX, paperY + Math.round(paperH * 0.72), paperW, Math.round(paperH * 0.28));

    // Faint projected outside bamboo silhouettes glowing through sunlit rice paper!
    g.fillStyle(0x9d9c82, 0.16);
    if (side === 'left') {
      g.fillRect(paperX + 12, paperY + 2, 3, paperH - 4);
      g.fillRect(paperX + 28, paperY + 12, 2, paperH - 14);
      g.fillTriangle(paperX + 15, paperY + 34, paperX + 34, paperY + 26, paperX + 26, paperY + 38);
      g.fillTriangle(paperX + 12, paperY + 86, paperX + 30, paperY + 78, paperX + 24, paperY + 90);
      g.fillTriangle(paperX + 30, paperY + 62, paperX + 52, paperY + 56, paperX + 42, paperY + 66);
    } else {
      g.fillRect(paperX + paperW - 18, paperY + 2, 3, paperH - 4);
      g.fillRect(paperX + paperW - 32, paperY + 18, 2, paperH - 20);
      g.fillTriangle(paperX + paperW - 18, paperY + 38, paperX + paperW - 38, paperY + 30, paperX + paperW - 30, paperY + 42);
      g.fillTriangle(paperX + paperW - 20, paperY + 88, paperX + paperW - 44, paperY + 80, paperX + paperW - 34, paperY + 92);
    }

    // Subtle delicate paper fibers
    g.fillStyle(0xfff9eb, 0.45);
    for (let fy = paperY + 6; fy < paperY + paperH - 4; fy += 11) {
      const fx = paperX + ((fy * 19 + (side === 'left' ? 5 : 17)) % Math.max(8, paperW - 10));
      g.fillRect(fx, fy, 6, 1);
    }

    // Soft warm diagonal morning sunlight stripe across the cream shoji paper
    g.fillStyle(0xfff8de, 0.32);
    if (side === 'left') {
      g.fillTriangle(paperX, paperY, paperX + paperW, paperY, paperX + paperW, paperY + 54);
      g.fillTriangle(paperX, paperY + 16, paperX + paperW, paperY + 68, paperX + paperW, paperY + 94);
    } else {
      g.fillTriangle(paperX, paperY + 24, paperX + paperW, paperY + 66, paperX, paperY + 74);
    }

    // Crisp dark walnut (#5c3b24) kumiko lattice grid
    const cols = 3;
    const rows = 5;
    for (let c = 1; c < cols; c++) {
      const lx = Math.round(paperX + (paperW * c) / cols);
      g.fillStyle(0x3a2316, 0.35);
      g.fillRect(lx + 2, paperY, 1, paperH);
      g.fillStyle(0x5c3b24, 1);
      g.fillRect(lx, paperY, 2, paperH);
      g.fillStyle(0x7d5233, 0.7);
      g.fillRect(lx, paperY, 1, paperH);
    }
    for (let r = 1; r < rows; r++) {
      const ly = Math.round(paperY + (paperH * r) / rows);
      g.fillStyle(0x3a2316, 0.28);
      g.fillRect(paperX, ly + 2, paperW, 1);
      g.fillStyle(0x5c3b24, 1);
      g.fillRect(paperX, ly, paperW, 2);
      g.fillStyle(0x8a5b38, 0.65);
      g.fillRect(paperX, ly, paperW, 1);
    }

    // Inner outline around rice paper recess
    g.lineStyle(1, 0x3b2316, 0.9);
    g.strokeRect(paperX - 0.5, paperY - 0.5, paperW + 1, paperH + 1);

    // Lower cedar kickboard panel (koshi-ita)
    g.fillStyle(0x1e1722, 1);
    g.fillRect(x + 2, kickY - 1, w - 4, 1);
    g.fillStyle(0x7c4e2e, 1);
    g.fillRect(x + 3, kickY, w - 6, h - (kickY - y) - 3);
    g.fillStyle(0x9a663e, 1);
    g.fillRect(x + 3, kickY, w - 6, 2);
    // Horizontal cedar plank lines
    for (let py = kickY + 8; py < y + h - 4; py += 9) {
      g.fillStyle(0x56331e, 1);
      g.fillRect(x + 4, py, w - 8, 1);
      g.fillStyle(0x8e5c37, 0.7);
      g.fillRect(x + 4, py + 1, w - 8, 1);
    }

    // Recessed bronze oval finger-pull (hikite) near sliding inner stile
    const pullX = side === 'left' ? x + w - 12 : x + 12;
    const pullY = kickY - 12;
    g.fillStyle(0x1e1722, 1);
    g.fillCircle(pullX, pullY, 4);
    g.fillStyle(0xc89a42, 1);
    g.fillCircle(pullX, pullY, 3);
    g.fillStyle(0x4c3024, 1);
    g.fillCircle(pullX, pullY, 2);
    g.fillStyle(0xf5d678, 0.9);
    g.fillRect(pullX - 1, pullY - 2, 1, 1);
  }

  // ---------------------------------------------------------------------------
  // 2. Miniature Alcove Trophy Shelf (up to 3 savedTrophies @ scale 0.72)
  // ---------------------------------------------------------------------------

  private buildTrophyAlcoves(): void {
    this.trophyContainer = this.add.container(0, 0).setDepth(13);
    this.refreshTrophyAlcoves();
  }

  private refreshTrophyAlcoves(): void {
    if (!this.trophyContainer?.active) return;
    this.trophyContainer.removeAll(true);

    const lang = this.getLang();
    const trophies = this.getActiveTrophies();
    const hasThird = trophies.length >= 3;

    // Symmetric upper-left & upper-right alcove niches; 3rd bracket appears on lower-left when 3 saved!
    const slots: Array<{ cx: number; shelfY: number; boxX: number; boxY: number; idx: number }> = [
      { cx: 44, shelfY: 96, boxX: 11, boxY: 50, idx: 0 },
      { cx: 436, shelfY: 96, boxX: 403, boxY: 50, idx: 1 },
    ];
    if (hasThird) {
      slots.push({ cx: 44, shelfY: 147, boxX: 11, boxY: 108, idx: 2 });
    }

    const g = this.add.graphics();
    this.trophyContainer.add(g);

    for (const slot of slots) {
      const boxW = 66;
      const boxH = slot.idx === 2 ? 43 : 50;
      const speciesId = trophies[slot.idx];

      // Subtle soft drop shadow onto the sunlit shoji door
      g.fillStyle(0x281814, 0.28);
      g.fillRect(slot.boxX + 2, slot.boxY + 2, boxW, boxH);

      // Dark-outlined carved walnut alcove niche
      g.fillStyle(0x1e1722, 1);
      g.fillRect(slot.boxX, slot.boxY, boxW, boxH);
      g.fillStyle(0x6e4429, 1);
      g.fillRect(slot.boxX + 1, slot.boxY + 1, boxW - 2, boxH - 2);
      g.fillStyle(0x9a663e, 1);
      g.fillRect(slot.boxX + 2, slot.boxY + 1, boxW - 4, 1);

      // Recessed warm plaster/wood backing inside niche
      g.fillStyle(0x3a2726, 1);
      g.fillRect(slot.boxX + 4, slot.boxY + 4, boxW - 8, boxH - 9);
      g.fillStyle(0x4b3430, 1);
      g.fillRect(slot.boxX + 5, slot.boxY + 5, boxW - 10, boxH - 12);

      // Soft warm concentric sunlit disc backing each miniature trophy
      if (speciesId) {
        const def = BONSAI_SPECIES_MAP[speciesId];
        g.fillStyle(def.blossomColor, 0.12);
        g.fillCircle(slot.cx, slot.shelfY - 16, 18);
        g.fillStyle(0xfff2cc, 0.14);
        g.fillCircle(slot.cx, slot.shelfY - 16, 12);
      } else {
        g.fillStyle(0xfff0cc, 0.07);
        g.fillCircle(slot.cx, slot.shelfY - 15, 13);
      }

      // Carved horizontal cedar display shelf ledge
      g.fillStyle(0x1e1722, 1);
      g.fillRect(slot.boxX - 2, slot.shelfY - 1, boxW + 4, 6);
      g.fillStyle(0xb67a47, 1);
      g.fillRect(slot.boxX - 1, slot.shelfY, boxW + 2, 2);
      g.fillStyle(0x7c4c2a, 1);
      g.fillRect(slot.boxX - 1, slot.shelfY + 2, boxW + 2, 2);
      // Tiny brass corner pins
      g.fillStyle(0xf0c450, 1);
      g.fillRect(slot.boxX + 2, slot.boxY + 2, 1, 1);
      g.fillRect(slot.boxX + boxW - 3, slot.boxY + 2, 1, 1);

      if (speciesId && this.textures.exists('bonsai_sheet')) {
        const def = BONSAI_SPECIES_MAP[speciesId];
        // Tiny grounded contact shadow on shelf
        g.fillStyle(0x160e18, 0.52);
        g.fillEllipse(slot.cx, slot.shelfY, 24, 4);

        const mini = this.add
          .image(slot.cx, slot.shelfY, 'bonsai_sheet', def.frame)
          .setOrigin(0.5, BONSAI_ORIGIN_Y)
          .setScale(0.72);
        this.trophyContainer.add(mini);

        // Interactive click toast identifying this Cottage Trophy Shelf pot
        const hit = this.add
          .rectangle(slot.cx, slot.shelfY - 16, 48, 36, 0x000000, 0)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => {
          if (this.hasActiveOverlay()) return;
          sound.unlock();
          sound.uiClick();
          const label =
            lang === 'vi'
              ? `${def.nameVi} • Kệ Nhà Mèo!`
              : `${def.name} • Cottage Shelf!`;
          spawnFloatingText(this, slot.cx + (slot.cx < 100 ? 34 : -34), slot.shelfY - 22, label, '#ffe9a8', 9, 16, 950);
        });
        this.trophyContainer.add(hit);
      } else {
        // Charming empty alcove zen ornament (tiny incense bowl on left, stacked pebbles on right)
        g.fillStyle(0x160e18, 0.42);
        g.fillEllipse(slot.cx, slot.shelfY, 16, 3);
        if (slot.idx === 0) {
          g.fillStyle(0x1e1722, 1);
          g.fillRect(slot.cx - 6, slot.shelfY - 6, 12, 6);
          g.fillStyle(0x6e8c78, 1);
          g.fillRect(slot.cx - 5, slot.shelfY - 5, 10, 4);
          g.fillStyle(0x9ab8a2, 1);
          g.fillRect(slot.cx - 4, slot.shelfY - 5, 4, 1);
          g.fillStyle(0xd9a85c, 1);
          g.fillRect(slot.cx, slot.shelfY - 11, 1, 6);
          g.fillStyle(0xffc966, 1);
          g.fillRect(slot.cx, slot.shelfY - 12, 1, 1);
        } else {
          // Mini zen stone cairn
          g.fillStyle(0x1e1722, 1);
          g.fillEllipse(slot.cx, slot.shelfY - 2, 12, 5);
          g.fillStyle(0x7c868a, 1);
          g.fillEllipse(slot.cx, slot.shelfY - 2, 10, 3);
          g.fillStyle(0x1e1722, 1);
          g.fillEllipse(slot.cx + 1, slot.shelfY - 6, 9, 4);
          g.fillStyle(0x99a4a6, 1);
          g.fillEllipse(slot.cx + 1, slot.shelfY - 6, 7, 2);
          g.fillStyle(0xbec6c4, 1);
          g.fillCircle(slot.cx, slot.shelfY - 9, 2);
        }
      }
    }

    // Crisp compact wooden shelf nameplate under the upper-left alcove
    const shelfCount = trophies.length;
    const plaqueText =
      lang === 'vi'
        ? `KỆ ${shelfCount}/${MAX_BONSAI_TROPHIES}`
        : `SHELF ${shelfCount}/${MAX_BONSAI_TROPHIES}`;
    g.fillStyle(0x1e1722, 1);
    g.fillRect(15, 36, 58, 13);
    g.fillStyle(0x4b2e22, 1);
    g.fillRect(16, 37, 56, 11);
    g.fillStyle(0xb57c49, 0.8);
    g.fillRect(16, 37, 56, 1);
    const leftPlaque = makePixelText(this, 44, 42, plaqueText, {
      font: 'pixel_sm_outline',
      size: 13,
      color: shelfCount > 0 ? '#ffe48f' : '#d8c8b0',
      originX: 0.5,
      originY: 0.5,
    });
    fitPixelText(leftPlaque, 54);
    this.trophyContainer.add(leftPlaque);

    // Matching right plaque showing Cottage Shelf trophy badge
    const rightLabel = lang === 'vi' ? 'NHÀ MÈO' : 'TROPHY';
    g.fillStyle(0x1e1722, 1);
    g.fillRect(407, 36, 58, 13);
    g.fillStyle(0x4b2e22, 1);
    g.fillRect(408, 37, 56, 11);
    g.fillStyle(0xb57c49, 0.8);
    g.fillRect(408, 37, 56, 1);
    const rightPlaque = makePixelText(this, 436, 42, rightLabel, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#e8d7bc',
      originX: 0.5,
      originY: 0.5,
    });
    fitPixelText(rightPlaque, 54);
    this.trophyContainer.add(rightPlaque);
  }

  // ---------------------------------------------------------------------------
  // 3. Foreground Carved Cedar Display Table, Tatami Mat, Tea Cup & Shears Tray
  // ---------------------------------------------------------------------------

  private buildCedarTableAndProps(): void {
    const tbl = this.add.graphics().setDepth(20);

    // Crisp dark ink top edge outline
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillRect(0, TABLE_Y, GAME_W, 2);

    // Sunlit bevel highlight across front cedar slab top
    tbl.fillStyle(0xcf935a, 1);
    tbl.fillRect(0, TABLE_Y + 2, GAME_W, 2);

    // Horizontal warm cedar plank bands (y=198..232)
    tbl.fillStyle(0x9b6339, 1);
    tbl.fillRect(0, TABLE_Y + 4, GAME_W, 10);
    tbl.fillStyle(0x88542f, 1);
    tbl.fillRect(0, TABLE_Y + 14, GAME_W, 11);
    tbl.fillStyle(0x764726, 1);
    tbl.fillRect(0, TABLE_Y + 25, GAME_W, 11);

    // Fine plank seams & sunlit top highlight strokes
    for (const sy of [TABLE_Y + 13, TABLE_Y + 24]) {
      tbl.fillStyle(0x522e19, 0.85);
      tbl.fillRect(0, sy, GAME_W, 1);
      tbl.fillStyle(0xb37846, 0.55);
      tbl.fillRect(0, sy + 1, GAME_W, 1);
    }

    // Subtle cedar grain streaks & tiny warm wood knots
    const grain: readonly [number, number, number][] = [
      [18, 200, 46], [84, 206, 32], [352, 200, 56], [420, 208, 44],
      [24, 218, 52], [116, 222, 22], [344, 226, 48], [412, 220, 46],
      [48, 228, 60], [392, 214, 34],
    ];
    for (const [gx, gy, gw] of grain) {
      tbl.fillStyle(0x64391e, 0.42);
      tbl.fillRect(gx, gy, gw, 1);
      tbl.fillStyle(0xba7e4b, 0.25);
      tbl.fillRect(gx + 3, gy - 1, Math.max(8, gw - 10), 1);
    }

    // Diagonal warm morning sun-pool across the center-right tabletop
    tbl.fillStyle(0xffeec2, 0.14);
    tbl.fillTriangle(164, TABLE_Y + 2, 344, TABLE_Y + 2, 398, APRON_Y);
    tbl.fillTriangle(164, TABLE_Y + 2, 240, APRON_Y, 398, APRON_Y);

    // Carved front cedar table lip & deep walnut apron (y=232..270)
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillRect(0, APRON_Y - 1, GAME_W, 2);
    tbl.fillStyle(0xb67b48, 1);
    tbl.fillRect(0, APRON_Y + 1, GAME_W, 2);
    tbl.fillStyle(0x663a21, 1);
    tbl.fillRect(0, APRON_Y + 3, GAME_W, 4);
    tbl.fillStyle(0x221314, 1);
    tbl.fillRect(0, APRON_Y + 7, GAME_W, 2);
    tbl.fillStyle(0x41241a, 1);
    tbl.fillRect(0, APRON_Y + 9, GAME_W, GAME_H - (APRON_Y + 9));
    // Recessed carved panel molding on apron
    tbl.fillStyle(0x321b15, 1);
    tbl.fillRect(10, APRON_Y + 12, GAME_W - 20, GAME_H - (APRON_Y + 16));
    tbl.lineStyle(1, 0x6b4027, 0.75);
    tbl.strokeRect(10.5, APRON_Y + 12.5, GAME_W - 21, GAME_H - (APRON_Y + 17));
    // Corner brass ornaments on apron
    for (const bx of [14, 463]) {
      tbl.fillStyle(0xe8bc4e, 1);
      tbl.fillRect(bx, APRON_Y + 15, 3, 2);
      tbl.fillRect(bx, GAME_H - 7, 3, 2);
    }

    // Centered dark-outlined woven tatami runner mat (x=140..340, y=197..228)
    const matX = 140;
    const matY = 197;
    const matW = 200;
    const matH = 30;
    // Soft table shadow under runner
    tbl.fillStyle(0x24130f, 0.45);
    tbl.fillRect(matX + 2, matY + 2, matW, matH);
    // Crisp dark ink outline
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillRect(matX, matY, matW, matH);
    // Deep indigo brocade side borders (heri)
    tbl.fillStyle(0x294254, 1);
    tbl.fillRect(matX + 1, matY + 1, 11, matH - 2);
    tbl.fillRect(matX + matW - 12, matY + 1, 11, matH - 2);
    tbl.fillStyle(0x3d6075, 1);
    tbl.fillRect(matX + 1, matY + 1, 11, 2);
    tbl.fillRect(matX + matW - 12, matY + 1, 11, 2);
    // Tiny woven gold diamond dots along brocade borders
    tbl.fillStyle(0xdcb255, 0.9);
    for (let dy = matY + 5; dy < matY + matH - 4; dy += 5) {
      tbl.fillRect(matX + 6, dy, 2, 2);
      tbl.fillRect(matX + matW - 8, dy, 2, 2);
    }
    // Warm sage-straw tatami surface
    const innerX = matX + 12;
    const innerW = matW - 24;
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillRect(innerX - 1, matY + 1, 1, matH - 2);
    tbl.fillRect(innerX + innerW, matY + 1, 1, matH - 2);
    tbl.fillStyle(0xcac089, 1);
    tbl.fillRect(innerX, matY + 1, innerW, matH - 2);
    // Woven rush horizontal texture lines
    for (let ry = matY + 2; ry < matY + matH - 1; ry += 2) {
      tbl.fillStyle(ry % 4 === 0 ? 0xb8ab72 : 0xd6cd9a, 0.85);
      tbl.fillRect(innerX, ry, innerW, 1);
    }
    // Delicate vertical weave tick marks
    tbl.fillStyle(0xaba06a, 0.4);
    for (let rx = innerX + 8; rx < innerX + innerW - 4; rx += 12) {
      tbl.fillRect(rx, matY + 2, 1, matH - 4);
    }
    // Sunlit inner rim highlight
    tbl.fillStyle(0xfff5d6, 0.25);
    tbl.fillRect(innerX, matY + 1, innerW, 2);

    // Cute folded linen cloth & miniature ceramic pebble cat left of the teacup
    tbl.fillStyle(0x24130f, 0.35);
    tbl.fillRect(58, 211, 28, 13);
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillRect(56, 209, 28, 13);
    tbl.fillStyle(0xe8dec5, 1);
    tbl.fillRect(57, 210, 26, 11);
    tbl.fillStyle(0xcfbea0, 1);
    tbl.fillRect(57, 218, 26, 3);
    tbl.fillStyle(0xd99672, 0.7);
    tbl.fillRect(60, 210, 2, 11);
    // Tiny ceramic white kitten rest (8px charming accent!)
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillCircle(72, 213, 4);
    tbl.fillRect(69, 207, 2, 3);
    tbl.fillRect(74, 207, 2, 3);
    tbl.fillStyle(0xfff7e6, 1);
    tbl.fillCircle(72, 213, 3);
    tbl.fillRect(70, 208, 1, 2);
    tbl.fillRect(74, 208, 1, 2);
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillRect(70, 212, 1, 1);
    tbl.fillRect(73, 212, 1, 1);
    tbl.fillStyle(0xf28fa3, 1);
    tbl.fillRect(71, 214, 2, 1);

    // Steaming ceramic yunomi tea cup on round cedar coaster (left side)
    tbl.fillStyle(0x20110d, 0.45);
    tbl.fillEllipse(TEACUP_X + 1, TEACUP_Y + 9, 24, 7);
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillEllipse(TEACUP_X, TEACUP_Y + 7, 23, 7);
    tbl.fillStyle(0x5c3722, 1);
    tbl.fillEllipse(TEACUP_X, TEACUP_Y + 7, 21, 5);
    tbl.fillStyle(0x8c5a37, 1);
    tbl.fillEllipse(TEACUP_X, TEACUP_Y + 6, 17, 3);
    // Cup stoneware body
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillRect(TEACUP_X - 7, TEACUP_Y - 5, 14, 12);
    tbl.fillEllipse(TEACUP_X, TEACUP_Y + 6, 12, 4);
    tbl.fillStyle(0x4d6e5d, 1);
    tbl.fillRect(TEACUP_X - 6, TEACUP_Y - 4, 12, 10);
    tbl.fillStyle(0x6d967e, 1);
    tbl.fillRect(TEACUP_X - 5, TEACUP_Y - 4, 8, 9);
    tbl.fillStyle(0x9fc4aa, 1);
    tbl.fillRect(TEACUP_X - 4, TEACUP_Y - 3, 2, 7);
    // Subtle stoneware clay band at bottom
    tbl.fillStyle(0x8c7058, 1);
    tbl.fillRect(TEACUP_X - 6, TEACUP_Y + 4, 12, 2);
    // Cup rim + warm jade matcha tea surface
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillEllipse(TEACUP_X, TEACUP_Y - 5, 14, 5);
    tbl.fillStyle(0xd9ceb8, 1);
    tbl.fillEllipse(TEACUP_X, TEACUP_Y - 5, 12, 4);
    tbl.fillStyle(0x80b55e, 1);
    tbl.fillEllipse(TEACUP_X, TEACUP_Y - 5, 10, 3);
    tbl.fillStyle(0xb6e08b, 1);
    tbl.fillRect(TEACUP_X - 3, TEACUP_Y - 6, 4, 1);

    // Wooden pruning tray (right side, static base; shears + mister drawn in tabletopDynamicGfx)
    const trX = TRAY_CX - 30;
    const trY = TRAY_CY - 10;
    const trW = 60;
    const trH = 21;
    tbl.fillStyle(0x20110d, 0.45);
    tbl.fillRect(trX + 2, trY + 2, trW, trH);
    tbl.fillStyle(0x1e1722, 1);
    tbl.fillRect(trX, trY, trW, trH);
    tbl.fillStyle(0x6e4327, 1);
    tbl.fillRect(trX + 1, trY + 1, trW - 2, trH - 2);
    tbl.fillStyle(0xa06b42, 1);
    tbl.fillRect(trX + 2, trY + 1, trW - 4, 1);
    tbl.fillStyle(0x3f2518, 1);
    tbl.fillRect(trX + 3, trY + 3, trW - 6, trH - 6);
    // Inner cream linen rest pad
    tbl.fillStyle(0xe5dac2, 1);
    tbl.fillRect(trX + 5, trY + 5, trW - 10, trH - 10);
    tbl.fillStyle(0xd1c3a6, 1);
    tbl.fillRect(trX + 5, trY + trH - 7, trW - 10, 2);

    // Dynamic tabletop props (shears in tray, hopping brass water mister bottle)
    this.tabletopDynamicGfx = this.add.graphics().setDepth(21);

    // Clickable teacup Easter egg (cozy purr/sip toast!)
    const cupHit = this.add
      .rectangle(TEACUP_X, TEACUP_Y, 26, 22, 0x000000, 0)
      .setDepth(22)
      .setInteractive({ useHandCursor: true });
    cupHit.on('pointerdown', () => {
      if (this.hasActiveOverlay()) return;
      sound.unlock();
      sound.uiClick();
      for (let i = 0; i < 4; i++) {
        this.spawnSteamWisp(TEACUP_X + (Math.random() - 0.5) * 6, TEACUP_Y - 7);
      }
      const msg = this.getLang() === 'vi' ? 'Trà xanh ấm quá ♥' : 'Warm matcha sip ♥';
      spawnFloatingText(this, TEACUP_X, TEACUP_Y - 15, msg, '#c8f5b8', 9, 18, 860);
    });

    // Clickable pruning tray shears -> snips next overgrown twig!
    const trayHit = this.add
      .rectangle(TRAY_CX, TRAY_CY, 60, 22, 0x000000, 0)
      .setDepth(22)
      .setInteractive({ useHandCursor: true });
    trayHit.on('pointerdown', () => {
      if (this.hasActiveOverlay()) return;
      sound.unlock();
      this.snipNextOvergrown();
    });

    // Clickable brass water mister bottle -> sprays dew mist!
    const misterHit = this.add
      .rectangle(MISTER_X, MISTER_Y - 2, 22, 26, 0x000000, 0)
      .setDepth(22)
      .setInteractive({ useHandCursor: true });
    misterHit.on('pointerdown', () => {
      if (this.hasActiveOverlay()) return;
      sound.unlock();
      this.triggerMist();
    });
  }

  private renderTabletopProps(): void {
    const g = this.tabletopDynamicGfx;
    g.clear();

    // Tiny bonsai shears (hasami) resting inside the wooden tray (lifted briefly during snip!)
    if (this.shearsBusyTimer <= 0.02) {
      const sx = TRAY_CX;
      const sy = TRAY_CY;
      // Soft drop shadow on linen pad
      g.fillStyle(0x9a8c72, 0.55);
      g.fillRect(sx - 16, sy + 1, 32, 3);
      // Butterfly dark-iron loop handles (left side)
      g.lineStyle(1, 0x1e1722, 1);
      g.fillStyle(0x433544, 1);
      g.strokeEllipse(sx - 11, sy - 2, 10, 5);
      g.strokeEllipse(sx - 11, sy + 2, 10, 5);
      g.fillStyle(0x2f2532, 1);
      g.fillRect(sx - 7, sy - 1, 6, 3);
      // Crisp silver steel blades (right side)
      g.fillStyle(0x1e1722, 1);
      g.fillTriangle(sx - 2, sy - 3, sx + 17, sy - 1, sx - 2, sy + 3);
      g.fillStyle(0xc8d4e0, 1);
      g.fillTriangle(sx - 1, sy - 2, sx + 15, sy - 1, sx - 1, sy + 1);
      g.fillStyle(0x90a0b4, 1);
      g.fillRect(sx, sy + 1, 10, 1);
      g.fillStyle(0xf2f7fc, 1);
      g.fillRect(sx + 1, sy - 1, 10, 1);
      // Tiny brass pivot pin
      g.fillStyle(0xf2c650, 1);
      g.fillRect(sx - 1, sy - 1, 2, 2);
    }

    // Tiny sage-glass & brass water mister bottle beside the tray
    const hopOffset =
      this.misterHopTimer > 0
        ? Math.round(Math.sin((this.misterHopTimer / 0.28) * Math.PI) * 5)
        : 0;
    const mx = MISTER_X;
    const my = MISTER_Y - hopOffset;
    const hasMistLeft = this.session && this.session.mistCount < this.session.targetMists && !this.session.completed;

    // Grounded contact shadow on table
    g.fillStyle(0x20110d, 0.45);
    g.fillEllipse(MISTER_X + 1, MISTER_Y + 9, 16 - hopOffset * 0.5, 5);

    // Subtle inviting shimmer ring when all twigs trimmed & mist remains
    if (
      this.session &&
      this.session.overgrownSnipped >= this.session.overgrownTotal &&
      hasMistLeft
    ) {
      const pulse = 0.4 + 0.35 * Math.sin(this.elapsedSec * 5.2);
      g.lineStyle(1, 0x8ef2ff, pulse);
      g.strokeCircle(mx, my + 1, 11);
    }

    // Bottle glass body
    g.fillStyle(0x1e1722, 1);
    g.fillRect(mx - 6, my - 2, 12, 11);
    g.fillRect(mx - 4, my - 5, 8, 3);
    g.fillStyle(0x52a6b2, 1);
    g.fillRect(mx - 5, my - 1, 10, 9);
    g.fillStyle(0x88dce6, 1);
    g.fillRect(mx - 4, my, 5, 7);
    g.fillStyle(0xdcfbff, 1);
    g.fillRect(mx - 3, my + 1, 2, 5);
    // Water fill level reflecting remaining mists
    const remainFrac = this.session
      ? Math.max(0.15, (this.session.targetMists - this.session.mistCount) / this.session.targetMists)
      : 1;
    const emptyH = Math.round((1 - remainFrac) * 6);
    if (emptyH > 0) {
      g.fillStyle(0xdcf5f7, 0.65);
      g.fillRect(mx - 5, my - 1, 10, emptyH);
    }
    // Brass neck & spray nozzle
    g.fillStyle(0xb5812a, 1);
    g.fillRect(mx - 3, my - 4, 6, 3);
    g.fillStyle(0x1e1722, 1);
    g.fillRect(mx - 7, my - 9, 11, 4);
    g.fillStyle(0xf0c450, 1);
    g.fillRect(mx - 6, my - 8, 9, 2);
    g.fillStyle(0xffe99c, 1);
    g.fillRect(mx - 5, my - 8, 4, 1);
    // Trigger lever
    g.fillStyle(0x1e1722, 1);
    g.fillRect(mx + 2, my - 6, 3, 2);
  }

  // ---------------------------------------------------------------------------
  // 4. Hero Sculptural Bonsai (bonsai_sheet, 48x48 -> exact integer 2x = 96x96)
  // ---------------------------------------------------------------------------

  private buildHeroBonsai(): void {
    // Depth 28: Soft sunlit concentric fillCircle aura (zero fillRect halos!)
    this.auraGfx = this.add.graphics().setDepth(28);

    // Depth 29: Crisp dark contact shadow sitting flush under pot feet on tatami
    this.bonsaiShadow = this.add.graphics().setDepth(29);
    this.bonsaiShadow.fillStyle(0x1a121e, 0.24);
    this.bonsaiShadow.fillEllipse(BONSAI_X + 1, BONSAI_Y + 1, 74, 13);
    this.bonsaiShadow.fillStyle(0x160e1c, 0.44);
    this.bonsaiShadow.fillEllipse(BONSAI_X, BONSAI_Y, 62, 8);
    this.bonsaiShadow.fillStyle(0x120a16, 0.52);
    this.bonsaiShadow.fillEllipse(BONSAI_X, BONSAI_Y, 48, 4);

    // Depth 30: Hero bonsai sprite scaled exact integer 2x = 96x96
    const def = BONSAI_SPECIES_MAP[store.state.bonsai.selectedSpecies] ?? BONSAI_SPECIES[0];
    this.bonsaiSprite = this.add
      .image(BONSAI_X, BONSAI_Y, 'bonsai_sheet', def.frame)
      .setOrigin(0.5, BONSAI_ORIGIN_Y)
      .setScale(2)
      .setDepth(30);

    // Depth 34: Interactive twigs & blossom buds rendered crisply over canopy
    this.twigsGfx = this.add.graphics().setDepth(34);

    // Depth 42: Live FX (mist cloud, dew spray, falling twigs/leaves, steam, shears clip)
    this.fxGfx = this.add.graphics().setDepth(42);
  }

  private renderAura(): void {
    const g = this.auraGfx;
    g.clear();
    if (!this.session) return;

    const def = this.getSpeciesDef();
    const frac = Math.max(0, Math.min(1, this.session.harmonyScore / 100));
    const breath = Math.sin(this.elapsedSec * 1.9) * 2.5;
    const ready = this.isReadyToFinish();

    // Soft concentric sunlit fillCircle aura brightening as harmony climbs toward 100%
    const rBase = 36 + frac * 26 + breath;
    g.fillStyle(0xfff4d4, 0.04 + frac * 0.09);
    g.fillCircle(CANOPY_CX, CANOPY_CY - 2, Math.round(rBase * 1.24));
    g.fillStyle(def.blossomColor, 0.03 + frac * 0.09);
    g.fillCircle(CANOPY_CX, CANOPY_CY - 2, Math.round(rBase));
    g.fillStyle(0xfff7dc, 0.05 + frac * 0.12);
    g.fillCircle(CANOPY_CX, CANOPY_CY - 4, Math.round(rBase * 0.72));
    g.fillStyle(0xffffff, 0.03 + frac * 0.08);
    g.fillCircle(CANOPY_CX, CANOPY_CY - 6, Math.round(rBase * 0.44));

    if (ready || this.session.completed) {
      // Gentle rotating dotted golden halo celebrating complete Zen harmony
      const haloR = 58 + Math.sin(this.elapsedSec * 2.6) * 2;
      const dots = 16;
      const spin = this.elapsedSec * 0.35;
      for (let i = 0; i < dots; i++) {
        const a = spin + (i / dots) * Math.PI * 2;
        const dx = Math.round(CANOPY_CX + Math.cos(a) * haloR);
        const dy = Math.round(CANOPY_CY - 2 + Math.sin(a) * haloR * 0.86);
        const bright = (i + Math.floor(this.elapsedSec * 3)) % 2 === 0;
        g.fillStyle(bright ? 0xffe87a : def.blossomColor, bright ? 0.65 : 0.42);
        g.fillRect(dx, dy, bright ? 2 : 1, bright ? 2 : 1);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Session Lifecycle & Interactive Twigs / Buds
  // ---------------------------------------------------------------------------

  private startNewSession(speciesId: BonsaiSpeciesId, seed?: number, playJuice = true): void {
    this.sessionSeed = seed ?? ((this.sessionSeed + 7919) % 100000);
    this.session = createBonsaiSession(speciesId, this.sessionSeed);
    this.snipCombo = 0;
    this.hoverTwigId = null;
    this.lastSnippedAngle = null;
    this.lastFinishSummary = null;

    const def = this.getSpeciesDef(speciesId);
    if (this.bonsaiSprite?.active) {
      this.bonsaiSprite.setFrame(def.frame);
      if (playJuice) {
        this.tweens.killTweensOf(this.bonsaiSprite);
        this.bonsaiSprite.setScale(2.14, 1.84);
        this.tweens.add({
          targets: this.bonsaiSprite,
          scaleX: 2,
          scaleY: 2,
          duration: 280,
          ease: 'Back.Out',
        });
        spawnParticleBurst(this, CANOPY_CX, CANOPY_CY, 4, 8, def.leafColor, 34, 44);
      } else {
        this.bonsaiSprite.setScale(2, 2);
      }
    }

    this.recolorAmbientPetals(def);
    this.rebuildTwigHitZones();
    this.refreshHud();
    this.syncMobileBridgeHud();
  }

  private clearTwigHitZones(): void {
    for (const ref of this.twigHits) {
      if (ref.zone.active) ref.zone.destroy();
    }
    this.twigHits = [];
  }

  private rebuildTwigHitZones(): void {
    this.clearTwigHitZones();

    // Put healthy inner buds at depth 36 and overgrown outer twigs at depth 38
    // so outer overgrown twigs always win cursor overlap when trimming!
    for (const tw of this.session.twigs) {
      if (tw.snipped) continue;
      const pos = this.getTwigHitCenter(tw);
      const radius = tw.overgrown ? 16 : 11;
      const zone = this.add
        .zone(pos.x, pos.y, radius * 2, radius * 2)
        .setDepth(tw.overgrown ? 38 : 36)
        .setInteractive(
          new Phaser.Geom.Circle(radius, radius, radius),
          Phaser.Geom.Circle.Contains,
        );
      if (zone.input) zone.input.cursor = 'pointer';

      zone.on('pointerover', () => {
        if (this.hasActiveOverlay() || this.session.completed) return;
        this.hoverTwigId = tw.id;
        sound.uiHover();
      });
      zone.on('pointerout', () => {
        if (this.hoverTwigId === tw.id) {
          this.hoverTwigId = null;
        }
      });
      zone.on('pointerdown', () => {
        if (this.hasActiveOverlay() || this.session.completed) return;
        sound.unlock();
        this.handleSnipTwig(tw.id);
      });

      this.twigHits.push({ twigId: tw.id, overgrown: tw.overgrown, zone });
    }
  }

  private getTwigHitCenter(tw: BonsaiTwig): { x: number; y: number } {
    if (!tw.overgrown) {
      return {
        x: Math.round(CANOPY_CX + tw.dx),
        y: Math.round(CANOPY_CY + tw.dy),
      };
    }
    const midDist = tw.length * 0.62;
    return {
      x: Math.round(CANOPY_CX + tw.dx + Math.cos(tw.angle) * midDist),
      y: Math.round(CANOPY_CY + tw.dy + Math.sin(tw.angle) * midDist),
    };
  }

  private getNextOvergrownTwig(): BonsaiTwig | null {
    const remaining = this.session.twigs.filter((tw) => tw.overgrown && !tw.snipped);
    if (remaining.length === 0) return null;

    if (this.hoverTwigId !== null) {
      const hovered = remaining.find((tw) => tw.id === this.hoverTwigId);
      if (hovered) return hovered;
    }

    // Smooth clockwise sweep around the canopy starting upper-left
    const refAngle = this.lastSnippedAngle ?? -Math.PI;
    let best = remaining[0];
    let bestDelta = Infinity;
    for (const tw of remaining) {
      const a = Math.atan2(tw.dy, tw.dx);
      let delta = a - refAngle;
      while (delta < -0.001) delta += Math.PI * 2;
      while (delta >= Math.PI * 2) delta -= Math.PI * 2;
      if (delta < bestDelta) {
        bestDelta = delta;
        best = tw;
      }
    }
    return best;
  }

  private snipNextOvergrown(): void {
    if (this.hasActiveOverlay() || this.exiting) return;
    if (this.session.completed) {
      this.startNewSession(this.session.speciesId);
      return;
    }
    const next = this.getNextOvergrownTwig();
    if (next) {
      this.handleSnipTwig(next.id);
      return;
    }
    // Single-thumb portrait convenience: if all twigs trimmed, mist next, then finish!
    if (this.session.mistCount < this.session.targetMists) {
      this.triggerMist();
      return;
    }
    this.triggerFinish();
  }

  private handleSnipTwig(twigId: number, silent = false): void {
    const twig = this.session.twigs.find((tw) => tw.id === twigId);
    if (!twig || twig.snipped || this.session.completed) return;

    const prevHarmony = this.session.harmonyScore;
    const res = snipBonsaiTwig(this.session, twigId);
    if (!res.ok) return;

    const lang = this.getLang();
    const def = this.getSpeciesDef();
    const delta = res.harmony - prevHarmony;

    // Remove used hit zone
    const hitIdx = this.twigHits.findIndex((h) => h.twigId === twigId);
    if (hitIdx >= 0) {
      const [removed] = this.twigHits.splice(hitIdx, 1);
      if (removed.zone.active) removed.zone.destroy();
    }
    if (this.hoverTwigId === twigId) this.hoverTwigId = null;

    const cutX = Math.round(CANOPY_CX + twig.dx);
    const cutY = Math.round(CANOPY_CY + twig.dy);
    const tipX = Math.round(cutX + Math.cos(twig.angle) * twig.length);
    const tipY = Math.round(cutY + Math.sin(twig.angle) * twig.length);

    if (!silent) {
      this.shearsBusyTimer = 0.24;
      this.shearsFx.push({
        x: cutX,
        y: cutY,
        angle: twig.angle + Math.PI * 0.5,
        age: 0,
        life: 0.23,
      });

      if (res.wasOvergrown) {
        this.snipCombo += 1;
        this.lastSnippedAngle = Math.atan2(twig.dy, twig.dx);
        const allTrimmed = this.session.overgrownSnipped >= this.session.overgrownTotal;
        sound.snip();
        sound.comboChime(this.snipCombo, allTrimmed);

        // Crisp snip flash ring
        this.ringFlashes.push({
          x: cutX,
          y: cutY,
          r0: 3,
          r1: allTrimmed ? 20 : 13,
          age: 0,
          life: 0.28,
          color: 0xffe87a,
        });

        // Tumbling severed shoot falling gracefully toward the cedar table
        this.fallingTwigs.push({
          x: (cutX + tipX) * 0.5,
          y: (cutY + tipY) * 0.5,
          vx: Math.cos(twig.angle) * 26 + (Math.random() - 0.5) * 14,
          vy: -22 - Math.random() * 14,
          angle: twig.angle,
          vAngle: (twig.side === 'left' ? -1 : 1) * (3.2 + Math.random() * 2.2),
          length: twig.length,
          age: 0,
          life: 1.05,
          leafColor: def.leafColor,
          leafHi: def.leafHi,
          leafDark: def.leafDark,
        });

        // Fluttering falling leaves/petals burst
        for (let i = 0; i < 6; i++) {
          this.petals.push({
            x: tipX + (Math.random() - 0.5) * 8,
            y: tipY + (Math.random() - 0.5) * 8,
            vx: Math.cos(twig.angle) * (10 + Math.random() * 16) + (Math.random() - 0.5) * 14,
            vy: 10 + Math.random() * 18,
            phase: Math.random() * Math.PI * 2,
            size: i % 2 === 0 ? 3 : 2,
            color: i % 3 === 0 ? def.leafHi : def.leafColor,
            hiColor: def.blossomColor,
            alpha: 1,
            foreground: true,
          });
        }
        spawnParticleBurst(this, tipX, tipY, 4, 4, def.leafColor, 20, 44);

        // Gentle spring bounce on hero bonsai
        this.pulseBonsaiSprite(1.045, 0.96);

        const gainText = delta >= 0 ? `+${delta}%` : `${delta}%`;
        const label = lang === 'vi' ? `TỈA! ${gainText}` : `SNIP! ${gainText}`;
        spawnFloatingText(this, tipX, tipY - 6, label, '#ffe985', 9, 20, 740);

        if (allTrimmed) {
          const doneMsg =
            this.session.mistCount < this.session.targetMists
              ? lang === 'vi'
                ? 'TỈA XONG! PHUN SƯƠNG ★'
                : 'ALL TRIMMED! NOW MIST ★'
              : lang === 'vi'
                ? 'HOÀN HẢO! BẤM XONG ★'
                : 'PERFECT! PRESS FINISH ★';
          spawnFloatingText(this, CANOPY_CX, CANOPY_CY - 48, doneMsg, '#98f5b8', 11, 18, 1200);
          spawnParticleBurst(this, CANOPY_CX, CANOPY_CY - 8, 2, 10, 0xffe87a, 42, 46);
        }
      } else {
        // Snipped a healthy inner bud by mistake — gentle coaching hint
        this.snipCombo = 0;
        sound.snip();
        sound.mothBonk();

        this.ringFlashes.push({
          x: cutX,
          y: cutY,
          r0: 3,
          r1: 14,
          age: 0,
          life: 0.3,
          color: 0xff8a7a,
        });
        spawnParticleBurst(this, cutX, cutY, 4, 5, def.blossomColor, 18, 44);
        this.pulseBonsaiSprite(0.95, 1.04);
        if (store.state.settings.screenShake) {
          this.cameras.main.shake(95, 0.0022);
        }

        const msg = lang === 'vi' ? 'Ôi! Giữ nụ hoa (-12%)' : 'Oops! Keep buds (-12%)';
        spawnFloatingText(this, cutX, cutY - 8, msg, '#ffad96', 9, 22, 980);
      }

      // Gently shorten hint banner after player gets the rhythm
      if (this.session.overgrownSnipped >= 3 && this.hintTimerSec > 2.4) {
        this.hintTimerSec = 2.4;
      }
    }

    this.refreshHud();
    this.syncMobileBridgeHud();
  }

  private triggerMist(silent = false): void {
    if (this.hasActiveOverlay() || this.exiting) return;
    if (this.session.completed) return;

    const lang = this.getLang();
    const prevHarmony = this.session.harmonyScore;
    const prevMistedIds = new Set(
      this.session.twigs.filter((tw) => !tw.overgrown && tw.misted).map((tw) => tw.id),
    );
    const res = mistBonsaiCanopy(this.session);

    if (!res.ok) {
      if (!silent) {
        sound.uiClick();
        const msg =
          lang === 'vi'
            ? `Đủ sương rồi! (${this.session.mistCount}/${this.session.targetMists})`
            : `Canopy fresh! (${this.session.mistCount}/${this.session.targetMists})`;
        spawnFloatingText(this, CANOPY_CX, CANOPY_CY - 38, msg, '#b8f3ff', 9, 16, 760);
      }
      return;
    }

    const newlyBloomed = this.session.twigs.find(
      (tw) => !tw.overgrown && tw.misted && !prevMistedIds.has(tw.id),
    );
    const def = this.getSpeciesDef();
    const delta = res.harmony - prevHarmony;

    if (!silent) {
      this.misterHopTimer = 0.28;
      sound.waterMist();
      if (newlyBloomed) {
        sound.springSparkle();
      }

      // Sweeping translucent cyan-white dew spray arc from the brass mister across the canopy!
      for (let i = 0; i < 32; i++) {
        const spread = (Math.random() - 0.5) * 0.55;
        const tArc = i / 32;
        const startX = MISTER_X - 8 - tArc * 150 + (Math.random() - 0.5) * 44;
        const startY = MISTER_Y - 10 - tArc * 58 + (Math.random() - 0.5) * 32;
        this.dewDrops.push({
          x: startX,
          y: startY,
          vx: -58 - Math.random() * 52,
          vy: -14 + spread * 46,
          age: Math.random() * 0.08,
          life: 0.55 + Math.random() * 0.35,
          size: i % 4 === 0 ? 2 : 1,
          color: i % 3 === 0 ? 0xffffff : i % 2 === 0 ? 0xb4f6ff : 0x72e2f5,
        });
      }

      // Soft concentric translucent mist cloud puffs drifting over the bonsai crown
      for (let i = 0; i < 9; i++) {
        this.mistClouds.push({
          x: CANOPY_CX + (i - 4) * 14 + (Math.random() - 0.5) * 10,
          y: CANOPY_CY - 12 + (Math.random() - 0.5) * 34,
          vx: -14 - Math.random() * 14,
          vy: -4 + (Math.random() - 0.5) * 8,
          r: 6 + Math.random() * 5,
          maxR: 18 + Math.random() * 10,
          age: 0,
          life: 0.72 + Math.random() * 0.28,
          color: i % 2 === 0 ? 0xe4fbff : 0xa6f0fc,
        });
      }

      // Sparkle pop on the newly bloomed healthy inner bud!
      if (newlyBloomed) {
        const bx = Math.round(CANOPY_CX + newlyBloomed.dx);
        const by = Math.round(CANOPY_CY + newlyBloomed.dy);
        this.ringFlashes.push({
          x: bx,
          y: by,
          r0: 3,
          r1: 18,
          age: 0,
          life: 0.46,
          color: def.blossomColor,
        });
        this.ringFlashes.push({
          x: bx,
          y: by,
          r0: 2,
          r1: 12,
          age: 0,
          life: 0.34,
          color: 0xa6f6ff,
        });
        spawnParticleBurst(this, bx, by, 2, 6, 0xfff5b0, 22, 46);
      } else {
        spawnParticleBurst(this, CANOPY_CX, CANOPY_CY - 12, 3, 6, 0xb8f6ff, 28, 45);
      }

      this.pulseBonsaiSprite(0.97, 1.04);

      const gainLabel = delta > 0 ? `+${delta}%` : '';
      const msg =
        lang === 'vi'
          ? `PHUN SƯƠNG! ${gainLabel}`
          : `MIST! ${gainLabel}`;
      spawnFloatingText(this, CANOPY_CX + 8, CANOPY_CY - 32, msg.trim(), '#a8f6ff', 9, 22, 820);

      if (this.isReadyToFinish()) {
        const readyMsg =
          lang === 'vi' ? 'ĐẠT THIỀN Ý! BẤM XONG ★' : 'PURE HARMONY! FINISH ★';
        spawnFloatingText(this, CANOPY_CX, CANOPY_CY - 52, readyMsg, '#ffe873', 11, 18, 1250);
      }
    }

    this.refreshHud();
    this.syncMobileBridgeHud();
  }

  private pulseBonsaiSprite(sxMult: number, syMult: number): void {
    if (!this.bonsaiSprite?.active) return;
    this.tweens.killTweensOf(this.bonsaiSprite);
    this.bonsaiSprite.setScale(2 * sxMult, 2 * syMult);
    this.tweens.add({
      targets: this.bonsaiSprite,
      scaleX: 2,
      scaleY: 2,
      duration: 210,
      ease: 'Back.Out',
    });
  }

  private renderTwigsAndBuds(): void {
    const g = this.twigsGfx;
    g.clear();
    if (!this.session) return;

    const def = this.getSpeciesDef();
    const suggested = this.session.completed ? null : this.getNextOvergrownTwig();

    // Pass 1: Overgrown wild protruding shoots
    for (const tw of this.session.twigs) {
      if (!tw.overgrown || tw.snipped) continue;
      const isHover = this.hoverTwigId === tw.id;
      const isSuggested = suggested?.id === tw.id;
      const sway = Math.sin(this.elapsedSec * 2.4 + tw.id * 1.17) * 0.085;
      const ang = tw.angle + sway;

      const rootX = CANOPY_CX + tw.dx * 0.42;
      const rootY = CANOPY_CY + tw.dy * 0.46;
      const collarX = CANOPY_CX + tw.dx * 0.72;
      const collarY = CANOPY_CY + tw.dy * 0.74;
      const midX = collarX + Math.cos(ang - 0.14) * (tw.length * 0.52);
      const midY = collarY + Math.sin(ang - 0.14) * (tw.length * 0.52);
      const tipX = collarX + Math.cos(ang) * tw.length;
      const tipY = collarY + Math.sin(ang) * tw.length;

      // Little crooked side spur so shoot reads unmistakably as wild & untidy
      const spurAng = ang + (tw.id % 2 === 0 ? 0.68 : -0.68);
      const spurX = midX + Math.cos(spurAng) * 6.5;
      const spurY = midY + Math.sin(spurAng) * 6.5;

      // Dark ink outline stem
      this.drawPixelStem(g, rootX, rootY, midX, midY, 4, 0x1e1722);
      this.drawPixelStem(g, midX, midY, tipX, tipY, 3, 0x1e1722);
      this.drawPixelStem(g, midX, midY, spurX, spurY, 3, 0x1e1722);
      // Gnarly dark-bark core
      this.drawPixelStem(g, rootX, rootY, midX, midY, 2, 0x523224);
      this.drawPixelStem(g, midX, midY, tipX, tipY, 2, 0x5f3c2b);
      this.drawPixelStem(g, midX, midY, spurX, spurY, 1, 0x5f3c2b);
      // Warm sunlit bark highlight pixels
      g.fillStyle(0x8c5e42, 0.9);
      g.fillRect(Math.round(collarX), Math.round(collarY - 1), 2, 1);
      g.fillRect(Math.round(midX), Math.round(midY - 1), 1, 1);

      // Untidy wild leaf cluster at tip + spur (dark ink outline first!)
      const rx = Math.round(tipX);
      const ry = Math.round(tipY);
      const sx = Math.round(spurX);
      const sy = Math.round(spurY);
      const outX = Math.round(tipX + Math.cos(ang) * 3.5);
      const outY = Math.round(tipY + Math.sin(ang) * 3.5);
      const sideX = Math.round(tipX + Math.cos(ang + 1.2) * 3.2);
      const sideY = Math.round(tipY + Math.sin(ang + 1.2) * 3.2);
      const side2X = Math.round(tipX + Math.cos(ang - 1.2) * 3.0);
      const side2Y = Math.round(tipY + Math.sin(ang - 1.2) * 3.0);

      g.fillStyle(0x1e1722, 1);
      g.fillCircle(rx, ry, 5);
      g.fillCircle(outX, outY, 3);
      g.fillCircle(sideX, sideY, 3);
      g.fillCircle(side2X, side2Y, 3);
      g.fillCircle(sx, sy, 3);

      // Shadow leaves
      g.fillStyle(def.leafDark, 1);
      g.fillCircle(rx, ry + 1, 4);
      g.fillCircle(sideX, sideY, 2);
      g.fillCircle(sx, sy, 2);

      // Main species leaf tint
      g.fillStyle(def.leafColor, 1);
      g.fillCircle(rx, ry, 3);
      g.fillCircle(outX, outY, 2);
      g.fillCircle(side2X, side2Y, 2);
      g.fillRect(sx - 1, sy - 1, 2, 2);

      // Sunlit leaf tip dots
      g.fillStyle(def.leafHi, 1);
      g.fillRect(rx - 1, ry - 2, 2, 2);
      g.fillRect(outX, outY - 1, 2, 1);
      g.fillRect(sx - 1, sy - 2, 1, 1);

      // Subtle crisp pulsing dotted gold snip ring on hovered OR next nearest target twig
      if (isHover || isSuggested) {
        const ringCx = Math.round((collarX + tipX) * 0.56);
        const ringCy = Math.round((collarY + tipY) * 0.56);
        const pulse = Math.sin(this.elapsedSec * (isHover ? 7 : 4.2));
        const ringR = (isHover ? 11.5 : 10.2) + pulse * 1.1;
        const dotCount = 12;
        const spin = this.elapsedSec * (isHover ? 1.5 : 0.75);
        for (let i = 0; i < dotCount; i++) {
          const da = spin + (i / dotCount) * Math.PI * 2;
          const px = Math.round(ringCx + Math.cos(da) * ringR);
          const py = Math.round(ringCy + Math.sin(da) * ringR);
          g.fillStyle(0x1e1722, isHover ? 0.85 : 0.45);
          g.fillRect(px - 1, py - 1, 3, 3);
          g.fillStyle(isHover ? 0xfff08a : 0xffd54f, isHover ? 1 : 0.72 + pulse * 0.18);
          g.fillRect(px, py, isHover ? 2 : 1, isHover ? 2 : 1);
        }

        // Crisp snip notch dashes right across the stem collar on hover
        if (isHover) {
          const perp = ang + Math.PI * 0.5;
          for (const d of [-5, 0, 5]) {
            const nx = Math.round(collarX + Math.cos(perp) * d);
            const ny = Math.round(collarY + Math.sin(perp) * d);
            g.fillStyle(0x1e1722, 0.9);
            g.fillRect(nx - 1, ny - 1, 3, 3);
            g.fillStyle(0xffffff, 1);
            g.fillRect(nx, ny, 2, 1);
          }
        }
      }
    }

    // Pass 2: Healthy inner blossom buds (nurture & mist, do not snip!)
    for (const tw of this.session.twigs) {
      if (tw.overgrown || tw.snipped) continue;
      const isHover = this.hoverTwigId === tw.id;
      const bob = Math.sin(this.elapsedSec * 2.1 + tw.id * 1.7) * 0.7;
      const bx = Math.round(CANOPY_CX + tw.dx);
      const by = Math.round(CANOPY_CY + tw.dy + bob);

      if (tw.misted) {
        // Radiant bloomed flower with soft concentric circles & glistening dew sparkle!
        const pulse = Math.sin(this.elapsedSec * 3.4 + tw.id) * 1.2;
        g.fillStyle(def.blossomColor, 0.24);
        g.fillCircle(bx, by, Math.round(10 + pulse));
        g.fillStyle(0xfff5cc, 0.28);
        g.fillCircle(bx, by, 7);

        // 5-petal pixel blossom with crisp dark outline
        g.fillStyle(0x1e1722, 1);
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * Math.PI * 2 - Math.PI * 0.5;
          g.fillCircle(Math.round(bx + Math.cos(pa) * 3.2), Math.round(by + Math.sin(pa) * 3.2), 3);
        }
        g.fillStyle(def.leafHi, 1);
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * Math.PI * 2 - Math.PI * 0.5;
          g.fillCircle(Math.round(bx + Math.cos(pa) * 3.2), Math.round(by + Math.sin(pa) * 3.2), 2);
        }
        g.fillStyle(def.blossomColor, 1);
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * Math.PI * 2 - Math.PI * 0.5;
          g.fillRect(Math.round(bx + Math.cos(pa) * 2.8), Math.round(by + Math.sin(pa) * 2.8), 1, 1);
        }
        // Golden stamen center
        g.fillStyle(0xe89b1e, 1);
        g.fillCircle(bx, by, 2);
        g.fillStyle(0xfff176, 1);
        g.fillRect(bx - 1, by - 1, 2, 2);

        // Sparkling cyan-white dewdrop dot
        g.fillStyle(0xbcf8ff, 0.95);
        g.fillRect(bx + 3, by + 2, 2, 2);
        g.fillStyle(0xffffff, 1);
        g.fillRect(bx + 3, by + 2, 1, 1);

        // Twinkling 4-point cross sparkle
        const twk = Math.sin(this.elapsedSec * 4.8 + tw.id * 2.4);
        if (twk > 0.1) {
          const sx = bx - 5;
          const sy = by - 5;
          const arm = twk > 0.65 ? 2 : 1;
          g.fillStyle(0xffffff, 0.95);
          g.fillRect(sx, sy - arm, 1, arm * 2 + 1);
          g.fillRect(sx - arm, sy, arm * 2 + 1, 1);
        }
      } else {
        // Plump un-misted inner blossom bud waiting for dew mist
        const glowPulse = 0.14 + 0.08 * Math.sin(this.elapsedSec * 2.8 + tw.id);
        g.fillStyle(def.blossomColor, glowPulse);
        g.fillCircle(bx, by, 7);
        g.fillStyle(0x1e1722, 1);
        g.fillCircle(bx, by, 4);
        g.fillStyle(def.leafHi, 1);
        g.fillCircle(bx, by, 3);
        g.fillStyle(def.blossomColor, 1);
        g.fillCircle(bx, by - 1, 2);
        g.fillStyle(0xffffff, 0.9);
        g.fillRect(bx - 1, by - 2, 1, 1);
        // Tiny emerald calyx base
        g.fillStyle(0x3b7d4c, 1);
        g.fillRect(bx - 2, by + 2, 4, 2);
        g.fillStyle(0x63b572, 1);
        g.fillRect(bx - 1, by + 2, 2, 1);
      }

      // Gentle teal heart / keep indicator on hover so players naturally avoid snipping buds!
      if (isHover) {
        g.lineStyle(1, 0x62ebd4, 0.9);
        g.strokeCircle(bx, by, 9 + Math.sin(this.elapsedSec * 6) * 0.8);
        // Tiny crisp pixel heart directly above bud
        const hx = bx;
        const hy = by - 14;
        g.fillStyle(0x1e1722, 0.9);
        g.fillRect(hx - 3, hy - 1, 7, 4);
        g.fillRect(hx - 2, hy + 3, 5, 1);
        g.fillRect(hx - 1, hy + 4, 3, 1);
        g.fillStyle(0x6ef2dc, 1);
        g.fillRect(hx - 2, hy, 2, 2);
        g.fillRect(hx + 1, hy, 2, 2);
        g.fillRect(hx - 1, hy + 1, 3, 2);
        g.fillRect(hx, hy + 3, 1, 1);
      }
    }
  }

  private drawPixelStem(
    g: Phaser.GameObjects.Graphics,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    thickness: number,
    color: number,
  ): void {
    const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const half = Math.floor(thickness / 2);
    g.fillStyle(color, 1);
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const px = Math.round(x0 + (x1 - x0) * f) - half;
      const py = Math.round(y0 + (y1 - y0) * f) - half;
      g.fillRect(px, py, thickness, thickness);
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Ambient Life & Particle FX Simulation + Rendering
  // ---------------------------------------------------------------------------

  private seedAmbientLife(): void {
    this.clouds = [
      { x: 118, y: 52, w: 38, h: 6, speed: 3.1, alpha: 0.42 },
      { x: 256, y: 44, w: 48, h: 7, speed: 2.4, alpha: 0.36 },
      { x: 332, y: 68, w: 30, h: 5, speed: 3.7, alpha: 0.32 },
      { x: 184, y: 78, w: 34, h: 5, speed: 2.1, alpha: 0.28 },
    ];

    for (let i = 0; i < 14; i++) {
      this.sunMotes.push({
        x: 92 + ((i * 53) % 280),
        y: 42 + ((i * 37) % 168),
        vx: 3.5 + (i % 3) * 1.4,
        vy: 1.8 + (i % 2) * 1.1,
        phase: i * 0.9,
        size: i % 4 === 0 ? 2 : 1,
      });
    }

    const def = BONSAI_SPECIES_MAP[store.state.bonsai.selectedSpecies] ?? BONSAI_SPECIES[0];
    for (let i = 0; i < 10; i++) {
      this.petals.push({
        x: OPEN_LEFT + 12 + ((i * 31) % (OPEN_W - 24)),
        y: 38 + ((i * 23) % 146),
        vx: 8 + (i % 3) * 4,
        vy: 6 + (i % 4) * 2.4,
        phase: i * 1.1,
        size: i % 3 === 0 ? 3 : 2,
        color: i % 2 === 0 ? def.leafColor : def.leafHi,
        hiColor: def.blossomColor,
        alpha: 0.82,
        foreground: i % 4 === 0,
      });
    }

    // Seed gentle teacup steam so frame 1 looks warm and alive
    for (let i = 0; i < 4; i++) {
      this.steamWisps.push({
        x: TEACUP_X + (i - 1.5) * 2,
        y: TEACUP_Y - 9 - i * 6,
        vx: 1.5,
        vy: -10 - i * 1.2,
        phase: i * 1.4,
        age: i * 0.38,
        life: 1.9,
        r: 1.6 + i * 0.45,
      });
    }
  }

  private recolorAmbientPetals(def: BonsaiSpeciesDef): void {
    for (let i = 0; i < this.petals.length; i++) {
      this.petals[i].color = i % 2 === 0 ? def.leafColor : def.leafHi;
      this.petals[i].hiColor = def.blossomColor;
    }
  }

  private spawnSteamWisp(x: number, y: number): void {
    if (this.steamWisps.length >= 12) return;
    this.steamWisps.push({
      x,
      y,
      vx: 1.8 + (Math.random() - 0.5) * 2,
      vy: -9 - Math.random() * 5,
      phase: Math.random() * Math.PI * 2,
      age: 0,
      life: 1.8 + Math.random() * 0.7,
      r: 1.5 + Math.random() * 0.8,
    });
  }

  private stepAmbientAndParticles(dt: number): void {
    // Drifting clouds
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x - c.w * 0.5 > OPEN_LEFT + OPEN_W + 6) {
        c.x = OPEN_LEFT - c.w * 0.5 - 4;
      }
    }

    // Sunbeam dust motes
    for (const m of this.sunMotes) {
      m.x += m.vx * dt;
      m.y += (m.vy + Math.sin(this.elapsedSec * 1.2 + m.phase) * 1.8) * dt;
      if (m.x > 400 || m.y > 218) {
        m.x = 76 + Math.random() * 190;
        m.y = 36 + Math.random() * 42;
      }
    }

    // Teacup steam wisps
    this.steamSpawnTimer += dt;
    if (this.steamSpawnTimer >= 0.42) {
      this.steamSpawnTimer = 0;
      this.spawnSteamWisp(TEACUP_X + (Math.random() - 0.5) * 5, TEACUP_Y - 8);
    }
    for (let i = this.steamWisps.length - 1; i >= 0; i--) {
      const s = this.steamWisps[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.steamWisps.splice(i, 1);
        continue;
      }
      s.x += (s.vx + Math.sin(this.elapsedSec * 2.6 + s.phase) * 4.5) * dt;
      s.y += s.vy * dt;
      s.r += dt * 1.2;
    }

    // Drifting seasonal petals / leaves
    this.petalSpawnTimer += dt;
    if (this.petalSpawnTimer >= 0.65 && this.petals.length < 22) {
      this.petalSpawnTimer = 0;
      const def = this.getSpeciesDef();
      this.petals.push({
        x: OPEN_LEFT + Math.random() * (OPEN_W - 60),
        y: 34,
        vx: 7 + Math.random() * 10,
        vy: 7 + Math.random() * 7,
        phase: Math.random() * Math.PI * 2,
        size: Math.random() < 0.35 ? 3 : 2,
        color: Math.random() < 0.5 ? def.leafColor : def.leafHi,
        hiColor: def.blossomColor,
        alpha: 0.85,
        foreground: Math.random() < 0.28,
      });
    }
    for (let i = this.petals.length - 1; i >= 0; i--) {
      const p = this.petals[i];
      p.x += (p.vx + Math.sin(this.elapsedSec * 2.5 + p.phase) * 9) * dt;
      p.y += p.vy * dt;
      const maxY = p.foreground ? 228 : 191;
      if (p.y > maxY || p.x > OPEN_LEFT + OPEN_W + 40 || p.x < OPEN_LEFT - 40) {
        if (p.foreground) {
          this.petals.splice(i, 1);
        } else {
          p.x = OPEN_LEFT + Math.random() * (OPEN_W - 80);
          p.y = 34;
        }
      }
    }

    // Falling severed wild twigs
    for (let i = this.fallingTwigs.length - 1; i >= 0; i--) {
      const ft = this.fallingTwigs[i];
      ft.age += dt;
      if (ft.age >= ft.life || ft.y > 234) {
        this.fallingTwigs.splice(i, 1);
        continue;
      }
      ft.vy += 120 * dt;
      ft.vx *= 1 - dt * 0.65;
      ft.x += ft.vx * dt;
      ft.y += ft.vy * dt;
      ft.angle += ft.vAngle * dt;
    }

    // Sparkling dew spray droplets
    for (let i = this.dewDrops.length - 1; i >= 0; i--) {
      const d = this.dewDrops[i];
      d.age += dt;
      if (d.age >= d.life) {
        this.dewDrops.splice(i, 1);
        continue;
      }
      d.vx *= 1 - dt * 2.4;
      d.vy += 32 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
    }

    // Soft mist cloud puffs
    for (let i = this.mistClouds.length - 1; i >= 0; i--) {
      const mc = this.mistClouds[i];
      mc.age += dt;
      if (mc.age >= mc.life) {
        this.mistClouds.splice(i, 1);
        continue;
      }
      const p = mc.age / mc.life;
      mc.x += mc.vx * (1 - p * 0.6) * dt;
      mc.y += mc.vy * dt;
      mc.r = mc.r + (mc.maxR - mc.r) * dt * 2.4;
    }

    // Expanding crisp flash rings
    for (let i = this.ringFlashes.length - 1; i >= 0; i--) {
      const rf = this.ringFlashes[i];
      rf.age += dt;
      if (rf.age >= rf.life) this.ringFlashes.splice(i, 1);
    }

    // Snipping floating shears clips
    for (let i = this.shearsFx.length - 1; i >= 0; i--) {
      const sf = this.shearsFx[i];
      sf.age += dt;
      if (sf.age >= sf.life) this.shearsFx.splice(i, 1);
    }
  }

  private renderAnimatedBackdrop(_dt: number): void {
    // 1. Drifting morning pixel clouds
    const cg = this.cloudsGfx;
    cg.clear();
    for (const c of this.clouds) {
      const rx = Math.round(c.x - c.w * 0.5);
      const ry = Math.round(c.y);
      cg.fillStyle(0xfff7e2, c.alpha);
      cg.fillRect(rx, ry, c.w, c.h);
      cg.fillRect(rx + 6, ry - 2, c.w - 14, 2);
      cg.fillStyle(0xffdfb8, c.alpha * 0.65);
      cg.fillRect(rx + 2, ry + c.h - 2, c.w - 4, 2);
    }

    // 2. Gentle pond glint ripples
    const pg = this.pondGlintGfx;
    pg.clear();
    for (let i = 0; i < 6; i++) {
      const rx = OPEN_LEFT + 28 + ((i * 47 + Math.round(this.elapsedSec * 5 * (i % 2 === 0 ? 1 : -1))) % 240);
      const ry = 171 + (i % 4) * 3;
      const rw = 8 + Math.round((Math.sin(this.elapsedSec * 1.9 + i * 1.7) + 1) * 4);
      pg.fillStyle(i % 2 === 0 ? 0xfff0c8 : 0x9bd4d2, 0.45);
      pg.fillRect(Math.max(OPEN_LEFT + 4, rx), ry, rw, 1);
    }

    // 3. Gently swaying bamboo stalks left & right
    const bg = this.bambooGfx;
    bg.clear();
    const segs = 6;
    for (const st of this.bamboo) {
      let prevX = st.baseX;
      let prevY = st.baseY;
      for (let s = 1; s <= segs; s++) {
        const frac = s / segs;
        const bend = frac * frac * st.swayAmp * Math.sin(this.elapsedSec * 1.25 + st.phase);
        const curX = st.baseX + bend;
        const curY = st.baseY - (st.baseY - st.topY) * frac;

        // Crisp dark outline + jade culm + sunlit edge
        this.drawPixelStem(bg, prevX, prevY, curX, curY, st.width + 2, 0x1e1722);
        this.drawPixelStem(bg, prevX, prevY, curX, curY, st.width, st.bodyHex);
        this.drawPixelStem(bg, prevX - 0.5, prevY, curX - 0.5, curY, 1, st.hiHex);

        // Pale bamboo node ring
        const nx = Math.round(curX);
        const ny = Math.round(curY);
        bg.fillStyle(0xb9dca8, 0.9);
        bg.fillRect(nx - Math.floor(st.width / 2), ny, st.width, 1);

        // Delicate swaying bamboo leaf sprays on upper culm nodes
        if (s >= 3 && s <= 5 && (s + Math.round(st.baseX)) % 2 === 0) {
          const leafWag = Math.sin(this.elapsedSec * 2.1 + st.phase + s) * 2;
          const dir = st.side;
          bg.fillStyle(0x1e1722, 0.75);
          bg.fillTriangle(nx, ny, nx + dir * 13, ny - 5 + leafWag, nx + dir * 9, ny + 1 + leafWag);
          bg.fillStyle(st.leafHex, 1);
          bg.fillTriangle(nx, ny, nx + dir * 12, ny - 4 + leafWag, nx + dir * 8, ny + leafWag);
          bg.fillStyle(st.hiHex, 0.85);
          bg.fillTriangle(nx, ny + 2, nx + dir * 10, ny + 4 + leafWag, nx + dir * 6, ny + 6 + leafWag);
        }

        prevX = curX;
        prevY = curY;
      }
    }

    // 4. Distant background drifting petals
    const bp = this.backPetalsGfx;
    bp.clear();
    for (const p of this.petals) {
      if (p.foreground) continue;
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      bp.fillStyle(p.color, p.alpha * 0.85);
      bp.fillRect(px, py, p.size, Math.max(1, p.size - 1));
      if (p.size >= 3) {
        bp.fillStyle(p.hiColor, p.alpha * 0.85);
        bp.fillRect(px, py, 1, 1);
      }
    }

    // 5. Hanging glass wind chime (furin) swaying delicately in upper-right opening
    const wc = this.windChimeGfx;
    wc.clear();
    const anchorX = 358;
    const anchorY = 35;
    const bellSway = Math.sin(this.elapsedSec * 1.7 + 0.5) * 1.4;
    const bx = Math.round(anchorX + bellSway);
    const by = anchorY + 8;
    // Silk cord
    wc.fillStyle(0x3a241b, 1);
    wc.fillRect(anchorX, anchorY, 1, 6);
    // Translucent glass bell dome
    wc.fillStyle(0x1e1722, 1);
    wc.fillCircle(bx, by, 5);
    wc.fillStyle(0x9ee6f2, 0.88);
    wc.fillCircle(bx, by, 4);
    wc.fillStyle(0xffffff, 0.9);
    wc.fillRect(bx - 2, by - 2, 2, 2);
    wc.fillStyle(0xf59ec0, 0.9);
    wc.fillRect(bx + 1, by, 2, 1);
    // Fluttering paper wish strip (tanzaku)
    const stripTipX = Math.round(bx + Math.sin(this.elapsedSec * 2.2) * 4.5 + 1.5);
    wc.fillStyle(0x3a241b, 1);
    wc.fillRect(bx, by + 4, 1, 3);
    wc.fillStyle(0x1e1722, 0.9);
    wc.fillTriangle(bx - 2, by + 7, bx + 2, by + 7, stripTipX + 2, by + 21);
    wc.fillTriangle(bx - 2, by + 7, stripTipX - 2, by + 21, stripTipX + 2, by + 21);
    wc.fillStyle(0xfff1dc, 1);
    wc.fillTriangle(bx - 1, by + 8, bx + 1, by + 8, stripTipX + 1, by + 20);
    wc.fillTriangle(bx - 1, by + 8, stripTipX - 1, by + 20, stripTipX + 1, by + 20);
    wc.fillStyle(0xe67c8a, 0.9);
    wc.fillRect(Math.round((bx + stripTipX) * 0.5), by + 13, 1, 4);

    // 6. Warm diagonal morning sunlight rays + golden dust motes
    const sr = this.sunRaysGfx;
    sr.clear();
    const rayBreath = 0.85 + 0.15 * Math.sin(this.elapsedSec * 0.72);
    const rays: readonly { x0: number; w0: number; dx: number; alpha: number }[] = [
      { x0: 96, w0: 28, dx: 96, alpha: 0.068 },
      { x0: 146, w0: 38, dx: 108, alpha: 0.082 },
      { x0: 212, w0: 26, dx: 104, alpha: 0.056 },
      { x0: 274, w0: 22, dx: 98, alpha: 0.044 },
    ];
    for (const r of rays) {
      sr.fillStyle(0xfff5d1, r.alpha * rayBreath);
      sr.fillTriangle(r.x0, 35, r.x0 + r.w0, 35, r.x0 + r.w0 + r.dx, 226);
      sr.fillTriangle(r.x0, 35, r.x0 + r.dx, 226, r.x0 + r.w0 + r.dx, 226);
    }

    // Soft floating sunlit dust motes
    for (const m of this.sunMotes) {
      const tw = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(this.elapsedSec * 2.2 + m.phase));
      sr.fillStyle(0xfff8d6, tw);
      sr.fillRect(Math.round(m.x), Math.round(m.y), m.size, m.size);
    }
  }

  private renderFxLayer(): void {
    const g = this.fxGfx;
    g.clear();

    // 1. Rising teacup white steam wisps
    for (const s of this.steamWisps) {
      const p = s.age / s.life;
      const alpha = Math.sin(p * Math.PI) * 0.52;
      if (alpha <= 0.02) continue;
      g.fillStyle(0xfffcf5, alpha);
      g.fillCircle(Math.round(s.x), Math.round(s.y), Math.max(1, Math.round(s.r)));
    }

    // 2. Soft concentric mist cloud puffs
    for (const mc of this.mistClouds) {
      const p = mc.age / mc.life;
      const alpha = (1 - p) * Math.min(1, p * 4) * 0.26;
      if (alpha <= 0.01) continue;
      g.fillStyle(mc.color, alpha);
      g.fillCircle(Math.round(mc.x), Math.round(mc.y), Math.round(mc.r));
      g.fillStyle(0xffffff, alpha * 0.7);
      g.fillCircle(Math.round(mc.x), Math.round(mc.y), Math.max(2, Math.round(mc.r * 0.52)));
    }

    // 3. Tumbling severed overgrown shoots
    for (const ft of this.fallingTwigs) {
      const p = ft.age / ft.life;
      const alpha = p > 0.7 ? (1 - p) / 0.3 : 1;
      const hx = Math.cos(ft.angle) * (ft.length * 0.45);
      const hy = Math.sin(ft.angle) * (ft.length * 0.45);
      const x0 = ft.x - hx;
      const y0 = ft.y - hy;
      const x1 = ft.x + hx;
      const y1 = ft.y + hy;
      g.lineStyle(3, 0x1e1722, alpha);
      g.lineBetween(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1));
      g.lineStyle(1, 0x6b432e, alpha);
      g.lineBetween(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1));
      g.fillStyle(0x1e1722, alpha);
      g.fillCircle(Math.round(x1), Math.round(y1), 4);
      g.fillStyle(ft.leafDark, alpha);
      g.fillCircle(Math.round(x1), Math.round(y1) + 1, 3);
      g.fillStyle(ft.leafColor, alpha);
      g.fillCircle(Math.round(x1), Math.round(y1), 2);
      g.fillStyle(ft.leafHi, alpha);
      g.fillRect(Math.round(x1) - 1, Math.round(y1) - 1, 2, 1);
    }

    // 4. Foreground fluttering leaves / petals
    for (const p of this.petals) {
      if (!p.foreground) continue;
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      g.fillStyle(0x1e1722, p.alpha * 0.4);
      g.fillRect(px, py + 1, p.size, Math.max(1, p.size - 1));
      g.fillStyle(p.color, p.alpha);
      g.fillRect(px, py, p.size, Math.max(1, p.size - 1));
      g.fillStyle(p.hiColor, p.alpha);
      g.fillRect(px, py, 1, 1);
    }

    // 5. Sparkling translucent cyan-white dew droplets
    for (const d of this.dewDrops) {
      const p = d.age / d.life;
      const alpha = (1 - p) * 0.92;
      g.fillStyle(d.color, alpha);
      g.fillRect(Math.round(d.x), Math.round(d.y), d.size, d.size);
    }

    // 6. Crisp expanding snip/bloom circle flashes
    for (const rf of this.ringFlashes) {
      const p = rf.age / rf.life;
      const r = rf.r0 + (rf.r1 - rf.r0) * (1 - (1 - p) * (1 - p));
      g.lineStyle(1, rf.color, (1 - p) * 0.95);
      g.strokeCircle(Math.round(rf.x), Math.round(rf.y), Math.max(1, Math.round(r)));
    }

    // 7. Animated floating snip shears blades snapping shut right at cut point
    for (const sf of this.shearsFx) {
      const p = sf.age / sf.life;
      const alpha = p > 0.72 ? (1 - p) / 0.28 : 1;
      const spread = (1 - Math.min(1, p * 2.1)) * 0.48 + 0.04;
      const bladeLen = 9;
      const handleLen = 6;
      for (const sgn of [-1, 1]) {
        const a = sf.angle + sgn * spread;
        const bx = Math.round(sf.x + Math.cos(a) * bladeLen);
        const by = Math.round(sf.y + Math.sin(a) * bladeLen);
        const hx = Math.round(sf.x - Math.cos(a) * handleLen);
        const hy = Math.round(sf.y - Math.sin(a) * handleLen);
        g.lineStyle(3, 0x1e1722, alpha);
        g.lineBetween(sf.x, sf.y, bx, by);
        g.lineStyle(1, 0xeef5fc, alpha);
        g.lineBetween(sf.x, sf.y, bx, by);
        g.lineStyle(2, 0x3b2c3a, alpha);
        g.lineBetween(sf.x, sf.y, hx, hy);
      }
      g.fillStyle(0xf5c84c, alpha);
      g.fillRect(sf.x - 1, sf.y - 1, 2, 2);
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Clean Top & Bottom Desktop HUD (hidden in portrait mode!)
  // ---------------------------------------------------------------------------

  private buildHud(): void {
    const lang = this.getLang();
    const isVi = lang === 'vi';

    // Top-left exit button: ◀ GARDEN / ◀ RA VƯỜN
    const exitW = 60;
    const exitBtn = makeWoodButton(this, {
      x: 4 + exitW / 2,
      y: 15,
      w: exitW,
      h: 21,
      label: `◀ ${t(lang, 'cottageExit')}`,
      fillHex: 0x563529,
      hoverHex: 0x764935,
      borderHex: 0xb57c49,
      textColor: '#fff4dc',
      depth: 400,
      onClick: () => this.exitToScene('GardenScene'),
    });
    this.hudNodes.push(exitBtn);

    // Center Harmony Gauge pill (x=68..250, w=182, h=23)
    const pillX = 68;
    const pillY = 3;
    const pillW = 182;
    const pillH = 24;
    const pillBg = this.add.graphics().setDepth(398);
    drawWoodPanel(pillBg, pillX, pillY, pillW, pillH, 0x2d1d22, 0x9b683e, 0.97);
    this.hudNodes.push(pillBg);

    this.harmonyTxt = makePixelText(this, pillX + 7, pillY + 9, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe685',
      originX: 0,
      originY: 0.5,
      depth: 401,
    });
    this.hudNodes.push(this.harmonyTxt);

    this.twigsTxt = makePixelText(this, pillX + pillW - 7, pillY + 9, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#d8f0d6',
      originX: 1,
      originY: 0.5,
      depth: 401,
    });
    this.hudNodes.push(this.twigsTxt);

    this.harmonyBarGfx = this.add.graphics().setDepth(401);
    this.hudNodes.push(this.harmonyBarGfx);

    // Sleek compact species nameplate tag hanging neatly under the center lintel (y=29..43)
    const tagBg = this.add.graphics().setDepth(398);
    tagBg.fillStyle(0x140d16, 0.35);
    tagBg.fillRect(175, 31, 132, 13);
    tagBg.fillStyle(0x1e1722, 1);
    tagBg.fillRect(174, 29, 132, 14);
    tagBg.fillStyle(0x6e4429, 1);
    tagBg.fillRect(175, 30, 130, 12);
    tagBg.fillStyle(0x3a241f, 1);
    tagBg.fillRect(176, 31, 128, 10);
    tagBg.fillStyle(0xf0c450, 1);
    tagBg.fillRect(177, 32, 1, 1);
    tagBg.fillRect(302, 32, 1, 1);
    this.hudNodes.push(tagBg);

    this.speciesTagTxt = makePixelText(this, 240, 36, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      originX: 0.5,
      originY: 0.5,
      depth: 401,
    });
    this.hudNodes.push(this.speciesTagTxt);

    // Right-side action buttons: SPECIES | MIST (0/3) | FINISH ★
    // Dynamically tuned widths so EN & VI i18n keys fit with generous breathing room!
    const spW = isVi ? 64 : 62;
    const mistW = isVi ? 90 : 78;
    const finW = isVi ? 60 : 74;
    const gap = 4;
    const spX = 254;
    const mistX = spX + spW + gap;
    const finX = mistX + mistW + gap;

    const speciesBtn = makeWoodButton(this, {
      x: spX + spW / 2,
      y: 15,
      w: spW,
      h: 21,
      label: t(lang, 'bonsaiSpecies'),
      fillHex: 0x5d412d,
      hoverHex: 0x7e593d,
      borderHex: 0xb8804c,
      textColor: '#fff4dc',
      depth: 400,
      onClick: () => this.openSpeciesDrawer(),
    });
    this.hudNodes.push(speciesBtn);

    const mistBtn = makeWoodButton(this, {
      x: mistX + mistW / 2,
      y: 15,
      w: mistW,
      h: 21,
      label: isVi ? `${t(lang, 'bonsaiMist')} 0/3` : `${t(lang, 'bonsaiMist')} (0/3)`,
      fillHex: 0x265d6e,
      hoverHex: 0x347c92,
      borderHex: 0x6dc7d9,
      textColor: '#e4fcff',
      depth: 400,
      onClick: () => this.triggerMist(),
    });
    this.mistBtnTxt = this.extractButtonText(mistBtn);
    this.hudNodes.push(mistBtn);

    this.finishBtnBounds = { x: finX, y: 4, w: finW, h: 22 };
    this.finishBtn = makeWoodButton(this, {
      x: finX + finW / 2,
      y: 15,
      w: finW,
      h: 21,
      label: t(lang, 'bonsaiFinish'),
      fillHex: 0x2e6644,
      hoverHex: 0x3e885b,
      borderHex: 0x9cd48e,
      textColor: '#fff9de',
      depth: 400,
      onClick: () => {
        if (this.session.completed) {
          this.startNewSession(this.session.speciesId);
        } else {
          this.triggerFinish();
        }
      },
    });
    this.finishBtnTxt = this.extractButtonText(this.finishBtn);
    this.hudNodes.push(this.finishBtn);

    this.finishPulseGfx = this.add.graphics().setDepth(404);
    this.hudNodes.push(this.finishPulseGfx);

    // Bottom auto-fading hint strip sitting neatly across upper carved table apron
    this.hintContainer = this.add.container(240, 241).setDepth(399);
    const hintBg = this.add.graphics();
    hintBg.fillStyle(0x1b1116, 0.78);
    hintBg.fillRect(-168, -6, 336, 12);
    hintBg.lineStyle(1, 0x8c5a37, 0.72);
    hintBg.strokeRect(-168.5, -6.5, 337, 13);
    const hintTxt = makePixelText(this, 0, 0, t(lang, 'bonsaiHint'), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#f9ecd2',
      originX: 0.5,
      originY: 0.5,
    });
    fitPixelText(hintTxt, 326);
    this.hintContainer.add([hintBg, hintTxt]);
    this.hudNodes.push(this.hintContainer);

    // Bottom-left compact coin display
    const coinX = 18;
    const coinY = 259;
    if (this.textures.exists('icons')) {
      const coinIcon = this.add.image(coinX + 4, coinY, 'icons', 0).setScale(0.75).setDepth(400);
      this.hudNodes.push(coinIcon);
    }
    this.coinTxt = makePixelText(this, coinX + 13, coinY, `${store.state.coins}g`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe375',
      originX: 0,
      originY: 0.5,
      depth: 400,
    });
    this.hudNodes.push(this.coinTxt);

    // Bottom-center compact 4-species quick indicator chips
    const chipW = 54;
    const chipGap = 5;
    const totalW = BONSAI_SPECIES.length * chipW + (BONSAI_SPECIES.length - 1) * chipGap;
    const startX = Math.round(240 - totalW / 2);
    const shortNames: Record<BonsaiSpeciesId, { en: string; vi: string }> = {
      sakura: { en: 'Sakura', vi: 'Đào' },
      maple: { en: 'Maple', vi: 'Phong' },
      pine: { en: 'Pine', vi: 'Tùng' },
      plum: { en: 'Mai', vi: 'Mai' },
    };
    for (let i = 0; i < BONSAI_SPECIES.length; i++) {
      const def = BONSAI_SPECIES[i];
      const cx = startX + i * (chipW + chipGap);
      const cy = 252;
      const chipBg = this.add.graphics().setDepth(399);
      const label = makePixelText(
        this,
        cx + 14,
        cy + 7,
        isVi ? shortNames[def.id].vi : shortNames[def.id].en,
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#f2e6cf',
          originX: 0,
          originY: 0.5,
          depth: 400,
        },
      );
      const hit = this.add
        .rectangle(cx + chipW / 2, cy + 7, chipW, 14, 0x000000, 0)
        .setDepth(401)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => {
        if (this.hasActiveOverlay()) return;
        sound.unlock();
        if (store.state.bonsai.ownedSpecies.includes(def.id)) {
          sound.uiClick();
          store.buyOrSelectBonsaiSpecies(def.id);
          this.startNewSession(def.id);
        } else {
          sound.uiClick();
          this.openSpeciesDrawer();
        }
      });
      this.hudNodes.push(chipBg, label, hit);
      this.speciesChips.push({ id: def.id, bg: chipBg, label, x: cx, y: cy, w: chipW });
    }

    // Bottom-right best harmony & subtle keybind readout
    this.bestTxt = makePixelText(this, 464, 259, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#d9ccb6',
      originX: 1,
      originY: 0.5,
      depth: 400,
    });
    this.hudNodes.push(this.bestTxt);
  }

  private refreshHud(): void {
    if (!this.session || this.cleanedUp) return;
    const lang = this.getLang();
    const isVi = lang === 'vi';
    const def = this.getSpeciesDef();
    const score = this.session.harmonyScore;

    // Harmony label & twigs counter
    const hColor = score >= 92 ? '#ffe96b' : score >= 72 ? '#8cf0a8' : '#ffd88a';
    this.harmonyTxt.setText(`★ ${t(lang, 'bonsaiHarmony')} ${score}%`).setTint(
      Number.parseInt(hColor.slice(1), 16),
    );
    const twigWord = isVi ? 'CÀNH' : 'TWIGS';
    const allSnipped = this.session.overgrownSnipped >= this.session.overgrownTotal;
    this.twigsTxt
      .setText(`${twigWord} ${this.session.overgrownSnipped}/${this.session.overgrownTotal}`)
      .setTint(allSnipped ? 0x9cf7b4 : 0xe4ead8);

    // Harmony fill bar with emerald -> gold ramp & rank ticks (72% A, 92% S)
    const barX = 75;
    const barY = 18;
    const barW = 168;
    const barH = 5;
    const g = this.harmonyBarGfx;
    g.clear();
    g.fillStyle(0x160f19, 1);
    g.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
    g.fillStyle(0x3a2a30, 1);
    g.fillRect(barX, barY, barW, barH);

    const fillW = Math.round((Math.max(0, Math.min(100, score)) / 100) * barW);
    if (fillW > 0) {
      const fillCol = score >= 92 ? 0xf7c93e : score >= 72 ? 0x4cc477 : 0x5ea66a;
      const hiCol = score >= 92 ? 0xfff3a3 : score >= 72 ? 0x9cf5b6 : 0x9bd69e;
      g.fillStyle(fillCol, 1);
      g.fillRect(barX, barY, fillW, barH);
      // Warm golden gradient cap near top quarter when >= 72%
      if (score >= 72 && fillW > 12) {
        g.fillStyle(0xf5cb4c, score >= 92 ? 1 : 0.72);
        const capW = Math.min(fillW, Math.round(barW * 0.24));
        g.fillRect(barX + fillW - capW, barY, capW, barH);
      }
      g.fillStyle(hiCol, 0.85);
      g.fillRect(barX, barY, fillW, 1);
    }

    // Subtle A (72%) & S (92%) rank markers on the gauge
    for (const pct of [0.72, 0.92]) {
      const tx = barX + Math.round(barW * pct);
      g.fillStyle(0x1e1722, 0.85);
      g.fillRect(tx, barY, 1, barH);
      g.fillStyle(pct > 0.9 ? 0xffe670 : 0xaef5be, 0.9);
      g.fillRect(tx, barY - 1, 1, 1);
    }

    // Species nameplate directly under lintel
    this.speciesTagTxt.setText(`• ${this.getSpeciesDisplayName(def, lang)} •`);
    fitPixelText(this.speciesTagTxt, 122);

    // MIST (x/3) button label
    if (this.mistBtnTxt?.active) {
      const mLabel = isVi
        ? `${t(lang, 'bonsaiMist')} ${this.session.mistCount}/${this.session.targetMists}`
        : `${t(lang, 'bonsaiMist')} (${this.session.mistCount}/${this.session.targetMists})`;
      this.mistBtnTxt.setText(mLabel);
      this.mistBtnTxt.setTint(
        this.session.mistCount >= this.session.targetMists ? 0x9fc2c9 : 0xe4fcff,
      );
      fitPixelText(this.mistBtnTxt, isVi ? 84 : 72);
    }

    // FINISH ★ button label
    if (this.finishBtnTxt?.active) {
      const finLabel = this.session.completed
        ? isVi
          ? 'CÂY MỚI ★'
          : 'NEW POT ★'
        : t(lang, 'bonsaiFinish');
      this.finishBtnTxt.setText(finLabel);
      fitPixelText(this.finishBtnTxt, isVi ? 54 : 68);
    }

    // Bottom coins & best harmony
    this.coinTxt.setText(`${store.state.coins}g`);
    const best = store.state.bonsai.bestHarmony;
    this.bestTxt.setText(
      best > 0 ? `★ ${t(lang, 'best')} ${best}%` : `[SPACE] / [M]`,
    );

    // Compact 4-species indicator chips
    for (const chip of this.speciesChips) {
      const sDef = BONSAI_SPECIES_MAP[chip.id];
      const owned = store.state.bonsai.ownedSpecies.includes(chip.id);
      const active = this.session.speciesId === chip.id;
      const cg = chip.bg;
      cg.clear();
      cg.fillStyle(0x1e1722, 1);
      cg.fillRect(chip.x, chip.y, chip.w, 13);
      cg.fillStyle(active ? 0xf5c242 : owned ? 0x7c5234 : 0x4b3c42, 1);
      cg.fillRect(chip.x + 1, chip.y + 1, chip.w - 2, 11);
      cg.fillStyle(active ? 0x4c3024 : owned ? 0x2e1e1c : 0x251d24, 1);
      cg.fillRect(chip.x + 2, chip.y + 2, chip.w - 4, 9);
      // Mini species blossom color dot
      cg.fillStyle(0x1e1722, 1);
      cg.fillCircle(chip.x + 8, chip.y + 6, 3);
      cg.fillStyle(owned ? sDef.leafColor : 0x6b636e, 1);
      cg.fillCircle(chip.x + 8, chip.y + 6, 2);
      if (owned) {
        cg.fillStyle(sDef.leafHi, 1);
        cg.fillRect(chip.x + 7, chip.y + 5, 1, 1);
      }
      chip.label.setTint(active ? 0xffe985 : owned ? 0xf2e6cf : 0x9b909a);
    }
  }

  private renderFinishButtonPulse(): void {
    const g = this.finishPulseGfx;
    g.clear();
    if (mobileBridge.isPortraitActive() || !this.isReadyToFinish()) return;

    const { x, y, w, h } = this.finishBtnBounds;
    const pulse = 0.55 + 0.45 * Math.sin(this.elapsedSec * 6.2);
    g.lineStyle(1, 0xffe45e, pulse);
    g.strokeRect(x - 1.5, y - 0.5, w + 3, h + 1);
    g.lineStyle(1, 0xfff8c4, pulse * 0.6);
    g.strokeRect(x - 2.5, y - 1.5, w + 5, h + 3);
    // Tiny sparkling gold corner dots
    if (pulse > 0.72) {
      g.fillStyle(0xfffbe0, 1);
      g.fillRect(x - 2, y - 1, 2, 2);
      g.fillRect(x + w, y + h - 1, 2, 2);
    }
  }

  private stepHintStrip(dt: number): void {
    if (!this.hintContainer?.active || this.hintDismissed) return;
    if (mobileBridge.isPortraitActive() || this.hasActiveOverlay()) {
      this.hintContainer.setVisible(false);
      return;
    }
    this.hintContainer.setVisible(true);
    this.hintTimerSec -= dt;
    if (this.hintTimerSec <= 0) {
      this.hintDismissed = true;
      this.hintContainer.setVisible(false);
      return;
    }
    if (this.hintTimerSec < 1.6) {
      this.hintContainer.setAlpha(Math.max(0, this.hintTimerSec / 1.6));
    } else {
      this.hintContainer.setAlpha(1);
    }
  }

  private syncHudPortraitVisibility(): void {
    const show = !mobileBridge.isPortraitActive();
    for (const node of this.hudNodes) {
      if (node.active && 'setVisible' in node) {
        (node as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible).setVisible(
          show,
        );
      }
    }
    if (show && this.hintContainer?.active) {
      this.hintContainer.setVisible(!this.hintDismissed && !this.hasActiveOverlay());
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Species Picker Drawer (depth = 920, 396x168)
  // ---------------------------------------------------------------------------

  private openSpeciesDrawer(): void {
    if (this.exiting) return;
    this.closeOverlays(false);
    this.speciesOpen = true;
    this.hoverTwigId = null;

    const lang = this.getLang();
    const isVi = lang === 'vi';
    const boxW = 396;
    const boxH = 168;
    const boxX = Math.round((GAME_W - boxW) / 2); // 42
    const boxY = Math.round((GAME_H - boxH) / 2); // 51

    const overlay = this.add.container(0, 0).setDepth(920);
    this.speciesOverlay = overlay;

    // Dimmed modal scrim (click outside to dismiss)
    const scrim = this.add
      .rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x120c18, 0.64)
      .setInteractive();
    scrim.on('pointerdown', () => {
      sound.uiClick();
      this.closeOverlays();
    });
    overlay.add(scrim);

    // Swallow clicks inside the walnut-brass frame
    const panelBlocker = this.add
      .rectangle(GAME_W / 2, GAME_H / 2, boxW, boxH, 0x000000, 0)
      .setInteractive();
    overlay.add(panelBlocker);

    // 9-slice walnut-brass RPG frame (396x168)
    overlay.add(this.makePanelFrame(boxX, boxY, boxW, boxH, 0, 0x382426, 0xa36e42));

    // Header divider line
    const hdrGfx = this.add.graphics();
    hdrGfx.fillStyle(0x1e1722, 0.9);
    hdrGfx.fillRect(boxX + 10, boxY + 23, boxW - 20, 1);
    hdrGfx.fillStyle(0xc99259, 0.4);
    hdrGfx.fillRect(boxX + 10, boxY + 24, boxW - 20, 1);
    overlay.add(hdrGfx);

    const titleTxt = makePixelText(
      this,
      boxX + 14,
      boxY + 13,
      `★ ${t(lang, 'bonsaiSpecies')}`,
      {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe074',
        originX: 0,
        originY: 0.5,
      },
    );
    overlay.add(titleTxt);

    // Right-aligned coin readout inside drawer header (safe for large balances)
    const coinRightX = boxX + boxW - 34;
    const drawerCoinTxt = makePixelText(
      this,
      coinRightX,
      boxY + 13,
      `${store.state.coins}g`,
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe57a',
        originX: 1,
        originY: 0.5,
      },
    );
    overlay.add(drawerCoinTxt);
    if (this.textures.exists('icons')) {
      const textW = drawerCoinTxt.getTextBounds(false).local.width;
      overlay.add(
        this.add.image(Math.round(coinRightX - textW - 8), boxY + 13, 'icons', 0).setScale(0.75),
      );
    }

    // ASCII 'X' close button (NEVER '✕')
    const closeBtn = makeWoodButton(this, {
      x: boxX + boxW - 18,
      y: boxY + 13,
      w: 20,
      h: 17,
      label: 'X',
      fillHex: 0x6e2e34,
      hoverHex: 0x923d45,
      borderHex: 0xd18a7c,
      textColor: '#fff4dc',
      onClick: () => this.closeOverlays(),
    });
    overlay.add(closeBtn);

    // 2x2 grid of all 4 BONSAI_SPECIES
    const cardW = 182;
    const cardH = 57;
    const gapX = 8;
    const gapY = 6;
    const gridX = boxX + 12;
    const gridY = boxY + 28;
    const trophies = this.getActiveTrophies();

    for (let i = 0; i < BONSAI_SPECIES.length; i++) {
      const def = BONSAI_SPECIES[i];
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = gridX + col * (cardW + gapX);
      const cy = gridY + row * (cardH + gapY);

      const owned = store.state.bonsai.ownedSpecies.includes(def.id);
      const active = this.session.speciesId === def.id;
      const onShelf = trophies.includes(def.id);
      const canAfford = store.state.coins >= def.cost;

      const cardG = this.add.graphics();
      drawWoodPanel(
        cardG,
        cx,
        cy,
        cardW,
        cardH,
        active ? 0x463128 : owned ? 0x2f2124 : 0x261d24,
        active ? 0xf5c242 : owned ? 0x8b5d3c : 0x5c4c58,
        0.98,
      );
      // Soft concentric display disc behind 1x bonsai preview sprite (zero fillRect glow!)
      cardG.fillStyle(def.blossomColor, owned ? 0.14 : 0.06);
      cardG.fillCircle(cx + 27, cy + 28, 21);
      cardG.fillStyle(0xfff4d6, owned ? 0.12 : 0.04);
      cardG.fillCircle(cx + 27, cy + 28, 14);
      // Grounded shadow beneath pot
      cardG.fillStyle(0x140c16, 0.5);
      cardG.fillEllipse(cx + 27, cy + 48, 30, 5);
      overlay.add(cardG);

      // Crisp 1x bonsai_sheet sprite (48x48, frame 0..3)
      if (this.textures.exists('bonsai_sheet')) {
        const icon = this.add
          .image(cx + 27, cy + 48, 'bonsai_sheet', def.frame)
          .setOrigin(0.5, BONSAI_ORIGIN_Y)
          .setScale(1);
        if (!owned) icon.setAlpha(0.84);
        overlay.add(icon);
      }

      // Species name (EN/VI)
      const nameTxt = makePixelText(
        this,
        cx + 52,
        cy + 10,
        this.getSpeciesDisplayName(def, lang),
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: active ? '#ffe77a' : '#fff5de',
          originX: 0,
          originY: 0.5,
        },
      );
      fitPixelText(nameTxt, 124);
      overlay.add(nameTxt);

      // Flavor description (crisp plain pixel font, wrapped to 2 tidy lines)
      const flavorTxt = makePixelText(
        this,
        cx + 52,
        cy + 16,
        isVi ? def.flavorVi : def.flavor,
        {
          font: 'pixel_sm_plain',
          size: 13,
          color: '#dfd0ba',
          originX: 0,
          originY: 0,
          maxWidth: 123,
          lineSpacing: -3,
        },
      );
      overlay.add(flavorTxt);

      // Optional compact shelf badge on bottom-left
      if (onShelf) {
        overlay.add(
          makePixelText(this, cx + 52, cy + 45, isVi ? '★ KỆ' : '★ SHELF', {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#9cf5bc',
            originX: 0,
            originY: 0.5,
          }),
        );
      } else if (owned && !active) {
        overlay.add(
          makePixelText(this, cx + 52, cy + 45, isVi ? 'ĐÃ CÓ' : 'OWNED', {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#b9ad9e',
            originX: 0,
            originY: 0.5,
          }),
        );
      }

      // BUY XXg / SELECT / ACTIVE ✓ action button
      let btnLabel: string;
      let fillHex: number;
      let hoverHex: number;
      let borderHex: number;
      let textColor = '#fff6df';
      let btnW = 72;

      if (active && owned) {
        btnLabel = isVi ? 'ĐANG DÙNG ✓' : 'ACTIVE ✓';
        btnW = isVi ? 82 : 72;
        fillHex = 0x2d6b46;
        hoverHex = 0x398256;
        borderHex = 0x9ce8b2;
        textColor = '#fffbe0';
      } else if (owned) {
        btnLabel = isVi ? 'CHỌN' : 'SELECT';
        btnW = 64;
        fillHex = 0x5c3e2b;
        hoverHex = 0x7d553a;
        borderHex = 0xc28a52;
      } else {
        btnLabel = `${t(lang, 'buy')} ${def.cost}g`;
        btnW = 74;
        fillHex = canAfford ? 0x8d6122 : 0x3e3540;
        hoverHex = canAfford ? 0xb37c2d : 0x4c424f;
        borderHex = canAfford ? 0xf2c54b : 0x6f6270;
        textColor = canAfford ? '#fff8dc' : '#b2a6b5';
      }

      const actBtn = makeWoodButton(this, {
        x: cx + cardW - 6 - btnW / 2,
        y: cy + 45,
        w: btnW,
        h: 15,
        label: btnLabel,
        fillHex,
        hoverHex,
        borderHex,
        textColor,
        onClick: () => {
          if (active && owned) {
            this.closeOverlays();
            return;
          }
          const res = store.buyOrSelectBonsaiSpecies(def.id);
          if (!res.ok) {
            sound.mothBonk();
            const needMsg = isVi ? `Cần ${def.cost}g!` : `Need ${def.cost}g!`;
            spawnFloatingText(this, cx + cardW - 40, cy + 32, needMsg, '#ff9c8a', 9, 16, 800);
            return;
          }
          if (res.purchased) {
            sound.coin();
            spawnParticleBurst(this, cx + 27, cy + 28, 5, 7, 0xffe45e, 26, 940);
            const unlockMsg = isVi
              ? `Mở ${def.nameVi}! ★`
              : `${def.name} unlocked! ★`;
            spawnFloatingText(this, GAME_W / 2, boxY + 26, unlockMsg, '#ffe873', 9, 16, 980);
          }
          this.startNewSession(def.id);
          this.closeOverlays();
        },
      });
      overlay.add(actBtn);
    }

    // Cozy footer note linking to Cat Cottage Trophy Shelf
    const footerNote = isVi
      ? '• Chậu đã tỉa sẽ trưng trên Kệ Nhà Mèo! •'
      : '• Trimmed pots display in Cat Cottage! •';
    overlay.add(
      makePixelText(this, GAME_W / 2, boxY + boxH - 12, footerNote, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#e8d8be',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    this.syncMobileBridgeHud();
  }

  // ---------------------------------------------------------------------------
  // 9. Completion Card (depth = 930)
  // ---------------------------------------------------------------------------

  private triggerFinish(): void {
    if (this.exiting) return;
    if (this.resultOpen) return;

    if (!this.session.completed) {
      const summary = store.recordBonsaiFinish(this.session);
      this.lastFinishSummary = summary;
      this.previewTrophies = null;
      this.clearTwigHitZones();
      this.hoverTwigId = null;
      sound.victory();
      this.refreshTrophyAlcoves();
      this.refreshHud();

      // Lush celebratory blossoming petal & sparkle burst around freshly trimmed bonsai!
      const def = this.getSpeciesDef();
      this.pulseBonsaiSprite(1.12, 0.9);
      this.ringFlashes.push({
        x: CANOPY_CX,
        y: CANOPY_CY - 4,
        r0: 12,
        r1: 72,
        age: 0,
        life: 0.72,
        color: 0xffe87a,
      });
      this.ringFlashes.push({
        x: CANOPY_CX,
        y: CANOPY_CY - 4,
        r0: 8,
        r1: 52,
        age: 0,
        life: 0.58,
        color: def.blossomColor,
      });
      spawnParticleBurst(this, CANOPY_CX, CANOPY_CY - 6, 4, 14, def.leafColor, 48, 46);
      spawnParticleBurst(this, CANOPY_CX, CANOPY_CY - 10, 2, 10, 0xffe873, 52, 47);

      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        this.petals.push({
          x: CANOPY_CX + Math.cos(a) * 18,
          y: CANOPY_CY - 6 + Math.sin(a) * 14,
          vx: Math.cos(a) * (14 + Math.random() * 14),
          vy: 6 + Math.random() * 14,
          phase: i * 0.7,
          size: i % 2 === 0 ? 3 : 2,
          color: i % 3 === 0 ? def.blossomColor : i % 2 === 0 ? def.leafHi : def.leafColor,
          hiColor: 0xffffff,
          alpha: 1,
          foreground: true,
        });
      }
    }

    const summary: FinishSummary = this.lastFinishSummary ?? {
      harmony: this.session.harmonyScore,
      rank: this.session.rank,
      rewardCoins: this.session.rewardCoins,
      isNewBest: false,
    };
    this.openCompletionCard(summary);
  }

  private openCompletionCard(summary: FinishSummary): void {
    this.closeOverlays(false);
    this.resultOpen = true;

    const lang = this.getLang();
    const isVi = lang === 'vi';
    const def = this.getSpeciesDef();

    const boxW = 324;
    const boxH = 166;
    const boxX = Math.round((GAME_W - boxW) / 2); // 78
    const boxY = Math.round((GAME_H - boxH) / 2); // 52

    const overlay = this.add.container(0, 0).setDepth(930);
    this.resultOverlay = overlay;

    const scrim = this.add
      .rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x120c18, 0.56)
      .setInteractive();
    overlay.add(scrim);

    // 9-slice twilight-gold celebration panel
    overlay.add(this.makePanelFrame(boxX, boxY, boxW, boxH, 2, 0x2d202e, 0xe8b948));

    // ASCII 'X' button to dismiss card and admire the pruned bonsai
    const closeBtn = makeWoodButton(this, {
      x: boxX + boxW - 17,
      y: boxY + 13,
      w: 19,
      h: 16,
      label: 'X',
      fillHex: 0x62313b,
      hoverHex: 0x874351,
      borderHex: 0xd99e82,
      textColor: '#fff4dc',
      onClick: () => this.closeOverlays(),
    });
    overlay.add(closeBtn);

    // Header
    const header = isVi ? '★ HOÀN THÀNH BONSAI! ★' : '★ BONSAI COMPLETE! ★';
    overlay.add(
      makePixelText(this, GAME_W / 2 - 4, boxY + 16, header, {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe46e',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    const decoG = this.add.graphics();
    // Divider line
    decoG.fillStyle(0x1e1722, 0.9);
    decoG.fillRect(boxX + 12, boxY + 28, boxW - 24, 1);
    decoG.fillStyle(0xf5c84c, 0.5);
    decoG.fillRect(boxX + 12, boxY + 29, boxW - 24, 1);

    // Left pedestal showcase frame with concentric sunlit halo (wide enough for full EN/VI names!)
    const pedX = boxX + 12;
    const pedY = boxY + 37;
    const pedW = 106;
    const pedH = 82;
    drawWoodPanel(decoG, pedX, pedY, pedW, pedH, 0x221926, 0xb88446, 0.98);
    const medCx = pedX + pedW / 2;
    const medCy = pedY + 38;
    decoG.fillStyle(def.blossomColor, 0.16);
    decoG.fillCircle(medCx, medCy, 30);
    decoG.fillStyle(0xfff4d1, 0.18);
    decoG.fillCircle(medCx, medCy, 20);
    decoG.fillStyle(0x140d18, 0.55);
    decoG.fillEllipse(medCx, pedY + 60, 38, 6);
    overlay.add(decoG);

    if (this.textures.exists('bonsai_sheet')) {
      overlay.add(
        this.add
          .image(medCx, pedY + 60, 'bonsai_sheet', def.frame)
          .setOrigin(0.5, BONSAI_ORIGIN_Y)
          .setScale(1),
      );
    }
    const spLabel = makePixelText(
      this,
      medCx,
      pedY + 71,
      this.getSpeciesDisplayName(def, lang),
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#fff1d0',
        originX: 0.5,
        originY: 0.5,
      },
    );
    fitPixelText(spLabel, pedW - 8);
    overlay.add(spLabel);

    // Right stats column
    const statX = boxX + 126;
    const statW = boxW - 138;
    const rankColorHex =
      summary.rank === 'S' ? 0xffe45e : summary.rank === 'A' ? 0x7ef2a6 : 0x9ce2ff;
    const rankColorCss =
      summary.rank === 'S' ? '#ffe45e' : summary.rank === 'A' ? '#7ef2a6' : '#9ce2ff';

    // Crisp beveled Rank Medal badge
    const badgeW = 74;
    const badgeG = this.add.graphics();
    badgeG.fillStyle(0x1e1722, 1);
    badgeG.fillRect(statX, boxY + 38, badgeW, 24);
    badgeG.fillStyle(rankColorHex, 1);
    badgeG.fillRect(statX + 1, boxY + 39, badgeW - 2, 22);
    badgeG.fillStyle(0x281c2b, 1);
    badgeG.fillRect(statX + 3, boxY + 41, badgeW - 6, 18);
    overlay.add(badgeG);

    const rankText = isVi ? `HẠNG ${summary.rank} ★` : `RANK ${summary.rank} ★`;
    overlay.add(
      makePixelText(this, statX + badgeW / 2, boxY + 50, rankText, {
        font: 'pixel_lg_outline',
        size: 16,
        color: rankColorCss,
        originX: 0.5,
        originY: 0.5,
      }),
    );

    // Harmony % readout + NEW BEST! tag
    overlay.add(
      makePixelText(
        this,
        statX + badgeW + 8,
        boxY + 44,
        `${t(lang, 'bonsaiHarmony')}: ${summary.harmony}%`,
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#fff5de',
          originX: 0,
          originY: 0.5,
        },
      ),
    );
    if (summary.isNewBest) {
      overlay.add(
        makePixelText(this, statX + badgeW + 8, boxY + 56, `★ ${t(lang, 'newBest')}`, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe45e',
          originX: 0,
          originY: 0.5,
        }),
      );
    } else {
      overlay.add(
        makePixelText(
          this,
          statX + badgeW + 8,
          boxY + 56,
          `${t(lang, 'best')}: ${store.state.bonsai.bestHarmony}%`,
          {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#cfc2d4',
            originX: 0,
            originY: 0.5,
          },
        ),
      );
    }

    // Detailed trim breakdown line
    const totalBuds = this.session.twigs.filter((tw) => !tw.overgrown).length;
    const keptBuds = Math.max(0, totalBuds - this.session.healthySnipped);
    const detailLine = isVi
      ? `Cành ${this.session.overgrownSnipped}/${this.session.overgrownTotal} • Sương ${this.session.mistCount}/${this.session.targetMists} • Nụ ${keptBuds}/${totalBuds}`
      : `Twigs ${this.session.overgrownSnipped}/${this.session.overgrownTotal} • Mist ${this.session.mistCount}/${this.session.targetMists} • Buds ${keptBuds}/${totalBuds}`;
    const detailTxt = makePixelText(this, statX, boxY + 74, detailLine, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#dfe8dc',
      originX: 0,
      originY: 0.5,
    });
    fitPixelText(detailTxt, statW);
    overlay.add(detailTxt);

    // Reward coins pill
    const rwG = this.add.graphics();
    rwG.fillStyle(0x1e1722, 1);
    rwG.fillRect(statX, boxY + 86, statW, 19);
    rwG.fillStyle(0x523b26, 1);
    rwG.fillRect(statX + 1, boxY + 87, statW - 2, 17);
    rwG.fillStyle(0xf2c54b, 0.45);
    rwG.fillRect(statX + 1, boxY + 87, statW - 2, 1);
    overlay.add(rwG);

    if (this.textures.exists('icons')) {
      overlay.add(this.add.image(statX + 14, boxY + 95, 'icons', 0).setScale(0.8));
    }
    const rewardLabel = isVi
      ? `Thưởng: +${summary.rewardCoins}g`
      : `Reward: +${summary.rewardCoins}g`;
    overlay.add(
      makePixelText(this, statX + 26, boxY + 95, rewardLabel, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe56b',
        originX: 0,
        originY: 0.5,
      }),
    );

    // Saved to Cottage Trophy Shelf cozy note
    const shelfNote = isVi
      ? '✓ Đã lưu lên Kệ Nhà Mèo!'
      : '✓ Saved to Cottage Trophy Shelf!';
    overlay.add(
      makePixelText(this, statX, boxY + 114, shelfNote, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#9cf5bc',
        originX: 0,
        originY: 0.5,
      }),
    );

    // Bottom 3 action buttons: TRIM AGAIN | VISIT COTTAGE | GARDEN
    const btnY = boxY + boxH - 22;
    const againBtn = makeWoodButton(this, {
      x: boxX + 60,
      y: btnY,
      w: 88,
      h: 22,
      label: isVi ? 'TỈA TIẾP' : 'TRIM AGAIN',
      fillHex: 0x2d6b46,
      hoverHex: 0x3b8a5b,
      borderHex: 0x9ce8b2,
      textColor: '#fffbe0',
      onClick: () => {
        this.closeOverlays();
        this.startNewSession(this.session.speciesId);
      },
    });
    const cottageBtn = makeWoodButton(this, {
      x: boxX + 166,
      y: btnY,
      w: 106,
      h: 22,
      label: isVi ? 'THĂM NHÀ MÈO' : 'VISIT COTTAGE',
      fillHex: 0x8a5b26,
      hoverHex: 0xb07532,
      borderHex: 0xf0c252,
      textColor: '#fff8dc',
      onClick: () => this.exitToScene('CottageScene'),
    });
    const gardenBtn = makeWoodButton(this, {
      x: boxX + 268,
      y: btnY,
      w: 78,
      h: 22,
      label: t(lang, 'cottageExit'),
      fillHex: 0x5c3a28,
      hoverHex: 0x7d5034,
      borderHex: 0xb57c49,
      textColor: '#fff4dc',
      onClick: () => this.exitToScene('GardenScene'),
    });
    overlay.add([againBtn, cottageBtn, gardenBtn]);

    // Soft pop-in scale entrance
    overlay.setAlpha(0);
    this.tweens.add({
      targets: overlay,
      alpha: 1,
      duration: 190,
      ease: 'Quad.Out',
    });

    this.syncMobileBridgeHud();
  }

  private closeOverlays(syncBridge = true): void {
    if (this.speciesOverlay) {
      if (this.speciesOverlay.active) this.speciesOverlay.destroy(true);
      this.speciesOverlay = null;
    }
    if (this.resultOverlay) {
      if (this.resultOverlay.active) this.resultOverlay.destroy(true);
      this.resultOverlay = null;
    }
    this.speciesOpen = false;
    this.resultOpen = false;
    if (syncBridge) {
      this.syncMobileBridgeHud();
    }
  }

  private exitToScene(targetKey: string, payload?: object): void {
    if (this.exiting) return;
    this.exiting = true;
    this.closeOverlays(false);
    transitionToScene(this, targetKey, payload ?? {}, 'bayer');
  }

  // ---------------------------------------------------------------------------
  // 10. Keyboard, mobileBridge & window.__kittyDebug Hooks
  // ---------------------------------------------------------------------------

  private bindKeyboard(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    this.keySpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.keySpace.on('down', () => {
      if (this.hasActiveOverlay() || this.exiting) return;
      sound.unlock();
      this.snipNextOvergrown();
    });

    this.keyMist = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M);
    this.keyMist.on('down', () => {
      if (this.hasActiveOverlay() || this.exiting) return;
      sound.unlock();
      this.triggerMist();
    });

    this.keySpecies = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S);
    this.keySpecies.on('down', () => {
      if (this.exiting) return;
      sound.unlock();
      if (this.speciesOpen) this.closeOverlays();
      else this.openSpeciesDrawer();
    });

    this.keyEnter = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
    this.keyEnter.on('down', () => {
      if (this.exiting || this.speciesOpen) return;
      sound.unlock();
      if (this.resultOpen) {
        this.closeOverlays();
        this.startNewSession(this.session.speciesId);
      } else {
        this.triggerFinish();
      }
    });

    this.keyEsc = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.keyEsc.on('down', () => {
      if (this.exiting) return;
      sound.unlock();
      if (this.hasActiveOverlay()) {
        sound.uiClick();
        this.closeOverlays();
      } else {
        this.exitToScene('GardenScene');
      }
    });
  }

  private computeMobileActionLabel(lang: Lang): string {
    if (this.session.completed) {
      return lang === 'vi' ? 'CÂY MỚI ★' : 'NEW POT ★';
    }
    if (this.session.overgrownSnipped < this.session.overgrownTotal) {
      return lang === 'vi' ? 'TỈA ★' : 'SNIP ★';
    }
    if (this.session.mistCount < this.session.targetMists) {
      return lang === 'vi' ? 'PHUN ★' : 'MIST ★';
    }
    return lang === 'vi' ? 'XONG ★' : 'FINISH ★';
  }

  private registerMobileBridge(): void {
    const lang = this.getLang();
    const modalOpen = this.hasActiveOverlay();
    mobileBridge.setScene(
      'BonsaiScene',
      {
        onAction: () => {
          sound.unlock();
          this.snipNextOvergrown();
        },
        onFlipGrill: () => {
          sound.unlock();
          this.triggerMist();
        },
        onOpenModal: () => {
          sound.unlock();
          this.openSpeciesDrawer();
        },
        onOpenMenu: () => {
          sound.unlock();
          this.openSpeciesDrawer();
        },
        onCycleChapter: () => {
          sound.unlock();
          this.triggerFinish();
        },
        onCloseOverlay: () => {
          sound.unlock();
          this.closeOverlays();
        },
        onGoScene: (k, p) => this.exitToScene(k, p),
        onToggleLang: () => {
          store.updateSettings({ lang: store.state.settings.lang === 'en' ? 'vi' : 'en' });
          this.scene.restart({ speciesId: this.session.speciesId });
        },
      },
      {
        lang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        totalCats: CAT_BREEDS.length,
        zoneLabel: 'BONSAI',
        seasonLabel: `${this.session.harmonyScore}% • ${this.session.mistCount}/${this.session.targetMists}`,
        actionLabel: this.computeMobileActionLabel(lang),
        modalOpen,
        forceFit: modalOpen,
        focusNormX: 0.5,
      },
    );
  }

  private syncMobileBridgeHud(): void {
    if (!this.session || this.cleanedUp) return;
    const lang = this.getLang();
    const modalOpen = this.hasActiveOverlay();
    mobileBridge.updateHud({
      lang,
      coins: store.state.coins,
      fishCount: totalBagFishCount(store.state),
      ownedCats: store.state.ownedCats.length,
      totalCats: CAT_BREEDS.length,
      zoneLabel: 'BONSAI',
      seasonLabel: `${this.session.harmonyScore}% • ${this.session.mistCount}/${this.session.targetMists}`,
      actionLabel: this.computeMobileActionLabel(lang),
      modalOpen,
      forceFit: modalOpen,
      focusNormX: 0.5,
    });
  }

  private exposeDebugHooks(): void {
    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      openSpecies: () => this.openSpeciesDrawer(),
      closeOverlays: () => this.closeOverlays(),
      demoTrimming: () => this.runDemoTrimming(),
      finishDemo: () => this.runFinishDemo(),
      state: () => ({
        speciesId: this.session.speciesId,
        harmonyScore: this.session.harmonyScore,
        overgrownSnipped: this.session.overgrownSnipped,
        overgrownTotal: this.session.overgrownTotal,
        healthySnipped: this.session.healthySnipped,
        mistCount: this.session.mistCount,
        targetMists: this.session.targetMists,
        completed: this.session.completed,
        rank: this.session.rank,
        rewardCoins: this.session.rewardCoins,
        speciesOpen: this.speciesOpen,
        resultOpen: this.resultOpen,
        coins: store.state.coins,
        ownedSpecies: [...store.state.bonsai.ownedSpecies],
        savedTrophies: this.getActiveTrophies(),
        bestHarmony: store.state.bonsai.bestHarmony,
        totalTrimmed: store.state.bonsai.totalTrimmed,
      }),
    };
  }

  private runDemoTrimming(): void {
    this.closeOverlays(false);
    this.hintDismissed = false;
    this.hintTimerSec = 9.0;
    if (this.hintContainer?.active) {
      this.hintContainer.setAlpha(1).setVisible(!mobileBridge.isPortraitActive());
    }

    // In-memory miniature trophy alcoves showcasing Autumn Maple & Golden Hoa Mai
    this.previewTrophies = ['maple', 'plum'];
    this.refreshTrophyAlcoves();

    // Deterministic Sakura Cloud session with 4/8 overgrown twigs snipped & 2/3 misted!
    this.startNewSession('sakura', 2026, false);
    const overgrown = this.session.twigs.filter((tw) => tw.overgrown);
    const pickIndices = [0, 2, 4, 7];
    for (const idx of pickIndices) {
      const tw = overgrown[idx];
      if (tw) this.handleSnipTwig(tw.id, true);
    }
    this.triggerMist(true);
    this.triggerMist(true);

    // Highlight an inviting remaining overgrown twig with dotted gold snip ring
    const next = this.session.twigs.find((tw) => tw.overgrown && !tw.snipped);
    this.hoverTwigId = next ? next.id : null;

    // Seed light ambient dew sparkles & drifting sakura petals for vivid capture
    const def = this.getSpeciesDef('sakura');
    for (let i = 0; i < 8; i++) {
      this.dewDrops.push({
        x: CANOPY_CX - 34 + i * 11,
        y: CANOPY_CY - 22 + (i % 3) * 14,
        vx: -8,
        vy: 3,
        age: 0.1,
        life: 0.9,
        size: i % 2 === 0 ? 2 : 1,
        color: i % 2 === 0 ? 0xffffff : 0xa6f2ff,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.petals.push({
        x: 156 + i * 34,
        y: 86 + (i % 3) * 32,
        vx: 10,
        vy: 8,
        phase: i,
        size: i % 2 === 0 ? 3 : 2,
        color: i % 2 === 0 ? def.leafColor : def.leafHi,
        hiColor: def.blossomColor,
        alpha: 0.92,
        foreground: true,
      });
    }

    this.refreshHud();
    this.syncMobileBridgeHud();
    this.renderAura();
    this.renderTwigsAndBuds();
    this.renderFxLayer();
  }

  private runFinishDemo(): void {
    this.closeOverlays(false);
    if (this.session.completed) {
      this.startNewSession(this.session.speciesId, 2026, false);
    }
    for (const tw of this.session.twigs) {
      if (tw.overgrown && !tw.snipped) {
        this.handleSnipTwig(tw.id, true);
      }
    }
    while (this.session.mistCount < this.session.targetMists) {
      this.triggerMist(true);
    }
    this.triggerFinish();
  }

  // ---------------------------------------------------------------------------
  // 11. Clean Shutdown & Teardown
  // ---------------------------------------------------------------------------

  private cleanup(): void {
    if (this.cleanedUp) return;
    this.cleanedUp = true;

    this.unsubStore?.();
    this.unsubStore = null;
    this.unsubPortrait?.();
    this.unsubPortrait = null;

    this.keySpace?.removeAllListeners();
    this.keyMist?.removeAllListeners();
    this.keySpecies?.removeAllListeners();
    this.keyEnter?.removeAllListeners();
    this.keyEsc?.removeAllListeners();
    this.keySpace = undefined;
    this.keyMist = undefined;
    this.keySpecies = undefined;
    this.keyEnter = undefined;
    this.keyEsc = undefined;

    this.clearTwigHitZones();
    this.closeOverlays(false);

    if (this.postFx) {
      detachPostFX(this);
      this.postFx = null;
    }

    this.tweens?.killAll();
    this.clouds.length = 0;
    this.bamboo.length = 0;
    this.petals.length = 0;
    this.sunMotes.length = 0;
    this.steamWisps.length = 0;
    this.fallingTwigs.length = 0;
    this.dewDrops.length = 0;
    this.mistClouds.length = 0;
    this.ringFlashes.length = 0;
    this.shearsFx.length = 0;
    this.hudNodes.length = 0;
    this.speciesChips.length = 0;
    this.previewTrophies = null;
  }
}
