import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { FISH_CATALOG, FISH_MAP, RARITY_COLOR, type FishDef } from '../data/fish.ts';
import { t } from '../data/i18n.ts';
import { ensureBayerSkyTexture } from '../fx/BayerSky.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { attachAtmospherePostFX, updateAtmosphereUniforms } from '../fx/PixelShaders.ts';
import { playSceneEnterTransition, transitionToScene, type TransitionStyle } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { totalBagFishCount } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import {
  buildBentoFromGrill,
  createGrillState,
  stepGrillState,
  triggerGrillFlip,
  type ActiveBentoBuff,
  type FlipGrade,
  type GrillBentoKind,
  type GrillBentoResult,
  type GrillState,
} from '../systems/grillSim.ts';
import { store } from '../systems/store.ts';
import {
  bindAchievementToast,
  createCatRig,
  cssColorToHex,
  drawWoodPanel,
  makeNineSlicePanel,
  makePixelText,
  makeWoodButton,
  sanitizePixelText,
  type CatAvatarRig,
} from '../ui/PixelUi.ts';

interface SteamPuff {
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

interface EmberSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  life: number;
  color: number;
}

interface BentoCapableStore {
  setBento?: (buff: ActiveBentoBuff, fishId?: string | null) => void;
}

const GAME_W = 480;
const GAME_H = 270;
const GRILL_CX = 240;
const FISH_REST_Y = 132;
const BAR_X = 88;
const BAR_Y = 192;
const BAR_W = 274;
const BAR_H = 18;

const BENTO_FRAME: Record<GrillBentoKind, number> = {
  grilled: 0,
  soup: 1,
  sushi: 2,
  feast: 3,
};

const BENTO_NAMES: Record<GrillBentoKind, { en: string; vi: string; color: string }> = {
  grilled: { en: 'Grilled Skewer Bento', vi: 'Cơm Cá Nướng Xiên', color: '#ffd080' },
  soup: { en: 'Hearty Miso Soup Box', vi: 'Hộp Súp Cá Miso', color: '#a6ed96' },
  sushi: { en: 'Artisan Sashimi Tray', vi: 'Khay Sashimi Hảo Hạng', color: '#7ee0ff' },
  feast: { en: "Captain's Royal Feast", vi: 'Đại Tiệc Thuyền Trưởng', color: '#ffe45e' },
};

const BISCUIT_LINES: Record<'idle' | FlipGrade, { en: readonly string[]; vi: readonly string[] }> = {
  idle: {
    en: [
      'Hear that sizzle? Flip on the gold!',
      'Steady paws make crispy fins!',
      'Not too fast, let the coals kiss it!',
    ],
    vi: [
      'Nghe tiếng xèo xèo chưa? Lật ngay vạch vàng!',
      'Chắc tay là cá giòn rụm luôn cháu ơi!',
      'Bình tĩnh nhé, để than hồng ôm trọn cá!',
    ],
  },
  perfect: {
    en: ['GOLDEN PERFECTION!', 'Meow-velous sear!', 'Five-star whisker crunch!'],
    vi: ['VÀNG ƯƠM HOÀN HẢO!', 'Đỉnh nóc kịch trần!', 'Giòn tan chuẩn năm sao!'],
  },
  good: {
    en: ['Ooh crispy! Nice flip!', 'Smells mighty tasty!', 'Warm and toasty, kiddo!'],
    vi: ['Ui giòn ngon quá!', 'Thơm nức cả bếp rồi!', 'Lật khéo lắm cháu ơi!'],
  },
  charred: {
    en: ['*cough* Extra smoky!', 'Well... cats love crunch!', 'Spicy charcoal flavor!'],
    vi: ['*khụ khụ* Hơi nhiều khói!', 'Ờ thì... giòn kiểu than!', 'Vị hun khói đậm đà!'],
  },
};

/**
 * Mini-Game #3: Grandpa Biscuit's Fish Grill — cozy 3-flip timing rhythm kitchen.
 */
export class GrillScene extends Phaser.Scene {
  private sim!: GrillState;
  private activeFish!: FishDef;
  private flipLocked = false;
  private summaryShown = false;
  private catCelebrateTimer = 0;
  private catAnimTimer = 0;
  private fishFlipped = false;
  private fishBaseTint: number | null = null;
  private steamTimer = 0;
  private emberTimer = 0;
  private lineIdx = 0;

  private catRig!: CatAvatarRig;
  private fishSprite!: Phaser.GameObjects.Image;
  private fishShadow!: Phaser.GameObjects.Ellipse;

  private windowCloudsGfx!: Phaser.GameObjects.Graphics;
  private lanternGlowGfx!: Phaser.GameObjects.Graphics;
  private flameGfx!: Phaser.GameObjects.Graphics;
  private particlesGfx!: Phaser.GameObjects.Graphics;
  private barGfx!: Phaser.GameObjects.Graphics;
  private pipsGfx!: Phaser.GameObjects.Graphics;

  private coinTxt!: Phaser.GameObjects.BitmapText;
  private bagTxt!: Phaser.GameObjects.BitmapText;
  private speechTxt!: Phaser.GameObjects.BitmapText;
  private chalkFishTxt!: Phaser.GameObjects.BitmapText;
  private chalkBentoTxt!: Phaser.GameObjects.BitmapText;
  private roundTxt!: Phaser.GameObjects.BitmapText;
  private pipLabels: Phaser.GameObjects.BitmapText[] = [];
  private selectorContainer!: Phaser.GameObjects.Container;
  private summaryOverlay: Phaser.GameObjects.Container | null = null;

  private clouds: { x: number; y: number; w: number; speed: number }[] = [];
  private steam: SteamPuff[] = [];
  private embers: EmberSpark[] = [];

  constructor() {
    super('GrillScene');
  }

  create(data?: { __transStyle?: TransitionStyle; fishId?: string }): void {
    const lang = store.state.settings.lang;
    platform.setPresence("Grilling at Grandpa Biscuit's");
    playSceneEnterTransition(this, data?.__transStyle ?? 'curtain', 260);
    sound.setRainAmbience(false);
    sound.playBgm('garden');

    this.input.once('pointerdown', () => {
      sound.unlock();
      sound.playBgm('garden');
    });

    this.steam = [];
    this.embers = [];
    this.pipLabels = [];
    this.summaryOverlay = null;
    this.flipLocked = false;
    this.summaryShown = false;
    this.catCelebrateTimer = 0;
    this.catAnimTimer = 0;
    this.fishFlipped = false;
    this.fishBaseTint = null;
    this.lineIdx = 0;

    this.buildKitchenBackdrop(lang);
    this.buildHibachiAndActors();
    this.buildHud(lang);
    this.buildTimingDeck(lang);
    this.selectorContainer = this.add.container(0, 0).setDepth(58);

    // Pick requested fish if owned, else first bag fish, else free Practice Sardine
    const initial = this.pickDefaultFish(data?.fishId);
    this.startGrillSession(initial.fish, initial.usingPractice);

    // Subtle warm sunset atmosphere grading (no-ops gracefully in Canvas mode)
    if (store.state.settings.shadersEnabled) {
      const fx = attachAtmospherePostFX(this);
      updateAtmosphereUniforms(fx, 'sunset', 0);
    }

    bindAchievementToast(
      this,
      (fn) => store.onAchievement(fn),
      () => store.state.settings.lang,
    );

    const spaceKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    spaceKey.on('down', () => this.handleFlip());
    const escKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    escKey.on('down', () => transitionToScene(this, 'GardenScene', {}, 'curtain'));

    const grillLang = store.state.settings.lang;
    mobileBridge.setScene(
      'GrillScene',
      {
        onFlipGrill: () => {
          sound.unlock();
          this.handleFlip();
        },
        onAction: () => {
          sound.unlock();
          this.handleFlip();
        },
        onGoScene: (sceneKey, payload) => transitionToScene(this, sceneKey, payload ?? {}, 'curtain'),
        onToggleLang: () => {
          store.updateSettings({ lang: store.state.settings.lang === 'en' ? 'vi' : 'en' });
          this.scene.restart();
        },
      },
      {
        lang: grillLang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        zoneLabel: grillLang === 'vi' ? 'NƯỚNG CÁ' : 'FISH GRILL',
        actionLabel: t(grillLang, 'portraitFlip'),
        forceFit: true,
        focusNormX: 0.5,
      },
    );

    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      flipNow: (forcePerfect?: boolean) => this.debugFlipNow(forcePerfect),
      doneDemo: (grade?: FlipGrade) => this.debugDoneDemo(grade),
    };

