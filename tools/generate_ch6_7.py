"""
Deterministic 16-bit Pixel Art Generator — Sprint 15 (GOAL-15, v0.15.0)
Chapters 6 (Volcano Forge) & 7 (Frost Glacier)
Kitty Garden: Whiskers & Waves

Generates:
  1. 6 seamless horizontally wrapping (mod 480) RGBA parallax layers (`public/assets/bg/`):
     - bg_ch6_far.png  (480x150), bg_ch6_mid.png  (480x130), bg_ch6_road.png  (480x72)
     - bg_ch7_far.png  (480x150), bg_ch7_mid.png  (480x130), bg_ch7_road.png  (480x72)
  2. 4 animated regular enemies (`public/assets/sprites/enemies_sheet_2.png`, 144x144, 4x4 of 36x36):
     - row 0: ember_beetle | row 1: cinder_imp | row 2: frost_puffin | row 3: glacier_walrus
  3. 2 animated chapter bosses (`public/assets/sprites/bosses_sheet_2.png`, 144x72, 4x2 of 36x36):
     - row 0: magma_tortoise (Pyroclast) | row 1: yeti_penguin (Lord Shiver)
  4. 2 boss dialogue portraits (`public/assets/sprites/boss_portraits_2.png`, 64x32, 2x 32x32):
     - frame 0: Pyroclast | frame 1: Lord Shiver
  5. 4 processed RGB story cards (`public/assets/art/`, exact 16:9 center-crop, LANCZOS + mild unsharp):
     - story_ch6_volcano.png (480x270), story_ch6_volcano_hd.png (960x540)
     - story_ch7_glacier.png (480x270), story_ch7_glacier_hd.png (960x540)

Strict constraints:
  - Binary alpha {0, 255} on all 9 RGBA PNGs (zero semi-transparent pixels).
  - Crisp 1px #1c1420 dark outlines on mid/road/sprite/portrait silhouettes.
  - 4x4 ordered Bayer dithering for magma haze, aurora curtains, smoke plumes & lantern halos.
  - All enemies & bosses face LEFT toward x=0 Cat Wagon, grounded at y=33.
  - Both boss portraits grounded flat at y=29 inside 32x32 cells.

Usage:
    py tools/generate_ch6_7.py
    py tools/generate_ch6_7.py --preview
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
from typing import Callable, Dict, Iterable, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BG_DIR = ROOT / "public" / "assets" / "bg"
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ART_DIR = ROOT / "public" / "assets" / "art"
ARTIFACTS_DIR = ROOT / "artifacts"

STORY_SOURCES: List[Tuple[Path, str]] = [
    (
        Path(
            r"C:\Users\ADMIN\.gemini\antigravity\brain\bfd6d390-46d5-4bcd-9cad-a9b6b8fa7b4b"
            r"\volcano_forge_chapter_1796458689688.jpg"
        ),
        "story_ch6_volcano",
    ),
    (
        Path(
            r"C:\Users\ADMIN\.gemini\antigravity\brain\bfd6d390-46d5-4bcd-9cad-a9b6b8fa7b4b"
            r"\frost_glacier_story_1796458689540.jpg"
        ),
        "story_ch7_glacier",
    ),
]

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
    s = code.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def bayer(x: int, y: int) -> float:
    return float(BAYER_4X4[y & 3, x & 3])


def hash2(x: int, y: int, seed: int = 0) -> float:
    """Deterministic repeatable pseudo-random value in [0, 1)."""
    n = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return n / 4294967296.0


def pick_dither(t: float, ramp: Sequence[RGBA], x: int, y: int) -> RGBA:
    """Map t in [0, 1] to a discrete color in ramp via 4x4 ordered Bayer dithering."""
    if t <= 0.0:
        return ramp[0]
    if t >= 1.0:
        return ramp[-1]
    scaled = t * (len(ramp) - 1)
    idx = int(math.floor(scaled))
    frac = scaled - idx
    if idx >= len(ramp) - 1:
        return ramp[-1]
    return ramp[idx + 1] if frac > bayer(x, y) else ramp[idx]


def roll_x(img: Image.Image, shift: int) -> Image.Image:
    arr = np.array(img, dtype=np.uint8)
    return Image.fromarray(np.roll(arr, shift, axis=1), mode=img.mode)


def add_outline(img: Image.Image, color: RGBA = INK, diag: bool = False) -> Image.Image:
    """Crisp 1px dark outline (non-wrapping, cardinal by default)."""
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
    if diag and h > 1 and w > 1:
        edge[1:, 1:] |= solid[:-1, :-1]
        edge[1:, :-1] |= solid[:-1, 1:]
        edge[:-1, 1:] |= solid[1:, :-1]
        edge[:-1, :-1] |= solid[1:, 1:]
    edge &= ~solid
    out = arr.copy()
    out[edge] = color
    return Image.fromarray(out, mode="RGBA")


def add_outline_wrap_x(
    img: Image.Image,
    color: RGBA = INK,
    skip_bottom_row: bool = True,
) -> Image.Image:
    """Crisp 4-neighbor 1px outline wrapping seamlessly across x=0/w."""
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
        if col[3] == 0:
            self.arr[iy, ix] = (0, 0, 0, 0)
        else:
            self.arr[iy, ix] = (col[0], col[1], col[2], 255)

    def get(self, x: int, y: int) -> RGBA:
        ix = int(round(x))
        iy = int(round(y))
        if iy < 0 or iy >= self.h:
            return TRANSPARENT
        if self.wrap_x:
            ix %= self.w
        elif ix < 0 or ix >= self.w:
            return TRANSPARENT
        p = self.arr[iy, ix]
        return (int(p[0]), int(p[1]), int(p[2]), int(p[3]))

    def is_solid(self, x: int, y: int) -> bool:
        return self.get(x, y)[3] > 0

    def px_if_empty(self, x: int, y: int, col: RGBA) -> None:
        if not self.is_solid(x, y):
            self.px(x, y, col)

    def px_if_solid(self, x: int, y: int, col: RGBA) -> None:
        if self.is_solid(x, y):
            self.px(x, y, col)

    def hline(self, x0: int, x1: int, y: int, col: RGBA) -> None:
        if x1 < x0:
            x0, x1 = x1, x0
        for x in range(int(x0), int(x1) + 1):
            self.px(x, y, col)

    def vline(self, x: int, y0: int, y1: int, col: RGBA) -> None:
        if y1 < y0:
            y0, y1 = y1, y0
        for y in range(int(y0), int(y1) + 1):
            self.px(x, y, col)

    def rect(self, x0: int, y0: int, x1: int, y1: int, col: RGBA) -> None:
        if x1 < x0:
            x0, x1 = x1, x0
        if y1 < y0:
            y0, y1 = y1, y0
        for y in range(int(y0), int(y1) + 1):
            for x in range(int(x0), int(x1) + 1):
                self.px(x, y, col)

    def box_outline(self, x0: int, y0: int, x1: int, y1: int, col: RGBA) -> None:
        self.hline(x0, x1, y0, col)
        self.hline(x0, x1, y1, col)
        self.vline(x0, y0, y1, col)
        self.vline(x1, y0, y1, col)

    def line(self, x0: int, y0: int, x1: int, y1: int, col: RGBA) -> None:
        ix0, iy0 = int(round(x0)), int(round(y0))
        ix1, iy1 = int(round(x1)), int(round(y1))
        dx = abs(ix1 - ix0)
        dy = -abs(iy1 - iy0)
        sx = 1 if ix0 < ix1 else -1
        sy = 1 if iy0 < iy1 else -1
        err = dx + dy
        while True:
            self.px(ix0, iy0, col)
            if ix0 == ix1 and iy0 == iy1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                ix0 += sx
            if e2 <= dx:
                err += dx
                iy0 += sy

    def ellipse(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        col: RGBA,
        fn: Optional[Callable[[int, int, float, float], Optional[RGBA]]] = None,
    ) -> None:
        if rx <= 0 or ry <= 0:
            return
        x0 = int(math.floor(cx - rx - 1))
        x1 = int(math.ceil(cx + rx + 1))
        y0 = int(math.floor(cy - ry - 1))
        y1 = int(math.ceil(cy + ry + 1))
        for y in range(y0, y1 + 1):
            ny = (y - cy) / ry
            for x in range(x0, x1 + 1):
                nx = (x - cx) / rx
                if nx * nx + ny * ny <= 1.0:
                    if fn is not None:
                        c = fn(x, y, nx, ny)
                        if c is not None:
                            self.px(x, y, c)
                    else:
                        self.px(x, y, col)

    def poly(self, pts: Sequence[Tuple[float, float]], col: RGBA) -> None:
        """Scanline-fill a polygon on integer grid (supports horizontal wrapping)."""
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
                xa = int(math.floor(xs[i]))
                xb = int(math.ceil(xs[i + 1] - 0.5))
                if xb >= xa:
                    self.hline(xa, xb, y, col)

    def poly_fn(
        self,
        pts: Sequence[Tuple[float, float]],
        fn: Callable[[int, int], Optional[RGBA]],
    ) -> None:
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
                xa = int(math.floor(xs[i]))
                xb = int(math.ceil(xs[i + 1] - 0.5))
                for x in range(xa, xb + 1):
                    c = fn(x, y)
                    if c is not None:
                        self.px(x, y, c)

    def dither_halo(
        self,
        cx: float,
        cy: float,
        radius: float,
        col_inner: RGBA,
        col_outer: RGBA,
        strength: float = 0.72,
        only_empty: bool = False,
    ) -> None:
        r_int = int(math.ceil(radius))
        for dy in range(-r_int, r_int + 1):
            y = int(round(cy + dy))
            if y < 0 or y >= self.h:
                continue
            for dx in range(-r_int, r_int + 1):
                d = math.hypot(dx, dy)
                if d > radius:
                    continue
                x = int(round(cx + dx))
                if only_empty and self.is_solid(x, y):
                    continue
                t = 1.0 - (d / radius)
                prob = (t ** 1.65) * strength
                wx = x % self.w if self.wrap_x else x
                if prob > bayer(wx, y):
                    c = col_inner if t > 0.48 else col_outer
                    self.px(x, y, c)

    def blit(self, other: "PixelCanvas", ox: int = 0, oy: int = 0) -> None:
        for y in range(other.h):
            ty = oy + y
            if ty < 0 or ty >= self.h:
                continue
            for x in range(other.w):
                a = other.arr[y, x, 3]
                if a > 0:
                    tx = ox + x
                    if self.wrap_x:
                        tx %= self.w
                    elif tx < 0 or tx >= self.w:
                        continue
                    self.arr[ty, tx] = (
                        other.arr[y, x, 0],
                        other.arr[y, x, 1],
                        other.arr[y, x, 2],
                        255,
                    )

    def to_image(self) -> Image.Image:
        return Image.fromarray(self.arr, mode="RGBA")

    @classmethod
    def from_image(cls, img: Image.Image, wrap_x: bool = False) -> "PixelCanvas":
        rgba = img.convert("RGBA")
        c = cls(rgba.width, rgba.height, wrap_x=wrap_x)
        arr = np.array(rgba, dtype=np.uint8)
        arr[:, :, 3] = np.where(arr[:, :, 3] > 0, 255, 0).astype(np.uint8)
        c.arr = arr
        return c


def draw_smoke_plume(
    cv: PixelCanvas,
    sx: float,
    sy: float,
    height: int,
    drift_x: float,
    ramp: Sequence[RGBA],
    seed: int,
    base_r: float = 2.6,
    top_r: float = 7.5,
) -> None:
    """Draw a curling 4x4 Bayer-dithered smoke plume drifting upward."""
    steps = max(8, height)
    for i in range(steps):
        t = i / max(1, steps - 1)
        cy = sy - t * height
        wobble = math.sin(t * 7.2 + seed * 1.7) * (1.2 + 2.5 * t)
        cx = sx + drift_x * (t ** 1.15) + wobble
        rad = base_r + (top_r - base_r) * (t ** 0.78)
        density = (1.0 - t) * 0.88 + 0.08
        if t > 0.75:
            density *= (1.0 - t) / 0.25
        r_int = int(math.ceil(rad))
        for dy in range(-r_int, r_int + 1):
            y = int(round(cy + dy))
            if y < 0 or y >= cv.h:
                continue
            for dx in range(-r_int, r_int + 1):
                d = math.hypot(dx, dy)
                if d > rad:
                    continue
                edge = 1.0 - (d / rad)
                p = density * (edge ** 0.9)
                x = int(round(cx + dx))
                wx = x % cv.w if cv.wrap_x else x
                if p > bayer(wx, y):
                    shade = min(1.0, max(0.0, t * 0.55 + (dx < 0) * 0.15 + edge * 0.35))
                    cv.px(x, y, pick_dither(shade, ramp, wx, y))


def wrap_dx(x: float, center: float, width: int = 480) -> float:
    d = (x - center) % width
    if d > width * 0.5:
        d -= width
    return d


# =============================================================================
# 1. CH.6 — VOLCANO FORGE PARALLAX (480x150, 480x130, 480x72)
# =============================================================================

def gen_ch6_far() -> Image.Image:
    """Ch.6 Far (480x150): jagged volcanic caldera peaks, rising Bayer magma haze, smoking craters."""
    W, H = 480, 150
    cv = PixelCanvas(W, H, wrap_x=True)

    # Palette (warm crimson-plum volcanic dusk inspired by volcano_forge_chapter)
    smoke_ramp = [hx("#63333d"), hx("#87494b"), hx("#b06b5c"), hx("#d69170")]
    far_ridge_dark = hx("#4e2236")
    far_ridge_mid = hx("#632b3e")
    far_ridge_lit = hx("#873943")
    far_rim = hx("#c7543c")

    magma_haze_hi = hx("#ffbe4f")
    magma_haze_mid = hx("#f27230")
    magma_haze_lo = hx("#c73832")

    pk_deep = hx("#251422")
    pk_dark = hx("#351c2a")
    pk_mid = hx("#4a2632")
    pk_warm = hx("#663139")
    pk_rim = hx("#bd4b36")
    pk_hot = hx("#f28234")

    # 1. Distant atmospheric Bayer-dithered magma haze ribbon sitting high behind craters
    for x in range(W):
        ang = 2.0 * math.pi * x / W
        haze_top = 48 + math.sin(ang * 2 + 0.5) * 10 + math.cos(ang * 3 - 0.8) * 6
        for y in range(max(0, int(haze_top)), H):
            t = (y - haze_top) / max(1.0, (118 - haze_top))
            t = min(1.0, max(0.0, t))
            if y < 96:
                prob = (t ** 1.35) * 0.52
                if prob > bayer(x, y):
                    cv.px(x, y, pick_dither(t, [magma_haze_lo, magma_haze_mid, magma_haze_hi], x, y))

    # 2. Distant back caldera smoking plumes (behind back ridge)
    draw_smoke_plume(cv, 132, 62, 50, 18, smoke_ramp, seed=11, base_r=3.0, top_r=9.0)
    draw_smoke_plume(cv, 378, 56, 48, 16, smoke_ramp, seed=29, base_r=2.8, top_r=8.5)

    # 3. Back volcanic ridge silhouette (period mod 480)
    back_peaks = [
        (30, 62, 46, False),
        (132, 54, 58, True),   # distant flat crater
        (246, 58, 52, False),
        (378, 50, 60, True),   # distant flat crater
        (454, 66, 38, False),
    ]
    for x in range(W):
        ang = 2.0 * math.pi * x / W
        base_y = 92 + math.sin(ang * 2) * 5 + math.sin(ang * 5 + 1.1) * 3
        best_y = base_y
        slope_dir = 0.0
        in_crater = False
        for px_c, py_top, half_w, crater in back_peaks:
            dx = wrap_dx(x, px_c, W)
            adx = abs(dx)
            if adx < half_w:
                u = adx / half_w
                # Jagged volcanic slope with periodic crags
                crag = math.sin(dx * 0.34 + px_c) * 2.2 * (1.0 - u)
                py = py_top + (base_y - py_top) * (u ** 0.88) + crag
                if crater and adx < 9:
                    dip = (1.0 - (adx / 9.0) ** 2) * 5.0
                    py = py_top + 2.5 + dip
                    in_crater = True
                if py < best_y:
                    best_y = py
                    slope_dir = -1.0 if dx < 0 else 1.0
        iy = int(round(best_y))
        for y in range(max(0, iy), H):
            depth = y - iy
            if depth == 0:
                col = far_rim if (in_crater or slope_dir < 0) else far_ridge_lit
            elif depth <= 3 and slope_dir < 0:
                col = far_ridge_lit
            else:
                col = far_ridge_mid if slope_dir < 0 else far_ridge_dark
            cv.px(x, y, col)
        if in_crater:
            # Subtle orange crater glow inside distant cone
            for dy in range(1, 10):
                p = (1.0 - dy / 10.0) * 0.65
                if p > bayer(x, iy - dy):
                    cv.px(x, iy - dy, magma_haze_hi if dy < 4 else magma_haze_mid)

    # 4. Mid-valley glowing crimson-orange Bayer magma haze separating back & front peaks
    for x in range(W):
        ang = 2.0 * math.pi * x / W
        top = 74 + math.sin(ang * 3 + 1.4) * 7 + math.cos(ang * 2) * 5
        for y in range(int(top), 130):
            t = max(0.0, (y - top) / 52.0)
            prob = min(0.88, (t ** 1.15) * 0.82)
            if prob > bayer(x, y):
                c = pick_dither(min(1.0, t * 1.15), [magma_haze_lo, magma_haze_mid, magma_haze_hi], x, y)
                cv.px(x, y, c)

    # 5. Hero front caldera smoking plumes & rising glow
    draw_smoke_plume(cv, 72, 24, 24, 14, [hx("#4d2530"), hx("#7a3c42"), hx("#aa6054"), hx("#d68e6b")], seed=3, base_r=4.2, top_r=10.5)
    draw_smoke_plume(cv, 308, 30, 29, 17, [hx("#4d2530"), hx("#7a3c42"), hx("#aa6054"), hx("#d68e6b")], seed=7, base_r=3.8, top_r=9.5)

    # Intense glowing crater halos above the two hero volcanoes
    cv.dither_halo(72, 24, 26, magma_haze_hi, magma_haze_mid, strength=0.78, only_empty=False)
    cv.dither_halo(308, 30, 24, magma_haze_hi, magma_haze_mid, strength=0.74, only_empty=False)

    # 6. Hero jagged dark volcanic caldera peaks (4 major peaks, seamless mod 480)
    # tuple: (cx, top_y, left_w, right_w, crater_half_w, ridge_skew)
    front_peaks = [
        (72, 18, 66, 70, 12, -0.10),   # Mount Pyroclast (big caldera cone)
        (194, 34, 48, 42, 0, 0.14),    # Jagged obsidian spire
        (228, 48, 34, 38, 0, -0.18),   # Twin shoulder fang
        (308, 24, 62, 66, 11, 0.08),   # Eastern forge caldera
        (418, 36, 54, 58, 0, -0.12),   # Sharp jagged western tooth
    ]
    ridge_y = [108] * W
    ridge_info: List[Tuple[float, bool, float]] = [(0.0, False, 0.0)] * W

    for x in range(W):
        ang = 2.0 * math.pi * x / W
        base_y = 104 + math.sin(ang * 2 - 0.5) * 4 + math.cos(ang * 4 + 0.9) * 2.5
        best_y = base_y
        best_side = 0.0
        best_crater = False
        best_rel = 0.0
        for cx, ty, lw, rw, cw, skew in front_peaks:
            dx = wrap_dx(x, cx, W)
            span = lw if dx < 0 else rw
            adx = abs(dx)
            if adx < span:
                u = adx / span
                jag = (
                    math.sin(dx * 0.27 + cx * 0.13) * 3.2
                    + math.cos(dx * 0.61 - cx * 0.2) * 1.4
                ) * (1.0 - u * 0.65)
                py = ty + (base_y - ty) * (u ** 0.84) + jag
                is_cr = False
                if cw > 0 and adx <= cw:
                    rim_t = adx / cw
                    py = ty + (1.0 - rim_t ** 2) * 6.0 + math.sin(dx * 0.9) * 0.8
                    is_cr = True
                if py < best_y:
                    best_y = py
                    best_side = -1.0 if dx < 0 else 1.0
                    best_crater = is_cr
                    best_rel = dx / span
        ridge_y[x] = max(4, int(round(best_y)))
        ridge_info[x] = (best_side, best_crater, best_rel)

    for x in range(W):
        top_y = ridge_y[x]
        side, is_cr, rel = ridge_info[x]
        for y in range(top_y, H):
            d = y - top_y
            # Facet ridge line drifting gently with depth
            facet = math.sin((x + d * side * 0.45) * 0.14) + math.cos((x - d * 0.25) * 0.09) * 0.5
            if d == 0:
                col = pk_hot if is_cr else (pk_rim if side < 0 else pk_warm)
            elif d == 1 and is_cr:
                col = pk_rim
            elif d <= 4 and side < 0 and facet > -0.2:
                col = pk_warm
            elif side < 0:
                col = pk_mid if facet > 0.1 else pk_dark
            else:
                col = pk_dark if facet > 0.35 else pk_deep
            # Glowing vertical lava trickle fissures down both hero calderas
            for cx_v, top_v in ((72, 22), (308, 28)):
                dv = wrap_dx(x, cx_v, W)
                if abs(dv) < 28 and y > top_v + 2 and y < 108:
                    vein1 = -5 - (y - top_v) * 0.22 + math.sin(y * 0.19) * 2.2
                    vein2 = 4 + (y - top_v) * 0.18 + math.cos(y * 0.16 + cx_v) * 2.0
                    if abs(dv - vein1) < 0.85 or (y < top_v + 48 and abs(dv - vein2) < 0.72):
                        col = hx("#ffcf54") if y < top_v + 20 else hx("#f26b26")
                    elif abs(dv - vein1) < 1.9:
                        col = hx("#8f2c2b")
            # Warm horizon magma mist rising across bottom of far layer (visible through mid arches!)
            if y >= 90:
                mt = (y - 90) / 59.0
                if mt * 0.96 > bayer(x, y):
                    col = pick_dither(
                        min(1.0, mt * 1.18),
                        [hx("#6b262c"), hx("#a63329"), hx("#d94f28"), hx("#f5832f"), hx("#ffc954")],
                        x,
                        y,
                    )
            cv.px(x, y, col)

    # 7. Subtle distant floating glowing cinder embers above peaks
    for i in range(44):
        ex = int(hash2(i, 1, 606) * W)
        ey = int(4 + hash2(i, 2, 606) * (ridge_y[ex] - 2)) if ridge_y[ex] > 10 else 6
        if not cv.is_solid(ex, ey) or hash2(i, 3, 606) > 0.4:
            ecol = hx("#ffe88a") if (i % 4 == 0) else (hx("#ffae3b") if i % 2 == 0 else hx("#f26426"))
            cv.px(ex, ey, ecol)
            if i % 7 == 0 and ey + 1 < H:
                cv.px(ex + 1, ey, hx("#f26426"))

    return cv.to_image()


def _draw_ch6_anvil(cv: PixelCanvas, cx: int, base_y: int, scale: float = 1.0, flip: bool = False) -> None:
    """Monumental dark obsidian-iron smithy anvil silhouette with bevel shading & amber rim."""
    s = scale
    sgn = -1 if flip else 1
    d0 = hx("#1e1623")
    d1 = hx("#2d2233")
    d2 = hx("#43344a")
    hi = hx("#69526b")
    rim = hx("#cf6a3c")
    rune = hx("#ff9d3b")

    # Tapered horn + flat top face
    top_pts = [
        (cx - 19 * s * sgn, base_y - 20 * s),
        (cx + 13 * s * sgn, base_y - 20 * s),
        (cx + 25 * s * sgn, base_y - 19 * s),
        (cx + 13 * s * sgn, base_y - 12 * s),
        (cx - 16 * s * sgn, base_y - 12 * s),
    ]
    cv.poly(top_pts, d1)
    # Waist
    cv.poly(
        [
            (cx - 10 * s, base_y - 12 * s),
            (cx + 9 * s, base_y - 12 * s),
            (cx + 6 * s, base_y - 5 * s),
            (cx - 7 * s, base_y - 5 * s),
        ],
        d0,
    )
    # Foot pedestal
    cv.poly(
        [
            (cx - 15 * s, base_y),
            (cx + 14 * s, base_y),
            (cx + 11 * s, base_y - 5 * s),
            (cx - 12 * s, base_y - 5 * s),
        ],
        d1,
    )
    # Bevel highlights & warm rim light from top sky/furnace
    ty = int(round(base_y - 20 * s))
    xa = int(round(cx - 18 * s * sgn))
    xb = int(round(cx + 22 * s * sgn))
    cv.hline(xa, xb, ty, rim)
    cv.hline(int(round(cx - 17 * s * sgn)), int(round(cx + 12 * s * sgn)), ty + 1, hi)
    cv.hline(int(round(cx - 16 * s * sgn)), int(round(cx + 12 * s * sgn)), ty + 2, d2)
    cv.hline(int(round(cx - 11 * s)), int(round(cx + 10 * s)), int(round(base_y - 5 * s)), d2)
    # Tiny glowing forge rune glyph on anvil waist
    if s >= 0.85:
        ry = int(round(base_y - 9 * s))
        rx = int(round(cx))
        cv.px(rx, ry, rune)
        cv.px(rx - 1, ry + 1, hx("#e05a26"))
        cv.px(rx + 1, ry + 1, hx("#e05a26"))
        cv.px(rx, ry + 2, rune)


def _draw_ch6_chimney(cv: PixelCanvas, cx: int, base_y: int, w_bot: int, w_top: int, h: int) -> Tuple[int, int]:
    """Smoking tapered brick forge chimney with iron bands and glowing kiln mouth. Returns smoke emitter (x, y)."""
    br0 = hx("#231926")
    br1 = hx("#342534")
    br2 = hx("#4b3544")
    br_lit = hx("#75494a")
    band = hx("#5c5468")
    band_hi = hx("#8f869c")

    for dy in range(h + 1):
        y = base_y - dy
        t = dy / max(1, h)
        hw = (w_bot * (1.0 - t) + w_top * t) * 0.5
        x0 = int(round(cx - hw))
        x1 = int(round(cx + hw))
        row_brick = (dy // 3)
        for x in range(x0, x1 + 1):
            u = (x - x0) / max(1, x1 - x0)
            is_mortar = (dy % 3 == 0) or ((x + (row_brick % 2) * 3) % 6 == 0)
            if is_mortar:
                col = br0
            elif u < 0.25:
                col = br_lit
            elif u < 0.65:
                col = br2
            else:
                col = br1
            cv.px(x, y, col)
    # Molded chimney crown lip
    top_y = base_y - h
    hw_t = w_top // 2 + 2
    cv.rect(cx - hw_t, top_y - 2, cx + hw_t, top_y, br2)
    cv.hline(cx - hw_t, cx + hw_t, top_y - 2, hx("#d46d3d"))
    # Glowing soot rim at very top
    cv.hline(cx - hw_t + 2, cx + hw_t - 2, top_y - 3, hx("#f26b26"))
    # Iron reinforcing bands
    for frac in (0.38, 0.72):
        by = base_y - int(round(h * frac))
        bhw = int(round((w_bot * (1.0 - frac) + w_top * frac) * 0.5)) + 1
        cv.hline(cx - bhw, cx + bhw, by, band)
        cv.hline(cx - bhw, cx - bhw + 3, by, band_hi)
    # Glowing arched furnace kiln mouth at base
    if w_bot >= 14:
        mw = max(3, w_bot // 4)
        mh = min(8, h // 3)
        for dy in range(mh):
            y = base_y - dy
            span = int(round(mw * math.sqrt(max(0.0, 1.0 - (dy / max(1, mh)) ** 2.2))))
            for dx in range(-span, span + 1):
                dist = abs(dx) / max(1, mw)
                c = hx("#fff0a0") if (dist < 0.35 and dy < mh - 2) else (hx("#ff9f36") if dist < 0.72 else hx("#c73824"))
                cv.px(cx + dx, y, c)
    return (cx, top_y - 4)


def gen_ch6_mid() -> Image.Image:
    """Ch.6 Mid (480x130): obsidian viaduct arches, 3 glowing lava waterfalls, anvils, chimneys, chains."""
    W, H = 480, 130
    arch_cv = PixelCanvas(W, H, wrap_x=True)

    # Palette
    ob0 = hx("#1e1624")
    ob1 = hx("#2b2030")
    ob2 = hx("#3c2d40")
    ob3 = hx("#523f54")
    ob_hi = hx("#755663")
    glow_dim = hx("#7a2d2b")
    glow_mid = hx("#c44d29")
    glow_hi = hx("#f58d34")
    glow_hot = hx("#ffcf5a")

    deck_y = 52
    water_y = 111

    # 1. Above-deck forge monuments (drawn onto arch_cv BEFORE outline so crisp #1c1420 silhouette wraps them!)
    emitters = [
        (*_draw_ch6_chimney(arch_cv, 22, deck_y, 18, 11, 34), 1),
        (*_draw_ch6_chimney(arch_cv, 190, deck_y, 16, 10, 29), 2),
        (*_draw_ch6_chimney(arch_cv, 344, deck_y, 19, 11, 38), 3),
        (*_draw_ch6_chimney(arch_cv, 444, deck_y, 15, 9, 25), 4),
    ]
    _draw_ch6_anvil(arch_cv, 136, deck_y, scale=1.15, flip=False)
    _draw_ch6_anvil(arch_cv, 304, deck_y, scale=0.95, flip=True)

    # Small hanging-chain iron gantry crane on deck near x=264
    arch_cv.rect(257, deck_y - 22, 260, deck_y, ob2)
    arch_cv.line(258, deck_y - 21, 274, deck_y - 26, ob3)
    arch_cv.line(258, deck_y - 20, 274, deck_y - 25, ob1)
    arch_cv.line(260, deck_y - 12, 268, deck_y - 23, ob1)
    for cy in range(deck_y - 24, deck_y - 8, 2):
        arch_cv.px(274, cy, hx("#7b7285"))
        arch_cv.px(274, cy + 1, ob0)
    # Glowing hot ingot crucible hanging from gantry
    arch_cv.rect(271, deck_y - 8, 277, deck_y - 4, ob2)
    arch_cv.hline(272, 276, deck_y - 8, glow_hot)

    # Warm parapet braziers
    for bx in (96, 164, 240, 326, 412, 468):
        arch_cv.rect(bx - 2, deck_y - 4, bx + 2, deck_y - 1, ob2)
        arch_cv.hline(bx - 3, bx + 3, deck_y - 4, ob3)
        arch_cv.px(bx, deck_y - 7, glow_hot)
        arch_cv.hline(bx - 1, bx + 1, deck_y - 6, glow_hi)
        arch_cv.hline(bx - 2, bx + 2, deck_y - 5, glow_mid)

    # 2. Obsidian viaduct parapet & 6 periodic arches (period = 80px, 480 / 6 = 80)
    # Arches centered at x = 20, 100, 180, 260, 340, 420
    # Pillars centered at x = 60, 140, 220, 300, 380, 460
    # 3 Lava waterfalls pour directly over pillars at x = 60, 220, 380 (period = 160px!)
    fall_xs = (60, 220, 380)

    # Battlements along deck top (y=48..52)
    for x in range(W):
        near_fall = any(abs(wrap_dx(x, fx, W)) <= 10 for fx in fall_xs)
        if near_fall:
            # Sluice channel lip
            if abs(wrap_dx(x, min(fall_xs, key=lambda fx: abs(wrap_dx(x, fx, W))), W)) in (9, 10):
                arch_cv.rect(x, deck_y - 4, x, deck_y, ob3)
        elif (x % 16) < 10:
            arch_cv.rect(x, deck_y - 3, x, deck_y, ob2)
            arch_cv.px(x, deck_y - 3, ob_hi if (x % 16) < 8 else ob1)
        arch_cv.px(x, deck_y, ob3)
        arch_cv.px(x, deck_y + 1, ob1)

    # Solid spandrel + pierced vaulted arches (y=52..water_y)
    arch_rx = 27.0
    arch_ry = 26.0
    arch_spring_y = 87
    for x in range(W):
        lx = x % 80
        acx = 20.0
        adx = abs(lx - acx)
        if adx > 40:
            adx = 80 - adx
        for y in range(deck_y + 2, water_y):
            # Test if inside open viaduct arch
            is_open = False
            arch_dist = 99.0
            if adx < arch_rx:
                if y >= arch_spring_y:
                    is_open = True
                    arch_dist = arch_rx - adx
                else:
                    dy = arch_spring_y - y
                    e = math.hypot(adx / arch_rx, dy / arch_ry)
                    if e < 1.0:
                        is_open = True
                    else:
                        arch_dist = (e - 1.0) * arch_rx
            else:
                if y >= arch_spring_y:
                    arch_dist = adx - arch_rx
                else:
                    dy = arch_spring_y - y
                    e = math.hypot(adx / arch_rx, dy / arch_ry)
                    arch_dist = (e - 1.0) * arch_rx

            if is_open:
                continue

            # Ashlar stone block pattern
            row = (y - deck_y) // 6
            bw = 16
            bx = (x + (row % 2) * 8) % bw
            by = (y - deck_y) % 6
            mortar = (by == 0) or (bx == 0)

            # Warm bounce lighting along arch soffits and near the bottom lava basin
            if arch_dist < 2.2:
                col = glow_hi if (y > 76) else glow_mid
            elif arch_dist < 4.8:
                col = ob0 if ((x + y) % 5 == 0) else (glow_dim if y > 68 else ob3)
            elif mortar:
                col = ob0
            elif y == deck_y + 2 or y == deck_y + 3:
                col = ob3 if by != 0 else ob_hi
            elif y > water_y - 10:
                col = glow_dim if (by == 5 or hash2(x, y, 9) > 0.6) else ob2
            else:
                n = hash2(x // bw, row, 44)
                if by == 1 and bx > 1:
                    col = ob3 if n > 0.35 else ob2
                elif by == 5 or bx == bw - 1:
                    col = ob1
                else:
                    col = ob2 if n > 0.45 else ob1
                    if bayer(x, y) > 0.78 and n > 0.6:
                        col = ob3
            # Pillar stepped plinth cap & base
            px_d = abs(lx - 60)
            if y in (arch_spring_y - 1, arch_spring_y) and px_d <= 14:
                col = ob3 if y == arch_spring_y - 1 else ob0
            if y >= water_y - 4 and px_d <= 15:
                col = glow_mid if y == water_y - 1 else (ob3 if y == water_y - 4 else ob1)
            arch_cv.px(x, y, col)

    # 3. Crisp dark wrapping outline around the obsidian viaduct & forge silhouettes
    cv = PixelCanvas.from_image(add_outline_wrap_x(arch_cv.to_image(), INK, skip_bottom_row=True), wrap_x=True)

    # 3b. Soft un-outlined 4x4 Bayer-dithered chimney smoke wisps (only in empty air, zero dark-pepper outline!)
    smoke_cv = PixelCanvas(W, H, wrap_x=True)
    smoke_ramp = [hx("#78434a"), hx("#9e5f5b"), hx("#c4846e"), hx("#e3aa84")]
    for ex, ey, eseed in emitters:
        draw_smoke_plume(smoke_cv, ex, ey, max(12, ey - 1), 13, smoke_ramp, seed=eseed, base_r=2.6, top_r=6.8)
    for sy_k in range(H):
        for sx_k in range(W):
            if smoke_cv.arr[sy_k, sx_k, 3] > 0 and cv.arr[sy_k, sx_k, 3] == 0:
                cv.arr[sy_k, sx_k] = smoke_cv.arr[sy_k, sx_k]

    # 4. Hanging iron chains suspended inside open arches (crisp 1px links, zero clutter)
    ch_dark = INK
    ch_mid = hx("#584f63")
    ch_hi = hx("#968da3")
    for k in range(6):
        acx = k * 80 + 20
        # Two vertical dangling chains + gentle catenary swag in alternating arches
        for ox, length in ((-13, 18 + (k % 2) * 8), (12, 14 + ((k + 1) % 2) * 9)):
            cx_c = acx + ox
            start_y = 65 + int(abs(ox) * 0.45)
            for dy in range(length):
                yy = start_y + dy
                if yy >= water_y - 2:
                    break
                if dy % 3 == 0:
                    cv.px(cx_c, yy, ch_hi)
                    cv.px(cx_c - 1, yy, ch_dark)
                elif dy % 3 == 1:
                    cv.px(cx_c, yy, ch_mid)
                    cv.px(cx_c + 1, yy, ch_dark)
                else:
                    cv.px(cx_c, yy, ch_dark)
            # Little iron ring/hook at bottom of longer chain
            end_y = min(water_y - 3, start_y + length)
            cv.px(cx_c - 1, end_y, ch_mid)
            cv.px(cx_c + 1, end_y, ch_mid)
            cv.px(cx_c, end_y + 1, ch_hi)
        # Catenary swag across arch
        for dx in range(-18, 19):
            u = dx / 18.0
            cy_s = int(round(75 + (1.0 - u * u) * (10 if k % 2 == 0 else 7)))
            cv.px(acx + dx, cy_s, ch_mid if (dx % 2 == 0) else ch_dark)
            if dx % 4 == 0:
                cv.px(acx + dx, cy_s - 1, ch_hi)

    # 5. Subtle glowing Bayer halos around parapet braziers
    for bx in (96, 164, 240, 326, 412, 468):
        cv.dither_halo(bx, deck_y - 6, 9.0, glow_hot, glow_hi, strength=0.45, only_empty=True)

    # 6. Bottom simmering lava river basin (y=111..129, 100% solid opaque!)
    lava_ramp = [hx("#8c2122"), hx("#c73822"), hx("#f06b22"), hx("#ffb638"), hx("#fff0a0")]
    for y in range(water_y, H):
        t_y = (y - water_y) / max(1, H - 1 - water_y)
        for x in range(W):
            ang = 2.0 * math.pi * x / W
            wave = (
                math.sin(ang * 6 + y * 0.55) * 0.25
                + math.cos(ang * 12 - y * 0.8) * 0.18
                + math.sin(ang * 3 + y * 0.25) * 0.12
            )
            near_fall = min(abs(wrap_dx(x, fx, W)) for fx in fall_xs)
            heat = 0.35 + t_y * 0.28 + wave + max(0.0, (24.0 - near_fall) / 24.0) * 0.42
            col = pick_dither(min(1.0, max(0.0, heat)), lava_ramp, x, y)
            if y == water_y:
                col = INK if near_fall > 15 else glow_hot
            elif y == water_y + 1 and (x % 7 < 3) and near_fall > 18:
                col = hx("#3d1c26")
            cv.px(x, y, col)

    # 7. Three glowing molten amber-orange lava waterfalls (x=60, 220, 380)
    wf_hw = 7
    for idx_f, fx in enumerate(fall_xs):
        # Soft Bayer-dithered amber glow flanking the waterfall
        for y in range(deck_y - 2, water_y + 2):
            for dx in range(-wf_hw - 6, wf_hw + 7):
                adx = abs(dx)
                if adx <= wf_hw:
                    continue
                d_edge = adx - wf_hw
                p = ((1.0 - d_edge / 7.0) ** 1.5) * 0.55
                wx = (fx + dx) % W
                if p > bayer(wx, y):
                    cv.px(wx, y, glow_hi if d_edge <= 2 else glow_mid)

        # Tiered molten stream with crisp dark border & hot golden vertical streaks
        for y in range(deck_y - 2, water_y + 1):
            is_lip = y in (deck_y - 2, deck_y - 1)
            tier_foam = y in (deck_y + 16, deck_y + 36)
            for dx in range(-wf_hw - 1, wf_hw + 2):
                adx = abs(dx)
                wx = (fx + dx) % W
                if adx == wf_hw + 1:
                    cv.px(wx, y, INK)
                    continue
                if is_lip:
                    col = hx("#fff6c2") if adx < wf_hw - 1 else glow_hi
                elif tier_foam:
                    col = hx("#fff4b0") if (dx + idx_f) % 3 != 0 else glow_hot
                else:
                    streak = math.sin(dx * 1.45 + idx_f * 2.1) * 0.25 + math.sin(y * 0.42 + dx * 0.9) * 0.22
                    core = 1.0 - (adx / (wf_hw + 0.5)) ** 1.6
                    val = core * 0.85 + streak * 0.35
                    if adx == wf_hw:
                        col = hx("#9e2620") if (y + idx_f) % 3 else hx("#e05322")
                    elif val > 0.82:
                        col = hx("#fff5b8")
                    elif val > 0.58:
                        col = hx("#ffc440")
                    elif val > 0.36:
                        col = hx("#f26d22")
                    else:
                        col = hx("#bd3022")
                    # Occasional tiny cooled dark crust fleck
                    if adx >= 2 and hash2(dx + 10, y // 2, 70 + idx_f) > 0.93:
                        col = hx("#4a1e24")
                cv.px(wx, y, col)

        # Glowing splash plume & concentric fiery foam ring at bottom of waterfall
        for dy in range(-7, 5):
            yy = water_y + dy
            if dy < 0:
                span = int(round((wf_hw + 7) * (1.0 - abs(dy) / 8.0)))
            else:
                span = int(round((wf_hw + 11) * (1.0 - dy / 6.0)))
            for dx in range(-span, span + 1):
                wx = (fx + dx) % W
                r_norm = math.hypot(dx / max(1.0, span), dy / 6.0)
                if r_norm < 0.62:
                    cv.px(wx, yy, hx("#fff7c7"))
                elif r_norm < 0.88:
                    cv.px(wx, yy, hx("#ffc845"))
                elif bayer(wx, yy) < 0.65:
                    cv.px(wx, yy, hx("#f26b22"))
        # Tiny leaping molten sparks flanking splash
        for sp_x, sp_y in ((-11, -6), (-9, -11), (10, -7), (12, -4), (-13, -2), (8, -12)):
            cv.px(fx + sp_x, water_y + sp_y, hx("#ffe885"))

    return cv.to_image()


def gen_ch6_road() -> Image.Image:
    """Ch.6 Road (480x72): cracked basalt bridge deck, 3 glowing vaulted undersides, flowing magma river."""
    W, H = 480, 72
    cv = PixelCanvas(W, H, wrap_x=True)

    # Palette matching volcano_forge_chapter bridge!
    st0 = hx("#231b26")
    st1 = hx("#332736")
    st2 = hx("#48394a")
    st3 = hx("#6e586b")
    st_hi = hx("#9c7d82")
    st_warm = hx("#bd7558")

    g_hot = hx("#fff4b3")
    g_gold = hx("#ffc642")
    g_org = hx("#f26f22")
    g_red = hx("#b83022")
    g_dark = hx("#5c1f26")
    cav_bg = hx("#21121c")

    # 3 wide vaulted arches (period = 160px; arches centered at x=80, 240, 400; piers at x=0, 160, 320)
    arch_period = 160
    arch_rx = 59.0
    arch_ry = 34.0
    arch_cy = 60.0
    lava_y = 54

    # 1. Flowing golden-orange magma river & dark shadowed arch vaults behind bridge face
    for x in range(W):
        lx = x % arch_period
        adx = abs(lx - 80.0)
        ang = 2.0 * math.pi * x / W
        for y in range(20, H):
            if y < lava_y:
                # Deep warm arch cavity with upward Bayer magma reflection
                t_up = max(0.0, (y - 26) / float(lava_y - 26))
                if (t_up ** 1.8) * 0.42 > bayer(x, y):
                    col = g_dark if t_up < 0.65 else g_red
                else:
                    col = cav_bg
                cv.px(x, y, col)
            else:
                # Bright flowing molten lava river!
                ty = (y - lava_y) / max(1.0, H - 1 - lava_y)
                swirl = (
                    math.sin(ang * 3 + y * 0.45) * 0.25
                    + math.cos(ang * 9 - y * 0.72) * 0.20
                    + math.sin(ang * 15 + y * 0.25) * 0.10
                )
                center_boost = max(0.0, 1.0 - (adx / 62.0) ** 2) * 0.22
                val = 0.54 + swirl + center_boost - ty * 0.14
                if y == lava_y:
                    # Shimmering horizon edge of flowing river
                    col = g_gold if math.sin(ang * 12) > -0.2 else g_org
                elif val > 0.78:
                    col = g_hot
                elif val > 0.56:
                    col = g_gold
                elif val > 0.34:
                    col = g_org
                else:
                    col = g_red
                # Crisp horizontal molten current ribbon highlights
                if y in (58, 63, 68) and math.sin(ang * 6 + y * 1.9) > 0.35:
                    col = g_hot
                cv.px(x, y, col)

    # Rising bright ember sparks inside the 3 arch openings
    for k in range(3):
        cx = k * 160 + 80
        for i in range(11):
            ex = cx + int((hash2(i, k, 61) - 0.5) * 90)
            ey = 32 + int(hash2(i, k, 62) * 20)
            ec = g_hot if i % 3 == 0 else (g_gold if i % 2 == 0 else g_org)
            cv.px(ex, ey, ec)
            if i % 4 == 0:
                cv.px(ex, ey - 1, g_org)

    # 2. Bridge spandrel basalt ashlar masonry & piers (y=12..71)
    for x in range(W):
        lx = x % arch_period
        adx = abs(lx - 80.0)
        for y in range(12, H):
            if y >= arch_cy:
                is_open = adx < arch_rx
                e_dist = (adx - arch_rx) if not is_open else -(arch_rx - adx)
            else:
                dy = arch_cy - y
                e = math.hypot(adx / arch_rx, dy / arch_ry)
                is_open = e < 1.0
                e_dist = (e - 1.0) * 42.0

            # Let lower magma lap across the front foot slightly at y=69..71? No — keep strong solid piers planted down to y=66 with glowing lava reflection!
            if is_open:
                continue

            # Inner glowing vaulted arch soffit & double voussoir ring
            if e_dist < 1.2:
                col = INK
            elif e_dist < 2.6:
                col = g_hot
            elif e_dist < 4.5:
                col = g_gold if ((x + y) % 5 != 0) else g_org
            elif e_dist < 6.4:
                # Radial voussoir stone joints glowing fiery orange
                ang_v = math.atan2(max(0.0, arch_cy - y), lx - 80.0)
                joint = abs((ang_v * 11.0 / math.pi) - round(ang_v * 11.0 / math.pi)) < 0.08
                col = INK if joint else (g_org if y > 36 else g_red)
            elif e_dist < 8.8:
                ang_v = math.atan2(max(0.0, arch_cy - y), lx - 80.0)
                joint = abs((ang_v * 11.0 / math.pi) - round(ang_v * 11.0 / math.pi)) < 0.07
                col = INK if joint else (g_dark if (x + y) % 3 else st2)
            elif e_dist < 9.9:
                col = INK
            else:
                # Staggered basalt bridge bricks
                row = (y - 12) // 7
                by = (y - 12) % 7
                bw = 20
                bx = (x + (row % 2) * 10) % bw
                b_id = ((x + (row % 2) * 10) % W) // bw
                var = hash2(b_id, row, 88)
                if by == 0 or bx == 0:
                    col = INK
                elif by == 1:
                    col = st3 if var > 0.35 else st2
                elif by == 6 or bx == bw - 1:
                    col = st0
                else:
                    col = st2 if var > 0.42 else st1
                    # Subtle Bayer basalt grain
                    if hash2(x, y, 91) > 0.82:
                        col = st3 if var > 0.5 else st0
                    # Warm underside magma reflection on pier bricks near lava_y
                    if y >= lava_y - 4 and e_dist < 16:
                        if by >= 4 or bayer(x, y) < 0.32:
                            col = g_dark
                    if y >= lava_y + 1 and e_dist < 13 and by == 5:
                        col = g_red

            # Lava waterline rim splashing across bottom of thick bridge piers
            if y == 66 and adx >= arch_rx:
                col = g_red
            elif y == 67 and adx >= arch_rx:
                col = g_org if (x % 3) else g_gold
            elif y >= 68 and adx >= arch_rx:
                col = g_gold if ((x + y) % 4 != 0) else g_hot
            cv.px(x, y, col)

    # 3. Crisp top basalt bridge capstone walkway (y=0..12, flat cozy surface for character feet!)
    # Modular slab widths summing to 160 (repeated 3x = 480)
    slabs = [30, 24, 28, 22, 32, 24]  # sum = 160
    for rep in range(3):
        sx = rep * 160
        for idx, sw in enumerate(slabs):
            x0 = sx
            x1 = sx + sw - 1
            var = hash2(idx + rep * 6, 0, 123)
            # Top crisp dark border
            cv.hline(x0, x1, 0, INK)
            cv.hline(x0, x1, 1, INK)
            for y in range(2, 12):
                for x in range(x0, x1 + 1):
                    lx = x - x0
                    if lx == 0:
                        col = INK
                    elif y == 2:
                        col = st_hi if (lx > 1 and lx < sw - 1) else st3
                    elif y == 3:
                        col = st_warm if (var > 0.62 and (lx % 5 < 3)) else st3
                    elif y <= 7:
                        col = st2 if var > 0.32 else st1
                        if bayer(x, y) > 0.8 and var > 0.45:
                            col = st3
                    elif y == 8:
                        col = st3 if (lx > 1 and lx < sw - 2) else st1
                    elif y in (9, 10):
                        col = st1
                    else:
                        col = st0
                    cv.px(x, y, col)
            # Bottom thick shadow lip under coping overhang
            cv.hline(x0, x1, 12, INK)
            cv.hline(x0 + 1, x1 - 1, 13, st0)
            # Subtle glowing hairline magma crack on selected slabs!
            if (idx + rep) % 3 == 1:
                cx_k = x0 + sw // 2
                cv.px(cx_k, 3, g_red)
                cv.px(cx_k + 1, 4, g_org)
                cv.px(cx_k + 1, 5, g_gold)
                cv.px(cx_k + 2, 6, g_org)
                cv.px(cx_k + 2, 7, g_red)
                cv.px(cx_k + 3, 8, INK)
            elif (idx + rep) % 4 == 0:
                cx_k = x0 + sw // 3
                cv.px(cx_k, 4, INK)
                cv.px(cx_k - 1, 5, INK)
                cv.px(cx_k, 6, st0)
            # Small forged iron bridge clamp rivets spanning every second slab joint
            if idx % 2 == 0:
                cv.rect(x0 - 2, 5, x0 + 2, 6, hx("#5d5669"))
                cv.px(x0 - 1, 5, hx("#9c95ab"))
                cv.px(x0 + 1, 5, hx("#9c95ab"))
                cv.hline(x0 - 2, x0 + 2, 7, INK)
            sx += sw

    # Ensure subtle 1px chip variation along top y=1 (transparent? Keep crisp flat top silhouette y=0 solid INK for seamless grounding!)
    return cv.to_image()


# =============================================================================
# 2. CH.7 — FROST GLACIER PARALLAX (480x150, 480x130, 480x72)
# =============================================================================

def gen_ch7_far() -> Image.Image:
    """Ch.7 Far (480x150): jagged crystal sapphire/white ice peaks + mint & violet Bayer aurora curtains."""
    W, H = 480, 150
    cv = PixelCanvas(W, H, wrap_x=True)

    # 1. Crisp tiny pixel stars in upper arctic sky (sparse, transparent elsewhere)
    for i in range(42):
        sx = int(hash2(i, 1, 707) * W)
        sy = int(2 + hash2(i, 2, 707) * 58)
        sc = hx("#ffffff") if i % 4 == 0 else (hx("#cce8ff") if i % 2 == 0 else hx("#d6ffef"))
        cv.px(sx, sy, sc)
        if i % 9 == 0 and sy > 2 and sy < 56:
            dim = hx("#8fb8e8")
            cv.px(sx - 1, sy, dim)
            cv.px(sx + 1, sy, dim)
            cv.px(sx, sy - 1, dim)
            cv.px(sx, sy + 1, dim)

    # 2. Dramatic sweeping mint-green & soft-violet 4x4 Bayer-dithered aurora borealis curtains!
    au_white = hx("#e0fff4")
    au_mint = hx("#70f7c4")
    au_aqua = hx("#3ac7b8")
    au_lilac = hx("#b992f8")
    au_violet = hx("#8561cf")

    # Back violet-mint ribbon curtain (seamless mod 480 via integer harmonic multiples!)
    for x in range(W):
        a = 2.0 * math.pi * x / W
        bot_y = 46.0 + math.sin(a * 1 + 0.4) * 16.0 + math.sin(a * 2 - 0.9) * 11.0 + math.cos(a * 3 + 0.3) * 4.5
        curt_h = 40.0 + math.sin(a * 2 + 1.2) * 12.0
        shimmer = 0.78 + 0.22 * math.sin(a * 18 + math.sin(a * 4) * 2.5)
        for y in range(max(0, int(bot_y - curt_h)), min(H, int(bot_y) + 6)):
            dy = bot_y - y  # 0 at bright lower edge, >0 rising upward
            if dy < 0:
                u = min(1.0, abs(dy) / 6.0)
                prob = ((1.0 - u) ** 1.8) * 0.56 * shimmer
                if prob > bayer(x, y):
                    cv.px(x, y, au_lilac)
            else:
                u = min(1.0, max(0.0, dy / curt_h))
                # Vertical curtain folds
                ray = 0.74 + 0.26 * math.sin(x * 0.48 + math.sin(a * 3) * 3.0)
                prob = ((1.0 - u) ** 1.02) * 0.88 * shimmer * ray
                if prob > bayer(x, y):
                    if u < 0.24:
                        col = au_mint
                    elif u < 0.54:
                        col = au_lilac
                    else:
                        col = au_violet
                    cv.px(x, y, col)

    # Front vivid sweeping mint-emerald ribbon curtain (crosses gracefully over back ribbon!)
    for x in range(W):
        a = 2.0 * math.pi * x / W
        bot_y = 52.0 + math.cos(a * 2 + 0.6) * 18.0 + math.sin(a * 3 - 0.4) * 9.0 - math.sin(a * 1) * 7.0
        curt_h = 36.0 + math.cos(a * 3 + 0.2) * 10.0
        shimmer = 0.84 + 0.16 * math.cos(a * 22 + math.cos(a * 3) * 2.0)
        for y in range(max(0, int(bot_y - curt_h)), min(H, int(bot_y) + 5)):
            dy = bot_y - y
            if dy < 0:
                u = min(1.0, abs(dy) / 5.0)
                prob = ((1.0 - u) ** 1.6) * 0.65 * shimmer
                if prob > bayer(x, y):
                    cv.px(x, y, au_aqua)
            else:
                u = min(1.0, max(0.0, dy / curt_h))
                ray = 0.76 + 0.24 * math.sin(x * 0.62 - math.cos(a * 2) * 2.5)
                prob = ((1.0 - u) ** 0.94) * 0.96 * shimmer * ray
                if prob > bayer(x, y):
                    if u < 0.18:
                        col = au_white
                    elif u < 0.48:
                        col = au_mint
                    elif u < 0.68:
                        col = au_aqua
                    elif u < 0.84:
                        col = au_lilac
                    else:
                        col = au_violet
                    cv.px(x, y, col)

    # 3. Distant pale sapphire glacier shelf range behind hero peaks
    bg_lit = hx("#a7d1f2")
    bg_mid = hx("#6e9cd1")
    bg_shd = hx("#4770a8")
    bg_peaks = [(24, 68, 44), (96, 62, 52), (206, 64, 48), (294, 58, 56), (392, 62, 50), (462, 70, 36)]
    for x in range(W):
        best_y = 104.0
        side = -1
        for cx, ty, hw in bg_peaks:
            dx = wrap_dx(x, cx, W)
            adx = abs(dx)
            if adx < hw:
                u = adx / hw
                jag = math.sin(dx * 0.42 + cx) * 2.0 * (1.0 - u)
                py = ty + (104.0 - ty) * (u ** 0.92) + jag
                if py < best_y:
                    best_y = py
                    side = -1 if dx < 0 else 1
        iy = int(round(best_y))
        for y in range(iy, H):
            d = y - iy
            if d == 0:
                col = bg_lit
            elif side < 0:
                col = bg_lit if d < 7 else bg_mid
            else:
                col = bg_shd
            cv.px(x, y, col)

    # 4. Hero jagged sparkling crystal sapphire-and-white ice peaks!
    # Palette matching frost_glacier_story crystal peaks!
    ice_w = hx("#f5fcff")
    ice_hi = hx("#cdeeff")
    ice_lt = hx("#8cccf5")
    ice_md = hx("#5292cf")
    ice_dp = hx("#3264a1")
    ice_sh = hx("#1f4275")
    ice_mint = hx("#c8fff0")  # subtle aurora bounce tint on highest ridges!

    # (cx, top_y, left_w, right_w, ridge_drift)
    peaks = [
        (56, 48, 46, 42, -0.18),
        (146, 26, 58, 60, 0.14),   # Hero cathedral glacier peak
        (194, 52, 34, 38, -0.22),  # Sub-spire
        (264, 44, 48, 50, 0.16),   # Twin central crystal peak
        (348, 32, 56, 58, -0.12),  # Tall eastern massif
        (434, 46, 46, 48, 0.18),   # Western sharp needle
    ]
    # Paint back-to-front by height? Draw composite by min-y and store peak index for crisp facet ridge!
    top_map = [116] * W
    peak_map = [-1] * W
    for x in range(W):
        ang = 2.0 * math.pi * x / W
        base_y = 110.0 + math.sin(ang * 3 + 0.5) * 4.0
        best_y = base_y
        best_i = -1
        for i, (cx, ty, lw, rw, _) in enumerate(peaks):
            dx = wrap_dx(x, cx, W)
            span = lw if dx < 0 else rw
            adx = abs(dx)
            if adx < span:
                u = adx / span
                # Sharp crystalline angular profile (piecewise-feel crags)
                jag = (
                    math.sin(dx * 0.31 + i * 1.9) * 3.0
                    + math.cos(dx * 0.73 - i) * 1.1
                ) * (1.0 - u * 0.7)
                py = ty + (base_y - ty) * (u ** 0.86) + jag
                if py < best_y:
                    best_y = py
                    best_i = i
        top_map[x] = max(8, int(round(best_y)))
        peak_map[x] = best_i

    for x in range(W):
        ty = top_map[x]
        pi = peak_map[x]
        for y in range(ty, H):
            d = y - ty
            if pi >= 0:
                cx, p_top, lw, rw, drift = peaks[pi]
                dx = wrap_dx(x, cx, W)
                # Sinuous central crystal facet spine from apex downward
                dy_apex = y - p_top
                spine = dy_apex * drift + math.sin(dy_apex * 0.16 + pi) * 3.8
                sub_l = spine - dy_apex * 0.42
                sub_r = spine + dy_apex * 0.38
                if d == 0:
                    col = ice_mint if y < 44 else ice_w
                elif dx < spine:
                    # Lit crystalline snow-white left face with crisp pale-cyan facet ribs
                    if abs(dx - spine) < 1.8:
                        col = ice_w
                    elif dx > sub_l and (dx - sub_l) < 6 and d > 5:
                        col = ice_lt
                    elif d < 10 or (dx - sub_l) < 0:
                        col = ice_w if ((x + y) % 5 != 0 or d < 5) else ice_hi
                    else:
                        col = ice_hi
                else:
                    # Deep translucent glacier sapphire right face with cool mid-facets
                    if abs(dx - spine) < 2.0:
                        col = ice_sh
                    elif dx < sub_r:
                        col = ice_dp if (math.sin((dx - dy_apex * 0.35) * 0.4) > -0.1) else ice_md
                    else:
                        col = ice_md if (d < 12 or math.cos((dx + dy_apex * 0.25) * 0.35) > 0.25) else ice_dp
                    # Razor rim glint on far right shoulder
                    if d == 1:
                        col = ice_lt
            else:
                col = ice_lt if d < 3 else (ice_md if d < 9 else ice_dp)

            # Glacial frost mist + distant icy fjord base band (y=108..149)
            if y >= 112:
                mt = (y - 112) / 37.0
                if y >= 122:
                    ang = 2.0 * math.pi * x / W
                    shim = math.sin(ang * 10 + y * 0.7) > 0.65
                    col = hx("#9cd6f7") if shim else pick_dither(min(1.0, (y - 122) / 27.0), [hx("#5896cc"), hx("#3d75ab"), hx("#2b588c")], x, y)
                elif mt * 0.9 > bayer(x, y):
                    col = ice_hi if y < 118 else ice_lt
            cv.px(x, y, col)

    # 5. Sparkling crystal diamond glints on peak apexes & lit facets
    glints = [(146, 26), (348, 32), (264, 44), (56, 48), (434, 46), (138, 44), (340, 50), (154, 62), (256, 60)]
    for gx, gy in glints:
        cv.px(gx, gy, hx("#ffffff"))
        cv.px(gx - 1, gy, au_white)
        cv.px(gx + 1, gy, au_white)
        cv.px(gx, gy - 1, au_white)
        cv.px(gx, gy + 1, au_white)

    return cv.to_image()


def _draw_snow_spruce(cv: PixelCanvas, cx: int, base_y: int, h: int, seed: int) -> None:
    """Cozy layered arctic spruce pine topped with plump snow pillows."""
    tr_d = hx("#3b251c")
    tr_l = hx("#5c3a2b")
    p0 = hx("#16333c")
    p1 = hx("#204b54")
    p2 = hx("#316c73")
    sn0 = hx("#94cae8")
    sn1 = hx("#d4f0ff")
    sn2 = hx("#f7fdff")

    # Trunk
    cv.rect(cx - 1, base_y - 4, cx + 1, base_y, tr_d)
    cv.vline(cx - 1, base_y - 4, base_y, tr_l)

    tiers = max(3, h // 6)
    for t_i in range(tiers):
        frac = t_i / max(1, tiers - 1)  # 0 bottom -> 1 top
        ty_bot = int(round(base_y - 3 - frac * (h - 7)))
        ty_top = ty_bot - (6 if frac < 0.7 else 5)
        hw = max(2, int(round((h * 0.34) * (1.0 - frac * 0.74))))
        for y in range(ty_top, ty_bot + 1):
            u = (y - ty_top) / max(1, ty_bot - ty_top)
            w_cur = int(round(hw * u)) + (1 if u > 0.2 else 0)
            for dx in range(-w_cur, w_cur + 1):
                # Drooping bough notch along bottom edge
                if y == ty_bot and abs(dx) in (w_cur - 1, 1) and w_cur > 2:
                    continue
                if u <= 0.42:
                    col = sn2 if (dx <= 0 and u <= 0.24) else (sn1 if dx <= w_cur // 2 else sn0)
                elif u <= 0.58 and (abs(dx) + t_i + seed) % 2 == 0:
                    col = sn0
                else:
                    col = p2 if dx < -w_cur // 3 else (p1 if dx < w_cur // 2 else p0)
                cv.px(cx + dx, y, col)
    # Little snowy spire tip
    cv.px(cx, base_y - h, sn2)
    cv.px(cx, base_y - h + 1, sn1)


def _draw_viking_cat_boat(cv: PixelCanvas, cx: int, water_y: int) -> None:
    """Moored icebound wooden Viking-cat sailboat w/ cute carved cat-ear figurehead, rigging & furled sail!"""
    w0 = hx("#382118")
    w1 = hx("#573524")
    w2 = hx("#7a4c32")
    w3 = hx("#a66e4a")
    w_hi = hx("#c9946b")
    sn1 = hx("#d4f0ff")
    sn2 = hx("#f7fdff")
    sail0 = hx("#7d6e68")
    sail1 = hx("#b5a79d")
    sail2 = hx("#e6dfd5")
    sail3 = hx("#faf7f2")
    gold = hx("#f2bd46")
    red = hx("#cf4844")
    teal = hx("#398da8")

    # 1. Back rigging stays & shrouds (crisp diagonal 1px INK lines from masthead to gunwale)
    mast_x = cx - 4
    mast_top = water_y - 72
    yard_y = water_y - 58
    bow_x = cx + 44
    stern_x = cx - 42

    cv.line(mast_x, mast_top + 4, stern_x + 4, water_y - 14, INK)
    cv.line(mast_x, mast_top + 4, bow_x - 3, water_y - 16, INK)
    for sx in (-20, -13, -6, 2, 10, 17):
        cv.line(mast_x, mast_top + 10, mast_x + sx, water_y - 11, INK)
    # Horizontal ratlines on central shrouds
    for ry in range(water_y - 46, water_y - 14, 6):
        t = (ry - (mast_top + 10)) / max(1.0, (water_y - 11) - (mast_top + 10))
        rx0 = int(round(mast_x - 20 * t))
        rx1 = int(round(mast_x - 6 * t))
        cv.hline(rx0, rx1, ry, hx("#3a282c"))

    # 2. Tall central pine mast
    cv.rect(mast_x - 1, mast_top, mast_x + 1, water_y - 10, w1)
    cv.vline(mast_x - 1, mast_top, water_y - 10, w3)
    cv.px(mast_x, mast_top - 1, gold)  # tiny finial knob

    # Fluttering cute swallowtail pennant banner at mast top
    for dx in range(1, 18):
        wy = int(round(math.sin(dx * 0.45) * 1.4))
        hh = 3 if dx < 12 else (2 if dx < 16 else 1)
        for dy in range(hh):
            if dx > 14 and dy == 1:
                continue
            cv.px(mast_x + dx, mast_top + 1 + wy + dy, sail2 if dy == 1 else red)

    # 3. Slightly angled horizontal yardarm & neatly furled cream-linen sail in scalloped bundles!
    y_left_x, y_left_y = mast_x - 28, yard_y + 4
    y_right_x, y_right_y = mast_x + 28, yard_y - 4
    for dx in range(-28, 29):
        t = (dx + 28) / 56.0
        xx = mast_x + dx
        yy = int(round(y_left_y * (1.0 - t) + y_right_y * t))
        cv.px(xx, yy - 1, w_hi)
        cv.px(xx, yy, w2)
        cv.px(xx, yy + 1, w0)
        # Furled scalloped sail pouches hanging beneath yardarm (5 cozy puffs!)
        if -25 <= dx <= 25:
            puff_u = ((dx + 25) % 10) / 10.0
            sag = int(round(math.sin(puff_u * math.pi) * 5.2)) + 1
            for sy in range(1, sag + 1):
                if (dx + 25) % 10 in (0, 9):
                    c = w1  # rope lashing band!
                elif sy == 1:
                    c = sail3
                elif sy <= sag - 2:
                    c = sail2
                elif sy == sag - 1:
                    c = sail1
                else:
                    c = sail0
                cv.px(xx, yy + 1 + sy, c)
    # Loose diagonal yardarm brace ropes
    cv.line(y_left_x + 2, y_left_y + 2, stern_x + 12, water_y - 12, INK)
    cv.line(y_right_x - 2, y_right_y + 2, bow_x - 10, water_y - 13, INK)

    # 4. Clinker-built curved wooden longship hull
    for dx in range(-44, 47):
        xx = cx + dx
        u = dx / 44.0
        # Sweeping Viking shear curve (low waist, proud upturned stern & bow!)
        top_h = 11.0 + (u * u) * 14.0
        if dx > 34:
            top_h += (dx - 34) * 1.15
        elif dx < -34:
            top_h += (-34 - dx) * 0.95
        bot_off = max(0.0, (abs(u) - 0.62) * 28.0)
        y_top = int(round(water_y - top_h))
        y_bot = int(round(water_y - bot_off))
        if y_bot < y_top:
            continue
        for y in range(y_top, y_bot + 1):
            # Clinker horizontal overlapping planks following the curve!
            plank_y = y - y_top
            plank_i = plank_y // 3
            if y == y_top:
                col = sn2 if (abs(dx) < 30 and ((dx + 100) % 11) < 7) else w_hi
            elif y == y_top + 1 and abs(dx) < 28 and ((dx + 100) % 11) < 5:
                col = sn1
            elif plank_y % 3 == 0:
                col = w0
            elif plank_i % 2 == 0:
                col = w3 if (plank_y % 3 == 1) else w2
            else:
                col = w2 if (plank_y % 3 == 1) else w1
            # Slight shadow near hull bottom
            if y >= water_y - 2:
                col = w0
            cv.px(xx, y, col)

    # Curled wooden stern scroll on left
    st_x, st_y = cx - 44, water_y - 34
    cv.ellipse(st_x, st_y, 3.6, 3.6, w2)
    cv.ellipse(st_x - 0.5, st_y - 0.5, 2.2, 2.2, w3)
    cv.px(st_x, st_y, w0)

    # 5. ADORABLE CARVED CAT-EAR VIKING FIGUREHEAD on bow (right side, facing right proudly!)
    fh_x, fh_y = cx + 45, water_y - 38
    # Neck column curving up smoothly from bow stem
    for dy in range(0, 14):
        nx = int(round(fh_x - (dy * 0.28) + math.sin(dy * 0.3) * 0.8))
        ny = fh_y + dy
        cv.hline(nx - 3, nx + 2, ny, w2)
        cv.px(nx - 3, ny, w3)
        cv.px(nx + 2, ny, w0)
        if dy % 3 == 0:
            cv.px(nx - 1, ny, w_hi)  # carved fur collar notch
    # Rounded carved wooden cat head
    cv.ellipse(fh_x + 1, fh_y - 3, 5.4, 4.6, w2)
    cv.ellipse(fh_x + 0, fh_y - 4, 3.6, 2.8, w3)
    cv.hline(fh_x - 2, fh_x + 2, fh_y - 7, w_hi)
    # Cute pointy carved cat ears!!
    cv.poly([(fh_x - 4, fh_y - 6), (fh_x - 3, fh_y - 12), (fh_x, fh_y - 7)], w3)
    cv.px(fh_x - 3, fh_y - 9, w1)  # inner ear carve
    cv.poly([(fh_x + 1, fh_y - 7), (fh_x + 4, fh_y - 12), (fh_x + 5, fh_y - 6)], w3)
    cv.px(fh_x + 3, fh_y - 9, w1)
    # Snout protrusion facing right + bright golden nose stud + cute eye + whisker notches
    cv.rect(fh_x + 5, fh_y - 4, fh_x + 7, fh_y - 1, w3)
    cv.px(fh_x + 7, fh_y - 3, gold)
    cv.px(fh_x + 3, fh_y - 4, INK)
    cv.px(fh_x + 2, fh_y - 4, w_hi)
    cv.px(fh_x + 4, fh_y - 2, w0)
    cv.px(fh_x + 5, fh_y - 1, w0)
    # Tiny snow speck on cat ears
    cv.px(fh_x - 3, fh_y - 12, sn2)
    cv.px(fh_x + 4, fh_y - 12, sn2)

    # 6. Decorative round Viking shields hung along hull waist!
    shield_cols = [(red, sail2), (teal, gold), (gold, red), (teal, sail2), (red, gold)]
    for i, (sc1, sc2) in enumerate(shield_cols):
        shx = cx - 22 + i * 11
        shy = water_y - 10
        cv.ellipse(shx, shy, 3.6, 3.6, INK)
        cv.ellipse(shx, shy, 2.7, 2.7, sc1)
        cv.hline(shx - 2, shx + 2, shy, sc2)
        cv.vline(shx, shy - 2, shy + 2, sc2)
        cv.px(shx, shy, hx("#e8e4ec"))  # iron boss stud


def gen_ch7_mid() -> Image.Image:
    """Ch.7 Mid (480x130): icy teal fjord cliffs, Viking-cat sailboat, snow spruces, amber lanterns w/ Bayer halos."""
    W, H = 480, 130
    fg = PixelCanvas(W, H, wrap_x=True)

    water_y = 97

    # Cliff palette (icy teal glacier headlands)
    cf0 = hx("#1c3c59")
    cf1 = hx("#295a7d")
    cf2 = hx("#4185ab")
    cf3 = hx("#75c0de")
    sn0 = hx("#9ad2ed")
    sn1 = hx("#d4f2ff")
    sn2 = hx("#f7fdff")

    # 1. Three icy teal fjord headland cliffs (wrapping seamlessly across x=0/480!)
    # Headland spans: [424..480 + 0..92], [258..356]
    def draw_cliff(x_start: int, x_end: int, top_fn: Callable[[float], float], seed: int) -> None:
        span = max(1, x_end - x_start)
        for x in range(x_start, x_end + 1):
            u = (x - x_start) / float(span)
            ty = int(round(top_fn(u)))
            for y in range(ty, water_y + 1):
                d = y - ty
                if d <= 2:
                    col = sn2 if d == 0 else sn1
                elif d <= 5 and math.sin(x * 0.55 + seed) > -0.25:
                    col = sn1 if d == 3 else sn0
                else:
                    # Crisp vertical fractured glacier cliff striations
                    band = math.sin(x * 0.42 + seed) + math.cos(x * 0.19 - y * 0.08) * 0.5
                    if u < 0.16 or band > 0.72:
                        col = cf3
                    elif band > 0.05:
                        col = cf2
                    elif band > -0.58:
                        col = cf1
                    else:
                        col = cf0
                    if y >= water_y - 3:
                        col = cf0 if y == water_y else cf1
                    # Diagonal frost shelf cracks
                    if (y + x // 3) % 14 == 0 and hash2(x, y, seed) > 0.45:
                        col = cf3 if band > 0 else cf0
                fg.px(x, y, col)
            # Tiny dangling icicles on snow overhang
            if (x + seed) % 9 == 0 and 0.12 < u < 0.88:
                ic_l = 3 + int(hash2(x, seed, 5) * 4)
                for idy in range(ic_l):
                    fg.px(x, ty + 4 + idy, sn2 if idy < ic_l - 1 else cf3)

    # Left/wrapping glacier cliff (x=422..570 wraps cleanly around 0!)
    draw_cliff(
        422,
        568,
        lambda u: 56 + ((u - 0.48) * 2.1) ** 2 * 36 + math.sin(u * 14.0) * 3.5,
        seed=12,
    )
    # Right-center fjord headland (x=264..358)
    draw_cliff(
        264,
        358,
        lambda u: 60 + ((u - 0.50) * 2.05) ** 2 * 34 + math.cos(u * 11.0) * 3.2,
        seed=34,
    )

    # Low snowy ice-shelf docking ledge near x=364..416
    draw_cliff(
        366,
        416,
        lambda u: 83 + ((u - 0.5) * 2.1) ** 2 * 13 + math.sin(u * 8.0) * 1.5,
        seed=56,
    )

    # 2. Snow-laden spruce pines atop headlands
    trees = [
        (442, 74, 24, 1),
        (458, 63, 32, 2),
        (474, 59, 27, 3),
        (16, 58, 35, 4),
        (36, 61, 28, 5),
        (56, 68, 25, 6),
        (72, 77, 19, 7),
        (282, 73, 22, 8),
        (298, 63, 33, 9),
        (316, 61, 29, 10),
        (334, 67, 24, 11),
        (388, 84, 18, 12),
    ]
    for tx, ty, th, tseed in trees:
        _draw_snow_spruce(fg, tx, ty, th, tseed)

    # Cute tiny cozy Nordic boat-shed lantern hut nestled on the central headland (x=312..342? Put at x=304? Put at x=46..64? Wait place at x=2..28? No — keep trees airy and add a tiny wood mooring shack at x=394..414!)
    hx0, hy_b = 390, 86
    fg.rect(hx0, hy_b - 10, hx0 + 18, hy_b, hx("#5c3a29"))
    for vx in range(hx0 + 2, hx0 + 18, 3):
        fg.vline(vx, hy_b - 10, hy_b, hx("#3d251b"))
    fg.poly([(hx0 - 3, hy_b - 10), (hx0 + 9, hy_b - 19), (hx0 + 21, hy_b - 10)], sn1)
    fg.poly([(hx0 - 1, hy_b - 10), (hx0 + 9, hy_b - 17), (hx0 + 19, hy_b - 10)], sn2)
    # Warm cozy glowing cabin window
    fg.rect(hx0 + 6, hy_b - 7, hx0 + 12, hy_b - 3, INK)
    fg.rect(hx0 + 7, hy_b - 6, hx0 + 11, hy_b - 4, hx("#ffd257"))
    fg.px(hx0 + 9, hy_b - 5, hx("#fff7cc"))
    fg.vline(hx0 + 9, hy_b - 6, hy_b - 4, hx("#7a4626"))

    # 3. Hero moored icebound wooden Viking-cat sailboat in the wide fjord bay (centered at x=174)!
    _draw_viking_cat_boat(fg, 174, water_y)

    # Small wooden mooring jetty stub at x=84..116 & x=244..272
    for jx0, jx1 in ((82, 114), (242, 272)):
        fg.rect(jx0, water_y - 7, jx1, water_y - 4, hx("#69432f"))
        fg.hline(jx0, jx1, water_y - 7, sn2)
        fg.hline(jx0, jx1, water_y - 6, sn1)
        for px_j in range(jx0 + 3, jx1, 10):
            fg.rect(px_j, water_y - 4, px_j + 2, water_y + 1, hx("#4a2d20"))

    # 4. Warm glowing amber harbor lantern posts! (4 evenly spaced landmarks)
    lanterns = [
        (46, 65),
        (106, water_y - 7),
        (252, water_y - 7),
        (376, 86),
    ]
    lantern_cores: List[Tuple[int, int]] = []
    for lx, base_y in lanterns:
        post_top = base_y - 21
        fg.rect(lx - 1, post_top, lx + 1, base_y, hx("#5c3a28"))
        fg.vline(lx - 1, post_top, base_y, hx("#8a5d42"))
        fg.hline(lx - 1, lx + 1, post_top - 1, sn2)
        # Bracket arm reaching right
        fg.hline(lx + 1, lx + 7, post_top + 2, hx("#5c3a28"))
        fg.px(lx + 2, post_top + 3, hx("#40271b"))
        fg.hline(lx + 2, lx + 6, post_top + 1, sn1)
        # Hanging lantern cage
        cx_l, cy_l = lx + 6, post_top + 7
        fg.vline(cx_l, post_top + 3, cy_l - 3, INK)
        fg.hline(cx_l - 2, cx_l + 2, cy_l - 3, hx("#363140"))
        fg.rect(cx_l - 2, cy_l - 2, cx_l + 2, cy_l + 2, hx("#f28b29"))
        fg.rect(cx_l - 1, cy_l - 2, cx_l + 1, cy_l + 1, hx("#ffd559"))
        fg.px(cx_l, cy_l - 1, hx("#fffbe0"))
        fg.hline(cx_l - 2, cx_l + 2, cy_l + 2, hx("#363140"))
        lantern_cores.append((cx_l, cy_l))

    # 5. Crisp 1px #1c1420 wrapping outline around all cliffs, spruces, Viking-cat boat & lanterns
    cv = PixelCanvas.from_image(add_outline_wrap_x(fg.to_image(), INK, skip_bottom_row=True), wrap_x=True)

    # 6. Cozy circular 4x4 Bayer-dithered warm amber lantern halos (zero semi-alpha!)
    for cx_l, cy_l in lantern_cores:
        cv.dither_halo(cx_l, cy_l, 14.5, hx("#ffe073"), hx("#f08c32"), strength=0.62, only_empty=True)
    # Soft glow outside tiny hut window
    cv.dither_halo(hx0 + 9, hy_b - 5, 7.5, hx("#ffe073"), hx("#e8842e"), strength=0.38, only_empty=True)

    # 7. Deep icy teal fjord water base (y=97..129, 100% opaque!) + drifting angular ice floes!
    wt_ramp = [hx("#193f63"), hx("#235b82"), hx("#3179a1"), hx("#499bbf")]
    for y in range(water_y, H):
        ty = (y - water_y) / max(1.0, H - 1 - water_y)
        for x in range(W):
            a = 2.0 * math.pi * x / W
            wv = math.sin(a * 8 + y * 0.7) * 0.22 + math.cos(a * 14 - y * 0.5) * 0.14
            col = pick_dither(min(1.0, max(0.0, 0.72 - ty * 0.45 + wv)), wt_ramp, x, y)
            if y == water_y:
                col = sn1 if (x % 9 < 5) else cf3
            elif (y % 4 == 1) and math.sin(a * 11 + y * 2.3) > 0.74:
                col = hx("#9be0f7")
            # Warm golden vertical shimmering reflection beneath each harbor lantern!
            for cx_l, _ in lantern_cores:
                dl = abs(wrap_dx(x, cx_l, W))
                if dl <= 3 and ((y + int(math.sin(y * 1.3) * 2)) % 2 == 0):
                    if dl <= 1 or (y % 3 == 0 and dl == 2):
                        col = hx("#ffe37a") if dl == 0 else hx("#f09a38")
            cv.px(x, y, col)

    # Crisp angular white-cyan ice floes hugging the moored Viking-cat boat & fjord!
    floes = [
        (134, 100, 18, 4),
        (166, 103, 24, 5),
        (204, 101, 20, 4),
        (228, 109, 14, 3),
        (118, 114, 15, 3),
        (32, 112, 19, 4),
        (308, 111, 22, 4),
        (364, 106, 16, 3),
        (434, 114, 17, 3),
    ]
    for fx, fy, rx, ry in floes:
        pts = [
            (fx - rx, fy),
            (fx - rx * 0.55, fy - ry),
            (fx + rx * 0.45, fy - ry + 0.5),
            (fx + rx, fy),
            (fx + rx * 0.65, fy + ry),
            (fx - rx * 0.6, fy + ry),
        ]
        # Ice underside shadow
        pts_sh = [(px, py + 2) for px, py in pts]
        cv.poly(pts_sh, hx("#183c5c"))
        pts_edge = [(px, py + 1) for px, py in pts]
        cv.poly(pts_edge, hx("#6ec4e3"))
        cv.poly(pts, sn1)
        cv.hline(int(fx - rx * 0.5), int(fx + rx * 0.4), int(fy - ry + 1), sn2)

    return cv.to_image()


def gen_ch7_road() -> Image.Image:
    """Ch.7 Road (480x72): snow-dusted timber causeway deck, brass frost posts, icicles, pilings over sapphire fjord."""
    W, H = 480, 72
    cv = PixelCanvas(W, H, wrap_x=True)

    # Palette
    wd0 = hx("#331f17")
    wd1 = hx("#4e3123")
    wd2 = hx("#6e4833")
    wd3 = hx("#916346")
    wd_hi = hx("#b58462")

    sn0 = hx("#7dbce0")
    sn1 = hx("#bee7fc")
    sn2 = hx("#edf9ff")
    sn3 = hx("#ffffff")

    ic0 = hx("#367eab")
    ic1 = hx("#7bd0f0")
    ic2 = hx("#cbf2ff")

    br0 = hx("#6b441b")
    br1 = hx("#a8742a")
    br2 = hx("#e3b044")
    br3 = hx("#ffe88f")

    sea_ramp = [hx("#0d213d"), hx("#15355e"), hx("#1f4d80"), hx("#2b689c"), hx("#3a83b5")]

    deck_top = 4
    deck_bot = 17
    fascia_bot = 23
    water_line = 57

    # 1. Deep sapphire frozen fjord water backdrop (y=24..71)
    for y in range(24, H):
        ty = (y - 24) / float(H - 25)
        for x in range(W):
            a = 2.0 * math.pi * x / W
            wave = math.sin(a * 6 + y * 0.5) * 0.16 + math.cos(a * 12 - y * 0.7) * 0.12
            # Deep shadow directly underneath causeway overhang
            if y < 32:
                val = ty * 0.65
            else:
                val = 0.25 + ty * 0.62 + wave
            col = pick_dither(min(1.0, max(0.0, val)), sea_ramp, x, y)
            # Crisp frosty pale-cyan & tiny warm reflected water shimmer bars
            if y >= 34 and (y % 5 == 2) and math.sin(a * 15 + y * 2.1) > 0.78:
                col = hx("#7ec8e8")
            elif y >= 60 and (y % 4 == 0) and math.cos(a * 9 - y * 1.7) > 0.84:
                col = hx("#ffe082")
            cv.px(x, y, col)

    # 2. Diagonal timber X-bracing & vertical support pilings (period = 80px, 6 bays = 480px!)
    piling_xs = [40 + k * 80 for k in range(6)]
    for k in range(6):
        px0 = piling_xs[k]
        px1 = px0 + 80
        # Back mid-post (smaller shadow piling)
        mx = px0 + 40
        cv.rect(mx - 3, 24, mx + 3, water_line - 6, wd0)
        cv.rect(mx - 2, 24, mx + 1, water_line - 6, wd1)
        cv.vline(mx - 3, 24, water_line - 6, INK)
        cv.vline(mx + 3, 24, water_line - 6, INK)
        # Diagonal cross-braces
        for step in range(81):
            t = step / 80.0
            xx = px0 + step
            ya = int(round(25 + t * (water_line - 28)))
            yb = int(round((water_line - 3) - t * (water_line - 28)))
            for yy in (ya, yb):
                cv.px(xx, yy - 2, INK)
                cv.px(xx, yy - 1, wd2)
                cv.px(xx, yy, wd1)
                cv.px(xx, yy + 1, wd0)
                cv.px(xx, yy + 2, INK)

    # Thick round foreground pilings with icy rime collars & water reflections
    for px_c in piling_xs:
        # Dark water reflection stretching downward from waterline
        for ry in range(water_line + 1, H):
            wob = int(round(math.sin(ry * 1.1 + px_c) * 0.8))
            for dx in range(-5, 6):
                if (ry + dx) % 3 != 0 or abs(dx) < 4:
                    cv.px(px_c + dx + wob, ry, hx("#0a1930"))
        # Timber column
        for y in range(24, water_line + 1):
            cv.px(px_c - 6, y, INK)
            cv.px(px_c + 6, y, INK)
            for dx in range(-5, 6):
                if dx <= -3:
                    col = wd3 if (y + dx) % 5 else wd_hi
                elif dx <= 1:
                    col = wd2 if hash2(px_c + dx, y // 2, 19) > 0.35 else wd1
                elif dx <= 3:
                    col = wd1
                else:
                    col = wd0
                # Frosted rope-and-rime band around upper piling
                if 29 <= y <= 33:
                    if y in (29, 33):
                        col = INK
                    else:
                        col = hx("#d9c8a3") if ((dx + y) % 2 == 0) else hx("#a38f6a")
                        if dx <= -3:
                            col = sn2
                # Icy frozen crust clinging around waterline
                if y >= water_line - 3 and (y == water_line or abs(dx) in (0, 2, 4, 5)):
                    col = sn1 if y >= water_line - 1 else sn0
                cv.px(px_c + dx, y, col)
        # Crisp bright ice-collar ring floating on sapphire fjord surface
        cv.hline(px_c - 10, px_c + 10, water_line, sn2)
        cv.hline(px_c - 12, px_c + 12, water_line + 1, sn1)
        cv.hline(px_c - 8, px_c + 8, water_line + 2, ic1)

    # 3. Heavy horizontal fascia stringer beam under deck (y=18..24)
    cv.hline(0, W - 1, 18, INK)
    for y in range(19, fascia_bot + 1):
        for x in range(W):
            col = wd3 if y == 19 else (wd2 if y == 20 else (wd1 if y in (21, 22) else wd0))
            if x % 80 == 0:
                col = INK
            cv.px(x, y, col)
    cv.hline(0, W - 1, fascia_bot + 1, INK)

    # Frosted brass/iron bolt plates directly above each piling
    for px_c in piling_xs:
        cv.rect(px_c - 4, 18, px_c + 4, 24, INK)
        cv.rect(px_c - 3, 19, px_c + 3, 23, br1)
        cv.hline(px_c - 3, px_c + 3, 19, br2)
        cv.px(px_c - 2, 20, br3)
        cv.px(px_c + 2, 20, br0)
        cv.px(px_c - 2, 22, br0)
        cv.px(px_c + 2, 22, br0)

    # 4. Weathered snow-dusted timber causeway planks (24 planks * 20px = 480px)
    cv.hline(0, W - 1, deck_top - 1, INK)
    for i in range(24):
        x0 = i * 20
        var = hash2(i, 3, 77)
        for y in range(deck_top, deck_bot + 1):
            for lx in range(20):
                x = x0 + lx
                if lx == 0:
                    col = INK
                elif y == deck_top:
                    col = wd_hi if var > 0.35 else wd3
                elif y == deck_bot:
                    col = wd0
                elif y == deck_bot - 1:
                    col = wd1
                elif y == deck_bot - 2:
                    col = wd2
                else:
                    # Subtle wood grain streaks
                    grain = hash2(x // 2, y, 31 + i)
                    if var > 0.62:
                        col = wd3 if grain > 0.35 else wd2
                    elif var > 0.25:
                        col = wd2 if grain > 0.32 else wd1
                    else:
                        col = wd1 if grain > 0.45 else wd2
                    if y in (deck_top + 1, deck_top + 2) and grain > 0.72:
                        col = wd_hi
                cv.px(x, y, col)
        # Cute crisp iron nail heads near corners of every plank
        for nx, ny in ((x0 + 3, deck_top + 2), (x0 + 16, deck_top + 2), (x0 + 3, deck_bot - 3), (x0 + 16, deck_bot - 3)):
            cv.px(nx, ny, INK)
            cv.px(nx, ny - 1, wd_hi)

    # 5. Organic fluffy snow patches draped across causeway deck & top lip! (periodic mod 480)
    snow_blobs = [
        (16, 4, 22, 5.5),
        (78, 5, 26, 6.2),
        (136, 4, 18, 4.8),
        (194, 5, 29, 6.5),
        (254, 4, 21, 5.2),
        (318, 5, 28, 6.0),
        (378, 4, 20, 4.8),
        (438, 5, 25, 6.0),
        # Lower edge overhanging snow pillows spilling over front fascia!
        (60, 17, 20, 4.2),
        (162, 17, 24, 4.5),
        (222, 17, 17, 3.8),
        (300, 17, 22, 4.4),
        (402, 17, 24, 4.2),
        (466, 17, 18, 3.8),
    ]
    snow_mask = np.zeros((H, W), dtype=bool)
    for scx, scy, srx, sry in snow_blobs:
        for dy in range(-int(sry) - 2, int(sry) + 3):
            y = scy + dy
            if y < 2 or y > 24:
                continue
            for dx in range(-int(srx) - 2, int(srx) + 3):
                nx = dx / srx
                ny = dy / sry
                bump = math.sin(dx * 0.45 + scx) * 0.16
                if nx * nx + ny * ny <= 0.92 + bump:
                    snow_mask[y, (scx + dx) % W] = True

    # Paint crisp dark outline below/beside snow + multi-step cool-blue-to-white shading
    for y in range(2, 25):
        for x in range(W):
            if snow_mask[y, x]:
                above = snow_mask[y - 1, x] if y > 0 else False
                below = snow_mask[y + 1, x] if y < H - 1 else False
                below2 = snow_mask[y + 2, x] if y < H - 2 else False
                if not above:
                    col = sn3
                elif not below:
                    col = sn0
                elif not below2:
                    col = sn1
                else:
                    col = sn2 if (y % 2 == 0 or bayer(x, y) > 0.35) else sn1
                cv.px(x, y, col)
            else:
                # 1px crisp #1c1420 lip under overhanging snow
                if (y > 0 and snow_mask[y - 1, x]) or snow_mask[y, (x - 1) % W] or snow_mask[y, (x + 1) % W]:
                    if y <= 23:
                        cv.px(x, y, INK)

    # 6. Low-profile brass frost posts + slim frosted curb rope along y=0..6 (period = 80px)
    for px_c in piling_xs:
        # Catenary frosted rope connecting posts across the bay lip
        for step in range(6, 75):
            u = (step - 40.0) / 34.0
            ry = int(round(3.0 - u * u * 1.8))
            xx = (px_c + step) % W
            cv.px(xx, ry - 1, INK)
            cv.px(xx, ry, sn2 if (step % 4 < 2) else br2)
            cv.px(xx, ry + 1, INK)
        # Compact gleaming brass frost bollard cap sitting cleanly on top curb
        cv.rect(px_c - 4, 0, px_c + 4, 6, INK)
        cv.rect(px_c - 3, 1, px_c + 3, 5, br1)
        cv.hline(px_c - 3, px_c + 2, 1, sn3)      # cute snow cap
        cv.hline(px_c - 3, px_c + 3, 2, br2)      # bright brass band
        cv.hline(px_c - 2, px_c, 2, br3)          # brass highlight glint
        cv.hline(px_c - 3, px_c + 3, 5, br0)

    # 7. Crisp dangling cyan-white icicles hanging beneath fascia overhang (y=23..39, seamless mod 480)
    icicle_specs = [
        (14, 9, 2), (24, 5, 1), (56, 13, 2), (63, 7, 1), (92, 8, 2),
        (104, 11, 2), (138, 6, 1), (156, 14, 3), (165, 9, 2), (174, 6, 1),
        (218, 10, 2), (226, 6, 1), (254, 12, 2), (266, 7, 1), (296, 15, 3),
        (305, 8, 2), (336, 9, 2), (350, 6, 1), (374, 11, 2), (398, 14, 3),
        (408, 8, 2), (426, 6, 1), (460, 12, 2), (470, 7, 1),
    ]
    for ix, ilen, ihw in icicle_specs:
        for dy in range(ilen + 1):
            y = 23 + dy
            t = dy / float(max(1, ilen))
            hw = int(round(ihw * (1.0 - t)))
            # Dark 1px side/tip outline
            cv.px(ix - hw - 1, y, INK)
            cv.px(ix + hw + 1, y, INK)
            for dx in range(-hw, hw + 1):
                if dx == -hw and t < 0.72:
                    col = sn3
                elif dx <= 0:
                    col = ic2
                elif dx == hw:
                    col = ic0
                else:
                    col = ic1
                cv.px(ix + dx, y, col)
        cv.px(ix, 23 + ilen + 1, INK)

    return cv.to_image()


# =============================================================================
# 3. REGULAR ENEMIES — enemies_sheet_2.png (144x144, 4x4 of 36x36, face LEFT, y=33)
# =============================================================================

def _finalize_cell_36(raw: PixelCanvas, ground_y: int = 33, outline: bool = True) -> Image.Image:
    """Wrap raw 36x36 sprite in crisp 1px #1c1420 outline and shift vertically so bottom hits ground_y."""
    img = add_outline(raw.to_image(), INK) if outline else raw.to_image()
    arr = np.array(img, dtype=np.uint8)
    ys = np.where(arr[:, :, 3] > 0)[0]
    if len(ys) > 0:
        cur_bot = int(ys[-1])
        shift = ground_y - cur_bot
        if shift != 0:
            out = np.zeros_like(arr)
            for y in range(36):
                ny = y + shift
                if 0 <= ny < 36:
                    out[ny] = arr[y]
            arr = out
    return Image.fromarray(arr, mode="RGBA")


