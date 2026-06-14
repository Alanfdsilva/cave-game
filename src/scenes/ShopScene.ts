import Phaser from "phaser";
import { BALANCE, MeleeWeaponId, RangedWeaponId } from "../config/balance";
import { UPGRADE_CATALOG, upgradeCost } from "../systems/RunUpgradeSystem";
import type { GameScene } from "./GameScene";

// Loja entre ondas/salas: gasta ouro em melhorias de stat e em comprar/upar/equipar armas.
// Funciona tanto no modo arena (GameScene) quanto no modo dungeon (DungeonScene)
// via o parâmetro `gameSceneKey` recebido em `create()`.
export class ShopScene extends Phaser.Scene {
  private content!: Phaser.GameObjects.Container;
  private goldText!: Phaser.GameObjects.Text;
  private interactionReady = false;
  private gameSceneKey = "Game";

  constructor() {
    super("Shop");
  }

  private gs(): GameScene {
    return this.scene.get(this.gameSceneKey) as GameScene;
  }

  create(data: { wave: number; bossReward?: boolean; gameSceneKey?: string }): void {
    this.gameSceneKey = data.gameSceneKey ?? "Game";
    this.interactionReady = false;
    const { baseWidth: w, baseHeight: h } = BALANCE.render;

    this.add.rectangle(0, 0, w, h, 0x120b07, 0.95).setOrigin(0);
    this.add
      .text(w / 2, 22, data.bossReward ? "Chefe derrotado — Loja" : `Onda ${data.wave} concluída — Loja`, {
        fontFamily: "monospace",
        fontSize: "22px",
        color: "#ffcf8a",
      })
      .setOrigin(0.5, 0);
    this.goldText = this.add
      .text(w - 20, 24, "", { fontFamily: "monospace", fontSize: "18px", color: "#ffe07a" })
      .setOrigin(1, 0);

    this.add.text(40, 64, "MELHORIAS", { fontFamily: "monospace", fontSize: "14px", color: "#d8b187" });
    this.add.text(500, 64, "ARMAS", { fontFamily: "monospace", fontSize: "14px", color: "#d8b187" });

    this.content = this.add.container(0, 0);

    // Botão de fechar (texto muda conforme o modo).
    const btnLabel = this.gameSceneKey === "Dungeon" ? "Continuar  ▶   (Enter)" : "Próxima onda  ▶   (Enter)";
    const btn = this.add
      .rectangle(w / 2, h - 26, 260, 38, 0x5a2417, 1)
      .setStrokeStyle(2, 0xffb05a, 0.9)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(w / 2, h - 26, btnLabel, { fontFamily: "monospace", fontSize: "15px", color: "#ffe2b7" })
      .setOrigin(0.5);
    btn.on("pointerover", () => btn.setFillStyle(0x84351f));
    btn.on("pointerout", () => btn.setFillStyle(0x5a2417));
    btn.on("pointerup", () => this.close());
    this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER).once("down", () => this.close());

