import Phaser from "phaser";
import { BALANCE } from "../config/balance";

// Tela calma de fim de run (WAVES.md: sem tela vermelha de derrota).
export class GameOverScene extends Phaser.Scene {
  constructor() {
    super("GameOver");
  }

  create(data: { wave: number; kills: number; victory?: boolean; theme?: string }): void {
    const w = BALANCE.render.baseWidth;
    const h = BALANCE.render.baseHeight;
    const victory = data.victory === true;

    this.add.rectangle(0, 0, w, h, victory ? 0x0d1a10 : 0x1a120b).setOrigin(0, 0);

    const headline = victory
      ? `${data.theme ?? "Dungeon"} — Concluído!`
      : `Você chegou à onda ${data.wave}`;
    const headlineColor = victory ? "#a8ffc0" : "#ffcf8a";

    this.add
      .text(w / 2, h / 2 - 60, headline, {
        fontFamily: "monospace",
        fontSize: "30px",
        color: headlineColor,
      })
      .setOrigin(0.5);

    const subline = victory
      ? `${data.kills} inimigos derrotados — A Caverna das Cinzas foi conquistada!`
      : `${data.kills} inimigos derrotados`;

    this.add
      .text(w / 2, h / 2 - 12, subline, {
        fontFamily: "monospace",
        fontSize: victory ? "14px" : "18px",
        color: victory ? "#7ad4a8" : "#e0b487",
      })
      .setOrigin(0.5);

    const btn = this.add
      .text(w / 2, h / 2 + 60, victory ? "▶  Jogar novamente" : "▶  Recomeçar", {
        fontFamily: "monospace",
        fontSize: "22px",
        color: "#1a120b",
        backgroundColor: "#ffb05a",
        padding: { x: 18, y: 10 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    btn.on("pointerover", () => btn.setBackgroundColor("#ffc878"));
    btn.on("pointerout", () => btn.setBackgroundColor("#ffb05a"));
    btn.on("pointerup", () => this.restart());

    this.input.keyboard?.once("keydown-SPACE", () => this.restart());
    this.input.keyboard?.once("keydown-ENTER", () => this.restart());
  }

  private restart(): void {
    this.scene.start("CharacterSelect");
  }
}
