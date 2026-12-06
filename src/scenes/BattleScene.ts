import Phaser from 'phaser';
import { CAT_BREED_MAP, type CatBreedId } from '../data/cats.ts';
import { TRAIL_MAP } from '../data/cosmetics.ts';
import { t } from '../data/i18n.ts';
import { CHAPTERS, ENEMIES, STAGES, type EnemyDef, type EnemyId, type StageDef } from '../data/stages.ts';
import { BOSS_BANTER_BY_CHAPTER } from '../data/story.ts';
import { sound } from '../audio/SoundEngine.ts';
import { ensureBayerSkyTexture, type SkyPreset } from '../fx/BayerSky.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { attachAtmospherePostFX, updateAtmosphereUniforms } from '../fx/PixelShaders.ts';
import { playSceneEnterTransition, transitionToScene, type TransitionStyle } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import {
  SNACK_ENERGY_BONUS,
  SNACK_HERO_HEAL_PCT,
  SNACK_WAGON_HEAL_PCT,
  advanceBossRush,
  computeBossRushRewards,
  createBossRushState,
  formatRushTime,
  getCurrentRushEntry,
  type BossRushState,
  type BossRushTier,
} from '../systems/bossRushSim.ts';
import {
  CANNON_COOLDOWN_SEC,
  applyChillSpeed,
  applyEnemyArmor,
  applyKnockbackResist,
  buildEndlessWave,
  calculateAttackDamage,
  calculateCannonDamage,
  calculateEnergyRate,
  calculateMaxEnergy,
  computeEndlessCoins,
  workerUpgradeCost,
} from '../systems/combatMath.ts';
import {
  getCatCombatStats,
  getEffectiveBattleDeck,
  getSanctuaryPassiveBonuses,
  totalBagFishCount,
  type SanctuaryPassiveBonuses,
} from '../systems/gameState.ts';
import {
  DEFAULT_ARENA_MODIFIERS,
  aggregateArenaModifiers,
  getWeeklyChallenge,
  type CombinedArenaModifiers,
} from '../systems/weeklyArena.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { MapModalController } from '../ui/MapModal.ts';
import {
  combinePairBondBonuses,
  getActivePairBonds,
  type CombinedBondBonuses,
  type PairBondDef,
} from '../systems/pairBonds.ts';
import { store } from '../systems/store.ts';
import { detectCoarsePointer, shouldShowTouchControls, type TouchMode } from '../systems/touchInput.ts';
import { bindAchievementToast, createCatRig, drawWoodPanel, makeNineSlicePanel, makePixelText, makeWoodButton, sanitizePixelText, type CatAvatarRig } from '../ui/PixelUi.ts';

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
  chillT: number;
  chillSlow: number;
  wasChilled: boolean;
}

interface EnemyUnit {
  def: EnemyDef;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  hpBar: Phaser.GameObjects.Graphics;
  x: number;
  hp: number;
  maxHp: number;
  atk: number;
  atkCd: number;
  hurtT: number;
  attackPoseT: number;
  animT: number;
  attackCount: number;
}

interface PendingSpawn {
  atSec: number;
  enemyId: EnemyId;
  hpScale?: number;
  atkScale?: number;
  spawned: boolean;
}

export class BattleScene extends Phaser.Scene {
  private stageIdx = 0;
  private endlessMode = false;
  private endlessWave = 1;
  private endlessNextWaveT = 0;
  private bossRushMode = false;
  private rushTier: BossRushTier = 'full';
  private rushState: BossRushState | null = null;
  private activeRushBossId: EnemyId | undefined;
  private lastRushBannerSec = -1;
  private battleDeck: CatBreedId[] = [];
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
  private cannonCd = 4;
  private heroRespawnT = 0;
  private cardCooldowns: Record<string, number> = {};
  private coinsCollectedInBattle = 0;
  private bossDefeated = false;
  private defeatedBossId: EnemyId | undefined;

  private allies: AllyUnit[] = [];
  private enemies: EnemyUnit[] = [];
  private spawns: PendingSpawn[] = [];
  private skyImg!: Phaser.GameObjects.Image;
  private cloudsLayer!: Phaser.GameObjects.TileSprite;
  private farLayer!: Phaser.GameObjects.TileSprite;
  private midLayer!: Phaser.GameObjects.TileSprite;
  private roadLayer!: Phaser.GameObjects.TileSprite;
  private activeBiomeChapter = 1;
  private activeBanterPopup?: Phaser.GameObjects.Container;
  private activeBonds: PairBondDef[] = [];
  private bondBonuses: CombinedBondBonuses = { hpMult: 1, atkMult: 1, critBonus: 0, coinMult: 1 };
  private birds: { x: number; y: number; speed: number; phase: number }[] = [];
  private birdGfx!: Phaser.GameObjects.Graphics;
  private embers: { img: Phaser.GameObjects.Image; vx: number; vy: number; phase: number; sway: number }[] = [];

  private energyTxt!: Phaser.GameObjects.BitmapText;
  private energyBarGfx!: Phaser.GameObjects.Graphics;
  private workerBtnTxt!: Phaser.GameObjects.BitmapText;
  private autoBtnTxt!: Phaser.GameObjects.BitmapText;
  private specialTxt!: Phaser.GameObjects.BitmapText;
  private touchMoveLeft = false;
  private touchMoveRight = false;
  private touchHoldBtns: Phaser.GameObjects.Container[] = [];
  private isTouchDevice = false;
  private lastInputWasKeyboard = false;
  private cannonTxt!: Phaser.GameObjects.BitmapText;
  private waveBannerTxt!: Phaser.GameObjects.BitmapText;
  private bossBarBox!: Phaser.GameObjects.Container;
  private bossBarFill!: Phaser.GameObjects.Rectangle;
  private bossBarLabel!: Phaser.GameObjects.BitmapText;
  private cardOverlays: { breedId: CatBreedId; g: Phaser.GameObjects.Graphics; x: number; y: number; w: number; h: number }[] = [];
  private portraitHudNodes: (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible)[] = [];
  private mapModal!: MapModalController;
  private mobileSyncT = 0;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;

  constructor() {
    super('BattleScene');
  }

  private weeklyWeekKey: string | null = null;
  private arenaMods: CombinedArenaModifiers = { ...DEFAULT_ARENA_MODIFIERS };
  private passiveBonuses: SanctuaryPassiveBonuses = {
    battleAtkMult: 1,
    coinMult: 1,
    fishLuckAdd: 0,
    bondBonusFlat: 0,
    cozyBonusFlat: 0,
    relicAtkPct: 0,
    totalCoinPct: 0,
    totalFishLuckPct: 0,
  };
  private rushIntermission = false;
  private bossGateHintCd = 0;
  private doubleBossTriggered = false;
  private trackedBossId: EnemyId | null = null;

  init(data?: { stageIdx?: number; endless?: boolean; bossRush?: boolean; rushTier?: BossRushTier; weeklyWeekKey?: string }): void {
    this.bossRushMode = Boolean(data?.bossRush);
    this.rushTier = data?.rushTier === 'classic' ? 'classic' : 'full';
    this.stageIdx = this.bossRushMode ? 0 : Phaser.Math.Clamp(data?.stageIdx ?? 0, 0, STAGES.length - 1);
    this.endlessMode = !this.bossRushMode && Boolean(data?.endless);
    this.weeklyWeekKey = !this.bossRushMode && !this.endlessMode && typeof data?.weeklyWeekKey === 'string' ? data.weeklyWeekKey : null;
  }

  create(data?: { __transStyle?: TransitionStyle; stageIdx?: number; endless?: boolean; bossRush?: boolean; rushTier?: BossRushTier; weeklyWeekKey?: string }): void {
    this.stage = STAGES[this.stageIdx];
    platform.setPresence(
      this.bossRushMode
        ? '10-Boss Rush Gauntlet'
        : this.endlessMode
          ? 'Endless Sunset Survival'
          : `Battle: ${this.stage.name}`,
    );
    playSceneEnterTransition(this, data?.__transStyle ?? 'bayer', 260);
    sound.setBossPhase(false);
    sound.playBgm('battle');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => sound.setBossPhase(false));

    this.running = true;
    this.elapsed = 0;
    this.hitstopT = 0;
    this.energy = 60;
    this.workerLv = 1;
    this.specialCd = 0;
    this.cannonCd = 0; // Ready quickly so player feels the joy of Sardine Splash!
    this.endlessWave = 1;
    this.endlessNextWaveT = 18;
    this.rushState = this.bossRushMode ? createBossRushState(this.rushTier) : null;
    this.activeRushBossId = undefined;
    this.lastRushBannerSec = -1;
    this.heroRespawnT = 0;
    this.cardCooldowns = {};
    this.coinsCollectedInBattle = 0;
    this.bossDefeated = false;
    this.defeatedBossId = undefined;
    this.allies = [];
    this.enemies = [];
    this.cardOverlays = [];
    this.touchHoldBtns = [];
    this.isTouchDevice = detectCoarsePointer();
    this.lastInputWasKeyboard = false;
    this.activeBiomeChapter = this.bossRushMode ? 1 : this.stage.chapter;
    this.activeBanterPopup = undefined;
    this.embers = [];
    this.rushIntermission = false;
    this.bossGateHintCd = 0;
    this.doubleBossTriggered = false;
    this.trackedBossId = null;
    this.arenaMods = this.weeklyWeekKey
      ? aggregateArenaModifiers(getWeeklyChallenge(this.weeklyWeekKey))
      : { ...DEFAULT_ARENA_MODIFIERS };
    this.passiveBonuses = getSanctuaryPassiveBonuses(store.state);

    this.allyBaseMaxHp = 320 + store.state.ownedCats.length * 45;
    this.allyBaseHp = this.allyBaseMaxHp;
    this.enemyBaseMaxHp = this.endlessMode || this.bossRushMode ? 999999 : this.stage.enemyBaseHp;
    this.enemyBaseHp = this.enemyBaseMaxHp;

    // Expand wave timetable
    this.spawns = [];
    if (this.endlessMode) {
      this.queueEndlessWave(1, 0.8);
    } else if (!this.bossRushMode) {
      for (const w of this.stage.waves) {
        for (let i = 0; i < w.count; i++) {
          this.spawns.push({ atSec: w.timeSec + i * w.spacingSec, enemyId: w.enemyId, spawned: false });
        }
      }
    }

    const rawDeck = getEffectiveBattleDeck(store.state);
    this.battleDeck = rawDeck
      .filter((id): id is CatBreedId => Boolean(CAT_BREED_MAP[id as CatBreedId]))
      .slice(0, 6);
    if (this.battleDeck.length === 0) {
      this.battleDeck = store.state.ownedCats.slice(0, 6);
    }

    const squadIds = Array.from(new Set<string>([...this.battleDeck, store.state.selectedCatId]));
    this.activeBonds = getActivePairBonds(squadIds);
    this.bondBonuses = combinePairBondBonuses(this.activeBonds);

    this.cameras.main.setBounds(0, 0, WORLD_W, 270);
    this.buildParallaxCastleWorld();
    this.buildBases();
    const preHud = new Set(this.children.list);
    this.buildHud();
    this.portraitHudNodes = this.children.list.filter(
      (obj) =>
        !preHud.has(obj) &&
        obj !== this.bossBarBox &&
        !this.touchHoldBtns.includes(obj as Phaser.GameObjects.Container) &&
        'setVisible' in obj,
    ) as (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible)[];
    this.syncTouchPadsVisibility();
    this.spawnHeroUnit();

    if (this.bossRushMode && this.rushState) {
      this.spawnCurrentRushBoss(false);
    } else {
      // Pre-spawn a welcoming biome-authentic scout on the lane so the battlefield is immediately lively!
      const scoutId: EnemyId =
        this.stage.chapter === 6
          ? 'ember_beetle'
          : this.stage.chapter === 7
            ? 'frost_puffin'
            : this.stage.chapter === 8
              ? 'astral_moth'
              : this.stage.chapter === 9
                ? 'reef_lancer'
                : this.stage.chapter === 10
                  ? 'cloud_griffin'
                  : 'crow';
      this.spawnEnemy(scoutId, 340);
    }

    // Subtle biome-tuned PostFX grading in WebGL (safe Canvas fallback)
    if (store.state.settings.shadersEnabled) {
      const fx = attachAtmospherePostFX(this);
      const skyPreset: SkyPreset = this.resolveStageSkyPreset(this.activeBiomeChapter, this.stage.skyPreset);
      const mood =
        skyPreset === 'dusk' || skyPreset === 'night' || skyPreset === 'aurora' || skyPreset === 'starlight'
          ? 'night'
          : skyPreset === 'day' || skyPreset === 'coral'
            ? 'day'
            : 'sunset';
      updateAtmosphereUniforms(fx, mood, 0);
    }

