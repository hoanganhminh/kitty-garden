import Phaser from 'phaser';
import { t } from '../data/i18n.ts';
import { sound } from '../audio/SoundEngine.ts';
import { playSceneEnterTransition, transitionToScene } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { totalBagFishCount } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { store } from '../systems/store.ts';
import { makePixelText, makeWoodButton } from '../ui/PixelUi.ts';

interface DriftLeaf {
  img: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  phase: number;
}

export class TitleScene extends Phaser.Scene {
  private leaves: DriftLeaf[] = [];
  private glintGfx!: Phaser.GameObjects.Graphics;
  private birds: { x: number; y: number; speed: number; phase: number }[] = [];
  private soundHintTxt: Phaser.GameObjects.BitmapText | null = null;

  constructor() {
    super('TitleScene');
  }

  create(): void {
    platform.setPresence('Whiskers & Waves');
    playSceneEnterTransition(this, 'bayer', 280);
    this.input.once('pointerdown', () => {
      sound.unlock();
      sound.playBgm('title');
    });
    sound.playBgm('title');

    // Full 480x270 custom pixel-art key visual
    this.add.image(240, 135, 'art_title_hero').setDisplaySize(480, 270);

    // Subtle animated water shimmer & distant flapping silhouette birds
    this.glintGfx = this.add.graphics().setDepth(5);
    this.birds = Array.from({ length: 8 }, (_, i) => ({
      x: 210 + i * 28,
      y: 42 + (i % 3) * 11,
      speed: 14 + (i % 4) * 4,
      phase: i * 1.1,
    }));

    // Floating ambient oak leaves
    this.leaves = Array.from({ length: 10 }, (_, i) => {
      const img = this.add
        .image(Math.random() * 480, Math.random() * 270, 'particles', i % 3 === 0 ? 4 : 1)
        .setDepth(8)
        .setTint(i % 3 === 0 ? 0xffd0c4 : 0xa9c45a)
        .setAlpha(0.88);
      return {
        img,
        vx: 11 + Math.random() * 14,
        vy: 8 + Math.random() * 10,
        phase: Math.random() * Math.PI * 2,
      };
    });

    const lang = store.state.settings.lang;

    // Stacked pixel game logo floating gently on the open sunset sky side
    const titleGroup = this.add.container(334, 42).setDepth(20);
    const shadowTxt = makePixelText(this, 2, -6, 'KITTY GARDEN', {
      font: 'pixel_lg_outline',
      size: 32,
      color: '#281322',
      originX: 0.5,
      originY: 0.5,
    });
    const mainTxt = makePixelText(this, 0, -8, 'KITTY GARDEN', {
      font: 'pixel_lg_outline',
      size: 32,
      color: '#ffe999',
      originX: 0.5,
      originY: 0.5,
    });
    const subTxt = makePixelText(this, 0, 16, `~ ${t(lang, 'titleSub')} ~`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff0d8',
      originX: 0.5,
      originY: 0.5,
    });
    titleGroup.add([shadowTxt, mainTxt, subTxt]);

    this.tweens.add({
      targets: titleGroup,
      y: 45,
      duration: 1800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    // Primary buttons positioned cleanly on the lower-right open area so Mochi Knight shines!
    const hasProgress = store.hadSave && store.state.storySeen;
    makeWoodButton(this, {
      x: 334,
      y: 122,
      w: 132,
      h: 28,
      label: hasProgress ? t(lang, 'continue') : t(lang, 'play'),
      fillHex: 0x3f7a4c,
      hoverHex: 0x529960,
      borderHex: 0xf5c242,
      fontSize: 11,
      iconFrame: 3,
      depth: 30,
      onClick: () => {
        sound.meow();
        if (hasProgress) {
          transitionToScene(this, 'GardenScene', {}, 'iris');
        } else {
          transitionToScene(this, 'StoryScene', { nextScene: 'GardenScene' }, 'bayer');
        }
      },
    });

    makeWoodButton(this, {
      x: 300,
      y: 156,
      w: 64,
      h: 21,
      label: t(lang, 'story'),
      fontSize: 7,
      depth: 30,
      onClick: () => transitionToScene(this, 'StoryScene', { nextScene: 'GardenScene' }, 'bayer'),
    });

    makeWoodButton(this, {
      x: 368,
      y: 156,
      w: 64,
      h: 21,
      label: lang === 'en' ? 'VI / EN' : 'EN / VI',
      fontSize: 7,
      depth: 30,
      onClick: () => {
        sound.unlock();
        store.updateSettings({ lang: lang === 'en' ? 'vi' : 'en' });
        this.scene.restart();
      },
    });

    makeWoodButton(this, {
      x: 334,
      y: 184,
      w: 132,
      h: 22,
      label: lang === 'vi' ? '★ CHƠI V3 RPG (M1) ★' : '★ PLAY V3 RPG (M1) ★',
      fillHex: 0x8a3a24,
      hoverHex: 0xb04c2e,
      borderHex: 0xffe066,
      fontSize: 7,
      depth: 30,
      onClick: () => {
        sound.unlock();
        sound.comboChime(5, true);
        transitionToScene(this, 'WorldScene', {}, 'bayer');
      },
    });

    // Browser autoplay cue — disappears the instant Web Audio unlocks on first tap/key
    const needAudioTap = !sound.isRunning() && !store.state.settings.muted;
    this.soundHintTxt = makePixelText(
      this,
      334,
      206,
      lang === 'vi' ? '* CHẠM BẤT KỲ ĐÂU ĐỂ BẬT NHẠC *' : '* TAP OR PRESS KEY FOR MUSIC *',
      {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#ffe599',
        originX: 0.5,
        originY: 0.5,
        depth: 26,
      },
    ).setVisible(needAudioTap);

    // Subtle version & hint footer bar
    makePixelText(this, 8, 260, 'v2.0.0 • GRAND COZY EDITION', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#f5dec2',
      originX: 0,
      originY: 0.5,
      depth: 25,
    }).setAlpha(0.88);
    makePixelText(this, 472, 260, 'ENTER / CLICK TO PLAY', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffe599',
      originX: 1,
      originY: 0.5,
      depth: 25,
    });

