import Phaser from "phaser";
import { BALANCE } from "../../config/balance";

// Projétil do tiro (arma ranged equipada). Vive em pool; morre ao atingir alcance ou um inimigo.
// Stats (dano/velocidade/alcance/raio) vêm da arma equipada via SkillSystem.
// Sprite (não Image) para que `preUpdate` seja chamado pela update list da cena.
export class Spark extends Phaser.Physics.Arcade.Sprite {
  damage: number = BALANCE.basicAttack.damage;
  private startX = 0;
  private startY = 0;
  private maxRange: number = BALANCE.basicAttack.range;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, "spark");
    scene.add.existing(this);
    scene.physics.add.existing(this);
  }

  fire(
    x: number,
    y: number,
    angle: number,
    damage: number,
    speed: number = BALANCE.basicAttack.speed,
    range: number = BALANCE.basicAttack.range,
    radius: number = BALANCE.basicAttack.radius
  ): void {
    this.damage = damage;
    this.startX = x;
    this.startY = y;
    this.maxRange = range;
    this.enableBody(true, x, y, true, true);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setCircle(radius, 4 - radius, 4 - radius);
    this.setRotation(angle);
    this.scene.physics.velocityFromRotation(angle, speed, body.velocity);
  }

  kill(): void {
    this.disableBody(true, true);
  }

  preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (!this.active) return;
    if (Math.hypot(this.x - this.startX, this.y - this.startY) >= this.maxRange) {
      this.kill();
    }
  }
}
