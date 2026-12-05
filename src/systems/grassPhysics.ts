export interface GrassTuftState {
  x: number;
  y: number;
  variant: number;
  lean: number; // horizontal top skew in px (-6..6)
  leanVel: number;
  trample: number; // 0..1 squash amount
  phase: number;
  lastRustleTime: number;
}

export interface GrassPusher {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export function createGrassTuft(x: number, y: number, variant: number): GrassTuftState {
  return {
    x,
    y,
    variant,
    lean: 0,
    leanVel: 0,
    trample: 0,
    phase: x * 0.075 + y * 0.055,
    lastRustleTime: -10,
  };
}

/**
 * SpriteCook-inspired Hooke's law spring simulation for Y-sorted interactive tall grass.
 * Returns number of newly triggered rustle impulses.
 */
export function stepGrassTufts(
  tufts: GrassTuftState[],
  pushers: readonly GrassPusher[],
  timeSec: number,
  dt: number,
  onRustle?: (tuft: GrassTuftState) => void,
  windMultiplier = 1,
): number {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const stiffness = 62;
  const damping = 7.5;
  let rustles = 0;

  for (let i = 0; i < tufts.length; i++) {
    const g = tufts[i];
    const wind =
      (Math.sin(timeSec * (2.1 * (0.75 + windMultiplier * 0.25)) + g.phase) * 1.45 +
        Math.sin(timeSec * 4.6 + g.x * 0.13) * 0.4) *
      windMultiplier;

    let pushed = false;
    for (let p = 0; p < pushers.length; p++) {
      const e = pushers[p];
      const dx = g.x - e.x;
      const dy = g.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist < e.radius) {
        const proximity = 1 - dist / e.radius;
        const speed = Math.hypot(e.vx, e.vy);
        const dirX = dx === 0 ? (e.vx >= 0 ? 1 : -1) : Math.sign(dx);
        const pushForce = dirX * (22 + speed * 0.55) * proximity;
        g.leanVel += pushForce * safeDt * 7.5;
        g.trample = Math.min(0.42, g.trample + proximity * safeDt * 4.2);
        pushed = true;

        if (speed > 14 && timeSec - g.lastRustleTime > 0.65) {
          g.lastRustleTime = timeSec;
          rustles++;
          onRustle?.(g);
        }
      }
    }

    const force = (wind - g.lean) * stiffness - g.leanVel * damping;
    g.leanVel += force * safeDt;
    g.lean = Math.max(-6.5, Math.min(6.5, g.lean + g.leanVel * safeDt));

    if (!pushed) {
      g.trample = Math.max(0, g.trample - safeDt * 0.42);
    }
  }

  return rustles;
}