def _draw_ember_beetle(pose: int) -> Image.Image:
    """Row 0: Armored rounded obsidian beetle w/ bright molten-orange cracks & tiny horned snout."""
    cv = PixelCanvas(36, 36)
    ob0 = hx("#1f1927")
    ob1 = hx("#31283b")
    ob2 = hx("#4d405c")
    ob3 = hx("#756587")
    ob_hi = hx("#a192b3")
    belly = hx("#5c2624")
    mg_r = hx("#c93220")
    mg_o = hx("#f77220")
    mg_y = hx("#ffc940")
    mg_w = hx("#fff7bd")

    ox = -1 if pose == 2 else (2 if pose == 3 else 0)
    bob = -1 if pose == 1 else (1 if pose == 2 else 0)
    cx = 20 + ox
    cy = 24 + bob

    # 3 stubby dark legs (front/mid/rear) anchored to touch y=32 pre-outline -> y=33 post-outline!
    if pose == 0:
        legs = [(cx - 7, 30, 32), (cx - 1, 30, 31), (cx + 6, 30, 32)]
    elif pose == 1:
        legs = [(cx - 6, 29, 31), (cx, 29, 32), (cx + 7, 29, 31)]
    elif pose == 2:
        legs = [(cx - 9, 30, 32), (cx - 2, 30, 32), (cx + 5, 30, 32)]
    else:
        legs = [(cx - 8, 29, 30), (cx - 1, 29, 32), (cx + 6, 30, 32)]
    for lx, y0, y1 in legs:
        cv.rect(lx - 1, y0, lx + 1, y1, ob1)
        cv.px(lx - 1, y0, ob2)
        cv.px(lx - 1, y1, ob0)

    # Under-belly glowing rim strip
    cv.hline(cx - 10, cx + 10, cy + 5, belly)
    cv.hline(cx - 8, cx + 8, cy + 4, mg_r)

    # Rounded armored obsidian domed carapace
    def shell_col(x: int, y: int, nx: float, ny: float) -> Optional[RGBA]:
        if ny > 0.42:
            return None
        if ny < -0.62 and -0.45 < nx < 0.25:
            return ob_hi
        if ny < -0.35 and nx < 0.35:
            return ob3
        if nx < 0.25 and ny < 0.12:
            return ob2
        if ny > 0.25 or nx > 0.58:
            return ob0
        return ob1

    cv.ellipse(cx + 1, cy + 1, 11.4, 9.8, ob2, fn=shell_col)
    # Bright glossy rim dot on top-left of shell
    cv.hline(cx - 4, cx - 1, cy - 6, ob_hi)
    cv.px(cx - 5, cy - 5, ob3)

    # Molten glowing lava cracks spider-webbing across shell (bold so beetle pops on dark basalt bridge!)
    c_main = mg_w if pose == 2 else mg_y
    c_core = mg_w if pose in (1, 2) else mg_y
    c_edge = mg_o if pose != 3 else belly
    if pose == 3:
        c_main, c_core, c_edge = mg_o, mg_y, mg_r
    # Bold volcanic magma vein web + bright center nodes
    crack_pts = [
        (cx - 4, cy - 4, c_main), (cx - 3, cy - 3, c_core), (cx - 2, cy - 2, c_core), (cx - 1, cy - 1, c_main),
        (cx, cy, c_core), (cx + 1, cy + 1, c_core), (cx + 2, cy + 2, c_core),
        (cx + 3, cy + 3, c_main), (cx + 4, cy + 3, c_main), (cx + 5, cy + 3, c_edge),
        # Upper diagonal branch
        (cx + 1, cy - 2, c_core), (cx + 2, cy - 3, c_core), (cx + 3, cy - 4, c_main),
        (cx + 4, cy - 5, c_main), (cx + 5, cy - 6, c_edge),
        # Rear curving branch
        (cx + 4, cy - 1, c_main), (cx + 5, cy - 1, c_core), (cx + 6, cy, c_core),
        (cx + 7, cy + 1, c_main), (cx + 8, cy + 1, c_main), (cx + 9, cy + 2, c_edge),
        # Lower front branch
        (cx - 3, cy + 1, c_main), (cx - 2, cy + 2, c_core), (cx - 4, cy + 2, c_main), (cx - 5, cy + 3, c_edge),
    ]
    for px_k, py_k, _ in crack_pts:
        cv.px_if_solid(px_k, py_k + 1, c_edge)
        cv.px_if_solid(px_k + 1, py_k, mg_r if pose != 2 else mg_o)
    for px_k, py_k, pcol in crack_pts:
        cv.px_if_solid(px_k, py_k, pcol)
    # Warm top furnace rim accent
    cv.hline(cx - 3, cx + 1, cy - 8, hx("#e07c48") if pose != 2 else mg_y)

    # Armored head shield plate on LEFT
    hx_c = cx - 9
    hy_c = cy + 2 + (1 if pose == 2 else (-1 if pose == 3 else 0))
    cv.ellipse(hx_c, hy_c, 4.4, 4.1, ob1)
    cv.ellipse(hx_c - 1, hy_c - 1, 2.5, 2.1, ob2)
    cv.px(hx_c - 1, hy_c - 3, ob3)
    # Dark collar line separating head & shell
    cv.vline(cx - 6, hy_c - 3, hy_c + 3, INK)

    # Curved rhinoceros-beetle horn snout pointing LEFT & UP!
    horn_pts = [
        (hx_c - 3, hy_c + 1),
        (hx_c - 7, hy_c - 1),
        (hx_c - 8, hy_c - 5),
        (hx_c - 5, hy_c - 3),
        (hx_c - 2, hy_c - 1),
    ]
    cv.poly(horn_pts, ob2)
    cv.line(hx_c - 3, hy_c - 1, hx_c - 8, hy_c - 5, ob_hi if pose != 2 else mg_y)
    cv.px(hx_c - 8, hy_c - 5, mg_w if pose == 2 else hx("#ffb647"))

    # Expressive eye
    if pose == 3:
        cv.rect(hx_c - 3, hy_c - 2, hx_c - 1, hy_c, hx("#ffffff"))
        cv.px(hx_c - 2, hy_c - 1, INK)
    else:
        cv.rect(hx_c - 3, hy_c - 1, hx_c - 2, hy_c, mg_y if pose != 2 else mg_w)
        cv.px(hx_c - 3, hy_c - 2, INK)  # fierce brow!

    # Attack spark / fiery ram flare bursting off the horn!
    if pose == 2:
        cv.px(hx_c - 8, hy_c - 7, mg_w)
        cv.px(hx_c - 9, hy_c - 3, mg_y)
        cv.px(hx_c - 9, hy_c - 1, mg_o)
        cv.px(hx_c - 5, hy_c - 8, mg_y)
        cv.px(cx + 1, cy - 10, mg_o)
        cv.px(cx + 5, cy - 9, mg_y)

    # Hurt shock puff
    if pose == 3:
        cv.px(hx_c - 1, hy_c - 6, hx("#ffd866"))
        cv.px(hx_c + 1, hy_c - 7, hx("#ff9933"))

    return _finalize_cell_36(cv, ground_y=33)


