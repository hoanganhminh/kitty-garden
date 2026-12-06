import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { t, type Lang } from '../data/i18n.ts';
import {
  mobileBridge,
  type ActiveSceneKey,
  type MobileHudSnapshot,
  type ModalKindId,
} from '../systems/mobileBridge.ts';
import { computeJoystickVector, detectCoarsePointer } from '../systems/touchInput.ts';
import {
  computePortraitStageLayout,
  isLandscapePhoneViewport,
  isPortraitViewport,
  togglePortraitFrameMode,
  type PortraitFrameMode,
  type PortraitStageLayout,
} from '../systems/viewportLayout.ts';

export interface KittyPortraitDebugHandle {
  setFrameMode: (mode: PortraitFrameMode) => PortraitStageLayout;
  toggleFrameMode: () => PortraitStageLayout;
  getFrameMode: () => PortraitFrameMode;
  getLayout: () => PortraitStageLayout;
  isPortrait: () => boolean;
  refresh: () => PortraitStageLayout;
  setCoarse: (coarse: boolean | null) => void;
}

declare global {
  interface Window {
    __kittyPortrait?: KittyPortraitDebugHandle;
  }
}

type PixelRect = readonly [x: number, y: number, w: number, h: number, fill: string];

type PixelIconId =
  | 'fish'
  | 'heart'
  | 'sword'
  | 'map'
  | 'cat'
  | 'hat'
  | 'decor'
  | 'menu'
  | 'dex'
  | 'award'
  | 'gear'
  | 'cam'
  | 'zoom'
  | 'hop'
  | 'grill'
  | 'firefly'
  | 'home'
  | 'book'
  | 'fit'
  | 'fill';

const SVG_NS = 'http://www.w3.org/2000/svg';

const PIXEL_ICONS: Record<PixelIconId, readonly PixelRect[]> = {
  fish: [
    [1, 3, 2, 2, '#69c8d6'],
    [1, 7, 2, 2, '#69c8d6'],
    [2, 5, 2, 2, '#9ce8f0'],
    [4, 3, 5, 6, '#9ce8f0'],
    [5, 2, 3, 1, '#c8f6fa'],
    [9, 4, 2, 4, '#9ce8f0'],
    [5, 4, 3, 1, '#e8fcff'],
    [8, 5, 1, 1, '#1c1420'],
  ],
  heart: [
    [2, 2, 3, 2, '#ff8fb3'],
    [7, 2, 3, 2, '#ff8fb3'],
    [1, 3, 10, 3, '#ff8fb3'],
    [2, 6, 8, 2, '#f06292'],
    [4, 8, 4, 1, '#f06292'],
    [5, 9, 2, 1, '#d44572'],
    [2, 3, 2, 1, '#ffe0eb'],
  ],
  sword: [
    [8, 1, 3, 2, '#eef5fa'],
    [7, 2, 2, 3, '#d0dfeb'],
    [5, 4, 3, 2, '#d0dfeb'],
    [4, 5, 2, 2, '#b0c4d4'],
    [2, 6, 5, 1, '#ffd54a'],
    [4, 7, 2, 2, '#f0b132'],
    [1, 9, 3, 2, '#a36434'],
    [9, 1, 1, 1, '#ffffff'],
  ],
  map: [
    [1, 2, 3, 8, '#f0d8a8'],
    [4, 3, 4, 8, '#d9bc82'],
    [8, 2, 3, 8, '#f0d8a8'],
    [2, 4, 2, 3, '#5da35a'],
    [5, 5, 2, 2, '#5da35a'],
    [8, 6, 2, 2, '#4ea8b8'],
    [9, 4, 1, 1, '#d9483b'],
  ],
  cat: [
    [2, 2, 2, 2, '#f8a64d'],
    [8, 2, 2, 2, '#f8a64d'],
    [2, 4, 8, 6, '#f8a64d'],
    [3, 4, 6, 1, '#ffd08a'],
    [4, 6, 1, 2, '#1c1420'],
    [7, 6, 1, 2, '#1c1420'],
    [5, 8, 2, 1, '#ff9cb5'],
  ],
  hat: [
    [5, 1, 2, 2, '#ffd54a'],
    [4, 3, 4, 2, '#b284e0'],
    [3, 5, 6, 3, '#8f5ec2'],
    [3, 7, 6, 1, '#ffd54a'],
    [1, 8, 10, 2, '#6f429e'],
  ],
  decor: [
    [4, 1, 4, 2, '#82cc6c'],
    [2, 3, 8, 3, '#5ea84f'],
    [3, 6, 6, 1, '#44823a'],
    [5, 7, 2, 4, '#9c6234'],
    [3, 3, 1, 1, '#ffb8d0'],
    [8, 4, 1, 1, '#ffe266'],
  ],
  menu: [
    [1, 2, 10, 2, '#fff4dc'],
    [1, 5, 10, 2, '#ffd54a'],
    [1, 8, 10, 2, '#fff4dc'],
  ],
  dex: [
    [2, 1, 8, 10, '#2a7d8f'],
    [2, 1, 2, 10, '#1a525e'],
    [4, 2, 5, 1, '#ffd54a'],
    [5, 5, 3, 2, '#9ce8f0'],
    [4, 9, 5, 1, '#ffd54a'],
  ],
  award: [
    [3, 2, 6, 4, '#ffd54a'],
    [1, 2, 2, 3, '#e0a224'],
    [9, 2, 2, 3, '#e0a224'],
    [4, 6, 4, 1, '#e0a224'],
    [5, 7, 2, 2, '#ffd54a'],
    [3, 9, 6, 2, '#c78118'],
    [4, 3, 1, 2, '#fff7c2'],
  ],
  gear: [
    [5, 1, 2, 10, '#e3c088'],
    [1, 5, 10, 2, '#e3c088'],
    [2, 2, 8, 8, '#c79758'],
    [4, 4, 4, 4, '#241722'],
    [5, 5, 2, 2, '#ffd54a'],
  ],
  cam: [
    [4, 2, 4, 2, '#b8d0e0'],
    [1, 4, 10, 6, '#8faec2'],
    [2, 5, 8, 4, '#4c6b82'],
    [4, 5, 4, 4, '#1c1420'],
    [5, 6, 2, 2, '#9ce8f0'],
    [9, 5, 1, 1, '#ffd54a'],
  ],
  zoom: [
    [3, 2, 4, 1, '#d8eefa'],
    [2, 3, 1, 4, '#d8eefa'],
    [7, 3, 1, 4, '#d8eefa'],
    [3, 7, 4, 1, '#d8eefa'],
    [3, 3, 4, 4, '#5d8ca8'],
    [4, 3, 1, 1, '#ffffff'],
    [7, 7, 2, 2, '#e0a853'],
    [9, 9, 2, 2, '#b87630'],
  ],
  hop: [
    [3, 3, 6, 6, '#59b864'],
    [2, 4, 8, 4, '#59b864'],
    [6, 5, 4, 2, '#1d5234'],
    [4, 4, 2, 2, '#ff9ec2'],
    [3, 7, 4, 1, '#84db88'],
  ],
  grill: [
    [5, 1, 2, 2, '#ffe878'],
    [4, 3, 4, 3, '#ffad33'],
    [3, 5, 6, 4, '#eb6328'],
    [5, 6, 2, 3, '#ffe878'],
    [2, 10, 8, 1, '#b8824c'],
  ],
  firefly: [
    [5, 1, 2, 10, '#ffe878'],
    [1, 5, 10, 2, '#ffe878'],
    [3, 3, 6, 6, '#ffd040'],
    [5, 5, 2, 2, '#ffffff'],
  ],
  home: [
    [5, 1, 2, 1, '#e67848'],
    [3, 2, 6, 2, '#d15a38'],
    [1, 4, 10, 2, '#b8462c'],
    [2, 6, 8, 5, '#f0d8a8'],
    [5, 8, 2, 3, '#6e4226'],
    [3, 7, 1, 1, '#9ce8f0'],
    [8, 7, 1, 1, '#9ce8f0'],
  ],
  book: [
    [1, 2, 5, 8, '#f5e1b8'],
    [6, 2, 5, 8, '#e3c894'],
    [5, 2, 2, 8, '#9c6234'],
    [2, 4, 2, 1, '#6e452b'],
    [2, 6, 2, 1, '#6e452b'],
    [8, 4, 2, 1, '#6e452b'],
  ],
  fit: [
    [1, 2, 3, 1, '#ffe48a'],
    [1, 2, 1, 3, '#ffe48a'],
    [8, 2, 3, 1, '#ffe48a'],
    [10, 2, 1, 3, '#ffe48a'],
    [1, 9, 3, 1, '#ffe48a'],
    [1, 7, 1, 3, '#ffe48a'],
    [8, 9, 3, 1, '#ffe48a'],
    [10, 7, 1, 3, '#ffe48a'],
    [3, 4, 6, 4, '#fff4dc'],
  ],
  fill: [
    [1, 2, 10, 8, '#ffe48a'],
    [2, 3, 8, 6, '#5c3b29'],
    [4, 5, 4, 2, '#fff4dc'],
    [5, 4, 2, 4, '#fff4dc'],
  ],
};

function makePixelIcon(id: PixelIconId, size = 14): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('kg-ico');
  const rects = PIXEL_ICONS[id];
  for (let i = 0; i < rects.length; i++) {
    const [x, y, w, h, fill] = rects[i];
    const r = document.createElementNS(SVG_NS, 'rect');
    r.setAttribute('x', String(x));
    r.setAttribute('y', String(y));
    r.setAttribute('width', String(w));
    r.setAttribute('height', String(h));
    r.setAttribute('fill', fill);
    svg.appendChild(r);
  }
  return svg;
}

function setTextIfChanged(el: HTMLElement | null, value: string): void {
  if (el && el.textContent !== value) {
    el.textContent = value;
  }
}

function formatZoom(zoom: number): string {
  const safe = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return Number.isInteger(safe) ? `${safe}×` : `${safe.toFixed(1)}×`;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function trySetPointerCapture(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Ignore synthetic mouse/Playwright events without active capture
  }
}

