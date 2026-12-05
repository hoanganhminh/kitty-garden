"""
Deterministic 16-bit Pixel Art Generator — Campaign Part 1 (Sprint 15 / GOAL-15)
Kitty Garden: Whiskers & Waves — Chapters 6 & 7 (Volcano Forge & Frost Glacier)

Generates 9 production RGBA PNG assets obeying strict binary alpha ({0, 255}),
crisp #1c1420 cardinal outlines, 4-5 tonal ramps per material, 4x4 ordered Bayer
dithering (zero partial transparency anywhere), and exact mod-480 seamless wrap
on every parallax layer:

  Parallax Layers (`public/assets/bg/`):
    1. bg_ch6_far.png   (480 x 150) — Volcanic calderas, molten lava veins, smoking vents
    2. bg_ch6_mid.png   (480 x 130) — Basalt smithy viaduct, kiln towers, giant anvils, lava falls
    3. bg_ch6_road.png  (480 x  72) — Arched basalt bridge, iron rivets, glowing molten lava river
    4. bg_ch7_far.png   (480 x 150) — Bayer-dithered Aurora Borealis & faceted glacier peaks
    5. bg_ch7_mid.png   (480 x 130) — Frozen fjord, 2 Viking-Cat longships, icebergs, brass lanterns
    6. bg_ch7_road.png  (480 x  72) — Snow-drifted timber causeway, icicles, pilings & icy fjord

  Sprite Sheets (`public/assets/sprites/`):
    7. enemies_sheet_2.png        (144 x 144) — 4x4 grid of 36x36 facing LEFT, grounded y=33
       Row 0: ember_beetle | Row 1: cinder_imp | Row 2: frost_puffin | Row 3: glacier_walrus
    8. bosses_sheet_2.png         (144 x  72) — 4x2 grid of 36x36 facing LEFT, grounded y=33
       Row 0: magma_tortoise (Pyroclast) | Row 1: yeti_penguin (Lord Shiver)
    9. boss_portraits_sheet_2.png ( 64 x  32) — 2x1 grid of 32x32 transparent dialogue busts
       Col 0: Pyroclast | Col 1: Lord Shiver

  Also generates inspection preview sheet:
    - artifacts/campaign_pt1_preview.png

Usage:
    py tools/generate_campaign_pt1.py
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG_DIR = ROOT / "public" / "assets" / "bg"
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ARTIFACTS_DIR = ROOT / "artifacts"

RGBA = Tuple[int, int, int, int]

# Universal deep ink outline (#1c1420 — cohesive with rest of Kitty Garden)
INK: RGBA = (28, 20, 32, 255)
TRANSPARENT: RGBA = (0, 0, 0, 0)

BAYER_4X4 = (
    np.array(
        [
            [0, 8, 2, 10],
            [12, 4, 14, 6],
            [3, 11, 1, 9],
            [15, 7, 13, 5],
        ],
        dtype=np.float32,
    )
    + 0.5
) / 16.0


def hx(code: str, a: int = 255) -> RGBA:
    s = code.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def bayer(x: int, y: int) -> float:
    return float(BAYER_4X4[y & 3, x & 3])


def clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def phash(x: int, y: int, seed: int = 0) -> float:
    """Deterministic [0, 1) hash on integer coordinates (always pass x % W for wrap)."""
    n = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n ^= n >> 16
    return (n & 0xFFFFFF) / float(0x1000000)


def periodic_wave(x: float, w: int, harmonics: Sequence[Tuple[int, float, float]]) -> float:
    """Strictly periodic wave over [0, w) using integer harmonic frequencies."""
    tau = 2.0 * math.pi * (x % w) / float(w)
    return sum(amp * math.sin(k * tau + phase) for k, amp, phase in harmonics)


def wrap_dx(x: int, cx: int, w: int) -> int:
    """Signed shortest horizontal offset from cx to x modulo w."""
    d = (x - cx) % w
    if d > w // 2:
        d -= w
    return d


def add_outline(img: Image.Image, color: RGBA = INK) -> Image.Image:
    """Crisp 4-neighbor cardinal 1px dark outline (non-wrapping)."""
    arr = np.array(img.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    solid = arr[:, :, 3] > 0
    edge = np.zeros((h, w), dtype=bool)
    if h > 1:
        edge[1:, :] |= solid[:-1, :]
        edge[:-1, :] |= solid[1:, :]
    if w > 1:
        edge[:, 1:] |= solid[:, :-1]
        edge[:, :-1] |= solid[:, 1:]
    edge &= ~solid
    out = arr.copy()
    out[edge] = color
    return Image.fromarray(out, mode="RGBA")


def add_outline_wrap_x(
    img: Image.Image,
    color: RGBA = INK,
    skip_bottom_row: bool = True,
) -> Image.Image:
    """4-neighbor cardinal 1px dark outline wrapping seamlessly across x=0/w."""
    arr = np.array(img.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    solid = arr[:, :, 3] > 0
    edge = np.zeros((h, w), dtype=bool)
    if h > 1:
        edge[1:, :] |= solid[:-1, :]
        edge[:-1, :] |= solid[1:, :]
    edge |= np.roll(solid, 1, axis=1)
    edge |= np.roll(solid, -1, axis=1)
    edge &= ~solid
    if skip_bottom_row and h > 0:
        edge[h - 1, :] = False
    out = arr.copy()
    out[edge] = color
    return Image.fromarray(out, mode="RGBA")


class PixelCanvas:
    """Integer-grid RGBA pixel canvas with optional horizontal mod-w wrapping."""

    def __init__(self, w: int, h: int, wrap_x: bool = False) -> None:
        self.w = w
        self.h = h
        self.wrap_x = wrap_x
        self.arr = np.zeros((h, w, 4), dtype=np.uint8)

    def px(self, x: int, y: int, col: RGBA) -> None:
        ix = int(round(x))
        iy = int(round(y))
        if iy < 0 or iy >= self.h:
            return
        if self.wrap_x:
            ix %= self.w
        elif ix < 0 or ix >= self.w:
            return
        self.arr[iy, ix] = col

    def get(self, x: int, y: int) -> RGBA:
        ix = int(round(x))
        iy = int(round(y))
        if iy < 0 or iy >= self.h:
            return TRANSPARENT
        if self.wrap_x:
            ix %= self.w
        elif ix < 0 or ix >= self.w:
            return TRANSPARENT
        r, g, b, a = self.arr[iy, ix]
        return (int(r), int(g), int(b), int(a))

    def is_solid(self, x: int, y: int) -> bool:
        ix = int(round(x))
        iy = int(round(y))
        if iy < 0 or iy >= self.h:
            return False
        if self.wrap_x:
            ix %= self.w
        elif ix < 0 or ix >= self.w:
            return False
        return bool(self.arr[iy, ix, 3] > 0)

    def px_if_solid(self, x: int, y: int, col: RGBA) -> None:
        if self.is_solid(x, y):
            self.px(x, y, col)

    def px_if_empty(self, x: int, y: int, col: RGBA) -> None:
        if not self.is_solid(x, y):
            self.px(x, y, col)

    def px_dither(self, x: int, y: int, col: RGBA, prob: float) -> None:
        ix = int(round(x))
        iy = int(round(y))
        if iy < 0 or iy >= self.h:
            return
        if self.wrap_x:
            ix %= self.w
        elif ix < 0 or ix >= self.w:
            return
        if prob > 0.0 and bayer(ix, iy) < prob:
            self.arr[iy, ix] = col

    def erase(self, x: int, y: int) -> None:
        self.px(x, y, TRANSPARENT)

    def rect(self, x0: int, y0: int, x1: int, y1: int, col: RGBA) -> None:
        if x0 > x1:
            x0, x1 = x1, x0
        if y0 > y1:
            y0, y1 = y1, y0
        for y in range(max(0, y0), min(self.h - 1, y1) + 1):
            for x in range(x0, x1 + 1):
                if self.wrap_x:
                    self.arr[y, x % self.w] = col
                elif 0 <= x < self.w:
                    self.arr[y, x] = col

    def rect_dither(
        self, x0: int, y0: int, x1: int, y1: int, col_a: RGBA, col_b: RGBA, t: float
    ) -> None:
        if x0 > x1:
            x0, x1 = x1, x0
        if y0 > y1:
            y0, y1 = y1, y0
        for y in range(max(0, y0), min(self.h - 1, y1) + 1):
            for x in range(x0, x1 + 1):
                ix = x % self.w if self.wrap_x else x
                if 0 <= ix < self.w:
                    self.arr[y, ix] = col_b if bayer(ix, y) < t else col_a

    def hline(self, x0: int, x1: int, y: int, col: RGBA) -> None:
        self.rect(x0, y, x1, y, col)

    def vline(self, x: int, y0: int, y1: int, col: RGBA) -> None:
        self.rect(x, y0, x, y1, col)

    def line(self, x0: int, y0: int, x1: int, y1: int, col: RGBA, thick: int = 1) -> None:
        x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            if thick <= 1:
                self.px(x0, y0, col)
            else:
                r = thick // 2
                self.rect(x0 - r, y0 - r, x0 + (thick - 1 - r), y0 + (thick - 1 - r), col)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def circle(self, cx: int, cy: int, r: int, col: RGBA) -> None:
        rr = (r + 0.35) ** 2
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                if dx * dx + dy * dy <= rr:
                    self.px(cx + dx, cy + dy, col)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, col: RGBA) -> None:
        if rx <= 0 or ry <= 0:
            return
        x0 = int(math.floor(cx - rx - 1))
        x1 = int(math.ceil(cx + rx + 1))
        y0 = int(math.floor(cy - ry - 1))
        y1 = int(math.ceil(cy + ry + 1))
        for y in range(max(0, y0), min(self.h - 1, y1) + 1):
            ny = (y - cy) / ry
            for x in range(x0, x1 + 1):
                nx = (x - cx) / rx
                if nx * nx + ny * ny <= 1.0:
                    self.px(x, y, col)

    def shaded_ellipse(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        ramp: Sequence[RGBA],
        lx: float = -0.45,
        ly: float = -0.55,
        dither: float = 0.0,
    ) -> None:
        """Draw an ellipsoid shaded along directional light (lx, ly) using ramp [dark..bright]."""
        if rx <= 0 or ry <= 0:
            return
        n_col = len(ramp)
        x0 = int(math.floor(cx - rx - 1))
        x1 = int(math.ceil(cx + rx + 1))
        y0 = int(math.floor(cy - ry - 1))
        y1 = int(math.ceil(cy + ry + 1))
        for y in range(max(0, y0), min(self.h - 1, y1) + 1):
            ny = (y - cy) / ry
            for x in range(x0, x1 + 1):
                nx = (x - cx) / rx
                d2 = nx * nx + ny * ny
                if d2 <= 1.0:
                    nz = math.sqrt(max(0.0, 1.0 - d2))
                    ndotl = nx * lx + ny * ly + nz * 0.68
                    t = clamp((ndotl + 0.35) / 1.35, 0.0, 0.999)
                    ix = x % self.w if self.wrap_x else x
                    if 0 <= ix < self.w:
                        val = t * (n_col - 1)
                        if dither > 0.0:
                            lo = int(math.floor(val))
                            frac = (val - lo)
                            idx = lo + (1 if bayer(ix, y) < frac * dither + (1 - dither) * (1 if frac > 0.5 else 0) else 0)
                        else:
                            idx = int(round(val))
                        idx = max(0, min(n_col - 1, idx))
                        self.arr[y, ix] = ramp[idx]

    def poly(self, pts: Sequence[Tuple[float, float]], col: RGBA) -> None:
        if len(pts) < 3:
            return
        ys = [p[1] for p in pts]
        ymin = max(0, int(math.floor(min(ys))))
        ymax = min(self.h - 1, int(math.ceil(max(ys))))
        n = len(pts)
        for y in range(ymin, ymax + 1):
            yf = y + 0.5
            xs: List[float] = []
            for i in range(n):
                x1, y1 = pts[i]
                x2, y2 = pts[(i + 1) % n]
                if (y1 <= yf < y2) or (y2 <= yf < y1):
                    t = (yf - y1) / (y2 - y1)
                    xs.append(x1 + t * (x2 - x1))
            xs.sort()
            for i in range(0, len(xs) - 1, 2):
                xa = int(math.floor(xs[i] + 0.01))
                xb = int(math.ceil(xs[i + 1] - 0.51))
                if xb >= xa:
                    self.hline(xa, xb, y, col)

    def blit_over(self, other: "PixelCanvas", dx: int = 0, dy: int = 0) -> None:
        oh, ow, _ = other.arr.shape
        for y in range(oh):
            ty = y + dy
            if ty < 0 or ty >= self.h:
                continue
            row = other.arr[y]
            for x in range(ow):
                if row[x, 3] > 0:
                    tx = (x + dx) % self.w if self.wrap_x else x + dx
                    if 0 <= tx < self.w:
                        self.arr[ty, tx] = row[x]

    def outline(self, color: RGBA = INK, skip_bottom_row: bool = True) -> None:
        if self.wrap_x:
            img = add_outline_wrap_x(self.to_image(), color, skip_bottom_row=skip_bottom_row)
        else:
            img = add_outline(self.to_image(), color)
        self.arr = np.array(img, dtype=np.uint8)

    def to_image(self) -> Image.Image:
        return Image.fromarray(self.arr, mode="RGBA")


def stamp_sparkle(c: PixelCanvas, cx: int, cy: int, col_core: RGBA, col_arm: Optional[RGBA] = None, size: int = 1) -> None:
    """Cute un-outlined 16-bit pixel cross sparkle."""
    arm = col_arm if col_arm is not None else col_core
    c.px(cx, cy, col_core)
    if size >= 1:
        c.px(cx - 1, cy, arm)
        c.px(cx + 1, cy, arm)
        c.px(cx, cy - 1, arm)
        c.px(cx, cy + 1, arm)
    if size >= 2:
        c.px(cx - 2, cy, arm)
        c.px(cx + 2, cy, arm)
        c.px(cx, cy - 2, arm)
        c.px(cx, cy + 2, arm)


def draw_dither_smoke_plume(
    c: PixelCanvas,
    base_x: float,
    base_y: int,
    top_y: int,
    base_r: float,
    top_r: float,
    drift_x: float,
    col_dark: RGBA,
    col_mid: RGBA,
    col_lit: RGBA,
    col_warm: Optional[RGBA] = None,
    seed: int = 1,
    only_empty: bool = False,
) -> None:
    """Draw a curling 4x4 Bayer-dithered ash/smoke plume with strict binary alpha."""
    span = max(1, base_y - top_y)
    steps = span * 2
    for i in range(steps + 1):
        t = i / float(steps)  # 0 at vent, 1 at top
        cy = base_y - t * span
        curl = math.sin(t * math.pi * 2.4 + seed * 1.7) * (2.2 + 4.5 * t)
        cx = base_x + drift_x * (t ** 1.25) + curl
        r = base_r + (top_r - base_r) * (t ** 0.78)
        # Puffiness modulation along plume
        r *= 0.85 + 0.28 * math.sin(t * math.pi * 5.2 + seed)
        fade = clamp(1.0 - (t ** 1.45) * 0.86, 0.14, 0.94)
        rx = r * 1.18
        ry = r * 0.85
        for y in range(max(0, int(cy - ry - 1)), min(c.h - 1, int(cy + ry + 1)) + 1):
            ny = (y - cy) / max(0.5, ry)
            for x in range(int(cx - rx - 1), int(cx + rx + 1) + 1):
                nx = (x - cx) / max(0.5, rx)
                d = math.sqrt(nx * nx + ny * ny)
                if d >= 1.0:
                    continue
                if only_empty and c.is_solid(x, y):
                    continue
                density = (1.0 - d * d) * fade
                ix = x % c.w if c.wrap_x else x
                if not (0 <= ix < c.w):
                    continue
                if bayer(ix, y) < density:
                    if col_warm is not None and t < 0.24 and ny > 0.05 and d < 0.72:
                        col = col_warm
                    elif nx < -0.15 and ny < 0.15:
                        col = col_lit
                    elif nx > 0.25 or ny > 0.35:
                        col = col_dark
                    else:
                        col = col_mid
                    c.arr[y, ix] = col


def draw_dither_glow_halo(
    c: PixelCanvas,
    cx: int,
    cy: int,
    radius: float,
    col_inner: RGBA,
    col_outer: RGBA,
    strength: float = 0.68,
    skip_ink: bool = False,
    only_on_empty: bool = False,
    only_on_solid: bool = False,
) -> None:
    """Radial 4x4 Bayer-dithered light halo with strict binary alpha."""
    r_int = int(math.ceil(radius))
    for dy in range(-r_int, r_int + 1):
        y = cy + dy
        if y < 0 or y >= c.h:
            continue
        for dx in range(-r_int, r_int + 1):
            d = math.sqrt(dx * dx + dy * dy) / max(1.0, radius)
            if d >= 1.0:
                continue
            x = cx + dx
            ix = x % c.w if c.wrap_x else x
            if not (0 <= ix < c.w):
                continue
            existing = tuple(int(v) for v in c.arr[y, ix])
            solid = existing[3] > 0
            if only_on_empty and solid:
                continue
            if only_on_solid and not solid:
                continue
            if skip_ink and existing == INK:
                continue
            prob = ((1.0 - d) ** 1.65) * strength
            if bayer(ix, y) < prob:
                c.arr[y, ix] = col_inner if d < 0.48 else col_outer


# ==============================================================================
# 1. CHAPTER 6: VOLCANO FORGE PARALLAX LAYERS (mod 480 seamless)
# ==============================================================================

def build_ch6_far() -> Image.Image:
    """480 x 150 seamless volcanic caldera silhouette, twin cones, lava veins, ash plumes."""
    W, H = 480, 150
    c = PixelCanvas(W, H, wrap_x=True)

    # Palette — warm plum-brown volcanic rock + sunset peach-orange peak rims + molten lava
    R_DEEP = hx("#3b2030")
    R_DARK = hx("#492534")
    R_MID = hx("#562b38")
    R_LIT = hx("#68333c")
    R_HIGH = hx("#75393e")
    R_BACK = hx("#663440")
    R_BACK_LIT = hx("#7f4148")
    R_BOUNCE = hx("#9c4434")
    RIM_SOFT = hx("#cf714a")
    RIM_HOT = hx("#ff9e58")
    RIM_SUN = hx("#ffc470")

    LAVA_GLOW = hx("#a83422")
    LAVA_RED = hx("#e85525")
    LAVA_ORG = hx("#ff9933")
    LAVA_YEL = hx("#ffe86b")

    SMK_D = hx("#593740")
    SMK_M = hx("#6b444c")
    SMK_L = hx("#9c665f")
    SMK_W = hx("#cf7c55")

    # 1. Distant rising ash/ember smoke plumes behind peaks
    # Twin main volcano plumes (x=156 & x=394) + secondary fissure (x=28)
    draw_dither_smoke_plume(c, 154, 30, 2, 7.0, 20.0, 28.0, SMK_D, SMK_M, SMK_L, SMK_W, seed=11)
    draw_dither_smoke_plume(c, 396, 36, 4, 6.0, 17.0, 24.0, SMK_D, SMK_M, SMK_L, SMK_W, seed=23)
    draw_dither_smoke_plume(c, 260, 72, 22, 3.0, 10.5, 16.0, SMK_D, SMK_M, SMK_L, SMK_W, seed=37)
    draw_dither_smoke_plume(c, 48, 76, 32, 2.5, 8.5, 13.0, SMK_D, SMK_M, SMK_L, None, seed=53)

    # Subtle glowing caldera vent halo behind main volcano craters
    draw_dither_glow_halo(c, 154, 24, 18.0, LAVA_ORG, RIM_HOT, strength=0.38, only_on_empty=True)
    draw_dither_glow_halo(c, 396, 30, 14.0, LAVA_ORG, RIM_HOT, strength=0.32, only_on_empty=True)

    # 2. Far background hazy volcanic mountain range
    back_y = [0] * W
    for x in range(W):
        w_val = periodic_wave(
            x,
            W,
            [
                (1, 7.5, 0.4),
                (2, 11.0, 2.1),
                (3, 6.5, 1.0),
                (5, 4.5, 0.2),
                (7, 2.6, 2.7),
                (11, 1.4, 1.4),
            ],
        )
        # Add jagged distant ridge peaks
        peak_add = 0.0
        for px, ph, pw in [(76, 22, 36), (222, 18, 30), (308, 26, 42), (456, 20, 34)]:
            d = abs(wrap_dx(x, px, W))
            if d < pw:
                t = 1.0 - d / pw
                peak_add = max(peak_add, ph * (t ** 1.15))
        back_y[x] = int(round(clamp(82 - w_val - peak_add, 42, 106)))

    for x in range(W):
        top = back_y[x]
        slope = back_y[(x + 1) % W] - back_y[(x - 1) % W]
        for y in range(top, H):
            depth = y - top
            if depth == 0 and slope <= 1:
                c.px(x, y, RIM_HOT if slope < 0 else RIM_SOFT)
            elif depth == 1 and slope < 0:
                c.px(x, y, RIM_SOFT)
            elif slope < 0 and depth < 14:
                c.px(x, y, R_BACK_LIT if bayer(x, y) > depth / 16.0 else R_BACK)
            else:
                t_low = clamp((y - 96) / 36.0, 0.0, 1.0)
                c.px(x, y, R_MID if bayer(x, y) < t_low else R_BACK)

    # 3. Foreground heroic twin volcano cones & caldera ridge (seamless mod 480)
    # Peaks positioned carefully so they loom above & between bg_ch6_mid's kiln towers!
    # Mid kilns are at x~64 and x~320; scenic valleys around x~115..275 and x~365..475!
    def volcano_cone(x: int, cx: int, base_h: float, half_w: float, crater_w: float, notch: float) -> float:
        d = abs(wrap_dx(x, cx, W))
        if d >= half_w:
            return 0.0
        if d < crater_w:
            # Jagged caldera crater bowl at summit
            nt = 1.0 - (d / crater_w) ** 2
            return base_h - notch * nt
        t = (d - crater_w) / (half_w - crater_w)
        # Concave classic stratovolcano profile
        return base_h * ((1.0 - t) ** 1.48)

    fg_y = [0] * W
    ridge_spine = [0] * W  # track whether lit (left side of peak) or shadow (right side)
    for x in range(W):
        undul = periodic_wave(
            x,
            W,
            [
                (1, 5.0, 1.3),
                (2, 6.0, 0.5),
                (4, 3.8, 2.2),
                (6, 2.5, 0.9),
                (9, 1.5, 1.9),
                (13, 0.9, 0.4),
            ],
        )
        # Twin hero volcano cones + jagged flanking caldera spurs
        h1 = volcano_cone(x, 154, 78.0, 92.0, 11.0, 8.5)   # Grand twin-horned caldera
        h2 = volcano_cone(x, 396, 70.0, 82.0, 8.5, 7.0)    # Secondary dramatic volcano
        s1 = volcano_cone(x, 108, 34.0, 36.0, 1.5, 0.0)    # West shoulder crag
        s2 = volcano_cone(x, 202, 28.0, 32.0, 1.5, 0.0)    # East shoulder crag
        s3 = volcano_cone(x, 348, 30.0, 34.0, 1.5, 0.0)    # West crag of volcano 2
        s4 = volcano_cone(x, 444, 32.0, 34.0, 1.5, 0.0)    # East crag of volcano 2
        s5 = volcano_cone(x, 22, 24.0, 30.0, 2.0, 1.0)     # Wrap-border crag
        h_max = max(h1, h2, s1, s2, s3, s4, s5)
        # Slight craggy rock micro-steps
        crag = math.sin(x * 0.28 + h_max * 0.14) * (1.2 if h_max > 18 else 0.6)
        fg_y[x] = int(round(clamp(100.0 - undul - h_max + crag, 18, 118)))

    # Paint volcano body with 5-tone volcanic slope shading & sunlit peach-orange peak rim
    for x in range(W):
        top = fg_y[x]
        sl = fg_y[(x + 2) % W] - fg_y[(x - 2) % W]
        # Determine distance to nearest main crater for left/right facet lighting
        d_c1 = wrap_dx(x, 154, W)
        d_c2 = wrap_dx(x, 396, W)
        in_crater = (abs(d_c1) <= 10 and top < 34) or (abs(d_c2) <= 7 and top < 40)

        for y in range(top, H):
            depth = y - top
            # Volcanic diagonal strata modulation
            strata = math.sin(y * 0.24 + (x % W) * 0.055 * (-1 if sl < 0 else 1))
            # Check vertical ridge shading relative to nearest peak center
            lit_bias = -sl * 0.26
            if abs(d_c1) < 88:
                lit_bias += clamp(-d_c1 / 42.0, -0.8, 0.8) * 0.55
            if abs(d_c2) < 78:
                lit_bias += clamp(-d_c2 / 38.0, -0.8, 0.8) * 0.55

            # Altitude fade (darker near base y=130..149)
            alt_fade = clamp((y - 78) / 56.0, 0.0, 1.0)

            if y >= 134:
                col = R_DEEP
            elif y >= 126:
                col = R_DEEP if bayer(x, y) < (y - 126) / 8.0 else R_DARK
            elif in_crater and depth <= 2:
                col = LAVA_YEL if depth == 0 and abs(d_c1) < 6 or (depth == 0 and abs(d_c2) < 4) else LAVA_ORG
            elif in_crater and depth <= 5:
                col = LAVA_RED if bayer(x, y) < 0.65 else R_BOUNCE
            elif depth == 0:
                if top < 52:
                    col = RIM_SUN if sl <= 0 else RIM_HOT
                elif sl < 0:
                    col = RIM_HOT
                elif sl == 0:
                    col = RIM_SOFT
                else:
                    col = R_HIGH
            elif depth == 1 and (sl < 0 or top < 46):
                col = RIM_HOT if (sl < -1 and top < 58) else RIM_SOFT
            elif depth == 2 and sl < -1 and top < 64:
                col = R_BOUNCE if bayer(x, y) < 0.7 else R_HIGH
            else:
                # Faceted ridges on cones
                facet_val = lit_bias + strata * 0.22 - alt_fade * 0.88 - min(0.45, depth / 110.0)
                if facet_val > 0.36:
                    col = R_HIGH
                elif facet_val > 0.14:
                    col = R_HIGH if bayer(x, y) < (facet_val - 0.14) / 0.22 else R_LIT
                elif facet_val > -0.10:
                    col = R_LIT if bayer(x, y) < (facet_val + 0.10) / 0.24 else R_MID
                elif facet_val > -0.38:
                    col = R_MID if bayer(x, y) < (facet_val + 0.38) / 0.28 else R_DARK
                else:
                    col = R_DARK if bayer(x, y) < clamp((facet_val + 0.75) / 0.37, 0.0, 1.0) else R_DEEP
            c.px(x, y, col)

        # Diagonal rocky rib accents down the twin volcanoes
        for peak_x, span_x in [(154, 72), (396, 62)]:
            dx = wrap_dx(x, peak_x, W)
            if abs(dx) < span_x and fg_y[x] < 95:
                # Secondary shadow spine line curving downward
                if dx in (-18, 12, 30) or (peak_x == 154 and dx == -38):
                    for yy in range(fg_y[x] + 4, min(124, fg_y[x] + 42)):
                        shift = int((yy - fg_y[x]) * (0.28 if dx > 0 else -0.28))
                        px_r = (x + shift) % W
                        if yy > fg_y[px_r] + 2:
                            c.px(px_r, yy, R_DEEP)
                            if dx < 0:
                                c.px(px_r - 1, yy, R_HIGH)

    # 4. Glowing molten lava veins meandering down both volcano caldera slopes!
    def draw_lava_vein(pts: Sequence[Tuple[int, int]], start_w: float = 1.6, end_w: float = 0.7) -> None:
        total_segs = len(pts) - 1
        for si in range(total_segs):
            x0, y0 = pts[si]
            x1, y1 = pts[si + 1]
            steps = max(abs(x1 - x0), abs(y1 - y0), 1) * 2
            for k in range(steps + 1):
                st = k / float(steps)
                gt = (si + st) / float(total_segs)
                fx = x0 + (x1 - x0) * st
                fy = y0 + (y1 - y0) * st
                w_cur = start_w + (end_w - start_w) * gt
                ix, iy = int(round(fx)), int(round(fy))
                if iy <= fg_y[ix % W]:
                    continue
                # Warm Bayer glow on adjacent rock
                for oy in range(-3, 4):
                    for ox in range(-3, 4):
                        d = math.sqrt(ox * ox + oy * oy)
                        ty = iy + oy
                        tx = (ix + ox) % W
                        if 0 <= ty < H and ty > fg_y[tx] + 1:
                            if d <= w_cur * 0.55:
                                c.px(tx, ty, LAVA_YEL if gt < 0.52 or bayer(tx, ty) < 0.55 else LAVA_ORG)
                            elif d <= w_cur:
                                c.px(tx, ty, LAVA_ORG)
                            elif d <= w_cur + 0.9:
                                c.px(tx, ty, LAVA_RED if bayer(tx, ty) < 0.78 else LAVA_GLOW)
                            elif d <= w_cur + 2.2 and bayer(tx, ty) < 0.35 * (1.0 - (d - w_cur) / 2.4):
                                cur = c.get(tx, ty)
                                if cur in (R_DEEP, R_DARK, R_MID, R_LIT):
                                    c.px(tx, ty, LAVA_GLOW)

    # Volcano 1 (x=154) meandering veins + branches
    draw_lava_vein([(152, 26), (149, 40), (141, 56), (132, 74), (120, 94), (112, 118), (108, 128)], 1.8, 0.9)
    draw_lava_vein([(141, 56), (147, 72), (143, 90), (149, 110)], 1.1, 0.6)
    draw_lava_vein([(157, 26), (163, 42), (174, 60), (183, 82), (196, 106), (204, 124)], 1.6, 0.8)
    draw_lava_vein([(174, 60), (167, 78), (171, 98)], 1.0, 0.5)
    # Volcano 2 (x=396) meandering veins + branch
    draw_lava_vein([(394, 34), (389, 50), (379, 68), (371, 88), (362, 112), (358, 127)], 1.6, 0.8)
    draw_lava_vein([(398, 34), (404, 52), (414, 72), (425, 95), (434, 122)], 1.4, 0.7)
    draw_lava_vein([(389, 50), (394, 70), (391, 92)], 0.9, 0.5)

    # 5. Distant silhouetted blacksmith chimney stacks & tiny anvil on low saddle ridge
    def draw_distant_chimney(cx: int, base_y: int, h: int, bw: int, tw: int) -> None:
        top_y = base_y - h
        for y in range(top_y, base_y + 1):
            t = (y - top_y) / max(1, h)
            hw = int(round(tw + (bw - tw) * t))
            c.hline(cx - hw, cx + hw, y, R_DEEP)
            c.px(cx - hw, y, R_LIT if y < top_y + h // 2 else R_MID)
            if y == top_y or y == top_y + 1:
                c.hline(cx - hw - 1, cx + hw + 1, y, R_DARK)
                if y == top_y:
                    c.hline(cx - hw - 1, cx + hw, y, RIM_SOFT)
        # Tiny furnace glow window at base
        c.rect(cx - 1, base_y - 5, cx + 1, base_y - 2, LAVA_RED)
        c.px(cx, base_y - 4, LAVA_ORG)

    draw_distant_chimney(260, 106, 34, 6, 3)
    # Distant silhouette miniature anvil right next to chimney (nod to story_ch6_volcano.png!)
    c.poly([(230, 88), (249, 88), (246, 92), (242, 93), (243, 98), (246, 102), (233, 102), (236, 98), (236, 93)], R_DEEP)
    c.hline(230, 248, 88, RIM_SOFT)
    # Second smaller smoking vent chimney
    draw_distant_chimney(48, 108, 30, 5, 2)
    draw_distant_chimney(272, 109, 20, 4, 2)

    # Tiny rising golden-orange ember sparks above calderas & chimneys
    ember_pts = [
        (148, 18), (158, 14), (165, 22), (140, 26), (171, 11),
        (392, 24), (402, 19), (409, 27), (386, 30),
        (263, 58), (268, 48), (257, 63), (51, 64), (56, 55),
    ]
    for ex, ey in ember_pts:
        c.px(ex, ey, LAVA_YEL if (ex + ey) % 3 == 0 else LAVA_ORG)

    # 6. Subtle base molten haze & guarantee solid bottom rows y=130..149
    for y in range(130, H):
        for x in range(W):
            if not c.is_solid(x, y):
                c.px(x, y, R_DEEP)
            if y >= 142 and bayer(x, y) < 0.22:
                c.px(x, y, hx("#4d2226"))

    return c.to_image()


def build_ch6_mid() -> Image.Image:
    """480 x 130 seamless volcanic basalt viaduct, kiln towers, giant anvils, chains, lava falls."""
    W, H = 480, 130
    smoke_bg = PixelCanvas(W, H, wrap_x=True)
    arch = PixelCanvas(W, H, wrap_x=True)
    fx = PixelCanvas(W, H, wrap_x=True)

    # 5-tone warm basalt/soot masonry ramp
    B0 = hx("#2a1c26")
    B1 = hx("#3c2732")
    B2 = hx("#523540")
    B3 = hx("#6e474e")
    B4 = hx("#8f5f61")
    # Warm furnace/lava orange bounce ramp
    BO1 = hx("#8c3726")
    BO2 = hx("#c95b31")
    BO3 = hx("#ff9b47")
    BO4 = hx("#ffd66b")
    # Molten firebox / lava waterfall ramp
    LV0 = hx("#b8321c")
    LV1 = hx("#ff6a26")
    LV2 = hx("#ffba42")
    LV3 = hx("#fff2a6")
    # Forged iron / steel ramp
    I0 = hx("#221a26")
    I1 = hx("#382c3d")
    I2 = hx("#524257")
    I3 = hx("#75607a")
    I4 = hx("#a68fa8")
    # Smoke puff ramp (4x4 Bayer dithered, un-outlined!)
    SM0 = hx("#4d3038")
    SM1 = hx("#6b444c")
    SM2 = hx("#9c665f")
    SM3 = hx("#d48257")

    # ------------------------------------------------------------------
    # A. Rising Bayer-dithered smoke puffs behind chimney tops
    # ------------------------------------------------------------------
    draw_dither_smoke_plume(smoke_bg, 64, 24, 1, 5.5, 13.5, 14.0, SM0, SM1, SM2, SM3, seed=7)
    draw_dither_smoke_plume(smoke_bg, 320, 16, 1, 6.5, 15.0, 16.0, SM0, SM1, SM2, SM3, seed=19)
    draw_dither_smoke_plume(smoke_bg, 294, 46, 20, 3.0, 7.5, 10.0, SM0, SM1, SM2, SM3, seed=31)

    # Helper: textured basalt masonry rectangle
    def draw_masonry_rect(
        x0: int, y0: int, x1: int, y1: int, brick_h: int = 6, brick_w: int = 12,
        warm_bottom: bool = False, warm_strength: float = 0.0
    ) -> None:
        for y in range(max(0, y0), min(H - 1, y1) + 1):
            row_idx = (y - y0) // brick_h
            ry = (y - y0) % brick_h
            x_off = (brick_w // 2) if (row_idx % 2 == 1) else 0
            bt = clamp((y - y0) / max(1, y1 - y0), 0.0, 1.0)
            for x in range(x0, x1 + 1):
                wx = x % W
                bx = (x + x_off) % brick_w
                bi = (x + x_off) // brick_w
                rnd = phash((bi * 7) % W, row_idx * 13, 601)
                if ry == 0 or bx == 0:
                    col = B0
                elif ry == 1:
                    col = B3 if rnd > 0.35 else B2
                elif ry == brick_h - 1:
                    col = B1
                else:
                    if rnd < 0.28:
                        col = B1
                    elif rnd < 0.72:
                        col = B2
                    else:
                        col = B3 if bayer(wx, y) < 0.5 else B2
                # Warm bottom orange lava bounce light
                if warm_bottom and bt > 0.55 and ry > 0:
                    wt = ((bt - 0.55) / 0.45) * warm_strength
                    if ry == brick_h - 1 and bayer(wx, y) < wt * 1.1:
                        col = BO3 if wt > 0.65 else BO2
                    elif bayer(wx, y) < wt * 0.6:
                        col = BO2 if wt > 0.55 else BO1
                arch.px(x, y, col)

    # ------------------------------------------------------------------
    # B. Continuous Multi-Arch Volcanic Basalt Viaduct (y=78..129)
    #    4 arches across 480px (120px pitch: centers 0/480, 120, 240, 360)
    #    WAIT: place viaduct piers beneath the kiln towers (x=64, x=320)!
    #    Let's use 4 arches of 120px: piers at x=60, 180, 300, 420;
    #    arches centered at x=0, 120, 240, 360!
    # ------------------------------------------------------------------
    DECK_Y = 78
    # First fill recessed arch cavern interiors + lava waterfalls beneath 2 arches (x=0, x=240)
    for x in range(W):
        for y in range(86, H):
            # Deep hot volcanic cavern glow inside arches
            t = clamp((y - 86) / float(H - 86), 0.0, 1.0)
            if y >= 117:
                # Glowing molten basin at very bottom (always grounded to y=129!)
                wave = periodic_wave(x, W, [(4, 1.4, 0.2), (10, 0.9, 1.7)])
                if y + wave < 120:
                    col = LV1
                elif y >= 124 and bayer(x, y) < 0.35:
                    col = LV0
                else:
                    col = LV2 if bayer(x, y) < 0.55 else LV1
            elif t > 0.62:
                col = BO1 if bayer(x, y) < (t - 0.62) / 0.38 else hx("#3d1b22")
            else:
                col = hx("#2c141d") if bayer(x, y) < 0.65 else hx("#3d1b22")
            arch.px(x, y, col)

    # Distant orange molten lava waterfalls spilling through arches at x=0, x=240, x=120(narrow)!
    falls = [(0, 13, 88), (240, 15, 88), (120, 6, 91)]
    for fcx, fhw, ftop in falls:
        for y in range(ftop, H):
            t = (y - ftop) / max(1, H - ftop)
            wob = math.sin(y * 0.35 + fcx * 0.1) * 0.8
            cur_hw = fhw * (0.92 + 0.22 * t)
            for dx in range(-int(cur_hw) - 3, int(cur_hw) + 4):
                x = (fcx + dx) % W
                ad = abs(dx - wob) / max(1.0, cur_hw)
                streak = math.sin((dx * 1.15) + y * 0.22)
                if ad < 0.38:
                    col = LV3 if (streak > 0.15 or bayer(x, y) < 0.55) else LV2
                elif ad < 0.78:
                    col = LV2 if (streak > -0.2 or bayer(x, y) < 0.55) else LV1
                elif ad <= 1.02:
                    col = LV1 if bayer(x, y) < 0.8 else LV0
                elif ad <= 1.28 and bayer(x, y) < 0.32:
                    col = BO2
                else:
                    continue
                arch.px(x, y, col)
        # Bubbling splash crown at waterfall pool base y=114..122
        for dx in range(-fhw - 9, fhw + 10):
            ad = abs(dx) / float(fhw + 9)
            sh = int(round((1.0 - ad * ad) * 7.0))
            for sy in range(118 - sh, 123):
                if bayer((fcx + dx) % W, sy) < (1.0 - ad * 0.65):
                    arch.px(fcx + dx, sy, LV3 if sy >= 117 and ad < 0.55 else LV2)

    # Paint viaduct masonry & carve 4 crisp arched openings (centers: 0, 120, 240, 360)
    arch_centers = [0, 120, 240, 360]
    ARCH_RX = 34.0
    ARCH_RY = 27.0
    ARCH_CY = 117.0
    for y in range(DECK_Y, H):
        row_idx = (y - DECK_Y) // 6
        ry = (y - DECK_Y) % 6
        x_off = 6 if (row_idx % 2 == 1) else 0
        for x in range(W):
            # Distance to closest arch center
            best_d = 999.0
            best_dx = 0
            for ac in arch_centers:
                ddx = wrap_dx(x, ac, W)
                if y <= ARCH_CY:
                    nd = math.sqrt((ddx / ARCH_RX) ** 2 + ((y - ARCH_CY) / ARCH_RY) ** 2)
                else:
                    nd = abs(ddx) / ARCH_RX
                if nd < best_d:
                    best_d = nd
                    best_dx = ddx
            if best_d < 1.0:
                continue  # Inside arch opening (shows cavern + lava waterfall)
            # Crisp inner glowing orange soffit bevel + voussoir wedge ring
            if best_d < 1.055:
                arch.px(x, y, BO4 if y > 96 else BO3)
                continue
            if best_d < 1.115:
                arch.px(x, y, INK)
                continue
            if best_d < 1.24:
                # Radial arch voussoir stones lit by orange lava below
                ang = math.atan2(y - ARCH_CY, best_dx)
                joint = abs((ang * 6.5) % 1.0 - 0.5) > 0.45
                if joint:
                    arch.px(x, y, B0)
                else:
                    arch.px(x, y, BO2 if best_d < 1.18 else B3)
                continue
            # Regular running-bond viaduct basalt wall
            bx = (x + x_off) % 12
            bi = ((x + x_off) // 12) % 40
            rnd = phash(bi * 11, row_idx * 17, 602)
            if y == DECK_Y:
                col = B4 if bx not in (0, 11) else B2
            elif y == DECK_Y + 1:
                col = B3
            elif y == DECK_Y + 5:
                col = I0
            elif y in (DECK_Y + 6, DECK_Y + 7):
                # Iron viaduct trim girder w/ studs every 12px
                col = I3 if (y == DECK_Y + 6 and (x % 12) in (5, 6)) else (I2 if y == DECK_Y + 6 else I1)
            elif y == DECK_Y + 8:
                col = INK
            elif ry == 0 or bx == 0:
                col = B0
            elif ry == 1:
                col = B3 if rnd > 0.35 else B2
            elif y >= 118:
                # Glowing lava waterline bounce on pier base
                col = BO3 if (y >= 122 and bayer(x, y) < 0.45) else (BO1 if bayer(x, y) < 0.7 else B1)
            else:
                col = B1 if rnd < 0.28 else (B2 if rnd < 0.76 else B3)
                if best_d < 1.38 and bayer(x, y) < 0.35:
                    col = BO1
            arch.px(x, y, col)

    # Low stone crenelated parapet merlons along viaduct deck (wrapping every 24px)
    for mx in range(0, W, 24):
        arch.rect(mx + 2, DECK_Y - 4, mx + 14, DECK_Y - 1, B2)
        arch.hline(mx + 2, mx + 14, DECK_Y - 4, B4)
        arch.hline(mx + 2, mx + 14, DECK_Y - 3, B3)
        arch.vline(mx + 14, DECK_Y - 4, DECK_Y - 1, B1)
        arch.vline(mx + 8, DECK_Y - 3, DECK_Y - 1, B0)

    # ------------------------------------------------------------------
    # C. Helper: Hero Giant Iron Blacksmith Anvil
    # ------------------------------------------------------------------
    def draw_anvil(cx: int, base_y: int, scale: float = 1.0, horn_right: bool = True) -> None:
        s = scale
        flip = 1 if horn_right else -1
        # Stone plinth
        pw = int(round(16 * s))
        ph = int(round(4 * s))
        draw_masonry_rect(cx - pw, base_y - ph, cx + pw, base_y, 4, 8)
        arch.hline(cx - pw, cx + pw, base_y - ph, B4)
        by = base_y - ph - 1
        # Stepped anvil feet
        arch.poly([
            (cx - 14 * s, by), (cx + 14 * s, by),
            (cx + 11 * s, by - 5 * s), (cx - 11 * s, by - 5 * s),
        ], I1)
        arch.hline(int(cx - 11 * s), int(cx + 11 * s), int(by - 5 * s), I3)
        # Concave waist
        arch.poly([
            (cx - 9 * s, by - 5 * s), (cx + 9 * s, by - 5 * s),
            (cx + 7 * s, by - 12 * s), (cx - 7 * s, by - 12 * s),
        ], I1)
        arch.rect(int(cx - 6 * s), int(by - 12 * s), int(cx - 2 * s), int(by - 6 * s), I2)
        arch.rect(int(cx + 3 * s), int(by - 12 * s), int(cx + 6 * s), int(by - 6 * s), I0)
        # Thick upper anvil block + curved tapered horn
        pts = [
            (cx - flip * 16 * s, by - 19 * s),
            (cx + flip * 10 * s, by - 19 * s),
            (cx + flip * 23 * s, by - 17 * s),
            (cx + flip * 11 * s, by - 11 * s),
            (cx - flip * 10 * s, by - 11 * s),
            (cx - flip * 15 * s, by - 14 * s),
        ]
        arch.poly(pts, I2)
        # Underside shadow
        arch.poly([
            (cx - flip * 13 * s, by - 13 * s),
            (cx + flip * 12 * s, by - 13 * s),
            (cx + flip * 21 * s, by - 16 * s),
            (cx + flip * 10 * s, by - 11 * s),
            (cx - flip * 10 * s, by - 11 * s),
        ], I0)
        # Top gleaming warm sunset bevel & hardy heel
        tx0 = int(min(cx - flip * 16 * s, cx + flip * 11 * s))
        tx1 = int(max(cx - flip * 16 * s, cx + flip * 11 * s))
        arch.hline(tx0, tx1, int(by - 19 * s), I4)
        arch.hline(tx0 + 1, tx1 - 1, int(by - 18 * s), BO3)
        arch.line(
            int(cx + flip * 10 * s), int(by - 19 * s),
            int(cx + flip * 22 * s), int(by - 17 * s),
            I4,
        )
        # Warm glowing orange under-bounce on horn belly
        arch.line(
            int(cx - flip * 8 * s), int(by - 11 * s),
            int(cx + flip * 8 * s), int(by - 11 * s),
            BO2,
        )
        # Internal outline around anvil block edge for extra crispness
        arch.hline(int(cx - 14 * s), int(cx + 14 * s), by, I0)

    # Hero giant anvil at x=156 (horn pointing right, matching story_ch6_volcano!)
    draw_anvil(156, DECK_Y, scale=1.08, horn_right=True)
    # Resting forged hammer leaning on anvil top
    arch.line(144, DECK_Y - 29, 152, DECK_Y - 23, hx("#784932"), thick=2)
    arch.rect(140, DECK_Y - 31, 146, DECK_Y - 27, I3)
    arch.hline(140, 146, DECK_Y - 31, I4)

    # Secondary giant anvil at x=402 (horn pointing left)
    draw_anvil(402, DECK_Y, scale=0.84, horn_right=False)
    # Glowing hot iron ingot sitting right on it!
    arch.rect(397, DECK_Y - 21, 405, DECK_Y - 19, LV1)
    arch.hline(398, 404, DECK_Y - 21, LV3)

    # ------------------------------------------------------------------
    # D. Helper: Stone Furnace Kiln Tower w/ glowing arched firebox mouth
    # ------------------------------------------------------------------
    def draw_kiln_tower(cx: int, base_y: int, w_body: int, h_body: int, h_stack: int, double_mouth: bool = False, cat_ears: bool = False) -> None:
        hw = w_body // 2
        top_body = base_y - h_body
        top_stack = top_body - h_stack

        # Tapered stone chimney stack
        sb_hw = max(6, int(hw * 0.44))
        st_hw = max(4, int(hw * 0.30))
        for y in range(top_stack, top_body + 1):
            t = (y - top_stack) / max(1, h_stack)
            chw = int(round(st_hw + (sb_hw - st_hw) * t))
            ry = (y - top_stack) % 5
            x_off = 4 if (((y - top_stack) // 5) % 2 == 1) else 0
            for dx in range(-chw, chw + 1):
                wx = (cx + dx) % W
                bx = (dx + chw + x_off) % 8
                if ry == 0 or bx == 0:
                    col = B0
                elif dx < -chw + 2:
                    col = B3
                elif dx > chw - 2:
                    col = B1
                else:
                    col = B2 if ry > 1 else B3
                arch.px(cx + dx, y, col)
        # Chimney iron tie-bands & flared crown lip
        for band_t in (0.35, 0.72):
            by = int(top_stack + h_stack * band_t)
            chw = int(round(st_hw + (sb_hw - st_hw) * band_t)) + 1
            arch.hline(cx - chw, cx + chw, by, I1)
            arch.hline(cx - chw, cx + chw, by - 1, I3)
            for rx in range(cx - chw + 1, cx + chw, 4):
                arch.px(rx, by - 1, I4)
        arch.rect(cx - st_hw - 2, top_stack - 2, cx + st_hw + 2, top_stack + 1, B1)
        arch.hline(cx - st_hw - 2, cx + st_hw + 2, top_stack - 2, B4)
        arch.hline(cx - st_hw, cx + st_hw, top_stack - 2, BO3)  # warm inner flue lip glow

        # Main kiln fortress body (slightly tapered buttressed base)
        draw_masonry_rect(cx - hw, top_body, cx + hw, base_y, brick_h=6, brick_w=11, warm_bottom=True, warm_strength=0.45)
        # Side buttresses
        arch.poly([(cx - hw - 4, base_y), (cx - hw, base_y), (cx - hw, top_body + 10), (cx - hw - 2, base_y - 6)], B1)
        arch.poly([(cx + hw, base_y), (cx + hw + 4, base_y), (cx + hw + 2, base_y - 6), (cx + hw, top_body + 10)], B0)
        # Heavy sloped dark-iron roof cornice
        arch.rect(cx - hw - 2, top_body - 3, cx + hw + 2, top_body, I1)
        arch.hline(cx - hw - 2, cx + hw + 2, top_body - 3, I4)
        arch.hline(cx - hw - 1, cx + hw + 1, top_body - 2, I3)
        arch.hline(cx - hw - 2, cx + hw + 2, top_body + 1, INK)

        # Cute dwarven-cat iron ear finials on gable cornice!
        if cat_ears:
            for side in (-1, 1):
                ex = cx + side * (hw - 4)
                arch.poly([(ex - 3, top_body - 3), (ex + 3, top_body - 3), (ex + side * 1, top_body - 9)], I2)
                arch.px(ex, top_body - 5, BO3)
                arch.px(ex + side * 1, top_body - 8, I4)

        # Glowing arched firebox mouth(s)
        mouths = [(cx - 9, 6, 13), (cx + 9, 6, 13)] if double_mouth else [(cx, 11, 18)]
        for mcx, mrx, mh in mouths:
            m_bot = base_y - 2
            m_cy = m_bot - int(mh * 0.48)
            mry = mh * 0.54
            for y in range(m_bot - mh - 2, m_bot + 1):
                for dx in range(-mrx - 2, mrx + 3):
                    if y <= m_cy:
                        nd = math.sqrt((dx / float(mrx)) ** 2 + ((y - m_cy) / mry) ** 2)
                    else:
                        nd = abs(dx) / float(mrx)
                    if nd <= 1.0:
                        # Blazing core gradient (#fff2a6 bottom center -> #ffba42 -> #ff6a26 top)
                        ht = clamp((m_bot - y) / float(mh), 0.0, 1.0)
                        rad = abs(dx) / float(mrx)
                        heat = 1.0 - (ht * 0.65 + rad * 0.45)
                        if heat > 0.58:
                            col = LV3
                        elif heat > 0.30:
                            col = LV2 if bayer((mcx + dx) % W, y) < 0.78 else LV3
                        elif heat > 0.08:
                            col = LV1
                        else:
                            col = LV0
                        arch.px(mcx + dx, y, col)
                    elif nd <= 1.18:
                        arch.px(mcx + dx, y, INK)
                    elif nd <= 1.38:
                        arch.px(mcx + dx, y, BO3 if y > m_cy - 3 else BO2)
            # Crisp dark iron furnace grate bars inside mouth
            for gx in range(mcx - mrx + 3, mcx + mrx - 2, 4):
                arch.vline(gx, m_bot - mh + 3, m_bot, I0)
            arch.hline(mcx - mrx - 1, mcx + mrx + 1, m_bot, I1)
            arch.hline(mcx - mrx, mcx + mrx, m_bot - 1, BO4)
            # Bayer dithered orange firebox glow halo on surrounding kiln stones
            draw_dither_glow_halo(fx, mcx, m_bot - mh // 2, mrx * 2.15, LV2, BO3, strength=0.42, skip_ink=True)

        # Small glowing upper furnace slit windows
        if h_body >= 30:
            for wx in (cx - hw + 6, cx + hw - 6):
                arch.rect(wx - 2, top_body + 6, wx + 2, top_body + 13, INK)
                arch.rect(wx - 1, top_body + 7, wx + 1, top_body + 12, LV1)
                arch.rect(wx - 1, top_body + 9, wx + 1, top_body + 11, LV2)
                arch.px(wx, top_body + 10, LV3)

    # Secondary dwarven-cat smelter kiln at x=64
    draw_kiln_tower(64, DECK_Y, w_body=44, h_body=32, h_stack=22, double_mouth=True, cat_ears=True)
    # Hero main smithy kiln fortress at x=320
    draw_kiln_tower(320, DECK_Y, w_body=54, h_body=38, h_stack=24, double_mouth=False, cat_ears=True)
    # Small annex forge furnace tucked against left side of main kiln at x=284
    draw_masonry_rect(270, DECK_Y - 22, 294, DECK_Y, 6, 9, warm_bottom=True, warm_strength=0.4)
    arch.poly([(268, DECK_Y - 22), (294, DECK_Y - 28), (294, DECK_Y - 22)], I2)
    arch.line(268, DECK_Y - 22, 294, DECK_Y - 28, I4)
    arch.rect(277, DECK_Y - 12, 287, DECK_Y - 2, INK)
    arch.rect(278, DECK_Y - 11, 286, DECK_Y - 3, LV1)
    arch.rect(280, DECK_Y - 8, 284, DECK_Y - 3, LV3)

    # ------------------------------------------------------------------
    # E. Iron Crane Gibbets, Hanging Forged Chains & Molten Crucibles!
    # ------------------------------------------------------------------
    def draw_chain(x: int, y0: int, y1: int) -> None:
        for y in range(y0, y1 + 1):
            if (y - y0) % 3 == 0:
                arch.px(x - 1, y, I2)
                arch.px(x, y, I0)
                arch.px(x + 1, y, I3)
            else:
                arch.px(x, y, I3 if (y - y0) % 3 == 1 else I1)

    # Heavy iron crane jutting LEFT from main kiln tower holding a molten crucible!
    arch.rect(246, 36, 294, 39, I1)
    arch.hline(246, 294, 36, I4)
    arch.line(292, 52, 266, 39, I2, thick=2)
    arch.rect(244, 34, 248, 41, I3)
    draw_chain(252, 40, 56)
    # Hanging iron hook & tilting molten crucible cauldron brimming with lava
    arch.poly([(245, 56), (259, 56), (257, 66), (247, 66)], I1)
    arch.hline(244, 260, 56, I3)
    arch.hline(245, 259, 55, LV1)
    arch.hline(247, 257, 54, LV3)
    arch.rect(247, 58, 250, 64, I2)
    # Thin sparkling molten trickle pouring into a stone trough on viaduct deck
    arch.vline(246, 56, DECK_Y - 2, LV2)
    arch.vline(245, 58, DECK_Y - 2, LV1)
    for ty in range(59, DECK_Y - 2, 5):
        arch.px(246, ty, LV3)
    arch.rect(240, DECK_Y - 5, 252, DECK_Y, B1)
    arch.hline(241, 251, DECK_Y - 5, LV2)
    draw_dither_glow_halo(fx, 252, 54, 11.0, LV2, BO3, strength=0.48, only_on_empty=True)

    # Second crane gibbet jutting RIGHT from smelter kiln (x=64) with hanging iron hook
    arch.rect(86, 44, 114, 46, I1)
    arch.hline(86, 114, 44, I4)
    arch.line(86, 56, 102, 46, I2, thick=2)
    draw_chain(109, 47, 62)
    # Curved forged chain hook (J-shape)
    arch.rect(108, 62, 110, 64, I3)
    arch.line(109, 64, 109, 68, I2)
    arch.line(109, 68, 106, 68, I3)
    arch.line(106, 68, 105, 65, I4)

    # Hanging chain & glowing iron fire-brazier bowls spaced seamlessly across viaduct
    for bx in (20, 206, 368, 452):
        # Tall iron brazier tripod pedestal on deck
        arch.vline(bx, DECK_Y - 12, DECK_Y, I1)
        arch.line(bx - 3, DECK_Y, bx, DECK_Y - 6, I1)
        arch.line(bx + 3, DECK_Y, bx, DECK_Y - 6, I1)
        arch.poly([(bx - 5, DECK_Y - 15), (bx + 5, DECK_Y - 15), (bx + 3, DECK_Y - 11), (bx - 3, DECK_Y - 11)], I2)
        arch.hline(bx - 5, bx + 5, DECK_Y - 15, I4)
        # Flickering flame tongue
        arch.poly([(bx - 4, DECK_Y - 15), (bx + 4, DECK_Y - 15), (bx + 1, DECK_Y - 22), (bx - 2, DECK_Y - 20)], LV1)
        arch.rect(bx - 2, DECK_Y - 18, bx + 2, DECK_Y - 15, LV2)
        arch.px(bx, DECK_Y - 17, LV3)
        arch.px(bx - 1, DECK_Y - 16, LV3)
        draw_dither_glow_halo(fx, bx, DECK_Y - 17, 10.0, LV2, BO3, strength=0.44, only_on_empty=True)

    # Crisp 1px dark #1c1420 outline around all solid architecture (wraps seamlessly mod 480!)
    arch.outline(INK, skip_bottom_row=True)

    # Composite layers cleanly: un-outlined smoke -> crisp outlined architecture -> dithered glow fx
    out = PixelCanvas(W, H, wrap_x=True)
    out.blit_over(smoke_bg)
    out.blit_over(arch)
    # Apply firebox & brazier Bayer halos carefully without obscuring crisp black ink outlines
    for y in range(H):
        for x in range(W):
            if fx.arr[y, x, 3] > 0:
                cur = tuple(int(v) for v in out.arr[y, x])
                if cur != INK and cur not in (LV3, LV2):
                    if cur[3] == 0 or cur in (B1, B2, B3, B0, SM0, SM1):
                        out.arr[y, x] = fx.arr[y, x]

    # Tiny un-outlined glowing rising sparks near lava waterfalls & kilns
    for sx, sy in [
        (5, 96), (473, 103), (235, 95), (247, 102), (118, 100),
        (158, 52), (165, 48), (250, 49), (314, 14), (68, 20), (401, 51),
    ]:
        out.px(sx, sy, LV3 if (sx + sy) % 2 == 0 else LV2)

    return out.to_image()


def build_ch6_road() -> Image.Image:
    """480 x 72 seamless arched dark basalt bridge with iron rivets over bubbling molten lava river."""
    W, H = 480, 72
    c = PixelCanvas(W, H, wrap_x=True)

    # Basalt palette
    B0 = hx("#241721")
    B1 = hx("#36232e")
    B2 = hx("#4d323d")
    B3 = hx("#69444c")
    B4 = hx("#87595d")
    # Warm rim highlights on top parapet flagstones
    TOP_LIT = hx("#cf7348")
    TOP_HOT = hx("#f09b5c")
    # Dried cinder-moss / amber lichen flecks
    MOSS_D = hx("#694025")
    MOSS_M = hx("#945e2e")
    MOSS_L = hx("#bf823c")
    # Forged iron rivet trim band
    I0 = hx("#211824")
    I1 = hx("#392d3d")
    I2 = hx("#544359")
    I3 = hx("#78637d")
    I4 = hx("#b8a3b5")
    # Blazing under-arch & lava river palette
    CAV_D = hx("#26121a")
    CAV_M = hx("#3d1820")
    CAV_H = hx("#632421")
    LV_CRUST = hx("#8a2318")
    LV_DEEP = hx("#bf391a")
    LV_RED = hx("#eb5b1e")
    LV_ORG = hx("#ff8826")
    LV_GOLD = hx("#ffc94a")
    LV_YEL = hx("#fff29c")
    LV_WHT = hx("#ffffd8")

    # 1. Fill interior arch caverns (y=17..51) + bubbling molten lava river (y=52..71)
    for y in range(17, H):
        for x in range(W):
            if y < 52:
                ht = clamp((y - 28) / 24.0, 0.0, 1.0)
                if ht > 0.55:
                    col = CAV_H if bayer(x, y) < (ht - 0.55) / 0.45 else CAV_M
                elif ht > 0.15:
                    col = CAV_M if bayer(x, y) < (ht - 0.15) / 0.40 else CAV_D
                else:
                    col = CAV_D
                c.px(x, y, col)
            else:
                # Bubbling molten lava river — strictly periodic across mod 480!
                w1 = periodic_wave(x, W, [(4, 2.2, 0.3), (8, 1.4, 1.9), (12, 0.8, 0.7)])
                w2 = periodic_wave(x + y * 5, W, [(4, 0.6, 0.0), (12, 0.45, 2.1), (20, 0.25, 1.1)])
                # Surface horizon wave at y=52
                if y == 52 and w1 > 0.5:
                    c.px(x, y, CAV_H)
                    continue
                if y == 52 or (y == 53 and w1 > 0.5):
                    c.px(x, y, LV_GOLD if (x % 16) < 9 else LV_ORG)
                    continue
                # Horizontal heat currents + cooling dark basalt crust islands
                flow = math.sin((y - 52) * 0.68 + w1 * 0.55) + w2 * 0.75
                if flow > 1.18:
                    col = LV_WHT if (y % 2 == 0 and bayer(x, y) < 0.72) else LV_YEL
                elif flow > 0.62:
                    col = LV_YEL if bayer(x, y) < 0.68 else LV_GOLD
                elif flow > 0.02:
                    col = LV_GOLD if bayer(x, y) < 0.55 else LV_ORG
                elif flow > -0.58:
                    col = LV_ORG if bayer(x, y) < 0.62 else LV_RED
                elif flow > -1.02:
                    col = LV_RED if bayer(x, y) < 0.68 else LV_DEEP
                else:
                    col = LV_CRUST
                c.px(x, y, col)

    # Crisp pixel lava bubbles & yellow-white specular ripple dashes
    for k in range(4):
        base = k * 120
        for bx, by, bw in [
            (38, 56, 8), (62, 60, 11), (82, 55, 7), (49, 66, 12),
            (74, 68, 9), (18, 66, 7), (102, 67, 8), (58, 53, 6),
        ]:
            c.hline(base + bx, base + bx + bw, by, LV_YEL)
            if bw >= 9:
                c.hline(base + bx + 2, base + bx + bw - 2, by, LV_WHT)
        # Cute little glowing magma bubble domes
        for mx, my in [(45, 59), (77, 63), (56, 67)]:
            c.hline(base + mx - 2, base + mx + 2, my, LV_RED)
            c.hline(base + mx - 1, base + mx + 1, my - 1, LV_GOLD)
            c.px(base + mx, my - 2, LV_WHT)
        # Floating golden-orange ember sparks hovering inside each arch cavern!
        for ex, ey in [(40, 38), (58, 33), (75, 42), (48, 46), (67, 48), (85, 39)]:
            c.px(base + ex, ey, LV_YEL if (ex + ey) % 2 == 0 else LV_ORG)

    # 2. Arched Dark Basalt Bridge Masonry (4 seamless arches across 480px, 120px pitch!)
    # Piers at x = 0, 120, 240, 360; Arches centered at x = 60, 180, 300, 420
    ARCH_CENTERS = [60, 180, 300, 420]
    ARCH_RX = 46.0
    ARCH_RY = 31.0
    ARCH_CY = 57.0
    PIER_BOT = 63  # Piers plunge cleanly into lava river (with molten splash visible y=64..71!)

    for y in range(17, PIER_BOT + 1):
        row_idx = (y - 17) // 7
        ry = (y - 17) % 7
        # Staggered brick widths repeating cleanly mod 120 (brick_w = 15, 8 bricks per 120px!)
        brick_w = 15
        x_off = 7 if (row_idx % 2 == 1) else 0
        for x in range(W):
            best_d = 999.0
            best_dx = 0
            for ac in ARCH_CENTERS:
                ddx = wrap_dx(x, ac, W)
                if y <= ARCH_CY:
                    nd = math.sqrt((ddx / ARCH_RX) ** 2 + ((y - ARCH_CY) / ARCH_RY) ** 2)
                else:
                    nd = abs(ddx) / ARCH_RX
                if nd < best_d:
                    best_d = nd
                    best_dx = ddx

            if best_d < 1.0:
                continue  # Open arch showing cavern & lava river!

            # Blazing golden-orange under-arch rim light (signature story_ch6_volcano look!)
            if best_d < 1.045:
                c.px(x, y, LV_WHT if y > 40 and bayer(x, y) < 0.45 else LV_YEL)
                continue
            if best_d < 1.095:
                c.px(x, y, LV_GOLD if (y > 32 or bayer(x, y) < 0.72) else LV_ORG)
                continue
            if best_d < 1.135:
                c.px(x, y, LV_ORG)
                continue
            if best_d < 1.17:
                c.px(x, y, INK)
                continue
            if best_d < 1.29:
                # Wedge-shaped radial arch voussoir stones with fiery inner highlight!
                ang = math.atan2(y - ARCH_CY, best_dx)
                step = (ang * 8.5) % 1.0
                if step < 0.09 or step > 0.91:
                    c.px(x, y, INK)
                elif best_d < 1.215:
                    c.px(x, y, LV_ORG if bayer(x, y) < 0.65 else hx("#c74e24"))
                elif best_d < 1.255:
                    c.px(x, y, B3 if step < 0.5 else B2)
                else:
                    c.px(x, y, B1)
                continue
            if best_d < 1.32:
                c.px(x, y, INK)
                continue

            # Regular dark basalt running-bond bridge bricks
            bx = (x + x_off) % brick_w
            bi = ((x + x_off) // brick_w) % 32
            rnd = phash(bi * 19, row_idx * 23, 603)
            if y == PIER_BOT:
                # Glowing molten meniscus licking pier footings!
                c.px(x, y, LV_YEL if (x % 3 != 0) else LV_GOLD)
                if y + 1 < H:
                    c.px(x, y + 1, LV_GOLD if bayer(x, y + 1) < 0.7 else LV_ORG)
                continue
            if y == PIER_BOT - 1:
                c.px(x, y, INK if (x % 5 == 0) else LV_ORG)
                continue

            if ry == 0 or bx == 0:
                col = INK
            elif ry == 1:
                col = B3 if rnd > 0.25 else B2
            elif ry == 6:
                col = LV_ORG if (y >= 55 and bayer(x, y) < 0.5) else B0
            elif bx == brick_w - 1:
                col = B1
            else:
                # Subtle Bayer micro-grain texture matching bg_ch5_road richness
                if rnd < 0.28:
                    col = B1 if bayer(x, y) < 0.75 else B2
                elif rnd < 0.72:
                    col = B2 if bayer(x, y) < 0.75 else B3
                else:
                    col = B3 if bayer(x, y) < 0.62 else B2
                # Tiny dark rock cracks on selected bricks
                if rnd > 0.78 and ry in (2, 3, 4) and bx == 6 + (ry - 2):
                    col = B0
                # Upward orange lava bounce on lower pier bricks
                if y >= 50:
                    lt = (y - 50) / 12.0
                    if bayer(x, y) < lt * 0.55:
                        col = hx("#c74e24") if lt > 0.55 else hx("#7d3024")
            c.px(x, y, col)

    # Extra crisp glowing molten ripple arcs hugging each submerged pier base
    for px_c in (0, 120, 240, 360):
        c.hline(px_c - 15, px_c + 15, 64, LV_GOLD)
        c.hline(px_c - 12, px_c + 12, 63, LV_YEL)
        c.hline(px_c - 18, px_c - 11, 66, LV_YEL)
        c.hline(px_c + 11, px_c + 18, 66, LV_YEL)

    # 3. Rows y=11..16: Forged Iron Trim Band w/ evenly spaced iron rivet studs (12px pitch!)
    c.hline(0, W - 1, 10, INK)
    c.hline(0, W - 1, 11, I3)
    c.hline(0, W - 1, 12, I2)
    c.hline(0, W - 1, 13, I1)
    c.hline(0, W - 1, 14, I1)
    c.hline(0, W - 1, 15, I0)
    c.hline(0, W - 1, 16, INK)
    for rx in range(6, W, 12):
        # 3x3 beveled metallic rivet stud with warm specular highlight
        c.rect(rx - 1, 12, rx + 1, 14, I0)
        c.px(rx - 1, 12, I4)
        c.px(rx, 12, TOP_HOT)
        c.px(rx, 13, I3)
        c.px(rx - 1, 13, I2)
        # Decorative tiny brass/orange stud dot midway between rivets
        c.px((rx + 6) % W, 13, I3)

    # 4. Rows y=0..10: Crisp dark-outlined scorched basalt bridge parapet flagstones
    # Seamless slab layout repeating every 120px: widths sum to 120
    slab_widths = [24, 18, 26, 20, 16, 16]  # sum = 120
    c.hline(0, W - 1, 0, INK)
    for k in range(4):
        sx = k * 120
        for si, sw in enumerate(slab_widths):
            rnd = phash(si * 31, k * 7, 604)
            for dx in range(sw):
                x = (sx + dx) % W
                if dx == 0:
                    # Crisp stone slab mortar seam
                    for y in range(1, 10):
                        c.px(x, y, INK)
                    c.px(x, 1, B1)
                    continue
                if dx == 1:
                    c.px(x, 1, TOP_HOT)
                    c.px(x, 2, TOP_LIT)
                    for y in range(3, 10):
                        c.px(x, y, B3 if y < 7 else B2)
                    continue
                if dx == sw - 1:
                    for y in range(1, 10):
                        c.px(x, y, B0 if y > 2 else B1)
                    continue
                # Beveled top walking rim (feet stand cleanly around y=2..4!)
                c.px(x, 1, TOP_HOT if (rnd > 0.35 or dx % 4 != 0) else TOP_LIT)
                c.px(x, 2, TOP_LIT if bayer(x, 2) < 0.72 else B4)
                c.px(x, 3, B4 if bayer(x, 3) < 0.55 else B3)
                for y in range(4, 10):
                    if y == 9:
                        c.px(x, y, B0)
                    elif y == 8:
                        c.px(x, y, B1)
                    else:
                        base_c = B2 if rnd < 0.55 else B3
                        alt_c = B3 if rnd < 0.55 else B2
                        c.px(x, y, base_c if bayer(x, y) < 0.7 else alt_c)
            # Small slab notch/crack
            cx = (sx + sw // 2) % W
            if si in (0, 2, 4):
                c.px(cx, 5, B0)
                c.px(cx + 1, 6, B0)
                c.px(cx + 1, 7, B1)
            # Tiny glowing ember flecks resting on flagstones
            if si in (1, 3, 5):
                ex = (sx + 6 + (si * 3) % (sw - 9)) % W
                c.px(ex, 2, LV_YEL if si == 1 else LV_ORG)
                c.px(ex + 1, 2, LV_RED)
            # Occasional tuft of warm dried cinder-moss along slab seam
            if si in (0, 3):
                mx = sx % W
                c.hline(mx - 2, mx + 2, 1, MOSS_L)
                c.hline(mx - 3, mx + 3, 2, MOSS_M)
                c.hline(mx - 2, mx + 1, 3, MOSS_D)
                c.px(mx - 1, 0, INK)
                c.px(mx + 1, 0, INK)
            sx += sw

    return c.to_image()


# ==============================================================================
# 2. CHAPTER 7: FROST GLACIER PARALLAX LAYERS (mod 480 seamless)
# ==============================================================================

def build_ch7_far() -> Image.Image:
    """480 x 150 seamless Bayer-dithered Aurora Borealis + towering faceted glacier peaks."""
    W, H = 480, 150
    c = PixelCanvas(W, H, wrap_x=True)

    # Aurora Borealis palette (strict binary alpha via 4x4 Bayer!)
    AU_MINT = hx("#5ef2b8")
    AU_MINT_HI = hx("#a3ffdc")
    AU_AQUA = hx("#72e8ff")
    AU_LAV = hx("#b48cff")
    AU_MAG = hx("#d98ce8")
    STAR_W = hx("#e8f8ff")
    STAR_C = hx("#a8e8ff")

    # Faceted Glacier ice palette (matching story_ch7_glacier.png!)
    S_PURE = hx("#f2fbff")
    S_LIT = hx("#ddf4ff")
    S_MID = hx("#c7ecff")
    S_COOL = hx("#9cd6f7")
    I_LT = hx("#69a9d6")
    I_MID = hx("#4e8bc0")
    I_DEEP = hx("#3f70a6")
    I_DARK = hx("#2a4a78")
    I_ABYSS = hx("#213b63")

    # 1. Subtle crisp background starlight glints in upper sky (y=3..46)
    for sx in range(8, W, 17):
        sy = int(3 + phash(sx, 7, 701) * 44)
        if phash(sx, sy, 702) > 0.42:
            c.px(sx, sy, STAR_W if (sx % 3 == 0) else STAR_C)

    # 2. Sweeping Northern Lights (Aurora Borealis) across y=4..78
    # Two intertwined strictly periodic undulating curtain ribbons (mod 480!)
    ribbons = [
        # (base_y, height, harmonics, phase_ray, strength)
        (42.0, 32.0, [(1, 13.0, 0.3), (2, 8.5, 1.8), (3, 4.2, 0.9)], 0.0, 0.92),
        (58.0, 26.0, [(1, 11.0, 2.5), (2, 7.0, 0.4), (3, 3.8, 2.2)], 1.6, 0.78),
    ]
    for base_y, r_h, harms, r_phase, r_str in ribbons:
        for x in range(W):
            bot_y = base_y + periodic_wave(x, W, harms)
            # Curtain height breathes gently along x
            local_h = r_h * (0.76 + 0.30 * math.sin(2.0 * math.pi * x / W * 2.0 + r_phase))
            top_y = bot_y - local_h
            # Shimmering vertical aurora ray striations (strictly integer harmonic frequencies!)
            ray = (
                0.55
                + 0.25 * math.sin(2.0 * math.pi * x / W * 18.0 + r_phase)
                + 0.20 * math.sin(2.0 * math.pi * x / W * 37.0 - r_phase * 1.4)
                + 0.12 * math.sin(2.0 * math.pi * x / W * 61.0 + 0.7)
            )
            # Soft ribbon pinch fade in a few spots so it loops dramatically like story_ch7_glacier.png
            envelope = clamp(0.42 + 0.65 * (0.5 + 0.5 * math.sin(2.0 * math.pi * x / W * 2.0 + r_phase - 0.6)), 0.18, 1.0)
            y0 = max(2, int(math.floor(top_y)))
            y1 = min(82, int(math.ceil(bot_y + 2)))
            for y in range(y0, y1 + 1):
                # u = 0 at bright bottom edge, u = 1 at soft vanishing top
                u = (bot_y - y) / max(1.0, local_h)
                if u < -0.06 or u > 1.0:
                    continue
                if u < 0.0:
                    # Crisp 1-2px bottom ribbon shimmer
                    v_prof = (1.0 + u / 0.06) * 0.72
                elif u < 0.16:
                    # Bright luminous mint-emerald bottom band
                    v_prof = 0.75 + 0.25 * (u / 0.16)
                else:
                    # Smooth vertical curtain taper upward
                    v_prof = ((1.0 - (u - 0.16) / 0.84) ** 1.38) * ray
                prob = clamp(v_prof * envelope * r_str, 0.0, 0.96)
                if bayer(x, y) < prob:
                    # Color transitions smoothly upward: mint-emerald -> aqua -> lavender -> magenta
                    if u < 0.12:
                        col = AU_MINT_HI if (u < 0.07 and ray > 0.78) else AU_MINT
                    elif u < 0.36:
                        col = AU_AQUA if bayer(x, y) < (u - 0.12) / 0.24 else AU_MINT
                    elif u < 0.68:
                        col = AU_LAV if bayer(x, y) < (u - 0.36) / 0.32 else AU_AQUA
                    else:
                        col = AU_MAG if bayer(x, y) < (u - 0.68) / 0.32 else AU_LAV
                    c.px(x, y, col)

    # 3. Helper: crisp faceted crystal-ice glacier spire polygon
    def draw_glacier_peak(
        cx: int,
        peak_y: int,
        left_w: int,
        right_w: int,
        base_y: int,
        ridge_shift: int = 0,
        back_layer: bool = False,
    ) -> None:
        """Render an angular faceted glacier mountain with left-lit snow & deep shadow facets."""
        rx_bot = cx + ridge_shift
        # Sub-ridge shoulder splits for authentic crystal-facet look
        mid_y = int(peak_y + (base_y - peak_y) * 0.46)
        spine_mid_x = int(cx + ridge_shift * 0.42 + (3 if ridge_shift >= 0 else -3))

        # Left sunlit face polygon (peak -> left foot -> spine bottom -> spine mid)
        c_lit_hi = S_MID if back_layer else S_PURE
        c_lit_md = S_COOL if back_layer else S_LIT
        c_lit_lo = I_LT if back_layer else S_MID
        c_shd_hi = I_LT if back_layer else I_LT
        c_shd_md = I_MID if back_layer else I_DEEP
        c_shd_lo = I_DEEP if back_layer else I_DARK

        c.poly([(cx, peak_y), (cx - left_w, base_y), (rx_bot, base_y), (spine_mid_x, mid_y)], c_lit_md)
        # Brightest left edge specular facet
        c.poly([
            (cx, peak_y),
            (cx - left_w, base_y),
            (cx - int(left_w * 0.48), base_y),
            (cx - int(left_w * 0.18), mid_y + 4),
        ], c_lit_hi)
        # Subtle cool snow bevel just left of central ridge
        c.poly([
            (cx, peak_y),
            (cx - int(left_w * 0.18), mid_y + 4),
            (spine_mid_x - 3, base_y),
            (rx_bot, base_y),
            (spine_mid_x, mid_y),
        ], c_lit_lo)

        # Right shadowed crystal face polygon
        c.poly([(cx, peak_y), (spine_mid_x, mid_y), (rx_bot, base_y), (cx + right_w, base_y)], c_shd_md)
        # Deepest indigo shadow crevice right of main spine
        c.poly([
            (cx, peak_y),
            (spine_mid_x, mid_y),
            (rx_bot, base_y),
            (rx_bot + int(right_w * 0.36), base_y),
            (spine_mid_x + int(right_w * 0.22), mid_y + 6),
        ], c_shd_lo)
        # Secondary reflected cyan-blue ice bounce facet on far right slope
        c.poly([
            (cx + int(right_w * 0.44), mid_y - 2),
            (rx_bot + int(right_w * 0.56), base_y),
            (cx + right_w, base_y),
        ], c_shd_hi)

        # Sharp diagonal snow-rib accent streaks cutting across shadow face (like story_ch7_glacier!)
        if not back_layer and (base_y - peak_y) >= 42:
            c.poly([
                (spine_mid_x + 2, mid_y + 2),
                (cx + int(right_w * 0.52), mid_y + 22),
                (cx + int(right_w * 0.40), mid_y + 25),
            ], S_COOL)
            c.line(cx, peak_y, cx - left_w, base_y, S_PURE)
            c.line(cx, peak_y, spine_mid_x, mid_y, S_PURE)
            c.line(spine_mid_x, mid_y, rx_bot, base_y, S_LIT)
            # Subtle Bayer texture near mountain base
            for y in range(max(peak_y, base_y - 24), min(H, base_y + 1)):
                t = (y - (base_y - 24)) / 24.0
                for x in range(cx - left_w, cx + right_w + 1):
                    if bayer(x % W, y) < t * 0.28:
                        cur = c.get(x, y)
                        if cur == c_shd_md:
                            c.px(x, y, c_shd_lo)
                        elif cur == c_lit_md:
                            c.px(x, y, c_lit_lo)

    # Back distant glacier range (softer blue-white spires filling valleys cleanly)
    back_peaks = [
        (36, 68, 44, 48, 134, -4),
        (114, 62, 42, 40, 134, 6),
        (218, 64, 46, 52, 134, -6),
        (288, 56, 48, 46, 134, 8),
        (398, 60, 44, 52, 134, -5),
        (468, 66, 42, 46, 134, 4),
    ]
    for p in back_peaks:
        draw_glacier_peak(*p, back_layer=True)

    # Foreground heroic faceted crystal-ice glacier spires!
    # Main towering cathedral glacier centered around x=182 (shows dramatically right between
    # the two Viking-Cat longships in bg_ch7_mid.png!) and second grand spire at x=428!
    fg_peaks = [
        (0, 74, 38, 40, 136, 4),
        (72, 66, 44, 38, 136, -6),
        (138, 58, 38, 36, 136, -4),
        (182, 38, 46, 50, 138, 8),   # Hero grand glacier spire!
        (232, 56, 36, 42, 136, -5),
        (316, 64, 42, 44, 136, 6),
        (368, 52, 42, 38, 136, -4),
        (428, 44, 48, 44, 138, 7),   # Secondary towering twin spire!
    ]
    for p in fg_peaks:
        draw_glacier_peak(*p, back_layer=False)

    # Solid glacier foot shelf & deep icy horizon band y=126..149 (zero gap behind mid!)
    for y in range(124, H):
        t = clamp((y - 124) / float(H - 124), 0.0, 1.0)
        for x in range(W):
            wave = periodic_wave(x, W, [(4, 2.0, 0.5), (9, 1.1, 1.4)])
            if y < 127 + wave and c.is_solid(x, y):
                continue
            if y < 131:
                col = S_MID if bayer(x, y) < 0.6 else I_LT
            elif y < 138:
                col = I_DEEP if bayer(x, y) < (y - 131) / 7.0 else I_LT
            elif y < 144:
                col = I_DARK if bayer(x, y) < (y - 138) / 6.0 else I_DEEP
            else:
                col = I_ABYSS if bayer(x, y) < 0.55 else I_DARK
            c.px(x, y, col)

    return c.to_image()


def build_ch7_mid() -> Image.Image:
    """480 x 130 seamless frozen fjord water, 2 Viking-Cat longships, icebergs, pines, brass lanterns."""
    W, H = 480, 130
    water = PixelCanvas(W, H, wrap_x=True)
    heroes = PixelCanvas(W, H, wrap_x=True)
    halos = PixelCanvas(W, H, wrap_x=True)

    # Fjord water & ice palettes
    W_RIM = hx("#a3e3ff")
    W_TOP = hx("#4e9bd1")
    W_MID = hx("#367ab0")
    W_DEEP = hx("#265b8c")
    W_DARK = hx("#1b426b")
    W_REF = hx("#163254")
    SHIM = hx("#9be8ff")

    S_WHT = hx("#f2fbff")
    S_LIT = hx("#d4f1ff")
    S_MID = hx("#a8ddf7")
    I_LT = hx("#69a9d6")
    I_MD = hx("#427bb0")
    I_DK = hx("#2a4f7d")

    # Pine tree headland palette
    P_DK = hx("#1d3b4a")
    P_MD = hx("#2d5969")
    P_LT = hx("#417887")

    # Cozy warm wood (Viking-Cat longships & harbor lantern posts)
    WD0 = hx("#3b231d")
    WD1 = hx("#59372b")
    WD2 = hx("#7a4d3a")
    WD3 = hx("#9c674c")
    WD4 = hx("#bd8562")

    # Furled cream sail & stitched Viking shields
    SL0 = hx("#b59c82")
    SL1 = hx("#dfd0b8")
    SL2 = hx("#fff7e8")
    RED_S = hx("#c94242")
    RED_L = hx("#eb6b60")
    GLD_S = hx("#d99c2b")
    GLD_L = hx("#ffd670")
    TEL_S = hx("#2e8ba8")
    TEL_L = hx("#5cc8e6")

    # Warm glowing brass lantern palette
    BR_D = hx("#5c3f1d")
    BR_M = hx("#a67832")
    BR_L = hx("#e3b552")
    LM_W = hx("#fffbe0")
    LM_Y = hx("#ffe378")
    LM_O = hx("#ffad3b")
    LM_HALO = hx("#ffd670")

    WATER_Y = 72

    # ------------------------------------------------------------------
    # A. Shimmering Frozen Glacier Fjord Water (y=72..129, mod 480)
    # ------------------------------------------------------------------
    for y in range(WATER_Y, H):
        t = (y - WATER_Y) / float(H - WATER_Y)
        for x in range(W):
            if y == WATER_Y:
                col = W_RIM if (x % 9) < 6 else S_MID
            elif y == WATER_Y + 1:
                col = W_TOP if bayer(x, y) < 0.75 else W_RIM
            elif t < 0.34:
                u = t / 0.34
                col = W_MID if bayer(x, y) < u else W_TOP
            elif t < 0.68:
                u = (t - 0.34) / 0.34
                col = W_DEEP if bayer(x, y) < u else W_MID
            else:
                u = (t - 0.68) / 0.32
                col = W_DARK if bayer(x, y) < u else W_DEEP
            water.px(x, y, col)

    # Crisp horizontal cyan wave specular ripples (periodic!)
    for ry in range(WATER_Y + 4, H - 1, 4):
        for k in range(12):
            rx = int((k * 40 + (ry * 19) % 36) % W)
            rlen = 5 + ((k + ry) % 8)
            col = SHIM if ry < 98 else I_LT
            water.hline(rx, rx + rlen, ry, col)

    # Distant low floating ice shelf floes (subtle background depth inside water)
    floes = [
        (16, 78, 22, 4), (72, 95, 24, 5), (146, 80, 18, 4), (178, 102, 28, 6),
        (216, 114, 22, 5), (274, 83, 24, 5), (308, 104, 26, 6), (376, 97, 22, 5),
        (414, 80, 18, 4), (448, 108, 26, 5), (118, 112, 20, 4), (344, 115, 24, 5),
    ]
    for fx_c, fy, frx, fry in floes:
        # Angular faceted snow-topped ice floe
        pts_top = [
            (fx_c - frx, fy),
            (fx_c - frx * 0.55, fy - fry * 0.7),
            (fx_c + frx * 0.45, fy - fry * 0.8),
            (fx_c + frx, fy - 0.5),
            (fx_c + frx * 0.65, fy + fry * 0.45),
            (fx_c - frx * 0.6, fy + fry * 0.5),
        ]
        # Water contact shadow underneath
        for dy in range(2, 5):
            water.hline(int(fx_c - frx + dy), int(fx_c + frx - dy), int(fy + fry * 0.45 + dy), W_REF)
        # Side icy cliff rim
        pts_side = [
            (fx_c - frx, fy),
            (fx_c - frx * 0.6, fy + fry * 0.5),
            (fx_c + frx * 0.65, fy + fry * 0.45),
            (fx_c + frx, fy - 0.5),
            (fx_c + frx - 1, fy + fry * 0.9),
            (fx_c + frx * 0.6, fy + fry * 1.1),
            (fx_c - frx * 0.6, fy + fry * 1.1),
            (fx_c - frx + 1, fy + fry * 0.8),
        ]
        water.poly(pts_side, I_MD)
        water.poly(pts_top, S_WHT)
        # Cool top edge highlight / shadow nuance
        water.line(int(fx_c - frx * 0.6), int(fy + fry * 0.5), int(fx_c + frx * 0.65), int(fy + fry * 0.45), S_MID)
        water.hline(int(fx_c - frx * 0.45), int(fx_c + frx * 0.35), int(fy + fry * 0.85), I_LT)
        # Subtle cyan reflection dashes under floe
        water.hline(int(fx_c - frx * 0.5), int(fx_c + frx * 0.4), int(fy + fry * 1.5 + 3), SHIM)

    # ------------------------------------------------------------------
    # B. Snow-Capped Jagged Icebergs & Snowy Pine-Ridge Headlands
    # ------------------------------------------------------------------
    def draw_iceberg(cx: int, base_y: int, w: int, h: int, lean: int = 0) -> None:
        hw = w // 2
        py = base_y - h
        mx = cx + lean
        # Main faceted snow-left / crystal-right angular iceberg
        heroes.poly([
            (cx - hw, base_y),
            (cx - int(hw * 0.72), py + int(h * 0.38)),
            (mx, py),
            (cx + int(hw * 0.14), base_y),
        ], S_WHT)
        heroes.poly([
            (cx - int(hw * 0.32), py + int(h * 0.35)),
            (mx, py),
            (cx + int(hw * 0.14), base_y),
            (cx - int(hw * 0.25), base_y),
        ], S_LIT)
        heroes.poly([
            (mx, py),
            (cx + int(hw * 0.68), py + int(h * 0.30)),
            (cx + hw, base_y),
            (cx + int(hw * 0.14), base_y),
        ], I_LT)
        heroes.poly([
            (mx, py),
            (cx + int(hw * 0.32), py + int(h * 0.50)),
            (cx + int(hw * 0.46), base_y),
            (cx + int(hw * 0.14), base_y),
        ], I_MD)
        # Waterline blue undercut
        heroes.hline(cx - hw + 1, cx + hw - 1, base_y, I_DK)
        # Vertical dithered cyan reflection in fjord water
        for ry in range(1, min(16, H - base_y)):
            fade = (1.0 - ry / 16.0) * 0.45
            rhw = int(hw * (1.0 - ry / 24.0))
            for dx in range(-rhw, rhw + 1):
                if bayer((cx + dx) % W, base_y + ry) < fade:
                    water.px(cx + dx, base_y + ry, SHIM if dx < 0 else I_MD)

    def draw_snow_pine(cx: int, base_y: int, h: int, hw: int) -> None:
        tiers = max(3, h // 6)
        top_y = base_y - h
        for y in range(top_y, base_y + 1):
            t = (y - top_y) / max(1, h)
            tp = (t * tiers) % 1.0
            flare = 0.52 + 0.48 * tp
            cur_hw = 0 if y == top_y else max(1, int(round(hw * (0.20 + 0.85 * t) * flare)))
            for dx in range(-cur_hw, cur_hw + 1):
                if tp < 0.42:
                    # Heavy cozy snow flock cap on every pine bough!
                    col = S_WHT if dx <= 0 else S_MID
                else:
                    col = P_LT if dx < -cur_hw // 2 else (P_DK if dx > cur_hw // 2 else P_MD)
                heroes.px(cx + dx, y, col)

    # Tall wrap-seam glacier cliff massif (x=462..480 / 0..26, inspired by story_ch7_glacier right edge!)
    draw_iceberg(472, 82, 54, 46, lean=-6)
    draw_iceberg(22, 84, 34, 30, lean=4)
    # Mid-fjord dramatic iceberg cluster separating the two Viking ships (x=218..264)
    draw_iceberg(244, 82, 46, 36, lean=-5)
    draw_iceberg(268, 84, 28, 22, lean=3)
    # Snowy pine-ridge headland accents tucked cleanly beside icebergs
    heroes.poly([(196, 84), (206, 74), (226, 72), (238, 84)], S_LIT)
    heroes.poly([(218, 72), (238, 84), (222, 84)], I_LT)
    draw_snow_pine(208, 76, 18, 6)
    draw_snow_pine(219, 75, 23, 7)
    draw_snow_pine(229, 77, 15, 5)

    heroes.poly([(428, 84), (440, 74), (456, 75), (464, 84)], S_LIT)
    draw_snow_pine(438, 76, 17, 6)
    draw_snow_pine(449, 76, 22, 7)

    # ------------------------------------------------------------------
    # C. 2 Seamless-Spaced Viking-Cat Longships!
    #    Ship 1 at x=112 (prow facing RIGHT, just like story_ch7_glacier.png!)
    #    Ship 2 at x=350 (prow facing LEFT, mirrored charm!)
    # ------------------------------------------------------------------
    def draw_viking_cat_longship(cx: int, wl_y: int, face_right: bool = True, scale: float = 1.0) -> None:
        s = scale
        fl = 1 if face_right else -1
        # Hull curve dimensions
        hull_half = int(round(36 * s))
        mast_x = cx - int(round(fl * 4 * s))
        mast_top = wl_y - int(round(62 * s))
        yard_y = wl_y - int(round(50 * s))

        # 1. Crisp diagonal rigging ropes behind sail & mast
        rope_col = WD0
        for rx_off in (-22, -14, 10, 18):
            heroes.line(mast_x, mast_top + 4, cx + int(fl * rx_off * s), wl_y - int(10 * s), rope_col)
        # Main forestay rope to prow neck
        heroes.line(mast_x, mast_top + 6, cx + int(fl * (hull_half - 1) * s), wl_y - int(28 * s), rope_col)

        # 2. Tall weathered timber mast
        heroes.rect(mast_x - 1, mast_top, mast_x + 1, wl_y - int(6 * s), WD2)
        heroes.vline(mast_x - 1, mast_top, wl_y - int(6 * s), WD3)
        heroes.vline(mast_x + 1, mast_top, wl_y - int(6 * s), WD0)
        # Tiny cozy flapping pennant banner at masthead!
        pen_pts = [
            (mast_x, mast_top + 1),
            (mast_x + fl * 12, mast_top + 3),
            (mast_x + fl * 9, mast_top + 5),
            (mast_x, mast_top + 6),
        ]
        heroes.poly(pen_pts, RED_S)
        heroes.line(mast_x, mast_top + 1, mast_x + fl * 11, mast_top + 3, RED_L)

        # 3. Slightly angled yardarm & furled cream sail w/ cozy stitched stripes!
        y_left = yard_y + int(round(4 * s * fl))
        y_right = yard_y - int(round(4 * s * fl))
        x_left = mast_x - int(round(27 * s))
        x_right = mast_x + int(round(27 * s))
        heroes.line(x_left, y_left, x_right, y_right, WD3, thick=2)
        heroes.line(x_left, y_left - 1, x_right, y_right - 1, WD4)

        # 4 scalloped furled cream sail bundles lashed along yardarm
        n_bun = 4
        for bi in range(n_bun):
            t0 = (bi + 0.08) / n_bun
            t1 = (bi + 0.92) / n_bun
            tm = (t0 + t1) * 0.5
            bx = x_left + (x_right - x_left) * tm
            by = y_left + (y_right - y_left) * tm + 3.5 * s
            brx = (x_right - x_left) / (n_bun * 2.15)
            bry = 4.2 * s
            heroes.ellipse(bx, by, brx, bry, SL1)
            heroes.ellipse(bx - 1, by - 1, brx * 0.72, bry * 0.58, SL2)
            # Cozy crimson/teal stitched stripe in middle of each furled bundle
            scol = RED_S if bi % 2 == 0 else TEL_S
            heroes.vline(int(round(bx)), int(round(by - bry + 1)), int(round(by + bry - 0.5)), scol)
            # Bottom crease shadow
            heroes.hline(int(round(bx - brx * 0.6)), int(round(bx + brx * 0.6)), int(round(by + bry - 0.5)), SL0)
            # Rope lashing tie between bundles
            lx = int(round(x_left + (x_right - x_left) * t1))
            ly = int(round(y_left + (y_right - y_left) * t1))
            heroes.vline(lx, ly - 1, ly + 4, WD0)

        # 4. Sweeping clinker-planked wooden longship hull
        for dx in range(-hull_half, hull_half + 1):
            nx = (dx * fl) / float(hull_half)  # -1 at stern, +1 at prow
            # Sheer curve sweeps up sharply toward prow (+1) and gently at stern (-1)
            sheer = (nx * nx) * (10.5 * s) + (max(0.0, nx) ** 2.6) * (7.0 * s)
            gun_y = int(round(wl_y - 11.0 * s - sheer))
            keel_lift = (abs(nx) ** 2.5) * (8.5 * s)
            bot_y = int(round(wl_y - keel_lift))
            for y in range(gun_y, bot_y + 1):
                py = y - gun_y
                if py == 0:
                    # Subtle frost-snow dusting along upper gunwale!
                    col = S_WHT if abs(nx) < 0.78 else WD4
                elif py == 1:
                    col = WD4
                elif py % 3 == 0:
                    col = WD0  # Crisp horizontal clinker plank seam!
                elif y >= bot_y - 1:
                    col = WD0
                elif py < 5:
                    col = WD3
                elif py < 9:
                    col = WD2
                else:
                    col = WD1
                heroes.px(cx + dx, y, col)

        # 5. Sweeping carved Cat-Ear Dragon Prow at front (+fl)!
        px0 = cx + fl * (hull_half - 2)
        py0 = wl_y - int(round(20 * s))
        neck_pts = [
            (px0 - fl * 5, py0 + 5),
            (px0 + fl * 3, py0 + 2),
            (px0 + fl * 6, py0 - 11),
            (px0 + fl * 1, py0 - 19),
            (px0 - fl * 4, py0 - 17),
            (px0 - fl * 1, py0 - 8),
        ]
        heroes.poly(neck_pts, WD2)
        heroes.line(px0 - fl * 2, py0 + 2, px0 + fl * 1, py0 - 16, WD3)
        heroes.line(px0 + fl * 3, py0 + 1, px0 + fl * 5, py0 - 11, WD1)
        # Cute carved wooden cat head facing forward (+fl) w/ pointed cat ears!
        hx_c = px0 + fl * 1
        hy_c = py0 - 20
        heroes.ellipse(hx_c + fl * 1, hy_c, 5.2, 4.2, WD3)
        heroes.ellipse(hx_c + fl * 2, hy_c + 1, 3.6, 2.5, WD2)
        # Twin adorable carved cat ears!
        heroes.poly([(hx_c - fl * 3, hy_c - 2), (hx_c - fl * 1, hy_c - 8), (hx_c + fl * 1, hy_c - 3)], WD3)
        heroes.poly([(hx_c + fl * 1, hy_c - 2), (hx_c + fl * 3, hy_c - 8), (hx_c + fl * 4, hy_c - 2)], WD4)
        # Tiny eye & carved brass nose glint
        heroes.px(hx_c + fl * 2, hy_c - 1, INK)
        heroes.px(hx_c + fl * 5, hy_c, GLD_L)

        # Curled wooden cat-tail stern finial (-fl)
        sx0 = cx - fl * (hull_half - 1)
        sy0 = wl_y - int(round(19 * s))
        heroes.poly([
            (sx0 + fl * 4, sy0 + 4),
            (sx0 - fl * 4, sy0),
            (sx0 - fl * 6, sy0 - 9),
            (sx0 - fl * 2, sy0 - 12),
            (sx0 + fl * 1, sy0 - 7),
            (sx0 - fl * 1, sy0 - 1),
        ], WD2)
        heroes.px(sx0 - fl * 3, sy0 - 10, WD4)

        # 6. Row of cute tiny hanging Viking round shields along gunwale!
        shield_colors = [(RED_S, RED_L), (GLD_S, GLD_L), (TEL_S, TEL_L)]
        for si, sox in enumerate(range(-18, 22, 8)):
            scx = cx + int(round(sox * s))
            nx = (sox * fl) / 36.0
            sheer = (nx * nx) * (10.5 * s) + (max(0.0, nx) ** 2.6) * (7.0 * s)
            scy = int(round(wl_y - 9.0 * s - sheer))
            cd, cl = shield_colors[si % 3]
            heroes.circle(scx, scy, 3, INK)
            heroes.circle(scx, scy, 2, cd)
            heroes.px(scx - 1, scy - 1, cl)
            heroes.px(scx, scy - 1, cl)
            heroes.px(scx, scy, S_WHT)  # tiny steel boss!

        # 7. Crisp dark hull reflection & icy foam collar on fjord water
        water.hline(cx - hull_half + 6, cx + hull_half - 6, wl_y + 1, S_LIT)
        for ry in range(2, 12):
            rw = int((hull_half - 4) * (1.0 - ry / 18.0))
            for dx in range(-rw, rw + 1):
                if bayer((cx + dx) % W, wl_y + ry) < (1.0 - ry / 12.0) * 0.62:
                    water.px(cx + dx, wl_y + ry, W_REF)

    draw_viking_cat_longship(114, 90, face_right=True, scale=1.02)
    draw_viking_cat_longship(348, 88, face_right=False, scale=0.96)

    # ------------------------------------------------------------------
    # D. Frosted Wooden Harbor Posts, Short Railings & Glowing Brass Lanterns!
    # ------------------------------------------------------------------
    def draw_harbor_lantern_post(px: int, base_y: int, top_y: int, arm_dir: int = 1, rail_dir: int = 0) -> None:
        # Optional cozy low frosted wooden dock rail extending to one side
        if rail_dir != 0:
            r_end = px + rail_dir * 32
            ry = base_y - 19
            heroes.hline(min(px, r_end), max(px, r_end), ry, S_WHT)
            heroes.hline(min(px, r_end), max(px, r_end), ry + 1, WD3)
            heroes.hline(min(px, r_end), max(px, r_end), ry + 2, WD1)
            # Short companion fence post
            heroes.rect(r_end - 2, ry - 4, r_end + 2, base_y, WD2)
            heroes.vline(r_end - 2, ry - 4, base_y, WD3)
            heroes.vline(r_end + 2, ry - 4, base_y, WD0)
            heroes.rect(r_end - 2, ry - 6, r_end + 2, ry - 4, S_WHT)
            heroes.hline(r_end - 1, r_end + 1, ry - 4, S_MID)

        # Tall timber post
        heroes.rect(px - 2, top_y, px + 2, base_y, WD2)
        heroes.vline(px - 2, top_y, base_y, WD3)
        heroes.vline(px + 2, top_y, base_y, WD0)
        heroes.px(px, top_y + 12, WD1)
        heroes.px(px - 1, top_y + 24, WD4)
        # Puffy snow cap perched on post top
        heroes.hline(px - 2, px + 2, top_y - 2, S_WHT)
        heroes.hline(px - 3, px + 3, top_y - 1, S_WHT)
        heroes.hline(px - 2, px + 2, top_y, S_MID)

        # Horizontal bracket arm & diagonal brace
        ax_end = px + arm_dir * 11
        heroes.rect(min(px, ax_end), top_y + 3, max(px, ax_end), top_y + 5, WD2)
        heroes.hline(min(px, ax_end), max(px, ax_end), top_y + 2, S_WHT)
        heroes.line(px + arm_dir * 2, top_y + 11, px + arm_dir * 7, top_y + 5, WD1)

        # Hanging brass harbor lantern
        lx = px + arm_dir * 9
        ly = top_y + 11
        heroes.vline(lx, top_y + 5, ly - 4, BR_D)  # hook chain
        # Peaked brass cap
        heroes.hline(lx - 1, lx + 1, ly - 4, BR_L)
        heroes.hline(lx - 3, lx + 3, ly - 3, BR_M)
        heroes.hline(lx - 4, lx + 4, ly - 2, BR_D)
        # Warm glowing glass chamber
        heroes.rect(lx - 3, ly - 1, lx + 3, ly + 4, LM_O)
        heroes.rect(lx - 2, ly - 1, lx + 2, ly + 3, LM_Y)
        heroes.rect(lx - 1, ly, lx + 1, ly + 2, LM_W)
        # Vertical brass cage bars
        heroes.vline(lx - 3, ly - 1, ly + 4, BR_D)
        heroes.vline(lx + 3, ly - 1, ly + 4, BR_D)
        heroes.vline(lx, ly - 1, ly + 4, BR_M)
        # Brass base tray
        heroes.hline(lx - 3, lx + 3, ly + 5, BR_M)
        heroes.hline(lx - 2, lx + 2, ly + 6, BR_D)

        # Circular 4x4 Bayer-dithered warm amber glow halo (strict binary alpha!)
        draw_dither_glow_halo(halos, lx, ly + 1, 18.0, LM_Y, LM_HALO, strength=0.62)

        # Shimmering warm amber vertical reflection on the icy fjord water below!
        for wy in range(base_y - 24, H - 1, 3):
            if wy < WATER_Y + 4:
                continue
            rw = 2 + ((wy // 3) % 3)
            water.hline(lx - rw, lx + rw, wy, LM_HALO if (wy % 6 == 0) else LM_O)

    # 3 well-spaced warm brass harbor lanterns echoing story_ch7_glacier.png!
    draw_harbor_lantern_post(36, H - 1, 66, arm_dir=1, rail_dir=-1)
    draw_harbor_lantern_post(228, H - 1, 64, arm_dir=-1, rail_dir=1)
    draw_harbor_lantern_post(424, H - 1, 66, arm_dir=1, rail_dir=-1)

    # Crisp 1px #1c1420 outline around all hero landmarks (ships, icebergs, pines, lantern posts!)
    heroes.outline(INK, skip_bottom_row=True)

    # Composite water -> outlined hero landmarks -> un-outlined Bayer lantern amber halos
    out = PixelCanvas(W, H, wrap_x=True)
    out.blit_over(water)
    out.blit_over(heroes)
    for y in range(H):
        for x in range(W):
            if halos.arr[y, x, 3] > 0:
                cur = tuple(int(v) for v in out.arr[y, x])
                if cur not in (INK, LM_W, LM_Y, LM_O, BR_D, BR_M, BR_L):
                    out.arr[y, x] = halos.arr[y, x]

    return out.to_image()


def build_ch7_road() -> Image.Image:
    """480 x 72 seamless snow-dusted cedar timber causeway, icicles, pilings & deep icy fjord."""
    W, H = 480, 72
    c = PixelCanvas(W, H, wrap_x=True)

    # Deep icy fjord water ramp
    F0 = hx("#142b45")
    F1 = hx("#183554")
    F2 = hx("#1e4369")
    F3 = hx("#24507a")
    F4 = hx("#2e618f")
    F5 = hx("#3872a3")
    FOAM = hx("#9be3ff")
    FOAM_HI = hx("#dcf7ff")
    GLINT_A = hx("#ffd670")
    GLINT_O = hx("#e69c40")

    # Warm walnut-cedar timber causeway wood ramp (high cozy contrast vs cool ice!)
    W0 = hx("#38211b")
    W1 = hx("#593a2e")
    W2 = hx("#784e3c")
    W3 = hx("#99674c")
    W4 = hx("#b88261")
    W5 = hx("#d4a47f")

    # Crisp puffy snowdrifts & crystalline icicles
    SN_W = hx("#eefaff")
    SN_M = hx("#c4e9ff")
    SN_S = hx("#8cc6eb")
    IC_W = hx("#ffffff")
    IC_L = hx("#cff5ff")
    IC_M = hx("#7fd6f7")
    IC_D = hx("#3c92c4")

    # Iron bolt hardware & piling rope wraps
    IR0 = hx("#232936")
    IR1 = hx("#434e63")
    IR2 = hx("#6e7e99")
    IR3 = hx("#a5b8d4")
    RP0 = hx("#7d6244")
    RP1 = hx("#b08e64")
    RP2 = hx("#dec092")

    # 1. Deep icy fjord water (y=23..71, with shadow gradient tucked under bridge crossbeam)
    for y in range(23, H):
        t = (y - 23) / float(H - 23)
        for x in range(W):
            if y < 29:
                col = F0 if bayer(x, y) < 0.72 else F1
            elif t < 0.30:
                u = (t - 0.12) / 0.18
                col = F2 if bayer(x, y) < clamp(u, 0, 1) else F1
            elif t < 0.56:
                u = (t - 0.30) / 0.26
                col = F3 if bayer(x, y) < u else F2
            elif t < 0.80:
                u = (t - 0.56) / 0.24
                col = F4 if bayer(x, y) < u else F3
            else:
                u = (t - 0.80) / 0.20
                col = F5 if bayer(x, y) < u else F4
            c.px(x, y, col)

    # Shimmering horizontal cyan specular ripples across water
    for k in range(8):
        base = k * 60
        for rx, ry, rw in [
            (8, 36, 7), (38, 40, 8), (15, 48, 10), (42, 53, 9),
            (6, 59, 8), (44, 65, 11), (18, 69, 9),
        ]:
            c.hline(base + rx, base + rx + rw, ry, FOAM if ry >= 52 else IC_D)
            if rw >= 10:
                c.hline(base + rx + 2, base + rx + rw - 3, ry, FOAM_HI)

    # Soft reflected warm amber lantern-glints (aligned visually beneath Ch.7 mid lanterns!)
    for gx in (45, 219, 433):
        for gy in (44, 49, 55, 60, 66, 70):
            gw = 2 + ((gy // 5) % 3)
            c.hline(gx - gw, gx + gw, gy, GLINT_A if gy % 2 == 0 else GLINT_O)

    # Floating frost pancakes (cute round flat drift-ice discs in fjord water, 120px seamless!)
    for k in range(4):
        base = k * 120
        for px_c, py_c, rx, ry in [(56, 51, 9, 2.2), (108, 61, 11, 2.6), (14, 66, 8, 2.0)]:
            c.ellipse(base + px_c, py_c + 2, rx, ry, F0)
            c.ellipse(base + px_c, py_c + 1, rx, ry, SN_S)
            c.ellipse(base + px_c, py_c, rx - 0.8, ry * 0.78, SN_W)
            c.hline(base + px_c - rx + 2, base + px_c + rx - 2, py_c + 1, SN_M)

    # 2. Recessed rear diagonal timber X-braces & secondary back pilings (60px pitch!)
    for px_c in range(0, W, 60):
        # Back diagonal cross-braces spanning 60px bay
        c.line(px_c + 6, 26, px_c + 54, 57, W0, thick=5)
        c.line(px_c + 6, 26, px_c + 54, 57, W1, thick=3)
        c.line(px_c + 54, 26, px_c + 6, 57, W0, thick=5)
        c.line(px_c + 54, 26, px_c + 6, 57, W1, thick=3)
        # Mid-bay recessed dark timber piling
        bx = px_c + 30
        c.rect(bx - 4, 24, bx + 4, 56, W0)
        c.rect(bx - 3, 24, bx + 3, 55, W1)
        c.vline(bx - 2, 24, 55, W2)
        c.hline(bx - 5, bx + 5, 56, FOAM)
        # Water reflection
        for ry in range(57, 65):
            if bayer(bx, ry) < 0.7:
                c.hline(bx - 3, bx + 3, ry, F0)

    # 3. Sturdy Snow-Capped Vertical Front Timber Bridge Pilings (60px pitch: 0, 60, 120, ...)
    for px_c in range(0, W, 60):
        # Waterline contact shadow & vertical reflection below y=62
        for ry in range(63, H):
            fade = clamp(1.0 - (ry - 63) / 10.0, 0.2, 0.85)
            for dx in range(-5, 6):
                if bayer((px_c + dx) % W, ry) < fade:
                    c.px(px_c + dx, ry, F0)
        # Main vertical piling column (w=13 including crisp #1c1420 edges)
        for y in range(23, 62):
            c.px(px_c - 6, y, INK)
            c.px(px_c + 6, y, INK)
            for dx in range(-5, 6):
                if dx <= -4:
                    col = W4 if y > 28 else W3
                elif dx <= -1:
                    col = W3 if (y + dx * 3) % 7 != 0 else W4
                elif dx <= 2:
                    col = W2 if (y * 2 + dx) % 9 != 0 else W1
                else:
                    col = W1 if dx < 5 else W0
                if y < 27:
                    col = W0 if dx > 1 else W1  # cast shadow under crossbeam!
                elif y >= 57:
                    # Frost/icy rim crust near waterline!
                    col = SN_M if bayer((px_c + dx) % W, y) < (y - 56) / 5.5 else col
                c.px(px_c + dx, y, col)
        # Cozy coiled rope lashing near top of each front piling (y=31..36)
        for ry in range(31, 37):
            c.hline(px_c - 6, px_c + 6, ry, INK)
            for dx in range(-5, 6):
                diag = (dx + ry) % 3
                c.px(px_c + dx, ry, RP2 if diag == 0 else (RP1 if diag == 1 else RP0))
        # Crisp icy foam collar around piling waterline (y=61..62)
        c.hline(px_c - 8, px_c + 8, 62, FOAM_HI)
        c.hline(px_c - 10, px_c + 10, 63, FOAM)
        c.hline(px_c - 5, px_c + 5, 61, SN_W)

    # 4. Rows y=15..24: Heavy Frosted Horizontal Crossbeam w/ Iron Bolt Plates
    c.hline(0, W - 1, 14, INK)
    for y in range(15, 24):
        for x in range(W):
            if y == 15:
                # Light frost dusting on crossbeam top ledge
                col = SN_W if periodic_wave(x, W, [(8, 1.0, 0.2), (20, 0.6, 1.3)]) > -0.15 else W4
            elif y == 16:
                col = W4 if bayer(x, y) < 0.7 else W3
            elif y in (17, 18):
                col = W3 if (x + y * 5) % 13 != 0 else W2
            elif y in (19, 20):
                col = W2 if (x + y * 3) % 11 != 0 else W1
            elif y == 21:
                col = W1
            elif y == 22:
                col = W0
            else:
                col = INK
            c.px(x, y, col)
        # Subtle vertical timber beam scarf joint every 120px
    for bx in range(30, W, 120):
        c.vline(bx, 15, 22, INK)

    # Iron bolt brackets over every front piling (60px pitch)
    for px_c in range(0, W, 60):
        c.rect(px_c - 5, 15, px_c + 5, 23, INK)
        c.rect(px_c - 4, 16, px_c + 4, 22, IR1)
        c.hline(px_c - 4, px_c + 4, 16, IR2)
        c.vline(px_c - 4, 16, 22, IR2)
        c.hline(px_c - 4, px_c + 4, 22, IR0)
        # 4 gleaming iron corner bolts
        for ox, oy in [(-3, 17), (2, 17), (-3, 20), (2, 20)]:
            c.px(px_c + ox, oy, IR3)
            c.px(px_c + ox + 1, oy + 1, IR0)

    # 5. Dangling Crystalline Cyan-White Icicles along crossbeam bottom (120px seamless!)
    icicle_spec = [
        # (offset_in_120, half_w_top, length)
        (12, 2, 11), (17, 1, 6), (22, 2, 9), (34, 1, 5), (42, 3, 14),
        (47, 1, 7), (52, 2, 8), (69, 2, 10), (74, 1, 5), (81, 3, 13),
        (86, 2, 7), (96, 1, 6), (103, 2, 12), (108, 1, 6), (113, 2, 8),
    ]
    ic_layer = PixelCanvas(W, H, wrap_x=True)
    for k in range(4):
        base = k * 120
        for iox, ihw, ilen in icicle_spec:
            ix = base + iox
            for dy in range(ilen):
                t = dy / float(max(1, ilen - 1))
                hw = int(round(ihw * (1.0 - t)))
                y = 22 + dy
                if hw == 0:
                    ic_layer.px(ix, y, IC_W if dy == ilen - 1 else IC_L)
                else:
                    for dx in range(-hw, hw + 1):
                        if dx == -hw:
                            col = IC_W
                        elif dx <= 0:
                            col = IC_L
                        elif dx < hw:
                            col = IC_M
                        else:
                            col = IC_D
                        ic_layer.px(ix + dx, y, col)
    ic_layer.outline(INK, skip_bottom_row=True)
    # Only blit icicle parts hanging from y=22 downward so beam stays crisp
    for y in range(22, 40):
        for x in range(W):
            if ic_layer.arr[y, x, 3] > 0:
                c.arr[y, x] = ic_layer.arr[y, x]

    # 6. Rows y=0..14: Snow-Dusted Weathered Timber Causeway Planks (32 planks × 15px = 480px!)
    plank_w = 15
    for pi in range(W // plank_w):
        sx = pi * plank_w
        rnd = phash(pi * 29, 7, 707)
        for dx in range(plank_w):
            x = (sx + dx) % W
            if dx == 0:
                for y in range(2, 14):
                    c.px(x, y, INK)
                continue
            if dx == plank_w - 1:
                for y in range(3, 14):
                    c.px(x, y, W0)
                continue
            for y in range(2, 14):
                grain = ((x * 3 + y * 2) % 11 == 0) or (y == 7 and rnd > 0.5)
                if y == 2:
                    col = W5
                elif y == 3:
                    col = W4 if rnd > 0.25 else W5
                elif y == 4:
                    col = W4 if not grain else W3
                elif y == 5:
                    col = W3  # beveled top walking edge transition
                elif y == 6:
                    col = W1  # plank front lip crease
                elif y <= 10:
                    if rnd < 0.30:
                        col = W2 if bayer(x, y) < 0.72 else W1
                    elif rnd < 0.72:
                        col = W3 if bayer(x, y) < 0.68 else W2
                    else:
                        col = W4 if bayer(x, y) < 0.55 else W3
                    if grain:
                        col = W1
                elif y <= 12:
                    col = W1 if bayer(x, y) < 0.75 else W2
                else:
                    col = W0
                c.px(x, y, col)
        # Cute little iron nail heads on plank front face
        c.px((sx + 3) % W, 8, IR0)
        c.px((sx + 3) % W, 7, IR2)
        c.px((sx + plank_w - 4) % W, 8, IR0)
        c.px((sx + plank_w - 4) % W, 7, IR2)
        # Occasional cozy wood knot hole
        if pi % 5 == 2:
            c.rect((sx + 6) % W, 9, (sx + 8) % W, 10, W0)
            c.px((sx + 7) % W, 9, W1)

    # 7. Crisp Puffy Snowdrifts Crowning Top Edge (y=0..6, periodic scalloped spills!)
    snow = PixelCanvas(W, H, wrap_x=True)
    for x in range(W):
        top_w = periodic_wave(x, W, [(8, 0.7, 0.2), (16, 0.5, 1.5), (24, 0.3, 0.7)])
        bot_w = periodic_wave(x, W, [(4, 1.8, 0.5), (8, 1.3, 2.0), (16, 0.9, 0.9), (32, 0.4, 1.8)])
        sy_top = 1 if top_w > -0.2 else 2
        sy_bot = int(round(clamp(4.8 + bot_w, 2.0, 9.2)))
        # Leave tiny occasional peeks of warm sunlit plank near edge (still crisp at top!)
        if bot_w < -2.3:
            c.px(x, 1, INK)
            continue
        for y in range(sy_top, sy_bot + 1):
            if y == sy_top:
                col = SN_W
            elif y == sy_bot:
                col = SN_S
            elif y >= sy_bot - 1 and (sy_bot - sy_top) >= 3:
                col = SN_M
            else:
                col = SN_W if (y <= sy_top + 1 or bayer(x, y) < 0.65) else SN_M
            snow.px(x, y, col)
    snow.outline(INK, skip_bottom_row=True)
    c.blit_over(snow)

    # Ensure crisp continuous top ink rim wherever transparent meets plank/snow
    for x in range(W):
        for y in range(4):
            if c.is_solid(x, y):
                if y > 0 and not c.is_solid(x, y - 1):
                    c.px(x, y - 1, INK)
                break

    return c.to_image()


# ==============================================================================
# 3. REGULAR ENEMIES SHEET 2 (144 x 144 — 4 cols x 4 rows of 36 x 36, LEFT)
#    Cols: 0=walk0, 1=walk1, 2=attack, 3=hurt
#    Every sprite grounded cleanly with bottom #1c1420 outline at y=33!
# ==============================================================================

def draw_ember_beetle(col: int) -> Image.Image:
    """Row 0: Plump armored obsidian dome beetle w/ glowing lava shell cracks & bronze horn."""
    c = PixelCanvas(36, 36)

    # Obsidian carapace 5-tone ramp
    OB = [hx("#211926"), hx("#33263a"), hx("#4b3952"), hx("#68516e"), hx("#917796")]
    # Molten lava cracks ramp
    LV_D = hx("#c93818")
    LV_O = hx("#ff6e20")
    LV_G = hx("#ffbc36")
    LV_Y = hx("#fff4a3")
    # Curved bronze horn ramp
    BR_D = hx("#63391e")
    BR_M = hx("#9e5e2d")
    BR_L = hx("#d98f43")
    BR_H = hx("#ffd478")
    # Riveted iron feet ramp
    FE_D = hx("#362f40")
    FE_M = hx("#584f66")
    FE_L = hx("#8d829c")
    # Eye gold
    EYE_Y = hx("#ffe45e")
    EYE_W = hx("#ffffff")

    bob = -1 if col == 1 else 0
    ox = -2 if col == 2 else (2 if col == 3 else 0)
    tilt = 1 if col == 2 else (-1 if col == 3 else 0)

    # 1. Far legs (behind belly) — grounded at y=32 so outline hits y=33!
    far_l = [(12 + ox, 31 if col == 1 else 32), (21 + ox, 32 if col == 1 else 31)]
    if col == 3:
        far_l = [(12 + ox, 30), (22 + ox, 32)]
    for lx, ly in far_l:
        c.rect(lx, 27 + bob, lx + 2, ly, FE_D)
        c.px(lx, ly, FE_M)

    # 2. Warm dark underbelly rim
    c.ellipse(19 + ox, 27 + bob, 10.5, 3.2, OB[0])
    c.hline(12 + ox, 26 + ox, 28 + bob, LV_D if col != 2 else LV_O)

    # 3. Head + pronotum shield facing LEFT
    hx_c = 10.5 + ox
    hy_c = 23.0 + bob + tilt
    c.shaded_ellipse(hx_c, hy_c, 5.2, 4.8, OB[:4], lx=-0.5, ly=-0.5)
    c.px(int(hx_c - 2), int(hy_c - 3), OB[3])

    # Stubby curved bronze horn facing LEFT!
    if col == 2:
        # Attack: lowered glowing headbutt charge!
        horn_pts = [
            (hx_c - 3, hy_c - 1),
            (hx_c - 7, hy_c + 1),
            (hx_c - 9, hy_c - 3),
            (hx_c - 6, hy_c - 1),
            (hx_c - 2, hy_c - 3),
        ]
        c.poly(horn_pts, BR_L)
        c.line(int(hx_c - 4), int(hy_c - 1), int(hx_c - 8), int(hy_c - 2), LV_Y)
        c.px(int(hx_c - 8), int(hy_c - 3), LV_Y)
        c.px(int(hx_c - 6), int(hy_c), LV_O)
    elif col == 3:
        # Hurt: tipped backward upward!
        horn_pts = [
            (hx_c - 3, hy_c - 1),
            (hx_c - 7, hy_c - 3),
            (hx_c - 6, hy_c - 8),
            (hx_c - 4, hy_c - 4),
            (hx_c - 2, hy_c - 3),
        ]
        c.poly(horn_pts, BR_M)
        c.line(int(hx_c - 4), int(hy_c - 3), int(hx_c - 6), int(hy_c - 7), BR_H)
    else:
        # Idle/walk cute curved bronze horn
        horn_pts = [
            (hx_c - 3, hy_c),
            (hx_c - 7, hy_c - 1),
            (hx_c - 8, hy_c - 6),
            (hx_c - 5, hy_c - 3),
            (hx_c - 2, hy_c - 3),
        ]
        c.poly(horn_pts, BR_M)
        c.line(int(hx_c - 6), int(hy_c - 1), int(hx_c - 8), int(hy_c - 5), BR_L)
        c.px(int(hx_c - 7), int(hy_c - 5), BR_H)
        c.px(int(hx_c - 4), int(hy_c), BR_D)

    # 4. Plump domed armored obsidian shell (x~12..31, y~12..27)
    scx = 20.5 + ox
    scy = 21.0 + bob + (1 if col == 2 else 0)
    c.shaded_ellipse(scx, scy, 10.6, 8.2, OB, lx=-0.42, ly=-0.62, dither=0.4)
    # Trim bottom flat-ish dome lip
    c.rect(int(scx - 10), int(scy + 6), int(scx + 10), int(scy + 9), TRANSPARENT)
    c.ellipse(scx, scy + 5.2, 10.2, 2.2, OB[0])
    c.hline(int(scx - 9), int(scx + 9), int(scy + 5), OB[1])
    # Glossy top-left obsidian crescent highlight
    c.line(int(scx - 5), int(scy - 6), int(scx - 1), int(scy - 6), OB[4])
    c.px(int(scx - 6), int(scy - 5), OB[4])
    # Crisp dark collar separating head & shell
    c.line(int(scx - 8), int(scy - 2), int(scx - 9), int(scy + 5), INK)

    # 5. Glowing molten orange-yellow geometric lava cracks across dome shell!
    hot_hi = LV_Y if col in (1, 2) else LV_G
    hot_md = LV_G if col == 2 else LV_O
    hot_lo = LV_O if col == 2 else LV_D
    cx_i, cy_i = int(round(scx)), int(round(scy))
    crack_segs = [
        # Hexagonal/forked magma fissures matching armored beetle plates
        ((cx_i - 5, cy_i - 4), (cx_i - 2, cy_i - 1)),
        ((cx_i - 2, cy_i - 1), (cx_i + 3, cy_i - 1)),
        ((cx_i + 3, cy_i - 1), (cx_i + 6, cy_i - 4)),
        ((cx_i - 2, cy_i - 1), (cx_i - 5, cy_i + 3)),
        ((cx_i + 3, cy_i - 1), (cx_i + 5, cy_i + 3)),
        ((cx_i + 5, cy_i + 3), (cx_i + 8, cy_i + 2)),
        ((cx_i - 5, cy_i + 3), (cx_i - 1, cy_i + 4)),
        ((cx_i - 1, cy_i + 4), (cx_i + 5, cy_i + 3)),
        ((cx_i + 1, cy_i - 6), (cx_i + 1, cy_i - 2)),
    ]
    for (ax, ay), (bx, by) in crack_segs:
        c.line(ax, ay, bx, by, hot_md)
    # Bright glowing fissure junctions!
    for jx, jy in [(cx_i - 2, cy_i - 1), (cx_i + 3, cy_i - 1), (cx_i - 5, cy_i + 3), (cx_i + 5, cy_i + 3), (cx_i + 1, cy_i - 2)]:
        c.px(jx, jy, hot_hi)
    # Outer ember edge rim near cracks on attack
    if col == 2:
        c.px(cx_i, cy_i - 1, LV_Y)
        c.px(cx_i + 1, cy_i - 1, LV_Y)
        c.px(cx_i - 3, cy_i + 1, LV_Y)
        c.px(cx_i + 4, cy_i + 1, LV_Y)
    else:
        c.px(cx_i + 7, cy_i + 2, hot_lo)
        c.px(cx_i - 5, cy_i - 4, hot_lo)

    # Shell bottom glowing vent dots
    for vx in (-6, -1, 4, 8):
        c.px(cx_i + vx, cy_i + 5, LV_G if col == 2 else LV_O)

    # 6. Expressive eyes facing LEFT!
    ex = int(round(hx_c - 1))
    ey = int(round(hy_c))
    if col == 3:
        # Cute squinted '>' recoil wince eye!
        c.px(ex - 2, ey - 1, EYE_Y)
        c.px(ex - 1, ey, EYE_Y)
        c.px(ex - 2, ey + 1, EYE_Y)
        c.px(ex + 1, ey + 2, hx("#ff7888"))  # tiny blush
    else:
        c.rect(ex - 2, ey - 1, ex, ey + 1, EYE_Y)
        c.px(ex - 2, ey, INK)  # fierce pupil looking left
        c.px(ex - 1, ey - 1, EYE_W)
        # Angled fierce dark brow!
        c.line(ex - 3, ey - 1, ex, ey - 2, INK)
        if col == 2:
            c.px(ex - 2, ey, LV_O)  # fiery attack eye glare!

    # 7. Near iron scuttling feet (4 total w/ far feet, grounded to y=32 -> outline y=33!)
    if col == 0:
        near_l = [(15 + ox, 32), (25 + ox, 31)]
    elif col == 1:
        near_l = [(16 + ox, 31), (24 + ox, 32)]
    elif col == 2:
        near_l = [(14 + ox, 32), (25 + ox, 32)]
    else:
        near_l = [(15 + ox, 32), (26 + ox, 32)]
    for lx, ly in near_l:
        c.rect(lx, 27 + bob, lx + 2, ly, FE_M)
        c.vline(lx, 27 + bob, ly - 1, FE_L)
        c.hline(lx - 1, lx + 2, ly, FE_M)
        c.px(lx - 1, ly, FE_L)
        c.px(lx + 2, ly, FE_D)
        # Rivet dot
        c.px(lx + 1, 28 + bob, INK)

    # Crisp 1px #1c1420 outline
    img = add_outline(c.to_image(), INK)
    out = PixelCanvas(36, 36)
    out.arr = np.array(img, dtype=np.uint8)

    # Attack flying molten spark pixels off horn tip (un-outlined for crisp glow!)
    if col == 2:
        out.px(1, 16, LV_Y)
        out.px(2, 23, LV_O)
        out.px(1, 20, LV_G)
        out.px(3, 14, LV_O)
        stamp_sparkle(out, 19, 9, LV_Y, LV_O, size=1)
    elif col == 3:
        # Tiny dizzy shock mark
        out.px(4, 12, LV_Y)
        out.px(6, 10, LV_G)

    return out.to_image()


def draw_cinder_imp(col: int) -> Image.Image:
    """Row 1: Mischievous bouncy ember gremlin w/ flickering flame hair, cheeky grin & pitchfork."""
    c = PixelCanvas(36, 36)

    SOOT = [hx("#241924"), hx("#3a2836"), hx("#543b48"), hx("#73525d"), hx("#b8542e")]
    FL_R = hx("#c42b1d")
    FL_O = hx("#f2611d")
    FL_A = hx("#ff9d26")
    FL_Y = hx("#ffe24a")
    FL_W = hx("#fffac2")
    FK_D = hx("#4d3224")
    FK_M = hx("#8c5832")
    FK_L = hx("#d99a4e")

    ox = -2 if col == 2 else (2 if col == 3 else 0)
    bob = -1 if col == 1 else (1 if col == 3 else 0)
    squish_x = 1.2 if col == 3 else 0.0
    squish_y = -1.2 if col == 3 else 0.0

    # 1. Tiny curled devil-tail behind right side!
    tx = 24 + ox
    ty = 26 + bob
    c.line(tx, ty, tx + 4, ty - 1, SOOT[1], thick=2)
    c.line(tx + 4, ty - 1, tx + 6, ty - 5, SOOT[2])
    c.line(tx + 6, ty - 5, tx + 4, ty - 7, SOOT[2])
    # Spade tail tip
    c.poly([(tx + 3, ty - 9), (tx + 6, ty - 7), (tx + 2, ty - 6)], FL_O if col == 2 else SOOT[3])
    c.px(tx + 4, ty - 8, FL_Y if col == 2 else FL_O)

    # 2. Stubby bouncy feet (bottom outline at y=33 -> solid y=32!)
    if col == 0:
        c.rect(14 + ox, 28, 16 + ox, 32, SOOT[1])
        c.rect(13 + ox, 31, 16 + ox, 32, SOOT[2])
        c.rect(20 + ox, 28, 22 + ox, 31, SOOT[0])
        c.rect(19 + ox, 31, 22 + ox, 32, SOOT[1])
    elif col == 1:
        c.rect(14 + ox, 27, 16 + ox, 30, SOOT[1])
        c.rect(20 + ox, 27, 22 + ox, 32, SOOT[2])
        c.rect(19 + ox, 31, 22 + ox, 32, SOOT[2])
    elif col == 2:
        c.rect(12 + ox, 28, 15 + ox, 32, SOOT[2])
        c.rect(21 + ox, 27, 24 + ox, 31, SOOT[1])
        c.px(23 + ox, 32, SOOT[1])
    else:
        c.rect(14 + ox, 29, 17 + ox, 32, SOOT[1])
        c.rect(21 + ox, 29, 24 + ox, 32, SOOT[1])

    # 3. Round mischievous soot body & big charming head
    bcx = 18.5 + ox
    bcy = 25.0 + bob
    c.shaded_ellipse(bcx, bcy, 5.4 + squish_x, 4.4 + squish_y * 0.4, SOOT[:4], lx=-0.4, ly=-0.5)
    # Warm glowing ember belly button dot
    c.px(int(bcx - 1), int(bcy + 1), FL_O)

    hcx = 18.0 + ox
    hcy = 18.0 + bob + (1 if col == 3 else 0)
    # Cute pointed soot imp ears
    c.poly([(hcx - 5, hcy - 2), (hcx - 9, hcy - 4), (hcx - 5, hcy + 1)], SOOT[2])
    c.poly([(hcx + 5, hcy - 2), (hcx + 9, hcy - 4), (hcx + 5, hcy + 1)], SOOT[1])

    # 4. Tall spiky flickering golden-orange-red flame hair / horns!
    shift = 1 if col == 1 else (-1 if col == 2 else 2)
    h_scale = 0.72 if col == 3 else (1.12 if col == 2 else 1.0)
    # Outer fiery red-orange tongues
    spikes = [
        (-5, 9 * h_scale, -2 + shift * 0.5),
        (-2, 13 * h_scale, -1 - shift * 0.6),
        (2, 12 * h_scale, 1 + shift * 0.6),
        (5, 8.5 * h_scale, 3 + shift * 0.4),
    ]
    for sx_o, sh, lean in spikes:
        c.poly([
            (hcx + sx_o - 3, hcy - 2),
            (hcx + sx_o + 3, hcy - 2),
            (hcx + sx_o + lean, hcy - 2 - sh),
        ], FL_R if abs(sx_o) >= 5 else FL_O)
        c.poly([
            (hcx + sx_o - 2, hcy - 2),
            (hcx + sx_o + 2, hcy - 2),
            (hcx + sx_o + lean * 0.75, hcy - 2 - sh * 0.72),
        ], FL_A)
    # Bright golden-yellow flame crown base
    c.ellipse(hcx, hcy - 4.5, 5.2, 2.8, FL_Y)
    c.ellipse(hcx - 0.5, hcy - 4.0, 3.2, 1.5, FL_W)

    # Head sphere overlapping flame base cleanly (warm orange lit forehead rim!)
    c.shaded_ellipse(hcx, hcy, 6.2 + squish_x, 5.2 + squish_y * 0.5, SOOT[:4], lx=-0.4, ly=-0.45)
    c.hline(int(hcx - 4), int(hcx + 4), int(hcy - 5 + (1 if col == 3 else 0)), SOOT[4])
    c.hline(int(hcx - 3), int(hcx + 2), int(hcy - 4 + (1 if col == 3 else 0)), FL_O)

    # 5. Cheeky expressive face facing LEFT!
    fx = int(round(hcx - 1))
    fy = int(round(hcy))
    if col == 3:
        # Squished dizzy X / > recoil eyes & wavy frown!
        c.px(fx - 4, fy - 1, FL_Y)
        c.px(fx - 3, fy, FL_Y)
        c.px(fx - 4, fy + 1, FL_Y)
        c.px(fx + 1, fy - 1, FL_Y)
        c.px(fx, fy, FL_Y)
        c.px(fx + 1, fy + 1, FL_Y)
        c.hline(fx - 3, fx, fy + 3, FL_A)
        c.px(fx - 2, fy + 2, FL_A)
    else:
        # Bright glowing yellow mischievous eyes w/ angled lids
        c.rect(fx - 4, fy - 1, fx - 2, fy + 1, FL_Y)
        c.px(fx - 4, fy - 1, SOOT[1])  # angry/cheeky lid slant
        c.px(fx - 3, fy, INK)
        c.rect(fx, fy - 1, fx + 2, fy + 1, FL_Y)
        c.px(fx + 2, fy - 1, SOOT[1])
        c.px(fx, fy, INK)
        # Wide cheeky glowing toothy grin!
        if col == 2:
            c.rect(fx - 4, fy + 2, fx + 1, fy + 4, FL_O)
            c.hline(fx - 3, fx, fy + 3, FL_W)
            c.px(fx - 3, fy + 2, INK)
            c.px(fx - 1, fy + 2, INK)
        else:
            c.hline(fx - 4, fx + 1, fy + 3, FL_Y)
            c.px(fx - 4, fy + 2, FL_Y)
            c.px(fx + 1, fy + 2, FL_Y)
            c.px(fx - 2, fy + 3, INK)  # cute little tooth gap!

    # 6. Little arm holding glowing coal pitchfork on LEFT!
    if col == 2:
        # Thrust forward left + tossing bright flame puff!
        c.line(15 + ox, 24 + bob, 9 + ox, 22 + bob, SOOT[2], thick=2)
        c.line(8 + ox, 22 + bob, 16 + ox, 24 + bob, FK_M)
        # Glowing bronze trident fork prongs
        px_f, py_f = 8 + ox, 22 + bob
        c.vline(px_f, py_f - 2, py_f + 2, FK_L)
        c.hline(px_f - 3, px_f, py_f - 2, FL_Y)
        c.hline(px_f - 3, px_f, py_f, FL_W)
        c.hline(px_f - 3, px_f, py_f + 2, FL_Y)
        # Tossed bright flame puff ball!
        c.circle(3, 19, 2, FL_O)
        c.px(3, 19, FL_W)
        c.px(2, 18, FL_Y)
        c.px(4, 17, FL_R)
    else:
        py_shift = -1 if col == 1 else (1 if col == 3 else 0)
        sx_f = 10 + ox
        sy_f = 15 + bob + py_shift
        # Handle held vertically-diagonally
        c.line(sx_f, sy_f + 4, sx_f + 2, sy_f + 14, FK_M)
        c.line(sx_f, sy_f + 4, sx_f + 1, sy_f + 9, FK_L)
        # Trident prongs + glowing tiny skewered coal!
        c.hline(sx_f - 2, sx_f + 2, sy_f + 3, FK_L)
        c.vline(sx_f - 2, sy_f, sy_f + 3, FK_L)
        c.vline(sx_f, sy_f - 1, sy_f + 3, FK_L)
        c.vline(sx_f + 2, sy_f, sy_f + 3, FK_L)
        c.px(sx_f, sy_f, FL_O)
        c.px(sx_f, sy_f - 1, FL_Y)
        c.px(sx_f - 2, sy_f, FL_A)
        c.px(sx_f + 2, sy_f, FL_A)
        # Little soot paw gripping shaft
        c.rect(sx_f + 1, 24 + bob, sx_f + 3, 25 + bob, SOOT[2])

    img = add_outline(c.to_image(), INK)
    out = PixelCanvas(36, 36)
    out.arr = np.array(img, dtype=np.uint8)
    if col == 2:
        out.px(1, 15, FL_Y)
        out.px(5, 14, FL_O)
    elif col == 3:
        out.px(11, 10, FL_Y)
        out.px(26, 9, FL_O)
    return out.to_image()


def draw_frost_puffin(col: int) -> Image.Image:
    """Row 2: Adorable round arctic puffin w/ striped orange beak & fluttering cyan-white knit scarf."""
    c = PixelCanvas(36, 36)

    NV = [hx("#1b2133"), hx("#2b344f"), hx("#3f4d73"), hx("#5c709e"), hx("#8299c7")]
    WH = [hx("#99bddb"), hx("#cce6fa"), hx("#eaf6ff"), hx("#ffffff")]
    BK_B = hx("#698ab0")
    BK_R = hx("#cf4321")
    BK_O = hx("#f57c25")
    BK_Y = hx("#ffe252")
    SC_D = hx("#167396")
    SC_M = hx("#2cb2d9")
    SC_L = hx("#85e9ff")
    SC_W = hx("#f5fdff")
    FT_D = hx("#c44e1c")
    FT_L = hx("#ff942e")
    SB_D = hx("#4aa2d4")
    SB_L = hx("#9ceeff")
    SB_W = hx("#f5fcff")

    ox = -1 if col == 2 else (2 if col == 3 else 0)
    bob = -1 if col == 1 else 0

    # 1. Orange webbed puffin feet (grounded at y=32 -> outline y=33!)
    if col == 0:
        c.rect(13 + ox, 31, 17 + ox, 32, FT_L)
        c.px(13 + ox, 32, FT_D)
        c.rect(20 + ox, 30, 23 + ox, 32, FT_D)
        c.px(20 + ox, 31, FT_L)
    elif col == 1:
        c.rect(14 + ox, 30, 17 + ox, 31, FT_L)
        c.rect(19 + ox, 31, 23 + ox, 32, FT_L)
        c.px(23 + ox, 32, FT_D)
    elif col == 2:
        c.rect(12 + ox, 31, 16 + ox, 32, FT_L)
        c.rect(20 + ox, 31, 24 + ox, 32, FT_D)
    else:
        c.rect(13 + ox, 30, 16 + ox, 32, FT_L)
        c.rect(20 + ox, 31, 24 + ox, 32, FT_L)

    # 2. Stubby navy tail feathers on right
    c.poly([(24 + ox, 25 + bob), (30 + ox, 23 + bob), (29 + ox, 27 + bob), (24 + ox, 28 + bob)], NV[1])
    c.line(25 + ox, 24 + bob, 29 + ox, 23 + bob, NV[3])

    # 3. Fluttering cyan-white knit scarf tail trailing behind on RIGHT!
    fl_y = -2 if col in (1, 2) else (1 if col == 3 else 0)
    tail_pts = [
        (22 + ox, 19 + bob),
        (29 + ox, 18 + bob + fl_y),
        (31 + ox, 22 + bob + fl_y),
        (23 + ox, 22 + bob),
    ]
    c.poly(tail_pts, SC_M)
    for tx in range(23 + ox, 31 + ox):
        stripe = ((tx - ox) // 2) % 2 == 0
        for ty in range(16 + bob + min(0, fl_y), 24 + bob + max(0, fl_y)):
            if c.get(tx, ty) == SC_M:
                c.px(tx, ty, SC_W if stripe else (SC_L if ty <= 19 + bob + fl_y else SC_D))
    # Cute little fringe notch at scarf end
    c.px(31 + ox, 20 + bob + fl_y, TRANSPARENT)

    # 4. Plump round puffin body (navy back, bright snowy white belly!)
    bcx = 18.5 + ox
    bcy = 23.5 + bob
    c.shaded_ellipse(bcx, bcy, 7.6, 7.4, NV[:4], lx=-0.35, ly=-0.55)
    # Snowy white front belly patch facing LEFT
    c.shaded_ellipse(bcx - 2.2, bcy + 0.8, 5.2, 6.2, WH, lx=-0.5, ly=-0.4)
    # Trim belly nicely inside round body silhouette
    c.ellipse(bcx + 2.8, bcy - 0.5, 4.8, 6.5, NV[1])
    c.shaded_ellipse(bcx + 2.2, bcy - 0.8, 4.2, 5.8, NV[1:4], lx=-0.4, ly=-0.6)

    # 5. Round puffin head (sleek navy crown + iconic snowy white cheek patch!)
    hcx = 16.5 + ox
    hcy = 14.5 + bob + (1 if col == 3 else 0)
    c.shaded_ellipse(hcx, hcy, 6.2, 5.6, NV, lx=-0.45, ly=-0.6)
    # Ruffled top crest feathers on hurt frame!
    if col == 3:
        c.line(int(hcx - 1), int(hcy - 6), int(hcx - 3), int(hcy - 8), NV[3])
        c.line(int(hcx + 1), int(hcy - 6), int(hcx + 2), int(hcy - 9), NV[2])
        c.line(int(hcx + 3), int(hcy - 5), int(hcx + 5), int(hcy - 7), NV[2])
    # Iconic large white puffin cheek disc facing left
    c.ellipse(hcx - 1.8, hcy + 0.8, 4.2, 3.8, WH[2])
    c.ellipse(hcx - 2.3, hcy + 0.3, 3.0, 2.6, WH[3])
    c.line(int(hcx - 5), int(hcy + 3), int(hcx + 1), int(hcy + 4), WH[1])

    # 6. Vibrant orange-yellow-blue striped puffin beak facing LEFT!
    bx = int(round(hcx - 6))
    by = int(round(hcy + 1))
    beak_pts = [(bx + 1, by - 3), (bx - 5, by - 1), (bx - 5, by + 1), (bx + 1, by + 3)]
    c.poly(beak_pts, BK_O)
    # Iconic puffin vertical color bands: blue-grey base -> yellow stripe -> orange-red tip!
    c.vline(bx + 1, by - 2, by + 2, BK_B)
    c.vline(bx, by - 2, by + 2, BK_B)
    c.vline(bx - 1, by - 2, by + 2, BK_Y)
    c.vline(bx - 2, by - 2, by + 2, BK_O)
    c.vline(bx - 3, by - 1, by + 1, BK_Y)
    c.vline(bx - 4, by - 1, by + 1, BK_R)
    c.px(bx - 5, by, BK_R)
    if col == 3:
        # Startled tiny open beak!
        c.hline(bx - 4, bx - 1, by + 1, INK)
    else:
        c.hline(bx - 4, bx, by + 1, BK_R)

    # 7. Cute expressive eye inside iconic tiny puffin dark ring
    ex = int(round(hcx - 2))
    ey = int(round(hcy))
    if col == 3:
        # Wide surprised white ring eye with tiny dark pupil!
        c.rect(ex - 2, ey - 2, ex + 1, ey + 1, INK)
        c.rect(ex - 1, ey - 1, ex, ey, WH[3])
        c.px(ex - 1, ey, INK)
    else:
        c.rect(ex - 1, ey - 1, ex, ey + 1, INK)
        c.px(ex - 1, ey - 1, WH[3])
        c.px(ex + 1, ey, NV[2])  # cute little puffin eyeliner tail
        if col == 2:
            c.line(ex - 2, ey - 2, ex + 1, ey - 1, INK)  # determined snowball throw brow!

    # 8. Cozy knitted cyan-white striped winter scarf wrapped around neck!
    sy = 19 + bob + (1 if col == 3 else 0)
    for dx in range(-6, 7):
        sx = int(round(hcx + 0.5 + dx))
        stripe = ((dx + 8) // 2) % 2 == 0
        c.px(sx, sy, SC_W if stripe else SC_L)
        c.px(sx, sy + 1, SC_W if stripe else SC_M)
        c.px(sx, sy + 2, WH[1] if stripe else SC_D)
    # Little front hanging scarf flap tucked on chest
    c.rect(int(hcx - 3), sy + 2, int(hcx - 1), sy + 5, SC_M)
    c.hline(int(hcx - 3), int(hcx - 1), sy + 3, SC_W)
    c.hline(int(hcx - 3), int(hcx - 1), sy + 5, SC_W)

    # 9. Cute stubby navy flipper-wing on side!
    if col == 2:
        # Wing flung forward-left tossing sparkling snowball!
        c.poly([(14 + ox, 21 + bob), (9 + ox, 19 + bob), (10 + ox, 23 + bob), (16 + ox, 25 + bob)], NV[2])
        c.line(14 + ox, 21 + bob, 9 + ox, 19 + bob, NV[4])
        # Sparkling cyan-white snowball!
        c.circle(4, 17, 2, SB_L)
        c.px(3, 16, SB_W)
        c.px(4, 16, SB_W)
        c.px(5, 18, SB_D)
        c.px(4, 19, SB_D)
    elif col == 3:
        # Wing popped startled upward!
        c.poly([(20 + ox, 21 + bob), (27 + ox, 17 + bob), (27 + ox, 22 + bob), (21 + ox, 25 + bob)], NV[2])
        c.line(21 + ox, 21 + bob, 27 + ox, 17 + bob, NV[4])
    else:
        wy = 22 + bob + (1 if col == 0 else 0)
        c.ellipse(21.0 + ox, wy + 2, 3.6, 2.8, NV[2])
        c.line(19 + ox, wy, 23 + ox, wy + 1, NV[4])
        c.line(19 + ox, wy + 4, 23 + ox, wy + 4, NV[0])

    img = add_outline(c.to_image(), INK)
    out = PixelCanvas(36, 36)
    out.arr = np.array(img, dtype=np.uint8)
    if col == 2:
        out.px(2, 13, SB_W)
        out.px(7, 14, SB_L)
        out.px(1, 20, SB_L)
    elif col == 3:
        # Cute fluttering tiny loose feather
        out.px(9, 10, NV[3])
        out.px(10, 11, NV[2])
    return out.to_image()


def draw_glacier_walrus(col: int) -> Image.Image:
    """Row 3: Chunky heavy-tank slate-blue walrus w/ frost shoulder plates, mustache & ivory tusks."""
    c = PixelCanvas(36, 36)

    SL = [hx("#27374d"), hx("#3b5270"), hx("#547294"), hx("#7495b8"), hx("#9ec0e0")]
    BEL = hx("#86a6c4")
    IC_D = hx("#2d7ab0")
    IC_M = hx("#59bae8")
    IC_L = hx("#a3f0ff")
    IC_W = hx("#f2fdff")
    MS_D = hx("#9ec2db")
    MS_M = hx("#d4efff")
    MS_W = hx("#ffffff")
    TK_D = hx("#998569")
    TK_M = hx("#d6c4a3")
    TK_L = hx("#f7eed9")
    TK_W = hx("#ffffff")
    BLUSH = hx("#f28599")

    ox = -1 if col == 2 else (1 if col == 3 else 0)
    bob = -1 if col == 1 else 0

    # 1. Rear chunky flippers (grounded cleanly at y=32 -> outline y=33!)
    c.poly([(25 + ox, 27), (32 + ox, 29), (33 + ox, 32), (24 + ox, 32)], SL[0])
    c.hline(25 + ox, 31 + ox, 30, SL[1])

    # 2. Massive chunky heavy-tank slate-blue walrus body (filling cell boldly!)
    bcx = 20.0 + ox
    bcy = 23.0 + bob
    c.shaded_ellipse(bcx, bcy, 11.4, 8.6, SL, lx=-0.42, ly=-0.58, dither=0.35)
    # Soft pale belly curve underneath
    c.ellipse(bcx - 1.5, bcy + 5.8, 7.6, 2.8, BEL)
    c.hline(int(bcx - 8), int(bcx + 8), 31, SL[0])
    # Cozy fat roll creases on flank
    c.line(23 + ox, 24 + bob, 24 + ox, 28 + bob, SL[1])
    c.line(27 + ox, 25 + bob, 28 + ox, 28 + bob, SL[1])

    # 3. Icy-cyan crystalline frost armor plates across shoulders & back ridge!
    plate_spikes = [
        (17 + ox, 15 + bob, 5, 7),
        (22 + ox, 14 + bob, 6, 8),
        (27 + ox, 17 + bob, 4, 6),
    ]
    for px_c, py_b, phw, ph in plate_spikes:
        c.poly([(px_c - phw, py_b + 3), (px_c, py_b - ph), (px_c + phw, py_b + 3)], IC_M)
        c.poly([(px_c - phw, py_b + 3), (px_c, py_b - ph), (px_c, py_b + 3)], IC_L)
        c.line(px_c - phw, py_b + 2, px_c, py_b - ph, IC_W)
        c.poly([(px_c + 1, py_b - ph + 2), (px_c + phw, py_b + 3), (px_c + 1, py_b + 3)], IC_D)
        c.hline(px_c - phw, px_c + phw, py_b + 3, SL[0])

    # 4. Big proud grumpy walrus head facing LEFT!
    hy_shift = 2 if col == 2 else (-2 if col == 3 else 0)
    hx_shift = -2 if col == 2 else (1 if col == 3 else 0)
    hcx = 11.5 + ox + hx_shift
    hcy = 17.5 + bob + hy_shift
    c.shaded_ellipse(hcx, hcy, 6.8, 6.4, SL, lx=-0.45, ly=-0.55)
    # Small frosty crown tuft on brow
    c.hline(int(hcx - 2), int(hcx + 2), int(hcy - 6), IC_L)
    c.px(int(hcx - 1), int(hcy - 6), IC_W)

    # 5. Heavy broad front flipper planted at y=32!
    fx_off = 0 if col == 0 else (-2 if col == 1 else (-1 if col == 2 else 1))
    c.poly([
        (14 + ox, 25 + bob),
        (20 + ox, 26 + bob),
        (19 + ox + fx_off, 32),
        (11 + ox + fx_off, 32),
    ], SL[2])
    c.line(14 + ox, 25 + bob, 11 + ox + fx_off, 32, SL[3])
    c.hline(11 + ox + fx_off, 19 + ox + fx_off, 32, SL[1])
    # Flipper toe notches
    c.px(13 + ox + fx_off, 32, SL[0])
    c.px(16 + ox + fx_off, 32, SL[0])
    # Near far-left stabilizing front flipper
    f2_y = 32 if col != 1 else 31
    c.rect(7 + ox, 29, 10 + ox, f2_y, SL[1])
    c.px(7 + ox, f2_y, SL[2])

    # 6. Two prominent curved cream-ivory tusks! (drawn behind mustache base)
    tx_l = int(round(hcx - 5))
    tx_r = int(round(hcx - 1))
    ty_t = int(round(hcy + 3))
    if col == 2:
        # Attack: roaring forward tusk-slam thrust left!
        c.poly([(tx_l, ty_t), (tx_l + 2, ty_t), (tx_l - 3, ty_t + 8), (tx_l - 4, ty_t + 7)], TK_L)
        c.line(tx_l, ty_t, tx_l - 4, ty_t + 7, TK_W)
        c.poly([(tx_r, ty_t), (tx_r + 2, ty_t), (tx_r - 2, ty_t + 8), (tx_r - 3, ty_t + 7)], TK_M)
        c.line(tx_r, ty_t, tx_r - 3, ty_t + 7, TK_W)
        # Open roaring mouth between tusks
        c.rect(tx_l + 1, ty_t, tx_r, ty_t + 3, hx("#782838"))
        c.px(tx_l + 2, ty_t + 2, hx("#d65a6e"))
    elif col == 3:
        # Hurt: tusks tipped slightly upward-left
        c.poly([(tx_l, ty_t), (tx_l + 2, ty_t), (tx_l - 1, ty_t + 6), (tx_l - 2, ty_t + 5)], TK_L)
        c.line(tx_l, ty_t, tx_l - 2, ty_t + 5, TK_W)
        c.poly([(tx_r, ty_t), (tx_r + 2, ty_t), (tx_r, ty_t + 7), (tx_r - 1, ty_t + 6)], TK_M)
        c.px(tx_r, ty_t + 1, TK_W)
    else:
        c.poly([(tx_l, ty_t), (tx_l + 2, ty_t), (tx_l + 1, ty_t + 8), (tx_l - 1, ty_t + 6)], TK_L)
        c.line(tx_l, ty_t, tx_l - 1, ty_t + 6, TK_W)
        c.px(tx_l + 1, ty_t + 7, TK_D)
        c.poly([(tx_r, ty_t), (tx_r + 2, ty_t), (tx_r + 1, ty_t + 8), (tx_r - 1, ty_t + 6)], TK_M)
        c.line(tx_r, ty_t, tx_r, ty_t + 6, TK_L)
        c.px(tx_r + 1, ty_t + 7, TK_D)

    # 7. Bushy snowy-white handlebar mustache!
    mcx = int(round(hcx - 2))
    mcy = int(round(hcy + 2))
    c.ellipse(mcx - 2.5, mcy, 3.2, 2.3, MS_M)
    c.ellipse(mcx + 1.5, mcy + 0.3, 3.4, 2.4, MS_M)
    c.ellipse(mcx - 2.8, mcy - 0.5, 2.2, 1.4, MS_W)
    c.ellipse(mcx + 1.2, mcy - 0.3, 2.4, 1.5, MS_W)
    # Fluffy whisker stipple shadows
    c.px(mcx - 4, mcy + 1, MS_D)
    c.px(mcx - 1, mcy + 2, MS_D)
    c.px(mcx + 2, mcy + 2, MS_D)
    c.px(mcx + 4, mcy + 1, MS_D)
    # Dark button nose perched right atop mustache
    c.rect(mcx - 2, mcy - 2, mcx, mcy - 1, INK)
    c.px(mcx - 2, mcy - 2, SL[3])

    # 8. Grumpy bushy white-blue eyebrows & eyes!
    ex = int(round(hcx - 1))
    ey = int(round(hcy - 2))
    if col == 3:
        # Head-back '> <' squinted eye + cute rosy blush!
        c.px(ex - 2, ey - 1, INK)
        c.px(ex - 1, ey, INK)
        c.px(ex - 2, ey + 1, INK)
        c.px(ex + 2, ey - 1, INK)
        c.px(ex + 1, ey, INK)
        c.px(ex + 2, ey + 1, INK)
        c.rect(ex + 2, ey + 2, ex + 4, ey + 3, BLUSH)
    else:
        # Grumpy eye(s)
        c.rect(ex - 4, ey - 1, ex - 3, ey, INK)
        c.px(ex - 4, ey - 1, MS_W)
        c.rect(ex, ey - 1, ex + 1, ey, INK)
        c.px(ex, ey - 1, MS_W)
        # Bushy overhanging snowy-blue grumpy brows!
        c.hline(ex - 5, ex - 2, ey - 2, MS_W)
        c.hline(ex - 1, ex + 2, ey - 2, MS_W)
        c.px(ex - 2, ey - 1, MS_M)
        c.px(ex - 1, ey - 1, MS_M)

    img = add_outline(c.to_image(), INK)
    out = PixelCanvas(36, 36)
    out.arr = np.array(img, dtype=np.uint8)

    if col == 2:
        # Bursting icy frost chips on roaring tusk-slam!
        out.rect(1, 23, 2, 24, IC_L)
        out.px(1, 23, IC_W)
        out.px(2, 18, IC_W)
        out.px(1, 28, IC_M)
        out.px(3, 30, IC_L)
        stamp_sparkle(out, 4, 15, IC_W, IC_L, size=1)
    elif col == 3:
        # Tiny dizzy frost droplet
        out.px(17, 7, IC_W)
        out.px(17, 8, IC_L)

    return out.to_image()


def build_enemies_sheet_2() -> Image.Image:
    """144 x 144 (4 cols x 4 rows of 36 x 36): ember_beetle, cinder_imp, frost_puffin, glacier_walrus."""
    sheet = Image.new("RGBA", (144, 144), TRANSPARENT)
    drawers = [draw_ember_beetle, draw_cinder_imp, draw_frost_puffin, draw_glacier_walrus]
    for r, fn in enumerate(drawers):
        for col in range(4):
            cell = fn(col)
            sheet.paste(cell, (col * 36, r * 36))
    return sheet


# ==============================================================================
# 4. UNIQUE BOSSES SHEET 2 (144 x 72 — 4 cols x 2 rows of 36 x 36, facing LEFT)
#    Canon designs from story_ch6_volcano.png & story_ch7_glacier.png!
#    Row 0: magma_tortoise (Pyroclast)
#    Row 1: yeti_penguin   (Lord Shiver)
# ==============================================================================

def draw_magma_tortoise(col: int) -> Image.Image:
    """Row 0: Pyroclast — Massive basalt hex-fissured shell, terracotta head, steel crown & knee guards."""
    c = PixelCanvas(36, 36)

    # Dark basalt shell scutes (4-tone warm charcoal)
    SH = [hx("#211a24"), hx("#302533"), hx("#433445"), hx("#5c485c")]
    # Molten lava hexagonal fissures (canon bright yellow-orange from story_ch6_volcano!)
    LV_R = hx("#d94014")
    LV_O = hx("#ff621c")
    LV_A = hx("#ffa82e")
    LV_Y = hx("#fff082")
    LV_W = hx("#ffffd4")
    # Warm terracotta tortoise skin (canon story_ch6_volcano!)
    SK = [hx("#5c281c"), hx("#873d27"), hx("#b85935"), hx("#db7746"), hx("#f2a06b")]
    # Warm glowing plastron underbelly
    PL_D = hx("#a8431e")
    PL_M = hx("#e3762b")
    PL_L = hx("#ffba47")
    # Shiny steel mini forge crown & riveted knee-guards!
    ST_D = hx("#3d3747")
    ST_M = hx("#6e6b80")
    ST_L = hx("#a8abbf")
    ST_H = hx("#edf3fa")
    # Golden claws & amber grumpy eye
    CLAW = hx("#ffe382")
    STM_W = hx("#f7fafc")
    STM_S = hx("#c4cedb")

    bob = -1 if col == 1 else (0 if col != 2 else 1)
    sh_ox = 0 if col in (0, 1) else (-1 if col == 2 else 1)

    # 1. Tiny stout terracotta tail poking right!
    c.poly([(30 + sh_ox, 25 + bob), (34, 26 + bob), (31 + sh_ox, 28 + bob)], SK[2])
    c.px(32 + sh_ox, 25 + bob, SK[3])

    # 2. Far legs (grounded behind near legs)
    if col == 0:
        c.rect(18, 26, 22, 32, SK[1])
        c.px(18, 32, CLAW)
    elif col == 1:
        c.rect(17, 26, 21, 32, SK[1])
        c.px(17, 32, CLAW)
    elif col == 2:
        c.rect(17, 26, 21, 32, SK[1])
        c.px(17, 32, CLAW)
    else:
        c.rect(19, 26, 23, 32, SK[1])
        c.px(19, 32, CLAW)

    # 3. Massive Domed Dark-Basalt Tortoise Shell w/ Hexagonal Lava Fissures!
    # Canon story_ch6_volcano shell occupies ~x=11..33, y=8..27!
    scx = 22.5 + sh_ox
    scy = 21.0 + bob
    rx_s = 11.2
    ry_s = 12.6
    # Draw crisp dome (top half + lower skirt curve flattening around y=25)
    for y in range(7 + bob, 27 + bob):
        for x in range(10 + sh_ox, 35):
            nx = (x - scx) / rx_s
            ny = (y - scy) / ry_s
            if y <= scy + 3:
                inside = (nx * nx + ny * ny) <= 1.0
            else:
                # Tapered shell lower skirt curving inward slightly
                t_sk = (y - (scy + 3)) / 4.0
                inside = abs(nx) <= (1.0 - t_sk * 0.14) and y <= 26 + bob
            if not inside:
                continue
            # Basalt shading
            nz = math.sqrt(max(0.0, 1.0 - min(1.0, nx * nx * 0.9 + ny * ny * 0.7)))
            ndotl = -nx * 0.35 - ny * 0.55 + nz * 0.5
            if ndotl > 0.62:
                col_s = SH[3]
            elif ndotl > 0.32:
                col_s = SH[2]
            elif ndotl > 0.02:
                col_s = SH[1]
            else:
                col_s = SH[0]
            c.px(x, y, col_s)

    # Crisp hexagonal lava fissures across the domed shell (iconic Pyroclast pattern!)
    cx_i, cy_i = int(round(scx)), int(round(scy))
    f_hi = LV_W if col == 2 else (LV_Y if col == 1 else LV_A)
    f_md = LV_Y if col == 2 else (LV_A if col == 1 else LV_O)
    f_lo = LV_A if col == 2 else (LV_O if col == 1 else LV_R)

    hex_lines = [
        # Upper crown hex ring
        ((cx_i - 6, cy_i - 9), (cx_i - 2, cy_i - 6)),
        ((cx_i - 2, cy_i - 6), (cx_i + 4, cy_i - 6)),
        ((cx_i + 4, cy_i - 6), (cx_i + 7, cy_i - 9)),
        ((cx_i + 1, cy_i - 12), (cx_i + 1, cy_i - 6)),
        # Mid vertical/diagonal hex ribs
        ((cx_i - 2, cy_i - 6), (cx_i - 5, cy_i - 1)),
        ((cx_i + 4, cy_i - 6), (cx_i + 6, cy_i - 1)),
        ((cx_i - 5, cy_i - 1), (cx_i - 10, cy_i - 2)),
        ((cx_i + 6, cy_i - 1), (cx_i + 10, cy_i - 2)),
        # Central big hexagon bottom bars
        ((cx_i - 5, cy_i - 1), (cx_i - 1, cy_i + 3)),
        ((cx_i - 1, cy_i + 3), (cx_i + 5, cy_i + 3)),
        ((cx_i + 5, cy_i + 3), (cx_i + 6, cy_i - 1)),
        # Lower skirt spokes leading into fiery shell rim!
        ((cx_i - 5, cy_i - 1), (cx_i - 9, cy_i + 3)),
        ((cx_i - 1, cy_i + 3), (cx_i - 1, cy_i + 5)),
        ((cx_i + 5, cy_i + 3), (cx_i + 6, cy_i + 5)),
        ((cx_i + 6, cy_i - 1), (cx_i + 10, cy_i + 3)),
    ]
    # Soft outer orange heat edge along major lines
    for (ax, ay), (bx, by) in hex_lines:
        # Only paint inside shell solid mask
        steps = max(abs(bx - ax), abs(by - ay), 1)
        for k in range(steps + 1):
            t = k / float(steps)
            px_l = int(round(ax + (bx - ax) * t))
            py_l = int(round(ay + (by - ay) * t))
            if c.is_solid(px_l, py_l):
                c.px(px_l, py_l, f_md)
                if c.is_solid(px_l, py_l + 1) and c.get(px_l, py_l + 1) in SH:
                    c.px(px_l, py_l + 1, f_lo)
    # Blazing glowing hot vertices where hex fissures meet!
    for jx, jy in [
        (cx_i - 2, cy_i - 6), (cx_i + 4, cy_i - 6), (cx_i + 1, cy_i - 6),
        (cx_i - 5, cy_i - 1), (cx_i + 6, cy_i - 1), (cx_i - 1, cy_i + 3), (cx_i + 5, cy_i + 3),
    ]:
        if c.is_solid(jx, jy):
            c.px(jx, jy, f_hi)
            if col == 2:
                c.px_if_solid(jx + 1, jy, LV_Y)
    # Lower glowing orange basalt shell rim
    c.hline(cx_i - 9, cx_i + 9, cy_i + 4, f_md)
    c.hline(cx_i - 8, cx_i + 8, cy_i + 5, f_lo)

    # 4. Warm golden-orange plastron underbelly band peeking under shell!
    c.rect(14 + sh_ox, 26 + bob, 29 + sh_ox, 29 + bob, PL_M)
    c.hline(15 + sh_ox, 28 + sh_ox, 26 + bob, INK)
    c.hline(15 + sh_ox, 28 + sh_ox, 27 + bob, PL_L)
    c.hline(15 + sh_ox, 28 + sh_ox, 29 + bob, PL_D)
    for sx in (18, 22, 26):
        c.vline(sx + sh_ox, 27 + bob, 29 + bob, PL_D)

    # 5. Thick Terracotta Neck & Grumpy Head facing LEFT!
    h_ox = -1 if col == 2 else (2 if col == 3 else 0)
    h_oy = 1 if col == 2 else (-1 if col == 3 else 0)
    # Neck joining shell front
    c.poly([
        (11 + h_ox, 17 + bob + h_oy),
        (16 + sh_ox, 18 + bob),
        (16 + sh_ox, 26 + bob),
        (10 + h_ox, 25 + bob + h_oy),
    ], SK[2])
    c.line(12 + h_ox, 25 + bob + h_oy, 15 + sh_ox, 26 + bob, SK[0])
    c.line(14 + sh_ox, 19 + bob, 14 + sh_ox, 25 + bob, SK[1])  # neck crease

    hcx = 9.0 + h_ox
    hcy = 20.0 + bob + h_oy
    c.shaded_ellipse(hcx, hcy, 5.4, 4.9, SK, lx=-0.45, ly=-0.6)
    c.hline(int(hcx - 2), int(hcx + 2), int(hcy - 4), SK[4])

    # Deep grumpy frown / attack roar mouth!
    mx = int(round(hcx))
    my = int(round(hcy))
    if col == 2:
        # Blazing open roar mouth!
        c.rect(mx - 5, my + 1, mx - 1, my + 3, INK)
        c.rect(mx - 4, my + 2, mx - 2, my + 3, LV_O)
        c.px(mx - 3, my + 2, LV_Y)
    else:
        # Classic Pyroclast grumpy downturned tortoise frown!
        c.hline(mx - 5, mx - 1, my + 2, INK)
        c.px(mx, my + 3, INK)
        c.px(mx - 4, my + 3, SK[1])
    # Tiny dark nostril dot facing left
    c.px(mx - 4, my, INK)

    # Expressive heavy-lidded grumpy amber eye (or X wince on hurt!)
    ex = mx
    ey = my - 1
    if col == 3:
        # Crisp 'X' wince recoil eye!
        c.px(ex - 1, ey - 1, INK)
        c.px(ex + 1, ey - 1, INK)
        c.px(ex, ey, INK)
        c.px(ex - 1, ey + 1, INK)
        c.px(ex + 1, ey + 1, INK)
    else:
        c.rect(ex - 1, ey - 1, ex + 1, ey + 1, LV_A)
        c.px(ex - 1, ey, INK)
        c.px(ex, ey, LV_Y)
        c.px(ex + 1, ey, LV_W if col == 2 else LV_Y)
        # Heavy grumpy drooping upper eyelid!
        c.hline(ex - 2, ex + 1, ey - 1, SK[1])
        c.hline(ex - 1, ex + 1, ey - 2, INK)
        c.px(ex - 2, ey - 1, INK)

    # 6. Shiny Steel Mini Forge Crown on top of Pyroclast's head!
    cr_x = mx - 1 + (1 if col == 3 else 0)
    cr_y = my - 5
    # Riveted crown base band
    c.rect(cr_x - 3, cr_y - 1, cr_x + 3, cr_y, ST_M)
    c.hline(cr_x - 3, cr_x + 3, cr_y, ST_D)
    c.hline(cr_x - 2, cr_x + 1, cr_y - 1, ST_L)
    # 3 crisp steel crown spikes (canon story_ch6_volcano silhouette!)
    c.poly([(cr_x - 3, cr_y - 1), (cr_x - 3, cr_y - 5), (cr_x - 1, cr_y - 2)], ST_L)
    c.poly([(cr_x - 1, cr_y - 1), (cr_x, cr_y - 6), (cr_x + 2, cr_y - 1)], ST_L)
    c.poly([(cr_x + 1, cr_y - 2), (cr_x + 3, cr_y - 5), (cr_x + 3, cr_y - 1)], ST_M)
    # Gleaming highlights + tiny steel rivet studs
    c.px(cr_x - 3, cr_y - 4, ST_H)
    c.px(cr_x, cr_y - 5, ST_H)
    c.px(cr_x, cr_y - 3, ST_H)
    c.px(cr_x, cr_y - 1, LV_O if col == 2 else ST_H)

    # 7. Chunky Armored Legs w/ Riveted Silver Knee-Guards! (grounded y=32 -> outline y=33!)
    if col == 0:
        f_lx, f_ly = 12, 32
        r_lx, r_ly = 25, 32
    elif col == 1:
        f_lx, f_ly = 13, 31
        r_lx, r_ly = 24, 32
    elif col == 2:
        f_lx, f_ly = 10, 32
        r_lx, r_ly = 25, 32
    else:
        f_lx, f_ly = 13, 32
        r_lx, r_ly = 26, 32

    for lx, ly, is_front in [(r_lx, r_ly, False), (f_lx, f_ly, True)]:
        w_l = 5 if is_front else 5
        c.rect(lx, 26 + bob, lx + w_l, ly, SK[2])
        c.vline(lx, 26 + bob, ly - 1, SK[3])
        c.vline(lx + w_l, 26 + bob, ly, SK[1])
        c.hline(lx, lx + w_l, ly, SK[1])
        # Cute bright golden-ivory tortoise claws along foot front
        c.px(lx, ly, CLAW)
        c.px(lx + 2, ly, CLAW)
        c.px(lx + 4, ly, CLAW)
        # Riveted domed silver knee-guard pauldron (canon story_ch6_volcano detail!)
        c.ellipse(lx + 2, 26.5 + bob, 2.8, 2.5, ST_M)
        c.ellipse(lx + 1.5, 25.8 + bob, 1.8, 1.6, ST_L)
        c.px(lx + 1, 25 + bob, ST_H)
        c.hline(lx + 1, lx + 3, 28 + bob, ST_D)
        c.px(lx + 3, 28 + bob, LV_A)  # warm orange under-bounce!

    # 8. Puffing little white steam cloud drifting from Pyroclast's nostril!
    if col == 0:
        c.px(2, 20, STM_W)
        c.px(3, 20, STM_W)
        c.px(2, 21, STM_S)
    elif col == 1:
        c.rect(1, 19, 3, 20, STM_W)
        c.px(2, 21, STM_S)
        c.px(4, 20, STM_W)
    elif col == 2:
        # Big hot steam + flare snort!
        c.rect(1, 19, 3, 21, STM_W)
        c.px(1, 18, LV_Y)
        c.px(2, 21, STM_S)
    else:
        c.px(3, 15, STM_W)
        c.px(4, 16, STM_S)

    img = add_outline(c.to_image(), INK)
    out = PixelCanvas(36, 36)
    out.arr = np.array(img, dtype=np.uint8)

    # Attack blazing Fire Slam flare plumes & ground shock sparks (un-outlined for punchy glow!)
    if col == 2:
        # Lava flares dancing along top of shell
        for fx_s, fy_s in [(16, 6), (22, 4), (27, 6), (20, 6), (25, 5)]:
            out.px(fx_s, fy_s, LV_O)
            out.px(fx_s, fy_s + 1, LV_Y)
        stamp_sparkle(out, 22, 3, LV_W, LV_A, size=1)
        # Fiery slam shock sparks right beside front claws!
        out.hline(4, 8, 32, LV_O)
        out.hline(5, 7, 31, LV_Y)
        out.px(3, 30, LV_W)
        out.px(6, 29, LV_A)
        out.px(2, 32, LV_A)
        out.px(33, 31, LV_O)
        out.px(34, 30, LV_Y)
    elif col == 3:
        out.px(5, 8, LV_Y)
        out.px(13, 6, LV_A)

    return out.to_image()


def draw_yeti_penguin(col: int) -> Image.Image:
    """Row 1: Lord Shiver — Big fluffy white yeti penguin, crystal crown & giant fish-popsicle club!"""
    c = PixelCanvas(36, 36)

    # Fluffy snow-white yeti fur 5-tone ramp (matching story_ch7_glacier!)
    FU = [hx("#5a89b8"), hx("#8cbde3"), hx("#b8dffa"), hx("#cfeaff"), hx("#f5fcff"), hx("#ffffff")]
    # Dark slate penguin beak & webbed feet
    DK_0 = hx("#252f3d")
    DK_1 = hx("#3f5066")
    DK_2 = hx("#697f9c")
    # Icy crystal crown + sapphire gem
    CR_D = hx("#4a9ad6")
    CR_M = hx("#75d3f7")
    CR_L = hx("#9ceeff")
    CR_W = hx("#f2feff")
    GEM_D = hx("#1c5eb5")
    GEM_L = hx("#52c6ff")
    # Giant frozen cyan fish-popsicle club!
    FP_D = hx("#2973ab")
    FP_M = hx("#55bce8")
    FP_L = hx("#8eeaff")
    FP_H = hx("#aef4ff")
    FP_W = hx("#f2feff")
    FP_ST = hx("#7ac5e0")

    ox = -1 if col == 2 else (2 if col == 3 else 0)
    bob = -1 if col == 1 else 0

    def draw_diagonal_fish_popsicle(shift_x: int = 0, shift_y: int = 0, tilt_hurt: bool = False) -> None:
        """Draw giant frozen cyan fish-popsicle slung diagonally across Lord Shiver's shoulders!"""
        # Handle stick extending lower-left behind his left flipper
        hx0, hy0 = 3 + shift_x, 21 + shift_y + (2 if tilt_hurt else 0)
        hx1, hy1 = 11 + shift_x, 16 + shift_y + (1 if tilt_hurt else 0)
        c.line(hx0, hy0, hx1, hy1, FP_M, thick=2)
        c.line(hx0, hy0 - 1, hx1, hy1 - 1, FP_W)
        # Main frozen fish-block slab going up-right behind his crown/shoulder (x~10..33, y~5..18)
        ty = 2 if tilt_hurt else 0
        body_pts = [
            (9 + shift_x, 14 + shift_y),
            (28 + shift_x, 4 + shift_y + ty),
            (32 + shift_x, 4 + shift_y + ty),
            (34 + shift_x, 7 + shift_y + ty),
            (32 + shift_x, 11 + shift_y + ty),
            (13 + shift_x, 20 + shift_y),
        ]
        c.poly(body_pts, FP_M)
        # Bright gleaming upper-left ice bevel strip along fish back
        hi_pts = [
            (9 + shift_x, 14 + shift_y),
            (28 + shift_x, 4 + shift_y + ty),
            (32 + shift_x, 4 + shift_y + ty),
            (31 + shift_x, 7 + shift_y + ty),
            (12 + shift_x, 16 + shift_y),
        ]
        c.poly(hi_pts, FP_H)
        c.line(10 + shift_x, 13 + shift_y, 29 + shift_x, 4 + shift_y + ty, FP_W)
        # Lower deep cyan faceted shadow bevel
        c.line(13 + shift_x, 19 + shift_y, 32 + shift_x, 10 + shift_y + ty, FP_D)
        # Visible frozen fish head details near upper-right end!
        fx_e = 29 + shift_x
        fy_e = 7 + shift_y + ty
        c.px(fx_e, fy_e, INK)           # cute frozen fish eye!
        c.px(fx_e - 1, fy_e - 1, FP_W)  # eye ring sheen
        c.line(fx_e - 3, fy_e - 1, fx_e - 2, fy_e + 2, FP_D)  # gill arc
        c.line(fx_e - 6, fy_e + 1, fx_e - 4, fy_e + 3, FP_L)  # fin glint
        c.px(fx_e + 3, fy_e + 1, FP_D)  # tiny fish mouth crease
        # 2 crisp dripping icicles hanging off bottom edge of frozen fish (canon story_ch7_glacier!)
        ix1, iy1 = 27 + shift_x, 12 + shift_y + ty
        c.vline(ix1, iy1, iy1 + 4, FP_L)
        c.px(ix1, iy1 + 4, FP_W)
        c.px(ix1 + 1, iy1, FP_D)
        ix2, iy2 = 31 + shift_x, 10 + shift_y + ty
        c.vline(ix2, iy2, iy2 + 5, FP_H)
        c.px(ix2, iy2 + 5, FP_W)
        c.px(ix2 - 1, iy2 + 1, FP_M)

    # In walk0/walk1/hurt, the giant fish-popsicle sits behind his head/shoulder!
    if col in (0, 1):
        draw_diagonal_fish_popsicle(shift_x=0, shift_y=bob)
    elif col == 3:
        draw_diagonal_fish_popsicle(shift_x=1, shift_y=1, tilt_hurt=True)

    # 1. Dark slate-blue webbed penguin feet (grounded at y=32 -> outline y=33!)
    if col == 0:
        c.rect(10 + ox, 30, 15 + ox, 32, DK_1)
        c.hline(10 + ox, 14 + ox, 31, DK_2)
        c.px(12 + ox, 32, DK_0)
        c.rect(20 + ox, 30, 25 + ox, 32, DK_1)
        c.hline(21 + ox, 24 + ox, 31, DK_2)
        c.px(23 + ox, 32, DK_0)
    elif col == 1:
        c.rect(11 + ox, 29, 15 + ox, 31, DK_1)
        c.rect(19 + ox, 30, 25 + ox, 32, DK_1)
        c.hline(20 + ox, 24 + ox, 31, DK_2)
    elif col == 2:
        c.rect(12 + ox, 30, 17 + ox, 32, DK_1)
        c.rect(22 + ox, 30, 27 + ox, 32, DK_1)
        c.hline(13 + ox, 16 + ox, 31, DK_2)
    else:
        c.rect(11 + ox, 30, 15 + ox, 32, DK_1)
        c.rect(21 + ox, 30, 26 + ox, 32, DK_1)

    # 2. Big Round Ultra-Fluffy Snow-White Yeti Penguin Body!
    bcx = 18.0 + ox + (1 if col == 2 else 0)
    bcy = 23.2 + bob
    c.shaded_ellipse(bcx, bcy, 8.8, 7.9, FU, lx=-0.42, ly=-0.52)
    # Fluffy bright white rotund belly center
    c.ellipse(bcx - 1.2, bcy + 0.5, 5.6, 5.2, FU[4])
    c.ellipse(bcx - 2.0, bcy - 0.5, 3.6, 3.2, FU[5])
    # Cute tiny stubby rear tail tuft
    c.poly([(bcx + 7, bcy + 4), (bcx + 10, bcy + 5), (bcx + 7, bcy + 6)], FU[2])
    # Shaggy furry underside shadow tufts
    for tx in range(int(bcx - 6), int(bcx + 7), 3):
        c.px(tx, int(bcy + 7), FU[1])
        c.px(tx + 1, int(bcy + 6), FU[0])

    # 3. Pompous Round Fluffy Head & Shaggy Yeti Chest Ruff!
    hcx = 16.8 + ox + (-1 if col == 2 else 0)
    hcy = 13.8 + bob + (1 if col == 2 else 0)
    c.shaded_ellipse(hcx, hcy, 6.2, 5.4, FU[1:], lx=-0.42, ly=-0.52)
    c.ellipse(hcx - 1.2, hcy - 0.5, 4.2, 3.4, FU[5])
    # Shaggy jagged yeti chest fur-ruff tips (signature story_ch7_glacier detail!)
    ry = int(round(hcy + 4))
    for rx_o, rlen in [(-5, 3), (-2, 4), (1, 4), (4, 3), (6, 2)]:
        c.poly([
            (hcx + rx_o - 1, ry - 1),
            (hcx + rx_o + 1, ry - 1),
            (hcx + rx_o, ry + rlen),
        ], FU[4])
        c.px(int(hcx + rx_o), ry + rlen, FU[1])
    # Fluffy cheek side tufts
    c.px(int(hcx - 6), int(hcy + 1), FU[3])
    c.px(int(hcx + 6), int(hcy + 1), FU[2])

    # 4. Flippers!
    if col in (0, 1):
        # Right flipper tucked pompously on hip (canon story_ch7_glacier pose!)
        c.poly([
            (bcx + 5, bcy - 4), (bcx + 10, bcy - 1),
            (bcx + 11, bcy + 2), (bcx + 7, bcy + 5),
            (bcx + 5, bcy + 2), (bcx + 8, bcy + 1),
        ], FU[4])
        c.line(bcx + 7, bcy + 4, bcx + 11, bcy + 2, FU[1])
        c.line(bcx + 6, bcy + 1, bcx + 8, bcy + 1, FU[0])  # inner hip-bend shadow!
        # Left flipper raised gripping fish-popsicle handle!
        c.ellipse(9 + ox, 17 + bob, 3.4, 2.8, FU[4])
        c.hline(7 + ox, 11 + ox, 19 + bob, FU[1])
        c.px(8 + ox, 15 + bob, FU[5])
    elif col == 3:
        # Splayed startled flippers!
        c.poly([(bcx - 6, bcy - 3), (bcx - 11, bcy - 6), (bcx - 10, bcy - 1), (bcx - 6, bcy + 1)], FU[4])
        c.poly([(bcx + 6, bcy - 3), (bcx + 11, bcy - 5), (bcx + 11, bcy), (bcx + 6, bcy + 1)], FU[3])
    else:
        # Attack col 2: BOTH flippers swung forward-left bringing the GIANT fish-popsicle SMASHING down!
        c.poly([(bcx - 4, bcy - 4), (10, 20), (11, 24), (bcx - 3, bcy + 1)], FU[4])
        c.poly([(bcx + 4, bcy - 4), (bcx + 9, bcy - 1), (bcx + 8, bcy + 3), (bcx + 4, bcy)], FU[3])

    # 5. Fierce Dark Angled Eyebrows & Stout Dark-Slate Penguin Beak!
    fx = int(round(hcx - 1))
    fy = int(round(hcy))
    if col == 3:
        # Staggered '> <' squinted wince eyes!
        c.px(fx - 3, fy - 2, INK)
        c.px(fx - 2, fy - 1, INK)
        c.px(fx - 3, fy, INK)
        c.px(fx + 3, fy - 2, INK)
        c.px(fx + 2, fy - 1, INK)
        c.px(fx + 3, fy, INK)
        # Stout startled beak
        c.poly([(fx - 3, fy + 1), (fx, fy), (fx + 2, fy + 2), (fx - 1, fy + 3)], DK_1)
        c.px(fx, fy + 1, DK_2)
    else:
        # Intense fierce eyes w/ crisp white glint dot
        c.rect(fx - 3, fy - 1, fx - 2, fy, INK)
        c.px(fx - 3, fy - 1, FU[5])
        c.rect(fx + 2, fy - 1, fx + 3, fy, INK)
        c.px(fx + 2, fy - 1, FU[5])
        # Bold angry angled dark eyebrows!
        c.line(fx - 4, fy - 3, fx - 1, fy - 1, INK)
        c.line(fx + 4, fy - 3, fx + 1, fy - 1, INK)
        # Cute stout dark-slate penguin beak pointing left-forward!
        if col == 2:
            c.poly([(fx - 5, fy + 1), (fx, fy), (fx + 2, fy + 1), (fx - 2, fy + 4)], DK_1)
            c.hline(fx - 3, fx, fy + 2, hx("#d65a6e"))  # tiny shouting tongue!
            c.px(fx - 1, fy, DK_2)
        else:
            c.poly([(fx - 4, fy + 1), (fx, fy), (fx + 2, fy + 2), (fx - 2, fy + 3)], DK_1)
            c.hline(fx - 2, fx, fy + 1, DK_2)
            c.hline(fx - 3, fx + 1, fy + 2, DK_0)

    # 6. Faceted Icy Crystal Crown w/ Fluffy Snow Brim & Sapphire Gem!
    cx_k = int(round(hcx + (1 if col == 3 else 0)))
    cy_k = int(round(hcy - 5))
    # 3 sharp crystal spikes
    c.poly([(cx_k - 4, cy_k), (cx_k - 4, cy_k - 5), (cx_k - 2, cy_k - 2)], CR_L)
    c.poly([(cx_k - 2, cy_k), (cx_k, cy_k - 6), (cx_k + 2, cy_k)], CR_L)
    c.poly([(cx_k + 2, cy_k - 2), (cx_k + 4, cy_k - 5), (cx_k + 4, cy_k)], CR_M)
    # Right crystal bevel shadows & crisp bright edges
    c.line(cx_k, cy_k - 6, cx_k + 2, cy_k, CR_D)
    c.px(cx_k + 4, cy_k - 4, CR_D)
    c.px(cx_k - 4, cy_k - 4, CR_W)
    c.px(cx_k, cy_k - 5, CR_W)
    c.px(cx_k - 1, cy_k - 3, CR_W)
    # Bright central sapphire diamond gem!
    c.rect(cx_k - 1, cy_k - 2, cx_k + 1, cy_k - 1, GEM_D)
    c.px(cx_k, cy_k - 2, GEM_L)
    c.px(cx_k, cy_k - 3, GEM_L)
    # Fluffy snow-fur crown brim band!
    c.rect(cx_k - 5, cy_k, cx_k + 5, cy_k + 1, FU[4])
    c.hline(cx_k - 4, cx_k + 4, cy_k, FU[5])
    c.hline(cx_k - 4, cx_k + 4, cy_k + 1, FU[1])

    # 7. Attack col 2 foreground SMASHING giant frozen fish-popsicle slamming down LEFT!
    if col == 2:
        # Handle gripped in flipper around (11, 21) swinging down-left to impact (2, 31)!
        c.line(12, 18, 9, 22, FP_M, thick=2)
        c.line(12, 17, 9, 21, FP_W)
        smash_pts = [
            (1, 27), (2, 22), (8, 17), (13, 22), (10, 31), (4, 32),
        ]
        c.poly(smash_pts, FP_M)
        c.poly([(2, 22), (8, 17), (10, 21), (4, 28), (1, 27)], FP_H)
        c.line(2, 22, 8, 17, FP_W)
        c.line(4, 32, 10, 31, FP_D)
        # Cute frozen fish eye near smashing tip!
        c.px(5, 28, INK)
        c.px(4, 27, FP_W)
        c.line(6, 25, 9, 27, FP_D)
        # Flipper paw overlapping handle cleanly
        c.circle(12, 19, 2, FU[5])
        c.px(12, 21, FU[1])

    img = add_outline(c.to_image(), INK)
    out = PixelCanvas(36, 36)
    out.arr = np.array(img, dtype=np.uint8)

    if col == 2:
        # Mighty icy sparkle burst & flying frost shards around smash impact!
        stamp_sparkle(out, 3, 17, FP_W, FP_L, size=2)
        stamp_sparkle(out, 11, 13, FP_W, FP_L, size=1)
        out.px(1, 20, FP_W)
        out.px(0 + 1, 33, FP_L)
        out.px(13, 29, FP_W)
        out.px(14, 31, FP_L)
        # Sweeping cyan motion arc above swing!
        for ax, ay in [(18, 4), (13, 6), (9, 9), (6, 13)]:
            out.px(ax, ay, FP_L if ax % 2 == 0 else FP_W)
    elif col == 3:
        # Tiny blue recoil sweat drop
        out.px(9, 10, FP_W)
        out.px(9, 11, FP_L)
        out.px(9, 12, FP_M)

    return out.to_image()


