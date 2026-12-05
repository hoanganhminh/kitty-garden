import Phaser from 'phaser';
import { FISH_CATALOG, FISHING_SPOTS, RARITY_COLOR, type FishDef, type FishingSpotDef } from '../data/fish.ts';
import { t } from '../data/i18n.ts';
import { sound } from '../audio/SoundEngine.ts';
import { ensureBayerSkyTexture } from '../fx/BayerSky.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { attachFishingWaterPostFX } from '../fx/PixelShaders.ts';
import { playSceneEnterTransition, transitionToScene, type TransitionStyle } from '../fx/PixelTransition.ts';
import { WeatherLayer } from '../fx/WeatherLayer.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { stepBoids, type Boid } from '../systems/boids.ts';
import { createReelState, pickFishForSpot, rollFishWeight, stepReelMiniGame, type ReelState } from '../systems/fishingSim.ts';
import { getFishingLuckBonus, totalBagFishCount } from '../systems/gameState.ts';
import { store } from '../systems/store.ts';
import { bindAchievementToast, createCatRig, drawWoodPanel, makeWoodButton, pixelTextStyle, type CatAvatarRig } from '../ui/PixelUi.ts';

type FishPhase = 'idle' | 'charging' | 'casting' | 'waiting' | 'bite' | 'reeling' | 'caught';

const WATER_Y = 138;
const ROD_TIP_X = 94;
const ROD_TIP_Y = 98;

export class FishingScene extends Phaser.Scene {
  private spot!: FishingSpotDef;
  private phase: FishPhase = 'idle';
  private charge = 0;
  private chargeDir = 1;
  private bobberX = 240;
  private bobberY = WATER_Y + 2;
  private castStartX = ROD_TIP_X;
  private castStartY = ROD_TIP_Y;
  private castTargetX = 260;
  private castT = 0;
  private waitTimer = 0;
  private biteTimer = 0;
  private hookedFish: FishDef | null = null;
  private reelState: ReelState | null = null;
  private holdingAction = false;
  private spaceKey!: Phaser.Input.Keyboard.Key;

