import Phaser from "phaser";
import { BALANCE } from "../config/balance";
import { EV } from "../config/events";
import {
  getRoomById,
  isDoorPassable,
  isCombatRoom,
  type DoorDir,
  type RoomDef,
  type DungeonLayout,
  type DungeonRunState,
} from "../config/dungeon";
import { Player } from "../entities/Player";
import { Enemy } from "../entities/Enemy";
import { SkillSystem } from "../systems/SkillSystem";
import { CombatSystem } from "../systems/CombatSystem";
import { AudioSystem } from "../systems/AudioSystem";
import { Economy } from "../systems/Economy";
import { Arsenal } from "../systems/Arsenal";
import {
  createRunModifiers,
  RunUpgradeSystem,
  UPGRADE_CATALOG,
  upgradeCost,
  type UpgradeId,
} from "../systems/RunUpgradeSystem";
import { JarSystem } from "../systems/JarSystem";
import type { ClassId, MeleeWeaponId, RangedWeaponId } from "../config/balance";
import { hpScale, damageScale } from "../config/balance";

// ── Constantes de layout ────────────────────────────────────────────────────
const WALL = 68;        // espessura da parede em px
const DOOR_W = 120;     // largura da abertura de porta
const DOOR_TRIGGER = 90; // distância do centro da porta para ativar o prompt

// Posição do centro de cada porta (dentro do mapa).
function doorCenter(dir: DoorDir, W: number, H: number): { x: number; y: number } {
  switch (dir) {
    case "north": return { x: W / 2, y: 0 };
    case "south": return { x: W / 2, y: H };
    case "east":  return { x: W,     y: H / 2 };
    case "west":  return { x: 0,     y: H / 2 };
  }
}

// Player aparece perto da porta oposta de onde saiu na sala anterior.
function spawnPos(fromDir: DoorDir | null, W: number, H: number): { x: number; y: number } {
  switch (fromDir) {
    case "east":  return { x: WALL + 60, y: H / 2 };   // entrou pelo oeste
    case "west":  return { x: W - WALL - 60, y: H / 2 }; // entrou pelo leste
    case "south": return { x: W / 2, y: WALL + 60 };   // entrou pelo norte
    case "north": return { x: W / 2, y: H - WALL - 60 }; // entrou pelo sul
    default:      return { x: W / 2, y: H / 2 };
  }
}

/**
 * DungeonScene — cena principal do modo dungeon (sala a sala).
 *
 * Fluxo de uma sala:
 *  1. create(): monta a sala (chão, paredes, portas, inimigos, jarras)
 *  2. update(): processa player, skills, verifica sala limpa, detecta porta próxima
 *  3. Sala limpa → portas de combate abrem
 *  4. Player pressiona E perto de porta aberta → transição fade para próxima sala
 *  5. Boss derrotado → DUNGEON_COMPLETED → tela de vitória
 *
 * Estado entre salas é serializado em `DungeonRunState` e passado via `scene.start()`.
 */
export class DungeonScene extends Phaser.Scene {
  // ── Sistemas de jogo (recriados em cada sala) ───────────────────────────
  private player!: Player;
  private skills!: SkillSystem;
  private combat!: CombatSystem;
  upgrades!: RunUpgradeSystem;
  economy!: Economy;
  arsenal!: Arsenal;
  private enemies!: Phaser.Physics.Arcade.Group;
  private jars?: JarSystem;

  // ── Estado da sala atual ─────────────────────────────────────────────────
  private roomDef!: RoomDef;
  private roomCleared = false;
  private roomContentStarted = false;
  private isTransitioning = false;
  private dead = false;
  private classId: ClassId = "mage";

  // ── Portas ───────────────────────────────────────────────────────────────
  // Bloqueadores de física para portas fechadas.
  private doorBlockers: Map<DoorDir, Phaser.Physics.Arcade.Sprite> = new Map();
  private doorSeals: Map<DoorDir, Phaser.GameObjects.Graphics> = new Map();

  // ── Estado persistente do dungeon ─────────────────────────────────────────
  private runState!: DungeonRunState;
  private get layout(): DungeonLayout { return this.runState.layout; }

  // ── Teclas ───────────────────────────────────────────────────────────────
  private pauseKey!: Phaser.Input.Keyboard.Key;
  private interactKey!: Phaser.Input.Keyboard.Key;
  private potionKey!: Phaser.Input.Keyboard.Key;

  // ── HUD / prompt ─────────────────────────────────────────────────────────
  private doorPromptText!: Phaser.GameObjects.Text;
  private potionHintText!: Phaser.GameObjects.Text;

  constructor() {
    super("Dungeon");
  }

  init(data: DungeonRunState): void {
    this.runState = { ...data };
    this.classId = data.classId as ClassId;
    this.dead = false;
    this.roomCleared = false;
    this.roomContentStarted = false;
    this.isTransitioning = false;
    this.doorBlockers = new Map();
    this.doorSeals = new Map();
  }

