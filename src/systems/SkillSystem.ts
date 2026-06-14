import Phaser from "phaser";
import { BALANCE, type ClassId } from "../config/balance";
import { Player } from "../entities/Player";
import { Spark } from "../entities/projectiles/Spark";
import { Fireball } from "../entities/projectiles/Fireball";
import { FireTrailPatch } from "../entities/projectiles/FireTrailPatch";
import { EV } from "../config/events";
import { aimAngle } from "../utils/math";
import { isCooldownReady, nextReadyAt } from "../utils/gameplay";
import type { RunModifiers } from "./RunUpgradeSystem";
import type { Arsenal } from "./Arsenal";
import { Enemy } from "../entities/Enemy";

// Skills: Q = Bola de Fogo, E = Rastro Ardente, Espaço = Dash (W fica livre p/ movimento WASD).
type SkillKey = "Q" | "E" | "SPACE";

// Input do ataque básico (mouse) + Q/E/Espaço. Cooldowns via timestamps (scene.time.now),
// nunca timers encadeados (ARCHITECTURE.md, decisão 2).
export class SkillSystem {
  readonly sparks: Phaser.Physics.Arcade.Group;
  readonly fireballs: Phaser.Physics.Arcade.Group;
  readonly firePatches: Phaser.Physics.Arcade.Group;

  private nextBasicAt = 0;
  private nextMeleeAt = 0;
  private currentMag = 0;
  private reloadUntil = 0;
  private reloadKey!: Phaser.Input.Keyboard.Key;
  private readyAt: Record<SkillKey, number> = { Q: 0, E: 0, SPACE: 0 };
  private keys: Record<SkillKey, Phaser.Input.Keyboard.Key>;
  private firingPaused = false;
  private reportKill: (gold?: number) => void = () => {};

  constructor(
    private scene: Phaser.Scene,
    private player: Player,
    private enemies: Phaser.Physics.Arcade.Group,
    private modifiers: RunModifiers,
    private arsenal: Arsenal,
    private classId: ClassId = "mage"
  ) {
    this.sparks = scene.physics.add.group({ classType: Spark, maxSize: 64, runChildUpdate: true });
    this.fireballs = scene.physics.add.group({ classType: Fireball, maxSize: 16, runChildUpdate: true });
    this.firePatches = scene.physics.add.group({
      classType: FireTrailPatch,
      maxSize: BALANCE.skills.fireTrail.maxPatches,
      runChildUpdate: true,
    });

    const kb = scene.input.keyboard!;
    this.keys = {
      Q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      E: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      SPACE: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
    };
    this.reloadKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.currentMag = arsenal.ranged().magSize;
  }

  // Quem contabiliza kills (CombatSystem) injeta aqui depois da construção.
  setKillReporter(fn: (gold?: number) => void): void {
    this.reportKill = fn;
  }

  setPaused(paused: boolean): void {
    this.firingPaused = paused;
  }

  emitInitialAmmo(): void {
    const w = this.arsenal.ranged();
    this.emitAmmo(w.magSize, false);
  }

  tick(time: number): void {
    if (this.firingPaused) return;
    this.handleBasic(time);
    this.handleMelee(time);

    if (Phaser.Input.Keyboard.JustDown(this.keys.Q)) {
      this.tryCast("Q", time, () => (this.classId === "rifleman" ? this.castGrenade() : this.castFireball()));
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
      this.tryCast("E", time, () => (this.classId === "rifleman" ? this.castShotgun() : this.castFireTrail()));
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) this.tryCast("SPACE", time, () => this.castDash());
  }

  private tryCast(key: SkillKey, time: number, cast: () => void): void {
    if (!isCooldownReady(time, this.readyAt[key])) return;
    const cdMap = {
      Q: this.classId === "rifleman" ? BALANCE.skills.grenade.cooldownMs : BALANCE.skills.fireball.cooldownMs,
      E: this.classId === "rifleman" ? BALANCE.skills.shotgun.cooldownMs : BALANCE.skills.fireTrail.cooldownMs,
      SPACE: BALANCE.skills.dash.cooldownMs,
    };
    const cooldown = cdMap[key] * this.modifiers.cooldown;
    this.readyAt[key] = nextReadyAt(time, cooldown);
    cast();
    this.scene.events.emit(EV.SKILL_USED, key, this.readyAt[key], cooldown);
  }

