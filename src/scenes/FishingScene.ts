import Phaser from 'phaser';
import { BAITS, BAIT_MAP, FISH_CATALOG, FISHING_SPOTS, RARITY_COLOR, RODS, ROD_MAP, type FishDef, type FishingSpotDef } from '../data/fish.ts';
import { t } from '../data/i18n.ts';
import { sound } from '../audio/SoundEngine.ts';
import { ensureBayerSkyTexture } from '../fx/BayerSky.ts';
import { spawnFloatingText, spawnParticleBurst } from '../fx/FloatingText.ts';
import { attachFishingWaterPostFX } from '../fx/PixelShaders.ts';
import { playSceneEnterTransition, transitionToScene, type TransitionStyle } from '../fx/PixelTransition.ts';
import { WeatherLayer } from '../fx/WeatherLayer.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { stepBoids, type Boid } from '../systems/boids.ts';
import {
  computeCatchValues,
  computeSizeCrown,
  createReelState,
  openSunkenTreasure,
  pickFishForSpot,
  rollFishWeight,
  rollShinyVariant,
  rollTreasureHook,
  stepReelMiniGame,
  type ReelState,
  type SizeCrown,
} from '../systems/fishingSim.ts';
import { getFishingLuckBonus, totalBagFishCount } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { store } from '../systems/store.ts';
import { MapModalController } from '../ui/MapModal.ts';
import { bindAchievementToast, createCatRig, drawWoodPanel, makeNineSlicePanel, makePixelText, makeWoodButton, sanitizePixelText, type CatAvatarRig } from '../ui/PixelUi.ts';

type FishPhase = 'idle' | 'charging' | 'casting' | 'waiting' | 'bite' | 'reeling' | 'caught';

const WATER_Y = 138;
const ROD_TIP_X = 94;
const ROD_TIP_Y = 98;

export class FishingScene extends Phaser.Scene {
  private spot!: FishingSpotDef;
  private mapModal!: MapModalController;
  private mobileSyncT = 0;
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
  private alertTxt!: Phaser.GameObjects.BitmapText;
  private statusTxt!: Phaser.GameObjects.BitmapText;
  private coinTxt!: Phaser.GameObjects.BitmapText;
  private bagTxt!: Phaser.GameObjects.BitmapText;
  private catchCard: Phaser.GameObjects.Container | null = null;
  private petals: { img: Phaser.GameObjects.Image; vx: number; vy: number; phase: number }[] = [];
  private ripples: { x: number; y: number; r: number; maxR: number }[] = [];
  private kelpStalks: { x: number; h: number; phase: number; dark: boolean }[] = [];
  private weatherLayer!: WeatherLayer;
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private uiObjects: Phaser.GameObjects.GameObject[] = [];
  private spotPage = 0;
  private spotPillNodes: Phaser.GameObjects.GameObject[] = [];
  private tackleOverlay: Phaser.GameObjects.Container | null = null;
  private rodShaftGfx!: Phaser.GameObjects.Graphics;
  private hookedIsTreasure = false;
  private activeCastBait = BAIT_MAP.none;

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
    this.tackleOverlay = null;
    this.hookedIsTreasure = false;
    this.activeCastBait = BAIT_MAP.none;
    this.ripples = [];
    this.petals = [];
    this.spotPillNodes = [];
    const activeIdx = Math.max(0, FISHING_SPOTS.findIndex((sp) => sp.id === this.spot.id));
    this.spotPage = Math.floor(activeIdx / 4);

    // 4x4 Ordered Bayer-dithered sky (crisp 1x1 native pixel grain matching Ref #3!)
    const skyKey = ensureBayerSkyTexture(this, this.spot.skyPreset, 480, WATER_Y + 6, 1);
    this.add.image(240, (WATER_Y + 6) / 2, skyKey).setDepth(0);

