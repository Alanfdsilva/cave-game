// Eventos emitidos pelas scenes de jogo e escutados pela HUDScene.
// As scenes de jogo NUNCA referenciam a HUDScene diretamente (decisão de arquitetura).
export const EV = {
  // ── Player / HP ────────────────────────────────────────────────────────────
  HP_CHANGED: "hp-changed",             // (hp: number, maxHp: number)
  PLAYER_DIED: "player-died",           // (wave: number, kills: number)

  // ── Ondas (modo arena clássico) ────────────────────────────────────────────
  WAVE_STARTED: "wave-started",         // (wave: number)
  WAVE_CLEARED: "wave-cleared",         // (wave: number)
  BELL: "bell",                         // (nextWave: number)

  // ── Salas (modo dungeon) ───────────────────────────────────────────────────
  ROOM_ENTERED: "room-entered",         // (roomId: number, type: RoomType)
  ROOM_CLEARED: "room-cleared",         // (roomId: number)
  NEAR_DOOR: "near-door",              // (dir: DoorDir | null) — player próximo a uma porta aberta
  DUNGEON_COMPLETED: "dungeon-completed", // () — boss derrotado, run encerrada
  MINIMAP_UPDATED: "minimap-updated",   // (clearedRooms: number[], currentRoomId: number, layout)
  POTION_USED: "potion-used",          // (potionsLeft: number, hp: number, maxHp: number)
  JAR_BROKEN: "jar-broken",            // (x: number, y: number, gold: number)

  // ── Inimigos ───────────────────────────────────────────────────────────────
  ENEMY_KILLED: "enemy-killed",         // (totalKills: number)
  ENEMY_HIT: "enemy-hit",              // (damage: number)

  // ── Boss ───────────────────────────────────────────────────────────────────
  BOSS_SPAWNED: "boss-spawned",         // (name: string, hp: number, maxHp: number)
  BOSS_HP_CHANGED: "boss-hp-changed",   // (hp: number, maxHp: number)
  BOSS_SLAM: "boss-slam",              // (x: number, y: number, radius: number, damage: number)
  BOSS_GRAB: "boss-grab",              // (pullX: number, pullY: number, durationMs: number, damage: number)
  BOSS_PHASE_CHANGED: "boss-phase-changed", // (phase: 1 | 2 | 3)
  BOSS_DEFEATED: "boss-defeated",       // ()

  // ── Skills / Armas ─────────────────────────────────────────────────────────
  SKILL_USED: "skill-used",            // (key: "Q" | "E" | "SPACE", readyAt: number, cdMs: number)
  MELEE_USED: "melee-used",            // (readyAt: number, cdMs: number)
  AMMO_CHANGED: "ammo-changed",        // (current: number, max: number, reloading: boolean)
  UPGRADE_SELECTED: "upgrade-selected", // (name: string, level: number)
  WEAPON_CHANGED: "weapon-changed",    // (rangedName: string, meleeName: string | null)

  // ── Economia / UI ──────────────────────────────────────────────────────────
  GOLD_CHANGED: "gold-changed",        // (gold: number)
  CHARACTER_CHANGED: "character-changed", // (classId: ClassId)
} as const;