    bindAchievementToast(this, (fn) => store.onAchievement(fn), () => store.state.settings.lang);

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys('A,D,SPACE,J,K,C,M,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (!this.mapModal?.isOpen()) this.tryHeroSlash(false);
    });
    this.input.keyboard?.on('keydown-J', () => {
      if (!this.mapModal?.isOpen()) this.tryHeroSlash(false);
    });
    this.input.keyboard?.on('keydown-K', () => {
      if (!this.mapModal?.isOpen()) this.tryHeroSlash(true);
    });
    this.input.keyboard?.on('keydown-C', () => {
      if (!this.mapModal?.isOpen()) this.tryFireCannon();
    });
    this.input.keyboard?.on('keydown-M', () => {
      if (this.mapModal?.isOpen()) this.mapModal.close();
      else this.mapModal?.open('campaign', this.stage.chapter);
      this.pushBattleMobileSnapshot();
    });
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.mapModal?.isOpen()) {
        this.mapModal.close();
        this.pushBattleMobileSnapshot();
      } else {
        transitionToScene(this, 'GardenScene', {}, 'bayer');
      }
    });

    this.mapModal = new MapModalController(this, {
      onGoGarden: () => transitionToScene(this, 'GardenScene', {}, 'bayer'),
      onGoStage: (stageIdx, opts) => {
        this.scene.restart({ stageIdx, endless: Boolean(opts?.endless), bossRush: Boolean(opts?.bossRush) });
      },
      onGoFishing: (spotId) => {
        store.setSpot(spotId);
        transitionToScene(this, 'FishingScene', {}, 'bayer');
      },
      onClose: () => this.pushBattleMobileSnapshot(),
    });
    this.mobileSyncT = 0;
    const unsubPortrait = mobileBridge.onPortraitChange(() => this.syncTouchPadsVisibility());
    const unsubCluster = mobileBridge.onLandscapeClusterChange(() => this.syncTouchPadsVisibility());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubPortrait();
      unsubCluster();
      this.mapModal?.destroy();
    });

    mobileBridge.setScene(
      'BattleScene',
      {
        onMoveLeft: (held) => {
          this.touchMoveLeft = held;
        },
        onMoveRight: (held) => {
          this.touchMoveRight = held;
        },
        onSlash: () => {
          sound.unlock();
          this.tryHeroSlash(false);
        },
        onAction: () => {
          sound.unlock();
          this.tryHeroSlash(false);
        },
        onDash: () => {
          sound.unlock();
          this.tryHeroSlash(true);
        },
        onCannon: () => {
          sound.unlock();
          this.tryFireCannon();
        },
        onUpgradeWorker: () => {
          sound.unlock();
          this.upgradeWorker();
          this.pushBattleMobileSnapshot();
        },
        onToggleAuto: () => {
          sound.unlock();
          const curLang = store.state.settings.lang;
          store.updateSettings({ autoBattle: !store.state.settings.autoBattle });
          this.autoBtnTxt.setText(sanitizePixelText(store.state.settings.autoBattle ? t(curLang, 'autoOn') : t(curLang, 'autoOff')));
          this.pushBattleMobileSnapshot();
        },
        onDeployCat: (breedId) => {
          sound.unlock();
          this.tryDeployCat(breedId as CatBreedId);
          this.pushBattleMobileSnapshot();
        },
        onCycleChapter: (dir) => {
          sound.unlock();
          const curCh = this.stage.chapter;
          const nextCh = dir < 0 ? (curCh <= 1 ? CHAPTERS.length : curCh - 1) : (curCh >= CHAPTERS.length ? 1 : curCh + 1);
          const target = STAGES.findIndex((s) => s.chapter === nextCh);
          if (target >= 0) this.scene.restart({ stageIdx: target, endless: false, bossRush: false });
        },
        onToggleEndless: () => {
          sound.unlock();
          this.scene.restart({ stageIdx: this.stageIdx, endless: !this.endlessMode, bossRush: false });
        },
        onToggleBossRush: () => {
          sound.unlock();
          this.scene.restart({ stageIdx: 0, endless: false, bossRush: !this.bossRushMode, rushTier: 'full' });
        },
        onOpenMap: (tab = 'campaign') => {
          sound.unlock();
          this.mapModal.open(tab, this.stage.chapter);
          this.pushBattleMobileSnapshot();
        },
        onOpenMenu: () => {
          sound.unlock();
          transitionToScene(this, 'GardenScene', {}, 'bayer');
        },
        onCloseOverlay: () => {
          this.mapModal?.close();
          this.pushBattleMobileSnapshot();
        },
        onToggleLang: () => {
          store.updateSettings({ lang: store.state.settings.lang === 'en' ? 'vi' : 'en' });
          this.scene.restart({ stageIdx: this.stageIdx, endless: this.endlessMode, bossRush: this.bossRushMode, rushTier: this.rushTier });
        },
        onGoScene: (sceneKey, payload) => transitionToScene(this, sceneKey, payload ?? {}, 'bayer'),
      },
      {
        lang: store.state.settings.lang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        forceFit: false,
      },
    );
    this.pushBattleMobileSnapshot();

    const noteTouch = (ptr: Phaser.Input.Pointer) => {
      const evt = ptr.event as PointerEvent | undefined;
      if (evt?.pointerType === 'touch' || ptr.wasTouch) {
        this.isTouchDevice = true;
        this.lastInputWasKeyboard = false;
        this.syncTouchPadsVisibility();
      }
    };
    this.input.on('pointerdown', noteTouch);
    this.input.on('pointermove', noteTouch);

    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      selectStage: (idxOrId: number | string) => {
        const idx = typeof idxOrId === 'string' ? STAGES.findIndex((s) => s.id === idxOrId) : idxOrId;
        if (idx >= 0 && idx < STAGES.length) {
          this.scene.restart({ stageIdx: idx, endless: false, bossRush: false });
        }
      },
      startBossRush: (tier: BossRushTier = 'full') =>
        this.scene.restart({ stageIdx: 0, endless: false, bossRush: true, rushTier: tier }),
      spawnBoss: (id?: EnemyId) => this.spawnEnemy(id ?? this.stage.bossId ?? 'baron_crow', 320),
      spawnEnemy: (id: EnemyId, x = 280) => this.spawnEnemy(id, x),
      fireCannon: () => {
        this.cannonCd = 0;
        this.tryFireCannon();
      },
      setTouchMode: (mode: TouchMode) => {
        store.state.settings.touchControls = mode;
        if (mode === 'on') this.lastInputWasKeyboard = false;
        this.syncTouchPadsVisibility();
      },
      openMap: () => {
        this.mapModal?.open('campaign', this.stage.chapter);
        this.pushBattleMobileSnapshot();
      },
    };
  }

  private pushBattleMobileSnapshot(): void {
    const lang = store.state.settings.lang;
    const deck = getEffectiveBattleDeck(store.state).slice(0, 6);
    const maxEnergy = calculateMaxEnergy(this.workerLv);
    const hero = this.allies.find((a) => a.isHero);
    const heroScreenX = hero ? hero.x - this.cameras.main.scrollX : 200;
    const focusNormX = Phaser.Math.Clamp((heroScreenX + 52) / 480, 0.16, 0.84);
    const mapOpen = this.mapModal?.isOpen() ?? false;
    const stageLabel = this.bossRushMode
      ? `${t(lang, 'bossRushBtn')} ${(this.rushState?.currentIndex ?? 0) + 1}/${this.rushState?.totalBosses ?? 10}`
      : this.endlessMode
        ? `${t(lang, 'wave')} ${this.endlessWave}`
        : lang === 'vi'
          ? this.stage.nameVi
          : this.stage.name;

    mobileBridge.updateHud({
      lang,
      coins: store.state.coins,
      fishCount: totalBagFishCount(store.state),
      ownedCats: store.state.ownedCats.length,
      zoneLabel: `CH.${this.activeBiomeChapter}`,
      mapOpen,
      forceFit: mapOpen || !this.running,
      focusNormX,
      actionLabel: t(lang, 'slash'),
      battle: {
        stageLabel,
        chapter: this.activeBiomeChapter,
        energy: Math.floor(this.energy),
        maxEnergy,
        workerLv: this.workerLv,
        workerCost: workerUpgradeCost(this.workerLv),
        autoBattle: store.state.settings.autoBattle,
        specialCd: Math.ceil(this.specialCd),
        cannonCd: this.arenaMods.disableCannon ? 99 : Math.ceil(this.cannonCd),
        bossRush: this.bossRushMode,
        endless: this.endlessMode,
        cards: deck.map((bid) => {
          const def = CAT_BREED_MAP[bid as CatBreedId];
          const cd = this.cardCooldowns[bid] ?? 0;
          const cost = this.getEffectiveDeployCost(def?.deployCost ?? 40);
          return {
            breedId: bid,
            name: def ? (lang === 'vi' ? def.nameVi : def.name) : bid,
            cost,
            canAfford: this.energy >= cost && cd <= 0,
            cdFrac: def && def.cooldownSec > 0 ? Math.min(1, Math.max(0, cd / def.cooldownSec)) : 0,
          };
        }),
      },
    });
  }

  private syncTouchPadsVisibility(): void {
    const isPortrait = mobileBridge.isPortraitActive();
    const show =
      this.running &&
      !mobileBridge.hidesCanvasTouch() &&
      shouldShowTouchControls(
        store.state.settings.touchControls,
        this.isTouchDevice,
        this.lastInputWasKeyboard,
      );
    for (const btn of this.touchHoldBtns) {
      if (btn.active) btn.setVisible(show);
    }
    for (const node of this.portraitHudNodes) {
      if (node.active) node.setVisible(!isPortrait);
    }
    if (!show && !isPortrait) {
      this.touchMoveLeft = false;
      this.touchMoveRight = false;
    }
  }

  private queueEndlessWave(waveNum: number, startOffsetSec: number): void {
    const entries = buildEndlessWave(waveNum);
    let cursor = startOffsetSec;
    for (const ent of entries) {
      for (let i = 0; i < ent.count; i++) {
        this.spawns.push({
          atSec: this.elapsed + cursor + i * ent.spacingSec,
          enemyId: ent.enemyId as EnemyId,
          hpScale: ent.hpScale,
          atkScale: ent.atkScale,
          spawned: false,
        });
      }
      cursor += 2.2;
    }
    this.endlessNextWaveT = 18 + Math.min(12, waveNum * 1.2);
  }

  private resolveStageSkyPreset(chapter: number, fallback: StageDef['skyPreset']): SkyPreset {
    if (chapter === 8) return 'starlight';
    if (chapter === 9) return 'coral';
    if (chapter === 10) return 'skypalace';
    return fallback;
  }

  private getEffectiveDeployCost(baseCost: number): number {
    return Math.max(8, Math.round(baseCost * this.arenaMods.deployCostMult));
  }

  private resetFormationForNextRushBoss(): void {
    // Clear surviving escorts / split slimes from the defeated boss so every round starts clean.
    for (const en of this.enemies) {
      en.sprite.destroy();
      en.shadow.destroy();
      en.hpBar.destroy();
    }
    this.enemies = [];
    this.trackedBossId = null;
    this.bossBarBox?.setVisible(false);

    // Regroup Hero & all deployed allies neatly near the Cat Wagon facing the incoming boss.
    let companionIdx = 0;
    for (const a of this.allies) {
      if (a.isHero) {
        a.x = ALLY_BASE_X + 76;
      } else {
        a.x = Math.min(ALLY_BASE_X + 132, ALLY_BASE_X + 30 + companionIdx * 14);
        companionIdx += 1;
        a.hp = Math.min(a.maxHp, Math.round(a.hp + a.maxHp * 0.2));
      }
      a.facingRight = true;
      a.chillT = 0;
      a.chillSlow = 0;
      a.atkCd = 0.2;
      a.attackPoseT = 0;
      a.rig.setFacing(true);
      a.rig.container.setX(Math.round(a.x));
      a.hpBar.clear();
    }
    this.cameras.main.scrollX = 0;
  }

  private spawnCurrentRushBoss(showFlash: boolean): void {
    if (!this.rushState) return;
    const entry = getCurrentRushEntry(this.rushState);
    if (!entry) return;

    this.rushIntermission = false;
    if (showFlash) {
      this.resetFormationForNextRushBoss();
    }

    if (entry.chapter !== this.activeBiomeChapter || showFlash) {
      this.applyBiomeParallax(entry.chapter, true);
      if (showFlash) this.cameras.main.flash(180, 255, 240, 210, false);
    }

    const lang = store.state.settings.lang;
    const secFloor = Math.floor(this.rushState.elapsedSec);
    this.lastRushBannerSec = secFloor;
    this.waveBannerTxt.setText(
      sanitizePixelText(
        `${t(lang, 'bossRushBtn')} ${entry.index + 1}/${this.rushState.totalBosses} • ${formatRushTime(this.rushState.elapsedSec)}`,
      ),
    );

    // Always spawn Boss & Escort clearly ahead (to the right) of the regrouped cat formation.
    const bossX = entry.index === 0 ? 356 : 458;
    const escortX = entry.index === 0 ? 314 : 412;
    this.activeRushBossId = entry.bossId as EnemyId;
    this.spawnEnemy(entry.bossId as EnemyId, bossX, entry.hpScale, entry.atkScale);
    this.spawnEnemy(entry.escortId as EnemyId, escortX, entry.hpScale * 0.8, entry.atkScale * 0.85);
  }

  private buildParallaxCastleWorld(): void {
    // Layer 0: 4x4 Ordered Bayer-dithered sky fixed to camera (crisp 1x1 native pixel dither!)
    const initSky = this.resolveStageSkyPreset(this.activeBiomeChapter, this.stage.skyPreset);
    const skyKey = ensureBayerSkyTexture(this, initSky, 480, 210, 1);
    this.skyImg = this.add.image(240, 105, skyKey).setScrollFactor(0).setDepth(0);

    const bt = this.stage.biomeTint;
    // Layer 1: Slowly drifting dark-outlined rim-lit sunset clouds
    this.cloudsLayer = this.add
      .tileSprite(240, 52, 480, 110, 'bg_castle_clouds')
      .setScrollFactor(0.12, 0)
      .setDepth(2);
    if (bt) this.cloudsLayer.setTint(bt.clouds);

    // Distant flapping silhouette birds
    this.birdGfx = this.add.graphics().setScrollFactor(0.16, 0).setDepth(3);
    this.birds = Array.from({ length: 7 }, (_, i) => ({
      x: 40 + i * 74,
      y: 36 + (i % 3) * 14,
      speed: 14 + (i % 3) * 5,
      phase: i * 1.2,
    }));

    // Layer 2: Distant biome horizon silhouette (0.28x parallax)
    this.farLayer = this.add
      .tileSprite(WORLD_W / 2, GROUND_Y - 68, WORLD_W, 150, 'bg_castle_far')
      .setScrollFactor(0.28, 0)
      .setDepth(4);

    // Layer 3: Midground biome architecture (0.58x parallax)
    this.midLayer = this.add
      .tileSprite(WORLD_W / 2, GROUND_Y - 56, WORLD_W, 130, 'bg_castle_mid')
      .setScrollFactor(0.58, 0)
      .setDepth(6);

    // Layer 4: Foreground lane roadway (1.0x)
    this.roadLayer = this.add
      .tileSprite(WORLD_W / 2, GROUND_Y + 34, WORLD_W, 72, 'bg_brick_road')
      .setDepth(10);

    // Lightweight drifting chapter ambient particles (petals, mist, sea glint, sun-motes, volcanic embers, snowflakes)
    for (let i = 0; i < 16; i++) {
      const img = this.add
        .image(Math.random() * 480, 18 + Math.random() * 178, 'particles', 7)
        .setScrollFactor(0)
        .setDepth(40);
      this.embers.push({ img, vx: -14, vy: -5, phase: i * 0.9, sway: 0 });
    }

    this.applyBiomeParallax(this.activeBiomeChapter, false);
    this.styleAmbientParticles(this.activeBiomeChapter);
  }

  private applyBiomeParallax(chapter: number, updateSkyAndClouds: boolean): void {
    const ch = Phaser.Math.Clamp(chapter, 1, 10);
    this.activeBiomeChapter = ch;

    const useBespoke =
      ch >= 2 &&
      this.textures.exists(`bg_ch${ch}_far`) &&
      this.textures.exists(`bg_ch${ch}_mid`) &&
      this.textures.exists(`bg_ch${ch}_road`);

    const farKey = useBespoke ? `bg_ch${ch}_far` : 'bg_castle_far';
    const midKey = useBespoke ? `bg_ch${ch}_mid` : 'bg_castle_mid';
    const roadKey = useBespoke ? `bg_ch${ch}_road` : 'bg_brick_road';

    if (this.farLayer.texture.key !== farKey) this.farLayer.setTexture(farKey);
    if (this.midLayer.texture.key !== midKey) this.midLayer.setTexture(midKey);
    if (this.roadLayer.texture.key !== roadKey) this.roadLayer.setTexture(roadKey);

    if (useBespoke) {
      // Keep bespoke Ch.2-10 pixel palettes crisp and un-muddied (neutral 0xffffff)
      this.farLayer.clearTint();
      this.midLayer.clearTint();
      this.roadLayer.clearTint();
    } else if (this.stage.biomeTint && !this.endlessMode && !this.bossRushMode) {
      this.farLayer.setTint(this.stage.biomeTint.far);
      this.midLayer.setTint(this.stage.biomeTint.mid);
      this.roadLayer.setTint(this.stage.biomeTint.road);
    } else {
      this.farLayer.clearTint();
      this.midLayer.clearTint();
      this.roadLayer.clearTint();
    }

    // Underwater Ch.9 Coral Citadel hides sky clouds; always re-show for all other chapters!
    this.cloudsLayer.setVisible(ch !== 9);

    if (updateSkyAndClouds) {
      const skyByChapter: Record<number, { preset: SkyPreset; clouds?: number; cloudAlpha?: number }> = {
        1: { preset: 'sunset' },
        2: { preset: 'day', clouds: 0xb8ddff },
        3: { preset: 'sunset', clouds: 0xffe4d1 },
        4: { preset: 'sakura', clouds: 0xffe3ee },
        5: { preset: 'dusk', clouds: 0xffebb8 },
        6: { preset: 'volcano', clouds: 0x8c3a32, cloudAlpha: 0.72 },
        7: { preset: 'aurora', clouds: 0x4d6b94, cloudAlpha: 0.38 },
        8: { preset: 'starlight', clouds: 0x6b508a, cloudAlpha: 0.32 },
        9: { preset: 'coral', cloudAlpha: 0 },
        10: { preset: 'skypalace', clouds: 0xfff0cc, cloudAlpha: 0.62 },
      };
      const theme = skyByChapter[ch] ?? skyByChapter[1];
      const nextSkyKey = ensureBayerSkyTexture(this, theme.preset, 480, 210, 1);
      if (this.skyImg.texture.key !== nextSkyKey) this.skyImg.setTexture(nextSkyKey);
      if (theme.clouds !== undefined) this.cloudsLayer.setTint(theme.clouds);
      else this.cloudsLayer.clearTint();
      this.cloudsLayer.setAlpha(theme.cloudAlpha ?? 1);
      this.styleAmbientParticles(ch);
    } else if (ch === 2 && this.stage.skyPreset === 'day') {
      // Soft cool daylight-blue cloud tint harmonizing with Ch.2 Mossy Aqueduct daytime sky
      this.cloudsLayer.setTint(0xb8ddff).setAlpha(1);
    } else if (ch === 6) {
      // Deep ember-crimson volcanic ash clouds on Ch.6 Volcano Forge
      this.cloudsLayer.setTint(0x8c3a32).setAlpha(0.72);
    } else if (ch === 7) {
      // Subtle dark arctic clouds so crisp Bayer aurora borealis sky & stars shine brightly
      this.cloudsLayer
        .setTint(this.stage.skyPreset === 'day' ? 0xccecff : 0x4d6b94)
        .setAlpha(this.stage.skyPreset === 'day' ? 0.76 : 0.36);
    } else if (ch === 8) {
      // Dim violet astral clouds letting Starlight Ruin stars shine through
      this.cloudsLayer.setTint(0x6b508a).setAlpha(0.32);
    } else if (ch === 9) {
      this.cloudsLayer.setAlpha(0);
    } else if (ch === 10) {
      // Warm sunlit cream-gold clouds framing Celestial Sky Palace
      this.cloudsLayer.setTint(0xfff0cc).setAlpha(0.62);
    } else {
      this.cloudsLayer.setAlpha(1);
    }
  }

  private styleAmbientParticles(chapter: number): void {
    const isSakura = chapter === 4 || (!this.endlessMode && !this.bossRushMode && this.stage.skyPreset === 'sakura');
    this.embers.forEach((em, idx) => {
      em.sway = 0;
      if (isSakura) {
        em.img.setFrame(4).setTint(0xffbfd6).setAlpha(idx < 12 ? 0.84 : 0).setScale(1);
        em.vx = -12 - Math.random() * 14;
        em.vy = 10 + Math.random() * 8;
        em.sway = 6;
      } else if (chapter === 6) {
        // Volcano Forge rising incandescent ember sparks!
        const col = idx % 3 === 0 ? 0xfff08a : idx % 3 === 1 ? 0xffa63b : 0xff6e2e;
        em.img.setFrame(7).setTint(col).setAlpha(0.9).setScale(idx % 4 === 0 ? 1.0 : 0.75);
        em.vx = -6 - Math.random() * 12;
        em.vy = -14 - Math.random() * 18;
        em.sway = 8;
      } else if (chapter === 7) {
        // Frost Glacier crisp falling pixel snowflakes!
        const col = idx % 2 === 0 ? 0xffffff : 0xc2f2ff;
        em.img.setFrame(idx % 5 === 0 ? 3 : 7).setTint(col).setAlpha(0.88).setScale(idx % 3 === 0 ? 0.9 : 0.7);
        em.vx = -8 - Math.random() * 10;
        em.vy = 14 + Math.random() * 14;
        em.sway = 11;
      } else if (chapter === 8) {
        // Starlight Ruin rising twinkling lavender & gold star-motes!
        const col = idx % 3 === 0 ? 0xffe88c : idx % 3 === 1 ? 0xdcb8ff : 0xffffff;
        em.img.setFrame(idx % 4 === 0 ? 2 : 7).setTint(col).setAlpha(0.82).setScale(idx % 3 === 0 ? 0.85 : 0.65);
        em.vx = -4 - Math.random() * 8;
        em.vy = -8 - Math.random() * 10;
        em.sway = 7;
      } else if (chapter === 9) {
        // Coral Citadel gently rising translucent pale-aqua underwater bubbles!
        const col = idx % 2 === 0 ? 0xd8fcff : 0x9ef0f2;
        em.img.setFrame(3).setTint(col).setAlpha(idx % 3 === 0 ? 0.62 : 0.44).setScale(idx % 4 === 0 ? 1.0 : 0.68);
        em.vx = -2 + Math.random() * 4;
        em.vy = -11 - Math.random() * 13;
        em.sway = 10;
      } else if (chapter === 10) {
        // Celestial Sky Palace floating golden sun-motes!
        const col = idx % 2 === 0 ? 0xfff3a8 : 0xffd970;
        em.img.setFrame(idx % 4 === 0 ? 2 : 7).setTint(col).setAlpha(0.78).setScale(idx % 3 === 0 ? 0.95 : 0.72);
        em.vx = -6 - Math.random() * 10;
        em.vy = -5 - Math.random() * 7;
        em.sway = 6;
      } else if (chapter === 5) {
        // Golden Belfry warm drifting sun-motes
        em.img.setFrame(7).setTint(0xffe98a).setAlpha(idx < 10 ? 0.62 : 0).setScale(1);
        em.vx = -8 - Math.random() * 10;
        em.vy = -5 - Math.random() * 6;
      } else if (chapter === 2) {
        // Mossy Aqueduct soft waterfall mist specks
        em.img.setFrame(7).setTint(0xb8edd8).setAlpha(idx < 10 ? 0.42 : 0).setScale(1);
        em.vx = -10 - Math.random() * 10;
        em.vy = -2 + Math.random() * 5;
      } else if (chapter === 3) {
        // Sunset Harbor breezy sea-spray glints
        em.img.setFrame(7).setTint(0xffe0b8).setAlpha(idx < 10 ? 0.48 : 0).setScale(1);
        em.vx = -16 - Math.random() * 12;
        em.vy = -3 - Math.random() * 4;
      } else {
        // Chapter 1 Sunset Gate cozy warm embers
        em.img.setFrame(7).setTint(0xffdf8e).setAlpha(idx < 10 ? 0.45 : 0).setScale(1);
        em.vx = -12 - Math.random() * 14;
        em.vy = -4 - Math.random() * 5;
      }
    });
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

    // Enemy tower HP bar (hidden in Endless & Boss Rush modes!)
    if (!this.endlessMode && !this.bossRushMode) {
      g.fillStyle(0x1c1420, 1);
      g.fillRect(ENEMY_BASE_X - 24, GROUND_Y - 70, 48, 7);
      g.fillStyle(0xe85151, 1);
      g.fillRect(ENEMY_BASE_X - 23, GROUND_Y - 69, Math.round(46 * Math.max(0, this.enemyBaseHp / this.enemyBaseMaxHp)), 5);
    }
  }

  private buildHud(): void {
    const lang = store.state.settings.lang;
    const topG = this.add.graphics().setScrollFactor(0).setDepth(90);
    drawWoodPanel(topG, 6, 4, 468, 22, 0x2c1d24, 0x8f5d38, 0.94);

    makeWoodButton(this, {
      x: 31,
      y: 15,
      w: 42,
      h: 16,
      label: `◀ ${lang === 'vi' ? 'VƯỜN' : 'HOME'}`,
      fontSize: 5,
      fillHex: 0x3b6944,
      depth: 95,
      onClick: () => transitionToScene(this, 'GardenScene', {}, 'bayer'),
    }).setScrollFactor(0);

    // 10-Chapter navigator: ◀ CH.X ▶ + 3 stage pills (X-1, X-2, X-3★) + ∞ WAVE + RUSH!
    // Exact integer-aligned horizontal layout inside [10..470] with zero overlap in EN & VI @ ls=0
    const curChap = this.stage.chapter;
    makeWoodButton(this, {
      x: 60,
      y: 15,
      w: 12,
      h: 16,
      label: '◀',
      fontSize: 5,
      depth: 95,
      onClick: () => {
        const nextCh = curChap <= 1 ? CHAPTERS.length : curChap - 1;
        const target = STAGES.findIndex((s) => s.chapter === nextCh);
        if (target >= 0) this.scene.restart({ stageIdx: target, endless: false, bossRush: false });
      },
    }).setScrollFactor(0);
    // Clickable CH.X World Map button right between ◀ and ▶ (1-tap access to all 10 chapters / 30 stages!)
    makeWoodButton(this, {
      x: 80,
      y: 15,
      w: 26,
      h: 16,
      label: `CH.${curChap}`,
      fontSize: 5,
      fillHex: 0x3b4d38,
      hoverHex: 0x4f694a,
      borderHex: 0xf5c242,
      textColor: '#ffe794',
      depth: 95,
      onClick: () => {
        this.mapModal?.open('campaign', curChap);
        this.pushBattleMobileSnapshot();
      },
    }).setScrollFactor(0);
    makeWoodButton(this, {
      x: 100,
      y: 15,
      w: 12,
      h: 16,
      label: '▶',
      fontSize: 5,
      depth: 95,
      onClick: () => {
        const nextCh = curChap >= CHAPTERS.length ? 1 : curChap + 1;
        const target = STAGES.findIndex((s) => s.chapter === nextCh);
        if (target >= 0) this.scene.restart({ stageIdx: target, endless: false, bossRush: false });
      },
    }).setScrollFactor(0);

    const chapStages = STAGES.map((st, idx) => ({ st, idx })).filter((x) => x.st.chapter === curChap);
    const pillSpecs: { cx: number; w: number }[] = [
      { cx: 123, w: 30 },
      { cx: 155, w: 30 },
      { cx: 189, w: 34 },
    ];
    chapStages.forEach(({ st, idx }, pos) => {
      const spec = pillSpecs[pos] ?? { cx: 123 + pos * 32, w: 30 };
      const act = !this.endlessMode && !this.bossRushMode && idx === this.stageIdx;
      const cleared = store.state.clearedStages.includes(st.id);
      const label = `${st.chapter}-${st.number}${st.bossId ? '★' : cleared ? '✓' : ''}`;
      makeWoodButton(this, {
        x: spec.cx,
        y: 15,
        w: spec.w,
        h: 16,
        label,
        fontSize: 5,
        fillHex: act ? 0x8c3a32 : cleared ? 0x3f5e42 : 0x45353a,
        borderHex: act ? 0xf5c242 : 0x8a5d3b,
        depth: 95,
        onClick: () => this.scene.restart({ stageIdx: idx, endless: false, bossRush: false }),
      }).setScrollFactor(0);
    });

    // Endless Sunset Survival toggle pill ([208..250])
    makeWoodButton(this, {
      x: 229,
      y: 15,
      w: 42,
      h: 16,
      label: '∞ WAVE',
      fontSize: 5,
      fillHex: this.endlessMode ? 0x6e3b8a : 0x3a2e45,
      borderHex: this.endlessMode ? 0xf5c242 : 0x8a5d3b,
      depth: 95,
      onClick: () => this.scene.restart({ stageIdx: this.stageIdx, endless: !this.endlessMode, bossRush: false }),
    }).setScrollFactor(0);

    // 10-Boss Rush Gauntlet toggle pill ([252..284])
    makeWoodButton(this, {
      x: 268,
      y: 15,
      w: 32,
      h: 16,
      label: t(lang, 'bossRushBtn'),
      fontSize: 5,
      fillHex: this.bossRushMode ? 0x9c2c46 : 0x6e2a3b,
      hoverHex: 0xb03854,
      borderHex: this.bossRushMode ? 0xffe478 : 0xf5c242,
      textColor: '#fff5db',
      depth: 95,
      onClick: () =>
        this.scene.restart({
          stageIdx: this.bossRushMode ? this.stageIdx : 0,
          endless: false,
          bossRush: !this.bossRushMode,
          rushTier: 'full',
        }),
    }).setScrollFactor(0);

    // Stage name (stripped numeric prefix since active X-Y pill is visible) / Endless / Boss Rush live banner ([286..396] = 110px!)
    const rawStageTitle = lang === 'vi' ? this.stage.nameVi : this.stage.name;
    const shortStageTitle = rawStageTitle.replace(/^\d+-\d+\s+/, '');
    const headText =
      this.bossRushMode && this.rushState
        ? `${t(lang, 'bossRushBtn')} 1/${this.rushState.totalBosses} • 00:00`
        : this.endlessMode
          ? `${t(lang, 'wave')} 1 • ${t(lang, 'best')} ${store.state.stats.bestEndlessWave}`
          : shortStageTitle;
    this.waveBannerTxt = makePixelText(this, 341, 15, headText, {
      font: 'pixel_sm_outline',
      size: 13,
      color: this.bossRushMode ? '#ffd8e4' : '#ffe794',
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 0,
      depth: 95,
    }).setScrollFactor(0);

    // Auto-battle toggle ([398..470], wide enough for crisp native 13px EN & VI labels)
    const autoBtn = makeWoodButton(this, {
      x: 434,
      y: 15,
      w: 72,
      h: 16,
      label: '',
      fontSize: 5,
      fillHex: store.state.settings.autoBattle ? 0x3b7a4c : 0x4e4252,
      borderHex: store.state.settings.autoBattle ? 0xf5c242 : 0x8c5a37,
      depth: 95,
      onClick: () => {
        store.updateSettings({ autoBattle: !store.state.settings.autoBattle });
        this.autoBtnTxt.setText(sanitizePixelText(store.state.settings.autoBattle ? t(lang, 'autoOn') : t(lang, 'autoOff')));
      },
    }).setScrollFactor(0);
    this.autoBtnTxt = makePixelText(
      this,
      434,
      15,
      store.state.settings.autoBattle ? t(lang, 'autoOn') : t(lang, 'autoOff'),
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#fff5db',
        originX: 0.5,
        originY: 0.5,
        depth: 96,
      },
    ).setScrollFactor(0);
    void autoBtn;

    // Active Cat Pair Bond badge (rose-gold pill at top-left, clear of Boss HP bar & Bento badge!)
    if (this.activeBonds.length > 0) {
      const bondGfx = this.add.graphics().setScrollFactor(0).setDepth(91);
      drawWoodPanel(bondGfx, 8, 29, 64, 16, 0x3b1f2e, 0xf2a6be, 0.92);
      makePixelText(this, 40, 37, `♥ ${t(lang, 'bondActive')} x${this.activeBonds.length}`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe0eb',
        originX: 0.5,
        originY: 0.5,
        letterSpacing: 0,
        depth: 92,
      }).setScrollFactor(0);
    }

    // Active Bento Buff badge (sits cleanly at top-right clear of Boss HP bar when a bento is active!)
    const activeBento = store.state.activeBento;
    if (activeBento && activeBento.battlesLeft > 0) {
      const atkPct = Math.round((activeBento.atkMult - 1) * 100);
      const bGfx = this.add.graphics().setScrollFactor(0).setDepth(91);
      drawWoodPanel(bGfx, 368, 29, 104, 16, 0x2e211b, 0xf5c242, 0.92);
      makePixelText(
        this,
        420,
        37,
        `BENTO +${atkPct}% (${activeBento.battlesLeft})`,
        {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#ffe47a',
          originX: 0.5,
          originY: 0.5,
          depth: 92,
        },
      ).setScrollFactor(0);
    }

    // Boss HP bar (hidden until boss appears!)
    this.bossBarBox = this.add.container(240, 38).setScrollFactor(0).setDepth(92).setVisible(false);
    const bg = this.add.graphics();
    drawWoodPanel(bg, -124, -9, 248, 18, 0x2c1420, 0xf5c242, 0.96);
    this.bossBarBox.add(bg);
    this.bossBarFill = this.add.rectangle(-116, 0, 232, 8, 0xd93848).setOrigin(0, 0.5);
    this.bossBarBox.add(this.bossBarFill);
    this.bossBarLabel = makePixelText(this, 0, 0, '★ BOSS: BARON CROW', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      originX: 0.5,
      originY: 0.5,
    });
    this.bossBarBox.add(this.bossBarLabel);

    // Bottom Battle Cats-style tactical wooden command dock!
    const dock = this.add.graphics().setScrollFactor(0).setDepth(90);
    drawWoodPanel(dock, 6, 214, 468, 52, 0x2a1c24, 0x99643c, 0.96);

    // Fish Energy gauge + Worker Cat upgrade button (left side)
    this.energyBarGfx = this.add.graphics().setScrollFactor(0).setDepth(94);
    this.energyTxt = makePixelText(this, 14, 224, '⚡ 60/120', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#8be8ff',
      originX: 0,
      originY: 0.5,
      depth: 95,
    }).setScrollFactor(0);

    makeWoodButton(this, {
      x: 49,
      y: 249,
      w: 74,
      h: 22,
      label: '',
      fillHex: 0x2e647a,
      borderHex: 0x7fd6e8,
      depth: 94,
      onClick: () => this.upgradeWorker(),
    }).setScrollFactor(0);
    this.workerBtnTxt = makePixelText(this, 49, 249, `LV.1 • ${workerUpgradeCost(1)}⚡`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      originX: 0.5,
      originY: 0.5,
      depth: 96,
    }).setScrollFactor(0);

    // Active 6-Slot Squad Deck deploy cards (center!)
    this.battleDeck.forEach((breedId, i) => {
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
      const shownCost = this.getEffectiveDeployCost(def.deployCost);
      makePixelText(this, cx, cy + 14, `${shownCost}⚡`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: shownCost < def.deployCost ? '#7cf7a8' : '#ffe57f',
        originX: 0.5,
        originY: 0.5,
        depth: 96,
      }).setScrollFactor(0);

      const ov = this.add.graphics().setScrollFactor(0).setDepth(97);
      this.cardOverlays.push({ breedId, g: ov, x: cx - cw / 2 + 2, y: cy - ch / 2 + 2, w: cw - 4, h: ch - 4 });
    });

    // Right side Hero Special [K], Slash [SPACE] & Giant Sardine Splash Cat Cannon [C]!
    makeWoodButton(this, {
      x: 405,
      y: 229,
      w: 44,
      h: 18,
      label: t(lang, 'slash'),
      fontSize: 5,
      fillHex: 0x8f3a32,
      borderHex: 0xf5c242,
      depth: 94,
      onClick: () => this.tryHeroSlash(false),
    }).setScrollFactor(0);

    makeWoodButton(this, {
      x: 449,
      y: 229,
      w: 40,
      h: 18,
      label: '',
      fillHex: 0x7a4c8f,
      borderHex: 0xf5c242,
      depth: 94,
      onClick: () => this.tryHeroSlash(true),
    }).setScrollFactor(0);
    this.specialTxt = makePixelText(this, 449, 229, 'DASH', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe794',
      originX: 0.5,
      originY: 0.5,
      depth: 96,
    }).setScrollFactor(0);

    makeWoodButton(this, {
      x: 426,
      y: 251,
      w: 86,
      h: 19,
      label: '',
      fillHex: 0x226880,
      borderHex: 0x9ef0ff,
      depth: 94,
      onClick: () => this.tryFireCannon(),
    }).setScrollFactor(0);
    this.add.image(394, 251, 'icons', 1).setScale(0.75).setScrollFactor(0).setDepth(96);
    this.cannonTxt = makePixelText(this, 434, 251, `${t(lang, 'cannonBtn')} [C]`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      originX: 0.5,
      originY: 0.5,
      depth: 96,
    }).setScrollFactor(0);

    // Clean dark translucent ribbon behind control hint so native 13px text stays inside ribbon edges!
    const hintBg = this.add.graphics().setScrollFactor(0).setDepth(84);
    hintBg.fillStyle(0x18101c, 0.76);
    hintBg.fillRect(92, 200, 296, 13);
    makePixelText(this, 240, 206, t(lang, 'battleHint'), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff3d6',
      originX: 0.5,
      originY: 0.5,
      depth: 85,
    }).setScrollFactor(0);

    // Subtle translucent mobile/touch hold-to-move buttons for Hero Captain Mochi
    this.touchMoveLeft = false;
    this.touchMoveRight = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.touchMoveLeft = false;
      this.touchMoveRight = false;
    });
    const makeHoldBtn = (cx: number, cy: number, glyph: string, onHold: (held: boolean) => void) => {
      const w = 24;
      const h = 20;
      const box = this.add.container(cx, cy).setScrollFactor(0).setDepth(88).setAlpha(0.72);
      const bg = this.add.graphics();
      const redraw = (pressed: boolean) => {
        bg.clear();
        bg.fillStyle(0x160f1c, 0.9);
        bg.fillRect(-w / 2, -h / 2, w, h);
        bg.fillStyle(pressed ? 0xf5c242 : 0x8f5d38, 1);
        bg.fillRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
        bg.fillStyle(pressed ? 0x4b3228 : 0x2c1d24, 0.95);
        bg.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
      };
      redraw(false);
      box.add(bg);
      box.add(
        makePixelText(this, 0, 0, glyph, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#fff4dc',
          originX: 0.5,
          originY: 0.5,
        }),
      );
      // Enlarged invisible thumb hitbox (28x30 — meets zero-overlap spacing between x=24 and x=52!)
      const hit = this.add.rectangle(0, 0, 28, 30, 0x000000, 0).setInteractive({ useHandCursor: true });
      const release = () => {
        onHold(false);
        box.setAlpha(0.72);
        redraw(false);
      };
      hit.on('pointerdown', () => {
        sound.unlock();
        onHold(true);
        box.setAlpha(0.96);
        redraw(true);
      });
      hit.on('pointerup', release);
      hit.on('pointerupoutside', release);
      hit.on('pointerout', release);
      hit.on('pointercancel', release);
      box.add(hit);
      this.touchHoldBtns.push(box);
    };
    makeHoldBtn(24, 190, '◀', (held) => {
      this.touchMoveLeft = held;
    });
    makeHoldBtn(52, 190, '▶', (held) => {
      this.touchMoveRight = held;
    });
    this.syncTouchPadsVisibility();
  }

  private upgradeWorker(): void {
    if (!this.running || this.workerLv >= 6) return;
    const cost = workerUpgradeCost(this.workerLv);
    if (this.energy < cost) return;
    this.energy -= cost;
    this.workerLv++;
    sound.coin();
    const label = this.workerLv >= 6 ? t(store.state.settings.lang, 'energyMax') : `LV.${this.workerLv} • ${workerUpgradeCost(this.workerLv)}⚡`;
    this.workerBtnTxt.setText(sanitizePixelText(label));
    spawnFloatingText(this, 68, 224, `ENERGY LV.${this.workerLv}!`, '#8be8ff', 7);
  }

  private spawnHeroUnit(): void {
    const heroId = store.state.selectedCatId;
    const cat = store.state.cats[heroId] ?? store.state.cats.mochi;
    const st = getCatCombatStats(cat);
    const bento = store.state.activeBento;
    const hpMult = (bento?.hpMult ?? 1) * this.bondBonuses.hpMult;
    const atkMult =
      (bento?.atkMult ?? 1) *
      this.bondBonuses.atkMult *
      this.passiveBonuses.battleAtkMult *
      this.arenaMods.heroAtkMult;
    const critAdd = (bento?.critBonus ?? 0) + this.bondBonuses.critBonus;
    const rig = createCatRig(this, ALLY_BASE_X + 68, GROUND_Y + 2, cat, 1.25);
    rig.container.setDepth(24);
    const hpBar = this.add.graphics().setDepth(32);

    this.allies.push({
      isHero: true,
      breedId: cat.breedId,
      rig,
      hpBar,
      x: ALLY_BASE_X + 68,
      hp: Math.round(st.maxHp * 1.45 * hpMult),
      maxHp: Math.round(st.maxHp * 1.45 * hpMult),
      atk: Math.round(st.atk * 1.15 * atkMult),
      crit: Math.min(0.85, st.critChance + 0.06 + critAdd),
      speed: 82,
      range: 34,
      interval: 0.42,
      atkCd: 0,
      animT: 0,
      trailT: 0,
      attackPoseT: 0,
      facingRight: true,
      chillT: 0,
      chillSlow: 0,
      wasChilled: false,
    });
  }

  private tryDeployCat(breedId: CatBreedId): void {
    if (!this.running) return;
    const cat = store.state.cats[breedId];
    if (!cat) return;
    const st = getCatCombatStats(cat);
    const effCost = this.getEffectiveDeployCost(st.deployCost);
    if ((this.cardCooldowns[breedId] ?? 0) > 0) return;
    if (this.energy < effCost) return;

    this.energy -= effCost;
    this.cardCooldowns[breedId] = st.cooldownSec;
    sound.meow();

    const rig = createCatRig(this, ALLY_BASE_X + 24, GROUND_Y + 2 + (Math.random() - 0.5) * 4, cat, 1.02);
    rig.container.setDepth(20 + Math.random() * 3);
    rig.squash(1.2, 0.8);
    spawnParticleBurst(this, ALLY_BASE_X + 26, GROUND_Y, 6, 4, 0xf2e4c9, 18, 28);

    const bento = store.state.activeBento;
    const hpVal = Math.round(st.maxHp * (bento?.hpMult ?? 1) * this.bondBonuses.hpMult);
    const atkVal = Math.round(
      st.atk *
        (bento?.atkMult ?? 1) *
        this.bondBonuses.atkMult *
        this.passiveBonuses.battleAtkMult *
        this.arenaMods.heroAtkMult,
    );
    this.allies.push({
      isHero: false,
      breedId,
      rig,
      hpBar: this.add.graphics().setDepth(31),
      x: ALLY_BASE_X + 24,
      hp: hpVal,
      maxHp: hpVal,
      atk: atkVal,
      crit: Math.min(0.85, st.critChance + (bento?.critBonus ?? 0) + this.bondBonuses.critBonus),
      speed: st.moveSpeed,
      range: st.attackRange,
      interval: st.attackInterval,
      atkCd: 0.15,
      animT: Math.random() * 2,
      trailT: 0,
      attackPoseT: 0,
      facingRight: true,
      chillT: 0,
      chillSlow: 0,
      wasChilled: false,
    });
  }

  private tryFireCannon(): void {
    if (!this.running || this.cannonCd > 0) return;
    if (this.arenaMods.disableCannon) {
      sound.uiClick();
      const lang = store.state.settings.lang;
      spawnFloatingText(
        this,
        this.cameras.main.scrollX + 240,
        112,
        lang === 'vi' ? 'CẤM PHÁO TUẦN NÀY!' : 'CANNON DISABLED!',
        '#d6a6ff',
        8,
      );
      return;
    }
    this.cannonCd = CANNON_COOLDOWN_SEC;
    const lang = store.state.settings.lang;
    const levels = store.state.ownedCats.map((id) => store.state.cats[id]?.level ?? 1);
    const avgLv = levels.length ? levels.reduce((a, b) => a + b, 0) / levels.length : 1;
    const dmg = calculateCannonDamage(avgLv, this.workerLv);

    sound.cannonSplash();
    this.shake(4.2, 280);
    spawnFloatingText(this, ALLY_BASE_X + 70, GROUND_Y - 52, t(lang, 'cannonFire'), '#9ef2ff', 9, 16, 950);

    const wave = this.add
      .image(ALLY_BASE_X + 26, GROUND_Y - 16, 'sardine_cannon')
      .setScale(1.45)
      .setDepth(45);

    const hitSet = new Set<EnemyUnit>();
    this.tweens.add({
      targets: wave,
      x: ENEMY_BASE_X - 10,
      duration: 680,
      ease: 'Quad.In',
      onUpdate: () => {
        if (Math.random() < 0.55) {
          spawnParticleBurst(this, wave.x - 16, GROUND_Y - 8, 3, 2, 0xd8f8ff, 22, 42);
        }
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const en = this.enemies[i];
          if (hitSet.has(en)) continue;
          if (Math.abs(en.x - wave.x) <= 28) {
            hitSet.add(en);
            const effDmg = applyEnemyArmor(dmg, (en.def.armor ?? 0) * 0.5);
            const effKb = applyKnockbackResist(38, en.def.knockbackResist, Boolean(en.def.isBoss));
            en.hp -= effDmg;
            en.hurtT = 0.25;
            en.x = Math.min(ENEMY_BASE_X - 18, en.x + effKb);
            en.sprite.setTintFill(0xe8fbff);
            this.time.delayedCall(90, () => en.sprite.active && en.sprite.clearTint());
            spawnFloatingText(this, en.x, GROUND_Y - 34, `SPLASH -${effDmg}!`, '#8ef2ff', 8);
            if (en.hp <= 0) this.killEnemy(i);
          }
        }
      },
      onComplete: () => {
        spawnParticleBurst(this, wave.x, GROUND_Y - 14, 3, 10, 0xccf7ff, 38, 46);
        wave.destroy();
      },
    });
  }

  private spawnEnemy(id: EnemyId, customX?: number, hpScale = 1, atkScale = 1): void {
    const def = ENEMIES[id];
    const sx = customX ?? ENEMY_BASE_X - 24;
    const sc = def.scale ?? 1.02;
    const wantSheet = def.sheet ?? 'enemies_sheet';
    const sheetKey = this.textures.exists(wantSheet) ? wantSheet : 'enemies_sheet';
    const maxHp = Math.round(def.hp * hpScale * this.arenaMods.enemyHpMult);
    const atk = Math.round(def.atk * atkScale * this.arenaMods.enemyAtkMult);
    const shadow = this.add.ellipse(sx, GROUND_Y + 3, 22 * sc, 6 * sc, 0x160f1c, 0.42).setDepth(15);
    const sprite = this.add
      .image(sx, GROUND_Y + 2, sheetKey, def.rowIndex * 4)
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
      hp: maxHp,
      maxHp,
      atk,
      atkCd: 0.4,
      hurtT: 0,
      attackPoseT: 0,
      animT: Math.random() * 2,
      attackCount: 0,
    });

    if (def.isBoss) {
      const lang = store.state.settings.lang;
      const bossName = (lang === 'vi' ? def.nameVi : def.name).toUpperCase();
      this.bossBarLabel.setText(sanitizePixelText(`★ BOSS: ${bossName}`));
      this.trackedBossId = def.id;
      this.bossBarBox.setVisible(true);
      sound.setBossPhase(true);
      if (def.id === 'magma_tortoise') sound.fireSlam();
      else if (def.id === 'yeti_penguin') sound.frostGale();
      else if (def.id === 'kraken_chef') sound.koiSplash();
      else if (def.id === 'celestial_dragon') sound.comboChime(8, true);
      else sound.crowCaw();
      this.shake(3.2, 220);
      const banterChapter = this.resolveBossBanterChapter(def.id);
      if (!this.endlessMode && BOSS_BANTER_BY_CHAPTER[banterChapter]) {
        this.showBossBanterPopup(banterChapter);
      } else {
        spawnFloatingText(this, sx - 24, GROUND_Y - 52, `★ ${bossName}!`, '#ffd54a', 10, 18, 1300);
      }
      if (this.arenaMods.doubleBoss && !this.doubleBossTriggered && !this.bossRushMode && !this.endlessMode) {
        this.doubleBossTriggered = true;
        this.time.delayedCall(650, () => {
          if (!this.running) return;
          this.spawnEnemy(def.id, Math.min(ENEMY_BASE_X - 18, sx + 28), hpScale * 0.65, atkScale * 0.85);
          const l = store.state.settings.lang;
          spawnFloatingText(this, ENEMY_BASE_X - 60, GROUND_Y - 62, l === 'vi' ? 'SONG TRÙM!' : 'DOUBLE BOSS!', '#ff8080', 9);
        });
      }
    }
  }

  private resolveBossBanterChapter(bossId: EnemyId): number {
    switch (bossId) {
      case 'baron_crow':
        return 1;
      case 'king_slime':
        return 2;
      case 'admiral_crab':
        return 3;
      case 'ronin_raccoon':
        return 4;
      case 'emperor_seagull':
        return 5;
      case 'magma_tortoise':
        return 6;
      case 'yeti_penguin':
        return 7;
      case 'astral_owl':
        return 8;
      case 'kraken_chef':
        return 9;
      case 'celestial_dragon':
        return 10;
      default:
        return this.stage.chapter;
    }
  }

  private showBossBanterPopup(chapter: number): void {
    const lang = store.state.settings.lang;
    const entry = BOSS_BANTER_BY_CHAPTER[chapter];
    if (!entry) return;

    if (this.activeBanterPopup?.active) {
      this.activeBanterPopup.destroy(true);
    }

    const sheetKey =
      entry.portraitSheet === 'boss_portraits_3' && this.textures.exists('boss_portraits_3')
        ? 'boss_portraits_3'
        : entry.portraitSheet === 'boss_portraits_2' && this.textures.exists('boss_portraits_2')
          ? 'boss_portraits_2'
          : entry.portraitSheet === 'boss_portraits' && this.textures.exists('boss_portraits')
            ? 'boss_portraits'
            : 'portraits_sheet';

    const popup = this.add.container(240, 84).setScrollFactor(0).setDepth(140);
    this.activeBanterPopup = popup;
    const frame = makeNineSlicePanel(this, -166, -31, 332, 68, 0);
    const portMat = makeNineSlicePanel(this, -158, -23, 48, 48, 1);
    const port = this.add.image(-134, 1, sheetKey, entry.portraitFrame).setScale(0.86);
    this.tweens.add({ targets: port, scale: 1, duration: 180, ease: 'Back.Out' });
    const spk = makePixelText(this, -104, -22, lang === 'vi' ? entry.speakerVi : entry.speakerEn, {
      font: 'pixel_sm_outline',
      size: 13,
      color: entry.color,
      letterSpacing: 0,
    });
    const txt = makePixelText(this, -104, -8, lang === 'vi' ? entry.lineVi : entry.lineEn, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      maxWidth: 256,
      lineSpacing: 0,
      letterSpacing: 0,
    });
    popup.add([frame, portMat, port, spk, txt]);

    this.time.delayedCall(this.bossRushMode ? 2400 : 3400, () => {
      if (!popup.active) return;
      this.tweens.add({
        targets: popup,
        alpha: 0,
        y: 66,
        duration: 240,
        onComplete: () => {
          if (this.activeBanterPopup === popup) this.activeBanterPopup = undefined;
          popup.destroy(true);
        },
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
        const effDmg = applyEnemyArmor(roll.amount, en.def.armor);
        const effKb = applyKnockbackResist(roll.knockbackPx, en.def.knockbackResist, Boolean(en.def.isBoss));
        en.hp -= effDmg;
        en.hurtT = 0.16;
        en.x = Math.min(ENEMY_BASE_X - 18, en.x + effKb);
        en.sprite.setTintFill(0xfff7e6);
        this.time.delayedCall(75, () => en.sprite.active && en.sprite.clearTint());
        if ((en.def.armor ?? 0) > 0 && effDmg < roll.amount) {
          spawnParticleBurst(this, en.x - 6, GROUND_Y - 14, 7, 2, 0xffc86b, 14, 24);
        }

        spawnFloatingText(
          this,
          en.x,
          GROUND_Y - (en.def.isBoss ? 36 : 24),
          roll.isCrit ? `CRIT -${effDmg}!` : `-${effDmg}`,
          roll.isCrit ? '#ffd54a' : (en.def.armor ?? 0) > 0 ? '#ffd8a8' : '#fff5e6',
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
        }
        if (!isSpecial && !unit.isHero) {
          break; // single target for normal units even on killing blow
        }
      }
    }

    // Hit Enemy Watchtower if close enough (skipped in Endless & Boss Rush modes)
    if (!this.endlessMode && !this.bossRushMode && ENEMY_BASE_X - unit.x <= reach + 24 && dir > 0) {
      const roll = calculateAttackDamage(unit.atk, unit.crit, isSpecial);
      const bossStillPending = Boolean(this.stage.bossId) && !this.bossDefeated;
      const bossStillAlive = this.enemies.some((e) => e.def.isBoss);
      const lockedByBoss = bossStillPending || bossStillAlive;
      const nextHp = Math.max(lockedByBoss ? 1 : 0, this.enemyBaseHp - roll.amount);
      const dealt = this.enemyBaseHp - nextHp;
      this.enemyBaseHp = nextHp;
      // If an aggressive squad reaches 25% base HP before the boss timer, summon the boss early!
      if (bossStillPending && !bossStillAlive && this.enemyBaseHp <= this.enemyBaseMaxHp * 0.25) {
        const pendingBoss = this.spawns.find((s) => !s.spawned && s.enemyId === this.stage.bossId);
        if (pendingBoss) {
          pendingBoss.spawned = true;
          this.spawnEnemy(pendingBoss.enemyId, undefined, pendingBoss.hpScale ?? 1, pendingBoss.atkScale ?? 1);
        }
      }
      this.enemyBaseImg.setTintFill(0xfff4d8);
      this.time.delayedCall(70, () => this.enemyBaseImg.active && this.enemyBaseImg.clearTint());
      if (dealt > 0) {
        spawnFloatingText(this, ENEMY_BASE_X - 8, GROUND_Y - 42, `-${dealt}`, '#ffb085', 8);
      } else if (lockedByBoss && this.bossGateHintCd <= 0) {
        this.bossGateHintCd = 1.6;
        const lang = store.state.settings.lang;
        spawnFloatingText(
          this,
          ENEMY_BASE_X - 24,
          GROUND_Y - 50,
          lang === 'vi' ? 'HẠ TRÙM TRƯỚC!' : 'DEFEAT BOSS FIRST!',
          '#ffd54a',
          7,
        );
      }
      sound.swordSlash(roll.isCrit);
      this.shake(1.8, 90);
      this.redrawBaseHp();
      hitAny = true;
      if (this.enemyBaseHp <= 0 && !lockedByBoss) {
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
    const coinDrop = Math.round(en.def.rewardCoins * fortunaBonus * this.passiveBonuses.coinMult);
    this.coinsCollectedInBattle += coinDrop;
    this.energy = Math.min(calculateMaxEnergy(this.workerLv), this.energy + en.def.rewardEnergy);
    store.addEnemiesDefeated(1);

    const otherBossAlive = this.enemies.some((other, j) => j !== idx && other.def.isBoss);
    if (en.def.isBoss) {
      store.recordDefeatedBoss(en.def.id);
      if (!otherBossAlive) {
        this.bossDefeated = true;
        this.defeatedBossId = en.def.id;
        this.bossBarBox.setVisible(false);
        this.trackedBossId = null;
        sound.setBossPhase(false);
      }
      this.shake(4, 280);
      spawnParticleBurst(this, en.x, GROUND_Y - 18, 5, 14, 0xffe45e, 46, 45);
    } else {
      spawnParticleBurst(this, en.x, GROUND_Y - 12, 5, 4, 0xffe45e, 26, 40);
    }
    const deadX = en.x;
    const splitId = en.def.splitsInto;
    const splitCnt = en.def.splitCount ?? 2;
    spawnFloatingText(this, en.x, GROUND_Y - 30, `+${coinDrop}g`, '#ffd54a', 7);
    sound.coin();

    en.sprite.destroy();
    en.shadow.destroy();
    en.hpBar.destroy();
    this.enemies.splice(idx, 1);

    // Boss unique mechanic: King Mudslime splits into bouncy Moss Slimes!
    if (splitId) {
      for (let s = 0; s < splitCnt; s++) {
        this.spawnEnemy(splitId, Phaser.Math.Clamp(deadX + (s === 0 ? -14 : 14), ALLY_BASE_X + 40, ENEMY_BASE_X - 24));
      }
      spawnFloatingText(this, deadX, GROUND_Y - 42, 'SPLIT!!', '#8ef59c', 8);
    }

    // 10-Boss Rush progression & between-boss Sardine Snack heal!
    if (
      this.bossRushMode &&
      this.rushState &&
      !this.rushState.finished &&
      en.def.isBoss &&
      en.def.id === this.activeRushBossId
    ) {
      this.activeRushBossId = undefined;
      const res = advanceBossRush(this.rushState);
      if (res.completed) {
        this.time.delayedCall(450, () => {
          if (this.running) this.finishBattle(true);
        });
      } else if (res.snackHeal) {
        this.allyBaseHp = Math.min(
          this.allyBaseMaxHp,
          Math.round(this.allyBaseHp + this.allyBaseMaxHp * SNACK_WAGON_HEAL_PCT),
        );
        this.redrawBaseHp();
        const hero = this.allies.find((a) => a.isHero);
        if (hero) {
          hero.hp = Math.min(hero.maxHp, Math.round(hero.hp + hero.maxHp * SNACK_HERO_HEAL_PCT));
        }
        this.energy = Math.min(calculateMaxEnergy(this.workerLv), this.energy + SNACK_ENERGY_BONUS);
        sound.comboChime(this.rushState.clearedCount, true);
        this.rushIntermission = true;
        const lang = store.state.settings.lang;
        spawnFloatingText(
          this,
          this.cameras.main.scrollX + 240,
          82,
          t(lang, 'bossRushSnack'),
          '#9ef5a8',
          9,
          20,
          1500,
        );
        const nextNum = Math.min(this.rushState.currentIndex + 1, this.rushState.totalBosses);
        spawnFloatingText(
          this,
          this.cameras.main.scrollX + 240,
          104,
          lang === 'vi' ? `TẬP HỢP • TRÙM ${nextNum}/${this.rushState.totalBosses}` : `REGROUP • BOSS ${nextNum}/${this.rushState.totalBosses}`,
          '#ffe77a',
          8,
          14,
          1300,
        );
        this.time.delayedCall(1350, () => {
          if (this.running && this.bossRushMode && this.rushState && !this.rushState.finished) {
            this.spawnCurrentRushBoss(true);
          }
        });
      }
    }
  }

  private shake(intensity: number, ms: number): void {
    if (!store.state.settings.screenShake) return;
    this.cameras.main.shake(ms, intensity / 480);
  }

  private finishBattle(won: boolean): void {
    if (!this.running) return;
    this.running = false;
    this.syncTouchPadsVisibility();
    sound.setBossPhase(false);

    const lang = store.state.settings.lang;
    const bentoCoinMult = store.state.activeBento?.coinMult ?? 1;
    const bondCoinMult = this.bondBonuses.coinMult * this.passiveBonuses.coinMult;
    let totalReward = Math.round(this.coinsCollectedInBattle * bentoCoinMult * this.bondBonuses.coinMult);
    const shouldConsumeBento =
      won || this.endlessMode || (this.bossRushMode && (this.rushState?.clearedCount ?? 0) > 0);
    if (shouldConsumeBento) {
      store.consumeBattleBento();
    }
    let firstClear = false;
    let rushXpReward = 0;
    let rushCompleted = false;
    if (this.bossRushMode && this.rushState) {
      this.rushState.finished = true;
      rushCompleted = won && this.rushState.clearedCount >= this.rushState.totalBosses;
      const rushRewards = computeBossRushRewards(this.rushState.clearedCount, rushCompleted, this.rushState.tier);
      rushXpReward = rushRewards.xp;
      totalReward += Math.round(rushRewards.coins * bondCoinMult);
      if (rushCompleted || this.rushState.clearedCount > 0) sound.victory();
      else sound.defeat();
      store.recordBossRushResult(
        this.rushState.clearedCount,
        this.rushState.elapsedSec,
        rushCompleted && this.rushState.tier === 'full',
        totalReward,
        rushXpReward,
      );
    } else if (this.endlessMode) {
      sound.victory();
      const waveBonus = Math.round(computeEndlessCoins(this.endlessWave) * bondCoinMult);
      totalReward += waveBonus;
      firstClear = store.recordEndlessResult(this.endlessWave, totalReward);
    } else if (won) {
      sound.victory();
      const already = store.state.clearedStages.includes(this.stage.id);
      const clearBonus = Math.round((this.stage.rewardCoins + (already ? 0 : this.stage.firstClearBonus)) * bondCoinMult);
      totalReward += clearBonus;
      firstClear = store.recordBattleVictory(this.stage.id, totalReward, this.bossDefeated, this.defeatedBossId);
      if (this.weeklyWeekKey) {
        const rawScore = Math.max(180, Math.round(520 + Math.max(0, 120 - this.elapsed) * 3));
        const wkRes = store.recordWeeklyArenaRun(this.weeklyWeekKey, rawScore);
        totalReward += wkRes.rewardCoins;
      }
    } else {
      sound.defeat();
      if (this.coinsCollectedInBattle > 0) store.addCoins(this.coinsCollectedInBattle);
    }

    const box = this.add.container(240, 128).setScrollFactor(0).setDepth(500);
    box.add(makeNineSlicePanel(this, -124, -58, 248, 116, 2));

    const headline =
      this.bossRushMode && this.rushState
        ? rushCompleted
          ? lang === 'vi'
            ? '★ THẮNG ĐẠI CHIẾN TRÙM! ★'
            : '★ BOSS RUSH CLEAR! ★'
          : `${t(lang, 'bossRushBtn')} ${this.rushState.clearedCount}/${this.rushState.totalBosses}`
        : this.endlessMode
          ? `${t(lang, 'wave')} ${this.endlessWave}!`
          : won
            ? `★ ${t(lang, 'victory')} ★`
            : t(lang, 'defeat');
    box.add(
      makePixelText(this, 0, -35, headline, {
        font: 'pixel_lg_outline',
        size: 16,
        color: won || this.endlessMode || (this.bossRushMode && (this.rushState?.clearedCount ?? 0) > 0) ? '#ffe77a' : '#ff9b9b',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    const subLabel =
      this.bossRushMode && this.rushState
        ? `${lang === 'vi' ? 'TRÙM' : 'BOSSES'}: ${this.rushState.clearedCount}/${this.rushState.totalBosses} • ${formatRushTime(this.rushState.elapsedSec)}`
        : this.endlessMode
          ? `${t(lang, 'endlessMode')} • ${t(lang, 'bestWave')}: ${store.state.stats.bestEndlessWave}`
          : lang === 'vi'
            ? this.stage.nameVi
            : this.stage.name;
    box.add(
      makePixelText(this, 0, -10, subLabel, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#fff4dc',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    const tagTxt = this.endlessMode ? (firstClear ? ' (NEW BEST!)' : '') : firstClear ? ` (${t(lang, 'firstClear')})` : '';
    const rewardLabel =
      this.bossRushMode && rushXpReward > 0
        ? `+${totalReward}g • +${rushXpReward} XP`
        : `+${totalReward}g${tagTxt}`;
    box.add(
      makePixelText(this, 0, 8, rewardLabel, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd54a',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    const hasNext = !this.endlessMode && !this.bossRushMode && won && this.stageIdx < STAGES.length - 1;
    const chapterStoryMap: Record<string, { mode: string; labelEn: string; labelVi: string; fill: number; border: number }> = {
      ch1_3: { mode: 'ch1_win', labelEn: 'STORY ▶', labelVi: 'TRUYỆN ▶', fill: 0x8f6624, border: 0xf5c242 },
      ch2_3: { mode: 'ch2', labelEn: 'STORY ▶', labelVi: 'TRUYỆN ▶', fill: 0x3f6b47, border: 0xaef0a8 },
      ch3_3: { mode: 'ch3', labelEn: 'STORY ▶', labelVi: 'TRUYỆN ▶', fill: 0x2e647a, border: 0x9ceeff },
      ch4_3: { mode: 'ch4', labelEn: 'STORY ▶', labelVi: 'TRUYỆN ▶', fill: 0x854368, border: 0xffcce2 },
      ch5_3: { mode: 'ending', labelEn: 'FEAST ▶', labelVi: 'ĐẠI TIỆC ▶', fill: 0x8f6624, border: 0xf5c242 },
      ch6_3: { mode: 'ch6', labelEn: 'STORY ▶', labelVi: 'TRUYỆN ▶', fill: 0x8c3a28, border: 0xffa64d },
      ch7_3: { mode: 'ch7', labelEn: 'STORY ▶', labelVi: 'TRUYỆN ▶', fill: 0x2a5670, border: 0x8ce8ff },
      ch8_3: { mode: 'ch8', labelEn: 'STORY ▶', labelVi: 'TRUYỆN ▶', fill: 0x4b3882, border: 0xd6b8ff },
      ch9_3: { mode: 'ch9', labelEn: 'STORY ▶', labelVi: 'TRUYỆN ▶', fill: 0x1f6e66, border: 0x8efae8 },
      ch10_3: { mode: 'ch10', labelEn: 'CH.10 STORY ▶', labelVi: 'TRUYỆN CH.10 ▶', fill: 0x7d4c30, border: 0xffe082 },
    };
    const storyInfo = !this.endlessMode && !this.bossRushMode && won ? chapterStoryMap[this.stage.id] : undefined;

    if (storyInfo && hasNext) {
      box.add(
        makeWoodButton(this, {
          x: -76,
          y: 36,
          w: 64,
          h: 20,
          label: t(lang, 'garden'),
          fontSize: 6,
          fillHex: 0x3f6b47,
          onClick: () => transitionToScene(this, 'GardenScene', {}, 'bayer'),
        }),
      );
      box.add(
        makeWoodButton(this, {
          x: -2,
          y: 36,
          w: 72,
          h: 20,
          label: lang === 'vi' ? storyInfo.labelVi : storyInfo.labelEn,
          fontSize: 6,
          fillHex: storyInfo.fill,
          borderHex: storyInfo.border,
          onClick: () => transitionToScene(this, 'StoryScene', { mode: storyInfo.mode, nextScene: 'GardenScene' }, 'iris'),
        }),
      );
      box.add(
        makeWoodButton(this, {
          x: 74,
          y: 36,
          w: 68,
          h: 20,
          label: lang === 'vi' ? 'ẢI SAU ▶' : 'NEXT ▶',
          fontSize: 6,
          fillHex: 0x8f6624,
          borderHex: 0xf5c242,
          onClick: () => this.scene.restart({ stageIdx: this.stageIdx + 1, endless: false }),
        }),
      );
    } else {
      box.add(
        makeWoodButton(this, {
          x: hasNext || storyInfo ? -64 : -50,
          y: 36,
          w: 84,
          h: 20,
          label: t(lang, 'garden'),
          fontSize: 6,
          fillHex: 0x3f6b47,
          onClick: () => transitionToScene(this, 'GardenScene', {}, 'bayer'),
        }),
      );
      if (storyInfo) {
        box.add(
          makeWoodButton(this, {
            x: 42,
            y: 36,
            w: 118,
            h: 20,
            label: lang === 'vi' ? storyInfo.labelVi : storyInfo.labelEn,
            fontSize: 6,
            fillHex: storyInfo.fill,
            borderHex: storyInfo.border,
            onClick: () => transitionToScene(this, 'StoryScene', { mode: storyInfo.mode, nextScene: 'GardenScene' }, 'iris'),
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
            onClick: () => this.scene.restart({ stageIdx: this.stageIdx + 1, endless: false }),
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
            onClick: () =>
              this.scene.restart({
                stageIdx: this.stageIdx,
                endless: this.endlessMode,
                bossRush: this.bossRushMode,
                rushTier: this.rushTier,
                weeklyWeekKey: this.weeklyWeekKey ?? undefined,
              }),
          }),
        );
      }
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
    const birdCol =
      this.activeBiomeChapter === 7
        ? 0xb4e0f5
        : this.activeBiomeChapter === 8
          ? 0xd9c2ff
          : this.activeBiomeChapter === 9
            ? 0x165a6e
            : this.activeBiomeChapter === 10
              ? 0x6e4347
              : 0x3a2034;
    const birdAlpha =
      this.activeBiomeChapter === 9 ? 0.36 : this.activeBiomeChapter === 7 || this.activeBiomeChapter === 8 ? 0.65 : 0.85;
    this.birdGfx.fillStyle(birdCol, birdAlpha);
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
      const swayVx = em.sway > 0 ? Math.sin(tSec * 2.4 + em.phase) * em.sway : 0;
      em.img.x += (em.vx + swayVx) * dt;
      em.img.y += em.vy * dt;
      if (em.img.x < -8) em.img.x = 488;
      if (em.img.x > 492) em.img.x = -4;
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
    this.specialTxt.setText(sanitizePixelText(this.specialCd > 0 ? `${this.specialCd.toFixed(0)}s` : 'DASH'));

    this.cannonCd = Math.max(0, this.cannonCd - dt);
    this.bossGateHintCd = Math.max(0, this.bossGateHintCd - dt);
    const langNow = store.state.settings.lang;
    this.cannonTxt.setText(
      sanitizePixelText(
        this.arenaMods.disableCannon
          ? langNow === 'vi'
            ? 'KHÓA PHÁO'
            : 'NO CANNON'
          : this.cannonCd > 0
            ? `${Math.ceil(this.cannonCd)}s`
            : `${t(langNow, 'cannonBtn')} [C]`,
      ),
    );

    for (const k of Object.keys(this.cardCooldowns)) {
      this.cardCooldowns[k] = Math.max(0, this.cardCooldowns[k] - dt);
    }

    if (this.bossRushMode && this.rushState && !this.rushState.finished) {
      this.rushState.elapsedSec += dt;
      const secFloor = Math.floor(this.rushState.elapsedSec);
      if (secFloor !== this.lastRushBannerSec) {
        this.lastRushBannerSec = secFloor;
        const shownIdx = Math.min(this.rushState.currentIndex + 1, this.rushState.totalBosses);
        this.waveBannerTxt.setText(
          sanitizePixelText(
            `${t(langNow, 'bossRushBtn')} ${shownIdx}/${this.rushState.totalBosses} • ${formatRushTime(this.rushState.elapsedSec)}`,
          ),
        );
      }
    }

    // Wave spawner (+ continuous Endless Survival wave escalation!)
    for (const sp of this.spawns) {
      if (!sp.spawned && this.elapsed >= sp.atSec) {
        sp.spawned = true;
        this.spawnEnemy(sp.enemyId, undefined, sp.hpScale ?? 1, sp.atkScale ?? 1);
      }
    }
    if (this.endlessMode) {
      this.endlessNextWaveT -= dt;
      const allSpawned = this.spawns.every((s) => s.spawned);
      if (this.endlessNextWaveT <= 0 || (allSpawned && this.enemies.length === 0)) {
        this.endlessWave++;
        const nextBiome = (Math.floor((this.endlessWave - 1) / 3) % CHAPTERS.length) + 1;
        if (nextBiome !== this.activeBiomeChapter) {
          this.applyBiomeParallax(nextBiome, true);
          this.cameras.main.flash(180, 255, 240, 210, false);
        }
        this.queueEndlessWave(this.endlessWave, 0.8);
        this.waveBannerTxt.setText(
          sanitizePixelText(
            `${t(langNow, 'wave')} ${this.endlessWave} • ${t(langNow, 'best')} ${Math.max(this.endlessWave, store.state.stats.bestEndlessWave)}`,
          ),
        );
        sound.levelUp();
        spawnFloatingText(this, this.cameras.main.scrollX + 240, 88, `${t(langNow, 'wave')} ${this.endlessWave}!`, '#ffe77a', 12, 20, 1200);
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

    // Auto-deploy companion cat from active 6-slot deck softly when Auto-Battle is ON
    const autoOn = store.state.settings.autoBattle;
    if (autoOn && this.allies.length < 7) {
      for (const bid of this.battleDeck) {
        const def = CAT_BREED_MAP[bid];
        if (this.energy >= def.deployCost + 10 && (this.cardCooldowns[bid] ?? 0) <= 0) {
          this.tryDeployCat(bid);
          break;
        }
      }
    }

    const anyKbMove =
      this.cursors.left.isDown ||
      this.keys.A.isDown ||
      this.cursors.right.isDown ||
      this.keys.D.isDown;
    if (anyKbMove) {
      this.lastInputWasKeyboard = true;
      this.syncTouchPadsVisibility();
    }

    // Update allies
    for (const a of this.allies) {
      a.chillT = Math.max(0, a.chillT - dt);
      const isChilled = a.chillT > 0;
      const atkRateMult = isChilled ? 1 - Math.min(0.4, a.chillSlow * 0.5) : 1;
      a.atkCd = Math.max(0, a.atkCd - dt * atkRateMult);
      a.attackPoseT = Math.max(0, a.attackPoseT - dt);
      a.animT += dt;

      if (!a.rig.container.getData('__flashing')) {
        if (isChilled) {
          a.rig.body.setTint(0x9ceeff);
        } else if (a.wasChilled) {
          const baseTint = CAT_BREED_MAP[a.breedId]?.tint;
          if (baseTint !== undefined) a.rig.body.setTint(baseTint);
          else a.rig.body.clearTint();
        }
      }
      a.wasChilled = isChilled;
      const moveSpd = applyChillSpeed(a.speed, a.chillT, a.chillSlow);

      let moving = false;
      const nearestEnemy = this.findNearestEnemy(a.x);
      const distToEnemy = nearestEnemy ? Math.abs(nearestEnemy.x - a.x) : 9999;
      const distToTower = ENEMY_BASE_X - a.x;

      if (a.isHero && !autoOn) {
        const kbLeft = this.cursors.left.isDown || this.keys.A.isDown;
        const kbRight = this.cursors.right.isDown || this.keys.D.isDown;
        if (kbLeft || kbRight) {
          this.lastInputWasKeyboard = true;
          this.syncTouchPadsVisibility();
        }
        const stick = mobileBridge.isLandscapeClusterActive() ? mobileBridge.getStick() : null;
        const left = kbLeft || this.touchMoveLeft || Boolean(stick?.active && stick.dx < -0.35);
        const right = kbRight || this.touchMoveRight || Boolean(stick?.active && stick.dx > 0.35);
        if (left) {
          a.x -= moveSpd * dt;
          a.facingRight = false;
          moving = true;
        } else if (right) {
          a.x += moveSpd * dt;
          a.facingRight = true;
          moving = true;
        }
      } else {
        const canAttackTower = !this.endlessMode && !this.bossRushMode;
        if (nearestEnemy) {
          // Turn toward & engage nearest enemy on EITHER side so allies never swing at empty air!
          const toRight = nearestEnemy.x >= a.x;
          a.facingRight = toRight;
          if (canAttackTower && distToTower - 18 < distToEnemy && distToTower - 18 <= a.range) {
            a.facingRight = true;
            if (a.atkCd <= 0) {
              a.atkCd = a.interval;
              a.attackPoseT = 0.2;
              a.rig.squash(1.2, 0.84);
              this.performAllyStrike(a, false);
            }
          } else if (distToEnemy > a.range) {
            a.x += (toRight ? 1 : -1) * moveSpd * dt;
            moving = true;
          } else if (a.atkCd <= 0) {
            a.atkCd = a.interval;
            a.attackPoseT = 0.2;
            a.rig.squash(1.2, 0.84);
            const castSpec = a.isHero && this.specialCd <= 0 && distToEnemy < 56;
            this.performAllyStrike(a, castSpec);
            if (castSpec) this.specialCd = 5.0;
          }
        } else if (canAttackTower) {
          a.facingRight = true;
          if (distToTower - 18 > a.range) {
            a.x += moveSpd * dt;
            moving = true;
          } else if (a.atkCd <= 0) {
            a.atkCd = a.interval;
            a.attackPoseT = 0.2;
            a.rig.squash(1.2, 0.84);
            this.performAllyStrike(a, false);
          }
        } else {
          // In Endless / Boss Rush (invincible tower), hold a clean rallying point instead of marching to x=626.
          a.facingRight = true;
          if (!this.rushIntermission) {
            const rallyX = a.isHero ? ALLY_BASE_X + 112 : ALLY_BASE_X + 148;
            if (a.x < rallyX - 4) {
              a.x += moveSpd * dt;
              moving = true;
            }
          }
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
            en.attackPoseT = 0.24;
            en.attackCount += 1;
            this.executeEnemyAttack(en, targetAlly);
          }
        } else if (distBase <= en.def.attackRange + 24) {
          if (en.atkCd <= 0) {
            en.atkCd = en.def.attackInterval;
            en.attackPoseT = 0.22;
            this.allyBaseHp = Math.max(0, this.allyBaseHp - en.atk);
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
      if (this.trackedBossId !== bossUnit.def.id) {
        this.trackedBossId = bossUnit.def.id;
        const bName = (langNow === 'vi' ? bossUnit.def.nameVi : bossUnit.def.name).toUpperCase();
        this.bossBarLabel.setText(sanitizePixelText(`★ BOSS: ${bName}`));
      }
      this.bossBarBox.setVisible(true);
      this.bossBarFill.width = Math.round(232 * Math.max(0, bossUnit.hp / bossUnit.maxHp));
    } else if (this.bossBarBox.visible) {
      this.bossBarBox.setVisible(false);
      this.trackedBossId = null;
    }

    // Smooth camera tracking frontline / Hero Mochi
    const hero = this.allies.find((a) => a.isHero);
    const focusX = hero ? hero.x + 85 : 240;
    const targetScroll = Phaser.Math.Clamp(focusX - 240, 0, WORLD_W - 480);
    this.cameras.main.scrollX = Phaser.Math.Linear(this.cameras.main.scrollX, targetScroll, Math.min(1, dt * 4.5));

    // Update energy bar & deploy card cooldown masks
    this.energyTxt.setText(sanitizePixelText(`⚡ ${Math.floor(this.energy)}/${maxE}`));
    this.energyBarGfx.clear();
    this.energyBarGfx.fillStyle(0x1c1420, 1);
    this.energyBarGfx.fillRect(12, 232, 74, 5);
    this.energyBarGfx.fillStyle(0x52c8e8, 1);
    this.energyBarGfx.fillRect(13, 233, Math.round(72 * (this.energy / maxE)), 3);

    for (const c of this.cardOverlays) {
      c.g.clear();
      const def = CAT_BREED_MAP[c.breedId];
      const cd = this.cardCooldowns[c.breedId] ?? 0;
      const effCardCost = this.getEffectiveDeployCost(def.deployCost);
      if (cd > 0) {
        const h = Math.round(c.h * (cd / def.cooldownSec));
        c.g.fillStyle(0x120c16, 0.68);
        c.g.fillRect(c.x, c.y + (c.h - h), c.w, h);
      } else if (this.energy < effCardCost) {
        c.g.fillStyle(0x120c16, 0.48);
        c.g.fillRect(c.x, c.y, c.w, c.h);
      }
    }

    this.mobileSyncT -= dt;
    if (this.mobileSyncT <= 0) {
      this.mobileSyncT = 0.12;
      this.pushBattleMobileSnapshot();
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
      if (d >= -18 && d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  private executeEnemyAttack(en: EnemyUnit, targetAlly: AllyUnit): void {
    // Boss signature #1: Pyroclast (Ch.6-3) Fire Slam fiery AoE wave every 3rd attack!
    if (en.def.id === 'magma_tortoise' && en.attackCount % 3 === 0) {
      sound.fireSlam();
      this.shake(3.4, 210);
      spawnParticleBurst(this, en.x - 14, GROUND_Y - 6, 7, 12, 0xff9d3b, 48, 38);
      spawnFloatingText(this, en.x - 8, GROUND_Y - 48, 'FIRE SLAM!', '#ffae42', 8);
      const ring = this.add.circle(Math.round(en.x - 14), GROUND_Y - 2, 10, 0xff8c2e, 0.35).setDepth(36);
      ring.setStrokeStyle(2, 0xffe46b, 0.9);
      this.tweens.add({
        targets: ring,
        scaleX: 4.2,
        scaleY: 1.5,
        alpha: 0,
        duration: 320,
        ease: 'Quad.Out',
        onComplete: () => ring.destroy(),
      });
      const victims = this.allies.filter((a) => en.x - a.x >= -14 && en.x - a.x <= 76);
      for (const v of victims) {
        const roll = calculateAttackDamage(Math.round(en.atk * 1.22), 0.08);
        v.hp -= roll.amount;
        v.x = Math.max(ALLY_BASE_X + 18, v.x - 13);
        v.rig.flashWhite(90);
        spawnFloatingText(this, v.x, GROUND_Y - 28, `-${roll.amount}`, '#ff9f66', 7);
        if (v.hp <= 0) this.removeAlly(v);
      }
      return;
    }

    // Boss signature #2: Lord Shiver (Ch.7-3) Fish-Popsicle Frost Gale pushback + chill every 3rd attack!
    if (en.def.id === 'yeti_penguin' && en.attackCount % 3 === 0) {
      sound.frostGale();
      this.shake(3.0, 190);
      spawnParticleBurst(this, en.x - 18, GROUND_Y - 12, 3, 12, 0xb8f4ff, 56, 36);
      spawnFloatingText(this, en.x - 10, GROUND_Y - 50, 'FROST GALE!', '#9ceeff', 8);
      const gale = this.add.circle(Math.round(en.x - 18), GROUND_Y - 12, 9, 0x8ce8ff, 0.32).setDepth(36);
      gale.setStrokeStyle(2, 0xe8fbff, 0.9);
      this.tweens.add({
        targets: gale,
        x: en.x - 74,
        scaleX: 2.8,
        scaleY: 2.2,
        alpha: 0,
        duration: 340,
        ease: 'Quad.Out',
        onComplete: () => gale.destroy(),
      });
      const slow = en.def.chillSlow ?? 0.35;
      const victims = this.allies.filter((a) => en.x - a.x >= -14 && en.x - a.x <= 86);
      for (const v of victims) {
        const roll = calculateAttackDamage(Math.round(en.atk * 1.16), 0.08);
        v.hp -= roll.amount;
        v.x = Math.max(ALLY_BASE_X + 18, v.x - 22);
        v.chillT = Math.max(v.chillT, 2.6);
        v.chillSlow = Math.max(v.chillSlow, slow);
        v.rig.flashWhite(85);
        spawnFloatingText(this, v.x, GROUND_Y - 28, `-${roll.amount}`, '#9ceeff', 7);
        if (v.hp <= 0) this.removeAlly(v);
      }
      return;
    }

    // Ranged chilling snowball projectile for Frost Puffin!
    if (en.def.id === 'frost_puffin') {
      const startX = Math.round(en.x - 10);
      const startY = GROUND_Y - 14;
      const ball = this.add.circle(startX, startY, 3, 0xe8fbff, 1).setStrokeStyle(1, 0x1c1420, 1).setDepth(37);
      const roll = calculateAttackDamage(en.atk, 0.05);
      const slow = en.def.chillSlow ?? 0.25;
      this.tweens.add({
        targets: ball,
        x: targetAlly.x,
        y: GROUND_Y - 12,
        duration: 180,
        ease: 'Sine.Out',
        onComplete: () => {
          ball.destroy();
          if (!this.running || !this.allies.includes(targetAlly)) return;
          targetAlly.hp -= roll.amount;
          targetAlly.x = Math.max(ALLY_BASE_X + 18, targetAlly.x - 4);
          targetAlly.chillT = Math.max(targetAlly.chillT, 2.0);
          targetAlly.chillSlow = Math.max(targetAlly.chillSlow, slow);
          targetAlly.rig.flashWhite(70);
          sound.snowballHit();
          spawnParticleBurst(this, targetAlly.x, GROUND_Y - 14, 7, 4, 0xbef5ff, 18, 22);
          spawnFloatingText(this, targetAlly.x, GROUND_Y - 26, `-${roll.amount}`, '#9ceeff', 6);
          if (targetAlly.hp <= 0) this.removeAlly(targetAlly);
        },
      });
      return;
    }

    // Standard melee hit (applying mild chill if enemy carries chillSlow)
    const roll = calculateAttackDamage(en.atk, 0.05);
    targetAlly.hp -= roll.amount;
    targetAlly.x = Math.max(ALLY_BASE_X + 18, targetAlly.x - (en.def.id === 'glacier_walrus' ? 10 : 6));
    if ((en.def.chillSlow ?? 0) > 0) {
      targetAlly.chillT = Math.max(targetAlly.chillT, 1.6);
      targetAlly.chillSlow = Math.max(targetAlly.chillSlow, en.def.chillSlow!);
    }
    targetAlly.rig.flashWhite(80);
    spawnFloatingText(this, targetAlly.x, GROUND_Y - 26, `-${roll.amount}`, '#ff8a8a', 6);
    if (en.def.id === 'crow' || en.def.id === 'baron_crow') sound.crowCaw();
    if (targetAlly.hp <= 0) {
      this.removeAlly(targetAlly);
    }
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
