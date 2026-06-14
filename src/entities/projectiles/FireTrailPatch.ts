import Phaser from "phaser";
import { BALANCE } from "../../config/balance";
import { Enemy } from "../Enemy";

// E — Rastro Ardente. Poça de fogo deixada pelo player; dá tick de dano a quem pisa.
// Faz a checagem de overlap manual (distância) no próprio tick — não depende de física.
export class FireTrailPatch extends Phaser.Physics.Arcade.Sprite {
  private enemies!: Phaser.Physics.Arcade.Group;
  private reportKill!: (gold?: number) => void;
  private expiresAt = 0;
  private nextTickAt = 0;
  private damageMultiplier = 1;
  private flicker?: Phaser.Tweens.Tween;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, "firepatch");
    scene.add.existing(this);
    scene.physics.add.existing(this);
  }

  drop(
    x: number,
    y: number,
    enemies: Phaser.Physics.Arcade.Group,
    reportKill: (gold?: number) => void,
    damageMultiplier: number
  ): void {
    this.enemies = enemies;
    this.reportKill = reportKill;
    this.damageMultiplier = damageMultiplier;
    const now = this.scene.time.now;
    this.expiresAt = now + BALANCE.skills.fireTrail.patchDurationMs;
    this.nextTickAt = now + BALANCE.skills.fireTrail.patchTickMs;
    this.enableBody(true, x, y, true, true);
    this.setDepth(-5).setAlpha(0.9);
    this.flicker = this.scene.tweens.add({ targets: this, alpha: 0.55, duration: 120, yoyo: true, repeat: -1 });
  }

  kill(): void {
    this.flicker?.remove();
    this.flicker = undefined;
    this.disableBody(true, true);
  }

  preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (!this.active) return;
    if (time >= this.expiresAt) {
      this.kill();
      return;
    }
    if (time < this.nextTickAt) return;
    this.nextTickAt = time + BALANCE.skills.fireTrail.patchTickMs;

    const dmg =
      BALANCE.skills.fireTrail.tickDamage *
      this.damageMultiplier *
      (BALANCE.skills.fireTrail.patchTickMs / 1000);
    const half = BALANCE.skills.fireTrail.patchSize / 2;
    this.enemies.getChildren().forEach((obj) => {
      const e = obj as Enemy;
      if (!e.active) return;
      if (Math.abs(e.x - this.x) <= half + 8 && Math.abs(e.y - this.y) <= half + 8) {
        if (e.takeDamage(dmg)) this.reportKill(e.goldValue);
      }
    });
  }
}
