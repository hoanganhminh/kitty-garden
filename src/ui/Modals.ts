import Phaser from 'phaser';
import { ACHIEVEMENTS } from '../data/achievements.ts';
import { CAT_BREEDS, CAT_BREED_MAP, type CatBreedId } from '../data/cats.ts';
import { HATS, TRAILS, WEAPONS } from '../data/cosmetics.ts';
import { DECOR_CATALOG, type DecorCategory } from '../data/decor.ts';
import { FISH_CATALOG, FISH_MAP, RARITY_COLOR } from '../data/fish.ts';
import { t } from '../data/i18n.ts';
import { sound } from '../audio/SoundEngine.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { transitionToScene } from '../fx/PixelTransition.ts';
import { countClaimableQuests, getQuestProgress, type QuestMetric } from '../systems/dailyQuests.ts';
import { getCatCombatStats, getEffectiveBattleDeck, totalBagFishCount, xpNeededForLevel, type SkyMood } from '../systems/gameState.ts';
import {
  AMBIENT_CHANNELS,
  musicPickLabel,
  nextMusicPick,
  sanitizeAmbientMix,
  sanitizeMusicPick,
  type AmbientChannelId,
} from '../systems/jukebox.ts';
import { getActivePairBonds, getBondsForBreed, PAIR_BONDS } from '../systems/pairBonds.ts';
import { serializeState } from '../systems/saveSystem.ts';
import { SEASON_MAP, isValidSeason, nextSeason, type SeasonId } from '../systems/seasons.ts';
import { store } from '../systems/store.ts';
import { nextTouchMode } from '../systems/touchInput.ts';
import { getWeatherLabel, nextWeather } from '../systems/weather.ts';
import { openMusicSearch } from './MusicLibrary.ts';
import {
  createCatRig,
  drawWoodPanel,
  fitPixelText,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
  sanitizePixelText,
} from './PixelUi.ts';

export type ModalKind = 'wardrobe' | 'cats' | 'decor' | 'fishdex' | 'achievements' | 'settings';

export class ModalController {
  private scene: Phaser.Scene;
  private root: Phaser.GameObjects.Container | null = null;
  private activeKind: ModalKind | null = null;
  private wardrobeTab: 'hat' | 'weapon' | 'trail' = 'hat';
  private wardrobePage = 0;
  private decorCategory: 'all' | DecorCategory = 'all';
  private decorPage = 0;
  private catsPage = 0;
  private fishPage = 0;
  private achPage = 0;
  private achTab: 'trophies' | 'quests' = 'trophies';
  private resetConfirm = false;
  private onMutate?: () => void;

  constructor(scene: Phaser.Scene, onMutate?: () => void) {
    this.scene = scene;
    this.onMutate = onMutate;
  }

  isOpen(): boolean {
    return this.root !== null;
  }

  current(): ModalKind | null {
    return this.activeKind;
  }

  setAchTab(tab: 'trophies' | 'quests'): void {
    this.achTab = tab;
    if (this.activeKind === 'achievements' && this.root) {
      this.render();
    }
  }

  close(): void {
    if (this.root) {
      this.root.destroy(true);
      this.root = null;
    }
    this.activeKind = null;
    this.resetConfirm = false;
  }

  open(kind: ModalKind): void {
    if (this.activeKind === kind && this.root) {
      this.close();
      return;
    }
    this.activeKind = kind;
    this.resetConfirm = false;
    this.render();
  }

  refresh(): void {
    if (this.activeKind) this.render();
  }

  private render(): void {
    if (this.root) this.root.destroy(true);
    const kind = this.activeKind;
    if (!kind) return;

    const s = this.scene;
    const lang = store.state.settings.lang;
    const root = s.add.container(0, 0).setDepth(2000).setScrollFactor(0);
    this.root = root;

    // Dim backdrop blocking clicks underneath
    const dim = s.add
      .rectangle(240, 135, 480, 270, 0x100a14, 0.62)
      .setInteractive();
    dim.on('pointerup', () => this.close());
    root.add(dim);

    // Main wooden panel
    const px = 28;
    const py = 22;
    const pw = 424;
    const ph = 216;
    const panelBlocker = s.add.rectangle(240, py + ph / 2, pw, ph, 0x000000, 0).setInteractive();
    root.add(panelBlocker);

    const shadowG = s.add.graphics();
    shadowG.fillStyle(0x0c0712, 0.52);
    shadowG.fillRect(px + 3, py + 3, pw, ph);
    root.add(shadowG);

    if (s.textures.exists('ui_frames') && s.game.renderer.type === Phaser.WEBGL) {
      root.add(makeNineSlicePanel(s, px, py, pw, ph, 0));
    } else {
      const fallbackBg = s.add.graphics();
      drawWoodPanel(fallbackBg, px, py, pw, ph, 0x2f2027, 0x9b663d, 0.98);
      root.add(fallbackBg);
    }

    const g = s.add.graphics();
    // Recessed dark-walnut header ribbon inset neatly inside 8px 9-slice border
    g.fillStyle(0x472d2d, 0.94);
    g.fillRect(px + 5, py + 5, pw - 10, 21);
    g.fillStyle(0x1c1420, 1);
    g.fillRect(px + 5, py + 26, pw - 10, 1);
    root.add(g);

    // Top modal tabs (6 crisp tabs fitting comfortably left of coin badge!)
    const tabs: { id: ModalKind; label: string }[] = [
      { id: 'wardrobe', label: t(lang, 'wardrobe') },
      { id: 'cats', label: t(lang, 'cats') },
      { id: 'decor', label: t(lang, 'decor') },
      { id: 'fishdex', label: t(lang, 'dex') },
      { id: 'achievements', label: t(lang, 'trophies') },
      { id: 'settings', label: t(lang, 'settings') },
    ];
    tabs.forEach((tb, idx) => {
      const isAct = tb.id === kind;
      const btn = makeWoodButton(s, {
        x: px + 34 + idx * 57,
        y: py + 15,
        w: 54,
        h: 16,
        label: tb.label,
        fontSize: 5,
        fillHex: isAct ? 0x3f7a4c : 0x4f332c,
        hoverHex: isAct ? 0x4f915d : 0x6b4536,
        borderHex: isAct ? 0xf5c242 : 0x8c5a37,
        onClick: () => {
          this.activeKind = tb.id;
          this.render();
        },
      });
      root.add(btn);
    });

    // Coin badge + close X
    const coinTxt = fitPixelText(
      makePixelText(s, px + pw - 26, py + 15, `${store.state.coins}g`, {
        color: '#ffd54a',
        originX: 1,
        originY: 0.5,
      }),
      46,
      9,
    );
    root.add(coinTxt);

    root.add(
      makeWoodButton(s, {
        x: px + pw - 13,
        y: py + 15,
        w: 16,
        h: 16,
        label: 'X',
        fontSize: 7,
        fillHex: 0x8c3535,
        hoverHex: 0xb34444,
        onClick: () => this.close(),
      }),
    );

    if (kind === 'wardrobe') this.renderWardrobe(root, px + 10, py + 32);
    else if (kind === 'cats') this.renderCats(root, px + 10, py + 32);
    else if (kind === 'decor') this.renderDecor(root, px + 10, py + 32);
    else if (kind === 'fishdex') this.renderFishdex(root, px + 10, py + 32);
    else if (kind === 'achievements') this.renderAchievements(root, px + 10, py + 32);
    else if (kind === 'settings') this.renderSettings(root, px + 10, py + 32);
  }

