import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { CAT_BREEDS, CAT_BREED_MAP, type CatBreedId } from '../data/cats.ts';
import { t, type Lang } from '../data/i18n.ts';
import { BONSAI_SPECIES_MAP } from '../systems/bonsaiSim.ts';
import { getKittenFrame } from '../systems/kittenTraits.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import {
  attachAtmospherePostFX,
  updateAtmosphereUniforms,
  type AtmosphereMood,
  type CozyAtmospherePostFX,
} from '../fx/PixelShaders.ts';
import {
  playSceneEnterTransition,
  transitionToScene,
  type TransitionStyle,
} from '../fx/PixelTransition.ts';
import {
  FLOORINGS,
  FURNITURE_CATALOG,
  FURNITURE_MAP,
  RUGS,
  WALLPAPERS,
  clampFurniturePosition,
  computeCottageCozyScore,
  type FlooringId,
  type FurnitureDef,
  type FurnitureId,
  type PlacedFurniture,
  type RugId,
  type SurfaceDef,
  type WallpaperId,
} from '../systems/cottageLayout.ts';
import { totalBagFishCount, type CatInstanceState } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { SEASON_MAP, isValidSeason, type SeasonId } from '../systems/seasons.ts';
import { store } from '../systems/store.ts';
import { getWeatherLabel, type WeatherKind } from '../systems/weather.ts';
import {
  bindAchievementToast,
  createCatRig,
  drawWoodPanel,
  fitPixelText,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
  setAchievementToastsVisible,
  tickCatIdleLife,
  type CatAvatarRig,
} from '../ui/PixelUi.ts';

const VIEW_W = 480;
const VIEW_H = 270;

const ROOM_LEFT = 24;
const ROOM_RIGHT = 456;
const ROOM_W = ROOM_RIGHT - ROOM_LEFT;
const WALL_TOP = 30;
const WALL_BOTTOM = 126;
const WALL_H = WALL_BOTTOM - WALL_TOP;
const FLOOR_TOP = 126;
const FLOOR_BOTTOM = 244;
const FLOOR_H = FLOOR_BOTTOM - FLOOR_TOP;

// Centered bay window (104x52) with inner glass pane (96x44)
const WIN_CX = 240;
const WIN_CY = 72;
const WIN_W = 104;
const WIN_H = 52;
const WIN_X = WIN_CX - WIN_W / 2;
const WIN_Y = WIN_CY - WIN_H / 2;
const GLASS_X = WIN_X + 4;
const GLASS_Y = WIN_Y + 4;
const GLASS_W = WIN_W - 8;
const GLASS_H = WIN_H - 8;

const DOOR_X = 240;
const DOOR_MAT_Y = 233;
const RUG_CX = 240;
const RUG_CY = 184;

const HERO_MIN_X = 40;
const HERO_MAX_X = 440;
const HERO_MIN_Y = 136;
const HERO_MAX_Y = 228;
const HERO_SPEED = 74;

const FURN_PER_PAGE = 6;
const MAX_EXTRA_CATS = 4;

const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

const WIN_SKY_STOPS: Record<AtmosphereMood, readonly [number, number, number][]> = {
  day: [
    [74, 148, 206],
    [118, 186, 224],
    [172, 218, 234],
    [224, 240, 228],
    [250, 244, 216],
  ],
  sunset: [
    [164, 64, 110],
    [216, 100, 106],
    [244, 148, 102],
    [250, 198, 120],
    [255, 236, 178],
  ],
  night: [
    [18, 20, 44],
    [28, 34, 68],
    [42, 54, 96],
    [60, 78, 120],
    [82, 104, 140],
  ],
};

type DecorTab = 'furniture' | 'wall' | 'floor' | 'rug';

interface CottageSceneData {
  __transStyle?: TransitionStyle;
  openDecor?: boolean;
  tab?: DecorTab;
}

interface PlacedPropNode {
  id: FurnitureId;
  def: FurnitureDef;
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse | null;
  sprite: Phaser.GameObjects.Image | null;
  fallbackGfx: Phaser.GameObjects.Graphics | null;
  fxGfx: Phaser.GameObjects.Graphics | null;
  selGfx: Phaser.GameObjects.Graphics;
  hit: Phaser.GameObjects.Rectangle;
  x: number;
  y: number;
  flipX: boolean;
  seed: number;
}

interface IndoorCatActor {
  breedId: CatBreedId;
  rig: CatAvatarRig;
  isHero: boolean;
  x: number;
  y: number;
  targetX: number | null;
  targetY: number | null;
  facingRight: boolean;
  perchedOn: FurnitureId | null;
  sleeping: boolean;
  wakeTimer: number;
  aiTimer: number;
  animTimer: number;
  dustTimer: number;
  bubbleTimer: number;
  seed: number;
  hopY: number;
  emoteImg: Phaser.GameObjects.Image | null;
  emoteTimer: number;
  zzzTxt: Phaser.GameObjects.BitmapText;
  hit: Phaser.GameObjects.Rectangle;
}

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
  alpha: number;
}

interface WindowParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  colorIdx: number;
  size: number;
}

interface FairyBulb {
  x: number;
  y: number;
  phase: number;
  tint: number;
}

/**
 * Cozy Cat Cottage Interior Decorator scene (`480x270` virtual pixel art).
 * Features selectable wallpapers, floorings, rugs, 12 drag-and-drop / flippable
 * furniture props with live procedural animations, a live outdoor bay window
 * mirroring sky mood / weather / season, walkable Hero Mochi + napping indoor
 * squad cats, Polaroid Photo Mode, and full mobile portrait bridge integration.
 */
export class CottageScene extends Phaser.Scene {
  private enterTransStyle: TransitionStyle = 'iris';
  private pendingOpenDecor = false;
  private pendingDecorTab: DecorTab = 'furniture';

  private elapsedSec = 0;
  private entryGraceSec = 0.9;
  private exiting = false;
  private pointerConsumed = false;
  private lastFocusNormX = 0.5;

  // Room layers
  private roomWallGfx!: Phaser.GameObjects.Graphics;
  private roomFloorGfx!: Phaser.GameObjects.Graphics;
  private roomRugGfx!: Phaser.GameObjects.Graphics;
  private doormatGfx!: Phaser.GameObjects.Graphics;
  private windowSkyImg: Phaser.GameObjects.Image | null = null;
  private windowSkyMood: AtmosphereMood | null = null;
  private windowOutdoorGfx!: Phaser.GameObjects.Graphics;
  private windowFrameGfx!: Phaser.GameObjects.Graphics;
  private curtainGfx!: Phaser.GameObjects.Graphics;
  private fairyLightsGfx!: Phaser.GameObjects.Graphics;
  private lightShaftGfx!: Phaser.GameObjects.Graphics;
  private floorGlowGfx!: Phaser.GameObjects.Graphics;
  private dustGfx!: Phaser.GameObjects.Graphics;
  private doorPillContainer!: Phaser.GameObjects.Container;
  private doorPillBg!: Phaser.GameObjects.Graphics;
  private doorPillTxt!: Phaser.GameObjects.BitmapText;
  private doorHovered = false;

  // Dynamic ambient pools
  private dustMotes: DustMote[] = [];
  private winParticles: WindowParticle[] = [];
  private fairyBulbs: FairyBulb[] = [];

  // Furniture & drag state
  private propNodes = new Map<FurnitureId, PlacedPropNode>();
  private selectedFurnId: FurnitureId | null = null;
  private draggingNode: PlacedPropNode | null = null;
  private dragOffsetX = 0;
  private dragOffsetY = 0;
  private dragStartX = 0;
  private dragStartY = 0;
  private didDragMove = false;

  // Cats
  private actors: IndoorCatActor[] = [];

  // HUD & overlays
  private hudNodes: (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible)[] = [];
  private cozyBadgeTxt!: Phaser.GameObjects.BitmapText;
  private coinBadgeTxt!: Phaser.GameObjects.BitmapText;
  private hintContainer!: Phaser.GameObjects.Container;
  private hintTimerSec = 7.2;
  private hintDismissed = false;

  // Decorator drawer
  private decorOpen = false;
  private decorTab: DecorTab = 'furniture';
  private decorPage = 0;
  private decorRoot: Phaser.GameObjects.Container | null = null;
  private decorBody: Phaser.GameObjects.Container | null = null;
  private decorHeaderTxt: Phaser.GameObjects.BitmapText | null = null;
  private decorCoinTxt: Phaser.GameObjects.BitmapText | null = null;
  private decorFlavorTxt: Phaser.GameObjects.BitmapText | null = null;
  private decorPageRow: Phaser.GameObjects.Container | null = null;
  private decorPageTxt: Phaser.GameObjects.BitmapText | null = null;

  // Polaroid photo mode
  private photoModeActive = false;
  private photoOverlay: Phaser.GameObjects.Container | null = null;

  // PostFX & input
  private atmosphereFx: CozyAtmospherePostFX | null = null;
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null;
  private keyW: Phaser.Input.Keyboard.Key | null = null;
  private keyA: Phaser.Input.Keyboard.Key | null = null;
  private keyS: Phaser.Input.Keyboard.Key | null = null;
  private keyD: Phaser.Input.Keyboard.Key | null = null;

  // Cleanup handles
  private unsubStore: (() => void) | null = null;
  private unsubPortrait: (() => void) | null = null;

  constructor() {
    super('CottageScene');
  }

  init(data?: CottageSceneData): void {
    this.enterTransStyle = data?.__transStyle ?? 'iris';
    this.pendingOpenDecor = Boolean(data?.openDecor);
    this.pendingDecorTab = data?.tab ?? 'furniture';
  }

  create(): void {
    this.elapsedSec = 0;
    this.entryGraceSec = 0.9;
    this.exiting = false;
    this.pointerConsumed = false;
    this.selectedFurnId = null;
    this.draggingNode = null;
    this.didDragMove = false;
    this.decorOpen = false;
    this.decorTab = this.pendingDecorTab;
    this.decorPage = 0;
    this.decorRoot = null;
    this.decorBody = null;
    this.photoModeActive = false;
    this.photoOverlay = null;
    this.hudNodes = [];
    this.propNodes.clear();
    this.actors = [];
    this.doorHovered = false;
    this.hintTimerSec = 7.2;
    this.hintDismissed = false;
    this.windowSkyImg = null;
    this.windowSkyMood = null;

    this.cameras.main.setBackgroundColor(0x160f1a);
    this.cameras.main.roundPixels = true;
    this.input.mouse?.disableContextMenu();

    // Record visit & warm entrance audio
    store.recordCottageVisit();
    sound.doorChime();
    sound.playBgm('garden');
    sound.setRainAmbience(store.state.settings.weather === 'drizzle');

    // Optional WebGL atmosphere grading (kept crisp, dry & cozy indoors!)
    if (store.state.settings.shadersEnabled) {
      this.atmosphereFx = attachAtmospherePostFX(this);
      this.syncAtmosphere();
    } else {
      this.atmosphereFx = null;
    }

    // Build interior layers
    this.buildRoomShell();
    this.initAmbientPools();
    this.redrawSurfaces();
    this.syncWindowSkyTexture();
    this.redrawWindowFrame();
    this.buildExitDoormat();

    // Populate furniture props, saved Zen Bonsai trophies, indoor cats & adopted kittens
    this.rebuildFurnitureNodes();
    this.renderBonsaiTrophies();
    this.rebuildCats();
    this.renderIndoorKittens();

    // HUD & hint strip
    this.buildHud();
    this.buildDragHint();
    bindAchievementToast(
      this,
      (fn) => store.onAchievement(fn),
      () => store.state.settings.lang,
    );

    // Input wiring
    this.bindInputs();

    // Mobile portrait handheld deck bridge
    this.bindMobileBridge();

    // Store reactivity
    this.unsubStore = store.subscribe(() => {
      if (!this.sys.isActive()) return;
      this.syncAtmosphere();
      this.syncWindowSkyTexture();
      this.refreshHudLabels();
      this.pushMobileSnapshot(true);
    });

    // Automated inspection / debug hooks
    this.exposeDebugHooks();

    // Clean teardown on shutdown
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanup());

    // Enter iris/bayer transition
    playSceneEnterTransition(this, this.enterTransStyle, 250);

    // First-frame dynamic render so screenshot at t=0 is already rich & alive
    this.drawAnimatedWindow(0);
    this.drawCurtains(0);
    this.drawFairyLights(0);
    this.drawLightShaft(0);
    this.drawAllPropFx(0);
    this.drawDustMotes(0);

