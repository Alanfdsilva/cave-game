export function nextReadyAt(now: number, cooldownMs: number): number {
  return now + cooldownMs;
}

export function isCooldownReady(now: number, readyAt: number): boolean {
  return now >= readyAt;
}

export function effectiveKnockbackDistance(distancePx: number, resistance: number): number {
  const clampedResistance = Math.max(0, Math.min(1, resistance));
  return distancePx * (1 - clampedResistance);
}
