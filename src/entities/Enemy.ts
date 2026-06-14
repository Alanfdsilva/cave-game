import Phaser from "phaser";
import {
  BALANCE,
  bossAttackForDistance,
  bossPhaseForHealth,
  bossPhaseTuning,
  EnemyKind,
  goldForEnemy,
  shouldBossGrabAfterJump,
  type BossPhase,
} from "../config/balance";
import type { Player } from "./Player";
import { effectiveKnockbackDistance } from "../utils/gameplay";
import { EV } from "../config/events";

// Duração do empurrão (capacidade genérica; nenhuma skill do MVP atual usa, fica p/ futuras).
const KNOCKBACK_DURATION_MS = 150;
type BossState =
  | "chase"
  | "spinWindup"
  | "jumpWindup"
  | "jumping"
  | "grabWindup"
  | "recover"
  | "throwWindup";

// Tamanho do Colosso na tela (corpo ~115px de altura). Ajuste fino do rig.
const RIG_SCALE = 0.62;

// Geometria do rig, fatiada do render por tools/slice_colossus.py (colossus-rig.json).
interface ArmGeo {
  tex: string;
  w: number;
  h: number;
  originX: number; // pivô do ombro (fração), eixo de rotação do braço
  originY: number;
  shoulderX: number; // posição do ombro relativa ao centro do corpo (px da arte fatiada)
  shoulderY: number;
}
interface RigGeo {
  scale: number;
  body: { tex: string; w: number; h: number };
  armL: ArmGeo;
  armR: ArmGeo;
  rock: { tex: string; w: number; h: number };
}
// Estado animável do rig (tweenado pelos ataques; lido por layoutBossRig todo frame).
interface RigState {
  armL: number; // rotação (rad)
  armR: number;
  armLdx: number; // deslocamento da mão (grab estica)
  armLdy: number;
  armRdx: number;
  armRdy: number;
  sx: number; // squash & stretch do corpo inteiro
  sy: number;
  rockHeld: number; // 1 = pedra na mão direita
}

// Classe única para todos os inimigos; o comportamento varia por `kind`.
// Pooling via Phaser.GameObjects.Group (get/killAndHide) — nunca new/destroy por frame.
export class Enemy extends Phaser.Physics.Arcade.Sprite {
  kind: EnemyKind = "slime";
  hp = 0;
  maxHp = 0;
  contactDamage = 0;
  contactCooldownMs = 1000;
  knockbackResist = 0;
  goldValue = 0; // ouro creditado ao matar ESTE inimigo
  lastContactAt = 0; // timestamp do último dano de contato aplicado a ESTE inimigo