    if (this.pendingOpenDecor) {
      this.openDecorDrawer(this.pendingDecorTab, 0);
    }
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, Math.max(0.001, deltaMs * 0.001));
    this.elapsedSec += dt;
    if (this.entryGraceSec > 0) {
      this.entryGraceSec = Math.max(0, this.entryGraceSec - dt);
    }

    // Ambient outdoor bay window + swaying curtains + twinkling fairy lights
    this.syncWindowSkyTexture();
    this.stepWindowParticles(dt);
    this.drawAnimatedWindow(this.elapsedSec);
    this.drawCurtains(this.elapsedSec);
    this.drawFairyLights(this.elapsedSec);
    this.drawLightShaft(this.elapsedSec);

    // Live furniture FX (hearth flames, koi tank, matcha steam, paper lamp glow)
    this.drawAllPropFx(this.elapsedSec);

    // Sunlit golden dust motes
    this.stepDustMotes(dt);
    this.drawDustMotes(this.elapsedSec);

    // Update Hero Mochi + indoor squad cats
    this.updateCats(dt);

    // Auto-fade bottom drag hint strip cleanly
    this.updateDragHint(dt);

    // Highlight exit pill when Mochi nears the doormat or pointer hovers
    this.updateExitDoorHighlight();

    // Smoothly track hero X for mobile portrait 'fill' mode
    const hero = this.actors.find((a) => a.isHero);
    if (hero) {
      const nextFocus = Phaser.Math.Clamp(hero.x / VIEW_W, 0.14, 0.86);
      if (Math.abs(nextFocus - this.lastFocusNormX) > 0.008) {
        this.lastFocusNormX = nextFocus;
        mobileBridge.updateHud({ focusNormX: nextFocus });
      }
    }

    this.pointerConsumed = false;
  }

  // ---------------------------------------------------------------------------
  // Atmosphere & mood helpers
  // ---------------------------------------------------------------------------

  private getEffectiveMood(): AtmosphereMood {
    const mood = store.state.settings.skyMood;
    if (mood === 'day' || mood === 'sunset' || mood === 'night') return mood;
    const hr = new Date().getHours();
    if (hr >= 6 && hr < 16) return 'day';
    if (hr >= 16 && hr < 20) return 'sunset';
    return 'night';
  }

  private getMoodLabel(lang: Lang): string {
    const m = this.getEffectiveMood();
    if (m === 'day') return t(lang, 'moodDay');
    if (m === 'night') return t(lang, 'moodNight');
    return t(lang, 'moodSunset');
  }

  private getSeason(): SeasonId {
    const s = store.state.settings.season;
    return isValidSeason(s) ? s : 'summer';
  }

  private getWeather(): WeatherKind {
    return store.state.settings.weather;
  }

  private syncAtmosphere(): void {
    if (!this.atmosphereFx) return;
    // Keep rain mist at 0 indoors so the cottage feels warm & dry while rain falls outside!
    updateAtmosphereUniforms(this.atmosphereFx, this.getEffectiveMood(), 0);
  }

  // ---------------------------------------------------------------------------
  // Cozy Timber-Framed Room Architecture
  // ---------------------------------------------------------------------------

  private renderIndoorKittens(): void {
    const list = store.state.nursery?.kittens ?? [];
    if (list.length === 0 || !this.textures.exists('kittens_sheet')) return;
    const spots: readonly [number, number, 0 | 3][] = [
      [122, 166, 3], // curled napping near fireplace hearth!
      [284, 194, 0], // sitting playfully on central rug
      [208, 178, 3], // cozy loaf beside kotatsu
    ];
    list.slice(0, 3).forEach((k, idx) => {
      const [kx, ky, col] = spots[idx];
      this.add.ellipse(kx, ky + 1, 11, 4, 0x160f1a, 0.32).setDepth(ky - 1);
      const sprite = this.add
        .image(kx, ky, 'kittens_sheet', getKittenFrame(k.coat, col))
        .setOrigin(0.5, 14 / 16)
        .setDepth(ky)
        .setInteractive({ useHandCursor: true });
      sprite.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (ptr.rightButtonReleased() || this.photoModeActive || this.decorOpen) return;
        sound.unlock();
        sound.kittenMew();
        const res = store.petKitten(k.id);
        if (res.ok) {
          sprite.setFrame(getKittenFrame(k.coat, 1));
          this.time.delayedCall(260, () => {
            if (sprite.active) sprite.setFrame(getKittenFrame(k.coat, col));
          });
          spawnParticleBurst(this, kx, ky - 8, 2, 5, 0xff9ec2, 18, ky + 6);
          const nm = store.state.settings.lang === 'vi' ? k.nameVi : k.name;
          spawnFloatingText(this, kx, ky - 16, `${nm} +${res.affectionGain}♥`, '#ffb8d4', 7);
        }
      });
    });
  }

  private renderBonsaiTrophies(): void {
    const trophies = store.state.bonsai?.savedTrophies ?? [];
    if (trophies.length === 0 || !this.textures.exists('bonsai_sheet')) return;
    const count = Math.min(3, trophies.length);
    const shelfW = count * 28 + 14;
    const shelfX = Math.round(WIN_CX - shelfW / 2);
    const shelfY = 123;
    const sg = this.add.graphics().setDepth(35);
    sg.fillStyle(0x1c1420, 1);
    sg.fillRect(shelfX - 1, shelfY, shelfW + 2, 5);
    sg.fillStyle(0x8c5a34, 1);
    sg.fillRect(shelfX, shelfY + 1, shelfW, 2);
    sg.fillStyle(0x5e3a20, 1);
    sg.fillRect(shelfX, shelfY + 3, shelfW, 1);

    for (let i = 0; i < count; i++) {
      const spec = BONSAI_SPECIES_MAP[trophies[i]];
      if (!spec) continue;
      const bx = Math.round(WIN_CX + (i - (count - 1) / 2) * 28);
      const pot = this.add
        .image(bx, shelfY + 1, 'bonsai_sheet', spec.frame)
        .setOrigin(0.5, 44 / 48)
        .setScale(0.56)
        .setDepth(36)
        .setInteractive({ useHandCursor: true });
      pot.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (ptr.rightButtonReleased() || this.photoModeActive || this.decorOpen) return;
        sound.unlock();
        sound.uiClick();
        transitionToScene(this, 'BonsaiScene', {}, 'bayer');
      });
    }
  }

  private buildRoomShell(): void {
    // Deep cutaway outer backdrop
    const outer = this.add.graphics().setDepth(0);
    outer.fillStyle(0x160f1a, 1);
    outer.fillRect(0, 0, VIEW_W, VIEW_H);

    // Surface layers
    this.roomWallGfx = this.add.graphics().setDepth(5);
    this.roomFloorGfx = this.add.graphics().setDepth(6);
    this.roomRugGfx = this.add.graphics().setDepth(8);
    this.doormatGfx = this.add.graphics().setDepth(10);

    // Bay window animated graphics (sky image sits at depth 11)
    this.windowOutdoorGfx = this.add.graphics().setDepth(12);
    this.windowFrameGfx = this.add.graphics().setDepth(14);
    this.curtainGfx = this.add.graphics().setDepth(15);

    // Exposed oak timber shell (ceiling beam bar, side posts, corner braces, foundation sill)
    const frame = this.add.graphics().setDepth(18);

    // Side cutaway timber panels (x=0..24, x=456..480)
    frame.fillStyle(0x1b121e, 1);
    frame.fillRect(0, 0, ROOM_LEFT, VIEW_H);
    frame.fillRect(ROOM_RIGHT, 0, VIEW_W - ROOM_RIGHT, VIEW_H);

    // Subtle dark vertical wood log texture inside side walls
    for (const sideX of [0, ROOM_RIGHT]) {
      frame.fillStyle(0x281b25, 1);
      frame.fillRect(sideX + 3, 28, 18, FLOOR_BOTTOM - 28);
      frame.fillStyle(0x36232a, 1);
      frame.fillRect(sideX + 6, 30, 12, FLOOR_BOTTOM - 32);
      // Horizontal cutaway wall plank hints
      frame.fillStyle(0x1c131d, 0.85);
      for (let py = 36; py < FLOOR_BOTTOM; py += 16) {
        frame.fillRect(sideX + 3, py, 18, 1);
      }
    }

    // Angled cutaway inner corner trim shading (gives true 2.5D depth!)
    frame.fillStyle(0x1c1420, 0.24);
    frame.fillPoints(
      [
        new Phaser.Geom.Point(ROOM_LEFT, WALL_TOP),
        new Phaser.Geom.Point(ROOM_LEFT + 10, WALL_TOP),
        new Phaser.Geom.Point(ROOM_LEFT + 10, WALL_BOTTOM),
        new Phaser.Geom.Point(ROOM_LEFT, WALL_BOTTOM + 6),
      ],
      true,
    );
    frame.fillPoints(
      [
        new Phaser.Geom.Point(ROOM_RIGHT, WALL_TOP),
        new Phaser.Geom.Point(ROOM_RIGHT - 10, WALL_TOP),
        new Phaser.Geom.Point(ROOM_RIGHT - 10, WALL_BOTTOM),
        new Phaser.Geom.Point(ROOM_RIGHT, WALL_BOTTOM + 6),
      ],
      true,
    );

    // Inner vertical walnut framing posts flanking the room
    for (const px of [ROOM_LEFT - 5, ROOM_RIGHT - 1]) {
      frame.fillStyle(0x1c1420, 1);
      frame.fillRect(px, 26, 7, FLOOR_BOTTOM - 22);
      frame.fillStyle(0x5c3824, 1);
      frame.fillRect(px + 1, 27, 5, FLOOR_BOTTOM - 24);
      frame.fillStyle(0x825134, 1);
      frame.fillRect(px + 2, 27, 2, FLOOR_BOTTOM - 24);
      frame.fillStyle(0x3c2319, 1);
      frame.fillRect(px + 5, 27, 1, FLOOR_BOTTOM - 24);
      // Tiny brass stud rivets
      frame.fillStyle(0xd9a84a, 1);
      frame.fillRect(px + 3, 35, 1, 1);
      frame.fillRect(px + 3, 121, 1, 1);
      frame.fillRect(px + 3, 236, 1, 1);
    }

    // Angled floor corner baseboard molding on left & right cutaway edges
    frame.fillStyle(0x1c1420, 1);
    frame.fillPoints(
      [
        new Phaser.Geom.Point(ROOM_LEFT - 1, FLOOR_BOTTOM),
        new Phaser.Geom.Point(ROOM_LEFT + 8, FLOOR_BOTTOM - 8),
        new Phaser.Geom.Point(ROOM_LEFT + 8, FLOOR_BOTTOM),
      ],
      true,
    );
    frame.fillPoints(
      [
        new Phaser.Geom.Point(ROOM_RIGHT + 1, FLOOR_BOTTOM),
        new Phaser.Geom.Point(ROOM_RIGHT - 8, FLOOR_BOTTOM - 8),
        new Phaser.Geom.Point(ROOM_RIGHT - 8, FLOOR_BOTTOM),
      ],
      true,
    );

    // Warm ceiling beam bar (y=0..30) with exposed oak rafters
    frame.fillStyle(0x1c131d, 1);
    frame.fillRect(0, 0, VIEW_W, 30);
    frame.fillStyle(0x34211d, 1);
    frame.fillRect(0, 0, VIEW_W, 25);
    // Subtle dark timber ceiling slats
    frame.fillStyle(0x281918, 1);
    for (let cy = 4; cy < 24; cy += 5) {
      frame.fillRect(0, cy, VIEW_W, 1);
    }
    // Exposed vertical oak rafter blocks along the header
    for (let rx = 20; rx < VIEW_W; rx += 54) {
      frame.fillStyle(0x1c1420, 1);
      frame.fillRect(rx, 0, 10, 25);
      frame.fillStyle(0x4c2f21, 1);
      frame.fillRect(rx + 1, 0, 8, 25);
      frame.fillStyle(0x6b432b, 1);
      frame.fillRect(rx + 2, 0, 3, 24);
    }
    // Main horizontal oak tie-beam (y=24..31) with bevel & brass hooks
    frame.fillStyle(0x1c1420, 1);
    frame.fillRect(0, 24, VIEW_W, 8);
    frame.fillStyle(0x7c4f31, 1);
    frame.fillRect(0, 25, VIEW_W, 5);
    frame.fillStyle(0xa87148, 1);
    frame.fillRect(0, 25, VIEW_W, 1);
    frame.fillStyle(0x4d2e1e, 1);
    frame.fillRect(0, 29, VIEW_W, 1);
    // Soft cast shadow beneath tie beam onto back wall
    frame.fillStyle(0x18101c, 0.28);
    frame.fillRect(ROOM_LEFT, 32, ROOM_W, 3);
    frame.fillStyle(0x18101c, 0.12);
    frame.fillRect(ROOM_LEFT, 35, ROOM_W, 2);

    // Diagonal oak knee-braces in upper-left & upper-right corners
    const drawBrace = (bx: number, dir: 1 | -1) => {
      frame.fillStyle(0x1c1420, 1);
      frame.fillPoints(
        [
          new Phaser.Geom.Point(bx, 31),
          new Phaser.Geom.Point(bx + dir * 18, 31),
          new Phaser.Geom.Point(bx, 49),
        ],
        true,
      );
      frame.fillStyle(0x694129, 1);
      frame.fillPoints(
        [
          new Phaser.Geom.Point(bx + dir * 1, 32),
          new Phaser.Geom.Point(bx + dir * 14, 32),
          new Phaser.Geom.Point(bx + dir * 1, 45),
        ],
        true,
      );
      frame.fillStyle(0x915d3c, 1);
      frame.fillRect(dir > 0 ? bx + 2 : bx - 8, 32, 6, 2);
      frame.fillStyle(0x1c1420, 1);
      frame.fillTriangle(
        bx + dir * 1,
        32,
        bx + dir * 5,
        32,
        bx + dir * 1,
        36,
      );
    };
    drawBrace(ROOM_LEFT + 1, 1);
    drawBrace(ROOM_RIGHT - 1, -1);

    // Brass fairy-light ceiling hooks across the tie beam
    const hookXs = [44, 118, 188, 292, 362, 436];
    for (const hx of hookXs) {
      frame.fillStyle(0x1c1420, 1);
      frame.fillRect(hx - 1, 28, 3, 4);
      frame.fillStyle(0xf0bf52, 1);
      frame.fillRect(hx, 29, 1, 2);
    }

    // Bottom cutaway foundation sill (y=244..270) with centered doorway notch
    const notchL = DOOR_X - 36;
    const notchR = DOOR_X + 36;
    frame.fillStyle(0x18101c, 1);
    frame.fillRect(0, FLOOR_BOTTOM, VIEW_W, VIEW_H - FLOOR_BOTTOM);
    // Warm walnut top cutaway rim (split by doorway threshold!)
    frame.fillStyle(0x6b432b, 1);
    frame.fillRect(ROOM_LEFT - 4, FLOOR_BOTTOM + 1, notchL - (ROOM_LEFT - 4), 5);
    frame.fillRect(notchR, FLOOR_BOTTOM + 1, ROOM_RIGHT + 4 - notchR, 5);
    frame.fillStyle(0x96633f, 1);
    frame.fillRect(ROOM_LEFT - 4, FLOOR_BOTTOM + 1, notchL - (ROOM_LEFT - 4), 1);
    frame.fillRect(notchR, FLOOR_BOTTOM + 1, ROOM_RIGHT + 4 - notchR, 1);
    frame.fillStyle(0x3a231b, 1);
    frame.fillRect(ROOM_LEFT - 4, FLOOR_BOTTOM + 6, notchL - (ROOM_LEFT - 4), 18);
    frame.fillRect(notchR, FLOOR_BOTTOM + 6, ROOM_RIGHT + 4 - notchR, 18);
    // Cozy cutaway foundation stone blocks along bottom edge
    for (let sx = 28; sx < VIEW_W - 28; sx += 26) {
      if (sx + 22 > notchL - 2 && sx < notchR + 2) continue;
      frame.fillStyle(0x281a21, 1);
      frame.fillRect(sx, FLOOR_BOTTOM + 9, 23, 12);
      frame.fillStyle(0x4a312c, 1);
      frame.fillRect(sx + 1, FLOOR_BOTTOM + 10, 21, 10);
      frame.fillStyle(0x5e4138, 1);
      frame.fillRect(sx + 1, FLOOR_BOTTOM + 10, 21, 1);
    }
    // Doorway jamb posts & brass threshold sill
    frame.fillStyle(0x1c1420, 1);
    frame.fillRect(notchL - 3, FLOOR_BOTTOM - 2, 5, 24);
    frame.fillRect(notchR - 2, FLOOR_BOTTOM - 2, 5, 24);
    frame.fillStyle(0x8a5837, 1);
    frame.fillRect(notchL - 2, FLOOR_BOTTOM - 1, 3, 22);
    frame.fillRect(notchR - 1, FLOOR_BOTTOM - 1, 3, 22);
    frame.fillStyle(0xd9a84a, 1);
    frame.fillRect(notchL + 2, FLOOR_BOTTOM, notchR - notchL - 4, 2);
    frame.fillStyle(0x523424, 1);
    frame.fillRect(notchL + 2, FLOOR_BOTTOM + 2, notchR - notchL - 4, 24);

    // Animated light & particle layers
    this.fairyLightsGfx = this.add.graphics().setDepth(20);
    this.lightShaftGfx = this.add.graphics().setDepth(22);
    this.floorGlowGfx = this.add.graphics().setDepth(28);
    this.dustGfx = this.add.graphics().setDepth(310);
  }

  private initAmbientPools(): void {
    // Fairy-light catenary garlands flanking & bridging across ceiling tie-beam
    const spans: readonly [number, number, number][] = [
      [44, 118, 6],
      [118, 188, 5],
      [188, 292, 7],
      [292, 362, 5],
      [362, 436, 6],
    ];
    const tints = [0xffe796, 0xffd078, 0xfff4c4, 0xffbd70];
    this.fairyBulbs = [];
    let idx = 0;
    for (const [x0, x1, count] of spans) {
      for (let i = 1; i <= count; i++) {
        const u = i / (count + 1);
        const sag = Math.sin(u * Math.PI) * 6;
        this.fairyBulbs.push({
          x: Math.round(x0 + (x1 - x0) * u),
          y: Math.round(31 + sag),
          phase: idx * 0.93,
          tint: tints[idx % tints.length],
        });
        idx++;
      }
    }

    // 18 lazy golden dust motes inside the sunlit room
    this.dustMotes = [];
    for (let i = 0; i < 18; i++) {
      this.dustMotes.push({
        x: ROOM_LEFT + 18 + ((i * 73 + 29) % (ROOM_W - 36)),
        y: WALL_TOP + 22 + ((i * 41 + 17) % (FLOOR_BOTTOM - WALL_TOP - 38)),
        vx: ((i % 3) - 1) * 2.2,
        vy: -(2.6 + (i % 4) * 0.8),
        phase: i * 1.17,
        size: i % 5 === 0 ? 2 : 1,
        alpha: 0.28 + (i % 4) * 0.12,
      });
    }

    // Outdoor weather/season particles clipped inside bay window glass
    this.winParticles = [];
    for (let i = 0; i < 24; i++) {
      this.winParticles.push({
        x: GLASS_X + ((i * 19 + 7) % GLASS_W),
        y: GLASS_Y + ((i * 13 + 3) % GLASS_H),
        vx: -6 - (i % 4) * 2,
        vy: 14 + (i % 5) * 4,
        phase: i * 0.81,
        colorIdx: i,
        size: i % 4 === 0 ? 2 : 1,
      });
    }
  }

  private redrawSurfaces(): void {
    const cottage = store.state.cottage;
    this.drawWallpaper(cottage.wallpaper);
    this.drawFlooring(cottage.flooring);
    this.drawRug(cottage.rug);
  }

  private drawWallpaper(id: WallpaperId): void {
    const g = this.roomWallGfx;
    g.clear();
    const def = WALLPAPERS.find((w) => w.id === id) ?? WALLPAPERS[0];

    g.fillStyle(def.primaryHex, 1);
    g.fillRect(ROOM_LEFT, WALL_TOP, ROOM_W, WALL_H);

    if (id === 'cream_timber') {
      // Soft vertical cream stripes
      g.fillStyle(def.secondaryHex, 1);
      for (let x = ROOM_LEFT; x < ROOM_RIGHT; x += 12) {
        g.fillRect(x, WALL_TOP, 5, 62);
      }
      // Subtle warm highlight stripe
      g.fillStyle(0xf7ead4, 0.55);
      for (let x = ROOM_LEFT + 6; x < ROOM_RIGHT; x += 12) {
        g.fillRect(x, WALL_TOP, 1, 62);
      }
      // Timber framing studs & lower oak wainscoting (y=92..120)
      this.drawWainscoting(g, 0x875a3b, 0x6b432a, 0xa87650, 0x452a1b);
    } else if (id === 'sage_botanical') {
      // Gentle tonal sage stripes
      g.fillStyle(def.secondaryHex, 1);
      for (let x = ROOM_LEFT; x < ROOM_RIGHT; x += 16) {
        g.fillRect(x, WALL_TOP, 8, 66);
      }
      // Crisp repeating pixel leaf clusters & tiny cream buds
      for (let row = 0; row < 3; row++) {
        const ly = WALL_TOP + 12 + row * 20;
        const offset = (row & 1) * 14;
        for (let lx = ROOM_LEFT + 14 + offset; lx < ROOM_RIGHT - 10; lx += 28) {
          g.fillStyle(def.accentHex, 0.82);
          g.fillRect(lx, ly - 2, 1, 7);
          g.fillRect(lx - 3, ly, 3, 2);
          g.fillRect(lx - 4, ly - 1, 2, 1);
          g.fillRect(lx + 1, ly + 1, 3, 2);
          g.fillRect(lx + 3, ly, 2, 1);
          g.fillStyle(0xdde8cc, 0.9);
          g.fillRect(lx, ly - 3, 1, 1);
        }
      }
      this.drawWainscoting(g, 0x5c734c, 0x475c3a, 0x7c9467, 0x2c3b25);
    } else if (id === 'sakura_blush') {
      // Delicate rose silk weave
      g.fillStyle(def.secondaryHex, 0.9);
      for (let x = ROOM_LEFT; x < ROOM_RIGHT; x += 14) {
        g.fillRect(x, WALL_TOP, 6, 66);
      }
      g.fillStyle(0xfff0f5, 0.4);
      for (let y = WALL_TOP + 6; y < 94; y += 12) {
        g.fillRect(ROOM_LEFT, y, ROOM_W, 1);
      }
      // Repeating tiny 5-pixel sakura blossoms & drifting petals
      for (let row = 0; row < 3; row++) {
        const by = WALL_TOP + 13 + row * 21;
        const off = (row & 1) * 16;
        for (let bx = ROOM_LEFT + 14 + off; bx < ROOM_RIGHT - 12; bx += 32) {
          g.fillStyle(0xffa6c4, 0.95);
          g.fillRect(bx, by - 2, 2, 2);
          g.fillRect(bx - 2, by, 2, 2);
          g.fillRect(bx + 2, by, 2, 2);
          g.fillRect(bx - 1, by + 2, 2, 2);
          g.fillRect(bx + 1, by + 2, 2, 2);
          g.fillStyle(0xfff5d6, 1);
          g.fillRect(bx, by, 2, 2);
          // Stray petal
          g.fillStyle(0xffe0ec, 0.85);
          g.fillRect(bx + 11, by + 5, 2, 1);
        }
      }
      this.drawWainscoting(g, 0x8f566b, 0x724153, 0xb5758d, 0x422230);
    } else if (id === 'twilight_star') {
      // Deep velvet indigo vertical bands
      g.fillStyle(def.secondaryHex, 1);
      for (let x = ROOM_LEFT; x < ROOM_RIGHT; x += 18) {
        g.fillRect(x, WALL_TOP, 9, 68);
      }
      // Gold pixel stars, dust dots & tiny crescent moons
      for (let i = 0; i < 42; i++) {
        const sx = ROOM_LEFT + 10 + ((i * 53 + 11) % (ROOM_W - 20));
        const sy = WALL_TOP + 8 + ((i * 29 + 5) % 56);
        if (i % 7 === 0) {
          // Crisp 4-point star
          g.fillStyle(def.accentHex, 0.95);
          g.fillRect(sx, sy - 2, 1, 5);
          g.fillRect(sx - 2, sy, 5, 1);
          g.fillStyle(0xfffbe0, 1);
          g.fillRect(sx, sy, 1, 1);
        } else if (i % 11 === 0) {
          // Tiny golden crescent moon
          g.fillStyle(def.accentHex, 0.9);
          g.fillRect(sx, sy - 2, 2, 5);
          g.fillRect(sx - 1, sy - 1, 1, 3);
          g.fillStyle(def.primaryHex, 1);
          g.fillRect(sx + 1, sy - 1, 1, 3);
        } else {
          g.fillStyle(i % 2 === 0 ? 0xffe48c : 0xc7c6ff, 0.65);
          g.fillRect(sx, sy, 1, 1);
        }
      }
      this.drawWainscoting(g, 0x2c294a, 0x201d38, 0xd4b259, 0x161326);
    } else {
      // tet_gold: Crimson brocade with crisp golden diamond lattice & medallions
      g.fillStyle(def.secondaryHex, 1);
      for (let y = WALL_TOP; y < 94; y += 2) {
        for (let x = ROOM_LEFT; x < ROOM_RIGHT; x += 2) {
          const rx = (x - ROOM_LEFT) % 16;
          const ry = (y - WALL_TOP) % 16;
          if (rx === ry || rx + ry === 14) {
            g.fillRect(x, y, 2, 2);
          }
        }
      }
      // Golden diamond lattice highlights
      g.fillStyle(def.accentHex, 0.34);
      for (let y = WALL_TOP; y < 92; y += 16) {
        for (let x = ROOM_LEFT + 8; x < ROOM_RIGHT - 4; x += 16) {
          for (let k = 0; k < 8; k += 2) {
            g.fillRect(x + k, y + k, 1, 1);
            g.fillRect(x - k, y + k, 1, 1);
            g.fillRect(x + k, y + 14 - k, 1, 1);
            g.fillRect(x - k, y + 14 - k, 1, 1);
          }
          // Lucky gold medallion dot in center
          g.fillStyle(def.accentHex, 0.72);
          g.fillRect(x - 1, y + 6, 3, 3);
          g.fillStyle(def.primaryHex, 1);
          g.fillRect(x, y + 7, 1, 1);
          g.fillStyle(def.accentHex, 0.34);
        }
      }
      this.drawWainscoting(g, 0x5c1f20, 0x451517, 0xf2c64b, 0x290c0e);
    }

    // Solid oak baseboard strip at y=118..126 across all wallpapers
    g.fillStyle(0x1c1420, 1);
    g.fillRect(ROOM_LEFT, 118, ROOM_W, 8);
    g.fillStyle(0x6e462c, 1);
    g.fillRect(ROOM_LEFT, 119, ROOM_W, 6);
    g.fillStyle(0x9a6842, 1);
    g.fillRect(ROOM_LEFT, 119, ROOM_W, 1);
    g.fillStyle(0x45291a, 1);
    g.fillRect(ROOM_LEFT, 124, ROOM_W, 1);
  }

  private drawWainscoting(
    g: Phaser.GameObjects.Graphics,
    panelFill: number,
    recessFill: number,
    railHighlight: number,
    inkHex: number,
  ): void {
    // Chair rail molding at y=91..95
    g.fillStyle(inkHex, 1);
    g.fillRect(ROOM_LEFT, 91, ROOM_W, 5);
    g.fillStyle(panelFill, 1);
    g.fillRect(ROOM_LEFT, 92, ROOM_W, 3);
    g.fillStyle(railHighlight, 1);
    g.fillRect(ROOM_LEFT, 92, ROOM_W, 1);
    // Lower wainscoting band y=96..118
    g.fillStyle(panelFill, 1);
    g.fillRect(ROOM_LEFT, 96, ROOM_W, 22);
    for (let x = ROOM_LEFT + 4; x < ROOM_RIGHT - 4; x += 24) {
      const pw = Math.min(20, ROOM_RIGHT - 4 - x);
      if (pw < 8) continue;
      g.fillStyle(inkHex, 0.65);
      g.fillRect(x, 99, pw, 16);
      g.fillStyle(recessFill, 1);
      g.fillRect(x + 1, 100, pw - 2, 14);
      g.fillStyle(railHighlight, 0.25);
      g.fillRect(x + 1, 113, pw - 2, 1);
    }
  }

  private drawFlooring(id: FlooringId): void {
    const g = this.roomFloorGfx;
    g.clear();
    const def = FLOORINGS.find((f) => f.id === id) ?? FLOORINGS[0];

    g.fillStyle(def.primaryHex, 1);
    g.fillRect(ROOM_LEFT, FLOOR_TOP, ROOM_W, FLOOR_H);

    if (id === 'warm_oak') {
      const plankH = 10;
      for (let row = 0; row * plankH < FLOOR_H; row++) {
        const py = FLOOR_TOP + row * plankH;
        const h = Math.min(plankH, FLOOR_BOTTOM - py);
        // Subtle alternating warm oak tone
        if (row % 2 === 1) {
          g.fillStyle(def.secondaryHex, 0.45);
          g.fillRect(ROOM_LEFT, py, ROOM_W, h);
        }
        // Top bevel highlight
        g.fillStyle(0xc78f5d, 0.35);
        g.fillRect(ROOM_LEFT, py + 1, ROOM_W, 1);
        // Horizontal seam
        g.fillStyle(def.accentHex, 0.9);
        g.fillRect(ROOM_LEFT, py, ROOM_W, 1);
        // Staggered vertical plank joints + wood grain + tiny nail specks
        const stagger = (row * 37) % 68;
        for (let px = ROOM_LEFT + stagger; px < ROOM_RIGHT; px += 68) {
          if (px > ROOM_LEFT + 2) {
            g.fillStyle(def.accentHex, 0.85);
            g.fillRect(px, py, 1, h);
            g.fillStyle(0x3b2214, 0.65);
            g.fillRect(px - 2, py + 2, 1, 1);
            g.fillRect(px + 2, py + h - 3, 1, 1);
          }
          // Subtle grain line inside plank
          g.fillStyle(def.secondaryHex, 0.55);
          const gx = px + 12;
          if (gx + 22 < ROOM_RIGHT) {
            g.fillRect(gx, py + 4 + (row % 3), 22, 1);
          }
        }
      }
    } else if (id === 'tatami_mat') {
      // Traditional woven tatami mats (72x38 grids) with deep pine cloth heri borders
      const matW = 72;
      const matH = 39;
      for (let ry = 0; ry < 3; ry++) {
        const y0 = FLOOR_TOP + ry * matH;
        const mh = Math.min(matH, FLOOR_BOTTOM - y0);
        const offset = (ry & 1) * 36;
        for (let x0 = ROOM_LEFT - offset; x0 < ROOM_RIGHT; x0 += matW) {
          const sx = Math.max(ROOM_LEFT, x0);
          const ex = Math.min(ROOM_RIGHT, x0 + matW);
          const mw = ex - sx;
          if (mw <= 0) continue;
          const alt = ((Math.floor((x0 - ROOM_LEFT + offset) / matW) + ry) & 1) === 0;
          g.fillStyle(alt ? def.primaryHex : def.secondaryHex, 1);
          g.fillRect(sx, y0, mw, mh);
          // Fine rush weave grain
          g.fillStyle(alt ? def.secondaryHex : 0xa19657, 0.45);
          if (alt) {
            for (let wy = y0 + 3; wy < y0 + mh - 2; wy += 3) {
              g.fillRect(sx + 2, wy, Math.max(0, mw - 4), 1);
            }
          } else {
            for (let wx = sx + 3; wx < ex - 2; wx += 3) {
              g.fillRect(wx, y0 + 2, 1, Math.max(0, mh - 4));
            }
          }
          // Pine-green cloth heri border
          g.fillStyle(def.accentHex, 1);
          g.fillRect(sx, y0, mw, 3);
          g.fillRect(sx, y0 + mh - 1, mw, 1);
          if (x0 >= ROOM_LEFT) g.fillRect(x0, y0, 2, mh);
          // Tiny gold-sage woven stitches along border
          g.fillStyle(0x7ca16e, 0.55);
          for (let dx = sx + 2; dx < ex - 2; dx += 6) {
            g.fillRect(dx, y0 + 1, 2, 1);
          }
        }
      }
    } else if (id === 'honey_herring') {
      // Crisp stepped pixel herringbone zig-zag parquet
      const cell = 12;
      for (let y = FLOOR_TOP; y < FLOOR_BOTTOM; y += 6) {
        const row = Math.floor((y - FLOOR_TOP) / 6);
        for (let x = ROOM_LEFT; x < ROOM_RIGHT; x += cell) {
          const col = Math.floor((x - ROOM_LEFT) / cell);
          const up = ((col + row) & 1) === 0;
          const bw = Math.min(cell, ROOM_RIGHT - x);
          const bh = Math.min(6, FLOOR_BOTTOM - y);
          g.fillStyle(up ? def.primaryHex : def.secondaryHex, 1);
          g.fillRect(x, y, bw, bh);
          g.fillStyle(0xe2b072, up ? 0.35 : 0.14);
          g.fillRect(x + 1, y + 1, Math.max(0, bw - 2), 1);
          // Diagonal chevron groove
          g.fillStyle(def.accentHex, 0.65);
          g.fillRect(x, y, bw, 1);
          g.fillRect(x, y, 1, bh);
          for (let k = 0; k < Math.min(bh, 6); k++) {
            const dx = up ? k * 2 : bw - 2 - k * 2;
            if (dx >= 0 && dx < bw) g.fillRect(x + dx, y + k, 1, 1);
          }
        }
      }
    } else {
      // slate_hearth: Beveled stone hearth tiles with warm charcoal mortar
      const tw = 24;
      const th = 14;
      for (let row = 0; row * th < FLOOR_H; row++) {
        const y0 = FLOOR_TOP + row * th;
        const h = Math.min(th, FLOOR_BOTTOM - y0);
        const shift = (row & 1) * 12;
        for (let x0 = ROOM_LEFT - shift; x0 < ROOM_RIGHT; x0 += tw) {
          const sx = Math.max(ROOM_LEFT, x0);
          const ex = Math.min(ROOM_RIGHT, x0 + tw);
          const w = ex - sx;
          if (w <= 0) continue;
          const shade = ((row * 5 + Math.floor(x0 / tw) * 3) & 3);
          const tileHex = shade === 0 ? 0x76727d : shade === 1 ? def.primaryHex : shade === 2 ? def.secondaryHex : 0x64606b;
          g.fillStyle(tileHex, 1);
          g.fillRect(sx, y0, w, h);
          // Bevel highlight top/left
          g.fillStyle(0x8e8a96, 0.45);
          g.fillRect(sx + 1, y0 + 1, Math.max(0, w - 2), 1);
          // Mortar dark seams
          g.fillStyle(def.accentHex, 1);
          g.fillRect(sx, y0, w, 1);
          if (x0 >= ROOM_LEFT) g.fillRect(x0, y0, 1, h);
          // Mineral speck
          if (w > 10 && h > 6) {
            g.fillStyle(0x4b4752, 0.5);
            g.fillRect(sx + 5 + (shade * 3), y0 + 6, 2, 1);
          }
        }
      }
    }

    // Soft ambient occlusion shadow beneath the oak baseboard & along side posts
    g.fillStyle(0x160f1a, 0.34);
    g.fillRect(ROOM_LEFT, FLOOR_TOP, ROOM_W, 3);
    g.fillStyle(0x160f1a, 0.16);
    g.fillRect(ROOM_LEFT, FLOOR_TOP + 3, ROOM_W, 3);
    g.fillStyle(0x160f1a, 0.08);
    g.fillRect(ROOM_LEFT, FLOOR_TOP + 6, ROOM_W, 3);
    g.fillStyle(0x160f1a, 0.18);
    g.fillRect(ROOM_LEFT, FLOOR_TOP, 5, FLOOR_H);
    g.fillRect(ROOM_RIGHT - 5, FLOOR_TOP, 5, FLOOR_H);
  }

  private drawRug(id: RugId): void {
    const g = this.roomRugGfx;
    g.clear();
    if (id === 'none') return;
    const def = RUGS.find((r) => r.id === id);
    if (!def) return;

    if (id === 'terracotta_weave') {
      const rw = 176;
      const rh = 68;
      const rx = RUG_CX - rw / 2;
      const ry = RUG_CY - rh / 2;
      // Soft floor shadow
      g.fillStyle(0x160f1a, 0.24);
      g.fillRect(rx + 2, ry + 2, rw, rh);
      // Tassel fringes along left & right edges
      g.fillStyle(0xf2e3c2, 1);
      for (let ty = ry + 3; ty < ry + rh - 2; ty += 4) {
        g.fillRect(rx - 4, ty, 4, 2);
        g.fillRect(rx + rw, ty, 4, 2);
      }
      g.fillStyle(0x1c1420, 0.8);
      for (let ty = ry + 5; ty < ry + rh - 2; ty += 4) {
        g.fillRect(rx - 3, ty, 3, 1);
        g.fillRect(rx + rw, ty, 3, 1);
      }
      // Crisp dark border + terracotta body
      g.fillStyle(0x24161c, 1);
      g.fillRect(rx, ry, rw, rh);
      g.fillStyle(def.accentHex, 1);
      g.fillRect(rx + 1, ry + 1, rw - 2, rh - 2);
      g.fillStyle(def.primaryHex, 1);
      g.fillRect(rx + 4, ry + 4, rw - 8, rh - 8);
      // Warm cream-gold woven border frame
      g.lineStyle(2, def.secondaryHex, 0.95);
      g.strokeRect(rx + 7, ry + 7, rw - 14, rh - 14);
      g.lineStyle(1, def.accentHex, 0.85);
      g.strokeRect(rx + 11, ry + 11, rw - 22, rh - 22);
      // Repeating woven diamond band across center
      for (let dx = rx + 26; dx <= rx + rw - 26; dx += 20) {
        g.fillStyle(def.secondaryHex, 0.92);
        g.fillPoints(
          [
            new Phaser.Geom.Point(dx, RUG_CY - 8),
            new Phaser.Geom.Point(dx + 8, RUG_CY),
            new Phaser.Geom.Point(dx, RUG_CY + 8),
            new Phaser.Geom.Point(dx - 8, RUG_CY),
          ],
          true,
        );
        g.fillStyle(def.accentHex, 0.9);
        g.fillPoints(
          [
            new Phaser.Geom.Point(dx, RUG_CY - 4),
            new Phaser.Geom.Point(dx + 4, RUG_CY),
            new Phaser.Geom.Point(dx, RUG_CY + 4),
            new Phaser.Geom.Point(dx - 4, RUG_CY),
          ],
          true,
        );
      }
      // Subtle horizontal woven thread texture
      g.fillStyle(0xffe0b5, 0.1);
      for (let wy = ry + 6; wy < ry + rh - 6; wy += 4) {
        g.fillRect(rx + 6, wy, rw - 12, 1);
      }
    } else if (id === 'sakura_round') {
      const rx = 82;
      const ry = 35;
      // Scalloped blossom petal silhouette around oval rim
      g.fillStyle(0x160f1a, 0.22);
      g.fillEllipse(RUG_CX + 1, RUG_CY + 3, rx * 2 + 6, ry * 2 + 4);
      const petals = 12;
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * Math.PI * 2;
        const px = Math.round(RUG_CX + Math.cos(a) * (rx - 4));
        const py = Math.round(RUG_CY + Math.sin(a) * (ry - 2));
        g.fillStyle(0x2a1822, 1);
        g.fillEllipse(px, py, 26, 15);
      }
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * Math.PI * 2;
        const px = Math.round(RUG_CX + Math.cos(a) * (rx - 4));
        const py = Math.round(RUG_CY + Math.sin(a) * (ry - 2));
        g.fillStyle(def.accentHex, 1);
        g.fillEllipse(px, py, 24, 13);
        g.fillStyle(def.primaryHex, 1);
        g.fillEllipse(px, py, 20, 10);
      }
      g.fillStyle(def.primaryHex, 1);
      g.fillEllipse(RUG_CX, RUG_CY, rx * 2 - 4, ry * 2 - 2);
      g.lineStyle(2, def.secondaryHex, 0.92);
      g.strokeEllipse(RUG_CX, RUG_CY, rx * 1.65, ry * 1.6);
      // 5-petal center sakura emblem
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        const px = Math.round(RUG_CX + Math.cos(a) * 16);
        const py = Math.round(RUG_CY + Math.sin(a) * 8);
        g.fillStyle(def.secondaryHex, 0.92);
        g.fillEllipse(px, py, 16, 9);
      }
      g.fillStyle(0xffe082, 1);
      g.fillEllipse(RUG_CX, RUG_CY, 12, 6);
    } else if (id === 'koi_teal') {
      const rx = 86;
      const ry = 35;
      g.fillStyle(0x160f1a, 0.24);
      g.fillEllipse(RUG_CX + 2, RUG_CY + 3, rx * 2, ry * 2);
      g.fillStyle(0x182028, 1);
      g.fillEllipse(RUG_CX, RUG_CY, rx * 2, ry * 2);
      g.fillStyle(def.accentHex, 1);
      g.fillEllipse(RUG_CX, RUG_CY, rx * 2 - 3, ry * 2 - 3);
      g.fillStyle(def.primaryHex, 1);
      g.fillEllipse(RUG_CX, RUG_CY, rx * 2 - 10, ry * 2 - 8);
      // Inner aqua-gold stitched rim
      g.lineStyle(1, def.secondaryHex, 0.85);
      g.strokeEllipse(RUG_CX, RUG_CY, rx * 2 - 14, ry * 2 - 11);
      // Stepped wave arcs inside pond rug
      g.lineStyle(1, def.secondaryHex, 0.42);
      for (let wy = RUG_CY - 16; wy <= RUG_CY + 16; wy += 10) {
        const halfW = Math.round(Math.sqrt(Math.max(0, 1 - ((wy - RUG_CY) / (ry - 7)) ** 2)) * (rx - 16));
        const off = ((wy / 10) & 1) * 9;
        for (let wx = RUG_CX - halfW + off; wx <= RUG_CX + halfW - 10; wx += 18) {
          g.beginPath();
          g.arc(wx + 5, wy + 3, 6, Math.PI * 1.15, Math.PI * 1.85);
          g.strokePath();
        }
      }
      // Twin woven koi silhouettes curving gently
      g.fillStyle(0xf58a42, 0.9);
      g.fillEllipse(RUG_CX - 38, RUG_CY - 4, 14, 5);
      g.fillTriangle(RUG_CX - 46, RUG_CY - 4, RUG_CX - 51, RUG_CY - 8, RUG_CX - 50, RUG_CY);
      g.fillStyle(0xfff4df, 0.92);
      g.fillEllipse(RUG_CX + 38, RUG_CY + 4, 14, 5);
      g.fillTriangle(RUG_CX + 46, RUG_CY + 4, RUG_CX + 51, RUG_CY, RUG_CX + 50, RUG_CY + 8);
      g.fillStyle(0xe85a3c, 0.9);
      g.fillRect(RUG_CX + 35, RUG_CY + 3, 4, 2);
    } else {
      // starlight_runner
      const rw = 188;
      const rh = 62;
      const rx = RUG_CX - rw / 2;
      const ry = RUG_CY - rh / 2;
      g.fillStyle(0x140d1e, 0.28);
      g.fillRect(rx + 2, ry + 2, rw, rh);
      // Golden corner tassels
      g.fillStyle(def.secondaryHex, 1);
      for (const [tx, ty] of [
        [rx - 4, ry + 2],
        [rx - 4, ry + rh - 5],
        [rx + rw, ry + 2],
        [rx + rw, ry + rh - 5],
      ]) {
        g.fillRect(tx, ty, 4, 3);
      }
      g.fillStyle(0x1a1326, 1);
      g.fillRect(rx, ry, rw, rh);
      g.fillStyle(def.accentHex, 1);
      g.fillRect(rx + 1, ry + 1, rw - 2, rh - 2);
      g.fillStyle(def.primaryHex, 1);
      g.fillRect(rx + 4, ry + 4, rw - 8, rh - 8);
      g.lineStyle(1, def.secondaryHex, 0.92);
      g.strokeRect(rx + 7, ry + 7, rw - 14, rh - 14);
      // Center golden compass star
      g.fillStyle(def.secondaryHex, 0.92);
      g.fillPoints(
        [
          new Phaser.Geom.Point(RUG_CX, RUG_CY - 12),
          new Phaser.Geom.Point(RUG_CX + 5, RUG_CY - 3),
          new Phaser.Geom.Point(RUG_CX + 18, RUG_CY),
          new Phaser.Geom.Point(RUG_CX + 5, RUG_CY + 3),
          new Phaser.Geom.Point(RUG_CX, RUG_CY + 12),
          new Phaser.Geom.Point(RUG_CX - 5, RUG_CY + 3),
          new Phaser.Geom.Point(RUG_CX - 18, RUG_CY),
          new Phaser.Geom.Point(RUG_CX - 5, RUG_CY - 3),
        ],
        true,
      );
      g.fillStyle(0xfff9de, 1);
      g.fillRect(RUG_CX - 1, RUG_CY - 1, 3, 3);
      // Twin flanking crescents & tiny stars
      for (const dir of [-1, 1]) {
        const mx = RUG_CX + dir * 56;
        g.fillStyle(def.secondaryHex, 0.88);
        g.fillCircle(mx, RUG_CY, 7);
        g.fillStyle(def.primaryHex, 1);
        g.fillCircle(mx - dir * 3, RUG_CY, 6);
        g.fillStyle(def.secondaryHex, 0.85);
        g.fillRect(mx - dir * 18, RUG_CY - 11, 2, 2);
        g.fillRect(mx - dir * 18, RUG_CY + 9, 2, 2);
        g.fillRect(mx + dir * 16, RUG_CY - 1, 2, 2);
      }
    }
  }

  private buildExitDoormat(): void {
    const g = this.doormatGfx;
    g.clear();
    const mw = 64;
    const mh = 16;
    const mx = DOOR_X - mw / 2;
    const my = DOOR_MAT_Y - mh / 2;

    // Subtle soft outdoor warmth spilling inside via concentric fillCircle
    g.fillStyle(0xffe29c, 0.08);
    g.fillCircle(DOOR_X, FLOOR_BOTTOM, 34);
    g.fillStyle(0xffe8ad, 0.09);
    g.fillCircle(DOOR_X, FLOOR_BOTTOM, 22);

    // Woven coir welcome mat
    g.fillStyle(0x1c1420, 0.9);
    g.fillRect(mx, my, mw, mh);
    g.fillStyle(0x8c5a34, 1);
    g.fillRect(mx + 1, my + 1, mw - 2, mh - 2);
    g.fillStyle(0xb57c4a, 1);
    g.fillRect(mx + 3, my + 3, mw - 6, mh - 6);
    g.fillStyle(0x6b3e24, 0.85);
    g.fillRect(mx + 5, my + 4, mw - 10, 1);
    g.fillRect(mx + 5, my + mh - 5, mw - 10, 1);
    // Tiny woven cat pawprint in mat center
    g.fillStyle(0x4a2a19, 0.9);
    g.fillRect(DOOR_X - 3, DOOR_MAT_Y, 6, 3);
    g.fillRect(DOOR_X - 4, DOOR_MAT_Y - 2, 2, 2);
    g.fillRect(DOOR_X - 1, DOOR_MAT_Y - 3, 2, 2);
    g.fillRect(DOOR_X + 2, DOOR_MAT_Y - 2, 2, 2);

    // Interactive doorway hit zone covering doormat + bottom sill pill
    const hit = this.add
      .rectangle(DOOR_X, 246, 76, 36, 0x000000, 0)
      .setDepth(415)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => {
      this.doorHovered = true;
      sound.uiHover();
    });
    hit.on('pointerout', () => {
      this.doorHovered = false;
    });
    hit.on('pointerdown', () => {
      this.pointerConsumed = true;
      sound.unlock();
      if (this.decorOpen || this.photoModeActive) return;
      this.exitToGarden();
    });

    // Crisp recessed EXIT pill nested on the bottom doorway sill (y=257)
    const lang = store.state.settings.lang;
    this.doorPillContainer = this.add.container(DOOR_X, 257).setDepth(420);
    this.doorPillBg = this.add.graphics();
    this.doorPillTxt = makePixelText(
      this,
      0,
      -1,
      lang === 'vi' ? 'RA VƯỜN ▶' : 'EXIT ▶',
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe8a3',
        originX: 0.5,
        originY: 0.5,
      },
    );
    this.doorPillContainer.add([this.doorPillBg, this.doorPillTxt]);
    this.redrawDoorPill(false);
  }

  private redrawDoorPill(bright: boolean): void {
    const w = 68;
    const h = 15;
    this.doorPillBg.clear();
    this.doorPillBg.fillStyle(0x160f1a, 1);
    this.doorPillBg.fillRect(-w / 2, -h / 2, w, h);
    this.doorPillBg.fillStyle(bright ? 0xf5c85c : 0x8c5b37, 1);
    this.doorPillBg.fillRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    this.doorPillBg.fillStyle(bright ? 0x8f5624 : 0x452a20, 1);
    this.doorPillBg.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
    this.doorPillTxt.setTint(bright ? 0xfff8dc : 0xf2d9a0);
  }

  private updateExitDoorHighlight(): void {
    if (!this.doorPillContainer?.active) return;
    const visible = !this.photoModeActive && !this.decorOpen;
    this.doorPillContainer.setVisible(visible);
    if (!visible) return;
    const hero = this.actors.find((a) => a.isHero);
    const near = hero ? Math.abs(hero.x - DOOR_X) < 38 && hero.y > 206 : false;
    this.redrawDoorPill(this.doorHovered || near);
    this.doorPillContainer.setScale(this.doorHovered ? 1.04 : 1);
  }

  private exitToGarden(): void {
    if (this.exiting) return;
    this.exiting = true;
    sound.doorChime();
    transitionToScene(this, 'GardenScene', { zone: 'cottage' }, 'iris');
  }

  // ---------------------------------------------------------------------------
  // Live Outdoor Bay Window (Bayer Sky + Weather + Season + Fluttering Curtains)
  // ---------------------------------------------------------------------------

  private ensureWindowBayerSky(mood: AtmosphereMood): string {
    const key = `cottage_win_sky_${mood}_${GLASS_W}x${GLASS_H}`;
    if (this.textures.exists(key)) return key;

    const tex = this.textures.createCanvas(key, GLASS_W, GLASS_H);
    if (!tex) return key;
    const ctx = tex.getContext();
    const img = ctx.createImageData(GLASS_W, GLASS_H);
    const data = img.data;
    const stops = WIN_SKY_STOPS[mood];
    const segCount = stops.length - 1;

    for (let y = 0; y < GLASS_H; y++) {
      const u = Math.min(0.9999, Math.max(0, y / Math.max(1, GLASS_H - 1)));
      const scaled = u * segCount;
      const idx = Math.floor(scaled);
      const frac = scaled - idx;
      const c0 = stops[idx];
      const c1 = stops[Math.min(segCount, idx + 1)];
      for (let x = 0; x < GLASS_W; x++) {
        const thresh = (BAYER_4X4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
        const pick = frac > thresh ? c1 : c0;
        const p = (y * GLASS_W + x) * 4;
        data[p] = pick[0];
        data[p + 1] = pick[1];
        data[p + 2] = pick[2];
        data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    tex.refresh();
    return key;
  }

  private syncWindowSkyTexture(): void {
    const mood = this.getEffectiveMood();
    if (this.windowSkyMood === mood && this.windowSkyImg?.active) return;
    this.windowSkyMood = mood;
    const key = this.ensureWindowBayerSky(mood);
    if (!this.windowSkyImg || !this.windowSkyImg.active) {
      this.windowSkyImg = this.add
        .image(GLASS_X, GLASS_Y, key)
        .setOrigin(0, 0)
        .setDepth(11);
    } else {
      this.windowSkyImg.setTexture(key);
    }
  }

  private stepWindowParticles(dt: number): void {
    const weather = this.getWeather();
    const season = this.getSeason();
    const isRain = weather === 'drizzle';
    const isSnow = season === 'winter' && !isRain;

    for (const p of this.winParticles) {
      if (isRain) {
        p.x -= 28 * dt;
        p.y += 96 * dt;
      } else if (isSnow) {
        p.x += (Math.sin(this.elapsedSec * 1.6 + p.phase) * 8 - 4) * dt;
        p.y += 16 * dt;
      } else {
        p.x += (p.vx + Math.sin(this.elapsedSec * 2 + p.phase) * 5) * dt;
        p.y += p.vy * 0.72 * dt;
      }
      if (p.y >= GLASS_Y + GLASS_H - 2) {
        p.y = GLASS_Y + (p.y - (GLASS_Y + GLASS_H - 2)) % 6;
        p.x = GLASS_X + ((p.x - GLASS_X + 37 + GLASS_W) % GLASS_W);
      }
      if (p.x < GLASS_X) p.x += GLASS_W;
      if (p.x >= GLASS_X + GLASS_W) p.x -= GLASS_W;
    }
  }

  private drawAnimatedWindow(tSec: number): void {
    const g = this.windowOutdoorGfx;
    g.clear();
    const mood = this.getEffectiveMood();
    const weather = this.getWeather();
    const season = this.getSeason();

    // Celestial body (sun / crescent moon + twinkling stars)
    if (mood === 'night') {
      // Twinkling stars
      for (let i = 0; i < 16; i++) {
        const sx = GLASS_X + 4 + ((i * 23 + 9) % (GLASS_W - 8));
        const sy = GLASS_Y + 3 + ((i * 11 + 2) % 24);
        const tw = Math.sin(tSec * 2.6 + i * 1.4);
        if (tw > -0.2) {
          g.fillStyle(i % 3 === 0 ? 0xffe89e : 0xfff8e6, tw > 0.55 ? 0.95 : 0.45);
          g.fillRect(sx, sy, 1, 1);
        }
      }
      // Crisp crescent moon with gentle concentric halo
      const mx = GLASS_X + 68;
      const my = GLASS_Y + 13;
      g.fillStyle(0xc8dcff, 0.12);
      g.fillCircle(mx, my, 10);
      g.fillStyle(0xfff4c7, 0.95);
      g.fillCircle(mx, my, 5);
      g.fillStyle(0x1e2549, 1);
      g.fillCircle(mx + 2, my - 1, 4);
    } else if (mood === 'sunset') {
      // Low glowing warm amber sunset sun
      const sx = GLASS_X + 58;
      const sy = GLASS_Y + 26;
      g.fillStyle(0xffe9a6, 0.18);
      g.fillCircle(sx, sy, 13);
      g.fillStyle(0xfff0b8, 0.34);
      g.fillCircle(sx, sy, 9);
      g.fillStyle(0xfff9d8, 0.96);
      g.fillCircle(sx, sy, 6);
      // Warm drifting cirrus streaks clamped to pane
      g.fillStyle(0xffe3b0, 0.42);
      for (const [baseX, cy, cw, spd] of [
        [8, 10, 26, 1.4],
        [54, 15, 22, 1.0],
        [24, 21, 18, 1.8],
      ]) {
        const rawX = (baseX + tSec * spd) % (GLASS_W + cw) - cw;
        const x0 = Math.max(GLASS_X, Math.round(GLASS_X + rawX));
        const x1 = Math.min(GLASS_X + GLASS_W, Math.round(GLASS_X + rawX + cw));
        if (x1 > x0) g.fillRect(x0, GLASS_Y + cy, x1 - x0, 2);
      }
    } else {
      // Bright daytime sun + drifting puffy pixel clouds
      const sx = GLASS_X + 74;
      const sy = GLASS_Y + 12;
      g.fillStyle(0xfff8d6, 0.2);
      g.fillCircle(sx, sy, 11);
      g.fillStyle(0xfffbe0, 0.42);
      g.fillCircle(sx, sy, 7);
      g.fillStyle(0xffffff, 0.96);
      g.fillCircle(sx, sy, 4);
      for (const [baseX, cy, cw, spd] of [
        [6, 12, 20, 2.2],
        [44, 18, 16, 1.5],
        [72, 9, 14, 1.9],
      ]) {
        const rawX = (baseX + tSec * spd) % (GLASS_W + cw + 4) - cw;
        const drawSeg = (ox: number, oy: number, sw: number, sh: number, col: number) => {
          const x0 = Math.max(GLASS_X, Math.round(GLASS_X + rawX + ox));
          const x1 = Math.min(GLASS_X + GLASS_W, Math.round(GLASS_X + rawX + ox + sw));
          if (x1 > x0) {
            g.fillStyle(col, 0.92);
            g.fillRect(x0, GLASS_Y + cy + oy, x1 - x0, sh);
          }
        };
        drawSeg(3, -2, cw - 6, 3, 0xffffff);
        drawSeg(0, 1, cw, 3, 0xf2f7fa);
      }
    }

    // Distant woodland hill & swaying tree canopy silhouettes along bottom of glass
    const canopyFar =
      mood === 'night'
        ? 0x1b243b
        : season === 'autumn'
          ? 0x9c4a2d
          : season === 'winter'
            ? 0x6a809c
            : season === 'spring'
              ? 0xb56d8c
              : season === 'tet'
                ? 0x9c4452
                : mood === 'sunset'
                  ? 0x5c3c52
                  : 0x58825a;
    const canopyNear =
      mood === 'night'
        ? 0x13192c
        : season === 'autumn'
          ? 0xbf632c
          : season === 'winter'
            ? 0x384d63
            : season === 'spring'
              ? 0x456b47
              : season === 'tet'
                ? 0x405e3f
                : mood === 'sunset'
                  ? 0x3b2c3b
                  : 0x3c613e;

    // Far gentle hill
    const baseBottom = GLASS_Y + GLASS_H;
    g.fillStyle(canopyFar, 1);
    for (let dx = 0; dx < GLASS_W; dx += 4) {
      const h = 11 + Math.round(Math.sin(dx * 0.08 + 0.6) * 3);
      g.fillRect(GLASS_X + dx, baseBottom - h, 4, h);
    }

    // Swaying pixel woodland puffs (strictly clipped horizontally to GLASS)
    const trees: readonly [number, number, number][] = [
      [8, 12, 9],
      [22, 9, 7],
      [38, 13, 8],
      [56, 8, 6],
      [74, 14, 9],
      [89, 10, 7],
    ];
    for (let i = 0; i < trees.length; i++) {
      const [tx, th, tr] = trees[i];
      const sway = Math.round(Math.sin(tSec * 1.4 + i * 1.1) * 1);
      const cx = GLASS_X + tx + sway;
      const topY = baseBottom - th;
      const x0 = Math.max(GLASS_X, cx - tr);
      const x1 = Math.min(GLASS_X + GLASS_W, cx + tr);
      if (x1 > x0) {
        g.fillStyle(canopyNear, 1);
        g.fillRect(x0, topY, x1 - x0, th);
        const ix0 = Math.max(GLASS_X, cx - tr + 2);
        const ix1 = Math.min(GLASS_X + GLASS_W, cx + tr - 2);
        if (ix1 > ix0) {
          g.fillRect(ix0, topY - 2, ix1 - ix0, 3);
          // Seasonal foliage highlight cap!
          if (season === 'winter') {
            g.fillStyle(0xe8f4ff, mood === 'night' ? 0.55 : 0.92);
            g.fillRect(ix0, topY - 2, ix1 - ix0, 2);
          } else if (season === 'autumn') {
            g.fillStyle(i % 2 === 0 ? 0xf09c3c : 0xd94e38, mood === 'night' ? 0.45 : 0.85);
            g.fillRect(ix0, topY - 1, ix1 - ix0, 2);
          } else if (season === 'spring') {
            g.fillStyle(0xffbdd6, mood === 'night' ? 0.45 : 0.85);
            g.fillRect(ix0, topY - 1, ix1 - ix0, 2);
          } else if (season === 'tet') {
            g.fillStyle(i % 2 === 0 ? 0xffb3cc : 0xffe04a, 0.88);
            g.fillRect(ix0, topY - 1, ix1 - ix0, 2);
          }
        }
      }
    }

    // Glowing crimson-gold Tết lantern hanging outside right pane during Tet season!
    if (season === 'tet') {
      const sway = Math.round(Math.sin(tSec * 2.1) * 1.3);
      const lx = GLASS_X + GLASS_W - 16 + sway;
      const ly = GLASS_Y + 12;
      g.fillStyle(0xffcc55, 0.16);
      g.fillCircle(lx, ly + 4, 11);
      g.fillStyle(0xffaa3b, 0.22);
      g.fillCircle(lx, ly + 4, 7);
      g.fillStyle(0x1c1420, 1);
      g.fillRect(lx, GLASS_Y, 1, 8);
      g.fillRect(lx - 4, ly - 1, 9, 10);
      g.fillStyle(0xd92f2f, 1);
      g.fillRect(lx - 3, ly, 7, 8);
      g.fillStyle(0xff6b42, 1);
      g.fillRect(lx - 2, ly + 1, 5, 6);
      g.fillStyle(0xffe066, 1);
      g.fillRect(lx - 2, ly - 1, 5, 1);
      g.fillRect(lx - 2, ly + 8, 5, 1);
      g.fillRect(lx, ly + 2, 1, 4);
      // Hanging tassel
      g.fillStyle(0xffcf40, 1);
      g.fillRect(lx, ly + 9, 1, 4);
    }

    // Live outdoor weather & seasonal falling particles clipped strictly to glass pane
    const isRain = weather === 'drizzle';
    const isPetals = weather === 'petals' || season === 'spring';
    const isSnow = season === 'winter';
    const isAutumn = season === 'autumn';
    const isTet = season === 'tet';

    if (isRain) {
      for (const p of this.winParticles) {
        const px = Math.round(p.x);
        const py = Math.round(p.y);
        if (px >= GLASS_X + 1 && px < GLASS_X + GLASS_W - 1 && py >= GLASS_Y && py < GLASS_Y + GLASS_H - 4) {
          g.fillStyle(mood === 'night' ? 0x9bc4e8 : 0xd8f0ff, 0.65);
          g.fillRect(px, py, 1, 2);
          g.fillRect(px - 1, py + 2, 1, 2);
        }
      }
    } else if (isSnow) {
      for (let i = 0; i < 18; i++) {
        const p = this.winParticles[i];
        const px = Math.round(p.x);
        const py = Math.round(p.y);
        if (px >= GLASS_X && px < GLASS_X + GLASS_W - 1 && py >= GLASS_Y && py < GLASS_Y + GLASS_H - 1) {
          g.fillStyle(0xffffff, 0.88);
          g.fillRect(px, py, p.size, p.size);
        }
      }
    } else if (isPetals || isAutumn || isTet) {
      const palette = isTet
        ? [0xff9ec2, 0xffe04a, 0xff5e5e]
        : isAutumn
          ? [0xe88a38, 0xd94b38, 0xf2bf49]
          : [0xffb7d1, 0xffd6e6, 0xfff5f8];
      for (let i = 0; i < 12; i++) {
        const p = this.winParticles[i];
        const px = Math.round(p.x);
        const py = Math.round(p.y);
        if (px >= GLASS_X && px < GLASS_X + GLASS_W - 2 && py >= GLASS_Y && py < GLASS_Y + GLASS_H - 1) {
          g.fillStyle(palette[p.colorIdx % palette.length], 0.9);
          g.fillRect(px, py, 2, 1);
        }
      }
    }

    // Subtle crisp diagonal glass reflection glint across panes
    g.fillStyle(0xffffff, mood === 'night' ? 0.08 : 0.14);
    for (let k = 0; k < 14; k++) {
      g.fillRect(GLASS_X + 10 + k, GLASS_Y + 18 - k, 1, 1);
      g.fillRect(GLASS_X + 44 + k, GLASS_Y + 20 - k, 1, 1);
    }
  }

  private redrawWindowFrame(): void {
    const g = this.windowFrameGfx;
    g.clear();

    // Soft cast shadow behind window casing
    g.fillStyle(0x160f1a, 0.25);
    g.fillRect(WIN_X + 2, WIN_Y + 2, WIN_W, WIN_H + 5);

    // Outer walnut casing border (top, left, right)
    g.fillStyle(0x1c1420, 1);
    g.fillRect(WIN_X - 2, WIN_Y - 2, WIN_W + 4, 6);
    g.fillRect(WIN_X - 2, WIN_Y, 6, WIN_H);
    g.fillRect(WIN_X + WIN_W - 4, WIN_Y, 6, WIN_H);
    g.fillRect(WIN_X - 2, WIN_Y + WIN_H - 4, WIN_W + 4, 5);

    g.fillStyle(0x6e452b, 1);
    g.fillRect(WIN_X - 1, WIN_Y - 1, WIN_W + 2, 4);
    g.fillRect(WIN_X - 1, WIN_Y + 1, 4, WIN_H - 2);
    g.fillRect(WIN_X + WIN_W - 3, WIN_Y + 1, 4, WIN_H - 2);

    g.fillStyle(0x9e6a44, 1);
    g.fillRect(WIN_X - 1, WIN_Y - 1, WIN_W + 2, 1);

    // 3-pane vertical walnut mullions (at 1/3 and 2/3 of glass width) + upper transom bar
    const m1 = Math.round(GLASS_X + GLASS_W / 3);
    const m2 = Math.round(GLASS_X + (GLASS_W * 2) / 3);
    const transomY = GLASS_Y + 13;

    g.fillStyle(0x1c1420, 1);
    g.fillRect(GLASS_X, transomY - 1, GLASS_W, 3);
    g.fillStyle(0x7c4f32, 1);
    g.fillRect(GLASS_X, transomY, GLASS_W, 1);

    for (const mx of [m1, m2]) {
      g.fillStyle(0x1c1420, 1);
      g.fillRect(mx - 2, GLASS_Y, 4, GLASS_H);
      g.fillStyle(0x7c4f32, 1);
      g.fillRect(mx - 1, GLASS_Y, 2, GLASS_H);
      g.fillStyle(0xa87148, 1);
      g.fillRect(mx - 1, GLASS_Y, 1, GLASS_H);
    }

    // Thick projecting wooden bay window sill (y=96..103) + under-brackets
    const sillX = WIN_X - 8;
    const sillW = WIN_W + 16;
    const sillY = WIN_Y + WIN_H - 3;
    g.fillStyle(0x1c1420, 1);
    g.fillRect(sillX, sillY, sillW, 8);
    g.fillStyle(0x825335, 1);
    g.fillRect(sillX + 1, sillY + 1, sillW - 2, 6);
    g.fillStyle(0xba8255, 1);
    g.fillRect(sillX + 1, sillY + 1, sillW - 2, 2);
    g.fillStyle(0x4d2e1e, 1);
    g.fillRect(sillX + 1, sillY + 6, sillW - 2, 1);
    // Support corbel brackets under sill
    for (const bx of [WIN_X + 6, WIN_X + WIN_W - 12]) {
      g.fillStyle(0x1c1420, 1);
      g.fillRect(bx, sillY + 8, 6, 5);
      g.fillStyle(0x633d26, 1);
      g.fillRect(bx + 1, sillY + 8, 4, 3);
    }

    // Tiny terracotta potted herb sitting cozily on the center-left sill
    const hx = WIN_CX - 12;
    const hy = sillY + 1;
    g.fillStyle(0x1c1420, 1);
    g.fillRect(hx - 4, hy - 6, 9, 6);
    g.fillStyle(0xc46341, 1);
    g.fillRect(hx - 3, hy - 5, 7, 4);
    g.fillStyle(0xe0845c, 1);
    g.fillRect(hx - 4, hy - 6, 9, 2);
    // Crisp green herb sprouts
    g.fillStyle(0x1c1420, 1);
    g.fillRect(hx - 4, hy - 11, 9, 5);
    g.fillStyle(0x528f48, 1);
    g.fillRect(hx - 3, hy - 10, 7, 4);
    g.fillStyle(0x86c762, 1);
    g.fillRect(hx - 2, hy - 11, 2, 3);
    g.fillRect(hx + 1, hy - 10, 2, 2);
    g.fillRect(hx - 1, hy - 12, 2, 2);

    // Tiny ceramic tea mug on right sill
    const tx = WIN_CX + 18;
    g.fillStyle(0x1c1420, 1);
    g.fillRect(tx - 2, hy - 5, 6, 5);
    g.fillStyle(0xf5ead2, 1);
    g.fillRect(tx - 1, hy - 4, 4, 3);
    g.fillStyle(0x70a868, 1);
    g.fillRect(tx - 1, hy - 4, 4, 1);

    // Brass curtain rod mounted cleanly above window
    const rodX = WIN_X - 16;
    const rodW = WIN_W + 32;
    const rodY = WIN_Y - 5;
    g.fillStyle(0x1c1420, 1);
    g.fillRect(rodX, rodY, rodW, 4);
    g.fillStyle(0xd9a84a, 1);
    g.fillRect(rodX + 1, rodY + 1, rodW - 2, 2);
    g.fillStyle(0xffe694, 1);
    g.fillRect(rodX + 1, rodY + 1, rodW - 2, 1);
    // Rounded brass finials
    g.fillStyle(0x1c1420, 1);
    g.fillRect(rodX - 3, rodY - 1, 4, 6);
    g.fillRect(rodX + rodW - 1, rodY - 1, 4, 6);
    g.fillStyle(0xf2c85b, 1);
    g.fillRect(rodX - 2, rodY, 2, 4);
    g.fillRect(rodX + rodW, rodY, 2, 4);
  }

  private drawCurtains(tSec: number): void {
    const g = this.curtainGfx;
    g.clear();
    const breeze = this.getWeather() === 'breeze' ? 1.7 : 1.0;
    const topY = WIN_Y - 2;
    const h = WIN_H + 3;

    const drawSide = (anchorX: number, dir: 1 | -1, phaseOffset: number) => {
      // Drawn in horizontal pixel strips for crisp organic fluttering lace motion!
      for (let sy = 0; sy < h; sy += 3) {
        const u = sy / h;
        // Cinched gracefully near mid-height by a warm gold ribbon tie-back
        const cinch = Math.exp(-(((u - 0.56) * 4.4) ** 2)) * 5;
        const baseW = Math.round(16 - u * 2 - cinch + (u > 0.68 ? (u - 0.68) * 10 : 0));
        const flutter = Math.round(Math.sin(tSec * 2.1 * breeze + u * 3.2 + phaseOffset) * u * 1.8 * breeze);
        const y = topY + sy;
        const sh = Math.min(3, h - sy);
        const w = Math.max(6, baseW + (dir > 0 ? flutter : -flutter));
        const xLeft = dir > 0 ? anchorX : anchorX - w;

        // Subtle dark outline edge
        g.fillStyle(0x2d2229, 0.72);
        g.fillRect(xLeft - 1, y, w + 2, sh);
        // Warm cream linen body
        g.fillStyle(0xf5e8d0, 0.94);
        g.fillRect(xLeft, y, w, sh);
        // Vertical pleat shading
        g.fillStyle(0xdcc8a6, 0.85);
        if (w > 5) g.fillRect(xLeft + 2, y, 2, sh);
        if (w > 10) g.fillRect(xLeft + 7, y, 2, sh);
        // Inner delicate lace trim edge
        g.fillStyle(0xfff9eb, 0.96);
        g.fillRect(dir > 0 ? xLeft + w - 2 : xLeft, y, 2, sh);
      }

      // Scalloped pixel lace hem notches at bottom
      const hemY = topY + h;
      const hemFlutter = Math.round(Math.sin(tSec * 2.1 * breeze + 3.2 + phaseOffset) * 1.8 * breeze);
      const hemW = 14;
      const hx0 = dir > 0 ? anchorX + Math.max(0, hemFlutter) : anchorX - hemW + Math.min(0, hemFlutter);
      g.fillStyle(0xfff9eb, 0.9);
      for (let k = 0; k < hemW; k += 3) {
        g.fillRect(hx0 + k, hemY, 2, 2);
      }

      // Warm terracotta-gold tie-back ribbon at 56% height
      const tieY = topY + Math.round(h * 0.56);
      const tieX = dir > 0 ? anchorX - 1 : anchorX - 11;
      g.fillStyle(0x1c1420, 1);
      g.fillRect(tieX, tieY - 1, 12, 4);
      g.fillStyle(0xd9963b, 1);
      g.fillRect(tieX + 1, tieY, 10, 2);
    };

    drawSide(WIN_X - 11, 1, 0);
    drawSide(WIN_X + WIN_W + 11, -1, 1.3);

    // Subtle brass curtain rings along top rod
    g.fillStyle(0xe8bc54, 1);
    for (let i = 0; i < 4; i++) {
      g.fillRect(WIN_X - 10 + i * 4, WIN_Y - 4, 2, 2);
      g.fillRect(WIN_X + WIN_W + 9 - i * 4, WIN_Y - 4, 2, 2);
    }
  }

  private drawFairyLights(tSec: number): void {
    const g = this.fairyLightsGfx;
    g.clear();

    // Subtle dark catenary wire along hooks
    const spans: readonly [number, number][] = [
      [44, 118],
      [118, 188],
      [188, 292],
      [292, 362],
      [362, 436],
    ];
    g.fillStyle(0x211722, 0.85);
    for (const [x0, x1] of spans) {
      for (let x = x0; x <= x1; x += 2) {
        const u = (x - x0) / (x1 - x0);
        const y = Math.round(30 + Math.sin(u * Math.PI) * 6);
        g.fillRect(x, y, 2, 1);
      }
    }

    const nightBoost = this.getEffectiveMood() === 'night' ? 1.35 : 1.0;
    for (const b of this.fairyBulbs) {
      const pulse = 0.65 + 0.35 * Math.sin(tSec * 2.4 + b.phase);
      // Concentric fillCircle glows — never flat rect halos!
      g.fillStyle(b.tint, 0.08 * pulse * nightBoost);
      g.fillCircle(b.x, b.y + 1, 5);
      g.fillStyle(b.tint, 0.18 * pulse * nightBoost);
      g.fillCircle(b.x, b.y + 1, 3);
      g.fillStyle(0xfffbe0, 0.85 + 0.15 * pulse);
      g.fillCircle(b.x, b.y + 1, 1);
    }
  }

  private drawLightShaft(tSec: number): void {
    const g = this.lightShaftGfx;
    g.clear();
    const mood = this.getEffectiveMood();
    const pulse = 0.92 + 0.08 * Math.sin(tSec * 0.7);
    const col = mood === 'night' ? 0xa8c8ff : mood === 'day' ? 0xfff8d6 : 0xffd28c;
    const baseA = (mood === 'night' ? 0.065 : mood === 'day' ? 0.085 : 0.105) * pulse;

    // Main diagonal angled light beam pouring from bay window onto the floor
    g.fillStyle(col, baseA * 0.65);
    g.fillPoints(
      [
        new Phaser.Geom.Point(GLASS_X + 6, GLASS_Y + GLASS_H),
        new Phaser.Geom.Point(GLASS_X + GLASS_W - 6, GLASS_Y + GLASS_H),
        new Phaser.Geom.Point(GLASS_X + GLASS_W + 42, 214),
        new Phaser.Geom.Point(GLASS_X - 18, 214),
      ],
      true,
    );

    // Three crisp softer pane bands inside the shaft
    for (let i = 0; i < 3; i++) {
      const lx = GLASS_X + 8 + i * 30;
      const rx = lx + 20;
      g.fillStyle(col, baseA * 0.45);
      g.fillPoints(
        [
          new Phaser.Geom.Point(lx, FLOOR_TOP),
          new Phaser.Geom.Point(rx, FLOOR_TOP),
          new Phaser.Geom.Point(rx + 20, 194),
          new Phaser.Geom.Point(lx + 10, 194),
        ],
        true,
      );
    }
  }

  private stepDustMotes(dt: number): void {
    for (const m of this.dustMotes) {
      m.x += (m.vx + Math.sin(this.elapsedSec * 0.9 + m.phase) * 2.4) * dt;
      m.y += m.vy * dt;
      if (m.y < WALL_TOP + 12) {
        m.y = FLOOR_BOTTOM - 16;
        m.x = ROOM_LEFT + 18 + Math.random() * (ROOM_W - 36);
      }
      if (m.x < ROOM_LEFT + 10) m.x = ROOM_RIGHT - 12;
      if (m.x > ROOM_RIGHT - 10) m.x = ROOM_LEFT + 12;
    }
  }

  private drawDustMotes(tSec: number): void {
    const g = this.dustGfx;
    g.clear();
    const mood = this.getEffectiveMood();
    const col = mood === 'night' ? 0xd9e8ff : 0xfff0b3;
    const moodMul = mood === 'night' ? 0.55 : 0.95;

    for (const m of this.dustMotes) {
      const shimmer = 0.5 + 0.5 * Math.sin(tSec * 2.2 + m.phase);
      const a = m.alpha * shimmer * moodMul;
      if (a <= 0.04) continue;
      const mx = Math.round(m.x);
      const my = Math.round(m.y);
      g.fillStyle(col, a * 0.35);
      g.fillCircle(mx, my, m.size + 1);
      g.fillStyle(0xfffbe6, a);
      g.fillRect(mx, my, m.size, m.size);
    }
  }

  // ---------------------------------------------------------------------------
  // Interactive 12 Furniture Props (Drag, Clamp, Flip, Live Procedural FX)
  // ---------------------------------------------------------------------------

  private hasFurnitureFrame(frame: number): boolean {
    if (!this.textures.exists('cottage_furniture')) return false;
    const tex = this.textures.get('cottage_furniture');
    return tex.has(String(frame)) || tex.frameTotal > frame + 1;
  }

  private rebuildFurnitureNodes(): void {
    for (const node of this.propNodes.values()) {
      node.container.destroy(true);
    }
    this.propNodes.clear();
    this.draggingNode = null;

    const placed = store.state.cottage.placedFurniture;
    for (let i = 0; i < placed.length; i++) {
      this.createFurnitureNode(placed[i], i);
    }

    if (this.selectedFurnId && !this.propNodes.has(this.selectedFurnId)) {
      this.selectedFurnId = null;
    }
    this.refreshSelectionHighlights();
  }

  private createFurnitureNode(entry: PlacedFurniture, seedIdx: number): void {
    const def = FURNITURE_MAP[entry.id];
    if (!def) return;
    const isWall = def.placement === 'wall';
    const x = Math.round(entry.x);
    const y = Math.round(entry.y);
    const flipX = Boolean(entry.flipX);
    const depth = isWall ? 32 : Math.round(y);

    const container = this.add.container(x, y).setDepth(depth);

    // Selection highlight graphics (drawn cleanly beneath sprite!)
    const selGfx = this.add.graphics();
    container.add(selGfx);

    // Soft dark grounded contact ellipse under floor items (or wall drop shadow)
    let shadow: Phaser.GameObjects.Ellipse | null = null;
    if (!isWall) {
      const sw = def.id === 'kotatsu' ? 40 : def.id === 'fireplace' || def.id === 'aquarium' ? 36 : def.id === 'floor_lamp' ? 18 : 30;
      const sh = def.id === 'kotatsu' ? 12 : 9;
      shadow = this.add.ellipse(0, 1, sw, sh, 0x160f1c, 0.36);
      container.add(shadow);
    } else {
      const wallSh = this.add.graphics();
      wallSh.fillStyle(0x160f1c, 0.28);
      wallSh.fillRect(-17, -11, 36, 26);
      container.add(wallSh);
    }

    // Crisp 48x48 sprite from cottage_furniture.png (with procedural pixel fallback if absent)
    let sprite: Phaser.GameObjects.Image | null = null;
    let fallbackGfx: Phaser.GameObjects.Graphics | null = null;
    if (this.hasFurnitureFrame(def.frame)) {
      sprite = this.add
        .image(0, 0, 'cottage_furniture', def.frame)
        .setOrigin(0.5, isWall ? 0.5 : 44 / 48)
        .setFlipX(flipX);
      container.add(sprite);
    } else {
      fallbackGfx = this.add.graphics();
      this.drawFallbackFurniture(fallbackGfx, def.id, isWall);
      fallbackGfx.setScale(flipX ? -1 : 1, 1);
      container.add(fallbackGfx);
    }

    // Dedicated per-node procedural animation layer for hearth, aquarium, tea kettle, floor lamp
    const needsFx =
      def.id === 'fireplace' ||
      def.id === 'aquarium' ||
      def.id === 'tea_stove' ||
      def.id === 'floor_lamp';
    const fxGfx = needsFx ? this.add.graphics() : null;
    if (fxGfx) container.add(fxGfx);

    // Interactive drag & right-click flip hit zone
    const hitW = isWall ? 40 : def.id === 'floor_lamp' ? 24 : 40;
    const hitH = isWall ? 32 : 38;
    const hitY = isWall ? 0 : -19;
    const hit = this.add
      .rectangle(0, hitY, hitW, hitH, 0x000000, 0)
      .setInteractive({ useHandCursor: true });
    container.add(hit);

    const node: PlacedPropNode = {
      id: def.id,
      def,
      container,
      shadow,
      sprite,
      fallbackGfx,
      fxGfx,
      selGfx,
      hit,
      x,
      y,
      flipX,
      seed: seedIdx * 1.37 + 0.5,
    };

    hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.decorOpen || this.photoModeActive || this.exiting) return;
      this.pointerConsumed = true;
      sound.unlock();
      this.selectedFurnId = node.id;
      this.dismissDragHint();

      if (pointer.rightButtonDown()) {
        this.flipFurnitureNode(node);
        return;
      }

      this.draggingNode = node;
      this.dragOffsetX = node.x - pointer.x;
      this.dragOffsetY = node.y - pointer.y;
      this.dragStartX = pointer.x;
      this.dragStartY = pointer.y;
      this.didDragMove = false;
      this.refreshSelectionHighlights();
    });

    this.propNodes.set(def.id, node);
  }

  private flipFurnitureNode(node: PlacedPropNode): void {
    const next = store.flipCottageFurniture(node.id);
    if (next === null) return;
    node.flipX = next;
    if (node.sprite) node.sprite.setFlipX(next);
    if (node.fallbackGfx) node.fallbackGfx.setScale(next ? -1 : 1, 1);
    sound.woodPlace();
    this.tweens.killTweensOf(node.container);
    node.container.setScale(1.08, 0.92);
    this.tweens.add({
      targets: node.container,
      scaleX: 1,
      scaleY: 1,
      duration: 180,
      ease: 'Back.Out',
    });
    spawnParticleBurst(this, node.x, node.y - (node.def.placement === 'wall' ? 0 : 14), 2, 3, 0xffe494, 14, 420);
    this.refreshSelectionHighlights();
    this.assignCatPerches(false);
  }

  private refreshSelectionHighlights(): void {
    for (const node of this.propNodes.values()) {
      const g = node.selGfx;
      g.clear();
      const isDragging = this.draggingNode?.id === node.id;
      const isSelected = this.selectedFurnId === node.id && !this.photoModeActive && !this.decorOpen;
      if (!isDragging && !isSelected) continue;

      const isWall = node.def.placement === 'wall';
      const w = isWall ? 38 : node.def.id === 'floor_lamp' ? 22 : 40;
      const h = isWall ? 28 : 14;
      const x0 = Math.round(-w / 2);
      const y0 = isWall ? Math.round(-h / 2) : -6;
      const alpha = isDragging ? 0.95 : 0.65;

      if (!isWall) {
        g.lineStyle(1, 0xffe066, alpha);
        g.strokeEllipse(0, 1, w + 4, h);
      }
      // Crisp golden corner brackets
      g.fillStyle(0xffe785, alpha);
      const bx0 = x0 - 2;
      const bx1 = x0 + w + 2;
      const by0 = isWall ? y0 - 2 : -40;
      const by1 = isWall ? y0 + h + 2 : 5;
      // Top-left
      g.fillRect(bx0, by0, 5, 1);
      g.fillRect(bx0, by0, 1, 5);
      // Top-right
      g.fillRect(bx1 - 5, by0, 5, 1);
      g.fillRect(bx1 - 1, by0, 1, 5);
      // Bottom-left
      g.fillRect(bx0, by1 - 1, 5, 1);
      g.fillRect(bx0, by1 - 5, 1, 5);
      // Bottom-right
      g.fillRect(bx1 - 5, by1 - 1, 5, 1);
      g.fillRect(bx1 - 1, by1 - 5, 1, 5);
    }
  }

  private drawAllPropFx(tSec: number): void {
    const floorG = this.floorGlowGfx;
    floorG.clear();
    const nightBoost = this.getEffectiveMood() === 'night' ? 1.45 : this.getEffectiveMood() === 'sunset' ? 1.15 : 0.85;

    for (const node of this.propNodes.values()) {
      if (!node.fxGfx) continue;
      const g = node.fxGfx;
      g.clear();
      const s = node.seed;
      const dir = node.flipX ? -1 : 1;

      if (node.id === 'fireplace') {
        const flick = 0.82 + 0.18 * Math.sin(tSec * 11.4 + s) * Math.cos(tSec * 7.1);
        const shift = Math.round(Math.sin(tSec * 9.2 + s) * 1);

        // Warm concentric floor light pool in front of hearth
        floorG.fillStyle(0xff9438, 0.065 * flick * nightBoost);
        floorG.fillCircle(node.x, node.y + 4, 42);
        floorG.fillStyle(0xffba5c, 0.085 * flick * nightBoost);
        floorG.fillCircle(node.x, node.y + 3, 26);

        // Soft concentric ambient glow around open firebox arch (dx=-8..+7, dy=-18..-10)
        g.fillStyle(0xff8e36, 0.075 * flick * nightBoost);
        g.fillCircle(0, -14, 22);
        g.fillStyle(0xffc966, 0.105 * flick * nightBoost);
        g.fillCircle(0, -14, 13);

        // Flickering layered pixel flames nestled above oak logs (dx=-8..+7, dy=-18..-10)
        const h1 = 6 + Math.round(Math.sin(tSec * 13 + s) * 1.4);
        const h2 = 4 + Math.round(Math.cos(tSec * 15.5 + s) * 1.2);
        const baseY = -10;
        g.fillStyle(0xe84f24, 0.94);
        g.fillRect(-6, baseY - h1 + 2, 12, Math.max(2, h1 - 1));
        g.fillRect(-4 + shift, Math.max(-18, baseY - h1), 8, 3);
        g.fillStyle(0xff9b32, 0.97);
        g.fillRect(-5, baseY - h2 + 1, 10, Math.max(2, h2));
        g.fillRect(-2 + shift, Math.max(-18, baseY - h2 - 1), 4, 2);
        g.fillStyle(0xffe670, 0.98);
        g.fillRect(-3, -14, 6, 4);
        g.fillStyle(0xfffbe0, 1);
        g.fillRect(-1 + (shift > 0 ? 1 : 0), -12, 2, 2);

        // Rising warm ember spark inside arch
        const ePhase = (tSec * 0.95 + s) % 1;
        if (ePhase < 0.72) {
          const ex = Math.round(Math.sin(ePhase * 9 + s) * 4);
          const ey = Math.round(-12 - ePhase * 7);
          g.fillStyle(ePhase < 0.35 ? 0xffe885 : 0xff7b36, (1 - ePhase / 0.72) * 0.95);
          g.fillRect(ex, ey, 1, 1);
        }

        // Tiny brass mantel candle flame & soft concentric glow at exact wick (dx=-12, dy=-35)
        const cx = -12 * dir;
        const cy = -35;
        const cPulse = 0.8 + 0.2 * Math.sin(tSec * 14.2 + s * 2.1);
        const cSway = Math.sin(tSec * 8.4 + s) > 0.45 ? 1 : 0;
        g.fillStyle(0xffc966, 0.09 * cPulse * nightBoost);
        g.fillCircle(cx, cy, 8);
        g.fillStyle(0xffe999, 0.16 * cPulse * nightBoost);
        g.fillCircle(cx, cy, 4);
        g.fillStyle(0xffa93b, 0.95);
        g.fillRect(cx - 1 + cSway, cy - 2, 2, 2);
        g.fillStyle(0xfffce0, 1);
        g.fillRect(cx, cy - 1, 1, 2);
      } else if (node.id === 'aquarium') {
        const pulse = 0.88 + 0.12 * Math.sin(tSec * 2.2 + s);
        // Subtle teal water reflection pool
        floorG.fillStyle(0x52dce6, 0.045 * pulse * nightBoost);
        floorG.fillCircle(node.x, node.y + 2, 28);
        g.fillStyle(0x66e3eb, 0.06 * pulse * nightBoost);
        g.fillCircle(0, -27, 22);
        g.fillStyle(0x9cf4fa, 0.08 * pulse * nightBoost);
        g.fillCircle(0, -27, 13);

        // Two tiny swimming koi strictly inside open teal water tank (dx=-10..+9, dy=-30..-23)
        const k1x = Math.round(-0.5 + Math.sin(tSec * 0.85 + s) * 7.2);
        const k1y = Math.round(-27.5 + Math.sin(tSec * 1.9 + s) * 1.4);
        const k1Dir = Math.cos(tSec * 0.85 + s) >= 0 ? 1 : -1;
        g.fillStyle(0xff7838, 0.98);
        g.fillRect(k1x - 1, k1y, 3, 2);
        g.fillStyle(0xfff3d9, 0.96);
        g.fillRect(k1x + k1Dir, k1y, 1, 1);
        g.fillStyle(0xff9c54, 0.92);
        g.fillRect(k1x - k1Dir * 2, k1y + (Math.sin(tSec * 12) > 0 ? 0 : 1), 1, 1);

        const k2x = Math.round(-0.5 + Math.sin(tSec * 0.62 + s + 2.4) * 6.8);
        const k2y = Math.round(-25.2 + Math.cos(tSec * 1.6 + s) * 1.1);
        const k2Dir = Math.cos(tSec * 0.62 + s + 2.4) >= 0 ? 1 : -1;
        g.fillStyle(0xfff8eb, 0.98);
        g.fillRect(k2x - 1, k2y, 3, 1);
        g.fillStyle(0xe85038, 0.96);
        g.fillRect(k2x, k2y, 1, 1);
        g.fillStyle(0xdff8ff, 0.88);
        g.fillRect(k2x - k2Dir * 2, k2y, 1, 1);

        // Gently rising cyan pixel bubbles clipped inside glass (dy=-23..-30)
        for (let b = 0; b < 3; b++) {
          const bp = (tSec * 0.52 + b * 0.33 + s) % 1;
          const bx = Math.round(-6 + b * 6 + Math.sin(bp * 8 + b) * 1.0);
          const by = Math.round(-23 - bp * 7);
          g.fillStyle(0xd8fbff, (1 - bp) * 0.88);
          g.fillRect(bx, by, 1, 1);
        }
      } else if (node.id === 'tea_stove') {
        // Warm burner ember glow right beneath the cast-iron kettle (dx=-9, dy=-25)
        const kx = -9 * dir;
        const warm = 0.84 + 0.16 * Math.sin(tSec * 4.4 + s);
        g.fillStyle(0xff993d, 0.08 * warm * nightBoost);
        g.fillCircle(kx, -25, 11);
        g.fillStyle(0xffcf6b, 0.11 * warm * nightBoost);
        g.fillCircle(kx, -25, 5);

        // Soft curling white/cream steam wisps rising from cast-iron kettle (dx=-9, dy=-33)
        for (let w = 0; w < 4; w++) {
          const wp = (tSec * 0.46 + w * 0.25 + s) % 1;
          const wx = Math.round(kx + Math.sin(wp * 5.2 + w * 1.7) * 2.8);
          const wy = Math.round(-33 - wp * 14);
          const alpha = Math.sin(wp * Math.PI) * 0.66;
          g.fillStyle(w % 2 === 0 ? 0xfffaf0 : 0xede6d8, alpha);
          g.fillRect(wx, wy, wp > 0.45 ? 2 : 1, wp > 0.65 ? 2 : 1);
        }
      } else if (node.id === 'floor_lamp') {
        const breath = 0.88 + 0.12 * Math.sin(tSec * 1.9 + s);
        // Warm butter-gold floor light pool
        floorG.fillStyle(0xffe082, 0.075 * breath * nightBoost);
        floorG.fillCircle(node.x, node.y - 2, 34);
        floorG.fillStyle(0xffeda6, 0.085 * breath * nightBoost);
        floorG.fillCircle(node.x, node.y - 2, 20);
        // Concentric breathing shoji lantern halo centered at exact (dx=0, dy=-28)
        g.fillStyle(0xffdb70, 0.065 * breath * nightBoost);
        g.fillCircle(0, -28, 30);
        g.fillStyle(0xffe894, 0.095 * breath * nightBoost);
        g.fillCircle(0, -28, 20);
        g.fillStyle(0xfff4bf, 0.135 * breath * nightBoost);
        g.fillCircle(0, -28, 11);
      }
    }
  }

  /**
   * Crisp dark-outlined pixel-art fallback if `cottage_furniture.png` hasn't loaded yet.
   */
  private drawFallbackFurniture(
    g: Phaser.GameObjects.Graphics,
    id: FurnitureId,
    isWall: boolean,
  ): void {
    g.clear();
    const ink = 0x1c1420;
    const box = (x: number, y: number, w: number, h: number, fill: number, hi?: number) => {
      g.fillStyle(ink, 1);
      g.fillRect(x, y, w, h);
      g.fillStyle(fill, 1);
      g.fillRect(x + 1, y + 1, w - 2, h - 2);
      if (hi !== undefined && h > 3) {
        g.fillStyle(hi, 1);
        g.fillRect(x + 1, y + 1, w - 2, 1);
      }
    };
    if (isWall) {
      if (id === 'polaroid_wall') {
        box(-18, -12, 36, 24, 0x9e6c45, 0xc28d61);
        box(-14, -9, 10, 10, 0xf7eedb);
        g.fillStyle(0x6fa882, 1);
        g.fillRect(-12, -7, 6, 5);
        box(-1, -8, 10, 10, 0xf7eedb);
        g.fillStyle(0xf09b59, 1);
        g.fillRect(1, -6, 6, 5);
        box(-8, 1, 11, 9, 0xf7eedb);
        g.fillStyle(0x5299b0, 1);
        g.fillRect(-6, 3, 7, 4);
      } else {
        // fish_plaque
        box(-17, -10, 34, 20, 0x6b4128, 0x96613e);
        g.fillStyle(0xf5c84c, 1);
        g.fillEllipse(0, 0, 20, 8);
        g.fillTriangle(-9, 0, -14, -4, -14, 4);
        g.fillStyle(0x1c1420, 1);
        g.fillRect(6, -1, 1, 1);
      }
      return;
    }
    switch (id) {
      case 'kotatsu':
        box(-19, -15, 38, 15, 0xc45645, 0xe07b63);
        box(-16, -21, 32, 9, 0x8f5b37, 0xbf8456);
        box(-5, -24, 6, 4, 0x5c8f5e);
        box(4, -23, 5, 3, 0xffa63b);
        break;
      case 'fireplace':
        box(-17, -36, 34, 36, 0x8f4539, 0xb56151);
        box(-20, -39, 40, 6, 0x6b422a, 0x9c6744);
        box(-10, -18, 20, 18, 0x26181e);
        break;
      case 'cat_tree':
        box(-14, -6, 28, 6, 0xc7a780, 0xe3c7a1);
        box(-2, -34, 5, 29, 0xa68356);
        box(-15, -21, 14, 5, 0xd4b68c, 0xebd2ad);
        box(-11, -37, 22, 6, 0xd4b68c, 0xebd2ad);
        break;
      case 'aquarium':
        box(-17, -18, 34, 18, 0x6b432b, 0x966341);
        box(-16, -34, 32, 17, 0x2b7e8f, 0x7be0eb);
        break;
      case 'bookshelf':
        box(-16, -38, 32, 38, 0x73482d, 0x9e6a44);
        for (const sy of [-32, -21, -10]) {
          g.fillStyle(0x3a2219, 1);
          g.fillRect(-13, sy, 26, 8);
          const cols = [0xc95248, 0x568c5e, 0xe3b24b, 0x567aa6, 0xb86d8a];
          for (let i = 0; i < 5; i++) {
            g.fillStyle(cols[i], 1);
            g.fillRect(-12 + i * 5, sy + 1, 4, 7);
          }
        }
        break;
      case 'tea_stove':
        box(-17, -23, 34, 23, 0x805134, 0xad744c);
        box(-19, -26, 38, 4, 0xdfd3be, 0xfff5e3);
        box(-3, -32, 9, 7, 0x4e7a5a, 0x7bb084);
        break;
      case 'monstera':
        box(-9, -13, 18, 13, 0xc26342, 0xe0855f);
        g.fillStyle(0x1c1420, 1);
        g.fillCircle(0, -24, 12);
        g.fillStyle(0x467d47, 1);
        g.fillCircle(-4, -22, 7);
        g.fillCircle(5, -23, 7);
        g.fillStyle(0x6fa85e, 1);
        g.fillCircle(0, -28, 7);
        break;
      case 'floor_lamp':
        box(-7, -4, 14, 4, 0x5c3824);
        box(-2, -25, 4, 22, 0x7a4e32);
        box(-8, -38, 16, 15, 0xffeeb8, 0xfffce6);
        break;
      case 'yarn_chest':
        box(-15, -18, 30, 18, 0x875434, 0xb87e52);
        g.fillStyle(0xe86e8a, 1);
        g.fillCircle(-5, -19, 4);
        g.fillStyle(0x6bbbe0, 1);
        g.fillCircle(4, -19, 4);
        break;
      default:
        // nap_basket
        box(-14, -12, 28, 12, 0xb8844c, 0xdba669);
        g.fillStyle(0xf2a7be, 1);
        g.fillEllipse(0, -10, 22, 8);
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Walkable Hero Mochi + Autonomous Indoor Squad Cats
  // ---------------------------------------------------------------------------

  private rebuildCats(): void {
    for (const a of this.actors) {
      a.rig.container.destroy(true);
      a.emoteImg?.destroy();
      a.zzzTxt.destroy();
      a.hit.destroy();
    }
    this.actors = [];

    const heroId: CatBreedId = store.state.cats[store.state.selectedCatId]
      ? store.state.selectedCatId
      : 'mochi';
    const heroState: CatInstanceState = store.state.cats[heroId] ?? {
      breedId: 'mochi',
      level: 1,
      xp: 0,
      bond: 0,
      mood: 80,
      hatId: 'knight_helm',
      weaponId: 'knight_sword',
      trailId: 'none',
    };

    // Spawn Hero Mochi in open cozy floor left of the kotatsu facing right
    this.spawnCatActor(heroState, true, 184, 198, true, 0);

    // Spawn up to 4 additional owned squad cats
    const extras = store.state.ownedCats
      .filter((id) => id !== heroId && Boolean(store.state.cats[id]))
      .slice(0, MAX_EXTRA_CATS);

    const wanderSpawns: readonly [number, number][] = [
      [302, 194],
      [138, 174],
      [350, 176],
      [226, 214],
    ];
    for (let i = 0; i < extras.length; i++) {
      const catState = store.state.cats[extras[i]];
      if (!catState) continue;
      const [sx, sy] = wanderSpawns[i % wanderSpawns.length];
      this.spawnCatActor(catState, false, sx, sy, i % 2 === 0, i + 1);
    }

    this.assignCatPerches(true);
  }

  private spawnCatActor(
    catState: CatInstanceState,
    isHero: boolean,
    x: number,
    y: number,
    facingRight: boolean,
    idx: number,
  ): IndoorCatActor {
    const rig = createCatRig(this, x, y, catState, 1);
    rig.setFacing(facingRight);
    rig.container.setDepth(Math.round(y));

    const emoteImg = this.textures.exists('emotes_sheet')
      ? this.add.image(x, y - 34, 'emotes_sheet', 0).setDepth(320).setVisible(false)
      : null;

    const zzzTxt = makePixelText(this, x + 8, y - 24, 'zZ', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#dcebff',
      originX: 0.5,
      originY: 0.5,
      depth: 315,
    }).setVisible(false);

    const hit = this.add
      .rectangle(x, y - 14, 26, 28, 0x000000, 0)
      .setDepth(Math.round(y) + 2)
      .setInteractive({ useHandCursor: true });

    const actor: IndoorCatActor = {
      breedId: catState.breedId,
      rig,
      isHero,
      x,
      y,
      targetX: null,
      targetY: null,
      facingRight,
      perchedOn: null,
      sleeping: false,
      wakeTimer: 0,
      aiTimer: 2.2 + idx * 1.1,
      animTimer: idx * 0.4,
      dustTimer: 0,
      bubbleTimer: 2.8 + idx * 1.9,
      seed: idx * 2.13 + 0.7,
      hopY: 0,
      emoteImg,
      emoteTimer: 0,
      zzzTxt,
      hit,
    };

    hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.decorOpen || this.photoModeActive || this.exiting) return;
      if (pointer.rightButtonDown()) return;
      this.pointerConsumed = true;
      sound.unlock();
      this.petActor(actor);
    });

    this.actors.push(actor);
    return actor;
  }

  private getPerchAnchor(
    node: PlacedPropNode,
  ): { x: number; y: number; depth: number; sleep: boolean; hideShadow: boolean } {
    const dir = node.flipX ? -1 : 1;
    const offsetY = node.def.perchOffsetY ?? 0;
    if (node.id === 'cat_tree') {
      // Exact top rose sleeping hammock seat (dx=-2, dy=-38)
      return {
        x: node.x - 2 * dir,
        y: node.y - 35,
        depth: Math.round(node.y) + 1,
        sleep: true,
        hideShadow: true,
      };
    }
    if (node.id === 'nap_basket') {
      // Curled snugly on the rose gingham rattan cushion
      return {
        x: node.x,
        y: node.y - 6,
        depth: Math.round(node.y) + 1,
        sleep: true,
        hideShadow: true,
      };
    }
    if (node.id === 'kotatsu') {
      return {
        x: node.x + dir * 13,
        y: node.y + 4,
        depth: Math.round(node.y) + 4,
        sleep: true,
        hideShadow: false,
      };
    }
    // fireplace: bask right on the warm hearth rug in front!
    return {
      x: node.x + dir * 2,
      y: node.y + Math.max(8, offsetY + 4),
      depth: Math.round(node.y) + 10,
      sleep: true,
      hideShadow: false,
    };
  }

  private assignCatPerches(snap: boolean): void {
    const perchOrder: readonly FurnitureId[] = ['cat_tree', 'nap_basket', 'fireplace', 'kotatsu'];
    const openPerches: PlacedPropNode[] = [];
    for (const id of perchOrder) {
      const n = this.propNodes.get(id);
      if (n && n.def.catPerch) openPerches.push(n);
    }

    const extras = this.actors.filter((a) => !a.isHero);
    const used = new Set<FurnitureId>();

    // Keep valid existing perches first
    for (const a of extras) {
      if (a.perchedOn && this.propNodes.has(a.perchedOn) && !used.has(a.perchedOn)) {
        used.add(a.perchedOn);
        const node = this.propNodes.get(a.perchedOn)!;
        const anchor = this.getPerchAnchor(node);
        a.x = anchor.x;
        a.y = anchor.y;
        a.sleeping = anchor.sleep && a.wakeTimer <= 0;
        a.rig.shadow.setVisible(!anchor.hideShadow);
        a.rig.container.setPosition(Math.round(a.x), Math.round(a.y)).setDepth(anchor.depth);
        a.rig.setFrame(a.sleeping ? 5 : 0);
        a.hit.setPosition(Math.round(a.x), Math.round(a.y) - 14).setDepth(anchor.depth + 1);
      } else {
        a.perchedOn = null;
      }
    }

    // Assign remaining cats (leave 1 strolling if we have >= 4 extras so room feels lively!)
    const maxPerched = extras.length >= 4 ? 3 : openPerches.length;
    let perchedCount = used.size;
    for (const a of extras) {
      if (a.perchedOn || perchedCount >= maxPerched) continue;
      const free = openPerches.find((p) => !used.has(p.id));
      if (!free) break;
      used.add(free.id);
      perchedCount++;
      a.perchedOn = free.id;
      const anchor = this.getPerchAnchor(free);
      if (snap) {
        a.x = anchor.x;
        a.y = anchor.y;
        a.targetX = null;
        a.targetY = null;
        a.sleeping = anchor.sleep && a.wakeTimer <= 0;
        a.facingRight = a.x < VIEW_W * 0.5;
        a.rig.setFacing(a.facingRight);
        a.rig.setFrame(a.sleeping ? 5 : 0);
        a.rig.shadow.setVisible(!anchor.hideShadow);
        a.rig.container.setPosition(Math.round(a.x), Math.round(a.y)).setDepth(anchor.depth);
        a.hit.setPosition(Math.round(a.x), Math.round(a.y) - 14).setDepth(anchor.depth + 1);
      } else {
        a.targetX = anchor.x;
        a.targetY = anchor.y;
      }
    }
  }

  private updateCats(dt: number): void {
    const canControlHero = !this.decorOpen && !this.photoModeActive && !this.exiting && !this.draggingNode;

    for (const a of this.actors) {
      if (a.wakeTimer > 0) a.wakeTimer = Math.max(0, a.wakeTimer - dt);
      if (a.emoteTimer > 0) {
        a.emoteTimer = Math.max(0, a.emoteTimer - dt);
        if (a.emoteImg) {
          a.emoteImg.setVisible(a.emoteTimer > 0 && !this.photoModeActive);
          a.emoteImg.setPosition(
            Math.round(a.x),
            Math.round(a.y - 34 - Math.sin(this.elapsedSec * 5) * 2),
          );
        }
      }

      let isWalking = false;

      if (a.isHero) {
        let ix = 0;
        let iy = 0;
        if (canControlHero) {
          if (this.cursors?.left.isDown || this.keyA?.isDown) ix -= 1;
          if (this.cursors?.right.isDown || this.keyD?.isDown) ix += 1;
          if (this.cursors?.up.isDown || this.keyW?.isDown) iy -= 1;
          if (this.cursors?.down.isDown || this.keyS?.isDown) iy += 1;
          const stick = mobileBridge.getStick();
          if (stick.active && stick.magnitude > 0.08) {
            ix += stick.dx;
            iy += stick.dy;
          }
        }

        const mag = Math.hypot(ix, iy);
        if (mag > 0.05) {
          const nx = ix / Math.max(1, mag);
          const ny = iy / Math.max(1, mag);
          a.targetX = null;
          a.targetY = null;
          a.x += nx * HERO_SPEED * dt;
          a.y += ny * (HERO_SPEED * 0.8) * dt;
          if (Math.abs(nx) > 0.1) a.facingRight = nx > 0;
          isWalking = true;

          // Walking straight down onto the glowing doorway exits back to GardenScene
          if (
            this.entryGraceSec <= 0 &&
            iy > 0.35 &&
            Math.abs(a.x - DOOR_X) < 24 &&
            a.y >= HERO_MAX_Y - 1
          ) {
            this.exitToGarden();
            return;
          }
        } else if (canControlHero && a.targetX !== null && a.targetY !== null) {
          const dx = a.targetX - a.x;
          const dy = a.targetY - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 3) {
            const step = Math.min(dist, HERO_SPEED * dt);
            a.x += (dx / dist) * step;
            a.y += (dy / dist) * step;
            if (Math.abs(dx) > 1.2) a.facingRight = dx > 0;
            isWalking = true;
          } else {
            a.x = a.targetX;
            a.y = a.targetY;
            a.targetX = null;
            a.targetY = null;
          }
        }

        a.x = Phaser.Math.Clamp(a.x, HERO_MIN_X, HERO_MAX_X);
        a.y = Phaser.Math.Clamp(a.y, HERO_MIN_Y, HERO_MAX_Y);
        a.rig.setFacing(a.facingRight);
        a.rig.shadow.setY(1 - Math.round(a.hopY));
        a.rig.container.setPosition(Math.round(a.x), Math.round(a.y + a.hopY)).setDepth(Math.round(a.y));
        a.hit.setPosition(Math.round(a.x), Math.round(a.y) - 14).setDepth(Math.round(a.y) + 1);
      } else if (a.perchedOn) {
        const node = this.propNodes.get(a.perchedOn);
        if (!node) {
          a.perchedOn = null;
          a.sleeping = false;
        } else {
          const anchor = this.getPerchAnchor(node);
          const isBeingDragged = this.draggingNode?.id === node.id;
          a.x = anchor.x;
          a.y = anchor.y;
          a.sleeping = anchor.sleep && a.wakeTimer <= 0 && !isBeingDragged;
          a.rig.shadow.setVisible(!anchor.hideShadow);
          a.rig.shadow.setY(1 - Math.round(a.hopY));
          a.rig.container.setPosition(Math.round(a.x), Math.round(a.y + a.hopY)).setDepth(anchor.depth);
          a.hit.setPosition(Math.round(a.x), Math.round(a.y) - 14).setDepth(anchor.depth + 1);
          a.rig.setFrame(a.sleeping ? 5 : 0);
        }
      } else {
        // Free-roaming cozy indoor cat gently strolling around the rug
        a.aiTimer -= dt;
        if (a.targetX !== null && a.targetY !== null) {
          const dx = a.targetX - a.x;
          const dy = a.targetY - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 3) {
            const spd = 28;
            a.x += (dx / dist) * Math.min(dist, spd * dt);
            a.y += (dy / dist) * Math.min(dist, spd * dt);
            if (Math.abs(dx) > 1) a.facingRight = dx > 0;
            isWalking = true;
            a.sleeping = false;
          } else {
            a.targetX = null;
            a.targetY = null;
            a.aiTimer = 3.2 + Math.random() * 4.0;
            a.sleeping = Math.random() < 0.35 && a.wakeTimer <= 0;
          }
        } else if (a.aiTimer <= 0) {
          a.targetX = Phaser.Math.Between(96, 384);
          a.targetY = Phaser.Math.Between(154, 214);
          a.sleeping = false;
        }
        a.rig.setFacing(a.facingRight);
        a.rig.shadow.setVisible(true);
        a.rig.shadow.setY(1 - Math.round(a.hopY));
        a.rig.container.setPosition(Math.round(a.x), Math.round(a.y + a.hopY)).setDepth(Math.round(a.y));
        a.hit.setPosition(Math.round(a.x), Math.round(a.y) - 14).setDepth(Math.round(a.y) + 1);
      }

      // Walk frame bob & soft dust puff
      if (isWalking) {
        a.animTimer += dt * 7.8;
        a.rig.setFrame(Math.floor(a.animTimer) % 2 === 0 ? 2 : 3);
        a.dustTimer -= dt;
        if (a.dustTimer <= 0) {
          a.dustTimer = 0.28;
          spawnParticleBurst(this, a.x, a.y - 1, 2, 1, 0xede0c8, 8, Math.round(a.y) - 1);
        }
      } else if (!a.sleeping) {
        a.animTimer += dt * 2.1;
        a.rig.setFrame(Math.floor(a.animTimer) % 2 === 0 ? 0 : 1);
      } else {
        a.rig.setFrame(5);
      }

      // Organic idle blinking, breathing, ear-twitches & stretch bows
      tickCatIdleLife(a.rig, this.elapsedSec, a.seed, isWalking, a.sleeping);

      // Gentle floating zZ on napping indoor cats + occasional cozy ♥
      if (a.sleeping && !this.photoModeActive) {
        const zWave = (this.elapsedSec * 0.55 + a.seed) % 1;
        a.zzzTxt.setVisible(true);
        a.zzzTxt.setPosition(
          Math.round(a.x + 8 + Math.sin(zWave * Math.PI * 2) * 2),
          Math.round(a.y - 17 - zWave * 9),
        );
        a.zzzTxt.setAlpha(Math.sin(zWave * Math.PI) * 0.88);
      } else {
        a.zzzTxt.setVisible(false);
        if (!a.isHero && !isWalking && !this.photoModeActive) {
          a.bubbleTimer -= dt;
          if (a.bubbleTimer <= 0) {
            a.bubbleTimer = 6.5 + Math.random() * 5.5;
            if (a.perchedOn) {
              spawnParticleBurst(this, a.x, a.y - 22, 0, 1, 0xff9ec2, 9, 320);
            }
          }
        }
      }
    }
  }

  private petActor(actor: IndoorCatActor): void {
    const res = store.pet(actor.breedId);
    sound.meow();
    actor.sleeping = false;
    actor.wakeTimer = 4.2;
    actor.rig.squash(1.24, 0.78);

    // Cute grounded-shadow hop arc synced smoothly with per-frame container updates
    this.tweens.killTweensOf(actor);
    actor.hopY = 0;
    this.tweens.add({
      targets: actor,
      hopY: -8,
      duration: 120,
      yoyo: true,
      ease: 'Quad.Out',
      onComplete: () => {
        actor.hopY = 0;
      },
    });

    if (actor.emoteImg) {
      actor.emoteImg.setFrame(0).setVisible(true);
      actor.emoteTimer = 1.6;
    }

    spawnParticleBurst(this, actor.x, actor.y - 18, 0, 5, 0xff8fb8, 22, 460);
    const label =
      res.coinBonus > 0
        ? `+${res.bondGain}♥ +${res.coinBonus}g`
        : `+${res.bondGain}♥`;
    spawnFloatingText(this, actor.x, actor.y - 28, label, '#ffb5d2', 9, 18, 760);
  }

  private petNearestCat(): void {
    if (this.decorOpen || this.photoModeActive || this.actors.length === 0) return;
    const hero = this.actors.find((a) => a.isHero) ?? this.actors[0];
    let target = hero;
    let bestDist = 64;
    for (const a of this.actors) {
      if (a.isHero) continue;
      const d = Math.hypot(a.x - hero.x, a.y - hero.y);
      if (d < bestDist) {
        bestDist = d;
        target = a;
      }
    }
    this.petActor(target);
  }

  // ---------------------------------------------------------------------------
  // Top HUD Bar & Auto-Fading Bottom Hint Strip
  // ---------------------------------------------------------------------------

  private buildHud(): void {
    const lang = store.state.settings.lang;
    const hudDepth = 860;

    // Left: ◀ GARDEN button
    const exitBtn = makeWoodButton(this, {
      x: 49,
      y: 13,
      w: 84,
      h: 19,
      label: `◀ ${t(lang, 'cottageExit')}`,
      fillHex: 0x4f3224,
      hoverHex: 0x6e4732,
      borderHex: 0xb07846,
      textColor: '#fff3d6',
      depth: hudDepth,
      onClick: () => this.exitToGarden(),
    });
    this.hudNodes.push(exitBtn);

    // Center: Walnut-brass badge showing ★ COZY XX + coin readout
    const badgeX = 107;
    const badgeY = 3;
    const badgeW = 202;
    const badgeH = 20;
    const badgePanel = this.add.graphics().setDepth(hudDepth);
    drawWoodPanel(badgePanel, badgeX, badgeY, badgeW, badgeH, 0x332022, 0xa87143, 0.96);
    // Vertical brass divider between cozy rating and coins
    badgePanel.fillStyle(0x8a5b36, 0.85);
    badgePanel.fillRect(badgeX + 126, badgeY + 5, 1, badgeH - 10);
    this.hudNodes.push(badgePanel);

    this.cozyBadgeTxt = makePixelText(this, badgeX + 64, badgeY + 10, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe078',
      originX: 0.5,
      originY: 0.5,
      depth: hudDepth + 1,
    });
    this.hudNodes.push(this.cozyBadgeTxt);

    if (this.textures.exists('icons')) {
      const coinIcon = this.add
        .image(badgeX + 139, badgeY + 10, 'icons', 0)
        .setScale(0.75)
        .setDepth(hudDepth + 1);
      this.hudNodes.push(coinIcon);
    }

    this.coinBadgeTxt = makePixelText(this, badgeX + 148, badgeY + 10, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4cf',
      originX: 0,
      originY: 0.5,
      depth: hudDepth + 1,
    });
    this.hudNodes.push(this.coinBadgeTxt);

    // Right: DECORATE (warm amber-gold) & CAM (Polaroid Photo Mode)
    const decorBtn = makeWoodButton(this, {
      x: 370,
      y: 13,
      w: 94,
      h: 19,
      label: t(lang, 'cottageDecor'),
      fillHex: 0x995e22,
      hoverHex: 0xbd782d,
      borderHex: 0xf2c258,
      textColor: '#fff9e4',
      depth: hudDepth,
      onClick: () => {
        if (this.decorOpen) this.closeDecorDrawer();
        else this.openDecorDrawer(this.decorTab, this.decorPage);
      },
    });
    this.hudNodes.push(decorBtn);

    const camBtn = makeWoodButton(this, {
      x: 448,
      y: 13,
      w: 50,
      h: 19,
      label: lang === 'vi' ? 'ẢNH' : 'CAM',
      fillHex: 0x454a63,
      hoverHex: 0x5c6385,
      borderHex: 0xa9b3cf,
      textColor: '#f2f5ff',
      depth: hudDepth,
      onClick: () => this.setPhotoMode(!this.photoModeActive),
    });
    this.hudNodes.push(camBtn);

    this.refreshHudLabels();
    this.syncHudPortraitVisibility();
  }

  private refreshHudLabels(): void {
    const lang = store.state.settings.lang;
    const cozy = computeCottageCozyScore(store.state.cottage);
    if (this.cozyBadgeTxt?.active) {
      this.cozyBadgeTxt.setText(`★ ${t(lang, 'cottageCozy')} ${cozy}`);
      fitPixelText(this.cozyBadgeTxt, 118);
    }
    if (this.coinBadgeTxt?.active) {
      this.coinBadgeTxt.setText(`${store.state.coins}g`);
      fitPixelText(this.coinBadgeTxt, 48);
    }
    if (this.decorHeaderTxt?.active) {
      this.decorHeaderTxt.setText(
        `${t(lang, 'cottageTitle')} • ★ ${t(lang, 'cottageCozy')} ${cozy}`,
      );
    }
    if (this.decorCoinTxt?.active) {
      this.decorCoinTxt.setText(`${store.state.coins}g`);
    }
  }

  private buildDragHint(): void {
    const lang = store.state.settings.lang;
    this.hintContainer = this.add.container(VIEW_W / 2, 219).setDepth(850);
    const txt = makePixelText(this, 0, -1, t(lang, 'cottageDragHint'), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#f5e8cc',
      originX: 0.5,
      originY: 0.5,
    });
    const tw = Math.min(390, Math.round(txt.getTextBounds(false).local.width) + 18);
    const bg = this.add.graphics();
    bg.fillStyle(0x18101c, 0.72);
    bg.fillRect(-tw / 2, -8, tw, 15);
    bg.lineStyle(1, 0x8f613b, 0.75);
    bg.strokeRect(-tw / 2, -8, tw, 15);
    this.hintContainer.add([bg, txt]);
    this.syncHudPortraitVisibility();
  }

  private dismissDragHint(): void {
    this.hintDismissed = true;
    if (this.hintContainer?.active) {
      this.hintContainer.setVisible(false);
    }
  }

  private updateDragHint(dt: number): void {
    if (!this.hintContainer?.active || this.hintDismissed) return;
    if (this.photoModeActive || this.decorOpen || mobileBridge.isPortraitActive() || this.doorHovered) {
      this.hintContainer.setVisible(false);
      return;
    }
    this.hintTimerSec -= dt;
    if (this.hintTimerSec <= 0) {
      this.dismissDragHint();
      return;
    }
    this.hintContainer.setVisible(true);
    const a = this.hintTimerSec < 1.4 ? Math.max(0, this.hintTimerSec / 1.4) : 0.92;
    this.hintContainer.setAlpha(a);
  }

  private syncHudPortraitVisibility(): void {
    const show = !this.photoModeActive && !mobileBridge.isPortraitActive();
    for (const obj of this.hudNodes) {
      if (obj.active) obj.setVisible(show);
    }
    if (this.hintContainer?.active) {
      this.hintContainer.setVisible(
        show && !this.hintDismissed && !this.decorOpen && this.hintTimerSec > 0,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 9-Slice DECORATE Drawer (depth=920, 424x196 at 28,42)
  // ---------------------------------------------------------------------------

  private openDecorDrawer(tab: DecorTab = this.decorTab, page = 0): void {
    if (this.photoModeActive) this.setPhotoMode(false);
    this.decorTab = tab;
    this.decorPage = tab === 'furniture' ? Phaser.Math.Clamp(page, 0, this.totalFurniturePages() - 1) : 0;
    this.decorOpen = true;
    this.draggingNode = null;
    this.dismissDragHint();
    this.refreshSelectionHighlights();

    if (this.decorRoot) {
      this.decorRoot.destroy(true);
      this.decorRoot = null;
    }

    const lang = store.state.settings.lang;
    const PX = 28;
    const PY = 42;
    const PW = 424;
    const PH = 196;

    const root = this.add.container(0, 0).setDepth(920);
    this.decorRoot = root;

    // Subtle dim click-outside backdrop so the cottage peeks around all 4 edges!
    const dim = this.add
      .rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0c0712, 0.44)
      .setInteractive();
    dim.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.pointerConsumed = true;
      const inside =
        pointer.x >= PX && pointer.x <= PX + PW && pointer.y >= PY && pointer.y <= PY + PH;
      if (!inside) {
        sound.uiClick();
        this.closeDecorDrawer();
      }
    });
    root.add(dim);

    // 9-slice walnut-brass cozy panel (Canvas-safe drawWoodPanel fallback)
    if (this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL) {
      root.add(makeNineSlicePanel(this, PX, PY, PW, PH, 0));
    } else {
      const panelGfx = this.add.graphics();
      drawWoodPanel(panelGfx, PX, PY, PW, PH, 0x362224, 0x9c683d, 0.98);
      root.add(panelGfx);
    }

    // Header separator & coin pill
    const chrome = this.add.graphics();
    chrome.fillStyle(0x21141a, 0.82);
    chrome.fillRect(PX + 8, PY + 25, PW - 16, 1);
    chrome.fillStyle(0xb57d4a, 0.32);
    chrome.fillRect(PX + 8, PY + 26, PW - 16, 1);
    // Coin pill left of X button
    chrome.fillStyle(0x1c1218, 1);
    chrome.fillRect(PX + PW - 98, PY + 7, 64, 15);
    chrome.fillStyle(0x4d3124, 1);
    chrome.fillRect(PX + PW - 97, PY + 8, 62, 13);
    // Footer separator
    chrome.fillStyle(0x21141a, 0.78);
    chrome.fillRect(PX + 8, PY + PH - 25, PW - 16, 1);
    root.add(chrome);

    // Header title: CAT COTTAGE • ★ COZY XX
    const cozy = computeCottageCozyScore(store.state.cottage);
    this.decorHeaderTxt = makePixelText(
      this,
      PX + 13,
      PY + 15,
      `${t(lang, 'cottageTitle')} • ★ ${t(lang, 'cottageCozy')} ${cozy}`,
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe48f',
        originX: 0,
        originY: 0.5,
      },
    );
    root.add(this.decorHeaderTxt);

    if (this.textures.exists('icons')) {
      root.add(this.add.image(PX + PW - 89, PY + 14, 'icons', 0).setScale(0.7));
    }
    this.decorCoinTxt = makePixelText(this, PX + PW - 80, PY + 14, `${store.state.coins}g`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4cf',
      originX: 0,
      originY: 0.5,
    });
    root.add(this.decorCoinTxt);

    // ASCII 'X' close button for guaranteed bitmap font glyph sharpness
    const closeBtn = makeWoodButton(this, {
      x: PX + PW - 19,
      y: PY + 14,
      w: 20,
      h: 16,
      label: 'X',
      fillHex: 0x7d3535,
      hoverHex: 0xa34545,
      borderHex: 0xd98a73,
      textColor: '#fff2e6',
      depth: 922,
      onClick: () => this.closeDecorDrawer(),
    });
    root.add(closeBtn);

    // 4 crisp tabs: FURNITURE | WALL | FLOOR | RUG
    const tabs: readonly { id: DecorTab; label: string }[] = [
      { id: 'furniture', label: t(lang, 'cottageFurn') },
      { id: 'wall', label: t(lang, 'cottageWall') },
      { id: 'floor', label: t(lang, 'cottageFloor') },
      { id: 'rug', label: t(lang, 'cottageRug') },
    ];
    for (let i = 0; i < tabs.length; i++) {
      const tb = tabs[i];
      const active = tb.id === this.decorTab;
      const btn = makeWoodButton(this, {
        x: PX + 58 + i * 102,
        y: PY + 37,
        w: 97,
        h: 16,
        label: tb.label,
        fillHex: active ? 0x9e6325 : 0x3f2827,
        hoverHex: active ? 0xb8762e : 0x5c3b34,
        borderHex: active ? 0xffd970 : 0x7d5336,
        textColor: active ? '#fff9e2' : '#d9c3a5',
        depth: 922,
        onClick: () => {
          if (this.decorTab === tb.id) return;
          this.openDecorDrawer(tb.id, 0);
        },
      });
      root.add(btn);
    }

    // Dynamic body grid container
    this.decorBody = this.add.container(0, 0);
    root.add(this.decorBody);

    // Footer hover flavor tooltip
    this.decorFlavorTxt = makePixelText(
      this,
      PX + 13,
      PY + PH - 13,
      t(lang, 'cottageDragHint'),
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#e8d7bc',
        originX: 0,
        originY: 0.5,
      },
    );
    root.add(this.decorFlavorTxt);

    // Pagination row (shown on FURNITURE tab)
    this.decorPageRow = this.add.container(PX + PW - 64, PY + PH - 13);
    const prevBtn = makeWoodButton(this, {
      x: -36,
      y: 0,
      w: 22,
      h: 15,
      label: '◀',
      fillHex: 0x4f3224,
      hoverHex: 0x734b34,
      borderHex: 0xb07846,
      depth: 922,
      onClick: () => {
        const total = this.totalFurniturePages();
        this.decorPage = (this.decorPage - 1 + total) % total;
        this.renderDecorBody();
      },
    });
    const nextBtn = makeWoodButton(this, {
      x: 36,
      y: 0,
      w: 22,
      h: 15,
      label: '▶',
      fillHex: 0x4f3224,
      hoverHex: 0x734b34,
      borderHex: 0xb07846,
      depth: 922,
      onClick: () => {
        const total = this.totalFurniturePages();
        this.decorPage = (this.decorPage + 1) % total;
        this.renderDecorBody();
      },
    });
    this.decorPageTxt = makePixelText(this, 0, -1, '1 / 2', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe6a3',
      originX: 0.5,
      originY: 0.5,
    });
    this.decorPageRow.add([prevBtn, this.decorPageTxt, nextBtn]);
    root.add(this.decorPageRow);

    this.renderDecorBody();
    this.pushMobileSnapshot(true);
  }

  private closeDecorDrawer(): void {
    if (!this.decorOpen) return;
    this.decorOpen = false;
    if (this.decorRoot) {
      this.decorRoot.destroy(true);
      this.decorRoot = null;
    }
    this.decorBody = null;
    this.decorHeaderTxt = null;
    this.decorCoinTxt = null;
    this.decorFlavorTxt = null;
    this.decorPageRow = null;
    this.decorPageTxt = null;
    this.refreshSelectionHighlights();
    this.pushMobileSnapshot(true);
  }

  private totalFurniturePages(): number {
    return Math.max(1, Math.ceil(FURNITURE_CATALOG.length / FURN_PER_PAGE));
  }

  private renderDecorBody(): void {
    if (!this.decorBody) return;
    this.decorBody.removeAll(true);

    const lang = store.state.settings.lang;
    const defaultTip = t(lang, 'cottageDragHint');
    this.setDecorFlavor(defaultTip);

    if (this.decorTab === 'furniture') {
      const total = this.totalFurniturePages();
      this.decorPage = Phaser.Math.Clamp(this.decorPage, 0, total - 1);
      this.decorPageRow?.setVisible(true);
      this.decorPageTxt?.setText(`${this.decorPage + 1} / ${total}`);
      const slice = FURNITURE_CATALOG.slice(
        this.decorPage * FURN_PER_PAGE,
        this.decorPage * FURN_PER_PAGE + FURN_PER_PAGE,
      );
      for (let i = 0; i < slice.length; i++) {
        this.buildFurnitureCard(slice[i], i, defaultTip);
      }
    } else {
      this.decorPageRow?.setVisible(false);
      if (this.decorTab === 'wall') {
        WALLPAPERS.forEach((w, i) =>
          this.buildSurfaceCard('wallpaper', w, i, store.state.cottage.ownedWallpapers.includes(w.id), store.state.cottage.wallpaper === w.id),
        );
      } else if (this.decorTab === 'floor') {
        FLOORINGS.forEach((f, i) =>
          this.buildSurfaceCard('flooring', f, i, store.state.cottage.ownedFloorings.includes(f.id), store.state.cottage.flooring === f.id),
        );
      } else {
        RUGS.forEach((r, i) =>
          this.buildSurfaceCard('rug', r, i, store.state.cottage.ownedRugs.includes(r.id), store.state.cottage.rug === r.id),
        );
      }
    }
    this.refreshHudLabels();
  }

  private setDecorFlavor(text: string): void {
    if (!this.decorFlavorTxt?.active) return;
    this.decorFlavorTxt.setText(text);
    const maxW = this.decorTab === 'furniture' ? 286 : 396;
    fitPixelText(this.decorFlavorTxt, maxW);
  }

  private buildFurnitureCard(def: FurnitureDef, slotIdx: number, defaultTip: string): void {
    if (!this.decorBody) return;
    const lang = store.state.settings.lang;
    const col = slotIdx % 2;
    const row = Math.floor(slotIdx / 2);
    const cardW = 198;
    const cardH = 37;
    const cx = 38 + col * (cardW + 8);
    const cy = 93 + row * (cardH + 4);

    const cottage = store.state.cottage;
    const owned = cottage.ownedFurniture.includes(def.id);
    const placed = cottage.placedFurniture.some((p) => p.id === def.id);
    const canAfford = store.state.coins >= def.cost;

    const bg = this.add.graphics();
    bg.fillStyle(0x1a1119, 1);
    bg.fillRect(cx, cy, cardW, cardH);
    bg.fillStyle(placed ? 0xd9a84a : owned ? 0x7c5337 : 0x563930, 1);
    bg.fillRect(cx + 1, cy + 1, cardW - 2, cardH - 2);
    bg.fillStyle(placed ? 0x452d26 : 0x2c1c20, 1);
    bg.fillRect(cx + 2, cy + 2, cardW - 4, cardH - 4);
    // Left sprite preview slot (32x31)
    bg.fillStyle(0x1a1119, 1);
    bg.fillRect(cx + 4, cy + 3, 32, 31);
    bg.fillStyle(def.placement === 'wall' ? 0x4e3c3c : 0x453229, 1);
    bg.fillRect(cx + 5, cy + 4, 30, 29);
    bg.fillStyle(0xffe7bd, 0.08);
    bg.fillRect(cx + 5, cy + 4, 30, 1);
    this.decorBody.add(bg);

    // Hover zone for flavor text
    const hoverZone = this.add
      .rectangle(cx + cardW / 2, cy + cardH / 2, cardW, cardH, 0x000000, 0)
      .setInteractive();
    hoverZone.on('pointerover', () => {
      this.setDecorFlavor(lang === 'vi' ? def.flavorVi : def.flavor);
    });
    hoverZone.on('pointerout', () => {
      this.setDecorFlavor(defaultTip);
    });
    this.decorBody.add(hoverZone);

    // Centered crisp preview from cottage_furniture.png (0.60 scale => ~29x29px)
    if (this.hasFurnitureFrame(def.frame)) {
      const iconYOffset = def.id === 'nap_basket' ? -5 : def.id === 'kotatsu' ? -2 : 0;
      const icon = this.add
        .image(cx + 20, cy + 19 + iconYOffset, 'cottage_furniture', def.frame)
        .setScale(0.6)
        .setOrigin(0.5, 0.5);
      this.decorBody.add(icon);
    } else {
      const mini = this.add.graphics();
      mini.setPosition(cx + 20, def.placement === 'wall' ? cy + 19 : cy + 30);
      mini.setScale(0.62);
      this.drawFallbackFurniture(mini, def.id, def.placement === 'wall');
      this.decorBody.add(mini);
    }

    // Item name + cozy badge + tag
    const nameStr = lang === 'vi' ? def.nameVi : def.name;
    const nameTxt = makePixelText(this, cx + 40, cy + 11, nameStr, {
      font: 'pixel_sm_outline',
      size: 13,
      color: placed ? '#fff7dc' : '#f0e2c8',
      originX: 0,
      originY: 0.5,
    });
    fitPixelText(nameTxt, 100);
    this.decorBody.add(nameTxt);

    const cozyTxt = makePixelText(this, cx + 40, cy + 26, `+${def.cozyPts}★`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffd966',
      originX: 0,
      originY: 0.5,
    });
    this.decorBody.add(cozyTxt);

    const subTag =
      def.placement === 'wall'
        ? lang === 'vi'
          ? '• TƯỜNG'
          : '• WALL'
        : def.catPerch
          ? lang === 'vi'
            ? '• NẰM'
            : '• PERCH'
          : '';
    if (subTag) {
      const tagTxt = makePixelText(this, cx + 74, cy + 26, subTag, {
        font: 'pixel_sm_outline',
        size: 13,
        color: def.placement === 'wall' ? '#b8d7f0' : '#ffb8cf',
        originX: 0,
        originY: 0.5,
      });
      this.decorBody.add(tagTxt);
    }

    // Right action buttons
    if (!owned) {
      const buyBtn = makeWoodButton(this, {
        x: cx + cardW - 33,
        y: cy + 19,
        w: 58,
        h: 18,
        label: `${t(lang, 'buy')} ${def.cost}g`,
        fillHex: canAfford ? 0x99601d : 0x3b3136,
        hoverHex: canAfford ? 0xbf7a26 : 0x45393f,
        borderHex: canAfford ? 0xf5c854 : 0x63545c,
        textColor: canAfford ? '#fff8d9' : '#9c8f96',
        depth: 924,
        onClick: () => {
          const res = store.buyOrToggleCottageFurniture(def.id);
          if (!res.ok) {
            sound.mothBonk();
            spawnFloatingText(
              this,
              cx + cardW - 33,
              cy + 6,
              lang === 'vi' ? 'Thiếu xu!' : 'Need coins!',
              '#ff9e9e',
              9,
              14,
              650,
            );
            return;
          }
          if (res.purchased) sound.coin();
          sound.woodPlace();
          this.selectedFurnId = def.id;
          this.rebuildFurnitureNodes();
          this.assignCatPerches(false);
          this.renderDecorBody();
        },
      });
      this.decorBody.add(buyBtn);
    } else if (!placed) {
      const placeBtn = makeWoodButton(this, {
        x: cx + cardW - 28,
        y: cy + 19,
        w: 48,
        h: 18,
        label: t(lang, 'place'),
        fillHex: 0x386941,
        hoverHex: 0x498755,
        borderHex: 0x8cc787,
        textColor: '#f2ffe8',
        depth: 924,
        onClick: () => {
          const res = store.buyOrToggleCottageFurniture(def.id);
          if (!res.ok) return;
          sound.woodPlace();
          this.selectedFurnId = def.id;
          this.rebuildFurnitureNodes();
          this.assignCatPerches(false);
          this.renderDecorBody();
        },
      });
      this.decorBody.add(placeBtn);
    } else {
      // Placed: stacked HIDE + FLIP buttons leaving ample room for long item names!
      const hideBtn = makeWoodButton(this, {
        x: cx + cardW - 26,
        y: cy + 11,
        w: 44,
        h: 14,
        label: t(lang, 'hide'),
        fillHex: 0x703b35,
        hoverHex: 0x8f4c45,
        borderHex: 0xc98173,
        textColor: '#ffeae6',
        depth: 924,
        onClick: () => {
          store.buyOrToggleCottageFurniture(def.id);
          sound.woodPlace();
          this.rebuildFurnitureNodes();
          this.assignCatPerches(false);
          this.renderDecorBody();
        },
      });
      const flipBtn = makeWoodButton(this, {
        x: cx + cardW - 26,
        y: cy + 26,
        w: 44,
        h: 14,
        label: t(lang, 'flipDecor'),
        fillHex: 0x454c66,
        hoverHex: 0x5c6687,
        borderHex: 0x9aa6c9,
        textColor: '#edf2ff',
        depth: 924,
        onClick: () => {
          const node = this.propNodes.get(def.id);
          if (node) this.flipFurnitureNode(node);
        },
      });
      this.decorBody.add([hideBtn, flipBtn]);
    }
  }

  private buildSurfaceCard<T extends string>(
    kind: 'wallpaper' | 'flooring' | 'rug',
    def: SurfaceDef<T>,
    slotIdx: number,
    owned: boolean,
    active: boolean,
  ): void {
    if (!this.decorBody) return;
    const lang = store.state.settings.lang;
    const col = slotIdx % 2;
    const row = Math.floor(slotIdx / 2);
    const cardW = 198;
    const cardH = 37;
    const cx = 38 + col * (cardW + 8);
    const cy = 93 + row * (cardH + 4);
    const canAfford = store.state.coins >= def.cost;

    const bg = this.add.graphics();
    bg.fillStyle(0x1a1119, 1);
    bg.fillRect(cx, cy, cardW, cardH);
    bg.fillStyle(active ? 0xf2c258 : owned ? 0x7c5337 : 0x563930, 1);
    bg.fillRect(cx + 1, cy + 1, cardW - 2, cardH - 2);
    bg.fillStyle(active ? 0x4a3126 : 0x2c1c20, 1);
    bg.fillRect(cx + 2, cy + 2, cardW - 4, cardH - 4);

    // Live miniature pixel pattern swatch (42x27 at cx+5, cy+5)
    this.drawSurfaceSwatch(bg, kind, def, cx + 5, cy + 5, 42, 27);
    this.decorBody.add(bg);

    const nameStr = lang === 'vi' ? def.nameVi : def.name;
    const nameTxt = makePixelText(this, cx + 52, cy + 12, nameStr, {
      font: 'pixel_sm_outline',
      size: 13,
      color: active ? '#fff8de' : '#f0e2c8',
      originX: 0,
      originY: 0.5,
    });
    fitPixelText(nameTxt, 82);
    this.decorBody.add(nameTxt);

    const cozyLabel = def.cozyPts > 0 ? `+${def.cozyPts}★` : lang === 'vi' ? 'Cơ bản' : 'Plain';
    this.decorBody.add(
      makePixelText(this, cx + 52, cy + 26, cozyLabel, {
        font: 'pixel_sm_outline',
        size: 13,
        color: def.cozyPts > 0 ? '#ffd966' : '#b8a898',
        originX: 0,
        originY: 0.5,
      }),
    );

    if (active) {
      const pill = this.add.graphics();
      pill.fillStyle(0x18101c, 1);
      pill.fillRect(cx + cardW - 60, cy + 10, 54, 17);
      pill.fillStyle(0x88c97e, 1);
      pill.fillRect(cx + cardW - 59, cy + 11, 52, 15);
      pill.fillStyle(0x2f5e39, 1);
      pill.fillRect(cx + cardW - 58, cy + 12, 50, 13);
      const actTxt = makePixelText(
        this,
        cx + cardW - 33,
        cy + 18,
        lang === 'vi' ? 'ĐANG ✓' : 'ACTIVE ✓',
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#f2ffd9',
          originX: 0.5,
          originY: 0.5,
        },
      );
      this.decorBody.add([pill, actTxt]);
    } else if (owned) {
      const useBtn = makeWoodButton(this, {
        x: cx + cardW - 30,
        y: cy + 19,
        w: 48,
        h: 18,
        label: t(lang, 'use'),
        fillHex: 0x5c3e2b,
        hoverHex: 0x7d553b,
        borderHex: 0xc28c59,
        textColor: '#fff4dc',
        depth: 924,
        onClick: () => {
          store.buyOrSelectCottageSurface(kind, def.id);
          sound.woodPlace();
          this.redrawSurfaces();
          this.renderDecorBody();
        },
      });
      this.decorBody.add(useBtn);
    } else {
      const buyBtn = makeWoodButton(this, {
        x: cx + cardW - 33,
        y: cy + 19,
        w: 58,
        h: 18,
        label: `${t(lang, 'buy')} ${def.cost}g`,
        fillHex: canAfford ? 0x99601d : 0x3b3136,
        hoverHex: canAfford ? 0xbf7a26 : 0x45393f,
        borderHex: canAfford ? 0xf5c854 : 0x63545c,
        textColor: canAfford ? '#fff8d9' : '#9c8f96',
        depth: 924,
        onClick: () => {
          const res = store.buyOrSelectCottageSurface(kind, def.id);
          if (!res.ok) {
            sound.mothBonk();
            spawnFloatingText(
              this,
              cx + cardW - 33,
              cy + 6,
              lang === 'vi' ? 'Thiếu xu!' : 'Need coins!',
              '#ff9e9e',
              9,
              14,
              650,
            );
            return;
          }
          if (res.purchased) sound.coin();
          sound.woodPlace();
          this.redrawSurfaces();
          this.renderDecorBody();
        },
      });
      this.decorBody.add(buyBtn);
    }
  }

  private drawSurfaceSwatch<T extends string>(
    g: Phaser.GameObjects.Graphics,
    kind: 'wallpaper' | 'flooring' | 'rug',
    def: SurfaceDef<T>,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    g.fillStyle(0x160f1a, 1);
    g.fillRect(x, y, w, h);
    const ix = x + 1;
    const iy = y + 1;
    const iw = w - 2;
    const ih = h - 2;

    if (kind === 'wallpaper') {
      g.fillStyle(def.primaryHex, 1);
      g.fillRect(ix, iy, iw, ih);
      g.fillStyle(def.secondaryHex, 1);
      for (let dx = 0; dx < iw; dx += 6) {
        g.fillRect(ix + dx, iy, 3, ih - 6);
      }
      if (def.id === 'sage_botanical') {
        g.fillStyle(def.accentHex, 1);
        for (const [lx, ly] of [[10, 8], [26, 11], [18, 5]]) {
          g.fillRect(ix + lx, iy + ly, 3, 2);
          g.fillRect(ix + lx + 1, iy + ly - 2, 1, 4);
        }
      } else if (def.id === 'sakura_blush') {
        g.fillStyle(0xff99be, 1);
        for (const [bx, by] of [[9, 7], [25, 11], [32, 5]]) {
          g.fillRect(ix + bx, iy + by, 3, 3);
        }
      } else if (def.id === 'twilight_star') {
        g.fillStyle(def.accentHex, 1);
        for (const [sx, sy] of [[8, 6], [20, 10], [31, 5], [14, 14], [28, 14]]) {
          g.fillRect(ix + sx, iy + sy, 2, 2);
        }
      } else if (def.id === 'tet_gold') {
        g.fillStyle(def.accentHex, 0.8);
        for (let dx = 4; dx < iw - 2; dx += 10) {
          g.fillRect(ix + dx, iy + 5, 3, 3);
          g.fillRect(ix + dx + 5, iy + 11, 3, 3);
        }
      }
      // Mini baseboard at bottom
      g.fillStyle(def.accentHex, 1);
      g.fillRect(ix, iy + ih - 6, iw, 6);
    } else if (kind === 'flooring') {
      g.fillStyle(def.primaryHex, 1);
      g.fillRect(ix, iy, iw, ih);
      if (def.id === 'warm_oak') {
        g.fillStyle(def.accentHex, 0.9);
        for (let dy = 0; dy < ih; dy += 6) {
          g.fillRect(ix, iy + dy, iw, 1);
          g.fillRect(ix + ((dy * 5) % 24) + 6, iy + dy, 1, 6);
        }
      } else if (def.id === 'tatami_mat') {
        g.fillStyle(def.secondaryHex, 1);
        g.fillRect(ix + 20, iy, 20, ih);
        g.fillStyle(def.accentHex, 1);
        g.fillRect(ix, iy, iw, 2);
        g.fillRect(ix, iy + 12, iw, 2);
        g.fillRect(ix + 19, iy, 2, ih);
      } else if (def.id === 'honey_herring') {
        g.fillStyle(def.secondaryHex, 1);
        for (let dy = 0; dy < ih; dy += 5) {
          for (let dx = 0; dx < iw; dx += 8) {
            if (((dx / 8 + dy / 5) & 1) === 0) g.fillRect(ix + dx, iy + dy, 8, 5);
          }
        }
        g.fillStyle(def.accentHex, 0.65);
        for (let dy = 0; dy < ih; dy += 5) g.fillRect(ix, iy + dy, iw, 1);
      } else {
        g.fillStyle(def.secondaryHex, 1);
        g.fillRect(ix + 12, iy, 12, 8);
        g.fillRect(ix, iy + 8, 18, 8);
        g.fillRect(ix + 22, iy + 16, 18, 9);
        g.fillStyle(def.accentHex, 1);
        for (let dy = 8; dy < ih; dy += 8) g.fillRect(ix, iy + dy, iw, 1);
      }
    } else {
      // Rug preview over warm wood floor backdrop
      g.fillStyle(0x8c5b36, 1);
      g.fillRect(ix, iy, iw, ih);
      g.fillStyle(0x633e23, 0.6);
      for (let dy = 6; dy < ih; dy += 6) g.fillRect(ix, iy + dy, iw, 1);
      if (def.id === 'none') {
        g.lineStyle(1, 0xd4b698, 0.55);
        g.lineBetween(ix + 6, iy + 5, ix + iw - 6, iy + ih - 5);
        g.lineBetween(ix + iw - 6, iy + 5, ix + 6, iy + ih - 5);
      } else if (def.id === 'sakura_round' || def.id === 'koi_teal') {
        g.fillStyle(def.accentHex, 1);
        g.fillEllipse(ix + iw / 2, iy + ih / 2, iw - 6, ih - 5);
        g.fillStyle(def.primaryHex, 1);
        g.fillEllipse(ix + iw / 2, iy + ih / 2, iw - 10, ih - 9);
        g.fillStyle(def.secondaryHex, 0.9);
        g.fillEllipse(ix + iw / 2, iy + ih / 2, 10, 5);
      } else {
        g.fillStyle(def.accentHex, 1);
        g.fillRect(ix + 4, iy + 4, iw - 8, ih - 8);
        g.fillStyle(def.primaryHex, 1);
        g.fillRect(ix + 6, iy + 6, iw - 12, ih - 12);
        g.lineStyle(1, def.secondaryHex, 0.95);
        g.strokeRect(ix + 8, iy + 8, iw - 16, ih - 16);
        g.fillStyle(def.secondaryHex, 0.95);
        g.fillRect(ix + iw / 2 - 2, iy + ih / 2 - 2, 4, 4);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Polaroid Photo Mode ([P] or CAM button)
  // ---------------------------------------------------------------------------

  private setPhotoMode(active: boolean): void {
    if (this.photoModeActive === active) return;
    this.photoModeActive = active;

    if (active) {
      this.closeDecorDrawer();
      this.draggingNode = null;
    }

    this.refreshSelectionHighlights();
    this.syncHudPortraitVisibility();
    setAchievementToastsVisible(this, !active);

    if (this.photoOverlay) {
      this.photoOverlay.destroy(true);
      this.photoOverlay = null;
    }

    if (active) {
      const lang = store.state.settings.lang;
      const cozy = computeCottageCozyScore(store.state.cottage);
      const count = store.state.cottage.placedFurniture.length;
      const overlay = this.add.container(0, 0).setDepth(960);

      const frame = this.add.graphics();
      // Vintage cream Polaroid snapshot mat matching GardenScene
      frame.fillStyle(0xf6ecd6, 1);
      frame.fillRect(0, 0, VIEW_W, 9);
      frame.fillRect(0, 0, 10, VIEW_H);
      frame.fillRect(VIEW_W - 10, 0, 10, VIEW_H);
      frame.fillRect(0, 241, VIEW_W, 29);

      frame.lineStyle(1, 0x3b2620, 1);
      frame.strokeRect(0.5, 0.5, VIEW_W - 1, VIEW_H - 1);
      frame.lineStyle(1, 0xdac7a4, 1);
      frame.strokeRect(9.5, 8.5, VIEW_W - 19, 233);
      frame.lineStyle(1, 0x2c1d24, 0.92);
      frame.strokeRect(10.5, 9.5, VIEW_W - 21, 231);

      // Cute retro wooden/gold corner photo-mount tabs
      frame.fillStyle(0x6b452e, 0.88);
      frame.fillTriangle(10, 9, 20, 9, 10, 19);
      frame.fillTriangle(470, 9, 460, 9, 470, 19);
      frame.fillTriangle(10, 241, 20, 241, 10, 231);
      frame.fillTriangle(470, 241, 460, 241, 470, 231);
      frame.fillStyle(0xe5b853, 0.85);
      frame.fillRect(11, 10, 2, 2);
      frame.fillRect(467, 10, 2, 2);
      frame.fillRect(11, 238, 2, 2);
      frame.fillRect(467, 238, 2, 2);
      overlay.add(frame);

      const titleLine =
        lang === 'vi'
          ? `★ NHÀ MÈO ẤM • ★ ${cozy} ẤM CÚNG`
          : `★ KITTY COTTAGE • ★ ${cozy} COZY`;
      overlay.add(
        makePixelText(this, 16, 250, titleLine, {
          font: 'pixel_sm_plain',
          color: 0x3b2621,
          originX: 0,
          originY: 0.5,
        }),
      );

      const seasonId = this.getSeason();
      const moodLbl = this.getMoodLabel(lang);
      const weatherLbl = getWeatherLabel(this.getWeather(), lang).toUpperCase();
      const seasonPart = seasonId !== 'summer' ? `${t(lang, SEASON_MAP[seasonId].i18nKey)} • ` : '';
      const subLine = `${seasonPart}${moodLbl} • ${weatherLbl} • ${count} ${lang === 'vi' ? 'MÓN' : 'ITEMS'}`;
      overlay.add(
        makePixelText(this, 16, 261, subLine, {
          font: 'pixel_sm_plain',
          color: 0x6b4b3e,
          originX: 0,
          originY: 0.5,
        }),
      );

      overlay.add(
        makePixelText(
          this,
          VIEW_W - 16,
          256,
          lang === 'vi' ? '[P] / CHẠM ĐỂ THOÁT' : '[P] / CLICK TO EXIT',
          {
            font: 'pixel_sm_plain',
            color: 0x7d5d4d,
            originX: 1,
            originY: 0.5,
          },
        ),
      );

      // Click anywhere exits Photo Mode
      const exitHit = this.add
        .rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x000000, 0)
        .setInteractive({ useHandCursor: true });
      exitHit.on('pointerdown', () => {
        this.pointerConsumed = true;
        sound.uiClick();
        this.setPhotoMode(false);
      });
      overlay.add(exitHit);

      this.photoOverlay = overlay;
    }

    this.pushMobileSnapshot(true);
  }

  private closeAllOverlays(): void {
    if (this.photoModeActive) this.setPhotoMode(false);
    if (this.decorOpen) this.closeDecorDrawer();
  }

  // ---------------------------------------------------------------------------
  // Inputs (Keyboard, Drag-and-Drop, Click-to-Walk)
  // ---------------------------------------------------------------------------

  private bindInputs(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.cursors = kb.createCursorKeys();
      this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
      this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.keyS = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S);
      this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);

      kb.on('keydown-ESC', this.onKeyEsc, this);
      kb.on('keydown-P', this.onKeyPhoto, this);
      kb.on('keydown-F', this.onKeyFlip, this);
      kb.on('keydown-SPACE', this.onKeyPet, this);
      kb.on('keydown-E', this.onKeyPet, this);
      kb.on('keydown-B', this.onKeyDecor, this);
    }

    this.input.on('pointerdown', this.onScenePointerDown, this);
    this.input.on('pointermove', this.onScenePointerMove, this);
    this.input.on('pointerup', this.onScenePointerUp, this);
    this.input.on('pointerupoutside', this.onScenePointerUp, this);
  }

  private onKeyEsc(): void {
    sound.unlock();
    if (this.photoModeActive) {
      this.setPhotoMode(false);
      return;
    }
    if (this.decorOpen) {
      sound.uiClick();
      this.closeDecorDrawer();
      return;
    }
    this.exitToGarden();
  }

  private onKeyPhoto(): void {
    sound.unlock();
    this.setPhotoMode(!this.photoModeActive);
  }

  private onKeyFlip(): void {
    if (this.decorOpen || this.photoModeActive || !this.selectedFurnId) return;
    sound.unlock();
    const node = this.propNodes.get(this.selectedFurnId);
    if (node) this.flipFurnitureNode(node);
  }

  private onKeyPet(): void {
    if (this.decorOpen || this.photoModeActive) return;
    sound.unlock();
    this.petNearestCat();
  }

  private onKeyDecor(): void {
    if (this.photoModeActive) return;
    sound.unlock();
    if (this.decorOpen) this.closeDecorDrawer();
    else this.openDecorDrawer(this.decorTab, this.decorPage);
  }

  private onScenePointerDown(pointer: Phaser.Input.Pointer): void {
    sound.unlock();
    const consumed = this.pointerConsumed;
    this.pointerConsumed = false;
    if (consumed || this.decorOpen || this.photoModeActive || this.exiting) return;
    if (pointer.rightButtonDown()) return;
    // Ignore top HUD header clicks
    if (pointer.y <= 30 && !mobileBridge.isPortraitActive()) return;

    // Clear furniture selection when tapping open room floor
    if (this.selectedFurnId !== null) {
      this.selectedFurnId = null;
      this.refreshSelectionHighlights();
    }

    // Click-to-walk on open floor
    if (pointer.x >= ROOM_LEFT && pointer.x <= ROOM_RIGHT && pointer.y >= FLOOR_TOP - 4 && pointer.y <= FLOOR_BOTTOM) {
      const hero = this.actors.find((a) => a.isHero);
      if (hero) {
        hero.targetX = Phaser.Math.Clamp(pointer.x, HERO_MIN_X, HERO_MAX_X);
        hero.targetY = Phaser.Math.Clamp(pointer.y, HERO_MIN_Y, HERO_MAX_Y);
      }
    }
  }

  private onScenePointerMove(pointer: Phaser.Input.Pointer): void {
    const node = this.draggingNode;
    if (!node || !pointer.isDown) return;

    if (!this.didDragMove && Math.hypot(pointer.x - this.dragStartX, pointer.y - this.dragStartY) >= 2) {
      this.didDragMove = true;
    }
    if (!this.didDragMove) return;

    const clamped = clampFurniturePosition(
      node.id,
      pointer.x + this.dragOffsetX,
      pointer.y + this.dragOffsetY,
    );
    node.x = clamped.x;
    node.y = clamped.y;
    node.container
      .setPosition(node.x, node.y)
      .setDepth(node.def.placement === 'wall' ? 32 : Math.round(node.y));
    this.refreshSelectionHighlights();
  }

  private onScenePointerUp(): void {
    const node = this.draggingNode;
    if (!node) return;
    this.draggingNode = null;

    if (this.didDragMove) {
      store.moveCottageFurniture(node.id, node.x, node.y);
      sound.woodPlace();
      this.tweens.killTweensOf(node.container);
      node.container.setScale(1.06, 0.94);
      this.tweens.add({
        targets: node.container,
        scaleX: 1,
        scaleY: 1,
        duration: 160,
        ease: 'Back.Out',
      });
      spawnParticleBurst(
        this,
        node.x,
        node.y - (node.def.placement === 'wall' ? 0 : 4),
        2,
        4,
        0xffe79e,
        14,
        420,
      );
      this.assignCatPerches(false);
    }
    this.didDragMove = false;
    this.refreshSelectionHighlights();
  }

  // ---------------------------------------------------------------------------
  // Mobile Portrait Deck Bridge
  // ---------------------------------------------------------------------------

  private bindMobileBridge(): void {
    const lang = store.state.settings.lang;
    this.unsubPortrait = mobileBridge.onPortraitChange(() => {
      if (!this.sys.isActive()) return;
      this.syncHudPortraitVisibility();
    });

    mobileBridge.setScene(
      'CottageScene',
      {
        onAction: () => {
          sound.unlock();
          this.petNearestCat();
        },
        onOpenModal: () => {
          sound.unlock();
          this.openDecorDrawer(this.decorTab, this.decorPage);
        },
        onOpenMenu: () => {
          sound.unlock();
          if (this.decorOpen) this.closeDecorDrawer();
          else this.openDecorDrawer(this.decorTab, this.decorPage);
        },
        onOpenMap: () => {
          sound.unlock();
          transitionToScene(this, 'GardenScene', { zone: 'cottage', openMap: true }, 'bayer');
        },
        onCloseOverlay: () => {
          sound.unlock();
          this.closeAllOverlays();
        },
        onTogglePhoto: () => {
          sound.unlock();
          this.setPhotoMode(!this.photoModeActive);
        },
        onToggleLang: () => {
          sound.unlock();
          const cur = store.state.settings.lang;
          store.updateSettings({ lang: cur === 'en' ? 'vi' : 'en' });
          this.scene.restart({
            openDecor: this.decorOpen,
            tab: this.decorTab,
          } satisfies CottageSceneData);
        },
        onGoScene: (sceneKey, payload) => {
          sound.unlock();
          if (sceneKey === 'GardenScene') sound.doorChime();
          transitionToScene(this, sceneKey, payload ?? {}, 'bayer');
        },
      },
      {
        lang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        totalCats: CAT_BREEDS.length,
        zoneLabel: t(lang, 'zoneCottage'),
        actionLabel: t(lang, 'petAction'),
        modalOpen: false,
        modalKind: null,
        menuOpen: false,
        mapOpen: false,
        photoMode: false,
        forceFit: false,
        focusNormX: 0.5,
      },
    );

    this.pushMobileSnapshot(true);
    this.syncHudPortraitVisibility();
  }

  private pushMobileSnapshot(includeFocus = false): void {
    const lang = store.state.settings.lang;
    const seasonDef = SEASON_MAP[this.getSeason()];
    const hero = this.actors.find((a) => a.isHero);
    const focusNormX = hero ? Phaser.Math.Clamp(hero.x / VIEW_W, 0.14, 0.86) : 0.5;
    if (includeFocus) this.lastFocusNormX = focusNormX;

    mobileBridge.updateHud({
      lang,
      coins: store.state.coins,
      fishCount: totalBagFishCount(store.state),
      ownedCats: store.state.ownedCats.length,
      totalCats: CAT_BREEDS.length,
      zoneLabel: t(lang, 'zoneCottage'),
      seasonLabel: t(lang, seasonDef.i18nKey),
      weatherLabel: getWeatherLabel(this.getWeather(), lang).toUpperCase(),
      moodLabel: this.getMoodLabel(lang),
      actionLabel: t(lang, 'petAction'),
      modalOpen: this.decorOpen,
      modalKind: this.decorOpen ? 'decor' : null,
      menuOpen: false,
      mapOpen: false,
      photoMode: this.photoModeActive,
      forceFit: this.decorOpen || this.photoModeActive,
      ...(includeFocus ? { focusNormX } : {}),
    });
  }

  // ---------------------------------------------------------------------------
  // Debug / Visual Verification Hooks
  // ---------------------------------------------------------------------------

  private exposeDebugHooks(): void {
    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, data?: object) => {
        this.scene.start(sceneKey, data);
      },
      openDecor: (tab: DecorTab = 'furniture', page = 0) => {
        this.openDecorDrawer(tab, page);
      },
      closeOverlays: () => {
        this.closeAllOverlays();
      },
      demoFullRoom: () => {
        // In-memory showcase room setup (does NOT overwrite persisted save!)
        const c = store.state.cottage;
        if (!c.ownedWallpapers.includes('sage_botanical')) c.ownedWallpapers.push('sage_botanical');
        c.wallpaper = 'sage_botanical';
        if (!c.ownedRugs.includes('koi_teal')) c.ownedRugs.push('koi_teal');
        c.rug = 'koi_teal';

        const showcase: PlacedFurniture[] = [
          { id: 'polaroid_wall', x: 124, y: 68 },
          { id: 'fish_plaque', x: 358, y: 68 },
          { id: 'fireplace', x: 82, y: 148 },
          { id: 'bookshelf', x: 146, y: 144 },
          { id: 'floor_lamp', x: 194, y: 146 },
          { id: 'aquarium', x: 318, y: 148 },
          { id: 'cat_tree', x: 394, y: 154 },
          { id: 'monstera', x: 56, y: 198 },
          { id: 'kotatsu', x: 240, y: 188 },
          { id: 'nap_basket', x: 332, y: 206 },
          { id: 'tea_stove', x: 416, y: 202 },
        ];
        c.placedFurniture = [];
        for (const item of showcase) {
          if (!c.ownedFurniture.includes(item.id)) c.ownedFurniture.push(item.id);
          const pos = clampFurniturePosition(item.id, item.x, item.y);
          c.placedFurniture.push({ id: item.id, x: pos.x, y: pos.y });
        }

        // Ensure hero stands cleanly left of kotatsu for clear silhouette
        this.dismissDragHint();
        this.redrawSurfaces();
        this.rebuildFurnitureNodes();
        this.rebuildCats();
        const hero = this.actors.find((a) => a.isHero);
        if (hero) {
          hero.x = 178;
          hero.y = 200;
          hero.facingRight = true;
          hero.rig.setFacing(true);
          hero.rig.container.setPosition(178, 200).setDepth(200);
          hero.hit.setPosition(178, 186).setDepth(201);
        }
        this.drawAllPropFx(this.elapsedSec);
        this.refreshHudLabels();
        this.pushMobileSnapshot(true);
        if (this.decorOpen) this.renderDecorBody();
      },
      photoMode: (on: boolean) => {
        this.setPhotoMode(Boolean(on));
      },
      setLang: (lang: Lang) => {
        store.updateSettings({ lang });
        this.scene.restart({
          openDecor: this.decorOpen,
          tab: this.decorTab,
        } satisfies CottageSceneData);
      },
      setSeason: (s: SeasonId) => {
        if (!isValidSeason(s)) return;
        store.setSeason(s);
        this.drawAnimatedWindow(this.elapsedSec);
      },
      setWeather: (w: WeatherKind) => {
        store.updateSettings({ weather: w });
        sound.setRainAmbience(w === 'drizzle');
        this.drawAnimatedWindow(this.elapsedSec);
      },
      setMood: (m: AtmosphereMood) => {
        store.updateSettings({ skyMood: m });
        this.syncAtmosphere();
        this.syncWindowSkyTexture();
        this.drawAnimatedWindow(this.elapsedSec);
      },
      spawnDemoCats: () => {
        // Optional helper if QA wants to see extra cats napping on perches in a fresh save
        const sample: CatBreedId[] = ['sesame', 'matcha', 'sakura'];
        for (const id of sample) {
          if (!store.state.ownedCats.includes(id)) store.state.ownedCats.push(id);
          if (!store.state.cats[id]) {
            const breed = CAT_BREED_MAP[id];
            store.state.cats[id] = {
              breedId: id,
              level: 1,
              xp: 0,
              bond: 12,
              mood: 90,
              hatId: breed.defaultHat,
              weaponId: breed.defaultWeapon,
              trailId: 'none',
            };
          }
        }
        this.rebuildCats();
        this.pushMobileSnapshot(true);
      },
      state: () => ({
        cozyScore: computeCottageCozyScore(store.state.cottage),
        placedCount: store.state.cottage.placedFurniture.length,
        decorOpen: this.decorOpen,
        decorTab: this.decorTab,
        decorPage: this.decorPage,
        photoMode: this.photoModeActive,
        visits: store.state.cottage.visits,
        wallpaper: store.state.cottage.wallpaper,
        flooring: store.state.cottage.flooring,
        rug: store.state.cottage.rug,
        catCount: this.actors.length,
      }),
    };
  }

  // ---------------------------------------------------------------------------
  // Clean Shutdown & Teardown
  // ---------------------------------------------------------------------------

  private cleanup(): void {
    this.unsubStore?.();
    this.unsubStore = null;
    this.unsubPortrait?.();
    this.unsubPortrait = null;

    const kb = this.input?.keyboard;
    if (kb) {
      kb.off('keydown-ESC', this.onKeyEsc, this);
      kb.off('keydown-P', this.onKeyPhoto, this);
      kb.off('keydown-F', this.onKeyFlip, this);
      kb.off('keydown-SPACE', this.onKeyPet, this);
      kb.off('keydown-E', this.onKeyPet, this);
      kb.off('keydown-B', this.onKeyDecor, this);
    }

    if (this.input) {
      this.input.off('pointerdown', this.onScenePointerDown, this);
      this.input.off('pointermove', this.onScenePointerMove, this);
      this.input.off('pointerup', this.onScenePointerUp, this);
      this.input.off('pointerupoutside', this.onScenePointerUp, this);
    }

    this.draggingNode = null;
    this.selectedFurnId = null;
    this.decorOpen = false;
    this.photoModeActive = false;
    this.decorRoot = null;
    this.decorBody = null;
    this.decorHeaderTxt = null;
    this.decorCoinTxt = null;
    this.decorFlavorTxt = null;
    this.decorPageRow = null;
    this.decorPageTxt = null;
    this.photoOverlay = null;
    this.windowSkyImg = null;
    this.windowSkyMood = null;
    this.atmosphereFx = null;
    this.hudNodes = [];
    this.propNodes.clear();
    this.actors = [];
  }
}