    // Biome-specific horizon silhouettes across all 8 waters!
    const hills = this.add.graphics().setDepth(2);
    const hillCol =
      this.spot.id === 'pond'
        ? 0x4b745d
        : this.spot.id === 'sakura'
          ? 0x996b8f
          : this.spot.id === 'lagoon'
            ? 0x223359
            : this.spot.id === 'moat'
              ? 0x46304c
              : this.spot.id === 'reef'
                ? 0x1c7585
                : this.spot.id === 'glacier'
                  ? 0x365980
                  : this.spot.id === 'volcano'
                    ? 0x3a1c26
                    : 0xb3706e;
    hills.fillStyle(hillCol, 0.92);
    hills.fillRect(0, WATER_Y - 12, 480, 14);
    for (let x = 0; x < 480; x += 4) {
      const h =
        this.spot.id === 'glacier'
          ? Math.round(Math.abs(Math.sin(x * 0.025 + 0.4)) * 20 + Math.abs(Math.cos(x * 0.06)) * 10)
          : this.spot.id === 'volcano'
            ? Math.round(Math.max(0, Math.sin(x * 0.019 + 1.1) * 10 + Math.cos(x * 0.05) * 4))
            : Math.round(Math.max(0, Math.sin(x * 0.018 + 0.8) * 9 + Math.cos(x * 0.043) * 4));
      hills.fillRect(x, WATER_Y - 12 - h, 4, h);
    }
    if (this.spot.id === 'moat') {
      // Distant Gothic castle ramparts across the moat!
      this.add.image(280, WATER_Y - 48, 'bg_castle_far').setScale(0.75).setAlpha(0.78).setDepth(3);
    } else if (this.spot.id === 'lagoon') {
      // Delicate tapered horizontal moon-shimmer pixels hugging the waterline (centered under x=298 moon)
      hills.fillStyle(0xdaf6ff, 0.2);
      hills.fillRect(291, WATER_Y - 6, 14, 1);
      hills.fillStyle(0xc8f2ff, 0.3);
      hills.fillRect(286, WATER_Y - 4, 24, 1);
      hills.fillStyle(0xeafcff, 0.42);
      hills.fillRect(282, WATER_Y - 2, 32, 2);
    } else if (this.spot.id === 'reef') {
      // Distant pearlescent domed spires + curved coral arch + aqua sunbeam reflection
      const spires: readonly [number, number, number][] = [
        [144, 14, 26],
        [164, 10, 18],
        [374, 16, 30],
        [394, 10, 20],
        [432, 12, 22],
      ];
      for (const [sx, sw, sh] of spires) {
        hills.fillStyle(0x28919c, 0.92);
        hills.fillRect(sx, WATER_Y - 10 - sh, sw, sh + 10);
        hills.fillStyle(0x7ee3de, 0.85);
        hills.fillRect(sx + 2, WATER_Y - 12 - sh, Math.max(4, sw - 4), 4);
        hills.fillStyle(0xd8fffa, 0.78);
        hills.fillRect(sx + Math.floor(sw / 2) - 1, WATER_Y - 15 - sh, 2, 3);
      }
      // Stepped curved coral arch (x = 248..324)
      hills.fillStyle(0x227f8c, 0.95);
      for (let dx = -36; dx <= 36; dx += 4) {
        const tNorm = dx / 36;
        const archTop = Math.round((1 - tNorm * tNorm) * 28);
        const thickness = Math.abs(dx) > 22 ? 12 + archTop : 8;
        hills.fillRect(286 + dx, WATER_Y - 12 - archTop, 4, thickness);
      }
      hills.fillStyle(0xaef7f2, 0.36);
      hills.fillRect(256, WATER_Y - 5, 60, 1);
      hills.fillRect(244, WATER_Y - 3, 84, 1);
      hills.fillStyle(0xdffffc, 0.48);
      hills.fillRect(236, WATER_Y - 1, 100, 2);
    } else if (this.spot.id === 'glacier') {
      // Sweeping layered pixel aurora borealis curtain (mint-green 0x66f2c2 + soft-violet 0xb88aff) behind ice peaks
      const aurora = this.add.graphics().setDepth(1);
      for (let ax = 12; ax < 468; ax += 3) {
        const u = (ax - 12) / 456;
        const env = Math.sin(u * Math.PI); // feather smoothly to 0 at left/right edges
        const wave1 = Math.sin(u * Math.PI * 2.3 + 0.4) * 14 + Math.cos(u * Math.PI * 5.1) * 4;
        const baseY = Math.round(62 + wave1 - env * 12);
        const shimmer = 0.65 + 0.35 * Math.sin(ax * 0.17 + 1.2);
        const colH = Math.round((16 + env * 22) * shimmer);
        // Bayer-style subtle vertical dithering offset
        const ditherOff = (ax / 3) % 2 === 0 ? 0 : 2;
        // Soft violet upper veil
        aurora.fillStyle(0xb88aff, 0.16 * env * shimmer);
        aurora.fillRect(ax, baseY - colH - 10 + ditherOff, 3, Math.max(4, Math.round(colH * 0.55)));
        aurora.fillStyle(0xb88aff, 0.08 * env * shimmer);
        aurora.fillRect(ax, baseY - colH - 18, 3, 10);
        // Aqua-teal mid blend
        aurora.fillStyle(0x5adcf0, 0.18 * env * shimmer);
        aurora.fillRect(ax, baseY - Math.round(colH * 0.65) + ditherOff, 3, Math.max(4, Math.round(colH * 0.42)));
        // Radiant mint-green lower curtain edge
        aurora.fillStyle(0x66f2c2, 0.28 * env * shimmer);
        aurora.fillRect(ax, baseY - Math.round(colH * 0.32), 3, Math.max(4, Math.round(colH * 0.34)));
        aurora.fillStyle(0xa8ffe0, 0.34 * env * shimmer);
        aurora.fillRect(ax, baseY - 2, 3, 2);
      }
      // Second faint distant ribbon arcing high across right sky
      for (let ax = 172; ax < 452; ax += 4) {
        const u = (ax - 172) / 280;
        const env = Math.sin(u * Math.PI);
        const ry = Math.round(42 + Math.sin(u * Math.PI * 1.8 - 0.6) * 8);
        const rh = Math.round(8 + env * 12);
        aurora.fillStyle(0xb88aff, 0.13 * env);
        aurora.fillRect(ax, ry - rh, 4, rh);
        aurora.fillStyle(0x66f2c2, 0.18 * env);
        aurora.fillRect(ax, ry - 3, 4, 3);
      }

      // 5 grounded snow-capped crystal ice peaks extending cleanly PAST WATER_Y + 6 behind wave crest!
      const baseBottomY = WATER_Y + 6;
      const peaks: readonly [number, number, number][] = [
        [136, 56, 48],
        [204, 44, 38],
        [292, 72, 58],
        [368, 54, 44],
        [436, 48, 36],
      ];
      for (const [px, pw, ph] of peaks) {
        const topY = WATER_Y - ph;
        const totalH = baseBottomY - topY;
        for (let row = 0; row < totalH; row += 2) {
          const frac = Math.min(1.15, row / Math.max(1, ph));
          const span = Math.max(2, Math.round(frac * pw));
          const left = px - Math.floor(span / 2);
          const ry = topY + row;
          const ridgeSplit = Math.round(span * 0.48 + Math.sin(row * 0.25) * 2);
          const leftW = Math.max(2, Math.min(span, ridgeSplit));
          const rightW = Math.max(0, span - leftW);
          // Crisp dark-ink outline flank pixels above waterline
          if (ry < WATER_Y) {
            hills.fillStyle(0x1c1420, 0.72);
            hills.fillRect(left - 1, ry, 1, 2);
            hills.fillRect(left + span, ry, 1, 2);
          }
          if (row < ph * 0.4) {
            // Sunlit crisp snow-white cap (left bright, right cool pale ice)
            hills.fillStyle(0xf4fcff, 0.98);
            hills.fillRect(left, ry, leftW, 2);
            if (rightW > 0) {
              hills.fillStyle(0xbfe4f7, 0.96);
              hills.fillRect(left + leftW, ry, rightW, 2);
            }
          } else {
            // 2-tone faceted crystal glacier body: pale cyan left, shaded dark-sapphire right
            hills.fillStyle(0x7db8db, 0.96);
            hills.fillRect(left, ry, leftW, 2);
            hills.fillStyle(0xaee0f7, 0.78);
            hills.fillRect(left, ry, Math.max(2, Math.floor(leftW * 0.42)), 2);
            if (rightW > 0) {
              hills.fillStyle(row > ph * 0.78 ? 0x264166 : 0x365b87, 0.98);
              hills.fillRect(left + leftW, ry, rightW, 2);
            }
          }
        }
      }
      // Subtle #1c1420 shoreline base grounding strip right at the waterline
      hills.fillStyle(0x1c1420, 0.65);
      hills.fillRect(92, WATER_Y - 1, 388, 2);
      // Drifting grounded shoreline ice floes hugging WATER_Y
      for (const [fx, fw] of [[120, 38], [240, 46], [390, 42]] as const) {
        hills.fillStyle(0x1c1420, 0.8);
        hills.fillRect(fx - 1, WATER_Y - 1, fw + 2, 3);
        hills.fillStyle(0x78b2d1, 0.94);
        hills.fillRect(fx, WATER_Y - 2, fw, 3);
        hills.fillStyle(0xf2fcff, 0.98);
        hills.fillRect(fx + 2, WATER_Y - 4, fw - 4, 2);
      }
    } else if (this.spot.id === 'volcano') {
      // Smoking basalt caldera silhouette grounded past WATER_Y + 6 with stepped craggy shoulders
      const cx = 316;
      const coneH = 56;
      const topY = WATER_Y - coneH;
      const baseBottomY = WATER_Y + 6;
      // Organic drifting layered dark-ash circular smoke clouds above caldera (drawn behind rim!)
      const puffs: readonly [number, number, number, number, number][] = [
        [cx - 4, topY - 4, 13, 0x3b1c24, 0.56],
        [cx + 6, topY - 8, 15, 0x47232c, 0.48],
        [cx - 10, topY - 10, 11, 0x3f1f28, 0.44],
        [cx + 16, topY - 17, 17, 0x522933, 0.38],
        [cx + 2, topY - 20, 13, 0x4c252f, 0.34],
        [cx + 30, topY - 26, 20, 0x5f313b, 0.28],
        [cx + 46, topY - 33, 18, 0x6b3a44, 0.20],
        [cx + 62, topY - 38, 14, 0x70414a, 0.14],
      ];
      for (const [sx, sy, sr, scol, sa] of puffs) {
        hills.fillStyle(scol, sa);
        hills.fillCircle(sx, sy, sr);
      }
      // Subtle warm amber underglow bouncing off the lowest ash puffs above the molten crater
      hills.fillStyle(0xff7d38, 0.20);
      hills.fillCircle(cx, topY - 3, 12);
      hills.fillStyle(0xffaa4c, 0.14);
      hills.fillCircle(cx + 8, topY - 8, 10);

      // Craggy stepped shoulder ridges framing both flanks of the main caldera
      const shoulders: readonly [number, number, number, number][] = [
        [152, 76, 30, 0x311722],
        [232, 68, 34, 0x2c141f],
        [398, 66, 28, 0x301621],
        [446, 56, 22, 0x361925],
      ];
      for (const [sx, sw, sh, scol] of shoulders) {
        const sTop = WATER_Y - sh;
        for (let row = 0; row < baseBottomY - sTop; row += 2) {
          const jag = Math.round(Math.sin(row * 0.42 + sx) * 2);
          const span = Math.max(6, Math.round((row / Math.max(1, sh)) * sw) + jag);
          const left = sx - Math.floor(span / 2);
          hills.fillStyle(scol, 0.96);
          hills.fillRect(left, sTop + row, span, 2);
          if (row < sh * 0.55) {
            hills.fillStyle(0x4d2632, 0.55);
            hills.fillRect(left, sTop + row, Math.max(2, Math.floor(span * 0.2)), 2);
          }
        }
      }

      // Main stepped basalt caldera cone
      for (let row = 0; row < baseBottomY - topY; row += 2) {
        const stepJag = row > 10 && row < coneH ? Math.round(Math.sin(row * 0.35) * 3) : 0;
        const span = 28 + Math.round((row / coneH) * 124) + stepJag;
        const left = cx - Math.floor(span / 2);
        hills.fillStyle(0x26121c, 0.98);
        hills.fillRect(left, topY + row, span, 2);
        // Subtle warm volcanic rim light on left crag face
        hills.fillStyle(0x4d2430, 0.65);
        hills.fillRect(left, topY + row, Math.max(2, Math.floor(span * 0.14)), 2);
      }
      // Dark shoreline anchor line
      hills.fillStyle(0x1c1420, 0.72);
      hills.fillRect(92, WATER_Y - 1, 388, 2);

      // Glowing molten crater lip & branching lava fissures
      hills.fillStyle(0xff5e24, 0.94);
      hills.fillRect(cx - 13, topY, 26, 3);
      hills.fillRect(cx - 5, topY + 3, 4, 18);
      hills.fillRect(cx - 8, topY + 15, 3, 14);
      hills.fillRect(cx + 3, topY + 7, 3, 24);
      hills.fillRect(cx + 6, topY + 22, 3, 12);
      hills.fillStyle(0xffcc52, 0.96);
      hills.fillRect(cx - 9, topY, 18, 2);
      hills.fillRect(cx - 4, topY + 4, 2, 10);
      hills.fillRect(cx + 3, topY + 9, 2, 12);
      hills.fillStyle(0xff7733, 0.76);
      hills.fillRect(118, WATER_Y - 6, 48, 2);
      hills.fillRect(264, WATER_Y - 5, 96, 2);
      hills.fillRect(398, WATER_Y - 6, 42, 2);
      hills.fillStyle(0xffe082, 0.88);
      hills.fillRect(284, WATER_Y - 4, 56, 1);
      hills.fillStyle(0xff9c42, 0.48);
      hills.fillRect(272, WATER_Y - 2, 80, 2);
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

    // Biome-specific ambient sky particles (petals, pollen, falling snow, rising embers, reef glints)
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
    } else if (this.spot.id === 'glacier') {
      // Pure crisp 2x2 white & ice-blue pixel snowflakes (never warm-centered particles frame 7!)
      const snowKey = 'fx_fishing_snow_2x2';
      if (!this.textures.exists(snowKey)) {
        const stex = this.textures.createCanvas(snowKey, 2, 2);
        if (stex) {
          const sctx = stex.getContext();
          sctx.fillStyle = '#ffffff';
          sctx.fillRect(0, 0, 2, 2);
          stex.refresh();
        }
      }
      const snowPalette = [0xffffff, 0xe8f7ff, 0xc4ebff];
      for (let i = 0; i < 24; i++) {
        const img = this.add
          .image(Math.random() * 480, 24 + Math.random() * (WATER_Y - 26), snowKey)
          .setDepth(28)
          .setTint(snowPalette[i % snowPalette.length])
          .setAlpha(i % 3 === 0 ? 0.96 : 0.78)
          .setScale(i % 5 === 0 ? 1 : 0.75);
        this.petals.push({ img, vx: -5 + Math.random() * 8, vy: 11 + Math.random() * 11, phase: i * 0.7 });
      }
    } else if (this.spot.id === 'volcano') {
      for (let i = 0; i < 16; i++) {
        const col = i % 3 === 0 ? 0xfff08a : i % 3 === 1 ? 0xffa63b : 0xff682c;
        const img = this.add
          .image(Math.random() * 480, 28 + Math.random() * (WATER_Y - 28), 'particles', 7)
          .setDepth(28)
          .setTint(col)
          .setAlpha(0.9)
          .setScale(i % 4 === 0 ? 0.95 : 0.7);
        this.petals.push({ img, vx: 4 - Math.random() * 10, vy: -(12 + Math.random() * 12), phase: i * 0.9 });
      }
    } else if (this.spot.id === 'reef') {
      for (let i = 0; i < 8; i++) {
        const img = this.add
          .image(Math.random() * 480, 28 + Math.random() * (WATER_Y - 30), 'particles', 2)
          .setDepth(28)
          .setTint(0xd8fff8)
          .setAlpha(0.45)
          .setScale(0.75);
        this.petals.push({ img, vx: 8 + Math.random() * 8, vy: -(4 + Math.random() * 5), phase: i });
      }
    }

