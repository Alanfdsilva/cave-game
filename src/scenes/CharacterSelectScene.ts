import Phaser from "phaser";
import { BALANCE, type ClassId } from "../config/balance";

interface CharacterCard {
  id: ClassId;
  title: string;
  subtitle: string;
  skills: string[];
  texture: string;
  color: number;
}

const CHARACTERS: CharacterCard[] = [
  {
    id: "mage",
    title: "MAGO DE FOGO",
    subtitle: "Pistola leve e magia incendiaria",
    skills: ["Q  Bola de Fogo", "E  Rastro Ardente", "ESPACO  Dash"],
    texture: "player",
    color: 0xd65a24,
  },
  {
    id: "rifleman",
    title: "VETERANO",
    subtitle: "Brutamontes experiente com uma M4A4",
    skills: ["Q  Granada de impacto", "E  Escopeta de combate", "ESPACO  Dash"],
    texture: "soldier",
    color: 0x71804b,
  },
];

export class CharacterSelectScene extends Phaser.Scene {
  constructor() {
    super("CharacterSelect");
  }

  create(): void {
    const { baseWidth: width, baseHeight: height } = BALANCE.render;
    this.add.rectangle(0, 0, width, height, 0x17130e).setOrigin(0);
    this.add
      .text(width / 2, 42, "ESCOLHA SEU PERSONAGEM", {
        fontFamily: "monospace",
        fontSize: "27px",
        color: "#f4dfbd",
      })
      .setOrigin(0.5);
    this.add
      .text(width / 2, 78, "Cada personagem inicia com arma e habilidades proprias", {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#a99272",
      })
      .setOrigin(0.5);

    CHARACTERS.forEach((character, index) => {
      this.createCard(character, index === 0 ? width * 0.29 : width * 0.71, height / 2 + 28);
    });
  }

  private createCard(character: CharacterCard, x: number, y: number): void {
    const card = this.add
      .rectangle(x, y, 330, 340, 0x241c14, 1)
      .setStrokeStyle(3, character.color, 0.85)
      .setInteractive({ useHandCursor: true });
    const portrait = this.add.image(x, y - 83, character.texture, 0).setScale(3.1);
    this.add
      .text(x, y + 5, character.title, {
        fontFamily: "monospace",
        fontSize: "21px",
        color: "#ffe2b7",
      })
      .setOrigin(0.5);
    this.add
      .text(x, y + 38, character.subtitle, {
        fontFamily: "monospace",
        fontSize: "11px",
        color: "#bca486",
      })
      .setOrigin(0.5);
    this.add
      .text(x, y + 79, character.skills.join("\n"), {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#e7d1ae",
        lineSpacing: 8,
        align: "center",
      })
      .setOrigin(0.5, 0);
    const choose = this.add
      .text(x, y + 143, "SELECIONAR", {
        fontFamily: "monospace",
        fontSize: "14px",
        color: "#fff1d6",
        backgroundColor: "#4b3522",
        padding: { x: 15, y: 7 },
      })
      .setOrigin(0.5);

    const select = () => this.selectCharacter(character.id);
    card.on("pointerover", () => {
      card.setFillStyle(0x35271b);
      portrait.setScale(3.25);
      choose.setBackgroundColor("#735032");
    });
    card.on("pointerout", () => {
      card.setFillStyle(0x241c14);
      portrait.setScale(3.1);
      choose.setBackgroundColor("#4b3522");
    });
    card.on("pointerup", select);
    choose.setInteractive({ useHandCursor: true }).on("pointerup", select);
  }

  private selectCharacter(classId: ClassId): void {
    this.registry.set("classId", classId);
    // Fluxo dungeon: passa pela Aldeia antes de entrar na fase.
    this.scene.start("Village", { classId });
  }
}
