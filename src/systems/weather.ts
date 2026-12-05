export type WeatherKind = 'clear' | 'breeze' | 'petals' | 'drizzle';

export const WEATHER_ORDER: readonly WeatherKind[] = ['clear', 'breeze', 'petals', 'drizzle'];

export interface WeatherDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  kind: WeatherKind;
  phase: number;
  alpha: number;
  /** Optional target ground/water landing Y used by `drizzle` drops. */
  hitY?: number;
  /** Optional visual sub-variant (e.g. background vs foreground drop, leaf tint vs wind streak). */
  variant?: number;
}

const WIND_MULTIPLIERS: Record<WeatherKind, number> = {
  clear: 1.0,
  breeze: 2.1,
  petals: 1.5,
  drizzle: 1.35,
};

const WEATHER_LABELS: Record<'en' | 'vi', Record<WeatherKind, string>> = {
  en: {
    clear: 'CLEAR',
    breeze: 'BREEZE',
    petals: 'PETALS',
    drizzle: 'DRIZZLE',
  },
  vi: {
    clear: 'TRỜI QUANG',
    breeze: 'GIÓ NHẸ',
    petals: 'HOA RƠI',
    drizzle: 'MƯA PHÙN',
  },
};

const WEATHER_COUNTS: Record<WeatherKind, number> = {
  clear: 10,
  breeze: 18,
  petals: 22,
  drizzle: 52,
};

const BREEZE_STREAK_COUNT = 5;
const TWO_PI = Math.PI * 2;

export function nextWeather(cur: WeatherKind): WeatherKind {
  const idx = WEATHER_ORDER.indexOf(cur);
  if (idx < 0) return WEATHER_ORDER[0];
  return WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
}

export function getWeatherWindMultiplier(kind: WeatherKind): number {
  return WIND_MULTIPLIERS[kind];
}

export function getWeatherLabel(kind: WeatherKind, lang: 'en' | 'vi'): string {
  return WEATHER_LABELS[lang][kind];
}

export function getWeatherMist(kind: WeatherKind): number {
  return kind === 'drizzle' ? 0.22 : 0;
}

function rollHitY(height: number, rng: () => number): number {
  return height * (0.44 + rng() * 0.54);
}

function fallbackHitY(phase: number, height: number): number {
  const frac = Math.abs(Math.sin(phase * 12.9898)) % 1;
  return height * (0.44 + frac * 0.54);
}

function makeDrop(
  kind: WeatherKind,
  index: number,
  width: number,
  height: number,
  rng: () => number,
): WeatherDrop {
  switch (kind) {
    case 'drizzle': {
      const len = 5 + Math.floor(rng() * 5); // 5..9 px crisp slanted streaks
      const isBg = rng() < 0.36;
      return {
        x: rng() * (width + 48) - 48,
        y: rng() * height,
        vx: (isBg ? 32 : 40) + rng() * 16,
        vy: (isBg ? 175 : 205) + rng() * 52,
        len: isBg ? Math.max(4, len - 1) : len,
        kind,
        phase: rng() * TWO_PI,
        alpha: isBg ? 0.34 + rng() * 0.16 : 0.48 + rng() * 0.24,
        hitY: rollHitY(height, rng),
        variant: isBg ? 1 : 0,
      };
    }

    case 'petals': {
      return {
        x: rng() * width,
        y: rng() * height,
        vx: 16 + rng() * 15,
        vy: 13 + rng() * 12,
        len: 2 + Math.floor(rng() * 2), // 2..3 px sakura petals
        kind,
        phase: rng() * TWO_PI,
        alpha: 0.72 + rng() * 0.26,
        variant: index % 3,
      };
    }

    case 'breeze': {
      const isStreak = index < BREEZE_STREAK_COUNT;
      if (isStreak) {
        return {
          x: rng() * width,
          y: 12 + rng() * Math.max(8, height - 24),
          vx: 88 + rng() * 48,
          vy: -2 + rng() * 4,
          len: 14 + Math.floor(rng() * 14), // 14..27 px faint wind-streak wisp
          kind,
          phase: rng() * TWO_PI,
          alpha: 0.15 + rng() * 0.14,
          variant: 3,
        };
      }
      return {
        x: rng() * width,
        y: rng() * height,
        vx: 34 + rng() * 26,
        vy: 14 + rng() * 14,
        len: 3 + Math.floor(rng() * 2), // 3..4 px oak leaves
        kind,
        phase: rng() * TWO_PI,
        alpha: 0.74 + rng() * 0.22,
        variant: index % 3,
      };
    }

    case 'clear': {
      return {
        x: rng() * width,
        y: 8 + rng() * Math.max(8, height - 16),
        vx: 2.5 + rng() * 5,
        vy: -(1.2 + rng() * 3.2),
        len: rng() < 0.35 ? 2 : 1, // tiny sunlit pollen motes
        kind,
        phase: rng() * TWO_PI,
        alpha: 0.28 + rng() * 0.36,
        variant: index % 2,
      };
    }
  }
}

