// Configuração do sistema de dungeons por fases.
// Cada fase tem um layout fixo de salas conectadas por portas N/S/L/O.

import type { EnemyKind } from "./balance";

// ─── Tipos base ───────────────────────────────────────────────────────────────

export type RoomType = "start" | "combat" | "treasure" | "shop" | "boss";
export type DoorDir = "north" | "south" | "east" | "west";

export interface RoomEnemy {
  kind: EnemyKind;
  count: number;
}

export interface RoomDef {
  id: number;
  type: RoomType;
  /** Posição na grade do mini-mapa. */
  gridX: number;
  gridY: number;
  /** Direções onde há abertura de porta. */
  doors: DoorDir[];
  /** id da sala conectada em cada direção. */
  connectedRooms: Partial<Record<DoorDir, number>>;
  /** Inimigos a spawnar (vazio para treasure/shop/start). */
  enemies: RoomEnemy[];
  /** Quantidade de jarras na sala (treasure / start). */
  jarCount?: number;
}

export interface DungeonLayout {
  rooms: RoomDef[];
  startRoomId: number;
  bossRoomId: number;
  /** Nome exibido na HUD / tela de vitória. */
  theme: string;
}

// Direção oposta: necessário para saber onde spawnar o player ao entrar numa sala.
export const OPPOSITE_DIR: Record<DoorDir, DoorDir> = {
  north: "south",
  south: "north",
  east: "west",
  west: "east",
};

// ─── Snapshot do Arsenal (serializado entre salas) ─────────────────────────────

export interface ArsenalSnapshot {
  rangedLevel: Record<string, number>;
  meleeLevel: Record<string, number>;
  equippedRanged: string;
  equippedMelee: string | null;
}

// ─── Estado persistente entre salas da mesma run ──────────────────────────────

export interface DungeonRunState {
  classId: string;
  hp: number;
  maxHp: number;
  gold: number;
  potions: number;
  clearedRooms: number[];
  /** Salas que o jogador já pisou (controla fog of war do mini-mapa). */
  visitedRooms: number[];
  /** Layout gerado proceduralmente para esta run. */
  layout: DungeonLayout;
  roomId: number;
  /** Direção de onde o player veio (null = início da run). */
  fromDir: DoorDir | null;
  arsenalSnapshot: ArsenalSnapshot;
  /** Nível de cada upgrade comprado. */
  upgradeLevels: Record<string, number>;
  /** Valores dos RunModifiers (snapshot após upgrades da aldeia). */
  modifiers: {
    moveSpeed: number;
    basicDamage: number;
    basicFireRate: number;
    fireballDamage: number;
    cooldown: number;
    trailDamage: number;
    regenBonus: number;
  };
}

// ─── Fase 1: Caverna das Cinzas ────────────────────────────────────────────────
//
// Layout da grade (gridX, gridY):
//
//  [0-START] → [1-COMBAT] → [2-COMBAT] → [4-COMBAT] → [7-BOSS]
//                  ↓                          ↓
//             [3-TREASURE]               [5-SHOP]
//                                             ↓
//                                        [6-TREASURE]
//
export const PHASE_1: DungeonLayout = {
  startRoomId: 0,
  bossRoomId: 7,
  theme: "Caverna das Cinzas",
  rooms: [
    {
      id: 0,
      type: "start",
      gridX: 0,
      gridY: 0,
      doors: ["east"],
      connectedRooms: { east: 1 },
      enemies: [],
      jarCount: 2,
    },
    {
      id: 1,
      type: "combat",
      gridX: 1,
      gridY: 0,
      doors: ["west", "east", "south"],
      connectedRooms: { west: 0, east: 2, south: 3 },
      enemies: [
        { kind: "slime", count: 5 },
        { kind: "bat", count: 3 },
      ],
    },
    {
      id: 2,
      type: "combat",
      gridX: 2,
      gridY: 0,
      doors: ["west", "east"],
      connectedRooms: { west: 1, east: 4 },
      enemies: [
        { kind: "slime", count: 4 },
        { kind: "bat", count: 4 },
        { kind: "golem", count: 1 },
      ],
    },
    {
      id: 3,
      type: "treasure",
      gridX: 1,
      gridY: 1,
      doors: ["north"],
      connectedRooms: { north: 1 },
      enemies: [],
      jarCount: 5,
    },
    {
      id: 4,
      type: "combat",
      gridX: 3,
      gridY: 0,
      doors: ["west", "east", "south"],
      connectedRooms: { west: 2, east: 7, south: 5 },
      enemies: [
        { kind: "slime", count: 6 },
        { kind: "bat", count: 5 },
        { kind: "golem", count: 2 },
      ],
    },
    {
      id: 5,
      type: "shop",
      gridX: 3,
      gridY: 1,
      doors: ["north", "south"],
      connectedRooms: { north: 4, south: 6 },
      enemies: [],
    },
    {
      id: 6,
      type: "treasure",
      gridX: 3,
      gridY: 2,
      doors: ["north"],
      connectedRooms: { north: 5 },
      enemies: [],
      jarCount: 6,
    },
    {
      id: 7,
      type: "boss",
      gridX: 4,
      gridY: 0,
      doors: ["west"],
      connectedRooms: { west: 4 },
      enemies: [{ kind: "boss", count: 1 }],
    },
  ],
};

// ─── Geração procedural ────────────────────────────────────────────────────────

const ALL_DIRS: DoorDir[] = ["north", "south", "east", "west"];
const OPP: Record<DoorDir, DoorDir> = { north: "south", south: "north", east: "west", west: "east" };

