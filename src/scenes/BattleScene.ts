import Phaser from 'phaser';
import { CAT_BREED_MAP, type CatBreedId } from '../data/cats.ts';
import { TRAIL_MAP } from '../data/cosmetics.ts';
import { t } from '../data/i18n.ts';
import { ENEMIES, STAGES, type EnemyDef, type EnemyId, type StageDef } from '../data/stages.ts';
import { BOSS_BANTER_CH1 } from '../data/story.ts';
import { sound } from '../audio/SoundEngine.ts';
import { ensureBayerSkyTexture } from '../fx/BayerSky.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { attachAtmospherePostFX, updateAtmosphereUniforms } from '../fx/PixelShaders.ts';
import { playSceneEnterTransition, transitionToScene, type TransitionStyle } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { calculateAttackDamage, calculateEnergyRate, calculateMaxEnergy, workerUpgradeCost } from '../systems/combatMath.ts';
import { getCatCombatStats } from '../systems/gameState.ts';
import { store } from '../systems/store.ts';
import { bindAchievementToast, createCatRig, drawWoodPanel, makeWoodButton, pixelTextStyle, type CatAvatarRig } from '../ui/PixelUi.ts';

const WORLD_W = 700;
const GROUND_Y = 200;
const ALLY_BASE_X = 48;
const ENEMY_BASE_X = WORLD_W - 50;

interface AllyUnit {
  isHero: boolean;
  breedId: CatBreedId;
  rig: CatAvatarRig;
  hpBar: Phaser.GameObjects.Graphics;
  x: number;
  hp: number;
  maxHp: number;
  atk: number;
  crit: number;
  speed: number;
  range: number;
  interval: number;
  atkCd: number;
  animT: number;
  trailT: number;
  attackPoseT: number;
  facingRight: boolean;
}

interface EnemyUnit {
  def: EnemyDef;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  hpBar: Phaser.GameObjects.Graphics;
  x: number;
  hp: number;
  maxHp: number;
  atkCd: number;
  hurtT: number;
  attackPoseT: number;
  animT: number;
}

interface PendingSpawn {
  atSec: number;
  enemyId: EnemyId;
  spawned: boolean;
}

export class BattleScene extends Phaser.Scene {
  private stageIdx = 0;
  private stage!: StageDef;
  private running = true;
  private elapsed = 0;
  private hitstopT = 0;

  private allyBaseHp = 320;
  private allyBaseMaxHp = 320;
  private enemyBaseHp = 220;
  private enemyBaseMaxHp = 220;
  private allyBaseImg!: Phaser.GameObjects.Image;
  private enemyBaseImg!: Phaser.GameObjects.Image;
  private baseHpGfx!: Phaser.GameObjects.Graphics;

  private energy = 55;
  private workerLv = 1;
  private specialCd = 0;
  private heroRespawnT = 0;
  private cardCooldowns: Record<string, number> = {};
  private coinsCollectedInBattle = 0;
  private bossDefeated = false;

  private allies: AllyUnit[] = [];
  private enemies: EnemyUnit[] = [];
  private spawns: PendingSpawn[] = [];
  private cloudsLayer!: Phaser.GameObjects.TileSprite;
  private birds: { x: number; y: number; speed: number; phase: number }[] = [];
  private birdGfx!: Phaser.GameObjects.Graphics;
  private embers: { img: Phaser.GameObjects.Image; vx: number; vy: number }[] = [];

  private energyTxt!: Phaser.GameObjects.Text;
  private energyBarGfx!: Phaser.GameObjects.Graphics;
  private workerBtnTxt!: Phaser.GameObjects.Text;
  private autoBtnTxt!: Phaser.GameObjects.Text;
  private specialTxt!: Phaser.GameObjects.Text;
  private bossBarBox!: Phaser.GameObjects.Container;
  private bossBarFill!: Phaser.GameObjects.Rectangle;
  private cardOverlays: { breedId: CatBreedId; g: Phaser.GameObjects.Graphics; x: number; y: number; w: number; h: number }[] = [];

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;

  constructor() {
    super('BattleScene');
  }

  init(data?: { stageIdx?: number }): void {
    this.stageIdx = Phaser.Math.Clamp(data?.stageIdx ?? 0, 0, STAGES.length - 1);
  }

  create(data?: { __transStyle?: TransitionStyle; stageIdx?: number }): void {
    this.stage = STAGES[this.stageIdx];
    platform.setPresence(`Battle: ${this.stage.name}`);
    playSceneEnterTransition(this, data?.__transStyle ?? 'bayer', 260);
    sound.playBgm('battle');

    this.running = true;
    this.elapsed = 0;
    this.hitstopT = 0;
    this.energy = 60;
    this.workerLv = 1;
    this.specialCd = 0;
    this.heroRespawnT = 0;
    this.cardCooldowns = {};
    this.coinsCollectedInBattle = 0;
    this.bossDefeated = false;
    this.allies = [];
    this.enemies = [];
    this.cardOverlays = [];
    this.embers = [];

    this.allyBaseMaxHp = 320 + store.state.ownedCats.length * 40;
    this.allyBaseHp = this.allyBaseMaxHp;
    this.enemyBaseMaxHp = this.stage.enemyBaseHp;
    this.enemyBaseHp = this.enemyBaseMaxHp;

    // Expand wave timetable
    this.spawns = [];
    for (const w of this.stage.waves) {
      for (let i = 0; i < w.count; i++) {
        this.spawns.push({ atSec: w.timeSec + i * w.spacingSec, enemyId: w.enemyId, spawned: false });
      }
    }

    this.cameras.main.setBounds(0, 0, WORLD_W, 270);
    this.buildParallaxCastleWorld();
    this.buildBases();
    this.buildHud();
    this.spawnHeroUnit();

    // Pre-spawn a welcoming scout crow on the lane so the battlefield is immediately lively!
    this.spawnEnemy('crow', 340);

    // Subtle warm sunset PostFX grading in WebGL (safe Canvas fallback)
    if (store.state.settings.shadersEnabled) {
      const fx = attachAtmospherePostFX(this);
      updateAtmosphereUniforms(fx, this.stage.skyPreset === 'dusk' ? 'night' : 'sunset', 0);
    }

    bindAchievementToast(this, (fn) => store.onAchievement(fn), () => store.state.settings.lang);

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys('A,D,SPACE,J,K,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.keyboard?.on('keydown-SPACE', () => this.tryHeroSlash(false));
    this.input.keyboard?.on('keydown-J', () => this.tryHeroSlash(false));
    this.input.keyboard?.on('keydown-K', () => this.tryHeroSlash(true));
    this.input.keyboard?.on('keydown-ESC', () => transitionToScene(this, 'GardenScene', {}, 'bayer'));

    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      spawnBoss: () => this.spawnEnemy('baron_crow', 320),
    };
  }