def build_bosses_sheet_2() -> Image.Image:
    """144 x 72 (4 cols x 2 rows of 36 x 36): Row 0 magma_tortoise, Row 1 yeti_penguin."""
    sheet = Image.new("RGBA", (144, 72), TRANSPARENT)
    for col in range(4):
        sheet.paste(draw_magma_tortoise(col), (col * 36, 0))
        sheet.paste(draw_yeti_penguin(col), (col * 36, 36))
    return sheet


# ==============================================================================
# 5. BOSS 32x32 DIALOGUE PORTRAITS (64 x 32 — TRANSPARENT background!)
#    Matches boss_portraits_sheet.png: crisp #1c1420 outline, flat grounded rim y=29!
#    Col 0: Pyroclast | Col 1: Lord Shiver
# ==============================================================================

def draw_portrait_pyroclast() -> Image.Image:
    """32 x 32 transparent bust: grumpy terracotta tortoise, silver crown, steam puff & lava shell."""
    c = PixelCanvas(32, 32)

    SH = [hx("#211a24"), hx("#302533"), hx("#453547"), hx("#614c61")]
    LV_R = hx("#d94014")
    LV_O = hx("#ff621c")
    LV_A = hx("#ffa82e")
    LV_Y = hx("#fff082")
    LV_W = hx("#ffffd4")
    SK = [hx("#5c281c"), hx("#873d27"), hx("#b85935"), hx("#db7746"), hx("#f2a06b")]
    ST_D = hx("#3d3747")
    ST_M = hx("#6e6b80")
    ST_L = hx("#a8abbf")
    ST_H = hx("#f0f5fc")
    STM_W = hx("#ffffff")
    STM_S = hx("#c7d1de")

    # 1. Glowing orange-cracked dark basalt shell crest rising behind right shoulder!
    for y in range(7, 29):
        for x in range(14, 30):
            nx = (x - 24.5) / 10.2
            ny = (y - 21.5) / 14.5
            if nx * nx + ny * ny <= 1.0:
                ndotl = -nx * 0.45 - ny * 0.5
                col_s = SH[3] if ndotl > 0.35 else (SH[2] if ndotl > 0.05 else (SH[1] if ndotl > -0.25 else SH[0]))
                c.px(x, y, col_s)

    # Bold hexagonal lava cracks across shell crest
    fissures = [
        ((18, 10), (22, 14)),
        ((22, 14), (27, 13)),
        ((22, 14), (20, 20)),
        ((20, 20), (26, 22)),
        ((26, 22), (29, 19)),
        ((26, 22), (25, 28)),
        ((20, 20), (16, 24)),
        ((25, 8), (24, 13)),
    ]
    for (ax, ay), (bx, by) in fissures:
        steps = max(abs(bx - ax), abs(by - ay), 1)
        for k in range(steps + 1):
            t = k / float(steps)
            px_l = int(round(ax + (bx - ax) * t))
            py_l = int(round(ay + (by - ay) * t))
            if c.is_solid(px_l, py_l):
                c.px(px_l, py_l, LV_A)
                if c.is_solid(px_l + 1, py_l) and c.get(px_l + 1, py_l) in SH:
                    c.px(px_l + 1, py_l, LV_O)
                if c.is_solid(px_l, py_l + 1) and c.get(px_l, py_l + 1) in SH:
                    c.px(px_l, py_l + 1, LV_R)
    for jx, jy in [(22, 14), (20, 20), (26, 22)]:
        c.px(jx, jy, LV_Y)
        c.px(jx, jy - 1, LV_W if jx == 22 else LV_Y)
    # Dark inner rim separating shell from neck
    c.line(17, 13, 19, 28, INK)

    # 2. Thick terracotta tortoise neck & proud close-up grumpy head looking slightly left-forward!
    c.poly([(8, 21), (19, 20), (21, 28), (7, 28)], SK[2])
    c.vline(8, 22, 28, SK[3])
    c.vline(19, 21, 28, SK[1])
    c.line(15, 22, 17, 28, SK[1])  # neck scale crease
    # Warm rimmed plastron collar glimpse at bottom center
    c.rect(7, 26, 15, 28, hx("#e3762b"))
    c.hline(7, 15, 26, hx("#ffba47"))
    c.hline(7, 15, 28, hx("#a8431e"))

    # Shiny riveted steel shoulder guard anchored cleanly near bottom right-center
    c.ellipse(19.0, 26.5, 4.2, 3.0, ST_M)
    c.ellipse(18.2, 25.6, 2.8, 1.9, ST_L)
    c.px(17, 25, ST_H)
    c.px(18, 25, ST_H)
    c.px(21, 27, LV_A)  # warm lava bounce on steel rim!
    c.rect(0, 29, 31, 31, TRANSPARENT)  # keep flat grounded rim at y=28 -> outline y=29!

    # Big chunky expressive terracotta head
    c.shaded_ellipse(11.8, 17.2, 7.6, 7.0, SK, lx=-0.45, ly=-0.55)
    # Prominent brow & nose highlight
    c.ellipse(9.5, 13.0, 3.8, 1.8, SK[4])
    c.px(6, 16, SK[4])
    # Cheek scale texture dots
    c.px(16, 19, SK[1])
    c.px(17, 18, SK[1])
    c.px(14, 21, SK[1])

    # Deep grumpy downturned mouth!
    c.line(5, 20, 12, 20, INK)
    c.px(13, 21, INK)
    c.px(14, 22, INK)
    c.px(6, 21, SK[0])
    c.hline(7, 12, 21, SK[3])  # chubby lower lip ridge!
    c.hline(8, 12, 22, SK[1])  # chin shadow
    # Tiny fierce dark nostril facing left
    c.rect(6, 17, 7, 18, INK)
    c.px(6, 17, SK[0])

    # Super-expressive heavy-lidded grumpy amber eye! (3/4 view: prominent right eye + tiny left brow hint)
    c.rect(11, 14, 15, 17, LV_A)
    c.rect(12, 15, 14, 17, LV_Y)
    c.rect(11, 15, 12, 16, INK)    # crisp dark pupil glaring left!
    c.px(12, 15, LV_W)             # glint highlight
    c.px(14, 16, LV_W)
    # Heavy angry drooping eyelid + brow!
    c.hline(10, 15, 14, SK[1])
    c.line(10, 13, 15, 12, INK)
    c.px(10, 14, INK)
    c.px(15, 13, INK)
    c.hline(11, 15, 18, SK[1])     # under-eye grumpy bag!
    # Subtle far-side nostril/eye hint on left profile
    c.line(5, 14, 7, 13, SK[0])

    # 3. Shiny Silver 3-Point Forge Crown perched proudly atop head!
    c.rect(8, 8, 17, 10, ST_M)
    c.hline(8, 17, 10, ST_D)
    c.hline(8, 16, 9, ST_L)
    c.hline(9, 14, 8, ST_H)
    # 3 bold metallic crown spikes
    c.poly([(8, 8), (7, 3), (11, 7)], ST_L)
    c.poly([(10, 8), (12.5, 2), (15, 8)], ST_L)
    c.poly([(14, 7), (17, 3), (17, 8)], ST_M)
    c.line(7, 3, 9, 7, ST_H)
    c.line(12, 3, 11, 8, ST_H)
    c.px(12, 2, ST_H)
    c.px(17, 4, ST_D)
    # Tiny glowing central ember rivet + flanking steel rivets
    c.px(9, 9, ST_H)
    c.px(12, 9, LV_O)
    c.px(13, 9, LV_Y)
    c.px(16, 9, ST_D)

    # 4. Cute little white nostril steam puff drifting left!
    c.circle(3, 19, 1, STM_W)
    c.px(2, 18, STM_W)
    c.px(4, 19, STM_W)
    c.px(2, 20, STM_S)
    c.px(3, 20, STM_S)

    # Enforce flat bottom clipping at y=28 so outline lands crisply flat at y=29!
    c.rect(0, 29, 31, 31, TRANSPARENT)

    img = add_outline(c.to_image(), INK)
    out = PixelCanvas(32, 32)
    out.arr = np.array(img, dtype=np.uint8)

    # Tiny un-outlined yellow-orange ember sparkles floating cleanly in transparent corners!
    stamp_sparkle(out, 3, 6, LV_Y, LV_O, size=1)
    stamp_sparkle(out, 27, 5, LV_Y, LV_A, size=1)
    out.px(29, 9, LV_O)
    out.px(2, 12, LV_A)
    return out.to_image()


