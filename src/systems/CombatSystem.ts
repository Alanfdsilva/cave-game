import Phaser from "phaser";
import { Player } from "../entities/Player";
import { Enemy } from "../entities/Enemy";
import { Spark } from "../entities/projectiles/Spark";
import { Fireball } from "../entities/projectiles/Fireball";
import { SkillSystem } from "./SkillSystem";
import { Economy } from "./Economy";
import { EV } from "../config/events";
import { dist } from "../utils/math";

// Centraliza overlaps e contagem de kills. Dano de contato usa cooldown por inimigo
// (Enemy.lastContactAt) para evitar stunlock (ARCHITECTURE.md, decisão 3).
export class CombatSystem {
  kills = 0;

  constructor(
    private scene: Phaser.Scene,
    private player: Player,
    private enemies: Phaser.Physics.Arcade.Group,
    skills: SkillSystem,
    private economy: Economy,
    private onPlayerDeath: () => void
  ) {
    scene.physics.add.overlap(skills.sparks, this.enemies, this.handleSparkHit, undefined, this);
    scene.physics.add.overlap(skills.fireballs, this.enemies, this.handleFireballHit, undefined, this);
    scene.physics.add.overlap(this.player, this.enemies, this.handleContact, undefined, this);
    scene.events.on(EV.BOSS_SLAM, this.handleBossSlam, this);
    scene.events.on(EV.BOSS_GRAB, this.handleBossGrab, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(EV.BOSS_SLAM, this.handleBossSlam, this);
      scene.events.off(EV.BOSS_GRAB, this.handleBossGrab, this);
    });
  }

  // Ponto único de contagem de kills — chamado também pelo Rastro/melee via SkillSystem.
  // `gold` é creditado na carteira da run (0 quando a fonte não tem ref do inimigo).
  registerKill = (gold = 0): void => {
    this.kills++;
    this.economy.add(gold);
    this.scene.events.emit(EV.ENEMY_KILLED, this.kills);
  };

  private handleSparkHit: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (sparkObj, enemyObj) => {
    const spark = sparkObj as Spark;
    const enemy = enemyObj as Enemy;
    if (!spark.active || !enemy.active) return;
    spark.kill();
    if (enemy.takeDamage(spark.damage)) this.registerKill(enemy.goldValue);
  };

  private handleFireballHit: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (fbObj, enemyObj) => {
    const fb = fbObj as Fireball;
    const enemy = enemyObj as Enemy;
    if (!fb.active || !enemy.active) return;
    const x = fb.x;
    const y = fb.y;
    fb.explode();
    // Dano direto no alvo atingido.
    if (enemy.takeDamage(fb.directDamage)) this.registerKill(enemy.goldValue);
    // AoE nos demais dentro do raio.
    this.enemies.getChildren().forEach((obj) => {
      const e = obj as Enemy;
      if (!e.active || e === enemy) return;
      if (dist(x, y, e.x, e.y) <= fb.aoeRadius) {
        if (e.takeDamage(fb.aoeDamage)) this.registerKill(e.goldValue);
      }
    });
  };

  private handleContact: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback = (_playerObj, enemyObj) => {
    const enemy = enemyObj as Enemy;
    if (!enemy.active || enemy.kind === "boss" || this.player.hp <= 0) return;
    const now = this.scene.time.now;
    if (now - enemy.lastContactAt < enemy.contactCooldownMs) return;
    enemy.lastContactAt = now;

    const died = this.player.takeDamage(enemy.contactDamage);
    this.player.playHurtAnimation(enemy.contactDamage);
    this.scene.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);
    if (died) this.onPlayerDeath();
  };

  private handleBossSlam(x: number, y: number, radius: number, damage: number): void {
    if (this.player.hp <= 0 || dist(x, y, this.player.x, this.player.y) > radius) return;
    const died = this.player.takeDamage(damage);
    this.player.playHurtAnimation(damage);
    this.scene.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);
    if (died) this.onPlayerDeath();
  }

  private handleBossGrab(pullX: number, pullY: number, durationMs: number, damage: number): void {
    if (this.player.hp <= 0) return;
    this.player.pullTo(pullX, pullY, durationMs);
    const died = this.player.takeDamage(damage);
    this.player.playHurtAnimation(damage);
    this.scene.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);
    if (died) this.onPlayerDeath();
  }
}
