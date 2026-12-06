/**
 * Thin Phaser 3.90 renderer for Kitty Garden v3 Top-Down Action RPG (Milestone M1).
 * Owns ZERO combat/collision math — delegates 100% of simulation to `src/v3/systems/combatSim.ts`
 * and 100% of crisp HUD / floating touch UI to `src/v3/ui/V3HudShell.ts`.
 *
 * Designed to stay under ~650 lines per `docs/v3/ARCHITECTURE.md` anti-monolith rule.
 */
import Phaser from 'phaser';
import { sound } from '../../audio/SoundEngine.ts';
import { CAT_BREED_MAP } from '../../data/cats.ts';
import { spawnFloatingText, spawnParticleBurst } from '../../fx/FloatingText.ts';
import { playSceneEnterTransition, transitionToScene } from '../../fx/PixelTransition.ts';
import { platform } from '../../platform/PlatformAdapter.ts';
import { createGrassTuft, stepGrassTufts, type GrassTuftState } from '../../systems/grassPhysics.ts';
import { store } from '../../systems/store.ts';
import { createCatRig, type CatAvatarRig } from '../../ui/PixelUi.ts';
import { buildCh1MeadowSlice, type V3InteractableDef } from '../data/ch1Regions.ts';
import { V3_DEFAULT_PARTY, V3_HERO_CONFIG, V3_MYTHIC_PARTY } from '../data/skills.ts';
import {
  createV3SimState,
  resetM1Encounters,
  setV3Party,
  stepV3Sim,
  triggerBossPreview,
  type V3CombatEvent,
  type V3CompanionState,
  type V3EnemyState,
  type V3SimState,
} from '../systems/combatSim.ts';
import { TILE_SIZE, TileKind, getTile } from '../systems/worldGrid.ts';
import { V3HudShell } from '../ui/V3HudShell.ts';

interface CompanionVisual {
  id: string;
  shadow: Phaser.GameObjects.Ellipse;
  rig?: CatAvatarRig;
  customSprite?: Phaser.GameObjects.Image;
  hpGfx: Phaser.GameObjects.Graphics;
  animT: number;
}

interface EnemyVisual {
  shadow: Phaser.GameObjects.Ellipse;
  sprite: Phaser.GameObjects.Image;
  hpGfx: Phaser.GameObjects.Graphics;
  animT: number;
}

interface InteractableVisual {
  def: V3InteractableDef;
  sprite: Phaser.GameObjects.GameObject;
  marker?: Phaser.GameObjects.Text;
  ring: Phaser.GameObjects.Ellipse;
  baseY: number;
}

const VIRTUAL_H = 270;

export class WorldScene extends Phaser.Scene {
  private sim!: V3SimState;
  private hud!: V3HudShell;
  private heroRig!: CatAvatarRig;
  private heroShadow!: Phaser.GameObjects.Ellipse;
  private heroAnimT = 0;

  private companionVis = new Map<number, CompanionVisual>();
  private enemyVis = new Map<string, EnemyVisual>();
  private interactVis: InteractableVisual[] = [];
  private grassTufts: GrassTuftState[] = [];
  private grassSprites: Phaser.GameObjects.Image[] = [];

  private waterGfx!: Phaser.GameObjects.Graphics;
  private telegraphGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;
  private fireGfx!: Phaser.GameObjects.Graphics;

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private queuedAttack = false;
  private queuedDash = false;
  private queuedInteract = false;
  private queuedUlt: 0 | 1 | 2 | null = null;
  private pointerAimAngle: number | null = null;
  private usingTouch = false;

  private dragonPreview = false;
  private ultBannerText: string | null = null;
  private ultBannerT = 0;
  private activeDialogue: { lines: readonly { speaker: string; portraitFrame: number; text: string }[]; idx: number } | null = null;
  private hudSyncT = 0;
  private onWinResize?: () => void;

  constructor() {
    super('WorldScene');
  }

