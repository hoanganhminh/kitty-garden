import Phaser from 'phaser';
import { CAT_BREEDS, CAT_BREED_MAP, pickCatBark, type CatBarkContext, type CatBreedId } from '../data/cats.ts';
import { TRAIL_MAP } from '../data/cosmetics.ts';
import { DECOR_MAP, type DecorId } from '../data/decor.ts';
import { t } from '../data/i18n.ts';
import { sound } from '../audio/SoundEngine.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { attachAtmospherePostFX, updateAtmosphereUniforms, type CozyAtmospherePostFX } from '../fx/PixelShaders.ts';
import { playSceneEnterTransition, transitionToScene, type TransitionStyle } from '../fx/PixelTransition.ts';
import { WeatherLayer } from '../fx/WeatherLayer.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { BOAT_SKIN_MAP } from '../systems/regattaSim.ts';
import {
  GARDEN_ZONES,
  SANCTUARY_H,
  SANCTUARY_W,
  VIEW_H,
  VIEW_W,
  ZOOM_LEVELS,
  canTriggerInteract,
  computeDeadzoneFollow,
  computeZoomScroll,
  getZoneAtPoint,
  nextGardenZone,
  nextZoomLevel,
  stepZoomByWheel,
  type GardenZoneId,
} from '../systems/cameraZoom.ts';
import {
  DECOR_MAX_X,
  DECOR_MAX_Y,
  DECOR_MIN_X,
  DECOR_MIN_Y,
  totalBagFishCount,
} from '../systems/gameState.ts';
import { createGrassTuft, stepGrassTufts, type GrassPusher, type GrassTuftState } from '../systems/grassPhysics.ts';
import { spawnGrassSecret, stepGrassSecrets, tryCollectGrassSecret, type GrassSecret } from '../systems/grassSecrets.ts';
import { FESTIVAL_MAP, FESTIVAL_PROP_FRAME, type FestivalId } from '../systems/festivals.ts';
import { gamepadPoller } from '../systems/gamepadInput.ts';
import { getKittenFrame, type KittenCoatId } from '../systems/kittenTraits.ts';
import { areBondedPair } from '../systems/pairBonds.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { SEASON_MAP, isValidSeason, type SeasonId } from '../systems/seasons.ts';
import { store } from '../systems/store.ts';
import {
  computePinchZoomTarget,
  detectCoarsePointer,
  shouldShowTouchControls,
  type TouchMode,
} from '../systems/touchInput.ts';
import { getWeatherLabel, getWeatherMist, getWeatherWindMultiplier, type WeatherKind } from '../systems/weather.ts';
import { projectWorldToMap } from '../systems/worldMap.ts';
import { ArenaPrestigeModalController, type ArenaTab } from '../ui/ArenaPrestigeModal.ts';
import { MapModalController, type MapTab } from '../ui/MapModal.ts';
import { MenuDrawerController, type MenuModalKind } from '../ui/MenuDrawer.ts';
import { ModalController, type ModalKind } from '../ui/Modals.ts';
import { NurseryModalController, type NurseryTab } from '../ui/NurseryModal.ts';
import { PhotoStudioController } from '../ui/PhotoStudio.ts';
import { TouchControls } from '../ui/TouchControls.ts';
import {
  bindAchievementToast,
  createCatRig,
  drawWoodPanel,
  fitPixelText,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
  sanitizePixelText,
  setAchievementToastsVisible,
  type CatAvatarRig,
} from '../ui/PixelUi.ts';

interface GardenCatActor {
  breedId: CatBreedId;
  rig: CatAvatarRig;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number | null;
  targetY: number | null;
  aiTimer: number;
  sleeping: boolean;
  animTimer: number;
  trailTimer: number;
  facingRight: boolean;
  isHero: boolean;
  emoteImg: Phaser.GameObjects.Image;
  emoteTimer: number;
  idleEmoteCd: number;
  idlePose: 'none' | 'stretch' | 'twitch' | 'knead';
  idlePoseT: number;
  idlePoseDur: number;
  idlePoseCd: number;
  idleBlinkT: number;
  idleBlinkCd: number;
  barkCd: number;
  lastBark?: string;
  hopPhase: number;
  zzzTxt: Phaser.GameObjects.BitmapText;
}

interface PlacedDecorNode {
  id: DecorId;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  glow?: Phaser.GameObjects.Arc;
  glowOff?: boolean;
  fxTimer: number;
  x: number;
  y: number;
}

interface WildlifeCritter {
  kind: 'butterfly' | 'dragonfly' | 'frog' | 'duck' | 'duckling' | 'crab' | 'squirrel' | 'bee';
  sheet: 'critters_sheet' | 'critters_extra';
  rowStride: number; // 6 for critters_sheet, 4 for critters_extra
  col: number;
  img: Phaser.GameObjects.Image;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  phase: number;
  speed: number;
  animRate: number;
  orbitRx: number;
  orbitRy: number;
  rippleTimer: number;
  zipTimer: number;
  targetX: number;
  targetY: number;
  followCritter?: WildlifeCritter;
  ttl?: number; // temporary bonus butterfly flushed from a bush
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  maxR: number;
  age: number;
  life: number;
  color: number;
  alpha: number;
}

const MAILBOX_POSTCARDS: readonly { en: string; vi: string; color: string }[] = [
  {
    en: 'Biscuit: "Grilling fresh sardines at dusk!"',
    vi: 'Ông Biscuit: "Chiều nay nướng cá mòi giòn nhé!"',
    color: '#ffe48f',
  },
  {
    en: 'Sesame: "Found a very round pebble. 10/10."',
    vi: 'Mè Đen: "Nhặt được viên sỏi tròn xoe. 10 điểm!"',
    color: '#d8e8ff',
  },
  {
    en: 'Matcha: "Napping by the moss. Do not wake."',
    vi: 'Matcha: "Đang ngủ trưa bãi rêu. Cấm làm phiền."',
    color: '#b8f2b8',
  },
  {
    en: 'Baron Crow: "CAW! Keep polishing my crown!"',
    vi: 'Nam Tước Quạ: "QUẠ! Lau bóng vương miện đi!"',
    color: '#ffb8c8',
  },
];

interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
}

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
const CAMPFIRE_X = 598;
const CAMPFIRE_Y = 406;
const BRIDGE_X = 735;
const BRIDGE_Y = 166;
const ARCH_X = 576;
const ARCH_Y = 152;
const GROUND_ORIGIN_64 = 60 / 64;

export class GardenScene extends Phaser.Scene {
  private grassTufts: GrassTuftState[] = [];
  private grassSprites: Phaser.GameObjects.Image[] = [];
  private actors: GardenCatActor[] = [];
  private pondWaterGfx!: Phaser.GameObjects.Graphics;
  private ripples: Ripple[] = [];
  private rippleTimer = 0.8;
  private lilyPads: { img: Phaser.GameObjects.Image; baseY: number; phase: number }[] = [];
  private pondFoams: { img: Phaser.GameObjects.Image; baseY: number; phase: number }[] = [];
  private cattails: { img: Phaser.GameObjects.Image; phase: number }[] = [];
  private leaves: { img: Phaser.GameObjects.Image; vx: number; vy: number; phase: number }[] = [];
  private seasonFlakes: { img: Phaser.GameObjects.Image; vx: number; vy: number; phase: number; baseAlpha: number }[] = [];
  private fireflies: { gfx: Phaser.GameObjects.Rectangle; baseX: number; baseY: number; phase: number }[] = [];
  private groundImg?: Phaser.GameObjects.Image;
  private seasonOverlay?: Phaser.GameObjects.Rectangle;
  private appliedSeason: SeasonId = 'summer';
  private moodOverlay!: Phaser.GameObjects.Rectangle;
  private atmoFx: CozyAtmospherePostFX | null = null;
  private weatherLayer!: WeatherLayer;
  private koiLeapTimer = 3.2;
  private decorNodes: PlacedDecorNode[] = [];
  private grassSecrets: GrassSecret[] = [];
  private secretGfx!: Phaser.GameObjects.Graphics;
  private secretSpawnTimer = 2.5;
  private nextSecretId = 1;
  private modals!: ModalController;
  private mapModal!: MapModalController;
  private menuDrawer!: MenuDrawerController;
  private portraitMenuOpen = false;
  private lastSelectedCatId: CatBreedId | null = null;
  private minimapGfx: Phaser.GameObjects.Graphics | null = null;
  private sunbeamGfx: Phaser.GameObjects.Graphics | null = null;
  private seasonAccentGfx: Phaser.GameObjects.Graphics | null = null;
  private seasonAccentDrawn: SeasonId | null = null;
  private hintFadeT = 4.5;
  private mobileSyncT = 0;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<string, Phaser.Input.Keyboard.Key>;
  private coinTxt!: Phaser.GameObjects.BitmapText;
  private fishTxt!: Phaser.GameObjects.BitmapText;
  private squadTxt!: Phaser.GameObjects.BitmapText;
  private hintTxt: Phaser.GameObjects.BitmapText | null = null;
  private hintRibbon: Phaser.GameObjects.Graphics | null = null;
  private weatherBtnTxt: Phaser.GameObjects.BitmapText | null = null;
  private moodBtnTxt: Phaser.GameObjects.BitmapText | null = null;
  private zoomBtnTxt!: Phaser.GameObjects.BitmapText;
  private zoneBtn: Phaser.GameObjects.Container | null = null;
  private zoneBtnTxt!: Phaser.GameObjects.BitmapText;
  private currentZone: GardenZoneId = 'meadow';
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private cottageImg: Phaser.GameObjects.Image | null = null;
  private cottageGlowGfx: Phaser.GameObjects.Graphics | null = null;
  private cottageLitOverride: boolean | null = null;
  private lastActiveMood: 'day' | 'sunset' | 'night' = 'sunset';
  private sanctuaryFxGfx!: Phaser.GameObjects.Graphics;
  private campfireGfx!: Phaser.GameObjects.Graphics;
  private smokePuffs: SmokePuff[] = [];
  private smokeTimer = 0.25;
  private campEmberTimer = 0.2;
  private coveFishShadows: { angle: number; rx: number; ry: number; speed: number; color: number }[] = [];
  private brookPetals: { y: number; offX: number; speed: number; phase: number; color: number }[] = [];
  private swayTrees: { img: Phaser.GameObjects.Image; phase: number; amp: number }[] = [];
  private zoomLevel = 1;
  private targetZoom = 1;
  private camFocusX = 240;
  private camFocusY = 135;
  private followGoalX = 240;
  private followGoalY = 135;
  private panGoalX = 240;
  private panGoalY = 135;
  private panOverride = false;
  private panPointerId: number | null = null;
  private panStartScreenX = 0;
  private panStartScreenY = 0;
  private panStartFocusX = 240;
  private panStartFocusY = 135;
  private panDidDrag = false;
  private draggingDecor = false;
  private pinchStartDist: number | null = null;
  private pinchStartZoom = 1;
  private touchControls!: TouchControls;
  private capturedTouchPointers = new Set<number>();
  private isTouchDevice = false;
  private lastInputWasKeyboard = false;
  private interactiveProps: { x: number; y: number; trigger: () => void }[] = [];
  private propCooldowns = new Map<string, number>();
  private mailboxIdx = 0;
  private critters: WildlifeCritter[] = [];
  private hudLayer: (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible)[] = [];
  private photoModeActive = false;
  private photoStudio!: PhotoStudioController;
  private petMeTag: Phaser.GameObjects.Container | null = null;
  private activeBark: {
    actor: GardenCatActor;
    box: Phaser.GameObjects.Container;
    halfW: number;
    timeLeft: number;
    duration: number;
  } | null = null;
  private globalBarkCd = 4.5;
  private pairBondScanCd = 1.2;
  private pairHeartSprites: Phaser.GameObjects.Image[] = [];
  private nurseryModal!: NurseryModalController;
  private arenaModal!: ArenaPrestigeModalController;
  private kittenActors: Array<{
    id: string;
    coat: KittenCoatId;
    mentorCatId: string;
    img: Phaser.GameObjects.Image;
    shadow: Phaser.GameObjects.Ellipse;
    x: number;
    y: number;
    vx: number;
    vy: number;
    mode: 'idle' | 'follow' | 'pounce' | 'nap';
    timer: number;
    animPhase: number;
    facingRight: boolean;
  }> = [];
  private milkBowlImg: Phaser.GameObjects.Image | null = null;
  private festivalGfx: Phaser.GameObjects.Graphics | null = null;
  private festivalGlaze: Phaser.GameObjects.Rectangle | null = null;
  private festivalProps: Phaser.GameObjects.Image[] = [];
  private skyLanterns: Array<{ img: Phaser.GameObjects.Image; x: number; y: number; speed: number; phase: number; scale: number }> = [];
  private pondFishShadows: { angle: number; rx: number; ry: number; speed: number; color: number }[] = [];
  private unsubStore?: () => void;

  constructor() {
    super('GardenScene');
  }

  create(data?: {
    __transStyle?: TransitionStyle;
    openModal?: ModalKind;
    zone?: GardenZoneId;
    openMap?: boolean;
  }): void {
    platform.setPresence('Cozy Woodland Garden');
    playSceneEnterTransition(this, data?.__transStyle ?? 'iris', 260);
    sound.playBgm('garden');
    this.input.once('pointerdown', () => {
      sound.unlock();
      sound.playBgm('garden');
    });

    this.grassTufts = [];
    this.grassSprites = [];
    this.actors = [];
    this.ripples = [];
    this.lilyPads = [];
    this.pondFoams = [];
    this.cattails = [];
    this.leaves = [];
    this.seasonFlakes = [];
    this.fireflies = [];
    this.decorNodes = [];
    this.grassSecrets = [];
    this.critters = [];
    this.interactiveProps = [];
    this.propCooldowns.clear();
    this.cottageImg = null;
    this.cottageGlowGfx = null;
    this.cottageLitOverride = null;
    this.lastActiveMood = store.state.settings.skyMood === 'auto' ? 'sunset' : store.state.settings.skyMood;
    this.smokePuffs = [];
    this.smokeTimer = 0.2;
    this.campEmberTimer = 0.2;
    this.coveFishShadows = [];
    this.brookPetals = Array.from({ length: 6 }, (_, i) => ({
      y: 20 + i * 38,
      offX: ((i % 3) - 1) * 7,
      speed: 7 + (i % 3) * 2.5,
      phase: i * 1.3,
      color: i % 2 === 0 ? 0xffc6dc : 0xffe2ee,
    }));
    this.swayTrees = [];
    this.activeBark = null;
    this.globalBarkCd = 4.5;
    this.pairBondScanCd = 1.2;
    this.pairHeartSprites = [];
    this.kittenActors = [];
    this.milkBowlImg = null;
    this.festivalProps = [];
    this.skyLanterns = [];
    this.festivalGfx = this.add.graphics().setDepth(640);
    this.festivalGlaze = this.add
      .rectangle(SANCTUARY_W / 2, SANCTUARY_H / 2, SANCTUARY_W, SANCTUARY_H, 0x000000, 0)
      .setDepth(836);
    this.zoneBtn = null;
    this.currentZone = 'meadow';
    this.zoomLevel = 1;
    this.targetZoom = 1;
    this.camFocusX = 240;
    this.camFocusY = 135;
    this.followGoalX = 240;
    this.followGoalY = 135;
    this.panGoalX = 240;
    this.panGoalY = 135;
    this.panOverride = false;
    this.panPointerId = null;
    this.panDidDrag = false;
    this.draggingDecor = false;
    this.pinchStartDist = null;
    this.pinchStartZoom = 1;
    this.isTouchDevice = detectCoarsePointer();
    this.lastInputWasKeyboard = false;
    this.capturedTouchPointers.clear();
    this.hudLayer = [];
    this.input.mouse?.disableContextMenu();
    this.photoModeActive = false;
    this.portraitMenuOpen = false;
    this.lastSelectedCatId = null;
    this.petMeTag = null;
    this.secretSpawnTimer = 1.8;

    this.buildMeadowBackground();
    this.seasonAccentGfx = this.add.graphics().setDepth(8);
    this.seasonAccentDrawn = null;
    this.pondWaterGfx = this.add.graphics().setDepth(4);
    this.buildPondDecals();
    this.buildTallGrassPatches();
    this.secretGfx = this.add.graphics().setDepth(560);
    // Seed 2 inviting golden glints (one inside NW tall grass, one across the sanctuary!)
    const firstSecret = spawnGrassSecret(this.nextSecretId++, this.grassTufts, this.grassSecrets);
    if (firstSecret) this.grassSecrets.push(firstSecret);
    const secondSecret = spawnGrassSecret(this.nextSecretId++, this.grassTufts, this.grassSecrets);
    if (secondSecret) this.grassSecrets.push(secondSecret);
    this.buildEnvironmentProps();
    this.buildSanctuaryExpansionProps();
    this.campfireGfx = this.add.graphics().setDepth(CAMPFIRE_Y + 1);
    this.sanctuaryFxGfx = this.add.graphics().setDepth(650);
    this.buildWildlifeCritters();
    this.syncDecorNodes();
    this.syncCatActors();
    this.buildAtmosphere();
    this.sunbeamGfx = this.add.graphics().setDepth(690).setScrollFactor(0);
    this.hintFadeT = 4.2;
    this.mobileSyncT = 0;
    this.buildHud();

    // Virtual mobile joystick & contextual PET ♥ action (depth 940 -> rendered on un-zoomed uiCam!)
    this.touchControls = new TouchControls(this, {
      x: 34,
      y: 204,
      radius: 17,
      depth: 940,
      actionLabel: t(store.state.settings.lang, 'petAction'),
      actionX: 444,
      actionY: 204,
      actionFill: 0x8f3f5e,
      onAction: () => this.triggerNearestInteraction(),
    });
    this.syncTouchControlsVisibility();

    // Dedicated 1:1 un-zoomed UI camera so HUD, modals, Polaroid & toasts stay razor crisp!
    // NOTE: Do NOT call `cameras.main.setBounds` so `computeZoomScroll` controls exact negative edge scrolls at 1.5x/2x zoom!
    this.cameras.main.setRoundPixels(true);
    this.uiCam = this.cameras.add(0, 0, VIEW_W, VIEW_H, false, 'garden_ui').setRoundPixels(true);
    this.input.addPointer(1); // enable 2-finger mobile pinch zoom
    this.syncCameraLayers();
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.syncCameraLayers, this);

    this.modals = new ModalController(this, () => {
      this.syncDecorNodes();
      this.syncCatActors();
      this.refreshHud();
      this.updateSkyTint(this.time.now / 1000);
      this.syncTouchControlsVisibility();
      this.syncCameraLayers();
      this.pushMobileSnapshot();
    });

    this.mapModal = new MapModalController(this, {
      getSanctuaryLive: () => {
        const hero = this.actors.find((a) => a.isHero) ?? this.actors[0];
        return {
          heroX: hero?.x ?? 240,
          heroY: hero?.y ?? 135,
          cats: this.actors
            .filter((a) => !a.isHero)
            .map((a) => ({ x: a.x, y: a.y, breedId: a.breedId })),
          placedDecor: store.state.placedDecor.map((d) => ({ x: d.x, y: d.y })),
          camScrollX: this.cameras.main.scrollX,
          camScrollY: this.cameras.main.scrollY,
          camZoom: this.zoomLevel,
        };
      },
      onWarpSanctuary: (wx, wy) => {
        const safe = this.findSafeWalkablePoint(wx, wy, 6, 4);
        const hero = this.actors.find((a) => a.isHero) ?? this.actors[0];
        if (hero) {
          hero.x = safe.x;
          hero.y = safe.y;
          hero.targetX = null;
          hero.targetY = null;
          hero.sleeping = false;
          hero.vx = 0;
          hero.vy = 0;
          hero.rig.container.setPosition(Math.round(hero.x), Math.round(hero.y)).setDepth(Math.round(hero.y));
          spawnParticleBurst(this, hero.x, hero.y - 6, 2, 7, 0xffe478, 22, Math.round(hero.y) + 8);
        }
        this.panOverride = false;
        this.followGoalX = safe.x;
        this.followGoalY = safe.y;
        this.camFocusX = safe.x;
        this.camFocusY = safe.y;
        this.updateZoneBadge(getZoneAtPoint(safe.x, safe.y));
        this.applyZoom(this.targetZoom, true);
        this.hintFadeT = 0;
        sound.uiClick();
      },
      onGoStage: (stageIdx, opts) => {
        transitionToScene(this, 'BattleScene', { stageIdx, endless: Boolean(opts?.endless), bossRush: Boolean(opts?.bossRush) }, 'bayer');
      },
      onGoFishing: (spotId) => {
        store.setSpot(spotId);
        transitionToScene(this, 'FishingScene', {}, 'bayer');
      },
      onMount: () => this.syncCameraLayers(),
      onClose: () => {
        this.syncTouchControlsVisibility();
        this.syncZonePillVisibility();
        this.pushMobileSnapshot();
      },
    });

    this.menuDrawer = new MenuDrawerController(this, {
      onGoScene: (sceneKey, payload) => transitionToScene(this, sceneKey, payload ?? {}, sceneKey === 'FireflyScene' || sceneKey === 'LilyHopScene' ? 'iris' : 'bayer'),
      onOpenMap: (tab = 'sanctuary') => this.openMapOverlay(tab),
      onOpenModal: (kind: MenuModalKind) => {
        if (kind === 'nursery' || kind === 'festivals') {
          this.openNurseryOverlay(kind === 'festivals' ? 'festivals' : 'kittens');
        } else if (kind === 'arena' || kind === 'prestige') {
          this.openArenaOverlay(kind === 'prestige' ? 'prestige' : 'arena');
        } else {
          this.openExclusiveModal(kind);
        }
      },
      onOpenPhotoMode: () => this.setPhotoMode(true),
      onAtmosphereChanged: () => {
        this.seasonAccentDrawn = null;
        this.refreshHud();
        this.updateSkyTint(this.time.now / 1000);
        this.pushMobileSnapshot();
      },
      onLangChanged: () => {
        this.scene.restart();
      },
      onMount: () => this.syncCameraLayers(),
      onClose: () => {
        this.syncTouchControlsVisibility();
        this.syncZonePillVisibility();
        this.pushMobileSnapshot();
      },
    });

    this.nurseryModal = new NurseryModalController(this, {
      onChanged: () => {
        this.syncKittenActors();
        this.rebuildFestivalLayer();
        this.refreshHud();
        this.pushMobileSnapshot();
      },
      onMount: () => this.syncCameraLayers(),
      onStateChange: () => {
        this.syncTouchControlsVisibility();
        this.syncZonePillVisibility();
        this.pushMobileSnapshot();
      },
    });

    this.arenaModal = new ArenaPrestigeModalController(this, {
      onLaunchWeekly: (spec) => {
        const stageIdx = Math.max(0, Math.min(29, (spec.chapter - 1) * 3 + 2));
        transitionToScene(this, 'BattleScene', { stageIdx, weeklyWeekKey: spec.weekKey }, 'iris');
      },
      onMount: () => this.syncCameraLayers(),
      onStateChange: () => {
        this.syncTouchControlsVisibility();
        this.syncZonePillVisibility();
        this.pushMobileSnapshot();
      },
    });

    this.syncKittenActors();
    this.rebuildFestivalLayer();

    this.photoStudio = new PhotoStudioController(this, {
      sceneKind: 'garden',
      getZoneLabel: () => {
        const z = GARDEN_ZONES.find((gz) => gz.id === this.currentZone) ?? GARDEN_ZONES[0];
        return t(store.state.settings.lang, z.i18nKey);
      },
      getMetaStamp: () => {
        const lang = store.state.settings.lang;
        const seasonId: SeasonId = isValidSeason(store.state.settings.season)
          ? store.state.settings.season
          : 'summer';
        const sPart = seasonId !== 'summer' ? `${t(lang, SEASON_MAP[seasonId].i18nKey)} • ` : '';
        return `${sPart}${this.getMoodLabel(lang)} • ${getWeatherLabel(store.state.settings.weather, lang).toUpperCase()}`;
      },
      onMount: () => this.syncCameraLayers(),
      onExit: () => this.setPhotoMode(false),
    });

    const syncPortraitChrome = (portrait: boolean) => {
      if (portrait && this.menuDrawer?.isOpen()) {
        this.portraitMenuOpen = true;
        this.menuDrawer.close();
      } else if (!portrait) {
        this.portraitMenuOpen = false;
      }
      this.syncHudPortraitVisibility();
      this.syncTouchControlsVisibility();
      this.syncZonePillVisibility();
      this.pushMobileSnapshot();
    };
    const unsubPortrait = mobileBridge.onPortraitChange(syncPortraitChrome);
    const unsubCluster = mobileBridge.onLandscapeClusterChange(() => {
      this.syncTouchControlsVisibility();
    });

    mobileBridge.setScene(
      'GardenScene',
      {
        onAction: () => {
          sound.unlock();
          this.hintFadeT = 0;
          this.triggerNearestInteraction();
        },
        onOpenMap: (tab = 'sanctuary') => {
          sound.unlock();
          this.openMapOverlay(tab);
        },
        onOpenMenu: () => {
          sound.unlock();
          if (mobileBridge.isPortraitActive()) {
            const next = !this.portraitMenuOpen;
            this.closeAllOverlays();
            this.portraitMenuOpen = next;
            this.syncTouchControlsVisibility();
            this.syncZonePillVisibility();
            this.pushMobileSnapshot();
            return;
          }
          if (this.menuDrawer.isOpen()) {
            this.menuDrawer.close();
          } else {
            this.closeAllOverlays();
            this.menuDrawer.open();
            this.syncCameraLayers();
          }
          this.syncTouchControlsVisibility();
          this.pushMobileSnapshot();
        },
        onOpenModal: (kind) => {
          sound.unlock();
          if (kind === 'nursery' || kind === 'festivals') {
            this.openNurseryOverlay(kind === 'festivals' ? 'festivals' : 'kittens');
            return;
          }
          if (kind === 'arena' || kind === 'prestige') {
            this.openArenaOverlay(kind === 'prestige' ? 'prestige' : 'arena');
            return;
          }
          this.openExclusiveModal(kind);
        },
        onCloseOverlay: () => {
          sound.unlock();
          if (this.photoModeActive) this.setPhotoMode(false);
          this.closeAllOverlays();
          this.syncTouchControlsVisibility();
          this.syncZonePillVisibility();
          this.pushMobileSnapshot();
        },
        onToggleZoom: () => {
          sound.unlock();
          this.applyZoom(nextZoomLevel(this.targetZoom));
          this.pushMobileSnapshot();
        },
        onTogglePhoto: () => {
          sound.unlock();
          this.setPhotoMode(!this.photoModeActive);
        },
        onToggleLang: () => {
          sound.unlock();
          const cur = store.state.settings.lang;
          store.updateSettings({ lang: cur === 'en' ? 'vi' : 'en' });
          this.scene.restart();
        },
        onGoScene: (sceneKey, payload) => {
          sound.unlock();
          transitionToScene(this, sceneKey, payload ?? {}, 'bayer');
        },
      },
      {
        lang: store.state.settings.lang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        totalCats: CAT_BREEDS.length,
        forceFit: false,
      },
    );
    this.syncHudPortraitVisibility();
    this.pushMobileSnapshot();

