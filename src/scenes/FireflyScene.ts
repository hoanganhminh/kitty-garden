import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { t } from '../data/i18n.ts';
import { ensureBayerSkyTexture } from '../fx/BayerSky.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { attachAtmospherePostFX, updateAtmosphereUniforms } from '../fx/PixelShaders.ts';
import { playSceneEnterTransition, transitionToScene, type TransitionStyle } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import {
  catchFireflyAt,
  computeFireflySummary,
  createFireflyGame,
  FIREFLY_MAX_X,
  FIREFLY_MAX_Y,
  FIREFLY_MIN_X,
  FIREFLY_MIN_Y,
  stepFireflyGame,
  type FireflyGameState,
  type FireflyRank,
  type FireflySummary,
  type FireflyTarget,
} from '../systems/fireflySim.ts';
import { totalBagFishCount } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { store } from '../systems/store.ts';
import { detectCoarsePointer, shouldShowTouchControls, type TouchMode } from '../systems/touchInput.ts';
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
import { TouchControls } from '../ui/TouchControls.ts';

interface NetSwingFx {
  x: number;
  y: number;
  age: number;
  life: number;
  color: number;
  maxR: number;
}

interface TwinkleStar {
  x: number;
  y: number;
  phase: number;
  speed: number;
  color: number;
  big: boolean;
}

interface BgMote {
  x: number;
  y: number;
  phase: number;
  speed: number;
}

const GAME_W = 480;
const GAME_H = 270;
const MEADOW_TOP_Y = 192;
const CAT_BASE_Y = 228;
const NET_CATCH_RADIUS = 20;
const ROUND_DURATION_SEC = 30;
const TIME_BAR_X = 236;
const TIME_BAR_Y = 11;
const TIME_BAR_W = 112;
const TIME_BAR_H = 8;

const RANK_COLORS: Record<FireflyRank, { hex: string; num: number; bond: number }> = {
  S: { hex: '#ffe45e', num: 0xffe45e, bond: 8 },
  A: { hex: '#7efaff', num: 0x7efaff, bond: 5 },
  B: { hex: '#a8eb72', num: 0xa8eb72, bond: 3 },
  C: { hex: '#eadcc5', num: 0xd8c3a5, bond: 2 },
};

/**
 * Dusk Firefly & Leaf Catcher — cozy 30-second twilight woodland clearing mini-game.
 */
export class FireflyScene extends Phaser.Scene {
  private sim!: FireflyGameState;
  private prevBest = 0;
  private resultsShown = false;

  private catRig!: CatAvatarRig;
  private catX = 240;
  private catTargetX = 240;
  private catJumpT = 0;
  private catSwipeTimer = 0;
  private catAnimTimer = 0;
  private catFacingRight = true;

  private netX = 240;
  private netY = 132;
  private pointerActive = false;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: {
    A: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    W: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
    ESC: Phaser.Input.Keyboard.Key;
  };

  private skyFxGfx!: Phaser.GameObjects.Graphics;
  private lanternGlowGfx!: Phaser.GameObjects.Graphics;
  private targetGfx!: Phaser.GameObjects.Graphics;
  private netGfx!: Phaser.GameObjects.Graphics;
  private fgGrassGfx!: Phaser.GameObjects.Graphics;
  private timeBarGfx!: Phaser.GameObjects.Graphics;

  private scoreTxt!: Phaser.GameObjects.BitmapText;
  private comboTxt!: Phaser.GameObjects.BitmapText;
  private timeTxt!: Phaser.GameObjects.BitmapText;
  private bestTxt!: Phaser.GameObjects.BitmapText;

  private stars: TwinkleStar[] = [];
  private bgMotes: BgMote[] = [];
  private swings: NetSwingFx[] = [];
  private fgBlades: { x: number; h: number; lean: number; phase: number; dark: boolean }[] = [];
  private touchControls!: TouchControls;
  private isTouchDevice = false;
  private lastInputWasKeyboard = false;

  constructor() {
    super('FireflyScene');
  }