    this.lineGfx = this.add.graphics().setDepth(30);
    this.uiGfx = this.add.graphics().setDepth(45);
    this.uiObjects = [this.uiGfx];

    this.alertTxt = makePixelText(this, 240, WATER_Y - 22, '', {
      font: 'pixel_lg_outline',
      size: 16,
      color: '#ffe45e',
      originX: 0.5,
      originY: 0.5,
      depth: 55,
    }).setVisible(false);
    this.uiObjects.push(this.alertTxt);

    this.buildHud();
    bindAchievementToast(this, (fn) => store.onAchievement(fn), () => store.state.settings.lang);

    // Dynamic sky weather hitting the water line with surface ripples!
    const wKind = this.spot.id === 'sakura' && store.state.settings.weather === 'clear' ? 'petals' : store.state.settings.weather;
    this.weatherLayer = new WeatherLayer(this, {
      depth: 29,
      maxY: WATER_Y,
      initialWeather: wKind,
      mood:
        this.spot.skyPreset === 'day' || this.spot.skyPreset === 'coral'
          ? 'day'
          : this.spot.skyPreset === 'night' || this.spot.skyPreset === 'aurora'
            ? 'night'
            : 'sunset',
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
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (!this.mapModal?.isOpen()) this.onActionDown();
    });
    this.input.keyboard?.on('keyup-SPACE', () => this.onActionUp());
    this.input.keyboard?.on('keydown-M', () => {
      if (this.mapModal?.isOpen()) this.mapModal.close();
      else this.mapModal?.open('fishing');
      this.pushFishingMobileSnapshot();
    });
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.mapModal?.isOpen()) {
        this.mapModal.close();
        this.pushFishingMobileSnapshot();
      } else {
        transitionToScene(this, 'GardenScene', {}, 'bayer');
      }
    });

    this.mapModal = new MapModalController(this, {
      onGoGarden: () => transitionToScene(this, 'GardenScene', {}, 'bayer'),
      onGoStage: (stageIdx, opts) => {
        transitionToScene(this, 'BattleScene', { stageIdx, endless: Boolean(opts?.endless), bossRush: Boolean(opts?.bossRush) }, 'bayer');
      },
      onGoFishing: (spotId) => {
        store.setSpot(spotId);
        this.scene.restart();
      },
      onMount: (root) => {
        this.cameras.main.ignore(root);
      },
      onClose: () => this.pushFishingMobileSnapshot(),
    });
    this.mobileSyncT = 0;
    const syncFishPortraitHud = () => {
      const showCanvasBar = !mobileBridge.isPortraitActive();
      for (const obj of this.uiObjects) {
        if (!obj.active) continue;
        if (obj === this.uiGfx || obj === this.alertTxt) continue;
        if ('setVisible' in obj) {
          (obj as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible).setVisible(showCanvasBar);
        }
      }
      for (const pill of this.spotPillNodes) {
        if (pill.active && 'setVisible' in pill) {
          (pill as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible).setVisible(showCanvasBar);
        }
      }
      if (this.statusTxt?.active) this.statusTxt.setVisible(showCanvasBar);
    };
    syncFishPortraitHud();
    const unsubFishPortrait = mobileBridge.onPortraitChange(syncFishPortraitHud);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubFishPortrait();
      this.mapModal?.destroy();
    });

    mobileBridge.setScene(
      'FishingScene',
      {
        onReelHold: (held) => {
          sound.unlock();
          if (held) this.onActionDown();
          else this.onActionUp();
        },
        onAction: () => {
          sound.unlock();
          this.onActionDown();
        },
        onCycleSpot: (dir) => {
          sound.unlock();
          const unlocked = FISHING_SPOTS.filter((sp) => store.state.unlockedSpots.includes(sp.id));
          if (unlocked.length <= 1) return;
          const idx = unlocked.findIndex((sp) => sp.id === this.spot.id);
          const next = unlocked[(idx + dir + unlocked.length) % unlocked.length];
          if (next) {
            store.setSpot(next.id);
            this.scene.restart();
          }
        },
        onOpenTackle: () => {
          sound.unlock();
          this.openTackleShop();
          this.pushFishingMobileSnapshot();
        },
        onOpenMap: (tab = 'fishing') => {
          sound.unlock();
          this.mapModal.open(tab);
          this.pushFishingMobileSnapshot();
        },
        onOpenMenu: () => {
          sound.unlock();
          transitionToScene(this, 'GardenScene', {}, 'bayer');
        },
        onCloseOverlay: () => {
          if (this.mapModal?.isOpen()) this.mapModal.close();
          if (this.tackleOverlay) this.openTackleShop();
          this.pushFishingMobileSnapshot();
        },
        onToggleLang: () => {
          store.updateSettings({ lang: store.state.settings.lang === 'en' ? 'vi' : 'en' });
          this.scene.restart();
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
    this.pushFishingMobileSnapshot();

    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || ptr.y < 28 || this.catchCard || this.tackleOverlay || this.mapModal?.isOpen()) return;
      sound.unlock();
      this.onActionDown();
    });
    this.input.on('pointerup', () => this.onActionUp());

    (window as unknown as { __kittyDebug?: unknown }).__kittyDebug = {
      go: (sceneKey: string, payload?: object) => this.scene.start(sceneKey, payload),
      setSpot: (id: FishingSpotDef['id']) => {
        if (!store.state.unlockedSpots.includes(id)) store.state.unlockedSpots.push(id);
        store.setSpot(id);
        this.scene.restart();
      },
      openTackle: () => this.openTackleShop(),
      openMap: () => {
        this.mapModal?.open('fishing');
        this.pushFishingMobileSnapshot();
      },
      startReelDemo: () => {
        this.bobberX = 278;
        this.bobberY = WATER_Y + 34;
        this.hookedFish = pickFishForSpot(this.spot.id, 0);
        const rod = ROD_MAP[store.state.equippedRod] ?? ROD_MAP.bamboo;
        this.reelState = createReelState(this.hookedFish.pullStrength, rod.barBonus);
        this.phase = 'reeling';
        this.statusTxt.setText(sanitizePixelText(t(store.state.settings.lang, 'reelHoldHint')));
      },
      treasureDemo: () => {
        const tier = Math.max(0, FISHING_SPOTS.findIndex((sp) => sp.id === this.spot.id));
        const loot = openSunkenTreasure(tier, () => 0.72);
        this.showTreasurePopup(loot, false);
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

    // Fishing rod shaft tinted to equipped rod tier!
    this.rodShaftGfx = this.add.graphics().setDepth(19);
    this.redrawRodShaft();
  }

  private redrawRodShaft(): void {
    const rod = ROD_MAP[store.state.equippedRod] ?? ROD_MAP.bamboo;
    const col = Phaser.Display.Color.HexStringToColor(rod.colorHex).color;
    this.rodShaftGfx.clear();
    this.rodShaftGfx.lineStyle(2, 0x1c1420, 1);
    this.rodShaftGfx.lineBetween(64, 113, ROD_TIP_X, ROD_TIP_Y);
    this.rodShaftGfx.lineStyle(1, col, 1);
    this.rodShaftGfx.lineBetween(64, 113, ROD_TIP_X, ROD_TIP_Y);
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
      const spr = this.add.image(fx, fy, def.sheet ?? 'fish_sheet', def.frame).setDepth(15).setAlpha(0.94);
      if (def.rarity === 'legendary') spr.setScale(1.14);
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
    this.uiObjects.push(g);

    const homeBtn = makeWoodButton(this, {
      x: 34,
      y: 15,
      w: 48,
      h: 16,
      label: `◀ ${lang === 'vi' ? 'VƯỜN' : 'HOME'}`,
      fontSize: 5,
      fillHex: 0x3b6944,
      depth: 95,
      onClick: () => transitionToScene(this, 'GardenScene', {}, 'bayer'),
    });
    this.uiObjects.push(homeBtn);

    // 8 unlockable biome spots in 2 crisp 4-spot pages ([60..306] between HOME & TACKLE, exact ls=0!)
    const totalSpotPages = Math.max(1, Math.ceil(FISHING_SPOTS.length / 4));
    const prevSpotBtn = makeWoodButton(this, {
      x: 67,
      y: 15,
      w: 14,
      h: 16,
      label: '◀',
      fontSize: 5,
      fillHex: 0x45353a,
      hoverHex: 0x634b52,
      borderHex: 0xb57c49,
      depth: 95,
      onClick: () => {
        this.spotPage = (this.spotPage - 1 + totalSpotPages) % totalSpotPages;
        this.renderSpotPills();
      },
    });
    const nextSpotBtn = makeWoodButton(this, {
      x: 299,
      y: 15,
      w: 14,
      h: 16,
      label: '▶',
      fontSize: 5,
      fillHex: 0x45353a,
      hoverHex: 0x634b52,
      borderHex: 0xb57c49,
      depth: 95,
      onClick: () => {
        this.spotPage = (this.spotPage + 1) % totalSpotPages;
        this.renderSpotPills();
      },
    });
    this.uiObjects.push(prevSpotBtn, nextSpotBtn);
    this.renderSpotPills();

    // Tackle Shop button (5 Rods & 4 Baits!)
    const tackleBtn = makeWoodButton(this, {
      x: 336,
      y: 15,
      w: 56,
      h: 16,
      label: lang === 'vi' ? 'ĐỒ CÂU' : 'TACKLE',
      fontSize: 5,
      fillHex: 0x7c5729,
      borderHex: 0xf5c242,
      depth: 95,
      onClick: () => this.openTackleShop(),
    });
    this.uiObjects.push(tackleBtn);

    const coinIcon = this.add.image(374, 15, 'icons', 0).setScale(0.68).setDepth(95);
    this.coinTxt = makePixelText(this, 382, 15, `${store.state.coins}g`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffd54a',
      originX: 0,
      originY: 0.5,
      depth: 95,
    });
    const bagIcon = this.add.image(432, 15, 'icons', 1).setScale(0.68).setDepth(95);
    this.bagTxt = makePixelText(this, 441, 15, `${totalBagFishCount(store.state)}`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#9ce8f0',
      originX: 0,
      originY: 0.5,
      depth: 95,
    });
    this.uiObjects.push(coinIcon, this.coinTxt, bagIcon, this.bagTxt);

    // Subtle sunken decorative chest glinting on seabed floor (world camera!)
    if (this.textures.exists('treasure_chest')) {
      this.add.image(422, 248, 'treasure_chest', 0).setScale(0.75).setAlpha(0.65).setDepth(13);
    }

    this.statusTxt = makePixelText(this, 240, 258, t(lang, 'castHint'), {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4d8',
      originX: 0.5,
      originY: 0.5,
      depth: 95,
    });
    this.uiObjects.push(this.statusTxt);
  }

  private renderSpotPills(): void {
    for (const old of this.spotPillNodes) {
      const idx = this.uiObjects.indexOf(old);
      if (idx >= 0) this.uiObjects.splice(idx, 1);
      old.destroy();
    }
    this.spotPillNodes = [];

    const lang = store.state.settings.lang;
    const shortLabels: Record<FishingSpotDef['id'], [string, string]> = {
      harbor: ['Cove', 'Vịnh'],
      pond: ['Pond', 'Ao'],
      sakura: ['Sakura', 'Đào'],
      lagoon: ['Lagoon', 'Trăng'],
      moat: ['Moat', 'Hào'],
      reef: ['Reef', 'San Hô'],
      glacier: ['Fjord', 'Băng'],
      volcano: ['Lava', 'Lửa'],
    };

    const pageSlice = FISHING_SPOTS.slice(this.spotPage * 4, this.spotPage * 4 + 4);
    pageSlice.forEach((sp, idx) => {
      const unlocked = store.state.unlockedSpots.includes(sp.id);
      const active = sp.id === this.spot.id;
      const label = unlocked ? shortLabels[sp.id][lang === 'vi' ? 1 : 0] : '';
      const pillBtn = makeWoodButton(this, {
        x: 102 + idx * 54,
        y: 15,
        w: 52,
        h: 16,
        label,
        fontSize: 5,
        fillHex: active ? 0x2e7588 : unlocked ? 0x45353a : 0x2b2430,
        hoverHex: unlocked ? 0x5c474e : 0x3d3345,
        borderHex: active ? 0xf5c242 : unlocked ? 0x8a5d3b : 0x8c8290,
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
      if (!unlocked) {
        // Tiny crisp hand-pixelled muted padlock icon + price (never a scary delete "[X]"!)
        const priceStr = `${sp.unlockCost}g`;
        const priceW = priceStr.length * 5;
        const totalW = 6 + 3 + priceW;
        const lx = -Math.round(totalW / 2);
        const lockGfx = this.add.graphics();
        lockGfx.fillStyle(0x18121f, 1);
        lockGfx.fillRect(lx + 1, -4, 4, 3);
        lockGfx.fillRect(lx, -1, 6, 5);
        lockGfx.fillStyle(0xb5a8bc, 1);
        lockGfx.fillRect(lx + 2, -3, 2, 1);
        lockGfx.fillRect(lx + 1, -2, 1, 1);
        lockGfx.fillRect(lx + 4, -2, 1, 1);
        lockGfx.fillStyle(0x2b2430, 1);
        lockGfx.fillRect(lx + 2, -2, 2, 1);
        lockGfx.fillStyle(0xa8927c, 1);
        lockGfx.fillRect(lx + 1, 0, 4, 3);
        lockGfx.fillStyle(0xd8c6b0, 1);
        lockGfx.fillRect(lx + 1, 0, 4, 1);
        lockGfx.fillStyle(0x18121f, 1);
        lockGfx.fillRect(lx + 2, 1, 2, 1);
        const priceTxt = makePixelText(this, lx + 8, -1, priceStr, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#d8ccd8',
          originX: 0,
          originY: 0.5,
          letterSpacing: 0,
        });
        pillBtn.add([lockGfx, priceTxt]);
      }
      this.uiObjects.push(pillBtn);
      this.spotPillNodes.push(pillBtn);
      // Keep dynamically paged spot pills strictly on un-shaded uiCam!
      if (this.uiCam) {
        this.cameras.main.ignore(pillBtn);
      }
    });
  }

  private openTackleShop(): void {
    if (this.tackleOverlay) {
      this.tackleOverlay.destroy(true);
      this.tackleOverlay = null;
      return;
    }
    const lang = store.state.settings.lang;
    const root = this.add.container(0, 0).setDepth(240);
    this.cameras.main.ignore(root);
    this.tackleOverlay = root;

    const dim = this.add.rectangle(240, 135, 480, 270, 0x0e0a14, 0.6).setInteractive();
    dim.on('pointerup', () => this.openTackleShop());
    root.add(dim);

    root.add(this.add.rectangle(240, 134, 412, 200, 0, 0).setInteractive());
    root.add(makeNineSlicePanel(this, 34, 34, 412, 200, 0));

    root.add(
      makePixelText(this, 48, 43, `${t(lang, 'tackleShop')} • ${store.state.coins}g`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe794',
      }),
    );
    root.add(
      makeWoodButton(this, {
        x: 426,
        y: 49,
        w: 18,
        h: 16,
        label: 'X',
        fontSize: 6,
        fillHex: 0x8c3535,
        onClick: () => this.openTackleShop(),
      }),
    );

    // Left column: 5 Rods
    root.add(
      makePixelText(this, 48, 59, t(lang, 'rods'), {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#9ce8f0',
      }),
    );
    RODS.forEach((rod, idx) => {
      const ry = 74 + idx * 30;
      const owned = store.state.ownedRods.includes(rod.id);
      const eq = store.state.equippedRod === rod.id;
      const canBuy = store.state.coins >= rod.cost;
      const rg = this.add.graphics();
      rg.fillStyle(eq ? 0x2f5f4e : 0x1c2630, 1);
      rg.fillRect(46, ry, 188, 26);
      rg.lineStyle(1, eq ? 0xf5c242 : 0x5c7587, 1);
      rg.strokeRect(46.5, ry + 0.5, 187, 25);
      // Colored rod stripe swatch
      rg.fillStyle(Phaser.Display.Color.HexStringToColor(rod.colorHex).color, 1);
      rg.fillRect(49, ry + 4, 5, 18);
      root.add(rg);

      root.add(
        makePixelText(this, 58, ry + 2, lang === 'vi' ? rod.nameVi : rod.name, {
          font: 'pixel_sm_outline',
          size: 13,
          color: eq ? '#ffe794' : '#eef7fa',
        }),
      );
      root.add(
        makePixelText(
          this,
          58,
          ry + 13,
          `+${Math.round(rod.luckBonus * 100)}% luck • x${rod.reelSpeedMult.toFixed(2)} reel`,
          {
            font: 'pixel_sm_outline',
            size: 13,
            color: '#a8d1de',
          },
        ),
      );
      root.add(
        makeWoodButton(this, {
          x: 210,
          y: ry + 13,
          w: 40,
          h: 16,
          label: eq ? '✓' : owned ? t(lang, 'equip') : `${rod.cost}g`,
          fontSize: 5,
          fillHex: eq ? 0x2f6b3c : owned ? 0x3b6882 : canBuy ? 0x8f6624 : 0x3a3538,
          onClick: () => {
            const res = store.buyOrEquipRod(rod.id);
            if (res.ok) {
              if (res.bought) sound.coin();
              this.redrawRodShaft();
              this.refreshHud();
              this.openTackleShop();
              this.openTackleShop();
            }
          },
        }),
      );
    });

    // Right column: 4 Baits
    root.add(
      makePixelText(this, 250, 59, t(lang, 'bait'), {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd580',
      }),
    );
    BAITS.forEach((b, idx) => {
      const by = 74 + idx * 36;
      const qty = b.id === 'none' ? 999 : store.state.baitBag[b.id] ?? 0;
      const act = store.state.activeBait === b.id;
      const canBuy = b.id !== 'none' && store.state.coins >= b.packCost;
      const bg = this.add.graphics();
      bg.fillStyle(act ? 0x3e5234 : 0x1c2630, 1);
      bg.fillRect(246, by, 188, 31);
      bg.lineStyle(1, act ? 0xf5c242 : 0x5c7587, 1);
      bg.strokeRect(246.5, by + 0.5, 187, 30);
      bg.fillStyle(Phaser.Display.Color.HexStringToColor(b.colorHex).color, 1);
      bg.fillRect(250, by + 10, 7, 10);
      root.add(bg);

      const qLabel = b.id === 'none' ? '' : ` (x${qty})`;
      root.add(
        makePixelText(this, 261, by + 3, `${lang === 'vi' ? b.nameVi : b.name}${qLabel}`, {
          font: 'pixel_sm_outline',
          size: 13,
          color: act ? '#ffe794' : '#eef7fa',
        }),
      );
      const chestLbl = lang === 'vi' ? 'rương' : 'chest';
      const sub =
        b.id === 'none'
          ? lang === 'vi' ? 'Câu tự nhiên' : 'No bonus'
          : `+${Math.round(b.shinyBonus * 100)}%★ +${Math.round(b.chestBonus * 100)}% ${chestLbl}`;
      root.add(
        makePixelText(this, 261, by + 16, sub, {
          font: 'pixel_sm_outline',
          size: 13,
          color: '#c8e0b8',
        }),
      );

      if (b.id !== 'none') {
        root.add(
          makeWoodButton(this, {
            x: 377,
            y: by + 16,
            w: 30,
            h: 16,
            label: act ? '✓' : 'USE',
            fontSize: 5,
            fillHex: act ? 0x2f6b3c : qty > 0 ? 0x3b6882 : 0x363235,
            onClick: () => {
              if (qty <= 0) return;
              store.selectBait(b.id);
              this.openTackleShop();
              this.openTackleShop();
            },
          }),
        );
        root.add(
          makeWoodButton(this, {
            x: 412,
            y: by + 16,
            w: 34,
            h: 16,
            label: `${b.packCost}g`,
            fontSize: 5,
            fillHex: canBuy ? 0x8f6624 : 0x363235,
            onClick: () => {
              if (store.buyBaitPack(b.id)) {
                sound.coin();
                this.refreshHud();
                this.openTackleShop();
                this.openTackleShop();
              }
            },
          }),
        );
      } else {
        root.add(
          makeWoodButton(this, {
            x: 407,
            y: by + 16,
            w: 44,
            h: 16,
            label: act ? '✓' : 'USE',
            fontSize: 5,
            fillHex: act ? 0x2f6b3c : 0x3b6882,
            onClick: () => {
              store.selectBait('none');
              this.openTackleShop();
              this.openTackleShop();
            },
          }),
        );
      }
    });
  }

  private refreshHud(): void {
    this.coinTxt.setText(sanitizePixelText(`${store.state.coins}g`));
    this.bagTxt.setText(sanitizePixelText(`${totalBagFishCount(store.state)}`));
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
    const usedBaitId = store.consumeBait();
    this.activeCastBait = BAIT_MAP[usedBaitId] ?? BAIT_MAP.none;
    const rod = ROD_MAP[store.state.equippedRod] ?? ROD_MAP.bamboo;
    const luck = getFishingLuckBonus(store.state);

    this.hookedIsTreasure = rollTreasureHook(this.activeCastBait.chestBonus);
    this.hookedFish = pickFishForSpot(this.spot.id, luck);
    const pull = this.hookedIsTreasure ? 0.62 : this.hookedFish.pullStrength;
    this.reelState = createReelState(pull, rod.barBonus);
    this.phase = 'reeling';
    this.alertTxt.setVisible(false);
    this.ripples.push({ x: this.bobberX, y: WATER_Y + 1, r: 3, maxR: 26 });
    spawnParticleBurst(this, this.bobberX, WATER_Y, this.hookedIsTreasure ? 2 : 3, 6, this.hookedIsTreasure ? 0xffe45e : 0xe8f9ff, 26, 40);
    sound.waterPlop();
    const lang = store.state.settings.lang;
    this.statusTxt.setText(sanitizePixelText(t(lang, 'reelHoldHint')));
  }

  private showTreasurePopup(loot: ReturnType<typeof openSunkenTreasure>, persist = true): void {
    this.phase = 'caught';
    const lang = store.state.settings.lang;
    if (persist) {
      store.recordTreasure(loot.coins, loot.bonusBaitId, loot.bonusBaitQty);
    }
    sound.victory();
    spawnParticleBurst(this, 240, 120, 5, 14, 0xffe45e, 46, 150);

    const card = this.add.container(240, 134).setDepth(210);
    this.cameras.main.ignore(card);
    this.catchCard = card;

    card.add(makeNineSlicePanel(this, -116, -62, 232, 124, 2));

    card.add(
      makePixelText(this, 0, -48, `✨ ${t(lang, 'treasureFound')} ✨`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd54a',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    const chest = this.add.image(0, -19, 'treasure_chest', 0).setScale(2.1);
    card.add(chest);
    this.time.delayedCall(260, () => chest.active && chest.setFrame(1));

    card.add(
      makePixelText(this, 0, 9, lang === 'vi' ? loot.titleVi : loot.title, {
        font: 'pixel_lg_outline',
        size: 16,
        color: '#ffe891',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    const baitDef = BAIT_MAP[loot.bonusBaitId];
    const baitName = lang === 'vi' ? baitDef.nameVi : baitDef.name;
    card.add(
      makePixelText(this, 0, 24, `+${loot.coins}g • +${loot.bonusBaitQty} ${baitName}`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#a8f2c2',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    card.add(
      makeWoodButton(this, {
        x: 0,
        y: 46,
        w: 112,
        h: 19,
        label: t(lang, 'keepCast'),
        fontSize: 6,
        fillHex: 0x3b7854,
        borderHex: 0xf5c242,
        onClick: () => {
          card.destroy(true);
          this.catchCard = null;
          this.phase = 'idle';
          this.catRig.setFrame(0);
          this.statusTxt.setText(sanitizePixelText(t(lang, 'castHint')));
          this.refreshHud();
        },
      }),
    );

    card.setScale(0.75);
    this.tweens.add({ targets: card, scale: 1, duration: 200, ease: 'Back.Out' });
    this.refreshHud();
  }

  private showCatchPopup(
    fish: FishDef,
    weight: number,
    perfect: boolean,
    isNew: boolean,
    isRecord: boolean,
    isShiny = false,
    crown: SizeCrown = 'M',
  ): void {
    this.phase = 'caught';
    const lang = store.state.settings.lang;
    const isRare = isShiny || fish.rarity === 'rare' || fish.rarity === 'legendary';
    const vals = computeCatchValues(fish, isShiny, crown);
    sound.fishCatch(isRare);
    spawnParticleBurst(this, 240, 124, 2, isRare ? 14 : 7, isShiny ? 0xffe45e : 0xaef5ff, 46, 150);

    const card = this.add.container(240, 134).setDepth(200);
    this.cameras.main.ignore(card);
    this.catchCard = card;

    card.add(makeNineSlicePanel(this, -118, -68, 236, 136, 2));

    const tags: string[] = [];
    if (isShiny) tags.push(`★ ${t(lang, 'shinyTag')}`);
    if (crown === 'KING') tags.push('★ KING');
    if (isNew) tags.push(t(lang, 'newSpecies'));
    if (perfect) tags.push('PERFECT');
    else if (isRecord && !isNew) tags.push(t(lang, 'record'));
    card.add(
      makePixelText(this, 0, -53, tags.length ? tags.slice(0, 3).join(' • ') : fish.rarity.toUpperCase(), {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffd54a',
        originX: 0.5,
        originY: 0.5,
      }),
    );

    const spr = this.add.image(0, -25, fish.sheet ?? 'fish_sheet', fish.frame).setScale(2.4);
    if (isShiny) spr.setTint(0xffe97d);
    card.add(spr);
    this.tweens.add({ targets: spr, y: -29, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    const name = lang === 'vi' ? fish.nameVi : fish.name;
    card.add(
      makePixelText(this, 0, 1, name, {
        font: 'pixel_lg_outline',
        size: 16,
        color: isShiny ? '#ffe770' : RARITY_COLOR[fish.rarity],
        originX: 0.5,
        originY: 0.5,
      }),
    );
    card.add(
      makePixelText(this, 0, 15, `${weight.toFixed(2)}kg [${crown}] • ${vals.sellValue}g • +${vals.xpValue}XP`, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#e8f4f8',
        originX: 0.5,
        originY: 0.5,
      }),
    );
    card.add(
      makePixelText(this, 0, 29, lang === 'vi' ? fish.flavorVi : fish.flavor, {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#b8cdd4',
        originX: 0.5,
        originY: 0.5,
        maxWidth: 212,
        align: 'center',
        lineSpacing: -1,
      }),
    );

    const closeCard = () => {
      card.destroy(true);
      this.catchCard = null;
      this.phase = 'idle';
      this.catRig.setFrame(0);
      this.statusTxt.setText(sanitizePixelText(t(lang, 'castHint')));
      this.refreshHud();
    };

    card.add(
      makeWoodButton(this, {
        x: -54,
        y: 50,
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
        y: 50,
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
      const stride = f.def.sheet === 'fish_sheet_3' ? 16 : 12;
      const animRow = Math.sin(f.boid.phase * 1.6) > 0 ? 0 : stride;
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
      if (pt.img.x < -10) pt.img.x = 488;
      if (pt.vy >= 0 && pt.img.y > WATER_Y + 4) {
        pt.img.y = 24;
        pt.img.x = Math.random() * 460;
      } else if (pt.vy < 0 && pt.img.y < 22) {
        pt.img.y = WATER_Y - 2;
        pt.img.x = Math.random() * 460;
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
        const curBait = BAIT_MAP[store.state.activeBait] ?? BAIT_MAP.none;
        const waitMult = store.state.activeBait !== 'none' && (store.state.baitBag[store.state.activeBait] ?? 0) > 0 ? curBait.waitMult : 1;
        this.waitTimer = (1.3 + Math.random() * 2.1) * waitMult;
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
        this.alertTxt.setText(sanitizePixelText(t(store.state.settings.lang, 'biteAlert'))).setPosition(Math.round(this.bobberX), WATER_Y - 22).setVisible(true);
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
      const rod = ROD_MAP[store.state.equippedRod] ?? ROD_MAP.bamboo;
      stepReelMiniGame(this.reelState, isHolding, this.hookedIsTreasure ? 0.62 : this.hookedFish.pullStrength, dt, Math.random, rod.reelSpeedMult);
      this.catRig.setFrame(isHolding ? 4 : 2);
      const depthPx = (1 - this.reelState.progress) * 74;
      this.bobberY = WATER_Y + 6 + depthPx + Math.sin(tSec * 18) * 1.5;
      this.drawFishingLineAndBobber(tSec, true);
      this.drawReelGauge(this.reelState, this.hookedFish);

      if (this.reelState.status === 'caught') {
        if (this.hookedIsTreasure) {
          const tier = Math.max(0, FISHING_SPOTS.findIndex((sp) => sp.id === this.spot.id));
          this.showTreasurePopup(openSunkenTreasure(tier));
        } else {
          const fish = this.hookedFish;
          const perfect = this.reelState.perfectSoFar;
          const weight = rollFishWeight(fish, perfect);
          const crown = computeSizeCrown(fish, weight);
          const isShiny = rollShinyVariant(getFishingLuckBonus(store.state), this.activeCastBait.shinyBonus);
          const rec = store.catchFish(fish.id, weight, isShiny, crown);
          const bonusCoins = isShiny ? Math.round(fish.sellValue * 1.2) : 0;
          if (bonusCoins > 0) store.addCoins(bonusCoins);
          this.showCatchPopup(fish, weight, perfect, rec.isNewSpecies, rec.isNewRecord, isShiny, crown);
        }
      } else if (this.reelState.status === 'escaped') {
        this.phase = 'idle';
        this.catRig.setFrame(0);
        spawnFloatingText(this, this.bobberX, WATER_Y - 14, t(store.state.settings.lang, 'gotAway'), '#ff9b9b', 8);
        this.statusTxt.setText(sanitizePixelText(t(store.state.settings.lang, 'castHint')));
      }
    }

    this.mobileSyncT -= dt;
    if (this.mobileSyncT <= 0) {
      this.mobileSyncT = 0.1;
      this.pushFishingMobileSnapshot();
    }
  }

  private pushFishingMobileSnapshot(): void {
    const lang = store.state.settings.lang;
    const spotName = lang === 'vi' ? this.spot.nameVi : this.spot.name;
    const mapOpen = this.mapModal?.isOpen() ?? false;
    const overlayOpen = mapOpen || Boolean(this.tackleOverlay) || Boolean(this.catchCard);
    const focusX =
      this.phase === 'reeling' || this.phase === 'waiting' || this.phase === 'bite' || this.phase === 'casting'
        ? this.bobberX
        : 170;
    const actionText =
      this.phase === 'bite'
        ? lang === 'vi'
          ? 'CẮN CÂU! BẤM KÉO!'
          : 'BITE! TAP TO HOOK!'
        : this.phase === 'reeling'
          ? lang === 'vi'
            ? 'GIỮ ĐỂ KÉO LÊN!'
            : 'HOLD TO REEL UP!'
          : this.phase === 'charging'
            ? lang === 'vi'
              ? 'THẢ ĐỂ QUĂNG CẦN!'
              : 'RELEASE TO CAST!'
            : t(lang, 'portraitCast');

    mobileBridge.updateHud({
      lang,
      coins: store.state.coins,
      fishCount: totalBagFishCount(store.state),
      ownedCats: store.state.ownedCats.length,
      zoneLabel: spotName,
      mapOpen,
      modalOpen: Boolean(this.tackleOverlay),
      forceFit: overlayOpen,
      focusNormX: Phaser.Math.Clamp(focusX / 480, 0.22, 0.78),
      actionLabel: actionText,
      fishing: {
        spotId: this.spot.id,
        spotName,
        phase: this.phase,
        actionText,
      },
    });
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

    // Player green sweet-spot bar (pattern-coded when colorblindBar accessibility toggle is ON!)
    const bh = Math.round(rs.barHeight * trackH);
    const barCenterY = gy + Math.round((1 - rs.barPos) * trackH);
    const barTop = Math.round(barCenterY - bh / 2);
    const inside = Math.abs(rs.fishPos - rs.barPos) <= rs.barHeight * 0.5 + 0.03;
    const cbMode = Boolean(store.state.settings.colorblindBar);
    this.uiGfx.fillStyle(cbMode ? (inside ? 0x38bdf8 : 0xf59e0b) : inside ? 0x62d96b : 0xd9a84e, 0.94);
    this.uiGfx.fillRect(gx + 1, barTop, 12, bh);
    if (cbMode) {
      this.uiGfx.fillStyle(inside ? 0xffffff : 0x1c1420, 0.55);
      for (let sy = barTop + 2; sy < barTop + bh - 1; sy += 4) {
        this.uiGfx.fillRect(gx + 2, sy, inside ? 10 : 6, 1);
      }
      this.uiGfx.lineStyle(1, 0xffffff, inside ? 0.95 : 0.45);
      this.uiGfx.strokeRect(gx + 1, barTop, 12, bh);
    } else {
      this.uiGfx.fillStyle(0xeaffea, 0.55);
      this.uiGfx.fillRect(gx + 2, barTop + 1, 2, Math.max(2, bh - 2));
    }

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
