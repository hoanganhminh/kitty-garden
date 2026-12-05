"""
Deterministic 16-bit Parallax Biome & Boss Portrait Generator (Sprint 12)
Kitty Garden: Whiskers & Waves

Generates 12 bespoke horizontally seamless (mod 480) RGBA parallax layers under
`public/assets/bg/` for Chapters 2-5, plus `public/assets/sprites/boss_portraits_sheet.png`
(128x32, 4x 32x32 dialogue bust portraits matching `portraits_sheet.png`).

All outputs obey strict binary alpha ({0, 255}), crisp #1c1420 dark outlines on
mid/road/portrait silhouettes, 4-5 tonal ramp values per material, and 4x4 ordered
Bayer pixel dithering for atmospheric haze and lighthouse light beams (zero soft alpha).

Usage:
    py tools/generate_parallax.py
    py tools/generate_parallax.py --preview
"""

from __future__ import annotations

import argparse
import math
import random
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG_DIR = ROOT / "public" / "assets" / "bg"
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ARTIFACTS_DIR = ROOT / "artifacts"

RGBA = Tuple[int, int, int, int]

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
    """Convert '#rrggbb' hex string to an RGBA tuple."""
    s = code.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def bayer(x: int, y: int) -> float:
    return float(BAYER_4X4[y & 3, x & 3])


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
    """4-neighbor cardinal 1px outline wrapping seamlessly across x=0/w."""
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
                    c = col_b if bayer(ix, y) < t else col_a
                    self.arr[y, ix] = c

    def hline(self, x0: int, x1: int, y: int, col: RGBA) -> None:
        self.rect(x0, y, x1, y, col)

    def vline(self, x: int, y0: int, y1: int, col: RGBA) -> None:
        self.rect(x, y0, x, y1, col)

    def line(self, x0: int, y0: int, x1: int, y1: int, col: RGBA, thick: int = 1) -> None:
        x0, y0, x1, y1 = int(x0), int(y0), int(x1), int(y1)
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

    def poly(self, pts: Sequence[Tuple[int, int]], col: RGBA) -> None:
        """Crisp scanline polygon fill supporting horizontal wrap."""
        if len(pts) < 3:
            return
        ys = [p[1] for p in pts]
        ymin = max(0, min(ys))
        ymax = min(self.h - 1, max(ys))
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
        """Composite opaque pixels from `other` onto `self`."""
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


def periodic_wave(x: int, w: int, harmonics: Sequence[Tuple[int, float, float]]) -> float:
    """Strictly periodic wave over [0, w) using integer harmonic frequencies."""
    tau = 2.0 * math.pi * (x % w) / w
    return sum(amp * math.sin(k * tau + phase) for k, amp, phase in harmonics)