  create(data?: { __transStyle?: TransitionStyle }): void {
    const lang = store.state.settings.lang;
    platform.setPresence('Catching Twilight Fireflies');
    playSceneEnterTransition(this, data?.__transStyle ?? 'iris', 260);
    sound.setRainAmbience(false);
    sound.playBgm('fishing');

    this.input.once('pointerdown', () => {
      sound.unlock();
      sound.playBgm('fishing');
    });

    this.prevBest = store.state.stats.bestFireflyScore;
    this.sim = createFireflyGame(ROUND_DURATION_SEC);
    this.resultsShown = false;
    this.swings = [];
    this.catX = 240;
    this.catTargetX = 240;
    this.catJumpT = 0;
    this.catSwipeTimer = 0;
    this.catAnimTimer = 0;
    this.catFacingRight = true;
    this.netX = 240;
    this.netY = 128;
    this.pointerActive = false;
    this.isTouchDevice = detectCoarsePointer();
    this.lastInputWasKeyboard = false;

    this.seedInitialTargets();
    this.buildBackdrop();
    this.buildPlayerCat();
    this.buildHud(lang);

    this.touchControls = new TouchControls(this, {
      x: 34,
      y: 214,
      radius: 16,
      depth: 90,
      actionLabel: t(lang, 'catchAction'),
      actionX: 444,
      actionY: 214,
      actionFill: 0x3b6944,
      onAction: () => {
        if (this.sim.finished || this.resultsShown) return;
        this.attemptCatch(this.netX, this.netY);
      },
    });
    this.touchControls.container.setScrollFactor(0);
    this.syncTouchControlsVisibility();
    const unsubPortrait = mobileBridge.onPortraitChange(() => this.syncTouchControlsVisibility());
    const unsubCluster = mobileBridge.onLandscapeClusterChange(() => this.syncTouchControlsVisibility());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubPortrait();
      unsubCluster();
      this.touchControls?.destroy();
    });

    mobileBridge.setScene(
      'FireflyScene',
      {
        onAction: () => {
          sound.unlock();
          if (this.sim.finished || this.resultsShown) return;
          this.attemptCatch(this.netX, this.netY);
        },
        onGoScene: (sceneKey, payload) => transitionToScene(this, sceneKey, payload ?? {}, 'curtain'),
        onToggleLang: () => {
          store.updateSettings({ lang: store.state.settings.lang === 'en' ? 'vi' : 'en' });
          this.scene.restart();
        },
      },
      {
        lang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        zoneLabel: lang === 'vi' ? 'ĐOM ĐÓM' : 'FIREFLIES',
        actionLabel: t(lang, 'portraitNet'),
        forceFit: false,
        focusNormX: 0.5,
      },
    );

    this.setupInput();

    // Subtle twilight WebGL grading + vignette (gracefully no-ops in Canvas mode)
    if (store.state.settings.shadersEnabled) {
      const fx = attachAtmospherePostFX(this);
      updateAtmosphereUniforms(fx, 'night', 0);
    }

    bindAchievementToast(
      this,
      (fn) => store.onAchievement(fn),
      () => store.state.settings.lang,
    );

    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      finishDemo: () => this.finishDemo(),
      setTouchMode: (mode: TouchMode) => {
        store.state.settings.touchControls = mode;
        if (mode === 'on') this.lastInputWasKeyboard = false;
        this.syncTouchControlsVisibility();
      },
    };

    // Draw initial crisp frame immediately so first render / screenshots glow cleanly
    this.renderSceneFx(0);
    this.refreshHud();
  }

  private seedInitialTargets(): void {
    // Pre-populate a lively twilight glade on frame 1 while preserving full 30s clock
    const savedTime = this.sim.timeLeft;
    for (let i = 0; i < 6; i++) {
      stepFireflyGame(this.sim, 0.32);
    }
    this.sim.timeLeft = savedTime;
    this.sim.finished = false;
    // Guarantee at least one shimmering rare moon moth is visible early for visual charm
    if (!this.sim.targets.some((tgt) => tgt.kind === 'moon_moth') && this.sim.targets.length > 0) {
      const first = this.sim.targets[0];
      first.kind = 'moon_moth';
      first.points = 4;
      first.coins = 9;
      first.radius = 10;
      first.x = 310;
      first.y = 106;
    }
  }

  private buildBackdrop(): void {
    // 1. Ordered 4x4 Bayer-dithered starry night sky
    const skyKey = ensureBayerSkyTexture(this, 'night', GAME_W, 200, 1);
    this.add.image(GAME_W / 2, 100, skyKey).setDepth(0);

    // 2. Twinkling foreground stars + faint bokeh dust motes
    this.stars = Array.from({ length: 18 }, (_, i) => ({
      x: 20 + ((i * 73 + 17) % (GAME_W - 40)),
      y: 34 + ((i * 37 + 11) % 98),
      phase: i * 0.9,
      speed: 1.6 + (i % 4) * 0.55,
      color: i % 3 === 0 ? 0xbcecff : 0xfff5cc,
      big: i % 5 === 0,
    }));
    this.bgMotes = Array.from({ length: 14 }, (_, i) => ({
      x: 34 + ((i * 59) % (GAME_W - 68)),
      y: 86 + ((i * 29) % 108),
      phase: i * 1.15,
      speed: 0.7 + (i % 3) * 0.28,
    }));
    this.skyFxGfx = this.add.graphics().setDepth(2);

    // 3. Far pine & oak forest ridge silhouettes
    const ridgeFar = this.add.graphics().setDepth(4);
    ridgeFar.fillStyle(0x1b2640, 1);
    ridgeFar.fillRect(0, 162, GAME_W, 38);
    for (let x = 0; x < GAME_W; x += 6) {
      const h = Math.round(8 + Math.sin(x * 0.025 + 0.6) * 10 + Math.cos(x * 0.068) * 6);
      ridgeFar.fillRect(x, 162 - h, 6, h);
    }
    // Distant layered pine spires
    for (let i = 0; i < 16; i++) {
      const px = i * 32 + ((i * 11) % 10);
      const peakY = 128 + ((i * 17) % 24);
      this.drawPixelPine(ridgeFar, px, 174, peakY, 13, 0x162138);
    }

    // 4. Midground dark woodland silhouette + tiny warm distant cottage lights
    const ridgeMid = this.add.graphics().setDepth(6);
    ridgeMid.fillStyle(0x13222e, 1);
    ridgeMid.fillRect(0, 176, GAME_W, 24);
    const canopyCenters = [16, 48, 86, 128, 356, 398, 434, 466];
    for (let i = 0; i < canopyCenters.length; i++) {
      const cx = canopyCenters[i];
      const r = 18 + (i % 3) * 6;
      const cy = 172 - (i % 2) * 8;
      this.drawPixelCanopy(ridgeMid, cx, cy, r, 0x12222c);
      this.drawPixelCanopy(ridgeMid, cx - 2, cy - 3, Math.round(r * 0.6), 0x1b303c);
    }
    // Center clearing pine accents
    for (const px of [168, 206, 286, 322]) {
      this.drawPixelPine(ridgeMid, px, 188, 154 + (px % 11), 10, 0x142630);
    }
    // Crisp horizon firemist bands
    ridgeMid.fillStyle(0x284d59, 0.35);
    ridgeMid.fillRect(0, 184, GAME_W, 4);
    ridgeMid.fillStyle(0x3a6f75, 0.22);
    ridgeMid.fillRect(0, 188, GAME_W, 4);

    // 5. Lush olive-teal twilight meadow floor (y = 192..270)
    const meadow = this.add.graphics().setDepth(10);
    meadow.fillStyle(0x141d1c, 1);
    meadow.fillRect(0, MEADOW_TOP_Y - 1, GAME_W, 2);
    meadow.fillStyle(0x294c38, 1);
    meadow.fillRect(0, MEADOW_TOP_Y, GAME_W, 18);
    meadow.fillStyle(0x224030, 1);
    meadow.fillRect(0, MEADOW_TOP_Y + 18, GAME_W, 22);
    meadow.fillStyle(0x1b3327, 1);
    meadow.fillRect(0, MEADOW_TOP_Y + 40, GAME_W, 20);
    meadow.fillStyle(0x14261f, 1);
    meadow.fillRect(0, MEADOW_TOP_Y + 60, GAME_W, 18);

    // Dithered pixel row transitions between meadow bands
    meadow.fillStyle(0x224030, 1);
    for (let x = 0; x < GAME_W; x += 4) {
      meadow.fillRect(x, MEADOW_TOP_Y + 16, 2, 2);
    }
    meadow.fillStyle(0x1b3327, 1);
    for (let x = 2; x < GAME_W; x += 4) {
      meadow.fillRect(x, MEADOW_TOP_Y + 38, 2, 2);
    }

    // Soft moonlit clearing oval under the cat's runway
    meadow.fillStyle(0x325c42, 0.42);
    meadow.fillEllipse(240, 224, 290, 28);
    meadow.fillStyle(0x3d6e4f, 0.28);
    meadow.fillEllipse(240, 224, 180, 18);

    // Subtle organic mossy stepping stones & sleepy twilight wildflowers
    const stoneXs = [118, 164, 210, 256, 304, 350];
    for (let i = 0; i < stoneXs.length; i++) {
      const sx = stoneXs[i];
      const sy = 228 + (i % 2) * 3;
      const sw = 12 + (i % 3) * 2;
      meadow.fillStyle(0x1b2e26, 0.72);
      meadow.fillEllipse(sx + 5, sy + 2, sw, 5);
      meadow.fillStyle(0x4b635e, 0.85);
      meadow.fillEllipse(sx + 5, sy + 1, sw - 2, 3);
    }
    const flowerPalette = [0xffe484, 0xc9b8ff, 0xf5adc8, 0x9ce8f0];
    for (let i = 0; i < 24; i++) {
      const fx = 28 + ((i * 53 + 9) % (GAME_W - 56));
      const fy = MEADOW_TOP_Y + 5 + ((i * 19) % 44);
      meadow.fillStyle(0x366644, 1);
      meadow.fillRect(fx, fy + 2, 2, 2);
      meadow.fillStyle(flowerPalette[i % flowerPalette.length], 0.85);
      meadow.fillRect(fx, fy, 2, 2);
    }

    // 6. Framing ground oak trees, mossy bushes & cozy wooden lantern posts
    if (this.textures.exists('tree_oak')) {
      this.add.ellipse(26, 208, 48, 12, 0x0c1415, 0.5).setDepth(13);
      this.add.image(24, 206, 'tree_oak').setOrigin(0.5, 0.9).setScale(1.18).setTint(0x7c90aa).setDepth(15);
      this.add.ellipse(454, 208, 48, 12, 0x0c1415, 0.5).setDepth(13);
      this.add.image(456, 206, 'tree_oak').setOrigin(0.5, 0.9).setScale(1.18).setFlipX(true).setTint(0x7c90aa).setDepth(15);
    }
    if (this.textures.exists('bush_moss')) {
      this.add.image(56, 206, 'bush_moss').setOrigin(0.5, 0.88).setScale(0.9).setTint(0x6e8596).setDepth(16);
      this.add.image(424, 206, 'bush_moss').setOrigin(0.5, 0.88).setScale(0.9).setFlipX(true).setTint(0x6e8596).setDepth(16);
      this.add.image(14, 232, 'bush_moss').setOrigin(0.5, 0.88).setScale(1.05).setTint(0x556c7a).setDepth(30);
      this.add.image(466, 232, 'bush_moss').setOrigin(0.5, 0.88).setScale(1.05).setFlipX(true).setTint(0x556c7a).setDepth(30);
    }
    if (this.textures.exists('rock_moss')) {
      this.add.image(86, 203, 'rock_moss', 0).setOrigin(0.5, 0.84).setScale(0.8).setTint(0x7c94a6).setDepth(14);
      this.add.image(392, 204, 'rock_moss', 1).setOrigin(0.5, 0.84).setScale(0.8).setTint(0x7c94a6).setDepth(14);
    }

    // Two cozy warm paper lantern posts framing the meadow runway
    const posts = this.add.graphics().setDepth(17);
    for (const lx of [68, 412]) {
      posts.fillStyle(0x160f1c, 1);
      posts.fillRect(lx - 2, 180, 4, 28);
      posts.fillStyle(0x6b452d, 1);
      posts.fillRect(lx - 1, 181, 2, 26);
      // Crossbar hook
      const armDir = lx < 240 ? 1 : -1;
      posts.fillStyle(0x160f1c, 1);
      posts.fillRect(armDir > 0 ? lx - 1 : lx - 9, 180, 10, 3);
      posts.fillStyle(0x8c5a37, 1);
      posts.fillRect(armDir > 0 ? lx : lx - 8, 181, 8, 1);
      // Warm paper lantern body
      const hangX = lx + armDir * 7;
      posts.fillStyle(0x160f1c, 1);
      posts.fillRect(hangX - 3, 183, 6, 8);
      posts.fillStyle(0xffc966, 1);
      posts.fillRect(hangX - 2, 184, 4, 6);
      posts.fillStyle(0xfff5c0, 1);
      posts.fillRect(hangX - 1, 185, 2, 4);
    }

    this.lanternGlowGfx = this.add.graphics().setDepth(18);
    this.targetGfx = this.add.graphics().setDepth(34);
    this.netGfx = this.add.graphics().setDepth(42);
    this.fgGrassGfx = this.add.graphics().setDepth(48);

    // Foreground swaying dark grass blade silhouettes along the very bottom frame
    this.fgBlades = Array.from({ length: 68 }, (_, i) => ({
      x: i * 7 + ((i * 5) % 4),
      h: 10 + ((i * 13) % 13) + (i < 10 || i > 57 ? 8 : 0),
      lean: ((i % 3) - 1) * 1.5,
      phase: i * 0.42,
      dark: i % 2 === 0,
    }));
  }

  private drawPixelPine(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    baseY: number,
    peakY: number,
    halfW: number,
    color: number,
  ): void {
    g.fillStyle(color, 1);
    const totalH = Math.max(4, baseY - peakY);
    for (let y = peakY; y < baseY; y += 2) {
      const frac = (y - peakY) / totalH;
      const tier = ((y - peakY) % 8) / 8;
      const w = Math.max(2, Math.round(halfW * (frac * 0.85 + tier * 0.28)));
      g.fillRect(Math.round(cx - w), y, w * 2, 2);
    }
  }

  private drawPixelCanopy(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    r: number,
    color: number,
  ): void {
    g.fillStyle(color, 1);
    for (let dy = -r; dy <= r; dy += 2) {
      const span = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)));
      if (span > 0) {
        g.fillRect(Math.round(cx - span), Math.round(cy + dy), span * 2, 2);
      }
    }
  }

  private buildPlayerCat(): void {
    const selectedId = store.state.selectedCatId;
    const catState = store.state.cats[selectedId] ?? store.state.cats.mochi ?? Object.values(store.state.cats)[0];
    this.catRig = createCatRig(this, this.catX, CAT_BASE_Y, catState, 1.05);
    this.catRig.container.setDepth(28);
    this.catRig.setFrame(0);
  }

  private buildHud(lang: 'en' | 'vi'): void {
    const hudBg = this.add.graphics().setDepth(90).setScrollFactor(0);
    drawWoodPanel(hudBg, 6, 3, GAME_W - 12, 24, 0x261a2c, 0x8f5d38, 0.95);

    makeWoodButton(this, {
      x: 43,
      y: 15,
      w: 64,
      h: 16,
      label: `◀ ${t(lang, 'garden')}`,
      fontSize: 6,
      fillHex: 0x3b6944,
      hoverHex: 0x4c8256,
      depth: 96,
      onClick: () => transitionToScene(this, 'GardenScene', {}, 'iris'),
    });

    if (this.textures.exists('icons')) {
      this.add.image(84, 15, 'icons', 6).setScale(0.68).setDepth(95).setScrollFactor(0);
    }
    const scoreLbl = lang === 'vi' ? 'ĐIỂM' : 'SCORE';
    this.scoreTxt = makePixelText(this, 93, 15, `${scoreLbl} 0`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      originX: 0,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    this.comboTxt = makePixelText(this, 186, 15, 'COMBO x0', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#cfc4d8',
      originX: 0.5,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    this.timeBarGfx = this.add.graphics().setDepth(94).setScrollFactor(0);
    this.timeTxt = makePixelText(this, TIME_BAR_X + TIME_BAR_W + 5, 15, '30s', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffd54a',
      originX: 0,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    const bestLbl = lang === 'vi' ? 'KỶ LỤC' : 'BEST';
    this.bestTxt = makePixelText(this, 466, 15, `${bestLbl} ${this.prevBest}`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#9ce8f0',
      originX: 1,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    const hint =
      lang === 'vi'
        ? 'Chạm / Click hoặc [SPACE] bắt đom đóm • Né quả thông gai (-2s)!'
        : 'Click / Tap or [SPACE] to catch fireflies • Avoid spiky burrs (-2s)!';
    makePixelText(this, GAME_W / 2, 260, hint, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff2d2',
      originX: 0.5,
      originY: 0.5,
      depth: 60,
    })
      .setScrollFactor(0)
      .setAlpha(0.92);
  }

  private notePointerType(ptr: Phaser.Input.Pointer): void {
    const evt = ptr.event as PointerEvent | undefined;
    if (evt?.pointerType === 'touch' || ptr.wasTouch) {
      this.isTouchDevice = true;
      this.lastInputWasKeyboard = false;
    }
  }

  private syncTouchControlsVisibility(): void {
    if (!this.touchControls) return;
    const visible =
      !this.sim.finished &&
      !this.resultsShown &&
      !mobileBridge.hidesCanvasTouch() &&
      shouldShowTouchControls(
        store.state.settings.touchControls,
        this.isTouchDevice,
        this.lastInputWasKeyboard,
      );
    this.touchControls.setVisible(visible);
  }

  private setupInput(): void {
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys('A,D,W,S,SPACE,ESC') as FireflyScene['keys'];

    this.input.on('pointermove', (ptr: Phaser.Input.Pointer) => {
      this.notePointerType(ptr);
      if (this.sim.finished || this.resultsShown) return;
      if (this.touchControls.isPointerCaptured(ptr.id)) return;
      this.pointerActive = true;
      this.netX = Phaser.Math.Clamp(ptr.x, 22, GAME_W - 22);
      this.netY = Phaser.Math.Clamp(ptr.y, 34, GAME_H - 20);
      this.catTargetX = Phaser.Math.Clamp(ptr.x, 54, GAME_W - 54);
    });

    this.input.on(
      'pointerdown',
      (ptr: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
        this.notePointerType(ptr);
        if (this.sim.finished || this.resultsShown) return;
        if (this.touchControls.isPointerCaptured(ptr.id)) return;
        if (currentlyOver.length > 0 || ptr.y < 29) return;
        this.pointerActive = true;
        this.netX = Phaser.Math.Clamp(ptr.x, 22, GAME_W - 22);
        this.netY = Phaser.Math.Clamp(ptr.y, 34, GAME_H - 20);
        this.catTargetX = Phaser.Math.Clamp(ptr.x, 54, GAME_W - 54);
        this.attemptCatch(this.netX, this.netY);
      },
    );

    this.keys.SPACE.on('down', () => {
      this.lastInputWasKeyboard = true;
      if (this.sim.finished || this.resultsShown) return;
      this.attemptCatch(this.netX, this.netY);
    });

    this.keys.ESC.on('down', () => {
      transitionToScene(this, 'GardenScene', {}, 'iris');
    });
  }

  private attemptCatch(cx: number, cy: number): void {
    const lang = store.state.settings.lang;
    this.catJumpT = 1;
    this.catSwipeTimer = 0.18;
    if (Math.abs(cx - this.catX) > 4) {
      this.catFacingRight = cx >= this.catX;
      this.catRig.setFacing(this.catFacingRight);
    }

    const res = catchFireflyAt(this.sim, cx, cy, NET_CATCH_RADIUS);
    if (!res.hit) {
      this.catRig.squash(0.9, 1.14);
      this.swings.push({ x: cx, y: cy, age: 0, life: 0.16, color: 0xe6e0c8, maxR: NET_CATCH_RADIUS });
      sound.uiHover();
      return;
    }

    const hx = res.hit.x;
    const hy = res.hit.y;

    if (res.isHazard) {
      sound.mothBonk();
      this.catRig.flashWhite(120);
      this.catRig.squash(1.26, 0.74);
      this.swings.push({ x: hx, y: hy, age: 0, life: 0.24, color: 0xff5a6e, maxR: 26 });
      spawnParticleBurst(this, hx, hy, 5, 6, 0xff5a6e, 28, 70);
      spawnFloatingText(
        this,
        hx,
        hy - 8,
        lang === 'vi' ? '-2s! GAI!' : '-2s! OUCH!',
        '#ff7585',
        9,
        24,
        820,
      );
      if (store.state.settings.screenShake) {
        this.cameras.main.shake(110, 0.006);
      }
      this.refreshHud();
      if (this.sim.finished) {
        this.completeRound(true);
      }
      return;
    }

    const isRare = res.hit.kind === 'moon_moth';
    const isLeaf = res.hit.kind === 'leaf';
    this.catRig.squash(0.84, 1.24);
    sound.comboChime(this.sim.combo, isRare);

    if (isRare) {
      sound.meow();
      this.swings.push({ x: hx, y: hy, age: 0, life: 0.28, color: 0x7efaff, maxR: 32 });
      spawnParticleBurst(this, hx, hy, 2, 10, 0x7efaff, 42, 72);
      spawnFloatingText(
        this,
        hx,
        hy - 8,
        lang === 'vi' ? `★ HIẾM +${res.pointsDelta}!` : `★ RARE +${res.pointsDelta}!`,
        '#7efaff',
        10,
        28,
        920,
      );
    } else if (isLeaf) {
      this.swings.push({ x: hx, y: hy, age: 0, life: 0.22, color: 0xffc05c, maxR: 25 });
      spawnParticleBurst(this, hx, hy, 1, 6, 0xffb347, 30, 72);
      spawnFloatingText(this, hx, hy - 6, `+${res.pointsDelta} (+${res.coinsDelta}g)`, '#ffd070', 8, 22, 740);
    } else {
      this.swings.push({ x: hx, y: hy, age: 0, life: 0.2, color: 0xfff176, maxR: 24 });
      spawnParticleBurst(this, hx, hy, 2, 5, 0xfff176, 26, 72);
      spawnFloatingText(this, hx, hy - 6, `+${res.pointsDelta}`, '#fff59d', 9, 20, 680);
    }

    if (this.sim.combo >= 4 && this.sim.combo % 4 === 0) {
      sound.coin();
      spawnFloatingText(
        this,
        Phaser.Math.Clamp(hx, 64, GAME_W - 64),
        Math.max(46, hy - 22),
        `COMBO x${this.sim.combo}!`,
        this.sim.combo >= 12 ? '#ff9ad5' : this.sim.combo >= 8 ? '#7efaff' : '#ffe45e',
        9,
        18,
        880,
      );
    }

    this.popComboText();
    this.refreshHud();
  }

  private popComboText(): void {
    this.tweens.killTweensOf(this.comboTxt);
    this.comboTxt.setScale(1.26);
    this.tweens.add({
      targets: this.comboTxt,
      scaleX: 1,
      scaleY: 1,
      duration: 180,
      ease: 'Back.Out',
    });
  }

  update(time: number, delta: number): void {
    const dt = Math.min(Math.max(delta / 1000, 0), 0.05);
    const timeSec = time / 1000;

    if (!this.sim.finished && !this.resultsShown) {
      this.updateControls(dt);
      stepFireflyGame(this.sim, dt);
      if (this.sim.finished) {
        this.completeRound(true);
      }
      this.refreshHud();
    }

    this.syncTouchControlsVisibility();
    this.updateCatRig(dt);
    this.stepSwings(dt);
    this.renderSceneFx(timeSec);
  }

  private updateControls(dt: number): void {
    const moveX =
      (this.cursors.right.isDown || this.keys.D.isDown ? 1 : 0) -
      (this.cursors.left.isDown || this.keys.A.isDown ? 1 : 0);
    const moveY =
      (this.cursors.down.isDown || this.keys.S.isDown ? 1 : 0) -
      (this.cursors.up.isDown || this.keys.W.isDown ? 1 : 0);
    const extStick = mobileBridge.getStick();
    const joy = extStick.active
      ? extStick
      : this.touchControls.isVisible()
        ? this.touchControls.getVector()
        : { dx: 0, dy: 0, magnitude: 0, active: false };

    const netSpeed = 215;
    if (moveX !== 0 || moveY !== 0) {
      this.lastInputWasKeyboard = true;
      this.pointerActive = false;
      this.netX = Phaser.Math.Clamp(this.netX + moveX * netSpeed * dt, FIREFLY_MIN_X - 8, FIREFLY_MAX_X + 8);
      this.netY = Phaser.Math.Clamp(this.netY + moveY * netSpeed * dt, FIREFLY_MIN_Y - 8, FIREFLY_MAX_Y + 8);
      this.catTargetX = Phaser.Math.Clamp(this.netX, 54, GAME_W - 54);
    } else if (joy.active) {
      this.pointerActive = false;
      const jLen = Math.hypot(joy.dx, joy.dy);
      const scale = jLen > 1 ? 1 / jLen : 1;
      this.netX = Phaser.Math.Clamp(
        this.netX + joy.dx * scale * netSpeed * dt,
        FIREFLY_MIN_X - 8,
        FIREFLY_MAX_X + 8,
      );
      this.netY = Phaser.Math.Clamp(
        this.netY + joy.dy * scale * netSpeed * dt,
        FIREFLY_MIN_Y - 8,
        FIREFLY_MAX_Y + 8,
      );
      this.catTargetX = Phaser.Math.Clamp(this.netX, 54, GAME_W - 54);
    } else if (!this.pointerActive) {
      this.catTargetX = Phaser.Math.Clamp(this.netX, 54, GAME_W - 54);
    }
  }

  private updateCatRig(dt: number): void {
    const dx = this.catTargetX - this.catX;
    const maxStep = 195 * dt;
    const moving = Math.abs(dx) > 2;
    if (moving) {
      this.catX += Phaser.Math.Clamp(dx, -maxStep, maxStep);
      this.catFacingRight = dx > 0;
      this.catRig.setFacing(this.catFacingRight);
    }

    let hopOffset = 0;
    if (this.catJumpT > 0) {
      this.catJumpT = Math.max(0, this.catJumpT - dt * 4.4);
      const arc = Math.sin(this.catJumpT * Math.PI);
      hopOffset = Math.round(arc * 16);
    }
    if (this.catSwipeTimer > 0) {
      this.catSwipeTimer = Math.max(0, this.catSwipeTimer - dt);
    }

    this.catAnimTimer += dt;
    if (this.catSwipeTimer > 0) {
      this.catRig.setFrame(4);
    } else if (hopOffset > 2) {
      this.catRig.setFrame(2);
    } else if (moving) {
      this.catRig.setFrame(Math.floor(this.catAnimTimer * 9) % 2 === 0 ? 1 : 2);
    } else {
      this.catRig.setFrame(Math.floor(this.catAnimTimer * 2) % 2 === 0 ? 0 : 1);
    }

    this.catRig.container.setPosition(Math.round(this.catX), Math.round(CAT_BASE_Y - hopOffset));
    this.catRig.shadow.setY(1 + hopOffset);
    const shadowScale = Math.max(0.65, 1 - hopOffset * 0.02);
    this.catRig.shadow.setScale(shadowScale, shadowScale);
  }

  private stepSwings(dt: number): void {
    for (let i = this.swings.length - 1; i >= 0; i--) {
      this.swings[i].age += dt;
      if (this.swings[i].age >= this.swings[i].life) {
        this.swings.splice(i, 1);
      }
    }
  }

  private renderSceneFx(timeSec: number): void {
    this.drawSkyTwinkles(timeSec);
    this.drawLanternGlows(timeSec);
    this.drawTargets(timeSec);
    this.drawNetAndSwings(timeSec);
    this.drawForegroundGrass(timeSec);
  }

  private drawSkyTwinkles(timeSec: number): void {
    const g = this.skyFxGfx;
    g.clear();

    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(timeSec * s.speed + s.phase));
      g.fillStyle(s.color, pulse);
      g.fillRect(s.x, s.y, s.big ? 2 : 1, s.big ? 2 : 1);
      if (s.big && pulse > 0.78) {
        g.fillStyle(s.color, pulse * 0.45);
        g.fillRect(s.x - 1, s.y, 4, 1);
        g.fillRect(s.x, s.y - 1, 1, 4);
      }
    }

    // Distant tiny ambient motes (dimmer than gameplay targets for crisp figure-ground clarity)
    for (let i = 0; i < this.bgMotes.length; i++) {
      const m = this.bgMotes[i];
      const mx = Math.round(m.x + Math.sin(timeSec * m.speed + m.phase) * 8);
      const my = Math.round(m.y + Math.cos(timeSec * m.speed * 0.8 + m.phase) * 5);
      const a = 0.14 + 0.16 * (0.5 + 0.5 * Math.sin(timeSec * 1.9 + m.phase));
      g.fillStyle(0xd8f0b8, a);
      g.fillRect(mx, my, 1, 1);
    }
  }

  private drawLanternGlows(timeSec: number): void {
    const g = this.lanternGlowGfx;
    g.clear();
    const lanterns: readonly [number, number][] = [
      [75, 187],
      [405, 187],
    ];
    for (let i = 0; i < lanterns.length; i++) {
      const [lx, ly] = lanterns[i];
      const flicker = 0.88 + 0.12 * Math.sin(timeSec * 4.5 + i * 2.1);
      g.fillStyle(0xffbe55, 0.09 * flicker);
      g.fillCircle(lx, ly, 20);
      g.fillStyle(0xffd270, 0.15 * flicker);
      g.fillCircle(lx, ly, 12);
      g.fillStyle(0xffeaa0, 0.24 * flicker);
      g.fillCircle(lx, ly, 6);
    }
  }

  private drawTargets(timeSec: number): void {
    const g = this.targetGfx;
    g.clear();

    for (let i = 0; i < this.sim.targets.length; i++) {
      const tgt = this.sim.targets[i];
      const age = tgt.maxLife - tgt.life;
      const fadeIn = Math.min(1, age / 0.25);
      const fadeOut = tgt.life < 0.6 ? Math.max(0.15, tgt.life / 0.6) : 1;
      const alpha = fadeIn * fadeOut;
      const px = Math.round(tgt.x);
      const py = Math.round(tgt.y);

      switch (tgt.kind) {
        case 'firefly':
          this.drawFirefly(g, px, py, tgt, timeSec, alpha);
          break;
        case 'moon_moth':
          this.drawMoonMoth(g, px, py, tgt, timeSec, alpha);
          break;
        case 'leaf':
          this.drawMapleLeaf(g, px, py, tgt, alpha);
          break;
        case 'burr':
          this.drawPineBurr(g, px, py, tgt, timeSec, alpha);
          break;
      }
    }
  }

  private drawFirefly(
    g: Phaser.GameObjects.Graphics,
    px: number,
    py: number,
    tgt: FireflyTarget,
    timeSec: number,
    alpha: number,
  ): void {
    const pulse = 0.72 + 0.28 * Math.sin(timeSec * 7.5 + tgt.phase);
    // Soft circular warm gold firefly aura
    g.fillStyle(0xffe14d, 0.14 * pulse * alpha);
    g.fillCircle(px, py, 9);
    g.fillStyle(0xfff176, 0.26 * pulse * alpha);
    g.fillCircle(px, py, 5);
    g.fillStyle(0xfff9b8, 0.45 * pulse * alpha);
    g.fillCircle(px, py, 3);

    // Tiny flapping translucent wings
    const wingUp = Math.sin(timeSec * 24 + tgt.phase) > 0;
    g.fillStyle(0xe8f8ff, 0.75 * alpha);
    g.fillRect(px - 2, wingUp ? py - 4 : py - 2, 2, 2);
    g.fillRect(px + 1, wingUp ? py - 4 : py - 2, 2, 2);

    // Dark ink silhouette + blazing tail core
    g.fillStyle(0x1c1420, alpha);
    g.fillRect(px - 3, py - 1, 6, 3);
    g.fillStyle(0x4b3838, alpha);
    g.fillRect(px - 2, py, 2, 1);
    g.fillStyle(0xfff176, alpha);
    g.fillRect(px, py - 1, 3, 3);
    g.fillStyle(0xfffff0, alpha);
    g.fillRect(px + 1, py, 1, 1);
  }

  private drawMoonMoth(
    g: Phaser.GameObjects.Graphics,
    px: number,
    py: number,
    tgt: FireflyTarget,
    timeSec: number,
    alpha: number,
  ): void {
    const pulse = 0.78 + 0.22 * Math.sin(timeSec * 8 + tgt.phase);
    const flap = Math.abs(Math.sin(timeSec * 14 + tgt.phase));
    const wingW = Math.max(2, Math.round(2 + flap * 4)); // 2..6px crisp pixel wingbeat
    const wingLift = flap > 0.55 ? -2 : 0;

    // Soft shimmering rare cyan circular outer aura
    g.fillStyle(0x4ef0ff, 0.16 * pulse * alpha);
    g.fillCircle(px, py, 11);
    g.fillStyle(0x88fbff, 0.28 * pulse * alpha);
    g.fillCircle(px, py, 6);

    // Orbiting sparkle pixel diamond
    const sparkX = px + Math.round(Math.cos(timeSec * 5 + tgt.phase) * 8);
    const sparkY = py + Math.round(Math.sin(timeSec * 5 + tgt.phase) * 6);
    g.fillStyle(0xe8ffff, 0.85 * alpha);
    g.fillRect(sparkX, sparkY, 1, 1);

    // Flapping cyan-lavender wings with dark outline
    g.fillStyle(0x162438, alpha);
    g.fillRect(px - wingW - 2, py - 4 + wingLift, wingW + 1, 6);
    g.fillRect(px + 1, py - 4 + wingLift, wingW + 1, 6);

    g.fillStyle(0x52e8ff, alpha);
    g.fillRect(px - wingW - 1, py - 3 + wingLift, wingW, 4);
    g.fillRect(px + 1, py - 3 + wingLift, wingW, 4);

    // Bright moon-white wing highlights & lower swallowtail tips
    g.fillStyle(0xd8ffff, alpha);
    g.fillRect(px - wingW, py - 2 + wingLift, Math.max(1, wingW - 2), 2);
    g.fillRect(px + 2, py - 2 + wingLift, Math.max(1, wingW - 2), 2);
    g.fillStyle(0xb5b8ff, alpha);
    g.fillRect(px - Math.max(2, wingW - 1), py + 2, 2, 2);
    g.fillRect(px + Math.max(0, wingW - 2), py + 2, 2, 2);

    // Moth body + antennae
    g.fillStyle(0x181326, alpha);
    g.fillRect(px - 1, py - 4, 2, 8);
    g.fillStyle(0xf5ffff, alpha);
    g.fillRect(px - 1, py - 3, 2, 5);
  }

  private drawMapleLeaf(
    g: Phaser.GameObjects.Graphics,
    px: number,
    py: number,
    tgt: FireflyTarget,
    alpha: number,
  ): void {
    // Soft circular warm amber glow so autumn leaves pop cleanly without boxy halos
    g.fillStyle(0xffa73b, 0.12 * alpha);
    g.fillCircle(px, py, 8);
    g.fillStyle(0xffcf5e, 0.2 * alpha);
    g.fillCircle(px, py, 5);

    const tilt = Math.sin(tgt.phase);
    // Crisp dark outline
    g.fillStyle(0x1e141c, alpha);
    g.fillRect(px - 4, py - 3, 8, 6);
    g.fillRect(px - 2, py - 5, 4, 10);

    // Tumbling maple body
    g.fillStyle(0xeb842d, alpha);
    if (tilt > 0.3) {
      g.fillRect(px - 3, py - 2, 6, 4);
      g.fillRect(px - 1, py - 4, 3, 7);
      g.fillStyle(0xffcf5e, alpha);
      g.fillRect(px - 2, py - 2, 3, 2);
    } else if (tilt < -0.3) {
      g.fillRect(px - 3, py - 2, 6, 4);
      g.fillRect(px - 2, py - 4, 3, 7);
      g.fillStyle(0xffcf5e, alpha);
      g.fillRect(px, py - 2, 2, 2);
    } else {
      g.fillRect(px - 3, py - 1, 6, 3);
      g.fillRect(px - 1, py - 3, 2, 6);
      g.fillStyle(0xffcf5e, alpha);
      g.fillRect(px - 1, py - 1, 2, 1);
    }
    // Deep russet vein + stem
    g.fillStyle(0xa83f1d, alpha);
    g.fillRect(px, py + 2, 1, 3);
  }

  private drawPineBurr(
    g: Phaser.GameObjects.Graphics,
    px: number,
    py: number,
    tgt: FireflyTarget,
    timeSec: number,
    alpha: number,
  ): void {
    const warn = 0.55 + 0.45 * Math.sin(timeSec * 6.5 + tgt.phase);
    // Soft circular crimson danger telegraph halo (zero square borders!)
    g.fillStyle(0xff3d5a, 0.14 * warn * alpha);
    g.fillCircle(px, py, 9);
    g.fillStyle(0xff526a, 0.22 * warn * alpha);
    g.fillCircle(px, py, 6);

    // Dark spiky outline + radial thorns
    g.fillStyle(0x140b18, alpha);
    g.fillRect(px - 4, py - 4, 8, 8);
    // Cardinal & diagonal pixel spikes
    g.fillRect(px - 1, py - 7, 2, 3);
    g.fillRect(px - 1, py + 4, 2, 3);
    g.fillRect(px - 7, py - 1, 3, 2);
    g.fillRect(px + 4, py - 1, 3, 2);
    g.fillRect(px - 5, py - 5, 2, 2);
    g.fillRect(px + 3, py - 5, 2, 2);
    g.fillRect(px - 5, py + 3, 2, 2);
    g.fillRect(px + 3, py + 3, 2, 2);

    // Prickly plum-bark core
    g.fillStyle(0x4b263d, alpha);
    g.fillRect(px - 3, py - 3, 6, 6);
    g.fillStyle(0x6e3550, alpha);
    g.fillRect(px - 2, py - 2, 2, 2);
    // Crimson warning glint pixels (reads unmistakably as hazard!)
    g.fillStyle(0xff526a, (0.55 + 0.45 * warn) * alpha);
    g.fillRect(px - 1, py - 1, 2, 2);
    g.fillRect(px, py - 6, 1, 1);
    g.fillRect(px + 5, py, 1, 1);
  }

  private drawNetAndSwings(timeSec: number): void {
    const g = this.netGfx;
    g.clear();

    // Expanding pixel catch-swipe rings
    for (let i = 0; i < this.swings.length; i++) {
      const sw = this.swings[i];
      const frac = sw.age / sw.life;
      const r = Math.round(6 + (sw.maxR - 4) * (1 - Math.pow(1 - frac, 2)));
      const a = Math.max(0, (1 - frac) * 0.88);
      this.drawPixelRing(g, Math.round(sw.x), Math.round(sw.y), r, sw.color, a, 2);
    }

    if (this.sim.finished || this.resultsShown) return;

    const nx = Math.round(this.netX);
    const ny = Math.round(this.netY);

    // Subtle target-lock tint when hovering within catch range
    let hasSafe = false;
    let hasHazard = false;
    for (let i = 0; i < this.sim.targets.length; i++) {
      const tgt = this.sim.targets[i];
      const reach = tgt.radius + NET_CATCH_RADIUS;
      const dx = tgt.x - nx;
      const dy = tgt.y - ny;
      if (dx * dx + dy * dy <= reach * reach) {
        if (tgt.kind === 'burr') hasHazard = true;
        else hasSafe = true;
      }
    }

    const ringColor = hasSafe ? 0xffe97d : hasHazard ? 0xff6e7f : 0xf4e8cc;
    const pulseR = Math.round(NET_CATCH_RADIUS - 3 + Math.sin(timeSec * 5) * (hasSafe ? 1.5 : 0.6));

    // Faint translucent gossamer net mesh fill
    g.fillStyle(ringColor, hasSafe ? 0.14 : 0.07);
    g.fillRect(nx - pulseR + 3, ny - pulseR + 5, (pulseR - 3) * 2, (pulseR - 5) * 2);
    g.fillRect(nx - pulseR + 5, ny - pulseR + 3, (pulseR - 5) * 2, (pulseR - 3) * 2);

    // Short pixel wooden handle pointing slightly back toward player cat
    const hdx = this.catX - nx;
    const hdy = CAT_BASE_Y - 12 - ny;
    const hLen = Math.max(1, Math.hypot(hdx, hdy));
    const ux = hdx / hLen;
    const uy = hdy / hLen;
    for (let s = pulseR + 1; s <= pulseR + 8; s += 2) {
      const hx = Math.round(nx + ux * s);
      const hy = Math.round(ny + uy * s);
      g.fillStyle(0x1c1420, 0.85);
      g.fillRect(hx - 1, hy - 1, 3, 3);
      g.fillStyle(0xb57c49, 0.9);
      g.fillRect(hx, hy, 1, 1);
    }

    // Dotted crisp glowing halo hoop
    this.drawPixelRing(g, nx, ny, pulseR, 0x1c1420, 0.55, 2, 1);
    this.drawPixelRing(g, nx, ny, pulseR, ringColor, hasSafe ? 0.95 : 0.72, 1, hasSafe ? 1 : 2);

    // Tiny center crosshair glint
    g.fillStyle(ringColor, 0.75);
    g.fillRect(nx - 1, ny, 3, 1);
    g.fillRect(nx, ny - 1, 1, 3);
  }

  private drawPixelRing(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    radius: number,
    color: number,
    alpha: number,
    pixelSize = 1,
    stepSkip = 1,
  ): void {
    g.fillStyle(color, alpha);
    const segments = Math.max(12, Math.round(radius * 2.2));
    for (let i = 0; i < segments; i += stepSkip) {
      const angle = (Math.PI * 2 * i) / segments;
      const rx = Math.round(cx + Math.cos(angle) * radius);
      const ry = Math.round(cy + Math.sin(angle) * radius);
      g.fillRect(rx, ry, pixelSize, pixelSize);
    }
  }

  private drawForegroundGrass(timeSec: number): void {
    const g = this.fgGrassGfx;
    g.clear();
    g.fillStyle(0x0c1518, 1);
    g.fillRect(0, GAME_H - 4, GAME_W, 4);

    for (let i = 0; i < this.fgBlades.length; i++) {
      const b = this.fgBlades[i];
      const sway = Math.sin(timeSec * 1.9 + b.phase) * 2.1 + b.lean;
      g.fillStyle(b.dark ? 0x0d181b : 0x162b29, 1);
      const steps = 4;
      const segH = Math.ceil(b.h / steps);
      for (let s = 0; s < steps; s++) {
        const frac = s / (steps - 1);
        const bx = Math.round(b.x + sway * frac * frac);
        const by = GAME_H - (s + 1) * segH;
        const bw = s === 0 ? 3 : s < 3 ? 2 : 1;
        g.fillRect(bx, by, bw, segH + 1);
      }
    }
  }

  private refreshHud(): void {
    const lang = store.state.settings.lang;
    const scoreLbl = lang === 'vi' ? 'ĐIỂM' : 'SCORE';
    const bestLbl = lang === 'vi' ? 'KỶ LỤC' : 'BEST';
    this.scoreTxt.setText(sanitizePixelText(`${scoreLbl} ${this.sim.score}`));

    if (this.sim.combo >= 12) {
      this.comboTxt.setTint(cssColorToHex('#ff9ad5'));
    } else if (this.sim.combo >= 8) {
      this.comboTxt.setTint(cssColorToHex('#7efaff'));
    } else if (this.sim.combo >= 4) {
      this.comboTxt.setTint(cssColorToHex('#ffe45e'));
    } else if (this.sim.combo > 0) {
      this.comboTxt.setTint(cssColorToHex('#fff4dc'));
    } else {
      this.comboTxt.setTint(cssColorToHex('#a99cb5'));
    }
    this.comboTxt.setText(sanitizePixelText(`COMBO x${this.sim.combo}`));

    const displayBest = Math.max(this.prevBest, this.sim.score);
    this.bestTxt.setText(sanitizePixelText(`${bestLbl} ${displayBest}`));
    this.bestTxt.setTint(cssColorToHex(this.sim.score > this.prevBest ? '#ffe45e' : '#9ce8f0'));

    const ratio = Phaser.Math.Clamp(this.sim.timeLeft / Math.max(1, this.sim.duration), 0, 1);
    const lowTime = this.sim.timeLeft <= 6;
    const secLabel = this.sim.timeLeft < 10 ? `${this.sim.timeLeft.toFixed(1)}s` : `${Math.ceil(this.sim.timeLeft)}s`;
    this.timeTxt.setText(sanitizePixelText(secLabel));
    this.timeTxt.setTint(cssColorToHex(lowTime ? '#ff7c6e' : '#ffd54a'));

    const g = this.timeBarGfx;
    g.clear();
    g.fillStyle(0x140d1a, 1);
    g.fillRect(TIME_BAR_X - 1, TIME_BAR_Y - 1, TIME_BAR_W + 2, TIME_BAR_H + 2);
    g.fillStyle(0x2e2136, 1);
    g.fillRect(TIME_BAR_X, TIME_BAR_Y, TIME_BAR_W, TIME_BAR_H);

    const fillW = Math.round(TIME_BAR_W * ratio);
    if (fillW > 0) {
      g.fillStyle(lowTime ? 0xe85a4f : 0xe8a82e, 1);
      g.fillRect(TIME_BAR_X, TIME_BAR_Y, fillW, TIME_BAR_H);
      g.fillStyle(lowTime ? 0xff9482 : 0xffe169, 1);
      g.fillRect(TIME_BAR_X, TIME_BAR_Y + 1, fillW, 3);
    }
  }

  private completeRound(persist: boolean): void {
    if (this.resultsShown) return;
    this.resultsShown = true;
    this.sim.finished = true;

    const summary = computeFireflySummary(this.sim, this.prevBest);
    const bondGain = RANK_COLORS[summary.rank].bond;

    if (persist) {
      store.recordFirefly(this.sim.score, summary.finalCoins, bondGain);
    }
    sound.victory();
    this.refreshHud();
    this.showResultsCard(summary, bondGain);
  }

  private finishDemo(): void {
    if (this.resultsShown) return;
    if (this.sim.score === 0) {
      this.sim.score = 24;
      this.sim.caughtCount = 13;
      this.sim.combo = 6;
      this.sim.maxCombo = 7;
      this.sim.coinsEarned = 38;
    }
    this.sim.timeLeft = 0;
    this.sim.finished = true;
    this.completeRound(false);
  }

  private showResultsCard(summary: FireflySummary, bondGain: number): void {
    const lang = store.state.settings.lang;
    const rankInfo = RANK_COLORS[summary.rank];
    const rankBonus = summary.finalCoins - this.sim.coinsEarned;

    const overlay = this.add.container(0, 0).setDepth(200).setScrollFactor(0);
    const scrim = this.add
      .rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x0b0714, 0.58)
      .setInteractive();
    overlay.add(scrim);

    const card = this.add.container(GAME_W / 2, 140);
    const cardFrame = makeNineSlicePanel(this, -138, -80, 276, 160, 2);
    const panel = this.add.graphics();

    // Decorative left Rank medallion frame
    drawWoodPanel(panel, -120, -37, 74, 78, 0x1c1324, rankInfo.num, 0.98);
    // Inner glow tint inside rank crest
    panel.fillStyle(rankInfo.num, 0.14);
    panel.fillRect(-114, -31, 62, 66);
    // Subtle header divider line
    panel.fillStyle(0x8f5d38, 0.8);
    panel.fillRect(-122, -43, 244, 1);
    card.add([cardFrame, panel]);

    const title = lang === 'vi' ? 'KẾT THÚC BẮT ĐOM ĐÓM!' : 'TWILIGHT CATCH COMPLETE!';
    card.add(
      makePixelText(this, 0, summary.isNewBest ? -65 : -59, title, {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe47a',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    if (summary.isNewBest) {
      const badge = makePixelText(
        this,
        0,
        -50,
        lang === 'vi' ? '★ KỶ LỤC MỚI! ★' : '★ NEW BEST! ★',
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#7efaff',
          originX: 0.5,
          originY: 0.5,
        },
      );
      card.add(badge);
    }

    card.add(
      makePixelText(this, -83, -21, lang === 'vi' ? 'HẠNG' : 'RANK', {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#d8cbe0',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    card.add(
      makePixelText(this, -83, 9, summary.rank, {
        font: 'pixel_lg_outline',
        size: 32,
        color: rankInfo.hex,
        originX: 0.5,
        originY: 0.5,
      }),
    );

    const rows: readonly [string, string, string][] = [
      [lang === 'vi' ? 'ĐIỂM SỐ' : 'SCORE', `${this.sim.score}`, '#fff6df'],
      [lang === 'vi' ? 'ĐÃ BẮT' : 'CAUGHT', `${this.sim.caughtCount}`, '#c8f5d4'],
      [lang === 'vi' ? 'COMBO MAX' : 'MAX COMBO', `x${this.sim.maxCombo}`, '#7efaff'],
      [
        lang === 'vi' ? 'TIỀN THƯỞNG' : 'COINS',
        `+${summary.finalCoins}g (+${rankBonus})`,
        '#ffd54a',
      ],
      [lang === 'vi' ? 'THÂN THIẾT' : 'BOND', `+${bondGain} ♥`, '#ffb8d0'],
    ];

    for (let i = 0; i < rows.length; i++) {
      const [label, value, color] = rows[i];
      const ry = -28 + i * 16;
      card.add(
        makePixelText(this, -32, ry, label, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#d0c2d8',
          originX: 0,
          originY: 0.5,
        }),
      );
      card.add(
        makePixelText(this, 122, ry, value, {
          font: 'pixel_sm_outline',
          size: 13,
          color,
          originX: 1,
          originY: 0.5,
        }),
      );
    }

    const playAgainBtn = makeWoodButton(this, {
      x: -58,
      y: 58,
      w: 102,
      h: 22,
      label: lang === 'vi' ? 'CHƠI LẠI' : 'PLAY AGAIN',
      fontSize: 7,
      fillHex: 0x3b6944,
      hoverHex: 0x4f895a,
      borderHex: 0xf5c242,
      depth: 205,
      onClick: () => this.scene.restart(),
    });
    const gardenBtn = makeWoodButton(this, {
      x: 58,
      y: 58,
      w: 102,
      h: 22,
      label: t(lang, 'garden'),
      fontSize: 7,
      fillHex: 0x5c3a28,
      hoverHex: 0x7d5034,
      depth: 205,
      onClick: () => transitionToScene(this, 'GardenScene', {}, 'iris'),
    });
    card.add([playAgainBtn, gardenBtn]);

    overlay.add(card);

    card.setScale(0.82).setAlpha(0);
    this.tweens.add({
      targets: card,
      scaleX: 1,
      scaleY: 1,
      alpha: 1,
      duration: 240,
      ease: 'Back.Out',
    });
  }
}
