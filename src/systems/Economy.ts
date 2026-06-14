import Phaser from "phaser";
import { EV } from "../config/events";

// Carteira da run. Ouro é creditado na morte de inimigos (CombatSystem) e gasto na Loja.
// Emite GOLD_CHANGED para o HUD/Loja (desacoplado, ARCHITECTURE.md decisão 4).
export class Economy {
  private _gold = 0;

  constructor(private scene: Phaser.Scene) {}

  get gold(): number {
    return this._gold;
  }

  add(amount: number): void {
    if (amount <= 0) return;
    this._gold += amount;
    this.scene.events.emit(EV.GOLD_CHANGED, this._gold);
  }

  canAfford(cost: number): boolean {
    return this._gold >= cost;
  }

  // Gasta se houver saldo. Retorna true se a compra ocorreu.
  trySpend(cost: number): boolean {
    if (cost < 0 || this._gold < cost) return false;
    this._gold -= cost;
    this.scene.events.emit(EV.GOLD_CHANGED, this._gold);
    return true;
  }
}
