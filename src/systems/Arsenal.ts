import Phaser from "phaser";
import {
  BALANCE,
  ClassId,
  classCanUse,
  clampWeaponLevel,
  MeleeWeaponId,
  RangedWeaponId,
} from "../config/balance";
import { EV } from "../config/events";
import { Economy } from "./Economy";

export interface RangedEffective {
  id: RangedWeaponId;
  name: string;
  level: number;
  damage: number;
  fireRate: number;
  magSize: number;
  reloadMs: number;
  speed: number;
  range: number;
  radius: number;
}
export interface MeleeEffective {
  id: MeleeWeaponId;
  name: string;
  level: number;
  damage: number;
  coneAngleDeg: number;
  range: number;
  cooldownMs: number;
}

// Loadout da run: armas possuídas (id -> nível 0-based) e equipadas. A classe restringe
// quais "mãos" podem ser usadas (mago = só leves). Compras passam pela Economy.
export class Arsenal {
  private rangedLevel = new Map<RangedWeaponId, number>();
  private meleeLevel = new Map<MeleeWeaponId, number>();
  private equippedRanged: RangedWeaponId;
  private equippedMelee: MeleeWeaponId | null = null;

  constructor(
    private scene: Phaser.Scene,
    private economy: Economy,
    private classId: ClassId = "mage"
  ) {
    const start = BALANCE.classes[classId].startingLoadout;
    this.equippedRanged = start.ranged;
    this.rangedLevel.set(start.ranged, 0); // arma inicial grátis no nível 0
    if (start.melee) {
      this.meleeLevel.set(start.melee, 0);
      this.equippedMelee = start.melee;
    }
  }

  emitChanged(): void {
    const melee = this.equippedMelee ? BALANCE.weapons.melee[this.equippedMelee].name : null;
    this.scene.events.emit(EV.WEAPON_CHANGED, BALANCE.weapons.ranged[this.equippedRanged].name, melee);
  }

  // --- regras de classe ---
  canUseRanged(id: RangedWeaponId): boolean {
    return classCanUse(this.classId, BALANCE.weapons.ranged[id].hand);
  }
  canUseMelee(id: MeleeWeaponId): boolean {
    return classCanUse(this.classId, BALANCE.weapons.melee[id].hand);
  }

  // --- estado ---
  rangedLevelOf(id: RangedWeaponId): number {
    return this.rangedLevel.get(id) ?? -1; // -1 = não possui
  }
  meleeLevelOf(id: MeleeWeaponId): number {
    return this.meleeLevel.get(id) ?? -1;
  }
  isRangedEquipped(id: RangedWeaponId): boolean {
    return this.equippedRanged === id;
  }
  isMeleeEquipped(id: MeleeWeaponId): boolean {
    return this.equippedMelee === id;
  }

  equippedRangedId(): RangedWeaponId {
    return this.equippedRanged;
  }

  equippedMeleeId(): MeleeWeaponId | null {
    return this.equippedMelee;
  }

  // Custo do próximo passo (adquirir se não possui, ou subir 1 nível). null = no máximo.
  rangedNextCost(id: RangedWeaponId): number | null {
    const levels = BALANCE.weapons.ranged[id].levels;
    const cur = this.rangedLevel.get(id);
    if (cur === undefined) return levels[0].cost;
    return cur + 1 < levels.length ? levels[cur + 1].cost : null;
  }
  meleeNextCost(id: MeleeWeaponId): number | null {
    const levels = BALANCE.weapons.melee[id].levels;
    const cur = this.meleeLevel.get(id);
    if (cur === undefined) return levels[0].cost;
    return cur + 1 < levels.length ? levels[cur + 1].cost : null;
  }

  // --- compras (adquirir/upar) ---
  buyRanged(id: RangedWeaponId): boolean {
    if (!this.canUseRanged(id)) return false;
    const cost = this.rangedNextCost(id);
    if (cost === null || !this.economy.trySpend(cost)) return false;
    const cur = this.rangedLevel.get(id);
    this.rangedLevel.set(id, cur === undefined ? 0 : cur + 1);
    if (cur === undefined) this.equippedRanged = id; // equipa ao adquirir
    this.emitChanged();
    return true;
  }
  buyMelee(id: MeleeWeaponId): boolean {
    if (!this.canUseMelee(id)) return false;
    const cost = this.meleeNextCost(id);
    if (cost === null || !this.economy.trySpend(cost)) return false;
    const cur = this.meleeLevel.get(id);
    this.meleeLevel.set(id, cur === undefined ? 0 : cur + 1);
    if (cur === undefined) this.equippedMelee = id;
    this.emitChanged();
    return true;
  }

  equipRanged(id: RangedWeaponId): void {
    if (this.rangedLevel.has(id)) {
      this.equippedRanged = id;
      this.emitChanged();
    }
  }
  equipMelee(id: MeleeWeaponId): void {
    if (this.meleeLevel.has(id)) {
      this.equippedMelee = id;
      this.emitChanged();
    }
  }

  // --- serialização para persistência entre salas do dungeon ---

  /** Retorna um objeto simples serializável com o estado atual do arsenal. */
  snapshot(): { rangedLevel: Record<string, number>; meleeLevel: Record<string, number>; equippedRanged: string; equippedMelee: string | null } {
    return {
      rangedLevel: Object.fromEntries(this.rangedLevel),
      meleeLevel: Object.fromEntries(this.meleeLevel),
      equippedRanged: this.equippedRanged,
      equippedMelee: this.equippedMelee,
    };
  }

  /** Restaura o estado do arsenal a partir de um snapshot (sem custo de ouro). */
  restore(snap: ReturnType<Arsenal["snapshot"]>): void {
    this.rangedLevel = new Map(Object.entries(snap.rangedLevel) as [RangedWeaponId, number][]);
    this.meleeLevel = new Map(Object.entries(snap.meleeLevel) as [MeleeWeaponId, number][]);
    this.equippedRanged = snap.equippedRanged as RangedWeaponId;
    this.equippedMelee = (snap.equippedMelee as MeleeWeaponId | null);
  }

  // --- stats efetivos da arma equipada (lidos pelo SkillSystem) ---
  ranged(): RangedEffective {
    const def = BALANCE.weapons.ranged[this.equippedRanged];
    const level = clampWeaponLevel(def.levels.length, this.rangedLevel.get(this.equippedRanged) ?? 0);
    const lvl = def.levels[level];
    return {
      id: this.equippedRanged,
      name: def.name,
      level,
      damage: lvl.damage,
      fireRate: lvl.fireRate,
      magSize: lvl.magSize,
      reloadMs: lvl.reloadMs,
      speed: def.speed,
      range: def.range,
      radius: def.radius,
    };
  }
  melee(): MeleeEffective | null {
    if (!this.equippedMelee) return null;
    const def = BALANCE.weapons.melee[this.equippedMelee];
    const level = clampWeaponLevel(def.levels.length, this.meleeLevel.get(this.equippedMelee) ?? 0);
    const lvl = def.levels[level];
    return {
      id: this.equippedMelee,
      name: def.name,
      level,
      damage: lvl.damage,
      coneAngleDeg: lvl.coneAngleDeg,
      range: lvl.range,
      cooldownMs: lvl.cooldownMs,
    };
  }
}