  create(): void {
    document.body.classList.add('v3-active');
    platform.setPresence('Kitty Garden v3 — Whispering Meadow');
    sound.playBgm('garden');

    this.applyResponsiveLandscapeSize();
    this.onWinResize = () => this.applyResponsiveLandscapeSize();
    window.addEventListener('resize', this.onWinResize);

    const region = buildCh1MeadowSlice();
    this.sim = createV3SimState(region, this.dragonPreview ? V3_MYTHIC_PARTY : V3_DEFAULT_PARTY);
    this.companionVis.clear();
    this.enemyVis.clear();
    this.interactVis = [];
    this.grassTufts = [];
    this.grassSprites = [];
    this.queuedAttack = false;
    this.queuedDash = false;
    this.queuedInteract = false;
    this.queuedUlt = null;
    this.pointerAimAngle = null;
    this.activeDialogue = null;
    this.ultBannerText = null;
    this.ultBannerT = 0;

    this.buildTerrain();
    this.waterGfx = this.add.graphics().setDepth(3);
    this.telegraphGfx = this.add.graphics().setDepth(6);
    this.fireGfx = this.add.graphics().setDepth(800);
    this.fxGfx = this.add.graphics().setDepth(820);

    this.buildTallGrass();
    this.buildProps();
    this.buildInteractables();
    this.buildHeroVisual();
    this.rebuildCompanionVisuals();
    this.syncEnemyVisuals(0);

    // Smooth responsive landscape camera bound strictly to the 16x16 world grid
    const cam = this.cameras.main;
    cam.setBounds(0, 0, region.grid.widthPx, region.grid.heightPx);
    cam.setRoundPixels(true);
    cam.centerOn(this.sim.hero.x, this.sim.hero.y);

    this.bindInputs();
    this.mountHud();
    this.pushHudSnapshot();
    playSceneEnterTransition(this, 'bayer', 240);

    // Clean window hook for headless Playwright QA
    (window as unknown as Record<string, unknown>).__kgV3 = {
      toggleDragon: () => this.toggleDragonPreview(),
      spawnBoss: () => this.spawnBossNow(),
      fillUlt: () => {
        this.sim.ultEnergy = V3_HERO_CONFIG.maxUltEnergy;
        this.pushHudSnapshot();
      },
      castUlt: (slot: 0 | 1 | 2) => {
        this.queuedUlt = slot;
      },
      warpNearEast: () => {
        this.sim.hero.x = 678;
        this.sim.hero.y = 272;
        for (const c of this.sim.companions) {
          c.x = 640 + c.slot * 14;
          c.y = 250 + c.slot * 20;
        }
        this.cameras.main.centerOn(715, 272);
      },
      getState: () => ({
        hero: { x: this.sim.hero.x, y: this.sim.hero.y, hp: this.sim.hero.hp },
        enemies: this.sim.enemies.length,
        telegraphs: this.sim.telegraphs.length,
        ult: this.sim.ultEnergy,
        dragon: this.dragonPreview,
        viewW: this.scale.width,
        viewH: this.scale.height,
      }),
    };

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      document.body.classList.remove('v3-active');
      if (this.onWinResize) window.removeEventListener('resize', this.onWinResize);
      this.hud?.destroy();
      // Restore fixed 480x270 canvas when returning to classic v2 scenes
      this.scale.resize(480, 270);
      delete (window as unknown as Record<string, unknown>).__kgV3;
    });
  }

  /**
   * Keeps crisp 270px virtual height while expanding virtual width dynamically across
   * 16:9 (480px) -> 20:9 (600px) so ZERO horizontal map gets cropped on wide phones!
   */
  private applyResponsiveLandscapeSize(): void {
    const ww = Math.max(320, window.innerWidth || 1280);
    const wh = Math.max(240, window.innerHeight || 720);
    const aspect = ww / wh;
    const clampedAspect = Math.max(1.33, Math.min(2.35, aspect));
    const targetW = Math.round(VIRTUAL_H * clampedAspect);
    if (this.scale.width !== targetW || this.scale.height !== VIRTUAL_H) {
      this.scale.resize(targetW, VIRTUAL_H);
    }
    this.cameras.main?.setViewport(0, 0, targetW, VIRTUAL_H);
  }

  private buildTerrain(): void {
    const { grid } = this.sim.region;
    const g = this.add.graphics().setDepth(0);

    for (let ty = 0; ty < grid.rows; ty++) {
      for (let tx = 0; tx < grid.cols; tx++) {
        const kind = getTile(grid, tx, ty);
        const px = tx * TILE_SIZE;
        const py = ty * TILE_SIZE;
        const hash = ((tx * 37 + ty * 91) ^ (tx * ty * 13)) & 7;

        if (kind === TileKind.Water) {
          g.fillStyle(0x2d6c7d, 1);
          g.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          // Recessed darker north shore shadow for crisp 2.5D depth
          if (getTile(grid, tx, ty - 1) !== TileKind.Water) {
            g.fillStyle(0x1f4956, 1);
            g.fillRect(px, py, TILE_SIZE, 5);
            g.fillStyle(0x526b36, 1);
            g.fillRect(px, py, TILE_SIZE, 2);
          }
          if (getTile(grid, tx, ty + 1) !== TileKind.Water) {
            g.fillStyle(0x4b9aa8, 1);
            g.fillRect(px, py + TILE_SIZE - 3, TILE_SIZE, 3);
          }
          continue;
        }

        if (kind === TileKind.Bridge) {
          g.fillStyle(0x7d5131, 1);
          g.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          g.fillStyle(0xa66e43, 1);
          g.fillRect(px + 1, py + 1, TILE_SIZE - 2, 5);
          g.fillRect(px + 1, py + 9, TILE_SIZE - 2, 5);
          g.fillStyle(0x2b1b18, 1);
          g.fillRect(px, py + 7, TILE_SIZE, 1);
          g.fillRect(px, py + 15, TILE_SIZE, 1);
          continue;
        }

        if (kind === TileKind.Path) {
          const pathCol = hash < 2 ? 0x9c7651 : hash < 5 ? 0xa8805a : 0xb38a62;
          g.fillStyle(pathCol, 1);
          g.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          if (hash === 0 || hash === 4) {
            g.fillStyle(0x7c5a3d, 0.7);
            g.fillRect(px + 3 + hash, py + 5, 3, 2);
          }
          continue;
        }

        if (kind === TileKind.Stone) {
          const stCol = hash < 3 ? 0x7b7870 : hash < 6 ? 0x87837a : 0x6f6c66;
          g.fillStyle(stCol, 1);
          g.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          g.fillStyle(0x4d4a46, 0.55);
          g.fillRect(px, py + TILE_SIZE - 1, TILE_SIZE, 1);
          g.fillRect(px + TILE_SIZE - 1, py, 1, TILE_SIZE);
          continue;
        }

        // Earthy warm olive meadow palette (softer tonal transitions — no harsh checkerboard)
        const grassCol =
          kind === TileKind.Solid && (tx === 0 || ty <= 1 || tx === grid.cols - 1 || ty === grid.rows - 1)
            ? 0x3b4d2a
            : hash < 2
              ? 0x69823f
              : hash < 6
                ? 0x6f8942
                : 0x748f45;
        g.fillStyle(grassCol, 1);
        g.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (hash === 1 || hash === 6) {
          g.fillStyle(0x88a451, 0.55);
          g.fillRect(px + 4, py + 6, 2, 1);
          g.fillRect(px + 10, py + 11, 2, 1);
        } else if (hash === 3) {
          g.fillStyle(0x526930, 0.45);
          g.fillRect(px + 7, py + 4, 2, 2);
        }
      }
    }

    // Subtle sunlit arena ring marking the East Crow Ruin Boss Ring
    g.lineStyle(2, 0xd4b26a, 0.42);
    g.strokeEllipse(46.5 * TILE_SIZE, 17 * TILE_SIZE, 11.5 * TILE_SIZE, 9.2 * TILE_SIZE);

    // Floating lily pads & cattails on central pond
    const pc = this.sim.region.pondCenter;
    if (this.textures.exists('lily_pad')) {
      this.add.image(pc.x - 36, pc.y - 8, 'lily_pad', 0).setDepth(4);
      this.add.image(pc.x + 28, pc.y + 12, 'lily_pad', 1).setDepth(4);
      this.add.image(pc.x + 8, pc.y - 20, 'lily_pad', 0).setDepth(4).setFlipX(true);
    }
    if (this.textures.exists('cattail')) {
      this.add.image(pc.x - 68, pc.y - 18, 'cattail', 0).setOrigin(0.5, 0.9).setDepth(pc.y - 18);
      this.add.image(pc.x + 62, pc.y - 16, 'cattail', 0).setOrigin(0.5, 0.9).setDepth(pc.y - 16);
    }
  }

  private buildTallGrass(): void {
    if (!this.textures.exists('grass_tufts')) return;
    let seed = 1337;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (const z of this.sim.region.grassZones) {
      for (let i = 0; i < z.count; i++) {
        const gx = Math.round(z.x + rand() * z.w);
        const gy = Math.round(z.y + rand() * z.h);
        const variant = Math.floor(rand() * 3);
        const tuft = createGrassTuft(gx, gy, variant);
        const img = this.add
          .image(gx, gy, 'grass_tufts', variant)
          .setOrigin(0.5, 0.88)
          .setDepth(gy);
        this.grassTufts.push(tuft);
        this.grassSprites.push(img);
      }
    }
  }

  private buildProps(): void {
    const hasTrees = this.textures.exists('trees_sheet');
    for (const p of this.sim.region.props) {
      if (p.kind === 'oak' || p.kind === 'pine' || p.kind === 'sakura') {
        this.add.ellipse(p.x, p.y + 2, p.kind === 'sakura' ? 42 : 34, 11, 0x161c12, 0.36).setDepth(2);
        if (p.kind === 'oak' && this.textures.exists('tree_oak')) {
          this.add.image(p.x, p.y, 'tree_oak').setOrigin(0.5, 0.9).setDepth(p.y);
        } else if (hasTrees) {
          const frame = p.kind === 'pine' ? 0 : p.kind === 'sakura' ? 3 : 4;
          this.add.image(p.x, p.y, 'trees_sheet', frame).setOrigin(0.5, 60 / 64).setDepth(p.y);
        }
      } else if (p.kind === 'ruin_pillar') {
        this.add.ellipse(p.x, p.y + 4, 28, 9, 0x16121c, 0.42).setDepth(2);
        const pil = this.add.graphics().setDepth(p.y);
        pil.fillStyle(0x231d29, 1);
        pil.fillRect(p.x - 11, p.y - 34, 22, 36);
        pil.fillStyle(0x8c877c, 1);
        pil.fillRect(p.x - 9, p.y - 32, 18, 32);
        pil.fillStyle(0xaba598, 1);
        pil.fillRect(p.x - 10, p.y - 33, 20, 5);
        pil.fillStyle(0x52783d, 1);
        pil.fillRect(p.x - 8, p.y - 26, 6, 4);
        pil.fillRect(p.x + 2, p.y - 12, 6, 4);
      } else if (p.kind === 'bush' && this.textures.exists('bush_moss')) {
        this.add.image(p.x, p.y, 'bush_moss').setOrigin(0.5, 0.85).setDepth(p.y);
      } else if (p.kind === 'rock' && this.textures.exists('rock_moss')) {
        this.add.image(p.x, p.y, 'rock_moss', 0).setOrigin(0.5, 0.8).setDepth(p.y);
      } else if (p.kind === 'log' && this.textures.exists('fallen_log')) {
        this.add.image(p.x, p.y, 'fallen_log').setOrigin(0.5, 0.8).setDepth(p.y);
      } else if (p.kind === 'flower' && this.textures.exists('flowers')) {
        this.add.image(p.x, p.y, 'flowers', p.variant ?? 0).setDepth(2);
      }
    }
  }

  private buildInteractables(): void {
    for (const def of this.sim.region.interactables) {
      const ring = this.add
        .ellipse(def.x, def.y + 2, 26, 10, 0xffe066, 0.12)
        .setStrokeStyle(1, 0xffe066, 0.9)
        .setDepth(5)
        .setVisible(false);
      let sprite: Phaser.GameObjects.GameObject;
      let marker: Phaser.GameObjects.Text | undefined;

      if (def.kind === 'npc') {
        const rig = createCatRig(
          this,
          def.x,
          def.y,
          { breedId: 'jade', level: 10, xp: 0, bond: 100, mood: 100, hatId: 'straw_hat', weaponId: 'star_wand', trailId: 'none' },
          1.12,
        );
        rig.container.setDepth(def.y);
        sprite = rig.container;
        marker = this.add
          .text(def.x, def.y - 34, '!', {
            fontFamily: 'monospace',
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#ffe066',
            stroke: '#1c1420',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(def.y + 20);
      } else if (def.kind === 'chest') {
        sprite = this.add
          .image(def.x, def.y, 'treasure_chest', 0)
          .setOrigin(0.5, 0.82)
          .setDepth(def.y);
      } else if (def.kind === 'waystone') {
        const wg = this.add.graphics().setDepth(def.y);
        wg.fillStyle(0x1c1724, 1);
        wg.fillRect(def.x - 7, def.y - 26, 14, 28);
        wg.fillStyle(0x6e788a, 1);
        wg.fillRect(def.x - 5, def.y - 24, 10, 24);
        wg.fillStyle(0x6ce8ff, 1);
        wg.fillRect(def.x - 2, def.y - 19, 4, 10);
        sprite = wg;
      } else if (def.kind === 'campfire') {
        const cg = this.add.graphics().setDepth(def.y);
        cg.fillStyle(0x4b444f, 1);
        cg.fillEllipse(def.x, def.y, 18, 8);
        cg.fillStyle(0x633f24, 1);
        cg.fillRect(def.x - 6, def.y - 2, 12, 3);
        sprite = cg;
      } else {
        // Locked harbor portal gate
        const pg = this.add.graphics().setDepth(def.y);
        pg.fillStyle(0x281b21, 1);
        pg.fillRect(def.x - 18, def.y - 24, 36, 26);
        pg.fillStyle(0x825738, 1);
        pg.fillRect(def.x - 16, def.y - 22, 6, 22);
        pg.fillRect(def.x + 10, def.y - 22, 6, 22);
        pg.fillRect(def.x - 18, def.y - 22, 36, 6);
        pg.fillStyle(0xf5c242, 1);
        pg.fillRect(def.x - 3, def.y - 12, 6, 7);
        sprite = pg;
      }

      this.interactVis.push({ def, sprite, marker, ring, baseY: def.y });
    }
  }

  private buildHeroVisual(): void {
    const heroData = store.state.cats[store.state.selectedCatId] ?? store.state.cats.mochi;
    this.heroShadow = this.add.ellipse(this.sim.hero.x, this.sim.hero.y + 2, 20, 7, 0x160f1c, 0.42).setDepth(4);
    this.heroRig = createCatRig(this, this.sim.hero.x, this.sim.hero.y, heroData, 1.12);
    this.heroRig.container.setDepth(this.sim.hero.y);
  }

  private rebuildCompanionVisuals(): void {
    for (const v of this.companionVis.values()) {
      v.shadow.destroy();
      v.rig?.container.destroy(true);
      v.customSprite?.destroy();
      v.hpGfx.destroy();
    }
    this.companionVis.clear();

    for (const c of this.sim.companions) {
      const shW = c.def.scale >= 2 ? 44 : 18 * c.def.scale;
      const shH = c.def.scale >= 2 ? 13 : 6 * c.def.scale;
      const shadow = this.add.ellipse(c.x, c.y + 3, shW, shH, 0x160f1c, c.def.flyHeightPx > 0 ? 0.34 : 0.4).setDepth(4);
      const hpGfx = this.add.graphics().setDepth(810);

      if (c.def.customSheet && this.textures.exists(c.def.customSheet.key)) {
        // Boss sheets are 36x36 vs 32x32 standard cats -> normalize ratio so scale 2.5 = exact 80x80 px!
        const renderScale = (c.def.scale * 32) / 36;
        const sp = this.add
          .image(c.x, c.y - c.def.flyHeightPx, c.def.customSheet.key, c.def.customSheet.rowIndex * 4)
          .setOrigin(0.5, 0.88)
          .setScale(renderScale)
          .setDepth(c.y + 120);
        if (c.def.customSheet.tint !== undefined) sp.setTint(c.def.customSheet.tint);
        this.companionVis.set(c.slot, { id: c.def.id, shadow, customSprite: sp, hpGfx, animT: c.slot * 0.7 });
      } else {
        const breedId = c.def.breedId ?? 'cloud';
        const breedDef = CAT_BREED_MAP[breedId];
        const catInst = store.state.cats[breedId] ?? {
          breedId,
          level: 3,
          xp: 0,
          bond: 20,
          mood: 90,
          hatId: breedDef.defaultHat,
          weaponId: breedDef.defaultWeapon,
          trailId: 'none',
        };
        const rig = createCatRig(this, c.x, c.y, catInst, c.def.scale);
        rig.container.setDepth(c.y);
        this.companionVis.set(c.slot, { id: c.def.id, shadow, rig, hpGfx, animT: c.slot * 0.7 });
      }
    }
  }

  private bindInputs(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.cursors = kb.createCursorKeys();
      this.keys = kb.addKeys('W,A,S,D,SPACE,SHIFT,K,J,E,ONE,TWO,THREE,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
      kb.on('keydown', () => {
        if (this.usingTouch) {
          this.usingTouch = false;
          this.hud?.setTouchMode(false);
        }
      });
      this.keys.SPACE.on('down', () => this.handlePrimaryAction());
      this.keys.J.on('down', () => this.handlePrimaryAction());
      this.keys.SHIFT.on('down', () => {
        if (!this.activeDialogue) this.queuedDash = true;
      });
      this.keys.K.on('down', () => {
        if (!this.activeDialogue) this.queuedDash = true;
      });
      this.keys.E.on('down', () => {
        if (this.activeDialogue) this.advanceDialogue();
        else this.queuedInteract = true;
      });
      this.keys.ONE.on('down', () => (this.queuedUlt = 0));
      this.keys.TWO.on('down', () => (this.queuedUlt = 1));
      this.keys.THREE.on('down', () => (this.queuedUlt = 2));
      this.keys.ESC.on('down', () => {
        if (this.activeDialogue) this.closeDialogue();
      });
    }

    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      sound.unlock();
      if (ptr.wasTouch) {
        this.usingTouch = true;
        this.hud?.setTouchMode(true);
        return;
      }
      if (this.activeDialogue) {
        this.advanceDialogue();
        return;
      }
      const wx = ptr.worldX;
      const wy = ptr.worldY;
      this.pointerAimAngle = Math.atan2(wy - this.sim.hero.y, wx - this.sim.hero.x);
      this.queuedAttack = true;
    });
  }

  private handlePrimaryAction(): void {
    sound.unlock();
    if (this.activeDialogue) {
      this.advanceDialogue();
      return;
    }
    this.queuedAttack = true;
  }

  private mountHud(): void {
    this.hud = new V3HudShell({
      onAttack: () => {
        this.usingTouch = true;
        this.queuedAttack = true;
      },
      onDash: () => {
        this.usingTouch = true;
        this.queuedDash = true;
      },
      onInteract: () => {
        if (this.activeDialogue) this.advanceDialogue();
        else this.queuedInteract = true;
      },
      onUlt: (slot) => {
        this.queuedUlt = slot;
      },
      onToggleDragon: () => this.toggleDragonPreview(),
      onSpawnBoss: () => this.spawnBossNow(),
      onResetWave: () => {
        sound.uiClick();
        resetM1Encounters(this.sim);
        this.syncEnemyVisuals(0);
        this.pushHudSnapshot();
      },
      onToggleMute: () => {
        store.updateSettings({ muted: !store.state.settings.muted });
        this.pushHudSnapshot();
      },
      onToggleLang: () => {
        store.updateSettings({ lang: store.state.settings.lang === 'vi' ? 'en' : 'vi' });
        this.pushHudSnapshot();
      },
      onBackClassic: () => {
        sound.uiClick();
        transitionToScene(this, 'TitleScene', {}, 'bayer');
      },
      onAdvanceDialogue: () => this.advanceDialogue(),
    });
  }

  private toggleDragonPreview(): void {
    sound.comboChime(5, true);
    this.dragonPreview = !this.dragonPreview;
    setV3Party(this.sim, this.dragonPreview ? V3_MYTHIC_PARTY : V3_DEFAULT_PARTY);
    this.rebuildCompanionVisuals();
    if (this.dragonPreview) {
      this.sim.ultEnergy = V3_HERO_CONFIG.maxUltEnergy;
      const vi = store.state.settings.lang === 'vi';
      this.showBanner(vi ? '★ MÈO RỒNG LỬA (2.5×) — BẤM [1]! ★' : '★ PYRO WYRM (2.5×) — PRESS [1]! ★', 1.8);
      spawnParticleBurst(this, this.sim.hero.x - 24, this.sim.hero.y - 14, 5, 12, 0xff7043, 44, 900);
    }
    this.pushHudSnapshot();
  }

  private spawnBossNow(): void {
    const evs = triggerBossPreview(this.sim);
    if (evs.length > 0) {
      this.handleCombatEvents(evs);
      const b = this.sim.enemies.find((e) => e.arch.isBoss);
      if (b) {
        this.cameras.main.pan(b.x, b.y, 420, 'Sine.easeInOut');
      }
    }
    this.pushHudSnapshot();
  }

  private openDialogue(def: V3InteractableDef): void {
    const lang = store.state.settings.lang;
    const lines = lang === 'vi' ? def.dialogueVi : def.dialogueEn;
    if (!lines || lines.length === 0) return;
    this.activeDialogue = { lines, idx: 0 };
    this.sim.paused = true;
    sound.uiClick();
    this.pushHudSnapshot();
  }

  private advanceDialogue(): void {
    if (!this.activeDialogue) return;
    sound.uiClick();
    this.activeDialogue.idx += 1;
    if (this.activeDialogue.idx >= this.activeDialogue.lines.length) {
      this.closeDialogue();
    } else {
      this.pushHudSnapshot();
    }
  }

  private closeDialogue(): void {
    this.activeDialogue = null;
    this.sim.paused = false;
    this.pushHudSnapshot();
  }

  private showBanner(text: string, sec = 1.6): void {
    this.ultBannerText = text;
    this.ultBannerT = sec;
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);
    const tSec = time / 1000;

    if (this.ultBannerT > 0) {
      this.ultBannerT = Math.max(0, this.ultBannerT - dt);
      if (this.ultBannerT === 0) this.ultBannerText = null;
    }

    // Gather normalized 8-dir keyboard + floating joystick input
    let mx = 0;
    let my = 0;
    if (this.cursors && this.keys) {
      if (this.cursors.left.isDown || this.keys.A.isDown) mx -= 1;
      if (this.cursors.right.isDown || this.keys.D.isDown) mx += 1;
      if (this.cursors.up.isDown || this.keys.W.isDown) my -= 1;
      if (this.cursors.down.isDown || this.keys.S.isDown) my += 1;
    }
    const stick = this.hud.getStickVector();
    if (stick.active) {
      mx = stick.dx;
      my = stick.dy;
      this.usingTouch = true;
    }

    const events = stepV3Sim(this.sim, dt, {
      moveX: mx,
      moveY: my,
      attackPressed: this.queuedAttack,
      dashPressed: this.queuedDash,
      interactPressed: this.queuedInteract,
      ultSlotPressed: this.queuedUlt,
      aimAngle: this.pointerAimAngle,
      softAutoAim: this.usingTouch || this.pointerAimAngle === null,
    });
    this.queuedAttack = false;
    this.queuedDash = false;
    this.queuedInteract = false;
    this.queuedUlt = null;
    this.pointerAimAngle = null;

    this.handleCombatEvents(events);
    this.renderWaterAndCampfire(tSec);
    this.renderTelegraphsAndZones(tSec);
    this.stepGrassVisuals(dt, tSec);
    this.syncInteractableVisuals(tSec);
    this.syncHeroVisual(dt);
    this.syncCompanionVisuals(dt, tSec);
    this.syncEnemyVisuals(dt);

    // Smooth camera follow (pauses auto-lerp briefly during boss pan effect)
    const cam = this.cameras.main;
    if (!cam.panEffect.isRunning) {
      const lookX = this.sim.hero.x + Math.cos(this.sim.hero.aimAngle) * 18;
      const lookY = this.sim.hero.y + Math.sin(this.sim.hero.aimAngle) * 10;
      const targetX = lookX - cam.width / 2;
      const targetY = lookY - cam.height / 2;
      cam.scrollX = Phaser.Math.Linear(cam.scrollX, targetX, Math.min(1, dt * 7.5));
      cam.scrollY = Phaser.Math.Linear(cam.scrollY, targetY, Math.min(1, dt * 7.5));
    }

    this.hudSyncT -= dt;
    if (this.hudSyncT <= 0) {
      this.hudSyncT = 0.06;
      this.pushHudSnapshot();
    }
  }

  private handleCombatEvents(events: readonly V3CombatEvent[]): void {
    const vi = store.state.settings.lang === 'vi';
    for (const ev of events) {
      switch (ev.type) {
        case 'hero_slash': {
          const sx = ev.x + Math.cos(ev.angle) * (ev.reach * 0.45);
          const sy = ev.y - 10 + Math.sin(ev.angle) * (ev.reach * 0.45);
          const color = ev.comboIdx === 2 ? 0xffe066 : ev.comboIdx === 1 ? 0xcff5ff : 0xffffff;
          const arc = this.add
            .image(sx, sy, 'slash_arc', 0)
            .setRotation(ev.angle)
            .setScale(ev.comboIdx === 2 ? 1.5 : 1.08)
            .setTint(color)
            .setDepth(ev.y + 40);
          this.time.delayedCall(45, () => arc.active && arc.setFrame(1));
          this.time.delayedCall(90, () => arc.active && arc.setFrame(2));
          this.time.delayedCall(140, () => arc.active && arc.destroy());
          this.heroRig.squash(ev.comboIdx === 2 ? 1.3 : 1.18, ev.comboIdx === 2 ? 0.76 : 0.85);
          sound.swordSlash(ev.comboIdx === 2);
          break;
        }
        case 'hit_enemy': {
          const vis = this.enemyVis.get(ev.enemyId);
          if (vis && ev.source !== 'burn') {
            vis.sprite.setTintFill(ev.crit ? 0xfff0a6 : 0xffffff);
            this.time.delayedCall(65, () => vis.sprite.active && vis.sprite.clearTint());
          }
          const col = ev.source === 'burn' ? '#ff8a4c' : ev.crit ? '#ffd54a' : ev.staggered ? '#8cf4ff' : '#fff5e6';
          const lbl = ev.crit ? `CRIT -${ev.amount}!` : `-${ev.amount}`;
          spawnFloatingText(this, ev.x, ev.y - 24, lbl, col, ev.crit ? 9 : 7);
          if (ev.crit || ev.source === 'ult') {
            this.cameras.main.shake(95, ev.source === 'ult' ? 0.008 : 0.004);
          }
          break;
        }
        case 'enemy_stagger':
          spawnFloatingText(this, ev.x, ev.y - 38, vi ? 'CHOÁNG 1.5×!' : 'STAGGER!', '#7ef5ff', 9);
          spawnParticleBurst(this, ev.x, ev.y - 16, 2, 10, 0x7ef5ff, 34, 860);
          sound.comboChime(6, true);
          break;
        case 'boss_phase2':
          this.cameras.main.flash(180, 255, 160, 110, false);
          this.cameras.main.shake(220, 0.009);
          this.showBanner(vi ? '★ BÁ TƯỚC QUẠ — GIAI ĐOẠN II! ★' : '★ BARON CROW — PHASE II! ★', 1.9);
          sound.crowCaw();
          break;
        case 'enemy_ko':
          spawnParticleBurst(this, ev.x, ev.y - 12, 5, ev.isBoss ? 18 : 6, 0xffe45e, 38, 860);
          spawnFloatingText(this, ev.x, ev.y - 32, `+${ev.coins}g`, '#ffd54a', 7);
          sound.coin();
          store.addCoins(ev.coins);
          break;
        case 'hero_dash':
          spawnParticleBurst(this, ev.x, ev.y - 4, 6, 5, 0x9ceeff, 24, ev.y - 1);
          sound.uiClick();
          break;
        case 'perfect_dodge':
          this.cameras.main.flash(110, 255, 238, 150, false);
          spawnFloatingText(this, ev.x, ev.y - 34, vi ? 'NÉ HOÀN HẢO! +20 NỘ' : 'PERFECT DODGE! +20', '#ffe77a', 9);
          spawnParticleBurst(this, ev.x, ev.y - 12, 2, 10, 0xffe066, 38, 880);
          sound.comboChime(7, true);
          break;
        case 'hero_hurt':
          spawnFloatingText(this, ev.x, ev.y - 28, `-${ev.amount}`, '#ff7b82', 8);
          this.cameras.main.shake(110, 0.006);
          break;
        case 'hero_respawn':
          spawnFloatingText(this, ev.x, ev.y - 34, vi ? 'HỒI SINH TẠI CỘT ĐÁ!' : 'WAYSTONE REVIVE!', '#8ce8ff', 9);
          break;
        case 'companion_ult':
          this.cameras.main.flash(140, 255, 224, 155, false);
          this.cameras.main.shake(200, 0.009);
          this.showBanner(`★ ${(vi ? ev.nameVi : ev.nameEn).toUpperCase()}! ★`, 1.65);
          spawnParticleBurst(this, ev.x, ev.y - 12, 5, 16, ev.color, 52, 890);
          if (ev.kind === 'dragon_flame_cone') sound.fireSlam();
          else sound.comboChime(8, true);
          break;
        case 'heal_pulse':
          spawnFloatingText(this, ev.x, ev.y - 26, `+${ev.amount} HP`, '#5be39d', 7);
          break;
        case 'telegraph_boom':
          spawnParticleBurst(this, ev.x, ev.y, 7, 7, 0xff6b6b, 32, 840);
          break;
        case 'chest_opened':
          spawnParticleBurst(this, ev.x, ev.y - 10, 2, 12, 0xffe45e, 38, 880);
          spawnFloatingText(this, ev.x, ev.y - 30, `+${ev.coins}g · +${ev.tickets}★`, '#ffe77a', 8);
          store.addCoins(ev.coins);
          sound.victory();
          break;
        case 'waystone_heal':
          spawnParticleBurst(this, ev.x, ev.y - 14, 2, 10, 0x7ce6ff, 30, 880);
          spawnFloatingText(this, ev.x, ev.y - 32, vi ? 'HỒI 100% HP!' : 'FULL PARTY HEAL!', '#7ef5ff', 8);
          sound.comboChime(4, false);
          break;
        case 'open_dialogue':
          this.openDialogue(ev.interactable);
          break;
        case 'boss_spawned':
          this.showBanner(vi ? '★ BOSS: BÁ TƯỚC QUẠ XUẤT HIỆN! ★' : '★ BOSS: BARON CROW APPEARS! ★', 2.0);
          sound.setBossPhase(true);
          sound.crowCaw();
          break;
        case 'boss_defeated':
          sound.setBossPhase(false);
          sound.victory();
          this.showBanner(vi ? `★ HẠ GỤC BOSS! +${ev.coins}g · +${ev.tickets} VÉ ★` : `★ BOSS DEFEATED! +${ev.coins}g · +${ev.tickets} TIX ★`, 2.8);
          break;
      }
    }
  }

  private renderWaterAndCampfire(tSec: number): void {
    const pc = this.sim.region.pondCenter;
    this.waterGfx.clear();
    this.waterGfx.fillStyle(0xbcf4ff, 0.45);
    for (let i = 0; i < 6; i++) {
      const w = Math.sin(tSec * 2.4 + i * 1.5);
      if (w > -0.1) {
        const sx = Math.round(pc.x - 48 + i * 19 + w * 4);
        const sy = Math.round(pc.y - 18 + (i % 3) * 16);
        this.waterGfx.fillRect(sx, sy, Math.round(7 + w * 4), 1);
      }
    }
    this.fireGfx.clear();
    const fl = Math.sin(tSec * 14) * 1.5;
    this.fireGfx.fillStyle(0xff6b2b, 0.92);
    this.fireGfx.fillTriangle(239, 273, 249, 273, 244 + fl * 0.5, 261 + fl);
    this.fireGfx.fillStyle(0xffe169, 0.95);
    this.fireGfx.fillTriangle(241, 273, 247, 273, 244 - fl * 0.4, 265 + fl * 0.6);
  }

  private renderTelegraphsAndZones(tSec: number): void {
    this.telegraphGfx.clear();
    this.fxGfx.clear();

    // Ground zones: Emerald healing circles & roaring Dragon flame cone!
    for (const z of this.sim.zones) {
      const alphaFrac = Math.min(1, z.ttl / Math.max(0.15, z.maxTtl * 0.35));
      if (z.kind === 'heal') {
        const pulse = 0.2 + 0.08 * Math.sin(tSec * 7);
        this.telegraphGfx.fillStyle(0x5be39d, pulse * alphaFrac);
        this.telegraphGfx.fillCircle(z.x, z.y, z.radius);
        this.telegraphGfx.lineStyle(1.5, 0x8ef7be, 0.85 * alphaFrac);
        this.telegraphGfx.strokeCircle(z.x, z.y, z.radius);
      } else if (z.kind === 'flame_cone') {
        const a0 = z.angle - z.halfAngleRad;
        const a1 = z.angle + z.halfAngleRad;
        this.fxGfx.fillStyle(0xff4d1f, 0.48 * alphaFrac);
        this.fxGfx.slice(z.x, z.y, z.radius, a0, a1, false);
        this.fxGfx.fillPath();
        this.fxGfx.fillStyle(0xffb833, 0.68 * alphaFrac);
        this.fxGfx.slice(z.x, z.y, z.radius * 0.72, a0 + 0.1, a1 - 0.1, false);
        this.fxGfx.fillPath();
        this.fxGfx.fillStyle(0xfff5b0, 0.8 * alphaFrac);
        this.fxGfx.slice(z.x, z.y, z.radius * 0.42, a0 + 0.2, a1 - 0.2, false);
        this.fxGfx.fillPath();
      }
    }

    // Crisp enemy attack telegraphs (charge 0% -> 100% in high-contrast #ff5a5f!)
    for (const tg of this.sim.telegraphs) {
      const p = Math.min(1, tg.elapsed / tg.duration);
      const near = tg.duration - tg.elapsed <= V3_HERO_CONFIG.perfectDodgeWindowSec;
      const rim = near ? 0xffe066 : 0xff5a5f;
      if (tg.kind === 'circle') {
        this.telegraphGfx.fillStyle(0xff3b47, 0.18 + 0.12 * p);
        this.telegraphGfx.fillCircle(tg.x, tg.y, tg.radius);
        this.telegraphGfx.fillStyle(0xff5a5f, 0.28);
        this.telegraphGfx.fillCircle(tg.x, tg.y, tg.radius * p);
        this.telegraphGfx.lineStyle(1.5, rim, 0.95);
        this.telegraphGfx.strokeCircle(tg.x, tg.y, tg.radius);
      } else if (tg.kind === 'cone') {
        const a0 = tg.angle - tg.halfAngleRad;
        const a1 = tg.angle + tg.halfAngleRad;
        this.telegraphGfx.fillStyle(0xff3b47, 0.2);
        this.telegraphGfx.slice(tg.x, tg.y, tg.radius, a0, a1, false);
        this.telegraphGfx.fillPath();
        this.telegraphGfx.fillStyle(0xff5a5f, 0.34);
        this.telegraphGfx.slice(tg.x, tg.y, tg.radius * p, a0, a1, false);
        this.telegraphGfx.fillPath();
        this.telegraphGfx.lineStyle(1.5, rim, 0.92);
        this.telegraphGfx.slice(tg.x, tg.y, tg.radius, a0, a1, false);
        this.telegraphGfx.strokePath();
      } else {
        // Line lunge rectangle along angle
        const ux = Math.cos(tg.angle);
        const uy = Math.sin(tg.angle);
        const nx = -uy * tg.radius;
        const ny = ux * tg.radius;
        const ex = tg.x + ux * tg.length;
        const ey = tg.y + uy * tg.length;
        this.telegraphGfx.fillStyle(0xff3b47, 0.22);
        this.telegraphGfx.beginPath();
        this.telegraphGfx.moveTo(tg.x + nx, tg.y + ny);
        this.telegraphGfx.lineTo(ex + nx, ey + ny);
        this.telegraphGfx.lineTo(ex - nx, ey - ny);
        this.telegraphGfx.lineTo(tg.x - nx, tg.y - ny);
        this.telegraphGfx.closePath();
        this.telegraphGfx.fillPath();
        const fx = tg.x + ux * (tg.length * p);
        const fy = tg.y + uy * (tg.length * p);
        this.telegraphGfx.fillStyle(0xff5a5f, 0.36);
        this.telegraphGfx.beginPath();
        this.telegraphGfx.moveTo(tg.x + nx, tg.y + ny);
        this.telegraphGfx.lineTo(fx + nx, fy + ny);
        this.telegraphGfx.lineTo(fx - nx, fy - ny);
        this.telegraphGfx.lineTo(tg.x - nx, tg.y - ny);
        this.telegraphGfx.closePath();
        this.telegraphGfx.fillPath();
        this.telegraphGfx.lineStyle(1.5, rim, 0.92);
        this.telegraphGfx.strokeLineShape(new Phaser.Geom.Line(tg.x + nx, tg.y + ny, ex + nx, ey + ny));
        this.telegraphGfx.strokeLineShape(new Phaser.Geom.Line(tg.x - nx, tg.y - ny, ex - nx, ey - ny));
      }
    }

    // Active projectiles (Matcha tea bolts, Sakura petals, Pyro Wyrm fireballs!)
    for (const pr of this.sim.projectiles) {
      this.fxGfx.fillStyle(0x1e1722, 0.9);
      this.fxGfx.fillCircle(pr.x, pr.y, pr.radius + 1.2);
      this.fxGfx.fillStyle(pr.color, 1);
      this.fxGfx.fillCircle(pr.x, pr.y, pr.radius);
      this.fxGfx.fillStyle(0xfffbe6, 0.9);
      this.fxGfx.fillCircle(pr.x - 1, pr.y - 1, Math.max(1.5, pr.radius * 0.42));
    }
  }

  private stepGrassVisuals(dt: number, tSec: number): void {
    const pushers = [
      { x: this.sim.hero.x, y: this.sim.hero.y, vx: this.sim.hero.vx, vy: this.sim.hero.vy, radius: 14 },
      ...this.sim.companions
        .filter((c) => c.downedT <= 0 && c.def.flyHeightPx === 0)
        .map((c) => ({ x: c.x, y: c.y, vx: c.vx, vy: c.vy, radius: 12 })),
    ];
    stepGrassTufts(this.grassTufts, pushers, tSec, dt, undefined, 0.75);
    for (let i = 0; i < this.grassTufts.length; i++) {
      const tuft = this.grassTufts[i];
      this.grassSprites[i].setRotation(tuft.lean * 0.085);
      this.grassSprites[i].setScale(1 + tuft.trample * 0.14, 1 - tuft.trample * 0.22);
    }
  }

  private syncInteractableVisuals(tSec: number): void {
    for (const iv of this.interactVis) {
      const opened = iv.def.kind === 'chest' && this.sim.openedChests.has(iv.def.id);
      if (iv.def.kind === 'chest' && iv.sprite instanceof Phaser.GameObjects.Image) {
        iv.sprite.setFrame(opened ? 1 : 0);
      }
      const isNearest = !opened && this.sim.nearestInteractableId === iv.def.id;
      iv.ring.setVisible(isNearest);
      if (isNearest) {
        const s = 1 + 0.08 * Math.sin(tSec * 6);
        iv.ring.setScale(s, s);
      }
      if (iv.marker) {
        const talked = this.sim.talkedNpcs.has(iv.def.id);
        iv.marker.setText(talked ? '?' : '!');
        iv.marker.setColor(talked ? '#b5e8c3' : '#ffe066');
        iv.marker.setY(iv.baseY - 34 + Math.sin(tSec * 4.2) * 2.5);
      }
    }
  }

  private syncHeroVisual(dt: number): void {
    const h = this.sim.hero;
    this.heroAnimT += dt;
    const moving = Math.hypot(h.vx, h.vy) > 6;
    this.heroShadow.setPosition(Math.round(h.x), Math.round(h.y + 2));
    this.heroRig.container.setPosition(Math.round(h.x), Math.round(h.y)).setDepth(Math.round(h.y));
    this.heroRig.setFacing(h.facingRight);
    this.heroRig.container.setAlpha(h.iframeT > 0 ? 0.62 : 1);
    if (h.attackPoseT > 0) this.heroRig.setFrame(4);
    else if (moving) this.heroRig.setFrame(Math.floor(this.heroAnimT * 9) % 2 === 0 ? 2 : 3);
    else this.heroRig.setFrame(Math.floor(this.heroAnimT * 2.6) % 2);
  }

  private syncCompanionVisuals(dt: number, tSec: number): void {
    for (const c of this.sim.companions) {
      const vis = this.companionVis.get(c.slot);
      if (!vis) continue;
      vis.animT += dt;
      const alive = c.downedT <= 0;
      vis.shadow.setVisible(alive);
      vis.hpGfx.clear();
      if (!alive) {
        vis.rig?.container.setVisible(false);
        vis.customSprite?.setVisible(false);
        continue;
      }
      const moving = Math.hypot(c.vx, c.vy) > 5;
      const hoverY = c.def.flyHeightPx > 0 ? c.def.flyHeightPx + Math.sin(tSec * 3.6 + c.hoverPhase) * 3.5 : 0;
      vis.shadow.setPosition(Math.round(c.x), Math.round(c.y + 3));

      if (vis.customSprite) {
        const row = c.def.customSheet?.rowIndex ?? 0;
        vis.customSprite
          .setVisible(true)
          .setPosition(Math.round(c.x), Math.round(c.y - hoverY))
          .setFlipX(c.facingRight) // bosses sheets default face left -> flipX when facing right!
          .setDepth(Math.round(c.y) + (c.def.flyHeightPx > 0 ? 180 : 0));
        const col = c.attackPoseT > 0 ? 2 : Math.floor(vis.animT * 6) % 2;
        vis.customSprite.setFrame(row * 4 + col);
      } else if (vis.rig) {
        vis.rig.container.setVisible(true).setPosition(Math.round(c.x), Math.round(c.y)).setDepth(Math.round(c.y));
        vis.rig.setFacing(c.facingRight);
        if (c.attackPoseT > 0) vis.rig.setFrame(4);
        else if (moving) vis.rig.setFrame(Math.floor(vis.animT * 8) % 2 === 0 ? 2 : 3);
        else vis.rig.setFrame(Math.floor(vis.animT * 2.5) % 2);
      }

      if (c.hp < c.maxHp) {
        const bw = c.def.scale >= 2 ? 36 : 18;
        const by = Math.round(c.y - hoverY - (c.def.scale >= 2 ? 68 : 28));
        vis.hpGfx.fillStyle(0x1c1420, 1);
        vis.hpGfx.fillRect(Math.round(c.x - bw / 2), by, bw, 4);
        vis.hpGfx.fillStyle(0x5be39d, 1);
        vis.hpGfx.fillRect(Math.round(c.x - bw / 2) + 1, by + 1, Math.round((bw - 2) * (c.hp / c.maxHp)), 2);
      }
    }
  }

  private syncEnemyVisuals(dt: number): void {
    const aliveIds = new Set(this.sim.enemies.map((e) => e.id));
    for (const [id, vis] of this.enemyVis.entries()) {
      if (!aliveIds.has(id)) {
        vis.shadow.destroy();
        vis.sprite.destroy();
        vis.hpGfx.destroy();
        this.enemyVis.delete(id);
      }
    }
    for (const en of this.sim.enemies) {
      let vis = this.enemyVis.get(en.id);
      if (!vis) {
        const sc = en.arch.scale;
        const shadow = this.add.ellipse(en.x, en.y + 3, 20 * sc, 6 * sc, 0x160f1c, 0.42).setDepth(4);
        const sprite = this.add
          .image(en.x, en.y + 2, en.arch.sheet, en.arch.rowIndex * 4)
          .setOrigin(0.5, 0.88)
          .setScale(sc)
          .setDepth(en.y);
        const hpGfx = this.add.graphics().setDepth(812);
        vis = { shadow, sprite, hpGfx, animT: Math.random() * 2 };
        this.enemyVis.set(en.id, vis);
      }
      vis.animT += dt;
      const sx = Math.round(en.x);
      const sy = Math.round(en.y);
      vis.shadow.setPosition(sx, sy + 3);
      vis.sprite.setPosition(sx, sy + 2).setDepth(sy).setFlipX(en.facingRight);
      const base = en.arch.rowIndex * 4;
      if (en.hurtT > 0 || en.staggerT > 0) vis.sprite.setFrame(base + 3);
      else if (en.castingTelegraphId !== null) vis.sprite.setFrame(base + 2);
      else vis.sprite.setFrame(base + (Math.floor(vis.animT * 6) % 2));

      if (en.burnT > 0 && en.hurtT <= 0) vis.sprite.setTint(0xff9c6b);
      else if (en.staggerT > 0 && en.hurtT <= 0) vis.sprite.setTint(0x9ceeff);
      else if (en.hurtT <= 0) vis.sprite.clearTint();

      vis.hpGfx.clear();
      if (!en.arch.isBoss && (en.hp < en.maxHp || en.staggerT > 0)) {
        const bw = 22;
        const by = sy - Math.round(28 * en.arch.scale);
        vis.hpGfx.fillStyle(0x1c1420, 1);
        vis.hpGfx.fillRect(sx - bw / 2, by, bw, 4);
        vis.hpGfx.fillStyle(en.staggerT > 0 ? 0x7ef5ff : 0xe85151, 1);
        vis.hpGfx.fillRect(sx - bw / 2 + 1, by + 1, Math.round((bw - 2) * Math.max(0, en.hp / en.maxHp)), 2);
      }
    }
  }

  private pushHudSnapshot(): void {
    const lang = store.state.settings.lang;
    const vi = lang === 'vi';
    const boss: V3EnemyState | undefined = this.sim.enemies.find((e) => e.arch.isBoss);
    const nearest = this.sim.region.interactables.find((i) => i.id === this.sim.nearestInteractableId) ?? null;

    // 1-line dynamic objective & compass target
    let objText: string;
    let targetPt: { x: number; y: number } | null = null;
    if (!this.sim.talkedNpcs.has('npc_elder_matcha') && this.sim.enemiesDefeated === 0) {
      objText = vi ? 'Gặp Cụ Trà Xanh (!)' : 'Talk to Elder Matcha (!)';
      targetPt = { x: 168, y: 232 };
    } else if (boss) {
      objText = vi ? 'Hạ Bá Tước Quạ (né vòng đỏ!)' : 'Defeat Baron Crow (dodge red!)';
      targetPt = { x: boss.x, y: boss.y };
    } else if (this.sim.patrolsRemaining > 0) {
      objText = vi
        ? `Dọn quái đồng cỏ (${this.sim.patrolsRemaining} còn lại)`
        : `Clear meadow patrols (${this.sim.patrolsRemaining} left)`;
      const e0 = this.sim.enemies[0];
      if (e0) targetPt = { x: e0.x, y: e0.y };
    } else {
      objText = vi ? 'Xong Ch.1 M1! Mở rương / thử BOSS' : 'M1 Clear! Loot chests or replay BOSS';
    }

    const compassAngleDeg = targetPt
      ? (Math.atan2(targetPt.y - this.sim.hero.y, targetPt.x - this.sim.hero.x) * 180) / Math.PI
      : null;

    this.hud.update({
      lang,
      regionName: vi ? this.sim.region.nameVi : this.sim.region.nameEn,
      heroHp: this.sim.hero.hp,
      heroMaxHp: this.sim.hero.maxHp,
      ultEnergy: this.sim.ultEnergy,
      dashCdFrac: this.sim.hero.dashCdT / V3_HERO_CONFIG.dashCooldownSec,
      comboStep: this.sim.hero.comboStep,
      perfectDodges: this.sim.hero.perfectDodges,
      coins: store.state.coins,
      tickets: this.sim.ticketsEarned,
      objectiveText: objText,
      compassAngleDeg,
      interactLabel: nearest ? (vi ? nearest.labelVi : nearest.labelEn) : null,
      boss: boss
        ? {
            name: vi ? boss.arch.nameVi : boss.arch.nameEn,
            hp: boss.hp,
            maxHp: boss.maxHp,
            poise: boss.poise,
            maxPoise: boss.maxPoise,
            phase: boss.phase,
            staggered: boss.staggerT > 0,
          }
        : null,
      companions: this.sim.companions.map((c: V3CompanionState) => ({
        slot: c.slot,
        id: c.def.id,
        name: vi ? c.def.nameVi : c.def.name,
        rarity: c.def.rarity,
        roleTag: vi ? c.def.roleTagVi : c.def.roleTag,
        hp: c.hp,
        maxHp: c.maxHp,
        downedSec: c.downedT,
        ultName: vi ? c.def.ultimate.nameVi : c.def.ultimate.name,
        accentHex: c.def.accentHex,
      })),
      dragonPreviewActive: this.dragonPreview,
      muted: store.state.settings.muted,
      dialogue: this.activeDialogue
        ? {
            speaker: this.activeDialogue.lines[this.activeDialogue.idx].speaker,
            text: this.activeDialogue.lines[this.activeDialogue.idx].text,
            idx: this.activeDialogue.idx,
            total: this.activeDialogue.lines.length,
          }
        : null,
      ultBanner: this.ultBannerText,
    });
  }
}
