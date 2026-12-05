import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { HATS, WEAPONS } from '../data/cosmetics.ts';
import { DECOR_CATALOG } from '../data/decor.ts';
import { FISH_CATALOG } from '../data/fish.ts';
import { t, type Lang } from '../data/i18n.ts';
import { RELIC_CATALOG } from '../data/relics.ts';
import { CHAPTERS, STAGES } from '../data/stages.ts';
import { VIEW_H, VIEW_W } from '../systems/cameraZoom.ts';
import { gamepadPoller } from '../systems/gamepadInput.ts';
import {
  CAPTAIN_TITLES,
  computePrestigeSummary,
  formatStars,
  type CaptainTitleDef,
  type CaptainTitleId,
} from '../systems/prestige.ts';
import { store } from '../systems/store.ts';
import {
  MEDAL_REWARDS,
  getIsoWeekKey,
  getWeeklyChallenge,
  type ArenaMedal,
  type ArenaModifierDef,
  type WeeklyChallengeSpec,
} from '../systems/weeklyArena.ts';
import {
  cssColorToHex,
  drawWoodPanel,
  fitPixelText,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
} from './PixelUi.ts';

export type ArenaTab = 'arena' | 'prestige';

export interface ArenaPrestigeCallbacks {
  onLaunchWeekly: (spec: WeeklyChallengeSpec) => void;
  onMount?: (root: Phaser.GameObjects.Container) => void;
  onStateChange?: (open: boolean) => void;
}

type EarnedMedalTier = Exclude<ArenaMedal, 'none'>;
type AccessibilityKey = 'highContrast' | 'reducedMotion' | 'colorblindBar';

const MODAL_DEPTH = 986;
const PANEL_X = 28;
const PANEL_Y = 25;
const PANEL_W = 424;
const PANEL_H = 220;
const INNER_X = PANEL_X + 12; // 40
const INNER_W = 400; // 40..440

const MEDAL_RANK: Record<ArenaMedal, number> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
  crown: 4,
};

interface MedalStyleDef {
  tier: EarnedMedalTier;
  labelEn: string;
  labelVi: string;
  textColor: string;
  dimTextColor: string;
  borderHex: number;
  dimBorderHex: number;
  fillHex: number;
}

const MEDAL_STYLES: readonly MedalStyleDef[] = [
  {
    tier: 'bronze',
    labelEn: 'BRONZE',
    labelVi: 'ĐỒNG',
    textColor: '#f2b179',
    dimTextColor: '#ad8b73',
    borderHex: 0xd48442,
    dimBorderHex: 0x634431,
    fillHex: 0x452819,
  },
  {
    tier: 'silver',
    labelEn: 'SILVER',
    labelVi: 'BẠC',
    textColor: '#e6f0ff',
    dimTextColor: '#9fa9ba',
    borderHex: 0xc2cfe0,
    dimBorderHex: 0x555e6e,
    fillHex: 0x2d3747,
  },
  {
    tier: 'gold',
    labelEn: 'GOLD',
    labelVi: 'VÀNG',
    textColor: '#ffe466',
    dimTextColor: '#bdab66',
    borderHex: 0xf5c242,
    dimBorderHex: 0x6e5b2b,
    fillHex: 0x4d3a14,
  },
  {
    tier: 'crown',
    labelEn: 'CROWN',
    labelVi: 'V.MIỆN',
    textColor: '#fff59e',
    dimTextColor: '#c7b476',
    borderHex: 0xffdf4d,
    dimBorderHex: 0x755c2e,
    fillHex: 0x5c3716,
  },
];

const SHORT_TITLE_REQS: Record<CaptainTitleId, { en: string; vi: string }> = {
  meadow_squire: { en: 'Starter title', vi: 'Danh hiệu đầu' },
  sunset_angler: { en: '12+ Fishdex species', vi: '12+ loài Sổ Cá' },
  crystal_delver: { en: 'Floor 4+ / 4 relics', vi: 'Tầng 4+ / 4 cổ vật' },
  cozy_architect: { en: '6+ props / 8+ decor', vi: '6+ nội thất / 8+ vườn' },
  catnip_captain: { en: 'Clear 15+ stages', vi: 'Qua 15+ màn đấu' },
  sardine_sovereign: { en: '30 stages / 2+ Crowns', vi: '30 màn / 2+ V.Miện' },
};