export function createWeatherDrops(
  kind: WeatherKind,
  width: number,
  height: number,
  rng: () => number = Math.random,
): WeatherDrop[] {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const count = WEATHER_COUNTS[kind];
  const drops: WeatherDrop[] = [];
  for (let i = 0; i < count; i++) {
    drops.push(makeDrop(kind, i, safeW, safeH, rng));
  }
  return drops;
}

export function stepWeatherDrops(
  drops: WeatherDrop[],
  kind: WeatherKind,
  width: number,
  height: number,
  dt: number,
  onSurfaceHit?: (x: number, y: number) => void,
  rng: () => number = Math.random,
): void {
  if (!(dt > 0) || width <= 0 || height <= 0) return;
  const safeDt = Math.min(dt, 0.1);

  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];

    switch (kind) {
      case 'drizzle': {
        d.x += d.vx * safeDt;
        d.y += d.vy * safeDt;

        const targetY = Math.min(height, d.hitY ?? fallbackHitY(d.phase, height));
        if (d.y >= targetY) {
          if (d.x >= 0 && d.x <= width) {
            onSurfaceHit?.(d.x, targetY);
          }
          d.x = rng() * (width + 48) - 48;
          d.y = -d.len - rng() * 20;
          d.hitY = rollHitY(height, rng);
        } else if (d.x > width + 14) {
          d.x -= width + 28;
        } else if (d.x < -56) {
          d.x += width + 64;
        }
        break;
      }

      case 'petals': {
        d.phase = (d.phase + safeDt * 2.6) % TWO_PI;
        const swayX = Math.sin(d.phase) * 14 + Math.cos(d.phase * 0.5) * 6;
        const flutterY = Math.cos(d.phase * 1.4) * 5.5;
        d.x += (d.vx + swayX) * safeDt;
        d.y += Math.max(4, d.vy + flutterY) * safeDt;

        if (d.y > height + 6) {
          d.y = -4 - rng() * 14;
          d.x = rng() * (width + 24) - 24;
        }
        if (d.x > width + 8) {
          d.x = -6;
          d.y = rng() * height * 0.85;
        } else if (d.x < -12) {
          d.x = width + 4;
        }
        break;
      }

      case 'breeze': {
        if (d.variant === 3) {
          d.phase = (d.phase + safeDt * 4.2) % TWO_PI;
          d.x += d.vx * safeDt;
          d.y += (d.vy + Math.sin(d.phase) * 4.5) * safeDt;
          if (d.x > width + d.len + 10) {
            d.x = -d.len - rng() * 42;
            d.y = 12 + rng() * Math.max(8, height - 24);
          }
          if (d.y < 6) d.y = 6;
          if (d.y > height - 6) d.y = height - 6;
        } else {
          d.phase = (d.phase + safeDt * 3.8) % TWO_PI;
          const gustX = Math.sin(d.phase * 0.8) * 14;
          const dipY = Math.sin(d.phase * 1.7) * 9;
          d.x += (d.vx + gustX) * safeDt;
          d.y += (d.vy + dipY) * safeDt;

          if (d.x > width + 10) {
            d.x = -8 - rng() * 16;
            d.y = rng() * height * 0.9;
          }
          if (d.y > height + 8) {
            d.y = -6 - rng() * 12;
            d.x = rng() * width * 0.85;
          } else if (d.y < -14) {
            d.y = height * 0.15;
          }
        }
        break;
      }

      case 'clear': {
        d.phase = (d.phase + safeDt * 1.35) % TWO_PI;
        d.x += (d.vx + Math.sin(d.phase) * 3.8) * safeDt;
        d.y += (d.vy + Math.cos(d.phase * 0.9) * 2.4) * safeDt;

        if (d.x > width + 4) d.x = -3;
        if (d.x < -4) d.x = width + 3;
        if (d.y < -4) {
          d.y = height + 2;
          d.x = rng() * width;
        } else if (d.y > height + 4) {
          d.y = -2;
          d.x = rng() * width;
        }
        break;
      }
    }
  }
}