  create(): void {
    const { width: W, height: H } = BALANCE.world;
    this.roomDef = getRoomById(this.layout, this.runState.roomId);
    // Marca sala atual como visitada (fog of war).
    if (!this.runState.visitedRooms.includes(this.runState.roomId)) {
      this.runState.visitedRooms = [...this.runState.visitedRooms, this.runState.roomId];
    }

    // ── Chão e paredes ──────────────────────────────────────────────────────
    this.add.tileSprite(0, 0, W, H, "cave-floor").setOrigin(0, 0).setDepth(-10);
    this.physics.world.setBounds(0, 0, W, H);
    this.drawWalls(W, H);
    this.drawCaveDecorations(W, H);

    // ── Player ─────────────────────────────────────────────────────────────
    const pos = spawnPos(this.runState.fromDir, W, H);
    const modifiers = createRunModifiers();
    this.player = new Player(this, pos.x, pos.y, modifiers, this.classId);
    this.player.hp = this.runState.hp;
    this.player.maxHp = this.runState.maxHp;

    // As portas precisam do corpo do player para criar os colliders.
    this.createDoors(W, H);

    // ── Economia e arsenal restaurados ──────────────────────────────────────
    this.economy = new Economy(this);
    this.economy.add(this.runState.gold);

    this.arsenal = new Arsenal(this, this.economy, this.classId);
    this.arsenal.restore(this.runState.arsenalSnapshot);
    this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());

    // ── Upgrades restaurados (sem side-effects de HP) ───────────────────────
    this.upgrades = new RunUpgradeSystem(this.player, modifiers);
    this.upgrades.restoreSnapshot(this.runState.upgradeLevels, this.runState.modifiers);
    // Sincroniza maxHp com o que foi salvo (vitality upgrades).
    this.player.maxHp = this.runState.maxHp;

    // ── Câmera ──────────────────────────────────────────────────────────────
    const cam = this.cameras.main;
    cam.setBounds(0, 0, W, H);
    cam.setZoom(BALANCE.render.cameraZoom);
    cam.startFollow(this.player, true, BALANCE.render.cameraLerp, BALANCE.render.cameraLerp);

    // ── Sistemas ────────────────────────────────────────────────────────────
    this.enemies = this.physics.add.group({ classType: Enemy, maxSize: 32, runChildUpdate: true });
    this.skills = new SkillSystem(this, this.player, this.enemies, modifiers, this.arsenal, this.classId);
    this.combat = new CombatSystem(this, this.player, this.enemies, this.skills, this.economy, () => this.handlePlayerDeath());
    new AudioSystem(this);
    this.skills.setKillReporter(this.combat.registerKill);