    this.unsubStore = store.subscribe(() => {
      if (!this.sys.isActive()) return;
      const owned = store.state.ownedCats;
      const actorMismatch =
        this.actors.length !== owned.length ||
        this.lastSelectedCatId !== store.state.selectedCatId ||
        owned.some((id) => !this.actors.some((a) => a.breedId === id));
      if (actorMismatch) {
        this.syncCatActors();
        this.syncCameraLayers();
      }
      this.refreshHud();
      this.pushMobileSnapshot();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubPortrait();
      unsubCluster();
      this.unsubStore?.();
      this.mapModal?.destroy();
      this.menuDrawer?.destroy();
      this.nurseryModal?.destroy();
      this.arenaModal?.destroy();
      this.photoStudio?.destroy();
      this.clearActiveBark();
      this.pairHeartSprites = [];
      this.kittenActors = [];
      this.milkBowlImg = null;
      this.festivalProps = [];
      this.skyLanterns = [];
      this.festivalGfx = null;
      this.festivalGlaze = null;
      this.touchControls?.destroy();
      this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.syncCameraLayers, this);
      sound.setRainAmbience(false);
    });
    bindAchievementToast(this, (fn) => store.onAchievement(fn), () => store.state.settings.lang);

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = this.input.keyboard!.addKeys('W,A,S,D,E,P,Z,M,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.photoModeActive) {
        this.setPhotoMode(false);
        return;
      }
      if (this.isAnyOverlayOpen()) {
        this.closeAllOverlays();
        this.syncTouchControlsVisibility();
        this.syncZonePillVisibility();
        this.pushMobileSnapshot();
      }
    });
    this.input.keyboard?.on('keydown-M', () => {
      if (this.photoModeActive) return;
      if (this.mapModal.isOpen()) {
        this.mapModal.close();
      } else {
        this.openMapOverlay('sanctuary');
      }
    });
    this.input.keyboard?.on('keydown-P', () => {
      this.setPhotoMode(!this.photoModeActive);
    });
    this.input.keyboard?.on('keydown-Z', () => {
      if (this.isAnyOverlayOpen()) return;
      this.applyZoom(nextZoomLevel(this.targetZoom));
    });
    this.input.keyboard?.on('keydown', (evt: KeyboardEvent) => {
      if (this.isAnyOverlayOpen()) return;
      if (evt.key === '+' || evt.key === '=') {
        this.applyZoom(stepZoomByWheel(this.targetZoom, -1));
      } else if (evt.key === '-' || evt.key === '_') {
        this.applyZoom(stepZoomByWheel(this.targetZoom, 1));
      }
    });
    this.input.on(
      'wheel',
      (_ptr: Phaser.Input.Pointer, _over: Phaser.GameObjects.GameObject[], _dx: number, deltaY: number) => {
        if (this.isAnyOverlayOpen()) return;
        const next = stepZoomByWheel(this.targetZoom, deltaY);
        if (next !== this.targetZoom) this.applyZoom(next);
      },
    );

    // Single-finger damped grab-and-drag pan across 960x540 at ALL zoom levels (1x, 1.5x, 2x)!
    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
      this.notePointerType(ptr);
      if (this.touchControls.isPointerCaptured(ptr.id)) {
        this.capturedTouchPointers.add(ptr.id);
        return;
      }
      if (ptr.rightButtonDown()) return;
      if (this.input.pointer1?.isDown && this.input.pointer2?.isDown) {
        this.panPointerId = null;
        this.panDidDrag = false;
        return;
      }
      if (this.photoModeActive || this.isAnyOverlayOpen() || this.draggingDecor) return;
      if (this.pinchStartDist !== null) return;
      const topGuard = mobileBridge.isPortraitActive() ? 2 : 24;
      const botGuard = mobileBridge.isPortraitActive() ? 268 : 236;
      if (currentlyOver.length > 0 || ptr.y < topGuard || ptr.y > botGuard) return;
      this.panPointerId = ptr.id;
      this.panStartScreenX = ptr.x;
      this.panStartScreenY = ptr.y;
      this.panStartFocusX = this.camFocusX;
      this.panStartFocusY = this.camFocusY;
      this.panDidDrag = false;
    });

    this.input.on('pointermove', (ptr: Phaser.Input.Pointer) => {
      this.notePointerType(ptr);
      if (
        this.pinchStartDist !== null ||
        this.draggingDecor ||
        this.photoModeActive ||
        this.isAnyOverlayOpen() ||
        this.touchControls.isPointerCaptured(ptr.id)
      ) {
        if (this.panPointerId === ptr.id) {
          this.panPointerId = null;
          this.panDidDrag = false;
        }
        return;
      }
      if (this.panPointerId !== ptr.id || !ptr.isDown) return;
      const dx = ptr.x - this.panStartScreenX;
      const dy = ptr.y - this.panStartScreenY;
      if (!this.panDidDrag && Math.hypot(dx, dy) > 7) {
        this.panDidDrag = true;
        this.panOverride = true;
        const hero = this.actors.find((a) => a.isHero);
        if (hero) {
          hero.targetX = null;
          hero.targetY = null;
        }
      }
      if (this.panDidDrag) {
        const rawX = this.panStartFocusX - dx / this.zoomLevel;
        const rawY = this.panStartFocusY - dy / this.zoomLevel;
        const clamped = computeZoomScroll(
          rawX,
          rawY,
          this.zoomLevel,
          VIEW_W,
          VIEW_H,
          SANCTUARY_W,
          SANCTUARY_H,
        );
        this.panGoalX = clamped.scrollX + VIEW_W * 0.5;
        this.panGoalY = clamped.scrollY + VIEW_H * 0.5;
      }
    });

    // Click ground to steer Hero cat, or click either pond to go fishing (zoom/scroll-aware world coords!)
    this.input.on('pointerup', (ptr: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
      const wasStickOrAction =
        this.capturedTouchPointers.delete(ptr.id) || this.touchControls.isPointerCaptured(ptr.id);
      const wasPanDrag = this.panPointerId === ptr.id && this.panDidDrag;
      if (this.panPointerId === ptr.id) {
        this.panPointerId = null;
        this.panDidDrag = false;
      }
      if (ptr.rightButtonReleased()) return;
      if (wasStickOrAction || wasPanDrag) return;
      if (this.photoModeActive) return;
      if (this.isAnyOverlayOpen()) return;
      if (this.pinchStartDist !== null) return;
      if (this.draggingDecor) return;
      if (currentlyOver.length > 0) return;
      const topGuard = mobileBridge.isPortraitActive() ? 2 : 24;
      const botGuard = mobileBridge.isPortraitActive() ? 268 : 236;
      if (ptr.y < topGuard || ptr.y > botGuard) return;

      const wp = this.cameras.main.getWorldPoint(ptr.x, ptr.y);
      if (this.isInsidePond(wp.x, wp.y, -4) || this.isInsideCove(wp.x, wp.y, -4)) {
        sound.waterPlop();
        this.ripples.push({ x: wp.x, y: wp.y, r: 2, maxR: 18, alpha: 0.9 });
        this.time.delayedCall(180, () => transitionToScene(this, 'FishingScene', {}, 'bayer'));
        return;
      }

      const hero = this.actors.find((a) => a.isHero);
      if (hero) {
        hero.targetX = Phaser.Math.Clamp(wp.x, 22, SANCTUARY_W - 22);
        hero.targetY = Phaser.Math.Clamp(wp.y, 44, SANCTUARY_H - 26);
        hero.sleeping = false;
        this.panOverride = false;
        spawnParticleBurst(this, wp.x, wp.y, 6, 3, 0xe8e0a8, 10, Math.round(wp.y) + 2);
      }
    });

    if (data?.zone) {
      this.jumpToZone(data.zone, true);
      if (data.zone === 'cottage') {
        const hero = this.actors.find((a) => a.isHero);
        if (hero) {
          hero.x = COTTAGE_X;
          hero.y = COTTAGE_Y + 26;
          hero.rig.container.setPosition(Math.round(hero.x), Math.round(hero.y)).setDepth(Math.round(hero.y));
        }
      }
    }
    if (data?.openMap) {
      this.openMapOverlay('sanctuary');
    } else if (data?.openModal) {
      this.modals.open(data.openModal);
    }

    // Expose tiny test hook on window for automated Playwright smoke inspection
    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      openModal: (m: ModalKind) => this.modals.open(m),
      closeModal: () => this.modals.close(),
      setWeather: (w: WeatherKind) => {
        store.updateSettings({ weather: w });
        this.weatherLayer.setWeather(w);
        sound.setRainAmbience(w === 'drizzle');
      },
      setSeason: (s: SeasonId) => {
        if (!isValidSeason(s)) return;
        store.setSeason(s);
        this.refreshSeason(true);
      },
      previewTetOutfit: (hatId = 'non_la', weaponId = 'li_xi_fan') => {
        const heroId = store.state.selectedCatId;
        const cat = store.state.cats[heroId] ?? store.state.cats.mochi;
        if (!cat) return;
        if (!store.state.ownedHats.includes(hatId)) store.state.ownedHats.push(hatId);
        if (!store.state.ownedWeapons.includes(weaponId)) store.state.ownedWeapons.push(weaponId);
        cat.hatId = hatId;
        cat.weaponId = weaponId;
        const actor = this.actors.find((a) => a.breedId === cat.breedId);
        actor?.rig.applyCosmetics(cat);
        this.refreshHud();
      },
      moveHero: (x: number, y: number, facingRight = true) => {
        const hero = this.actors.find((a) => a.isHero) ?? this.actors[0];
        if (!hero) return;
        hero.sleeping = false;
        hero.vx = 0;
        hero.vy = 0;
        hero.targetX = null;
        hero.targetY = null;
        hero.aiTimer = 14;
        hero.x = Phaser.Math.Clamp(x, 24, SANCTUARY_W - 24);
        hero.y = Phaser.Math.Clamp(y, 36, SANCTUARY_H - 24);
        hero.facingRight = facingRight;
        hero.rig.setFacing(facingRight);
        hero.rig.setFrame(0);
        hero.rig.container.setPosition(Math.round(hero.x), Math.round(hero.y)).setDepth(Math.round(hero.y));
        hero.emoteTimer = 0;
        hero.emoteImg.setVisible(false);
        this.dismissPetMeTag();
      },
      setLang: (lang: 'en' | 'vi') => {
        store.updateSettings({ lang });
        this.scene.restart();
      },
      leapKoi: () => this.triggerLeapingKoi(),
      demoDecor: () => {
        const preview: { id: DecorId; x: number; y: number }[] = [
          { id: 'lantern', x: 246, y: 118 },
          { id: 'campfire', x: 222, y: 152 },
          { id: 'cushion', x: 186, y: 174 },
          { id: 'sakura_tree', x: 404, y: 196 },
          { id: 'cardboard_fort', x: 84, y: 88 },
        ];
        for (const p of preview) {
          if (!store.state.ownedDecor.includes(p.id)) store.state.ownedDecor.push(p.id);
          if (!store.state.placedDecor.some((d) => d.id === p.id)) store.state.placedDecor.push({ ...p });
        }
        this.syncDecorNodes();
        const h = this.actors.find((a) => a.isHero);
        if (h) this.showEmote(h, 0, 3.5);
      },
      petHero: () => {
        const h = this.actors.find((a) => a.isHero);
        if (h) this.handlePetCat(h);
      },
      photoMode: (active: boolean) => this.setPhotoMode(Boolean(active)),
      demoPhotoStudio: () => {
        this.setPhotoMode(true);
        this.photoStudio.demoDecoratedShot();
        this.syncCameraLayers();
      },
      openScrapbook: () => {
        this.setPhotoMode(true);
        this.photoStudio.openAlbum();
        this.syncCameraLayers();
      },
      openQuests: () => {
        this.closeAllOverlays();
        this.modals.setAchTab('quests');
        this.modals.open('achievements');
        this.syncCameraLayers();
        this.pushMobileSnapshot();
      },
      openMap: (tab: MapTab = 'sanctuary') => this.openMapOverlay(tab),
      openMenu: () => {
        this.closeAllOverlays();
        this.menuDrawer.open();
        this.syncCameraLayers();
        this.syncTouchControlsVisibility();
        this.pushMobileSnapshot();
      },
      openNursery: (tab: NurseryTab = 'kittens') => this.openNurseryOverlay(tab),
      openArena: (tab: ArenaTab = 'arena') => this.openArenaOverlay(tab),
      demoFestival: (id: FestivalId = 'lantern_night') => {
        store.state.festivals.activeFestival = id;
        if (id !== 'none' && !store.state.festivals.hostedFestivals.includes(id)) {
          store.state.festivals.hostedFestivals.push(id);
        }
        store.state.settings.skyMood = id === 'sakura_picnic' ? 'sunset' : 'night';
        if (store.state.nursery.kittens.length === 0) {
          store.state.nursery.kittens = [
            { id: 'demo_pip', name: 'Pip', nameVi: 'Bíp', coat: 'calico', trait: 'lucky_paws', mentorCatId: 'mochi', affection: 34, fedCount: 2 },
            { id: 'demo_boba', name: 'Boba', nameVi: 'Trân Châu', coat: 'tuxedo', trait: 'nap_aura', mentorCatId: 'mochi', affection: 28, fedCount: 1 },
            { id: 'demo_miso', name: 'Miso', nameVi: 'Miso', coat: 'siamese', trait: 'bubble_chaser', mentorCatId: 'mochi', affection: 42, fedCount: 2 },
            { id: 'demo_yuzu', name: 'Yuzu', nameVi: 'Quýt Nhỏ', coat: 'starry_ginger', trait: 'star_dreamer', mentorCatId: 'mochi', affection: 50, fedCount: 3 },
          ];
        }
        this.jumpToZone('meadow', true);
        this.syncKittenActors();
        this.rebuildFestivalLayer();
        this.updateSkyTint(this.time.now / 1000);
        this.dismissPetMeTag();
        this.refreshHud();
      },
      closeOverlays: () => {
        this.closeAllOverlays();
        this.syncTouchControlsVisibility();
        this.syncZonePillVisibility();
        this.pushMobileSnapshot();
      },
      setZoom: (z: number) => this.applyZoom(z, true),
      jumpZone: (zoneId: GardenZoneId) => this.jumpToZone(zoneId, true),
      toggleCottageLit: (lit?: boolean) => this.setCottageLit(lit),
      setTouchMode: (mode: TouchMode) => {
        store.state.settings.touchControls = mode;
        if (mode === 'on') this.lastInputWasKeyboard = false;
        this.syncTouchControlsVisibility();
      },
      showDemoBark: (breedId?: CatBreedId, ctx?: CatBarkContext) => {
        const target =
          (breedId ? this.actors.find((a) => a.breedId === breedId) : undefined) ??
          this.actors.find((a) => a.isHero) ??
          this.actors[0];
        if (!target) return;
        target.sleeping = false;
        target.emoteTimer = 0;
        target.emoteImg.setVisible(false);
        this.showCatBark(target, ctx);
      },
    };
  }

  private notePointerType(ptr: Phaser.Input.Pointer): void {
    const evt = ptr.event as PointerEvent | undefined;
    if (evt?.pointerType === 'touch' || ptr.wasTouch) {
      this.isTouchDevice = true;
      this.lastInputWasKeyboard = false;
    }
  }

  private isAnyOverlayOpen(): boolean {
    return Boolean(
      this.portraitMenuOpen ||
        this.modals?.isOpen() ||
        this.mapModal?.isOpen() ||
        this.menuDrawer?.isOpen() ||
        this.nurseryModal?.isOpen() ||
        this.arenaModal?.isOpen(),
    );
  }

  private closeAllOverlays(): void {
    this.portraitMenuOpen = false;
    if (this.modals?.isOpen()) this.modals.close();
    if (this.mapModal?.isOpen()) this.mapModal.close();
    if (this.menuDrawer?.isOpen()) this.menuDrawer.close();
    if (this.nurseryModal?.isOpen()) this.nurseryModal.close();
    if (this.arenaModal?.isOpen()) this.arenaModal.close();
  }

  private openArenaOverlay(tab: ArenaTab = 'arena'): void {
    this.closeAllOverlays();
    this.arenaModal.open(tab);
    this.syncCameraLayers();
    this.syncTouchControlsVisibility();
    this.syncZonePillVisibility();
    this.pushMobileSnapshot();
  }

  private openNurseryOverlay(tab: NurseryTab = 'kittens'): void {
    this.closeAllOverlays();
    this.nurseryModal.open(tab);
    this.syncCameraLayers();
    this.syncTouchControlsVisibility();
    this.syncZonePillVisibility();
    this.pushMobileSnapshot();
  }

  private openExclusiveModal(kind: ModalKind): void {
    this.closeAllOverlays();
    this.modals.open(kind);
    this.syncCameraLayers();
    this.syncTouchControlsVisibility();
    this.syncZonePillVisibility();
    this.pushMobileSnapshot();
  }

  private openMapOverlay(tab: MapTab = 'sanctuary'): void {
    this.closeAllOverlays();
    this.mapModal.open(tab);
    this.syncCameraLayers();
    this.syncTouchControlsVisibility();
    this.syncZonePillVisibility();
    this.pushMobileSnapshot();
  }

  private syncHudPortraitVisibility(): void {
    const showCanvasHud = !this.photoModeActive && !mobileBridge.isPortraitActive();
    for (const obj of this.hudLayer) {
      if (obj.active) obj.setVisible(showCanvasHud);
    }
    this.syncZonePillVisibility();
  }

  private pushMobileSnapshot(): void {
    const lang = store.state.settings.lang;
    const hero = this.actors.find((a) => a.isHero) ?? this.actors[0];
    const cam = this.cameras?.main;
    const screenX = hero && cam ? (hero.x - cam.scrollX - VIEW_W * 0.5) * this.zoomLevel + VIEW_W * 0.5 : VIEW_W * 0.5;
    const focusNormX = Phaser.Math.Clamp(screenX / VIEW_W, 0.12, 0.88);
    const zoneDef = GARDEN_ZONES.find((z) => z.id === this.currentZone) ?? GARDEN_ZONES[0];
    const seasonDef = SEASON_MAP[store.state.settings.season] ?? SEASON_MAP.summer;
    const nurseryOpen = this.nurseryModal?.isOpen() ?? false;
    const modalOpen = Boolean(
      this.modals?.isOpen() || nurseryOpen || this.arenaModal?.isOpen(),
    );
    const mapOpen = this.mapModal?.isOpen() ?? false;
    const drawerOpen = this.menuDrawer?.isOpen() ?? false;
    const menuOpen = this.portraitMenuOpen || drawerOpen;
    const modalKind = nurseryOpen
      ? this.nurseryModal.getActiveTab() === 'festivals'
        ? 'festivals'
        : 'nursery'
      : (this.modals?.current() ?? null);

    mobileBridge.updateHud({
      lang,
      coins: store.state.coins,
      fishCount: totalBagFishCount(store.state),
      ownedCats: store.state.ownedCats.length,
      totalCats: CAT_BREEDS.length,
      zoneLabel: t(lang, zoneDef.i18nKey),
      seasonLabel: t(lang, seasonDef.i18nKey),
      weatherLabel: getWeatherLabel(store.state.settings.weather, lang).toUpperCase(),
      moodLabel: this.getMoodLabel(lang),
      zoom: this.targetZoom,
      modalOpen,
      modalKind,
      menuOpen,
      mapOpen,
      photoMode: this.photoModeActive,
      focusNormX,
      forceFit: modalOpen || mapOpen || drawerOpen || this.photoModeActive,
      actionLabel: t(lang, 'petAction'),
    });
  }

  private syncTouchControlsVisibility(): void {
    if (!this.touchControls) return;
    const visible =
      !this.photoModeActive &&
      !mobileBridge.hidesCanvasTouch() &&
      !this.isAnyOverlayOpen() &&
      shouldShowTouchControls(
        store.state.settings.touchControls,
        this.isTouchDevice,
        this.lastInputWasKeyboard,
      );
    this.touchControls.setVisible(visible);
  }

  private expandButtonHitbox(
    btn: Phaser.GameObjects.Container,
    hitW: number,
    hitH: number,
    offsetY = 0,
  ): void {
    const last = btn.list[btn.list.length - 1];
    if (last instanceof Phaser.GameObjects.Rectangle && last.input) {
      last.setSize(hitW, hitH).setPosition(0, offsetY);
      if (last.input.hitArea instanceof Phaser.Geom.Rectangle) {
        last.input.hitArea.setSize(hitW, hitH);
      }
    }
  }

  private triggerNearestInteraction(): void {
    if (this.photoModeActive || this.modals.isOpen()) return;
    const hero = this.actors.find((a) => a.isHero);
    if (!hero) return;

    // 1. Pet closest companion cat within 64px of Mochi
    let bestCat: GardenCatActor | null = null;
    let bestCatDist = 64;
    for (const a of this.actors) {
      if (a.isHero) continue;
      const d = Math.hypot(a.x - hero.x, a.y - hero.y);
      if (d <= bestCatDist) {
        bestCatDist = d;
        bestCat = a;
      }
    }
    if (bestCat) {
      this.handlePetCat(bestCat);
      return;
    }

    // 2. Otherwise interact with nearest cozy world prop within 56px (tree, bush, well, mailbox, etc.)
    let bestProp: { x: number; y: number; trigger: () => void } | null = null;
    let bestPropDist = 56;
    for (const prop of this.interactiveProps) {
      const d = Math.hypot(prop.x - hero.x, prop.y - hero.y);
      if (d <= bestPropDist) {
        bestPropDist = d;
        bestProp = prop;
      }
    }
    if (bestProp) {
      bestProp.trigger();
      return;
    }

    // 3. Fallback: cheerful purr hop & heart burst petting Mochi directly!
    this.handlePetCat(hero);
  }

  private isInsidePond(x: number, y: number, pad = 0): boolean {
    const dx = (x - POND_CX) / (POND_RX + pad);
    const dy = (y - POND_CY) / (POND_RY + pad);
    // Slight organic lobe wobble matching Ref #4 pond silhouette
    const ang = Math.atan2(dy, dx);
    const wobble = 1 + Math.sin(ang * 3 + 0.6) * 0.08 + Math.cos(ang * 2 - 0.5) * 0.06;
    return dx * dx + dy * dy <= wobble * wobble;
  }

  private isInsideCove(x: number, y: number, pad = 0): boolean {
    const dx = (x - COVE_CX) / (COVE_RX + pad);
    const dy = (y - COVE_CY) / (COVE_RY + pad);
    const ang = Math.atan2(dy, dx);
    const wobble = 1 + Math.sin(ang * 3 - 0.8) * 0.09 + Math.cos(ang * 2 + 0.4) * 0.06;
    return dx * dx + dy * dy <= wobble * wobble;
  }

  private brookCenterX(y: number): number {
    return 728 + Math.sin(y * 0.017) * 16 - (y - 140) * 0.09;
  }

  private brookHalfWidth(y: number): number {
    return 22 + Math.sin(y * 0.031 + 0.7) * 4;
  }

  private isInsideBrook(x: number, y: number, pad = 0): boolean {
    if (y < -8 || y > 268) return false;
    const taper = y > 240 ? Math.max(0, 1 - (y - 240) / 28) : 1;
    const hw = this.brookHalfWidth(y) * taper + pad;
    if (hw <= 0) return false;
    return Math.abs(x - this.brookCenterX(y)) <= hw;
  }

  private isOnOrchardBridge(x: number, y: number): boolean {
    return Math.abs(x - BRIDGE_X) <= 36 && y >= BRIDGE_Y - 40 && y <= BRIDGE_Y + 6;
  }

  private isInsideCottageFootprint(x: number, y: number, pad = 0): boolean {
    return (
      x >= COTTAGE_X - 28 - pad &&
      x <= COTTAGE_X + 28 + pad &&
      y >= COTTAGE_Y - 26 - pad &&
      y <= COTTAGE_Y + 2 + pad
    );
  }

  private isBlockedByWater(x: number, y: number, pad = 0): boolean {
    if (this.isInsidePond(x, y, pad)) return true;
    if (this.isInsideCove(x, y, pad)) return true;
    if (this.isInsideBrook(x, y, pad) && !this.isOnOrchardBridge(x, y)) return true;
    return false;
  }

  private isWalkablePoint(x: number, y: number, padWater = 4, padCottage = 2): boolean {
    if (x < 20 || x > SANCTUARY_W - 20 || y < 42 || y > SANCTUARY_H - 28) return false;
    return !this.isBlockedByWater(x, y, padWater) && !this.isInsideCottageFootprint(x, y, padCottage);
  }

  private findSafeWalkablePoint(x: number, y: number, padWater = 6, padCottage = 4): { x: number; y: number } {
    const cx = Phaser.Math.Clamp(Number.isFinite(x) ? x : GARDEN_ZONES[0].spawnX, 24, SANCTUARY_W - 24);
    const cy = Phaser.Math.Clamp(Number.isFinite(y) ? y : GARDEN_ZONES[0].spawnY, 46, SANCTUARY_H - 32);
    if (this.isWalkablePoint(cx, cy, padWater, padCottage)) {
      return { x: Math.round(cx), y: Math.round(cy) };
    }
    const angles = 16;
    for (let r = 6; r <= 160; r += 6) {
      for (let k = 0; k < angles; k++) {
        const a = (k / angles) * Math.PI * 2;
        const tx = Math.round(cx + Math.cos(a) * r);
        const ty = Math.round(cy + Math.sin(a) * r);
        if (this.isWalkablePoint(tx, ty, padWater, padCottage)) {
          return { x: tx, y: ty };
        }
      }
    }
    return { x: GARDEN_ZONES[0].spawnX, y: GARDEN_ZONES[0].spawnY };
  }

  private syncZonePillVisibility(): void {
    const visible = !this.photoModeActive && !mobileBridge.isPortraitActive() && !this.isAnyOverlayOpen();
    if (this.zoneBtn?.active) this.zoneBtn.setVisible(visible);
    if (this.zoneBtnTxt?.active) this.zoneBtnTxt.setVisible(visible);
  }

  private getZonePillLabel(zoneId: GardenZoneId, lang: 'en' | 'vi'): string {
    const def = GARDEN_ZONES.find((z) => z.id === zoneId) ?? GARDEN_ZONES[0];
    return `${t(lang, def.i18nKey)} ▶`;
  }

  private updateZoneBadge(zoneId: GardenZoneId): void {
    this.currentZone = zoneId;
    if (!this.zoneBtnTxt?.active) return;
    const lang = store.state.settings.lang;
    this.zoneBtnTxt.setText(sanitizePixelText(this.getZonePillLabel(zoneId, lang)));
  }

  private jumpToZone(zoneId: GardenZoneId, instant = false): void {
    const zone = GARDEN_ZONES.find((z) => z.id === zoneId) ?? GARDEN_ZONES[0];
    this.panOverride = false;
    this.panPointerId = null;
    this.panDidDrag = false;
    const hero = this.actors.find((a) => a.isHero);
    if (hero) {
      if (!instant) {
        spawnParticleBurst(this, hero.x, hero.y - 8, 1, 5, 0xc8df74, 20, Math.round(hero.y) + 6);
      }
      hero.x = zone.spawnX;
      hero.y = zone.spawnY;
      hero.vx = 0;
      hero.vy = 0;
      hero.targetX = null;
      hero.targetY = null;
      hero.sleeping = false;
      hero.rig.container.setPosition(Math.round(hero.x), Math.round(hero.y));
      hero.rig.container.setDepth(Math.round(hero.y));
      hero.rig.squash(0.86, 1.18);
      const swirlFrame = zone.id === 'orchard' ? 4 : 1;
      const swirlTint = zone.id === 'orchard' ? 0xffc0da : 0xa9cc60;
      spawnParticleBurst(this, hero.x, hero.y - 6, swirlFrame, 6, swirlTint, 20, Math.round(hero.y) + 6);
    }
    this.updateZoneBadge(zone.id);
    this.followGoalX = zone.camX;
    this.followGoalY = zone.camY;
    this.panGoalX = zone.camX;
    this.panGoalY = zone.camY;
    if (!instant) {
      sound.grassRustle();
      return;
    }
    this.camFocusX = zone.camX;
    this.camFocusY = zone.camY;
    if (this.cameras?.main) {
      this.cameras.main.setZoom(this.zoomLevel);
      const { scrollX, scrollY } = computeZoomScroll(
        this.camFocusX,
        this.camFocusY,
        this.zoomLevel,
        VIEW_W,
        VIEW_H,
        SANCTUARY_W,
        SANCTUARY_H,
      );
      this.cameras.main.setScroll(scrollX, scrollY);
    }
  }

  private setCottageLit(lit?: boolean): void {
    const mood = store.state.settings.skyMood;
    const currentlyLit = this.cottageLitOverride ?? mood === 'night';
    this.cottageLitOverride = lit !== undefined ? Boolean(lit) : !currentlyLit;
    this.syncCottageVisuals(this.time.now / 1000, mood === 'auto' ? 'sunset' : mood);
  }

  private syncCottageVisuals(tSec: number, activeMood: 'day' | 'sunset' | 'night'): void {
    if (activeMood === 'night' && this.lastActiveMood !== 'night') {
      this.cottageLitOverride = null; // Auto-light warm windows whenever night falls!
    }
    this.lastActiveMood = activeMood;
    const isLit = this.cottageLitOverride ?? activeMood === 'night';
    if (this.cottageImg?.active) {
      this.cottageImg.setFrame(isLit ? 1 : 0);
    }
    const g = this.cottageGlowGfx;
    if (!g?.active) return;
    g.clear();
    if (!isLit) return;

    // Soft concentric circular amber window & porch halos (ZERO square boxes!)
    const flicker = 0.88 + 0.12 * Math.sin(tSec * 4.8);
    const mult = (activeMood === 'night' ? 1.25 : activeMood === 'sunset' ? 0.92 : 0.65) * flicker;
    const drawHalo = (cx: number, cy: number, rOuter: number, rMid: number, rInner: number, scale = 1) => {
      g.fillStyle(0xffa63d, 0.085 * mult * scale);
      g.fillCircle(cx, cy, rOuter);
      g.fillStyle(0xffce66, 0.125 * mult * scale);
      g.fillCircle(cx, cy, rMid);
      g.fillStyle(0xfff0a8, 0.145 * mult * scale);
      g.fillCircle(cx, cy, rInner);
    };
    drawHalo(COTTAGE_X - 18, COTTAGE_Y - 17, 16, 10, 5.5, 1.0);
    drawHalo(COTTAGE_X + 18, COTTAGE_Y - 17, 16, 10, 5.5, 1.0);
    drawHalo(COTTAGE_X, COTTAGE_Y - 13, 18, 11, 6, 0.72);
    drawHalo(COTTAGE_X - 15, COTTAGE_Y - 43, 9, 5.5, 3, 0.75);
    drawHalo(COTTAGE_X + 12, COTTAGE_Y - 43, 9, 5.5, 3, 0.75);
  }

  private buildMeadowBackground(): void {
    const key = 'garden_sanctuary_ground_hd';
    if (!this.textures.exists(key)) {
      const tex = this.textures.createCanvas(key, SANCTUARY_W, SANCTUARY_H);
      if (tex) {
        const ctx = tex.getContext();
        ctx.imageSmoothingEnabled = false;

        // Deterministic hash RNG for organic woodland tile variation
        const rand = (n: number) => {
          const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
          return v - Math.floor(v);
        };

        // 4x4 ordered Bayer matrix for crisp 1x1 pixel path & bank dithering at 2x zoom!
        const BAYER_4 = [
          0, 8, 2, 10,
          12, 4, 14, 6,
          3, 11, 1, 9,
          15, 7, 13, 5,
        ];

        const canopyAnchors: readonly [number, number][] = [
          // NW Mochi's Meadow
          [34, 62], [78, 46], [272, 58], [444, 58], [22, 128], [12, 84], [464, 82], [460, 212],
          // NE Blossom Orchard
          [526, 86], [654, 80], [846, 94], [608, 224], [892, 166], [794, 216], [524, 210],
          // SW Cottage Hill
          [96, 358], [376, 366], [120, 488], [152, 336], [318, 332], [418, 456], [52, 432],
          // SE Whispering Pines & Tide Cove
          [526, 342], [584, 318], [658, 332], [896, 336], [520, 474], [904, 466], [618, 468], [722, 326],
        ];

        // Tile full 960x540 sanctuary (30 x 17 tiles of seamless 32x32 HD olive meadow!)
        if (this.textures.exists('meadow_tiles_hd')) {
          const src = this.textures.get('meadow_tiles_hd').getSourceImage() as CanvasImageSource;
          for (let row = 0; row < 17; row++) {
            for (let col = 0; col < 30; col++) {
              const x = col * 32;
              const y = row * 32;
              const cx = x + 16;
              const cy = y + 16;
              const r = rand(row * 37 + col * 19 + 5);
              const nearTree = canopyAnchors.some(([tx, ty]) => Math.hypot(cx - tx, cy - ty) < 42);
              const nearWater =
                this.isInsidePond(cx, cy, 24) ||
                this.isInsideCove(cx, cy, 24) ||
                this.isInsideBrook(cx, cy, 18);
              const inOrchard = cx >= VIEW_W && cy < VIEW_H;
              const inPines = cx >= VIEW_W && cy >= VIEW_H;
              let frame: number;
              if (row === 0 || row >= 16 || col === 0 || col >= 29 || nearTree || nearWater) {
                frame = 3; // moss_shade around canopy rims, water & border groves
              } else if (r < (inOrchard ? 0.28 : inPines ? 0.08 : 0.17)) {
                frame = 2; // extra wildflowers blooming across Blossom Orchard!
              } else if (r < (inPines ? 0.68 : 0.56)) {
                frame = 1; // clover variation
              } else {
                frame = 0; // clean olive lawn
              }
              ctx.drawImage(src, frame * 32, 0, 32, 32, x, y, 32, 32);
            }
          }
        } else {
          ctx.fillStyle = '#5c7432';
          ctx.fillRect(0, 0, SANCTUARY_W, SANCTUARY_H);
        }

        // Subtle regional biome turf tint wash (keeps crisp pixel harmony across all 4 zones!)
        // NE Orchard fallen sakura blossom & warm autumn maple leaf flecks
        for (let i = 0; i < 82; i++) {
          const px = 492 + Math.floor(rand(i * 29 + 3) * 448);
          const py = 28 + Math.floor(rand(i * 41 + 7) * 224);
          if (!this.isInsideBrook(px, py, 6)) {
            const isMaple = i >= 62;
            ctx.fillStyle = isMaple
              ? i % 2 === 0 ? 'rgba(232, 140, 58, 0.44)' : 'rgba(244, 192, 86, 0.42)'
              : i % 2 === 0 ? 'rgba(255, 198, 222, 0.48)' : 'rgba(255, 226, 238, 0.42)';
            ctx.fillRect(px, py, i % 3 === 0 ? 2 : 1, 1);
          }
        }
        // SE Pine needle mossy undertone tapering smoothly toward the sandy cove
        for (let y = 280; y < SANCTUARY_H; y += 2) {
          for (let x = 490; x < 720; x += 2) {
            const fadeX = Math.max(0, 1 - Math.max(0, x - 610) / 110);
            const bayer = (BAYER_4[((y >> 1) & 3) * 4 + ((x >> 1) & 3)] + 0.5) / 16;
            if (bayer < 0.22 * fadeX) {
              ctx.fillStyle = 'rgba(28, 46, 30, 0.16)';
              ctx.fillRect(x, y, 2, 2);
            }
          }
        }

        // Soft organic dithered forest shade along far northern rim (0..960)
        for (let y = 0; y < 38; y++) {
          const strength = Math.max(0, 1 - y / 38);
          for (let x = 0; x < SANCTUARY_W; x++) {
            const wav = Math.sin(x * 0.045) * 0.16 + Math.cos(x * 0.11) * 0.08;
            const threshold = (BAYER_4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
            if (strength * 0.72 + wav > threshold) {
              ctx.fillStyle = y < 18 ? 'rgba(26, 40, 22, 0.42)' : 'rgba(34, 50, 26, 0.24)';
              ctx.fillRect(x, y, 1, 1);
            }
          }
        }

        // Continuous winding Bayer-dithered dirt footpath loop connecting all 4 zones!
        const chains: [number, number, number][][] = [
          // Original NW main trail (preserved faithfully!)
          [
            [104, 22, 16], [116, 48, 17], [136, 74, 17], [168, 92, 17], [206, 102, 16],
            [248, 92, 15], [296, 80, 15], [348, 76, 15], [402, 92, 15], [448, 114, 16], [486, 128, 16],
          ],
          // NE Orchard branch continuing cleanly across arched bridge
          [
            [486, 128, 16], [536, 144, 16], [586, 150, 16], [644, 152, 16], [696, 152, 15],
            [758, 154, 15], [818, 158, 15], [854, 186, 15],
          ],
          // Original NW south fork + graceful S-curve wrapping WEST of Cat Cottage to front stepping-stone patio!
          [
            [204, 102, 15], [198, 134, 15], [208, 168, 15], [228, 198, 14], [268, 206, 13],
          ],
          [
            [224, 198, 14], [222, 246, 14], [218, 286, 14], [194, 314, 14],
            [172, 348, 13], [166, 384, 13], [184, 414, 14], [220, 420, 16],
          ],
          // SW -> SE south sanctuary loop into Whispering Pines & Tide Cove
          [
            [220, 422, 15], [298, 430, 15], [388, 424, 15], [478, 418, 15],
            [562, 412, 15], [634, 410, 15], [690, 416, 14],
          ],
          // NE -> SE east woodland path linking Orchard smoothly into Tide Cove north shoreline
          [
            [834, 164, 14], [856, 224, 14], [852, 286, 14], [826, 338, 14], [812, 370, 14],
          ],
        ];

        const pathPts: [number, number, number][] = [];
        for (const chain of chains) {
          for (let i = 0; i < chain.length - 1; i++) {
            const [x0, y0, r0] = chain[i];
            const [x1, y1, r1] = chain[i + 1];
            const steps = 6;
            for (let s = 0; s <= steps; s++) {
              const frac = s / steps;
              const wob = Math.sin((i + frac) * 4.1) * 1.6;
              pathPts.push([x0 + (x1 - x0) * frac + wob, y0 + (y1 - y0) * frac, r0 + (r1 - r0) * frac]);
            }
          }
        }

        // Fast tight-bbox distance field for crisp 1x1 Bayer-dithered path edges (< 6ms across 960x540!)
        const distField = new Float32Array(SANCTUARY_W * SANCTUARY_H);
        distField.fill(99);
        for (let i = 0; i < pathPts.length; i++) {
          const [px, py, r] = pathPts[i];
          const maxRx = Math.ceil(r * 1.26) + 2;
          const maxRy = Math.ceil(r * 1.26 * 0.65) + 2;
          const xMin = Math.max(0, Math.floor(px - maxRx));
          const xMax = Math.min(SANCTUARY_W - 1, Math.ceil(px + maxRx));
          const yMin = Math.max(8, Math.floor(py - maxRy));
          const yMax = Math.min(SANCTUARY_H - 12, Math.ceil(py + maxRy));
          const invR = 1 / r;
          for (let y = yMin; y <= yMax; y++) {
            const dy = (y - py) / 0.65;
            const dy2 = dy * dy;
            const rowOff = y * SANCTUARY_W;
            for (let x = xMin; x <= xMax; x++) {
              const dx = x - px;
              const n = Math.sqrt(dx * dx + dy2) * invR;
              if (n < distField[rowOff + x]) distField[rowOff + x] = n;
            }
          }
        }

        for (let y = 8; y < SANCTUARY_H - 12; y++) {
          const rowOff = y * SANCTUARY_W;
          for (let x = 0; x < SANCTUARY_W; x++) {
            const bestNorm = distField[rowOff + x];
            if (bestNorm > 1.25) continue;
            const bayer = (BAYER_4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
            if (bestNorm <= 0.66) {
              ctx.fillStyle = bestNorm > 0.52 && (bestNorm - 0.52) / 0.14 > bayer ? '#7d5f3e' : '#95754e';
              ctx.fillRect(x, y, 1, 1);
            } else if (bestNorm <= 0.98) {
              const edgeT = (bestNorm - 0.84) / 0.14;
              ctx.fillStyle = edgeT > bayer ? '#5d532d' : '#7d5f3e';
              ctx.fillRect(x, y, 1, 1);
            } else if (bestNorm <= 1.24) {
              const fade = 1 - (bestNorm - 0.98) / 0.26;
              if (fade * 0.78 > bayer) {
                ctx.fillStyle = fade > 0.45 ? '#555129' : '#465827';
                ctx.fillRect(x, y, 1, 1);
              }
            }
          }
        }

        // Warm scattered pixel pebbles & sunlit sand specks along all trails
        for (let i = 0; i < 240; i++) {
          const p = pathPts[(i * 7) % pathPts.length];
          const ox = Math.floor((rand(i * 11) - 0.5) * p[2] * 1.55);
          const oy = Math.floor((rand(i * 13) - 0.5) * p[2] * 0.88);
          const rx = Math.round(p[0] + ox);
          const ry = Math.round(p[1] + oy);
          if (i % 4 === 0) {
            ctx.fillStyle = '#b99d73';
            ctx.fillRect(rx, ry, 2, 1);
            ctx.fillStyle = '#5f472d';
            ctx.fillRect(rx, ry + 1, 2, 1);
          } else {
            ctx.fillStyle = i % 2 === 0 ? '#684e32' : '#ab8d62';
            ctx.fillRect(rx, ry, i % 3 === 0 ? 2 : 1, 1);
          }
        }

        // SW Cozy Cat Cottage cobblestone doorstep patio & west-curved stepping stones
        const stones: readonly [number, number, number, number][] = [
          [194, 386, 14, 7], [210, 387, 16, 7], [228, 386, 14, 7],
          [202, 396, 14, 6], [219, 397, 15, 6], [211, 407, 16, 6],
          [214, 417, 13, 5], [170, 398, 11, 5], [186, 410, 12, 5],
          [220, 260, 11, 5], [216, 278, 12, 5], [205, 296, 11, 5],
        ];
        for (const [sx, sy, sw, sh] of stones) {
          ctx.fillStyle = '#2d2526';
          ctx.fillRect(sx, sy, sw, sh);
          ctx.fillStyle = '#8b837d';
          ctx.fillRect(sx + 1, sy + 1, sw - 2, sh - 2);
          ctx.fillStyle = '#b0a89f';
          ctx.fillRect(sx + 1, sy + 1, sw - 3, 2);
        }

        // Helper to bake crisp recessed earthen pond bank & dark pixel rim
        const bakePondRim = (
          cx: number,
          cy: number,
          rx: number,
          ry: number,
          wobA: number,
          wobB: number,
          sandySouth: boolean,
        ) => {
          for (let y = cy - ry - 12; y <= cy + ry + 12; y += 1) {
            for (let x = cx - rx - 14; x <= cx + rx + 14; x += 1) {
              if (x < 0 || x >= SANCTUARY_W || y < 0 || y >= SANCTUARY_H) continue;
              const dx = (x - cx) / rx;
              const dy = (y - cy) / ry;
              const ang = Math.atan2(dy, dx);
              const wob = 1 + Math.sin(ang * 3 + wobA) * (sandySouth ? 0.09 : 0.08) + Math.cos(ang * 2 + wobB) * 0.06;
              const d = Math.hypot(dx, dy) / wob;
              if (d <= 1.16 && d > 1.05) {
                const bayer = (BAYER_4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
                const fade = 1 - (d - 1.05) / 0.11;
                if (fade > bayer * 0.82) {
                  if (sandySouth && y > cy + 4) {
                    ctx.fillStyle = ((x + y) & 2) === 0 ? '#c4ab7e' : '#a88d62';
                  } else {
                    ctx.fillStyle = y < cy ? '#364b22' : '#749240';
                  }
                  ctx.fillRect(x, y, 1, 1);
                }
              } else if (d <= 1.05 && d > 0.99) {
                ctx.fillStyle = '#1c1420';
                ctx.fillRect(x, y, 1, 1);
              } else if (d <= 0.99 && d > 0.89 && y < cy + 10) {
                ctx.fillStyle = ((x + y) & 2) === 0 ? '#62442f' : '#4a3223';
                ctx.fillRect(x, y, 1, 1);
              }
            }
          }
        };

        // NW Koi Pond rim (exact Ref #4 look preserved!)
        bakePondRim(POND_CX, POND_CY, POND_RX, POND_RY, 0.6, -0.5, false);
        // SE Tide Cove pond rim with warm sandy southern crab beach!
        bakePondRim(COVE_CX, COVE_CY, COVE_RX, COVE_RY, -0.8, 0.4, true);

        // NE Orchard Brook recessed earthen banks & dark outline
        for (let y = 0; y <= 268; y++) {
          const bcx = this.brookCenterX(y);
          const taper = y > 240 ? Math.max(0, 1 - (y - 240) / 28) : 1;
          const hw = this.brookHalfWidth(y) * taper;
          if (hw < 2) continue;
          const xMin = Math.max(480, Math.floor(bcx - hw - 10));
          const xMax = Math.min(SANCTUARY_W - 1, Math.ceil(bcx + hw + 10));
          for (let x = xMin; x <= xMax; x++) {
            const ad = Math.abs(x - bcx) - hw;
            if (ad > 1 && ad <= 6) {
              const bayer = (BAYER_4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
              if (1 - ad / 6 > bayer * 0.8) {
                ctx.fillStyle = x < bcx ? '#364b22' : '#6d8a3b';
                ctx.fillRect(x, y, 1, 1);
              }
            } else if (ad >= -1 && ad <= 1) {
              ctx.fillStyle = '#1c1420';
              ctx.fillRect(x, y, 1, 1);
            } else if (ad < -1 && ad >= -4) {
              ctx.fillStyle = ((x + y) & 2) === 0 ? '#5c422e' : '#473022';
              ctx.fillRect(x, y, 1, 1);
            }
          }
        }

        // SE Rustic campfire cleared earthen ring
        for (let dy = -20; dy <= 20; dy++) {
          for (let dx = -28; dx <= 28; dx++) {
            const n = Math.hypot(dx / 26, dy / 17);
            if (n > 1.15) continue;
            const px = CAMPFIRE_X + dx;
            const py = CAMPFIRE_Y + dy;
            const bayer = (BAYER_4[(py & 3) * 4 + (px & 3)] + 0.5) / 16;
            if (n < 0.72 || 1 - (n - 0.72) / 0.43 > bayer) {
              ctx.fillStyle = n < 0.55 ? '#6e5339' : '#7f6242';
              ctx.fillRect(px, py, 1, 1);
            }
          }
        }

        tex.refresh();
      }
    }
    this.groundImg = this.add.image(SANCTUARY_W / 2, SANCTUARY_H / 2, key).setDepth(0);

    // Subtle dark-olive dappled canopy shadow ellipses across ALL 4 zones (NO boxy rects!)
    const canopyG = this.add.graphics().setDepth(1);
    canopyG.fillStyle(0x1a2b14, 0.15);
    const canopyDrops: readonly [number, number, number, number][] = [
      // NW
      [34, 64, 72, 26], [78, 49, 62, 22], [272, 60, 68, 24], [444, 60, 66, 24],
      [22, 130, 58, 22], [12, 86, 44, 18], [464, 84, 44, 18], [460, 212, 46, 16],
      // NE Orchard
      [526, 88, 60, 22], [654, 82, 60, 22], [846, 96, 62, 22], [608, 226, 58, 20],
      [892, 168, 60, 22], [794, 218, 58, 20], [524, 212, 56, 20],
      // SW Cottage Hill
      [COTTAGE_X, COTTAGE_Y + 3, 74, 20],
      [96, 360, 62, 22], [376, 368, 62, 22], [120, 490, 60, 20],
      [152, 338, 50, 18], [318, 334, 50, 18], [418, 458, 50, 18], [52, 434, 48, 18],
      // SE Whispering Pines
      [526, 344, 52, 18], [584, 320, 52, 18], [658, 334, 50, 18], [896, 338, 52, 18],
      [520, 476, 52, 18], [904, 468, 52, 18], [618, 470, 48, 18], [722, 328, 48, 18],
    ];
    for (const [cx, cy, w, h] of canopyDrops) {
      canopyG.fillEllipse(cx, cy, w, h);
    }

    // Subtle interactive Castle Road signpost at right exit (wide enough for crisp 1:1 native 13px EN & VI!)
    const gateSign = this.add.container(432, 108).setDepth(108);
    const sg = this.add.graphics();
    sg.fillStyle(0x1c1420, 1);
    sg.fillRect(-2, -16, 4, 18);
    sg.fillStyle(0x6b442a, 1);
    sg.fillRect(-1, -15, 2, 16);
    drawWoodPanel(sg, -40, -28, 80, 17, 0x7a4d2f, 0xc78f54, 1);
    gateSign.add(sg);
    gateSign.add(
      fitPixelText(
        makePixelText(this, 0, -20, t(store.state.settings.lang, 'castleSign'), {
          color: '#ffe794',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
        }),
        72,
      ),
    );
    const gateHit = this.add.rectangle(0, -14, 82, 30, 0, 0).setInteractive({ useHandCursor: true });
    gateHit.on('pointerup', () => {
      if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
      sound.uiClick();
      transitionToScene(this, 'BattleScene', {}, 'bayer');
    });
    gateSign.add(gateHit);
  }

  private buildPondDecals(): void {
    // Swimming shadowed koi inside pond
    this.pondFishShadows = [
      { angle: 0.4, rx: 40, ry: 18, speed: 0.42, color: 0xf07848 },
      { angle: 2.6, rx: 52, ry: 22, speed: -0.34, color: 0x163948 },
      { angle: 4.5, rx: 28, ry: 12, speed: 0.55, color: 0xffd56a },
    ];

    const pads: [number, number, number][] = [
      [284, 134, 0],
      [278, 166, 1],
      [290, 174, 0],
      [374, 146, 2], // pink lotus!
      [390, 152, 1],
      [352, 172, 0],
    ];
    pads.forEach(([px, py, frame], i) => {
      const img = this.add.image(px, py, 'lily_pad', frame).setDepth(10);
      this.lilyPads.push({ img, baseY: py, phase: i * 1.1 });
    });

    const reeds: [number, number, number][] = [
      [260, 146, 0],
      [268, 132, 1],
      [356, 108, 0],
      [366, 112, 1],
      [408, 138, 0],
      [292, 190, 1],
    ];
    reeds.forEach(([rx, ry, frame], i) => {
      const img = this.add.image(rx, ry, 'cattail', frame).setOrigin(0.5, 0.9).setDepth(ry);
      this.cattails.push({ img, phase: i * 0.9 });
    });

    // KG-103: Richer reflective pond rim details (`pond_rim_details`: 0 pebbles, 1 grass_l, 2 grass_r, 3 foam, 4 stone, 5 lotus)
    if (this.textures.exists('pond_rim_details')) {
      const stones: readonly [number, number][] = [
        [244, 188],
        [264, 198],
        [282, 199],
      ];
      for (const [sx, sy] of stones) {
        this.add.image(sx, sy, 'pond_rim_details', 4).setDepth(3);
      }

      const pebbles: readonly [number, number][] = [
        [258, 162],
        [316, 194],
        [392, 178],
        [306, 102],
      ];
      for (const [px, py] of pebbles) {
        this.add.image(px, py, 'pond_rim_details', 0).setDepth(5);
      }

      const drapes: readonly [number, number, number][] = [
        [256, 134, 1],
        [274, 112, 1],
        [409, 152, 2],
        [388, 114, 2],
        [340, 194, 2],
      ];
      for (const [gx, gy, fr] of drapes) {
        this.add.image(gx, gy, 'pond_rim_details', fr).setDepth(6);
      }

      // Gently pulsing shoreline water foam arcs along inner water rim
      const foams: readonly [number, number][] = [
        [292, 113],
        [374, 121],
        [328, 183],
      ];
      foams.forEach(([fx, fy], idx) => {
        const img = this.add.image(fx, fy, 'pond_rim_details', 3).setDepth(7).setAlpha(0.55);
        this.pondFoams.push({ img, baseY: fy, phase: idx * 2.1 });
      });

      // Tiny floating lotus buds nestled near lily pads (strictly below frog/duck/koi)
      for (const [lx, ly] of [[363, 154], [297, 170]] as const) {
        const bud = this.add.image(lx, ly, 'pond_rim_details', 5).setDepth(9);
        this.lilyPads.push({ img: bud, baseY: ly, phase: lx * 0.07 });
      }
    }

    // KG-213: Live floating Origami Paper Boat trophy on NW Koi Pond (tap -> RegattaScene!)
    const pondBoatId = store.state.regatta?.pondBoat;
    if (pondBoatId && pondBoatId !== 'none' && this.textures.exists('regatta_sheet')) {
      const skin = BOAT_SKIN_MAP[pondBoatId] ?? BOAT_SKIN_MAP.newsprint;
      const boatImg = this.add
        .image(312, 128, 'regatta_sheet', skin.frame)
        .setScale(0.64)
        .setDepth(13)
        .setInteractive({ useHandCursor: true });
      this.lilyPads.push({ img: boatImg, baseY: 128, phase: 1.7 });
      this.tweens.add({
        targets: boatImg,
        x: 332,
        duration: 4200,
        ease: 'Sine.InOut',
        yoyo: true,
        repeat: -1,
        onYoyo: () => boatImg.setFlipX(true),
        onRepeat: () => boatImg.setFlipX(false),
      });
      boatImg.on('pointerup', (ptr: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        if (ptr.rightButtonReleased()) return;
        if (this.photoModeActive || this.isAnyOverlayOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        ev.stopPropagation();
        sound.unlock();
        sound.boatBoost();
        this.ripples.push({ x: boatImg.x, y: boatImg.y + 4, r: 2, maxR: 16, alpha: 0.9 });
        this.time.delayedCall(140, () => transitionToScene(this, 'RegattaScene', {}, 'bayer'));
      });
    }

    // Subtle floating "FISH" hover cue beside NW pond (crisp BitmapText, hidden in Photo Mode!)
    const badge = makePixelText(
      this,
      POND_CX,
      POND_CY + POND_RY + 10,
      t(store.state.settings.lang, 'clickPondHint'),
      { color: '#c7f0f2', originX: 0.5, originY: 0.5, depth: 18 },
    ).setAlpha(0.88);
    this.hudLayer.push(badge);
    this.tweens.add({ targets: badge, alpha: 0.48, duration: 1400, yoyo: true, repeat: -1 });

    // SE Tide Cove koi shadows, lily pads, cattails & reflective rim details
    this.coveFishShadows = [
      { angle: 1.1, rx: 46, ry: 20, speed: 0.38, color: 0xffd56a },
      { angle: 3.4, rx: 56, ry: 22, speed: -0.32, color: 0xf07848 },
      { angle: 5.2, rx: 32, ry: 14, speed: 0.5, color: 0x163948 },
    ];
    const covePads: readonly [number, number, number][] = [
      [COVE_CX - 48, COVE_CY - 12, 0],
      [COVE_CX + 46, COVE_CY - 4, 2], // pink lotus
      [COVE_CX + 34, COVE_CY + 20, 1],
      [COVE_CX - 28, COVE_CY + 22, 0],
    ];
    covePads.forEach(([px, py, frame], i) => {
      const img = this.add.image(px, py, 'lily_pad', frame).setDepth(10);
      this.lilyPads.push({ img, baseY: py, phase: 2.3 + i * 1.2 });
    });
    const coveReeds: readonly [number, number, number][] = [
      [COVE_CX - 82, COVE_CY - 8, 0],
      [COVE_CX - 74, COVE_CY - 22, 1],
      [COVE_CX + 78, COVE_CY - 14, 0],
      [COVE_CX + 84, COVE_CY + 8, 1],
      [COVE_CX - 48, COVE_CY + 40, 1],
    ];
    coveReeds.forEach(([rx, ry, frame], i) => {
      const img = this.add.image(rx, ry, 'cattail', frame).setOrigin(0.5, 0.9).setDepth(ry);
      this.cattails.push({ img, phase: 1.7 + i * 0.85 });
    });

    if (this.textures.exists('pond_rim_details')) {
      // SE Tide Cove rim accents
      for (const [sx, sy] of [[COVE_CX - 64, COVE_CY + 38], [COVE_CX + 62, COVE_CY + 36]] as const) {
        this.add.image(sx, sy, 'pond_rim_details', 4).setDepth(3);
      }
      for (const [px, py] of [[COVE_CX - 34, COVE_CY + 46], [COVE_CX + 22, COVE_CY + 47], [COVE_CX - 20, COVE_CY - 46]] as const) {
        this.add.image(px, py, 'pond_rim_details', 0).setDepth(5);
      }
      for (const [gx, gy, fr] of [[COVE_CX - 78, COVE_CY - 18, 1], [COVE_CX + 76, COVE_CY - 24, 2]] as const) {
        this.add.image(gx, gy, 'pond_rim_details', fr).setDepth(6);
      }
      ([[COVE_CX - 38, COVE_CY - 32], [COVE_CX + 38, COVE_CY - 28], [COVE_CX, COVE_CY + 34]] as const).forEach(([fx, fy], idx) => {
        const img = this.add.image(fx, fy, 'pond_rim_details', 3).setDepth(7).setAlpha(0.52);
        this.pondFoams.push({ img, baseY: fy, phase: 1.2 + idx * 1.9 });
      });
      for (const [lx, ly] of [[COVE_CX + 38, COVE_CY + 6], [COVE_CX - 36, COVE_CY + 14]] as const) {
        const bud = this.add.image(lx, ly, 'pond_rim_details', 5).setDepth(9);
        this.lilyPads.push({ img: bud, baseY: ly, phase: lx * 0.05 });
      }

      // NE Orchard Brook shoreline pebbles, grass drapes, foam & floating lotus buds
      for (const by of [54, 108, 198, 232]) {
        const bcx = this.brookCenterX(by);
        const hw = this.brookHalfWidth(by);
        this.add.image(Math.round(bcx - hw - 1), by, 'pond_rim_details', by % 108 === 0 ? 1 : 0).setDepth(5);
        this.add.image(Math.round(bcx + hw + 1), by + 6, 'pond_rim_details', by % 108 === 0 ? 2 : 0).setDepth(5);
      }
      for (const [by, off] of [[78, -6], [192, 5], [220, -4]] as const) {
        const fx = Math.round(this.brookCenterX(by) + off);
        const fm = this.add.image(fx, by, 'pond_rim_details', 3).setDepth(7).setAlpha(0.5);
        this.pondFoams.push({ img: fm, baseY: by, phase: by * 0.08 });
      }
      for (const by of [92, 206]) {
        const lx = Math.round(this.brookCenterX(by) + (by < 140 ? 8 : -7));
        const bud = this.add.image(lx, by, 'pond_rim_details', 5).setDepth(9);
        this.lilyPads.push({ img: bud, baseY: by, phase: by * 0.11 });
      }
    }

    // Subtle floating "FISH" hover cue beside SE Tide Cove pond (hidden in Photo Mode!)
    const coveBadge = makePixelText(
      this,
      COVE_CX,
      COVE_CY + COVE_RY + 15,
      t(store.state.settings.lang, 'clickPondHint'),
      { color: '#c7f0f2', originX: 0.5, originY: 0.5, depth: 18 },
    ).setAlpha(0.88);
    this.hudLayer.push(coveBadge);
    this.tweens.add({ targets: coveBadge, alpha: 0.48, duration: 1500, yoyo: true, repeat: -1 });
  }

  private buildTallGrassPatches(): void {
    // Organic lush interactive tall grass clusters across all 4 sanctuary zones (~126 crisp tufts!)
    const clusters: { cx: number; cy: number; rx: number; ry: number; stepX: number; stepY: number }[] = [
      // NW Mochi's Meadow (original Ref #2 clusters preserved!)
      { cx: 108, cy: 144, rx: 56, ry: 42, stepX: 14, stepY: 11 },
      { cx: 214, cy: 76, rx: 32, ry: 18, stepX: 15, stepY: 12 },
      { cx: 36, cy: 196, rx: 24, ry: 18, stepX: 14, stepY: 12 },
      // NE Blossom Orchard secondary patches
      { cx: 618, cy: 108, rx: 32, ry: 18, stepX: 17, stepY: 13 },
      { cx: 830, cy: 132, rx: 30, ry: 18, stepX: 17, stepY: 13 },
      { cx: 656, cy: 210, rx: 26, ry: 16, stepX: 17, stepY: 13 },
      // SW Cottage Hill secondary patches
      { cx: 116, cy: 438, rx: 36, ry: 20, stepX: 17, stepY: 13 },
      { cx: 350, cy: 420, rx: 28, ry: 17, stepX: 17, stepY: 13 },
      // SE Whispering Pines secondary patches
      { cx: 554, cy: 368, rx: 28, ry: 16, stepX: 18, stepY: 13 },
      { cx: 654, cy: 468, rx: 28, ry: 16, stepX: 18, stepY: 13 },
    ];

    let idx = 0;
    for (const c of clusters) {
      for (let y = c.cy - c.ry; y <= c.cy + c.ry; y += c.stepY) {
        for (let x = c.cx - c.rx; x <= c.cx + c.rx; x += c.stepX) {
          const jx = ((idx * 37) % 7) - 3;
          const jy = ((idx * 23) % 5) - 2;
          const gx = x + jx;
          const gy = y + jy;
          const nd = Math.hypot((gx - c.cx) / c.rx, (gy - c.cy) / c.ry);
          if (nd > 0.98) {
            idx++;
            continue;
          }
          if (this.isBlockedByWater(gx, gy, 16)) continue;
          const variant = idx % 4;
          const tuft = createGrassTuft(gx, gy, variant);
          this.grassTufts.push(tuft);
          const spr = this.add
            .image(Math.round(gx), Math.round(gy), 'grass_tufts', variant)
            .setOrigin(0.5, 0.88)
            .setDepth(gy);
          this.grassSprites.push(spr);
          idx++;
        }
      }
    }
  }

  private syncCameraLayers(): void {
    if (!this.uiCam || !this.cameras?.main) return;
    const mainId = this.cameras.main.id;
    const uiId = this.uiCam.id;
    const list = this.children.list;
    for (let i = 0; i < list.length; i++) {
      const obj = list[i] as Phaser.GameObjects.GameObject & {
        depth?: number;
        cameraFilter?: number;
      };
      const targetMask = (obj.depth ?? 0) >= 850 ? mainId : uiId;
      if (obj.cameraFilter !== targetMask) {
        obj.cameraFilter = targetMask;
      }
    }
  }

  private applyZoom(zoom: number, instant = false): void {
    let clamped = ZOOM_LEVELS[0];
    let bestDist = Math.abs(zoom - clamped);
    for (let i = 1; i < ZOOM_LEVELS.length; i++) {
      const d = Math.abs(zoom - ZOOM_LEVELS[i]);
      if (d < bestDist) {
        bestDist = d;
        clamped = ZOOM_LEVELS[i];
      }
    }
    this.targetZoom = clamped;
    this.zoomBtnTxt?.setText(`${clamped}×`);
    if (clamped > 1 && !this.panOverride) {
      const hero = this.actors.find((a) => a.isHero);
      if (hero) {
        this.followGoalX = hero.x;
        this.followGoalY = hero.y - 10;
      }
    } else if (clamped <= 1 && !this.panOverride) {
      const zoneDef = GARDEN_ZONES.find((z) => z.id === this.currentZone) ?? GARDEN_ZONES[0];
      this.followGoalX = zoneDef.camX;
      this.followGoalY = zoneDef.camY;
    }

    if (instant && this.cameras?.main) {
      this.zoomLevel = clamped;
      this.panOverride = false;
      const hero = this.actors.find((a) => a.isHero);
      const zoneDef = GARDEN_ZONES.find((z) => z.id === this.currentZone) ?? GARDEN_ZONES[0];
      this.camFocusX = clamped > 1 ? (hero?.x ?? zoneDef.camX) : zoneDef.camX;
      this.camFocusY = clamped > 1 ? (hero?.y ?? zoneDef.camY) - 10 : zoneDef.camY;
      this.followGoalX = this.camFocusX;
      this.followGoalY = this.camFocusY;
      this.panGoalX = this.camFocusX;
      this.panGoalY = this.camFocusY;
      this.cameras.main.setZoom(this.zoomLevel);
      const { scrollX, scrollY } = computeZoomScroll(
        this.camFocusX,
        this.camFocusY,
        this.zoomLevel,
        VIEW_W,
        VIEW_H,
        SANCTUARY_W,
        SANCTUARY_H,
      );
      this.cameras.main.setScroll(scrollX, scrollY);
    }
  }

  private tryPropCooldown(key: string, cooldownSec: number): boolean {
    const now = this.time.now / 1000;
    const last = this.propCooldowns.get(key) ?? Number.NEGATIVE_INFINITY;
    if (!canTriggerInteract(last, now, cooldownSec)) return false;
    this.propCooldowns.set(key, now);
    return true;
  }

  private shakeProp(img: Phaser.GameObjects.Image, baseScale = 1): void {
    this.tweens.killTweensOf(img);
    img.setScale(baseScale * 1.12, baseScale * 0.9);
    img.setAngle(-5);
    this.tweens.add({
      targets: img,
      scaleX: baseScale,
      scaleY: baseScale,
      angle: 0,
      duration: 280,
      ease: 'Elastic.Out',
    });
  }

  private buildEnvironmentProps(): void {
    const hasExtra = this.textures.exists('props_extra');

    // Interactive Oak trees framing top corners (shake -> leaves + acorn coin bonus!)
    const trees: [number, number, number][] = [
      [34, 62, 1.08],
      [78, 46, 0.95],
      [272, 58, 1.05],
      [444, 58, 1.02],
      [22, 128, 0.92],
    ];
    trees.forEach(([tx, ty, sc], idx) => {
      this.add.ellipse(tx, ty + 2, 42 * sc, 13 * sc, 0x161c12, 0.36).setDepth(2);
      const tree = this.add
        .image(tx, ty, 'tree_oak')
        .setOrigin(0.5, 0.9)
        .setScale(sc)
        .setDepth(ty)
        .setInteractive({ useHandCursor: true });
      const interactTree = () => {
        if (this.photoModeActive || this.modals.isOpen()) return;
        this.shakeProp(tree, sc);
        sound.grassRustle();
        spawnParticleBurst(this, tx, ty - 28 * sc, 1, 5, 0xa5bf54, 24, ty + 4);
        if (this.tryPropCooldown(`oak_${idx}`, 8)) {
          const bonus = 2 + Math.floor(Math.random() * 3); // +2..4g acorn bonus
          store.addCoins(bonus);
          sound.coin();
          const lbl = store.state.settings.lang === 'vi' ? `Hạt dẻ +${bonus}g!` : `Acorn +${bonus}g!`;
          spawnFloatingText(this, tx, ty - 34 * sc, lbl, '#ffe070', 7);
        }
      };
      tree.on('pointerup', interactTree);
      this.interactiveProps.push({ x: tx, y: ty, trigger: interactTree });
    });

    // Interactive Woodland bushes (rustle -> flushes fluttering butterfly + 2g!)
    const bushes: [number, number][] = [
      [122, 48],
      [396, 62],
      [454, 178],
      [428, 214],
    ];
    bushes.forEach(([bx, by], idx) => {
      const bush = this.add
        .image(bx, by, 'bush_moss')
        .setOrigin(0.5, 0.88)
        .setDepth(by)
        .setInteractive({ useHandCursor: true });
      const interactBush = () => {
        if (this.photoModeActive || this.modals.isOpen()) return;
        this.shakeProp(bush, 1);
        sound.grassRustle();
        spawnParticleBurst(this, bx, by - 10, 1, 4, 0x8bc256, 18, by + 3);
        if (this.tryPropCooldown(`bush_${idx}`, 7)) {
          this.flushButterfly(bx, by - 12);
          store.addCoins(2);
          sound.coin();
          const lbl = store.state.settings.lang === 'vi' ? 'Bướm bay +2g!' : 'Flutter +2g!';
          spawnFloatingText(this, bx, by - 18, lbl, '#ffd4e5', 7);
        }
      };
      bush.on('pointerup', interactBush);
      this.interactiveProps.push({ x: bx, y: by, trigger: interactBush });
    });

    // Mossy granite boulders (Ref #2 & #4)
    const rocks: [number, number, number][] = [
      [54, 212, 0],
      [182, 146, 1],
      [386, 118, 0],
      [344, 164, 1], // rock jutting out of pond!
      [272, 182, 0],
      [430, 188, 1],
    ];
    for (const [rx, ry, frame] of rocks) {
      this.add.image(rx, ry, 'rock_moss', frame).setOrigin(0.5, 0.82).setDepth(ry);
    }

    // Interactive fallen mossy log (forage beetle/mushroom -> +4g!)
    this.add.ellipse(158, 213, 38, 10, 0x141a12, 0.36).setDepth(2);
    const log = this.add
      .image(158, 212, 'fallen_log')
      .setOrigin(0.5, 0.85)
      .setDepth(212)
      .setInteractive({ useHandCursor: true });
    const interactLog = () => {
      if (this.photoModeActive || this.modals.isOpen()) return;
      this.shakeProp(log, 1);
      sound.grassRustle();
      spawnParticleBurst(this, 158, 204, 2, 4, 0xffe478, 18, 216);
      if (this.tryPropCooldown('fallen_log', 10)) {
        store.addCoins(4);
        sound.coin();
        const lbl = store.state.settings.lang === 'vi' ? 'Bọ cánh cứng +4g!' : 'Beetle +4g!';
        spawnFloatingText(this, 158, 194, lbl, '#9cf0ff', 7);
      }
    };
    log.on('pointerup', interactLog);
    this.interactiveProps.push({ x: 158, y: 212, trigger: interactLog });

    // Extra rich interactive woodland props (`props_extra.png`: 0 well, 1 mailbox, 2 mushrooms, 3 fence, 4 pine, 5 fish sign)
    if (hasExtra) {
      // Rustic wooden fence framing the upper-right meadow edge
      for (const fx of [312, 342, 372]) {
        this.add.image(fx, 62, 'props_extra', 3).setOrigin(0.5, 0.85).setDepth(62);
      }

      // Conifer pine accents framing edges (interactive acorn/pinecone drop!)
      const pines: [number, number][] = [
        [12, 84],
        [464, 82],
        [460, 212],
      ];
      pines.forEach(([px, py], idx) => {
        this.add.ellipse(px, py + 1, 24, 8, 0x141a12, 0.34).setDepth(2);
        const pine = this.add
          .image(px, py, 'props_extra', 4)
          .setOrigin(0.5, 0.9)
          .setDepth(py)
          .setInteractive({ useHandCursor: true });
        pine.on('pointerup', () => {
          if (this.photoModeActive || this.modals.isOpen()) return;
          this.shakeProp(pine, 1);
          sound.grassRustle();
          spawnParticleBurst(this, px, py - 20, 1, 4, 0x5c9460, 20, py + 4);
          if (this.tryPropCooldown(`pine_${idx}`, 8)) {
            const bonus = 2 + Math.floor(Math.random() * 3);
            store.addCoins(bonus);
            sound.coin();
            const lbl = store.state.settings.lang === 'vi' ? `Quả thông +${bonus}g!` : `Acorn +${bonus}g!`;
            spawnFloatingText(this, Phaser.Math.Clamp(px, 34, 446), py - 28, lbl, '#ffe070', 7);
          }
        });
      });

      // Stone Wishing Well (splash + ripple + lucky +6g or +4♥!)
      this.add.ellipse(152, 60, 28, 9, 0x141a12, 0.36).setDepth(2);
      const well = this.add
        .image(152, 58, 'props_extra', 0)
        .setOrigin(0.5, 0.86)
        .setDepth(58)
        .setInteractive({ useHandCursor: true });
      const interactWell = () => {
        if (this.photoModeActive || this.modals.isOpen()) return;
        this.shakeProp(well, 1);
        sound.waterPlop();
        spawnParticleBurst(this, 152, 46, 3, 6, 0xb8f4ff, 20, 66);
        if (this.tryPropCooldown('wishing_well', 12)) {
          const lang = store.state.settings.lang;
          if (Math.random() < 0.55) {
            store.addCoins(6);
            sound.coin();
            spawnFloatingText(this, 152, 34, lang === 'vi' ? '★ Ước may +6g!' : '★ Lucky wish +6g!', '#ffe45e', 7);
          } else {
            store.collectGrassSecret(0, 4);
            sound.meow();
            spawnParticleBurst(this, 152, 40, 0, 5, 0xff8fb8, 22, 68);
            spawnFloatingText(this, 152, 34, lang === 'vi' ? '♥ Chúc phúc +4♥!' : '♥ Wish bond +4♥!', '#ffb8d0', 7);
          }
        }
      };
      well.on('pointerup', interactWell);
      this.interactiveProps.push({ x: 152, y: 58, trigger: interactWell });

      // Cat-Ear Mailbox (bounces flag + rotating cute EN/VI postcard snippets!)
      this.add.ellipse(224, 94, 18, 6, 0x141a12, 0.34).setDepth(2);
      const mailbox = this.add
        .image(224, 92, 'props_extra', 1)
        .setOrigin(0.5, 0.88)
        .setDepth(92)
        .setInteractive({ useHandCursor: true });
      const interactMailbox = () => {
        if (this.photoModeActive || this.modals.isOpen()) return;
        this.shakeProp(mailbox, 1);
        sound.uiClick();
        if (this.tryPropCooldown('mailbox', 2.4)) {
          const card = MAILBOX_POSTCARDS[this.mailboxIdx % MAILBOX_POSTCARDS.length];
          this.mailboxIdx += 1;
          const msg = store.state.settings.lang === 'vi' ? card.vi : card.en;
          spawnParticleBurst(this, 224, 76, 2, 4, 0xfff0b2, 16, 98);
          spawnFloatingText(this, 224, 68, msg, card.color, 6, 18, 1650);
        }
      };
      mailbox.on('pointerup', interactMailbox);
      this.interactiveProps.push({ x: 224, y: 92, trigger: interactMailbox });

      // Fairy Mushroom Ring (forage sparkle -> +4g!)
      const mush = this.add
        .image(74, 204, 'props_extra', 2)
        .setOrigin(0.5, 0.8)
        .setDepth(204)
        .setInteractive({ useHandCursor: true });
      const interactMush = () => {
        if (this.photoModeActive || this.modals.isOpen()) return;
        this.shakeProp(mush, 1);
        sound.grassRustle();
        spawnParticleBurst(this, 74, 196, 2, 5, 0xa8f5a8, 18, 210);
        if (this.tryPropCooldown('mushroom_ring', 10)) {
          store.addCoins(4);
          sound.coin();
          const lbl = store.state.settings.lang === 'vi' ? 'Nấm rừng +4g!' : 'Mushroom +4g!';
          spawnFloatingText(this, 74, 186, lbl, '#ffe082', 7);
        }
      };
      mush.on('pointerup', interactMush);
      this.interactiveProps.push({ x: 74, y: 204, trigger: interactMush });

      // Pond Fishing Signpost (click -> leap right into FishingScene!)
      this.add.ellipse(254, 180, 18, 6, 0x141a12, 0.34).setDepth(2);
      const fishSign = this.add
        .image(254, 178, 'props_extra', 5)
        .setOrigin(0.5, 0.88)
        .setDepth(178)
        .setInteractive({ useHandCursor: true });
      fishSign.on('pointerup', () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        this.shakeProp(fishSign, 1);
        sound.waterPlop();
        this.time.delayedCall(150, () => transitionToScene(this, 'FishingScene', {}, 'bayer'));
      });
    }

    // Wildflower clusters
    const flowers: [number, number, number][] = [
      [126, 86, 0], [148, 66, 1], [94, 198, 2], [198, 182, 1],
      [234, 126, 3], [248, 212, 0], [312, 216, 3], [404, 206, 2],
      [68, 96, 1], [326, 70, 0], [186, 114, 2],
    ];
    for (const [fx, fy, fr] of flowers) {
      this.add.image(fx, fy, 'flowers', fr).setDepth(3);
    }
  }

  private addBiomeTree(
    x: number,
    y: number,
    frame: 0 | 1 | 2 | 3 | 4, // 0:pine, 1:birch, 2:willow, 3:sakura, 4:maple
    idKey: string,
    flipX = false,
  ): void {
    const hasTrees = this.textures.exists('trees_sheet');
    const shadowW = frame === 2 || frame === 3 ? 44 : 36;
    this.add.ellipse(x, y + 2, shadowW, 12, 0x161c12, 0.36).setDepth(2);
    const img = hasTrees
      ? this.add
          .image(x, y, 'trees_sheet', frame)
          .setOrigin(0.5, GROUND_ORIGIN_64)
          .setFlipX(flipX)
          .setDepth(y)
          .setInteractive({ useHandCursor: true })
      : this.add
          .image(x, y, 'tree_oak')
          .setOrigin(0.5, 0.9)
          .setFlipX(flipX)
          .setDepth(y)
          .setInteractive({ useHandCursor: true });

    this.swayTrees.push({
      img,
      phase: x * 0.037 + y * 0.021,
      amp: frame === 2 ? 1.25 : frame === 0 ? 0.75 : 1.0,
    });

    const pFrame = frame === 3 ? 4 : 1;
    const pTint =
      frame === 3 ? 0xffb8d4 : frame === 4 ? 0xe88a3c : frame === 0 ? 0x4f8a58 : frame === 2 ? 0x72b85c : 0xf0d860;
    const lootColor = frame === 3 ? '#ffd0e2' : frame === 4 ? '#ffcf70' : '#ffe070';

    const trigger = () => {
      if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
      this.shakeProp(img, 1);
      sound.grassRustle();
      spawnParticleBurst(this, x, y - 34, pFrame, 6, pTint, 26, y + 6);
      if (this.tryPropCooldown(idKey, 8)) {
        const bonus = 3 + Math.floor(Math.random() * 3); // +3..5g biome tree loot
        store.addCoins(bonus);
        sound.coin();
        const vi = store.state.settings.lang === 'vi';
        const lbl =
          frame === 3
            ? vi ? `Hoa đào +${bonus}g!` : `Blossom +${bonus}g!`
            : frame === 4
              ? vi ? `Lá phong +${bonus}g!` : `Maple +${bonus}g!`
              : frame === 1
                ? vi ? `Lá vàng +${bonus}g!` : `Gold leaf +${bonus}g!`
                : frame === 0
                  ? vi ? `Quả thông +${bonus}g!` : `Pinecone +${bonus}g!`
                  : vi ? `Lộc rừng +${bonus}g!` : `Acorn +${bonus}g!`;
        spawnFloatingText(this, Phaser.Math.Clamp(x, 38, SANCTUARY_W - 38), y - 42, lbl, lootColor, 7);
      }
    };
    img.on('pointerup', trigger);
    this.interactiveProps.push({ x, y, trigger });
  }

  private buildSanctuaryExpansionProps(): void {
    const hasStructures = this.textures.exists('structures_sheet');
    const hasExtra = this.textures.exists('props_extra');

    // === NE ZONE (480..960, 0..270): BLOSSOM ORCHARD ===
    // Arched Wooden Pond Bridge spanning the turquoise brook (cats stroll cleanly over deck!)
    if (hasStructures) {
      const bridge = this.add
        .image(BRIDGE_X, BRIDGE_Y, 'structures_sheet', 2)
        .setOrigin(0.5, GROUND_ORIGIN_64)
        .setDepth(22)
        .setInteractive({ useHandCursor: true });
      const triggerBridge = () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        this.shakeProp(bridge, 1);
        sound.uiClick();
        this.ripples.push({ x: BRIDGE_X - 6, y: BRIDGE_Y + 4, r: 2, maxR: 15, alpha: 0.78 });
        this.ripples.push({ x: BRIDGE_X + 8, y: BRIDGE_Y - 6, r: 2, maxR: 13, alpha: 0.68 });
        if (this.tryPropCooldown('orchard_bridge', 3.5)) {
          spawnFloatingText(this, BRIDGE_X, BRIDGE_Y - 38, t(store.state.settings.lang, 'bridgeToast'), '#ffe8b0', 7, 18, 1250);
        }
      };
      bridge.on('pointerup', triggerBridge);
      this.interactiveProps.push({ x: BRIDGE_X, y: BRIDGE_Y - 12, trigger: triggerBridge });

      // Blossom Flower Archway welcoming visitors along the orchard path!
      this.add.ellipse(ARCH_X, ARCH_Y + 1, 56, 10, 0x161c12, 0.28).setDepth(2);
      const arch = this.add
        .image(ARCH_X, ARCH_Y, 'structures_sheet', 3)
        .setOrigin(0.5, GROUND_ORIGIN_64)
        .setDepth(ARCH_Y)
        .setInteractive({ useHandCursor: true });
      const triggerArch = () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        this.shakeProp(arch, 1);
        sound.comboChime(4, true);
        spawnParticleBurst(this, ARCH_X, ARCH_Y - 40, 4, 10, 0xffb8d4, 30, ARCH_Y + 8);
        if (this.tryPropCooldown('flower_arch', 10)) {
          store.addCoins(5);
          sound.coin();
          spawnFloatingText(this, ARCH_X, ARCH_Y - 52, t(store.state.settings.lang, 'archToast'), '#ffd0e6', 7, 20, 1350);
        }
      };
      arch.on('pointerup', triggerArch);
      this.interactiveProps.push({ x: ARCH_X, y: ARCH_Y, trigger: triggerArch });
    }

    // 3 Grand Sakura + 2 Autumn Maple + 1 Silver Birch (+ cozy SW border sakura accent) framing Blossom Orchard
    this.addBiomeTree(526, 86, 3, 'ne_sakura_0', false);
    this.addBiomeTree(654, 80, 3, 'ne_sakura_1', true);
    this.addBiomeTree(846, 94, 3, 'ne_sakura_2', false);
    this.addBiomeTree(794, 216, 1, 'ne_birch_0', true);
    this.addBiomeTree(892, 166, 4, 'ne_maple_0', false);
    this.addBiomeTree(524, 210, 4, 'ne_maple_1', false);

    if (hasExtra) {
      for (const fx of [590, 620, 804, 834]) {
        this.add.image(fx, 62, 'props_extra', 3).setOrigin(0.5, 0.85).setDepth(62);
      }
      const neMush = this.add
        .image(872, 218, 'props_extra', 2)
        .setOrigin(0.5, 0.8)
        .setDepth(218)
        .setInteractive({ useHandCursor: true });
      const triggerNeMush = () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        this.shakeProp(neMush, 1);
        sound.grassRustle();
        spawnParticleBurst(this, 872, 210, 4, 5, 0xffc4db, 18, 224);
        if (this.tryPropCooldown('ne_mush', 10)) {
          store.addCoins(4);
          sound.coin();
          const lbl = store.state.settings.lang === 'vi' ? 'Nấm đào +4g!' : 'Truffle +4g!';
          spawnFloatingText(this, 872, 200, lbl, '#ffe082', 7);
        }
      };
      neMush.on('pointerup', triggerNeMush);
      this.interactiveProps.push({ x: 872, y: 218, trigger: triggerNeMush });
    }
    this.add.image(686, 108, 'rock_moss', 0).setOrigin(0.5, 0.82).setDepth(108);
    this.add.image(770, 188, 'rock_moss', 1).setOrigin(0.5, 0.82).setDepth(188);
    this.add.image(912, 92, 'bush_moss').setOrigin(0.5, 0.88).setDepth(92);

    // === SW ZONE (0..480, 270..540): COTTAGE HILL ===
    if (hasStructures) {
      this.add.ellipse(COTTAGE_X, COTTAGE_Y + 3, 68, 16, 0x161c12, 0.42).setDepth(2);
      const cottage = this.add
        .image(COTTAGE_X, COTTAGE_Y, 'structures_sheet', 0)
        .setOrigin(0.5, GROUND_ORIGIN_64)
        .setDepth(COTTAGE_Y)
        .setInteractive({ useHandCursor: true });
      this.cottageImg = cottage;

      // Concentric soft circular amber window & porch aura graphics (drawn cleanly when lit!)
      this.cottageGlowGfx = this.add.graphics().setDepth(COTTAGE_Y + 1);

      const enterCottage = () => {
        if (this.photoModeActive || this.isAnyOverlayOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        sound.unlock();
        sound.doorChime();
        this.shakeProp(cottage, 1);
        spawnParticleBurst(this, COTTAGE_X, COTTAGE_Y - 14, 2, 7, 0xffe482, 24, COTTAGE_Y + 6);
        this.time.delayedCall(120, () => {
          transitionToScene(this, 'CottageScene', {}, 'iris');
        });
      };
      const toggleCottageLight = () => {
        if (this.photoModeActive || this.isAnyOverlayOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        this.setCottageLit();
        this.shakeProp(cottage, 1);
        sound.comboChime(6, true);
        for (let i = 0; i < 4; i++) {
          this.spawnSmokePuff(COTTAGE_X + 21 + (i - 1.5) * 2, COTTAGE_Y - 56 - i * 3, true);
        }
        spawnParticleBurst(this, COTTAGE_X, COTTAGE_Y - 26, 2, 7, 0xffe482, 26, COTTAGE_Y + 6);
        const lang = store.state.settings.lang;
        if (this.tryPropCooldown('cat_cottage', 12)) {
          store.addCoins(8);
          sound.coin();
          spawnFloatingText(this, COTTAGE_X, COTTAGE_Y - 56, t(lang, 'cottageToast'), '#ffe47a', 7, 20, 1450);
        } else {
          const isLitNow = this.cottageLitOverride ?? this.lastActiveMood === 'night';
          const lbl = isLitNow
            ? lang === 'vi' ? 'Đèn nhà BẬT' : 'Windows LIT'
            : lang === 'vi' ? 'Đèn nhà TẮT' : 'Windows DIM';
          spawnFloatingText(this, COTTAGE_X, COTTAGE_Y - 56, lbl, isLitNow ? '#ffe89a' : '#d5cde0', 7, 18, 1100);
        }
      };
      const doorHint = makePixelText(
        this,
        COTTAGE_X,
        COTTAGE_Y - 58,
        t(store.state.settings.lang, 'cottageEnterHint'),
        { color: '#ffe994', originX: 0.5, originY: 1, depth: COTTAGE_Y + 20 },
      ).setVisible(false);
      cottage.on('pointerover', () => {
        if (!this.photoModeActive && !this.isAnyOverlayOpen()) doorHint.setVisible(true);
      });
      cottage.on('pointerout', () => doorHint.setVisible(false));
      cottage.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (ptr.rightButtonReleased()) {
          toggleCottageLight();
        } else {
          enterCottage();
        }
      });
      this.interactiveProps.push({ x: COTTAGE_X, y: COTTAGE_Y, trigger: enterCottage });

      // Seed 3 gentle starting chimney smoke puffs so SW screenshots immediately feel cozy!
      for (let i = 0; i < 3; i++) {
        this.spawnSmokePuff(COTTAGE_X + 21 + i * 3, COTTAGE_Y - 58 - i * 9, false);
      }
    }

    // Weeping Willow, Silver Birch, Evergreen Pine & Autumn Maple surrounding Cottage Hill
    this.addBiomeTree(96, 358, 2, 'sw_willow_0', false);
    this.addBiomeTree(376, 366, 2, 'sw_willow_1', true);
    this.addBiomeTree(120, 488, 2, 'sw_willow_2', false);
    this.addBiomeTree(152, 336, 1, 'sw_birch_0', false);
    this.addBiomeTree(318, 332, 1, 'sw_birch_1', true);
    this.addBiomeTree(418, 456, 4, 'sw_maple_0', false);
    this.addBiomeTree(52, 432, 0, 'sw_pine_0', true);

    if (hasExtra) {
      // Frame the west curve of the cottage footpath cleanly outside the trail edge (x=134)
      for (const fx of [134, 276, 306]) {
        this.add.image(fx, 388, 'props_extra', 3).setOrigin(0.5, 0.85).setDepth(388);
      }
      // Cottage mailbox with rotating postcards
      this.add.ellipse(264, 412, 18, 6, 0x141a12, 0.34).setDepth(2);
      const swMail = this.add
        .image(264, 410, 'props_extra', 1)
        .setOrigin(0.5, 0.88)
        .setDepth(410)
        .setInteractive({ useHandCursor: true });
      const triggerSwMail = () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        this.shakeProp(swMail, 1);
        sound.uiClick();
        if (this.tryPropCooldown('sw_mailbox', 2.4)) {
          const card = MAILBOX_POSTCARDS[this.mailboxIdx % MAILBOX_POSTCARDS.length];
          this.mailboxIdx += 1;
          spawnParticleBurst(this, 264, 394, 2, 4, 0xfff0b2, 16, 416);
          spawnFloatingText(this, 264, 386, store.state.settings.lang === 'vi' ? card.vi : card.en, card.color, 6, 18, 1650);
        }
      };
      swMail.on('pointerup', triggerSwMail);
      this.interactiveProps.push({ x: 264, y: 410, trigger: triggerSwMail });

      // Decorative flower barrel accent tucked snugly beside cottage porch clear of west footpath
      if (this.textures.exists('decor_2')) {
        this.add.ellipse(185, 394, 20, 6, 0x141a12, 0.3).setDepth(2);
        this.add.image(185, 392, 'decor_2', 4).setOrigin(0.5, 0.91).setDepth(392);
      }
      const swMush = this.add
        .image(344, 470, 'props_extra', 2)
        .setOrigin(0.5, 0.8)
        .setDepth(470)
        .setInteractive({ useHandCursor: true });
      const triggerSwMush = () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        this.shakeProp(swMush, 1);
        sound.grassRustle();
        spawnParticleBurst(this, 344, 462, 2, 5, 0xa8f5a8, 18, 476);
        if (this.tryPropCooldown('sw_mush', 10)) {
          store.addCoins(4);
          sound.coin();
          const lbl = store.state.settings.lang === 'vi' ? 'Nấm vườn +4g!' : 'Mushroom +4g!';
          spawnFloatingText(this, 344, 452, lbl, '#ffe082', 7);
        }
      };
      swMush.on('pointerup', triggerSwMush);
      this.interactiveProps.push({ x: 344, y: 470, trigger: triggerSwMush });
    }
    const swBushes: readonly [number, number][] = [[68, 382], [398, 408]];
    swBushes.forEach(([bx, by], idx) => {
      const bush = this.add.image(bx, by, 'bush_moss').setOrigin(0.5, 0.88).setDepth(by).setInteractive({ useHandCursor: true });
      const triggerBush = () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        this.shakeProp(bush, 1);
        sound.grassRustle();
        spawnParticleBurst(this, bx, by - 10, 1, 4, 0x8bc256, 18, by + 3);
        if (this.tryPropCooldown(`sw_bush_${idx}`, 7)) {
          this.flushButterfly(bx, by - 12);
          store.addCoins(2);
          sound.coin();
          const lbl = store.state.settings.lang === 'vi' ? 'Bướm bay +2g!' : 'Flutter +2g!';
          spawnFloatingText(this, bx, by - 18, lbl, '#ffd4e5', 7);
        }
      };
      bush.on('pointerup', triggerBush);
      this.interactiveProps.push({ x: bx, y: by, trigger: triggerBush });
    });
    this.add.ellipse(298, 488, 36, 9, 0x141a12, 0.34).setDepth(2);
    this.add.image(298, 486, 'fallen_log').setOrigin(0.5, 0.85).setDepth(486);

    // === SE ZONE (480..960, 270..540): WHISPERING PINES & TIDE COVE ===
    this.addBiomeTree(526, 342, 0, 'se_pine_0', false);
    this.addBiomeTree(584, 318, 0, 'se_pine_1', true);
    this.addBiomeTree(658, 332, 0, 'se_pine_2', false);
    this.addBiomeTree(896, 336, 0, 'se_pine_3', true);
    this.addBiomeTree(520, 474, 0, 'se_pine_4', false);
    this.addBiomeTree(904, 466, 0, 'se_pine_5', true);
    this.addBiomeTree(618, 468, 2, 'se_willow_0', false);
    this.addBiomeTree(722, 326, 1, 'se_birch_1', true);

    // Crackling rustic stone campfire ring (interactive stoke!)
    const ringG = this.add.graphics().setDepth(CAMPFIRE_Y - 1);
    ringG.fillStyle(0x160f1c, 0.38);
    ringG.fillEllipse(CAMPFIRE_X, CAMPFIRE_Y + 3, 30, 12);
    ringG.fillStyle(0x261614, 1);
    ringG.fillEllipse(CAMPFIRE_X, CAMPFIRE_Y, 18, 9);
    const stonePts: readonly [number, number][] = [
      [-10, 0], [-7, -4], [0, -5], [7, -4], [10, 0], [7, 4], [0, 5], [-7, 4],
    ];
    for (const [ox, oy] of stonePts) {
      ringG.fillStyle(0x1c1420, 1);
      ringG.fillCircle(CAMPFIRE_X + ox, CAMPFIRE_Y + oy, 3);
      ringG.fillStyle(0x78767e, 1);
      ringG.fillCircle(CAMPFIRE_X + ox, CAMPFIRE_Y + oy - 1, 2);
    }
    // Crossed firewood logs inside stone ring
    ringG.fillStyle(0x523120, 1);
    ringG.fillRect(CAMPFIRE_X - 6, CAMPFIRE_Y - 1, 12, 3);
    ringG.fillStyle(0x6e432a, 1);
    ringG.fillRect(CAMPFIRE_X - 4, CAMPFIRE_Y - 2, 8, 2);
    const campHit = this.add
      .rectangle(CAMPFIRE_X, CAMPFIRE_Y - 4, 30, 26, 0, 0)
      .setDepth(CAMPFIRE_Y + 2)
      .setInteractive({ useHandCursor: true });
    const triggerCamp = () => {
      if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
      sound.grassRustle();
      spawnParticleBurst(this, CAMPFIRE_X, CAMPFIRE_Y - 8, 7, 7, 0xffa642, 24, CAMPFIRE_Y + 6);
      if (this.tryPropCooldown('se_campfire', 10)) {
        store.addCoins(3);
        sound.coin();
        const lbl = store.state.settings.lang === 'vi' ? 'Ấm áp +3g!' : 'Cozy glow +3g!';
        spawnFloatingText(this, CAMPFIRE_X, CAMPFIRE_Y - 22, lbl, '#ffcf70', 7);
      }
    };
    campHit.on('pointerup', triggerCamp);
    this.interactiveProps.push({ x: CAMPFIRE_X, y: CAMPFIRE_Y, trigger: triggerCamp });

    // Hollow mossy camp log beside the fire
    this.add.ellipse(558, 425, 38, 10, 0x141a12, 0.36).setDepth(2);
    const seLog = this.add
      .image(558, 424, 'fallen_log')
      .setOrigin(0.5, 0.85)
      .setFlipX(true)
      .setDepth(424)
      .setInteractive({ useHandCursor: true });
    const triggerSeLog = () => {
      if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
      this.shakeProp(seLog, 1);
      sound.grassRustle();
      spawnParticleBurst(this, 558, 416, 2, 4, 0xffe478, 18, 428);
      if (this.tryPropCooldown('se_log', 10)) {
        store.addCoins(4);
        sound.coin();
        const lbl = store.state.settings.lang === 'vi' ? 'Bọ gỗ +4g!' : 'Beetle +4g!';
        spawnFloatingText(this, 558, 406, lbl, '#9cf0ff', 7);
      }
    };
    seLog.on('pointerup', triggerSeLog);
    this.interactiveProps.push({ x: 558, y: 424, trigger: triggerSeLog });

    // Tide Cove wooden Fishing Signpost (tap -> launch FishingScene!)
    if (hasExtra) {
      this.add.ellipse(694, 444, 18, 6, 0x141a12, 0.34).setDepth(2);
      const coveSign = this.add
        .image(694, 442, 'props_extra', 5)
        .setOrigin(0.5, 0.88)
        .setDepth(442)
        .setInteractive({ useHandCursor: true });
      coveSign.on('pointerup', () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
        this.shakeProp(coveSign, 1);
        sound.waterPlop();
        this.time.delayedCall(150, () => transitionToScene(this, 'FishingScene', {}, 'bayer'));
      });
    }
    this.add.image(862, 378, 'rock_moss', 0).setOrigin(0.5, 0.82).setDepth(378);
    this.add.image(716, 372, 'rock_moss', 1).setOrigin(0.5, 0.82).setDepth(372);
    this.add.image(886, 428, 'bush_moss').setOrigin(0.5, 0.88).setDepth(428);

    // Glowing Crystal Cavern entrance arch nestled beneath Whispering Pines (tap -> CavernScene!)
    const CAVE_X = 626;
    const CAVE_Y = 356;
    const caveG = this.add.graphics().setDepth(CAVE_Y);
    // Soft grounded shadow + subtle concentric amethyst/lantern magic aura
    caveG.fillStyle(0x141812, 0.42);
    caveG.fillEllipse(CAVE_X, CAVE_Y + 3, 46, 12);
    caveG.fillStyle(0x9b5de5, 0.12);
    caveG.fillCircle(CAVE_X, CAVE_Y - 12, 24);
    caveG.fillStyle(0xc585ff, 0.16);
    caveG.fillCircle(CAVE_X, CAVE_Y - 11, 14);
    // Outer dark ink rocky mound silhouette (#1c1420)
    caveG.fillStyle(0x1c1420, 1);
    caveG.fillRoundedRect(CAVE_X - 21, CAVE_Y - 27, 42, 28, 12);
    caveG.fillCircle(CAVE_X - 15, CAVE_Y - 8, 8);
    caveG.fillCircle(CAVE_X + 15, CAVE_Y - 8, 8);
    // Layered cool slate-indigo cavern rock shading
    caveG.fillStyle(0x464257, 1);
    caveG.fillRoundedRect(CAVE_X - 19, CAVE_Y - 25, 38, 25, 11);
    caveG.fillStyle(0x5c5770, 1);
    caveG.fillRoundedRect(CAVE_X - 17, CAVE_Y - 24, 34, 15, 9);
    caveG.fillStyle(0x75708c, 1);
    caveG.fillRect(CAVE_X - 11, CAVE_Y - 23, 20, 3);
    // Moss cap tufts along ridge
    caveG.fillStyle(0x3f6e46, 1);
    caveG.fillRect(CAVE_X - 14, CAVE_Y - 25, 9, 4);
    caveG.fillRect(CAVE_X + 4, CAVE_Y - 24, 10, 3);
    caveG.fillStyle(0x699e57, 1);
    caveG.fillRect(CAVE_X - 12, CAVE_Y - 25, 6, 2);
    caveG.fillRect(CAVE_X + 6, CAVE_Y - 24, 6, 2);
    // Deep recessed cave portal archway
    caveG.fillStyle(0x120d1c, 1);
    caveG.fillRoundedRect(CAVE_X - 10, CAVE_Y - 17, 20, 18, 7);
    caveG.fillStyle(0x231738, 1);
    caveG.fillRect(CAVE_X - 7, CAVE_Y - 12, 14, 12);
    caveG.fillStyle(0x3e2561, 0.7);
    caveG.fillRect(CAVE_X - 4, CAVE_Y - 8, 8, 8);
    // Oak mine-shaft timber frame beams
    caveG.fillStyle(0x1c1420, 1);
    caveG.fillRect(CAVE_X - 12, CAVE_Y - 18, 4, 18);
    caveG.fillRect(CAVE_X + 8, CAVE_Y - 18, 4, 18);
    caveG.fillRect(CAVE_X - 14, CAVE_Y - 20, 28, 4);
    caveG.fillStyle(0x875532, 1);
    caveG.fillRect(CAVE_X - 11, CAVE_Y - 17, 2, 16);
    caveG.fillRect(CAVE_X + 9, CAVE_Y - 17, 2, 16);
    caveG.fillRect(CAVE_X - 13, CAVE_Y - 19, 26, 2);
    // Glowing amethyst (left) & moss-jade (right) crystal clusters
    caveG.fillStyle(0x1c1420, 1);
    caveG.fillTriangle(CAVE_X - 19, CAVE_Y - 1, CAVE_X - 14, CAVE_Y - 13, CAVE_X - 10, CAVE_Y - 1);
    caveG.fillStyle(0xc585ff, 1);
    caveG.fillTriangle(CAVE_X - 17, CAVE_Y - 2, CAVE_X - 14, CAVE_Y - 11, CAVE_X - 12, CAVE_Y - 2);
    caveG.fillStyle(0xf0d6ff, 1);
    caveG.fillRect(CAVE_X - 15, CAVE_Y - 9, 1, 4);
    caveG.fillStyle(0x1c1420, 1);
    caveG.fillTriangle(CAVE_X + 10, CAVE_Y - 1, CAVE_X + 15, CAVE_Y - 12, CAVE_X + 19, CAVE_Y - 1);
    caveG.fillStyle(0x5be39d, 1);
    caveG.fillTriangle(CAVE_X + 12, CAVE_Y - 2, CAVE_X + 15, CAVE_Y - 10, CAVE_X + 17, CAVE_Y - 2);
    caveG.fillStyle(0xd9ffec, 1);
    caveG.fillRect(CAVE_X + 14, CAVE_Y - 8, 1, 4);
    // Tiny warm hanging brass lantern in the top center of the beam
    caveG.fillStyle(0xffd54a, 0.28);
    caveG.fillCircle(CAVE_X, CAVE_Y - 13, 6);
    caveG.fillStyle(0x1c1420, 1);
    caveG.fillRect(CAVE_X - 2, CAVE_Y - 16, 4, 5);
    caveG.fillStyle(0xffe57a, 1);
    caveG.fillRect(CAVE_X - 1, CAVE_Y - 15, 2, 3);

    const caveHint = makePixelText(
      this,
      CAVE_X,
      CAVE_Y - 30,
      t(store.state.settings.lang, 'cavernEnterHint'),
      { color: '#e6c7ff', originX: 0.5, originY: 1, depth: CAVE_Y + 20 },
    ).setVisible(false);
    const enterCavern = () => {
      if (this.photoModeActive || this.isAnyOverlayOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
      sound.unlock();
      sound.crystalChime(2);
      spawnParticleBurst(this, CAVE_X, CAVE_Y - 10, 2, 8, 0xc585ff, 26, CAVE_Y + 6);
      this.time.delayedCall(120, () => {
        transitionToScene(this, 'CavernScene', {}, 'iris');
      });
    };
    const caveHit = this.add
      .rectangle(CAVE_X, CAVE_Y - 13, 44, 30, 0x000000, 0)
      .setDepth(CAVE_Y + 2)
      .setInteractive({ useHandCursor: true });
    caveHit.on('pointerover', () => {
      if (!this.photoModeActive && !this.isAnyOverlayOpen()) caveHint.setVisible(true);
    });
    caveHit.on('pointerout', () => caveHint.setVisible(false));
    caveHit.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      if (!ptr.rightButtonReleased()) enterCavern();
    });
    this.interactiveProps.push({ x: CAVE_X, y: CAVE_Y, trigger: enterCavern });

    // Extra wildflower clusters sprinkled across NE, SW, SE zones
    const extraFlowers: readonly [number, number, number][] = [
      // NE Orchard blossoms
      [548, 122, 1], [608, 168, 2], [652, 134, 0], [786, 118, 2], [818, 178, 1], [866, 136, 3], [568, 198, 0],
      // SW Cottage garden
      [182, 412, 0], [248, 418, 2], [148, 456, 1], [292, 404, 3], [336, 384, 0], [198, 466, 2], [84, 416, 1],
      // SE Tide Cove
      [574, 388, 3], [628, 382, 0], [674, 456, 1], [744, 474, 3], [858, 468, 0],
    ];
    for (const [fx, fy, fr] of extraFlowers) {
      this.add.image(fx, fy, 'flowers', fr).setDepth(3);
    }
  }

  private spawnSmokePuff(x: number, y: number, burst: boolean): void {
    if (this.smokePuffs.length >= 24) this.smokePuffs.shift();
    this.smokePuffs.push({
      x,
      y,
      vx: 4 + (Math.random() - 0.3) * (burst ? 10 : 4),
      vy: -(burst ? 18 + Math.random() * 8 : 10 + Math.random() * 6),
      r: burst ? 3 : 2,
      maxR: burst ? 8 : 6,
      age: 0,
      life: burst ? 1.45 : 1.7 + Math.random() * 0.6,
      color: 0xf4eee6,
      alpha: burst ? 0.45 : 0.3,
    });
  }

  private buildWildlifeCritters(): void {
    const hasBase = this.textures.exists('critters_sheet');
    const hasExtra = this.textures.exists('critters_extra');
    if (!hasBase && !hasExtra) return;

    if (hasBase) {
      // Butterflies (0: gold, 1: sakura, 2: sky) across NW Meadow, NE Orchard, SW Cottage & SE Pines!
      const butterflies: readonly [number, number, number][] = [
        // NW classic meadow butterflies (preserved!)
        [0, 120, 122],
        [1, 198, 174],
        [2, 92, 190],
        // NE Blossom Orchard sakura butterflies (2)
        [1, 622, 118],
        [1, 842, 126],
        // SW Cottage garden golden butterfly
        [0, 196, 412],
        // SE Pine Cove sky butterfly
        [2, 636, 386],
      ];
      butterflies.forEach(([col, bx, by], idx) => {
        const img = this.add.image(bx, by, 'critters_sheet', col).setDepth(580);
        this.critters.push({
          kind: 'butterfly',
          sheet: 'critters_sheet',
          rowStride: 6,
          col,
          img,
          baseX: bx,
          baseY: by,
          x: bx,
          y: by,
          phase: idx * 2.1,
          speed: 1.0 + (idx % 3) * 0.22,
          animRate: 9.5,
          orbitRx: 26 + (idx % 3) * 7,
          orbitRy: 14 + (idx % 3) * 4,
          rippleTimer: 0,
          zipTimer: 0,
          targetX: bx,
          targetY: by,
        });
      });

      // Emerald dragonflies (col 3) darting across NW Pond reeds & NE Orchard Brook
      const dragonflies: readonly [number, number, number, number][] = [
        [POND_CX, POND_CY - 12, 58, 24],
        [734, 114, 24, 38],
      ];
      dragonflies.forEach(([cx, cy, rx, ry], idx) => {
        const dfImg = this.add.image(cx - 18, cy - 10, 'critters_sheet', 3).setDepth(584);
        this.critters.push({
          kind: 'dragonfly',
          sheet: 'critters_sheet',
          rowStride: 6,
          col: 3,
          img: dfImg,
          baseX: cx,
          baseY: cy,
          x: cx - 18,
          y: cy - 10,
          phase: 0.7 + idx * 1.9,
          speed: 85,
          animRate: 18,
          orbitRx: rx,
          orbitRy: ry,
          rippleTimer: 0,
          zipTimer: 1.2 + idx * 0.6,
          targetX: cx + 18,
          targetY: cy - 8,
        });
      });

      // 1 adorable pond frog (col 4) perched on NW lily pad near (284, 131), clickable!
      const frogImg = this.add
        .image(284, 128, 'critters_sheet', 4)
        .setOrigin(0.5, 0.78)
        .setDepth(132)
        .setInteractive({ useHandCursor: true });
      frogImg.on('pointerup', () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag) return;
        sound.koiSplash();
        this.ripples.push({ x: 284, y: 131, r: 2, maxR: 15, alpha: 0.85 });
        this.tweens.killTweensOf(frogImg);
        frogImg.setFrame(10);
        this.tweens.add({
          targets: frogImg,
          y: 117,
          duration: 130,
          yoyo: true,
          ease: 'Quad.Out',
          onComplete: () => {
            if (frogImg.active) frogImg.setFrame(4);
          },
        });
        if (this.tryPropCooldown('pond_frog', 6)) {
          store.addCoins(2);
          sound.coin();
          const lbl = store.state.settings.lang === 'vi' ? 'Ộp ộp! +2g' : 'Ribbit! +2g';
          spawnFloatingText(this, 284, 112, lbl, '#9ef5a8', 7);
        }
      });
      this.critters.push({
        kind: 'frog',
        sheet: 'critters_sheet',
        rowStride: 6,
        col: 4,
        img: frogImg,
        baseX: 284,
        baseY: 128,
        x: 284,
        y: 128,
        phase: 0,
        speed: 0,
        animRate: 1.4,
        orbitRx: 0,
        orbitRy: 0,
        rippleTimer: 0,
        zipTimer: 0,
        targetX: 284,
        targetY: 128,
      });

      // 1 cute white pond duck (col 5) paddling in open NW northern-center teal water
      const duckStartX = POND_CX + 26;
      const duckStartY = POND_CY - 10;
      const duckImg = this.add
        .image(duckStartX, duckStartY, 'critters_sheet', 5)
        .setOrigin(0.5, 0.75)
        .setDepth(duckStartY + 2)
        .setInteractive({ useHandCursor: true });
      const duckCritter: WildlifeCritter = {
        kind: 'duck',
        sheet: 'critters_sheet',
        rowStride: 6,
        col: 5,
        img: duckImg,
        baseX: POND_CX + 2,
        baseY: POND_CY - 12,
        x: duckStartX,
        y: duckStartY,
        phase: 0.4,
        speed: 0.42,
        animRate: 3.2,
        orbitRx: 34,
        orbitRy: 11,
        rippleTimer: 0.6,
        zipTimer: 0,
        targetX: POND_CX,
        targetY: POND_CY - 12,
      };
      duckImg.on('pointerup', () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag) return;
        sound.koiSplash();
        this.ripples.push({ x: duckCritter.x, y: duckCritter.y + 3, r: 2, maxR: 16, alpha: 0.85 });
        this.shakeProp(duckImg, 1);
        spawnParticleBurst(this, duckCritter.x, duckCritter.y - 8, 0, 3, 0xff9ec4, 16, 200);
        if (this.tryPropCooldown('pond_duck', 6)) {
          store.addCoins(2);
          sound.coin();
          const lbl = store.state.settings.lang === 'vi' ? 'Cạp cạp! +2g' : 'Quack! +2g';
          spawnFloatingText(this, duckCritter.x, duckCritter.y - 14, lbl, '#fff4b8', 7);
        }
      });
      this.critters.push(duckCritter);

      // 1 adorable yellow baby duckling trailing gently behind NW pond duck on safe northern open water!
      if (hasExtra) {
        const nwLag = 0.48;
        const p = duckCritter.phase - nwLag;
        const dlX = duckCritter.baseX + Math.cos(p) * duckCritter.orbitRx;
        const dlY = duckCritter.baseY + Math.sin(p) * duckCritter.orbitRy;
        const dlImg = this.add
          .image(Math.round(dlX), Math.round(dlY), 'critters_extra', 0)
          .setOrigin(0.5, 0.76)
          .setDepth(Math.round(dlY) + 1)
          .setInteractive({ useHandCursor: true });
        const nwDuckling: WildlifeCritter = {
          kind: 'duckling',
          sheet: 'critters_extra',
          rowStride: 4,
          col: 0,
          img: dlImg,
          baseX: duckCritter.baseX,
          baseY: duckCritter.baseY,
          x: dlX,
          y: dlY,
          phase: nwLag,
          speed: duckCritter.speed,
          animRate: 4.5,
          orbitRx: duckCritter.orbitRx,
          orbitRy: duckCritter.orbitRy,
          rippleTimer: 1.0,
          zipTimer: 0,
          targetX: dlX,
          targetY: dlY,
          followCritter: duckCritter,
        };
        dlImg.on('pointerup', () => {
          if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag) return;
          sound.koiSplash();
          this.ripples.push({ x: nwDuckling.x, y: nwDuckling.y + 3, r: 1.5, maxR: 12, alpha: 0.78 });
          this.shakeProp(dlImg, 1);
          spawnParticleBurst(this, nwDuckling.x, nwDuckling.y - 6, 0, 2, 0xffe478, 14, Math.round(nwDuckling.y) + 8);
          if (this.tryPropCooldown('pond_duckling_nw', 6)) {
            store.addCoins(2);
            sound.coin();
            const lbl = store.state.settings.lang === 'vi' ? 'Chíp chíp! +2g' : 'Peep! +2g';
            spawnFloatingText(this, nwDuckling.x, nwDuckling.y - 12, lbl, '#fff4b8', 7);
          }
        });
        this.critters.push(nwDuckling);
      }

      // SE Tide Cove paddling Mother Duck (col 5) + 2 tiny Yellow Baby Ducklings trailing behind her!
      const coveDuckPhase = 0.6;
      const coveDuckBaseX = COVE_CX - 2;
      const coveDuckBaseY = COVE_CY - 4;
      const coveDuckX = coveDuckBaseX + Math.cos(coveDuckPhase) * 30;
      const coveDuckY = coveDuckBaseY + Math.sin(coveDuckPhase) * 12;
      const coveDuckImg = this.add
        .image(Math.round(coveDuckX), Math.round(coveDuckY), 'critters_sheet', 5)
        .setOrigin(0.5, 0.75)
        .setDepth(Math.round(coveDuckY) + 2)
        .setInteractive({ useHandCursor: true });
      const coveDuck: WildlifeCritter = {
        kind: 'duck',
        sheet: 'critters_sheet',
        rowStride: 6,
        col: 5,
        img: coveDuckImg,
        baseX: coveDuckBaseX,
        baseY: coveDuckBaseY,
        x: coveDuckX,
        y: coveDuckY,
        phase: coveDuckPhase,
        speed: 0.36,
        animRate: 3.0,
        orbitRx: 30,
        orbitRy: 12,
        rippleTimer: 0.7,
        zipTimer: 0,
        targetX: coveDuckBaseX,
        targetY: coveDuckBaseY,
      };
      coveDuckImg.on('pointerup', () => {
        if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag) return;
        sound.koiSplash();
        this.ripples.push({ x: coveDuck.x, y: coveDuck.y + 3, r: 2, maxR: 16, alpha: 0.85 });
        this.shakeProp(coveDuckImg, 1);
        spawnParticleBurst(this, coveDuck.x, coveDuck.y - 8, 0, 3, 0xff9ec4, 16, Math.round(coveDuck.y) + 8);
        if (this.tryPropCooldown('cove_duck', 6)) {
          store.addCoins(2);
          sound.coin();
          const lbl = store.state.settings.lang === 'vi' ? 'Cạp cạp! +2g' : 'Quack! +2g';
          spawnFloatingText(this, coveDuck.x, coveDuck.y - 14, lbl, '#fff4b8', 7);
        }
      });
      this.critters.push(coveDuck);

      if (hasExtra) {
        ([0.46, 0.90] as const).forEach((lag, idx) => {
          const p = coveDuckPhase - lag;
          const dx = coveDuckBaseX + Math.cos(p) * 30;
          const dy = coveDuckBaseY + Math.sin(p) * 12;
          const dImg = this.add
            .image(Math.round(dx), Math.round(dy), 'critters_extra', 0)
            .setOrigin(0.5, 0.76)
            .setDepth(Math.round(dy) + 1)
            .setInteractive({ useHandCursor: true });
          const duckling: WildlifeCritter = {
            kind: 'duckling',
            sheet: 'critters_extra',
            rowStride: 4,
            col: 0,
            img: dImg,
            baseX: coveDuckBaseX,
            baseY: coveDuckBaseY,
            x: dx,
            y: dy,
            phase: lag, // trailing angular offset behind Mother Duck
            speed: 0.36,
            animRate: 4.4,
            orbitRx: 30,
            orbitRy: 12,
            rippleTimer: 0.9 + idx * 0.4,
            zipTimer: 0,
            targetX: dx,
            targetY: dy,
            followCritter: coveDuck,
          };
          dImg.on('pointerup', () => {
            if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag) return;
            sound.koiSplash();
            this.ripples.push({ x: duckling.x, y: duckling.y + 3, r: 1.5, maxR: 12, alpha: 0.78 });
            this.shakeProp(dImg, 1);
            spawnParticleBurst(this, duckling.x, duckling.y - 6, 0, 2, 0xffe478, 14, Math.round(duckling.y) + 8);
            if (this.tryPropCooldown(`cove_duckling_${idx}`, 6)) {
              store.addCoins(2);
              sound.coin();
              const lbl = store.state.settings.lang === 'vi' ? 'Chíp chíp! +2g' : 'Peep! +2g';
              spawnFloatingText(this, duckling.x, duckling.y - 12, lbl, '#fff099', 7);
            }
          });
          this.critters.push(duckling);
        });
      }
    }

    if (hasExtra) {
      // NE Blossom Orchard: 2 hovering Golden Bumblebees (col 3, frames [3, 7])
      const bees: readonly [number, number, number, number][] = [
        [592, 130, 22, 10],
        [822, 148, 24, 12],
      ];
      bees.forEach(([bx, by, rx, ry], idx) => {
        const bImg = this.add
          .image(bx, by, 'critters_extra', 3)
          .setDepth(585)
          .setInteractive({ useHandCursor: true });
        const bee: WildlifeCritter = {
          kind: 'bee',
          sheet: 'critters_extra',
          rowStride: 4,
          col: 3,
          img: bImg,
          baseX: bx,
          baseY: by,
          x: bx,
          y: by,
          phase: idx * 2.4,
          speed: 1.55 + idx * 0.25,
          animRate: 18,
          orbitRx: rx,
          orbitRy: ry,
          rippleTimer: 0,
          zipTimer: 0,
          targetX: bx,
          targetY: by,
        };
        bImg.on('pointerup', () => {
          if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag) return;
          sound.uiHover();
          this.shakeProp(bImg, 1);
          spawnParticleBurst(this, bee.x, bee.y - 4, 2, 4, 0xffe678, 16, 590);
          if (this.tryPropCooldown(`orchard_bee_${idx}`, 6)) {
            store.addCoins(2);
            sound.coin();
            const lbl = store.state.settings.lang === 'vi' ? 'Vo ve! +2g' : 'Bzzz! +2g';
            spawnFloatingText(this, bee.x, bee.y - 12, lbl, '#ffe985', 7);
          }
        });
        this.critters.push(bee);
      });

      // SW Cottage Hill: 2 animated Red Woodland Squirrels (col 2, frames [2, 6]) scurrying near trunks
      const squirrels: readonly [number, number, number, number][] = [
        [118, 386, 26, 12],
        [364, 392, 26, 12],
      ];
      squirrels.forEach(([sx, sy, rx, ry], idx) => {
        const sImg = this.add
          .image(sx, sy, 'critters_extra', 2)
          .setOrigin(0.5, 0.85)
          .setDepth(sy)
          .setInteractive({ useHandCursor: true });
        const sq: WildlifeCritter = {
          kind: 'squirrel',
          sheet: 'critters_extra',
          rowStride: 4,
          col: 2,
          img: sImg,
          baseX: sx,
          baseY: sy,
          x: sx,
          y: sy,
          phase: idx * 1.8,
          speed: 44,
          animRate: 10,
          orbitRx: rx,
          orbitRy: ry,
          rippleTimer: 0,
          zipTimer: 1.0 + idx * 0.8,
          targetX: sx + (idx === 0 ? 18 : -18),
          targetY: sy + 4,
        };
        const triggerSq = () => {
          if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag) return;
          sound.grassRustle();
          this.tweens.killTweensOf(sImg);
          sImg.setFrame(6);
          this.tweens.add({
            targets: sImg,
            y: Math.round(sq.y - 10),
            duration: 120,
            yoyo: true,
            ease: 'Quad.Out',
          });
          spawnParticleBurst(this, sq.x, sq.y - 8, 1, 4, 0xe89b4c, 18, Math.round(sq.y) + 6);
          if (this.tryPropCooldown(`sw_squirrel_${idx}`, 7)) {
            store.addCoins(3);
            sound.coin();
            const lbl = store.state.settings.lang === 'vi' ? 'Sóc nâu +3g!' : 'Chitter! +3g';
            spawnFloatingText(this, sq.x, sq.y - 18, lbl, '#ffd285', 7);
          }
        };
        sImg.on('pointerup', triggerSq);
        this.interactiveProps.push({ x: sx, y: sy, trigger: triggerSq });
        this.critters.push(sq);
      });

      // SE Tide Cove: 2 scuttling Shoreline Coral Crabs (col 1, frames [1, 5]) on sandy/mossy rim (clear of coveBadge!)
      const crabs: readonly [number, number, number, number][] = [
        [COVE_CX - 44, COVE_CY + 48, 14, 2],
        [COVE_CX + 56, COVE_CY + 46, 12, 3],
      ];
      crabs.forEach(([cx, cy, rx, ry], idx) => {
        const cImg = this.add
          .image(cx, cy, 'critters_extra', 1)
          .setOrigin(0.5, 0.82)
          .setDepth(cy)
          .setInteractive({ useHandCursor: true });
        const crab: WildlifeCritter = {
          kind: 'crab',
          sheet: 'critters_extra',
          rowStride: 4,
          col: 1,
          img: cImg,
          baseX: cx,
          baseY: cy,
          x: cx,
          y: cy,
          phase: idx * 2.3,
          speed: 0.95 + idx * 0.25,
          animRate: 5.5,
          orbitRx: rx,
          orbitRy: ry,
          rippleTimer: 0,
          zipTimer: 0,
          targetX: cx,
          targetY: cy,
        };
        const triggerCrab = () => {
          if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag) return;
          sound.uiClick();
          this.tweens.killTweensOf(cImg);
          cImg.setFrame(5);
          this.tweens.add({
            targets: cImg,
            y: Math.round(crab.y - 9),
            duration: 110,
            yoyo: true,
            ease: 'Quad.Out',
          });
          spawnParticleBurst(this, crab.x, crab.y - 6, 3, 4, 0xffa88f, 16, Math.round(crab.y) + 6);
          if (this.tryPropCooldown(`se_crab_${idx}`, 7)) {
            store.addCoins(3);
            sound.coin();
            const lbl = store.state.settings.lang === 'vi' ? 'Càng kẹp! +3g' : 'Snip! +3g';
            spawnFloatingText(this, crab.x, crab.y - 16, lbl, '#ffb59c', 7);
          }
        };
        cImg.on('pointerup', triggerCrab);
        this.interactiveProps.push({ x: cx, y: cy, trigger: triggerCrab });
        this.critters.push(crab);
      });
    }
  }

  private flushButterfly(x: number, y: number): void {
    if (!this.textures.exists('critters_sheet')) {
      spawnParticleBurst(this, x, y, 4, 4, 0xffd6e8, 22, 586);
      return;
    }
    const bonusCount = this.critters.filter((c) => c.ttl !== undefined).length;
    if (bonusCount >= 5) return;
    const col = Math.floor(Math.random() * 3); // 0 gold, 1 sakura, 2 sky
    const img = this.add.image(Math.round(x), Math.round(y), 'critters_sheet', col).setDepth(586);
    this.critters.push({
      kind: 'butterfly',
      sheet: 'critters_sheet',
      rowStride: 6,
      col,
      img,
      baseX: Phaser.Math.Clamp(x + (Math.random() - 0.5) * 48, 36, SANCTUARY_W - 36),
      baseY: Phaser.Math.Clamp(y - 12, 46, SANCTUARY_H - 46),
      x,
      y,
      phase: Math.random() * Math.PI * 2,
      speed: 1.65,
      animRate: 12,
      orbitRx: 28,
      orbitRy: 16,
      rippleTimer: 0,
      zipTimer: 0,
      targetX: x,
      targetY: y,
      ttl: 9.0,
    });
  }

  private updateWildlifeCritters(tSec: number, dt: number): void {
    for (let i = this.critters.length - 1; i >= 0; i--) {
      const c = this.critters[i];
      if (!c.img.active) {
        this.critters.splice(i, 1);
        continue;
      }

      if (c.ttl !== undefined) {
        c.ttl -= dt;
        if (c.ttl <= 0) {
          c.img.destroy();
          this.critters.splice(i, 1);
          continue;
        }
        if (c.ttl < 1.2) c.img.setAlpha(Math.max(0, c.ttl / 1.2));
      }

      if (c.kind === 'butterfly') {
        const prevX = c.x;
        const angle = tSec * c.speed + c.phase;
        c.x = c.baseX + Math.sin(angle) * c.orbitRx + Math.cos(angle * 2.1) * 6;
        c.y = c.baseY + Math.sin(angle * 1.7) * c.orbitRy;
        c.img.setPosition(Math.round(c.x), Math.round(c.y));
        if (Math.abs(c.x - prevX) > 0.05) c.img.setFlipX(c.x < prevX);
        const flap = Math.floor(tSec * c.animRate + c.phase * 3) % 2;
        c.img.setFrame(c.col + (flap === 1 ? c.rowStride : 0));
      } else if (c.kind === 'bee') {
        const prevX = c.x;
        const angle = tSec * c.speed + c.phase;
        c.x = c.baseX + Math.sin(angle) * c.orbitRx;
        c.y = c.baseY + Math.sin(angle * 2) * c.orbitRy + Math.sin(tSec * 14 + c.phase) * 1.2;
        c.img.setPosition(Math.round(c.x), Math.round(c.y));
        if (Math.abs(c.x - prevX) > 0.04) c.img.setFlipX(c.x < prevX);
        const flap = Math.floor(tSec * c.animRate + c.phase) % 2;
        c.img.setFrame(c.col + (flap === 1 ? c.rowStride : 0));
      } else if (c.kind === 'dragonfly') {
        c.zipTimer -= dt;
        const dx = c.targetX - c.x;
        const dy = c.targetY - c.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 3) {
          const step = Math.min(dist, c.speed * dt);
          c.x += (dx / dist) * step;
          c.y += (dy / dist) * step;
          c.img.setFlipX(dx < 0);
        } else if (c.zipTimer <= 0) {
          c.zipTimer = 1.4 + Math.random() * 1.8;
          c.targetX = c.baseX + (Math.random() - 0.5) * c.orbitRx * 2;
          c.targetY = c.baseY + (Math.random() - 0.5) * c.orbitRy * 2;
        }
        const hoverY = Math.sin(tSec * 9 + c.phase) * 1.5;
        c.img.setPosition(Math.round(c.x), Math.round(c.y + hoverY));
        const flap = Math.floor(tSec * c.animRate) % 2;
        c.img.setFrame(c.col + (flap === 1 ? c.rowStride : 0));
      } else if (c.kind === 'frog') {
        if (!this.tweens.isTweening(c.img)) {
          const blink = Math.sin(tSec * 1.3 + 0.5) > 0.88 ? c.rowStride : 0;
          c.img.setFrame(c.col + blink);
        }
      } else if (c.kind === 'duck') {
        const prevX = c.x;
        c.phase += c.speed * dt;
        c.x = c.baseX + Math.cos(c.phase) * c.orbitRx;
        c.y = c.baseY + Math.sin(c.phase) * c.orbitRy;
        const bob = Math.sin(tSec * 3.6 + c.phase) * 0.8;
        c.img.setPosition(Math.round(c.x), Math.round(c.y + bob));
        c.img.setDepth(Math.round(c.y) + 2);
        if (Math.abs(c.x - prevX) > 0.02) c.img.setFlipX(c.x < prevX);
        const paddle = Math.floor(tSec * c.animRate) % 2;
        c.img.setFrame(c.col + (paddle === 1 ? c.rowStride : 0));

        c.rippleTimer -= dt;
        if (c.rippleTimer <= 0 && this.ripples.length < 28) {
          c.rippleTimer = 0.85;
          this.ripples.push({ x: c.x, y: c.y + 4, r: 1.5, maxR: 10, alpha: 0.48 });
        }
      } else if (c.kind === 'duckling' && c.followCritter) {
        const leader = c.followCritter;
        const prevX = c.x;
        const p = leader.phase - c.phase;
        c.x = leader.baseX + Math.cos(p) * leader.orbitRx;
        c.y = leader.baseY + Math.sin(p) * leader.orbitRy;
        const bob = Math.sin(tSec * 4.5 + p * 2) * 0.9;
        c.img.setPosition(Math.round(c.x), Math.round(c.y + bob));
        c.img.setDepth(Math.round(c.y) + 1);
        if (Math.abs(c.x - prevX) > 0.02) c.img.setFlipX(c.x < prevX);
        const paddle = Math.floor(tSec * c.animRate + c.phase * 2) % 2;
        c.img.setFrame(c.col + (paddle === 1 ? c.rowStride : 0));

        c.rippleTimer -= dt;
        if (c.rippleTimer <= 0 && this.ripples.length < 28) {
          c.rippleTimer = 1.25;
          this.ripples.push({ x: c.x, y: c.y + 3, r: 1.2, maxR: 7.5, alpha: 0.4 });
        }
      } else if (c.kind === 'crab') {
        const angle = tSec * c.speed + c.phase;
        c.x = c.baseX + Math.sin(angle) * c.orbitRx;
        c.y = c.baseY + Math.cos(angle * 0.7) * c.orbitRy;
        if (!this.tweens.isTweening(c.img)) {
          c.img.setPosition(Math.round(c.x), Math.round(c.y));
          const snip = Math.floor(tSec * c.animRate + c.phase) % 2;
          c.img.setFrame(c.col + (snip === 1 ? c.rowStride : 0));
        } else {
          c.img.x = Math.round(c.x);
        }
        c.img.setDepth(Math.round(c.y));
      } else if (c.kind === 'squirrel') {
        c.zipTimer -= dt;
        const dx = c.targetX - c.x;
        const dy = c.targetY - c.y;
        const dist = Math.hypot(dx, dy);
        let moving = false;
        if (dist > 2.5) {
          moving = true;
          const step = Math.min(dist, c.speed * dt);
          c.x += (dx / dist) * step;
          c.y += (dy / dist) * step;
          c.img.setFlipX(dx < 0);
        } else if (c.zipTimer <= 0) {
          c.zipTimer = 1.6 + Math.random() * 2.2;
          c.targetX = c.baseX + (Math.random() - 0.5) * c.orbitRx * 2;
          c.targetY = c.baseY + (Math.random() - 0.5) * c.orbitRy * 2;
        }
        if (!this.tweens.isTweening(c.img)) {
          const scurryHop = moving ? (Math.floor(tSec * 12 + c.phase) % 2 === 0 ? -1.4 : 0) : 0;
          c.img.setPosition(Math.round(c.x), Math.round(c.y + scurryHop));
          const frameToggle = moving
            ? Math.floor(tSec * c.animRate + c.phase) % 2
            : Math.sin(tSec * 2.1 + c.phase) > 0.86
              ? 1
              : 0;
          c.img.setFrame(c.col + (frameToggle === 1 ? c.rowStride : 0));
        } else {
          c.img.x = Math.round(c.x);
        }
        c.img.setDepth(Math.round(c.y));
      }
    }
  }

  private syncDecorNodes(): void {
    for (const node of this.decorNodes) {
      node.container.destroy(true);
    }
    this.decorNodes = [];

    for (const entry of store.state.placedDecor) {
      const def = DECOR_MAP[entry.id as DecorId];
      if (!def) continue;
      const dx = Phaser.Math.Clamp(entry.x, DECOR_MIN_X, DECOR_MAX_X);
      const dy = Phaser.Math.Clamp(entry.y, DECOR_MIN_Y, DECOR_MAX_Y);

      const container = this.add.container(Math.round(dx), Math.round(dy)).setDepth(Math.round(dy));
      const shadow = this.add.ellipse(0, 1, 24, 8, 0x160f1c, 0.36);
      container.add(shadow);

      let glow: Phaser.GameObjects.Arc | undefined;
      if (def.hasGlow) {
        const glowCol =
          def.id === 'campfire'
            ? 0xff9b42
            : def.id === 'fish_shrine'
              ? 0xffe478
              : def.id === 'stepping_lamp'
                ? 0xffd26a
                : 0xffcc66;
        const glowR = def.id === 'campfire' ? 24 : def.id === 'stepping_lamp' ? 16 : 18;
        glow = this.add.circle(0, def.id === 'stepping_lamp' ? -10 : -11, glowR, glowCol, 0.22);
        container.add(glow);
      }

      const texKey = def.sheet === 'decor_2' && this.textures.exists('decor_2') ? 'decor_2' : 'decor_sheet';
      const sprite = this.add
        .image(0, 0, texKey, def.frame)
        .setOrigin(0.5, 0.91)
        .setFlipX(Boolean(entry.flipX));
      container.add(sprite);

      const hit = this.add
        .rectangle(0, -14, 28, 28, 0, 0)
        .setInteractive({ useHandCursor: true, draggable: true });
      container.add(hit);

      const node: PlacedDecorNode = {
        id: def.id,
        container,
        sprite,
        glow,
        fxTimer: Math.random() * 0.8,
        x: dx,
        y: dy,
      };

      let moved = false;
      hit.on('dragstart', (ptr: Phaser.Input.Pointer) => {
        if (this.photoModeActive || this.modals.isOpen() || ptr.rightButtonDown()) return;
        moved = false;
        this.draggingDecor = true;
        this.panPointerId = null;
        this.panDidDrag = false;
        container.setScale(1.08);
      });
      hit.on('drag', (ptr: Phaser.Input.Pointer, dragX: number, dragY: number) => {
        if (this.photoModeActive || this.modals.isOpen() || ptr.rightButtonDown() || !this.draggingDecor) return;
        const nx = Phaser.Math.Clamp(container.x + dragX, DECOR_MIN_X, DECOR_MAX_X);
        const ny = Phaser.Math.Clamp(container.y + dragY + 14, DECOR_MIN_Y, DECOR_MAX_Y);
        if (!this.isBlockedByWater(nx, ny, 8) && !this.isInsideCottageFootprint(nx, ny, 6)) {
          node.x = nx;
          node.y = ny;
          container.setPosition(Math.round(nx), Math.round(ny));
          container.setDepth(Math.round(ny));
          moved = true;
        }
      });
      hit.on('dragend', () => {
        if (!this.draggingDecor) return;
        this.draggingDecor = false;
        container.setScale(1);
        if (moved) {
          store.moveDecor(def.id, Math.round(node.x), Math.round(node.y));
          sound.uiClick();
          spawnParticleBurst(this, node.x, node.y - 6, 6, 3, 0xf2e4c9, 12, Math.round(node.y) + 2);
        }
      });
      hit.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (this.photoModeActive || this.modals.isOpen() || moved) return;
        const lang = store.state.settings.lang;

        // Right-click flips any placed decor horizontally with elastic squash pop!
        if (ptr.rightButtonReleased() || ptr.button === 2) {
          const flipped = store.toggleDecorFlip(def.id);
          if (flipped !== null) {
            sprite.setFlipX(flipped);
            sound.uiClick();
            this.tweens.killTweensOf(sprite);
            sprite.setScale(0.76, 1.18);
            this.tweens.add({ targets: sprite, scaleX: 1, scaleY: 1, duration: 220, ease: 'Elastic.Out' });
            spawnParticleBurst(this, node.x, node.y - 12, 6, 3, 0xfff0cc, 14, Math.round(node.y) + 4);
            spawnFloatingText(this, node.x, node.y - 26, t(lang, 'flipDecor'), '#ffe89c', 6);
          }
          return;
        }

        sound.uiClick();
        this.tweens.killTweensOf(sprite);
        sprite.setScale(1.16, 0.86);
        this.tweens.add({ targets: sprite, scaleX: 1, scaleY: 1, duration: 220, ease: 'Back.Out' });

        if ((def.id === 'lantern' || def.id === 'stepping_lamp') && node.glow) {
          node.glowOff = !node.glowOff;
          node.glow.setVisible(!node.glowOff);
          const lbl = node.glowOff
            ? lang === 'vi' ? 'Đèn TẮT' : 'Lantern OFF'
            : lang === 'vi' ? 'Đèn BẬT' : 'Lantern ON';
          spawnFloatingText(this, node.x, node.y - 24, lbl, node.glowOff ? '#c7bfcf' : '#ffe680', 6);
          return;
        }

        if (def.id === 'wind_chime') {
          this.shakeProp(sprite, 1);
          sound.comboChime(6 + Math.floor(Math.random() * 2), true);
          spawnParticleBurst(this, node.x, node.y - 18, 2, 5, 0xc4f2ff, 18, Math.round(node.y) + 4);
          return;
        }

        if (def.id === 'mini_windmill') {
          this.shakeProp(sprite, 1);
          spawnParticleBurst(this, node.x, node.y - 20, 6, 4, 0xfff4d6, 20, Math.round(node.y) + 4);
          return;
        }

        if (def.id === 'catnip_patch') {
          spawnParticleBurst(this, node.x, node.y - 14, 2, 6, 0x9ef5b8, 20, Math.round(node.y) + 4);
          return;
        }

        if (def.id === 'fish_shrine') {
          spawnParticleBurst(this, node.x, node.y - 18, 2, 6, 0xffe45e, 24, Math.round(node.y) + 4);
          if (this.tryPropCooldown('decor_fish_shrine', 14)) {
            store.addCoins(5);
            sound.coin();
            spawnFloatingText(this, node.x, node.y - 26, lang === 'vi' ? '★ Lộc miếu +5g!' : '★ Shrine +5g!', '#ffe45e', 7);
          }
          return;
        }

        if (def.id === 'cardboard_fort') {
          this.shakeProp(sprite, 1);
          sound.meow();
          spawnParticleBurst(this, node.x, node.y - 18, 0, 4, 0xff8fb8, 20, Math.round(node.y) + 4);
          spawnFloatingText(this, node.x, node.y - 26, lang === 'vi' ? 'Meo?! ♥' : 'Meow?! ♥', '#ffb8d0', 7);
          return;
        }

        const pFrame = def.hasEmbers ? 7 : def.hasPetals ? 4 : 2;
        const pTint = def.hasEmbers ? 0xffa64d : def.hasPetals ? 0xffb8d4 : 0xffe57f;
        spawnParticleBurst(this, node.x, node.y - 16, pFrame, 4, pTint, 18, Math.round(node.y) + 4);
      });

      this.decorNodes.push(node);
    }
  }

  private showEmote(actor: GardenCatActor, frame: number, durationSec = 2.2): void {
    actor.emoteImg.setFrame(frame).setVisible(true).setScale(0.5);
    actor.emoteTimer = durationSec;
    this.tweens.killTweensOf(actor.emoteImg);
    this.tweens.add({ targets: actor.emoteImg, scale: 1, duration: 180, ease: 'Back.Out' });
  }

  private syncCatActors(): void {
    const owned = store.state.ownedCats;
    const selected = store.state.selectedCatId;

    // Remove actors no longer owned (e.g., reset)
    this.actors = this.actors.filter((a) => {
      if (!owned.includes(a.breedId)) {
        if (this.activeBark?.actor === a) this.clearActiveBark();
        a.rig.container.destroy(true);
        a.emoteImg.destroy();
        a.zzzTxt.destroy();
        return false;
      }
      return true;
    });

    const prevSelected = this.lastSelectedCatId;
    const selectionChanged = prevSelected !== null && prevSelected !== selected;
    this.lastSelectedCatId = selected;

    owned.forEach((breedId, i) => {
      const data = store.state.cats[breedId];
      if (!data) return;
      let actor = this.actors.find((a) => a.breedId === breedId);
      if (!actor) {
        // Spawn Mochi right inside the NW interactive tall grass patch, and keep every
        // recruited cat strictly outside ponds, brooks, and cottage footprints!
        const rawX = i === 0 ? GARDEN_ZONES[0].spawnX : 112 + ((i * 38) % 124);
        const rawY = i === 0 ? GARDEN_ZONES[0].spawnY : 92 + ((i * 29) % 116);
        const safe = this.findSafeWalkablePoint(rawX, rawY, 8, 6);
        const spawnX = safe.x;
        const spawnY = safe.y;
        const rig = createCatRig(this, spawnX, spawnY, data, 1.05);

        const hit = this.add.rectangle(0, -14, 26, 28, 0, 0).setInteractive({ useHandCursor: true });
        rig.container.add(hit);

        const emoteImg = this.add
          .image(spawnX, spawnY - 36, 'emotes_sheet', 0)
          .setOrigin(0.5, 1)
          .setVisible(false)
          .setDepth(605);
        const zzzTxt = makePixelText(this, spawnX + 6, spawnY - 22, 'zZz', {
          color: '#d6ecff',
          originX: 0,
          originY: 0.5,
          depth: 600,
        }).setVisible(false);

        actor = {
          breedId,
          rig,
          x: spawnX,
          y: spawnY,
          vx: 0,
          vy: 0,
          targetX: null,
          targetY: null,
          aiTimer: 1.5 + Math.random() * 2.5,
          sleeping: false,
          animTimer: Math.random() * 2,
          trailTimer: 0,
          facingRight: true,
          isHero: breedId === selected,
          emoteImg,
          emoteTimer: 0,
          idleEmoteCd: 4 + Math.random() * 5,
          idlePose: 'none',
          idlePoseT: 0,
          idlePoseDur: 0,
          idlePoseCd: 4.5 + i * 1.4 + Math.random() * 5,
          idleBlinkT: 0,
          idleBlinkCd: 2.6 + i * 0.9 + Math.random() * 3.4,
          barkCd: 8 + i * 2.2 + Math.random() * 7,
          hopPhase: Math.random() * Math.PI * 2,
          zzzTxt,
        };
        const captured = actor;
        hit.on('pointerup', () => {
          if (this.photoModeActive || this.modals.isOpen() || this.panDidDrag || this.pinchStartDist !== null) return;
          this.handlePetCat(captured);
        });
        this.actors.push(actor);
      } else {
        actor.rig.applyCosmetics(data);
        actor.isHero = breedId === selected;
        if (!this.isWalkablePoint(actor.x, actor.y, 4, 2)) {
          const safe = this.findSafeWalkablePoint(actor.x, actor.y, 8, 6);
          actor.x = safe.x;
          actor.y = safe.y;
          actor.rig.container.setPosition(Math.round(actor.x), Math.round(actor.y)).setDepth(Math.round(actor.y));
        }
      }
    });

    if (selectionChanged) {
      const hero = this.actors.find((a) => a.isHero);
      if (hero) {
        if (!this.isWalkablePoint(hero.x, hero.y, 4, 2)) {
          const safe = this.findSafeWalkablePoint(hero.x, hero.y, 8, 6);
          hero.x = safe.x;
          hero.y = safe.y;
        }
        hero.sleeping = false;
        hero.idlePose = 'none';
        hero.targetX = null;
        hero.targetY = null;
        hero.vx = 0;
        hero.vy = 0;
        hero.rig.container.setPosition(Math.round(hero.x), Math.round(hero.y)).setDepth(Math.round(hero.y));
        this.panOverride = false;
        this.followGoalX = hero.x;
        this.followGoalY = hero.y;
        this.camFocusX = hero.x;
        this.camFocusY = hero.y;
        this.updateZoneBadge(getZoneAtPoint(hero.x, hero.y));
        if (this.cameras?.main) {
          this.applyZoom(this.targetZoom, true);
        }
      }
    }
  }

  private handlePetCat(actor: GardenCatActor): void {
    actor.sleeping = false;
    actor.idlePose = 'none';
    actor.rig.squash(1.26, 0.78);
    this.showEmote(actor, 0, 2.0);
    sound.meow();
    const res = store.pet(actor.breedId);
    this.dismissPetMeTag();
    spawnParticleBurst(this, actor.x, actor.y - 18, 0, 4, 0xff7da8, 22, Math.round(actor.y) + 24);
    const breed = CAT_BREED_MAP[actor.breedId];
    const name = store.state.settings.lang === 'vi' ? breed.nameVi : breed.name;
    spawnFloatingText(
      this,
      actor.x,
      actor.y - 26,
      res.coinBonus > 1 ? `♥ +${res.coinBonus}g!` : `♥ ${name}`,
      res.coinBonus > 1 ? '#ffd54a' : '#ffb8d0',
      7,
    );
    if (!this.photoModeActive && !this.modals.isOpen()) {
      this.globalBarkCd = 4.5;
      actor.barkCd = 9 + Math.random() * 6;
      this.showCatBark(actor);
    }
  }

  private buildAtmosphere(): void {
    // Drifting woodland oak leaves & NE sakura petals across the full 960x540 sanctuary (classic 24 in summer!)
    for (let i = 0; i < 24; i++) {
      const lx = Math.random() * SANCTUARY_W;
      const ly = Math.random() * SANCTUARY_H;
      const inOrchard = lx >= VIEW_W && ly < VIEW_H;
      const isPetal = inOrchard ? i % 3 !== 0 : i % 4 === 0;
      const img = this.add
        .image(lx, ly, 'particles', isPetal ? 4 : 1)
        .setDepth(620)
        .setTint(isPetal ? 0xf7b9ce : i % 2 === 0 ? 0xa5bf54 : 0xdba04b)
        .setAlpha(0.85);
      this.leaves.push({
        img,
        vx: 9 + Math.random() * 11,
        vy: 6 + Math.random() * 8,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Viewport-anchored seasonal overlay particles (depth 836 < 850 stays on world cam, behind HUD/Polaroid!)
    // Hidden in classic summer; 42 pure-white snowflakes in winter & 42 festive hoa đào/mai/confetti in Tết!
    this.ensureSeasonalParticleTextures();
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 67 + 23) % VIEW_W) + (Math.random() - 0.5) * 14;
      const sy = ((i * 41 + 17) % (VIEW_H - 20)) + 10;
      const img = this.add
        .image(sx, sy, 'fx_winter_flake_2')
        .setScrollFactor(0)
        .setDepth(836)
        .setVisible(false);
      this.seasonFlakes.push({
        img,
        vx: 8,
        vy: 12,
        phase: i * 0.73 + Math.random() * 1.4,
        baseAlpha: 0.9,
      });
    }

    // Glowing dusk/night fireflies & warm pollen motes evenly distributed across all 4 zones (9 per zone!)
    for (let z = 0; z < GARDEN_ZONES.length; z++) {
      const zb = GARDEN_ZONES[z].bounds;
      for (let i = 0; i < 9; i++) {
        const bx = zb.x + 24 + Math.random() * (zb.w - 48);
        const by = zb.y + 42 + Math.random() * (zb.h - 86);
        const rect = this.add.rectangle(bx, by, 2, 2, 0xfff08a, 0.8).setDepth(630);
        this.fireflies.push({ gfx: rect, baseX: bx, baseY: by, phase: Math.random() * Math.PI * 2 });
      }
    }

    // Dynamic Weather Layer on screen-space `uiCam` (`depth: 851`, below vignette `852` & HUD `900`)
    // so rain, petals, oak breeze & sunbeams cover ALL 4 zones at 1x, 1.5x & 2x zoom!
    const initialWeather = store.state.settings.weather;
    this.weatherLayer = new WeatherLayer(this, {
      depth: 851,
      maxY: 238,
      initialWeather,
      mood: store.state.settings.skyMood === 'auto' ? 'sunset' : store.state.settings.skyMood,
      onDropHit: (rx, ry) => {
        if (!this.cameras?.main || this.ripples.length >= 28) return;
        const wp = this.cameras.main.getWorldPoint(rx, ry);
        if (
          this.isInsidePond(wp.x, wp.y, -4) ||
          this.isInsideCove(wp.x, wp.y, -4) ||
          this.isInsideBrook(wp.x, wp.y, -3)
        ) {
          this.ripples.push({ x: wp.x, y: wp.y, r: 1.5, maxR: 9 + Math.random() * 6, alpha: 0.72 });
        }
      },
    });
    sound.setRainAmbience(initialWeather === 'drizzle');

    // WebGL GLSL PostFX (warm sunset / cool night color grade + soft vignette; safe Canvas fallback)
    this.atmoFx = store.state.settings.shadersEnabled ? attachAtmospherePostFX(this) : null;

    // Ambient sky mood tint spanning the full 960x540 sanctuary + seasonal atmospheric glaze (depth 838 < 850 stays on world cam!)
    this.moodOverlay = this.add
      .rectangle(SANCTUARY_W / 2, SANCTUARY_H / 2, SANCTUARY_W, SANCTUARY_H, 0xff9e5e, 0.08)
      .setDepth(780);
    this.seasonOverlay = this.add
      .rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x000000, 0)
      .setScrollFactor(0)
      .setDepth(838)
      .setVisible(false);
    const vig = this.add.graphics().setDepth(852);
    vig.fillStyle(0x130d19, this.atmoFx ? 0.1 : 0.24);
    vig.fillRect(0, 0, VIEW_W, 8);
    vig.fillRect(0, 224, VIEW_W, 46);
    vig.fillRect(0, 0, 8, VIEW_H);
    vig.fillRect(VIEW_W - 8, 0, 8, VIEW_H);
    this.hudLayer.push(vig);
    this.updateSkyTint(0);
    this.refreshSeason(true);
  }

  private ensureSeasonalParticleTextures(): void {
    // Pure crisp 2x2 white pixel snowflake (zero warm amber center!)
    if (!this.textures.exists('fx_winter_flake_2')) {
      const t2 = this.textures.createCanvas('fx_winter_flake_2', 2, 2);
      if (t2) {
        const ctx = t2.getContext();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 2, 2);
        t2.refresh();
      }
    }
    // Pure crisp 3x3 pixel cross snowflake (#ffffff center + #d6f0ff tips)
    if (!this.textures.exists('fx_winter_flake_3')) {
      const t3 = this.textures.createCanvas('fx_winter_flake_3', 3, 3);
      if (t3) {
        const ctx = t3.getContext();
        ctx.fillStyle = '#d6f0ff';
        ctx.fillRect(1, 0, 1, 3);
        ctx.fillRect(0, 1, 3, 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(1, 1, 1, 1);
        t3.refresh();
      }
    }
    // Pure white 3x2 festive petal/confetti chip for crisp Tết tinting (crimson, gold, đào, mai)
    if (!this.textures.exists('fx_tet_confetti')) {
      const tc = this.textures.createCanvas('fx_tet_confetti', 3, 2);
      if (tc) {
        const ctx = tc.getContext();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 3, 2);
        tc.refresh();
      }
    }
  }

  private refreshSeason(force = false): void {
    const raw = store.state.settings.season;
    const season: SeasonId = isValidSeason(raw) ? raw : 'summer';
    if (!force && this.appliedSeason === season) return;
    this.appliedSeason = season;

    const cfg = SEASON_MAP[season];
    if (this.groundImg?.active) {
      if (cfg.groundTint === 0xffffff) this.groundImg.clearTint();
      else this.groundImg.setTint(cfg.groundTint);
    }
    if (this.seasonOverlay?.active) {
      this.seasonOverlay
        .setFillStyle(cfg.overlayHex, cfg.overlayAlpha)
        .setVisible(cfg.overlayAlpha > 0);
    }

    // World-space ambient leaves: classic 24 in summer; hidden in winter so ZERO warm amber-centered particles show!
    this.leaves.forEach((lf, i) => {
      if (!lf.img.active) return;
      if (season === 'summer') {
        const inOrchard = lf.img.x >= VIEW_W && lf.img.y < VIEW_H;
        const isPetal = inOrchard ? i % 3 !== 0 : i % 4 === 0;
        lf.img
          .setVisible(true)
          .setTexture('particles', isPetal ? 4 : 1)
          .setTint(isPetal ? 0xf7b9ce : i % 2 === 0 ? 0xa5bf54 : 0xdba04b)
          .setAlpha(0.85)
          .setScale(1);
        lf.vx = 9 + (i % 5) * 2.4;
        lf.vy = 6 + (i % 4) * 2.1;
      } else if (season === 'winter') {
        lf.img.setVisible(false);
      } else {
        const pal = cfg.particleColors;
        const col = pal[i % pal.length];
        const frame = cfg.particleKind === 'leaf' ? 1 : 4;
        lf.img.setVisible(true).setTexture('particles', frame).setTint(col).setAlpha(0.88).setScale(1);
        lf.vx = cfg.particleDriftX * (0.6 + (i % 5) * 0.16);
        lf.vy = cfg.particleSpeedY * (0.68 + (i % 4) * 0.18);
      }
    });

    // Viewport-anchored seasonal particles (~42 twinkling winter snowflakes / ~42 joyful Tết blossoms & confetti!)
    this.ensureSeasonalParticleTextures();
    this.seasonFlakes.forEach((sf, i) => {
      if (!sf.img.active) return;
      if (season === 'summer') {
        sf.img.setVisible(false);
      } else if (season === 'winter') {
        const isLarge = i % 3 === 0;
        const tint = i % 4 === 0 ? 0xd6f0ff : 0xffffff;
        sf.baseAlpha = isLarge ? 0.95 : 0.8;
        sf.img
          .setVisible(true)
          .setTexture(isLarge ? 'fx_winter_flake_3' : 'fx_winter_flake_2')
          .setTint(tint)
          .setAlpha(sf.baseAlpha)
          .setScale(1)
          .setAngle(0);
        sf.vx = (i % 2 === 0 ? 1 : -0.7) * (3.5 + (i % 4) * 1.4);
        sf.vy = 11 + (i % 5) * 2.6;
      } else if (season === 'tet') {
        // Joyful Tết: pink hoa đào (0xff9ec2), golden hoa mai (0xffe04a), & lucky crimson/gold confetti!
        const mod = i % 5;
        sf.baseAlpha = 0.94;
        if (mod === 0 || mod === 1) {
          // Pink hoa đào blossom petal
          sf.img.setVisible(true).setTexture('particles', 4).setTint(0xff9ec2).setAlpha(sf.baseAlpha).setScale(1);
        } else if (mod === 2 || mod === 3) {
          // Golden hoa mai blossom petal
          sf.img.setVisible(true).setTexture('particles', 4).setTint(0xffe04a).setAlpha(sf.baseAlpha).setScale(1);
        } else {
          // Lucky crimson / gold pixel confetti chip
          sf.img
            .setVisible(true)
            .setTexture('fx_tet_confetti')
            .setTint(i % 10 === 4 ? 0xe84848 : 0xffd24a)
            .setAlpha(0.95)
            .setScale(1);
        }
        sf.vx = 8 + (i % 5) * 2.4;
        sf.vy = 9 + (i % 4) * 2.4;
      } else if (season === 'spring') {
        const show = i < 20;
        sf.baseAlpha = 0.86;
        const pal = cfg.particleColors;
        sf.img.setVisible(show).setTexture('particles', 4).setTint(pal[i % pal.length]).setAlpha(sf.baseAlpha).setScale(1);
        sf.vx = 10 + (i % 4) * 2.5;
        sf.vy = 8 + (i % 4) * 2.2;
      } else {
        // Autumn fiery maple leaves
        const show = i < 20;
        sf.baseAlpha = 0.88;
        const pal = cfg.particleColors;
        sf.img.setVisible(show).setTexture('particles', 1).setTint(pal[i % pal.length]).setAlpha(sf.baseAlpha).setScale(1);
        sf.vx = 12 + (i % 4) * 2.8;
        sf.vy = 11 + (i % 4) * 2.4;
      }
    });
  }

  private triggerLeapingKoi(): void {
    const inCove = this.currentZone === 'cove';
    const cx = inCove ? COVE_CX : POND_CX;
    const cy = inCove ? COVE_CY : POND_CY;
    const startX = cx + (Math.random() - 0.5) * 68;
    const startY = cy + (Math.random() - 0.5) * 24;
    const dir = startX > cx ? -1 : 1;
    const endX = startX + dir * (22 + Math.random() * 14);
    const fishFrame = Math.random() < 0.72 ? 7 : 11; // Imperial Koi or rare Golden Sardine glint!

    this.ripples.push({ x: startX, y: startY, r: 2, maxR: 16, alpha: 0.85 });
    spawnParticleBurst(this, startX, startY - 2, 3, 3, 0xe8f9ff, 14, 16);
    sound.koiSplash();

    const koi = this.add
      .image(Math.round(startX), Math.round(startY), 'fish_sheet', fishFrame)
      .setScale(0.75)
      .setFlipX(dir < 0)
      .setDepth(Math.round(startY) + 4);

    const arc = { p: 0 };
    this.tweens.add({
      targets: arc,
      p: 1,
      duration: 560,
      ease: 'Sine.InOut',
      onUpdate: () => {
        if (!koi.active) return;
        const px = Phaser.Math.Linear(startX, endX, arc.p);
        const py = startY - Math.sin(arc.p * Math.PI) * 20;
        koi.setPosition(Math.round(px), Math.round(py));
        koi.setAngle(dir * ((arc.p - 0.5) * 75));
      },
      onComplete: () => {
        koi.destroy();
        this.ripples.push({ x: endX, y: startY, r: 2, maxR: 18, alpha: 0.9 });
        spawnParticleBurst(this, endX, startY - 2, 3, 4, 0xe8f9ff, 16, 16);
      },
    });
  }

  private updateSkyTint(tSec: number): void {
    const mood = store.state.settings.skyMood;
    let active: 'day' | 'sunset' | 'night' = 'sunset';
    if (mood === 'auto') {
      const phase = (tSec * 0.03) % 3;
      active = phase < 1 ? 'day' : phase < 2 ? 'sunset' : 'night';
    } else {
      active = mood;
    }
    const mist = getWeatherMist(store.state.settings.weather);
    this.weatherLayer?.setMood(active);
    this.weatherLayer?.setWeather(store.state.settings.weather);
    sound.setRainAmbience(store.state.settings.weather === 'drizzle');
    this.syncCottageVisuals(tSec, active);

    if (this.atmoFx && store.state.settings.shadersEnabled) {
      updateAtmosphereUniforms(this.atmoFx, active, mist);
      this.moodOverlay.setFillStyle(active === 'night' ? 0x1a244f : 0xf27d52, active === 'night' ? 0.16 : 0.03);
      return;
    }
    if (active === 'day') {
      this.moodOverlay.setFillStyle(0xfff4c4, 0.04);
    } else if (active === 'sunset') {
      this.moodOverlay.setFillStyle(0xf27d52, 0.13);
    } else {
      this.moodOverlay.setFillStyle(0x1a244f, 0.36);
    }
  }

  private buildHud(): void {
    const lang = store.state.settings.lang;
    const track = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible>(obj: T): T => {
      this.hudLayer.push(obj);
      return obj;
    };

    // Sprint 19 Decluttered Cozy HUD: generous open meadow & sky breathing space!
    // Top-left: compact walnut Status Pill [6..160] | Top-center: 162px OPEN SKY! | Top-right: [MAP] [CAM] [MENU]
    const useNs = this.textures.exists('ui_frames') && this.game.renderer.type === Phaser.WEBGL;
    if (useNs) {
      track(makeNineSlicePanel(this, 6, 4, 154, 20, 0, 900));
    } else {
      const topG = track(this.add.graphics().setDepth(900));
      drawWoodPanel(topG, 6, 4, 154, 20, 0x2c1d24, 0x8f5d38, 0.94);
    }

    track(this.add.image(18, 14, 'icons', 0).setDepth(905).setScale(0.78));
    this.coinTxt = track(
      makePixelText(this, 27, 13, '0g', {
        color: '#ffd54a',
        originX: 0,
        originY: 0.5,
        depth: 905,
      }),
    );

    track(this.add.image(71, 14, 'icons', 1).setDepth(905).setScale(0.78));
    this.fishTxt = track(
      makePixelText(this, 80, 13, '0', {
        color: '#9ce8f0',
        originX: 0,
        originY: 0.5,
        depth: 905,
      }),
    );

    track(this.add.image(106, 14, 'icons', 2).setDepth(905).setScale(0.78));
    this.squadTxt = track(
      makePixelText(this, 115, 13, `1/${CAT_BREEDS.length}`, {
        color: '#ffb8d0',
        originX: 0,
        originY: 0.5,
        depth: 905,
      }),
    );

    if (store.state.activeBento && this.textures.exists('bento_icons')) {
      const bFrame =
        store.state.activeBento.kind === 'feast'
          ? 3
          : store.state.activeBento.kind === 'sushi'
            ? 2
            : store.state.activeBento.kind === 'soup'
              ? 1
              : 0;
      track(this.add.image(150, 14, 'bento_icons', bFrame).setDepth(906).setScale(0.86));
    }

    // Top-right 3 spacious cozy pills (enlarged >= 26px mobile hitboxes!): [MAP 326..378] [CAM 382..416] [MENU 420..474]
    const mapBtn = track(
      makeWoodButton(this, {
        x: 352,
        y: 14,
        w: 52,
        h: 18,
        label: t(lang, 'mapBtn'),
        fontSize: 5,
        fillHex: 0x2d664c,
        hoverHex: 0x3b8262,
        borderHex: 0xf5c242,
        textColor: '#fff6da',
        depth: 905,
        onClick: () => this.openMapOverlay('sanctuary'),
      }),
    );
    this.expandButtonHitbox(mapBtn, 54, 26, 2);

    const camBtn = track(
      makeWoodButton(this, {
        x: 399,
        y: 14,
        w: 34,
        h: 18,
        label: lang === 'vi' ? 'ẢNH' : 'CAM',
        fontSize: 5,
        fillHex: 0x3b5866,
        hoverHex: 0x4f7485,
        borderHex: 0xd9c29c,
        textColor: '#fff8e8',
        depth: 905,
        onClick: () => this.setPhotoMode(true),
      }),
    );
    this.expandButtonHitbox(camBtn, 36, 26, 2);

    const menuBtn = track(
      makeWoodButton(this, {
        x: 447,
        y: 14,
        w: 54,
        h: 18,
        label: t(lang, 'menuBtn'),
        iconFrame: 8,
        fontSize: 5,
        fillHex: 0x6b4328,
        hoverHex: 0x875634,
        borderHex: 0xf5c242,
        textColor: '#ffe9a8',
        depth: 905,
        onClick: () => {
          if (this.menuDrawer.isOpen()) {
            this.menuDrawer.close();
          } else {
            this.closeAllOverlays();
            this.menuDrawer.open();
            this.syncCameraLayers();
          }
          this.syncTouchControlsVisibility();
          this.syncZonePillVisibility();
          this.pushMobileSnapshot();
        },
      }),
    );
    this.expandButtonHitbox(menuBtn, 56, 26, 2);
    this.weatherBtnTxt = null;
    this.moodBtnTxt = null;

    // Gentle auto-fading onboarding hint (fades out cleanly after 4.2s or first move/pet so meadow breathes!)
    this.hintRibbon = track(this.add.graphics().setDepth(899));
    this.hintTxt = track(
      makePixelText(this, 240, 229, t(lang, 'petHint'), {
        color: '#f4e6c8',
        originX: 0.5,
        originY: 0.5,
        align: 'center',
        depth: 901,
      }).setAlpha(0.9),
    );

    // Bottom-left compact Zone Quick-Jump Pill ([6..70, y=244..262] balancing corner minimap symmetrically!)
    this.zoneBtn = track(
      makeWoodButton(this, {
        x: 38,
        y: 253,
        w: 64,
        h: 18,
        label: '',
        fillHex: 0x2f4d3b,
        hoverHex: 0x3f694f,
        borderHex: 0xc29b68,
        depth: 906,
        onClick: () => {
          sound.uiClick();
          const next = nextGardenZone(this.currentZone);
          this.jumpToZone(next.id, false);
        },
      }),
    );
    this.expandButtonHitbox(this.zoneBtn, 68, 26, 0);
    this.zoneBtnTxt = track(
      makePixelText(this, 38, 252, sanitizePixelText(this.getZonePillLabel(this.currentZone, lang)), {
        color: '#fff2c6',
        originX: 0.5,
        originY: 0.5,
        align: 'center',
        depth: 907,
      }),
    );

    // Bottom-right Live Interactive 4-Zone Corner Minimap (64x36 = exact 16:9 ratio of 960x540! Tap -> open World Map!)
    this.minimapGfx = track(this.add.graphics().setDepth(905));
    const miniHit = track(
      this.add
        .rectangle(442, 247, 68, 40, 0x000000, 0)
        .setDepth(908)
        .setInteractive({ useHandCursor: true }),
    );
    miniHit.on('pointerup', () => {
      sound.uiClick();
      this.openMapOverlay('sanctuary');
    });

    // Compact zoom toggle badge directly above corner minimap (1× / 1.5× / 2×)
    const zoomBtn = track(
      makeWoodButton(this, {
        x: 458,
        y: 221,
        w: 32,
        h: 13,
        label: '',
        fillHex: 0x352c3e,
        hoverHex: 0x4c4059,
        borderHex: 0xc29b68,
        depth: 906,
        onClick: () => this.applyZoom(nextZoomLevel(this.targetZoom)),
      }),
    );
    this.expandButtonHitbox(zoomBtn, 36, 22, 0);
    this.zoomBtnTxt = track(
      makePixelText(this, 458, 220, `${this.targetZoom}×`, {
        color: '#ffe794',
        originX: 0.5,
        originY: 0.5,
        align: 'center',
        depth: 907,
      }),
    );

    // Centered, spacious 5-button Primary Action Dock ([76..404], w=328, generous padding in BOTH EN & VI!)
    if (useNs) {
      track(makeNineSlicePanel(this, 76, 240, 328, 26, 0, 900));
    } else {
      const dockG = track(this.add.graphics().setDepth(900));
      drawWoodPanel(dockG, 76, 240, 328, 26, 0x2c1d24, 0x99643c, 0.96);
    }

    const buttons: { label: string; icon: number; fill: number; border?: number; w: number; onClick: () => void }[] = [
      { label: t(lang, 'fish'), icon: 4, fill: 0x2c6e7d, border: 0x8adce3, w: 58, onClick: () => transitionToScene(this, 'FishingScene', {}, 'bayer') },
      { label: t(lang, 'battle'), icon: 3, fill: 0x8c3a32, border: 0xf5c242, w: 76, onClick: () => transitionToScene(this, 'BattleScene', {}, 'bayer') },
      { label: t(lang, 'cats'), icon: 2, fill: 0x5c3e2e, w: 62, onClick: () => this.openExclusiveModal('cats') },
      { label: t(lang, 'wardrobe'), icon: 5, fill: 0x62457a, w: 58, onClick: () => this.openExclusiveModal('wardrobe') },
      { label: t(lang, 'moreBtn'), icon: 9, fill: 0x705428, border: 0xffe082, w: 50, onClick: () => {
        this.closeAllOverlays();
        this.menuDrawer.open();
        this.syncCameraLayers();
        this.syncTouchControlsVisibility();
        this.pushMobileSnapshot();
      } },
    ];

    let bx = 82;
    for (const b of buttons) {
      const btn = track(
        makeWoodButton(this, {
          x: bx + b.w / 2,
          y: 253,
          w: b.w,
          h: 19,
          label: b.label,
          iconFrame: b.icon,
          fillHex: b.fill,
          hoverHex: Phaser.Display.Color.IntegerToColor(b.fill).brighten(16).color,
          borderHex: b.border ?? 0xb57c49,
          fontSize: 6,
          depth: 910,
          onClick: b.onClick,
        }),
      );
      this.expandButtonHitbox(btn, b.w + 2, 26, -1);
      bx += b.w + 3;
    }

    this.drawCornerMinimap(0);

    // Gentle first-time helper tag over Mochi before the player's first pet or catch
    if (store.state.stats.totalPets === 0 && store.state.stats.totalFishCaught === 0) {
      this.createPetMeTag(lang);
    }

    this.refreshHud();
  }

  private createPetMeTag(lang: 'en' | 'vi'): void {
    const hero = this.actors.find((a) => a.isHero);
    const hx = Math.round(hero?.x ?? 160);
    const hy = Math.round((hero?.y ?? 150) - 36);
    const tag = this.add.container(hx, hy).setDepth(610);
    const bg = this.add.graphics();
    bg.fillStyle(0x1c1420, 0.92);
    bg.fillRect(-26, -8, 52, 14);
    bg.fillStyle(0xffc9db, 1);
    bg.fillRect(-25, -7, 50, 12);
    bg.fillStyle(0xfff5f8, 1);
    bg.fillRect(-24, -6, 48, 10);
    // Tiny downward pointer triangle
    bg.fillStyle(0x1c1420, 0.92);
    bg.fillRect(-3, 6, 6, 2);
    bg.fillRect(-1, 8, 2, 2);
    bg.fillStyle(0xfff5f8, 1);
    bg.fillRect(-2, 5, 4, 2);
    bg.fillRect(-1, 7, 2, 1);
    tag.add(bg);
    tag.add(
      fitPixelText(
        makePixelText(this, 0, -2, lang === 'vi' ? '♥ NỰNG ĐI!' : '♥ PET ME!', {
          font: 'pixel_sm_plain',
          color: 0x7a2244,
          originX: 0.5,
          originY: 0.5,
          align: 'center',
        }),
        48,
      ),
    );
    this.petMeTag = tag;
  }

  private dismissPetMeTag(): void {
    if (!this.petMeTag) return;
    const tag = this.petMeTag;
    this.petMeTag = null;
    this.tweens.add({
      targets: tag,
      y: tag.y - 8,
      alpha: 0,
      duration: 200,
      ease: 'Quad.Out',
      onComplete: () => tag.destroy(),
    });
  }

  private setPhotoMode(active: boolean): void {
    if (this.photoModeActive === active) return;
    this.photoModeActive = active;

    if (active) {
      this.closeAllOverlays();
    }

    this.syncHudPortraitVisibility();
    this.pushMobileSnapshot();
    if (this.petMeTag?.active) {
      this.petMeTag.setVisible(!active);
    }
    if (active) {
      this.clearActiveBark();
      for (const h of this.pairHeartSprites) {
        if (h.active) h.setVisible(false);
      }
    }
    setAchievementToastsVisible(this, !active);
    this.syncTouchControlsVisibility();

    if (active) {
      this.photoStudio?.open();
      this.syncCameraLayers();
    } else {
      this.photoStudio?.close();
    }
  }

  private getMoodLabel(lang: 'en' | 'vi'): string {
    const m = store.state.settings.skyMood;
    if (m === 'day') return t(lang, 'moodDay');
    if (m === 'night') return t(lang, 'moodNight');
    if (m === 'auto') return t(lang, 'moodAuto');
    return t(lang, 'moodSunset');
  }

  private refreshHud(): void {
    if (!this.coinTxt?.active) return;
    const lang = store.state.settings.lang;
    this.coinTxt.setText(`${store.state.coins}g`);
    fitPixelText(this.coinTxt, 39);
    this.fishTxt.setText(`${totalBagFishCount(store.state)}`);
    this.squadTxt.setText(`${store.state.ownedCats.length}/${CAT_BREEDS.length}`);

    if (this.hintTxt?.active) {
      this.hintTxt.setText(t(lang, 'petHint'));
      fitPixelText(this.hintTxt, 300);
      if (this.hintRibbon?.active) {
        const hw = Math.round(this.hintTxt.getTextBounds(false).local.width);
        const rw = Math.min(314, hw + 14);
        const rx = Math.round(this.hintTxt.x - rw / 2);
        this.hintRibbon.clear();
        this.hintRibbon.fillStyle(0x18101c, 0.52);
        this.hintRibbon.fillRect(rx, 223, rw, 13);
        this.hintRibbon.fillStyle(0x18101c, 0.28);
        this.hintRibbon.fillRect(rx - 1, 224, 1, 11);
        this.hintRibbon.fillRect(rx + rw, 224, 1, 11);
      }
    }

    this.updateZoneBadge(this.currentZone);
    this.syncZonePillVisibility();

    if (this.weatherBtnTxt?.active) {
      this.weatherBtnTxt.setText(getWeatherLabel(store.state.settings.weather, lang).toUpperCase());
      fitPixelText(this.weatherBtnTxt, 60);
    }
    if (this.moodBtnTxt?.active) {
      this.moodBtnTxt.setText(this.getMoodLabel(lang));
      fitPixelText(this.moodBtnTxt, 44);
    }
    this.touchControls?.setActionLabel(t(lang, 'petAction'));
    this.syncTouchControlsVisibility();
    this.refreshSeason();
  }

  /**
   * Renders the compact live 4-zone sanctuary minimap at bottom-right (64x36 = exact 16:9 ratio of 960x540).
   */
  private drawCornerMinimap(tSec: number): void {
    const g = this.minimapGfx;
    if (!g?.active || !g.visible) return;
    const mx = 410;
    const my = 229;
    const mw = 64;
    const mh = 36;
    g.clear();

    // Crisp walnut-brass pixel frame w/ soft drop shadow
    g.fillStyle(0x100914, 0.45);
    g.fillRect(mx, my + 1, mw + 1, mh + 1);
    g.fillStyle(0x1c1420, 0.96);
    g.fillRect(mx - 2, my - 2, mw + 4, mh + 4);
    g.fillStyle(0xc78d57, 0.96);
    g.fillRect(mx - 1, my - 1, mw + 2, mh + 2);

    // 4 themed biome quadrants
    const hw = mw / 2;
    const hh = mh / 2;
    g.fillStyle(0x5c7c3e, 1); // NW Meadow
    g.fillRect(mx, my, hw, hh);
    g.fillStyle(0x6d7f4b, 1); // NE Blossom Orchard
    g.fillRect(mx + hw, my, hw, hh);
    g.fillStyle(0x536f3c, 1); // SW Cottage Hill
    g.fillRect(mx, my + hh, hw, hh);
    g.fillStyle(0x3b5d47, 1); // SE Pine Cove
    g.fillRect(mx + hw, my + hh, hw, hh);

    // Subtle zone divider hairline
    g.fillStyle(0x283622, 0.45);
    g.fillRect(mx + hw, my, 1, mh);
    g.fillRect(mx, my + hh, mw, 1);

    // Dirt paths
    g.fillStyle(0x9e7d55, 0.9);
    g.fillRect(mx + 4, my + 8, mw - 10, 2);
    g.fillRect(mx + 14, my + 2, 2, mh - 4);
    g.fillRect(mx + 14, my + 26, 36, 2);

    // Sakura orchard dots (NE)
    g.fillStyle(0xffb5d2, 0.92);
    g.fillRect(mx + 39, my + 4, 2, 2);
    g.fillRect(mx + 54, my + 6, 2, 2);
    g.fillRect(mx + 44, my + 13, 2, 2);

    // Water bodies (NW Koi Pond, NE Koi Brook, SE Pine Tide Cove)
    g.fillStyle(0x338699, 1);
    g.fillEllipse(mx + 22, my + 11, 12, 8);
    g.fillRect(mx + 49, my + 1, 3, 17);
    g.fillEllipse(mx + 50, my + 27, 13, 8);

    // Cat Cottage roof pip (SW)
    g.fillStyle(0xb5533a, 1);
    g.fillRect(mx + 11, my + 22, 5, 4);
    g.fillStyle(0xffe08a, 1);
    g.fillRect(mx + 13, my + 24, 1, 1);

    // Placed decor micro-pips
    g.fillStyle(0xf5e2bc, 0.72);
    for (const d of store.state.placedDecor) {
      const p = projectWorldToMap(d.x, d.y, mx, my, mw, mh);
      g.fillRect(p.x, p.y, 1, 1);
    }

    // Companion squad cats (soft rose dots)
    for (const a of this.actors) {
      if (a.isHero) continue;
      const p = projectWorldToMap(a.x, a.y, mx, my, mw, mh);
      g.fillStyle(0x1c1420, 0.9);
      g.fillRect(p.x - 1, p.y - 1, 3, 3);
      g.fillStyle(0xff9ec4, 1);
      g.fillRect(p.x, p.y, 1, 1);
    }

    // Live camera viewport frame
    const cam = this.cameras?.main;
    if (cam) {
      const visW = VIEW_W / Math.max(1, this.zoomLevel);
      const visH = VIEW_H / Math.max(1, this.zoomLevel);
      const cx = cam.scrollX + VIEW_W * 0.5;
      const cy = cam.scrollY + VIEW_H * 0.5;
      const vx = Math.round(mx + ((cx - visW * 0.5) / SANCTUARY_W) * mw);
      const vy = Math.round(my + ((cy - visH * 0.5) / SANCTUARY_H) * mh);
      const vw = Math.max(6, Math.round((visW / SANCTUARY_W) * mw));
      const vh = Math.max(4, Math.round((visH / SANCTUARY_H) * mh));
      g.lineStyle(1, 0xfff5d4, 0.78);
      g.strokeRect(
        Phaser.Math.Clamp(vx, mx, mx + mw - vw),
        Phaser.Math.Clamp(vy, my, my + mh - vh),
        Math.min(mw, vw),
        Math.min(mh, vh),
      );
    }

    // Hero Mochi pulsing golden beacon
    const hero = this.actors.find((a) => a.isHero) ?? this.actors[0];
    if (hero) {
      const hp = projectWorldToMap(hero.x, hero.y, mx, my, mw, mh);
      const pulse = Math.sin(tSec * 5.2) > 0;
      g.fillStyle(0x1c1420, 1);
      g.fillCircle(hp.x, hp.y, pulse ? 3 : 2);
      g.fillStyle(pulse ? 0xfff6a8 : 0xffd54a, 1);
      g.fillCircle(hp.x, hp.y, pulse ? 2 : 1.5);
    }
  }

  /**
   * Subtle diagonal golden sunbeams (day/sunset, non-drizzle) + seasonal Winter frost drifts & Tết glowing lanterns.
   */
  private syncKittenActors(): void {
    for (const k of this.kittenActors) {
      k.img.destroy();
      k.shadow.destroy();
    }
    this.kittenActors = [];
    if (this.milkBowlImg) {
      this.milkBowlImg.destroy();
      this.milkBowlImg = null;
    }

    const list = store.state.nursery?.kittens ?? [];
    if (list.length === 0 || !this.textures.exists('kittens_sheet')) return;

    // Interactive ceramic milk saucer nestled in Mochi's Meadow
    if (this.textures.exists('festival_props')) {
      const bowl = this.add
        .image(176, 152, 'festival_props', FESTIVAL_PROP_FRAME.milkBowl)
        .setOrigin(0.5, 29 / 32)
        .setScale(0.72)
        .setDepth(152)
        .setInteractive({ useHandCursor: true });
      bowl.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (ptr.rightButtonReleased() || this.photoModeActive || this.isAnyOverlayOpen()) return;
        sound.unlock();
        sound.kittenMew();
        this.openNurseryOverlay('kittens');
      });
      this.milkBowlImg = bowl;
    }

    const spawns: readonly [number, number][] = [
      [158, 162],
      [204, 174],
      [142, 184],
      [234, 192],
      [194, 128],
      [126, 156],
    ];
    list.forEach((data, idx) => {
      const [sx, sy] = spawns[idx % spawns.length];
      const shadow = this.add.ellipse(sx, sy + 1, 11, 4, 0x161c12, 0.36).setDepth(2);
      const img = this.add
        .image(sx, sy, 'kittens_sheet', getKittenFrame(data.coat, idx === 3 ? 3 : 0))
        .setOrigin(0.5, 14 / 16)
        .setDepth(sy)
        .setInteractive({ useHandCursor: true });
      const actor = {
        id: data.id,
        coat: data.coat,
        mentorCatId: data.mentorCatId,
        img,
        shadow,
        x: sx,
        y: sy,
        vx: 0,
        vy: 0,
        mode: (idx % 3 === 2 ? 'nap' : 'idle') as 'idle' | 'follow' | 'pounce' | 'nap',
        timer: 1.5 + idx * 0.8,
        animPhase: idx * 1.4,
        facingRight: idx % 2 === 0,
      };
      img.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (ptr.rightButtonReleased() || this.photoModeActive || this.isAnyOverlayOpen()) return;
        sound.unlock();
        sound.kittenMew();
        const res = store.petKitten(data.id);
        if (res.ok) {
          actor.mode = 'pounce';
          actor.timer = 0.7;
          spawnParticleBurst(this, actor.x, actor.y - 8, 2, 5, 0xff9ec2, 20, Math.round(actor.y) + 8);
          const nm = store.state.settings.lang === 'vi' ? data.nameVi : data.name;
          spawnFloatingText(this, actor.x, actor.y - 16, `${nm} +${res.affectionGain}♥`, '#ffb8d4', 7);
          this.refreshHud();
        }
      });
      this.kittenActors.push(actor);
    });
  }

  private updateKittenActors(tSec: number, dt: number): void {
    for (const k of this.kittenActors) {
      k.animPhase += dt * 5.2;
      k.timer -= dt;
      const mentor =
        this.actors.find((a) => a.breedId === k.mentorCatId) ??
        this.actors.find((a) => a.isHero) ??
        this.actors[0];
      if (k.timer <= 0) {
        const dist = mentor ? Math.hypot(mentor.x - k.x, mentor.y - k.y) : 0;
        if (mentor && dist > 56 && dist < 240) {
          k.mode = 'follow';
          k.timer = 2.0 + Math.random() * 1.6;
        } else {
          const roll = Math.random();
          k.mode = roll < 0.34 ? 'nap' : roll < 0.62 ? 'idle' : 'pounce';
          k.timer = 1.6 + Math.random() * 2.2;
        }
      }
      if (k.mode === 'follow' && mentor) {
        const dx = mentor.x - 16 - k.x;
        const dy = mentor.y + 8 - k.y;
        const d = Math.hypot(dx, dy);
        if (d > 14) {
          const sp = 34;
          const nx = k.x + (dx / d) * sp * dt;
          const ny = k.y + (dy / d) * sp * dt;
          if (!this.isInsidePond(nx, ny, 8) && !this.isInsideCove(nx, ny, 8)) {
            k.x = Phaser.Math.Clamp(nx, 28, SANCTUARY_W - 28);
            k.y = Phaser.Math.Clamp(ny, 48, SANCTUARY_H - 28);
          }
          k.facingRight = dx >= 0;
        } else {
          k.mode = 'idle';
          k.timer = 1.4;
        }
      }
      const col: 0 | 1 | 2 | 3 =
        k.mode === 'nap'
          ? 3
          : k.mode === 'pounce'
            ? 2
            : k.mode === 'follow'
              ? (Math.floor(k.animPhase * 1.4) % 2 === 0 ? 1 : 0)
              : 0;
      const hopY = k.mode === 'follow' && col === 1 ? -2 : k.mode === 'pounce' ? -Math.abs(Math.sin(tSec * 8 + k.animPhase)) * 2 : 0;
      k.img
        .setFrame(getKittenFrame(k.coat, col))
        .setFlipX(!k.facingRight)
        .setPosition(Math.round(k.x), Math.round(k.y + hopY))
        .setDepth(Math.round(k.y));
      k.shadow.setPosition(Math.round(k.x), Math.round(k.y + 1));
    }
  }

  private rebuildFestivalLayer(): void {
    for (const p of this.festivalProps) p.destroy();
    this.festivalProps = [];
    for (const l of this.skyLanterns) l.img.destroy();
    this.skyLanterns = [];
    if (this.festivalGfx?.active) this.festivalGfx.clear();

    const active = store.state.festivals?.activeFestival ?? 'none';
    const def = FESTIVAL_MAP[active] ?? FESTIVAL_MAP.none;
    if (this.festivalGlaze?.active) {
      this.festivalGlaze.setFillStyle(def.skyGlazeHex, def.skyGlazeAlpha);
    }
    if (active === 'none' || !this.textures.exists('festival_props')) return;

    if (active === 'lantern_night') {
      const seeds: readonly [number, number, number, number][] = [
        [72, 118, 9, 0.72],
        [136, 74, 7, 0.86],
        [214, 96, 8, 0.68],
        [296, 68, 10, 0.92],
        [364, 112, 7.5, 0.78],
        [428, 84, 8.5, 0.84],
        [184, 188, 6.5, 0.65],
        [326, 152, 7, 0.7],
      ];
      seeds.forEach(([lx, ly, sp, sc], idx) => {
        const img = this.add
          .image(lx, ly, 'festival_props', FESTIVAL_PROP_FRAME.skyLantern)
          .setScale(sc)
          .setDepth(645)
          .setInteractive({ useHandCursor: true });
        img.on('pointerup', (ptr: Phaser.Input.Pointer) => {
          if (ptr.rightButtonReleased() || this.photoModeActive || this.isAnyOverlayOpen()) return;
          sound.unlock();
          sound.festivalChime();
          store.recordLanternReleased();
          spawnParticleBurst(this, img.x, img.y, 2, 6, 0xffe27a, 24, 650);
          spawnFloatingText(this, img.x, img.y - 12, '★ +2g WISH!', '#ffe88a', 7);
          this.refreshHud();
        });
        this.skyLanterns.push({ img, x: lx, y: ly, speed: sp, phase: idx * 1.35, scale: sc });
      });
    } else if (active === 'sakura_picnic') {
      const mat = this.add
        .image(186, 198, 'festival_props', FESTIVAL_PROP_FRAME.picnicMat)
        .setOrigin(0.5, 29 / 32)
        .setScale(1.15)
        .setDepth(18);
      this.festivalProps.push(mat);
    } else if (active === 'harvest_moon') {
      const stand = this.add
        .image(252, 184, 'festival_props', FESTIVAL_PROP_FRAME.dangoStand)
        .setOrigin(0.5, 29 / 32)
        .setDepth(184)
        .setInteractive({ useHandCursor: true });
      stand.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (ptr.rightButtonReleased() || this.photoModeActive || this.isAnyOverlayOpen()) return;
        sound.unlock();
        sound.comboChime(5, true);
        spawnFloatingText(
          this,
          252,
          158,
          store.state.settings.lang === 'vi' ? 'Bánh dango ngọt lịm! ★' : 'Sweet harvest dango! ★',
          '#fff0a6',
          7,
        );
      });
      this.festivalProps.push(stand);
    }
  }

  private drawFestivalFx(tSec: number, dt: number): void {
    const g = this.festivalGfx;
    if (!g?.active) return;
    g.clear();
    const active = store.state.festivals?.activeFestival ?? 'none';
    if (active === 'none') return;

    if (active === 'lantern_night') {
      // Cozy catenary warm festival string lights arched across NW meadow
      const drawString = (x1: number, y1: number, x2: number, y2: number, sag: number, count: number) => {
        g.lineStyle(1, 0x241729, 0.72);
        let px = x1;
        let py = y1;
        for (let i = 1; i <= count; i++) {
          const u = i / count;
          const nx = x1 + (x2 - x1) * u;
          const ny = y1 + (y2 - y1) * u + Math.sin(u * Math.PI) * sag;
          g.lineBetween(px, py, nx, ny);
          px = nx;
          py = ny;
          if (i < count) {
            const pulse = 0.78 + 0.22 * Math.sin(tSec * 3.4 + i * 1.1);
            g.fillStyle(0xffa938, 0.16 * pulse);
            g.fillCircle(nx, ny + 1, 7);
            g.fillStyle(0xffe680, 0.95 * pulse);
            g.fillCircle(nx, ny + 1, 1.5);
          }
        }
      };
      drawString(44, 52, 152, 46, 12, 7);
      drawString(152, 46, 266, 56, 14, 7);
      drawString(266, 56, 434, 62, 14, 8);

      // Gently drifting rising glowing paper sky lanterns + pond shimmer reflections
      for (const l of this.skyLanterns) {
        l.y -= l.speed * dt;
        if (l.y < -22) l.y = 258;
        const drawX = l.x + Math.sin(tSec * 0.9 + l.phase) * 7;
        const pulse = 0.85 + 0.15 * Math.sin(tSec * 4.2 + l.phase);
        g.fillStyle(0xff9e32, 0.11 * pulse);
        g.fillCircle(drawX, l.y, 18 * l.scale);
        g.fillStyle(0xffd866, 0.18 * pulse);
        g.fillCircle(drawX, l.y, 10 * l.scale);
        l.img.setPosition(Math.round(drawX), Math.round(l.y));
      }

      // Warm golden shimmer reflection discs resting softly on NW Koi Pond
      g.fillStyle(0xffc95e, 0.14);
      g.fillEllipse(324, 142, 22, 6);
      g.fillEllipse(366, 156, 18, 5);
    } else if (active === 'sakura_picnic') {
      // Swirling pink cherry blossom petals across meadow
      for (let i = 0; i < 16; i++) {
        const px = ((i * 53 + tSec * (14 + (i % 4) * 3)) % 490) - 5;
        const py = ((i * 37 + tSec * (11 + (i % 3) * 4)) % 256) + 4;
        g.fillStyle(i % 2 === 0 ? 0xffb8d4 : 0xffe6f0, 0.88);
        g.fillRect(Math.round(px), Math.round(py), 2, 2);
      }
    } else if (active === 'harvest_moon') {
      // Radiant full moon reflection shimmering in NW Koi Pond
      const sway = Math.sin(tSec * 2.1) * 2;
      g.fillStyle(0xffe878, 0.18);
      g.fillCircle(342, 148, 18);
      g.fillStyle(0xfff2a8, 0.36);
      g.fillEllipse(342 + sway * 0.4, 148, 22, 12);
      g.fillStyle(0xfffbe0, 0.55);
      g.fillRect(Math.round(335 + sway), 146, 14, 2);
      g.fillRect(Math.round(338 - sway * 0.6), 150, 9, 1);
    }
  }

  private drawSunbeamsAndSeasonAccents(tSec: number): void {
    const sb = this.sunbeamGfx;
    if (sb?.active) {
      sb.clear();
      const weather = store.state.settings.weather;
      const mood = this.lastActiveMood;
      if (mood !== 'night' && weather !== 'drizzle') {
        const isSunset = mood === 'sunset';
        const tint = isSunset ? 0xffd996 : 0xfff6cf;
        const baseA = isSunset ? 0.045 : 0.036;
        const drift = Math.sin(tSec * 0.35) * 14;
        const beams: readonly [number, number, number][] = [
          [42 + drift, 36, 1.0],
          [178 + drift * 0.8, 52, 0.85],
          [326 + drift * 1.1, 40, 0.95],
        ];
        for (const [bx, bw, mult] of beams) {
          const pulse = (0.78 + 0.22 * Math.sin(tSec * 0.9 + bx * 0.02)) * mult;
          sb.fillStyle(tint, baseA * pulse);
          sb.fillPoints(
            [
              new Phaser.Geom.Point(bx, 0),
              new Phaser.Geom.Point(bx + bw, 0),
              new Phaser.Geom.Point(bx + bw + 72, 270),
              new Phaser.Geom.Point(bx + 72, 270),
            ],
            true,
          );
        }
      }
    }

    const sa = this.seasonAccentGfx;
    const season = store.state.settings.season;
    if (!sa?.active) return;
    if (season === 'tet') {
      // Gently glowing dark-outlined red & gold Tết festival lanterns hung above landmarks!
      sa.setDepth(620);
      sa.clear();
      this.seasonAccentDrawn = 'tet';
      const sway = Math.sin(tSec * 2.1) * 0.9;
      const glowPulse = 0.86 + 0.14 * Math.sin(tSec * 4.2);
      const lanterns: readonly [number, number][] = [
        [152, 50], // Wishing well roof eaves
        [398, 92], // Castle road approach
        [458, 98], // Castle road gate
        [642, 82], // Sakura archway
        [182, 344], // Cat cottage eaves left
        [226, 344], // Cat cottage eaves right
        [720, 358], // Pine cove lantern post
      ];
      for (const [lx, ly] of lanterns) {
        const x = Math.round(lx + sway);
        const y = Math.round(ly);
        sa.fillStyle(0xff6b38, 0.14 * glowPulse);
        sa.fillCircle(x, y + 3, 12);
        sa.fillStyle(0xffd25a, 0.18 * glowPulse);
        sa.fillCircle(x, y + 3, 7);
        // Dark outline + silk crimson drum + gold caps + tassel
        sa.fillStyle(0x1c1420, 1);
        sa.fillRect(x - 3, y, 6, 7);
        sa.fillStyle(0xd92b2b, 1);
        sa.fillRect(x - 2, y + 1, 4, 5);
        sa.fillStyle(0xff6b4a, 1);
        sa.fillRect(x - 1, y + 2, 2, 3);
        sa.fillStyle(0xffe066, 1);
        sa.fillRect(x - 2, y, 4, 1);
        sa.fillRect(x - 2, y + 6, 4, 1);
        sa.fillRect(x, y + 7, 1, 2);
      }
      return;
    }

    if (this.seasonAccentDrawn === season) return;
    this.seasonAccentDrawn = season;
    sa.setDepth(8);
    sa.clear();
    if (season === 'winter') {
      // Soft organic pixel-snow drift pockets nestled along stones, trees & cottage yard!
      const drifts: readonly [number, number, number, number][] = [
        [68, 72, 22, 8], [148, 86, 20, 7], [250, 92, 22, 7], [428, 178, 24, 8],
        [92, 212, 28, 9], [312, 218, 24, 8], [556, 98, 28, 9], [718, 124, 24, 8],
        [832, 198, 26, 9], [164, 388, 30, 10], [268, 412, 24, 8], [648, 434, 28, 9],
        [814, 378, 26, 9], [462, 318, 22, 7],
      ];
      for (const [dx, dy, dw, dh] of drifts) {
        sa.fillStyle(0xb6dcf0, 0.52);
        sa.fillEllipse(dx, dy + 1, dw, dh);
        sa.fillStyle(0xecf9ff, 0.72);
        sa.fillEllipse(dx - 1, dy, dw - 4, Math.max(4, dh - 2));
        sa.fillStyle(0xffffff, 0.86);
        sa.fillEllipse(dx - 3, dy - 1, Math.max(6, Math.round(dw * 0.45)), Math.max(2, dh - 4));
      }
    }
  }

  private drawSanctuaryFx(tSec: number, dt: number): void {
    // 1. SE Whispering Pines rustic stone campfire: warm circular aura + flickering pixel flames + embers
    const cg = this.campfireGfx;
    if (cg?.active) {
      cg.clear();
      const isNight = this.lastActiveMood === 'night';
      const flicker = 0.88 + 0.12 * Math.sin(tSec * 9.5);
      const gMult = (isNight ? 1.35 : this.lastActiveMood === 'sunset' ? 0.95 : 0.62) * flicker;
      cg.fillStyle(0xff8a2b, 0.08 * gMult);
      cg.fillCircle(CAMPFIRE_X, CAMPFIRE_Y - 5, 28);
      cg.fillStyle(0xffaa44, 0.13 * gMult);
      cg.fillCircle(CAMPFIRE_X, CAMPFIRE_Y - 5, 17);
      cg.fillStyle(0xffdf7a, 0.15 * gMult);
      cg.fillCircle(CAMPFIRE_X, CAMPFIRE_Y - 5, 9);

      const sway = Math.round(Math.sin(tSec * 11) * 1.1);
      const tall = Math.round(Math.sin(tSec * 14 + 0.8) * 1.4);
      cg.fillStyle(0xd94826, 0.95);
      cg.fillRect(CAMPFIRE_X - 4, CAMPFIRE_Y - 6, 8, 6);
      cg.fillRect(CAMPFIRE_X - 3 + sway, CAMPFIRE_Y - 9 - tall, 6, 4 + tall);
      cg.fillStyle(0xff9b38, 0.98);
      cg.fillRect(CAMPFIRE_X - 3, CAMPFIRE_Y - 5, 6, 4);
      cg.fillRect(CAMPFIRE_X - 2 + sway, CAMPFIRE_Y - 8 - tall, 4, 4 + tall);
      cg.fillStyle(0xfff099, 1);
      cg.fillRect(CAMPFIRE_X - 1, CAMPFIRE_Y - 4, 2, 3);
      cg.fillRect(CAMPFIRE_X - 1 + sway, CAMPFIRE_Y - 6, 2, 2);

      this.campEmberTimer -= dt;
      if (this.campEmberTimer <= 0) {
        this.campEmberTimer = 0.42 + Math.random() * 0.45;
        spawnParticleBurst(
          this,
          CAMPFIRE_X + (Math.random() - 0.5) * 6,
          CAMPFIRE_Y - 10,
          7,
          1,
          Math.random() < 0.5 ? 0xffae4a : 0xffe478,
          11,
          CAMPFIRE_Y + 4,
        );
      }
    }

    // 2. SW Cozy Cat Cottage chimney rising circular smoke puffs
    const isLit = this.cottageLitOverride ?? this.lastActiveMood === 'night';
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = isLit ? 0.52 + Math.random() * 0.35 : 0.95 + Math.random() * 0.55;
      this.spawnSmokePuff(COTTAGE_X + 20 + (Math.random() - 0.5) * 2, COTTAGE_Y - 56, false);
    }

    const sg = this.sanctuaryFxGfx;
    if (!sg?.active) return;
    sg.clear();
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const p = this.smokePuffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.smokePuffs.splice(i, 1);
        continue;
      }
      const frac = p.age / p.life;
      p.x += (p.vx + Math.sin(tSec * 2.2 + i) * 3.5) * dt;
      p.y += p.vy * dt;
      const rad = Phaser.Math.Linear(p.r, p.maxR, frac);
      const a = p.alpha * (1 - frac) * (frac < 0.15 ? frac / 0.15 : 1);
      if (a > 0.01) {
        sg.fillStyle(p.color, a);
        sg.fillCircle(Math.round(p.x), Math.round(p.y), Math.max(1, Math.round(rad)));
      }
    }
  }

  private drawAnimatedPond(tSec: number, dt: number): void {
    const g = this.pondWaterGfx;
    g.clear();

    const mood = this.lastActiveMood;
    const isNight = mood === 'night';
    const isSunset = mood === 'sunset';

    // Stepped teal water tiers + subtle emerald-to-teal shoreline shelf (KG-103!)
    const deepCol = isNight ? 0x132b3d : 0x1e4e61;
    const midCol = isNight ? 0x1f455e : 0x2d6f82;
    const shelfCol = isNight ? 0x245666 : 0x3b8a82;
    const shallowCol = isNight ? 0x2e607a : 0x438e9e;
    const reflCol = isSunset ? 0xf5c892 : isNight ? 0x7398c2 : 0x99d6db;

    const wv = this.cameras?.main?.worldView;
    const visL = (wv ? wv.left : 0) - 32;
    const visR = (wv ? wv.right : SANCTUARY_W) + 32;
    const visT = (wv ? wv.top : 0) - 32;
    const visB = (wv ? wv.bottom : SANCTUARY_H) + 32;

    // 1. NW Mochi's Meadow Koi Pond (classic Ref #4 look preserved!)
    if (POND_CX + POND_RX >= visL && POND_CX - POND_RX <= visR && POND_CY + POND_RY >= visT && POND_CY - POND_RY <= visB) {
      for (let y = POND_CY - POND_RY + 2; y <= POND_CY + POND_RY - 2; y += 2) {
        const dy = (y - POND_CY) / (POND_RY - 2);
        if (Math.abs(dy) >= 1) continue;
        const halfSpan = Math.sqrt(1 - dy * dy) * (POND_RX - 3);
        const waveL = Math.round(Math.sin(y * 0.14 + 0.5) * 4);
        const waveR = Math.round(Math.cos(y * 0.12 - 0.3) * 4);
        const lx = Math.round(POND_CX - halfSpan + waveL);
        const rx = Math.round(POND_CX + halfSpan + waveR);
        const w = rx - lx;
        if (w <= 4) continue;

        g.fillStyle(shelfCol, 1);
        g.fillRect(lx, y, w, 2);

        const shelfInset = Math.abs(dy) > 0.78 ? 2 : 6;
        if (w > shelfInset * 2 + 2) {
          g.fillStyle(midCol, 1);
          g.fillRect(lx + shelfInset, y, w - shelfInset * 2, 2);
        }

        if (y < POND_CY - 22) {
          const sx = Math.round(Math.sin(tSec * 2.4 + y * 0.35) * 2);
          g.fillStyle(deepCol, 0.85);
          g.fillRect(lx + 2, y, Math.max(0, w - 4 + sx), 2);
        }

        if (y > POND_CY - 24 && y < POND_CY + 30) {
          const innerOff = Math.round(Math.sin(tSec * 2.1 + y * 0.25) * 2);
          const ix = Math.round(lx + w * 0.18 + innerOff);
          const iw = Math.round(w * 0.62);
          g.fillStyle(shallowCol, 0.9);
          g.fillRect(ix, y, iw, 2);
        }

        if (y > POND_CY + 2 && y < POND_CY + 28) {
          const shift = Math.round(Math.sin(tSec * 2.8 + y * 0.45) * 2);
          const cx = POND_CX - 34 + shift;
          const cw = Math.round(40 - Math.abs(y - (POND_CY + 15)) * 2.2);
          if (cw > 6) {
            g.fillStyle(deepCol, 0.72);
            g.fillRect(cx - cw / 2, y, cw, 2);
          }
        }

        if (y > POND_CY + 28 && Math.floor(tSec * 3 + y) % 3 === 0) {
          g.fillStyle(0xdcf5f0, 0.55);
          g.fillRect(lx + 6, y, Math.min(18, w - 12), 1);
        }
      }

      g.fillStyle(reflCol, isSunset ? 0.52 : 0.4);
      for (let i = 0; i < 6; i++) {
        const ry = POND_CY - 12 + i * 7;
        const sx = POND_CX + 6 + Math.round(Math.sin(tSec * 2.5 + i * 1.1) * 7);
        const sw = 10 + (i % 3) * 6;
        g.fillRect(sx, ry, sw, 2);
      }

      g.fillStyle(0xffffff, 0.75);
      for (let i = 0; i < 4; i++) {
        const pulse = Math.sin(tSec * 3.7 + i * 2.1);
        if (pulse > 0.35) {
          g.fillRect(Math.round(POND_CX - 28 + i * 24), Math.round(POND_CY - 8 + (i % 2) * 22), 4, 1);
        }
      }

      for (const f of this.pondFishShadows) {
        f.angle += f.speed * dt;
        const fx = Math.round(POND_CX + Math.cos(f.angle) * f.rx * 0.72);
        const fy = Math.round(POND_CY + Math.sin(f.angle) * f.ry * 0.65);
        g.fillStyle(f.color, 0.55);
        g.fillRect(fx - 3, fy - 1, 6, 3);
        const tx = f.speed > 0 ? fx - 5 : fx + 3;
        g.fillRect(tx, fy + (Math.sin(tSec * 8 + f.angle) > 0 ? -1 : 1), 2, 1);
      }
    }

    // 2. NE Blossom Orchard meandering shallow teal brook + flowing wave shimmer & drifting petals!
    if (776 >= visL && 680 <= visR && 268 >= visT && 0 <= visB) {
      const brookBright = isNight ? 0x356e87 : 0x52a8b2;
      for (let y = 0; y <= 264; y += 2) {
        const taper = y > 240 ? Math.max(0, 1 - (y - 240) / 28) : 1;
        const hw = Math.round(this.brookHalfWidth(y) * taper) - 2;
        if (hw <= 2) continue;
        const bcx = Math.round(this.brookCenterX(y));
        const lx = bcx - hw;
        const w = hw * 2;

        g.fillStyle(shelfCol, 1);
        g.fillRect(lx, y, w, 2);
        if (w > 8) {
          g.fillStyle(midCol, 1);
          g.fillRect(lx + 4, y, w - 8, 2);
        }
        if (w > 16) {
          const drift = Math.round(Math.sin(tSec * 2.4 - y * 0.14) * 2);
          g.fillStyle(shallowCol, 0.88);
          g.fillRect(bcx - Math.floor(w * 0.28) + drift, y, Math.floor(w * 0.56), 2);
        }
        // Subtle shadow directly beneath the arched wooden bridge
        if (y >= BRIDGE_Y - 12 && y <= BRIDGE_Y + 4) {
          g.fillStyle(deepCol, 0.55);
          g.fillRect(lx + 2, y, Math.max(2, w - 4), 2);
        }
        // Animated flowing current shimmer bands moving gently downstream
        const flowPhase = (y - tSec * 14) % 28;
        if (flowPhase >= 0 && flowPhase < 2 && w > 12) {
          const sx = bcx - Math.floor(w * 0.22) + Math.round(Math.sin(y * 0.2 + tSec * 2) * 3);
          g.fillStyle(brookBright, 0.85);
          g.fillRect(sx, y, Math.min(10, Math.floor(w * 0.42)), 1);
          g.fillStyle(reflCol, 0.48);
          g.fillRect(sx + 2, y, Math.min(5, Math.floor(w * 0.22)), 1);
        }
      }
      // Tiny pink sakura petals drifting smoothly down the orchard brook
      for (const bp of this.brookPetals) {
        bp.y += bp.speed * dt;
        if (bp.y > 246) bp.y = 8;
        const px = Math.round(this.brookCenterX(bp.y) + bp.offX + Math.sin(tSec * 1.8 + bp.phase) * 3);
        const py = Math.round(bp.y);
        if (py < BRIDGE_Y - 14 || py > BRIDGE_Y + 4) {
          g.fillStyle(bp.color, 0.85);
          g.fillRect(px, py, 2, 1);
        }
      }
    }

    // 3. SE Whispering Pines shallow emerald-turquoise Tide-Pool Cove!
    if (COVE_CX + COVE_RX >= visL && COVE_CX - COVE_RX <= visR && COVE_CY + COVE_RY >= visT && COVE_CY - COVE_RY <= visB) {
      const coveDeep = isNight ? 0x122f40 : 0x1b566a;
      const coveMid = isNight ? 0x1e4d63 : 0x297c88;
      const coveShelf = isNight ? 0x265f6e : 0x459f96;
      const coveShallow = isNight ? 0x316d82 : 0x52b0ab;

      for (let y = COVE_CY - COVE_RY + 2; y <= COVE_CY + COVE_RY - 2; y += 2) {
        const dy = (y - COVE_CY) / (COVE_RY - 2);
        if (Math.abs(dy) >= 1) continue;
        const halfSpan = Math.sqrt(1 - dy * dy) * (COVE_RX - 3);
        const waveL = Math.round(Math.sin(y * 0.13 - 0.6) * 4);
        const waveR = Math.round(Math.cos(y * 0.11 + 0.5) * 4);
        const lx = Math.round(COVE_CX - halfSpan + waveL);
        const rx = Math.round(COVE_CX + halfSpan + waveR);
        const w = rx - lx;
        if (w <= 4) continue;

        g.fillStyle(coveShelf, 1);
        g.fillRect(lx, y, w, 2);

        const shelfInset = Math.abs(dy) > 0.74 ? 3 : 8;
        if (w > shelfInset * 2 + 2) {
          g.fillStyle(coveMid, 1);
          g.fillRect(lx + shelfInset, y, w - shelfInset * 2, 2);
        }

        if (y < COVE_CY - 20) {
          const sx = Math.round(Math.sin(tSec * 2.2 + y * 0.3) * 2);
          g.fillStyle(coveDeep, 0.82);
          g.fillRect(lx + 3, y, Math.max(0, w - 6 + sx), 2);
        }

        if (y > COVE_CY - 22 && y < COVE_CY + 28) {
          const innerOff = Math.round(Math.sin(tSec * 1.9 + y * 0.24) * 2);
          const ix = Math.round(lx + w * 0.18 + innerOff);
          const iw = Math.round(w * 0.62);
          g.fillStyle(coveShallow, 0.88);
          g.fillRect(ix, y, iw, 2);
        }

        // Lapping bright sea-foam arcs along sandy southern beach edge
        if (y > COVE_CY + 26 && Math.floor(tSec * 3.4 + y * 0.5) % 3 === 0) {
          const fOff = Math.round(Math.sin(tSec * 2.6 + y) * 3);
          g.fillStyle(0xe8fbf7, 0.65);
          g.fillRect(lx + 8 + fOff, y, Math.min(24, w - 16), 1);
        }
      }

      g.fillStyle(reflCol, isSunset ? 0.5 : 0.38);
      for (let i = 0; i < 6; i++) {
        const ry = COVE_CY - 14 + i * 7;
        const sx = COVE_CX - 16 + Math.round(Math.sin(tSec * 2.3 + i * 1.25) * 8);
        const sw = 12 + (i % 3) * 6;
        g.fillRect(sx, ry, sw, 2);
      }

      g.fillStyle(0xffffff, 0.78);
      for (let i = 0; i < 5; i++) {
        const pulse = Math.sin(tSec * 3.5 + i * 1.9);
        if (pulse > 0.32) {
          g.fillRect(Math.round(COVE_CX - 36 + i * 20), Math.round(COVE_CY - 10 + (i % 2) * 24), 4, 1);
        }
      }

      for (const f of this.coveFishShadows) {
        f.angle += f.speed * dt;
        const fx = Math.round(COVE_CX + Math.cos(f.angle) * f.rx * 0.72);
        const fy = Math.round(COVE_CY + Math.sin(f.angle) * f.ry * 0.65);
        g.fillStyle(f.color, 0.55);
        g.fillRect(fx - 3, fy - 1, 6, 3);
        const tx = f.speed > 0 ? fx - 5 : fx + 3;
        g.fillRect(tx, fy + (Math.sin(tSec * 8 + f.angle) > 0 ? -1 : 1), 2, 1);
      }
    }

    // Expanding pixel ring ripples across NW Pond, NE Brook & SE Tide Cove
    this.rippleTimer -= dt;
    if (this.rippleTimer <= 0 && this.ripples.length < 28) {
      this.rippleTimer = 0.95 + Math.random() * 1.2;
      const roll = Math.random();
      if (roll < 0.4) {
        this.ripples.push({
          x: POND_CX + (Math.random() - 0.5) * 96,
          y: POND_CY + (Math.random() - 0.5) * 44,
          r: 2,
          maxR: 12 + Math.random() * 8,
          alpha: 0.72,
        });
      } else if (roll < 0.8) {
        this.ripples.push({
          x: COVE_CX + (Math.random() - 0.5) * 102,
          y: COVE_CY + (Math.random() - 0.5) * 46,
          r: 2,
          maxR: 13 + Math.random() * 8,
          alpha: 0.72,
        });
      } else {
        const by = 40 + Math.random() * 188;
        this.ripples.push({
          x: this.brookCenterX(by) + (Math.random() - 0.5) * 14,
          y: by,
          r: 1.5,
          maxR: 8 + Math.random() * 4,
          alpha: 0.62,
        });
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += dt * 11;
      rp.alpha = Math.max(0, 1 - rp.r / rp.maxR) * 0.72;
      if (rp.r >= rp.maxR) {
        this.ripples.splice(i, 1);
        continue;
      }
      if (rp.x + rp.maxR < visL || rp.x - rp.maxR > visR || rp.y + rp.maxR < visT || rp.y - rp.maxR > visB) {
        continue;
      }
      g.lineStyle(1, 0xdff7f2, rp.alpha);
      g.strokeEllipse(Math.round(rp.x), Math.round(rp.y), Math.round(rp.r * 2), Math.round(rp.r * 1.1));
    }

    // Bobbing lily pads, gentle shoreline foam arcs & swaying cattails
    for (const lp of this.lilyPads) {
      lp.img.y = Math.round(lp.baseY + Math.sin(tSec * 2.0 + lp.phase) * 1.2);
    }
    for (const fm of this.pondFoams) {
      fm.img.y = Math.round(fm.baseY + Math.sin(tSec * 1.8 + fm.phase) * 0.6);
      fm.img.setAlpha(0.42 + 0.26 * Math.sin(tSec * 2.3 + fm.phase));
    }
    for (const ct of this.cattails) {
      ct.img.angle = Math.sin(tSec * 2.2 + ct.phase) * 4.5;
    }
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);
    const tSec = time / 1000;

    this.updateSkyTint(tSec);
    this.drawSunbeamsAndSeasonAccents(tSec);
    this.drawFestivalFx(tSec, dt);
    this.updateKittenActors(tSec, dt);
    this.drawAnimatedPond(tSec, dt);
    this.drawSanctuaryFx(tSec, dt);
    this.drawCornerMinimap(tSec);

    // Auto-fade onboarding hint gently so the meadow stays open & tranquil
    if (this.hintTxt?.active && this.hintRibbon?.active) {
      if (this.hintFadeT > 0) {
        this.hintFadeT = Math.max(0, this.hintFadeT - dt);
        const a = Math.min(1, this.hintFadeT / 1.1);
        this.hintTxt.setAlpha(a * 0.9);
        this.hintRibbon.setAlpha(a);
      } else if (this.hintTxt.alpha > 0) {
        this.hintTxt.setAlpha(0);
        this.hintRibbon.setAlpha(0);
      }
    }

    const pushers: GrassPusher[] = [];
    const modalOpen = this.isAnyOverlayOpen();
    this.syncZonePillVisibility();

    // Detect keyboard movement early so virtual joystick auto-hides cleanly in 'auto' mode
    const kbX =
      (this.cursors.right.isDown || this.wasd.D.isDown ? 1 : 0) -
      (this.cursors.left.isDown || this.wasd.A.isDown ? 1 : 0);
    const kbY =
      (this.cursors.down.isDown || this.wasd.S.isDown ? 1 : 0) -
      (this.cursors.up.isDown || this.wasd.W.isDown ? 1 : 0);
    if (!modalOpen && (kbX !== 0 || kbY !== 0)) {
      this.lastInputWasKeyboard = true;
      this.hintFadeT = Math.min(this.hintFadeT, 0.6);
    }
    this.syncTouchControlsVisibility();
    const pad = gamepadPoller.poll();
    if (pad.connected) {
      if (pad.cancelJustPressed) {
        if (this.photoModeActive) this.setPhotoMode(false);
        else if (modalOpen) this.closeAllOverlays();
      } else if (pad.startJustPressed && !this.photoModeActive) {
        if (this.menuDrawer.isOpen()) this.menuDrawer.close();
        else {
          this.closeAllOverlays();
          this.menuDrawer.open();
          this.syncCameraLayers();
        }
      } else if (pad.confirmJustPressed && !modalOpen && !this.photoModeActive) {
        const hero = this.actors.find((ac) => ac.isHero);
        if (hero) this.handlePetCat(hero);
      }
    }
    const extStick = mobileBridge.getStick();
    const padActive = pad.connected && (Math.abs(pad.moveX) > 0 || Math.abs(pad.moveY) > 0);
    const joy =
      !modalOpen && !this.photoModeActive
        ? extStick.active
          ? extStick
          : padActive
            ? { dx: pad.moveX, dy: pad.moveY, magnitude: Math.min(1, Math.hypot(pad.moveX, pad.moveY)), active: true }
            : this.touchControls.isVisible()
              ? this.touchControls.getVector()
              : { dx: 0, dy: 0, magnitude: 0, active: false }
        : { dx: 0, dy: 0, magnitude: 0, active: false };
    if (joy.active) {
      this.hintFadeT = Math.min(this.hintFadeT, 0.4);
    }
    this.mobileSyncT -= dt;
    if (this.mobileSyncT <= 0) {
      this.mobileSyncT = 0.08;
      this.pushMobileSnapshot();
    }

    for (const a of this.actors) {
      // Safety net: push out any actor caught inside water/cottage bounds so no cat ever freezes.
      if (!this.isWalkablePoint(a.x, a.y, 4, 2)) {
        const safe = this.findSafeWalkablePoint(a.x, a.y, 7, 5);
        a.x = safe.x;
        a.y = safe.y;
        a.targetX = null;
        a.targetY = null;
      }
      if (a.isHero && modalOpen) {
        // Keep active hero attentive in place while browsing menus/modals (no wandering/sleeping off).
        a.vx = 0;
        a.vy = 0;
        a.targetX = null;
        a.targetY = null;
      } else if (a.isHero && !modalOpen) {
        if (kbX !== 0 || kbY !== 0) {
          a.targetX = null;
          a.targetY = null;
          a.sleeping = false;
          this.panOverride = false;
          const len = Math.hypot(kbX, kbY);
          a.vx = (kbX / len) * 68;
          a.vy = (kbY / len) * 58;
        } else if (joy.active) {
          a.targetX = null;
          a.targetY = null;
          a.sleeping = false;
          this.panOverride = false;
          const jLen = Math.hypot(joy.dx, joy.dy);
          const scale = jLen > 1 ? 1 / jLen : 1;
          a.vx = joy.dx * scale * 68;
          a.vy = joy.dy * scale * 58;
        } else if (a.targetX !== null && a.targetY !== null) {
          const dx = a.targetX - a.x;
          const dy = a.targetY - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4) {
            a.targetX = null;
            a.targetY = null;
            a.vx = 0;
            a.vy = 0;
          } else {
            a.vx = (dx / dist) * 68;
            a.vy = (dy / dist) * 58;
          }
        } else {
          a.vx = 0;
          a.vy = 0;
        }
      } else {
        // Cozy autonomous wandering & napping AI for companion cats
        a.aiTimer -= dt;
        if (a.aiTimer <= 0) {
          const roll = Math.random();
          if (roll < 0.22) {
            a.sleeping = true;
            a.targetX = null;
            a.targetY = null;
            this.showEmote(a, 4, 3.0);
            a.aiTimer = 3.5 + Math.random() * 3.5;
          } else if (roll < 0.56 && this.decorNodes.length > 0) {
            // Cozy Cat-Decor interaction AI across all 4 sanctuary zones!
            const pick = this.decorNodes[Math.floor(Math.random() * this.decorNodes.length)];
            const def = DECOR_MAP[pick.id];
            a.sleeping = false;
            a.targetX = Phaser.Math.Clamp(pick.x + (Math.random() < 0.5 ? -16 : 16), 24, SANCTUARY_W - 24);
            a.targetY = Phaser.Math.Clamp(pick.y + 6, 48, SANCTUARY_H - 30);
            const em = def.interaction === 'nap' ? 4 : def.interaction === 'warm' ? 0 : def.interaction === 'play' ? 3 : 2;
            this.showEmote(a, em, 2.4);
            a.aiTimer = 4.0 + Math.random() * 3.0;
          } else if (roll < 0.72) {
            a.sleeping = false;
            a.targetX = null;
            a.targetY = null;
            a.aiTimer = 1.6 + Math.random() * 2.2;
          } else {
            a.sleeping = false;
            const tx = Phaser.Math.Clamp(a.x + (Math.random() - 0.5) * 180, 44, SANCTUARY_W - 44);
            const ty = Phaser.Math.Clamp(a.y + (Math.random() - 0.5) * 120, 56, SANCTUARY_H - 42);
            if (!this.isBlockedByWater(tx, ty, 12) && !this.isInsideCottageFootprint(tx, ty, 8)) {
              a.targetX = tx;
              a.targetY = ty;
            }
            a.aiTimer = 2.5 + Math.random() * 3.5;
          }
        }
        if (a.targetX !== null && a.targetY !== null) {
          const dx = a.targetX - a.x;
          const dy = a.targetY - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4) {
            a.targetX = null;
            a.targetY = null;
            a.vx = 0;
            a.vy = 0;
          } else {
            a.vx = (dx / dist) * 32;
            a.vy = (dy / dist) * 28;
          }
        } else {
          a.vx = 0;
          a.vy = 0;
        }
      }

      const nextX = Phaser.Math.Clamp(a.x + a.vx * dt, 20, SANCTUARY_W - 20);
      const nextY = Phaser.Math.Clamp(a.y + a.vy * dt, 42, SANCTUARY_H - 28);
      if (this.isWalkablePoint(nextX, nextY, 4, 2)) {
        a.x = nextX;
        a.y = nextY;
      } else {
        // Axis-separated wall sliding around pond shores, brooks, and cottage edges
        const canX = Math.abs(nextX - a.x) > 0.001 && this.isWalkablePoint(nextX, a.y, 4, 2);
        const canY = Math.abs(nextY - a.y) > 0.001 && this.isWalkablePoint(a.x, nextY, 4, 2);
        if (canX) {
          a.x = nextX;
          a.vy = 0;
        } else if (canY) {
          a.y = nextY;
          a.vx = 0;
        } else {
          a.targetX = null;
          a.targetY = null;
          a.vx = 0;
          a.vy = 0;
        }
      }

      if (Math.abs(a.vx) > 2) {
        a.facingRight = a.vx > 0;
        a.rig.setFacing(a.facingRight);
      }

      a.animTimer += dt;
      const speed = Math.hypot(a.vx, a.vy);
      let hopY = 0;
      let rigScaleX = 1;
      let rigScaleY = 1;
      let rigAngle = 0;

      if (a.sleeping) {
        a.idlePose = 'none';
        a.rig.setFrame(5);
        const sleepBreath = Math.sin(tSec * 1.8 + a.hopPhase);
        rigScaleX = 1 + sleepBreath * 0.03;
        rigScaleY = 1 - sleepBreath * 0.035;
        a.zzzTxt.setVisible(true);
        a.zzzTxt.setPosition(Math.round(a.x + 8), Math.round(a.y - 18 + Math.sin(tSec * 2.5) * 2));
        a.zzzTxt.setDepth(Math.min(612, Math.round(a.y) + 75));
      } else {
        a.zzzTxt.setVisible(false);
        if (speed > 4) {
          a.idlePose = 'none';
          // 4-step bouncy pixel trot (walk0, walk0+hop, walk1, walk1+hop) + playful hop near butterflies!
          const step4 = Math.floor(a.animTimer * 10) % 4;
          a.rig.setFrame(step4 < 2 ? 2 : 3);
          const nearButterfly = this.critters.some(
            (c) => c.kind === 'butterfly' && Math.hypot(c.x - a.x, c.y - (a.y - 12)) <= 28,
          );
          hopY = step4 % 2 === 1 ? (nearButterfly ? -3.0 : -1.5) : 0;
        } else {
          // Cozy staggered idle micro-life: rhythmic breathing, eye-blink dip, stretch bow, ear-twitch, biscuit-knead!
          const breath = Math.sin(tSec * 2.2 + a.hopPhase);
          rigScaleX = 1 + breath * 0.02;
          rigScaleY = 1 + (0.5 - 0.5 * breath) * 0.03;

          let frameCol = Math.floor(a.animTimer * 2.2) % 2;

          // Subtle natural eye-blink (skip when cat wears full-visor knight helm!)
          const hatId = store.state.cats[a.breedId]?.hatId ?? 'none';
          const hasFullVisor = hatId === 'knight_helm';
          if (!hasFullVisor) {
            if (a.idleBlinkT > 0) {
              a.idleBlinkT = Math.max(0, a.idleBlinkT - dt);
              frameCol = 1;
              rigScaleY *= 0.97;
            } else {
              a.idleBlinkCd -= dt;
              if (a.idleBlinkCd <= 0) {
                a.idleBlinkT = 0.12;
                a.idleBlinkCd = 2.6 + Math.random() * 3.2;
              }
            }
          }

          // Active idle micro-pose or pick next staggered pose
          if (a.idlePose !== 'none') {
            a.idlePoseT += dt;
            const prog = Math.min(1, a.idlePoseT / Math.max(0.01, a.idlePoseDur));
            const dir = a.facingRight ? 1 : -1;
            if (a.idlePose === 'stretch') {
              const env = Math.sin(prog * Math.PI);
              rigScaleX = 1 + 0.12 * env;
              rigScaleY = 1 - 0.12 * env;
              rigAngle = dir * 1.6 * env;
              frameCol = 0;
            } else if (a.idlePose === 'twitch') {
              rigAngle = dir * Math.sin(prog * Math.PI * 2) * 3.0;
            } else if (a.idlePose === 'knead') {
              const pat = Math.sin(prog * Math.PI * 6);
              rigScaleX = 1 + pat * 0.04;
              rigScaleY = 1 - pat * 0.04;
              hopY = -Math.max(0, pat) * 0.8;
              frameCol = pat > 0 ? 1 : 0;
            }
            if (a.idlePoseT >= a.idlePoseDur) {
              a.idlePose = 'none';
              a.idlePoseCd = 4.0 + Math.random() * 3.2;
            }
          } else {
            a.idlePoseCd -= dt;
            if (a.idlePoseCd <= 0) {
              // Cozy chance to curl into a sleepy nap when loafing beside cushion/hammock/picnic_blanket/swing_bench!
              const nearNapDecor = !a.isHero && this.isNearNapDecor(a.x, a.y, 32);
              const roll = Math.random();
              if (nearNapDecor && roll < 0.48) {
                a.sleeping = true;
                a.aiTimer = Math.max(a.aiTimer, 3.8 + Math.random() * 3.2);
                a.idlePoseCd = 5.0 + Math.random() * 4.0;
              } else if (roll < 0.36) {
                a.idlePose = 'stretch';
                a.idlePoseT = 0;
                a.idlePoseDur = 0.55;
              } else if (roll < 0.72) {
                a.idlePose = 'twitch';
                a.idlePoseT = 0;
                a.idlePoseDur = 0.4;
              } else {
                a.idlePose = 'knead';
                a.idlePoseT = 0;
                a.idlePoseDur = 1.05;
              }
            }
          }

          a.rig.setFrame(frameCol);

          // Occasional spontaneous cozy emote speech bubble!
          a.idleEmoteCd -= dt;
          if (a.idleEmoteCd <= 0 && a.emoteTimer <= 0 && this.activeBark?.actor !== a) {
            a.idleEmoteCd = 7 + Math.random() * 9;
            const bagEmpty = totalBagFishCount(store.state) === 0;
            const choices = bagEmpty ? [1, 2, 5, 3] : [2, 0, 5, 3];
            this.showEmote(a, choices[Math.floor(Math.random() * choices.length)], 2.2);
          }

          // Bilingual reactive idle speech bark (at most 1 active bark at once, >= 4.5s initial calm, hidden in Photo Mode!)
          a.barkCd -= dt;
          if (
            a.barkCd <= 0 &&
            this.globalBarkCd <= 0 &&
            !this.activeBark &&
            !this.photoModeActive &&
            !modalOpen &&
            a.emoteTimer <= 0 &&
            !this.petMeTag?.visible
          ) {
            a.barkCd = 8 + Math.random() * 7;
            this.globalBarkCd = 5.5 + Math.random() * 4.0;
            this.showCatBark(a);
          }
        }
      }

      a.rig.container.setScale(rigScaleX, rigScaleY);
      a.rig.container.setAngle(rigAngle);

      // Position emote speech bubble cleanly above cat's hat
      if (a.emoteTimer > 0) {
        a.emoteTimer -= dt;
        a.emoteImg.setPosition(Math.round(a.x), Math.round(a.y - 31 + Math.sin(tSec * 4 + a.hopPhase) * 1.5));
        a.emoteImg.setDepth(Math.round(a.y) + 80);
        if (a.emoteTimer <= 0) a.emoteImg.setVisible(false);
      }

      // Collect hidden tall-grass secrets when any cat walks over them!
      const hitSecret = tryCollectGrassSecret(this.grassSecrets, a.x, a.y, 18);
      if (hitSecret) {
        const lang = store.state.settings.lang;
        if (hitSecret.kind === 'catnip') {
          store.collectGrassSecret(4, 6);
          for (const cid of store.state.ownedCats) {
            if (store.state.cats[cid]) store.state.cats[cid].mood = 100;
          }
          sound.levelUp();
          this.showEmote(a, 0, 2.5);
          spawnParticleBurst(this, hitSecret.x, hitSecret.y - 8, 0, 7, 0xff9ec2, 26, Math.round(hitSecret.y) + 20);
          spawnFloatingText(this, hitSecret.x, hitSecret.y - 20, `${t(lang, 'secretCatnip')} +♥`, '#9ef5a8', 7);
        } else if (hitSecret.kind === 'beetle') {
          store.collectGrassSecret(hitSecret.value, 2);
          sound.coin();
          this.showEmote(a, 5, 2.5);
          spawnParticleBurst(this, hitSecret.x, hitSecret.y - 8, 2, 6, 0x8ef2ff, 24, Math.round(hitSecret.y) + 20);
          spawnFloatingText(this, hitSecret.x, hitSecret.y - 20, `${t(lang, 'secretBug')} +${hitSecret.value}g`, '#8ef2ff', 7);
        } else {
          store.collectGrassSecret(hitSecret.value, 1);
          sound.coin();
          this.showEmote(a, 3, 2.2);
          spawnParticleBurst(this, hitSecret.x, hitSecret.y - 8, 5, 5, 0xffe45e, 24, Math.round(hitSecret.y) + 20);
          spawnFloatingText(this, hitSecret.x, hitSecret.y - 20, `${t(lang, 'secretCoin')} +${hitSecret.value}g`, '#ffd54a', 7);
        }
      }

      // Equipped aura step trail particles!
      const inst = store.state.cats[a.breedId];
      const trail = inst ? TRAIL_MAP[inst.trailId] : undefined;
      if (trail && trail.particleFrame >= 0 && speed > 10) {
        a.trailTimer -= dt;
        if (a.trailTimer <= 0) {
          a.trailTimer = 0.22;
          spawnParticleBurst(this, a.x, a.y - 4, trail.particleFrame, 1, trail.tint, 12, Math.round(a.y) - 1);
        }
      }

      a.rig.container.setPosition(Math.round(a.x), Math.round(a.y + hopY));
      a.rig.container.setDepth(Math.round(a.y));

      pushers.push({ x: a.x, y: a.y, vx: a.vx, vy: a.vy, radius: 19 });
    }

    // Update single serene reactive cat bark bubble & double-heart pair-bond emotes
    this.stepActiveBark(dt, modalOpen);
    this.stepPairBondEmotes(dt, modalOpen);

    // Step SpriteCook interactive Y-sorted tall grass (amplified by dynamic weather wind!)
    const windMult = getWeatherWindMultiplier(store.state.settings.weather);
    const rustles = stepGrassTufts(
      this.grassTufts,
      pushers,
      tSec,
      dt,
      (tuft) => {
        sound.grassRustle();
        spawnParticleBurst(this, tuft.x, tuft.y - 8, 1, 1, 0x9ec259, 14, Math.round(tuft.y) + 2);
      },
      windMult,
    );
    if (rustles > 0) store.recordGrassRustle(rustles);

    // Gentle wind-amplified sway on biome species trees
    for (const st of this.swayTrees) {
      if (st.img.active && !this.tweens.isTweening(st.img)) {
        st.img.setAngle(Math.sin(tSec * 1.2 + st.phase) * st.amp * windMult);
      }
    }

    // Update placed decor warm glow flicker, campfire embers, sakura petals & expansion FX!
    const isNight = this.lastActiveMood === 'night';
    for (const dn of this.decorNodes) {
      const def = DECOR_MAP[dn.id];
      if (dn.glow && !dn.glowOff) {
        const baseA = isNight ? 0.36 : this.lastActiveMood === 'sunset' ? 0.22 : 0.1;
        dn.glow.setAlpha(baseA + Math.sin(tSec * 5.2 + dn.x) * 0.05);
      }
      if ((def.id === 'mini_windmill' || def.id === 'wind_chime' || def.id === 'koi_banner') && !this.tweens.isTweening(dn.sprite)) {
        const rate = def.id === 'mini_windmill' ? 2.8 : 2.1;
        const amp = def.id === 'mini_windmill' ? 3.2 : 2.4;
        dn.sprite.setAngle(Math.sin(tSec * rate + dn.x * 0.1) * amp * Math.min(1.6, windMult));
      }
      if (def.hasEmbers || def.hasPetals || def.id === 'catnip_patch') {
        dn.fxTimer -= dt;
        if (dn.fxTimer <= 0) {
          if (def.id === 'catnip_patch') {
            dn.fxTimer = 1.6 + Math.random() * 1.2;
            spawnParticleBurst(
              this,
              dn.x + (Math.random() - 0.5) * 14,
              dn.y - 12,
              2,
              1,
              0x9ef5b8,
              8,
              Math.round(dn.y) + 2,
            );
          } else {
            dn.fxTimer = def.hasEmbers ? 0.55 + Math.random() * 0.5 : 1.1 + Math.random() * 0.8;
            spawnParticleBurst(
              this,
              dn.x + (Math.random() - 0.5) * 10,
              dn.y - (def.hasPetals ? 22 : 14),
              def.hasEmbers ? 7 : 4,
              1,
              def.hasEmbers ? 0xffae4a : 0xffc0d8,
              10,
              Math.round(dn.y) + 2,
            );
          }
        }
      }
    }

    // Update & render twinkling hidden secrets inside tall grass tufts across all 4 zones!
    stepGrassSecrets(this.grassSecrets, dt);
    this.secretSpawnTimer -= dt;
    if (this.secretSpawnTimer <= 0 && this.grassSecrets.length < 4) {
      this.secretSpawnTimer = 5.5 + Math.random() * 4.0;
      const spawned = spawnGrassSecret(this.nextSecretId++, this.grassTufts, this.grassSecrets);
      if (spawned) this.grassSecrets.push(spawned);
    }
    this.secretGfx.clear();
    for (const sc of this.grassSecrets) {
      const pulse = 0.45 + 0.55 * Math.sin(tSec * 5.5 + sc.phase);
      const col = sc.kind === 'coin' ? 0xffe45e : sc.kind === 'beetle' ? 0x82f0ff : 0x9ef59e;
      const sx = Math.round(sc.x);
      const sy = Math.round(sc.y - 7 + Math.sin(tSec * 3 + sc.phase) * 1.5);
      this.secretGfx.fillStyle(col, pulse * 0.35);
      this.secretGfx.fillRect(sx - 3, sy - 3, 6, 6);
      this.secretGfx.fillStyle(0xffffff, pulse);
      this.secretGfx.fillRect(sx - 2, sy, 5, 1);
      this.secretGfx.fillRect(sx, sy - 2, 1, 5);
    }

    // Update dynamic pixel weather layer, living wildlife critters & ambient leaping pond koi
    this.weatherLayer.update(tSec, dt);
    this.updateWildlifeCritters(tSec, dt);
    this.koiLeapTimer -= dt;
    if (this.koiLeapTimer <= 0) {
      this.koiLeapTimer = 5.2 + Math.random() * 4.5;
      this.triggerLeapingKoi();
    }

    for (let i = 0; i < this.grassTufts.length; i++) {
      const tuft = this.grassTufts[i];
      const spr = this.grassSprites[i];
      spr.setAngle(tuft.lean * 4.2);
      spr.setScale(1 + tuft.trample * 0.16, 1 - tuft.trample * 0.42);
      spr.setPosition(Math.round(tuft.x + tuft.lean * 0.35), Math.round(tuft.y));
    }

    // Drifting leaves + viewport-anchored seasonal snowflakes / Tết petals & confetti
    const isWinterSnow = this.appliedSeason === 'winter';
    for (const lf of this.leaves) {
      if (!lf.img.visible) continue;
      lf.img.x += (lf.vx + Math.sin(tSec * 2 + lf.phase) * 7) * dt;
      lf.img.y += lf.vy * dt;
      lf.img.angle = Math.sin(tSec * 3.4 + lf.phase) * 24;
      if (lf.img.x > SANCTUARY_W + 10) lf.img.x = -10;
      if (lf.img.x < -12) lf.img.x = SANCTUARY_W + 8;
      if (lf.img.y > SANCTUARY_H + 8) {
        lf.img.y = -8;
        lf.img.x = Math.random() * SANCTUARY_W;
      }
    }
    for (const sf of this.seasonFlakes) {
      if (!sf.img.visible) continue;
      sf.img.x += (sf.vx + Math.sin(tSec * 1.9 + sf.phase) * (isWinterSnow ? 5.5 : 8)) * dt;
      sf.img.y += sf.vy * dt;
      if (isWinterSnow) {
        sf.img.angle = 0;
        sf.img.setAlpha(sf.baseAlpha * (0.68 + 0.32 * Math.sin(tSec * 3.2 + sf.phase * 1.7)));
      } else {
        sf.img.angle = Math.sin(tSec * 3.6 + sf.phase) * 26;
      }
      if (sf.img.x > VIEW_W + 8) sf.img.x = -6;
      if (sf.img.x < -8) sf.img.x = VIEW_W + 6;
      if (sf.img.y > VIEW_H + 6) {
        sf.img.y = -6;
        sf.img.x = Math.random() * VIEW_W;
      }
    }

    const ffVis = this.lastActiveMood === 'day' ? 0.22 : this.lastActiveMood === 'night' ? 0.95 : 0.65;
    for (const ff of this.fireflies) {
      ff.gfx.setPosition(
        Math.round(ff.baseX + Math.sin(tSec * 1.1 + ff.phase) * 10),
        Math.round(ff.baseY + Math.cos(tSec * 1.4 + ff.phase) * 6),
      );
      ff.gfx.setAlpha(ffVis * (0.35 + 0.65 * Math.max(0, Math.sin(tSec * 2.8 + ff.phase * 2))));
    }

    // Gentle pulsing first-time "PET ME!" tag anchored smoothly over hero cat Mochi
    if (this.petMeTag?.active) {
      if (store.state.stats.totalPets > 0 || store.state.stats.totalFishCaught > 0) {
        this.dismissPetMeTag();
      } else {
        const hero = this.actors.find((a) => a.isHero);
        if (hero) {
          this.petMeTag.setPosition(
            Math.round(hero.x),
            Math.round(hero.y - 36 + Math.sin(tSec * 4.2) * 2.4),
          );
          this.petMeTag.setVisible(!this.photoModeActive && !this.modals.isOpen());
        }
      }
    }

    // Upgraded 2-finger mobile pinch zoom with smooth hysteresis (cancels active pan & walk click!)
    const p1 = this.input.pointer1;
    const p2 = this.input.pointer2;
    const twoFingers =
      Boolean(p1?.isDown && p2?.isDown) &&
      !this.modals.isOpen() &&
      !this.photoModeActive &&
      !this.touchControls.isPointerCaptured(p1.id) &&
      !this.touchControls.isPointerCaptured(p2.id);
    if (twoFingers) {
      this.panPointerId = null;
      this.panDidDrag = false;
      const heroPinch = this.actors.find((a) => a.isHero);
      if (heroPinch) {
        heroPinch.targetX = null;
        heroPinch.targetY = null;
      }
      const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      if (this.pinchStartDist === null) {
        this.pinchStartDist = Math.max(12, dist);
        this.pinchStartZoom = this.targetZoom;
      } else {
        const next = computePinchZoomTarget(this.pinchStartDist, dist, this.pinchStartZoom);
        if (next !== this.targetZoom) {
          this.applyZoom(next);
          this.pinchStartDist = Math.max(12, dist);
          this.pinchStartZoom = next;
        }
      }
    } else if (this.pinchStartDist !== null && !p1?.isDown && !p2?.isDown) {
      this.pinchStartDist = null;
    }
    if (this.panPointerId !== null && !p1?.isDown && !p2?.isDown) {
      this.panPointerId = null;
      this.panDidDrag = false;
    }

    // Frame-rate-independent smooth camera zoom, damped single-finger pan (at 1x/1.5x/2x) & deadzone follow!
    const camSmooth = 1 - Math.exp(-8 * dt);
    if (Math.abs(this.targetZoom - this.zoomLevel) > 0.002) {
      this.zoomLevel += (this.targetZoom - this.zoomLevel) * camSmooth;
    } else {
      this.zoomLevel = this.targetZoom;
    }

    const heroActor = this.actors.find((a) => a.isHero);
    const heroMoving = Boolean(
      heroActor && (Math.hypot(heroActor.vx, heroActor.vy) > 1 || heroActor.targetX !== null),
    );
    if (!this.panOverride && heroActor && heroMoving) {
      const deadX = this.targetZoom > 1 ? 30 : 48;
      const deadY = this.targetZoom > 1 ? 18 : 26;
      const nudged = computeDeadzoneFollow(
        this.followGoalX,
        this.followGoalY,
        heroActor.x,
        heroActor.y - 8,
        deadX,
        deadY,
      );
      const clampedGoal = computeZoomScroll(
        nudged.x,
        nudged.y,
        this.targetZoom,
        VIEW_W,
        VIEW_H,
        SANCTUARY_W,
        SANCTUARY_H,
      );
      this.followGoalX = clampedGoal.scrollX + VIEW_W * 0.5;
      this.followGoalY = clampedGoal.scrollY + VIEW_H * 0.5;
    }

    const goalX = this.panOverride ? this.panGoalX : this.followGoalX;
    const goalY = this.panOverride ? this.panGoalY : this.followGoalY;
    const focusSmooth = this.panOverride ? 1 - Math.exp(-16 * dt) : camSmooth;
    this.camFocusX += (goalX - this.camFocusX) * focusSmooth;
    this.camFocusY += (goalY - this.camFocusY) * focusSmooth;

    this.cameras.main.setZoom(this.zoomLevel);
    const { scrollX, scrollY } = computeZoomScroll(
      this.camFocusX,
      this.camFocusY,
      this.zoomLevel,
      VIEW_W,
      VIEW_H,
      SANCTUARY_W,
      SANCTUARY_H,
    );
    this.cameras.main.setScroll(scrollX, scrollY);

    // Keep Zone Quick-Jump HUD pill in sync as player walks or pans across zone boundaries
    const seenZone = getZoneAtPoint(scrollX + VIEW_W * 0.5, scrollY + VIEW_H * 0.5);
    if (seenZone !== this.currentZone) {
      this.updateZoneBadge(seenZone);
    }
  }

  private isNearNapDecor(x: number, y: number, radius: number): boolean {
    for (const dn of this.decorNodes) {
      const def = DECOR_MAP[dn.id];
      if (!def) continue;
      if (
        def.interaction === 'nap' ||
        dn.id === 'cushion' ||
        dn.id === 'hammock' ||
        dn.id === 'picnic_blanket' ||
        dn.id === 'swing_bench'
      ) {
        if (Math.hypot(dn.x - x, dn.y - y) <= radius) return true;
      }
    }
    return false;
  }

  private resolveBarkContext(actor: GardenCatActor): CatBarkContext {
    const weather = store.state.settings.weather;
    if (weather === 'drizzle') return 'drizzle';
    if (weather === 'petals') return 'petals';
    if (this.lastActiveMood === 'night') return 'night';
    for (const other of this.actors) {
      if (other === actor) continue;
      if (Math.hypot(other.x - actor.x, other.y - actor.y) <= 72 && areBondedPair(actor.breedId, other.breedId)) {
        return 'buddy';
      }
    }
    return Math.random() < 0.5 ? 'clear' : 'idle';
  }

  private clearActiveBark(): void {
    if (!this.activeBark) return;
    if (this.activeBark.box.active) {
      this.tweens.killTweensOf(this.activeBark.box);
      this.activeBark.box.destroy(true);
    }
    this.activeBark = null;
  }

  private showCatBark(actor: GardenCatActor, forcedCtx?: CatBarkContext): void {
    if (this.photoModeActive || this.modals?.isOpen()) return;
    this.clearActiveBark();
    // Prevent heart/sleep emote icon from drawing on top of the speech bark text
    actor.emoteTimer = 0;
    actor.emoteImg.setVisible(false);
    // Hide overlapping head emote bubble so ♥ never covers the middle of the speech text
    actor.emoteTimer = 0;
    actor.emoteImg.setVisible(false);

    const lang = store.state.settings.lang;
    const ctx = forcedCtx ?? this.resolveBarkContext(actor);
    const rawLine = pickCatBark(actor.breedId, lang, ctx, actor.lastBark);
    actor.lastBark = rawLine;

    // Exact native 13px pixel_sm_outline, letterSpacing 0, world-camera depth strictly < 850
    const txt = makePixelText(this, 0, -1, sanitizePixelText(rawLine), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff8e6',
      originX: 0.5,
      originY: 0.5,
      align: 'center',
    });
    const tw = Math.max(24, Math.ceil(txt.getTextBounds(false).local.width));
    const pw = tw + 12;
    const ph = 16;
    const hw = Math.ceil(pw / 2);
    const hh = Math.ceil(ph / 2);

    const bg = this.add.graphics();
    // Subtle drop shadow
    bg.fillStyle(0x120c16, 0.42);
    bg.fillRect(-hw + 2, -hh + 2, pw - 2, ph);
    // Dark ink rounded pixel bubble outline
    bg.fillStyle(0x1c1420, 0.96);
    bg.fillRect(-hw + 1, -hh, pw - 2, ph);
    bg.fillRect(-hw, -hh + 1, pw, ph - 2);
    // Warm brass-wood inner bevel rim
    bg.fillStyle(0xb8864b, 0.96);
    bg.fillRect(-hw + 1, -hh + 1, pw - 2, ph - 2);
    // Cozy walnut interior for crisp outlined cream pixel text contrast
    bg.fillStyle(0x2d1e28, 0.95);
    bg.fillRect(-hw + 2, -hh + 2, pw - 4, ph - 4);
    // Tiny downward pointer tail anchored above cat's ears
    bg.fillStyle(0x1c1420, 0.96);
    bg.fillRect(-2, hh, 4, 2);
    bg.fillRect(-1, hh + 2, 2, 1);
    bg.fillStyle(0x2d1e28, 0.95);
    bg.fillRect(-1, hh - 1, 2, 2);

    const bx = Phaser.Math.Clamp(Math.round(actor.x), hw + 6, SANCTUARY_W - hw - 6);
    const by = Math.max(16, Math.round(actor.y - 38));
    const depth = 825;
    const box = this.add.container(bx, by, [bg, txt]).setDepth(depth);
    box.setScale(0.76).setAlpha(0);
    this.tweens.add({
      targets: box,
      scaleX: 1,
      scaleY: 1,
      alpha: 1,
      duration: 160,
      ease: 'Back.Out',
    });

    this.activeBark = {
      actor,
      box,
      halfW: hw,
      timeLeft: 2.6,
      duration: 2.6,
    };
  }

  private stepActiveBark(dt: number, modalOpen: boolean): void {
    if (this.globalBarkCd > 0) {
      this.globalBarkCd = Math.max(0, this.globalBarkCd - dt);
    }
    if (!this.activeBark) return;

    const ab = this.activeBark;
    if (this.photoModeActive || modalOpen || !ab.box.active) {
      ab.box.setVisible(false);
      if (this.photoModeActive) this.clearActiveBark();
      return;
    }

    ab.box.setVisible(true);
    ab.timeLeft -= dt;
    if (ab.timeLeft <= 0) {
      this.clearActiveBark();
      return;
    }

    const elapsedFrac = 1 - ab.timeLeft / ab.duration;
    const driftY = elapsedFrac * 4; // gentle upward float by 4px over 2.6s
    const bx = Phaser.Math.Clamp(Math.round(ab.actor.x), ab.halfW + 6, SANCTUARY_W - ab.halfW - 6);
    const by = Math.max(14, Math.round(ab.actor.y - 38 - driftY));
    ab.box.setPosition(bx, by);
    ab.box.setDepth(Math.min(820, Math.round(ab.actor.y) + 38));
    if (ab.timeLeft < 0.36) {
      ab.box.setAlpha(Math.max(0, ab.timeLeft / 0.36));
    }
  }

  private stepPairBondEmotes(dt: number, modalOpen: boolean): void {
    if (this.photoModeActive || modalOpen || this.actors.length < 2) return;
    this.pairBondScanCd -= dt;
    if (this.pairBondScanCd > 0) return;
    this.pairBondScanCd = 0.65;

    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      for (let j = i + 1; j < this.actors.length; j++) {
        const b = this.actors[j];
        const bond = areBondedPair(a.breedId, b.breedId);
        if (!bond) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) > 72) continue;
        if (!this.tryPropCooldown(`pair_bond_${bond.id}`, 9.5)) continue;

        const mx = Math.round((a.x + b.x) * 0.5);
        const my = Math.round(Math.min(a.y, b.y) - 24);
        const depth = Math.min(815, Math.round(Math.max(a.y, b.y)) + 44);

        // Twin bouncing rose & gold pixel hearts between bonded buddies!
        if (this.textures.exists('particles')) {
          const tints = [0xff7da8, 0xffe478];
          tints.forEach((tint, idx) => {
            const ox = idx === 0 ? -6 : 6;
            const heart = this.add
              .image(mx + ox, my + idx * 2, 'particles', 0)
              .setTint(tint)
              .setDepth(depth)
              .setScale(0.5);
            this.pairHeartSprites.push(heart);
            this.tweens.add({
              targets: heart,
              y: my - 16 - idx * 3,
              scaleX: 1.05,
              scaleY: 1.05,
              duration: 280,
              ease: 'Back.Out',
              onComplete: () => {
                if (!heart.active) return;
                this.tweens.add({
                  targets: heart,
                  y: heart.y - 8,
                  alpha: 0,
                  scaleX: 0.7,
                  scaleY: 0.7,
                  duration: 620,
                  ease: 'Quad.Out',
                  onComplete: () => {
                    const idxRm = this.pairHeartSprites.indexOf(heart);
                    if (idxRm >= 0) this.pairHeartSprites.splice(idxRm, 1);
                    heart.destroy();
                  },
                });
              },
            });
          });
        }
        spawnParticleBurst(this, mx, my - 2, 2, 4, 0xffe478, 18, depth - 1);
        if (a.emoteTimer <= 0 && this.activeBark?.actor !== a) this.showEmote(a, 0, 1.8);
        if (b.emoteTimer <= 0 && this.activeBark?.actor !== b) this.showEmote(b, 0, 1.8);
        return; // emit at most 1 pair burst per scan tick to keep the glade serene
      }
    }
  }
}
