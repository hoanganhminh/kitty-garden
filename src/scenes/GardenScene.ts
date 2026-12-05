import Phaser from 'phaser';
import { CAT_BREEDS, CAT_BREED_MAP, type CatBreedId } from '../data/cats.ts';
import { TRAIL_MAP } from '../data/cosmetics.ts';
import { DECOR_MAP, type DecorId } from '../data/decor.ts';
import { t } from '../data/i18n.ts';
import { sound } from '../audio/SoundEngine.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { attachAtmospherePostFX, updateAtmosphereUniforms, type CozyAtmospherePostFX } from '../fx/PixelShaders.ts';
import { playSceneEnterTransition, transitionToScene, type TransitionStyle } from '../fx/PixelTransition.ts';
import { WeatherLayer } from '../fx/WeatherLayer.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { totalBagFishCount } from '../systems/gameState.ts';
import { createGrassTuft, stepGrassTufts, type GrassPusher, type GrassTuftState } from '../systems/grassPhysics.ts';
import { spawnGrassSecret, stepGrassSecrets, tryCollectGrassSecret, type GrassSecret } from '../systems/grassSecrets.ts';
import { store } from '../systems/store.ts';
import { getWeatherLabel, getWeatherMist, getWeatherWindMultiplier, nextWeather, type WeatherKind } from '../systems/weather.ts';
import { ModalController, type ModalKind } from '../ui/Modals.ts';
import { bindAchievementToast, createCatRig, drawWoodPanel, makeWoodButton, pixelTextStyle, setAchievementToastsVisible, type CatAvatarRig } from '../ui/PixelUi.ts';

interface GardenCatActor {
  breedId: CatBreedId;
  rig: CatAvatarRig;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number | null;
  targetY: number | null;
  aiTimer: number;
  sleeping: boolean;
  animTimer: number;
  trailTimer: number;
  facingRight: boolean;
  isHero: boolean;
  emoteImg: Phaser.GameObjects.Image;
  emoteTimer: number;
  idleEmoteCd: number;
  hopPhase: number;
  zzzTxt: Phaser.GameObjects.Text;
}

interface PlacedDecorNode {
  id: DecorId;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  glow?: Phaser.GameObjects.Arc;
  fxTimer: number;
  x: number;
  y: number;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
}

const POND_CX = 332;
const POND_CY = 148;
const POND_RX = 82;
const POND_RY = 46;

export class GardenScene extends Phaser.Scene {
  private grassTufts: GrassTuftState[] = [];
  private grassSprites: Phaser.GameObjects.Image[] = [];
  private actors: GardenCatActor[] = [];
  private pondWaterGfx!: Phaser.GameObjects.Graphics;
  private ripples: Ripple[] = [];
  private rippleTimer = 0.8;
  private lilyPads: { img: Phaser.GameObjects.Image; baseY: number; phase: number }[] = [];
  private cattails: { img: Phaser.GameObjects.Image; phase: number }[] = [];
  private leaves: { img: Phaser.GameObjects.Image; vx: number; vy: number; phase: number }[] = [];
  private fireflies: { gfx: Phaser.GameObjects.Rectangle; baseX: number; baseY: number; phase: number }[] = [];
  private moodOverlay!: Phaser.GameObjects.Rectangle;
  private atmoFx: CozyAtmospherePostFX | null = null;
  private weatherLayer!: WeatherLayer;
  private koiLeapTimer = 3.2;
  private decorNodes: PlacedDecorNode[] = [];
  private grassSecrets: GrassSecret[] = [];
  private secretGfx!: Phaser.GameObjects.Graphics;
  private secretSpawnTimer = 2.5;
  private nextSecretId = 1;
  private modals!: ModalController;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<string, Phaser.Input.Keyboard.Key>;
  private coinTxt!: Phaser.GameObjects.Text;
  private fishTxt!: Phaser.GameObjects.Text;
  private squadTxt!: Phaser.GameObjects.Text;
  private hintTxt!: Phaser.GameObjects.Text;
  private weatherBtnTxt!: Phaser.GameObjects.Text;
  private moodBtnTxt!: Phaser.GameObjects.Text;
  private hudLayer: (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible)[] = [];
  private photoModeActive = false;
  private photoOverlay: Phaser.GameObjects.Container | null = null;
  private petMeTag: Phaser.GameObjects.Container | null = null;
  private pondFishShadows: { angle: number; rx: number; ry: number; speed: number; color: number }[] = [];
  private unsubStore?: () => void;

  constructor() {
    super('GardenScene');
  }