function stepPos(x: number, y: number, dir: DoorDir): [number, number] {
  switch (dir) {
    case "north": return [x, y - 1];
    case "south": return [x, y + 1];
    case "east":  return [x + 1, y];
    case "west":  return [x - 1, y];
  }
}

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function linkRooms(a: RoomDef, b: RoomDef): void {
  const dx = b.gridX - a.gridX;
  const dy = b.gridY - a.gridY;
  let da: DoorDir, db: DoorDir;
  if (dx === 1)       { da = "east";  db = "west"; }
  else if (dx === -1) { da = "west";  db = "east"; }
  else if (dy === 1)  { da = "south"; db = "north"; }
  else                { da = "north"; db = "south"; }
  if (!a.doors.includes(da)) { a.doors.push(da); a.connectedRooms[da] = b.id; }
  if (!b.doors.includes(db)) { b.doors.push(db); b.connectedRooms[db] = a.id; }
}

/**
 * Gera um layout aleatório para a Fase 1 (Caverna das Cinzas).
 *
 * Estrutura garantida:
 *   start → 3× combat → boss  (caminho principal, posições aleatórias)
 *   combat[0] → treasure       (ramal lateral)
 *   combat[2] → shop → treasure (ramal lateral)
 *
 * O mini-mapa só revela salas que o jogador já visitou (fog of war).
 */
export function generatePhase1Layout(): DungeonLayout {
  const rooms: RoomDef[] = [];
  const occupied = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;

  function place(type: RoomType, x: number, y: number, enemies: RoomEnemy[], jarCount?: number): RoomDef {
    const r: RoomDef = {
      id: rooms.length, type, gridX: x, gridY: y,
      doors: [], connectedRooms: {}, enemies,
      ...(jarCount !== undefined && { jarCount }),
    };
    rooms.push(r);
    occupied.add(key(x, y));
    return r;
  }

  function freeNeighbors(x: number, y: number, noBack?: DoorDir): Array<[number, number, DoorDir]> {
    return shuffled(ALL_DIRS)
      .filter((d) => d !== noBack)
      .map((d) => [...stepPos(x, y, d), d] as [number, number, DoorDir])
      .filter(([nx, ny]) => !occupied.has(key(nx, ny)));
  }

  // ── Sala inicial ─────────────────────────────────────────────────────────
  const start = place("start", 0, 0, [], 2);

  // ── Caminho principal ─────────────────────────────────────────────────────
  const path: RoomDef[] = [start];
  let cx = 0, cy = 0, fromDir: DoorDir | undefined;

  const combatDefs: RoomEnemy[][] = [
    [{ kind: "slime", count: 5 }, { kind: "bat", count: 3 }],
    [{ kind: "slime", count: 4 }, { kind: "bat", count: 4 }, { kind: "golem", count: 1 }],
    [{ kind: "slime", count: 6 }, { kind: "bat", count: 5 }, { kind: "golem", count: 2 }],
  ];

  for (let i = 0; i < 3; i++) {
    const nb = freeNeighbors(cx, cy, fromDir ? OPP[fromDir] : undefined);
    if (!nb.length) break;
    const [nx, ny, dir] = nb[0];
    const combat = place("combat", nx, ny, combatDefs[i]);
    linkRooms(path[path.length - 1], combat);
    path.push(combat);
    [cx, cy, fromDir] = [nx, ny, dir];
  }

  // Boss
  let bossRoomId = path[path.length - 1].id;
  const bossNb = freeNeighbors(cx, cy, fromDir ? OPP[fromDir] : undefined);
  if (bossNb.length) {
    const [bx, by] = bossNb[0];
    const boss = place("boss", bx, by, [{ kind: "boss", count: 1 }]);
    linkRooms(path[path.length - 1], boss);
    bossRoomId = boss.id;
  }

  // ── Salas laterais ────────────────────────────────────────────────────────
  // Tesouro off combat[0]
  if (path[1]) {
    const nb = freeNeighbors(path[1].gridX, path[1].gridY);
    if (nb.length) {
      linkRooms(path[1], place("treasure", nb[0][0], nb[0][1], [], 5));
    }
  }

  // Loja off combat[2], tesouro off loja
  if (path[3]) {
    const nb = freeNeighbors(path[3].gridX, path[3].gridY);
    if (nb.length) {
      const shop = place("shop", nb[0][0], nb[0][1], []);
      linkRooms(path[3], shop);
      const nb2 = freeNeighbors(shop.gridX, shop.gridY);
      if (nb2.length) {
        linkRooms(shop, place("treasure", nb2[0][0], nb2[0][1], [], 6));
      }
    }
  }

  return { theme: "Caverna das Cinzas", startRoomId: 0, bossRoomId, rooms };
}

// ─── Utilitários ───────────────────────────────────────────────────────────────

export function getRoomById(layout: DungeonLayout, id: number): RoomDef {
  const room = layout.rooms.find((r) => r.id === id);
  if (!room) throw new Error(`Room ${id} not found in dungeon layout`);
  return room;
}

/** Uma sala de combate está "limpa" quando todos os inimigos morreram. */
export function isCombatRoom(room: RoomDef): boolean {
  return room.type === "combat" || room.type === "boss";
}

/**
 * Retorna true quando a porta em `dir` deve estar aberta para o player atravessar.
 * Salas de start/treasure/shop: todas as portas sempre abertas.
 * Salas de combat/boss: portas abertas apenas após a sala ser limpa.
 */
export function isDoorPassable(room: RoomDef, dir: DoorDir, clearedRooms: number[]): boolean {
  if (!room.doors.includes(dir)) return false;
  if (!isCombatRoom(room)) return true;
  return clearedRooms.includes(room.id);
}
