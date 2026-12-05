import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { t, type Lang } from '../data/i18n.ts';
import { VIEW_H, VIEW_W } from '../systems/cameraZoom.ts';
import { countClaimableQuests } from '../systems/dailyQuests.ts';
import { totalBagFishCount, type SkyMood } from '../systems/gameState.ts';
import { SEASON_MAP, isValidSeason, nextSeason, type SeasonId } from '../systems/seasons.ts';
import { store } from '../systems/store.ts';
import { nextWeather, type WeatherKind } from '../systems/weather.ts';
import type { MapTab } from './MapModal.ts';
import {
  drawWoodPanel,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
} from './PixelUi.ts';

export type MenuModalKind =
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

export interface MenuDrawerCallbacks {
  onGoScene: (sceneKey: string, payload?: object) => void;
  onOpenMap: (tab?: MapTab) => void;
  onOpenModal: (kind: MenuModalKind) => void;
  onOpenPhotoMode: () => void;
  onAtmosphereChanged: () => void;
  onLangChanged: () => void;
  onMount?: (root: Phaser.GameObjects.Container) => void;
  onMountContainer?: (root: Phaser.GameObjects.Container) => void;
  onClose?: () => void;
  onStateChange?: (open: boolean) => void;
}

const DRAWER_DEPTH = 980;
const PANEL_X = 28;
const PANEL_Y = 22;
const PANEL_W = 424;
const PANEL_H = 226;

const MOOD_CYCLE: readonly Exclude<SkyMood, 'auto'>[] = ['sunset', 'day', 'night'];

function cycleSkyMood(cur: SkyMood): SkyMood {
  if (cur === 'auto') return 'sunset';
  const idx = MOOD_CYCLE.indexOf(cur);
  return MOOD_CYCLE[(idx + 1) % MOOD_CYCLE.length];
}

function getMoodLabel(mood: SkyMood, lang: Lang): string {
  switch (mood) {
    case 'day':
      return t(lang, 'moodDay');
    case 'night':
      return t(lang, 'moodNight');
    case 'auto':
      return t(lang, 'moodAuto');
    default:
      return t(lang, 'moodSunset');
  }
}

function getMoodStyle(mood: SkyMood): { fillHex: number; hoverHex: number; borderHex: number } {
  switch (mood) {
    case 'day':
      return { fillHex: 0x386b8f, hoverHex: 0x4885b0, borderHex: 0x9ce3ff };
    case 'night':
      return { fillHex: 0x2d2f5e, hoverHex: 0x3c3f7a, borderHex: 0xaab4ff };
    case 'auto':
      return { fillHex: 0x5c4738, hoverHex: 0x755b48, borderHex: 0xd9b37a };
    default:
      return { fillHex: 0x874540, hoverHex: 0xa65750, borderHex: 0xffb878 };
  }
}

function getWeatherI18nLabel(kind: WeatherKind, lang: Lang): string {
  switch (kind) {
    case 'breeze':
      return t(lang, 'weatherBreeze');
    case 'petals':
      return t(lang, 'weatherPetals');
    case 'drizzle':
      return t(lang, 'weatherDrizzle');
    default:
      return t(lang, 'weatherClear');
  }
}

function getWeatherStyle(kind: WeatherKind): { fillHex: number; hoverHex: number; borderHex: number } {
  switch (kind) {
    case 'breeze':
      return { fillHex: 0x3b664b, hoverHex: 0x4b805f, borderHex: 0x98dba6 };
    case 'petals':
      return { fillHex: 0x7a425e, hoverHex: 0x965375, borderHex: 0xffb3d1 };
    case 'drizzle':
      return { fillHex: 0x32506e, hoverHex: 0x41678c, borderHex: 0x8ec8f5 };
    default:
      return { fillHex: 0x594534, hoverHex: 0x735943, borderHex: 0xc99c63 };
  }
}

