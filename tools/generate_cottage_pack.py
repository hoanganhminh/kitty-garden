#!/usr/bin/env python3
"""
Deterministic 16-bit Cozy Cat Cottage Furniture Pack Generator (Sprint 20 / GOAL-19)
for Kitty Garden: Whiskers & Waves.

Generates:
  public/assets/sprites/cottage_furniture.png  --  288 x 96 RGBA (6 x 2 grid of 48x48 cells)

Strict technical guarantees:
  - Exact dimensions: 288 x 96 RGBA
  - Strict binary alpha: unique alpha values strictly in {0, 255} (zero partial transparency)
  - Transparent pixels zeroed to (0, 0, 0, 0)
  - Crisp 1px cardinal outline in signature #1c1420 (INK)
  - Zero pixels touching cell edges x=0, x=47, y=0, y=47
  - Floor-standing frames grounded strictly with lowest opaque pixel at y=44
  - Wall-mounted frames (6: polaroid_wall, 7: fish_plaque) centered vertically near y=24
  - Palette harmonized with decor_sheet_2.png and structures_sheet.png

Exact 12-frame layout (index = row * 6 + col):
  Row 0: 0 kotatsu, 1 cat_tree, 2 fireplace, 3 aquarium, 4 bookshelf, 5 tea_stove
  Row 1: 6 polaroid_wall, 7 fish_plaque, 8 monstera, 9 floor_lamp, 10 yarn_chest, 11 nap_basket

Usage:
  py tools/generate_cottage_pack.py            # generate, strictly verify & write 3x preview
  py tools/generate_cottage_pack.py --no-preview
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
from typing import Callable, Sequence

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ARTIFACTS_DIR = ROOT / "artifacts"

CELL = 48
COLS = 6
ROWS = 2
SHEET_W = CELL * COLS  # 288
SHEET_H = CELL * ROWS  # 96
GROUND_Y = 44

RGBA = tuple[int, int, int, int]
TRANSPARENT: RGBA = (0, 0, 0, 0)
INK: RGBA = (28, 20, 32, 255)       # #1c1420 signature dark pixel outline
INK_SOFT: RGBA = (48, 34, 52, 255)  # warm interior crease line

BAYER_4X4 = (
    (0, 8, 2, 10),
    (12, 4, 14, 6),
    (3, 11, 1, 9),
    (15, 7, 13, 5),
)


def hx(code: str, a: int = 255) -> RGBA:
    s = code.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def bayer_pick(x: int, y: int, t: float, c0: RGBA, c1: RGBA) -> RGBA:
    th = (BAYER_4X4[y & 3][x & 3] + 0.5) / 16.0
    return c1 if t > th else c0


def bayer_ramp(x: int, y: int, t: float, ramp: Sequence[RGBA]) -> RGBA:
    n = len(ramp) - 1
    if n <= 0:
        return ramp[0]
    t = max(0.0, min(0.9999, t))
    sc = t * n
    i = int(sc)
    return bayer_pick(x, y, sc - i, ramp[i], ramp[min(n, i + 1)])


# ==============================================================================
# SHARED KITTY GARDEN HARMONIZED PALETTE RAMPS (4-6 hue-shifted tones each)
# ==============================================================================

WALNUT = [hx("#2c1917"), hx("#4a2b22"), hx("#6e4230"), hx("#965f42"), hx("#bd835c"), hx("#deb085")]
CEDAR = [hx("#381d17"), hx("#613223"), hx("#8f4d31"), hx("#bf7145"), hx("#e39b64"), hx("#f7c692")]
LACQUER = [hx("#2e1518"), hx("#542220"), hx("#82382b"), hx("#b05638"), hx("#d97e4e"), hx("#f2b179")]
OAK = [hx("#472b19"), hx("#754926"), hx("#a87038"), hx("#d69c51"), hx("#f2c879")]
WICKER = [hx("#452916"), hx("#754723"), hx("#ab7034"), hx("#d99c4a"), hx("#f5c871"), hx("#fce2a4")]
SISAL = [hx("#543b24"), hx("#856039"), hx("#b58a55"), hx("#dbb579"), hx("#f5d9a4")]

STONE = [hx("#34373e"), hx("#52575e"), hx("#767d80"), hx("#a0a6a1"), hx("#c9cec3"), hx("#e3e6dc")]
BRICK = [hx("#4d1e1d"), hx("#7d3028"), hx("#ad4835"), hx("#d46848"), hx("#ed916b"), hx("#faba96")]
CLAY = [hx("#4d201c"), hx("#80352a"), hx("#b55138"), hx("#de754e"), hx("#f5a073"), hx("#ffc7a1")]

CORAL = [hx("#691c2a"), hx("#a62d3b"), hx("#d94c4e"), hx("#f57c6c"), hx("#ffb59c")]
ROSE = [hx("#692a3d"), hx("#a3435b"), hx("#d6697e"), hx("#f29aa7"), hx("#ffd1d6")]
CREAM = [hx("#786352"), hx("#a88f75"), hx("#d4bc9a"), hx("#f0dec0"), hx("#fff4de"), hx("#ffffff")]
PLUSH = [hx("#7d6958"), hx("#a8917b"), hx("#cfb99e"), hx("#ebdac0"), hx("#fcf1dc")]

BRASS = [hx("#593311"), hx("#915919"), hx("#c98824"), hx("#f2be38"), hx("#ffd95e"), hx("#fff4b0")]
GOLD_FISH = [hx("#6e3e0f"), hx("#9e5f18"), hx("#c98824"), hx("#ebb234"), hx("#ffd54a"), hx("#fff3a8"), hx("#ffffff")]
IRON = [hx("#1d1a24"), hx("#2e2a38"), hx("#494454"), hx("#6b6778"), hx("#9492a3"), hx("#c2c2d1")]

WATER = [
    hx("#103242"), hx("#184a5e"), hx("#216278"), hx("#2c7b8f"),
    hx("#419fb0"), hx("#5ec0c9"), hx("#94e0de"), hx("#dafaf5"),
]
MONSTERA = [hx("#142b21"), hx("#1f4730"), hx("#2f6b40"), hx("#49914e"), hx("#72ba5c"), hx("#a6de78"), hx("#d4f2a7")]
KELP = [hx("#1c3d29"), hx("#32663a"), hx("#539448"), hx("#82c45a"), hx("#b8e67e")]
MATCHA = [hx("#213d2a"), hx("#3a6940"), hx("#609958"), hx("#8ec775"), hx("#c3eb9d")]

BLUE_GLAZE = [hx("#1a385e"), hx("#2b5d91"), hx("#4788c2"), hx("#78b8e8"), hx("#bde4ff")]
TURQ = [hx("#144952"), hx("#21767c"), hx("#38abac"), hx("#6cd9d0"), hx("#b8f5eb")]
LAVENDER = [hx("#473063"), hx("#714f96"), hx("#9e76c9"), hx("#cbacf0"), hx("#ebd9ff")]
TABBY = [hx("#692a14"), hx("#a3471c"), hx("#d97129"), hx("#f59f45"), hx("#ffd182")]
LANTERN = [hx("#a3662e"), hx("#cf8b40"), hx("#f2b963"), hx("#ffd078"), hx("#ffe094"), hx("#fff6d1"), hx("#fffef2")]
CORK = [hx("#57361e"), hx("#82542f"), hx("#a87344"), hx("#c9945d"), hx("#e3b57d")]
EMBER = [hx("#4a161a"), hx("#96241f"), hx("#db522a"), hx("#ffa338"), hx("#ffe875")]


# ==============================================================================
# PIXEL CANVAS (strict binary alpha, integer-grid crisp primitives)
# ==============================================================================

class PixelCanvas:
    """Crisp integer-grid RGBA pixel canvas enforcing strict binary alpha {0, 255}."""

    def __init__(self, w: int = CELL, h: int = CELL) -> None:
        self.w = w
        self.h = h
        self.arr = np.zeros((h, w, 4), dtype=np.uint8)

    def px(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            self.arr[y, x] = color

    def erase(self, x: int, y: int) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            self.arr[y, x] = (0, 0, 0, 0)

    def px_if_empty(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h and self.arr[y, x, 3] == 0:
            self.arr[y, x] = color

    def px_if_filled(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h and self.arr[y, x, 3] > 127:
            self.arr[y, x] = color

    def is_opaque(self, x: int, y: int) -> bool:
        return 0 <= x < self.w and 0 <= y < self.h and bool(self.arr[y, x, 3] > 127)

    def rect(self, x: int, y: int, w: int, h: int, color: RGBA) -> None:
        x0 = max(0, x)
        y0 = max(0, y)
        x1 = min(self.w, x + w)
        y1 = min(self.h, y + h)
        if x0 < x1 and y0 < y1:
            self.arr[y0:y1, x0:x1] = color

    def hline(self, x0: int, x1: int, y: int, color: RGBA) -> None:
        if y < 0 or y >= self.h:
            return
        if x1 < x0:
            x0, x1 = x1, x0
        x0 = max(0, x0)
        x1 = min(self.w - 1, x1)
        if x0 <= x1:
            self.arr[y, x0:x1 + 1] = color

    def vline(self, x: int, y0: int, y1: int, color: RGBA) -> None:
        if x < 0 or x >= self.w:
            return
        if y1 < y0:
            y0, y1 = y1, y0
        y0 = max(0, y0)
        y1 = min(self.h - 1, y1)
        if y0 <= y1:
            self.arr[y0:y1 + 1, x] = color

    def line(self, x0: int, y0: int, x1: int, y1: int, color: RGBA) -> None:
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            self.px(x0, y0, color)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, color: RGBA) -> None:
        if rx <= 0 or ry <= 0:
            return
        x0 = max(0, int(math.floor(cx - rx - 1)))
        x1 = min(self.w - 1, int(math.ceil(cx + rx + 1)))
        y0 = max(0, int(math.floor(cy - ry - 1)))
        y1 = min(self.h - 1, int(math.ceil(cy + ry + 1)))
        for yy in range(y0, y1 + 1):
            dy = (yy - cy) / ry
            for xx in range(x0, x1 + 1):
                dx = (xx - cx) / rx
                if dx * dx + dy * dy <= 1.0:
                    self.arr[yy, xx] = color

    def poly(self, pts: Sequence[tuple[int, int]], color: RGBA) -> None:
        if len(pts) < 3:
            return
        ys = [p[1] for p in pts]
        y_min = max(0, min(ys))
        y_max = min(self.h - 1, max(ys))
        n = len(pts)
        for yy in range(y_min, y_max + 1):
            inter: list[float] = []
            for i in range(n):
                x1, y1 = pts[i]
                x2, y2 = pts[(i + 1) % n]
                if y1 == y2:
                    continue
                if (y1 <= yy < y2) or (y2 <= yy < y1):
                    inter.append(x1 + (yy - y1) * (x2 - x1) / (y2 - y1))
            inter.sort()
            for i in range(0, len(inter) - 1, 2):
                xa = max(0, int(math.ceil(inter[i] - 0.5)))
                xb = min(self.w - 1, int(math.floor(inter[i + 1] + 0.5)))
                if xa <= xb:
                    self.arr[yy, xa:xb + 1] = color

    def blit(self, src: "PixelCanvas", ox: int = 0, oy: int = 0) -> None:
        sx0 = max(0, -ox)
        sy0 = max(0, -oy)
        sx1 = min(src.w, self.w - ox)
        sy1 = min(src.h, self.h - oy)
        if sx0 >= sx1 or sy0 >= sy1:
            return
        patch = src.arr[sy0:sy1, sx0:sx1]
        dst = self.arr[oy + sy0:oy + sy1, ox + sx0:ox + sx1]
        mask = patch[:, :, 3] > 127
        dst[mask] = patch[mask]

    def outline(self, color: RGBA = INK) -> "PixelCanvas":
        """Apply crisp 4-neighbor cardinal 1px dark outline around opaque pixels."""
        a = self.arr[:, :, 3] > 127
        up = np.zeros_like(a)
        down = np.zeros_like(a)
        left = np.zeros_like(a)
        right = np.zeros_like(a)
        up[1:, :] = a[:-1, :]
        down[:-1, :] = a[1:, :]
        left[:, 1:] = a[:, :-1]
        right[:, :-1] = a[:, 1:]
        ring = (up | down | left | right) & (~a)
        self.arr[ring] = color
        return self

    def shift(self, dx: int, dy: int) -> "PixelCanvas":
        if dx == 0 and dy == 0:
            return self
        out = np.zeros_like(self.arr)
        sx0 = max(0, -dx)
        sy0 = max(0, -dy)
        sx1 = min(self.w, self.w - dx)
        sy1 = min(self.h, self.h - dy)
        if sx0 < sx1 and sy0 < sy1:
            out[sy0 + dy:sy1 + dy, sx0 + dx:sx1 + dx] = self.arr[sy0:sy1, sx0:sx1]
        self.arr = out
        return self

    def ground_and_center(self, target_bottom_y: int = GROUND_Y, center_x: float = 23.5) -> "PixelCanvas":
        ys, xs = np.where(self.arr[:, :, 3] > 127)
        if len(ys) == 0:
            return self
        dy = target_bottom_y - int(ys.max())
        cur_cx = 0.5 * (int(xs.min()) + int(xs.max()))
        dx = int(round(center_x - cur_cx))
        return self.shift(dx, dy)

    def center_wall(self, center_x: float = 23.5, center_y: float = 23.5) -> "PixelCanvas":
        ys, xs = np.where(self.arr[:, :, 3] > 127)
        if len(ys) == 0:
            return self
        cur_cx = 0.5 * (int(xs.min()) + int(xs.max()))
        cur_cy = 0.5 * (int(ys.min()) + int(ys.max()))
        return self.shift(int(round(center_x - cur_cx)), int(round(center_y - cur_cy)))

    def bbox(self) -> tuple[int, int, int, int]:
        ys, xs = np.where(self.arr[:, :, 3] > 127)
        return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())

    def to_image(self) -> Image.Image:
        a = self.arr[:, :, 3]
        self.arr[:, :, 3] = np.where(a >= 128, 255, 0).astype(np.uint8)
        self.arr[self.arr[:, :, 3] == 0] = 0
        return Image.fromarray(self.arr, mode="RGBA")


# ==============================================================================
# HELPER DRAW ROUTINES
# ==============================================================================

def draw_yarn_ball(
    c: PixelCanvas,
    cx: float,
    cy: float,
    r: float,
    ramp: Sequence[RGBA],
    tilt: int = 1,
    rim_outline: bool = True,
) -> None:
    """Plump round yarn ball with wound-thread diagonal highlight/crease wraps."""
    x0 = max(1, int(math.floor(cx - r - 1)))
    x1 = min(c.w - 2, int(math.ceil(cx + r + 1)))
    y0 = max(1, int(math.floor(cy - r - 1)))
    y1 = min(c.h - 2, int(math.ceil(cy + r + 1)))
    for yy in range(y0, y1 + 1):
        dy = yy - cy
        for xx in range(x0, x1 + 1):
            dx = xx - cx
            d2 = dx * dx + dy * dy
            if d2 <= r * r:
                d = math.sqrt(d2) / max(0.5, r)
                # Upper-left soft spherical shading
                lum = 0.58 - (dx / r) * 0.34 - (dy / r) * 0.38
                if d > 0.82 and (dx > 0 or dy > 0):
                    lum -= 0.22
                # Curved wound yarn strands (two crossing sets of coils)
                w1 = math.sin((dy * 1.35 + dx * tilt * 0.72) * 1.15)
                w2 = math.sin((dx * 1.1 - dy * tilt * 0.85) * 1.05)
                strand = w1 if (dx * tilt + dy < 1.2) else w2
                if strand < -0.58:
                    col = ramp[0]
                elif strand > 0.62 and lum > 0.35:
                    col = ramp[-1] if lum > 0.66 else ramp[-2]
                else:
                    col = bayer_ramp(xx, yy, lum, ramp[:-1] if lum < 0.72 else ramp)
                if rim_outline and d > 0.88 and dy > 0.35 * r:
                    col = ramp[0]
                c.px(xx, yy, col)
    # Crisp bright wound highlight dot near upper-left
    hx_p = int(round(cx - r * 0.36))
    hy_p = int(round(cy - r * 0.38))
    c.px(hx_p, hy_p, ramp[-1])


def draw_sisal_post(c: PixelCanvas, x0: int, x1: int, y0: int, y1: int) -> None:
    """Cylindrical scratching post wrapped in diagonal twisted sisal hemp rope."""
    w = max(1, x1 - x0)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            rel = (x - x0) / float(w)
            rope_groove = ((y + (x - x0) // 2) % 2 == 0)
            if y == y0:
                col = SISAL[0]  # under-platform cast shadow
            elif rel < 0.28:
                col = SISAL[4] if rope_groove else SISAL[2]
            elif rel < 0.55:
                col = SISAL[3] if rope_groove else SISAL[1]
            elif rel < 0.82:
                col = SISAL[2] if rope_groove else SISAL[1]
            else:
                col = SISAL[0]
            c.px(x, y, col)


def draw_monstera_leaf(
    c: PixelCanvas,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    angle_deg: float,
    ramp: Sequence[RGBA],
    light_bias: float = 0.0,
    splits: Sequence[float] = (-0.28, 0.26),
    draw_midrib: bool = True,
    edge_sep: RGBA | None = None,
) -> None:
    """Iconic heart-shaped fenestrated (split-leaf) Monstera blade with optional dark inner separation rim."""
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    pad = int(math.ceil(max(rx, ry) + 2))
    x0 = max(2, int(math.floor(cx - pad)))
    x1 = min(c.w - 3, int(math.ceil(cx + pad)))
    y0 = max(2, int(math.floor(cy - pad)))
    y1 = min(c.h - 3, int(math.ceil(cy + pad)))
    tmp = PixelCanvas(c.w, c.h)
    for yy in range(y0, y1 + 1):
        for xx in range(x0, x1 + 1):
            dx = xx - cx
            dy = yy - cy
            # Local coords: u = across width, v = -1 (stem base notch) to +1 (pointed leaf tip)
            u = (dx * ca + dy * sa) / max(1.0, rx)
            v = (-dx * sa + dy * ca) / max(1.0, ry)
            taper = 1.0 - 0.42 * max(0.0, v) ** 1.45
            heart_notch = 0.38 * math.exp(-((u * 3.0) ** 2)) if v < 0 else 0.0
            dist = (u / max(0.24, taper)) ** 2 + ((v + heart_notch) ** 2)
            if dist > 1.0:
                continue
            # Carve bold, unmistakable side fenestration splits reaching deep toward midrib!
            au = abs(u)
            carved = False
            for sv in splits:
                v_line = sv + au * 0.26
                if au > 0.34 and abs(v - v_line) < 0.195:
                    carved = True
                    break
            if carved:
                continue
            # Upper-left sunlit directional leaf shading + crisp central fold!
            lum = 0.50 + light_bias - (dx / max(2.0, rx)) * 0.30 - (dy / max(2.0, ry)) * 0.34
            lum += 0.11 if u < 0 else -0.11
            if dist > 0.78 and (dx > 0.1 or dy > 0.2):
                lum -= 0.22
            col = bayer_ramp(xx, yy, lum, ramp)
            if draw_midrib and au < 0.16 and -0.62 < v < 0.78:
                col = ramp[-1] if light_bias >= 0.08 else ramp[max(0, len(ramp) - 2)]
            elif dist > 0.82 and (dy < -0.5 or dx < -0.5) and light_bias >= 0.02:
                col = ramp[-1] if light_bias >= 0.10 else ramp[-2]
            tmp.px(xx, yy, col)
    # Paint crisp dark separation line ONLY where this leaf overlaps already-drawn opaque pixels!
    if edge_sep is not None:
        a = tmp.arr[:, :, 3] > 127
        up = np.zeros_like(a)
        down = np.zeros_like(a)
        left = np.zeros_like(a)
        right = np.zeros_like(a)
        up[1:, :] = a[:-1, :]
        down[:-1, :] = a[1:, :]
        left[:, 1:] = a[:, :-1]
        right[:, :-1] = a[:, 1:]
        ring = (up | down | left | right) & (~a) & (c.arr[:, :, 3] > 127)
        c.arr[ring] = edge_sep
    c.blit(tmp)


# ==============================================================================
# ROW 0: FRAMES 0..5 (FLOOR-STANDING, GROUNDED AT y=44)
# ==============================================================================

def frame_0_kotatsu() -> PixelCanvas:
    """0: kotatsu — low warm cedar kotatsu w/ coral-cream plaid quilt, matcha tea set & peeking orange cat tail!"""
    c = PixelCanvas()

    # 1. Quilted draped coral-terracotta & cream plaid blanket (x=6..40, y=27..43)
    # Soft ruffled puddle skirt on floor at y=43
    for y in range(27, 44):
        t = (y - 27) / 16.0
        # Gentle trapezoidal flare outward as the heavy duvet cascades onto the floor
        x0 = int(round(10.0 - (t ** 0.82) * 4.2))
        x1 = int(round(37.0 + (t ** 0.82) * 3.8))
        for x in range(x0, x1 + 1):
            # Subtle scalloped bottom puddle folds
            fold_wave = math.sin((x - 7) * 0.68)
            if y == 43 and fold_wave < -0.68 and 10 <= x <= 36:
                continue
            # Dark cozy gap under front-right corner where cat tail peeks out!
            if 30 <= x <= 36 and y >= 40 and ((x - 33) ** 2) / 11.0 + ((y - 43) ** 2) / 9.5 <= 1.0:
                c.px(x, y, hx("#24141d"))
                continue
            # Side faces slope away from light
            is_left_side = x < x0 + int(3 + t * 2)
            is_right_side = x > x1 - int(4 + t * 2)
            # Vertical soft duvet pleat modulation
            pleat = math.sin((x - 23.5) * 0.72)
            in_valley = pleat < -0.52 and y >= 31
            in_ridge = pleat > 0.55 and not is_right_side and y >= 30

            # Classic warm coral-terracotta & cream PLAID quilt pattern (bold horizontal + vertical checks!)
            px_u = int(round((x - 23.5) * (1.0 - t * 0.14) + 24))
            py_v = y - 27
            v_cream = (px_u % 7) in (0, 1)
            h_cream = py_v in (6, 7, 12)
            v_dark = (px_u % 7) == 4
            h_dark = py_v in (9,)
            if v_cream and h_cream:
                # Crisp bright cream woven intersection square!
                col = CREAM[5] if (in_ridge or is_left_side) else (CREAM[2] if (is_right_side or in_valley) else CREAM[4])
            elif v_cream:
                if is_right_side or in_valley:
                    col = CREAM[1]
                elif is_left_side or in_ridge:
                    col = CREAM[4]
                else:
                    col = CREAM[3]
            elif h_cream:
                if is_right_side or in_valley:
                    col = CREAM[1] if py_v == 6 else CORAL[3]
                elif is_left_side or in_ridge:
                    col = CREAM[4]
                else:
                    col = CREAM[3] if py_v in (6, 12) else CORAL[4]
            elif v_dark or h_dark:
                # Deep crimson-terracotta plaid overcheck pinstripe!
                col = CORAL[0] if (is_right_side or in_valley or (v_dark and h_dark)) else CORAL[1]
            else:
                # Rich coral-terracotta quilt field
                if is_right_side:
                    col = CORAL[0] if x >= x1 - 2 else CORAL[1]
                elif in_valley:
                    col = CORAL[1]
                elif in_ridge or is_left_side:
                    col = CORAL[3]
                else:
                    col = CORAL[2]
            # Deep cozy cast shadow tucked under the overhanging tabletop slab
            if y <= 30:
                col = CORAL[0] if not v_cream else CREAM[1]
            elif y == 31 and not in_ridge:
                col = CORAL[1] if not v_cream else CREAM[2]
            # Subtle bottom quilt piping hem & floor occlusion shadow
            if y == 43 or (y == 42 and fold_wave < -0.55):
                col = CORAL[0]
            elif y == 42 and not is_right_side:
                col = CREAM[2] if not in_valley else CREAM[1]
            c.px(x, y, col)

    # Extra crisp vertical fold crease accents on duvet skirt
    for fx in (12, 20, 29):
        c.vline(fx, 31, 41, CORAL[0])

    # 2. Cute plump striped ORANGE TABBY CAT TAIL peeking out from under right side! (x=31..42, y=36..43)
    tail_spine = [
        (32, 42, 1.4), (34, 42, 1.6), (36, 42, 1.7), (38, 41, 1.7),
        (40, 40, 1.6), (41, 38, 1.5), (41, 36, 1.4),
    ]
    # Dark separation groove against coral quilt so tail pops crisply!
    for tx, ty, tr in tail_spine:
        c.ellipse(tx, ty, tr + 0.7, tr + 0.6, INK)
    for idx, (tx, ty, tr) in enumerate(tail_spine):
        is_stripe = idx in (1, 3, 5)
        is_tip = idx == 6
        if is_tip:
            c.ellipse(tx, ty, tr, tr, CREAM[4])
            c.px(tx - 1, ty, CREAM[5])
        elif is_stripe:
            c.ellipse(tx, ty, tr, tr, TABBY[1])
            c.px(tx, ty - 1, TABBY[2])
        else:
            c.ellipse(tx, ty, tr, tr, TABBY[3])
            c.px(tx, ty - 1, TABBY[4])
            c.px(tx, ty + 1, TABBY[1])
    c.hline(33, 37, 43, TABBY[0])

    # 3. Glossy varnished warm cedar/lacquer tabletop slab (2.5D trapezoid x=8..39, y=21..30)
    top_pts = [(11, 21), (36, 21), (39, 28), (8, 28)]
    c.poly(top_pts, LACQUER[3])
    # Smooth gradient + border inlay across top plane
    for y in range(21, 29):
        t = (y - 21) / 7.0
        lx = int(round(11 - t * 3))
        rx = int(round(36 + t * 3))
        for x in range(lx, rx + 1):
            if y == 21:
                col = LACQUER[5]
            elif y == 22:
                col = LACQUER[4] if x < 31 else LACQUER[3]
            elif x == lx or x == lx + 1:
                col = LACQUER[4]
            elif x == rx or x == rx - 1:
                col = LACQUER[1]
            elif y == 28:
                col = LACQUER[2]
            else:
                # Subtle horizontal varnished cedar grain & recessed miter border
                in_border = (y in (23, 27) and lx + 3 <= x <= rx - 3) or (x in (lx + 3, rx - 3) and 23 <= y <= 27)
                if in_border:
                    col = LACQUER[2]
                else:
                    col = LACQUER[4] if (y <= 24 and (x + y * 3) % 7 != 0) else LACQUER[3]
            c.px(x, y, col)
    # Glossy diagonal lacquer varnish specular streaks on upper-left & mid-right!
    for s in range(4):
        c.px(13 + s, 26 - s, LACQUER[5])
        c.px(14 + s, 26 - s, hx("#ffd6ad") if s in (1, 2) else LACQUER[5])
    for s in range(3):
        c.px(32 + s, 25 - s, LACQUER[5])

    # Thick front bevelled tabletop edge fascia (y=28..30)
    c.hline(8, 39, 28, LACQUER[2])
    c.hline(8, 39, 29, LACQUER[1])
    c.hline(9, 38, 30, INK)
    c.hline(9, 18, 28, LACQUER[4])  # subtle bright front-left bevel catchlight

    # 4. Tiny sage ceramic MATCHA TEAPOT + 2 teacups on top of tabletop!
    # Subtle soft drop shadow under teapot & cups
    c.ellipse(17.5, 25.5, 4.2, 1.4, LACQUER[0])
    c.ellipse(25.5, 25.8, 2.2, 1.0, LACQUER[0])
    c.ellipse(31.0, 24.4, 2.1, 0.9, LACQUER[0])

    # Curved bamboo arched handle over teapot (x=15..19, y=16..20)
    c.hline(15, 19, 17, OAK[2])
    c.hline(16, 18, 16, OAK[3])
    c.vline(15, 17, 20, OAK[2])
    c.vline(19, 17, 20, OAK[1])
    c.px(15, 17, OAK[4])
    # Dark interior separation behind handle arch
    c.hline(16, 18, 18, TRANSPARENT)  # keep tiny clean handle arch gap!

    # Plump sage ceramic teapot body (cx=17, cy=22.6)
    c.ellipse(17.0, 22.8, 3.6, 2.6, MATCHA[1])
    c.ellipse(16.4, 22.2, 2.7, 1.9, MATCHA[2])
    c.ellipse(15.6, 21.6, 1.5, 1.1, MATCHA[3])
    c.px(15, 21, MATCHA[4])  # glossy ceramic specular glint!
    c.hline(15, 19, 20, MATCHA[3])  # lid rim
    c.px(17, 19, MATCHA[4])         # tiny teapot lid knob
    c.hline(15, 19, 25, MATCHA[0])  # base shadow
    # Delicate pouring spout pointing right toward teacups!
    c.line(20, 23, 22, 21, MATCHA[2])
    c.px(21, 21, MATCHA[3])
    c.px(22, 20, MATCHA[4])
    c.px(21, 23, MATCHA[0])

    # Teacup 1 (front-center x=24..27, y=22..25) on tiny walnut saucer
    c.hline(23, 28, 25, WALNUT[1])
    c.rect(24, 23, 4, 2, CREAM[3])
    c.vline(24, 23, 24, CREAM[5])
    c.vline(27, 23, 24, CREAM[1])
    c.hline(24, 27, 22, CREAM[4])
    c.hline(25, 26, 22, MATCHA[3])  # warm green matcha inside cup!
    c.hline(24, 27, 25, CREAM[0])

    # Teacup 2 (back-right x=29..32, y=21..24) on tiny walnut saucer
    c.hline(28, 33, 24, WALNUT[1])
    c.rect(29, 22, 4, 2, CREAM[3])
    c.vline(29, 22, 23, CREAM[5])
    c.vline(32, 22, 23, CREAM[1])
    c.hline(29, 32, 21, CREAM[4])
    c.hline(30, 31, 21, MATCHA[3])
    c.hline(29, 32, 24, CREAM[0])

    c.outline(INK)
    # Re-sharpen crisp dark outline around teapot rim against handle gap if needed
    c.ground_and_center(GROUND_Y, 23.5)
    return c


def frame_1_cat_tree() -> PixelCanvas:
    """1: cat_tree — 3-tier cozy cat tower w/ sisal posts, cat-ear cubby, dangling teal fish toy & rose top bed!"""
    c = PixelCanvas()

    # 1. Sturdy walnut wood base slab (x=9..37, y=38..43)
    c.poly([(11, 38), (35, 38), (37, 41), (9, 41)], WALNUT[4])
    c.hline(11, 35, 38, WALNUT[5])
    c.hline(10, 36, 39, WALNUT[4])
    c.hline(10, 36, 40, WALNUT[3])
    c.rect(9, 41, 29, 3, WALNUT[1])
    c.hline(9, 37, 41, WALNUT[2])
    c.hline(9, 37, 43, WALNUT[0])
    # Subtle wood plank seam on base
    c.hline(13, 33, 39, WALNUT[3])
    # Soft dark cast shadow under posts
    c.hline(12, 22, 40, WALNUT[0])
    c.hline(28, 33, 40, WALNUT[0])

    # 2. Lower sisal-rope wrapped scratching posts (crisp airy negative space between posts!)
    # Left & inner posts under cubby house (y=32..39)
    draw_sisal_post(c, 11, 14, 33, 39)
    draw_sisal_post(c, 20, 23, 33, 39)
    # Tall right scratching post rising cleanly to mid step platform (y=27..39)
    draw_sisal_post(c, 29, 32, 27, 39)

    # 3. Upper tall sisal scratching post rising from cubby roof to rose top perch (x=19..23, y=13..21)
    draw_sisal_post(c, 19, 23, 13, 21)

    # 4. Plush cream-beige CUBBY HOUSE w/ arched CAT-EAR DOORWAY! (x=9..26, y=20..33)
    # Rounded cozy plush body
    c.rect(10, 21, 16, 12, PLUSH[3])
    c.vline(9, 22, 32, PLUSH[3])
    c.vline(26, 22, 32, PLUSH[1])
    # Subtle fleece dither shading (upper-left lit, right & bottom shadowed)
    for y in range(21, 33):
        for x in range(10, 26):
            lum = 0.70 - ((x - 10) / 16.0) * 0.42 - ((y - 21) / 12.0) * 0.25
            c.px(x, y, bayer_ramp(x, y, lum, PLUSH))
    # Plush overhanging roof cap (x=9..26, y=19..22)
    c.rect(9, 20, 18, 2, PLUSH[4])
    c.hline(10, 25, 19, CREAM[5])
    c.hline(9, 26, 22, PLUSH[1])
    c.hline(10, 25, 21, PLUSH[3])
    # Bottom walnut floor trim slab under cubby
    c.hline(9, 26, 33, WALNUT[1])
    c.hline(9, 26, 32, WALNUT[3])
    # Cute dark interior crease defining right vertical corner of cubby
    c.vline(24, 22, 31, PLUSH[0])
    c.vline(25, 22, 31, PLUSH[1])
    c.vline(26, 22, 31, PLUSH[0])

    # ADORABLE ARCHED CAT-EAR DOORWAY CUTOUT! (cx=17, y=24..32)
    door_dark = hx("#221626")
    door_mid = hx("#36253b")
    for y in range(25, 32):
        for x in range(13, 21):
            # Rounded arch top
            if y < 27:
                if (x - 16.5) ** 2 / 14.0 + (y - 27.2) ** 2 / 6.0 <= 1.0:
                    c.px(x, y, door_dark)
            else:
                c.px(x, y, door_dark if y < 30 else door_mid)
    # Two pointed triangular CAT-EAR peeks carved at top of doorway!
    for ear_x in (13, 19):
        c.px(ear_x, 24, door_dark)
        c.px(ear_x + (1 if ear_x == 13 else -1), 25, door_dark)
        c.px(ear_x, 25, door_dark)
    # Crisp stitched cream doorway bevel rim
    c.px(13, 23, PLUSH[0])
    c.px(19, 23, PLUSH[0])
    c.hline(15, 18, 24, PLUSH[0])
    c.vline(12, 25, 31, PLUSH[4])
    c.vline(21, 25, 31, PLUSH[0])
    # Peek of cozy soft rose cushion inside bottom of cubby doorway!
    c.hline(14, 19, 31, ROSE[2])
    c.hline(15, 18, 30, ROSE[3])

    # 5. Mid step platform (x=25..39, y=23..26) cantilevered cleanly right for dangling fish!
    c.rect(25, 24, 15, 2, PLUSH[3])
    c.hline(26, 38, 23, PLUSH[4])
    c.hline(26, 34, 23, CREAM[5])
    c.hline(25, 39, 25, PLUSH[2])
    c.hline(26, 39, 26, WALNUT[1])
    c.px(39, 24, PLUSH[1])
    # Subtle dark outline seam where step meets cubby right wall
    c.vline(26, 23, 26, INK)

    # 6. Dangling little TEAL FISH TOY on crisp string hanging off right tip (x=35..40, y=27..36)!
    c.vline(37, 27, 30, CREAM[2])
    # Plump little turquoise plush fish bobbing freely!
    c.ellipse(37.0, 32.5, 2.1, 2.3, TURQ[2])
    c.px(36, 31, TURQ[4])  # bright nose highlight
    c.px(36, 32, TURQ[3])
    c.px(36, 33, TURQ[3])
    c.px(38, 33, TURQ[1])
    c.px(37, 31, INK)      # tiny button eye
    c.px(35, 33, TURQ[4])  # tiny side fin
    # Crisp flared forked tail fin at bottom!
    c.px(37, 34, TURQ[1])
    c.px(35, 36, TURQ[3])
    c.px(36, 35, TURQ[3])
    c.px(38, 35, TURQ[1])
    c.px(39, 36, TURQ[1])

    # 7. Soft ROSE TOP PERCH BED (plush donut bolster bed, x=11..31, y=5..13)!
    # Wood support collar under perch
    c.hline(14, 28, 13, WALNUT[1])
    c.hline(15, 27, 12, WALNUT[2])
    # Outer plump rose bolster cushion wall
    for y in range(6, 13):
        hw = 9.5 if 8 <= y <= 10 else (8.5 if y in (7, 11) else 7.2)
        for dx in range(-10, 11):
            if abs(dx) <= hw:
                xx = 21 + dx
                lum = 0.64 - (dx / 10.0) * 0.36 - ((y - 6) / 7.0) * 0.38
                # Subtle scalloped vertical bolster tufting!
                if dx in (-6, -2, 2, 6) and y >= 9:
                    lum -= 0.16
                c.px(xx, y, bayer_ramp(xx, y, lum, ROSE))
    # Bright sunlit upper bolster rim
    c.hline(14, 27, 6, ROSE[4])
    c.hline(15, 22, 6, hx("#ffe8eb"))
    # Recessed cozy inner sleeping nest hollow (warm blush-rose & cream fleece w/ soft shadow rim!)
    c.ellipse(21.0, 8.2, 6.2, 1.9, ROSE[1])
    c.ellipse(20.8, 8.3, 4.9, 1.3, ROSE[4])
    c.ellipse(20.4, 8.2, 3.2, 0.9, hx("#ffebed"))
    c.hline(16, 26, 9, ROSE[2])
    # Two adorable tiny rose plush CAT-EAR tufts perched at back corners of top bed!
    for ex in (14, 28):
        c.poly([(ex - 2, 7), (ex, 4), (ex + 2, 7)], ROSE[3] if ex < 20 else ROSE[2])
        c.px(ex, 5, ROSE[4] if ex < 20 else ROSE[3])
        c.px(ex, 6, hx("#ffebed"))

    c.outline(INK)
    c.ground_and_center(GROUND_Y, 23.5)
    return c


def frame_2_fireplace() -> PixelCanvas:
    """2: fireplace — warm brick & stone hearth w/ walnut mantel, brass candlestick, sprout, cat portrait & stacked logs!"""
    c = PixelCanvas()

    # 1. Bevelled grey-olive HEARTHSTONE BASE slab (x=4..43, y=38..43)
    c.poly([(6, 38), (41, 38), (43, 40), (4, 40)], STONE[4])
    c.hline(6, 41, 38, STONE[5])
    c.hline(5, 42, 39, STONE[4])
    c.rect(4, 40, 40, 4, STONE[2])
    c.hline(4, 43, 40, STONE[3])
    c.hline(4, 43, 43, STONE[0])
    # Stone mortar joints on hearthstone slab
    for sx in (13, 24, 34):
        c.vline(sx, 39, 43, STONE[0])
        c.vline(sx - 1, 40, 42, STONE[3])
        c.vline(sx + 1, 40, 42, STONE[1])

    # 2. Main WARM BRICK & STONE HEARTH BODY (x=7..40, y=18..39)
    for y in range(18, 40):
        row = (y - 18) // 3
        ry = (y - 18) % 3
        for x in range(7, 41):
            # Alternating warm terracotta brick masonry
            bx = (x + (row % 2) * 3) % 6
            bid = ((x + (row % 2) * 3) // 6) * 7 + row * 13
            if ry == 0 or bx == 0:
                col = BRICK[0]  # recessed warm mortar seam
            else:
                shade_jit = (bid % 3) - 1
                base_idx = 3 if x < 24 else 2
                if ry == 1:
                    base_idx += 1
                if x >= 37:
                    base_idx -= 1
                idx = max(1, min(4, base_idx + (1 if shade_jit > 0 and x < 30 else (0 if shade_jit == 0 else -1))))
                col = BRICK[idx]
            # Deep under-mantel cast shadow
            if y in (19, 20):
                col = BRICK[0] if y == 19 else BRICK[1]
            c.px(x, y, col)

    # Chunky dressed grey-olive CORNER QUOIN STONES framing left & right piers!
    for qrow in range(5):
        qy = 20 + qrow * 4
        qh = 3 if qrow < 4 else 4
        wide = (qrow % 2 == 0)
        qw = 5 if wide else 4
        # Left quoin
        c.rect(7, qy, qw, qh, STONE[3])
        c.hline(7, 7 + qw - 1, qy, STONE[4])
        c.vline(7, qy, qy + qh - 1, STONE[4])
        c.hline(7, 7 + qw - 1, qy + qh - 1, STONE[1])
        c.vline(7 + qw - 1, qy, qy + qh - 1, STONE[0])
        if qy > 20:
            c.hline(7, 7 + qw - 1, qy - 1, STONE[0])
        # Right quoin
        rx0 = 41 - qw
        c.rect(rx0, qy, qw, qh, STONE[2])
        c.hline(rx0, 40, qy, STONE[3])
        c.hline(rx0, 40, qy + qh - 1, STONE[0])
        c.vline(rx0, qy, qy + qh - 1, STONE[0])
        c.vline(40, qy, qy + qh - 1, STONE[1])
        if qy > 20:
            c.hline(rx0, 40, qy - 1, STONE[0])

    # 3. Arched stone VOUSSOIR SURROUND & dark soot FIREBOX CAVITY (cx=23.5, x=14..33, y=24..39)
    soot_dark = hx("#1c1722")
    soot_mid = hx("#282130")
    soot_brick = hx("#342a3b")
    for y in range(21, 40):
        for x in range(12, 36):
            dx = x - 23.5
            dy_arch = y - 30.0
            in_inner = (y >= 30 and abs(dx) <= 8.5) or (y < 30 and (dx / 8.5) ** 2 + (dy_arch / 6.2) ** 2 <= 1.0)
            in_outer = (y >= 30 and abs(dx) <= 10.8) or (y < 30 and (dx / 10.8) ** 2 + (dy_arch / 8.5) ** 2 <= 1.0)
            if in_inner:
                # Subtle dark soot-stained brick back wall so live flickering pixel flames POP!
                if y >= 37:
                    col = soot_dark
                else:
                    srow = (y - 24) // 3
                    sby = (y - 24) % 3
                    sbx = (x + (srow % 2) * 2) % 5
                    depth_dark = abs(dx) > 6.5 or y < 26
                    if depth_dark or sby == 0 or sbx == 0:
                        col = soot_dark
                    else:
                        col = soot_brick if (abs(dx) < 4.5 and y > 28) else soot_mid
                c.px(x, y, col)
            elif in_outer:
                # Radiating grey-olive stone arch voussoirs + center keystone!
                if y < 30:
                    ang = math.atan2(-dy_arch, dx)
                    seg = int(round(ang / 0.42))
                    is_seam = abs(ang - (seg + 0.5) * 0.42) < 0.065
                    is_key = abs(dx) <= 1.8
                    if is_seam:
                        col = STONE[0]
                    elif is_key:
                        col = STONE[5] if y <= 22 else STONE[4]
                    else:
                        col = STONE[4] if dx < -1 else (STONE[3] if dx < 4 else STONE[2])
                        if (seg % 2) == 0:
                            col = STONE[max(1, STONE.index(col) - 1)]
                else:
                    is_seam = (y - 30) % 3 == 0
                    col = STONE[0] if is_seam else (STONE[3] if dx < 0 else STONE[2])
                c.px(x, y, col)
    # Crisp inner firebox outline rim
    for y in range(23, 40):
        for x in range(14, 34):
            dx = x - 23.5
            dy_arch = y - 30.0
            in_i = (y >= 30 and abs(dx) <= 8.5) or (y < 30 and (dx / 8.5) ** 2 + (dy_arch / 6.2) ** 2 <= 1.0)
            if in_i:
                edge = (y >= 30 and abs(dx) >= 7.8) or (y < 30 and (dx / 8.5) ** 2 + (dy_arch / 6.2) ** 2 > 0.78)
                if edge:
                    c.px(x, y, INK)

    # 4. Tiny dark iron andiron grates + 2 UNLIT STACKED OAK LOGS inside bottom of firebox!
    # Hearth ash floor tint
    c.hline(16, 31, 39, STONE[1])
    c.hline(18, 29, 38, STONE[0])
    # Tiny iron grate bars
    for gx in (18, 29):
        c.vline(gx, 36, 39, IRON[3])
        c.px(gx, 35, IRON[4])
    # Back/lower horizontal oak log (x=16..30, y=36..38)
    c.rect(17, 36, 13, 3, WALNUT[2])
    c.hline(17, 29, 36, WALNUT[3])
    c.hline(17, 29, 38, WALNUT[0])
    for fx in (19, 23, 27):
        c.px(fx, 37, WALNUT[1])
    # Pale cut log end-grain circle on left (x=16..17, y=36..38)
    c.rect(16, 36, 2, 3, OAK[3])
    c.px(16, 37, OAK[4])
    c.px(17, 37, OAK[1])
    # Upper slightly crossed oak log (x=19..31, y=34..37)
    c.line(19, 35, 29, 34, WALNUT[4])
    c.line(19, 36, 29, 35, WALNUT[2])
    c.line(20, 37, 29, 36, WALNUT[0])
    # Pale cut end-grain circle on right (x=30..31, y=34..36)
    c.rect(30, 34, 2, 3, OAK[3])
    c.px(30, 35, OAK[4])
    c.px(31, 35, OAK[2])

    # 5. Carved WALNUT MANTEL SHELF + corbel brackets (x=5..42, y=15..19)
    c.poly([(6, 15), (41, 15), (42, 17), (5, 17)], WALNUT[4])
    c.hline(6, 41, 15, WALNUT[5])
    c.hline(6, 26, 15, hx("#ebd0ac"))  # sunlit upper-left mantel gleam
    c.rect(5, 17, 38, 2, WALNUT[2])
    c.hline(5, 42, 17, WALNUT[3])
    c.hline(5, 42, 19, WALNUT[0])
    # Carved recessed panel bead along front of mantel
    c.hline(8, 39, 18, WALNUT[1])
    c.hline(9, 22, 18, WALNUT[3])
    # Decorative carved walnut corbel brackets supporting mantel underside
    for cx_b in (8, 37):
        c.rect(cx_b, 19, 3, 2, WALNUT[2])
        c.px(cx_b, 19, WALNUT[4])
        c.px(cx_b + 2, 20, WALNUT[0])
        c.px(cx_b + 1, 21, WALNUT[1])

    # 6. Mantelpiece Treasures sitting cleanly on y=15!
    # A) Left: BRASS CANDLESTICK w/ cream wax taper & tiny warm bead flame (x=9..13, y=7..15)
    c.hline(9, 13, 15, BRASS[1])
    c.hline(9, 12, 14, BRASS[3])
    c.px(10, 14, BRASS[5])
    c.px(11, 13, BRASS[2])
    c.hline(10, 12, 12, BRASS[4])
    # Cream wax taper candle
    c.vline(11, 9, 11, CREAM[4])
    c.px(11, 9, CREAM[5])
    c.px(12, 10, CREAM[2])  # wax thickness
    c.px(12, 11, CREAM[2])
    # Tiny glowing candle flame tip!
    c.px(11, 8, EMBER[3])
    c.px(11, 7, EMBER[4])

    # B) Center: TINY FRAMED CAT PORTRAIT (x=19..28, y=7..15)!
    c.rect(19, 7, 10, 8, BRASS[2])
    c.hline(19, 28, 7, BRASS[4])
    c.vline(19, 7, 14, BRASS[4])
    c.hline(19, 28, 14, BRASS[0])
    c.vline(28, 7, 14, BRASS[1])
    # Corner highlight jewels on mini frame
    c.px(19, 7, BRASS[5])
    c.px(28, 7, BRASS[3])
    # Warm cream canvas background inside frame (x=20..27, y=8..13)
    c.rect(20, 8, 8, 6, hx("#cfe4e6"))  # soft vintage teal-cream sky portrait backdrop!
    c.hline(20, 27, 8, hx("#e6f2f2"))
    # Adorable mini orange cat head silhouette inside portrait!
    c.rect(22, 10, 4, 4, TABBY[3])
    c.px(22, 9, TABBY[3])   # left pointed cat ear!
    c.px(25, 9, TABBY[2])   # right pointed cat ear!
    c.px(22, 10, TABBY[4])
    c.px(25, 12, TABBY[2])
    c.px(22, 11, INK)       # tiny left eye
    c.px(25, 11, INK)       # tiny right eye
    c.px(23, 12, CREAM[4])  # cute tiny muzzle
    c.px(24, 12, CREAM[4])
    # Ground bottom bevel edge
    c.hline(19, 28, 15, WALNUT[1])

    # C) Right: MINIATURE POTTED SPROUT (x=33..38, y=9..15)!
    c.rect(34, 12, 4, 3, CLAY[2])
    c.hline(33, 38, 12, CLAY[3])
    c.px(34, 12, CLAY[4])
    c.vline(34, 13, 14, CLAY[3])
    c.vline(37, 13, 14, CLAY[1])
    c.hline(34, 37, 15, CLAY[0])
    # Lush bright emerald curled sprout leaves!
    c.vline(36, 10, 11, MONSTERA[3])
    c.px(35, 10, MONSTERA[4])
    c.px(34, 9, MONSTERA[5])
    c.px(35, 9, MONSTERA[6])
    c.px(37, 10, MONSTERA[4])
    c.px(38, 9, MONSTERA[5])
    c.px(36, 9, MONSTERA[4])

    c.outline(INK)
    c.ground_and_center(GROUND_Y, 23.5)
    return c


def frame_3_aquarium() -> PixelCanvas:
    """3: aquarium — warm walnut cabinet + brass-rimmed Koi Aquarium w/ Bayer teal water, pebbles, kelp, rock arch & glass streaks!"""
    c = PixelCanvas()

    # 1. Warm WALNUT CABINET STAND (x=5..42, y=28..43)
    # Overhanging bevelled top tabletop ledge
    c.rect(5, 28, 38, 2, WALNUT[3])
    c.hline(5, 42, 28, WALNUT[5])
    c.hline(5, 42, 29, WALNUT[2])
    c.hline(6, 41, 30, WALNUT[0])

    # Main cabinet carcass (x=6..41, y=30..43)
    c.rect(6, 30, 36, 12, WALNUT[2])
    c.vline(6, 30, 42, WALNUT[3])
    c.vline(41, 30, 42, WALNUT[0])
    # Subtle feet plinth cutout at bottom (y=42..43)
    c.rect(6, 42, 36, 1, WALNUT[1])
    c.rect(6, 42, 5, 2, WALNUT[1])
    c.vline(6, 42, 43, WALNUT[3])
    c.rect(37, 42, 5, 2, WALNUT[0])
    c.hline(11, 36, 42, WALNUT[0])
    c.hline(11, 36, 43, TRANSPARENT)  # clean arched under-cabinet gap!

    # Twin recessed framed cabinet doors (left x=8..21, right x=26..39, y=32..40)
    for dx0, is_left in ((8, True), (26, False)):
        c.rect(dx0, 32, 14, 9, WALNUT[1])
        c.rect(dx0 + 1, 33, 12, 7, WALNUT[3] if is_left else WALNUT[2])
        # Subtle vertical plank groove texture inside door panel
        for px_g in (dx0 + 4, dx0 + 8):
            c.vline(px_g, 33, 39, WALNUT[2] if is_left else WALNUT[1])
        # Crisp bevel highlights/shadows inside door frame
        c.hline(dx0 + 1, dx0 + 12, 33, WALNUT[4] if is_left else WALNUT[3])
        c.vline(dx0 + 1, 33, 39, WALNUT[4] if is_left else WALNUT[3])
        c.hline(dx0, dx0 + 13, 40, WALNUT[0])
        c.vline(dx0 + 13, 32, 40, WALNUT[0])
    # Center divider stile
    c.vline(23, 30, 41, WALNUT[3])
    c.vline(24, 30, 41, WALNUT[1])
    # Gleaming BRASS KNOBS near center!
    c.rect(19, 35, 2, 2, BRASS[3])
    c.px(19, 35, BRASS[5])
    c.px(20, 36, BRASS[1])
    c.rect(27, 35, 2, 2, BRASS[3])
    c.px(27, 35, BRASS[5])
    c.px(28, 36, BRASS[1])

    # 2. GLASS KOI AQUARIUM TANK (x=6..41, y=10..27)
    # Deep-to-shallow 4x4 Bayer-dithered teal water interior (x=8..39, y=12..25)
    # Exact ramp includes #184a5e -> #2c7b8f -> #5ec0c9!
    water_grad = [hx("#5ec0c9"), hx("#419fb0"), hx("#2c7b8f"), hx("#216278"), hx("#184a5e")]
    for y in range(12, 26):
        ty = (y - 12) / 13.0
        for x in range(8, 40):
            # Subtle brighter upper-left aquatic light shaft
            tx = (x - 8) / 31.0 * 0.14
            col = bayer_ramp(x, y, min(0.99, ty + tx), water_grad)
            c.px(x, y, col)

    # Shimmering open water surface ripple band at top (y=12..13)
    for x in range(8, 40):
        rip = (x % 6)
        if rip in (0, 1, 2):
            c.px(x, 12, WATER[6])
        else:
            c.px(x, 12, WATER[5])
        if x in (11, 12, 21, 22, 23, 32, 33):
            c.px(x, 12, WATER[7])
        if rip == 1:
            c.px(x, 13, WATER[6])

    # Mossy pebble bed lining bottom of tank (x=8..39, y=24..26)
    pebble_cols = [STONE[1], STONE[2], STONE[3], OAK[1], OAK[2], KELP[1], KELP[2]]
    for y in range(24, 27):
        for x in range(8, 40):
            if y == 24 and ((x * 5 + 3) % 4 == 0):
                continue  # organic bumpy top pebble contour
            pid = (x // 2) * 11 + y * 7
            col = pebble_cols[pid % len(pebble_cols)]
            if y == 26:
                col = WATER[0] if (x % 3 == 0) else STONE[0]
            elif y == 24 and (x % 3 == 1):
                col = STONE[4]
            c.px(x, y, col)

    # Little SUNKEN ROCK ARCH resting low on pebbles (x=19..29, y=21..25) — keeps mid water CLEAR for live koi!
    for y in range(21, 26):
        for x in range(19, 30):
            dx = x - 24.0
            dy = y - 25.0
            outer = (dx / 5.2) ** 2 + (dy / 4.2) ** 2 <= 1.0
            inner = (dx / 2.4) ** 2 + (dy / 2.2) ** 2 <= 1.0
            if outer and not inner:
                if y == 21 or (y == 22 and dx < 0):
                    col = KELP[2] if abs(dx) < 2.2 else STONE[3]  # mossy cap on arch!
                elif dx < 0:
                    col = STONE[2]
                else:
                    col = STONE[1]
                c.px(x, y, col)
            elif inner:
                c.px(x, y, WATER[0])  # dark shadowed mini swim-through arch tunnel!

    # Bright olive-green AQUATIC KELP STEMS framing LEFT (x=8..13) & RIGHT (x=34..39) ONLY!
    # Middle zone x=14..33, y=14..21 stays crystal clear for live swimming koi!
    kelp_stems = [
        (9, 15, 25, 0.8),
        (12, 17, 25, -0.7),
        (35, 16, 25, 0.7),
        (38, 14, 25, -0.8),
    ]
    for sx, sy0, sy1, phase in kelp_stems:
        for y in range(sy0, sy1 + 1):
            sway = int(round(math.sin((y - sy0) * 0.65 + phase) * 0.9))
            kx = max(8, min(39, sx + sway))
            t = (y - sy0) / max(1.0, float(sy1 - sy0))
            col = KELP[4] if t < 0.25 else (KELP[3] if t < 0.60 else KELP[2])
            c.px(kx, y, col)
            # Alternating soft leaf blades
            if (y - sy0) % 2 == 0:
                side = 1 if ((y // 2) % 2 == 0) else -1
                bx = max(8, min(39, kx + side))
                c.px(bx, y, KELP[3] if t < 0.5 else KELP[1])

    # Tiny rising pale aqua oxygen bubble specks right by the side kelp (not obscuring center!)
    for bx, by in [(10, 14), (11, 16), (36, 14), (37, 18)]:
        c.px(bx, by, WATER[7])

    # Crisp diagonal white/aqua GLASS REFLECTION STREAKS (classic shiny tank feel, keeping center clear!)
    for s in range(4):
        c.px(11 + s, 17 - s, WATER[7] if s in (1, 2) else WATER[6])
    for s in range(3):
        c.px(14 + s, 16 - s, WATER[6])
    for s in range(3):
        c.px(32 + s, 22 - s, WATER[6])
        c.px(33 + s, 23 - s, WATER[7] if s == 1 else WATER[6])

    # Brass rim frame surrounding glass tank (x=6..41, y=10..27)
    # Top brass canopy rim
    c.rect(6, 10, 36, 2, BRASS[3])
    c.hline(6, 41, 10, BRASS[4])
    c.hline(7, 22, 10, BRASS[5])  # bright top-left brass gleam
    c.hline(6, 41, 11, BRASS[1])
    # Tiny centered top brass aquarium hood lamp cap
    c.rect(18, 9, 12, 2, BRASS[2])
    c.hline(19, 28, 9, BRASS[4])
    c.hline(19, 23, 9, BRASS[5])
    # Bottom brass tank collar
    c.hline(6, 41, 27, BRASS[2])
    c.hline(7, 24, 27, BRASS[4])
    c.hline(32, 41, 27, BRASS[1])
    # Thin brass corner pillars left & right
    c.vline(6, 10, 27, BRASS[4])
    c.vline(7, 11, 26, BRASS[2])
    c.vline(40, 11, 26, BRASS[2])
    c.vline(41, 10, 27, BRASS[1])
    # Corner highlight rivets
    c.px(6, 10, BRASS[5])
    c.px(6, 27, BRASS[5])

    c.outline(INK)
    c.ground_and_center(GROUND_Y, 23.5)
    return c


def frame_4_bookshelf() -> PixelCanvas:
    """4: bookshelf — tall cozy walnut bookcase w/ 3 packed colorful book shelves, brass bookend, golden sleeping cat & trailing ivy!"""
    c = PixelCanvas()

    # Book palette ramps (dark spine crease, mid spine, bright spine highlight, gold band)
    bk_crimson = [hx("#5e1722"), hx("#9c2734"), hx("#cf464d")]
    bk_gold = [hx("#784912"), hx("#bf7d22"), hx("#ebb23f")]
    bk_sage = [hx("#1f422b"), hx("#3b7345"), hx("#68a664")]
    bk_slate = [hx("#1f3654"), hx("#365d85"), hx("#5c8eb8")]
    bk_cream = [hx("#87745d"), hx("#c7b293"), hx("#f0e1c4")]
    bk_plum = [hx("#422347"), hx("#6e3c73"), hx("#9c639e")]

    # 1. Outer WALNUT BOOKCASE FRAME (x=10..38, y=9..43)
    # Recessed dark back panel
    back_dark = hx("#241418")
    back_mid = hx("#331d20")
    c.rect(12, 11, 25, 29, back_mid)
    # Subtle vertical plank joints in back panel
    for bx in (18, 24, 30):
        c.vline(bx, 11, 39, back_dark)

    # Sturdy left & right walnut side stiles (x=10..11, x=37..38)
    c.rect(10, 11, 2, 32, WALNUT[3])
    c.vline(10, 11, 42, WALNUT[4])
    c.rect(37, 11, 2, 32, WALNUT[1])
    c.vline(38, 11, 42, WALNUT[0])

    # Decorative stepped CROWN MOULDING cornice at top (x=9..39, y=8..11)
    c.rect(9, 8, 31, 3, WALNUT[3])
    c.hline(9, 39, 8, WALNUT[5])
    c.hline(10, 26, 8, hx("#ebd0ac"))
    c.hline(9, 39, 10, WALNUT[1])
    c.hline(10, 38, 11, WALNUT[0])

    # Base kickplate skirt w/ cozy arched notch between corner feet (y=40..43)
    c.rect(10, 40, 29, 4, WALNUT[2])
    c.hline(10, 38, 40, WALNUT[4])
    c.hline(10, 38, 41, WALNUT[2])
    c.hline(10, 38, 43, WALNUT[0])
    # Scalloped bottom skirt arch cutout
    c.hline(15, 33, 43, TRANSPARENT)
    c.hline(17, 31, 42, WALNUT[0])

    # 3 Horizontal shelf planks (top bay y=12..19, mid y=22..29, bot y=32..39)
    for sy in (20, 30, 40):
        c.hline(12, 36, sy, WALNUT[4])
        c.hline(12, 36, sy + 1, WALNUT[1] if sy < 40 else WALNUT[2])
        # Under-shelf cast shadow inside bay below
        if sy < 40:
            c.hline(12, 36, sy + 2, back_dark)
    c.hline(12, 36, 12, back_dark)

    def draw_upright_book(x: int, w: int, bot_y: int, h: int, ramp: Sequence[RGBA], band: bool = False) -> None:
        ty = bot_y - h + 1
        c.rect(x, ty, w, h, ramp[1])
        c.vline(x, ty, bot_y, ramp[2])
        if w >= 3:
            c.vline(x + w - 1, ty, bot_y, ramp[0])
        # Tiny pale cream top page edge peeking!
        c.hline(x, x + w - 1, ty, CREAM[3] if w >= 3 else ramp[2])
        if band and h >= 5:
            c.hline(x, x + w - 1, ty + 2, BRASS[4])
            if h >= 7:
                c.hline(x, x + w - 1, bot_y - 1, BRASS[3])

    # ---- SHELF 1 (TOP BAY: bot_y = 19, y = 12..19) ----
    draw_upright_book(12, 3, 19, 7, bk_crimson, band=True)
    draw_upright_book(15, 2, 19, 6, bk_cream)
    draw_upright_book(17, 3, 19, 8, bk_sage, band=True)
    draw_upright_book(20, 2, 19, 6, bk_gold)
    # Tilted leaning slate-blue book propped against the upright row!
    for dy in range(6):
        yy = 19 - dy
        xx = 24 - (dy // 2)
        c.px(xx, yy, bk_slate[2])
        c.px(xx + 1, yy, bk_slate[0])
        if dy == 3:
            c.px(xx, yy, BRASS[4])
    # Tiny gleaming BRASS BOOKEND holding the tilted book!
    c.vline(26, 15, 19, BRASS[3])
    c.px(26, 15, BRASS[5])
    c.hline(25, 27, 19, BRASS[2])
    # Horizontal mini stack of 2 books on right + GOLDEN SLEEPING-CAT FIGURINE!
    c.rect(29, 18, 7, 2, bk_plum[1])
    c.hline(29, 35, 18, bk_plum[2])
    c.hline(30, 34, 19, CREAM[3])
    # Tiny golden curled sleeping-cat figurine resting on the book! (x=30..35, y=14..17)
    c.ellipse(32.5, 16.5, 2.5, 1.3, BRASS[3])
    c.hline(31, 34, 17, BRASS[1])
    c.hline(31, 33, 15, BRASS[4])
    c.px(30, 14, BRASS[5])  # tiny pointed left cat ear!
    c.px(32, 14, BRASS[4])  # tiny pointed right cat ear!
    c.px(31, 14, back_dark) # crisp notch separating cat ears!
    c.px(31, 16, BRASS[0])  # peaceful closed sleeping eye tick!
    c.px(34, 15, BRASS[4])
    c.px(35, 16, BRASS[2])  # tucked curled golden tail

    # ---- SHELF 2 (MID BAY: bot_y = 29, y = 22..29) ----
    # Cozy horizontal stack of 3 books on left (x=12..19)
    c.rect(12, 28, 8, 2, bk_slate[1])
    c.hline(12, 19, 28, bk_slate[2])
    c.rect(13, 26, 7, 2, bk_cream[1])
    c.hline(13, 19, 26, bk_cream[2])
    c.rect(12, 24, 6, 2, bk_crimson[1])
    c.hline(12, 17, 24, bk_crimson[2])
    c.px(15, 25, BRASS[4])
    # Dense varied upright books center-right
    draw_upright_book(21, 3, 29, 7, bk_gold, band=True)
    draw_upright_book(24, 2, 29, 6, bk_sage)
    draw_upright_book(26, 3, 29, 8, bk_crimson, band=True)
    draw_upright_book(29, 2, 29, 5, bk_cream)
    draw_upright_book(31, 3, 29, 7, bk_slate, band=True)
    # Tilted tiny gold book tucked right
    for dy in range(5):
        yy = 29 - dy
        xx = 34 + (dy // 3)
        c.px(xx, yy, bk_gold[2])
        c.px(xx + 1, yy, bk_gold[0])

    # ---- SHELF 3 (BOTTOM BAY: bot_y = 39, y = 32..39) ----
    draw_upright_book(12, 3, 39, 8, bk_sage, band=True)
    draw_upright_book(15, 3, 39, 7, bk_slate, band=True)
    draw_upright_book(18, 2, 39, 6, bk_gold)
    draw_upright_book(20, 3, 39, 8, bk_crimson, band=True)
    draw_upright_book(23, 2, 39, 7, bk_cream)
    draw_upright_book(25, 3, 39, 6, bk_plum, band=True)
    # Leaning tall folio on right
    for dy in range(6):
        yy = 39 - dy
        xx = 30 - (dy // 2)
        c.px(xx, yy, bk_gold[2])
        c.px(xx + 1, yy, bk_gold[1])
    draw_upright_book(32, 2, 39, 7, bk_crimson)
    draw_upright_book(34, 3, 39, 8, bk_sage, band=True)

    # 2. TRAILING BRIGHT GREEN IVY PLANT cascading off the top-left corner!
    # Lush mound of bright emerald-olive ivy leaves crowning the pot (x=10..20, y=3..6)
    ivy_puffs = [
        (15, 4.5, 3.8, 1.7), (12, 5.2, 2.4, 1.5), (18, 5.2, 2.2, 1.4), (15, 3.6, 2.2, 1.1),
    ]
    for ix, iy, rx, ry in ivy_puffs:
        for yy in range(int(iy - ry - 1), int(iy + ry + 2)):
            for xx in range(int(ix - rx - 1), int(ix + rx + 2)):
                if ((xx - ix) / rx) ** 2 + ((yy - iy) / ry) ** 2 <= 1.0:
                    lum = 0.68 - (xx - ix) * 0.08 - (yy - iy) * 0.18
                    c.px(xx, yy, bayer_ramp(xx, yy, lum, MONSTERA[1:]))
    # Visible cute little terracotta pot perched clearly on top-left cornice (x=13..18, y=5..8)!
    c.rect(13, 6, 5, 3, CLAY[2])
    c.hline(12, 18, 6, CLAY[3])
    c.hline(13, 15, 6, CLAY[4])
    c.vline(13, 7, 8, CLAY[4])
    c.vline(17, 7, 8, CLAY[1])
    c.hline(13, 17, 8, CLAY[0])
    # Tiny ivy leaf tips kissing the front lip of the pot
    c.px(13, 6, MONSTERA[5])
    c.px(16, 6, MONSTERA[4])
    c.px(17, 6, MONSTERA[2])
    # Delicate vine 1 cascading gracefully DOWN the left side past cornice! (x=7..12, y=6..23)
    vine_left = [
        (11, 6), (10, 8), (9, 9), (9, 10), (8, 12), (9, 14),
        (8, 16), (9, 18), (8, 20), (9, 22),
    ]
    for idx, (vx, vy) in enumerate(vine_left):
        c.px(vx, vy, MONSTERA[2])
        if idx % 2 == 0:
            c.px(vx - 1, vy, MONSTERA[4])
            c.px(vx - 1, vy + 1, MONSTERA[3])
            c.px(vx, vy - 1, MONSTERA[5])
        else:
            c.px(vx + 1, vy, MONSTERA[4])
            c.px(vx + 1, vy + 1, MONSTERA[2])
            c.px(vx, vy + 1, MONSTERA[3])
    c.px(9, 23, MONSTERA[4])
    # Delicate vine 2 draping slightly across the front cornice (x=18..23, y=7..11)
    for vx, vy, bright in [(19, 7, True), (20, 8, True), (21, 9, False), (22, 10, True)]:
        c.px(vx, vy, MONSTERA[5] if bright else MONSTERA[3])
        c.px(vx + 1, vy, MONSTERA[3] if bright else MONSTERA[2])
        c.px(vx, vy + 1, MONSTERA[2])

    # Tiny cozy stacked book accent perched on top-right corner for visual balance (x=29..36, y=6..8)
    c.rect(29, 7, 7, 2, bk_slate[1])
    c.hline(29, 35, 7, bk_slate[2])
    c.hline(30, 34, 8, CREAM[3])
    c.rect(31, 6, 5, 1, bk_gold[2])

    c.outline(INK)
    c.ground_and_center(GROUND_Y, 23.5)
    return c


def frame_5_tea_stove() -> PixelCanvas:
    """5: tea_stove — country timber tea counter w/ slatted cupboard doors, tetsubin kettle on clay brazier, blue sardine jar, honey jar & tray w/ cup!"""
    c = PixelCanvas()

    # 1. Country TIMBER TEA COUNTER BODY (x=6..41, y=22..43)
    c.rect(6, 23, 36, 19, CEDAR[2])
    c.vline(6, 23, 42, CEDAR[4])
    c.vline(7, 23, 42, CEDAR[3])
    c.vline(40, 23, 42, CEDAR[1])
    c.vline(41, 23, 42, CEDAR[0])
    # Under-counter overhang shadow line
    c.hline(6, 41, 23, CEDAR[0])
    c.hline(6, 41, 24, CEDAR[1])
    # Sturdy notched feet at bottom (y=42..43)
    c.rect(6, 42, 4, 2, CEDAR[1])
    c.vline(6, 42, 43, CEDAR[3])
    c.rect(38, 42, 4, 2, CEDAR[0])
    c.hline(10, 37, 42, CEDAR[0])
    c.hline(10, 37, 41, CEDAR[1])

    # Twin SLATTED CUPBOARD DOORS (left x=9..21, right x=26..38, y=26..40)
    for dx0, is_left in ((9, True), (26, False)):
        # Recessed outer door rail border
        c.rect(dx0, 26, 13, 14, CEDAR[0])
        c.rect(dx0 + 1, 27, 11, 12, CEDAR[3] if is_left else CEDAR[2])
        # Horizontal louvered wooden slats!
        for sy in range(28, 38):
            if (sy - 28) % 2 == 0:
                c.hline(dx0 + 2, dx0 + 10, sy, CEDAR[4] if is_left else CEDAR[3])
            else:
                c.hline(dx0 + 2, dx0 + 10, sy, CEDAR[1] if is_left else CEDAR[0])
        # Crisp wooden door frame stiles
        c.vline(dx0 + 1, 27, 38, CEDAR[4] if is_left else CEDAR[3])
        c.vline(dx0 + 11, 27, 38, CEDAR[1])
        c.hline(dx0 + 1, dx0 + 11, 38, CEDAR[1])
    # Center timber stile divider
    c.vline(23, 24, 41, CEDAR[3])
    c.vline(24, 24, 41, CEDAR[1])
    # Gleaming BRASS DOOR KNOBS!
    c.rect(19, 32, 2, 2, BRASS[3])
    c.px(19, 32, BRASS[5])
    c.px(20, 33, BRASS[1])
    c.rect(27, 32, 2, 2, BRASS[3])
    c.px(27, 32, BRASS[5])
    c.px(28, 33, BRASS[1])

    # 2. Thick overhanging warm oak/cedar 2.5D COUNTERTOP (x=4..43, y=18..22)
    c.poly([(6, 18), (41, 18), (43, 21), (4, 21)], OAK[3])
    c.hline(6, 41, 18, OAK[4])
    c.hline(5, 42, 19, OAK[3])
    c.hline(5, 42, 20, OAK[2])
    # Subtle wood grain streaks on countertop
    c.hline(12, 20, 19, OAK[4])
    c.hline(28, 36, 19, OAK[4])
    # Front fascia lip
    c.rect(4, 21, 40, 2, OAK[1])
    c.hline(4, 43, 21, OAK[2])
    c.hline(4, 20, 21, OAK[3])
    c.hline(4, 43, 22, OAK[0])

    # 3. Recessed CLAY BRAZIER w/ faint glowing EMBER BED + dark-iron TETSUBIN KETTLE! (x=7..19, y=8..21)
    # Round warm clay hibachi brazier bowl
    c.ellipse(13.0, 18.8, 5.4, 2.3, CLAY[2])
    c.ellipse(12.5, 18.2, 4.7, 1.6, CLAY[4])
    c.hline(9, 17, 20, CLAY[0])
    c.hline(10, 16, 17, STONE[0])  # dark iron ash cavity
    # Faint warm glowing ember bed peeking inside & through tiny front draft grate!
    c.hline(10, 16, 18, EMBER[1])
    c.px(11, 18, EMBER[3])
    c.px(13, 18, EMBER[4])
    c.px(15, 18, EMBER[2])
    # Recessed lower vent slot with cozy ember glow!
    c.hline(11, 15, 19, EMBER[0])
    c.px(12, 19, EMBER[2])
    c.px(14, 19, EMBER[3])

    # Round dark-iron TETSUBIN TEA KETTLE perched right on the brazier! (cx=13, cy=15.0)
    # Classic wide slender arched iron handle (open transparent air window clearly visible inside arch!)
    c.hline(10, 16, 9, IRON[3])
    c.hline(11, 14, 9, IRON[4])
    c.vline(9, 10, 14, IRON[2])
    c.vline(17, 10, 14, IRON[1])
    c.px(9, 10, IRON[3])
    # Keep wide crisp squat kettle dome (y=13..17) so there is zero owl-face illusion!
    c.ellipse(13.0, 15.3, 4.1, 2.2, IRON[2])
    c.ellipse(12.3, 14.9, 3.0, 1.4, IRON[3])
    c.hline(10, 13, 14, IRON[4])
    c.px(11, 14, IRON[5])  # crisp glossy iron shoulder catchlight
    # Authentic cast-iron hobnail (arare) micro-stipple texture along belly
    c.px(10, 16, IRON[3])
    c.px(12, 16, IRON[3])
    c.px(14, 16, IRON[1])
    c.px(16, 15, IRON[1])
    # Warm ember under-bounce glint right on kettle belly bottom!
    c.hline(11, 15, 17, EMBER[1])
    c.px(13, 17, EMBER[3])
    # Flat classic tetsubin lid + subtle brass finial knob
    c.hline(11, 15, 13, IRON[4])
    c.px(15, 13, IRON[2])
    c.px(13, 12, BRASS[4])
    # Bold curved S-spout sweeping left!
    c.line(9, 16, 6, 13, IRON[3])
    c.px(7, 13, IRON[4])
    c.px(6, 12, IRON[4])
    c.px(8, 16, IRON[1])

    # 4. BLUE-GLAZED CERAMIC SARDINE CANISTER (x=21..26, y=12..19)
    c.rect(21, 14, 6, 6, BLUE_GLAZE[2])
    c.vline(21, 14, 19, BLUE_GLAZE[3])
    c.px(21, 14, BLUE_GLAZE[4])
    c.vline(22, 14, 18, BLUE_GLAZE[3])
    c.px(22, 15, BLUE_GLAZE[4])  # glaze highlight streak
    c.vline(25, 14, 19, BLUE_GLAZE[1])
    c.vline(26, 14, 19, BLUE_GLAZE[0])
    c.hline(21, 26, 19, BLUE_GLAZE[0])
    # Cork/oak lid knob
    c.hline(21, 26, 13, CORK[3])
    c.hline(22, 25, 12, CORK[4])
    c.px(25, 13, CORK[1])
    # Tiny cream label w/ miniature silver sardine icon!
    c.rect(22, 16, 4, 2, CREAM[4])
    c.hline(23, 24, 17, IRON[4])
    c.px(25, 16, IRON[3])

    # 5. GOLDEN HONEY JAR (x=28..32, y=14..19)
    c.rect(28, 15, 5, 4, BRASS[3])
    c.vline(28, 15, 18, BRASS[4])
    c.px(29, 16, BRASS[5])  # glowing honey gleam!
    c.vline(32, 15, 18, BRASS[1])
    c.hline(28, 32, 19, BRASS[0])
    # Cozy tied cream cloth lid cap + coral ribbon
    c.hline(28, 32, 14, CREAM[4])
    c.hline(29, 31, 13, CREAM[5])
    c.hline(28, 32, 15, CORAL[2])

    # 6. Little WOODEN TRAY w/ cute teacup (front-right x=33..41, y=16..20)
    c.rect(33, 19, 8, 2, WALNUT[2])
    c.hline(34, 40, 19, WALNUT[4])
    c.px(33, 18, WALNUT[3])
    c.px(40, 18, WALNUT[1])
    c.hline(33, 40, 20, WALNUT[0])
    # Cute cream & matcha teacup sitting on tray (x=35..38, y=16..19)
    c.rect(35, 17, 4, 2, CREAM[3])
    c.vline(35, 17, 18, CREAM[5])
    c.vline(38, 17, 18, CREAM[1])
    c.hline(35, 38, 16, CREAM[4])
    c.hline(36, 37, 16, MATCHA[3])  # hot matcha!
    c.px(39, 17, CREAM[2])          # tiny cup ear handle

    c.outline(INK)
    c.ground_and_center(GROUND_Y, 23.5)
    return c


# ==============================================================================
# ROW 1: FRAMES 6..7 (WALL-MOUNTED, CENTERED y=24) & 8..11 (FLOOR, y=44)
# ==============================================================================

def frame_6_polaroid_wall() -> PixelCanvas:
    """6: polaroid_wall — wall-mounted walnut corkboard w/ 4x4 dithered cork, 3 staggered Polaroids, pushpins & star sticker!"""
    c = PixelCanvas()

    # Optional subtle tiny brass hanging hook/wire centered at top (y=9)
    c.line(21, 10, 23, 8, BRASS[2])
    c.line(26, 10, 24, 8, BRASS[2])
    c.rect(23, 8, 2, 1, BRASS[4])

    # 1. Walnut wooden outer frame (x=5..42, y=10..37 -> 38x28px interior+rim!)
    c.rect(5, 10, 38, 28, WALNUT[2])
    # Top & left lit mitred wood bevel
    c.hline(5, 42, 10, WALNUT[4])
    c.hline(6, 41, 11, WALNUT[3])
    c.vline(5, 10, 37, WALNUT[4])
    c.vline(6, 11, 36, WALNUT[3])
    c.px(5, 10, WALNUT[5])
    # Bottom & right shaded mitred wood bevel
    c.hline(5, 42, 37, WALNUT[0])
    c.hline(6, 41, 36, WALNUT[1])
    c.vline(42, 10, 37, WALNUT[0])
    c.vline(41, 11, 36, WALNUT[1])
    # Subtle inner mitre corner seams
    c.px(6, 11, WALNUT[1])
    c.px(41, 11, WALNUT[0])
    c.px(6, 36, WALNUT[1])
    c.px(41, 36, WALNUT[0])
    # Inner recessed rim lip casting drop shadow onto cork
    c.rect(7, 12, 34, 24, WALNUT[0])

    # 2. Warm textured CORKBOARD backing w/ 4x4 Bayer dither grain (x=8..39, y=13..34)
    for y in range(13, 35):
        for x in range(8, 40):
            # Soft directional cork lighting + organic granule hash
            lum = 0.62 - ((x - 8) / 32.0) * 0.22 - ((y - 13) / 22.0) * 0.22
            fleck = ((x * 29 + y * 53 + (x ^ y) * 17) & 15)
            if fleck == 0:
                lum -= 0.28
            elif fleck == 15:
                lum += 0.22
            col = bayer_ramp(x, y, lum, CORK[1:])
            # Cast shadow directly inside top & left frame ledge
            if y == 13 or x == 8:
                col = CORK[0]
            elif y == 14 or x == 9:
                col = CORK[1]
            c.px(x, y, col)

    def draw_polaroid(
        ox: int,
        oy: int,
        w: int,
        h: int,
        tilt_step: int,
        paint_scene: Callable[[int, int, int, int], RGBA],
        pin_ramp: Sequence[RGBA],
    ) -> None:
        """Draw crisp miniature cream Polaroid snapshot w/ drop shadow, thick bottom chin & pushpin."""
        # Subtle cork drop shadow (+1, +1)
        for dy in range(h):
            sx = (dy * tilt_step) // h
            for dx in range(w):
                c.px(ox + dx + sx + 1, oy + dy + 1, CORK[0])
        # Cream Polaroid card body (1px dark inner border tint on bottom/right)
        for dy in range(h):
            sx = (dy * tilt_step) // h
            for dx in range(w):
                xx = ox + dx + sx
                yy = oy + dy
                if dy == h - 1 or dx == w - 1:
                    col = CREAM[2]
                elif dy == 0 or dx == 0:
                    col = CREAM[5]
                else:
                    col = CREAM[4]
                c.px(xx, yy, col)
        # Inner photo window (1px top/side margin, 3px iconic thick Polaroid chin!)
        pw = w - 2
        ph = h - 4
        for py in range(ph):
            sx = ((py + 1) * tilt_step) // h
            for px_i in range(pw):
                c.px(ox + 1 + px_i + sx, oy + 1 + py, paint_scene(px_i, py, pw, ph))
        # Subtle microscopic scribbled caption dash on thick bottom chin!
        chin_y = oy + h - 2
        chin_sx = ((h - 2) * tilt_step) // h
        c.hline(ox + 2 + chin_sx, ox + w - 4 + chin_sx, chin_y, CREAM[1])
        # Glossy bright pushpin tacked at top-center!
        pin_x = ox + w // 2
        pin_y = oy
        c.px(pin_x, pin_y + 1, INK_SOFT)  # tiny pin shadow dot
        c.rect(pin_x - 1, pin_y - 1, 2, 2, pin_ramp[1])
        c.px(pin_x - 1, pin_y - 1, pin_ramp[2])
        c.px(pin_x, pin_y, pin_ramp[0])

    pin_red = [hx("#781822"), hx("#d9323e"), hx("#ff8c8c")]
    pin_gold = [hx("#8a5412"), hx("#f2bd33"), hx("#fff4a8")]

    # Photo 1 (LEFT, staggered high, tilted slightly CCW): Green meadow + cute orange cat dot!
    def scene_meadow(px_i: int, py: int, pw: int, ph: int) -> RGBA:
        if py <= 3:
            if (px_i, py) in [(1, 1), (2, 1), (5, 0)]:
                return hx("#f2fbff")  # tiny cloud
            return hx("#7ac5eb") if py < 2 else hx("#a8e0f5")
        # Meadow grass
        if py == 4:
            col = MONSTERA[4]
        elif py == 5:
            col = MONSTERA[3]
        else:
            col = MONSTERA[2]
        # Cute little orange tabby cat sitting in the meadow w/ distinct tiny ears!
        if (px_i, py) in [(2, 4), (3, 4), (4, 4), (2, 5), (3, 5), (4, 5)]:
            return TABBY[3] if py == 4 else TABBY[2]
        if (px_i, py) in [(2, 3), (4, 3)]:
            return TABBY[4]  # two cute pointed cat ears!
        return col

    draw_polaroid(10, 15, 9, 11, -1, scene_meadow, pin_red)

    # Photo 2 (CENTER, staggered lower, tilted slightly CW): Sparkling blue koi pond!
    def scene_pond(px_i: int, py: int, pw: int, ph: int) -> RGBA:
        if py == 0:
            return MONSTERA[3] if px_i in (0, 1, 6) else WATER[4]
        col = WATER[5] if py <= 2 else (WATER[3] if py <= 4 else WATER[2])
        if (px_i, py) in [(1, 2), (2, 2), (1, 3)]:
            return MONSTERA[4]  # tiny green lilypad!
        if (px_i, py) in [(4, 3), (5, 4)]:
            return hx("#ff7b3b")  # bright orange koi fish pixel!
        if (px_i, py) == (3, 3):
            return hx("#fff8eb")  # white koi head!
        if (px_i, py) in [(5, 1), (2, 5)]:
            return WATER[7]  # water sparkle!
        return col

    draw_polaroid(20, 21, 9, 11, 1, scene_pond, pin_gold)

    # Photo 3 (RIGHT, staggered upper-right): Pink sunset castle silhouette! (homage to ref_01!)
    def scene_castle(px_i: int, py: int, pw: int, ph: int) -> RGBA:
        # Warm pink-peach sunset sky gradient
        sky = [hx("#c94b74"), hx("#eb6e7d"), hx("#f79b7e"), hx("#ffd18f"), hx("#ffeaab"), hx("#ffeaab"), hx("#d46a6a")]
        col = sky[min(len(sky) - 1, py)]
        # Bright golden sun peeking behind spire
        if (px_i, py) in [(3, 3), (4, 3)]:
            col = hx("#fff6cc")
        # Dark plum medieval castle spire & tower silhouettes!
        if py >= 5:
            return hx("#3d253d")
        if py == 4 and px_i in (1, 2, 3, 4, 5):
            return hx("#4a2d47")
        if py == 3 and px_i in (1, 3, 5):
            return hx("#593654")
        if py == 2 and px_i == 3:
            return hx("#593654")
        if py == 1 and px_i == 3:
            return hx("#4a2d47")
        return col

    draw_polaroid(30, 15, 9, 11, 0, scene_castle, pin_red)

    # 3. Cute MINI GOLDEN STAR STICKER in lower-left open cork space (cx=13, cy=30)
    star_px = [(13, 28), (12, 29), (13, 29), (14, 29), (11, 30), (12, 30), (13, 30), (14, 30), (15, 30), (12, 31), (14, 31)]
    for sx, sy in star_px:
        c.px(sx + 1, sy + 1, CORK[0])  # crisp mini shadow
    for sx, sy in star_px:
        c.px(sx, sy, BRASS[4])
    c.px(13, 29, BRASS[5])
    c.px(13, 28, BRASS[5])
    c.px(14, 31, BRASS[2])

    # Tiny cozy pastel sticky note / ticket scrap tucked bottom-right (x=32..37, y=28..32) + gold pin
    c.rect(33, 29, 5, 4, CORK[0])
    c.rect(32, 28, 5, 4, hx("#bce8e0"))
    c.hline(32, 36, 28, hx("#e3faf5"))
    c.hline(33, 35, 30, hx("#539e95"))
    c.px(34, 28, pin_gold[1])

    # Tiny secondary mini heart/dot sticker top-center above center Polaroid (x=23..25, y=15..17)
    c.px(23, 16, CORAL[3])
    c.px(25, 16, CORAL[3])
    c.px(24, 17, CORAL[2])
    c.px(23, 17, CORAL[2])
    c.px(25, 17, CORAL[2])
    c.px(24, 18, CORAL[1])

    c.outline(INK)
    c.center_wall(23.5, 23.5)
    return c


def frame_7_fish_plaque() -> PixelCanvas:
    """7: fish_plaque — wall-mounted carved walnut heraldic shield plaque w/ Golden Sardine trophy & brass nameplate!"""
    c = PixelCanvas()

    # 1. Carved WALNUT HERALDIC SHIELD PLAQUE w/ bevelled GOLDEN-OAK RIM (x=7..40, y=11..36 -> 34x26px)
    def shield_dist(x: int, y: int) -> float:
        """Signed-ish normalized distance (<=1.0 inside sculpted horizontal heraldic plaque)."""
        dx = (x - 23.5) / 16.0
        # Slight ornate crest peak at top center, scalloped shoulders, graceful tapered shield bottom
        crest = -0.14 * math.exp(-((dx * 3.0) ** 2))
        bottom_point = 0.16 * math.exp(-((dx * 2.4) ** 2))
        shoulder_pinch = 0.08 * math.sin(abs(dx) * math.pi * 2.0) ** 2
        half_h = 10.6 - shoulder_pinch * 8.0 + (2.0 if y < 23 else 1.8) * math.exp(-((dx * 2.6) ** 2))
        dy = (y - 23.5 - (crest + bottom_point) * 4.0) / max(5.5, half_h)
        # Squircle-shield blend (super-ellipse p=2.7 with slight bottom heraldic taper)
        taper = 1.0 - (0.14 * max(0.0, dy) ** 1.4)
        return (abs(dx / max(0.4, taper)) ** 2.6) + (abs(dy) ** 2.5)

    for y in range(10, 38):
        for x in range(6, 42):
            d = shield_dist(x, y)
            if d > 1.0:
                continue
            dx = x - 23.5
            dy = y - 23.5
            if d > 0.72:
                # Outer bevelled GOLDEN-OAK RIM!
                top_left = (dx * 0.45 + dy) < -1.0
                bot_right = (dx * 0.45 + dy) > 4.5
                if d > 0.88:
                    col = OAK[4] if top_left else (OAK[0] if bot_right else OAK[2])
                else:
                    col = OAK[3] if top_left else (OAK[1] if bot_right else OAK[2])
            elif d > 0.62:
                # Deep carved inner groove separating oak rim from dark walnut field!
                col = INK_SOFT
            else:
                # Deep rich polished WALNUT plaque center so the Golden Sardine pops brightly!
                grain = ((y * 5 + (x // 4)) % 7 == 0)
                radial = math.sqrt((dx / 14.0) ** 2 + (dy / 9.0) ** 2)
                if radial < 0.58:
                    col = WALNUT[2] if not grain else WALNUT[1]
                elif radial < 0.85:
                    col = WALNUT[1] if not grain else WALNUT[0]
                else:
                    col = WALNUT[0]
                if dx < -3 and dy < -3 and not grain:
                    col = WALNUT[2]
            c.px(x, y, col)

    # Ornate tiny brass mounting studs left & right
    c.px(10, 23, BRASS[5])
    c.px(37, 23, BRASS[3])

    # 2. Shimmering GOLDEN SARDINE PIXEL TROPHY mounted proudly across center (x=11..36, y=16..27, facing LEFT!)
    # Helper mask for sleek lively golden sardine silhouette
    def in_fish_body(x: int, y: int) -> bool:
        dx = x - 21.5
        if dx < -10 or dx > 10:
            return False
        # Gentle heroic upward nose & tail curve
        arch_y = 22.0 + 0.011 * (dx ** 2) - 0.04 * dx
        # Sleek plump sardine torpedo thickness
        t = (dx + 10.0) / 20.0  # 0=nose(left), 1=tailpeduncle(right)
        half_h = 3.7 * math.sin(math.pow(t, 0.72) * math.pi)
        half_h = max(0.85 if t > 0.82 else 0.0, half_h)
        return abs(y - arch_y) <= half_h

    # Subtle 3D cast drop shadow right onto walnut plate
    for y in range(16, 29):
        for x in range(11, 37):
            if in_fish_body(x, y):
                c.px(x + 1, y + 2, hx("#180c10"))
                c.px(x, y + 1, hx("#1d0f14"))

    # Crisp forked GOLDEN TAIL FIN on right w/ dark inner halo (x=30..36, y=17..26)
    tail_pts = [(30, 21), (35, 17), (36, 17), (33, 22), (36, 26), (35, 26), (30, 23)]
    c.poly(tail_pts, GOLD_FISH[3])
    c.line(31, 21, 35, 17, GOLD_FISH[5])
    c.line(31, 23, 35, 26, GOLD_FISH[1])
    c.line(31, 21, 34, 19, GOLD_FISH[4])
    c.line(31, 22, 34, 24, GOLD_FISH[2])

    # Crisp spiky CROWN DORSAL FIN on top spine w/ dark separation gap from oak rim! (x=19..25, y=15..18)
    crown_px = [
        (19, 18, 4), (20, 17, 5), (20, 18, 4),
        (21, 16, 6), (21, 17, 5), (21, 18, 4),
        (22, 17, 4), (22, 18, 3),
        (23, 16, 5), (23, 17, 4), (23, 18, 3),
        (24, 17, 3), (24, 18, 3),
        (25, 16, 5), (25, 17, 4), (25, 18, 2),
    ]
    for fx, fy, _ci in crown_px:
        for ox, oy in ((-1, 0), (1, 0), (0, -1)):
            c.px(fx + ox, fy + oy, INK)
    for fx, fy, ci in crown_px:
        c.px(fx, fy, GOLD_FISH[ci])

    # Small delicate ventral & anal fins beneath belly
    c.line(22, 25, 24, 26, GOLD_FISH[2])
    c.px(22, 25, GOLD_FISH[4])
    c.line(27, 25, 29, 26, GOLD_FISH[1])

    # Fill sardine body with crisp dark contour separation + glittering golden scales!
    fish_pixels: list[tuple[int, int]] = []
    for y in range(16, 28):
        for x in range(11, 32):
            if in_fish_body(x, y):
                fish_pixels.append((x, y))
    for fx, fy in fish_pixels:
        for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            if not in_fish_body(fx + ox, fy + oy) and c.is_opaque(fx + ox, fy + oy):
                if not any(fx + ox == cx_f and fy + oy == cy_f for cx_f, cy_f, _ in crown_px):
                    c.px(fx + ox, fy + oy, INK)
    for fx, fy in fish_pixels:
        dx = fx - 21.5
        arch_y = 22.0 + 0.011 * (dx ** 2) - 0.04 * dx
        ny = (fy - arch_y) / 3.6  # -1=top spine, +1=belly
        scale_edge = (fx >= 17) and (((fx + fy) % 3 == 0) and (fy % 2 == 1))
        if ny < -0.58:
            col = GOLD_FISH[5] if dx < 4 else GOLD_FISH[4]
        elif ny < -0.15:
            col = GOLD_FISH[4] if not scale_edge else GOLD_FISH[5]
        elif ny < 0.35:
            col = GOLD_FISH[3] if not scale_edge else GOLD_FISH[2]
        elif ny < 0.72:
            col = GOLD_FISH[2] if not scale_edge else GOLD_FISH[1]
        else:
            col = GOLD_FISH[1]
        c.px(fx, fy, col)

    # Pure white-gold specular gleam along proud arched dorsal shoulder!
    c.hline(17, 22, 19, GOLD_FISH[5])
    c.hline(18, 20, 19, GOLD_FISH[6])
    c.px(15, 20, GOLD_FISH[5])
    # Sculpted curved gill plate arc (x=16, y=20..24)
    c.px(16, 20, GOLD_FISH[1])
    c.px(17, 21, GOLD_FISH[0])
    c.px(17, 22, GOLD_FISH[0])
    c.px(16, 23, GOLD_FISH[1])
    # Side golden pectoral fin tucked behind gill!
    c.line(18, 22, 20, 23, GOLD_FISH[5])
    c.px(19, 23, GOLD_FISH[2])
    # Crisp expressive eye + tiny gleam + jaunty mouth line!
    c.rect(13, 20, 2, 2, INK)
    c.px(13, 20, GOLD_FISH[6])
    c.px(12, 23, GOLD_FISH[0])

    # Delicate tiny crisp glint sparkles resting cleanly in open dark walnut space!
    c.px(14, 17, GOLD_FISH[6])
    c.px(29, 17, GOLD_FISH[6])
    c.px(29, 16, GOLD_FISH[5])
    c.px(29, 18, GOLD_FISH[5])
    c.px(28, 17, GOLD_FISH[5])
    c.px(30, 17, GOLD_FISH[5])

    # 3. Engraved MINI BRASS NAMEPLATE beneath fish (x=17..30, y=28..32)!
    c.rect(17, 28, 14, 5, WALNUT[0])
    c.rect(17, 28, 14, 4, BRASS[3])
    c.hline(17, 30, 28, BRASS[5])
    c.vline(17, 28, 31, BRASS[4])
    c.hline(17, 30, 31, BRASS[1])
    c.vline(30, 28, 31, BRASS[1])
    # Tiny dark corner rivets
    c.px(18, 29, BRASS[0])
    c.px(29, 29, BRASS[0])
    # Microscopic "engraved" inscription script dashes!
    for ex in (20, 21, 22, 24, 25, 27):
        c.px(ex, 30, BRASS[0])
    c.px(21, 29, BRASS[1])
    c.px(25, 29, BRASS[1])

    c.outline(INK)
    c.center_wall(23.5, 23.5)
    return c


def frame_8_monstera() -> PixelCanvas:
    """8: monstera — lush terracotta clay pot holding bold split-leaf emerald/olive Monstera & delicate fern fronds!"""
    c = PixelCanvas()

    leaf_sep = hx("#11261c")

    # 1. Sturdy curving botanical stems rising visibly out of dark potting soil!
    c.line(23, 29, 23, 14, MONSTERA[2])
    c.line(22, 29, 15, 21, MONSTERA[2])
    c.line(24, 29, 32, 20, MONSTERA[1])
    c.line(22, 29, 16, 14, MONSTERA[1])
    c.line(25, 29, 31, 14, MONSTERA[1])

    # Delicate arching olive-lime FERN FRONDS sweeping gracefully around pot rim & top-right!
    for fx, fy, bright in [(18, 28, True), (16, 27, True), (14, 27, True), (12, 28, False), (10, 29, False)]:
        c.px(fx, fy, MONSTERA[3])
        c.px(fx, fy - 1, MONSTERA[5] if bright else MONSTERA[4])
        c.px(fx, fy + 1, MONSTERA[1])
    for fx, fy, bright in [(29, 28, True), (31, 27, True), (33, 27, False), (35, 28, False), (37, 29, False)]:
        c.px(fx, fy, MONSTERA[2])
        c.px(fx, fy - 1, MONSTERA[4] if bright else MONSTERA[3])
        c.px(fx, fy + 1, MONSTERA[1])

    # Back-layer shadowed fenestrated Monstera leaves (spaced outward so airy notches shine!)
    draw_monstera_leaf(c, 31.2, 14.2, 5.2, 5.8, -135, MONSTERA[:5], light_bias=-0.16, splits=(-0.22, 0.28), edge_sep=leaf_sep)
    draw_monstera_leaf(c, 16.0, 15.2, 5.1, 5.6, 132, MONSTERA[:5], light_bias=-0.06, splits=(-0.24, 0.28), edge_sep=leaf_sep)

    # 2. TERRACOTTA CLAY POT w/ flared rim & bottom drip saucer (x=15..32, y=29..43)
    c.ellipse(23.5, 29.8, 7.6, 1.8, WALNUT[0])
    for sx in (19, 22, 26, 28):
        c.px(sx, 29, WALNUT[1])

    # Shallow terracotta drip saucer on floor (x=15..32, y=41..43)
    for y in range(41, 44):
        hw = 8.4 if y == 41 else (7.8 if y == 42 else 7.0)
        for dx in range(-9, 10):
            if abs(dx) <= hw:
                t = (dx + hw) / (2.0 * hw)
                lum = 0.72 - t * 0.65 - (0.25 if y == 43 else 0.0)
                c.px(23 + dx if dx < 0 else 24 + dx - 1, y, bayer_ramp(23 + dx, y, lum, CLAY[:5]))
    c.hline(17, 30, 41, CLAY[0])

    # Tapered terracotta pot belly (y=33..41)
    for y in range(33, 42):
        ty = (y - 33) / 8.0
        hw = 7.6 - ty * 2.0
        for x in range(15, 33):
            dx = x - 23.5
            if abs(dx) > hw:
                continue
            rel = (dx + hw) / max(1.0, 2.0 * hw)
            lum = 0.85 - rel * 0.78 - ty * 0.14
            if y == 33:
                col = CLAY[0]
            elif y == 34:
                col = CLAY[max(0, min(3, int(lum * 3.8)))]
            else:
                col = bayer_ramp(x, y, lum, CLAY)
            c.px(x, y, col)
    c.vline(18, 35, 39, CLAY[4])
    c.vline(19, 35, 38, CLAY[3])

    # Thick rolled terracotta RIM COLLAR (x=14..33, y=30..33)
    for y in range(30, 34):
        for x in range(14, 34):
            rel = (x - 14) / 19.0
            lum = 0.88 - rel * 0.76
            if y == 30:
                col = CLAY[5] if rel < 0.42 else (CLAY[4] if rel < 0.72 else CLAY[2])
            elif y == 33:
                col = CLAY[1] if rel < 0.5 else CLAY[0]
            else:
                col = bayer_ramp(x, y, lum, CLAY)
            c.px(x, y, col)
    c.hline(16, 19, 30, CLAY[5])
    c.hline(16, 31, 33, CLAY[0])

    # 3. Foreground heroic DISTINCT SPLIT-LEAF MONSTERA LEAVES w/ crisp dark blade separation!
    c.line(22, 29, 17, 24, MONSTERA[3])
    c.line(24, 29, 29, 24, MONSTERA[2])
    c.line(23, 29, 23, 20, MONSTERA[4])

    # Left sweeping split-leaf blade
    draw_monstera_leaf(c, 13.8, 22.8, 5.4, 5.6, 56, MONSTERA[1:], light_bias=0.14, splits=(-0.22, 0.30), edge_sep=leaf_sep)
    # Right sweeping split-leaf blade (deeper rich emerald shadow tone!)
    draw_monstera_leaf(c, 33.2, 22.6, 5.3, 5.6, -58, MONSTERA[:6], light_bias=-0.04, splits=(-0.22, 0.30), edge_sep=leaf_sep)
    # Hero crown top-center sunlit Monstera leaf (bold deep side fenestrations!)
    draw_monstera_leaf(c, 22.8, 12.2, 6.2, 6.3, 172, MONSTERA[1:], light_bias=0.22, splits=(-0.28, 0.28), edge_sep=leaf_sep)
    # Crisp foreground lower overlapping heart-leaf dipping right over the rim!
    draw_monstera_leaf(c, 23.6, 25.0, 4.6, 4.8, 10, MONSTERA[1:], light_bias=0.10, splits=(-0.10, 0.35), edge_sep=leaf_sep)

    c.outline(INK)
    c.ground_and_center(GROUND_Y, 23.5)
    return c


def frame_9_floor_lamp() -> PixelCanvas:
    """9: floor_lamp — handcrafted Japanese andon wood & glowing rice-paper floor lamp w/ Bayer warm gradient & brass finial!"""
    c = PixelCanvas()

    # 1. Sturdy WALNUT CROSS-FOOT BASE PLINTH (x=14..33, y=39..43)
    c.poly([(16, 39), (31, 39), (33, 41), (14, 41)], WALNUT[4])
    c.hline(16, 31, 39, WALNUT[5])
    c.hline(15, 32, 40, WALNUT[3])
    c.rect(14, 41, 20, 3, WALNUT[1])
    c.hline(14, 33, 41, WALNUT[2])
    c.hline(14, 22, 41, WALNUT[3])
    c.hline(14, 33, 43, WALNUT[0])
    # Clean little arched gap between left & right base feet
    c.hline(19, 28, 43, TRANSPARENT)
    c.hline(18, 29, 42, WALNUT[0])

    # 2. LATTICE WALNUT LOWER STAND (x=16..31, y=28..39) — clean airy handcrafted kumiko openings!
    # Outer vertical front walnut corner legs
    c.rect(16, 28, 2, 12, WALNUT[3])
    c.vline(16, 28, 39, WALNUT[4])
    c.rect(30, 28, 2, 12, WALNUT[1])
    c.vline(31, 28, 39, WALNUT[0])
    # Clean warm lower wood shelf stretcher & top rail
    c.hline(17, 30, 34, WALNUT[3])
    c.hline(17, 30, 35, WALNUT[1])
    c.hline(17, 30, 28, WALNUT[1])
    # Slender center vertical stile dividing clean airy twin lattice windows (no eye-like pinholes!)
    c.vline(23, 28, 39, WALNUT[2])
    c.vline(24, 28, 39, WALNUT[1])
    # Solid warm recessed dark-walnut backing panel on upper kumiko chevron bay & lower slatted bay!
    c.rect(18, 29, 5, 5, WALNUT[0])
    c.rect(25, 29, 5, 5, WALNUT[0])
    c.line(18, 33, 22, 29, WALNUT[3])
    c.line(29, 33, 25, 29, WALNUT[2])
    # Lower bay vertical kumiko timber slats (eliminates stray white-slit pinholes on light walls!)
    c.rect(18, 36, 5, 3, WALNUT[1])
    c.rect(25, 36, 5, 3, WALNUT[0])
    for sx in (19, 21, 26, 28):
        c.vline(sx, 36, 38, WALNUT[3] if sx < 24 else WALNUT[2])
    # Warm gentle lamp light bounce kissing the top of the cross-stretcher & base!
    c.hline(19, 28, 34, OAK[3])
    c.hline(18, 29, 39, OAK[3])

    # 3. GLOWING BUTTER-CREAM RICE-PAPER LANTERN SHADE (x=15..32, y=10..27)!
    # Exact target warm gradient: #fff6d1 -> #ffe094 -> #f2b963 w/ 4x4 Bayer dithering!
    glow_ramp = [hx("#d99645"), hx("#f2b963"), hx("#ffd078"), hx("#ffe094"), hx("#fff6d1"), hx("#fffef2")]
    for y in range(11, 27):
        ny = (y - 18.2) / 8.2
        for x in range(16, 32):
            nx = (x - 23.5) / 8.0
            # Radiant warm core inside center of lantern falling gently toward wooden frame edges!
            radial = math.sqrt(nx * nx * 0.85 + ny * ny * 0.72)
            # Subtle brighter upper-left candle core warmth
            core = 1.04 - radial * 0.88 - (0.08 if x >= 29 else 0.0) - (0.10 if y in (11, 26) else 0.0)
            col = bayer_ramp(x, y, max(0.0, min(0.999, core)), glow_ramp)
            c.px(x, y, col)

    # Delicate fine inner SHOJI RICE-PAPER LATTICE MUNTIN RIBS (soft warm walnut/amber so glow shines through!)
    muntin_v = hx("#9c6234")
    muntin_h = hx("#875129")
    muntin_edge = WALNUT[1]
    for mx in (20, 27):
        c.vline(mx, 11, 26, muntin_v)
        # Warm backlit halo tint right beside center of vertical ribs
        for my in range(15, 22):
            c.px(mx, my, hx("#b5763f"))
    for my in (15, 21):
        c.hline(16, 31, my, muntin_h)
        c.hline(21, 26, my, hx("#b0713c"))
    # Crisp wood corner posts framing the glowing lantern!
    c.vline(15, 10, 27, WALNUT[4])
    c.vline(16, 10, 27, WALNUT[2])
    c.vline(31, 10, 27, WALNUT[2])
    c.vline(32, 10, 27, WALNUT[0])
    # Top & bottom walnut lantern frame rails
    c.rect(14, 26, 20, 2, WALNUT[2])
    c.hline(14, 33, 26, WALNUT[4])
    c.hline(18, 29, 26, OAK[3])  # warm down-glow rim reflection!
    c.hline(14, 33, 27, WALNUT[0])
    # Flared pagoda-like top cap rail
    c.rect(14, 9, 20, 2, WALNUT[2])
    c.hline(14, 33, 9, WALNUT[5])
    c.hline(14, 33, 10, WALNUT[1])
    # Little decorative upturned corner eave nibs
    c.px(13, 9, WALNUT[4])
    c.px(34, 9, WALNUT[1])
    # Subtle intersection dots on lattice ribs
    for mx in (20, 27):
        for my in (15, 21):
            c.px(mx, my, muntin_edge)

    # 4. Stepped walnut crown collar + gleaming BRASS FINIAL CAP (y=5..8)
    c.rect(18, 8, 12, 1, WALNUT[3])
    c.hline(18, 25, 8, WALNUT[4])
    c.rect(20, 7, 8, 1, WALNUT[2])
    c.hline(20, 24, 7, WALNUT[4])
    # Gleaming brass lotus finial orb & tip!
    c.rect(22, 6, 4, 2, BRASS[3])
    c.px(22, 6, BRASS[5])
    c.px(23, 6, BRASS[4])
    c.px(25, 7, BRASS[1])
    c.hline(23, 24, 5, BRASS[4])
    c.px(23, 5, BRASS[5])

    c.outline(INK)
    c.ground_and_center(GROUND_Y, 23.5)
    return c


def frame_10_yarn_chest() -> PixelCanvas:
    """10: yarn_chest — open-lid rustic cedar toy chest w/ iron straps, brass latch, overflowing colorful yarn balls & crimson-feathered cat wand!"""
    c = PixelCanvas()

    # 1. PROPPED-OPEN HINGED CEDAR LID angled behind chest (x=8..37, y=19..29)
    lid_pts = [(10, 19), (35, 19), (37, 29), (8, 29)]
    c.poly(lid_pts, CEDAR[1])
    # Thick outer bevel edge of open lid
    c.hline(10, 35, 19, CEDAR[4])
    c.hline(9, 36, 20, CEDAR[3])
    c.line(10, 19, 8, 29, CEDAR[3])
    c.line(35, 19, 37, 29, CEDAR[0])
    # Dark recessed interior cedar plank panels inside lid
    for y in range(21, 29):
        t = (y - 21) / 8.0
        lx = int(round(11 - t * 1.6))
        rx = int(round(34 + t * 1.6))
        col = CEDAR[0] if (y in (23, 26)) else (CEDAR[1] if y >= 25 else CEDAR[2])
        c.hline(lx, rx, y, col)
    # Iron corner hinge straps hugging the open lid edges
    for ix in (11, 33):
        c.rect(ix, 19, 2, 4, IRON[2])
        c.px(ix, 19, IRON[4])
        c.px(ix, 21, IRON[4])  # rivet glint
    # Subtle brass hinge knuckles right along back rim
    c.px(12, 28, BRASS[3])
    c.px(33, 28, BRASS[3])

    # 2. Cute CRIMSON-FEATHERED CAT WAND sticking out diagonally upward-right! (x=27..41, y=16..27)
    # Slender golden-oak wand stick
    c.line(27, 27, 36, 18, OAK[3])
    c.line(27, 26, 35, 18, OAK[4])
    # Tiny golden bell + short string tip!
    c.px(36, 18, BRASS[4])
    c.px(37, 17, BRASS[5])
    # Plump vibrant crimson & coral feathered plume bursting off the wand tip!
    c.ellipse(39.0, 19.0, 2.5, 1.8, CORAL[2])
    c.line(37, 18, 41, 17, CORAL[3])
    c.line(37, 18, 42, 19, CORAL[2])
    c.line(37, 18, 40, 21, CORAL[1])
    c.px(39, 17, CORAL[4])
    c.px(41, 17, CREAM[5])  # downy white feather tip!
    c.px(42, 19, CORAL[4])
    c.px(40, 21, CORAL[0])

    # 3. OVERFLOWING ROUND TEXTURED YARN BALLS piled inside chest mouth! (y=22..31)
    # Back row first so front balls overlap cleanly with crisp depth
    yarn_gold = [hx("#8f5512"), hx("#d68f20"), hx("#ffcf45"), hx("#fff4ad")]
    draw_yarn_ball(c, 19.5, 25.0, 4.1, TURQ, tilt=-1)       # bright turquoise (center-left back)
    draw_yarn_ball(c, 30.0, 25.8, 3.8, LAVENDER, tilt=1)    # soft lavender (right back)
    # Dark separation ring dots between overlapping yarn balls
    c.ellipse(14.0, 27.6, 4.4, 4.0, INK_SOFT)
    c.ellipse(25.2, 27.4, 4.2, 3.9, INK_SOFT)
    draw_yarn_ball(c, 14.0, 27.6, 4.0, CORAL, tilt=1)       # coral-rose (left front!)
    draw_yarn_ball(c, 25.2, 27.4, 3.9, yarn_gold, tilt=-1)  # butter-yellow (center-right front!)

    # 4. RUSTIC CEDAR FRONT CHEST BOX (x=7..38, y=29..43)
    # Top lip rim cutting cleanly across bottom of yarn balls
    c.rect(7, 29, 32, 2, CEDAR[4])
    c.hline(7, 28, 29, CEDAR[5])
    c.hline(7, 38, 30, CEDAR[2])
    # Main horizontal plank front wall (y=31..43)
    for y in range(31, 44):
        is_seam = y in (34, 38, 42)
        for x in range(7, 39):
            rel = (x - 7) / 31.0
            if is_seam:
                col = CEDAR[0]
            elif y == 31:
                col = CEDAR[1]  # under-lip cast shadow
            else:
                lum = 0.72 - rel * 0.42 - ((y - 31) / 13.0) * 0.22
                # Subtle horizontal wood grain texture
                if ((x // 3 + y * 5) % 6 == 0) and not is_seam:
                    lum -= 0.12
                col = bayer_ramp(x, y, lum, CEDAR[:5])
            c.px(x, y, col)
    c.hline(7, 38, 43, CEDAR[0])

    # Heavy DARK-IRON CORNER STRAPS & side vertical bands w/ shiny rivets!
    for sx, is_left in ((7, True), (36, False)):
        c.rect(sx, 29, 3, 15, IRON[2] if is_left else IRON[1])
        c.vline(sx, 29, 43, IRON[3] if is_left else IRON[2])
        c.vline(sx + 2, 29, 43, IRON[0])
        for ry in (30, 36, 41):
            c.px(sx + 1, ry, IRON[4] if is_left else IRON[3])
    # Inner vertical iron binding straps
    for sx in (14, 30):
        c.rect(sx, 30, 2, 14, IRON[1])
        c.vline(sx, 30, 42, IRON[2])
        c.px(sx, 32, IRON[4])
        c.px(sx, 40, IRON[4])
    # Bottom corner iron L-brackets
    c.hline(7, 11, 42, IRON[2])
    c.hline(34, 38, 42, IRON[1])

    # Center gleaming BRASS LATCH / CLASP PLATE (x=20..25, y=30..35)!
    c.rect(20, 30, 6, 6, IRON[0])
    c.rect(20, 30, 6, 5, BRASS[3])
    c.hline(20, 25, 30, BRASS[5])
    c.vline(20, 30, 34, BRASS[4])
    c.hline(20, 25, 34, BRASS[1])
    c.vline(25, 30, 34, BRASS[1])
    c.px(22, 32, INK)  # tiny keyhole!
    c.px(23, 32, INK)
    c.px(22, 33, BRASS[0])

    # Adorable trailing coral yarn thread curling casually over front-left lip!
    for tx, ty, ci in [
        (11, 29, 3), (11, 30, 3), (12, 31, 2), (12, 32, 3),
        (11, 33, 2), (10, 34, 3), (11, 35, 1),
    ]:
        c.px(tx, ty, CORAL[ci])

    c.outline(INK)
    c.ground_and_center(GROUND_Y, 23.5)
    return c


def frame_11_nap_basket() -> PixelCanvas:
    """11: nap_basket — plump round woven wicker basket bed w/ diagonal rattan weave, quilted rose-cream cushion & folded plaid corner blanket!"""
    c = PixelCanvas()

    cx = 23.5

    # 1. Back rim of round woven wicker basket (y=26..34)
    for y in range(26, 36):
        for x in range(7, 41):
            dx = (x - cx) / 16.2
            dy = (y - 32.5) / 6.2
            d = dx * dx + dy * dy
            if 0.62 <= d <= 1.0 and y <= 33:
                # Braided diagonal twisted rattan rope texture!
                braid = (x + y * 2) % 4
                is_right = x > 30
                if braid == 0:
                    col = WICKER[0]
                elif braid == 1:
                    col = WICKER[2] if is_right else WICKER[4]
                elif braid == 2:
                    col = WICKER[3] if is_right else WICKER[5]
                else:
                    col = WICKER[1] if is_right else WICKER[2]
                c.px(x, y, col)

    # 2. FLUFFY QUILTED ROSE-PINK & CREAM CUSHION nestled plumply inside! (x=10..37, y=24..36)
    for y in range(24, 37):
        for x in range(10, 38):
            dx = (x - cx) / 13.2
            dy = (y - 30.8) / 5.4
            # Slight pillowy lobe puff contour
            puff = 0.045 * math.cos(dx * math.pi * 3.0)
            d = dx * dx + dy * dy + puff
            if d > 1.0:
                continue
            # Soft cream piping cord hugging outer rim of rose cushion!
            if d > 0.80:
                col = CREAM[5] if (dx < 0.2 and dy < 0.1) else (CREAM[2] if dx > 0.4 else CREAM[4])
            else:
                # Plump upper-left lighting + gentle cozy center sleeping dip!
                center_dip = -0.14 * math.exp(-((dx * 2.2) ** 2 + ((dy - 0.1) * 2.4) ** 2))
                lum = 0.68 - dx * 0.28 - dy * 0.30 + center_dip
                # Diagonal diamond quilt stitch lines!
                q1 = (x + y * 2) % 6 == 0
                q2 = (x - y * 2) % 6 == 0
                if q1 and q2:
                    col = CREAM[4]  # tiny cozy cream tufted button dot!
                elif q1 or q2:
                    col = ROSE[1]   # soft recessed quilt seam!
                else:
                    col = bayer_ramp(x, y, lum, ROSE)
            c.px(x, y, col)
    # Extra soft cream-pink puff highlight along back-left top crest of pillow
    c.hline(15, 22, 26, ROSE[4])
    c.hline(16, 19, 26, hx("#ffe8ec"))

    # 3. Front outer curved WOVEN WICKER BASKET BELLY w/ low cozy cat entrance dip! (x=7..40, y=31..43)
    for y in range(31, 44):
        ty = (y - 31) / 12.0  # 0=upper rim, 1=floor bottom
        # Plump rounded oval bowl tapering gently toward grounded floor base
        hw = 16.4 - (ty ** 2.1) * 4.4
        for x in range(7, 41):
            dx = x - cx
            if abs(dx) > hw:
                continue
            # Inviting dipped front-center cat entrance curve along top rim!
            nx = dx / max(1.0, hw)
            rim_y = 33.4 + 2.5 * math.exp(-((nx * 2.1) ** 2)) - 1.8 * (nx ** 2)
            # Round bottom belly outline slightly near corners
            bot_y = 43.3 - 2.2 * (max(0.0, abs(nx) - 0.55) / 0.45) ** 1.8
            if y < rim_y or y > bot_y:
                continue
            dist_from_rim = y - rim_y
            is_rim = dist_from_rim < 2.2
            is_right = dx > 7.5
            is_left = dx < -6.5
            if is_rim:
                # Thick braided diagonal rattan front rim roll!
                braid = (x - y * 2) % 4
                if dist_from_rim >= 1.6:
                    col = WICKER[0]  # deep crease directly beneath rolled rim!
                elif braid == 0:
                    col = WICKER[1]
                elif braid == 1:
                    col = WICKER[2] if is_right else WICKER[4]
                elif braid == 2:
                    col = WICKER[3] if is_right else WICKER[5]
                else:
                    col = WICKER[1] if is_right else WICKER[3]
            else:
                # Rich diagonal herringbone / diamond basketweave rattan texture!
                row_band = (y - 34) // 2
                diag = ((x + y) // 2) % 2
                rib_seam = ((y - 34) % 2 == 1) and ((x + row_band * 2) % 4 == 0)
                lum = 0.64 - (dx / 16.4) * 0.34 - (ty ** 1.3) * 0.34
                if rib_seam:
                    col = WICKER[0]
                elif diag == 0:
                    col = bayer_ramp(x, y, lum + 0.14, WICKER)
                else:
                    col = bayer_ramp(x, y, lum - 0.12, WICKER[:5])
                if is_left and diag == 0 and y < 40:
                    col = WICKER[4]
                if y >= bot_y - 0.9:
                    col = WICKER[0]  # warm grounded bottom rim band!
            c.px(x, y, col)

    # 4. FOLDED PLAID CORNER BLANKET draped adorably over front-right wicker rim! (x=27..38, y=30..40)
    blanket_pts = [(28, 30), (35, 31), (37, 36), (34, 40), (28, 38), (27, 33)]
    temp = PixelCanvas()
    temp.poly(blanket_pts, (255, 255, 255, 255))
    # Crisp 1px dark contour rim separating folded plaid cloth cleanly off the textured wicker basket!
    ba = temp.arr[:, :, 3] > 127
    b_up = np.zeros_like(ba); b_dn = np.zeros_like(ba)
    b_lt = np.zeros_like(ba); b_rt = np.zeros_like(ba)
    b_up[1:, :] = ba[:-1, :]; b_dn[:-1, :] = ba[1:, :]
    b_lt[:, 1:] = ba[:, :-1]; b_rt[:, :-1] = ba[:, 1:]
    b_ring = (b_up | b_dn | b_lt | b_rt) & (~ba) & (c.arr[:, :, 3] > 127)
    c.arr[b_ring] = INK_SOFT
    # Extra subtle bottom drop shadow onto wicker
    for y in range(32, 41):
        for x in range(27, 38):
            if temp.is_opaque(x, y) and c.is_opaque(x, y + 1) and not temp.is_opaque(x, y + 1):
                c.px(x, y + 1, INK)
    # Clean, bold 2px-check cream & coral plaid pattern (reads effortlessly at 1x!)
    for y in range(30, 41):
        for x in range(27, 38):
            if not temp.is_opaque(x, y):
                continue
            over_rim = y >= 33
            u = ((x - 27) // 2) % 2 == 0
            v = ((y - 30) // 2) % 2 == 0
            if u and v:
                col = CORAL[1] if over_rim else CORAL[2]
            elif u or v:
                col = CORAL[3] if over_rim else CORAL[4]
            else:
                col = CREAM[4] if over_rim else CREAM[5]
            # Crisp bright sunlit fold highlight right across top bend of wicker rim (y=32)!
            if y == 32:
                col = CREAM[5] if not (u and v) else CORAL[3]
            elif x == 36 or y == 39:
                col = CORAL[0] if (u or v) else CREAM[2]
            c.px(x, y, col)
    # Cute crisp cream hem edge tabs along bottom border
    for fx, fy in [(29, 39), (32, 40), (35, 39)]:
        c.px(fx, fy, CREAM[5])

    c.outline(INK)
    c.ground_and_center(GROUND_Y, 23.5)
    return c


# ==============================================================================
# SHEET ASSEMBLY, STRICT VERIFICATION & IN-CONTEXT 3x INSPECTION PREVIEW
# ==============================================================================

FRAME_SPECS: list[tuple[str, bool, Callable[[], PixelCanvas]]] = [
    # (name, is_floor_grounded, draw_fn)
    ("kotatsu",       True,  frame_0_kotatsu),
    ("cat_tree",      True,  frame_1_cat_tree),
    ("fireplace",     True,  frame_2_fireplace),
    ("aquarium",      True,  frame_3_aquarium),
    ("bookshelf",     True,  frame_4_bookshelf),
    ("tea_stove",     True,  frame_5_tea_stove),
    ("polaroid_wall", False, frame_6_polaroid_wall),
    ("fish_plaque",   False, frame_7_fish_plaque),
    ("monstera",      True,  frame_8_monstera),
    ("floor_lamp",    True,  frame_9_floor_lamp),
    ("yarn_chest",    True,  frame_10_yarn_chest),
    ("nap_basket",    True,  frame_11_nap_basket),
]


def build_sheet() -> tuple[Image.Image, list[PixelCanvas]]:
    sheet = PixelCanvas(SHEET_W, SHEET_H)
    frames: list[PixelCanvas] = []
    for idx, (_name, _is_floor, fn) in enumerate(FRAME_SPECS):
        fr = fn()
        frames.append(fr)
        col = idx % COLS
        row = idx // COLS
        sheet.blit(fr, col * CELL, row * CELL)
    return sheet.to_image(), frames


def verify_sheet(img: Image.Image) -> list[dict[str, object]]:
    """Run strict automated QA assertions on cottage_furniture.png."""
    assert img.mode == "RGBA", f"Expected RGBA mode, got {img.mode}"
    assert img.size == (SHEET_W, SHEET_H), f"Expected ({SHEET_W}, {SHEET_H}), got {img.size}"

    arr = np.array(img, dtype=np.uint8)
    alphas = set(np.unique(arr[:, :, 3]).tolist())
    assert alphas.issubset({0, 255}), f"Non-binary alpha values detected: {sorted(alphas)}"
    assert alphas == {0, 255}, f"Expected both transparent and opaque pixels, got: {sorted(alphas)}"

    # Ensure zero dirty RGB under transparent pixels
    trans_rgb = arr[arr[:, :, 3] == 0][:, :3]
    assert int(trans_rgb.max()) == 0, "Non-zero RGB found in fully transparent pixels!"

    stats: list[dict[str, object]] = []
    for idx, (name, is_floor, _fn) in enumerate(FRAME_SPECS):
        col = idx % COLS
        row = idx // COLS
        cell = arr[row * CELL:(row + 1) * CELL, col * CELL:(col + 1) * CELL]
        opaque = cell[:, :, 3] == 255
        count = int(opaque.sum())
        assert count > 0, f"Frame {idx} ({name}) is EMPTY!"

        # Zero pixels touching cell edge x=0, x=47, y=0, y=47!
        assert not opaque[:, 0].any(), f"Frame {idx} ({name}) touches left border x=0!"
        assert not opaque[:, CELL - 1].any(), f"Frame {idx} ({name}) touches right border x={CELL - 1}!"
        assert not opaque[0, :].any(), f"Frame {idx} ({name}) touches top border y=0!"
        assert not opaque[CELL - 1, :].any(), f"Frame {idx} ({name}) touches bottom border y={CELL - 1}!"

        ys, xs = np.where(opaque)
        x0, x1 = int(xs.min()), int(xs.max())
        y0, y1 = int(ys.min()), int(ys.max())
        w, h = x1 - x0 + 1, y1 - y0 + 1
        cx = 0.5 * (x0 + x1)
        cy = 0.5 * (y0 + y1)

        if is_floor:
            assert y1 == GROUND_Y, f"Floor frame {idx} ({name}) bottom y={y1}, expected {GROUND_Y}!"
            # Verify bottom-most pixels are INK outline (#1c1420)
            bot_cols = cell[y1, opaque[y1]][:, :3]
            ink_rgb = np.array(INK[:3], dtype=np.uint8)
            assert np.all(bot_cols == ink_rgb), f"Floor frame {idx} ({name}) bottom row not crisp #1c1420 outline!"
        else:
            assert 21.0 <= cy <= 26.0, f"Wall frame {idx} ({name}) vertical center cy={cy:.1f} off from 24!"

        stats.append({
            "idx": idx,
            "name": name,
            "kind": "floor" if is_floor else "wall",
            "bbox": (x0, y0, x1, y1),
            "size": (w, h),
            "cx": round(cx, 1),
            "cy": round(cy, 1),
            "px": count,
        })

    return stats


def make_checkerboard(w: int, h: int, sq: int = 8) -> Image.Image:
    ys, xs = np.indices((h, w))
    par = ((xs // sq) + (ys // sq)) & 1
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    arr[par == 0] = (38, 32, 44, 255)
    arr[par == 1] = (54, 46, 62, 255)
    return Image.fromarray(arr, mode="RGBA")


def make_cottage_wall_floor_swatch(w: int, h: int, floor_y: int) -> Image.Image:
    """Cozy 1x virtual-resolution timber wall + wainscoting + honey wood plank floor swatch."""
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    for y in range(h):
        for x in range(w):
            if y < floor_y - 16:
                # Warm storybook cream-apricot cottage plaster w/ subtle vertical timber studs
                if x % 48 in (0, 1):
                    col = (104, 68, 48, 255)
                elif y % 2 == 0 and (x * 7 + y * 13) % 19 == 0:
                    col = (224, 200, 166, 255)
                else:
                    col = (234, 212, 178, 255)
            elif y == floor_y - 16:
                # Chair rail ledge
                col = (138, 90, 58, 255)
            elif y < floor_y:
                # Warm beadboard wood wainscoting
                if y == floor_y - 1:
                    col = (66, 40, 28, 255)
                elif y == floor_y - 15:
                    col = (78, 48, 34, 255)
                elif x % 6 == 0:
                    col = (108, 68, 44, 255)
                else:
                    col = (140, 92, 58, 255) if (x % 6) in (1, 2) else (126, 80, 50, 255)
            else:
                # Cozy honey-oak horizontal floor planks (staggered seams)
                row = (y - floor_y) // 6
                ry = (y - floor_y) % 6
                bx = (x + (row % 2) * 18) % 36
                if ry == 0 or bx == 0:
                    col = (94, 58, 36, 255)
                elif ry == 1:
                    col = (176, 126, 78, 255) if (row % 2 == 0) else (166, 118, 72, 255)
                else:
                    col = (158, 110, 66, 255) if ((x // 3 + row) % 5 != 0) else (146, 100, 60, 255)
            arr[y, x] = col
    return Image.fromarray(arr, mode="RGBA")


def build_preview(sheet_img: Image.Image, out_path: Path) -> None:
    """Build 3x nearest-neighbor visual QA preview over dark checkerboard AND cozy cottage room swatch."""
    scale = 3
    pad = 16
    header_h = 26
    label_h = 18

    grid_w = SHEET_W * scale  # 864
    grid_h = SHEET_H * scale  # 288

    # Section 1: 3x Dark Checkerboard with cell guides + y=44 groundline ticks + labels
    sec1_h = header_h + ROWS * (CELL * scale + label_h) + 8
    # Section 2: 3x Cozy Timber Wall + Floor In-Context Grid (each row sits on its own wall+floor strip!)
    sec2_h = header_h + ROWS * (CELL * scale + label_h) + 8
    # Section 3: 3x Mini Cozy Living Room Diorama grouping items naturally at exact pixel scale!
    room_w_1x, room_h_1x = 288, 92
    sec3_h = header_h + room_h_1x * scale + 12

    total_w = grid_w + pad * 2
    total_h = pad + sec1_h + 12 + sec2_h + 12 + sec3_h + pad

    canvas = Image.new("RGBA", (total_w, total_h), (24, 19, 28, 255))
    draw = ImageDraw.Draw(canvas)

    def blit_cell_3x(dst: Image.Image, idx: int, ox: int, oy: int) -> None:
        c_col = idx % COLS
        c_row = idx // COLS
        crop = sheet_img.crop((c_col * CELL, c_row * CELL, (c_col + 1) * CELL, (c_row + 1) * CELL))
        up = crop.resize((CELL * scale, CELL * scale), Image.Resampling.NEAREST)
        dst.alpha_composite(up, (ox, oy))

    # --- SECTION 1: Dark Checkerboard ---
    y_cur = pad
    draw.text((pad, y_cur + 4), "1. COTTAGE FURNITURE PACK  288x96 (12 x 48x48) -- 3x NEAREST ON DARK CHECKERBOARD  [gold tick = y=44 ground]", fill=(255, 240, 205, 255))
    y_cur += header_h
    for r in range(ROWS):
        ry = y_cur + r * (CELL * scale + label_h)
        chk = make_checkerboard(grid_w, CELL * scale, sq=12)
        canvas.alpha_composite(chk, (pad, ry))
        for col in range(COLS):
            idx = r * COLS + col
            name, is_floor, _ = FRAME_SPECS[idx]
            cx_o = pad + col * CELL * scale
            # Subtle 1px cell border grid
            draw.rectangle([cx_o, ry, cx_o + CELL * scale - 1, ry + CELL * scale - 1], outline=(82, 72, 94, 255))
            if is_floor:
                gy = ry + GROUND_Y * scale + (scale - 1)
                draw.line([cx_o + 2, gy, cx_o + 14, gy], fill=(242, 190, 56, 255))
                draw.line([cx_o + CELL * scale - 15, gy, cx_o + CELL * scale - 3, gy], fill=(242, 190, 56, 255))
            else:
                my = ry + 24 * scale
                draw.line([cx_o + 2, my, cx_o + 10, my], fill=(94, 192, 201, 255))
                draw.line([cx_o + CELL * scale - 11, my, cx_o + CELL * scale - 3, my], fill=(94, 192, 201, 255))
            blit_cell_3x(canvas, idx, cx_o, ry)
            tag = f"{idx}: {name}" + (" [wall]" if not is_floor else "")
            draw.text((cx_o + 6, ry + CELL * scale + 3), tag, fill=(215, 205, 224, 255))

    # --- SECTION 2: Warm Timber Wall + Plank Floor Swatch ---
    y_cur = pad + sec1_h + 12
    draw.text((pad, y_cur + 4), "2. IN-CONTEXT READABILITY & GROUNDING -- 3x OVER WARM COZY TIMBER WALL + FLOOR SWATCH", fill=(255, 240, 205, 255))
    y_cur += header_h
    for r in range(ROWS):
        ry = y_cur + r * (CELL * scale + label_h)
        sw1x = make_cottage_wall_floor_swatch(SHEET_W, CELL, floor_y=36)
        sw3x = sw1x.resize((grid_w, CELL * scale), Image.Resampling.NEAREST)
        canvas.alpha_composite(sw3x, (pad, ry))
        for col in range(COLS):
            idx = r * COLS + col
            name, is_floor, _ = FRAME_SPECS[idx]
            cx_o = pad + col * CELL * scale
            if is_floor:
                # Preview-only subtle contact shadow under grounded sprite
                sh = Image.new("RGBA", (CELL * scale, CELL * scale), (0, 0, 0, 0))
                sd = ImageDraw.Draw(sh)
                sd.ellipse([18, (GROUND_Y - 2) * scale, CELL * scale - 18, (GROUND_Y + 3) * scale], fill=(42, 24, 18, 85))
                canvas.alpha_composite(sh, (cx_o, ry))
            blit_cell_3x(canvas, idx, cx_o, ry)
            draw.text((cx_o + 6, ry + CELL * scale + 3), f"{idx}: {name}", fill=(242, 218, 178, 255))

    # --- SECTION 3: Mini Cozy Cottage Living Room Mockup (1x composed -> 3x NN) ---
    y_cur = pad + sec1_h + 12 + sec2_h + 12
    draw.text((pad, y_cur + 4), "3. COZY COTTAGE DIORAMA COMPOSITION TEST (1x pixel-grid composed -> 3x nearest-neighbor)", fill=(255, 240, 205, 255))
    y_cur += header_h
    room = make_cottage_wall_floor_swatch(room_w_1x, room_h_1x, floor_y=52)
    # Soft warm cream rug under kotatsu (preview-only prop)
    rd = ImageDraw.Draw(room)
    rd.rectangle([94, 62, 168, 87], fill=(122, 74, 62, 255), outline=(74, 42, 34, 255))
    rd.rectangle([97, 65, 165, 84], fill=(214, 188, 152, 255))

    def place_1x(idx: int, dx: int, dy: int) -> None:
        c_col = idx % COLS
        c_row = idx // COLS
        crop = sheet_img.crop((c_col * CELL, c_row * CELL, (c_col + 1) * CELL, (c_row + 1) * CELL))
        sx = max(0, -dx)
        sy = max(0, -dy)
        room.alpha_composite(crop, (max(0, dx), max(0, dy)), (sx, sy, CELL, CELL))

    # Wall hangings mounted cleanly on open upper plaster bays (zero occlusion!)
    place_1x(6, 56, -4)   # polaroid_wall
    place_1x(7, 178, -6)  # fish_plaque
    # Back-wall furniture (grounded near y=56..60)
    place_1x(4, 2, 14)    # bookshelf
    place_1x(9, 34, 15)   # floor_lamp
    place_1x(2, 108, 14)  # fireplace
    place_1x(3, 156, 17)  # aquarium
    place_1x(5, 202, 17)  # tea_stove
    place_1x(1, 242, 15)  # cat_tree
    # Mid/foreground cozy furniture
    place_1x(8, 59, 36)   # monstera
    place_1x(10, 14, 42)  # yarn_chest
    place_1x(0, 108, 41)  # kotatsu (centered on rug!)
    place_1x(11, 188, 43) # nap_basket

    room_3x = room.resize((room_w_1x * scale, room_h_1x * scale), Image.Resampling.NEAREST)
    canvas.alpha_composite(room_3x, (pad, y_cur))
    draw.rectangle([pad, y_cur, pad + room_w_1x * scale - 1, y_cur + room_h_1x * scale - 1], outline=(112, 86, 70, 255))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="PNG")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Kitty Garden cottage_furniture.png (288x96).")
    parser.add_argument("--no-preview", action="store_true", help="Skip generating artifacts/cottage_pack_preview.png")
    args = parser.parse_args()

    sheet_img, _frames = build_sheet()
    stats = verify_sheet(sheet_img)

    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    out_sheet = SPRITES_DIR / "cottage_furniture.png"
    sheet_img.save(out_sheet, format="PNG")

    print(f"[OK] Saved {out_sheet}  size={sheet_img.size}  mode={sheet_img.mode}  alpha={{0, 255}}")
    for s in stats:
        x0, y0, x1, y1 = s["bbox"]  # type: ignore[misc]
        w, h = s["size"]            # type: ignore[misc]
        print(
            f"  [{s['idx']:2d}] {s['name']:14s} ({s['kind']:5s})  "
            f"size={w:2d}x{h:2d}  bbox=({x0:2d},{y0:2d})..({x1:2d},{y1:2d})  "
            f"center=({s['cx']:4.1f},{s['cy']:4.1f})  opaque={s['px']:4d}"
        )

    if not args.no_preview:
        out_prev = ARTIFACTS_DIR / "cottage_pack_preview.png"
        build_preview(sheet_img, out_prev)
        print(f"[OK] Saved {out_prev}")


if __name__ == "__main__":
    main()