  private target!: Player;
  private wobble = 0; // fase do zigue-zague do morcego
  private knockbackUntil = 0;
  private baseScale = 1;
  private hitUntil = 0;
  private healthBar?: Phaser.GameObjects.Graphics;
  private healthBarHideAt = 0;
  private bossState: BossState = "chase";
  private bossStateUntil = 0;
  private nextBossAttackAt = 0;
  private nextBossJumpAt = 0;
  private nextBossGrabAt = 0;
  private bossPhase: BossPhase = 1;
  private bossTargetX = 0;
  private bossTargetY = 0;
  private bossJumpStartX = 0;
  private bossJumpStartY = 0;
  private bossJumpStartedAt = 0;
  private bossJumpDurationMs = 1;
  private bossDamageMultiplier = 1;
  private bossTelegraph?: Phaser.GameObjects.Shape;
  private bossGrabAngle = 0;
  private bossRock?: Phaser.GameObjects.Image;
  private bossRockMarker?: Phaser.GameObjects.Arc;
  private bossRockStartedAt = 0;
  private bossRockLandsAt = 0;
  private bossRockStartX = 0;
  private bossRockStartY = 0;
  private bossRockTargetX = 0;
  private bossRockTargetY = 0;
  private bossRockFlightMs = 1;
  private bossRockImpactRadius = 1;
  private rigGeo?: RigGeo;
  private armL?: Phaser.GameObjects.Image;
  private armR?: Phaser.GameObjects.Image;
  private heldRock?: Phaser.GameObjects.Image;
  private bossShadow?: Phaser.GameObjects.Ellipse;
  private grabArm: "L" | "R" = "R";
  private rig: RigState = {
    armL: 0,
    armR: 0,
    armLdx: 0,
    armLdy: 0,
    armRdx: 0,
    armRdy: 0,
    sx: 1,
    sy: 1,
    rockHeld: 0,
  };

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, "slime");
    scene.add.existing(this);
    scene.physics.add.existing(this);
  }

  // Configura stats ao ser tirado do pool. hpMul/dmgMul vêm do scaling procedural.
  spawn(kind: EnemyKind, x: number, y: number, target: Player, hpMul: number, dmgMul: number): void {
    const cfg = BALANCE.enemies[kind];
    this.kind = kind;
    this.target = target;
    this.maxHp = Math.round(cfg.hp * hpMul);
    this.hp = this.maxHp;
    this.contactDamage = cfg.contactDamage * dmgMul;
    this.contactCooldownMs = cfg.contactCooldownMs;
    this.knockbackResist = "knockbackResist" in cfg ? cfg.knockbackResist : 0;
    this.goldValue = goldForEnemy(kind);
    this.lastContactAt = 0;
    this.wobble = Phaser.Math.FloatBetween(0, Math.PI * 2);
    this.knockbackUntil = 0;
    this.clearBossTelegraph();
    this.clearBossRock();
    this.clearBossRig();
    this.bossState = "chase";
    this.nextBossAttackAt = this.scene.time.now + 1800;
    this.nextBossJumpAt = 0;
    this.nextBossGrabAt = 0;
    this.bossPhase = 1;
    this.bossDamageMultiplier = dmgMul;

    const isBoss = kind === "boss";
    this.setTexture(isBoss ? "colossus-body" : kind);
    this.setRotation(0);
    this.setOrigin(0.5, 0.5);
    this.clearTint();
    this.baseScale = isBoss ? 1 : kind === "golem" ? 1.25 : kind === "bat" ? 1.08 : 1;
    this.hitUntil = 0;
    this.healthBar?.destroy();
    this.healthBar = undefined;
    this.setScale(this.baseScale);
    this.enableBody(true, x, y, true, true);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    body.setAcceleration(0, 0);
    body.setDrag(0, 0);
    body.setMaxVelocity(100000);
    if (isBoss) {
      // hitbox proporcional ao tronco do rig (gameplay continua justo num boss maior)
      const r = Math.round(this.width * 0.3);
      body.setCircle(r, this.width / 2 - r, this.height / 2 - r);
      this.rigGeo = this.scene.cache.json.get("colossus-rig") as RigGeo;
      this.resetRig();
      this.buildBossArms();
      this.layoutBossRig();
      this.scene.events.emit(EV.BOSS_SPAWNED, BALANCE.enemies.boss.name, this.hp, this.maxHp);
    } else {
      body.setCircle(cfg.radius, this.width / 2 - cfg.radius, this.height / 2 - cfg.radius);
    }
  }

  private resetRig(): void {
    this.scene.tweens.killTweensOf(this.rig);
    Object.assign(this.rig, { armL: 0, armR: 0, armLdx: 0, armLdy: 0, armRdx: 0, armRdy: 0, sx: 1, sy: 1, rockHeld: 0 });
  }

  private buildBossArms(): void {
    const g = this.rigGeo;
    if (!g) return;
    if (!this.armL) this.armL = this.scene.add.image(this.x, this.y, g.armL.tex);
    else this.armL.setTexture(g.armL.tex).setActive(true).setVisible(true);
    if (!this.armR) this.armR = this.scene.add.image(this.x, this.y, g.armR.tex);
    else this.armR.setTexture(g.armR.tex).setActive(true).setVisible(true);
    this.armL.setOrigin(g.armL.originX, g.armL.originY).setDepth(1).clearTint();
    this.armR.setOrigin(g.armR.originX, g.armR.originY).setDepth(1).clearTint();
  }

  // Retorna true se morreu agora.
  takeDamage(amount: number): boolean {
    if (!this.active) return false;
    this.hp -= amount;
    this.hitUntil = this.scene.time.now + 130;
    this.scene.events.emit(EV.ENEMY_HIT, amount);
    // flash branco rápido de feedback (corpo + braços do rig)
    this.setTintFill(0xffffff);
    this.armL?.setTintFill(0xffffff);
    this.armR?.setTintFill(0xffffff);
    this.scene.time.delayedCall(60, () => this.active && this.clearRigTint());
    this.spawnHitVfx(amount);
    if (this.kind === "boss") {
      const nextPhase = bossPhaseForHealth(this.hp, this.maxHp);
      if (nextPhase !== this.bossPhase) {
        this.bossPhase = nextPhase;
        this.scene.events.emit(EV.BOSS_PHASE_CHANGED, nextPhase);
        const tint = nextPhase === 2 ? 0xffb05a : 0xff5a24;
        this.setTint(tint);
        this.armL?.setTint(tint);
        this.armR?.setTint(tint);
        this.scene.time.delayedCall(180, () => this.active && this.clearRigTint());
      }
      this.scene.events.emit(EV.BOSS_HP_CHANGED, Math.max(0, this.hp), this.maxHp);
    } else {
      this.spawnHealthBar();
    }
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    return false;
  }

  // `distancePx` é a distância desejada do empurrão (SKILLS.md). Converte em velocidade
  // para a duração do knockback. Golem resiste (recebe só 1 - knockbackResist).
  applyKnockback(angle: number, distancePx: number): void {
    const dist = effectiveKnockbackDistance(distancePx, this.knockbackResist);
    if (dist <= 0) return;
    const durMs = KNOCKBACK_DURATION_MS;
    const speed = dist / (durMs / 1000);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAcceleration(0, 0);
    body.setMaxVelocity(100000); // evita o clamp do golem durante o empurrão
    body.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    this.knockbackUntil = this.scene.time.now + durMs;
  }

  die(): void {
    const defeatedBoss = this.kind === "boss";
    this.clearBossTelegraph();
    this.clearBossRock();
    this.clearBossRig();
    this.healthBar?.destroy();
    this.healthBar = undefined;
    this.spawnDeathVfx();
    this.clearTint();
    this.setRotation(0);
    this.disableBody(true, true);
    if (defeatedBoss) this.scene.events.emit(EV.BOSS_DEFEATED);
  }

  private clearRigTint(): void {
    this.clearTint();
    this.armL?.clearTint();
    this.armR?.clearTint();
  }

  // Destrói braços, sombra e pedra na mão (troca de pool / morte do boss).
  private clearBossRig(): void {
    this.scene.tweens.killTweensOf(this.rig);
    this.armL?.destroy();
    this.armL = undefined;
    this.armR?.destroy();
    this.armR = undefined;
    this.heldRock?.destroy();
    this.heldRock = undefined;
    this.bossShadow?.destroy();
    this.bossShadow = undefined;
  }

  // Posiciona corpo + braços (+ pedra na mão) a partir do estado do rig. Chamado todo frame p/ o boss.
  private layoutBossRig(): void {
    const g = this.rigGeo;
    if (!g || !this.armL || !this.armR) return;
    const sx = RIG_SCALE * this.rig.sx;
    const sy = RIG_SCALE * this.rig.sy;
    this.setScale(sx, sy);
    this.placeArm(this.armL, g.armL, this.rig.armL, this.rig.armLdx, this.rig.armLdy, sx, sy);
    this.placeArm(this.armR, g.armR, this.rig.armR, this.rig.armRdx, this.rig.armRdy, sx, sy);
    if (this.heldRock) {
      const fist = this.armPoint(g.armR, 0.5, 0.9, this.rig.armR, this.rig.armRdx, this.rig.armRdy, sx, sy);
      this.heldRock.setPosition(fist.x, fist.y).setScale(sx, sy).setVisible(this.visible);
    }
  }

  private placeArm(
    img: Phaser.GameObjects.Image,
    info: ArmGeo,
    rot: number,
    dx: number,
    dy: number,
    sx: number,
    sy: number
  ): void {
    img.setScale(sx, sy).setRotation(rot).setVisible(this.visible);
    img.setPosition(this.x + info.shoulderX * sx + dx, this.y + info.shoulderY * sy + dy);
  }

  // Posição de mundo de um ponto (fração) dentro da imagem do braço, com a rotação em torno do ombro.
  private armPoint(
    info: ArmGeo,
    fx: number,
    fy: number,
    rot: number,
    dx: number,
    dy: number,
    sx: number,
    sy: number
  ): { x: number; y: number } {
    const ox = this.x + info.shoulderX * sx + dx;
    const oy = this.y + info.shoulderY * sy + dy;
    const lx = (fx - info.originX) * info.w * sx;
    const ly = (fy - info.originY) * info.h * sy;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    return { x: ox + lx * c - ly * s, y: oy + lx * s + ly * c };
  }

  private spawnHitVfx(amount: number): void {
    const fleck = this.scene.add.image(this.x, this.y, "spark").setDepth(2).setScale(0.65);
    this.scene.tweens.add({
      targets: fleck,
      x: fleck.x + Phaser.Math.Between(-8, 8),
      y: fleck.y - Phaser.Math.Between(5, 12),
      alpha: 0,
      scale: 0,
      duration: 140,
      onComplete: () => fleck.destroy(),
    });

    const text = this.scene.add
      .text(this.x + Phaser.Math.Between(-5, 5), this.y - 20, `${Math.max(1, Math.round(amount))}`, {
        fontFamily: "monospace",
        fontSize: amount >= 20 ? "15px" : "12px",
        color: amount >= 20 ? "#fff0a6" : "#ffd17a",
        stroke: "#3b1708",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20);
    this.scene.tweens.add({
      targets: text,
      y: text.y - 20,
      alpha: 0,
      scale: amount >= 20 ? 1.2 : 1,
      duration: 480,
      ease: "Cubic.easeOut",
      onComplete: () => text.destroy(),
    });

    const ring = this.scene.add.circle(this.x, this.y, 6, 0xffc45c, 0.25).setStrokeStyle(1, 0xffefb0, 0.9).setDepth(1);
    this.scene.tweens.add({
      targets: ring,
      scale: 2.2,
      alpha: 0,
      duration: 150,
      onComplete: () => ring.destroy(),
    });
  }

  private spawnHealthBar(): void {
    const pct = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);
    if (!this.healthBar) this.healthBar = this.scene.add.graphics().setDepth(15);
    this.healthBar.clear().setAlpha(1).setPosition(this.x, this.y - 25);
    this.healthBar.fillStyle(0x160c08, 0.9);
    this.healthBar.fillRect(-16, -1, 32, 5);
    this.healthBar.fillStyle(pct > 0.5 ? 0x79c95b : pct > 0.25 ? 0xe0a13b : 0xd94a3d, 1);
    this.healthBar.fillRect(-15, 0, 30 * pct, 3);
    this.healthBarHideAt = this.scene.time.now + 850;
  }

  private spawnDeathVfx(): void {
    const burst = this.scene.add.particles(this.x, this.y, "spark", {
      speed: { min: 35, max: 90 },
      angle: { min: 0, max: 360 },
      lifespan: 360,
      scale: { start: 0.7, end: 0 },
      alpha: { start: 0.85, end: 0 },
      tint:
        this.kind === "slime"
          ? 0x9bd36d
          : this.kind === "bat"
            ? 0xb99ade
            : this.kind === "golem"
              ? 0xc49a68
              : 0xff6a2d,
      emitting: false,
    });
    burst.setDepth(2);
    burst.explode(this.kind === "boss" ? 28 : this.kind === "golem" ? 12 : 7);
    this.scene.time.delayedCall(420, () => burst.destroy());
  }

  // Steering por tipo. Sem pathfinding (arena aberta).
  preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (!this.active || !this.target?.active) return;
    if (this.healthBar) {
      this.healthBar.setPosition(this.x, this.y - 25);
      if (time >= this.healthBarHideAt) {
        this.healthBar.destroy();
        this.healthBar = undefined;
      }
    }
    if (this.kind !== "boss") {
      if (time < this.hitUntil) {
        const pulse = Math.sin((this.hitUntil - time) * 0.1);
        this.setScale(this.baseScale * (1.12 + pulse * 0.06), this.baseScale * 0.88);
      } else {
        this.setScale(this.baseScale);
      }
    }
    if (time < this.knockbackUntil) {
      if (this.kind === "boss") this.layoutBossRig(); // braços acompanham o corpo no empurrão
      return;
    }

    const cfg = BALANCE.enemies[this.kind];
    const dx = this.target.x - this.x;
    const dy = this.target.y - this.y;
    const angle = Math.atan2(dy, dx);
    const body = this.body as Phaser.Physics.Arcade.Body;

    if (this.kind === "boss") {
      this.updateBossRock(time);
      this.updateBoss(time, angle, Math.hypot(dx, dy), body);
      this.layoutBossRig();
      return;
    }

    switch (this.kind) {
      case "bat": {
        // seek + componente perpendicular senoidal (zigue-zague)
        this.wobble += (delta / 1000) * 8;
        const perp = angle + Math.PI / 2;
        const sway = Math.sin(this.wobble) * cfg.speed * 0.6;
        body.setVelocity(
          Math.cos(angle) * cfg.speed + Math.cos(perp) * sway,
          Math.sin(angle) * cfg.speed + Math.sin(perp) * sway
        );
        break;
      }
      case "golem": {
        // aceleração lenta em direção ao player (tanque pesado)
        const accel = cfg.speed * 4;
        body.setAcceleration(Math.cos(angle) * accel, Math.sin(angle) * accel);
        body.setMaxVelocity(cfg.speed);
        break;
      }
      default: {
        // slime: seek direto
        body.setVelocity(Math.cos(angle) * cfg.speed, Math.sin(angle) * cfg.speed);
        break;
      }
    }
  }

  private updateBoss(
    time: number,
    targetAngle: number,
    targetDistance: number,
    body: Phaser.Physics.Arcade.Body
  ): void {
    const cfg = BALANCE.enemies.boss;
    const tuning = bossPhaseTuning(this.bossPhase);
    switch (this.bossState) {
      case "spinWindup":
        body.setVelocity(0, 0);
        if (time >= this.bossStateUntil) {
          this.clearBossTelegraph();
          this.spawnBossImpact(this.x, this.y, cfg.spinRadius, cfg.spinDamage);
          // braço varre rápido e volta ao descanso
          this.scene.tweens.killTweensOf(this.rig);
          this.scene.tweens.add({
            targets: this.rig,
            armR: -1.6,
            duration: 230,
            ease: "Cubic.easeOut",
            onComplete: () =>
              this.scene.tweens.add({ targets: this.rig, armR: 0, sx: 1, sy: 1, duration: 200 }),
          });
          this.bossState = "recover";
          this.bossStateUntil = time + 300;
        }
        return;
      case "jumpWindup":
        body.setVelocity(0, 0);
        if (time >= this.bossStateUntil) {
          this.scene.tweens.killTweensOf(this.rig); // entrega o controle do squash p/ a fase de voo
          this.bossState = "jumping";
          this.bossJumpStartedAt = time;
          this.bossStateUntil = time + this.bossJumpDurationMs;
          this.bossJumpStartX = this.x;
          this.bossJumpStartY = this.y;
        }
        return;
      case "jumping": {
        body.setVelocity(0, 0);
        const progress = Phaser.Math.Clamp(
          (time - this.bossJumpStartedAt) / this.bossJumpDurationMs,
          0,
          1
        );
        const x = Phaser.Math.Linear(this.bossJumpStartX, this.bossTargetX, progress);
        const y = Phaser.Math.Linear(this.bossJumpStartY, this.bossTargetY, progress);
        body.reset(x, y);
        // altura fingida por estica + loom; sombra encolhe no chão
        const height = Math.sin(progress * Math.PI);
        const loom = 1 + height * 0.22;
        this.rig.sx = (1 - 0.1 * height) * loom;
        this.rig.sy = (1 + 0.18 * height) * loom;
        this.rig.armL = -0.45 * height;
        this.rig.armR = 0.45 * height;
        if (this.bossShadow) {
          const s = 1 - height * 0.5;
          this.bossShadow.setPosition(x, y + 30).setScale(s).setAlpha(0.3 * s);
        }
        if (time >= this.bossStateUntil) {
          body.reset(this.bossTargetX, this.bossTargetY);
          this.clearBossTelegraph();
          this.bossShadow?.destroy();
          this.bossShadow = undefined;
          this.spawnBossImpact(this.x, this.y, cfg.jumpRadius, cfg.jumpDamage);
          this.spawnCrater(this.x, this.y, cfg.jumpRadius);
          this.spawnDebris(this.x, this.y, cfg.jumpRadius);
          // achatada de impacto que volta ao normal
          this.scene.tweens.killTweensOf(this.rig);
          Object.assign(this.rig, { sx: 1.3, sy: 0.64, armL: 0.35, armR: -0.35 });
          this.scene.tweens.add({
            targets: this.rig,
            sx: 1,
            sy: 1,
            armL: 0,
            armR: 0,
            duration: 300,
            ease: "Back.easeOut",
          });
          const distanceAfterLanding = Phaser.Math.Distance.Between(
            this.x,
            this.y,
            this.target.x,
            this.target.y
          );
          if (
            tuning.grabEnabled &&
            time >= this.nextBossGrabAt &&
            shouldBossGrabAfterJump(distanceAfterLanding)
          ) {
            this.beginBossGrab(time);
          } else {
            this.bossState = "recover";
            this.bossStateUntil = time + 500;
          }
        }
        return;
      }
      case "grabWindup":
        body.setVelocity(0, 0);
        if (time >= this.bossStateUntil) {
          this.resolveBossGrab();
          this.clearBossTelegraph();
          this.bossState = "chase";
          this.nextBossAttackAt = time + 300;
        }
        return;
      case "throwWindup":
        body.setVelocity(0, 0); // planta para erguer a pedra
        if (time >= this.bossStateUntil) {
          this.launchBossRock(time);
          this.bossState = "chase";
          this.nextBossAttackAt = time + tuning.attackCooldownMs;
        }
        return;
      case "recover":
        body.setVelocity(0, 0);
        if (time >= this.bossStateUntil) {
          this.bossState = "chase";
          this.nextBossAttackAt = time + tuning.attackCooldownMs;
        }
        return;
      default:
        body.setVelocity(Math.cos(targetAngle) * tuning.moveSpeed, Math.sin(targetAngle) * tuning.moveSpeed);
        if (time < this.nextBossAttackAt) return;
        const attack = bossAttackForDistance(targetDistance);
        if (attack === "spin") {
          this.beginBossSpin(time);
        } else if (tuning.jumpEnabled && attack === "jump" && time >= this.nextBossJumpAt) {
          this.beginBossJump(time);
        } else if (!this.bossRock) {
          this.beginBossRockThrow(time);
        }
    }
  }

  private beginBossSpin(time: number): void {
    const cfg = BALANCE.enemies.boss;
    const tuning = bossPhaseTuning(this.bossPhase);
    this.bossState = "spinWindup";
    this.bossStateUntil = time + tuning.spinWindupMs;
    this.bossTelegraph = this.scene.add
      .circle(this.x, this.y, cfg.spinRadius, 0xff8a3d, 0.1)
      .setStrokeStyle(3, 0xffc064, 0.85)
      .setDepth(-1);
    this.scene.tweens.add({
      targets: this.bossTelegraph,
      alpha: 0.5,
      scale: 0.92,
      yoyo: true,
      repeat: 2,
      duration: tuning.spinWindupMs / 6,
    });
    // braço direito enrola para trás + leve agachada de carga
    this.scene.tweens.killTweensOf(this.rig);
    this.scene.tweens.add({
      targets: this.rig,
      armR: 1.1,
      sx: 1.05,
      sy: 0.95,
      duration: tuning.spinWindupMs,
      ease: "Sine.easeIn",
    });
  }

  private beginBossJump(time: number): void {
    const cfg = BALANCE.enemies.boss;
    const tuning = bossPhaseTuning(this.bossPhase);
    this.bossState = "jumpWindup";
    this.bossStateUntil = time + tuning.jumpWindupMs;
    this.bossJumpDurationMs = tuning.jumpDurationMs;
    this.nextBossJumpAt = time + tuning.jumpCooldownMs;
    this.lockBossTarget();
    this.bossShadow?.destroy();
    this.bossShadow = this.scene.add.ellipse(this.x, this.y + 30, 80, 28, 0x000000, 0.3).setDepth(-2);
    this.bossTelegraph = this.scene.add
      .circle(this.bossTargetX, this.bossTargetY, cfg.jumpRadius, 0xff5a24, 0.12)
      .setStrokeStyle(3, 0xff8a3d, 0.85)
      .setDepth(-1);
    this.scene.tweens.add({
      targets: this.bossTelegraph,
      alpha: 0.5,
      scale: 0.88,
      yoyo: true,
      repeat: 2,
      duration: tuning.jumpWindupMs / 6,
    });
    // agacha para pegar impulso (squash) antes de saltar
    this.scene.tweens.killTweensOf(this.rig);
    this.scene.tweens.add({
      targets: this.rig,
      sx: 1.16,
      sy: 0.76,
      armL: 0.28,
      armR: -0.28,
      duration: tuning.jumpWindupMs,
      ease: "Quad.easeOut",
    });
  }

  private beginBossRockThrow(time: number): void {
    const tuning = bossPhaseTuning(this.bossPhase);
    this.bossState = "throwWindup";
    this.bossStateUntil = time + tuning.rockWindupMs;
    this.bossRockFlightMs = tuning.rockFlightMs;
    this.bossRockImpactRadius = tuning.rockRadius;
    this.lockBossTarget();
    this.bossRockTargetX = this.bossTargetX;
    this.bossRockTargetY = this.bossTargetY;
    this.bossRockMarker = this.scene.add
      .circle(this.bossRockTargetX, this.bossRockTargetY, tuning.rockRadius, 0xc49a68, 0.1)
      .setStrokeStyle(3, 0xe6c093, 0.8)
      .setDepth(-1);
    // ergue o braço direito acima do ombro com uma pedra (mesmo material do Colosso)
    this.scene.tweens.killTweensOf(this.rig);
    this.scene.tweens.add({
      targets: this.rig,
      armR: -2.6,
      sx: 1.04,
      sy: 0.97,
      duration: tuning.rockWindupMs,
      ease: "Quad.easeOut",
    });
    this.rig.rockHeld = 1;
    this.heldRock?.destroy();
    this.heldRock = this.scene.add.image(this.x, this.y, this.rigGeo!.rock.tex).setDepth(2);
  }

  private beginBossGrab(time: number): void {
    const cfg = BALANCE.enemies.boss;
    const tuning = bossPhaseTuning(this.bossPhase);
    this.bossState = "grabWindup";
    this.bossStateUntil = time + tuning.grabWindupMs;
    this.nextBossGrabAt = time + tuning.grabCooldownMs;
    this.bossGrabAngle = Phaser.Math.Angle.Between(this.x, this.y, this.target.x, this.target.y);
    this.grabArm = this.target.x >= this.x ? "R" : "L"; // agarra com o braço do lado do alvo
    this.scene.tweens.killTweensOf(this.rig);
    if (this.grabArm === "R") this.scene.tweens.add({ targets: this.rig, armR: -0.5, duration: tuning.grabWindupMs, ease: "Sine.easeIn" });
    else this.scene.tweens.add({ targets: this.rig, armL: 0.5, duration: tuning.grabWindupMs, ease: "Sine.easeIn" });
    this.bossTelegraph = this.scene.add
      .rectangle(
        this.x + Math.cos(this.bossGrabAngle) * (cfg.grabRange / 2),
        this.y + Math.sin(this.bossGrabAngle) * (cfg.grabRange / 2),
        cfg.grabRange,
        cfg.grabWidth,
        0xc49a68,
        0.13
      )
      .setStrokeStyle(3, 0xffd098, 0.85)
      .setRotation(this.bossGrabAngle)
      .setDepth(-1);
    this.scene.tweens.add({
      targets: this.bossTelegraph,
      alpha: 0.5,
      yoyo: true,
      repeat: 2,
      duration: tuning.grabWindupMs / 6,
    });
  }

  private resolveBossGrab(): void {
    const cfg = BALANCE.enemies.boss;
    const dx = this.target.x - this.x;
    const dy = this.target.y - this.y;
    const forward = dx * Math.cos(this.bossGrabAngle) + dy * Math.sin(this.bossGrabAngle);
    const sideways = Math.abs(-dx * Math.sin(this.bossGrabAngle) + dy * Math.cos(this.bossGrabAngle));
    const hit = forward >= 0 && forward <= cfg.grabRange && sideways <= cfg.grabWidth / 2;

    // a mão dispara na direção do alvo e retrai (no acerto, junto com o puxão do player)
    const reach = (hit ? Phaser.Math.Clamp(forward, 60, cfg.grabRange) : cfg.grabRange * 0.5) * 0.5;
    const rx = Math.cos(this.bossGrabAngle) * reach;
    const ry = Math.sin(this.bossGrabAngle) * reach;
    const back = hit ? cfg.grabPullMs : 180;
    this.scene.tweens.killTweensOf(this.rig);
    if (this.grabArm === "R") {
      this.scene.tweens.add({
        targets: this.rig,
        armRdx: rx,
        armRdy: ry,
        armR: 0.2,
        duration: 90,
        ease: "Cubic.easeOut",
        onComplete: () =>
          this.scene.tweens.add({ targets: this.rig, armRdx: 0, armRdy: 0, armR: 0, duration: back, ease: "Cubic.easeIn" }),
      });
    } else {
      this.scene.tweens.add({
        targets: this.rig,
        armLdx: rx,
        armLdy: ry,
        armL: -0.2,
        duration: 90,
        ease: "Cubic.easeOut",
        onComplete: () =>
          this.scene.tweens.add({ targets: this.rig, armLdx: 0, armLdy: 0, armL: 0, duration: back, ease: "Cubic.easeIn" }),
      });
    }

    if (!hit) return;
    const pullDistance = cfg.spinRange * 0.55;
    this.scene.events.emit(
      EV.BOSS_GRAB,
      this.x + Math.cos(this.bossGrabAngle) * pullDistance,
      this.y + Math.sin(this.bossGrabAngle) * pullDistance,
      cfg.grabPullMs,
      cfg.grabDamage * this.bossDamageMultiplier
    );
  }

  private launchBossRock(time: number): void {
    const g = this.rigGeo!;
    const sx = RIG_SCALE * this.rig.sx;
    const sy = RIG_SCALE * this.rig.sy;
    const fist = this.armPoint(g.armR, 0.5, 0.9, this.rig.armR, this.rig.armRdx, this.rig.armRdy, sx, sy);
    this.bossRockStartedAt = time;
    this.bossRockLandsAt = time + this.bossRockFlightMs;
    this.bossRockStartX = fist.x;
    this.bossRockStartY = fist.y;
    this.heldRock?.destroy();
    this.heldRock = undefined;
    this.rig.rockHeld = 0;
    this.bossRock = this.scene.add.image(fist.x, fist.y, g.rock.tex).setScale(RIG_SCALE * 1.7).setDepth(12);
    // braço completa o arremesso para a frente (descendo pelo lado do alvo) e volta ao descanso
    this.scene.tweens.killTweensOf(this.rig);
    this.scene.tweens.add({
      targets: this.rig,
      armR: -0.4,
      duration: 140,
      ease: "Cubic.easeIn",
      onComplete: () => this.scene.tweens.add({ targets: this.rig, armR: 0, sx: 1, sy: 1, duration: 220 }),
    });
  }

  private updateBossRock(time: number): void {
    if (!this.bossRock) return;
    const cfg = BALANCE.enemies.boss;
    const progress = Phaser.Math.Clamp(
      (time - this.bossRockStartedAt) / this.bossRockFlightMs,
      0,
      1
    );
    const groundX = Phaser.Math.Linear(this.bossRockStartX, this.bossRockTargetX, progress);
    const groundY = Phaser.Math.Linear(this.bossRockStartY, this.bossRockTargetY, progress);
    const arcHeight = Math.sin(progress * Math.PI) * 110;
    this.bossRock.setPosition(groundX, groundY - arcHeight);
    this.bossRock.setRotation(progress * Math.PI * 4);
    if (time < this.bossRockLandsAt) return;

    const x = this.bossRockTargetX;
    const y = this.bossRockTargetY;
    this.clearBossRock();
    this.spawnBossImpact(x, y, this.bossRockImpactRadius, cfg.rockDamage);
    this.spawnDebris(x, y, this.bossRockImpactRadius * 0.7);
  }

  private spawnBossImpact(x: number, y: number, radius: number, damage: number): void {
    this.scene.events.emit(EV.BOSS_SLAM, x, y, radius, damage * this.bossDamageMultiplier);
    const ring = this.scene.add
      .circle(x, y, 16, 0xff4f1f, 0.22)
      .setStrokeStyle(4, 0xffb05a, 0.9)
      .setDepth(1);
    this.scene.tweens.add({
      targets: ring,
      scale: radius / 16,
      alpha: 0,
      duration: 340,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
    this.scene.cameras.main.shake(180, 0.004);
  }

  private lockBossTarget(): void {
    const margin = BALANCE.enemies.boss.jumpRadius;
    this.bossTargetX = Phaser.Math.Clamp(this.target.x, margin, BALANCE.world.width - margin);
    this.bossTargetY = Phaser.Math.Clamp(this.target.y, margin, BALANCE.world.height - margin);
  }

  private clearBossTelegraph(): void {
    if (!this.bossTelegraph) return;
    this.scene.tweens.killTweensOf(this.bossTelegraph);
    this.bossTelegraph.destroy();
    this.bossTelegraph = undefined;
  }

  private clearBossRock(): void {
    this.bossRock?.destroy();
    this.bossRock = undefined;
    this.bossRockMarker?.destroy();
    this.bossRockMarker = undefined;
  }

  // Cratera persistente no ponto de impacto (interação com o terreno); some com fade lento.
  private spawnCrater(x: number, y: number, radius: number): void {
    const crater = this.scene.add
      .image(x, y, "crater")
      .setDepth(-9)
      .setDisplaySize(radius * 2, radius * 2)
      .setAlpha(0.9);
    this.scene.tweens.add({
      targets: crater,
      alpha: 0,
      duration: 5000,
      ease: "Sine.easeIn",
      onComplete: () => crater.destroy(),
    });
  }

  // Estilhaços de rocha (recortes do próprio Colosso) voando do impacto.
  private spawnDebris(x: number, y: number, radius: number): void {
    const tex = this.rigGeo?.rock.tex ?? "colossus-rock";
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.3, 0.3);
      const d = radius * Phaser.Math.FloatBetween(0.5, 1);
      const chunk = this.scene.add
        .image(x, y, tex)
        .setDepth(3)
        .setScale(RIG_SCALE * Phaser.Math.FloatBetween(0.5, 0.9));
      this.scene.tweens.add({
        targets: chunk,
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d,
        rotation: Phaser.Math.FloatBetween(-3, 3),
        scale: 0,
        alpha: 0,
        duration: 460,
        ease: "Cubic.easeOut",
        onComplete: () => chunk.destroy(),
      });
    }
  }
}