def _draw_cinder_imp(pose: int) -> Image.Image:
    """Row 1: Mischievous bouncing fiery amber-red flame-imp w/ tiny jagged grin & flickering crown tuft."""
    cv = PixelCanvas(36, 36)
    f_dp = hx("#8c1e24")
    f_rd = hx("#cf3425")
    f_or = hx("#f56e20")
    f_am = hx("#ffba33")
    f_wh = hx("#fff4a8")
    ch0 = hx("#281d26")
    ch1 = hx("#443440")
    sm1 = hx("#b8b2bd")
    sm2 = hx("#e8e4ec")

    ox = -1 if pose == 2 else (2 if pose == 3 else 0)
    bob = -2 if pose == 1 else (0 if pose == 0 else (0 if pose == 2 else -1))
    cx = 18 + ox
    cy = 23 + bob

    # Cute charcoal feet (at least one touches y=32 -> outline at y=33!)
    if pose == 0:
        cv.rect(cx - 5, 30, cx - 2, 32, ch0)
        cv.rect(cx + 2, 30, cx + 5, 32, ch0)
        cv.px(cx - 4, 30, ch1)
        cv.px(cx + 3, 30, ch1)
    elif pose == 1:
        # Bouncy hop: left toe tips stretched down touching ground, right lifted!
        cv.rect(cx - 4, 29, cx - 2, 32, ch0)
        cv.rect(cx + 3, 27, cx + 6, 29, ch0)
        cv.px(cx - 3, 29, ch1)
    elif pose == 2:
        cv.rect(cx - 7, 30, cx - 4, 32, ch0)
        cv.rect(cx + 3, 30, cx + 6, 32, ch0)
    else:
        cv.rect(cx - 5, 29, cx - 3, 31, ch0)
        cv.rect(cx + 2, 30, cx + 5, 32, ch0)

    # Curling fiery tail spark on RIGHT
    tail_pts = [(cx + 6, cy + 4), (cx + 10, cy + 3), (cx + 12, cy), (cx + 10, cy - 3)]
    for i in range(len(tail_pts) - 1):
        cv.line(tail_pts[i][0], tail_pts[i][1], tail_pts[i + 1][0], tail_pts[i + 1][1], f_rd)
    cv.rect(cx + 9, cy - 5, cx + 11, cy - 3, f_or)
    cv.px(cx + 10, cy - 5, f_am)

    # Plump bouncing teardrop flame body
    def body_col(x: int, y: int, nx: float, ny: float) -> Optional[RGBA]:
        r = math.hypot(nx + 0.15, ny - 0.12)
        if r < 0.42:
            return f_wh
        if r < 0.68:
            return f_am
        if r < 0.88 and nx < 0.45:
            return f_or
        if nx > 0.55 or ny > 0.65:
            return f_dp
        return f_rd

    rx = 8.4 if pose != 1 else 7.4
    ry = 7.8 if pose != 1 else 8.8
    cv.ellipse(cx, cy, rx, ry, f_or, fn=body_col)

    # Flickering 3-pronged flame crown tuft on top of head!
    sway = 1 if pose == 0 else (-1 if pose == 1 else (-2 if pose == 2 else 3))
    tall = 10 if pose == 2 else (9 if pose == 1 else 8)
    # Center flame lick
    cv.poly([(cx - 4, cy - 6), (cx + sway, cy - 6 - tall), (cx + 4, cy - 6)], f_or)
    cv.poly([(cx - 2, cy - 6), (cx + sway, cy - 4 - tall), (cx + 2, cy - 6)], f_am)
    cv.px(cx + sway, cy - 5 - tall, f_wh if pose == 2 else f_am)
    # Left & right side flame licks
    cv.poly([(cx - 7, cy - 3), (cx - 6 + sway // 2, cy - 11), (cx - 2, cy - 6)], f_rd)
    cv.px(cx - 5 + sway // 2, cy - 9, f_or)
    cv.poly([(cx + 2, cy - 6), (cx + 6 + sway, cy - 11), (cx + 7, cy - 3)], f_rd)
    cv.px(cx + 5 + sway, cy - 9, f_or)

    # Tiny mischievous curved charcoal devil-horns flanking crown
    cv.px(cx - 6, cy - 6, ch0)
    cv.px(cx - 7, cy - 7, ch1)
    cv.px(cx + 5, cy - 6, ch0)
    cv.px(cx + 6, cy - 7, ch1)

    # Little stubby flame arms
    if pose == 2:
        # Thrust forward-left throwing a swirling fireball!
        cv.rect(cx - 10, cy - 1, cx - 7, cy + 1, f_rd)
        cv.px(cx - 9, cy - 1, f_or)
        # Bright fireball puff at x=3..9
        cv.ellipse(6, cy - 1, 3.3, 3.1, f_or)
        cv.ellipse(5.5, cy - 1, 2.0, 2.0, f_am)
        cv.px(5, cy - 1, f_wh)
        cv.px(10, cy - 3, f_am)
        cv.px(10, cy + 2, f_or)
    elif pose == 1:
        cv.rect(cx - 9, cy - 3, cx - 7, cy - 1, f_rd)
        cv.rect(cx + 7, cy - 3, cx + 9, cy - 1, f_dp)
    elif pose == 3:
        cv.rect(cx - 9, cy - 2, cx - 7, cy, f_rd)
        cv.rect(cx + 7, cy - 3, cx + 9, cy - 1, f_dp)
    else:
        cv.rect(cx - 9, cy + 1, cx - 7, cy + 3, f_rd)
        cv.rect(cx + 7, cy + 1, cx + 9, cy + 3, f_dp)

    # Expressive mischievous face (facing slightly LEFT)
    fx = cx - 2
    fy = cy - 1
    if pose == 3:
        # Shocked wide white eyes + 'o' mouth + tiny puff of gray cooling smoke!
        cv.rect(fx - 4, fy - 2, fx - 2, fy, hx("#ffffff"))
        cv.px(fx - 3, fy - 1, INK)
        cv.rect(fx + 1, fy - 2, fx + 3, fy, hx("#ffffff"))
        cv.px(fx + 2, fy - 1, INK)
        cv.rect(fx - 1, fy + 2, fx, fy + 4, INK)
        cv.ellipse(cx + 1, cy - 15, 2.5, 2.0, sm1)
        cv.px(cx, cy - 16, sm2)
    else:
        # Clean crisp cheeky 2x2 eyes w/ golden gleam + mischievous angled brows!
        cv.rect(fx - 4, fy - 1, fx - 3, fy, INK)
        cv.px(fx - 3, fy - 1, f_wh)
        cv.rect(fx + 1, fy - 1, fx + 2, fy, INK)
        cv.px(fx + 2, fy - 1, f_wh)
        cv.line(fx - 5, fy - 3, fx - 3, fy - 2, INK)
        cv.line(fx + 3, fy - 3, fx + 1, fy - 2, INK)
        # Tiny jagged white-toothed grin!
        if pose == 2:
            cv.rect(fx - 4, fy + 2, fx + 2, fy + 5, INK)
            cv.px(fx - 3, fy + 2, hx("#ffffff"))
            cv.px(fx - 1, fy + 2, hx("#ffffff"))
            cv.px(fx + 1, fy + 2, hx("#ffffff"))
            cv.hline(fx - 2, fx, fy + 4, f_rd)
        else:
            cv.hline(fx - 4, fx + 2, fy + 3, INK)
            cv.px(fx - 4, fy + 2, INK)
            cv.px(fx + 2, fy + 2, INK)
            cv.px(fx - 3, fy + 3, hx("#ffffff"))
            cv.px(fx - 1, fy + 3, hx("#ffffff"))
            cv.px(fx + 1, fy + 3, hx("#ffffff"))

    return _finalize_cell_36(cv, ground_y=33)


def _draw_frost_puffin(pose: int) -> Image.Image:
    """Row 2: Chubby tuxedo arctic puffin w/ bright orange beak, coral scarf, throwing pale-cyan snowball!"""
    cv = PixelCanvas(36, 36)
    bk0 = hx("#1c2030")
    bk1 = hx("#2b324a")
    bk2 = hx("#434e70")
    bk_hi = hx("#637299")
    wh0 = hx("#b3d2e8")
    wh1 = hx("#e3f3ff")
    wh2 = hx("#ffffff")
    beak_r = hx("#d94426")
    beak_o = hx("#ff7d26")
    beak_y = hx("#ffd94a")
    sc0 = hx("#9e2b42")
    sc1 = hx("#e04f62")
    sc2 = hx("#ff8c98")
    sc_st = hx("#ffe8cc")
    sb0 = hx("#6abfe6")
    sb1 = hx("#c4f0ff")
    sb2 = hx("#ffffff")

    ox = -1 if pose == 2 else (2 if pose == 3 else 0)
    bob = -1 if pose == 1 else 0
    cx = 19 + ox
    cy = 23 + bob

    # Bright orange webbed feet (at least one touches y=32 -> outline y=33)
    if pose == 0:
        cv.hline(cx - 5, cx - 1, 32, beak_o)
        cv.px(cx - 3, 31, beak_r)
        cv.hline(cx + 1, cx + 5, 32, beak_o)
        cv.px(cx + 3, 31, beak_r)
    elif pose == 1:
        cv.hline(cx - 5, cx - 2, 30, beak_o)
        cv.hline(cx + 1, cx + 5, 32, beak_o)
        cv.px(cx + 2, 31, beak_r)
    elif pose == 2:
        cv.hline(cx - 7, cx - 3, 32, beak_o)
        cv.hline(cx + 2, cx + 6, 32, beak_o)
    else:
        cv.hline(cx - 5, cx - 2, 31, beak_o)
        cv.px(cx - 3, 30, beak_r)
        cv.hline(cx + 2, cx + 5, 32, beak_o)

    # Short stubby black tail on right
    cv.poly([(cx + 6, cy + 4), (cx + 11, cy + 2), (cx + 10, cy + 6)], bk0)
    cv.px(cx + 9, cy + 3, bk2)

    # Chubby oval tuxedo body
    cv.ellipse(cx, cy + 1, 8.2, 8.2, bk1)
    cv.ellipse(cx + 2, cy, 5.5, 6.2, bk0)
    # Plump white front belly
    cv.ellipse(cx - 2.2, cy + 2.0, 5.4, 6.4, wh1)
    cv.ellipse(cx - 3.0, cy + 1.0, 3.6, 4.6, wh2)
    cv.hline(cx - 5, cx + 1, cy + 7, wh0)

    # Round head cap
    hy = cy - 7
    hx_c = cx - 1 + (-1 if pose == 2 else 0)
    cv.ellipse(hx_c, hy, 6.4, 5.8, bk1)
    cv.ellipse(hx_c - 1, hy - 2, 4.0, 2.2, bk2)
    cv.px(hx_c - 2, hy - 4, bk_hi)
    # Signature white puffin cheek patch
    cv.ellipse(hx_c - 1.6, hy + 0.8, 4.2, 3.8, wh2)
    cv.hline(hx_c - 4, hx_c + 1, hy + 4, wh0)
    # Dark forehead cap overlapping brow
    cv.hline(hx_c - 4, hx_c + 3, hy - 3, bk1)
    cv.hline(hx_c - 3, hx_c + 2, hy - 4, bk2)

    # Chunky triangular striped bright orange-and-gold puffin beak facing LEFT!
    if pose == 2:
        # Open beak shouting "sqwak!"
        cv.poly([(hx_c - 5, hy - 2), (hx_c - 11, hy - 1), (hx_c - 5, hy + 1)], beak_o)
        cv.poly([(hx_c - 5, hy + 2), (hx_c - 10, hy + 3), (hx_c - 5, hy + 4)], beak_r)
        cv.hline(hx_c - 8, hx_c - 5, hy + 1, hx("#691926"))
        cv.vline(hx_c - 6, hy - 1, hy + 0, beak_y)
    else:
        cv.poly([(hx_c - 5, hy - 2), (hx_c - 11, hy + 1), (hx_c - 5, hy + 3)], beak_o)
        cv.line(hx_c - 11, hy + 1, hx_c - 5, hy + 3, beak_r)
        cv.vline(hx_c - 6, hy - 2, hy + 2, beak_y)  # classic yellow beak ridge stripe!
        cv.px(hx_c - 8, hy, beak_y)

    # Cute expressive puffin eye
    if pose == 3:
        cv.rect(hx_c - 3, hy - 2, hx_c - 1, hy, wh2)
        cv.box_outline(hx_c - 3, hy - 2, hx_c - 1, hy, INK)
        cv.px(hx_c - 2, hy - 1, INK)
        # Popped loose feather tuft above head!
        cv.px(hx_c + 1, hy - 8, bk2)
        cv.px(hx_c + 2, hy - 9, bk1)
    else:
        cv.rect(hx_c - 3, hy - 1, hx_c - 2, hy, INK)
        cv.px(hx_c - 2, hy - 1, wh2)
        if pose == 2:
            cv.px(hx_c - 3, hy - 2, INK)  # fierce throw brow!

    # Cozy coral knit scarf around neck with fluttering striped tail on RIGHT!
    sy = cy - 2
    cv.rect(cx - 7, sy, cx + 6, sy + 2, sc1)
    cv.hline(cx - 6, cx + 4, sy, sc2)
    cv.hline(cx - 6, cx + 5, sy + 2, sc0)
    cv.vline(cx - 3, sy, sy + 2, sc_st)
    cv.vline(cx + 1, sy, sy + 2, sc_st)
    # Fluttering scarf tail
    tw = 0 if pose == 0 else (-2 if pose == 1 else (-3 if pose == 2 else 1))
    cv.poly([(cx + 5, sy), (cx + 12, sy - 1 + tw), (cx + 11, sy + 3 + tw), (cx + 5, sy + 2)], sc1)
    cv.line(cx + 6, sy, cx + 11, sy - 1 + tw, sc2)
    cv.px(cx + 9, sy + 1 + tw, sc_st)
    cv.px(cx + 12, sy + 0 + tw, sc_st)

    # Flipper wing (tucked / raised / throwing snowball!)
    if pose == 0:
        cv.ellipse(cx + 2, cy + 3, 4.2, 2.8, bk1)
        cv.hline(cx, cx + 4, cy + 1, bk2)
    elif pose == 1:
        cv.poly([(cx + 1, cy + 2), (cx + 9, cy - 4), (cx + 10, cy + 1), (cx + 3, cy + 5)], bk1)
        cv.line(cx + 2, cy + 1, cx + 9, cy - 4, bk2)
    elif pose == 2:
        # Wing whipped forward-left throwing a crisp SEPARATED pale-cyan SNOWBALL!
        cv.poly([(cx - 1, cy + 1), (cx - 7, cy), (cx - 6, cy + 4), (cx, cy + 4)], bk1)
        cv.line(cx - 2, cy + 1, cx - 7, cy, bk2)
        # Sparkling pale-cyan snowball flying freely off wing tip at x=4, y=cy-1!
        cv.ellipse(4.5, cy - 1.0, 3.1, 3.1, sb1)
        cv.ellipse(3.8, cy - 1.7, 1.6, 1.6, sb2)
        cv.hline(3, 6, cy + 2, sb0)
        cv.px(6, cy + 1, sb0)
        # Tiny frosty release sparkle above/below gap
        cv.px(9, cy - 3, sb2)
        cv.px(9, cy + 2, sb1)
    else:
        cv.poly([(cx + 1, cy + 1), (cx + 8, cy - 5), (cx + 10, cy - 1), (cx + 3, cy + 4)], bk1)

    return _finalize_cell_36(cv, ground_y=33)


def _draw_glacier_walrus(pose: int) -> Image.Image:
    """Row 3: Broad heavy slate-blue tusked walrus tank wearing a golden-trimmed knitted winter beanie!"""
    cv = PixelCanvas(36, 36)
    sl0 = hx("#28374d")
    sl1 = hx("#3d5473")
    sl2 = hx("#58769c")
    sl3 = hx("#7d9ec4")
    sl_hi = hx("#a5c3e0")
    mu1 = hx("#9eb8cf")
    mu2 = hx("#cce0f0")
    tk0 = hx("#b5ab9c")
    tk1 = hx("#ebe4d5")
    tk2 = hx("#ffffff")
    # Cozy cranberry-crimson knitted beanie w/ golden trim cuff & pom-pom!
    bn0 = hx("#7d2036")
    bn1 = hx("#b8334e")
    bn2 = hx("#e05e75")
    gd0 = hx("#9c6821")
    gd1 = hx("#e3a936")
    gd2 = hx("#ffe382")

    ox = -1 if pose == 2 else (1 if pose == 3 else 0)
    bob = -1 if pose == 1 else (1 if pose == 2 else 0)
    cx = 18 + ox
    cy = 24 + bob

    # Rear tail fluke on right
    cv.poly([(cx + 10, cy + 4), (cx + 14, cy + 3), (cx + 13, cy + 7), (cx + 9, cy + 7)], sl0)
    cv.px(cx + 12, cy + 4, sl2)

    # Massive chunky blubbery tank loaf body!
    def hide_col(x: int, y: int, nx: float, ny: float) -> Optional[RGBA]:
        if ny > 0.65:
            return sl0
        if ny < -0.52 and nx < 0.35:
            return sl_hi
        if ny < -0.18 and nx < 0.45:
            return sl3
        if nx > 0.55 or ny > 0.35:
            return sl1
        return sl2

    cv.ellipse(cx + 1, cy + 1, 11.8, 8.2, sl2, fn=hide_col)
    # Cozy blubber roll crease lines
    cv.vline(cx + 3, cy + 1, cy + 5, sl0)
    cv.vline(cx + 4, cy + 1, cy + 4, sl3)
    if pose == 3:
        cv.vline(cx + 7, cy + 2, cy + 5, sl0)

    # Wide flat front flippers grounded solidly at y=32 -> outline y=33
    if pose == 0:
        cv.ellipse(cx - 5, 31, 4.4, 2.0, sl1)
        cv.hline(cx - 8, cx - 3, 30, sl3)
        cv.ellipse(cx + 5, 31, 3.8, 1.8, sl0)
    elif pose == 1:
        cv.ellipse(cx - 4, 30, 4.2, 2.0, sl1)
        cv.ellipse(cx + 5, 31, 4.0, 2.0, sl0)
        cv.hline(cx + 3, cx + 7, 30, sl2)
    elif pose == 2:
        cv.ellipse(cx - 7, 31, 4.8, 2.1, sl1)
        cv.hline(cx - 10, cx - 4, 30, sl_hi)
        cv.ellipse(cx + 5, 31, 3.8, 1.8, sl0)
    else:
        cv.ellipse(cx - 5, 30, 4.0, 1.8, sl1)
        cv.ellipse(cx + 5, 31, 4.0, 1.9, sl0)

    # Broad heavy round walrus head on left
    hx_c = cx - 7 + (-1 if pose == 2 else 0)
    hy_c = cy - 4 + (2 if pose == 2 else 0)
    cv.ellipse(hx_c, hy_c, 6.8, 6.2, sl2)
    cv.ellipse(hx_c - 1, hy_c - 2, 4.4, 3.2, sl3)

    # Puffy mustachioed snout pads (two chunky cheeks pointing left!)
    cv.ellipse(hx_c - 5.2, hy_c + 2.0, 3.3, 2.6, mu2)
    cv.ellipse(hx_c - 2.0, hy_c + 2.2, 3.0, 2.5, mu1)
    cv.px(hx_c - 6, hy_c + 1, sl0)  # tiny whisker freckles
    cv.px(hx_c - 4, hy_c + 2, sl0)
    cv.px(hx_c - 2, hy_c + 2, sl0)
    cv.px(hx_c - 5, hy_c + 0, INK)  # cute round dark nose

    # Twin gleaming ivory downward tusks with crisp inner #1c1420 separation lines!
    t_len = 7 if pose == 2 else 6
    for tx in (hx_c - 6, hx_c - 2):
        cv.vline(tx - 1, hy_c + 4, hy_c + 3 + t_len, INK)
        cv.vline(tx + 2, hy_c + 4, hy_c + 2 + t_len, INK)
        cv.px(tx, hy_c + 4 + t_len, INK)
        for dy in range(t_len):
            yy = hy_c + 4 + dy
            cv.px(tx, yy, tk2 if dy < t_len - 2 else tk1)
            if dy < t_len - 2:
                cv.px(tx + 1, yy, tk1 if dy < 2 else tk0)
            else:
                cv.px(tx + 1, yy, INK)
    if pose == 2:
        # Sparkling tusk-slam glint ticks (cleanly inside x>=1 for full outline!)
        cv.px(hx_c - 7, hy_c + 8, tk2)
        cv.px(hx_c - 8, hy_c + 6, hx("#b8f2ff"))
        cv.px(hx_c - 8, hy_c + 10, hx("#b8f2ff"))

    # Expressive tiny walrus eye & heavy brow
    if pose == 3:
        cv.rect(hx_c - 4, hy_c - 2, hx_c - 2, hy_c, tk2)
        cv.px(hx_c - 3, hy_c - 1, INK)
    else:
        cv.rect(hx_c - 4, hy_c - 1, hx_c - 3, hy_c, INK)
        cv.px(hx_c - 3, hy_c - 1, tk2)
        cv.hline(hx_c - 5, hx_c - 2, hy_c - 2, sl0)  # grumpy tank brow

    # Cozy golden-trimmed knitted winter beanie perched atop head!
    by = hy_c - 5 + (-1 if pose == 3 else 0)
    # Ribbed cranberry dome
    cv.ellipse(hx_c + 0.5, by - 2.2, 5.8, 3.8, bn1)
    for rx in range(-4, 6, 2):
        cv.vline(hx_c + rx, by - 5, by - 1, bn2 if rx <= 0 else bn0)
    # Golden knitted trim cuff!
    cv.rect(hx_c - 6, by - 1, hx_c + 6, by + 1, gd1)
    cv.hline(hx_c - 5, hx_c + 4, by - 1, gd2)
    cv.hline(hx_c - 5, hx_c + 5, by + 1, gd0)
    for gx in range(hx_c - 4, hx_c + 6, 3):
        cv.px(gx, by, gd0)
    # Fluffy golden-cream pom-pom bouncing on top!
    py_pom = by - 6 + (-1 if pose == 1 else 0)
    cv.ellipse(hx_c + 0.5, py_pom, 2.2, 2.0, gd2)
    cv.px(hx_c, py_pom - 1, hx("#fff7cc"))
    cv.px(hx_c + 2, py_pom + 1, gd1)

    return _finalize_cell_36(cv, ground_y=33)


def gen_enemies_sheet_2() -> Image.Image:
    """144x144 (4 cols x 4 rows of 36x36): ember_beetle, cinder_imp, frost_puffin, glacier_walrus."""
    sheet = Image.new("RGBA", (144, 144), TRANSPARENT)
    drawers = [_draw_ember_beetle, _draw_cinder_imp, _draw_frost_puffin, _draw_glacier_walrus]
    for r, fn in enumerate(drawers):
        for c in range(4):
            sheet.paste(fn(c), (c * 36, r * 36))
    return sheet


# =============================================================================
# 4. CHAPTER BOSSES — bosses_sheet_2.png (144x72, 4x2 of 36x36, face LEFT, y=33)
# =============================================================================

def _draw_magma_tortoise(pose: int) -> Image.Image:
    """Boss Row 0: Pyroclast — imposing domed obsidian shell w/ lava seams, grumpy eyes, steam wisp, iron crown."""
    cv = PixelCanvas(36, 36)
    ob0 = hx("#1f1826")
    ob1 = hx("#2f2536")
    ob2 = hx("#44374d")
    ob3 = hx("#63526e")
    ob_hi = hx("#877494")

    lv_r = hx("#b82c1e")
    lv_o = hx("#f26822")
    lv_y = hx("#ffc23b")
    lv_w = hx("#fff5b3")

    sk0 = hx("#7a3721")
    sk1 = hx("#a8522b")
    sk2 = hx("#d47438")
    sk3 = hx("#ed9a4c")
    belly = hx("#f0a642")
    belly_d = hx("#b86628")

    ir0 = hx("#474354")
    ir1 = hx("#7d788f")
    ir2 = hx("#b8b4c9")
    ir3 = hx("#eff1f7")

    sm0 = hx("#9d98a6")
    sm1 = hx("#dad6e0")
    sm2 = hx("#ffffff")

    bob = -1 if pose == 1 else (-2 if pose == 2 else 0)
    sx = 22
    sy = 17 + bob

    # Tiny triangular tail peeking out right (strictly inside x<=34 for crisp outline at x=35!)
    cv.poly([(31, 24 + bob), (34, 25 + bob), (31, 27 + bob)], sk1)
    cv.px(33, 25 + bob, sk2)

    # Golden-amber tortoise plastron belly band underneath shell
    cv.rect(12, 23 + bob, 30, 27 + bob, belly)
    cv.hline(13, 29, 27 + bob, belly_d)
    for vx in (16, 21, 26):
        cv.vline(vx, 24 + bob, 27 + bob, belly_d)

    # 3 heavy armored elephantine legs w/ riveted steel knee caps & golden toenails!
    def draw_leg(lx: int, top_y: int, bot_y: int, dark: bool = False) -> None:
        c_mid = sk0 if dark else sk1
        c_lit = sk1 if dark else sk2
        cv.rect(lx - 2, top_y, lx + 2, bot_y, c_mid)
        cv.vline(lx - 2, top_y, bot_y, c_lit)
        cv.vline(lx + 2, top_y, bot_y, sk0)
        # Curved steel knee/shoulder armor cap
        cv.ellipse(lx, top_y + 1, 2.7, 2.2, ir1)
        cv.px(lx - 1, top_y, ir3)
        cv.px(lx, top_y, ir2)
        cv.hline(lx - 2, lx + 2, top_y + 3, ir0)
        # 2-3 tiny golden toenails along bottom
        cv.px(lx - 2, bot_y, hx("#ffe082"))
        cv.px(lx, bot_y, hx("#f2bd46"))

    if pose == 0:
        draw_leg(13, 25, 32, dark=True)
        draw_leg(19, 25, 32, dark=False)
        draw_leg(28, 25, 32, dark=False)
    elif pose == 1:
        draw_leg(13, 24, 30, dark=True)
        draw_leg(19, 25, 32, dark=False)
        draw_leg(29, 24, 31, dark=False)
    elif pose == 2:
        # Fiery shell-slam raise! Front legs raised high, rear braced firmly at y=32 (->33)!
        draw_leg(12, 21, 27, dark=True)
        draw_leg(18, 22, 28, dark=False)
        draw_leg(29, 25, 32, dark=False)
    else:
        draw_leg(14, 24, 31, dark=True)
        draw_leg(20, 25, 32, dark=False)
        draw_leg(29, 25, 32, dark=False)

    # BIG IMPOSING DOMED OBSIDIAN SHELL w/ sculpted hexagonal glowing lava seams!
    def shell_fn(x: int, y: int, nx: float, ny: float) -> Optional[RGBA]:
        if ny > 0.56:
            return None
        # Flared bottom rim skirt
        if ny > 0.40:
            return ob0 if nx > 0.2 else ob1
        # Highlight bevel
        if ny < -0.64 and -0.45 < nx < 0.35:
            return ob_hi
        if ny < -0.32 and nx < 0.42:
            return ob3
        if nx > 0.52:
            return ob0
        return ob2 if nx < 0.22 else ob1

    cv.ellipse(sx, sy + 1, 12.2, 11.4, ob2, fn=shell_fn)
    # Dark outer lower shell rim lip
    cv.hline(sx - 11, sx + 11, sy + 6, ob0)
    cv.hline(sx - 10, sx + 10, sy + 5, ob2)

    # Hexagonal glowing lava seams across the dome (inspired directly by volcano_forge_chapter!)
    c_seam = lv_w if pose == 2 else (lv_y if pose == 1 else lv_o)
    c_hot = lv_w if pose in (1, 2) else lv_y
    c_glow = lv_o if pose == 2 else lv_r
    if pose == 3:
        c_seam, c_hot, c_glow = lv_r, lv_o, hx("#691d1d")

    hex_lines = [
        # Upper ring band
        (sx - 6, sy - 6, sx, sy - 5),
        (sx, sy - 5, sx + 6, sy - 6),
        (sx, sy - 10, sx, sy - 5),
        # Mid vertical/diagonal struts forming big hexagons!
        (sx - 6, sy - 6, sx - 9, sy - 1),
        (sx, sy - 5, sx - 3, sy + 1),
        (sx, sy - 5, sx + 4, sy + 1),
        (sx + 6, sy - 6, sx + 9, sy - 1),
        # Lower glowing belt seam
        (sx - 10, sy + 2, sx - 3, sy + 1),
        (sx - 3, sy + 1, sx + 4, sy + 1),
        (sx + 4, sy + 1, sx + 10, sy + 2),
        # Lower skirt fissures
        (sx - 6, sy + 2, sx - 7, sy + 5),
        (sx + 1, sy + 1, sx + 1, sy + 5),
        (sx + 7, sy + 2, sx + 8, sy + 5),
    ]
    for x0, y0, x1, y1 in hex_lines:
        # Soft red-orange inner heat edge
        tmp = PixelCanvas(36, 36)
        tmp.line(x0, y0, x1, y1, c_seam)
        for yy in range(36):
            for xx in range(36):
                if tmp.is_solid(xx, yy):
                    cv.px_if_solid(xx, yy + 1, c_glow)
                    cv.px_if_solid(xx + 1, yy, c_glow)
    for x0, y0, x1, y1 in hex_lines:
        tmp = PixelCanvas(36, 36)
        tmp.line(x0, y0, x1, y1, c_seam)
        for yy in range(36):
            for xx in range(36):
                if tmp.is_solid(xx, yy):
                    cv.px_if_solid(xx, yy, c_seam)
    # Bright white-gold intersection nodes!
    for nx, ny in ((sx - 6, sy - 6), (sx, sy - 5), (sx + 6, sy - 6), (sx - 3, sy + 1), (sx + 4, sy + 1)):
        cv.px_if_solid(nx, ny, c_hot)

    # Rising magma flame sparks venting off shell during ATTACK fiery shell-slam (stay inside y>=2!)
    if pose == 2:
        for fx, fy in ((sx - 6, sy - 11), (sx, sy - 12), (sx + 6, sy - 11), (sx - 10, sy - 8), (sx + 10, sy - 7)):
            cv.px(fx, fy, lv_w)
            cv.px(fx, fy + 1, lv_y)
            cv.px(fx - 1, fy + 2, lv_o)
            cv.px(fx + 1, fy + 2, lv_o)

    # Crisp inner dark #1c1420 seam separating shell rim from neck/head
    hx_c = 10 + (1 if pose == 3 else 0)
    hy_c = 19 + bob + (-1 if pose == 2 else 0)
    # Thick wrinkled neck connecting into shell front
    cv.rect(hx_c + 1, hy_c - 1, sx - 9, hy_c + 5, sk1)
    cv.hline(hx_c + 2, sx - 9, hy_c - 1, sk2)
    cv.vline(sx - 10, hy_c - 2, hy_c + 5, INK)
    cv.vline(hx_c + 4, hy_c, hy_c + 4, sk0)
    # Bold round tortoise head
    cv.ellipse(hx_c, hy_c, 5.5, 4.9, sk2)
    cv.ellipse(hx_c - 1, hy_c - 1.5, 3.4, 2.5, sk3)
    cv.hline(hx_c - 3, hx_c + 2, hy_c + 4, sk0)
    # Dark nostril dot
    cv.px(hx_c - 4, hy_c, INK)

    # Expressive grumpy eye & downturned frown!
    if pose == 3:
        cv.rect(hx_c - 2, hy_c - 2, hx_c, hy_c, sm2)
        cv.px(hx_c - 1, hy_c - 1, INK)
        cv.line(hx_c - 4, hy_c + 2, hx_c + 1, hy_c + 2, INK)
        cv.px(hx_c - 2, hy_c + 3, INK)
    else:
        cv.rect(hx_c - 2, hy_c - 1, hx_c, hy_c, lv_y if pose != 2 else lv_w)
        cv.px(hx_c - 2, hy_c, INK)
        # Heavy furrowed grumpy eyelid brow!
        cv.hline(hx_c - 3, hx_c + 1, hy_c - 2, INK)
        if pose == 2:
            cv.px(hx_c - 2, hy_c - 1, INK)
        # Wide grumpy downturned frown
        cv.hline(hx_c - 4, hx_c, hy_c + 2, INK)
        cv.px(hx_c + 1, hy_c + 3, INK)
        cv.px(hx_c - 5, hy_c + 3, INK)

    # Forged IRON BLACKSMITH CROWN perched atop head!
    cy_cr = hy_c - 5 + (-1 if pose == 3 else 0)
    cx_cr = hx_c + (1 if pose == 3 else 0)
    cv.rect(cx_cr - 3, cy_cr - 1, cx_cr + 3, cy_cr, ir1)
    cv.hline(cx_cr - 3, cx_cr + 3, cy_cr, ir0)
    # 3 forged iron crown spikes
    cv.rect(cx_cr - 3, cy_cr - 3, cx_cr - 2, cy_cr - 1, ir2)
    cv.px(cx_cr - 3, cy_cr - 4, ir3)
    cv.rect(cx_cr - 1, cy_cr - 4, cx_cr + 1, cy_cr - 1, ir2)
    cv.px(cx_cr, cy_cr - 5, ir3)
    cv.rect(cx_cr + 2, cy_cr - 3, cx_cr + 3, cy_cr - 1, ir1)
    cv.px(cx_cr + 3, cy_cr - 4, ir2)
    cv.px(cx_cr, cy_cr - 1, lv_o)  # tiny glowing ember rivet!

    # Cute puffing white-gray STEAM WISP snorting from nostril (clean 1px left margin inside 36x36 cell!)
    if pose in (0, 1, 2):
        stx = hx_c - 7
        sty = hy_c + 0
        if pose == 0:
            cv.rect(stx, sty - 1, stx + 1, sty, sm1)
            cv.px(stx, sty - 1, sm2)
        elif pose == 1:
            cv.ellipse(stx, sty, 1.9, 1.4, sm1)
            cv.px(stx - 1, sty - 1, sm2)
            cv.px(stx, sty + 1, sm0)
        else:
            cv.ellipse(stx, sty - 1, 2.2, 1.8, sm1)
            cv.px(stx - 1, sty - 2, sm2)
            cv.px(stx, sty - 2, sm2)
            cv.px(hx_c + 2, hy_c + 1, sm2)

    return _finalize_cell_36(cv, ground_y=33)


def _draw_yeti_penguin(pose: int) -> Image.Image:
    """Boss Row 1: Lord Shiver — big pompous fluffy white yeti penguin swinging a HUGE frozen fish-popsicle club!"""
    cv = PixelCanvas(36, 36)
    fr0 = hx("#6996bf")
    fr1 = hx("#9ec6e6")
    fr2 = hx("#d4ecff")
    fr3 = hx("#f2faff")
    fr_w = hx("#ffffff")

    bk0 = hx("#253242")
    bk1 = hx("#435770")
    bk2 = hx("#6e88a6")

    ic0 = hx("#225d94")
    ic1 = hx("#3e8fc7")
    ic2 = hx("#7cd3f7")
    ic3 = hx("#ccf4ff")
    ic_w = hx("#ffffff")
    gem = hx("#1c5fd6")
    gem_hi = hx("#94caff")

    bob = -1 if pose == 1 else 0
    # Shift body left on resting poses so the HUGE frozen fish-popsicle club shines unclipped over right shoulder!
    # Shift body right on attack so the swung giant frozen fish club smashes boldly to the LEFT!
    if pose == 0:
        cx = 12
    elif pose == 1:
        cx = 12
    elif pose == 2:
        cx = 22
    else:
        cx = 14
    cy = 23 + bob

    def draw_fish_club_shoulder(angle_up: int = 0) -> None:
        """Giant sparkling blue frozen fish-popsicle resting diagonally over right shoulder (full silhouette!)."""
        club = PixelCanvas(36, 36)
        for i in range(25):
            t = i / 24.0
            xx = int(round((cx - 3) + t * 22))
            yy = int(round((cy - 2) - t * (12 + angle_up)))
            # Narrow icy handle (0..6), fat slab-encased fish body (7..19), rounded snout (20..24)
            if i < 6:
                rad = 1.2
            elif i < 19:
                rad = 3.6 + math.sin((i - 6) / 13.0 * math.pi) * 1.1
            else:
                rad = max(1.0, (24 - i) * 0.85)
            ri = int(math.ceil(rad))
            for dy in range(-ri, ri + 1):
                if abs(dy) > rad:
                    continue
                if dy == -ri:
                    col = ic_w if i >= 6 else ic3
                elif dy < 0:
                    col = ic3
                elif dy <= 1:
                    col = ic2
                elif dy == ri:
                    col = ic0
                else:
                    col = ic1
                club.px(xx, yy + dy, col)
        # Cute frozen fish eye, gill line & dangling icicles!
        fx = min(32, cx + 15)
        fy = max(4, cy - 12 - angle_up)
        club.rect(fx - 1, fy, fx, fy + 1, ic0)
        club.px(fx - 1, fy, ic_w)
        club.line(fx - 5, fy - 1, fx - 4, fy + 2, ic0)  # frozen gill!
        # Subtle fish dorsal fin silhouette inside the ice block
        club.hline(fx - 9, fx - 7, fy + 1, ic0)
        # Twin dangling icicles beneath frozen fish!
        club.vline(fx, fy + 3, fy + 7, ic2)
        club.px(fx, fy + 3, ic_w)
        club.px(fx, fy + 7, ic0)
        club.vline(fx - 4, fy + 4, fy + 6, ic2)
        club.px(fx - 4, fy + 4, ic_w)
        # Blit outlined club behind Lord Shiver so inner outline cleanly separates fish from white fur!
        outlined_club = PixelCanvas.from_image(add_outline(club.to_image(), INK))
        cv.blit(outlined_club)
        if angle_up > 0:
            cv.px(fx - 5, max(2, fy - 5), ic_w)

    # In idle/walk/hurt, club rests BEHIND head/over shoulder!
    if pose in (0, 1, 3):
        draw_fish_club_shoulder(angle_up=1 if pose == 1 else (-2 if pose == 3 else 0))

    # Chunky slate-blue webbed feet (grounded firmly at y=32 -> outline y=33!)
    if pose == 0:
        cv.rect(cx - 7, 30, cx - 2, 32, bk1)
        cv.hline(cx - 7, cx - 3, 30, bk2)
        cv.rect(cx + 2, 30, cx + 7, 32, bk1)
        cv.hline(cx + 2, cx + 6, 30, bk2)
    elif pose == 1:
        cv.rect(cx - 7, 30, cx - 2, 32, bk1)
        cv.rect(cx + 3, 29, cx + 7, 31, bk1)
    elif pose == 2:
        cv.rect(cx - 8, 30, cx - 3, 32, bk1)
        cv.rect(cx + 2, 30, cx + 7, 32, bk1)
    else:
        cv.rect(cx - 6, 29, cx - 2, 31, bk1)
        cv.rect(cx + 2, 30, cx + 7, 32, bk1)

    # Big pompous fluffy white yeti barrel-torso!
    def fur_col(x: int, y: int, nx: float, ny: float) -> Optional[RGBA]:
        if ny > 0.66:
            return fr0
        if ny > 0.40 or nx > 0.54:
            return fr1
        if nx < -0.15 and ny < 0.15:
            return fr_w
        if nx < 0.25 and ny < 0.35:
            return fr3
        return fr2

    cv.ellipse(cx, cy + 1, 9.6, 8.2, fr3, fn=fur_col)
    # Shaggy fluffy side & lower fur tufts for unmistakable yeti silhouette!
    for tx, ty in ((cx - 9, cy + 1), (cx - 8, cy + 5), (cx + 9, cy + 1), (cx + 8, cy + 5), (cx - 4, cy + 8), (cx + 4, cy + 8)):
        cv.px(tx, ty, fr1 if tx > cx else fr3)
        cv.px(tx, ty + 1, fr0 if ty > cy + 4 else fr2)

    # Right furry arm on hip (pompous swagger!)
    if pose != 2:
        cv.poly([(cx + 7, cy - 3), (cx + 12, cy + 1), (cx + 11, cy + 5), (cx + 7, cy + 4)], fr2)
        cv.line(cx + 8, cy - 3, cx + 12, cy + 1, fr_w)
        cv.line(cx + 8, cy + 4, cx + 11, cy + 5, fr0)
    else:
        cv.poly([(cx + 7, cy - 3), (cx + 11, cy - 6), (cx + 11, cy - 2), (cx + 7, cy)], fr2)

    # Broad fluffy head & shaggy chest-ruff collar
    hy = cy - 8
    hx_c = cx - 1
    cv.ellipse(hx_c, hy + 1, 6.8, 5.5, fr3, fn=fur_col)
    # Crisp subtle dark inner edge separating right side of head from blue fish club behind it
    if pose in (0, 1, 3):
        cv.line(hx_c + 7, hy - 2, hx_c + 7, hy + 4, INK)
    # Shaggy downward jagged chest-ruff feathers!
    for rx in range(-6, 7, 3):
        cv.poly([(hx_c + rx - 1, hy + 4), (hx_c + rx, hy + 8), (hx_c + rx + 1, hy + 4)], fr_w if rx <= 0 else fr2)
        cv.px(hx_c + rx, hy + 8, fr0)

    # Left furry flipper fist gripping club handle
    if pose in (0, 1, 3):
        cv.ellipse(cx - 7, cy - 2, 3.0, 2.6, fr3)
        cv.px(cx - 8, cy - 3, fr_w)
        cv.hline(cx - 9, cx - 6, cy, fr0)

    # Smug dark slate penguin beak facing LEFT & proud eyes!
    if pose == 3:
        cv.rect(hx_c - 5, hy - 1, hx_c - 3, hy + 1, fr_w)
        cv.box_outline(hx_c - 5, hy - 1, hx_c - 3, hy + 1, INK)
        cv.px(hx_c - 4, hy, INK)
        cv.rect(hx_c, hy - 1, hx_c + 2, hy + 1, fr_w)
        cv.box_outline(hx_c, hy - 1, hx_c + 2, hy + 1, INK)
        cv.px(hx_c + 1, hy, INK)
        cv.poly([(hx_c - 4, hy + 2), (hx_c - 7, hy + 3), (hx_c - 1, hy + 4)], bk1)
        cv.hline(hx_c - 6, hx_c - 1, hy + 4, INK)
    else:
        cv.rect(hx_c - 4, hy - 1, hx_c - 3, hy, INK)
        cv.px(hx_c - 3, hy - 1, fr_w)
        cv.rect(hx_c + 1, hy - 1, hx_c + 2, hy, INK)
        cv.px(hx_c + 2, hy - 1, fr_w)
        cv.hline(hx_c - 5, hx_c - 3, hy - 2, bk0)
        cv.hline(hx_c + 0, hx_c + 2, hy - 2, bk0)
        if pose == 2:
            cv.px(hx_c - 3, hy - 1, INK)
            cv.px(hx_c + 0, hy - 1, INK)
            cv.poly([(hx_c - 4, hy + 1), (hx_c - 8, hy + 1), (hx_c - 1, hy + 2)], bk1)
            cv.poly([(hx_c - 4, hy + 3), (hx_c - 7, hy + 4), (hx_c - 1, hy + 4)], bk0)
            cv.hline(hx_c - 6, hx_c - 2, hy + 2, hx("#7a2234"))
        else:
            cv.poly([(hx_c - 4, hy + 1), (hx_c - 8, hy + 2), (hx_c - 1, hy + 3)], bk1)
            cv.hline(hx_c - 6, hx_c - 2, hy + 1, bk2)
            cv.hline(hx_c - 7, hx_c - 1, hy + 3, INK)

    # FUR-TRIMMED CRYSTALLINE ICE CROWN perched proudly on head (kept cleanly inside y>=2!)
    cr_y = hy - 5 + (-1 if pose == 3 else 0)
    cr_x = hx_c + (1 if pose == 3 else 0)
    cv.poly([(cr_x - 5, cr_y - 1), (cr_x - 4, cr_y - 5), (cr_x - 2, cr_y - 1)], ic2)
    cv.px(cr_x - 4, cr_y - 5, ic_w)
    cv.poly([(cr_x - 2, cr_y - 1), (cr_x, cr_y - 6), (cr_x + 2, cr_y - 1)], ic3)
    cv.px(cr_x, cr_y - 6, ic_w)
    cv.poly([(cr_x + 2, cr_y - 1), (cr_x + 4, cr_y - 5), (cr_x + 5, cr_y - 1)], ic1)
    cv.px(cr_x + 4, cr_y - 5, ic3)
    cv.rect(cr_x - 1, cr_y - 3, cr_x + 1, cr_y - 1, gem)
    cv.px(cr_x, cr_y - 3, gem_hi)
    cv.rect(cr_x - 5, cr_y - 1, cr_x + 5, cr_y + 1, fr2)
    cv.hline(cr_x - 5, cr_x + 4, cr_y - 1, fr_w)
    cv.hline(cr_x - 5, cr_x + 5, cr_y + 1, fr0)
    for fx_t in range(cr_x - 4, cr_x + 5, 2):
        cv.px(fx_t, cr_y, fr1)

    # ATTACK FRAME: HUGE sparkling blue frozen fish-popsicle club swung aggressively DOWN-LEFT with crisp dark separation outline!
    if pose == 2:
        # Big frosty motion swoosh arc overhead
        for a_i in range(11):
            ang = math.pi * 0.56 + a_i * 0.11
            sx_a = int(round(16 + math.cos(ang) * 13))
            sy_a = int(round(18 - math.sin(ang) * 12))
            if 1 <= sx_a <= 34 and 2 <= sy_a <= 31:
                cv.px(sx_a, sy_a, ic_w if a_i % 2 == 0 else ic3)
        # Render the huge swung frozen fish club onto its own sub-canvas with crisp 1px #1c1420 outline so it POPS over his white body!
        sw_club = PixelCanvas(36, 36)
        for i in range(21):
            t = i / 20.0
            xx = int(round((cx - 4) - t * 15))
            yy = int(round((cy - 2) + t * 8))
            if i < 5:
                rad = 1.3
            elif i < 16:
                rad = 4.0 + math.sin((i - 5) / 11.0 * math.pi) * 1.1
            else:
                rad = max(1.2, (20 - i) * 1.05)
            ri = int(math.ceil(rad))
            for dy in range(-ri, ri + 1):
                if abs(dy) > rad:
                    continue
                if dy <= -ri + 1:
                    col = ic_w if dy == -ri else ic3
                elif dy <= 1:
                    col = ic2
                elif dy == ri:
                    col = ic0
                else:
                    col = ic1
                sw_club.px(xx, yy + dy, col)
        # Crisp wide frozen fish eye, gill line & dangling crystal tip on head of swung club!
        sw_club.rect(5, cy + 4, 6, cy + 5, ic0)
        sw_club.px(5, cy + 4, ic_w)
        sw_club.line(9, cy + 2, 10, cy + 6, ic0)
        cv.blit(PixelCanvas.from_image(add_outline(sw_club.to_image(), INK)))
        # Ice smash sparkle bursts near impact point!
        cv.px(2, cy + 2, ic_w)
        cv.px(1, cy + 8, ic_w)
        cv.px(9, cy + 9, ic_w)
        cv.px(11, cy + 8, ic2)
        # Furry left fist gripping handle right in front
        cv.ellipse(cx - 5, cy - 2, 2.8, 2.6, fr_w)
        cv.hline(cx - 7, cx - 4, cy, fr0)

    return _finalize_cell_36(cv, ground_y=33)


def gen_bosses_sheet_2() -> Image.Image:
    """144x72 (4 cols x 2 rows of 36x36): magma_tortoise (Pyroclast), yeti_penguin (Lord Shiver)."""
    sheet = Image.new("RGBA", (144, 72), TRANSPARENT)
    for c in range(4):
        sheet.paste(_draw_magma_tortoise(c), (c * 36, 0))
        sheet.paste(_draw_yeti_penguin(c), (c * 36, 36))
    return sheet


# =============================================================================
# 5. BOSS DIALOGUE PORTRAITS — boss_portraits_2.png (64x32, 2x 32x32, y=29 flat)
# =============================================================================

def _finalize_portrait_32(raw: PixelCanvas, base_y: int = 29) -> Image.Image:
    """Clip everything below base_y-1, apply crisp 1px #1c1420 outline so flat bust line lands exactly at y=29!"""
    # Keep interior pixels strictly within y <= base_y - 1 and 1 <= x <= 30 so outline sits inside 0..31 and flat bottom at y=base_y!
    raw.arr[base_y:, :, :] = 0
    raw.arr[0, :, :] = 0
    raw.arr[:, 0, :] = 0
    raw.arr[:, 31, :] = 0
    outlined = add_outline(raw.to_image(), INK)
    return outlined


def _draw_portrait_pyroclast() -> Image.Image:
    """Frame 0 (32x32): Pyroclast — grumpy tortoise head, steam puff, lava-cracked shoulder rim, iron crown."""
    cv = PixelCanvas(32, 32)
    ob0 = hx("#1f1826")
    ob1 = hx("#302538")
    ob2 = hx("#473952")
    ob3 = hx("#695775")
    lv_r = hx("#ba2d1e")
    lv_o = hx("#f26822")
    lv_y = hx("#ffc23b")
    lv_w = hx("#fff4ad")
    sk0 = hx("#75331e")
    sk1 = hx("#a8522b")
    sk2 = hx("#d47438")
    sk3 = hx("#f09f50")
    sk_hi = hx("#fabc6e")
    ir0 = hx("#454152")
    ir1 = hx("#7b768c")
    ir2 = hx("#b9b5c9")
    ir3 = hx("#f0f2f7")
    sm0 = hx("#9d98a6")
    sm1 = hx("#dcd8e2")
    sm2 = hx("#ffffff")

    # 1. Imposing lava-cracked obsidian shoulder/shell rim curving across background right & base!
    cv.ellipse(22, 24, 11.5, 11.0, ob1)
    cv.ellipse(21, 22, 9.2, 8.6, ob2)
    cv.ellipse(19, 17, 5.5, 3.0, ob3)
    # Glowing hexagonal lava cracks on shell shoulder!
    cracks = [
        (17, 16, 22, 19), (22, 19, 28, 17), (22, 19, 20, 26), (22, 19, 27, 25),
        (20, 26, 28, 28),
    ]
    for x0, y0, x1, y1 in cracks:
        cv.line(x0, y0 + 1, x1, y1 + 1, lv_o)
        cv.line(x0, y0, x1, y1, lv_y)
    for nx, ny in ((22, 19), (20, 26), (27, 25)):
        cv.px(nx, ny, lv_w)
    cv.px(22, 19, lv_w)

    # Riveted steel front shoulder collar spanning flat bottom bust base (x=5..28, y=25..28)
    cv.rect(5, 25, 27, 28, ob1)
    cv.hline(5, 27, 25, lv_o)
    cv.hline(6, 26, 26, ob2)
    cv.rect(5, 26, 11, 28, ir1)
    cv.hline(5, 10, 26, ir2)
    cv.px(6, 26, ir3)
    cv.px(8, 27, ir0)
    # Warm golden plastron peek at chest center
    cv.rect(12, 25, 19, 28, hx("#e89a3c"))
    cv.hline(12, 19, 28, hx("#a85b22"))
    cv.vline(15, 25, 28, hx("#a85b22"))

    # 2. Thick sturdy tortoise neck & BIG expressive grumpy head (angled 3/4 left!)
    cv.rect(12, 19, 20, 25, sk1)
    cv.vline(19, 19, 25, sk0)
    cv.ellipse(13, 17, 8.2, 7.2, sk2)
    cv.ellipse(11, 14, 5.2, 3.8, sk3)
    cv.hline(8, 12, 11, sk_hi)
    # Chin shadow & crisp inner cheek seam against dark obsidian shell
    cv.hline(7, 17, 23, sk0)
    cv.hline(8, 18, 22, sk1)
    cv.vline(20, 15, 22, INK)
    cv.vline(19, 17, 21, sk0)

    # Iconic half-lidded grumpy eyes (fierce golden iris + dark pupil + thick furrowed brow!)
    # Far left eye (peeking at 3/4 angle)
    cv.rect(7, 15, 8, 17, lv_y)
    cv.px(7, 16, INK)
    cv.px(8, 15, lv_w)
    # Hero right eye
    cv.rect(13, 15, 16, 17, lv_y)
    cv.rect(13, 16, 14, 17, INK)
    cv.px(15, 15, lv_w)
    cv.px(16, 17, lv_o)
    # Heavy angry furrowed brows!
    cv.line(6, 14, 9, 15, INK)
    cv.line(12, 15, 17, 13, INK)
    cv.hline(13, 16, 14, INK)
    cv.hline(6, 8, 13, sk0)
    cv.hline(13, 17, 12, sk0)

    # Cute dark nostril dots
    cv.px(8, 18, INK)
    cv.px(11, 18, INK)

    # Big iconic grumpy downturned tortoise frown!
    cv.hline(7, 14, 20, INK)
    cv.px(6, 21, INK)
    cv.px(15, 21, INK)
    cv.px(16, 22, INK)
    cv.hline(8, 13, 21, sk0)

    # 3. Forged IRON BLACKSMITH CROWN perched atop his head (y=3..11)
    cv.rect(8, 8, 18, 10, ir1)
    cv.hline(8, 18, 10, ir0)
    cv.hline(8, 17, 8, ir2)
    # 3 bold forged spikes
    cv.poly([(8, 8), (8, 4), (11, 8)], ir2)
    cv.px(8, 4, ir3)
    cv.poly([(11, 8), (13, 3), (15, 8)], ir2)
    cv.px(13, 3, ir3)
    cv.px(13, 4, ir3)
    cv.poly([(15, 8), (18, 4), (18, 8)], ir1)
    cv.px(18, 4, ir2)
    # Glowing ember-ruby centerpiece stud & tiny side rivets
    cv.rect(12, 8, 14, 9, lv_o)
    cv.px(13, 8, lv_w)
    cv.px(9, 9, ir3)
    cv.px(17, 9, ir0)

    # 4. Crisp puffing STEAM WISP shooting left from nostril (clean dark separation from cheek!)
    cv.vline(6, 16, 20, INK)
    cv.ellipse(3.5, 18, 2.0, 1.8, sm1)
    cv.px(3, 17, sm2)
    cv.px(4, 17, sm2)
    cv.px(4, 19, sm0)
    cv.px(2, 16, sm2)
    # Tiny glowing cinder sparkle top-right
    cv.px(26, 9, lv_o)
    cv.px(26, 8, lv_y)

    return _finalize_portrait_32(cv, base_y=29)


def _draw_portrait_lord_shiver() -> Image.Image:
    """Frame 1 (32x32): Lord Shiver — smug fluffy white yeti penguin w/ ice crown & frozen fish tip behind shoulder."""
    cv = PixelCanvas(32, 32)
    fr0 = hx("#6996bf")
    fr1 = hx("#9ec6e6")
    fr2 = hx("#d4ecff")
    fr3 = hx("#f2faff")
    fr_w = hx("#ffffff")

    bk0 = hx("#243142")
    bk1 = hx("#435870")
    bk2 = hx("#7591b0")

    ic0 = hx("#205c94")
    ic1 = hx("#3e8fc7")
    ic2 = hx("#7bd3f7")
    ic3 = hx("#cbf4ff")
    ic_w = hx("#ffffff")
    gem = hx("#1c5fd6")
    gem_hi = hx("#94caff")

    # 1. FROZEN FISH-POPSICLE CLUB TIP peeking diagonally behind right shoulder!
    fish_pts = [
        (19, 17),
        (26, 9),
        (29, 10),
        (30, 14),
        (25, 22),
    ]
    cv.poly(fish_pts, ic2)
    cv.line(19, 17, 26, 9, ic_w)
    cv.line(20, 17, 27, 10, ic3)
    cv.line(25, 22, 30, 14, ic0)
    cv.line(24, 21, 29, 13, ic1)
    # Wide frozen fish eye 'o' & tiny dangling icicle!
    cv.rect(26, 12, 27, 13, ic0)
    cv.px(26, 12, ic_w)
    cv.line(23, 14, 25, 17, ic0)  # fish gill
    cv.vline(28, 17, 20, ic2)
    cv.px(28, 17, ic_w)
    cv.px(28, 20, ic0)

    # 2. Broad majestic fluffy white yeti penguin shoulders & shaggy chest-ruff filling flat bottom base (y=21..28, width ~25px!)
    cv.rect(4, 25, 25, 28, fr2)
    cv.ellipse(14, 26, 11.8, 6.4, fr2)
    cv.ellipse(12, 25, 8.6, 4.8, fr3)
    cv.hline(3, 25, 28, fr0)
    cv.hline(4, 24, 27, fr1)
    # Dark interior separation outline between shoulder and peeking frozen fish!
    cv.line(21, 14, 24, 23, INK)

    # 3. Round pompous fluffy head
    cv.ellipse(14, 16, 8.2, 7.4, fr3)
    cv.ellipse(11, 14, 5.2, 4.5, fr_w)
    # Cool glacier-blue fur shading on right cheek & under jaw
    for y in range(12, 23):
        for x in range(18, 22):
            if cv.is_solid(x, y):
                cv.px(x, y, fr1 if x >= 20 else fr2)
    # Fluffy shaggy side-cheek tufts
    cv.px(5, 16, fr3)
    cv.px(5, 19, fr2)
    cv.px(22, 16, fr1)
    cv.px(22, 19, fr0)
    # Jagged shaggy chest-ruff points draping across throat
    for rx in (7, 10, 14, 18, 20):
        cv.poly([(rx - 1, 21), (rx, 25), (rx + 1, 21)], fr_w if rx <= 14 else fr2)
        cv.px(rx, 25, fr0)
        cv.px(rx - 1, 24, fr1)

    # 4. Smug pompous half-lidded eyes + cocked eyebrow!
    # Left eye
    cv.rect(8, 15, 10, 16, INK)
    cv.px(10, 15, fr_w)
    cv.hline(7, 10, 14, bk0)  # flat smug lid
    # Right eye (slightly raised aristocratic brow!)
    cv.rect(15, 15, 17, 16, INK)
    cv.px(17, 15, fr_w)
    cv.line(14, 14, 18, 13, bk0)
    cv.px(15, 14, bk1)
    # Subtle icy blush cheek dot
    cv.px(7, 18, ic3)
    cv.px(18, 18, ic3)

    # Confident dark slate penguin beak pointing slightly left w/ crisp bottom INK line & subtle smirk!
    cv.poly([(10, 17), (14, 17), (15, 20), (7, 19)], bk1)
    cv.hline(9, 13, 17, bk2)
    cv.px(10, 18, bk2)
    cv.hline(8, 14, 20, INK)
    cv.px(15, 19, INK)

    # 5. FUR-TRIMMED CRYSTALLINE ICE CROWN perched proudly on head (y=3..10 so outline top lands at y=2 matching Pyroclast!)
    cv.poly([(8, 9), (8, 5), (11, 9)], ic2)
    cv.px(8, 5, ic_w)
    cv.poly([(11, 9), (14, 3), (17, 9)], ic3)
    cv.px(14, 3, ic_w)
    cv.px(14, 4, ic_w)
    cv.poly([(17, 9), (20, 5), (20, 9)], ic1)
    cv.px(20, 5, ic3)
    cv.rect(13, 6, 15, 8, gem)
    cv.px(14, 6, gem_hi)
    cv.px(9, 8, gem_hi)
    cv.px(19, 8, ic0)
    cv.rect(7, 9, 21, 11, fr2)
    cv.hline(7, 20, 9, fr_w)
    cv.hline(7, 21, 11, fr0)
    for tx in range(8, 21, 2):
        cv.px(tx, 10, fr1)
    # Crisp ice-crystal sparkle dot top-left (uses rich mid-cyan so it reads sharply on parchment!)
    out = _finalize_portrait_32(cv, base_y=29)
    # Add tiny un-outlined crisp blue-white frost sparkle in upper-left negative space (matching Emperor Seagull style!)
    oc = PixelCanvas.from_image(out)
    oc.px(4, 6, ic1)
    oc.px(3, 7, ic2)
    oc.px(4, 7, ic_w)
    oc.px(5, 7, ic2)
    oc.px(4, 8, ic1)
    return oc.to_image()


def gen_boss_portraits_2() -> Image.Image:
    """64x32 (2x 32x32): frame 0 = Pyroclast, frame 1 = Lord Shiver (flat bottom at y=29)."""
    sheet = Image.new("RGBA", (64, 32), TRANSPARENT)
    sheet.paste(_draw_portrait_pyroclast(), (0, 0))
    sheet.paste(_draw_portrait_lord_shiver(), (32, 0))
    return sheet


# =============================================================================
# 6. STORY CARDS PROCESSING (exact 16:9 center-crop, LANCZOS + mild crisp unsharp)
# =============================================================================

def center_crop_16_9(img: Image.Image) -> Image.Image:
    w, h = img.size
    target_ratio = 16.0 / 9.0
    cur_ratio = w / float(h)
    if cur_ratio > target_ratio:
        new_w = int(round(h * target_ratio))
        left = (w - new_w) // 2
        return img.crop((left, 0, left + new_w, h))
    elif cur_ratio < target_ratio:
        new_h = int(round(w / target_ratio))
        top = (h - new_h) // 2
        return img.crop((0, top, w, top + new_h))
    return img


def process_story_cards() -> None:
    ART_DIR.mkdir(parents=True, exist_ok=True)
    for src_path, stem in STORY_SOURCES:
        if not src_path.exists():
            print(f"  [WARN] Source story card not found (skipping): {src_path}")
            continue
        raw = Image.open(src_path).convert("RGB")
        cropped = center_crop_16_9(raw)

        hd = cropped.resize((960, 540), Image.Resampling.LANCZOS)
        hd = hd.filter(ImageFilter.UnsharpMask(radius=0.8, percent=80, threshold=3))
        hd_path = ART_DIR / f"{stem}_hd.png"
        hd.save(hd_path, optimize=True)

        sd = cropped.resize((480, 270), Image.Resampling.LANCZOS)
        sd = sd.filter(ImageFilter.UnsharpMask(radius=0.6, percent=70, threshold=3))
        sd_path = ART_DIR / f"{stem}.png"
        sd.save(sd_path, optimize=True)
        print(f"  [CARD] {stem}: cropped {raw.size} -> {cropped.size} -> {sd_path.name} {sd.size}, {hd_path.name} {hd.size}")


# =============================================================================
# 7. STRICT VERIFICATION & PREVIEW CONTACT SHEET
# =============================================================================

def verify_all() -> None:
    rgba_specs: List[Tuple[Path, Tuple[int, int]]] = [
        (BG_DIR / "bg_ch6_far.png", (480, 150)),
        (BG_DIR / "bg_ch6_mid.png", (480, 130)),
        (BG_DIR / "bg_ch6_road.png", (480, 72)),
        (BG_DIR / "bg_ch7_far.png", (480, 150)),
        (BG_DIR / "bg_ch7_mid.png", (480, 130)),
        (BG_DIR / "bg_ch7_road.png", (480, 72)),
        (SPRITES_DIR / "enemies_sheet_2.png", (144, 144)),
        (SPRITES_DIR / "bosses_sheet_2.png", (144, 72)),
        (SPRITES_DIR / "boss_portraits_2.png", (64, 32)),
    ]
    for path, expected_size in rgba_specs:
        assert path.exists(), f"Missing {path}"
        im = Image.open(path)
        assert im.mode == "RGBA", f"{path.name}: expected RGBA, got {im.mode}"
        assert im.size == expected_size, f"{path.name}: expected {expected_size}, got {im.size}"
        a = np.array(im, dtype=np.uint8)[:, :, 3]
        uniq = set(np.unique(a).tolist())
        assert uniq.issubset({0, 255}), f"{path.name}: semi-alpha detected! unique={sorted(uniq)}"
        print(f"  [OK] {path.relative_to(ROOT)}  {im.size} RGBA  alpha={sorted(uniq)}")

    # Verify grounding on enemies_sheet_2 & bosses_sheet_2 (every frame bottom == 33)
    for sname, rows in (("enemies_sheet_2.png", 4), ("bosses_sheet_2.png", 2)):
        arr = np.array(Image.open(SPRITES_DIR / sname), dtype=np.uint8)
        for r in range(rows):
            spans = []
            for c in range(4):
                sub = arr[r * 36 : (r + 1) * 36, c * 36 : (c + 1) * 36, 3]
                ys = np.where(sub.max(axis=1) > 0)[0]
                assert len(ys) > 0, f"{sname} r{r}c{c} empty!"
                assert int(ys[-1]) == 33, f"{sname} r{r}c{c} grounded at y={ys[-1]} (expected 33)"
                spans.append((int(ys[0]), int(ys[-1])))
            print(f"       {sname} row {r}: y_spans={spans}")

    # Verify portrait flat bottom at y=29
    parr = np.array(Image.open(SPRITES_DIR / "boss_portraits_2.png"), dtype=np.uint8)
    for c in range(2):
        sub = parr[:, c * 32 : (c + 1) * 32, 3]
        ys = np.where(sub.max(axis=1) > 0)[0]
        assert int(ys[-1]) == 29, f"boss_portraits_2 col {c} bottom y={ys[-1]} (expected 29)"
        bot_w = int((sub[29, :] == 255).sum())
        assert bot_w >= 14, f"boss_portraits_2 col {c} bottom width too narrow: {bot_w}"
        print(f"       boss_portraits_2 frame {c}: y=[{int(ys[0])}..{int(ys[-1])}], flat_base_w={bot_w}px")

    # Verify story cards if present
    card_specs = [
        (ART_DIR / "story_ch6_volcano.png", (480, 270)),
        (ART_DIR / "story_ch6_volcano_hd.png", (960, 540)),
        (ART_DIR / "story_ch7_glacier.png", (480, 270)),
        (ART_DIR / "story_ch7_glacier_hd.png", (960, 540)),
    ]
    for path, expected_size in card_specs:
        assert path.exists(), f"Missing story card {path}"
        im = Image.open(path)
        assert im.mode == "RGB", f"{path.name}: expected RGB, got {im.mode}"
        assert im.size == expected_size, f"{path.name}: expected {expected_size}, got {im.size}"
        print(f"  [OK] {path.relative_to(ROOT)}  {im.size} RGB")


def _make_preview_sky(preset: str, w: int = 480, h: int = 210) -> Image.Image:
    cv = PixelCanvas(w, h)
    if preset == "volcano":
        ramp = [hx("#591d36"), hx("#8c2c38"), hx("#c44236"), hx("#e86f38"), hx("#f9aa4c")]
    else:
        ramp = [hx("#192045"), hx("#243266"), hx("#354a8a"), hx("#4e69ab"), hx("#7697cf")]
    for y in range(h):
        t = y / float(max(1, h - 1))
        for x in range(w):
            cv.px(x, y, pick_dither(t, ramp, x, y))
    return cv.to_image()


def build_preview() -> Path:
    """Build artifacts/sprint15_preview.png showcasing composites, +240px seams, 3x sprites, portraits & cards."""
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    pad = 16
    hdr = 20
    panel_w, panel_h = 480, 270
    row_h = hdr + panel_h + 14

    canvas_w = pad * 3 + panel_w * 2  # 1008px
    # Top 2 rows: Ch.6 & Ch.7 composites + +240px wrap seam tests
    # Row 3: Enemies (4x4 @ 3x on parchment) + Bosses (4x2 @ 3x) + Portraits (2 @ 3x & 4x)
    # Row 4: Processed story card thumbnails (480x270 native 1x side-by-side!)
    sprites_band_h = 472
    cards_band_h = hdr + 270 + 16
    canvas_h = pad + row_h * 2 + sprites_band_h + cards_band_h + pad

    sheet = Image.new("RGBA", (canvas_w, canvas_h), (24, 18, 28, 255))
    draw = ImageDraw.Draw(sheet)

    en2 = Image.open(SPRITES_DIR / "enemies_sheet_2.png").convert("RGBA")
    bs2 = Image.open(SPRITES_DIR / "bosses_sheet_2.png").convert("RGBA")
    bp2 = Image.open(SPRITES_DIR / "boss_portraits_2.png").convert("RGBA")

    # Optional Mochi hero sprite for exact in-game scale reference
    mochi = None
    cats_path = SPRITES_DIR / "cats_sheet.png"
    if cats_path.exists():
        cats_im = Image.open(cats_path).convert("RGBA")
        if cats_im.width >= 32 and cats_im.height >= 32:
            mochi = cats_im.crop((0, 0, 32, 32))

    def composite_ch(ch_id: int, sky_preset: str, shift: int, show_actors: bool) -> Image.Image:
        frame = Image.new("RGBA", (480, 270), (24, 18, 28, 255))
        frame.alpha_composite(_make_preview_sky(sky_preset, 480, 210), (0, 0))
        far = Image.open(BG_DIR / f"bg_ch{ch_id}_far.png").convert("RGBA")
        mid = Image.open(BG_DIR / f"bg_ch{ch_id}_mid.png").convert("RGBA")
        road = Image.open(BG_DIR / f"bg_ch{ch_id}_road.png").convert("RGBA")
        if shift:
            far = roll_x(far, shift)
            mid = roll_x(mid, shift)
            road = roll_x(road, shift)
        # Exact BattleScene.ts placement (GROUND_Y=200): far top=57, mid top=79, road top=198
        frame.alpha_composite(far, (0, 57))
        frame.alpha_composite(mid, (0, 79))
        frame.alpha_composite(road, (0, 198))
        if show_actors:
            if mochi is not None:
                frame.alpha_composite(mochi, (96, 174))
            e_row0 = 0 if ch_id == 6 else 2
            e0 = en2.crop((0, e_row0 * 36, 36, (e_row0 + 1) * 36))
            e1 = en2.crop((0, (e_row0 + 1) * 36, 36, (e_row0 + 2) * 36))
            b_row = 0 if ch_id == 6 else 1
            boss = bs2.crop((0, b_row * 36, 36, (b_row + 1) * 36))
            frame.alpha_composite(e0, (240, 170))
            frame.alpha_composite(e1, (292, 170))
            frame.alpha_composite(boss, (356, 170))
        return frame

    chapters = [
        (6, "CH.6 VOLCANO FORGE [0px + Mochi/Enemies/Pyroclast @ GROUND_Y=200]", "volcano"),
        (7, "CH.7 FROST GLACIER [0px + Mochi/Enemies/Lord Shiver @ GROUND_Y=200]", "glacier"),
    ]
    for i, (cid, title, preset) in enumerate(chapters):
        ry = pad + i * row_h
        lx, rx = pad, pad * 2 + panel_w
        draw.text((lx, ry + 4), title, fill=(255, 236, 196, 255))
        draw.text((rx, ry + 4), f"CH.{cid} +240px WRAP SEAM TEST  (v seam at x=240 v)", fill=(156, 240, 224, 255))
        sheet.paste(composite_ch(cid, preset, 0, True), (lx, ry + hdr))
        sheet.paste(composite_ch(cid, preset, 240, False), (rx, ry + hdr))
        draw.rectangle((lx - 1, ry + hdr - 1, lx + panel_w, ry + hdr + panel_h), outline=(100, 82, 112, 255))
        draw.rectangle((rx - 1, ry + hdr - 1, rx + panel_w, ry + hdr + panel_h), outline=(100, 82, 112, 255))
        sx = rx + 240
        draw.polygon([(sx, ry + hdr - 2), (sx - 4, ry + hdr - 7), (sx + 4, ry + hdr - 7)], fill=(255, 110, 120, 255))
        draw.polygon([(sx, ry + hdr + panel_h + 1), (sx - 4, ry + hdr + panel_h + 6), (sx + 4, ry + hdr + panel_h + 6)], fill=(255, 110, 120, 255))

    # Row 3: Enemies, Bosses & Portraits @ 3x on warm parchment wooden frames!
    sy = pad + row_h * 2 + 6
    draw.text((pad, sy), "enemies_sheet_2.png (144x144) @ 3x on parchment  [walkA | walkB | attack | hurt]  y=33 red tick", fill=(255, 236, 196, 255))
    en_box_x, en_box_y = pad, sy + 18
    draw.rectangle((en_box_x - 3, en_box_y - 3, en_box_x + 432 + 2, en_box_y + 432 + 2), fill=(108, 70, 44, 255), outline=INK)
    draw.rectangle((en_box_x, en_box_y, en_box_x + 431, en_box_y + 431), fill=(243, 228, 198, 255), outline=(74, 46, 28, 255))
    for r in range(4):
        for c in range(4):
            cx_b = en_box_x + c * 108
            cy_b = en_box_y + r * 108
            if (r + c) % 2 == 1:
                draw.rectangle((cx_b, cy_b, cx_b + 107, cy_b + 107), fill=(232, 215, 183, 255))
            # Ground line at local y=33 -> 33*3 + 2
            gy = cy_b + 33 * 3 + 2
            draw.line((cx_b, gy, cx_b + 107, gy), fill=(212, 130, 116, 255))
    sheet.alpha_composite(en2.resize((432, 432), Image.Resampling.NEAREST), (en_box_x, en_box_y))
    en_names = ["0: ember_beetle", "1: cinder_imp", "2: frost_puffin", "3: glacier_walrus"]
    for r, nm in enumerate(en_names):
        draw.text((en_box_x + 4, en_box_y + r * 108 + 2), nm, fill=(74, 46, 28, 255))

    # Right side of Row 3: Bosses (4x2 @ 3x) + Boss Portraits (2 @ 3x parchment & 3x dark checkerboard + 1x native)
    bx = pad * 2 + 452
    draw.text((bx, sy), "bosses_sheet_2.png (144x72) @ 3x on parchment  [Pyroclast | Lord Shiver]", fill=(255, 236, 196, 255))
    draw.rectangle((bx - 3, en_box_y - 3, bx + 432 + 2, en_box_y + 216 + 2), fill=(108, 70, 44, 255), outline=INK)
    draw.rectangle((bx, en_box_y, bx + 431, en_box_y + 215), fill=(243, 228, 198, 255), outline=(74, 46, 28, 255))
    for r in range(2):
        for c in range(4):
            cx_b = bx + c * 108
            cy_b = en_box_y + r * 108
            if (r + c) % 2 == 1:
                draw.rectangle((cx_b, cy_b, cx_b + 107, cy_b + 107), fill=(232, 215, 183, 255))
            gy = cy_b + 33 * 3 + 2
            draw.line((cx_b, gy, cx_b + 107, gy), fill=(212, 130, 116, 255))
    sheet.alpha_composite(bs2.resize((432, 216), Image.Resampling.NEAREST), (bx, en_box_y))
    draw.text((bx + 4, en_box_y + 2), "0: magma_tortoise (Pyroclast)", fill=(74, 46, 28, 255))
    draw.text((bx + 4, en_box_y + 110), "1: Lord Shiver", fill=(74, 46, 28, 255))

    # Portraits band underneath bosses
    py_p = en_box_y + 236
    draw.text((bx, py_p), "boss_portraits_2.png (64x32) @ 3x parchment + dark checker + 1x native (flat y=29)", fill=(255, 236, 196, 255))
    p_names = ["0: Pyroclast", "1: Lord Shiver"]
    for i in range(2):
        fx = bx + i * 112
        fy = py_p + 20
        draw.rectangle((fx, fy, fx + 101, fy + 101), fill=(112, 72, 44, 255), outline=INK)
        draw.rectangle((fx + 3, fy + 3, fx + 98, fy + 98), fill=(243, 228, 198, 255), outline=(74, 46, 28, 255))
        fr = bp2.crop((i * 32, 0, (i + 1) * 32, 32)).resize((96, 96), Image.Resampling.NEAREST)
        sheet.alpha_composite(fr, (fx + 3, fy + 3))
        draw.text((fx + 6, fy + 106), p_names[i], fill=(226, 212, 236, 255))

    # Dark checkerboard 3x comparison beside parchment frames
    ck_x, ck_y = bx + 232, py_p + 20
    for cy_k in range(0, 96, 8):
        for cx_k in range(0, 192, 8):
            col = (44, 34, 52, 255) if ((cx_k // 8 + cy_k // 8) % 2 == 0) else (60, 48, 70, 255)
            draw.rectangle((ck_x + cx_k, ck_y + cy_k, ck_x + cx_k + 7, ck_y + cy_k + 7), fill=col)
    sheet.alpha_composite(bp2.resize((192, 96), Image.Resampling.NEAREST), (ck_x, ck_y))
    draw.rectangle((ck_x, ck_y, ck_x + 95, ck_y + 95), outline=(120, 98, 132, 255))
    draw.rectangle((ck_x + 96, ck_y, ck_x + 191, ck_y + 95), outline=(120, 98, 132, 255))
    draw.text((ck_x, ck_y + 106), "Dark checkerboard @ 3x", fill=(186, 174, 200, 255))

    # Native 1x strip + reference against existing boss_portraits_sheet.png
    nx_p, ny_p = bx, py_p + 148
    draw.rectangle((nx_p, ny_p, nx_p + 67, ny_p + 35), fill=(243, 228, 198, 255), outline=(92, 62, 38, 255))
    sheet.alpha_composite(bp2, (nx_p + 2, ny_p + 2))
    draw.text((nx_p + 76, ny_p + 11), "<- native 1x   |   ref boss_portraits_sheet.png ->", fill=(208, 194, 218, 255))
    ref_bp = SPRITES_DIR / "boss_portraits_sheet.png"
    if ref_bp.exists():
        rb = Image.open(ref_bp).convert("RGBA")
        draw.rectangle((nx_p + 332, ny_p, nx_p + 399, ny_p + 35), fill=(243, 228, 198, 255), outline=(92, 62, 38, 255))
        sheet.alpha_composite(rb.crop((0, 0, 64, 32)), (nx_p + 334, ny_p + 2))

    # Row 4: Processed 480x270 Story Cards side-by-side!
    cy_card = sy + sprites_band_h
    for i, (stem, label) in enumerate(
        [
            ("story_ch6_volcano", "story_ch6_volcano.png (480x270 RGB, HD=960x540)"),
            ("story_ch7_glacier", "story_ch7_glacier.png (480x270 RGB, HD=960x540)"),
        ]
    ):
        px_c = pad + i * (panel_w + pad)
        draw.text((px_c, cy_card + 4), label, fill=(255, 236, 196, 255))
        cp = ART_DIR / f"{stem}.png"
        if cp.exists():
            cim = Image.open(cp).convert("RGBA")
            sheet.paste(cim, (px_c, cy_card + hdr))
            draw.rectangle((px_c - 1, cy_card + hdr - 1, px_c + panel_w, cy_card + hdr + panel_h), outline=(100, 82, 112, 255))

    out_path = ARTIFACTS_DIR / "sprint15_preview.png"
    sheet.convert("RGB").save(out_path, optimize=True)
    print(f"  [PREVIEW] Wrote {out_path.relative_to(ROOT)} ({sheet.width}x{sheet.height})")
    return out_path


def generate_all() -> None:
    BG_DIR.mkdir(parents=True, exist_ok=True)
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)

    outputs: List[Tuple[Path, Callable[[], Image.Image]]] = [
        (BG_DIR / "bg_ch6_far.png", gen_ch6_far),
        (BG_DIR / "bg_ch6_mid.png", gen_ch6_mid),
        (BG_DIR / "bg_ch6_road.png", gen_ch6_road),
        (BG_DIR / "bg_ch7_far.png", gen_ch7_far),
        (BG_DIR / "bg_ch7_mid.png", gen_ch7_mid),
        (BG_DIR / "bg_ch7_road.png", gen_ch7_road),
        (SPRITES_DIR / "enemies_sheet_2.png", gen_enemies_sheet_2),
        (SPRITES_DIR / "bosses_sheet_2.png", gen_bosses_sheet_2),
        (SPRITES_DIR / "boss_portraits_2.png", gen_boss_portraits_2),
    ]
    print("Generating Sprint 15 Ch.6 & Ch.7 parallax (6), enemy/boss sheets (2), portraits (1)...")
    for path, fn in outputs:
        img = fn()
        img.save(path, optimize=True)
    print("Processing Ch.6 & Ch.7 AI story cards (4 RGB PNGs)...")
    process_story_cards()
    print("Running strict verification (dimensions, binary alpha {0, 255}, grounding)...")
    verify_all()


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Sprint 15 Ch.6 Volcano Forge & Ch.7 Frost Glacier assets.")
    parser.add_argument("--preview", action="store_true", help="Build artifacts/sprint15_preview.png contact sheet.")
    args = parser.parse_args()
    generate_all()
    if args.preview:
        build_preview()


if __name__ == "__main__":
    main()
