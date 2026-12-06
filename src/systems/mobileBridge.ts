import { CAT_BREEDS } from '../data/cats.ts';

export type ActiveSceneKey =
  | 'BootScene'
  | 'TitleScene'
  | 'StoryScene'
  | 'GardenScene'
  | 'FishingScene'
  | 'BattleScene'
  | 'FireflyScene'
  | 'GrillScene'
  | 'LilyHopScene'
  | 'CottageScene'
  | 'CavernScene'
  | 'RegattaScene'
  | 'BonsaiScene';

export type MapTabId = 'sanctuary' | 'campaign' | 'fishing';
export type ModalKindId =
  | 'wardrobe'
  | 'cats'
  | 'decor'
  | 'fishdex'
  | 'achievements'
  | 'settings'
  | 'nursery'
  | 'festivals'
  | 'arena'
  | 'prestige';

export interface BattleCardSnapshot {
  breedId: string;
  name: string;
  cost: number;
  canAfford: boolean;
  cdFrac: number; // 0 = ready, 1 = full cooldown
}

export interface BattleHudSnapshot {
  stageLabel: string;
  chapter: number;
  energy: number;
  maxEnergy: number;
  workerLv: number;
  workerCost: number;
  autoBattle: boolean;
  specialCd: number;
  cannonCd: number;
  bossRush: boolean;
  endless: boolean;
  cards: BattleCardSnapshot[];
}

export interface FishingHudSnapshot {
  spotId: string;
  spotName: string;
  phase: 'idle' | 'charging' | 'casting' | 'waiting' | 'bite' | 'reeling' | 'caught';
  actionText: string;
}

export interface MobileHudSnapshot {
  scene: ActiveSceneKey;
  lang: 'en' | 'vi';
  coins: number;
  fishCount: number;
  ownedCats: number;
  totalCats: number;
  zoneLabel: string;
  seasonLabel: string;
  weatherLabel: string;
  moodLabel: string;
  zoom: number;
  modalOpen: boolean;
  modalKind: ModalKindId | null;
  menuOpen: boolean;
  mapOpen: boolean;
  photoMode: boolean;
  focusNormX: number; // 0..1 focal screen X for smart portrait 'fill' tracking
  forceFit: boolean; // true on title/story/modals so zero content clips
  actionLabel: string;
  battle?: BattleHudSnapshot;
  fishing?: FishingHudSnapshot;
}

export interface MobileSceneActions {
  onAction?: () => void;
  onMoveLeft?: (held: boolean) => void;
  onMoveRight?: (held: boolean) => void;
  onSlash?: () => void;
  onDash?: () => void;
  onCannon?: () => void;
  onUpgradeWorker?: () => void;
  onToggleAuto?: () => void;
  onDeployCat?: (breedId: string) => void;
  onCycleChapter?: (dir: -1 | 1) => void;
  onToggleEndless?: () => void;
  onToggleBossRush?: () => void;
  onReelHold?: (held: boolean) => void;
  onCycleSpot?: (dir: -1 | 1) => void;
  onOpenTackle?: () => void;
  onHopDir?: (dir: 'up' | 'down' | 'left' | 'right') => void;
  onFlipGrill?: () => void;
  onStoryNext?: () => void;
  onStorySkip?: () => void;
  onTitlePlay?: () => void;
  onTitleStory?: () => void;
  onOpenMap?: (tab?: MapTabId) => void;
  onOpenMenu?: () => void;
  onOpenModal?: (kind: ModalKindId) => void;
  onCloseOverlay?: () => void;
  onToggleZoom?: () => void;
  onTogglePhoto?: () => void;
  onToggleLang?: () => void;
  onGoScene?: (sceneKey: string, payload?: object) => void;
}

export interface StickVector {
  dx: number;
  dy: number;
  magnitude: number;
  active: boolean;
}

type SnapshotListener = (snap: MobileHudSnapshot) => void;
type PortraitListener = (portrait: boolean) => void;
type ClusterListener = (active: boolean) => void;