function getSeasonStyle(season: SeasonId): { fillHex: number; hoverHex: number; borderHex: number } {
  switch (season) {
    case 'spring':
      return { fillHex: 0x6e4359, hoverHex: 0x8a5670, borderHex: 0xffc0da };
    case 'autumn':
      return { fillHex: 0x7d4827, hoverHex: 0x9c5c33, borderHex: 0xf2b85c };
    case 'winter':
      return { fillHex: 0x365c78, hoverHex: 0x467496, borderHex: 0xc2e9ff };
    case 'tet':
      return { fillHex: 0x8f2c2c, hoverHex: 0xb03a3a, borderHex: 0xffd54a };
    default:
      return { fillHex: 0x476932, hoverHex: 0x598240, borderHex: 0xaad46a };
  }
}

interface MenuCardSpec {
  labelEn: string;
  labelVi: string;
  fillHex: number;
  hoverHex: number;
  borderHex: number;
  textColor?: string;
  iconFrame?: number;
  badgeCount?: number;
  onClick: () => void;
}

/**
 * Unified cozy walnut-brass `MENU` hub drawer giving 1-tap access to atmosphere toggles,
 * all mini-games & campaign modes, sanctuary codex modals, World Map, Photo Mode, and Save.
 */
export class MenuDrawerController {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: MenuDrawerCallbacks;
  private root: Phaser.GameObjects.Container | null = null;
  private activeTweens: Phaser.Tweens.Tween[] = [];
  private saveResetTimer: Phaser.Time.TimerEvent | null = null;
  private justSaved = false;
  private destroyed = false;

  private readonly handleSceneShutdown = (): void => {
    this.clearRoot();
  };

