import Phaser from "phaser";

// Gera todas as texturas placeholder por código (ARCHITECTURE.md, decisão 7).
// Jogo 100% jogável antes de qualquer sprite. Arte estilo Kakele entra na Fase 4.
export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  preload(): void {
    this.load.spritesheet("player", "assets/sprites/player-sheet.png", { frameWidth: 32, frameHeight: 48 });
    this.load.spritesheet("soldier", "assets/sprites/soldier-sheet.png", { frameWidth: 32, frameHeight: 48 });
    this.load.image("weapon-arm-veteran", "assets/sprites/veteran-arm.png");
    this.load.image("npc-brom", "assets/sprites/village/brom.png");
    this.load.image("npc-lyra", "assets/sprites/village/lyra.png");
    this.load.image("npc-vann", "assets/sprites/village/vann.png");
    this.load.image("slime", "assets/sprites/slime.png");
    this.load.image("bat", "assets/sprites/bat.png");
    this.load.image("golem", "assets/sprites/golem.png");
    this.load.image("boss", "assets/sprites/ash-colossus.png");
    // Rig do Colosso: corpo + braços + pedra fatiados do render (tools/slice_colossus.py).
    this.load.image("colossus-body", "assets/sprites/colossus/colossus-body.png");
    this.load.image("colossus-arm-l", "assets/sprites/colossus/colossus-arm-l.png");
    this.load.image("colossus-arm-r", "assets/sprites/colossus/colossus-arm-r.png");
    this.load.image("colossus-rock", "assets/sprites/colossus/colossus-rock.png");
    this.load.json("colossus-rig", "assets/sprites/colossus/colossus-rig.json");
    this.load.image("ground", "assets/ground.png");
  }

  create(): void {
    this.makeCircleTexture("player", 32, 0xff8a3d, 0xffd9a0); // elemental de fogo
    this.makeCircleTexture("slime", 32, 0x7bbf5a, 0xcfe8b0);
    this.makeCircleTexture("bat", 32, 0x8a6fb0, 0xd8c8ef);
    this.makeCircleTexture("golem", 32, 0x9a7b54, 0xd8bf9a);
    this.makeCircleTexture("boss", 80, 0x34251f, 0xff6a2d);
    this.makeCircleTexture("spark", 8, 0xffe27a, 0xfff6c8);
    this.makeCircleTexture("fireball", 16, 0xff6a2d, 0xffd083);
    // NPCs da aldeia (círculos coloridos placeholder)
    this.makeWeaponTextures();
    this.makeFirePatchTexture();
    this.makeCraterTexture();
    this.makeGroundTexture();
    this.makeCaveFloorTexture();
    this.makeVillageFloorTexture();
    this.makeVillageGrassTexture();
    this.makeJarTexture();

    this.scene.start("CharacterSelect");
  }

  // Círculo preenchido com contorno escuro 1px (cara "Kakele" placeholder).
  private makeCircleTexture(key: string, size: number, fill: number, rim: number): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    const r = size / 2;
    g.fillStyle(0x000000, 1);
    g.fillCircle(r, r, r - 1); // contorno escuro
    g.fillStyle(fill, 1);
    g.fillCircle(r, r, r - 2);
    g.fillStyle(rim, 1);
    g.fillCircle(r - r * 0.28, r - r * 0.28, r * 0.32); // brilho
    g.generateTexture(key, size, size);
    g.destroy();
  }

  // Poça do Rastro Ardente (E): 24x24 laranja/vermelho com miolo claro.
  private makeFirePatchTexture(): void {
    const key = "firepatch";
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0xc23a16, 0.85);
    g.fillCircle(12, 12, 12);
    g.fillStyle(0xff6a2d, 0.9);
    g.fillCircle(12, 12, 8);
    g.fillStyle(0xffd083, 0.95);
    g.fillCircle(12, 12, 4);
    g.generateTexture(key, 24, 24);
    g.destroy();
  }

  private makeWeaponTextures(): void {
    this.makePistolTexture("weapon-pistol");
    this.makeRifleTexture("weapon-m4a4");
    this.makeShotgunTexture("weapon-shotgun");
    this.makeBladeTexture("weapon-knife", 14, 0xbfc8d4, 0x5a3921);
    this.makeBladeTexture("weapon-dagger", 12, 0xd8e0ea, 0x694126);
    this.makeBladeTexture("weapon-machete", 18, 0xbfd58a, 0x6a4527);
    this.makeAxeTexture("weapon-axe", 16, 0xd8d2c4, 0x6e4522);
    this.makeAxeTexture("weapon-axe2h", 20, 0xe5d8c6, 0x5e3a1d);
    this.makeWeaponArmTexture("weapon-arm");
    this.makeReloadMagTexture("weapon-mag");
    this.makeMuzzleFlashTexture("weapon-flash");
    this.makeGrenadeTexture("soldier-grenade");
  }

  private makePistolTexture(key: string): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x1a1718, 1);
    g.fillRect(1, 3, 10, 3);
    g.fillRect(8, 6, 3, 3);
    g.fillRect(3, 6, 2, 4);
    g.fillStyle(0x8c7460, 1);
    g.fillRect(3, 6, 2, 4);
    g.fillStyle(0x6f6f7a, 1);
    g.fillRect(10, 3, 3, 2);
    g.generateTexture(key, 14, 12);
    g.destroy();
  }

  private makeRifleTexture(key: string): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x1b1f1d, 1);
    g.fillRect(2, 4, 25, 4);
    g.fillRect(8, 2, 9, 2);
    g.fillRect(12, 8, 4, 6);
    g.fillRect(22, 7, 3, 4);
    g.fillStyle(0x687069, 1);
    g.fillRect(17, 5, 10, 2);
    g.fillRect(27, 5, 5, 1);
    g.fillStyle(0x756347, 1);
    g.fillRect(1, 5, 5, 3);
    g.generateTexture(key, 33, 15);
    g.destroy();
  }

  private makeShotgunTexture(key: string): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x191c1b, 1);
    g.fillRect(2, 4, 26, 4);
    g.fillRect(27, 5, 8, 2);
    g.fillStyle(0x714826, 1);
    g.fillRect(0, 4, 7, 5);
    g.fillRect(17, 8, 7, 3);
    g.fillStyle(0x777b74, 1);
    g.fillRect(22, 4, 12, 1);
    g.generateTexture(key, 36, 12);
    g.destroy();
  }

  private makeGrenadeTexture(key: string): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x172019, 1);
    g.fillCircle(5, 6, 5);
    g.fillStyle(0x66764b, 1);
    g.fillCircle(5, 5, 4);
    g.fillStyle(0xb5a567, 1);
    g.fillRect(3, 0, 4, 2);
    g.generateTexture(key, 10, 11);
    g.destroy();
  }

  private makeBladeTexture(key: string, length: number, blade: number, handle: number): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(blade, 1);
    g.fillRect(4, 2, length - 4, 2);
    g.fillTriangle(length, 1, length + 3, 3, length, 5);
    g.fillStyle(0x7a6a58, 1);
    g.fillRect(3, 1, 1, 4);
    g.fillStyle(handle, 1);
    g.fillRect(0, 1, 3, 4);
    g.generateTexture(key, length + 4, 8);
    g.destroy();
  }

  private makeAxeTexture(key: string, length: number, metal: number, wood: number): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(wood, 1);
    g.fillRect(1, 1, length, 2);
    g.fillRect(length - 2, 0, 2, 5);
    g.fillStyle(metal, 1);
    g.fillTriangle(length - 1, 0, length + 5, 1, length - 1, 3);
    g.fillTriangle(length - 1, 2, length + 4, 5, length - 1, 4);
    g.generateTexture(key, length + 6, 6);
    g.destroy();
  }

  private makeReloadMagTexture(key: string): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x2a2626, 1);
    g.fillRoundedRect(0, 0, 4, 9, 1);
    g.fillStyle(0x8a775e, 1);
    g.fillRect(0, 7, 4, 2);
    g.generateTexture(key, 4, 9);
    g.destroy();
  }

  private makeWeaponArmTexture(key: string): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x24130d, 1);
    g.fillRoundedRect(0, 0, 12, 5, 2);
    g.fillStyle(0xff6a22, 1);
    g.fillRoundedRect(1, 1, 10, 3, 1);
    g.fillStyle(0xffb13b, 0.9);
    g.fillRect(2, 1, 4, 1);
    g.generateTexture(key, 12, 5);
    g.destroy();
  }

  private makeMuzzleFlashTexture(key: string): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0xfff0b0, 1);
    g.fillTriangle(0, 4, 10, 0, 10, 8);
    g.fillStyle(0xff9340, 0.9);
    g.fillTriangle(2, 4, 8, 1, 8, 7);
    g.generateTexture(key, 10, 8);
    g.destroy();
  }

  // Cratera deixada no chão quando o Colosso aterrissa. Fica abaixo das entidades e some com fade.
  private makeCraterTexture(): void {
    const key = "crater";
    if (this.textures.exists(key)) return;
    const size = 96;
    const r = size / 2;
    const g = this.add.graphics();
    g.fillStyle(0x1a1109, 0.55);
    g.fillCircle(r, r, r - 2);
    g.fillStyle(0x271a0e, 0.7);
    g.fillCircle(r, r, r - 12);
    g.fillStyle(0x150d07, 0.85);
    g.fillCircle(r, r, r - 26);
    g.lineStyle(2, 0x0d0805, 0.8);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.2;
      g.beginPath();
      g.moveTo(r + Math.cos(a) * 8, r + Math.sin(a) * 8);
      g.lineTo(r + Math.cos(a) * (r - 4), r + Math.sin(a) * (r - 4));
      g.strokePath();
    }
    g.fillStyle(0x8a3318, 0.85);
    g.fillCircle(r, r, 7);
    g.fillStyle(0xff5a24, 0.7);
    g.fillCircle(r, r, 3);
    g.generateTexture(key, size, size);
    g.destroy();
  }

  private makeGroundTexture(): void {
    const key = "ground";
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x3a2a1a, 1);
    g.fillRect(0, 0, 32, 32);
    g.fillStyle(0x432f1d, 1);
    g.fillRect(0, 0, 16, 16);
    g.fillRect(16, 16, 16, 16);
    g.lineStyle(1, 0x2c2013, 0.6);
    g.strokeRect(0, 0, 32, 32);
    g.generateTexture(key, 32, 32);
    g.destroy();
  }

  // Piso da caverna: pedra escura com veios.
  private makeCaveFloorTexture(): void {
    const key = "cave-floor";
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x211f22, 1);
    g.fillRect(0, 0, 64, 64);

    // Placas irregulares, evitando o aspecto de tabuleiro.
    g.fillStyle(0x29272a, 0.75);
    g.fillEllipse(12, 15, 28, 18);
    g.fillEllipse(47, 9, 32, 15);
    g.fillEllipse(37, 43, 39, 25);
    g.fillStyle(0x19191c, 0.55);
    g.fillEllipse(4, 45, 25, 30);
    g.fillEllipse(61, 31, 24, 34);

    g.lineStyle(2, 0x121215, 0.62);
    g.beginPath();
    g.moveTo(0, 24);
    g.lineTo(12, 19);
    g.lineTo(22, 25);
    g.lineTo(31, 21);
    g.moveTo(42, 0);
    g.lineTo(39, 13);
    g.lineTo(47, 23);
    g.lineTo(43, 34);
    g.moveTo(18, 64);
    g.lineTo(22, 51);
    g.lineTo(15, 43);
    g.moveTo(64, 52);
    g.lineTo(52, 49);
    g.lineTo(45, 57);
    g.strokePath();

    g.fillStyle(0x3b3632, 0.45);
    g.fillCircle(8, 34, 2);
    g.fillCircle(29, 8, 1);
    g.fillCircle(54, 39, 2);
    g.fillCircle(33, 57, 1);
    g.fillStyle(0x51483c, 0.2);
    g.fillCircle(19, 31, 1);
    g.fillCircle(57, 15, 1);
    g.generateTexture(key, 64, 64);
    g.destroy();
  }

  // Piso da aldeia: paralelepípedo claro com rejunte.
  private makeVillageFloorTexture(): void {
    const key = "village-floor";
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x8a7a64, 1);
    g.fillRect(0, 0, 32, 32);
    g.fillStyle(0x9a8a72, 1);
    g.fillRect(1, 1, 14, 14);
    g.fillRect(17, 1, 14, 14);
    g.fillRect(1, 17, 14, 14);
    g.fillRect(17, 17, 14, 14);
    g.lineStyle(1, 0x6a5c4a, 0.9);
    g.strokeRect(0, 0, 32, 32);
    g.generateTexture(key, 32, 32);
    g.destroy();
  }

  private makeVillageGrassTexture(): void {
    const key = "village-grass";
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    g.fillStyle(0x52683f, 1);
    g.fillRect(0, 0, 32, 32);
    g.fillStyle(0x60764a, 0.9);
    g.fillRect(2, 5, 2, 3);
    g.fillRect(20, 22, 3, 2);
    g.fillRect(27, 8, 2, 4);
    g.fillStyle(0x405632, 0.85);
    g.fillRect(11, 14, 2, 4);
    g.fillRect(5, 27, 3, 2);
    g.fillRect(24, 3, 2, 2);
    g.fillStyle(0x8b965b, 0.45);
    g.fillRect(15, 5, 1, 2);
    g.fillRect(29, 27, 1, 2);
    g.generateTexture(key, 32, 32);
    g.destroy();
  }

  // Jarra de cerâmica (20×24 px) — quebrada por ataques, dropa ouro.
  private makeJarTexture(): void {
    const key = "jar";
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    // corpo
    g.fillStyle(0x8a5a34, 1);
    g.fillEllipse(10, 16, 18, 20);
    // boca
    g.fillStyle(0x6a4224, 1);
    g.fillRect(5, 4, 10, 5);
    // brilho
    g.fillStyle(0xb8804a, 0.7);
    g.fillEllipse(7, 12, 5, 7);
    // contorno
    g.lineStyle(1, 0x3a2210, 0.9);
    g.strokeEllipse(10, 16, 18, 20);
    g.strokeRect(5, 4, 10, 5);
    g.generateTexture(key, 20, 24);
    g.destroy();
  }
}
