#!/usr/bin/env python3
"""
Deterministic 16-bit Crystal Cavern Expedition & Relic Mining Asset Pack Generator
(Sprint 21 / GOAL-20) for Kitty Garden: Whiskers & Waves.

Generates:
  1. public/assets/bg/bg_cavern_far.png      -- 480 x 270 RGBA (opaque, seamless mod 480)
  2. public/assets/bg/bg_cavern_mid.png      -- 480 x 270 RGBA (strict binary alpha {0,255}, seamless mod 480)
  3. public/assets/bg/bg_cavern_ground.png   -- 480 x 64  RGBA (strict binary alpha {0,255}, seamless mod 480)
  4. public/assets/sprites/cavern_sheet.png  -- 256 x 96  RGBA (8x3 grid of 32x32 cells, strict binary alpha {0,255})
  5. artifacts/cavern_pack_preview.png       -- composite scene + wrap-seam check + 3x labeled sheet preview

Strict technical guarantees:
  - Deterministic seeded RNG (re-running yields byte-for-byte identical pixel arrays)
  - Exact dimensions & RGBA format
  - Strict binary alpha {0, 255} ONLY (zero semi-transparent pixels)
  - Transparent pixels zeroed to (0, 0, 0, 0)
  - Signature crisp 1px dark outline in #1c1420 (INK)
  - Seamless horizontal mod-480 wrapping across all 3 parallax layers (incl. Bayer 4x4 dithers)
  - Mid-ground keeps y=115..208 wide open and airy (>= 70% transparent) for crystal-clear sprite reading
  - Every 32x32 cell in cavern_sheet.png has ZERO opaque pixels touching edges x=0, x=31, y=0, y=31
  - Row 0 floor props (frames 0..7) grounded with lowest opaque #1c1420 outline row strictly at y=29
  - Row 1..2 pickaxes & relic icons (frames 8..23) balanced and centered inside 32x32

Exact 24-frame cavern_sheet.png layout (index = row * 8 + col):
  Row 0 (0..7, floor props, grounded y=29):
    0 quartz_vein, 1 jade_vein, 2 amethyst_vein, 3 stargold_vein,
    4 lucky_geode, 5 crystal_spring, 6 sleepy_mole, 7 cave_frog
  Row 1 (8..15, pickaxes & relics, centered):
    8 pick_copper, 9 pick_jade, 10 pick_amethyst, 11 pick_starlight,
    12 relic_sardine_fossil, 13 relic_brass_compass, 14 relic_jade_seal, 15 relic_singing_quartz
  Row 2 (16..23, relics, centered):
    16 relic_amber_paw, 17 relic_star_bell, 18 relic_mole_teacup, 19 relic_coral_crown,
    20 relic_lantern_core, 21 relic_moon_mirror, 22 relic_moss_idol, 23 relic_golden_yarn

Usage:
  py tools/generate_cavern_pack.py              # generate, strictly verify & write preview
  py tools/generate_cavern_pack.py --no-preview # generate & verify without writing preview
"""

from __future__ import annotations

import argparse
import math
import random
from pathlib import Path
from typing import Callable, Sequence

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BG_DIR = ROOT / "public" / "assets" / "bg"
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ARTIFACTS_DIR = ROOT / "artifacts"

SEED = 202621
BG_W = 480
BG_H = 270
GROUND_H = 64

CELL = 32
COLS = 8
ROWS = 3
SHEET_W = CELL * COLS  # 256
SHEET_H = CELL * ROWS  # 96
GROUND_Y = 29          # Row 0 grounded bottom #1c1420 outline row

RGBA = tuple[int, int, int, int]
TRANSPARENT: RGBA = (0, 0, 0, 0)
INK: RGBA = (28, 20, 32, 255)         # #1c1420 signature Kitty Garden outline
INK_WARM: RGBA = (46, 31, 46, 255)    # interior crease dark plum
INK_FAR: RGBA = (17, 13, 29, 255)     # deep atmospheric outline for far vault

BAYER_4X4 = (
    (0, 8, 2, 10),
    (12, 4, 14, 6),
    (3, 11, 1, 9),
    (15, 7, 13, 5),
)


def hx(code: str, a: int = 255) -> RGBA:
    s = code.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def bayer_t(x: int, y: int) -> float:
    return (BAYER_4X4[y & 3][x & 3] + 0.5) / 16.0


def bayer_pick(x: int, y: int, t: float, c0: RGBA, c1: RGBA) -> RGBA:
    return c1 if t > bayer_t(x, y) else c0


def bayer_ramp(x: int, y: int, t: float, ramp: Sequence[RGBA]) -> RGBA:
    n = len(ramp) - 1
    if n <= 0:
        return ramp[0]
    t = max(0.0, min(0.9999, t))
    sc = t * n
    i = int(sc)
    return bayer_pick(x, y, sc - i, ramp[i], ramp[min(n, i + 1)])


def ih(x: int, y: int, seed: int = SEED) -> float:
    """Deterministic integer hash in [0, 1)."""
    v = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    v = ((v ^ (v >> 13)) * 1274126177) & 0xFFFFFFFF
    v ^= v >> 16
    return v / 4294967296.0


def wrap_noise1(x: int, period: int, freq: int, seed: int = SEED) -> float:
    """Smooth periodic 1D value noise over [0, period) with integer freq cycles."""
    u = ((x % period) / period) * freq
    i0 = int(math.floor(u)) % freq
    i1 = (i0 + 1) % freq
    f = u - math.floor(u)
    f = f * f * (3.0 - 2.0 * f)
    return ih(i0, 0, seed) * (1.0 - f) + ih(i1, 0, seed) * f


def wrap_noise2(x: int, y: int, period_x: int, cell_x: int, cell_y: int, seed: int = SEED) -> float:
    """Smooth 2D value noise seamlessly periodic along x with period_x (divisible by cell_x)."""
    nx = period_x // cell_x
    ux = (x % period_x) / cell_x
    uy = y / cell_y
    ix0 = int(math.floor(ux)) % nx
    ix1 = (ix0 + 1) % nx
    iy0 = int(math.floor(uy))
    iy1 = iy0 + 1
    fx = ux - math.floor(ux)
    fy = uy - math.floor(uy)
    fx = fx * fx * (3.0 - 2.0 * fx)
    fy = fy * fy * (3.0 - 2.0 * fy)
    v00 = ih(ix0, iy0, seed)
    v10 = ih(ix1, iy0, seed)
    v01 = ih(ix0, iy1, seed)
    v11 = ih(ix1, iy1, seed)
    return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy


# ==============================================================================
# COHESIVE KITTY GARDEN CRYSTAL CAVERN PALETTE RAMPS (hue-shifted 5-6 tones)
# ==============================================================================

# Far cavern vaulted slate-indigo & misty plum ramps
FAR_SKY = [
    hx("#0f0c1d"), hx("#151228"), hx("#1c1836"), hx("#251f45"),
    hx("#2f2754"), hx("#3a3061"), hx("#45386b"),
]
FAR_ROCK = [
    hx("#131021"), hx("#181529"), hx("#201c36"), hx("#25223d"),
    hx("#2e2a4c"), hx("#343054"), hx("#433e69"), hx("#565282"),
]
FAR_RIM_TEAL = [hx("#274159"), hx("#356178"), hx("#4d8a9e"), hx("#76bdd0")]
FAR_RIM_AMETHYST = [hx("#3d2a5e"), hx("#583c82"), hx("#7c57ad"), hx("#a682d4")]
FAR_MIST = [hx("#282147"), hx("#332a57"), hx("#42366e"), hx("#3a4d70")]

# Mid cavern & ground slate-purple rock ramps
MID_ROCK = [
    hx("#1b1729"), hx("#262138"), hx("#342e4d"), hx("#463f66"),
    hx("#5c5480"), hx("#756d9c"), hx("#918ab8"),
]
SLATE = [
    hx("#242033"), hx("#35304a"), hx("#4b4566"), hx("#676185"),
    hx("#8984a6"), hx("#b0acc9"),
]
OBSIDIAN = [
    hx("#161421"), hx("#211f33"), hx("#2f2e47"), hx("#434463"),
    hx("#616587"), hx("#8c94b5"),
]
STONE_WARM = [
    hx("#36313d"), hx("#4f4957"), hx("#6e6875"), hx("#918d96"),
    hx("#b5b3b8"), hx("#d7d6d9"),
]

# Warm mine-shaft wood & cozy oak/walnut ramps (matching Kitty Garden cottages)
OAK = [
    hx("#2e1a16"), hx("#4d2c20"), hx("#78482f"), hx("#a86c43"),
    hx("#d49862"), hx("#edc08b"),
]
WALNUT = [
    hx("#241414"), hx("#3d221c"), hx("#5e3628"), hx("#855039"),
    hx("#ad7252"), hx("#d49e79"),
]

# Crystal & mineral ramps
QUARTZ = [
    hx("#2f4366"), hx("#4f71a1"), hx("#7ca8d9"), hx("#b0d8f7"),
    hx("#e0f3ff"), hx("#ffffff"),
]
JADE = [
    hx("#0d3b32"), hx("#16634d"), hx("#249969"), hx("#42cf84"),
    hx("#8af2a6"), hx("#dcffde"),
]
TEAL = [
    hx("#0d3845"), hx("#16606e"), hx("#24949c"), hx("#45cfc9"),
    hx("#94f2e6"), hx("#e3fffa"),
]
AMETHYST = [
    hx("#291247"), hx("#4a207a"), hx("#7836b8"), hx("#ad5ee6"),
    hx("#dc9eff"), hx("#fae8ff"),
]
GOLD = [
    hx("#5c2e0a"), hx("#965112"), hx("#cf841d"), hx("#f2b632"),
    hx("#ffd54a"), hx("#fff2a6"), hx("#ffffff"),
]
AMBER = [
    hx("#5c2208"), hx("#963d0c"), hx("#cf6612"), hx("#f59b1d"),
    hx("#ffc947"), hx("#fff0a8"), hx("#ffffff"),
]
COPPER = [
    hx("#4a1b14"), hx("#823222"), hx("#b85235"), hx("#e38256"),
    hx("#fab387"), hx("#ffe2c7"),
]
SILVER = [
    hx("#30384d"), hx("#4f5b78"), hx("#7888a8"), hx("#a9b9d6"),
    hx("#d9e5f7"), hx("#ffffff"),
]
STEEL = [
    hx("#222536"), hx("#393e54"), hx("#58607d"), hx("#828ca8"),
    hx("#b4bfd6"), hx("#e3ebf7"),
]
MOSS = [
    hx("#13261f"), hx("#1e4532"), hx("#2f6e47"), hx("#4c9e5a"),
    hx("#7fd175"), hx("#baf09c"),
]

# Critter, ceramic, textile & special relic ramps
MOLE_FUR = [
    hx("#36201a"), hx("#543428"), hx("#7a4f3b"), hx("#a17056"),
    hx("#c79679"), hx("#e6be9e"),
]
DIRT = [
    hx("#21151a"), hx("#382326"), hx("#573834"), hx("#7a5144"),
    hx("#9e705c"),
]
PINK = [
    hx("#6e2239"), hx("#a83856"), hx("#de5f7e"), hx("#fa9bb0"),
    hx("#ffd4de"),
]
CRIMSON = [
    hx("#4f121e"), hx("#8a1e2e"), hx("#c4333f"), hx("#ed5c5c"),
    hx("#ffa394"),
]
LIMESTONE = [
    hx("#4d3c2b"), hx("#785f44"), hx("#a68864"), hx("#cfb28a"),
    hx("#ebd6b2"), hx("#faf0d9"),
]
BONE = [
    hx("#5e4d3a"), hx("#8c775c"), hx("#bda788"), hx("#e3d2b6"),
    hx("#faf2e1"),
]
CREAM = [
    hx("#6e5e50"), hx("#9c8a78"), hx("#c9b8a3"), hx("#ebe0ce"),
    hx("#fcf7ed"), hx("#ffffff"),
]
COBALT = [
    hx("#152c59"), hx("#23498c"), hx("#3a72bf"), hx("#68a3e6"),
    hx("#b3daff"),
]
CORAL = [
    hx("#5e172c"), hx("#9c2b48"), hx("#d64d6d"), hx("#f78399"),
    hx("#ffc2cd"), hx("#fff0f3"),
]
PEARL = [
    hx("#7d788c"), hx("#aba8ba"), hx("#d5d4e3"), hx("#f2f2fa"),
    hx("#ffffff"),
]
LANTERN_GLOW = [
    hx("#b56c1f"), hx("#db8f27"), hx("#f5b836"), hx("#ffd54a"),
    hx("#fff099"), hx("#fffde0"),
]


# ==============================================================================
# PIXEL CANVAS CLASSES (Strict Binary Alpha {0, 255})
# ==============================================================================