  private buildParallaxCastleWorld(): void {
    // Layer 0: 4x4 Ordered Bayer-dithered sky fixed to camera (crisp 1x1 native pixel dither!)
    const skyKey = ensureBayerSkyTexture(this, this.stage.skyPreset, 480, 210, 1);
    this.add.image(240, 105, skyKey).setScrollFactor(0).setDepth(0);

    // Layer 1: Slowly drifting dark-outlined rim-lit sunset clouds
    this.cloudsLayer = this.add
      .tileSprite(240, 52, 480, 110, 'bg_castle_clouds')
      .setScrollFactor(0.12, 0)
      .setDepth(2);

    // Distant flapping silhouette birds
    this.birdGfx = this.add.graphics().setScrollFactor(0.16, 0).setDepth(3);
    this.birds = Array.from({ length: 7 }, (_, i) => ({
      x: 40 + i * 74,
      y: 36 + (i % 3) * 14,
      speed: 14 + (i % 3) * 5,
      phase: i * 1.2,
    }));

    // Layer 2: Distant glowing fairytale castle silhouette (0.28x parallax)
    this.add
      .tileSprite(WORLD_W / 2, GROUND_Y - 68, WORLD_W, 150, 'bg_castle_far')
      .setScrollFactor(0.28, 0)
      .setDepth(4);

    // Layer 3: Medieval timber town roofs, conical slate turrets & red banners (0.58x parallax)
    this.add
      .tileSprite(WORLD_W / 2, GROUND_Y - 56, WORLD_W, 130, 'bg_castle_mid')
      .setScrollFactor(0.58, 0)
      .setDepth(6);

    // Layer 4: Foreground cracked terracotta brick rampart w/ grassy top trim (1.0x)
    this.add
      .tileSprite(WORLD_W / 2, GROUND_Y + 34, WORLD_W, 72, 'bg_brick_road')
      .setDepth(10);

    // Subtle drifting sunset petals/embers
    const isSakura = this.stage.skyPreset === 'sakura';
    for (let i = 0; i < 10; i++) {
      const img = this.add
        .image(Math.random() * 480, 20 + Math.random() * 180, 'particles', isSakura ? 4 : 7)
        .setScrollFactor(0)
        .setDepth(40)
        .setTint(isSakura ? 0xffb8d4 : 0xffdf8e)
        .setAlpha(isSakura ? 0.85 : 0.45);
      this.embers.push({ img, vx: -12 - Math.random() * 14, vy: isSakura ? 10 + Math.random() * 8 : -4 - Math.random() * 5 });
    }
  }

  private buildBases(): void {
    this.allyBaseImg = this.add.image(ALLY_BASE_X, GROUND_Y + 2, 'cat_wagon').setOrigin(0.5, 0.94).setDepth(14);
    this.enemyBaseImg = this.add.image(ENEMY_BASE_X, GROUND_Y + 2, 'crow_tower').setOrigin(0.5, 0.95).setDepth(14);
    this.baseHpGfx = this.add.graphics().setDepth(35);
    this.redrawBaseHp();
  }

  private redrawBaseHp(): void {
    const g = this.baseHpGfx;
    g.clear();
    // Ally base HP bar
    g.fillStyle(0x1c1420, 1);
    g.fillRect(ALLY_BASE_X - 24, GROUND_Y - 58, 48, 7);
    g.fillStyle(0x52cc72, 1);
    g.fillRect(ALLY_BASE_X - 23, GROUND_Y - 57, Math.round(46 * Math.max(0, this.allyBaseHp / this.allyBaseMaxHp)), 5);

    // Enemy tower HP bar
    g.fillStyle(0x1c1420, 1);
    g.fillRect(ENEMY_BASE_X - 24, GROUND_Y - 70, 48, 7);
    g.fillStyle(0xe85151, 1);
    g.fillRect(ENEMY_BASE_X - 23, GROUND_Y - 69, Math.round(46 * Math.max(0, this.enemyBaseHp / this.enemyBaseMaxHp)), 5);
  }

