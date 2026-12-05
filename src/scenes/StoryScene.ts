import Phaser from 'phaser';
import { t } from '../data/i18n.ts';
import { ENDING_FEAST_BEATS, PROLOGUE_BEATS, VICTORY_STORY_CH1, type StoryBeat } from '../data/story.ts';
import { sound } from '../audio/SoundEngine.ts';
import { playSceneEnterTransition, transitionToScene } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { store } from '../systems/store.ts';
import { drawWoodPanel, makeWoodButton, pixelTextStyle } from '../ui/PixelUi.ts';

export class StoryScene extends Phaser.Scene {
  private beatIdx = 0;
  private nextScene = 'GardenScene';
  private beats: readonly StoryBeat[] = PROLOGUE_BEATS;
  private mode: 'prologue' | 'ch1_win' | 'ending' = 'prologue';
  private artImg!: Phaser.GameObjects.Image;
  private portraitImg!: Phaser.GameObjects.Image;
  private speakerTxt!: Phaser.GameObjects.Text;
  private bodyTxt!: Phaser.GameObjects.Text;
  private pageTxt!: Phaser.GameObjects.Text;
  private fullText = '';
  private revealIdx = 0;
  private typeTimer?: Phaser.Time.TimerEvent;

  constructor() {
    super('StoryScene');
  }

  init(data?: { nextScene?: string; mode?: 'prologue' | 'ch1_win' | 'ending' }): void {
    this.beatIdx = 0;
    this.nextScene = data?.nextScene ?? 'GardenScene';
    this.mode = data?.mode ?? 'prologue';
    this.beats =
      this.mode === 'ending'
        ? ENDING_FEAST_BEATS
        : this.mode === 'ch1_win'
          ? VICTORY_STORY_CH1
          : PROLOGUE_BEATS;
  }

  create(): void {
    platform.setPresence(
      this.mode === 'ending' ? 'The Grand Sardine Feast' : this.mode === 'ch1_win' ? 'Chapter 1 Epilogue' : 'Prologue Story',
    );
    playSceneEnterTransition(this, 'bayer', 240);
    sound.playBgm('title');

    this.artImg = this.add.image(240, 114, this.beats[0].artKey).setDisplaySize(480, 270);

    // Subtle letterbox bars for cozy storybook feel
    const bar = this.add.graphics().setDepth(10);
    bar.fillStyle(0x160f1c, 0.94);
    bar.fillRect(0, 0, 480, 16);
    bar.fillRect(0, 190, 480, 80);

    const lang = store.state.settings.lang;
    const header =
      this.mode === 'ending'
        ? lang === 'vi'
          ? 'ĐẠI TIỆC CÁ MÒI HOÀNG HÔN — KẾT THÚC CHIẾN DỊCH!'
          : 'THE GRAND SARDINE FEAST — CAMPAIGN FINALE!'
        : this.mode === 'ch1_win'
          ? lang === 'vi'
            ? 'CHƯƠNG 1 HOÀN THÀNH: ĐUỔI ĐƯỢC NAM TƯỚC QUẠ!'
            : 'CHAPTER 1 CLEAR: FEATHERS SCATTERED!'
          : t(lang, 'prologueHeader');
    this.add
      .text(12, 8, header, pixelTextStyle(7, '#ffd57a', 2))
      .setOrigin(0, 0.5)
      .setDepth(12);

    this.pageTxt = this.add
      .text(468, 8, `1 / ${this.beats.length}`, pixelTextStyle(7, '#d8c5b4', 2))
      .setOrigin(1, 0.5)
      .setDepth(12);

    // Dialogue wooden frame + warm parchment portrait box!
    const panel = this.add.graphics().setDepth(15);
    drawWoodPanel(panel, 10, 194, 460, 70, 0x2d1d26, 0xa86f42, 0.98);
    drawWoodPanel(panel, 17, 200, 58, 58, 0xf2e2c4, 0xc78f54, 1);

    this.portraitImg = this.add
      .image(46, 229, 'portraits_sheet', 4)
      .setScale(1.55)
      .setDepth(20);

    this.speakerTxt = this.add.text(84, 203, '', pixelTextStyle(9, '#ffd57a', 2)).setDepth(20);
    this.bodyTxt = this.add
      .text(84, 217, '', {
        ...pixelTextStyle(8, '#fff4dc', 1.5),
        wordWrap: { width: 298 },
        lineSpacing: 3,
      })
      .setDepth(20);

    makeWoodButton(this, {
      x: 426,
      y: 221,
      w: 66,
      h: 23,
      label: t(lang, 'next'),
      fillHex: 0x3f7a4c,
      hoverHex: 0x529960,
      borderHex: 0xf5c242,
      fontSize: 8,
      depth: 25,
      onClick: () => this.advance(),
    });

    makeWoodButton(this, {
      x: 426,
      y: 247,
      w: 66,
      h: 16,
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
    const beat = this.beats[this.beatIdx];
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

    // Expressive pixel portrait with cozy pop bounce (crowned Mochi during campaign finale!)
    if (this.mode === 'ending' && beat.speaker === 'Mochi' && this.textures.exists('portrait_mochi_crown')) {
      this.portraitImg.setTexture('portrait_mochi_crown');
    } else if (this.portraitImg.texture.key !== 'portraits_sheet') {
      this.portraitImg.setTexture('portraits_sheet', beat.portraitFrame ?? 4);
    } else {
      this.portraitImg.setFrame(beat.portraitFrame ?? 4);
    }
    this.portraitImg.setScale(1.35);
    this.tweens.killTweensOf(this.portraitImg);
    this.tweens.add({
      targets: this.portraitImg,
      scale: 1.55,
      duration: 220,
      ease: 'Back.Out',
    });

    this.speakerTxt.setText(lang === 'vi' ? beat.speakerVi : beat.speaker);
    this.speakerTxt.setColor(beat.color);
    this.pageTxt.setText(`${this.beatIdx + 1} / ${this.beats.length}`);

    this.fullText = lang === 'vi' ? beat.textVi : beat.text;
    this.typeTimer?.remove(false);
    // Show first line briskly via cozy typewriter effect
    this.revealIdx = Math.min(this.fullText.length, 2);
    this.bodyTxt.setText(this.fullText.slice(0, this.revealIdx));
    this.typeTimer = this.time.addEvent({
      delay: 16,
      repeat: Math.max(0, Math.ceil((this.fullText.length - this.revealIdx) / 2)),
      callback: () => {
        this.revealIdx = Math.min(this.fullText.length, this.revealIdx + 2);
        if (this.bodyTxt.active) this.bodyTxt.setText(this.fullText.slice(0, this.revealIdx));
      },
    });

    if (beat.speaker === 'Baron Crow') sound.crowCaw();
    else if (beat.speaker === 'Mochi' || beat.speaker === 'Sesame' || beat.speaker === 'Matcha') sound.meow();
  }

  private advance(): void {
    if (this.revealIdx < this.fullText.length) {
      this.typeTimer?.remove(false);
      this.revealIdx = this.fullText.length;
      this.bodyTxt.setText(this.fullText);
      return;
    }
    this.beatIdx++;
    if (this.beatIdx >= this.beats.length) {
      this.finish();
      return;
    }
    this.renderBeat();
  }

  private finish(): void {
    this.typeTimer?.remove(false);
    store.markStorySeen();
    transitionToScene(this, this.nextScene, {}, 'iris');
  }
}
