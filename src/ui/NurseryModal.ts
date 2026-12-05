import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { t, type Lang } from '../data/i18n.ts';
import { VIEW_H, VIEW_W } from '../systems/cameraZoom.ts';
import {
  FESTIVALS,
  FESTIVAL_MAP,
  FESTIVAL_PROP_FRAME,
  getSuggestedFestival,
  type FestivalDef,
  type FestivalId,
} from '../systems/festivals.ts';
import {
  KITTEN_COATS,
  KITTEN_COAT_MAP,
  KITTEN_TRAIT_MAP,
  MAX_ADOPTED_KITTENS,
  computeKittenPerks,
  getKittenFrame,
  inheritKittenCoat,
  type AdoptedKitten,
  type KittenCoatDef,
  type KittenTraitId,
} from '../systems/kittenTraits.ts';
import { store } from '../systems/store.ts';
import {
  drawWoodPanel,
  fitPixelText,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
} from './PixelUi.ts';

export type NurseryTab = 'kittens' | 'festivals';

export interface NurseryModalCallbacks {
  onChanged: () => void;
  onStateChange?: (open: boolean) => void;
  onMount?: (root: Phaser.GameObjects.Container) => void;
}

const MODAL_DEPTH = 985;
const PANEL_X = 28;
const PANEL_Y = 25;
const PANEL_W = 424;
const PANEL_H = 220;
const INNER_X = PANEL_X + 12;
const INNER_W = 400;

const MILK_BOWL_COST = 15;
const KITTEN_ANIM_CYCLE: readonly (0 | 1 | 2 | 3)[] = [0, 1, 0, 2, 0, 3];

function getShortTraitLabel(traitId: KittenTraitId, lang: Lang): { label: string; color: string } {
  const tr = KITTEN_TRAIT_MAP[traitId];
  if (!tr) return { label: '', color: '#dfd2bf' };
  if (tr.coinBonusPct) {
    return {
      label: lang === 'vi' ? `+${tr.coinBonusPct}% Vàng` : `+${tr.coinBonusPct}% Coin`,
      color: '#ffe082',
    };
  }
  if (tr.bondBonusFlat) {
    return {
      label: lang === 'vi' ? `+${tr.bondBonusFlat} Thân` : `+${tr.bondBonusFlat} Bond`,
      color: '#ffb5d0',
    };
  }
  if (tr.fishLuckPct) {
    return {
      label: lang === 'vi' ? `+${tr.fishLuckPct}% Câu` : `+${tr.fishLuckPct}% Fish`,
      color: '#9be8f5',
    };
  }
  if (tr.cozyBonusFlat) {
    return {
      label: lang === 'vi' ? `+${tr.cozyBonusFlat} Ấm` : `+${tr.cozyBonusFlat} Cozy`,
      color: '#a8ebb5',
    };
  }
  return { label: lang === 'vi' ? tr.nameVi : tr.name, color: '#dfd2bf' };
}