  private buildHud(): void {
    const lang = store.state.settings.lang;
    const topG = this.add.graphics().setScrollFactor(0).setDepth(90);
    drawWoodPanel(topG, 6, 4, 468, 22, 0x2c1d24, 0x8f5d38, 0.94);

    makeWoodButton(this, {
      x: 42,
      y: 15,
      w: 62,
      h: 16,
      label: `◀ ${t(lang, 'garden')}`,
      fontSize: 6,
      fillHex: 0x3b6944,
      depth: 95,
      onClick: () => transitionToScene(this, 'GardenScene', {}, 'bayer'),
    }).setScrollFactor(0);

    // Stage selector pills
    STAGES.forEach((st, idx) => {
      const act = idx === this.stageIdx;
      const cleared = store.state.clearedStages.includes(st.id);
      const label = `${st.chapter}-${st.number}${st.bossId ? '👑' : cleared ? '✓' : ''}`;
      makeWoodButton(this, {
        x: 98 + idx * 42,
        y: 15,
        w: 39,
        h: 16,
        label,
        fontSize: 6,
        fillHex: act ? 0x8c3a32 : cleared ? 0x3f5e42 : 0x45353a,
        borderHex: act ? 0xf5c242 : 0x8a5d3b,
        depth: 95,
        onClick: () => {
          if (idx !== this.stageIdx) this.scene.restart({ stageIdx: idx });
        },
      }).setScrollFactor(0);
    });

    // Stage title
    this.add
      .text(294, 15, lang === 'vi' ? this.stage.nameVi : this.stage.name, pixelTextStyle(6, '#ffe794', 2))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(95);

    // Auto-battle toggle
    const autoBtn = makeWoodButton(this, {
      x: 418,
      y: 15,
      w: 64,
      h: 16,
      label: '',
      fontSize: 5,
      fillHex: store.state.settings.autoBattle ? 0x3b7a4c : 0x4e4252,
      borderHex: store.state.settings.autoBattle ? 0xf5c242 : 0x8c5a37,
      depth: 95,
      onClick: () => {
        store.updateSettings({ autoBattle: !store.state.settings.autoBattle });
        this.autoBtnTxt.setText(store.state.settings.autoBattle ? t(lang, 'autoOn') : t(lang, 'autoOff'));
      },
    }).setScrollFactor(0);
    this.autoBtnTxt = this.add
      .text(418, 15, store.state.settings.autoBattle ? t(lang, 'autoOn') : t(lang, 'autoOff'), pixelTextStyle(5, '#fff5db', 2))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(96);
    void autoBtn;

    // Boss HP bar (hidden until boss appears!)
    this.bossBarBox = this.add.container(240, 38).setScrollFactor(0).setDepth(92).setVisible(false);
    const bg = this.add.graphics();
    drawWoodPanel(bg, -110, -9, 220, 18, 0x2c1420, 0xf5c242, 0.96);
    this.bossBarBox.add(bg);
    this.bossBarFill = this.add.rectangle(-102, 0, 204, 8, 0xd93848).setOrigin(0, 0.5);
    this.bossBarBox.add(this.bossBarFill);
    this.bossBarBox.add(
      this.add.text(0, 0, '👑 BOSS: BARON CROW', pixelTextStyle(6, '#fff4dc', 2)).setOrigin(0.5),
    );

    // Bottom Battle Cats-style tactical wooden command dock!
    const dock = this.add.graphics().setScrollFactor(0).setDepth(90);
    drawWoodPanel(dock, 6, 214, 468, 52, 0x2a1c24, 0x99643c, 0.96);

    // Fish Energy gauge + Worker Cat upgrade button (left side)
    this.energyBarGfx = this.add.graphics().setScrollFactor(0).setDepth(94);
    this.energyTxt = this.add.text(14, 222, '⚡ 60 / 120', pixelTextStyle(7, '#8be8ff', 2)).setScrollFactor(0).setDepth(95);

    makeWoodButton(this, {
      x: 48,
      y: 249,
      w: 72,
      h: 22,
      label: '',
      fillHex: 0x2e647a,
      borderHex: 0x7fd6e8,
      depth: 94,
      onClick: () => this.upgradeWorker(),
    }).setScrollFactor(0);
    this.workerBtnTxt = this.add
      .text(48, 249, `LV.1 UPG ${workerUpgradeCost(1)}⚡`, pixelTextStyle(5, '#fff4dc', 2))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(96);

    // Owned Squad deploy cards (center!)
    const owned = store.state.ownedCats.slice(0, 6);
    owned.forEach((breedId, i) => {
      const def = CAT_BREED_MAP[breedId];
      const cx = 114 + i * 48;
      const cy = 240;
      const cw = 44;
      const ch = 40;
      const btn = makeWoodButton(this, {
        x: cx,
        y: cy,
        w: cw,
        h: ch,
        label: '',
        fillHex: 0x453139,
        hoverHex: 0x634550,
        borderHex: 0xc28a52,
        depth: 93,
        onClick: () => this.tryDeployCat(breedId),
      }).setScrollFactor(0);
      void btn;

      const catState = store.state.cats[breedId];
      const rig = createCatRig(this, cx, cy + 8, catState, 0.85);
      rig.container.setScrollFactor(0).setDepth(95);
      this.add
        .text(cx, cy + 14, `${def.deployCost}⚡`, pixelTextStyle(5, '#ffe57f', 2))
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(96);

      const ov = this.add.graphics().setScrollFactor(0).setDepth(97);
      this.cardOverlays.push({ breedId, g: ov, x: cx - cw / 2 + 2, y: cy - ch / 2 + 2, w: cw - 4, h: ch - 4 });
    });

    // Right side Hero Special [K] & Slash [SPACE] quick touch buttons
    makeWoodButton(this, {
      x: 432,
      y: 230,
      w: 68,
      h: 19,
      label: t(lang, 'slash'),
      fontSize: 6,
      fillHex: 0x8f3a32,
      borderHex: 0xf5c242,
      depth: 94,
      onClick: () => this.tryHeroSlash(false),
    }).setScrollFactor(0);

    makeWoodButton(this, {
      x: 432,
      y: 252,
      w: 68,
      h: 19,
      label: '',
      fillHex: 0x7a4c8f,
      borderHex: 0xf5c242,
      depth: 94,
      onClick: () => this.tryHeroSlash(true),
    }).setScrollFactor(0);
    this.specialTxt = this.add
      .text(432, 252, t(lang, 'dash'), pixelTextStyle(5, '#ffe794', 2))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(96);

    // Clean dark translucent ribbon behind control hint so text stays super readable over bright grass!
    const hintBg = this.add.graphics().setScrollFactor(0).setDepth(84);
    hintBg.fillStyle(0x18101c, 0.72);
    hintBg.fillRect(108, 202, 264, 11);
    this.add
      .text(240, 207, t(lang, 'battleHint'), pixelTextStyle(5, '#fff3d6', 1.5))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(85);
  }