  private catRig!: CatAvatarRig;
  private birds: Boid[] = [];
  private fishBoids: { boid: Boid; def: FishDef; sprite: Phaser.GameObjects.Image }[] = [];
  private skyBirdGfx!: Phaser.GameObjects.Graphics;
  private waterGfx!: Phaser.GameObjects.Graphics;
  private kelpGfx!: Phaser.GameObjects.Graphics;
  private lineGfx!: Phaser.GameObjects.Graphics;
  private uiGfx!: Phaser.GameObjects.Graphics;
  private alertTxt!: Phaser.GameObjects.Text;
  private statusTxt!: Phaser.GameObjects.Text;
  private coinTxt!: Phaser.GameObjects.Text;
  private bagTxt!: Phaser.GameObjects.Text;
  private catchCard: Phaser.GameObjects.Container | null = null;
  private petals: { img: Phaser.GameObjects.Image; vx: number; vy: number; phase: number }[] = [];
  private ripples: { x: number; y: number; r: number; maxR: number }[] = [];
  private kelpStalks: { x: number; h: number; phase: number; dark: boolean }[] = [];
  private weatherLayer!: WeatherLayer;
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private uiObjects: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('FishingScene');
  }

  create(data?: { __transStyle?: TransitionStyle }): void {
    this.spot = FISHING_SPOTS.find((sp) => sp.id === store.state.activeFishingSpot) ?? FISHING_SPOTS[0];
    platform.setPresence(`Fishing at ${this.spot.name}`);
    playSceneEnterTransition(this, data?.__transStyle ?? 'bayer', 260);
    sound.playBgm('fishing');

    this.phase = 'idle';
    this.charge = 0;
    this.holdingAction = false;
    this.hookedFish = null;
    this.reelState = null;
    this.catchCard = null;
    this.ripples = [];
    this.petals = [];

    // 4x4 Ordered Bayer-dithered sky (crisp 1x1 native pixel grain matching Ref #3!)
    const skyKey = ensureBayerSkyTexture(this, this.spot.skyPreset, 480, WATER_Y + 6, 1);
    this.add.image(240, (WATER_Y + 6) / 2, skyKey).setDepth(0);

    // Distant horizon hills silhouette
    const hills = this.add.graphics().setDepth(2);
    hills.fillStyle(this.spot.skyPreset === 'day' ? 0x628c96 : this.spot.skyPreset === 'sakura' ? 0x996b8f : 0xb3706e, 0.85);
    hills.fillRect(0, WATER_Y - 12, 480, 14);
    for (let x = 0; x < 480; x += 4) {
      const h = Math.round(Math.max(0, Math.sin(x * 0.018 + 0.8) * 9 + Math.cos(x * 0.043) * 4));
      hills.fillRect(x, WATER_Y - 12 - h, 4, h);
    }

    // Dithered cross-section ocean/pond backdrop texture
    this.buildUnderwaterBackdrop();

    // Boids silhouette birds flying across the sunset sky (Ref #3!)
    this.skyBirdGfx = this.add.graphics().setDepth(5);
    this.birds = Array.from({ length: 16 }, (_, i) => ({
      id: i,
      x: 40 + ((i * 29) % 420),
      y: 36 + (i % 5) * 14,
      vx: 22 + (i % 4) * 5,
      vy: (Math.random() - 0.5) * 6,
      maxSpeed: 34,
      phase: i * 0.7,
    }));

    // Left cozy wooden fishing pier + angler cat wearing actual outfit!
    this.buildPierAndAngler();

    // Dynamic animated waves & underwater fish school (Boids!)
    this.waterGfx = this.add.graphics().setDepth(12);
    this.buildFishSchool();

    // Foreground & midground swaying dark pixel seaweed/kelp (Ref #3 bottom!)
    this.kelpGfx = this.add.graphics().setDepth(24);
    this.kelpStalks = Array.from({ length: 28 }, (_, i) => ({
      x: 8 + i * 17 + ((i * 11) % 7),
      h: 22 + ((i * 19) % 38),
      phase: i * 0.65,
      dark: i % 2 === 0,
    }));

    // Sakura petals or sunset pollen if on sakura spot
    if (this.spot.id === 'sakura' || this.spot.id === 'harbor') {
      const count = this.spot.id === 'sakura' ? 14 : 6;
      for (let i = 0; i < count; i++) {
        const img = this.add
          .image(Math.random() * 480, Math.random() * WATER_Y, 'particles', this.spot.id === 'sakura' ? 4 : 2)
          .setDepth(28)
          .setTint(this.spot.id === 'sakura' ? 0xffc4db : 0xffe9a6)
          .setAlpha(this.spot.id === 'sakura' ? 0.9 : 0.45);
        this.petals.push({ img, vx: 14 + Math.random() * 14, vy: 8 + Math.random() * 10, phase: i });
      }
    }

    this.lineGfx = this.add.graphics().setDepth(30);
    this.uiGfx = this.add.graphics().setDepth(45);
    this.uiObjects = [this.uiGfx];

    this.alertTxt = this.add
      .text(240, WATER_Y - 22, '', pixelTextStyle(13, '#ffe45e', 3))
      .setOrigin(0.5)
      .setDepth(55)
      .setVisible(false);
    this.uiObjects.push(this.alertTxt);

    this.buildHud();
    bindAchievementToast(this, (fn) => store.onAchievement(fn), () => store.state.settings.lang);

    // Dynamic sky weather hitting the water line with surface ripples!
    const wKind = this.spot.id === 'sakura' && store.state.settings.weather === 'clear' ? 'petals' : store.state.settings.weather;
    this.weatherLayer = new WeatherLayer(this, {
      depth: 29,
      maxY: WATER_Y,
      initialWeather: wKind,
      mood: this.spot.skyPreset === 'day' ? 'day' : 'sunset',
      onDropHit: (rx) => {
        if (rx > 86 && this.ripples.length < 18) {
          this.ripples.push({ x: rx, y: WATER_Y + 1, r: 1.5, maxR: 11 + Math.random() * 6 });
        }
      },
    });
    sound.setRainAmbience(wKind === 'drizzle');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => sound.setRainAmbience(false));

    // Separate crisp un-shaded UI camera so FishingWaterPostFX ripples ONLY water & world, NEVER the Reel Bar / HUD!
    const worldSnapshot = this.children.list.filter((obj) => !this.uiObjects.includes(obj));
    this.uiCam = this.cameras.add(0, 0, 480, 270, false, 'fishing_ui');
    this.uiCam.ignore(worldSnapshot);
    this.cameras.main.ignore(this.uiObjects);

    if (store.state.settings.shadersEnabled) {
      attachFishingWaterPostFX(this, WATER_Y / 270);
    }

    this.spaceKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.input.keyboard?.on('keydown-SPACE', () => this.onActionDown());
    this.input.keyboard?.on('keyup-SPACE', () => this.onActionUp());
    this.input.keyboard?.on('keydown-ESC', () => transitionToScene(this, 'GardenScene', {}, 'bayer'));

    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || ptr.y < 28 || this.catchCard) return;
      sound.unlock();
      this.onActionDown();
    });
    this.input.on('pointerup', () => this.onActionUp());

    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      startReelDemo: () => {
        this.bobberX = 278;
        this.bobberY = WATER_Y + 34;
        this.hookedFish = pickFishForSpot(this.spot.id, 0);
        this.reelState = createReelState(this.hookedFish.pullStrength);
        this.phase = 'reeling';
        this.statusTxt.setText(t(store.state.settings.lang, 'reelHoldHint'));
      },
    };
  }

  private buildUnderwaterBackdrop(): void {
    const key = `underwater_${this.spot.id}`;
    if (!this.textures.exists(key)) {
      const h = 270 - WATER_Y;
      const tex = this.textures.createCanvas(key, 480, h);
      if (tex) {
        const ctx = tex.getContext();
        const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
        const cols = this.spot.waterColors.slice(1).map((hex) => [
          (hex >> 16) & 255,
          (hex >> 8) & 255,
          hex & 255,
        ]);
        cols.push([12, 24, 38]); // abyss seabed

        const img = ctx.createImageData(480, h);
        const d = img.data;
        const segs = cols.length - 1;
        for (let y = 0; y < h; y++) {
          const gy = y;
          const tNorm = Math.min(0.9999, y / Math.max(1, h - 1));
          const sc = tNorm * segs;
          const i = Math.floor(sc);
          const frac = sc - i;
          const c0 = cols[i];
          const c1 = cols[Math.min(segs, i + 1)];
          for (let x = 0; x < 480; x++) {
            const gx = x;
            const thr = (BAYER[(gy & 3) * 4 + (gx & 3)] + 0.5) / 16;
            const pk = frac > thr ? c1 : c0;
            const p = (y * 480 + x) * 4;
            d[p] = pk[0];
            d[p + 1] = pk[1];
            d[p + 2] = pk[2];
            d[p + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);

        // Soft diagonal sun shafts underwater
        ctx.fillStyle = 'rgba(235, 255, 245, 0.08)';
        for (let s = 0; s < 5; s++) {
          const sx = 120 + s * 76;
          for (let y = 0; y < 78; y += 2) {
            ctx.fillRect(Math.round(sx + y * 0.35), y, Math.max(4, 22 - Math.floor(y * 0.18)), 2);
          }
        }

        // Rocky seabed ridge along very bottom
        ctx.fillStyle = '#0d1926';
        for (let x = 0; x < 480; x += 4) {
          const rh = 10 + Math.round(Math.sin(x * 0.04) * 5 + Math.cos(x * 0.11) * 3);
          ctx.fillRect(x, h - rh, 4, rh);
        }
        tex.refresh();
      }
    }
    this.add.image(240, WATER_Y + (270 - WATER_Y) / 2, key).setDepth(6);
  }

  private buildPierAndAngler(): void {
    const g = this.add.graphics().setDepth(16);
    // Support pilings plunging underwater
    const posts = [14, 44, 74];
    for (const px of posts) {
      g.fillStyle(0x1c1420, 1);
      g.fillRect(px - 1, 128, 8, 138);
      g.fillStyle(0x472e21, 1);
      g.fillRect(px, 128, 6, 138);
      g.fillStyle(0x28363d, 0.55);
      g.fillRect(px, WATER_Y, 6, 130);
    }
    // Horizontal wooden deck planks
    g.fillStyle(0x1c1420, 1);
    g.fillRect(0, 121, 86, 11);
    g.fillStyle(0x7d4e2d, 1);
    g.fillRect(0, 122, 85, 9);
    g.fillStyle(0xa86f42, 1);
    for (let x = 0; x < 84; x += 12) {
      g.fillRect(x + 1, 123, 10, 4);
      g.fillStyle(0x3a2216, 1);
      g.fillRect(x + 11, 122, 1, 9);
      g.fillStyle(0xa86f42, 1);
    }
    // Tiny cute wooden fish bucket & tackle lantern
    g.fillStyle(0x1c1420, 1);
    g.fillRect(20, 110, 12, 12);
    g.fillStyle(0x9a6b42, 1);
    g.fillRect(21, 111, 10, 10);
    g.fillStyle(0x788496, 1);
    g.fillRect(21, 114, 10, 2);

    // Selected player cat wearing equipped hat!
    const cat = store.state.cats[store.state.selectedCatId] ?? store.state.cats.mochi;
    this.catRig = createCatRig(this, 58, 123, { ...cat, weaponId: 'none' }, 1.15);
    this.catRig.container.setDepth(18);
    this.catRig.setFacing(true);

    // Fishing rod bamboo shaft angled out from cat's paw
    g.lineStyle(2, 0x1c1420, 1);
    g.lineBetween(64, 113, ROD_TIP_X, ROD_TIP_Y);
    g.lineStyle(1, 0xd9a752, 1);
    g.lineBetween(64, 113, ROD_TIP_X, ROD_TIP_Y);
  }

  private buildFishSchool(): void {
    this.fishBoids = [];
    const pool = FISH_CATALOG.filter((f) => f.spots.includes(this.spot.id));
    const list = pool.length > 0 ? pool : FISH_CATALOG;

    for (let i = 0; i < 12; i++) {
      const def = list[i % list.length];
      const yMin = WATER_Y + 18 + def.depthMin * 90;
      const yMax = WATER_Y + 18 + def.depthMax * 92;
      const fx = 120 + ((i * 33) % 330);
      const fy = yMin + Math.random() * Math.max(8, yMax - yMin);
      const dir = i % 2 === 0 ? 1 : -1;
      const spr = this.add.image(fx, fy, 'fish_sheet', def.frame).setDepth(15).setAlpha(0.92);
      if (def.rarity === 'legendary') spr.setScale(1.12);
      else if (def.rarity === 'common') spr.setScale(0.86);

      this.fishBoids.push({
        def,
        sprite: spr,
        boid: {
          id: i,
          x: fx,
          y: fy,
          vx: dir * def.speed * 0.7,
          vy: 0,
          maxSpeed: def.speed,
          phase: i * 0.9,
          tag: def.id,
        },
      });
    }
  }

  private buildHud(): void {
    const lang = store.state.settings.lang;
    const g = this.add.graphics().setDepth(90);
    drawWoodPanel(g, 6, 4, 468, 22, 0x2c1d24, 0x8f5d38, 0.94);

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
    });

    // Spot switcher pills
    FISHING_SPOTS.forEach((sp, idx) => {
      const unlocked = store.state.unlockedSpots.includes(sp.id);
      const active = sp.id === this.spot.id;
      const label = unlocked ? (lang === 'vi' ? sp.nameVi : sp.name) : `🔒 ${sp.unlockCost}g`;
      makeWoodButton(this, {
        x: 122 + idx * 84,
        y: 15,
        w: 80,
        h: 16,
        label,
        fontSize: 5,
        fillHex: active ? 0x2e7588 : unlocked ? 0x45353a : 0x302429,
        borderHex: active ? 0xf5c242 : 0x8a5d3b,
        depth: 95,
        onClick: () => {
          if (active) return;
          if (unlocked) {
            store.setSpot(sp.id);
            this.scene.restart();
          } else if (store.unlockSpot(sp.id, sp.unlockCost)) {
            sound.coin();
            this.scene.restart();
          }
        },
      });
    });

    this.add.image(356, 15, 'icons', 0).setScale(0.7).setDepth(95);
    this.coinTxt = this.add.text(364, 15, `${store.state.coins}g`, pixelTextStyle(7, '#ffd54a', 2)).setOrigin(0, 0.5).setDepth(95);
    this.add.image(420, 15, 'icons', 1).setScale(0.7).setDepth(95);
    this.bagTxt = this.add.text(429, 15, `${totalBagFishCount(store.state)}`, pixelTextStyle(7, '#9ce8f0', 2)).setOrigin(0, 0.5).setDepth(95);

    this.statusTxt = this.add
      .text(240, 258, t(lang, 'castHint'), pixelTextStyle(6, '#fff4d8', 2))
      .setOrigin(0.5)
      .setDepth(95);
    this.uiObjects.push(this.statusTxt);
  }

  private refreshHud(): void {
    this.coinTxt.setText(`${store.state.coins}g`);
    this.bagTxt.setText(`${totalBagFishCount(store.state)}`);
  }

  private onActionDown(): void {
    if (this.catchCard) return;
    this.holdingAction = true;

    if (this.phase === 'idle') {
      this.phase = 'charging';
      this.charge = 0.08;
      this.chargeDir = 1;
      sound.uiClick();
    } else if (this.phase === 'waiting') {
      // Pull bobber back early if player impatient
      this.phase = 'idle';
      this.alertTxt.setVisible(false);
    } else if (this.phase === 'bite') {
      this.beginReeling();
    }
  }

  private onActionUp(): void {
    this.holdingAction = false;
    if (this.phase === 'charging') {
      this.phase = 'casting';
      this.castStartX = ROD_TIP_X;
      this.castStartY = ROD_TIP_Y;
      this.castTargetX = Math.round(138 + this.charge * 288);
      this.castT = 0;
      this.catRig.squash(1.18, 0.86);
      this.catRig.setFrame(4);
      sound.swordSlash(false);
    }
  }

  private beginReeling(): void {
    const luck = getFishingLuckBonus(store.state);
    this.hookedFish = pickFishForSpot(this.spot.id, luck);
    this.reelState = createReelState(this.hookedFish.pullStrength);
    this.phase = 'reeling';
    this.alertTxt.setVisible(false);
    this.ripples.push({ x: this.bobberX, y: WATER_Y + 1, r: 3, maxR: 26 });
    spawnParticleBurst(this, this.bobberX, WATER_Y, 3, 6, 0xe8f9ff, 26, 40);
    sound.waterPlop();
    const lang = store.state.settings.lang;
    this.statusTxt.setText(t(lang, 'reelHoldHint'));
  }

  private showCatchPopup(fish: FishDef, weight: number, perfect: boolean, isNew: boolean, isRecord: boolean): void {
    this.phase = 'caught';
    const lang = store.state.settings.lang;
    const isRare = fish.rarity === 'rare' || fish.rarity === 'legendary';
    sound.fishCatch(isRare);
    spawnParticleBurst(this, 240, 124, 2, isRare ? 12 : 7, isRare ? 0xffe45e : 0xaef5ff, 44, 150);

    const card = this.add.container(240, 134).setDepth(200);
    this.cameras.main.ignore(card);
    this.catchCard = card;

    const g = this.add.graphics();
    drawWoodPanel(g, -112, -62, 224, 124, 0x26323d, isRare ? 0xf5c242 : 0xa36e42, 0.98);
    card.add(g);

    const tags: string[] = [];
    if (isNew) tags.push(t(lang, 'newSpecies'));
    if (perfect) tags.push('★ PERFECT');
    else if (isRecord && !isNew) tags.push(t(lang, 'record'));
    card.add(
      this.add.text(0, -49, tags.length ? tags.join(' • ') : fish.rarity.toUpperCase(), pixelTextStyle(7, '#ffd54a', 2)).setOrigin(0.5),
    );

    const spr = this.add.image(0, -22, 'fish_sheet', fish.frame).setScale(2.4);
    card.add(spr);
    this.tweens.add({ targets: spr, y: -26, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    const name = lang === 'vi' ? fish.nameVi : fish.name;
    card.add(this.add.text(0, 4, name, pixelTextStyle(11, RARITY_COLOR[fish.rarity], 3)).setOrigin(0.5));
    card.add(
      this.add
        .text(0, 18, `${weight.toFixed(2)} kg  •  ${fish.sellValue}g  •  +${fish.xpValue} XP`, pixelTextStyle(7, '#e8f4f8', 2))
        .setOrigin(0.5),
    );
    card.add(
      this.add
        .text(0, 29, lang === 'vi' ? fish.flavorVi : fish.flavor, { ...pixelTextStyle(5, '#b8cdd4', 1.5), wordWrap: { width: 204 }, align: 'center' })
        .setOrigin(0.5),
    );

    const closeCard = () => {
      card.destroy(true);
      this.catchCard = null;
      this.phase = 'idle';
      this.catRig.setFrame(0);
      this.statusTxt.setText(t(lang, 'castHint'));
      this.refreshHud();
    };

    card.add(
      makeWoodButton(this, {
        x: -54,
        y: 47,
        w: 94,
        h: 18,
        label: t(lang, 'feedCat'),
        fontSize: 6,
        fillHex: 0x3b7854,
        onClick: () => {
          const r = store.feed(store.state.selectedCatId, fish.id);
          if (r.ok) {
            if (r.leveledUp) sound.levelUp();
            else sound.meow();
            spawnFloatingText(this, 60, 92, r.leveledUp ? `LV.${r.newLevel}!` : `+${r.xpGain} XP ♥`, '#ffe45e', 8);
          }
          closeCard();
        },
      }),
    );

    card.add(
      makeWoodButton(this, {
        x: 54,
        y: 47,
        w: 94,
        h: 18,
        label: t(lang, 'keepCast'),
        fontSize: 6,
        fillHex: 0x2e6d82,
        borderHex: 0xf5c242,
        onClick: () => closeCard(),
      }),
    );

    card.setScale(0.75);
    this.tweens.add({ targets: card, scale: 1, duration: 200, ease: 'Back.Out' });
    this.refreshHud();
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);
    const tSec = time / 1000;
    const isHolding = this.holdingAction || this.spaceKey.isDown;

    // 1. Update Boids silhouette birds in sunset sky
    stepBoids(
      this.birds,
      { minX: 0, maxX: 480, minY: 32, maxY: WATER_Y - 18, wrapX: true },
      {
        neighborRadius: 46,
        separationRadius: 14,
        separationWeight: 42,
        alignmentWeight: 1.8,
        cohesionWeight: 0.7,
        boundsMargin: 12,
        boundsTurnForce: 40,
        verticalDamping: 0.9,
      },
      dt,
    );
    this.skyBirdGfx.clear();
    this.skyBirdGfx.fillStyle(this.spot.skyPreset === 'day' ? 0x2d4354 : 0x3a2034, 0.92);
    for (const b of this.birds) {
      const bx = Math.round(b.x);
      const by = Math.round(b.y);
      const dir = b.vx >= 0 ? 1 : -1;
      const flap = Math.sin(b.phase * 1.45);
      // Iconic pixel gull/bird silhouette matching Ref #3!
      this.skyBirdGfx.fillRect(bx - 3, by, 7, 2);
      this.skyBirdGfx.fillRect(bx + dir * 4, by, 2, 1); // beak
      this.skyBirdGfx.fillRect(bx - dir * 5, by - 1, 2, 1); // tail fork
      this.skyBirdGfx.fillRect(bx - dir * 5, by + 1, 2, 1);
      if (flap > 0.15) {
        this.skyBirdGfx.fillRect(bx - 1, by - 2, 3, 2);
        this.skyBirdGfx.fillRect(bx, by - 4, 2, 2);
      } else if (flap < -0.25) {
        this.skyBirdGfx.fillRect(bx - 1, by + 2, 3, 2);
      }
    }

    // 2. Update layered sinusoidal pixel ocean surface waves (Ref #3!)
    this.waterGfx.clear();
    const [foamCol, shallowCol, midCol] = this.spot.waterColors;
    for (let x = 0; x < 480; x += 2) {
      const w1 = Math.round(Math.sin(x * 0.055 + tSec * 2.8) * 2.2);
      const w2 = Math.round(Math.cos(x * 0.032 - tSec * 1.9) * 1.5);
      // Sun shimmer band above/at surface
      if (x > 210 && x < 390 && ((x + Math.floor(tSec * 20)) % 8 < 4)) {
        this.waterGfx.fillStyle(0xfff0c4, 0.55);
        this.waterGfx.fillRect(x, WATER_Y - 2 + w2, 4, 2);
      }
      // White foam crest
      this.waterGfx.fillStyle(foamCol, 0.92);
      this.waterGfx.fillRect(x, WATER_Y + w1, 2, 3);
      // Shallow bright aqua crest skirt
      this.waterGfx.fillStyle(shallowCol, 0.9);
      this.waterGfx.fillRect(x, WATER_Y + 3 + w1, 2, 4 + w2);
      // Second wave line
      this.waterGfx.fillStyle(midCol, 0.85);
      this.waterGfx.fillRect(x, WATER_Y + 9 + w2, 2, 3);
      if ((x * 7 + Math.floor(tSec * 8)) % 29 === 0) {
        this.waterGfx.fillStyle(foamCol, 0.7);
        this.waterGfx.fillRect(x, WATER_Y + 8 + w2, 2, 1);
      }
    }

    // Surface splash ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += dt * 26;
      if (rp.r >= rp.maxR) {
        this.ripples.splice(i, 1);
        continue;
      }
      this.waterGfx.lineStyle(1, foamCol, 1 - rp.r / rp.maxR);
      this.waterGfx.strokeEllipse(Math.round(rp.x), Math.round(rp.y), Math.round(rp.r * 2), Math.max(2, Math.round(rp.r * 0.45)));
    }

    // 3. Update Boids fish school underwater!
    const attract =
      this.phase === 'waiting' || this.phase === 'bite'
        ? { x: this.bobberX, y: Math.min(220, this.bobberY + 18), radius: 130, weight: 65 }
        : null;
    stepBoids(
      this.fishBoids.map((f) => f.boid),
      { minX: 98, maxX: 468, minY: WATER_Y + 20, maxY: 242, wrapX: false },
      {
        neighborRadius: 56,
        separationRadius: 20,
        separationWeight: 54,
        alignmentWeight: 1.5,
        cohesionWeight: 0.55,
        boundsMargin: 18,
        boundsTurnForce: 62,
        verticalDamping: 1.2,
        attractPoint: attract,
      },
      dt,
    );
    for (const f of this.fishBoids) {
      f.sprite.setPosition(Math.round(f.boid.x), Math.round(f.boid.y));
      f.sprite.setFlipX(f.boid.vx < 0);
      const animRow = Math.sin(f.boid.phase * 1.6) > 0 ? 0 : 12;
      f.sprite.setFrame(f.def.frame + animRow);
    }

    // 4. Swaying dark pixel kelp silhouettes along seafloor (Ref #3 bottom!)
    this.kelpGfx.clear();
    for (const k of this.kelpStalks) {
      this.kelpGfx.fillStyle(k.dark ? 0x0e1d26 : 0x294433, 0.92);
      for (let seg = 0; seg < k.h; seg += 3) {
        const ratio = seg / k.h;
        const sway = Math.round(Math.sin(tSec * 2.1 + k.phase + ratio * 2.4) * ratio * 5);
        const w = seg < k.h * 0.4 ? 3 : 2;
        this.kelpGfx.fillRect(k.x + sway, 268 - seg, w, 3);
        if (seg > 6 && seg % 9 === 0) {
          this.kelpGfx.fillRect(k.x + sway + (seg % 18 === 0 ? 3 : -3), 268 - seg, 2, 2);
        }
      }
    }

    // 5. Drifting blossoms / sunlit sparkles + dynamic weather layer
    this.weatherLayer.update(tSec, dt);
    for (const pt of this.petals) {
      pt.img.x += (pt.vx + Math.sin(tSec * 2 + pt.phase) * 8) * dt;
      pt.img.y += pt.vy * dt;
      if (pt.img.x > 490) pt.img.x = -8;
      if (pt.img.y > WATER_Y + 4) {
        pt.img.y = 24;
        pt.img.x = Math.random() * 440;
      }
    }

    // 6. Idle cat breathe
    if (this.phase === 'idle' || this.phase === 'waiting') {
      this.catRig.setFrame(Math.floor(tSec * 2) % 2);
    }

    // 7. Fishing phase state machine + line/UI render
    this.lineGfx.clear();
    this.uiGfx.clear();

    if (this.phase === 'charging') {
      this.charge += this.chargeDir * dt * 1.15;
      if (this.charge >= 1) {
        this.charge = 1;
        this.chargeDir = -1;
      } else if (this.charge <= 0.08) {
        this.charge = 0.08;
        this.chargeDir = 1;
      }
      // Power gauge beside cat
      const gx = 32;
      const gy = 64;
      this.uiGfx.fillStyle(0x1c1420, 1);
      this.uiGfx.fillRect(gx, gy, 54, 10);
      this.uiGfx.fillStyle(0x2d2430, 1);
      this.uiGfx.fillRect(gx + 1, gy + 1, 52, 8);
      const fillCol = this.charge > 0.78 ? 0xffd54a : this.charge > 0.4 ? 0x7cd66d : 0x6ec3ff;
      this.uiGfx.fillStyle(fillCol, 1);
      this.uiGfx.fillRect(gx + 2, gy + 2, Math.round(50 * this.charge), 6);

      // Dotted pixel cast arc preview
      const tx = 138 + this.charge * 288;
      this.lineGfx.fillStyle(0xfff5d6, 0.78);
      for (let i = 1; i <= 10; i++) {
        const s = i / 11;
        const ax = Math.round(Phaser.Math.Linear(ROD_TIP_X, tx, s));
        const ay = Math.round(Phaser.Math.Linear(ROD_TIP_Y, WATER_Y, s) - Math.sin(s * Math.PI) * 52);
        this.lineGfx.fillRect(ax, ay, 2, 2);
      }
    } else if (this.phase === 'casting') {
      this.castT = Math.min(1, this.castT + dt * 2.1);
      this.bobberX = Phaser.Math.Linear(this.castStartX, this.castTargetX, this.castT);
      this.bobberY = Phaser.Math.Linear(this.castStartY, WATER_Y + 2, this.castT) - Math.sin(this.castT * Math.PI) * 52;
      this.drawFishingLineAndBobber(tSec, false);
      if (this.castT >= 1) {
        this.phase = 'waiting';
        this.waitTimer = 1.4 + Math.random() * 2.2;
        sound.waterPlop();
        this.ripples.push({ x: this.bobberX, y: WATER_Y + 2, r: 2, maxR: 22 });
        spawnParticleBurst(this, this.bobberX, WATER_Y, 3, 5, 0xe8f9ff, 22, 35);
        this.catRig.setFrame(0);
      }
    } else if (this.phase === 'waiting') {
      this.bobberY = WATER_Y + 2 + Math.sin(tSec * 3.4) * 2;
      this.drawFishingLineAndBobber(tSec, true);
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        this.phase = 'bite';
        this.biteTimer = 1.55;
        sound.biteAlert();
        this.ripples.push({ x: this.bobberX, y: WATER_Y + 2, r: 2, maxR: 24 });
        this.alertTxt.setText(t(store.state.settings.lang, 'biteAlert')).setPosition(Math.round(this.bobberX), WATER_Y - 22).setVisible(true);
      }
    } else if (this.phase === 'bite') {
      this.bobberY = WATER_Y + 7 + Math.sin(tSec * 28) * 2.5;
      this.drawFishingLineAndBobber(tSec, true);
      this.biteTimer -= dt;
      if (this.biteTimer <= 0) {
        this.phase = 'idle';
        this.alertTxt.setVisible(false);
        spawnFloatingText(this, this.bobberX, WATER_Y - 12, t(store.state.settings.lang, 'slipped'), '#ffadad', 7);
      }
    } else if (this.phase === 'reeling' && this.reelState && this.hookedFish) {
      stepReelMiniGame(this.reelState, isHolding, this.hookedFish.pullStrength, dt);
      this.catRig.setFrame(isHolding ? 4 : 2);
      const depthPx = (1 - this.reelState.progress) * 74;
      this.bobberY = WATER_Y + 6 + depthPx + Math.sin(tSec * 18) * 1.5;
      this.drawFishingLineAndBobber(tSec, true);
      this.drawReelGauge(this.reelState, this.hookedFish);

      if (this.reelState.status === 'caught') {
        const fish = this.hookedFish;
        const perfect = this.reelState.perfectSoFar;
        const weight = rollFishWeight(fish, perfect);
        const rec = store.catchFish(fish.id, weight);
        this.showCatchPopup(fish, weight, perfect, rec.isNewSpecies, rec.isNewRecord);
      } else if (this.reelState.status === 'escaped') {
        this.phase = 'idle';
        this.catRig.setFrame(0);
        spawnFloatingText(this, this.bobberX, WATER_Y - 14, t(store.state.settings.lang, 'gotAway'), '#ff9b9b', 8);
        this.statusTxt.setText(t(store.state.settings.lang, 'castHint'));
      }
    }
  }

  private drawFishingLineAndBobber(tSec: number, underwaterHook: boolean): void {
    const bx = Math.round(this.bobberX);
    const by = Math.round(this.bobberY);

    // Subtle catenary sag line from rod tip to bobber
    this.lineGfx.lineStyle(1, 0xfff8e6, 0.86);
    const midX = (ROD_TIP_X + bx) * 0.5;
    const midY = (ROD_TIP_Y + Math.min(by, WATER_Y + 2)) * 0.5 + (this.phase === 'reeling' ? 0 : 12);
    let prevX = ROD_TIP_X;
    let prevY = ROD_TIP_Y;
    for (let i = 1; i <= 10; i++) {
      const s = i / 10;
      const inv = 1 - s;
      const px = inv * inv * ROD_TIP_X + 2 * inv * s * midX + s * s * bx;
      const py = inv * inv * ROD_TIP_Y + 2 * inv * s * midY + s * s * Math.min(by, WATER_Y + 2);
      this.lineGfx.lineBetween(Math.round(prevX), Math.round(prevY), Math.round(px), Math.round(py));
      prevX = px;
      prevY = py;
    }

    // Crisp red & cream pixel bobber
    const bobY = Math.round(Math.min(by, WATER_Y + 3));
    this.lineGfx.fillStyle(0x1c1420, 1);
    this.lineGfx.fillRect(bx - 4, bobY - 4, 8, 8);
    this.lineGfx.fillStyle(0xe8434b, 1);
    this.lineGfx.fillRect(bx - 3, bobY - 3, 6, 3);
    this.lineGfx.fillStyle(0xfff4dc, 1);
    this.lineGfx.fillRect(bx - 3, bobY, 6, 3);

    if (underwaterHook) {
      const hookY = this.phase === 'reeling' ? by + 8 : WATER_Y + 28 + Math.round(Math.sin(tSec * 2.4) * 3);
      this.lineGfx.lineStyle(1, 0xd8f3f8, 0.6);
      this.lineGfx.lineBetween(bx, bobY + 4, bx, hookY);
      this.lineGfx.fillStyle(0xffe07d, 1);
      this.lineGfx.fillRect(bx - 1, hookY, 3, 4);
    }
  }

  private drawReelGauge(rs: ReelState, fish: FishDef): void {
    const gx = Math.round(Phaser.Math.Clamp(this.bobberX + 22, 120, 424));
    const gy = 68;
    const trackH = 128;

    drawWoodPanel(this.uiGfx, gx - 5, gy - 6, 34, trackH + 12, 0x261d24, 0xb57c49, 0.96);

    // Water channel track
    this.uiGfx.fillStyle(0x132b38, 1);
    this.uiGfx.fillRect(gx, gy, 14, trackH);

    // Player green sweet-spot bar
    const bh = Math.round(rs.barHeight * trackH);
    const barCenterY = gy + Math.round((1 - rs.barPos) * trackH);
    const inside = Math.abs(rs.fishPos - rs.barPos) <= rs.barHeight * 0.5 + 0.03;
    this.uiGfx.fillStyle(inside ? 0x62d96b : 0xd9a84e, 0.92);
    this.uiGfx.fillRect(gx + 1, Math.round(barCenterY - bh / 2), 12, bh);
    this.uiGfx.fillStyle(0xeaffea, 0.55);
    this.uiGfx.fillRect(gx + 2, Math.round(barCenterY - bh / 2) + 1, 2, Math.max(2, bh - 2));

    // Target fish pip
    const fishY = gy + Math.round((1 - rs.fishPos) * trackH);
    const pipCol = Phaser.Display.Color.HexStringToColor(fish.colorHex).color;
    this.uiGfx.fillStyle(0x1c1420, 1);
    this.uiGfx.fillRect(gx + 1, fishY - 4, 12, 8);
    this.uiGfx.fillStyle(pipCol, 1);
    this.uiGfx.fillRect(gx + 2, fishY - 3, 10, 6);
    this.uiGfx.fillStyle(0xffffff, 1);
    this.uiGfx.fillRect(gx + 9, fishY - 2, 2, 2);

    // Right vertical catch progress meter
    this.uiGfx.fillStyle(0x1b141f, 1);
    this.uiGfx.fillRect(gx + 18, gy, 6, trackH);
    const fillH = Math.round(rs.progress * trackH);
    const progCol = rs.progress > 0.7 ? 0xffd54a : rs.progress > 0.35 ? 0x5ed986 : 0xe85a5a;
    this.uiGfx.fillStyle(progCol, 1);
    this.uiGfx.fillRect(gx + 19, gy + trackH - fillH, 4, fillH);
  }
}