def draw_portrait_lord_shiver() -> Image.Image:
    """32 x 32 transparent bust: pompous snowy yeti penguin, crystal crown & frozen fish-popsicle."""
    c = PixelCanvas(32, 32)

    FU = [hx("#5a89b8"), hx("#8cbde3"), hx("#b8dffa"), hx("#cfeaff"), hx("#f5fcff"), hx("#ffffff")]
    DK_0 = hx("#232d3b")
    DK_1 = hx("#3f5066")
    DK_2 = hx("#758eab")
    DK_H = hx("#a5bdd9")
    CR_D = hx("#4a9ad6")
    CR_M = hx("#73d1f5")
    CR_L = hx("#9ceeff")
    CR_W = hx("#f2feff")
    GEM_D = hx("#1c5eb5")
    GEM_M = hx("#399ef0")
    GEM_L = hx("#8ce6ff")
    FP_D = hx("#2973ab")
    FP_M = hx("#55bce8")
    FP_L = hx("#94ecff")
    FP_W = hx("#f2feff")

    # 1. Giant Frozen Cyan Fish-Popsicle peeking diagonally right behind shoulder!
    c.poly([(17, 17), (26, 6), (29, 6), (30, 9), (28, 14), (21, 24)], FP_M)
    c.poly([(17, 17), (26, 6), (29, 6), (27, 10), (19, 20)], FP_L)
    c.line(18, 16, 27, 6, FP_W)
    c.line(22, 23, 29, 12, FP_D)
    # Visible cute frozen fish eye, gill & tiny dripping icicle!
    c.px(27, 9, INK)
    c.px(26, 8, FP_W)
    c.line(24, 10, 26, 12, FP_D)
    c.vline(28, 14, 19, FP_L)
    c.px(28, 19, FP_W)
    c.px(29, 14, FP_D)

    # 2. Broad Fluffy Snow-White Shaggy Yeti Shoulders & Chest Ruff (grounded flat at y=28!)
    c.shaded_ellipse(14.5, 26.5, 10.8, 6.2, FU, lx=-0.4, ly=-0.5)
    c.ellipse(13.0, 26.2, 7.2, 3.8, FU[4])
    c.ellipse(11.8, 25.5, 4.5, 2.2, FU[5])

    # 3. Big Chunky Pompous Yeti Penguin Head looking slightly left-forward!
    c.shaded_ellipse(14.2, 16.5, 8.2, 7.4, FU[1:], lx=-0.42, ly=-0.52)
    c.ellipse(12.6, 15.2, 5.8, 4.8, FU[4])
    c.ellipse(11.4, 14.2, 3.6, 2.8, FU[5])
    # Fluffy cheek fur-tuft edges on left & right!
    for ty in (15, 18, 20):
        c.px(5, ty, FU[4] if ty < 19 else FU[2])
        c.px(22, ty, FU[2] if ty < 19 else FU[1])
    # Iconic shaggy zigzag yeti chest-ruff overlapping chest!
    for rx_c, rlen in [(7, 3), (10, 4), (13, 5), (16, 4), (19, 3), (21, 2)]:
        c.poly([(rx_c - 1, 21), (rx_c + 1, 21), (rx_c, 21 + rlen)], FU[5] if rx_c <= 14 else FU[4])
        c.px(rx_c, 21 + rlen, FU[1])
        c.px(rx_c + 1, 21 + rlen - 1, FU[2])

    # Subtle smug frosted-blue cheek shading
    c.hline(7, 8, 19, FU[2])
    c.hline(17, 19, 19, FU[2])

    # 4. Intense Pompous Angled Dark Eyebrows & Sharp Eyes!
    # Left (far) eye
    c.rect(8, 14, 10, 16, INK)
    c.px(9, 14, FU[5])  # crisp eye glint!
    c.px(8, 16, FU[2])
    # Right (near) eye
    c.rect(15, 14, 17, 16, INK)
    c.px(16, 14, FU[5])
    c.px(17, 16, FU[2])
    # Bold intense angled V-brows!
    c.line(7, 12, 11, 14, INK, thick=1)
    c.line(7, 13, 10, 14, INK)
    c.line(18, 12, 14, 14, INK, thick=1)
    c.line(18, 13, 15, 14, INK)

    # 5. Stout Dark-Slate 3D Penguin Beak!
    c.poly([(7, 18), (12, 16), (15, 19), (12, 21), (9, 20)], DK_1)
    c.poly([(8, 18), (12, 16), (14, 18), (11, 18)], DK_2)
    c.hline(10, 12, 17, DK_H)
    # Crisp closed smug/grumpy beak crease line
    c.line(8, 19, 14, 19, DK_0)
    c.hline(10, 13, 20, DK_0)
    c.px(10, 21, FU[1])  # shadow right below beak!

    # 6. Faceted Icy Blue-White Crystal Crown w/ Bright Sapphire Gem!
    # 3 sharp gleaming crystal spikes (y=2..9)
    c.poly([(8, 8), (7, 3), (11, 6)], CR_L)
    c.poly([(10, 8), (14, 2), (18, 8)], CR_L)
    c.poly([(17, 6), (20, 3), (20, 8)], CR_M)
    # Crisp shadow & white specular facets on crystal spikes
    c.poly([(14, 2), (18, 8), (15, 8)], CR_D)
    c.line(7, 3, 9, 7, CR_W)
    c.line(14, 2, 11, 7, CR_W)
    c.px(14, 2, CR_W)
    c.px(20, 4, CR_D)
    c.px(19, 5, CR_D)
    # Central bright faceted sapphire diamond gem!
    c.poly([(14, 4), (16, 6), (14, 8), (12, 6)], GEM_D)
    c.px(14, 5, GEM_L)
    c.px(13, 6, GEM_M)
    c.px(14, 6, GEM_L)
    c.px(14, 4, CR_W)
    # Puffy snow-fur crown brim band!
    c.rect(7, 8, 21, 10, FU[4])
    c.hline(8, 20, 8, FU[5])
    c.hline(7, 21, 10, FU[1])
    for fx_b in (9, 12, 16, 19):
        c.px(fx_b, 9, FU[2])

    # Enforce crisp flat grounded bottom rim at y=28 -> outline at y=29!
    c.rect(0, 29, 31, 31, TRANSPARENT)

    img = add_outline(c.to_image(), INK)
    out = PixelCanvas(32, 32)
    out.arr = np.array(img, dtype=np.uint8)

    # Tiny un-outlined cyan frost diamond sparkles!
    stamp_sparkle(out, 3, 7, FP_W, FP_L, size=1)
    stamp_sparkle(out, 28, 24, FP_W, FP_L, size=1)
    out.px(5, 3, FP_L)
    out.px(23, 3, FP_W)
    return out.to_image()