function createDefaultSnapshot(): MobileHudSnapshot {
  return {
    scene: 'BootScene',
    lang: 'en',
    coins: 0,
    fishCount: 0,
    ownedCats: 1,
    totalCats: CAT_BREEDS.length,
    zoneLabel: 'MEADOW',
    seasonLabel: 'SUMMER',
    weatherLabel: 'BREEZE',
    moodLabel: 'SUNSET',
    zoom: 1,
    modalOpen: false,
    modalKind: null,
    menuOpen: false,
    mapOpen: false,
    photoMode: false,
    focusNormX: 0.5,
    forceFit: true,
    actionLabel: 'PET ♥',
  };
}

/**
 * Pure decoupled event/state bridge between Phaser scenes and the responsive
 * Mobile Portrait Handheld Console Deck. Safe to import in Node / Vitest.
 */
class MobileBridge {
  private snap: MobileHudSnapshot = createDefaultSnapshot();
  private actions: MobileSceneActions = {};
  private stick: StickVector = { dx: 0, dy: 0, magnitude: 0, active: false };
  private portraitActive = false;
  private landscapeCluster = false;
  private listeners = new Set<SnapshotListener>();
  private portraitListeners = new Set<PortraitListener>();
  private clusterListeners = new Set<ClusterListener>();

  getSnapshot(): MobileHudSnapshot {
    return this.snap;
  }

  getActions(): MobileSceneActions {
    return this.actions;
  }

  setScene(scene: ActiveSceneKey, actions: MobileSceneActions, patch?: Partial<MobileHudSnapshot>): void {
    this.actions = actions;
    this.stick = { dx: 0, dy: 0, magnitude: 0, active: false };
    this.snap = {
      ...this.snap,
      scene,
      modalOpen: false,
      modalKind: null,
      menuOpen: false,
      mapOpen: false,
      photoMode: false,
      battle: undefined,
      fishing: undefined,
      focusNormX: 0.5,
      forceFit: scene === 'BootScene' || scene === 'TitleScene' || scene === 'StoryScene',
      ...patch,
    };
    this.emit();
  }

  updateHud(patch: Partial<MobileHudSnapshot>): void {
    this.snap = { ...this.snap, ...patch };
    this.emit();
  }

  subscribe(fn: SnapshotListener): () => void {
    this.listeners.add(fn);
    fn(this.snap);
    return () => this.listeners.delete(fn);
  }

  setPortraitActive(active: boolean): void {
    if (this.portraitActive === active) return;
    this.portraitActive = active;
    if (!active) {
      this.stick = { dx: 0, dy: 0, magnitude: 0, active: false };
    }
    this.portraitListeners.forEach((fn) => fn(active));
  }

  isPortraitActive(): boolean {
    return this.portraitActive;
  }

  onPortraitChange(fn: PortraitListener): () => void {
    this.portraitListeners.add(fn);
    return () => this.portraitListeners.delete(fn);
  }

  setLandscapeClusterActive(active: boolean): void {
    if (this.landscapeCluster === active) return;
    this.landscapeCluster = active;
    if (!active && !this.portraitActive) {
      this.stick = { dx: 0, dy: 0, magnitude: 0, active: false };
    }
    this.clusterListeners.forEach((fn) => fn(active));
  }

  isLandscapeClusterActive(): boolean {
    return this.landscapeCluster;
  }

  /** True when a DOM thumbstick is covering the canvas, so in-canvas sticks should hide. */
  hidesCanvasTouch(): boolean {
    return this.portraitActive || this.landscapeCluster;
  }

  onLandscapeClusterChange(fn: ClusterListener): () => void {
    this.clusterListeners.add(fn);
    return () => this.clusterListeners.delete(fn);
  }

  setStick(dx: number, dy: number, active: boolean): void {
    const safeDx = Number.isFinite(dx) ? Math.max(-1, Math.min(1, dx)) : 0;
    const safeDy = Number.isFinite(dy) ? Math.max(-1, Math.min(1, dy)) : 0;
    const mag = active ? Math.min(1, Math.hypot(safeDx, safeDy)) : 0;
    this.stick = active && mag > 0 ? { dx: safeDx, dy: safeDy, magnitude: mag, active: true } : { dx: 0, dy: 0, magnitude: 0, active: false };
  }

  getStick(): StickVector {
    return this.stick;
  }

  reset(): void {
    this.snap = createDefaultSnapshot();
    this.actions = {};
    this.stick = { dx: 0, dy: 0, magnitude: 0, active: false };
    this.portraitActive = false;
    this.landscapeCluster = false;
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn(this.snap));
  }
}

export const mobileBridge = new MobileBridge();
