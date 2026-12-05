import Phaser from 'phaser';

export type SkyPreset =
  | 'sunset'
  | 'day'
  | 'night'
  | 'dusk'
  | 'sakura'
  | 'volcano'
  | 'aurora'
  | 'starlight'
  | 'coral'
  | 'skypalace';

const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

const SKY_STOPS: Record<SkyPreset, [number, number, number][]> = {
  sunset: [
    [176, 67, 112],  // Twilight berry magenta
    [221, 104, 108], // Coral rose
    [244, 152, 104], // Warm peach
    [249, 198, 122], // Apricot gold
    [255, 238, 184], // Cream sun glow
  ],
  day: [
    [76, 145, 198],
    [114, 180, 218],
    [164, 212, 230],
    [216, 238, 232],
    [248, 245, 220],
  ],
  night: [
    [19, 20, 44],
    [30, 35, 70],
    [45, 56, 98],
    [64, 82, 124],
    [90, 112, 146],
  ],
  dusk: [
    [92, 54, 104],
    [152, 74, 114],
    [209, 106, 102],
    [238, 158, 106],
    [248, 212, 148],
  ],
  sakura: [
    [136, 92, 156],
    [198, 124, 168],
    [242, 168, 190],
    [252, 208, 208],
    [255, 240, 224],
  ],
  volcano: [
    [108, 36, 56],   // Caldera deep crimson-plum
    [176, 62, 62],   // Glowing ash scarlet
    [228, 102, 64],  // Molten coral-orange
    [248, 162, 78],  // Forge amber
    [255, 224, 138], // Incandescent horizon glow
  ],
  aurora: [
    [16, 22, 54],    // Polar midnight indigo
    [28, 38, 86],    // Arctic twilight violet-blue
    [46, 66, 118],   // Glacial dusk slate
    [72, 112, 150],  // Frosted fjord teal
    [118, 174, 196], // Pale ice-mist glow
  ],
  starlight: [
    [21, 14, 43],    // Deep cosmic indigo (#150e2b)
    [58, 35, 94],    // Astral violet (#3a235e)
    [126, 83, 140],  // Twilight lavender (#7e538c)
    [192, 142, 146], // Dusty rose nebula
    [245, 201, 142], // Pale peach-gold horizon (#f5c98e)
  ],
  coral: [
    [14, 77, 99],    // Deep aqua-teal (#0e4d63)
    [22, 102, 126],  // Lagoon cobalt-teal
    [28, 123, 142],  // Reef turquoise (#1c7b8e)
    [52, 152, 163],  // Sunlit aqua midwater
    [78, 179, 181],  // Seafoam glow (#4eb3b5)
  ],
  skypalace: [
    [196, 98, 92],   // Radiant rose-gold (#c4625c)
    [222, 128, 93],  // Sunset amber-coral
    [240, 157, 94],  // Warm apricot (#f09d5e)
    [255, 224, 148], // Palace gold (#ffe094)
    [255, 245, 207], // Bright cream horizon (#fff5cf)
  ],
};

/**
 * Builds (and caches) a crisp 4x4 ordered Bayer-dithered pixel sky texture matching Ref #1 & #3.
 */
