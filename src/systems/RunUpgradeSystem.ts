import type { Player } from "../entities/Player";

export type UpgradeId =
  | "vitality"
  | "swiftness"
  | "sparkDamage"
  | "sparkRate"
  | "fireballPower"
  | "cooldown"
  | "trailPower"
  | "regeneration";

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  color: number;
  baseCost: number; // custo da 1ª compra; sobe a cada nível já comprado
}

// Custo do próximo nível: cresce ~55% por nível já adquirido.
export function upgradeCost(def: UpgradeDefinition, currentLevel: number): number {
  return Math.round(def.baseCost * Math.pow(1.55, currentLevel));
}

export interface RunModifiers {
  moveSpeed: number;
  basicDamage: number;
  basicFireRate: number;
  fireballDamage: number;
  cooldown: number;
  trailDamage: number;
  regenBonus: number;
}

export const UPGRADE_CATALOG: readonly UpgradeDefinition[] = [
  { id: "vitality", name: "Coração de Brasa", description: "+20 HP máximo e cura 20 HP", color: 0xe65a3c, baseCost: 30 },
  { id: "swiftness", name: "Passos de Cinza", description: "+10% velocidade de movimento", color: 0xd9a45b, baseCost: 35 },
  { id: "sparkDamage", name: "Pólvora Densa", description: "+25% dano das armas/tiro", color: 0xffd36a, baseCost: 40 },
  { id: "sparkRate", name: "Gatilho Rápido", description: "+15% cadência do tiro", color: 0xf0a34a, baseCost: 40 },
  { id: "fireballPower", name: "Núcleo Vulcânico", description: "+20% dano da Bola de Fogo", color: 0xff7040, baseCost: 35 },
  { id: "cooldown", name: "Fluxo Elemental", description: "-10% cooldown de skills/melee", color: 0xb78cff, baseCost: 45 },
  { id: "trailPower", name: "Pegadas Ardentes", description: "+25% dano do Rastro Ardente", color: 0xff914d, baseCost: 30 },
  { id: "regeneration", name: "Calor Restaurador", description: "+1 HP/s de regeneração entre ondas", color: 0x7bcf83, baseCost: 35 },
] as const;

export function createRunModifiers(): RunModifiers {
  return {
    moveSpeed: 1,
    basicDamage: 1,
    basicFireRate: 1,
    fireballDamage: 1,
    cooldown: 1,
    trailDamage: 1,
    regenBonus: 0,
  };
}

export function pickUpgradeChoices(
  count = 3,
  random: () => number = Math.random
): UpgradeDefinition[] {
  const pool = [...UPGRADE_CATALOG];
  const choices: UpgradeDefinition[] = [];
  while (choices.length < count && pool.length > 0) {
    const index = Math.floor(random() * pool.length);
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

export class RunUpgradeSystem {
  private levels = new Map<UpgradeId, number>();

  constructor(private player: Player, readonly modifiers: RunModifiers) {}

  apply(id: UpgradeId): void {
    this.levels.set(id, (this.levels.get(id) ?? 0) + 1);
    switch (id) {
      case "vitality":
        this.player.increaseMaxHp(20, 20);
        break;
      case "swiftness":
        this.modifiers.moveSpeed *= 1.1;
        break;
      case "sparkDamage":
        this.modifiers.basicDamage *= 1.25;
        break;
      case "sparkRate":
        this.modifiers.basicFireRate *= 1.15;
        break;
      case "fireballPower":
        this.modifiers.fireballDamage *= 1.2;
        break;
      case "cooldown":
        this.modifiers.cooldown *= 0.9;
        break;
      case "trailPower":
        this.modifiers.trailDamage *= 1.25;
        break;
      case "regeneration":
        this.modifiers.regenBonus += 1;
        break;
    }
  }

  level(id: UpgradeId): number {
    return this.levels.get(id) ?? 0;
  }

  // --- serialização para persistência entre salas do dungeon ---

  /** Retorna um record com os níveis atuais de cada upgrade. */
  snapshotLevels(): Record<string, number> {
    return Object.fromEntries(this.levels);
  }

  /**
   * Restaura níveis e modificadores a partir de snapshots salvos.
   * Não chama player.increaseMaxHp() — o HP máximo é restaurado pela DungeonScene.
   */
  restoreSnapshot(levels: Record<string, number>, mods: RunModifiers): void {
    this.levels = new Map(Object.entries(levels) as [UpgradeId, number][]);
    Object.assign(this.modifiers, mods);
  }
}
