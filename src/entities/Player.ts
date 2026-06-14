import Phaser from "phaser";
import { BALANCE, type ClassId, type MeleeWeaponId, type RangedWeaponId } from "../config/balance";
import type { RunModifiers } from "../systems/RunUpgradeSystem";

interface WASD {
  up: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  arrowUp: Phaser.Input.Keyboard.Key;
  arrowDown: Phaser.Input.Keyboard.Key;
  arrowLeft: Phaser.Input.Keyboard.Key;
  arrowRight: Phaser.Input.Keyboard.Key;
}

type Facing = "down" | "right" | "left" | "up";

type ActionKind = "none" | "skill" | "shoot" | "melee" | "reload" | "shotgun";

const RANGED_TEXTURES: Record<RangedWeaponId, string> = {
  pistol: "weapon-pistol",
  m4a4: "weapon-m4a4",
};

const MELEE_TEXTURES: Record<MeleeWeaponId, string> = {
  knife: "weapon-knife",
  dagger: "weapon-dagger",
  machete: "weapon-machete",
  axe: "weapon-axe",
  axe2h: "weapon-axe2h",
};

const HAND_OFFSETS: Record<Facing, { main: [number, number]; off: [number, number]; holster: [number, number] }> = {
  down: { main: [10, 8], off: [-9, 7], holster: [-7, 9] },
  up: { main: [8, -2], off: [-8, -2], holster: [-6, 9] },
  right: { main: [11, 5], off: [-7, 6], holster: [-6, 8] },
  left: { main: [-11, 5], off: [7, 6], holster: [6, 8] },
};

export class Player extends Phaser.Physics.Arcade.Sprite {
  hp: number = BALANCE.player.maxHp;
  maxHp: number = BALANCE.player.maxHp;
  regenEnabled = false; // ligado só no intervalo entre ondas
  speedBonus = 0; // Rastro Ardente soma aqui (Fase 2)