  private upgradeWorker(): void {
    if (!this.running || this.workerLv >= 6) return;
    const cost = workerUpgradeCost(this.workerLv);
    if (this.energy < cost) return;
    this.energy -= cost;
    this.workerLv++;
    sound.coin();
    const label = this.workerLv >= 6 ? t(store.state.settings.lang, 'energyMax') : `LV.${this.workerLv} UPG ${workerUpgradeCost(this.workerLv)}⚡`;
    this.workerBtnTxt.setText(label);
    spawnFloatingText(this, 68, 224, `ENERGY LV.${this.workerLv}!`, '#8be8ff', 7);
  }

  private spawnHeroUnit(): void {
    const heroId = store.state.selectedCatId;
    const cat = store.state.cats[heroId] ?? store.state.cats.mochi;
    const st = getCatCombatStats(cat);
    const rig = createCatRig(this, ALLY_BASE_X + 68, GROUND_Y + 2, cat, 1.25);
    rig.container.setDepth(24);
    const hpBar = this.add.graphics().setDepth(32);

    this.allies.push({
      isHero: true,
      breedId: cat.breedId,
      rig,
      hpBar,
      x: ALLY_BASE_X + 68,
      hp: Math.round(st.maxHp * 1.45),
      maxHp: Math.round(st.maxHp * 1.45),
      atk: Math.round(st.atk * 1.15),
      crit: st.critChance + 0.06,
      speed: 82,
      range: 34,
      interval: 0.42,
      atkCd: 0,
      animT: 0,
      trailT: 0,
      attackPoseT: 0,
      facingRight: true,
    });
  }

  private tryDeployCat(breedId: CatBreedId): void {
    if (!this.running) return;
    const cat = store.state.cats[breedId];
    if (!cat) return;
    const st = getCatCombatStats(cat);
    if ((this.cardCooldowns[breedId] ?? 0) > 0) return;
    if (this.energy < st.deployCost) return;

    this.energy -= st.deployCost;
    this.cardCooldowns[breedId] = st.cooldownSec;
    sound.meow();

    const rig = createCatRig(this, ALLY_BASE_X + 24, GROUND_Y + 2 + (Math.random() - 0.5) * 4, cat, 1.02);
    rig.container.setDepth(20 + Math.random() * 3);
    rig.squash(1.2, 0.8);
    spawnParticleBurst(this, ALLY_BASE_X + 26, GROUND_Y, 6, 4, 0xf2e4c9, 18, 28);

    this.allies.push({
      isHero: false,
      breedId,
      rig,
      hpBar: this.add.graphics().setDepth(31),
      x: ALLY_BASE_X + 24,
      hp: st.maxHp,
      maxHp: st.maxHp,
      atk: st.atk,
      crit: st.critChance,
      speed: st.moveSpeed,
      range: st.attackRange,
      interval: st.attackInterval,
      atkCd: 0.15,
      animT: Math.random() * 2,
      trailT: 0,
      attackPoseT: 0,
      facingRight: true,
    });
  }

  private spawnEnemy(id: EnemyId, customX?: number): void {
    const def = ENEMIES[id];
    const sx = customX ?? ENEMY_BASE_X - 24;
    const sc = def.scale ?? 1.02;
    const shadow = this.add.ellipse(sx, GROUND_Y + 3, 22 * sc, 6 * sc, 0x160f1c, 0.42).setDepth(15);
    const sprite = this.add
      .image(sx, GROUND_Y + 2, 'enemies_sheet', def.rowIndex * 4)
      .setOrigin(0.5, 0.9)
      .setScale(sc)
      .setDepth(def.isBoss ? 26 : 19);
    const hpBar = this.add.graphics().setDepth(31);

    this.enemies.push({
      def,
      sprite,
      shadow,
      hpBar,
      x: sx,
      hp: def.hp,
      maxHp: def.hp,
      atkCd: 0.4,
      hurtT: 0,
      attackPoseT: 0,
      animT: Math.random() * 2,
    });

    if (def.isBoss) {
      sound.crowCaw();
      this.bossBarBox.setVisible(true);
      this.shake(3.2, 220);
      this.showBossBanterPopup();
    }
  }

