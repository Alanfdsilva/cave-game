// Fonte ÚNICA de todos os números do jogo.
// Skills/inimigos/ondas referenciam SKILLS.md e WAVES.md. Ajuste aqui, em lugar nenhum mais.

export type EnemyKind = "slime" | "bat" | "golem" | "boss";

export interface WaveComposition {
  slime: number;
  bat: number;
  golem: number;
}

export type BossPhase = 1 | 2 | 3;

export interface BossPhaseTuning {
  moveSpeed: number;
  attackCooldownMs: number;
  spinWindupMs: number;
  jumpEnabled: boolean;
  jumpWindupMs: number;
  jumpDurationMs: number;
  jumpCooldownMs: number;
  grabEnabled: boolean;
  grabWindupMs: number;
  grabCooldownMs: number;
  rockWindupMs: number;
  rockFlightMs: number;
  rockRadius: number;
}

// Armas. `hand` define o peso; uma classe só usa as mãos que permite (mago = só "light").
export type WeaponHand = "light" | "heavy" | "twoHanded";
export type RangedWeaponId = "pistol" | "m4a4";
export type MeleeWeaponId = "knife" | "dagger" | "machete" | "axe" | "axe2h";
export type ClassId = "mage" | "rifleman";

export interface RangedLevel {
  damage: number;
  fireRate: number; // tiros por segundo
  magSize: number;  // balas por cartucho
  reloadMs: number; // tempo de recarga em ms
  cost: number; // ouro para CHEGAR a este nível (nível 0 = 0)
}
export interface MeleeLevel {
  damage: number;
  coneAngleDeg: number;
  range: number;
  cooldownMs: number;
  cost: number;
}
export interface RangedWeaponDef {
  name: string;
  hand: WeaponHand;
  speed: number;
  range: number;
  radius: number;
  levels: RangedLevel[];
}
export interface MeleeWeaponDef {
  name: string;
  hand: WeaponHand;
  levels: MeleeLevel[];
}

