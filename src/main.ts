import Phaser from "phaser";
import { BALANCE } from "./config/balance";
import { BootScene } from "./scenes/BootScene";
import { GameScene } from "./scenes/GameScene";
import { VillageScene } from "./scenes/VillageScene";
import { DungeonScene } from "./scenes/DungeonScene";
import { HUDScene } from "./scenes/HUDScene";
import { GameOverScene } from "./scenes/GameOverScene";
import { PauseScene } from "./scenes/PauseScene";
import { ShopScene } from "./scenes/ShopScene";
import { CharacterSelectScene } from "./scenes/CharacterSelectScene";

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#2b1d12",
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: BALANCE.render.baseWidth,
    height: BALANCE.render.baseHeight,
  },
  physics: {
    default: "arcade",
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  // Fluxo novo:  Boot → CharacterSelect → Village → Dungeon → GameOver
  // GameScene mantida para o modo arena clássico (acessível via debug/console).
  scene: [BootScene, CharacterSelectScene, VillageScene, DungeonScene, GameScene, HUDScene, PauseScene, ShopScene, GameOverScene],
};

const game = new Phaser.Game(config);

// Botão direito é o golpe melee — sem menu de contexto do navegador.
game.input.mouse?.disableContextMenu();

// Hook de debug em dev (inspeção via console/preview). Removido no build de produção.
if (import.meta.env.DEV) {
  (window as unknown as { game: Phaser.Game }).game = game;
}