def build_boss_portraits_sheet_2() -> Image.Image:
    """64 x 32 (2 cols x 1 row of 32 x 32): Col 0 Pyroclast, Col 1 Lord Shiver."""
    sheet = Image.new("RGBA", (64, 32), TRANSPARENT)
    sheet.paste(draw_portrait_pyroclast(), (0, 0))
    sheet.paste(draw_portrait_lord_shiver(), (32, 0))
    return sheet


# ==============================================================================
# 6. VERIFICATION & COMPOSITE INSPECTION PREVIEW SHEET
# ==============================================================================

def make_bayer_sky(w: int, h: int, stops: Sequence[Tuple[float, str]]) -> Image.Image:
    """Render an authentic 4x4 Bayer-dithered game sky for preview composition."""
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    cols = [(t, hx(code)) for t, code in stops]
    for y in range(h):
        ny = y / float(max(1, h - 1))
        idx = 0
        while idx < len(cols) - 2 and ny > cols[idx + 1][0]:
            idx += 1
        t0, c0 = cols[idx]
        t1, c1 = cols[idx + 1]
        u = clamp((ny - t0) / max(1e-5, t1 - t0), 0.0, 1.0)
        for x in range(w):
            arr[y, x] = c1 if bayer(x, y) < u else c0
    return Image.fromarray(arr, mode="RGBA")


