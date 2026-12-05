import Phaser from 'phaser';
import {
  createWeatherDrops,
  stepWeatherDrops,
  type WeatherDrop,
  type WeatherKind,
} from '../systems/weather.ts';

export type WeatherMood = 'day' | 'sunset' | 'night';

export interface WeatherLayerOptions {
  onDropHit?: (x: number, y: number) => void;
  depth?: number;
  maxY?: number;
  width?: number;
  height?: number;
  mood?: WeatherMood;
  initialWeather?: WeatherKind;
}

interface SplashTick {
  x: number;
  y: number;
  age: number;
  life: number;
}

const DEFAULT_W = 480;
const DEFAULT_H = 270;
const DEFAULT_DEPTH = 388;
const MAX_SPLASHES = 40;

const LEAF_COLORS = [0xa5bf54, 0xdba04b, 0xc97842] as const;
const LEAF_HIGHLIGHTS = [0xcbe07e, 0xf2cc7e, 0xe8a468] as const;
const PETAL_COLORS = [0xffc8dc, 0xf79ec0, 0xffe4ee] as const;
const PETAL_SHADE = 0xd46e98;

/**
 * Crisp integer-snapped pixel weather overlay (sunbeams & pollen, oak-leaf breeze
 * with wind wisps, sakura petals, and slanted drizzle with micro-splash ticks).
 */
export class WeatherLayer {
  private readonly scene: Phaser.Scene;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly width: number;
  private readonly height: number;
  private readonly maxY: number;
  private readonly pinSurfaceBand: boolean;
  private readonly onDropHit?: (x: number, y: number) => void;

  private kind: WeatherKind;
  private mood: WeatherMood;
  private drops: WeatherDrop[] = [];
  private splashes: SplashTick[] = [];
  private destroyed = false;

  private readonly handleShutdown = (): void => {
    this.destroy();
  };