class PixelCanvas:
    """Crisp integer-grid RGBA canvas supporting optional horizontal wrap (mod w)."""

    def __init__(self, w: int, h: int, wrap_x: bool = False, fill: RGBA = TRANSPARENT) -> None:
        self.w = w
        self.h = h
        self.wrap_x = wrap_x
        self.arr = np.zeros((h, w, 4), dtype=np.uint8)
        if fill[3] > 0:
            self.arr[:, :] = fill

    def _rx(self, x: int) -> int | None:
        if self.wrap_x:
            return x % self.w
        return x if 0 <= x < self.w else None

    def px(self, x: int, y: int, c: RGBA) -> None:
        if 0 <= y < self.h:
            rx = self._rx(x)
            if rx is not None:
                self.arr[y, rx] = c

    def get(self, x: int, y: int) -> RGBA:
        if 0 <= y < self.h:
            rx = self._rx(x)
            if rx is not None:
                r, g, b, a = self.arr[y, rx]
                return (int(r), int(g), int(b), int(a))
        return TRANSPARENT

    def is_opaque(self, x: int, y: int) -> bool:
        if 0 <= y < self.h:
            rx = self._rx(x)
            if rx is not None:
                return bool(self.arr[y, rx, 3] > 127)
        return False

    def px_if_empty(self, x: int, y: int, c: RGBA) -> None:
        if 0 <= y < self.h:
            rx = self._rx(x)
            if rx is not None and self.arr[y, rx, 3] == 0:
                self.arr[y, rx] = c

    def px_if_filled(self, x: int, y: int, c: RGBA) -> None:
        if 0 <= y < self.h:
            rx = self._rx(x)
            if rx is not None and self.arr[y, rx, 3] > 127:
                self.arr[y, rx] = c

    def erase(self, x: int, y: int) -> None:
        self.px(x, y, TRANSPARENT)

    def hline(self, x0: int, x1: int, y: int, c: RGBA) -> None:
        if y < 0 or y >= self.h:
            return
        if x1 < x0:
            x0, x1 = x1, x0
        for x in range(x0, x1 + 1):
            self.px(x, y, c)

    def vline(self, x: int, y0: int, y1: int, c: RGBA) -> None:
        if y1 < y0:
            y0, y1 = y1, y0
        for y in range(max(0, y0), min(self.h - 1, y1) + 1):
            self.px(x, y, c)

    def rect(self, x: int, y: int, w: int, h: int, c: RGBA) -> None:
        for yy in range(max(0, y), min(self.h, y + h)):
            for xx in range(x, x + w):
                self.px(xx, yy, c)

    def line(self, x0: int, y0: int, x1: int, y1: int, c: RGBA, thickness: int = 1) -> None:
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        x, y = x0, y0
        while True:
            if thickness == 1:
                self.px(x, y, c)
            else:
                r0 = -(thickness // 2)
                r1 = r0 + thickness
                for oy in range(r0, r1):
                    for ox in range(r0, r1):
                        if ox * ox + oy * oy <= (thickness * 0.6) ** 2 + 0.15:
                            self.px(x + ox, y + oy, c)
            if x == x1 and y == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x += sx
            if e2 <= dx:
                err += dx
                y += sy

    def poly(
        self,
        pts: Sequence[tuple[float, float]],
        color_fn: RGBA | Callable[[int, int], RGBA],
    ) -> None:
        """Scanline-fill a polygon using crisp integer pixel centers."""
        if len(pts) < 3:
            return
        ys = [p[1] for p in pts]
        y0 = max(0, int(math.floor(min(ys))))
        y1 = min(self.h - 1, int(math.ceil(max(ys))))
        n = len(pts)
        is_fn = callable(color_fn)
        for y in range(y0, y1 + 1):
            cy = y + 0.5
            xs: list[float] = []
            for i in range(n):
                ax, ay = pts[i]
                bx, by = pts[(i + 1) % n]
                if (ay <= cy < by) or (by <= cy < ay):
                    t = (cy - ay) / (by - ay)
                    xs.append(ax + t * (bx - ax))
            if len(xs) < 2:
                continue
            xs.sort()
            for k in range(0, len(xs) - 1, 2):
                lx = int(math.ceil(xs[k] - 0.5))
                rx = int(math.floor(xs[k + 1] - 0.5))
                for x in range(lx, rx + 1):
                    c = color_fn(x, y) if is_fn else color_fn
                    if c[3] > 127:
                        self.px(x, y, c)

    def ellipse(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        color_fn: RGBA | Callable[[int, int, float, float], RGBA],
    ) -> None:
        """Fill an ellipse; callable receives (x, y, nx, ny) normalized coords."""
        if rx <= 0 or ry <= 0:
            return
        x0 = int(math.floor(cx - rx - 1))
        x1 = int(math.ceil(cx + rx + 1))
        y0 = max(0, int(math.floor(cy - ry - 1)))
        y1 = min(self.h - 1, int(math.ceil(cy + ry + 1)))
        is_fn = callable(color_fn)
        for y in range(y0, y1 + 1):
            ny = (y - cy) / ry
            for x in range(x0, x1 + 1):
                nx = (x - cx) / rx
                if nx * nx + ny * ny <= 1.0:
                    c = color_fn(x, y, nx, ny) if is_fn else color_fn
                    if c[3] > 127:
                        self.px(x, y, c)

    def blit(self, other: "PixelCanvas", ox: int = 0, oy: int = 0) -> None:
        """Blit opaque pixels of `other` onto `self`."""
        for y in range(other.h):
            dy = oy + y
            if dy < 0 or dy >= self.h:
                continue
            for x in range(other.w):
                if other.arr[y, x, 3] > 127:
                    self.px(ox + x, dy, tuple(int(v) for v in other.arr[y, x]))  # type: ignore[arg-type]

    def apply_outline(
        self,
        color: RGBA = INK,
        exclude_top_border: bool = False,
        exclude_bottom_border: bool = False,
        diagonal: bool = False,
    ) -> None:
        """Add crisp 1px cardinal (or 8-neighbor) outline around all opaque pixels."""
        src = self.arr[:, :, 3] > 127
        h, w = self.h, self.w
        nbr = np.zeros_like(src)

        if self.wrap_x:
            nbr |= np.roll(src, 1, axis=1)
            nbr |= np.roll(src, -1, axis=1)
        else:
            nbr[:, 1:] |= src[:, :-1]
            nbr[:, :-1] |= src[:, 1:]

        nbr[1:, :] |= src[:-1, :]
        nbr[:-1, :] |= src[1:, :]

        if diagonal:
            for dy in (-1, 1):
                for dx in (-1, 1):
                    shifted = np.zeros_like(src)
                    sy0 = max(0, -dy)
                    sy1 = h - max(0, dy)
                    ty0 = max(0, dy)
                    ty1 = h - max(0, -dy)
                    if self.wrap_x:
                        shifted[ty0:ty1, :] = np.roll(src[sy0:sy1, :], dx, axis=1)
                    else:
                        sx0 = max(0, -dx)
                        sx1 = w - max(0, dx)
                        tx0 = max(0, dx)
                        tx1 = w - max(0, -dx)
                        shifted[ty0:ty1, tx0:tx1] = src[sy0:sy1, sx0:sx1]
                    nbr |= shifted

        outline_mask = nbr & (~src)
        if exclude_top_border:
            outline_mask[0, :] = False
        if exclude_bottom_border:
            outline_mask[h - 1, :] = False
        self.arr[outline_mask] = color

    def clean_binary_alpha(self) -> None:
        """Enforce strict {0, 255} alpha and zero out RGB on transparent pixels."""
        mask = self.arr[:, :, 3] > 127
        self.arr[~mask] = (0, 0, 0, 0)
        self.arr[mask, 3] = 255

    def to_image(self) -> Image.Image:
        self.clean_binary_alpha()
        return Image.fromarray(self.arr, mode="RGBA")


def draw_crystal_prism(
    cv: PixelCanvas,
    bx: float,
    by: float,
    tx: float,
    ty: float,
    half_w: float,
    ramp: Sequence[RGBA],
    tip_frac: float = 0.28,
    ridge_bias: float = -0.18,
    rim_outline: RGBA | None = None,
    refract: bool = True,
) -> None:
    """
    Draw a crisp 3-facet hexagonal crystal spire from base (bx, by) to tip (tx, ty).
    Upper-left key light illuminates left facet brightly, mid facet smoothly, right facet deep.
    """
    dx = tx - bx
    dy = ty - by
    length = math.hypot(dx, dy)
    if length < 1.5:
        return
    ux, uy = dx / length, dy / length
    # Perpendicular pointing to viewer's left/right (px, py points right relative to upward axis)
    px, py = -uy, ux
    if px < 0:
        px, py = -px, -py

    sh_t = 1.0 - tip_frac
    sx = bx + dx * sh_t
    sy = by + dy * sh_t

    bl = (bx - px * half_w * 0.92, by - py * half_w * 0.92)
    br = (bx + px * half_w * 0.92, by + py * half_w * 0.92)
    sl = (sx - px * half_w, sy - py * half_w)
    sr = (sx + px * half_w, sy + py * half_w)
    tip = (tx, ty)

    n = len(ramp) - 1
    body_pts = [bl, sl, tip, sr, br]

    def shade_fn(x: int, y: int) -> RGBA:
        rx = x + 0.5 - bx
        ry = y + 0.5 - by
        along = (rx * ux + ry * uy) / max(1e-4, length)
        across = (rx * px + ry * py) / max(1e-4, half_w)
        # Taper normalization inside tip cap
        if along > sh_t:
            cap_t = (along - sh_t) / max(1e-4, tip_frac)
            cap_w = max(0.08, 1.0 - cap_t)
            ac_n = across / cap_w
            if ac_n < ridge_bias:
                val = 0.88 + 0.12 * cap_t
            elif ac_n < 0.25:
                val = 0.66 + 0.18 * cap_t
            else:
                val = 0.28 + 0.16 * cap_t
        else:
            if across < ridge_bias - 0.12:
                val = 0.72 + 0.22 * along
            elif across < ridge_bias + 0.12:
                # Crisp bright inner ridge crease
                val = 0.92 if along > 0.28 else 0.76
            elif across < 0.42:
                val = 0.44 + 0.20 * along
                if refract and abs(along - 0.52 - across * 0.25) < 0.09:
                    val += 0.22
            else:
                val = 0.12 + 0.16 * along
        return bayer_ramp(x, y, max(0.0, min(0.999, val)), ramp)

    if rim_outline is not None:
        tmp = PixelCanvas(cv.w, cv.h, wrap_x=cv.wrap_x)
        tmp.poly(body_pts, shade_fn)
        # Bright specular glint along upper-left bevel
        if length >= 6 and half_w >= 2.0:
            gx = int(round(sl[0] + (tip[0] - sl[0]) * 0.45 + px * 0.5))
            gy = int(round(sl[1] + (tip[1] - sl[1]) * 0.45 + py * 0.5))
            tmp.px_if_filled(gx, gy, ramp[n])
            tmp.px_if_filled(int(round(tx)), int(round(ty + 0.6)), ramp[n])
        tmp.apply_outline(rim_outline)
        cv.blit(tmp)
    else:
        cv.poly(body_pts, shade_fn)
        if length >= 6 and half_w >= 2.0:
            gx = int(round(sl[0] + (tip[0] - sl[0]) * 0.45 + px * 0.5))
            gy = int(round(sl[1] + (tip[1] - sl[1]) * 0.45 + py * 0.5))
            cv.px_if_filled(gx, gy, ramp[n])


def draw_sparkle(cv: PixelCanvas, x: int, y: int, core: RGBA, wing: RGBA, size: int = 1) -> None:
    """Crisp pixel cross-sparkle (strictly binary alpha)."""
    cv.px(x, y, core)
    if size >= 1:
        for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            cv.px(x + ox, y + oy, wing)
    if size >= 2:
        for ox, oy in ((-2, 0), (2, 0), (0, -2), (0, 2)):
            cv.px(x + ox, y + oy, wing)
        cv.px(x - 1, y, core)
        cv.px(x + 1, y, core)
        cv.px(x, y - 1, core)
        cv.px(x, y + 1, core)


def draw_lantern_glow_halo(
    cv: PixelCanvas,
    cx: int,
    cy: int,
    radius: float,
    colors: Sequence[RGBA],
    only_empty: bool = False,
    strength: float = 0.68,
) -> None:
    """Crisp radial Bayer 4x4 dithered warm lantern halo with strict binary alpha."""
    r_int = int(math.ceil(radius))
    for y in range(max(0, cy - r_int), min(cv.h, cy + r_int + 1)):
        for x in range(cx - r_int, cx + r_int + 1):
            d = math.hypot(x - cx, y - cy)
            if d > radius or d < 1.5:
                continue
            fall = (1.0 - d / radius) ** 1.55
            prob = fall * strength
            if prob > bayer_t(x, y):
                ci = min(len(colors) - 1, int(fall * len(colors)))
                if only_empty:
                    cv.px_if_empty(x, y, colors[ci])
                else:
                    cv.px(x, y, colors[ci])


# ==============================================================================
# 1. BACKGROUND FAR LAYER -- 480x270 Opaque Seamless Cathedral Vault
# ==============================================================================

def build_bg_cavern_far() -> PixelCanvas:
    rng = random.Random(SEED + 101)
    cv = PixelCanvas(BG_W, BG_H, wrap_x=True, fill=FAR_SKY[0])

    # -- Step 1: Deep indigo-violet vaulted gradient with soft layered Bayer mist bands --
    for y in range(BG_H):
        t_base = y / float(BG_H - 1)
        horizon_glow = math.exp(-((y - 166.0) / 58.0) ** 2) * 0.62
        sky_t = min(0.999, t_base * 0.40 + horizon_glow)
        for x in range(BG_W):
            wave = 0.045 * math.sin(2.0 * math.pi * 2 * x / BG_W + y * 0.03)
            wave += 0.025 * math.cos(2.0 * math.pi * 5 * x / BG_W - y * 0.02)
            cv.px(x, y, bayer_ramp(x, y, max(0.0, min(0.999, sky_t + wave)), FAR_SKY))

    # -- Step 2: Atmospheric diagonal Bayer-dithered crystal light shafts (mod 480 periodic) --
    shafts = [
        (36.0, 28.0, hx("#2e526b"), hx("#498299"), 0.44),
        (170.0, 22.0, hx("#4c3773"), hx("#7656ab"), 0.36),
        (268.0, 30.0, hx("#2e526b"), hx("#4e8fa6"), 0.45),
        (418.0, 22.0, hx("#513b7a"), hx("#8260ba"), 0.36),
    ]
    for y in range(16, 212):
        fade_y = math.sin(max(0.0, min(1.0, (y - 16.0) / 196.0)) * math.pi)
        for x in range(BG_W):
            for sx, sw, c_dim, c_hi, peak in shafts:
                center = (sx + y * 0.30) % BG_W
                dist = abs(((x - center + BG_W * 0.5) % BG_W) - BG_W * 0.5)
                if dist < sw:
                    f = (1.0 - dist / sw) ** 1.45 * fade_y * peak
                    if f > bayer_t(x, y):
                        cv.px(x, y, c_hi if f > 0.27 and (x + y) % 2 == 0 else c_dim)

    # -- Step 3: Very distant glowing crystal cathedral spires rising across all 4 vaulted bays --
    far_spires_teal = [hx("#1b394d"), hx("#26596e"), hx("#388594"), hx("#63c2c9"), hx("#a8f0eb")]
    far_spires_ame = [hx("#2c1e4f"), hx("#462f78"), hx("#6c4bab"), hx("#a078db"), hx("#d6b8ff")]

    spire_defs = [
        (48, 198, 38, 120, 7.2, True),
        (61, 198, 62, 98, 9.6, True),
        (76, 198, 88, 128, 6.8, True),
        (158, 198, 149, 126, 6.5, False),
        (172, 198, 174, 102, 9.2, False),
        (186, 198, 198, 134, 6.2, True),
        (284, 198, 274, 122, 7.0, False),
        (298, 198, 300, 94, 9.8, False),
        (314, 198, 326, 126, 6.8, True),
        (398, 198, 389, 122, 6.8, True),
        (412, 198, 415, 100, 9.4, True),
        (427, 198, 438, 132, 6.2, False),
        (24, 198, 18, 150, 5.2, False),
        (100, 198, 105, 152, 4.8, False),
        (210, 198, 218, 148, 5.5, True),
        (256, 198, 250, 148, 5.2, True),
        (344, 198, 349, 152, 5.0, False),
        (456, 198, 463, 146, 5.4, True),
    ]
    for bx, by, tx, ty, hw, is_teal in spire_defs:
        draw_crystal_prism(
            cv, bx, by, tx, ty, hw,
            far_spires_teal if is_teal else far_spires_ame,
            tip_frac=0.28, ridge_bias=-0.18, rim_outline=None, refract=False,
        )

    # Soft misty subterranean cavern ridge behind the bridge
    for x in range(BG_W):
        ry = 177 + int(
            9 * math.sin(2 * math.pi * 2 * x / BG_W + 0.4)
            + 5 * math.cos(2 * math.pi * 5 * x / BG_W - 0.3)
            + 3 * math.sin(2 * math.pi * 10 * x / BG_W + 1.0)
        )
        for y in range(ry, 210):
            d = (y - ry) / max(1.0, 210.0 - ry)
            col = bayer_ramp(x, y, 0.20 + (1.0 - d) * 0.28, FAR_ROCK)
            cv.px(x, y, col)
        rim_c = FAR_RIM_TEAL[2] if math.sin(2 * math.pi * 2 * x / BG_W) >= 0 else FAR_RIM_AMETHYST[2]
        cv.px(x, ry, rim_c)

    # -- Step 4: Distant arched subterranean viaduct / cat-mine bridge spanning continuously! --
    bridge_y = 158
    bridge_col = hx("#231e3b")
    bridge_hi = hx("#3f3863")
    bridge_dark = hx("#151126")
    cv.hline(0, BG_W - 1, bridge_y, bridge_hi)
    cv.hline(0, BG_W - 1, bridge_y + 1, bridge_col)
    cv.hline(0, BG_W - 1, bridge_y + 2, bridge_dark)
    for rx in range(0, BG_W, 6):
        cv.px(rx, bridge_y - 1, bridge_hi)
    span = 24  # 480 / 24 = 20 exact gothic bridge arches!
    for ax in range(0, BG_W, span):
        acx = ax + span // 2
        for xx in range(ax, ax + span):
            dx = (xx - acx) / (span * 0.40)
            arch_h = int(12 * math.sqrt(max(0.0, 1.0 - dx * dx))) if abs(dx) < 1.0 else 0
            for yy in range(bridge_y + 3, 198):
                if yy <= bridge_y + 16 - arch_h or abs(xx - ax) <= 2:
                    c = bridge_hi if (xx - ax) == 0 and yy > bridge_y + 3 else bridge_dark if (xx - ax) == 2 else bridge_col
                    cv.px(xx, yy, c)

    # Warm glowing golden mining lantern posts perched along the distant bridge!
    bridge_lantern_xs = [60, 168, 294, 408]
    for lx in bridge_lantern_xs:
        draw_lantern_glow_halo(
            cv, lx, bridge_y - 4, 11.5,
            [hx("#593728"), hx("#8c5223"), hx("#c98028"), hx("#f7ba3b")],
            strength=0.58,
        )
        cv.vline(lx, bridge_y - 3, bridge_y - 1, hx("#4d4269"))
        cv.rect(lx - 1, bridge_y - 5, 3, 3, hx("#f5ad2f"))
        cv.px(lx, bridge_y - 4, hx("#fff8cc"))
        cv.px(lx, bridge_y - 6, hx("#8c5c2e"))

    # -- Step 5: Undulating Bayer-dithered indigo-violet mist & subterranean crystal lake (y=182..270) --
    for x in range(BG_W):
        mist_top = 183 + int(
            4.2 * math.sin(2 * math.pi * 3 * x / BG_W + 0.4)
            + 2.4 * math.cos(2 * math.pi * 7 * x / BG_W - 0.8)
        )
        water_y = 197 + int(1.4 * math.sin(2 * math.pi * 4 * x / BG_W))
        for y in range(mist_top, BG_H):
            if y < water_y:
                mf = (y - mist_top) / max(1.0, float(water_y - mist_top))
                if mf * 0.68 > bayer_t(x, y):
                    mc = hx("#335573") if math.sin(2 * math.pi * 2 * x / BG_W) > 0 else hx("#4a3875")
                    cv.px(x, y, mc)
            else:
                dt = (y - water_y) / max(1.0, float(BG_H - water_y))
                base = bayer_ramp(x, y, max(0.0, 0.44 - dt * 0.36), [hx("#0d0b1a"), hx("#141a30"), hx("#1d2e4a"), hx("#2b4b69")])
                cv.px(x, y, base)
                if y < water_y + 7 and (1.0 - (y - water_y) / 7.0) * 0.34 > bayer_t(x, y):
                    cv.px(x, y, hx("#493b75"))
                elif (y % 3 == 0) and ih(x // 7, y, SEED + 77) > 0.70:
                    sh_c = hx("#3f8599") if math.sin(2 * math.pi * 2 * x / BG_W) > 0 else hx("#7353ab")
                    cv.px(x, y, sh_c)
        for lx in bridge_lantern_xs:
            dl = abs(((x - lx + 240) % BG_W) - 240)
            if dl <= 3:
                for y in range(water_y + 2, 224, 2):
                    if dl <= (1 if (y // 2) % 2 == 0 else 2):
                        cv.px(x, y, hx("#d4963a") if dl == 0 else hx("#8a582b"))

    # -- Step 6: Offset vaulted subterranean crystal cathedral arches (sleek piers at x=120 & x=360!) --
    arch_mask = np.zeros((BG_H, BG_W), dtype=bool)
    pier_xs = (120.0, 360.0)
    sub_bays = (60.0, 180.0, 300.0, 420.0)

    for x in range(BG_W):
        d_p0 = abs(((x - pier_xs[0] + 240) % BG_W) - 240)
        d_p1 = abs(((x - pier_xs[1] + 240) % BG_W) - 240)
        dp = min(d_p0, d_p1)
        is_p1 = d_p1 < d_p0
        d_s0 = min(x, BG_W - x)
        d_s1 = abs(x - 240)
        ds = min(d_s0, d_s1)

        wob = (
            3.0 * math.sin(2 * math.pi * 6 * x / BG_W + 0.3)
            + 1.8 * math.cos(2 * math.pi * 16 * x / BG_W - 0.6)
            + 1.8 * (wrap_noise1(x, BG_W, 40, SEED + 202) - 0.5)
        )
        d_sb = min(abs(((x - sc + 240) % BG_W) - 240) for sc in sub_bays)
        u_sb = min(1.0, d_sb / 60.0)
        ceil_arch_y = 26.0 + 76.0 * (u_sb ** 1.95) + wob
        if dp < 30.0:
            ceil_arch_y += 28.0 * ((1.0 - dp / 30.0) ** 1.6)
        iy = max(6, min(BG_H, int(ceil_arch_y)))
        arch_mask[:iy, x] = True

        for y in range(iy, BG_H):
            wt = (y - 142.0) / 95.0
            hw = (13.0 if not is_p1 else 13.5) + 12.0 * (wt ** 2) + 1.4 * math.sin(y * 0.16)
            if dp <= hw:
                arch_mask[y, x] = True
            hw_s = 10.5 + 10.0 * (wt ** 2)
            if ds <= hw_s:
                arch_mask[y, x] = True

    # Secondary recessed gothic stone rib thickness inside every vault arch
    for y in range(BG_H):
        for x in range(BG_W):
            if arch_mask[y, x]:
                continue
            nearest_sb = min(sub_bays, key=lambda sc: abs(((x - sc + 240) % BG_W) - 240))
            rel = ((x - nearest_sb + 240) % BG_W) - 240
            off_x = -6 if rel < 0 else 6
            if arch_mask[max(0, y - 5), (x + off_x) % BG_W]:
                joint = (y % 11 == 0)
                n_val = wrap_noise2(x, y, BG_W, 12, 10, SEED + 303)
                t_rib = 0.22 if joint else (0.50 + n_val * 0.24)
                cv.px(x, y, bayer_ramp(x, y, t_rib, FAR_ROCK))

    # Shade vaulted cathedral rock with crisp stepped geological strata (ZERO wormy contour loops!)
    for y in range(BG_H):
        for x in range(BG_W):
            if not arch_mask[y, x]:
                continue
            is_edge = (
                not arch_mask[y, (x - 1) % BG_W]
                or not arch_mask[y, (x + 1) % BG_W]
                or (y + 1 < BG_H and not arch_mask[y + 1, x])
            )
            near_air = 0
            for rad in (2, 4, 7):
                if (
                    not arch_mask[y, (x - rad) % BG_W]
                    or not arch_mask[y, (x + rad) % BG_W]
                    or (y + rad < BG_H and not arch_mask[y + rad, x])
                ):
                    near_air += 1
            wy = y + int(3.0 * math.sin(2 * math.pi * 4 * x / BG_W + 0.5))
            course_i = wy // 12
            ly = wy % 12
            block_w = 20 if course_i % 2 == 0 else 24
            bx = (x + course_i * 9) % BG_W
            bi = bx // block_w
            lx = bx % block_w
            bv = (ih(bi, course_i, SEED + 408) - 0.5) * 0.22
            n_fine = wrap_noise2(x, y, BG_W, 8, 8, SEED + 409)

            left_lit = not arch_mask[y, (x - 2) % BG_W]
            right_lit = not arch_mask[y, (x + 2) % BG_W]
            bot_lit = y + 2 < BG_H and not arch_mask[y + 2, x]

            if is_edge:
                cv.px(x, y, INK_FAR)
            elif left_lit or bot_lit:
                use_teal = ((x // 120) % 2 == 0)
                rmp = FAR_RIM_TEAL if use_teal else FAR_RIM_AMETHYST
                cv.px(x, y, bayer_ramp(x, y, 0.36 + n_fine * 0.42, rmp))
            elif right_lit:
                cv.px(x, y, FAR_ROCK[5])
            elif ly == 0 and ih(bi, course_i + 7, SEED + 410) > 0.32:
                cv.px(x, y, FAR_ROCK[0])
            elif ly == 1 and ih(bi, course_i + 7, SEED + 410) > 0.32:
                cv.px(x, y, FAR_ROCK[min(len(FAR_ROCK) - 1, 5)])
            elif lx == 0 and ly in (2, 3, 4, 5, 6, 7) and ih(bi + 3, course_i, SEED + 411) > 0.50:
                cv.px(x, y, FAR_ROCK[1])
            else:
                t = 0.20 + bv + (n_fine - 0.5) * 0.18 + near_air * 0.08 - (ly / 12.0) * 0.10
                cv.px(x, y, bayer_ramp(x, y, max(0.02, min(0.92, t)), FAR_ROCK))

    # -- Step 7: Sculpted hanging far ceiling stalactites clustering gracefully under arches --
    stal_rng = random.Random(SEED + 505)
    for sc in sub_bays:
        for dx in range(-44, 45, 7):
            sx = int(sc + dx + stal_rng.randint(-1, 1))
            top_y = 0
            while top_y < 120 and arch_mask[top_y, sx % BG_W]:
                top_y += 1
            if top_y >= 106:
                continue
            length = stal_rng.randint(11, 28) if abs(dx) < 28 else stal_rng.randint(7, 19)
            hw = max(1.6, length * stal_rng.uniform(0.14, 0.21))
            pts = [
                (sx - hw, top_y - 3), (sx + hw, top_y - 3),
                (sx + hw * 0.45, top_y + length * 0.55),
                (sx, top_y + length),
                (sx - hw * 0.45, top_y + length * 0.55),
            ]
            def stal_shade(x: int, y: int, _sx: int = sx, _ty: int = top_y, _len: int = length) -> RGBA:
                rel_x = ((x - _sx + 240) % BG_W) - 240
                f = (y - _ty) / max(1.0, float(_len))
                return bayer_ramp(x, y, (0.58 if rel_x < 0 else 0.20) - f * 0.14, FAR_ROCK)
            cv.poly(pts, stal_shade)
            if stal_rng.random() < 0.50:
                cv.px(sx, top_y + length, hx("#78d4e0") if stal_rng.random() < 0.55 else hx("#c296f2"))

    # -- Step 8: Organic embedded mineral crystal seam glints inside far stone piers --
    vein_clusters = [
        (112, 92, TEAL), (127, 102, AMETHYST), (114, 158, AMETHYST), (126, 168, TEAL),
        (352, 94, AMETHYST), (368, 106, TEAL), (353, 162, TEAL), (366, 170, AMETHYST),
        (92, 62, TEAL), (148, 60, AMETHYST), (332, 62, AMETHYST), (388, 60, TEAL),
    ]
    for vcx, vcy, rmp in vein_clusters:
        for ox, oy, ci in (
            (-2, -3, 1), (-1, -2, 3), (0, -2, 2), (0, -1, 4), (1, 0, 3),
            (0, 1, 2), (1, 1, 5), (2, 2, 3), (1, 3, 1), (-1, 0, 1),
        ):
            if arch_mask[max(0, min(BG_H - 1, vcy + oy)), (vcx + ox) % BG_W]:
                cv.px(vcx + ox, vcy + oy, rmp[ci])

    # Luminous distant crystal clusters jutting softly off the sleek cathedral piers (x=120, 360)
    wall_crystals = [
        (108, 166, 94, 148, 3.6, TEAL),
        (109, 176, 99, 168, 2.5, TEAL),
        (132, 164, 146, 146, 3.6, AMETHYST),
        (131, 174, 141, 167, 2.5, AMETHYST),
        (348, 165, 334, 147, 3.6, AMETHYST),
        (349, 175, 339, 167, 2.5, AMETHYST),
        (372, 164, 386, 146, 3.6, TEAL),
        (371, 174, 381, 166, 2.5, TEAL),
    ]
    for bx, by, tx, ty, hw, ramp in wall_crystals:
        gc = hx("#235061") if ramp is TEAL else hx("#432766")
        gc2 = hx("#397e8f") if ramp is TEAL else hx("#6e44a1")
        draw_lantern_glow_halo(cv, int((bx + tx) * 0.5), int((by + ty) * 0.5), 13.0, [gc, gc2], strength=0.36)
        draw_crystal_prism(cv, bx, by, tx, ty, hw, ramp[:5], tip_frac=0.32, rim_outline=INK_FAR, refract=False)

    # -- Step 9: Cozy recessed WARM AMBER LANTERN ALCOVE SHRINES visible right through mid bays! --
    for px_c, py_c in ((120, 126), (360, 124), (0, 130), (240, 130)):
        draw_lantern_glow_halo(
            cv, px_c, py_c, 22.0,
            [hx("#3b232a"), hx("#633824"), hx("#9c5b22"), hx("#d68d29"), hx("#f7be42")],
            strength=0.60,
        )
        for dy in range(-10, 8):
            for dx in range(-6, 7):
                in_arch = (dy >= -3) or ((dx / 6.0) ** 2 + ((dy + 3) / 7.0) ** 2 <= 1.0)
                if in_arch:
                    dist = math.hypot(dx, dy + 1)
                    if abs(dx) == 6 or dy == 7 or (dy < -3 and (dx / 6.0) ** 2 + ((dy + 3) / 7.0) ** 2 > 0.76):
                        cv.px(px_c + dx, py_c + dy, hx("#634657"))
                    else:
                        c = bayer_ramp(px_c + dx, py_c + dy, max(0.0, 1.0 - dist / 9.2),
                                       [hx("#291724"), hx("#5c2f1b"), hx("#a35718"), hx("#e38f22"), hx("#ffd04a")])
                        cv.px(px_c + dx, py_c + dy, c)
        cv.hline(px_c - 7, px_c + 7, py_c + 7, hx("#876258"))
        cv.hline(px_c - 7, px_c + 7, py_c + 8, INK_FAR)
        cv.rect(px_c - 2, py_c - 3, 5, 7, INK_FAR)
        cv.rect(px_c - 1, py_c - 2, 3, 5, hx("#ffd54a"))
        cv.rect(px_c, py_c - 1, 1, 3, hx("#fffbe0"))
        cv.hline(px_c - 3, px_c + 3, py_c - 4, hx("#ad712a"))
        cv.px(px_c, py_c - 5, hx("#ffd54a"))
        cv.hline(px_c - 2, px_c + 2, py_c + 4, hx("#7d4a20"))

    # -- Step 10: Atmospheric sparkling mineral dust motes --
    dust_cols = [
        hx("#9debe6"), hx("#d6fffa"),
        hx("#d4a8ff"), hx("#f2e0ff"),
        hx("#ffe07d"), hx("#c4e3ff"),
    ]
    for _ in range(84):
        dx = rng.randrange(BG_W)
        dy = rng.randrange(14, 198)
        if arch_mask[dy, dx] and rng.random() < 0.78:
            continue
        col = rng.choice(dust_cols)
        if rng.random() < 0.16 and not arch_mask[dy, dx]:
            wing = hx("#5a8ea6") if col[2] > col[0] else hx("#8a66b8")
            draw_sparkle(cv, dx, dy, col, wing, size=1)
        else:
            cv.px(dx, dy, col)

    cv.clean_binary_alpha()
    return cv


# ==============================================================================
# 2. BACKGROUND MID LAYER -- 480x270 Binary-Alpha Seamless Pillars & Timber
# ==============================================================================

def _draw_timber_beam_v(cv: PixelCanvas, x: int, y0: int, y1: int, w: int = 8) -> None:
    """Draw a vertical warm oak mine-shaft timber support post w/ grain & iron brackets."""
    for y in range(y0, y1 + 1):
        cv.px(x, y, INK)
        cv.px(x + w - 1, y, INK)
        for i in range(1, w - 1):
            u = (i - 1) / max(1.0, float(w - 3))
            # Upper-left lit cylinder/chamfered beam shading
            base = 0.80 - u * 0.62
            grain = 0.08 * math.sin(y * 0.28 + i * 1.9) + (0.09 if ih(x + i, y // 5, SEED + 610) > 0.78 else 0.0)
            if i == 1:
                base += 0.12
            if i == w - 2:
                base -= 0.10
            cv.px(x + i, y, bayer_ramp(x + i, y, max(0.0, min(0.999, base + grain)), OAK))
        # Subtle wood knot or horizontal iron strapping band every ~46px
        if (y - y0) % 48 in (22, 23, 24) and y > y0 + 10 and y < y1 - 12:
            for i in range(1, w - 1):
                c = STEEL[4] if i == 2 else STEEL[3] if i < w - 2 else STEEL[1]
                if (y - y0) % 48 == 22:
                    c = STEEL[5] if i == 2 else STEEL[3]
                elif (y - y0) % 48 == 24:
                    c = STEEL[1]
                cv.px(x + i, y, c)
            # Tiny brass rivet
            if (y - y0) % 48 == 23:
                cv.px(x + 2, y, GOLD[4])
                cv.px(x + w - 3, y, GOLD[3])


def _draw_timber_beam_h(cv: PixelCanvas, x0: int, x1: int, y: int, h: int = 8) -> None:
    """Draw a horizontal warm oak mine-shaft crossbeam w/ grain, bevel & iron bolts."""
    for x in range(x0, x1 + 1):
        cv.px(x, y, INK)
        cv.px(x, y + h - 1, INK)
        for j in range(1, h - 1):
            v = (j - 1) / max(1.0, float(h - 3))
            base = 0.86 - v * 0.68
            grain = 0.08 * math.sin(x * 0.14 + j * 2.1) + (0.07 if ih(x // 7, y + j, SEED + 611) > 0.76 else 0.0)
            cv.px(x, y + j, bayer_ramp(x, y + j, max(0.0, min(0.999, base + grain)), OAK))
    # Iron splice collars along beam
    span = x1 - x0
    if span > 60:
        for sx in (x0 + 4, x1 - 7):
            for yy in range(y + 1, y + h - 1):
                for xx in range(sx, sx + 4):
                    cv.px(xx, yy, STEEL[3] if yy < y + h - 2 else STEEL[1])
                cv.px(sx, yy, STEEL[4])
            cv.px(sx + 1, y + 2, GOLD[4])
            cv.px(sx + 1, y + h - 3, GOLD[3])


def _draw_knee_brace(cv: PixelCanvas, x0: int, y0: int, x1: int, y1: int, half_t: float = 2.6) -> None:
    """Draw a crisp diagonal oak knee-brace timber strut outlined in INK."""
    dx = x1 - x0
    dy = y1 - y0
    L = math.hypot(dx, dy)
    if L < 2:
        return
    px, py = -dy / L * half_t, dx / L * half_t
    pts = [
        (x0 - px, y0 - py), (x1 - px, y1 - py),
        (x1 + px, y1 + py), (x0 + px, y0 + py),
    ]
    tmp = PixelCanvas(cv.w, cv.h, wrap_x=cv.wrap_x)
    def shade(x: int, y: int) -> RGBA:
        # Distance across strut
        rx, ry = x - x0, y - y0
        ac = (rx * (-dy / L) + ry * (dx / L)) / half_t
        t = 0.56 - ac * 0.28 + 0.06 * math.sin((rx + ry) * 0.35)
        return bayer_ramp(x, y, max(0.05, min(0.95, t)), OAK)
    tmp.poly(pts, shade)
    tmp.apply_outline(INK)
    cv.blit(tmp)


def _draw_hanging_lantern(cv: PixelCanvas, cx: int, chain_y0: int, lamp_y: int) -> None:
    """Draw a charming hanging brass mining lantern w/ crisp Bayer-dithered golden glow."""
    # First spray warm golden Bayer-dithered glow (strict binary alpha!) behind lantern
    draw_lantern_glow_halo(
        cv, cx, lamp_y + 4, 17.5,
        [hx("#b87221"), hx("#e09b28"), hx("#ffd54a"), hx("#fff09e")],
        only_empty=True,
        strength=0.46,
    )
    # Subtle warm highlights on immediately adjacent opaque oak pixels (only near lamp)
    for yy in range(max(0, lamp_y - 12), min(cv.h, lamp_y + 14)):
        for xx in range(cx - 12, cx + 13):
            if cv.is_opaque(xx, yy):
                col = cv.get(xx, yy)
                if col in (OAK[2], OAK[3], OAK[4]):
                    d = math.hypot(xx - cx, yy - (lamp_y + 3))
                    if d < 12 and (1.0 - d / 12.0) * 0.45 > bayer_t(xx, yy):
                        cv.px(xx, yy, OAK[min(5, OAK.index(col) + 1)])

    # Iron chain
    for y in range(chain_y0, lamp_y - 1):
        cv.px(cx, y, INK if y % 2 == 0 else STEEL[3])
    # Small top hook ring
    cv.px(cx, lamp_y - 1, GOLD[4])
    # Brass lantern body (7x9 plus 1px INK outline)
    # Peaked cap
    cv.hline(cx - 2, cx + 2, lamp_y, INK)
    cv.hline(cx - 3, cx + 3, lamp_y + 1, INK)
    cv.hline(cx - 1, cx + 1, lamp_y, GOLD[3])
    cv.px(cx - 1, lamp_y, GOLD[5])
    cv.hline(cx - 2, cx + 2, lamp_y + 1, GOLD[2])
    cv.px(cx - 2, lamp_y + 1, GOLD[4])
    cv.px(cx - 1, lamp_y + 1, GOLD[4])
    # Top outline above cap
    cv.hline(cx - 1, cx + 1, lamp_y - 1, INK)
    cv.px(cx, lamp_y - 1, GOLD[3])
    cv.px(cx, lamp_y - 2, INK)
    # Glowing glass chamber (lamp_y+2 .. lamp_y+6)
    for dy in range(2, 7):
        cv.px(cx - 3, lamp_y + dy, INK)
        cv.px(cx + 3, lamp_y + dy, INK)
        cv.px(cx - 2, lamp_y + dy, GOLD[2] if dy in (2, 6) else GOLD[4])
        cv.px(cx + 2, lamp_y + dy, GOLD[1] if dy in (2, 6) else GOLD[3])
        cv.px(cx - 1, lamp_y + dy, GOLD[4] if dy in (2, 6) else GOLD[5])
        cv.px(cx + 1, lamp_y + dy, GOLD[4] if dy in (2, 6) else GOLD[5])
        cv.px(cx, lamp_y + dy, GOLD[5] if dy in (2, 6) else GOLD[6])
    # Tiny bright filament spark in center
    cv.px(cx, lamp_y + 4, (255, 255, 245, 255))
    # Brass bottom base plate & finial
    cv.hline(cx - 3, cx + 3, lamp_y + 7, INK)
    cv.hline(cx - 2, cx + 2, lamp_y + 7, GOLD[2])
    cv.px(cx - 1, lamp_y + 7, GOLD[4])
    cv.hline(cx - 2, cx + 2, lamp_y + 8, INK)
    cv.px(cx, lamp_y + 8, GOLD[3])
    cv.px(cx, lamp_y + 9, INK)


def _draw_glow_mushroom(cv: PixelCanvas, cx: int, base_y: int, cap_w: int, stem_h: int) -> None:
    """Cute glowing tiny cyan bioluminescent mushroom outlined in #1c1420."""
    tmp = PixelCanvas(cv.w, cv.h, wrap_x=cv.wrap_x)
    # Soft glow speck aura first on target canvas
    draw_lantern_glow_halo(
        cv, cx, base_y - stem_h - 1, cap_w * 1.45 + 3,
        [hx("#1d7078"), hx("#38b8ba"), hx("#8ef2e8")],
        only_empty=True,
        strength=0.35,
    )
    # Curved pale stem
    for i in range(stem_h):
        yy = base_y - i
        sx = cx + (1 if (stem_h >= 4 and i == stem_h // 2) else 0)
        tmp.px(sx, yy, TEAL[4] if i > 0 else TEAL[2])
        if cap_w >= 6:
            tmp.px(sx - 1, yy, TEAL[5] if i > 0 else TEAL[3])
    # Dome cap
    cap_y = base_y - stem_h
    rx = cap_w * 0.5
    ry = max(1.8, cap_w * 0.42)
    for dy in range(int(-ry - 1), 2):
        for dx in range(int(-rx - 1), int(rx + 2)):
            if dy <= 0 and (dx / rx) ** 2 + (dy / ry) ** 2 <= 1.05:
                t = 0.72 - (dx / max(1.0, rx)) * 0.25 - (dy / max(1.0, ry)) * 0.22
                tmp.px(cx + dx, cap_y + dy, bayer_ramp(cx + dx, cap_y + dy, max(0.15, min(0.99, t)), TEAL))
            elif dy == 1 and abs(dx) <= rx - 0.8:
                tmp.px(cx + dx, cap_y + 1, TEAL[1])
    # Bright bioluminescent spot pixel on top-left of cap
    tmp.px_if_filled(cx - max(1, cap_w // 4), cap_y - max(1, int(ry * 0.5)), TEAL[5])
    tmp.apply_outline(INK)
    cv.blit(tmp)


def _draw_moss_vine(cv: PixelCanvas, x0: int, y0: int, length: int, sway_dir: int, seed_off: int) -> None:
    """Delicate dangling cave moss vine w/ tiny leaf clusters & optional glowing spore pixel."""
    rng = random.Random(SEED + seed_off)
    for i in range(length):
        yy = y0 + i
        if yy >= BG_H - 4:
            break
        sw = int(round(math.sin(i * 0.22) * 1.15 * sway_dir))
        xx = x0 + sw
        # Dark outline backing pixel on shadow side
        cv.px_if_empty(xx + 1, yy, INK)
        c = MOSS[4] if i % 4 == 0 else MOSS[3] if i % 2 == 0 else MOSS[2]
        if i > length - 4:
            c = MOSS[4] if i == length - 2 else MOSS[3]
        cv.px(xx, yy, c)
        # Occasional tiny side leaf cluster
        if i > 2 and i < length - 2 and i % 5 == 0:
            side = -1 if (i // 5) % 2 == 0 else 1
            cv.px(xx + side, yy, MOSS[4] if side < 0 else MOSS[2])
            cv.px_if_empty(xx + side * 2, yy, INK)
            cv.px_if_empty(xx + side, yy + 1, INK)
    # Tiny glowing turquoise dewdrop / spore tip on longer vines
    if length >= 18 and rng.random() < 0.7:
        sw_end = int(round(math.sin((length - 1) * 0.22) * 1.15 * sway_dir))
        cv.px(x0 + sw_end, y0 + length, TEAL[5])


def build_bg_cavern_mid() -> PixelCanvas:
    rng = random.Random(SEED + 700)
    cv = PixelCanvas(BG_W, BG_H, wrap_x=True, fill=TRANSPARENT)

    # -- Step 1: Sculpt mid-ground rocky cavern mask (ceiling overhang + 2 slender pillars + low corner stalagmites) --
    # Pillars sit at x=0 (wrapping 480) and x=240, matching wide open airy bays!
    rock_mask = np.zeros((BG_H, BG_W), dtype=bool)
    ground_sink_y = 224  # extends cleanly below ground line (y=206) so parallax never exposes floating bottom

    for x in range(BG_W):
        # Distance to nearest pillar (x=0 or x=240)
        d0 = min(x, BG_W - x)
        d1 = abs(x - 240)
        dp = min(d0, d1)
        is_p1 = d1 < d0

        # Ceiling overhang scalloped rock (shallow over bays, deeper over pillar capitals)
        ceil_base = 17.0 + (18.0 * math.exp(-((dp) / 48.0) ** 2))
        ceil_wob = (
            5.0 * math.sin(2 * math.pi * 5 * x / BG_W + 0.7)
            + 3.2 * math.cos(2 * math.pi * 11 * x / BG_W - 0.5)
            + 4.5 * (wrap_noise1(x, BG_W, 48, SEED + 701) - 0.5)
        )
        cy = max(6, int(ceil_base + ceil_wob))
        rock_mask[:cy, x] = True

        # Sculpted hourglass cavern pillar (sleek waist ~24-28px wide in y=115..190 for airy play area!)
        for y in range(cy, ground_sink_y):
            waist_t = (y - 135.0) / 88.0  # 0 around y=135, +-1 near ceiling/floor
            base_hw = 12.5 if not is_p1 else 13.5
            flare = 19.0 * (waist_t ** 2) * (1.15 if y < 135 else 1.25)
            wob_y = 2.6 * math.sin(y * 0.14 + (1.2 if is_p1 else 0.0)) + 1.5 * math.cos(y * 0.31)
            hw = base_hw + flare + wob_y
            # Carve cute stone ledge bulge on pillar flank for glowing cyan mushrooms!
            if (not is_p1 and 166 <= y <= 178) or (is_p1 and 158 <= y <= 170):
                hw += 6.5 * math.sin(((y - (166 if not is_p1 else 158)) / 12.0) * math.pi)
            if dp <= hw:
                rock_mask[y, x] = True

    # Hanging mid-ground stalactites (richer near pillars, light over open bays so far vault shines!)
    stal_list = [
        # (x, base_y, length, hw)
        (32, 26, 32, 5.5), (44, 22, 18, 3.6), (62, 18, 22, 4.0),
        (96, 15, 16, 3.0), (132, 16, 24, 4.2), (168, 17, 17, 3.2),
        (194, 21, 24, 4.4), (208, 28, 34, 5.8),
        (272, 27, 30, 5.2), (288, 20, 20, 3.8), (326, 16, 18, 3.3),
        (356, 14, 15, 2.8), (388, 17, 22, 4.0), (418, 20, 19, 3.5),
        (438, 22, 26, 4.8), (450, 27, 34, 5.6),
    ]
    for sx, sby, slen, shw in stal_list:
        for yy in range(max(0, sby - 6), min(BG_H, sby + slen + 1)):
            f = max(0.0, (yy - sby) / max(1.0, float(slen)))
            hw = shw * ((1.0 - f) ** 0.85) + 0.5 * math.sin(f * 9.0) * (1.0 - f)
            for xx in range(int(sx - hw - 1), int(sx + hw + 2)):
                if abs(xx - sx) <= hw:
                    rock_mask[yy, xx % BG_W] = True

    # Low sculpted organic stalagmite clusters tucked warmly beside the pillar bases (no isolated cones!)
    stag_list = [
        (33, 222, 35, 6.8), (44, 222, 23, 5.4), (54, 222, 16, 4.6),
        (188, 222, 16, 4.8), (198, 222, 24, 5.6), (209, 222, 36, 7.0),
        (271, 222, 34, 6.6), (282, 222, 23, 5.4), (292, 222, 15, 4.4),
        (427, 222, 16, 4.6), (437, 222, 24, 5.6), (448, 222, 35, 6.8),
    ]
    for sx, sby, slen, shw in stag_list:
        for yy in range(max(0, sby - slen), min(ground_sink_y, sby + 1)):
            f = max(0.0, (sby - yy) / max(1.0, float(slen)))
            hw = shw * ((1.0 - f) ** 0.78)
            for xx in range(int(sx - hw - 1), int(sx + hw + 2)):
                if abs(xx - sx) <= hw:
                    rock_mask[yy, xx % BG_W] = True

    # Shade rock_mask with clean chiselled stratified slate-purple planes (zero wormy blobs!)
    rock_cv = PixelCanvas(BG_W, BG_H, wrap_x=True, fill=TRANSPARENT)
    for y in range(BG_H):
        for x in range(BG_W):
            if not rock_mask[y, x]:
                continue
            n1 = wrap_noise2(x, y, BG_W, 16, 12, SEED + 710)
            n2 = wrap_noise2(x, y, BG_W, 6, 6, SEED + 711)
            open_l = not rock_mask[y, (x - 3) % BG_W]
            open_r = not rock_mask[y, (x + 3) % BG_W]
            open_t = (y >= 3) and (not rock_mask[y - 3, x])
            open_b = (y + 3 < BG_H) and (not rock_mask[y + 3, x])
            wy = y + int(2.6 * math.cos(2 * math.pi * 6 * x / BG_W + 0.4))
            ci = wy // 11
            ly = wy % 11
            bw = 16 if ci % 2 == 0 else 20
            bx = (x + ci * 7) % BG_W
            bi = bx // bw
            lx = bx % bw
            bv = (ih(bi, ci, SEED + 712) - 0.5) * 0.22
            t = 0.30 + bv + (n2 - 0.5) * 0.16 - (ly / 11.0) * 0.14
            if open_l:
                t += 0.24
            if open_t:
                t += 0.26
            if open_r:
                t -= 0.15
            if open_b:
                t -= 0.16
            if ly == 0 and y > 10 and ih(bi, ci + 5, SEED + 713) > 0.35:
                rock_cv.px(x, y, MID_ROCK[0])
            elif ly == 1 and y > 11 and ih(bi, ci + 5, SEED + 713) > 0.35:
                rock_cv.px(x, y, MID_ROCK[min(len(MID_ROCK) - 1, 5 if open_l else 4)])
            elif lx == 0 and 1 < ly < 8 and ih(bi + 2, ci, SEED + 714) > 0.55:
                rock_cv.px(x, y, MID_ROCK[1])
            else:
                rock_cv.px(x, y, bayer_ramp(x, y, max(0.04, min(0.98, t)), MID_ROCK))

            if 55 < y < 195 and ih(x, y, SEED + 719) > 0.992:
                rock_cv.px(x, y, TEAL[4] if x % 2 == 0 else AMETHYST[4])

            if y > 40 and y < 214 and (not rock_mask[y - 1, x] or not rock_mask[y - 2, x]):
                if n1 > 0.26 or (154 <= y <= 178):
                    mt = 0.86 if not rock_mask[y - 1, x] else 0.58
                    if open_l:
                        mt += 0.12
                    rock_cv.px(x, y, bayer_ramp(x, y, min(0.98, mt), MOSS))
                    if y + 1 < BG_H and rock_mask[y + 1, x] and ih(x, y, SEED + 715) > 0.35:
                        rock_cv.px(x, y + 1, MOSS[2])

            if y < 38 and y + 2 < BG_H and not rock_mask[y + 2, x] and n2 > 0.54:
                rock_cv.px(x, y, MOSS[2] if rock_mask[y + 1, x] else MOSS[3])

    rock_cv.apply_outline(INK, exclude_top_border=True, exclude_bottom_border=True)
    cv.blit(rock_cv)

    # -- Step 2: Warm oak mine-shaft timber support frames FIRST so crystals/mushrooms hug posts cleanly! --
    for kpx in (70, 168):
        _draw_timber_beam_v(cv, kpx, 12, 46, w=6)
    for lx in range(26, 214, 18):
        cv.rect(lx, 41, 14, 4, OAK[1])
        cv.hline(lx, lx + 13, 41, INK)
        cv.hline(lx + 1, lx + 12, 42, OAK[3])
    _draw_knee_brace(cv, 22, 74, 52, 50, half_t=2.5)
    _draw_knee_brace(cv, 218, 74, 188, 50, half_t=2.5)
    _draw_timber_beam_v(cv, 16, 46, ground_sink_y - 1, w=8)
    _draw_timber_beam_v(cv, 216, 46, ground_sink_y - 1, w=8)
    _draw_timber_beam_h(cv, 12, 228, 44, h=8)

    for kpx in (312, 408):
        _draw_timber_beam_v(cv, kpx, 13, 50, w=6)
    for lx in range(270, 450, 18):
        cv.rect(lx, 45, 14, 4, OAK[1])
        cv.hline(lx, lx + 13, 45, INK)
        cv.hline(lx + 1, lx + 12, 46, OAK[3])
    _draw_knee_brace(cv, 264, 78, 294, 54, half_t=2.5)
    _draw_knee_brace(cv, 456, 78, 426, 54, half_t=2.5)
    _draw_timber_beam_v(cv, 256, 50, ground_sink_y - 1, w=8)
    _draw_timber_beam_v(cv, 456, 50, ground_sink_y - 1, w=8)
    _draw_timber_beam_h(cv, 252, 468, 48, h=8)

    # Cozy painted wooden mine depth signpost nailed onto pillar 1 timber post
    cv.rect(14, 96, 17, 10, INK)
    cv.rect(15, 97, 15, 8, OAK[3])
    cv.hline(15, 29, 97, OAK[5])
    cv.hline(15, 29, 104, OAK[1])
    cv.hline(18, 26, 100, GOLD[5])
    cv.hline(18, 26, 102, OAK[1])
    cv.px(25, 99, GOLD[5])
    cv.px(27, 100, GOLD[5])
    cv.px(25, 101, GOLD[5])

    # -- Step 3: Intact glowing teal & amethyst crystal clusters anchored cleanly on visible flanks! --
    mid_crystals = [
        (52, 18, 47, 34, 3.0, AMETHYST),
        (58, 17, 62, 29, 2.2, AMETHYST),
        (146, 16, 151, 32, 2.9, TEAL),
        (294, 18, 289, 34, 3.0, TEAL),
        (300, 17, 305, 28, 2.2, TEAL),
        (392, 17, 396, 33, 2.9, AMETHYST),
        (23, 144, 37, 130, 3.4, TEAL),
        (23, 152, 34, 146, 2.4, TEAL),
        (456, 138, 442, 124, 3.4, AMETHYST),
        (456, 146, 445, 140, 2.4, AMETHYST),
        (216, 136, 202, 122, 3.4, AMETHYST),
        (216, 145, 205, 139, 2.4, AMETHYST),
        (264, 140, 278, 126, 3.4, TEAL),
        (264, 149, 275, 143, 2.4, TEAL),
        (28, 208, 41, 191, 3.6, AMETHYST),
        (36, 208, 45, 199, 2.3, AMETHYST),
        (211, 207, 198, 190, 3.5, TEAL),
        (203, 207, 194, 199, 2.2, TEAL),
        (269, 207, 282, 191, 3.5, AMETHYST),
        (277, 207, 286, 199, 2.2, AMETHYST),
        (450, 207, 437, 190, 3.6, TEAL),
        (442, 207, 433, 198, 2.3, TEAL),
    ]
    for bx, by, tx, ty, hw, ramp in mid_crystals:
        draw_crystal_prism(cv, bx, by, tx, ty, hw, ramp, tip_frac=0.30, rim_outline=INK)

    # -- Step 4: Dangling cave moss vines & lush roof moss tufts --
    vines = [
        (38, 52, 28, 1, 801),
        (58, 52, 16, -1, 802),
        (86, 52, 22, 1, 803),
        (114, 52, 14, -1, 804),
        (146, 52, 25, 1, 805),
        (178, 52, 18, -1, 806),
        (202, 52, 26, 1, 807),
        (280, 56, 24, 1, 808),
        (306, 56, 18, -1, 809),
        (334, 56, 22, 1, 810),
        (382, 56, 26, -1, 811),
        (414, 56, 19, 1, 812),
        (442, 56, 28, -1, 813),
        # Tiny shorter tendrils off stalactites
        (64, 34, 10, 1, 814),
        (132, 34, 9, -1, 815),
        (326, 30, 12, 1, 816),
    ]
    for vx, vy, vlen, sw, soff in vines:
        _draw_moss_vine(cv, vx, vy, vlen, sw, soff)
        # Cute top moss drape hugging the timber beam above each vine
        for mx in range(-2, 3):
            if rng.random() < 0.78:
                cv.px(vx + mx, vy - 1, MOSS[3] if mx <= 0 else MOSS[2])
                cv.px(vx + mx, vy - 2, MOSS[4] if mx < 0 else MOSS[3])

    # -- Step 5: Tiny hanging brass lanterns with crisp Bayer-dithered golden halos --
    # All hang gracefully between y=66..86 (right above the y=115..208 open gameplay band!)
    lanterns = [
        (52, 52, 70),
        (120, 52, 66),
        (188, 52, 72),
        (294, 56, 74),
        (358, 56, 68),
        (426, 56, 73),
    ]
    for lx, cy0, ly in lanterns:
        _draw_hanging_lantern(cv, lx, cy0, ly)

    # -- Step 6: Juicy glowing tiny cyan mushroom clusters on mossy pillar ledges & bases --
    mushrooms = [
        (27, 169, 7, 4), (32, 170, 5, 3), (24, 171, 4, 2),
        (453, 169, 7, 4), (448, 170, 5, 3), (456, 171, 4, 2),
        (213, 162, 7, 4), (208, 163, 5, 3), (216, 164, 4, 2),
        (267, 162, 7, 4), (272, 163, 5, 3), (264, 164, 4, 2),
        (51, 203, 6, 4), (56, 205, 4, 2),
        (189, 204, 6, 3), (184, 205, 4, 2),
        (290, 204, 6, 3), (295, 205, 4, 2),
        (428, 204, 6, 3), (423, 205, 4, 2),
    ]
    for mx, my, mw, mh in mushrooms:
        _draw_glow_mushroom(cv, mx, my, mw, mh)

    for sx, sy, c in (
        (38, 126, TEAL[5]), (440, 120, AMETHYST[5]),
        (200, 118, AMETHYST[5]), (279, 122, TEAL[5]),
        (46, 37, AMETHYST[5]), (288, 37, TEAL[5]),
    ):
        cv.px_if_empty(sx, sy, c)

    cv.clean_binary_alpha()
    return cv


# ==============================================================================
# 3. BACKGROUND GROUND LAYER -- 480x64 Binary-Alpha Seamless Mine Floor
# ==============================================================================

def build_bg_cavern_ground() -> PixelCanvas:
    rng = random.Random(SEED + 900)
    cv = PixelCanvas(BG_W, GROUND_H, wrap_x=True, fill=TRANSPARENT)

    # -- Step 1: Crisp #1c1420 top stone lip (y=0..4) --
    # Subtle periodic cobblestone top-edge notches (y=0 has occasional 1px empty stone seams for organic charm & strict {0,255} alpha)
    curb_w = 16  # 480 / 16 = 30 exact curb stones!
    for ci in range(BG_W // curb_w):
        sx = ci * curb_w
        v_shift = (ih(ci, 0, SEED + 901) - 0.5) * 0.14
        for dx in range(curb_w):
            x = sx + dx
            is_seam = (dx == 0)
            if is_seam:
                # 1px organic stone joint dip at y=0 (leaves crisp binary alpha notch)
                cv.px(x, 0, TRANSPARENT)
                cv.px(x, 1, INK)
                cv.px(x, 2, INK)
                cv.px(x, 3, SLATE[0])
                cv.px(x, 4, INK)
            else:
                cv.px(x, 0, INK)
                # Bright upper-left lit bevel curb face (y=1..2)
                lt = 0.78 - (dx / float(curb_w)) * 0.24 + v_shift
                if dx in (1, 2):
                    lt += 0.12
                cv.px(x, 1, bayer_ramp(x, 1, max(0.25, min(0.98, lt)), SLATE))
                cv.px(x, 2, bayer_ramp(x, 2, max(0.18, min(0.88, lt - 0.18)), SLATE))
                cv.px(x, 3, bayer_ramp(x, 3, max(0.10, min(0.70, lt - 0.36)), SLATE))
                cv.px(x, 4, INK if dx % 5 != 3 else MID_ROCK[0])

    # Tiny cozy emerald moss cushions spilling slightly across selected curb stones
    for m_ci in (2, 7, 13, 18, 24, 28):
        mx0 = m_ci * curb_w + 2
        mw = 7 + (m_ci % 4)
        for dx in range(mw):
            x = mx0 + dx
            cv.px(x, 0, INK)
            cv.px(x, 1, MOSS[4] if dx < mw - 2 else MOSS[3])
            cv.px(x, 2, MOSS[3] if dx % 2 == 0 else MOSS[2])
            if dx in (1, 2, 4, 5) and dx < mw - 1:
                cv.px(x, 3, MOSS[1] if dx % 2 == 0 else MOSS[2])

    # -- Step 2: Worn cobbled slate-purple path band (y=5..17) --
    for y in range(5, 18):
        # Perspective-compressed cobblestone rows: (5..8), (9..12), (13..16), (17 edge)
        row_idx = (y - 5) // 4
        stone_w = 12 if row_idx == 0 else 15 if row_idx == 1 else 16  # all divide 480!
        offset = (row_idx * 7) % stone_w
        local_y = (y - 5) % 4
        for x in range(BG_W):
            sx = (x + offset) % BG_W
            si = sx // stone_w
            lx = sx % stone_w
            jitter = (ih(si, row_idx, SEED + 905) - 0.5) * 0.22
            # Subtle warm lantern pools centered under the mid-layer lanterns (52, 120, 188, 294, 358, 426)
            warm = 0.0
            for lxn in (52, 120, 188, 294, 358, 426):
                dl = abs(((x - lxn + 240) % BG_W) - 240)
                if dl < 28:
                    warm = max(warm, (1.0 - dl / 28.0) ** 1.5)
            if lx == 0 or local_y == 3:
                cv.px(x, y, MID_ROCK[0])
            else:
                bt = 0.42 + jitter + (0.14 if local_y == 0 else 0.04 if local_y == 1 else -0.10)
                if lx == 1:
                    bt += 0.08
                if lx == stone_w - 1:
                    bt -= 0.08
                col = bayer_ramp(x, y, max(0.08, min(0.92, bt)), SLATE)
                if warm > 0.28 and warm * 0.5 > bayer_t(x, y) and local_y < 2:
                    # Gentle dusty-warm bounce highlight on cobblestones
                    col = hx("#8f7d99") if bt > 0.48 else hx("#6e5e7d")
                cv.px(x, y, col)

    # -- Step 3: Embedded warm wooden mine-cart sleeper planks (20 exact, period=24px) --
    sleeper_p = 24  # 480 / 24 = 20 exact
    for si in range(BG_W // sleeper_p):
        bx = si * sleeper_p + 6
        wood_var = (ih(si, 3, SEED + 910) - 0.5) * 0.14
        for dy in range(9):  # y = 6..14
            y = 6 + dy
            # Subtle 2.5D perspective slant (leans slightly left toward back)
            slant = -(8 - dy) // 3
            px0 = bx + slant - 1
            pw = 8
            cv.px(px0 - 1, y, INK)
            cv.px(px0 + pw, y, INK)
            for dx in range(pw):
                if dy == 0:
                    cv.px(px0 + dx, y, INK)
                elif dy == 8:
                    cv.px(px0 + dx, y, OAK[0])
                else:
                    wt = 0.72 - (dx / float(pw)) * 0.34 - (dy / 14.0) * 0.16 + wood_var
                    if dx == 0:
                        wt += 0.12
                    if (dx + dy * 3 + si) % 7 == 0:
                        wt -= 0.10
                    cv.px(px0 + dx, y, bayer_ramp(px0 + dx, y, max(0.05, min(0.95, wt)), OAK))
        cv.hline(bx - 2, bx + 7, 15, INK)

    # -- Step 4: Twin faint steel mine-cart rails running seamlessly across all 480px --
    # Back rail: y=7..8
    for x in range(BG_W):
        glint = (x % 40 in (4, 5, 6, 7)) or (x % 60 in (24, 25))
        cv.px(x, 7, STEEL[4] if glint else STEEL[3])
        cv.px(x, 8, STEEL[1] if x % 8 != 0 else STEEL[0])
    # Front rail: y=12..14
    for x in range(BG_W):
        glint = (x % 48 in (10, 11, 12, 13, 14)) or (x % 80 in (46, 47))
        cv.px(x, 12, STEEL[5] if glint else STEEL[4])
        cv.px(x, 13, STEEL[2] if x % 6 != 0 else STEEL[3])
        cv.px(x, 14, INK)
    # Tiny iron spike rivets pinning rails to each sleeper
    for si in range(BG_W // sleeper_p):
        bx = si * sleeper_p + 6
        cv.px(bx - 1, 7, STEEL[5])
        cv.px(bx + 2, 7, STEEL[5])
        cv.px(bx + 1, 12, GOLD[4] if si % 3 == 0 else STEEL[5])
        cv.px(bx + 4, 12, STEEL[1])

    # -- Step 5: Scattered tiny quartz / jade / amethyst crystal pebbles on path edges --
    pebble_ramps = (QUARTZ, JADE, AMETHYST, GOLD)
    for i in range(42):
        px = (i * 11 + rng.randint(0, 7)) % BG_W
        py = rng.choice((4, 5, 6, 15, 16))
        rmp = pebble_ramps[i % 4] if i % 7 != 0 else QUARTZ
        if rng.random() < 0.45:
            # 3x2 sparkling pebble cluster
            cv.px(px, py, rmp[4])
            cv.px(px + 1, py, rmp[2])
            cv.px(px, py + 1, rmp[1])
            cv.px(px - 1, py + 1, INK)
        else:
            cv.px(px, py, rmp[5] if rng.random() < 0.5 else rmp[4])
            cv.px(px + 1, py, rmp[2])

    # -- Step 6: Overhanging beveled road-bed rim ledge (y=17..20) --
    for x in range(BG_W):
        cv.px(x, 17, INK)
        s_seg = (x // 20)
        lx = x % 20
        jv = (ih(s_seg, 17, SEED + 920) - 0.5) * 0.14
        if lx == 0:
            cv.px(x, 18, INK)
            cv.px(x, 19, INK)
        else:
            cv.px(x, 18, bayer_ramp(x, 18, 0.72 - lx * 0.015 + jv, SLATE))
            cv.px(x, 19, bayer_ramp(x, 19, 0.42 - lx * 0.012 + jv, MID_ROCK))
        cv.px(x, 20, INK)

    # -- Step 7: Rich dark rocky cross-section strata (y=21..63) --
    # Background dark mortar / bedrock fill first
    for y in range(21, GROUND_H):
        depth_t = (y - 21.0) / (GROUND_H - 21.0)
        for x in range(BG_W):
            n_s = wrap_noise2(x, y, BG_W, 16, 8, SEED + 930)
            n_f = wrap_noise2(x, y, BG_W, 6, 4, SEED + 931)
            # Periodic undulating geological strata waves
            wave = (
                2.5 * math.sin(2 * math.pi * 3 * x / BG_W + 0.5)
                + 1.6 * math.cos(2 * math.pi * 7 * x / BG_W - 0.4)
            )
            wy = y + wave
            if wy < 34:
                # Upper slate-indigo layer
                val = 0.42 + n_s * 0.24 + n_f * 0.12 - depth_t * 0.18
            elif wy < 48:
                # Mid warm-plum shale & mineral seam band
                band = 0.12 if int(wy) % 5 in (0, 1) else -0.06
                val = 0.28 + n_s * 0.22 + band
            else:
                # Deep abyssal basalt foundation
                val = 0.18 - (depth_t - 0.6) * 0.34 + n_s * 0.16
            cv.px(x, y, bayer_ramp(x, y, max(0.0, min(0.88, val)), MID_ROCK))

    # Sculpted bevelled stone boulder masonry courses in upper cross-section (y=21..39)
    courses = [
        (21, 9, 24, 0),   # 20 exact stones
        (30, 8, 30, 11),  # 16 exact stones
    ]
    for cy0, ch, cw, off in courses:
        num = BG_W // cw
        for bi in range(num):
            bx0 = (bi * cw + off) % BG_W
            bv = (ih(bi, cy0, SEED + 940) - 0.5) * 0.20
            has_crack = ih(bi, cy0 + 99, SEED + 941) > 0.58
            for dy in range(ch):
                y = cy0 + dy
                for dx in range(cw):
                    x = bx0 + dx
                    is_corner = (dx in (0, cw - 1) and dy in (0, ch - 1))
                    if dx == 0 or dy == ch - 1 or is_corner:
                        cv.px(x, y, INK)
                    elif dy == 0:
                        cv.px(x, y, bayer_ramp(x, y, max(0.2, min(0.92, 0.72 + bv - dx * 0.008)), MID_ROCK))
                    elif dx == 1:
                        cv.px(x, y, bayer_ramp(x, y, max(0.2, min(0.88, 0.64 + bv - dy * 0.03)), MID_ROCK))
                    elif dx == cw - 1 or dy == ch - 2:
                        cv.px(x, y, MID_ROCK[1])
                    else:
                        n_tex = wrap_noise2(x, y, BG_W, 8, 6, SEED + 942)
                        t = 0.44 + bv + (n_tex - 0.5) * 0.22 - (dy / float(ch)) * 0.18
                        cv.px(x, y, bayer_ramp(x, y, max(0.08, min(0.85, t)), MID_ROCK))
            if has_crack:
                cx_k = bx0 + cw // 2 + (bi % 5) - 2
                cv.px(cx_k, cy0 + 2, MID_ROCK[0])
                cv.px(cx_k + 1, cy0 + 3, MID_ROCK[0])
                cv.px(cx_k + 1, cy0 + 4, MID_ROCK[0])
                cv.px(cx_k + 2, cy0 + 5, MID_ROCK[1])

    # Organic fractured rocky basalt & shale cross-section strata (y=38..63 -- ZERO flat uniform boxes!)
    for bi in range(BG_W // 20):  # 24 exact periodic boulders across 480px
        bcx = bi * 20 + int((ih(bi, 50, SEED + 950) - 0.5) * 6)
        bcy = 50 + int(3.0 * math.sin(2 * math.pi * 4 * bcx / BG_W)) + (bi % 3 - 1) * 2
        brx = 9.0 + ih(bi, 51, SEED + 951) * 5.0
        bry = 4.6 + ih(bi, 52, SEED + 952) * 2.8
        bv = (ih(bi, 53, SEED + 953) - 0.5) * 0.14
        for dy in range(int(-bry - 1), int(bry + 2)):
            y = bcy + dy
            if y < 41 or y >= GROUND_H:
                continue
            for dx in range(int(-brx - 1), int(brx + 2)):
                nx, ny = dx / brx, dy / bry
                d2 = nx * nx + ny * ny
                if d2 <= 1.0:
                    x = bcx + dx
                    if d2 > 0.78:
                        cv.px(x, y, INK)
                    else:
                        fade = max(0.0, 0.34 - (y - 42) * 0.011 - nx * 0.10 - ny * 0.18 + bv)
                        cv.px(x, y, bayer_ramp(x, y, max(0.02, min(0.72, fade)), FAR_ROCK))
                        if ny < -0.52 and nx < 0.35 and y < 56:
                            cv.px(x, y, MID_ROCK[3] if y < 49 else MID_ROCK[2])

    for x in range(BG_W):
        sy = 42 + int(2.2 * math.sin(2 * math.pi * 3 * x / BG_W + 0.5) + 1.2 * math.cos(2 * math.pi * 8 * x / BG_W))
        cv.px(x, sy, MID_ROCK[3] if (x % 3 != 0) else MID_ROCK[2])
        cv.px(x, sy - 1, INK)
        for y in range(58, GROUND_H):
            vt = (y - 57.0) / 7.0
            if vt * 0.65 > bayer_t(x, y):
                cv.px(x, y, hx("#0e0b1a"))

    # -- Step 8: 4 bolted oak timber under-deck beam-heads (period=120px) --
    for ti in range(4):
        tx = ti * 120 + 54
        cv.rect(tx, 19, 10, 9, INK)
        cv.rect(tx + 1, 20, 8, 7, OAK[2])
        cv.hline(tx + 1, tx + 8, 20, OAK[4])
        cv.vline(tx + 1, 20, 26, OAK[3])
        cv.hline(tx + 1, tx + 8, 26, OAK[0])
        cv.rect(tx + 3, 22, 4, 3, OAK[1])
        cv.px(tx + 4, 23, OAK[3])
        for bx_r, by_r in ((tx + 2, 21), (tx + 7, 21), (tx + 2, 25), (tx + 7, 25)):
            cv.px(bx_r, by_r, STEEL[4])

    # -- Step 9: Buried glowing crystal/ore seams & tiny subterranean fossils in strata! --
    ore_pockets = [
        (34, 41, QUARTZ), (102, 43, AMETHYST), (156, 40, JADE),
        (214, 44, GOLD), (278, 41, TEAL), (336, 43, AMETHYST),
        (398, 40, GOLD), (452, 43, JADE),
        (76, 53, TEAL), (192, 54, AMETHYST), (312, 53, QUARTZ), (428, 54, GOLD),
    ]
    for ox, oy, rmp in ore_pockets:
        cv.px(ox - 2, oy, INK)
        cv.px(ox - 1, oy - 1, INK)
        cv.px(ox + 2, oy, INK)
        cv.px(ox + 1, oy + 1, INK)
        cv.px(ox - 1, oy, rmp[4])
        cv.px(ox, oy - 1, rmp[5] if oy < 50 else rmp[4])
        cv.px(ox, oy, rmp[3])
        cv.px(ox + 1, oy, rmp[2])
        cv.px(ox, oy + 1, rmp[1])
        cv.px(ox + 2, oy - 1, rmp[3])

    for fx, fy in ((130, 42), (372, 43)):
        spiral = [
            (-2, -1), (-1, -2), (0, -2), (1, -2), (2, -1),
            (2, 0), (2, 1), (1, 2), (0, 2), (-1, 1), (-1, 0), (0, -1), (1, 0), (0, 0),
        ]
        for dx, dy in spiral:
            cv.px(fx + dx, fy + dy, BONE[3] if dy < 0 else BONE[2])
        cv.px(fx, fy, BONE[1])

    # Varied organic dangling emerald moss clusters along the y=18 overhanging stone ledge!
    moss_drapes = [
        (20, (2, 4, 6, 3, 5, 2)),
        (90, (3, 5, 4, 2, 3, 6, 4, 2)),
        (164, (2, 3, 5, 7, 4, 2, 3)),
        (246, (3, 6, 4, 5, 2, 4, 3)),
        (316, (2, 4, 3, 6, 5, 2)),
        (404, (2, 5, 7, 4, 3, 5, 2, 1)),
    ]
    for mx, lens in moss_drapes:
        for dx, ln in enumerate(lens):
            if ln <= 0:
                continue
            for dy in range(ln):
                mc = MOSS[4] if dy == 0 else MOSS[3] if dy < ln - 1 else MOSS[2]
                cv.px(mx + dx, 18 + dy, mc)
            cv.px(mx + dx, 18 + ln, INK)
        if len(lens) >= 7:
            cv.px(mx + 2, 18 + lens[2] - 1, MOSS[5])

    cv.clean_binary_alpha()
    return cv


# ==============================================================================
# 4. SPRITE SHEET HELPERS (32x32 cells, strict margin [1..30], #1c1420 outline)
# ==============================================================================

def _new_cell() -> PixelCanvas:
    return PixelCanvas(CELL, CELL, wrap_x=False, fill=TRANSPARENT)


def _draw_faceted_rock(
    cv: PixelCanvas,
    pts: Sequence[tuple[float, float]],
    ramp: Sequence[RGBA],
    cx: float,
    cy: float,
    seed_off: int,
    moss_top: bool = False,
) -> None:
    """Draw a rich angular cavern boulder w/ upper-left key lighting & crisp facets."""
    tmp = _new_cell()
    def rock_fn(x: int, y: int) -> RGBA:
        # Quantized directional facets for crisp hand-pixelled rock planes
        dx = (x - cx) / 11.0
        dy = (y - cy) / 8.0
        n = ih(x // 3, y // 3, SEED + seed_off)
        plane = -dx * 0.42 - dy * 0.56 + (n - 0.5) * 0.24
        # Snap slightly toward crisp facet steps
        t = 0.50 + plane * 0.78
        if y >= 26:
            t -= 0.22
        return bayer_ramp(x, y, max(0.05, min(0.95, t)), ramp)
    tmp.poly(pts, rock_fn)

    # Carve 2 subtle dark facet crease lines
    arr_a = tmp.arr[:, :, 3] > 127
    for y in range(2, 28):
        for x in range(2, 30):
            if not arr_a[y, x]:
                continue
            # Top-left bright bevel highlight inside rock
            if not arr_a[y - 1, x] and x < cx + 5:
                tmp.px(x, y, ramp[min(len(ramp) - 1, 4)])
            # Subtle mossy cap pillows
            if moss_top and not arr_a[y - 1, x] and y < 24 and ih(x // 2, y, SEED + seed_off + 7) > 0.28:
                tmp.px(x, y, MOSS[4] if x < cx + 2 else MOSS[3])
                if arr_a[y + 1, x]:
                    tmp.px(x, y + 1, MOSS[3] if x < cx + 1 else MOSS[2])
                if arr_a[y + 2, x] and ih(x, y, SEED + seed_off + 9) > 0.52:
                    tmp.px(x, y + 2, MOSS[1])
    tmp.apply_outline(INK)
    cv.blit(tmp)


def _enforce_ground_y(cv: PixelCanvas, target_y: int = GROUND_Y) -> None:
    """Shift cell vertically if needed and ensure a crisp grounded #1c1420 base at target_y."""
    ys = np.where(cv.arr[:, :, 3] > 127)[0]
    if len(ys) == 0:
        return
    cur_max = int(ys.max())
    dy = target_y - cur_max
    if dy != 0:
        shifted = np.zeros_like(cv.arr)
        for y in range(CELL):
            ny = y + dy
            if 0 <= ny < CELL:
                shifted[ny] = cv.arr[y]
        cv.arr = shifted
    # Guarantee every opaque pixel on target_y is crisp INK
    mask = cv.arr[target_y, :, 3] > 127
    cv.arr[target_y, mask] = INK


def _center_cell(cv: PixelCanvas) -> None:
    """Center sprite bounding box cleanly inside [2..29] x [2..29]."""
    ys, xs = np.where(cv.arr[:, :, 3] > 127)
    if len(xs) == 0:
        return
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    cx = (x0 + x1) * 0.5
    cy = (y0 + y1) * 0.5
    dx = int(round(15.5 - cx))
    dy = int(round(15.5 - cy))
    # Keep strictly within [1..30]
    dx = max(1 - x0, min(30 - x1, dx))
    dy = max(1 - y0, min(30 - y1, dy))
    if dx != 0 or dy != 0:
        shifted = np.zeros_like(cv.arr)
        shifted[y0 + dy:y1 + dy + 1, x0 + dx:x1 + dx + 1] = cv.arr[y0:y1 + 1, x0:x1 + 1]
        cv.arr = shifted


# ==============================================================================
# ROW 0: FLOOR PROPS (Frames 0..7, bottom #1c1420 outline strictly at y=29)
# ==============================================================================

def sprite_00_quartz_vein() -> PixelCanvas:
    """0: quartz_vein -- Dark slate boulder studded w/ sharp sparkling ice-white/sky-blue quartz."""
    cv = _new_cell()
    # Back flanking crystal spires first
    draw_crystal_prism(cv, 11, 20, 6, 8, 3.0, QUARTZ, tip_frac=0.34, rim_outline=INK)
    draw_crystal_prism(cv, 21, 20, 26, 9, 2.9, QUARTZ, tip_frac=0.34, rim_outline=INK)
    # Tall heroic center-left spire
    draw_crystal_prism(cv, 15, 20, 14, 3, 3.8, QUARTZ, tip_frac=0.30, rim_outline=INK)
    # Chunky faceted dark slate boulder
    boulder = [
        (4, 28), (3, 23), (6, 17), (12, 15), (20, 15), (26, 18), (28, 23), (27, 28),
    ]
    _draw_faceted_rock(cv, boulder, SLATE, 15.5, 22.0, seed_off=1001)
    # Foreground jutting sharp quartz prisms anchored into rock socket
    draw_crystal_prism(cv, 19, 24, 23, 12, 3.0, QUARTZ, tip_frac=0.32, rim_outline=INK)
    draw_crystal_prism(cv, 11, 25, 8, 16, 2.4, QUARTZ, tip_frac=0.36, rim_outline=INK)
    draw_crystal_prism(cv, 15, 26, 15, 19, 2.0, QUARTZ, tip_frac=0.38, rim_outline=INK)
    # Subtle socket contact shadow & pale sky reflection specks on rock
    cv.px(12, 26, SLATE[0])
    cv.px(18, 25, SLATE[0])
    cv.px(13, 18, QUARTZ[3])
    cv.px(22, 23, QUARTZ[2])
    # Crisp ice-white star sparkle
    draw_sparkle(cv, 19, 5, QUARTZ[5], QUARTZ[3], size=1)
    cv.px(4, 13, QUARTZ[5])
    _enforce_ground_y(cv)
    return cv


def sprite_01_jade_vein() -> PixelCanvas:
    """1: jade_vein -- Mossy cavern rock studded w/ vibrant emerald-jade hexagonal crystals."""
    cv = _new_cell()
    # Back jade prisms
    draw_crystal_prism(cv, 12, 20, 8, 7, 3.2, JADE, tip_frac=0.28, rim_outline=INK)
    draw_crystal_prism(cv, 17, 19, 18, 4, 3.8, JADE, tip_frac=0.26, rim_outline=INK)
    draw_crystal_prism(cv, 22, 21, 27, 11, 2.8, JADE, tip_frac=0.30, rim_outline=INK)
    # Broad mossy cavern boulder
    boulder = [
        (3, 28), (3, 22), (7, 17), (14, 15), (21, 16), (26, 19), (28, 24), (27, 28),
    ]
    _draw_faceted_rock(cv, boulder, MID_ROCK, 15.0, 22.0, seed_off=1002, moss_top=True)
    # Rich lush moss pillow patches draped on left & center rock edge
    for mx, my in ((6, 19), (7, 19), (8, 20), (14, 18), (15, 18), (22, 20), (23, 21)):
        cv.px(mx, my, MOSS[4])
        cv.px(mx, my + 1, MOSS[2])
    # Foreground vibrant emerald-jade hexagonal prisms
    draw_crystal_prism(cv, 13, 26, 10, 14, 2.9, JADE, tip_frac=0.28, rim_outline=INK)
    draw_crystal_prism(cv, 21, 26, 23, 15, 2.6, JADE, tip_frac=0.30, rim_outline=INK)
    draw_crystal_prism(cv, 17, 27, 17, 20, 2.1, JADE, tip_frac=0.32, rim_outline=INK)
    # Cute tiny jade bounce highlights & sparkle
    draw_sparkle(cv, 24, 6, JADE[5], JADE[3], size=1)
    cv.px(5, 12, JADE[4])
    _enforce_ground_y(cv)
    return cv


def sprite_02_amethyst_vein() -> PixelCanvas:
    """2: amethyst_vein -- Deep violet rock cluster bursting w/ luminous amethyst spires."""
    cv = _new_cell()
    # Dynamic fan crown of 6 royal amethyst spires
    draw_crystal_prism(cv, 9, 21, 4, 11, 2.7, AMETHYST, tip_frac=0.34, rim_outline=INK)
    draw_crystal_prism(cv, 23, 21, 28, 11, 2.7, AMETHYST, tip_frac=0.34, rim_outline=INK)
    draw_crystal_prism(cv, 12, 19, 9, 5, 3.1, AMETHYST, tip_frac=0.30, rim_outline=INK)
    draw_crystal_prism(cv, 20, 19, 23, 6, 3.0, AMETHYST, tip_frac=0.30, rim_outline=INK)
    draw_crystal_prism(cv, 16, 19, 16, 2, 3.8, AMETHYST, tip_frac=0.28, rim_outline=INK)
    # Deep violet-indigo mineral matrix rock
    violet_rock = [hx("#1d1330"), hx("#2d1d4a"), hx("#422b69"), hx("#5b3f8a"), hx("#7a5cad"), hx("#9d82cc")]
    boulder = [
        (4, 28), (3, 23), (7, 18), (15, 16), (23, 18), (28, 23), (27, 28),
    ]
    _draw_faceted_rock(cv, boulder, violet_rock, 15.5, 22.5, seed_off=1003)
    # Front protruding glowing amethyst cluster
    draw_crystal_prism(cv, 14, 26, 12, 16, 2.6, AMETHYST, tip_frac=0.32, rim_outline=INK)
    draw_crystal_prism(cv, 19, 26, 21, 17, 2.5, AMETHYST, tip_frac=0.32, rim_outline=INK)
    # Tiny glowing druzy pips on matrix rock
    for gx, gy in ((7, 24), (8, 25), (24, 24), (16, 25)):
        cv.px(gx, gy, AMETHYST[4])
    draw_sparkle(cv, 12, 3, AMETHYST[5], AMETHYST[3], size=1)
    cv.px(26, 7, AMETHYST[5])
    _enforce_ground_y(cv)
    return cv


def sprite_03_stargold_vein() -> PixelCanvas:
    """3: stargold_vein -- Obsidian-slate boulder laced w/ gleaming warm golden star-ore nuggets."""
    cv = _new_cell()
    # Heavy angular obsidian-slate boulder (taller, bold faceted silhouette)
    boulder = [
        (4, 28), (3, 21), (6, 13), (12, 8), (19, 8), (25, 12), (28, 19), (28, 25), (26, 28),
    ]
    _draw_faceted_rock(cv, boulder, OBSIDIAN, 15.0, 18.5, seed_off=1004)
    # Secondary jagged obsidian shoulder ridge for volcanic depth
    ridge = [(11, 20), (14, 11), (20, 12), (24, 21), (18, 25)]
    cv.poly(ridge, lambda x, y: bayer_ramp(x, y, max(0.1, min(0.85, 0.55 - (x - 14) * 0.05 - (y - 12) * 0.03)), OBSIDIAN))
    cv.line(11, 20, 14, 11, OBSIDIAN[4])
    cv.line(14, 11, 20, 12, OBSIDIAN[5])
    cv.line(20, 12, 24, 21, OBSIDIAN[0])

    # Snaking molten-gold veins etched into obsidian fissures
    for vx0, vy0, vx1, vy1 in (
        (7, 23, 13, 16), (13, 16, 21, 17), (15, 24, 22, 21), (10, 13, 16, 10),
    ):
        cv.line(vx0, vy0, vx1, vy1, GOLD[2])
        cv.px((vx0 + vx1) // 2, (vy0 + vy1) // 2, GOLD[4])

    # Chunky gleaming protruding golden star-ore nuggets!
    nuggets = [
        # (cx, cy, rx, ry)
        (11, 12, 3.6, 3.2),
        (20, 15, 3.2, 2.8),
        (8, 22, 3.0, 2.5),
        (16, 22, 3.5, 2.9),
        (24, 23, 2.5, 2.2),
        (17, 10, 2.3, 2.0),
    ]
    for ncx, ncy, rx, ry in nuggets:
        ntmp = _new_cell()
        def g_fn(x: int, y: int, nx: float, ny: float) -> RGBA:
            val = 0.62 - nx * 0.30 - ny * 0.34
            return bayer_ramp(x, y, max(0.08, min(0.99, val)), GOLD)
        ntmp.ellipse(ncx, ncy, rx, ry, g_fn)
        ntmp.px_if_filled(int(ncx - rx * 0.35), int(ncy - ry * 0.35), GOLD[6])
        ntmp.apply_outline(INK)
        cv.blit(ntmp)

    # Crown angular golden star-ore cluster popping off upper-left boulder rim
    draw_crystal_prism(cv, 13, 12, 8, 4, 2.3, GOLD, tip_frac=0.44, rim_outline=INK)
    draw_crystal_prism(cv, 14, 11, 15, 4, 2.1, GOLD, tip_frac=0.46, rim_outline=INK)
    # Sharp radiant 4-point star sparkle
    draw_sparkle(cv, 23, 6, GOLD[6], GOLD[4], size=2)
    draw_sparkle(cv, 6, 15, GOLD[6], GOLD[4], size=1)
    _enforce_ground_y(cv)
    return cv


def sprite_04_lucky_geode() -> PixelCanvas:
    """4: lucky_geode -- Cracked round geode revealing glittering amethyst & gold hollow interior."""
    cv = _new_cell()
    tmp = _new_cell()
    cx, cy = 15.5, 17.5

    # Outer rough round banded stone geode shell w/ stable flat-grounded resting base (y=28 -> INK y=29)
    for y in range(6, 29):
        for x in range(4, 28):
            ang = math.atan2(y - cy, x - cx)
            wob = 0.72 * math.sin(ang * 5.0 + 0.6) + 0.40 * math.cos(ang * 8.0)
            rx, ry = 10.6 + wob, 10.2 + wob * 0.6
            nx, ny = (x - cx) / rx, (y - cy) / ry
            d2 = nx * nx + ny * ny
            if (d2 <= 1.0 or (25 <= y <= 28 and 8 <= x <= 23 and d2 <= 1.18)) and y <= 28:
                ntex = ih(x // 2, y // 2, SEED + 1005)
                val = 0.48 - nx * 0.28 - ny * 0.30 + (ntex - 0.5) * 0.22 - (0.14 if y >= 27 else 0.0)
                tmp.px(x, y, bayer_ramp(x, y, max(0.08, min(0.90, val)), STONE_WARM))

    # Jagged cracked front opening showing layered white-chalcedony agate band + sparkling hollow cave!
    ocx, ocy = 14.5, 17.2
    for y in range(7, 27):
        for x in range(5, 25):
            ang = math.atan2(y - ocy, x - ocx)
            jag = 1.05 * math.sin(ang * 6.0 - 0.5) + 0.55 * math.cos(ang * 11.0 + 0.3)
            dx = (x - ocx) / (7.6 + jag * 0.7)
            dy = (y - ocy) / (7.9 + jag * 0.7)
            d = math.hypot(dx, dy)
            if d <= 1.0:
                if d > 0.86:
                    # Dark cracked rim border
                    tmp.px(x, y, INK)
                elif d > 0.69:
                    # Pale creamy-lavender banded chalcedony agate ring!
                    c_band = CREAM[4] if d > 0.78 else AMETHYST[4]
                    if dx > 0.35 and dy > 0.25:
                        c_band = CREAM[2] if d > 0.78 else AMETHYST[3]
                    tmp.px(x, y, c_band)
                else:
                    # Deep hollow glittering amethyst druzy cave interior (inverted lighting: dark upper-left!)
                    druzy = ih(x, y, SEED + 1055)
                    depth = (1.0 - d / 0.69)
                    if druzy > 0.80:
                        tmp.px(x, y, GOLD[5] if (x + y) % 3 == 0 else AMETHYST[5])
                    elif druzy > 0.56:
                        tmp.px(x, y, AMETHYST[3] if depth < 0.6 else AMETHYST[2])
                    else:
                        t_in = 0.08 + (1.0 - depth) * 0.44 + dx * 0.14 + dy * 0.12
                        tmp.px(x, y, bayer_ramp(x, y, max(0.0, min(0.85, t_in)), AMETHYST))

    # Tiny faceted amethyst & gold tooth crystals lining the inner cavity rim
    for tx, ty, col in (
        (10, 14, AMETHYST[5]), (12, 11, AMETHYST[4]), (17, 12, GOLD[4]),
        (19, 15, AMETHYST[4]), (19, 20, GOLD[5]), (16, 22, AMETHYST[5]),
        (11, 21, GOLD[4]), (10, 17, AMETHYST[4]),
    ):
        tmp.px(tx, ty, col)

    # Hero lucky GOLDEN CRYSTAL HEART / STAR GEM gleaming inside the hollow center!
    for gx, gy, gc in (
        (13, 16, GOLD[5]), (15, 16, GOLD[4]),
        (12, 17, GOLD[5]), (13, 17, GOLD[6]), (14, 17, GOLD[5]), (15, 17, GOLD[4]), (16, 17, GOLD[3]),
        (13, 18, GOLD[4]), (14, 18, GOLD[5]), (15, 18, GOLD[3]),
        (14, 19, GOLD[2]),
    ):
        tmp.px(gx, gy, gc)

    tmp.apply_outline(INK)
    cv.blit(tmp)

    # Cute tiny golden crack-glint radiating outside the rim
    draw_sparkle(cv, 8, 7, GOLD[6], GOLD[4], size=1)
    draw_sparkle(cv, 24, 10, AMETHYST[5], AMETHYST[3], size=1)
    _enforce_ground_y(cv)
    return cv


def sprite_05_crystal_spring() -> PixelCanvas:
    """5: crystal_spring -- Low mossy stone basin brimming w/ glowing turquoise hot-spring water."""
    cv = _new_cell()
    tmp = _new_cell()

    # Back rim stones framing the oval pool
    back_stones = [
        (7, 17, 4.2, 3.2), (12, 15, 4.5, 3.0), (18, 15, 4.6, 3.0), (24, 17, 4.2, 3.2),
    ]
    for sx, sy, rx, ry in back_stones:
        tmp.ellipse(sx, sy, rx, ry, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.15, min(0.92, 0.54 - nx * 0.28 - ny * 0.32)), SLATE))

    # Brimming stone basin lower wall
    tmp.ellipse(15.5, 22.5, 12.6, 6.2, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.08, min(0.82, 0.40 - nx * 0.25 - ny * 0.30)), SLATE))
    # Carve masonry boulder seams along front curved basin wall
    for sx in (8, 14, 21):
        tmp.vline(sx, 23, 27, SLATE[0])
        tmp.px(sx + 1, 24, SLATE[4])

    # Lush mossy rim cushions draping over basin lip
    for mx, my, rx, ry in ((6, 17, 2.8, 1.8), (11, 14, 2.5, 1.4), (20, 14, 2.6, 1.5), (25, 18, 2.6, 1.8), (10, 23, 2.2, 1.5), (22, 23, 2.3, 1.5)):
        tmp.ellipse(mx, my, rx, ry, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.2, min(0.95, 0.68 - nx * 0.22 - ny * 0.35)), MOSS))

    # Glowing turquoise hot-spring water oval surface!
    def water_fn(x: int, y: int, nx: float, ny: float) -> RGBA:
        d = math.hypot(nx, ny)
        # Radiant bioluminescent turquoise core
        t = 0.90 - d * 0.42 - ny * 0.14
        return bayer_ramp(x, y, max(0.28, min(0.99, t)), TEAL)
    tmp.ellipse(15.5, 19.2, 9.6, 3.8, water_fn)

    # Crisp dark inner lip where water meets back stones
    for x in range(7, 25):
        nx = (x - 15.5) / 9.6
        if abs(nx) < 0.98:
            wy = int(round(19.2 - 3.8 * math.sqrt(1.0 - nx * nx)))
            tmp.px(x, wy - 1, INK_WARM)

    # Tiny bright white-aqua concentric ripple arcs & water sparkle
    for rx, ry in ((12, 18), (13, 18), (14, 18), (18, 20), (19, 20), (20, 20), (11, 20), (15, 19), (16, 19)):
        tmp.px(rx, ry, TEAL[5])
    tmp.px(16, 18, (255, 255, 255, 255))

    # Front rim boulders tucking cleanly around bottom curve of water
    for sx, sy, rx, ry in ((6, 21, 3.2, 2.2), (11, 24, 3.6, 2.2), (17, 24, 3.8, 2.2), (23, 23, 3.4, 2.2), (26, 21, 2.8, 2.0)):
        tmp.ellipse(sx, sy, rx, ry, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.12, min(0.86, 0.46 - nx * 0.25 - ny * 0.30)), SLATE))
    # Tiny moss drapes hanging down front basin stones
    for mx, my in ((9, 23), (10, 24), (21, 23), (22, 24), (22, 25)):
        tmp.px(mx, my, MOSS[4] if my == 23 else MOSS[2])

    # Tiny flanking glowing crystal clusters perched on the basin shoulders
    draw_crystal_prism(tmp, 6, 17, 4, 10, 2.0, TEAL, tip_frac=0.35, rim_outline=INK)
    draw_crystal_prism(tmp, 25, 17, 27, 11, 1.9, AMETHYST, tip_frac=0.35, rim_outline=INK)

    # Flatten bottom nicely at y=28 before outline puts INK at y=29
    for x in range(CELL):
        tmp.erase(x, 29)
        tmp.erase(x, 30)
    tmp.apply_outline(INK)
    cv.blit(tmp)

    # Gentle rising cozy hot-spring steam wisps above water (strictly binary alpha!)
    for wx, wy, wc in (
        (12, 13, TEAL[4]), (11, 11, TEAL[5]), (12, 9, TEAL[5]), (11, 7, TEAL[4]),
        (19, 12, TEAL[4]), (20, 10, TEAL[5]), (19, 8, TEAL[5]),
        (15, 11, TEAL[5]), (16, 9, TEAL[4]),
    ):
        cv.px_if_empty(wx, wy, wc)

    _enforce_ground_y(cv)
    return cv


def sprite_06_sleepy_mole() -> PixelCanvas:
    """6: sleepy_mole -- Adorable cozy mole w/ brass round glasses & yellow miner helmet, waving!"""
    cv = _new_cell()
    tmp = _new_cell()

    # -- Raised cheering/waving paw on the right side (x=22..28, y=11..18) w/ crisp 3 little claws! --
    paw_r = _new_cell()
    paw_r.ellipse(23.5, 16.8, 2.3, 2.2, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.25, min(0.95, 0.72 - nx * 0.2 - ny * 0.25)), MOLE_FUR))
    paw_r.ellipse(25.2, 14.0, 2.5, 2.1, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.32, min(0.95, 0.78 - nx * 0.2 - ny * 0.2)), PINK))
    for cx_c, cy_c in ((23, 12), (25, 11), (27, 12)):
        paw_r.px(cx_c, cy_c, CREAM[5])
    paw_r.apply_outline(INK)
    tmp.blit(paw_r)

    # -- Plump chubby velvety brown-taupe mole body & head peeking from mound --
    tmp.ellipse(14.8, 17.8, 7.6, 8.2, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.10, min(0.92, 0.56 - nx * 0.26 - ny * 0.24)), MOLE_FUR))
    # Soft cream-tan cozy belly/tummy & snout patch
    tmp.ellipse(14.8, 21.2, 4.6, 3.5, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.45, min(0.98, 0.82 - nx * 0.16 - ny * 0.2)), CREAM))
    tmp.ellipse(14.8, 18.2, 3.3, 2.1, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.55, min(0.98, 0.86 - ny * 0.2)), MOLE_FUR))

    # -- Cute tiny pink mole nose & cozy happy smile --
    tmp.hline(14, 15, 17, PINK[3])
    tmp.px(14, 17, PINK[4])
    tmp.px(15, 18, PINK[2])
    tmp.px(13, 19, INK_WARM)
    tmp.px(14, 20, INK_WARM)
    tmp.px(15, 20, INK_WARM)
    tmp.px(16, 19, INK_WARM)

    # -- Rosy cozy cheeks --
    tmp.px(9, 18, PINK[3])
    tmp.px(20, 18, PINK[3])

    # -- Distinct dark brow shadow directly below helmet visor so round brass glasses POP! --
    tmp.hline(8, 21, 12, MOLE_FUR[0])

    # -- Tiny round BRASS WIRE GLASSES (4x4 crisp oval frame w/ pale sky-tinted lens gleam & dark eye!) --
    for gx in (11, 18):
        # Round brass wire rim
        for dx, dy in ((-1, -1), (0, -2), (1, -1), (-2, 0), (2, 0), (-1, 1), (0, 1), (1, 1)):
            c_br = GOLD[4] if dy <= 0 and dx <= 0 else GOLD[3] if dy <= 0 else GOLD[2]
            tmp.px(gx + dx, 15 + dy, c_br)
        # Pale cozy glass lens tint + crisp dark friendly eye inside!
        tmp.rect(gx - 1, 14, 3, 2, QUARTZ[4])
        tmp.px(gx - 1, 14, (255, 255, 255, 255))
        tmp.px(gx, 15, INK)
        tmp.px(gx + 1, 15, QUARTZ[3])
        tmp.px(gx, 14, INK)
    # Crisp brass nose bridge between the two round lenses
    tmp.hline(13, 16, 15, GOLD[3])
    tmp.hline(14, 15, 14, GOLD[5])

    # -- Bright cheerful YELLOW MINER'S HARD-HAT HELMET + GLOWING WARM HEADLAMP (lifted 1px cleanly!) --
    helm = _new_cell()
    helm.ellipse(14.8, 8.6, 7.2, 4.6, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.24, min(0.99, 0.72 - nx * 0.26 - ny * 0.34)), GOLD) if y <= 10 else TRANSPARENT)
    for y in range(4, 9):
        helm.px(14, y, GOLD[5])
        helm.px(15, y, GOLD[4])
    helm.hline(7, 23, 10, GOLD[4])
    helm.hline(7, 23, 11, GOLD[2])
    helm.hline(8, 14, 10, GOLD[5])
    # Warm round brass headlamp bezel cradling glowing pale-gold lens!
    helm.ellipse(14.8, 7.8, 2.1, 1.9, COPPER[2])
    helm.rect(14, 7, 2, 2, GOLD[6])
    helm.px(14, 7, (255, 255, 255, 255))
    helm.px(15, 8, GOLD[5])
    helm.apply_outline(INK)
    tmp.blit(helm)

    # -- Cozy dark-earth dirt mound at bottom (y=21..28, flattened bottom row -> INK at y=29) --
    mound = _new_cell()
    def dirt_fn(x: int, y: int, nx: float, ny: float) -> RGBA:
        if y > 28:
            return TRANSPARENT
        n = ih(x, y, SEED + 1006)
        val = 0.56 - nx * 0.24 - ny * 0.28 + (n - 0.5) * 0.28
        return bayer_ramp(x, y, max(0.05, min(0.95, val)), DIRT)
    mound.ellipse(15.5, 27.5, 11.8, 6.2, dirt_fn)
    # Clumpy scalloped dirt-rim tufts along the top of the mound
    for cx_d, cy_d, r_d in ((7, 24, 2.2), (11, 23, 2.3), (15, 23, 2.4), (19, 23, 2.3), (23, 24, 2.2)):
        mound.ellipse(cx_d, cy_d, r_d, 1.8, dirt_fn)
    # Tiny scattered quartz/slate pebbles inside dirt mound
    for px_d, py_d, pc in ((9, 26, SLATE[4]), (17, 25, QUARTZ[4]), (22, 26, SLATE[3]), (13, 27, DIRT[4])):
        mound.px(px_d, py_d, pc)
    mound.apply_outline(INK)
    tmp.blit(mound)

    # -- Left tiny pink resting paw draped over dirt mound rim --
    paw_l = _new_cell()
    paw_l.ellipse(10.0, 22.0, 2.2, 1.7, lambda x, y, nx, ny: PINK[4] if ny < 0 else PINK[2])
    paw_l.px(9, 23, CREAM[4])
    paw_l.px(10, 23, CREAM[4])
    paw_l.px(11, 23, CREAM[4])
    paw_l.apply_outline(INK)
    tmp.blit(paw_l)

    tmp.apply_outline(INK)
    cv.blit(tmp)

    # Tiny cozy cheerful twinkle beside headlamp & waving paw!
    cv.px(27, 11, GOLD[5])
    cv.px(28, 12, GOLD[4])
    cv.px(14, 3, GOLD[5])
    _enforce_ground_y(cv)
    return cv


def sprite_07_cave_frog() -> PixelCanvas:
    """7: cave_frog -- Cute shy glowing cyan-jade crystal cave frog perched on spotted violet mushroom."""
    cv = _new_cell()

    # -- Plump spotted violet cave mushroom (base y=15..28 -> grounded at y=29) --
    mush = _new_cell()
    # Curved cream mushroom stem
    for y in range(20, 29):
        t = (y - 20.0) / 8.0
        hw = 3.2 + 1.6 * (t ** 1.4)
        scx = 15.8 - 0.6 * math.sin(t * math.pi)
        for x in range(int(scx - hw), int(scx + hw + 1)):
            u = (x - scx) / hw
            c = bayer_ramp(x, y, max(0.18, min(0.98, 0.72 - u * 0.34 - (0.28 if y <= 21 else 0.0))), CREAM)
            mush.px(x, y, c)
    # Tiny emerald moss tufts hugging base of stem
    for mx, my, rx, ry in ((11, 27, 2.4, 1.5), (20, 27, 2.5, 1.5), (15, 28, 2.6, 1.2)):
        mush.ellipse(mx, my, rx, ry, lambda x, y, nx, ny: MOSS[4] if ny < 0 else MOSS[2])

    # Plump pale-lavender mushroom gills underside
    mush.ellipse(15.5, 20.4, 9.6, 2.6, lambda x, y, nx, ny: AMETHYST[4] if (x % 2 == 0) else AMETHYST[2])

    # Broad dome violet cave mushroom cap
    def cap_fn(x: int, y: int, nx: float, ny: float) -> RGBA:
        if y > 20:
            return TRANSPARENT
        val = 0.56 - nx * 0.24 - ny * 0.32
        return bayer_ramp(x, y, max(0.08, min(0.95, val)), AMETHYST)
    mush.ellipse(15.5, 19.6, 11.2, 6.4, cap_fn)

    # Glowing pale lavender-cream mushroom cap spots!
    for sx, sy, sr in ((8.5, 17.5, 1.5), (13.0, 16.0, 1.3), (20.5, 16.5, 1.8), (23.8, 18.6, 1.1), (16.5, 18.5, 1.4)):
        mush.ellipse(sx, sy, sr, sr * 0.85, lambda x, y, nx, ny: AMETHYST[5] if ny <= 0 else CREAM[4])

    for x in range(CELL):
        mush.erase(x, 29)
    mush.apply_outline(INK)
    cv.blit(mush)

    # -- Cute shy glowing cyan-jade crystal cave frog perched atop the mushroom cap (y=5..16) --
    frog = _new_cell()
    # Folded little side frog haunches / hind legs
    frog.ellipse(10.5, 13.0, 3.0, 2.3, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.18, min(0.95, 0.56 - nx * 0.25 - ny * 0.25)), TEAL))
    frog.ellipse(20.5, 13.0, 3.0, 2.3, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.15, min(0.90, 0.44 - nx * 0.25 - ny * 0.25)), TEAL))
    # Cute webbed little front toes gripping the mushroom cap
    for tx in (11, 12, 13, 18, 19, 20):
        frog.px(tx, 15, TEAL[4] if tx < 15 else TEAL[3])

    # Chubby rounded glowing frog body & head
    frog.ellipse(15.5, 11.2, 5.4, 4.2, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.22, min(0.98, 0.68 - nx * 0.24 - ny * 0.28)), TEAL))
    # Soft pale luminous mint-cream tummy
    frog.ellipse(15.5, 13.2, 3.2, 1.9, lambda x, y, nx, ny: TEAL[5] if ny <= 0 else TEAL[4])

    # Prominent adorable frog eye-bumps on top-left and top-right!
    for ex in (12.4, 18.6):
        frog.ellipse(ex, 7.6, 2.3, 2.2, lambda x, y, nx, ny: TEAL[4] if ny < 0 else TEAL[3])
    # Big glossy shy golden-ringed dark eyes w/ bright white specular pixel!
    for ex in (12, 19):
        frog.rect(ex - 1, 7, 2, 2, INK)
        frog.px(ex - 1, 7, (255, 255, 255, 255))
        frog.px(ex, 8, GOLD[4])
    # Cute shy tiny rosy blush cheeks & gentle tiny curved smile (not open dark block!)
    frog.px(10, 10, PINK[3])
    frog.px(11, 10, PINK[4])
    frog.px(20, 10, PINK[4])
    frog.px(21, 10, PINK[3])
    frog.px(14, 10, INK_WARM)
    frog.px(15, 11, INK_WARM)
    frog.px(16, 11, INK_WARM)
    frog.px(17, 10, INK_WARM)
    # Subtle glowing crystal ridge highlights on frog shoulders
    frog.px(12, 12, TEAL[5])
    frog.px(19, 12, TEAL[5])

    # Adorable tiny luminous crystal crown-spike nub sprouting between frog's ears!
    frog.px(15, 5, TEAL[5])
    frog.px(16, 5, (255, 255, 255, 255))
    frog.px(15, 6, TEAL[4])
    frog.px(16, 6, TEAL[4])
    frog.px(15, 4, TEAL[5])

    frog.apply_outline(INK)
    cv.blit(frog)

    # Tiny glowing crystal spore floats around the mushroom & frog
    draw_sparkle(cv, 6, 9, TEAL[5], TEAL[3], size=1)
    cv.px(26, 10, TEAL[5])
    cv.px(25, 6, AMETHYST[5])
    _enforce_ground_y(cv)
    return cv


