import Phaser from 'phaser';
import { t } from '../data/i18n.ts';
import { PROLOGUE_BEATS } from '../data/story.ts';
import { sound } from '../audio/SoundEngine.ts';
import { playSceneEnterTransition, transitionToScene } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { store } from '../systems/store.ts';
import { drawWoodPanel, makeWoodButton, pixelTextStyle } from '../ui/PixelUi.ts';

export class StoryScene extends Phaser.Scene {
  private beatIdx = 0;
  private nextScene = 'GardenScene';
  private artImg!: Phaser.GameObjects.Image;
  private speakerTxt!: Phaser.GameObjects.Text;
  private bodyTxt!: Phaser.GameObjects.Text;
  private pageTxt!: Phaser.GameObjects.Text;

  constructor() {
    super('StoryScene');
  }

  init(data?: { nextScene?: string }): void {
    this.beatIdx = 0;
    this.nextScene = data?.nextScene ?? 'GardenScene';
  }

  create(): void {
    platform.setPresence('Prologue Story');
    playSceneEnterTransition(this, 'bayer', 240);
    sound.playBgm('title');

    this.artImg = this.add.image(240, 120, 'art_story_crow').setDisplaySize(480, 270);

    // Subtle letterbox bars for cozy storybook feel
    const bar = this.add.graphics().setDepth(10);
    bar.fillStyle(0x160f1c, 0.92);
    bar.fillRect(0, 0, 480, 16);
    bar.fillRect(0, 192, 480, 78);

    const lang = store.state.settings.lang;
    this.add
      .text(12, 8, lang === 'vi' ? 'CHƯƠNG MỞ ĐẦU: VƯƠNG MIỆN CÁ MÒI' : 'PROLOGUE: THE GREAT SARDINE CROWN', pixelTextStyle(7, '#ffd57a', 2))
      .setOrigin(0, 0.5)
      .setDepth(12);

    this.pageTxt = this.add
      .text(468, 8, '1 / 4', pixelTextStyle(7, '#d8c5b4', 2))
      .setOrigin(1, 0.5)
      .setDepth(12);

    // Dialogue wooden frame
    const panel = this.add.graphics().setDepth(15);
    drawWoodPanel(panel, 14, 198, 452, 64, 0x2d1d26, 0xa86f42, 0.98);

    this.speakerTxt = this.add.text(28, 207, '', pixelTextStyle(9, '#ffd57a', 2)).setDepth(20);
    this.bodyTxt = this.add
      .text(28, 222, '', {
        ...pixelTextStyle(8, '#fff4dc', 2),
        wordWrap: { width: 344 },
        lineSpacing: 3,
      })
      .setDepth(20);

    makeWoodButton(this, {
      x: 422,
      y: 230,
      w: 68,
      h: 22,
      label: t(lang, 'next'),
      fillHex: 0x3f7a4c,
      hoverHex: 0x529960,
      borderHex: 0xf5c242,
      fontSize: 8,
      depth: 25,
      onClick: () => this.advance(),
    });

    makeWoodButton(this, {
      x: 422,
      y: 252,
      w: 68,
      h: 15,
      label: t(lang, 'skip'),
      fontSize: 6,
      depth: 25,
      onClick: () => this.finish(),
    });

    this.input.keyboard?.on('keydown-SPACE', () => this.advance());
    this.input.keyboard?.on('keydown-ENTER', () => this.advance());

    this.renderBeat();
  }

  private renderBeat(): void {
    const lang = store.state.settings.lang;
    const beat = PROLOGUE_BEATS[this.beatIdx];
    if (this.artImg.texture.key !== beat.artKey) {
      this.artImg.setTexture(beat.artKey);
      this.cameras.main.flash(180, 255, 240, 210, false);
    }
    this.artImg.setScale(1.03);
    this.tweens.killTweensOf(this.artImg);
    this.tweens.add({
      targets: this.artImg,
      scale: 1.0,
      duration: 2800,
      ease: 'Sine.Out',
    });

    this.speakerTxt.setText(lang === 'vi' ? beat.speakerVi : beat.speaker);
    this.speakerTxt.setColor(beat.color);
    this.bodyTxt.setText(lang === 'vi' ? beat.textVi : beat.text);
    this.pageTxt.setText(`${this.beatIdx + 1} / ${PROLOGUE_BEATS.length}`);

    if (beat.speaker === 'Baron Crow') sound.crowCaw();
    if (beat.speaker === 'Mochi') sound.meow();
  }

  private advance(): void {
    this.beatIdx++;
    if (this.beatIdx >= PROLOGUE_BEATS.length) {
      this.finish();
      return;
    }
    this.renderBeat();
  }

  private finish(): void {
    store.markStorySeen();
    transitionToScene(this, this.nextScene, {}, 'iris');
  }
}