export function ensureBayerSkyTexture(
  scene: Phaser.Scene,
  preset: SkyPreset,
  width = 480,
  height = 180,
  pixelStep = 1,
): string {
  const key = `bayer_sky_${preset}_${width}x${height}`;
  if (scene.textures.exists(key)) return key;

  const tex = scene.textures.createCanvas(key, width, height);
  if (!tex) return key;
  const ctx = tex.getContext();
  const img = ctx.createImageData(width, height);
  const data = img.data;
  const stops = SKY_STOPS[preset];
  const segCount = stops.length - 1;

  for (let y = 0; y < height; y++) {
    const gy = Math.floor(y / pixelStep);
    const t = Math.min(0.9999, Math.max(0, y / Math.max(1, height - 1)));
    const scaled = t * segCount;
    const idx = Math.floor(scaled);
    const frac = scaled - idx;
    const c0 = stops[idx];
    const c1 = stops[Math.min(segCount, idx + 1)];

    for (let x = 0; x < width; x++) {
      const gx = Math.floor(x / pixelStep);
      const threshold = (BAYER_4X4[(gy & 3) * 4 + (gx & 3)] + 0.5) / 16;
      const pick = frac > threshold ? c1 : c0;
      const p = (y * width + x) * 4;
      data[p] = pick[0];
      data[p + 1] = pick[1];
      data[p + 2] = pick[2];
      data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle horizontal pixel cirrus streaks (Ref #3 look)
  if (preset === 'sunset' || preset === 'sakura' || preset === 'dusk' || preset === 'volcano' || preset === 'skypalace') {
    ctx.fillStyle =
      preset === 'sakura'
        ? 'rgba(255,244,248,0.45)'
        : preset === 'volcano'
          ? 'rgba(255,198,124,0.34)'
          : preset === 'skypalace'
            ? 'rgba(255,246,204,0.48)'
            : 'rgba(255,235,190,0.42)';
    const streaks: [number, number, number, number][] = [
      [32, 26, 96, 4], [58, 30, 62, 2], [290, 20, 128, 4], [320, 24, 80, 2],
      [140, 52, 86, 2], [380, 62, 74, 2], [18, 76, 68, 2],
    ];
    for (const [sx, sy, sw, sh] of streaks) {
      if (sy < height - 12) ctx.fillRect(sx, sy, sw, sh);
    }
  } else if (preset === 'coral') {
    // Crisp stepped underwater sunlit caustic shafts streaming from the surface
    ctx.fillStyle = 'rgba(182, 248, 246, 0.14)';
    const shafts: [number, number][] = [[48, 24], [148, 34], [276, 28], [392, 22]];
    for (const [baseX, sw] of shafts) {
      for (let sy = 0; sy < height - 24; sy += 4) {
        const shift = Math.round(sy * 0.16);
        const w = Math.max(4, Math.round(sw * (1 - sy / (height * 1.4))));
        ctx.fillRect(baseX + shift, sy, w, 4);
      }
    }
  }

  // Pixel Sun / Moon orb
  const sunX = Math.round(width * 0.62);
  const sunY = Math.round(height * 0.74);
  if (preset === 'night' || preset === 'aurora' || preset === 'starlight') {
    // Twinkling stars
    const count = preset === 'starlight' ? 68 : preset === 'aurora' ? 56 : 48;
    for (let i = 0; i < count; i++) {
      ctx.fillStyle =
        preset === 'starlight'
          ? i % 3 === 0
            ? '#ffe8a3'
            : i % 3 === 1
              ? '#e5d1ff'
              : '#fff9eb'
          : preset === 'aurora'
            ? '#e8fbff'
            : '#fff5d6';
      const sx = (i * 97 + 19) % width;
      const sy = (i * 53 + 7) % Math.max(20, height - 34);
      ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
    }
    if (preset === 'night') {
      drawPixelDisc(ctx, sunX, Math.round(height * 0.34), 16, '#fff5cc');
      drawPixelDisc(ctx, sunX + 5, Math.round(height * 0.34) - 3, 14, '#1e2346');
    } else if (preset === 'starlight') {
      const mx = Math.round(width * 0.78);
      const my = Math.round(height * 0.24);
      drawPixelDisc(ctx, mx, my, 15, '#ffefc7');
      drawPixelDisc(ctx, mx - 5, my - 3, 13, '#3a235e');
    } else {
      // Crisp pale arctic crescent moon keeping upper aurora center clear
      const mx = Math.round(width * 0.16);
      const my = Math.round(height * 0.24);
      drawPixelDisc(ctx, mx, my, 12, '#eefcff');
      drawPixelDisc(ctx, mx + 4, my - 2, 10, '#1c2656');
    }
  } else if (preset === 'coral') {
    // Soft diffused underwater surface glow halo (no harsh sky sun orb)
    drawPixelDisc(ctx, Math.round(width * 0.5), 14, 48, 'rgba(196, 252, 248, 0.12)');
    drawPixelDisc(ctx, Math.round(width * 0.5), 10, 26, 'rgba(214, 255, 252, 0.18)');
  } else if (preset === 'volcano') {
    drawPixelDisc(ctx, sunX, sunY + 4, 34, 'rgba(255, 180, 86, 0.24)');
    drawPixelDisc(ctx, sunX, sunY + 4, 22, 'rgba(255, 214, 126, 0.48)');
    drawPixelDisc(ctx, sunX, sunY + 4, 14, '#fff1b8');
  } else if (preset === 'skypalace') {
    const px = Math.round(width * 0.5);
    const py = Math.round(height * 0.76);
    drawPixelDisc(ctx, px, py, 44, 'rgba(255, 244, 184, 0.26)');
    drawPixelDisc(ctx, px, py, 28, 'rgba(255, 248, 210, 0.52)');
    drawPixelDisc(ctx, px, py, 16, '#fffdf0');
  } else {
    drawPixelDisc(ctx, sunX, sunY, 30, 'rgba(255, 244, 204, 0.25)');
    drawPixelDisc(ctx, sunX, sunY, 20, 'rgba(255, 247, 214, 0.55)');
    drawPixelDisc(ctx, sunX, sunY, 13, '#fff9dc');
  }

  tex.refresh();
  return key;
}

function drawPixelDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
): void {
  ctx.fillStyle = fill;
  const step = 2;
  for (let dy = -r; dy <= r; dy += step) {
    for (let dx = -r; dx <= r; dx += step) {
      if (dx * dx + dy * dy <= r * r) {
        ctx.fillRect(cx + dx, cy + dy, step, step);
      }
    }
  }
}