# ==============================================================================
# ROW 1: PICKAXES (8..11) & RELICS PART 1 (12..15) -- Centered inside 32x32
# ==============================================================================

def _draw_pick_handle(cv: PixelCanvas, ramp: Sequence[RGBA], wrap_col: RGBA | None = None, pommel: RGBA | None = None) -> None:
    """Crisp 45-deg diagonal RPG pickaxe handle from (6, 25) to (21, 10)."""
    for i in range(16):
        x = 6 + i
        y = 25 - i
        # 2-3px wide diagonal shaft: bright upper-left edge, deep bottom-right edge
        cv.px(x - 1, y, ramp[4])
        cv.px(x, y, ramp[3] if i % 3 != 0 else ramp[2])
        cv.px(x, y + 1, ramp[1])
        if wrap_col is not None and i in (3, 5, 7):
            cv.px(x - 1, y, wrap_col)
            cv.px(x, y, wrap_col)
    if pommel is not None:
        cv.rect(4, 25, 3, 3, pommel)
        cv.px(4, 25, GOLD[6] if pommel == GOLD[4] else SILVER[5])


def sprite_08_pick_copper() -> PixelCanvas:
    """8: pick_copper -- Warm oak handle + hammered copper-rose curved head."""
    cv = _new_cell()
    tmp = _new_cell()
    _draw_pick_handle(tmp, OAK, wrap_col=WALNUT[1], pommel=COPPER[3])

    # Curved hammered copper-rose pickaxe head sweeping from (8, 5) through collar (20, 11) to (26, 23)
    pts_top = [(7, 6), (13, 5), (19, 8), (22, 11), (18, 13), (13, 9), (9, 8)]
    pts_bot = [(22, 11), (26, 16), (26, 23), (24, 24), (22, 19), (18, 13)]
    def cop_fn(x: int, y: int) -> RGBA:
        # Bright beveled cutting edge along outer curve + hammered dimples
        d = (x - 16) * 0.04 + (y - 11) * 0.04
        hammer = 0.12 if (x + y * 2) % 5 == 0 else -0.06 if (x * 2 - y) % 5 == 0 else 0.0
        t = 0.72 - d + hammer
        return bayer_ramp(x, y, max(0.08, min(0.98, t)), COPPER)
    tmp.poly(pts_top, cop_fn)
    tmp.poly(pts_bot, cop_fn)
    # Bright hammered bevel sheen along outer tips
    for gx, gy in ((8, 6), (11, 6), (14, 6), (17, 8), (24, 17), (25, 20), (25, 22)):
        tmp.px_if_filled(gx, gy, COPPER[5])
    # Sturdy iron socket collar w/ bright copper rivet
    tmp.rect(18, 9, 4, 4, STEEL[2])
    tmp.px(18, 9, STEEL[4])
    tmp.px(19, 10, COPPER[5])
    tmp.px(21, 12, STEEL[0])
    # Top handle stub peeking out
    tmp.px(21, 8, OAK[4])
    tmp.px(22, 9, OAK[2])

    tmp.apply_outline(INK)
    cv.blit(tmp)
    _center_cell(cv)
    return cv


