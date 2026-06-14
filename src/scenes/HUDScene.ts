import Phaser from "phaser";
import { BALANCE, type ClassId } from "../config/balance";
import { EV } from "../config/events";
import type { DungeonLayout } from "../config/dungeon";
import type { GameScene } from "./GameScene";

// HUD desacoplado: só ESCUTA eventos da cena de jogo ativa (Game ou Dungeon).
// Suporta ambos os modos via `gameSceneKey` recebido em create().
export class HUDScene extends Phaser.Scene {
  private gameSceneKey = "Game";
  private isDungeonMode = false;

  private hpBar!: Phaser.GameObjects.Graphics;
  private hp: number = BALANCE.player.maxHp;
  private maxHp: number = BALANCE.player.maxHp;
  private waveText!: Phaser.GameObjects.Text;
  private killsText!: Phaser.GameObjects.Text;
  private goldText!: Phaser.GameObjects.Text;
  private weaponText!: Phaser.GameObjects.Text;
  private ammoText!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private lowHealthOverlay!: Phaser.GameObjects.Graphics;
  private lowHealthPulse = 0;
  private bossBar!: Phaser.GameObjects.Graphics;
  private bossName!: Phaser.GameObjects.Text;
  private bossPhaseText!: Phaser.GameObjects.Text;
  private bossHp = 0;
  private bossMaxHp = 1;
  private bossVisible = false;
  private bossTestButton!: Phaser.GameObjects.Text;

  // Mini-mapa (modo dungeon).
  private minimapGfx!: Phaser.GameObjects.Graphics;
  private minimapTexts: Phaser.GameObjects.Text[] = [];
  private minimapVisible = false;

  // Cooldowns das skills (Q/E/Espaço). readyAt em scene.time.now da GameScene.
  private skills: { key: "Q" | "E" | "SPACE" | "RMB"; label: string; name: string }[] = [
    { key: "Q", label: "Q", name: "Bola" },
    { key: "E", label: "E", name: "Rastro" },
    { key: "SPACE", label: "Spc", name: "Dash" },
    { key: "RMB", label: "Dir", name: "Melee" },
  ];
  private readyAt: Record<string, number> = { Q: 0, E: 0, SPACE: 0, RMB: 0 };
  private cdMs: Record<string, number> = { Q: 1, E: 1, SPACE: 1, RMB: 1 };
  private skillGfx!: Phaser.GameObjects.Graphics;
  private skillLabels: Phaser.GameObjects.Text[] = [];
  private cdLabels: Phaser.GameObjects.Text[] = [];
  private gameClock!: Phaser.Time.Clock;

  constructor() {
    super("HUD");
  }

