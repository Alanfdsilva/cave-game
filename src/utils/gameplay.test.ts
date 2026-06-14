import { describe, expect, it } from "vitest";
import { effectiveKnockbackDistance, isCooldownReady, nextReadyAt } from "./gameplay";

describe("cooldowns", () => {
  it("calculates readiness from timestamps", () => {
    const readyAt = nextReadyAt(1_000, 4_000);
    expect(readyAt).toBe(5_000);
    expect(isCooldownReady(4_999, readyAt)).toBe(false);
    expect(isCooldownReady(5_000, readyAt)).toBe(true);
  });
});

describe("knockback", () => {
  it("applies resistance and clamps invalid values", () => {
    expect(effectiveKnockbackDistance(150, 0.7)).toBeCloseTo(45);
    expect(effectiveKnockbackDistance(150, -1)).toBe(150);
    expect(effectiveKnockbackDistance(150, 2)).toBe(0);
  });
});
