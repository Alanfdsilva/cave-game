import Phaser from "phaser";
import { BALANCE } from "../../config/balance";

// Q — Bola de Fogo. Projétil grande na direção do cursor; explode no primeiro hit.
// O dano direto + AoE é resolvido pelo CombatSystem; aqui só viaja e morre no alcance.
export class Fireball extends Phaser.Physics.Arcade.Sprite {
  directDamage: number = BALANCE.skills.fireball.directDamage;
  aoeDamage: number = BALANCE.skills.fireball.aoeDamage;
  readonly aoeRadius = BALANCE.skills.fireball.aoeRadius;

  private startX = 0;
  private startY = 0;
  private trail?: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, "fireball");
    scene.add.existing(this);
    scene.physics.add.existing(this);
  }

  fire(x: number, y: number, angle: number, damageMultiplier: number): void {
    this.directDamage = BALANCE.skills.fireball.directDamage * damageMultiplier;
    this.aoeDamage = BALANCE.skills.fireball.aoeDamage * damageMultiplier;
    this.startX = x;
    this.startY = y;
    this.enableBody(true, x, y, true, true);
    this.setRotation(angle);
    const r = BALANCE.skills.fireball.radius;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setCircle(r, 8 - r, 8 - r);
    this.scene.physics.velocityFromRotation(angle, BALANCE.skills.fireball.speed, body.velocity);

    // VFX: trail de partículas laranja seguindo o projétil.
    this.trail = this.scene.add.particles(0, 0, "spark", {
      follow: this,
      speed: 10,
      lifespan: 220,
      scale: { start: 0.7, end: 0 },
      alpha: { start: 0.8, end: 0 },
      frequency: 20,
      tint: 0xffa83d,
    });
    this.trail.setDepth(-3);
  }

  // Explosão suave no ponto de impacto antes de morrer.
  explode(): void {
    const x = this.x;
    const y = this.y;
    this.kill();
    const ring = this.scene.add.circle(x, y, 6, 0xffb05a, 0.5).setDepth(-2);
    this.scene.tweens.add({
      targets: ring,
      scale: this.aoeRadius / 6,
      alpha: 0,
      duration: 260,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
  }

  kill(): void {
    this.trail?.destroy();
    this.trail = undefined;
    this.disableBody(true, true);
  }

  preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (!this.active) return;
    if (Math.hypot(this.x - this.startX, this.y - this.startY) >= BALANCE.skills.fireball.range) {
      this.kill();
    }
  }
}
