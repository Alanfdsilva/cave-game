import Phaser from "phaser";
import { BALANCE, type ClassId, type MeleeWeaponId, type RangedWeaponId } from "../config/balance";
import { UPGRADE_CATALOG, upgradeCost, createRunModifiers, RunUpgradeSystem, type UpgradeId } from "../systems/RunUpgradeSystem";
import { Arsenal } from "../systems/Arsenal";
import { Economy } from "../systems/Economy";
import type { DungeonRunState } from "../config/dungeon";
import { generatePhase1Layout } from "../config/dungeon";
import { EV } from "../config/events";

// Ouro que o player recebe ao entrar na aldeia no início de cada run.
const STARTING_GOLD = 80;
// Máximo de poções que o player pode carregar.
const MAX_POTIONS = 3;
// Custo de cada poção.
const POTION_COST = 25;
// HP curado por poção.
const POTION_HEAL = 40;

interface NpcDef {
  x: number;
  label: string;
  color: number;
  sign: string;
  texture: string;
  onInteract: () => void;
}

/**
 * VillageScene — hub da aldeia antes de entrar no dungeon.
 *
 * O player pode:
 * - Comprar / upar armas no Ferreiro
 * - Comprar upgrades de stat na Loja de Magia
 * - Comprar poções de cura no Alquimista
 * - Entrar na caverna para começar a Fase 1
 *
 * Toda a interação acontece inline via painéis sobrepostos (sem lançar cenas extras).
 */
export class VillageScene extends Phaser.Scene {
  private classId: ClassId = "mage";
  private economy!: Economy;
  private arsenal!: Arsenal;
  private upgrades!: RunUpgradeSystem;
  private potions = 0;

  // Movimento do player na cena
  private playerSprite!: Phaser.GameObjects.Sprite;
  private keys!: { left: Phaser.Input.Keyboard.Key; right: Phaser.Input.Keyboard.Key; up: Phaser.Input.Keyboard.Key; down: Phaser.Input.Keyboard.Key };
  private interactKey!: Phaser.Input.Keyboard.Key;

  // NPCs e zona de entrada
  private npcs: { sprite: Phaser.GameObjects.Sprite; def: NpcDef; promptText: Phaser.GameObjects.Text }[] = [];
  private caveZone!: Phaser.GameObjects.Zone;
  private cavePrompt!: Phaser.GameObjects.Text;
  private blockedAreas: Phaser.Geom.Rectangle[] = [];

  // Painel ativo
  private panelContainer: Phaser.GameObjects.Container | null = null;
  private goldText!: Phaser.GameObjects.Text;
  private potionText!: Phaser.GameObjects.Text;

  constructor() {
    super("Village");
  }

  init(data: { classId?: ClassId }): void {
    this.classId = data?.classId ?? (this.registry.get("classId") as ClassId | undefined) ?? "mage";
    this.registry.set("classId", this.classId);
  }

  create(): void {
    const W = BALANCE.world.width;
    const H = BALANCE.world.height;
    const { baseWidth: sw, baseHeight: sh } = BALANCE.render;

    // ── Chão ────────────────────────────────────────────────────────────────
    this.add.tileSprite(0, 0, W, H, "village-grass").setOrigin(0, 0).setDepth(-20);

    // ── Economia / Arsenal / Upgrades ────────────────────────────────────────
    this.economy = new Economy(this);
    this.economy.add(STARTING_GOLD);
    this.arsenal = new Arsenal(this, this.economy, this.classId);
    const modifiers = createRunModifiers();
    // Dummy player para RunUpgradeSystem (não tem player real na village)
    this.upgrades = new RunUpgradeSystem({ hp: BALANCE.player.maxHp, maxHp: BALANCE.player.maxHp, increaseMaxHp: () => {} } as never, modifiers);

    // ── HUD simples (ouro / poções) ──────────────────────────────────────────
    this.add
      .rectangle(12, 12, 190, 62, 0x24170f, 0.88)
      .setOrigin(0)
      .setStrokeStyle(2, 0xc79a5a, 0.75)
      .setScrollFactor(0)
      .setDepth(99);
    this.goldText = this.add
      .text(26, 22, "", { fontFamily: "monospace", fontSize: "17px", color: "#ffe07a" })
      .setScrollFactor(0)
      .setDepth(100);
    this.potionText = this.add
      .text(26, 49, "", { fontFamily: "monospace", fontSize: "14px", color: "#8ee2bc" })
      .setScrollFactor(0)
      .setDepth(100);
    this.updateHudTexts();

    // Escuta mudança de ouro (Economy emite EV.GOLD_CHANGED).
    this.events.on(EV.GOLD_CHANGED, () => this.updateHudTexts());

    // ── Câmera ────────────────────────────────────────────────────────────────
    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.setZoom(0.9);

    // ── Construções ───────────────────────────────────────────────────────────
    this.drawVillageEnvironment(W, H);
    this.drawBuildings(W, H);

    // ── Player (sprite que anda, sem física de dungeon) ─────────────────────
    const spawnX = 190;
    const spawnY = H / 2 - 40;
    this.ensurePlayerAnimations();
    this.playerSprite = this.add
      .sprite(spawnX, spawnY, this.classId === "rifleman" ? "soldier" : "player")
      .setScale(BALANCE.player.visualScale)
      .setDepth(10);
    this.cameras.main.startFollow(this.playerSprite, true, 0.1, 0.1);

    // ── Teclas ───────────────────────────────────────────────────────────────
    const kb = this.input.keyboard!;
    this.keys = {
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
    };
    this.interactKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F);

