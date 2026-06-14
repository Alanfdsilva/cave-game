import Phaser from "phaser";
import { BALANCE } from "../config/balance";
import { EV } from "../config/events";

type SkillKey = "Q" | "E" | "SPACE";

export class AudioSystem {
  private context?: AudioContext;
  private master?: GainNode;
  private lastHp: number = BALANCE.player.maxHp;
  private started = false;

  constructor(private scene: Phaser.Scene) {
    scene.input.once("pointerdown", this.start, this);
    scene.input.keyboard?.once("keydown", this.start, this);
    scene.events.on(EV.HP_CHANGED, this.onHpChanged, this);
    scene.events.on(EV.ENEMY_HIT, this.onEnemyHit, this);
    scene.events.on(EV.ENEMY_KILLED, this.onEnemyKilled, this);
    scene.events.on(EV.SKILL_USED, this.onSkillUsed, this);
    scene.events.on(EV.WAVE_STARTED, this.onWaveStarted, this);
    scene.events.on(EV.BELL, this.onBell, this);
    scene.events.on(EV.BOSS_SPAWNED, this.onBossSpawned, this);
    scene.events.on(EV.BOSS_SLAM, this.onBossSlam, this);
    scene.events.on(EV.BOSS_DEFEATED, this.onBossDefeated, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
  }

  private start(): void {
    if (this.started) return;
    this.started = true;
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = BALANCE.audio.masterVolume;
    this.master.connect(this.context.destination);
    void this.context.resume();
    this.startAmbient();
  }

  private startAmbient(): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;

    const ambientGain = context.createGain();
    ambientGain.gain.value = BALANCE.audio.ambientVolume;
    ambientGain.connect(master);

    const low = context.createOscillator();
    low.type = "sine";
    low.frequency.value = 110;
    low.connect(ambientGain);

    const high = context.createOscillator();
    high.type = "triangle";
    high.frequency.value = 165;
    const highGain = context.createGain();
    highGain.gain.value = 0.18;
    high.connect(highGain);
    highGain.connect(ambientGain);

    const lfo = context.createOscillator();
    const lfoGain = context.createGain();
    lfo.frequency.value = 0.08;
    lfoGain.gain.value = BALANCE.audio.ambientVolume * 0.35;
    lfo.connect(lfoGain);
    lfoGain.connect(ambientGain.gain);

    low.start();
    high.start();
    lfo.start();
  }

  private tone(frequency: number, durationMs: number, type: OscillatorType, volume: number, endFrequency = frequency): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master || context.state === "closed") return;

    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + durationMs / 1000);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(now);
    oscillator.stop(now + durationMs / 1000);
  }

  private onHpChanged(hp: number): void {
    if (hp < this.lastHp) this.tone(150, 130, "square", 0.12, 90);
    this.lastHp = hp;
  }

  private onEnemyKilled(): void {
    this.tone(440, 90, "triangle", 0.08, 660);
  }

  private onEnemyHit(damage: number): void {
    this.tone(damage >= 20 ? 340 : 280, 55, "square", 0.035, 220);
  }

  private onSkillUsed(key: SkillKey): void {
    if (key === "Q") this.tone(240, 220, "sawtooth", 0.08, 520);
    if (key === "E") this.tone(180, 320, "triangle", 0.07, 260);
    if (key === "SPACE") this.tone(520, 120, "sine", 0.1, 220);
  }

  private onWaveStarted(): void {
    this.tone(220, 260, "sine", 0.07, 330);
  }

  private onBell(): void {
    this.tone(660, 500, "sine", 0.08, 880);
  }

  private onBossSpawned(): void {
    this.tone(90, 700, "sawtooth", 0.11, 48);
  }

  private onBossSlam(): void {
    this.tone(70, 260, "square", 0.13, 35);
  }

  private onBossDefeated(): void {
    this.tone(180, 600, "triangle", 0.1, 720);
  }

  private destroy(): void {
    this.scene.events.off(EV.HP_CHANGED, this.onHpChanged, this);
    this.scene.events.off(EV.ENEMY_HIT, this.onEnemyHit, this);
    this.scene.events.off(EV.ENEMY_KILLED, this.onEnemyKilled, this);
    this.scene.events.off(EV.SKILL_USED, this.onSkillUsed, this);
    this.scene.events.off(EV.WAVE_STARTED, this.onWaveStarted, this);
    this.scene.events.off(EV.BELL, this.onBell, this);
    this.scene.events.off(EV.BOSS_SPAWNED, this.onBossSpawned, this);
    this.scene.events.off(EV.BOSS_SLAM, this.onBossSlam, this);
    this.scene.events.off(EV.BOSS_DEFEATED, this.onBossDefeated, this);
    if (this.context && this.context.state !== "closed") void this.context.close();
  }
}
