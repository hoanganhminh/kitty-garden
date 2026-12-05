import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { CAT_BREEDS, CAT_BREED_MAP } from '../data/cats.ts';
import { t, type Lang } from '../data/i18n.ts';
import {
  CAVERN_PROP_FRAME,
  ORE_DEFS,
  ORE_MAP,
  PICKAXE_DEFS,
  PICKAXE_MAP,
  RELIC_CATALOG,
  RELIC_MAP,
  computeRelicPerks,
  type OreId,
  type PickaxeId,
  type RelicDef,
  type RelicId,
  type RelicRarity,
} from '../data/relics.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import {
  playSceneEnterTransition,
  transitionToScene,
  type TransitionStyle,
} from '../fx/PixelTransition.ts';
import {
  MOLE_TIPS,
  applyNodeSwing,
  createExpeditionState,
  descendCavernFloor,
  evaluateSwingTiming,
  getMaxCavernStamina,
  interactCavernCameo,
  previewOreSellValue,
  totalOreCount,
  useCrystalSpring,
  type CavernExpeditionState,
  type CavernNode,
  type SwingGrade,
} from '../systems/cavernSim.ts';
import { totalBagFishCount, type CatInstanceState } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { store } from '../systems/store.ts';
import {
  bindAchievementToast,
  createCatRig,
  drawWoodPanel,
  fitPixelText,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
  tickCatIdleLife,
  type CatAvatarRig,
} from '../ui/PixelUi.ts';

const VIEW_W = 480;
const VIEW_H = 270;

const GROUND_TILE_Y = 206;
const GROUND_TILE_H = 64;
const GROUND_Y = 208;
const HERO_GROUND_Y = 206;
const HERO_MIN_X = 36;
const HERO_MAX_X = 446;
const HERO_SPEED = 86;

const EXIT_ARCH_X = 46;
const DESCENT_SHAFT_X = 448;
const INTERACT_RANGE = 44;
const SWING_COOLDOWN_SEC = 0.25;

const RELICS_PER_PAGE = 6;
const RELIC_PAGES = Math.ceil(RELIC_CATALOG.length / RELICS_PER_PAGE);

const DRAWER_X = 28;
const DRAWER_Y = 36;
const DRAWER_W = 424;
const DRAWER_H = 198;

const RARITY_STYLE: Record<
  RelicRarity,
  { border: number; fill: number; text: string; stars: string; labelEn: string; labelVi: string }
> = {
  common: {
    border: 0x7f9eb8,
    fill: 0x241d30,
    text: '#c8def0',
    stars: '•',
    labelEn: 'COMMON',
    labelVi: 'THƯỜNG',
  },
  rare: {
    border: 0x4cc78c,
    fill: 0x1c282b,
    text: '#82f5bc',
    stars: '★',
    labelEn: 'RARE',
    labelVi: 'HIẾM',
  },
  epic: {
    border: 0xb172f2,
    fill: 0x2a1c3b,
    text: '#dcb3ff',
    stars: '★★',
    labelEn: 'EPIC',
    labelVi: 'CỰC HIẾM',
  },
  legendary: {
    border: 0xf5c442,
    fill: 0x36271d,
    text: '#ffe278',
    stars: '★★★',
    labelEn: 'LEGEND',
    labelVi: 'HUYỀN THOẠI',
  },
};

const ORE_SHORT_EN: Record<OreId, string> = {
  quartz: 'QUARTZ',
  jade: 'JADE',
  amethyst: 'AMETH',
  stargold: 'GOLD',
};

const ORE_SHORT_VI: Record<OreId, string> = {
  quartz: 'BĂNG',
  jade: 'NGỌC',
  amethyst: 'TÍM',
  stargold: 'SAO',
};

const ORE_CODE: Record<OreId, string> = {
  quartz: 'Q',
  jade: 'J',
  amethyst: 'A',
  stargold: 'S',
};

const ORE_TIER_INDEX: Record<OreId, number> = {
  quartz: 0,
  jade: 1,
  amethyst: 2,
  stargold: 3,
};

type DrawerKind = 'forge' | 'relics';

interface CavernSceneData {
  __transStyle?: TransitionStyle;
  openDrawer?: DrawerKind;
  relicPage?: number;
}

interface FloorNodeVisual {
  node: CavernNode;
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  sprite: Phaser.GameObjects.Image | null;
  fallbackGfx: Phaser.GameObjects.Graphics | null;
  rubbleGfx: Phaser.GameObjects.Graphics;
  hit: Phaser.GameObjects.Rectangle;
  baseScale: number;
  seed: number;
  shakeTimer: number;
  hopOffsetY: number;
}

interface LanternMoth {
  x: number;
  y: number;
  baseY: number;
  vx: number;
  phase: number;
  wingPhase: number;
  color: number;
  radius: number;
}

interface MineralSparkle {
  x: number;
  y: number;
  phase: number;
  speed: number;
  color: number;
  size: number;
}

interface SteamWisp {
  nodeId: number;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  phase: number;
}

interface RelicBannerEntry {
  relicId: RelicId;
}

/**
 * Side-view underground Crystal Cavern Expedition & Relic Mining scene (`480x270`).
 * Combines 3-layer seamless crystal parallax, walkable Hero Mochi with dynamic concentric
 * headlamp lighting & animated held pickaxe, a tactile gold-zone timing-ring swing gauge,
 * Lucky Geodes, Crystal Springs, friendly Mole & Frog cameos, zero-loss cozy stamina recovery,
 * Pickaxe Forge & Ore Exchange drawer, and a paginated 12-item Museum Relic Shelf.
 */
export class CavernScene extends Phaser.Scene {
  private enterTransStyle: TransitionStyle = 'bayer';
  private pendingOpenDrawer: DrawerKind | null = null;
  private pendingRelicPage = 0;

  private exp!: CavernExpeditionState;
  private elapsedSec = 0;
  private hitstopTimer = 0;
  private exiting = false;
  private descending = false;
  private pointerConsumed = false;
  private cleanedUp = false;

  // Parallax layers
  private bgFarTile: Phaser.GameObjects.TileSprite | null = null;
  private bgMidTile: Phaser.GameObjects.TileSprite | null = null;
  private bgGroundTile: Phaser.GameObjects.TileSprite | null = null;
  private depthMistGfx!: Phaser.GameObjects.Graphics;

  // Portal arches (left exit ladder & right descent shaft)
  private archBackGfx!: Phaser.GameObjects.Graphics;
  private archFrontGfx!: Phaser.GameObjects.Graphics;
  private exitPromptContainer!: Phaser.GameObjects.Container;
  private exitPromptTxt!: Phaser.GameObjects.BitmapText;
  private descentPromptContainer!: Phaser.GameObjects.Container;
  private descentPromptTxt!: Phaser.GameObjects.BitmapText;
  private exitHovered = false;
  private descentHovered = false;

  // Dynamic lighting, aura & ambient pools
  private lightAuraGfx!: Phaser.GameObjects.Graphics;
  private ambientLifeGfx!: Phaser.GameObjects.Graphics;
  private nodeOverlayGfx!: Phaser.GameObjects.Graphics;
  private swingFxGfx!: Phaser.GameObjects.Graphics;
  private dimFlashGfx!: Phaser.GameObjects.Graphics;
  private moths: LanternMoth[] = [];
  private sparkles: MineralSparkle[] = [];
  private steamWisps: SteamWisp[] = [];
  private steamSpawnTimer = 0;

  // Floor nodes
  private nodeVisuals: FloorNodeVisual[] = [];
  private moleTipCursor = 0;

  // Hero Mochi & pickaxe
  private heroRig!: CatAvatarRig;
  private heroX = 92;
  private heroFacingRight = true;
  private heroWalkAnim = 0;
  private heroDustTimer = 0;
  private autoWalkX: number | null = null;
  private pendingNodeId: number | null = null;
  private pickaxeImg: Phaser.GameObjects.Image | null = null;
  private pickaxeFallbackGfx: Phaser.GameObjects.Graphics | null = null;
  private pickaxeSwingAngle = 0;
  private pickSwingState = { a: 0 };
  private isSwinging = false;
  private swingCooldown = 0;
  private swingFlashTimer = 0;
  private swingFlashX = 0;
  private swingFlashY = 0;
  private swingFlashColor = 0xffffff;

  // Timing ring gauge (floating above nearest active vein/geode within INTERACT_RANGE)
  private timingGfx!: Phaser.GameObjects.Graphics;
  private timingPhase = Math.PI * 0.5;
  private timingNeedlePos = 0.5;
  private timingLockedForDemo = false;
  private activeTargetNodeId: number | null = null;

  // Friendly cameo speech bubble
  private speechContainer: Phaser.GameObjects.Container | null = null;
  private speechTimer = 0;

  // Celebratory new relic floating banner queue
  private relicBannerQueue: RelicBannerEntry[] = [];
  private relicBannerShowing = false;
  private activeRelicBanner: Phaser.GameObjects.Container | null = null;

  // HUD nodes (hidden cleanly in portrait mode)
  private hudNodes: Phaser.GameObjects.GameObject[] = [];
  private floorBadgeTxt!: Phaser.GameObjects.BitmapText;
  private bestBadgeTxt!: Phaser.GameObjects.BitmapText;
  private staminaTxt!: Phaser.GameObjects.BitmapText;
  private staminaBarGfx!: Phaser.GameObjects.Graphics;
  private relicsBtnTxt: Phaser.GameObjects.BitmapText | null = null;
  private oreCountTxts: Partial<Record<OreId, Phaser.GameObjects.BitmapText>> = {};
  private pouchSellBtn: Phaser.GameObjects.Container | null = null;
  private pouchSellBtnTxt: Phaser.GameObjects.BitmapText | null = null;
  private pouchEmptyTxt: Phaser.GameObjects.BitmapText | null = null;
  private pouchCoinTxt!: Phaser.GameObjects.BitmapText;

  // Auto-fading ground hint
  private hintContainer: Phaser.GameObjects.Container | null = null;
  private hintTimerSec = 9.5;
  private hintActionsDone = 0;
  private hintDismissed = false;

  // Drawers & zero-loss out-of-stamina modal
  private drawerOpen: DrawerKind | null = null;
  private relicPage = 0;
  private drawerRoot: Phaser.GameObjects.Container | null = null;
  private drawerBody: Phaser.GameObjects.Container | null = null;
  private drawerCoinTxt: Phaser.GameObjects.BitmapText | null = null;
  private sleepyModalRoot: Phaser.GameObjects.Container | null = null;
  private sleepyModalOpen = false;
  private sleepyModalPrompted = false;

  // Input state
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null;
  private keyA: Phaser.Input.Keyboard.Key | null = null;
  private keyD: Phaser.Input.Keyboard.Key | null = null;
  private touchLeft = false;
  private touchRight = false;
  private lastFocusNormX = -1;

  // Subscriptions
  private unsubStore: (() => void) | null = null;
  private unsubPortrait: (() => void) | null = null;

  constructor() {
    super('CavernScene');
  }

  init(data?: CavernSceneData): void {
    this.enterTransStyle = data?.__transStyle ?? 'bayer';
    this.pendingOpenDrawer = data?.openDrawer ?? null;
    this.pendingRelicPage = data?.relicPage ?? 0;

    this.elapsedSec = 0;
    this.hitstopTimer = 0;
    this.exiting = false;
    this.descending = false;
    this.pointerConsumed = false;
    this.cleanedUp = false;
    this.heroX = 92;
    this.heroFacingRight = true;
    this.heroWalkAnim = 0;
    this.heroDustTimer = 0;
    this.autoWalkX = null;
    this.pendingNodeId = null;
    this.pickaxeSwingAngle = 0;
    this.pickSwingState.a = 0;
    this.isSwinging = false;
    this.swingCooldown = 0;
    this.swingFlashTimer = 0;
    this.timingPhase = Math.PI * 0.5;
    this.timingNeedlePos = 0.5;
    this.timingLockedForDemo = false;
    this.activeTargetNodeId = null;
    this.speechContainer = null;
    this.speechTimer = 0;
    this.relicBannerQueue = [];
    this.relicBannerShowing = false;
    this.activeRelicBanner = null;
    this.hudNodes = [];
    this.nodeVisuals = [];
    this.oreCountTxts = {};
    this.drawerOpen = null;
    this.relicPage = 0;
    this.drawerRoot = null;
    this.drawerBody = null;
    this.drawerCoinTxt = null;
    this.sleepyModalRoot = null;
    this.sleepyModalOpen = false;
    this.sleepyModalPrompted = false;
    this.hintTimerSec = 9.5;
    this.hintActionsDone = 0;
    this.hintDismissed = false;
    this.exitHovered = false;
    this.descentHovered = false;
    this.touchLeft = false;
    this.touchRight = false;
    this.lastFocusNormX = -1;
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x110d1e);
    sound.playBgm('glacier');
    store.recordCavernVisit();

    const visitSeed = 2026 + (store.state.cavern.visits || 1) * 197 + (Date.now() & 0x3fff);
    this.exp = createExpeditionState(store.state.cavern, visitSeed);
    this.moleTipCursor = (store.state.cavern.visits || 0) % MOLE_TIPS.length;

    this.buildParallaxLayers();
    this.buildPortalArches();

    this.lightAuraGfx = this.add.graphics().setDepth(30);
    this.nodeOverlayGfx = this.add.graphics().setDepth(55);
    this.swingFxGfx = this.add.graphics().setDepth(86);
    this.ambientLifeGfx = this.add.graphics().setDepth(110);
    this.timingGfx = this.add.graphics().setDepth(160);
    this.dimFlashGfx = this.add.graphics().setDepth(900);

    this.initAmbientPools();
    this.rebuildFloorNodes();
    this.buildHeroAndPickaxe();
    this.buildHud();
    this.buildGroundHint();
    this.bindInputs();

    bindAchievementToast(
      this,
      (fn) => store.onAchievement(fn),
      () => store.state.settings.lang,
    );

    this.unsubStore = store.subscribe(() => {
      if (!this.sys.isActive()) return;
      this.syncStaminaCapFromState(false);
      this.syncPickaxeVisual();
      this.refreshHud();
      if (this.drawerCoinTxt?.active) {
        this.drawerCoinTxt.setText(`${store.state.coins}g`);
      }
      this.pushMobileSnapshot(false);
    });

    this.unsubPortrait = mobileBridge.onPortraitChange(() => {
      if (!this.sys.isActive()) return;
      this.syncHudPortraitVisibility();
    });

    this.registerMobileBridge();
    this.exposeDebugHooks();
    this.updateParallaxScroll();
    this.drawDynamicLighting(0);
    this.drawAmbientLife(0);
    this.updateTimingGauge(0);

    if (this.pendingOpenDrawer) {
      this.openDrawer(this.pendingOpenDrawer, this.pendingRelicPage);
      this.pendingOpenDrawer = null;
    }

