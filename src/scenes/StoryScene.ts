import Phaser from 'phaser';
import { t } from '../data/i18n.ts';
import { ENDING_FEAST_BEATS, PROLOGUE_BEATS, VICTORY_STORY_CH1, type StoryBeat } from '../data/story.ts';
import { sound } from '../audio/SoundEngine.ts';
import { playSceneEnterTransition, transitionToScene } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { store } from '../systems/store.ts';
import { cssColorToHex, makeNineSlicePanel, makePixelText, makeWoodButton, sanitizePixelText } from '../ui/PixelUi.ts';

export class StoryScene extends Phaser.Scene {
  private beatIdx = 0;
  private nextScene = 'GardenScene';
  private beats: readonly StoryBeat[] = PROLOGUE_BEATS;
  private mode: 'prologue' | 'ch1_win' | 'ending' = 'prologue';
  private artImg!: Phaser.GameObjects.Image;
  private portraitImg!: Phaser.GameObjects.Image;
  private speakerTxt!: Phaser.GameObjects.BitmapText;
  private bodyTxt!: Phaser.GameObjects.BitmapText;
  private pageTxt!: Phaser.GameObjects.BitmapText;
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
    makePixelText(this, 12, 8, header, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffd57a',
      originX: 0,
      originY: 0.5,
      depth: 12,
    });

    this.pageTxt = makePixelText(this, 468, 8, `1 / ${this.beats.length}`, {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#d8c5b4',
      originX: 1,
      originY: 0.5,
      depth: 12,
    });

    // Dialogue 9-slice walnut brass frame + warm cream parchment portrait mat!
    makeNineSlicePanel(this, 10, 192, 460, 74, 0, 15);
    makeNineSlicePanel(this, 20, 202, 54, 54, 1, 16);

    this.portraitImg = this.add
      .image(47, 229, 'portraits_sheet', 4)
      .setScale(1)
      .setDepth(20);

    this.speakerTxt = makePixelText(this, 82, 200, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#ffd36e',
      originX: 0,
      originY: 0,
      depth: 20,
    });
    this.bodyTxt = makePixelText(this, 82, 214, '', {
      font: 'pixel_sm_outline',
      size: 13,
      color: '#fff4dc',
      originX: 0,
      originY: 0,
      maxWidth: 300,
      lineSpacing: 1,
      depth: 20,
    });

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
    this.portraitImg.setScale(0.86);
    this.tweens.killTweensOf(this.portraitImg);
    this.tweens.add({
      targets: this.portraitImg,
      scale: 1,
      duration: 220,
      ease: 'Back.Out',
    });

    this.speakerTxt.setText(sanitizePixelText(lang === 'vi' ? beat.speakerVi : beat.speaker));
    this.speakerTxt.setTint(cssColorToHex(beat.color || '#ffd36e'));
    this.pageTxt.setText(sanitizePixelText(`${this.beatIdx + 1} / ${this.beats.length}`));

    this.fullText = sanitizePixelText(lang === 'vi' ? beat.textVi : beat.text);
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