    // ── NPCs ──────────────────────────────────────────────────────────────────
    this.createNpcs(W, H);

    // ── Entrada da caverna ────────────────────────────────────────────────────
    this.drawCaveEntrance(W, H);

    // ── Título / dica de controles ────────────────────────────────────────────
    this.add
      .text(sw / 2, sh - 18, "WASD — mover     F — conversar / entrar", {
        fontFamily: "monospace",
        fontSize: "12px",
        color: "#a99272",
      })
      .setOrigin(0.5, 1)
      .setScrollFactor(0)
      .setDepth(100);
  }

  update(_time: number, delta: number): void {
    if (this.panelContainer) return; // painel aberto — player não se move

    const speed = BALANCE.player.speed;
    let vx = 0;
    let vy = 0;
    if (this.keys.left.isDown) vx -= 1;
    if (this.keys.right.isDown) vx += 1;
    if (this.keys.up.isDown) vy -= 1;
    if (this.keys.down.isDown) vy += 1;
    const len = Math.hypot(vx, vy);
    if (len > 0) { vx /= len; vy /= len; }
    const dt = delta / 1000;

    const nextX = Phaser.Math.Clamp(this.playerSprite.x + vx * speed * dt, 30, BALANCE.world.width - 30);
    const nextY = Phaser.Math.Clamp(this.playerSprite.y + vy * speed * dt, 30, BALANCE.world.height - 30);
    if (!this.isBlocked(nextX, this.playerSprite.y)) this.playerSprite.x = nextX;
    if (!this.isBlocked(this.playerSprite.x, nextY)) this.playerSprite.y = nextY;

    // Animação de caminhada simples.
    if (len > 0) {
      const facing = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? "right" : "left") : (vy > 0 ? "down" : "up");
      const key = `${this.classId === "rifleman" ? "soldier" : "player"}-walk-${facing}`;
      if (this.playerSprite.scene.anims.exists(key)) this.playerSprite.anims.play(key, true);
    } else {
      this.playerSprite.anims.stop();
    }

    // Prompts de NPC / caverna.
    this.checkProximity();

    // Interação com F.
    if (Phaser.Input.Keyboard.JustDown(this.interactKey)) {
      this.tryInteract();
    }
  }

  // ─── Construção visual dos prédios ────────────────────────────────────────

  private drawVillageEnvironment(W: number, H: number): void {
    const g = this.add.graphics().setDepth(-8);
    const roadY = H / 2 + 45;

    g.fillStyle(0x6d5438, 0.75);
    g.fillRoundedRect(20, roadY - 76, W - 40, 152, 58);
    g.fillStyle(0xa58d6b, 1);
    g.fillRoundedRect(20, roadY - 58, W - 40, 116, 52);
    g.fillStyle(0xb8a27d, 0.9);
    for (let x = 40; x < W - 30; x += 46) {
      const offset = (Math.floor(x / 46) % 2) * 12;
      g.fillRoundedRect(x, roadY - 40 + offset, 30, 14, 5);
      g.fillRoundedRect(x + 14, roadY + 18 - offset, 34, 13, 5);
    }

    g.fillStyle(0x8e7656, 1);
    g.fillCircle(760, roadY, 138);
    g.lineStyle(7, 0xc0a67d, 0.85);
    g.strokeCircle(760, roadY, 124);
    for (const x of [420, 700, 980]) {
      g.fillStyle(0xa58d6b, 1);
      g.fillRoundedRect(x - 34, 270, 68, roadY - 270, 28);
    }

    g.fillStyle(0xa58d6b, 1);
    g.fillRoundedRect(0, roadY - 42, 230, 84, 26);
    g.fillStyle(0x625442, 0.9);
    g.fillRoundedRect(1160, roadY - 38, 410, 76, 24);

    this.drawWell(1160, roadY + 150);
    this.drawMarketStall(470, roadY + 215, 0xb95843, "PÃES");
    this.drawMarketStall(690, roadY + 235, 0xd39b45, "FRUTAS");
    this.drawMarketStall(910, roadY + 210, 0x4f8d78, "ERVAS");

    const trees = [
      [80, 150], [210, 250], [90, 980], [250, 1050], [510, 1050],
      [780, 1010], [1080, 1030], [1260, 960], [1510, 1030], [1515, 180],
    ];
    trees.forEach(([x, y], index) => this.drawTree(x, y, index % 2 === 0));

    const flowerColors = [0xffd36a, 0xf28ba8, 0xc9a6ff, 0x8ed68c];
    for (let i = 0; i < 36; i++) {
      const x = 45 + ((i * 137) % 1460);
      const y = i % 2 === 0 ? 120 + ((i * 73) % 150) : 880 + ((i * 47) % 210);
      const color = flowerColors[i % flowerColors.length];
      this.add.circle(x, y, 3, color, 0.9).setDepth(-2);
      this.add.circle(x + 4, y + 1, 2, color, 0.75).setDepth(-2);
    }

    this.drawBench(1035, roadY + 120);
    this.drawBench(1270, roadY - 145);
    this.drawLamp(330, roadY - 62);
    this.drawLamp(1120, roadY - 62);
    this.drawVillageSign(150, roadY - 112);
  }

  private drawBuildings(_W: number, H: number): void {
    const cy = H / 2;
    const buildings = [
      {
        x: 420, label: "FORJA DO BROM", wall: 0xb58b61, timber: 0x4a2b1a,
        roof: 0x8e3f2e, roofLight: 0xc06442, glow: 0xffb45c, icon: "hammer" as const,
      },
      {
        x: 700, label: "ARCANOS DE LYRA", wall: 0x9b82a5, timber: 0x392647,
        roof: 0x5c3b78, roofLight: 0x8b62ac, glow: 0xd8adff, icon: "crystal" as const,
      },
      {
        x: 980, label: "ELIXIRES DE VANN", wall: 0x91a879, timber: 0x31452b,
        roof: 0x477258, roofLight: 0x6fa277, glow: 0x9af0bc, icon: "potion" as const,
      },
    ];

    buildings.forEach((building, index) => {
      const { x, label, wall, timber, roof, roofLight, glow, icon } = building;
      const bw = 220;
      const bh = 190;
      const bx = x - bw / 2;
      const by = cy - bh - 70;
      const g = this.add.graphics().setDepth(1);

      g.fillStyle(0x000000, 0.22);
      g.fillRoundedRect(bx + 12, by + 18, bw, bh, 8);
      g.fillStyle(wall, 1);
      g.fillRect(bx, by, bw, bh);
      g.lineStyle(4, timber, 1);
      g.strokeRect(bx, by, bw, bh);
      g.fillStyle(timber, 1);
      g.fillRect(bx + 22, by, 10, bh);
      g.fillRect(bx + bw - 32, by, 10, bh);
      g.fillRect(bx, by + 68, bw, 9);
      g.fillTriangle(bx + 5, by + 8, bx + 18, by + 8, bx + 72, by + 68);
      g.fillTriangle(bx + bw - 5, by + 8, bx + bw - 18, by + 8, bx + bw - 72, by + 68);

      g.fillStyle(roof, 1);
      g.fillTriangle(bx - 22, by + 6, x, by - 82, bx + bw + 22, by + 6);
      g.fillStyle(roofLight, 0.9);
      g.fillTriangle(bx - 8, by - 2, x, by - 68, x, by - 14);
      g.lineStyle(4, timber, 1);
      g.lineBetween(bx - 22, by + 6, x, by - 82);
      g.lineBetween(x, by - 82, bx + bw + 22, by + 6);

      for (const wx of [bx + 46, bx + bw - 82]) {
        g.fillStyle(0x33251d, 1);
        g.fillRoundedRect(wx - 4, by + 88, 44, 48, 5);
        g.fillStyle(glow, 0.68);
        g.fillRect(wx, by + 92, 36, 40);
        g.lineStyle(3, timber, 1);
        g.lineBetween(wx + 18, by + 92, wx + 18, by + 132);
        g.lineBetween(wx, by + 112, wx + 36, by + 112);
        g.fillStyle(0x5c3824, 1);
        g.fillRect(wx - 3, by + 136, 42, 10);
        g.fillStyle(index === 1 ? 0xc28ee8 : index === 2 ? 0x80cf78 : 0xe3a54c, 1);
        g.fillCircle(wx + 9, by + 136, 4);
        g.fillCircle(wx + 24, by + 137, 4);
      }

      g.fillStyle(0x382218, 1);
      g.fillRoundedRect(x - 24, by + bh - 72, 48, 72, 8);
      g.fillStyle(0x684329, 1);
      g.fillRoundedRect(x - 19, by + bh - 67, 38, 67, 6);
      g.fillStyle(glow, 1);
      g.fillCircle(x + 11, by + bh - 35, 3);

      g.lineStyle(4, 0x3b2418, 1);
      g.lineBetween(x - 48, by + 16, x - 48, by + 49);
      g.fillStyle(0x3b2418, 1);
      g.fillRoundedRect(x - 76, by + 44, 56, 44, 6);
      this.drawShopIcon(x - 48, by + 66, icon, glow);
      this.add
        .text(x, by + 18, label, {
          fontFamily: "monospace", fontSize: "11px", color: "#fff0d2",
          stroke: "#2a160c", strokeThickness: 4,
        })
        .setOrigin(0.5, 0)
        .setDepth(5);

      this.blockedAreas.push(new Phaser.Geom.Rectangle(bx - 8, by - 82, bw + 16, bh + 80));
    });
  }

  // ─── Entrada da caverna ───────────────────────────────────────────────────

  private drawShopIcon(x: number, y: number, icon: "hammer" | "crystal" | "potion", color: number): void {
    const g = this.add.graphics().setDepth(4);
    g.fillStyle(color, 1);
    if (icon === "hammer") {
      g.fillRect(x - 3, y - 11, 6, 23);
      g.fillRoundedRect(x - 13, y - 13, 26, 9, 3);
    } else if (icon === "crystal") {
      g.fillTriangle(x, y - 15, x - 11, y + 2, x, y + 14);
      g.fillTriangle(x, y - 15, x + 11, y + 2, x, y + 14);
      g.fillStyle(0xffffff, 0.45);
      g.fillTriangle(x, y - 10, x - 4, y + 1, x, y + 7);
    } else {
      g.fillRoundedRect(x - 9, y - 5, 18, 18, 7);
      g.fillRect(x - 4, y - 13, 8, 10);
      g.fillStyle(0xffffff, 0.4);
      g.fillCircle(x - 3, y + 1, 3);
    }
  }

  private drawTree(x: number, y: number, light: boolean): void {
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(0x000000, 0.16);
    g.fillEllipse(x + 7, y + 28, 72, 25);
    g.fillStyle(0x5b3820, 1);
    g.fillRoundedRect(x - 8, y - 8, 16, 48, 5);
    g.fillStyle(light ? 0x496f3f : 0x3d6238, 1);
    g.fillCircle(x - 18, y - 18, 30);
    g.fillCircle(x + 18, y - 22, 34);
    g.fillCircle(x, y - 42, 36);
    g.fillStyle(light ? 0x6f914f : 0x5b8047, 0.9);
    g.fillCircle(x - 12, y - 42, 20);
    g.fillCircle(x + 19, y - 34, 18);
    this.blockedAreas.push(new Phaser.Geom.Rectangle(x - 22, y - 15, 44, 60));
  }

  private drawMarketStall(x: number, y: number, cloth: number, label: string): void {
    const g = this.add.graphics().setDepth(2);
    g.fillStyle(0x000000, 0.18);
    g.fillEllipse(x + 7, y + 38, 130, 24);
    g.fillStyle(0x5b3923, 1);
    g.fillRect(x - 53, y - 28, 8, 72);
    g.fillRect(x + 45, y - 28, 8, 72);
    g.fillStyle(0x765039, 1);
    g.fillRoundedRect(x - 60, y + 12, 120, 34, 6);
    g.fillStyle(cloth, 1);
    g.fillTriangle(x - 66, y - 26, x, y - 58, x + 66, y - 26);
    g.fillStyle(0xf4d39c, 0.55);
    g.fillTriangle(x - 42, y - 30, x - 8, y - 50, x - 2, y - 30);
    this.add
      .text(x, y + 21, label, {
        fontFamily: "monospace", fontSize: "10px", color: "#fff0d2",
        stroke: "#3a2417", strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(4);
    this.blockedAreas.push(new Phaser.Geom.Rectangle(x - 62, y - 58, 124, 105));
  }

  private drawWell(x: number, y: number): void {
    const g = this.add.graphics().setDepth(2);
    g.fillStyle(0x000000, 0.18);
    g.fillEllipse(x + 8, y + 30, 105, 30);
    g.fillStyle(0x5b3b25, 1);
    g.fillRect(x - 42, y - 58, 8, 70);
    g.fillRect(x + 34, y - 58, 8, 70);
    g.fillStyle(0x874c32, 1);
    g.fillTriangle(x - 58, y - 54, x, y - 88, x + 58, y - 54);
    g.fillStyle(0x6f675d, 1);
    g.fillEllipse(x, y + 12, 94, 52);
    g.fillStyle(0x332f31, 1);
    g.fillEllipse(x, y + 6, 66, 32);
    g.fillStyle(0x7895a0, 0.65);
    g.fillEllipse(x, y + 7, 52, 22);
    this.blockedAreas.push(new Phaser.Geom.Rectangle(x - 52, y - 10, 104, 58));
  }

  private drawBench(x: number, y: number): void {
    const g = this.add.graphics().setDepth(1);
    g.fillStyle(0x000000, 0.15);
    g.fillEllipse(x + 4, y + 17, 94, 18);
    g.fillStyle(0x4a2b1a, 1);
    g.fillRect(x - 41, y - 8, 82, 10);
    g.fillRect(x - 36, y + 5, 72, 9);
    g.fillRect(x - 30, y + 13, 7, 14);
    g.fillRect(x + 23, y + 13, 7, 14);
  }

  private drawLamp(x: number, y: number): void {
    const g = this.add.graphics().setDepth(3);
    g.fillStyle(0x3a281c, 1);
    g.fillRect(x - 3, y - 38, 6, 55);
    g.fillStyle(0xffc868, 0.12);
    g.fillCircle(x, y - 42, 31);
    g.fillStyle(0xffd681, 1);
    g.fillRoundedRect(x - 8, y - 54, 16, 22, 4);
    g.lineStyle(3, 0x3a281c, 1);
    g.strokeRoundedRect(x - 8, y - 54, 16, 22, 4);
  }

  private drawVillageSign(x: number, y: number): void {
    const g = this.add.graphics().setDepth(3);
    g.fillStyle(0x4a2b1a, 1);
    g.fillRect(x - 48, y + 24, 8, 62);
    g.fillRect(x + 40, y + 24, 8, 62);
    g.fillStyle(0x74472a, 1);
    g.fillRoundedRect(x - 78, y, 156, 48, 8);
    g.lineStyle(3, 0x3a2114, 1);
    g.strokeRoundedRect(x - 78, y, 156, 48, 8);
    this.add
      .text(x, y + 24, "VILA DA BRASA", {
        fontFamily: "monospace", fontSize: "13px", color: "#ffe2b7",
        stroke: "#3a2114", strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(4);
  }

  private ensurePlayerAnimations(): void {
    const texture = this.classId === "rifleman" ? "soldier" : "player";
    const rows = { down: 0, right: 4, left: 8, up: 12 } as const;
    Object.entries(rows).forEach(([direction, base]) => {
      const key = `${texture}-walk-${direction}`;
      if (this.anims.exists(key)) return;
      this.anims.create({
        key,
        frames: [
          { key: texture, frame: base + 1 },
          { key: texture, frame: base },
          { key: texture, frame: base + 2 },
          { key: texture, frame: base },
        ],
        frameRate: 8,
        repeat: -1,
      });
    });
  }

  private isBlocked(x: number, y: number): boolean {
    return this.blockedAreas.some((area) => area.contains(x, y + 22));
  }

  private drawCaveEntrance(W: number, H: number): void {
    const cx = W - 180;
    const cy = H / 2;
    const g = this.add.graphics().setDepth(2);

    // Pequena encosta de rocha envolvendo a entrada.
    g.fillStyle(0x41413f, 1);
    g.fillCircle(cx - 88, cy - 92, 72);
    g.fillCircle(cx + 82, cy - 90, 75);
    g.fillCircle(cx - 18, cy - 150, 92);
    g.fillStyle(0x595851, 0.8);
    g.fillCircle(cx - 100, cy - 120, 30);
    g.fillCircle(cx + 68, cy - 138, 34);
    g.fillCircle(cx - 12, cy - 190, 35);

    g.fillStyle(0x0a0810, 1);
    g.fillEllipse(cx, cy - 38, 170, 228);
    g.fillStyle(0x161220, 1);
    g.fillRect(cx - 62, cy - 128, 124, 150);
    g.fillStyle(0x5a2b78, 0.18);
    g.fillEllipse(cx, cy - 38, 104, 150);

    // Pedras de base e tochas deixam a entrada legível como destino.
    for (let i = -2; i <= 2; i++) {
      g.fillStyle(i % 2 === 0 ? 0x57554f : 0x494843, 1);
      g.fillCircle(cx + i * 36, cy + 43 + Math.abs(i) * 5, 27);
    }
    for (const tx of [cx - 104, cx + 104]) {
      g.fillStyle(0x4a2c1a, 1);
      g.fillRect(tx - 3, cy - 30, 6, 58);
      g.fillStyle(0xff7a2f, 0.18);
      g.fillCircle(tx, cy - 42, 27);
      g.fillStyle(0xffa43d, 1);
      g.fillTriangle(tx, cy - 62, tx - 9, cy - 34, tx + 9, cy - 34);
      g.fillStyle(0xffdc72, 1);
      g.fillTriangle(tx, cy - 52, tx - 4, cy - 35, tx + 4, cy - 35);
    }

    // Texto do tema
    this.add
      .text(cx, cy + 86, "CAVERNA DAS CINZAS", {
        fontFamily: "monospace",
        fontSize: "14px",
        color: "#d5b4ff",
        stroke: "#1a0828",
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(5);

    // Zona de proximidade
    this.caveZone = this.add.zone(cx, cy - 40, 140, 200).setDepth(0);

    this.cavePrompt = this.add
      .text(cx, cy - 202, "[F] Preparar expedição", {
        fontFamily: "monospace",
        fontSize: "14px",
        color: "#d0b0ff",
        stroke: "#1a0828",
        strokeThickness: 3,
        backgroundColor: "#1a0828aa",
        padding: { x: 8, y: 5 },
      })
      .setOrigin(0.5)
      .setDepth(10)
      .setVisible(false);
  }

  // ─── NPCs ─────────────────────────────────────────────────────────────────

  private createNpcs(_W: number, H: number): void {
    const cy = H / 2;

    const defs: NpcDef[] = [
      {
        x: 420, label: "Ferreiro", color: 0x6a8a4a,
        sign: "Brom — armas", texture: "npc-brom",
        onInteract: () => this.openWeaponShop(),
      },
      {
        x: 700, label: "Mago", color: 0x9a70df,
        sign: "Lyra — magia", texture: "npc-lyra",
        onInteract: () => this.openMagicShop(),
      },
      {
        x: 980, label: "Alquimista", color: 0x5ab090,
        sign: "Vann — poções", texture: "npc-vann",
        onInteract: () => this.openPotionShop(),
      },
    ];

    defs.forEach((def) => {
      this.add.ellipse(def.x + 4, cy + 82, 58, 18, 0x1d160f, 0.28).setDepth(6);
      this.add
        .circle(def.x, cy + 72, 34, def.color, 0.08)
        .setStrokeStyle(2, def.color, 0.35)
        .setDepth(6);
      const sprite = this.add
        .sprite(def.x, cy + 50, def.texture)
        .setScale(1)
        .setDepth(8);
      this.add
        .text(def.x, cy + 101, def.label.toUpperCase(), {
          fontFamily: "monospace",
          fontSize: "10px",
          color: "#fff0d2",
          stroke: "#2b1b11",
          strokeThickness: 3,
          backgroundColor: "#2b1b11aa",
          padding: { x: 7, y: 3 },
        })
        .setOrigin(0.5)
        .setDepth(9);
      this.tweens.add({
        targets: sprite,
        y: sprite.y - 2,
        duration: 1300 + this.npcs.length * 170,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
      const prompt = this.add
        .text(def.x, cy - 20, `[F] ${def.sign}`, {
          fontFamily: "monospace",
          fontSize: "12px",
          color: "#ffe2b7",
          stroke: "#1a1108",
          strokeThickness: 3,
          backgroundColor: "#1a1108bb",
          padding: { x: 6, y: 4 },
        })
        .setOrigin(0.5)
        .setDepth(15)
        .setVisible(false);

      this.npcs.push({ sprite, def, promptText: prompt });
    });
  }

  // ─── Proximidade e interação ───────────────────────────────────────────────

  private checkProximity(): void {
    const px = this.playerSprite.x;
    const py = this.playerSprite.y;
    const THRESHOLD = 100;

    this.npcs.forEach(({ sprite, promptText }) => {
      const d = Phaser.Math.Distance.Between(px, py, sprite.x, sprite.y);
      promptText.setVisible(d < THRESHOLD);
    });

    const caveDist = Phaser.Math.Distance.Between(px, py, this.caveZone.x, this.caveZone.y);
    this.cavePrompt.setVisible(caveDist < 120);
  }

  private tryInteract(): void {
    const px = this.playerSprite.x;
    const py = this.playerSprite.y;
    const THRESHOLD = 110;

    // Entrada da caverna tem prioridade.
    if (Phaser.Math.Distance.Between(px, py, this.caveZone.x, this.caveZone.y) < 120) {
      this.enterDungeon();
      return;
    }

    for (const { sprite, def } of this.npcs) {
      if (Phaser.Math.Distance.Between(px, py, sprite.x, sprite.y) < THRESHOLD) {
        def.onInteract();
        return;
      }
    }
  }

  // ─── Lojas inline ─────────────────────────────────────────────────────────

  /** Abre um painel com título e conteúdo produzido pelo callback. */
  private openPanel(title: string, build: (c: Phaser.GameObjects.Container) => void): void {
    if (this.panelContainer) this.closePanel();

    const { baseWidth: sw, baseHeight: sh } = BALANCE.render;
    const cam = this.cameras.main;
    // Painel centrado na câmera atual.
    const cx = cam.scrollX + sw / 2;
    const cy = cam.scrollY + sh / 2;

    const container = this.add.container(cx, cy).setDepth(200);
    this.panelContainer = container;

    const dim = this.add.rectangle(0, 0, sw + 180, sh + 180, 0x090604, 0.62);
    const shadow = this.add.rectangle(8, 10, sw - 118, sh - 78, 0x000000, 0.4);
    const bg = this.add.rectangle(0, 0, sw - 120, sh - 80, 0x1d120c, 0.985).setStrokeStyle(3, 0xc08a4d, 1);
    const inner = this.add.rectangle(0, 0, sw - 140, sh - 100, 0x000000, 0).setStrokeStyle(1, 0x69452d, 0.9);
    container.add([dim, shadow, bg, inner]);

    const portraitKey = title.startsWith("Ferreiro")
      ? "npc-brom"
      : title.startsWith("Maga")
        ? "npc-lyra"
        : "npc-vann";
    const portraitColor = portraitKey === "npc-brom" ? 0xd08a4c : portraitKey === "npc-lyra" ? 0xaa78dc : 0x65b58c;
    container.add(this.add.circle(-310, -34, 72, portraitColor, 0.1).setStrokeStyle(2, portraitColor, 0.5));
    container.add(this.add.image(-310, -30, portraitKey).setScale(2));
    container.add(
      this.add
        .text(-310, 78, "PREPARE SUA\nEXPEDIÇÃO", {
          fontFamily: "monospace", fontSize: "11px", color: "#bfa27e",
          align: "center", lineSpacing: 4,
        })
        .setOrigin(0.5)
    );

    container.add(
      this.add
        .text(0, -(sh / 2 - 56), title, {
          fontFamily: "monospace", fontSize: "20px", color: "#ffcf8a",
          stroke: "#3a1e10", strokeThickness: 3,
        })
        .setOrigin(0.5)
    );
    container.add(this.add.rectangle(0, -(sh / 2 - 84), 420, 2, 0xc08a4d, 0.65));

    const goldLabel = this.add
      .text(sw / 2 - 82, -(sh / 2 - 56), `Ouro: ${this.economy.gold} ◎`, {
        fontFamily: "monospace", fontSize: "15px", color: "#ffe07a",
      })
      .setOrigin(1, 0.5);
    container.add(goldLabel);

    build(container);

    // Botão fechar.
    const closeBtn = this.add
      .text(0, sh / 2 - 56, "[ Fechar — ESC ]", {
        fontFamily: "monospace", fontSize: "14px", color: "#ffe2b7",
        backgroundColor: "#3a2010", padding: { x: 14, y: 7 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    closeBtn.on("pointerover", () => closeBtn.setBackgroundColor("#6a3820"));
    closeBtn.on("pointerout", () => closeBtn.setBackgroundColor("#3a2010"));
    closeBtn.on("pointerup", () => this.closePanel());
    container.add(closeBtn);

    this.input.keyboard!.once("keydown-ESC", () => this.closePanel());
  }

  private closePanel(): void {
    this.panelContainer?.destroy();
    this.panelContainer = null;
    this.updateHudTexts();
  }

  // ── Ferreiro: armas ──────────────────────────────────────────────────────

  private openWeaponShop(): void {
    const { baseHeight: sh } = BALANCE.render;
    this.openPanel("Ferreiro Brom — Armas", (c) => {
      let y = -sh / 2 + 90;
      const rowH = 44;

      const rangedIds = Object.keys(BALANCE.weapons.ranged) as RangedWeaponId[];
      rangedIds.forEach((id) => {
        if (!this.arsenal.canUseRanged(id)) return;
        const def = BALANCE.weapons.ranged[id];
        const level = this.arsenal.rangedLevelOf(id);
        const cost = this.arsenal.rangedNextCost(id);
        const equipped = this.arsenal.isRangedEquipped(id);
        const owned = level >= 0;
        const canAfford = cost !== null && this.economy.canAfford(cost);
        const costLabel = cost === null ? "MÁX" : `${owned ? "Upar" : "Comprar"}: ${cost} ◎`;

        c.add(this.shopRow(-200, y, 400, `${def.name} (ranged)`, owned ? `Nv ${level}${equipped ? " — equipada" : ""}` : "não comprada", costLabel, canAfford, () => {
          if (this.arsenal.buyRanged(id)) this.closePanel(), this.openWeaponShop();
        }));
        if (owned && !equipped) {
          const eq = this.add.text(180, y + 10, "[Equipar]", { fontFamily: "monospace", fontSize: "12px", color: "#9bd36d" })
            .setInteractive({ useHandCursor: true });
          eq.on("pointerup", () => { this.arsenal.equipRanged(id); this.closePanel(); this.openWeaponShop(); });
          c.add(eq);
        }
        y += rowH;
      });

      const meleeIds = Object.keys(BALANCE.weapons.melee) as MeleeWeaponId[];
      meleeIds.forEach((id) => {
        if (!this.arsenal.canUseMelee(id)) return;
        const def = BALANCE.weapons.melee[id];
        const level = this.arsenal.meleeLevelOf(id);
        const cost = this.arsenal.meleeNextCost(id);
        const equipped = this.arsenal.isMeleeEquipped(id);
        const owned = level >= 0;
        const canAfford = cost !== null && this.economy.canAfford(cost);
        const costLabel = cost === null ? "MÁX" : `${owned ? "Upar" : "Comprar"}: ${cost} ◎`;

        c.add(this.shopRow(-200, y, 400, `${def.name} (melee)`, owned ? `Nv ${level}${equipped ? " — equipada" : ""}` : "não comprada", costLabel, canAfford, () => {
          if (this.arsenal.buyMelee(id)) this.closePanel(), this.openWeaponShop();
        }));
        if (owned && !equipped) {
          const eq = this.add.text(180, y + 10, "[Equipar]", { fontFamily: "monospace", fontSize: "12px", color: "#9bd36d" })
            .setInteractive({ useHandCursor: true });
          eq.on("pointerup", () => { this.arsenal.equipMelee(id); this.closePanel(); this.openWeaponShop(); });
          c.add(eq);
        }
        y += rowH;
      });
    });
  }

  // ── Loja de Magia: upgrades de stat ──────────────────────────────────────

  private openMagicShop(): void {
    const { baseHeight: sh } = BALANCE.render;
    this.openPanel("Maga Lyra — Magia", (c) => {
      const rowH = 42;
      let y = -sh / 2 + 90;
      UPGRADE_CATALOG.forEach((def) => {
        const level = this.upgrades.level(def.id);
        const cost = upgradeCost(def, level);
        const canAfford = this.economy.canAfford(cost);
        c.add(this.shopRow(-200, y, 400, def.name, `Nv ${level} · ${def.description}`, `${cost} ◎`, canAfford, () => {
          if (!canAfford) return;
          const spent = this.economy.trySpend(cost);
          if (spent) { this.upgrades.apply(def.id as UpgradeId); this.closePanel(); this.openMagicShop(); }
        }));
        y += rowH;
      });
    });
  }

  // ── Alquimista: poções ────────────────────────────────────────────────────

  private openPotionShop(): void {
    this.openPanel("Alquimista Vann — Poções", (c) => {
      const canBuy = this.potions < MAX_POTIONS && this.economy.canAfford(POTION_COST);
      c.add(
        this.shopRow(-200, -40, 400,
          `Poção de Cura (+${POTION_HEAL} HP)`,
          `Carregando: ${this.potions}/${MAX_POTIONS}`,
          `${POTION_COST} ◎`,
          canBuy,
          () => {
            if (!canBuy) return;
            if (this.economy.trySpend(POTION_COST)) {
              this.potions++;
              this.updateHudTexts();
              this.closePanel();
              this.openPotionShop();
            }
          }
        )
      );
    });
  }

  /** Linha genérica de item: fundo + nome + subtexto + custo clicável. */
  private shopRow(
    x: number, y: number, w: number,
    name: string, sub: string, costLabel: string,
    enabled: boolean,
    onBuy: () => void
  ): Phaser.GameObjects.Container {
    const rowContainer = this.add.container(x, y);
    const bg = this.add.rectangle(0, 0, w, 38, enabled ? 0x2a1a11 : 0x1c130d, 1)
      .setOrigin(0)
      .setStrokeStyle(2, enabled ? 0xc87a3a : 0x4a3a2a, enabled ? 0.9 : 0.4);
    const nameText = this.add.text(8, 5, name, { fontFamily: "monospace", fontSize: "14px", color: enabled ? "#ffe2b7" : "#7a6450" });
    const subText = this.add.text(8, 22, sub, { fontFamily: "monospace", fontSize: "10px", color: "#a98a6a" });
    const costText = this.add.text(w - 8, 12, costLabel, { fontFamily: "monospace", fontSize: "14px", color: enabled ? "#ffe07a" : "#7a6450" }).setOrigin(1, 0);
    rowContainer.add([bg, nameText, subText, costText]);
    if (enabled) {
      bg.setInteractive({ useHandCursor: true });
      bg.on("pointerover", () => bg.setFillStyle(0x3b2516));
      bg.on("pointerout", () => bg.setFillStyle(0x2a1a11));
      bg.on("pointerup", onBuy);
    }
    return rowContainer;
  }

  // ─── Atualiza textos do HUD da aldeia ─────────────────────────────────────

  private updateHudTexts(): void {
    this.goldText.setText(`Ouro: ${this.economy.gold} ◎`);
    this.potionText.setText(`Poções: ${this.potions}/${MAX_POTIONS}`);
  }

  // ─── Entrar no dungeon ────────────────────────────────────────────────────

  private enterDungeon(): void {
    const modifiers = createRunModifiers();
    // Reaplica upgrades comprados na aldeia sobre os modifiers.
    const tmpUpgrade = new RunUpgradeSystem({ hp: BALANCE.player.maxHp, maxHp: BALANCE.player.maxHp, increaseMaxHp: () => {} } as never, modifiers);
    UPGRADE_CATALOG.forEach((def) => {
      for (let i = 0; i < this.upgrades.level(def.id as UpgradeId); i++) {
        tmpUpgrade.apply(def.id as UpgradeId);
      }
    });

    const layout = generatePhase1Layout();

    const state: DungeonRunState = {
      classId: this.classId,
      hp: BALANCE.player.maxHp,
      maxHp: BALANCE.player.maxHp,
      gold: this.economy.gold,
      potions: this.potions,
      clearedRooms: [],
      visitedRooms: [layout.startRoomId],
      layout,
      roomId: layout.startRoomId,
      fromDir: null,
      arsenalSnapshot: this.arsenal.snapshot(),
      upgradeLevels: tmpUpgrade.snapshotLevels(),
      modifiers,
    };

    this.cameras.main.fade(500, 0, 0, 0);
    this.time.delayedCall(500, () => {
      this.scene.start("Dungeon", state);
    });
  }
}