  private renderDecor(root: Phaser.GameObjects.Container, x: number, y: number): void {
    const s = this.scene;
    const lang = store.state.settings.lang;
    const ownedCount = store.state.ownedDecor.length;
    const placedCount = store.state.placedDecor.length;

    const filtered =
      this.decorCategory === 'all'
        ? DECOR_CATALOG
        : DECOR_CATALOG.filter((d) => d.category === this.decorCategory);
    const ITEMS_PER_PAGE = 8;
    const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
    this.decorPage = Phaser.Math.Clamp(this.decorPage, 0, totalPages - 1);
    const pageItems = filtered.slice(this.decorPage * ITEMS_PER_PAGE, (this.decorPage + 1) * ITEMS_PER_PAGE);

    // Top sub-bar: 5 even-width category filter pills (>=7px inner padding/side in EN & VI, size 13, letterSpacing 0)
    const barY = y + 7;
    const filterPills: {
      id: 'all' | DecorCategory;
      label: string;
      cx: number;
      w: number;
      fill: number;
      hover: number;
    }[] = [
      { id: 'all', label: t(lang, 'catAll'), cx: x + 26, w: 52, fill: 0x3f7a4c, hover: 0x529960 },
      { id: 'cozy', label: t(lang, 'catCozy'), cx: x + 85, w: 58, fill: 0x8c562e, hover: 0xa86b3a },
      { id: 'nature', label: t(lang, 'catNature'), cx: x + 147, w: 58, fill: 0x3a6f47, hover: 0x4c8d5c },
      { id: 'water', label: t(lang, 'catWater'), cx: x + 206, w: 52, fill: 0x2f6378, hover: 0x3f809b },
      { id: 'fun', label: t(lang, 'catFun'), cx: x + 267, w: 62, fill: 0x754566, hover: 0x91577f },
    ];
    for (const fp of filterPills) {
      const isAct = this.decorCategory === fp.id;
      root.add(
        makeWoodButton(s, {
          x: fp.cx,
          y: barY,
          w: fp.w,
          h: 16,
          label: fp.label,
          fontSize: 6,
          fillHex: isAct ? fp.fill : 0x4a322c,
          hoverHex: isAct ? fp.hover : 0x634338,
          borderHex: isAct ? 0xf5c242 : 0x8c5a37,
          textColor: isAct ? '#fff8e2' : '#e6d7be',
          onClick: () => {
            if (this.decorCategory !== fp.id || this.decorPage !== 0) {
              this.decorCategory = fp.id;
              this.decorPage = 0;
              this.render();
            }
          },
        }),
      );
    }

    // Crisp right-aligned ◀ 1/3 ▶ pager (x+335..x+403, drop shadow flush at x+404)
    const canPage = totalPages > 1;
    root.add(
      makeWoodButton(s, {
        x: x + 345,
        y: barY,
        w: 20,
        h: 16,
        label: '◀',
        fontSize: 6,
        fillHex: canPage ? 0x5c3a28 : 0x382a2a,
        hoverHex: canPage ? 0x7d5034 : 0x382a2a,
        borderHex: canPage ? 0xb57c49 : 0x5e4a44,
        textColor: canPage ? '#fff5db' : '#8c7d78',
        onClick: () => {
          if (!canPage) return;
          this.decorPage = (this.decorPage - 1 + totalPages) % totalPages;
          this.render();
        },
      }),
    );
    root.add(
      makePixelText(s, x + 369, barY, `${this.decorPage + 1}/${totalPages}`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: canPage ? '#ffe794' : '#b8a894',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );
    root.add(
      makeWoodButton(s, {
        x: x + 393,
        y: barY,
        w: 20,
        h: 16,
        label: '▶',
        fontSize: 6,
        fillHex: canPage ? 0x5c3a28 : 0x382a2a,
        hoverHex: canPage ? 0x7d5034 : 0x382a2a,
        borderHex: canPage ? 0xb57c49 : 0x5e4a44,
        textColor: canPage ? '#fff5db' : '#8c7d78',
        onClick: () => {
          if (!canPage) return;
          this.decorPage = (this.decorPage + 1) % totalPages;
          this.render();
        },
      }),
    );

    // Bottom flavor & summary ribbon (updates dynamically when hovering any decor card; max VI quote 332px <= 404px)
    const ribG = s.add.graphics();
    ribG.fillStyle(0x1a111c, 0.78);
    ribG.fillRect(x, y + 162, 404, 14);
    ribG.fillStyle(0x6e4a35, 0.85);
    ribG.fillRect(x, y + 162, 404, 1);
    root.add(ribG);

    const defaultRibbon = sanitizePixelText(
      `${t(lang, 'decor')}: ${ownedCount}/${DECOR_CATALOG.length} • ${t(lang, 'placed')}: ${placedCount} • ${t(lang, 'decorHint')}`,
    );
    const ribbonTxt = makePixelText(s, x + 202, y + 169, defaultRibbon, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe28a',
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add(ribbonTxt);

    // 2 cols × 4 rows grid (8 items/page => 3 exact pages for all 24 decorations!)
    const cols = 2;
    const cw = 200;
    const ch = 33;
    pageItems.forEach((d, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = x + col * (cw + 4);
      const cy = y + 19 + row * (ch + 3);
      const owned = store.state.ownedDecor.includes(d.id);
      const placedEntry = store.state.placedDecor.find((p) => p.id === d.id);
      const isPlaced = placedEntry !== undefined;
      const isFlipped = Boolean(placedEntry?.flipX);
      const canBuy = store.state.coins >= d.cost;

      const cg = s.add.graphics();
      cg.fillStyle(0x1c1420, 1);
      cg.fillRect(cx, cy, cw, ch);
      cg.fillStyle(isPlaced ? 0x35533b : owned ? 0x3f2f35 : 0x261d24, 1);
      cg.fillRect(cx + 1, cy + 1, cw - 2, ch - 2);
      // Subtle recessed preview slot for razor-sharp 1:1 32×32 decor sprite
      cg.fillStyle(0x160f1a, 0.36);
      cg.fillRect(cx + 2, cy + 1, 31, ch - 2);
      if (isPlaced) {
        cg.lineStyle(1, 0xf5c242, 0.95);
        cg.strokeRect(cx + 0.5, cy + 0.5, cw - 1, ch - 1);
      }
      root.add(cg);

      // BootScene loads original 8 under 'decor_sheet' (fallback 'decor') and expansion 16 under 'decor_2'
      const sheetKey =
        d.sheet === 'decor_2'
          ? 'decor_2'
          : s.textures.exists('decor_sheet')
            ? 'decor_sheet'
            : 'decor';
      if (s.textures.exists(sheetKey)) {
        const spr = s.add.image(cx + 18, cy + 17, sheetKey, d.frame).setScale(1).setFlipX(isFlipped);
        if (!owned) spr.setTint(0x7c7080);
        root.add(spr);
      }

      // Hover zone across preview + text (stops cleanly before action buttons so clicks never collide)
      const hoverW = owned && placedEntry ? 122 : 145;
      const hoverZone = s.add
        .rectangle(cx + 1 + hoverW / 2, cy + Math.floor(ch / 2), hoverW, ch - 2, 0x000000, 0)
        .setInteractive();
      hoverZone.on('pointerover', () => {
        if (!ribbonTxt.active) return;
        ribbonTxt.setText(sanitizePixelText(`“${lang === 'vi' ? d.flavorVi : d.flavor}”`)).setTint(0xfff0c8);
      });
      hoverZone.on('pointerout', () => {
        if (!ribbonTxt.active) return;
        ribbonTxt.setText(defaultRibbon).setTint(0xffe28a);
      });
      root.add(hoverZone);

      root.add(
        makePixelText(s, cx + 35, cy + 9, lang === 'vi' ? d.nameVi : d.name, {
          font: 'pixel_sm_outline',
          size: 13,
          color: isPlaced ? '#ffe794' : '#fff2d8',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );
      root.add(
        makePixelText(
          s,
          cx + 35,
          cy + 23,
          `+${d.moodBonus} ♥ • ${d.interaction.toUpperCase()}${d.hasGlow ? ' ✨' : ''}`,
          {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#c4e3b8',
            originX: 0,
            originY: 0.5,
            letterSpacing: 0,
          },
        ),
      );

      if (owned && placedEntry) {
        // Side-by-side even-pixel FLIP/LẬT + HIDE/CẤT buttons (h=18 fits full 13px VI diacritics cleanly!)
        root.add(
          makeWoodButton(s, {
            x: cx + 142,
            y: cy + 16,
            w: 34,
            h: 18,
            label: t(lang, 'flipDecor'),
            fontSize: 6,
            fillHex: isFlipped ? 0x2e6e7a : 0x3b4859,
            hoverHex: isFlipped ? 0x3c8c9c : 0x4f6178,
            borderHex: isFlipped ? 0x9ce2f2 : 0x88adc2,
            textColor: isFlipped ? '#ffe994' : '#e6f4fa',
            onClick: () => {
              if (store.toggleDecorFlip(d.id) !== null) {
                sound.uiClick();
                this.onMutate?.();
                this.render();
              }
            },
          }),
        );
        root.add(
          makeWoodButton(s, {
            x: cx + 179,
            y: cy + 16,
            w: 34,
            h: 18,
            label: t(lang, 'hide'),
            fontSize: 6,
            fillHex: 0x5c4b3a,
            hoverHex: 0x7a624a,
            borderHex: 0xf5c242,
            onClick: () => {
              const res = store.buyOrToggleDecor(d.id, d.cost, d.slotX, d.slotY);
              if (res.ok) {
                sound.uiClick();
                this.onMutate?.();
                this.render();
              }
            },
          }),
        );
      } else {
        const btnLabel = isPlaced ? t(lang, 'hide') : owned ? t(lang, 'place') : `${d.cost}g`;
        root.add(
          makeWoodButton(s, {
            x: cx + 172,
            y: cy + 16,
            w: 48,
            h: 18,
            label: btnLabel,
            fontSize: 6,
            fillHex: isPlaced ? 0x5c4b3a : owned ? 0x3b7854 : canBuy ? 0x8f6624 : 0x3e3236,
            hoverHex: isPlaced ? 0x7a624a : owned ? 0x4d996d : canBuy ? 0xb5812e : 0x3e3236,
            borderHex: isPlaced || owned || canBuy ? 0xf5c242 : 0x6b514a,
            onClick: () => {
              const res = store.buyOrToggleDecor(d.id, d.cost, d.slotX, d.slotY);
              if (res.ok) {
                if (res.bought) {
                  sound.coin();
                  spawnParticleBurst(s, cx + 18, cy + 17, 2, 7, 0xffe478, 28, 2500);
                } else {
                  sound.uiClick();
                }
                this.onMutate?.();
                this.render();
              }
            },
          }),
        );
      }
    });
  }

  private renderWardrobe(root: Phaser.GameObjects.Container, x: number, y: number): void {
    const s = this.scene;
    const lang = store.state.settings.lang;
    const catId = store.state.selectedCatId;
    const cat = store.state.cats[catId] ?? store.state.cats.mochi;
    const breed = CAT_BREED_MAP[cat.breedId];
    const stats = getCatCombatStats(cat);

    // Left preview stage box
    const box = s.add.graphics();
    drawWoodPanel(box, x, y, 114, 174, 0x3b4d38, 0x7d5034, 1);
    // Cute ground patch inside preview
    box.fillStyle(0x5f7d3a, 1);
    box.fillRect(x + 8, y + 84, 98, 22);
    root.add(box);

    const heroLabel = `${lang === 'vi' ? breed.nameVi : breed.name} Lv.${cat.level}`;
    const heroLg = makePixelText(s, x + 57, y + 14, heroLabel, {
      font: 'pixel_lg_outline',
      color: '#ffe28a',
      originX: 0.5,
      originY: 0.5,
      align: 'center',
    });
    if (heroLg.getTextBounds(false).local.width > 104) {
      heroLg.setLetterSpacing(-1);
      if (heroLg.getTextBounds(false).local.width > 104) {
        heroLg.destroy();
        root.add(
          fitPixelText(
            makePixelText(s, x + 57, y + 14, heroLabel, {
              color: '#ffe28a',
              originX: 0.5,
              originY: 0.5,
              align: 'center',
            }),
            104,
          ),
        );
      } else {
        root.add(heroLg);
      }
    } else {
      root.add(heroLg);
    }

    const rig = createCatRig(s, x + 57, y + 96, cat, 2.2);
    rig.setFrame(0);
    root.add(rig.container);

    // Subtle preview idle animation
    const timer = s.time.addEvent({
      delay: 420,
      loop: true,
      callback: () => {
        if (!rig.body.active) {
          timer.remove();
          return;
        }
        const f = Math.floor(s.time.now / 420) % 2;
        rig.setFrame(f);
      },
    });
    root.once('destroy', () => timer.remove());

    root.add(
      fitPixelText(
        makePixelText(s, x + 57, y + 118, `HP ${stats.maxHp}  ATK ${stats.atk}`, {
          color: '#fff2d6',
          originX: 0.5,
          originY: 0.5,
        }),
        102,
        9,
      ),
    );
    root.add(
      fitPixelText(
        makePixelText(s, x + 57, y + 131, `CRIT ${Math.round(stats.critChance * 100)}%  ♥ ${cat.bond}`, {
          color: '#ffbfd0',
          originX: 0.5,
          originY: 0.5,
        }),
        102,
        9,
      ),
    );

    // Owned cat switcher arrows
    if (store.state.ownedCats.length > 1) {
      const idx = store.state.ownedCats.indexOf(cat.breedId);
      const cycle = (dir: number) => {
        const nextIdx = (idx + dir + store.state.ownedCats.length) % store.state.ownedCats.length;
        store.selectCat(store.state.ownedCats[nextIdx]);
        this.onMutate?.();
        this.render();
      };
      root.add(makeWoodButton(s, { x: x + 22, y: y + 154, w: 28, h: 18, label: '◀', fontSize: 8, onClick: () => cycle(-1) }));
      root.add(
        makePixelText(s, x + 57, y + 154, `${idx + 1}/${store.state.ownedCats.length}`, {
          color: '#f5e4c3',
          originX: 0.5,
          originY: 0.5,
        }),
      );
      root.add(makeWoodButton(s, { x: x + 92, y: y + 154, w: 28, h: 18, label: '▶', fontSize: 8, onClick: () => cycle(1) }));
    } else {
      root.add(
        fitPixelText(
          makePixelText(s, x + 57, y + 154, t(lang, 'recruitMore'), {
            color: '#d5c9b0',
            originX: 0.5,
            originY: 0.5,
          }),
          102,
          9,
        ),
      );
    }

    // Right slot sub-tabs (generous +6px width on HATS & ARMOR so right 'R' has crisp breathing room!)
    const rx = x + 122;
    const slotTabs: { id: 'hat' | 'weapon' | 'trail'; label: string; cx: number; w: number }[] = [
      { id: 'hat', label: t(lang, 'hatsArmor'), cx: rx + 39, w: 77 },
      { id: 'weapon', label: t(lang, 'weapons'), cx: rx + 111, w: 62 },
      { id: 'trail', label: t(lang, 'auraTrails'), cx: rx + 182, w: 74 },
    ];
    slotTabs.forEach((st) => {
      const act = this.wardrobeTab === st.id;
      root.add(
        makeWoodButton(s, {
          x: st.cx,
          y: y + 10,
          w: st.w,
          h: 17,
          label: st.label,
          fontSize: 5,
          fillHex: act ? 0x6e4f91 : 0x4b3233,
          borderHex: act ? 0xf5c242 : 0x7d5034,
          onClick: () => {
            this.wardrobeTab = st.id;
            this.wardrobePage = 0;
            this.render();
          },
        }),
      );
    });

    const items =
      this.wardrobeTab === 'hat'
        ? HATS.map((h) => ({
            id: h.id,
            name: lang === 'vi' ? h.nameVi : h.name,
            cost: h.cost,
            owned: store.state.ownedHats.includes(h.id),
            equipped: cat.hatId === h.id,
            sub: h.hpBonus || h.atkBonus ? `+${h.hpBonus}HP +${h.atkBonus}ATK` : t(lang, 'classic'),
            sheet: (h.sheet ?? 'hats_sheet') as string,
            frame: h.frame,
            tint: 0xffffff,
          }))
        : this.wardrobeTab === 'weapon'
          ? WEAPONS.map((w) => ({
              id: w.id,
              name: lang === 'vi' ? w.nameVi : w.name,
              cost: w.cost,
              owned: store.state.ownedWeapons.includes(w.id),
              equipped: cat.weaponId === w.id,
              sub: w.atkBonus ? `+${w.atkBonus}ATK +${Math.round(w.critBonus * 100)}%C` : t(lang, 'gentle'),
              sheet: (w.sheet ?? 'weapons_sheet') as string,
              frame: w.frame,
              tint: 0xffffff,
            }))
          : TRAILS.map((tr) => ({
              id: tr.id,
              name: lang === 'vi' ? tr.nameVi : tr.name,
              cost: tr.cost,
              owned: store.state.ownedTrails.includes(tr.id),
              equipped: cat.trailId === tr.id,
              sub: tr.particleFrame >= 0 ? t(lang, 'stepFx') : t(lang, 'clean'),
              sheet: 'particles',
              frame: Math.max(0, tr.particleFrame),
              tint: tr.tint,
            }));

    const perPage = 10;
    const totalPages = Math.max(1, Math.ceil(items.length / perPage));
    this.wardrobePage = Phaser.Math.Clamp(this.wardrobePage, 0, totalPages - 1);
    if (totalPages > 1) {
      root.add(
        makeWoodButton(s, {
          x: rx + 236,
          y: y + 10,
          w: 18,
          h: 16,
          label: '◀',
          fontSize: 5,
          onClick: () => {
            this.wardrobePage = (this.wardrobePage - 1 + totalPages) % totalPages;
            this.render();
          },
        }),
      );
      root.add(
        makePixelText(s, rx + 254, y + 10, `${this.wardrobePage + 1}/${totalPages}`, {
          color: '#ffe794',
          originX: 0.5,
          originY: 0.5,
        }),
      );
      root.add(
        makeWoodButton(s, {
          x: rx + 271,
          y: y + 10,
          w: 18,
          h: 16,
          label: '▶',
          fontSize: 5,
          onClick: () => {
            this.wardrobePage = (this.wardrobePage + 1) % totalPages;
            this.render();
          },
        }),
      );
    }

    const cols = 2;
    const cw = 136;
    const ch = 28;
    const slice = items.slice(this.wardrobePage * perPage, (this.wardrobePage + 1) * perPage);
    slice.forEach((it, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = rx + col * (cw + 6);
      const cy = y + 24 + row * (ch + 3);
      const cg = s.add.graphics();
      cg.fillStyle(0x1c1420, 1);
      cg.fillRect(cx, cy, cw, ch);
      cg.fillStyle(it.equipped ? 0x3b6144 : 0x3d2a33, 1);
      cg.fillRect(cx + 1, cy + 1, cw - 2, ch - 2);
      if (it.equipped) {
        cg.lineStyle(1, 0xf5c242, 1);
        cg.strokeRect(cx + 0.5, cy + 0.5, cw - 1, ch - 1);
      }
      root.add(cg);

      if (it.id !== 'none') {
        const icon = s.add
          .image(cx + 15, cy + 14, it.sheet, it.frame)
          .setScale(it.sheet === 'particles' ? 2 : 0.85)
          .setTint(it.tint);
        root.add(icon);
      }

      root.add(
        fitPixelText(
          makePixelText(s, cx + 27, cy + 8, it.name, {
            color: '#fff5dc',
            originX: 0,
            originY: 0.5,
          }),
          70,
          8,
        ),
      );
      root.add(
        fitPixelText(
          makePixelText(s, cx + 27, cy + 20, it.sub, {
            color: '#c7e3b1',
            originX: 0,
            originY: 0.5,
          }),
          70,
          8,
        ),
      );

      const canAfford = it.owned || store.state.coins >= it.cost;
      const btnLabel = it.equipped ? '✓' : it.owned ? t(lang, 'equip') : `${it.cost}g`;
      root.add(
        makeWoodButton(s, {
          x: cx + cw - 20,
          y: cy + 14,
          w: 34,
          h: 16,
          label: btnLabel,
          fontSize: 5,
          fillHex: it.equipped ? 0x2f6b3c : it.owned ? 0x4c6882 : canAfford ? 0x8a6124 : 0x473a3d,
          hoverHex: it.equipped ? 0x3c824b : canAfford ? 0xa8792e : 0x473a3d,
          onClick: () => {
            const res = store.buyOrEquip(cat.breedId, this.wardrobeTab, it.id);
            if (res.ok) {
              if (res.bought) {
                sound.coin();
                spawnParticleBurst(s, x + 57, y + 72, 2, 7, 0xffe478, 34, 2500);
              } else {
                sound.meow();
              }
              this.onMutate?.();
              this.render();
            }
          },
        }),
      );
    });
  }

  private renderCats(root: Phaser.GameObjects.Container, x: number, y: number): void {
    const s = this.scene;
    const lang = store.state.settings.lang;
    const bagCount = totalBagFishCount(store.state);
    const ownedSet = new Set<string>(store.state.ownedCats);
    const activeDeck = getEffectiveBattleDeck(store.state);
    const deckSet = new Set<string>(activeDeck);
    const bondRoster = Array.from(new Set<string>([...activeDeck, store.state.selectedCatId]));
    const activeBonds = getActivePairBonds(bondRoster);
    const activeBondIds = new Set(activeBonds.map((b) => b.id));

    // Active 6-Slot Squad Deck counter pill ([x+0..x+54], fits 'DECK 6/6' 41px & 'ĐỘI 6/6' 35px @ ls=0!)
    const deckPillG = s.add.graphics();
    const deckFull = activeDeck.length >= 6;
    deckPillG.fillStyle(0x1c1420, 1);
    deckPillG.fillRect(x, y - 2, 54, 14);
    deckPillG.fillStyle(deckFull ? 0x2f543d : 0x303b48, 1);
    deckPillG.fillRect(x + 1, y - 1, 52, 12);
    deckPillG.lineStyle(1, deckFull ? 0x7ce696 : 0x8bb6d9, 0.95);
    deckPillG.strokeRect(x + 0.5, y - 1.5, 53, 13);
    root.add(deckPillG);
    root.add(
      makePixelText(s, x + 27, y + 5, `${t(lang, 'deckLabel')} ${activeDeck.length}/6`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: deckFull ? '#ffe47a' : '#d8f5e0',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    // 1-click Squad Deck presets: BAL / FAST (CÂN / NHANH)
    root.add(
      makeWoodButton(s, {
        x: x + 74,
        y: y + 5,
        w: 32,
        h: 14,
        label: t(lang, 'deckPresetBal'),
        fontSize: 5,
        fillHex: 0x3b6252,
        hoverHex: 0x4c7e6a,
        borderHex: 0x86c9a8,
        onClick: () => {
          store.applySquadPreset('balanced');
          sound.comboChime(4);
          this.onMutate?.();
          this.render();
        },
      }),
    );
    root.add(
      makeWoodButton(s, {
        x: x + 114,
        y: y + 5,
        w: 40,
        h: 14,
        label: t(lang, 'deckPresetFast'),
        fontSize: 5,
        fillHex: 0x6b4b2f,
        hoverHex: 0x875f3c,
        borderHex: 0xf2b96d,
        onClick: () => {
          store.applySquadPreset('fast');
          sound.comboChime(6);
          this.onMutate?.();
          this.render();
        },
      }),
    );

    // Compact owned + fish bag summary ([x+140..~x+228])
    root.add(
      makePixelText(
        s,
        x + 140,
        y + 5,
        lang === 'vi'
          ? `${store.state.ownedCats.length}/${CAT_BREEDS.length} • Cá:${bagCount}`
          : `${store.state.ownedCats.length}/${CAT_BREEDS.length} • Fish:${bagCount}`,
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe28a',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        },
      ),
    );

    // Active Pair Bonds rose-gold counter pill ([x+240..x+322], fits '♥ BONDS: 6/6' 61px & '♥ CẶP: 6/6' 49px @ ls=0!)
    const pillG = s.add.graphics();
    const hasAnyBond = activeBonds.length > 0;
    pillG.fillStyle(0x1c1420, 1);
    pillG.fillRect(x + 240, y - 2, 82, 14);
    pillG.fillStyle(hasAnyBond ? 0x4d2539 : 0x2f212b, 1);
    pillG.fillRect(x + 241, y - 1, 80, 12);
    pillG.lineStyle(1, hasAnyBond ? 0xf2a6be : 0x73596a, 0.95);
    pillG.strokeRect(x + 240.5, y - 1.5, 81, 13);
    root.add(pillG);
    root.add(
      makePixelText(s, x + 281, y + 5, `♥ ${t(lang, 'activeBondsShort')}: ${activeBonds.length}/${PAIR_BONDS.length}`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: hasAnyBond ? '#ffe47a' : '#d9b2c6',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );

    const firstFishId = Object.keys(store.state.fishBag).find((k) => (store.state.fishBag[k] ?? 0) > 0);

    const perPage = 8;
    const totalPages = Math.max(1, Math.ceil(CAT_BREEDS.length / perPage));
    this.catsPage = Phaser.Math.Clamp(this.catsPage, 0, totalPages - 1);
    if (totalPages > 1) {
      root.add(
        makeWoodButton(s, {
          x: x + 340,
          y: y + 5,
          w: 20,
          h: 14,
          label: '◀',
          fontSize: 5,
          onClick: () => {
            this.catsPage = (this.catsPage - 1 + totalPages) % totalPages;
            this.render();
          },
        }),
      );
      root.add(
        makePixelText(s, x + 364, y + 5, `${this.catsPage + 1}/${totalPages}`, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe794',
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );
      root.add(
        makeWoodButton(s, {
          x: x + 388,
          y: y + 5,
          w: 20,
          h: 14,
          label: '▶',
          fontSize: 5,
          onClick: () => {
            this.catsPage = (this.catsPage + 1) % totalPages;
            this.render();
          },
        }),
      );
    }

    // Bottom 2-line witty Bio + Pair Bond synergy ribbon (defaults to selected hero cat, updates on hover!)
    const ribG = s.add.graphics();
    ribG.fillStyle(0x1a111c, 0.86);
    ribG.fillRect(x, y + 149, 404, 26);
    ribG.fillStyle(0xb5748c, 0.88);
    ribG.fillRect(x, y + 149, 404, 1);
    root.add(ribG);

    const shortPartnerLabel = (partnerId: string): string => {
      const def = CAT_BREED_MAP[partnerId as CatBreedId];
      if (!def) return partnerId;
      if (lang !== 'vi') return def.name;
      if (partnerId === 'mochi') return 'Mochi';
      if (partnerId === 'matcha') return 'Matcha';
      return def.nameVi;
    };

    const formatCatRibbon = (breedId: CatBreedId): { bioLine: string; bondLine: string; bondActive: boolean } => {
      const def = CAT_BREED_MAP[breedId] ?? CAT_BREEDS[0];
      const nm = lang === 'vi' ? def.nameVi : def.name;
      const bio = lang === 'vi' ? def.bioVi : def.bio;
      const bonds = getBondsForBreed(def.id);
      const anyActive = bonds.some((b) => activeBondIds.has(b.id));
      let bondLine = '';
      if (bonds.length === 1) {
        const b = bonds[0];
        const partnerId = b.breeds[0] === def.id ? b.breeds[1] : b.breeds[0];
        const pDef = CAT_BREED_MAP[partnerId as CatBreedId];
        const pName = pDef ? (lang === 'vi' ? pDef.nameVi : pDef.name) : partnerId;
        const bName = lang === 'vi' ? b.nameVi : b.name;
        const bTag = lang === 'vi' ? b.shortTagVi : b.shortTag;
        const mark = activeBondIds.has(b.id) ? ' ✓' : '';
        bondLine =
          lang === 'vi'
            ? `♥ ${bName} (${bTag}) • ${pName}${mark}`
            : `♥ ${bName} (${bTag}) w/ ${pName}${mark}`;
      } else if (bonds.length > 1) {
        bondLine = bonds
          .map((b) => {
            const partnerId = b.breeds[0] === def.id ? b.breeds[1] : b.breeds[0];
            const bName = lang === 'vi' ? b.nameVi : b.name;
            const bTag = lang === 'vi' ? b.shortTagVi : b.shortTag;
            const lead = activeBondIds.has(b.id) ? '✓' : '♥';
            return `${lead} ${bName} ${bTag} (${shortPartnerLabel(partnerId)})`;
          })
          .join(' · ');
      }
      return {
        bioLine: sanitizePixelText(`${nm}: “${bio}”`),
        bondLine: sanitizePixelText(bondLine),
        bondActive: anyActive,
      };
    };

    const defaultBreedId: CatBreedId = CAT_BREED_MAP[store.state.selectedCatId] ? store.state.selectedCatId : 'mochi';
    const initRibbon = formatCatRibbon(defaultBreedId);
    const bioRibbonTxt = makePixelText(s, x + 202, y + 156, initRibbon.bioLine, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff0d4',
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 0,
    });
    const bondRibbonTxt = makePixelText(s, x + 202, y + 169, initRibbon.bondLine, {
      font: 'pixel_sm_outline',
      size: 13,
      color: initRibbon.bondActive ? '#ffe47a' : '#d9b2c6',
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 0,
    });
    root.add([bioRibbonTxt, bondRibbonTxt]);

    const applyRibbon = (breedId: CatBreedId) => {
      if (!bioRibbonTxt.active || !bondRibbonTxt.active) return;
      const info = formatCatRibbon(breedId);
      bioRibbonTxt.setText(info.bioLine);
      bondRibbonTxt.setText(info.bondLine).setTint(info.bondActive ? 0xffe47a : 0xd9b2c6);
    };

    const catSlice = CAT_BREEDS.slice(this.catsPage * perPage, (this.catsPage + 1) * perPage);
    catSlice.forEach((breed, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = x + col * 206;
      const cy = y + 14 + row * 34;
      const owned = ownedSet.has(breed.id);
      const inst = store.state.cats[breed.id];
      const isSelected = store.state.selectedCatId === breed.id;
      const inDeck = owned && deckSet.has(breed.id);
      const hasActiveCatBond = getBondsForBreed(breed.id).some((b) => activeBondIds.has(b.id));

      const cg = s.add.graphics();
      cg.fillStyle(0x1c1420, 1);
      cg.fillRect(cx, cy, 198, 32);
      cg.fillStyle(isSelected ? 0x3b5842 : inDeck ? 0x35443c : owned ? 0x3f2d34 : 0x261c22, 1);
      cg.fillRect(cx + 1, cy + 1, 196, 30);
      cg.fillStyle(0x160f1a, 0.34);
      cg.fillRect(cx + 1, cy + 1, 30, 30);
      if (isSelected || inDeck) {
        cg.lineStyle(1, isSelected ? 0xf5c242 : 0x68cf84, 1);
        cg.strokeRect(cx + 0.5, cy + 0.5, 197, 31);
      }
      root.add(cg);

      const preview = s.add.image(cx + 16, cy + 16, 'cats_sheet', breed.rowIndex * 6).setScale(1.0);
      if (!owned) preview.setTint(0x6d6170);
      else if (breed.tint !== undefined) preview.setTint(breed.tint);
      root.add(preview);

      // Tiny corner ♥ bond badge: glowing gold when partner is also active in deck!
      root.add(
        makePixelText(s, cx + 27, cy + 6, '♥', {
          font: 'pixel_sm_outline',
          size: 13,
          color: hasActiveCatBond ? '#ffe47a' : '#7a6375',
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );

      // Hover zone strictly left of card action buttons to preview witty bio + synergy
      const hoverW = owned ? 113 : 144;
      const hoverZone = s.add.rectangle(cx + 1 + hoverW / 2, cy + 16, hoverW, 30, 0x000000, 0).setInteractive();
      hoverZone.on('pointerover', () => applyRibbon(breed.id));
      hoverZone.on('pointerout', () => applyRibbon(defaultBreedId));
      root.add(hoverZone);

      const title = lang === 'vi' ? breed.nameVi : breed.name;
      const shortRole = breed.roleLabel.split(' ').slice(-1)[0] ?? breed.roleLabel;
      const fullUnowned = `${title} (${breed.roleLabel})`;
      const unownedLabel = fullUnowned.length > 18 ? `${title} (${shortRole})` : fullUnowned;
      root.add(
        fitPixelText(
          makePixelText(
            s,
            cx + 33,
            cy + 8,
            owned ? `${title} Lv.${inst.level}` : unownedLabel,
            { color: owned ? '#ffe794' : '#b8a9bd', originX: 0, originY: 0.5, letterSpacing: 0 },
          ),
          owned ? 80 : 108,
          8,
        ),
      );

      if (owned && inst) {
        const st = getCatCombatStats(inst);
        const need = xpNeededForLevel(inst.level);
        root.add(
          fitPixelText(
            makePixelText(s, cx + 33, cy + 18, `HP${st.maxHp} ATK${st.atk} ${st.deployCost}⚡`, {
              color: '#e8e0cf',
              originX: 0,
              originY: 0.5,
              letterSpacing: 0,
            }),
            80,
            8,
          ),
        );
        // Tiny XP bar
        const xg = s.add.graphics();
        xg.fillStyle(0x1c1420, 1);
        xg.fillRect(cx + 33, cy + 25, 79, 4);
        xg.fillStyle(0x69b578, 1);
        xg.fillRect(cx + 34, cy + 26, Math.round(77 * Math.min(1, inst.xp / need)), 2);
        root.add(xg);

        // Compact 6-Slot Squad Deck toggle ('IN' / '+') — [cx+115..cx+131] (w=16, avail=10 >= 'IN' 10px!)
        root.add(
          makeWoodButton(s, {
            x: cx + 123,
            y: cy + 16,
            w: 16,
            h: 18,
            label: inDeck ? 'IN' : '+',
            fontSize: 5,
            fillHex: inDeck ? 0x2f6b47 : 0x3b3240,
            hoverHex: inDeck ? 0x3d875a : 0x524659,
            borderHex: inDeck ? 0x7ce696 : 0x7d6e82,
            textColor: inDeck ? '#eaffef' : '#cfc5d4',
            onClick: () => {
              const r = store.toggleSquadDeck(breed.id);
              if (r.ok) {
                sound.uiClick();
                this.onMutate?.();
                this.render();
              } else if (r.reason === 'full') {
                sound.mothBonk();
                spawnFloatingText(s, cx + 123, cy + 4, t(lang, 'deckFull'), '#ff9e9e', 7);
              } else if (r.reason === 'min_one') {
                sound.mothBonk();
                spawnFloatingText(s, cx + 123, cy + 4, '1/6 MIN!', '#ffd57a', 7);
              }
            },
          }),
        );

        // FEED / CHO ĂN — [cx+132..cx+172] (w=40, avail=34 >= 'CHO ĂN' 33px!)
        root.add(
          makeWoodButton(s, {
            x: cx + 152,
            y: cy + 16,
            w: 40,
            h: 18,
            label: t(lang, 'feed'),
            fontSize: 5,
            fillHex: firstFishId ? 0x3b7858 : 0x42383b,
            hoverHex: firstFishId ? 0x4c9970 : 0x42383b,
            onClick: () => {
              if (!firstFishId) return;
              const r = store.feed(breed.id, firstFishId);
              if (r.ok) {
                if (r.leveledUp) sound.levelUp();
                else sound.meow();
                spawnFloatingText(
                  s,
                  cx + 152,
                  cy + 6,
                  r.leveledUp ? `LEVEL ${r.newLevel}!` : `+${r.xpGain} XP`,
                  r.leveledUp ? '#ffd54a' : '#9ef0a6',
                  7,
                );
                this.onMutate?.();
                this.render();
              }
            },
          }),
        );

        // Hero select ★ / USE — [cx+173..cx+197] (w=24, avail=18 >= 'USE' 17px!)
        root.add(
          makeWoodButton(s, {
            x: cx + 185,
            y: cy + 16,
            w: 24,
            h: 18,
            label: isSelected ? '★' : 'USE',
            fontSize: 5,
            fillHex: isSelected ? 0x8f6c28 : 0x4d5d7a,
            onClick: () => {
              store.selectCat(breed.id);
              this.onMutate?.();
              this.render();
            },
          }),
        );
      } else {
        root.add(
          fitPixelText(
            makePixelText(s, cx + 33, cy + 20, `HP${breed.baseHp} ATK${breed.baseAtk} ${breed.deployCost}⚡`, {
              color: '#9d8fa3',
              originX: 0,
              originY: 0.5,
              letterSpacing: 0,
            }),
            108,
            8,
          ),
        );
        const canBuy = store.state.coins >= breed.cost;
        root.add(
          makeWoodButton(s, {
            x: cx + 170,
            y: cy + 16,
            w: 44,
            h: 18,
            label: `${breed.cost}g`,
            fontSize: 6,
            fillHex: canBuy ? 0x8f6624 : 0x3d3135,
            hoverHex: canBuy ? 0xb3812f : 0x3d3135,
            borderHex: canBuy ? 0xf5c242 : 0x69504a,
            onClick: () => {
              if (store.recruit(breed.id as CatBreedId)) {
                sound.levelUp();
                spawnParticleBurst(s, cx + 22, cy + 18, 0, 7, 0xff9ec2, 30, 2500);
                this.onMutate?.();
                this.render();
              }
            },
          }),
        );
      }
    });
  }

  private renderFishdex(root: Phaser.GameObjects.Container, x: number, y: number): void {
    const s = this.scene;
    const lang = store.state.settings.lang;
    const found = Object.keys(store.state.fishDex).length;
    const bagCount = totalBagFishCount(store.state);
    let bagValue = 0;
    for (const [fid, qty] of Object.entries(store.state.fishBag)) {
      bagValue += (FISH_MAP[fid]?.sellValue ?? 0) * qty;
    }

    root.add(
      fitPixelText(
        makePixelText(
          s,
          x + 2,
          y + 8,
          `${t(lang, 'discovered')}: ${found}/${FISH_CATALOG.length}  •  ${t(lang, 'bag')}: ${bagCount}`,
          { color: '#ffe28a', originX: 0, originY: 0.5 },
        ),
        208,
        9,
      ),
    );

    const perPage = 12;
    const totalPages = Math.max(1, Math.ceil(FISH_CATALOG.length / perPage));
    this.fishPage = Phaser.Math.Clamp(this.fishPage, 0, totalPages - 1);

    root.add(
      makeWoodButton(s, {
        x: x + 224,
        y: y + 8,
        w: 20,
        h: 16,
        label: '◀',
        fontSize: 6,
        onClick: () => {
          this.fishPage = (this.fishPage - 1 + totalPages) % totalPages;
          this.render();
        },
      }),
    );
    root.add(
      makePixelText(s, x + 248, y + 8, `${this.fishPage + 1}/${totalPages}`, {
        color: '#ffe794',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    root.add(
      makeWoodButton(s, {
        x: x + 272,
        y: y + 8,
        w: 20,
        h: 16,
        label: '▶',
        fontSize: 6,
        onClick: () => {
          this.fishPage = (this.fishPage + 1) % totalPages;
          this.render();
        },
      }),
    );

    root.add(
      makeWoodButton(s, {
        x: x + 346,
        y: y + 8,
        w: 108,
        h: 17,
        label: bagCount > 0 ? `${t(lang, 'sellAll')} (+${bagValue}g)` : `${t(lang, 'sellAll')} (0)`,
        fontSize: 5,
        fillHex: bagCount > 0 ? 0x8a6124 : 0x44393b,
        hoverHex: bagCount > 0 ? 0xb07c2c : 0x44393b,
        borderHex: bagCount > 0 ? 0xf5c242 : 0x6e5549,
        onClick: () => {
          const r = store.sellAllFish();
          if (r.coinsEarned > 0) {
            sound.coin();
            spawnFloatingText(s, x + 346, y + 2, `+${r.coinsEarned}g!`, '#ffd54a', 8);
            this.onMutate?.();
            this.render();
          }
        },
      }),
    );

    const cols = 3;
    const cw = 130;
    const ch = 36;
    const slice = FISH_CATALOG.slice(this.fishPage * perPage, (this.fishPage + 1) * perPage);
    slice.forEach((f, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = x + col * (cw + 7);
      const cy = y + 21 + row * (ch + 3);
      const entry = store.state.fishDex[f.id];
      const inBag = store.state.fishBag[f.id] ?? 0;

      const cg = s.add.graphics();
      cg.fillStyle(0x1c1420, 1);
      cg.fillRect(cx, cy, cw, ch);
      cg.fillStyle(entry ? 0x263c4a : 0x1e222b, 1);
      cg.fillRect(cx + 1, cy + 1, cw - 2, ch - 2);
      if (entry) {
        cg.fillStyle(Phaser.Display.Color.HexStringToColor(RARITY_COLOR[f.rarity]).color, 1);
        cg.fillRect(cx + 1, cy + 1, 3, ch - 2);
      }
      root.add(cg);

      const sheetKey = f.sheet ?? 'fish_sheet';
      const icon = s.add.image(cx + 19, cy + 18, sheetKey, f.frame).setScale(1.08);
      if (!entry) icon.setTint(0x10131c);
      else if (entry.hasShiny) icon.setTint(0xffe985);
      root.add(icon);

      const badge = entry?.hasShiny ? '★ ' : '';
      const name = entry ? `${badge}${lang === 'vi' ? f.nameVi : f.name}` : '???';
      root.add(
        fitPixelText(
          makePixelText(s, cx + 35, cy + 7, name, {
            color: entry ? RARITY_COLOR[f.rarity] : '#6f7885',
            originX: 0,
            originY: 0.5,
          }),
          91,
          8,
        ),
      );
      const crownTag = entry?.bestCrown === 'KING' ? ' ★KING' : entry?.bestCrown ? ` [${entry.bestCrown}]` : '';
      root.add(
        fitPixelText(
          makePixelText(
            s,
            cx + 35,
            cy + 18,
            entry ? `x${entry.caughtCount} • ${entry.bestWeight}kg${crownTag}` : f.rarity.toUpperCase(),
            { color: '#c4d8e0', originX: 0, originY: 0.5 },
          ),
          91,
          8,
        ),
      );
      root.add(
        fitPixelText(
          makePixelText(
            s,
            cx + 35,
            cy + 29,
            entry ? `${f.sellValue}g/+${f.xpValue}XP${inBag > 0 ? ` [${inBag}]` : ''}` : t(lang, 'catchToUnlock'),
            { color: inBag > 0 ? '#ffe57f' : '#8aa5b0', originX: 0, originY: 0.5 },
          ),
          91,
        ),
      );
    });
  }

  private renderAchievements(root: Phaser.GameObjects.Container, x: number, y: number): void {
    const s = this.scene;
    const lang = store.state.settings.lang;
    const board = store.getDailyQuests();
    const claimable = countClaimableQuests(board, store.state.stats);
    const isQuests = this.achTab === 'quests';

    // Header sub-tab toggle: TROPHIES / DAILY QUESTS (with glowing badge dot when claimable!)
    root.add(
      makeWoodButton(s, {
        x: x + 42,
        y: y + 6,
        w: 80,
        h: 15,
        label: lang === 'vi' ? 'THÀNH TỰU' : 'TROPHIES',
        fontSize: 5.5,
        fillHex: !isQuests ? 0x705626 : 0x3b2c2a,
        borderHex: !isQuests ? 0xf5c242 : 0x7a5c44,
        onClick: () => {
          this.achTab = 'trophies';
          this.render();
        },
      }),
    );
    root.add(
      makeWoodButton(s, {
        x: x + 132,
        y: y + 6,
        w: 92,
        h: 15,
        label: lang === 'vi' ? 'NHIỆM VỤ NGÀY' : 'DAILY QUESTS',
        fontSize: 5.5,
        fillHex: isQuests ? 0x3e6b4a : 0x3b2c2a,
        borderHex: isQuests ? 0xf5c242 : claimable > 0 ? 0xffd54a : 0x7a5c44,
        onClick: () => {
          this.achTab = 'quests';
          this.render();
        },
      }),
    );
    if (claimable > 0) {
      const dot = s.add.graphics();
      dot.fillStyle(0x1c1420, 1);
      dot.fillCircle(x + 175, y + 1, 4);
      dot.fillStyle(0xff5e6c, 1);
      dot.fillCircle(x + 175, y + 1, 3);
      dot.fillStyle(0xffe88a, 1);
      dot.fillCircle(x + 174, y, 1);
      root.add(dot);
    }

    if (isQuests) {
      const claimedCount = board.quests.filter((q) => q.claimed).length;
      root.add(
        makePixelText(s, x + 402, y + 6, `${board.dateKey}  •  ${claimedCount}/${board.quests.length}`, {
          color: '#ffe794',
          originX: 1,
          originY: 0.5,
        }),
      );

      const metricIcons: Record<QuestMetric, number> = {
        totalPets: 2,
        totalFishCaught: 4,
        totalFishFed: 1,
        totalBattlesWon: 3,
        totalGrassRustles: 9,
        totalGrassSecrets: 6,
        perfectBentosCooked: 0,
      };

      const cw = 404;
      const ch = 42;
      board.quests.forEach((q, idx) => {
        const cy = y + 22 + idx * (ch + 7);
        const prog = getQuestProgress(q, store.state.stats);
        const ready = prog.done && !q.claimed;
        const pct = Math.max(0, Math.min(1, prog.current / prog.goal));

        // Cozy 9-slice parchment noticeboard card (frame 1) with dark espresso pixel_sm_plain text!
        const sh = s.add.graphics();
        sh.fillStyle(0x140d18, 0.45);
        sh.fillRect(x + 2, cy + 2, cw, ch);
        root.add(sh);

        const useNs = s.textures.exists('ui_frames') && s.game.renderer.type === Phaser.WEBGL;
        if (useNs) {
          const nsCard = makeNineSlicePanel(s, x, cy, cw, ch, 1);
          if (q.claimed) nsCard.setTint(0xd7e6cc);
          else if (ready) nsCard.setTint(0xfff6dc);
          root.add(nsCard);
        }

        const cg = s.add.graphics();
        if (!useNs) {
          cg.fillStyle(0x1c1420, 1);
          cg.fillRect(x, cy, cw, ch);
          cg.fillStyle(ready ? 0xf5c242 : q.claimed ? 0x6f9468 : 0x8f5d38, 1);
          cg.fillRect(x + 1, cy + 1, cw - 2, ch - 2);
          cg.fillStyle(q.claimed ? 0xd2dec4 : ready ? 0xfff3d4 : 0xf2e3c4, 1);
          cg.fillRect(x + 3, cy + 3, cw - 6, ch - 6);
        } else if (ready) {
          cg.lineStyle(1, 0xf5c242, 0.95);
          cg.strokeRect(x + 1.5, cy + 1.5, cw - 3, ch - 3);
        }
        // Subtle warm parchment inner accent bar on left
        cg.fillStyle(ready ? 0xf5b942 : q.claimed ? 0x7da372 : 0xb57c49, 0.34);
        cg.fillRect(x + 5, cy + 5, 32, ch - 10);
        // Medallion socket
        cg.fillStyle(0x2c1d24, 1);
        cg.fillCircle(x + 21, cy + ch / 2, 11);
        cg.fillStyle(ready ? 0x4f3b18 : q.claimed ? 0x2f4530 : 0x3b2a26, 1);
        cg.fillCircle(x + 21, cy + ch / 2, 9);
        // Progress bar trough
        const barX = x + 46;
        const barY = cy + 25;
        const barW = 212;
        const barH = 9;
        cg.fillStyle(0x2c1d24, 1);
        cg.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
        cg.fillStyle(0x47352b, 1);
        cg.fillRect(barX, barY, barW, barH);
        const fillW = Math.round(barW * pct);
        if (fillW > 0) {
          cg.fillStyle(q.claimed ? 0x5ca864 : ready ? 0xe8a82e : 0xd98a2b, 1);
          cg.fillRect(barX, barY, fillW, barH);
          cg.fillStyle(q.claimed ? 0x8ef096 : 0xffe46b, 1);
          cg.fillRect(barX, barY + 1, fillW, 3);
        }
        root.add(cg);

        if (s.textures.exists('icons')) {
          const ic = s.add.image(x + 21, cy + ch / 2, 'icons', metricIcons[q.metric]).setScale(0.85);
          if (q.claimed) ic.setAlpha(0.75);
          root.add(ic);
        }

        // Quest title (razor-sharp dark espresso pixel_sm_plain on cream parchment!)
        root.add(
          fitPixelText(
            makePixelText(s, x + 46, cy + 12, lang === 'vi' ? q.titleVi : q.title, {
              font: 'pixel_sm_plain',
              color: q.claimed ? 0x2f4d30 : 0x3b2621,
              originX: 0,
              originY: 0.5,
            }),
            214,
            9,
          ),
        );

        // Reward pill text
        root.add(
          makePixelText(s, x + 306, cy + 12, `+${q.rewardCoins}g`, {
            color: q.claimed ? '#a8d9a4' : '#ffd54a',
            originX: 1,
            originY: 0.5,
          }),
        );

        // Progress counter beside bar (pixel_sm_plain dark ink on parchment!)
        root.add(
          makePixelText(s, barX + barW + 6, barY + 4, `${prog.current}/${prog.goal}`, {
            font: 'pixel_sm_plain',
            color: q.claimed ? 0x2f4d30 : 0x3b2621,
            originX: 0,
            originY: 0.5,
          }),
        );

        // Right status / CLAIM button
        if (ready) {
          root.add(
            makeWoodButton(s, {
              x: x + 356,
              y: cy + ch / 2,
              w: 78,
              h: 22,
              label: lang === 'vi' ? 'NHẬN THƯỞNG' : 'CLAIM!',
              fontSize: 5.5,
              fillHex: 0x3b7a46,
              hoverHex: 0x4d995a,
              borderHex: 0xffe066,
              textColor: '#fffbe6',
              onClick: () => {
                const earned = store.claimDailyQuest(q.id);
                if (earned > 0) {
                  sound.coin();
                  const allClaimed = board.quests.every((item) => item.claimed);
                  if (allClaimed) sound.victory();
                  spawnFloatingText(s, x + 356, cy + 4, `+${earned}g!`, '#ffd54a', 9);
                  this.onMutate?.();
                  this.render();
                }
              },
            }),
          );
        } else {
          const pillG = s.add.graphics();
          pillG.fillStyle(0x1c1420, 0.85);
          pillG.fillRect(x + 317, cy + ch / 2 - 10, 78, 20);
          pillG.fillStyle(q.claimed ? 0x385e3c : 0x5c483d, 1);
          pillG.fillRect(x + 318, cy + ch / 2 - 9, 76, 18);
          root.add(pillG);
          root.add(
            fitPixelText(
              makePixelText(
                s,
                x + 356,
                cy + ch / 2 - 1,
                q.claimed
                  ? lang === 'vi' ? '✓ XONG' : '✓ DONE'
                  : lang === 'vi' ? 'ĐANG LÀM' : 'IN PROGRESS',
                { color: q.claimed ? '#a8f5a6' : '#e6d8c3', originX: 0.5, originY: 0.5 },
              ),
              70,
              8,
            ),
          );
        }
      });

      root.add(
        fitPixelText(
          makePixelText(
            s,
            x + 202,
            y + 170,
            lang === 'vi'
              ? 'Nhiệm vụ tự động làm mới mỗi ngày • Hoàn thành mọi nơi trong Vườn Mèo!'
              : 'Quests refresh automatically each day • Complete anywhere in Kitty Garden!',
            { color: '#e8dcc8', originX: 0.5, originY: 0.5 },
          ),
          398,
          9,
        ),
      );
      return;
    }

    const done = store.state.unlockedAchievements.length;
    root.add(
      makePixelText(s, x + 250, y + 6, `${done} / ${ACHIEVEMENTS.length}`, {
        color: '#ffd54a',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    // Single-column wide cards (6/page, 404x24) so every EN & VI description stays 1:1 native 13px with zero clipping!
    const perPage = 6;
    const totalPages = Math.max(1, Math.ceil(ACHIEVEMENTS.length / perPage));
    this.achPage = Phaser.Math.Clamp(this.achPage, 0, totalPages - 1);

    if (totalPages > 1) {
      root.add(
        makeWoodButton(s, {
          x: x + 332,
          y: y + 6,
          w: 22,
          h: 15,
          label: '◀',
          fontSize: 6,
          onClick: () => {
            this.achPage = (this.achPage - 1 + totalPages) % totalPages;
            this.render();
          },
        }),
      );
      root.add(
        makePixelText(s, x + 358, y + 6, `${this.achPage + 1}/${totalPages}`, {
          color: '#ffe794',
          originX: 0.5,
          originY: 0.5,
        }),
      );
      root.add(
        makeWoodButton(s, {
          x: x + 384,
          y: y + 6,
          w: 22,
          h: 15,
          label: '▶',
          fontSize: 6,
          onClick: () => {
            this.achPage = (this.achPage + 1) % totalPages;
            this.render();
          },
        }),
      );
    }

    const cw = 404;
    const ch = 24;
    const pageList = ACHIEVEMENTS.slice(this.achPage * perPage, (this.achPage + 1) * perPage);
    pageList.forEach((a, idx) => {
      const cx = x;
      const cy = y + 19 + idx * (ch + 3);
      const unlocked = store.state.unlockedAchievements.includes(a.id);

      const cg = s.add.graphics();
      cg.fillStyle(0x1c1420, 1);
      cg.fillRect(cx, cy, cw, ch);
      cg.fillStyle(unlocked ? 0x3f4c34 : 0x261d26, 1);
      cg.fillRect(cx + 1, cy + 1, cw - 2, ch - 2);
      if (unlocked) {
        cg.lineStyle(1, 0xf5c242, 0.9);
        cg.strokeRect(cx + 0.5, cy + 0.5, cw - 1, ch - 1);
      }
      root.add(cg);

      const ic = s.add.image(cx + 14, cy + 12, 'icons', a.iconFrame).setScale(0.85);
      if (!unlocked) ic.setTint(0x564c5c);
      root.add(ic);

      root.add(
        fitPixelText(
          makePixelText(s, cx + 28, cy + 7, lang === 'vi' ? a.titleVi : a.title, {
            color: unlocked ? '#ffe794' : '#b2a6bd',
            originX: 0,
            originY: 0.5,
          }),
          320,
        ),
      );
      root.add(
        fitPixelText(
          makePixelText(s, cx + 28, cy + 17, lang === 'vi' ? a.descVi : a.desc, {
            color: unlocked ? '#d4e8c4' : '#897e94',
            originX: 0,
            originY: 0.5,
          }),
          320,
        ),
      );
      root.add(
        makePixelText(s, cx + cw - 8, cy + 12, unlocked ? '✓' : `+${a.rewardCoins}g`, {
          color: unlocked ? '#8ef08e' : '#f5c242',
          originX: 1,
          originY: 0.5,
        }),
      );
    });
  }

  private renderSettings(root: Phaser.GameObjects.Container, x: number, y: number): void {
    const s = this.scene;
    const cfg = store.state.settings;
    const lang = cfg.lang;

    // 2-column compact top grid (rows 0..4, step 16px, h=14) leaving generous room for Jukebox, Foley & 2×5 Story Replay!
    const colLabelX = [x + 8, x + 210] as const;
    const colCtrlCx = [x + 153, x + 357] as const;
    const rowY = (r: number) => y + 4 + r * 16;

    const addSliderCell = (
      col: 0 | 1,
      rowIdx: number,
      label: string,
      valueText: string,
      onMinus: () => void,
      onPlus: () => void,
    ) => {
      const ry = rowY(rowIdx);
      const cx = colCtrlCx[col];
      root.add(
        makePixelText(s, colLabelX[col], ry, label, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#fff4dc',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );
      root.add(
        makeWoodButton(s, {
          x: cx - 31,
          y: ry,
          w: 20,
          h: 14,
          label: '-',
          fontSize: 8,
          onClick: () => {
            onMinus();
            this.render();
          },
        }),
      );
      root.add(
        makePixelText(s, cx, ry, valueText, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffd54a',
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );
      root.add(
        makeWoodButton(s, {
          x: cx + 31,
          y: ry,
          w: 20,
          h: 14,
          label: '+',
          fontSize: 8,
          onClick: () => {
            onPlus();
            this.render();
          },
        }),
      );
    };

    const addToggleCell = (
      col: 0 | 1,
      rowIdx: number,
      label: string,
      valueText: string,
      onToggle: () => void,
      style?: { fillHex?: number; borderHex?: number; textColor?: string },
    ) => {
      const ry = rowY(rowIdx);
      root.add(
        makePixelText(s, colLabelX[col], ry, label, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#fff4dc',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        }),
      );
      root.add(
        makeWoodButton(s, {
          x: colCtrlCx[col],
          y: ry,
          w: 82,
          h: 14,
          label: valueText,
          fontSize: 6,
          fillHex: style?.fillHex ?? 0x456b58,
          borderHex: style?.borderHex ?? 0xb57c49,
          textColor: style?.textColor ?? '#fff5db',
          onClick: () => {
            onToggle();
            this.onMutate?.();
            this.render();
          },
        }),
      );
    };

    // Row 0: BGM volume | SFX volume
    addSliderCell(
      0,
      0,
      t(lang, 'music'),
      cfg.muted ? t(lang, 'muted') : `${Math.round(cfg.bgmVolume * 100)}%`,
      () => store.updateSettings({ muted: false, bgmVolume: Math.max(0, Math.round((cfg.bgmVolume - 0.15) * 100) / 100) }),
      () => store.updateSettings({ muted: false, bgmVolume: Math.min(1, Math.round((cfg.bgmVolume + 0.15) * 100) / 100) }),
    );
    addSliderCell(
      1,
      0,
      t(lang, 'sfx'),
      cfg.muted ? t(lang, 'muted') : `${Math.round(cfg.sfxVolume * 100)}%`,
      () => store.updateSettings({ muted: false, sfxVolume: Math.max(0, Math.round((cfg.sfxVolume - 0.15) * 100) / 100) }),
      () => store.updateSettings({ muted: false, sfxVolume: Math.min(1, Math.round((cfg.sfxVolume + 0.15) * 100) / 100) }),
    );

    // Row 1: Audio mute | Screen shake
    addToggleCell(
      0,
      1,
      t(lang, 'audio'),
      cfg.muted ? t(lang, 'offMuted') : t(lang, 'on'),
      () => store.updateSettings({ muted: !cfg.muted }),
      { fillHex: cfg.muted ? 0x6b353b : 0x3b6e4c },
    );
    addToggleCell(
      1,
      1,
      t(lang, 'shake'),
      cfg.screenShake ? t(lang, 'on') : t(lang, 'off'),
      () => store.updateSettings({ screenShake: !cfg.screenShake }),
      { fillHex: cfg.screenShake ? 0x456b58 : 0x423a42 },
    );

    // Row 2: Sky mood | Weather
    const moods: SkyMood[] = ['sunset', 'day', 'night', 'auto'];
    const moodText =
      cfg.skyMood === 'day'
        ? t(lang, 'moodDay')
        : cfg.skyMood === 'night'
          ? t(lang, 'moodNight')
          : cfg.skyMood === 'auto'
            ? t(lang, 'moodAuto')
            : t(lang, 'moodSunset');
    addToggleCell(0, 2, t(lang, 'time'), moodText, () => {
      const next = moods[(moods.indexOf(cfg.skyMood) + 1) % moods.length];
      store.updateSettings({ skyMood: next });
    });
    addToggleCell(1, 2, t(lang, 'weather'), getWeatherLabel(cfg.weather, lang).toUpperCase(), () => {
      store.updateSettings({ weather: nextWeather(cfg.weather) });
    });

    // Row 3: Touch pad | Sanctuary season
    const touchLabel =
      cfg.touchControls === 'on'
        ? t(lang, 'touchOn')
        : cfg.touchControls === 'off'
          ? t(lang, 'touchOff')
          : t(lang, 'touchAuto');
    const curSeason: SeasonId = isValidSeason(cfg.season) ? cfg.season : 'summer';
    const seasonFill: Record<SeasonId, number> = {
      summer: 0x3b6e4c,
      spring: 0x7a4460,
      autumn: 0x8a4e26,
      winter: 0x345e7d,
      tet: 0x8c282e,
    };
    const seasonBorder: Record<SeasonId, number> = {
      summer: 0xb57c49,
      spring: 0xf2a6c8,
      autumn: 0xf2bf49,
      winter: 0x9ed8ff,
      tet: 0xf5c242,
    };
    addToggleCell(0, 3, t(lang, 'touchPad'), touchLabel, () => {
      store.setTouchControls(nextTouchMode(cfg.touchControls));
    });
    addToggleCell(
      1,
      3,
      t(lang, 'seasonLabel'),
      t(lang, SEASON_MAP[curSeason].i18nKey),
      () => store.setSeason(nextSeason(curSeason)),
      {
        fillHex: seasonFill[curSeason],
        borderHex: seasonBorder[curSeason],
        textColor: curSeason === 'tet' ? '#ffe88a' : '#fff5db',
      },
    );

    // Row 4: Language (EN/VI) | GLSL Shader FX
    addToggleCell(0, 4, t(lang, 'lang'), lang === 'vi' ? 'VI' : 'EN', () => {
      store.updateSettings({ lang: lang === 'en' ? 'vi' : 'en' });
    });
    root.add(
      makePixelText(s, colLabelX[1], rowY(4), 'GLSL FX', {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#fff4dc',
        originX: 0,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );
    root.add(
      makeWoodButton(s, {
        x: colCtrlCx[1],
        y: rowY(4),
        w: 82,
        h: 14,
        label: `GLSL: ${cfg.shadersEnabled ? 'ON' : 'OFF'}`,
        fontSize: 6,
        fillHex: cfg.shadersEnabled ? 0x524b82 : 0x423a42,
        onClick: () => {
          store.updateSettings({ shadersEnabled: !cfg.shadersEnabled });
          this.close();
          s.scene.restart();
        },
      }),
    );

    // Hairline center column divider + horizontal section rules
    const divG = s.add.graphics();
    divG.fillStyle(0x6e4a35, 0.45);
    divG.fillRect(x + 202, y - 1, 1, 74);
    divG.fillStyle(0x6e4a35, 0.72);
    divG.fillRect(x + 6, y + 78, 392, 1);
    divG.fillRect(x + 6, y + 116, 392, 1);
    root.add(divG);

    // Row 5: Cozy Jukebox Track Selector (♫ MUSIC: [◀] Track Name • BPM [▶], flush [x+52..x+398]!)
    const jy = y + 88;
    const library = cfg.musicLibrary ?? [];
    const curTrackId = sanitizeMusicPick(cfg.jukeboxTrack, library);
    const trackDisplay = musicPickLabel(curTrackId, library, lang);
    root.add(
      makePixelText(s, x + 6, jy, `♫ ${t(lang, 'jukeboxLabel')}:`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd57a',
        originX: 0,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );
    root.add(
      makeWoodButton(s, {
        x: x + 63,
        y: jy,
        w: 22,
        h: 14,
        label: '◀',
        fontSize: 6,
        fillHex: 0x5c3a28,
        hoverHex: 0x7d5034,
        borderHex: 0xb57c49,
        onClick: () => {
          store.setJukeboxTrack(nextMusicPick(curTrackId, library, -1));
          this.onMutate?.();
          this.render();
        },
      }),
    );
    const jbG = s.add.graphics();
    jbG.fillStyle(0x18101c, 0.92);
    jbG.fillRect(x + 78, jy - 7, 228, 14);
    jbG.lineStyle(1, curTrackId === 'auto' ? 0x8c5f3c : 0xf5c242, 0.9);
    jbG.strokeRect(x + 78.5, jy - 6.5, 227, 13);
    root.add(jbG);
    root.add(
      fitPixelText(
        makePixelText(s, x + 192, jy, sanitizePixelText(trackDisplay), {
          font: 'pixel_sm_outline',
          size: 13,
          color: curTrackId === 'auto' ? '#fff0cf' : '#ffe47a',
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 0,
        }),
        210,
      ),
    );
    root.add(
      makeWoodButton(s, {
        x: x + 321,
        y: jy,
        w: 22,
        h: 14,
        label: '▶',
        fontSize: 6,
        fillHex: 0x5c3a28,
        hoverHex: 0x7d5034,
        borderHex: 0xb57c49,
        onClick: () => {
          store.setJukeboxTrack(nextMusicPick(curTrackId, library, 1));
          this.onMutate?.();
          this.render();
        },
      }),
    );
    root.add(
      makeWoodButton(s, {
        x: x + 371,
        y: jy,
        w: 54,
        h: 14,
        label: t(lang, 'addSong'),
        fontSize: 6,
        fillHex: 0x6b2d3a,
        hoverHex: 0x8a3a4a,
        borderHex: 0xf5c242,
        textColor: '#ffe88a',
        onClick: () => {
          this.close();
          openMusicSearch();
        },
      }),
    );

    // Row 6: 5-Pill Ambient Foley Mixer (FOLEY: WAVES | FIRE | RAIN | CRICKET | WIND, flush [x+52..x+398]!)
    const fy = y + 106;
    const ambMix = sanitizeAmbientMix(cfg.ambientMix);
    const ambKeyMap: Record<AmbientChannelId, 'ambWaves' | 'ambFire' | 'ambRain' | 'ambCrickets' | 'ambBreeze'> = {
      waves: 'ambWaves',
      campfire: 'ambFire',
      rain: 'ambRain',
      crickets: 'ambCrickets',
      breeze: 'ambBreeze',
    };
    root.add(
      makePixelText(s, x + 6, fy, `${t(lang, 'ambientLabel')}:`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#9ce8d6',
        originX: 0,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );
    AMBIENT_CHANNELS.forEach((ch, idx) => {
      const on = ambMix[ch];
      root.add(
        makeWoodButton(s, {
          x: x + 85 + idx * 70,
          y: fy,
          w: 66,
          h: 14,
          label: t(lang, ambKeyMap[ch]),
          fontSize: 6,
          fillHex: on ? 0x346e52 : 0x3b2d34,
          hoverHex: on ? 0x438a68 : 0x523f48,
          borderHex: on ? 0xf5c242 : 0x7d5d4a,
          textColor: on ? '#ffe88a' : '#d4c6b8',
          onClick: () => {
            store.toggleAmbientChannel(ch);
            this.onMutate?.();
            this.render();
          },
        }),
      );
    });

    // 10-Card Story Replay (2 clean grid-aligned rows of 5 across x+52..x+398, native 13px, letterSpacing: 0!)
    const sy1 = y + 127;
    const sy2 = y + 144;
    root.add(
      makePixelText(s, x + 6, Math.round((sy1 + sy2) / 2), `${t(lang, 'story')}:`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd57a',
        originX: 0,
        originY: 0.5,
        letterSpacing: 0,
      }),
    );
    type ReplayMode = 'prologue' | 'ch2' | 'ch3' | 'ch4' | 'ending' | 'ch6' | 'ch7' | 'ch8' | 'ch9' | 'ch10';
    const storyRows: {
      ry: number;
      items: { mode: ReplayMode; label: string; cx: number; w: number; fill: number; border?: number }[];
    }[] = [
      {
        ry: sy1,
        items: [
          { mode: 'prologue', label: lang === 'vi' ? 'MỞ ĐẦU' : 'PROLOGUE', cx: x + 88, w: 72, fill: 0x5c4230 },
          { mode: 'ch2', label: t(lang, 'storyCh2'), cx: x + 160, w: 62, fill: 0x3b6352 },
          { mode: 'ch3', label: t(lang, 'storyCh3'), cx: x + 227, w: 62, fill: 0x3a5a75 },
          { mode: 'ch4', label: t(lang, 'storyCh4'), cx: x + 294, w: 62, fill: 0x70435b },
          { mode: 'ending', label: lang === 'vi' ? 'ĐẠI TIỆC' : 'ENDING', cx: x + 364, w: 68, fill: 0x6b4730, border: 0xf5c242 },
        ],
      },
      {
        ry: sy2,
        items: [
          { mode: 'ch6', label: t(lang, 'storyCh6'), cx: x + 88, w: 72, fill: 0x7a3428, border: 0xff9c54 },
          { mode: 'ch7', label: t(lang, 'storyCh7'), cx: x + 160, w: 62, fill: 0x2a5670, border: 0x8ce8ff },
          { mode: 'ch8', label: t(lang, 'storyCh8'), cx: x + 227, w: 62, fill: 0x46306e, border: 0xcfa8ff },
          { mode: 'ch9', label: t(lang, 'storyCh9'), cx: x + 294, w: 62, fill: 0x1e5c6b, border: 0x75e6e0 },
          { mode: 'ch10', label: t(lang, 'storyCh10'), cx: x + 364, w: 68, fill: 0x7d4c30, border: 0xffe082 },
        ],
      },
    ];
    for (const row of storyRows) {
      for (const sb of row.items) {
        root.add(
          makeWoodButton(s, {
            x: sb.cx,
            y: row.ry,
            w: sb.w,
            h: 14,
            label: sb.label,
            fontSize: 6,
            fillHex: sb.fill,
            borderHex: sb.border ?? 0xa87549,
            onClick: () => {
              this.close();
              transitionToScene(s, 'StoryScene', { nextScene: 'GardenScene', mode: sb.mode }, 'bayer');
            },
          }),
        );
      }
    }

    // Bottom Save / Data action strip (4 spacious buttons across x+6..x+398, native 13px, letterSpacing: 0)
    const by = y + 163;
    root.add(
      makeWoodButton(s, {
        x: x + 48,
        y: by,
        w: 84,
        h: 18,
        label: lang === 'vi' ? 'LƯU' : 'SAVE',
        fontSize: 6,
        fillHex: 0x3d734b,
        onClick: () => {
          store.saveNow();
          spawnFloatingText(s, x + 48, by - 14, t(lang, 'saved'), '#9ef0a6', 8);
        },
      }),
    );

    root.add(
      makeWoodButton(s, {
        x: x + 140,
        y: by,
        w: 88,
        h: 18,
        label: lang === 'vi' ? 'XUẤT' : 'EXPORT',
        fontSize: 6,
        fillHex: 0x2f6278,
        hoverHex: 0x3e7d99,
        borderHex: 0x8adce3,
        onClick: () => {
          try {
            const json = serializeState(store.state);
            if (
              typeof document !== 'undefined' &&
              typeof Blob !== 'undefined' &&
              typeof URL !== 'undefined' &&
              typeof URL.createObjectURL === 'function'
            ) {
              const blob = new Blob([json], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = 'kitty-garden-save.json';
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
            spawnFloatingText(
              s,
              x + 140,
              by - 14,
              lang === 'vi' ? 'ĐÃ XUẤT!' : 'EXPORTED!',
              '#9ce8f0',
              8,
            );
          } catch {
            // Safe no-op in restricted/headless contexts
          }
        },
      }),
    );

    root.add(
      makeWoodButton(s, {
        x: x + 234,
        y: by,
        w: 88,
        h: 18,
        label: lang === 'vi' ? 'NHẬP' : 'IMPORT',
        fontSize: 6,
        fillHex: 0x3a5478,
        hoverHex: 0x4c6e9c,
        borderHex: 0xa6c8f5,
        onClick: () => {
          try {
            if (typeof document === 'undefined') return;
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json,application/json';
            input.style.display = 'none';
            input.addEventListener('change', () => {
              const file = input.files?.[0];
              input.remove();
              if (!file) return;
              void file
                .text()
                .then((raw) => {
                  const ok = store.importSaveJson(raw);
                  if (ok) {
                    sound.levelUp();
                    spawnFloatingText(
                      s,
                      x + 234,
                      by - 14,
                      lang === 'vi' ? 'ĐÃ NHẬP SAVE!' : 'IMPORTED!',
                      '#9ef0a6',
                      8,
                    );
                    this.onMutate?.();
                    this.render();
                  } else {
                    sound.mothBonk();
                    spawnFloatingText(
                      s,
                      x + 234,
                      by - 14,
                      lang === 'vi' ? 'FILE LỖI!' : 'INVALID JSON!',
                      '#ff8882',
                      8,
                    );
                  }
                })
                .catch(() => {
                  // Ignore read failures safely
                });
            });
            document.body.appendChild(input);
            input.click();
          } catch {
            // Safe no-op in restricted/headless contexts
          }
        },
      }),
    );

    root.add(
      makeWoodButton(s, {
        x: x + 341,
        y: by,
        w: 114,
        h: 18,
        label: this.resetConfirm ? t(lang, 'confirmReset') : t(lang, 'resetSave'),
        fontSize: 6,
        fillHex: this.resetConfirm ? 0xb82e35 : 0x733238,
        hoverHex: 0xc93b42,
        onClick: () => {
          if (!this.resetConfirm) {
            this.resetConfirm = true;
            this.render();
          } else {
            store.resetAll();
            this.close();
            transitionToScene(s, 'TitleScene', {}, 'curtain');
          }
        },
      }),
    );
  }
}