    this.render();
    // Impede que o clique que matou o último inimigo atravesse para um item.
    this.time.delayedCall(300, () => this.waitForPointerRelease());
  }

  private waitForPointerRelease(): void {
    if (this.input.activePointer.isDown) {
      this.time.delayedCall(50, () => this.waitForPointerRelease());
      return;
    }
    this.interactionReady = true;
  }

  private close(): void {
    if (!this.interactionReady) return;
    this.gs().closeShop();
    this.scene.stop();
  }

  private render(): void {
    const game = this.gs();
    this.goldText.setText(`Ouro: ${game.economy.gold} ◎`);
    this.content.removeAll(true);

    // Coluna esquerda: melhorias de stat.
    const rowH = 42;
    UPGRADE_CATALOG.forEach((def, i) => {
      const level = game.upgrades.level(def.id);
      const cost = upgradeCost(def, level);
      const afford = game.economy.canAfford(cost);
      this.row(40, 86 + i * rowH, 430, def.name, `Nv ${level} · ${def.description}`, `${cost} ◎`, def.color, afford, () => {
        if (game.buyUpgrade(def.id)) this.render();
      });
    });

    // Coluna direita: armas (ranged + melee).
    let y = 86;
    const rangedIds = Object.keys(BALANCE.weapons.ranged) as RangedWeaponId[];
    rangedIds.forEach((id) => {
      const def = BALANCE.weapons.ranged[id];
      const level = game.arsenal.rangedLevelOf(id);
      const cost = game.arsenal.rangedNextCost(id);
      const equipped = game.arsenal.isRangedEquipped(id);
      this.weaponRow(500, y, def.name, def.hand, level, cost, game.arsenal.canUseRanged(id), equipped,
        () => { if (game.buyRanged(id)) this.render(); },
        () => { game.equipRanged(id); this.render(); });
      y += rowH;
    });
    const meleeIds = Object.keys(BALANCE.weapons.melee) as MeleeWeaponId[];
    meleeIds.forEach((id) => {
      const def = BALANCE.weapons.melee[id];
      const level = game.arsenal.meleeLevelOf(id);
      const cost = game.arsenal.meleeNextCost(id);
      const equipped = game.arsenal.isMeleeEquipped(id);
      this.weaponRow(500, y, def.name, def.hand, level, cost, game.arsenal.canUseMelee(id), equipped,
        () => { if (game.buyMelee(id)) this.render(); },
        () => { game.equipMelee(id); this.render(); });
      y += rowH;
    });
  }

  // Linha de melhoria: clica para comprar (se tem ouro).
  private row(
    x: number,
    y: number,
    w: number,
    name: string,
    sub: string,
    costLabel: string,
    color: number,
    enabled: boolean,
    onBuy: () => void
  ): void {
    const bg = this.add.rectangle(x, y, w, 38, enabled ? 0x2a1a11 : 0x1c130d, 1).setOrigin(0).setStrokeStyle(2, color, enabled ? 0.85 : 0.3);
    this.content.add(bg);
    this.content.add(this.add.text(x + 10, y + 5, name, { fontFamily: "monospace", fontSize: "14px", color: enabled ? "#ffe2b7" : "#7a6450" }));
    this.content.add(this.add.text(x + 10, y + 22, sub, { fontFamily: "monospace", fontSize: "10px", color: "#a98a6a", wordWrap: { width: w - 90 } }).setOrigin(0, 0));
    this.content.add(this.add.text(x + w - 10, y + 12, costLabel, { fontFamily: "monospace", fontSize: "14px", color: enabled ? "#ffe07a" : "#7a6450" }).setOrigin(1, 0));
    if (enabled) {
      bg.setInteractive({ useHandCursor: true });
      bg.on("pointerover", () => bg.setFillStyle(0x3b2516));
      bg.on("pointerout", () => bg.setFillStyle(0x2a1a11));
      bg.on("pointerup", () => this.interactionReady && onBuy());
    }
  }

  // Linha de arma: comprar/upar (esquerda) + equipar (direita) + status de classe.
  private weaponRow(
    x: number,
    y: number,
    name: string,
    hand: string,
    level: number,
    nextCost: number | null,
    allowed: boolean,
    equipped: boolean,
    onBuy: () => void,
    onEquip: () => void
  ): void {
    const w = 420;
    const owned = level >= 0;
    const handLabel = hand === "light" ? "leve" : hand === "heavy" ? "pesada" : "2 mãos";
    const bg = this.add.rectangle(x, y, w, 38, allowed ? 0x241a2c : 0x171018, 1).setOrigin(0).setStrokeStyle(2, allowed ? 0x9a7bd0 : 0x4a3a55, allowed ? 0.8 : 0.4);
    this.content.add(bg);
    this.content.add(this.add.text(x + 10, y + 5, name, { fontFamily: "monospace", fontSize: "14px", color: allowed ? "#e9ddff" : "#6a5a78" }));
    const status = !allowed ? `Travado (${handLabel})` : owned ? `Nv ${level}${equipped ? " · equipada" : ""}` : "não comprada";
    this.content.add(this.add.text(x + 10, y + 22, status, { fontFamily: "monospace", fontSize: "10px", color: allowed ? "#b9a6d8" : "#6a5a78" }));

    if (!allowed) return;

    // Equipar (se possui e não está equipada).
    if (owned && !equipped) {
      const eq = this.add.text(x + w - 12, y + 22, "[Equipar]", { fontFamily: "monospace", fontSize: "11px", color: "#9bd36d" }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
      eq.on("pointerup", () => this.interactionReady && onEquip());
      this.content.add(eq);
    }

    // Comprar/Upar (canto superior direito).
    const costLabel = nextCost === null ? "MÁX" : `${owned ? "Upar" : "Comprar"}: ${nextCost} ◎`;
    const buyable = nextCost !== null && this.gs().economy.canAfford(nextCost);
    const buy = this.add.text(x + w - 12, y + 4, costLabel, { fontFamily: "monospace", fontSize: "13px", color: nextCost === null ? "#7a6450" : buyable ? "#ffe07a" : "#9a7c5a" }).setOrigin(1, 0);
    if (buyable) {
      buy.setInteractive({ useHandCursor: true });
      buy.on("pointerup", () => this.interactionReady && onBuy());
    }
    this.content.add(buy);
  }
}