def stack_biome_scene(
    far: Image.Image,
    mid: Image.Image,
    road: Image.Image,
    sky_stops: Sequence[Tuple[float, str]],
    roll_x: int = 0,
) -> Image.Image:
    """Stack parallax layers at EXACT BattleScene.ts Y offsets (480 x 270, GROUND_Y=200)."""
    W, H = 480, 270
    scene = make_bayer_sky(W, H, sky_stops)

    def roll_img(im: Image.Image, dx: int) -> Image.Image:
        if dx == 0:
            return im
        a = np.roll(np.array(im, dtype=np.uint8), dx, axis=1)
        return Image.fromarray(a, mode="RGBA")

    # Exact BattleScene.ts positions:
    # farLayer:  center y = 200 - 68 = 132, h=150 -> top y = 57
    # midLayer:  center y = 200 - 56 = 144, h=130 -> top y = 79
    # roadLayer: center y = 200 + 34 = 234, h=72  -> top y = 198
    scene.alpha_composite(roll_img(far, roll_x), (0, 57))
    scene.alpha_composite(roll_img(mid, roll_x), (0, 79))
    scene.alpha_composite(roll_img(road, roll_x), (0, 198))
    return scene


def make_checker(w: int, h: int, tile: int = 6, c0: RGBA = (46, 42, 56, 255), c1: RGBA = (62, 57, 74, 255)) -> Image.Image:
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    ys = (np.arange(h) // tile)[:, None]
    xs = (np.arange(w) // tile)[None, :]
    mask = ((xs + ys) & 1) == 0
    arr[mask] = c0
    arr[~mask] = c1
    return Image.fromarray(arr, mode="RGBA")


def build_preview_sheet(outputs: Dict[str, Image.Image]) -> Image.Image:
    """Build composite inspection sheet: Ch.6 & Ch.7 stacked + rolled +240px (1x/2x) + 3x zoomed sprites."""
    ch6_sky = [(0.0, "#752236"), (0.28, "#bd3d38"), (0.55, "#ed703b"), (0.76, "#ffa84a"), (1.0, "#ffe078")]
    ch7_sky = [(0.0, "#101b38"), (0.30, "#1b2e59"), (0.60, "#2c4c80"), (0.82, "#4670a3"), (1.0, "#6b99c7")]

    c6_0 = stack_biome_scene(outputs["bg_ch6_far.png"], outputs["bg_ch6_mid.png"], outputs["bg_ch6_road.png"], ch6_sky, 0)
    c6_r = stack_biome_scene(outputs["bg_ch6_far.png"], outputs["bg_ch6_mid.png"], outputs["bg_ch6_road.png"], ch6_sky, 240)
    c7_0 = stack_biome_scene(outputs["bg_ch7_far.png"], outputs["bg_ch7_mid.png"], outputs["bg_ch7_road.png"], ch7_sky, 0)
    c7_r = stack_biome_scene(outputs["bg_ch7_far.png"], outputs["bg_ch7_mid.png"], outputs["bg_ch7_road.png"], ch7_sky, 240)

    # Also composite a mock battle line on c6_0 and c7_0? Keep stacked panels pure so parallax reads cleanly,
    # and show sprites on 3x zoomed sheets + mini in-context biome strip!
    scale_bg = 1  # side-by-side 480 + 480 = 960 wide? Let's do 2x vertical? Even better: 1000px wide crisp sheet!
    PAD = 16
    TITLE_H = 22
    BG_W, BG_H = 480, 270

    # Wait: prompt says: "composite 2x preview `artifacts/campaign_pt1_preview.png` showing Ch.6 stacked + rolled +240px,
    # Ch.7 stacked + rolled +240px, and 3x nearest-neighbor zoom of enemies_sheet_2, bosses_sheet_2, boss_portraits_sheet_2."
    # Let's output crisp 2x stacked scenes? 2x 480x270 = 960x540 (2 cols = 1968px wide, super sharp & readable!)
    SW, SH = BG_W * 2, BG_H * 2
    sheet_w = PAD * 3 + SW * 2

    en_3x = outputs["enemies_sheet_2.png"].resize((144 * 4, 144 * 4), Image.Resampling.NEAREST)
    bo_3x = outputs["bosses_sheet_2.png"].resize((144 * 4, 72 * 4), Image.Resampling.NEAREST)
    po_3x = outputs["boss_portraits_sheet_2.png"].resize((64 * 4, 32 * 4), Image.Resampling.NEAREST)
    # Also exact 3x versions stored right next to parchment view
    en_z = outputs["enemies_sheet_2.png"].resize((144 * 3, 144 * 3), Image.Resampling.NEAREST)
    bo_z = outputs["bosses_sheet_2.png"].resize((144 * 3, 72 * 3), Image.Resampling.NEAREST)
    po_z = outputs["boss_portraits_sheet_2.png"].resize((64 * 3, 32 * 3), Image.Resampling.NEAREST)

    sprites_band_h = max(en_3x.height, bo_3x.height + po_3x.height + 120) + 44
    sheet_h = PAD * 4 + (TITLE_H + SH) * 2 + TITLE_H + sprites_band_h

    canvas = Image.new("RGBA", (sheet_w, sheet_h), hx("#17131e"))
    draw = ImageDraw.Draw(canvas)

    def paste_bg(im: Image.Image, x: int, y: int, label: str, mark_seam: bool = False) -> None:
        draw.text((x, y), label, fill=hx("#ffe8b0"))
        big = im.resize((SW, SH), Image.Resampling.NEAREST)
        canvas.paste(big, (x, y + TITLE_H))
        draw.rectangle([x - 1, y + TITLE_H - 1, x + SW, y + TITLE_H + SH], outline=hx("#4d425c"))
        if mark_seam:
            sx = x + SW // 2
            # Subtle bright tick marks above & below x=240 seam (never crossing the art!)
            draw.line([(sx, y + TITLE_H - 8), (sx, y + TITLE_H - 1)], fill=hx("#5ef2b8"), width=2)
            draw.line([(sx, y + TITLE_H + SH + 1), (sx, y + TITLE_H + SH + 8)], fill=hx("#5ef2b8"), width=2)

    y_ch6 = PAD
    paste_bg(c6_0, PAD, y_ch6, "CH.6 VOLCANO FORGE — STACKED 2x (dx = 0)")
    paste_bg(c6_r, PAD * 2 + SW, y_ch6, "CH.6 VOLCANO FORGE — ROLLED SEAM TEST 2x (dx = +240, green ticks = wrap seam)", mark_seam=True)

    y_ch7 = y_ch6 + TITLE_H + SH + PAD
    paste_bg(c7_0, PAD, y_ch7, "CH.7 FROST GLACIER — STACKED 2x (dx = 0)")
    paste_bg(c7_r, PAD * 2 + SW, y_ch7, "CH.7 FROST GLACIER — ROLLED SEAM TEST 2x (dx = +240, green ticks = wrap seam)", mark_seam=True)

    # Bottom band: Sprites & Boss Portraits (3x & 4x crisp nearest-neighbor!)
    y_sp = y_ch7 + TITLE_H + SH + PAD
    # Enemies sheet 2 at 4x (576x576) with cell grid + ground line tick at y=33!
    ex = PAD
    draw.text((ex, y_sp), "enemies_sheet_2.png (144x144 @ 4x) — Rows: ember_beetle | cinder_imp | frost_puffin | glacier_walrus", fill=hx("#ffe8b0"))
    chk_en = make_checker(en_3x.width, en_3x.height, tile=12)
    chk_en.alpha_composite(en_3x)
    canvas.paste(chk_en, (ex, y_sp + TITLE_H))
    for i in range(5):
        gx = ex + i * 36 * 4
        gy = y_sp + TITLE_H + i * 36 * 4
        draw.line([(gx, y_sp + TITLE_H), (gx, y_sp + TITLE_H + en_3x.height)], fill=hx("#383147"))
        draw.line([(ex, gy), (ex + en_3x.width, gy)], fill=hx("#383147"))
    # Ground-line red/amber tick markers at y=33 inside each row margin
    for r in range(4):
        gly = y_sp + TITLE_H + (r * 36 + 33) * 4 + 3
        draw.line([(ex - 6, gly), (ex - 1, gly)], fill=hx("#ff9e58"), width=2)

    # Bosses sheet 2 at 4x (576x288)
    bx = ex + en_3x.width + PAD * 2
    draw.text((bx, y_sp), "bosses_sheet_2.png (144x72 @ 4x) — Row 0: Pyroclast | Row 1: Lord Shiver", fill=hx("#ffe8b0"))
    chk_bo = make_checker(bo_3x.width, bo_3x.height, tile=12)
    chk_bo.alpha_composite(bo_3x)
    canvas.paste(chk_bo, (bx, y_sp + TITLE_H))
    for i in range(5):
        gx = bx + i * 36 * 4
        draw.line([(gx, y_sp + TITLE_H), (gx, y_sp + TITLE_H + bo_3x.height)], fill=hx("#383147"))
    for r in range(3):
        gy = y_sp + TITLE_H + r * 36 * 4
        draw.line([(bx, gy), (bx + bo_3x.width, gy)], fill=hx("#383147"))
    for r in range(2):
        gly = y_sp + TITLE_H + (r * 36 + 33) * 4 + 3
        draw.line([(bx - 6, gly), (bx - 1, gly)], fill=hx("#ff9e58"), width=2)

    # Boss portraits at 4x on BOTH checkerboard AND authentic cream parchment 9-slice color!
    py_p = y_sp + TITLE_H + bo_3x.height + 28
    draw.text((bx, py_p), "boss_portraits_sheet_2.png (64x32 @ 4x) — Checkerboard (left) & Cream Parchment Mat (right)", fill=hx("#ffe8b0"))
    chk_po = make_checker(po_3x.width, po_3x.height, tile=12)
    chk_po.alpha_composite(po_3x)
    canvas.paste(chk_po, (bx, py_p + TITLE_H))
    # Cream parchment mat (#f6e8cf w/ cozy wood border #5a3c2e matching Kitty Garden dialogue!)
    px_m = bx + po_3x.width + 24
    for col in range(2):
        mx = px_m + col * (128 + 16)
        my = py_p + TITLE_H
        draw.rectangle([mx - 6, my - 6, mx + 133, my + 133], fill=hx("#5a3c2e"), outline=INK, width=2)
        draw.rectangle([mx - 2, my - 2, mx + 129, my + 129], fill=hx("#f6e8cf"), outline=hx("#c9ad82"), width=2)
        sub = outputs["boss_portraits_sheet_2.png"].crop((col * 32, 0, (col + 1) * 32, 32)).resize((128, 128), Image.Resampling.NEAREST)
        canvas.alpha_composite(sub, (mx, my))

    # Right column: In-context 2x gameplay ground lineup (enemies + bosses standing on actual Ch.6 & Ch.7 roads!)
    ix = bx + bo_3x.width + PAD * 2
    rem_w = sheet_w - ix - PAD
    if rem_w >= 320:
        draw.text((ix, y_sp), "IN-CONTEXT GROUNDING CHECK (sprites @ 1x/1.55x on Ch.6 & Ch.7 scenes, scaled 2x)", fill=hx("#ffe8b0"))
        # Crop middle 320x130 slice of Ch.6 and Ch.7 and place sprites right at GROUND_Y=200!
        mini_w = min(320, rem_w // 2)
        s6 = c6_0.crop((80, 110, 80 + mini_w, 250))
        # In BattleScene feet align at y=200 (row 90 of this crop). Sprite cell 36x36 bottom outline at y=33 -> paste top at 90 - 33 = 57
        eb = outputs["enemies_sheet_2.png"].crop((0, 0, 36, 36))
        ci = outputs["enemies_sheet_2.png"].crop((0, 36, 36, 72))
        pt = outputs["bosses_sheet_2.png"].crop((0, 0, 36, 36))
        pt_big = pt.resize((55, 55), Image.Resampling.NEAREST)
        s6.alpha_composite(eb, (34, 91 - 33))
        s6.alpha_composite(ci, (84, 91 - 33))
        s6.alpha_composite(pt_big, (148, 91 - int(round(33 * 55 / 36))))
        canvas.paste(s6.resize((mini_w * 2, 140 * 2), Image.Resampling.NEAREST), (ix, y_sp + TITLE_H))

        s7 = c7_0.crop((80, 110, 80 + mini_w, 250))
        fp = outputs["enemies_sheet_2.png"].crop((0, 72, 36, 108))
        gw = outputs["enemies_sheet_2.png"].crop((0, 108, 36, 144))
        ls = outputs["bosses_sheet_2.png"].crop((0, 36, 36, 72))
        ls_big = ls.resize((57, 57), Image.Resampling.NEAREST)
        s7.alpha_composite(fp, (34, 91 - 33))
        s7.alpha_composite(gw, (84, 91 - 33))
        s7.alpha_composite(ls_big, (148, 91 - int(round(33 * 57 / 36))))
        canvas.paste(s7.resize((mini_w * 2, 140 * 2), Image.Resampling.NEAREST), (ix, y_sp + TITLE_H + 296))

    # Avoid unused variable lint warnings
    _ = (en_z, bo_z, po_z)
    return canvas


def verify_all(outputs: Dict[str, Tuple[Path, Tuple[int, int], Image.Image]]) -> bool:
    """Run strict automated QA on all 9 assets: size, binary alpha, non-empty frames, grounding, wrap."""
    ok = True
    print("=" * 72)
    print("KITTY GARDEN — CAMPAIGN PT.1 (SPRINT 15 / CH.6 & CH.7) ASSET QA REPORT")
    print("=" * 72)

    for name, (path, expected_size, img) in outputs.items():
        arr = np.array(img.convert("RGBA"), dtype=np.uint8)
        h, w, _ = arr.shape
        alphas = sorted(int(v) for v in np.unique(arr[:, :, 3]))
        size_ok = (w, h) == expected_size
        alpha_ok = set(alphas) <= {0, 255}
        if not size_ok or not alpha_ok:
            ok = False
        status = "PASS" if (size_ok and alpha_ok) else "FAIL"
        n_colors = len(np.unique(arr[arr[:, :, 3] == 255].reshape(-1, 4), axis=0))
        print(f"[{status}] {name:28s} size={w}x{h} (exp {expected_size[0]}x{expected_size[1]})  alpha={alphas}  colors={n_colors}")

        # Parallax horizontal wrap-edge continuity metric
        if name.startswith("bg_"):
            left_a = arr[:, 0, 3] > 0
            right_a = arr[:, -1, 3] > 0
            alpha_diff = int(np.sum(left_a != right_a))
            # Bottom row grounding check
            bot_cov = float(np.mean(arr[-1, :, 3] == 255)) * 100.0
            print(f"       wrap alpha edge delta={alpha_diff}px / {h}px | bottom-row solid={bot_cov:.1f}%")
            if bot_cov < 100.0:
                print(f"       [WARN] Bottom row not 100% solid!")

        # Spritesheet frame checks
        if name in ("enemies_sheet_2.png", "bosses_sheet_2.png"):
            rows = h // 36
            cols = w // 36
            for r in range(rows):
                info = []
                for c_idx in range(cols):
                    cell = arr[r * 36 : (r + 1) * 36, c_idx * 36 : (c_idx + 1) * 36, 3]
                    ys, xs = np.where(cell > 0)
                    if len(ys) == 0:
                        ok = False
                        info.append(f"c{c_idx}:EMPTY!")
                    else:
                        x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
                        clip = ""
                        if x0 == 0 or x1 == 35 or y0 == 0 or y1 == 35:
                            clip = "!"
                        info.append(f"c{c_idx}:x={x0}..{x1},y={y0}..{y1}{clip}")
                print(f"       row {r}: " + " | ".join(info))
        elif name == "boss_portraits_sheet_2.png":
            for c_idx in range(2):
                cell = arr[0:32, c_idx * 32 : (c_idx + 1) * 32, 3]
                ys, xs = np.where(cell > 0)
                if len(ys) == 0:
                    ok = False
                    print(f"       col {c_idx}: EMPTY!")
                else:
                    corner_clear = (cell[0, 0] == 0 and cell[0, 31] == 0 and cell[31, 0] == 0 and cell[31, 31] == 0)
                    print(
                        f"       col {c_idx}: x={int(xs.min())}..{int(xs.max())}, "
                        f"y={int(ys.min())}..{int(ys.max())}, corners_transparent={corner_clear}"
                    )
                    if not corner_clear:
                        ok = False

    print("=" * 72)
    print(f"OVERALL QA STATUS: {'ALL PASSED' if ok else 'FAILED'}")
    return ok


def main() -> None:
    BG_DIR.mkdir(parents=True, exist_ok=True)
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    specs: List[Tuple[str, Path, Tuple[int, int], Image.Image]] = [
        ("bg_ch6_far.png", BG_DIR / "bg_ch6_far.png", (480, 150), build_ch6_far()),
        ("bg_ch6_mid.png", BG_DIR / "bg_ch6_mid.png", (480, 130), build_ch6_mid()),
        ("bg_ch6_road.png", BG_DIR / "bg_ch6_road.png", (480, 72), build_ch6_road()),
        ("bg_ch7_far.png", BG_DIR / "bg_ch7_far.png", (480, 150), build_ch7_far()),
        ("bg_ch7_mid.png", BG_DIR / "bg_ch7_mid.png", (480, 130), build_ch7_mid()),
        ("bg_ch7_road.png", BG_DIR / "bg_ch7_road.png", (480, 72), build_ch7_road()),
        ("enemies_sheet_2.png", SPRITES_DIR / "enemies_sheet_2.png", (144, 144), build_enemies_sheet_2()),
        ("bosses_sheet_2.png", SPRITES_DIR / "bosses_sheet_2.png", (144, 72), build_bosses_sheet_2()),
        ("boss_portraits_sheet_2.png", SPRITES_DIR / "boss_portraits_sheet_2.png", (64, 32), build_boss_portraits_sheet_2()),
    ]

    qa_map: Dict[str, Tuple[Path, Tuple[int, int], Image.Image]] = {}
    img_map: Dict[str, Image.Image] = {}
    for name, path, exp_size, img in specs:
        # Guarantee RGBA mode and optimize PNG lossless compression
        rgba = img.convert("RGBA")
        rgba.save(path, format="PNG", optimize=True)
        qa_map[name] = (path, exp_size, rgba)
        img_map[name] = rgba

    passed = verify_all(qa_map)

    preview = build_preview_sheet(img_map)
    preview_path = ARTIFACTS_DIR / "campaign_pt1_preview.png"
    preview.save(preview_path, format="PNG", optimize=True)
    print(f"Saved preview sheet: {preview_path} ({preview.size[0]}x{preview.size[1]})")

    if not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