  // Botão esquerdo — tiro da arma ranged equipada (stats vindos do Arsenal).
  private handleBasic(time: number): void {
    const w = this.arsenal.ranged();

    // R manual inicia recarga se não está cheio e não está recarregando.
    if (Phaser.Input.Keyboard.JustDown(this.reloadKey) && time >= this.reloadUntil && this.currentMag < w.magSize) {
      this.startReload(time, w.magSize, w.reloadMs);
      return;
    }

    if (time < this.reloadUntil) return; // aguarda recarga em progresso

    const pointer = this.scene.input.activePointer;
    if (!pointer.leftButtonDown() || time < this.nextBasicAt) return;
    if (this.currentMag <= 0) return; // magazine vazio, recarga já foi iniciada ao último tiro

    const spark = this.sparks.get() as Spark | null;
    if (!spark) return;
    const angle = aimAngle(this.player.x, this.player.y, pointer.worldX, pointer.worldY);
    this.player.playShootAnimation(angle);
    spark.fire(this.player.x, this.player.y, angle, w.damage * this.modifiers.basicDamage, w.speed, w.range, w.radius);
    this.nextBasicAt = time + 1000 / (w.fireRate * this.modifiers.basicFireRate);
    this.currentMag--;
    this.emitAmmo(w.magSize, false);
    // ao esvaziar o magazine, inicia a recarga automaticamente
    if (this.currentMag === 0) this.startReload(time, w.magSize, w.reloadMs);
  }

  private startReload(time: number, magSize: number, reloadMs: number): void {
    this.reloadUntil = time + reloadMs;
    this.player.playReloadAnimation(reloadMs);
    this.emitAmmo(magSize, true);
    this.scene.time.delayedCall(reloadMs, () => {
      if (this.firingPaused) return;
      this.currentMag = magSize;
      this.emitAmmo(magSize, false);
    });
  }

  private emitAmmo(magSize: number, reloading: boolean): void {
    this.scene.events.emit(EV.AMMO_CHANGED, this.currentMag, magSize, reloading);
  }

  // Botão direito — golpe melee em cone na direção do cursor (arma melee equipada).
  private handleMelee(time: number): void {
    const pointer = this.scene.input.activePointer;
    if (!pointer.rightButtonDown() || time < this.nextMeleeAt) return;
    const w = this.arsenal.melee();
    if (!w) return; // sem arma melee equipada
    const cd = w.cooldownMs * this.modifiers.cooldown;
    this.nextMeleeAt = nextReadyAt(time, cd);
    const angle = aimAngle(this.player.x, this.player.y, pointer.worldX, pointer.worldY);
    this.player.playMeleeAnimation(angle);
    this.castMelee(angle, w.damage * this.modifiers.basicDamage, w.coneAngleDeg, w.range);
    this.scene.events.emit(EV.MELEE_USED, this.nextMeleeAt, cd);
  }

  // Acerta todos os inimigos dentro do arco (±cone/2) e alcance. Mesmo padrão da Rastro.
  private castMelee(angle: number, damage: number, coneAngleDeg: number, range: number): void {
    const half = Phaser.Math.DegToRad(coneAngleDeg) / 2;
    this.enemies.getChildren().forEach((obj) => {
      const e = obj as Enemy;
      if (!e.active) return;
      const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
      if (d > range + 12) return; // +raio aproximado do inimigo
      const toEnemy = Math.atan2(e.y - this.player.y, e.x - this.player.x);
      if (Math.abs(Phaser.Math.Angle.Wrap(toEnemy - angle)) > half) return;
      e.applyKnockback?.(toEnemy, 24);
      if (e.takeDamage(damage)) this.reportKill(e.goldValue);
    });
    this.spawnMeleeVfx(angle, coneAngleDeg, range);
  }