    playSceneEnterTransition(this, this.enterTransStyle);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.cleanup, this);
  }

  update(_time: number, deltaMs: number): void {
    if (this.cleanedUp || !this.sys.isActive()) return;
    const rawDt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      this.drawSwingFlash(rawDt);
      return;
    }

    this.elapsedSec += rawDt;
    if (this.swingCooldown > 0) {
      this.swingCooldown = Math.max(0, this.swingCooldown - rawDt);
    }

    const blocked = this.exiting || this.descending || this.drawerOpen !== null || this.sleepyModalOpen;
    this.updateHeroMovement(rawDt, blocked);
    this.updateParallaxScroll();
    this.updateNodeAnimations(rawDt);
    this.updateAmbientPools(rawDt);
    this.drawDynamicLighting(this.elapsedSec);
    this.drawNodeOverlays();
    this.drawSwingFlash(rawDt);
    this.drawAmbientLife(this.elapsedSec);
    this.updatePortalPrompts();
    this.updateTimingGauge(rawDt);
    this.updateSpeechBubble(rawDt);
    this.updateGroundHint(rawDt);
  }

  // ---------------------------------------------------------------------------
  // Texture Safety Helpers
  // ---------------------------------------------------------------------------

  private hasCavernFrame(frame: number): boolean {
    if (!this.textures.exists('cavern_sheet')) return false;
    return this.textures.get('cavern_sheet').has(String(frame));
  }

  private getFloorThemeColor(depth: number): number {
    if (depth >= 4) return 0xffd54a; // Star-gold shimmer
    if (depth === 3) return 0xc585ff; // Amethyst glow
    if (depth === 2) return 0x5be39d; // Moss jade glow
    return 0x7be7f7; // Ice quartz cyan
  }

  private getNodeAuraColor(node: CavernNode): number {
    if (node.kind === 'geode') return 0xd291ff;
    if (node.kind === 'spring') return 0x4ef0e0;
    if (node.kind === 'mole') return 0xffd27a;
    if (node.kind === 'frog') return 0x7ef2a6;
    const def = node.oreId ? ORE_MAP[node.oreId] : ORE_MAP.quartz;
    return def?.colorHex ?? 0xbfe9ff;
  }

  // ---------------------------------------------------------------------------
  // 3-Layer Parallax Crystal Cavern & Fallbacks
  // ---------------------------------------------------------------------------

  private buildParallaxLayers(): void {
    const hasFar = this.textures.exists('bg_cavern_far');
    const hasMid = this.textures.exists('bg_cavern_mid');
    const hasGround = this.textures.exists('bg_cavern_ground');

    if (hasFar) {
      this.bgFarTile = this.add
        .tileSprite(0, 0, VIEW_W, VIEW_H, 'bg_cavern_far')
        .setOrigin(0, 0)
        .setDepth(0);
    } else {
      this.drawFallbackFar(this.add.graphics().setDepth(0));
    }

    this.depthMistGfx = this.add.graphics().setDepth(6);

    if (hasMid) {
      this.bgMidTile = this.add
        .tileSprite(0, 0, VIEW_W, VIEW_H, 'bg_cavern_mid')
        .setOrigin(0, 0)
        .setDepth(10);
    } else {
      this.drawFallbackMid(this.add.graphics().setDepth(10));
    }

    if (hasGround) {
      this.bgGroundTile = this.add
        .tileSprite(0, GROUND_TILE_Y, VIEW_W, GROUND_TILE_H, 'bg_cavern_ground')
        .setOrigin(0, 0)
        .setDepth(20);
    } else {
      this.drawFallbackGround(this.add.graphics().setDepth(20));
    }
  }

  private drawFallbackFar(g: Phaser.GameObjects.Graphics): void {
    // Rich dark slate-indigo vertical cavern gradient with subtle Bayer-style band steps
    const bands: readonly [number, number, number][] = [
      [0, 44, 0x0e0c1b],
      [44, 42, 0x15132a],
      [86, 44, 0x1c1b38],
      [130, 42, 0x222444],
      [172, 38, 0x282d4f],
    ];
    for (const [y, h, hex] of bands) {
      g.fillStyle(hex, 1);
      g.fillRect(0, y, VIEW_W, h);
      if (y > 0) {
        for (let x = 0; x < VIEW_W; x += 4) {
          g.fillRect(x, y - 2, 2, 2);
          g.fillRect(x + 2, y - 4, 2, 1);
        }
      }
    }
    // Distant vault stalactites
    g.fillStyle(0x110e21, 1);
    for (let x = 0; x < VIEW_W; x += 22) {
      const h = 18 + ((x * 13) % 28);
      g.fillRect(x, 0, 14, Math.round(h * 0.55));
      g.fillRect(x + 3, Math.round(h * 0.55), 8, Math.round(h * 0.28));
      g.fillRect(x + 5, Math.round(h * 0.83), 4, Math.round(h * 0.22));
    }
    // Distant glowing crystal spires
    const spireXs = [92, 174, 268, 356, 412];
    const spireCols = [0x4c9ec4, 0x7b56b3, 0x3ea894, 0x9b6bd6, 0x4c9ec4];
    for (let i = 0; i < spireXs.length; i++) {
      const sx = spireXs[i];
      const col = spireCols[i];
      g.fillStyle(col, 0.14);
      g.fillCircle(sx, 168, 22);
      g.fillStyle(col, 0.36);
      g.fillRect(sx - 3, 146, 6, 48);
      g.fillRect(sx - 1, 138, 2, 10);
      g.fillRect(sx + 4, 158, 4, 34);
      g.fillRect(sx - 7, 162, 4, 30);
    }
  }

  private drawFallbackMid(g: Phaser.GameObjects.Graphics): void {
    // Mid-ground limestone cavern pillars
    const pillars = [12, 146, 306, 462];
    for (const px of pillars) {
      g.fillStyle(0x1a172c, 0.92);
      g.fillRect(px - 10, 0, 20, GROUND_Y);
      g.fillStyle(0x282640, 0.85);
      g.fillRect(px - 6, 0, 8, GROUND_Y);
      g.fillStyle(0x3a3b5c, 0.45);
      g.fillRect(px - 5, 0, 2, GROUND_Y);
    }
    // Upper rocky ceiling lip
    g.fillStyle(0x151124, 1);
    g.fillRect(0, 0, VIEW_W, 24);
    for (let x = 0; x < VIEW_W; x += 30) {
      const drop = 10 + ((x * 7) % 18);
      g.fillRect(x, 22, 18, drop);
      g.fillRect(x + 4, 22 + drop, 10, 6);
    }
  }

  private drawFallbackGround(g: Phaser.GameObjects.Graphics): void {
    // Crisp dark-outlined stone cavern floor lip (y = 206..270)
    g.fillStyle(0x181224, 1);
    g.fillRect(0, GROUND_TILE_Y, VIEW_W, GROUND_TILE_H);
    g.fillStyle(0x525d7d, 1);
    g.fillRect(0, GROUND_Y - 1, VIEW_W, 2);
    g.fillStyle(0x3a405c, 1);
    g.fillRect(0, GROUND_Y + 1, VIEW_W, 9);
    g.fillStyle(0x28293f, 1);
    g.fillRect(0, GROUND_Y + 10, VIEW_W, 18);
    g.fillStyle(0x1b192b, 1);
    g.fillRect(0, GROUND_Y + 28, VIEW_W, 34);
    for (let x = 6; x < VIEW_W; x += 28) {
      g.fillStyle(0x1e1b2f, 1);
      g.fillRect(x, GROUND_Y + 4, 24, 1);
      g.fillStyle(0x47506e, 0.75);
      g.fillRect(x + 2, GROUND_Y + 1, 18, 2);
      g.fillStyle(x % 56 === 6 ? 0x67e8f0 : 0xc084fc, 0.55);
      g.fillRect(x + 11, GROUND_Y + 16 + ((x * 3) % 14), 2, 2);
    }
  }

  private updateParallaxScroll(): void {
    const depthIdx = Math.max(0, this.exp.depth - 1);
    const heroOffset = this.heroX - VIEW_W * 0.5;
    if (this.bgFarTile) {
      this.bgFarTile.tilePositionX = Math.round(heroOffset * 0.08 + depthIdx * 84);
    }
    if (this.bgMidTile) {
      this.bgMidTile.tilePositionX = Math.round(heroOffset * 0.2 + depthIdx * 148);
    }
    if (this.bgGroundTile) {
      // Shift ground only per floor so nodes & Mochi stay firmly planted with zero foot sliding
      this.bgGroundTile.tilePositionX = (depthIdx * 64) % VIEW_W;
    }
  }

  // ---------------------------------------------------------------------------
  // Left Rope-Ladder Exit Arch & Right Glowing Descent Shaft
  // ---------------------------------------------------------------------------

  private buildPortalArches(): void {
    this.archBackGfx = this.add.graphics().setDepth(18);
    this.archFrontGfx = this.add.graphics().setDepth(24);
    this.redrawPortalArches();

    const lang = store.state.settings.lang;

    // Left rope-ladder exit hitbox (x = 46, grounded at GROUND_Y)
    const exitHit = this.add
      .rectangle(EXIT_ARCH_X, GROUND_Y - 36, 46, 80, 0x000000, 0)
      .setDepth(65)
      .setInteractive({ useHandCursor: true });
    exitHit.on('pointerover', () => {
      this.exitHovered = true;
      sound.uiHover();
    });
    exitHit.on('pointerout', () => {
      this.exitHovered = false;
    });
    exitHit.on('pointerdown', () => {
      this.pointerConsumed = true;
      if (this.drawerOpen || this.sleepyModalOpen || this.exiting || this.descending) return;
      sound.unlock();
      this.exitToGarden();
    });

    this.exitPromptContainer = this.add.container(EXIT_ARCH_X + 2, GROUND_Y - 68).setDepth(155);
    const exitPillBg = this.add.graphics();
    exitPillBg.fillStyle(0x16101e, 0.86);
    exitPillBg.fillRect(-28, -8, 56, 14);
    exitPillBg.lineStyle(1, 0xd9a152, 0.9);
    exitPillBg.strokeRect(-28, -8, 56, 14);
    this.exitPromptTxt = makePixelText(
      this,
      0,
      -1,
      lang === 'vi' ? '◀ VỀ VƯỜN' : '◀ GARDEN',
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe8a8',
        originX: 0.5,
        originY: 0.5,
      },
    );
    fitPixelText(this.exitPromptTxt, 52);
    this.exitPromptContainer.add([exitPillBg, this.exitPromptTxt]);

    // Right glowing descent shaft hitbox (x = 448, grounded at GROUND_Y)
    const descHit = this.add
      .rectangle(DESCENT_SHAFT_X - 4, GROUND_Y - 34, 48, 76, 0x000000, 0)
      .setDepth(65)
      .setInteractive({ useHandCursor: true });
    descHit.on('pointerover', () => {
      this.descentHovered = true;
      sound.uiHover();
    });
    descHit.on('pointerout', () => {
      this.descentHovered = false;
    });
    descHit.on('pointerdown', () => {
      this.pointerConsumed = true;
      if (this.drawerOpen || this.sleepyModalOpen || this.exiting || this.descending) return;
      sound.unlock();
      this.tryDescendFloor();
    });

    this.descentPromptContainer = this.add.container(DESCENT_SHAFT_X - 10, GROUND_Y - 66).setDepth(155);
    const descPillBg = this.add.graphics();
    descPillBg.fillStyle(0x121924, 0.88);
    descPillBg.fillRect(-26, -8, 52, 14);
    descPillBg.lineStyle(1, 0x6ee8d8, 0.92);
    descPillBg.strokeRect(-26, -8, 52, 14);
    this.descentPromptTxt = makePixelText(this, 0, -1, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#a8fff2',
      originX: 0.5,
      originY: 0.5,
    });
    this.descentPromptContainer.add([descPillBg, this.descentPromptTxt]);
    this.refreshDescentPromptText();
  }

  private redrawPortalArches(): void {
    const back = this.archBackGfx;
    const front = this.archFrontGfx;
    back.clear();
    front.clear();

    // --- LEFT: Rope-Ladder Exit Arch at x = 46, y = GROUND_Y ---
    const lx = EXIT_ARCH_X;
    // Recessed chimney opening behind ground lip
    back.fillStyle(0x161221, 0.92);
    back.fillRect(lx - 18, GROUND_Y - 58, 36, 58);
    back.fillStyle(0x241d31, 0.95);
    back.fillRect(lx - 15, GROUND_Y - 54, 30, 54);
    // Warm sunlit sky trickle down the upper shaft (soft concentric circles)
    back.fillStyle(0xffcb78, 0.08);
    back.fillCircle(lx, GROUND_Y - 60, 28);
    back.fillStyle(0xffe09c, 0.14);
    back.fillCircle(lx, GROUND_Y - 64, 17);
    back.fillStyle(0xfff1c4, 0.18);
    back.fillCircle(lx, GROUND_Y - 68, 9);

    // Timber arch frame planted solidly at GROUND_Y
    front.fillStyle(0x1c1420, 1);
    front.fillRect(lx - 19, GROUND_Y - 56, 6, 57);
    front.fillRect(lx + 13, GROUND_Y - 56, 6, 57);
    front.fillRect(lx - 21, GROUND_Y - 60, 42, 7);
    // Warm oak posts
    front.fillStyle(0x6e442b, 1);
    front.fillRect(lx - 18, GROUND_Y - 55, 4, 55);
    front.fillRect(lx + 14, GROUND_Y - 55, 4, 55);
    front.fillRect(lx - 20, GROUND_Y - 59, 40, 5);
    // Top bevel highlights
    front.fillStyle(0xa86f44, 1);
    front.fillRect(lx - 18, GROUND_Y - 55, 1, 54);
    front.fillRect(lx + 14, GROUND_Y - 55, 1, 54);
    front.fillRect(lx - 19, GROUND_Y - 59, 38, 1);
    // Brass corner brackets
    front.fillStyle(0xe8b954, 1);
    front.fillRect(lx - 18, GROUND_Y - 58, 3, 2);
    front.fillRect(lx + 15, GROUND_Y - 58, 3, 2);
    // Hanging rope ladder reaching from top of screen down onto the stone lip
    const ropeL = lx - 7;
    const ropeR = lx + 6;
    front.fillStyle(0x1c1420, 1);
    front.fillRect(ropeL - 1, 26, 3, GROUND_Y - 26);
    front.fillRect(ropeR - 1, 26, 3, GROUND_Y - 26);
    front.fillStyle(0xc49c68, 1);
    front.fillRect(ropeL, 26, 1, GROUND_Y - 26);
    front.fillRect(ropeR, 26, 1, GROUND_Y - 26);
    for (let ry = GROUND_Y - 6; ry >= 32; ry -= 11) {
      front.fillStyle(0x1c1420, 1);
      front.fillRect(ropeL - 2, ry - 1, ropeR - ropeL + 5, 4);
      front.fillStyle(0x9a683f, 1);
      front.fillRect(ropeL - 1, ry, ropeR - ropeL + 3, 2);
      front.fillStyle(0xc99463, 1);
      front.fillRect(ropeL - 1, ry, ropeR - ropeL + 3, 1);
    }
    // Little warm brass lantern hung on right post
    const lanX = lx + 19;
    const lanY = GROUND_Y - 40;
    front.fillStyle(0x1c1420, 1);
    front.fillRect(lx + 17, lanY - 5, 4, 2);
    front.fillRect(lanX - 3, lanY - 3, 6, 8);
    front.fillStyle(0xffe280, 1);
    front.fillRect(lanX - 2, lanY - 1, 4, 4);
    front.fillStyle(0xfffbe0, 1);
    front.fillRect(lanX - 1, lanY, 2, 2);
    front.fillStyle(0xb8843b, 1);
    front.fillRect(lanX - 2, lanY - 3, 4, 2);
    front.fillRect(lanX - 2, lanY + 3, 4, 2);

    // --- RIGHT: Glowing Descent Shaft / Crystal Steps at x = 448, y = GROUND_Y ---
    const rx = DESCENT_SHAFT_X;
    const nextCol = this.getFloorThemeColor(this.exp.depth + 1);
    // Dark recessed tunnel stone arch
    back.fillStyle(0x100d1c, 0.96);
    back.fillRect(rx - 22, GROUND_Y - 54, 44, 56);
    back.fillStyle(0x191830, 0.92);
    back.fillRect(rx - 18, GROUND_Y - 49, 36, 51);
    // Outer stone voussoirs framing the shaft
    front.fillStyle(0x1b1526, 1);
    front.fillRect(rx - 24, GROUND_Y - 52, 6, 53);
    front.fillRect(rx - 22, GROUND_Y - 57, 46, 7);
    front.fillStyle(0x3f4363, 1);
    front.fillRect(rx - 23, GROUND_Y - 51, 4, 51);
    front.fillRect(rx - 21, GROUND_Y - 56, 44, 5);
    front.fillStyle(0x636b94, 0.85);
    front.fillRect(rx - 22, GROUND_Y - 56, 42, 1);
    front.fillRect(rx - 23, GROUND_Y - 51, 1, 49);

    // Glowing descending crystal stone steps
    const steps: readonly [number, number, number][] = [
      [rx - 15, GROUND_Y - 3, 28],
      [rx - 11, GROUND_Y - 11, 26],
      [rx - 6, GROUND_Y - 19, 24],
      [rx - 1, GROUND_Y - 27, 22],
    ];
    for (let i = 0; i < steps.length; i++) {
      const [sx, sy, sw] = steps[i];
      front.fillStyle(0x161224, 1);
      front.fillRect(sx - 1, sy - 1, sw + 2, 6);
      front.fillStyle(0x2e3554, 1);
      front.fillRect(sx, sy, sw, 4);
      front.fillStyle(nextCol, 0.42 + i * 0.14);
      front.fillRect(sx + 1, sy, sw - 2, 1);
    }

    // Embedded glowing crystal clusters gripping the shaft arch
    const drawMiniCrystal = (cx: number, cy: number, h: number, w: number) => {
      front.fillStyle(0x181124, 1);
      front.fillRect(cx - 1, cy - h - 1, w + 2, h + 2);
      front.fillStyle(nextCol, 0.92);
      front.fillRect(cx, cy - h, w, h);
      front.fillStyle(0xffffff, 0.72);
      front.fillRect(cx, cy - h, 1, Math.max(2, h - 2));
    };
    drawMiniCrystal(rx - 22, GROUND_Y - 40, 11, 4);
    drawMiniCrystal(rx - 18, GROUND_Y - 44, 8, 3);
    drawMiniCrystal(rx - 12, GROUND_Y - 55, 7, 3);
    drawMiniCrystal(rx + 4, GROUND_Y - 55, 9, 4);
    drawMiniCrystal(rx - 21, GROUND_Y - 1, 10, 4);
    drawMiniCrystal(rx - 17, GROUND_Y - 1, 6, 3);
  }

  private refreshDescentPromptText(): void {
    if (!this.descentPromptTxt?.active) return;
    const lang = store.state.settings.lang;
    const nextFloor = this.exp.depth + 1;
    this.descentPromptTxt.setText(lang === 'vi' ? `T${nextFloor} ▶` : `F${nextFloor} ▶`);
  }

  private updatePortalPrompts(): void {
    const hideAll = this.drawerOpen !== null || this.sleepyModalOpen || this.exiting || this.descending;
    const nearExit = Math.abs(this.heroX - EXIT_ARCH_X) <= 34;
    const nearDescent = Math.abs(this.heroX - DESCENT_SHAFT_X) <= 42;
    const bob = Math.round(Math.sin(this.elapsedSec * 3.1) * 1.5);

    this.exitPromptContainer
      .setVisible(!hideAll && (this.exitHovered || nearExit))
      .setY(GROUND_Y - 70 + bob);

    // Subtle persistent beacon for the descent shaft (brightens on hover/proximity)
    const showDesc = !hideAll;
    this.descentPromptContainer
      .setVisible(showDesc)
      .setAlpha(this.descentHovered || nearDescent ? 1 : 0.72)
      .setY(GROUND_Y - 68 + bob);
  }

  // ---------------------------------------------------------------------------
  // Ambient Life Pools (10 Lantern-Moths, 22 Mineral Sparkles, Spring Steam)
  // ---------------------------------------------------------------------------

  private initAmbientPools(): void {
    const mothColors = [0x7bf5ff, 0xffe278, 0xd49eff, 0x7ef2b8];
    this.moths = [];
    for (let i = 0; i < 10; i++) {
      const baseY = 58 + ((i * 29 + 17) % 118);
      this.moths.push({
        x: 34 + ((i * 53 + 19) % (VIEW_W - 68)),
        y: baseY,
        baseY,
        vx: (i % 2 === 0 ? 1 : -1) * (5.5 + (i % 4) * 2.2),
        phase: i * 1.37,
        wingPhase: i * 2.1,
        color: mothColors[i % mothColors.length],
        radius: i % 3 === 0 ? 3 : 2,
      });
    }

    const sparkColors = [0xbfe9ff, 0x84f2b8, 0xdbb0ff, 0xffe680, 0xffffff];
    this.sparkles = [];
    for (let i = 0; i < 22; i++) {
      this.sparkles.push({
        x: 16 + ((i * 67 + 11) % (VIEW_W - 32)),
        y: 34 + ((i * 37 + 13) % (GROUND_Y - 46)),
        phase: i * 0.91,
        speed: 1.5 + (i % 5) * 0.45,
        color: sparkColors[i % sparkColors.length],
        size: i % 6 === 0 ? 2 : 1,
      });
    }

    this.steamWisps = [];
    this.steamSpawnTimer = 0;
  }

  private updateAmbientPools(dt: number): void {
    for (const m of this.moths) {
      m.x += m.vx * dt;
      if (m.x < 18) {
        m.x = 18;
        m.vx = Math.abs(m.vx);
      } else if (m.x > VIEW_W - 18) {
        m.x = VIEW_W - 18;
        m.vx = -Math.abs(m.vx);
      }
      m.phase += dt * 1.9;
      m.wingPhase += dt * 14.5;
      m.y = m.baseY + Math.sin(m.phase) * 7.5;
    }

    // Spawn rising steam wisps from active Crystal Springs
    this.steamSpawnTimer -= dt;
    if (this.steamSpawnTimer <= 0) {
      this.steamSpawnTimer = 0.28;
      for (const n of this.exp.nodes) {
        if (n.kind === 'spring' && !n.interacted && this.steamWisps.length < 18) {
          this.steamWisps.push({
            nodeId: n.id,
            x: n.x + (Math.random() - 0.5) * 14,
            y: GROUND_Y - 9 - Math.random() * 4,
            vy: -(11 + Math.random() * 7),
            life: 0,
            maxLife: 1.15 + Math.random() * 0.45,
            phase: Math.random() * Math.PI * 2,
          });
        }
      }
    }

    for (let i = this.steamWisps.length - 1; i >= 0; i--) {
      const w = this.steamWisps[i];
      w.life += dt;
      if (w.life >= w.maxLife) {
        this.steamWisps.splice(i, 1);
        continue;
      }
      w.y += w.vy * dt;
      w.x += Math.sin(this.elapsedSec * 3.4 + w.phase) * 5.2 * dt;
    }
  }

  private drawDynamicLighting(timeSec: number): void {
    // Distant subtle floor-tinted mist glow (concentric circles only!)
    const mist = this.depthMistGfx;
    mist.clear();
    const floorCol = this.getFloorThemeColor(this.exp.depth);
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 1.1);
    mist.fillStyle(floorCol, 0.045 + pulse * 0.02);
    mist.fillCircle(148, 128, 72);
    mist.fillCircle(332, 118, 66);
    mist.fillStyle(floorCol, 0.03);
    mist.fillCircle(240, 152, 92);

    // Mid-ground & floor auras + Mochi's dynamic concentric headlamp beam cone
    const g = this.lightAuraGfx;
    g.clear();

    // Left exit lantern warm breathing aura
    const lanPulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
    const lanX = EXIT_ARCH_X + 19;
    const lanY = GROUND_Y - 39;
    g.fillStyle(0xffc966, 0.055 + lanPulse * 0.02);
    g.fillCircle(lanX, lanY, 26);
    g.fillStyle(0xffe08a, 0.1 + lanPulse * 0.025);
    g.fillCircle(lanX, lanY, 14);
    g.fillStyle(0xfff4c2, 0.16);
    g.fillCircle(lanX, lanY, 6);

    // Right descent shaft luminous beacon
    const nextCol = this.getFloorThemeColor(this.exp.depth + 1);
    const shaftPulse = 0.5 + 0.5 * Math.sin(timeSec * 2.4 + 0.8);
    g.fillStyle(nextCol, 0.06 + shaftPulse * 0.025);
    g.fillCircle(DESCENT_SHAFT_X - 2, GROUND_Y - 26, 36);
    g.fillStyle(nextCol, 0.11 + shaftPulse * 0.035);
    g.fillCircle(DESCENT_SHAFT_X + 2, GROUND_Y - 24, 21);
    g.fillStyle(0xffffff, 0.08 + shaftPulse * 0.03);
    g.fillCircle(DESCENT_SHAFT_X + 4, GROUND_Y - 22, 10);

    // Per-node soft ambient concentric fillCircle aura
    for (const v of this.nodeVisuals) {
      const n = v.node;
      if (n.depleted) continue;
      const col = this.getNodeAuraColor(n);
      const dimmed = (n.kind === 'spring' || n.kind === 'mole' || n.kind === 'frog') && n.interacted;
      const mult = dimmed ? 0.28 : 1;
      const np = 0.5 + 0.5 * Math.sin(timeSec * (n.kind === 'geode' ? 3.8 : 2.3) + v.seed);
      const cy = GROUND_Y - 12;

      g.fillStyle(col, (0.055 + np * 0.025) * mult);
      g.fillCircle(n.x, cy, n.kind === 'geode' || n.kind === 'spring' ? 28 : 22);
      g.fillStyle(col, (0.11 + np * 0.035) * mult);
      g.fillCircle(n.x, cy, n.kind === 'geode' ? 16 : 13);
      if (n.kind === 'geode' && !n.depleted) {
        // Secondary warm gold rainbow sheen inside lucky geode aura
        g.fillStyle(0xffe066, 0.09 + (1 - np) * 0.04);
        g.fillCircle(n.x + 2, cy - 3, 10);
      }
      if (n.kind === 'spring' && !n.interacted) {
        g.fillStyle(0xc8fff9, 0.12 + np * 0.04);
        g.fillCircle(n.x, GROUND_Y - 7, 9);
      }
    }

    // Mochi's soft concentric headlamp beam cone (strictly concentric circles, ZERO fillRect!)
    const dir = this.heroFacingRight ? 1 : -1;
    const headX = Math.round(this.heroX + dir * 6);
    const headY = HERO_GROUND_Y - 19;
    // Gentle personal lantern halo around Mochi
    g.fillStyle(0xffe9b0, 0.055);
    g.fillCircle(Math.round(this.heroX), HERO_GROUND_Y - 13, 24);
    // Forward expanding cone built from overlapping low-alpha concentric circles
    const coneSteps: readonly [number, number, number, number][] = [
      [8, 1, 9, 0.11],
      [20, 2, 14, 0.08],
      [35, 3, 20, 0.055],
      [53, 4, 26, 0.035],
      [72, 4, 32, 0.02],
    ];
    for (const [dist, dy, rad, alpha] of coneSteps) {
      g.fillStyle(0xfff0c2, alpha);
      g.fillCircle(headX + dir * dist, headY + dy, rad);
    }
    // Crisp tiny headlamp bulb dot
    g.fillStyle(0xfff9db, 0.78);
    g.fillCircle(headX, headY, 2);

    // Rising translucent turquoise steam wisps over active springs
    for (const w of this.steamWisps) {
      const p = w.life / w.maxLife;
      const a = Math.sin(p * Math.PI) * 0.45;
      const rad = p > 0.55 ? 2 : 1.5;
      g.fillStyle(0xa8fff4, a);
      g.fillCircle(Math.round(w.x), Math.round(w.y), rad);
    }
  }

  private drawAmbientLife(timeSec: number): void {
    const g = this.ambientLifeGfx;
    g.clear();

    // 22 slowly twinkling underground mineral sparkle motes
    for (const s of this.sparkles) {
      const tw = Math.pow(0.5 + 0.5 * Math.sin(timeSec * s.speed + s.phase), 2.6);
      if (tw < 0.14) continue;
      const sx = Math.round(s.x);
      const sy = Math.round(s.y);
      if (tw > 0.72) {
        g.fillStyle(s.color, tw * 0.25);
        g.fillCircle(sx, sy, 3);
        g.fillStyle(0xffffff, tw * 0.85);
        g.fillRect(sx, sy - 1, 1, 3);
        g.fillRect(sx - 1, sy, 3, 1);
      } else {
        g.fillStyle(s.color, tw * 0.7);
        g.fillRect(sx, sy, s.size, s.size);
      }
    }

    // 10 drifting glowing cyan/gold/violet lantern-moths (concentric tiny halo + fluttering 1px wings!)
    for (const m of this.moths) {
      const mx = Math.round(m.x);
      const my = Math.round(m.y);
      const flap = Math.sin(m.wingPhase) > 0 ? -1 : 1;
      g.fillStyle(m.color, 0.09);
      g.fillCircle(mx, my, m.radius + 4);
      g.fillStyle(m.color, 0.22);
      g.fillCircle(mx, my, m.radius + 1);
      // Fluttering 1px pixel wings flanking glowing core
      g.fillStyle(m.color, 0.92);
      g.fillRect(mx - 2, my + flap, 1, 1);
      g.fillRect(mx + 2, my + flap, 1, 1);
      g.fillRect(mx - 1, my, 1, 1);
      g.fillRect(mx + 1, my, 1, 1);
      g.fillStyle(0xffffff, 0.98);
      g.fillRect(mx, my, 1, 1);
    }
  }

  // ---------------------------------------------------------------------------
  // Interactive Floor Nodes (`cavern_sheet`, 32x32, Row 0 frames 0..7)
  // ---------------------------------------------------------------------------

  private clearFloorNodes(): void {
    for (const v of this.nodeVisuals) {
      v.container.destroy(true);
      v.shadow.destroy();
      v.rubbleGfx.destroy();
      v.hit.destroy();
    }
    this.nodeVisuals = [];
    this.steamWisps = [];
  }

  private rebuildFloorNodes(): void {
    this.clearFloorNodes();

    for (let i = 0; i < this.exp.nodes.length; i++) {
      const node = this.exp.nodes[i];
      const shadowW = node.kind === 'spring' ? 28 : node.kind === 'geode' ? 24 : 22;
      const shadow = this.add
        .ellipse(node.x, GROUND_Y + 1, shadowW, 6, 0x0d0814, 0.56)
        .setDepth(40);

      const rubbleGfx = this.add.graphics().setDepth(42).setVisible(node.depleted);
      this.drawDepletedRubble(rubbleGfx, node);

      const container = this.add.container(node.x, GROUND_Y).setDepth(50);
      let sprite: Phaser.GameObjects.Image | null = null;
      let fallbackGfx: Phaser.GameObjects.Graphics | null = null;

      if (this.hasCavernFrame(node.frame)) {
        sprite = this.add
          .image(0, 0, 'cavern_sheet', node.frame)
          .setOrigin(0.5, 29 / 32);
        container.add(sprite);
      } else {
        fallbackGfx = this.add.graphics();
        this.drawFallbackNodeSprite(fallbackGfx, node);
        container.add(fallbackGfx);
      }

      if (node.depleted) {
        container.setVisible(false);
        shadow.setAlpha(0.24).setScale(0.75, 0.75);
      } else if (node.interacted && node.kind === 'spring') {
        container.setAlpha(0.58);
      }

      const hit = this.add
        .rectangle(node.x, GROUND_Y - 14, 34, 34, 0x000000, 0)
        .setDepth(62)
        .setInteractive({ useHandCursor: true });

      hit.on('pointerdown', () => {
        this.pointerConsumed = true;
        if (this.drawerOpen || this.sleepyModalOpen || this.exiting || this.descending) return;
        sound.unlock();
        this.handleNodeClick(node.id);
      });

      this.nodeVisuals.push({
        node,
        container,
        shadow,
        sprite,
        fallbackGfx,
        rubbleGfx,
        hit,
        baseScale: 1,
        seed: i * 1.43 + this.exp.depth * 0.7,
        shakeTimer: 0,
        hopOffsetY: 0,
      });
    }
  }

  private drawDepletedRubble(g: Phaser.GameObjects.Graphics, node: CavernNode): void {
    g.clear();
    const col = this.getNodeAuraColor(node);
    const x = node.x;
    const y = GROUND_Y;
    g.fillStyle(0x181122, 1);
    g.fillRect(x - 8, y - 3, 6, 4);
    g.fillRect(x + 2, y - 2, 5, 3);
    g.fillRect(x - 2, y - 4, 4, 4);
    g.fillStyle(0x4b4e6d, 1);
    g.fillRect(x - 7, y - 2, 4, 2);
    g.fillRect(x + 3, y - 1, 3, 1);
    g.fillStyle(col, 0.72);
    g.fillRect(x - 1, y - 3, 2, 2);
    g.fillRect(x + 4, y - 2, 1, 1);
  }

  private drawFallbackNodeSprite(g: Phaser.GameObjects.Graphics, node: CavernNode): void {
    g.clear();
    if (node.kind === 'vein') {
      const col = this.getNodeAuraColor(node);
      // Dark outlined rock base
      g.fillStyle(0x1c1420, 1);
      g.fillRect(-11, -13, 22, 13);
      g.fillRect(-8, -17, 16, 5);
      g.fillStyle(0x3f435c, 1);
      g.fillRect(-10, -12, 20, 11);
      g.fillStyle(0x555c7d, 1);
      g.fillRect(-8, -15, 14, 5);
      // Sparkling crystal prongs
      const drawShard = (sx: number, sy: number, sw: number, sh: number) => {
        g.fillStyle(0x1c1420, 1);
        g.fillRect(sx - 1, sy - sh - 1, sw + 2, sh + 2);
        g.fillStyle(col, 1);
        g.fillRect(sx, sy - sh, sw, sh);
        g.fillStyle(0xffffff, 0.78);
        g.fillRect(sx, sy - sh, 1, Math.max(2, sh - 2));
      };
      drawShard(-7, -11, 4, 9);
      drawShard(-1, -13, 5, 13);
      drawShard(5, -10, 4, 8);
    } else if (node.kind === 'geode') {
      // Sparkling split violet-gold geode boulder
      g.fillStyle(0x1c1420, 1);
      g.fillCircle(0, -12, 12);
      g.fillStyle(0x4d4663, 1);
      g.fillCircle(0, -12, 10);
      g.fillStyle(0x894fd4, 1);
      g.fillCircle(1, -12, 7);
      g.fillStyle(0xd99eff, 1);
      g.fillCircle(1, -13, 4);
      g.fillStyle(0xffe066, 1);
      g.fillRect(-2, -16, 2, 2);
      g.fillRect(2, -11, 2, 2);
      g.fillStyle(0xffffff, 1);
      g.fillRect(0, -15, 2, 2);
    } else if (node.kind === 'spring') {
      // Glowing turquoise crystal basin
      g.fillStyle(0x1c1420, 1);
      g.fillEllipse(0, -5, 28, 12);
      g.fillStyle(0x46526e, 1);
      g.fillEllipse(0, -5, 25, 10);
      g.fillStyle(0x2ec4bd, 1);
      g.fillEllipse(0, -6, 19, 7);
      g.fillStyle(0x98fff6, 0.9);
      g.fillEllipse(-2, -7, 11, 3);
      g.fillStyle(0x63f2e4, 1);
      g.fillRect(-10, -15, 3, 8);
      g.fillRect(7, -13, 3, 6);
    } else if (node.kind === 'mole') {
      // Cute sleepy miner mole with brass cap
      g.fillStyle(0x1c1420, 1);
      g.fillRect(-8, -16, 16, 16);
      g.fillStyle(0x5e4954, 1);
      g.fillRect(-7, -14, 14, 13);
      g.fillStyle(0xf2b8a2, 1);
      g.fillRect(-4, -9, 8, 5);
      g.fillStyle(0xff8fa3, 1);
      g.fillRect(-1, -9, 2, 2);
      g.fillStyle(0xd99b38, 1);
      g.fillRect(-7, -19, 14, 5);
      g.fillStyle(0xfff4b0, 1);
      g.fillRect(-2, -18, 4, 3);
      g.fillStyle(0x1c1420, 1);
      g.fillRect(-4, -12, 2, 1);
      g.fillRect(2, -12, 2, 1);
    } else {
      // Friendly glowing cave frog
      g.fillStyle(0x1c1420, 1);
      g.fillRect(-8, -12, 16, 12);
      g.fillStyle(0x4eb879, 1);
      g.fillRect(-7, -11, 14, 10);
      g.fillStyle(0xbcf7c8, 1);
      g.fillRect(-5, -6, 10, 4);
      g.fillStyle(0xffe878, 1);
      g.fillRect(-5, -13, 3, 3);
      g.fillRect(2, -13, 3, 3);
      g.fillStyle(0x1c1420, 1);
      g.fillRect(-4, -12, 1, 1);
      g.fillRect(3, -12, 1, 1);
    }
  }

  private updateNodeAnimations(dt: number): void {
    for (const v of this.nodeVisuals) {
      if (v.node.depleted) continue;
      let ox = 0;
      if (v.shakeTimer > 0) {
        v.shakeTimer = Math.max(0, v.shakeTimer - dt);
        ox = Math.round(Math.sin(v.shakeTimer * 75) * 2.2);
      }
      // Subtle organic idle motion for friendly critters
      let oy = v.hopOffsetY;
      if (v.node.kind === 'mole' || v.node.kind === 'frog') {
        const breath = Math.sin(this.elapsedSec * 2.6 + v.seed);
        if (!this.tweens.isTweening(v.container)) {
          v.container.setScale(1 + breath * 0.025, 1 - breath * 0.025);
        }
        if (v.node.kind === 'frog' && Math.sin(this.elapsedSec * 1.4 + v.seed) > 0.94) {
          oy -= 2;
        }
      }
      v.container.setPosition(Math.round(v.node.x + ox), Math.round(GROUND_Y + oy));
    }
  }

  private drawNodeOverlays(): void {
    const g = this.nodeOverlayGfx;
    g.clear();
    if (this.drawerOpen || this.sleepyModalOpen) return;

    for (const v of this.nodeVisuals) {
      const n = v.node;
      if (n.depleted) continue;

      // Micro HP bar above partially chipped veins / geodes
      if ((n.kind === 'vein' || n.kind === 'geode') && n.hp < n.maxHp && n.hp > 0) {
        const bw = 26;
        const bh = 5;
        const bx = Math.round(n.x - bw / 2);
        const by = GROUND_Y - 33;
        const frac = Math.max(0.06, Math.min(1, n.hp / n.maxHp));
        const fillCol = this.getNodeAuraColor(n);

        g.fillStyle(0x1c1420, 1);
        g.fillRect(bx, by, bw, bh);
        g.fillStyle(0x2c2036, 1);
        g.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
        const fw = Math.max(1, Math.round((bw - 2) * frac));
        g.fillStyle(fillCol, 1);
        g.fillRect(bx + 1, by + 1, fw, bh - 2);
        g.fillStyle(0xffffff, 0.48);
        g.fillRect(bx + 1, by + 1, fw, 1);
      }

      // Friendly interactable floating sparkle diamond when Mochi is near a spring/mole/frog
      if (
        (n.kind === 'spring' || n.kind === 'mole' || n.kind === 'frog') &&
        !n.interacted &&
        Math.abs(n.x - this.heroX) <= INTERACT_RANGE
      ) {
        const py = Math.round(GROUND_Y - 35 + Math.sin(this.elapsedSec * 4.5 + v.seed) * 2);
        const px = Math.round(n.x);
        const col = n.kind === 'spring' ? 0x7efcf0 : n.kind === 'mole' ? 0xffe066 : 0x8ef5a8;
        g.fillStyle(0x1c1420, 1);
        g.fillRect(px - 3, py - 1, 7, 3);
        g.fillRect(px - 1, py - 3, 3, 7);
        g.fillStyle(col, 1);
        g.fillRect(px - 2, py, 5, 1);
        g.fillRect(px, py - 2, 1, 5);
        g.fillStyle(0xffffff, 1);
        g.fillRect(px, py, 1, 1);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Hero Mochi & Held Pickaxe
  // ---------------------------------------------------------------------------

  private getActiveHeroCatState(): CatInstanceState {
    const id = store.state.selectedCatId;
    const existing = store.state.cats[id];
    if (existing) return existing;
    const breed = CAT_BREED_MAP[id] ?? CAT_BREEDS[0];
    return {
      breedId: breed.id,
      level: 1,
      xp: 0,
      bond: 10,
      mood: 95,
      hatId: breed.defaultHat,
      weaponId: 'none',
      trailId: 'none',
    };
  }

  private buildHeroAndPickaxe(): void {
    const cat = this.getActiveHeroCatState();
    this.heroRig = createCatRig(this, this.heroX, HERO_GROUND_Y, cat, 1);
    this.heroRig.container.setDepth(80);
    // Keep hero's actual hat/armor, but swap battle weapon for the mining pickaxe
    this.heroRig.weapon.setVisible(false);
    this.heroRig.setFacing(this.heroFacingRight);

    const pickDef = PICKAXE_MAP[store.state.cavern.equippedPickaxe] ?? PICKAXE_MAP.copper;
    if (this.hasCavernFrame(pickDef.frame)) {
      this.pickaxeImg = this.add
        .image(this.heroX, HERO_GROUND_Y - 10, 'cavern_sheet', pickDef.frame)
        .setOrigin(0.32, 0.72)
        .setScale(0.78)
        .setDepth(84);
    } else {
      this.pickaxeFallbackGfx = this.add.graphics().setDepth(84);
      this.drawFallbackPickaxe(this.pickaxeFallbackGfx, pickDef.id);
    }
    this.syncPickaxeTransform(false);
  }

  private drawFallbackPickaxe(g: Phaser.GameObjects.Graphics, id: PickaxeId): void {
    g.clear();
    const headHex =
      id === 'starlight'
        ? 0xffd54a
        : id === 'amethyst'
          ? 0xc585ff
          : id === 'jade'
            ? 0x5be39d
            : 0xd98a54;
    // Diagonal wooden handle
    g.fillStyle(0x1c1420, 1);
    g.fillRect(-1, -13, 4, 15);
    g.fillStyle(0x9c663b, 1);
    g.fillRect(0, -12, 2, 13);
    // Curved pick head
    g.fillStyle(0x1c1420, 1);
    g.fillRect(-6, -15, 14, 5);
    g.fillStyle(headHex, 1);
    g.fillRect(-5, -14, 12, 3);
    g.fillStyle(0xffffff, 0.75);
    g.fillRect(3, -14, 3, 1);
  }

  private syncPickaxeVisual(): void {
    const pickDef = PICKAXE_MAP[store.state.cavern.equippedPickaxe] ?? PICKAXE_MAP.copper;
    if (this.pickaxeImg?.active && this.hasCavernFrame(pickDef.frame)) {
      this.pickaxeImg.setFrame(pickDef.frame);
    } else if (this.pickaxeFallbackGfx?.active) {
      this.drawFallbackPickaxe(this.pickaxeFallbackGfx, pickDef.id);
    }
  }

  private syncPickaxeTransform(isWalking: boolean): void {
    const dir = this.heroFacingRight ? 1 : -1;
    const walkBob = isWalking ? Math.sin(this.heroWalkAnim * Math.PI * 2) * 1.2 : Math.sin(this.elapsedSec * 2.4) * 0.6;
    const px = Math.round(this.heroX + dir * 8);
    const py = Math.round(HERO_GROUND_Y - 9 + walkBob);
    const restAngle = dir * (isWalking ? -12 + Math.sin(this.heroWalkAnim * Math.PI * 2) * 6 : -18);
    const totalAngle = restAngle + dir * this.pickaxeSwingAngle;

    if (this.pickaxeImg?.active) {
      this.pickaxeImg
        .setPosition(px, py)
        .setFlipX(!this.heroFacingRight)
        .setOrigin(this.heroFacingRight ? 0.32 : 0.68, 0.72)
        .setAngle(totalAngle);
    }
    if (this.pickaxeFallbackGfx?.active) {
      this.pickaxeFallbackGfx
        .setPosition(px, py)
        .setScale(dir, 1)
        .setAngle(totalAngle);
    }
  }

  private playPickaxeSwingAnim(impactX: number, impactY: number, grade: SwingGrade, auraCol: number): void {
    this.isSwinging = true;
    this.heroRig.setFrame(4);
    this.heroRig.weapon.setVisible(false);
    this.heroRig.squash(grade === 'perfect' ? 1.2 : 1.12, grade === 'perfect' ? 0.84 : 0.9);

    this.tweens.killTweensOf(this.pickSwingState);
    this.pickSwingState.a = -44;
    this.pickaxeSwingAngle = this.pickSwingState.a;
    this.tweens.add({
      targets: this.pickSwingState,
      a: 74,
      duration: 85,
      ease: 'Cubic.In',
      onUpdate: () => {
        this.pickaxeSwingAngle = this.pickSwingState.a;
      },
      onComplete: () => {
        this.swingFlashTimer = grade === 'perfect' ? 0.16 : 0.11;
        this.swingFlashX = impactX;
        this.swingFlashY = impactY;
        this.swingFlashColor = grade === 'perfect' ? 0xffe46b : grade === 'great' ? 0x9ef8ff : auraCol;
        this.tweens.add({
          targets: this.pickSwingState,
          a: 0,
          duration: 150,
          ease: 'Back.Out',
          onUpdate: () => {
            this.pickaxeSwingAngle = this.pickSwingState.a;
          },
          onComplete: () => {
            this.pickaxeSwingAngle = 0;
            this.isSwinging = false;
          },
        });
      },
    });
  }

  private drawSwingFlash(dt: number): void {
    const g = this.swingFxGfx;
    g.clear();
    if (this.swingFlashTimer <= 0) return;
    this.swingFlashTimer = Math.max(0, this.swingFlashTimer - dt);
    const tNorm = Math.min(1, this.swingFlashTimer / 0.15);
    const x = Math.round(this.swingFlashX);
    const y = Math.round(this.swingFlashY);
    const r = Math.round(6 + (1 - tNorm) * 10);

    // Crisp starburst spark flash & impact ring (no fillRect glow box!)
    g.lineStyle(1, this.swingFlashColor, tNorm * 0.85);
    g.strokeCircle(x, y, r);
    g.fillStyle(0xffffff, tNorm * 0.9);
    g.fillCircle(x, y, Math.max(1, Math.round(3 * tNorm)));
    g.fillRect(x - r, y, r * 2 + 1, 1);
    g.fillRect(x, y - r, 1, r * 2 + 1);
  }

  private updateHeroMovement(dt: number, blocked: boolean): void {
    let moveDir = 0;
    if (!blocked) {
      const leftKey = Boolean(this.cursors?.left?.isDown || this.keyA?.isDown);
      const rightKey = Boolean(this.cursors?.right?.isDown || this.keyD?.isDown);
      if (leftKey || this.touchLeft) moveDir -= 1;
      if (rightKey || this.touchRight) moveDir += 1;

      const stick = mobileBridge.getStick();
      if (stick.active && Math.abs(stick.dx) > 0.15) {
        moveDir = stick.dx;
      }

      if (Math.abs(moveDir) > 0.05) {
        this.autoWalkX = null;
        this.pendingNodeId = null;
        this.timingLockedForDemo = false;
      } else if (this.autoWalkX !== null) {
        const diff = this.autoWalkX - this.heroX;
        if (Math.abs(diff) <= 2.5) {
          this.heroX = this.autoWalkX;
          this.autoWalkX = null;
          if (this.pendingNodeId !== null) {
            const targetId = this.pendingNodeId;
            this.pendingNodeId = null;
            this.interactWithNodeById(targetId);
          }
        } else {
          moveDir = Math.sign(diff);
        }
      }
    }

    const isWalking = Math.abs(moveDir) > 0.05;
    if (isWalking) {
      const nextX = Phaser.Math.Clamp(this.heroX + moveDir * HERO_SPEED * dt, HERO_MIN_X, HERO_MAX_X);
      if (moveDir > 0.05 && !this.heroFacingRight) {
        this.heroFacingRight = true;
        this.heroRig.setFacing(true);
      } else if (moveDir < -0.05 && this.heroFacingRight) {
        this.heroFacingRight = false;
        this.heroRig.setFacing(false);
      }
      this.heroX = nextX;
      this.heroRig.container.setPosition(Math.round(this.heroX), HERO_GROUND_Y);
      this.heroWalkAnim += dt * 3.4;
      if (!this.isSwinging) {
        const walkCol = Math.floor(this.heroWalkAnim * 2) % 2 === 0 ? 2 : 3;
        this.heroRig.setFrame(walkCol);
        this.heroRig.weapon.setVisible(false);
      }
      // Check early arrival if auto-walking to a target node
      if (this.pendingNodeId !== null) {
        const target = this.exp.nodes.find((n) => n.id === this.pendingNodeId);
        if (target && Math.abs(target.x - this.heroX) <= 32) {
          this.autoWalkX = null;
          const id = this.pendingNodeId;
          this.pendingNodeId = null;
          this.interactWithNodeById(id);
        }
      }
      // Gentle stone footstep dust puff
      this.heroDustTimer -= dt;
      if (this.heroDustTimer <= 0) {
        this.heroDustTimer = 0.24;
        spawnParticleBurst(this, this.heroX - (this.heroFacingRight ? 4 : -4), HERO_GROUND_Y, 6, 1, 0xa8b2cc, 8, 76);
      }
    } else if (!this.isSwinging) {
      const idleCol = Math.floor(this.elapsedSec * 1.6) % 2 === 0 ? 0 : 1;
      this.heroRig.setFrame(idleCol);
      this.heroRig.weapon.setVisible(false);
    }

    tickCatIdleLife(this.heroRig, this.elapsedSec, 0.37, isWalking || this.isSwinging, false);
    this.heroRig.weapon.setVisible(false);
    this.syncPickaxeTransform(isWalking);

    // Smart portrait 'fill' tracking follows Mochi smoothly across the cavern floor
    const nextFocus = Phaser.Math.Clamp(this.heroX / VIEW_W, 0.08, 0.92);
    if (Math.abs(nextFocus - this.lastFocusNormX) > 0.004) {
      this.lastFocusNormX = nextFocus;
      mobileBridge.updateHud({ focusNormX: nextFocus });
    }
  }

  // ---------------------------------------------------------------------------
  // Tactile Timing-Ring Swing Gauge (above nearest active vein/geode <= 44px)
  // ---------------------------------------------------------------------------

  private findNearestMineable(): CavernNode | null {
    let best: CavernNode | null = null;
    let bestDist = INTERACT_RANGE + 0.01;
    for (const n of this.exp.nodes) {
      if (n.depleted || (n.kind !== 'vein' && n.kind !== 'geode')) continue;
      const d = Math.abs(n.x - this.heroX);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  private findNearestInteractable(): CavernNode | null {
    let best: CavernNode | null = null;
    let bestDist = INTERACT_RANGE + 0.01;
    for (const n of this.exp.nodes) {
      if (n.depleted) continue;
      if ((n.kind === 'spring' || n.kind === 'mole' || n.kind === 'frog') && n.interacted) continue;
      const d = Math.abs(n.x - this.heroX);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  private updateTimingGauge(dt: number): void {
    const g = this.timingGfx;
    g.clear();

    if (this.drawerOpen || this.sleepyModalOpen || this.exiting || this.descending) {
      this.activeTargetNodeId = null;
      return;
    }

    const target = this.findNearestMineable();
    if (!target || this.exp.stamina <= 0) {
      this.activeTargetNodeId = null;
      return;
    }

    if (this.activeTargetNodeId !== target.id && !this.timingLockedForDemo) {
      this.activeTargetNodeId = target.id;
      this.timingPhase = 0.25;
    } else {
      this.activeTargetNodeId = target.id;
    }

    if (!this.timingLockedForDemo) {
      const speed = Math.min(4.6, 3.1 + (this.exp.depth - 1) * 0.22);
      this.timingPhase += dt * speed;
      this.timingNeedlePos = 0.5 - 0.5 * Math.cos(this.timingPhase);
    }

    const pick = PICKAXE_MAP[store.state.cavern.equippedPickaxe] ?? PICKAXE_MAP.copper;
    const perfectHalf = 0.085 + pick.sweetBonus;
    const greatHalf = 0.21 + pick.sweetBonus * 1.1;

    const barW = 44;
    const barH = 8;
    const bx = Math.round(Phaser.Math.Clamp(target.x - barW / 2, 10, VIEW_W - barW - 10));
    const hasHpBar = target.hp < target.maxHp;
    const by = Math.round(GROUND_Y - (hasHpBar ? 45 : 39));
    const innerX = bx + 2;
    const innerY = by + 2;
    const innerW = barW - 4; // 40px
    const innerH = barH - 4; // 4px

    // Drop shadow
    g.fillStyle(0x0c0714, 0.55);
    g.fillRect(bx + 1, by + 1, barW, barH);
    // Dark ink outer frame
    g.fillStyle(0x1c1420, 1);
    g.fillRect(bx, by, barW, barH);
    // Warm walnut rim
    g.fillStyle(0x9e6a3d, 1);
    g.fillRect(bx + 1, by + 1, barW - 2, barH - 2);
    // Dark slate trough
    g.fillStyle(0x21192d, 1);
    g.fillRect(innerX, innerY, innerW, innerH);

    // Wider TEAL GREAT zone
    const greatW = Math.max(6, Math.round(innerW * greatHalf * 2));
    const greatX = Math.round(innerX + (innerW - greatW) / 2);
    g.fillStyle(0x2eb8b8, 1);
    g.fillRect(greatX, innerY, greatW, innerH);
    g.fillStyle(0x7ef2ed, 0.65);
    g.fillRect(greatX, innerY, greatW, 1);

    // Glowing center GOLD PERFECT zone (dynamically scaled by pickaxe.sweetBonus!)
    const perfW = Math.max(4, Math.round(innerW * perfectHalf * 2));
    const perfX = Math.round(innerX + (innerW - perfW) / 2);
    const inPerf = Math.abs(this.timingNeedlePos - 0.5) <= perfectHalf;
    g.fillStyle(inPerf ? 0xfff078 : 0xf7c53b, 1);
    g.fillRect(perfX, innerY, perfW, innerH);
    g.fillStyle(0xffffff, inPerf ? 0.9 : 0.55);
    g.fillRect(perfX, innerY, perfW, 1);

    // Subtle concentric golden ping when needle enters PERFECT band
    if (inPerf) {
      g.fillStyle(0xffe066, 0.22);
      g.fillCircle(bx + barW / 2, by + barH / 2, 10);
    }

    // Crisp bouncing white-outlined diamond/bar needle
    const nx = Math.round(innerX + this.timingNeedlePos * (innerW - 1));
    const ny = by + barH / 2;
    g.fillStyle(0x1c1420, 1);
    g.fillRect(nx - 2, by - 2, 5, barH + 4);
    g.fillRect(nx - 3, ny - 1, 7, 2);
    g.fillStyle(inPerf ? 0xfff5a8 : 0xffffff, 1);
    g.fillRect(nx - 1, by - 1, 3, barH + 2);
    g.fillRect(nx - 2, ny - 1, 5, 1);
  }

  // ---------------------------------------------------------------------------
  // Mining, Springs, Mole & Frog Interactions
  // ---------------------------------------------------------------------------

  private handleNodeClick(nodeId: number): void {
    const node = this.exp.nodes.find((n) => n.id === nodeId);
    if (!node || node.depleted) return;
    if ((node.kind === 'spring' || node.kind === 'mole' || node.kind === 'frog') && node.interacted) {
      if (node.kind === 'mole') {
        this.showMoleTipBubble(node.x);
      }
      return;
    }

    if (Math.abs(node.x - this.heroX) <= INTERACT_RANGE) {
      this.autoWalkX = null;
      this.pendingNodeId = null;
      this.interactWithNodeById(nodeId);
      return;
    }

    // Auto-walk Mochi beside the node & trigger interaction on arrival
    const side = this.heroX < node.x ? -24 : 24;
    this.autoWalkX = Phaser.Math.Clamp(node.x + side, HERO_MIN_X, HERO_MAX_X);
    this.pendingNodeId = nodeId;
    this.timingLockedForDemo = false;
  }

  private triggerNearestInteract(): void {
    if (this.drawerOpen || this.sleepyModalOpen || this.exiting || this.descending) return;
    sound.unlock();

    const near = this.findNearestInteractable();
    if (near) {
      this.interactWithNodeById(near.id);
      return;
    }

    // Check friendly interacted mole for an extra tip chat
    const talkedMole = this.exp.nodes.find(
      (n) => n.kind === 'mole' && n.interacted && Math.abs(n.x - this.heroX) <= INTERACT_RANGE,
    );
    if (talkedMole) {
      this.showMoleTipBubble(talkedMole.x);
      return;
    }

    // Check portal arches if standing close
    if (Math.abs(this.heroX - EXIT_ARCH_X) <= 34) {
      this.exitToGarden();
      return;
    }
    if (Math.abs(this.heroX - DESCENT_SHAFT_X) <= 42) {
      this.tryDescendFloor();
      return;
    }

    // Otherwise gentle walk toward nearest active floor node for comfy one-button mobile feel
    let closest: CavernNode | null = null;
    let bestD = Infinity;
    for (const n of this.exp.nodes) {
      if (n.depleted) continue;
      if ((n.kind === 'spring' || n.kind === 'mole' || n.kind === 'frog') && n.interacted) continue;
      const d = Math.abs(n.x - this.heroX);
      if (d < bestD) {
        bestD = d;
        closest = n;
      }
    }
    if (closest) {
      this.handleNodeClick(closest.id);
    } else {
      // Floor cleared! Nudge straight into next floor
      this.tryDescendFloor();
    }
  }

  private interactWithNodeById(nodeId: number): void {
    const visual = this.nodeVisuals.find((v) => v.node.id === nodeId);
    if (!visual) return;
    const node = visual.node;
    if (node.depleted) return;

    // Face the target node
    const shouldFaceRight = node.x >= this.heroX;
    if (shouldFaceRight !== this.heroFacingRight) {
      this.heroFacingRight = shouldFaceRight;
      this.heroRig.setFacing(shouldFaceRight);
    }

    if (node.kind === 'spring') {
      this.activateSpring(visual);
      return;
    }
    if (node.kind === 'mole' || node.kind === 'frog') {
      this.activateCameo(visual);
      return;
    }

    // Vein or Lucky Geode swing
    if (this.swingCooldown > 0) return;
    if (this.exp.stamina <= 0) {
      this.openSleepyModal();
      return;
    }

    this.swingCooldown = SWING_COOLDOWN_SEC;
    this.noteHintAction();
    this.timingLockedForDemo = false;

    const grade = evaluateSwingTiming(this.timingNeedlePos, store.state.cavern.equippedPickaxe);
    const outcome = applyNodeSwing(this.exp, store.state.cavern, node.id, grade);

    if (outcome.outOfStamina && !outcome.hit) {
      this.openSleepyModal();
      return;
    }
    if (!outcome.hit) return;

    const lang = store.state.settings.lang;
    const auraCol = this.getNodeAuraColor(node);
    this.playPickaxeSwingAnim(node.x, GROUND_Y - 14, grade, auraCol);
    sound.pickClink(grade === 'perfect');

    // Tactile micro-shake & particles
    if (grade === 'perfect') {
      this.hitstopTimer = 0.042;
      if (store.state.settings.screenShake) {
        this.cameras.main.shake(95, 0.0045);
      }
      spawnParticleBurst(this, node.x, GROUND_Y - 14, 2, 8, 0xffe45e, 34, 420);
      spawnFloatingText(
        this,
        node.x,
        GROUND_Y - 36,
        lang === 'vi' ? 'HOÀN HẢO! ★' : 'PERFECT! ★',
        '#ffe46b',
        9,
        24,
        780,
      );
    } else if (grade === 'great') {
      if (store.state.settings.screenShake) {
        this.cameras.main.shake(60, 0.0024);
      }
      spawnParticleBurst(this, node.x, GROUND_Y - 14, 2, 5, 0x9cf8ff, 26, 420);
      spawnFloatingText(
        this,
        node.x,
        GROUND_Y - 34,
        lang === 'vi' ? 'TUYỆT!' : 'GREAT!',
        '#9cf8ff',
        9,
        20,
        660,
      );
    } else {
      if (store.state.settings.screenShake) {
        this.cameras.main.shake(45, 0.0014);
      }
      spawnParticleBurst(this, node.x, GROUND_Y - 13, 6, 4, auraCol, 20, 420);
    }

    if (!outcome.broken) {
      visual.shakeTimer = 0.16;
      if (visual.sprite?.active) {
        visual.sprite.setTintFill(0xffffff);
        this.time.delayedCall(65, () => {
          if (visual.sprite?.active) visual.sprite.clearTint();
        });
      }
    } else {
      // Shatter vein or Lucky Geode!
      visual.container.setVisible(false);
      visual.rubbleGfx.setVisible(true);
      visual.shadow.setAlpha(0.24).setScale(0.75, 0.75);

      if (node.kind === 'geode') {
        sound.geodeBurst();
        this.hitstopTimer = 0.052;
        if (store.state.settings.screenShake) {
          this.cameras.main.shake(150, 0.0068);
        }
        // Dramatic rainbow violet-gold burst
        spawnParticleBurst(this, node.x, GROUND_Y - 14, 2, 10, 0xd494ff, 44, 420);
        spawnParticleBurst(this, node.x, GROUND_Y - 16, 2, 8, 0xffe066, 38, 425);
        spawnParticleBurst(this, node.x, GROUND_Y - 12, 5, 5, 0xffe878, 30, 422);
      } else {
        const tier = node.oreId ? ORE_TIER_INDEX[node.oreId] : 0;
        sound.crystalChime(tier);
        spawnParticleBurst(this, node.x, GROUND_Y - 14, 2, 9, auraCol, 36, 420);
        spawnParticleBurst(this, node.x, GROUND_Y - 10, 6, 4, 0x9aa4c2, 22, 418);
      }

      if (outcome.oreGained) {
        const oDef = ORE_MAP[outcome.oreGained.id];
        const oName = (lang === 'vi' ? oDef.nameVi : oDef.name).toUpperCase();
        spawnFloatingText(
          this,
          node.x,
          GROUND_Y - 22,
          `+${outcome.oreGained.qty} ${oName}`,
          oDef.accentHex,
          9,
          28,
          940,
        );
      }

      if (outcome.bonusOres && outcome.bonusOres.length > 0) {
        outcome.bonusOres.forEach((bo, idx) => {
          const bDef = ORE_MAP[bo.id];
          const bName = (lang === 'vi' ? bDef.nameVi : bDef.name).toUpperCase();
          this.time.delayedCall(120 * (idx + 1), () => {
            if (!this.sys.isActive()) return;
            spawnFloatingText(
              this,
              node.x + (idx % 2 === 0 ? 12 : -12),
              GROUND_Y - 18,
              `+${bo.qty} ${bName}`,
              bDef.accentHex,
              9,
              26,
              900,
            );
          });
        });
      }

      if (outcome.coinsFound > 0) {
        this.time.delayedCall(90, () => {
          if (!this.sys.isActive()) return;
          sound.coin();
          spawnFloatingText(this, node.x - 10, GROUND_Y - 14, `+${outcome.coinsFound}g`, '#ffe278', 9, 22, 820);
        });
      }

      if (outcome.relicFound) {
        this.syncStaminaCapFromState(true);
        this.enqueueRelicBanner(outcome.relicFound);
      }
    }

    // Safely persist ores, relics, stats & any bonus coins immediately (zero loss!)
    store.commitCavernProgress(outcome.coinsFound);
    this.refreshHud();
    this.pushMobileSnapshot(false);

    if (outcome.outOfStamina && !this.sleepyModalPrompted) {
      this.sleepyModalPrompted = true;
      this.time.delayedCall(420, () => {
        if (!this.sys.isActive() || this.exiting || this.exp.stamina > 0) return;
        this.openSleepyModal();
      });
    }
  }

  private activateSpring(visual: FloorNodeVisual): void {
    const node = visual.node;
    if (node.interacted) return;
    const healed = useCrystalSpring(this.exp, node.id);
    this.noteHintAction();
    sound.springSparkle();
    this.heroRig.squash(1.16, 0.86);
    visual.container.setAlpha(0.58);
    spawnParticleBurst(this, node.x, GROUND_Y - 12, 3, 9, 0x8efcf2, 30, 420);
    spawnParticleBurst(this, this.heroX, HERO_GROUND_Y - 18, 0, 3, 0x80f7eb, 20, 422);

    const lang = store.state.settings.lang;
    const label =
      healed > 0
        ? `+${healed} ⚡`
        : lang === 'vi'
          ? 'ĐẦY THỂ LỰC ♥'
          : 'FULL STAMINA ♥';
    spawnFloatingText(this, node.x, GROUND_Y - 28, label, '#96fff6', 9, 24, 880);
    this.sleepyModalPrompted = false;
    this.refreshHud();
    this.pushMobileSnapshot(false);
  }

  private activateCameo(visual: FloorNodeVisual): void {
    const node = visual.node;
    if (node.interacted) return;
    const res = interactCavernCameo(this.exp, store.state.cavern, node.id);
    if (!res.ok) return;

    this.noteHintAction();
    const lang = store.state.settings.lang;

    // Friendly celebratory hop tween
    this.tweens.killTweensOf(visual.container);
    this.tweens.add({
      targets: visual,
      hopOffsetY: -8,
      duration: 130,
      yoyo: true,
      repeat: res.kind === 'frog' ? 1 : 0,
      ease: 'Quad.Out',
      onComplete: () => {
        visual.hopOffsetY = 0;
      },
    });
    this.heroRig.squash(1.12, 0.9);

    if (res.kind === 'mole') {
      sound.meow();
      sound.coin();
      spawnParticleBurst(this, node.x, GROUND_Y - 16, 2, 6, 0xffe278, 24, 420);
      this.showMoleTipBubble(node.x);
      if (res.oreId) {
        const oDef = ORE_MAP[res.oreId];
        const oName = (lang === 'vi' ? oDef.nameVi : oDef.name).toUpperCase();
        spawnFloatingText(this, node.x, GROUND_Y - 26, `+1 ${oName}`, oDef.accentHex, 9, 22, 920);
      }
      if (res.coins > 0) {
        this.time.delayedCall(120, () => {
          if (!this.sys.isActive()) return;
          spawnFloatingText(this, node.x + 12, GROUND_Y - 18, `+${res.coins}g`, '#ffe278', 9, 22, 820);
        });
      }
    } else {
      sound.springSparkle();
      sound.coin();
      spawnParticleBurst(this, node.x, GROUND_Y - 14, 0, 4, 0x8ef5a8, 24, 420);
      const stamTag = res.stamina > 0 ? `+${res.stamina}⚡ ` : '';
      spawnFloatingText(this, node.x, GROUND_Y - 26, `${stamTag}+${res.coins}g`, '#9efcb8', 9, 24, 900);
      this.showSpeechBubble(
        node.x,
        lang === 'vi' ? 'Ộp ộp! Nghỉ chân nhé ♥' : 'Ribbit! Happy digging ♥',
        0x7ef2a6,
      );
      if (this.exp.stamina > 0) this.sleepyModalPrompted = false;
    }

    store.commitCavernProgress(res.coins);
    this.refreshHud();
    this.pushMobileSnapshot(false);
  }

  private showMoleTipBubble(x: number): void {
    const lang = store.state.settings.lang;
    const tip = MOLE_TIPS[this.moleTipCursor % MOLE_TIPS.length];
    this.moleTipCursor = (this.moleTipCursor + 1) % MOLE_TIPS.length;
    this.showSpeechBubble(x, lang === 'vi' ? tip.vi : tip.en, 0xf2c258);
  }

  private showSpeechBubble(worldX: number, message: string, borderHex: number): void {
    if (this.speechContainer?.active) {
      this.speechContainer.destroy(true);
    }
    const maxW = 148;
    const txt = makePixelText(this, 0, 0, message, {
      font: 'pixel_sm_plain',
      size: 13,
      color: '#fff6e0',
      originX: 0.5,
      originY: 0.5,
      align: 'center',
      maxWidth: maxW - 12,
      lineSpacing: -3,
    });
    const bounds = txt.getTextBounds(false).local;
    const bw = Math.max(58, Math.min(maxW, Math.round(bounds.width) + 14));
    const bh = Math.max(17, Math.round(bounds.height) + 8);
    const cx = Math.round(Phaser.Math.Clamp(worldX, bw / 2 + 8, VIEW_W - bw / 2 - 8));
    const cy = Math.round(GROUND_Y - 46 - bh / 2);

    const cont = this.add.container(cx, cy).setDepth(170);
    const bg = this.add.graphics();
    bg.fillStyle(0x100b18, 0.52);
    bg.fillRect(-bw / 2 + 1, -bh / 2 + 1, bw, bh);
    bg.fillStyle(0x1c1420, 1);
    bg.fillRect(-bw / 2, -bh / 2, bw, bh);
    bg.fillStyle(borderHex, 1);
    bg.fillRect(-bw / 2 + 1, -bh / 2 + 1, bw - 2, bh - 2);
    bg.fillStyle(0x2d2036, 0.98);
    bg.fillRect(-bw / 2 + 2, -bh / 2 + 2, bw - 4, bh - 4);
    // Tiny tail pointing down to critter
    const tailX = Math.round(Phaser.Math.Clamp(worldX - cx, -bw / 2 + 8, bw / 2 - 8));
    bg.fillStyle(0x1c1420, 1);
    bg.fillRect(tailX - 2, bh / 2, 5, 3);
    bg.fillStyle(0x2d2036, 1);
    bg.fillRect(tailX - 1, bh / 2 - 1, 3, 3);

    cont.add([bg, txt]);
    cont.setScale(0.85);
    this.tweens.add({
      targets: cont,
      scaleX: 1,
      scaleY: 1,
      duration: 160,
      ease: 'Back.Out',
    });

    this.speechContainer = cont;
    this.speechTimer = 3.8;
  }

  private updateSpeechBubble(dt: number): void {
    if (!this.speechContainer?.active) return;
    if (this.drawerOpen || this.sleepyModalOpen) {
      this.speechContainer.setVisible(false);
      return;
    }
    this.speechContainer.setVisible(true);
    this.speechTimer -= dt;
    if (this.speechTimer <= 0) {
      this.speechContainer.destroy(true);
      this.speechContainer = null;
      return;
    }
    if (this.speechTimer < 0.55) {
      this.speechContainer.setAlpha(Math.max(0, this.speechTimer / 0.55));
    }
  }

  // ---------------------------------------------------------------------------
  // Celebratory NEW RELIC Mini Floating Banner Card
  // ---------------------------------------------------------------------------

  private enqueueRelicBanner(relicId: RelicId): void {
    if (!RELIC_MAP[relicId]) return;
    this.relicBannerQueue.push({ relicId });
    this.pumpRelicBanner();
  }

  private pumpRelicBanner(): void {
    if (this.relicBannerShowing || this.relicBannerQueue.length === 0 || !this.sys.isActive()) return;
    const next = this.relicBannerQueue.shift()!;
    const def = RELIC_MAP[next.relicId];
    if (!def) return;

    this.relicBannerShowing = true;
    sound.crystalChime(3);

    const lang = store.state.settings.lang;
    const style = RARITY_STYLE[def.rarity];
    const bw = 248;
    const bh = 42;
    const box = this.add.container(VIEW_W / 2, -28).setDepth(760);
    this.activeRelicBanner = box;

    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      box.add(makeNineSlicePanel(this, -bw / 2, -bh / 2, bw, bh, 2));
    } else {
      const bg = this.add.graphics();
      drawWoodPanel(bg, -bw / 2, -bh / 2, bw, bh, 0x2c1f36, style.border, 0.98);
      box.add(bg);
    }

    // Velvet icon pedestal
    const ped = this.add.graphics();
    ped.fillStyle(0x16101f, 1);
    ped.fillRect(-bw / 2 + 8, -17, 34, 34);
    ped.lineStyle(1, style.border, 1);
    ped.strokeRect(-bw / 2 + 8, -17, 34, 34);
    box.add(ped);

    if (this.hasCavernFrame(def.frame)) {
      box.add(this.add.image(-bw / 2 + 25, 0, 'cavern_sheet', def.frame));
    } else {
      const fg = this.add.graphics();
      this.drawFallbackRelicIcon(fg, -bw / 2 + 25, 0, style.border, false);
      box.add(fg);
    }

    const rName = lang === 'vi' ? def.nameVi : def.name;
    const rPerk = lang === 'vi' ? def.perkLabelVi : def.perkLabel;
    const hdr = lang === 'vi' ? `★ CỔ VẬT MỚI: ${rName}!` : `★ NEW RELIC: ${rName}!`;

    const titleTxt = makePixelText(this, -bw / 2 + 48, -7, hdr, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe278',
      originX: 0,
      originY: 0.5,
    });
    fitPixelText(titleTxt, bw - 56);
    box.add(titleTxt);

    const perkTxt = makePixelText(this, -bw / 2 + 48, 7, `${rPerk} • ${style.stars}`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#8cf5be',
      originX: 0,
      originY: 0.5,
    });
    fitPixelText(perkTxt, bw - 56);
    box.add(perkTxt);

    this.tweens.add({
      targets: box,
      y: 54,
      duration: 260,
      ease: 'Back.Out',
      onComplete: () => {
        this.time.delayedCall(2600, () => {
          if (!box.active) {
            this.relicBannerShowing = false;
            this.pumpRelicBanner();
            return;
          }
          this.tweens.add({
            targets: box,
            y: -32,
            alpha: 0,
            duration: 220,
            ease: 'Quad.In',
            onComplete: () => {
              if (box.active) box.destroy(true);
              if (this.activeRelicBanner === box) this.activeRelicBanner = null;
              this.relicBannerShowing = false;
              this.pumpRelicBanner();
            },
          });
        });
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Floor Descent & Exit Home
  // ---------------------------------------------------------------------------

  private tryDescendFloor(targetFloor?: number): void {
    if (this.descending || this.exiting) return;
    if (this.drawerOpen) this.closeDrawers();
    if (this.sleepyModalOpen) this.closeSleepyModal();

    this.descending = true;
    this.autoWalkX = null;
    this.pendingNodeId = null;
    this.timingLockedForDemo = false;
    if (this.speechContainer?.active) {
      this.speechContainer.destroy(true);
      this.speechContainer = null;
    }

    sound.crystalChime(Math.min(3, this.exp.depth));

    const flash = { a: 0 };
    const flashCol = this.getFloorThemeColor(targetFloor ?? this.exp.depth + 1);
    this.tweens.add({
      targets: flash,
      a: 1,
      duration: 140,
      ease: 'Quad.In',
      onUpdate: () => {
        this.dimFlashGfx.clear();
        this.dimFlashGfx.fillStyle(0x0d0917, flash.a * 0.92);
        this.dimFlashGfx.fillRect(0, 0, VIEW_W, VIEW_H);
        this.dimFlashGfx.fillStyle(flashCol, flash.a * 0.14);
        this.dimFlashGfx.fillCircle(VIEW_W / 2, VIEW_H / 2, 160);
      },
      onComplete: () => {
        if (!this.sys.isActive()) return;
        if (targetFloor !== undefined && targetFloor > this.exp.depth) {
          const steps = Math.min(20, Math.floor(targetFloor) - this.exp.depth);
          for (let i = 0; i < steps; i++) {
            descendCavernFloor(this.exp, store.state.cavern);
          }
        } else {
          descendCavernFloor(this.exp, store.state.cavern);
        }
        store.commitCavernProgress(0);

        this.heroX = 86;
        this.heroFacingRight = true;
        this.heroRig.setFacing(true);
        this.heroRig.container.setPosition(this.heroX, HERO_GROUND_Y);
        this.redrawPortalArches();
        this.refreshDescentPromptText();
        this.rebuildFloorNodes();
        this.updateParallaxScroll();
        this.refreshHud();
        this.pushMobileSnapshot(true);

        const lang = store.state.settings.lang;
        spawnFloatingText(
          this,
          VIEW_W / 2,
          96,
          `★ ${t(lang, 'cavernFloor')} ${this.exp.depth} ★`,
          '#fff0a8',
          12,
          18,
          980,
        );

        this.tweens.add({
          targets: flash,
          a: 0,
          duration: 180,
          ease: 'Quad.Out',
          onUpdate: () => {
            this.dimFlashGfx.clear();
            if (flash.a > 0.01) {
              this.dimFlashGfx.fillStyle(0x0d0917, flash.a * 0.92);
              this.dimFlashGfx.fillRect(0, 0, VIEW_W, VIEW_H);
            }
          },
          onComplete: () => {
            this.dimFlashGfx.clear();
            this.descending = false;
          },
        });
      },
    });
  }

  private exitToGarden(): void {
    if (this.exiting) return;
    this.exiting = true;
    store.commitCavernProgress(0);
    sound.doorChime();
    transitionToScene(this, 'GardenScene', { zone: 'cove' }, 'bayer');
  }

  private syncStaminaCapFromState(healDelta: boolean): void {
    const nextMax = getMaxCavernStamina(store.state.cavern);
    if (nextMax > this.exp.maxStamina && healDelta) {
      this.exp.stamina += nextMax - this.exp.maxStamina;
    }
    this.exp.maxStamina = nextMax;
    this.exp.stamina = Math.min(nextMax, Math.max(0, this.exp.stamina));
  }

  // ---------------------------------------------------------------------------
  // Compact Top & Bottom HUD (Hidden cleanly in Mobile Portrait Mode!)
  // ---------------------------------------------------------------------------

  private buildHud(): void {
    const lang = store.state.settings.lang;
    const d = 860;

    // --- TOP BAR ---
    // Left: ◀ GARDEN button (x: 4..70)
    const exitBtn = makeWoodButton(this, {
      x: 37,
      y: 14,
      w: 66,
      h: 20,
      label: lang === 'vi' ? '◀ VƯỜN' : '◀ GARDEN',
      fillHex: 0x4f3224,
      hoverHex: 0x6e4732,
      borderHex: 0xb57c49,
      textColor: '#fff4da',
      depth: d,
      onClick: () => {
        this.pointerConsumed = true;
        this.exitToGarden();
      },
    });
    this.hudNodes.push(exitBtn);

    // Center-left walnut pill: FLOOR X (BEST Y) + Stamina Bar (⚡ 48/48) (x: 73..239)
    const pillX = 73;
    const pillY = 2;
    const pillW = 166;
    const pillH = 24;
    const pillBg = this.add.graphics().setDepth(d);
    drawWoodPanel(pillBg, pillX, pillY, pillW, pillH, 0x261d30, 0x9c6e46, 0.96);
    pillBg.fillStyle(0x8a5b36, 0.82);
    pillBg.fillRect(pillX + 63, pillY + 5, 1, pillH - 10);
    this.hudNodes.push(pillBg);

    this.floorBadgeTxt = makePixelText(this, pillX + 32, pillY + 8, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe278',
      originX: 0.5,
      originY: 0.5,
      depth: d + 1,
    });
    this.hudNodes.push(this.floorBadgeTxt);

    this.bestBadgeTxt = makePixelText(this, pillX + 32, pillY + 16, '', {
      font: 'pixel_sm_plain',
      size: 13,
      color: '#b8c8e2',
      originX: 0.5,
      originY: 0.5,
      depth: d + 1,
    });
    this.hudNodes.push(this.bestBadgeTxt);

    this.staminaTxt = makePixelText(this, pillX + 114, pillY + 8, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#98f6ff',
      originX: 0.5,
      originY: 0.5,
      depth: d + 1,
    });
    this.hudNodes.push(this.staminaTxt);

    this.staminaBarGfx = this.add.graphics().setDepth(d + 1);
    this.hudNodes.push(this.staminaBarGfx);

    // Right: PICKAXES (x: 243..313)
    const forgeBtn = makeWoodButton(this, {
      x: 278,
      y: 14,
      w: 70,
      h: 20,
      label: t(lang, 'cavernForge'),
      fillHex: 0x7c4824,
      hoverHex: 0x9e5e30,
      borderHex: 0xe6aa50,
      textColor: '#fff7e0',
      depth: d,
      onClick: () => {
        this.pointerConsumed = true;
        if (this.drawerOpen === 'forge') this.closeDrawers();
        else this.openDrawer('forge');
      },
    });
    this.hudNodes.push(forgeBtn);

    // Right: RELICS X/12 (x: 317..401)
    const relicsBtn = makeWoodButton(this, {
      x: 359,
      y: 14,
      w: 84,
      h: 20,
      label: `${t(lang, 'cavernRelics')} 0/12`,
      fillHex: 0x4b3163,
      hoverHex: 0x654385,
      borderHex: 0xc996f2,
      textColor: '#f7ecff',
      depth: d,
      onClick: () => {
        this.pointerConsumed = true;
        if (this.drawerOpen === 'relics') this.closeDrawers();
        else this.openDrawer('relics', this.relicPage);
      },
    });
    this.relicsBtnTxt =
      (relicsBtn.list.find(
        (c) => c instanceof Phaser.GameObjects.BitmapText,
      ) as Phaser.GameObjects.BitmapText | undefined) ?? null;
    this.hudNodes.push(relicsBtn);

    // Right: DEEPER ▶ (x: 404..476)
    const deeperBtn = makeWoodButton(this, {
      x: 440,
      y: 14,
      w: 72,
      h: 20,
      label: t(lang, 'cavernDeeper'),
      fillHex: 0x225a5c,
      hoverHex: 0x2f7a7c,
      borderHex: 0x6ee8d8,
      textColor: '#e6fffa',
      depth: d,
      onClick: () => {
        this.pointerConsumed = true;
        this.tryDescendFloor();
      },
    });
    this.hudNodes.push(deeperBtn);

    // --- BOTTOM ORE POUCH RIBBON (y = 249, panel 238..260) ---
    const rbX = 46;
    const rbY = 238;
    const rbW = 388;
    const rbH = 22;
    const ribbonGfx = this.add.graphics().setDepth(d);
    drawWoodPanel(ribbonGfx, rbX, rbY, rbW, rbH, 0x1e1829, 0x8f6642, 0.96);
    // Vertical brass dividers
    ribbonGfx.fillStyle(0x7c5839, 0.8);
    ribbonGfx.fillRect(rbX + 190, rbY + 5, 1, rbH - 10);
    ribbonGfx.fillRect(rbX + 306, rbY + 5, 1, rbH - 10);

    // 4 colored pixel crystal diamonds + counts (Q:0 J:0 A:0 S:0)
    ORE_DEFS.forEach((o, i) => {
      const ox = rbX + 14 + i * 45;
      const oy = rbY + 11;
      this.drawMiniOreDiamond(ribbonGfx, ox, oy, o.colorHex);
      const txt = makePixelText(this, ox + 7, oy, `${ORE_CODE[o.id]}:0`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: o.accentHex,
        originX: 0,
        originY: 0.5,
        depth: d + 1,
      });
      this.oreCountTxts[o.id] = txt;
      this.hudNodes.push(txt);
    });
    this.hudNodes.push(ribbonGfx);

    // Clicking the ore cluster opens Forge & Ore Exchange
    const oreZoneHit = this.add
      .rectangle(rbX + 95, rbY + 11, 186, 18, 0x000000, 0)
      .setDepth(d + 2)
      .setInteractive({ useHandCursor: true });
    oreZoneHit.on('pointerdown', () => {
      this.pointerConsumed = true;
      sound.uiClick();
      this.openDrawer('forge');
    });
    this.hudNodes.push(oreZoneHit);

    // Quick SELL (+XXg) button when ores > 0
    this.pouchSellBtn = makeWoodButton(this, {
      x: rbX + 248,
      y: rbY + 11,
      w: 102,
      h: 15,
      label: 'SELL (0g)',
      fillHex: 0x8c5b18,
      hoverHex: 0xb57722,
      borderHex: 0xf7cf54,
      textColor: '#fff9df',
      depth: d + 1,
      onClick: () => {
        this.pointerConsumed = true;
        this.sellAllOresWithFeedback(rbX + 248, rbY - 4);
      },
    });
    this.pouchSellBtnTxt =
      (this.pouchSellBtn.list.find(
        (c) => c instanceof Phaser.GameObjects.BitmapText,
      ) as Phaser.GameObjects.BitmapText | undefined) ?? null;
    this.hudNodes.push(this.pouchSellBtn);

    this.pouchEmptyTxt = makePixelText(
      this,
      rbX + 248,
      rbY + 11,
      lang === 'vi' ? 'CHƯA CÓ QUẶNG' : 'POUCH EMPTY',
      {
        font: 'pixel_sm_plain',
        size: 13,
        color: '#887ea0',
        originX: 0.5,
        originY: 0.5,
        depth: d + 1,
      },
    );
    this.hudNodes.push(this.pouchEmptyTxt);

    // Live coin badge on right side of bottom ribbon
    if (this.textures.exists('icons')) {
      const coinImg = this.add
        .image(rbX + 320, rbY + 11, 'icons', 0)
        .setScale(0.72)
        .setDepth(d + 1);
      this.hudNodes.push(coinImg);
    }
    this.pouchCoinTxt = makePixelText(this, rbX + 329, rbY + 11, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe57f',
      originX: 0,
      originY: 0.5,
      depth: d + 1,
    });
    this.hudNodes.push(this.pouchCoinTxt);

    this.refreshHud();
    this.syncHudPortraitVisibility();
  }

  private drawMiniOreDiamond(g: Phaser.GameObjects.Graphics, cx: number, cy: number, colorHex: number): void {
    const x = Math.round(cx);
    const y = Math.round(cy);
    g.fillStyle(0x140d1a, 1);
    g.fillRect(x - 1, y - 4, 3, 9);
    g.fillRect(x - 3, y - 2, 7, 5);
    g.fillRect(x - 4, y - 1, 9, 3);
    g.fillStyle(colorHex, 1);
    g.fillRect(x, y - 3, 1, 7);
    g.fillRect(x - 2, y - 1, 5, 3);
    g.fillRect(x - 1, y - 2, 3, 5);
    g.fillStyle(0xffffff, 0.88);
    g.fillRect(x - 1, y - 2, 1, 2);
  }

  private refreshHud(): void {
    const lang = store.state.settings.lang;
    const cav = store.state.cavern;

    if (this.floorBadgeTxt?.active) {
      this.floorBadgeTxt.setText(`${t(lang, 'cavernFloor')} ${this.exp.depth}`);
      fitPixelText(this.floorBadgeTxt, 56);
    }
    if (this.bestBadgeTxt?.active) {
      this.bestBadgeTxt.setText(`${lang === 'vi' ? 'MAX' : 'BEST'} ${cav.deepestFloor}`);
      fitPixelText(this.bestBadgeTxt, 56);
    }

    const frac = this.exp.maxStamina > 0 ? Phaser.Math.Clamp(this.exp.stamina / this.exp.maxStamina, 0, 1) : 0;
    const stamColor = frac <= 0 ? '#ff8f8f' : frac <= 0.25 ? '#ffd54a' : '#96f7ff';
    const barHex = frac <= 0.2 ? 0xf26464 : frac <= 0.45 ? 0xf5bf42 : 0x4ce6b5;

    if (this.staminaTxt?.active) {
      this.staminaTxt.setText(`⚡ ${this.exp.stamina}/${this.exp.maxStamina}`);
      this.staminaTxt.setTint(Phaser.Display.Color.HexStringToColor(stamColor).color);
    }

    if (this.staminaBarGfx?.active) {
      const bx = 73 + 70;
      const by = 2 + 14;
      const bw = 88;
      const bh = 6;
      const g = this.staminaBarGfx;
      g.clear();
      g.fillStyle(0x140d1a, 1);
      g.fillRect(bx, by, bw, bh);
      g.fillStyle(0x281e36, 1);
      g.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
      const fw = Math.round((bw - 2) * frac);
      if (fw > 0) {
        g.fillStyle(barHex, 1);
        g.fillRect(bx + 1, by + 1, fw, bh - 2);
        g.fillStyle(0xffffff, 0.42);
        g.fillRect(bx + 1, by + 1, fw, 1);
      }
    }

    if (this.relicsBtnTxt?.active) {
      this.relicsBtnTxt.setText(`${t(lang, 'cavernRelics')} ${cav.foundRelics.length}/${RELIC_CATALOG.length}`);
      fitPixelText(this.relicsBtnTxt, 78);
    }

    for (const o of ORE_DEFS) {
      const txt = this.oreCountTxts[o.id];
      if (txt?.active) {
        txt.setText(`${ORE_CODE[o.id]}:${cav.ores[o.id] || 0}`);
      }
    }

    const totalOres = totalOreCount(cav.ores);
    const sellVal = previewOreSellValue(cav);
    const portrait = mobileBridge.isPortraitActive();
    if (this.pouchSellBtn?.active) {
      this.pouchSellBtn.setVisible(!portrait && totalOres > 0);
      if (this.pouchSellBtnTxt?.active) {
        this.pouchSellBtnTxt.setText(
          lang === 'vi' ? `BÁN (${sellVal}g)` : `SELL (${sellVal}g)`,
        );
        fitPixelText(this.pouchSellBtnTxt, 94);
      }
    }
    if (this.pouchEmptyTxt?.active) {
      this.pouchEmptyTxt.setVisible(!portrait && totalOres <= 0);
    }

    if (this.pouchCoinTxt?.active) {
      this.pouchCoinTxt.setText(`${store.state.coins}g`);
      fitPixelText(this.pouchCoinTxt, 52);
    }
  }

  private syncHudPortraitVisibility(): void {
    const show = !mobileBridge.isPortraitActive();
    for (const obj of this.hudNodes) {
      if (obj.active && 'setVisible' in obj) {
        (obj as Phaser.GameObjects.Components.Visible & Phaser.GameObjects.GameObject).setVisible(show);
      }
    }
    if (show) {
      const hasOres = totalOreCount(store.state.cavern.ores) > 0;
      if (this.pouchSellBtn?.active) this.pouchSellBtn.setVisible(hasOres);
      if (this.pouchEmptyTxt?.active) this.pouchEmptyTxt.setVisible(!hasOres);
    }
    if (this.hintContainer?.active) {
      this.hintContainer.setVisible(
        show && !this.hintDismissed && !this.drawerOpen && !this.sleepyModalOpen && this.hintTimerSec > 0,
      );
    }
  }

  private buildGroundHint(): void {
    const lang = store.state.settings.lang;
    this.hintContainer = this.add.container(VIEW_W / 2, 224).setDepth(820);
    const txt = makePixelText(this, 0, 0, t(lang, 'cavernHint'), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#e8edf8',
      originX: 0.5,
      originY: 0.5,
    });
    const tw = Math.min(410, Math.round(txt.getTextBounds(false).local.width) + 18);
    const bg = this.add.graphics();
    bg.fillStyle(0x130e1e, 0.78);
    bg.fillRect(-tw / 2, -7, tw, 14);
    bg.lineStyle(1, 0x6f7c9e, 0.72);
    bg.strokeRect(-tw / 2, -7, tw, 14);
    this.hintContainer.add([bg, txt]);
    this.syncHudPortraitVisibility();
  }

  private noteHintAction(): void {
    this.hintActionsDone += 1;
    if (this.hintActionsDone >= 2) {
      this.hintDismissed = true;
      if (this.hintContainer?.active) this.hintContainer.setVisible(false);
    }
  }

  private updateGroundHint(dt: number): void {
    if (!this.hintContainer?.active || this.hintDismissed) return;
    if (mobileBridge.isPortraitActive() || this.drawerOpen || this.sleepyModalOpen) {
      this.hintContainer.setVisible(false);
      return;
    }
    this.hintTimerSec -= dt;
    if (this.hintTimerSec <= 0) {
      this.hintDismissed = true;
      this.hintContainer.setVisible(false);
      return;
    }
    this.hintContainer.setVisible(true);
    this.hintContainer.setAlpha(this.hintTimerSec < 1.5 ? this.hintTimerSec / 1.5 : 0.9);
  }

  private sellAllOresWithFeedback(fxX: number, fxY: number): boolean {
    const res = store.sellAllCavernOres();
    if (res.coinsEarned <= 0) return false;
    sound.coin();
    spawnParticleBurst(this, fxX, fxY, 5, 8, 0xffe46b, 30, 960);
    spawnFloatingText(this, fxX, fxY - 8, `+${res.coinsEarned}g!`, '#ffe278', 11, 24, 920);
    this.refreshHud();
    if (this.drawerOpen === 'forge') this.renderDrawerBody();
    if (this.sleepyModalOpen) this.openSleepyModal();
    this.pushMobileSnapshot(false);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Two Crisp 9-Slice Drawers (depth=920, 424x198 at (28, 36))
  //   1. Pickaxe Forge & Ore Exchange
  //   2. Sanctuary Museum Relic Shelf (12 Relics, 2 pages x 6)
  // ---------------------------------------------------------------------------

  private openDrawer(kind: DrawerKind, page = this.relicPage): void {
    if (this.sleepyModalOpen) this.closeSleepyModal();
    this.drawerOpen = kind;
    this.relicPage = Phaser.Math.Clamp(page, 0, RELIC_PAGES - 1);
    this.autoWalkX = null;
    this.pendingNodeId = null;

    if (this.drawerRoot?.active) {
      this.drawerRoot.destroy(true);
      this.drawerRoot = null;
    }

    const lang = store.state.settings.lang;
    const root = this.add.container(0, 0).setDepth(920);
    this.drawerRoot = root;

    // Dim click-outside backdrop
    const dim = this.add
      .rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0a0714, 0.54)
      .setInteractive();
    dim.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.pointerConsumed = true;
      const inside =
        pointer.x >= DRAWER_X &&
        pointer.x <= DRAWER_X + DRAWER_W &&
        pointer.y >= DRAWER_Y &&
        pointer.y <= DRAWER_Y + DRAWER_H;
      if (!inside) {
        sound.uiClick();
        this.closeDrawers();
      }
    });
    root.add(dim);

    // 9-slice walnut-brass RPG panel (Canvas-safe fallback)
    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      root.add(makeNineSlicePanel(this, DRAWER_X, DRAWER_Y, DRAWER_W, DRAWER_H, 0));
    } else {
      const panelGfx = this.add.graphics();
      drawWoodPanel(panelGfx, DRAWER_X, DRAWER_Y, DRAWER_W, DRAWER_H, 0x332229, 0xa16d42, 0.98);
      root.add(panelGfx);
    }

    // Header chrome & coin pill
    const chrome = this.add.graphics();
    chrome.fillStyle(0x1f141c, 0.85);
    chrome.fillRect(DRAWER_X + 8, DRAWER_Y + 25, DRAWER_W - 16, 1);
    chrome.fillStyle(0xc28a52, 0.34);
    chrome.fillRect(DRAWER_X + 8, DRAWER_Y + 26, DRAWER_W - 16, 1);
    // Coin pill left of X button
    chrome.fillStyle(0x1a121b, 1);
    chrome.fillRect(DRAWER_X + DRAWER_W - 96, DRAWER_Y + 7, 62, 15);
    chrome.fillStyle(0x4a2f24, 1);
    chrome.fillRect(DRAWER_X + DRAWER_W - 95, DRAWER_Y + 8, 60, 13);
    root.add(chrome);

    // Header title
    const headerTitle =
      kind === 'forge'
        ? lang === 'vi'
          ? '★ LÒ RÈN CUỐC'
          : '★ PICKAXE FORGE'
        : lang === 'vi'
          ? '★ TỦ CỔ VẬT'
          : '★ RELIC MUSEUM';
    root.add(
      makePixelText(this, DRAWER_X + 12, DRAWER_Y + 14, headerTitle, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe284',
        originX: 0,
        originY: 0.5,
      }),
    );

    // Quick header tab switcher (FORGE / RELICS) — super handy in portrait mode too!
    const forgeActive = kind === 'forge';
    root.add(
      makeWoodButton(this, {
        x: DRAWER_X + 210,
        y: DRAWER_Y + 14,
        w: 62,
        h: 15,
        label: lang === 'vi' ? 'CUỐC MỎ' : 'FORGE',
        fillHex: forgeActive ? 0x995e22 : 0x3b2a33,
        hoverHex: forgeActive ? 0xb5722b : 0x523b47,
        borderHex: forgeActive ? 0xf5c856 : 0x7c6066,
        textColor: forgeActive ? '#fff9e0' : '#cabbc4',
        onClick: () => {
          this.pointerConsumed = true;
          if (this.drawerOpen !== 'forge') this.openDrawer('forge');
        },
      }),
    );

    const relicsActive = kind === 'relics';
    root.add(
      makeWoodButton(this, {
        x: DRAWER_X + 279,
        y: DRAWER_Y + 14,
        w: 68,
        h: 15,
        label: `${lang === 'vi' ? 'CỔ VẬT' : 'RELICS'}`,
        fillHex: relicsActive ? 0x623f82 : 0x3b2a33,
        hoverHex: relicsActive ? 0x7a50a1 : 0x523b47,
        borderHex: relicsActive ? 0xd2a2fc : 0x7c6066,
        textColor: relicsActive ? '#fbf2ff' : '#cabbc4',
        onClick: () => {
          this.pointerConsumed = true;
          if (this.drawerOpen !== 'relics') this.openDrawer('relics', this.relicPage);
        },
      }),
    );

    if (this.textures.exists('icons')) {
      root.add(
        this.add.image(DRAWER_X + DRAWER_W - 86, DRAWER_Y + 14, 'icons', 0).setScale(0.7),
      );
    }
    this.drawerCoinTxt = makePixelText(
      this,
      DRAWER_X + DRAWER_W - 77,
      DRAWER_Y + 14,
      `${store.state.coins}g`,
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe88a',
        originX: 0,
        originY: 0.5,
      },
    );
    root.add(this.drawerCoinTxt);

    // ASCII 'X' close button
    root.add(
      makeWoodButton(this, {
        x: DRAWER_X + DRAWER_W - 19,
        y: DRAWER_Y + 14,
        w: 18,
        h: 15,
        label: 'X',
        fillHex: 0x7a3338,
        hoverHex: 0x9c4248,
        borderHex: 0xe38b86,
        textColor: '#fff2f0',
        onClick: () => {
          this.pointerConsumed = true;
          this.closeDrawers();
        },
      }),
    );

    this.drawerBody = this.add.container(0, 0);
    root.add(this.drawerBody);
    this.renderDrawerBody();

    mobileBridge.updateHud({ modalOpen: true, modalKind: 'decor', forceFit: true });
    if (this.hintContainer?.active) this.hintContainer.setVisible(false);
  }

  private renderDrawerBody(): void {
    if (!this.drawerBody?.active) return;
    this.drawerBody.removeAll(true);
    if (this.drawerCoinTxt?.active) {
      this.drawerCoinTxt.setText(`${store.state.coins}g`);
    }
    if (this.drawerOpen === 'forge') {
      this.renderForgeBody(this.drawerBody);
    } else if (this.drawerOpen === 'relics') {
      this.renderRelicsBody(this.drawerBody);
    }
  }

  private renderForgeBody(body: Phaser.GameObjects.Container): void {
    const lang = store.state.settings.lang;
    const cav = store.state.cavern;
    const perks = computeRelicPerks(cav.foundRelics);

    const startX = DRAWER_X + 10; // 38
    const startY = DRAWER_Y + 30; // 66
    const cardW = 198;
    const cardH = 56;
    const gapX = 8;
    const gapY = 6;

    PICKAXE_DEFS.forEach((p, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = startX + col * (cardW + gapX);
      const cy = startY + row * (cardH + gapY);

      const owned = cav.ownedPickaxes.includes(p.id);
      const active = cav.equippedPickaxe === p.id;
      const canAfford = store.state.coins >= p.cost;

      const borderHex = active ? 0xf5c84c : owned ? 0x55c48c : canAfford ? 0xc28a52 : 0x574c63;
      const fillHex = active ? 0x382821 : owned ? 0x222c2b : 0x241c2c;

      const cg = this.add.graphics();
      cg.fillStyle(0x140d1a, 1);
      cg.fillRect(cx, cy, cardW, cardH);
      cg.fillStyle(borderHex, 1);
      cg.fillRect(cx + 1, cy + 1, cardW - 2, cardH - 2);
      cg.fillStyle(fillHex, 1);
      cg.fillRect(cx + 2, cy + 2, cardW - 4, cardH - 4);
      // Icon pedestal box (36x36)
      cg.fillStyle(0x16111f, 1);
      cg.fillRect(cx + 6, cy + 10, 36, 36);
      cg.lineStyle(1, active ? 0xf5c84c : 0x625570, 0.9);
      cg.strokeRect(cx + 6, cy + 10, 36, 36);
      body.add(cg);

      // Pickaxe icon (`cavern_sheet` frames 8..11)
      if (this.hasCavernFrame(p.frame)) {
        body.add(this.add.image(cx + 24, cy + 28, 'cavern_sheet', p.frame));
      } else {
        const fg = this.add.graphics().setPosition(cx + 24, cy + 36);
        this.drawFallbackPickaxe(fg, p.id);
        body.add(fg);
      }

      // Name (top-left of text area)
      const pName = lang === 'vi' ? p.nameVi : p.name;
      const nameTxt = makePixelText(this, cx + 46, cy + 11, pName, {
        font: 'pixel_sm_outline',
        size: 13,
        color: active ? '#ffe278' : '#fff4d8',
        originX: 0,
        originY: 0.5,
      });
      fitPixelText(nameTxt, 82);
      body.add(nameTxt);

      // Action button (top-right inside card)
      const btnLabel = active
        ? lang === 'vi'
          ? 'DÙNG ✓'
          : 'ACTIVE ✓'
        : owned
          ? t(lang, 'equip')
          : `${t(lang, 'buy')} ${p.cost}g`;
      body.add(
        makeWoodButton(this, {
          x: cx + 161,
          y: cy + 12,
          w: 64,
          h: 15,
          label: btnLabel,
          fillHex: active ? 0x3b6e4c : owned ? 0x2d5e66 : canAfford ? 0x91581f : 0x3a3242,
          hoverHex: active ? 0x3b6e4c : owned ? 0x3b7a85 : canAfford ? 0xb57029 : 0x453b4f,
          borderHex: active ? 0x8ef5b0 : owned ? 0x72dce6 : canAfford ? 0xf5c44e : 0x685c75,
          textColor: active ? '#e6ffef' : owned || canAfford ? '#fff8e0' : '#9c92ab',
          onClick: () => {
            this.pointerConsumed = true;
            if (active) return;
            const res = store.buyOrEquipPickaxe(p.id);
            if (res.ok) {
              if (res.purchased) {
                sound.crystalChime(idx);
                spawnParticleBurst(this, cx + 24, cy + 28, 2, 8, 0xffe46b, 26, 950);
              } else {
                sound.pickClink(false);
              }
              this.syncStaminaCapFromState(true);
              this.syncPickaxeVisual();
              this.refreshHud();
              this.renderDrawerBody();
              this.pushMobileSnapshot(false);
            } else {
              sound.mothBonk();
              spawnFloatingText(
                this,
                cx + 161,
                cy + 4,
                lang === 'vi' ? 'THIẾU VÀNG!' : 'NEED COINS!',
                '#ff9c9c',
                9,
                16,
                680,
              );
            }
          },
        }),
      );

      // Stats strip (PWR • +⚡ • +★%)
      const statStr = `${lang === 'vi' ? 'LỰC' : 'PWR'} ${p.power} • +${p.staminaBonus}⚡ • +${Math.round(p.relicBonus * 100)}%★`;
      const statTxt = makePixelText(this, cx + 46, cy + 24, statStr, {
        font: 'pixel_sm_plain',
        size: 13,
        color: '#96ecf7',
        originX: 0,
        originY: 0.5,
      });
      fitPixelText(statTxt, 146);
      body.add(statTxt);

      // Short flavor description (wrapped neatly in 1-2 lines)
      const pDesc = lang === 'vi' ? p.descVi : p.desc;
      body.add(
        makePixelText(this, cx + 46, cy + 32, pDesc, {
          font: 'pixel_sm_plain',
          size: 13,
          color: '#d8ccb8',
          originX: 0,
          originY: 0,
          maxWidth: 146,
          lineSpacing: -4,
        }),
      );
    });

    // --- BOTTOM ORE SELL COUNTER BAR ---
    const exX = DRAWER_X + 10;
    const exY = DRAWER_Y + 155; // y = 191
    const exW = DRAWER_W - 20; // 404
    const exH = 34;

    const eg = this.add.graphics();
    eg.fillStyle(0x140d1a, 1);
    eg.fillRect(exX, exY, exW, exH);
    eg.fillStyle(0x966b43, 1);
    eg.fillRect(exX + 1, exY + 1, exW - 2, exH - 2);
    eg.fillStyle(0x1e1729, 1);
    eg.fillRect(exX + 2, exY + 2, exW - 4, exH - 4);
    // Corner gold rivets
    eg.fillStyle(0xf5c442, 1);
    eg.fillRect(exX + 3, exY + 3, 1, 1);
    eg.fillRect(exX + exW - 4, exY + 3, 1, 1);
    eg.fillRect(exX + 3, exY + exH - 4, 1, 1);
    eg.fillRect(exX + exW - 4, exY + exH - 4, 1, 1);
    body.add(eg);

    const yieldBadge =
      perks.mineYieldPct > 0
        ? lang === 'vi'
          ? `(+${perks.mineYieldPct}% CỔ VẬT)`
          : `(+${perks.mineYieldPct}% RELIC)`
        : lang === 'vi'
          ? '(+0% GIÁ QUẶNG)'
          : '(+0% RELIC BONUS)';
    body.add(
      makePixelText(
        this,
        exX + 8,
        exY + 9,
        `${t(lang, 'cavernSellOres')}  ${yieldBadge}`,
        {
          font: 'pixel_sm_plain',
          size: 13,
          color: perks.mineYieldPct > 0 ? '#84f5be' : '#ffd878',
          originX: 0,
          originY: 0.5,
        },
      ),
    );

    ORE_DEFS.forEach((o, i) => {
      const ox = exX + 14 + i * 71;
      const oy = exY + 23;
      this.drawMiniOreDiamond(eg, ox, oy, o.colorHex);
      const count = cav.ores[o.id] || 0;
      const shortName = lang === 'vi' ? ORE_SHORT_VI[o.id] : ORE_SHORT_EN[o.id];
      const ot = makePixelText(this, ox + 7, oy, `${shortName}:${count}`, {
        font: 'pixel_sm_plain',
        size: 13,
        color: count > 0 ? o.accentHex : '#7e7694',
        originX: 0,
        originY: 0.5,
      });
      fitPixelText(ot, 60);
      body.add(ot);
    });

    const totalOres = totalOreCount(cav.ores);
    const sellVal = previewOreSellValue(cav);
    body.add(
      makeWoodButton(this, {
        x: exX + exW - 56,
        y: exY + 17,
        w: 100,
        h: 22,
        label:
          totalOres > 0
            ? lang === 'vi'
              ? `BÁN (+${sellVal}g)`
              : `SELL ALL (+${sellVal}g)`
            : lang === 'vi'
              ? 'HẾT QUẶNG'
              : 'NO ORES',
        fillHex: totalOres > 0 ? 0x996218 : 0x322b3b,
        hoverHex: totalOres > 0 ? 0xc27e22 : 0x3b3345,
        borderHex: totalOres > 0 ? 0xf7cf54 : 0x625770,
        textColor: totalOres > 0 ? '#fffbe0' : '#8d839e',
        onClick: () => {
          this.pointerConsumed = true;
          if (totalOres > 0) {
            this.sellAllOresWithFeedback(exX + exW - 56, exY + 6);
          }
        },
      }),
    );
  }

  private renderRelicsBody(body: Phaser.GameObjects.Container): void {
    const lang = store.state.settings.lang;
    const cav = store.state.cavern;
    const foundSet = new Set<string>(cav.foundRelics);
    const perks = computeRelicPerks(cav.foundRelics);

    // Top passive perks summary bar
    const barX = DRAWER_X + 10;
    const barY = DRAWER_Y + 29; // y = 65
    const barW = DRAWER_W - 20; // 404
    const barH = 16;
    const bg = this.add.graphics();
    bg.fillStyle(0x160f21, 1);
    bg.fillRect(barX, barY, barW, barH);
    bg.fillStyle(0x9b7449, 1);
    bg.fillRect(barX + 1, barY + 1, barW - 2, barH - 2);
    bg.fillStyle(0x271b36, 1);
    bg.fillRect(barX + 2, barY + 2, barW - 4, barH - 4);
    body.add(bg);

    const perkSummary =
      lang === 'vi'
        ? `+${perks.coinPct}% Vàng • +${perks.fishLuckPct}% Câu • +${perks.battleAtkPct}% Công • +${perks.mineYieldPct}% Quặng • +${perks.staminaFlat}⚡`
        : `+${perks.coinPct}% Coins • +${perks.fishLuckPct}% Fish • +${perks.battleAtkPct}% ATK • +${perks.mineYieldPct}% Ore • +${perks.staminaFlat}⚡`;
    const sumTxt = makePixelText(this, barX + barW / 2, barY + barH / 2, perkSummary, {
      font: 'pixel_sm_plain',
      size: 13,
      color: '#ffe9a6',
      originX: 0.5,
      originY: 0.5,
      align: 'center',
    });
    fitPixelText(sumTxt, barW - 10);
    body.add(sumTxt);

    // Paginated 2 cols x 3 rows on walnut velvet shelves (6 per page x 2 = 12 relics)
    const startIdx = this.relicPage * RELICS_PER_PAGE;
    const slice = RELIC_CATALOG.slice(startIdx, startIdx + RELICS_PER_PAGE);
    const cardW = 198;
    const cardH = 40;
    const gapX = 8;
    const gapY = 2;
    const gridX = DRAWER_X + 10;
    const gridY = DRAWER_Y + 46; // y = 82 (generous 4px bottom cushion on 2-line lore!)

    // Subtle walnut shelf ledge strip under each row
    const shelfGfx = this.add.graphics();
    for (let r = 0; r < 3; r++) {
      const sy = gridY + r * (cardH + gapY) + cardH;
      shelfGfx.fillStyle(0x1b1117, 0.9);
      shelfGfx.fillRect(gridX - 2, sy, barW + 4, 2);
      shelfGfx.fillStyle(0x8c5b37, 0.65);
      shelfGfx.fillRect(gridX - 1, sy, barW + 2, 1);
    }
    body.add(shelfGfx);

    slice.forEach((relic: RelicDef, i: number) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = gridX + col * (cardW + gapX);
      const cy = gridY + row * (cardH + gapY);
      const discovered = foundSet.has(relic.id);
      const st = RARITY_STYLE[relic.rarity];

      const cg = this.add.graphics();
      cg.fillStyle(0x130d1b, 1);
      cg.fillRect(cx, cy, cardW, cardH);
      cg.fillStyle(discovered ? st.border : 0x4e425c, 1);
      cg.fillRect(cx + 1, cy + 1, cardW - 2, cardH - 2);
      cg.fillStyle(discovered ? st.fill : 0x1d1726, 1);
      cg.fillRect(cx + 2, cy + 2, cardW - 4, cardH - 4);
      // Velvet pedestal backdrop behind icon
      cg.fillStyle(discovered ? 0x181124 : 0x14101c, 1);
      cg.fillRect(cx + 4, cy + 3, 32, 32);
      if (discovered && (relic.rarity === 'epic' || relic.rarity === 'legendary')) {
        cg.fillStyle(st.border, 0.2);
        cg.fillCircle(cx + 20, cy + 19, 13);
        cg.fillStyle(0xffffff, 0.8);
        cg.fillRect(cx + 32, cy + 6, 1, 1);
      }
      body.add(cg);

      // Relic 32x32 icon (full color if found, dark mysterious silhouette if undiscovered)
      if (this.hasCavernFrame(relic.frame)) {
        const icon = this.add.image(cx + 20, cy + 19, 'cavern_sheet', relic.frame);
        if (!discovered) {
          icon.setTint(0x161220).setAlpha(0.7);
        }
        body.add(icon);
      } else {
        const fg = this.add.graphics();
        this.drawFallbackRelicIcon(fg, cx + 20, cy + 19, st.border, !discovered);
        body.add(fg);
      }

      if (discovered) {
        const rName = lang === 'vi' ? relic.nameVi : relic.name;
        const nameTxt = makePixelText(this, cx + 40, cy + 7, rName, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#fff6de',
          originX: 0,
          originY: 0.5,
        });
        fitPixelText(nameTxt, 126);
        body.add(nameTxt);

        body.add(
          makePixelText(this, cx + cardW - 5, cy + 7, st.stars, {
            font: 'pixel_sm_plain',
            size: 13,
            color: st.text,
            originX: 1,
            originY: 0.5,
          }),
        );

        const rPerk = lang === 'vi' ? relic.perkLabelVi : relic.perkLabel;
        const perkTxt = makePixelText(this, cx + 40, cy + 15, rPerk, {
          font: 'pixel_sm_plain',
          size: 13,
          color: '#82f5bc',
          originX: 0,
          originY: 0.5,
        });
        fitPixelText(perkTxt, 150);
        body.add(perkTxt);

        const rLore = lang === 'vi' ? relic.loreVi : relic.lore;
        body.add(
          makePixelText(this, cx + 40, cy + 19, rLore, {
            font: 'pixel_sm_plain',
            size: 13,
            color: '#d8cee6',
            originX: 0,
            originY: 0,
            maxWidth: 152,
            lineSpacing: -5,
          }),
        );
      } else {
        const floorTag = lang === 'vi' ? `TẦNG ${relic.minDepth}+` : `FLOOR ${relic.minDepth}+`;
        const rarLabel = lang === 'vi' ? st.labelVi : st.labelEn;
        body.add(
          makePixelText(this, cx + 40, cy + 10, `??? • ${floorTag}`, {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#8d82a3',
            originX: 0,
            originY: 0.5,
          }),
        );
        body.add(
          makePixelText(this, cx + 40, cy + 20, `${rarLabel}`, {
            font: 'pixel_sm_plain',
            size: 13,
            color: '#7385a3',
            originX: 0,
            originY: 0.5,
          }),
        );
        body.add(
          makePixelText(
            this,
            cx + 40,
            cy + 29,
            lang === 'vi' ? 'Đào mỏ & đá geode để tìm!' : 'Mine veins & geodes to discover!',
            {
              font: 'pixel_sm_plain',
              size: 13,
              color: '#6b617d',
              originX: 0,
              originY: 0.5,
            },
          ),
        );
      }
    });

    // Footer pagination row (`◀ 1 / 2 ▶`)
    const footY = DRAWER_Y + DRAWER_H - 14;
    body.add(
      makePixelText(
        this,
        DRAWER_X + 12,
        footY,
        `${lang === 'vi' ? 'ĐÃ TÌM' : 'FOUND'}: ${cav.foundRelics.length}/${RELIC_CATALOG.length}`,
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#dfd4f0',
          originX: 0,
          originY: 0.5,
        },
      ),
    );

    body.add(
      makeWoodButton(this, {
        x: VIEW_W / 2 - 48,
        y: footY,
        w: 44,
        h: 15,
        label: '◀',
        fillHex: 0x493159,
        hoverHex: 0x624378,
        borderHex: 0xb98ae0,
        textColor: '#fff5ff',
        onClick: () => {
          this.pointerConsumed = true;
          this.relicPage = (this.relicPage + RELIC_PAGES - 1) % RELIC_PAGES;
          this.renderDrawerBody();
        },
      }),
    );

    body.add(
      makePixelText(this, VIEW_W / 2, footY, `${this.relicPage + 1} / ${RELIC_PAGES}`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe48c',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    body.add(
      makeWoodButton(this, {
        x: VIEW_W / 2 + 48,
        y: footY,
        w: 44,
        h: 15,
        label: '▶',
        fillHex: 0x493159,
        hoverHex: 0x624378,
        borderHex: 0xb98ae0,
        textColor: '#fff5ff',
        onClick: () => {
          this.pointerConsumed = true;
          this.relicPage = (this.relicPage + 1) % RELIC_PAGES;
          this.renderDrawerBody();
        },
      }),
    );
  }

  private drawFallbackRelicIcon(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    colorHex: number,
    silhouette: boolean,
  ): void {
    const col = silhouette ? 0x161220 : colorHex;
    const a = silhouette ? 0.7 : 1;
    g.fillStyle(0x140d1a, a);
    g.fillCircle(cx, cy, 9);
    g.fillStyle(col, a);
    g.fillCircle(cx, cy, 7);
    if (!silhouette) {
      g.fillStyle(0xffffff, 0.72);
      g.fillRect(cx - 3, cy - 4, 2, 2);
      g.fillStyle(0xffe999, 0.9);
      g.fillRect(cx - 1, cy - 1, 3, 3);
    }
  }

  private closeDrawers(): void {
    if (this.drawerRoot?.active) {
      this.drawerRoot.destroy(true);
    }
    this.drawerRoot = null;
    this.drawerBody = null;
    this.drawerCoinTxt = null;
    this.drawerOpen = null;
    if (this.sleepyModalOpen) {
      this.closeSleepyModal();
    }
    mobileBridge.updateHud({ modalOpen: false, modalKind: null, forceFit: false });
    this.syncHudPortraitVisibility();
  }

  // ---------------------------------------------------------------------------
  // Zero-Loss Cozy Out-of-Stamina Banner ("Sleepy Paws!" / "Mỏi Chân Rồi!")
  // ---------------------------------------------------------------------------

  private openSleepyModal(): void {
    if (this.sleepyModalRoot?.active) {
      this.sleepyModalRoot.destroy(true);
      this.sleepyModalRoot = null;
    }
    this.sleepyModalOpen = true;
    this.autoWalkX = null;
    this.pendingNodeId = null;

    const lang = store.state.settings.lang;
    const mw = 286;
    const mh = 140;
    const mx = Math.round((VIEW_W - mw) / 2);
    const my = Math.round((VIEW_H - mh) / 2);

    const root = this.add.container(0, 0).setDepth(940);
    this.sleepyModalRoot = root;

    const dim = this.add
      .rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0b0714, 0.58)
      .setInteractive();
    dim.on('pointerdown', () => {
      this.pointerConsumed = true;
    });
    root.add(dim);

    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      root.add(makeNineSlicePanel(this, mx, my, mw, mh, 0));
    } else {
      const pg = this.add.graphics();
      drawWoodPanel(pg, mx, my, mw, mh, 0x34232d, 0xd49c54, 0.98);
      root.add(pg);
    }

    const title = lang === 'vi' ? '♥ MỎI CHÂN RỒI! ♥' : '♥ SLEEPY PAWS! ♥';
    root.add(
      makePixelText(this, VIEW_W / 2, my + 18, title, {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe284',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    const sub =
      lang === 'vi'
        ? '100% quặng, cổ vật & vàng đã cất an toàn!'
        : '100% of ores, relics & coins safely banked!';
    root.add(
      makePixelText(this, VIEW_W / 2, my + 35, sub, {
        font: 'pixel_sm_plain',
        size: 13,
        color: '#b8f2d4',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    // Session haul summary box
    const box = this.add.graphics();
    box.fillStyle(0x1b1424, 0.95);
    box.fillRect(mx + 14, my + 45, mw - 28, 42);
    box.lineStyle(1, 0x8f6642, 0.9);
    box.strokeRect(mx + 14, my + 45, mw - 28, 42);
    root.add(box);

    const sessOreTotal = totalOreCount(this.exp.sessionOres);
    const haulLine1 =
      lang === 'vi'
        ? `Tầng đạt: ${this.exp.depth}  •  Quặng đào: +${sessOreTotal}`
        : `Floor Reached: ${this.exp.depth}  •  Ores Mined: +${sessOreTotal}`;
    const haulLine2 =
      lang === 'vi'
        ? `Cổ vật mới: +${this.exp.sessionRelics.length}  •  Vàng nhặt: +${this.exp.sessionCoins}g`
        : `New Relics: +${this.exp.sessionRelics.length}  •  Bonus Coins: +${this.exp.sessionCoins}g`;

    root.add(
      makePixelText(this, VIEW_W / 2, my + 58, haulLine1, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#fff4da',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    root.add(
      makePixelText(this, VIEW_W / 2, my + 74, haulLine2, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd978',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    // Optional tip if an unused crystal spring or cave frog is right on this floor!
    const hasHealOnFloor = this.exp.nodes.some(
      (n) => (n.kind === 'spring' || n.kind === 'frog') && !n.interacted,
    );
    if (hasHealOnFloor) {
      root.add(
        makePixelText(
          this,
          VIEW_W / 2,
          my + 95,
          lang === 'vi'
            ? 'Mẹo: Có suối pha lê / ếch hồi thể lực gần đây!'
            : 'Tip: Unused spring or frog nearby can restore ⚡!',
          {
            font: 'pixel_sm_plain',
            size: 13,
            color: '#94f7ee',
            originX: 0.5,
            originY: 0.5,
          },
        ),
      );
      root.add(
        makeWoodButton(this, {
          x: mx + mw - 18,
          y: my + 14,
          w: 18,
          h: 15,
          label: 'X',
          fillHex: 0x5c3742,
          hoverHex: 0x7d4b59,
          borderHex: 0xc98b96,
          textColor: '#fff2f4',
          onClick: () => {
            this.pointerConsumed = true;
            this.closeSleepyModal();
          },
        }),
      );
    }

    const sellVal = previewOreSellValue(store.state.cavern);
    const hasOres = totalOreCount(store.state.cavern.ores) > 0;
    const btnY = my + mh - 21;

    if (hasOres) {
      root.add(
        makeWoodButton(this, {
          x: VIEW_W / 2 - 64,
          y: btnY,
          w: 118,
          h: 20,
          label: lang === 'vi' ? `BÁN QUẶNG (+${sellVal}g)` : `SELL ORES (+${sellVal}g)`,
          fillHex: 0x996218,
          hoverHex: 0xc27e22,
          borderHex: 0xf7cf54,
          textColor: '#fffbe0',
          onClick: () => {
            this.pointerConsumed = true;
            this.sellAllOresWithFeedback(VIEW_W / 2 - 64, btnY - 12);
          },
        }),
      );
      root.add(
        makeWoodButton(this, {
          x: VIEW_W / 2 + 64,
          y: btnY,
          w: 122,
          h: 20,
          label: lang === 'vi' ? 'NGHỈ & VỀ VƯỜN' : 'REST & RETURN',
          fillHex: 0x356b4d,
          hoverHex: 0x458c65,
          borderHex: 0x8ef5b8,
          textColor: '#eefff4',
          onClick: () => {
            this.pointerConsumed = true;
            this.exitToGarden();
          },
        }),
      );
    } else {
      root.add(
        makeWoodButton(this, {
          x: VIEW_W / 2,
          y: btnY,
          w: 164,
          h: 21,
          label: t(lang, 'cavernWarpHome'),
          fillHex: 0x356b4d,
          hoverHex: 0x458c65,
          borderHex: 0x8ef5b8,
          textColor: '#eefff4',
          onClick: () => {
            this.pointerConsumed = true;
            this.exitToGarden();
          },
        }),
      );
    }

    mobileBridge.updateHud({ modalOpen: true, modalKind: 'decor', forceFit: true });
    if (this.hintContainer?.active) this.hintContainer.setVisible(false);
  }

  private closeSleepyModal(): void {
    if (this.sleepyModalRoot?.active) {
      this.sleepyModalRoot.destroy(true);
    }
    this.sleepyModalRoot = null;
    this.sleepyModalOpen = false;
    if (!this.drawerOpen) {
      mobileBridge.updateHud({ modalOpen: false, modalKind: null, forceFit: false });
      this.syncHudPortraitVisibility();
    }
  }

  // ---------------------------------------------------------------------------
  // Keyboard & Pointer Input Handling
  // ---------------------------------------------------------------------------

  private bindInputs(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.cursors = kb.createCursorKeys();
      this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
      kb.on('keydown-SPACE', this.onKeyInteract, this);
      kb.on('keydown-E', this.onKeyInteract, this);
      kb.on('keydown-ESC', this.onKeyEsc, this);
    }
    this.input.on('pointerdown', this.onScenePointerDown, this);
  }

  private onKeyInteract(): void {
    if (this.drawerOpen || this.sleepyModalOpen || this.exiting || this.descending) return;
    this.triggerNearestInteract();
  }

  private onKeyEsc(): void {
    sound.unlock();
    if (this.drawerOpen) {
      sound.uiClick();
      this.closeDrawers();
      return;
    }
    if (this.sleepyModalOpen) {
      sound.uiClick();
      this.closeSleepyModal();
      return;
    }
    this.exitToGarden();
  }

  private onScenePointerDown(pointer: Phaser.Input.Pointer): void {
    sound.unlock();
    const consumed = this.pointerConsumed;
    this.pointerConsumed = false;
    if (consumed || this.drawerOpen || this.sleepyModalOpen || this.exiting || this.descending) return;
    // Ignore clicks in the desktop HUD strips when HUD is visible
    if (!mobileBridge.isPortraitActive() && (pointer.y < 29 || pointer.y > 236)) return;

    this.pendingNodeId = null;
    this.autoWalkX = Phaser.Math.Clamp(Math.round(pointer.x), HERO_MIN_X, HERO_MAX_X);
    this.timingLockedForDemo = false;
  }

  // ---------------------------------------------------------------------------
  // Mobile Portrait Bridge Registration
  // ---------------------------------------------------------------------------

  private registerMobileBridge(): void {
    const lang = store.state.settings.lang;
    mobileBridge.setScene(
      'CavernScene',
      {
        onAction: () => this.triggerNearestInteract(),
        onMoveLeft: (h) => {
          this.touchLeft = h;
          if (h) {
            this.autoWalkX = null;
            this.pendingNodeId = null;
          }
        },
        onMoveRight: (h) => {
          this.touchRight = h;
          if (h) {
            this.autoWalkX = null;
            this.pendingNodeId = null;
          }
        },
        onOpenModal: (kind) => this.openDrawer(kind === 'fishdex' ? 'relics' : 'forge'),
        onOpenMenu: () => this.openDrawer('forge'),
        onOpenMap: () =>
          transitionToScene(this, 'GardenScene', { zone: 'cove', openMap: true }, 'bayer'),
        onCloseOverlay: () => this.closeDrawers(),
        onToggleLang: () => {
          const next: Lang = store.state.settings.lang === 'en' ? 'vi' : 'en';
          store.updateSettings({ lang: next });
          this.scene.restart({
            openDrawer: this.drawerOpen ?? undefined,
            relicPage: this.relicPage,
          } satisfies CavernSceneData);
        },
        onGoScene: (key, payload) => transitionToScene(this, key, payload ?? {}, 'bayer'),
        onCycleChapter: () => this.tryDescendFloor(),
      },
      {
        lang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        totalCats: CAT_BREEDS.length,
        zoneLabel: `${t(lang, 'cavernFloor')} ${this.exp.depth}`,
        seasonLabel: `⚡${this.exp.stamina}/${this.exp.maxStamina}`,
        actionLabel: t(lang, 'cavernMine'),
        modalOpen: false,
        modalKind: null,
        forceFit: false,
        focusNormX: this.heroX / VIEW_W,
      },
    );
    this.lastFocusNormX = this.heroX / VIEW_W;
  }

  private pushMobileSnapshot(includeFocus: boolean): void {
    const lang = store.state.settings.lang;
    const anyModal = this.drawerOpen !== null || this.sleepyModalOpen;
    const focusNormX = Phaser.Math.Clamp(this.heroX / VIEW_W, 0.08, 0.92);
    if (includeFocus) this.lastFocusNormX = focusNormX;
    mobileBridge.updateHud({
      lang,
      coins: store.state.coins,
      fishCount: totalBagFishCount(store.state),
      ownedCats: store.state.ownedCats.length,
      totalCats: CAT_BREEDS.length,
      zoneLabel: `${t(lang, 'cavernFloor')} ${this.exp.depth}`,
      seasonLabel: `⚡${this.exp.stamina}/${this.exp.maxStamina}`,
      actionLabel: t(lang, 'cavernMine'),
      modalOpen: anyModal,
      modalKind: anyModal ? 'decor' : null,
      forceFit: anyModal,
      ...(includeFocus ? { focusNormX } : {}),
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
      openForge: () => {
        this.openDrawer('forge');
      },
      openRelics: (page = 0) => {
        this.openDrawer('relics', page);
      },
      closeOverlays: () => {
        this.closeDrawers();
      },
      descend: (targetFloor?: number) => {
        this.tryDescendFloor(targetFloor);
      },
      demoRichCavern: () => {
        // Pure in-memory showcase setup (does NOT overwrite persisted save!)
        const cav = store.state.cavern;
        if (!cav.ownedPickaxes.includes('jade')) cav.ownedPickaxes.push('jade');
        cav.equippedPickaxe = 'jade';
        cav.ores = { quartz: 3, jade: 4, amethyst: 2, stargold: 1 };
        const sampleRelics: RelicId[] = [
          'sardine_fossil',
          'brass_compass',
          'jade_seal',
          'singing_quartz',
          'star_bell',
        ];
        for (const r of sampleRelics) {
          if (!cav.foundRelics.includes(r)) cav.foundRelics.push(r);
        }
        cav.deepestFloor = Math.max(cav.deepestFloor, 3);

        const maxStam = getMaxCavernStamina(cav);
        this.exp.depth = 3;
        this.exp.maxStamina = maxStam;
        this.exp.stamina = Math.max(12, maxStam - 8);
        this.exp.nodes = [
          {
            id: 301,
            kind: 'vein',
            x: 118,
            frame: CAVERN_PROP_FRAME.quartz,
            oreId: 'quartz',
            hp: 2,
            maxHp: 2,
            depleted: false,
            interacted: false,
          },
          {
            id: 302,
            kind: 'vein',
            x: 206,
            frame: CAVERN_PROP_FRAME.amethyst,
            oreId: 'amethyst',
            hp: 2.5,
            maxHp: 4,
            depleted: false,
            interacted: false,
          },
          {
            id: 303,
            kind: 'geode',
            x: 276,
            frame: CAVERN_PROP_FRAME.geode,
            hp: 4,
            maxHp: 4,
            depleted: false,
            interacted: false,
          },
          {
            id: 304,
            kind: 'spring',
            x: 342,
            frame: CAVERN_PROP_FRAME.spring,
            hp: 1,
            maxHp: 1,
            depleted: false,
            interacted: false,
          },
          {
            id: 305,
            kind: 'mole',
            x: 402,
            frame: CAVERN_PROP_FRAME.mole,
            hp: 1,
            maxHp: 1,
            depleted: false,
            interacted: false,
          },
        ];

        this.heroX = 176;
        this.heroFacingRight = true;
        this.autoWalkX = null;
        this.pendingNodeId = null;
        this.heroRig.setFacing(true);
        this.heroRig.container.setPosition(this.heroX, HERO_GROUND_Y);
        this.syncPickaxeVisual();
        this.syncPickaxeTransform(false);
        this.redrawPortalArches();
        this.refreshDescentPromptText();
        this.rebuildFloorNodes();
        this.updateParallaxScroll();

        // Seed gentle spring steam wisps & pin timing ring needle cleanly inside golden PERFECT band
        this.steamWisps = [
          { nodeId: 304, x: 339, y: GROUND_Y - 14, vy: -12, life: 0.3, maxLife: 1.3, phase: 0.4 },
          { nodeId: 304, x: 345, y: GROUND_Y - 21, vy: -13, life: 0.65, maxLife: 1.3, phase: 2.1 },
          { nodeId: 304, x: 341, y: GROUND_Y - 27, vy: -11, life: 0.95, maxLife: 1.3, phase: 4.0 },
        ];
        this.timingLockedForDemo = true;
        this.timingNeedlePos = 0.51;
        this.activeTargetNodeId = 302;
        this.hintDismissed = true;
        if (this.hintContainer?.active) this.hintContainer.setVisible(false);

        this.refreshHud();
        this.drawDynamicLighting(this.elapsedSec);
        this.drawNodeOverlays();
        this.updateTimingGauge(0);
        this.drawAmbientLife(this.elapsedSec);
        this.pushMobileSnapshot(true);
        if (this.drawerOpen) this.renderDrawerBody();
      },
      state: () => ({
        depth: this.exp.depth,
        stamina: this.exp.stamina,
        maxStamina: this.exp.maxStamina,
        totalMined: store.state.cavern.totalMined,
        geodesCracked: store.state.cavern.geodesCracked,
        foundRelicsCount: store.state.cavern.foundRelics.length,
        drawerOpen: this.drawerOpen,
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
      kb.off('keydown-SPACE', this.onKeyInteract, this);
      kb.off('keydown-E', this.onKeyInteract, this);
      kb.off('keydown-ESC', this.onKeyEsc, this);
    }
    if (this.input) {
      this.input.off('pointerdown', this.onScenePointerDown, this);
    }

    this.touchLeft = false;
    this.touchRight = false;
    this.autoWalkX = null;
    this.pendingNodeId = null;
    this.drawerOpen = null;
    this.drawerRoot = null;
    this.drawerBody = null;
    this.drawerCoinTxt = null;
    this.sleepyModalRoot = null;
    this.sleepyModalOpen = false;
    this.speechContainer = null;
    this.activeRelicBanner = null;
    this.relicBannerQueue = [];
    this.relicBannerShowing = false;
    this.hintContainer = null;
    this.hudNodes = [];
    this.nodeVisuals = [];
    this.oreCountTxts = {};
    this.bgFarTile = null;
    this.bgMidTile = null;
    this.bgGroundTile = null;
    this.pickaxeImg = null;
    this.pickaxeFallbackGfx = null;
    this.moths = [];
    this.sparkles = [];
    this.steamWisps = [];
  }
}