  private showBossBanterPopup(): void {
    const lang = store.state.settings.lang;
    const beat = BOSS_BANTER_CH1[0];
    const reply = BOSS_BANTER_CH1[1];
    if (!beat) return;

    const popup = this.add.container(240, 74).setScrollFactor(0).setDepth(140);
    const bg = this.add.graphics();
    drawWoodPanel(bg, -162, -23, 324, 46, 0x291824, 0xf5c242, 0.96);
    drawWoodPanel(bg, -156, -19, 38, 38, 0xf2e2c4, 0xb57c49, 1);
    const port = this.add.image(-137, 0, 'portraits_sheet', beat.portraitFrame).setScale(1);
    const spk = this.add.text(-111, -17, lang === 'vi' ? beat.speakerVi : beat.speaker, pixelTextStyle(7, beat.color, 1.5));
    const txt = this.add.text(-111, -5, lang === 'vi' ? beat.textVi : beat.text, {
      ...pixelTextStyle(6, '#fff4dc', 1.5),
      wordWrap: { width: 264 },
      lineSpacing: 1,
    });
    popup.add([bg, port, spk, txt]);

    this.time.delayedCall(2200, () => {
      if (!popup.active || !reply) return;
      port.setFrame(reply.portraitFrame);
      spk.setText(lang === 'vi' ? reply.speakerVi : reply.speaker).setColor(reply.color);
      txt.setText(lang === 'vi' ? reply.textVi : reply.text);
      sound.meow();
      this.time.delayedCall(2200, () => {
        if (!popup.active) return;
        this.tweens.add({ targets: popup, alpha: 0, y: 58, duration: 240, onComplete: () => popup.destroy(true) });
      });
    });
  }

  private tryHeroSlash(isSpecial: boolean): void {
    if (!this.running) return;
    const hero = this.allies.find((a) => a.isHero);
    if (!hero) return;
    if (isSpecial && this.specialCd > 0) return;
    if (!isSpecial && hero.atkCd > 0) return;

    if (isSpecial) {
      this.specialCd = 5.0;
      const dashDist = hero.facingRight ? 42 : -42;
      hero.x = Phaser.Math.Clamp(hero.x + dashDist, ALLY_BASE_X + 20, ENEMY_BASE_X - 24);
      spawnParticleBurst(this, hero.x, GROUND_Y - 12, 2, 8, 0xffe45e, 34, 42);
    } else {
      hero.atkCd = hero.interval;
    }

    hero.attackPoseT = 0.22;
    hero.rig.squash(1.25, 0.82);
    this.performAllyStrike(hero, isSpecial);
  }

  private spawnSlashArc(x: number, y: number, facingRight: boolean, tint = 0xfff5d6, scale = 1): void {
    const arc = this.add
      .image(Math.round(x), Math.round(y), 'slash_arc', 0)
      .setFlipX(!facingRight)
      .setTint(tint)
      .setScale(scale)
      .setDepth(38);
    this.time.delayedCall(45, () => arc.active && arc.setFrame(1));
    this.time.delayedCall(90, () => arc.active && arc.setFrame(2));
    this.time.delayedCall(140, () => arc.destroy());
  }

  private performAllyStrike(unit: AllyUnit, isSpecial = false): void {
    const reach = unit.range + (isSpecial ? 28 : 10);
    const dir = unit.facingRight ? 1 : -1;
    this.spawnSlashArc(unit.x + dir * 16, GROUND_Y - 12, unit.facingRight, isSpecial ? 0xffe066 : 0xffffff, isSpecial ? 1.35 : 0.95);

    let hitAny = false;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      const dx = en.x - unit.x;
      if (Math.abs(dx) <= reach && (isSpecial || dx * dir >= -12)) {
        const roll = calculateAttackDamage(unit.atk, unit.crit, isSpecial);
        en.hp -= roll.amount;
        en.hurtT = 0.16;
        en.x = Math.min(ENEMY_BASE_X - 18, en.x + (en.def.isBoss ? roll.knockbackPx * 0.35 : roll.knockbackPx));
        en.sprite.setTintFill(0xfff7e6);
        this.time.delayedCall(75, () => en.sprite.active && en.sprite.clearTint());

        spawnFloatingText(
          this,
          en.x,
          GROUND_Y - (en.def.isBoss ? 36 : 24),
          roll.isCrit ? `CRIT -${roll.amount}!` : `-${roll.amount}`,
          roll.isCrit ? '#ffd54a' : '#fff5e6',
          roll.isCrit ? 9 : 7,
        );
        sound.swordSlash(roll.isCrit || isSpecial);
        if (roll.isCrit || isSpecial) {
          this.hitstopT = 0.04;
          this.shake(isSpecial ? 2.6 : 1.6, 110);
        }
        hitAny = true;

        if (en.hp <= 0) {
          this.killEnemy(i);
        } else if (!isSpecial && !unit.isHero) {
          break; // single target for normal units
        }
      }
    }

    // Hit Enemy Watchtower if close enough
    if (ENEMY_BASE_X - unit.x <= reach + 24 && dir > 0) {
      const roll = calculateAttackDamage(unit.atk, unit.crit, isSpecial);
      this.enemyBaseHp = Math.max(0, this.enemyBaseHp - roll.amount);
      this.enemyBaseImg.setTintFill(0xfff4d8);
      this.time.delayedCall(70, () => this.enemyBaseImg.active && this.enemyBaseImg.clearTint());
      spawnFloatingText(this, ENEMY_BASE_X - 8, GROUND_Y - 42, `-${roll.amount}`, '#ffb085', 8);
      sound.swordSlash(roll.isCrit);
      this.shake(1.8, 90);
      this.redrawBaseHp();
      hitAny = true;
      if (this.enemyBaseHp <= 0) {
        this.finishBattle(true);
      }
    }