def sprite_09_pick_jade() -> PixelCanvas:
    """9: pick_jade -- Dark walnut handle + carved emerald-jade blade w/ gold collar band."""
    cv = _new_cell()
    tmp = _new_cell()
    _draw_pick_handle(tmp, WALNUT, wrap_col=GOLD[3], pommel=GOLD[4])

    # Sculpted notched emerald-jade pickaxe blades (wider, carved ceremonial feel!)
    blade_l = [(5, 7), (10, 4), (16, 5), (21, 9), (18, 13), (14, 10), (9, 9)]
    blade_r = [(21, 9), (26, 14), (27, 21), (24, 26), (22, 21), (21, 16), (18, 13)]
    def jade_fn(x: int, y: int) -> RGBA:
        t = 0.78 - (x - 13) * 0.035 - (y - 9) * 0.035
        if abs((x - y) - 5) <= 1:
            t += 0.16
        return bayer_ramp(x, y, max(0.10, min(0.99, t)), JADE)
    tmp.poly(blade_l, jade_fn)
    tmp.poly(blade_r, jade_fn)
    # Crisp luminous mint outer cutting ridge
    for gx, gy in ((6, 7), (9, 5), (12, 5), (15, 6), (24, 14), (25, 17), (26, 20), (24, 24)):
        tmp.px_if_filled(gx, gy, JADE[5])
    # Carved jade inner crease lines
    tmp.line(11, 7, 16, 9, JADE[1])
    tmp.line(22, 15, 24, 20, JADE[1])

    # Gleaming GOLDEN collar band + tiny decorative moss leaf tassel!
    tmp.poly([(17, 11), (20, 8), (23, 11), (20, 14)], lambda x, y: GOLD[5] if x + y < 30 else GOLD[3] if x + y < 32 else GOLD[1])
    tmp.px(19, 10, GOLD[6])
    tmp.px(21, 12, GOLD[1])
    # Tiny emerald ribbon leaf beside collar
    tmp.px(15, 15, MOSS[4])
    tmp.px(14, 16, MOSS[3])
    tmp.px(15, 16, MOSS[2])

    tmp.apply_outline(INK)
    cv.blit(tmp)
    cv.px(26, 9, JADE[5])
    _center_cell(cv)
    return cv


