import Phaser from 'phaser';
import { t } from '../data/i18n.ts';
import {
  CH2_AQUEDUCT_BEATS,
  CH3_HARBOR_BEATS,
  CH4_SAKURA_BEATS,
  CH6_VOLCANO_BEATS,
  CH7_GLACIER_BEATS,
  CH8_STARLIGHT_BEATS,
  CH9_CORAL_BEATS,
  CH10_SKY_BEATS,
  ENDING_FEAST_BEATS,
  PROLOGUE_BEATS,
  VICTORY_STORY_CH1,
  type StoryBeat,
} from '../data/story.ts';
import { sound } from '../audio/SoundEngine.ts';
import { playSceneEnterTransition, transitionToScene } from '../fx/PixelTransition.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import { totalBagFishCount } from '../systems/gameState.ts';
import { mobileBridge } from '../systems/mobileBridge.ts';
import { store } from '../systems/store.ts';
import { cssColorToHex, makeNineSlicePanel, makePixelText, makeWoodButton, sanitizePixelText } from '../ui/PixelUi.ts';

export type StoryMode =
  | 'prologue'
  | 'ch1_win'
  | 'victory'
  | 'ending'
  | 'ch2'
  | 'ch3'
  | 'ch4'
  | 'ch6'
  | 'ch7'
  | 'ch8'
  | 'ch9'
  | 'ch10';

export class StoryScene extends Phaser.Scene {
  private beatIdx = 0;
  private nextScene = 'GardenScene';
  private beats: readonly StoryBeat[] = PROLOGUE_BEATS;
  private mode: StoryMode = 'prologue';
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

  init(data?: { nextScene?: string; mode?: StoryMode }): void {
    this.beatIdx = 0;
    this.nextScene = data?.nextScene ?? 'GardenScene';
    this.mode = data?.mode ?? 'prologue';
    switch (this.mode) {
      case 'ending':
        this.beats = ENDING_FEAST_BEATS;
        break;
      case 'ch1_win':
      case 'victory':
        this.beats = VICTORY_STORY_CH1;
        break;
      case 'ch2':
        this.beats = CH2_AQUEDUCT_BEATS;
        break;
      case 'ch3':
        this.beats = CH3_HARBOR_BEATS;
        break;
      case 'ch4':
        this.beats = CH4_SAKURA_BEATS;
        break;
      case 'ch6':
        this.beats = CH6_VOLCANO_BEATS;
        break;
      case 'ch7':
        this.beats = CH7_GLACIER_BEATS;
        break;
      case 'ch8':
        this.beats = CH8_STARLIGHT_BEATS;
        break;
      case 'ch9':
        this.beats = CH9_CORAL_BEATS;
        break;
      case 'ch10':
        this.beats = CH10_SKY_BEATS;
        break;
      default:
        this.beats = PROLOGUE_BEATS;
        break;
    }
  }