  private keys: WASD;
  private regenCarry = 0; // acumula fração de HP entre frames
  private dashUntil = 0; // enquanto now < dashUntil, a velocidade do dash domina
  private pullStartedAt = 0;
  private pullUntil = 0;
  private pullStartX = 0;
  private pullStartY = 0;
  private pullTargetX = 0;
  private pullTargetY = 0;
  private actionUntil = 0;
  private reloadStartedAt = 0;
  private reloadUntil = 0;
  private hurtUntil = 0;
  private nextStepAt = 0;
  private breathPhase = 0;
  private facing: Facing = "down";
  private actionKind: ActionKind = "none";
  private weaponAngle = 0;
  private muzzleFlashUntil = 0;
  private rangedWeaponId: RangedWeaponId = "pistol";
  private meleeWeaponId: MeleeWeaponId | null = null;
  private weaponArm!: Phaser.GameObjects.Image;
  private supportArm!: Phaser.GameObjects.Image;
  private mainWeapon!: Phaser.GameObjects.Image;
  private offhandWeapon!: Phaser.GameObjects.Image;
  private reloadMag!: Phaser.GameObjects.Image;
  private muzzleFlash!: Phaser.GameObjects.Image;
  private reloadProgressGfx!: Phaser.GameObjects.Graphics;
  private readonly baseScale = BALANCE.player.visualScale;
  private readonly spriteKey: string;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private modifiers: RunModifiers,
    readonly classId: ClassId = "mage"
  ) {
    const spriteKey = classId === "rifleman" ? "soldier" : "player";
    super(scene, x, y, spriteKey);
    this.spriteKey = spriteKey;
    scene.add.existing(this);
    scene.physics.add.existing(this);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setCircle(BALANCE.player.radius, 16 - BALANCE.player.radius, 22);
    body.setCollideWorldBounds(true);
    this.createAnimations();
    this.setFrame(this.idleFrame());
    this.setScale(this.baseScale);
    this.createWeaponRig();
    this.syncWeapons("pistol", null);

    const kb = scene.input.keyboard!;
    this.keys = kb.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
      arrowUp: Phaser.Input.Keyboard.KeyCodes.UP,
      arrowDown: Phaser.Input.Keyboard.KeyCodes.DOWN,
      arrowLeft: Phaser.Input.Keyboard.KeyCodes.LEFT,
      arrowRight: Phaser.Input.Keyboard.KeyCodes.RIGHT,
    }) as WASD;
  }

  get currentSpeed(): number {
    return BALANCE.player.speed * this.modifiers.moveSpeed * (1 + this.speedBonus);
  }

  syncWeapons(ranged: RangedWeaponId, melee: MeleeWeaponId | null): void {
    this.rangedWeaponId = ranged;
    this.meleeWeaponId = melee;
    this.mainWeapon.setTexture(RANGED_TEXTURES[ranged]);
    if (melee) {
      this.offhandWeapon.setTexture(MELEE_TEXTURES[melee]).setVisible(true);
    } else {
      this.offhandWeapon.setVisible(false);
    }
  }

  // Direção atual do input WASD, normalizada. {0,0} se nenhuma tecla.
  inputDirection(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.left.isDown || this.keys.arrowLeft.isDown) x -= 1;
    if (this.keys.right.isDown || this.keys.arrowRight.isDown) x += 1;
    if (this.keys.up.isDown || this.keys.arrowUp.isDown) y -= 1;
    if (this.keys.down.isDown || this.keys.arrowDown.isDown) y += 1;
    const len = Math.hypot(x, y);
    return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
  }

  // Espaço — Dash: impulso na direção `angle` por durationMs (velocidade derivada da distância).
  dash(angle: number): void {
    const { distance, durationMs } = BALANCE.skills.dash;
    const speed = distance / (durationMs / 1000);
    this.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    this.dashUntil = this.scene.time.now + durationMs;
  }

  recoil(angle: number, distance: number, durationMs: number): void {
    const speed = distance / (durationMs / 1000);
    this.setVelocity(-Math.cos(angle) * speed, -Math.sin(angle) * speed);
    this.dashUntil = this.scene.time.now + durationMs;
  }

  pullTo(x: number, y: number, durationMs: number): void {
    const now = this.scene.time.now;
    this.pullStartedAt = now;
    this.pullUntil = now + durationMs;
    this.pullStartX = this.x;
    this.pullStartY = this.y;
    this.pullTargetX = Phaser.Math.Clamp(x, 16, BALANCE.world.width - 16);
    this.pullTargetY = Phaser.Math.Clamp(y, 16, BALANCE.world.height - 16);
    this.setVelocity(0, 0);
  }

  playShootAnimation(angle: number): void {
    const now = this.scene.time.now;
    this.actionKind = "shoot";
    this.actionUntil = Math.max(this.actionUntil, now + 130);
    this.weaponAngle = angle;
    this.faceAngle(angle);
    this.anims.stop();
    this.setFrame(this.castFrame());
    this.spawnMuzzleFlash(angle);
  }

  playMeleeAnimation(angle: number): void {
    const now = this.scene.time.now;
    this.actionKind = "melee";
    this.actionUntil = Math.max(this.actionUntil, now + 180);
    this.weaponAngle = angle;
    this.faceAngle(angle);
    this.anims.stop();
    this.setFrame(this.castFrame());
  }

  playReloadAnimation(durationMs: number): void {
    const now = this.scene.time.now;
    this.actionKind = "reload";
    this.reloadStartedAt = now;
    this.reloadUntil = now + durationMs;
    this.actionUntil = Math.max(this.actionUntil, this.reloadUntil);
  }

  playShotgunAnimation(angle: number): void {
    const now = this.scene.time.now;
    this.actionKind = "shotgun";
    this.actionUntil = now + 260;
    this.weaponAngle = angle;
    this.faceAngle(angle);
    this.anims.stop();
    this.setFrame(this.castFrame());
    this.spawnMuzzleFlash(angle);
  }

  playCastAnimation(kind: "Q" | "E" | "SPACE" | "BASIC", angle?: number): void {
    const now = this.scene.time.now;
    const duration = kind === "E" ? 280 : kind === "SPACE" ? 180 : 150;
    this.actionKind = kind === "BASIC" ? "shoot" : "skill";
    this.actionUntil = Math.max(this.actionUntil, now + duration);
    if (angle !== undefined) this.faceAngle(angle);
    this.anims.stop();
    this.setFrame(this.castFrame());

    const color = kind === "E" ? 0xff5a24 : kind === "SPACE" ? 0xffd083 : 0xffb13b;
    const ring = this.scene.add.circle(this.x, this.y, 12, color, 0.18).setStrokeStyle(2, color, 0.75).setDepth(-1);
    this.scene.tweens.add({
      targets: ring,
      scale: kind === "E" ? 2.6 : 1.8,
      alpha: 0,
      duration,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
  }

  playHurtAnimation(amount: number): void {
    const now = this.scene.time.now;
    this.hurtUntil = now + 240;
    this.setTintFill(0xff5b45);
    this.scene.time.delayedCall(110, () => this.active && this.clearTint());
    this.scene.cameras.main.shake(90, 0.0025);

    const text = this.scene.add
      .text(this.x, this.y - 34, `-${Math.round(amount)}`, {
        fontFamily: "monospace",
        fontSize: "14px",
        color: "#ff7666",
        stroke: "#3a0d08",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20);
    this.scene.tweens.add({
      targets: text,
      y: text.y - 18,
      alpha: 0,
      duration: 520,
      ease: "Cubic.easeOut",
      onComplete: () => text.destroy(),
    });
  }

  // Chamado todo frame pela GameScene.
  tick(deltaMs: number): boolean {
    let hpChanged = false;
    const now = this.scene.time.now;

    // Durante o dash, a velocidade do impulso domina — não recalcula pelo WASD.
    if (now < this.pullUntil) {
      const duration = this.pullUntil - this.pullStartedAt;
      const progress = Phaser.Math.Clamp((now - this.pullStartedAt) / duration, 0, 1);
      const eased = Phaser.Math.Easing.Cubic.Out(progress);
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.reset(
        Phaser.Math.Linear(this.pullStartX, this.pullTargetX, eased),
        Phaser.Math.Linear(this.pullStartY, this.pullTargetY, eased)
      );
    } else if (now >= this.dashUntil) {
      const dir = this.inputDirection();
      this.setVelocity(dir.x * this.currentSpeed, dir.y * this.currentSpeed);
    }

    this.updateVisualAnimation(deltaMs, now);
    this.drawReloadProgress(now);

    if (this.regenEnabled && this.hp < this.maxHp) {
      this.regenCarry += (BALANCE.player.regenPerSec + this.modifiers.regenBonus) * (deltaMs / 1000);
      if (this.regenCarry >= 1) {
        const whole = Math.floor(this.regenCarry);
        this.regenCarry -= whole;
        const nextHp = Math.min(this.maxHp, this.hp + whole);
        hpChanged = nextHp !== this.hp;
        this.hp = nextHp;
      }
    }

    return hpChanged;
  }

  private updateVisualAnimation(deltaMs: number, now: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const moving = body.velocity.lengthSq() > 100 && now >= this.dashUntil;
    this.setDisplayOrigin(this.width / 2, this.height / 2);

    if (now < this.hurtUntil) {
      this.anims.stop();
      this.setFrame(this.idleFrame());
      const pulse = Math.sin((this.hurtUntil - now) * 0.08);
      this.setScale(this.baseScale * (1.04 + pulse * 0.035));
      this.setAngle(0);
      this.updateWeaponRig(now, false);
      return;
    }

    if (now < this.dashUntil) {
      this.updateFacing(body.velocity.x, body.velocity.y);
      this.anims.play(`${this.spriteKey}-walk-${this.facing}`, true);
      this.setScale(this.baseScale * 1.08, this.baseScale * 0.94);
      this.setAngle(0);
      this.updateWeaponRig(now, true);
      return;
    }

    if (this.actionKind === "reload" && now < this.reloadUntil) {
      this.setAngle(0);
      if (moving) {
        this.updateFacing(body.velocity.x, body.velocity.y);
        this.anims.play(`${this.spriteKey}-walk-${this.facing}`, true);
      } else {
        this.anims.stop();
        this.setFrame(this.idleFrame());
      }
      this.setScale(this.baseScale);
      this.updateWeaponRig(now, moving);
      return;
    }

    if (now < this.actionUntil) {
      this.anims.stop();
      this.setFrame(
        this.actionKind === "shoot" || this.actionKind === "melee" || this.actionKind === "shotgun"
          ? this.idleFrame()
          : this.castFrame()
      );
      this.setScale(this.baseScale);
      this.setAngle(0);
      this.updateWeaponRig(now, false);
      return;
    }

    this.setAngle(0);
    if (!moving) {
      this.anims.stop();
      this.setFrame(this.idleFrame());
      this.updateBreathing(deltaMs);
      this.updateWeaponRig(now, false);
      return;
    }

    this.updateFacing(body.velocity.x, body.velocity.y);
    this.anims.play(`${this.spriteKey}-walk-${this.facing}`, true);
    this.setScale(this.baseScale);
    this.updateWeaponRig(now, true);

    if (now >= this.nextStepAt) {
      this.nextStepAt = now + 190;
      this.spawnStepVfx();
    }
  }

  private spawnStepVfx(): void {
    const step = this.scene.add.ellipse(this.x, this.y + 32, 12, 5, 0x8e6d43, 0.45).setDepth(-1).setScale(0.7);
    this.scene.tweens.add({
      targets: step,
      scale: 1.25,
      alpha: 0,
      duration: 260,
      ease: "Cubic.easeOut",
      onComplete: () => step.destroy(),
    });
  }

  private updateBreathing(deltaMs: number): void {
    const healthLost = 1 - this.hp / this.maxHp;
    const urgency = Phaser.Math.Clamp((healthLost - 0.35) / 0.65, 0, 1);
    const speed = 0.004 + urgency * 0.02;
    const amplitude = 0.012 + urgency * 0.12;
    this.breathPhase += deltaMs * speed;

    const breath = Math.sin(this.breathPhase);
    this.setScale(
      this.baseScale * (1 + amplitude * 0.2 * breath),
      this.baseScale * (1 + amplitude * 0.45 * breath)
    );
    this.setDisplayOrigin(this.width / 2, this.height / 2 + breath * urgency * 1.8);
  }

  private createWeaponRig(): void {
    const armTexture = this.classId === "rifleman" ? "weapon-arm-veteran" : "weapon-arm";
    this.weaponArm = this.scene.add.image(this.x, this.y, armTexture).setDepth(5).setOrigin(0, 0.5);
    this.supportArm = this.scene.add.image(this.x, this.y, armTexture).setDepth(5).setOrigin(0, 0.5);
    this.mainWeapon = this.scene.add.image(this.x, this.y, RANGED_TEXTURES.pistol).setDepth(6).setOrigin(0.2, 0.5);
    this.offhandWeapon = this.scene.add.image(this.x, this.y, MELEE_TEXTURES.knife).setDepth(4).setOrigin(0.2, 0.5);
    this.reloadMag = this.scene.add.image(this.x, this.y, "weapon-mag").setDepth(7).setVisible(false);
    this.muzzleFlash = this.scene.add.image(this.x, this.y, "weapon-flash").setDepth(8).setVisible(false).setOrigin(0, 0.5);
    this.reloadProgressGfx = this.scene.add.graphics().setDepth(20).setVisible(false);

    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.weaponArm.destroy();
      this.supportArm.destroy();
      this.mainWeapon.destroy();
      this.offhandWeapon.destroy();
      this.reloadMag.destroy();
      this.muzzleFlash.destroy();
      this.reloadProgressGfx.destroy();
    });
  }

  private drawReloadProgress(now: number): void {
    const gfx = this.reloadProgressGfx;
    gfx.clear();
    if (this.actionKind !== "reload" || now >= this.reloadUntil) {
      gfx.setVisible(false);
      return;
    }

    const duration = Math.max(1, this.reloadUntil - this.reloadStartedAt);
    const progress = Phaser.Math.Clamp((now - this.reloadStartedAt) / duration, 0, 1);
    const x = this.x + (this.facing === "left" ? -27 : 27);
    const y = this.y - 14;
    const radius = 9;

    gfx.setVisible(true);
    gfx.fillStyle(0x100b08, 0.82);
    gfx.fillCircle(x, y, radius + 3);
    gfx.lineStyle(2, 0x5f4630, 0.9);
    gfx.strokeCircle(x, y, radius);
    gfx.lineStyle(3, progress >= 0.8 ? 0xffdf78 : 0xff8a3d, 1);
    gfx.beginPath();
    gfx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress, false);
    gfx.strokePath();

    gfx.fillStyle(0xd8c39d, 1);
    gfx.fillRect(x - 2, y - 4, 4, 7);
    gfx.fillStyle(0xff8a3d, 1);
    gfx.fillRect(x - 2, y + 1, 4, 2);
  }

  private updateWeaponRig(now: number, moving: boolean): void {
    const offsets = HAND_OFFSETS[this.facing];
    const aim =
      this.actionKind === "shoot" || this.actionKind === "melee" || this.actionKind === "shotgun"
        ? this.weaponAngle
        : this.idleAimAngle();
    const aimFacingRight = Math.cos(aim) >= 0;
    const pistolTexture = RANGED_TEXTURES[this.rangedWeaponId];
    const shoulder = this.weaponShoulder(aim);
    const armLength = this.actionKind === "reload" ? 7 : 10;
    const gripX = shoulder.x + Math.cos(aim) * armLength;
    const gripY = shoulder.y + Math.sin(aim) * armLength;

    this.mainWeapon.setTexture(this.actionKind === "shotgun" ? "weapon-shotgun" : pistolTexture).setVisible(true);
    this.mainWeapon.setFlipY(!aimFacingRight);
    this.mainWeapon.setRotation(aim);
    this.mainWeapon.setScale(this.rangedWeaponId === "m4a4" || this.actionKind === "shotgun" ? 1.25 : 1.55);

    const walkBob = moving ? Math.sin(now * 0.02) * 1.2 : 0;
    let mainX = gripX;
    let mainY = gripY + walkBob;
    let armAngle = aim;

    if ((this.actionKind === "shoot" || this.actionKind === "shotgun") && now < this.actionUntil) {
      const shotProgress = Phaser.Math.Clamp(1 - (this.actionUntil - now) / 130, 0, 1);
      const recoil = Math.sin(shotProgress * Math.PI) * 3;
      mainX -= Math.cos(aim) * recoil;
      mainY -= Math.sin(aim) * recoil;
    }

    if (this.actionKind === "reload" && now < this.reloadUntil) {
      const reloadProgress = Phaser.Math.Clamp((now - this.reloadStartedAt) / (this.reloadUntil - this.reloadStartedAt), 0, 1);
      const reloadSide = this.facing === "left" ? -1 : 1;
      const reloadAngle = reloadSide > 0 ? 1.25 : Math.PI - 1.25;
      mainX = this.x + reloadSide * 5;
      mainY = this.y + 9 - Math.sin(reloadProgress * Math.PI) * 3;
      armAngle = Phaser.Math.Angle.Between(shoulder.x, shoulder.y, mainX, mainY);
      this.mainWeapon.setFlipY(reloadSide < 0);
      this.mainWeapon.setRotation(reloadAngle + Math.sin(reloadProgress * Math.PI * 2) * 0.08);
      this.reloadMag.setVisible(reloadProgress < 0.82);
      const magFromX = this.x + offsets.holster[0];
      const magFromY = this.y + offsets.holster[1] + 14;
      const magToX = mainX - 5;
      const magToY = mainY + 3;
      this.reloadMag.setPosition(
        Phaser.Math.Linear(magFromX, magToX, Phaser.Math.Clamp(reloadProgress * 1.35, 0, 1)),
        Phaser.Math.Linear(magFromY, magToY, Phaser.Math.Clamp(reloadProgress * 1.35, 0, 1))
      );
      this.reloadMag.setRotation(this.mainWeapon.rotation + Phaser.Math.DegToRad(90));
    } else {
      this.reloadMag.setVisible(false);
    }

    if (this.actionKind === "melee" && this.meleeWeaponId) {
      const meleeTex = MELEE_TEXTURES[this.meleeWeaponId];
      this.mainWeapon.setTexture(meleeTex);
      const swing = Math.sin(Phaser.Math.Clamp(1 - (this.actionUntil - now) / 180, 0, 1) * Math.PI);
      this.mainWeapon.setRotation((aimFacingRight ? aim : aim + Math.PI) + (aimFacingRight ? 1 : -1) * swing * 0.85);
      this.mainWeapon.setScale(1.25);
    }

    const armDistance = Phaser.Math.Distance.Between(shoulder.x, shoulder.y, mainX, mainY);
    this.weaponArm
      .setVisible(true)
      .setPosition(shoulder.x, shoulder.y + walkBob)
      .setRotation(armAngle)
      .setScale(Math.max(0.55, armDistance / 12), 1.15)
      .setFlipY(!aimFacingRight);

    const usesTwoHands = this.rangedWeaponId === "m4a4" || this.actionKind === "shotgun";
    if (usesTwoHands && this.actionKind !== "reload" && this.actionKind !== "melee") {
      const supportShoulder = { x: this.x - (shoulder.x - this.x), y: shoulder.y + 1 };
      const foregripX = mainX + Math.cos(aim) * 12;
      const foregripY = mainY + Math.sin(aim) * 12;
      const supportAngle = Phaser.Math.Angle.Between(supportShoulder.x, supportShoulder.y, foregripX, foregripY);
      const supportDistance = Phaser.Math.Distance.Between(
        supportShoulder.x,
        supportShoulder.y,
        foregripX,
        foregripY
      );
      this.supportArm
        .setVisible(true)
        .setPosition(supportShoulder.x, supportShoulder.y + walkBob)
        .setRotation(supportAngle)
        .setScale(Math.max(0.55, supportDistance / 12), 1.1)
        .setFlipY(!aimFacingRight)
        .setDepth(this.facing === "up" ? 2 : 5);
    } else {
      this.supportArm.setVisible(false);
    }

    this.mainWeapon.setPosition(mainX, mainY);
    const heldDepth = this.facing === "up" ? 1 : 6;
    this.weaponArm.setDepth(heldDepth);
    this.mainWeapon.setDepth(heldDepth + 1);

    if (this.meleeWeaponId && this.actionKind !== "melee") {
      this.offhandWeapon
        .setTexture(MELEE_TEXTURES[this.meleeWeaponId])
        .setVisible(true)
        .setPosition(this.x + offsets.holster[0], this.y + offsets.holster[1] + 11)
        .setRotation(this.facing === "left" ? 1.45 : -1.1)
        .setScale(1.05)
        .setDepth(this.facing === "up" ? 6 : 1);
    } else if (this.actionKind === "melee") {
      this.offhandWeapon.setVisible(false);
    }

    if (now >= this.actionUntil && now >= this.reloadUntil) this.actionKind = "none";

    if (now < this.muzzleFlashUntil) {
      const flashOffset = this.actionKind === "shotgun" ? 34 : this.rangedWeaponId === "m4a4" ? 30 : 8;
      this.muzzleFlash
        .setVisible(true)
        .setPosition(mainX + Math.cos(aim) * flashOffset, mainY + Math.sin(aim) * flashOffset)
        .setRotation(this.mainWeapon.rotation)
        .setFlipY(!aimFacingRight);
    } else {
      this.muzzleFlash.setVisible(false);
    }
  }

  private weaponShoulder(angle: number): { x: number; y: number } {
    const side = Math.cos(angle) >= 0 ? 1 : -1;
    const vertical = Math.abs(Math.sin(angle)) > 0.7;
    return {
      x: this.x + side * (vertical ? 4 : 5),
      y: this.y + (Math.sin(angle) < -0.7 ? -1 : 5),
    };
  }

  private idleAimAngle(): number {
    return {
      down: Math.PI / 2,
      up: -Math.PI / 2,
      right: 0,
      left: Math.PI,
    }[this.facing];
  }

  private spawnMuzzleFlash(angle: number): void {
    this.muzzleFlashUntil = this.scene.time.now + 60;
    this.weaponAngle = angle;
  }

  private createAnimations(): void {
    const rows: Record<Facing, number> = { down: 0, right: 4, left: 8, up: 12 };
    (Object.entries(rows) as [Facing, number][]).forEach(([direction, base]) => {
      const key = `${this.spriteKey}-walk-${direction}`;
      if (this.scene.anims.exists(key)) return;
      this.scene.anims.create({
        key,
        frames: [
          { key: this.spriteKey, frame: base + 1 },
          { key: this.spriteKey, frame: base },
          { key: this.spriteKey, frame: base + 2 },
          { key: this.spriteKey, frame: base },
        ],
        frameRate: 8,
        repeat: -1,
      });
    });
  }

  private updateFacing(x: number, y: number): void {
    if (Math.abs(x) > Math.abs(y)) {
      this.facing = x >= 0 ? "right" : "left";
    } else if (Math.abs(y) > 0.01) {
      this.facing = y >= 0 ? "down" : "up";
    }
  }

  private faceAngle(angle: number): void {
    this.updateFacing(Math.cos(angle), Math.sin(angle));
  }

  private rowBase(): number {
    return { down: 0, right: 4, left: 8, up: 12 }[this.facing];
  }

  private idleFrame(): number {
    return this.rowBase();
  }

  private castFrame(): number {
    return this.rowBase() + 3;
  }

  getSpriteKey(): string {
    return this.spriteKey;
  }

  // Retorna true se a aplicação de dano matou o player.
  takeDamage(amount: number): boolean {
    this.hp = Math.max(0, this.hp - amount);
    return this.hp <= 0;
  }

  increaseMaxHp(amount: number, healAmount: number): void {
    this.maxHp += amount;
    this.hp = Math.min(this.maxHp, this.hp + healAmount);
  }
}
