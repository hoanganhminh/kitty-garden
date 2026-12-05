#!/usr/bin/env python3
"""
Deterministic 16-bit Garden Asset Pack Generator (Sprint 13 / GOAL-13 / v0.13.0)
for Kitty Garden: Whiskers & Waves.

Generates 4 high-detail, strictly binary-alpha ([0, 255]), dark-outlined (#1c1420)
pixel-art sprite sheets under public/assets/sprites/:
  1. trees_sheet.png       240 x 64  (5 x 48x64 trees, grounded y=60, centered x=24)
  2. structures_sheet.png  256 x 64  (4 x 64x64 sanctuary structures, grounded y=60)
  3. decor_sheet_2.png     256 x 64  (8x2 = 16 x 32x32 decorations, grounded y=29)
  4. critters_extra.png     64 x 32  (4x2 = 8 x 16x16 animated critters)

Palette harmonized with docs/references/ref_04_woodland_pond_water.jpg and existing
tree_oak.png / decor_sheet.png / critters_sheet.png. Zero anti-aliasing.

Usage:
    py tools/generate_garden_pack.py            # generate & strictly verify all 4 sheets
    py tools/generate_garden_pack.py --preview  # also write artifacts/sprint13_preview.png
"""

from __future__ import annotations

import argparse
import math
import os
import random
from pathlib import Path
from typing import Sequence

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ARTIFACTS_DIR = ROOT / "artifacts"

RGBA = tuple[int, int, int, int]
TRANSPARENT: RGBA = (0, 0, 0, 0)
INK: RGBA = (28, 20, 32, 255)       # #1c1420 signature dark pixel outline
INK_SOFT: RGBA = (46, 33, 50, 255)  # interior dark timber/crease line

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