def sprite_10_pick_amethyst() -> PixelCanvas:
    """10: pick_amethyst -- Silvered handle + twin faceted violet crystal spikes."""
    cv = _new_cell()
    tmp = _new_cell()
    _draw_pick_handle(tmp, SILVER, wrap_col=AMETHYST[2], pommel=AMETHYST[4])

    # Twin sleek curved-inward faceted royal amethyst crystal pickaxe spikes!
    draw_crystal_prism(tmp, 19, 9, 4, 7, 3.0, AMETHYST, tip_frac=0.40, rim_outline=INK)
    draw_crystal_prism(tmp, 21, 12, 24, 27, 3.0, AMETHYST, tip_frac=0.40, rim_outline=INK)
    # Tightly swept shoulder facet prisms echoing the classic pickaxe arc
    draw_crystal_prism(tmp, 18, 9, 9, 4, 2.1, AMETHYST, tip_frac=0.38, rim_outline=INK)
    draw_crystal_prism(tmp, 22, 13, 27, 21, 2.1, AMETHYST, tip_frac=0.38, rim_outline=INK)

    # Ornate silvered socket collar cradling a white-lavender crystal heart
    collar = [(16, 11), (20, 7), (24, 11), (20, 15)]
    tmp.poly(collar, lambda x, y: SILVER[5] if (x + y) < 30 else SILVER[3] if (x + y) < 33 else SILVER[1])
    tmp.px(19, 10, AMETHYST[5])
    tmp.px(20, 11, AMETHYST[4])
    tmp.px(20, 10, (255, 255, 255, 255))
    # Tiny royal crest spike on very top of head
    tmp.px(22, 8, SILVER[5])
    tmp.px(23, 7, AMETHYST[5])

    tmp.apply_outline(INK)
    cv.blit(tmp)
    draw_sparkle(cv, 26, 7, AMETHYST[5], AMETHYST[3], size=1)
    cv.px(8, 11, AMETHYST[5])
    _center_cell(cv)
    return cv


