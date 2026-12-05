import Phaser from 'phaser';
import { platform } from './platform/PlatformAdapter.ts';
import { BattleScene } from './scenes/BattleScene.ts';
import { BootScene } from './scenes/BootScene.ts';
import { FireflyScene } from './scenes/FireflyScene.ts';
import { FishingScene } from './scenes/FishingScene.ts';
import { GardenScene } from './scenes/GardenScene.ts';
import { GrillScene } from './scenes/GrillScene.ts';
import { StoryScene } from './scenes/StoryScene.ts';
import { TitleScene } from './scenes/TitleScene.ts';

async function bootstrap(): Promise<void> {
  await platform.init();

  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'game-container',
    width: 480,
    height: 270,
    backgroundColor: '#18121f',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: 480,
      height: 270,
    },
    scene: [BootScene, TitleScene, StoryScene, GardenScene, FishingScene, FireflyScene, GrillScene, BattleScene],
  };

  new Phaser.Game(config);
}

void bootstrap();