function tryReleasePointerCapture(el: Element, pointerId: number): void {
  try {
    if (el.hasPointerCapture(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore if already released
  }
}

function getShortSceneBadge(snap: MobileHudSnapshot): string {
  const { scene, lang } = snap;
  switch (scene) {
    case 'GardenScene':
      return (snap.zoneLabel || t(lang, 'zoneMeadow')).toUpperCase();
    case 'FishingScene':
      return t(lang, 'fish');
    case 'BattleScene':
      return t(lang, 'battle');
    case 'LilyHopScene':
      return t(lang, 'lilyHopBtn');
    case 'GrillScene':
      return t(lang, 'grillBtn');
    case 'FireflyScene':
      return lang === 'vi' ? 'ĐOM ĐÓM' : 'DUSK';
    case 'TitleScene':
      return t(lang, 'menuTitleScreen');
    case 'StoryScene':
      return t(lang, 'story');
    case 'CottageScene':
      return t(lang, 'zoneCottage');
    case 'CavernScene':
      return lang === 'vi' ? 'HANG ĐÁ' : 'CAVERN';
    case 'RegattaScene':
      return lang === 'vi' ? 'ĐUA THUYỀN' : 'REGATTA';
    case 'BonsaiScene':
      return 'BONSAI';
    case 'BootScene':
    default:
      return 'KITTY';
  }
}

function getFishingPhaseLabel(
  phase: NonNullable<MobileHudSnapshot['fishing']>['phase'],
  lang: Lang,
): string {
  switch (phase) {
    case 'charging':
      return lang === 'vi' ? 'ĐANG LẤY ĐÀ...' : 'CHARGING...';
    case 'casting':
      return lang === 'vi' ? 'ĐANG QUĂNG CẦN' : 'CASTING...';
    case 'waiting':
      return lang === 'vi' ? 'CHỜ CÁ CẮN CÂU...' : 'WAITING...';
    case 'bite':
      return t(lang, 'biteAlert');
    case 'reeling':
      return lang === 'vi' ? 'GIỮ ĐỂ KÉO CÁ!' : 'REELING!';
    case 'caught':
      return lang === 'vi' ? 'CÂU ĐƯỢC RỒI! ★' : 'CAUGHT! ★';
    case 'idle':
    default:
      return lang === 'vi' ? 'SẴN SÀNG QUĂNG' : 'READY TO CAST';
  }
}

interface OverlayTabRef {
  key: 'map' | 'menu' | ModalKindId;
  btn: HTMLButtonElement;
}

interface BattleCardRef {
  breedId: string;
  btn: HTMLButtonElement;
  cdBar: HTMLDivElement;
  nameEl: HTMLSpanElement;
  costEl: HTMLSpanElement;
  lastCdWidth: string;
}

interface DynamicBodyRefs {
  // Garden / fallback / title
  actionLabelEl?: HTMLElement;
  zoomLabelEl?: HTMLElement;
  // Overlay
  overlayTabs?: OverlayTabRef[];
  // Battle
  energyFill?: HTMLDivElement;
  energyLeft?: HTMLSpanElement;
  energyRight?: HTMLSpanElement;
  workerBtn?: HTMLButtonElement;
  workerLabel?: HTMLSpanElement;
  workerSub?: HTMLSpanElement;
  chapterText?: HTMLDivElement;
  rushBtn?: HTMLButtonElement;
  autoBtn?: HTMLButtonElement;
  cards?: BattleCardRef[];
  dashBtn?: HTMLButtonElement;
  dashSub?: HTMLSpanElement;
  cannonBtn?: HTMLButtonElement;
  cannonSub?: HTMLSpanElement;
  // Fishing
  spotName?: HTMLSpanElement;
  spotPhase?: HTMLSpanElement;
  reelPad?: HTMLButtonElement;
  reelLabel?: HTMLSpanElement;
  reelSub?: HTMLSpanElement;
  // Title
  titlePlayLabel?: HTMLSpanElement;
}

/**
 * True Mobile Portrait Handheld Console wrapper around Phaser's logical `480×270` canvas.
 * Dormant (`display: none`) on desktop & mobile landscape viewports so `Phaser.Scale.FIT`
 * renders identically with zero overhead or regression.
 */
export class PortraitDeck {
  private readonly game: Phaser.Game;
  private readonly probeEl: HTMLElement | null;
  private readonly headerEl: HTMLElement;
  private readonly stageFrameEl: HTMLElement;
  private readonly containerEl: HTMLElement;
  private readonly deckEl: HTMLElement;

  // Persistent header refs (patched in-place, never rebuilt per frame)
  private readonly coinsValEl: HTMLSpanElement;
  private readonly fishValEl: HTMLSpanElement;
  private readonly catsValEl: HTMLSpanElement;
  private readonly zoneBadgeEl: HTMLSpanElement;
  private readonly frameBtnEl: HTMLButtonElement;
  private readonly frameBtnIconSlot: HTMLSpanElement;
  private readonly frameBtnLabelEl: HTMLSpanElement;
  private readonly mapHdrBtnEl: HTMLButtonElement;
  private readonly menuHdrBtnEl: HTMLButtonElement;

  // Persistent deck trim bar + dynamic body container
  private readonly trimTextEl: HTMLSpanElement;
  private readonly langEnEl: HTMLSpanElement;
  private readonly langViEl: HTMLSpanElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly clusterEl: HTMLElement;
  private readonly landActionBtn: HTMLButtonElement;
  private readonly landActionLabel: HTMLSpanElement;

  private preferredFrame: PortraitFrameMode = 'fill';
  private isLandscapePhone = false;
  private clusterShown = false;
  private coarseOverride: boolean | null = null;
  private lastLayout: PortraitStageLayout;
  private isPortrait = false;
  private snap: MobileHudSnapshot = mobileBridge.getSnapshot();
  private lastScene: ActiveSceneKey = this.snap.scene;
  private lastModeKey = '';
  private lastFrameIcon: 'fit' | 'fill' | '' = '';
  private lastHeaderLang: Lang | '' = '';

  // Cached canvas rect so style writes & updateBounds() fire only on real changes
  private lastAppliedKey = '';
  private smoothFocusX = 0.5;
  private targetFocusX = 0.5;
  private rafId: number | null = null;
  private lastRafMs = 0;
  private landscapeSettleRaf: number | null = null;

  private bodyRefs: DynamicBodyRefs = {};
  private activeReleases: Array<() => void> = [];
  private unsubBridge: (() => void) | null = null;
  private destroyed = false;

  private readonly onResizeBound = (): void => {
    this.updateLayout(true);
  };

  private readonly onBlurOrHide = (): void => {
    this.releaseAllHolds();
  };

  constructor(game: Phaser.Game) {
    this.game = game;
    this.probeEl = document.getElementById('safe-area-probe');
    this.headerEl = this.requireElement('portrait-header');
    this.stageFrameEl = this.requireElement('stage-frame');
    this.containerEl = this.requireElement('game-container');
    this.deckEl = this.requireElement('portrait-deck');
    this.clusterEl = this.requireElement('landscape-cluster');

    // --- Build persistent #portrait-header DOM once ---
    this.headerEl.textContent = '';

    const hudPill = document.createElement('div');
    hudPill.className = 'kg-hud-pill';

    const coinStat = document.createElement('span');
    coinStat.className = 'kg-stat kg-stat--coins';
    const coinDot = document.createElement('span');
    coinDot.className = 'kg-stat-dot';
    coinDot.setAttribute('aria-hidden', 'true');
    this.coinsValEl = document.createElement('span');
    this.coinsValEl.textContent = '0g';
    coinStat.append(coinDot, this.coinsValEl);

    const fishStat = document.createElement('span');
    fishStat.className = 'kg-stat kg-stat--fish';
    this.fishValEl = document.createElement('span');
    this.fishValEl.textContent = '0';
    fishStat.append(makePixelIcon('fish', 12), this.fishValEl);

    const catStat = document.createElement('span');
    catStat.className = 'kg-stat kg-stat--cats';
    this.catsValEl = document.createElement('span');
    this.catsValEl.textContent = '1/10';
    catStat.append(makePixelIcon('heart', 11), this.catsValEl);

    this.zoneBadgeEl = document.createElement('span');
    this.zoneBadgeEl.className = 'kg-zone-badge';
    this.zoneBadgeEl.textContent = 'MEADOW';

    hudPill.append(coinStat, fishStat, catStat, this.zoneBadgeEl);

    const hdrActions = document.createElement('div');
    hdrActions.className = 'kg-hdr-actions';

    this.frameBtnEl = document.createElement('button');
    this.frameBtnEl.type = 'button';
    this.frameBtnEl.className = 'kg-hdr-btn kg-tone-slate';
    this.frameBtnEl.dataset.action = 'toggle-frame';
    this.frameBtnIconSlot = document.createElement('span');
    this.frameBtnIconSlot.style.display = 'inline-flex';
    this.frameBtnLabelEl = document.createElement('span');
    this.frameBtnLabelEl.textContent = 'FIT';
    this.frameBtnEl.append(this.frameBtnIconSlot, this.frameBtnLabelEl);
    this.bindUiClick(this.frameBtnEl, () => {
      sound.uiClick();
      this.toggleFrameMode();
    });

    this.mapHdrBtnEl = document.createElement('button');
    this.mapHdrBtnEl.type = 'button';
    this.mapHdrBtnEl.className = 'kg-hdr-btn kg-tone-emerald';
    this.mapHdrBtnEl.dataset.action = 'map';
    this.mapHdrBtnEl.textContent = 'MAP';
    this.bindUiClick(this.mapHdrBtnEl, () => {
      mobileBridge.getActions().onOpenMap?.();
    });

    this.menuHdrBtnEl = document.createElement('button');
    this.menuHdrBtnEl.type = 'button';
    this.menuHdrBtnEl.className = 'kg-hdr-btn kg-tone-walnut';
    this.menuHdrBtnEl.dataset.action = 'menu';
    this.menuHdrBtnEl.textContent = 'MENU ☰';
    this.bindUiClick(this.menuHdrBtnEl, () => {
      mobileBridge.getActions().onOpenMenu?.();
    });

    hdrActions.append(this.frameBtnEl, this.mapHdrBtnEl, this.menuHdrBtnEl);
    const headerColumn = document.createElement('div');
    headerColumn.className = 'kg-handheld-column';
    headerColumn.append(hudPill, hdrActions);
    this.headerEl.append(headerColumn);

    // --- Build persistent #portrait-deck shell (trim bar + body slot) once ---
    this.deckEl.textContent = '';

    const trimBar = document.createElement('div');
    trimBar.className = 'kg-trim-bar';

    const dots = document.createElement('span');
    dots.className = 'kg-trim-dots';
    dots.setAttribute('aria-hidden', 'true');
    dots.append(document.createElement('i'), document.createElement('i'));

    this.trimTextEl = document.createElement('span');
    this.trimTextEl.className = 'kg-trim-pill';
    this.trimTextEl.textContent = 'MEADOW • SUNSET • BREEZE';

    const langBtn = document.createElement('button');
    langBtn.type = 'button';
    langBtn.className = 'kg-lang-btn';
    langBtn.dataset.action = 'toggle-lang';
    langBtn.setAttribute('aria-label', 'Switch language EN / VI');
    this.langEnEl = document.createElement('span');
    this.langEnEl.textContent = 'EN';
    const slashEl = document.createElement('span');
    slashEl.textContent = '/';
    this.langViEl = document.createElement('span');
    this.langViEl.textContent = 'VI';
    langBtn.append(this.langEnEl, slashEl, this.langViEl);
    this.bindUiClick(langBtn, () => {
      mobileBridge.getActions().onToggleLang?.();
    });

    trimBar.append(dots, this.trimTextEl, langBtn);

    this.bodyEl = document.createElement('div');
    this.bodyEl.className = 'kg-deck-body';
    const deckColumn = document.createElement('div');
    deckColumn.className = 'kg-deck-column';
    deckColumn.append(trimBar, this.bodyEl);
    this.deckEl.append(deckColumn);

    const landStick = this.createThumbstick();
    const landAction = this.createButton({
      label: 'PET ♥',
      tone: 'rose',
      icon: 'heart',
      className: 'kg-land-action',
      actionAttr: 'land-action',
    });
    this.landActionBtn = landAction.btn;
    this.landActionLabel = landAction.labelEl;
    this.bindLandscapeAction(this.landActionBtn);
    this.clusterEl.append(landStick, this.landActionBtn);

    // Compute initial layout snapshot
    this.lastLayout = computePortraitStageLayout(window.innerWidth, window.innerHeight, this.preferredFrame, true, 0.5);

    // Subscribe to bridge updates
    this.unsubBridge = mobileBridge.subscribe((nextSnap) => {
      this.handleSnapshot(nextSnap);
    });

    // Global resize & lifecycle listeners
    window.addEventListener('resize', this.onResizeBound, { passive: true });
    window.addEventListener('orientationchange', this.onResizeBound, { passive: true });
    window.visualViewport?.addEventListener('resize', this.onResizeBound, { passive: true });
    window.addEventListener('blur', this.onBlurOrHide);
    document.addEventListener('visibilitychange', this.onBlurOrHide);

    game.events.once(Phaser.Core.Events.READY, () => {
      if (!this.destroyed) {
        this.lastAppliedKey = '';
        this.updateLayout(true);
      }
    });

    // Attach Playwright / QA debug helper
    window.__kittyPortrait = {
      setFrameMode: (mode: PortraitFrameMode) => this.setFrameMode(mode),
      toggleFrameMode: () => this.toggleFrameMode(),
      getFrameMode: () => this.preferredFrame,
      getLayout: () => ({ ...this.lastLayout }),
      isPortrait: () => this.isPortrait,
      refresh: () => this.refresh(),
      setCoarse: (coarse: boolean | null) => {
        this.coarseOverride = coarse;
        this.lastAppliedKey = '';
        this.updateLayout(true);
      },
    };

    // Perform initial synchronous layout check
    this.updateLayout(true);
  }

  setFrameMode(mode: PortraitFrameMode): PortraitStageLayout {
    this.preferredFrame = mode === 'fit' ? 'fit' : 'fill';
    this.lastAppliedKey = '';
    this.patchHeader();
    return this.updateLayout(true);
  }

  toggleFrameMode(): PortraitStageLayout {
    return this.setFrameMode(togglePortraitFrameMode(this.preferredFrame));
  }

  refresh(): PortraitStageLayout {
    this.lastAppliedKey = '';
    this.patchHeader();
    if (this.isPortrait) {
      this.ensureBodyMode();
      this.patchBody();
    }
    return this.updateLayout(true);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.releaseAllHolds();
    this.stopFocusLoop();
    if (this.landscapeSettleRaf !== null) {
      cancelAnimationFrame(this.landscapeSettleRaf);
      this.landscapeSettleRaf = null;
    }
    this.unsubBridge?.();
    this.unsubBridge = null;
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('orientationchange', this.onResizeBound);
    window.visualViewport?.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('blur', this.onBlurOrHide);
    document.removeEventListener('visibilitychange', this.onBlurOrHide);
    if (window.__kittyPortrait) {
      delete window.__kittyPortrait;
    }
    document.body.classList.remove('landscape-phone', 'tablet-handheld');
    mobileBridge.setLandscapeClusterActive(false);
  }

  private requireElement(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) {
      throw new Error(`PortraitDeck: missing required #${id} element in index.html`);
    }
    return el;
  }

  private readSafeInsets(): { top: number; bottom: number } {
    if (!this.probeEl) return { top: 0, bottom: 0 };
    const cs = window.getComputedStyle(this.probeEl);
    const top = Number.parseFloat(cs.paddingTop) || 0;
    const bottom = Number.parseFloat(cs.paddingBottom) || 0;
    return {
      top: Math.max(0, Math.round(top)),
      bottom: Math.max(0, Math.round(bottom)),
    };
  }

  private isForceFit(): boolean {
    const s = this.snap;
    return Boolean(
      s.forceFit ||
        s.modalOpen ||
        s.mapOpen ||
        s.photoMode ||
        s.scene === 'BootScene' ||
        s.scene === 'TitleScene' ||
        s.scene === 'StoryScene',
    );
  }

  private handleSnapshot(nextSnap: MobileHudSnapshot): void {
    if (this.destroyed) return;
    const sceneChanged = nextSnap.scene !== this.lastScene;
    const prevForceFit = this.isForceFit();
    this.snap = nextSnap;
    this.lastScene = nextSnap.scene;
    this.targetFocusX = clamp01(nextSnap.focusNormX);
    const nextForceFit = this.isForceFit();

    if (sceneChanged) {
      this.smoothFocusX = this.targetFocusX;
    }

    this.syncLandscapeCluster();

    if (!this.isPortrait) {
      return;
    }

    this.patchHeader();
    this.ensureBodyMode();
    this.patchBody();

    if (sceneChanged || prevForceFit !== nextForceFit) {
      this.updateLayout(true);
    } else if (this.lastLayout.effectiveFrame === 'fill') {
      if (Math.abs(this.targetFocusX - this.smoothFocusX) > 0.0008) {
        this.startFocusLoop();
      }
    }
  }

  private startFocusLoop(): void {
    if (this.rafId !== null || !this.isPortrait || this.destroyed) return;
    this.lastRafMs = performance.now();
    const step = (now: number) => {
      this.rafId = null;
      if (this.destroyed || !this.isPortrait || this.lastLayout.effectiveFrame !== 'fill') {
        return;
      }
      const dt = Math.min(0.08, Math.max(0.001, (now - this.lastRafMs) * 0.001));
      this.lastRafMs = now;
      const diff = this.targetFocusX - this.smoothFocusX;
      if (Math.abs(diff) <= 0.0008) {
        this.smoothFocusX = this.targetFocusX;
        this.updateLayout(false);
        return;
      }
      // Smooth exponential follow for cozy horizontal tracking in 'fill' mode
      const alpha = 1 - Math.exp(-dt * 9.5);
      this.smoothFocusX += diff * alpha;
      this.updateLayout(false);
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  private stopFocusLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private updateLayout(snapFocusIfEntering: boolean): PortraitStageLayout {
    const winW = Math.max(1, Math.round(window.innerWidth));
    const winH = Math.max(1, Math.round(window.innerHeight));
    const nextPortrait = isPortraitViewport(winW, winH);
    const modeChanged = nextPortrait !== this.isPortrait;

    if (!nextPortrait) {
      this.stopFocusLoop();
      if (modeChanged) {
        this.releaseAllHolds();
      }
      this.isPortrait = false;
      mobileBridge.setPortraitActive(false);
      document.body.classList.remove('tablet-handheld');
      this.frameBtnEl.hidden = false;

      const layout = computePortraitStageLayout(winW, winH, this.preferredFrame, true, 0.5);
      this.lastLayout = layout;
      this.isLandscapePhone = isLandscapePhoneViewport(winW, winH, this.readCoarse());

      if (modeChanged || document.body.classList.contains('portrait-mode')) {
        document.body.classList.remove('portrait-mode');
        this.headerEl.style.height = '';
        this.stageFrameEl.style.height = '';
        this.stageFrameEl.removeAttribute('data-frame');
        this.deckEl.style.height = '';
        this.deckEl.removeAttribute('data-compact');
        this.restoreLandscapeCanvas();
      }
      this.syncLandscapeCluster();
      this.lastAppliedKey = `L:${winW}x${winH}:${this.isLandscapePhone ? 1 : 0}`;
      return layout;
    }

    // Portrait Handheld Mode active!
    if (this.landscapeSettleRaf !== null) {
      cancelAnimationFrame(this.landscapeSettleRaf);
      this.landscapeSettleRaf = null;
    }

    const wasPortrait = this.isPortrait;
    this.isPortrait = true;
    this.isLandscapePhone = false;
    document.body.classList.remove('landscape-phone');
    if (!wasPortrait) {
      document.body.classList.add('portrait-mode');
      mobileBridge.setPortraitActive(true);
      if (snapFocusIfEntering) {
        this.smoothFocusX = this.targetFocusX;
      }
    } else if (!mobileBridge.isPortraitActive()) {
      mobileBridge.setPortraitActive(true);
    }

    const safe = this.readSafeInsets();
    const usableWinH = Math.max(320, winH - safe.top - safe.bottom);
    const forceFit = this.isForceFit();
    const focus = forceFit ? 0.5 : this.smoothFocusX;
    const layout = computePortraitStageLayout(winW, usableWinH, this.preferredFrame, forceFit, focus);
    this.lastLayout = layout;

    const canvas = this.game.canvas;
    const appliedKey = `P:${winW}x${winH}:${safe.top}:${safe.bottom}:${layout.effectiveFrame}:${layout.headerH}:${layout.stageH}:${layout.deckH}:${layout.canvasW}x${layout.canvasH}@${layout.offsetX},${layout.offsetY}:${canvas ? 1 : 0}`;

    if (appliedKey !== this.lastAppliedKey) {
      this.lastAppliedKey = appliedKey;
      this.headerEl.style.height = `${layout.headerH + safe.top}px`;
      this.stageFrameEl.style.height = `${layout.stageH}px`;
      this.stageFrameEl.dataset.frame = layout.effectiveFrame;
      this.deckEl.style.height = `${layout.deckH + safe.bottom}px`;
      this.deckEl.dataset.compact = layout.deckH < 340 ? 'true' : 'false';
    document.body.classList.toggle('tablet-handheld', layout.profile === 'tablet');
    this.frameBtnEl.hidden = layout.profile === 'tablet';

      // Prevent Phaser's FIT scale listener from fighting PortraitDeck sizing
      if (this.game.scale && this.game.scale.scaleMode !== Phaser.Scale.NONE) {
        this.game.scale.scaleMode = Phaser.Scale.NONE;
      }

      if (canvas) {
        const innerOffsetY =
          layout.effectiveFrame === 'fit' ? Math.max(0, layout.offsetY - 2) : layout.offsetY;
        canvas.style.position = 'absolute';
        canvas.style.width = `${layout.canvasW}px`;
        canvas.style.height = `${layout.canvasH}px`;
        canvas.style.left = `${layout.offsetX}px`;
        canvas.style.top = `${innerOffsetY}px`;
        canvas.style.marginLeft = '0px';
        canvas.style.marginTop = '0px';
        canvas.style.imageRendering = 'pixelated';
        this.syncPhaserBounds();
      }
    }

    if (!wasPortrait) {
      this.patchHeader();
      this.ensureBodyMode();
      this.patchBody();
    } else {
      this.patchFrameToggleButton();
    }

    if (layout.effectiveFrame === 'fill' && Math.abs(this.targetFocusX - this.smoothFocusX) > 0.0008) {
      this.startFocusLoop();
    }

    this.syncLandscapeCluster();
    return layout;
  }

  private readCoarse(): boolean {
    return this.coarseOverride ?? detectCoarsePointer();
  }

  private clusterAllowed(): boolean {
    const s = this.snap;
    if (s.modalOpen || s.mapOpen || s.menuOpen || s.photoMode) return false;
    return s.scene !== 'BootScene' && s.scene !== 'TitleScene' && s.scene !== 'StoryScene';
  }

  private syncLandscapeCluster(): void {
    const show = this.isLandscapePhone && this.clusterAllowed();
    document.body.classList.toggle('landscape-phone', this.isLandscapePhone);
    this.clusterEl.hidden = !show;
    this.clusterEl.setAttribute('aria-hidden', show ? 'false' : 'true');
    if (this.clusterShown && !show) {
      mobileBridge.setStick(0, 0, false);
    }
    this.clusterShown = show;
    mobileBridge.setLandscapeClusterActive(show);
    if (show) {
      const label = this.snap.actionLabel?.trim() || 'PET ♥';
      setTextIfChanged(this.landActionLabel, label);
    }
  }

  private bindLandscapeAction(btn: HTMLButtonElement): void {
    let activePtr: number | null = null;
    const press = (held: boolean) => {
      const actions = mobileBridge.getActions();
      if (actions.onReelHold) {
        actions.onReelHold(held);
        return;
      }
      if (held) actions.onAction?.();
    };
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      sound.unlock();
      if (activePtr !== null) return;
      activePtr = e.pointerId;
      btn.classList.add('is-pressed');
      trySetPointerCapture(btn, e.pointerId);
      press(true);
    });
    const release = (e?: PointerEvent) => {
      if (e && activePtr !== null && e.pointerId !== activePtr) return;
      if (activePtr !== null) {
        tryReleasePointerCapture(btn, activePtr);
        activePtr = null;
      }
      btn.classList.remove('is-pressed');
      press(false);
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  }

  private syncPhaserBounds(): void {
    const scale = this.game.scale;
    if (!scale || !this.game.canvas) return;
    scale.updateBounds();
    const bw = scale.canvasBounds.width;
    const bh = scale.canvasBounds.height;
    if (bw > 0 && bh > 0) {
      scale.displayScale.set(scale.baseSize.width / bw, scale.baseSize.height / bh);
    }
  }

  private restoreLandscapeCanvas(): void {
    const canvas = this.game.canvas;
    if (canvas) {
      canvas.style.removeProperty('position');
      canvas.style.removeProperty('left');
      canvas.style.removeProperty('top');
      canvas.style.removeProperty('width');
      canvas.style.removeProperty('height');
      canvas.style.removeProperty('margin-left');
      canvas.style.removeProperty('margin-top');
    }
    const scale = this.game.scale;
    if (scale) {
      scale.scaleMode = Phaser.Scale.FIT;
      scale.displaySize.setAspectMode(Phaser.Structs.Size.FIT);
      scale.displaySize.setAspectRatio(scale.baseSize.width / Math.max(1, scale.baseSize.height));
      // Ensure container flex sizing is flushed before reading parent bounds
      void this.containerEl.offsetWidth;
      scale.getParentBounds();
      scale.refresh();
      if (this.landscapeSettleRaf !== null) {
        cancelAnimationFrame(this.landscapeSettleRaf);
      }
      this.landscapeSettleRaf = requestAnimationFrame(() => {
        this.landscapeSettleRaf = null;
        if (!this.destroyed && !this.isPortrait && this.game.scale) {
          this.game.scale.getParentBounds();
          this.game.scale.refresh();
        }
      });
    }
  }

  private patchHeader(): void {
    const s = this.snap;
    const lang = s.lang;
    if (document.body.dataset.lang !== lang) {
      document.body.dataset.lang = lang;
    }

    setTextIfChanged(this.coinsValEl, `${Math.max(0, Math.floor(s.coins))}g`);
    setTextIfChanged(this.fishValEl, String(Math.max(0, Math.floor(s.fishCount))));
    setTextIfChanged(this.catsValEl, `${Math.max(0, Math.floor(s.ownedCats))}/${Math.max(1, Math.floor(s.totalCats))}`);
    setTextIfChanged(this.zoneBadgeEl, getShortSceneBadge(s));

    if (this.lastHeaderLang !== lang) {
      this.lastHeaderLang = lang;
      setTextIfChanged(this.mapHdrBtnEl, t(lang, 'mapBtn'));
      setTextIfChanged(this.menuHdrBtnEl, `${t(lang, 'menuBtn')} ☰`);
    }

    this.mapHdrBtnEl.classList.toggle('is-active', s.mapOpen);
    this.menuHdrBtnEl.classList.toggle('is-active', s.menuOpen);
    this.patchFrameToggleButton();

    // Trim bar context text & EN/VI highlight
    this.langEnEl.classList.toggle('kg-lang-hi', lang === 'en');
    this.langViEl.classList.toggle('kg-lang-hi', lang === 'vi');
    const trim = this.computeTrimLabel();
    setTextIfChanged(this.trimTextEl, trim.text);
    this.trimTextEl.classList.toggle('is-alert', trim.alert);
  }

  private patchFrameToggleButton(): void {
    const lang = this.snap.lang;
    const forced = this.isForceFit();
    const effective: PortraitFrameMode = forced ? 'fit' : this.preferredFrame;
    // Show opposite action label so player always knows what tapping switches to
    const showFitAction = effective === 'fill';
    const nextIcon: 'fit' | 'fill' = forced || showFitAction ? 'fit' : 'fill';
    const label = forced
      ? t(lang, 'portraitFit')
      : showFitAction
        ? t(lang, 'portraitFit')
        : t(lang, 'portraitFill');

    if (this.lastFrameIcon !== nextIcon) {
      this.lastFrameIcon = nextIcon;
      this.frameBtnIconSlot.textContent = '';
      this.frameBtnIconSlot.appendChild(makePixelIcon(nextIcon, 11));
    }
    setTextIfChanged(this.frameBtnLabelEl, label);
    this.frameBtnEl.dataset.frameMode = this.preferredFrame;
    this.frameBtnEl.setAttribute('aria-pressed', String(this.preferredFrame === 'fill'));
    this.frameBtnEl.setAttribute(
      'aria-label',
      showFitAction ? 'Switch to full 16:9 fit view' : 'Switch to zoomed fill view',
    );
    this.frameBtnEl.classList.toggle('is-active', !forced && this.preferredFrame === 'fit');
    this.frameBtnEl.classList.toggle('is-locked', forced);
  }

  private computeTrimLabel(): { text: string; alert: boolean } {
    const s = this.snap;
    const lang = s.lang;

    if (s.photoMode) {
      return { text: `◎ ${t(lang, 'menuPhoto')}`, alert: true };
    }
    if (s.mapOpen) {
      return { text: `◈ ${t(lang, 'mapTitle')}`, alert: false };
    }
    if (s.menuOpen) {
      return { text: `☰ ${t(lang, 'menuTitle')}`, alert: false };
    }
    if (s.modalOpen && s.modalKind) {
      const kindMap: Record<ModalKindId, string> = {
        wardrobe: t(lang, 'wardrobe'),
        cats: t(lang, 'cats'),
        decor: t(lang, 'decor'),
        fishdex: t(lang, 'dex'),
        achievements: t(lang, 'trophies'),
        settings: t(lang, 'settings'),
        nursery: t(lang, 'nurseryBtn'),
        festivals: t(lang, 'festivalBtn'),
        arena: t(lang, 'arenaBtn'),
        prestige: t(lang, 'prestigeBtn'),
      };
      return { text: `★ ${kindMap[s.modalKind]}`, alert: false };
    }

    switch (s.scene) {
      case 'GardenScene': {
        const parts = [s.zoneLabel, s.moodLabel, s.weatherLabel].filter(Boolean);
        return { text: parts.join(' • ') || 'MEADOW • SUNSET • BREEZE', alert: false };
      }
      case 'BattleScene': {
        const b = s.battle;
        if (b) {
          const e = Math.floor(b.energy);
          const m = Math.max(1, Math.floor(b.maxEnergy));
          const tag = b.bossRush ? ` • ${t(lang, 'bossRushBtn')}` : b.endless ? ` • ${t(lang, 'endlessMode')}` : '';
          return { text: `${b.stageLabel}${tag} • ⚡${e}/${m}`, alert: b.cannonCd <= 0 };
        }
        return { text: t(lang, 'battle'), alert: false };
      }
      case 'FishingScene': {
        const f = s.fishing;
        if (f) {
          const bite = f.phase === 'bite';
          return { text: bite ? `${f.spotName} • ${t(lang, 'biteAlert')}` : f.spotName, alert: bite };
        }
        return { text: t(lang, 'fish'), alert: false };
      }
      case 'TitleScene':
        return { text: `★ ${t(lang, 'titleSub')}`, alert: false };
      case 'StoryScene':
        return { text: `★ ${t(lang, 'storyTitle')}`, alert: false };
      case 'LilyHopScene':
        return { text: t(lang, 'lilyTitle'), alert: false };
      case 'GrillScene':
        return { text: t(lang, 'grillTitle'), alert: false };
      case 'FireflyScene':
        return { text: t(lang, 'fireflyTitle'), alert: false };
      case 'CottageScene': {
        const sub = s.seasonLabel ? ` • ${s.seasonLabel}` : '';
        return { text: `★ ${t(lang, 'cottageTitle')}${sub}`, alert: false };
      }
      case 'CavernScene': {
        const parts = [s.zoneLabel || `${t(lang, 'cavernFloor')} 1`, s.seasonLabel].filter(Boolean);
        return { text: `◈ ${t(lang, 'cavernTitle')} • ${parts.join(' • ')}`, alert: false };
      }
      case 'RegattaScene': {
        const sub = s.seasonLabel ? ` • ${s.seasonLabel}` : '';
        return { text: `★ ${t(lang, 'regattaTitle')}${sub}`, alert: false };
      }
      case 'BonsaiScene': {
        const sub = s.seasonLabel ? ` • ${s.seasonLabel}` : '';
        return { text: `★ ${t(lang, 'bonsaiTitle')}${sub}`, alert: false };
      }
      case 'BootScene':
        return { text: `KITTY GARDEN • ${t(lang, 'titleSub')}`, alert: false };
      default:
        return { text: getShortSceneBadge(s), alert: false };
    }
  }

  private computeModeKey(): string {
    const s = this.snap;
    const overlayState = s.photoMode
      ? 'photo'
      : s.modalOpen || s.mapOpen
        ? 'overlay'
        : s.menuOpen
          ? 'menu'
          : 'play';
    return `${s.scene}:${overlayState}:${s.lang}`;
  }

  private ensureBodyMode(): void {
    const modeKey = this.computeModeKey();
    if (modeKey === this.lastModeKey) return;
    this.lastModeKey = modeKey;

    // Safely release any active pointer hold before replacing scene controls
    this.releaseAllHolds();
    this.activeReleases = [];
    this.bodyRefs = {};
    this.bodyEl.textContent = '';
    this.bodyEl.className = 'kg-deck-body';

    const s = this.snap;
    const lang = s.lang;

    if (s.photoMode) {
      this.buildPhotoDeck(lang);
      return;
    }
    if (s.modalOpen || s.mapOpen) {
      this.buildOverlayDeck(lang);
      return;
    }
    if (s.menuOpen) {
      this.buildMenuDeck(lang);
      return;
    }

    switch (s.scene) {
      case 'BootScene':
        this.buildBootDeck(lang);
        break;
      case 'TitleScene':
        this.buildTitleDeck(lang);
        break;
      case 'StoryScene':
        this.buildStoryDeck(lang);
        break;
      case 'GardenScene':
        this.buildGardenDeck(lang);
        break;
      case 'BattleScene':
        this.buildBattleDeck(lang);
        break;
      case 'FishingScene':
        this.buildFishingDeck(lang);
        break;
      case 'LilyHopScene':
        this.buildLilyHopDeck(lang);
        break;
      case 'GrillScene':
        this.buildGrillDeck(lang);
        break;
      case 'FireflyScene':
        this.buildFireflyDeck(lang);
        break;
      case 'CottageScene':
        this.buildCottageDeck(lang);
        break;
      case 'CavernScene':
        this.buildCavernDeck(lang);
        break;
      case 'RegattaScene':
        this.buildRegattaDeck(lang);
        break;
      case 'BonsaiScene':
        this.buildBonsaiDeck(lang);
        break;
      default:
        this.buildFallbackDeck(lang);
        break;
    }
  }

  private releaseAllHolds(): void {
    for (let i = 0; i < this.activeReleases.length; i++) {
      try {
        this.activeReleases[i]();
      } catch {
        // Ignore errors during scene shutdown
      }
    }
    mobileBridge.setStick(0, 0, false);
  }

  // =========================================================================
  // Pointer Binding Helpers
  // =========================================================================

  private bindUiClick(btn: HTMLButtonElement, fn: () => void): void {
    btn.addEventListener('pointerdown', () => {
      sound.unlock();
      btn.classList.add('is-pressed');
    });
    const clear = () => btn.classList.remove('is-pressed');
    btn.addEventListener('pointerup', clear);
    btn.addEventListener('pointercancel', clear);
    btn.addEventListener('pointerleave', clear);
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      sound.unlock();
      fn();
    });
  }

  private bindInstant(btn: HTMLButtonElement, fn: () => void): void {
    let activePtr: number | null = null;
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      sound.unlock();
      activePtr = e.pointerId;
      btn.classList.add('is-pressed');
      trySetPointerCapture(btn, e.pointerId);
      fn();
    });
    const release = (e?: PointerEvent) => {
      if (e && activePtr !== null && e.pointerId !== activePtr) return;
      if (activePtr !== null) {
        tryReleasePointerCapture(btn, activePtr);
        activePtr = null;
      }
      btn.classList.remove('is-pressed');
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', () => release());
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        sound.unlock();
        fn();
      }
    });
    this.activeReleases.push(() => release());
  }

  private bindHold(btn: HTMLButtonElement, onHold: (held: boolean) => void): void {
    let activePtr: number | null = null;
    let isHeld = false;
    const setHeld = (next: boolean) => {
      if (isHeld === next) return;
      isHeld = next;
      btn.classList.toggle('is-pressed', next);
      onHold(next);
    };
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      sound.unlock();
      if (activePtr !== null) return;
      activePtr = e.pointerId;
      trySetPointerCapture(btn, e.pointerId);
      setHeld(true);
    });
    const release = (e?: PointerEvent) => {
      if (e && activePtr !== null && e.pointerId !== activePtr) return;
      if (activePtr !== null) {
        tryReleasePointerCapture(btn, activePtr);
        activePtr = null;
      }
      setHeld(false);
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', () => release());
    this.activeReleases.push(() => release());
  }

  private createButton(opts: {
    label: string;
    tone: string;
    icon?: PixelIconId;
    iconSize?: number;
    column?: boolean;
    subLabel?: string;
    className?: string;
    actionAttr?: string;
  }): { btn: HTMLButtonElement; labelEl: HTMLSpanElement; subEl?: HTMLSpanElement } {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `kg-btn kg-tone-${opts.tone}${opts.column ? ' kg-btn--col' : ''}${opts.className ? ` ${opts.className}` : ''}`;
    if (opts.actionAttr) {
      btn.dataset.action = opts.actionAttr;
    }
    if (opts.icon) {
      btn.appendChild(makePixelIcon(opts.icon, opts.iconSize ?? (opts.column ? 14 : 15)));
    }
    const labelEl = document.createElement('span');
    labelEl.textContent = opts.label;
    btn.appendChild(labelEl);
    let subEl: HTMLSpanElement | undefined;
    if (opts.subLabel !== undefined) {
      subEl = document.createElement('span');
      subEl.className = 'kg-btn-sub';
      subEl.textContent = opts.subLabel;
      btn.appendChild(subEl);
    }
    return { btn, labelEl, subEl };
  }

  // =========================================================================
  // Analog Virtual Thumbstick (Pointer Events + computeJoystickVector)
  // =========================================================================

  private createThumbstick(): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'kg-stick-wrap';

    const stick = document.createElement('div');
    stick.className = 'kg-stick';
    stick.setAttribute('role', 'slider');
    stick.setAttribute('aria-label', 'Movement thumbstick');
    stick.dataset.control = 'thumbstick';

    const ring = document.createElement('div');
    ring.className = 'kg-stick-ring';

    const pipN = document.createElement('div');
    pipN.className = 'kg-stick-pip kg-stick-pip--n';
    const pipS = document.createElement('div');
    pipS.className = 'kg-stick-pip kg-stick-pip--s';
    const pipW = document.createElement('div');
    pipW.className = 'kg-stick-pip kg-stick-pip--w';
    const pipE = document.createElement('div');
    pipE.className = 'kg-stick-pip kg-stick-pip--e';

    const tether = document.createElement('div');
    tether.className = 'kg-stick-tether';

    const knob = document.createElement('div');
    knob.className = 'kg-stick-knob';

    stick.append(ring, pipN, pipS, pipW, pipE, tether, knob);
    wrap.appendChild(stick);

    let activePtr: number | null = null;
    let originX = 0;
    let originY = 0;
    let maxRadius = 38;
    let deadzone = 7;

    const updateFromClient = (clientX: number, clientY: number) => {
      const vec = computeJoystickVector(originX, originY, clientX, clientY, maxRadius, deadzone);
      knob.style.transform = `translate3d(${vec.knobX.toFixed(1)}px, ${vec.knobY.toFixed(1)}px, 0)`;
      if (vec.active && vec.magnitude > 0.18) {
        tether.style.opacity = '1';
        tether.style.transform = `translate3d(${(vec.knobX * 0.45).toFixed(1)}px, ${(vec.knobY * 0.45).toFixed(1)}px, 0)`;
      } else {
        tether.style.opacity = '0';
      }
      pipN.classList.toggle('is-lit', vec.active && vec.dy < -0.35);
      pipS.classList.toggle('is-lit', vec.active && vec.dy > 0.35);
      pipW.classList.toggle('is-lit', vec.active && vec.dx < -0.35);
      pipE.classList.toggle('is-lit', vec.active && vec.dx > 0.35);
      mobileBridge.setStick(vec.dx, vec.dy, vec.active);
    };

    const reset = (e?: PointerEvent) => {
      if (e && activePtr !== null && e.pointerId !== activePtr) return;
      if (activePtr !== null) {
        tryReleasePointerCapture(stick, activePtr);
        activePtr = null;
      }
      stick.classList.remove('is-active');
      knob.style.transform = 'translate3d(0px, 0px, 0px)';
      tether.style.opacity = '0';
      pipN.classList.remove('is-lit');
      pipS.classList.remove('is-lit');
      pipW.classList.remove('is-lit');
      pipE.classList.remove('is-lit');
      mobileBridge.setStick(0, 0, false);
    };

    stick.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      sound.unlock();
      if (activePtr !== null) return;
      const rect = stick.getBoundingClientRect();
      const knobRect = knob.getBoundingClientRect();
      originX = rect.left + rect.width * 0.5;
      originY = rect.top + rect.height * 0.5;
      const knobHalf = knobRect.width > 0 ? knobRect.width * 0.5 : 23;
      maxRadius = Math.max(20, rect.width * 0.5 - knobHalf + 4);
      deadzone = Math.max(4, maxRadius * 0.19);

      activePtr = e.pointerId;
      stick.classList.add('is-active');
      trySetPointerCapture(stick, e.pointerId);
      updateFromClient(e.clientX, e.clientY);
    });

    stick.addEventListener('pointermove', (e) => {
      if (activePtr !== e.pointerId) return;
      e.preventDefault();
      updateFromClient(e.clientX, e.clientY);
    });

    stick.addEventListener('pointerup', reset);
    stick.addEventListener('pointercancel', reset);
    stick.addEventListener('lostpointercapture', () => reset());

    this.activeReleases.push(() => reset());
    return wrap;
  }

  // =========================================================================
  // Scene-Adaptive Deck Builders (rebuilt ONLY on scene/overlay/lang change)
  // =========================================================================

  private buildBootDeck(lang: Lang): void {
    this.bodyEl.classList.add('kg-deck-body--centered');
    const crest = document.createElement('div');
    crest.className = 'kg-tray kg-crest';
    const title = document.createElement('div');
    title.className = 'kg-crest-title';
    title.textContent = '★ KITTY GARDEN ★';
    const sub = document.createElement('div');
    sub.className = 'kg-crest-sub';
    sub.textContent = lang === 'vi' ? `${t(lang, 'titleSub')} • ĐANG TẢI...` : `${t(lang, 'titleSub')} • LOADING...`;
    const bar = document.createElement('div');
    bar.className = 'kg-loading-bar';
    const fill = document.createElement('div');
    fill.className = 'kg-loading-fill';
    bar.appendChild(fill);
    crest.append(title, sub, bar);
    this.bodyEl.appendChild(crest);
  }

  private buildTitleDeck(lang: Lang): void {
    this.bodyEl.classList.add('kg-deck-body--centered');

    const crest = document.createElement('div');
    crest.className = 'kg-tray kg-crest';
    const title = document.createElement('div');
    title.className = 'kg-crest-title';
    title.textContent = `★ ${t(lang, 'titleSub')} ★`;
    const sub = document.createElement('div');
    sub.className = 'kg-crest-sub';
    sub.textContent =
      lang === 'vi'
        ? 'Nuôi mèo chill • Câu cá hoàng hôn • Thành cổ'
        : 'Cozy cats • Sunset fishing • Castle road';
    crest.append(title, sub);

    const play = this.createButton({
      label: `${t(lang, 'play')} ▶`,
      tone: 'gold',
      className: 'kg-btn--hero',
      actionAttr: 'title-play',
    });
    this.bindUiClick(play.btn, () => {
      mobileBridge.getActions().onTitlePlay?.();
    });
    this.bodyRefs.titlePlayLabel = play.labelEl;

    const row = document.createElement('div');
    row.className = 'kg-two-col';

    const story = this.createButton({
      label: t(lang, 'story'),
      tone: 'indigo',
      icon: 'book',
      actionAttr: 'title-story',
    });
    this.bindUiClick(story.btn, () => {
      mobileBridge.getActions().onTitleStory?.();
    });

    const langSwitch = this.createButton({
      label: lang === 'vi' ? 'VI ★ / EN' : 'EN ★ / VI',
      tone: 'walnut',
      actionAttr: 'toggle-lang',
    });
    this.bindUiClick(langSwitch.btn, () => {
      mobileBridge.getActions().onToggleLang?.();
    });

    row.append(story.btn, langSwitch.btn);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = '★ HANDHELD EDITION ★';

    this.bodyEl.append(crest, play.btn, row, rule);
  }

  private buildStoryDeck(lang: Lang): void {
    this.bodyEl.classList.add('kg-deck-body--centered');

    const hint = document.createElement('div');
    hint.className = 'kg-tray kg-hint';
    hint.textContent =
      lang === 'vi'
        ? 'Chạm TIẾP để đọc tiếp • Chạm BỎ QUA để vào khu vườn'
        : 'Tap NEXT to advance • Tap SKIP to enter the garden';

    const next = this.createButton({
      label: t(lang, 'next'),
      tone: 'emerald',
      className: 'kg-btn--hero',
      actionAttr: 'story-next',
    });
    this.bindUiClick(next.btn, () => {
      mobileBridge.getActions().onStoryNext?.();
    });

    const skip = this.createButton({
      label: t(lang, 'skip'),
      tone: 'walnut',
      className: 'kg-btn--home',
      actionAttr: 'story-skip',
    });
    this.bindUiClick(skip.btn, () => {
      mobileBridge.getActions().onStorySkip?.();
    });

    this.bodyEl.append(hint, next.btn, skip.btn);
  }

  private buildPhotoDeck(lang: Lang): void {
    this.bodyEl.classList.add('kg-deck-body--centered');

    const card = document.createElement('div');
    card.className = 'kg-tray kg-crest';
    const title = document.createElement('div');
    title.className = 'kg-crest-title';
    title.textContent = `◎ ${t(lang, 'menuPhoto')}`;
    const sub = document.createElement('div');
    sub.className = 'kg-crest-sub';
    sub.textContent =
      lang === 'vi'
        ? 'Khung hình đầy đủ sẵn sàng! Chạm màn hình trên để chụp ảnh.'
        : 'Full frame ready! Tap the screen above or snap a cozy screenshot.';
    card.append(title, sub);

    const exitBtn = this.createButton({
      label: lang === 'vi' ? 'THOÁT CHỤP ẢNH' : 'EXIT PHOTO',
      tone: 'gold',
      icon: 'cam',
      className: 'kg-btn--hero',
      actionAttr: 'exit-photo',
    });
    this.bindUiClick(exitBtn.btn, () => {
      const a = mobileBridge.getActions();
      if (a.onTogglePhoto) a.onTogglePhoto();
      else a.onCloseOverlay?.();
    });

    this.bodyEl.append(card, exitBtn.btn);
  }

  private buildOverlayDeck(lang: Lang): void {
    const hint = document.createElement('div');
    hint.className = 'kg-hint';
    hint.textContent =
      lang === 'vi' ? '▲ Chạm các thẻ trên màn hình phía trên ▲' : '▲ Tap cards on screen above ▲';

    const gridTray = document.createElement('div');
    gridTray.className = 'kg-tray';

    const grid = document.createElement('div');
    grid.className = 'kg-tab-grid';

    const tabSpecs: ReadonlyArray<{
      key: 'map' | 'menu' | ModalKindId;
      label: string;
      tone: string;
      icon: PixelIconId;
      onClick: () => void;
    }> = [
      {
        key: 'map',
        label: t(lang, 'mapBtn'),
        tone: 'emerald',
        icon: 'map',
        onClick: () => mobileBridge.getActions().onOpenMap?.(),
      },
      {
        key: 'wardrobe',
        label: t(lang, 'wardrobe'),
        tone: 'violet',
        icon: 'hat',
        onClick: () => mobileBridge.getActions().onOpenModal?.('wardrobe'),
      },
      {
        key: 'cats',
        label: t(lang, 'cats'),
        tone: 'rose',
        icon: 'cat',
        onClick: () => mobileBridge.getActions().onOpenModal?.('cats'),
      },
      {
        key: 'decor',
        label: t(lang, 'decor'),
        tone: 'olive',
        icon: 'decor',
        onClick: () => mobileBridge.getActions().onOpenModal?.('decor'),
      },
      {
        key: 'fishdex',
        label: lang === 'vi' ? t(lang, 'dex') : 'DEX',
        tone: 'teal',
        icon: 'dex',
        onClick: () => mobileBridge.getActions().onOpenModal?.('fishdex'),
      },
      {
        key: 'achievements',
        label: t(lang, 'trophies'),
        tone: 'amber',
        icon: 'award',
        onClick: () => mobileBridge.getActions().onOpenModal?.('achievements'),
      },
      {
        key: 'settings',
        label: t(lang, 'settings'),
        tone: 'slate',
        icon: 'gear',
        onClick: () => mobileBridge.getActions().onOpenModal?.('settings'),
      },
      {
        key: 'nursery',
        label: t(lang, 'nurseryBtn'),
        tone: 'rose',
        icon: 'cat',
        onClick: () => mobileBridge.getActions().onOpenModal?.('nursery'),
      },
      {
        key: 'festivals',
        label: t(lang, 'festivalBtn'),
        tone: 'gold',
        icon: 'award',
        onClick: () => mobileBridge.getActions().onOpenModal?.('festivals'),
      },
      {
        key: 'menu',
        label: t(lang, 'menuBtn'),
        tone: 'walnut',
        icon: 'menu',
        onClick: () => mobileBridge.getActions().onOpenMenu?.(),
      },
    ];

    const overlayTabs: OverlayTabRef[] = [];
    for (let i = 0; i < tabSpecs.length; i++) {
      const spec = tabSpecs[i];
      const { btn } = this.createButton({
        label: spec.label,
        tone: spec.tone,
        icon: spec.icon,
        iconSize: 15,
        column: true,
        actionAttr: `tab-${spec.key}`,
      });
      this.bindUiClick(btn, spec.onClick);
      grid.appendChild(btn);
      overlayTabs.push({ key: spec.key, btn });
    }
    this.bodyRefs.overlayTabs = overlayTabs;
    gridTray.appendChild(grid);

    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';
    mid.append(hint, gridTray);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = '★ QUICK SWITCH ★';

    const closeBtn = this.createButton({
      label: `${t(lang, 'portraitClose')} ✕`,
      tone: 'crimson',
      className: 'kg-btn--close',
      actionAttr: 'close-overlay',
    });
    this.bindUiClick(closeBtn.btn, () => {
      mobileBridge.getActions().onCloseOverlay?.();
    });

    this.bodyEl.append(mid, rule, closeBtn.btn);
  }

  private buildMenuDeck(lang: Lang): void {
    const list = document.createElement('div');
    list.className = 'kg-menu-list';

    const addSection = (label: string) => {
      const sec = document.createElement('div');
      sec.className = 'kg-menu-sec';
      sec.textContent = label;
      list.appendChild(sec);
    };

    const addRow = (
      label: string,
      tone: string,
      icon: PixelIconId,
      action: string,
      onClick: () => void,
    ) => {
      const { btn } = this.createButton({
        label,
        tone,
        icon,
        iconSize: 14,
        className: 'kg-btn--menu',
        actionAttr: action,
      });
      this.bindUiClick(btn, onClick);
      list.appendChild(btn);
    };

    const go = (sceneKey: string, payload?: object) => {
      mobileBridge.getActions().onGoScene?.(sceneKey, payload);
    };

    addSection(t(lang, 'menuPlaySec'));
    addRow(t(lang, 'fish'), 'teal', 'fish', 'menu-fish', () => go('FishingScene'));
    addRow(t(lang, 'menuCampaign'), 'crimson', 'sword', 'menu-campaign', () => go('BattleScene'));
    addRow(lang === 'vi' ? 'ĐẤU TRÙM' : 'BOSS RUSH', 'violet', 'sword', 'menu-rush', () =>
      go('BattleScene', { bossRush: true }),
    );
    addRow(lang === 'vi' ? 'ĐẤU TUẦN' : 'ARENA', 'gold', 'award', 'menu-arena', () =>
      mobileBridge.getActions().onOpenModal?.('arena'),
    );
    addRow(t(lang, 'lilyTitle'), 'emerald', 'hop', 'menu-hop', () => go('LilyHopScene'));
    addRow(t(lang, 'grillBtn'), 'amber', 'grill', 'menu-grill', () => go('GrillScene'));
    addRow(t(lang, 'fireflyBtn'), 'indigo', 'firefly', 'menu-firefly', () => go('FireflyScene'));
    addRow(t(lang, 'regattaBtn'), 'teal', 'fish', 'menu-regatta', () => go('RegattaScene'));
    addRow(t(lang, 'bonsaiBtn'), 'olive', 'decor', 'menu-bonsai', () => go('BonsaiScene'));

    addSection(t(lang, 'menuSanctuarySec'));
    addRow(t(lang, 'mapBtn'), 'emerald', 'map', 'menu-map', () => mobileBridge.getActions().onOpenMap?.());
    addRow(t(lang, 'cats'), 'rose', 'cat', 'menu-cats', () => mobileBridge.getActions().onOpenModal?.('cats'));
    addRow(t(lang, 'wardrobe'), 'violet', 'hat', 'menu-wardrobe', () =>
      mobileBridge.getActions().onOpenModal?.('wardrobe'),
    );
    addRow(t(lang, 'decor'), 'olive', 'decor', 'menu-decor', () => mobileBridge.getActions().onOpenModal?.('decor'));
    addRow(t(lang, 'dex'), 'teal', 'dex', 'menu-dex', () => mobileBridge.getActions().onOpenModal?.('fishdex'));
    addRow(t(lang, 'menuQuests'), 'amber', 'award', 'menu-quests', () =>
      mobileBridge.getActions().onOpenModal?.('achievements'),
    );
    addRow(t(lang, 'nurseryBtn'), 'rose', 'cat', 'menu-kittens', () =>
      mobileBridge.getActions().onOpenModal?.('nursery'),
    );
    addRow(t(lang, 'festivalBtn'), 'gold', 'award', 'menu-festivals', () =>
      mobileBridge.getActions().onOpenModal?.('festivals'),
    );
    addRow(lang === 'vi' ? 'VƯƠNG MIỆN' : 'PRESTIGE', 'gold', 'award', 'menu-prestige', () =>
      mobileBridge.getActions().onOpenModal?.('prestige'),
    );
    addRow(t(lang, 'cottageBtn'), 'walnut', 'home', 'menu-cottage', () => go('CottageScene'));
    addRow(t(lang, 'cavernBtn'), 'indigo', 'book', 'menu-cavern', () => go('CavernScene'));
    addRow(t(lang, 'menuPhoto'), 'slate', 'cam', 'menu-photo', () => mobileBridge.getActions().onTogglePhoto?.());
    addRow(t(lang, 'settings'), 'slate', 'gear', 'menu-settings', () =>
      mobileBridge.getActions().onOpenModal?.('settings'),
    );

    const closeBtn = this.createButton({
      label: `${t(lang, 'portraitClose')} ✕`,
      tone: 'crimson',
      className: 'kg-btn--close',
      actionAttr: 'close-overlay',
    });
    this.bindUiClick(closeBtn.btn, () => {
      mobileBridge.getActions().onCloseOverlay?.();
    });

    this.bodyEl.append(list, closeBtn.btn);
  }

  private buildGardenDeck(lang: Lang): void {
    // 1. Upper Play Pad Tray (Thumbstick left + PET/FISH/BATTLE right)
    const padTray = document.createElement('div');
    padTray.className = 'kg-tray kg-play-row';

    const stickWrap = this.createThumbstick();

    const cluster = document.createElement('div');
    cluster.className = 'kg-action-cluster';

    const pet = this.createButton({
      label: this.snap.actionLabel || t(lang, 'petAction'),
      tone: 'rose',
      className: 'kg-btn--pet',
      actionAttr: 'pet',
    });
    this.bindInstant(pet.btn, () => {
      mobileBridge.getActions().onAction?.();
    });
    this.bodyRefs.actionLabelEl = pet.labelEl;

    const launchPair = document.createElement('div');
    launchPair.className = 'kg-launch-pair';

    const fishBtn = this.createButton({
      label: t(lang, 'fish'),
      tone: 'teal',
      icon: 'fish',
      iconSize: 13,
      actionAttr: 'go-fishing',
    });
    this.bindUiClick(fishBtn.btn, () => {
      mobileBridge.getActions().onGoScene?.('FishingScene');
    });

    const battleBtn = this.createButton({
      label: t(lang, 'battle'),
      tone: 'crimson',
      icon: 'sword',
      iconSize: 13,
      actionAttr: 'go-battle',
    });
    this.bindUiClick(battleBtn.btn, () => {
      mobileBridge.getActions().onGoScene?.('BattleScene');
    });

    launchPair.append(fishBtn.btn, battleBtn.btn);
    cluster.append(pet.btn, launchPair);
    padTray.append(stickWrap, cluster);

    // 2. Middle Compact Utility Strip (ZOOM, CAM, HOP, GRILL, FIREFLY)
    const utilStrip = document.createElement('div');
    utilStrip.className = 'kg-util-strip';

    const zoomBtn = this.createButton({
      label: formatZoom(this.snap.zoom),
      subLabel: 'ZOOM',
      tone: 'slate',
      column: true,
      actionAttr: 'toggle-zoom',
    });
    this.bindUiClick(zoomBtn.btn, () => {
      mobileBridge.getActions().onToggleZoom?.();
    });
    this.bodyRefs.zoomLabelEl = zoomBtn.labelEl;

    const camBtn = this.createButton({
      label: lang === 'vi' ? 'ẢNH' : 'CAM',
      tone: 'slate',
      icon: 'cam',
      iconSize: 12,
      column: true,
      actionAttr: 'toggle-photo',
    });
    this.bindUiClick(camBtn.btn, () => {
      mobileBridge.getActions().onTogglePhoto?.();
    });

    const hopBtn = this.createButton({
      label: t(lang, 'lilyHopBtn'),
      tone: 'emerald',
      icon: 'hop',
      iconSize: 12,
      column: true,
      actionAttr: 'go-lilyhop',
    });
    this.bindUiClick(hopBtn.btn, () => {
      mobileBridge.getActions().onGoScene?.('LilyHopScene');
    });

    const grillBtn = this.createButton({
      label: t(lang, 'grillBtn'),
      tone: 'amber',
      icon: 'grill',
      iconSize: 12,
      column: true,
      actionAttr: 'go-grill',
    });
    this.bindUiClick(grillBtn.btn, () => {
      mobileBridge.getActions().onGoScene?.('GrillScene');
    });

    const fireflyBtn = this.createButton({
      label: lang === 'vi' ? 'ĐOM' : 'FIREFLY',
      tone: 'indigo',
      icon: 'firefly',
      iconSize: 12,
      column: true,
      actionAttr: 'go-firefly',
    });
    this.bindUiClick(fireflyBtn.btn, () => {
      mobileBridge.getActions().onGoScene?.('FireflyScene');
    });

    utilStrip.append(zoomBtn.btn, camBtn.btn, hopBtn.btn, grillBtn.btn, fireflyBtn.btn);

    // 3. Subtle decorative handheld brass engraving divider
    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = '★ KITTY GARDEN ★';

    // 4. Bottom 5-Slot Cozy Handheld Navigation Dock
    const dock = document.createElement('nav');
    dock.className = 'kg-nav-dock';
    dock.setAttribute('aria-label', 'Garden navigation');

    const navSpecs: ReadonlyArray<{
      label: string;
      tone: string;
      icon: PixelIconId;
      action: string;
      onClick: () => void;
    }> = [
      {
        label: t(lang, 'mapBtn'),
        tone: 'emerald',
        icon: 'map',
        action: 'dock-map',
        onClick: () => mobileBridge.getActions().onOpenMap?.(),
      },
      {
        label: t(lang, 'cats'),
        tone: 'rose',
        icon: 'cat',
        action: 'dock-cats',
        onClick: () => mobileBridge.getActions().onOpenModal?.('cats'),
      },
      {
        label: t(lang, 'wardrobe'),
        tone: 'violet',
        icon: 'hat',
        action: 'dock-style',
        onClick: () => mobileBridge.getActions().onOpenModal?.('wardrobe'),
      },
      {
        label: t(lang, 'decor'),
        tone: 'olive',
        icon: 'decor',
        action: 'dock-decor',
        onClick: () => mobileBridge.getActions().onOpenModal?.('decor'),
      },
      {
        label: t(lang, 'menuBtn'),
        tone: 'walnut',
        icon: 'menu',
        action: 'dock-menu',
        onClick: () => mobileBridge.getActions().onOpenMenu?.(),
      },
    ];

    for (let i = 0; i < navSpecs.length; i++) {
      const n = navSpecs[i];
      const { btn } = this.createButton({
        label: n.label,
        tone: n.tone,
        icon: n.icon,
        iconSize: 13,
        column: true,
        actionAttr: n.action,
      });
      this.bindUiClick(btn, n.onClick);
      dock.appendChild(btn);
    }

    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';
    mid.append(padTray, utilStrip);

    this.bodyEl.append(mid, rule, dock);
  }

  private buildBattleDeck(lang: Lang): void {
    // 1. Mini energy bar + worker/chapter/rush/auto controls
    const top = document.createElement('div');
    top.className = 'kg-battle-top';

    const eBar = document.createElement('div');
    eBar.className = 'kg-energy-bar';
    const eFill = document.createElement('div');
    eFill.className = 'kg-energy-fill';
    const eText = document.createElement('div');
    eText.className = 'kg-energy-text';
    const eLeft = document.createElement('span');
    eLeft.textContent = '⚡ 0/100';
    const eRight = document.createElement('span');
    eRight.textContent = '1-1';
    eText.append(eLeft, eRight);
    eBar.append(eFill, eText);

    this.bodyRefs.energyFill = eFill;
    this.bodyRefs.energyLeft = eLeft;
    this.bodyRefs.energyRight = eRight;

    const bar = document.createElement('div');
    bar.className = 'kg-battle-bar';

    const worker = this.createButton({
      label: '⚡ LV.1',
      subLabel: '40⚡',
      tone: 'amber',
      column: true,
      actionAttr: 'upgrade-worker',
    });
    this.bindInstant(worker.btn, () => {
      mobileBridge.getActions().onUpgradeWorker?.();
    });
    this.bodyRefs.workerBtn = worker.btn;
    this.bodyRefs.workerLabel = worker.labelEl;
    this.bodyRefs.workerSub = worker.subEl;

    const prevCh = this.createButton({
      label: '◀',
      tone: 'walnut',
      actionAttr: 'prev-chapter',
    });
    this.bindUiClick(prevCh.btn, () => {
      mobileBridge.getActions().onCycleChapter?.(-1);
    });

    const chPill = document.createElement('div');
    chPill.className = 'kg-ch-pill';
    chPill.textContent = 'CH.1';
    this.bodyRefs.chapterText = chPill;

    const nextCh = this.createButton({
      label: '▶',
      tone: 'walnut',
      actionAttr: 'next-chapter',
    });
    this.bindUiClick(nextCh.btn, () => {
      mobileBridge.getActions().onCycleChapter?.(1);
    });

    const rush = this.createButton({
      label: t(lang, 'bossRushBtn'),
      tone: 'crimson',
      actionAttr: 'toggle-rush',
    });
    this.bindUiClick(rush.btn, () => {
      mobileBridge.getActions().onToggleBossRush?.();
    });
    this.bodyRefs.rushBtn = rush.btn;

    const auto = this.createButton({
      label: 'AUTO',
      tone: 'emerald',
      actionAttr: 'toggle-auto',
    });
    this.bindUiClick(auto.btn, () => {
      mobileBridge.getActions().onToggleAuto?.();
    });
    this.bodyRefs.autoBtn = auto.btn;

    bar.append(worker.btn, prevCh.btn, chPill, nextCh.btn, rush.btn, auto.btn);
    top.append(eBar, bar);

    // 2. 2×3 Grid of Squad Cat Deploy Cards (6 reusable slots)
    const squadGrid = document.createElement('div');
    squadGrid.className = 'kg-squad-grid';
    const cardRefs: BattleCardRef[] = [];

    for (let i = 0; i < 6; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kg-btn kg-card-btn is-empty';
      btn.dataset.cardSlot = String(i);

      const cdBar = document.createElement('div');
      cdBar.className = 'kg-card-cd';

      const nameEl = document.createElement('span');
      nameEl.className = 'kg-card-name';
      nameEl.textContent = '—';

      const costEl = document.createElement('span');
      costEl.className = 'kg-card-cost';
      costEl.textContent = '';

      btn.append(cdBar, nameEl, costEl);

      const ref: BattleCardRef = {
        breedId: '',
        btn,
        cdBar,
        nameEl,
        costEl,
        lastCdWidth: '0%',
      };
      this.bindInstant(btn, () => {
        if (ref.breedId) {
          mobileBridge.getActions().onDeployCat?.(ref.breedId);
        }
      });
      squadGrid.appendChild(btn);
      cardRefs.push(ref);
    }
    this.bodyRefs.cards = cardRefs;

    // 3. Bottom Combat Row: hold ◀ ▶ + SLASH + DASH + CANNON
    const combatRow = document.createElement('div');
    combatRow.className = 'kg-combat-row';

    const leftBtn = this.createButton({
      label: '◀',
      tone: 'walnut',
      actionAttr: 'move-left',
    });
    this.bindHold(leftBtn.btn, (held) => {
      mobileBridge.getActions().onMoveLeft?.(held);
    });

    const rightBtn = this.createButton({
      label: '▶',
      tone: 'walnut',
      actionAttr: 'move-right',
    });
    this.bindHold(rightBtn.btn, (held) => {
      mobileBridge.getActions().onMoveRight?.(held);
    });

    const slashBtn = this.createButton({
      label: t(lang, 'slash'),
      tone: 'crimson',
      icon: 'sword',
      iconSize: 12,
      column: true,
      actionAttr: 'slash',
    });
    this.bindInstant(slashBtn.btn, () => {
      mobileBridge.getActions().onSlash?.();
    });

    const dashBtn = this.createButton({
      label: t(lang, 'dash'),
      subLabel: '★',
      tone: 'teal',
      column: true,
      actionAttr: 'dash',
    });
    this.bindInstant(dashBtn.btn, () => {
      mobileBridge.getActions().onDash?.();
    });
    this.bodyRefs.dashBtn = dashBtn.btn;
    this.bodyRefs.dashSub = dashBtn.subEl;

    const cannonBtn = this.createButton({
      label: t(lang, 'cannonBtn'),
      subLabel: '⚡',
      tone: 'gold',
      column: true,
      actionAttr: 'cannon',
    });
    this.bindInstant(cannonBtn.btn, () => {
      mobileBridge.getActions().onCannon?.();
    });
    this.bodyRefs.cannonBtn = cannonBtn.btn;
    this.bodyRefs.cannonSub = cannonBtn.subEl;

    combatRow.append(leftBtn.btn, rightBtn.btn, slashBtn.btn, dashBtn.btn, cannonBtn.btn);
    this.bodyEl.append(top, squadGrid, combatRow);
  }

  private buildFishingDeck(lang: Lang): void {
    // 1. Biome selector row (◀ | spot name | ▶)
    const spotRow = document.createElement('div');
    spotRow.className = 'kg-spot-row';

    const prevSpot = this.createButton({
      label: '◀',
      tone: 'walnut',
      actionAttr: 'prev-spot',
    });
    this.bindUiClick(prevSpot.btn, () => {
      mobileBridge.getActions().onCycleSpot?.(-1);
    });

    const spotPill = document.createElement('div');
    spotPill.className = 'kg-spot-pill';
    const spotName = document.createElement('span');
    spotName.className = 'kg-spot-name';
    spotName.textContent = this.snap.fishing?.spotName || 'Sunset Cove';
    const spotPhase = document.createElement('span');
    spotPhase.className = 'kg-spot-phase';
    spotPhase.textContent = getFishingPhaseLabel(this.snap.fishing?.phase ?? 'idle', lang);
    spotPill.append(spotName, spotPhase);
    this.bodyRefs.spotName = spotName;
    this.bodyRefs.spotPhase = spotPhase;

    const nextSpot = this.createButton({
      label: '▶',
      tone: 'walnut',
      actionAttr: 'next-spot',
    });
    this.bindUiClick(nextSpot.btn, () => {
      mobileBridge.getActions().onCycleSpot?.(1);
    });

    spotRow.append(prevSpot.btn, spotPill, nextSpot.btn);

    // 2. Quick row: TACKLE | DEX | HOME
    const tools = document.createElement('div');
    tools.className = 'kg-three-col';

    const tackleBtn = this.createButton({
      label: lang === 'vi' ? 'ĐỒ CÂU' : 'TACKLE',
      tone: 'amber',
      icon: 'gear',
      iconSize: 13,
      actionAttr: 'open-tackle',
    });
    this.bindUiClick(tackleBtn.btn, () => {
      mobileBridge.getActions().onOpenTackle?.();
    });

    const dexBtn = this.createButton({
      label: lang === 'vi' ? t(lang, 'dex') : 'DEX',
      tone: 'indigo',
      icon: 'dex',
      iconSize: 13,
      actionAttr: 'open-dex',
    });
    this.bindUiClick(dexBtn.btn, () => {
      mobileBridge.getActions().onOpenModal?.('fishdex');
    });

    const homeBtn = this.createButton({
      label: lang === 'vi' ? 'VƯỜN' : 'HOME',
      tone: 'emerald',
      icon: 'home',
      iconSize: 13,
      actionAttr: 'go-garden',
    });
    this.bindUiClick(homeBtn.btn, () => {
      mobileBridge.getActions().onGoScene?.('GardenScene');
    });

    tools.append(tackleBtn.btn, dexBtn.btn, homeBtn.btn);

    // 3. Giant inviting teal-gold HOLD: CAST / REEL touch pad
    const reel = this.createButton({
      label: t(lang, 'portraitCast'),
      subLabel: lang === 'vi' ? 'NHẤN GIỮ ĐỂ QUĂNG HOẶC KÉO' : 'PRESS & HOLD ANYWHERE ON PAD',
      tone: 'teal',
      icon: 'fish',
      iconSize: 20,
      className: 'kg-big-pad',
      actionAttr: 'reel-hold',
    });
    this.bindHold(reel.btn, (held) => {
      mobileBridge.getActions().onReelHold?.(held);
    });
    this.bodyRefs.reelPad = reel.btn;
    this.bodyRefs.reelLabel = reel.labelEl;
    this.bodyRefs.reelSub = reel.subEl;

    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';
    mid.append(spotRow, tools, reel.btn);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = '★ WHISKERS & WAVES ★';

    this.bodyEl.append(mid, rule);
  }

  private buildLilyHopDeck(lang: Lang): void {
    const wrap = document.createElement('div');
    wrap.className = 'kg-tray kg-dpad-wrap';

    const dpad = document.createElement('div');
    dpad.className = 'kg-dpad';

    const spacer = () => document.createElement('div');

    const up = this.createButton({ label: '▲', tone: 'emerald', actionAttr: 'hop-up' });
    this.bindInstant(up.btn, () => mobileBridge.getActions().onHopDir?.('up'));

    const left = this.createButton({ label: '◀', tone: 'emerald', actionAttr: 'hop-left' });
    this.bindInstant(left.btn, () => mobileBridge.getActions().onHopDir?.('left'));

    const center = document.createElement('div');
    center.className = 'kg-dpad-center';
    center.appendChild(makePixelIcon('hop', 18));

    const right = this.createButton({ label: '▶', tone: 'emerald', actionAttr: 'hop-right' });
    this.bindInstant(right.btn, () => mobileBridge.getActions().onHopDir?.('right'));

    const down = this.createButton({ label: '▼', tone: 'emerald', actionAttr: 'hop-down' });
    this.bindInstant(down.btn, () => mobileBridge.getActions().onHopDir?.('down'));

    dpad.append(spacer(), up.btn, spacer(), left.btn, center, right.btn, spacer(), down.btn, spacer());
    wrap.appendChild(dpad);

    const home = this.createButton({
      label: lang === 'vi' ? t(lang, 'garden') : 'HOME',
      tone: 'walnut',
      icon: 'home',
      className: 'kg-btn--home',
      actionAttr: 'go-garden',
    });
    this.bindUiClick(home.btn, () => mobileBridge.getActions().onGoScene?.('GardenScene'));

    this.bodyEl.append(wrap, home.btn);
  }

  private buildGrillDeck(lang: Lang): void {
    const hint = document.createElement('div');
    hint.className = 'kg-tray kg-hint';
    hint.textContent = t(lang, 'grillHint');

    const flip = this.createButton({
      label: t(lang, 'portraitFlip'),
      subLabel: lang === 'vi' ? 'CHẠM ĐÚNG VÙNG VÀNG!' : 'TAP IN THE GOLDEN ZONE!',
      tone: 'amber',
      icon: 'grill',
      iconSize: 22,
      className: 'kg-big-pad',
      actionAttr: 'flip-grill',
    });
    this.bindInstant(flip.btn, () => {
      const a = mobileBridge.getActions();
      if (a.onFlipGrill) a.onFlipGrill();
      else a.onAction?.();
    });

    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';
    mid.append(hint, flip.btn);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = '★ BENTO GRILL ★';

    const home = this.createButton({
      label: lang === 'vi' ? t(lang, 'garden') : 'HOME',
      tone: 'walnut',
      icon: 'home',
      className: 'kg-btn--home',
      actionAttr: 'go-garden',
    });
    this.bindUiClick(home.btn, () => mobileBridge.getActions().onGoScene?.('GardenScene'));

    this.bodyEl.append(mid, rule, home.btn);
  }

  private buildFireflyDeck(lang: Lang): void {
    const padTray = document.createElement('div');
    padTray.className = 'kg-tray kg-play-row kg-play-row--tall';

    const stickWrap = this.createThumbstick();

    const cluster = document.createElement('div');
    cluster.className = 'kg-action-cluster';

    const net = this.createButton({
      label: t(lang, 'portraitNet'),
      subLabel: lang === 'vi' ? 'BẮT ĐOM ĐÓM!' : 'CATCH GLOW!',
      tone: 'indigo',
      icon: 'firefly',
      iconSize: 18,
      column: true,
      className: 'kg-btn--net',
      actionAttr: 'catch-firefly',
    });
    this.bindInstant(net.btn, () => {
      mobileBridge.getActions().onAction?.();
    });
    this.bodyRefs.actionLabelEl = net.labelEl;

    cluster.appendChild(net.btn);
    padTray.append(stickWrap, cluster);

    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';
    mid.append(padTray);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = '★ DUSK CATCHER ★';

    const home = this.createButton({
      label: lang === 'vi' ? t(lang, 'garden') : 'HOME',
      tone: 'walnut',
      icon: 'home',
      className: 'kg-btn--home',
      actionAttr: 'go-garden',
    });
    this.bindUiClick(home.btn, () => mobileBridge.getActions().onGoScene?.('GardenScene'));

    this.bodyEl.append(mid, rule, home.btn);
  }

  private buildCottageDeck(lang: Lang): void {
    const padTray = document.createElement('div');
    padTray.className = 'kg-tray kg-play-row kg-play-row--tall';

    const stickWrap = this.createThumbstick();

    const cluster = document.createElement('div');
    cluster.className = 'kg-action-cluster';

    const petBtn = this.createButton({
      label: this.snap.actionLabel || (lang === 'vi' ? 'NỰNG ♥' : 'PET ♥'),
      tone: 'gold',
      icon: 'heart',
      iconSize: 15,
      className: 'kg-btn--pet',
      actionAttr: 'cottage-pet',
    });
    this.bindInstant(petBtn.btn, () => {
      mobileBridge.getActions().onAction?.();
    });
    this.bodyRefs.actionLabelEl = petBtn.labelEl;

    const launchPair = document.createElement('div');
    launchPair.className = 'kg-launch-pair';

    const decorBtn = this.createButton({
      label: t(lang, 'cottageDecor'),
      tone: 'amber',
      icon: 'decor',
      iconSize: 13,
      actionAttr: 'cottage-decor',
    });
    this.bindUiClick(decorBtn.btn, () => {
      mobileBridge.getActions().onOpenModal?.('decor');
    });

    const camBtn = this.createButton({
      label: lang === 'vi' ? 'ẢNH' : 'CAM',
      tone: 'slate',
      icon: 'cam',
      iconSize: 13,
      actionAttr: 'cottage-photo',
    });
    this.bindUiClick(camBtn.btn, () => {
      mobileBridge.getActions().onTogglePhoto?.();
    });

    launchPair.append(decorBtn.btn, camBtn.btn);
    cluster.append(petBtn.btn, launchPair);
    padTray.append(stickWrap, cluster);

    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';
    mid.append(padTray);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = lang === 'vi' ? '★ NHÀ MÈO ẤM ★' : '★ CAT COTTAGE ★';

    const exitBtn = this.createButton({
      label: `◀ ${t(lang, 'cottageExit')}`,
      tone: 'emerald',
      icon: 'home',
      className: 'kg-btn--home',
      actionAttr: 'exit-cottage',
    });
    this.bindUiClick(exitBtn.btn, () => {
      mobileBridge.getActions().onGoScene?.('GardenScene', { zone: 'cottage' });
    });

    this.bodyEl.append(mid, rule, exitBtn.btn);
  }

  private buildCavernDeck(lang: Lang): void {
    const padTray = document.createElement('div');
    padTray.className = 'kg-tray kg-play-row kg-play-row--tall';

    const stickWrap = this.createThumbstick();

    const cluster = document.createElement('div');
    cluster.className = 'kg-action-cluster';

    const swingBtn = this.createButton({
      label: this.snap.actionLabel || t(lang, 'cavernMine'),
      tone: 'gold',
      icon: 'sword',
      iconSize: 15,
      className: 'kg-btn--pet',
      actionAttr: 'cavern-swing',
    });
    this.bindInstant(swingBtn.btn, () => {
      mobileBridge.getActions().onAction?.();
    });
    this.bodyRefs.actionLabelEl = swingBtn.labelEl;

    const launchPair = document.createElement('div');
    launchPair.className = 'kg-launch-pair';

    const forgeBtn = this.createButton({
      label: t(lang, 'cavernForge'),
      tone: 'amber',
      icon: 'decor',
      iconSize: 13,
      actionAttr: 'cavern-forge',
    });
    this.bindUiClick(forgeBtn.btn, () => {
      mobileBridge.getActions().onOpenModal?.('decor');
    });

    const relicsBtn = this.createButton({
      label: t(lang, 'cavernRelics'),
      tone: 'indigo',
      icon: 'award',
      iconSize: 13,
      actionAttr: 'cavern-relics',
    });
    this.bindUiClick(relicsBtn.btn, () => {
      mobileBridge.getActions().onOpenModal?.('fishdex');
    });

    launchPair.append(forgeBtn.btn, relicsBtn.btn);
    cluster.append(swingBtn.btn, launchPair);
    padTray.append(stickWrap, cluster);

    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';
    mid.append(padTray);

    const bottomPair = document.createElement('div');
    bottomPair.className = 'kg-launch-pair';

    const exitBtn = this.createButton({
      label: `◀ ${t(lang, 'cottageExit')}`,
      tone: 'emerald',
      icon: 'home',
      className: 'kg-btn--home',
      actionAttr: 'exit-cavern',
    });
    this.bindUiClick(exitBtn.btn, () => {
      mobileBridge.getActions().onGoScene?.('GardenScene', { zone: 'cove' });
    });

    const deeperBtn = this.createButton({
      label: t(lang, 'cavernDeeper'),
      tone: 'indigo',
      className: 'kg-btn--home',
      actionAttr: 'cavern-deeper',
    });
    this.bindUiClick(deeperBtn.btn, () => {
      mobileBridge.getActions().onCycleChapter?.(1);
    });

    bottomPair.append(exitBtn.btn, deeperBtn.btn);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = lang === 'vi' ? '◈ HANG PHA LÊ ◈' : '◈ CRYSTAL CAVERN ◈';

    this.bodyEl.append(mid, rule, bottomPair);
  }

  private buildRegattaDeck(lang: Lang): void {
    const padTray = document.createElement('div');
    padTray.className = 'kg-tray kg-play-row kg-play-row--tall';

    const stickWrap = this.createThumbstick();

    const cluster = document.createElement('div');
    cluster.className = 'kg-action-cluster';

    const upBtn = this.createButton({
      label: lang === 'vi' ? '▲ LÊN' : '▲ UP',
      tone: 'teal',
      className: 'kg-btn--pet',
      actionAttr: 'regatta-up',
    });
    this.bindHold(upBtn.btn, (held) => mobileBridge.getActions().onMoveLeft?.(held));

    const downBtn = this.createButton({
      label: lang === 'vi' ? '▼ XUỐNG' : '▼ DOWN',
      tone: 'teal',
      className: 'kg-btn--pet',
      actionAttr: 'regatta-down',
    });
    this.bindHold(downBtn.btn, (held) => mobileBridge.getActions().onMoveRight?.(held));

    cluster.append(upBtn.btn, downBtn.btn);
    padTray.append(stickWrap, cluster);

    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';
    mid.append(padTray);

    const bottomPair = document.createElement('div');
    bottomPair.className = 'kg-launch-pair';

    const exitBtn = this.createButton({
      label: `◀ ${t(lang, 'cottageExit')}`,
      tone: 'emerald',
      icon: 'home',
      className: 'kg-btn--home',
      actionAttr: 'exit-regatta',
    });
    this.bindUiClick(exitBtn.btn, () => mobileBridge.getActions().onGoScene?.('GardenScene', { zone: 'orchard' }));

    const boatsBtn = this.createButton({
      label: t(lang, 'regattaBoats'),
      tone: 'amber',
      icon: 'decor',
      className: 'kg-btn--home',
      actionAttr: 'regatta-boats',
    });
    this.bindUiClick(boatsBtn.btn, () => mobileBridge.getActions().onOpenModal?.('decor'));

    bottomPair.append(exitBtn.btn, boatsBtn.btn);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = lang === 'vi' ? '★ ĐUA THUYỀN GIẤY ★' : '★ PAPER BOAT REGATTA ★';

    this.bodyEl.append(mid, rule, bottomPair);
  }

  private buildBonsaiDeck(lang: Lang): void {
    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';

    const hint = document.createElement('div');
    hint.className = 'kg-tray kg-hint';
    hint.textContent = t(lang, 'bonsaiHint');

    const pairTop = document.createElement('div');
    pairTop.className = 'kg-launch-pair';

    const snipBtn = this.createButton({
      label: this.snap.actionLabel || (lang === 'vi' ? 'TỈA CÀNH ★' : 'SNIP ★'),
      tone: 'gold',
      icon: 'decor',
      iconSize: 16,
      className: 'kg-btn--pet',
      actionAttr: 'bonsai-snip',
    });
    this.bindInstant(snipBtn.btn, () => mobileBridge.getActions().onAction?.());
    this.bodyRefs.actionLabelEl = snipBtn.labelEl;

    const mistBtn = this.createButton({
      label: t(lang, 'bonsaiMist'),
      tone: 'teal',
      icon: 'hop',
      iconSize: 16,
      className: 'kg-btn--pet',
      actionAttr: 'bonsai-mist',
    });
    this.bindInstant(mistBtn.btn, () => mobileBridge.getActions().onFlipGrill?.());

    pairTop.append(snipBtn.btn, mistBtn.btn);

    const pairMid = document.createElement('div');
    pairMid.className = 'kg-launch-pair';

    const speciesBtn = this.createButton({
      label: t(lang, 'bonsaiSpecies'),
      tone: 'amber',
      actionAttr: 'bonsai-species',
    });
    this.bindUiClick(speciesBtn.btn, () => mobileBridge.getActions().onOpenModal?.('decor'));

    const finishBtn = this.createButton({
      label: t(lang, 'bonsaiFinish'),
      tone: 'emerald',
      actionAttr: 'bonsai-finish',
    });
    this.bindUiClick(finishBtn.btn, () => mobileBridge.getActions().onCycleChapter?.(1));

    pairMid.append(speciesBtn.btn, finishBtn.btn);
    mid.append(hint, pairTop, pairMid);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = lang === 'vi' ? '★ CẮT TỈA BONSAI ★' : '★ ZEN BONSAI ★';

    const exitBtn = this.createButton({
      label: `◀ ${t(lang, 'cottageExit')}`,
      tone: 'walnut',
      icon: 'home',
      className: 'kg-btn--home',
      actionAttr: 'exit-bonsai',
    });
    this.bindUiClick(exitBtn.btn, () => mobileBridge.getActions().onGoScene?.('GardenScene'));

    this.bodyEl.append(mid, rule, exitBtn.btn);
  }

  private buildFallbackDeck(lang: Lang): void {
    const padTray = document.createElement('div');
    padTray.className = 'kg-tray kg-play-row kg-play-row--tall';

    const stickWrap = this.createThumbstick();

    const cluster = document.createElement('div');
    cluster.className = 'kg-action-cluster';

    const act = this.createButton({
      label: this.snap.actionLabel || (lang === 'vi' ? 'CHỌN ★' : 'ACT ★'),
      tone: 'gold',
      className: 'kg-btn--net',
      actionAttr: 'scene-action',
    });
    this.bindInstant(act.btn, () => {
      mobileBridge.getActions().onAction?.();
    });
    this.bodyRefs.actionLabelEl = act.labelEl;

    cluster.appendChild(act.btn);
    padTray.append(stickWrap, cluster);

    const mid = document.createElement('div');
    mid.className = 'kg-deck-center';
    mid.append(padTray);

    const rule = document.createElement('div');
    rule.className = 'kg-brand-rule';
    rule.textContent = '★ KITTY GARDEN ★';

    const garden = this.createButton({
      label: t(lang, 'garden'),
      tone: 'emerald',
      icon: 'home',
      className: 'kg-btn--home',
      actionAttr: 'go-garden',
    });
    this.bindUiClick(garden.btn, () => mobileBridge.getActions().onGoScene?.('GardenScene'));

    this.bodyEl.append(mid, rule, garden.btn);
  }

  // =========================================================================
  // In-Place Dynamic Patching (zero DOM rebuild, never drops active pointers!)
  // =========================================================================

  private patchBody(): void {
    const s = this.snap;
    const lang = s.lang;
    const refs = this.bodyRefs;

    // Overlay active tab highlight
    if (refs.overlayTabs) {
      for (let i = 0; i < refs.overlayTabs.length; i++) {
        const tab = refs.overlayTabs[i];
        const active =
          (tab.key === 'map' && s.mapOpen) ||
          (tab.key === 'menu' && s.menuOpen) ||
          (s.modalOpen && s.modalKind === tab.key);
        tab.btn.classList.toggle('is-selected', active);
      }
      return;
    }

    // Title button dynamic label (PLAY vs CONTINUE)
    if (s.scene === 'TitleScene' && refs.titlePlayLabel) {
      const raw = s.actionLabel?.trim();
      const base =
        raw && raw !== 'PET ♥' && raw !== t(lang, 'petAction')
          ? raw
          : t(lang, 'play');
      const finalLabel = base.includes('▶') ? base : `${base} ▶`;
      setTextIfChanged(refs.titlePlayLabel, finalLabel);
      return;
    }

    // Garden dynamic refs
    if (s.scene === 'GardenScene') {
      setTextIfChanged(refs.actionLabelEl ?? null, s.actionLabel || t(lang, 'petAction'));
      setTextIfChanged(refs.zoomLabelEl ?? null, formatZoom(s.zoom));
      return;
    }

    // Firefly / fallback dynamic action label
    if (s.scene === 'FireflyScene') {
      setTextIfChanged(refs.actionLabelEl ?? null, s.actionLabel || t(lang, 'portraitNet'));
      return;
    }

    // Battle dynamic refs
    if (s.scene === 'BattleScene' && s.battle) {
      const b = s.battle;
      const e = Math.max(0, Math.floor(b.energy));
      const m = Math.max(1, Math.floor(b.maxEnergy));
      const pct = `${Math.round(clamp01(e / m) * 100)}%`;
      if (refs.energyFill && refs.energyFill.style.width !== pct) {
        refs.energyFill.style.width = pct;
      }
      setTextIfChanged(refs.energyLeft ?? null, `⚡ ${e}/${m}`);
      setTextIfChanged(refs.energyRight ?? null, b.stageLabel);

      setTextIfChanged(refs.workerLabel ?? null, `⚡ LV.${b.workerLv}`);
      setTextIfChanged(refs.workerSub ?? null, b.workerCost > 0 ? `${b.workerCost}⚡` : 'MAX');
      refs.workerBtn?.classList.toggle('is-selected', b.workerCost > 0 && e >= b.workerCost);

      setTextIfChanged(refs.chapterText ?? null, `CH.${b.chapter}`);
      refs.rushBtn?.classList.toggle('is-selected', b.bossRush);
      refs.autoBtn?.classList.toggle('is-selected', b.autoBattle);

      if (refs.cards) {
        for (let i = 0; i < refs.cards.length; i++) {
          const slot = refs.cards[i];
          const card = b.cards[i];
          if (!card) {
            slot.breedId = '';
            slot.btn.classList.add('is-empty');
            slot.btn.classList.remove('is-ready');
            setTextIfChanged(slot.nameEl, '—');
            setTextIfChanged(slot.costEl, '');
            if (slot.lastCdWidth !== '0%') {
              slot.lastCdWidth = '0%';
              slot.cdBar.style.width = '0%';
            }
            continue;
          }
          slot.breedId = card.breedId;
          const cd = clamp01(card.cdFrac);
          const ready = card.canAfford && cd <= 0.001;
          slot.btn.classList.remove('is-empty');
          slot.btn.classList.toggle('is-ready', ready);
          setTextIfChanged(slot.nameEl, card.name);
          setTextIfChanged(slot.costEl, `${card.cost}⚡`);
          const cdW = cd > 0.001 ? `${Math.round(cd * 100)}%` : '0%';
          if (slot.lastCdWidth !== cdW) {
            slot.lastCdWidth = cdW;
            slot.cdBar.style.width = cdW;
          }
        }
      }

      const dashReady = b.specialCd <= 0.05;
      setTextIfChanged(refs.dashSub ?? null, dashReady ? (lang === 'vi' ? 'SẴN' : 'READY') : `${Math.ceil(b.specialCd)}s`);
      refs.dashBtn?.classList.toggle('is-disabled', !dashReady);

      const cannonReady = b.cannonCd <= 0.05;
      setTextIfChanged(
        refs.cannonSub ?? null,
        cannonReady ? (lang === 'vi' ? 'BẮN!' : 'READY!') : `${Math.ceil(b.cannonCd)}s`,
      );
      refs.cannonBtn?.classList.toggle('is-selected', cannonReady);
      refs.cannonBtn?.classList.toggle('is-disabled', !cannonReady);
      return;
    }

    // Fishing dynamic refs
    if (s.scene === 'FishingScene' && s.fishing) {
      const f = s.fishing;
      const isBite = f.phase === 'bite';
      setTextIfChanged(refs.spotName ?? null, f.spotName);
      setTextIfChanged(refs.spotPhase ?? null, getFishingPhaseLabel(f.phase, lang));
      refs.spotPhase?.classList.toggle('is-bite', isBite);
      refs.reelPad?.classList.toggle('is-bite', isBite);
      setTextIfChanged(refs.reelLabel ?? null, f.actionText || t(lang, 'portraitCast'));
      setTextIfChanged(
        refs.reelSub ?? null,
        isBite
          ? lang === 'vi'
            ? 'GIỮ NGAY KẺO CÁ CHẠY!!'
            : 'HOLD NOW TO HOOK IT!!'
          : f.phase === 'reeling'
            ? lang === 'vi'
              ? 'GIỮ VẠCH XANH DÍNH SÁT CÁ'
              : 'KEEP GREEN BAR ON THE FISH'
            : lang === 'vi'
              ? 'NHẤN GIỮ ĐỂ QUĂNG HOẶC KÉO'
              : 'PRESS & HOLD ANYWHERE ON PAD',
      );
      return;
    }

    if (refs.actionLabelEl && s.actionLabel) {
      setTextIfChanged(refs.actionLabelEl, s.actionLabel);
    }
  }
}

export function initPortraitDeck(game: Phaser.Game): PortraitDeck {
  return new PortraitDeck(game);
}