  create(): void {
    const presenceMap: Record<StoryMode, string> = {
      prologue: 'Prologue Story',
      ch1_win: 'Chapter 1 Epilogue',
      victory: 'Chapter 1 Epilogue',
      ch2: 'Chapter 2: Mossy Aqueduct',
      ch3: 'Chapter 3: Sunset Harbor',
      ch4: 'Chapter 4: Sakura Bridge',
      ch6: 'Chapter 6: Volcano Forge',
      ch7: 'Chapter 7: Frost Glacier',
      ch8: 'Chapter 8: Starlight Ruin',
      ch9: 'Chapter 9: Coral Citadel',
      ch10: 'Chapter 10: Sky Palace',
      ending: 'The Grand Sardine Feast',
    };
    platform.setPresence(presenceMap[this.mode]);
    playSceneEnterTransition(this, 'bayer', 240);
    sound.playBgm('title');

    const initArtKey = this.textures.exists(this.beats[0].artKey) ? this.beats[0].artKey : 'art_title_hero';
    // Lift Ch.7 glacier card slightly (-8px) so Mochi's boots sit cleanly above the dialogue bar
    const initArtY = initArtKey === 'story_ch7_glacier' ? 106 : 114;
    this.artImg = this.add.image(240, initArtY, initArtKey).setDisplaySize(480, 270);

    // Subtle letterbox bars for cozy storybook feel
    const bar = this.add.graphics().setDepth(10);
    bar.fillStyle(0x160f1c, 0.94);
    bar.fillRect(0, 0, 480, 16);
    bar.fillRect(0, 190, 480, 80);

    const lang = store.state.settings.lang;
    let header: string;
    if (this.mode === 'ending') {
      header =
        lang === 'vi'
          ? 'ĐẠI TIỆC CÁ MÒI HOÀNG HÔN — KẾT THÚC CHIẾN DỊCH!'
          : 'THE GRAND SARDINE FEAST — CAMPAIGN FINALE!';
    } else if (this.mode === 'ch1_win' || this.mode === 'victory') {
      header =
        lang === 'vi'
          ? 'CHƯƠNG 1 HOÀN THÀNH: ĐUỔI ĐƯỢC NAM TƯỚC QUẠ!'
          : 'CHAPTER 1 CLEAR: FEATHERS SCATTERED!';
    } else if (this.mode === 'ch2') {
      header = t(lang, 'storyCh2Title');
    } else if (this.mode === 'ch3') {
      header = t(lang, 'storyCh3Title');
    } else if (this.mode === 'ch4') {
      header = t(lang, 'storyCh4Title');
    } else if (this.mode === 'ch6') {
      header = t(lang, 'storyCh6Title');
    } else if (this.mode === 'ch7') {
      header = t(lang, 'storyCh7Title');
    } else if (this.mode === 'ch8') {
      header = t(lang, 'storyCh8Title');
    } else if (this.mode === 'ch9') {
      header = t(lang, 'storyCh9Title');
    } else if (this.mode === 'ch10') {
      header = t(lang, 'storyCh10Title');
    } else {
      header = t(lang, 'prologueHeader');
    }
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

    mobileBridge.setScene(
      'StoryScene',
      {
        onStoryNext: () => {
          sound.unlock();
          this.advance();
        },
        onStorySkip: () => {
          sound.unlock();
          this.finish();
        },
        onAction: () => {
          sound.unlock();
          this.advance();
        },
        onGoScene: (sceneKey, payload) => transitionToScene(this, sceneKey, payload ?? {}, 'iris'),
        onToggleLang: () => {
          store.updateSettings({ lang: store.state.settings.lang === 'en' ? 'vi' : 'en' });
          this.scene.restart({ nextScene: this.nextScene, mode: this.mode });
        },
      },
      {
        lang,
        coins: store.state.coins,
        fishCount: totalBagFishCount(store.state),
        ownedCats: store.state.ownedCats.length,
        zoneLabel: t(lang, 'story'),
        forceFit: true,
        focusNormX: 0.5,
      },
    );

    this.renderBeat();
  }

  private renderBeat(): void {
    const lang = store.state.settings.lang;
    const beat = this.beats[this.beatIdx];
    const nextArtKey = this.textures.exists(beat.artKey) ? beat.artKey : 'art_title_hero';
    if (this.artImg.texture.key !== nextArtKey) {
      this.artImg.setTexture(nextArtKey);
      this.cameras.main.flash(180, 255, 240, 210, false);
    }
    this.artImg.setY(nextArtKey === 'story_ch7_glacier' ? 106 : 114);
    this.artImg.setScale(1.03);
    this.tweens.killTweensOf(this.artImg);
    this.tweens.add({
      targets: this.artImg,
      scale: 1.0,
      duration: 2800,
      ease: 'Sine.Out',
    });

    // Expressive 1:1 (32x32) pixel portrait with cozy pop bounce (supports boss_portraits 1-3 & crowned Mochi!)
    const sheetKey =
      beat.portraitSheet === 'boss_portraits_3' && this.textures.exists('boss_portraits_3')
        ? 'boss_portraits_3'
        : beat.portraitSheet === 'boss_portraits_2' && this.textures.exists('boss_portraits_2')
          ? 'boss_portraits_2'
          : beat.portraitSheet === 'boss_portraits' && this.textures.exists('boss_portraits')
            ? 'boss_portraits'
            : 'portraits_sheet';
    const frameIdx = beat.portraitFrame ?? 4;
    if (this.mode === 'ending' && beat.speaker === 'Mochi' && this.textures.exists('portrait_mochi_crown')) {
      this.portraitImg.setTexture('portrait_mochi_crown');
    } else if (this.portraitImg.texture.key !== sheetKey) {
      this.portraitImg.setTexture(sheetKey, frameIdx);
    } else {
      this.portraitImg.setFrame(frameIdx);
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

    if (beat.speaker === 'Baron Crow' || beat.speaker === 'Emperor Seagull' || beat.speaker === 'Grand Orbis') {
      sound.crowCaw();
    } else if (beat.speaker === 'Pyroclast') {
      sound.fireSlam();
    } else if (beat.speaker === 'Lord Shiver') {
      sound.frostGale();
    } else if (beat.speaker === 'Kraken Chef') {
      sound.koiSplash();
    } else if (beat.speaker === 'Aurelion Whisker') {
      sound.comboChime(7, true);
    } else if (beat.speaker === 'King Mudslime' || beat.speaker === 'Admiral Pinch' || beat.speaker === 'Ronin Raccoon') {
      sound.mothBonk();
    } else if (
      beat.speaker === 'Mochi' ||
      beat.speaker === 'Sesame' ||
      beat.speaker === 'Nori' ||
      beat.speaker === 'Matcha' ||
      beat.speaker === 'Cloud'
    ) {
      sound.meow();
    }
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
