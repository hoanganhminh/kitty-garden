import Phaser from 'phaser';
import { sound } from './audio/SoundEngine.ts';
import { platform } from './platform/PlatformAdapter.ts';
import { BattleScene } from './scenes/BattleScene.ts';
import { BonsaiScene } from './scenes/BonsaiScene.ts';
import { BootScene } from './scenes/BootScene.ts';
import { CavernScene } from './scenes/CavernScene.ts';
import { CottageScene } from './scenes/CottageScene.ts';
import { FireflyScene } from './scenes/FireflyScene.ts';
import { FishingScene } from './scenes/FishingScene.ts';
import { GardenScene } from './scenes/GardenScene.ts';
import { GrillScene } from './scenes/GrillScene.ts';
import { LilyHopScene } from './scenes/LilyHopScene.ts';
import { RegattaScene } from './scenes/RegattaScene.ts';
import { StoryScene } from './scenes/StoryScene.ts';
import { TitleScene } from './scenes/TitleScene.ts';
import { WorldScene } from './v3/scenes/WorldScene.ts';
import { initMusicLibrary } from './ui/MusicLibrary.ts';
import { initPortraitDeck } from './ui/PortraitDeck.ts';

async function bootstrap(): Promise<void> {
  sound.bindGlobalUnlock();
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
      autoCenter: Phaser.Scale.NO_CENTER,
      width: 480,
      height: 270,
    },
    scene: [BootScene, TitleScene, StoryScene, GardenScene, CottageScene, CavernScene, RegattaScene, BonsaiScene, FishingScene, FireflyScene, GrillScene, LilyHopScene, BattleScene, WorldScene],
  };

  const game = new Phaser.Game(config);
  const portraitDeck = initPortraitDeck(game);
  initMusicLibrary();
  const applyPawCursor = () => {
    if (game.canvas) {
      game.canvas.style.cursor = "url('./assets/sprites/cursor_paw.png') 1 1, auto";
    }
  };
  applyPawCursor();
  game.events.once(Phaser.Core.Events.READY, () => {
    applyPawCursor();
    portraitDeck.refresh();
  });
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    portraitDeck.destroy();
  });
}

void bootstrap();
