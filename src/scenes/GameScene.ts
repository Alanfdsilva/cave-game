import Phaser from "phaser";
import { BALANCE } from "../config/balance";
import { EV } from "../config/events";
import { Player } from "../entities/Player";
import { SkillSystem } from "../systems/SkillSystem";
import { WaveSystem } from "../systems/WaveSystem";
import { CombatSystem } from "../systems/CombatSystem";
import { AudioSystem } from "../systems/AudioSystem";
import {
  createRunModifiers,
  RunUpgradeSystem,
  UPGRADE_CATALOG,
  upgradeCost,
  type UpgradeId,
} from "../systems/RunUpgradeSystem";
import { Economy } from "../systems/Economy";
import { Arsenal } from "../systems/Arsenal";
import type { ClassId, MeleeWeaponId, RangedWeaponId } from "../config/balance";

export class GameScene extends Phaser.Scene {
  private player!: Player;
  private skills!: SkillSystem;
  private waves!: WaveSystem;
  private combat!: CombatSystem;
  upgrades!: RunUpgradeSystem;
  economy!: Economy;
  arsenal!: Arsenal;
  private pauseKey!: Phaser.Input.Keyboard.Key;
  private dead = false;
  private classId: ClassId = "mage";

  constructor() {
    super("Game");
  }

  init(data: { classId?: ClassId }): void {
    this.classId = data.classId ?? (this.registry.get("classId") as ClassId | undefined) ?? "mage";
    this.registry.set("classId", this.classId);
  }

  create(): void {
    this.dead = false;
    const { width, height } = BALANCE.world;

    // Chão tileado + bordas do mundo.
    this.add.tileSprite(0, 0, width, height, "ground").setOrigin(0, 0).setDepth(-10);
    this.drawWorldBorder(width, height);
    this.physics.world.setBounds(0, 0, width, height);
    this.pauseKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.events.off(Phaser.Scenes.Events.RESUME, this.handleResume, this);
    this.events.on(Phaser.Scenes.Events.RESUME, this.handleResume, this);

    // Player e modificadores exclusivos desta run.
    const modifiers = createRunModifiers();
    this.player = new Player(this, width / 2, height / 2, modifiers, this.classId);
    this.upgrades = new RunUpgradeSystem(this.player, modifiers);
    this.economy = new Economy(this);
    this.arsenal = new Arsenal(this, this.economy, this.classId);
    this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());

    // Câmera segue com lerp suave + zoom.
    const cam = this.cameras.main;
    cam.setBounds(0, 0, width, height);
    cam.setZoom(BALANCE.render.cameraZoom);
    cam.startFollow(this.player, true, BALANCE.render.cameraLerp, BALANCE.render.cameraLerp);

    // Sistemas. Ordem: waves cria o grupo de inimigos; skills precisa dele (Rastro);
    // combat liga os overlaps e expõe registerKill, que injetamos de volta no skills.
    this.waves = new WaveSystem(this, this.player, (wave, bossReward) => this.openShop(wave, bossReward));
    this.skills = new SkillSystem(this, this.player, this.waves.enemies, modifiers, this.arsenal, this.classId);
    this.combat = new CombatSystem(this, this.player, this.waves.enemies, this.skills, this.economy, () =>
      this.handlePlayerDeath()
    );
    new AudioSystem(this);
    this.skills.setKillReporter(this.combat.registerKill);
    if (!this.scene.isActive("HUD")) this.scene.launch("HUD");

    // Pequeno atraso garante que a HUDScene já assinou os eventos antes da 1ª onda
    // (HUD é lançada em paralelo e seu create() pode rodar depois deste).
    this.time.delayedCall(120, () => {
      if (this.dead) return;
      this.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);
      this.events.emit(EV.GOLD_CHANGED, this.economy.gold);
      this.events.emit(EV.CHARACTER_CHANGED, this.classId);
      this.arsenal.emitChanged();
      this.skills.emitInitialAmmo();
      if (this.waves.wave === 0) this.waves.start();
    });
  }

  update(time: number, delta: number): void {
    if (this.dead) return;
    if (Phaser.Input.Keyboard.JustDown(this.pauseKey)) {
      this.scene.pause("Game");
      this.scene.pause("HUD");
      this.scene.launch("Pause");
      return;
    }
    if (this.player.tick(delta)) {
      this.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);
    }
    this.skills.tick(time);
    this.waves.tick(time);
  }

  private drawWorldBorder(width: number, height: number): void {
    const border = this.add.graphics().setDepth(-8);
    border.lineStyle(12, 0x24180f, 1);
    border.strokeRect(6, 6, width - 12, height - 12);
    border.lineStyle(2, 0x7a5130, 0.8);
    border.strokeRect(14, 14, width - 28, height - 28);
  }

  private handleResume(): void {
    this.input.keyboard?.resetKeys();
  }

  private openShop(wave: number, bossReward: boolean): void {
    this.economy.add(BALANCE.economy.waveClearBonus);
    if (bossReward) this.economy.add(BALANCE.economy.bossClearBonus);
    this.player.setVelocity(0, 0);
    this.scene.launch("Shop", { wave, bossReward });
    this.scene.pause("HUD");
    this.scene.pause("Game");
  }

  // --- chamados pela ShopScene; retornam true se a compra foi efetuada ---
  buyUpgrade(id: UpgradeId): boolean {
    const def = UPGRADE_CATALOG.find((u) => u.id === id);
    if (!def) return false;
    const cost = upgradeCost(def, this.upgrades.level(id));
    if (!this.economy.trySpend(cost)) return false;
    this.upgrades.apply(id);
    this.events.emit(EV.UPGRADE_SELECTED, def.name, this.upgrades.level(id));
    this.events.emit(EV.HP_CHANGED, this.player.hp, this.player.maxHp);
    return true;
  }

  buyRanged(id: RangedWeaponId): boolean {
    const bought = this.arsenal.buyRanged(id);
    if (bought) this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());
    return bought;
  }
  buyMelee(id: MeleeWeaponId): boolean {
    const bought = this.arsenal.buyMelee(id);
    if (bought) this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());
    return bought;
  }
  equipRanged(id: RangedWeaponId): void {
    this.arsenal.equipRanged(id);
    this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());
  }
  equipMelee(id: MeleeWeaponId): void {
    this.arsenal.equipMelee(id);
    this.player.syncWeapons(this.arsenal.equippedRangedId(), this.arsenal.equippedMeleeId());
  }

  closeShop(): void {
    this.waves.continueAfterUpgrade();
    this.scene.resume("HUD");
    this.scene.resume("Game");
  }

  startBossFight(): void {
    if (this.dead) return;
    this.player.setPosition(BALANCE.world.width / 2, BALANCE.world.height / 2);
    this.player.setVelocity(0, 0);
    this.waves.startBossFight(5);
  }

  private handlePlayerDeath(): void {
    if (this.dead) return;
    this.dead = true;
    this.player.setVelocity(0, 0);
    this.skills.setPaused(true);
    this.events.emit(EV.PLAYER_DIED, this.waves.wave, this.combat.kills);

    this.cameras.main.fade(600, 20, 10, 5);
    this.time.delayedCall(700, () => {
      this.scene.stop("HUD");
      this.scene.start("GameOver", { wave: this.waves.wave, kills: this.combat.kills });
    });
  }
}