  constructor(scene: Phaser.Scene, options: WeatherLayerOptions = {}) {
    this.scene = scene;
    this.width = Math.max(1, Math.round(options.width ?? DEFAULT_W));
    this.height = Math.max(1, Math.round(options.height ?? DEFAULT_H));
    this.maxY = Math.max(16, Math.min(this.height, Math.round(options.maxY ?? this.height)));
    // In cross-section scenes (e.g. FishingScene with maxY ~= 138), pin drizzle hits onto the waterline
    this.pinSurfaceBand = this.maxY < this.height * 0.72;
    this.onDropHit = options.onDropHit;
    this.kind = options.initialWeather ?? 'clear';
    this.mood = options.mood ?? 'sunset';

    this.gfx = scene.add.graphics().setDepth(options.depth ?? DEFAULT_DEPTH).setScrollFactor(0);
    this.resetDrops();

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown);
  }

  public setWeather(kind: WeatherKind): void {
    if (this.destroyed || this.kind === kind) return;
    this.kind = kind;
    this.splashes = [];
    this.resetDrops();
  }

  public getWeather(): WeatherKind {
    return this.kind;
  }

  public setMood(mood: WeatherMood): void {
    this.mood = mood;
  }

  public update(timeSec: number, dt: number): void {
    if (this.destroyed) return;
    const safeDt = dt > 0 ? Math.min(dt, 0.1) : 0;

    stepWeatherDrops(
      this.drops,
      this.kind,
      this.width,
      this.maxY,
      safeDt,
      (hx, hy) => this.recordSplash(hx, hy),
    );

    if (this.kind === 'drizzle' && this.pinSurfaceBand) {
      this.enforceSurfaceBand();
    }

    this.stepSplashes(safeDt);
    this.render(timeSec);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene.events?.off(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown);
    this.gfx.destroy();
    this.drops = [];
    this.splashes = [];
  }

  private resetDrops(): void {
    this.drops = createWeatherDrops(this.kind, this.width, this.maxY);
    if (this.kind === 'drizzle' && this.pinSurfaceBand) {
      this.enforceSurfaceBand();
    }
  }

  private enforceSurfaceBand(): void {
    const minBand = Math.max(8, this.maxY - 4);
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (d.hitY === undefined || d.hitY < minBand || d.hitY > this.maxY) {
        d.hitY = minBand + ((d.phase * 1.27) % 1) * (this.maxY - minBand);
      }
    }
  }

  private recordSplash(x: number, y: number): void {
    const sx = Math.round(x);
    const sy = Math.round(Math.min(this.maxY, y));
    if (this.splashes.length >= MAX_SPLASHES) {
      this.splashes.shift();
    }
    this.splashes.push({ x: sx, y: sy, age: 0, life: 0.18 });
    this.onDropHit?.(sx, sy);
  }

  private stepSplashes(dt: number): void {
    if (this.splashes.length === 0 || dt <= 0) return;
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      this.splashes[i].age += dt;
      if (this.splashes[i].age >= this.splashes[i].life) {
        this.splashes.splice(i, 1);
      }
    }
  }

  private render(timeSec: number): void {
    const g = this.gfx;
    g.clear();

    switch (this.kind) {
      case 'clear':
        this.drawSunbeams(timeSec);
        this.drawPollen(timeSec);
        break;
      case 'breeze':
        this.drawBreeze();
        break;
      case 'petals':
        this.drawPetals();
        break;
      case 'drizzle':
        this.drawDrizzle();
        this.drawSplashes();
        break;
    }
  }

  private drawSunbeams(timeSec: number): void {
    if (this.mood === 'night') return;
    const g = this.gfx;
    const warmColor = this.mood === 'sunset' ? 0xffe2a3 : 0xfff8d6;
    const baseAlpha = this.mood === 'sunset' ? 0.048 : 0.036;
    const bottomY = Math.min(this.maxY, this.height);
    const slant = Math.round(bottomY * 0.34);

    // 3 gentle diagonal shafts angled down-left from the upper-right sky
    const shafts: readonly [number, number, number][] = [
      [Math.round(this.width * 0.50), 34, 0.0],
      [Math.round(this.width * 0.68), 48, 1.7],
      [Math.round(this.width * 0.85), 28, 3.2],
    ];

    for (let i = 0; i < shafts.length; i++) {
      const [topX, beamW, offset] = shafts[i];
      const pulse = 0.78 + 0.22 * Math.sin(timeSec * 0.55 + offset);
      const drift = Math.round(Math.sin(timeSec * 0.28 + offset) * 3);
      const x0 = topX + drift;
      const x1 = x0 + beamW;
      const bx0 = x0 - slant;
      const bx1 = x1 - slant + 10;

      g.fillStyle(warmColor, baseAlpha * pulse);
      g.fillPoints(
        [
          { x: x0, y: 0 },
          { x: x1, y: 0 },
          { x: bx1, y: bottomY },
          { x: bx0, y: bottomY },
        ],
        true,
      );

      // Narrow soft inner highlight shaft
      const inset = Math.floor(beamW * 0.28);
      g.fillStyle(0xfffbe0, baseAlpha * 0.52 * pulse);
      g.fillPoints(
        [
          { x: x0 + inset, y: 0 },
          { x: x1 - inset, y: 0 },
          { x: bx1 - inset, y: bottomY },
          { x: bx0 + inset, y: bottomY },
        ],
        true,
      );
    }
  }

  private drawPollen(timeSec: number): void {
    const g = this.gfx;
    const isNight = this.mood === 'night';
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      const px = Math.round(d.x);
      const py = Math.round(d.y);
      if (px < 0 || px >= this.width || py < 0 || py > this.maxY) continue;
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 2.1 + d.phase);
      const color = isNight
        ? (d.variant === 0 ? 0xd8f0ff : 0xfff09c)
        : (d.variant === 0 ? 0xfff5be : 0xffe28a);
      const size = d.len >= 2 ? 2 : 1;
      g.fillStyle(color, d.alpha * pulse);
      g.fillRect(px, py, size, size);
    }
  }

  private drawBreeze(): void {
    const g = this.gfx;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      const px = Math.round(d.x);
      const py = Math.round(d.y);
      if (py < -4 || py > this.maxY) continue;

      if (d.variant === 3) {
        // Faint horizontal pixel wind-streak wisp with tiny stepped tail
        const len = Math.max(8, Math.round(d.len));
        const segA = Math.floor(len * 0.6);
        const segB = Math.max(2, len - segA - 2);
        const wispColor = this.mood === 'night' ? 0xb8d4e8 : 0xfff4de;
        g.fillStyle(wispColor, d.alpha);
        g.fillRect(px, py, segA, 1);
        g.fillRect(px + segA + 2, py + (Math.sin(d.phase) > 0 ? -1 : 0), segB, 1);
        // Subtle 1px wispy curl at trailing tip
        g.fillStyle(wispColor, d.alpha * 0.6);
        g.fillRect(px - 2, py - 1, 2, 1);
        continue;
      }

      if (px < -4 || px > this.width + 4) continue;
      const colorIdx = (d.variant ?? 0) % LEAF_COLORS.length;
      const bodyColor = LEAF_COLORS[colorIdx];
      const hiColor = LEAF_HIGHLIGHTS[colorIdx];
      const tilt = Math.sin(d.phase);

      g.fillStyle(bodyColor, d.alpha);
      if (Math.abs(tilt) < 0.35) {
        // Flat horizontal tumbling oak leaf
        g.fillRect(px, py, 4, 2);
        g.fillStyle(hiColor, d.alpha);
        g.fillRect(px + 1, py, 2, 1);
      } else if (tilt >= 0.35) {
        // Diagonal down-right pixel leaf silhouette
        g.fillRect(px, py, 2, 2);
        g.fillRect(px + 2, py + 1, 2, 2);
        g.fillStyle(hiColor, d.alpha);
        g.fillRect(px + 1, py, 1, 1);
      } else {
        // Diagonal up-right pixel leaf silhouette
        g.fillRect(px, py + 1, 2, 2);
        g.fillRect(px + 2, py, 2, 2);
        g.fillStyle(hiColor, d.alpha);
        g.fillRect(px + 2, py, 1, 1);
      }
    }
  }

  private drawPetals(): void {
    const g = this.gfx;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      const px = Math.round(d.x);
      const py = Math.round(d.y);
      if (px < -4 || px > this.width + 4 || py < -4 || py > this.maxY) continue;

      const bodyColor = PETAL_COLORS[(d.variant ?? 0) % PETAL_COLORS.length];
      const flip = Math.sin(d.phase * 1.25);

      g.fillStyle(bodyColor, d.alpha);
      if (flip > 0.38) {
        g.fillRect(px, py, 3, 2);
        g.fillStyle(PETAL_SHADE, d.alpha * 0.75);
        g.fillRect(px + 2, py + 1, 1, 1);
      } else if (flip < -0.38) {
        g.fillRect(px, py, 2, 3);
        g.fillStyle(PETAL_SHADE, d.alpha * 0.75);
        g.fillRect(px + 1, py + 2, 1, 1);
      } else {
        // Crisp 2-step diagonal flutter
        g.fillRect(px, py, 2, 1);
        g.fillRect(px + 1, py + 1, 2, 1);
      }
    }
  }

  private drawDrizzle(): void {
    const g = this.gfx;
    const capY = this.maxY;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      const headX = Math.round(d.x);
      const headY = Math.round(d.y);
      const len = Math.max(3, Math.round(d.len));
      const isBg = d.variant === 1;
      const slantX = Math.max(1, Math.round((d.vx / Math.max(1, d.vy)) * len));

      // Draw crisp stepped 1px-wide diagonal rain streak trailing back from (headX, headY)
      const mainColor = isBg ? 0x9ec9dc : 0xd0effa;
      g.fillStyle(mainColor, d.alpha);

      const segH = Math.max(2, Math.ceil(len / (slantX + 1)));
      let drawn = 0;
      let stepIdx = 0;
      while (drawn < len) {
        const h = Math.min(segH, len - drawn);
        const sy = headY - drawn - h + 1;
        const sx = headX - stepIdx;
        if (sy <= capY && sy + h > 0 && sx >= 0 && sx < this.width) {
          const clippedTop = Math.max(0, sy);
          const clippedBottom = Math.min(capY + 1, sy + h);
          const ch = clippedBottom - clippedTop;
          if (ch > 0) {
            g.fillRect(sx, clippedTop, 1, ch);
          }
        }
        drawn += h;
        stepIdx += 1;
      }

      // Bright 1px specular tip on foreground droplets
      if (!isBg && headY >= 0 && headY <= capY && headX >= 0 && headX < this.width) {
        g.fillStyle(0xf2fdff, Math.min(0.9, d.alpha + 0.18));
        g.fillRect(headX, headY, 1, 1);
      }
    }
  }

  private drawSplashes(): void {
    const g = this.gfx;
    for (let i = 0; i < this.splashes.length; i++) {
      const sp = this.splashes[i];
      const t = sp.age / sp.life;
      const alpha = Math.max(0, (1 - t) * 0.72);
      const x = sp.x;
      const y = sp.y;

      g.fillStyle(0xe4f9ff, alpha);
      if (t < 0.34) {
        g.fillRect(x, y, 2, 1);
      } else if (t < 0.68) {
        g.fillRect(x - 1, y, 3, 1);
        g.fillRect(x - 2, y - 1, 1, 1);
        g.fillRect(x + 2, y - 1, 1, 1);
      } else {
        g.fillRect(x - 3, y, 1, 1);
        g.fillRect(x + 3, y, 1, 1);
      }
    }
  }
}
