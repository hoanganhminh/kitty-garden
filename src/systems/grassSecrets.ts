export type GrassSecretKind = 'coin' | 'beetle' | 'catnip';

export interface GrassSecret {
  id: number;
  x: number;
  y: number;
  kind: GrassSecretKind;
  value: number;
  phase: number;
  life: number;
}

export const MIN_SECRET_SPACING = 26;
export const DEFAULT_SECRET_COLLECT_RADIUS = 18;
export const DEFAULT_SECRET_LIFE = 18;

const TWO_PI = Math.PI * 2;

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value >= 1) return 0.999999;
  return value;
}

/**
 * Spawns a hidden shimmering secret inside a tall-grass candidate tuft that is
 * at least 26px away from every active secret.
 * Drop rates: coin 55% (8..14g), beetle 30% (15g), catnip 15% (20 mood/bond).
 */
export function spawnGrassSecret(
  id: number,
  candidates: readonly { x: number; y: number }[],
  existing: readonly GrassSecret[],
  rng: () => number = Math.random,
): GrassSecret | null {
  if (candidates.length === 0) return null;

  const minDistSq = MIN_SECRET_SPACING * MIN_SECRET_SPACING;
  const eligible: { x: number; y: number }[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    let clear = true;
    for (let j = 0; j < existing.length; j++) {
      const e = existing[j];
      const dx = c.x - e.x;
      const dy = c.y - e.y;
      if (dx * dx + dy * dy < minDistSq) {
        clear = false;
        break;
      }
    }
    if (clear) eligible.push(c);
  }

  if (eligible.length === 0) return null;

  const pickIdx = Math.floor(clampUnit(rng()) * eligible.length);
  const spot = eligible[pickIdx];
  const roll = clampUnit(rng());

  let kind: GrassSecretKind;
  let value: number;
  if (roll < 0.55) {
    kind = 'coin';
    value = 8 + Math.floor(clampUnit(rng()) * 7); // 8..14 inclusive
  } else if (roll < 0.85) {
    kind = 'beetle';
    value = 15;
  } else {
    kind = 'catnip';
    value = 20;
  }

  return {
    id,
    x: spot.x,
    y: spot.y,
    kind,
    value,
    phase: clampUnit(rng()) * TWO_PI,
    life: DEFAULT_SECRET_LIFE,
  };
}

/**
 * Removes and returns the first secret within `radius` px (default 18px) of `(x, y)`.
 */
export function tryCollectGrassSecret(
  secrets: GrassSecret[],
  x: number,
  y: number,
  radius = DEFAULT_SECRET_COLLECT_RADIUS,
): GrassSecret | null {
  if (!(radius >= 0) || secrets.length === 0) return null;
  const rSq = radius * radius;
  for (let i = 0; i < secrets.length; i++) {
    const s = secrets[i];
    const dx = s.x - x;
    const dy = s.y - y;
    if (dx * dx + dy * dy <= rSq) {
      return secrets.splice(i, 1)[0] ?? null;
    }
  }
  return null;
}

/**
 * Advances remaining lifetimes and removes expired tall-grass secrets in place.
 */
export function stepGrassSecrets(secrets: GrassSecret[], dt: number): number {
  if (!(dt > 0) || secrets.length === 0) return 0;
  let expired = 0;
  for (let i = secrets.length - 1; i >= 0; i--) {
    secrets[i].life -= dt;
    if (secrets[i].life <= 0) {
      secrets.splice(i, 1);
      expired += 1;
    }
  }
  return expired;
}