export const BALANCE = {
  world: { width: 1600, height: 1200 },

  // Resolução base 960x540, câmera com zoom 2x (TECH_STACK.md).
  render: { baseWidth: 960, baseHeight: 540, cameraZoom: 1.0, cameraLerp: 0.08 },

  audio: {
    masterVolume: 0.22,
    ambientVolume: 0.035,
  },

  player: {
    maxHp: 100,
    speed: 180, // px/s
    regenPerSec: 2, // só ativo no intervalo entre ondas
    radius: 12,
    visualScale: 1.5,
  },

  // Ataque básico — Fagulha (botão esquerdo, sem cooldown relevante).
  basicAttack: {
    damage: 8,
    speed: 400, // px/s
    range: 350, // px
    fireRate: 2.5, // tiros por segundo
    radius: 4,
  },

  // Skills Q/E/Espaço (números definidos em SKILLS.md).
  skills: {
    fireball: {
      directDamage: 30,
      aoeDamage: 15,
      aoeRadius: 60,
      cooldownMs: 4000,
      speed: 500,
      range: 500,
      radius: 8,
    },
    // Espaço — Dash: reposicionamento rápido na direção do movimento (ou do cursor se parado).
    dash: {
      distance: 220, // px percorridos no impulso
      durationMs: 160, // duração do impulso (velocidade = distance / duração)
      cooldownMs: 1500,
    },
    fireTrail: {
      tickDamage: 10, // por segundo sobre a chama
      cooldownMs: 12000,
      durationMs: 3000, // duração do efeito no player
      patchDurationMs: 2500, // cada poça
      patchTickMs: 500,
      dropIntervalMs: 100,
      speedBonus: 0.2, // +20% velocidade durante o efeito
      patchSize: 24,
      maxPatches: 30,
    },
    grenade: {
      damage: 38,
      aoeRadius: 76,
      maxRange: 560,
      flightMs: 520,
      cooldownMs: 5200,
    },
    shotgun: {
      damage: 30,
      coneAngleDeg: 72,
      range: 165,
      knockback: 46,
      recoilDistance: 72,
      recoilDurationMs: 150,
      cooldownMs: 6800,
    },
  },

  enemies: {
    slime: { hp: 25, speed: 80, contactDamage: 8, contactCooldownMs: 1000, radius: 10 },
    bat: { hp: 12, speed: 160, contactDamage: 5, contactCooldownMs: 800, radius: 8 },
    golem: {
      hp: 120,
      speed: 50,
      contactDamage: 18,
      contactCooldownMs: 1200,
      radius: 16,
      knockbackResist: 0.7, // recebe só 30% do knockback
    },
    boss: {
      name: "Colosso de Cinzas",
      hp: 700,
      speed: 60,
      contactDamage: 0,
      contactCooldownMs: 1000,
      radius: 24,
      knockbackResist: 0.85,
      spinRange: 140,
      spinRadius: 155,
      spinDamage: 22,
      jumpRange: 660,
      jumpMinRange: 140,
      jumpRadius: 105,
      jumpDamage: 28,
      grabRange: 480,
      grabWidth: 70,
      grabPullMs: 260,
      grabDamage: 8,
      rockDamage: 20,
      phases: {
        1: {
          moveSpeed: 60,
          attackCooldownMs: 1400,
          spinWindupMs: 420,
          jumpEnabled: false,
          jumpWindupMs: 600,
          jumpDurationMs: 460,
          jumpCooldownMs: 4200,
          grabEnabled: false,
          grabWindupMs: 650,
          grabCooldownMs: 5000,
          rockWindupMs: 350,
          rockFlightMs: 500,
          rockRadius: 72,
        },
        2: {
          moveSpeed: 68,
          attackCooldownMs: 1050,
          spinWindupMs: 340,
          jumpEnabled: true,
          jumpWindupMs: 520,
          jumpDurationMs: 400,
          jumpCooldownMs: 3400,
          grabEnabled: true,
          grabWindupMs: 560,
          grabCooldownMs: 4200,
          rockWindupMs: 300,
          rockFlightMs: 430,
          rockRadius: 72,
        },
        3: {
          moveSpeed: 86,
          attackCooldownMs: 600,
          spinWindupMs: 220,
          jumpEnabled: true,
          jumpWindupMs: 300,
          jumpDurationMs: 280,
          jumpCooldownMs: 1700,
          grabEnabled: true,
          grabWindupMs: 220,
          grabCooldownMs: 2000,
          rockWindupMs: 160,
          rockFlightMs: 260,
          rockRadius: 110,
        },
      } as Record<BossPhase, BossPhaseTuning>,
    },
  },

  waves: {
    interWaveMs: 8000,
    spawnGroupMin: 2,
    spawnGroupMax: 4,
    groupIntervalMs: 1000,
    maxConcurrent: 15,
    minSpawnDistFromPlayer: 250,
    spawnTelegraphMs: 450,
    bellLeadMs: 1000, // sino 1s antes da próxima onda
    // Ondas 1–10 desenhadas à mão (WAVES.md).
    composition: [
      { slime: 4, bat: 0, golem: 0 },
      { slime: 6, bat: 0, golem: 0 },
      { slime: 5, bat: 3, golem: 0 },
      { slime: 6, bat: 4, golem: 0 },
      { slime: 6, bat: 4, golem: 1 },
      { slime: 7, bat: 5, golem: 1 },
      { slime: 6, bat: 6, golem: 2 },
      { slime: 7, bat: 6, golem: 2 },
      { slime: 7, bat: 7, golem: 2 },
      { slime: 8, bat: 7, golem: 3 },
    ] as WaveComposition[],
    // Onda 11+ procedural, usando a onda 10 como base.
    procedural: { hpScalePerWave: 0.1, damageScalePerWave: 0.05 },
  },

  // Ouro creditado na morte do inimigo (auto) + bônus por onda limpa.
  economy: {
    gold: { slime: 2, bat: 1, golem: 6, boss: 60 } as Record<EnemyKind, number>,
    waveClearBonus: 5,
    bossClearBonus: 80, // além do drop do boss; recompensa de vitória
  },

  // Classes: que mãos cada uma pode equipar. Mago casta com uma das mãos -> só armas leves.
  classes: {
    mage: {
      name: "Mago de Fogo",
      allowedHands: ["light"] as WeaponHand[],
      startingLoadout: { ranged: "pistol" as RangedWeaponId, melee: null as MeleeWeaponId | null },
    },
    rifleman: {
      name: "Veterano",
      allowedHands: ["light", "heavy", "twoHanded"] as WeaponHand[],
      startingLoadout: { ranged: "m4a4" as RangedWeaponId, melee: null as MeleeWeaponId | null },
    },
  } as Record<
    ClassId,
    {
      name: string;
      allowedHands: WeaponHand[];
      startingLoadout: { ranged: RangedWeaponId; melee: MeleeWeaponId | null };
    }
  >,

  weapons: {
    ranged: {
      pistol: {
        name: "Pistola",
        hand: "light",
        speed: 460,
        range: 360,
        radius: 4,
        levels: [
          { damage: 8,  fireRate: 1.8, magSize: 12, reloadMs: 1800, cost: 0   },
          { damage: 12, fireRate: 2.0, magSize: 14, reloadMs: 1600, cost: 45  },
          { damage: 17, fireRate: 2.3, magSize: 16, reloadMs: 1400, cost: 100 },
          { damage: 24, fireRate: 2.6, magSize: 18, reloadMs: 1200, cost: 190 },
        ],
      },
      m4a4: {
        name: "M4A4",
        hand: "twoHanded",
        speed: 650,
        range: 560,
        radius: 3,
        levels: [
          { damage: 7, fireRate: 8.5, magSize: 30, reloadMs: 2200, cost: 0 },
          { damage: 10, fireRate: 9.0, magSize: 32, reloadMs: 2050, cost: 90 },
          { damage: 14, fireRate: 9.5, magSize: 35, reloadMs: 1900, cost: 190 },
          { damage: 19, fireRate: 10.0, magSize: 40, reloadMs: 1700, cost: 330 },
        ],
      },
    } as Record<RangedWeaponId, RangedWeaponDef>,
    melee: {
      knife: {
        name: "Faca",
        hand: "light",
        levels: [
          { damage: 14, coneAngleDeg: 70, range: 92, cooldownMs: 700, cost: 35 },
          { damage: 20, coneAngleDeg: 74, range: 96, cooldownMs: 660, cost: 80 },
          { damage: 28, coneAngleDeg: 78, range: 100, cooldownMs: 620, cost: 150 },
        ],
      },
      dagger: {
        name: "Adaga",
        hand: "light",
        levels: [
          { damage: 10, coneAngleDeg: 54, range: 82, cooldownMs: 450, cost: 50 },
          { damage: 15, coneAngleDeg: 57, range: 86, cooldownMs: 420, cost: 95 },
          { damage: 21, coneAngleDeg: 60, range: 90, cooldownMs: 390, cost: 165 },
        ],
      },
      machete: {
        name: "Facão",
        hand: "heavy",
        levels: [
          { damage: 30, coneAngleDeg: 92, range: 120, cooldownMs: 950, cost: 120 },
          { damage: 42, coneAngleDeg: 96, range: 126, cooldownMs: 900, cost: 220 },
        ],
      },
      axe: {
        name: "Machado",
        hand: "heavy",
        levels: [
          { damage: 40, coneAngleDeg: 80, range: 118, cooldownMs: 1100, cost: 150 },
          { damage: 56, coneAngleDeg: 84, range: 124, cooldownMs: 1050, cost: 260 },
        ],
      },
      axe2h: {
        name: "Machado de Duas Mãos",
        hand: "twoHanded",
        levels: [
          { damage: 64, coneAngleDeg: 100, range: 150, cooldownMs: 1500, cost: 240 },
          { damage: 88, coneAngleDeg: 104, range: 158, cooldownMs: 1450, cost: 420 },
        ],
      },
    } as Record<MeleeWeaponId, MeleeWeaponDef>,
  },
} as const;

