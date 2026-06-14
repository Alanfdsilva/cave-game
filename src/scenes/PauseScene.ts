import Phaser from "phaser";
import { BALANCE } from "../config/balance";

export class PauseScene extends Phaser.Scene {
  private resuming = false;

  constructor() {
    super("Pause");
  }

  create(): void {
    this.resuming = false;
    const { baseWidth: w, baseHeight: h } = BALANCE.render;

    this.add.rectangle(0, 0, w, h, 0x120c08, 0.72).setOrigin(0);
    this.add
      .text(w / 2, h / 2 - 42, "Pausado", {
        fontFamily: "monospace",
        fontSize: "34px",
        color: "#ffcf8a",
      })
      .setOrigin(0.5);

    const resume = this.add
      .text(w / 2, h / 2 + 20, "Continuar", {
        fontFamily: "monospace",
        fontSize: "20px",
        color: "#1a120b",
        backgroundColor: "#ffb05a",
        padding: { x: 18, y: 10 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    resume.on("pointerover", () => resume.setBackgroundColor("#ffc878"));
    resume.on("pointerout", () => resume.setBackgroundColor("#ffb05a"));
    resume.on("pointerup", () => this.resumeGame());

    this.add
      .text(w / 2, h / 2 + 76, "ESC para continuar", {
        fontFamily: "monospace",
        fontSize: "14px",
        color: "#d6ae82",
      })
      .setOrigin(0.5);

    this.input.keyboard?.once("keydown-ESC", () => this.resumeGame());
  }

  private resumeGame(): void {
    if (this.resuming) return;
    this.resuming = true;
    this.scene.resume("HUD");
    this.scene.resume("Game");
    this.scene.stop();
  }
}