def sprite_11_pick_starlight() -> PixelCanvas:
    """11: pick_starlight -- Celestial indigo-gold handle + radiant golden star-forged crescent head."""
    cv = _new_cell()
    tmp = _new_cell()
    celestial_shaft = [hx("#1c1b42"), hx("#2e306e"), hx("#4950a3"), hx("#7682d6"), hx("#b8c4ff")]
    _draw_pick_handle(tmp, celestial_shaft, wrap_col=GOLD[4], pommel=GOLD[4])
    # Tiny star pommel cross at bottom-left
    tmp.px(5, 27, GOLD[5])
    tmp.px(3, 25, GOLD[5])

    # Sweeping radiant golden star-forged CRESCENT head w/ razor-sharp tapered horn points!
    for y in range(2, 29):
        for x in range(3, 29):
            do = math.hypot(x - 13.5, y - 17.5)
            di = math.hypot(x - 10.6, y - 20.4)
            ang = math.atan2(y - 17.5, x - 13.5)
            # Symmetric crescent centered around ang = -pi/4 (-0.785)
            rel_a = abs(ang + 0.785)
            if rel_a <= 1.48 and do <= 13.8:
                # Smoothly pinch inner arc outward toward 13.8 at both crescent horn tips!
                taper = (rel_a / 1.48) ** 1.75
                inner_r = 9.0 + 4.8 * taper
                if di >= inner_r and do >= inner_r * 0.90:
                    rim = (do - inner_r * 0.90) / max(0.6, 13.8 - inner_r * 0.90)
                    t = 0.48 + rim * 0.44 - (ang + 0.78) * 0.12
                    tmp.px(x, y, bayer_ramp(x, y, max(0.18, min(0.99, t)), GOLD))
                    if do > 12.6 or rel_a > 1.25:
                        tmp.px(x, y, GOLD[6] if ang < -0.15 else GOLD[5])

    # Decorative flared gold star-wings at collar center (20, 11)
    wing_pts = [(16, 10), (20, 6), (25, 11), (20, 15)]
    tmp.poly(wing_pts, lambda x, y: GOLD[5] if x + y < 30 else GOLD[3] if x + y < 33 else GOLD[1])
    # Radiant glowing cyan-sapphire star gem embedded in center socket!
    tmp.rect(19, 9, 3, 3, COBALT[2])
    tmp.px(19, 9, TEAL[5])
    tmp.px(20, 10, (255, 255, 255, 255))
    tmp.px(21, 11, COBALT[0])
    # Celestial top finial star-tip
    tmp.px(23, 7, GOLD[5])
    tmp.px(24, 6, GOLD[6])

    tmp.apply_outline(INK)
    cv.blit(tmp)
    # Crisp tiny star sparkles orbiting blade
    draw_sparkle(cv, 26, 5, GOLD[6], GOLD[4], size=1)
    draw_sparkle(cv, 10, 10, TEAL[5], GOLD[4], size=1)
    cv.px(21, 22, GOLD[6])
    _center_cell(cv)
    return cv


def sprite_12_relic_sardine_fossil() -> PixelCanvas:
    """12: relic_sardine_fossil -- Ancient Sardine Fossil etched in warm limestone slab."""
    cv = _new_cell()
    tmp = _new_cell()

    # Rounded organic faceted warm limestone slab (roughly 25x22)
    slab = [
        (6, 7), (13, 5), (22, 6), (27, 10), (28, 18), (25, 24), (17, 26), (8, 25), (4, 20), (4, 12),
    ]
    def lime_fn(x: int, y: int) -> RGBA:
        n = ih(x // 2, y // 2, SEED + 1012)
        t = 0.62 - (x - 15) * 0.018 - (y - 15) * 0.024 + (n - 0.5) * 0.16
        return bayer_ramp(x, y, max(0.14, min(0.96, t)), LIMESTONE)
    tmp.poly(slab, lime_fn)

    # Thick stepped 3D slab edge bevel on bottom-right & bright highlight top-left
    a = tmp.arr[:, :, 3] > 127
    for y in range(3, 29):
        for x in range(3, 29):
            if not a[y, x]:
                continue
            if not a[y - 1, x] or not a[y, x - 1]:
                tmp.px(x, y, LIMESTONE[5])
            elif not a[y + 1, x] or not a[y + 2, x] or not a[y, x + 1]:
                tmp.px(x, y, LIMESTONE[1] if (not a[y + 1, x] or not a[y, x + 1]) else LIMESTONE[2])

    # Recessed oval fossil impression bed (richer shadow relief so creamy-white fish bones POP!)
    tmp.ellipse(15.8, 15.2, 9.6, 6.4, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.06, min(0.46, 0.22 + nx * 0.10 + ny * 0.12)), LIMESTONE))

    # Subtle fossil matrix crack running down top-right edge
    tmp.line(23, 8, 21, 12, LIMESTONE[0])

    # Crisp raised ANCIENT SARDINE SKELETON etched diagonally inside bed!
    # Head facing left (x=8..12, y=13..17)
    skull_pts = [(7, 16), (10, 12), (13, 13), (13, 17), (10, 18)]
    tmp.poly(skull_pts, lambda x, y: BONE[4] if y < 15 else BONE[3])
    tmp.px(10, 14, LIMESTONE[0])  # adorable round eye socket!
    tmp.px(8, 16, LIMESTONE[0])   # tiny jaw notch
    # Dark shadow underline beneath spine for crisp relief
    tmp.line(13, 16, 21, 15, LIMESTONE[0])
    # Sweeping sardine spine
    for i, (sx, sy) in enumerate(((13, 15), (14, 15), (15, 14), (16, 14), (17, 14), (18, 14), (19, 15), (20, 15), (21, 14))):
        tmp.px(sx, sy, BONE[4] if i % 2 == 0 else BONE[3])
    # Delicate diagonal rib bones above & below spine
    for rx, ry in ((14, 15), (16, 14), (18, 14), (20, 15)):
        tmp.px(rx, ry - 2, BONE[4])
        tmp.px(rx + 1, ry - 1, BONE[3])
        tmp.px(rx, ry + 2, BONE[3])
        tmp.px(rx + 1, ry + 1, BONE[2])
        tmp.px(rx - 1, ry + 2, LIMESTONE[0])
    # Forked sardine tail fin rays at right (x=22..25)
    tmp.line(21, 14, 24, 11, BONE[4])
    tmp.line(21, 14, 25, 14, BONE[3])
    tmp.line(21, 15, 24, 18, BONE[3])
    tmp.px(24, 12, BONE[3])
    tmp.px(24, 17, BONE[2])

    tmp.apply_outline(INK)
    cv.blit(tmp)
    _center_cell(cv)
    return cv


def sprite_13_relic_brass_compass() -> PixelCanvas:
    """13: relic_brass_compass -- Cat-Ear Brass Compass w/ crimson north needle."""
    cv = _new_cell()
    tmp = _new_cell()
    cx, cy = 15.5, 17.5

    # Tiny hanging bail ring on very top
    for dx, dy in ((-1, -12), (0, -13), (1, -13), (2, -12), (-1, -11), (2, -11)):
        tmp.px(15 + dx, 17 + dy, GOLD[4] if dy <= -12 else GOLD[2])

    # TWO ADORABLE POINTED BRASS CAT EARS crowning the compass bezel!
    ear_l = [(7, 13), (8, 5), (14, 9)]
    ear_r = [(24, 13), (23, 5), (17, 9)]
    tmp.poly(ear_l, lambda x, y: GOLD[5] if x < 10 else GOLD[3])
    tmp.poly(ear_r, lambda x, y: GOLD[4] if x < 21 else GOLD[2])
    # Cute dark-rose inner ear recess triangles
    tmp.poly([(9, 11), (9, 8), (12, 10)], COPPER[3])
    tmp.poly([(22, 11), (22, 8), (19, 10)], COPPER[2])

    # Outer ornate gleaming brass casing
    tmp.ellipse(cx, cy, 10.6, 10.4, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.14, min(0.99, 0.62 - nx * 0.30 - ny * 0.34)), GOLD))
    # Inner dark bezel groove ring
    tmp.ellipse(cx, cy, 8.2, 8.0, INK_WARM)
    # Warm cream parchment compass dial face
    tmp.ellipse(cx, cy, 7.2, 7.0, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.55, min(0.99, 0.86 - nx * 0.12 - ny * 0.16)), CREAM))

    # Crisp diagonal glass reflection streak on dial face
    for i in range(-4, 4):
        tmp.px_if_filled(13 + i, 15 - i, (255, 255, 255, 255))

    # Cardinal compass tick marks (N in crimson, E/S/W in warm ink)
    tmp.vline(15, 11, 12, CRIMSON[2])
    tmp.vline(16, 11, 12, CRIMSON[2])
    tmp.vline(15, 23, 24, INK_WARM)
    tmp.hline(9, 10, 17, INK_WARM)
    tmp.hline(21, 22, 17, INK_WARM)

    # Diagonal compass needle: bold CRIMSON north arrow (pointing upper-right) + dark STEEL south tail!
    north_pts = [(14, 16), (20, 12), (17, 19)]
    south_pts = [(17, 19), (11, 22), (14, 16)]
    tmp.poly(south_pts, lambda x, y: STEEL[2] if y > 18 else STEEL[3])
    tmp.poly(north_pts, lambda x, y: CRIMSON[3] if y < 16 else CRIMSON[2])
    tmp.px(19, 13, CRIMSON[4])
    # Center gleaming brass pivot pin
    tmp.rect(15, 17, 2, 2, GOLD[5])
    tmp.px(16, 18, GOLD[2])

    tmp.apply_outline(INK)
    cv.blit(tmp)
    _center_cell(cv)
    return cv


def sprite_14_relic_jade_seal() -> PixelCanvas:
    """14: relic_jade_seal -- Imperial Koi Jade Stamp Seal w/ red silk tassel."""
    cv = _new_cell()
    tmp = _new_cell()

    # -- Imperial square carved jade stamp block (slight 3/4 cozy perspective, y=15..27) --
    # Top sloped bevel face (x=7..20, y=14..17)
    top_face = [(6, 17), (10, 13), (20, 13), (22, 17)]
    tmp.poly(top_face, lambda x, y: bayer_ramp(x, y, max(0.55, min(0.99, 0.88 - (x - 8) * 0.02)), JADE))
    # Front carved face (x=6..18, y=17..26)
    for y in range(17, 27):
        for x in range(6, 19):
            t = 0.68 - (x - 6) * 0.022 - (y - 17) * 0.026
            tmp.px(x, y, bayer_ramp(x, y, max(0.22, min(0.92, t)), JADE))
    # Right shadowed side face (x=19..22, y=17..25)
    for y in range(17, 26):
        for x in range(19, 23):
            if y - (22 - x) <= 25:
                tmp.px(x, y, bayer_ramp(x, y, 0.22 - (y - 17) * 0.015, JADE))
    # Crisp edge highlight lines & gold imperial filigree band around seal waist
    tmp.hline(6, 18, 17, JADE[5])
    tmp.vline(18, 17, 26, JADE[1])
    tmp.hline(6, 18, 22, GOLD[4])
    tmp.hline(19, 22, 21, GOLD[2])
    # Tiny cinnabar RED stamp ink edge along very bottom face!
    tmp.hline(6, 18, 26, CRIMSON[2])
    tmp.hline(7, 13, 26, CRIMSON[3])
    tmp.hline(19, 21, 25, CRIMSON[1])
    # Tiny carved seal motif dot-wave on front jade face
    tmp.hline(9, 15, 19, JADE[2])
    tmp.px(12, 20, JADE[5])

    # -- Cute sculpted curving JADE KOI FISH knob resting atop the seal (y=4..14) --
    koi_body = [
        (9, 13), (8, 9), (11, 5), (16, 4), (20, 7), (19, 12), (16, 10), (13, 10), (12, 13),
    ]
    tmp.poly(koi_body, lambda x, y: bayer_ramp(x, y, max(0.25, min(0.99, 0.80 - (x - 10) * 0.032 - (y - 5) * 0.04)), JADE))
    # Arched cutout tunnel hole underneath koi for silk cord!
    tmp.rect(13, 11, 3, 2, INK)
    # Koi dorsal fin glint & tiny eye
    tmp.px(13, 4, JADE[5])
    tmp.px(15, 4, JADE[5])
    tmp.px(10, 9, INK)
    # Graceful fanned koi tail on right
    tmp.poly([(19, 10), (22, 8), (22, 12)], JADE[4])

    # -- Vivid CRIMSON RED SILK TASSEL CORD looping from koi arch & draping down right! --
    cord = [(15, 12), (18, 12), (21, 13), (24, 15), (25, 18), (25, 20)]
    for i in range(len(cord) - 1):
        tmp.line(cord[i][0], cord[i][1], cord[i + 1][0], cord[i + 1][1], CRIMSON[3])
    # Tiny gold tassel knot bead
    tmp.rect(24, 19, 3, 2, GOLD[4])
    tmp.px(24, 19, GOLD[6])
    # Flowing red silk tassel skirt (y=21..27)
    for dy in range(6):
        y = 21 + dy
        for dx in range(-1, 3 if dy > 2 else 2):
            c = CRIMSON[4] if dx == -1 and dy < 4 else CRIMSON[3] if dx <= 0 else CRIMSON[2] if dx == 1 else CRIMSON[1]
            tmp.px(25 + dx, y, c)

    tmp.apply_outline(INK)
    cv.blit(tmp)
    _center_cell(cv)
    return cv


def sprite_15_relic_singing_quartz() -> PixelCanvas:
    """15: relic_singing_quartz -- Harmonic Singing Quartz tuning prism w/ golden ring."""
    cv = _new_cell()
    tmp = _new_cell()

    # Back half of diagonal golden harmonic ring (behind crystal)
    for deg in range(180, 360, 4):
        rad = math.radians(deg)
        rx = 10.5 * math.cos(rad)
        ry = 3.8 * math.sin(rad)
        # Rotate ring -22 deg for graceful dynamic float
        ca, sa = math.cos(-0.38), math.sin(-0.38)
        px = int(round(15.5 + rx * ca - ry * sa))
        py = int(round(16.0 + rx * sa + ry * ca))
        tmp.px(px, py, GOLD[2])
        tmp.px(px, py + 1, GOLD[1])

    # Double-terminated tall harmonic ice-quartz tuning prism (upright, forked crown resonance tips!)
    # Lower tapering crystal termination
    draw_crystal_prism(tmp, 15.5, 16, 15.5, 28, 4.4, QUARTZ, tip_frac=0.45, rim_outline=INK)
    # Twin resonant upper crystal tuning forks w/ crisp visible open gap!
    draw_crystal_prism(tmp, 12.8, 17, 10.6, 3, 2.3, QUARTZ, tip_frac=0.34, rim_outline=INK)
    draw_crystal_prism(tmp, 18.2, 17, 20.4, 3, 2.3, QUARTZ, tip_frac=0.34, rim_outline=INK)
    # Central luminous core prism bridge fusing the two forks
    tmp.rect(13, 14, 6, 6, QUARTZ[4])
    tmp.vline(13, 14, 19, QUARTZ[5])
    tmp.vline(14, 14, 19, QUARTZ[5])
    tmp.vline(16, 14, 19, QUARTZ[3])
    tmp.vline(17, 14, 19, QUARTZ[2])
    tmp.vline(18, 14, 19, QUARTZ[1])
    # Tiny glowing harmonic cyan resonance orb floating cleanly inside the open fork notch!
    tmp.rect(15, 8, 2, 2, TEAL[5])
    tmp.px(15, 8, (255, 255, 255, 255))

    # Front half of gleaming engraved golden harmonic ring (wrapping cleanly IN FRONT of prism!)
    for deg in range(0, 185, 3):
        rad = math.radians(deg)
        rx = 10.5 * math.cos(rad)
        ry = 3.8 * math.sin(rad)
        ca, sa = math.cos(-0.38), math.sin(-0.38)
        px = int(round(15.5 + rx * ca - ry * sa))
        py = int(round(16.0 + rx * sa + ry * ca))
        tmp.px(px, py - 1, INK)
        tmp.px(px, py, GOLD[5] if 45 < deg < 135 else GOLD[4])
        tmp.px(px, py + 1, GOLD[3] if deg < 120 else GOLD[2])
        tmp.px(px, py + 2, INK)

    tmp.apply_outline(INK)
    cv.blit(tmp)

    # Crisp harmonic sound-wave shimmer ticks flanking the upper tuning prongs!
    for sx, sy, c in (
        (6, 7, TEAL[5]), (5, 9, TEAL[4]), (6, 11, TEAL[5]),
        (25, 7, TEAL[5]), (26, 9, TEAL[4]), (25, 11, TEAL[5]),
        (15, 2, QUARTZ[5]),
    ):
        cv.px_if_empty(sx, sy, c)
    _center_cell(cv)
    return cv


# ==============================================================================
# ROW 2: RELICS PART 2 (Frames 16..23) -- Centered inside 32x32
# ==============================================================================

def sprite_16_relic_amber_paw() -> PixelCanvas:
    """16: relic_amber_paw -- Glowing honey-amber gemstone containing a tiny cat paw print."""
    cv = _new_cell()
    tmp = _new_cell()

    # Plump glossy rounded teardrop cabochon honey-amber gem (full round belly, not pointy rhombus!)
    for y in range(4, 28):
        v = (y - 4.0) / 23.0  # 0 at top curve, 1 at full rounded bottom belly
        # Smooth organic oval-teardrop curve (sqrt bottom ensures lush rounded base!)
        s_bot = math.sqrt(max(0.0, 1.0 - max(0.0, (v - 0.58) / 0.42) ** 2))
        s_top = math.sin(min(1.0, v / 0.62) * (math.pi * 0.5)) ** 0.82
        hw = 10.4 * (s_top if v < 0.58 else s_bot)
        if hw < 0.6:
            continue
        for x in range(int(15.5 - hw - 1), int(15.5 + hw + 2)):
            u = (x - 15.5) / max(0.6, hw)
            if abs(u) <= 1.0:
                d = math.hypot(u, (v - 0.58) * 1.65)
                val = 0.90 - d * 0.56 - u * 0.14 - (v - 0.5) * 0.14
                tmp.px(x, y, bayer_ramp(x, y, max(0.08, min(0.96, val)), AMBER))
                if 0.72 < d < 0.94 and v > 0.64 and u > -0.15:
                    tmp.px(x, y, AMBER[4])

    # Crisp dark-chestnut TINY CAT PAW PRINT suspended inside the glowing honey-amber!
    paw_c = hx("#521d08")
    paw_hi = hx("#7d300d")
    # Plump main palm pad (heart/trapezoid bean)
    tmp.ellipse(15.5, 19.8, 3.3, 2.5, lambda x, y, nx, ny: paw_hi if ny < -0.2 else paw_c)
    tmp.px(15, 17, AMBER[4])  # subtle top notch on bean pad
    # 4 cute rounded toe beans arching overhead!
    for tx, ty in ((11.4, 15.6), (14.0, 13.6), (17.2, 13.6), (19.8, 15.6)):
        tmp.ellipse(tx, ty, 1.35, 1.55, lambda x, y, nx, ny: paw_hi if ny < 0 else paw_c)

    # Glossy curved white-gold specular glass highlight hugging upper-left cabochon curve
    for hx_p, hy_p, hc in (
        (12, 8, AMBER[6]), (11, 9, AMBER[6]), (10, 10, AMBER[5]),
        (9, 12, AMBER[5]), (9, 13, AMBER[4]), (13, 7, AMBER[5]),
    ):
        tmp.px_if_filled(hx_p, hy_p, hc)

    tmp.apply_outline(INK)
    cv.blit(tmp)
    draw_sparkle(cv, 24, 7, AMBER[6], AMBER[4], size=1)
    _center_cell(cv)
    return cv


def sprite_17_relic_star_bell() -> PixelCanvas:
    """17: relic_star_bell -- Celestial golden collar bell w/ blue crescent engraving."""
    cv = _new_cell()
    tmp = _new_cell()
    cx, cy = 15.5, 17.5

    # Crisp rounded brass hanging ring loop above royal-blue velvet bow!
    for rx, ry in ((14, 4), (15, 3), (16, 3), (17, 4), (13, 5), (18, 5), (13, 6), (18, 6), (14, 7), (17, 7)):
        tmp.px(rx, ry, GOLD[5] if ry <= 4 else GOLD[3])
    # Cute tiny royal-blue velvet ribbon bow tucked at base of ring!
    tmp.poly([(15, 9), (9, 6), (8, 10), (14, 10)], lambda x, y: COBALT[3] if y < 9 else COBALT[1])
    tmp.poly([(16, 9), (22, 6), (23, 10), (17, 10)], lambda x, y: COBALT[2] if y < 9 else COBALT[0])
    tmp.px(10, 7, COBALT[4])
    tmp.px(21, 7, COBALT[3])
    tmp.rect(14, 8, 3, 2, COBALT[4])

    # Plump glossy spherical GOLDEN CAT COLLAR BELL!
    tmp.ellipse(cx, cy, 9.6, 9.2, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.10, min(0.98, 0.64 - nx * 0.30 - ny * 0.34)), GOLD))

    # Iconic projecting horizontal seam flange ring at y=18..19
    tmp.hline(5, 26, 18, GOLD[5])
    tmp.hline(17, 26, 18, GOLD[3])
    tmp.hline(5, 26, 19, GOLD[1])
    tmp.hline(6, 14, 19, GOLD[2])

    # Iconic bottom keyhole bell resonance slit
    tmp.ellipse(15.5, 23.0, 1.9, 1.7, INK)
    tmp.hline(12, 19, 23, INK)
    tmp.px(11, 23, GOLD[1])
    tmp.px(20, 23, GOLD[1])

    # Glowing SAPPHIRE-BLUE CRESCENT MOON ENGRAVING cleanly centered on upper dome!
    for y in range(11, 18):
        for x in range(12, 20):
            in_outer = (x - 15.5) ** 2 + (y - 14.0) ** 2 <= 9.2
            in_cut = (x - 17.2) ** 2 + (y - 13.4) ** 2 <= 6.2
            if in_outer and not in_cut:
                tmp.px(x, y, COBALT[3] if x < 15 else COBALT[2])
                if x == 13 and y in (13, 14):
                    tmp.px(x, y, COBALT[4])
    # Tiny engraved star dot nestled in crescent curve
    tmp.px(18, 13, COBALT[4])

    # Glossy white-gold curved specular shine on upper-left dome
    for sx, sy in ((9, 13), (10, 12), (11, 11), (9, 14)):
        tmp.px(sx, sy, GOLD[6])

    tmp.apply_outline(INK)
    cv.blit(tmp)
    draw_sparkle(cv, 26, 12, GOLD[6], GOLD[4], size=1)
    _center_cell(cv)
    return cv