function clampPixelText(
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

function clampWrappedText(
  bt: Phaser.GameObjects.BitmapText,
  maxHeightPx: number,
): Phaser.GameObjects.BitmapText {
  if (maxHeightPx <= 0) return bt;
  const full = bt.text;
  if (bt.getTextBounds(false).local.height <= maxHeightPx) return bt;
  let end = full.length - 1;
  while (end > 2) {
    bt.setText(`${full.slice(0, end).trimEnd()}..`);
    if (bt.getTextBounds(false).local.height <= maxHeightPx) return bt;
    end -= 1;
  }
  return bt;
}

function hexToCss(hex: number): string {
  return `#${(Math.floor(hex) & 0xffffff).toString(16).padStart(6, '0')}`;
}

function getChapterName(chapter: number, lang: Lang): string {
  const ch = CHAPTERS.find((c) => c.id === chapter);
  if (!ch) return `Biome ${chapter}`;
  return lang === 'vi' ? ch.nameVi : ch.name;
}

function computeMedalTrackRatio(
  score: number,
  thresholds: WeeklyChallengeSpec['thresholds'],
): number {
  if (score <= 0) return 0;
  const stops = [
    { pts: 0, pos: 0 },
    { pts: thresholds.bronze, pos: 0.12 },
    { pts: thresholds.silver, pos: 0.375 },
    { pts: thresholds.gold, pos: 0.63 },
    { pts: thresholds.crown, pos: 1 },
  ];
  for (let i = 1; i < stops.length; i++) {
    const prev = stops[i - 1];
    const next = stops[i];
    if (score <= next.pts) {
      const span = Math.max(1, next.pts - prev.pts);
      const frac = (score - prev.pts) / span;
      return prev.pos + (next.pos - prev.pos) * frac;
    }
  }
  return 1;
}

/**
 * Crisp 9-slice walnut-gold 2-tab modal (`depth = 986`, `424x220` centered at `x=28, y=25`)
 * presenting the seeded Weekly Challenge Arena (`arena`) alongside Mastery Stars,
 * 5 Golden 100% Codex Crowns, switchable Captain Vanity Titles, live Gamepad status,
 * and the Accessibility Suite (`prestige`).
 */
export class ArenaPrestigeModalController {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: ArenaPrestigeCallbacks;
  private root: Phaser.GameObjects.Container | null = null;
  private activeTab: ArenaTab = 'arena';
  private activeTweens: Phaser.Tweens.Tween[] = [];
  private activeTimers: Phaser.Time.TimerEvent[] = [];
  private destroyed = false;

  private readonly handleSceneShutdown = (): void => {
    this.clearRoot();
  };

  private readonly handleEscKey = (): void => {
    if (!this.root || this.destroyed) return;
    sound.unlock();
    sound.uiClick();
    this.close();
  };

  constructor(scene: Phaser.Scene, callbacks: ArenaPrestigeCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneShutdown);
    this.scene.events.once(Phaser.Scenes.Events.DESTROY, this.handleSceneShutdown);
  }

  open(tab?: ArenaTab): void {
    if (this.destroyed || !this.scene.sys.isActive()) return;
    const wasOpen = this.root !== null;
    if (tab !== undefined) {
      this.activeTab = tab;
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
  }

  toggle(tab?: ArenaTab): void {
    if (this.isOpen() && (tab === undefined || tab === this.activeTab)) {
      this.close();
    } else {
      this.open(tab);
    }
  }

  refresh(): void {
    if (!this.root || this.destroyed || !this.scene.sys.isActive()) return;
    this.render();
  }

  isOpen(): boolean {
    return this.root !== null;
  }

  getActiveTab(): ArenaTab {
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
    this.scene.input?.keyboard?.off('keydown-ESC', this.handleEscKey);
    for (const tm of this.activeTimers) {
      tm.remove(false);
    }
    this.activeTimers = [];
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

  private isHighContrast(): boolean {
    return Boolean(store.state.settings.highContrast);
  }

  private isReducedMotion(): boolean {
    return Boolean(store.state.settings.reducedMotion);
  }

  private render(): void {
    this.clearRoot();
    const s = this.scene;
    const lang = store.state.settings.lang;
    const hiContrast = this.isHighContrast();
    const root = s.add.container(0, 0).setDepth(MODAL_DEPTH).setScrollFactor(0);
    this.root = root;

    s.input?.keyboard?.on('keydown-ESC', this.handleEscKey);

    // Full-screen dark veil; outside tap cleanly dismisses modal
    let veilPressed = false;
    const veil = s.add
      .rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0c0810, hiContrast ? 0.78 : 0.64)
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

    // Panel click blocker so taps inside never fall through to veil/world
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
    shadowG.fillStyle(0x09050e, 0.56);
    shadowG.fillRect(PANEL_X + 3, PANEL_Y + 3, PANEL_W, PANEL_H);
    root.add(shadowG);

    // Main 9-slice walnut-gold panel frame (with Canvas drawWoodPanel fallback)
    if (s.textures.exists('ui_frames') && s.game.renderer.type === Phaser.WEBGL) {
      root.add(makeNineSlicePanel(s, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 0));
    } else {
      const fb = s.add.graphics();
      drawWoodPanel(
        fb,
        PANEL_X,
        PANEL_Y,
        PANEL_W,
        PANEL_H,
        hiContrast ? 0x1b121c : 0x2f2027,
        hiContrast ? 0xffe066 : 0xb58342,
        0.99,
      );
      root.add(fb);
    }

    // Crisp walnut-gold inner brass trim & recessed header ribbon
    const chromeG = s.add.graphics();
    if (hiContrast) {
      chromeG.lineStyle(1, 0xffe266, 0.92);
      chromeG.strokeRect(PANEL_X + 4, PANEL_Y + 4, PANEL_W - 8, PANEL_H - 8);
      chromeG.fillStyle(0x18101b, 0.96);
      chromeG.fillRect(PANEL_X + 6, PANEL_Y + 29, PANEL_W - 12, PANEL_H - 35);
    } else {
      chromeG.lineStyle(1, 0xf5c242, 0.24);
      chromeG.strokeRect(PANEL_X + 5, PANEL_Y + 5, PANEL_W - 10, PANEL_H - 10);
    }
    // Header ribbon
    chromeG.fillStyle(hiContrast ? 0x2c1c26 : 0x452b2a, 0.96);
    chromeG.fillRect(PANEL_X + 5, PANEL_Y + 5, PANEL_W - 10, 22);
    chromeG.fillStyle(0xf5c242, hiContrast ? 0.5 : 0.28);
    chromeG.fillRect(PANEL_X + 6, PANEL_Y + 5, PANEL_W - 12, 1);
    chromeG.fillStyle(0x1c1420, 1);
    chromeG.fillRect(PANEL_X + 5, PANEL_Y + 27, PANEL_W - 10, 1);
    chromeG.fillStyle(0xf5c242, hiContrast ? 0.7 : 0.42);
    chromeG.fillRect(PANEL_X + 6, PANEL_Y + 28, PANEL_W - 12, 1);
    // Tiny corner gold rivets
    chromeG.fillStyle(0xffe066, 1);
    chromeG.fillRect(PANEL_X + 7, PANEL_Y + 7, 1, 1);
    chromeG.fillRect(PANEL_X + PANEL_W - 8, PANEL_Y + 7, 1, 1);
    chromeG.fillRect(PANEL_X + 7, PANEL_Y + PANEL_H - 8, 1, 1);
    chromeG.fillRect(PANEL_X + PANEL_W - 8, PANEL_Y + PANEL_H - 8, 1, 1);
    root.add(chromeG);

    const weekKey = getIsoWeekKey();
    const spec = getWeeklyChallenge(weekKey);
    const prestigeSummary = computePrestigeSummary(store.state);

    this.renderHeader(root, lang, prestigeSummary.totalStars, prestigeSummary.crowns.totalCrowns);

    if (this.activeTab === 'arena') {
      this.renderArenaTab(root, lang, spec);
    } else {
      this.renderPrestigeTab(root, lang, prestigeSummary);
    }

    // Notify host AFTER all children are mounted so camera ignore filters include everything
    this.callbacks.onMount?.(root);
  }

  private renderHeader(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    totalStars: number,
    totalCrowns: number,
  ): void {
    const s = this.scene;
    const hy = PANEL_Y + 16; // 41
    const hiContrast = this.isHighContrast();

    // Subtle concentric round golden aura behind left trophy emblem (no fillRect halos)
    const emblemG = s.add.graphics();
    emblemG.fillStyle(0xf5c242, 0.14);
    emblemG.fillCircle(PANEL_X + 19, hy, 9);
    emblemG.fillStyle(0xffe066, 0.18);
    emblemG.fillCircle(PANEL_X + 19, hy, 6);
    root.add(emblemG);

    if (s.textures.exists('icons')) {
      const iconFrame = this.activeTab === 'arena' ? 3 : 6;
      root.add(s.add.image(PANEL_X + 19, hy, 'icons', iconFrame).setScale(0.9));
    } else {
      root.add(
        makePixelText(s, PANEL_X + 19, hy - 1, '★', {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe466',
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );
    }

    const tabSpecs: readonly {
      id: ArenaTab;
      label: string;
      w: number;
      x: number;
      activeFill: number;
      activeHover: number;
    }[] = [
      {
        id: 'arena',
        label: t(lang, 'arenaTitle'),
        w: 114,
        x: PANEL_X + 91, // 62..176
        activeFill: 0x8a5418,
        activeHover: 0xa66720,
      },
      {
        id: 'prestige',
        label: t(lang, 'prestigeBtn'),
        w: 96,
        x: PANEL_X + 200, // 180..276
        activeFill: 0x5f3873,
        activeHover: 0x7a4a94,
      },
    ];

    const accentG = s.add.graphics();
    for (const tb of tabSpecs) {
      const active = tb.id === this.activeTab;
      root.add(
        makeWoodButton(s, {
          x: tb.x,
          y: hy,
          w: tb.w,
          h: 18,
          label: tb.label,
          fontSize: 8,
          fillHex: active ? tb.activeFill : 0x472f2c,
          hoverHex: active ? tb.activeHover : 0x634139,
          borderHex: active ? 0xffd54a : hiContrast ? 0xb58a5b : 0x8c5a37,
          textColor: active ? '#fff9e0' : '#dfd0ba',
          onClick: () => {
            if (this.activeTab === tb.id) return;
            this.activeTab = tb.id;
            this.render();
          },
        }),
      );
      if (active) {
        accentG.fillStyle(0xffd54a, 1);
        accentG.fillRect(Math.round(tb.x - tb.w / 2 + 4), PANEL_Y + 26, tb.w - 8, 2);
      }
    }
    root.add(accentG);

    // Compact star / crown counter pill between tabs and coin badge (`x = 282..344`)
    const metaCX = PANEL_X + 285; // 313
    const metaW = 60;
    const metaLabel = this.activeTab === 'arena' ? `★ ${store.state.weeklyArena.totalMedals}` : `★ ${totalStars} • ${totalCrowns}/5`;
    const metaColor = this.activeTab === 'arena' ? '#ffe082' : '#ffe885';
    const metaG = s.add.graphics();
    metaG.fillStyle(0x1c1420, 1);
    metaG.fillRect(metaCX - metaW / 2, hy - 7, metaW, 14);
    metaG.fillStyle(hiContrast ? 0xd9a84e : 0x6e4a34, 1);
    metaG.fillRect(metaCX - metaW / 2 + 1, hy - 6, metaW - 2, 12);
    metaG.fillStyle(0x231620, 1);
    metaG.fillRect(metaCX - metaW / 2 + 2, hy - 5, metaW - 4, 10);
    root.add(metaG);

    root.add(
      clampPixelText(
        makePixelText(s, metaCX, hy - 1, metaLabel, {
          font: 'pixel_sm_outline',
          size: 13,
          color: metaColor,
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        metaW - 8,
      ),
    );

    // Live gold coin pill (`x = 350..422`)
    const coinPillW = 72;
    const coinPillX = PANEL_X + PANEL_W - 30 - coinPillW;
    const coinPillY = hy - 8;
    const coinG = s.add.graphics();
    coinG.fillStyle(0x1c1420, 1);
    coinG.fillRect(coinPillX, coinPillY, coinPillW, 16);
    coinG.fillStyle(hiContrast ? 0xffe066 : 0x946334, 1);
    coinG.fillRect(coinPillX + 1, coinPillY + 1, coinPillW - 2, 14);
    coinG.fillStyle(0x24161e, 1);
    coinG.fillRect(coinPillX + 2, coinPillY + 2, coinPillW - 4, 12);
    root.add(coinG);

    if (s.textures.exists('icons')) {
      root.add(s.add.image(coinPillX + 9, hy, 'icons', 0).setScale(0.75));
    }
    root.add(
      clampPixelText(
        makePixelText(s, coinPillX + coinPillW - 5, hy - 1, `${store.state.coins}g`, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffd54a',
          originX: 1,
          originY: 0.5,
          letterSpacing: 0,
        }),
        coinPillW - 20,
      ),
    );

    // Strict ASCII 'X' close button (`x = 426..446`)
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
        borderHex: hiContrast ? 0xffc7b5 : 0xd6967a,
        textColor: '#fff5e6',
        onClick: () => this.close(),
      }),
    );
  }

  private renderArenaTab(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    spec: WeeklyChallengeSpec,
  ): void {
    const s = this.scene;
    const hiContrast = this.isHighContrast();
    const arenaState = store.state.weeklyArena;
    const weekRow = arenaState.bestByWeek[spec.weekKey];
    const bestScore = weekRow?.score ?? 0;
    const bestMedal: ArenaMedal = weekRow?.medal ?? 'none';
    const claimed = weekRow?.claimed ?? false;

    // 1. Cup Banner (`y = 56..102`, `h = 46`)
    const banY = PANEL_Y + 31; // 56
    const banH = 46;
    const banG = s.add.graphics();
    // Subtle drop shadow
    banG.fillStyle(0x100914, 0.48);
    banG.fillRect(INNER_X + 1, banY + 1, INNER_W, banH);
    // Outer ink frame + golden walnut bevel
    banG.fillStyle(0x1c1420, 1);
    banG.fillRect(INNER_X, banY, INNER_W, banH);
    banG.fillStyle(hiContrast ? 0xffe466 : 0xd49c3d, 1);
    banG.fillRect(INNER_X + 1, banY + 1, INNER_W - 2, banH - 2);
    banG.fillStyle(hiContrast ? 0x170f1d : 0x2a1a29, 1);
    banG.fillRect(INNER_X + 2, banY + 2, INNER_W - 4, banH - 4);
    // Subtle top warm bevel highlight line
    banG.fillStyle(0xffe8a3, 0.22);
    banG.fillRect(INNER_X + 2, banY + 2, INNER_W - 4, 1);
    // Corner gold studs
    banG.fillStyle(0xffe466, 1);
    banG.fillRect(INNER_X + 4, banY + 4, 1, 1);
    banG.fillRect(INNER_X + 4, banY + banH - 5, 1, 1);
    banG.fillRect(INNER_X + INNER_W - 5, banY + 4, 1, 1);
    banG.fillRect(INNER_X + INNER_W - 5, banY + banH - 5, 1, 1);

    // Left circular sunset cup medallion (concentric fillCircle / strokeCircle only)
    const medCX = INNER_X + 23; // 63
    const medCY = banY + 23; // 79
    banG.fillStyle(0xf59e3d, 0.14);
    banG.fillCircle(medCX, medCY, 17);
    banG.fillStyle(0xf5c242, 0.2);
    banG.fillCircle(medCX, medCY, 13);
    banG.fillStyle(0x472924, 1);
    banG.fillCircle(medCX, medCY, 11);
    banG.lineStyle(1, 0xffd54a, 0.9);
    banG.strokeCircle(medCX, medCY, 11);
    root.add(banG);

    if (s.textures.exists('icons')) {
      root.add(s.add.image(medCX, medCY, 'icons', 6).setScale(1.0));
    } else {
      root.add(
        makePixelText(s, medCX, medCY - 1, '★', {
          font: 'pixel_lg_outline',
          size: 16,
          color: '#ffe466',
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );
    }

    // Top chip row inside banner (`y = 63..76`, center `69`)
    const chipY = banY + 7; // 63
    const chipH = 13;
    const chipCY = chipY + 6; // 69

    // Chip A: ISO week key (`2026-W49`)
    this.drawChipPill(root, INNER_X + 44, chipY, 48, chipH, 0x4c301c, 0xe0a642);
    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 44 + 24, chipCY, spec.weekKey, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffebb0',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        44,
      ),
    );

    // Chip B: Target biome (`CH.X • Biome Name`)
    const biomeLabel = `CH.${spec.chapter} • ${getChapterName(spec.chapter, lang)}`;
    this.drawChipPill(root, INNER_X + 95, chipY, 134, chipH, 0x1f3542, 0x6ec3d9);
    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 95 + 67, chipCY, biomeLabel, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#b5f1ff',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        128,
      ),
    );

    // Chip C: Combined score multiplier (`x1.55 SCORE`)
    const multWord = lang === 'vi' ? 'ĐIỂM' : 'SCORE';
    const multLabel = `x${spec.totalScoreMult.toFixed(2)} ${multWord}`;
    this.drawChipPill(root, INNER_X + 232, chipY, 64, chipH, 0x1e4733, 0x6ee7a8);
    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 232 + 32, chipCY, multLabel, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#c4ffe0',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        58,
      ),
    );

    // Cup Title (native 16px `pixel_lg_outline`, EN/VI)
    const cupTitle = lang === 'vi' ? spec.titleVi : spec.title;
    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 46, banY + 32, cupTitle, {
          font: 'pixel_lg_outline',
          size: 16,
          color: '#ffe88a',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        250,
      ),
    );

    // Right-side Best Weekly Score & Medal Badge card (`x = 342..434`, `w = 92, h = 36`)
    const bestX = INNER_X + INNER_W - 98; // 342
    const bestY = banY + 5; // 61
    const bestW = 92;
    const bestH = 36;
    const bestCX = bestX + bestW / 2; // 388
    const bestStyle = MEDAL_STYLES.find((m) => m.tier === bestMedal);

    const bestG = s.add.graphics();
    bestG.fillStyle(0x1c1420, 1);
    bestG.fillRect(bestX, bestY, bestW, bestH);
    bestG.fillStyle(bestStyle ? bestStyle.borderHex : 0x69576d, 1);
    bestG.fillRect(bestX + 1, bestY + 1, bestW - 2, bestH - 2);
    bestG.fillStyle(0x1d1321, 1);
    bestG.fillRect(bestX + 2, bestY + 2, bestW - 4, bestH - 4);
    root.add(bestG);

    const bestPrefix = lang === 'vi' ? 'KỶ LỤC' : 'BEST';
    root.add(
      clampPixelText(
        makePixelText(s, bestCX, bestY + 9, `${bestPrefix}: ${bestScore}`, {
          font: 'pixel_sm_outline',
          size: 13,
          color: bestScore > 0 ? '#ffe878' : '#b8a9b8',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        bestW - 8,
      ),
    );

    // Medal badge pill inside right box
    const badgeW = 80;
    const badgeH = 14;
    const badgeX = bestCX - badgeW / 2;
    const badgeY = bestY + 18;
    this.drawChipPill(
      root,
      badgeX,
      badgeY,
      badgeW,
      badgeH,
      bestStyle ? bestStyle.fillHex : 0x261f2b,
      bestStyle ? bestStyle.borderHex : 0x5c4f63,
    );
    const badgeText = bestStyle
      ? `★ ${lang === 'vi' ? bestStyle.labelVi : bestStyle.labelEn}`
      : lang === 'vi'
        ? 'CHƯA HẠNG'
        : 'UNRANKED';
    root.add(
      clampPixelText(
        makePixelText(s, bestCX, badgeY + 6, badgeText, {
          font: 'pixel_sm_outline',
          size: 13,
          color: bestStyle ? bestStyle.textColor : '#998ca1',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        badgeW - 8,
      ),
    );

    // 2. Modifier Card Row (`y = 106..162`)
    const modHdrY = banY + banH + 9; // 111
    const modCount = spec.modifiers.length;
    const modHdrLabel =
      lang === 'vi'
        ? `⚡ HIỆU ỨNG TUẦN (${modCount})`
        : `⚡ CUP MODIFIERS (${modCount})`;
    const modHdrTxt = makePixelText(s, INNER_X + 2, modHdrY, modHdrLabel, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffdf85',
      originX: 0,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(modHdrTxt);

    const ruleStartX = Math.round(INNER_X + 8 + modHdrTxt.getTextBounds(false).local.width);
    const ruleRightLabel =
      lang === 'vi'
        ? `NHÂN TỔNG: x${spec.totalScoreMult.toFixed(2)}`
        : `COMBINED: x${spec.totalScoreMult.toFixed(2)}`;
    const ruleRightTxt = makePixelText(s, INNER_X + INNER_W - 2, modHdrY, ruleRightLabel, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#9bf5c4',
      originX: 1,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(ruleRightTxt);
    const ruleEndX = Math.round(INNER_X + INNER_W - 8 - ruleRightTxt.getTextBounds(false).local.width);
    if (ruleEndX > ruleStartX + 8) {
      const ruleG = s.add.graphics();
      ruleG.fillStyle(0xb58342, hiContrast ? 0.7 : 0.42);
      ruleG.fillRect(ruleStartX, modHdrY, ruleEndX - ruleStartX, 1);
      root.add(ruleG);
    }

    const modY = PANEL_Y + 93; // 118
    const modH = 44; // 118..162
    if (modCount > 0) {
      const gap = modCount === 2 ? 8 : 5;
      const cardW =
        modCount === 3 ? 130 : Math.floor((INNER_W - gap * Math.max(0, modCount - 1)) / modCount);
      spec.modifiers.forEach((mod, idx) => {
        const cx = INNER_X + idx * (cardW + gap);
        this.renderModifierCard(root, lang, cx, modY, cardW, modH, mod);
      });
    }

    // 3. Medal Reward Track (`y = 167..205`, `h = 38`)
    const trackY = PANEL_Y + 142; // 167
    const trackH = 38;
    const trackG = s.add.graphics();
    trackG.fillStyle(0x1c1420, 1);
    trackG.fillRect(INNER_X, trackY, INNER_W, trackH);
    trackG.fillStyle(hiContrast ? 0xe0b458 : 0x7d5536, 1);
    trackG.fillRect(INNER_X + 1, trackY + 1, INNER_W - 2, trackH - 2);
    trackG.fillStyle(hiContrast ? 0x150e19 : 0x221621, 1);
    trackG.fillRect(INNER_X + 2, trackY + 2, INNER_W - 4, trackH - 4);
    root.add(trackG);

    const mChipW = 92;
    const mChipH = 27;
    const mGap = 6;
    const mStartX = INNER_X + 7; // 47 (4*92 + 3*6 = 386 -> 47..433)
    const mChipY = trackY + 3; // 170

    MEDAL_STYLES.forEach((ms, idx) => {
      const mx = mStartX + idx * (mChipW + mGap);
      const mCX = mx + mChipW / 2;
      const pts = spec.thresholds[ms.tier];
      const reward = MEDAL_REWARDS[ms.tier];
      const achieved = MEDAL_RANK[bestMedal] >= MEDAL_RANK[ms.tier] || bestScore >= pts;

      const mg = s.add.graphics();
      mg.fillStyle(0x140d18, 1);
      mg.fillRect(mx, mChipY, mChipW, mChipH);
      mg.fillStyle(achieved ? ms.borderHex : hiContrast ? 0x8a7d91 : ms.dimBorderHex, 1);
      mg.fillRect(mx + 1, mChipY + 1, mChipW - 2, mChipH - 2);
      mg.fillStyle(achieved ? ms.fillHex : 0x1d1622, 1);
      mg.fillRect(mx + 2, mChipY + 2, mChipW - 4, mChipH - 4);
      if (achieved) {
        mg.fillStyle(0xfff5c2, 0.3);
        mg.fillRect(mx + 2, mChipY + 2, mChipW - 4, 1);
        // Subtle circular crown shimmer dot at top-left
        mg.fillStyle(ms.borderHex, 0.25);
        mg.fillCircle(mx + 8, mChipY + 8, 4);
      }
      root.add(mg);

      const tierName = lang === 'vi' ? ms.labelVi : ms.labelEn;
      const topLabel = `${achieved ? '✓' : '★'} ${tierName}`;
      root.add(
        clampPixelText(
          makePixelText(s, mCX, mChipY + 8, topLabel, {
            font: 'pixel_sm_outline',
            size: 13,
            color: achieved ? ms.textColor : ms.dimTextColor,
            originX: 0.5,
            originY: 0.5,
            align: 'center',
            letterSpacing: 0,
          }),
          mChipW - 8,
        ),
      );

      const botLabel = `${pts} • +${reward}g`;
      root.add(
        clampPixelText(
          makePixelText(s, mCX, mChipY + 19, botLabel, {
            font: 'pixel_sm_outline',
            size: 13,
            color: achieved ? (claimed ? '#b0f7c4' : '#ffe878') : '#d4b878',
            originX: 0.5,
            originY: 0.5,
            align: 'center',
            letterSpacing: 0,
          }),
          mChipW - 8,
        ),
      );
    });

    // Piecewise medal progress rail underneath the 4 chips
    const railW = 386;
    const railX = mStartX;
    const railY = trackY + 32; // 199
    const ratio = computeMedalTrackRatio(bestScore, spec.thresholds);
    const fillW = Math.round(railW * ratio);
    const railG = s.add.graphics();
    railG.fillStyle(0x140d17, 1);
    railG.fillRect(railX, railY, railW, 3);
    if (fillW > 0) {
      railG.fillStyle(0xf5c242, 1);
      railG.fillRect(railX, railY, fillW, 3);
      railG.fillStyle(0xfff4b0, 0.7);
      railG.fillRect(railX, railY, fillW, 1);
    }
    // Diagonal notch stripes when pattern-bar colorblind mode is active
    if (store.state.settings.colorblindBar && fillW >= 6) {
      railG.fillStyle(0x3a2410, 0.75);
      for (let sx = railX + 4; sx < railX + fillW - 1; sx += 6) {
        railG.fillRect(sx, railY, 2, 3);
      }
    }
    for (let i = 0; i < MEDAL_STYLES.length; i++) {
      const tickX = mStartX + i * (mChipW + mGap) + Math.floor(mChipW / 2);
      const pts = spec.thresholds[MEDAL_STYLES[i].tier];
      const hit = bestScore >= pts || MEDAL_RANK[bestMedal] >= MEDAL_RANK[MEDAL_STYLES[i].tier];
      railG.fillStyle(hit ? 0xfff5a8 : 0x6e5b6e, 1);
      railG.fillRect(tickX, railY, 2, 3);
    }
    root.add(railG);

    // 4. Bottom Career Readout + Golden `PLAY CUP ▶` button (`y = 211..235`, `h = 24`)
    const botY = PANEL_Y + 186; // 211
    const botH = 24;
    const botCY = botY + botH / 2; // 223
    const careerW = 254;

    const careerG = s.add.graphics();
    careerG.fillStyle(0x1c1420, 1);
    careerG.fillRect(INNER_X, botY, careerW, botH);
    careerG.fillStyle(hiContrast ? 0xd9a84e : 0x734d32, 1);
    careerG.fillRect(INNER_X + 1, botY + 1, careerW - 2, botH - 2);
    careerG.fillStyle(0x21151f, 1);
    careerG.fillRect(INNER_X + 2, botY + 2, careerW - 4, botH - 4);
    careerG.fillStyle(0xffd54a, 0.9);
    careerG.fillRect(INNER_X + 5, botY + 5, 2, botH - 10);
    root.add(careerG);

    const careerLabel =
      lang === 'vi'
        ? `H.CHƯƠNG: ${arenaState.totalMedals} • V.MIỆN: ${arenaState.crownCount} • LƯỢT: ${arenaState.runsCompleted}`
        : `MEDALS: ${arenaState.totalMedals} • CROWNS: ${arenaState.crownCount} • RUNS: ${arenaState.runsCompleted}`;
    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 12, botCY - 1, careerLabel, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#f2e4cc',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        careerW - 18,
      ),
    );

    // Prominent golden PLAY CUP ▶ button (`x = 300..440`, center `370`)
    const playW = 140;
    const playCX = INNER_X + INNER_W - playW / 2; // 370
    const playBtn = makeWoodButton(s, {
      x: playCX,
      y: botCY,
      w: playW,
      h: botH,
      label: t(lang, 'arenaLaunch'),
      fontSize: 12, // triggers native 16px pixel_lg_outline
      fillHex: 0xb87814,
      hoverHex: 0xd9931c,
      borderHex: 0xffe875,
      textColor: '#fffbe6',
      onClick: () => {
        sound.coin();
        this.close();
        this.callbacks.onLaunchWeekly(spec);
      },
    });
    // Tiny decorative gold rivets inside Play button
    const rivetG = s.add.graphics();
    rivetG.fillStyle(0xfff6b8, 0.9);
    rivetG.fillRect(-playW / 2 + 4, -botH / 2 + 4, 2, 2);
    rivetG.fillRect(playW / 2 - 6, -botH / 2 + 4, 2, 2);
    rivetG.fillRect(-playW / 2 + 4, botH / 2 - 6, 2, 2);
    rivetG.fillRect(playW / 2 - 6, botH / 2 - 6, 2, 2);
    playBtn.addAt(rivetG, Math.max(0, playBtn.length - 1));
    root.add(playBtn);
  }

  private renderModifierCard(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    x: number,
    y: number,
    w: number,
    h: number,
    mod: ArenaModifierDef,
  ): void {
    const s = this.scene;
    const hiContrast = this.isHighContrast();

    const g = s.add.graphics();
    // Drop shadow
    g.fillStyle(0x100914, 0.45);
    g.fillRect(x + 1, y + 1, w, h);
    // Dark ink outer outline
    g.fillStyle(0x1c1420, 1);
    g.fillRect(x, y, w, h);
    // Colored accent border
    g.fillStyle(mod.accentHex, hiContrast ? 1 : 0.85);
    g.fillRect(x + 1, y + 1, w - 2, h - 2);
    // Recessed dark interior
    g.fillStyle(hiContrast ? 0x160f1d : 0x241826, 1);
    g.fillRect(x + 2, y + 2, w - 4, h - 4);
    // Left vertical colored accent bar
    g.fillStyle(mod.accentHex, 1);
    g.fillRect(x + 2, y + 2, 3, h - 4);
    // Soft concentric circular accent ornament behind header (no fillRect halos)
    g.fillStyle(mod.accentHex, 0.1);
    g.fillCircle(x + 12, y + 10, 8);
    // Crisp divider hairline between title and description
    g.fillStyle(mod.accentHex, hiContrast ? 0.55 : 0.3);
    g.fillRect(x + 6, y + 17, w - 10, 1);
    root.add(g);

    // `x1.XX` score multiplier chip at top-right
    const chipW = 27;
    const chipH = 12;
    const chipX = x + w - 4 - chipW;
    const chipY = y + 3;
    this.drawChipPill(root, chipX, chipY, chipW, chipH, 0x18101c, mod.accentHex);
    root.add(
      clampPixelText(
        makePixelText(s, chipX + Math.floor(chipW / 2), chipY + 5, `x${mod.scoreMult.toFixed(2)}`, {
          font: 'pixel_sm_outline',
          size: 13,
          color: hexToCss(mod.accentHex),
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        chipW - 4,
      ),
    );

    // Modifier name (EN/VI)
    const modName = lang === 'vi' ? mod.nameVi : mod.name;
    root.add(
      clampPixelText(
        makePixelText(s, x + 7, y + 9, modName, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#fff6e0',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        w - chipW - 13,
      ),
    );

    // Short wrapped description (EN/VI, strictly clamped to 2 lines)
    const modDesc = lang === 'vi' ? mod.descVi : mod.desc;
    const descBt = makePixelText(s, x + 8, y + 20, modDesc, {
      font: 'pixel_sm_outline',
      size: 13,
      color: hiContrast ? '#f5ead6' : '#d9cbb8',
      originX: 0,
      originY: 0,
      maxWidth: w - 13,
      letterSpacing: 0,
      lineSpacing: -2,
    });
    clampWrappedText(descBt, 26);
    root.add(descBt);
  }

  private renderPrestigeTab(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    summary: ReturnType<typeof computePrestigeSummary>,
  ): void {
    const s = this.scene;
    const hiContrast = this.isHighContrast();
    const st = store.state;

    // 1. Top Mastery Star Summary Banner (`y = 56..86`, `h = 30`)
    const banY = PANEL_Y + 31; // 56
    const banH = 30;
    const banCY = banY + banH / 2; // 71
    const banG = s.add.graphics();
    banG.fillStyle(0x100914, 0.45);
    banG.fillRect(INNER_X + 1, banY + 1, INNER_W, banH);
    banG.fillStyle(0x1c1420, 1);
    banG.fillRect(INNER_X, banY, INNER_W, banH);
    banG.fillStyle(hiContrast ? 0xffe466 : 0xd4a042, 1);
    banG.fillRect(INNER_X + 1, banY + 1, INNER_W - 2, banH - 2);
    banG.fillStyle(hiContrast ? 0x160f1e : 0x281a2e, 1);
    banG.fillRect(INNER_X + 2, banY + 2, INNER_W - 4, banH - 4);
    banG.fillStyle(0xffe8a3, 0.22);
    banG.fillRect(INNER_X + 2, banY + 2, INNER_W - 4, 1);
    // Concentric round star medallion on left (no fillRect halos)
    banG.fillStyle(0xf5c242, 0.16);
    banG.fillCircle(INNER_X + 17, banCY, 11);
    banG.fillStyle(0xffe466, 0.24);
    banG.fillCircle(INNER_X + 17, banCY, 7);
    root.add(banG);

    root.add(
      makePixelText(s, INNER_X + 17, banCY - 1, '★', {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe466',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    const starText =
      lang === 'vi'
        ? `★ TỔNG SAO: ${summary.totalStars}`
        : `★ TOTAL STARS: ${summary.totalStars}`;
    const starTierPips = formatStars(Math.min(5, Math.floor(summary.totalStars / 4)));
    const fullStarLine = starTierPips ? `${starText}  ${starTierPips}` : starText;
    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 33, banY + 9, fullStarLine, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe466',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        266,
      ),
    );

    const titlePrefixStr = lang === 'vi' ? 'DANH HIỆU: ' : 'ACTIVE TITLE: ';
    const titlePrefix = makePixelText(s, INNER_X + 33, banY + 21, titlePrefixStr, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#c9bca8',
      originX: 0,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(titlePrefix);

    const activeTitleName =
      lang === 'vi' ? summary.activeTitle.nameVi : summary.activeTitle.name;
    const prefixW = Math.ceil(titlePrefix.getTextBounds(false).local.width);
    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 33 + prefixW, banY + 21, activeTitleName, {
          font: 'pixel_sm_outline',
          size: 13,
          color: summary.activeTitle.colorHex,
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        Math.max(40, 266 - prefixW),
      ),
    );

    // Compact live Gamepad Status pill (`PAD: READY` vs `PAD: NONE`)
    const padW = 88;
    const padH = 18;
    const padX = INNER_X + INNER_W - 6 - padW; // 346
    const padY = banCY - padH / 2; // 62
    const padG = s.add.graphics();
    const padTxt = makePixelText(s, padX + 16, banCY - 1, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#b8aebf',
      originX: 0,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(padG);
    root.add(padTxt);

    let lastConnected: boolean | null = null;
    const syncPadPill = (connected: boolean) => {
      if (lastConnected === connected) return;
      lastConnected = connected;
      padG.clear();
      padG.fillStyle(0x140d18, 1);
      padG.fillRect(padX, padY, padW, padH);
      padG.fillStyle(connected ? 0x5be39d : hiContrast ? 0x998aa3 : 0x675b70, 1);
      padG.fillRect(padX + 1, padY + 1, padW - 2, padH - 2);
      padG.fillStyle(connected ? 0x1b3d2e : 0x221b28, 1);
      padG.fillRect(padX + 2, padY + 2, padW - 4, padH - 4);
      // Concentric LED status dot
      padG.fillStyle(connected ? 0x5be39d : 0x7d7287, connected ? 0.3 : 0.16);
      padG.fillCircle(padX + 9, banCY, 4);
      padG.fillStyle(connected ? 0x78ffba : 0x8d8196, 1);
      padG.fillCircle(padX + 9, banCY, 2);

      const lbl = connected
        ? lang === 'vi'
          ? 'PAD: SẴN'
          : 'PAD: READY'
        : lang === 'vi'
          ? 'PAD: KHÔNG'
          : 'PAD: NONE';
      padTxt.setText(lbl);
      padTxt.setTint(cssColorToHex(connected ? '#c2ffe0' : '#bdb2c4'));
      clampPixelText(padTxt, padW - 20);
    };

    syncPadPill(gamepadPoller.poll().connected);
    const padTimer = s.time.addEvent({
      delay: 600,
      loop: true,
      callback: () => {
        if (!padG.active || !padTxt.active) return;
        syncPadPill(gamepadPoller.poll().connected);
      },
    });
    this.activeTimers.push(padTimer);

    // 2. 5 Golden 100% Codex Crowns Row (`y = 90..131`)
    const crownHdrY = PANEL_Y + 69; // 94
    const crownHdrLabel =
      lang === 'vi'
        ? `★ VƯƠNG MIỆN 100% (${summary.crowns.totalCrowns}/5)`
        : `★ 100% CODEX CROWNS (${summary.crowns.totalCrowns}/5)`;
    const crownHdrTxt = makePixelText(s, INNER_X + 2, crownHdrY, crownHdrLabel, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe08a',
      originX: 0,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(crownHdrTxt);

    const crownSubTxt = makePixelText(s, INNER_X + INNER_W - 2, crownHdrY, t(lang, 'prestigeTitle'), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#b8a8c4',
      originX: 1,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(crownSubTxt);

    const cRuleL = Math.round(INNER_X + 8 + crownHdrTxt.getTextBounds(false).local.width);
    const cRuleR = Math.round(INNER_X + INNER_W - 8 - crownSubTxt.getTextBounds(false).local.width);
    if (cRuleR > cRuleL + 8) {
      const crG = s.add.graphics();
      crG.fillStyle(0xb58342, hiContrast ? 0.7 : 0.38);
      crG.fillRect(cRuleL, crownHdrY, cRuleR - cRuleL, 1);
      root.add(crG);
    }

    const fishCount = Object.keys(st.fishDex).length;
    const ownedGear =
      st.ownedHats.filter((h) => h !== 'none').length +
      st.ownedWeapons.filter((w) => w !== 'none').length;
    const totalGear =
      HATS.filter((h) => h.id !== 'none').length + WEAPONS.filter((w) => w.id !== 'none').length;
    const decorCount = st.ownedDecor.length;
    const clearedCount = new Set(st.clearedStages).size;
    const relicCount = st.cavern?.foundRelics.length ?? 0;

    const crownCards: readonly {
      labelEn: string;
      labelVi: string;
      crowned: boolean;
      cur: number;
      max: number;
    }[] = [
      {
        labelEn: 'FISHDEX',
        labelVi: 'SỔ CÁ',
        crowned: summary.crowns.fishdex,
        cur: fishCount,
        max: FISH_CATALOG.length,
      },
      {
        labelEn: 'WARDROBE',
        labelVi: 'TỦ ĐỒ',
        crowned: summary.crowns.wardrobe,
        cur: ownedGear,
        max: totalGear,
      },
      {
        labelEn: 'DECOR',
        labelVi: 'TRANG TRÍ',
        crowned: summary.crowns.decor,
        cur: decorCount,
        max: DECOR_CATALOG.length,
      },
      {
        labelEn: 'CAMPAIGN',
        labelVi: 'CHIẾN DỊCH',
        crowned: summary.crowns.campaign,
        cur: clearedCount,
        max: STAGES.length,
      },
      {
        labelEn: 'RELICS',
        labelVi: 'CỔ VẬT',
        crowned: summary.crowns.relics,
        cur: relicCount,
        max: RELIC_CATALOG.length,
      },
    ];

    const cCardY = PANEL_Y + 76; // 101
    const cCardW = 76;
    const cCardH = 30;
    const cGap = 5; // 5*76 + 4*5 = 400 exact

    crownCards.forEach((cc, idx) => {
      const cx = INNER_X + idx * (cCardW + cGap);
      const centerX = cx + cCardW / 2;
      const ratio = cc.max > 0 ? Math.max(0, Math.min(1, cc.cur / cc.max)) : 0;

      const cg = s.add.graphics();
      cg.fillStyle(0x100a14, 0.45);
      cg.fillRect(cx + 1, cCardY + 1, cCardW, cCardH);
      cg.fillStyle(0x1c1420, 1);
      cg.fillRect(cx, cCardY, cCardW, cCardH);
      // Bright gold border when crowned, dim slate when in progress
      cg.fillStyle(cc.crowned ? 0xffd54a : hiContrast ? 0x798096 : 0x52586b, 1);
      cg.fillRect(cx + 1, cCardY + 1, cCardW - 2, cCardH - 2);
      cg.fillStyle(cc.crowned ? 0x4d3614 : 0x1f222d, 1);
      cg.fillRect(cx + 2, cCardY + 2, cCardW - 4, cCardH - 4);
      if (cc.crowned) {
        cg.fillStyle(0xfff6b8, 0.35);
        cg.fillRect(cx + 2, cCardY + 2, cCardW - 4, 1);
        cg.fillStyle(0xffd54a, 0.16);
        cg.fillCircle(centerX, cCardY + 14, 11);
        cg.fillStyle(0xfff2a6, 1);
        cg.fillRect(cx + 3, cCardY + 3, 1, 1);
        cg.fillRect(cx + cCardW - 4, cCardY + 3, 1, 1);
      }
      // Mini bottom progress bar
      const barW = cCardW - 10;
      const barX = cx + 5;
      const barY = cCardY + cCardH - 5;
      cg.fillStyle(0x14151c, 1);
      cg.fillRect(barX, barY, barW, 2);
      const fill = Math.round(barW * (cc.crowned ? 1 : ratio));
      if (fill > 0) {
        cg.fillStyle(cc.crowned ? 0xffe466 : 0x6e85a8, 1);
        cg.fillRect(barX, barY, fill, 2);
      }
      root.add(cg);

      const cTitle = lang === 'vi' ? cc.labelVi : cc.labelEn;
      root.add(
        clampPixelText(
          makePixelText(s, centerX, cCardY + 8, cTitle, {
            font: 'pixel_sm_outline',
            size: 13,
            color: cc.crowned ? '#fff4b8' : '#b2bacf',
            originX: 0.5,
            originY: 0.5,
            align: 'center',
            letterSpacing: 0,
          }),
          cCardW - 6,
        ),
      );

      const statusStr = cc.crowned ? '★ ✓ 100%' : `${cc.cur}/${cc.max}`;
      root.add(
        clampPixelText(
          makePixelText(s, centerX, cCardY + 18, statusStr, {
            font: 'pixel_sm_outline',
            size: 13,
            color: cc.crowned ? '#ffe466' : '#858fa8',
            originX: 0.5,
            originY: 0.5,
            align: 'center',
            letterSpacing: 0,
          }),
          cCardW - 6,
        ),
      );
    });

    // 3. 6 Switchable Captain Vanity Titles (`3x2` grid, `y = 135..206`)
    const titleHdrY = PANEL_Y + 114; // 139
    const unlockedCount = summary.unlockedTitles.length;
    const titleHdrLabel =
      lang === 'vi'
        ? `DANH HIỆU ĐỘI TRƯỞNG (${unlockedCount}/${CAPTAIN_TITLES.length})`
        : `CAPTAIN TITLES (${unlockedCount}/${CAPTAIN_TITLES.length})`;
    const titleHdrTxt = makePixelText(s, INNER_X + 2, titleHdrY, titleHdrLabel, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#f0dfc4',
      originX: 0,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(titleHdrTxt);

    const titleHint = lang === 'vi' ? 'CHẠM ĐỂ ĐỔI' : 'CLICK TO EQUIP';
    const titleHintTxt = makePixelText(s, INNER_X + INNER_W - 2, titleHdrY, titleHint, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#a89ba8',
      originX: 1,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(titleHintTxt);

    const tRuleL = Math.round(INNER_X + 8 + titleHdrTxt.getTextBounds(false).local.width);
    const tRuleR = Math.round(INNER_X + INNER_W - 8 - titleHintTxt.getTextBounds(false).local.width);
    if (tRuleR > tRuleL + 8) {
      const trG = s.add.graphics();
      trG.fillStyle(0xb58342, hiContrast ? 0.7 : 0.36);
      trG.fillRect(tRuleL, titleHdrY, tRuleR - tRuleL, 1);
      root.add(trG);
    }

    const gridY = PANEL_Y + 121; // 146
    const tCardW = 130;
    const tCardH = 28;
    const tGapX = 5; // 3*130 + 2*5 = 400 exact
    const tGapY = 4; // 2*28 + 4 = 60 -> 146..206

    CAPTAIN_TITLES.forEach((def, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const tx = INNER_X + col * (tCardW + tGapX);
      const ty = gridY + row * (tCardH + tGapY);
      const isUnlocked = summary.unlockedTitles.includes(def.id);
      const isActive = summary.activeTitle.id === def.id;
      this.renderTitleCard(root, lang, tx, ty, tCardW, tCardH, def, isUnlocked, isActive);
    });

    // 4. Bottom Accessibility Suite Strip (`y = 211..236`, `h = 25`)
    const accY = PANEL_Y + 186; // 211
    const accH = 25;
    const accCY = accY + Math.floor(accH / 2); // 223
    const accG = s.add.graphics();
    accG.fillStyle(0x1c1420, 1);
    accG.fillRect(INNER_X, accY, INNER_W, accH);
    accG.fillStyle(hiContrast ? 0xffe066 : 0x70533c, 1);
    accG.fillRect(INNER_X + 1, accY + 1, INNER_W - 2, accH - 2);
    accG.fillStyle(hiContrast ? 0x150e19 : 0x201622, 1);
    accG.fillRect(INNER_X + 2, accY + 2, INNER_W - 4, accH - 4);
    root.add(accG);

    const accLbl = lang === 'vi' ? 'HỖ TRỢ:' : 'ACCESS:';
    root.add(
      makePixelText(s, INNER_X + 7, accCY - 1, accLbl, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#e8d7be',
        originX: 0,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    const toggles: readonly { key: AccessibilityKey; label: string; enabled: boolean }[] = [
      {
        key: 'highContrast',
        label: t(lang, 'accContrast'),
        enabled: Boolean(st.settings.highContrast),
      },
      {
        key: 'reducedMotion',
        label: t(lang, 'accMotion'),
        enabled: Boolean(st.settings.reducedMotion),
      },
      {
        key: 'colorblindBar',
        label: t(lang, 'accColorblind'),
        enabled: Boolean(st.settings.colorblindBar),
      },
    ];

    const pillW = 112;
    const pillH = 19;
    const pillGap = 5;
    const pillStartX = INNER_X + 49; // 89 (3*112 + 2*5 = 346 -> 89..435)

    toggles.forEach((tg, idx) => {
      const px = pillStartX + idx * (pillW + pillGap);
      const py = accCY - Math.floor(pillH / 2);
      this.renderAccessibilityPill(root, lang, px, py, pillW, pillH, tg.key, tg.label, tg.enabled);
    });
  }

  private renderTitleCard(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    x: number,
    y: number,
    w: number,
    h: number,
    def: CaptainTitleDef,
    isUnlocked: boolean,
    isActive: boolean,
  ): void {
    const s = this.scene;
    const hiContrast = this.isHighContrast();
    const accentHex = cssColorToHex(def.colorHex);
    const g = s.add.graphics();

    const draw = (hovered: boolean) => {
      g.clear();
      g.fillStyle(0x100914, 0.42);
      g.fillRect(x + 1, y + 1, w, h);
      g.fillStyle(0x1c1420, 1);
      g.fillRect(x, y, w, h);
      const borderColor = isActive
        ? 0xffd54a
        : isUnlocked
          ? hovered
            ? accentHex
            : hiContrast
              ? 0xc49a6c
              : 0x875f42
          : hiContrast
            ? 0x625a69
            : 0x453b4a;
      const fillColor = isActive
        ? 0x3f2a3e
        : isUnlocked
          ? hovered
            ? 0x38273c
            : 0x2a1d2c
          : 0x1a141f;
      g.fillStyle(borderColor, 1);
      g.fillRect(x + 1, y + 1, w - 2, h - 2);
      g.fillStyle(fillColor, 1);
      g.fillRect(x + 2, y + 2, w - 4, h - 4);
      // Left vanity color stripe
      g.fillStyle(accentHex, isUnlocked ? 1 : 0.3);
      g.fillRect(x + 2, y + 2, 3, h - 4);
      if (isActive) {
        g.fillStyle(0xfff4b0, 0.28);
        g.fillRect(x + 2, y + 2, w - 4, 1);
      }
    };
    draw(false);
    root.add(g);

    const displayName = lang === 'vi' ? def.nameVi : def.name;
    root.add(
      clampPixelText(
        makePixelText(s, x + 8, y + 8, displayName, {
          font: 'pixel_sm_outline',
          size: 13,
          color: isUnlocked ? def.colorHex : '#7d7385',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        w - 14,
      ),
    );

    if (isActive) {
      const activeStr = lang === 'vi' ? 'ĐANG DÙNG ✓' : 'ACTIVE ✓';
      root.add(
        makePixelText(s, x + 8, y + 19, '★', {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe466',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );
      root.add(
        clampPixelText(
          makePixelText(s, x + w - 5, y + 19, activeStr, {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#ffe878',
            originX: 1,
            originY: 0.5,
            letterSpacing: 0,
          }),
          w - 22,
        ),
      );
    } else if (isUnlocked) {
      const reqText = lang === 'vi' ? SHORT_TITLE_REQS[def.id].vi : SHORT_TITLE_REQS[def.id].en;
      const equipTag = lang === 'vi' ? 'CHỌN ▶' : 'USE ▶';
      root.add(
        clampPixelText(
          makePixelText(s, x + 8, y + 19, reqText, {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#a89ba8',
            originX: 0,
            originY: 0.5,
            letterSpacing: 0,
          }),
          w - 46,
        ),
      );
      root.add(
        makePixelText(s, x + w - 5, y + 19, equipTag, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#9bf5c4',
          originX: 1,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );

      let pressed = false;
      const hit = s.add
        .rectangle(x + w / 2, y + h / 2, w, h, 0x000000, 0)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => {
        draw(true);
        sound.uiHover();
      });
      hit.on('pointerout', () => {
        pressed = false;
        draw(false);
      });
      hit.on(
        'pointerdown',
        (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
          ev.stopPropagation();
          pressed = true;
          sound.unlock();
        },
      );
      hit.on(
        'pointerup',
        (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
          ev.stopPropagation();
          if (!pressed) return;
          pressed = false;
          sound.unlock();
          sound.uiClick();
          sound.coin();
          store.setCaptainTitle(def.id);
          this.render();
          this.spawnFloatBurst(x + w / 2, y + 6, `★ ${displayName}`, def.colorHex);
        },
      );
      root.add(hit);
    } else {
      const shortReq = SHORT_TITLE_REQS[def.id];
      const reqText = lang === 'vi' ? shortReq.vi : shortReq.en;
      root.add(
        clampPixelText(
          makePixelText(s, x + 8, y + 19, reqText, {
            font: 'pixel_sm_outline',
            size: 13,
            color: hiContrast ? '#b5a8bd' : '#8f8396',
            originX: 0,
            originY: 0.5,
            letterSpacing: 0,
          }),
          w - 13,
        ),
      );
    }
  }

  private renderAccessibilityPill(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    x: number,
    y: number,
    w: number,
    h: number,
    key: AccessibilityKey,
    label: string,
    enabled: boolean,
  ): void {
    const s = this.scene;
    const hiContrast = this.isHighContrast();
    const cy = y + Math.floor(h / 2);
    const badgeW = 24;
    const badgeX = x + w - 3 - badgeW;

    const g = s.add.graphics();
    const draw = (hovered: boolean, pressed = false) => {
      const oy = pressed ? 1 : 0;
      g.clear();
      g.fillStyle(0x140d18, 1);
      g.fillRect(x, y + oy, w, h);
      const border = enabled
        ? 0x6ee7a8
        : hovered
          ? 0xb59bb0
          : hiContrast
            ? 0x998aa3
            : 0x695968;
      const fill = enabled
        ? hovered
          ? 0x2f7556
          : 0x235941
        : hovered
          ? 0x423340
          : 0x30252f;
      g.fillStyle(border, 1);
      g.fillRect(x + 1, y + 1 + oy, w - 2, h - 2);
      g.fillStyle(fill, 1);
      g.fillRect(x + 2, y + 2 + oy, w - 4, h - 4);
      g.fillStyle(0xfff4dc, enabled ? 0.22 : 0.1);
      g.fillRect(x + 2, y + 2 + oy, w - 4, 1);
      // Right mini ON/OFF status well
      g.fillStyle(enabled ? 0x133827 : 0x1c151c, 1);
      g.fillRect(badgeX, y + 3 + oy, badgeW, h - 6);
    };
    draw(false);
    root.add(g);

    root.add(
      clampPixelText(
        makePixelText(s, x + 5, cy - 1, label, {
          font: 'pixel_sm_outline',
          size: 13,
          color: enabled ? '#f0fff6' : '#cfc2cc',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        w - badgeW - 10,
      ),
    );

    const stateLabel = enabled ? t(lang, 'on') : t(lang, 'off');
    root.add(
      clampPixelText(
        makePixelText(s, badgeX + badgeW / 2, cy - 1, stateLabel, {
          font: 'pixel_sm_outline',
          size: 13,
          color: enabled ? '#8cffc1' : '#9c8f99',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        badgeW - 2,
      ),
    );

    let pressed = false;
    const hit = s.add
      .rectangle(x + w / 2, y + h / 2, w, h, 0x000000, 0)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => {
      draw(true);
      sound.uiHover();
    });
    hit.on('pointerout', () => {
      pressed = false;
      draw(false);
    });
    hit.on(
      'pointerdown',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
        pressed = true;
        sound.unlock();
        draw(true, true);
      },
    );
    hit.on(
      'pointerup',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
        if (!pressed) return;
        pressed = false;
        sound.unlock();
        sound.uiClick();
        store.toggleAccessibility(key);
        this.render();
      },
    );
    root.add(hit);
  }

  private drawChipPill(
    root: Phaser.GameObjects.Container,
    x: number,
    y: number,
    w: number,
    h: number,
    fillHex: number,
    borderHex: number,
  ): void {
    const g = this.scene.add.graphics();
    const rx = Math.round(x);
    const ry = Math.round(y);
    const rw = Math.round(w);
    const rh = Math.round(h);
    g.fillStyle(0x140d18, 1);
    g.fillRect(rx, ry, rw, rh);
    g.fillStyle(borderHex, 1);
    g.fillRect(rx + 1, ry + 1, rw - 2, rh - 2);
    g.fillStyle(fillHex, 1);
    g.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
    root.add(g);
  }

  private spawnFloatBurst(x: number, y: number, msg: string, color = '#ffe878'): void {
    if (!this.root || !this.scene.sys.isActive()) return;
    const safeX = Math.max(PANEL_X + 46, Math.min(PANEL_X + PANEL_W - 46, Math.round(x)));
    const safeY = Math.max(PANEL_Y + 20, Math.round(y));
    const toast = makePixelText(this.scene, safeX, safeY, msg, {
      font: 'pixel_sm_outline',
      size: 13,
      color,
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 0,
    });
    this.root.add(toast);
    this.callbacks.onMount?.(this.root);

    if (this.isReducedMotion()) {
      const tm = this.scene.time.delayedCall(620, () => {
        if (toast.active) toast.destroy();
      });
      this.activeTimers.push(tm);
      return;
    }

    this.activeTweens.push(
      this.scene.tweens.add({
        targets: toast,
        y: safeY - 14,
        alpha: { from: 1, to: 0 },
        duration: 740,
        ease: 'Cubic.Out',
        onComplete: () => {
          if (toast.active) toast.destroy();
        },
      }),
    );
  }
}
