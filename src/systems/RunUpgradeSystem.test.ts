import { describe, expect, it } from "vitest";
import type { Player } from "../entities/Player";
import {
  createRunModifiers,
  pickUpgradeChoices,
  RunUpgradeSystem,
  UPGRADE_CATALOG,
} from "./RunUpgradeSystem";

describe("run upgrades", () => {
  it("starts with neutral modifiers", () => {
    expect(createRunModifiers()).toEqual({
      moveSpeed: 1,
      basicDamage: 1,
      basicFireRate: 1,
      fireballDamage: 1,
      cooldown: 1,
      trailDamage: 1,
      regenBonus: 0,
    });
  });

  it("picks three unique choices", () => {
    const choices = pickUpgradeChoices(3, () => 0);
    expect(choices).toHaveLength(3);
    expect(new Set(choices.map((choice) => choice.id)).size).toBe(3);
    expect(choices.every((choice) => UPGRADE_CATALOG.includes(choice))).toBe(true);
  });

  it("stacks multiplicative upgrades", () => {
    const modifiers = createRunModifiers();
    const player = { increaseMaxHp: () => {} } as unknown as Player;
    const upgrades = new RunUpgradeSystem(player, modifiers);
    upgrades.apply("sparkDamage");
    upgrades.apply("sparkDamage");
    expect(modifiers.basicDamage).toBeCloseTo(1.5625);
    expect(upgrades.level("sparkDamage")).toBe(2);
  });

  it("applies vitality through the player", () => {
    let applied: [number, number] | undefined;
    const player = {
      increaseMaxHp: (amount: number, heal: number) => {
        applied = [amount, heal];
      },
    } as unknown as Player;
    const upgrades = new RunUpgradeSystem(player, createRunModifiers());
    upgrades.apply("vitality");
    expect(applied).toEqual([20, 20]);
  });
});