class PixelCanvas:
    """Crisp integer-grid RGBA pixel canvas (strict binary alpha)."""

    def __init__(self, w: int, h: int) -> None:
        self.w = w
        self.h = h
        self.arr = np.zeros((h, w, 4), dtype=np.uint8)

    def px(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            self.arr[y, x] = color

    def px_if_empty(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h and self.arr[y, x, 3] == 0:
            self.arr[y, x] = color

    def px_if_filled(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h and self.arr[y, x, 3] > 127:
            self.arr[y, x] = color

    def get(self, x: int, y: int) -> RGBA:
        if 0 <= x < self.w and 0 <= y < self.h:
            v = self.arr[y, x]
            return (int(v[0]), int(v[1]), int(v[2]), int(v[3]))
        return TRANSPARENT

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
        """4-neighbor cardinal 1px dark outline around opaque pixels."""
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

    def shift_to_ground(self, target_bottom_y: int) -> "PixelCanvas":
        """Vertically align lowest opaque pixel strictly onto target_bottom_y."""
        ys = np.where(self.arr[:, :, 3] > 127)[0]
        if len(ys) == 0:
            return self
        cur_max = int(ys.max())
        dy = target_bottom_y - cur_max
        if dy == 0:
            return self
        out = np.zeros_like(self.arr)
        for y in range(self.h):
            ny = y + dy
            if 0 <= ny < self.h:
                out[ny] = self.arr[y]
        self.arr = out
        return self

    def to_image(self) -> Image.Image:
        a = self.arr[:, :, 3]
        self.arr[:, :, 3] = np.where(a >= 128, 255, 0).astype(np.uint8)
        self.arr[self.arr[:, :, 3] == 0] = 0
        return Image.fromarray(self.arr, mode="RGBA")


def draw_leaf_puff(
    c: PixelCanvas,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    ramp: Sequence[RGBA],
    seed: int = 0,
    light_bias: float = 0.0,
    scallop: float = 0.12,
    internal_crease: bool = True,
) -> None:
    """Rich painterly pixel foliage cluster lit from upper-left (matching tree_oak.png!)."""
    x0 = max(1, int(math.floor(cx - rx - 2)))
    x1 = min(c.w - 2, int(math.ceil(cx + rx + 2)))
    y0 = max(1, int(math.floor(cy - ry - 2)))
    y1 = min(c.h - 2, int(math.ceil(cy + ry + 2)))
    for yy in range(y0, y1 + 1):
        ny = (yy - cy) / max(1.0, ry)
        for xx in range(x0, x1 + 1):
            nx = (xx - cx) / max(1.0, rx)
            ang = math.atan2(ny, nx)
            # Subtle scalloped pixel-leaf edge bumpiness
            bump = scallop * math.sin(ang * 5.0 + seed * 1.7) + (scallop * 0.55) * math.cos(ang * 8.0 - seed)
            h_jit = (((xx * 37 + yy * 73 + seed * 19) & 15) - 7.5) * 0.014
            dist = nx * nx + ny * ny + bump + h_jit
            if dist <= 1.0:
                # Top-left sun direction: (-0.52, -0.68)
                lum = 0.50 + light_bias - nx * 0.36 - ny * 0.44
                # Rim darkening on bottom-right edge for plush lobe separation
                if dist > 0.72 and (nx > 0.15 or ny > 0.30):
                    lum -= 0.18
                # Diagonal leaf cluster texture matching tree_oak.png
                leaf_tex = (((xx + yy * 2 + seed) % 5) - 2) * 0.035
                lum += leaf_tex
                if internal_crease and ny > 0.78 and abs(nx) < 0.55 and dist > 0.80:
                    c.px(xx, yy, ramp[0])
                else:
                    c.px(xx, yy, bayer_ramp(xx, yy, lum, ramp))


def draw_mossy_trunk(
    c: PixelCanvas,
    cx: int,
    top_y: int,
    bot_y: int,
    hw_top: float,
    hw_bot: float,
    bark: Sequence[RGBA],
    moss: Sequence[RGBA],
    lean_fn=None,
    roots: bool = True,
) -> None:
    """Flared organic bark trunk w/ vertical furrow lines & mossy exposed roots."""
    for y in range(top_y, bot_y + 1):
        t = (y - top_y) / max(1.0, float(bot_y - top_y))
        flare = (t ** 2.8) * 4.8 if roots else 0.0
        hw = hw_top + (hw_bot - hw_top) * t + flare
        ox = int(round(lean_fn(t))) if lean_fn else 0
        for dx in range(-int(math.ceil(hw)), int(math.ceil(hw)) + 1):
            if abs(dx) > hw:
                continue
            # Carve notched arches between exposed bottom roots!
            if roots and y >= bot_y - 2:
                adx = abs(dx)
                if 2.2 <= adx <= 3.6 and y == bot_y:
                    continue
                if 5.2 <= adx <= 6.2 and y >= bot_y - 1 and hw > 6.5:
                    continue
            rel = (dx + hw) / max(1.0, 2.0 * hw)
            furrow = ((dx + (y // 4)) % 3 == 0) and (abs(dx) < hw - 1)
            if y <= top_y + 2:
                col = bark[0]  # deep canopy cast shadow!
            elif rel < 0.22:
                col = bark[2] if rel < 0.10 else bark[-1]
            elif rel < 0.44:
                col = bark[-2] if not furrow else bark[1]
            elif rel < 0.72:
                col = bark[1] if not furrow else bark[0]
            else:
                col = bark[0]
            c.px(cx + ox + dx, y, col)
    # Cozy green moss pillows hugging flared roots (just like tree_oak.png!)
    if roots:
        ox_b = int(round(lean_fn(1.0))) if lean_fn else 0
        for side in (-1, 1):
            mx = cx + ox_b + side * int(hw_bot + 2)
            for dx in (-2, -1, 0, 1):
                if c.is_opaque(mx + dx, bot_y - 1):
                    c.px(mx + dx, bot_y - 1, moss[1] if side > 0 else moss[2])
                if abs(dx) <= 1 and c.is_opaque(mx + dx, bot_y - 2):
                    c.px(mx + dx, bot_y - 2, moss[-1] if dx <= 0 else moss[2])


# ==============================================================================
# 1. TREES SHEET — 240 x 64 (5 x 48x64, grounded y=60, centered x=24)
# ==============================================================================

def draw_tree_pine() -> PixelCanvas:
    """Frame 0: Evergreen Pine — scalloped deep-spruce tiers, warm bark & pinecones."""
    c = PixelCanvas(48, 64)
    bark = [hx("#331b18"), hx("#522b23"), hx("#784231"), hx("#a16044")]
    spruce = [hx("#162b21"), hx("#1f3a2a"), hx("#2f573a"), hx("#48784d"), hx("#6c9a5f"), hx("#96c278")]
    moss = [hx("#27472a"), hx("#426e37"), hx("#689948"), hx("#96bf5c")]
    cone = [hx("#542d1a"), hx("#8c4f28"), hx("#c4813d"), hx("#e8b468")]

    # Warm reddish-brown furrowed trunk + exposed roots (y = 42..59)
    draw_mossy_trunk(c, 24, 42, 59, 3.8, 4.4, bark, moss, roots=True)

    # 5 overlapping scalloped deep-spruce needle tiers (bottom -> top, bold distinct step overhangs!)
    tiers = [
        (33, 50, 3, 21, 7),  # (top_y, bot_y, top_hw, bot_hw, lobes)
        (24, 41, 2, 18, 6),
        (16, 32, 1, 14, 5),
        (9, 23, 1, 10, 4),
        (3, 14, 0, 6, 3),
    ]
    for tidx, (ty, by, thw, bhw, lobes) in enumerate(tiers):
        h = by - ty
        for x in range(2, 46):
            dx = x - 24
            adx = abs(dx)
            if adx > bhw:
                continue
            # Scalloped drooping triangular bough fringe along bottom of tier!
            frac_x = adx / max(1.0, float(bhw))
            scallop = int(round(math.sin(frac_x * math.pi * lobes) * 1.9 + (1.0 - frac_x) * 1.6))
            local_bot = min(53, by + scallop - int(frac_x * 2.2))
            # Slightly concave flared pine bough side contour for crisp layered evergreen silhouette!
            for y in range(ty, local_bot + 1):
                t = (y - ty) / max(1.0, float(h))
                cur_hw = thw + (bhw - thw) * (t ** 1.18)
                if adx > cur_hw:
                    continue
                # Lighting: sunlit upper-left, rich spruce shadow bottom-right & overhanging fringe tips
                nx = dx / max(1.0, cur_hw)
                lum = 0.46 + tidx * 0.045 - nx * 0.36 - (t - 0.35) * 0.28
                # Vertical needle-tuft streaks
                tuft = ((x * 3 + tidx * 2) % 4 == 0)
                if tuft and y > ty + 2:
                    lum += 0.12 if dx < 4 else -0.06
                # Deep dark crease right along underside of drooping fringe
                if y >= local_bot - 1:
                    col = spruce[0] if dx >= -2 else spruce[1]
                elif y == local_bot - 2 and not tuft:
                    col = spruce[1] if dx >= 0 else spruce[2]
                else:
                    col = bayer_ramp(x, y, lum, spruce)
                c.px(x, y, col)
        # Tiny bright sunlit spruce needle sprig pixels on left upper tips
        for s_off in range(-bhw + 2, 0, 4):
            sy = by - int((1.0 - abs(s_off) / max(1.0, bhw)) * 5) - 2
            if c.is_opaque(24 + s_off, sy):
                c.px(24 + s_off, sy, spruce[5] if tidx >= 2 else spruce[4])

    # Hanging tiny golden-brown pinecones tucked beneath tiers!
    for px_c, py_c in [(14, 46), (32, 47), (18, 37), (30, 36), (21, 27), (27, 20)]:
        c.rect(px_c, py_c, 2, 3, cone[1])
        c.px(px_c, py_c, cone[3])
        c.px(px_c, py_c + 1, cone[2])
        c.px(px_c + 1, py_c + 2, cone[0])

    c.outline(INK)
    c.shift_to_ground(60)
    return c


def draw_tree_birch() -> PixelCanvas:
    """Frame 1: Silver Birch — slender pale ivory striped trunk & airy sunlit yellow-green canopy."""
    c = PixelCanvas(48, 64)
    ivory = [hx("#786d68"), hx("#a89e8c"), hx("#c8bea8"), hx("#e6dfce"), hx("#faf6eb")]
    lenticel = hx("#483d3e")
    leaf = [hx("#274a2b"), hx("#3e6e35"), hx("#649c40"), hx("#96c74e"), hx("#c9e667"), hx("#ecfa96")]
    moss = [hx("#2e5430"), hx("#4e823d"), hx("#82b850")]

    # Graceful slightly curved slender silver birch trunk (y = 24..59)
    lean = lambda t: math.sin(t * math.pi) * -1.4
    for y in range(25, 60):
        t = (y - 25) / 34.0
        flare = (t ** 3.2) * 3.8
        hw = 2.1 + t * 1.4 + flare
        ox = int(round(lean(t)))
        for dx in range(-int(math.ceil(hw)), int(math.ceil(hw)) + 1):
            if abs(dx) > hw:
                continue
            if y == 59 and 1.8 <= abs(dx) <= 3.0:
                continue
            rel = (dx + hw) / max(1.0, 2.0 * hw)
            if rel < 0.25:
                col = ivory[4]
            elif rel < 0.55:
                col = ivory[3]
            elif rel < 0.80:
                col = ivory[2]
            else:
                col = ivory[0] if rel > 0.90 else ivory[1]
            c.px(24 + ox + dx, y, col)
    # Iconic dark horizontal birch bark lenticel stripes & dark knot eyes!
    stripes = [
        (34, -1, 1), (37, 0, 2), (40, -2, 0), (43, -1, 2),
        (46, -2, 0), (49, 0, 2), (52, -2, 1), (55, -3, -1), (56, 1, 3),
    ]
    for sy, x0, x1 in stripes:
        ox = int(round(lean((sy - 25) / 34.0)))
        for dx in range(x0, x1 + 1):
            if c.is_opaque(24 + ox + dx, sy):
                c.px(24 + ox + dx, sy, lenticel)
    # Soft moss tufts around slender ivory roots
    c.hline(19, 21, 58, moss[2])
    c.px(20, 57, moss[2])
    c.hline(26, 28, 58, moss[1])

    # Slender forked pale ivory branches reaching up into airy canopy
    for x0, y0, x1, y1 in [(23, 35, 14, 24), (24, 33, 33, 22), (23, 29, 17, 17), (24, 28, 30, 16)]:
        c.line(x0, y0, x1, y1, ivory[3])
        c.line(x0 + 1, y0, x1 + 1, y1, ivory[1])

    # Airy dappled back shadow leaf puffs (small gaps let pale trunk/branches peek cleanly!)
    back_puffs = [
        (16, 29, 8, 6, 1, -0.18), (32, 29, 8, 6, 2, -0.22),
        (12, 22, 8, 6, 3, -0.10), (35, 22, 8, 6, 4, -0.16),
        (24, 24, 9, 6, 5, -0.12),
    ]
    for cx, cy, rx, ry, sd, lb in back_puffs:
        draw_leaf_puff(c, cx, cy, rx, ry, leaf, seed=sd, light_bias=lb, scallop=0.16)

    # Re-stamp bright pale birch fork glimpses right in center for unmistakable silhouette!
    c.line(23, 36, 23, 27, ivory[4])
    c.line(24, 36, 24, 27, ivory[2])
    c.px(23, 31, lenticel)
    c.line(23, 32, 18, 26, ivory[3])
    c.line(24, 31, 29, 26, ivory[2])

    # Sunlit airy upper yellow-green foliage clusters
    top_puffs = [
        (13, 26, 7, 5, 11, 0.04), (34, 26, 7, 5, 12, -0.04),
        (16, 17, 9, 7, 13, 0.14), (31, 17, 9, 7, 14, 0.04),
        (24, 11, 10, 7, 15, 0.20), (22, 20, 8, 5, 16, 0.10),
        (29, 22, 6, 5, 17, 0.00), (10, 20, 5, 4, 18, 0.12),
        (37, 20, 5, 4, 19, -0.04),
    ]
    for cx, cy, rx, ry, sd, lb in top_puffs:
        draw_leaf_puff(c, cx, cy, rx, ry, leaf, seed=sd, light_bias=lb, scallop=0.17)

    c.outline(INK)
    # 3 airy fluttering tiny yellow-green leaf specks (un-outlined delicate birch breeze!)
    for fx, fy, fc in [(6, 15, leaf[4]), (41, 16, leaf[3]), (38, 9, leaf[4])]:
        c.px(fx, fy, fc)
    c.shift_to_ground(60)
    return c


def draw_tree_willow() -> PixelCanvas:
    """Frame 2: Weeping Willow — broad gnarled mossy trunk & cascading emerald leaf curtains."""
    c = PixelCanvas(48, 64)
    bark = [hx("#291e1c"), hx("#45322a"), hx("#694c3a"), hx("#8c684c")]
    moss = [hx("#1d3b2b"), hx("#2e613c"), hx("#52914b"), hx("#87c45e")]
    willow = [hx("#143329"), hx("#1f4d38"), hx("#317347"), hx("#4e9e56"), hx("#7ec968"), hx("#b4eb86")]

    # Back shadowed hanging curtain layer BEHIND trunk (rich 3D depth!)
    for x in range(8, 41):
        rel_c = abs(x - 24) / 17.0
        cur_bot = int(round(51 - rel_c * 6 + math.sin(x * 1.4) * 3.0))
        if (x % 3) != 1:
            for y in range(20, cur_bot):
                col = willow[0] if y > 40 or (x + y) % 3 == 0 else willow[1]
                c.px(x, y, col)

    # Broad gnarled mossy trunk w/ thick buttress roots peeking through parted curtains
    draw_mossy_trunk(c, 24, 30, 59, 5.2, 6.2, bark, moss, lean_fn=lambda t: math.sin(t * 3.0) * 0.8, roots=True)
    # Vertical moss streaks climbing gnarled trunk side
    for my in range(36, 56):
        if my % 3 != 0:
            c.px(19, my, moss[2] if my < 46 else moss[1])
            c.px(20, my, moss[1])

    # Lush domed upper willow crown (y = 5..26)
    crown = [
        (13, 21, 10, 7, 21, 0.02), (35, 21, 10, 7, 22, -0.08),
        (16, 14, 11, 7, 23, 0.14), (31, 14, 11, 7, 24, 0.02),
        (24, 11, 12, 7, 25, 0.18), (24, 19, 12, 6, 26, 0.06),
    ]
    for cx, cy, rx, ry, sd, lb in crown:
        draw_leaf_puff(c, cx, cy, rx, ry, willow, seed=sd, light_bias=lb, scallop=0.14)

    # Cascading weeping emerald vertical-draping leaf curtains flanking the warm trunk!
    strands = [
        # (x, top_y, len, sway, bright_off)
        (5, 22, 24, -1, -0.05), (7, 20, 29, -1, 0.08), (9, 19, 32, -1, 0.16),
        (11, 18, 35, 0, 0.12), (13, 20, 33, 0, 0.22), (15, 19, 31, 0, 0.08),
        (17, 21, 26, 0, 0.14), (19, 22, 19, 0, 0.06),
        # Center short parted bangs over trunk!
        (22, 21, 12, 0, 0.12), (24, 21, 10, 0, 0.05), (26, 21, 13, 0, 0.00),
        # Right lush curtains
        (29, 21, 21, 0, 0.04), (31, 20, 29, 0, 0.10), (33, 19, 34, 0, 0.02),
        (35, 19, 35, 0, -0.02), (37, 20, 32, 1, -0.08), (39, 21, 28, 1, -0.10),
        (41, 22, 23, 1, -0.16),
    ]
    for sx, sy0, slen, sway, boff in strands:
        for dy in range(slen):
            t = dy / max(1.0, float(slen - 1))
            yy = sy0 + dy
            ox = int(round(sway * (t ** 1.6) * 2.0))
            lum = 0.68 - t * 0.42 + boff - ((sx - 18) / 30.0) * 0.20
            # Alternating ribbon width (2px full cascading strand tapering to 1px tip!)
            w_str = 2 if (dy < slen - 3 and (dy % 5 != 4)) else 1
            for wx in range(w_str):
                l2 = lum + (0.10 if wx == 0 else -0.10)
                c.px(sx + ox + wx, yy, bayer_ramp(sx + wx, yy, l2, willow))
            # Dark shadow notch between trailing ribbon columns
            if dy < slen - 4 and w_str == 2:
                c.px_if_filled(sx + ox + 2, yy, willow[0] if sx > 26 else willow[1])

    c.outline(INK)
    c.shift_to_ground(60)
    return c


def draw_tree_sakura() -> PixelCanvas:
    """Frame 3: Grand Sakura — gnarled dark plum-cherry bark & billowing 5-tone pink blossoms."""
    c = PixelCanvas(48, 64)
    bark = [hx("#241520"), hx("#3d2330"), hx("#5c3745"), hx("#825260")]
    moss = [hx("#2d4f33"), hx("#4e8042"), hx("#7db054")]
    # Prompt ramp: #b84a6e / #e07697 / #f5a6bf / #ffd6e4 / #fff2f6 + deep underside #8a2f52
    sakura = [hx("#8a2f52"), hx("#b84a6e"), hx("#e07697"), hx("#f5a6bf"), hx("#ffd6e4"), hx("#fff2f6")]

    # Gnarled twisting dark plum-cherry trunk w/ dramatic spreading roots
    lean = lambda t: math.sin(t * 2.6 + 0.4) * 1.6 - 0.6
    draw_mossy_trunk(c, 24, 34, 59, 4.4, 5.2, bark, moss, lean_fn=lean, roots=True)
    # Crooked boughs reaching up into blossom clouds
    for x0, y0, x1, y1 in [(22, 39, 12, 31), (26, 39, 36, 31), (24, 36, 18, 27), (25, 36, 31, 27)]:
        c.line(x0, y0, x1, y1, bark[2])
        c.line(x0, y0 + 1, x1, y1 + 1, bark[0])
    # Tiny fallen pink sakura petals scattered around roots!
    for px_p, py_p in [(16, 58), (20, 57), (28, 58), (31, 57), (24, 56)]:
        c.px_if_filled(px_p, py_p, sakura[4] if px_p < 25 else sakura[3])

    # Billowing multi-lobed pink cherry blossom cloud canopy!
    puffs = [
        # Deep lower rim puffs
        (12, 29, 8.2, 7, 31, -0.14), (36, 29, 8.2, 7, 32, -0.22),
        (24, 31, 13, 6, 33, -0.18),
        # Lush mid puffs (kept 1px clear of x=0/47 frame edge after outline!)
        (10, 22, 7.5, 7, 34, 0.04), (36, 22, 7.5, 7, 35, -0.10),
        (18, 25, 11, 7, 36, 0.04), (30, 25, 11, 7, 37, -0.06),
        # Radiant upper cloud puffs
        (15, 15, 10, 7, 38, 0.16), (32, 16, 10, 7, 39, 0.06),
        (24, 11, 12, 7, 40, 0.24), (21, 18, 9, 6, 41, 0.16),
    ]
    for cx, cy, rx, ry, sd, lb in puffs:
        draw_leaf_puff(c, cx, cy, rx, ry, sakura, seed=sd, light_bias=lb, scallop=0.14)

    # Extra crisp petal-star highlights on upper-left clouds
    for hx_p, hy_p in [(18, 9), (22, 8), (13, 14), (10, 20), (19, 16), (27, 11), (15, 22)]:
        c.px(hx_p, hy_p, sakura[5])
        c.px(hx_p + 1, hy_p, sakura[5])

    c.outline(INK)
    # Delicate stray floating pink blossom flecks around canopy!
    for fx, fy, fc in [(4, 36, sakura[4]), (6, 44, sakura[3]), (42, 38, sakura[4]), (44, 31, sakura[5]), (9, 8, sakura[5]), (40, 10, sakura[4]), (12, 49, sakura[3])]:
        c.px(fx, fy, fc)
    c.shift_to_ground(60)
    return c


def draw_tree_maple() -> PixelCanvas:
    """Frame 4: Autumn Maple — warm dark umber trunk & fiery crimson-orange-gold foliage."""
    c = PixelCanvas(48, 64)
    bark = [hx("#291918"), hx("#472b23"), hx("#6b4231"), hx("#915d41")]
    moss = [hx("#3d4d26"), hx("#667330"), hx("#99963d")]
    # Prompt ramp: #8c2420 / #c44424 / #e8762d / #f8b343 / #ffe37d + deep shadow #5e1518
    maple = [hx("#5e1518"), hx("#8c2420"), hx("#c44424"), hx("#e8762d"), hx("#f8b343"), hx("#ffe37d")]

    draw_mossy_trunk(c, 24, 34, 59, 4.3, 5.2, bark, moss, lean_fn=lambda t: -0.6 * math.sin(t * math.pi), roots=True)
    for x0, y0, x1, y1 in [(22, 38, 13, 30), (26, 38, 35, 30)]:
        c.line(x0, y0, x1, y1, bark[2])
        c.line(x0, y0 + 1, x1, y1 + 1, bark[0])
    # Tiny fallen fiery gold & crimson maple leaves tucked on root base
    for px_l, py_l, lc in [(17, 58, maple[4]), (21, 57, maple[2]), (29, 58, maple[3]), (32, 57, maple[4])]:
        c.px_if_filled(px_l, py_l, lc)

    # Rich scalloped fiery autumn maple crown (crisper spiky scallop = 0.20!)
    puffs = [
        (12, 29, 8.2, 6, 51, -0.18), (36, 29, 8.2, 6, 52, -0.26),
        (24, 31, 13, 6, 53, -0.22),
        (11, 22, 8.2, 7, 54, 0.02), (36, 22, 8.2, 7, 55, -0.12),
        (18, 25, 11, 7, 56, 0.02), (30, 25, 11, 7, 57, -0.08),
        (15, 15, 10, 7, 58, 0.16), (32, 16, 10, 7, 59, 0.02),
        (24, 10, 11, 7, 60, 0.24), (21, 18, 9, 6, 61, 0.16),
    ]
    for cx, cy, rx, ry, sd, lb in puffs:
        draw_leaf_puff(c, cx, cy, rx, ry, maple, seed=sd, light_bias=lb, scallop=0.20)

    # Luminous golden maple leaf sparkles on upper-left sunlit crown
    for hx_m, hy_m in [(17, 9), (22, 7), (13, 13), (9, 19), (20, 15), (26, 11)]:
        c.px(hx_m, hy_m, maple[5])
        c.px(hx_m, hy_m + 1, maple[4])

    c.outline(INK)
    # 5 tiny drifting autumn maple leaves falling lazily!
    for fx, fy, fc in [(5, 39, maple[3]), (8, 47, maple[4]), (42, 37, maple[2]), (40, 46, maple[4]), (36, 7, maple[5])]:
        c.px(fx, fy, fc)
    c.shift_to_ground(60)
    return c


def build_trees_sheet() -> PixelCanvas:
    sheet = PixelCanvas(240, 64)
    for i, fn in enumerate([draw_tree_pine, draw_tree_birch, draw_tree_willow, draw_tree_sakura, draw_tree_maple]):
        sheet.blit(fn(), i * 48, 0)
    return sheet


# ==============================================================================
# 2. STRUCTURES SHEET — 256 x 64 (4 x 64x64, grounded y=60)
# ==============================================================================

def draw_cat_cottage(lit: bool = False) -> PixelCanvas:
    """Frames 0 (day) & 1 (lit amber window variant): Identical silhouette storybook Cat Cottage!"""
    c = PixelCanvas(64, 64)
    roof = [hx("#541e22"), hx("#802d2b"), hx("#b04738"), hx("#d96d4f"), hx("#f29972")]
    timber = [hx("#331e1b"), hx("#523228"), hx("#784b36"), hx("#9e6949"), hx("#c79166")]
    plaster = [hx("#a89079"), hx("#cbb499"), hx("#e8d5b7"), hx("#faf0da")]
    stone = [hx("#383d42"), hx("#555c61"), hx("#78807d"), hx("#a1a89f"), hx("#c8cec0")]
    teal = [hx("#1d4152"), hx("#2c6275"), hx("#458a99"), hx("#70b5bd")]
    moss = [hx("#274d2e"), hx("#447d3d"), hx("#77b050")]
    gold = [hx("#784817"), hx("#c48628"), hx("#ffd466"), hx("#fff6bd")]
    pink = [hx("#b8446c"), hx("#ed7da1"), hx("#ffc7da"), hx("#fff2f6")]

    glass_day = [hx("#37637a"), hx("#5c95ad"), hx("#98cad6"), hx("#d9f2f7")]
    glass_lit = [hx("#d97828"), hx("#ffb84d"), hx("#ffe78a"), hx("#fffad6")]
    win = glass_lit if lit else glass_day

    # 1. Stone chimney on right slope (x = 48..55, y = 9..28)
    for y in range(10, 29):
        row = (y - 10) // 4
        for x in range(48, 56):
            bx = (x + row * 3) % 4
            if y == 10:
                col = stone[4]
            elif y % 4 == 0 or bx == 0:
                col = stone[0]
            elif x == 48:
                col = stone[3]
            elif x == 55:
                col = stone[1]
            else:
                col = stone[2]
            c.px(x, y, col)
    # Chimney stone cap lip
    c.rect(47, 8, 10, 2, stone[3])
    c.hline(47, 56, 8, stone[4])
    c.hline(47, 56, 10, stone[0])
    # Tiny cozy curl of chimney smoke wisps (identical silhouette in day & lit!)
    smoke = [hx("#d8d0cc"), hx("#f0ebe6")]
    c.rect(50, 5, 3, 2, smoke[1])
    c.px(52, 6, smoke[0])
    c.rect(53, 3, 2, 2, smoke[1])

    # 2. Main cottage timber-framed walls (x = 8..55, y = 32..59)
    for y in range(32, 60):
        for x in range(8, 56):
            if y >= 52:
                # Mossy dressed cobblestone foundation base!
                row = (y - 52) // 4
                bx = (x + row * 4) % 8
                by = (y - 52) % 4
                if by == 0 or bx == 0:
                    col = stone[0]
                elif by == 1:
                    col = stone[4] if x < 36 else stone[3]
                elif x >= 52:
                    col = stone[1]
                else:
                    col = stone[2] if (x // 8 + row) % 2 == 0 else stone[1]
                if by == 0 and (x * 7 + y) % 13 == 0:
                    col = moss[2]
            else:
                # Warm cream storybook plaster bay w/ gentle under-eave shadow!
                if y <= 34:
                    col = plaster[0]
                elif y == 35:
                    col = plaster[1]
                elif x < 18:
                    col = plaster[3] if (x + y) % 7 != 0 else plaster[2]
                elif x > 47:
                    col = plaster[1]
                else:
                    col = plaster[2] if (x * 3 + y * 5) % 11 != 0 else plaster[1]
            c.px(x, y, col)

    # Half-timber dark-oak structural posts, sills & diagonal corner braces
    for tx in (8, 9, 23, 40, 54, 55):
        c.vline(tx, 32, 52, timber[1] if tx in (9, 55) else timber[2])
    c.vline(8, 32, 52, timber[3])
    c.vline(55, 32, 52, timber[0])
    c.hline(8, 55, 32, timber[0])
    c.hline(8, 55, 33, timber[1])
    c.hline(8, 55, 51, timber[2])
    c.hline(8, 55, 52, timber[0])
    # Subtle diagonal timber braces flanking front door
    c.line(10, 35, 14, 39, timber[1])
    c.line(53, 35, 49, 39, timber[1])

    # 3. Cozy warm TERRACOTTA SHINGLED pitched roof (x = 4..59, y = 13..34)
    for dy in range(22):
        yy = 13 + dy
        t = dy / 21.0
        inset = int(round((1.0 - t) * 7.5))
        x0 = 4 + inset
        x1 = 59 - inset
        row = dy // 3
        ry = dy % 3
        for x in range(x0, x1 + 1):
            # Scalloped overlapping terracotta roof tiles!
            sx = (x + (row % 2) * 3) % 6
            if dy == 0:
                col = roof[4]
            elif dy == 1:
                col = timber[3] if x % 4 != 0 else timber[4]  # carved wooden ridge beam!
            elif dy == 2:
                col = roof[0]
            elif ry == 2:
                col = roof[0] if sx not in (2, 3) else roof[1]
            elif sx == 0:
                col = roof[1]
            elif dy < 10:
                col = roof[4] if (ry == 0 and x < 42) else roof[3]
            elif dy < 17:
                col = roof[3] if ry == 0 else roof[2]
            else:
                col = roof[2] if ry == 0 else roof[1]
            if x == x0 or x == x0 + 1:
                col = roof[4] if dy < 14 else roof[3]
            elif x == x1:
                col = roof[0]
            c.px(x, yy, col)
    # Scalloped overhanging front eave drip teeth + tiny moss cushion on left roof!
    for x in range(4, 60):
        c.px(x, 34, timber[1] if x % 3 != 0 else INK)
    for mx, my in [(10, 29), (11, 29), (12, 30), (11, 28), (12, 29), (44, 31), (45, 31)]:
        c.px(mx, my, moss[2] if my < 30 else moss[1])

    # 4. TWO ADORABLE POINTED CAT-EAR ROOF DORMERS!! (left x=18, right x=45, peaks y=5!)
    for dcx in (18, 45):
        # Triangular peaked cat-ear silhouette (height 13px, base half-width 7px)
        for dy in range(14):
            yy = 5 + dy
            hw = int(round((dy / 13.0) * 6.8))
            for dx in range(-hw, hw + 1):
                xx = dcx + dx
                if abs(dx) >= hw - 1:
                    col = roof[4] if dx < 0 else (roof[0] if dx == hw else roof[1])
                elif dy >= 12:
                    col = timber[1]
                elif dy <= 3:
                    col = roof[3] if dx <= 0 else roof[2]
                else:
                    # Inner ear triangle tinted warm rosy-cream plaster like a cute cat ear!
                    col = hx("#f7d4ce") if (abs(dx) <= hw - 2 and dy < 10) else plaster[2]
                c.px(xx, yy, col)
        # Cute tiny round attic peep-window nestled inside each cat-ear dormer!
        c.rect(dcx - 2, 12, 5, 4, INK)
        c.rect(dcx - 1, 13, 3, 2, win[2] if lit else win[1])
        c.px(dcx - 1, 13, win[3])
        c.px(dcx + 1, 14, win[0])
        c.hline(dcx - 2, dcx + 2, 16, timber[3])
        # Outline ear ridge cleanly against roof tiles
        c.line(dcx - 7, 18, dcx, 5, INK)
        c.line(dcx + 7, 18, dcx, 5, INK)
        c.hline(dcx - 7, dcx + 7, 18, INK)
    # Cute golden cat-bell finial crest right in center of roof ridge!
    c.rect(30, 10, 4, 4, gold[2])
    c.px(31, 10, gold[3])
    c.px(32, 12, gold[0])
    c.px(31, 9, gold[3])

    # 5. Arched Dark-Oak Front Door w/ stone arch, cat knocker & cozy doorstep (x = 26..37, y = 40..59)
    dcx = 32
    # Warm stone doorway surround
    for y in range(38, 59):
        for dx in range(-7, 7):
            inside_outer = y >= 45 or ((dx / 6.8) ** 2 + ((y - 45) / 6.8) ** 2 <= 1.0)
            if inside_outer:
                if lit and abs(dx) == 6 and y >= 42:
                    c.px(dcx + dx, y, hx("#baa88c"))  # subtle warm lantern bounce!
                else:
                    c.px(dcx + dx, y, stone[3] if dx < 0 else stone[2])
                if y % 4 == 0 and abs(dx) >= 5:
                    c.px(dcx + dx, y, stone[0])
    # Dark oak arched door planks
    for y in range(40, 59):
        for dx in range(-5, 5):
            inside = y >= 45 or ((dx / 4.8) ** 2 + ((y - 45) / 4.8) ** 2 <= 1.0)
            if not inside:
                continue
            if abs(dx) == 5 or (y < 45 and ((dx / 4.2) ** 2 + ((y - 45) / 4.2) ** 2 > 1.0)):
                col = INK
            elif dx in (-2, 1):
                col = timber[0]  # vertical plank seams
            else:
                col = timber[2] if dx < 1 else timber[1]
            c.px(dcx + dx, y, col)
    # Tiny glowing arched peek-hole window at top of front door!
    c.rect(dcx - 2, 43, 3, 3, INK)
    c.px(dcx - 1, 44, win[3] if lit else win[2])
    # Iron hinges & brass round doorknob!
    c.hline(dcx - 4, dcx - 2, 47, hx("#363542"))
    c.hline(dcx - 4, dcx - 2, 54, hx("#363542"))
    c.rect(dcx + 2, 50, 2, 2, gold[2])
    c.px(dcx + 2, 50, gold[3])
    # Flat mossy front stone doorstep slab (y = 58..59)
    c.rect(24, 57, 16, 3, stone[3])
    c.hline(24, 39, 57, hx("#ede0be") if lit else stone[4])
    c.hline(24, 39, 59, stone[0])

    # Tiny triangular wooden porch canopy overhanging front door (y = 32..38)
    c.poly([(22, 38), (32, 32), (42, 38)], roof[2])
    c.line(22, 38, 32, 32, roof[4])
    c.line(42, 38, 32, 32, roof[0])
    c.hline(22, 42, 38, timber[0])
    c.line(22, 37, 32, 31, INK)
    c.line(42, 37, 32, 31, INK)

    # Cozy hanging porch lantern (left of door x=23..25) & hanging tiny golden FISH sign (right x=39..42)!
    c.px(24, 39, INK)
    c.rect(23, 40, 3, 4, INK)
    c.px(24, 41, win[3] if lit else win[2])
    c.px(24, 42, win[2] if lit else win[1])
    if lit:
        # Crisp warm golden pixel glow specks kissing adjacent plaster wall (binary alpha!)
        c.px(22, 41, hx("#ffcf70"))
        c.px(25, 41, hx("#ffcf70"))
        c.px(24, 44, hx("#e8a84a"))

    # Tiny hanging wooden fish porch sign on right of door!
    c.hline(38, 42, 39, INK)
    c.rect(38, 40, 5, 5, INK)
    c.rect(38, 40, 5, 4, timber[1])
    c.hline(38, 42, 40, timber[3])
    c.hline(39, 41, 42, gold[3])  # gleaming golden fish icon!
    c.px(40, 41, gold[3])
    c.px(42, 41, gold[2])
    c.px(42, 42, gold[2])

    # 6. Two Teal-Blue Shuttered Cottage Windows + Overflowing Pink Flowerboxes!
    for wx in (13, 45):
        # Teal-blue louvered wooden shutters flanking window
        for sx in (wx - 3, wx + 7):
            c.rect(sx, 39, 3, 9, teal[2])
            c.vline(sx, 39, 47, teal[3])
            c.vline(sx + 2, 39, 47, teal[0])
            for ly in (41, 43, 45):
                c.hline(sx, sx + 2, ly, teal[1])
        # Window outer frame & mullions
        c.rect(wx - 1, 38, 9, 10, INK)
        for yy in range(39, 47):
            for xx in range(wx, wx + 7):
                if xx == wx + 3 or yy == 42:
                    c.px(xx, yy, timber[1] if not lit else hx("#5e3622"))
                else:
                    if lit:
                        dist = abs(xx - (wx + 3)) + abs(yy - 43)
                        col = win[3] if dist <= 2 else (win[2] if dist <= 4 else (win[1] if yy < 46 else win[0]))
                    else:
                        # Crisp diagonal sky-glass reflection glint!
                        col = win[3] if (xx - wx + yy - 39) in (1, 2) else (win[2] if yy < 42 else (win[1] if yy < 45 else win[0]))
                    c.px(xx, yy, col)
        # Wooden flowerbox overflowing w/ lush emerald leaves & pink blooms!
        c.rect(wx - 1, 48, 9, 3, timber[2])
        c.hline(wx - 1, wx + 7, 48, timber[4] if not lit else hx("#f2bd6b"))
        c.hline(wx - 1, wx + 7, 50, timber[0])
        for fx in range(wx - 1, wx + 8):
            c.px(fx, 47, moss[2] if fx % 2 == 0 else moss[1])
        for b_off, pc in [(0, pink[1]), (2, pink[2]), (4, pink[3]), (6, pink[1])]:
            c.px(wx + b_off, 46, pc)
            c.px(wx + b_off + 1, 47, moss[2])

    # Tiny creeping moss/bush tufts flanking cottage corners at ground level
    for bx, by in [(8, 57), (54, 57)]:
        c.ellipse(bx, by, 3.2, 2.2, moss[1])
        c.ellipse(bx - 1, by - 1, 2.0, 1.3, moss[2])
        c.px(bx, by - 1, pink[2])

    c.outline(INK)
    c.shift_to_ground(60)
    return c


def draw_pond_bridge() -> PixelCanvas:
    """Frame 2: Arched Wooden Pond Bridge (x=2..61, arched deck y=26..42, stone abutments y=60)."""
    c = PixelCanvas(64, 64)
    cedar = [hx("#3d221b"), hx("#633a29"), hx("#8c5638"), hx("#b87c4f"), hx("#dfa872"), hx("#f5cfa0")]
    stone = [hx("#343a40"), hx("#50585e"), hx("#727d7a"), hx("#9aa69b"), hx("#c4ccb8")]
    moss = [hx("#21422c"), hx("#3a703e"), hx("#6ca64e"), hx("#a1cf67")]
    gold = [hx("#784818"), hx("#bf8026"), hx("#ffd36e"), hx("#fff5b8")]

    def arch_y(x: int) -> float:
        """Smooth horizontal curved footbridge deck centerline (peaks y=28 at x=31.5, drops to y=43 at ends)."""
        t = (x - 31.5) / 28.5
        t = max(-1.0, min(1.0, t))
        return 28.0 + (t * t) * 14.5

    # 1. Far-side curved background railing (drawn first, slightly darker for rich 2.5D depth!)
    posts_x = [8, 17, 26, 37, 46, 55]
    for px in posts_x:
        by = int(round(arch_y(px)))
        c.rect(px - 1, by - 11, 3, 11, cedar[1])
        c.vline(px - 1, by - 11, by - 1, cedar[2])
        # Tiny brass finial cap on far post
        c.rect(px - 1, by - 12, 3, 2, gold[1])
        c.px(px - 1, by - 12, gold[2])
    for x in range(7, 57):
        ry = int(round(arch_y(x))) - 10
        c.px(x, ry, cedar[3])
        c.px(x, ry + 1, cedar[1])
        c.px(x, ry + 5, cedar[1])  # mid horizontal rail bar

    # 2. Mossy dressed gray stone end abutments (x=3..13 left, x=50..60 right, grounded y=59!)
    for x0, x1 in [(3, 13), (50, 60)]:
        for y in range(41, 60):
            row = (y - 41) // 5
            by = (y - 41) % 5
            # Slight inner step sloping gently into pond water
            for x in range(x0, x1 + 1):
                if y < 44 and ((x0 == 3 and x > 11) or (x0 == 50 and x < 52)):
                    continue
                bx = (x + row * 3) % 6
                if by == 0 or bx == 0:
                    col = stone[0]
                elif y >= 55:
                    col = stone[0] if (x + y) % 3 == 0 else stone[1]  # damp waterline darken!
                elif by == 1:
                    col = stone[4] if x < (x0 + x1) // 2 + 1 else stone[3]
                else:
                    col = stone[2] if (x // 6 + row) % 2 == 0 else stone[1]
                # Cozy green moss tufts draping over upper & inner stone corners
                if y in (42, 43, 44) and (x + y) % 2 == 0 and ((x0 == 3 and x <= 8) or (x0 == 50 and x >= 55)):
                    col = moss[2] if y == 42 else moss[1]
                if y == 54 and (x * 5) % 3 == 0:
                    col = moss[1]
                c.px(x, y, col)
        # Small mossy corner cap stone
        c.hline(x0, x1, 41, stone[4])

    # 3. Curved thick cedar under-arch girder & radial wooden plank deck! (x=3..60)
    for x in range(3, 61):
        top = int(round(arch_y(x)))
        # Visible angled 2.5D walkable deck planks (height 7px!)
        is_seam = ((x - 3) % 4 == 0)
        for dy in range(0, 7):
            yy = top + dy
            if dy == 0:
                col = cedar[1] if is_seam else cedar[5]
            elif is_seam:
                col = cedar[0] if dy > 2 else cedar[1]
            elif dy == 1:
                col = cedar[5] if (x // 4) % 3 != 0 else cedar[4]
            elif dy <= 3:
                col = cedar[4] if (x // 4) % 2 == 0 else cedar[3]
            elif dy <= 5:
                col = cedar[3]
            else:
                col = cedar[2]
            c.px(x, yy, col)
        # Tiny dark iron nail dots along deck plank ends
        if (x - 3) % 4 == 2:
            c.px(x, top + 1, cedar[0])
            c.px(x, top + 5, cedar[0])
        # Heavy curved structural side fascia arch beam underneath deck (dy = 7..12)
        for dy in range(7, 13):
            yy = top + dy
            if dy == 7:
                col = INK
            elif dy == 8:
                col = cedar[3]
            elif dy in (9, 10):
                col = cedar[2] if (x % 12 != 0) else cedar[0]
            elif dy == 11:
                col = cedar[1]
            else:
                col = cedar[0]
            c.px(x, yy, col)
        # Graceful wooden lower truss brace dipping near abutment ends!
        if 10 <= x <= 20 or 43 <= x <= 53:
            d_end = min(abs(x - 10), abs(x - 53))
            extra = max(0, 5 - d_end // 2)
            for dy in range(13, 13 + extra):
                c.px(x, top + dy, cedar[0] if dy == 12 + extra else cedar[1])

    # Brass bolt brackets along arched side fascia beam
    for px in posts_x:
        by = int(round(arch_y(px))) + 9
        c.rect(px - 1, by, 3, 2, gold[2])
        c.px(px - 1, by, gold[3])

    # 4. Closer foreground curved wooden railing w/ vertical balusters & gleaming GOLD BRASS POST CAPS!
    for x in range(7, 57):
        by = int(round(arch_y(x))) + 5
        # Lower mid rail bar
        c.px(x, by - 5, cedar[3])
        c.px(x, by - 4, cedar[0])
        # Thin spindle balusters every 4px
        if (x - 8) % 4 == 0 and x not in posts_x:
            c.vline(x, by - 10, by - 1, cedar[2])
            c.px(x, by - 8, cedar[3])
    # Thick foreground handrail
    for x in range(5, 59):
        ry = int(round(arch_y(x))) - 6
        c.px(x, ry - 1, INK)
        c.px(x, ry, cedar[5])
        c.px(x, ry + 1, cedar[3])
        c.px(x, ry + 2, cedar[0])
    # 6 sturdy carved corner/mid vertical rail posts w/ golden brass finials & crisp dark edge separation!
    for px in posts_x:
        by = int(round(arch_y(px))) + 7
        ty = by - 15
        c.vline(px - 2, ty + 1, by - 1, INK_SOFT)
        c.vline(px + 3, ty + 1, by - 1, INK_SOFT)
        c.rect(px - 1, ty, 4, 15, cedar[2])
        c.vline(px - 1, ty, by - 1, cedar[4])
        c.vline(px + 2, ty, by - 1, cedar[0])
        # Gleaming golden brass giboshi/knob post cap!
        c.rect(px - 1, ty - 2, 4, 3, gold[2])
        c.hline(px - 1, px + 1, ty - 2, gold[3])
        c.hline(px, px + 1, ty - 3, gold[3])
        c.px(px + 2, ty, gold[0])
        c.hline(px - 1, px + 2, ty + 1, cedar[0])

    c.outline(INK)
    c.shift_to_ground(60)
    return c


def draw_flower_archway() -> PixelCanvas:
    """Frame 3: Blossom Flower Archway Gate — rustic cedar lattice, ivy, sakura roses & brass chime bell."""
    c = PixelCanvas(64, 64)
    cedar = [hx("#38201a"), hx("#5c3628"), hx("#855237"), hx("#b0764d"), hx("#d6a16e")]
    stone = [hx("#363c42"), hx("#545c61"), hx("#76807d"), hx("#9fa89f"), hx("#c8cfb8")]
    ivy = [hx("#193826"), hx("#2b5c36"), hx("#498a44"), hx("#78ba54"), hx("#abe06e")]
    rose = [hx("#8f294c"), hx("#c4456d"), hx("#eb789c"), hx("#ffbad0"), hx("#fff0f5")]
    gold = [hx("#784816"), hx("#bf8024"), hx("#ffd466"), hx("#fff7bf")]
    ribbon = [hx("#851a2a"), hx("#cf323e"), hx("#f56462")]

    # 1. Twin mossy stone plinth bases grounding left (x=7..19) & right (x=44..56) pillars at y=59!
    for x0 in (7, 44):
        c.rect(x0, 52, 13, 8, stone[2])
        c.rect(x0 + 1, 50, 11, 3, stone[3])
        c.hline(x0 + 1, x0 + 11, 50, stone[4])
        c.hline(x0, x0 + 12, 52, stone[4])
        c.vline(x0, 52, 59, stone[3])
        c.vline(x0 + 12, 52, 59, stone[0])
        c.hline(x0, x0 + 12, 59, stone[0])
        c.hline(x0, x0 + 12, 56, stone[0])
        c.vline(x0 + 6, 52, 59, stone[1])
        # Moss tufts hugging stone base
        c.hline(x0 + 1, x0 + 4, 52, ivy[3])
        c.px(x0 + 2, 53, ivy[2])
        c.hline(x0 + 8, x0 + 11, 58, ivy[2])

    # 2. Double-post rustic cedar side lattice trellis pillars (y=26..51)
    for lx in (9, 46):
        # Outer & inner vertical timber posts
        for px_o in (0, 6):
            c.rect(lx + px_o, 26, 3, 25, cedar[2])
            c.vline(lx + px_o, 26, 50, cedar[4])
            c.vline(lx + px_o + 2, 26, 50, cedar[0])
        # Crisp diagonal diamond lattice bars bridging between twin posts!
        for dy in range(28, 49, 7):
            c.line(lx + 2, dy, lx + 6, dy + 4, cedar[3])
            c.line(lx + 6, dy, lx + 2, dy + 4, cedar[1])
        # Carved wooden capital collar right where arch springs (y=25..27)
        c.rect(lx - 1, 24, 11, 3, cedar[3])
        c.hline(lx - 1, lx + 9, 24, cedar[4])
        c.hline(lx - 1, lx + 9, 26, cedar[0])

    # 3. Graceful semicircular curved rustic cedar trellis arch (cx=31.5, spring y=25)
    acx, acy = 31.5, 26.0
    for deg in range(0, 181):
        ang = math.radians(deg)
        ca, sa = math.cos(ang), math.sin(ang)
        for r in (15.5, 16.5, 17.5, 21.5, 22.5, 23.5):
            ax = int(round(acx + ca * r))
            ay = int(round(acy - sa * r * 0.88))
            col = cedar[4] if (r in (17.5, 23.5) and deg > 60) else (cedar[0] if r in (15.5, 21.5) else cedar[2])
            c.px(ax, ay, col)
        # Radial wood trellis ribs every 18 deg
        if deg % 18 == 0:
            for r in range(16, 23):
                ax = int(round(acx + ca * r))
                ay = int(round(acy - sa * r * 0.88))
                c.px(ax, ay, cedar[3] if deg > 90 else cedar[1])

    # 4. Lush climbing emerald ivy vines & billowing pink sakura rose crown!
    ivy_puffs = [
        # Climbing up left pillar
        (10, 46, 4, 3, 1, 0.0), (14, 41, 4, 3, 2, 0.08), (11, 35, 5, 4, 3, 0.04),
        (14, 29, 5, 4, 4, 0.10), (10, 23, 6, 4, 5, 0.08),
        # Climbing up right pillar
        (53, 47, 4, 3, 6, -0.06), (49, 41, 4, 3, 7, -0.02), (52, 35, 5, 4, 8, -0.06),
        (49, 29, 5, 4, 9, 0.00), (53, 23, 6, 4, 10, -0.04),
        # Sweeping arch foliage garland!
        (14, 17, 6, 5, 11, 0.12), (20, 11, 7, 5, 12, 0.14), (27, 8, 7, 5, 13, 0.16),
        (36, 8, 7, 5, 14, 0.06), (43, 11, 7, 5, 15, 0.02), (49, 17, 6, 5, 16, -0.04),
        (32, 7, 8, 5, 17, 0.12),
    ]
    for cx, cy, rx, ry, sd, lb in ivy_puffs:
        draw_leaf_puff(c, cx, cy, rx, ry, ivy, seed=sd, light_bias=lb, scallop=0.16)

    # Trailing dainty hanging ivy vine tips dangling slightly inside arch corners
    for vx, vy0, vlen in [(18, 17, 9), (23, 13, 6), (40, 13, 6), (45, 17, 9)]:
        for dy in range(vlen):
            c.px(vx + (1 if (dy // 3) % 2 == 1 and vx < 32 else 0), vy0 + dy, ivy[3] if dy < 3 else ivy[2])

    # Blooming pink sakura roses clustered joyfully along the arch crown & pillars!
    def draw_rose(rx: int, ry: int, big: bool = True) -> None:
        if big:
            c.ellipse(rx, ry, 3.0, 2.5, rose[1])
            c.ellipse(rx - 0.5, ry - 0.5, 2.0, 1.8, rose[2])
            c.px(rx - 1, ry - 1, rose[4])
            c.px(rx, ry - 1, rose[3])
            c.px(rx - 1, ry, rose[3])
            c.px(rx, ry, rose[0])  # tiny swirling rose heart!
            c.px(rx + 1, ry + 1, rose[0])
        else:
            c.rect(rx - 1, ry - 1, 3, 3, rose[2])
            c.px(rx - 1, ry - 1, rose[4])
            c.px(rx, ry, rose[3])
            c.px(rx + 1, ry + 1, rose[1])

    for bx, by, big in [
        (11, 21, True), (15, 15, True), (21, 10, True), (28, 7, True),
        (36, 7, True), (43, 10, True), (49, 15, True), (53, 21, True),
        (10, 34, False), (15, 42, False), (52, 34, False), (48, 42, False),
        (18, 12, False), (25, 10, False), (32, 6, True), (39, 10, False), (46, 12, False),
    ]:
        draw_rose(bx, by, big)
    # Tiny cream pearl blossom buds
    for bx, by in [(12, 28), (13, 18), (24, 6), (40, 6), (50, 18), (51, 28), (10, 46), (53, 47)]:
        c.px(bx, by, rose[4])

    # 5. Tiny crimson ribbon bow & gleaming golden BRASS CHIME BELL hanging at top center (x=32)!
    bcx = 32
    # Crimson bow perched under arch keystone
    c.hline(bcx - 3, bcx + 3, 13, ribbon[1])
    c.px(bcx - 2, 12, ribbon[2])
    c.px(bcx + 2, 12, ribbon[2])
    c.px(bcx - 2, 14, ribbon[0])
    c.px(bcx + 2, 14, ribbon[0])
    c.px(bcx, 13, ribbon[2])
    # Hanging gold cord
    c.vline(bcx, 14, 16, gold[2])
    # Sculpted miniature brass chime bell (y = 17..22)
    c.hline(bcx - 1, bcx + 1, 17, gold[3])
    c.rect(bcx - 2, 18, 5, 2, gold[2])
    c.px(bcx - 1, 18, gold[3])
    c.px(bcx - 1, 19, gold[3])
    c.px(bcx + 2, 19, gold[0])
    c.hline(bcx - 3, bcx + 3, 20, gold[2])
    c.hline(bcx - 3, bcx - 1, 20, gold[3])
    c.hline(bcx - 3, bcx + 3, 21, gold[0])
    # Tiny clapper bead & fluttering crimson wish ribbon tag!
    c.px(bcx, 22, gold[3])
    c.vline(bcx, 23, 25, ribbon[2])
    c.px(bcx + 1, 25, ribbon[1])

    c.outline(INK)
    c.shift_to_ground(60)
    return c


def build_structures_sheet() -> PixelCanvas:
    sheet = PixelCanvas(256, 64)
    frames = [
        draw_cat_cottage(lit=False),
        draw_cat_cottage(lit=True),
        draw_pond_bridge(),
        draw_flower_archway(),
    ]
    for i, fr in enumerate(frames):
        sheet.blit(fr, i * 64, 0)
    return sheet


# ==============================================================================
# 3. DECOR SHEET 2 — 256 x 64 (8x2 = 16 x 32x32, grounded strictly at y=29!)
# EXACT SHARED FRAME ORDER WITH po-agent:
# Row 0: 0 birdbath, 1 hammock, 2 tea_table, 3 frog_statue,
#        4 barrel_planter, 5 wind_chime, 6 catnip_patch, 7 yarn_basket
# Row 1: 8 sun_umbrella, 9 koi_banner, 10 stepping_lamp, 11 swing_bench,
#        12 fish_dryer, 13 picnic_blanket, 14 toy_mouse_track, 15 mini_windmill
# ==============================================================================

def dec_0_birdbath() -> PixelCanvas:
    """0: birdbath — mossy carved stone basin w/ sparkling teal water & cute blue songbird."""
    c = PixelCanvas(32, 32)
    stone = [hx("#383e45"), hx("#576066"), hx("#7b8582"), hx("#a4ada3"), hx("#cfd6c7")]
    water = [hx("#1d5f70"), hx("#2f8fa1"), hx("#63ccd1"), hx("#bef7f2"), hx("#f2fffd")]
    moss = [hx("#274f30"), hx("#498542"), hx("#7ec258")]
    bird = [hx("#1c4a82"), hx("#2e74bd"), hx("#5aa8eb"), hx("#a8dcff")]

    # Stepped mossy round base plinth (y=24..28)
    c.ellipse(15.5, 26.8, 7.5, 2.2, stone[1])
    c.ellipse(15.5, 25.5, 6.2, 2.0, stone[3])
    c.ellipse(14.5, 25.0, 3.8, 1.2, stone[4])
    # Fluted pedestal column (y=16..25)
    for y in range(16, 25):
        hw = 2.6 + (0.8 if y in (16, 24) else (0.4 if y == 20 else 0.0))
        for dx in range(-3, 4):
            if abs(dx) <= hw:
                col = stone[4] if dx == -2 else (stone[3] if dx == -1 else (stone[0] if dx >= 2 else stone[2]))
                c.px(15 + dx, y, col)
    # Moss touch on base & column
    c.hline(10, 12, 26, moss[2])
    c.px(11, 25, moss[2])
    c.px(19, 27, moss[1])
    c.px(13, 21, moss[1])

    # Carved scalloped wide stone basin (y=9..18)
    c.ellipse(15.5, 14.5, 10.5, 4.2, stone[1])
    c.ellipse(15.5, 13.0, 11.2, 4.0, stone[3])
    c.ellipse(14.5, 11.8, 9.5, 2.8, stone[4])
    # Deep basin rim lip shadow
    c.hline(7, 24, 16, stone[0])
    # Moss hanging off left basin rim
    c.rect(6, 13, 2, 3, moss[2])
    c.px(7, 16, moss[1])

    # Sparkling teal water pool inside basin!
    c.ellipse(15.5, 11.8, 8.6, 2.3, water[1])
    c.ellipse(15.2, 11.5, 7.0, 1.6, water[2])
    c.hline(10, 14, 11, water[3])
    c.px(11, 11, water[4])
    c.hline(16, 18, 12, water[3])

    # Adorable tiny blue songbird perched on right rim facing LEFT toward water!
    c.ellipse(22.5, 8.8, 2.8, 2.1, bird[1])
    c.ellipse(22.0, 8.2, 1.8, 1.2, bird[2])
    c.ellipse(20.5, 7.0, 1.9, 1.8, bird[2])
    c.px(20, 6, bird[3])
    c.px(20, 7, INK)            # tiny bright eye
    c.px(18, 7, hx("#ffbe42"))  # tiny golden beak dipping toward water!
    c.px(25, 8, bird[0])        # cute cocked tail feather
    c.px(26, 7, bird[1])
    c.px(22, 10, hx("#e09b3d")) # tiny perched foot

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_1_hammock() -> PixelCanvas:
    """1: hammock — striped coral-cream cozy hammock slung between 2 rustic wooden posts."""
    c = PixelCanvas(32, 32)
    wood = [hx("#38211b"), hx("#5c3828"), hx("#855338"), hx("#b0784e"), hx("#d6a370")]
    coral = [hx("#8a262c"), hx("#c43d3d"), hx("#eb6854"), hx("#ff997d")]
    cream = [hx("#bfa88c"), hx("#e3cfa8"), hx("#fff2db")]
    rope = hx("#d4b47c")
    moss = hx("#4e8742")

    # Twin slightly outward-leaning rustic wooden posts (x=4..6, x=25..27, y=9..28)
    for px_base, lean in [(5, -1), (26, 1)]:
        for y in range(10, 29):
            ox = lean if y < 16 else 0
            c.px(px_base + ox - 1, y, wood[4] if y < 25 else wood[2])
            c.px(px_base + ox, y, wood[2])
            c.px(px_base + ox + 1, y, wood[0])
        c.hline(px_base + lean - 1, px_base + lean + 1, 9, wood[4])
        # Moss tuft at ground foot
        c.px(px_base - 2 if lean < 0 else px_base + 2, 28, moss)

    # Taut suspension ropes tied to posts
    c.line(5, 13, 8, 17, rope)
    c.line(5, 14, 9, 20, rope)
    c.line(26, 13, 23, 17, rope)
    c.line(26, 14, 22, 20, rope)

    # Plump cozy striped coral-and-cream woven hammock body (sagging catenary arc!)
    for x in range(8, 24):
        t = (x - 15.5) / 7.5  # -1..+1
        top_y = int(round(19.2 - (t * t) * 2.8))
        bot_y = int(round(23.8 - (t * t) * 4.5))
        stripe = ((x - 8) // 2) % 2  # alternating coral & cream!
        for y in range(top_y, bot_y + 1):
            is_top = (y == top_y)
            is_bot = (y == bot_y)
            if stripe == 0:
                col = coral[3] if is_top else (coral[0] if is_bot else (coral[2] if y == top_y + 1 else coral[1]))
            else:
                col = cream[2] if is_top else (cream[0] if is_bot else cream[1])
            c.px(x, y, col)
        # Cute dangling cream macrame fringe tassels underneath!
        if x in (11, 14, 17, 20):
            c.px(x, bot_y + 1, cream[1])

    # Soft little cream pillow tucked on left head-end of hammock!
    c.ellipse(11.0, 17.5, 2.6, 1.8, cream[2])
    c.px(12, 18, cream[0])
    c.px(10, 17, hx("#ffffff"))

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_2_tea_table() -> PixelCanvas:
    """2: tea_table — low lacquered wood garden tea table w/ matcha teapot, 2 cups & dango plate."""
    c = PixelCanvas(32, 32)
    lacq = [hx("#2e161a"), hx("#4f2224"), hx("#78362e"), hx("#a1503b"), hx("#cc7652")]
    matcha = [hx("#274d32"), hx("#458249"), hx("#76ba63"), hx("#b4eb8f")]
    ceramic = [hx("#9ea8ad"), hx("#d5dfe0"), hx("#f7fcfc")]

    # Low lacquered corner legs (y=21..28)
    for lx in (5, 24):
        c.rect(lx, 21, 3, 8, lacq[1])
        c.vline(lx, 21, 28, lacq[3])
        c.vline(lx + 2, 21, 28, lacq[0])
    # Subtle back legs
    for lx in (8, 22):
        c.rect(lx, 23, 2, 4, lacq[0])
    # Horizontal under-apron stretcher
    c.rect(6, 21, 20, 2, lacq[0])
    c.hline(7, 24, 21, lacq[1])

    # Angled 2.5D tabletop slab (x=3..28, y=14..21)
    c.poly([(5, 14), (26, 14), (29, 19), (2, 19)], lacq[3])
    c.hline(6, 25, 14, lacq[4])
    c.hline(5, 26, 15, lacq[4])
    c.hline(4, 27, 16, lacq[3])
    c.hline(3, 28, 17, lacq[2])
    c.hline(3, 28, 18, lacq[2])
    # Glossy wood sheen stripe
    c.hline(8, 14, 15, hx("#e09970"))
    # Thick front tabletop fascia edge
    c.rect(2, 19, 28, 2, lacq[1])
    c.hline(2, 29, 20, lacq[0])

    # Plump sage-green ceramic MATCHA TEAPOT (left-center x=7..14, y=8..16)!
    c.ellipse(10.5, 13.5, 3.2, 2.5, matcha[1])
    c.ellipse(9.8, 12.8, 2.0, 1.6, matcha[2])
    c.px(9, 12, matcha[3])
    c.px(10, 10, matcha[3])   # cute lid knob
    c.hline(9, 11, 11, matcha[0])
    # Spout & arched bamboo handle
    c.line(13, 13, 15, 11, matcha[2])
    c.px(15, 11, matcha[3])
    c.line(8, 11, 8, 9, hx("#a6783c"))
    c.hline(8, 12, 8, hx("#d4a459"))
    c.line(12, 9, 12, 11, hx("#a6783c"))

    # Two tiny matcha teacups (x=15..17 & x=18..20)
    for cx_c, cy_c in [(16, 16), (20, 14)]:
        c.rect(cx_c, cy_c, 3, 2, ceramic[1])
        c.px(cx_c, cy_c, ceramic[2])
        c.px(cx_c + 1, cy_c - 1, matcha[2])  # green tea inside!
        c.px(cx_c + 2, cy_c + 1, ceramic[0])

    # Tiny plate holding 3-color pink / white / green hanami DANGO skewer! (right x=20..27)
    c.ellipse(23.5, 17.0, 3.5, 1.3, ceramic[1])
    c.hline(21, 25, 16, ceramic[2])
    c.hline(20, 26, 15, hx("#b08146"))  # skewer stick
    c.rect(20, 14, 2, 2, hx("#f792b2"))  # pink dango
    c.px(20, 14, hx("#ffd6e4"))
    c.rect(22, 14, 2, 2, hx("#fff7ed"))  # white dango
    c.rect(24, 14, 2, 2, hx("#6ec468"))  # green matcha dango
    c.px(24, 14, hx("#b4f0a8"))

    c.outline(INK)
    # Two delicate un-outlined warm steam pixels drifting above teapot spout!
    c.px(15, 8, hx("#f7f2e8"))
    c.px(16, 6, hx("#f7f2e8"))
    c.shift_to_ground(29)
    return c


def dec_3_frog_statue() -> PixelCanvas:
    """3: frog_statue — plump smiling mossy stone frog statue holding a tiny lotus leaf umbrella."""
    c = PixelCanvas(32, 32)
    stone = [hx("#343c40"), hx("#505c5e"), hx("#74827c"), hx("#9ea89b"), hx("#c8d1be")]
    moss = [hx("#1d3e2a"), hx("#31693b"), hx("#569e49"), hx("#8bd15e"), hx("#bcf086")]

    # Mossy circular garden pad base (y=26..28)
    c.ellipse(15.5, 26.8, 9.0, 2.2, stone[1])
    c.ellipse(15.0, 25.8, 7.6, 1.5, stone[3])
    c.hline(8, 12, 26, moss[2])
    c.hline(20, 22, 27, moss[1])

    # Plump sitting mossy stone frog body (x=8..23, y=13..27)
    c.ellipse(15.5, 22.0, 7.0, 5.2, stone[2])
    c.ellipse(14.5, 21.0, 5.2, 4.0, stone[3])
    # Plump rounded belly stone plate
    c.ellipse(15.5, 22.8, 4.0, 3.0, stone[4])
    # Cute tucked webbed back feet
    c.ellipse(9.5, 25.5, 2.8, 1.6, stone[1])
    c.ellipse(21.5, 25.5, 2.8, 1.6, stone[1])
    c.px(9, 25, stone[3])
    c.px(21, 25, stone[3])
    # Broad smiling frog head & bumpy round eye domes!
    c.ellipse(15.5, 17.0, 6.4, 3.8, stone[2])
    c.ellipse(14.8, 16.2, 4.8, 2.8, stone[3])
    c.ellipse(12.2, 13.6, 2.2, 2.1, stone[3])
    c.ellipse(18.8, 13.6, 2.2, 2.1, stone[3])
    c.px(11, 12, stone[4])
    c.px(12, 12, stone[4])
    c.px(18, 12, stone[4])
    # Happy serene curved `^_^` closed-eye arcs & wide gentle `:)` stone smile!
    c.px(11, 14, INK); c.px(12, 13, INK); c.px(13, 14, INK)
    c.px(18, 14, INK); c.px(19, 13, INK); c.px(20, 14, INK)
    c.hline(12, 19, 18, INK)
    c.px(11, 17, INK)
    c.px(20, 17, INK)
    c.hline(13, 18, 19, stone[4])
    # Cozy green moss patches growing on shoulder & belly side!
    c.rect(9, 20, 3, 2, moss[2])
    c.px(10, 19, moss[3])
    c.rect(19, 21, 2, 2, moss[1])

    # Front stone paw gripping curved lotus leaf umbrella stem!
    c.line(21, 21, 23, 10, moss[1])
    c.line(20, 21, 22, 10, moss[2])
    c.rect(19, 20, 3, 2, stone[4])
    c.rect(10, 21, 3, 2, stone[3])

    # Lush sculpted EMERALD LOTUS LEAF UMBRELLA arcing cleanly overhead! (y=2..10, 2px breathing gap above eyes!)
    for x in range(6, 28):
        t = (x - 16.5) / 10.6
        top_y = int(round(2.4 + (t * t) * 4.4))
        bot_y = int(round(6.8 + (t * t) * 3.0 + math.sin((x - 6) * 1.35) * 0.9))
        for y in range(top_y, bot_y + 1):
            if y == top_y:
                col = moss[4] if x < 19 else moss[3]
            elif y == bot_y:
                col = moss[0]
            elif (x - 16) in (-6, 0, 6):
                col = moss[4] if x <= 16 else moss[3]  # bright radial lotus leaf veins!
            elif x < 16:
                col = moss[3] if y <= top_y + 2 else moss[2]
            else:
                col = moss[2] if y <= top_y + 2 else moss[1]
            c.px(x, y, col)
    c.px(21, 10, moss[0])
    # Tiny dewy water droplet pearl dangling from umbrella edge!
    c.px(7, 10, hx("#b8faf5"))

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_4_barrel_planter() -> PixelCanvas:
    """4: barrel_planter — iron-hooped oak half-barrel overflowing w/ daisies, lavender & marigolds."""
    c = PixelCanvas(32, 32)
    oak = [hx("#382018"), hx("#5c3624"), hx("#855233"), hx("#b07648"), hx("#d69f6b")]
    iron = [hx("#242430"), hx("#3f4252"), hx("#676d80"), hx("#9ba4b8")]
    leaf = [hx("#1d3e28"), hx("#316939"), hx("#539c48"), hx("#87c95c")]
    lav = [hx("#633a96"), hx("#9966cc"), hx("#d4b2ff")]
    gold = [hx("#c95a1a"), hx("#f59b25"), hx("#ffdc4f"), hx("#fff6a8")]

    # Chunky curved oak half-barrel (x=6..25, y=15..28)
    for y in range(15, 29):
        t = (y - 21.5) / 7.0
        hw = 9.2 - (t * t) * 1.4
        for dx in range(-9, 10):
            if abs(dx) > hw:
                continue
            xx = 15 + dx + (1 if dx > 0 else 0)
            stave_seam = (dx in (-6, -3, 0, 3, 6))
            if y == 15:
                col = oak[4] if dx < 2 else oak[2]
            elif y in (18, 19, 25, 26):
                # Twin dark riveted IRON HOOPS!
                if y in (18, 25):
                    col = iron[3] if dx < -3 else (iron[2] if dx < 3 else iron[1])
                else:
                    col = iron[1] if dx < 2 else iron[0]
                if dx in (-5, 0, 5) and y in (18, 25):
                    col = iron[3]  # tiny iron rivets!
            elif stave_seam:
                col = oak[0]
            elif dx < -4:
                col = oak[4]
            elif dx < 0:
                col = oak[3]
            elif dx < 5:
                col = oak[2]
            else:
                col = oak[1]
            c.px(xx, y, col)

    # Rich dark soil peeking at rim + overflowing lush foliage dome!
    c.ellipse(15.5, 14.8, 8.2, 1.8, hx("#33211a"))
    for lx, ly, rx, ry, sd in [(10, 12, 5, 4, 1), (16, 11, 6, 4, 2), (22, 12, 5, 4, 3), (15, 14, 7, 3, 4)]:
        draw_leaf_puff(c, lx, ly, rx, ry, leaf, seed=sd, scallop=0.18)

    # Fragrant tall PURPLE LAVENDER spikes rising in center-back (y=4..11)!
    for sx, sy0 in [(13, 4), (16, 3), (19, 5)]:
        c.vline(sx, sy0, 11, leaf[2])
        for dy in range(0, 6, 2):
            c.px(sx, sy0 + dy, lav[2] if dy == 0 else lav[1])
            c.px(sx - 1, sy0 + dy + 1, lav[1])
            c.px(sx + 1, sy0 + dy + 1, lav[0])

    # Bright crisp WHITE-AND-GOLD DAISIES!
    for dx_f, dy_f in [(9, 9), (15, 12), (23, 10)]:
        c.px(dx_f - 1, dy_f, hx("#ffffff"))
        c.px(dx_f + 1, dy_f, hx("#ffffff"))
        c.px(dx_f, dy_f - 1, hx("#ffffff"))
        c.px(dx_f, dy_f + 1, hx("#e0e6f0"))
        c.px(dx_f, dy_f, gold[2])

    # Plump sunny GOLDEN-ORANGE MARIGOLDS!
    for mx_f, my_f in [(11, 13), (20, 12), (22, 7), (8, 13)]:
        c.rect(mx_f - 1, my_f - 1, 3, 2, gold[1])
        c.px(mx_f - 1, my_f - 1, gold[3])
        c.px(mx_f, my_f - 1, gold[2])
        c.px(mx_f + 1, my_f, gold[0])

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_5_wind_chime() -> PixelCanvas:
    """5: wind_chime — curved bamboo stand hanging a shiny blue-gold glass furin chime & red paper strip."""
    c = PixelCanvas(32, 32)
    bam = [hx("#294a2b"), hx("#497d3c"), hx("#7eb350"), hx("#b8db6e"), hx("#e2f29b")]
    wood = [hx("#40251c"), hx("#6e412c"), hx("#9e6540")]
    glass = [hx("#1d5a8a"), hx("#368fc4"), hx("#76ccf0"), hx("#ccf4ff"), hx("#ffffff")]
    gold = [hx("#b87a22"), hx("#ffd45c"), hx("#fff6bd")]
    paper = [hx("#821828"), hx("#cc2d3b"), hx("#f5585b")]

    # Cozy rustic cross-wood garden stand foot grounded at y=28
    c.rect(5, 26, 12, 3, wood[1])
    c.hline(5, 16, 26, wood[2])
    c.hline(5, 16, 28, wood[0])
    c.rect(8, 24, 6, 3, wood[2])

    # Tall slender bamboo post curving gracefully right overhead! (x=10 -> x=21)
    for y in range(7, 26):
        is_node = (y in (11, 17, 23))
        c.px(9, y, bam[4] if is_node else bam[2])
        c.px(10, y, bam[3] if is_node else bam[1])
        c.px(11, y, bam[0])
    # Graceful curved upper bamboo arm
    arm_pts = [(10, 6), (11, 5), (12, 4), (13, 4), (14, 3), (15, 3), (16, 3), (17, 3), (18, 4), (19, 4), (20, 5), (21, 5), (22, 6)]
    for ax, ay in arm_pts:
        c.px(ax, ay, bam[3])
        c.px(ax, ay + 1, bam[1])
    # Cute twin bamboo leaves sprouting off the upper curve!
    c.line(12, 4, 7, 6, bam[2])
    c.line(11, 3, 8, 3, bam[3])
    c.line(22, 6, 26, 4, bam[2])
    c.px(25, 4, bam[3])

    # Golden string hanging shiny glass blue-gold FURIN chime dome! (cx=20, y=9..15)
    c.vline(20, 7, 9, gold[1])
    c.ellipse(20.0, 12.2, 3.6, 3.2, glass[1])
    c.ellipse(19.2, 11.4, 2.3, 2.0, glass[2])
    c.px(18, 10, glass[4])  # crisp glossy glass highlight!
    c.px(19, 10, glass[3])
    c.px(18, 11, glass[3])
    # Golden painted wave band & mouth rim around furin bell
    c.hline(17, 23, 14, gold[1])
    c.hline(17, 20, 14, gold[2])
    c.hline(18, 22, 15, glass[0])
    c.px(20, 15, gold[2])   # tiny glass clapper pearl

    # Fluttering crimson-red TANZAKU wish paper strip waving gracefully in the breeze! (y=16..24)
    c.px(20, 16, gold[1])
    for dy in range(8):
        yy = 17 + dy
        sway = 0 if dy < 2 else (1 if dy < 5 else 2)
        c.px(19 + sway, yy, paper[2])
        c.px(20 + sway, yy, paper[1])
        c.px(21 + sway, yy, paper[0] if dy % 2 == 0 else paper[1])
    # Tiny golden calligraphy/star flecks on red paper strip
    c.px(20, 18, gold[2])
    c.px(21, 20, gold[2])
    c.px(21, 22, gold[1])

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_6_catnip_patch() -> PixelCanvas:
    """6: catnip_patch — raised timber herb planter box bursting w/ mint-green catnip & purple blooms."""
    c = PixelCanvas(32, 32)
    wood = [hx("#3b221a"), hx("#633b28"), hx("#8c5838"), hx("#b87e4f"), hx("#dfa870")]
    mint = [hx("#1d4a3a"), hx("#2e7855"), hx("#52b377"), hx("#8ae39e"), hx("#c8fad0")]
    bloom = [hx("#6f3da1"), hx("#a66ed9"), hx("#e0bdff")]
    soil = hx("#362219")

    # Raised 2.5D cedar timber planter box (x=3..28, y=17..28)
    for y in range(18, 29):
        for x in range(4, 28):
            if y in (22, 26):
                col = wood[0]  # horizontal plank seams
            elif y in (19, 23, 27):
                col = wood[3] if x < 18 else wood[2]
            elif x < 7:
                col = wood[3]
            elif x > 24:
                col = wood[1]
            else:
                col = wood[2]
            c.px(x, y, col)
    # Top overhanging wooden box rim & dark corner posts
    c.rect(3, 17, 26, 2, wood[4])
    c.hline(3, 28, 18, wood[2])
    for px_c in (4, 26):
        c.rect(px_c, 18, 2, 11, wood[1])
        c.vline(px_c, 18, 28, wood[3])
        c.px(px_c, 20, INK)
        c.px(px_c, 24, INK)
    # Dark soil rim strip
    c.hline(5, 26, 16, soil)

    # Bursting fluffy serrated MINT-GREEN CATNIP leaf mounds!
    for lx, ly, rx, ry, sd, lb in [
        (8, 14, 4, 3, 1, 0.04), (15, 13, 6, 4, 2, 0.14), (23, 14, 4, 3, 3, -0.02),
        (11, 10, 4, 3, 4, 0.18), (20, 10, 4, 3, 5, 0.08), (16, 15, 7, 3, 6, 0.02),
    ]:
        draw_leaf_puff(c, lx, ly, rx, ry, mint, seed=sd, light_bias=lb, scallop=0.22)
    # Cute serrated mint leaf tips peeking downward over front rim!
    for ox in (7, 13, 19, 24):
        c.px(ox, 17, mint[3])
        c.px(ox + 1, 18, mint[2])

    # Tiny cute purple-lavender catnip flower clusters!
    for bx, by in [(10, 7), (15, 6), (21, 7), (8, 11), (18, 9), (24, 11)]:
        c.rect(bx, by, 2, 2, bloom[1])
        c.px(bx, by, bloom[2])
        c.px(bx + 1, by + 1, bloom[0])

    c.outline(INK)
    # Subtle aromatic fresh mint sparkle floating over the catnip (cats love it!)
    c.px(12, 3, mint[4])
    c.px(23, 4, bloom[2])
    c.shift_to_ground(29)
    return c


def dec_7_yarn_basket() -> PixelCanvas:
    """7: yarn_basket — woven wicker basket overflowing w/ coral, sky-blue & gold yarn balls + trailing thread."""
    c = PixelCanvas(32, 32)
    wicker = [hx("#472a18"), hx("#784925"), hx("#ad7236"), hx("#db9f4d"), hx("#f7cc77")]
    coral = [hx("#8f2438"), hx("#d64254"), hx("#ff757d"), hx("#ffc2c2")]
    blue = [hx("#1d4e85"), hx("#3682c7"), hx("#6ec1f5"), hx("#c4ecff")]
    gold = [hx("#995c14"), hx("#e09924"), hx("#ffd447"), hx("#fff5ad")]

    def draw_yarn_ball(cx: float, cy: float, r: float, ramp: Sequence[RGBA], tilt: int = 1) -> None:
        c.ellipse(cx, cy, r, r, ramp[1])
        c.ellipse(cx - 0.8, cy - 0.8, r * 0.72, r * 0.72, ramp[2])
        c.px(int(cx - 1.5), int(cy - 1.5), ramp[3])
        # Curved diagonal wound-thread wrap lines!
        for off in (-2, 0, 2):
            for s in range(-3, 4):
                xx = int(round(cx + s))
                yy = int(round(cy + off + s * tilt * 0.45))
                if (xx - cx) ** 2 + (yy - cy) ** 2 <= (r - 0.4) ** 2:
                    c.px(xx, yy, ramp[0] if off > 0 else ramp[3])

    # 3 big plump yarn balls nestled in top of basket!
    draw_yarn_ball(15.5, 10.5, 4.2, gold, tilt=1)     # sunny golden center-back
    draw_yarn_ball(10.5, 13.5, 4.2, blue, tilt=-1)    # sky-blue left
    draw_yarn_ball(20.0, 13.5, 4.3, coral, tilt=1)    # coral-pink right

    # Plump woven golden-honey wicker basket (x=4..25, y=15..28)
    for y in range(16, 29):
        t = (y - 16) / 12.0
        hw = 10.2 - (t ** 1.5) * 2.5
        for dx in range(-10, 11):
            if abs(dx) > hw:
                continue
            xx = 15 + dx
            # Authentic checkerboard basketweave diamond ribs!
            weave = ((xx // 2) + (y // 2)) % 2
            shade = -1 if dx > 4 else (1 if dx < -3 else 0)
            if y == 28:
                col = wicker[0]
            elif y % 2 == 1 and weave == 0:
                col = wicker[max(0, min(4, 1 + shade))]
            elif weave == 1:
                col = wicker[max(0, min(4, 3 + shade))]
            else:
                col = wicker[max(0, min(4, 2 + shade))]
            c.px(xx, y, col)
    # Thick braided rope basket rim! (y=14..16)
    for x in range(4, 27):
        twist = (x // 2) % 2
        c.px(x, 14, wicker[4] if twist == 0 else wicker[3])
        c.px(x, 15, wicker[3] if twist == 0 else wicker[1])
        c.px(x, 16, wicker[0])
    # Cozy woven side handles
    c.rect(3, 15, 2, 4, wicker[2])
    c.px(3, 15, wicker[4])
    c.rect(26, 15, 2, 4, wicker[1])

    # Playful trailing coral yarn thread cascading down & looping on ground right!
    thread_pts = [
        (22, 15), (23, 16), (24, 18), (24, 20), (25, 22), (25, 24),
        (25, 26), (26, 27), (27, 27), (28, 26), (29, 27), (28, 28), (27, 28),
    ]
    for tx, ty in thread_pts:
        c.px(tx, ty, coral[2] if ty < 25 else coral[1])
    c.px(23, 16, coral[3])

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_8_sun_umbrella() -> PixelCanvas:
    """8: sun_umbrella — cheerful striped amber-and-cream wooden patio parasol tilted on stone stand."""
    c = PixelCanvas(32, 32)
    amber = [hx("#994218"), hx("#d66b22"), hx("#f5a433"), hx("#ffd666")]
    cream = [hx("#b8a388"), hx("#e3cfa8"), hx("#fff4db")]
    wood = [hx("#47291c"), hx("#7d4d31"), hx("#b87c4b")]
    stone = [hx("#3d434a"), hx("#687175"), hx("#9aa3a0"), hx("#cbd1c5")]

    # Round mossy stone umbrella base grounded at y=28
    c.ellipse(15.5, 26.8, 6.2, 2.0, stone[0])
    c.ellipse(15.5, 25.8, 5.6, 1.8, stone[2])
    c.ellipse(14.5, 25.2, 3.2, 1.0, stone[3])
    c.rect(14, 23, 3, 3, stone[1])
    c.px(14, 23, stone[3])

    # Slightly tilted hardwood center pole (bottom x=15, y=24 -> canopy hub x=17, y=10)
    for y in range(11, 25):
        ox = int(round((24 - y) * 0.16))
        c.px(15 + ox, y, wood[2])
        c.px(16 + ox, y, wood[0])
    # Tiny dark underside rib struts inside parasol
    c.line(17, 13, 9, 13, wood[0])
    c.line(17, 13, 25, 16, wood[0])

    # Cheerful tilted striped amber-gold & cream scalloped patio parasol canopy!
    hub_x, hub_y = 17.8, 5.2
    for x in range(3, 30):
        t = (x - hub_x) / 13.0  # approx -1..+1
        if abs(t) > 1.05:
            continue
        tilt_y = (x - hub_x) * 0.18  # breezy ~10 deg coastal tilt!
        top_y = int(round(hub_y + (t * t) * 7.2 + tilt_y))
        scallop = int(round(abs(math.sin(t * math.pi * 3.0)) * 1.4))
        bot_y = int(round(12.2 + (t * t) * 2.2 + tilt_y + scallop))
        # 5 radial gore panels alternating amber & cream
        panel = int(math.floor((t + 1.05) * 2.45)) % 2
        for y in range(top_y, bot_y + 1):
            frac_y = (y - top_y) / max(1.0, float(bot_y - top_y))
            if panel == 0:
                col = amber[3] if frac_y < 0.25 else (amber[2] if frac_y < 0.65 else (amber[1] if y < bot_y else amber[0]))
            else:
                col = cream[2] if frac_y < 0.45 else (cream[1] if y < bot_y else cream[0])
            c.px(x, y, col)
    # Cute wooden top finial knob
    c.rect(17, 3, 2, 2, wood[2])
    c.px(17, 3, amber[3])

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_9_koi_banner() -> PixelCanvas:
    """9: koi_banner — tall bamboo pole flying red-gold & teal-white koinobori windsock carp!"""
    c = PixelCanvas(32, 32)
    bam = [hx("#28472a"), hx("#497a3b"), hx("#7db04d"), hx("#b8db6e")]
    gold = [hx("#9c6118"), hx("#f0bc42"), hx("#fff4a8")]
    red = [hx("#781a26"), hx("#bf2e38"), hx("#f05a52"), hx("#ff9982")]
    teal = [hx("#164859"), hx("#25788a"), hx("#4cb5bf"), hx("#a8f0eb")]
    white = [hx("#c9d2d9"), hx("#f7fafc")]
    stone = [hx("#485057"), hx("#788280"), hx("#aeb8ad")]

    # Small mossy stone anchor base (y=26..28)
    c.ellipse(6.5, 27.2, 3.8, 1.6, stone[0])
    c.ellipse(6.0, 26.4, 2.8, 1.1, stone[2])

    # Tall bamboo pole (x=5..7, y=4..27) + gleaming golden finial orb!
    for y in range(4, 28):
        node = (y in (9, 15, 21))
        c.px(5, y, bam[3] if node else bam[2])
        c.px(6, y, bam[2] if node else bam[1])
        c.px(7, y, bam[0])
    c.rect(5, 2, 3, 2, gold[1])
    c.px(5, 2, gold[2])

    def draw_carp(y_mid: int, length: int, r_max: float, ramp: Sequence[RGBA], accent: RGBA) -> None:
        # Short string tie from pole x=7 -> mouth x=9
        c.hline(7, 9, y_mid, white[0])
        for dx in range(length):
            t = dx / float(length - 1)
            wave = math.sin(t * 5.2 + y_mid) * 1.1
            xx = 9 + dx
            if xx >= 30:
                break
            cy = y_mid + wave
            if t > 0.80:
                # Forked fluttering swallowtail carp fin!
                spread = 1.0 + (t - 0.80) * 12.0
                for sgn in (-1, 1):
                    c.px(xx, int(round(cy + sgn * spread * 0.7)), ramp[2])
                    c.px(xx, int(round(cy + sgn * (spread * 0.7 - 0.8))), accent)
                continue
            rad = r_max * (1.0 - (t ** 1.3) * 0.52)
            for dy in range(-int(math.ceil(rad)), int(math.ceil(rad)) + 1):
                if abs(dy) > rad:
                    continue
                yy = int(round(cy + dy))
                if dx == 0:
                    col = accent  # open ringed windsock mouth
                elif dx <= 4:
                    col = white[1] if dy <= 0 else white[0]  # white head cap
                elif ((dx // 2) + (dy % 2)) % 2 == 0 and dy >= -1:
                    col = accent  # scalloped festive carp scale bands!
                elif dy <= -rad * 0.4:
                    col = ramp[3]
                elif dy >= rad * 0.55:
                    col = ramp[0]
                else:
                    col = ramp[2] if dy <= 0 else ramp[1]
                c.px(xx, yy, col)
        # Round expressive carp eye on white head!
        c.px(11, y_mid - 1, INK)
        c.px(12, y_mid, ramp[1])

    # Upper large red-gold Magoi/Higoi carp (y=9) & lower teal-white carp (y=18)!
    draw_carp(9, 20, 3.2, red, gold[2])
    draw_carp(18, 17, 2.5, teal, white[1])

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_10_stepping_lamp() -> PixelCanvas:
    """10: stepping_lamp — low traditional carved stone yukimi lantern w/ warm glowing golden core."""
    c = PixelCanvas(32, 32)
    stone = [hx("#333940"), hx("#50595e"), hx("#74807d"), hx("#9ea89e"), hx("#cad1c2")]
    moss = [hx("#21452b"), hx("#3f7a40"), hx("#72b352")]
    glow = [hx("#cc6820"), hx("#ffae3d"), hx("#ffe77a"), hx("#fffbd4")]

    # Low mossy flat stepping stone pad (y=26..28)
    c.ellipse(15.5, 27.2, 9.5, 1.8, stone[0])
    c.ellipse(15.5, 26.4, 8.8, 1.5, stone[2])
    c.hline(9, 17, 25, stone[3])

    # 3 classic arched carved yukimi-doro snow-viewing stone legs! (y=21..27)
    for lx, dx_s in [(9, -1), (15, 0), (22, 1)]:
        for dy in range(6):
            xx = lx + (dx_s if dy >= 3 else 0)
            c.rect(xx - 1, 21 + dy, 3, 1, stone[2] if lx < 18 else stone[1])
            c.px(xx - 1, 21 + dy, stone[3] if lx <= 15 else stone[2])
    # Hexagonal stone base shelf below firebox (y=19..21)
    c.rect(8, 19, 16, 3, stone[2])
    c.hline(8, 23, 19, stone[4])
    c.hline(8, 23, 21, stone[0])

    # Warm glowing golden-amber hexagonal paper FIREBOX chamber (x=10..21, y=13..19)!
    c.rect(10, 13, 12, 6, stone[1])
    for y in range(14, 19):
        for x in range(11, 21):
            if x in (13, 18):
                c.px(x, y, stone[0])  # stone lattice corner ribs!
            else:
                d = abs(x - 15.5) + abs(y - 16)
                c.px(x, y, glow[3] if d <= 1.6 else (glow[2] if d <= 3.0 else (glow[1] if d <= 4.5 else glow[0])))
    # Warm golden light bounce on upper stone shelf directly under firebox!
    c.hline(12, 19, 19, hx("#ffe08a"))

    # Wide sweeping hexagonal carved granite umbrella roof (x=4..27, y=7..14)!
    for dy in range(7):
        yy = 7 + dy
        hw = int(round(2.5 + (dy / 6.0) ** 0.85 * 10.2))
        for dx in range(-hw, hw + 1):
            xx = 15 + dx + (1 if dx > 0 else 0)
            if dy == 6:
                col = stone[0] if abs(dx) < hw - 1 else stone[1]
            elif abs(dx) in (int(hw * 0.48),):
                col = stone[4] if dx < 0 else stone[1]  # crisp hexagonal roof ridge ribs!
            elif dx < -hw // 4:
                col = stone[4] if dy < 3 else stone[3]
            elif dx > hw // 3:
                col = stone[1]
            else:
                col = stone[3] if dy < 2 else stone[2]
            c.px(xx, yy, col)
    # Cozy green moss blanket patch on left roof slope!
    for mx, my in [(8, 11), (9, 11), (10, 10), (11, 10), (9, 12), (21, 12), (22, 12)]:
        c.px(mx, my, moss[2] if my < 12 else moss[1])
    # Tiny sculpted lotus bud finial knob (hoju) on peak!
    c.rect(14, 5, 4, 2, stone[3])
    c.hline(15, 16, 4, stone[4])

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_11_swing_bench() -> PixelCanvas:
    """11: swing_bench — A-frame cedar wooden porch swing w/ striped teal cushion on short ropes."""
    c = PixelCanvas(32, 32)
    cedar = [hx("#382019"), hx("#5c3626"), hx("#855237"), hx("#b0784e"), hx("#d9a470")]
    teal = [hx("#1b4c5c"), hx("#2d7b8c"), hx("#52b3bd"), hx("#a8eceb")]
    cream = hx("#faf0da")
    rope = hx("#d4b47c")
    coral = hx("#f06c5b")

    # Back leg of A-frame stands (slightly darker for 2.5D depth)
    c.line(7, 7, 10, 27, cedar[0])
    c.line(24, 7, 21, 27, cedar[0])
    # Front sturdy splayed cedar A-frame side posts!
    for tx, bx in [(6, 3), (25, 28)]:
        c.line(tx, 7, bx, 28, cedar[2])
        c.line(tx - 1 if tx < 16 else tx + 1, 7, bx - 1 if bx < 16 else bx + 1, 28, cedar[4] if tx < 16 else cedar[1])
    # Crossbars on A-frames
    c.hline(4, 9, 21, cedar[1])
    c.hline(22, 27, 21, cedar[1])

    # Heavy overhanging top horizontal cedar ridge beam w/ cute pitched wood cap!
    c.rect(3, 5, 26, 3, cedar[2])
    c.hline(3, 28, 5, cedar[4])
    c.hline(3, 28, 7, cedar[0])
    # Short hanging hemp ropes dropping to suspended bench seat!
    c.vline(9, 8, 20, rope)
    c.vline(22, 8, 20, rope)
    c.px(9, 8, cedar[0])
    c.px(22, 8, cedar[0])

    # Suspended slatted wooden bench backrest (x=9..22, y=13..18)
    for y in (13, 14, 16, 17):
        c.hline(9, 22, y, cedar[3] if y in (13, 16) else cedar[2])
    c.vline(9, 13, 23, cedar[3])
    c.vline(22, 13, 23, cedar[1])
    # Side armrests
    c.hline(8, 10, 18, cedar[4])
    c.hline(21, 23, 18, cedar[3])

    # Cozy STRIPED TEAL-AND-CREAM bench cushion! (x=10..21, y=18..21)
    for x in range(10, 22):
        st = (x // 2) % 2
        c.px(x, 18, cream if st == 0 else teal[3])
        c.px(x, 19, cream if st == 0 else teal[2])
        c.px(x, 20, teal[1] if st == 1 else hx("#cfc0a6"))
    # Cute tiny coral throw pillow tucked in left corner!
    c.rect(10, 15, 4, 3, coral)
    c.px(10, 15, hx("#ffab96"))
    c.px(13, 17, hx("#a83430"))

    # Thick wooden bench seat base under cushion
    c.rect(8, 21, 16, 2, cedar[2])
    c.hline(8, 23, 22, cedar[0])

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_12_fish_dryer() -> PixelCanvas:
    """12: fish_dryer — rustic coastal timber A-frame rack w/ 3 shiny silver-blue salted sardines!"""
    c = PixelCanvas(32, 32)
    wood = [hx("#3d2a24"), hx("#63463a"), hx("#8c6954"), hx("#b59073"), hx("#d6b698")]
    fish = [hx("#28465e"), hx("#497b9e"), hx("#80b6d4"), hx("#c4e6f2"), hx("#f2fcff")]
    twine = hx("#d9c08c")

    # Back depth legs of coastal driftwood A-frame
    c.line(6, 9, 9, 27, wood[0])
    c.line(25, 9, 22, 27, wood[0])
    # Front driftwood A-frame legs (x=3..6 left, x=25..28 right)
    c.line(6, 8, 3, 28, wood[3])
    c.line(7, 8, 4, 28, wood[1])
    c.line(25, 8, 28, 28, wood[2])
    c.line(24, 8, 27, 28, wood[1])
    # Crossed top pole ends & horizontal rack beam (y=9..10)
    c.hline(3, 28, 9, wood[4])
    c.hline(3, 28, 10, wood[1])
    # Twine rope lashings at frame joints
    c.rect(5, 8, 3, 3, twine)
    c.rect(24, 8, 3, 3, twine)
    # Taut lower drying twine line at y=12
    c.hline(7, 24, 12, twine)

    # 3 shiny silver-blue salted SARDINES hanging vertically by their tails! (x=10, 16, 22)
    for fx, y_off in [(10, 0), (16, 1), (22, 0)]:
        yt = 11 + y_off
        # Twine loop + forked fish tail fin at top
        c.px(fx, yt, twine)
        c.px(fx - 1, yt + 1, fish[2])
        c.px(fx + 1, yt + 1, fish[1])
        c.px(fx, yt + 2, fish[2])
        # Gleaming torpedo sardine body (blue back left, sparkling silver-white belly right!)
        for dy in range(3, 10):
            yy = yt + dy
            c.px(fx - 1, yy, fish[1] if dy not in (5, 6) else fish[2])
            c.px(fx, yy, fish[3] if dy in (4, 5, 6, 7) else fish[2])
            c.px(fx + 1, yy, fish[4] if dy in (5, 6, 7) else fish[3])
        # Tapered sardine head + crisp dark fish eye!
        c.px(fx - 1, yt + 10, fish[1])
        c.px(fx, yt + 10, INK)
        c.px(fx + 1, yt + 10, fish[3])
        c.px(fx, yt + 11, fish[2])
        # Subtle gill dash
        c.px(fx, yt + 8, fish[0])

    # Tiny cozy wooden salt/catch bucket sitting near bottom-right corner
    c.rect(20, 24, 5, 5, wood[2])
    c.vline(20, 24, 28, wood[4])
    c.hline(20, 24, 24, hx("#edf2f5"))  # sea salt crystals peeking!
    c.hline(20, 24, 26, hx("#494c5c"))  # tiny iron hoop

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_13_picnic_blanket() -> PixelCanvas:
    """13: picnic_blanket — flat perspective red-and-cream gingham blanket w/ basket & onigiri plate."""
    c = PixelCanvas(32, 32)
    red = hx("#c9383c")
    pink = hx("#eb8682")   # classic woven gingham overlap square!
    cream = hx("#fff4de")
    shade = hx("#91262c")
    wicker = [hx("#4d2d18"), hx("#855229"), hx("#bd813d"), hx("#e8b666")]
    rice = [hx("#cfd9e0"), hx("#ffffff")]
    nori = hx("#222b26")
    plate = [hx("#5a8aa6"), hx("#c8e3ed"), hx("#f7fcfc")]

    # Cozy flat 2.5D perspective trapezoid red-and-cream GINGHAM PICNIC BLANKET (y=15..28)!
    for y in range(15, 29):
        t = (y - 15) / 13.0
        hw = 9.0 + t * 4.5
        for x in range(2, 30):
            if abs(x - 15.5) > hw:
                continue
            # Slight folded drop edge on very bottom row
            if y == 28:
                c.px(x, y, shade if (x // 3) % 2 == 0 else hx("#cfbda0"))
                continue
            gx = ((x - 2) // 3) % 2
            gy = ((y - 15) // 2) % 2
            if gx == 1 and gy == 1:
                col = red
            elif gx == 1 or gy == 1:
                col = pink
            else:
                col = cream
            c.px(x, y, col)
    # Soft little folded cream corner flap at bottom-right
    c.poly([(25, 26), (28, 24), (28, 27)], cream)
    c.px(26, 26, hx("#d6c2a5"))

    # Tiny lidded woven PICNIC BASKET sitting on left-back of blanket (x=6..14, y=10..19)!
    c.rect(7, 13, 8, 6, wicker[2])
    c.vline(7, 13, 18, wicker[3])
    c.vline(14, 13, 18, wicker[0])
    for yy in (14, 16):
        for xx in range(8, 14, 2):
            c.px(xx, yy, wicker[1])
    # Hinged basket lid + arched handle
    c.rect(6, 12, 10, 2, wicker[3])
    c.hline(6, 15, 13, wicker[1])
    c.line(8, 11, 9, 9, wicker[2])
    c.hline(9, 12, 9, wicker[3])
    c.line(12, 9, 13, 11, wicker[1])
    # Tiny red napkin corner peeking under lid
    c.px(11, 13, red)

    # Ceramic blue-rimmed plate w/ TWO adorable triangle ONIGIRI rice balls! (x=15..24, y=17..24)
    c.ellipse(19.5, 21.8, 4.6, 2.2, plate[0])
    c.ellipse(19.5, 21.4, 3.8, 1.6, plate[2])
    for ox, oy in [(17, 19), (21, 18)]:
        c.poly([(ox - 2, oy + 3), (ox, oy), (ox + 2, oy + 3)], rice[1])
        c.px(ox + 1, oy + 2, rice[0])
        c.rect(ox - 1, oy + 2, 3, 1, nori)  # dark crisp nori seaweed wrap!
        c.px(ox, oy + 1, nori)

    # Cute tiny green teacup resting front-left on blanket
    c.rect(10, 22, 3, 2, hx("#4e9e62"))
    c.px(10, 22, hx("#a8ebb0"))
    c.px(11, 21, hx("#e8fce8"))

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_14_toy_mouse_track() -> PixelCanvas:
    """14: toy_mouse_track — circular teal-and-wood cat chase track w/ springy pink felt mouse & bell ball."""
    c = PixelCanvas(32, 32)
    teal = [hx("#184d59"), hx("#287c8a"), hx("#4cb8bf"), hx("#9ef0ec")]
    wood = [hx("#543222"), hx("#8c5838"), hx("#c48b56"), hx("#ebd098")]
    pink = [hx("#9c2d5c"), hx("#e35d8d"), hx("#ff9ec0"), hx("#ffe0eb")]
    gold = [hx("#a66816"), hx("#ffd147"), hx("#fff6ad")]
    wire = hx("#a8b6c4")

    # Outer 2.5D circular teal chase track ring (cx=15.5, cy=22.5, rx=11.5, ry=5.6)
    c.ellipse(15.5, 23.8, 11.6, 5.2, teal[0])
    c.ellipse(15.5, 22.4, 11.8, 5.2, teal[2])
    c.ellipse(14.8, 21.4, 10.6, 4.2, teal[3])
    # Dark recessed ball-track groove channel!
    c.ellipse(15.5, 22.0, 9.5, 3.6, teal[0])
    c.ellipse(15.5, 22.4, 8.8, 3.1, teal[1])
    # Inner raised warm-wood circular scratch pad core!
    c.ellipse(15.5, 21.6, 6.2, 2.4, wood[1])
    c.ellipse(15.5, 20.9, 5.8, 2.1, wood[2])
    c.ellipse(14.8, 20.4, 4.2, 1.4, wood[3])
    # Cute wood-scratch center peg
    c.rect(14, 19, 3, 2, wood[0])
    c.px(15, 19, wood[3])

    # Shiny gleaming GOLDEN BELL BALL rolling inside front-right groove! (x=21, y=24)
    c.ellipse(21.0, 23.6, 2.1, 2.0, gold[1])
    c.px(20, 23, gold[2])
    c.px(22, 24, gold[0])
    c.px(21, 24, INK)  # bell slit!
    # Second tiny coral ball tucked on back-left groove
    c.ellipse(8.2, 21.6, 1.5, 1.3, hx("#ff7866"))
    c.px(8, 21, hx("#ffd0c4"))

    # Bouncy coiled silver wire spring rising from center pad! (y=10..19)
    spring = [(15, 19), (16, 18), (14, 17), (16, 16), (14, 15), (17, 14), (15, 13), (17, 12), (16, 11), (16, 10)]
    for sx, sy in spring:
        c.px(sx, sy, wire)
        c.px(sx + 1, sy, hx("#697685"))

    # Adorable bouncy plump PINK FELT TOY MOUSE dangling on top of spring! (facing left!)
    c.ellipse(16.0, 8.0, 3.8, 2.6, pink[1])
    c.ellipse(15.2, 7.2, 2.5, 1.6, pink[2])
    c.px(14, 6, pink[3])
    # Round cute pink mouse ears!
    c.ellipse(13.8, 4.8, 1.6, 1.5, pink[2])
    c.px(14, 5, pink[0])
    c.ellipse(17.0, 4.9, 1.4, 1.3, pink[1])
    c.px(17, 5, pink[3])
    # Tiny dark bead eye & cute pointed nose
    c.px(13, 8, INK)
    c.px(11, 8, pink[0])
    # Curly string tail flicking up right!
    for tx, ty in [(20, 8), (21, 7), (22, 6), (23, 7)]:
        c.px(tx, ty, pink[2])

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def dec_15_mini_windmill() -> PixelCanvas:
    """15: mini_windmill — charming miniature woodland timber garden windmill w/ 4 angled cream cloth sails!"""
    c = PixelCanvas(32, 32)
    wood = [hx("#3b221a"), hx("#633b28"), hx("#8c5839"), hx("#b57c50"), hx("#dba672")]
    roof = [hx("#5c2123"), hx("#993832"), hx("#d45c46"), hx("#f2926e")]
    stone = [hx("#3a4047"), hx("#626b6e"), hx("#949e99"), hx("#c4ccb8")]
    cloth = [hx("#bfa88c"), hx("#e3d0b1"), hx("#fff5e0")]
    glow = [hx("#f09c38"), hx("#ffe47a")]

    # Mossy stone circular tower base (y=24..28)
    for y in range(24, 29):
        hw = 6.2 + (y - 24) * 0.25
        for dx in range(-7, 8):
            if abs(dx) <= hw:
                col = stone[0] if (y == 28 or (dx + y) % 5 == 0) else (stone[3] if dx < -2 else (stone[1] if dx > 3 else stone[2]))
                c.px(16 + dx, y, col)
    c.px(11, 26, hx("#4e8742"))
    c.px(21, 27, hx("#3a6935"))

    # Tapered warm timber/shingle octagonal windmill tower (y=12..24)
    for y in range(12, 25):
        t = (y - 12) / 12.0
        hw = 3.8 + t * 2.4
        for dx in range(-6, 7):
            if abs(dx) <= hw:
                seam = (y % 3 == 0)
                if dx <= -hw + 1.5:
                    col = wood[4] if not seam else wood[2]
                elif dx < 1:
                    col = wood[3] if not seam else wood[1]
                elif dx < hw - 1.5:
                    col = wood[2] if not seam else wood[0]
                else:
                    col = wood[1] if not seam else wood[0]
                c.px(16 + dx, y, col)
    # Cute tiny arched dark fairy door & warm glowing tiny window
    c.rect(14, 22, 4, 6, wood[0])
    c.hline(15, 16, 21, wood[0])
    c.px(16, 25, hx("#ffd466"))
    c.rect(15, 17, 2, 2, glow[1])
    c.px(16, 18, glow[0])

    # Steep terracotta dome roof cap (y=7..12)
    c.poly([(11, 12), (16, 6), (21, 12)], roof[2])
    c.line(11, 12, 16, 6, roof[3])
    c.line(21, 12, 16, 6, roof[0])
    c.hline(11, 21, 12, roof[0])

    # 4 crisp angled wooden-framed PALE-CREAM CLOTH SAILS forming a bright bold X! (hub = 16, 13)
    hx_w, hy_w = 16, 13
    for sdx, sdy in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
        px_d, py_d = sdy, -sdx  # perpendicular blade width vector
        # Solid bright warm-cream linen cloth blade polygon (1px+ safe margin inside 32x32 frame!)
        p0 = (hx_w + sdx * 3, hy_w + sdy * 3)
        p1 = (hx_w + sdx * 8, hy_w + sdy * 8)
        p2 = (hx_w + sdx * 8 + px_d * 3, hy_w + sdy * 8 + py_d * 3)
        p3 = (hx_w + sdx * 3 + px_d * 2, hy_w + sdy * 3 + py_d * 2)
        c.poly([p0, p1, p2, p3], cloth[2] if sdy < 0 else cloth[1])
        # Soft sunlit linen highlight & subtle tan cross-batten stitches
        c.line(p0[0] + px_d, p0[1] + py_d, p1[0] + px_d, p1[1] + py_d, cloth[2])
        c.line(p3[0], p3[1], p2[0], p2[1], cloth[0])
        for step in (5, 7):
            c.line(
                hx_w + sdx * step, hy_w + sdy * step,
                hx_w + sdx * step + px_d * 2, hy_w + sdy * step + py_d * 2,
                cloth[0],
            )
        # Main wooden spar arm along leading edge of each sail
        c.line(hx_w + sdx, hy_w + sdy, hx_w + sdx * 9, hy_w + sdy * 9, wood[2] if sdx > 0 else wood[3])
    # Center brass-wood rotor hub
    c.rect(hx_w - 1, hy_w - 1, 3, 3, wood[0])
    c.px(hx_w, hy_w, hx("#ffd466"))

    c.outline(INK)
    c.shift_to_ground(29)
    return c


def build_decor_sheet_2() -> PixelCanvas:
    sheet = PixelCanvas(256, 64)
    row0 = [
        dec_0_birdbath, dec_1_hammock, dec_2_tea_table, dec_3_frog_statue,
        dec_4_barrel_planter, dec_5_wind_chime, dec_6_catnip_patch, dec_7_yarn_basket,
    ]
    row1 = [
        dec_8_sun_umbrella, dec_9_koi_banner, dec_10_stepping_lamp, dec_11_swing_bench,
        dec_12_fish_dryer, dec_13_picnic_blanket, dec_14_toy_mouse_track, dec_15_mini_windmill,
    ]
    for col, fn in enumerate(row0):
        sheet.blit(fn(), col * 32, 0)
    for col, fn in enumerate(row1):
        sheet.blit(fn(), col * 32, 32)
    return sheet


# ==============================================================================
# 4. CRITTERS EXTRA — 64 x 32 (4 cols x 2 anim rows of 16x16, facing RIGHT)
# ==============================================================================

def draw_duckling(frame_b: bool) -> PixelCanvas:
    """Col 0 (frames 0, 4): Yellow Baby Duckling paddling w/ orange bill & wing flutter."""
    c = PixelCanvas(16, 16)
    yel = [hx("#bf7812"), hx("#eba91e"), hx("#ffdc40"), hx("#fff7a8")]
    bill = [hx("#bf4317"), hx("#f07624"), hx("#ffaa4a")]
    water = [hx("#54c4cc"), hx("#bff5f2")]
    by = 1 if frame_b else 0

    # Plump fluffy yellow paddling body (x=3..11, y=7..12)
    c.ellipse(6.8, 9.8 + by * 0.5, 3.8, 2.6, yel[1])
    c.ellipse(6.4, 9.2 + by * 0.5, 3.0, 2.0, yel[2])
    # Cute upturned fluffy baby tail tuft on left
    c.px(2, 8 + by, yel[2])
    c.px(3, 8 + by, yel[3])
    c.px(3, 9 + by, yel[1])
    # Round head + fuzzy top puff! (x=8..12, y=3..8)
    c.ellipse(9.8, 5.8 + by, 2.5, 2.3, yel[2])
    c.px(9, 4 + by, yel[3])
    c.px(10, 4 + by, yel[3])
    c.px(9, 3 + by, yel[3])  # adorable single feather sprout!
    # Big sparkling dark eye & tiny rosy pink cheek!
    c.px(10, 5 + by, INK)
    c.px(9, 6 + by, hx("#ff99a8"))
    # Bright cute orange duck bill facing RIGHT!
    c.rect(12, 6 + by, 2, 2, bill[1])
    c.px(12, 6 + by, bill[2])
    c.px(13, 7 + by, bill[0])
    # Wing: frame A tucked snugly, frame B fluttered happily UP!
    if frame_b:
        c.hline(5, 7, 8, yel[3])
        c.hline(5, 8, 9, yel[2])
        c.px(6, 7, yel[3])
        c.px(7, 10, yel[0])
    else:
        c.hline(5, 7, 9, yel[3])
        c.hline(5, 8, 10, yel[0])

    c.outline(INK)
    # Tiny crisp un-outlined aqua water ripple dots matching existing duck in critters_sheet.png!
    rip_xs = [2, 5, 9, 12] if not frame_b else [3, 7, 11]
    for rx in rip_xs:
        c.px(rx, 13, water[1] if rx % 2 == 0 else water[0])
        if frame_b and rx == 7:
            c.px(rx + 1, 13, water[1])
    return c


def draw_crab(frame_b: bool) -> PixelCanvas:
    """Col 1 (frames 1, 5): Shoreline Coral Crab scuttling legs & waving tiny snappy claws."""
    c = PixelCanvas(16, 16)
    coral = [hx("#781c22"), hx("#bd332d"), hx("#f05e3e"), hx("#ff966b"), hx("#ffd0b0")]
    lift = -1 if frame_b else 0

    # Plump rounded coral crab shell (x=4..11, y=7..11)
    c.ellipse(7.5, 9.2 + lift, 3.8, 2.5, coral[2])
    c.ellipse(7.0, 8.5 + lift, 2.5, 1.5, coral[3])
    c.px(6, 8 + lift, coral[4])
    c.hline(5, 10, 11 + lift, coral[1])
    # Cute stalked bright sparkling eyes (white sclera + dark pupil so eyes pop inside outline!)
    c.rect(5, 5 + lift, 2, 2, hx("#ffffff"))
    c.px(6, 6 + lift, INK)
    c.rect(9, 5 + lift, 2, 2, hx("#ffffff"))
    c.px(9, 6 + lift, INK)
    c.hline(7, 8, 9 + lift, coral[0])

    # Two cute waving snappy coral claws!
    if frame_b:
        # Waved high UP & snapped open!
        c.px(3, 7, coral[1])
        c.rect(2, 4, 2, 2, coral[2])
        c.px(2, 3, coral[3])
        c.px(4, 3, coral[3])
        c.px(12, 7, coral[1])
        c.rect(12, 4, 2, 2, coral[2])
        c.px(11, 3, coral[3])
        c.px(13, 3, coral[3])
    else:
        # Lowered cozy guard stance!
        c.px(3, 8, coral[1])
        c.rect(2, 6, 2, 2, coral[2])
        c.px(2, 5, coral[3])
        c.px(12, 8, coral[1])
        c.rect(12, 6, 2, 2, coral[2])
        c.px(13, 5, coral[3])

    # 3 tiny scuttling legs on each side (alternating stance A/B!)
    if not frame_b:
        for lx, ly in [(3, 11), (4, 12), (6, 12), (9, 12), (11, 12), (12, 11)]:
            c.px(lx, ly, coral[0])
    else:
        for lx, ly in [(2, 10), (4, 12), (5, 11), (10, 11), (11, 12), (13, 10)]:
            c.px(lx, ly, coral[0])

    c.outline(INK)
    return c


def draw_squirrel(frame_b: bool) -> PixelCanvas:
    """Col 2 (frames 2, 6): Red Woodland Squirrel w/ bushy curled tail, cream belly & hop anim."""
    c = PixelCanvas(16, 16)
    fur = [hx("#662516"), hx("#a63f1e"), hx("#db652a"), hx("#f59947"), hx("#ffc978")]
    cream = [hx("#d9c29e"), hx("#faebd0")]
    hy = -1 if frame_b else 0

    # BIG signature plush curled bushy tail sweeping behind! (x=2..6, y=3..11)
    t_off = -1 if frame_b else 0
    c.ellipse(4.2, 8.2 + t_off, 2.2, 3.0, fur[1])
    c.ellipse(3.6, 6.2 + t_off, 2.3, 2.5, fur[2])
    c.ellipse(4.4, 4.4 + t_off, 1.8, 1.6, fur[3])
    c.px(4, 3 + t_off, fur[4])
    c.px(3, 5 + t_off, fur[3])

    # Plump woodland squirrel body & warm cream belly
    c.ellipse(8.2, 9.8 + hy, 2.7, 2.5, fur[2])
    c.ellipse(9.2, 10.2 + hy, 1.5, 1.8, cream[1])
    c.px(7, 10 + hy, fur[1])
    # Cute head facing RIGHT w/ perky pointed ears!
    c.ellipse(10.4, 6.2 + hy, 2.4, 2.1, fur[2])
    c.px(10, 5 + hy, fur[3])
    c.px(9, 4 + hy, fur[3])
    c.px(9, 3 + hy, fur[2])    # back perky ear
    c.px(11, 3 + hy, fur[3])   # front perky ear
    c.px(11, 6 + hy, INK)      # shiny dark eye
    c.px(13, 6 + hy, fur[0])   # tiny button nose
    c.px(12, 7 + hy, cream[1]) # cute muzzle puff

    # Little paws & hopping legs
    if frame_b:
        c.px(11, 9, fur[3])    # front paws stretched forward in hop!
        c.px(12, 9, fur[2])
        c.px(6, 12, fur[0])    # hind legs kicking back!
        c.px(7, 12, fur[1])
        c.px(10, 12, fur[1])
    else:
        c.px(11, 9, fur[2])    # cozy tucked paws
        c.hline(7, 10, 12, fur[0])
        c.px(10, 12, fur[1])

    c.outline(INK)
    return c


def draw_bumblebee(frame_b: bool) -> PixelCanvas:
    """Col 3 (frames 3, 7): Golden Bumblebee w/ fuzzy stripes & zippy wing flutter."""
    c = PixelCanvas(16, 16)
    yel = [hx("#c47c12"), hx("#f5ba25"), hx("#ffe04a"), hx("#fff7ad")]
    dark = hx("#2b2130")
    wing = [hx("#9ed9eb"), hx("#dcf7ff"), hx("#ffffff")]
    by = 1 if frame_b else 0

    # Shimmering tiny wings (frame A high UP behind body; frame B drawn low/down over side after body!)
    if not frame_b:
        c.ellipse(6.4, 4.2, 2.0, 2.3, wing[1])
        c.px(6, 3, wing[2])
        c.ellipse(9.0, 4.6, 1.6, 1.9, wing[0])
        c.px(8, 4, wing[2])

    # Plump fuzzy golden-yellow & charcoal striped bumblebee body (x=4..12, y=6..11)
    for y in range(6 + by, 12 + by):
        for x in range(4, 13):
            dx = (x - 8.0) / 4.2
            dy = (y - (8.5 + by)) / 2.7
            if dx * dx + dy * dy <= 1.0:
                if x in (5, 8):
                    col = dark  # signature velvet bee stripes!
                elif y == 6 + by:
                    col = yel[3]
                elif y <= 8 + by:
                    col = yel[2]
                elif y == 9 + by:
                    col = yel[1]
                else:
                    col = yel[0]
                c.px(x, y, col)
    # Frame B: crisp shimmering pale icy-white wing swept downward-back over body flank for snappy buzz!
    if frame_b:
        c.poly([(7, 8), (9, 8), (6, 12), (4, 11)], wing[1])
        c.line(7, 8, 5, 11, wing[2])
        c.px(6, 12, wing[0])
        c.px(9, 7, wing[0])  # peek of far wing behind shoulder!
    # Cute tiny eye, rosy cheek & tiny back stinger!
    c.px(11, 8 + by, INK)
    c.px(10, 9 + by, hx("#ff9ca6"))
    c.px(3, 9 + by, dark)
    # Tiny cute perky antennae pointing upper-right
    c.px(11, 5 + by, dark)
    c.px(12, 4 + by, dark)
    c.px(13, 6 + by, dark)

    c.outline(INK)
    return c


def build_critters_extra() -> PixelCanvas:
    sheet = PixelCanvas(64, 32)
    makers = [draw_duckling, draw_crab, draw_squirrel, draw_bumblebee]
    for col, fn in enumerate(makers):
        sheet.blit(fn(False), col * 16, 0)
        sheet.blit(fn(True), col * 16, 16)
    return sheet


# ==============================================================================
# PREVIEW SHEET (3x/4x crisp integer zoom on olive meadow #5b6e2f + dark checker)
# ==============================================================================

def make_checker(w: int, h: int, cell: int = 12) -> Image.Image:
    im = Image.new("RGBA", (w, h), (42, 36, 50, 255))
    d = ImageDraw.Draw(im)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            if ((x // cell) + (y // cell)) % 2 == 0:
                d.rectangle([x, y, x + cell - 1, y + cell - 1], fill=(56, 48, 66, 255))
    return im


def make_meadow(w: int, h: int, ground_ys: Sequence[int] = ()) -> Image.Image:
    """Cozy olive meadow swatch (#5b6e2f) w/ subtle grass blades & grounding guide tick."""
    im = Image.new("RGBA", (w, h), (91, 110, 47, 255))
    d = ImageDraw.Draw(im)
    rng = random.Random(13)
    for _ in range((w * h) // 260):
        gx = rng.randint(0, w - 4)
        gy = rng.randint(0, h - 4)
        col = (77, 94, 40, 255) if rng.random() < 0.5 else (106, 126, 54, 255)
        d.rectangle([gx, gy, gx + 2, gy + 2], fill=col)
    for gy in ground_ys:
        d.line([(0, gy), (w - 1, gy)], fill=(122, 145, 62, 255), width=1)
    return im


def build_preview(loaded: dict[str, Image.Image]) -> Path:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    pad = 16
    w_total = 1600
    # Compute neat vertical sections
    sec_trees_h = 64 * 3 + 46
    sec_struct_h = 64 * 3 + 46
    sec_decor_h = 64 * 3 + 72
    sec_crit_h = 32 * 4 + 66
    h_total = pad + sec_trees_h + sec_struct_h + sec_decor_h + sec_crit_h + pad * 2

    canvas = Image.new("RGB", (w_total, h_total), (24, 19, 28))
    draw = ImageDraw.Draw(canvas)
    y = pad

    # Helper to paste a scaled sheet twice side-by-side: olive meadow (left) + dark checker (right)
    # Multi-row sheets add a clean 16px label strip between rows so row-0 bottom grounding is 100% unobstructed!
    def paste_pair(title: str, im: Image.Image, sc: int, labels: Sequence[str], cols: int, rows: int, ground_y: int | None) -> int:
        draw.text((pad, y), title, fill=(255, 232, 184))
        fh = im.height // rows
        cw = (im.width // cols) * sc
        rh = fh * sc
        sw = im.width * sc
        row_gap = 18 if rows > 1 else 0
        sy = y + 18
        cx0 = pad + sw + 24

        for r in range(rows):
            ry = sy + r * (rh + row_gap)
            row_crop = im.crop((0, r * fh, im.width, (r + 1) * fh)).resize((sw, rh), Image.Resampling.NEAREST)
            g_ys = [ground_y * sc] if ground_y is not None else []
            meadow = make_meadow(sw, rh, g_ys)
            meadow.alpha_composite(row_crop)
            canvas.paste(meadow.convert("RGB"), (pad, ry))
            draw.rectangle([pad - 1, ry - 1, pad + sw, ry + rh], outline=(126, 148, 72))

            chk = make_checker(sw, rh, cell=max(8, sc * 4))
            chk.alpha_composite(row_crop)
            canvas.paste(chk.convert("RGB"), (cx0, ry))
            draw.rectangle([cx0 - 1, ry - 1, cx0 + sw, ry + rh], outline=(108, 94, 126))

            for c_i in range(cols):
                idx = r * cols + c_i
                if idx < len(labels):
                    draw.text((pad + c_i * cw + 4, ry + rh + 3), labels[idx], fill=(238, 228, 212))

        return sy + rows * rh + (rows - 1) * row_gap + 24

    tree_names = ["0:Pine", "1:Birch", "2:Willow", "3:Sakura", "4:Maple"]
    y = paste_pair(
        "1. trees_sheet.png (240x64, 5x 48x64 @ 3x) - Left: Olive Meadow #5b6e2f (y=60 guide) | Right: Dark Checker",
        loaded["trees_sheet.png"], 3, tree_names, 5, 1, 60,
    )

    struct_names = ["0:Cat Cottage (Day)", "1:Cat Cottage (Lit)", "2:Pond Bridge", "3:Flower Archway"]
    y = paste_pair(
        "2. structures_sheet.png (256x64, 4x 64x64 @ 3x) - Left: Olive Meadow #5b6e2f (y=60 guide) | Right: Dark Checker",
        loaded["structures_sheet.png"], 3, struct_names, 4, 1, 60,
    )

    decor_names = [
        "0:birdbath", "1:hammock", "2:tea_table", "3:frog_stat",
        "4:barrel", "5:windchime", "6:catnip", "7:yarn",
        "8:umbrella", "9:koi_flag", "10:lamp", "11:swing",
        "12:fish_dry", "13:picnic", "14:mousetrk", "15:windmill",
    ]
    y = paste_pair(
        "3. decor_sheet_2.png (256x64, 8x2 = 16x 32x32 @ 3x) - Left: Olive Meadow #5b6e2f (y=29 guide) | Right: Dark Checker",
        loaded["decor_sheet_2.png"], 3, decor_names, 8, 2, 29,
    )

    crit_names = ["0:Duck A", "1:Crab A", "2:Squirrel A", "3:Bee A", "4:Duck B", "5:Crab B", "6:Squirrel B", "7:Bee B"]
    paste_pair(
        "4. critters_extra.png (64x32, 4x2 = 8x 16x16 @ 4x) - Left: Olive Meadow #5b6e2f | Right: Dark Checker",
        loaded["critters_extra.png"], 4, crit_names, 4, 2, None,
    )

    out_path = ARTIFACTS_DIR / "sprint13_preview.png"
    canvas.save(out_path, format="PNG", optimize=True)
    return out_path


# ==============================================================================
# STRICT VERIFICATION & CLI
# ==============================================================================

EXPECTED: dict[str, tuple[Path, tuple[int, int], tuple[int, int], int | None]] = {
    "trees_sheet.png": (SPRITES_DIR / "trees_sheet.png", (240, 64), (48, 64), 60),
    "structures_sheet.png": (SPRITES_DIR / "structures_sheet.png", (256, 64), (64, 64), 60),
    "decor_sheet_2.png": (SPRITES_DIR / "decor_sheet_2.png", (256, 64), (32, 32), 29),
    "critters_extra.png": (SPRITES_DIR / "critters_extra.png", (64, 32), (16, 16), None),
}


def verify_all() -> dict[str, Image.Image]:
    loaded: dict[str, Image.Image] = {}
    for name, (path, (ew, eh), (fw, fh), ground_y) in EXPECTED.items():
        assert path.exists(), f"Missing {path}"
        im = Image.open(path)
        assert im.mode == "RGBA", f"{name}: expected RGBA, got {im.mode}"
        assert im.size == (ew, eh), f"{name}: expected {(ew, eh)}, got {im.size}"
        arr = np.array(im)
        uniq = sorted(int(v) for v in np.unique(arr[:, :, 3]))
        assert set(uniq).issubset({0, 255}), f"{name}: non-binary alpha {uniq}"
        cols, rows = ew // fw, eh // fh
        max_ys: list[int] = []
        for r in range(rows):
            for c_i in range(cols):
                sub = arr[r * fh:(r + 1) * fh, c_i * fw:(c_i + 1) * fw, 3]
                ys, xs = np.where(sub == 255)
                assert len(ys) > 0, f"{name}: empty frame ({c_i},{r})"
                max_ys.append(int(ys.max()))
                if ground_y is not None:
                    assert int(ys.max()) == ground_y, (
                        f"{name} frame {r * cols + c_i}: max_y={ys.max()}, expected {ground_y}"
                    )
        # Verify cottage day vs lit exterior alpha silhouette is 100% pixel-identical!
        if name == "structures_sheet.png":
            a0 = arr[:, 0:64, 3]
            a1 = arr[:, 64:128, 3]
            assert np.array_equal(a0, a1), "Cat Cottage day vs lit silhouettes differ!"
        print(
            f"OK  {name:22s} {ew:3d}x{eh:2d}  ({cols}x{rows} of {fw}x{fh})  "
            f"alpha={uniq}  bytes={os.path.getsize(path):6d}  max_y={set(max_ys)}"
        )
        loaded[name] = im
    return loaded


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Sprint 13 Garden Asset Pack (4 pixel sheets).")
    parser.add_argument("--preview", action="store_true", help="Also build artifacts/sprint13_preview.png")
    args = parser.parse_args()

    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    builders = {
        "trees_sheet.png": build_trees_sheet,
        "structures_sheet.png": build_structures_sheet,
        "decor_sheet_2.png": build_decor_sheet_2,
        "critters_extra.png": build_critters_extra,
    }
    for name, fn in builders.items():
        path = EXPECTED[name][0]
        fn().to_image().save(path, format="PNG", optimize=True)

    loaded = verify_all()
    print("\nAll 4 Sprint 13 garden sprite sheets verified cleanly!")

    if args.preview:
        prev = build_preview(loaded)
        print(f"Preview written -> {prev} ({os.path.getsize(prev)} bytes)")


if __name__ == "__main__":
    main()
