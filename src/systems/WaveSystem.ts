import Phaser from "phaser";
import { BALANCE, EnemyKind, compositionForWave, hpScale, damageScale, isBossWave } from "../config/balance";
import { Enemy } from "../entities/Enemy";
import { Player } from "../entities/Player";
import { EV } from "../config/events";
import { randomBorderSpawn } from "../utils/math";

type Phase = "spawning" | "fighting" | "upgrade" | "interlude" | "idle";
type RegularEnemyKind = Exclude<EnemyKind, "boss">;

// Tipos de inimigo ativos. Fase 2 habilita os três (stats em balance.ts, steering em Enemy.ts).
const ENABLED_KINDS: RegularEnemyKind[] = ["slime", "bat", "golem"];

export class WaveSystem {
  readonly enemies: Phaser.Physics.Arcade.Group;
  wave = 0;

  private phase: Phase = "idle";
  private spawnQueue: EnemyKind[] = [];
  private nextGroupAt = 0;
  private interludeEndsAt = 0;
  private bellRung = false;
  private pendingSpawns = 0;
  private spawnMarkers = new Set<Phaser.GameObjects.Arc>();
  private spawnGeneration = 0;

  constructor(
    private scene: Phaser.Scene,
    private player: Player,
    private requestUpgrade: (wave: number, bossReward: boolean) => void
  ) {
    this.enemies = scene.physics.add.group({
      classType: Enemy,
      maxSize: 64,
      runChildUpdate: true,
    });
  }

  start(): void {
    this.beginWave(1);
  }

  startBossFight(wave = 5): void {
    this.spawnGeneration++;
    this.spawnQueue = [];
    this.pendingSpawns = 0;
    this.spawnMarkers.forEach((marker) => {
      this.scene.tweens.killTweensOf(marker);
      marker.destroy();
    });
    this.spawnMarkers.clear();
    this.enemies.getChildren().forEach((obj) => {
      const enemy = obj as Enemy;
      if (enemy.active) enemy.disableBody(true, true);
    });
    this.wave = wave;
    this.phase = "spawning";
    this.bellRung = false;
    this.player.regenEnabled = false;
    this.spawnQueue = ["boss"];
    this.nextGroupAt = this.scene.time.now;
    this.scene.events.emit(EV.WAVE_STARTED, wave);
  }

  get aliveCount(): number {
    return this.enemies.countActive(true);
  }

  private beginWave(wave: number): void {
    this.wave = wave;
    this.phase = "spawning";
    this.bellRung = false;
    this.player.regenEnabled = false;
    this.spawnQueue = this.buildQueue(wave);
    this.pendingSpawns = 0;
    this.nextGroupAt = this.scene.time.now;
    this.scene.events.emit(EV.WAVE_STARTED, wave);
  }

  // Expande a composição em uma lista de tipos, ignorando os ainda não habilitados.
  private buildQueue(wave: number): EnemyKind[] {
    const comp = compositionForWave(wave);
    const queue: EnemyKind[] = [];
    ENABLED_KINDS.forEach((kind) => {
      if (!ENABLED_KINDS.includes(kind)) return;
      for (let i = 0; i < comp[kind]; i++) queue.push(kind);
    });
    Phaser.Utils.Array.Shuffle(queue);
    // O pool consome com pop(); unshift faz o chefe entrar depois da tropa comum.
    if (isBossWave(wave)) queue.unshift("boss");
    return queue;
  }

  tick(time: number): void {
    switch (this.phase) {
      case "spawning":
        this.handleSpawning(time);
        break;
      case "fighting":
        if (this.aliveCount === 0) this.startUpgrade();
        break;
      case "interlude":
        this.handleInterlude(time);
        break;
    }
  }

  private handleSpawning(time: number): void {
    if (this.spawnQueue.length === 0) {
      if (this.pendingSpawns > 0) return;
      this.phase = this.aliveCount === 0 ? "upgrade" : "fighting";
      if (this.phase === "upgrade") this.startUpgrade();
      return;
    }
    if (time < this.nextGroupAt) return;
    if (this.aliveCount + this.pendingSpawns >= BALANCE.waves.maxConcurrent) return; // segura excedente na fila

    const groupSize = Phaser.Math.Between(BALANCE.waves.spawnGroupMin, BALANCE.waves.spawnGroupMax);
    for (let i = 0; i < groupSize && this.spawnQueue.length > 0; i++) {
      if (this.aliveCount + this.pendingSpawns >= BALANCE.waves.maxConcurrent) break;
      this.telegraphSpawn(this.spawnQueue.pop()!);
    }
    this.nextGroupAt = time + BALANCE.waves.groupIntervalMs;
  }

  private telegraphSpawn(kind: EnemyKind): void {
    const generation = this.spawnGeneration;
    const pos = randomBorderSpawn(
      BALANCE.world.width,
      BALANCE.world.height,
      this.player.x,
      this.player.y,
      BALANCE.waves.minSpawnDistFromPlayer
    );
    this.pendingSpawns++;

    const color =
      kind === "slime" ? 0x9bd36d : kind === "bat" ? 0xb99ade : kind === "golem" ? 0xc49a68 : 0xff6a2d;
    const markerRadius = kind === "boss" ? 38 : 22;
    const marker = this.scene.add
      .circle(pos.x, pos.y, markerRadius, color, 0.12)
      .setStrokeStyle(kind === "boss" ? 4 : 2, color, 0.8)
      .setDepth(-1);
    this.spawnMarkers.add(marker);
    this.scene.tweens.add({
      targets: marker,
      scale: 10 / markerRadius,
      alpha: 0.75,
      duration: BALANCE.waves.spawnTelegraphMs,
      ease: "Sine.easeIn",
      onComplete: () => {
        this.spawnMarkers.delete(marker);
        marker.destroy();
        if (generation !== this.spawnGeneration) return;
        this.pendingSpawns--;
        const enemy = this.enemies.get(pos.x, pos.y) as Enemy | null;
        if (!enemy) return;
        enemy.spawn(kind, pos.x, pos.y, this.player, hpScale(this.wave), damageScale(this.wave));
      },
    });
  }

  private startUpgrade(): void {
    this.phase = "upgrade";
    this.player.regenEnabled = true;
    this.scene.events.emit(EV.WAVE_CLEARED, this.wave);
    this.requestUpgrade(this.wave, isBossWave(this.wave));
  }

  continueAfterUpgrade(): void {
    this.startInterlude(this.scene.time.now);
  }

  private startInterlude(time: number): void {
    this.phase = "interlude";
    this.player.regenEnabled = true;
    this.interludeEndsAt = time + BALANCE.waves.interWaveMs;
    this.bellRung = false;
  }

  private handleInterlude(time: number): void {
    if (!this.bellRung && time >= this.interludeEndsAt - BALANCE.waves.bellLeadMs) {
      this.bellRung = true;
      this.scene.events.emit(EV.BELL, this.wave + 1);
    }
    if (time >= this.interludeEndsAt) {
      this.beginWave(this.wave + 1);
    }
  }
}
