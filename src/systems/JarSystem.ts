import Phaser from "phaser";
import { EV } from "../config/events";
import { Economy } from "./Economy";
import type { Player } from "../entities/Player";
import type { SkillSystem } from "./SkillSystem";

// Largura/altura da sala em pixels (espelha BALANCE.world).
const WALL = 70; // margem das paredes — jars não spawnam aqui

/**
 * Gerencia as jarras quebráveis de uma sala.
 *
 * Comportamento:
 * - Jarras são bodies estáticos; o player fisicamente bate nelas mas não as quebra só de tocar.
 * - Projéteis (sparks e fireballs) as quebram ao sobrevoar.
 * - Ataques melee as quebram via evento MELEE_USED (verificação por distância).
 * - Cada jarra dropa 2–8 de ouro aleatório.
 */
export class JarSystem {
  private jars: Phaser.Physics.Arcade.StaticGroup;

  constructor(
    private scene: Phaser.Scene,
    private economy: Economy,
    player: Player,
    skills: SkillSystem,
    worldWidth: number,
    worldHeight: number
  ) {
    this.jars = scene.physics.add.staticGroup();

    // Projéteis de magia e tiro atravessam e quebram jarras.
    scene.physics.add.overlap(skills.sparks, this.jars, (_spark, jarObj) => {
      this.breakJar(jarObj as Phaser.Physics.Arcade.Sprite);
    });
    scene.physics.add.overlap(skills.fireballs, this.jars, (_fb, jarObj) => {
      this.breakJar(jarObj as Phaser.Physics.Arcade.Sprite);
    });

    // Melee: verifica distância quando o golpe é desferido.
    // `player` é capturado via closure — acesso direto sem guardar como this.player.
    scene.events.on(EV.MELEE_USED, () => {
      const melee = this.getMeleeRange(skills);
      if (melee <= 0) return;
      const range = melee + 24; // margem extra para não precisar ser preciso
      this.jars.getChildren().forEach((obj) => {
        const jar = obj as Phaser.Physics.Arcade.Sprite;
        if (!jar.active) return;
        if (Phaser.Math.Distance.Between(player.x, player.y, jar.x, jar.y) <= range) {
          this.breakJar(jar);
        }
      });
    });

    // Guarda referências para o spawn saber os limites.
    this._worldW = worldWidth;
    this._worldH = worldHeight;
  }

  private _worldW: number;
  private _worldH: number;

  /** Spawna `count` jarras em posições aleatórias dentro da sala. */
  spawn(count: number): void {
    const W = this._worldW;
    const H = this._worldH;

    for (let i = 0; i < count; i++) {
      // Posição aleatória dentro dos limites (excluindo paredes e área central do spawn).
      const x = Phaser.Math.Between(WALL + 20, W - WALL - 20);
      const y = Phaser.Math.Between(WALL + 20, H - WALL - 20);

      // Evita spawnar muito perto do centro (onde o player pode aparecer).
      const cx = W / 2;
      const cy = H / 2;
      if (Math.hypot(x - cx, y - cy) < 120) {
        i--; // tenta outra posição
        continue;
      }

      const jar = this.jars.create(x, y, "jar") as Phaser.Physics.Arcade.Sprite;
      jar.setImmovable(true);
      jar.refreshBody();
    }
  }

  get group(): Phaser.Physics.Arcade.StaticGroup {
    return this.jars;
  }

  private breakJar(jar: Phaser.Physics.Arcade.Sprite): void {
    if (!jar.active) return;
    jar.disableBody(true, true);

    // Partículas de fragmento (4 retângulos voando).
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2;
      const frag = this.scene.add
        .rectangle(jar.x, jar.y, 4, 4, 0x8a5a34, 1)
        .setDepth(5);
      this.scene.tweens.add({
        targets: frag,
        x: jar.x + Math.cos(angle) * Phaser.Math.Between(18, 38),
        y: jar.y + Math.sin(angle) * Phaser.Math.Between(18, 38),
        alpha: 0,
        scaleX: 0.3,
        scaleY: 0.3,
        duration: 340,
        ease: "Cubic.easeOut",
        onComplete: () => frag.destroy(),
      });
    }

    // Flash de brilho.
    const flash = this.scene.add
      .circle(jar.x, jar.y, 14, 0xffd9a0, 0.6)
      .setDepth(6);
    this.scene.tweens.add({
      targets: flash,
      scale: 1.6,
      alpha: 0,
      duration: 180,
      ease: "Cubic.easeOut",
      onComplete: () => flash.destroy(),
    });

    // Ouro dropado.
    const gold = Phaser.Math.Between(2, 8);
    this.economy.add(gold);

    // Texto flutuante de gold.
    const txt = this.scene.add
      .text(jar.x, jar.y - 16, `+${gold} ◎`, {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#ffe07a",
        stroke: "#3a2010",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20);
    this.scene.tweens.add({
      targets: txt,
      y: txt.y - 22,
      alpha: 0,
      duration: 700,
      ease: "Cubic.easeOut",
      onComplete: () => txt.destroy(),
    });

    this.scene.events.emit(EV.JAR_BROKEN, jar.x, jar.y, gold);
  }

  /** Alcance melee atual do arsenal do player (0 se não tiver arma). */
  private getMeleeRange(skills: SkillSystem): number {
    // Acessa via propriedade pública exposta no SkillSystem.
    return skills.meleeRange ?? 0;
  }
}