  create(data?: { gameSceneKey?: string }): void {
    this.gameSceneKey = data?.gameSceneKey ?? "Game";
    this.isDungeonMode = this.gameSceneKey === "Dungeon";

    const w = BALANCE.render.baseWidth;
    this.hp = BALANCE.player.maxHp;
    this.maxHp = BALANCE.player.maxHp;
    this.readyAt = { Q: 0, E: 0, SPACE: 0, RMB: 0 };
    this.cdMs = { Q: 1, E: 1, SPACE: 1, RMB: 1 };

    this.hpBar = this.add.graphics();
    this.drawHp();

    this.waveText = this.add
      .text(w / 2, 16, "", { fontFamily: "monospace", fontSize: "20px", color: "#ffe6c4" })
      .setOrigin(0.5, 0);

    this.killsText = this.add
      .text(w - 16, 16, "Kills: 0", { fontFamily: "monospace", fontSize: "16px", color: "#ffd9a0" })
      .setOrigin(1, 0);
    this.goldText = this.add
      .text(w - 16, 38, "Ouro: 0 ◎", { fontFamily: "monospace", fontSize: "15px", color: "#ffe07a" })
      .setOrigin(1, 0);
    this.weaponText = this.add
      .text(16, 44, "", { fontFamily: "monospace", fontSize: "12px", color: "#e6d2b0" })
      .setOrigin(0, 0);
    this.ammoText = this.add
      .text(16, 60, "", { fontFamily: "monospace", fontSize: "13px", color: "#ffe07a" })
      .setOrigin(0, 0);

    // Botão de boss test: só no modo arena clássico.
    this.bossTestButton = this.add
      .text(16, 16, "ENFRENTAR BOSS", {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#ffe2b7",
        backgroundColor: "#5a2417",
        padding: { x: 10, y: 7 },
      })
      .setInteractive({ useHandCursor: true })
      .setVisible(!this.isDungeonMode);
    if (!this.isDungeonMode) {
      this.bossTestButton.on("pointerover", () => this.bossTestButton.setBackgroundColor("#84351f"));
      this.bossTestButton.on("pointerout", () => this.bossTestButton.setBackgroundColor("#5a2417"));
      this.bossTestButton.once("pointerup", () => {
        (this.scene.get("Game") as GameScene).startBossFight();
        this.bossTestButton.disableInteractive().setVisible(false);
      });
    }

    // Mini-mapa (modo dungeon — canto inferior direito).
    this.minimapGfx = this.add.graphics().setDepth(150);
    if (this.isDungeonMode) this.minimapVisible = true;

    this.banner = this.add
      .text(w / 2, 120, "", { fontFamily: "monospace", fontSize: "28px", color: "#ffcf8a" })
      .setOrigin(0.5)
      .setAlpha(0);

    this.bossBar = this.add.graphics().setVisible(false);
    this.bossName = this.add
      .text(w / 2, 50, "", {
        fontFamily: "monospace",
        fontSize: "14px",
        color: "#ffd2a0",
      })
      .setOrigin(0.5, 0)
      .setVisible(false);
    this.bossPhaseText = this.add
      .text(w / 2, 87, "", {
        fontFamily: "monospace",
        fontSize: "11px",
        color: "#d89b68",
      })
      .setOrigin(0.5, 0)
      .setVisible(false);

    this.lowHealthOverlay = this.add.graphics().setDepth(-100);
    this.buildSkillBar();

    const game = this.scene.get(this.gameSceneKey);
    this.gameClock = game.time;
    game.events.on(EV.HP_CHANGED, this.onHp, this);
    game.events.on(EV.WAVE_STARTED, this.onWaveStarted, this);
    game.events.on(EV.WAVE_CLEARED, this.onWaveCleared, this);
    game.events.on(EV.BELL, this.onBell, this);
    game.events.on(EV.ENEMY_KILLED, this.onKill, this);
    game.events.on(EV.SKILL_USED, this.onSkillUsed, this);
    game.events.on(EV.MELEE_USED, this.onMeleeUsed, this);
    game.events.on(EV.GOLD_CHANGED, this.onGold, this);
    game.events.on(EV.WEAPON_CHANGED, this.onWeapon, this);
    game.events.on(EV.CHARACTER_CHANGED, this.onCharacterChanged, this);
    game.events.on(EV.AMMO_CHANGED, this.onAmmo, this);
    game.events.on(EV.UPGRADE_SELECTED, this.onUpgradeSelected, this);
    game.events.on(EV.BOSS_SPAWNED, this.onBossSpawned, this);
    game.events.on(EV.BOSS_HP_CHANGED, this.onBossHpChanged, this);
    game.events.on(EV.BOSS_DEFEATED, this.onBossDefeated, this);
    game.events.on(EV.BOSS_PHASE_CHANGED, this.onBossPhaseChanged, this);
    // Eventos exclusivos do modo dungeon.
    if (this.isDungeonMode) {
      game.events.on(EV.ROOM_ENTERED, this.onRoomEntered, this);
      game.events.on(EV.MINIMAP_UPDATED, this.onMinimapUpdated, this);
    }

    // Limpa listeners quando o HUD for parado (evita acúmulo no restart).
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      game.events.off(EV.HP_CHANGED, this.onHp, this);
      game.events.off(EV.WAVE_STARTED, this.onWaveStarted, this);
      game.events.off(EV.WAVE_CLEARED, this.onWaveCleared, this);
      game.events.off(EV.BELL, this.onBell, this);
      game.events.off(EV.ENEMY_KILLED, this.onKill, this);
      game.events.off(EV.SKILL_USED, this.onSkillUsed, this);
      game.events.off(EV.MELEE_USED, this.onMeleeUsed, this);
      game.events.off(EV.GOLD_CHANGED, this.onGold, this);
      game.events.off(EV.WEAPON_CHANGED, this.onWeapon, this);
      game.events.off(EV.CHARACTER_CHANGED, this.onCharacterChanged, this);
      game.events.off(EV.AMMO_CHANGED, this.onAmmo, this);
      game.events.off(EV.UPGRADE_SELECTED, this.onUpgradeSelected, this);
      game.events.off(EV.BOSS_SPAWNED, this.onBossSpawned, this);
      game.events.off(EV.BOSS_HP_CHANGED, this.onBossHpChanged, this);
      game.events.off(EV.BOSS_DEFEATED, this.onBossDefeated, this);
      game.events.off(EV.BOSS_PHASE_CHANGED, this.onBossPhaseChanged, this);
      if (this.isDungeonMode) {
        game.events.off(EV.ROOM_ENTERED, this.onRoomEntered, this);
        game.events.off(EV.MINIMAP_UPDATED, this.onMinimapUpdated, this);
      }
    });
  }

  update(): void {
    if (!this.gameClock) return;
    this.drawSkillBar();
    this.drawLowHealthOverlay(this.game.loop.delta);
  }

  private onSkillUsed(key: "Q" | "E" | "SPACE", readyAt: number, cdMs: number): void {
    this.readyAt[key] = readyAt;
    this.cdMs[key] = cdMs;
  }

  private onMeleeUsed(readyAt: number, cdMs: number): void {
    this.readyAt.RMB = readyAt;
    this.cdMs.RMB = cdMs;
  }

  private onGold(gold: number): void {
    this.goldText.setText(`Ouro: ${gold} ◎`);
  }

  private onWeapon(ranged: string, melee: string | null): void {
    this.weaponText.setText(`🔫 ${ranged}   🗡 ${melee ?? "—"}`);
  }

  private onCharacterChanged(classId: ClassId): void {
    this.skills =
      classId === "rifleman"
        ? [
            { key: "Q", label: "Q", name: "Granada" },
            { key: "E", label: "E", name: "Escopeta" },
            { key: "SPACE", label: "Spc", name: "Dash" },
            { key: "RMB", label: "Dir", name: "Melee" },
          ]
        : [
            { key: "Q", label: "Q", name: "Bola" },
            { key: "E", label: "E", name: "Rastro" },
            { key: "SPACE", label: "Spc", name: "Dash" },
            { key: "RMB", label: "Dir", name: "Melee" },
          ];
    this.skills.forEach((skill, index) => this.cdLabels[index]?.setText(skill.name));
  }

  private onAmmo(current: number, max: number, reloading: boolean): void {
    if (reloading) {
      this.ammoText.setText("RECARREGANDO...").setColor("#ff9a3d");
    } else {
      this.ammoText.setText(`${current} / ${max}`).setColor(current <= 3 ? "#ff5a3d" : "#ffe07a");
    }
  }

  private onHp(hp: number, maxHp: number): void {
    this.hp = hp;
    this.maxHp = maxHp;
    this.drawHp();
  }

  private onWaveStarted(wave: number): void {
    this.waveText.setText(`Onda ${wave}`);
    this.flashBanner(`Onda ${wave}`);
  }

  private onWaveCleared(_wave: number): void {
    this.flashBanner("Respire…");
  }

  private onBell(nextWave: number): void {
    this.flashBanner(`🔔 Onda ${nextWave}`);
  }

  private onKill(total: number): void {
    this.killsText.setText(`Kills: ${total}`);
  }

  private onUpgradeSelected(name: string, level: number): void {
    this.flashBanner(`${name}  Nv.${level}`);
  }

  private onBossSpawned(name: string, hp: number, maxHp: number): void {
    this.bossVisible = true;
    this.bossHp = hp;
    this.bossMaxHp = maxHp;
    this.bossName.setText(name).setVisible(true);
    this.bossPhaseText.setText("Fase 1").setVisible(true);
    this.drawBossBar();
    this.flashBanner(name);
  }

  private onBossHpChanged(hp: number, maxHp: number): void {
    this.bossHp = hp;
    this.bossMaxHp = maxHp;
    this.drawBossBar();
  }

  private onBossDefeated(): void {
    this.bossVisible = false;
    this.bossBar.clear().setVisible(false);
    this.bossName.setVisible(false);
    this.bossPhaseText.setVisible(false);
    this.flashBanner("Chefe derrotado");
  }

  private onBossPhaseChanged(phase: 1 | 2 | 3): void {
    this.bossPhaseText.setText(`Fase ${phase}`);
    this.flashBanner(phase === 2 ? "O Colosso despertou" : "Fúria do Colosso");
  }

  private drawHp(): void {
    const x = 16;
    const y = BALANCE.render.baseHeight - 32;
    const w = 220;
    const h = 18;
    const pct = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);
    this.hpBar.clear();
    this.hpBar.fillStyle(0x000000, 0.5);
    this.hpBar.fillRect(x - 2, y - 2, w + 4, h + 4);
    this.hpBar.fillStyle(0x3a1f14, 1);
    this.hpBar.fillRect(x, y, w, h);
    this.hpBar.fillStyle(pct > 0.3 ? 0xff7b3d : 0xd23b2b, 1);
    this.hpBar.fillRect(x, y, w * pct, h);
    this.hpBar.lineStyle(1, 0xffd9a0, 0.8);
    this.hpBar.strokeRect(x, y, w, h);
  }

  private drawBossBar(): void {
    if (!this.bossVisible) return;
    const width = 420;
    const height = 14;
    const x = (BALANCE.render.baseWidth - width) / 2;
    const y = 70;
    const pct = Phaser.Math.Clamp(this.bossHp / this.bossMaxHp, 0, 1);
    this.bossBar.clear().setVisible(true);
    this.bossBar.fillStyle(0x000000, 0.65);
    this.bossBar.fillRect(x - 3, y - 3, width + 6, height + 6);
    this.bossBar.fillStyle(0x34150f, 1);
    this.bossBar.fillRect(x, y, width, height);
    this.bossBar.fillStyle(pct > 0.25 ? 0xe65a24 : 0xb92d20, 1);
    this.bossBar.fillRect(x, y, width * pct, height);
    this.bossBar.lineStyle(2, 0xffb05a, 0.9);
    this.bossBar.strokeRect(x, y, width, height);
  }

  private buildSkillBar(): void {
    const w = BALANCE.render.baseWidth;
    const h = BALANCE.render.baseHeight;
    const box = 46;
    const gap = 12;
    const n = this.skills.length;
    const totalW = n * box + (n - 1) * gap;
    const startX = w / 2 - totalW / 2;
    const y = h - box - 18;

    // HUDScene é uma instância persistente; no restart estes arrays guardariam
    // refs a Texts já destruídos (crash no drawSkillBar). Zera antes de reconstruir.
    this.skillLabels = [];
    this.cdLabels = [];
    this.skillGfx = this.add.graphics();
    this.skills.forEach((s, i) => {
      const x = startX + i * (box + gap);
      this.skillLabels.push(
        this.add
          .text(x + box / 2, y + box / 2 - 6, s.label, {
            fontFamily: "monospace",
            fontSize: s.label.length > 1 ? "13px" : "20px",
            color: "#fff0d8",
          })
          .setOrigin(0.5)
      );
      this.cdLabels.push(
        this.add
          .text(x + box / 2, y + box - 9, s.name, { fontFamily: "monospace", fontSize: "10px", color: "#e0b487" })
          .setOrigin(0.5)
      );
    });
  }

  private drawSkillBar(): void {
    const w = BALANCE.render.baseWidth;
    const h = BALANCE.render.baseHeight;
    const box = 46;
    const gap = 12;
    const n = this.skills.length;
    const totalW = n * box + (n - 1) * gap;
    const startX = w / 2 - totalW / 2;
    const y = h - box - 18;
    const now = this.gameClock.now;

    this.skillGfx.clear();
    this.skills.forEach((s, i) => {
      const x = startX + i * (box + gap);
      const remaining = Math.max(0, this.readyAt[s.key] - now);
      const frac = Phaser.Math.Clamp(remaining / this.cdMs[s.key], 0, 1);
      const ready = remaining <= 0;

      this.skillGfx.fillStyle(0x000000, 0.45);
      this.skillGfx.fillRect(x - 2, y - 2, box + 4, box + 4);
      this.skillGfx.fillStyle(ready ? 0x6a3a1f : 0x2a1a10, 1);
      this.skillGfx.fillRect(x, y, box, box);
      if (!ready) {
        // overlay de cooldown subindo de baixo pra cima
        this.skillGfx.fillStyle(0x000000, 0.55);
        this.skillGfx.fillRect(x, y, box, box * frac);
        this.cdLabels[i].setText(Math.ceil(remaining / 1000).toString()).setColor("#ffd9a0");
      } else {
        this.cdLabels[i].setText(this.skills[i].name).setColor("#e0b487");
      }
      this.skillGfx.lineStyle(1, ready ? 0xffb05a : 0x6a4a30, 0.9);
      this.skillGfx.strokeRect(x, y, box, box);
    });
  }

  private flashBanner(text: string): void {
    this.banner.setText(text).setAlpha(1).setScale(1);
    this.tweens.killTweensOf(this.banner);
    this.tweens.add({ targets: this.banner, alpha: 0, duration: 1400, ease: "Sine.easeIn", delay: 500 });
  }

  // ── Handlers modo dungeon ─────────────────────────────────────────────────

  private onRoomEntered(roomId: number, type: string): void {
    const labels: Record<string, string> = {
      start: "Entrada",
      combat: "Sala de Combate",
      treasure: "Câmara do Tesouro",
      shop: "Mercador",
      boss: "Câmara do Chefe",
    };
    this.waveText.setText(labels[type] ?? `Sala ${roomId}`);
    if (type === "boss") this.flashBanner("⚠ Câmara do Chefe");
    else if (type === "treasure") this.flashBanner("Câmara do Tesouro");
  }

  private onMinimapUpdated(clearedRooms: number[], visitedRooms: number[], currentRoomId: number, layout: DungeonLayout): void {
    this.drawMinimap(clearedRooms, visitedRooms, currentRoomId, layout);
  }

  // ── Mini-mapa (fog of war) ────────────────────────────────────────────────

  private drawMinimap(clearedRooms: number[], visitedRooms: number[], currentRoomId: number, layout: DungeonLayout): void {
    if (!this.minimapVisible) return;
    const { baseWidth: sw, baseHeight: sh } = BALANCE.render;
    const cellW = 22;
    const cellH = 16;
    const gap = 3;

    // Âncora dinâmica: calcula o bounding box do layout para centralizar o mapa.
    const minGX = Math.min(...layout.rooms.map((r) => r.gridX));
    const minGY = Math.min(...layout.rooms.map((r) => r.gridY));
    const maxGX = Math.max(...layout.rooms.map((r) => r.gridX));
    const maxGY = Math.max(...layout.rooms.map((r) => r.gridY));
    const mapW = (maxGX - minGX + 1) * (cellW + gap);
    const mapH = (maxGY - minGY + 1) * (cellH + gap);
    const originX = sw - mapW - 14;
    const originY = sh - mapH - 60;

    this.minimapGfx.clear();
    // Destrói textos anteriores para evitar acúmulo.
    this.minimapTexts.forEach((t) => t.destroy());
    this.minimapTexts = [];

    const visible = new Set(visitedRooms);

    layout.rooms.forEach((room) => {
      if (!visible.has(room.id)) return; // fog of war: sala não visitada = invisível

      const rx = originX + (room.gridX - minGX) * (cellW + gap);
      const ry = originY + (room.gridY - minGY) * (cellH + gap);
      const isCurrent = room.id === currentRoomId;
      const isCleared = clearedRooms.includes(room.id);

      // Fundo da célula.
      let fillColor = 0x222230;
      if (room.type === "boss") fillColor = isCleared ? 0x3a1010 : 0x6a1818;
      else if (room.type === "treasure") fillColor = isCleared ? 0x1a3a1a : 0x1a2a1a;
      else if (room.type === "shop") fillColor = 0x1a1a3a;
      else if (isCleared) fillColor = 0x2a2a40;

      this.minimapGfx.fillStyle(fillColor, 0.92);
      this.minimapGfx.fillRect(rx, ry, cellW, cellH);

      // Borda.
      const borderColor = isCurrent ? 0xffe07a : isCleared ? 0x6060a0 : 0x444460;
      this.minimapGfx.lineStyle(isCurrent ? 2 : 1, borderColor, isCurrent ? 1 : 0.7);
      this.minimapGfx.strokeRect(rx, ry, cellW, cellH);

      // Ícone de tipo.
      const icons: Record<string, string> = { start: "S", combat: "", treasure: "T", shop: "$", boss: "B" };
      const icon = icons[room.type];
      if (icon) {
        this.minimapTexts.push(
          this.add
            .text(rx + cellW / 2, ry + cellH / 2, icon, {
              fontFamily: "monospace",
              fontSize: "8px",
              color: room.type === "boss" ? "#ff8080" : room.type === "treasure" ? "#9bd36d" : "#ffe07a",
            })
            .setOrigin(0.5)
            .setDepth(151),
        );
      }
    });

    // Conexões entre salas visitadas (linhas finas).
    this.minimapGfx.lineStyle(1, 0x4a4a60, 0.6);
    layout.rooms.forEach((room) => {
      if (!visible.has(room.id)) return;
      Object.entries(room.connectedRooms).forEach(([, targetId]) => {
        if (!visible.has(targetId)) return;
        const target = layout.rooms.find((r) => r.id === targetId);
        if (!target || target.gridX < room.gridX || (target.gridX === room.gridX && target.gridY < room.gridY)) return;
        const ax = originX + (room.gridX - minGX) * (cellW + gap) + cellW / 2;
        const ay = originY + (room.gridY - minGY) * (cellH + gap) + cellH / 2;
        const bx = originX + (target.gridX - minGX) * (cellW + gap) + cellW / 2;
        const by = originY + (target.gridY - minGY) * (cellH + gap) + cellH / 2;
        this.minimapGfx.lineBetween(ax, ay, bx, by);
      });
    });
  }

  private drawLowHealthOverlay(deltaMs: number): void {
    const lost = 1 - this.hp / this.maxHp;
    const intensity = Phaser.Math.Clamp((lost - 0.2) / 0.8, 0, 1);
    this.lowHealthPulse += deltaMs * (0.002 + intensity * 0.006);
    const criticalPulse = intensity > 0.65 ? (Math.sin(this.lowHealthPulse) + 1) * 0.025 : 0;
    const { baseWidth: w, baseHeight: h } = BALANCE.render;
    const edgeAlpha = intensity * 0.5 + criticalPulse;
    const centerAlpha = intensity * 0.16 + criticalPulse * 0.35;

    this.lowHealthOverlay.clear();
    if (intensity <= 0) return;

    this.lowHealthOverlay.fillStyle(0x160706, centerAlpha);
    this.lowHealthOverlay.fillRect(0, 0, w, h);

    const layers = 7;
    for (let i = 0; i < layers; i++) {
      const insetX = i * 18;
      const insetY = i * 10;
      const alpha = edgeAlpha * (1 - i / layers) * 0.32;
      this.lowHealthOverlay.lineStyle(22, 0x3b0808, alpha);
      this.lowHealthOverlay.strokeRect(insetX, insetY, w - insetX * 2, h - insetY * 2);
    }
  }
}