function clampPixelText(bt: Phaser.GameObjects.BitmapText, maxWidthPx: number): Phaser.GameObjects.BitmapText {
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

function slotCenterX(index: number): number {
  const slotW = 64;
  const gap = 3;
  return INNER_X + index * (slotW + gap) + Math.round(slotW / 2);
}

/**
 * Cozy 9-slice walnut-brass 2-tab modal for the Kitten Nursery & Coat Genetics
 * (`kittens`) and Evening Sanctuary Festivals calendar (`festivals`).
 * Always renders at `scrollFactor(0)` and `depth = 985`.
 */
export class NurseryModalController {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: NurseryModalCallbacks;
  private root: Phaser.GameObjects.Container | null = null;
  private activeTab: NurseryTab = 'kittens';
  private activeTweens: Phaser.Tweens.Tween[] = [];
  private activeTimers: Phaser.Time.TimerEvent[] = [];
  private pairRollCounter = 1;
  private pulseKittenId: string | null = null;
  private allKittensHappy = false;
  private destroyed = false;

  private readonly handleSceneShutdown = (): void => {
    this.clearRoot();
  };

  constructor(scene: Phaser.Scene, callbacks: NurseryModalCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneShutdown);
    this.scene.events.once(Phaser.Scenes.Events.DESTROY, this.handleSceneShutdown);
  }

  open(tab?: NurseryTab): void {
    if (this.destroyed || !this.scene.sys.isActive()) return;
    const wasOpen = this.root !== null;
    if (tab !== undefined) {
      this.activeTab = tab;
    }
    this.pulseKittenId = null;
    this.allKittensHappy = false;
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

  toggle(tab?: NurseryTab): void {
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

  getActiveTab(): NurseryTab {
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

  private render(): void {
    this.clearRoot();
    const s = this.scene;
    const lang = store.state.settings.lang;
    const root = s.add.container(0, 0).setDepth(MODAL_DEPTH).setScrollFactor(0);
    this.root = root;

    // Full-screen interactive dark veil blocking clicks underneath; outside tap closes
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

    // Click blocker inside panel bounds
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
    shadowG.fillStyle(0x09050e, 0.54);
    shadowG.fillRect(PANEL_X + 3, PANEL_Y + 3, PANEL_W, PANEL_H);
    root.add(shadowG);

    // Main 9-slice walnut-brass panel frame (with Canvas fallback)
    if (s.textures.exists('ui_frames') && s.game.renderer.type === Phaser.WEBGL) {
      root.add(makeNineSlicePanel(s, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 0));
    } else {
      const fb = s.add.graphics();
      drawWoodPanel(fb, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 0x2f2027, 0x9b663d, 0.98);
      root.add(fb);
    }

    // Recessed walnut header ribbon & brass hairline divider
    const headerG = s.add.graphics();
    headerG.fillStyle(0x472d2d, 0.94);
    headerG.fillRect(PANEL_X + 5, PANEL_Y + 5, PANEL_W - 10, 22);
    headerG.fillStyle(0x1c1420, 1);
    headerG.fillRect(PANEL_X + 5, PANEL_Y + 27, PANEL_W - 10, 1);
    headerG.fillStyle(0xb57c49, 0.35);
    headerG.fillRect(PANEL_X + 6, PANEL_Y + 28, PANEL_W - 12, 1);
    root.add(headerG);

    this.renderHeader(root, lang);

    if (this.activeTab === 'kittens') {
      this.renderKittensTab(root, lang);
    } else {
      this.renderFestivalsTab(root, lang);
    }

    // Reset one-shot visual pulses after building the refreshed subtree
    this.pulseKittenId = null;
    this.allKittensHappy = false;

    // Notify host AFTER every child is mounted so camera ignore filters cover all children
    this.callbacks.onMount?.(root);
  }

  private renderHeader(root: Phaser.GameObjects.Container, lang: Lang): void {
    const s = this.scene;
    const hy = PANEL_Y + 16;
    const kittens = store.state.nursery.kittens;
    const festState = store.state.festivals;
    const hasActiveFest = festState.activeFestival !== 'none';

    // Crisp left emblem sprite synced to active tab
    if (this.activeTab === 'kittens' && s.textures.exists('kittens_sheet')) {
      root.add(s.add.image(PANEL_X + 19, hy, 'kittens_sheet', getKittenFrame('calico', 0)));
    } else if (this.activeTab === 'festivals' && s.textures.exists('festival_props')) {
      root.add(
        s.add.image(PANEL_X + 19, hy, 'festival_props', FESTIVAL_PROP_FRAME.skyLantern).setScale(0.5),
      );
    } else if (s.textures.exists('icons')) {
      root.add(s.add.image(PANEL_X + 19, hy, 'icons', 2));
    }

    const tabSpecs: readonly {
      id: NurseryTab;
      label: string;
      w: number;
      x: number;
      activeFill: number;
      activeHover: number;
    }[] = [
      {
        id: 'kittens',
        label: `${t(lang, 'nurseryBtn')} ${kittens.length}/${MAX_ADOPTED_KITTENS}`,
        w: 112,
        x: PANEL_X + 90,
        activeFill: 0x3b7348,
        activeHover: 0x4a8c59,
      },
      {
        id: 'festivals',
        label: `${t(lang, 'festivalBtn')}${hasActiveFest ? ' ★' : ''}`,
        w: 104,
        x: PANEL_X + 204,
        activeFill: 0x6e3b68,
        activeHover: 0x874a80,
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
          fillHex: active ? tb.activeFill : 0x4c312b,
          hoverHex: active ? tb.activeHover : 0x694438,
          borderHex: active ? 0xffd54a : 0x8c5a37,
          textColor: active ? '#fff8df' : '#dfd0ba',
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

    // Compact summary counter pill tucked softly between tabs and gold badge
    const totalAffection = kittens.reduce((acc, k) => acc + k.affection, 0);
    const metaLabel =
      this.activeTab === 'kittens'
        ? `♥ ${totalAffection}`
        : `★ ${festState.claimedKeepsakes.length}/3`;
    const metaColor = this.activeTab === 'kittens' ? '#ffb5ce' : '#ffe08a';
    const metaX = PANEL_X + 288;
    const metaG = s.add.graphics();
    metaG.fillStyle(0x1c1420, 0.9);
    metaG.fillRect(metaX - 24, hy - 7, 48, 14);
    metaG.fillStyle(0x5c3c33, 0.9);
    metaG.fillRect(metaX - 23, hy - 6, 46, 12);
    metaG.fillStyle(0x281822, 1);
    metaG.fillRect(metaX - 22, hy - 5, 44, 10);
    root.add(metaG);
    root.add(
      makePixelText(s, metaX, hy - 1, metaLabel, {
        font: 'pixel_sm_outline',
        size: 13,
        color: metaColor,
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // Live gold coin badge left of X close button
    const coinPillW = 72;
    const coinPillX = PANEL_X + PANEL_W - 30 - coinPillW;
    const coinPillY = hy - 8;
    const chipG = s.add.graphics();
    chipG.fillStyle(0x1c1420, 1);
    chipG.fillRect(coinPillX, coinPillY, coinPillW, 16);
    chipG.fillStyle(0x7a4f30, 1);
    chipG.fillRect(coinPillX + 1, coinPillY + 1, coinPillW - 2, 14);
    chipG.fillStyle(0x26171f, 1);
    chipG.fillRect(coinPillX + 2, coinPillY + 2, coinPillW - 4, 12);
    root.add(chipG);

    if (s.textures.exists('icons')) {
      root.add(s.add.image(coinPillX + 9, hy, 'icons', 0).setScale(0.75));
    }
    root.add(
      makePixelText(s, coinPillX + coinPillW - 5, hy - 1, `${store.state.coins}g`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd54a',
        originX: 1,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // Crisp ASCII 'X' close button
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

  private renderKittensTab(root: Phaser.GameObjects.Container, lang: Lang): void {
    const s = this.scene;
    const kittens = store.state.nursery.kittens;
    const coins = store.state.coins;
    const isFirstDiscount = kittens.length === 0;
    const isFull = kittens.length >= MAX_ADOPTED_KITTENS;
    const perks = computeKittenPerks(kittens);

    // 1. Compact top perk & action strip (`y = 54..79`, `h = 25`)
    const stripY = PANEL_Y + 29;
    const stripH = 25;
    const stripCY = stripY + Math.floor(stripH / 2);

    const stripG = s.add.graphics();
    stripG.fillStyle(0x1c1420, 1);
    stripG.fillRect(INNER_X, stripY, INNER_W, stripH);
    stripG.fillStyle(0x6e472f, 1);
    stripG.fillRect(INNER_X + 1, stripY + 1, INNER_W - 2, stripH - 2);
    stripG.fillStyle(0x24161e, 1);
    stripG.fillRect(INNER_X + 2, stripY + 2, INNER_W - 4, stripH - 4);
    // Warm left brass accent pip
    stripG.fillStyle(0xffd54a, 0.9);
    stripG.fillRect(INNER_X + 4, stripY + 5, 2, stripH - 10);
    root.add(stripG);

    const perkTop =
      lang === 'vi'
        ? `+${perks.coinBonusPct}% Vàng • +${perks.bondBonusFlat} Thân`
        : `+${perks.coinBonusPct}% Coins • +${perks.bondBonusFlat} Bond`;
    const perkBot =
      lang === 'vi'
        ? `+${perks.fishLuckPct}% Câu • +${perks.cozyBonusFlat} Ấm`
        : `+${perks.fishLuckPct}% Fish • +${perks.cozyBonusFlat} Cozy`;

    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 10, stripY + 7, perkTop, {
          font: 'pixel_sm_outline',
          size: 13,
          color: perks.coinBonusPct > 0 || perks.bondBonusFlat > 0 ? '#ffe08a' : '#c7b69d',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        174,
      ),
    );
    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 10, stripY + 18, perkBot, {
          font: 'pixel_sm_outline',
          size: 13,
          color: perks.fishLuckPct > 0 || perks.cozyBonusFlat > 0 ? '#9be8bd' : '#b2a290',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        174,
      ),
    );

    // Right-side action 1: MILK BOWL (15g) with tiny `festival_props` frame 0 icon
    const canMilk = kittens.length > 0 && coins >= MILK_BOWL_COST;
    const milkW = 116;
    const milkCX = INNER_X + INNER_W - 4 - 86 - 5 - Math.round(milkW / 2);
    const milkBtn = makeWoodButton(s, {
      x: milkCX,
      y: stripCY,
      w: milkW,
      h: 19,
      label: '',
      fillHex: canMilk ? 0x2c607a : 0x362a2e,
      hoverHex: canMilk ? 0x3c7ea1 : 0x3f3136,
      borderHex: canMilk ? 0x9ce3ff : 0x5c4b50,
      onClick: () => {
        if (store.state.nursery.kittens.length === 0) {
          this.spawnFloatBurst(
            milkCX,
            stripCY - 12,
            lang === 'vi' ? 'Chưa có mèo con!' : 'Adopt a kitten first!',
            '#ffd899',
          );
          return;
        }
        const res = store.feedKittensMilk();
        if (!res.ok) {
          this.spawnFloatBurst(
            milkCX,
            stripCY - 12,
            lang === 'vi' ? `Cần ${MILK_BOWL_COST}g!` : `Need ${MILK_BOWL_COST}g!`,
            '#ff9e9e',
          );
          return;
        }
        sound.kittenMew();
        this.allKittensHappy = true;
        this.callbacks.onChanged();
        this.render();
        this.spawnFloatBurst(
          milkCX,
          stripCY - 10,
          lang === 'vi' ? '+10♥ TẤT CẢ!' : '+10♥ ALL!',
          '#ffb5d4',
        );
        const fedTotal = store.state.nursery.kittens.length;
        for (let i = 0; i < fedTotal; i++) {
          this.spawnFloatBurst(slotCenterX(i), PANEL_Y + 69, '+10♥', '#ff9ec2', i * 45);
        }
      },
    });
    const hasMilkIcon = s.textures.exists('festival_props');
    if (hasMilkIcon) {
      const bowlImg = s.add
        .image(-milkW / 2 + 12, 0, 'festival_props', FESTIVAL_PROP_FRAME.milkBowl)
        .setScale(0.5)
        .setAlpha(canMilk ? 1 : 0.48);
      milkBtn.addAt(bowlImg, Math.max(0, milkBtn.length - 1));
    }
    const milkTxt = clampPixelText(
      makePixelText(s, hasMilkIcon ? 9 : 0, -1, t(lang, 'milkBowlBtn'), {
        font: 'pixel_sm_outline',
        size: 13,
        color: canMilk ? '#fff9e6' : '#96878c',
        originX: 0.5,
        originY: 0.5,
        align: 'center',
        letterSpacing: 0,
      }),
      hasMilkIcon ? milkW - 22 : milkW - 8,
    );
    milkBtn.addAt(milkTxt, Math.max(0, milkBtn.length - 1));
    root.add(milkBtn);

    // Right-side action 2: PAIR ADOPT genetics roll button
    const minPrice = Math.min(
      ...KITTEN_COATS.map((c) => (isFirstDiscount ? Math.round(c.cost * 0.5) : c.cost)),
    );
    const canPair = !isFull && coins >= minPrice;
    const pairW = 86;
    const pairCX = INNER_X + INNER_W - 4 - Math.round(pairW / 2);
    root.add(
      makeWoodButton(s, {
        x: pairCX,
        y: stripCY,
        w: pairW,
        h: 19,
        label: `♥ ${t(lang, 'geneticsBtn')}`,
        fontSize: 8,
        fillHex: canPair ? 0x733a5c : 0x362a2e,
        hoverHex: canPair ? 0x914a74 : 0x3f3136,
        borderHex: canPair ? 0xf7b2d9 : 0x5c4b50,
        textColor: canPair ? '#fff5fa' : '#96878c',
        onClick: () => {
          if (store.state.nursery.kittens.length >= MAX_ADOPTED_KITTENS) {
            this.spawnFloatBurst(
              pairCX,
              stripCY - 12,
              lang === 'vi' ? 'Đầy 6/6 mèo con!' : 'Nursery full (6/6)!',
              '#ffd899',
            );
            return;
          }
          const owned = store.state.ownedCats;
          const parentA = owned[0] ?? 'mochi';
          const parentB = owned[1] ?? parentA;
          const seed =
            this.pairRollCounter++ * 17 +
            store.state.nursery.kittens.length * 13 +
            Math.floor(Date.now() % 997);
          const inheritedCoat = inheritKittenCoat(parentA, parentB, seed);
          const coatDef = KITTEN_COAT_MAP[inheritedCoat];
          const neededPrice =
            store.state.nursery.kittens.length === 0
              ? Math.round(coatDef.cost * 0.5)
              : coatDef.cost;
          const res = store.adoptKitten(inheritedCoat, seed);
          if (!res.ok || !res.kitten) {
            const cLabel = lang === 'vi' ? coatDef.nameVi : coatDef.name;
            this.spawnFloatBurst(
              pairCX - 26,
              stripCY - 12,
              res.reason === 'full'
                ? lang === 'vi'
                  ? 'Đầy 6/6!'
                  : 'Full (6/6)!'
                : `${cLabel}: ${neededPrice}g!`,
              '#ffb3a6',
            );
            return;
          }
          sound.kittenMew();
          this.pulseKittenId = res.kitten.id;
          const newIdx = store.state.nursery.kittens.length - 1;
          const newName = lang === 'vi' ? res.kitten.nameVi : res.kitten.name;
          this.callbacks.onChanged();
          this.render();
          this.spawnPulseRing(slotCenterX(newIdx), PANEL_Y + 80, coatDef.accentHex);
          this.spawnFloatBurst(slotCenterX(newIdx), PANEL_Y + 67, `★ ${newName}!`, '#ffe878');
        },
      }),
    );

    // 2. Middle row: 6 cozy cushion slots (`y = 82..138`, `h = 56`)
    const slotY = PANEL_Y + 57;
    const slotW = 64;
    const slotH = 56;
    const slotGap = 3;
    for (let i = 0; i < MAX_ADOPTED_KITTENS; i++) {
      const sx = INNER_X + i * (slotW + slotGap);
      const kitten = kittens[i];
      if (kitten) {
        this.renderOccupiedCushion(root, lang, sx, slotY, slotW, slotH, kitten, i);
      } else {
        this.renderEmptyCushion(root, lang, sx, slotY, slotW, slotH);
      }
    }

    // 3. Bottom `3 cols x 2 rows` catalog for all 6 `KITTEN_COATS` (`y = 141..237`)
    const gridStartY = PANEL_Y + 116;
    const cardW = 130;
    const cardH = 46;
    const gapX = 5;
    const gapY = 4;
    KITTEN_COATS.forEach((coat, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const cx = INNER_X + col * (cardW + gapX);
      const cy = gridStartY + row * (cardH + gapY);
      this.renderCoatCard(root, lang, cx, cy, cardW, cardH, coat, isFirstDiscount, isFull, coins);
    });
  }

  private renderOccupiedCushion(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    kitten: AdoptedKitten,
    slotIdx: number,
  ): void {
    const s = this.scene;
    const coatDef = KITTEN_COAT_MAP[kitten.coat];
    const cx = sx + Math.round(sw / 2);
    const kX = sx + 26;
    const isPulsed = this.pulseKittenId === kitten.id;

    const bg = s.add.graphics();
    const drawSlot = (hovered: boolean) => {
      bg.clear();
      // Drop shadow
      bg.fillStyle(0x110a14, 0.45);
      bg.fillRect(sx + 1, sy + 1, sw, sh);
      // Outer ink frame
      bg.fillStyle(0x1c1420, 1);
      bg.fillRect(sx, sy, sw, sh);
      // Rim border (bright gold on hover, warm brass normally)
      bg.fillStyle(hovered ? 0xffd54a : 0x996740, 1);
      bg.fillRect(sx + 1, sy + 1, sw - 2, sh - 2);
      // Cozy velvet interior
      bg.fillStyle(hovered ? 0x452b38 : 0x35222c, 1);
      bg.fillRect(sx + 2, sy + 2, sw - 4, sh - 4);
      // Top bevel highlight
      bg.fillStyle(0xffe6bd, hovered ? 0.28 : 0.14);
      bg.fillRect(sx + 2, sy + 2, sw - 4, 1);
      // Soft concentric round cushion pillow under kitten (no fillRect halos!)
      bg.fillStyle(coatDef.accentHex, hovered ? 0.2 : 0.12);
      bg.fillCircle(kX, sy + 24, 15);
      bg.fillStyle(0x5c3845, 0.9);
      bg.fillCircle(kX, sy + 26, 11);
      bg.fillStyle(0x82515f, 0.7);
      bg.fillCircle(kX, sy + 26, 8);
      bg.fillStyle(0x1c1420, 0.35);
      bg.fillEllipse(kX, sy + 30, 22, 6);
      // Tiny coat swatch pip at top-left corner
      bg.fillStyle(0x1c1420, 1);
      bg.fillCircle(sx + 6, sy + 6, 3);
      bg.fillStyle(coatDef.accentHex, 1);
      bg.fillCircle(sx + 6, sy + 6, 2);
    };
    drawSlot(false);
    root.add(bg);

    // 2x scaled (32x32) animated kitten sprite
    let kittenImg: Phaser.GameObjects.Image | null = null;
    if (s.textures.exists('kittens_sheet')) {
      const startFrame = this.allKittensHappy || isPulsed ? 1 : KITTEN_ANIM_CYCLE[slotIdx % KITTEN_ANIM_CYCLE.length];
      kittenImg = s.add
        .image(kX, sy + 32, 'kittens_sheet', getKittenFrame(kitten.coat, startFrame))
        .setOrigin(0.5, 1)
        .setScale(2);
      root.add(kittenImg);

      // Gentle staggered bobbing tween
      const baseY = sy + 32;
      this.activeTweens.push(
        s.tweens.add({
          targets: kittenImg,
          y: baseY - 2,
          duration: 680 + (slotIdx % 3) * 140,
          delay: slotIdx * 120,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        }),
      );

      if (isPulsed || this.allKittensHappy) {
        kittenImg.setScale(2.28, 1.74);
        this.activeTweens.push(
          s.tweens.add({
            targets: kittenImg,
            scaleX: 2,
            scaleY: 2,
            duration: 280,
            ease: 'Back.Out',
          }),
        );
      }

      // Playful hop / stretch / nap frame toggle timer
      let phase = slotIdx % KITTEN_ANIM_CYCLE.length;
      const timer = s.time.addEvent({
        delay: 1550 + (slotIdx % 3) * 320,
        loop: true,
        callback: () => {
          if (!kittenImg || !kittenImg.active) return;
          phase = (phase + 1) % KITTEN_ANIM_CYCLE.length;
          kittenImg.setFrame(getKittenFrame(kitten.coat, KITTEN_ANIM_CYCLE[phase]));
        },
      });
      this.activeTimers.push(timer);
    }

    // Top-right affection heart readout (`♥15`) neatly beside ears
    root.add(
      makePixelText(s, sx + sw - 3, sy + 7, `♥${kitten.affection}`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ff9ec2',
        originX: 1,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // Kitten name (EN/VI)
    const displayName = lang === 'vi' ? kitten.nameVi : kitten.name;
    root.add(
      clampPixelText(
        makePixelText(s, cx, sy + 38, displayName, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#fff6df',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        sw - 6,
      ),
    );

    // Compact color-coded trait perk label
    const traitInfo = getShortTraitLabel(kitten.trait, lang);
    root.add(
      clampPixelText(
        makePixelText(s, cx, sy + 48, traitInfo.label, {
          font: 'pixel_sm_outline',
          size: 13,
          color: traitInfo.color,
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
        sw - 6,
      ),
    );

    // Interactive hit area to pet kitten directly
    let slotPressed = false;
    const hit = s.add
      .rectangle(cx, sy + Math.round(sh / 2), sw, sh, 0x000000, 0)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => {
      drawSlot(true);
      sound.uiHover();
      if (kittenImg && kittenImg.active) {
        kittenImg.setFrame(getKittenFrame(kitten.coat, 1));
      }
    });
    hit.on('pointerout', () => {
      slotPressed = false;
      drawSlot(false);
      if (kittenImg && kittenImg.active) {
        kittenImg.setFrame(getKittenFrame(kitten.coat, 0));
      }
    });
    hit.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      slotPressed = true;
      sound.unlock();
      ev.stopPropagation();
    });
    hit.on('pointerup', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
      if (!slotPressed) return;
      slotPressed = false;
      const res = store.petKitten(kitten.id);
      if (!res.ok) return;
      sound.kittenMew();
      this.pulseKittenId = kitten.id;
      this.callbacks.onChanged();
      this.render();
      this.spawnFloatBurst(
        cx,
        sy + 12,
        `+${res.affectionGain}♥ +${res.coinGift}g`,
        '#ffb5d4',
      );
    });
    root.add(hit);
  }

  private renderEmptyCushion(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): void {
    const s = this.scene;
    const cx = sx + Math.round(sw / 2);
    const py = sy + 21;

    const g = s.add.graphics();
    g.fillStyle(0x1c1420, 0.9);
    g.fillRect(sx, sy, sw, sh);
    g.fillStyle(0x4d3630, 0.85);
    g.fillRect(sx + 1, sy + 1, sw - 2, sh - 2);
    g.fillStyle(0x22161d, 0.96);
    g.fillRect(sx + 2, sy + 2, sw - 4, sh - 4);

    // Soft dashed pillow cushion silhouette (`26x18` rounded-pixel dash strokes)
    g.fillStyle(0x302029, 0.65);
    g.fillCircle(cx, py, 10);
    g.fillStyle(0x6e544c, 0.85);
    const left = cx - 12;
    const right = cx + 11;
    const top = py - 8;
    const bot = py + 8;
    for (let dx = left + 2; dx <= right - 4; dx += 5) {
      g.fillRect(dx, top, 3, 1);
      g.fillRect(dx, bot, 3, 1);
    }
    for (let dy = top + 2; dy <= bot - 4; dy += 4) {
      g.fillRect(left, dy, 1, 2);
      g.fillRect(right, dy, 1, 2);
    }
    // Cute corner cushion tuft dots
    g.fillRect(left + 1, top + 1, 1, 1);
    g.fillRect(right - 1, top + 1, 1, 1);
    g.fillRect(left + 1, bot - 1, 1, 1);
    g.fillRect(right - 1, bot - 1, 1, 1);
    root.add(g);

    root.add(
      makePixelText(s, cx, py - 1, '+', {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#8f776c',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    root.add(
      makePixelText(s, cx, sy + 42, lang === 'vi' ? 'TRỐNG' : 'EMPTY', {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#76625b',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );
  }

  private renderCoatCard(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    cx: number,
    cy: number,
    cw: number,
    ch: number,
    coat: KittenCoatDef,
    isFirstDiscount: boolean,
    isFull: boolean,
    coins: number,
  ): void {
    const s = this.scene;
    const price = isFirstDiscount ? Math.round(coat.cost * 0.5) : coat.cost;
    const canAfford = !isFull && coins >= price;
    const coatName = lang === 'vi' ? coat.nameVi : coat.name;

    const g = s.add.graphics();
    // Subtle card shadow
    g.fillStyle(0x110a14, 0.45);
    g.fillRect(cx + 1, cy + 1, cw, ch);
    // Dark outline
    g.fillStyle(0x1c1420, 1);
    g.fillRect(cx, cy, cw, ch);
    // Bevel rim
    g.fillStyle(isFirstDiscount && canAfford ? 0xd9a84e : 0x7d5336, 1);
    g.fillRect(cx + 1, cy + 1, cw - 2, ch - 2);
    // Interior walnut fill
    g.fillStyle(0x2b1c24, 1);
    g.fillRect(cx + 2, cy + 2, cw - 4, ch - 4);
    // Top subtle highlight
    g.fillStyle(0xffe6bd, 0.14);
    g.fillRect(cx + 2, cy + 2, cw - 4, 1);
    // Left coat accent swatch strip
    g.fillStyle(coat.accentHex, 1);
    g.fillRect(cx + 3, cy + 5, 2, ch - 10);
    // Soft concentric cushion circle under preview kitten
    const artX = cx + 22;
    const artY = cy + 23;
    g.fillStyle(coat.accentHex, 0.12);
    g.fillCircle(artX, artY + 4, 14);
    g.fillStyle(0x402a36, 0.9);
    g.fillCircle(artX, artY + 5, 10);
    g.fillStyle(0x1c1420, 0.36);
    g.fillEllipse(artX, artY + 12, 22, 6);
    root.add(g);

    // 2x scaled (32x32) kitten preview
    if (s.textures.exists('kittens_sheet')) {
      root.add(
        s.add
          .image(artX, artY - 1, 'kittens_sheet', getKittenFrame(coat.id, 0))
          .setScale(2),
      );
    }

    const colCX = cx + 83;
    const colMaxW = 82;

    if (isFirstDiscount) {
      root.add(
        clampPixelText(
          makePixelText(s, colCX, cy + 9, coatName, {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#fff4dc',
            originX: 0.5,
            originY: 0.5,
            align: 'center',
            letterSpacing: 0,
          }),
          colMaxW,
        ),
      );
      root.add(
        makePixelText(s, colCX, cy + 19, lang === 'vi' ? '★ GIẢM 50%!' : '★ 50% OFF!', {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe46b',
          originX: 0.5,
          originY: 0.5,
          align: 'center',
          letterSpacing: 0,
        }),
      );
    } else {
      root.add(
        clampPixelText(
          makePixelText(s, colCX, cy + 13, coatName, {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#fff4dc',
            originX: 0.5,
            originY: 0.5,
            align: 'center',
            letterSpacing: 0,
          }),
          colMaxW,
        ),
      );
    }

    const btnLabel = isFull
      ? lang === 'vi'
        ? `ĐẦY ${MAX_ADOPTED_KITTENS}/${MAX_ADOPTED_KITTENS}`
        : `FULL ${MAX_ADOPTED_KITTENS}/${MAX_ADOPTED_KITTENS}`
      : `${t(lang, 'adoptBtn')} ${price}g`;

    const btnY = isFirstDiscount ? cy + 34 : cy + 32;
    const btnH = isFirstDiscount ? 16 : 17;

    root.add(
      makeWoodButton(s, {
        x: colCX,
        y: btnY,
        w: 82,
        h: btnH,
        label: btnLabel,
        fontSize: 8,
        fillHex: canAfford ? 0x2f6b47 : 0x3b2c32,
        hoverHex: canAfford ? 0x3f875c : 0x45343b,
        borderHex: canAfford ? (isFirstDiscount ? 0xffd54a : 0x8ce09b) : 0x634f56,
        textColor: canAfford ? '#fff8e2' : isFull ? '#9c8f94' : '#d6a3a3',
        onClick: () => {
          const res = store.adoptKitten(coat.id);
          if (!res.ok || !res.kitten) {
            const msg =
              res.reason === 'full'
                ? lang === 'vi'
                  ? 'Đầy 6/6 mèo con!'
                  : 'Nursery full (6/6)!'
                : lang === 'vi'
                  ? `Cần ${price}g!`
                  : `Need ${price}g!`;
            this.spawnFloatBurst(colCX, btnY - 12, msg, '#ff9e9e');
            return;
          }
          sound.kittenMew();
          this.pulseKittenId = res.kitten.id;
          const newIdx = store.state.nursery.kittens.length - 1;
          const kName = lang === 'vi' ? res.kitten.nameVi : res.kitten.name;
          this.callbacks.onChanged();
          this.render();
          this.spawnPulseRing(slotCenterX(newIdx), PANEL_Y + 80, coat.accentHex);
          this.spawnFloatBurst(slotCenterX(newIdx), PANEL_Y + 67, `★ ${kName}!`, '#ffe878');
        },
      }),
    );
  }

  private renderFestivalsTab(root: Phaser.GameObjects.Container, lang: Lang): void {
    const s = this.scene;
    const festState = store.state.festivals;
    const suggestedId = getSuggestedFestival();
    const suggestedDef = FESTIVAL_MAP[suggestedId];
    const suggestedActive = festState.activeFestival === suggestedId;

    // 1. Tonight's rotating featured festival banner (`y = 56..80`, `h = 24`)
    const banY = PANEL_Y + 31;
    const banH = 24;
    const banCY = banY + Math.floor(banH / 2);

    const banG = s.add.graphics();
    banG.fillStyle(0x1c1420, 1);
    banG.fillRect(INNER_X, banY, INNER_W, banH);
    banG.fillStyle(0xc9964a, 1);
    banG.fillRect(INNER_X + 1, banY + 1, INNER_W - 2, banH - 2);
    banG.fillStyle(0x321f38, 1);
    banG.fillRect(INNER_X + 2, banY + 2, INNER_W - 4, banH - 4);
    banG.fillStyle(0xffe8a6, 0.16);
    banG.fillRect(INNER_X + 2, banY + 2, INNER_W - 4, 1);
    // Concentric warm lantern glow behind mini icon (no fillRect halos!)
    banG.fillStyle(suggestedDef.glowHex, 0.1);
    banG.fillCircle(INNER_X + 14, banCY, 9);
    banG.fillStyle(suggestedDef.glowHex, 0.22);
    banG.fillCircle(INNER_X + 14, banCY, 6);
    root.add(banG);

    if (suggestedDef.propFrame !== undefined && s.textures.exists('festival_props')) {
      root.add(
        s.add
          .image(INNER_X + 14, banCY, 'festival_props', suggestedDef.propFrame)
          .setScale(0.5),
      );
    }

    const sugName = lang === 'vi' ? suggestedDef.nameVi : suggestedDef.name;
    const banLabel =
      lang === 'vi'
        ? `GỢI Ý TỐI NAY: ${sugName} ★`
        : `TONIGHT'S FEATURE: ${sugName} ★`;

    root.add(
      clampPixelText(
        makePixelText(s, INNER_X + 27, banCY - 1, banLabel, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe88a',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
        292,
      ),
    );

    // Quick-host button inside banner right edge
    const quickW = 68;
    const quickCX = INNER_X + INNER_W - 5 - Math.round(quickW / 2);
    root.add(
      makeWoodButton(s, {
        x: quickCX,
        y: banCY,
        w: quickW,
        h: 16,
        label: suggestedActive ? t(lang, 'activeTag') : t(lang, 'hostBtn'),
        fontSize: 8,
        fillHex: suggestedActive ? 0x2f6b47 : 0x7d4b2a,
        hoverHex: suggestedActive ? 0x3b8257 : 0x9e5f36,
        borderHex: 0xffd54a,
        textColor: suggestedActive ? '#e3ffea' : '#fff8d4',
        onClick: () => {
          if (store.state.festivals.activeFestival === suggestedId) return;
          this.activateFestival(suggestedDef, quickCX, banCY - 8, lang);
        },
      }),
    );

    // 2. Generous `2 cols x 2 rows` festival cards (`cardW = 196, cardH = 72`)
    const startY = PANEL_Y + 61;
    const cardW = 196;
    const cardH = 72;
    const gapX = 8;
    const gapY = 6;

    FESTIVALS.forEach((fest, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = INNER_X + col * (cardW + gapX);
      const cy = startY + row * (cardH + gapY);
      const isActive = festState.activeFestival === fest.id;
      const isSuggested = fest.id === suggestedId;
      const isClaimed =
        fest.id !== 'none' && festState.claimedKeepsakes.includes(fest.id);

      this.renderFestivalCard(root, lang, cx, cy, cardW, cardH, fest, isActive, isSuggested, isClaimed);
    });
  }

  private renderFestivalCard(
    root: Phaser.GameObjects.Container,
    lang: Lang,
    cx: number,
    cy: number,
    cw: number,
    ch: number,
    fest: FestivalDef,
    isActive: boolean,
    isSuggested: boolean,
    isClaimed: boolean,
  ): void {
    const s = this.scene;
    const borderHex = isActive ? 0xffd54a : isSuggested ? 0xc9964a : 0x7a5138;
    const fillHex = isActive ? 0x3b2638 : 0x2a1c26;

    const g = s.add.graphics();
    // Drop shadow
    g.fillStyle(0x110a14, 0.48);
    g.fillRect(cx + 1, cy + 2, cw, ch);
    // Dark outline
    g.fillStyle(0x1c1420, 1);
    g.fillRect(cx, cy, cw, ch);
    // Rim
    g.fillStyle(borderHex, 1);
    g.fillRect(cx + 1, cy + 1, cw - 2, ch - 2);
    // Inner hairline
    g.fillStyle(0x21141c, 1);
    g.fillRect(cx + 2, cy + 2, cw - 4, ch - 4);
    // Card interior
    g.fillStyle(fillHex, 1);
    g.fillRect(cx + 3, cy + 3, cw - 6, ch - 6);
    // Subtle top sheen
    g.fillStyle(isActive ? 0xffefad : 0xffe6bd, isActive ? 0.24 : 0.1);
    g.fillRect(cx + 3, cy + 3, cw - 6, 1);

    // Circular icon medallion with concentric evening glow
    const iconX = cx + 24;
    const iconY = cy + 25;
    g.fillStyle(0x1c1420, 1);
    g.fillCircle(iconX, iconY, 18);
    g.fillStyle(isActive ? 0xd9a84e : 0x5c3e47, 1);
    g.fillCircle(iconX, iconY, 17);
    g.fillStyle(0x1f1426, 1);
    g.fillCircle(iconX, iconY, 16);
    g.fillStyle(fest.glowHex, isActive ? 0.16 : 0.08);
    g.fillCircle(iconX, iconY, 14);
    g.fillStyle(fest.glowHex, isActive ? 0.24 : 0.13);
    g.fillCircle(iconX, iconY, 10);

    if (fest.propFrame === undefined) {
      // Handcrafted pixel crescent moon & twinkling stars for Quiet Evening
      g.fillStyle(0xffe8a3, 1);
      g.fillCircle(iconX - 1, iconY - 1, 7);
      g.fillStyle(0x1f1426, 1);
      g.fillCircle(iconX + 3, iconY - 3, 6);
      g.fillStyle(0xfff5cc, 0.95);
      g.fillRect(iconX + 6, iconY - 8, 2, 2);
      g.fillRect(iconX - 9, iconY + 6, 1, 1);
      g.fillRect(iconX + 8, iconY + 5, 1, 1);
      g.fillStyle(0x2f4738, 0.9);
      g.fillEllipse(iconX, iconY + 11, 20, 6);
    }

    // Footer separator hairline (`y = cy + 47`)
    g.fillStyle(0x1c1420, 0.8);
    g.fillRect(cx + 7, cy + 46, cw - 14, 1);
    g.fillStyle(0xb57c49, 0.3);
    g.fillRect(cx + 7, cy + 47, cw - 14, 1);
    root.add(g);

    if (fest.propFrame !== undefined && s.textures.exists('festival_props')) {
      const propImg = s.add.image(iconX, iconY, 'festival_props', fest.propFrame);
      root.add(propImg);
      if (isActive) {
        this.activeTweens.push(
          s.tweens.add({
            targets: propImg,
            y: iconY - 2,
            duration: 980,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.InOut',
          }),
        );
      }
    }

    // Card title (EN/VI)
    const titleStr = lang === 'vi' ? fest.nameVi : fest.name;
    const titleTxt = makePixelText(s, cx + 46, cy + 12, titleStr, {
      font: 'pixel_sm_outline',
      size: 13,
      color: fest.accentHex,
      originX: 0,
      originY: 0.5,
      letterSpacing: 0,
    });
    clampPixelText(titleTxt, 140);
    root.add(titleTxt);

    // Subtle right-aligned TONIGHT star badge if it fits cleanly beside title
    if (isSuggested) {
      const tagStr = lang === 'vi' ? '★ TỐI NAY' : '★ TONIGHT';
      const titleRight = cx + 46 + titleTxt.getTextBounds(false).local.width;
      const tagTxt = makePixelText(s, cx + cw - 7, cy + 12, tagStr, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe46b',
        originX: 1,
        originY: 0.5,
        letterSpacing: 0,
      });
      const tagLeft = cx + cw - 7 - tagTxt.getTextBounds(false).local.width;
      if (tagLeft < titleRight + 5) {
        tagTxt.setText('★');
      }
      root.add(tagTxt);
    }

    // Short 2-line description (`lineSpacing: -4`, crisp padding above hairline `cy + 46`)
    const descStr = lang === 'vi' ? fest.descVi : fest.desc;
    const descMaxW = 143;
    const descTxt = makePixelText(s, cx + 46, cy + 20, descStr, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#e0d3c0',
      originX: 0,
      originY: 0,
      maxWidth: descMaxW,
      lineSpacing: -4,
      letterSpacing: 0,
    });
    if (descTxt.getTextBounds(false).local.height > 26 && s.cache.bitmapFont.exists('pixel_sm_plain')) {
      descTxt.destroy();
      const plainDesc = makePixelText(s, cx + 46, cy + 20, descStr, {
        font: 'pixel_sm_plain',
        size: 13,
        color: '#e0d3c0',
        originX: 0,
        originY: 0,
        maxWidth: descMaxW,
        lineSpacing: -4,
        letterSpacing: -1,
      });
      root.add(plainDesc);
    } else {
      root.add(descTxt);
    }

    // Footer left: Keepsake trophy pill (`x = cx + 6..126`, `y = cy + 50..66`, `h = 16`)
    const pillX = cx + 6;
    const pillY = cy + 50;
    const pillW = 120;
    const pillH = 16;
    const pillCY = pillY + Math.floor(pillH / 2);

    const pg = s.add.graphics();
    if (fest.id === 'none') {
      pg.fillStyle(0x1c1420, 0.85);
      pg.fillRect(pillX, pillY, pillW, pillH);
      pg.fillStyle(0x4b4659, 0.85);
      pg.fillRect(pillX + 1, pillY + 1, pillW - 2, pillH - 2);
      pg.fillStyle(0x211b29, 1);
      pg.fillRect(pillX + 2, pillY + 2, pillW - 4, pillH - 4);
      root.add(pg);

      root.add(
        clampPixelText(
          makePixelText(
            s,
            pillX + 6,
            pillCY - 1,
            lang === 'vi' ? '• Chế độ yên bình' : '• Peaceful Default',
            {
              font: 'pixel_sm_outline',
              size: 13,
              color: '#bfb3a8',
              originX: 0,
              originY: 0.5,
              letterSpacing: 0,
            },
          ),
          pillW - 10,
        ),
      );
    } else if (isClaimed) {
      pg.fillStyle(0x16211a, 1);
      pg.fillRect(pillX, pillY, pillW, pillH);
      pg.fillStyle(0x5eb87d, 0.95);
      pg.fillRect(pillX + 1, pillY + 1, pillW - 2, pillH - 2);
      pg.fillStyle(0x1c3024, 1);
      pg.fillRect(pillX + 2, pillY + 2, pillW - 4, pillH - 4);
      root.add(pg);

      const keepsakeName = lang === 'vi' ? fest.keepsakeVi : fest.keepsakeEn;
      const keepLabel = `✓ ${keepsakeName}`;
      const keepTxt = makePixelText(s, pillX + 5, pillCY - 1, keepLabel, {
        font: s.cache.bitmapFont.exists('pixel_sm_plain') ? 'pixel_sm_plain' : 'pixel_sm_outline',
        size: 13,
        color: '#c2ffd6',
        originX: 0,
        originY: 0.5,
        letterSpacing: 0,
      });
      fitPixelText(keepTxt, pillW - 8);
      clampPixelText(keepTxt, pillW - 8);
      root.add(keepTxt);
    } else {
      pg.fillStyle(0x1c1420, 1);
      pg.fillRect(pillX, pillY, pillW, pillH);
      pg.fillStyle(0xb8863d, 0.95);
      pg.fillRect(pillX + 1, pillY + 1, pillW - 2, pillH - 2);
      pg.fillStyle(0x332318, 1);
      pg.fillRect(pillX + 2, pillY + 2, pillW - 4, pillH - 4);
      root.add(pg);

      const rewardLabel =
        lang === 'vi'
          ? `★ +${fest.rewardCoins}g LẦN ĐẦU`
          : `★ +${fest.rewardCoins}g FIRST TIME`;
      root.add(
        clampPixelText(
          makePixelText(s, pillX + Math.round(pillW / 2), pillCY - 1, rewardLabel, {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#ffe07d',
            originX: 0.5,
            originY: 0.5,
            align: 'center',
            letterSpacing: 0,
          }),
          pillW - 8,
        ),
      );
    }

    // Footer right: ACTIVE ✓ / HOST ★ button (`w = 62, h = 16`)
    const btnW = 62;
    const btnCX = cx + cw - 5 - Math.round(btnW / 2);
    const btnLabel = isActive
      ? t(lang, 'activeTag')
      : fest.id === 'none'
        ? t(lang, 'use')
        : t(lang, 'hostBtn');

    root.add(
      makeWoodButton(s, {
        x: btnCX,
        y: pillCY,
        w: btnW,
        h: 16,
        label: btnLabel,
        fontSize: 8,
        fillHex: isActive ? 0x2f6b47 : fest.id === 'none' ? 0x3a4a63 : 0x7d4b2a,
        hoverHex: isActive ? 0x3a8055 : fest.id === 'none' ? 0x4c6080 : 0x9e5f36,
        borderHex: isActive ? 0xffd54a : fest.id === 'none' ? 0xa2b8d9 : 0xffd54a,
        textColor: isActive ? '#e3ffea' : '#fff8e0',
        onClick: () => {
          if (store.state.festivals.activeFestival === fest.id) return;
          this.activateFestival(fest, btnCX, pillCY - 14, lang);
        },
      }),
    );
  }

  private activateFestival(fest: FestivalDef, burstX: number, burstY: number, lang: Lang): void {
    const id: FestivalId = fest.id;
    const res = store.hostFestival(id);
    sound.festivalChime();
    if (res.rewardCoins > 0) {
      sound.coin();
    }
    this.callbacks.onChanged();
    this.render();
    if (res.rewardCoins > 0) {
      this.spawnFloatBurst(burstX - 10, burstY, `★ +${res.rewardCoins}g!`, '#ffe46b');
    } else {
      const fName = lang === 'vi' ? fest.nameVi : fest.name;
      this.spawnFloatBurst(burstX - 18, burstY, `✓ ${fName}`, fest.accentHex);
    }
  }

  private spawnPulseRing(x: number, y: number, colorHex: number): void {
    if (!this.root || !this.scene.sys.isActive()) return;
    const ring = this.scene.add.graphics({ x: Math.round(x), y: Math.round(y) });
    ring.lineStyle(2, colorHex, 0.95);
    ring.strokeCircle(0, 0, 10);
    ring.lineStyle(1, 0xfff5d6, 0.8);
    ring.strokeCircle(0, 0, 12);
    this.root.add(ring);
    this.callbacks.onMount?.(this.root);
    this.activeTweens.push(
      this.scene.tweens.add({
        targets: ring,
        scaleX: 1.9,
        scaleY: 1.9,
        alpha: 0,
        duration: 460,
        ease: 'Cubic.Out',
        onComplete: () => {
          if (ring.active) ring.destroy();
        },
      }),
    );
  }

  private spawnFloatBurst(
    x: number,
    y: number,
    msg: string,
    color = '#ffe878',
    delayMs = 0,
  ): void {
    if (!this.root || !this.scene.sys.isActive()) return;
    const safeX = Math.max(PANEL_X + 38, Math.min(PANEL_X + PANEL_W - 38, Math.round(x)));
    const safeY = Math.max(PANEL_Y + 18, Math.round(y));
    const toast = makePixelText(this.scene, safeX, safeY, msg, {
      font: 'pixel_sm_outline',
      size: 13,
      color,
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 0,
    });
    if (delayMs > 0) toast.setAlpha(0);
    this.root.add(toast);
    this.callbacks.onMount?.(this.root);
    this.activeTweens.push(
      this.scene.tweens.add({
        targets: toast,
        y: safeY - 16,
        alpha: { start: delayMs > 0 ? 0 : 1, from: 1, to: 0 },
        delay: delayMs,
        duration: 840,
        ease: 'Cubic.Out',
        onComplete: () => {
          if (toast.active) toast.destroy();
        },
      }),
    );
  }
}