def draw_pine_silhouette(
    c: PixelCanvas,
    cx: int,
    base_y: int,
    height: int,
    half_w: int,
    col_body: RGBA,
    col_lit: Optional[RGBA] = None,
    col_shade: Optional[RGBA] = None,
) -> None:
    """Tiered crisp evergreen pine tree silhouette."""
    tiers = max(3, height // 5)
    top_y = base_y - height
    for y in range(top_y, base_y + 1):
        t = (y - top_y) / max(1, height)
        tier_pos = (t * tiers) % 1.0
        flare = 0.55 + 0.45 * tier_pos
        hw = max(0, int(round(half_w * (0.18 + 0.88 * t) * flare)))
        if y == top_y:
            hw = 0
        for dx in range(-hw, hw + 1):
            col = col_body
            if col_lit is not None and dx <= -max(1, hw // 2) and tier_pos < 0.7:
                col = col_lit
            elif col_shade is not None and dx >= max(1, hw // 2):
                col = col_shade
            c.px(cx + dx, y, col)


def draw_foliage_puff(
    c: PixelCanvas,
    cx: int,
    cy: int,
    rx: int,
    ry: int,
    c_deep: RGBA,
    c_mid: RGBA,
    c_lit: RGBA,
    c_rim: Optional[RGBA] = None,
    rng: Optional[random.Random] = None,
) -> None:
    """Rich layered pixel-art foliage/blossom cluster with top-left warm light."""
    for dy in range(-ry - 1, ry + 2):
        for dx in range(-rx - 1, rx + 2):
            nx = dx / max(1.0, rx)
            ny = dy / max(1.0, ry)
            d2 = nx * nx + ny * ny
            if d2 <= 1.0:
                if d2 > 0.84 and ((cx + dx + cy + dy) & 1) == 0 and rng and rng.random() < 0.25:
                    continue
                # Light vector from upper-left
                lv = -0.35 * nx - 0.65 * ny
                bv = bayer(cx + dx, cy + dy) - 0.5
                s = lv + bv * 0.28
                if c_rim is not None and s > 0.52:
                    col = c_rim
                elif s > 0.16:
                    col = c_lit
                elif s > -0.26:
                    col = c_mid
                else:
                    col = c_deep
                c.px(cx + dx, cy + dy, col)


def draw_grass_rim(
    c: PixelCanvas,
    y_solid: int,
    rng: random.Random,
    c_tip: RGBA,
    c_lit: RGBA,
    c_mid: RGBA,
    c_dark: RGBA,
    c_deep: RGBA,
    flower_cols: Optional[Sequence[RGBA]] = None,
    overhang_max: int = 5,
) -> None:
    """Seamless dark-outlined grassy top rim matching brick_road.png language."""
    w = c.w
    top_y = [0] * w
    bot_y = [0] * w
    for x in range(w):
        blade = int(
            round(
                1.8
                + 1.3 * math.sin(2 * math.pi * x / 16.0)
                + 0.9 * math.cos(2 * math.pi * x / 10.0)
            )
        )
        if rng.random() < 0.34:
            blade += 1
        if rng.random() < 0.18:
            blade = max(0, blade - 1)
        top_y[x] = max(1, y_solid - blade)

        drape = int(
            round(
                overhang_max * 0.45
                + overhang_max * 0.42 * math.sin(2 * math.pi * x / 24.0 + 0.6)
                + 1.0 * math.cos(2 * math.pi * x / 12.0)
            )
        )
        if rng.random() < 0.25:
            drape += 1
        bot_y[x] = y_solid + max(1, min(overhang_max, drape))

    # Draw shadow beneath overhanging grass
    for x in range(w):
        by = bot_y[x]
        c.px(x, by + 1, INK)
        if rng.random() < 0.55:
            c.px(x, by + 2, c_deep)

    # Fill grass strip with crisp vertical blade shading
    for x in range(w):
        ty = top_y[x]
        by = bot_y[x]
        c.px(x, ty - 1, INK)
        for y in range(ty, by + 1):
            rel = y - ty
            span = max(1, by - ty)
            t = rel / span
            if rel == 0 and ((x % 3 == 0) or rng.random() < 0.45):
                col = c_tip
            elif t < 0.36:
                col = c_lit
            elif t < 0.70:
                col = c_mid
            else:
                col = c_dark
            c.px(x, y, col)
        # Side dark ink around tall individual blade tips
        if top_y[(x - 1) % w] > ty + 1:
            c.px(x - 1, ty, INK)
        if top_y[(x + 1) % w] > ty + 1:
            c.px(x + 1, ty, INK)

    # Tiny cozy wildflowers/clover
    if flower_cols:
        for i in range(20):
            fx = (i * 24 + rng.randint(3, 19)) % w
            fy = top_y[fx] + rng.randint(1, 2)
            fc = flower_cols[i % len(flower_cols)]
            c.px(fx, fy, fc)
            if i % 3 == 0:
                c.px(fx + 1, fy, fc)


# =============================================================================
# CHAPTER 2 — MOSSY AQUEDUCT
# =============================================================================


def gen_ch2_far() -> Image.Image:
    """bg_ch2_far.png (480x150): misty layered pine hills & distant crumbling aqueduct."""
    w, h = 480, 150
    c = PixelCanvas(w, h, wrap_x=True)
    rng = random.Random(20201)

    # Palette (warm sunlit olive mist — soft atmospheric tones, no harsh black outline)
    haze_hi = hx("#c4d1a3")
    haze_mid = hx("#9eb080")
    ridge_far_rim = hx("#8fa16f")
    ridge_far = hx("#6f8054")
    ridge_far_lo = hx("#617349")

    aq_rim = hx("#92a173")
    aq_lit = hx("#75855a")
    aq_mid = hx("#5a6c45")
    aq_dark = hx("#475738")
    aq_moss = hx("#67854b")

    hill_mid_lit = hx("#61754c")
    hill_mid = hx("#516440")
    hill_mid_lo = hx("#455737")

    hill_near_lit = hx("#46593a")
    hill_near = hx("#3b4b32")
    hill_near_dark = hx("#2d3b27")

    mist_water = hx("#527e7d")
    mist_water_hi = hx("#7ca9a4")

    # 1. Far misty rolling ridge (sunlit olive sage — peaks softly above mid aqueduct!)
    for x in range(w):
        ry = int(
            round(
                31
                + periodic_wave(
                    x,
                    w,
                    [(1, -12.0, 0.4), (2, 8.5, 1.9), (3, -6.5, 0.2), (5, 3.0, 2.5)],
                )
            )
        )
        for y in range(ry, h):
            if y <= ry + 1:
                col = ridge_far_rim
            elif y < ry + 20:
                col = ridge_far
            elif y < ry + 38:
                t = (y - (ry + 20)) / 18.0
                col = haze_mid if bayer(x, y) < t * 0.48 else ridge_far_lo
            else:
                col = haze_mid if bayer(x, y) < 0.36 else ridge_far
            c.px(x, y, col)

    # Soft distant pine tips along the far ridge (peeking over mid parapet skyline!)
    for i in range(60):
        px = (i * 8 + rng.randint(-2, 2)) % w
        ry = int(
            round(
                31
                + periodic_wave(
                    px,
                    w,
                    [(1, -12.0, 0.4), (2, 8.5, 1.9), (3, -6.5, 0.2), (5, 3.0, 2.5)],
                )
            )
        )
        ph = rng.randint(6, 12)
        draw_pine_silhouette(c, px, ry + 3, ph, max(2, ph // 3), ridge_far, ridge_far_rim)

    # Sunlit misty valley band (Bayer dithered — strictly binary alpha!)
    for x in range(w):
        my = int(round(56 + periodic_wave(x, w, [(2, 4.0, 0.7), (4, 2.0, 1.3)])))
        for y in range(my, min(h, my + 24)):
            t = 1.0 - abs((y - (my + 10)) / 12.0)
            if t > 0 and bayer(x, y) < t * 0.55:
                c.px(x, y, haze_hi if y < my + 9 else haze_mid)

    # 2. Distant crumbling aqueduct silhouette (10 arches x 48px = 480px, framed inside mid arches!)
    aq_top = 56
    aq_deck_bot = 64
    aq_bot = 114
    arch_span = 48
    pier_w = 12
    # Two scenic ruined/collapsed arches for storybook charm
    broken_bays = {3, 7}
    for bay in range(10):
        bx = bay * arch_span
        # Pier
        pier_top = aq_top
        if bay in (4, 8):
            pier_top = aq_top + 4
        for y in range(pier_top, aq_bot):
            for dx in range(pier_w):
                x = (bx + dx) % w
                if dx == 0:
                    col = aq_rim
                elif dx < 4:
                    col = aq_lit
                elif dx < 9:
                    col = aq_mid
                else:
                    col = aq_dark
                # Subtle horizontal stone bands
                if y % 9 == 0 and dx > 0:
                    col = aq_dark
                c.px(x, y, col)
        # Pier cornice cap
        c.hline(bx - 1, bx + pier_w, aq_deck_bot + 1, aq_rim)
        c.hline(bx - 1, bx + pier_w, aq_deck_bot + 2, aq_dark)

        # Arch opening across bx+pier_w .. bx+arch_span-1 (width 36)
        open_w = arch_span - pier_w
        cx = bx + pier_w + open_w / 2.0 - 0.5
        rad = open_w / 2.0 - 1.0
        spring_y = aq_deck_bot + 22
        for dx in range(open_w):
            x = (bx + dx + pier_w) % w
            dist = abs((bx + pier_w + dx) - cx)
            if bay in broken_bays:
                # Crumbled jagged stub edges on left and right
                edge_dist = min(dx, open_w - 1 - dx)
                if edge_dist > 8:
                    continue
                top_cut = aq_top + int(edge_dist * 1.4) + ((dx * 3) % 3)
            else:
                top_cut = aq_top
                if rng.random() < 0.08:
                    top_cut += 1

            arch_y = spring_y - int(math.sqrt(max(0.0, rad * rad - dist * dist)))
            for y in range(top_cut, arch_y + 1):
                if y == top_cut:
                    col = aq_rim
                elif y <= aq_deck_bot:
                    col = aq_lit if y < aq_deck_bot - 2 else aq_mid
                elif y >= arch_y - 1:
                    col = aq_dark
                else:
                    col = aq_mid if dx < open_w // 2 else aq_dark
                c.px(x, y, col)

        # Distant tiny cascading moss tendrils & wispy ruin waterfall in bay 1 & 6
        if bay in (1, 6):
            wx = bx + pier_w + open_w // 2 - 2
            for y in range(aq_top + 2, aq_bot - 4):
                for ddx in range(4):
                    if ddx in (1, 2):
                        col = haze_hi if (y + ddx) % 5 != 0 else mist_water_hi
                    else:
                        col = mist_water_hi if bayer(wx + ddx, y) < 0.7 else mist_water
                    c.px(wx + ddx, y, col)
        else:
            for v in range(2):
                vx = bx + 3 + v * 17 + rng.randint(0, 5)
                if bay in broken_bays and 16 < (vx - bx) < 34:
                    continue
                vlen = rng.randint(6, 16)
                for y in range(aq_top + 1, aq_top + vlen):
                    c.px(vx, y, aq_moss)
                    if y < aq_top + vlen // 2:
                        c.px(vx + 1, y, aq_lit)

    # 3. Mid misty valley haze before mid pine hills
    for x in range(w):
        hy = int(round(92 + periodic_wave(x, w, [(1, 5.0, 2.0), (3, 3.0, 0.5)])))
        for y in range(hy, min(h, hy + 18)):
            t = (1.0 - (y - hy) / 18.0) * 0.42
            if bayer(x, y) < t:
                c.px(x, y, haze_mid)

    # 4. Mid layered pine hills
    for x in range(w):
        hy = int(
            round(
                94
                + periodic_wave(
                    x,
                    w,
                    [(1, 8.0, 2.6), (2, -7.0, 0.8), (4, 4.5, 1.5), (6, 2.0, 0.2)],
                )
            )
        )
        for y in range(hy, h):
            if y <= hy + 1:
                col = hill_mid_lit
            elif y < hy + 15:
                col = hill_mid
            else:
                t = min(1.0, (y - (hy + 15)) / 18.0)
                col = hill_mid_lo if bayer(x, y) < t else hill_mid
            c.px(x, y, col)

    for i in range(52):
        px = (i * 9 + rng.randint(0, 5)) % w
        hy = int(
            round(
                94
                + periodic_wave(
                    px,
                    w,
                    [(1, 8.0, 2.6), (2, -7.0, 0.8), (4, 4.5, 1.5), (6, 2.0, 0.2)],
                )
            )
        )
        ph = rng.randint(10, 19)
        draw_pine_silhouette(
            c, px, hy + 4, ph, max(3, ph // 3), hill_mid, hill_mid_lit, hill_mid_lo
        )

    # 5. Soft sunlit haze band over lower mid hills
    for x in range(w):
        for y in range(106, 122):
            t = (1.0 - abs(y - 113) / 9.0) * 0.34
            if t > 0 and bayer(x, y) < t:
                c.px(x, y, haze_mid)

    # 6. Near dark-olive conifer hills (solid down to y=149)
    for x in range(w):
        ny = int(
            round(
                115
                + periodic_wave(
                    x,
                    w,
                    [(2, 5.5, 2.1), (3, -4.5, 1.1), (5, 2.8, 0.4)],
                )
            )
        )
        for y in range(ny, h):
            if y <= ny + 1:
                col = hill_near_lit
            elif y < 134:
                col = hill_near
            else:
                col = hill_near_dark if bayer(x, y) < (y - 133) / 14.0 else hill_near
            c.px(x, y, col)

    for i in range(44):
        px = (i * 11 + rng.randint(0, 6)) % w
        ny = int(
            round(
                115
                + periodic_wave(
                    px,
                    w,
                    [(2, 5.5, 2.1), (3, -4.5, 1.1), (5, 2.8, 0.4)],
                )
            )
        )
        ph = rng.randint(9, 17)
        draw_pine_silhouette(
            c, px, ny + 4, ph, max(3, ph // 3), hill_near, hill_near_lit, hill_near_dark
        )

    # Quiet distant misty river glint tucked low near base
    for y in range(137, h):
        for x in range(w):
            if y >= 140:
                c.px(x, y, mist_water if (x + y * 5) % 19 > 2 else mist_water_hi)
            elif bayer(x, y) < (y - 136) / 4.0:
                c.px(x, y, mist_water)

    return c.to_image()


def gen_ch2_mid() -> Image.Image:
    """bg_ch2_mid.png (480x130): soaring mossy viaduct arches, ivy vines & 3 stepped turquoise waterfalls."""
    w, h = 480, 130
    rng = random.Random(20202)

    # Stone palette (4-5 tones matching prompt + ref)
    st_hi = hx("#a1a67e")
    st_lit = hx("#7d8360")
    st_mid = hx("#5e664a")
    st_dark = hx("#444c38")
    st_vault = hx("#2d3327")

    # Ivy & foliage palette
    iv_hi = hx("#96c963")
    iv_lit = hx("#74a84f")
    iv_mid = hx("#4a7d3b")
    iv_dark = hx("#2c5228")
    bg_tree_lit = hx("#57783d")
    bg_tree_mid = hx("#3e5b30")
    bg_tree_dark = hx("#294024")

    # Turquoise waterfall & pool palette
    wt_foam = hx("#ebfffd")
    wt_hi = hx("#9ce8e6")
    wt_mid = hx("#49b0b8")
    wt_dark = hx("#287585")
    wt_deep = hx("#1a4f5e")

    # Background foliage clusters behind piers (drawn first without stealing arch views)
    bg_c = PixelCanvas(w, h, wrap_x=True)
    for cx, cy, rx, ry in [
        (16, 102, 18, 16),
        (96, 98, 22, 18),
        (172, 104, 17, 15),
        (256, 96, 20, 19),
        (332, 104, 18, 14),
        (416, 99, 21, 17),
    ]:
        draw_foliage_puff(bg_c, cx, cy, rx, ry, bg_tree_dark, bg_tree_mid, bg_tree_lit, None, rng)
    bg_c.outline(INK)

    # Main viaduct stone structure (6 arches x 80px = 480px)
    c = PixelCanvas(w, h, wrap_x=True)
    bay_w = 80
    pier_w = 24
    open_w = bay_w - pier_w  # 56
    deck_top = 22
    cornice_y = 33
    spring_y = 67
    canal_y = 112
    rad = open_w / 2.0  # 28

    # Step 1: 3D recessed arch vault soffits (shifted +5px right for crisp depth like Ch.2 art!)
    for bay in range(6):
        bx = bay * bay_w
        open_l = bx + pier_w
        open_r = bx + bay_w - 1
        cx = open_l + open_w / 2.0 - 0.5
        for dx in range(open_w):
            x = open_l + dx
            dist_front = abs(x - cx)
            front_y = spring_y - int(round(math.sqrt(max(0.0, rad * rad - dist_front * dist_front))))
            # Shifted back edge shows dark inner underside on left side & right pier inner face
            dist_back = abs((x - 6) - cx)
            back_y = (
                spring_y - int(round(math.sqrt(max(0.0, rad * rad - dist_back * dist_back))))
                if dist_back < rad
                else canal_y
            )
            if back_y > front_y:
                for y in range(front_y, min(canal_y, back_y + 1)):
                    col = st_vault
                    if (y % 7 == 0) and dx < 12:
                        col = INK
                    elif dx < 4 and y % 7 == 1:
                        col = st_dark
                    c.px(x, y, col)
            # Inner vertical pier face strip on left inside of opening
            if dx < 6:
                for y in range(spring_y, canal_y + 1):
                    col = st_vault if dx < 4 else st_dark
                    if y % 9 == 0:
                        col = INK
                    c.px(x, y, col)

    # Step 2: Front masonry piers, spandrels, radial voussoirs, parapet & turrets
    for bay in range(6):
        bx = bay * bay_w
        open_l = bx + pier_w
        cx = open_l + open_w / 2.0 - 0.5

        # Optional raised mossy sluice watch-turret on piers 1 & 4 for rich skyline silhouette
        if bay in (1, 4):
            tx0 = bx + 2
            tx1 = bx + pier_w - 3
            for y in range(11, deck_top + 1):
                for x in range(tx0, tx1 + 1):
                    rel = x - tx0
                    col = st_hi if rel <= 2 else (st_lit if rel < 9 else (st_mid if rel < 15 else st_dark))
                    if y == 11:
                        col = st_hi
                    elif y % 5 == 0:
                        col = st_dark
                    c.px(x, y, col)
            # Crenellations on watch-turret
            for mx in range(tx0 - 1, tx1 + 1, 6):
                c.rect(mx, 8, mx + 3, 11, st_lit)
                c.hline(mx, mx + 3, 8, st_hi)
                c.vline(mx + 3, 8, 11, st_dark)
            # Tiny recessed lancet arrow slit
            c.rect(bx + pier_w // 2 - 1, 14, bx + pier_w // 2, 19, INK)

        # Parapet battlements / weathered broken coping along top (y=17..22)
        for mx in range(0, bay_w, 10):
            gx = bx + mx
            # Leave sluice notch open over the 3 waterfall centers!
            wf_center = bx + pier_w + open_w // 2
            if bay in (0, 2, 4) and abs((gx + 4) - wf_center) <= 10:
                continue
            merlon_h = 4 if (bay + mx // 10) % 5 != 0 else 2
            if (bay * 7 + mx) % 13 == 0:
                continue  # ruined gap
            c.rect(gx, deck_top - merlon_h, gx + 7, deck_top, st_lit)
            c.hline(gx, gx + 7, deck_top - merlon_h, st_hi)
            c.vline(gx + 7, deck_top - merlon_h, deck_top, st_dark)
            c.vline(gx + 8, deck_top - merlon_h + 1, deck_top, INK)

        # Upper aqueduct channel frieze (y=22..35) with carved block courses
        for y in range(deck_top, cornice_y + 1):
            row_idx = (y - deck_top) // 5
            off = (row_idx & 1) * 7
            for dx in range(bay_w):
                x = bx + dx
                bx_local = (dx + off) % 14
                if y == deck_top or y == cornice_y - 2:
                    col = st_hi
                elif y == cornice_y:
                    col = INK
                elif y == cornice_y - 1:
                    col = st_dark
                elif (y - deck_top) % 5 == 0 or bx_local == 0:
                    col = INK if y > deck_top + 1 else st_dark
                else:
                    if bx_local <= 2 or (y - deck_top) % 5 == 1:
                        col = st_lit
                    elif bx_local >= 12:
                        col = st_dark
                    else:
                        col = st_mid if bayer(x, y) < 0.45 else st_lit
                c.px(x, y, col)

        # Pier shaft (bx..bx+pier_w-1, y=cornice_y+1..canal_y+4)
        for y in range(cornice_y + 1, canal_y + 6):
            row_i = (y - cornice_y) // 9
            row_y = (y - cornice_y) % 9
            # Slight wider plinth footing near water (y >= 98)
            pad = 2 if y >= 100 else (1 if y >= 94 else 0)
            # Capital molding at spring_y
            is_cap = spring_y - 2 <= y <= spring_y + 1
            if is_cap:
                pad = 1
            for dx in range(-pad, pier_w + pad):
                x = bx + dx
                seg_w = 12
                sx = (dx + (row_i & 1) * 6) % seg_w
                if is_cap:
                    if y == spring_y - 2:
                        col = st_hi
                    elif y == spring_y + 1:
                        col = INK
                    elif dx >= pier_w - 4:
                        col = st_dark
                    else:
                        col = st_lit if y == spring_y - 1 else st_mid
                elif y == 100 or y == 94:
                    col = st_hi if dx < pier_w - 4 else st_mid
                elif row_y == 0 or (sx == 0 and 0 < dx < pier_w - 1):
                    col = st_dark if dx < pier_w - 4 else INK
                else:
                    # Horizontal volume across pier (lit left, deep shadow right)
                    if dx <= 2:
                        col = st_hi if row_y <= 3 else st_lit
                    elif dx < pier_w - 11:
                        col = st_lit if (row_y == 1 or bayer(x, y) < 0.72) else st_mid
                    elif dx < pier_w - 4:
                        col = st_mid if bayer(x, y) < 0.72 else st_dark
                    else:
                        col = st_dark
                    # Subtle damp darkening near waterline
                    if y >= 104 and bayer(x, y) < (y - 103) / 10.0:
                        col = st_dark if col != st_dark else st_vault
                c.px(x, y, col)

        # Vertical edge shadows of pier shaft
        c.vline(bx, cornice_y + 1, 93, INK)
        c.vline(bx + pier_w - 1, cornice_y + 1, 93, INK)

        # Arch spandrel & crisp radial voussoir ring
        for dx in range(open_w):
            x = open_l + dx
            dist = abs(x - cx)
            arch_y = spring_y - int(round(math.sqrt(max(0.0, rad * rad - dist * dist))))
            for y in range(cornice_y + 1, arch_y + 1):
                dy = spring_y - y
                r_cur = math.hypot(x - cx, dy)
                if r_cur <= rad + 6.5:
                    # Radial voussoir wedge stones!
                    ang = math.atan2(dy, x - cx)
                    wedge = int((ang / math.pi) * 11)
                    wedge_frac = ((ang / math.pi) * 11) - wedge
                    if y == arch_y or abs(r_cur - (rad + 6.2)) < 0.65:
                        col = INK
                    elif wedge_frac < 0.11:
                        col = st_dark
                    elif wedge == 5:  # central keystone pops slightly lighter!
                        col = st_hi if r_cur > rad + 2.5 else st_lit
                    elif x < cx:
                        col = st_hi if r_cur > rad + 4.0 else st_lit
                    else:
                        col = st_mid if r_cur > rad + 3.0 else st_dark
                else:
                    row_i = (y - cornice_y) // 8
                    row_y = (y - cornice_y) % 8
                    sx = (dx + (row_i & 1) * 6) % 12
                    if row_y == 0 or sx == 0:
                        col = st_dark
                    elif row_y == 1 and dx < open_w - 8:
                        col = st_hi if dx < open_w // 2 else st_lit
                    else:
                        col = st_lit if (dx < open_w // 2 and bayer(x, y) < 0.55) else st_mid
                c.px(x, y, col)

        # Dark crevice shadow directly under cornice
        c.hline(bx, bx + bay_w - 1, cornice_y + 1, st_dark)

    # Crisp exterior ink outline on aqueduct before water & ivy
    c.outline(INK)

    # Step 3: Hanging emerald ivy vines, moss caps & arched vine garlands
    ivy = PixelCanvas(w, h, wrap_x=True)
    for bay in range(6):
        bx = bay * bay_w
        # Moss blanket caps draping down over top parapet/cornice
        for mx in range(0, bay_w, 5):
            if bay in (0, 2, 4) and abs((mx + 2) - (pier_w + open_w // 2)) <= 10:
                continue
            if rng.random() < 0.62:
                dr = rng.randint(4, 15)
                for y in range(deck_top - 1, deck_top + dr):
                    for ddx in range(-1, 3):
                        if y > deck_top + dr - 3 and ddx in (-1, 2):
                            continue
                        col = iv_hi if y <= deck_top + 1 else (iv_lit if ddx <= 0 else (iv_mid if y < deck_top + dr - 2 else iv_dark))
                        ivy.px(bx + mx + ddx, y, col)

        # Thick ivy climbs along pier sides & bases
        for side in (0, 1):
            vx0 = bx + (2 if side == 0 else pier_w - 7)
            y_start = rng.randint(36, 56)
            y_end = rng.randint(84, 112)
            for y in range(y_start, y_end, 4):
                wob = int(round(math.sin(y * 0.25 + bay) * 2.0))
                draw_foliage_puff(ivy, vx0 + wob, y, rng.randint(2, 4), rng.randint(2, 3), iv_dark, iv_mid, iv_lit, iv_hi, rng)

        # Base moss tufts hugging pier footings
        draw_foliage_puff(ivy, bx + 4, 108, 6, 4, iv_dark, iv_mid, iv_lit, iv_hi, rng)
        draw_foliage_puff(ivy, bx + pier_w - 5, 109, 5, 4, iv_dark, iv_mid, iv_lit, None, rng)

        # Delicate hanging ivy vines inside arches (swaying tendrils)
        open_l = bx + pier_w
        for v_off in (9, 17, 39, 47):
            if bay in (0, 2, 4) and 18 <= v_off <= 38:
                continue
            if rng.random() < 0.72:
                vx = open_l + v_off
                dist = abs(vx - (open_l + open_w / 2.0 - 0.5))
                start_y = spring_y - int(round(math.sqrt(max(0.0, rad * rad - dist * dist))))
                vlen = rng.randint(12, 29)
                for step in range(vlen):
                    sway = int(round(math.sin(step * 0.32 + bay + v_off) * 1.2))
                    col = iv_lit if step % 3 == 0 else (iv_mid if step % 3 == 1 else iv_dark)
                    ivy.px(vx + sway, start_y + step, col)
                    if step % 4 == 1:
                        side_s = 1 if (step // 4) % 2 == 0 else -1
                        ivy.px(vx + sway + side_s, start_y + step, iv_hi if step < vlen // 2 else iv_lit)
    ivy.outline(INK)

    # Composite background trees -> stone aqueduct -> ivy
    out = PixelCanvas(w, h, wrap_x=True)
    out.blit_over(bg_c)
    out.blit_over(c)
    out.blit_over(ivy)

    # Step 4: Lower turquoise aqueduct canal pool (y=111..129, solid full width!)
    for y in range(canal_y, h):
        t = (y - canal_y) / max(1, h - 1 - canal_y)
        for x in range(w):
            if y == canal_y:
                col = INK
            elif y == canal_y + 1:
                col = wt_deep
            elif t < 0.45:
                col = wt_dark if bayer(x, y) < 0.65 else wt_mid
            elif t < 0.78:
                col = wt_mid if bayer(x, y) < 0.6 else wt_dark
            else:
                col = wt_dark if bayer(x, y) < 0.7 else wt_deep
            out.px(x, y, col)

    # Subtle horizontal water ripples + mossy bank boulders around piers
    for bay in range(6):
        bx = bay * bay_w
        # Pier dark reflection in canal water
        for y in range(canal_y + 1, h):
            for dx in range(-1, pier_w + 1):
                if (y + dx) % 2 == 0 or y < canal_y + 6:
                    out.px(bx + dx, y, wt_deep)
        # Waterline foam curl around pier footings
        out.hline(bx - 2, bx + pier_w + 1, canal_y + 1, wt_hi)
        # Soft sunlit turquoise ripple bars
        for ry, rx0, rx1 in [
            (canal_y + 5, bx + 28, bx + 44),
            (canal_y + 9, bx + 52, bx + 69),
            (canal_y + 13, bx + 32, bx + 58),
        ]:
            out.hline(rx0, rx1, ry, wt_hi)

    # Step 5: 3 glistening stepped turquoise waterfalls (bays 0, 2, 4 -> x=52, 212, 372)
    wf_specs = [
        (0 * bay_w + pier_w + open_w // 2, 14, [(56, 2), (84, 2)]),
        (2 * bay_w + pier_w + open_w // 2, 18, [(49, 3), (76, 2), (96, 2)]),
        (4 * bay_w + pier_w + open_w // 2, 13, [(62, 2), (89, 2)]),
    ]
    for wcx, base_ww, steps in wf_specs:
        # Carved water trough crest spilling over top aqueduct edge (y=19..26)
        hw0 = base_ww // 2
        for dx in range(-hw0 - 1, hw0 + 2):
            out.px(wcx + dx, deck_top - 4, INK)
            out.px(wcx + dx, deck_top - 3, wt_foam if abs(dx) < hw0 else wt_hi)
            out.px(wcx + dx, deck_top - 2, wt_hi if (dx % 2 == 0) else wt_foam)
            out.px(wcx + dx, deck_top - 1, wt_mid if abs(dx) == hw0 else wt_hi)

        # Main falling vertical cascade with stepped rock/foam shelves!
        cur_hw = hw0
        for y in range(deck_top, canal_y + 4):
            step_hit = False
            for sy, widen in steps:
                if y == sy:
                    cur_hw += widen // 2
                if sy <= y <= sy + 3:
                    step_hit = True
            # Dark side outline hugging waterfall stream
            out.px(wcx - cur_hw - 1, y, INK)
            out.px(wcx + cur_hw + 1, y, INK)
            for dx in range(-cur_hw, cur_hw + 1):
                x = wcx + dx
                edge = abs(dx)
                if step_hit and abs(dx) <= cur_hw:
                    if (y + dx) % 2 == 0 or edge >= cur_hw - 1:
                        col = wt_foam
                    else:
                        col = wt_hi
                else:
                    # Crisp vertical rushing pixel streaks
                    streak = ((dx * 7 + (y // 6) * 3) ^ (dx * 3)) % 11
                    if edge == cur_hw:
                        col = wt_dark
                    elif edge == cur_hw - 1:
                        col = wt_mid if (y + dx) % 4 != 0 else wt_hi
                    elif streak in (0, 1) and y % 5 != 0:
                        col = wt_foam
                    elif streak in (2, 3, 4, 5):
                        col = wt_hi
                    elif streak in (6, 7, 8):
                        col = wt_mid
                    else:
                        col = wt_dark
                out.px(x, y, col)
            # Tiny floating white spray droplets near step shelves
            if step_hit and y % 2 == 0:
                out.px(wcx - cur_hw - 3, y - 1, wt_foam)
                out.px(wcx + cur_hw + 3, y, wt_hi)

        # Billowing white/aqua splash foam mound & concentric ripples in canal pool!
        splash_y = canal_y + 3
        for r_ring, rx_m, col_r in [
            (0, cur_hw + 16, wt_mid),
            (1, cur_hw + 13, wt_hi),
            (2, cur_hw + 8, wt_foam),
        ]:
            out.ellipse(wcx, splash_y + 3, rx_m, 4 - r_ring * 0.5, col_r)
        # Re-cut dark center stripe inside outer ring for crisp ripple bands
        for ang_i in range(32):
            ang = ang_i * 2 * math.pi / 32.0
            rx = int(round(wcx + math.cos(ang) * (cur_hw + 15)))
            ry = int(round(splash_y + 4 + math.sin(ang) * 4.5))
            if canal_y + 1 < ry < h:
                out.px(rx, ry, wt_foam if abs(math.sin(ang)) > 0.35 else wt_hi)
            rx2 = int(round(wcx + math.cos(ang) * (cur_hw + 10)))
            ry2 = int(round(splash_y + 3 + math.sin(ang) * 3.0))
            if canal_y + 1 < ry2 < h:
                out.px(rx2, ry2, wt_dark)
        # Fluffy central foam puffs
        for px_off, py_off, pr in [(-5, 0, 4), (0, -2, 5), (6, 0, 4), (-9, 2, 3), (9, 2, 3)]:
            out.circle(wcx + px_off, splash_y + py_off, pr, wt_foam)
        for px_off in range(-cur_hw - 2, cur_hw + 3, 4):
            out.px(wcx + px_off, splash_y - 6 - (abs(px_off) % 3), wt_foam)

    return out.to_image()


def gen_ch2_road() -> Image.Image:
    """bg_ch2_road.png (480x72): grassy rim, cracked mossy cobblestone canal blocks, ivy & recessed teal culverts."""
    w, h = 480, 72
    c = PixelCanvas(w, h, wrap_x=True)
    rng = random.Random(20203)

    # Cobblestone ramp
    cb_hi = hx("#a8a58b")
    cb_lit = hx("#8c8971")
    cb_mid = hx("#686756")
    cb_dark = hx("#4a4a3f")
    cb_deep = hx("#33342e")

    # Grass & ivy ramp
    gr_tip = hx("#a8cf57")
    gr_lit = hx("#7aa83e")
    gr_mid = hx("#4d7828")
    gr_dark = hx("#2f4f1c")
    gr_deep = hx("#1f3615")

    # Culvert dark-teal water ramp
    cv_void = hx("#122129")
    cv_dark = hx("#1a3d4a")
    cv_mid = hx("#286b78")
    cv_hi = hx("#64c2c4")
    cv_foam = hx("#c7f7f5")
    iron = hx("#2b3338")
    iron_hi = hx("#526069")

    # Fill dark mortar background below y=5
    c.rect(0, 5, w - 1, h - 1, INK)

    # Irregular-feeling yet seamless cobblestone canal masonry rows (divisors of 480!)
    # Rows: (y0, y1, block_widths_pattern repeating evenly into 480)
    rows = [
        (6, 17, [24, 30, 26, 20, 20]),   # sum=120 -> x4 = 480
        (18, 29, [20, 24, 28, 24, 24]),  # sum=120
        (30, 41, [28, 22, 20, 26, 24]),  # sum=120
        (42, 54, [24, 26, 22, 28, 20]),  # sum=120
        (55, 65, [22, 28, 24, 20, 26]),  # sum=120
        (66, 71, [26, 22, 24, 24, 24]),  # sum=120
    ]
    for r_idx, (y0, y1, pat) in enumerate(rows):
        x_cur = (r_idx * 13) % 120
        # Tile 4 times across 480
        for rep in range(4):
            for b_idx, bw in enumerate(pat):
                bx0 = (x_cur) % w
                # Subtle per-stone warmth/value shift
                tone = (r_idx * 7 + rep * 3 + b_idx * 5) % 4
                bh = y1 - y0
                for dy in range(bh):
                    y = y0 + dy
                    for dx in range(1, bw - 1):
                        # Rounded chamfered cobblestone corners
                        if (dy == 0 or dy == bh - 1) and (dx == 1 or dx == bw - 2):
                            continue
                        x = (bx0 + dx) % w
                        if dy == 0:
                            col = cb_hi if tone != 3 else cb_lit
                        elif dy == 1:
                            col = cb_hi if (dx < bw // 2 and tone == 0) else cb_lit
                        elif dy == bh - 1:
                            col = cb_dark if tone != 2 else cb_deep
                        elif dx == 1:
                            col = cb_lit
                        elif dx == bw - 2:
                            col = cb_dark
                        else:
                            if tone == 0:
                                col = cb_lit if bayer(x, y) < 0.72 else cb_mid
                            elif tone == 1:
                                col = cb_mid if bayer(x, y) < 0.65 else cb_lit
                            elif tone == 2:
                                col = cb_mid if bayer(x, y) < 0.75 else cb_dark
                            else:
                                col = cb_dark if bayer(x, y) < 0.35 else cb_mid
                            # Subtle mossy tint speckles on occasional stones
                            if rng.random() < 0.03:
                                col = cb_dark
                            elif rng.random() < 0.02:
                                col = cb_hi
                        c.px(x, y, col)
                # Tiny pixel cracks on select stones
                if (r_idx * 11 + b_idx + rep) % 3 == 0 and bh >= 8:
                    cx0 = bx0 + rng.randint(5, max(6, bw - 7))
                    cy0 = y0 + rng.randint(2, max(3, bh - 4))
                    c.px(cx0, cy0, cb_deep)
                    c.px(cx0 + 1, cy0 + 1, cb_deep)
                    c.px(cx0 + 2, cy0 + 1, cb_dark)
                    if rng.random() < 0.5:
                        c.px(cx0 + 1, cy0 + 2, cb_dark)
                # Tiny emerald moss wedges tucked in mortar corners
                if (r_idx + b_idx * 3 + rep) % 4 == 0:
                    c.px(bx0 + 1, y0, gr_mid)
                    c.px(bx0 + 2, y0, gr_lit)
                    c.px(bx0, y0 + 1, gr_dark)
                x_cur += bw

    # 4 recessed dark-teal arched culvert drains (period=120px, centered at x=60, 180, 300, 420)
    for i in range(4):
        ccx = i * 120 + 60
        rad = 15
        spring_y = 55
        # Moulded dark-outlined stone arch voussoir ring around culvert
        for y in range(spring_y - rad - 5, h):
            for dx in range(-rad - 5, rad + 6):
                x = ccx + dx
                dy = max(0, spring_y - y)
                dist = math.hypot(dx, dy)
                if dist <= rad + 4.5 and dist >= rad - 0.5:
                    ang = math.atan2(dy, dx) if y < spring_y else (0.0 if dx > 0 else math.pi)
                    seg = int((ang / math.pi) * 9)
                    seg_f = (ang / math.pi) * 9 - seg
                    if dist >= rad + 3.6 or dist <= rad + 0.4:
                        col = INK
                    elif y < spring_y and seg_f < 0.14:
                        col = INK
                    elif y >= spring_y and (y - spring_y) % 6 == 0:
                        col = INK
                    elif dx < 0 and y < spring_y:
                        col = cb_hi if dist > rad + 2.0 else cb_lit
                    else:
                        col = cb_mid if dist > rad + 1.8 else cb_dark
                    c.px(x, y, col)
                elif dist < rad - 0.5:
                    # Deep dark culvert chamber + shimmering turquoise outflow stream at base!
                    if y < 58:
                        col = cv_void if dist < rad - 3.5 else cv_dark
                        if y == 57 and abs(dx) < rad - 4 and (dx % 3 == 0):
                            col = cv_dark
                    elif y < 63:
                        col = cv_dark if bayer(x, y) < 0.65 else cv_mid
                    else:
                        col = cv_mid if bayer(x, y) < 0.7 else cv_dark
                        if y in (64, 68) and abs(dx) < rad - 3 and (dx + y) % 5 in (0, 1):
                            col = cv_hi
                        if y == 61 and abs(dx) < 8 and dx % 2 == 0:
                            col = cv_foam
                    c.px(x, y, col)
        # Rust-proof iron drain grate bars inside culvert
        for gx in (-9, -3, 3, 9):
            top_g = spring_y - int(math.sqrt(max(0.0, (rad - 1) ** 2 - gx * gx)))
            for y in range(top_g, 62):
                c.px(ccx + gx, y, iron)
                c.px(ccx + gx + 1, y, iron_hi if y % 4 != 0 else iron)
        c.hline(ccx - rad + 2, ccx + rad - 2, 51, iron)
        c.hline(ccx - rad + 2, ccx + rad - 2, 52, INK)
        # Damp glistening moss rim peeking atop culvert keystone
        for dx in range(-4, 5):
            if abs(dx) <= 3:
                c.px(ccx + dx, spring_y - rad - 5, gr_lit if dx <= 0 else gr_mid)
                c.px(ccx + dx, spring_y - rad - 4, gr_dark)

    # Trailing emerald ivy strands cascading down cobblestone face between culverts
    for strand_x, slen in [
        (14, 24), (24, 16), (92, 28), (138, 22), (218, 30),
        (260, 19), (336, 26), (378, 20), (452, 27), (466, 15),
    ]:
        for step in range(slen):
            sx = strand_x + int(round(math.sin(step * 0.35 + strand_x) * 1.4))
            sy = 9 + step
            if sy >= h - 2:
                break
            c.px(sx - 1, sy, INK)
            c.px(sx + 1, sy, INK)
            c.px(sx, sy, gr_mid if step % 2 else gr_dark)
            if step % 3 == 1:
                side = -1 if (step // 3) % 2 == 0 else 1
                c.px(sx + side, sy, gr_lit)
                c.px(sx + side, sy - 1, gr_tip if step < slen // 2 else gr_lit)
                c.px(sx + side * 2, sy, INK)
                c.px(sx + side, sy + 1, INK)

    # Crisp sunlit top grassy rim (y=0..10, solid full row starting y=5!)
    draw_grass_rim(
        c,
        y_solid=5,
        rng=rng,
        c_tip=gr_tip,
        c_lit=gr_lit,
        c_mid=gr_mid,
        c_dark=gr_dark,
        c_deep=gr_deep,
        flower_cols=[hx("#fff5d6"), hx("#ffe07d"), hx("#c7f7f5")],
        overhang_max=6,
    )

    return c.to_image()


# =============================================================================
# CHAPTER 3 — SUNSET HARBOR
# =============================================================================


def gen_ch3_far() -> Image.Image:
    """bg_ch3_far.png (480x150): violet-umber headland, striped lighthouse w/ Bayer golden light cone, clipper ships & teal ocean."""
    w, h = 480, 150
    c = PixelCanvas(w, h, wrap_x=True)
    rng = random.Random(30301)

    # Headland warm violet-umber palette
    hd_rim = hx("#a86e68")
    hd_lit = hx("#7c505a")
    hd_mid = hx("#58394a")
    hd_dark = hx("#3b2536")
    hd_scrub = hx("#5e5a48")
    hd_scrub_hi = hx("#827a5b")

    # Lighthouse striped stone palette
    lh_cream_hi = hx("#ffebd1")
    lh_cream = hx("#e8c8ab")
    lh_cream_sh = hx("#ab867a")
    lh_red_hi = hx("#e07c63")
    lh_red = hx("#c25b4e")
    lh_red_sh = hx("#803a3e")
    lh_roof = hx("#3b2c3d")
    lh_roof_hi = hx("#69526b")
    lh_glow = hx("#fff9d6")
    lh_gold = hx("#ffd670")
    lh_beam_a = hx("#fff3c2")
    lh_beam_b = hx("#ffd278")

    # Distant sailing ship silhouette palette
    sh_body = hx("#4d3448")
    sh_sail = hx("#69485b")
    sh_rim = hx("#f7be83")

    # Ocean teal + sunset shimmer palette
    oc_hor = hx("#2f828a")
    oc_mid = hx("#216370")
    oc_dark = hx("#174957")
    oc_deep = hx("#123845")
    oc_hi = hx("#64bdc2")
    oc_sun_hi = hx("#ffefc2")
    oc_sun_mid = hx("#f5bd7a")

    horizon_y = 108

    # 1. Soft golden lighthouse light cone (STRICT BINARY ALPHA via ordered 4x4 Bayer dithering!)
    lh_cx = 376
    lh_lamp_y = 33
    for side in (-1, 1):
        for dist in range(5, 106):
            x = lh_cx + side * dist
            half_spread = 2.8 + dist * 0.145
            strength = max(0.0, 1.0 - (dist / 106.0) ** 1.15)
            for dy in range(-int(half_spread) - 1, int(half_spread) + 2):
                y = lh_lamp_y + dy
                if y < 0 or y >= horizon_y:
                    continue
                v_fall = max(0.0, 1.0 - (abs(dy) / half_spread) ** 1.6)
                prob = strength * v_fall * 0.78
                if bayer(x % w, y) < prob:
                    col = lh_beam_a if dist < 44 and abs(dy) < half_spread * 0.55 else lh_beam_b
                    c.px(x, y, col)

    # 2. Small distant sea-stack / far west headland (x=14..108)
    for x in range(14, 110):
        t = (x - 14) / 96.0
        bump = math.sin(t * math.pi)
        ry = int(round(horizon_y - bump * 24 - 4 * math.sin(t * math.pi * 3.0)))
        for y in range(ry, horizon_y + 1):
            if y <= ry + 1 and t > 0.35:
                col = hd_rim
            elif (x - y) % 13 < 4 and y < ry + 10:
                col = hd_lit
            else:
                col = hd_mid if t > 0.42 else hd_dark
            c.px(x, y, col)
    # Sea-stack islet
    c.poly([(114, horizon_y), (118, 97), (124, 95), (128, 101), (131, horizon_y)], hd_mid)
    c.line(124, 95, 128, 101, hd_rim)

    # 3. Main rocky lighthouse headland (x=296..454)
    for x in range(296, 456):
        t = (x - 296) / 160.0
        crest = math.sin(t * math.pi) ** 0.85
        # Flatten top plateau around lighthouse x=368 (t=0.45)
        plateau = min(1.0, crest * 1.18)
        crag = 3.2 * math.sin(t * math.pi * 5.0) + 1.8 * math.cos(t * math.pi * 9.0)
        ry = int(round(horizon_y - plateau * 23 - (crag if abs(x - lh_cx) > 18 else 0)))
        for y in range(ry, horizon_y + 1):
            depth = y - ry
            if depth <= 2:
                col = hd_scrub_hi if (x < lh_cx + 10) else hd_scrub
            elif depth == 3 and x < lh_cx + 16:
                col = hd_rim
            else:
                # Faceted sunset cliff faces (lit from left/sun around x=270!)
                facet = math.sin((x - 296) * 0.14 + depth * 0.18)
                if facet > 0.38 and x < lh_cx + 38:
                    col = hd_lit
                elif facet > -0.25:
                    col = hd_mid
                else:
                    col = hd_dark
            c.px(x, y, col)

    # 4. Striped stone lighthouse at x=376 (base y=86, peak y=18)
    lh_base = 86
    lh_gal = 38
    for y in range(lh_gal, lh_base + 1):
        t = (y - lh_gal) / max(1, lh_base - lh_gal)
        hw = int(round(4.6 + t * 4.6))
        stripe = ((y - lh_gal) // 8) % 2  # 0=cream, 1=coral-red
        for dx in range(-hw, hw + 1):
            if stripe == 0:
                if dx <= -hw + 1:
                    col = lh_cream_hi
                elif dx <= 1:
                    col = lh_cream
                else:
                    col = lh_cream_sh
            else:
                if dx <= -hw + 1:
                    col = lh_red_hi
                elif dx <= 1:
                    col = lh_red
                else:
                    col = lh_red_sh
            if y == lh_base:
                col = hd_dark
            c.px(lh_cx + dx, y, col)
    # Tiny lit stair slit windows & base door
    for wy in (50, 62, 74):
        c.rect(lh_cx - 1, wy, lh_cx, wy + 2, lh_gold)
    c.rect(lh_cx - 2, lh_base - 5, lh_cx + 1, lh_base - 1, hd_dark)
    # Gallery balcony ring & railing
    c.rect(lh_cx - 7, lh_gal - 1, lh_cx + 7, lh_gal + 1, lh_roof)
    c.hline(lh_cx - 7, lh_cx + 7, lh_gal - 1, lh_roof_hi)
    for rx in range(-7, 8, 2):
        c.vline(lh_cx + rx, lh_gal - 4, lh_gal - 2, lh_roof)
    c.hline(lh_cx - 7, lh_cx + 7, lh_gal - 4, lh_roof_hi)
    # Glowing golden lantern glass room (y=30..36)
    c.rect(lh_cx - 4, 30, lh_cx + 4, 36, lh_gold)
    c.rect(lh_cx - 2, 31, lh_cx + 2, 35, lh_glow)
    c.vline(lh_cx - 4, 30, 36, lh_roof)
    c.vline(lh_cx + 4, 30, 36, lh_roof)
    c.vline(lh_cx, 30, 36, lh_gold)
    # Conical lantern dome & finial spire (y=18..29)
    for y in range(23, 30):
        hw = int(round((y - 23) * 0.92)) + 1
        c.hline(lh_cx - hw, lh_cx + hw, y, lh_roof)
        c.px(lh_cx - hw, y, lh_gold)
        if hw >= 2:
            c.px(lh_cx - hw + 1, y, lh_roof_hi)
    c.vline(lh_cx, 18, 22, lh_roof)
    c.px(lh_cx, 19, lh_gold)
    # Tiny keeper cottage tucked beside lighthouse
    c.rect(lh_cx + 9, 77, lh_cx + 21, 86, hd_mid)
    c.rect(lh_cx + 9, 77, lh_cx + 13, 86, lh_cream_sh)
    c.poly([(lh_cx + 8, 77), (lh_cx + 15, 72), (lh_cx + 22, 77)], lh_red_sh)
    c.rect(lh_cx + 13, 80, lh_cx + 15, 82, lh_gold)

    # 5. Distant sailing clipper ship silhouettes on horizon
    def draw_clipper(scx: int, scale: float) -> None:
        hy = horizon_y
        hl = int(round(24 * scale))
        hh = max(4, int(round(7 * scale)))
        # Hull + high stern + bowsprit
        c.poly(
            [
                (scx - hl, hy - hh - 2),
                (scx - hl + 4, hy),
                (scx + hl - 3, hy),
                (scx + hl + 2, hy - hh),
                (scx + hl - 5, hy - hh + 2),
                (scx - hl + 7, hy - hh + 1),
            ],
            sh_body,
        )
        c.line(scx + hl, hy - hh, scx + hl + int(12 * scale), hy - hh - int(7 * scale), sh_body)
        # Masts & billowing square sails catching sunset rim on right side
        mast_specs = [
            (-int(11 * scale), int(32 * scale)),
            (0, int(40 * scale)),
            (int(11 * scale), int(29 * scale)),
        ]
        for mx_off, mh in mast_specs:
            mx = scx + mx_off
            c.vline(mx, hy - hh - mh, hy - hh, sh_body)
            # Flag pennant at top
            c.hline(mx, mx + max(2, int(4 * scale)), hy - hh - mh, sh_rim)
            # 3 tiers of billowing sails
            for t_i, (sy_f, sh_f, sw_f) in enumerate([(0.22, 0.24, 9.5), (0.50, 0.22, 7.8), (0.76, 0.16, 5.5)]):
                sy0 = hy - hh - int(mh * (sy_f + sh_f))
                sy1 = hy - hh - int(mh * sy_f)
                sw = max(2, int(round(sw_f * scale)))
                for y in range(sy0, sy1 + 1):
                    mid_t = math.sin(((y - sy0) / max(1, sy1 - sy0)) * math.pi)
                    bulge = int(round(mid_t * 2.5 * scale))
                    c.hline(mx - sw // 2 + bulge, mx + sw // 2 + bulge, y, sh_sail)
                    c.px(mx + sw // 2 + bulge, y, sh_rim)
                    if t_i == 0:
                        c.px(mx - sw // 2 + bulge, y, sh_body)
        # Diagonal jib staysails at bow
        fore_x = scx + int(11 * scale)
        c.line(fore_x, hy - hh - int(25 * scale), scx + hl + int(10 * scale), hy - hh - int(6 * scale), sh_body)
        c.poly(
            [
                (fore_x + 2, hy - hh - int(21 * scale)),
                (scx + hl + int(6 * scale), hy - hh - int(5 * scale)),
                (fore_x + 2, hy - hh - int(5 * scale)),
            ],
            sh_sail,
        )

    draw_clipper(146, 0.92)
    draw_clipper(292, 0.72)

    # 6. Tiny distant atmospheric silhouette gulls
    for gx, gy in [(216, 46), (226, 40), (235, 49), (308, 36), (320, 42), (432, 48)]:
        c.px(gx - 2, gy - 1, sh_body)
        c.px(gx - 1, gy, sh_body)
        c.px(gx, gy + 1, sh_body)
        c.px(gx + 1, gy, sh_body)
        c.px(gx + 2, gy - 1, sh_body)

    # 7. Shimmering teal ocean horizon strip (y=108..149, solid full width!)
    sun_x = 290
    for y in range(horizon_y, h):
        t = (y - horizon_y) / max(1, h - 1 - horizon_y)
        for x in range(w):
            if y == horizon_y:
                col = oc_hi if abs(x - sun_x) > 55 else oc_sun_mid
            elif t < 0.30:
                col = oc_hor if bayer(x, y) < 0.65 else oc_mid
            elif t < 0.65:
                col = oc_mid if bayer(x, y) < 0.65 else oc_dark
            else:
                col = oc_dark if bayer(x, y) < 0.65 else oc_deep
            c.px(x, y, col)

    # Horizontal ocean wave glints + warm sunset reflection path near sun_x
    for y in range(horizon_y + 2, h, 2):
        depth_t = (y - horizon_y) / max(1, h - horizon_y)
        glint_w = int(28 + depth_t * 44)
        for x in range(sun_x - glint_w, sun_x + glint_w + 1):
            wave = math.sin(x * 0.24 + y * 1.7)
            center_f = 1.0 - abs(x - sun_x) / max(1, glint_w)
            if wave > 0.35 - center_f * 0.65:
                c.px(x, y, oc_sun_hi if center_f > 0.45 and wave > 0.25 else oc_sun_mid)
        # Cool teal sparkles across whole seamless horizon
        for i in range(10):
            wx = (i * 48 + (y * 17) + rng.randint(0, 12)) % w
            wl = rng.randint(4, 11)
            if abs(wx - sun_x) > glint_w - 6:
                c.hline(wx, wx + wl, y, oc_hi)

    # Subtle dark reflection under main headland
    for y in range(horizon_y + 1, horizon_y + 12):
        span = int(68 * (1.0 - (y - horizon_y) / 13.0))
        for dx in range(-span, span + 1):
            if (dx + y) % 2 == 0:
                c.px(374 + dx, y, oc_deep)

    return c.to_image()


def gen_ch3_mid() -> Image.Image:
    """bg_ch3_mid.png (480x130): dockside boathouses, glowing amber windows, tall-ship masts, rigging, pennants & crane."""
    w, h = 480, 130
    c = PixelCanvas(w, h, wrap_x=True)
    rng = random.Random(30302)

    # Roof palettes (teal shingle + warm terracotta)
    tl_hi = hx("#5cb3b5")
    tl_lit = hx("#3f8e94")
    tl_mid = hx("#2b6973")
    tl_dark = hx("#1c4852")

    tc_hi = hx("#e38262")
    tc_lit = hx("#c96045")
    tc_mid = hx("#9c4230")
    tc_dark = hx("#692921")

    # Wood & plaster palettes
    wd_hi = hx("#b0784d")
    wd_lit = hx("#8f5d3b")
    wd_mid = hx("#6b422a")
    wd_dark = hx("#472a1c")
    wd_deep = hx("#2e1b14")

    pl_hi = hx("#e8d6bc")
    pl_mid = hx("#c7b195")
    pl_dark = hx("#947e67")

    # Glowing amber windows, sail, pennant, water
    wn_core = hx("#fff6c4")
    wn_gold = hx("#ffd166")
    wn_amb = hx("#e89338")
    sail_hi = hx("#f7e8d0")
    sail_mid = hx("#d4bea0")
    sail_sh = hx("#9c856b")
    pen_lit = hx("#e64c45")
    pen_mid = hx("#c43330")
    pen_dark = hx("#821d20")
    oc_mid = hx("#1e5a69")
    oc_dark = hx("#15404d")
    oc_hi = hx("#4fa1ab")
    oc_glint = hx("#f2bd7e")
    smoke_col = hx("#e8d0c4")
    smoke_sh = hx("#c4a39e")
    smoke_anchors: List[Tuple[int, int]] = []

    quay_y = 104

    def draw_amber_window(wx: int, wy: int, ww: int, wh: int, lit: bool = True) -> None:
        c.rect(wx - 1, wy - 1, wx + ww, wy + wh, INK)
        if lit:
            c.rect(wx, wy, wx + ww - 1, wy + wh - 1, wn_amb)
            c.rect(wx + 1, wy + 1, wx + ww - 2, wy + wh - 2, wn_gold)
            c.rect(wx + 1, wy + 1, wx + max(1, ww // 2 - 1), wy + max(1, wh // 2 - 1), wn_core)
        else:
            c.rect(wx, wy, wx + ww - 1, wy + wh - 1, wd_deep)
        # Mullion crossbars
        if ww >= 5:
            c.vline(wx + ww // 2, wy, wy + wh - 1, INK)
        if wh >= 5:
            c.hline(wx, wx + ww - 1, wy + wh // 2, INK)
        c.hline(wx - 1, wx + ww, wy + wh + 1, wd_hi)

    def draw_boathouse(
        x0: int,
        bw: int,
        eave_y: int,
        peak_y: int,
        roof_type: str,
        wall_type: str,
        chimney: bool = False,
        boat_arch: bool = False,
        hoist: bool = False,
    ) -> None:
        r_hi, r_lit, r_mid, r_dark = (
            (tl_hi, tl_lit, tl_mid, tl_dark) if roof_type == "teal" else (tc_hi, tc_lit, tc_mid, tc_dark)
        )
        cx = x0 + bw // 2
        if chimney:
            chx = x0 + bw - 14
            c.rect(chx, peak_y - 6, chx + 6, eave_y - 2, pl_dark)
            c.rect(chx, peak_y - 6, chx + 2, eave_y - 2, pl_mid)
            c.rect(chx - 1, peak_y - 7, chx + 7, peak_y - 5, wd_dark)
            # Queue delicate chimney smoke puff to draw AFTER c.outline(INK)!
            smoke_anchors.append((chx + 3, peak_y - 9))

        # Front wall + triangular gable
        for y in range(peak_y, quay_y + 1):
            if y < eave_y:
                t = (y - peak_y) / max(1, eave_y - peak_y)
                hw = int(round(t * (bw / 2.0)))
                xl, xr = cx - hw, cx + hw
            else:
                xl, xr = x0, x0 + bw - 1
            for x in range(xl, xr + 1):
                if wall_type == "wood":
                    plank = (x - x0) % 5
                    if plank == 0:
                        col = wd_dark
                    elif x - x0 < bw * 0.35:
                        col = wd_lit if plank != 1 else wd_hi
                    elif x - x0 < bw * 0.72:
                        col = wd_mid if plank != 1 else wd_lit
                    else:
                        col = wd_dark if plank == 4 else wd_mid
                else:
                    if x - x0 < bw * 0.45:
                        col = pl_hi if bayer(x, y) < 0.75 else pl_mid
                    elif x - x0 < bw * 0.80:
                        col = pl_mid
                    else:
                        col = pl_dark
                if y == eave_y or y == eave_y + 1:
                    col = wd_dark
                c.px(x, y, col)

        # Timber corner posts & crossbeam framing
        c.rect(x0, eave_y, x0 + 2, quay_y, wd_dark)
        c.rect(x0 + bw - 3, eave_y, x0 + bw - 1, quay_y, wd_deep)
        c.hline(x0, x0 + bw - 1, eave_y + 1, wd_dark)
        mid_beam = (eave_y + quay_y) // 2
        c.hline(x0, x0 + bw - 1, mid_beam, wd_dark)
        c.hline(x0, x0 + bw - 1, mid_beam - 1, wd_hi if wall_type == "wood" else wd_mid)

        # Pitched shingled gable roof (overhanging thick bargeboards)
        for y in range(peak_y - 2, eave_y + 3):
            t = max(0.0, (y - (peak_y - 2)) / max(1, eave_y - peak_y + 2))
            hw = int(round(t * (bw / 2.0 + 4)))
            # Side-facing thick roof plane depth strip
            for dx in range(-hw, hw + 1):
                edge = hw - abs(dx)
                if edge <= 4:
                    row_s = (y - peak_y) % 4
                    shingle = ((dx + (y // 4) * 3) % 5) == 0
                    if edge == 0:
                        col = INK
                    elif dx < 0:
                        col = r_hi if row_s == 0 else (r_lit if not shingle else r_mid)
                    else:
                        col = r_mid if row_s == 0 else (r_dark if shingle else r_mid)
                    c.px(cx + dx, y, col)
                elif edge == 5:
                    c.px(cx + dx, y, INK)

        # Gable attic window / hoist loft door
        if hoist:
            c.rect(cx - 5, eave_y - 12, cx + 5, eave_y - 1, wd_deep)
            c.rect(cx - 4, eave_y - 11, cx + 4, eave_y - 2, wd_dark)
            # Projecting hoist beam + rope
            c.rect(cx - 1, peak_y + 4, cx + 12, peak_y + 6, wd_hi)
            c.hline(cx - 1, cx + 12, peak_y + 7, INK)
            c.vline(cx + 10, peak_y + 7, eave_y + 6, INK)
            c.rect(cx + 8, eave_y + 6, cx + 12, eave_y + 10, wd_lit)
        else:
            draw_amber_window(cx - 3, max(peak_y + 8, eave_y - 12), 6, 7, lit=True)

        # Lower floor windows & door / boat slip arch
        if boat_arch:
            aw = 11
            for y in range(quay_y - 19, quay_y + 1):
                for dx in range(-aw, aw + 1):
                    if y < quay_y - 9:
                        if dx * dx + (y - (quay_y - 9)) ** 2 > aw * aw:
                            continue
                    c.px(cx + dx, y, oc_dark if y >= quay_y - 4 else wd_deep)
            c.px(cx - aw - 3, quay_y - 14, wn_gold)
            c.px(cx - aw - 3, quay_y - 13, wn_core)
            draw_amber_window(x0 + 6, eave_y + 5, 6, 7, True)
            draw_amber_window(x0 + bw - 12, eave_y + 5, 6, 7, True)
        else:
            draw_amber_window(x0 + 6, eave_y + 6, 7, 7, True)
            draw_amber_window(x0 + bw - 13, eave_y + 6, 7, 7, True)
            if bw >= 52:
                draw_amber_window(cx - 3, eave_y + 6, 7, 7, (x0 % 3) != 0)
            # Cozy timber plank door
            c.rect(cx - 5, quay_y - 15, cx + 4, quay_y, wd_dark)
            c.rect(cx - 4, quay_y - 14, cx + 3, quay_y, wd_mid)
            c.px(cx + 2, quay_y - 7, wn_gold)
            draw_amber_window(x0 + 7, quay_y - 14, 6, 6, True)
            if bw >= 50:
                draw_amber_window(x0 + bw - 13, quay_y - 14, 6, 6, True)

    def draw_side_roof_shed(x0: int, sw: int, eave_y: int, ridge_y: int, roof_type: str) -> None:
        """Horizontal pitched shingled boathouse roof facing viewer for silhouette variety."""
        r_hi, r_lit, r_mid, r_dark = (
            (tl_hi, tl_lit, tl_mid, tl_dark) if roof_type == "teal" else (tc_hi, tc_lit, tc_mid, tc_dark)
        )
        # Wall
        c.rect(x0, eave_y, x0 + sw - 1, quay_y, wd_mid)
        for x in range(x0, x0 + sw, 5):
            c.vline(x, eave_y, quay_y, wd_dark)
            c.vline(x + 1, eave_y, quay_y, wd_lit)
        # Trapezoid shingled roof plane
        for y in range(ridge_y, eave_y + 1):
            t = (y - ridge_y) / max(1, eave_y - ridge_y)
            ins = int(round((1.0 - t) * 7))
            row_s = (y - ridge_y) % 4
            for x in range(x0 - 2 + ins, x0 + sw + 2 - ins):
                sh = ((x + (y // 4) * 3) % 6) == 0
                if y == ridge_y:
                    col = r_hi
                elif y == eave_y:
                    col = INK
                elif row_s == 0:
                    col = r_dark
                elif row_s == 1:
                    col = r_hi if t < 0.45 else r_lit
                else:
                    col = r_mid if sh or t > 0.65 else r_lit
                c.px(x, y, col)
        draw_amber_window(x0 + 7, eave_y + 6, 7, 7, True)
        draw_amber_window(x0 + sw - 14, eave_y + 6, 7, 7, True)

    def draw_tall_ship(scx: int, hull_w: int, masts: Sequence[Tuple[int, int]], bow_dir: int = 1) -> None:
        """Detailed moored wooden tall ship with masts, crossed yards, furled sails, diagonal rigging & red pennants."""
        deck_y = quay_y - 10
        hh = hull_w // 2
        # Diagonal pixel rigging ropes (drawn behind masts/yards so crisp)
        for mx_off, mh in masts:
            mx = scx + mx_off
            top_y = deck_y - mh
            # Shrouds spreading down to hull gunwales
            for sh_off in (-11, -6, 6, 11):
                c.line(mx, top_y + 8, mx + sh_off, deck_y, INK)
            # Horizontal ratline ladder rungs on shrouds
            for ry in range(top_y + 14, deck_y - 2, 5):
                frac = (ry - (top_y + 8)) / max(1, deck_y - (top_y + 8))
                span = int(round(10 * frac))
                if span >= 2:
                    c.hline(mx - span, mx - max(1, span // 2), ry, wd_dark)
                    c.hline(mx + max(1, span // 2), mx + span, ry, wd_dark)
        # Forestay & inter-mast stay ropes
        if len(masts) >= 2:
            m0x, m0h = scx + masts[0][0], masts[0][1]
            m1x, m1h = scx + masts[1][0], masts[1][1]
            c.line(m0x, deck_y - m0h + 6, m1x, deck_y - m1h + 18, INK)
            c.line(m0x, deck_y - m0h + 22, m1x, deck_y - m1h + 6, INK)
        lead_x, lead_h = scx + masts[-1][0], masts[-1][1]
        bow_tip_x = scx + bow_dir * (hh + 18)
        bow_tip_y = deck_y - 14
        c.line(lead_x, deck_y - lead_h + 6, bow_tip_x, bow_tip_y, INK)
        c.line(lead_x, deck_y - lead_h + 22, bow_tip_x - bow_dir * 6, bow_tip_y + 4, INK)
        # Bowsprit spar
        c.line(scx + bow_dir * (hh - 3), deck_y - 1, bow_tip_x, bow_tip_y, wd_lit, thick=2)
        c.line(scx + bow_dir * (hh - 3), deck_y + 1, bow_tip_x, bow_tip_y + 1, INK)

        # Masts, crow's nest, crossed yards, furled canvas sails & red pennants
        for mx_off, mh in masts:
            mx = scx + mx_off
            top_y = deck_y - mh
            c.rect(mx - 1, top_y, mx + 1, deck_y, wd_mid)
            c.vline(mx - 1, top_y, deck_y, wd_hi)
            c.vline(mx + 1, top_y, deck_y, wd_dark)
            # Crow's nest
            cn_y = top_y + mh // 3
            c.rect(mx - 4, cn_y - 2, mx + 4, cn_y + 1, wd_dark)
            c.hline(mx - 4, mx + 4, cn_y - 2, wd_hi)
            # Crossed timber yards + puffy furled cream sails
            for yf, yw in [(0.22, 11), (0.48, 16), (0.72, 19)]:
                yy = top_y + int(mh * yf)
                c.rect(mx - yw, yy, mx + yw, yy + 1, wd_dark)
                c.hline(mx - yw, mx + yw, yy, wd_hi)
                # Furled scalloped sail bundle tied underneath yard
                for dx in range(-yw + 2, yw - 1):
                    scallop = 2 + (1 if abs(dx % 6 - 3) <= 1 else 0)
                    for dy in range(1, scallop + 1):
                        scol = sail_hi if dy == 1 else (sail_mid if dy < scallop else sail_sh)
                        c.px(mx + dx, yy + dy, scol)
                    if dx % 6 == 0:
                        c.vline(mx + dx, yy, yy + scallop, wd_dark)
            # Fluttering red triangular pennant at masthead!
            for px_i in range(14):
                wave = int(round(math.sin(px_i * 0.55) * 1.3))
                ph = max(0, int(round((1.0 - px_i / 14.0) * 3.5)))
                for py_i in range(-ph, ph + 1):
                    pcol = pen_lit if py_i < 0 else (pen_mid if py_i == 0 else pen_dark)
                    c.px(mx + 1 + px_i, top_y + 1 + wave + py_i, pcol)

        # Curved planked wooden hull sitting in harbor water
        hull_pts = [
            (scx - hh - 4, deck_y - 4),
            (scx - hh + 6, quay_y + 6),
            (scx + hh - 6, quay_y + 6),
            (scx + hh + 5, deck_y - 2),
            (scx + hh - 6, deck_y + 1),
            (scx - hh + 10, deck_y + 1),
        ]
        c.poly(hull_pts, wd_mid)
        # Plank stripes + warm highlight top gunwale
        for y in range(deck_y - 2, quay_y + 6):
            for x in range(scx - hh - 3, scx + hh + 5):
                if c.is_solid(x, y):
                    if (y - deck_y) % 4 == 0:
                        c.px(x, y, wd_dark)
                    elif y < deck_y + 3:
                        c.px(x, y, wd_hi if x < scx + 4 else wd_lit)
                    elif y > quay_y + 1:
                        c.px(x, y, wd_deep)
        # Stern brass lantern & tiny glowing cabin portholes
        for px_o in (-hh + 11, -hh + 18, 0, 10):
            if abs(px_o) < hh - 4:
                c.rect(scx + px_o, deck_y + 4, scx + px_o + 2, deck_y + 6, wn_gold)
                c.px(scx + px_o, deck_y + 4, wn_core)

    # 1. Draw moored tall ships first (open sky right behind their masts!)
    draw_tall_ship(176, 56, [(-11, 78), (10, 68)], bow_dir=1)
    draw_tall_ship(314, 44, [(0, 74)], bow_dir=-1)

    # 2. Harbor wooden cargo crane at x=352..392
    cr_x = 368
    c.rect(cr_x - 7, 94, cr_x + 7, quay_y, wd_dark)
    c.rect(cr_x - 3, 52, cr_x + 3, 96, wd_mid)
    c.vline(cr_x - 3, 52, 96, wd_hi)
    c.vline(cr_x + 3, 52, 96, wd_dark)
    c.line(cr_x - 10, quay_y, cr_x - 2, 70, wd_lit, thick=2)
    c.line(cr_x + 10, quay_y, cr_x + 2, 70, wd_dark, thick=2)
    # Angled jib boom reaching left toward schooner
    c.line(cr_x + 4, 62, cr_x - 26, 36, wd_mid, thick=3)
    c.line(cr_x + 4, 60, cr_x - 26, 34, wd_hi, thick=1)
    c.line(cr_x, 52, cr_x - 24, 36, INK)
    # Hanging pulley cable + wooden fish crate
    c.vline(cr_x - 25, 37, 70, INK)
    c.rect(cr_x - 27, 68, cr_x - 23, 70, wd_dark)
    c.rect(cr_x - 31, 71, cr_x - 19, 80, wd_lit)
    c.rect(cr_x - 30, 72, cr_x - 20, 79, wd_mid)
    c.line(cr_x - 30, 72, cr_x - 20, 79, wd_hi)
    c.hline(cr_x - 31, cr_x - 19, 71, wd_hi)

    # 3. Timber dockside boathouses (teal-shingle & terracotta roofs, glowing amber windows)
    draw_side_roof_shed(4, 36, 78, 60, "teal")
    draw_boathouse(32, 52, 66, 38, "teal", "wood", chimney=True)
    draw_boathouse(84, 46, 72, 48, "terracotta", "plaster", chimney=True)
    draw_boathouse(222, 60, 58, 30, "teal", "wood", hoist=True)
    draw_side_roof_shed(390, 32, 76, 58, "terracotta")
    draw_boathouse(416, 56, 68, 42, "terracotta", "wood", boat_arch=True)

    # Cozy stacked harbor barrels & glowing dock lanterns
    for bx in (26, 134, 214, 286, 354, 408, 473):
        c.rect(bx, quay_y - 7, bx + 5, quay_y, wd_mid)
        c.vline(bx + 1, quay_y - 7, quay_y, wd_hi)
        c.hline(bx, bx + 5, quay_y - 5, wd_deep)
        c.hline(bx, bx + 5, quay_y - 2, wd_deep)

    # Apply seamless #1c1420 crisp outline around all boathouses, ships, masts & crane!
    c.outline(INK)

    # Soft Bayer-dithered chimney smoke wisps (added AFTER outline so zero dark halo!)
    for scx, sby in smoke_anchors:
        for step in range(18):
            sy = sby - step
            sx = scx + int(round(math.sin(step * 0.42) * 2.5 + step * 0.55))
            sr = 1.4 + step * 0.16
            fade = max(0.15, 1.0 - step / 20.0)
            for dy in range(-int(sr) - 1, int(sr) + 2):
                for dx in range(-int(sr) - 1, int(sr) + 2):
                    d = math.hypot(dx, dy)
                    if d <= sr and bayer((sx + dx) % w, sy + dy) < fade * (1.0 - 0.5 * d / sr) * 0.72:
                        c.px_if_empty(sx + dx, sy + dy, smoke_col if dy <= 0 else smoke_sh)

    # 4. Distant harbor quay apron + shimmering mid-ground harbor water (y=104..129, solid full width!)
    for y in range(quay_y, h):
        for x in range(w):
            # Wooden dock quay sections under boathouses; open water in harbor berths
            in_dock = (x < 142) or (212 <= x <= 292) or (346 <= x <= 479)
            if in_dock and y <= quay_y + 7:
                if y == quay_y:
                    col = INK
                elif y == quay_y + 1:
                    col = wd_hi
                elif y <= quay_y + 4:
                    col = wd_lit if (x % 8) != 0 else wd_dark
                elif y == quay_y + 7:
                    col = INK
                else:
                    col = wd_dark
            else:
                if y == quay_y:
                    col = oc_dark
                elif y < quay_y + 8 and in_dock:
                    col = oc_dark
                else:
                    col = oc_mid if bayer(x, y) < 0.62 else oc_dark
                    if (y in (114, 119, 125)) and ((x + y * 9) % 23 < 6):
                        col = oc_hi
                    if (y in (116, 122)) and ((x * 3 + y * 7) % 41 < 5):
                        col = oc_glint
            c.px(x, y, col)

    # Quay pilings descending into mid-ground water
    for px in range(6, w, 24):
        if (px < 142) or (212 <= px <= 292) or (346 <= px <= 478):
            c.rect(px, quay_y + 7, px + 3, h - 1, wd_dark)
            c.vline(px, quay_y + 7, h - 1, INK)
            c.vline(px + 3, quay_y + 7, h - 1, INK)
            c.vline(px + 1, quay_y + 7, quay_y + 15, wd_mid)

    # Glowing amber dock lamp posts + water reflection shimmer
    for lx in (138, 218, 288, 352, 412):
        c.vline(lx, quay_y - 16, quay_y, INK)
        c.vline(lx + 1, quay_y - 16, quay_y, wd_dark)
        c.rect(lx - 1, quay_y - 19, lx + 2, quay_y - 16, INK)
        c.rect(lx, quay_y - 18, lx + 1, quay_y - 17, wn_core)
        for ry in range(quay_y + 10, h, 3):
            c.hline(lx - 1, lx + 2, ry, wn_gold if ry < quay_y + 18 else wn_amb)

    return c.to_image()


def gen_ch3_road() -> Image.Image:
    """bg_ch3_road.png (480x72): weathered sunset cedar pier deck, nails, rope bollards & pilings over deep harbor teal water."""
    w, h = 480, 72
    c = PixelCanvas(w, h, wrap_x=True)
    rng = random.Random(30303)

    # Weathered sunset cedar / driftwood plank palette
    wd_top_hi = hx("#c28959")
    wd_hi = hx("#9e673f")
    wd_mid = hx("#7d4c2d")
    wd_dark = hx("#57331e")
    wd_deep = hx("#381f14")
    wd_wet = hx("#261918")
    nail = hx("#241820")

    # Hemp rope palette
    rp_hi = hx("#e8cb99")
    rp_mid = hx("#bd9862")
    rp_dark = hx("#7d5d36")

    # Deep harbor teal water + sunset glints
    wt_deep = hx("#102f3b")
    wt_dark = hx("#16404f")
    wt_mid = hx("#1d5263")
    wt_lit = hx("#2b7182")
    wt_foam = hx("#9ee0de")
    wt_gold = hx("#f0b878")
    wt_gold_hi = hx("#ffe3a8")

    # Barnacle flecks
    brn = hx("#a8a290")

    # 1. Deep harbor teal water background under pier (y=26..71)
    for y in range(26, h):
        t = (y - 26) / max(1, h - 27)
        for x in range(w):
            if y < 33:
                # Deep under-pier shadow band
                col = wt_deep if bayer(x, y) < 0.85 else wt_dark
            elif y < 41:
                col = wt_dark if bayer(x, y) < 0.72 else wt_deep
            elif t < 0.65:
                col = wt_mid if bayer(x, y) < 0.7 else wt_dark
            else:
                col = wt_mid if bayer(x, y) < 0.65 else wt_lit
            c.px(x, y, col)

    # Shimmering horizontal wave glints across harbor teal water
    for wy, step, glen, col in [
        (39, 32, 7, wt_lit),
        (44, 40, 10, wt_lit),
        (48, 60, 8, wt_gold),
        (52, 30, 11, wt_lit),
        (56, 80, 12, wt_gold_hi),
        (60, 32, 9, wt_lit),
        (63, 48, 10, wt_gold),
        (67, 24, 12, wt_lit),
        (69, 60, 9, wt_gold),
    ]:
        for i in range(w // step):
            gx = (i * step + wy * 7) % w
            c.hline(gx, gx + glen, wy, col)

    # 2. Heavy vertical pier support pilings & diagonal X cross-braces (6 bays x 80px = 480px)
    bay_w = 80
    for bay in range(6):
        px0 = bay * bay_w + 10
        nx0 = (bay + 1) * bay_w + 10
        # Recessed background cross-bracing beams
        c.line(px0 + 9, 28, nx0 - 1, 56, INK, thick=5)
        c.line(px0 + 9, 28, nx0 - 1, 56, wd_deep, thick=3)
        c.line(px0 + 9, 27, nx0 - 1, 55, wd_dark, thick=1)
        c.line(nx0 - 1, 28, px0 + 9, 56, INK, thick=5)
        c.line(nx0 - 1, 28, px0 + 9, 56, wd_deep, thick=3)
        # Subtle back-row distant pilings
        bpx = bay * bay_w + 48
        c.rect(bpx, 27, bpx + 8, 57, wd_deep)
        c.vline(bpx, 27, 57, INK)
        c.vline(bpx + 8, 27, 57, INK)
        c.vline(bpx + 2, 32, 54, wd_dark)
        c.hline(bpx - 2, bpx + 10, 57, wt_lit)

    # Foreground heavy round oak pilings (x=10..22 repeating every 80px)
    for bay in range(6):
        px0 = bay * bay_w + 8
        pw = 13
        waterline = 62
        for y in range(27, waterline + 1):
            for dx in range(pw):
                x = px0 + dx
                if dx == 0 or dx == pw - 1:
                    col = INK
                elif y < 32:
                    col = wd_deep if dx > 3 else wd_dark
                elif y >= waterline - 4:
                    col = wd_wet if (dx > 3 or y >= waterline - 2) else wd_deep
                else:
                    if dx <= 2:
                        col = wd_hi if (y % 5 != 0) else wd_mid
                    elif dx <= 5:
                        col = wd_mid if ((x + y // 4) % 3 != 0) else wd_hi
                    elif dx <= 8:
                        col = wd_dark if bayer(x, y) < 0.7 else wd_mid
                    else:
                        col = wd_deep
                c.px(x, y, col)
        # Barnacle speckles & damp moss band near waterline
        for by in range(waterline - 7, waterline):
            for dx in (2, 4, 7, 9):
                if rng.random() < 0.45:
                    c.px(px0 + dx, by, brn)
        # Rope collar lashing near top of piling
        for ry in range(34, 39):
            c.hline(px0, px0 + pw - 1, ry, INK)
            for dx in range(1, pw - 1):
                twist = (dx + ry) % 3
                c.px(px0 + dx, ry, rp_hi if twist == 0 and dx < 6 else (rp_mid if twist == 1 else rp_dark))
        # Crisp white/aqua foam ring & submerged dark reflection below waterline
        c.hline(px0 - 3, px0 + pw + 2, waterline, wt_foam)
        c.hline(px0 - 5, px0 + pw + 4, waterline + 1, wt_lit)
        for ry in range(waterline + 2, h):
            wob = 1 if (ry % 2 == 0) else -1
            c.hline(px0 + 1 + wob, px0 + pw - 2 + wob, ry, wt_deep)

    # 3. Low weathered oak mooring bollards & sagged hemp safety rope along back edge (y=0..6)
    for bay in range(6):
        bx = bay * bay_w + 10
        # Gentle sagged hemp rope draping between bollards along y=3..5
        for rx in range(10, bay_w):
            t = (rx - 10) / (bay_w - 10.0)
            sag = int(round(math.sin(t * math.pi) * 2.5))
            ry = 2 + sag
            c.px(bx + rx, ry - 1, INK)
            c.px(bx + rx, ry, rp_hi if (rx % 3 == 0) else rp_mid)
            c.px(bx + rx, ry + 1, rp_dark)
        # Compact sturdy bollard post (y=0..6)
        c.rect(bx, 0, bx + 9, 6, INK)
        c.rect(bx + 1, 1, bx + 8, 2, wd_top_hi)
        c.hline(bx + 2, bx + 7, 1, rp_hi)
        for dy in (3, 4, 5):
            for dx in range(1, 9):
                if dy in (4, 5):
                    # Coiled rope wrap around bollard base
                    c.px(bx + dx, dy, rp_hi if (dx + dy) % 3 == 0 else (rp_mid if dx < 6 else rp_dark))
                else:
                    c.px(bx + dx, dy, wd_hi if dx < 4 else (wd_mid if dx < 7 else wd_dark))

    # 4. Walkable sunset wooden pier deck surface (y=5..17, solid full width starting y=5!)
    # 24 vertical perspective planks x 20px = 480px
    plank_w = 20
    c.hline(0, w - 1, 5, INK)
    for i in range(w // plank_w):
        px0 = i * plank_w
        tone = (i * 5 + 1) % 4
        # Slight weathered end-gap variation
        for y in range(6, 17):
            for dx in range(plank_w):
                x = px0 + dx
                if dx == 0:
                    col = INK
                elif y == 6:
                    col = wd_top_hi if tone != 3 else wd_hi
                elif y == 7:
                    col = wd_top_hi if (tone == 0 or dx < 6) else wd_hi
                elif y == 16:
                    col = wd_dark
                else:
                    # Horizontal wood grain streaks inside each board
                    grain = ((dx * 3 + y * 11 + i * 7) % 13) == 0
                    if tone == 0:
                        col = wd_hi if not grain else wd_top_hi
                    elif tone == 1:
                        col = wd_hi if (bayer(x, y) < 0.72 and not grain) else wd_mid
                    elif tone == 2:
                        col = wd_mid if not grain else wd_hi
                    else:
                        col = wd_mid if (bayer(x, y) < 0.78 and not grain) else wd_dark
                    if dx == 1:
                        col = wd_top_hi if y < 12 else wd_hi
                    elif dx == plank_w - 1:
                        col = wd_dark
                c.px(x, y, col)
        # Crisp dark nail head pairs near front & back of every plank!
        c.px(px0 + 4, 8, nail)
        c.px(px0 + plank_w - 4, 8, nail)
        c.px(px0 + 4, 14, nail)
        c.px(px0 + plank_w - 4, 14, nail)
        # Subtle warm specular dot next to nails
        c.px(px0 + 5, 8, wd_top_hi)
        c.px(px0 + plank_w - 5, 14, wd_top_hi)

    # 5. Thick front plank end-grain face (y=17..21) + longitudinal fascia stringer beam (y=22..28)
    c.hline(0, w - 1, 17, INK)
    for i in range(w // plank_w):
        px0 = i * plank_w
        tone = (i * 3) % 3
        for y in range(18, 22):
            for dx in range(plank_w):
                x = px0 + dx
                if dx == 0:
                    col = INK
                elif y == 18:
                    col = wd_hi if tone == 0 else wd_mid
                elif y == 21:
                    col = wd_deep
                else:
                    # Subtle end-grain ring pixel texture
                    ring = ((dx - plank_w // 2) ** 2 + (y - 19) ** 2 * 4) % 9 < 2
                    col = wd_dark if ring else (wd_mid if dx < plank_w - 4 else wd_dark)
                c.px(x, y, col)
    c.hline(0, w - 1, 22, INK)
    for y in range(23, 28):
        for x in range(w):
            joint = (x % 80) == 4
            if joint:
                col = INK
            elif y == 23:
                col = wd_mid
            elif y <= 25:
                col = wd_dark if ((x + y * 5) % 11) > 2 else wd_mid
            else:
                col = wd_deep
            c.px(x, y, col)
    c.hline(0, w - 1, 28, INK)

    # Bolted iron bracket plates above each foreground piling + coiled spare rope loops!
    for bay in range(6):
        px0 = bay * bay_w + 10
        c.rect(px0 + 1, 22, px0 + 8, 28, INK)
        c.rect(px0 + 2, 23, px0 + 7, 27, hx("#434d57"))
        c.px(px0 + 3, 24, hx("#7c8a96"))
        c.px(px0 + 6, 24, hx("#7c8a96"))
        c.px(px0 + 3, 26, nail)
        c.px(px0 + 6, 26, nail)
        # Coiled hemp rope resting on deck corner every other bay
        if bay % 2 == 1:
            rcx = bay * bay_w + 48
            for ry_o, rx_r in [(0, 6), (-1, 5), (-2, 4)]:
                for dx in range(-rx_r, rx_r + 1):
                    col = rp_hi if (dx + ry_o) % 2 == 0 else rp_mid
                    if abs(dx) == rx_r:
                        col = INK
                    c.px(rcx + dx, 15 + ry_o, col)
            c.hline(rcx - 3, rcx + 3, 12, INK)
            c.hline(rcx - 5, rcx + 5, 16, rp_dark)

    return c.to_image()


# =============================================================================
# CHAPTER 4 — SAKURA BRIDGE
# =============================================================================


def gen_ch4_far() -> Image.Image:
    """bg_ch4_far.png (480x150): misty indigo-violet mountain ridges, 5-tier sunset pagoda silhouette & pine slopes."""
    w, h = 480, 150
    c = PixelCanvas(w, h, wrap_x=True)
    rng = random.Random(40401)

    # Misty indigo-violet ridge palette (matching prompt + sakura artwork)
    mt_far_rim = hx("#c79ec2")
    mt_far_lit = hx("#7d659c")
    mt_far = hx("#5c4a78")
    mt_far_sh = hx("#4e3d69")

    mt_mid_rim = hx("#8f73ab")
    mt_mid_lit = hx("#534270")
    mt_mid = hx("#403259")
    mt_mid_sh = hx("#34284a")

    mt_near_lit = hx("#392c52")
    mt_near = hx("#2d2242")
    mt_near_dark = hx("#211833")

    mist_hi = hx("#b895bd")
    mist_mid = hx("#7c6699")

    pg_lit = hx("#695285")
    pg_mid = hx("#44345e")
    pg_dark = hx("#312447")
    pg_rim = hx("#ebaec9")
    pg_glow = hx("#ffe299")

    # 1. Far crisp alpine-style violet mountain peaks (mod 480 periodic)
    far_peaks = [
        (46, 36, 86),
        (140, 52, 72),
        (280, 34, 96),
        (356, 20, 92),
        (442, 46, 84),
    ]
    far_y = [110] * w
    for x in range(w):
        best = 104.0
        for px, py, pw in far_peaks:
            d = min(abs(x - px), w - abs(x - px))
            if d < pw:
                t = d / pw
                jag = 2.6 * math.sin(d * 0.23 + px) + 1.4 * math.cos(d * 0.41)
                val = py + (104.0 - py) * (t ** 1.18) + jag * (1.0 - t)
                if val < best:
                    best = val
        far_y[x] = int(round(best))

    for x in range(w):
        ry = far_y[x]
        slope = far_y[(x + 2) % w] - far_y[(x - 2) % w]
        for y in range(ry, h):
            depth = y - ry
            # Crisp faceted ridge split catching warm sunset rose glow from left!
            ridge_wob = int(round(math.sin(depth * 0.14 + x * 0.05) * 4))
            lit_face = slope < 0 or (slope == 0 and (x % 2 == 0))
            if depth <= 1 and slope <= 0:
                col = mt_far_rim
            elif lit_face and depth < 32 + ridge_wob:
                col = mt_far_lit if bayer(x, y) < 0.72 else mt_far
            elif slope > 1:
                col = mt_far_sh if depth > 6 else mt_far
            else:
                col = mt_far
            c.px(x, y, col)

    # Lavender valley mist veil over lower far range (ordered Bayer dithering!)
    for x in range(w):
        my = int(round(78 + periodic_wave(x, w, [(1, 6.0, 0.5), (3, 3.0, 1.8)])))
        for y in range(my, min(h, my + 26)):
            t = 1.0 - abs(y - (my + 12)) / 14.0
            if t > 0 and bayer(x, y) < t * 0.50:
                c.px(x, y, mist_hi if y < my + 12 else mist_mid)

    # 2. Graceful 5-tier sunset pagoda silhouette at x=150 (framed cleanly over open torii sky window!)
    pg_x = 150
    # Decorative sōrin finial needle spire (y=6..24)
    c.vline(pg_x, 6, 24, pg_mid)
    for ry in range(11, 22, 2):
        c.hline(pg_x - 1, pg_x + 1, ry, pg_lit)
    c.px(pg_x, 8, pg_rim)
    c.rect(pg_x - 2, 22, pg_x + 2, 24, pg_lit)

    # 5 smoothly tapering curved upturned roofs + core stories
    tiers = [
        (25, 11, 7),
        (38, 14, 8),
        (52, 17, 9),
        (67, 20, 10),
        (82, 24, 12),
    ]
    for idx, (ty, roof_hw, body_hw) in enumerate(tiers):
        # Story body below eaves
        c.rect(pg_x - body_hw, ty + 4, pg_x + body_hw, ty + 14, pg_mid)
        c.rect(pg_x - body_hw, ty + 4, pg_x - body_hw + 3, ty + 14, pg_lit)
        c.rect(pg_x + body_hw - 3, ty + 4, pg_x + body_hw, ty + 14, pg_dark)
        # Tiny warm golden paper window dot inside center
        if idx >= 1:
            c.rect(pg_x - 1, ty + 8, pg_x + 1, ty + 10, pg_glow)
        # Curved pagoda eave roof
        for dy in range(7):
            y = ty + dy
            t = dy / 6.0
            hw = int(round(body_hw * 0.55 + (roof_hw - body_hw * 0.55) * (t ** 0.72)))
            for dx in range(-hw, hw + 1):
                col = pg_lit if dx < -2 else (pg_mid if dx < hw // 2 else pg_dark)
                if dy == 0 and dx <= 1:
                    col = pg_rim
                elif dy == 6:
                    col = pg_dark
                c.px(pg_x + dx, y, col)
        # Signature upturned eave wingtips!
        for s in (-1, 1):
            c.px(pg_x + s * (roof_hw + 1), ty + 5, pg_rim if s == -1 else pg_mid)
            c.px(pg_x + s * (roof_hw + 2), ty + 4, pg_rim if s == -1 else pg_lit)
            c.px(pg_x + s * (roof_hw + 1), ty + 6, pg_dark)

    # Tiny distant hillside shrine bell-roof on east slope (x=404)
    sx, sy = 404, 70
    c.rect(sx - 8, sy + 5, sx + 8, sy + 18, pg_mid)
    for dy in range(6):
        hw = 5 + dy * 2
        c.hline(sx - hw, sx + hw, sy + dy, pg_lit if dy < 3 else pg_dark)
    c.px(sx - 16, sy + 4, pg_rim)
    c.px(sx + 16, sy + 4, pg_lit)
    c.px(sx, sy + 10, pg_glow)

    # 3. Mid indigo mountain slopes & pine treeline
    for x in range(w):
        my = int(
            round(
                84
                + periodic_wave(
                    x,
                    w,
                    [(1, 10.0, 2.2), (2, -8.0, 0.5), (3, 5.5, 1.4), (5, 2.8, 2.7)],
                )
            )
        )
        for y in range(my, h):
            if y <= my + 1:
                col = mt_mid_rim
            elif y < my + 14:
                col = mt_mid_lit if bayer(x, y) < 0.55 else mt_mid
            else:
                col = mt_mid if bayer(x, y) < 0.65 else mt_mid_sh
            c.px(x, y, col)

    for i in range(60):
        px = (i * 8 + rng.randint(0, 4)) % w
        my = int(
            round(
                84
                + periodic_wave(
                    px,
                    w,
                    [(1, 10.0, 2.2), (2, -8.0, 0.5), (3, 5.5, 1.4), (5, 2.8, 2.7)],
                )
            )
        )
        ph = rng.randint(8, 17)
        draw_pine_silhouette(c, px, my + 4, ph, max(3, ph // 3), mt_mid, mt_mid_lit, mt_mid_sh)

    # Low soft lavender-blue mist drifting across pine foothills
    for x in range(w):
        for y in range(104, 120):
            t = (1.0 - abs(y - 111) / 9.0) * 0.36
            if t > 0 and bayer(x, y) < t:
                c.px(x, y, mist_mid)

    # 4. Near dark-indigo evergreen foothills (solid down to y=149)
    for x in range(w):
        ny = int(
            round(
                114
                + periodic_wave(
                    x,
                    w,
                    [(2, 6.0, 1.8), (3, -5.0, 0.7), (6, 2.2, 2.1)],
                )
            )
        )
        for y in range(ny, h):
            if y <= ny + 1:
                col = mt_near_lit
            elif y < 134:
                col = mt_near
            else:
                col = mt_near_dark if bayer(x, y) < (y - 133) / 15.0 else mt_near
            c.px(x, y, col)

    for i in range(48):
        px = (i * 10 + rng.randint(0, 5)) % w
        ny = int(
            round(
                114
                + periodic_wave(
                    px,
                    w,
                    [(2, 6.0, 1.8), (3, -5.0, 0.7), (6, 2.2, 2.1)],
                )
            )
        )
        ph = rng.randint(9, 18)
        draw_pine_silhouette(c, px, ny + 4, ph, max(3, ph // 3), mt_near, mt_near_lit, mt_near_dark)

    return c.to_image()


def gen_ch4_mid() -> Image.Image:
    """bg_ch4_mid.png (480x130): lush pink sakura trees, vermilion torii gates, bamboo stalks & glowing amber stone lanterns."""
    w, h = 480, 130
    rng = random.Random(40402)

    # Sakura blossom palette (5 rich tones!)
    sk_rim = hx("#ffe6f0")
    sk_hi = hx("#ffbfd4")
    sk_mid = hx("#f285ab")
    sk_dark = hx("#c75482")
    sk_deep = hx("#8c3259")

    # Gnarled cherry bark palette
    bk_hi = hx("#6e494b")
    bk_mid = hx("#4d3035")
    bk_dark = hx("#331e24")

    # Vermilion torii palette
    tr_hi = hx("#f06459")
    tr_lit = hx("#c93838")
    tr_dark = hx("#8f2026")
    tr_deep = hx("#5c131b")
    tr_cap = hx("#312840")
    tr_cap_hi = hx("#524569")
    gold = hx("#ffd66b")

    # Bamboo palette
    bm_hi = hx("#8ac27e")
    bm_lit = hx("#5d9960")
    bm_mid = hx("#3c6e49")
    bm_dark = hx("#254a34")

    # Stone lantern palette
    st_hi = hx("#a6a8ad")
    st_mid = hx("#757980")
    st_dark = hx("#4b4f57")
    ln_core = hx("#fff9d6")
    ln_gold = hx("#ffd466")
    ln_amb = hx("#eb9136")

    # Garden moss bank palette
    ms_lit = hx("#5a8248")
    ms_mid = hx("#3b5e38")
    ms_dark = hx("#243d2a")
    ms_deep = hx("#182920")

    bank_y = 114

    # Layer A: Bamboo stalk clusters (behind torii & sakura foreground)
    bam = PixelCanvas(w, h, wrap_x=True)
    bamboo_groups = [
        (164, [(0, 26, 4), (7, 18, 4), (14, 30, 3), (20, 22, 4)]),
        (264, [(0, 22, 4), (7, 16, 4), (13, 28, 3)]),
        (402, [(0, 24, 3), (6, 15, 4), (13, 27, 4), (19, 20, 3)]),
    ]
    for gx, stalks in bamboo_groups:
        for sx_o, top_y, sw in stalks:
            sx = gx + sx_o
            lean = 1 if (sx_o % 2 == 0) else -1
            for y in range(top_y, bank_y + 4):
                ox = int(round(((bank_y - y) / 90.0) * lean * 3))
                node = (y - top_y) % 14 == 0
                for dx in range(sw):
                    if node:
                        col = bm_dark
                    elif dx == 0:
                        col = bm_hi
                    elif dx == 1:
                        col = bm_lit
                    elif dx == sw - 1:
                        col = bm_dark
                    else:
                        col = bm_mid
                    bam.px(sx + ox + dx, y, col)
                if node:
                    bam.px(sx + ox - 1, y, bm_mid)
                    bam.px(sx + ox + sw, y, bm_dark)
                # Feathery angled bamboo leaf sprays at select nodes
                if node and y < bank_y - 24 and ((y + sx_o) % 28 == 0):
                    for ldir in (-1, 1):
                        if rng.random() < 0.7:
                            for li in range(7):
                                bam.px(sx + ox + sw // 2 + ldir * (2 + li), y - 1 + li // 2, bm_hi if li < 3 else bm_lit)
                                bam.px(sx + ox + sw // 2 + ldir * (2 + li), y + li // 2, bm_mid)
    bam.outline(INK)

    # Layer B: Iconic vermilion-red torii gates (leaving open windows to parallax pagoda behind!)
    torii = PixelCanvas(w, h, wrap_x=True)

    def draw_torii(tcx: int, top_y: int, span_hw: int, pillar_w: int) -> None:
        # Curved top black kasagi cap + vermilion shimaki lintel
        cap_hw = span_hw + 14
        for dx in range(-cap_hw, cap_hw + 1):
            t = abs(dx) / cap_hw
            upturn = int(round((t ** 2.4) * 5.0))
            y_top = top_y - upturn
            torii.px(tcx + dx, y_top, tr_cap_hi)
            torii.px(tcx + dx, y_top + 1, tr_cap)
            torii.px(tcx + dx, y_top + 2, tr_cap)
            torii.px(tcx + dx, y_top + 3, INK)
            if abs(dx) <= cap_hw - 2:
                torii.px(tcx + dx, y_top + 4, tr_hi if dx < 4 else tr_lit)
                torii.px(tcx + dx, y_top + 5, tr_lit)
                torii.px(tcx + dx, y_top + 6, tr_dark)
        # Two sturdy round vermilion hashira pillars
        for s in (-1, 1):
            px0 = tcx + s * span_hw - pillar_w // 2
            for y in range(top_y + 6, bank_y + 4):
                # Subtle granite pedestal block near ground
                is_base = y >= bank_y - 8
                pad = 1 if is_base else 0
                for dx in range(-pad, pillar_w + pad):
                    if is_base:
                        col = st_hi if dx <= 0 else (st_mid if dx < pillar_w - 1 else st_dark)
                        if y == bank_y - 8:
                            col = tr_cap_hi
                    else:
                        if dx == 0:
                            col = tr_hi
                        elif dx < pillar_w - 2:
                            col = tr_lit
                        elif dx == pillar_w - 2:
                            col = tr_dark
                        else:
                            col = tr_deep
                        if y == top_y + 7 or y == top_y + 20:
                            col = tr_deep
                    torii.px(px0 + dx, y, col)
            # Dark collar ring (nemaki) under top lintel
            torii.rect(px0 - 1, top_y + 6, px0 + pillar_w, top_y + 8, tr_cap)
        # Lower horizontal nuki tie beam passing through both pillars w/ wedges
        nuki_y = top_y + 16
        torii.rect(tcx - span_hw - 9, nuki_y, tcx + span_hw + 9, nuki_y + 4, tr_lit)
        torii.hline(tcx - span_hw - 9, tcx + span_hw + 9, nuki_y, tr_hi)
        torii.hline(tcx - span_hw - 9, tcx + span_hw + 9, nuki_y + 3, tr_dark)
        torii.hline(tcx - span_hw - 9, tcx + span_hw + 9, nuki_y + 4, tr_deep)
        # Black wood wedges (kusabi) at joints
        for s in (-1, 1):
            wx = tcx + s * span_hw
            torii.rect(wx - pillar_w // 2 - 2, nuki_y - 1, wx + pillar_w // 2 + 2, nuki_y, tr_cap)
        # Central framed shrine name tablet (gakuzuka)
        torii.rect(tcx - 4, top_y + 6, tcx + 4, nuki_y + 1, gold)
        torii.rect(tcx - 3, top_y + 7, tcx + 3, nuki_y, tr_cap)
        torii.vline(tcx, top_y + 9, nuki_y - 2, gold)
        torii.px(tcx - 1, top_y + 11, gold)
        torii.px(tcx + 1, top_y + 11, gold)

    draw_torii(116, 35, 22, 6)
    draw_torii(356, 46, 19, 5)
    torii.outline(INK)

    # Layer C: Lush blooming pink sakura trees with gnarled dark branches (4 varied trees)
    trees = PixelCanvas(w, h, wrap_x=True)

    def draw_sakura_tree(
        tx: int,
        trunk_w: int,
        fork_y: int,
        lean: int,
        branches: Sequence[Tuple[int, int, int]],
        puffs: Sequence[Tuple[int, int, int, int]],
    ) -> None:
        # Gnarled tapering trunk with flaring roots
        for y in range(fork_y, bank_y + 5):
            t = (y - fork_y) / max(1, bank_y - fork_y)
            cur_x = tx + int(round(math.sin(t * math.pi) * lean))
            hw = max(2, int(round(trunk_w * (0.45 + 0.55 * t) + (3.2 if t > 0.85 else 0))))
            for dx in range(-hw, hw + 1):
                if dx <= -hw + 1:
                    col = bk_hi if (y % 4 != 0) else bk_mid
                elif dx < hw // 2:
                    col = bk_mid if ((dx + y // 3) % 4 != 0) else bk_dark
                else:
                    col = bk_dark
                trees.px(cur_x + dx, y, col)
        # Spreading twisted branches
        for bx_o, by, bthick in branches:
            mid_x = tx + bx_o // 2
            mid_y = (fork_y + by) // 2 + 4
            trees.line(tx, fork_y + 2, mid_x, mid_y, bk_mid, thick=bthick)
            trees.line(mid_x, mid_y, tx + bx_o, by, bk_dark, thick=max(1, bthick - 1))
            trees.line(tx - 1, fork_y + 1, mid_x - 1, mid_y - 1, bk_hi, thick=1)

        # Back dark-rose shadow blossom layer
        for px_o, py, rx, ry in puffs:
            draw_foliage_puff(trees, tx + px_o + 1, py + 3, rx, ry, sk_deep, sk_dark, sk_mid, None, rng)
        # Main lush pink sunlit sakura cloud puffs
        for px_o, py, rx, ry in puffs:
            draw_foliage_puff(trees, tx + px_o, py, rx, ry, sk_dark, sk_mid, sk_hi, sk_rim, rng)
            # Crisp hand-picked bright blossom cluster dots
            for _ in range(max(4, rx // 2)):
                dx = rng.randint(-rx + 2, rx - 2)
                dy = rng.randint(-ry + 1, 1)
                if (dx / max(1, rx)) ** 2 + (dy / max(1, ry)) ** 2 < 0.72:
                    trees.px(tx + px_o + dx, py + dy, sk_rim)
                    trees.px(tx + px_o + dx + 1, py + dy, sk_hi)

        # Delicate dark branch twigs peeking *through* lower canopy gaps
        for bx_o, by, _ in branches:
            if abs(bx_o) > 12:
                trees.line(tx + bx_o // 3, fork_y - 4, tx + int(bx_o * 0.62), by + 5, bk_dark, thick=2)

    draw_sakura_tree(
        34,
        10,
        58,
        -4,
        [(-28, 36, 4), (-14, 24, 3), (8, 22, 4), (32, 34, 4), (44, 46, 3)],
        [
            (-26, 32, 18, 13), (-8, 22, 20, 14), (16, 20, 21, 14),
            (36, 32, 18, 12), (48, 44, 13, 9), (-36, 44, 14, 10),
            (6, 36, 17, 11),
        ],
    )
    draw_sakura_tree(
        220,
        11,
        54,
        5,
        [(-34, 38, 4), (-16, 22, 4), (12, 20, 4), (32, 32, 4)],
        [
            (-34, 36, 17, 12), (-16, 24, 19, 13), (8, 19, 22, 14),
            (32, 30, 18, 12), (22, 44, 14, 10), (-12, 40, 15, 10),
        ],
    )
    draw_sakura_tree(
        304,
        8,
        68,
        -3,
        [(-22, 48, 3), (0, 38, 3), (24, 46, 3)],
        [
            (-20, 46, 15, 11), (0, 36, 17, 12), (22, 44, 15, 11), (6, 52, 13, 9),
        ],
    )
    draw_sakura_tree(
        446,
        10,
        56,
        -5,
        [(-30, 34, 4), (-10, 22, 4), (16, 24, 4), (34, 40, 3)],
        [
            (-28, 34, 17, 12), (-8, 22, 20, 13), (18, 24, 19, 13),
            (34, 38, 16, 11), (-4, 38, 15, 10),
        ],
    )
    trees.outline(INK)

    # Layer D: Glowing warm amber Japanese stone lanterns (tōrō)
    lant = PixelCanvas(w, h, wrap_x=True)

    def draw_stone_lantern(lx: int, base_y: int) -> None:
        # Base plinth + carved shaft
        lant.rect(lx - 5, base_y - 3, lx + 5, base_y, st_mid)
        lant.hline(lx - 5, lx + 5, base_y - 3, st_hi)
        lant.rect(lx - 2, base_y - 12, lx + 2, base_y - 4, st_mid)
        lant.vline(lx - 2, base_y - 12, base_y - 4, st_hi)
        lant.vline(lx + 2, base_y - 12, base_y - 4, st_dark)
        # Middle firebox platform
        lant.rect(lx - 5, base_y - 14, lx + 5, base_y - 13, st_hi)
        lant.hline(lx - 5, lx + 5, base_y - 12, st_dark)
        # Glowing warm amber paper firebox window!
        lant.rect(lx - 4, base_y - 21, lx + 4, base_y - 15, st_dark)
        lant.rect(lx - 3, base_y - 20, lx + 3, base_y - 15, ln_amb)
        lant.rect(lx - 2, base_y - 20, lx + 2, base_y - 16, ln_gold)
        lant.rect(lx - 1, base_y - 19, lx + 1, base_y - 17, ln_core)
        lant.vline(lx, base_y - 20, base_y - 15, st_dark)
        # Swept mossy pagoda roof cap + lotus bud finial
        for dy in range(6):
            hw = 2 + dy + (2 if dy == 5 else 0)
            col = st_hi if dy <= 1 else (st_mid if dy <= 3 else st_dark)
            lant.hline(lx - hw, lx + hw, base_y - 27 + dy, col)
            if dy in (2, 3):
                lant.px(lx - hw + 1, base_y - 27 + dy, ms_lit)
        lant.rect(lx - 1, base_y - 29, lx + 1, base_y - 28, st_hi)
        lant.px(lx, base_y - 30, st_hi)

    for lx in (78, 154, 326, 392):
        draw_stone_lantern(lx, bank_y + 2)
    lant.outline(INK)

    # Composite layers back-to-front
    out = PixelCanvas(w, h, wrap_x=True)
    out.blit_over(bam)
    out.blit_over(torii)
    out.blit_over(trees)

    # Low mossy garden terrace bank & bushes (solid y=114..129)
    for bx in range(0, w, 20):
        draw_foliage_puff(out, bx + 10, bank_y, 13, 6, ms_dark, ms_mid, ms_lit, None, rng)
    for y in range(bank_y, h):
        for x in range(w):
            if y == bank_y and not out.is_solid(x, y - 1):
                col = INK
            elif y < bank_y + 5:
                col = ms_mid if bayer(x, y) < 0.65 else ms_lit
            elif y < bank_y + 11:
                col = ms_dark if bayer(x, y) < 0.7 else ms_mid
            else:
                col = ms_deep if bayer(x, y) < 0.65 else ms_dark
            out.px(x, y, col)
    # Scattered fallen pink sakura petals on mossy bank
    for i in range(42):
        px = (i * 11 + rng.randint(0, 7)) % w
        py = rng.randint(bank_y + 1, h - 2)
        out.px(px, py, sk_hi if i % 2 == 0 else sk_mid)
        if i % 4 == 0:
            out.px(px + 1, py, sk_rim)

    out.blit_over(lant)

    # Subtle Bayer-dithered amber glow dots kissing air right around each lantern window
    for lx in (78, 154, 326, 392):
        for dy in range(-4, 5):
            for dx in range(-8, 9):
                d = math.hypot(dx / 1.4, dy)
                if 3.8 < d < 6.0 and bayer((lx + dx) % w, bank_y - 18 + dy) < 0.25:
                    out.px_if_empty(lx + dx, bank_y - 18 + dy, ln_gold)

    # A few tiny drifting single-pixel sakura petals suspended cleanly in open air
    for px, py in [
        (86, 42), (98, 66), (144, 52), (178, 48), (192, 74),
        (268, 56), (344, 62), (378, 44), (414, 58), (12, 76),
    ]:
        out.px_if_empty(px, py, sk_rim)
        out.px_if_empty(px + 1, py, sk_hi)

    return out.to_image()


def gen_ch4_road() -> Image.Image:
    """bg_ch4_road.png (480x72): crimson-and-cedar bridge deck w/ sakura petals, vermilion rails + brass giboshi, mossy stone abutments over koi stream."""
    w, h = 480, 72
    c = PixelCanvas(w, h, wrap_x=True)
    rng = random.Random(40403)

    # Warm cedar deck ramp
    cd_hi = hx("#c78c56")
    cd_lit = hx("#a66d3e")
    cd_mid = hx("#824f2c")
    cd_dark = hx("#59341d")
    cd_deep = hx("#381f15")

    # Vermilion lacquer rail & apron ramp
    vm_hi = hx("#f2685e")
    vm_lit = hx("#c93838")
    vm_dark = hx("#8f2026")
    vm_deep = hx("#57131a")

    # Golden brass giboshi finial ramp
    gd_hi = hx("#fff2ad")
    gd_lit = hx("#ffd466")
    gd_mid = hx("#cc8c2b")
    gd_dark = hx("#7d4d17")

    # Mossy river stone abutment ramp
    st_hi = hx("#9ca3a6")
    st_lit = hx("#7c8285")
    st_mid = hx("#5c6368")
    st_dark = hx("#3f464d")
    st_deep = hx("#282e36")
    ms_lit = hx("#69994a")
    ms_mid = hx("#436b32")
    ms_dark = hx("#294524")

    # Dark teal reflective koi stream ramp
    wt_deep = hx("#0f2b36")
    wt_dark = hx("#163d4a")
    wt_mid = hx("#1f5666")
    wt_lit = hx("#327885")
    wt_hi = hx("#6fb8bd")
    petal_hi = hx("#ffe3ee")
    petal_mid = hx("#f590b4")
    petal_ref = hx("#c9799b")
    gold_ref = hx("#f2c472")

    # 1. Dark teal reflective koi stream background (y=26..71)
    for y in range(26, h):
        t = (y - 26) / max(1, h - 27)
        for x in range(w):
            if y < 34:
                col = wt_deep
            elif y < 42:
                col = wt_dark if bayer(x, y) < 0.65 else wt_deep
            elif t < 0.7:
                col = wt_mid if bayer(x, y) < 0.68 else wt_dark
            else:
                col = wt_mid if bayer(x, y) < 0.6 else wt_lit
            c.px(x, y, col)

    # Shimmering pink sakura canopy & golden lantern reflections in koi stream
    for y in range(42, h, 2):
        for i in range(12):
            rx = (i * 40 + y * 13) % w
            rl = rng.randint(5, 13)
            c.hline(rx, rx + rl, y, wt_lit if i % 2 == 0 else wt_hi)
    for ref_x in (80, 240, 400):
        for y in range(46, 68, 3):
            wob = int(round(math.sin(y * 0.6) * 2))
            rw = 5 if y < 58 else 3
            c.hline(ref_x - rw + wob, ref_x + rw + wob, y, gold_ref)
    for px_r, py_r in [
        (56, 48), (112, 54), (208, 52), (274, 59), (366, 50), (432, 62),
        (94, 65), (228, 66), (392, 58), (124, 46),
    ]:
        c.hline(px_r, px_r + 3, py_r, petal_ref)
        c.px(px_r + 1, py_r, petal_hi)

    # Tiny peaceful pixel koi fish silhouettes + ripple rings inside 2 arches!
    for kx, ky, facing in [(88, 57, 1), (252, 54, -1), (414, 60, 1)]:
        # Ripple ellipse around koi
        for ang_i in range(24):
            a = ang_i * 2 * math.pi / 24.0
            rx = int(round(kx + math.cos(a) * 14))
            ry = int(round(ky + math.sin(a) * 4.2))
            if 38 < ry < h and (ang_i % 3 != 0):
                c.px(rx, ry, wt_hi)
        # Cute orange-and-white kohaku koi
        c.hline(kx - 4, kx + 4, ky, hx("#f7ece4"))
        c.hline(kx - 3, kx + 3, ky - 1, hx("#f26f41"))
        c.hline(kx - 2, kx + 2, ky + 1, hx("#f7ece4"))
        c.px(kx + facing * 1, ky, hx("#f26f41"))
        c.px(kx - facing * 5, ky - 1, hx("#f26f41"))
        c.px(kx - facing * 5, ky + 1, hx("#f7ece4"))
        c.px(kx + facing * 4, ky, hx("#f26f41"))

    # 2. Mossy gray river stone abutment piers & 3 wide gracefully arched bridge spans (3 x 160px = 480px)
    span_w = 160
    abut_w = 48  # pier spans dx=0..47, open stream arch spans dx=48..159 (width 112)
    open_w = span_w - abut_w
    for sp in range(3):
        sx0 = sp * span_w
        open_l = sx0 + abut_w
        acx = open_l + open_w / 2.0 - 0.5
        # Shallow elliptical arch curving under timber bridge beam
        for dx in range(open_w):
            x = open_l + dx
            nx = (x - acx) / (open_w / 2.0)
            arch_y = int(round(47 - math.sqrt(max(0.0, 1.0 - nx * nx)) * 20.0))
            for y in range(26, arch_y + 1):
                if y == arch_y:
                    col = INK
                elif y >= arch_y - 3:
                    col = vm_deep if y == arch_y - 1 else vm_dark
                else:
                    # Dark timber diagonal underside rib shadows
                    col = cd_deep if (dx % 12) < 9 else cd_dark
                c.px(x, y, col)
            # Soft vertical reflection near stone abutment waterline
            if dx < 5 or dx >= open_w - 5:
                for y in range(arch_y + 1, h):
                    if (y + dx) % 2 == 0:
                        c.px(x, y, wt_deep)

        # Heavy mossy gray river-stone abutment wall (dx=0..abut_w-1, y=26..71)
        waterline = 63
        for y in range(26, waterline + 1):
            row_i = (y - 26) // 7
            row_y = (y - 26) % 7
            pad = 2 if y >= 55 else (1 if y >= 47 else 0)
            for dx in range(-pad, abut_w + pad):
                x = sx0 + dx
                sw_b = 12 if (row_i % 2 == 0) else 16
                bx_l = (dx + row_i * 5) % sw_b
                if dx == -pad or dx == abut_w + pad - 1:
                    col = INK
                elif row_y == 0 or bx_l == 0:
                    col = INK if y > 28 else st_deep
                elif y >= waterline - 3:
                    col = st_deep
                else:
                    if row_y == 1 and dx < abut_w - 6:
                        col = st_hi if (dx % 24 < 12) else st_lit
                    elif dx < 6:
                        col = st_lit
                    elif dx >= abut_w - 7:
                        col = st_dark
                    else:
                        col = st_mid if bayer(x, y) < 0.65 else st_lit
                    # Organic moss patches clinging to river stones
                    if y in (28, 29, 30, 48, 49, 56, 57) and ((dx * 7 + sp * 5) % 11 < 4):
                        col = ms_lit if row_y <= 2 else ms_mid
                    elif y in (58, 59) and ((dx * 3) % 7 < 3):
                        col = ms_dark
                c.px(x, y, col)
        # Waterline foam ripples lapping stone abutment base
        c.hline(sx0 - 4, sx0 + abut_w + 3, waterline, wt_hi)
        c.hline(sx0 - 6, sx0 + abut_w + 5, waterline + 1, wt_lit)
        for ry in range(waterline + 2, h):
            c.hline(sx0 - 1, sx0 + abut_w, ry, wt_deep)

    # 3. Low vermilion rear bridge rail bar + 8 evenly spaced posts w/ gleaming brass giboshi finials (period=60px, y=0..6)
    rail_p = 60
    # Horizontal top crimson handrail bar at y=3..4
    c.hline(0, w - 1, 2, INK)
    c.hline(0, w - 1, 3, vm_hi)
    c.hline(0, w - 1, 4, vm_lit)
    c.hline(0, w - 1, 5, vm_dark)
    # 8 vermilion rail posts w/ pointed golden brass giboshi finials peeking cleanly at y=0..6
    for i in range(w // rail_p):
        px = i * rail_p + 24
        # Tiny decorative post column (y=3..6)
        c.rect(px - 3, 2, px + 3, 6, INK)
        c.rect(px - 2, 3, px + 2, 6, vm_lit)
        c.vline(px - 2, 3, 6, vm_hi)
        c.vline(px + 2, 3, 6, vm_dark)
        # Golden brass giboshi cap (pointed lotus finial at y=0..2!)
        c.rect(px - 3, 1, px + 3, 2, INK)
        c.hline(px - 2, px + 2, 2, gd_mid)
        c.hline(px - 2, px + 1, 1, gd_lit)
        c.px(px - 1, 1, gd_hi)
        c.px(px + 2, 2, gd_dark)
        c.px(px - 1, 0, INK)
        c.px(px + 1, 0, INK)
        c.px(px, 0, gd_hi)

    # 4. Warm cedar wooden garden bridge deck surface (y=6..15, solid full width!)
    plank_w = 16  # 30 x 16 = 480
    c.hline(0, w - 1, 6, INK)
    for i in range(w // plank_w):
        px0 = i * plank_w
        tone = (i * 3 + 2) % 3
        for y in range(7, 16):
            for dx in range(plank_w):
                x = px0 + dx
                if dx == 0:
                    col = INK
                elif y == 7:
                    col = cd_hi if tone != 2 else cd_lit
                elif y == 8:
                    col = cd_hi if dx < 5 else cd_lit
                elif y == 15:
                    col = cd_dark
                else:
                    grain = ((dx * 5 + y * 9 + i * 3) % 14) == 0
                    if tone == 0:
                        col = cd_lit if not grain else cd_hi
                    elif tone == 1:
                        col = cd_lit if bayer(x, y) < 0.6 else cd_mid
                    else:
                        col = cd_mid if not grain else cd_dark
                c.px(x, y, col)
        # Subtle brass peg pins near edges
        c.px(px0 + 3, 9, cd_deep)
        c.px(px0 + plank_w - 3, 13, cd_deep)

    # Generous tiny pink sakura petals scattered across the warm cedar bridge deck!
    for i in range(54):
        px = (i * 9 + rng.randint(1, 7)) % w
        py = rng.randint(7, 14)
        c.px(px, py, petal_hi if i % 3 != 0 else petal_mid)
        if i % 3 == 0:
            c.px(px + 1, py, petal_mid)
        if i % 7 == 0:
            c.px(px + 1, py + 1, petal_hi)

    # 5. Vermilion-lacquered bridge side fascia apron + brass studs + dark timber under-beams (y=16..27)
    c.hline(0, w - 1, 16, INK)
    for y in range(17, 23):
        for x in range(w):
            if y == 17:
                col = vm_hi
            elif y <= 19:
                col = vm_lit
            elif y == 20:
                col = vm_dark
            elif y == 21:
                col = vm_deep
            else:
                col = INK
            c.px(x, y, col)
    # Gilded brass ornamental bosses spaced every 20px (24 x 20 = 480)
    for bx in range(4, w, 20):
        c.rect(bx, 18, bx + 2, 20, gd_dark)
        c.rect(bx, 18, bx + 1, 19, gd_lit)
        c.px(bx, 18, gd_hi)
    # Heavy dark cedar under-beam & bracket corbels (y=23..28)
    for y in range(23, 28):
        for x in range(w):
            col = cd_mid if y == 23 else (cd_dark if y <= 25 else cd_deep)
            c.px(x, y, col)
    c.hline(0, w - 1, 28, INK)
    for bx in range(0, w, 16):
        c.rect(bx + 5, 23, bx + 10, 29, INK)
        c.rect(bx + 6, 23, bx + 9, 28, cd_dark)
        c.vline(bx + 6, 23, 27, cd_lit)
        c.hline(bx + 6, bx + 9, 23, cd_hi)

    return c.to_image()


# =============================================================================
# CHAPTER 5 — GOLDEN BELFRY
# =============================================================================


def gen_ch5_far() -> Image.Image:
    """bg_ch5_far.png (480x150): gothic cathedral needle spires, flying buttresses & glowing golden rose-window halos in crimson-violet mist."""
    w, h = 480, 150
    c = PixelCanvas(w, h, wrap_x=True)

    # Crimson-violet sunset mist palette (matching prompt)
    cv_mist_hi = hx("#9e5d7a")
    cv_mist = hx("#754468")
    cv_lit = hx("#5e385c")
    cv_mid = hx("#422545")
    cv_dark = hx("#2a1730")
    cv_deep = hx("#1f1124")

    rim_rose = hx("#e89a7d")
    rim_gold = hx("#ffd278")
    rose_core = hx("#fff6c4")
    rose_gold = hx("#ffc957")
    rose_amb = hx("#d97e38")

    # Helper for gothic needle spire with crocket bumps & golden finial cross
    def draw_gothic_spire(cx: int, tip_y: int, base_y: int, base_hw: int, lit_c: RGBA, mid_c: RGBA, dark_c: RGBA, rim: bool = True) -> None:
        # Finial cross/fish vane
        c.vline(cx, max(0, tip_y - 6), tip_y, rim_gold if rim else lit_c)
        c.hline(cx - 2, cx + 2, max(0, tip_y - 4), rim_gold if rim else lit_c)
        span = max(1, base_y - tip_y)
        for y in range(tip_y, base_y + 1):
            t = (y - tip_y) / span
            hw = int(round((t ** 1.08) * base_hw))
            for dx in range(-hw, hw + 1):
                if dx == -hw and rim:
                    col = rim_gold if t < 0.45 else rim_rose
                elif dx < -hw // 4:
                    col = lit_c
                elif dx <= hw // 3:
                    col = mid_c
                else:
                    col = dark_c
                c.px(cx + dx, y, col)
            # Ornate gothic crocket knobs marching down steep spire edges
            if y > tip_y + 6 and (y - tip_y) % 6 == 0 and hw >= 2:
                c.px(cx - hw - 1, y, rim_rose if rim else lit_c)
                c.px(cx + hw + 1, y, dark_c)

    def draw_rose_window(cx: int, cy: int, rad: int, halo_r: int) -> None:
        # Soft Bayer-dithered golden mist halo behind/around wheel (strict binary alpha!)
        for dy in range(-halo_r, halo_r + 1):
            for dx in range(-halo_r, halo_r + 1):
                d = math.hypot(dx, dy)
                if rad < d <= halo_r:
                    t = (1.0 - (d - rad) / (halo_r - rad)) ** 1.5
                    if bayer((cx + dx) % w, cy + dy) < t * 0.58:
                        c.px(cx + dx, cy + dy, rose_gold if d < rad + 4 else rim_rose)
        # Stained-glass wheel & gothic spoke tracery
        for dy in range(-rad - 1, rad + 2):
            for dx in range(-rad - 1, rad + 2):
                d = math.hypot(dx, dy)
                if rad - 0.3 <= d <= rad + 1.2:
                    c.px(cx + dx, cy + dy, cv_dark)
                elif d < rad - 0.3:
                    ang = math.atan2(dy, dx)
                    spoke = abs(math.sin(ang * 4.0)) < 0.16 and d > 2.4
                    inner_ring = abs(d - rad * 0.54) < 0.7
                    if spoke or inner_ring:
                        c.px(cx + dx, cy + dy, cv_mid)
                    elif d < rad * 0.32:
                        c.px(cx + dx, cy + dy, rose_core)
                    elif d < rad * 0.70:
                        c.px(cx + dx, cy + dy, rose_gold if bayer(cx + dx, cy + dy) < 0.8 else rose_core)
                    else:
                        c.px(cx + dx, cy + dy, rose_amb if bayer(cx + dx, cy + dy) < 0.65 else rose_gold)

    # 1. Back atmospheric distant cathedral wings & low crenellated wall (y=76..149)
    for x in range(w):
        wy = int(round(92 + periodic_wave(x, w, [(2, 7.0, 0.8), (4, 4.0, 2.1)])))
        for y in range(wy, h):
            c.px(x, y, cv_lit if y < wy + 16 else cv_mid)
    for bx in (24, 118, 362, 456):
        c.rect(bx - 12, 68, bx + 12, 120, cv_lit)
        c.vline(bx - 12, 68, 120, cv_mist_hi)
        draw_gothic_spire(bx, 34, 68, 11, cv_mist, cv_lit, cv_mid, rim=False)

    # 2. Secondary flanking cathedral transept towers (x=420 raised high for twin rose-window framing + x=64!)
    for tx, ty_shift in [(64, 8), (420, -14)]:
        c.rect(tx - 24, 62 + ty_shift, tx + 24, 134, cv_mid)
        c.rect(tx - 24, 62 + ty_shift, tx - 14, 134, cv_lit)
        c.rect(tx + 12, 62 + ty_shift, tx + 24, 134, cv_dark)
        c.vline(tx - 24, 62 + ty_shift, 115, rim_rose)
        # Flanking slender corner turret spires
        draw_gothic_spire(tx - 21, 30 + ty_shift, 62 + ty_shift, 6, cv_lit, cv_mid, cv_dark)
        draw_gothic_spire(tx + 21, 32 + ty_shift, 62 + ty_shift, 6, cv_lit, cv_mid, cv_dark, rim=False)
        # Steep triangular gable + center pinnacle
        c.poly([(tx - 17, 62 + ty_shift), (tx, 42 + ty_shift), (tx + 17, 62 + ty_shift)], cv_mid)
        c.line(tx - 17, 62 + ty_shift, tx, 42 + ty_shift, rim_rose)
        draw_gothic_spire(tx, 19 + ty_shift, 46 + ty_shift, 8, cv_lit, cv_mid, cv_dark)
        # Glowing side rose window halo!
        draw_rose_window(tx, 74 + ty_shift, 9, 15)
        # Tall glowing amber lancet slits below
        for lx in (-12, 0, 12):
            c.rect(tx + lx - 1, 91 + ty_shift, tx + lx + 1, 106 + ty_shift, rose_amb)
            c.vline(tx + lx, 92 + ty_shift, 105 + ty_shift, rose_gold)
        # Outer flying buttresses springing from transept towers
        for s in (-1, 1):
            px_out = tx + s * 39
            c.rect(px_out - 4, 72 + ty_shift, px_out + 4, 126, cv_mid if s == -1 else cv_dark)
            draw_gothic_spire(px_out, 52 + ty_shift, 72 + ty_shift, 4, cv_lit, cv_mid, cv_dark, rim=(s == -1))
            # Dual stepped flying arch struts
            for fy in (74 + ty_shift, 88 + ty_shift):
                for step in range(16):
                    t = step / 15.0
                    fx = tx + s * (23 + step)
                    ay = int(round(fy + t * 12 - math.sin(t * math.pi) * 5.0))
                    c.rect(fx, ay, fx, ay + 2, cv_mid if s == -1 else cv_dark)
                    c.px(fx, ay, rim_rose if s == -1 else cv_lit)

    # 3. Grand central gothic cathedral nave, flying buttresses & twin towering needle spires (cx=180, framed above lower gallery!)
    ccx = 180
    # Outer buttress piers + soaring arched flying buttresses
    for s in (-1, 1):
        for tier_i, (dist, top_p) in enumerate([(48, 42), (68, 54)]):
            px = ccx + s * dist
            c.rect(px - 5, top_p, px + 5, 134, cv_mid if s == -1 else cv_dark)
            if s == -1:
                c.vline(px - 5, top_p, 118, rim_rose)
            draw_gothic_spire(px, top_p - 22, top_p, 5, cv_lit, cv_mid, cv_dark, rim=(s == -1))
            inner_x = ccx + s * (32 if tier_i == 0 else 48)
            span_d = abs(px - inner_x)
            for fy in (top_p - 6, top_p + 10):
                for step in range(span_d + 1):
                    t = step / max(1, span_d)
                    fx = inner_x + s * step
                    ay = int(round(fy + t * 14 - math.sin(t * math.pi) * 6.0))
                    c.vline(fx, ay, ay + 3, cv_mid if s == -1 else cv_dark)
                    c.px(fx, ay, rim_gold if s == -1 and fy == top_p - 6 else cv_lit)

    # Central nave body
    c.rect(ccx - 34, 28, ccx + 34, 138, cv_mid)
    c.rect(ccx - 34, 28, ccx - 14, 138, cv_lit)
    c.rect(ccx + 16, 28, ccx + 34, 138, cv_dark)
    # Steep central crossing gable + slender tall needle flèche spire
    c.poly([(ccx - 18, 28), (ccx, 12), (ccx + 18, 28)], cv_mid)
    c.line(ccx - 18, 28, ccx, 12, rim_gold)
    draw_gothic_spire(ccx, 1, 16, 5, cv_lit, cv_mid, cv_dark)

    # Twin monumental facade belfry towers
    for tx, is_left in [(ccx - 29, True), (ccx + 29, False)]:
        c.rect(tx - 11, 28, tx + 11, 138, cv_mid if is_left else cv_dark)
        c.rect(tx - 11, 28, tx - 4, 138, cv_lit if is_left else cv_mid)
        c.vline(tx - 11, 28, 126, rim_gold if is_left else rim_rose)
        # Crown gallery cornices
        c.hline(tx - 12, tx + 12, 28, rim_rose)
        c.hline(tx - 12, tx + 12, 54, cv_dark)
        c.hline(tx - 12, tx + 12, 82, cv_dark)
        # Soaring main needle spire!
        draw_gothic_spire(tx, 3, 28, 10, cv_lit, cv_mid, cv_dark, rim=is_left)
        # Mini corner pinnacles
        draw_gothic_spire(tx - 10, 16, 28, 3, cv_lit, cv_mid, cv_dark, rim=is_left)
        draw_gothic_spire(tx + 10, 16, 28, 3, cv_lit, cv_mid, cv_dark, rim=False)
        # Glowing vertical gothic belfry lancets
        for wy in (35, 62, 90):
            for lx in (-4, 4):
                c.rect(tx + lx - 1, wy, tx + lx + 1, wy + 12, rose_amb)
                c.vline(tx + lx, wy + 1, wy + 11, rose_gold)

    # Grand glowing golden central rose-window halo (framed clearly above lower belfry arcade!)
    draw_rose_window(ccx, 45, 14, 24)
    # Triforium glowing golden lancet arcade beneath rose window
    for lx in range(-12, 13, 6):
        c.rect(ccx + lx - 1, 68, ccx + lx + 1, 86, rose_amb)
        c.vline(ccx + lx, 69, 85, rose_core)

    # 4. Crimson-violet misty rampart wall across bottom (solid y=110..149)
    for y in range(106, h):
        for x in range(w):
            if y < 110:
                if (x % 8) < 5:
                    c.px(x, y, cv_dark)
            elif y < 126:
                col = cv_dark if bayer(x, y) < 0.72 else cv_mid
                # Soft crimson-violet mist drift band
                if 112 <= y <= 122 and bayer(x, y) < 0.22:
                    col = cv_mist
                c.px(x, y, col)
            else:
                c.px(x, y, cv_deep if bayer(x, y) < (y - 125) / 22.0 else cv_dark)

    return c.to_image()


def gen_ch5_mid() -> Image.Image:
    """bg_ch5_mid.png (480x130): ornate sandstone bell-tower arcade, giant gleaming bronze bells, crimson-gold fish banners, amber stained glass & golden cupolas."""
    w, h = 480, 130
    c = PixelCanvas(w, h, wrap_x=True)

    # Sandstone palette (5 warm tones)
    ss_hi = hx("#f0d499")
    ss_lit = hx("#cfa063")
    ss_mid = hx("#a67442")
    ss_dark = hx("#754b2b")
    ss_deep = hx("#4a2d22")
    vault_bg = hx("#2e1a24")

    # Gleaming bronze bell palette
    bz_spec = hx("#fff4b8")
    bz_hi = hx("#f0bd4f")
    bz_mid = hx("#c28529")
    bz_dark = hx("#82501a")
    bz_deep = hx("#4d2c10")
    bz_patina = hx("#5c806c")

    # Golden cupola pinnacle palette
    gd_spec = hx("#fff7c2")
    gd_hi = hx("#ffd257")
    gd_mid = hx("#cc8a24")
    gd_dark = hx("#7d4c14")

    # Crimson-gold royal fish banner palette
    bn_hi = hx("#ed4d47")
    bn_mid = hx("#c42b33")
    bn_dark = hx("#801824")

    # Glowing amber stained-glass lancet palette
    sg_core = hx("#fff9cf")
    sg_hi = hx("#ffd45c")
    sg_mid = hx("#f09235")
    sg_red = hx("#d4533b")

    def draw_golden_cupola(cx: int, base_y: int, rx: int, ry: int, spire_h: int) -> None:
        """Ribbed gleaming golden onion/cupola dome topped with tall finial."""
        # Needle finial + orb
        c.vline(cx, max(1, base_y - ry - spire_h), base_y - ry, gd_hi)
        c.circle(cx, max(2, base_y - ry - spire_h + 3), 1, gd_spec)
        c.hline(cx - 2, cx + 2, max(2, base_y - ry - spire_h + 2), gd_hi)
        for dy in range(ry + 1):
            y = base_y - dy
            t = dy / max(1, ry)
            # Graceful baroque/onion cupola bulge
            profile = math.sin((t ** 0.72) * math.pi * 0.92 + 0.14) * (1.0 - 0.18 * (t ** 2))
            hw = max(1, int(round(rx * profile)))
            for dx in range(-hw, hw + 1):
                rib = (abs(dx) == max(1, hw // 2)) and hw >= 4
                if dx <= -max(1, hw // 2):
                    col = gd_spec if (dy > ry * 0.25 and not rib) else gd_hi
                elif dx < 1:
                    col = gd_hi if not rib else gd_mid
                elif dx < hw - 1:
                    col = gd_mid if not rib else gd_dark
                else:
                    col = gd_dark
                c.px(cx + dx, y, col)
        # Carved sandstone drum collar beneath dome
        c.rect(cx - rx - 1, base_y, cx + rx + 1, base_y + 3, ss_mid)
        c.hline(cx - rx - 1, cx + rx + 1, base_y, gd_hi)
        c.hline(cx - rx - 1, cx + rx + 1, base_y + 3, INK)

    def draw_bronze_bell(cx: int, top_y: int, bell_h: int, max_hw: int) -> None:
        """Giant gleaming bronze bell suspended from a dark oak headstock yoke."""
        # Heavy oak suspension yoke beam + iron axle straps
        c.rect(cx - max_hw - 3, top_y - 3, cx + max_hw + 3, top_y + 1, ss_deep)
        c.hline(cx - max_hw - 3, cx + max_hw + 3, top_y - 3, ss_dark)
        c.rect(cx - 5, top_y - 4, cx + 5, top_y + 2, bz_deep)
        c.hline(cx - 4, cx + 4, top_y - 4, bz_mid)
        # Hanging round clapper peeking below lip
        c.circle(cx, top_y + bell_h + 2, max(2, max_hw // 5), bz_mid)
        c.px(cx - 1, top_y + bell_h + 1, bz_spec)
        # Bell silhouette with flared sound-bow skirt
        for dy in range(bell_h):
            y = top_y + dy
            t = dy / max(1, bell_h - 1)
            if t < 0.22:
                hw = int(round(max_hw * (0.34 + t * 0.9)))
            elif t < 0.72:
                hw = int(round(max_hw * (0.54 + (t - 0.22) * 0.36)))
            else:
                # Iconic graceful outward bell skirt flare!
                ft = (t - 0.72) / 0.28
                hw = int(round(max_hw * (0.72 + 0.28 * (ft ** 1.35))))
            is_band = dy in (int(bell_h * 0.25), int(bell_h * 0.76), bell_h - 3)
            for dx in range(-hw, hw + 1):
                nx = dx / max(1, hw)
                if dx == -hw or dx == hw:
                    col = INK
                elif dy == bell_h - 1:
                    col = bz_deep
                elif is_band:
                    col = bz_patina if (dx % 3 == 0 and nx > -0.2) else (bz_spec if nx < -0.25 else bz_dark)
                else:
                    if -0.62 <= nx <= -0.24:
                        col = bz_spec if (-0.50 <= nx <= -0.34 and 0.12 < t < 0.88) else bz_hi
                    elif nx < 0.18:
                        col = bz_mid if bayer(cx + dx, y) < 0.72 else bz_hi
                    elif nx < 0.62:
                        col = bz_dark if bayer(cx + dx, y) < 0.75 else bz_mid
                    else:
                        col = bz_deep
                c.px(cx + dx, y, col)
        # Dark hollow bell mouth rim
        c.hline(cx - max_hw + 1, cx + max_hw - 1, top_y + bell_h, INK)

    def draw_stained_glass_lancet(cx: int, top_y: int, bot_y: int, hw: int) -> None:
        """Pointed gothic stained-glass window glowing warm amber with lead mullions."""
        arch_h = hw + 4
        for y in range(top_y, bot_y + 1):
            if y < top_y + arch_h:
                t = (y - top_y) / max(1, arch_h)
                cur_hw = max(0, int(round(hw * math.sin(t * math.pi * 0.5))))
            else:
                cur_hw = hw
            c.px(cx - cur_hw - 1, y, INK)
            c.px(cx + cur_hw + 1, y, INK)
            for dx in range(-cur_hw, cur_hw + 1):
                # Gothic dark lead tracery lattice
                if dx == 0 and hw >= 4:
                    col = INK
                elif (y - top_y) % 7 == 0 and y > top_y + 3:
                    col = INK
                elif y < top_y + arch_h - 1 and abs(dx) <= 1:
                    col = sg_red
                elif abs(dx) <= max(1, cur_hw // 2) and ((y - top_y) % 14 < 7):
                    col = sg_core if y < bot_y - 6 else sg_hi
                elif (abs(dx) + y) % 5 == 0:
                    col = sg_hi
                else:
                    col = sg_mid
                c.px(cx + dx, y, col)
        c.hline(cx - hw - 1, cx + hw + 1, bot_y + 1, ss_hi)

    def draw_fish_banner(cx: int, top_y: int, blen: int, hw: int, sway_sign: int = 1) -> None:
        """Fluttering crimson-and-gold royal fish banner hanging from brass crossbar."""
        # Golden crossbar & hanging finial knobs
        c.hline(cx - hw - 2, cx + hw + 2, top_y - 1, INK)
        c.hline(cx - hw - 2, cx + hw + 2, top_y, gd_hi)
        c.px(cx - hw - 2, top_y, gd_spec)
        c.px(cx + hw + 2, top_y, gd_dark)
        for dy in range(1, blen + 1):
            y = top_y + dy
            sway = int(round(math.sin(dy * 0.25) * sway_sign * (dy / max(1, blen)) * 1.6))
            # Swallowtail V-notch cut at bottom
            tail_cut = max(0, (dy - (blen - 5)) - 1) if dy > blen - 5 else 0
            for dx in range(-hw, hw + 1):
                if abs(dx) < tail_cut:
                    continue
                x = cx + dx + sway
                if dx == -hw or dx == hw or dy == blen or abs(dx) == tail_cut and tail_cut > 0:
                    col = gd_hi if dx <= 0 else gd_mid
                elif dx == -hw + 1:
                    col = bn_hi
                elif dx == hw - 1:
                    col = bn_dark
                else:
                    col = bn_mid if (dy % 5 != 0) else bn_hi
                c.px(x, y, col)
            c.px(cx - hw - 1 + sway, y, INK)
            c.px(cx + hw + 1 + sway, y, INK)
        # Tiny vertical golden royal sardine emblem stitched in banner center!
        mid_y = top_y + blen // 2 - 2
        if hw >= 4:
            for fx, fy in [
                (0, -3), (-1, -2), (0, -2), (1, -2),
                (-1, -1), (0, -1), (1, -1),
                (-1, 0), (0, 0), (1, 0),
                (0, 1), (-1, 2), (1, 2),
            ]:
                c.px(cx + fx, mid_y + fy, gd_spec if fx <= 0 and fy < 0 else gd_hi)

    def fill_sandstone(x0: int, y0: int, x1: int, y1: int, course_h: int = 7, block_w: int = 12) -> None:
        bw = max(1, x1 - x0)
        for y in range(y0, y1 + 1):
            ri = (y - y0) // course_h
            ry = (y - y0) % course_h
            for x in range(x0, x1 + 1):
                rel = (x - x0) / bw
                sx = (x - x0 + (ri & 1) * (block_w // 2)) % block_w
                if ry == 0 or sx == 0:
                    col = ss_dark if rel < 0.72 else ss_deep
                elif rel < 0.14 or (ry == 1 and rel < 0.55):
                    col = ss_hi if rel < 0.25 else ss_lit
                elif rel < 0.52:
                    col = ss_lit if bayer(x, y) < 0.72 else ss_mid
                elif rel < 0.82:
                    col = ss_mid if bayer(x, y) < 0.72 else ss_dark
                else:
                    col = ss_dark
                c.px(x, y, col)

    def carve_pointed_arch(cx: int, top_y: int, spring_y: int, bot_y: int, hw: int, erase_open: bool = True) -> None:
        arch_h = max(1, spring_y - top_y)
        for y in range(top_y, bot_y + 1):
            if y < spring_y:
                t = (y - top_y) / arch_h
                cur_hw = int(round(hw * math.sin(t * math.pi * 0.5) ** 0.82))
            else:
                cur_hw = hw
            # Carved moulded sandstone arch rim
            for r_off in range(1, 5):
                lx = cx - cur_hw - r_off
                rx = cx + cur_hw + r_off
                if r_off == 1 or r_off == 4:
                    c.px(lx, y, INK)
                    c.px(rx, y, INK)
                else:
                    c.px(lx, y, ss_hi if r_off == 2 else ss_lit)
                    c.px(rx, y, ss_dark if r_off == 2 else ss_mid)
            # Clear or fill interior vault
            for dx in range(-cur_hw, cur_hw + 1):
                if erase_open:
                    # Leave 3px dark side depth reveal on left edge of open arch!
                    if dx <= -cur_hw + 2:
                        c.px(cx + dx, y, ss_deep)
                    else:
                        c.erase(cx + dx, y)
                else:
                    c.px(cx + dx, y, vault_bg)

    # Pass 1: Draw BOTH lower connecting sandstone arcade galleries first (prevents mod 480 overlap onto tower pilasters!)
    for mod_i in range(2):
        mx = mod_i * 240
        gx0 = mx + 106
        gx1 = mx + 254
        fill_sandstone(gx0, 49, gx1, h - 1, course_h=7, block_w=12)
        # Ornate gilded top parapet balustrade & merlons (lowered 5px so far golden rose windows blaze overhead!)
        c.rect(gx0, 45, gx1, 49, ss_lit)
        c.hline(gx0, gx1, 45, ss_hi)
        c.hline(gx0, gx1, 48, gd_hi)
        c.hline(gx0, gx1, 49, INK)
        for cr_x in range(gx0 + 2, gx1 - 4, 12):
            c.rect(cr_x, 40, cr_x + 7, 45, ss_lit)
            c.hline(cr_x, cr_x + 7, 40, ss_hi)
            c.vline(cr_x + 7, 40, 45, ss_dark)
        # Small golden cupola finials flanking gallery center
        draw_golden_cupola(mx + 146, 41, 7, 10, 8)
        draw_golden_cupola(mx + 214, 41, 7, 10, 8)

        # Central open gallery carillon bell arch (at mx+180)
        gal_cx = mx + 180
        carve_pointed_arch(gal_cx, 54, 71, 101, 22, erase_open=True)
        # Low balustrade sill inside open gallery arch
        c.rect(gal_cx - 22, 97, gal_cx + 22, 103, ss_mid)
        c.hline(gal_cx - 22, gal_cx + 22, 97, ss_hi)
        for bx_o in range(-18, 19, 6):
            c.rect(gal_cx + bx_o, 99, gal_cx + bx_o + 2, 102, ss_deep)
        # Gleaming mid-sized carillon bronze bell!
        draw_bronze_bell(gal_cx, 62, 24, 13)

        # Glowing amber stained-glass lancet windows flanking gallery arch
        draw_stained_glass_lancet(mx + 130, 59, 95, 8)
        draw_stained_glass_lancet(mx + 230, 59, 95, 8)

        # Lower decorative blind niches across gallery base (y=108..129)
        for nx in (mx + 130, mx + 158, mx + 180, mx + 202, mx + 230):
            c.rect(nx - 6, 111, nx + 6, h - 1, ss_deep)
            c.hline(nx - 6, nx + 6, 110, ss_hi)

        # Royal crimson-and-gold fish banners on gallery piers
        sway_s = 1 if mod_i == 0 else -1
        draw_fish_banner(mx + 148, 60, 29, 5, sway_s)
        draw_fish_banner(mx + 212, 60, 29, 5, -sway_s)

    # Pass 2: Draw BOTH monumental soaring bell-towers cleanly in foreground (100% symmetrical across wrap!)
    for mod_i in range(2):
        mx = mod_i * 240
        tcx = mx + 60
        tx0, tx1 = tcx - 48, tcx + 48
        fill_sandstone(tx0, 29, tx1, h - 1, course_h=8, block_w=14)
        # Projecting stepped corner buttress pilasters
        for bx0, bx1 in [(tx0 - 3, tx0 + 13), (tx1 - 13, tx1 + 3)]:
            fill_sandstone(bx0, 25, bx1, h - 1, course_h=8, block_w=10)
            c.vline(bx0, 25, h - 1, INK)
            c.vline(bx1, 25, h - 1, INK)
        # Bold golden-sandstone roof cornice
        c.rect(tx0 - 4, 24, tx1 + 4, 29, ss_hi)
        c.hline(tx0 - 4, tx1 + 4, 26, gd_hi)
        c.hline(tx0 - 4, tx1 + 4, 27, gd_mid)
        c.hline(tx0 - 4, tx1 + 4, 29, INK)
        # Gilded brass frieze band at y=102..106
        c.rect(tx0 - 3, 102, tx1 + 3, 106, ss_deep)
        c.hline(tx0 - 3, tx1 + 3, 101, ss_hi)
        c.hline(tx0 - 3, tx1 + 3, 107, INK)
        for dx in range(tx0, tx1 - 2, 8):
            c.px(dx + 2, 103, gd_hi)
            c.hline(dx + 1, dx + 3, 104, gd_spec if (dx % 16 == 0) else gd_hi)
            c.px(dx + 2, 105, gd_mid)

        # Grand central golden cupola pinnacle + flanking corner cupola turrets!
        draw_golden_cupola(tcx, 22, 16, 15, 7)
        draw_golden_cupola(tx0 + 5, 22, 8, 12, 8)
        draw_golden_cupola(tx1 - 5, 22, 8, 12, 8)

        # Soaring open pointed bell-chamber arch (shows far crimson-violet spires parallaxing behind!)
        carve_pointed_arch(tcx, 34, 58, 97, 25, erase_open=True)
        # Moulded golden keystone diamond at arch apex
        c.rect(tcx - 2, 31, tcx + 2, 34, gd_hi)
        c.px(tcx, 32, gd_spec)
        # Stone balustrade rail across base of bell chamber
        c.rect(tcx - 25, 93, tcx + 25, 99, ss_mid)
        c.hline(tcx - 25, tcx + 25, 93, ss_hi)
        for bx_o in range(-21, 22, 6):
            c.rect(tcx + bx_o, 95, tcx + bx_o + 2, 98, ss_deep)

        # GIANT gleaming bronze bell suspended prominently inside tower arch!
        draw_bronze_bell(tcx, 46, 38, 18)

        # Glowing narrow amber stained-glass lancets on left/right tower pilasters
        draw_stained_glass_lancet(tx0 + 5, 42, 68, 4)
        draw_stained_glass_lancet(tx1 - 5, 42, 68, 4)

        # Royal grand crimson-and-gold fish banners draping proudly down tower piers!
        sway_s = 1 if mod_i == 0 else -1
        draw_fish_banner(tx0 + 5, 76, 34, 5, sway_s)
        draw_fish_banner(tx1 - 5, 76, 34, 5, -sway_s)

        # Lower warm glowing royal arcade windows at tower base (y=111..129)
        for lx in (tcx - 18, tcx, tcx + 18):
            draw_stained_glass_lancet(lx, 111, h - 1, 5)

    # Seamless crisp dark #1c1420 outline wrapping entire sandstone belfry skyline
    c.outline(INK)
    return c.to_image()


def gen_ch5_road() -> Image.Image:
    """bg_ch5_road.png (480x72): gilded castle parapet walkway — sunlit grass sprigs, pale-gold/terracotta bricks, brass diamond frieze & gothic blind arches."""
    w, h = 480, 72
    c = PixelCanvas(w, h, wrap_x=True)
    rng = random.Random(50503)

    # Pale-gold & warm terracotta royal masonry ramps
    gd_stone_hi = hx("#f2dba4")
    gd_stone_lit = hx("#d9b06c")
    gd_stone_mid = hx("#c9975a")
    gd_stone_sh = hx("#a36f3e")
    gd_stone_dk = hx("#734828")
    gd_stone_dp = hx("#4c2e1c")

    tc_lit = hx("#bf7a4b")
    tc_mid = hx("#9c5b36")
    tc_dk = hx("#6e3d24")

    # Brass diamond frieze ramp
    br_spec = hx("#fff6bd")
    br_hi = hx("#ffd666")
    br_mid = hx("#cc8c29")
    br_dk = hx("#7d4d16")
    frieze_bg = hx("#3d242e")

    # Gothic blind arch dark interior ramp
    ar_mid = hx("#36202c")
    ar_dk = hx("#251520")

    # Sunlit warm golden-olive grass sprig ramp
    gr_tip = hx("#c9db5c")
    gr_lit = hx("#96bf45")
    gr_mid = hx("#638f30")
    gr_dark = hx("#3b5c20")
    gr_deep = hx("#273d17")

    # 1. Fill dark mortar background below y=5
    c.rect(0, 5, w - 1, h - 1, INK)

    # 2. Carved pale-gold coping slab along top lip (y=6..14, 24 slabs x 20px = 480)
    slab_w = 20
    for i in range(w // slab_w):
        sx0 = i * slab_w
        for y in range(6, 14):
            for dx in range(slab_w):
                x = sx0 + dx
                if dx == 0:
                    col = INK
                elif y == 6 or y == 7:
                    col = gd_stone_hi
                elif y <= 10:
                    col = gd_stone_lit if (dx < slab_w - 3) else gd_stone_mid
                elif y == 11:
                    col = gd_stone_mid
                elif y == 12:
                    col = gd_stone_sh
                else:
                    col = gd_stone_dk
                c.px(x, y, col)
    c.hline(0, w - 1, 14, INK)

    # 3. Ornate brass diamond trim frieze (y=15..22, 40 diamonds x 12px = 480!)
    c.rect(0, 15, w - 1, 21, frieze_bg)
    c.hline(0, w - 1, 15, br_mid)
    c.hline(0, w - 1, 21, br_dk)
    c.hline(0, w - 1, 22, INK)
    for i in range(w // 12):
        dcx = i * 12 + 6
        # Gleaming golden brass pixel diamond!
        for dy in (-2, -1, 0, 1, 2):
            hw = 3 - abs(dy)
            for dx in range(-hw, hw + 1):
                if abs(dx) == hw:
                    col = br_hi if dy <= 0 and dx <= 0 else br_mid
                elif dy == -1 and dx <= 0:
                    col = br_spec
                elif dy <= 0:
                    col = br_hi
                else:
                    col = br_mid if dx < 1 else br_dk
                c.px(dcx + dx, 18 + dy, col)
        # Tiny gold bead dot between diamonds
        c.px(i * 12, 18, br_hi)
        c.px(i * 12 + 1, 18, br_mid)

    # 4. Carved pale-gold & warm-terracotta royal masonry bricks (y=23..71, 20 bricks x 24px = 480)
    brick_w = 24
    brick_rows = [(23, 32), (33, 42), (43, 52), (53, 62), (63, 71)]
    for ri, (y0, y1) in enumerate(brick_rows):
        off = (ri & 1) * (brick_w // 2)
        bh = y1 - y0
        for i in range(w // brick_w):
            bx0 = (i * brick_w + off) % w
            # Alternate rich pale-gold sandstone & warm terracotta royal bricks
            is_terra = ((ri + i) % 3 == 1)
            for dy in range(bh):
                y = y0 + dy
                for dx in range(1, brick_w):
                    if (dy == 0 or dy == bh - 1) and (dx == 1 or dx == brick_w - 1):
                        continue
                    x = (bx0 + dx) % w
                    if is_terra:
                        if dy == 0:
                            col = gd_stone_mid
                        elif dy == 1 or dx == 1:
                            col = tc_lit
                        elif dy == bh - 1 or dx == brick_w - 1:
                            col = tc_dk
                        else:
                            col = tc_mid if bayer(x, y) < 0.72 else tc_lit
                    else:
                        if dy == 0:
                            col = gd_stone_hi if (i % 2 == 0) else gd_stone_lit
                        elif dy == 1 or dx == 1:
                            col = gd_stone_mid if (i % 3 == 2) else gd_stone_lit
                        elif dy == bh - 1 or dx == brick_w - 1:
                            col = gd_stone_dk
                        else:
                            col = gd_stone_mid if bayer(x, y) < 0.65 else gd_stone_sh
                    c.px(x, y, col)
            # Subtle royal wear hairline cracks
            if (ri * 7 + i * 3) % 5 == 0:
                cx_k = bx0 + rng.randint(5, brick_w - 6)
                cy_k = y0 + rng.randint(2, max(2, bh - 3))
                c.px(cx_k, cy_k, gd_stone_dp)
                c.px(cx_k + 1, cy_k + 1, gd_stone_dk)

    # 5. 6 dark recessed gothic pointed blind arches (6 x 80px = 480, centered at x=40, 120, ...)
    for i in range(6):
        acx = i * 80 + 40
        top_y = 33
        spring_y = 49
        hw = 17
        arch_h = spring_y - top_y
        for y in range(top_y - 3, h):
            if y < top_y:
                cur_hw = -1
            elif y < spring_y:
                t = (y - top_y) / arch_h
                cur_hw = int(round(hw * (math.sin(t * math.pi * 0.5) ** 0.85)))
            else:
                cur_hw = hw
            if cur_hw >= 0:
                # Moulded pale-gold gothic arch rib frame
                for ro in range(1, 5):
                    lx, rx = acx - cur_hw - ro, acx + cur_hw + ro
                    if ro in (1, 4):
                        c.px(lx, y, INK)
                        c.px(rx, y, INK)
                    else:
                        c.px(lx, y, gd_stone_hi if ro == 2 else gd_stone_lit)
                        c.px(rx, y, gd_stone_sh if ro == 2 else gd_stone_dk)
                # Recessed blind arch gothic interior shadow w/ inner tracery rib
                for dx in range(-cur_hw, cur_hw + 1):
                    edge = cur_hw - abs(dx)
                    if edge <= 1 or y <= top_y + 2:
                        col = INK
                    elif dx <= -cur_hw + 4:
                        col = ar_dk
                    elif dx == 0 and y >= spring_y - 3:
                        # Slim carved central stone mullion column
                        col = gd_stone_dk if y % 4 != 0 else gd_stone_sh
                    elif (abs(dx) == 1) and y >= spring_y - 3:
                        col = INK
                    else:
                        # Subtle vertical fluted shading inside recess
                        col = ar_mid if (bayer(acx + dx, y) < 0.65 and edge > 3) else ar_dk
                    c.px(acx + dx, y, col)
        # Tiny gleaming gilded brass diamond keystone crest at pointed apex!
        c.rect(acx - 2, top_y - 4, acx + 2, top_y, INK)
        c.rect(acx - 1, top_y - 3, acx + 1, top_y - 1, br_hi)
        c.px(acx, top_y - 3, br_spec)
        c.px(acx, top_y - 1, br_mid)
        # Subtle rosette medallion tucked in upper spandrel of each recessed arch
        c.circle(acx, top_y + 9, 3, gd_stone_dk)
        c.circle(acx, top_y + 9, 2, ar_dk)
        c.px(acx, top_y + 9, br_mid)

    # 6. Lush sunlit warm golden-olive grass sprigs along top lip (y=0..8, solid full starting y=5!)
    draw_grass_rim(
        c,
        y_solid=5,
        rng=rng,
        c_tip=gr_tip,
        c_lit=gr_lit,
        c_mid=gr_mid,
        c_dark=gr_dark,
        c_deep=gr_deep,
        flower_cols=[hx("#fff2a6"), hx("#ffd15c"), hx("#ff9c70")],
        overhang_max=4,
    )

    return c.to_image()


# =============================================================================
# BOSS PORTRAITS SHEET (128x32, 4 x 32x32 frames, bounds inside x=2..29, y=2..29)
# =============================================================================


def _finalize_portrait_frame(inner: PixelCanvas, ground_x0: int, ground_x1: int) -> Image.Image:
    """Apply crisp #1c1420 1px outline, clamp flat ground at y=29, assert inside x=2..29, y=2..29."""
    # Ensure no stray pixels outside inner safe box (x=3..28, y=3..28) before 1px outline
    inner.arr[:3, :, :] = 0
    inner.arr[29:, :, :] = 0
    inner.arr[:, :3, :] = 0
    inner.arr[:, 29:, :] = 0
    outlined = add_outline(inner.to_image(), INK)
    arr = np.array(outlined, dtype=np.uint8)
    # Crisp flat storybook bust bottom edge along y=29 matching portraits_sheet.png
    arr[29, ground_x0 : ground_x1 + 1] = INK
    return Image.fromarray(arr, mode="RGBA")


def draw_portrait_king_mudslime() -> Image.Image:
    """Frame 0: King Mudslime — glossy emerald slime, grumpy brows, downturned mouth & crooked mossy gold crown w/ gem."""
    c = PixelCanvas(32, 32)

    sl_spec = hx("#f2fff7")
    sl_rim = hx("#a8ffbd")
    sl_hi = hx("#52db78")
    sl_mid = hx("#23ab56")
    sl_dark = hx("#147342")
    sl_deep = hx("#0c472d")
    bub = hx("#9ef7e3")

    cr_spec = hx("#fff4ad")
    cr_hi = hx("#f2c84b")
    cr_mid = hx("#ba892b")
    cr_dark = hx("#755119")
    moss_hi = hx("#87ad3b")
    moss_mid = hx("#5a7d29")
    moss_dk = hx("#39541b")
    gem_hi = hx("#ff85a2")
    gem_mid = hx("#e82e5c")
    gem_em = hx("#57f2a8")

    # 1. Squishy rounded glossy emerald jelly dome (x=4..27, y=11..28)
    for y in range(11, 29):
        t = (y - 11) / 17.0
        # Pear-shaped plump slime silhouette wider toward base
        hw = int(round(4.5 + 7.2 * math.sin((t ** 0.68) * math.pi * 0.62) + (0.6 if t > 0.7 else 0)))
        hw = min(11, hw)
        if y == 28:
            hw = 10
        for dx in range(-hw, hw + 1):
            x = 15 + dx if dx <= 0 else 16 + dx - 1
            x = 15 + dx
            if x < 4 or x > 27:
                continue
            nx = dx / max(1, hw)
            ny = (y - 19.5) / 9.5
            light = -0.45 * nx - 0.55 * ny
            if y >= 27:
                col = sl_deep if (dx > -4 or y == 28) else sl_dark
            elif y >= 25 and nx > 0.25:
                col = sl_deep
            elif light > 0.62:
                col = sl_rim
            elif light > 0.12:
                col = sl_hi
            elif light > -0.35:
                col = sl_mid
            else:
                col = sl_dark
            # Crisp rim bounce light along lower-left curve
            if nx < -0.76 and 16 <= y <= 25:
                col = sl_rim
            c.px(x, y, col)

    # Big glossy curved white jelly specular highlight arc (upper-left like Ch.2 art!)
    for hx_p, hy_p in [
        (10, 14), (11, 14), (12, 13), (13, 13),
        (9, 15), (10, 15), (8, 16), (8, 17),
    ]:
        c.px(hx_p, hy_p, sl_spec)
    c.px(8, 19, sl_rim)
    # Suspended tiny aqua slime bubbles & bottom reflection crescent
    c.px(23, 21, bub)
    c.px(24, 22, sl_hi)
    c.px(7, 23, bub)
    c.px(21, 25, bub)
    c.hline(9, 13, 26, sl_mid)

    # 2. Crooked mossy brass/gold crown tilted playfully to the right (x=10..26, y=3..14)
    # Dark separation shadow under tilted crown base
    for i in range(13):
        cx_b = 11 + i
        cy_b = 11 + i // 4
        c.px(cx_b, cy_b + 1, sl_deep)
        c.px(cx_b, cy_b, cr_dark)
        c.px(cx_b, cy_b - 1, cr_mid if i > 4 else cr_hi)
        c.px(cx_b, cy_b - 2, cr_hi if i < 9 else cr_mid)
        c.px(cx_b, cy_b - 3, cr_mid if i > 7 else cr_hi)
    # 3 pointed jagged crown prongs tilted gently clockwise
    prongs = [
        # Left prong
        [(11, 8), (11, 6), (11, 5), (12, 6), (12, 7), (12, 8), (13, 7), (13, 8)],
        # Tall center prong
        [(16, 8), (16, 6), (17, 4), (17, 5), (17, 6), (17, 7), (17, 8), (18, 5), (18, 6), (18, 7), (18, 8), (19, 7), (19, 8)],
        # Right prong (tilted slightly out-right)
        [(21, 9), (22, 8), (22, 9), (23, 6), (23, 7), (23, 8), (23, 9), (24, 6), (24, 7), (24, 8), (24, 9)],
    ]
    for p_idx, pts in enumerate(prongs):
        for px_p, py_p in pts:
            if p_idx == 0:
                col = cr_spec if py_p <= 6 else cr_hi
            elif p_idx == 1:
                col = cr_spec if (px_p == 17 and py_p <= 6) else (cr_hi if px_p <= 17 else cr_mid)
            else:
                col = cr_hi if py_p <= 7 else (cr_mid if px_p <= 23 else cr_dark)
            c.px(px_p, py_p, col)
    # Crisp dark separation outline seating tilted crown solidly atop bright slime head
    for i in range(13):
        cx_b = 11 + i
        cy_b = 11 + i // 4
        c.px(cx_b, cy_b + 1, INK if (i not in (10, 11)) else sl_deep)
        if i in (0, 12):
            c.px(cx_b, cy_b, INK)
    # Glowing jewels studded along crown band (central crimson lotus gem + bright emerald side gems)
    c.rect(16, 9, 18, 11, gem_mid)
    c.px(16, 9, gem_hi)
    c.px(17, 9, gem_hi)
    c.px(13, 9, gem_em)
    c.px(21, 10, gem_em)
    # Gooey mossy-olive slime drips oozing playfully down right crown edge (matching Ch.2 key art!)
    for mx, my, mc in [
        (20, 12, moss_hi), (21, 12, moss_mid), (22, 12, moss_hi), (23, 12, moss_mid),
        (21, 13, moss_hi), (21, 14, moss_mid), (21, 15, moss_dk),
        (23, 13, moss_mid), (24, 13, moss_dk), (24, 14, moss_dk),
        (12, 11, moss_hi), (13, 11, moss_mid), (13, 12, moss_dk),
    ]:
        c.px(mx, my, mc)

    # 3. Expressive grumpy face (furrowed angled brows, shiny eyes, adorable downturned frown!)
    # Eyes (left x=10..12, right x=19..21, y=18..20)
    c.rect(10, 18, 12, 20, INK)
    c.rect(19, 18, 21, 20, INK)
    c.px(10, 18, sl_spec)  # crisp left eye shine
    c.px(19, 18, sl_spec)  # crisp right eye shine
    c.px(12, 20, sl_mid)   # tiny lower cheek roundoff
    c.px(19, 20, sl_mid)
    # Thick angled grumpy eyebrows with bright mint highlight crest above!
    c.line(9, 16, 13, 18, INK)
    c.line(9, 15, 13, 17, sl_rim)
    c.line(22, 16, 18, 18, INK)
    c.line(22, 15, 18, 17, sl_rim)
    # Subtle lower eye blush-bag creases
    c.hline(10, 11, 21, sl_dark)
    c.hline(20, 21, 21, sl_dark)
    # Wide grumpy downturned frown mouth (x=12..19, y=22..24)
    c.hline(13, 18, 22, INK)
    c.hline(12, 19, 23, INK)
    c.px(12, 24, INK)
    c.px(19, 24, INK)
    c.hline(14, 17, 23, sl_deep)
    c.hline(14, 17, 24, sl_hi)  # chubby lower lip highlight!

    return _finalize_portrait_frame(c, 5, 26)


def draw_portrait_admiral_pinch() -> Image.Image:
    """Frame 1: Admiral Pinch — coral-orange smug crab boss wearing oversized gold-trimmed dark-navy pirate bicorne + raised claw."""
    c = PixelCanvas(32, 32)

    cr_spec = hx("#ffd1ab")
    cr_hi = hx("#ff996b")
    cr_lit = hx("#ff6645")
    cr_mid = hx("#e03e2b")
    cr_dark = hx("#9c221d")
    belly_hi = hx("#ffe3bd")
    belly_mid = hx("#f2bd88")

    nv_hi = hx("#4e6094")
    nv_lit = hx("#344270")
    nv_mid = hx("#232c4f")
    nv_dark = hx("#161c36")

    gd_spec = hx("#fff6bd")
    gd_hi = hx("#ffd36e")
    gd_mid = hx("#c98b27")
    gd_dark = hx("#7d4f14")

    plume_hi = hx("#ff5e66")
    plume_dk = hx("#b02030")
    white = hx("#fff9f0")

    # 1. Tiny crimson feather cockade peeking behind upper-right hat edge
    for fx, fy, fc in [
        (22, 5, plume_hi), (23, 4, plume_hi), (24, 4, plume_hi), (25, 5, plume_hi),
        (23, 5, plume_dk), (24, 5, plume_dk), (24, 6, plume_dk),
    ]:
        c.px(fx, fy, fc)

    # 2. Plump coral-orange crab shell bust (x=9..26, y=14..28)
    for y in range(14, 29):
        for x in range(8, 27):
            nx = (x - 17.5) / 8.8
            ny = (y - 21.5) / 7.5
            if nx * nx + ny * ny <= 1.0 or (y >= 24 and 9 <= x <= 25):
                if y >= 26:
                    # Admiral dark-navy brass-buttoned collar trim along bottom!
                    if 10 <= x <= 25:
                        col = nv_lit if x < 16 else (nv_mid if x < 22 else nv_dark)
                        if y == 26:
                            col = gd_hi if x < 20 else gd_mid
                        c.px(x, y, col)
                    else:
                        c.px(x, y, cr_dark)
                elif y >= 22 and abs(x - 17.5) < 6.2:
                    # Warm peach-cream crab underbelly chin
                    c.px(x, y, belly_hi if y <= 23 and x < 19 else belly_mid)
                else:
                    light = -0.35 * nx - 0.65 * ny
                    if light > 0.45:
                        col = cr_hi
                    elif light > 0.05:
                        col = cr_lit
                    elif light > -0.35:
                        col = cr_mid
                    else:
                        col = cr_dark
                    c.px(x, y, col)
    # Tiny golden brass coat buttons & dark collar center
    c.px(17, 27, INK)
    c.px(18, 27, INK)
    c.px(15, 27, gd_spec)
    c.px(20, 27, gd_hi)
    # Glossy shell highlight dots on right cheek
    c.px(22, 17, cr_hi)
    c.px(23, 18, cr_hi)
    c.px(12, 16, cr_spec)

    # 3. Smug crab face! (dark shiny eyes w/ angled coral brows + wide confident smile!)
    c.rect(13, 16, 14, 18, INK)
    c.rect(20, 16, 21, 18, INK)
    c.px(13, 16, white)
    c.px(20, 16, white)
    # Cheeky angled smug brows
    c.hline(12, 13, 15, cr_spec)
    c.px(14, 16, INK)
    c.px(15, 16, cr_dark)
    c.hline(21, 22, 15, cr_spec)
    c.px(19, 16, cr_dark)
    # Rosy warm coral cheeks + wide smug pirate grin!
    c.px(11, 19, cr_hi)
    c.px(23, 19, cr_hi)
    c.px(14, 20, INK)
    c.hline(15, 19, 21, INK)
    c.px(20, 20, INK)
    c.px(21, 19, cr_dark)  # extra sly smirk quirk on right!

    # 4. Oversized dark-navy pirate bicorne hat trimmed in gold #ffd36e (x=7..28, y=4..14, smooth double-peak clearing raised left claw!)
    for x in range(7, 29):
        dx = x - 18.0
        # Smooth sculpted pirate bicorne arch with gentle twin crown humps
        ad = abs(dx)
        top_y = int(round(4.4 + (ad / 10.5) ** 1.7 * 6.0 - (0.7 if 2.0 <= ad <= 4.5 else 0.0)))
        top_y = max(4, min(11, top_y))
        bot_y = int(round(13.6 + (ad / 11.0) ** 1.6 * 1.2 - (0.5 if ad < 3.5 else 0.0)))
        bot_y = min(14, bot_y)
        for y in range(top_y, bot_y + 1):
            is_top_trim = (y == top_y)
            is_bot_trim = (y == bot_y - 1)
            is_side_tip = ad >= 9.8
            if y == bot_y:
                col = INK
            elif is_top_trim or is_bot_trim or is_side_tip:
                col = gd_spec if (dx < -1 and y <= 7) else (gd_hi if dx < 5 else gd_mid)
                if y == bot_y - 1 and dx > 5:
                    col = gd_dark
            else:
                if dx < -3 and y < 10:
                    col = nv_hi
                elif dx < 3:
                    col = nv_lit if y < 11 else nv_mid
                elif dx < 7:
                    col = nv_mid
                else:
                    col = nv_dark
            c.px(x, y, col)
    # Dark inner braid contrast accent
    for x in range(9, 27):
        ad = abs(x - 18.0)
        top_y = max(4, min(11, int(round(4.4 + (ad / 10.5) ** 1.7 * 6.0 - (0.7 if 2.0 <= ad <= 4.5 else 0.0)))))
        if top_y + 1 < 13:
            c.px(x, top_y + 1, gd_mid if ad < 7.5 else gd_dark)
    # Gleaming golden anchor emblem centered on bicorne front!
    for ex, ey, ec in [
        (18, 7, gd_spec), (17, 8, gd_hi), (18, 8, gd_spec), (19, 8, gd_hi),
        (18, 9, gd_hi), (16, 10, gd_mid), (17, 10, gd_hi), (18, 10, gd_hi), (19, 10, gd_mid), (20, 10, gd_mid),
    ]:
        c.px(ex, ey, ec)
    # Dark brow shadow cast by brim right above eyes
    c.hline(10, 25, 14, INK)

    # 5. Raised cute coral-orange snapping pincer claw hoisted cleanly on the left (x=3..9, y=15..26, sharp silhouette gap from hat!)
    claw_arm = [(8, 25), (9, 25), (7, 24), (8, 24), (6, 23), (7, 23), (6, 22), (7, 22)]
    for ax, ay in claw_arm:
        c.px(ax, ay, cr_mid if ax > 6 else cr_lit)
    c.ellipse(5.8, 20.5, 2.7, 2.8, cr_lit)
    # Crisp curved snapping claw blades w/ distinct dark V-notch gap
    for px_c, py_c, col_c in [
        (4, 15, cr_spec), (4, 16, cr_spec), (5, 16, cr_hi),
        (3, 17, cr_spec), (4, 17, cr_hi), (5, 17, cr_lit),
        (3, 18, cr_hi), (4, 18, cr_lit), (5, 18, cr_mid),
        (3, 19, cr_hi), (4, 19, cr_lit),
        # Right inner stubby pincer thumb
        (8, 17, cr_hi), (7, 18, cr_lit), (8, 18, cr_mid), (7, 19, cr_mid), (8, 19, cr_dark),
        # Clear crisp dark V-gap between pincer blades
        (6, 16, TRANSPARENT), (6, 17, INK), (6, 18, INK), (6, 19, INK),
        # Specular shine + lower shade on claw palm
        (4, 20, cr_spec), (4, 21, cr_hi), (7, 21, cr_dark), (7, 22, cr_dark), (8, 21, cr_dark),
    ]:
        c.px(px_c, py_c, col_c)
    # Crisp 1px ink outline isolating raised claw from crab cheek behind it
    c.vline(9, 17, 23, INK)
    c.px(8, 16, INK)

    return _finalize_portrait_frame(c, 7, 25)


def draw_portrait_ronin_raccoon() -> Image.Image:
    """Frame 2: Ronin Raccoon — plump raccoon samurai wearing wide woven straw kasa hat, brow shadow, dark mask, sly smirk & indigo haori."""
    c = PixelCanvas(32, 32)

    # Woven straw kasa palette
    ks_spec = hx("#fff0b3")
    ks_hi = hx("#f0c265")
    ks_mid = hx("#c48f3d")
    ks_dark = hx("#8c5e24")
    ks_deep = hx("#4d3018")
    knot_red = hx("#d93b3b")
    knot_hi = hx("#ff756b")

    # Cozy raccoon fur + bandit mask + cream muzzle palette
    fur_hi = hx("#b89c86")
    fur_mid = hx("#8c715e")
    fur_dark = hx("#5e493d")
    mask_mid = hx("#36272c")
    mask_dk = hx("#24191e")
    muz_hi = hx("#fff5e6")
    muz_mid = hx("#e3cfb3")
    muz_dk = hx("#b89f84")
    eye_gold = hx("#ffe375")
    white = hx("#ffffff")

    # Dark indigo samurai haori collar + cream kimono V
    hr_hi = hx("#4d5d8f")
    hr_mid = hx("#303b63")
    hr_dark = hx("#1f2642")
    kim_hi = hx("#fff6e3")
    kim_sh = hx("#d1c2a9")
    sash_r = hx("#c9343a")

    # 1. Dark indigo samurai haori shoulders & folded collar (x=5..26, y=22..28)
    for y in range(22, 29):
        hw = 7 + (y - 22)
        hw = min(11, hw)
        for dx in range(-hw, hw + 1):
            x = 16 + dx
            if x < 5 or x > 26:
                continue
            # Draped shoulder lighting
            if dx < -3:
                col = hr_hi if y < 26 else hr_mid
            elif dx < 4:
                col = hr_mid
            else:
                col = hr_dark
            c.px(x, y, col)
    # Crisp kimono V undershirt & diagonal folded indigo haori lapels
    c.poly([(12, 23), (19, 23), (16, 28)], kim_hi)
    c.px(17, 25, kim_sh)
    c.px(16, 27, kim_sh)
    c.line(10, 23, 14, 28, hr_hi, thick=2)
    c.line(12, 23, 15, 28, INK)
    c.line(21, 23, 17, 28, hr_mid, thick=2)
    c.line(19, 23, 16, 28, INK)
    # Tiny crimson neck cord tassel accent
    c.hline(14, 17, 28, sash_r)
    c.px(15, 28, knot_hi)

    # 2. Plump fluffy raccoon head (x=7..24, y=13..23)
    c.ellipse(15.5, 18.2, 8.2, 5.2, fur_mid)
    # Cute fluffy pointed cheek tufts on left & right!
    for tx, ty, tc in [
        (6, 19, fur_hi), (7, 18, fur_hi), (7, 19, fur_hi), (7, 20, fur_mid),
        (25, 19, fur_dark), (24, 18, fur_mid), (24, 19, fur_mid), (24, 20, fur_dark),
        (8, 21, fur_mid), (23, 21, fur_dark),
    ]:
        c.px(tx, ty, tc)
    # Shading on lower jaw & lit left cheek rim
    for y in range(15, 23):
        for x in range(8, 24):
            if c.is_solid(x, y):
                if x <= 10 and y <= 19:
                    c.px(x, y, fur_hi)
                elif x >= 21 or y >= 22:
                    c.px(x, y, fur_dark)

    # Classic dark espresso raccoon bandit mask patches around both eyes!
    c.ellipse(11.3, 17.5, 3.3, 2.2, mask_mid)
    c.ellipse(19.8, 17.5, 3.3, 2.2, mask_mid)
    c.hline(13, 18, 16, mask_dk)  # bridge connecting mask under hat brow shadow
    c.hline(9, 13, 19, mask_dk)
    c.hline(18, 22, 19, mask_dk)

    # Soft dark brow shadow cast across top forehead by wide straw kasa brim!
    c.hline(8, 23, 14, mask_dk)
    c.hline(8, 23, 15, INK)
    for x in range(9, 23, 2):
        c.px(x, 16, mask_dk)

    # Cool sharp gleaming eyes peering out from under the straw hat shadow!
    c.rect(10, 17, 12, 18, INK)
    c.rect(19, 17, 21, 18, INK)
    c.px(11, 17, white)
    c.px(10, 17, eye_gold)
    c.px(20, 17, white)
    c.px(19, 17, eye_gold)

    # Fluffy pale-cream raccoon muzzle w/ tiny dark nose & sly sideways smirk!
    c.ellipse(15.5, 20.6, 4.0, 2.6, muz_hi)
    c.hline(13, 18, 22, muz_mid)
    c.hline(14, 17, 23, muz_dk)
    c.px(19, 20, muz_mid)
    # Dark button nose (x=15..16, y=19)
    c.rect(15, 19, 16, 19, INK)
    c.px(15, 19, mask_mid)
    c.px(16, 19, INK)
    c.px(15, 20, INK)
    # Sly cool sideways smirk tilting up on the right!
    c.hline(14, 17, 21, INK)
    c.px(18, 20, INK)
    c.px(13, 21, muz_dk)

    # 3. Wide golden-tan woven straw KASA hat (x=3..28, y=4..14) — crisp iconic conical triangle!
    peak_x = 15.5
    peak_y = 4
    brim_y = 13
    for y in range(peak_y, brim_y + 1):
        t = (y - peak_y) / (brim_y - peak_y)
        # Slightly convex flared Japanese ronin kasa profile spanning full safe width x=3..28!
        hw = 1.5 + (t ** 0.90) * 11.4
        x0 = max(3, int(round(peak_x - hw)))
        x1 = min(28, int(round(peak_x + hw)))
        for x in range(x0, x1 + 1):
            nx = (x - peak_x) / max(1.0, hw)
            # Diagonal radial woven straw ribs + concentric ring lines!
            ray_angle = (x - peak_x) / max(1.2, (y - peak_y + 1.5))
            is_rib = abs((ray_angle * 4.2) - round(ray_angle * 4.2)) < 0.16
            is_ring = y in (7, 10)
            if y == brim_y:
                col = ks_dark if nx < 0.35 else ks_deep
            elif is_ring:
                col = ks_mid if nx < -0.1 else ks_dark
            elif nx < -0.35:
                col = ks_spec if (not is_rib and y < 11) else ks_hi
            elif nx < 0.08:
                col = ks_hi if not is_rib else ks_mid
            elif nx < 0.55:
                col = ks_mid if not is_rib else ks_dark
            else:
                col = ks_dark if not is_rib else ks_deep
            c.px(x, y, col)
    # Underside dark brim lip & crimson top knot finial
    c.hline(3, 28, 14, INK)
    c.hline(5, 26, 13, ks_deep)
    c.hline(14, 17, 4, knot_red)
    c.px(15, 3, knot_hi)
    c.px(16, 3, knot_red)
    # Tiny crisp woven straw brim stitch highlights
    for bx in range(4, 27, 4):
        c.px(bx, 12, ks_hi if bx < 16 else ks_mid)

    return _finalize_portrait_frame(c, 5, 26)


def draw_portrait_emperor_seagull() -> Image.Image:
    """Frame 3: Emperor Seagull — pompous white seagull w/ yellow beak, half-lidded eyes, crimson velvet/ermine collar & tall jeweled gold sardine crown."""
    c = PixelCanvas(32, 32)

    # White gull plumage ramp
    wh_spec = hx("#ffffff")
    wh_lit = hx("#f0f4fa")
    wh_mid = hx("#c4cfe0")
    wh_dark = hx("#8b99b2")
    lid_col = hx("#adb9cc")

    # Yellow curved gull beak + classic red spot
    bk_spec = hx("#fff4a8")
    bk_hi = hx("#ffd64f")
    bk_mid = hx("#e8a825")
    bk_dark = hx("#a86a14")
    bk_spot = hx("#d93636")

    # Royal crimson velvet cape & ermine fur collar
    cp_hi = hx("#e03846")
    cp_mid = hx("#a61d2b")
    cp_dark = hx("#63101d")
    erm_hi = hx("#fffaf0")
    erm_sh = hx("#d6c8b6")

    # Tall jeweled golden sardine crown
    gd_spec = hx("#fff7bd")
    gd_hi = hx("#ffd44f")
    gd_mid = hx("#cf8d1f")
    gd_dark = hx("#824d0f")
    gem_ruby = hx("#ff3358")
    gem_ruby_hi = hx("#ff9eb0")
    gem_turq = hx("#4ae8e0")

    # 1. Regal high-backed crimson velvet collar/cape framing chest (x=6..27, y=20..28)
    for y in range(21, 29):
        for x in range(7, 28):
            if y == 21 and x < 19:
                continue
            if y == 22 and x < 12:
                continue
            if x <= 12 or x >= 24:
                col = cp_hi if (x <= 10 or (x == 25 and y < 26)) else (cp_mid if x < 26 else cp_dark)
            else:
                col = cp_mid if y < 27 else cp_dark
            c.px(x, y, col)
    # High dramatic velvet collar flared up behind gull's neck on right!
    c.poly([(22, 18), (27, 17), (27, 25), (21, 25)], cp_mid)
    c.line(23, 18, 27, 17, gd_hi)
    c.vline(27, 18, 27, cp_dark)
    c.vline(26, 18, 26, cp_hi)
    # Gold cape trim along bottom edge
    c.hline(7, 27, 28, gd_mid)
    c.hline(8, 20, 28, gd_hi)

    # 2. Plump snooty white seagull head & puffed chest (facing 3/4 left like Baron Crow!)
    c.ellipse(17.2, 16.5, 6.2, 6.0, wh_lit)
    # Puffed royal chest extending down behind ermine collar
    c.ellipse(17.0, 23.2, 6.4, 4.2, wh_lit)
    # Fluffy plumage shading (bright snow top-left, cool dove-blue right/back)
    for y in range(11, 26):
        for x in range(11, 24):
            if c.is_solid(x, y):
                nx = (x - 16.5) / 6.2
                ny = (y - 16.0) / 6.2
                if nx < -0.25 and ny < 0.25:
                    c.px(x, y, wh_spec)
                elif nx > 0.52 or (ny > 0.45 and nx > 0.2):
                    c.px(x, y, wh_dark)
                elif nx > 0.20:
                    c.px(x, y, wh_mid)
    # Fluffy white cheek ruff feathers sticking slightly back-right
    c.px(23, 17, wh_mid)
    c.px(24, 18, wh_lit)
    c.px(23, 19, wh_dark)

    # 3. Fluffy white ermine fur collar mantle w/ tiny black ermine spots + gold/ruby clasp!
    for x in range(9, 25):
        cy_e = 23 + (1 if abs(x - 16.5) < 4 else 0)
        c.px(x, cy_e - 1, INK)
        c.px(x, cy_e, erm_hi)
        c.px(x, cy_e + 1, erm_hi if x < 19 else erm_sh)
        c.px(x, cy_e + 2, erm_sh)
        c.px(x, cy_e + 3, INK if (x % 3 == 0) else cp_dark)
    for ex in (11, 14, 20, 23):
        c.px(ex, 24, INK)
    # Gleaming central royal gold medallion clasp with ruby center!
    c.rect(15, 24, 18, 27, gd_dark)
    c.rect(15, 24, 17, 26, gd_hi)
    c.px(15, 24, gd_spec)
    c.rect(16, 25, 17, 26, gem_ruby)
    c.px(16, 25, gem_ruby_hi)

    # 4. Prominent golden-yellow curved gull beak pointing left (x=3..12, y=14..19)
    beak_rows = [
        (14, 6, 12),
        (15, 4, 12),
        (16, 3, 12),
        (17, 3, 12),
        (18, 5, 12),
        (19, 7, 11),
    ]
    for y, x0, x1 in beak_rows:
        for x in range(x0, x1 + 1):
            if y == 14:
                col = bk_spec if x <= 9 else bk_hi
            elif y == 15:
                col = bk_spec if x <= 7 else bk_hi
            elif y == 16:
                col = bk_hi if x <= 9 else bk_mid
            elif y == 17:
                col = INK if x >= 4 else bk_dark  # snooty closed beak smirk line!
            elif y == 18:
                col = bk_spot if x in (5, 6) else bk_mid  # iconic gull red gonys spot!
            else:
                col = bk_dark
            c.px(x, y, col)
    # Hooked beak tip & nostril slit + slight upturned pompous mouth corner
    c.px(3, 18, bk_dark)
    c.px(8, 15, bk_dark)
    c.px(12, 16, INK)

    # 5. Dramatic half-lidded aristocratic eyes!
    # Main front-side eye (x=13..17, y=14..17)
    c.rect(14, 15, 17, 17, wh_spec)
    c.rect(14, 16, 16, 17, INK)
    c.px(14, 16, wh_spec)  # razor-sharp snooty glint!
    # Heavy disdainful half-closed pale-slate upper eyelid & dark lash line!
    c.hline(13, 17, 14, lid_col)
    c.hline(13, 17, 15, INK)
    c.px(18, 14, wh_dark)  # raised smug eyebrow wing
    c.px(13, 13, wh_mid)
    # Subtle lower eye bag crease for peak pompousness
    c.hline(14, 16, 18, wh_mid)

    # 6. Tall jeweled GOLDEN SARDINE CROWN perched atop head (x=10..27, y=3..12)!
    # Crown base band wrapping head slightly tilted
    c.rect(11, 9, 23, 11, gd_mid)
    c.hline(11, 22, 9, gd_hi)
    c.hline(11, 18, 10, gd_hi)
    c.hline(11, 23, 12, INK)
    c.hline(11, 23, 11, gd_dark)
    # Tall regal pointed gold crown prongs (y=3..9)
    prong_cols = [
        (11, 6, 9, gd_spec), (12, 5, 9, gd_spec), (13, 7, 9, gd_hi),
        (15, 7, 9, gd_hi), (16, 4, 9, gd_spec), (17, 3, 9, gd_spec), (18, 5, 9, gd_hi), (19, 7, 9, gd_mid),
        (21, 5, 9, gd_hi), (22, 4, 9, gd_hi), (23, 6, 9, gd_mid),
    ]
    for px_p, y0, y1, top_c in prong_cols:
        for y in range(y0, y1 + 1):
            c.px(px_p, y, top_c if y <= y0 + 2 else (gd_hi if px_p < 19 else gd_mid))
    # Subtle dark velvet crown cushion peeking between prongs
    c.rect(14, 7, 14, 8, cp_mid)
    c.rect(20, 7, 20, 8, cp_dark)
    # Iconic forked golden SARDINE tail-fin flaring behind right of crown!
    for fx, fy, fc in [
        (24, 9, gd_mid), (24, 10, gd_dark),
        (25, 8, gd_hi), (25, 9, gd_hi), (25, 10, gd_mid),
        (26, 7, gd_spec), (26, 8, gd_hi), (26, 11, gd_mid),
        (27, 6, gd_spec), (27, 7, gd_hi), (27, 11, gd_dark),
    ]:
        c.px(fx, fy, fc)
    # Tiny sardine nose & eye on front-left of crown band!
    c.px(10, 10, gd_spec)
    c.px(10, 11, gd_mid)
    c.px(12, 10, INK)
    # Sparkling jewels (center ruby + flanking turquoise gems)
    c.rect(16, 9, 18, 11, gem_ruby)
    c.px(16, 9, gem_ruby_hi)
    c.px(14, 10, gem_turq)
    c.px(20, 10, gem_turq)

    # Finalize bust first, then stamp 2 subtle gold-rimmed royal glint sparkles inside x=2..29, y=2..29!
    img = _finalize_portrait_frame(c, 7, 27)
    arr = np.array(img, dtype=np.uint8)
    for sx, sy in [(6, 6), (27, 3)]:
        if 2 <= sx <= 29 and 2 <= sy <= 29:
            arr[sy, sx] = wh_spec
            for ox, oy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                if 2 <= sx + ox <= 29 and 2 <= sy + oy <= 29 and arr[sy + oy, sx + ox, 3] == 0:
                    arr[sy + oy, sx + ox] = gd_hi
    return Image.fromarray(arr, mode="RGBA")


def gen_boss_portraits_sheet() -> Image.Image:
    """boss_portraits_sheet.png (128x32): 4 x 32x32 boss bust dialogue portraits."""
    sheet = Image.new("RGBA", (128, 32), TRANSPARENT)
    frames = [
        draw_portrait_king_mudslime(),
        draw_portrait_admiral_pinch(),
        draw_portrait_ronin_raccoon(),
        draw_portrait_emperor_seagull(),
    ]
    for idx, fr in enumerate(frames):
        sheet.paste(fr, (idx * 32, 0))
    return sheet


# =============================================================================
# VERIFICATION & COMPOSITED BATTLE-SCENE PREVIEW SHEET
# =============================================================================


EXPECTED_ASSETS: Dict[str, Tuple[Path, Tuple[int, int]]] = {
    "bg_ch2_far.png": (BG_DIR / "bg_ch2_far.png", (480, 150)),
    "bg_ch2_mid.png": (BG_DIR / "bg_ch2_mid.png", (480, 130)),
    "bg_ch2_road.png": (BG_DIR / "bg_ch2_road.png", (480, 72)),
    "bg_ch3_far.png": (BG_DIR / "bg_ch3_far.png", (480, 150)),
    "bg_ch3_mid.png": (BG_DIR / "bg_ch3_mid.png", (480, 130)),
    "bg_ch3_road.png": (BG_DIR / "bg_ch3_road.png", (480, 72)),
    "bg_ch4_far.png": (BG_DIR / "bg_ch4_far.png", (480, 150)),
    "bg_ch4_mid.png": (BG_DIR / "bg_ch4_mid.png", (480, 130)),
    "bg_ch4_road.png": (BG_DIR / "bg_ch4_road.png", (480, 72)),
    "bg_ch5_far.png": (BG_DIR / "bg_ch5_far.png", (480, 150)),
    "bg_ch5_mid.png": (BG_DIR / "bg_ch5_mid.png", (480, 130)),
    "bg_ch5_road.png": (BG_DIR / "bg_ch5_road.png", (480, 72)),
    "boss_portraits_sheet.png": (SPRITES_DIR / "boss_portraits_sheet.png", (128, 32)),
}


def verify_all() -> None:
    """Verify exact pixel dimensions, strict binary alpha {0, 255}, grounding & portrait bounds."""
    for name, (path, (ew, eh)) in EXPECTED_ASSETS.items():
        if not path.exists():
            raise AssertionError(f"Missing generated file: {path}")
        img = Image.open(path)
        if img.mode != "RGBA":
            raise AssertionError(f"{name}: expected RGBA, got {img.mode}")
        if img.size != (ew, eh):
            raise AssertionError(f"{name}: expected {(ew, eh)}, got {img.size}")
        arr = np.array(img, dtype=np.uint8)
        alphas = set(np.unique(arr[:, :, 3]).tolist())
        if not alphas.issubset({0, 255}):
            raise AssertionError(f"{name}: non-binary alpha values found: {sorted(alphas)[:12]}")
        # Check bottom row coverage on parallax layers (no gap between stacked layers!)
        if name.startswith("bg_ch"):
            bot_solid = int((arr[eh - 1, :, 3] == 255).sum())
            if bot_solid != ew:
                raise AssertionError(f"{name}: bottom row has {ew - bot_solid} transparent pixels")
        if name == "boss_portraits_sheet.png":
            for i in range(4):
                fr = arr[:, i * 32 : (i + 1) * 32, 3] > 0
                ys, xs = np.where(fr)
                if len(xs) == 0:
                    raise AssertionError(f"Portrait frame {i} is empty!")
                if xs.min() < 2 or xs.max() > 29 or ys.min() < 2 or ys.max() > 29:
                    raise AssertionError(
                        f"Portrait frame {i} exceeds safe x=2..29, y=2..29: "
                        f"x={xs.min()}..{xs.max()}, y={ys.min()}..{ys.max()}"
                    )
        kb = path.stat().st_size / 1024.0
        print(f"  [OK] {name:<26} {ew}x{eh} RGBA  alpha={sorted(alphas)}  {kb:5.1f} KB")


def make_bayer_sky(preset: str, w: int = 480, h: int = 210) -> Image.Image:
    """Replicates src/fx/BayerSky.ts exact stop palettes for truthful BattleScene preview."""
    stops_map = {
        "sunset": [(176, 67, 112), (221, 104, 108), (244, 152, 104), (249, 198, 122), (255, 238, 184)],
        "day": [(76, 145, 198), (114, 180, 218), (164, 212, 230), (216, 238, 232), (248, 245, 220)],
        "dusk": [(92, 54, 104), (152, 74, 114), (209, 106, 102), (238, 158, 106), (248, 212, 148)],
        "sakura": [(136, 92, 156), (198, 124, 168), (242, 168, 190), (252, 208, 208), (255, 240, 224)],
        "aqueduct_warm": [(178, 162, 122), (214, 192, 140), (238, 214, 158), (250, 231, 182), (255, 245, 208)],
    }
    stops = stops_map[preset]
    seg = len(stops) - 1
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    for y in range(h):
        t = min(0.9999, y / max(1, h - 1))
        sc = t * seg
        idx = int(sc)
        frac = sc - idx
        c0 = stops[idx]
        c1 = stops[min(seg, idx + 1)]
        row_b = BAYER_4X4[y & 3]
        for x in range(w):
            pick = c1 if frac > row_b[x & 3] else c0
            arr[y, x] = (pick[0], pick[1], pick[2], 255)
    img = Image.fromarray(arr, mode="RGBA")
    # Sun disc matching BayerSky.ts (62% x, 74% y)
    draw = ImageDraw.Draw(img)
    sx, sy = int(w * 0.62), int(h * 0.74)
    draw.ellipse((sx - 13, sy - 13, sx + 13, sy + 13), fill=(255, 249, 220, 255))
    return img


def roll_x(img: Image.Image, shift: int) -> Image.Image:
    arr = np.roll(np.array(img, dtype=np.uint8), shift, axis=1)
    return Image.fromarray(arr, mode="RGBA")


def build_preview() -> Path:
    """Build artifacts/sprint12_parallax_preview.png with full BattleScene composites, +240px seam test & 4x boss portraits."""
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    chapters = [
        (2, "CH.2 MOSSY AQUEDUCT (day sky)", "day", 0),
        (3, "CH.3 SUNSET HARBOR (sunset sky)", "sunset", 1),
        (4, "CH.4 SAKURA BRIDGE (sakura sky)", "sakura", 2),
        (5, "CH.5 GOLDEN BELFRY (dusk sky)", "dusk", 3),
    ]

    clouds_path = BG_DIR / "castle_clouds.png"
    clouds = Image.open(clouds_path).convert("RGBA") if clouds_path.exists() else None
    cats_path = SPRITES_DIR / "cats_sheet.png"
    hats_path = SPRITES_DIR / "hats_sheet.png"
    bosses_path = SPRITES_DIR / "bosses_sheet.png"
    mochi = Image.open(cats_path).convert("RGBA").crop((0, 0, 32, 32)) if cats_path.exists() else None
    helm = Image.open(hats_path).convert("RGBA").crop((0, 0, 32, 32)) if hats_path.exists() else None
    bosses_img = Image.open(bosses_path).convert("RGBA") if bosses_path.exists() else None

    pad = 14
    hdr = 22
    panel_w, panel_h = 480, 270
    row_h = panel_h + hdr + pad
    portrait_band_h = 196
    canvas_w = pad * 3 + panel_w * 2
    canvas_h = pad + len(chapters) * row_h + portrait_band_h + pad

    sheet = Image.new("RGBA", (canvas_w, canvas_h), (24, 18, 28, 255))
    draw = ImageDraw.Draw(sheet)

    def composite_chapter(ch_id: int, sky_preset: str, shift: int, boss_row: int, show_actors: bool) -> Image.Image:
        frame = Image.new("RGBA", (480, 270), (24, 18, 28, 255))
        sky = make_bayer_sky(sky_preset, 480, 210)
        frame.alpha_composite(sky, (0, 0))
        if clouds is not None:
            cl = roll_x(clouds, shift) if shift else clouds
            frame.alpha_composite(cl, (0, 0), source=(0, 3, 480, 110))
        far = Image.open(BG_DIR / f"bg_ch{ch_id}_far.png").convert("RGBA")
        mid = Image.open(BG_DIR / f"bg_ch{ch_id}_mid.png").convert("RGBA")
        road = Image.open(BG_DIR / f"bg_ch{ch_id}_road.png").convert("RGBA")
        if shift:
            far = roll_x(far, shift)
            mid = roll_x(mid, shift)
            road = roll_x(road, shift)
        # Exact BattleScene.ts vertical placement (GROUND_Y = 200):
        # far centered y=132 -> top=57; mid centered y=144 -> top=79; road centered y=234 -> top=198
        frame.alpha_composite(far, (0, 57))
        frame.alpha_composite(mid, (0, 79))
        frame.alpha_composite(road, (0, 198))
        if show_actors:
            if mochi is not None:
                frame.alpha_composite(mochi, (118, 174))
            if helm is not None:
                frame.alpha_composite(helm, (118, 174))
            if bosses_img is not None:
                boss = bosses_img.crop((0, boss_row * 36, 36, (boss_row + 1) * 36))
                frame.alpha_composite(boss, (326, 170))
        return frame

    for row_idx, (ch_id, title, sky_preset, boss_row) in enumerate(chapters):
        ry = pad + row_idx * row_h
        lx = pad
        rx = pad * 2 + panel_w
        draw.text((lx, ry + 4), f"{title}  [0px normal + Mochi/Boss @ GROUND_Y=200]", fill=(255, 236, 196, 255))
        draw.text((rx, ry + 4), f"CH.{ch_id} +240px WRAP SEAM TEST  (v seam at x=240 v)", fill=(166, 232, 224, 255))

        left_comp = composite_chapter(ch_id, sky_preset, 0, boss_row, show_actors=True)
        right_comp = composite_chapter(ch_id, sky_preset, 240, boss_row, show_actors=False)
        sheet.paste(left_comp, (lx, ry + hdr))
        sheet.paste(right_comp, (rx, ry + hdr))

        # Subtle outer border & tiny x=240 seam indicator ticks outside the shifted image
        draw.rectangle((lx - 1, ry + hdr - 1, lx + panel_w, ry + hdr + panel_h), outline=(92, 74, 98, 255))
        draw.rectangle((rx - 1, ry + hdr - 1, rx + panel_w, ry + hdr + panel_h), outline=(92, 74, 98, 255))
        sx = rx + 240
        draw.polygon([(sx, ry + hdr - 2), (sx - 4, ry + hdr - 7), (sx + 4, ry + hdr - 7)], fill=(255, 110, 120, 255))
        draw.polygon([(sx, ry + hdr + panel_h + 1), (sx - 4, ry + hdr + panel_h + 6), (sx + 4, ry + hdr + panel_h + 6)], fill=(255, 110, 120, 255))

    # Bottom band: boss_portraits_sheet.png at 4x zoom on BOTH warm parchment wooden frames & dark checkerboard!
    py_band = pad + len(chapters) * row_h + 6
    draw.text(
        (pad, py_band),
        "boss_portraits_sheet.png (128x32) @ 4x ZOOM -- [0] King Mudslime  [1] Admiral Pinch  [2] Ronin Raccoon  [3] Emperor Seagull",
        fill=(255, 236, 196, 255),
    )
    bp = Image.open(SPRITES_DIR / "boss_portraits_sheet.png").convert("RGBA")
    bp_4x = bp.resize((512, 128), Image.Resampling.NEAREST)

    # A. Dark checkerboard left panel
    ck_x, ck_y = pad, py_band + 22
    for cy in range(0, 128, 8):
        for cx in range(0, 512, 8):
            col = (44, 34, 52, 255) if ((cx // 8 + cy // 8) % 2 == 0) else (58, 46, 68, 255)
            draw.rectangle((ck_x + cx, ck_y + cy, ck_x + cx + 7, ck_y + cy + 7), fill=col)
    sheet.alpha_composite(bp_4x, (ck_x, ck_y))
    for i in range(4):
        fx = ck_x + i * 128
        draw.rectangle((fx, ck_y, fx + 127, ck_y + 127), outline=(120, 98, 132, 255))
    labels = ["0: King Mudslime", "1: Admiral Pinch", "2: Ronin Raccoon", "3: Emperor Seagull"]
    for i, lb in enumerate(labels):
        draw.text((ck_x + i * 128 + 8, ck_y + 132), lb, fill=(210, 198, 222, 255))

    # B. Warm parchment wooden frame right panel (plus 1:1 native strip + Baron Crow / Mochi ref!)
    pm_x, pm_y = ck_x + 530, py_band + 22
    for i in range(4):
        fx = pm_x + i * 106
        draw.rectangle((fx, pm_y, fx + 99, pm_y + 99), fill=(112, 72, 44, 255), outline=(28, 20, 32, 255))
        draw.rectangle((fx + 3, pm_y + 3, fx + 96, pm_y + 96), fill=(243, 228, 198, 255), outline=(74, 46, 28, 255))
        fr = bp.crop((i * 32, 0, (i + 1) * 32, 32)).resize((96, 96), Image.Resampling.NEAREST)
        sheet.alpha_composite(fr, (fx + 2, pm_y + 2))
    draw.text((pm_x, pm_y + 105), "Warm parchment (#f3e4c6) frame @ 3x + native 1x & Ref (Mochi / Baron Crow):", fill=(235, 218, 186, 255))
    # Native 1x strip on parchment
    draw.rectangle((pm_x, pm_y + 122, pm_x + 131, pm_y + 157), fill=(243, 228, 198, 255), outline=(92, 62, 38, 255))
    sheet.alpha_composite(bp, (pm_x + 2, pm_y + 124))
    ref_p = SPRITES_DIR / "portraits_sheet.png"
    if ref_p.exists():
        rp = Image.open(ref_p).convert("RGBA")
        mochi_p = rp.crop((0, 0, 32, 32)).resize((32, 32), Image.Resampling.NEAREST)
        crow_p = rp.crop((96, 0, 128, 32)).resize((32, 32), Image.Resampling.NEAREST)
        draw.rectangle((pm_x + 148, pm_y + 122, pm_x + 219, pm_y + 157), fill=(243, 228, 198, 255), outline=(92, 62, 38, 255))
        sheet.alpha_composite(mochi_p, (pm_x + 152, pm_y + 124))
        sheet.alpha_composite(crow_p, (pm_x + 184, pm_y + 124))

    out_path = ARTIFACTS_DIR / "sprint12_parallax_preview.png"
    sheet.convert("RGB").save(out_path, optimize=True)
    print(f"  [PREVIEW] Wrote {out_path} ({sheet.size[0]}x{sheet.size[1]})")
    return out_path


def generate_all() -> None:
    BG_DIR.mkdir(parents=True, exist_ok=True)
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)

    generators = [
        (BG_DIR / "bg_ch2_far.png", gen_ch2_far),
        (BG_DIR / "bg_ch2_mid.png", gen_ch2_mid),
        (BG_DIR / "bg_ch2_road.png", gen_ch2_road),
        (BG_DIR / "bg_ch3_far.png", gen_ch3_far),
        (BG_DIR / "bg_ch3_mid.png", gen_ch3_mid),
        (BG_DIR / "bg_ch3_road.png", gen_ch3_road),
        (BG_DIR / "bg_ch4_far.png", gen_ch4_far),
        (BG_DIR / "bg_ch4_mid.png", gen_ch4_mid),
        (BG_DIR / "bg_ch4_road.png", gen_ch4_road),
        (BG_DIR / "bg_ch5_far.png", gen_ch5_far),
        (BG_DIR / "bg_ch5_mid.png", gen_ch5_mid),
        (BG_DIR / "bg_ch5_road.png", gen_ch5_road),
        (SPRITES_DIR / "boss_portraits_sheet.png", gen_boss_portraits_sheet),
    ]
    print("Generating Sprint 12 parallax layers (12) + boss portraits sheet (1)...")
    for path, fn in generators:
        img = fn()
        img.save(path, optimize=True)
    print("Verifying strict dimensions, binary alpha {0, 255}, grounding & bounds...")
    verify_all()


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Sprint 12 bespoke biome parallax layers & boss portraits.")
    parser.add_argument("--preview", action="store_true", help="Also build artifacts/sprint12_parallax_preview.png")
    args = parser.parse_args()
    generate_all()
    if args.preview:
        build_preview()


if __name__ == "__main__":
    main()