// Composição da onda N (1-indexed). Onda 11+ herda a 10 e escala via CombatSystem/WaveSystem.
export function compositionForWave(wave: number): WaveComposition {
  const list = BALANCE.waves.composition;
  if (wave <= list.length) return list[wave - 1];
  return list[list.length - 1];
}

// Multiplicador de HP para ondas procedurais (>10).
export function hpScale(wave: number): number {
  if (wave <= 10) return 1;
  return 1 + BALANCE.waves.procedural.hpScalePerWave * (wave - 10);
}

// Multiplicador de dano para ondas procedurais (>10).
export function damageScale(wave: number): number {
  if (wave <= 10) return 1;
  return 1 + BALANCE.waves.procedural.damageScalePerWave * (wave - 10);
}

export function isBossWave(wave: number): boolean {
  return wave > 0 && wave <= 15 && wave % 5 === 0;
}

export function bossAttackForDistance(distance: number): "spin" | "jump" | "rock" {
  const boss = BALANCE.enemies.boss;
  if (distance < boss.spinRange) return "spin";
  if (distance >= boss.jumpMinRange && distance <= boss.jumpRange) return "jump";
  return "rock";
}

export function shouldBossGrabAfterJump(distance: number): boolean {
  const boss = BALANCE.enemies.boss;
  return distance > boss.spinRange && distance <= boss.grabRange;
}

export function bossPhaseForHealth(hp: number, maxHp: number): BossPhase {
  const pct = maxHp > 0 ? hp / maxHp : 0;
  if (pct >= 0.66) return 1;
  if (pct > 0.33) return 2;
  return 3;
}

export function bossPhaseTuning(phase: BossPhase): BossPhaseTuning {
  return BALANCE.enemies.boss.phases[phase];
}

export function goldForEnemy(kind: EnemyKind): number {
  return BALANCE.economy.gold[kind] ?? 0;
}

export function classCanUse(classId: ClassId, hand: WeaponHand): boolean {
  return BALANCE.classes[classId].allowedHands.includes(hand);
}

// Nível máximo (0-indexed) de uma arma; clampa quem está acima do catálogo.
export function clampWeaponLevel(levelCount: number, level: number): number {
  return Math.max(0, Math.min(level, levelCount - 1));
}