  create(data?: { __transStyle?: TransitionStyle; openModal?: ModalKind }): void {
    platform.setPresence('Cozy Woodland Garden');
    playSceneEnterTransition(this, data?.__transStyle ?? 'iris', 260);
    sound.playBgm('garden');
    this.input.once('pointerdown', () => {
      sound.unlock();
      sound.playBgm('garden');
    });

    this.grassTufts = [];
    this.grassSprites = [];
    this.actors = [];
    this.ripples = [];
    this.lilyPads = [];
    this.cattails = [];
    this.leaves = [];
    this.fireflies = [];
    this.decorNodes = [];
    this.grassSecrets = [];
    this.hudLayer = [];
    this.photoModeActive = false;
    this.photoOverlay = null;
    this.petMeTag = null;
    this.secretSpawnTimer = 1.8;

    this.buildMeadowBackground();
    this.pondWaterGfx = this.add.graphics().setDepth(4);
    this.buildPondDecals();
    this.buildTallGrassPatches();
    this.secretGfx = this.add.graphics().setDepth(240);
    // Seed 1 inviting golden glint right inside the left tall grass patch!
    const firstSecret = spawnGrassSecret(this.nextSecretId++, this.grassTufts, this.grassSecrets);
    if (firstSecret) this.grassSecrets.push(firstSecret);
    this.buildEnvironmentProps();
    this.syncDecorNodes();
    this.syncCatActors();
    this.buildAtmosphere();
    this.buildHud();

    this.modals = new ModalController(this, () => {
      this.syncDecorNodes();
      this.syncCatActors();
      this.refreshHud();
      this.updateSkyTint(this.time.now / 1000);
    });

    this.unsubStore = store.subscribe(() => this.refreshHud());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubStore?.();
      sound.setRainAmbience(false);
    });
    bindAchievementToast(this, (fn) => store.onAchievement(fn), () => store.state.settings.lang);

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = this.input.keyboard!.addKeys('W,A,S,D,E,P,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.photoModeActive) {
        this.setPhotoMode(false);
        return;
      }
      if (this.modals.isOpen()) this.modals.close();
    });
    this.input.keyboard?.on('keydown-P', () => {
      this.setPhotoMode(!this.photoModeActive);
    });

    // Click ground to steer Hero cat, or click pond to go fishing!
    this.input.on('pointerup', (ptr: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
      if (this.photoModeActive) return;
      if (this.modals.isOpen()) return;
      if (currentlyOver.length > 0) return;
      if (ptr.y < 24 || ptr.y > 236) return;

      if (this.isInsidePond(ptr.x, ptr.y, -4)) {
        sound.waterPlop();
        this.ripples.push({ x: ptr.x, y: ptr.y, r: 2, maxR: 18, alpha: 0.9 });
        this.time.delayedCall(180, () => transitionToScene(this, 'FishingScene', {}, 'bayer'));
        return;
      }

      const hero = this.actors.find((a) => a.isHero);
      if (hero) {
        hero.targetX = Phaser.Math.Clamp(ptr.x, 22, 458);
        hero.targetY = Phaser.Math.Clamp(ptr.y, 44, 228);
        hero.sleeping = false;
        spawnParticleBurst(this, ptr.x, ptr.y, 6, 3, 0xe8e0a8, 10, 40);
      }
    });

    if (data?.openModal) {
      this.modals.open(data.openModal);
    }

    // Expose tiny test hook on window for automated Playwright smoke inspection
    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      openModal: (m: ModalKind) => this.modals.open(m),
      closeModal: () => this.modals.close(),
      setWeather: (w: WeatherKind) => {
        store.updateSettings({ weather: w });
        this.weatherLayer.setWeather(w);
        sound.setRainAmbience(w === 'drizzle');
      },
      setLang: (lang: 'en' | 'vi') => {
        store.updateSettings({ lang });
        this.scene.restart();
      },
      leapKoi: () => this.triggerLeapingKoi(),
      demoDecor: () => {
        const preview: { id: DecorId; x: number; y: number }[] = [
          { id: 'lantern', x: 246, y: 118 },
          { id: 'campfire', x: 222, y: 152 },
          { id: 'cushion', x: 186, y: 174 },
          { id: 'sakura_tree', x: 404, y: 196 },
          { id: 'cardboard_fort', x: 84, y: 88 },
        ];
        for (const p of preview) {
          if (!store.state.ownedDecor.includes(p.id)) store.state.ownedDecor.push(p.id);
          if (!store.state.placedDecor.some((d) => d.id === p.id)) store.state.placedDecor.push({ ...p });
        }
        this.syncDecorNodes();
        const h = this.actors.find((a) => a.isHero);
        if (h) this.showEmote(h, 0, 3.5);
      },
      petHero: () => {
        const h = this.actors.find((a) => a.isHero);
        if (h) this.handlePetCat(h);
      },
      photoMode: (active: boolean) => this.setPhotoMode(Boolean(active)),
      openQuests: () => {
        this.modals.setAchTab('quests');
        this.modals.open('achievements');
      },
    };
  }

  private isInsidePond(x: number, y: number, pad = 0): boolean {
    const dx = (x - POND_CX) / (POND_RX + pad);
    const dy = (y - POND_CY) / (POND_RY + pad);
    // Slight organic lobe wobble matching Ref #4 pond silhouette
    const ang = Math.atan2(dy, dx);
    const wobble = 1 + Math.sin(ang * 3 + 0.6) * 0.08 + Math.cos(ang * 2 - 0.5) * 0.06;
    return dx * dx + dy * dy <= wobble * wobble;
  }

  private buildMeadowBackground(): void {
    const key = 'garden_meadow_ground';
    if (!this.textures.exists(key)) {
      const tex = this.textures.createCanvas(key, 480, 270);
      if (tex) {
        const ctx = tex.getContext();
        // Rich earthy olive meadow base matching Ref #2 & #4
        ctx.fillStyle = '#5c7432';
        ctx.fillRect(0, 0, 480, 270);

        // Deterministic pixel grass patches & dappled woodland sunlight
        const rand = (n: number) => {
          const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
          return v - Math.floor(v);
        };

        for (let i = 0; i < 160; i++) {
          const px = Math.floor(rand(i * 3) * 240) * 2;
          const py = Math.floor(rand(i * 3 + 1) * 135) * 2;
          const rw = 8 + Math.floor(rand(i * 3 + 2) * 20) * 2;
          const rh = 4 + Math.floor(rand(i * 5 + 2) * 10) * 2;
          ctx.fillStyle = i % 3 === 0 ? '#69833a' : i % 3 === 1 ? '#4d652c' : '#749041';
          ctx.fillRect(px, py, rw, rh);
        }

        // Darker forest canopy shade hugging top & far edges (Ref #4 moody depth!)
        ctx.fillStyle = '#2d4125';
        ctx.fillRect(0, 0, 480, 34);
        ctx.fillStyle = '#3b512a';
        for (let x = 0; x < 480; x += 6) {
          const drop = 10 + Math.floor(Math.sin(x * 0.07) * 7 + rand(x) * 8);
          ctx.fillRect(x, 28, 6, drop);
        }
        // Bottom cozy edge shade
        ctx.fillStyle = '#344727';
        ctx.fillRect(0, 224, 480, 46);

        // Smooth continuous winding dirt footpath (interpolated waypoints — natural woodland trail!)
        const mainTrail: [number, number, number][] = [
          [104, 22, 16], [116, 48, 17], [136, 74, 17], [168, 92, 17], [206, 102, 16],
          [248, 92, 15], [296, 80, 15], [348, 76, 15], [402, 92, 15], [448, 114, 16], [482, 126, 16],
        ];
        const southFork: [number, number, number][] = [
          [204, 102, 15], [198, 134, 15], [208, 168, 15], [228, 198, 14], [268, 206, 13],
        ];
        const pathPts: [number, number, number][] = [];
        for (const chain of [mainTrail, southFork]) {
          for (let i = 0; i < chain.length - 1; i++) {
            const [x0, y0, r0] = chain[i];
            const [x1, y1, r1] = chain[i + 1];
            const steps = 6;
            for (let s = 0; s <= steps; s++) {
              const t = s / steps;
              const wob = Math.sin((i + t) * 4.1) * 1.6;
              pathPts.push([x0 + (x1 - x0) * t + wob, y0 + (y1 - y0) * t, r0 + (r1 - r0) * t]);
            }
          }
        }
        for (const [px, py, r] of pathPts) {
          drawPixelOval(ctx, px, py, Math.round(r + 3), Math.round(r * 0.68) + 2, '#4a5527');
        }
        for (const [px, py, r] of pathPts) {
          drawPixelOval(ctx, px, py, Math.round(r), Math.round(r * 0.64), '#7d5f3e');
        }
        for (const [px, py, r] of pathPts) {
          drawPixelOval(ctx, px - 1, py - 1, Math.round(r * 0.68), Math.round(r * 0.44), '#94744c');
        }
        // Subtle organic grass edge tufts breaking up dirt borders & tiny pixel pebbles
        ctx.fillStyle = '#684e32';
        for (let i = 0; i < 80; i++) {
          const p = pathPts[(i * 7) % pathPts.length];
          const ox = Math.floor((rand(i * 11) - 0.5) * p[2] * 1.4);
          const oy = Math.floor((rand(i * 13) - 0.5) * p[2] * 0.8);
          ctx.fillRect(Math.round(p[0] + ox), Math.round(p[1] + oy), 2, 1);
        }

        // Tiny scattered micro grass blades across the whole meadow
        for (let i = 0; i < 240; i++) {
          const gx = Math.floor(rand(i * 17) * 476);
          const gy = 34 + Math.floor(rand(i * 19) * 192);
          ctx.fillStyle = i % 2 === 0 ? '#415726' : '#89a34c';
          ctx.fillRect(gx, gy, 1, 2);
          ctx.fillRect(gx + 2, gy + 1, 1, 2);
        }

        // Recessed earthen woodland pond bank & dark pixel rim (Ref #4!)
        for (let y = POND_CY - POND_RY - 12; y <= POND_CY + POND_RY + 12; y += 2) {
          for (let x = POND_CX - POND_RX - 14; x <= POND_CX + POND_RX + 14; x += 2) {
            const dx = (x - POND_CX) / POND_RX;
            const dy = (y - POND_CY) / POND_RY;
            const ang = Math.atan2(dy, dx);
            const wob = 1 + Math.sin(ang * 3 + 0.6) * 0.08 + Math.cos(ang * 2 - 0.5) * 0.06;
            const d = Math.hypot(dx, dy) / wob;
            if (d <= 1.14 && d > 1.05) {
              ctx.fillStyle = y < POND_CY ? '#3c5024' : '#7b9745';
              ctx.fillRect(x, y, 2, 2);
            } else if (d <= 1.05 && d > 0.99) {
              ctx.fillStyle = '#1c1420';
              ctx.fillRect(x, y, 2, 2);
            } else if (d <= 0.99 && d > 0.90 && y < POND_CY + 8) {
              // Exposed warm earthen northern cliff lip under grass
              ctx.fillStyle = ((x + y) & 4) === 0 ? '#5c402c' : '#4a3223';
              ctx.fillRect(x, y, 2, 2);
            }
          }
        }
        tex.refresh();
      }
    }
    this.add.image(240, 135, key).setDepth(0);

    // Subtle interactive Castle Road signpost at right exit
    const gateSign = this.add.container(434, 108).setDepth(108);
    const sg = this.add.graphics();
    sg.fillStyle(0x1c1420, 1);
    sg.fillRect(-2, -16, 4, 18);
    sg.fillStyle(0x6b442a, 1);
    sg.fillRect(-1, -15, 2, 16);
    drawWoodPanel(sg, -22, -26, 44, 14, 0x7a4d2f, 0xc78f54, 1);
    gateSign.add(sg);
    gateSign.add(this.add.text(0, -19, t(store.state.settings.lang, 'castleSign'), pixelTextStyle(5, '#ffe794', 2)).setOrigin(0.5));
    const gateHit = this.add.rectangle(0, -12, 48, 28, 0, 0).setInteractive({ useHandCursor: true });
    gateHit.on('pointerup', () => {
      if (this.modals.isOpen()) return;
      sound.uiClick();
      transitionToScene(this, 'BattleScene', {}, 'bayer');
    });
    gateSign.add(gateHit);
  }

  private buildPondDecals(): void {
    // Swimming shadowed koi inside pond
    this.pondFishShadows = [
      { angle: 0.4, rx: 40, ry: 18, speed: 0.42, color: 0xf07848 },
      { angle: 2.6, rx: 52, ry: 22, speed: -0.34, color: 0x163948 },
      { angle: 4.5, rx: 28, ry: 12, speed: 0.55, color: 0xffd56a },
    ];

    const pads: [number, number, number][] = [
      [284, 134, 0],
      [278, 166, 1],
      [290, 174, 0],
      [374, 146, 2], // pink lotus!
      [390, 152, 1],
      [352, 172, 0],
    ];
    pads.forEach(([px, py, frame], i) => {
      const img = this.add.image(px, py, 'lily_pad', frame).setDepth(10);
      this.lilyPads.push({ img, baseY: py, phase: i * 1.1 });
    });

    const reeds: [number, number, number][] = [
      [260, 146, 0],
      [268, 132, 1],
      [356, 108, 0],
      [366, 112, 1],
      [408, 138, 0],
      [292, 190, 1],
    ];
    reeds.forEach(([rx, ry, frame], i) => {
      const img = this.add.image(rx, ry, 'cattail', frame).setOrigin(0.5, 0.9).setDepth(ry);
      this.cattails.push({ img, phase: i * 0.9 });
    });

    // Subtle floating "FISH" hover cue beside pond (hidden cleanly during Cozy Photo Mode!)
    const badge = this.add
      .text(POND_CX, POND_CY + POND_RY + 8, t(store.state.settings.lang, 'clickPondHint'), pixelTextStyle(5, '#c7f0f2', 2))
      .setOrigin(0.5)
      .setDepth(18)
      .setAlpha(0.86);
    this.hudLayer.push(badge);
    this.tweens.add({ targets: badge, alpha: 0.45, duration: 1400, yoyo: true, repeat: -1 });
  }

  private buildTallGrassPatches(): void {
    // Organic lush interactive tall grass clusters inspired directly by Ref #2!
    const clusters: { cx: number; cy: number; rx: number; ry: number; stepX: number; stepY: number }[] = [
      { cx: 108, cy: 144, rx: 56, ry: 42, stepX: 14, stepY: 11 }, // Hero big interactive patch!
      { cx: 214, cy: 76, rx: 32, ry: 18, stepX: 15, stepY: 12 },  // North cozy tuft patch
      { cx: 36, cy: 196, rx: 24, ry: 18, stepX: 14, stepY: 12 },  // Southwest corner patch
    ];

    let idx = 0;
    for (const c of clusters) {
      for (let y = c.cy - c.ry; y <= c.cy + c.ry; y += c.stepY) {
        for (let x = c.cx - c.rx; x <= c.cx + c.rx; x += c.stepX) {
          const jx = ((idx * 37) % 7) - 3;
          const jy = ((idx * 23) % 5) - 2;
          const gx = x + jx;
          const gy = y + jy;
          const nd = Math.hypot((gx - c.cx) / c.rx, (gy - c.cy) / c.ry);
          if (nd > 0.98) {
            idx++;
            continue;
          }
          if (this.isInsidePond(gx, gy, 16)) continue;
          const variant = idx % 4;
          const tuft = createGrassTuft(gx, gy, variant);
          this.grassTufts.push(tuft);
          const spr = this.add
            .image(Math.round(gx), Math.round(gy), 'grass_tufts', variant)
            .setOrigin(0.5, 0.88)
            .setDepth(gy);
          this.grassSprites.push(spr);
          idx++;
        }
      }
    }
  }

  private buildEnvironmentProps(): void {
    // Oak trees framing top corners (Ref #4 cozy glade framing)
    const trees: [number, number, number][] = [
      [34, 62, 1.08],
      [78, 46, 0.95],
      [272, 58, 1.05],
      [444, 58, 1.02],
      [22, 128, 0.92],
    ];
    for (const [tx, ty, sc] of trees) {
      this.add.ellipse(tx, ty + 2, 42 * sc, 13 * sc, 0x161c12, 0.36).setDepth(2);
      this.add.image(tx, ty, 'tree_oak').setOrigin(0.5, 0.9).setScale(sc).setDepth(ty);
    }

    // Woodland bushes
    const bushes: [number, number][] = [
      [158, 46],
      [394, 62],
      [454, 178],
      [428, 214],
    ];
    for (const [bx, by] of bushes) {
      this.add.image(bx, by, 'bush_moss').setOrigin(0.5, 0.88).setDepth(by);
    }

    // Mossy granite boulders (Ref #2 & #4)
    const rocks: [number, number, number][] = [
      [54, 212, 0],
      [182, 146, 1],
      [386, 118, 0],
      [344, 164, 1], // rock jutting out of pond!
      [272, 182, 0],
      [430, 188, 1],
    ];
    for (const [rx, ry, frame] of rocks) {
      this.add.image(rx, ry, 'rock_moss', frame).setOrigin(0.5, 0.82).setDepth(ry);
    }

    // Cozy fallen mossy log (Ref #2 signature prop!)
    this.add.ellipse(158, 213, 38, 10, 0x141a12, 0.36).setDepth(2);
    this.add.image(158, 212, 'fallen_log').setOrigin(0.5, 0.85).setDepth(212);

    // Wildflower clusters
    const flowers: [number, number, number][] = [
      [126, 86, 0], [148, 66, 1], [94, 198, 2], [198, 182, 1],
      [234, 126, 3], [248, 212, 0], [312, 216, 3], [404, 206, 2],
      [68, 96, 1], [326, 70, 0], [186, 114, 2],
    ];
    for (const [fx, fy, fr] of flowers) {
      this.add.image(fx, fy, 'flowers', fr).setDepth(3);
    }
  }

  private syncDecorNodes(): void {
    for (const node of this.decorNodes) {
      node.container.destroy(true);
    }
    this.decorNodes = [];

    for (const entry of store.state.placedDecor) {
      const def = DECOR_MAP[entry.id as DecorId];
      if (!def) continue;
      const dx = Phaser.Math.Clamp(entry.x, 26, 454);
      const dy = Phaser.Math.Clamp(entry.y, 58, 222);

      const container = this.add.container(Math.round(dx), Math.round(dy)).setDepth(Math.round(dy));
      const shadow = this.add.ellipse(0, 1, 24, 8, 0x160f1c, 0.36);
      container.add(shadow);

      let glow: Phaser.GameObjects.Arc | undefined;
      if (def.hasGlow) {
        const glowCol = def.id === 'campfire' ? 0xff9b42 : def.id === 'fish_shrine' ? 0xffe478 : 0xffcc66;
        glow = this.add.circle(0, -11, def.id === 'campfire' ? 24 : 18, glowCol, 0.22);
        container.add(glow);
      }

      const sprite = this.add.image(0, 0, 'decor_sheet', def.frame).setOrigin(0.5, 0.91);
      container.add(sprite);

      const hit = this.add
        .rectangle(0, -14, 28, 28, 0, 0)
        .setInteractive({ useHandCursor: true, draggable: true });
      container.add(hit);

      const node: PlacedDecorNode = {
        id: def.id,
        container,
        sprite,
        glow,
        fxTimer: Math.random() * 0.8,
        x: dx,
        y: dy,
      };

      let moved = false;
      hit.on('dragstart', () => {
        if (this.modals.isOpen()) return;
        moved = false;
        container.setScale(1.08);
      });
      hit.on('drag', (_ptr: Phaser.Input.Pointer, dragX: number, dragY: number) => {
        if (this.modals.isOpen()) return;
        const nx = Phaser.Math.Clamp(container.x + dragX, 26, 454);
        const ny = Phaser.Math.Clamp(container.y + dragY + 14, 58, 222);
        if (!this.isInsidePond(nx, ny, 8)) {
          node.x = nx;
          node.y = ny;
          container.setPosition(Math.round(nx), Math.round(ny));
          container.setDepth(Math.round(ny));
          moved = true;
        }
      });
      hit.on('dragend', () => {
        container.setScale(1);
        if (moved) {
          store.moveDecor(def.id, Math.round(node.x), Math.round(node.y));
          sound.uiClick();
          spawnParticleBurst(this, node.x, node.y - 6, 6, 3, 0xf2e4c9, 12, Math.round(node.y) + 2);
        }
      });
      hit.on('pointerup', () => {
        if (this.modals.isOpen() || moved) return;
        sound.uiClick();
        this.tweens.killTweensOf(sprite);
        sprite.setScale(1.16, 0.86);
        this.tweens.add({ targets: sprite, scaleX: 1, scaleY: 1, duration: 220, ease: 'Back.Out' });
        const pFrame = def.hasEmbers ? 7 : def.hasPetals ? 4 : 2;
        const pTint = def.hasEmbers ? 0xffa64d : def.hasPetals ? 0xffb8d4 : 0xffe57f;
        spawnParticleBurst(this, node.x, node.y - 16, pFrame, 4, pTint, 18, Math.round(node.y) + 4);
      });

      this.decorNodes.push(node);
    }
  }

  private showEmote(actor: GardenCatActor, frame: number, durationSec = 2.2): void {
    actor.emoteImg.setFrame(frame).setVisible(true).setScale(0.5);
    actor.emoteTimer = durationSec;
    this.tweens.killTweensOf(actor.emoteImg);
    this.tweens.add({ targets: actor.emoteImg, scale: 1, duration: 180, ease: 'Back.Out' });
  }

  private syncCatActors(): void {
    const owned = store.state.ownedCats;
    const selected = store.state.selectedCatId;

    // Remove actors no longer owned (e.g., reset)
    this.actors = this.actors.filter((a) => {
      if (!owned.includes(a.breedId)) {
        a.rig.container.destroy(true);
        a.emoteImg.destroy();
        a.zzzTxt.destroy();
        return false;
      }
      return true;
    });

    owned.forEach((breedId, i) => {
      const data = store.state.cats[breedId];
      if (!data) return;
      let actor = this.actors.find((a) => a.breedId === breedId);
      if (!actor) {
        // Spawn Mochi right near the interactive tall grass edge so player sees grass sway immediately!
        const spawnX = i === 0 ? 128 : 165 + ((i * 42) % 100);
        const spawnY = i === 0 ? 148 : 96 + ((i * 29) % 110);
        const rig = createCatRig(this, spawnX, spawnY, data, 1.05);

        const hit = this.add.rectangle(0, -14, 26, 28, 0, 0).setInteractive({ useHandCursor: true });
        rig.container.add(hit);

        const emoteImg = this.add
          .image(spawnX, spawnY - 36, 'emotes_sheet', 0)
          .setOrigin(0.5, 1)
          .setVisible(false)
          .setDepth(360);
        const zzzTxt = this.add.text(spawnX + 6, spawnY - 22, 'zZz', pixelTextStyle(5, '#d6ecff', 2)).setVisible(false).setDepth(350);

        actor = {
          breedId,
          rig,
          x: spawnX,
          y: spawnY,
          vx: 0,
          vy: 0,
          targetX: null,
          targetY: null,
          aiTimer: 1.5 + Math.random() * 2.5,
          sleeping: false,
          animTimer: Math.random() * 2,
          trailTimer: 0,
          facingRight: true,
          isHero: breedId === selected,
          emoteImg,
          emoteTimer: 0,
          idleEmoteCd: 4 + Math.random() * 5,
          hopPhase: Math.random() * Math.PI * 2,
          zzzTxt,
        };
        const captured = actor;
        hit.on('pointerup', () => {
          if (this.photoModeActive || this.modals.isOpen()) return;
          this.handlePetCat(captured);
        });
        this.actors.push(actor);
      } else {
        actor.rig.applyCosmetics(data);
        actor.isHero = breedId === selected;
      }
    });
  }

  private handlePetCat(actor: GardenCatActor): void {
    actor.sleeping = false;
    actor.rig.squash(1.26, 0.78);
    this.showEmote(actor, 0, 2.0);
    sound.meow();
    const res = store.pet(actor.breedId);
    this.dismissPetMeTag();
    spawnParticleBurst(this, actor.x, actor.y - 18, 0, 4, 0xff7da8, 22, 420);
    const breed = CAT_BREED_MAP[actor.breedId];
    const name = store.state.settings.lang === 'vi' ? breed.nameVi : breed.name;
    spawnFloatingText(
      this,
      actor.x,
      actor.y - 26,
      res.coinBonus > 1 ? `♥ +${res.coinBonus}g!` : `♥ ${name}`,
      res.coinBonus > 1 ? '#ffd54a' : '#ffb8d0',
      7,
    );
  }

  private buildAtmosphere(): void {
    // Drifting woodland oak leaves
    for (let i = 0; i < 9; i++) {
      const img = this.add
        .image(Math.random() * 480, Math.random() * 240, 'particles', i % 4 === 0 ? 4 : 1)
        .setDepth(380)
        .setTint(i % 4 === 0 ? 0xf7b9ce : i % 2 === 0 ? 0xa5bf54 : 0xdba04b)
        .setAlpha(0.85);
      this.leaves.push({
        img,
        vx: 9 + Math.random() * 11,
        vy: 6 + Math.random() * 8,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Glowing dusk/night fireflies & warm pollen motes
    for (let i = 0; i < 14; i++) {
      const bx = 24 + Math.random() * 432;
      const by = 46 + Math.random() * 176;
      const rect = this.add.rectangle(bx, by, 2, 2, 0xfff08a, 0.8).setDepth(385);
      this.fireflies.push({ gfx: rect, baseX: bx, baseY: by, phase: Math.random() * Math.PI * 2 });
    }

    // Dynamic Weather Layer (drizzle creates real pond ripples!)
    const initialWeather = store.state.settings.weather;
    this.weatherLayer = new WeatherLayer(this, {
      depth: 388,
      maxY: 238,
      initialWeather,
      mood: store.state.settings.skyMood === 'auto' ? 'sunset' : store.state.settings.skyMood,
      onDropHit: (rx, ry) => {
        if (this.isInsidePond(rx, ry, -4) && this.ripples.length < 18) {
          this.ripples.push({ x: rx, y: ry, r: 1.5, maxR: 9 + Math.random() * 6, alpha: 0.72 });
        }
      },
    });
    sound.setRainAmbience(initialWeather === 'drizzle');

    // WebGL GLSL PostFX (warm sunset / cool night color grade + soft vignette; safe Canvas fallback)
    this.atmoFx = store.state.settings.shadersEnabled ? attachAtmospherePostFX(this) : null;

    // Ambient sky mood tint + soft frame edge vignette (subtle backup when shader is off)
    this.moodOverlay = this.add.rectangle(240, 135, 480, 270, 0xff9e5e, 0.08).setDepth(390);
    const vig = this.add.graphics().setDepth(392);
    vig.fillStyle(0x130d19, this.atmoFx ? 0.1 : 0.24);
    vig.fillRect(0, 0, 480, 8);
    vig.fillRect(0, 224, 480, 46);
    vig.fillRect(0, 0, 8, 270);
    vig.fillRect(472, 0, 8, 270);
    this.hudLayer.push(vig);
    this.updateSkyTint(0);
  }

  private triggerLeapingKoi(): void {
    const startX = POND_CX + (Math.random() - 0.5) * 68;
    const startY = POND_CY + (Math.random() - 0.5) * 24;
    const dir = startX > POND_CX ? -1 : 1;
    const endX = startX + dir * (22 + Math.random() * 14);
    const fishFrame = Math.random() < 0.72 ? 7 : 11; // Imperial Koi or rare Golden Sardine glint!

    this.ripples.push({ x: startX, y: startY, r: 2, maxR: 16, alpha: 0.85 });
    spawnParticleBurst(this, startX, startY - 2, 3, 3, 0xe8f9ff, 14, 16);
    sound.koiSplash();

    const koi = this.add
      .image(Math.round(startX), Math.round(startY), 'fish_sheet', fishFrame)
      .setScale(0.75)
      .setFlipX(dir < 0)
      .setDepth(Math.round(startY) + 4);

    const arc = { p: 0 };
    this.tweens.add({
      targets: arc,
      p: 1,
      duration: 560,
      ease: 'Sine.InOut',
      onUpdate: () => {
        if (!koi.active) return;
        const px = Phaser.Math.Linear(startX, endX, arc.p);
        const py = startY - Math.sin(arc.p * Math.PI) * 20;
        koi.setPosition(Math.round(px), Math.round(py));
        koi.setAngle(dir * ((arc.p - 0.5) * 75));
      },
      onComplete: () => {
        koi.destroy();
        this.ripples.push({ x: endX, y: startY, r: 2, maxR: 18, alpha: 0.9 });
        spawnParticleBurst(this, endX, startY - 2, 3, 4, 0xe8f9ff, 16, 16);
      },
    });
  }

  private updateSkyTint(tSec: number): void {
    const mood = store.state.settings.skyMood;
    let active: 'day' | 'sunset' | 'night' = 'sunset';
    if (mood === 'auto') {
      const phase = (tSec * 0.03) % 3;
      active = phase < 1 ? 'day' : phase < 2 ? 'sunset' : 'night';
    } else {
      active = mood;
    }
    const mist = getWeatherMist(store.state.settings.weather);
    this.weatherLayer?.setMood(active);
    this.weatherLayer?.setWeather(store.state.settings.weather);
    sound.setRainAmbience(store.state.settings.weather === 'drizzle');

    if (this.atmoFx && store.state.settings.shadersEnabled) {
      updateAtmosphereUniforms(this.atmoFx, active, mist);
      this.moodOverlay.setFillStyle(active === 'night' ? 0x1a244f : 0xf27d52, active === 'night' ? 0.16 : 0.03);
      return;
    }
    if (active === 'day') {
      this.moodOverlay.setFillStyle(0xfff4c4, 0.04);
    } else if (active === 'sunset') {
      this.moodOverlay.setFillStyle(0xf27d52, 0.13);
    } else {
      this.moodOverlay.setFillStyle(0x1a244f, 0.36);
    }
  }

  private buildHud(): void {
    const lang = store.state.settings.lang;
    const track = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible>(obj: T): T => {
      this.hudLayer.push(obj);
      return obj;
    };

    // Top compact cozy wooden pill bar (6..220; leaves room for active bento icon at x=206!)
    const topG = track(this.add.graphics().setDepth(900));
    drawWoodPanel(topG, 6, 4, 214, 20, 0x2c1d24, 0x8f5d38, 0.94);

    track(this.add.image(18, 14, 'icons', 0).setDepth(905).setScale(0.78));
    this.coinTxt = track(this.add.text(27, 14, '0g', pixelTextStyle(8, '#ffd54a', 2)).setOrigin(0, 0.5).setDepth(905));

    track(this.add.image(86, 14, 'icons', 1).setDepth(905).setScale(0.78));
    this.fishTxt = track(this.add.text(96, 14, '0', pixelTextStyle(8, '#9ce8f0', 2)).setOrigin(0, 0.5).setDepth(905));

    track(this.add.image(140, 14, 'icons', 2).setDepth(905).setScale(0.78));
    this.squadTxt = track(this.add.text(150, 14, '1/7', pixelTextStyle(8, '#ffb8d0', 2)).setOrigin(0, 0.5).setDepth(905));

    if (store.state.activeBento && this.textures.exists('bento_icons')) {
      const bFrame =
        store.state.activeBento.kind === 'feast'
          ? 3
          : store.state.activeBento.kind === 'sushi'
            ? 2
            : store.state.activeBento.kind === 'soup'
              ? 1
              : 0;
      track(this.add.image(206, 14, 'bento_icons', bFrame).setDepth(906).setScale(0.88));
    }

    // Quick top-bar Fish Grill mini-game #3 entrance pill (223..275)
    track(
      makeWoodButton(this, {
        x: 249,
        y: 14,
        w: 52,
        h: 18,
        label: t(lang, 'grillBtn'),
        fontSize: 5,
        iconFrame: 1,
        fillHex: 0x854326,
        hoverHex: 0xa65630,
        borderHex: 0xf5c242,
        depth: 905,
        onClick: () => transitionToScene(this, 'GrillScene', {}, 'bayer'),
      }),
    );

    // Compact Cozy Photo Mode [P] toggle button (277..303 — clean gap before BREEZE 305..363!)
    track(
      makeWoodButton(this, {
        x: 290,
        y: 14,
        w: 26,
        h: 18,
        label: lang === 'vi' ? 'ẢNH' : 'CAM',
        fontSize: 4.5,
        fillHex: 0x3b5866,
        hoverHex: 0x4f7485,
        borderHex: 0xd9c29c,
        textColor: '#fff8e8',
        depth: 905,
        onClick: () => this.setPhotoMode(true),
      }),
    );

    // Quick top-right buttons: Weather + Sky mood + Config Gear + Menu (zero icon overlap!)
    track(
      makeWoodButton(this, {
        x: 334,
        y: 14,
        w: 58,
        h: 18,
        label: '',
        fontSize: 5,
        fillHex: store.state.settings.weather === 'drizzle' ? 0x2f536e : 0x4e4332,
        depth: 905,
        onClick: () => {
          const next = nextWeather(store.state.settings.weather);
          store.updateSettings({ weather: next });
          this.refreshHud();
          this.updateSkyTint(this.time.now / 1000);
        },
      }),
    );
    this.weatherBtnTxt = track(
      this.add
        .text(334, 14, getWeatherLabel(store.state.settings.weather, lang).toUpperCase(), pixelTextStyle(5, '#fff5db', 1.5))
        .setOrigin(0.5)
        .setDepth(906),
    );

    track(
      makeWoodButton(this, {
        x: 392,
        y: 14,
        w: 52,
        h: 18,
        label: '',
        fontSize: 5,
        depth: 905,
        onClick: () => {
          const order: ('sunset' | 'day' | 'night')[] = ['sunset', 'day', 'night'];
          const cur = store.state.settings.skyMood;
          const next = order[(order.indexOf(cur === 'auto' ? 'sunset' : cur) + 1) % order.length];
          store.updateSettings({ skyMood: next });
          this.refreshHud();
          this.updateSkyTint(this.time.now / 1000);
        },
      }),
    );
    this.moodBtnTxt = track(
      this.add
        .text(392, 14, store.state.settings.skyMood.toUpperCase(), pixelTextStyle(5, '#ffe794', 1.5))
        .setOrigin(0.5)
        .setDepth(906),
    );

    track(
      makeWoodButton(this, {
        x: 430,
        y: 14,
        w: 20,
        h: 18,
        label: '',
        iconFrame: 8,
        fillHex: 0x454552,
        depth: 905,
        onClick: () => this.modals.open('settings'),
      }),
    );
    track(
      makeWoodButton(this, {
        x: 458,
        y: 14,
        w: 32,
        h: 18,
        label: 'MENU',
        fontSize: 5,
        depth: 905,
        onClick: () => transitionToScene(this, 'TitleScene', {}, 'bayer'),
      }),
    );

    // Subtle helper prompt above bottom dock
    this.hintTxt = track(
      this.add
        .text(240, 232, t(lang, 'petHint'), pixelTextStyle(6, '#f4e6c8', 2))
        .setOrigin(0.5)
        .setDepth(900)
        .setAlpha(0.92),
    );

    // Bottom cozy wooden action dock (8 crisp buttons incl. Firefly mini-game & Decor shop!)
    const dockG = track(this.add.graphics().setDepth(900));
    drawWoodPanel(dockG, 6, 240, 468, 26, 0x2c1d24, 0x99643c, 0.96);

    const buttons: { label: string; icon: number; fill: number; border?: number; w: number; onClick: () => void }[] = [
      { label: t(lang, 'fish'), icon: 4, fill: 0x2c6e7d, border: 0x8adce3, w: 54, onClick: () => transitionToScene(this, 'FishingScene', {}, 'bayer') },
      { label: t(lang, 'battle'), icon: 3, fill: 0x8c3a32, border: 0xf5c242, w: 60, onClick: () => transitionToScene(this, 'BattleScene', {}, 'bayer') },
      { label: t(lang, 'fireflyBtn'), icon: 9, fill: 0x3b3570, border: 0xffe478, w: 59, onClick: () => transitionToScene(this, 'FireflyScene', {}, 'iris') },
      { label: t(lang, 'wardrobe'), icon: 5, fill: 0x62457a, w: 52, onClick: () => this.modals.open('wardrobe') },
      { label: t(lang, 'cats'), icon: 2, fill: 0x5c3e2e, w: 50, onClick: () => this.modals.open('cats') },
      { label: t(lang, 'decor'), icon: 0, fill: 0x5a6b32, w: 54, onClick: () => this.modals.open('decor') },
      { label: t(lang, 'dex'), icon: 7, fill: 0x3a5a44, w: 60, onClick: () => this.modals.open('fishdex') },
      { label: t(lang, 'trophies'), icon: 6, fill: 0x705626, w: 55, onClick: () => this.modals.open('achievements') },
    ];

    let bx = 13;
    for (const b of buttons) {
      track(
        makeWoodButton(this, {
          x: bx + b.w / 2,
          y: 253,
          w: b.w,
          h: 19,
          label: b.label,
          iconFrame: b.icon,
          fillHex: b.fill,
          hoverHex: Phaser.Display.Color.IntegerToColor(b.fill).brighten(16).color,
          borderHex: b.border ?? 0xb57c49,
          fontSize: 6,
          depth: 910,
          onClick: b.onClick,
        }),
      );
      bx += b.w + 2;
    }

    // Gentle first-time helper tag over Mochi before the player's first pet or catch
    if (store.state.stats.totalPets === 0 && store.state.stats.totalFishCaught === 0) {
      this.createPetMeTag(lang);
    }

    this.refreshHud();
  }

  private createPetMeTag(lang: 'en' | 'vi'): void {
    const hero = this.actors.find((a) => a.isHero);
    const hx = Math.round(hero?.x ?? 160);
    const hy = Math.round((hero?.y ?? 150) - 36);
    const tag = this.add.container(hx, hy).setDepth(360);
    const bg = this.add.graphics();
    bg.fillStyle(0x1c1420, 0.92);
    bg.fillRect(-26, -8, 52, 14);
    bg.fillStyle(0xffc9db, 1);
    bg.fillRect(-25, -7, 50, 12);
    bg.fillStyle(0xfff5f8, 1);
    bg.fillRect(-24, -6, 48, 10);
    // Tiny downward pointer triangle
    bg.fillStyle(0x1c1420, 0.92);
    bg.fillRect(-3, 6, 6, 2);
    bg.fillRect(-1, 8, 2, 2);
    bg.fillStyle(0xfff5f8, 1);
    bg.fillRect(-2, 5, 4, 2);
    bg.fillRect(-1, 7, 2, 1);
    tag.add(bg);
    tag.add(
      this.add
        .text(0, -1, lang === 'vi' ? '♥ NỰNG ĐI!' : '♥ PET ME!', {
          fontFamily: '"Trebuchet MS", "Segoe UI", Tahoma, sans-serif',
          fontSize: '7px',
          fontStyle: 'bold',
          color: '#7a2244',
          resolution: 2,
        })
        .setOrigin(0.5),
    );
    this.petMeTag = tag;
  }

  private dismissPetMeTag(): void {
    if (!this.petMeTag) return;
    const tag = this.petMeTag;
    this.petMeTag = null;
    this.tweens.add({
      targets: tag,
      y: tag.y - 8,
      alpha: 0,
      duration: 200,
      ease: 'Quad.Out',
      onComplete: () => tag.destroy(),
    });
  }

  private setPhotoMode(active: boolean): void {
    if (this.photoModeActive === active) return;
    this.photoModeActive = active;

    if (active && this.modals?.isOpen()) {
      this.modals.close();
    }

    for (const obj of this.hudLayer) {
      if (obj.active) obj.setVisible(!active);
    }
    if (this.petMeTag?.active) {
      this.petMeTag.setVisible(!active);
    }
    setAchievementToastsVisible(this, !active);

    if (this.photoOverlay) {
      this.photoOverlay.destroy(true);
      this.photoOverlay = null;
    }

    if (!active) return;

    const lang = store.state.settings.lang;
    const overlay = this.add.container(0, 0).setDepth(960).setScrollFactor(0);
    const frame = this.add.graphics();

    // Cozy warm cream Polaroid snapshot mat framing the 480x270 canvas
    frame.fillStyle(0xf6ecd6, 1);
    frame.fillRect(0, 0, 480, 9); // top border
    frame.fillRect(0, 0, 10, 270); // left border
    frame.fillRect(470, 0, 10, 270); // right border
    frame.fillRect(0, 241, 480, 29); // classic thick Polaroid bottom chin

    // Subtle warm parchment shadow edge & walnut outer hairline
    frame.lineStyle(1, 0x3b2620, 1);
    frame.strokeRect(0.5, 0.5, 479, 269);
    frame.lineStyle(1, 0xdac7a4, 1);
    frame.strokeRect(9.5, 8.5, 461, 233);
    frame.lineStyle(1, 0x2c1d24, 0.92);
    frame.strokeRect(10.5, 9.5, 459, 231);

    // Cute retro wooden/gold corner photo-mount tabs
    frame.fillStyle(0x6b452e, 0.88);
    frame.fillTriangle(10, 9, 20, 9, 10, 19);
    frame.fillTriangle(470, 9, 460, 9, 470, 19);
    frame.fillTriangle(10, 241, 20, 241, 10, 231);
    frame.fillTriangle(470, 241, 460, 241, 470, 231);
    frame.fillStyle(0xe5b853, 0.85);
    frame.fillRect(11, 10, 2, 2);
    frame.fillRect(467, 10, 2, 2);
    frame.fillRect(11, 238, 2, 2);
    frame.fillRect(467, 238, 2, 2);
    overlay.add(frame);

    // Nostalgic warm bottom-left Polaroid stamp
    const moodLbl = store.state.settings.skyMood.toUpperCase();
    const weatherLbl = getWeatherLabel(store.state.settings.weather, lang).toUpperCase();
    overlay.add(
      this.add
        .text(16, 252, '★ KITTY GARDEN • WHISKERS & WAVES', {
          fontFamily: '"Trebuchet MS", "Segoe UI", Tahoma, sans-serif',
          fontSize: '8px',
          fontStyle: 'bold',
          color: '#4a2f22',
          resolution: 2,
        })
        .setOrigin(0, 0.5),
    );
    overlay.add(
      this.add
        .text(16, 262, `${moodLbl} • ${weatherLbl}`, {
          fontFamily: '"Trebuchet MS", "Segoe UI", Tahoma, sans-serif',
          fontSize: '6px',
          fontStyle: 'bold',
          color: '#8a684d',
          resolution: 2,
        })
        .setOrigin(0, 0.5),
    );

    // Separate action pills group so PNG snapshots capture the pure Polaroid without buttons!
    const btnGroup = this.add.container(0, 0);
    btnGroup.add(
      makeWoodButton(this, {
        x: 374,
        y: 255,
        w: 64,
        h: 17,
        label: lang === 'vi' ? 'LƯU PNG' : 'SAVE PNG',
        fontSize: 5,
        fillHex: 0x3b6b48,
        hoverHex: 0x4d875c,
        borderHex: 0xd9a441,
        depth: 965,
        onClick: () => this.capturePhotoSnapshot(btnGroup),
      }),
    );
    btnGroup.add(
      makeWoodButton(this, {
        x: 438,
        y: 255,
        w: 54,
        h: 17,
        label: lang === 'vi' ? 'THOÁT [P]' : 'EXIT [P]',
        fontSize: 5,
        fillHex: 0x693e2e,
        hoverHex: 0x85503b,
        borderHex: 0xb5865a,
        depth: 965,
        onClick: () => this.setPhotoMode(false),
      }),
    );
    overlay.add(btnGroup);
    this.photoOverlay = overlay;
  }

  private capturePhotoSnapshot(btnGroup: Phaser.GameObjects.Container): void {
    const lang = store.state.settings.lang;
    btnGroup.setVisible(false);

    const restore = () => {
      if (btnGroup.active) btnGroup.setVisible(true);
    };
    const triggerFlash = () => {
      const flash = this.add.rectangle(240, 135, 480, 270, 0xfffdf2, 0.78).setDepth(990).setScrollFactor(0);
      this.tweens.add({
        targets: flash,
        alpha: 0,
        duration: 240,
        ease: 'Quad.Out',
        onComplete: () => flash.destroy(),
      });
      sound.coin();
      spawnFloatingText(
        this,
        240,
        220,
        lang === 'vi' ? '★ ĐÃ LƯU ẢNH PNG!' : '★ SNAPSHOT SAVED!',
        '#ffe88a',
        9,
      );
    };

    try {
      this.game.renderer.snapshot((img) => {
        try {
          if (img instanceof HTMLImageElement && typeof document !== 'undefined') {
            const link = document.createElement('a');
            link.href = img.src;
            link.download = 'kitty-garden-photo.png';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }
        } catch {
          // Graceful no-op in restricted/headless contexts
        }
        restore();
        triggerFlash();
      });
      this.time.delayedCall(350, restore);
    } catch {
      restore();
    }
  }

  private refreshHud(): void {
    if (!this.coinTxt?.active) return;
    const lang = store.state.settings.lang;
    this.coinTxt.setText(`${store.state.coins}g`);
    this.fishTxt.setText(`${totalBagFishCount(store.state)}`);
    this.squadTxt.setText(`${store.state.ownedCats.length}/${CAT_BREEDS.length}`);
    this.hintTxt.setText(t(lang, 'petHint'));
    this.weatherBtnTxt?.setText(getWeatherLabel(store.state.settings.weather, lang).toUpperCase());
    this.moodBtnTxt?.setText(store.state.settings.skyMood.toUpperCase());
  }

  private drawAnimatedPond(tSec: number, dt: number): void {
    const g = this.pondWaterGfx;
    g.clear();

    const mood = store.state.settings.skyMood;
    const isNight = mood === 'night';
    const isSunset = mood === 'sunset';

    // Stepped teal water tiers (SpriteCook multi-layer pond recipe matching Ref #4!)
    const deepCol = isNight ? 0x132b3d : 0x1e4e61;
    const midCol = isNight ? 0x1f455e : 0x2d6f82;
    const shallowCol = isNight ? 0x2e607a : 0x438e9e;
    const reflCol = isSunset ? 0xf5c892 : isNight ? 0x7398c2 : 0x99d6db;

    // Fill stepped pixel scanlines inside organic pond shape
    for (let y = POND_CY - POND_RY + 2; y <= POND_CY + POND_RY - 2; y += 2) {
      const dy = (y - POND_CY) / (POND_RY - 2);
      if (Math.abs(dy) >= 1) continue;
      const halfSpan = Math.sqrt(1 - dy * dy) * (POND_RX - 3);
      const waveL = Math.round(Math.sin(y * 0.14 + 0.5) * 4);
      const waveR = Math.round(Math.cos(y * 0.12 - 0.3) * 4);
      const lx = Math.round(POND_CX - halfSpan + waveL);
      const rx = Math.round(POND_CX + halfSpan + waveR);
      const w = rx - lx;
      if (w <= 4) continue;

      // Base mid teal
      g.fillStyle(midCol, 1);
      g.fillRect(lx, y, w, 2);

      // Northern shore overhanging tree reflection shadow band
      if (y < POND_CY - 22) {
        const sx = Math.round(Math.sin(tSec * 2.4 + y * 0.35) * 2);
        g.fillStyle(deepCol, 0.85);
        g.fillRect(lx + 2, y, Math.max(0, w - 4 + sx), 2);
      }

      // Shallow lighter teal pool center (Ref #4 look!)
      if (y > POND_CY - 24 && y < POND_CY + 30) {
        const innerOff = Math.round(Math.sin(tSec * 2.1 + y * 0.25) * 2);
        const ix = Math.round(lx + w * 0.18 + innerOff);
        const iw = Math.round(w * 0.62);
        g.fillStyle(shallowCol, 0.9);
        g.fillRect(ix, y, iw, 2);
      }

      // Dark tree canopy reflection blob on lower-left pond quadrant (exact Ref #4 touch!)
      if (y > POND_CY + 2 && y < POND_CY + 28) {
        const shift = Math.round(Math.sin(tSec * 2.8 + y * 0.45) * 2);
        const cx = POND_CX - 34 + shift;
        const cw = Math.round(40 - Math.abs(y - (POND_CY + 15)) * 2.2);
        if (cw > 6) {
          g.fillStyle(deepCol, 0.72);
          g.fillRect(cx - cw / 2, y, cw, 2);
        }
      }

      // Lapping bright edge highlight dashes along south rim
      if (y > POND_CY + 28 && (Math.floor(tSec * 3 + y) % 3 === 0)) {
        g.fillStyle(0xdcf5f0, 0.55);
        g.fillRect(lx + 6, y, Math.min(18, w - 12), 1);
      }
    }

    // Scanline-shifted shimmering sky reflection streaks
    g.fillStyle(reflCol, isSunset ? 0.52 : 0.4);
    for (let i = 0; i < 6; i++) {
      const ry = POND_CY - 12 + i * 7;
      const sx = POND_CX + 6 + Math.round(Math.sin(tSec * 2.5 + i * 1.1) * 7);
      const sw = 10 + (i % 3) * 6;
      g.fillRect(sx, ry, sw, 2);
    }

    // Ambient tiny pixel sparkle dots
    g.fillStyle(0xffffff, 0.75);
    for (let i = 0; i < 4; i++) {
      const pulse = Math.sin(tSec * 3.7 + i * 2.1);
      if (pulse > 0.35) {
        g.fillRect(Math.round(POND_CX - 28 + i * 24), Math.round(POND_CY - 8 + (i % 2) * 22), 4, 1);
      }
    }

    // Swimming subtle koi shadows
    for (const f of this.pondFishShadows) {
      f.angle += f.speed * dt;
      const fx = Math.round(POND_CX + Math.cos(f.angle) * f.rx * 0.72);
      const fy = Math.round(POND_CY + Math.sin(f.angle) * f.ry * 0.65);
      g.fillStyle(f.color, 0.55);
      g.fillRect(fx - 3, fy - 1, 6, 3);
      const tx = f.speed > 0 ? fx - 5 : fx + 3;
      g.fillRect(tx, fy + (Math.sin(tSec * 8 + f.angle) > 0 ? -1 : 1), 2, 1);
    }

    // Expanding pixel ring ripples
    this.rippleTimer -= dt;
    if (this.rippleTimer <= 0) {
      this.rippleTimer = 1.4 + Math.random() * 1.8;
      this.ripples.push({
        x: POND_CX + (Math.random() - 0.5) * 96,
        y: POND_CY + (Math.random() - 0.5) * 44,
        r: 2,
        maxR: 12 + Math.random() * 8,
        alpha: 0.72,
      });
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += dt * 11;
      rp.alpha = Math.max(0, 1 - rp.r / rp.maxR) * 0.72;
      if (rp.r >= rp.maxR) {
        this.ripples.splice(i, 1);
        continue;
      }
      g.lineStyle(1, 0xdff7f2, rp.alpha);
      g.strokeEllipse(Math.round(rp.x), Math.round(rp.y), Math.round(rp.r * 2), Math.round(rp.r * 1.1));
    }

    // Bobbing lily pads & swaying cattails
    for (const lp of this.lilyPads) {
      lp.img.y = Math.round(lp.baseY + Math.sin(tSec * 2.0 + lp.phase) * 1.2);
    }
    for (const ct of this.cattails) {
      ct.img.angle = Math.sin(tSec * 2.2 + ct.phase) * 4.5;
    }
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);
    const tSec = time / 1000;

    this.drawAnimatedPond(tSec, dt);
    this.updateSkyTint(tSec);

    const pushers: GrassPusher[] = [];
    const modalOpen = this.modals.isOpen();

    for (const a of this.actors) {
      let mx = 0;
      let my = 0;

      if (a.isHero && !modalOpen) {
        if (this.cursors.left.isDown || this.wasd.A.isDown) mx -= 1;
        if (this.cursors.right.isDown || this.wasd.D.isDown) mx += 1;
        if (this.cursors.up.isDown || this.wasd.W.isDown) my -= 1;
        if (this.cursors.down.isDown || this.wasd.S.isDown) my += 1;

        if (mx !== 0 || my !== 0) {
          a.targetX = null;
          a.targetY = null;
          a.sleeping = false;
          const len = Math.hypot(mx, my);
          a.vx = (mx / len) * 68;
          a.vy = (my / len) * 58;
        } else if (a.targetX !== null && a.targetY !== null) {
          const dx = a.targetX - a.x;
          const dy = a.targetY - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4) {
            a.targetX = null;
            a.targetY = null;
            a.vx = 0;
            a.vy = 0;
          } else {
            a.vx = (dx / dist) * 68;
            a.vy = (dy / dist) * 58;
          }
        } else {
          a.vx = 0;
          a.vy = 0;
        }
      } else {
        // Cozy autonomous wandering & napping AI for companion cats
        a.aiTimer -= dt;
        if (a.aiTimer <= 0) {
          const roll = Math.random();
          if (roll < 0.22) {
            a.sleeping = true;
            a.targetX = null;
            a.targetY = null;
            this.showEmote(a, 4, 3.0);
            a.aiTimer = 3.5 + Math.random() * 3.5;
          } else if (roll < 0.56 && this.decorNodes.length > 0) {
            // Cozy Cat-Decor interaction AI!
            const pick = this.decorNodes[Math.floor(Math.random() * this.decorNodes.length)];
            const def = DECOR_MAP[pick.id];
            a.sleeping = false;
            a.targetX = Phaser.Math.Clamp(pick.x + (Math.random() < 0.5 ? -16 : 16), 24, 456);
            a.targetY = Phaser.Math.Clamp(pick.y + 6, 52, 222);
            const em = def.interaction === 'nap' ? 4 : def.interaction === 'warm' ? 0 : def.interaction === 'play' ? 3 : 2;
            this.showEmote(a, em, 2.4);
            a.aiTimer = 4.0 + Math.random() * 3.0;
          } else if (roll < 0.72) {
            a.sleeping = false;
            a.targetX = null;
            a.targetY = null;
            a.aiTimer = 1.6 + Math.random() * 2.2;
          } else {
            a.sleeping = false;
            const tx = 48 + Math.random() * 365;
            const ty = 64 + Math.random() * 148;
            if (!this.isInsidePond(tx, ty, 12)) {
              a.targetX = tx;
              a.targetY = ty;
            }
            a.aiTimer = 2.5 + Math.random() * 3.5;
          }
        }
        if (a.targetX !== null && a.targetY !== null) {
          const dx = a.targetX - a.x;
          const dy = a.targetY - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4) {
            a.targetX = null;
            a.targetY = null;
            a.vx = 0;
            a.vy = 0;
          } else {
            a.vx = (dx / dist) * 32;
            a.vy = (dy / dist) * 28;
          }
        } else {
          a.vx = 0;
          a.vy = 0;
        }
      }

      const nextX = Phaser.Math.Clamp(a.x + a.vx * dt, 20, 460);
      const nextY = Phaser.Math.Clamp(a.y + a.vy * dt, 46, 224);
      if (!this.isInsidePond(nextX, nextY, 4)) {
        a.x = nextX;
        a.y = nextY;
      } else {
        a.targetX = null;
        a.targetY = null;
        a.vx = 0;
        a.vy = 0;
      }

      if (Math.abs(a.vx) > 2) {
        a.facingRight = a.vx > 0;
        a.rig.setFacing(a.facingRight);
      }

      a.animTimer += dt;
      const speed = Math.hypot(a.vx, a.vy);
      let hopY = 0;
      if (a.sleeping) {
        a.rig.setFrame(5);
        a.zzzTxt.setVisible(true);
        a.zzzTxt.setPosition(Math.round(a.x + 8), Math.round(a.y - 18 + Math.sin(tSec * 2.5) * 2));
      } else {
        a.zzzTxt.setVisible(false);
        if (speed > 4) {
          // 4-step bouncy pixel trot (walk0, walk0+hop, walk1, walk1+hop)
          const step4 = Math.floor(a.animTimer * 10) % 4;
          a.rig.setFrame(step4 < 2 ? 2 : 3);
          hopY = step4 % 2 === 1 ? -1.5 : 0;
        } else {
          a.rig.setFrame(Math.floor(a.animTimer * 2.2) % 2);
          // Occasional spontaneous cozy emote speech bubble!
          a.idleEmoteCd -= dt;
          if (a.idleEmoteCd <= 0 && a.emoteTimer <= 0) {
            a.idleEmoteCd = 7 + Math.random() * 9;
            const bagEmpty = totalBagFishCount(store.state) === 0;
            const choices = bagEmpty ? [1, 2, 5, 3] : [2, 0, 5, 3];
            this.showEmote(a, choices[Math.floor(Math.random() * choices.length)], 2.2);
          }
        }
      }

      // Position emote speech bubble cleanly above cat's hat
      if (a.emoteTimer > 0) {
        a.emoteTimer -= dt;
        a.emoteImg.setPosition(Math.round(a.x), Math.round(a.y - 31 + Math.sin(tSec * 4 + a.hopPhase) * 1.5));
        a.emoteImg.setDepth(Math.round(a.y) + 80);
        if (a.emoteTimer <= 0) a.emoteImg.setVisible(false);
      }

      // Collect hidden tall-grass secrets when any cat walks over them!
      const hitSecret = tryCollectGrassSecret(this.grassSecrets, a.x, a.y, 18);
      if (hitSecret) {
        const lang = store.state.settings.lang;
        if (hitSecret.kind === 'catnip') {
          store.collectGrassSecret(4, 6);
          for (const cid of store.state.ownedCats) {
            if (store.state.cats[cid]) store.state.cats[cid].mood = 100;
          }
          sound.levelUp();
          this.showEmote(a, 0, 2.5);
          spawnParticleBurst(this, hitSecret.x, hitSecret.y - 8, 0, 7, 0xff9ec2, 26, 400);
          spawnFloatingText(this, hitSecret.x, hitSecret.y - 20, `${t(lang, 'secretCatnip')} +♥`, '#9ef5a8', 7);
        } else if (hitSecret.kind === 'beetle') {
          store.collectGrassSecret(hitSecret.value, 2);
          sound.coin();
          this.showEmote(a, 5, 2.5);
          spawnParticleBurst(this, hitSecret.x, hitSecret.y - 8, 2, 6, 0x8ef2ff, 24, 400);
          spawnFloatingText(this, hitSecret.x, hitSecret.y - 20, `${t(lang, 'secretBug')} +${hitSecret.value}g`, '#8ef2ff', 7);
        } else {
          store.collectGrassSecret(hitSecret.value, 1);
          sound.coin();
          this.showEmote(a, 3, 2.2);
          spawnParticleBurst(this, hitSecret.x, hitSecret.y - 8, 5, 5, 0xffe45e, 24, 400);
          spawnFloatingText(this, hitSecret.x, hitSecret.y - 20, `${t(lang, 'secretCoin')} +${hitSecret.value}g`, '#ffd54a', 7);
        }
      }

      // Equipped aura step trail particles!
      const inst = store.state.cats[a.breedId];
      const trail = inst ? TRAIL_MAP[inst.trailId] : undefined;
      if (trail && trail.particleFrame >= 0 && speed > 10) {
        a.trailTimer -= dt;
        if (a.trailTimer <= 0) {
          a.trailTimer = 0.22;
          spawnParticleBurst(this, a.x, a.y - 4, trail.particleFrame, 1, trail.tint, 12, Math.round(a.y) - 1);
        }
      }

      a.rig.container.setPosition(Math.round(a.x), Math.round(a.y + hopY));
      a.rig.container.setDepth(Math.round(a.y));

      pushers.push({ x: a.x, y: a.y, vx: a.vx, vy: a.vy, radius: 19 });
    }

    // Step SpriteCook interactive Y-sorted tall grass (amplified by dynamic weather wind!)
    const windMult = getWeatherWindMultiplier(store.state.settings.weather);
    const rustles = stepGrassTufts(
      this.grassTufts,
      pushers,
      tSec,
      dt,
      (tuft) => {
        sound.grassRustle();
        spawnParticleBurst(this, tuft.x, tuft.y - 8, 1, 1, 0x9ec259, 14, Math.round(tuft.y) + 2);
      },
      windMult,
    );
    if (rustles > 0) store.recordGrassRustle(rustles);

    // Update placed decor warm glow flicker, campfire embers & sakura petals!
    const isNight = store.state.settings.skyMood === 'night';
    for (const dn of this.decorNodes) {
      const def = DECOR_MAP[dn.id];
      if (dn.glow) {
        const baseA = isNight ? 0.36 : store.state.settings.skyMood === 'sunset' ? 0.22 : 0.1;
        dn.glow.setAlpha(baseA + Math.sin(tSec * 5.2 + dn.x) * 0.05);
      }
      if (def.hasEmbers || def.hasPetals) {
        dn.fxTimer -= dt;
        if (dn.fxTimer <= 0) {
          dn.fxTimer = def.hasEmbers ? 0.55 + Math.random() * 0.5 : 1.1 + Math.random() * 0.8;
          spawnParticleBurst(
            this,
            dn.x + (Math.random() - 0.5) * 10,
            dn.y - (def.hasPetals ? 22 : 14),
            def.hasEmbers ? 7 : 4,
            1,
            def.hasEmbers ? 0xffae4a : 0xffc0d8,
            10,
            Math.round(dn.y) + 2,
          );
        }
      }
    }

    // Update & render twinkling hidden secrets inside tall grass tufts!
    stepGrassSecrets(this.grassSecrets, dt);
    this.secretSpawnTimer -= dt;
    if (this.secretSpawnTimer <= 0 && this.grassSecrets.length < 2) {
      this.secretSpawnTimer = 6.5 + Math.random() * 4.5;
      const spawned = spawnGrassSecret(this.nextSecretId++, this.grassTufts, this.grassSecrets);
      if (spawned) this.grassSecrets.push(spawned);
    }
    this.secretGfx.clear();
    for (const sc of this.grassSecrets) {
      const pulse = 0.45 + 0.55 * Math.sin(tSec * 5.5 + sc.phase);
      const col = sc.kind === 'coin' ? 0xffe45e : sc.kind === 'beetle' ? 0x82f0ff : 0x9ef59e;
      const sx = Math.round(sc.x);
      const sy = Math.round(sc.y - 7 + Math.sin(tSec * 3 + sc.phase) * 1.5);
      this.secretGfx.fillStyle(col, pulse * 0.35);
      this.secretGfx.fillRect(sx - 3, sy - 3, 6, 6);
      this.secretGfx.fillStyle(0xffffff, pulse);
      this.secretGfx.fillRect(sx - 2, sy, 5, 1);
      this.secretGfx.fillRect(sx, sy - 2, 1, 5);
    }

    // Update dynamic pixel weather layer & ambient leaping pond koi
    this.weatherLayer.update(tSec, dt);
    this.koiLeapTimer -= dt;
    if (this.koiLeapTimer <= 0) {
      this.koiLeapTimer = 5.2 + Math.random() * 4.5;
      this.triggerLeapingKoi();
    }

    for (let i = 0; i < this.grassTufts.length; i++) {
      const tuft = this.grassTufts[i];
      const spr = this.grassSprites[i];
      spr.setAngle(tuft.lean * 4.2);
      spr.setScale(1 + tuft.trample * 0.16, 1 - tuft.trample * 0.42);
      spr.setPosition(Math.round(tuft.x + tuft.lean * 0.35), Math.round(tuft.y));
    }

    // Drifting leaves & fireflies
    for (const lf of this.leaves) {
      lf.img.x += (lf.vx + Math.sin(tSec * 2 + lf.phase) * 7) * dt;
      lf.img.y += lf.vy * dt;
      lf.img.angle = Math.sin(tSec * 3.4 + lf.phase) * 24;
      if (lf.img.x > 490) lf.img.x = -10;
      if (lf.img.y > 245) {
        lf.img.y = -8;
        lf.img.x = Math.random() * 440;
      }
    }

    const ffVis = store.state.settings.skyMood === 'day' ? 0.22 : store.state.settings.skyMood === 'night' ? 0.95 : 0.65;
    for (const ff of this.fireflies) {
      ff.gfx.setPosition(
        Math.round(ff.baseX + Math.sin(tSec * 1.1 + ff.phase) * 10),
        Math.round(ff.baseY + Math.cos(tSec * 1.4 + ff.phase) * 6),
      );
      ff.gfx.setAlpha(ffVis * (0.35 + 0.65 * Math.max(0, Math.sin(tSec * 2.8 + ff.phase * 2))));
    }

    // Gentle pulsing first-time "PET ME!" tag anchored smoothly over hero cat Mochi
    if (this.petMeTag?.active) {
      if (store.state.stats.totalPets > 0 || store.state.stats.totalFishCaught > 0) {
        this.dismissPetMeTag();
      } else {
        const hero = this.actors.find((a) => a.isHero);
        if (hero) {
          this.petMeTag.setPosition(
            Math.round(hero.x),
            Math.round(hero.y - 36 + Math.sin(tSec * 4.2) * 2.4),
          );
          this.petMeTag.setVisible(!this.photoModeActive && !this.modals.isOpen());
        }
      }
    }
  }
}

function drawPixelOval(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
): void {
  ctx.fillStyle = fill;
  const step = 2;
  for (let dy = -ry; dy <= ry; dy += step) {
    for (let dx = -rx; dx <= rx; dx += step) {
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) {
        ctx.fillRect(Math.round(cx + dx), Math.round(cy + dy), step, step);
      }
    }
  }
}