    this.input.keyboard?.once('keydown-ENTER', () => {
      sound.unlock();
      sound.meow();
      transitionToScene(this, hasProgress ? 'GardenScene' : 'StoryScene', { nextScene: 'GardenScene' }, 'iris');
    });

    mobileBridge.setScene(
      'TitleScene',
      {
        onTitlePlay: () => {
          sound.unlock();
          sound.meow();
          transitionToScene(this, hasProgress ? 'GardenScene' : 'StoryScene', { nextScene: 'GardenScene' }, 'iris');
        },
        onTitleStory: () => {
          sound.unlock();
          transitionToScene(this, 'StoryScene', { nextScene: 'GardenScene' }, 'bayer');
        },
        onToggleLang: () => {
          sound.unlock();
          store.updateSettings({ lang: lang === 'en' ? 'vi' : 'en' });
          this.scene.restart();
        },
        onGoScene: (sceneKey, payload) => transitionToScene(this, sceneKey, payload ?? {}, 'bayer'),
      },
      {
        lang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        zoneLabel: 'TITLE',
        forceFit: true,
        focusNormX: 0.5,
      },
    );
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);
    const tSec = time / 1000;

    if (this.soundHintTxt) {
      const showHint = !sound.isRunning() && !store.state.settings.muted;
      this.soundHintTxt.setVisible(showHint);
      if (showHint) {
        this.soundHintTxt.setAlpha(0.62 + 0.34 * Math.sin(tSec * 3.4));
      }
    }

    for (const lf of this.leaves) {
      lf.img.x += (lf.vx + Math.sin(tSec * 2 + lf.phase) * 8) * dt;
      lf.img.y += lf.vy * dt;
      lf.img.angle = Math.sin(tSec * 3.1 + lf.phase) * 26;
      if (lf.img.x > 490) lf.img.x = -10;
      if (lf.img.y > 280) {
        lf.img.y = -8;
        lf.img.x = Math.random() * 440;
      }
    }

    this.glintGfx.clear();
    // Pond water sparkle pixels matching hero pond region (lower-right)
    this.glintGfx.fillStyle(0xfff4c4, 0.72);
    for (let i = 0; i < 6; i++) {
      const wave = Math.sin(tSec * 3.2 + i * 1.4);
      if (wave > 0.25) {
        const gx = Math.round(285 + i * 24 + wave * 3);
        const gy = Math.round(212 + (i % 3) * 14);
        this.glintGfx.fillRect(gx, gy, Math.round(5 + wave * 5), 1);
      }
    }

    // Flocking pixel silhouette birds across sunset sky
    this.glintGfx.fillStyle(0x3a2034, 0.85);
    for (const b of this.birds) {
      b.x += b.speed * dt;
      if (b.x > 492) b.x = -14;
      const bx = Math.round(b.x);
      const by = Math.round(b.y + Math.sin(tSec * 2 + b.phase) * 2.5);
      const flap = Math.sin(tSec * 9 + b.phase) > 0 ? -1 : 1;
      this.glintGfx.fillRect(bx - 1, by, 3, 1);
      this.glintGfx.fillRect(bx - 3, by + flap, 2, 1);
      this.glintGfx.fillRect(bx + 2, by + flap, 2, 1);
    }
  }
}