  constructor(scene: Phaser.Scene, callbacks: MenuDrawerCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneShutdown);
    this.scene.events.once(Phaser.Scenes.Events.DESTROY, this.handleSceneShutdown);
  }

  open(): void {
    if (this.destroyed || !this.scene.sys.isActive()) return;
    const wasOpen = this.root !== null;
    this.justSaved = false;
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

  toggle(): void {
    if (this.isOpen()) {
      this.close();
    } else {
      this.open();
    }
  }

  refresh(): void {
    if (!this.root || this.destroyed || !this.scene.sys.isActive()) return;
    this.render();
  }

  isOpen(): boolean {
    return this.root !== null;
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
    if (this.saveResetTimer) {
      this.saveResetTimer.remove(false);
      this.saveResetTimer = null;
    }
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
    const root = s.add.container(0, 0).setDepth(DRAWER_DEPTH).setScrollFactor(0);
    this.root = root;

    // Full-screen interactive dark veil blocking clicks underneath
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

    // Click blocker inside panel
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

    // Drop shadow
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

    // Structural walnut ribbons & divider rules
    const bg = s.add.graphics();
    // Header ribbon
    bg.fillStyle(0x472d2d, 0.94);
    bg.fillRect(PANEL_X + 5, PANEL_Y + 5, PANEL_W - 10, 22);
    bg.fillStyle(0x1c1420, 1);
    bg.fillRect(PANEL_X + 5, PANEL_Y + 27, PANEL_W - 10, 1);
    bg.fillStyle(0xb57c49, 0.35);
    bg.fillRect(PANEL_X + 6, PANEL_Y + 28, PANEL_W - 12, 1);

    // Warm recessed atmosphere toggle strip (`px + 12 .. px + 412`, w=400, h=22)
    const stripX = PANEL_X + 12;
    const stripY = PANEL_Y + 30;
    const stripW = 400;
    const stripH = 22;
    bg.fillStyle(0x1c1420, 1);
    bg.fillRect(stripX, stripY, stripW, stripH);
    bg.fillStyle(0x6e472f, 1);
    bg.fillRect(stripX + 1, stripY + 1, stripW - 2, stripH - 2);
    bg.fillStyle(0x25171f, 1);
    bg.fillRect(stripX + 2, stripY + 2, stripW - 4, stripH - 4);

    // Footer separator hairline
    bg.fillStyle(0x1c1420, 0.85);
    bg.fillRect(PANEL_X + 12, PANEL_Y + 193, 400, 1);
    bg.fillStyle(0xb57c49, 0.35);
    bg.fillRect(PANEL_X + 12, PANEL_Y + 194, 400, 1);
    root.add(bg);

    this.renderHeader(root, lang);
    this.renderAtmosphereStrip(root, lang, stripX, stripY + stripH / 2);
    this.renderPlaySection(root, lang);
    this.renderSanctuarySection(root, lang);
    this.renderFooter(root, lang);

    // Notify host AFTER every child is mounted so `worldCam.ignore(root)` covers the entire subtree
    this.callbacks.onMount?.(root);
    this.callbacks.onMountContainer?.(root);
  }

  private renderHeader(root: Phaser.GameObjects.Container, lang: Lang): void {
    const s = this.scene;
    const hy = PANEL_Y + 15;

    if (s.textures.exists('icons')) {
      root.add(s.add.image(PANEL_X + 18, hy, 'icons', 5).setScale(1));
    }

    root.add(
      makePixelText(s, PANEL_X + 30, hy - 1, t(lang, 'menuTitle'), {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffd57a',
        originX: 0,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // Live Coin / Fish / Cat readout pill neatly tucked left of X button
    const coins = store.state.coins;
    const fishCount = totalBagFishCount(store.state);
    const catCount = store.state.ownedCats.length;
    const pillW = 152;
    const pillX = PANEL_X + PANEL_W - 30 - pillW;
    const pillY = hy - 8;

    // Quick golden ARENA ★ & Prestige cup button tucked cleanly between title and resource pill
    root.add(
      makeWoodButton(s, {
        x: pillX - 38,
        y: hy,
        w: 68,
        h: 16,
        label: t(lang, 'arenaBtn'),
        fontSize: 7,
        fillHex: 0x6e4e1f,
        hoverHex: 0x8f6629,
        borderHex: 0xffd54a,
        textColor: '#fff5c2',
        onClick: () => {
          this.close();
          this.callbacks.onOpenModal('arena');
        },
      }),
    );

    const rg = s.add.graphics();
    rg.fillStyle(0x1c1420, 1);
    rg.fillRect(pillX, pillY, pillW, 16);
    rg.fillStyle(0x754b2e, 1);
    rg.fillRect(pillX + 1, pillY + 1, pillW - 2, 14);
    rg.fillStyle(0x24161e, 1);
    rg.fillRect(pillX + 2, pillY + 2, pillW - 4, 12);
    // Subtle vertical sub-dividers
    rg.fillStyle(0x52352a, 0.9);
    rg.fillRect(pillX + 64, pillY + 3, 1, 10);
    rg.fillRect(pillX + 108, pillY + 3, 1, 10);
    root.add(rg);

    const hasIcons = s.textures.exists('icons');
    if (hasIcons) {
      root.add(s.add.image(pillX + 10, hy, 'icons', 0).setScale(0.75));
      root.add(s.add.image(pillX + 73, hy, 'icons', 1).setScale(0.75));
      root.add(s.add.image(pillX + 117, hy, 'icons', 2).setScale(0.75));
    }

    root.add(
      makePixelText(s, pillX + 60, hy - 1, `${coins}g`, {
        color: '#ffd54a',
        originX: 1,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );
    root.add(
      makePixelText(s, pillX + 104, hy - 1, `${fishCount}`, {
        color: '#9ceeff',
        originX: 1,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );
    root.add(
      makePixelText(s, pillX + pillW - 5, hy - 1, `${catCount}`, {
        color: '#ffb5ce',
        originX: 1,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // Close X button (`px + pw - 16, py + 15`)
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

  private renderAtmosphereStrip(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    stripX: number,
    cy: number,
  ): void {
    const s = this.scene;
    const settings = store.state.settings;
    const curMood = settings.skyMood;
    const curWeather = settings.weather;
    const curSeason: SeasonId = isValidSeason(settings.season) ? settings.season : 'summer';

    const moodStyle = getMoodStyle(curMood);
    const weatherStyle = getWeatherStyle(curWeather);
    const seasonStyle = getSeasonStyle(curSeason);

    const pillH = 16;
    const gap = 6;
    let cursorX = stripX + 4; // total inner 392px = 84 + 94 + 82 + 42 + 66 + 4*6

    const addPill = (
      w: number,
      label: string,
      style: { fillHex: number; hoverHex: number; borderHex: number; textColor?: string },
      onClick: () => void,
      iconFrame?: number,
    ) => {
      root.add(
        makeWoodButton(s, {
          x: cursorX + w / 2,
          y: cy,
          w,
          h: pillH,
          label,
          fontSize: 8,
          iconFrame,
          fillHex: style.fillHex,
          hoverHex: style.hoverHex,
          borderHex: style.borderHex,
          textColor: style.textColor ?? '#fff6e0',
          onClick,
        }),
      );
      cursorX += w + gap;
    };

    // 1. Sky Mood (SUNSET / DAY / NIGHT)
    addPill(
      84,
      getMoodLabel(curMood, lang),
      moodStyle,
      () => {
        store.updateSettings({ skyMood: cycleSkyMood(store.state.settings.skyMood) });
        this.callbacks.onAtmosphereChanged();
        this.render();
      },
      9,
    );

    // 2. Weather (CLEAR / BREEZE / PETALS / DRIZZLE)
    addPill(94, getWeatherI18nLabel(curWeather, lang), weatherStyle, () => {
      store.updateSettings({ weather: nextWeather(store.state.settings.weather) });
      this.callbacks.onAtmosphereChanged();
      this.render();
    });

    // 3. Season (SUMMER / SPRING / AUTUMN / WINTER / TET ★)
    addPill(
      82,
      t(lang, SEASON_MAP[curSeason].i18nKey),
      {
        ...seasonStyle,
        textColor: curSeason === 'tet' ? '#ffe878' : '#fff6e0',
      },
      () => {
        const cur: SeasonId = isValidSeason(store.state.settings.season)
          ? store.state.settings.season
          : 'summer';
        store.setSeason(nextSeason(cur));
        this.callbacks.onAtmosphereChanged();
        this.render();
      },
    );

    // 4. Language (EN / VI)
    addPill(
      42,
      lang === 'vi' ? 'VI' : 'EN',
      {
        fillHex: 0x543a4f,
        hoverHex: 0x6b4b65,
        borderHex: 0xd4a6c8,
        textColor: '#fff5fa',
      },
      () => {
        const nextLang: Lang = store.state.settings.lang === 'en' ? 'vi' : 'en';
        store.updateSettings({ lang: nextLang });
        this.callbacks.onLangChanged();
        this.render();
      },
    );

    // 5. Jukebox quick-open (♫ opens settings modal!)
    addPill(
      66,
      lang === 'vi' ? '♫ NHẠC' : '♫ MUSIC',
      {
        fillHex: 0x4f3963,
        hoverHex: 0x664b80,
        borderHex: 0xe6c27a,
        textColor: '#ffefc2',
      },
      () => {
        this.close();
        this.callbacks.onOpenModal('settings');
      },
    );
  }

  private renderSectionHeading(
    root: Phaser.GameObjects.Container,
    y: number,
    label: string,
    pipColor: number,
  ): void {
    const s = this.scene;
    const sx = PANEL_X + 12;
    const headingTxt = makePixelText(s, sx + 7, y, label, {
      color: '#ffe09e',
      originX: 0,
      originY: 0.5,
      letterSpacing: 0,
    });
    const textW = headingTxt.getTextBounds(false).local.width;
    const ruleX = Math.round(sx + 7 + textW + 6);
    const ruleW = Math.max(8, PANEL_X + PANEL_W - 12 - ruleX);

    const g = s.add.graphics();
    g.fillStyle(0x1c1420, 1);
    g.fillRect(sx - 1, y - 2, 5, 5);
    g.fillStyle(pipColor, 1);
    g.fillRect(sx, y - 1, 3, 3);
    g.fillStyle(0xb57c49, 0.45);
    g.fillRect(ruleX, y, ruleW, 1);
    root.add(g);
    root.add(headingTxt);
  }

  private renderCardGrid(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    topRowCenterY: number,
    cards: readonly MenuCardSpec[],
    cols: 3 | 4 = 3,
  ): void {
    const s = this.scene;
    const startX = PANEL_X + 12;
    const cardW = cols === 4 ? 96 : 128;
    const cardH = 24;
    const gapX = cols === 4 ? 5 : 8;
    const gapY = 5;

    cards.forEach((spec, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = startX + cardW / 2 + col * (cardW + gapX);
      const by = topRowCenterY + row * (cardH + gapY);

      const btn = makeWoodButton(s, {
        x: bx,
        y: by,
        w: cardW,
        h: cardH,
        label: lang === 'vi' ? spec.labelVi : spec.labelEn,
        fontSize: 8,
        iconFrame: cols === 4 ? undefined : spec.iconFrame,
        fillHex: spec.fillHex,
        hoverHex: spec.hoverHex,
        borderHex: spec.borderHex,
        textColor: spec.textColor ?? '#fff7e2',
        onClick: spec.onClick,
      });

      // Subtle glowing notification badge (e.g., claimable daily quests!)
      if (spec.badgeCount !== undefined && spec.badgeCount > 0) {
        const bg = s.add.graphics();
        const nx = cardW / 2 - 7;
        const ny = -cardH / 2 + 5;
        bg.fillStyle(0x1c1420, 1);
        bg.fillCircle(nx, ny, 6);
        bg.fillStyle(0xffd54a, 1);
        bg.fillCircle(nx, ny, 5);
        bg.fillStyle(0xd93848, 1);
        bg.fillCircle(nx, ny, 4);
        btn.add(bg);
        btn.add(
          makePixelText(s, nx, ny - 1, String(Math.min(9, spec.badgeCount)), {
            color: '#fffbe6',
            originX: 0.5,
            originY: 0.5,
            letterSpacing: 0,
          }),
        );
      }

      root.add(btn);
    });
  }

  private renderPlaySection(root: Phaser.GameObjects.Container, lang: Lang): void {
    this.renderSectionHeading(root, PANEL_Y + 60, t(lang, 'menuPlaySec'), 0xffd54a);

    const cards: readonly MenuCardSpec[] = [
      {
        labelEn: 'FISH',
        labelVi: 'CÂU CÁ',
        fillHex: 0x266370,
        hoverHex: 0x327f8f,
        borderHex: 0x6ed4de,
        iconFrame: 4,
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('FishingScene');
        },
      },
      {
        labelEn: 'CAMPAIGN',
        labelVi: 'CHIẾN DỊCH',
        fillHex: 0x7d3238,
        hoverHex: 0x9c4047,
        borderHex: 0xffd54a,
        iconFrame: 3,
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('BattleScene');
        },
      },
      {
        labelEn: 'BOSS RUSH',
        labelVi: 'ĐẤU TRÙM',
        fillHex: 0x573373,
        hoverHex: 0x6f4391,
        borderHex: 0xffd54a,
        textColor: '#fff2c4',
        iconFrame: 6,
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('BattleScene', { bossRush: true });
        },
      },
      {
        labelEn: 'LILY HOP',
        labelVi: 'NHẢY LÁ SEN',
        fillHex: 0x2f6b47,
        hoverHex: 0x3d875b,
        borderHex: 0x8ce09b,
        iconFrame: 2,
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('LilyHopScene');
        },
      },
      {
        labelEn: 'FISH GRILL',
        labelVi: 'NƯỚNG CÁ',
        fillHex: 0x874828,
        hoverHex: 0xa65a33,
        borderHex: 0xffb866,
        iconFrame: 1,
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('GrillScene');
        },
      },
      {
        labelEn: 'FIREFLIES',
        labelVi: 'ĐOM ĐÓM',
        fillHex: 0x313c73,
        hoverHex: 0x415094,
        borderHex: 0xffe97a,
        iconFrame: 9,
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('FireflyScene');
        },
      },
      {
        labelEn: 'REGATTA',
        labelVi: 'THUYỀN GIẤY',
        fillHex: 0x226878,
        hoverHex: 0x2d8599,
        borderHex: 0x9cf0f5,
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('RegattaScene');
        },
      },
      {
        labelEn: 'BONSAI',
        labelVi: 'BONSAI',
        fillHex: 0x5c3e59,
        hoverHex: 0x785274,
        borderHex: 0xffb8d4,
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('BonsaiScene');
        },
      },
    ];

    this.renderCardGrid(root, lang, PANEL_Y + 79, cards, 4);
  }

  private renderSanctuarySection(root: Phaser.GameObjects.Container, lang: Lang): void {
    this.renderSectionHeading(root, PANEL_Y + 128, t(lang, 'menuSanctuarySec'), 0x9ce39c);

    const claimableQuests = countClaimableQuests(store.getDailyQuests(), store.state.stats);

    const cards: readonly MenuCardSpec[] = [
      {
        labelEn: 'WORLD MAP',
        labelVi: 'BẢN ĐỒ',
        fillHex: 0x3a633b,
        hoverHex: 0x4c7d4d,
        borderHex: 0xffd54a,
        textColor: '#fff8d4',
        iconFrame: 7,
        onClick: () => {
          this.close();
          this.callbacks.onOpenMap('sanctuary');
        },
      },
      {
        labelEn: 'CATS',
        labelVi: 'ĐỘI MÈO',
        fillHex: 0x7d4c34,
        hoverHex: 0x995e41,
        borderHex: 0xe6a673,
        iconFrame: 2,
        onClick: () => {
          this.close();
          this.callbacks.onOpenModal('cats');
        },
      },
      {
        labelEn: 'WARDROBE',
        labelVi: 'ĐỒ MÈO',
        fillHex: 0x663a61,
        hoverHex: 0x804b7a,
        borderHex: 0xe6a8dc,
        iconFrame: 5,
        onClick: () => {
          this.close();
          this.callbacks.onOpenModal('wardrobe');
        },
      },
      {
        labelEn: 'DECOR',
        labelVi: 'TRANG TRÍ',
        fillHex: 0x546130,
        hoverHex: 0x6b7a3e,
        borderHex: 0xbdd175,
        iconFrame: 9,
        onClick: () => {
          this.close();
          this.callbacks.onOpenModal('decor');
        },
      },
      {
        labelEn: 'FISHDEX',
        labelVi: 'SỔ CÁ',
        fillHex: 0x2d5466,
        hoverHex: 0x3a6b82,
        borderHex: 0x80cfe3,
        iconFrame: 1,
        onClick: () => {
          this.close();
          this.callbacks.onOpenModal('fishdex');
        },
      },
      {
        labelEn: 'QUESTS',
        labelVi: 'THƯỞNG',
        fillHex: 0x785b28,
        hoverHex: 0x967334,
        borderHex: 0xffd54a,
        iconFrame: 6,
        badgeCount: claimableQuests,
        onClick: () => {
          this.close();
          this.callbacks.onOpenModal('achievements');
        },
      },
      {
        labelEn: 'KITTENS',
        labelVi: 'MÈO CON',
        fillHex: 0x82445b,
        hoverHex: 0xa35672,
        borderHex: 0xffbdd4,
        onClick: () => {
          this.close();
          this.callbacks.onOpenModal('nursery');
        },
      },
      {
        labelEn: 'FESTIVALS',
        labelVi: 'LỄ HỘI',
        fillHex: 0x5c3b75,
        hoverHex: 0x764c96,
        borderHex: 0xffe27a,
        onClick: () => {
          this.close();
          this.callbacks.onOpenModal('festivals');
        },
      },
    ];

    this.renderCardGrid(root, lang, PANEL_Y + 147, cards, 4);
  }

  private renderFooter(root: Phaser.GameObjects.Container, lang: Lang): void {
    const s = this.scene;
    const startX = PANEL_X + 12;
    const btnW = 64;
    const btnH = 20;
    const gap = 3; // 6*64 + 5*3 = 399px crisp match with 400px card grid!
    const fy = PANEL_Y + 207;

    const items: readonly {
      label: string;
      fillHex: number;
      hoverHex: number;
      borderHex: number;
      textColor?: string;
      iconFrame?: number;
      onClick: (bx: number) => void;
    }[] = [
      {
        label: t(lang, 'cottageBtn'),
        fillHex: 0x80512a,
        hoverHex: 0xa16736,
        borderHex: 0xffd570,
        textColor: '#fff5d4',
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('CottageScene');
        },
      },
      {
        label: t(lang, 'cavernBtn'),
        fillHex: 0x4b3470,
        hoverHex: 0x624591,
        borderHex: 0xc996ff,
        textColor: '#f5e8ff',
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('CavernScene');
        },
      },
      {
        label: lang === 'vi' ? 'CHỤP' : t(lang, 'menuPhoto'),
        fillHex: 0x454f63,
        hoverHex: 0x58657d,
        borderHex: 0x9ec0de,
        onClick: () => {
          this.close();
          this.callbacks.onOpenPhotoMode();
        },
      },
      {
        label: lang === 'vi' ? 'CÀI ĐẶT' : 'SETTINGS',
        fillHex: 0x4f3a34,
        hoverHex: 0x694d45,
        borderHex: 0xb8865c,
        onClick: () => {
          this.close();
          this.callbacks.onOpenModal('settings');
        },
      },
      {
        label: this.justSaved ? t(lang, 'saved') : lang === 'vi' ? 'LƯU' : 'SAVE',
        fillHex: this.justSaved ? 0x346e42 : 0x3b5c42,
        hoverHex: this.justSaved ? 0x428753 : 0x4c7855,
        borderHex: this.justSaved ? 0x9cf596 : 0x8cc78a,
        textColor: this.justSaved ? '#e8ffe6' : '#fff6e0',
        onClick: (bx: number) => {
          store.saveNow();
          sound.coin();
          this.justSaved = true;
          this.render();
          this.spawnSaveFloat(bx, fy - 14, t(store.state.settings.lang, 'saved'));
          this.saveResetTimer = this.scene.time.delayedCall(1200, () => {
            this.justSaved = false;
            if (this.root && this.scene.sys.isActive()) {
              this.render();
            }
          });
        },
      },
      {
        label: lang === 'vi' ? 'CHÍNH' : t(lang, 'menuTitleScreen'),
        fillHex: 0x5c3438,
        hoverHex: 0x754247,
        borderHex: 0xc98982,
        onClick: () => {
          this.close();
          this.callbacks.onGoScene('TitleScene');
        },
      },
    ];

    items.forEach((item, idx) => {
      const bx = startX + btnW / 2 + idx * (btnW + gap);
      root.add(
        makeWoodButton(s, {
          x: bx,
          y: fy,
          w: btnW,
          h: btnH,
          label: item.label,
          fontSize: 8,
          iconFrame: item.iconFrame,
          fillHex: item.fillHex,
          hoverHex: item.hoverHex,
          borderHex: item.borderHex,
          textColor: item.textColor ?? '#fff5df',
          onClick: () => item.onClick(bx),
        }),
      );
    });
  }

  private spawnSaveFloat(x: number, y: number, msg: string): void {
    if (!this.root || !this.scene.sys.isActive()) return;
    const toast = makePixelText(this.scene, x, y, `✓ ${msg}`, {
      color: '#9cf596',
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 0,
    });
    this.root.add(toast);
    // Keep camera filter synchronized on newly added child
    this.callbacks.onMount?.(this.root);
    this.callbacks.onMountContainer?.(this.root);
    this.activeTweens.push(
      this.scene.tweens.add({
        targets: toast,
        y: y - 16,
        alpha: 0,
        duration: 820,
        ease: 'Cubic.Out',
        onComplete: () => {
          if (toast.active) toast.destroy();
        },
      }),
    );
  }
}