    // Seed gentle starting steam & glowing embers so frame 1 looks alive and cozy
    for (let i = 0; i < 6; i++) {
      this.spawnSteam(GRILL_CX + (i - 2.5) * 14, 128 - i * 4, false);
    }
    for (let i = 0; i < 5; i++) {
      this.spawnEmber(GRILL_CX + (i - 2) * 16, 130 - i * 3);
    }
    this.renderDynamicFx(0);
    this.renderTimingBar(0);
  }

  private getOwnedBagFish(): { def: FishDef; qty: number }[] {
    const owned: { def: FishDef; qty: number }[] = [];
    for (const [id, qty] of Object.entries(store.state.fishBag)) {
      if (qty <= 0) continue;
      const def = FISH_MAP[id];
      if (def) owned.push({ def, qty });
    }
    return owned;
  }

  private pickDefaultFish(preferredId?: string): { fish: FishDef; usingPractice: boolean } {
    if (preferredId && (store.state.fishBag[preferredId] ?? 0) > 0 && FISH_MAP[preferredId]) {
      return { fish: FISH_MAP[preferredId], usingPractice: false };
    }
    const owned = this.getOwnedBagFish();
    if (owned.length > 0) {
      return { fish: owned[0].def, usingPractice: false };
    }
    return { fish: FISH_MAP.sardine ?? FISH_CATALOG[0], usingPractice: true };
  }

  private buildKitchenBackdrop(lang: 'en' | 'vi'): void {
    // 1. Warm cedar wooden tackle-shack planks
    const wall = this.add.graphics().setDepth(0);
    wall.fillStyle(0x3a231e, 1);
    wall.fillRect(0, 0, GAME_W, GAME_H);
    for (let y = 26; y < 120; y += 12) {
      const shade = (Math.floor(y / 12) & 1) === 0 ? 0x472c24 : 0x3f261f;
      wall.fillStyle(shade, 1);
      wall.fillRect(0, y, GAME_W, 11);
      wall.fillStyle(0x261515, 1);
      wall.fillRect(0, y + 11, GAME_W, 1);
      // Plank top specular grain
      wall.fillStyle(0x59392d, 0.45);
      wall.fillRect(0, y + 1, GAME_W, 1);
    }
    // Vertical cedar wall timber studs
    for (const vx of [10, 162, 338, 466]) {
      wall.fillStyle(0x261515, 1);
      wall.fillRect(vx - 1, 26, 6, 94);
      wall.fillStyle(0x5b3929, 1);
      wall.fillRect(vx, 26, 4, 94);
    }

    // 2. Bayer dusk panoramic window looking out over sunset clouds (x=172..332, y=35..103)
    const winX = 172;
    const winY = 35;
    const winW = 160;
    const winH = 68;
    const duskKey = ensureBayerSkyTexture(this, 'dusk', winW, winH, 1);
    this.add.image(winX + winW / 2, winY + winH / 2, duskKey).setDepth(2);

    this.clouds = [
      { x: winX + 18, y: winY + 18, w: 34, speed: 4.5 },
      { x: winX + 94, y: winY + 14, w: 42, speed: 3.2 },
      { x: winX + 52, y: winY + 34, w: 28, speed: 5.4 },
    ];
    this.windowCloudsGfx = this.add.graphics().setDepth(3);

    // Distant twilight harbor silhouette + crisp wooden window mullions & sill
    const winFrame = this.add.graphics().setDepth(5);
    winFrame.fillStyle(0x3a263e, 0.88);
    winFrame.fillRect(winX, winY + winH - 12, winW, 12);
    for (let x = winX; x < winX + winW; x += 6) {
      const h = Math.round(3 + Math.sin(x * 0.06) * 4 + Math.cos(x * 0.13) * 2);
      winFrame.fillRect(x, winY + winH - 12 - h, 6, h);
    }
    // Subtle pine lantern glint in distant town
    winFrame.fillStyle(0xffdc80, 0.85);
    winFrame.fillRect(winX + 26, winY + winH - 8, 2, 2);
    winFrame.fillRect(winX + 124, winY + winH - 9, 2, 2);

    // Outer recessed timber casing
    winFrame.lineStyle(2, 0x1c1218, 1);
    winFrame.strokeRect(winX - 2, winY - 2, winW + 4, winH + 4);
    winFrame.lineStyle(3, 0x6f462d, 1);
    winFrame.strokeRect(winX - 1, winY - 1, winW + 2, winH + 2);
    // Window crossbars (2 vertical, 1 horizontal)
    winFrame.fillStyle(0x523120, 1);
    winFrame.fillRect(winX + 52, winY, 3, winH);
    winFrame.fillRect(winX + 106, winY, 3, winH);
    winFrame.fillRect(winX, winY + 33, winW, 3);
    // Warm sunlit window sill + tiny potted herb & seasoning jar
    winFrame.fillStyle(0x1c1218, 1);
    winFrame.fillRect(winX - 6, winY + winH + 1, winW + 12, 7);
    winFrame.fillStyle(0x8e5c3a, 1);
    winFrame.fillRect(winX - 5, winY + winH + 2, winW + 10, 5);
    winFrame.fillStyle(0xb57c4e, 1);
    winFrame.fillRect(winX - 4, winY + winH + 2, winW + 8, 1);
    // Cute potted rosemary on left sill
    winFrame.fillStyle(0x9e4b34, 1);
    winFrame.fillRect(winX + 12, winY + winH - 5, 8, 6);
    winFrame.fillStyle(0x5c9c4d, 1);
    winFrame.fillRect(winX + 11, winY + winH - 10, 10, 5);
    winFrame.fillStyle(0x82c466, 1);
    winFrame.fillRect(winX + 13, winY + winH - 12, 6, 3);
    // Tiny soy sauce & salt jars on right sill
    winFrame.fillStyle(0x2c1b22, 1);
    winFrame.fillRect(winX + winW - 22, winY + winH - 7, 5, 8);
    winFrame.fillStyle(0xd9483b, 1);
    winFrame.fillRect(winX + winW - 21, winY + winH - 9, 3, 2);
    winFrame.fillStyle(0xf0e8d8, 1);
    winFrame.fillRect(winX + winW - 14, winY + winH - 5, 5, 6);

    // 3. Warm hanging paper lanterns flanking window
    const lanternPosts = this.add.graphics().setDepth(8);
    for (const lx of [169, 335]) {
      lanternPosts.fillStyle(0x1a1018, 1);
      lanternPosts.fillRect(lx, 26, 1, 12);
      lanternPosts.fillRect(lx - 5, 38, 11, 14);
      lanternPosts.fillStyle(0xe66540, 1);
      lanternPosts.fillRect(lx - 4, 39, 9, 12);
      lanternPosts.fillStyle(0xffbd59, 1);
      lanternPosts.fillRect(lx - 3, 40, 7, 10);
      lanternPosts.fillStyle(0xfff4c2, 1);
      lanternPosts.fillRect(lx - 2, 42, 5, 6);
      lanternPosts.fillStyle(0x2c181d, 1);
      lanternPosts.fillRect(lx - 3, 38, 7, 2);
      lanternPosts.fillRect(lx - 3, 50, 7, 2);
    }
    this.lanternGlowGfx = this.add.graphics().setDepth(9);

    // 4. Right wall chalkboard daily menu (x=343..465, y=30..91 — generous spacing for native 13px!)
    const rightWall = this.add.graphics().setDepth(6);
    drawWoodPanel(rightWall, 343, 30, 122, 61, 0x1e2c28, 0x8a5b39, 0.98);
    rightWall.fillStyle(0x2a3e38, 0.65);
    rightWall.fillRect(348, 35, 112, 51);
    // Subtle chalk header underline
    rightWall.fillStyle(0xa8e0b8, 0.35);
    rightWall.fillRect(359, 47, 90, 1);
    // Decorative wall shelf below chalkboard with tiny ceramic spice jars
    rightWall.fillStyle(0x1c1218, 1);
    rightWall.fillRect(350, 101, 108, 5);
    rightWall.fillStyle(0x7c4e31, 1);
    rightWall.fillRect(351, 102, 106, 3);
    const jarColors = [0xdba04b, 0x62a87c, 0xc95f55, 0x6fa4c4];
    for (let i = 0; i < jarColors.length; i++) {
      const jx = 362 + i * 24;
      rightWall.fillStyle(0x1c1218, 1);
      rightWall.fillRect(jx, 94, 8, 8);
      rightWall.fillStyle(jarColors[i], 1);
      rightWall.fillRect(jx + 1, 95, 6, 6);
      rightWall.fillStyle(0xffeec9, 1);
      rightWall.fillRect(jx + 2, 93, 4, 2);
    }

    makePixelText(this, 404, 41, lang === 'vi' ? 'THỰC ĐƠN HÔM NAY' : "TODAY'S SPECIAL", {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#a8e0b8',
      originX: 0.5,
      originY: 0.5,
      depth: 8,
    });
    this.chalkFishTxt = makePixelText(this, 404, 55, 'Sardine', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe794',
      originX: 0.5,
      originY: 0.5,
      depth: 8,
    });
    this.chalkBentoTxt = makePixelText(this, 404, 63, '→ Grilled Skewer', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#f2ede0',
      originX: 0.5,
      originY: 0,
      maxWidth: 108,
      align: 'center',
      lineSpacing: -1,
      depth: 8,
    });

    // 5. Left wall alcove: Grandpa Biscuit portrait (1:1 integer scale, 32x32!) + warm cream parchment bubble
    makeNineSlicePanel(this, 8, 33, 48, 48, 1, 14);
    const leftPanel = this.add.graphics().setDepth(15);
    if (this.textures.exists('portraits_sheet')) {
      this.add.image(32, 57, 'portraits_sheet', 2).setScale(1).setDepth(16);
    }
    // Name tag strip under portrait
    leftPanel.fillStyle(0x1c1420, 1);
    leftPanel.fillRect(9, 81, 46, 11);
    leftPanel.fillStyle(0x633c26, 1);
    leftPanel.fillRect(10, 82, 44, 9);
    makePixelText(this, 32, 86, 'BISCUIT', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe699',
      originX: 0.5,
      originY: 0.5,
      depth: 16,
    });

    // Warm cream parchment 9-slice speech bubble (dark espresso plain ink for crisp storybook legibility!)
    makeNineSlicePanel(this, 59, 32, 102, 62, 1, 14);
    leftPanel.fillStyle(0x1c1420, 1);
    leftPanel.fillRect(55, 53, 5, 7);
    leftPanel.fillStyle(0xf3e4c5, 1);
    leftPanel.fillRect(56, 54, 5, 5);
    this.speechTxt = makePixelText(this, 110, 63, '', {
      font: 'pixel_sm_plain',
      size: 13,
      color: 0x3b2621,
      originX: 0.5,
      originY: 0.5,
      maxWidth: 84,
      align: 'center',
      lineSpacing: -1,
      depth: 16,
    });

    // Subtle hanging kitchen ladle & towel under Grandpa portrait
    leftPanel.fillStyle(0x1c1218, 1);
    leftPanel.fillRect(18, 97, 30, 3);
    leftPanel.fillStyle(0x8a5b39, 1);
    leftPanel.fillRect(19, 98, 28, 1);
    leftPanel.fillStyle(0xd99e52, 1);
    leftPanel.fillRect(24, 100, 2, 10);
    leftPanel.fillCircle(25, 111, 3);
    leftPanel.fillStyle(0xe8d9be, 1);
    leftPanel.fillRect(36, 100, 9, 12);
    leftPanel.fillStyle(0xc95f55, 1);
    leftPanel.fillRect(36, 108, 9, 2);

    // 6. Rustic timber counter surface (y=114..186)
    const counter = this.add.graphics().setDepth(18);
    counter.fillStyle(0x1a1016, 1);
    counter.fillRect(0, 114, GAME_W, 2);
    counter.fillStyle(0x8d5b3a, 1);
    counter.fillRect(0, 116, GAME_W, 38);
    counter.fillStyle(0xb0794d, 0.65);
    counter.fillRect(0, 116, GAME_W, 3);
    // Plank bevel seams across tabletop
    counter.fillStyle(0x6e432a, 0.7);
    counter.fillRect(0, 128, GAME_W, 1);
    counter.fillRect(0, 141, GAME_W, 1);
    // Front thick counter lip + lower cabinet apron
    counter.fillStyle(0x1a1016, 1);
    counter.fillRect(0, 154, GAME_W, 2);
    counter.fillStyle(0x633b24, 1);
    counter.fillRect(0, 156, GAME_W, 8);
    counter.fillStyle(0x47291a, 1);
    counter.fillRect(0, 164, GAME_W, 22);
    for (let x = 20; x < GAME_W; x += 36) {
      counter.fillStyle(0x2e1a12, 0.75);
      counter.fillRect(x, 164, 2, 22);
    }

    // Counter props on right: ceramic serving plate, chopsticks, steaming green tea cup
    counter.fillStyle(0x2b1812, 0.4);
    counter.fillEllipse(370, 142, 46, 14);
    counter.fillStyle(0x1c1420, 1);
    counter.fillEllipse(370, 140, 44, 14);
    counter.fillStyle(0xf2ead9, 1);
    counter.fillEllipse(370, 140, 40, 11);
    counter.fillStyle(0xd9ceb8, 1);
    counter.fillEllipse(370, 140, 28, 7);
    // Chopsticks resting beside plate
    counter.fillStyle(0x3a2016, 1);
    counter.fillRect(344, 149, 44, 2);
    counter.fillStyle(0xc48c52, 1);
    counter.fillRect(344, 148, 44, 1);
    // Steaming mug of green tea
    counter.fillStyle(0x1c1420, 1);
    counter.fillRect(410, 130, 12, 13);
    counter.fillStyle(0x528879, 1);
    counter.fillRect(411, 131, 10, 11);
    counter.fillStyle(0x88b872, 1);
    counter.fillRect(412, 131, 8, 2);
    counter.fillStyle(0xf2ead9, 0.7);
    counter.fillRect(412, 135, 8, 2);
    // Tiny soy bowl
    counter.fillStyle(0x1c1420, 1);
    counter.fillEllipse(400, 146, 14, 7);
    counter.fillStyle(0x2d1814, 1);
    counter.fillEllipse(400, 146, 10, 4);
  }

  private buildHibachiAndActors(): void {
    // Player's selected cat peeking eagerly beside the grill on a wooden stool!
    const selectedId = store.state.selectedCatId;
    const catState =
      store.state.cats[selectedId] ?? store.state.cats.mochi ?? Object.values(store.state.cats)[0];
    this.catRig = createCatRig(this, 108, 144, catState, 1.12);
    this.catRig.container.setDepth(21);
    this.catRig.setFacing(true);
    this.catRig.setFrame(0);

    // Stone charcoal hibachi grill pit (centerpiece at x=166..314, y=110..172)
    const hibachi = this.add.graphics().setDepth(22);
    // Soft table contact shadow
    hibachi.fillStyle(0x1a0e0c, 0.45);
    hibachi.fillEllipse(GRILL_CX, 168, 154, 16);
    // Outer basalt stone wall body
    hibachi.fillStyle(0x16111c, 1);
    hibachi.fillRect(166, 118, 148, 50);
    hibachi.fillStyle(0x474252, 1);
    hibachi.fillRect(168, 120, 144, 46);
    // Top beveled rim around pit
    hibachi.fillStyle(0x635d70, 1);
    hibachi.fillRect(168, 119, 144, 5);
    // Front lower stone brick facade
    hibachi.fillStyle(0x332f3d, 1);
    hibachi.fillRect(168, 148, 144, 18);
    hibachi.fillStyle(0x1f1b26, 1);
    hibachi.fillRect(168, 148, 144, 2);
    for (let bx = 192; bx < 306; bx += 24) {
      hibachi.fillRect(bx, 150, 2, 16);
    }
    // Front brass air-vent grate glowing warm orange inside
    hibachi.fillStyle(0x16111c, 1);
    hibachi.fillRect(220, 154, 40, 9);
    hibachi.fillStyle(0xd94c1a, 0.85);
    hibachi.fillRect(222, 156, 36, 5);
    hibachi.fillStyle(0xffa73b, 0.85);
    hibachi.fillRect(226, 157, 28, 3);
    hibachi.fillStyle(0x2a232e, 1);
    for (let vx = 226; vx <= 254; vx += 6) {
      hibachi.fillRect(vx, 155, 2, 7);
    }
    // Brass side carry handles
    for (const hx of [159, 314]) {
      hibachi.fillStyle(0x16111c, 1);
      hibachi.fillRect(hx, 136, 7, 10);
      hibachi.fillStyle(0xd49b42, 1);
      hibachi.fillRect(hx + 1, 137, 5, 8);
      hibachi.fillStyle(0x474252, 1);
      hibachi.fillRect(hx + 2, 139, 3, 4);
    }

    // Deep dark recessed coal pit + chunky dark coal nuggets
    hibachi.fillStyle(0x1c0f12, 1);
    hibachi.fillRect(175, 124, 130, 23);
    for (let i = 0; i < 19; i++) {
      const cx = 181 + i * 6.5;
      const cy = 132 + (i % 3) * 4;
      hibachi.fillStyle(i % 2 === 0 ? 0x2b1718 : 0x3d1a16, 1);
      hibachi.fillCircle(Math.round(cx), Math.round(cy), 4);
      hibachi.fillStyle(0xc43c18, 0.55);
      hibachi.fillCircle(Math.round(cx), Math.round(cy + 1), 2);
    }

    // Dynamic charcoal glow + flickering flames underneath the iron grate
    this.flameGfx = this.add.graphics().setDepth(24);

    // Crisp iron grate bars across the charcoal pit
    const grate = this.add.graphics().setDepth(26);
    grate.fillStyle(0x141019, 1);
    grate.fillRect(173, 123, 134, 2);
    grate.fillRect(173, 145, 134, 2);
    for (let gx = 180; gx <= 300; gx += 12) {
      grate.fillStyle(0x16121b, 1);
      grate.fillRect(gx - 1, 124, 3, 22);
      grate.fillStyle(0x6d6b78, 1);
      grate.fillRect(gx, 124, 1, 21);
      grate.fillStyle(0xff8e3c, 0.32);
      grate.fillRect(gx, 141, 1, 4);
    }
    grate.fillStyle(0x52505c, 1);
    grate.fillRect(175, 134, 130, 1);

    // Contact shadow + active fish sprite sizzling right on the iron grate (exact 2:1 integer scale!)
    this.fishShadow = this.add.ellipse(GRILL_CX, 140, 44, 10, 0x160a08, 0.52).setDepth(28);
    this.fishSprite = this.add.image(GRILL_CX, FISH_REST_Y, 'fish_sheet', 0).setScale(2).setDepth(30);

    // Rising organic steam circles & bright embers floating above the fish
    this.particlesGfx = this.add.graphics().setDepth(38);
  }

  private buildHud(lang: 'en' | 'vi'): void {
    const hud = this.add.graphics().setDepth(90).setScrollFactor(0);
    drawWoodPanel(hud, 6, 3, GAME_W - 12, 24, 0x2c1b20, 0x8f5d38, 0.96);

    makeWoodButton(this, {
      x: 42,
      y: 15,
      w: 62,
      h: 16,
      label: `◀ ${t(lang, 'garden')}`,
      fontSize: 6,
      fillHex: 0x3b6944,
      hoverHex: 0x4f8459,
      depth: 96,
      onClick: () => transitionToScene(this, 'GardenScene', {}, 'curtain'),
    });

    const title = lang === 'vi' ? 'BẾP NƯỚNG ÔNG BISCUIT' : "GRANDPA BISCUIT'S GRILL";
    makePixelText(this, 226, 15, title, {
      font: 'pixel_lg_outline',
      size: 16,
      color: '#ffe48f',
      originX: 0.5,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    if (this.textures.exists('icons')) {
      this.add.image(370, 15, 'icons', 0).setScale(0.7).setDepth(95).setScrollFactor(0);
      this.add.image(432, 15, 'icons', 1).setScale(0.7).setDepth(95).setScrollFactor(0);
    }
    this.coinTxt = makePixelText(this, 379, 15, `${store.state.coins}g`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffd54a',
      originX: 0,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);
    this.bagTxt = makePixelText(this, 441, 15, `${totalBagFishCount(store.state)}`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#9ce8f0',
      originX: 0,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);
  }

  private buildTimingDeck(lang: 'en' | 'vi'): void {
    const deck = this.add.graphics().setDepth(50);
    drawWoodPanel(deck, 10, 178, GAME_W - 20, 46, 0x2b1c22, 0xb57c49, 0.97);
    drawWoodPanel(deck, 10, 227, GAME_W - 20, 39, 0x23171d, 0x7a4e32, 0.97);

    this.roundTxt = makePixelText(this, 49, 187, lang === 'vi' ? 'LẬT 1/3' : 'FLIP 1/3', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe5a3',
      originX: 0.5,
      originY: 0.5,
      depth: 54,
    });

    this.pipsGfx = this.add.graphics().setDepth(54);
    for (let i = 0; i < 3; i++) {
      const px = 29 + i * 20;
      const lbl = makePixelText(this, px, 206, '', {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#fff6df',
        originX: 0.5,
        originY: 0.5,
        depth: 56,
      });
      this.pipLabels.push(lbl);
    }

    this.barGfx = this.add.graphics().setDepth(54);

    // Click anywhere on the timing bar itself to flip too!
    const barHit = this.add
      .rectangle(BAR_X + BAR_W / 2, BAR_Y + BAR_H / 2, BAR_W + 6, BAR_H + 10, 0x000000, 0)
      .setDepth(55)
      .setInteractive({ useHandCursor: true });
    barHit.on('pointerdown', () => this.handleFlip());

    // Big golden FLIP! button
    makeWoodButton(this, {
      x: 416,
      y: 197,
      w: 84,
      h: 24,
      label: lang === 'vi' ? 'LẬT CÁ!' : 'FLIP!',
      fontSize: 9,
      fillHex: 0xc2771f,
      hoverHex: 0xde912a,
      borderHex: 0xffe066,
      textColor: '#fffbe6',
      depth: 58,
      onClick: () => this.handleFlip(),
    });
    makePixelText(this, 416, 215, '[SPACE]', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#d9c7a8',
      originX: 0.5,
      originY: 0.5,
      depth: 58,
    });
  }

  private rebuildFishSelector(): void {
    this.selectorContainer.removeAll(true);
    const lang = store.state.settings.lang;
    const owned = this.getOwnedBagFish();

    this.selectorContainer.add(
      makePixelText(this, 19, 247, lang === 'vi' ? 'CÁ:' : 'FISH:', {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#d9c6b0',
        originX: 0,
        originY: 0.5,
      }),
    );

    const slotW = 54;
    const slotH = 25;
    const slotY = 247;

    // Free Practice Sardine pill (always available so empty-bag players can grill right away!)
    const practiceDef = FISH_MAP.sardine ?? FISH_CATALOG[0];
    this.addFishPill(
      76,
      slotY,
      slotW,
      slotH,
      practiceDef,
      lang === 'vi' ? 'TẬP' : 'FREE',
      this.sim.usingPractice,
      () => this.startGrillSession(practiceDef, true),
    );

    const maxShown = 6;
    const shown = owned.slice(0, maxShown);
    for (let i = 0; i < shown.length; i++) {
      const { def, qty } = shown[i];
      const cx = 134 + i * (slotW + 4);
      const selected = !this.sim.usingPractice && this.activeFish.id === def.id;
      this.addFishPill(cx, slotY, slotW, slotH, def, `x${qty}`, selected, () =>
        this.startGrillSession(def, false),
      );
    }

    if (owned.length === 0) {
      const note =
        lang === 'vi'
          ? 'Giỏ cá trống — đang dùng Cá Mòi tập nướng miễn phí!'
          : 'Bag empty — grilling a free Practice Sardine!';
      this.selectorContainer.add(
        makePixelText(this, 114, 247, note, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#cfe3b8',
          originX: 0,
          originY: 0.5,
        }),
      );
    }
  }

  private addFishPill(
    x: number,
    y: number,
    w: number,
    h: number,
    fish: FishDef,
    badge: string,
    selected: boolean,
    onSelect: () => void,
  ): void {
    const pill = this.add.container(Math.round(x), Math.round(y));
    const g = this.add.graphics();
    g.fillStyle(0x140d16, 1);
    g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle(selected ? 0xffe066 : 0x5c4236, 1);
    g.fillRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    g.fillStyle(selected ? 0x4b3824 : 0x2c1e22, 1);
    g.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
    pill.add(g);

    const sheet = fish.sheet ?? 'fish_sheet';
    if (this.textures.exists(sheet)) {
      pill.add(this.add.image(-w / 2 + 15, 0, sheet, fish.frame).setScale(0.95));
    }
    pill.add(
      makePixelText(this, w / 2 - 5, 0, badge, {
        font: 'pixel_sm_outline',
        size: 13,
        color: selected ? '#ffe780' : '#dce8ec',
        originX: 1,
        originY: 0.5,
      }),
    );

    const hit = this.add
      .rectangle(0, 0, w, h, 0x000000, 0)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      if (this.summaryShown) return;
      sound.uiClick();
      onSelect();
    });
    pill.add(hit);
    this.selectorContainer.add(pill);
  }

  private startGrillSession(fish: FishDef, usingPractice: boolean): void {
    const lang = store.state.settings.lang;
    this.closeSummaryOverlay();

    this.activeFish = fish;
    this.sim = createGrillState(fish.id, usingPractice, fish.rarity);
    this.flipLocked = false;
    this.summaryShown = false;
    this.fishFlipped = false;
    this.fishBaseTint = null;

    const sheet = fish.sheet ?? 'fish_sheet';
    if (this.textures.exists(sheet)) {
      this.fishSprite.setTexture(sheet, fish.frame);
    }
    this.tweens.killTweensOf(this.fishSprite);
    this.fishSprite
      .setPosition(GRILL_CX, FISH_REST_Y)
      .setScale(2, 2)
      .setAngle(0)
      .setFlipY(false)
      .clearTint();
    this.fishShadow.setScale(1, 1).setAlpha(0.52);

    // Update wall chalkboard
    const fishLabel = lang === 'vi' ? fish.nameVi : fish.name;
    const suffix = usingPractice ? (lang === 'vi' ? ' (Tập)' : ' (Free)') : '';
    this.chalkFishTxt
      .setText(sanitizePixelText(`${fishLabel}${suffix}`))
      .setTint(cssColorToHex(RARITY_COLOR[fish.rarity]));
    const preview = buildBentoFromGrill(fish.rarity, 'good', usingPractice);
    const bentoMeta = BENTO_NAMES[preview.buff.kind];
    this.chalkBentoTxt.setText(sanitizePixelText(`→ ${lang === 'vi' ? bentoMeta.vi : bentoMeta.en}`));

    this.setBiscuitQuote('idle');
    this.refreshHud();
    this.rebuildFishSelector();
    this.renderPips();
  }

  private setBiscuitQuote(mood: 'idle' | FlipGrade): void {
    const lang = store.state.settings.lang;
    const pool = BISCUIT_LINES[mood][lang];
    const text = pool[this.lineIdx % pool.length];
    this.lineIdx += 1;
    this.speechTxt.setText(sanitizePixelText(text));
  }

  private handleFlip(): void {
    if (this.flipLocked || this.summaryShown || this.sim.finished) return;
    sound.unlock();

    const lang = store.state.settings.lang;
    const { grade, finished } = triggerGrillFlip(this.sim);
    this.flipLocked = true;
    this.setBiscuitQuote(grade);
    this.renderPips();

    // Update progressive sear tint (silver raw -> light amber -> golden crispy / smoky charred)
    this.fishBaseTint = this.computeSearTint();

    // Audio feedback + floating callout
    if (grade === 'perfect') {
      sound.comboChime(this.sim.grades.length + 2, true);
      this.catCelebrateTimer = 0.5;
      this.catRig.squash(0.84, 1.24);
      spawnFloatingText(
        this,
        GRILL_CX,
        FISH_REST_Y - 24,
        lang === 'vi' ? '★ HOÀN HẢO!' : '★ PERFECT!',
        '#ffe45e',
        11,
        28,
        840,
      );
    } else if (grade === 'good') {
      sound.comboChime(this.sim.grades.length, false);
      this.catRig.squash(0.92, 1.12);
      spawnFloatingText(
        this,
        GRILL_CX,
        FISH_REST_Y - 22,
        lang === 'vi' ? '✓ GIÒN NGON!' : '✓ GOOD!',
        '#9af089',
        10,
        24,
        760,
      );
    } else {
      sound.mothBonk();
      this.catRig.squash(1.24, 0.76);
      spawnFloatingText(
        this,
        GRILL_CX,
        FISH_REST_Y - 22,
        lang === 'vi' ? '× HƠI KHÉT!' : '× CHARRED!',
        '#ff8278',
        10,
        24,
        820,
      );
      if (store.state.settings.screenShake) {
        this.cameras.main.shake(95, 0.005);
      }
    }

    // Parabolic sizzling flip arc + upside-down turn + landing sizzle burst!
    const nextFlipY = !this.fishFlipped;
    this.fishFlipped = nextFlipY;
    this.tweens.killTweensOf(this.fishSprite);

    this.tweens.add({
      targets: this.fishShadow,
      scaleX: 0.55,
      scaleY: 0.55,
      alpha: 0.24,
      duration: 155,
      yoyo: true,
      ease: 'Quad.Out',
    });

    this.tweens.add({
      targets: this.fishSprite,
      y: FISH_REST_Y - 38,
      scaleX: 2.15,
      scaleY: 0.45,
      angle: nextFlipY ? -14 : 14,
      duration: 155,
      ease: 'Quad.Out',
      onComplete: () => {
        if (!this.fishSprite.active) return;
        this.fishSprite.setFlipY(nextFlipY);
        if (this.fishBaseTint !== null) {
          this.fishSprite.setTint(this.fishBaseTint);
        } else {
          this.fishSprite.clearTint();
        }
        this.tweens.add({
          targets: this.fishSprite,
          y: FISH_REST_Y,
          scaleX: 2.26,
          scaleY: 1.72,
          angle: 0,
          duration: 155,
          ease: 'Quad.In',
          onComplete: () => {
            if (!this.fishSprite.active) return;
            // Sizzle puff ring + embers upon touching the hot iron grate
            sound.grassRustle();
            for (let i = 0; i < 8; i++) {
              this.spawnSteam(
                GRILL_CX + (i - 3.5) * 8,
                FISH_REST_Y + 4,
                grade === 'charred',
              );
            }
            for (let i = 0; i < (grade === 'perfect' ? 10 : 5); i++) {
              this.spawnEmber(GRILL_CX + (Math.random() - 0.5) * 56, FISH_REST_Y + 2);
            }
            if (grade === 'perfect') {
              spawnParticleBurst(this, GRILL_CX, FISH_REST_Y - 4, 2, 8, 0xffe45e, 34, 42);
            }
            this.tweens.add({
              targets: this.fishSprite,
              scaleX: 2,
              scaleY: 2,
              duration: 130,
              ease: 'Back.Out',
              onComplete: () => {
                this.flipLocked = false;
                if (finished) {
                  this.finishSession(true);
                }
              },
            });
          },
        });
      },
    });
  }

  private computeSearTint(): number | null {
    const count = this.sim.grades.length;
    if (count === 0) return null;
    const charCount = this.sim.grades.filter((g) => g === 'charred').length;
    const perfCount = this.sim.grades.filter((g) => g === 'perfect').length;
    if (charCount >= 2) return 0x6b5856;
    if (charCount === 1 && count === 1) return 0xa68d84;
    if (count === 1) return 0xffe6b3;
    if (count === 2) return charCount > 0 ? 0xc29e82 : 0xffd27a;
    return perfCount >= 2 && charCount === 0 ? 0xffc654 : 0xedb86e;
  }

  private finishSession(persist: boolean): void {
    if (this.summaryShown) return;
    this.summaryShown = true;
    const finalGrade = this.sim.finalGrade ?? 'good';
    const result = buildBentoFromGrill(this.activeFish.rarity, finalGrade, this.sim.usingPractice);

    if (persist) {
      // Consume 1 bag fish for non-practice cooks (guarded against negative counts)
      if (!this.sim.usingPractice && (store.state.fishBag[this.activeFish.id] ?? 0) > 0) {
        store.state.fishBag[this.activeFish.id] -= 1;
        if (store.state.fishBag[this.activeFish.id] <= 0) {
          delete store.state.fishBag[this.activeFish.id];
        }
      }
      // Forward buff if store.setBento is wired by parent sprint integration
      const extStore = store as unknown as BentoCapableStore;
      extStore.setBento?.(result.buff, this.sim.usingPractice ? null : this.activeFish.id);

      if (result.bonusCoins > 0) {
        store.addCoins(result.bonusCoins);
      } else {
        store.saveNow();
      }
    }

    if (finalGrade === 'perfect') {
      sound.victory();
      sound.meow();
    } else if (finalGrade === 'good') {
      sound.fishCatch(false);
    } else {
      sound.coin();
    }

    this.refreshHud();
    this.rebuildFishSelector();
    this.showSummaryCard(result);
  }

  private debugFlipNow(forcePerfect = true): void {
    if (this.summaryShown || this.sim.finished) return;
    this.flipLocked = false;
    if (forcePerfect) {
      this.sim.cursor = this.sim.targetCenter;
    }
    this.handleFlip();
  }

  private debugDoneDemo(grade: FlipGrade = 'perfect'): void {
    if (this.summaryShown) return;
    this.flipLocked = false;
    this.sim.grades =
      grade === 'perfect'
        ? ['perfect', 'perfect', 'good']
        : grade === 'good'
          ? ['good', 'good', 'charred']
          : ['charred', 'good', 'charred'];
    this.sim.round = 3;
    this.sim.finished = true;
    this.sim.finalGrade = grade;
    this.fishBaseTint = this.computeSearTint();
    if (this.fishBaseTint !== null) this.fishSprite.setTint(this.fishBaseTint);
    this.setBiscuitQuote(grade);
    this.renderPips();
    this.finishSession(false);
  }

  private closeSummaryOverlay(): void {
    if (this.summaryOverlay) {
      this.summaryOverlay.destroy(true);
      this.summaryOverlay = null;
    }
  }

  private showSummaryCard(result: GrillBentoResult): void {
    this.closeSummaryOverlay();
    const lang = store.state.settings.lang;
    const { buff, bonusCoins, xpBonus } = result;
    const meta = BENTO_NAMES[buff.kind];

    const gradeColor =
      buff.grade === 'perfect' ? '#ffe45e' : buff.grade === 'good' ? '#9af089' : '#ff9482';
    const gradeHex =
      buff.grade === 'perfect' ? 0xffe45e : buff.grade === 'good' ? 0x9af089 : 0xd96b5c;
    const gradeTitle =
      buff.grade === 'perfect'
        ? lang === 'vi' ? '★ VÀNG ƯƠM HOÀN HẢO!' : '★ GOLDEN PERFECTION!'
        : buff.grade === 'good'
          ? lang === 'vi' ? '✓ GIÒN THƠM HẤP DẪN!' : '✓ CRISPY & DELICIOUS!'
          : lang === 'vi' ? '× HUN KHÓI ĐẬM ĐÀ!' : '× EXTRA SMOKY!';

    const overlay = this.add.container(0, 0).setDepth(200).setScrollFactor(0);
    overlay.add(
      this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x0f0912, 0.6).setInteractive(),
    );

    const card = this.add.container(GAME_W / 2, 137);
    const cardFrame = makeNineSlicePanel(this, -152, -88, 304, 176, 2);
    const panel = this.add.graphics();
    // Divider under title banner
    panel.fillStyle(0x8f5d38, 0.85);
    panel.fillRect(-136, -45, 272, 1);
    // Left lacquered bento display pedestal
    drawWoodPanel(panel, -136, -37, 94, 78, 0x1c1218, gradeHex, 0.99);
    panel.fillStyle(gradeHex, 0.14);
    panel.fillCircle(-89, -2, 26);
    card.add([cardFrame, panel]);

    card.add(
      makePixelText(this, 0, -71, lang === 'vi' ? 'CƠM HỘP HOÀN TẤT!' : 'BENTO READY!', {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe47a',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    card.add(
      makePixelText(this, 0, -55, gradeTitle, {
        font: 'pixel_sm_outline',
        size: 13,
        color: gradeColor,
        originX: 0.5,
        originY: 0.5,
      }),
    );

    // Lacquered bento_icons sprite when loaded, else crisp hand-pixelled bento box fallback
    if (this.textures.exists('bento_icons')) {
      card.add(this.add.image(-89, -5, 'bento_icons', BENTO_FRAME[buff.kind]).setScale(2.75));
    } else {
      const boxG = this.add.graphics();
      this.drawFallbackBento(boxG, -89, -4, buff.kind);
      card.add(boxG);
      const sheet = this.activeFish.sheet ?? 'fish_sheet';
      if (this.textures.exists(sheet)) {
        const mini = this.add.image(-95, -5, sheet, this.activeFish.frame).setScale(1);
        if (this.fishBaseTint !== null) mini.setTint(this.fishBaseTint);
        card.add(mini);
      }
    }

    card.add(
      makePixelText(this, -89, 26, lang === 'vi' ? meta.vi : meta.en, {
        font: 'pixel_sm_outline',
        size: 13,
        color: meta.color,
        originX: 0.5,
        originY: 0.5,
        maxWidth: 86,
        align: 'center',
        lineSpacing: -1,
      }),
    );

    // Buff stat rows on right
    const atkPct = Math.round((buff.atkMult - 1) * 100);
    const hpPct = Math.round((buff.hpMult - 1) * 100);
    const critPct = Math.round(buff.critBonus * 100);
    const coinPct = Math.round((buff.coinMult - 1) * 100);

    const rows: readonly [string, string, string][] = [
      [lang === 'vi' ? 'CÔNG (ATK)' : 'SQUAD ATK', `+${atkPct}%`, '#ffbd70'],
      [lang === 'vi' ? 'MÁU (HP)' : 'SQUAD HP', `+${hpPct}%`, '#9ef0a2'],
      [lang === 'vi' ? 'CHÍ MẠNG' : 'CRIT RATE', `+${critPct}%`, '#7ee6ff'],
      [
        lang === 'vi' ? 'TIỀN & XP' : 'BONUS',
        `+${bonusCoins}g  +${xpBonus} XP`,
        '#ffd54a',
      ],
      [
        lang === 'vi' ? 'HIỆU LỰC' : 'DURATION',
        `${buff.battlesLeft} ${lang === 'vi' ? 'trận' : buff.battlesLeft === 1 ? 'battle' : 'battles'} (+${coinPct}%g)`,
        '#f2d6ff',
      ],
    ];

    for (let i = 0; i < rows.length; i++) {
      const [label, value, color] = rows[i];
      const ry = -29 + i * 16;
      card.add(
        makePixelText(this, -32, ry, label, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#d6c5cf',
          originX: 0,
          originY: 0.5,
        }),
      );
      card.add(
        makePixelText(this, 138, ry, value, {
          font: 'pixel_sm_outline',
          size: 13,
          color,
          originX: 1,
          originY: 0.5,
        }),
      );
    }

    // Hilarious charred bonus quip or practice note
    const footnote =
      buff.grade === 'charred'
        ? lang === 'vi'
          ? '"Giòn như gạch thành cổ... tăng uy lực tinh thần!"'
          : '"Crunchy as castle bricks... adds bold smoky grit!"'
        : this.sim.usingPractice
          ? lang === 'vi'
            ? 'Món tập nướng — câu thêm cá xịn để tăng lượt buff!'
            : 'Practice dish — grill rare fish for 2–3× battle buffs!'
          : lang === 'vi'
            ? 'Buff cơm hộp sẵn sàng cho trận Đường Thành tiếp theo!'
            : 'Bento buff packed & ready for your next Castle Battle!';
    card.add(
      makePixelText(this, 0, 48, footnote, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#e8dcc8',
        originX: 0.5,
        originY: 0.5,
        maxWidth: 282,
        align: 'center',
      }),
    );

    const cookAgainBtn = makeWoodButton(this, {
      x: -92,
      y: 68,
      w: 84,
      h: 21,
      label: lang === 'vi' ? 'NƯỚNG TIẾP' : 'COOK AGAIN',
      fontSize: 6,
      fillHex: 0x3b6944,
      hoverHex: 0x4f895a,
      borderHex: 0xf5c242,
      depth: 205,
      onClick: () => {
        const next = this.pickDefaultFish(this.sim.usingPractice ? undefined : this.activeFish.id);
        this.startGrillSession(next.fish, next.usingPractice);
      },
    });
    const gardenBtn = makeWoodButton(this, {
      x: 0,
      y: 68,
      w: 84,
      h: 21,
      label: t(lang, 'garden'),
      fontSize: 6,
      fillHex: 0x5c3a28,
      hoverHex: 0x7d5034,
      depth: 205,
      onClick: () => transitionToScene(this, 'GardenScene', {}, 'curtain'),
    });
    const battleBtn = makeWoodButton(this, {
      x: 92,
      y: 68,
      w: 84,
      h: 21,
      label: lang === 'vi' ? 'CHIẾN ▶' : 'BATTLE ▶',
      fontSize: 6,
      fillHex: 0x7c3532,
      hoverHex: 0xa14440,
      borderHex: 0xffd066,
      depth: 205,
      onClick: () => transitionToScene(this, 'BattleScene', {}, 'bayer'),
    });
    card.add([cookAgainBtn, gardenBtn, battleBtn]);

    overlay.add(card);
    this.summaryOverlay = overlay;

    card.setScale(0.84).setAlpha(0);
    this.tweens.add({
      targets: card,
      scaleX: 1,
      scaleY: 1,
      alpha: 1,
      duration: 240,
      ease: 'Back.Out',
    });
  }

  private drawFallbackBento(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    kind: GrillBentoKind,
  ): void {
    const rim = kind === 'feast' ? 0xf5c242 : kind === 'sushi' ? 0x59b8d9 : 0xc44b3b;
    // Lacquered dark wood box with golden divider
    g.fillStyle(0x140b14, 1);
    g.fillRect(cx - 24, cy - 16, 48, 32);
    g.fillStyle(rim, 1);
    g.fillRect(cx - 22, cy - 14, 44, 28);
    g.fillStyle(0x24161a, 1);
    g.fillRect(cx - 20, cy - 12, 40, 24);
    // Warm fluffy rice compartment on right
    g.fillStyle(0xfaf4e6, 1);
    g.fillRect(cx + 3, cy - 10, 15, 11);
    g.fillStyle(0x2c1b20, 1);
    g.fillRect(cx + 9, cy - 6, 3, 2); // tiny sesame/nori speck
    // Veggie garnish on bottom right
    g.fillStyle(0x5fa650, 1);
    g.fillRect(cx + 3, cy + 3, 7, 7);
    g.fillStyle(0xf26449, 1);
    g.fillCircle(cx + 14, cy + 6, 3);
    // Main compartment warm backing
    g.fillStyle(kind === 'soup' ? 0xb87638 : 0x3b2422, 1);
    g.fillRect(cx - 18, cy - 10, 19, 20);
  }

  private spawnSteam(x: number, y: number, smoky: boolean): void {
    if (this.steam.length >= 28) this.steam.shift();
    this.steam.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 9,
      vy: -(14 + Math.random() * 14),
      r: smoky ? 3.5 : 2.5,
      maxR: smoky ? 8.5 : 6.5,
      age: 0,
      life: smoky ? 1.15 : 0.95 + Math.random() * 0.45,
      color: smoky ? 0x7a6c70 : 0xfff4e0,
      alpha: smoky ? 0.34 : 0.24,
    });
  }

  private spawnEmber(x: number, y: number): void {
    if (this.embers.length >= 22) this.embers.shift();
    this.embers.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 20,
      vy: -(24 + Math.random() * 26),
      r: Math.random() < 0.35 ? 1.5 : 1,
      age: 0,
      life: 0.65 + Math.random() * 0.5,
      color: Math.random() < 0.5 ? 0xffd15c : 0xff7733,
    });
  }

  update(time: number, delta: number): void {
    const dt = Math.min(Math.max(delta / 1000, 0), 0.05);
    const timeSec = time / 1000;

    if (!this.flipLocked && !this.summaryShown && !this.sim.finished) {
      stepGrillState(this.sim, dt);
      // Gentle micro-sizzle jitter while resting on hot grate
      const jx = Math.round(Math.sin(timeSec * 31) * 0.6);
      const jy = Math.round(Math.cos(timeSec * 23) * 0.5);
      this.fishSprite.setPosition(GRILL_CX + jx, FISH_REST_Y + jy);
    }

    // Subtle window sunset cloud drift
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x += c.speed * dt;
      if (c.x > 332 + 12) c.x = 172 - c.w;
    }

    // Ambient rising steam (grill + right-side tea mug) & glowing coal embers
    this.steamTimer -= dt;
    if (this.steamTimer <= 0) {
      this.steamTimer = 0.2 + Math.random() * 0.14;
      const smoky = this.sim.grades.includes('charred');
      this.spawnSteam(GRILL_CX + (Math.random() - 0.5) * 44, FISH_REST_Y - 2, smoky);
      if (Math.random() < 0.45) {
        this.spawnSteam(416 + (Math.random() - 0.5) * 4, 128, false);
      }
    }
    this.emberTimer -= dt;
    if (this.emberTimer <= 0) {
      this.emberTimer = 0.26 + Math.random() * 0.2;
      this.spawnEmber(GRILL_CX + (Math.random() - 0.5) * 86, 134);
    }

    for (let i = this.steam.length - 1; i >= 0; i--) {
      const p = this.steam[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.steam.splice(i, 1);
        continue;
      }
      p.x += (p.vx + Math.sin(timeSec * 2.5 + i) * 4) * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.age += dt;
      if (e.age >= e.life) {
        this.embers.splice(i, 1);
        continue;
      }
      e.x += (e.vx + Math.sin(timeSec * 6 + i * 1.7) * 8) * dt;
      e.y += e.vy * dt;
    }

    // Cute companion cat idle bounce & celebration animation
    this.catAnimTimer += dt;
    if (this.catCelebrateTimer > 0) {
      this.catCelebrateTimer = Math.max(0, this.catCelebrateTimer - dt);
      const hop = Math.round(Math.sin((this.catCelebrateTimer / 0.5) * Math.PI) * 10);
      this.catRig.container.setPosition(108, 144 - hop);
      this.catRig.shadow.setY(1 + hop);
      this.catRig.setFrame(4);
    } else {
      this.catRig.container.setPosition(108, 144);
      this.catRig.shadow.setY(1);
      this.catRig.setFrame(Math.floor(this.catAnimTimer * 2.4) % 2 === 0 ? 0 : 1);
    }

    this.renderDynamicFx(timeSec);
    this.renderTimingBar(timeSec);
  }

  private renderDynamicFx(timeSec: number): void {
    // Soft window sunset clouds (clipped inside window 172..332)
    const cg = this.windowCloudsGfx;
    cg.clear();
    cg.fillStyle(0xffdeb8, 0.42);
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const left = Math.max(172, Math.round(c.x));
      const right = Math.min(332, Math.round(c.x + c.w));
      if (right > left) {
        cg.fillRect(left, c.y, right - left, 4);
        if (right - left > 10) {
          cg.fillRect(left + 4, c.y - 2, right - left - 8, 2);
        }
      }
    }

    // Soft organic circular warm glows around hanging paper lanterns
    const lg = this.lanternGlowGfx;
    lg.clear();
    for (let i = 0; i < 2; i++) {
      const lx = i === 0 ? 169 : 335;
      const ly = 45;
      const flicker = 0.88 + 0.12 * Math.sin(timeSec * 4.2 + i * 2.3);
      lg.fillStyle(0xff9e44, 0.08 * flicker);
      lg.fillCircle(lx, ly, 24);
      lg.fillStyle(0xffc966, 0.14 * flicker);
      lg.fillCircle(lx, ly, 14);
      lg.fillStyle(0xfff1a8, 0.18 * flicker);
      lg.fillCircle(lx, ly, 8);
    }

    // Charcoal pit radiant orange-red organic glows + flickering pixel flames
    const fg = this.flameGfx;
    fg.clear();
    const coalPulse = 0.86 + 0.14 * Math.sin(timeSec * 5.8);
    fg.fillStyle(0xff4a1c, 0.14 * coalPulse);
    fg.fillEllipse(GRILL_CX, 136, 128, 34);
    fg.fillStyle(0xff7c24, 0.22 * coalPulse);
    fg.fillCircle(GRILL_CX - 30, 136, 16);
    fg.fillCircle(GRILL_CX + 30, 136, 16);
    fg.fillStyle(0xffb845, 0.25 * coalPulse);
    fg.fillCircle(GRILL_CX, 135, 18);

    // 10 flickering layered pixel flame tongues rising between coal nuggets
    for (let i = 0; i < 10; i++) {
      const fx = 186 + i * 12;
      const wave = 0.5 + 0.5 * Math.sin(timeSec * (8.5 + (i % 3) * 1.9) + i * 1.4);
      const fh = Math.round(5 + wave * 8);
      const fy = 144 - fh;
      const sway = Math.round(Math.sin(timeSec * 6.5 + i * 2.1) * 1.4);

      fg.fillStyle(0xe83b1c, 0.88);
      fg.fillRect(fx - 3, fy + 2, 6, fh - 1);
      fg.fillStyle(0xff8c24, 0.92);
      fg.fillRect(fx - 2 + sway, fy + 1, 4, Math.max(2, fh - 2));
      fg.fillStyle(0xffe66b, 0.95);
      fg.fillRect(fx - 1 + sway, fy + 3, 2, Math.max(2, fh - 4));
    }

    // Organic rising steam circles & glowing ember sparks
    const pg = this.particlesGfx;
    pg.clear();
    for (let i = 0; i < this.steam.length; i++) {
      const p = this.steam[i];
      const frac = p.age / p.life;
      const r = p.r + (p.maxR - p.r) * frac;
      const alpha = p.alpha * Math.sin(frac * Math.PI);
      pg.fillStyle(p.color, Math.max(0, alpha));
      pg.fillCircle(Math.round(p.x), Math.round(p.y), Math.max(1, Math.round(r)));
    }
    for (let i = 0; i < this.embers.length; i++) {
      const e = this.embers[i];
      const frac = e.age / e.life;
      const alpha = Math.max(0, (1 - frac) * 0.95);
      pg.fillStyle(e.color, alpha);
      pg.fillCircle(Math.round(e.x), Math.round(e.y), e.r);
    }
  }

  private renderPips(): void {
    const lang = store.state.settings.lang;
    const shownRound = Math.min(this.sim.totalRounds, this.sim.round);
    this.roundTxt.setText(sanitizePixelText(`${lang === 'vi' ? 'LẬT' : 'FLIP'} ${shownRound}/${this.sim.totalRounds}`));

    const g = this.pipsGfx;
    g.clear();
    for (let i = 0; i < 3; i++) {
      const px = 29 + i * 20;
      const py = 206;
      const grade = this.sim.grades[i];
      const isCurrent = !this.sim.finished && i === this.sim.grades.length;

      g.fillStyle(0x140c16, 1);
      g.fillCircle(px, py, 8);
      if (grade === 'perfect') {
        g.fillStyle(0xffe052, 1);
        g.fillCircle(px, py, 7);
        g.fillStyle(0x523910, 1);
        g.fillCircle(px, py, 5);
        this.pipLabels[i].setText(sanitizePixelText('★')).setTint(cssColorToHex('#ffe45e'));
      } else if (grade === 'good') {
        g.fillStyle(0x7fd96c, 1);
        g.fillCircle(px, py, 7);
        g.fillStyle(0x1f3d1c, 1);
        g.fillCircle(px, py, 5);
        this.pipLabels[i].setText(sanitizePixelText('✓')).setTint(cssColorToHex('#a6f598'));
      } else if (grade === 'charred') {
        g.fillStyle(0xe85a4f, 1);
        g.fillCircle(px, py, 7);
        g.fillStyle(0x451a1a, 1);
        g.fillCircle(px, py, 5);
        this.pipLabels[i].setText(sanitizePixelText('×')).setTint(cssColorToHex('#ff9488'));
      } else {
        g.fillStyle(isCurrent ? 0xf5c242 : 0x5c4238, 1);
        g.fillCircle(px, py, 7);
        g.fillStyle(0x26181f, 1);
        g.fillCircle(px, py, 5);
        this.pipLabels[i].setText(sanitizePixelText(`${i + 1}`)).setTint(cssColorToHex(isCurrent ? '#ffe594' : '#8f7d76'));
      }
    }
  }

  private renderTimingBar(timeSec: number): void {
    const g = this.barGfx;
    g.clear();

    // Outer ink frame & recessed brass rim
    g.fillStyle(0x140b14, 1);
    g.fillRect(BAR_X - 2, BAR_Y - 2, BAR_W + 4, BAR_H + 4);
    g.fillStyle(0x9c6b3e, 1);
    g.fillRect(BAR_X - 1, BAR_Y - 1, BAR_W + 2, BAR_H + 2);

    // Red charred outer zone
    g.fillStyle(0x6e232a, 1);
    g.fillRect(BAR_X, BAR_Y, BAR_W, BAR_H);
    g.fillStyle(0x8c2e36, 1);
    g.fillRect(BAR_X, BAR_Y + 1, BAR_W, 4);

    // Subtle ember tick notches across the heat gauge
    g.fillStyle(0x4a161c, 0.7);
    for (let tx = BAR_X + 16; tx < BAR_X + BAR_W - 4; tx += 16) {
      g.fillRect(tx, BAR_Y, 1, BAR_H);
    }

    // Amber GOOD zone
    const goodL = Math.max(0, this.sim.targetCenter - this.sim.goodHalf);
    const goodR = Math.min(1, this.sim.targetCenter + this.sim.goodHalf);
    const gx = Math.round(BAR_X + goodL * BAR_W);
    const gw = Math.max(4, Math.round((goodR - goodL) * BAR_W));
    g.fillStyle(0xd98424, 1);
    g.fillRect(gx, BAR_Y, gw, BAR_H);
    g.fillStyle(0xf5b042, 1);
    g.fillRect(gx, BAR_Y + 1, gw, 5);
    g.fillStyle(0x1c1218, 0.7);
    g.fillRect(gx, BAR_Y, 1, BAR_H);
    g.fillRect(gx + gw - 1, BAR_Y, 1, BAR_H);

    // Shimmering golden PERFECT sweet-spot
    const perfL = Math.max(0, this.sim.targetCenter - this.sim.perfectHalf);
    const perfR = Math.min(1, this.sim.targetCenter + this.sim.perfectHalf);
    const px = Math.round(BAR_X + perfL * BAR_W);
    const pw = Math.max(4, Math.round((perfR - perfL) * BAR_W));
    const shimmer = 0.72 + 0.28 * Math.sin(timeSec * 8.5);
    g.fillStyle(0xffdc47, 1);
    g.fillRect(px, BAR_Y, pw, BAR_H);
    g.fillStyle(0xfff9c4, shimmer);
    g.fillRect(px + 1, BAR_Y + 1, Math.max(2, pw - 2), 6);
    const centerX = Math.round(BAR_X + this.sim.targetCenter * BAR_W);
    g.fillStyle(0xffffff, 0.85 * shimmer);
    g.fillRect(centerX, BAR_Y + 2, 1, BAR_H - 4);
    g.fillStyle(0x52310d, 0.85);
    g.fillRect(px, BAR_Y, 1, BAR_H);
    g.fillRect(px + pw - 1, BAR_Y, 1, BAR_H);

    // Crisp oscillating white-and-gold indicator needle with top/bottom pointer caps
    const nx = Math.round(BAR_X + this.sim.cursor * BAR_W);
    const inPerf = Math.abs(this.sim.cursor - this.sim.targetCenter) <= this.sim.perfectHalf;
    g.fillStyle(0x140b14, 1);
    g.fillRect(nx - 3, BAR_Y - 4, 6, BAR_H + 8);
    g.fillStyle(inPerf ? 0xffe866 : 0xffffff, 1);
    g.fillRect(nx - 2, BAR_Y - 3, 4, BAR_H + 6);
    g.fillStyle(inPerf ? 0xffffff : 0xffe484, 1);
    g.fillRect(nx - 1, BAR_Y - 2, 2, BAR_H + 4);
    // Tiny top & bottom gold pointer crests
    g.fillStyle(0xffd54a, 1);
    g.fillRect(nx - 4, BAR_Y - 4, 8, 2);
    g.fillRect(nx - 4, BAR_Y + BAR_H + 2, 8, 2);
  }

  private refreshHud(): void {
    this.coinTxt.setText(sanitizePixelText(`${store.state.coins}g`));
    this.bagTxt.setText(sanitizePixelText(`${totalBagFishCount(store.state)}`));
  }
}