def sprite_18_relic_mole_teacup() -> PixelCanvas:
    """18: relic_mole_teacup -- Delicate cream-and-blue porcelain teacup w/ saucer & gold rim."""
    cv = _new_cell()
    tmp = _new_cell()

    # -- Graceful oval porcelain saucer (y=20..26, x=4..27) --
    tmp.ellipse(15.2, 23.0, 11.4, 3.6, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.32, min(0.99, 0.80 - nx * 0.22 - ny * 0.28)), CREAM))
    # Subtle cobalt rim stripe & golden lip along saucer edge
    for x in range(5, 26):
        nx = (x - 15.2) / 11.0
        if abs(nx) < 0.96:
            sy = int(round(23.0 + 3.0 * math.sqrt(1.0 - nx * nx)))
            tmp.px(x, sy - 1, COBALT[3] if x < 18 else COBALT[1])
    tmp.ellipse(15.2, 22.6, 6.2, 1.6, CREAM[1])  # saucer cup-well shadow

    # -- Dainty curved ear handle on right (x=21..26, y=12..19) --
    for deg in range(-75, 85, 8):
        rad = math.radians(deg)
        hx_p = int(round(21.2 + 4.0 * math.cos(rad)))
        hy_p = int(round(15.5 + 3.5 * math.sin(rad)))
        tmp.px(hx_p, hy_p, GOLD[4] if deg < 10 else GOLD[2])
        tmp.px(hx_p - 1, hy_p, CREAM[4] if deg < 20 else CREAM[2])

    # -- Delicate curved cream porcelain teacup bowl (x=7..22, y=10..22) --
    for y in range(11, 23):
        v = (y - 11.0) / 11.0
        hw = 7.6 * (1.0 - 0.36 * (v ** 1.7))
        for x in range(int(14.8 - hw), int(14.8 + hw + 1)):
            u = (x - 14.8) / max(1.0, hw)
            t = 0.84 - u * 0.28 - v * 0.14
            tmp.px(x, y, bayer_ramp(x, y, max(0.30, min(0.99, t)), CREAM))

    # Crisp warm cobalt-blue willow-wave & dot porcelain motif band!
    for x in range(8, 22):
        # Upper delicate blue stripe
        tmp.px_if_filled(x, 14, COBALT[3] if x < 17 else COBALT[1])
        # Tiny scalloped blue wave garland across belly
        wy = 17 + (1 if (x % 4 in (1, 2)) else 0)
        tmp.px_if_filled(x, wy, COBALT[2] if x < 18 else COBALT[1])
        if x % 4 == 0:
            tmp.px_if_filled(x, 16, COBALT[3])
    # Tiny foot ring with gold trim
    tmp.hline(10, 19, 22, GOLD[3])

    # Top open rim oval with gleaming GOLD lip & cozy warm amber tea inside!
    tmp.ellipse(14.8, 11.2, 7.6, 2.3, GOLD[4])
    tmp.ellipse(14.8, 11.2, 6.4, 1.5, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.25, min(0.92, 0.56 - nx * 0.2)), AMBER))
    tmp.hline(11, 14, 11, AMBER[5])  # tea surface glint
    tmp.hline(8, 13, 10, GOLD[6])    # golden rim specular

    # Vertical glossy porcelain sheen pixel column on left belly
    for y in range(13, 20):
        tmp.px(10, y, (255, 255, 255, 255))

    tmp.apply_outline(INK)
    cv.blit(tmp)

    # Two delicate cozy steam curls rising above the hot mole tea!
    for sx, sy, c in (
        (12, 8, CREAM[4]), (11, 6, CREAM[5]), (12, 4, CREAM[4]),
        (17, 7, CREAM[4]), (18, 5, CREAM[5]), (17, 3, CREAM[4]),
    ):
        cv.px_if_empty(sx, sy, c)
    _center_cell(cv)
    return cv


def sprite_19_relic_coral_crown() -> PixelCanvas:
    """19: relic_coral_crown -- Miniature pink-coral & lustrous pearl sea crown."""
    cv = _new_cell()
    tmp = _new_cell()

    # Back minor coral branches for layered 3D crown depth
    for bx, by, tx, ty in ((9, 17, 7, 10), (22, 17, 24, 10)):
        tmp.line(bx, by, tx, ty, CORAL[1], thickness=2)

    # Hero branching pink sea-coral crown spires!
    branches = [
        # Left sweeping spire + side twig
        (6, 20, 4, 11, 2), (5, 14, 8, 11, 1),
        # Mid-left spire + twig
        (11, 19, 10, 8, 2), (10, 12, 13, 9, 1),
        # Tall center royal coral trident spire!
        (15, 19, 15, 6, 3), (15, 12, 12, 8, 2), (16, 12, 19, 8, 2),
        # Mid-right spire + twig
        (20, 19, 21, 8, 2), (21, 12, 18, 10, 1),
        # Right sweeping spire + twig
        (25, 20, 27, 11, 2), (26, 14, 23, 11, 1),
    ]
    for x0, y0, x1, y1, th in branches:
        c = CORAL[3] if x0 <= 16 else CORAL[2]
        tmp.line(x0, y0, x1, y1, c, thickness=th)
        tmp.line(x0, y0, x1, y1, CORAL[4] if x0 <= 15 else CORAL[3], thickness=1)

    # Scalloped curved coral-and-gold royal crown band (y=17..24, x=5..26)
    for y in range(18, 25):
        v = (y - 18.0) / 6.0
        for x in range(5, 27):
            u = (x - 15.5) / 10.5
            # Slight downward smile curve in center for regal volume
            curve = int(round(1.6 * (1.0 - u * u)))
            yy = y + curve
            if yy <= 25:
                if y in (18, 24):
                    tmp.px(x, yy, GOLD[5] if x < 14 else GOLD[3] if x < 22 else GOLD[2])
                else:
                    t = 0.72 - u * 0.28 - v * 0.20
                    tmp.px(x, yy, bayer_ramp(x, yy, max(0.15, min(0.95, t)), CORAL))

    # Turquoise sea-glass oval gem inlaid in center of headband w/ gold bezel
    tmp.rect(14, 20, 4, 4, GOLD[4])
    tmp.rect(15, 21, 2, 2, TEAL[4])
    tmp.px(15, 21, TEAL[5])
    # Flanking tiny inset pearls on headband
    for px_p in (9, 22):
        tmp.rect(px_p, 21, 2, 2, PEARL[3])
        tmp.px(px_p, 21, PEARL[4])

    # Lustrous creamy-white PEARLS crowning the tips of the 5 main coral spires!
    for px_p, py_p, pr in ((4, 10, 1.5), (10, 7, 1.6), (15.5, 5.2, 2.2), (21, 7, 1.6), (27, 10, 1.5)):
        tmp.ellipse(px_p, py_p, pr, pr, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.25, min(0.99, 0.76 - nx * 0.28 - ny * 0.30)), PEARL))
        tmp.px_if_filled(int(round(px_p - 0.4)), int(round(py_p - 0.5)), (255, 255, 255, 255))

    tmp.apply_outline(INK)
    cv.blit(tmp)
    _center_cell(cv)
    return cv


def sprite_20_relic_lantern_core() -> PixelCanvas:
    """20: relic_lantern_core -- Tiny brass cage cradling a radiant firefly-gold orb."""
    cv = _new_cell()
    tmp = _new_cell()
    cx, cy = 15.5, 16.5

    # Top hanging brass ring & bail hook
    tmp.ellipse(15.5, 4.5, 2.3, 2.1, GOLD[4])
    tmp.px(15, 4, TRANSPARENT)
    tmp.px(16, 4, TRANSPARENT)
    # Ornate domed brass cap (y=6..10)
    tmp.poly([(10, 10), (13, 6), (18, 6), (21, 10)], lambda x, y: GOLD[5] if x < 14 else GOLD[3] if x < 18 else GOLD[2])
    tmp.hline(9, 22, 10, GOLD[4])
    tmp.hline(17, 22, 10, GOLD[2])

    # Radiant glowing FIREFLY-GOLD ORB inside cage!
    def orb_fn(x: int, y: int, nx: float, ny: float) -> RGBA:
        d = math.hypot(nx, ny)
        # Inverted radial luminescence: blinding cream-white center -> vibrant golden firefly glow!
        val = 1.0 - (d ** 1.15) * 0.72
        return bayer_ramp(x, y, max(0.18, min(0.999, val)), LANTERN_GLOW)
    tmp.ellipse(cx, cy, 7.2, 6.8, orb_fn)
    # Crisp glowing pure-white firefly heart cluster
    tmp.ellipse(14.8, 15.6, 2.4, 2.2, (255, 255, 240, 255))

    # Intricate curved brass filigreed cage ribs wrapping around the glowing orb!
    for y in range(10, 23):
        v = (y - 16.2) / 6.6
        sw = math.sqrt(max(0.0, 1.0 - v * v))
        # Outer left & right silhouette bars
        lx = int(round(cx - 8.2 * sw))
        rx = int(round(cx + 8.2 * sw))
        tmp.px(lx, y, GOLD[4] if y < 17 else GOLD[2])
        tmp.px(lx + 1, y, GOLD[2])
        tmp.px(rx, y, GOLD[2] if y < 17 else GOLD[1])
        tmp.px(rx - 1, y, GOLD[3])
        # Inner delicate curved meridian cage bars (high contrast bronze-brass over bright firefly core!)
        ilx = int(round(cx - 3.9 * sw))
        irx = int(round(cx + 3.9 * sw))
        tmp.px(ilx, y, GOLD[1] if abs(v) > 0.42 else COPPER[0])
        tmp.px(irx, y, GOLD[1] if abs(v) > 0.42 else COPPER[0])
        if abs(v) < 0.45:
            tmp.px(ilx - 1, y, GOLD[3])
            tmp.px(irx + 1, y, GOLD[2])
    # Horizontal decorative brass equator filigree band framing the orb
    tmp.hline(7, 11, 16, GOLD[1])
    tmp.hline(7, 10, 15, GOLD[4])
    tmp.hline(20, 24, 16, GOLD[1])
    tmp.hline(21, 24, 15, GOLD[3])

    # Ornate tapered brass base & bottom finial (y=22..28)
    tmp.hline(9, 22, 22, GOLD[4])
    tmp.hline(17, 22, 22, GOLD[1])
    tmp.poly([(11, 23), (20, 23), (18, 26), (13, 26)], lambda x, y: GOLD[4] if x < 15 else GOLD[2])
    tmp.rect(15, 26, 2, 2, GOLD[3])
    tmp.px(15, 28, GOLD[4])

    tmp.apply_outline(INK)
    cv.blit(tmp)

    # Crisp Bayer firefly aura twinkles outside cage!
    draw_sparkle(cv, 5, 12, GOLD[6], GOLD[4], size=1)
    draw_sparkle(cv, 26, 19, GOLD[6], GOLD[4], size=1)
    cv.px(25, 11, GOLD[5])
    cv.px(6, 21, GOLD[5])
    _center_cell(cv)
    return cv


def sprite_21_relic_moon_mirror() -> PixelCanvas:
    """21: relic_moon_mirror -- Classic ornate oval antique silver hand-mirror w/ pale lavender reflection."""
    cv = _new_cell()
    tmp = _new_cell()
    cx, cy = 15.5, 11.4

    # Slender graceful antique silver hand-mirror handle (y=19..28) w/ beaded collar & teardrop pommel
    for y in range(19, 29):
        hw = 2.1 if y in (19, 27) else 1.5 if y in (20, 26, 28) else 1.2
        for x in range(int(15.5 - hw), int(15.5 + hw + 1)):
            c = SILVER[5] if x < 15 else SILVER[3] if x == 15 else SILVER[1]
            tmp.px(x, y, c)
    # Tiny glowing amethyst gem inlaid in handle pommel & dainty neck scroll collar
    tmp.rect(15, 26, 2, 2, AMETHYST[4])
    tmp.px(15, 26, AMETHYST[5])
    tmp.hline(13, 18, 20, SILVER[4])
    tmp.px(13, 20, SILVER[5])

    # Dainty top crescent-scroll crest finial (graceful, NOT pointy mace!)
    tmp.hline(13, 18, 2, SILVER[4])
    tmp.px(14, 2, SILVER[5])
    tmp.px(15, 2, AMETHYST[5])
    tmp.px(16, 2, AMETHYST[4])

    # Smooth elongated OVAL ornate silver mirror bezel (rx=7.4, ry=8.8 -- classic hand-mirror!)
    tmp.ellipse(cx, cy, 7.6, 8.8, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.16, min(0.99, 0.68 - nx * 0.30 - ny * 0.30)), SILVER))
    # Subtle engraved silver rope-beading highlights around oval rim
    for deg in range(0, 360, 36):
        rad = math.radians(deg)
        bx = int(round(cx + 6.7 * math.cos(rad)))
        by = int(round(cy + 7.9 * math.sin(rad)))
        tmp.px(bx, by, SILVER[5] if math.cos(rad) + math.sin(rad) < 0.2 else SILVER[2])

    # Crisp dark inner mirror recess groove
    tmp.ellipse(cx, cy, 5.7, 6.9, INK_WARM)

    # Dreamy pale LAVENDER-VIOLET moonlit glass reflection!
    lav_glass = [hx("#5f468c"), hx("#8469b8"), hx("#b097e0"), hx("#d9c8f7"), hx("#f2ebff"), hx("#ffffff")]
    def glass_fn(x: int, y: int, nx: float, ny: float) -> RGBA:
        diag = (x - 12) + (y - 8)
        t = 0.56 - nx * 0.16 - ny * 0.22
        if -1 <= diag <= 1:
            t = 0.95
        elif 4 <= diag <= 5:
            t = 0.80
        return bayer_ramp(x, y, max(0.08, min(0.99, t)), lav_glass)
    tmp.ellipse(cx, cy, 5.0, 6.2, glass_fn)

    # Luminous reflected silver-white CRESCENT MOON + tiny gold star inside oval mirror!
    for y in range(8, 16):
        for x in range(13, 20):
            in_o = (x - 16.4) ** 2 + (y - 12.2) ** 2 <= 8.2
            in_c = (x - 14.8) ** 2 + (y - 11.4) ** 2 <= 6.2
            if in_o and not in_c:
                tmp.px(x, y, (255, 255, 255, 255))
    tmp.px(13, 10, GOLD[5])

    tmp.apply_outline(INK)
    cv.blit(tmp)
    draw_sparkle(cv, 7, 5, SILVER[5], AMETHYST[4], size=1)
    _center_cell(cv)
    return cv


def sprite_22_relic_moss_idol() -> PixelCanvas:
    """22: relic_moss_idol -- Cute mossy stone sitting lucky-cat (maneki-neko) idol."""
    cv = _new_cell()
    tmp = _new_cell()

    # Wide carved rectangular stone shrine plinth base (y=24..28)
    tmp.rect(6, 25, 20, 3, STONE_WARM[2])
    tmp.hline(6, 25, 25, STONE_WARM[4])
    tmp.hline(17, 25, 25, STONE_WARM[3])
    tmp.hline(6, 25, 27, STONE_WARM[1])

    # Chubby seated stone lucky-cat body (y=13..25)
    tmp.ellipse(15.5, 19.6, 7.6, 6.2, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.14, min(0.92, 0.54 - nx * 0.26 - ny * 0.28)), STONE_WARM))
    # Rounded sitting front paw tucked on right side (viewer's right, x=19, y=22)
    tmp.ellipse(19.5, 22.8, 2.5, 2.0, lambda x, y, nx, ny: STONE_WARM[3] if ny < 0 else STONE_WARM[1])
    # Iconic RAISED BECKONING LUCKY-CAT PAW on left side (viewer's left, x=8, y=13..18)!
    tmp.ellipse(8.2, 14.5, 2.8, 3.6, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.22, min(0.96, 0.68 - nx * 0.22 - ny * 0.26)), STONE_WARM))
    # Tiny carved paw pad lines on raised beckoning paw
    tmp.px(7, 13, STONE_WARM[0])
    tmp.px(9, 13, STONE_WARM[0])
    tmp.px(8, 15, STONE_WARM[1])

    # Cute round stone cat head (y=6..15)
    tmp.ellipse(16.0, 10.8, 6.4, 5.1, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.16, min(0.95, 0.60 - nx * 0.26 - ny * 0.30)), STONE_WARM))
    # Pointed rounded stone cat ears!
    tmp.poly([(10, 9), (11, 3), (15, 7)], lambda x, y: STONE_WARM[4] if x < 13 else STONE_WARM[3])
    tmp.poly([(22, 9), (21, 3), (17, 7)], lambda x, y: STONE_WARM[3] if x < 20 else STONE_WARM[1])
    tmp.px(12, 6, STONE_WARM[1])
    tmp.px(20, 6, STONE_WARM[0])

    # Cozy carved happy smiling shut eyes (`^ ^`), tiny nose & whiskers!
    for ex in (13, 19):
        tmp.px(ex - 1, 10, INK_WARM)
        tmp.px(ex, 9, INK_WARM)
        tmp.px(ex + 1, 10, INK_WARM)
    tmp.px(16, 11, INK_WARM)
    tmp.px(15, 12, INK_WARM)
    tmp.px(17, 12, INK_WARM)
    # Subtle side whiskers
    tmp.px(11, 12, STONE_WARM[1])
    tmp.px(21, 12, STONE_WARM[1])

    # Weathered crimson collar & iconic GOLDEN KOBAN COIN medallion on tummy!
    tmp.hline(12, 20, 15, CRIMSON[2])
    tmp.hline(12, 16, 15, CRIMSON[3])
    tmp.ellipse(15.5, 19.6, 2.7, 3.3, lambda x, y, nx, ny: bayer_ramp(x, y, max(0.22, min(0.98, 0.68 - nx * 0.24 - ny * 0.28)), GOLD))
    tmp.hline(14, 17, 19, GOLD[1])  # horizontal carved coin groove
    tmp.px(15, 17, GOLD[6])         # coin gleam
    tmp.px(15, 16, GOLD[5])         # tiny bell at neck

    # Lush emerald CAVE MOSS draped across right ear, shoulder & stone base!
    moss_patches = [
        (19, 5), (20, 5), (21, 6), (20, 6), (21, 7), (22, 8), (22, 9),
        (20, 15), (21, 15), (22, 16), (21, 16), (22, 17), (23, 18), (22, 19),
        (8, 24), (9, 24), (10, 24), (9, 25), (10, 25), (11, 25),
        (21, 24), (22, 24), (23, 25), (22, 25),
    ]
    for mx, my in moss_patches:
        tmp.px(mx, my, MOSS[5] if (mx + my) % 4 == 0 else MOSS[4] if (mx + my) % 2 == 0 else MOSS[3])
    # Adorable tiny pink blossom sprouting from the moss on its ear!
    tmp.px(20, 4, PINK[4])
    tmp.px(21, 5, PINK[3])
    tmp.px(19, 5, PINK[3])
    tmp.px(20, 5, GOLD[5])

    tmp.apply_outline(INK)
    cv.blit(tmp)
    _center_cell(cv)
    return cv


def sprite_23_relic_golden_yarn() -> PixelCanvas:
    """23: relic_golden_yarn -- Ancient glowing ball of spun golden yarn w/ tiny knitting needles."""
    cv = _new_cell()
    tmp = _new_cell()
    cx, cy = 15.5, 17.0

    # -- Two tiny crossed wooden/silver knitting needles piercing diagonally through yarn ball! --
    # Back lower protruding needle tips first
    tmp.line(6, 24, 10, 20, SILVER[3])
    tmp.line(25, 24, 21, 20, SILVER[2])
    # Upper crossed shafts rising jauntily to ruby & turquoise bead finials!
    tmp.line(11, 13, 6, 5, SILVER[4])
    tmp.line(12, 13, 7, 5, SILVER[2])
    tmp.line(20, 13, 25, 5, SILVER[4])
    tmp.line(19, 13, 24, 5, SILVER[2])
    # Cute glossy ruby-rose bead finial caps on needle tops!
    for bx, by, rmp in ((5.8, 4.8, CRIMSON), (25.2, 4.8, TEAL)):
        tmp.ellipse(bx, by, 2.2, 2.2, lambda x, y, nx, ny, _r=rmp: bayer_ramp(x, y, max(0.2, min(0.99, 0.72 - nx * 0.25 - ny * 0.3)), _r))
        tmp.px_if_filled(int(bx - 0.5), int(by - 0.5), (255, 255, 255, 255))

    # -- Plump radiant spherical ball of SPUN GOLDEN YARN (radius ~8.6px) --
    def yarn_fn(x: int, y: int, nx: float, ny: float) -> RGBA:
        # Three intersecting curved yarn-strand wrap domains for unmistakable cozy yarn texture!
        # Divide sphere subtly into curved ribbon patches
        ang = math.atan2(ny, nx)
        base_lit = 0.64 - nx * 0.28 - ny * 0.30
        if ny < -0.18 + nx * 0.32:
            # Upper-left sweeping diagonal strand band
            s = math.sin((nx * 3.8 - ny * 2.2 + 0.5 * nx * ny) * 3.1)
        elif nx > 0.12 - ny * 0.35:
            # Right sweeping cross-band
            s = math.sin((nx * 2.2 + ny * 4.0) * 3.0)
        else:
            # Lower cradling horizontal-arc band
            s = math.sin((ny * 4.2 - nx * 1.4) * 3.1)
        if s < -0.78:
            # Deep thread groove crease between golden strands!
            return GOLD[0] if base_lit < 0.42 else GOLD[1]
        strand_boost = 0.18 if s > 0.48 else 0.04 if s > -0.2 else -0.14
        return bayer_ramp(x, y, max(0.08, min(0.99, base_lit + strand_boost)), GOLD)

    tmp.ellipse(cx, cy, 8.8, 8.4, yarn_fn)

    # Crisp dark separation arcs between the 3 overlapping yarn wrap bundles
    for t_i in range(-7, 7):
        u = t_i / 8.8
        yy1 = int(round(cy + (-0.18 + u * 0.32) * 8.4))
        xx1 = int(round(cx + t_i))
        if (xx1 - cx) ** 2 + (yy1 - cy) ** 2 < 70:
            tmp.px(xx1, yy1, GOLD[1])
            tmp.px(xx1, yy1 - 1, GOLD[5] if t_i < 2 else GOLD[4])

    # Glossy spun-gold shimmer specs on top-left curve
    for gx, gy in ((11, 11), (12, 11), (13, 10), (10, 13), (14, 12)):
        tmp.px(gx, gy, GOLD[6])

    # Playful loose curling golden yarn thread trailing underneath right!
    tail_pts = [(19, 25), (21, 26), (23, 27), (25, 27), (27, 26), (27, 24), (25, 23)]
    for tx, ty in tail_pts:
        tmp.px(tx, ty, GOLD[4] if ty < 27 else GOLD[3])
    tmp.px(26, 26, GOLD[5])

    tmp.apply_outline(INK)
    cv.blit(tmp)

    # Tiny radiant golden sparkles orbiting the ancient yarn!
    draw_sparkle(cv, 15, 5, GOLD[6], GOLD[4], size=1)
    cv.px(4, 15, GOLD[6])
    cv.px(27, 14, GOLD[5])
    _center_cell(cv)
    return cv


