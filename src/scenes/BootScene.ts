import Phaser from 'phaser';
import { pixelTextStyle } from '../ui/PixelUi.ts';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload(): void {
    this.cameras.main.setBackgroundColor(0x18121f);
    const label = this.add.text(240, 122, 'KITTY GARDEN', pixelTextStyle(14, '#ffd77a', 3)).setOrigin(0.5);
    const barBg = this.add.rectangle(240, 146, 180, 10, 0x2c2036).setStrokeStyle(1, 0xb57c49);
    const barFill = this.add.rectangle(152, 146, 0, 6, 0xf5b942).setOrigin(0, 0.5);

    this.load.on('progress', (val: number) => {
      barFill.width = Math.round(176 * val);
    });
    this.load.once('complete', () => {
      label.destroy();
      barBg.destroy();
      barFill.destroy();
    });

    // Crisp 1-bit pixel bitmap fonts (ASCII + full 134 Vietnamese + game glyphs)
    this.load.bitmapFont('pixel_sm_outline', './assets/fonts/pixel_sm_outline.png', './assets/fonts/pixel_sm_outline.xml');
    this.load.bitmapFont('pixel_sm_plain', './assets/fonts/pixel_sm_plain.png', './assets/fonts/pixel_sm_plain.xml');
    this.load.bitmapFont('pixel_lg_outline', './assets/fonts/pixel_lg_outline.png', './assets/fonts/pixel_lg_outline.xml');

    // Relative `./assets/...` paths for Web, itch.io, Discord Activity & Electron portability
    this.load.image('art_title_hero', './assets/art/title_hero.png');
    this.load.image('art_story_crow', './assets/art/story_crow_crown.png');
    this.load.image('art_ending_feast', './assets/art/story_ending_feast.png');
    this.load.image('story_ch2_aqueduct', './assets/art/story_ch2_aqueduct.png');
    this.load.image('story_ch3_harbor', './assets/art/story_ch3_harbor.png');
    this.load.image('story_ch4_sakura', './assets/art/story_ch4_sakura.png');
    this.load.image('story_ch6_volcano', './assets/art/story_ch6_volcano.png');
    this.load.image('story_ch7_glacier', './assets/art/story_ch7_glacier.png');
    this.load.image('story_ch8_starlight', './assets/art/story_ch8_starlight.png');
    this.load.image('story_ch9_coral', './assets/art/story_ch9_coral.png');
    this.load.image('story_ch10_sky', './assets/art/story_ch10_sky.png');

    this.load.spritesheet('meadow_tiles_hd', './assets/sprites/meadow_tiles_hd.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('pond_rim_details', './assets/sprites/pond_rim_details.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('ui_frames', './assets/sprites/ui_frames.png', { frameWidth: 32, frameHeight: 32 });

    this.load.spritesheet('cats_sheet', './assets/sprites/cats_sheet.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('whisker_sword', './assets/sprites/whisker_sword.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('hats_sheet', './assets/sprites/hats_sheet.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('hats_sheet_2', './assets/sprites/hats_sheet_2.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('hats_sheet_3', './assets/sprites/hats_sheet_3.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('weapons_sheet', './assets/sprites/weapons_sheet.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('weapons_sheet_2', './assets/sprites/weapons_sheet_2.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('weapons_sheet_3', './assets/sprites/weapons_sheet_3.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('bento_icons', './assets/sprites/bento_icons.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('enemies_sheet', './assets/sprites/enemies_sheet.png', { frameWidth: 36, frameHeight: 36 });
    this.load.spritesheet('enemies_2', './assets/sprites/enemies_sheet_2.png', { frameWidth: 36, frameHeight: 36 });
    this.load.spritesheet('enemies_3', './assets/sprites/enemies_sheet_3.png', { frameWidth: 36, frameHeight: 36 });
    this.load.spritesheet('bosses_sheet', './assets/sprites/bosses_sheet.png', { frameWidth: 36, frameHeight: 36 });
    this.load.spritesheet('bosses_2', './assets/sprites/bosses_sheet_2.png', { frameWidth: 36, frameHeight: 36 });
    this.load.spritesheet('bosses_3', './assets/sprites/bosses_sheet_3.png', { frameWidth: 36, frameHeight: 36 });
    this.load.image('sardine_cannon', './assets/sprites/sardine_cannon.png');
    this.load.spritesheet('fish_sheet', './assets/sprites/fish_sheet.png', { frameWidth: 24, frameHeight: 16 });
    this.load.spritesheet('fish_sheet_2', './assets/sprites/fish_sheet_2.png', { frameWidth: 24, frameHeight: 16 });
    this.load.spritesheet('fish_sheet_3', './assets/sprites/fish_sheet_3.png', { frameWidth: 24, frameHeight: 16 });
    this.load.spritesheet('treasure_chest', './assets/sprites/treasure_chest.png', { frameWidth: 24, frameHeight: 24 });
    this.load.spritesheet('grass_tufts', './assets/sprites/grass_tufts.png', { frameWidth: 20, frameHeight: 20 });
    this.load.spritesheet('rock_moss', './assets/sprites/rock_moss.png', { frameWidth: 24, frameHeight: 18 });
    this.load.spritesheet('lily_pad', './assets/sprites/lily_pad.png', { frameWidth: 20, frameHeight: 14 });
    this.load.spritesheet('cattail', './assets/sprites/cattail.png', { frameWidth: 16, frameHeight: 28 });
    this.load.spritesheet('flowers', './assets/sprites/flowers.png', { frameWidth: 12, frameHeight: 12 });
    this.load.spritesheet('slash_arc', './assets/sprites/slash_arc.png', { frameWidth: 28, frameHeight: 28 });
    this.load.spritesheet('particles', './assets/sprites/particles.png', { frameWidth: 8, frameHeight: 8 });
    this.load.spritesheet('icons', './assets/sprites/icons.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('portraits_sheet', './assets/sprites/portraits_sheet.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('boss_portraits', './assets/sprites/boss_portraits_sheet.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('boss_portraits_2', './assets/sprites/boss_portraits_2.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('boss_portraits_3', './assets/sprites/boss_portraits_3.png', { frameWidth: 32, frameHeight: 32 });
    this.load.image('portrait_mochi_crown', './assets/sprites/portrait_mochi_crown.png');
    this.load.spritesheet('decor_sheet', './assets/sprites/decor_sheet.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('decor_2', './assets/sprites/decor_sheet_2.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('cottage_furniture', './assets/sprites/cottage_furniture.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('cavern_sheet', './assets/sprites/cavern_sheet.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('regatta_sheet', './assets/sprites/regatta_sheet.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('bonsai_sheet', './assets/sprites/bonsai_sheet.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('kittens_sheet', './assets/sprites/kittens_sheet.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('festival_props', './assets/sprites/festival_props.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('photo_stickers', './assets/sprites/photo_stickers.png', { frameWidth: 24, frameHeight: 24 });
    this.load.spritesheet('trees_sheet', './assets/sprites/trees_sheet.png', { frameWidth: 48, frameHeight: 64 });
    this.load.spritesheet('structures_sheet', './assets/sprites/structures_sheet.png', { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('emotes_sheet', './assets/sprites/emotes_sheet.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('props_extra', './assets/sprites/props_extra.png', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('critters_sheet', './assets/sprites/critters_sheet.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('critters_extra', './assets/sprites/critters_extra.png', { frameWidth: 16, frameHeight: 16 });

    this.load.image('tree_oak', './assets/sprites/tree_oak.png');
    this.load.image('bush_moss', './assets/sprites/bush_moss.png');
    this.load.image('fallen_log', './assets/sprites/fallen_log.png');
    this.load.image('cat_wagon', './assets/sprites/cat_wagon.png');
    this.load.image('crow_tower', './assets/sprites/crow_tower.png');

    this.load.image('bg_castle_clouds', './assets/bg/castle_clouds.png');
    this.load.image('bg_castle_far', './assets/bg/castle_far.png');
    this.load.image('bg_castle_mid', './assets/bg/castle_mid.png');
    this.load.image('bg_brick_road', './assets/bg/brick_road.png');
    this.load.image('bg_cavern_far', './assets/bg/bg_cavern_far.png');
    this.load.image('bg_cavern_mid', './assets/bg/bg_cavern_mid.png');
    this.load.image('bg_cavern_ground', './assets/bg/bg_cavern_ground.png');
    for (const ch of [2, 3, 4, 5, 6, 7, 8, 9, 10] as const) {
      this.load.image(`bg_ch${ch}_far`, `./assets/bg/bg_ch${ch}_far.png`);
      this.load.image(`bg_ch${ch}_mid`, `./assets/bg/bg_ch${ch}_mid.png`);
      this.load.image(`bg_ch${ch}_road`, `./assets/bg/bg_ch${ch}_road.png`);
    }
  }

  create(): void {
    const mode = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('mode') : null;
    if (mode === 'v3') {
      this.scene.start('WorldScene');
      return;
    }
    this.scene.start('TitleScene');
  }
}
