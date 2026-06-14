import { describe, expect, it } from "vitest";
import {
  BALANCE,
  bossAttackForDistance,
  bossPhaseForHealth,
  bossPhaseTuning,
  compositionForWave,
  damageScale,
  hpScale,
  isBossWave,
  shouldBossGrabAfterJump,
  classCanUse,
} from "./balance";

describe("wave balance", () => {
  it("uses the authored compositions through wave 10", () => {
    expect(compositionForWave(1)).toEqual({ slime: 4, bat: 0, golem: 0 });
    expect(compositionForWave(10)).toEqual({ slime: 8, bat: 7, golem: 3 });
  });

  it("reuses wave 10 composition after wave 10", () => {
    expect(compositionForWave(25)).toEqual(compositionForWave(10));
  });

  it("scales hp and damage only for procedural waves", () => {
    expect(hpScale(10)).toBe(1);
    expect(damageScale(10)).toBe(1);
    expect(hpScale(12)).toBeCloseTo(1.2);
    expect(damageScale(12)).toBeCloseTo(1.1);
  });

  it("marks waves 5, 10 and 15 as boss waves", () => {
    expect([1, 4, 5, 10, 15, 16].filter(isBossWave)).toEqual([5, 10, 15]);
  });

  it("selects spin nearby, jump at medium range and rock from far away", () => {
    expect(bossAttackForDistance(100)).toBe("spin");
    expect(bossAttackForDistance(400)).toBe("jump");
    expect(bossAttackForDistance(800)).toBe("rock");
  });

  it("attempts a grab after jumping only outside spin range", () => {
    expect(shouldBossGrabAfterJump(100)).toBe(false);
    expect(shouldBossGrabAfterJump(240)).toBe(true);
    expect(shouldBossGrabAfterJump(600)).toBe(false);
  });

  it("changes boss phase at 66% and 33% health", () => {
    expect(bossPhaseForHealth(100, 100)).toBe(1);
    expect(bossPhaseForHealth(66, 100)).toBe(1);
    expect(bossPhaseForHealth(65, 100)).toBe(2);
    expect(bossPhaseForHealth(33, 100)).toBe(3);
  });

  it("unlocks abilities and accelerates the final phase", () => {
    expect(bossPhaseTuning(1).jumpEnabled).toBe(false);
    expect(bossPhaseTuning(2).grabEnabled).toBe(true);
    expect(bossPhaseTuning(3).rockFlightMs).toBeLessThan(bossPhaseTuning(2).rockFlightMs);
    expect(bossPhaseTuning(3).rockRadius).toBeGreaterThan(bossPhaseTuning(2).rockRadius);
  });
});

describe("character loadouts", () => {
  it("mantem o mago leve e libera armamento completo para o veterano", () => {
    expect(classCanUse("mage", "twoHanded")).toBe(false);
    expect(classCanUse("rifleman", "twoHanded")).toBe(true);
    expect(BALANCE.classes.rifleman.startingLoadout.ranged).toBe("m4a4");
  });
});