  // Arco de golpe na direção do cursor (slash).
  private spawnMeleeVfx(angle: number, coneAngleDeg: number, range: number): void {
    const half = Phaser.Math.DegToRad(coneAngleDeg) / 2;
    const arc = this.scene.add.graphics().setDepth(3);
    arc.fillStyle(0xfff0c0, 0.28);
    arc.slice(this.player.x, this.player.y, range, angle - half, angle + half, false);
    arc.fillPath();
    arc.lineStyle(2, 0xffffff, 0.7);
    arc.beginPath();
    arc.arc(this.player.x, this.player.y, range, angle - half, angle + half, false);
    arc.strokePath();
    this.scene.tweens.add({
      targets: arc,
      alpha: 0,
      duration: 180,
      ease: "Cubic.easeOut",
      onComplete: () => arc.destroy(),
    });
  }

  private castFireball(): void {
    const fb = this.fireballs.get() as Fireball | null;
    if (!fb) return;
    const pointer = this.scene.input.activePointer;
    const angle = aimAngle(this.player.x, this.player.y, pointer.worldX, pointer.worldY);
    this.player.playCastAnimation("Q", angle);
    fb.fire(this.player.x, this.player.y, angle, this.modifiers.fireballDamage);
  }

  private castGrenade(): void {
    const cfg = BALANCE.skills.grenade;
    const pointer = this.scene.input.activePointer;
    const angle = aimAngle(this.player.x, this.player.y, pointer.worldX, pointer.worldY);
    const distance = Math.min(
      cfg.maxRange,
      Phaser.Math.Distance.Between(this.player.x, this.player.y, pointer.worldX, pointer.worldY)
    );
    const targetX = Phaser.Math.Clamp(this.player.x + Math.cos(angle) * distance, 20, BALANCE.world.width - 20);
    const targetY = Phaser.Math.Clamp(this.player.y + Math.sin(angle) * distance, 20, BALANCE.world.height - 20);
    const startX = this.player.x + Math.cos(angle) * 20;
    const startY = this.player.y + Math.sin(angle) * 20;

    this.player.playShootAnimation(angle);
    const marker = this.scene.add
      .circle(targetX, targetY, cfg.aoeRadius, 0x879657, 0.08)
      .setStrokeStyle(2, 0xc7d887, 0.8)
      .setDepth(1);
    const grenade = this.scene.add.image(startX, startY, "soldier-grenade").setDepth(8).setScale(1.3);
    const controlX = (startX + targetX) / 2;
    const controlY = Math.min(startY, targetY) - Math.min(130, distance * 0.35);
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: cfg.flightMs,
      ease: "Sine.easeInOut",
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 0;
        const inv = 1 - t;
        grenade.setPosition(
          inv * inv * startX + 2 * inv * t * controlX + t * t * targetX,
          inv * inv * startY + 2 * inv * t * controlY + t * t * targetY
        );
        grenade.setRotation(t * Math.PI * 4);
        marker.setAlpha(0.08 + t * 0.18);
      },
      onComplete: () => {
        grenade.destroy();
        marker.destroy();
        this.explodeGrenade(targetX, targetY, cfg.damage * this.modifiers.fireballDamage, cfg.aoeRadius);
      },
    });
  }

  private explodeGrenade(x: number, y: number, damage: number, radius: number): void {
    this.enemies.getChildren().forEach((obj) => {
      const enemy = obj as Enemy;
      if (!enemy.active || Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y) > radius + 12) return;
      const angle = Math.atan2(enemy.y - y, enemy.x - x);
      enemy.applyKnockback?.(angle, 34);
      if (enemy.takeDamage(damage)) this.reportKill(enemy.goldValue);
    });

    const blast = this.scene.add
      .circle(x, y, radius, 0xf0b34f, 0.58)
      .setStrokeStyle(4, 0xffe5a0, 0.9)
      .setScale(0.18)
      .setDepth(10);
    this.scene.cameras.main.shake(100, 0.003);
    this.scene.tweens.add({
      targets: blast,
      scale: 1,
      alpha: 0,
      duration: 260,
      ease: "Cubic.easeOut",
      onComplete: () => blast.destroy(),
    });
  }

  private castShotgun(): void {
    const cfg = BALANCE.skills.shotgun;
    const pointer = this.scene.input.activePointer;
    const angle = aimAngle(this.player.x, this.player.y, pointer.worldX, pointer.worldY);
    this.player.playShotgunAnimation(angle);
    this.player.recoil(angle, cfg.recoilDistance, cfg.recoilDurationMs);

    const half = Phaser.Math.DegToRad(cfg.coneAngleDeg) / 2;
    this.enemies.getChildren().forEach((obj) => {
      const enemy = obj as Enemy;
      if (!enemy.active) return;
      const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y);
      if (distance > cfg.range + 12) return;
      const toEnemy = Math.atan2(enemy.y - this.player.y, enemy.x - this.player.x);
      if (Math.abs(Phaser.Math.Angle.Wrap(toEnemy - angle)) > half) return;
      enemy.applyKnockback?.(toEnemy, cfg.knockback);
      if (enemy.takeDamage(cfg.damage * this.modifiers.basicDamage)) this.reportKill(enemy.goldValue);
    });
    this.spawnShotgunVfx(angle, half, cfg.range);
  }

  private spawnShotgunVfx(angle: number, half: number, range: number): void {
    const cone = this.scene.add.graphics().setDepth(7);
    cone.fillStyle(0xffd58a, 0.3);
    cone.slice(this.player.x, this.player.y, range, angle - half, angle + half, false);
    cone.fillPath();
    cone.lineStyle(2, 0xfff1c7, 0.8);
    for (let i = -2; i <= 2; i++) {
      const pelletAngle = angle + (i / 2) * half * 0.72;
      cone.lineBetween(
        this.player.x + Math.cos(pelletAngle) * 18,
        this.player.y + Math.sin(pelletAngle) * 18,
        this.player.x + Math.cos(pelletAngle) * range,
        this.player.y + Math.sin(pelletAngle) * range
      );
    }
    this.scene.cameras.main.shake(85, 0.0025);
    this.scene.tweens.add({
      targets: cone,
      alpha: 0,
      duration: 160,
      onComplete: () => cone.destroy(),
    });
  }

  // Espaço — Dash: impulso na direção do movimento (WASD); se parado, na direção do cursor.
  private castDash(): void {
    let dir = this.player.inputDirection();
    if (dir.x === 0 && dir.y === 0) {
      const p = this.scene.input.activePointer;
      const ang = aimAngle(this.player.x, this.player.y, p.worldX, p.worldY);
      dir = { x: Math.cos(ang), y: Math.sin(ang) };
    }
    const angle = Math.atan2(dir.y, dir.x);
    this.player.dash(angle);
    this.player.playCastAnimation("SPACE", angle);
    this.spawnDashVfx();
  }

  // Rastro curto de fade na posição de origem do dash.
  private spawnDashVfx(): void {
    const ghost = this.scene.add
      .image(this.player.x, this.player.y, this.player.getSpriteKey(), this.player.frame.name)
      .setScale(BALANCE.player.visualScale)
      .setAlpha(0.5)
      .setDepth(-1);
    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      duration: 220,
      ease: "Cubic.easeOut",
      onComplete: () => ghost.destroy(),
    });
  }

  // E — Rastro Ardente: +velocidade por 3s, dropando poças a cada dropIntervalMs.
  private castFireTrail(): void {
    const cfg = BALANCE.skills.fireTrail;
    const pointer = this.scene.input.activePointer;
    const angle = aimAngle(this.player.x, this.player.y, pointer.worldX, pointer.worldY);
    this.player.playCastAnimation("E", angle);
    this.player.speedBonus = cfg.speedBonus;

    const dropEvent = this.scene.time.addEvent({
      delay: cfg.dropIntervalMs,
      repeat: Math.floor(cfg.durationMs / cfg.dropIntervalMs) - 1,
      callback: () => {
        const patch = this.firePatches.get() as FireTrailPatch | null;
        if (patch) {
          patch.drop(
            this.player.x,
            this.player.y,
            this.enemies,
            this.reportKill,
            this.modifiers.trailDamage
          );
        }
      },
    });

    this.scene.time.delayedCall(cfg.durationMs, () => {
      this.player.speedBonus = 0;
      dropEvent.remove(false);
    });
  }

  // Estado para o HUD (cooldowns).
  getReadyAt(): Record<SkillKey, number> {
    return this.readyAt;
  }

  /** Alcance atual do ataque melee (0 se sem arma). Usado pelo JarSystem. */
  get meleeRange(): number {
    return this.arsenal.melee()?.range ?? 0;
  }
}