    // ── Teclas ──────────────────────────────────────────────────────────────
    const kb = this.input.keyboard!;
    this.pauseKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.interactKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F);
    this.potionKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.G);

    this.events.off(Phaser.Scenes.Events.RESUME, this.handleResume, this);
    this.events.on(Phaser.Scenes.Events.RESUME, this.handleResume, this);

    // ── HUD ─────────────────────────────────────────────────────────────────
    this.doorPromptText = this.add
      .text(BALANCE.render.baseWidth / 2, BALANCE.render.baseHeight - 70, "", {
        fontFamily: "monospace",
        fontSize: "15px",
        color: "#ffe2b7",
        stroke: "#1a1108",
        strokeThickness: 3,
        backgroundColor: "#1a110888",
        padding: { x: 10, y: 6 },
      })
      .setScrollFactor(0)
      .setOrigin(0.5)
      .setDepth(200)
      .setVisible(false);

    this.potionHintText = this.add
      .text(BALANCE.render.baseWidth - 16, BALANCE.render.baseHeight - 60, "", {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#7ad4a8",
        stroke: "#0a1a0a",
        strokeThickness: 2,
      })
      .setScrollFactor(0)
      .setOrigin(1, 0)
      .setDepth(200);

    // ── HUD paralela (reutiliza HUDScene com chave "Dungeon") ───────────────
    if (!this.scene.isActive("HUD")) this.scene.launch("HUD", { gameSceneKey: "Dungeon" });

    // ── Inicia conteúdo da sala ─────────────────────────────────────────────
    this.time.delayedCall(120, () => {
      if (this.dead) return;
      // Emite estado inicial para a HUD.
      this.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);
      this.events.emit(EV.GOLD_CHANGED, this.economy.gold);
      this.events.emit(EV.CHARACTER_CHANGED, this.classId);
      this.arsenal.emitChanged();
      this.skills.emitInitialAmmo();

      // Emite info do mini-mapa.
      this.events.emit(EV.MINIMAP_UPDATED, this.runState.clearedRooms, this.runState.visitedRooms, this.roomDef.id, this.layout);
      this.events.emit(EV.ROOM_ENTERED, this.roomDef.id, this.roomDef.type);

      this.roomContentStarted = true;
      this.startRoomContent();
    });
  }

  update(time: number, delta: number): void {
    if (this.dead || this.isTransitioning) return;

    // Pausa.
    if (Phaser.Input.Keyboard.JustDown(this.pauseKey)) {
      this.scene.pause("Dungeon");
      this.scene.pause("HUD");
      this.scene.launch("Pause");
      return;
    }

    if (this.player.tick(delta)) {
      this.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);
    }
    this.skills.tick(time);

    // Verifica sala limpa.
    if (
      this.roomContentStarted &&
      !this.roomCleared &&
      isCombatRoom(this.roomDef) &&
      this.enemies.countActive(true) === 0
    ) {
      this.onRoomCleared();
    }

    // Poção (F).
    if (Phaser.Input.Keyboard.JustDown(this.potionKey) && this.runState.potions > 0) {
      this.usePotion();
    }

    // Porta mais próxima.
    const nearDir = this.nearbyOpenDoor();
    this.updateDoorPrompt(nearDir);

    // Interação com porta (E).
    if (nearDir && Phaser.Input.Keyboard.JustDown(this.interactKey)) {
      this.triggerTransition(nearDir);
    }

    // Atualiza hint de poção.
    this.potionHintText.setText(
      this.runState.potions > 0 ? `[G] Poção ×${this.runState.potions}` : ""
    );
  }

  // ── Conteúdo da sala ──────────────────────────────────────────────────────

  private startRoomContent(): void {
    const { width: W, height: H } = BALANCE.world;

    switch (this.roomDef.type) {
      case "start":
        this.player.regenEnabled = true;
        if (this.roomDef.jarCount) this.spawnJars(this.roomDef.jarCount, W, H);
        break;

      case "combat":
        this.spawnEnemies();
        break;

      case "boss":
        this.spawnEnemies(); // enemies contém { kind: "boss", count: 1 }
        break;

      case "treasure":
        this.player.regenEnabled = true;
        if (this.roomDef.jarCount) this.spawnJars(this.roomDef.jarCount, W, H);
        this.openAllDoors(); // tesouros: portas sempre abertas
        break;

      case "shop":
        this.player.regenEnabled = true;
        this.openAllDoors();
        // Abre a loja automaticamente (pausando a cena como no modo arena).
        this.time.delayedCall(400, () => {
          if (!this.dead) this.openShop(false);
        });
        break;
    }
  }

  // ── Inimigos ──────────────────────────────────────────────────────────────

  private spawnEnemies(): void {
    const { width: W, height: H } = BALANCE.world;
    // Fator de escala com base no número de salas de combate limpas (dificuldade progressiva).
    const clearedCombat = this.runState.clearedRooms.filter(
      (id) => isCombatRoom(getRoomById(this.layout, id))
    ).length;
    const scale = 1 + clearedCombat * 0.12;

    this.roomDef.enemies.forEach(({ kind, count }) => {
      for (let i = 0; i < count; i++) {
        // Posição aleatória longe das paredes e do spawn do player.
        const ex = Phaser.Math.Between(WALL + 40, W - WALL - 40);
        const ey = Phaser.Math.Between(WALL + 40, H - WALL - 40);
        const enemy = this.enemies.get(ex, ey) as Enemy | null;
        if (!enemy) continue;
        enemy.spawn(kind, ex, ey, this.player, hpScale(1) * scale, damageScale(1) * scale);
      }
    });
  }

  // ── Jarras ────────────────────────────────────────────────────────────────

  private spawnJars(count: number, W: number, H: number): void {
    this.jars = new JarSystem(this, this.economy, this.player, this.skills, W, H);
    this.jars.spawn(count);
  }

  // ── Sala limpa ────────────────────────────────────────────────────────────

  private onRoomCleared(): void {
    this.roomCleared = true;
    this.player.regenEnabled = true;

    if (!this.runState.clearedRooms.includes(this.roomDef.id)) {
      this.runState.clearedRooms = [...this.runState.clearedRooms, this.roomDef.id];
    }

    // Bônus de ouro por sala limpa.
    const bonus = this.roomDef.type === "boss" ? BALANCE.economy.bossClearBonus : BALANCE.economy.waveClearBonus;
    this.economy.add(bonus);

    this.events.emit(EV.ROOM_CLEARED, this.roomDef.id);
    this.events.emit(EV.MINIMAP_UPDATED, this.runState.clearedRooms, this.runState.visitedRooms, this.roomDef.id, this.layout);

    if (this.roomDef.type === "boss") {
      this.handleBossDefeated();
      return;
    }

    this.openAllDoors();
  }

  // ── Portas ────────────────────────────────────────────────────────────────

  private isDoorOpen(dir: DoorDir): boolean {
    return isDoorPassable(this.roomDef, dir, this.runState.clearedRooms);
  }

  private nearbyOpenDoor(): DoorDir | null {
    const { width: W, height: H } = BALANCE.world;
    for (const dir of this.roomDef.doors) {
      if (!this.isDoorOpen(dir)) continue;
      const c = doorCenter(dir, W, H);
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, c.x, c.y);
      if (d < DOOR_TRIGGER + WALL) return dir;
    }
    return null;
  }

  private updateDoorPrompt(dir: DoorDir | null): void {
    if (!dir) {
      this.doorPromptText.setVisible(false);
      return;
    }
    const nextId = this.roomDef.connectedRooms[dir];
    const nextRoom = nextId !== undefined ? getRoomById(this.layout, nextId) : null;
    const label = nextRoom?.type === "boss" ? "⚠ Sala do Chefe" : "Próxima sala";
    this.doorPromptText.setText(`[F] ${label}`).setVisible(true);
    // Prompt vermelho para sala do boss.
    this.doorPromptText.setColor(nextRoom?.type === "boss" ? "#ff6060" : "#ffe2b7");
  }

  private openAllDoors(): void {
    // Remove os bloqueadores de física — o player pode passar livremente.
    this.doorBlockers.forEach((blocker) => blocker.disableBody(true, true));
    this.doorBlockers.clear();

    this.doorSeals.forEach((seal) => {
      this.tweens.add({
        targets: seal,
        alpha: 0,
        duration: 320,
        ease: "Quad.easeOut",
        onComplete: () => seal.destroy(),
      });
    });
    this.doorSeals.clear();

    // Efeito visual: acende os arcos de porta.
    this.flashDoorOpen();
  }

  private flashDoorOpen(): void {
    const { width: W, height: H } = BALANCE.world;
    this.roomDef.doors.forEach((dir) => {
      if (!this.isDoorOpen(dir)) return;
      const c = doorCenter(dir, W, H);
      const glow = this.add.circle(c.x, c.y, 28, 0x9bd36d, 0.55).setDepth(3);
      this.tweens.add({
        targets: glow,
        scale: 2,
        alpha: 0,
        duration: 700,
        ease: "Cubic.easeOut",
        onComplete: () => glow.destroy(),
      });
    });
  }

  // ── Transição entre salas ─────────────────────────────────────────────────

  private triggerTransition(exitDir: DoorDir): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.player.regenEnabled = false;

    const nextRoomId = this.roomDef.connectedRooms[exitDir];
    if (nextRoomId === undefined) return;

    this.cameras.main.fade(350, 0, 0, 0);
    this.time.delayedCall(360, () => {
      // Marca a próxima sala como visitada ao fazer a transição.
      const nextVisited = this.runState.visitedRooms.includes(nextRoomId)
        ? this.runState.visitedRooms
        : [...this.runState.visitedRooms, nextRoomId];

      const nextState: DungeonRunState = {
        ...this.runState,
        roomId: nextRoomId,
        fromDir: exitDir,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        gold: this.economy.gold,
        visitedRooms: nextVisited,
        arsenalSnapshot: this.arsenal.snapshot(),
        upgradeLevels: this.upgrades.snapshotLevels(),
        modifiers: { ...this.upgrades.modifiers },
      };
      this.scene.stop("HUD");
      this.scene.start("Dungeon", nextState);
    });
  }

  // ── Loja (sala de shop ou compras entre boss waves) ───────────────────────

  private openShop(bossReward: boolean): void {
    this.player.setVelocity(0, 0);
    this.scene.launch("Shop", { wave: 0, bossReward, gameSceneKey: "Dungeon" });
    this.scene.pause("HUD");
    this.scene.pause("Dungeon");
  }

  // Chamado pela ShopScene ao fechar.
  closeShop(): void {
    this.scene.resume("HUD");
    this.scene.resume("Dungeon");
  }

  // Métodos de compra chamados pela ShopScene (interface compartilhada com GameScene).
  buyUpgrade(id: UpgradeId): boolean {
    const def = UPGRADE_CATALOG.find((u) => u.id === id);
    if (!def) return false;
    const cost = upgradeCost(def, this.upgrades.level(id));
    if (!this.economy.trySpend(cost)) return false;
    this.upgrades.apply(id);
    this.events.emit(EV.UPGRADE_SELECTED, def.name, this.upgrades.level(id));
    this.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);
    return true;
  }

  buyRanged(id: RangedWeaponId): boolean {
    const bought = this.arsenal.buyRanged(id);
    if (bought) this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());
    return bought;
  }
  buyMelee(id: MeleeWeaponId): boolean {
    const bought = this.arsenal.buyMelee(id);
    if (bought) this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());
    return bought;
  }
  equipRanged(id: RangedWeaponId): void {
    this.arsenal.equipRanged(id);
    this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());
  }
  equipMelee(id: MeleeWeaponId): void {
    this.arsenal.equipMelee(id);
    this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());
  }

  // ── Poções ────────────────────────────────────────────────────────────────

  private usePotion(): void {
    if (this.runState.potions <= 0 || this.player.hp >= this.player.maxHp) return;
    this.runState.potions--;
    const healed = Math.min(40, this.player.maxHp - this.player.hp);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 40);
    this.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);

    // VFX de cura.
    const txt = this.add
      .text(this.player.x, this.player.y - 40, `+${healed} HP`, {
        fontFamily: "monospace", fontSize: "16px",
        color: "#7ad4a8", stroke: "#0a2018", strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(30);
    this.tweens.add({ targets: txt, y: txt.y - 28, alpha: 0, duration: 800, ease: "Cubic.easeOut", onComplete: () => txt.destroy() });

    this.events.emit(EV.POTION_USED, this.runState.potions, this.player.hp, this.player.maxHp);
  }

  // ── Boss derrotado ────────────────────────────────────────────────────────

  private handleBossDefeated(): void {
    this.events.emit(EV.DUNGEON_COMPLETED);

    this.cameras.main.fade(800, 20, 10, 5);
    this.time.delayedCall(900, () => {
      this.scene.stop("HUD");
      this.scene.start("GameOver", {
        wave: 0,
        kills: this.combat.kills,
        victory: true,
        theme: this.layout.theme,
      });
    });
  }

  // ── Morte do player ───────────────────────────────────────────────────────

  private handlePlayerDeath(): void {
    if (this.dead) return;
    this.dead = true;
    this.player.setVelocity(0, 0);
    this.skills.setPaused(true);
    this.events.emit(EV.PLAYER_DIED, 0, this.combat.kills);

    this.cameras.main.fade(600, 20, 10, 5);
    this.time.delayedCall(700, () => {
      this.scene.stop("HUD");
      this.scene.start("GameOver", { wave: 0, kills: this.combat.kills, victory: false });
    });
  }

  private handleResume(): void {
    this.input.keyboard?.resetKeys();
  }

  // ── Renderização da sala ──────────────────────────────────────────────────

  private drawWalls(W: number, H: number): void {
    const g = this.add.graphics().setDepth(-5);
    const wallColor = 0x121216;

    const hasDoor = (dir: DoorDir) => this.roomDef.doors.includes(dir);
    const dc = DOOR_W / 2;

    g.fillStyle(wallColor, 1);

    // Norte
    if (hasDoor("north")) {
      g.fillRect(0, 0, W / 2 - dc, WALL);
      g.fillRect(W / 2 + dc, 0, W / 2 - dc, WALL);
    } else {
      g.fillRect(0, 0, W, WALL);
    }
    // Sul
    if (hasDoor("south")) {
      g.fillRect(0, H - WALL, W / 2 - dc, WALL);
      g.fillRect(W / 2 + dc, H - WALL, W / 2 - dc, WALL);
    } else {
      g.fillRect(0, H - WALL, W, WALL);
    }
    // Oeste
    if (hasDoor("west")) {
      g.fillRect(0, 0, WALL, H / 2 - dc);
      g.fillRect(0, H / 2 + dc, WALL, H / 2 - dc);
    } else {
      g.fillRect(0, 0, WALL, H);
    }
    // Leste
    if (hasDoor("east")) {
      g.fillRect(W - WALL, 0, WALL, H / 2 - dc);
      g.fillRect(W - WALL, H / 2 + dc, WALL, H / 2 - dc);
    } else {
      g.fillRect(W - WALL, 0, WALL, H);
    }

    // Cantos sempre sólidos.
    g.fillRect(0, 0, WALL, WALL);
    g.fillRect(W - WALL, 0, WALL, WALL);
    g.fillRect(0, H - WALL, WALL, WALL);
    g.fillRect(W - WALL, H - WALL, WALL, WALL);

    // Camadas de pedra dão volume à borda da caverna.
    g.lineStyle(18, 0x1b191d, 1);
    g.strokeRect(WALL - 8, WALL - 8, W - WALL * 2 + 16, H - WALL * 2 + 16);
    g.lineStyle(6, 0x302b2c, 0.75);
    g.strokeRect(WALL + 3, WALL + 3, W - WALL * 2 - 6, H - WALL * 2 - 6);

    const nearHorizontalDoor = (x: number, dir: "north" | "south") =>
      hasDoor(dir) && Math.abs(x - W / 2) < DOOR_W / 2 + 24;
    const nearVerticalDoor = (y: number, dir: "west" | "east") =>
      hasDoor(dir) && Math.abs(y - H / 2) < DOOR_W / 2 + 24;

    for (let x = 18, i = 0; x < W; x += 38, i++) {
      const rw = this.range(i, 30, 54, 11);
      const rh = this.range(i, 22, 38, 12);
      g.fillStyle(i % 3 === 0 ? 0x292528 : 0x211f22, 1);
      if (!nearHorizontalDoor(x, "north")) g.fillEllipse(x, WALL - 5, rw, rh);
      if (!nearHorizontalDoor(x, "south")) g.fillEllipse(x, H - WALL + 5, rw, rh);
    }
    for (let y = 22, i = 0; y < H; y += 40, i++) {
      const rw = this.range(i, 22, 38, 21);
      const rh = this.range(i, 30, 55, 22);
      g.fillStyle(i % 3 === 1 ? 0x2d282a : 0x211f22, 1);
      if (!nearVerticalDoor(y, "west")) g.fillEllipse(WALL - 5, y, rw, rh);
      if (!nearVerticalDoor(y, "east")) g.fillEllipse(W - WALL + 5, y, rw, rh);
    }

    this.roomDef.doors.forEach((dir) => this.drawDoorArch(g, dir, W, H));
  }

  private drawDoorArch(g: Phaser.GameObjects.Graphics, dir: DoorDir, W: number, H: number): void {
    const isBoss = this.roomDef.type === "boss" ||
      (this.roomDef.connectedRooms[dir] !== undefined &&
        getRoomById(this.layout, this.roomDef.connectedRooms[dir]!).type === "boss");
    const color = isBoss ? 0xb33b2e : this.roomAccent();
    g.lineStyle(12, 0x0b0b0d, 1);

    switch (dir) {
      case "north":
        g.strokeRect(W / 2 - DOOR_W / 2, 0, DOOR_W, WALL);
        g.lineStyle(4, color, 0.72);
        g.strokeRect(W / 2 - DOOR_W / 2 + 5, 4, DOOR_W - 10, WALL - 4);
        break;
      case "south":
        g.strokeRect(W / 2 - DOOR_W / 2, H - WALL, DOOR_W, WALL);
        g.lineStyle(4, color, 0.72);
        g.strokeRect(W / 2 - DOOR_W / 2 + 5, H - WALL, DOOR_W - 10, WALL - 4);
        break;
      case "west":
        g.strokeRect(0, H / 2 - DOOR_W / 2, WALL, DOOR_W);
        g.lineStyle(4, color, 0.72);
        g.strokeRect(4, H / 2 - DOOR_W / 2 + 5, WALL - 4, DOOR_W - 10);
        break;
      case "east":
        g.strokeRect(W - WALL, H / 2 - DOOR_W / 2, WALL, DOOR_W);
        g.lineStyle(4, color, 0.72);
        g.strokeRect(W - WALL, H / 2 - DOOR_W / 2 + 5, WALL - 4, DOOR_W - 10);
        break;
    }
  }

  private createDoors(W: number, H: number): void {
    this.createDoorBlockers(W, H);
    this.createDoorSeals(W, H);
  }

  private createDoorSeals(W: number, H: number): void {
    this.roomDef.doors.forEach((dir) => {
      const c = doorCenter(dir, W, H);
      const closed = !this.isDoorOpen(dir);
      const accent = this.roomDef.type === "boss" ? 0xd84230 : this.roomAccent();

      if (!closed) {
        const x = dir === "west" ? WALL - 8 : dir === "east" ? W - WALL + 8 : c.x;
        const y = dir === "north" ? WALL - 8 : dir === "south" ? H - WALL + 8 : c.y;
        this.add.circle(x, y, 34, accent, 0.08).setDepth(-2);
        return;
      }

      const seal = this.add.graphics().setDepth(4);
      seal.lineStyle(5, 0x100d10, 1);
      if (dir === "north" || dir === "south") {
        const y1 = dir === "north" ? 8 : H - WALL + 4;
        const y2 = dir === "north" ? WALL - 4 : H - 8;
        for (let x = c.x - 46; x <= c.x + 46; x += 23) seal.lineBetween(x, y1, x, y2);
        seal.lineStyle(3, accent, 0.85);
        seal.lineBetween(c.x - 54, (y1 + y2) / 2, c.x + 54, (y1 + y2) / 2);
      } else {
        const x1 = dir === "west" ? 8 : W - WALL + 4;
        const x2 = dir === "west" ? WALL - 4 : W - 8;
        for (let y = c.y - 46; y <= c.y + 46; y += 23) seal.lineBetween(x1, y, x2, y);
        seal.lineStyle(3, accent, 0.85);
        seal.lineBetween((x1 + x2) / 2, c.y - 54, (x1 + x2) / 2, c.y + 54);
      }
      this.doorSeals.set(dir, seal);
    });
  }

  /** Cria bloqueadores estáticos de física nas portas de salas de combate ainda não limpas. */
  private createDoorBlockers(W: number, H: number): void {
    // Só cria se a sala é de combate E ainda não foi limpa.
    if (!isCombatRoom(this.roomDef) || this.roomDef.id === this.layout.startRoomId) return;
    if (this.runState.clearedRooms.includes(this.roomDef.id)) return;

    this.roomDef.doors.forEach((dir) => {
      let bx: number, by: number, bw: number, bh: number;
      switch (dir) {
        case "north": bx = W / 2; by = WALL / 2; bw = DOOR_W; bh = WALL; break;
        case "south": bx = W / 2; by = H - WALL / 2; bw = DOOR_W; bh = WALL; break;
        case "west":  bx = WALL / 2; by = H / 2; bw = WALL; bh = DOOR_W; break;
        case "east":  bx = W - WALL / 2; by = H / 2; bw = WALL; bh = DOOR_W; break;
      }

      // Sprite invisível com corpo estático.
      const blocker = this.physics.add.staticImage(bx, by, "__DEFAULT")
        .setVisible(false)
        .setBodySize(bw, bh) as Phaser.Physics.Arcade.Sprite;
      this.physics.add.collider(this.player, blocker);
      this.doorBlockers.set(dir, blocker);
    });
  }

  // ── Decoração de caverna ──────────────────────────────────────────────────

  private drawCaveDecorations(W: number, H: number): void {
    const floor = this.add.graphics().setDepth(-9);
    const accent = this.roomAccent();

    // Grandes manchas quebram a repetição da textura e sugerem umidade e cinzas.
    for (let i = 0; i < 26; i++) {
      const x = this.range(i, WALL + 40, W - WALL - 40, 31);
      const y = this.range(i, WALL + 40, H - WALL - 40, 32);
      const rw = this.range(i, 55, 150, 33);
      const rh = this.range(i, 24, 78, 34);
      floor.fillStyle(i % 4 === 0 ? 0x111216 : 0x34302e, i % 4 === 0 ? 0.18 : 0.12);
      floor.fillEllipse(x, y, rw, rh);
    }

    floor.lineStyle(2, 0x0b0b0d, 0.48);
    for (let i = 0; i < 18; i++) {
      const x = this.range(i, WALL + 80, W - WALL - 120, 41);
      const y = this.range(i, WALL + 80, H - WALL - 100, 42);
      floor.beginPath();
      floor.moveTo(x, y);
      floor.lineTo(x + this.range(i, 12, 34, 43), y + this.range(i, -12, 14, 44));
      floor.lineTo(x + this.range(i, 30, 62, 45), y + this.range(i, -4, 26, 46));
      floor.strokePath();
    }

    // Poças rasas refletem discretamente as luzes da sala.
    for (let i = 0; i < 7; i++) {
      const x = this.range(i, WALL + 130, W - WALL - 130, 51);
      const y = this.range(i, WALL + 120, H - WALL - 120, 52);
      floor.fillStyle(0x304449, 0.13);
      floor.fillEllipse(x, y, this.range(i, 45, 95, 53), this.range(i, 12, 28, 54));
      floor.lineStyle(1, 0x70878a, 0.12);
      floor.strokeEllipse(x, y, this.range(i, 38, 82, 55), this.range(i, 8, 22, 56));
    }

    const rubble = this.add.graphics().setDepth(-3);
    for (let i = 0; i < 34; i++) {
      const x = this.range(i, WALL + 55, W - WALL - 55, 61);
      const y = this.range(i, WALL + 55, H - WALL - 55, 62);
      const r = this.range(i, 3, 10, 63);
      rubble.fillStyle(i % 3 === 0 ? 0x40393a : 0x2b282b, 0.8);
      rubble.fillEllipse(x, y, r * 2.2, r);
    }

    // Formações maiores enquadram a área visível sem interferir na física.
    const shelfPositions = [
      { x: W / 2 - 430, y: H / 2 - 250 },
      { x: W / 2 + 430, y: H / 2 - 245 },
      { x: W / 2 - 425, y: H / 2 + 245 },
      { x: W / 2 + 420, y: H / 2 + 250 },
    ];
    shelfPositions.forEach(({ x, y }, cluster) => {
      for (let i = 0; i < 7; i++) {
        const ox = this.range(i, -48, 48, 80 + cluster * 9);
        const oy = this.range(i, -20, 22, 81 + cluster * 9);
        const rw = this.range(i, 24, 58, 82 + cluster * 9);
        const rh = this.range(i, 14, 32, 83 + cluster * 9);
        rubble.fillStyle(i % 2 === 0 ? 0x18171a : 0x302b2d, 0.95);
        rubble.fillEllipse(x + ox, y + oy, rw, rh);
      }
    });

    const torchPositions = [
      { x: W / 2 - 365, y: H / 2 - 210 },
      { x: W / 2 + 365, y: H / 2 - 210 },
      { x: W / 2 - 365, y: H / 2 + 210 },
      { x: W / 2 + 365, y: H / 2 + 210 },
    ];
    torchPositions.forEach(({ x, y }, index) => {
      const fireColor = this.roomDef.type === "boss" ? 0xff4938 : index % 2 ? 0xffa43a : 0xff7a24;
      this.createTorch(x, y, fireColor);
    });

    this.drawRoomIdentity(W, H, accent);
    this.createDustMotes(W, H, accent);
    this.createCaveVignette();
  }

  private drawRoomIdentity(W: number, H: number, accent: number): void {
    const g = this.add.graphics().setDepth(-2);
    const cx = W / 2;
    const cy = H / 2;

    switch (this.roomDef.type) {
      case "start":
        this.createCampfire(cx + 175, cy - 30);
        g.fillStyle(0x564433, 0.95);
        g.fillRoundedRect(cx + 92, cy + 58, 110, 42, 10);
        g.fillStyle(0x7c5d42, 0.72);
        g.fillRoundedRect(cx + 100, cy + 63, 94, 31, 8);
        g.fillStyle(0x4a3523, 1);
        g.fillRect(cx + 250, cy + 36, 48, 42);
        g.lineStyle(3, 0x261b14, 0.85);
        g.strokeRect(cx + 250, cy + 36, 48, 42);
        break;

      case "combat":
        g.lineStyle(4, accent, 0.18);
        g.strokeCircle(cx, cy, 116);
        g.lineStyle(2, accent, 0.28);
        g.strokeCircle(cx, cy, 88);
        for (let i = 0; i < 8; i++) {
          const angle = (Math.PI * 2 * i) / 8;
          const x1 = cx + Math.cos(angle) * 92;
          const y1 = cy + Math.sin(angle) * 92;
          const x2 = cx + Math.cos(angle) * 109;
          const y2 = cy + Math.sin(angle) * 109;
          g.lineBetween(x1, y1, x2, y2);
        }
        g.fillStyle(0x521d18, 0.18);
        g.fillEllipse(cx - 210, cy + 100, 78, 24);
        g.fillEllipse(cx + 245, cy - 86, 54, 18);
        break;

      case "treasure":
        g.fillStyle(0x17151a, 0.85);
        g.fillEllipse(cx, cy + 42, 190, 72);
        g.fillStyle(0x4b4541, 1);
        g.fillRoundedRect(cx - 55, cy - 5, 110, 55, 9);
        g.lineStyle(3, 0xb58b3d, 0.6);
        g.strokeRoundedRect(cx - 55, cy - 5, 110, 55, 9);
        this.drawCrystal(cx - 170, cy + 12, accent, 1.2);
        this.drawCrystal(cx + 165, cy + 25, accent, 1);
        this.drawCrystal(cx + 250, cy - 100, accent, 0.75);
        break;

      case "shop":
        g.fillStyle(0x4c3426, 1);
        g.fillRect(cx + 100, cy - 92, 185, 115);
        g.fillStyle(0x8b6540, 1);
        g.fillTriangle(cx + 82, cy - 92, cx + 303, cy - 92, cx + 192, cy - 158);
        g.fillStyle(0x251b17, 0.9);
        g.fillRect(cx + 122, cy - 50, 56, 73);
        g.fillStyle(accent, 0.55);
        g.fillCircle(cx + 257, cy - 58, 9);
        g.fillStyle(0x72533a, 1);
        g.fillRect(cx + 60, cy + 30, 270, 22);
        break;

      case "boss":
        g.fillStyle(0x120d0d, 0.7);
        g.fillCircle(cx, cy, 188);
        g.lineStyle(8, accent, 0.23);
        g.strokeCircle(cx, cy, 178);
        g.lineStyle(3, 0xff6b3d, 0.35);
        g.strokeCircle(cx, cy, 128);
        for (let i = 0; i < 10; i++) {
          const angle = (Math.PI * 2 * i) / 10;
          g.lineBetween(
            cx + Math.cos(angle) * 132,
            cy + Math.sin(angle) * 132,
            cx + Math.cos(angle + 0.3) * 174,
            cy + Math.sin(angle + 0.3) * 174
          );
        }
        for (let i = 0; i < 6; i++) {
          const x = cx + this.range(i, -420, 420, 121);
          const y = cy + this.range(i, -250, 250, 122);
          g.lineStyle(4, 0xe5462f, 0.35);
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + 34, y + 14);
          g.lineTo(x + 58, y - 4);
          g.strokePath();
        }
        break;
    }
  }

  private createTorch(x: number, y: number, color: number): void {
    const fixture = this.add.graphics().setDepth(-2);
    fixture.fillStyle(0x2b1a12, 1);
    fixture.fillRect(x - 4, y, 8, 22);
    fixture.fillStyle(0x725035, 1);
    fixture.fillRect(x - 7, y + 17, 14, 5);

    const glow = this.add.circle(x, y - 4, 86, color, 0.045).setDepth(-3);
    const outer = this.add.circle(x, y - 7, 9, color, 0.9).setDepth(-1);
    const core = this.add.circle(x, y - 9, 4, 0xffe39a, 0.95).setDepth(0);
    this.tweens.add({
      targets: [outer, core],
      scaleX: 0.78,
      scaleY: 1.35,
      y: "-=3",
      alpha: 0.7,
      duration: 130 + Math.floor(this.seeded(x + y) * 90),
      yoyo: true,
      repeat: -1,
    });
    this.tweens.add({
      targets: glow,
      alpha: 0.075,
      scale: 1.08,
      duration: 640,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private createCampfire(x: number, y: number): void {
    const g = this.add.graphics().setDepth(-1);
    g.fillStyle(0x111013, 0.65);
    g.fillEllipse(x, y + 13, 92, 35);
    g.fillStyle(0x473426, 1);
    g.fillRoundedRect(x - 30, y + 2, 60, 10, 4);
    g.fillRoundedRect(x - 5, y - 22, 10, 55, 4);
    g.fillStyle(0x77634f, 1);
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8;
      g.fillCircle(x + Math.cos(angle) * 34, y + 10 + Math.sin(angle) * 12, 7);
    }
    const glow = this.add.circle(x, y, 96, 0xff6a22, 0.06).setDepth(-2);
    const flame = this.add.circle(x, y - 5, 15, 0xff6a22, 0.92).setDepth(0);
    const core = this.add.circle(x, y - 8, 7, 0xffd36a, 1).setDepth(1);
    this.tweens.add({
      targets: [flame, core],
      scaleX: 0.75,
      scaleY: 1.35,
      y: "-=5",
      duration: 180,
      yoyo: true,
      repeat: -1,
    });
    this.tweens.add({ targets: glow, alpha: 0.1, duration: 750, yoyo: true, repeat: -1 });
  }

  private drawCrystal(x: number, y: number, color: number, scale: number): void {
    const glow = this.add.circle(x, y, 54 * scale, color, 0.045).setDepth(-3);
    const g = this.add.graphics().setDepth(-1);
    g.fillStyle(color, 0.9);
    g.fillTriangle(x - 10 * scale, y + 24 * scale, x + 2 * scale, y - 32 * scale, x + 12 * scale, y + 24 * scale);
    g.fillStyle(0xd9ffff, 0.35);
    g.fillTriangle(x - 3 * scale, y + 17 * scale, x + 2 * scale, y - 26 * scale, x + 5 * scale, y + 17 * scale);
    g.fillStyle(color, 0.68);
    g.fillTriangle(x - 27 * scale, y + 24 * scale, x - 16 * scale, y - 12 * scale, x - 4 * scale, y + 24 * scale);
    this.tweens.add({ targets: glow, alpha: 0.09, duration: 950, yoyo: true, repeat: -1 });
  }

  private createDustMotes(W: number, H: number, color: number): void {
    for (let i = 0; i < 14; i++) {
      const mote = this.add
        .circle(
          this.range(i, W / 2 - 455, W / 2 + 455, 151),
          this.range(i, H / 2 - 255, H / 2 + 255, 152),
          this.range(i, 1, 3, 153),
          i % 4 === 0 ? color : 0xc5b9a5,
          this.range(i, 0.08, 0.2, 154)
        )
        .setDepth(2);
      this.tweens.add({
        targets: mote,
        y: mote.y - this.range(i, 18, 55, 155),
        x: mote.x + this.range(i, -12, 12, 156),
        alpha: 0.02,
        duration: this.range(i, 2200, 4800, 157),
        delay: this.range(i, 0, 1800, 158),
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    }
  }

  private createCaveVignette(): void {
    const { baseWidth, baseHeight } = BALANCE.render;
    const vignette = this.add.graphics().setScrollFactor(0).setDepth(80);
    vignette.fillStyle(0x080708, 0.34);
    vignette.fillRect(0, 0, baseWidth, 42);
    vignette.fillRect(0, baseHeight - 42, baseWidth, 42);
    vignette.fillStyle(0x080708, 0.2);
    vignette.fillRect(0, 42, 34, baseHeight - 84);
    vignette.fillRect(baseWidth - 34, 42, 34, baseHeight - 84);
  }

  private roomAccent(): number {
    switch (this.roomDef.type) {
      case "start": return 0xd58b3a;
      case "combat": return 0x9d5140;
      case "treasure": return 0x4cb9ae;
      case "shop": return 0xd5ad62;
      case "boss": return 0xcf3e30;
    }
  }

  private seeded(salt: number): number {
    const value = Math.sin((this.roomDef.id + 1) * 91.73 + salt * 47.17) * 43758.5453;
    return value - Math.floor(value);
  }

  private range(index: number, min: number, max: number, salt: number): number {
    return min + this.seeded(index + salt * 1000) * (max - min);
  }
}