FRAME_SPECS: list[tuple[str, Callable[[], PixelCanvas]]] = [
    # Row 0 (0..7) -- Floor props, grounded at y=29
    ("quartz_vein", sprite_00_quartz_vein),
    ("jade_vein", sprite_01_jade_vein),
    ("amethyst_vein", sprite_02_amethyst_vein),
    ("stargold_vein", sprite_03_stargold_vein),
    ("lucky_geode", sprite_04_lucky_geode),
    ("crystal_spring", sprite_05_crystal_spring),
    ("sleepy_mole", sprite_06_sleepy_mole),
    ("cave_frog", sprite_07_cave_frog),
    # Row 1 (8..15) -- Pickaxes & Relics Part 1, centered
    ("pick_copper", sprite_08_pick_copper),
    ("pick_jade", sprite_09_pick_jade),
    ("pick_amethyst", sprite_10_pick_amethyst),
    ("pick_starlight", sprite_11_pick_starlight),
    ("relic_sardine_fossil", sprite_12_relic_sardine_fossil),
    ("relic_brass_compass", sprite_13_relic_brass_compass),
    ("relic_jade_seal", sprite_14_relic_jade_seal),
    ("relic_singing_quartz", sprite_15_relic_singing_quartz),
    # Row 2 (16..23) -- Relics Part 2, centered
    ("relic_amber_paw", sprite_16_relic_amber_paw),
    ("relic_star_bell", sprite_17_relic_star_bell),
    ("relic_mole_teacup", sprite_18_relic_mole_teacup),
    ("relic_coral_crown", sprite_19_relic_coral_crown),
    ("relic_lantern_core", sprite_20_relic_lantern_core),
    ("relic_moon_mirror", sprite_21_relic_moon_mirror),
    ("relic_moss_idol", sprite_22_relic_moss_idol),
    ("relic_golden_yarn", sprite_23_relic_golden_yarn),
]


def build_cavern_sheet() -> tuple[PixelCanvas, list[PixelCanvas]]:
    sheet = PixelCanvas(SHEET_W, SHEET_H, wrap_x=False, fill=TRANSPARENT)
    cells: list[PixelCanvas] = []
    for idx, (_name, fn) in enumerate(FRAME_SPECS):
        cell = fn()
        cell.clean_binary_alpha()
        cells.append(cell)
        col = idx % COLS
        row = idx // COLS
        sheet.blit(cell, col * CELL, row * CELL)
    sheet.clean_binary_alpha()
    return sheet, cells


# ==============================================================================
# STRICT VERIFICATION SUITE
# ==============================================================================

def _seam_ratio(arr: np.ndarray) -> tuple[float, float, float]:
    """Compare column diff across wrap seam (x=w-1 -> x=0) vs mean adjacent column diff."""
    f = arr.astype(np.float32)
    # Weight RGB and alpha together
    adj = np.abs(f[:, 1:, :] - f[:, :-1, :]).mean(axis=(0, 2))
    mean_adj = float(adj.mean()) + 1e-6
    p95_adj = float(np.percentile(adj, 95)) + 1e-6
    seam = float(np.abs(f[:, 0, :] - f[:, -1, :]).mean())
    return seam, mean_adj, seam / p95_adj


def verify_all(
    far: Image.Image,
    mid: Image.Image,
    ground: Image.Image,
    sheet: Image.Image,
) -> dict[str, object]:
    # 1. Exact dimensions & modes
    assert far.size == (BG_W, BG_H) and far.mode == "RGBA", f"far bad spec: {far.size} {far.mode}"
    assert mid.size == (BG_W, BG_H) and mid.mode == "RGBA", f"mid bad spec: {mid.size} {mid.mode}"
    assert ground.size == (BG_W, GROUND_H) and ground.mode == "RGBA", f"ground bad spec: {ground.size} {ground.mode}"
    assert sheet.size == (SHEET_W, SHEET_H) and sheet.mode == "RGBA", f"sheet bad spec: {sheet.size} {sheet.mode}"

    stats: dict[str, object] = {}

    for label, img, require_transparent in (
        ("bg_cavern_far", far, False),
        ("bg_cavern_mid", mid, True),
        ("bg_cavern_ground", ground, True),
        ("cavern_sheet", sheet, True),
    ):
        arr = np.array(img, dtype=np.uint8)
        uniq_a = sorted(int(v) for v in np.unique(arr[:, :, 3]))
        assert set(uniq_a).issubset({0, 255}), f"{label}: non-binary alpha values {uniq_a}"
        if require_transparent:
            assert uniq_a == [0, 255], f"{label}: expected both 0 and 255 alpha, got {uniq_a}"
        # Ensure transparent pixels have zeroed RGB
        tmask = arr[:, :, 3] == 0
        if np.any(tmask):
            assert int(arr[tmask, :3].max()) == 0, f"{label}: dirty RGB inside transparent pixels"

        uniq_rgb = len(np.unique(arr[arr[:, :, 3] == 255, :3].reshape(-1, 3), axis=0))
        entry: dict[str, object] = {
            "size": f"{img.width}x{img.height}",
            "alpha": uniq_a,
            "unique_colors": uniq_rgb,
        }
        if label.startswith("bg_"):
            seam, madj, ratio_p95 = _seam_ratio(arr)
            # Every parallax seam should be smooth compared to typical 95th-percentile intra-tile column jumps
            assert ratio_p95 <= 1.35, f"{label}: suspicious wrap seam! seam={seam:.2f}, mean={madj:.2f}, ratio_p95={ratio_p95:.2f}"
            entry["seam_diff"] = round(seam, 2)
            entry["mean_col_diff"] = round(madj, 2)
            entry["seam_vs_p95"] = round(ratio_p95, 2)
        stats[label] = entry

    # 2. Mid-ground airy gameplay zone check (y=115..208)
    mid_arr = np.array(mid, dtype=np.uint8)
    band = mid_arr[115:209, :, 3]
    airy_ratio = float((band == 0).mean())
    assert airy_ratio >= 0.70, f"bg_cavern_mid play band y=115..208 not airy enough: {airy_ratio:.2%}"
    stats["mid_airy_y115_208"] = f"{airy_ratio * 100:.1f}% open"

    # 3. Ground top stone lip check (y=0..4 contains #1c1420 outline across all 480 columns)
    g_arr = np.array(ground, dtype=np.uint8)
    assert bool((g_arr[2:, :, 3] == 255).all()), "bg_cavern_ground must be opaque for y=2..63"
    ink_rgb = np.array(INK[:3], dtype=np.uint8)
    has_ink_top = np.any(np.all(g_arr[0:5, :, :3] == ink_rgb, axis=2) & (g_arr[0:5, :, 3] == 255), axis=0)
    assert bool(has_ink_top.all()), "bg_cavern_ground missing #1c1420 lip pixel on some columns"

    # 4. Strict per-cell checks for cavern_sheet.png (24 frames of 32x32)
    s_arr = np.array(sheet, dtype=np.uint8)
    cell_summaries: list[str] = []
    for idx, (name, _fn) in enumerate(FRAME_SPECS):
        col = idx % COLS
        row = idx // COLS
        cell = s_arr[row * CELL:(row + 1) * CELL, col * CELL:(col + 1) * CELL]
        opaque = cell[:, :, 3] == 255
        count = int(opaque.sum())
        assert count >= 80, f"frame {idx} ({name}) too sparse: {count} px"
        # ZERO opaque pixels touching edges 0 or 31!
        assert not bool(opaque[0, :].any()), f"frame {idx} ({name}) touches top edge y=0"
        assert not bool(opaque[CELL - 1, :].any()), f"frame {idx} ({name}) touches bottom edge y=31"
        assert not bool(opaque[:, 0].any()), f"frame {idx} ({name}) touches left edge x=0"
        assert not bool(opaque[:, CELL - 1].any()), f"frame {idx} ({name}) touches right edge x=31"
        # Bounding box
        ys, xs = np.where(opaque)
        x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
        # Verify #1c1420 outline pixels present
        ink_px = int((np.all(cell[:, :, :3] == ink_rgb, axis=2) & opaque).sum())
        assert ink_px >= 28, f"frame {idx} ({name}) missing crisp #1c1420 outline ({ink_px} px)"

        if row == 0:
            assert y1 == GROUND_Y, f"frame {idx} ({name}) expected grounded y={GROUND_Y}, got y1={y1}"
            row_op = opaque[GROUND_Y, :]
            row_ink = np.all(cell[GROUND_Y, row_op, :3] == ink_rgb, axis=1)
            assert bool(row_ink.all()), f"frame {idx} ({name}) row y={GROUND_Y} has non-#1c1420 pixel"
        else:
            bcx = (x0 + x1) * 0.5
            bcy = (y0 + y1) * 0.5
            assert abs(bcx - 15.5) <= 2.5 and abs(bcy - 15.5) <= 2.5, (
                f"frame {idx} ({name}) off-center: ({bcx:.1f}, {bcy:.1f})"
            )
        cell_summaries.append(f"{idx:02d}:{name}[{x0}..{x1},{y0}..{y1}]={count}px")

    stats["cells_verified"] = len(cell_summaries)
    stats["cell_summaries"] = cell_summaries
    return stats


# ==============================================================================
# CRISP 3x5 / 4x5 PIXEL BITMAP FONT FOR PREVIEW LABELS (Zero fuzzy text!)
# ==============================================================================

_FONT_3X5: dict[str, tuple[str, ...]] = {
    "A": (".#.", "#.#", "###", "#.#", "#.#"),
    "B": ("##.", "#.#", "##.", "#.#", "##."),
    "C": (".##", "#..", "#..", "#..", ".##"),
    "D": ("##.", "#.#", "#.#", "#.#", "##."),
    "E": ("###", "#..", "##.", "#..", "###"),
    "F": ("###", "#..", "##.", "#..", "#.."),
    "G": (".##", "#..", "#.#", "#.#", ".##"),
    "H": ("#.#", "#.#", "###", "#.#", "#.#"),
    "I": ("###", ".#.", ".#.", ".#.", "###"),
    "J": ("..#", "..#", "..#", "#.#", ".#."),
    "K": ("#.#", "#.#", "##.", "#.#", "#.#"),
    "L": ("#..", "#..", "#..", "#..", "###"),
    "M": ("#.#", "###", "###", "#.#", "#.#"),
    "N": ("###", "#.#", "#.#", "#.#", "#.#"),
    "O": (".#.", "#.#", "#.#", "#.#", ".#."),
    "P": ("##.", "#.#", "##.", "#..", "#.."),
    "Q": (".#.", "#.#", "#.#", "##.", "..#"),
    "R": ("##.", "#.#", "##.", "#.#", "#.#"),
    "S": (".##", "#..", ".#.", "..#", "##."),
    "T": ("###", ".#.", ".#.", ".#.", ".#."),
    "U": ("#.#", "#.#", "#.#", "#.#", "###"),
    "V": ("#.#", "#.#", "#.#", "#.#", ".#."),
    "W": ("#.#", "#.#", "###", "###", "#.#"),
    "X": ("#.#", "#.#", ".#.", "#.#", "#.#"),
    "Y": ("#.#", "#.#", ".#.", ".#.", ".#."),
    "Z": ("###", "..#", ".#.", "#..", "###"),
    "0": ("###", "#.#", "#.#", "#.#", "###"),
    "1": (".#.", "##.", ".#.", ".#.", "###"),
    "2": ("###", "..#", "###", "#..", "###"),
    "3": ("###", "..#", "###", "..#", "###"),
    "4": ("#.#", "#.#", "###", "..#", "..#"),
    "5": ("###", "#..", "###", "..#", "###"),
    "6": ("###", "#..", "###", "#.#", "###"),
    "7": ("###", "..#", "..#", ".#.", ".#."),
    "8": ("###", "#.#", "###", "#.#", "###"),
    "9": ("###", "#.#", "###", "..#", "###"),
    "_": ("...", "...", "...", "...", "###"),
    "-": ("...", "...", "###", "...", "..."),
    ":": ("...", ".#.", "...", ".#.", "..."),
    ".": ("...", "...", "...", "...", ".#."),
    "/": ("..#", "..#", ".#.", "#..", "#.."),
    "+": ("...", ".#.", "###", ".#.", "..."),
    "=": ("...", "###", "...", "###", "..."),
    "(": (".#.", "#..", "#..", "#..", ".#."),
    ")": (".#.", "..#", "..#", "..#", ".#."),
    " ": ("...", "...", "...", "...", "..."),
}


def draw_text(img: Image.Image, x: int, y: int, text: str, color: RGBA, scale: int = 1) -> None:
    arr = img.load()
    w, h = img.size
    cx = x
    for ch in text.upper():
        glyph = _FONT_3X5.get(ch, _FONT_3X5[" "])
        for gy, row in enumerate(glyph):
            for gx, bit in enumerate(row):
                if bit == "#":
                    for sy in range(scale):
                        for sx in range(scale):
                            px = cx + gx * scale + sx
                            py = y + gy * scale + sy
                            if 0 <= px < w and 0 <= py < h:
                                arr[px, py] = color
        cx += 4 * scale


def make_checker(w: int, h: int, tile: int = 8, c0: RGBA = (30, 26, 42, 255), c1: RGBA = (42, 37, 58, 255)) -> Image.Image:
    yy, xx = np.indices((h, w))
    mask = ((xx // tile) + (yy // tile)) % 2 == 0
    arr = np.empty((h, w, 4), dtype=np.uint8)
    arr[mask] = c0
    arr[~mask] = c1
    return Image.fromarray(arr, mode="RGBA")


def build_preview(
    far: Image.Image,
    mid: Image.Image,
    ground: Image.Image,
    cells: list[PixelCanvas],
) -> Image.Image:
    """
    Build artifacts/cavern_pack_preview.png showing:
      (a) Full composed 480x270 scene scaled 2x (960x540) with floor-prop diorama
      (b) Seamless horizontal wrap seam check at x=480 (tiled 2x 960x270 composed strip + individual rolled +240 strips)
      (c) 3x nearest-neighbor cavern_sheet.png labeled grid on dark checkerboard + mini parchment swatch strip
    """
    pad = 16
    pw = 960 + pad * 2  # 992px wide

    # Compose 1x scene with diorama of all 8 Row-0 floor props grounded cleanly on mine floor (y=206)
    scene_1x = far.copy()
    scene_1x.alpha_composite(mid, (0, 0))
    scene_1x.alpha_composite(ground, (0, BG_H - GROUND_H))  # y=206..269
    diorama_x = [42, 92, 140, 180, 274, 322, 372, 414]
    for idx, dx in enumerate(diorama_x):
        spr = cells[idx].to_image()
        # Ground row y=29 of sprite right onto mine floor curb y=208 (so it stands cleanly in front of curb lip y=206)
        scene_1x.alpha_composite(spr, (dx, 208 - GROUND_Y))

    scene_2x = scene_1x.resize((960, 540), Image.Resampling.NEAREST)

    # Seamless wrap strip (b): 2x horizontally tiled composed scene WITHOUT diorama overlapping seam -> 960x270
    base_1x = far.copy()
    base_1x.alpha_composite(mid, (0, 0))
    base_1x.alpha_composite(ground, (0, BG_H - GROUND_H))
    tiled_2x = Image.new("RGBA", (960, 270))
    tiled_2x.paste(base_1x, (0, 0))
    tiled_2x.paste(base_1x, (480, 0))

    # Individual layer rolled +240px seam strips (compact 312px wide zoomed center band around x=480!)
    def roll_crop(img: Image.Image, crop_w: int = 312) -> Image.Image:
        arr = np.roll(np.array(img, dtype=np.uint8), img.width // 2, axis=1)
        x0 = (img.width - crop_w) // 2
        return Image.fromarray(arr[:, x0:x0 + crop_w], mode="RGBA")

    far_roll = roll_crop(far, 308).resize((308, 173), Image.Resampling.NEAREST)
    mid_roll_bg = make_checker(308, 173, tile=6)
    mid_roll_bg.alpha_composite(roll_crop(mid, 308).resize((308, 173), Image.Resampling.NEAREST))
    gnd_roll_bg = make_checker(308, 128, tile=6)
    gnd_roll_bg.alpha_composite(roll_crop(ground, 154).resize((308, 128), Image.Resampling.NEAREST))

    # Section (c): 3x labeled grid of cavern_sheet.png (8x3 cells, each 32*3 = 96px + label space)
    cell_px = CELL * 3  # 96
    gap_x = 18
    gap_y = 28
    grid_w = COLS * cell_px + (COLS - 1) * gap_x  # 8*96 + 7*18 = 894
    grid_h = ROWS * (cell_px + gap_y) - 6         # 3*124 - 6 = 366

    # Total preview height
    y_a = 38
    y_b = y_a + 540 + 34
    y_b2 = y_b + 270 + 28
    y_c = y_b2 + 173 + 38
    y_parch = y_c + grid_h + 26
    ph = y_parch + 96 + 24

    out = Image.new("RGBA", (pw, ph), hx("#120f1c"))

    # Top title banner
    draw_text(out, pad, 12, "KITTY GARDEN - SPRINT 21 CRYSTAL CAVERN ASSET PACK PREVIEW (GOAL-20)", hx("#ffd54a"), scale=2)

    # (a) Full composed parallax + diorama
    draw_text(out, pad, y_a - 12, "(A) COMPOSED PARALLAX SCENE 2X (960X540) - FAR + MID + GROUND + ROW 0 FLOOR PROPS DIORAMA", hx("#94f2e6"), scale=1)
    out.paste(scene_2x, (pad, y_a))

    # (b) Seamless horizontal wrap seam check at x=480
    draw_text(out, pad, y_b - 12, "(B) SEAMLESS HORIZONTAL WRAP CHECK (2X TILED 960X270) - SEAM AT X=480 (ARROWS ABOVE/BELOW)", hx("#dc9eff"), scale=1)
    out.paste(tiled_2x, (pad, y_b))
    # Tiny crisp yellow seam marker chevrons strictly OUTSIDE image pixels!
    sx_mark = pad + 480
    for d in range(5):
        out.putpixel((sx_mark - d, y_b - 2 - d), hx("#ffd54a"))
        out.putpixel((sx_mark + d, y_b - 2 - d), hx("#ffd54a"))
        out.putpixel((sx_mark - d, y_b + 270 + 1 + d), hx("#ffd54a"))
        out.putpixel((sx_mark + d, y_b + 270 + 1 + d), hx("#ffd54a"))
    draw_text(out, sx_mark + 8, y_b + 272, "X=480 SEAM", hx("#ffd54a"), scale=1)

    # Individual rolled +240px strips
    bx0, bx1, bx2 = pad, pad + 326, pad + 652
    draw_text(out, bx0, y_b2 - 11, "FAR ROLLED +240PX (CENTER SEAM)", hx("#b0d8f7"), scale=1)
    out.paste(far_roll, (bx0, y_b2))
    draw_text(out, bx1, y_b2 - 11, "MID ROLLED +240PX (BINARY ALPHA)", hx("#94f2e6"), scale=1)
    out.paste(mid_roll_bg, (bx1, y_b2))
    draw_text(out, bx2, y_b2 - 11, "GROUND ROLLED +240PX (2X ZOOM)", hx("#ffd54a"), scale=1)
    out.paste(gnd_roll_bg, (bx2, y_b2 + 22))
    for rx_m in (bx0 + 154, bx1 + 154, bx2 + 154):
        for dy in range(4):
            out.putpixel((rx_m, y_b2 - 1 - dy if rx_m != bx2 + 154 else y_b2 + 21 - dy), hx("#ffd54a"))
            out.putpixel((rx_m, y_b2 + 173 + dy if rx_m != bx2 + 154 else y_b2 + 150 + dy), hx("#ffd54a"))

    # (c) 3x nearest-neighbor cavern_sheet.png labeled grid on dark checkerboard
    draw_text(out, pad, y_c - 14, "(C) CAVERN_SHEET.PNG (256X96 -> 3X NEAREST, 8X3 CELLS OF 32X32) ON DARK CHECKERBOARD", hx("#ffd54a"), scale=1)
    gx_start = (pw - grid_w) // 2
    for idx, (name, _fn) in enumerate(FRAME_SPECS):
        col = idx % COLS
        row = idx // COLS
        cx = gx_start + col * (cell_px + gap_x)
        cy = y_c + row * (cell_px + gap_y)
        # Subtle border box + dark checkerboard
        border = Image.new("RGBA", (cell_px + 2, cell_px + 2), hx("#4a4269"))
        out.paste(border, (cx - 1, cy - 1))
        chk = make_checker(cell_px, cell_px, tile=6, c0=(26, 22, 38, 255), c1=(38, 33, 54, 255))
        # Subtle ground reference guide line for Row 0 at y=29*3+2 (strictly behind sprite)
        if row == 0:
            ca = np.array(chk, dtype=np.uint8)
            ca[GROUND_Y * 3 + 2, :, :] = (78, 66, 110, 255)
            chk = Image.fromarray(ca, mode="RGBA")
        spr_3x = cells[idx].to_image().resize((cell_px, cell_px), Image.Resampling.NEAREST)
        chk.alpha_composite(spr_3x)
        out.paste(chk, (cx, cy))
        # Crisp short readable label under each cell
        short = name.replace("relic_", "")
        lbl = f"{idx:02d} {short}"
        if len(lbl) > 15:
            lbl = lbl[:15]
        draw_text(out, cx, cy + cell_px + 5, lbl, hx("#e0f3ff") if row == 0 else hx("#fff2a6") if idx < 12 else hx("#fae8ff"), scale=1)
        if row == 0:
            draw_text(out, cx, cy + cell_px + 13, "Y=29 GROUNDED", hx("#7fd175"), scale=1)
        elif idx < 12:
            draw_text(out, cx, cy + cell_px + 13, "PICKAXE ICON", hx("#fab387"), scale=1)
        else:
            draw_text(out, cx, cy + cell_px + 13, "RELIC ICON", hx("#dc9eff"), scale=1)

    # Bonus warm parchment outline check strip (all 16 row 1..2 icons at 1.5->2x? use exact 2x 64x64 for row 1/2 in two compact halves? No, exact 1x + 2x crisp!)
    # Fit 12? Actually 256*3 = 768 fits inside 960 at exact 1x and 3x! Let's show native 1x cavern_sheet + 1x on warm cream parchment side-by-side!
    draw_text(out, pad, y_parch - 12, "(D) NATIVE 1X READABILITY CHECK: ON DARK CAVERN BACKDROP VS WARM KITTY GARDEN CREAM PARCHMENT", hx("#ebd6b2"), scale=1)
    sheet_img = Image.new("RGBA", (SHEET_W, SHEET_H))
    for idx, c in enumerate(cells):
        sheet_img.paste(c.to_image(), ((idx % COLS) * CELL, (idx // COLS) * CELL))
    dark_box = Image.new("RGBA", (SHEET_W + 16, SHEET_H), hx("#1c1833"))
    dark_box.alpha_composite(sheet_img, (8, 0))
    parch_box = Image.new("RGBA", (SHEET_W + 16, SHEET_H), hx("#f2e4c8"))
    parch_box.alpha_composite(sheet_img, (8, 0))
    out.paste(dark_box, (pad, y_parch))
    out.paste(parch_box, (pad + SHEET_W + 32, y_parch))
    # Also include 3x zoom snippet of sleepy_mole & cave_frog on parchment on the right for charm check!
    parch_duo = Image.new("RGBA", (224, SHEET_H), hx("#f2e4c8"))
    parch_duo.alpha_composite(cells[6].to_image().resize((96, 96), Image.Resampling.NEAREST), (8, 0))
    parch_duo.alpha_composite(cells[7].to_image().resize((96, 96), Image.Resampling.NEAREST), (118, 0))
    out.paste(parch_duo, (pad + (SHEET_W + 32) * 2 + 12, y_parch))

    return out


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Sprint 21 Crystal Cavern pixel-art asset pack.")
    parser.add_argument("--no-preview", action="store_true", help="Skip generating artifacts/cavern_pack_preview.png")
    args = parser.parse_args()

    BG_DIR.mkdir(parents=True, exist_ok=True)
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)

    far_img = build_bg_cavern_far().to_image()
    mid_img = build_bg_cavern_mid().to_image()
    ground_img = build_bg_cavern_ground().to_image()
    sheet_cv, cells = build_cavern_sheet()
    sheet_img = sheet_cv.to_image()

    stats = verify_all(far_img, mid_img, ground_img, sheet_img)

    p_far = BG_DIR / "bg_cavern_far.png"
    p_mid = BG_DIR / "bg_cavern_mid.png"
    p_gnd = BG_DIR / "bg_cavern_ground.png"
    p_sht = SPRITES_DIR / "cavern_sheet.png"

    far_img.save(p_far, format="PNG", optimize=True)
    mid_img.save(p_mid, format="PNG", optimize=True)
    ground_img.save(p_gnd, format="PNG", optimize=True)
    sheet_img.save(p_sht, format="PNG", optimize=True)

    print("=== Crystal Cavern Pack Generated & Verified (SEED=%d) ===" % SEED)
    for k in ("bg_cavern_far", "bg_cavern_mid", "bg_cavern_ground", "cavern_sheet"):
        print(f"  {k:18s}: {stats[k]}")
    print(f"  mid_airy_y115_208 : {stats['mid_airy_y115_208']}")
    print(f"  cells_verified    : {stats['cells_verified']}/24 (zero edge touches, Row 0 grounded y={GROUND_Y})")
    for row in range(ROWS):
        chunk = stats["cell_summaries"][row * COLS:(row + 1) * COLS]  # type: ignore[index]
        print(f"  Row {row}: " + " | ".join(chunk))

    if not args.no_preview:
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        prev = build_preview(far_img, mid_img, ground_img, cells)
        p_prev = ARTIFACTS_DIR / "cavern_pack_preview.png"
        prev.save(p_prev, format="PNG", optimize=True)
        print(f"  preview           : {p_prev} ({prev.width}x{prev.height})")


if __name__ == "__main__":
    main()