    if (!hitAny && unit.isHero) {
      sound.swordSlash(false);
    }
  }

  private killEnemy(idx: number): void {
    const en = this.enemies[idx];
    const fortunaBonus = store.state.ownedCats.includes('golden') ? 1.25 : 1;
    const coinDrop = Math.round(en.def.rewardCoins * fortunaBonus);
    this.coinsCollectedInBattle += coinDrop;
    this.energy = Math.min(calculateMaxEnergy(this.workerLv), this.energy + en.def.rewardEnergy);
    store.addEnemiesDefeated(1);

    if (en.def.isBoss) {
      this.bossDefeated = true;
      this.bossBarBox.setVisible(false);
      this.shake(4, 280);
      spawnParticleBurst(this, en.x, GROUND_Y - 18, 5, 14, 0xffe45e, 46, 45);
    } else {
      spawnParticleBurst(this, en.x, GROUND_Y - 12, 5, 4, 0xffe45e, 26, 40);
    }
    spawnFloatingText(this, en.x, GROUND_Y - 30, `+${coinDrop}g`, '#ffd54a', 7);
    sound.coin();

    en.sprite.destroy();
    en.shadow.destroy();
    en.hpBar.destroy();
    this.enemies.splice(idx, 1);
  }

  private shake(intensity: number, ms: number): void {
    if (!store.state.settings.screenShake) return;
    this.cameras.main.shake(ms, intensity / 480);
  }

  private finishBattle(won: boolean): void {
    if (!this.running) return;
    this.running = false;

    const lang = store.state.settings.lang;
    let totalReward = this.coinsCollectedInBattle;
    let firstClear = false;
    if (won) {
      sound.victory();
      const already = store.state.clearedStages.includes(this.stage.id);
      const clearBonus = this.stage.rewardCoins + (already ? 0 : this.stage.firstClearBonus);
      totalReward += clearBonus;
      firstClear = store.recordBattleVictory(this.stage.id, totalReward, this.bossDefeated);
    } else {
      sound.defeat();
      if (this.coinsCollectedInBattle > 0) store.addCoins(this.coinsCollectedInBattle);
    }

    const box = this.add.container(240, 128).setScrollFactor(0).setDepth(500);
    const g = this.add.graphics();
    drawWoodPanel(g, -118, -56, 236, 112, won ? 0x26382b : 0x3b2228, won ? 0xf5c242 : 0xd96b6b, 0.98);
    box.add(g);

    box.add(
      this.add.text(0, -34, won ? `★ ${t(lang, 'victory')} ★` : t(lang, 'defeat'), pixelTextStyle(15, won ? '#ffe77a' : '#ff9b9b', 4)).setOrigin(0.5),
    );
    box.add(
      this.add.text(0, -10, lang === 'vi' ? this.stage.nameVi : this.stage.name, pixelTextStyle(8, '#fff4dc', 2)).setOrigin(0.5),
    );
    box.add(
      this.add
        .text(0, 8, `+${totalReward}g${firstClear ? ` (${t(lang, 'firstClear')})` : ''}`, pixelTextStyle(9, '#ffd54a', 2))
        .setOrigin(0.5),
    );

    const hasNext = won && this.stageIdx < STAGES.length - 1;
    const isBaronClear = won && this.stage.id === 'ch1_3';
    box.add(
      makeWoodButton(this, {
        x: hasNext ? -64 : -50,
        y: 36,
        w: 84,
        h: 20,
        label: t(lang, 'garden'),
        fontSize: 6,
        fillHex: 0x3f6b47,
        onClick: () => transitionToScene(this, 'GardenScene', {}, 'bayer'),
      }),
    );

    if (isBaronClear) {
      box.add(
        makeWoodButton(this, {
          x: 42,
          y: 36,
          w: 112,
          h: 20,
          label: lang === 'vi' ? 'XEM KẾT CH.1 ▶' : 'CH.1 EPILOGUE ▶',
          fontSize: 6,
          fillHex: 0x8f6624,
          borderHex: 0xf5c242,
          onClick: () => transitionToScene(this, 'StoryScene', { mode: 'ch1_win', nextScene: 'GardenScene' }, 'iris'),
        }),
      );
    } else if (hasNext) {
      box.add(
        makeWoodButton(this, {
          x: 42,
          y: 36,
          w: 112,
          h: 20,
          label: t(lang, 'nextStage'),
          fontSize: 6,
          fillHex: 0x8f6624,
          borderHex: 0xf5c242,
          onClick: () => this.scene.restart({ stageIdx: this.stageIdx + 1 }),
        }),
      );
    } else {
      box.add(
        makeWoodButton(this, {
          x: 50,
          y: 36,
          w: 84,
          h: 20,
          label: t(lang, 'retry'),
          fontSize: 6,
          fillHex: 0x8c3a32,
          borderHex: 0xf5c242,
          onClick: () => this.scene.restart({ stageIdx: this.stageIdx }),
        }),
      );
    }

    box.setScale(0.72);
    this.tweens.add({ targets: box, scale: 1, duration: 220, ease: 'Back.Out' });
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);
    const tSec = time / 1000;

    // Gentle cloud & sky bird ambiance always animates
    this.cloudsLayer.tilePositionX += dt * 7;
    this.birdGfx.clear();
    this.birdGfx.fillStyle(0x3a2034, 0.85);
    for (const b of this.birds) {
      b.x += b.speed * dt;
      if (b.x > 520) b.x = -16;
      const bx = Math.round(b.x);
      const by = Math.round(b.y + Math.sin(tSec * 2 + b.phase) * 2);
      const fl = Math.sin(tSec * 8 + b.phase) > 0 ? -1 : 1;
      this.birdGfx.fillRect(bx - 1, by, 3, 1);
      this.birdGfx.fillRect(bx - 3, by + fl, 2, 1);
      this.birdGfx.fillRect(bx + 2, by + fl, 2, 1);
    }
    for (const em of this.embers) {
      em.img.x += em.vx * dt;
      em.img.y += em.vy * dt;
      if (em.img.x < -8) em.img.x = 488;
      if (em.img.y < 14) em.img.y = 196;
      if (em.img.y > 202) em.img.y = 18;
    }

    if (!this.running) return;
    if (this.hitstopT > 0) {
      this.hitstopT -= dt;
      return;
    }

    this.elapsed += dt;
    const maxE = calculateMaxEnergy(this.workerLv);
    this.energy = Math.min(maxE, this.energy + calculateEnergyRate(this.workerLv) * dt);
    this.specialCd = Math.max(0, this.specialCd - dt);
    this.specialTxt.setText(this.specialCd > 0 ? `DASH ${this.specialCd.toFixed(1)}s` : t(store.state.settings.lang, 'dash'));

    for (const k of Object.keys(this.cardCooldowns)) {
      this.cardCooldowns[k] = Math.max(0, this.cardCooldowns[k] - dt);
    }

    // Wave spawner
    for (const sp of this.spawns) {
      if (!sp.spawned && this.elapsed >= sp.atSec) {
        sp.spawned = true;
        this.spawnEnemy(sp.enemyId);
      }
    }

    // Respawn Hero Mochi if defeated
    if (!this.allies.some((a) => a.isHero)) {
      this.heroRespawnT -= dt;
      if (this.heroRespawnT <= 0) {
        this.spawnHeroUnit();
        spawnFloatingText(this, ALLY_BASE_X + 68, GROUND_Y - 30, t(store.state.settings.lang, 'mochiBack'), '#ffe794', 8);
      }
    }

    // Auto-deploy companion cat softly when Auto-Battle is ON
    const autoOn = store.state.settings.autoBattle;
    if (autoOn && this.allies.length < 7) {
      for (const bid of store.state.ownedCats) {
        const def = CAT_BREED_MAP[bid];
        if (this.energy >= def.deployCost + 10 && (this.cardCooldowns[bid] ?? 0) <= 0) {
          this.tryDeployCat(bid);
          break;
        }
      }
    }

    // Update allies
    for (const a of this.allies) {
      a.atkCd = Math.max(0, a.atkCd - dt);
      a.attackPoseT = Math.max(0, a.attackPoseT - dt);
      a.animT += dt;

      let moving = false;
      const nearestEnemy = this.findNearestEnemy(a.x);
      const distToEnemy = nearestEnemy ? Math.abs(nearestEnemy.x - a.x) : 9999;
      const distToTower = ENEMY_BASE_X - a.x;

      if (a.isHero && !autoOn) {
        const left = this.cursors.left.isDown || this.keys.A.isDown;
        const right = this.cursors.right.isDown || this.keys.D.isDown;
        if (left) {
          a.x -= a.speed * dt;
          a.facingRight = false;
          moving = true;
        } else if (right) {
          a.x += a.speed * dt;
          a.facingRight = true;
          moving = true;
        }
      } else {
        a.facingRight = true;
        const targetDist = Math.min(distToEnemy, distToTower - 18);
        if (targetDist > a.range) {
          a.x += a.speed * dt;
          moving = true;
        } else if (a.atkCd <= 0) {
          a.atkCd = a.interval;
          a.attackPoseT = 0.2;
          a.rig.squash(1.2, 0.84);
          this.performAllyStrike(a, a.isHero && this.specialCd <= 0 && distToEnemy < 56);
          if (a.isHero && this.specialCd <= 0 && distToEnemy < 56) this.specialCd = 5.0;
        }
      }

      a.x = Phaser.Math.Clamp(a.x, ALLY_BASE_X + 18, ENEMY_BASE_X - 24);
      a.rig.setFacing(a.facingRight);
      a.rig.container.setX(Math.round(a.x));

      if (a.attackPoseT > 0) a.rig.setFrame(4);
      else if (moving) a.rig.setFrame(Math.floor(a.animT * 8) % 2 === 0 ? 2 : 3);
      else a.rig.setFrame(Math.floor(a.animT * 2.5) % 2);

      // Step aura trail FX
      const inst = store.state.cats[a.breedId];
      const tr = inst ? TRAIL_MAP[inst.trailId] : undefined;
      if (moving && tr && tr.particleFrame >= 0) {
        a.trailT -= dt;
        if (a.trailT <= 0) {
          a.trailT = 0.26;
          spawnParticleBurst(this, a.x, GROUND_Y - 2, tr.particleFrame, 1, tr.tint, 10, 18);
        }
      }

      // Unit HP bar
      a.hpBar.clear();
      if (a.hp < a.maxHp || a.isHero) {
        const bw = a.isHero ? 26 : 18;
        const by = a.isHero ? GROUND_Y - 38 : GROUND_Y - 30;
        a.hpBar.fillStyle(0x1c1420, 1);
        a.hpBar.fillRect(Math.round(a.x - bw / 2), by, bw, 4);
        a.hpBar.fillStyle(a.isHero ? 0xffd54a : 0x62db7c, 1);
        a.hpBar.fillRect(Math.round(a.x - bw / 2) + 1, by + 1, Math.round((bw - 2) * Math.max(0, a.hp / a.maxHp)), 2);
      }
    }

    // Update enemies
    let bossUnit: EnemyUnit | null = null;
    for (const en of this.enemies) {
      if (en.def.isBoss) bossUnit = en;
      en.atkCd = Math.max(0, en.atkCd - dt);
      en.hurtT = Math.max(0, en.hurtT - dt);
      en.attackPoseT = Math.max(0, en.attackPoseT - dt);
      en.animT += dt;

      const targetAlly = this.findNearestAlly(en.x);
      const distAlly = targetAlly ? en.x - targetAlly.x : 9999;
      const distBase = en.x - ALLY_BASE_X;

      if (en.hurtT <= 0) {
        if (targetAlly && distAlly >= -10 && distAlly <= en.def.attackRange) {
          if (en.atkCd <= 0) {
            en.atkCd = en.def.attackInterval;
            en.attackPoseT = 0.22;
            const roll = calculateAttackDamage(en.def.atk, 0.05);
            targetAlly.hp -= roll.amount;
            targetAlly.x = Math.max(ALLY_BASE_X + 18, targetAlly.x - 6);
            targetAlly.rig.flashWhite(80);
            spawnFloatingText(this, targetAlly.x, GROUND_Y - 26, `-${roll.amount}`, '#ff8a8a', 6);
            if (en.def.id === 'crow' || en.def.id === 'baron_crow') sound.crowCaw();
            if (targetAlly.hp <= 0) {
              this.removeAlly(targetAlly);
            }
          }
        } else if (distBase <= en.def.attackRange + 24) {
          if (en.atkCd <= 0) {
            en.atkCd = en.def.attackInterval;
            en.attackPoseT = 0.22;
            this.allyBaseHp = Math.max(0, this.allyBaseHp - en.def.atk);
            this.allyBaseImg.setTintFill(0xffc2c2);
            this.time.delayedCall(75, () => this.allyBaseImg.active && this.allyBaseImg.clearTint());
            this.shake(2, 95);
            this.redrawBaseHp();
            if (this.allyBaseHp <= 0) {
              this.finishBattle(false);
              return;
            }
          }
        } else {
          en.x -= en.def.moveSpeed * dt;
        }
      }

      en.x = Phaser.Math.Clamp(en.x, ALLY_BASE_X + 20, ENEMY_BASE_X - 18);
      en.sprite.setX(Math.round(en.x));
      en.shadow.setX(Math.round(en.x));

      const baseFrame = en.def.rowIndex * 4;
      if (en.hurtT > 0) en.sprite.setFrame(baseFrame + 3);
      else if (en.attackPoseT > 0) en.sprite.setFrame(baseFrame + 2);
      else en.sprite.setFrame(baseFrame + (Math.floor(en.animT * 6) % 2));

      en.hpBar.clear();
      if (!en.def.isBoss && en.hp < en.maxHp) {
        en.hpBar.fillStyle(0x1c1420, 1);
        en.hpBar.fillRect(Math.round(en.x - 10), GROUND_Y - 34, 20, 4);
        en.hpBar.fillStyle(0xe85151, 1);
        en.hpBar.fillRect(Math.round(en.x - 9), GROUND_Y - 33, Math.round(18 * Math.max(0, en.hp / en.maxHp)), 2);
      }
    }

    if (bossUnit) {
      this.bossBarBox.setVisible(true);
      this.bossBarFill.width = Math.round(204 * Math.max(0, bossUnit.hp / bossUnit.maxHp));
    }

    // Smooth camera tracking frontline / Hero Mochi
    const hero = this.allies.find((a) => a.isHero);
    const focusX = hero ? hero.x + 85 : 240;
    const targetScroll = Phaser.Math.Clamp(focusX - 240, 0, WORLD_W - 480);
    this.cameras.main.scrollX = Phaser.Math.Linear(this.cameras.main.scrollX, targetScroll, Math.min(1, dt * 4.5));

    // Update energy bar & deploy card cooldown masks
    this.energyTxt.setText(`⚡ ${Math.floor(this.energy)}/${maxE}`);
    this.energyBarGfx.clear();
    this.energyBarGfx.fillStyle(0x1c1420, 1);
    this.energyBarGfx.fillRect(12, 232, 72, 5);
    this.energyBarGfx.fillStyle(0x52c8e8, 1);
    this.energyBarGfx.fillRect(13, 233, Math.round(70 * (this.energy / maxE)), 3);

    for (const c of this.cardOverlays) {
      c.g.clear();
      const def = CAT_BREED_MAP[c.breedId];
      const cd = this.cardCooldowns[c.breedId] ?? 0;
      if (cd > 0) {
        const h = Math.round(c.h * (cd / def.cooldownSec));
        c.g.fillStyle(0x120c16, 0.68);
        c.g.fillRect(c.x, c.y + (c.h - h), c.w, h);
      } else if (this.energy < def.deployCost) {
        c.g.fillStyle(0x120c16, 0.48);
        c.g.fillRect(c.x, c.y, c.w, c.h);
      }
    }
  }

  private findNearestEnemy(x: number): EnemyUnit | null {
    let best: EnemyUnit | null = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      const d = Math.abs(e.x - x);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private findNearestAlly(x: number): AllyUnit | null {
    let best: AllyUnit | null = null;
    let bestD = Infinity;
    for (const a of this.allies) {
      const d = x - a.x;
      if (d >= -12 && d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  private removeAlly(target: AllyUnit): void {
    const idx = this.allies.indexOf(target);
    if (idx < 0) return;
    if (target.isHero) this.heroRespawnT = 4.5;
    spawnParticleBurst(this, target.x, GROUND_Y - 10, 6, 5, 0xf2e4c9, 20, 30);
    target.rig.container.destroy(true);
    target.hpBar.destroy();
    this.allies.splice(idx, 1);
  }
}
