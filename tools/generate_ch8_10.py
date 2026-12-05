"""
Deterministic 16-bit Pixel Art Generator — Sprint 16 (GOAL-16, v0.16.0)
Chapters 8 (Starlight Ruin), 9 (Coral Citadel) & 10 (Sky Palace) — Grand Finale!
Kitty Garden: Whiskers & Waves

Generates:
  1. 9 seamless horizontally wrapping (mod 480) RGBA parallax layers (`public/assets/bg/`):
     - bg_ch8_far.png  (480x150), bg_ch8_mid.png  (480x130), bg_ch8_road.png  (480x72)
     - bg_ch9_far.png  (480x150), bg_ch9_mid.png  (480x130), bg_ch9_road.png  (480x72)
     - bg_ch10_far.png (480x150), bg_ch10_mid.png (480x130), bg_ch10_road.png (480x72)
  2. 4 animated late-game enemies (`public/assets/sprites/enemies_sheet_3.png`, 144x144, 4x4 of 36x36):
     - row 0: astral_moth | row 1: starlight_golem | row 2: reef_lancer | row 3: cloud_griffin
  3. 3 final chapter bosses (`public/assets/sprites/bosses_sheet_3.png`, 144x108, 4x3 of 36x36):
     - row 0: astral_owl (Grand Orbis)
     - row 1: kraken_chef (Kraken Chef)
     - row 2: celestial_dragon (Aurelion Whisker)
  4. 3 boss dialogue portraits (`public/assets/sprites/boss_portraits_3.png`, 96x32, 3x 32x32):
     - frame 0: Grand Orbis | frame 1: Kraken Chef | frame 2: Aurelion Whisker
  5. 6 processed RGB story cards (`public/assets/art/`, exact 16:9 center-crop, LANCZOS + mild unsharp):
     - story_ch8_starlight.png (480x270), story_ch8_starlight_hd.png (960x540)
     - story_ch9_coral.png     (480x270), story_ch9_coral_hd.png     (960x540)
     - story_ch10_sky.png      (480x270), story_ch10_sky_hd.png      (960x540)

Strict constraints:
  - Binary alpha {0, 255} on all 12 RGBA PNGs (zero semi-transparent pixels).
  - Crisp 1px #1c1420 dark outlines on mid/road/sprite/portrait silhouettes.
  - 4x4 ordered Bayer dithering for starlight glow, sunbeams, nebula & cloud halos.
  - All enemies & bosses face LEFT toward x=0 Cat Wagon, grounded strictly at y=33.
  - All 3 boss portraits grounded flat at y=29 inside 32x32 cells.

Usage:
    py tools/generate_ch8_10.py
    py tools/generate_ch8_10.py --preview
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path
from typing import Callable, List, Optional, Sequence, Tuple

sys.dont_write_bytecode = True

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
            r"\starlight_ruin_chapter_illustration_1796459697028.jpg"
        ),
        "story_ch8_starlight",
    ),
    (
        Path(
            r"C:\Users\ADMIN\.gemini\antigravity\brain\bfd6d390-46d5-4bcd-9cad-a9b6b8fa7b4b"
            r"\coral_citadel_illustration_1796459696735.jpg"
        ),
        "story_ch9_coral",
    ),
    (
        Path(
            r"C:\Users\ADMIN\.gemini\antigravity\brain\bfd6d390-46d5-4bcd-9cad-a9b6b8fa7b4b"
            r"\sky_palace_chapter_art_1796459695668.jpg"
        ),
        "story_ch10_sky",
    ),
]

RGBA = Tuple[int, int, int, int]
INK: RGBA = (28, 20, 32, 255)
TRANSPARENT: RGBA = (0, 0, 0, 0)
TWO_PI = math.tau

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
    n = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return n / 4294967296.0


def clamp01(v: float) -> float:
    if v < 0.0:
        return 0.0
    if v > 1.0:
        return 1.0
    return v


def pick_dither(t: float, ramp: Sequence[RGBA], x: int, y: int) -> RGBA:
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
    skip_top_row: bool = False,
) -> Image.Image:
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
    if skip_top_row and h > 0:
        edge[0, :] = False
    out = arr.copy()
    out[edge] = color
    return Image.fromarray(out, mode="RGBA")


def enforce_binary_alpha(img: Image.Image) -> Image.Image:
    arr = np.array(img.convert("RGBA"), dtype=np.uint8)
    mask = arr[:, :, 3] >= 128
    arr[~mask] = (0, 0, 0, 0)
    arr[mask, 3] = 255
    return Image.fromarray(arr, mode="RGBA")


def shift_to_ground(img: Image.Image, target_bottom: int = 33) -> Image.Image:
    """Shift a sprite vertically so its lowest opaque pixel lands strictly on target_bottom."""
    arr = np.array(img.convert("RGBA"), dtype=np.uint8)
    ys = np.where(arr[:, :, 3] > 0)[0]
    if len(ys) == 0:
        return img
    cur_bot = int(ys[-1])
    dy = target_bottom - cur_bot
    if dy == 0:
        return img
    h, w, _ = arr.shape
    out = np.zeros_like(arr)
    for y in range(h):
        ny = y + dy
        if 0 <= ny < h:
            out[ny] = arr[y]
    return Image.fromarray(out, mode="RGBA")


def blit_rgba(dst: np.ndarray, src: np.ndarray, ox: int = 0, oy: int = 0, wrap_x: bool = False) -> None:
    dh, dw, _ = dst.shape
    sh, sw, _ = src.shape
    for sy in range(sh):
        dy = oy + sy
        if dy < 0 or dy >= dh:
            continue
        row = src[sy]
        alpha = row[:, 3] > 0
        if not np.any(alpha):
            continue
        if wrap_x:
            xs = np.where(alpha)[0]
            dxs = (ox + xs) % dw
            dst[dy, dxs] = row[xs]
            dst[dy, dxs, 3] = 255
        else:
            xs = np.where(alpha)[0]
            dxs = ox + xs
            ok = (dxs >= 0) & (dxs < dw)
            dst[dy, dxs[ok]] = row[xs[ok]]
            dst[dy, dxs[ok], 3] = 255


class PixelCanvas:
    """Integer-grid RGBA pixel canvas with strict binary alpha and optional mod-w wrapping."""

    def __init__(self, w: int, h: int, wrap_x: bool = False) -> None:
        self.w = w
        self.h = h
        self.wrap_x = wrap_x
        self.arr = np.zeros((h, w, 4), dtype=np.uint8)

    def px(self, x: int | float, y: int | float, col: RGBA) -> None:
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

    def get(self, x: int | float, y: int | float) -> RGBA:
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

    def is_solid(self, x: int | float, y: int | float) -> bool:
        return self.get(x, y)[3] > 0

    def px_if_empty(self, x: int | float, y: int | float, col: RGBA) -> None:
        if not self.is_solid(x, y):
            self.px(x, y, col)

    def px_if_solid(self, x: int | float, y: int | float, col: RGBA) -> None:
        if self.is_solid(x, y):
            self.px(x, y, col)

    def px_bayer(self, x: int | float, y: int | float, prob: float, col: RGBA, only_empty: bool = False) -> None:
        ix = int(round(x))
        iy = int(round(y))
        if iy < 0 or iy >= self.h:
            return
        wx = ix % self.w if self.wrap_x else ix
        if wx < 0 or wx >= self.w:
            return
        if prob > bayer(wx, iy):
            if only_empty and self.arr[iy, wx, 3] > 0:
                return
            self.px(wx, iy, col)

    def hline(self, x0: int | float, x1: int | float, y: int | float, col: RGBA) -> None:
        ix0, ix1 = int(round(x0)), int(round(x1))
        if ix1 < ix0:
            ix0, ix1 = ix1, ix0
        iy = int(round(y))
        for x in range(ix0, ix1 + 1):
            self.px(x, iy, col)

    def vline(self, x: int | float, y0: int | float, y1: int | float, col: RGBA) -> None:
        iy0, iy1 = int(round(y0)), int(round(y1))
        if iy1 < iy0:
            iy0, iy1 = iy1, iy0
        ix = int(round(x))
        for y in range(iy0, iy1 + 1):
            self.px(ix, y, col)

    def rect(self, x0: int | float, y0: int | float, x1: int | float, y1: int | float, col: RGBA) -> None:
        ix0, ix1 = int(round(x0)), int(round(x1))
        iy0, iy1 = int(round(y0)), int(round(y1))
        if ix1 < ix0:
            ix0, ix1 = ix1, ix0
        if iy1 < iy0:
            iy0, iy1 = iy1, iy0
        for y in range(iy0, iy1 + 1):
            for x in range(ix0, ix1 + 1):
                self.px(x, y, col)

    def line(self, x0: float, y0: float, x1: float, y1: float, col: RGBA, thick: int = 1) -> None:
        ix0, iy0 = int(round(x0)), int(round(y0))
        ix1, iy1 = int(round(x1)), int(round(y1))
        dx = abs(ix1 - ix0)
        dy = -abs(iy1 - iy0)
        sx = 1 if ix0 < ix1 else -1
        sy = 1 if iy0 < iy1 else -1
        err = dx + dy
        while True:
            if thick <= 1:
                self.px(ix0, iy0, col)
            else:
                r = thick // 2
                for oy in range(-r, thick - r):
                    for ox in range(-r, thick - r):
                        self.px(ix0 + ox, iy0 + oy, col)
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
        only_empty: bool = False,
    ) -> None:
        if rx <= 0 or ry <= 0:
            return
        x0 = int(math.floor(cx - rx - 1))
        x1 = int(math.ceil(cx + rx + 1))
        y0 = int(math.floor(cy - ry - 1))
        y1 = int(math.ceil(cy + ry + 1))
        inv_rx2 = 1.0 / (rx * rx)
        inv_ry2 = 1.0 / (ry * ry)
        for y in range(y0, y1 + 1):
            if y < 0 or y >= self.h:
                continue
            dy = y - cy
            dy2 = dy * dy * inv_ry2
            if dy2 > 1.0:
                continue
            for x in range(x0, x1 + 1):
                dx = x - cx
                if dx * dx * inv_rx2 + dy2 <= 1.0:
                    if only_empty:
                        self.px_if_empty(x, y, col)
                    else:
                        self.px(x, y, col)

    def circle(self, cx: float, cy: float, r: float, col: RGBA, only_empty: bool = False) -> None:
        self.ellipse(cx, cy, r, r, col, only_empty=only_empty)

    def shaded_ellipse(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        dark: RGBA,
        mid: RGBA,
        light: RGBA,
        hi: Optional[RGBA] = None,
        lx: float = -0.55,
        ly: float = -0.65,
    ) -> None:
        x0 = int(math.floor(cx - rx - 1))
        x1 = int(math.ceil(cx + rx + 1))
        y0 = int(math.floor(cy - ry - 1))
        y1 = int(math.ceil(cy + ry + 1))
        for y in range(y0, y1 + 1):
            if y < 0 or y >= self.h:
                continue
            ny = (y - cy) / max(0.5, ry)
            if ny * ny > 1.0:
                continue
            for x in range(x0, x1 + 1):
                nx = (x - cx) / max(0.5, rx)
                d2 = nx * nx + ny * ny
                if d2 <= 1.0:
                    nz = math.sqrt(max(0.0, 1.0 - d2))
                    dot = nx * lx + ny * ly + nz * 0.45
                    if hi is not None and dot > 0.72:
                        c = hi
                    elif dot > 0.34:
                        c = light
                    elif dot > -0.10:
                        c = mid
                    else:
                        c = dark
                    self.px(x, y, c)

    def poly(self, pts: Sequence[Tuple[float, float]], col: RGBA) -> None:
        if len(pts) < 3:
            return
        ys = [p[1] for p in pts]
        y0 = max(0, int(math.floor(min(ys))))
        y1 = min(self.h - 1, int(math.ceil(max(ys))))
        n = len(pts)
        for y in range(y0, y1 + 1):
            yf = y + 0.01
            xs: List[float] = []
            for i in range(n):
                x_a, y_a = pts[i]
                x_b, y_b = pts[(i + 1) % n]
                if (y_a <= yf < y_b) or (y_b <= yf < y_a):
                    t = (yf - y_a) / (y_b - y_a)
                    xs.append(x_a + t * (x_b - x_a))
            xs.sort()
            for i in range(0, len(xs) - 1, 2):
                self.hline(int(math.floor(xs[i])), int(math.ceil(xs[i + 1])), y, col)

    def star4(self, cx: int, cy: int, arm: int, core: RGBA, tip: RGBA) -> None:
        self.px(cx, cy, core)
        for k in range(1, arm + 1):
            c = core if k < arm else tip
            self.px(cx - k, cy, c)
            self.px(cx + k, cy, c)
            self.px(cx, cy - k, c)
            self.px(cx, cy + k, c)

    def paste_over(self, other: "PixelCanvas", ox: int = 0, oy: int = 0) -> None:
        blit_rgba(self.arr, other.arr, ox, oy, wrap_x=self.wrap_x)

    def paste_img(self, img: Image.Image, ox: int = 0, oy: int = 0) -> None:
        blit_rgba(self.arr, np.array(img.convert("RGBA"), dtype=np.uint8), ox, oy, wrap_x=self.wrap_x)

    def to_image(self) -> Image.Image:
        return Image.fromarray(self.arr.copy(), mode="RGBA")


def draw_tiny_fish_emblem(cv: PixelCanvas, cx: int, cy: int, body: RGBA, hi: RGBA, dark: RGBA, facing_left: bool = True) -> None:
    """Cute readable 9x5 golden pixel fish icon for Ch.10 banners & marble tiles."""
    d = -1 if facing_left else 1
    # Dark rim shadow underneath/around subtle details
    for ox in range(-2, 3):
        cv.px(cx + ox, cy - 1, body)
        cv.px(cx + ox, cy, body)
        cv.px(cx + ox, cy + 1, dark)
    cv.px(cx + d * 3, cy, body)
    cv.px(cx - d * 1, cy - 2, hi)
    cv.px(cx, cy - 2, body)
    cv.px(cx + d * 1, cy - 1, hi)
    cv.px(cx, cy - 1, hi)
    # Tail fin
    tx = cx - d * 3
    cv.px(tx, cy, dark)
    cv.px(tx - d, cy - 1, body)
    cv.px(tx - d, cy, hi)
    cv.px(tx - d, cy + 1, dark)
    # Cute dark eye
    cv.px(cx + d * 2, cy, dark)


# =============================================================================
# 1. CHAPTER 8 — STARLIGHT RUIN PARALLAX (480x150, 480x130, 480x72)
# =============================================================================

def _draw_astrolabe_3d(
    cv: PixelCanvas,
    cx: float,
    cy: float,
    rings: Sequence[Tuple[float, float, float, float, float, int]],
    core_r: float = 0.0,
) -> None:
    """
    Render genuine 3D-interlocking golden brass astrolabe rings with z-buffer occlusion.
    Each ring tuple: (r_in, r_out, pitch_deg, yaw_deg, roll_deg, tick_count).
    """
    w, h = cv.w, cv.h
    pad = int(max(r[1] for r in rings)) + 6
    bw = pad * 2 + 1
    bh = pad * 2 + 1
    zbuf = np.full((bh, bw), -1e9, dtype=np.float32)
    cbuf = np.zeros((bh, bw, 4), dtype=np.uint8)

    brass_dark = hx("#75441d")
    brass_sh = hx("#a86828")
    brass_mid = hx("#db9c3d")
    brass_lt = hx("#f7ce68")
    brass_hi = hx("#fff4bd")
    ring_rim = hx("#2d1d42")

    # Optional glowing starlight core placed at z=0 so front arcs cross cleanly over it!
    if core_r > 0:
        r_hi = int(math.ceil(core_r * 3.0))
        for dy in range(-r_hi, r_hi + 1):
            for dx in range(-r_hi, r_hi + 1):
                d = math.hypot(dx, dy)
                wx = int(round(cx + dx)) % w
                wy = int(round(cy + dy))
                if d <= core_r * 0.65:
                    cbuf[pad + dy, pad + dx] = hx("#fffde8")
                    zbuf[pad + dy, pad + dx] = 0.0
                elif d <= core_r:
                    cbuf[pad + dy, pad + dx] = hx("#ffed9c")
                    zbuf[pad + dy, pad + dx] = -0.1
                elif d <= core_r * 1.9:
                    p = 1.0 - (d - core_r) / (core_r * 0.9)
                    if p * 0.85 > bayer(wx, wy):
                        cv.px(cx + dx, cy + dy, hx("#ffe08e") if p > 0.45 else hx("#f2b488"))
                elif d <= core_r * 3.0:
                    p = 1.0 - (d - core_r * 1.9) / (core_r * 1.1)
                    if p * 0.42 > bayer(wx, wy):
                        cv.px(cx + dx, cy + dy, hx("#df968c"))

    for r_in, r_out, pitch_d, yaw_d, roll_d, ticks in rings:
        px_a, py_a, pz_a = math.radians(pitch_d), math.radians(yaw_d), math.radians(roll_d)
        cpx, spx = math.cos(px_a), math.sin(px_a)
        cpy, spy = math.cos(py_a), math.sin(py_a)
        cpz, spz = math.cos(pz_a), math.sin(pz_a)

        # Ring normal transformed to view space (for front/back side warmth)
        nx0, ny0, nz0 = 0.0, 0.0, 1.0
        # Rx
        ny1 = ny0 * cpx - nz0 * spx
        nz1 = ny0 * spx + nz0 * cpx
        nx1 = nx0
        # Ry
        nx2 = nx1 * cpy + nz1 * spy
        nz2 = -nx1 * spy + nz1 * cpy
        ny2 = ny1
        # Rz
        fnx = nx2 * cpz - ny2 * spz
        fny = nx2 * spz + ny2 * cpz
        fnz = nz2
        normal_lit = clamp01(0.55 - 0.30 * fnx - 0.35 * fny + 0.15 * abs(fnz))

        steps_t = max(220, int(r_out * 14))
        steps_r = max(8, int((r_out - r_in) * 3.2))
        thetas = np.linspace(0.0, TWO_PI, steps_t, endpoint=False)
        ct = np.cos(thetas)
        st = np.sin(thetas)

        for ri in range(steps_r + 1):
            frac_r = ri / float(steps_r)
            rad = r_in + (r_out - r_in) * frac_r
            x0 = rad * ct
            y0 = rad * st
            # Subtle 3D thickness extrusion offset (2 layers for chunky brass band feel)
            for z_off in (-0.9, 0.9):
                z0 = np.full_like(x0, z_off)
                y1 = y0 * cpx - z0 * spx
                z1 = y0 * spx + z0 * cpx
                x1 = x0
                x2 = x1 * cpy + z1 * spy
                z2 = -x1 * spy + z1 * cpy
                y2 = y1
                vx = x2 * cpz - y2 * spz
                vy = x2 * spz + y2 * cpz
                vz = z2

                ix = np.rint(vx).astype(np.int32) + pad
                iy = np.rint(vy).astype(np.int32) + pad
                ok = (ix >= 1) & (ix < bw - 1) & (iy >= 1) & (iy < bh - 1)
                for idx in np.where(ok)[0]:
                    bx, by = int(ix[idx]), int(iy[idx])
                    zv = float(vz[idx])
                    if zv > zbuf[by, bx]:
                        zbuf[by, bx] = zv
                        ang = float(thetas[idx])
                        # Beveled brass rim + tick mark engraving
                        is_edge = frac_r < 0.16 or frac_r > 0.84
                        tick_hit = ticks > 0 and (abs(((ang / TWO_PI) * ticks) % 1.0 - 0.5) < 0.08) and (0.28 < frac_r < 0.72)
                        depth_t = clamp01(0.5 + zv / max(10.0, r_out * 1.4))
                        sun_t = clamp01(0.5 - 0.42 * float(vy[idx]) / max(8.0, r_out) - 0.25 * float(vx[idx]) / max(8.0, r_out))
                        lum = 0.45 * sun_t + 0.35 * depth_t + 0.20 * normal_lit
                        if z_off < 0 and zv < 0:
                            col = brass_dark
                        elif tick_hit:
                            col = brass_sh
                        elif is_edge:
                            col = brass_hi if lum > 0.60 else (brass_lt if lum > 0.40 else brass_dark)
                        else:
                            if lum > 0.74:
                                col = brass_hi
                            elif lum > 0.56:
                                col = brass_lt
                            elif lum > 0.36:
                                col = brass_mid
                            elif lum > 0.20:
                                col = brass_sh
                            else:
                                col = brass_dark
                        cbuf[by, bx] = col

    # Add soft deep-violet outline around solid brass silhouette so rings read crisp on twilight sky
    solid = cbuf[:, :, 3] > 0
    edge = np.zeros((bh, bw), dtype=bool)
    edge[1:, :] |= solid[:-1, :]
    edge[:-1, :] |= solid[1:, :]
    edge[:, 1:] |= solid[:, :-1]
    edge[:, :-1] |= solid[:, 1:]
    edge &= ~solid
    out = cbuf.copy()
    out[edge] = ring_rim
    blit_rgba(cv.arr, out, int(round(cx)) - pad, int(round(cy)) - pad, wrap_x=True)


def gen_ch8_far() -> Image.Image:
    """Ch.8 Starlight Ruin far parallax (480x150, seamless mod 480)."""
    w, h = 480, 150
    cv = PixelCanvas(w, h, wrap_x=True)

    # Bayer-dithered cosmic twilight horizon glow (transparent at y=0..14!)
    warm_ramp = [hx("#4c3473"), hx("#7b4f8c"), hx("#b87292"), hx("#e5a18a"), hx("#f9d69b")]
    for y in range(h):
        # Soft horizon band peaking around y=96
        for x in range(w):
            # Periodic undulating twilight nebula band
            t_ang = TWO_PI * x / w
            wave = 6.0 * math.sin(t_ang * 2.0 + 0.5) + 3.5 * math.cos(t_ang * 3.0 - 0.8)
            glow_y = 96.0 + wave
            dist_h = abs(y - glow_y)
            if y >= 18 and dist_h < 56:
                g = clamp01(1.0 - dist_h / 56.0)
                fade_top = clamp01((y - 14.0) / 28.0)
                # Boost warmth beneath the grand astrolabe (x~185)
                dx_a = min(abs(x - 185), w - abs(x - 185))
                sun_boost = 0.26 * clamp01(1.0 - dx_a / 130.0)
                strength = (g * 0.72 + sun_boost * g) * fade_top
                if strength > bayer(x, y):
                    cv.px(x, y, pick_dither(clamp01(g * 0.88 + sun_boost), warm_ramp, x, y))

    # Upper drifting violet-berry nebula cloud wisps (leaving y=0..3 cleanly transparent!)
    neb_lo = hx("#36255e")
    neb_mid = hx("#5a3b82")
    neb_hi = hx("#8f5d9e")
    neb_rim = hx("#cf89a4")
    wisp_puffs = [
        (32, 24, 26, 9), (60, 29, 20, 7), (12, 30, 18, 6),
        (316, 26, 28, 10), (348, 31, 22, 7), (444, 24, 26, 9), (470, 29, 19, 7),
    ]
    for cx, cy, rx, ry in wisp_puffs:
        for dy in range(-ry - 1, ry + 2):
            yy = cy + dy
            if yy < 5 or yy >= h:
                continue
            for dx in range(-rx - 1, rx + 2):
                d = math.hypot(dx / rx, dy / ry)
                if d <= 1.0:
                    wx = (cx + dx) % w
                    if d > 0.78 and (1.0 - d) / 0.22 <= bayer(wx, yy):
                        continue
                    ny = dy / ry
                    if ny > 0.42:
                        cv.px(wx, yy, neb_rim)
                    elif ny > 0.05:
                        cv.px(wx, yy, neb_hi)
                    elif ny > -0.45:
                        cv.px(wx, yy, neb_mid)
                    else:
                        cv.px(wx, yy, neb_lo)

    # Distant giant translucent-feeling Bayer twilight gas moon (upper right)
    gm_x, gm_y, gm_r = 358, 39, 20
    for dy in range(-gm_r, gm_r + 1):
        yy = gm_y + dy
        if yy < 6:
            continue
        for dx in range(-gm_r, gm_r + 1):
            d = math.hypot(dx, dy)
            if d <= gm_r:
                wx = (gm_x + dx) % w
                lit = clamp01(0.45 - 0.55 * dx / gm_r + 0.35 * dy / gm_r)
                if d > gm_r - 2.2 and lit > 0.45:
                    cv.px(wx, yy, hx("#a88ad1"))
                elif 0.36 * (0.6 + lit * 0.5) > bayer(wx, yy):
                    cv.px(wx, yy, hx("#5d4891") if lit > 0.5 else hx("#322459"))

    # Two crisp small planets (one crescent-lit ringed lavender, one apricot moon)
    # Planet 1: (76, 36)
    p1x, p1y, p1r = 76, 36, 9
    cv.shaded_ellipse(p1x, p1y, p1r, p1r, hx("#251a47"), hx("#493878"), hx("#856da8"), hx("#d6bde8"), lx=-0.6, ly=0.35)
    # Subtle tilted ring around planet 1
    for a_i in range(90):
        ang = TWO_PI * a_i / 90.0
        rx_p = math.cos(ang) * 16.0
        ry_p = math.sin(ang) * 3.8
        tx = rx_p * 0.92 - ry_p * 0.38
        ty = rx_p * 0.38 + ry_p * 0.92
        if math.sin(ang) >= -0.05 or math.hypot(tx, ty) > p1r:
            cv.px(p1x + tx, p1y + ty, hx("#e8c8a8") if math.sin(ang) > 0 else hx("#9e82b8"))
    # Planet 2: tiny glowing gold-rose moon at (414, 48)
    cv.shaded_ellipse(414, 48, 6, 6, hx("#362661"), hx("#76538f"), hx("#d4969e"), hx("#fce4a6"), lx=-0.65, ly=0.25)
    # Planet 3: tiny distant indigo orb at (294, 58)
    cv.shaded_ellipse(294, 58, 4, 4, hx("#281d4d"), hx("#523f82"), hx("#a686c2"), lx=0.5, ly=0.4)

    # Twinkling field of stars across the twilight sky (strictly y >= 4)
    star_cols = [hx("#fff9df"), hx("#ffe6a8"), hx("#e3d0ff"), hx("#b8c8ff"), hx("#ffcce0")]
    for i in range(96):
        sx = int(hash2(i, 1, 801) * w)
        sy = 4 + int(hash2(i, 2, 801) * 94)
        sc = star_cols[i % len(star_cols)]
        if i % 11 == 0 and sy >= 7:
            cv.star4(sx, sy, 2, hx("#fffbe8"), sc)
        elif i % 5 == 0 and sy >= 6:
            cv.star4(sx, sy, 1, sc, hx("#8d79b8"))
        else:
            cv.px(sx, sy, sc)

    # 2 INTERLOCKING GIANT GOLDEN BRASS ASTROLABE RINGS!
    # Main grand armillary sphere (x=166, y=64)
    _draw_astrolabe_3d(
        cv,
        166.0,
        64.0,
        rings=[
            (41.0, 46.5, 52.0, -24.0, -26.0, 24),
            (31.0, 35.2, 66.0, 34.0, 18.0, 16),
            (21.0, 24.4, 34.0, -56.0, 42.0, 12),
            (12.5, 14.8, 72.0, -12.0, -14.0, 0),
        ],
        core_r=5.8,
    )
    # Interlocking secondary golden astrolabe ring cluster (x=214, y=32 — clears tall pillar!)
    _draw_astrolabe_3d(
        cv,
        214.0,
        32.0,
        rings=[
            (19.0, 22.2, 46.0, 28.0, 32.0, 12),
            (12.5, 14.8, 68.0, -40.0, -24.0, 8),
            (6.2, 7.8, 26.0, 58.0, 12.0, 0),
        ],
        core_r=2.8,
    )
    # Distant ornamental celestial meridian ring at (416, 78) for rich scrolling balance
    _draw_astrolabe_3d(
        cv,
        416.0,
        78.0,
        rings=[
            (22.0, 24.6, 58.0, 22.0, -20.0, 12),
            (13.5, 15.5, 42.0, -46.0, 28.0, 0),
        ],
        core_r=2.5,
    )

    # Lower billowing cosmic indigo-violet nebula cloud sea (solid down to y=149!)
    # Far horizon cloud silhouette (warm lavender-rose rimmed from astrolabe glow)
    for x in range(w):
        ta = TWO_PI * x / w
        top_far = int(round(
            98
            - 9 * math.sin(ta * 3 + 0.4)
            - 6 * math.cos(ta * 5 - 1.1)
            - 4 * math.sin(ta * 9 + 0.8)
            - 2.5 * abs(math.sin(ta * 7))
        ))
        top_near = int(round(
            112
            - 7 * math.cos(ta * 4 + 1.2)
            - 5 * math.sin(ta * 7 - 0.5)
            - 3 * math.cos(ta * 11 + 0.2)
        ))
        for y in range(top_far, h):
            if y == top_far:
                cv.px(x, y, hx("#d69eb8"))
            elif y < top_far + 3:
                cv.px(x, y, hx("#8d61a6"))
            elif y < top_near:
                cv.px(x, y, pick_dither((y - top_far) / max(1.0, top_near - top_far), [hx("#6b4a94"), hx("#4e367a")], x, y))
            else:
                # Deep cosmic starry-teal-indigo lower nebula field
                swirl = 0.5 + 0.32 * math.sin(ta * 3 + y * 0.11) + 0.18 * math.cos(ta * 6 - y * 0.08)
                t_col = clamp01((y - top_near) / 36.0 * 0.65 + (1.0 - swirl) * 0.35)
                if y == top_near:
                    cv.px(x, y, hx("#7c59ab"))
                else:
                    cv.px(x, y, pick_dither(t_col, [hx("#543d8c"), hx("#3a3275"), hx("#28255c"), hx("#1d1642")], x, y))

    # Sparkling turquoise/lavender/gold stardust inside lower nebula
    for i in range(68):
        sx = int(hash2(i, 5, 808) * w)
        sy = 114 + int(hash2(i, 6, 808) * 33)
        col = [hx("#a4d8ff"), hx("#ffe8a6"), hx("#e0b8ff"), hx("#76f0ff")][i % 4]
        if i % 13 == 0:
            cv.star4(sx, sy, 2, hx("#ffffff"), col)
        else:
            cv.px(sx, sy, col)

    return enforce_binary_alpha(cv.to_image())


def _draw_fluted_column(
    cv: PixelCanvas,
    cx: int,
    base_y: int,
    height: int,
    half_w: int,
    broken_slope: float = 0.0,
    has_ionic_cap: bool = True,
    moss_seed: int = 1,
) -> None:
    """Draw a classical fluted ancient marble observatory column draped in glowing moss/ivy."""
    m_dk = hx("#524c66")
    m_sh = hx("#7d7694")
    m_mid = hx("#b0a9c4")
    m_lt = hx("#dad4e6")
    m_hi = hx("#f4f0fa")
    moss_dk = hx("#274d3a")
    moss_mid = hx("#46874a")
    moss_lt = hx("#7ec958")
    moss_hi = hx("#c4f576")

    top_y = base_y - height

    # Molded base plinth
    cv.rect(cx - half_w - 3, base_y - 3, cx + half_w + 3, base_y, m_sh)
    cv.hline(cx - half_w - 3, cx + half_w + 2, base_y - 3, m_lt)
    cv.rect(cx - half_w - 2, base_y - 6, cx + half_w + 2, base_y - 4, m_mid)
    cv.hline(cx - half_w - 2, cx + half_w, base_y - 6, m_hi)
    cv.vline(cx + half_w + 2, base_y - 6, base_y, m_dk)
    cv.vline(cx + half_w + 3, base_y - 3, base_y, m_dk)

    # Fluted cylindrical shaft
    for dx in range(-half_w, half_w + 1):
        nx = dx / max(1.0, float(half_w))
        col_top = top_y
        if broken_slope != 0.0:
            jag = int(round(broken_slope * dx + (hash2(dx, moss_seed, 88) - 0.5) * 3.0))
            col_top = top_y + max(0, jag)
        is_groove = ((dx + half_w) % 3 == 1) and abs(dx) < half_w
        if is_groove:
            base_c = m_dk if nx > 0.25 else m_sh
        elif nx < -0.45:
            base_c = m_hi
        elif nx < 0.0:
            base_c = m_lt
        elif nx < 0.5:
            base_c = m_mid
        else:
            base_c = m_sh
        for y in range(col_top, base_y - 6):
            # Occasional weather fracture horizontal line
            c = base_c
            if hash2(cx + dx, y, moss_seed + 19) < 0.03:
                c = m_dk if c != m_dk else m_sh
            elif (y % 18 == 0) and hash2(y, moss_seed, 3) < 0.45:
                c = m_sh if nx < 0.2 else m_dk
            cv.px(cx + dx, y, c)
        if broken_slope != 0.0 and col_top < base_y - 8:
            # Jagged pale fractured bevel at break top
            cv.px(cx + dx, col_top, m_hi if nx < 0.3 else m_lt)

    # Intact Ionic volute scroll capital
    if has_ionic_cap and broken_slope == 0.0:
        cv.rect(cx - half_w - 4, top_y - 5, cx + half_w + 4, top_y - 1, m_mid)
        cv.hline(cx - half_w - 5, cx + half_w + 5, top_y - 6, m_hi)
        cv.hline(cx - half_w - 5, cx + half_w + 5, top_y - 5, m_lt)
        cv.hline(cx - half_w - 3, cx + half_w + 3, top_y, m_sh)
        # Left & right curled Ionic volute scrolls
        for side in (-1, 1):
            sx = cx + side * (half_w + 3)
            sy = top_y - 2
            cv.circle(sx, sy, 2.6, m_lt if side < 0 else m_mid)
            cv.px(sx, sy, m_dk)
            cv.px(sx - side, sy - 1, m_hi if side < 0 else m_lt)
        # Golden tiny inlaid dot accent in capital center
        cv.px(cx, top_y - 3, hx("#f5c242"))

    # Draped glowing moss & hanging ivy vines!
    vine_start = top_y - 5 if (has_ionic_cap and broken_slope == 0.0) else top_y + 1
    for dx in range(-half_w - 2, half_w + 3):
        if hash2(dx, moss_seed, 71) < 0.62:
            cap_drop = int(2 + hash2(dx, moss_seed, 72) * 14)
            if abs(dx) in (half_w - 1, 0):
                cap_drop += int(hash2(dx, moss_seed, 73) * 16)
            for k in range(cap_drop):
                vy = vine_start + k
                if vy >= base_y - 4:
                    break
                if k == 0:
                    mc = moss_hi
                elif k < 3 or (k % 4 == 0 and dx < 1):
                    mc = moss_lt
                elif k < cap_drop - 2:
                    mc = moss_mid
                else:
                    mc = moss_dk
                cv.px(cx + dx + int(round(math.sin(k * 0.45 + moss_seed) * 0.6)), vy, mc)
    # Ground moss cluster hugging base
    for dx in range(-half_w - 3, half_w + 4):
        mh = int(hash2(dx, moss_seed, 91) * 5)
        for k in range(mh):
            cv.px(cx + dx, base_y - k, moss_lt if k == mh - 1 else (moss_mid if k > 0 else moss_dk))


def _draw_crystal_monolith(cv: PixelCanvas, cx: int, cy: int, rx: int, ry: int) -> None:
    """Draw a glowing faceted floating violet starlight crystal monolith."""
    c_dk = hx("#3d1f6b")
    c_mid = hx("#6e3eb8")
    c_lt = hx("#a96ef5")
    c_hi = hx("#e5c4ff")
    c_sp = hx("#ffffff")
    pts = [
        (cx, cy - ry),
        (cx + rx, cy - ry * 0.18),
        (cx + rx * 0.72, cy + ry * 0.52),
        (cx, cy + ry),
        (cx - rx * 0.72, cy + ry * 0.52),
        (cx - rx, cy - ry * 0.18),
    ]
    cv.poly(pts, c_mid)
    # Left sunlit facet
    cv.poly([(cx, cy - ry), (cx - rx, cy - ry * 0.18), (cx - rx * 0.72, cy + ry * 0.52), (cx - 1, cy + ry * 0.2)], c_lt)
    # Right shadowed facet
    cv.poly([(cx, cy - ry), (cx + rx, cy - ry * 0.18), (cx + rx * 0.72, cy + ry * 0.52), (cx + 1, cy + ry * 0.25)], c_dk)
    # Bright vertical center-left bevel highlight
    cv.line(cx, cy - ry + 1, cx - max(1, rx // 3), cy + ry * 0.35, c_hi)
    cv.px(cx, cy - ry + 1, c_sp)
    cv.px(cx - 1, cy - ry // 2, c_sp)
    # Bottom tip bounce glow
    cv.px(cx, cy + ry - 1, c_lt)


def gen_ch8_mid() -> Image.Image:
    """Ch.8 Starlight Ruin mid parallax (480x130, seamless mod 480)."""
    w, h = 480, 130
    cv = PixelCanvas(w, h, wrap_x=True)

    m_dk = hx("#4e4863")
    m_sh = hx("#797391")
    m_mid = hx("#aba4bf")
    m_lt = hx("#d6d0e3")
    m_hi = hx("#f0ecf7")
    gold_lt = hx("#ffe88a")
    gold_mid = hx("#e8ab38")
    gold_dk = hx("#9c621c")

    # Background stone crescent-moon marble arches at x=120 & x=360
    for ax in (120, 360):
        arch_cy = 82
        r_out, r_in = 42, 33
        for y in range(arch_cy - r_out - 2, 118):
            for x in range(ax - r_out - 2, ax + r_out + 3):
                if y <= arch_cy:
                    d = math.hypot(x - ax, y - arch_cy)
                    if r_in <= d <= r_out:
                        ang = math.atan2(y - arch_cy, x - ax)
                        voussoir = int((ang + math.pi) / (math.pi / 11.0))
                        is_seam = abs(((ang + math.pi) / (math.pi / 11.0)) % 1.0) < 0.08
                        if is_seam:
                            cv.px(x, y, m_dk)
                        elif d > r_out - 2.0:
                            cv.px(x, y, m_hi if x < ax else m_lt)
                        elif d < r_in + 1.8:
                            cv.px(x, y, m_dk)
                        else:
                            cv.px(x, y, m_lt if (voussoir % 2 == 0 and x <= ax + 8) else (m_mid if x <= ax + 14 else m_sh))
                else:
                    # Supporting arch jamb piers
                    dx = abs(x - ax)
                    if r_in <= dx <= r_out:
                        if dx == r_in or dx == r_out:
                            cv.px(x, y, m_dk)
                        elif x < ax:
                            cv.px(x, y, m_lt if dx > r_out - 4 else m_mid)
                        else:
                            cv.px(x, y, m_mid if dx < r_in + 4 else m_sh)
        # Golden crescent-moon keystone crowning arch apex!
        kx, ky = ax, arch_cy - r_out + 1
        cv.circle(kx, ky, 7.5, m_mid)
        cv.circle(kx, ky, 6.0, hx("#2c2252"))
        for dy in range(-5, 6):
            for dx in range(-5, 6):
                if math.hypot(dx, dy) <= 4.3 and math.hypot(dx - 2.0, dy - 0.6) > 3.2:
                    cv.px(kx + dx, ky + dy, gold_lt if dy < 1 else gold_mid)
        cv.px(kx + 2, ky, hx("#fffbe0"))

        # Tiny glowing moss wisps hanging under arch crown
        for mx in range(-28, 29, 7):
            if hash2(ax + mx, 1, 82) < 0.6:
                yy = int(arch_cy - math.sqrt(max(1.0, r_in * r_in - mx * mx)))
                drop = 3 + int(hash2(ax + mx, 2, 82) * 8)
                for k in range(drop):
                    cv.px(ax + mx, yy + k, hx("#7ec958") if k < 2 else hx("#3d7845"))

    # Continuous carved marble terrace balustrade across the full width (y=94..129)
    rail_y = 95
    floor_y = 114
    cv.rect(0, floor_y, w - 1, h - 1, m_sh)
    cv.hline(0, w - 1, floor_y, m_hi)
    cv.hline(0, w - 1, floor_y + 1, m_lt)
    cv.hline(0, w - 1, floor_y + 2, m_mid)
    for x in range(0, w, 16):
        cv.vline(x, floor_y, h - 1, m_dk)
    # Recessed decorative diamond-carved plinth band below floor line
    for x in range(8, w, 16):
        cv.rect(x - 3, floor_y + 5, x + 3, floor_y + 10, m_dk)
        cv.rect(x - 2, floor_y + 6, x + 2, floor_y + 9, m_mid)
        cv.px(x, floor_y + 7, gold_dk)

    # Top handrail (with two ruined crumbled breaks for ancient charm!)
    for x in range(w):
        broken_gap = (254 <= x <= 272) or (462 <= x <= 474)
        if broken_gap:
            continue
        cv.px(x, rail_y, m_hi)
        cv.px(x, rail_y + 1, m_lt)
        cv.px(x, rail_y + 2, m_mid)
        cv.px(x, rail_y + 3, m_dk)
    # Turned marble balusters (period 12px -> 40 across 480)
    for bx in range(6, w, 12):
        if (252 <= bx <= 274) or (460 <= bx <= 476):
            # Crumbled stub baluster
            if bx % 24 == 6:
                cv.rect(bx - 1, floor_y - 4, bx + 1, floor_y - 1, m_mid)
                cv.px(bx - 1, floor_y - 4, m_hi)
            continue
        for y in range(rail_y + 4, floor_y):
            t = (y - rail_y - 4) / float(floor_y - rail_y - 4)
            bulge = 2 if (0.42 < t < 0.78 or t < 0.14 or t > 0.88) else 1
            cv.hline(bx - bulge, bx + bulge, y, m_mid)
            cv.px(bx - bulge, y, m_lt)
            cv.px(bx + bulge, y, m_sh)

    # Shattered & intact ancient fluted marble observatory columns
    _draw_fluted_column(cv, 28, floor_y + 1, 86, 8, broken_slope=0.0, has_ionic_cap=True, moss_seed=11)
    _draw_fluted_column(cv, 68, floor_y + 1, 52, 7, broken_slope=0.95, has_ionic_cap=False, moss_seed=22)
    _draw_fluted_column(cv, 174, floor_y + 1, 66, 7, broken_slope=-0.85, has_ionic_cap=False, moss_seed=33)
    _draw_fluted_column(cv, 224, floor_y + 1, 90, 8, broken_slope=0.0, has_ionic_cap=True, moss_seed=44)
    _draw_fluted_column(cv, 286, floor_y + 1, 36, 7, broken_slope=1.1, has_ionic_cap=False, moss_seed=55)
    _draw_fluted_column(cv, 418, floor_y + 1, 78, 8, broken_slope=0.0, has_ionic_cap=True, moss_seed=66)
    _draw_fluted_column(cv, 452, floor_y + 1, 44, 6, broken_slope=-0.9, has_ionic_cap=False, moss_seed=77)

    # Floating glowing violet crystal monoliths + small crystal ground clusters!
    floaters = [(120, 62, 6, 13), (264, 52, 7, 15), (360, 66, 6, 12), (464, 48, 5, 11)]
    # Add outline first to stonework + floating crystals together via a crisp layer
    for fx, fy, frx, fry in floaters:
        _draw_crystal_monolith(cv, fx, fy, frx, fry)
        # Tiny orbiting shard beside each monolith
        _draw_crystal_monolith(cv, fx + frx + 5, fy - 4, 2, 5)
        _draw_crystal_monolith(cv, fx - frx - 4, fy + 5, 2, 4)

    # Ground crystal clusters tucked along terrace corners
    for gx, gy in ((48, floor_y), (144, floor_y), (204, floor_y), (308, floor_y), (394, floor_y)):
        _draw_crystal_monolith(cv, gx, gy - 5, 3, 6)
        _draw_crystal_monolith(cv, gx + 4, gy - 3, 2, 4)
        _draw_crystal_monolith(cv, gx - 4, gy - 2, 2, 3)

    # Crisp 1px #1c1420 outline wrapping seamlessly across x=0/480!
    outlined = add_outline_wrap_x(cv.to_image(), INK, skip_bottom_row=True, skip_top_row=True)
    out_cv = PixelCanvas(w, h, wrap_x=True)
    out_cv.paste_img(outlined)

    # Subtle un-outlined Bayer sparkle motes around floating crystals (strict binary alpha!)
    for fx, fy, frx, fry in floaters:
        for dy in range(-fry - 6, fry + 7):
            for dx in range(-frx - 8, frx + 9):
                d = math.hypot(dx / (frx + 8), dy / (fry + 7))
                if 0.65 < d < 1.0:
                    p = (1.0 - d) * 0.45
                    out_cv.px_bayer(fx + dx, fy + dy, p, hx("#e0b8ff") if (dx + dy) % 2 == 0 else hx("#fff0b0"), only_empty=True)
        out_cv.star4(fx - frx - 5, fy - fry + 3, 1, hx("#fffbe8"), hx("#d8a8ff"))
        out_cv.star4(fx + frx + 6, fy + 4, 1, hx("#fffbe8"), gold_lt)

    return enforce_binary_alpha(out_cv.to_image())


def gen_ch8_road() -> Image.Image:
    """Ch.8 Starlight Ruin road parallax (480x72, seamless mod 480, 100% opaque)."""
    w, h = 480, 72
    cv = PixelCanvas(w, h, wrap_x=True)

    # 1) Background under-bridge: rich starry violet-indigo nebula void!
    neb_ramp = [hx("#110d26"), hx("#1d1742"), hx("#2e2466"), hx("#493588"), hx("#684aa6")]
    blue_ramp = [hx("#1b2154"), hx("#2a4282"), hx("#4975b8"), hx("#85c4eb")]
    for y in range(18, h):
        for x in range(w):
            ta = TWO_PI * x / w
            s1 = 0.5 + 0.30 * math.sin(ta * 2.0 + y * 0.085) + 0.20 * math.cos(ta * 5.0 - y * 0.06)
            s2 = math.sin(ta * 3.0 - y * 0.09 + 1.2)
            if s2 > 0.38:
                t_b = clamp01((s2 - 0.38) / 0.62 * 0.78)
                cv.px(x, y, pick_dither(t_b, blue_ramp, x, y))
            else:
                cv.px(x, y, pick_dither(clamp01(s1), neb_ramp, x, y))

    # Mini cosmic planets & twinkling stars inside the nebula void
    cv.shaded_ellipse(64, 52, 5, 5, hx("#36204f"), hx("#804b68"), hx("#db9474"), hx("#fce09c"), lx=-0.6, ly=-0.4)
    cv.shaded_ellipse(186, 48, 7, 7, hx("#1e1a4a"), hx("#4a428f"), hx("#9688d4"), hx("#e3dcff"), lx=0.5, ly=-0.4)
    cv.shaded_ellipse(308, 56, 4, 4, hx("#2c1e4a"), hx("#7d4f8a"), hx("#d68fb0"), lx=-0.5, ly=-0.5)
    cv.shaded_ellipse(424, 46, 6, 6, hx("#332248"), hx("#8c6244"), hx("#e8b86b"), hx("#fff0b5"), lx=-0.6, ly=-0.3)
    for i in range(95):
        sx = int(hash2(i, 11, 888) * w)
        sy = 23 + int(hash2(i, 12, 888) * 47)
        sc = [hx("#fffbe6"), hx("#ffe49e"), hx("#d8beff"), hx("#98ecff")][i % 4]
        if i % 10 == 0:
            cv.star4(sx, sy, 2, hx("#ffffff"), sc)
        elif i % 4 == 0:
            cv.star4(sx, sy, 1, sc, hx("#7c68b8"))
        else:
            cv.px(sx, sy, sc)

    # 2) Arched classical Ionic marble bridge structure (period 120px -> 4 arches across 480)
    m_dk = hx("#47425c")
    m_sh = hx("#706a87")
    m_mid = hx("#a19ab8")
    m_lt = hx("#ccc6db")
    m_hi = hx("#ece7f5")
    moss_dk = hx("#234734")
    moss_mid = hx("#428048")
    moss_lt = hx("#7cc756")
    moss_hi = hx("#c4f576")

    stone = PixelCanvas(w, h, wrap_x=True)
    span = 120
    for s in range(4):
        arch_cx = s * span + span // 2  # 60, 180, 300, 420
        arch_cy = 68
        rx_in, ry_in = 48, 39
        rx_out, ry_out = 55, 46
        for y in range(21, h):
            for x in range(s * span, (s + 1) * span):
                dx = x - arch_cx
                dy = y - arch_cy
                d_in = math.hypot(dx / rx_in, dy / ry_in)
                if d_in < 1.0:
                    continue
                d_out = math.hypot(dx / rx_out, dy / ry_out)
                if d_out <= 1.0:
                    # Arch voussoir stones
                    ang = math.atan2(dy, dx)
                    seg = int((ang + math.pi) / (math.pi / 13.0))
                    is_seam = abs(((ang + math.pi) / (math.pi / 13.0)) % 1.0) < 0.08
                    if is_seam or d_in < 1.04:
                        stone.px(x, y, m_dk)
                    elif d_out > 0.95:
                        stone.px(x, y, m_hi if dx < 0 else m_lt)
                    else:
                        stone.px(x, y, m_lt if seg % 2 == 0 else m_mid)
                else:
                    # Spandrel masonry courses
                    row = (y - 21) // 6
                    off = (row % 2) * 8
                    if (y - 21) % 6 == 0 or (x + off) % 16 == 0:
                        stone.px(x, y, m_dk)
                    elif (y - 21) % 6 == 1:
                        stone.px(x, y, m_mid)
                    else:
                        stone.px(x, y, m_sh if hash2(x // 8, row, 83) > 0.5 else m_mid)

        # Ionic fluted pillar at pier x = s * span (0, 120, 240, 360)
        px_c = s * span
        pw = 11
        for dx in range(-pw, pw + 1):
            nx = dx / float(pw)
            groove = ((dx + pw) % 4 == 1) and abs(dx) < pw
            c = m_dk if (groove and nx > 0.1) else (m_sh if groove else (m_hi if nx < -0.45 else (m_lt if nx < 0.05 else (m_mid if nx < 0.55 else m_sh))))
            for y in range(30, h):
                stone.px(px_c + dx, y, c)
        # Ionic scroll capital block at y=22..30
        stone.rect(px_c - pw - 4, 22, px_c + pw + 4, 29, m_mid)
        stone.hline(px_c - pw - 5, px_c + pw + 5, 22, m_hi)
        stone.hline(px_c - pw - 5, px_c + pw + 5, 23, m_lt)
        stone.hline(px_c - pw - 3, px_c + pw + 3, 29, m_dk)
        stone.hline(px_c - pw - 2, px_c + pw + 2, 30, m_sh)
        for side in (-1, 1):
            vx = px_c + side * (pw + 2)
            stone.circle(vx, 26, 3.0, m_lt if side < 0 else m_mid)
            stone.px(vx, 26, m_dk)
            stone.px(vx - side, 25, m_hi)
        # Tiny inlaid gold star rune on pillar capital
        stone.star4(px_c, 26, 1, hx("#fff7bf"), hx("#f5c242"))

        # Hanging moss/ivy tendrils draping beneath the arch
        for mx in (-32, -16, 12, 28, -44, 42):
            if hash2(s, mx, 85) < 0.75:
                yy = int(arch_cy - ry_in * math.sqrt(max(0.02, 1.0 - (mx / rx_in) ** 2)))
                drop = 4 + int(hash2(s, mx, 86) * 10)
                for k in range(drop):
                    stone.px(arch_cx + mx, yy + k, moss_lt if k < 2 else (moss_mid if k < drop - 2 else moss_dk))

    # Outline bridge arches cleanly against starry void
    cv.paste_img(add_outline_wrap_x(stone.to_image(), INK, skip_bottom_row=True, skip_top_row=True))

    # 3) Top cracked ancient ivory-gray marble walking deck (y=0..11) + glowing gold runestone fascia (y=12..21)
    cv.hline(0, w - 1, 0, INK)
    for y in range(1, 12):
        # Perspective slab brightness
        base_c = m_hi if y <= 3 else (m_lt if y <= 8 else m_mid)
        for x in range(w):
            cv.px(x, y, base_c)
    # Two rows of perspective marble flagstones
    cv.hline(0, w - 1, 5, m_sh)
    cv.hline(0, w - 1, 6, m_hi)
    cv.hline(0, w - 1, 11, INK)
    for i in range(24):  # period 20px -> 24 tiles across 480
        tx = i * 20
        # Slight diagonal perspective seam
        cv.line(tx + 1, 1, tx, 4, m_sh)
        cv.line(tx + 2, 1, tx + 1, 4, m_hi)
        tx2 = (tx + 10) % w
        cv.line(tx2, 6, tx2 - 1, 10, m_sh)
        cv.line(tx2 + 1, 6, tx2, 10, m_hi)
        # Subtle tile cracks & weathered speckles
        if hash2(i, 1, 89) < 0.55:
            cx_k = tx + 6 + int(hash2(i, 2, 89) * 8)
            cv.px(cx_k, 3, m_dk)
            cv.px(cx_k + 1, 4, m_sh)
            cv.px(cx_k + 2, 4, m_sh)
        if hash2(i, 3, 89) < 0.5:
            cx_k = tx2 + 4 + int(hash2(i, 4, 89) * 9)
            cv.px(cx_k, 8, m_sh)
            cv.px(cx_k + 1, 9, m_dk)
            cv.px(cx_k + 1, 10, m_sh)

    # Ornate dark-framed fascia inlaid with GLOWING GOLDEN PIXEL RUNESTONES (y=12..21)
    cv.rect(0, 12, w - 1, 20, hx("#544d69"))
    cv.hline(0, w - 1, 12, m_lt)
    cv.hline(0, w - 1, 13, m_mid)
    cv.hline(0, w - 1, 19, hx("#363047"))
    cv.hline(0, w - 1, 20, INK)
    cv.hline(0, w - 1, 21, hx("#2a233b"))
    gold_hi = hx("#fff9c7")
    gold_lt = hx("#ffd452")
    gold_dk = hx("#b87421")
    for rx in range(10, w, 20):
        # Vertical stone block joint between runes
        cv.vline(rx - 10, 12, 19, hx("#363047"))
        kind = (rx // 20) % 3
        if kind == 0:
            # 4-point star rune
            cv.star4(rx, 16, 2, gold_hi, gold_lt)
            cv.px(rx - 3, 16, gold_dk)
            cv.px(rx + 3, 16, gold_dk)
        elif kind == 1:
            # Diamond eye rune
            cv.px(rx, 14, gold_lt)
            cv.hline(rx - 1, rx + 1, 15, gold_lt)
            cv.hline(rx - 2, rx + 2, 16, gold_lt)
            cv.px(rx, 16, gold_hi)
            cv.hline(rx - 1, rx + 1, 17, gold_dk)
            cv.px(rx, 18, gold_dk)
        else:
            # Crescent glyph rune
            cv.px(rx, 14, gold_lt)
            cv.px(rx - 1, 15, gold_hi)
            cv.px(rx - 1, 16, gold_hi)
            cv.px(rx - 1, 17, gold_lt)
            cv.px(rx, 18, gold_dk)
            cv.px(rx + 1, 16, gold_lt)
        # Subtle warm pixel sparkle flanking rune
        if (rx // 20) % 2 == 0:
            cv.px(rx - 5, 16, gold_dk)
            cv.px(rx + 5, 16, gold_dk)

    # Lush mossy overhangs creeping along occasional deck curb edges
    for mx_c in (34, 152, 266, 388):
        for dx in range(-12, 13):
            w_t = 1.0 - abs(dx) / 13.0
            if hash2(mx_c + dx, 1, 87) < w_t + 0.15:
                top_m = 8 - int(w_t * 3 * hash2(mx_c + dx, 2, 87))
                bot_m = 12 + int(w_t * 6 * hash2(mx_c + dx, 3, 87))
                for y in range(top_m, bot_m + 1):
                    mc = moss_hi if y == top_m else (moss_lt if y < 11 else (moss_mid if y < bot_m else moss_dk))
                    cv.px(mx_c + dx, y, mc)
                cv.px(mx_c + dx, bot_m + 1, INK)

    return enforce_binary_alpha(cv.to_image())


# =============================================================================
# 2. CHAPTER 9 — CORAL CITADEL PARALLAX (480x150, 480x130, 480x72)
# =============================================================================

def _draw_pearl_onion_dome(cv: PixelCanvas, cx: int, base_y: int, rx: int, dome_h: int, silhouette: bool = False) -> None:
    """Draw a luminous mother-of-pearl onion dome with delicate blush/aqua iridescence."""
    if silhouette:
        c_sh, c_mid, c_lt = hx("#0a4d5c"), hx("#0e6272"), hx("#147888")
        for dy in range(0, dome_h + 1):
            t = dy / float(max(1, dome_h))  # 0=base, 1=tip
            # Classic graceful onion dome profile
            prof = math.sin(t * math.pi * 0.88 + 0.16) * (1.0 - 0.15 * t)
            if t > 0.72:
                prof *= (1.0 - (t - 0.72) / 0.28) ** 0.55
            hw = int(round(rx * max(0.0, prof)))
            yy = base_y - dy
            for dx in range(-hw, hw + 1):
                cv.px(cx + dx, yy, c_lt if dx < -hw // 3 else (c_mid if dx < hw // 2 else c_sh))
        # Tall finial spire
        cv.vline(cx, base_y - dome_h - max(5, rx // 2), base_y - dome_h, c_mid)
        cv.px(cx, base_y - dome_h - max(3, rx // 3), c_lt)
        return

    p_rim = hx("#2d7380")
    p_aqua = hx("#87cdc9")
    p_pale = hx("#c7ede4")
    p_cream = hx("#f3f1e0")
    p_hi = hx("#fffef4")
    p_blush = hx("#f2d2dc")
    gold = hx("#f2ca68")

    for dy in range(0, dome_h + 1):
        t = dy / float(max(1, dome_h))
        prof = math.sin(t * math.pi * 0.88 + 0.16) * (1.0 - 0.12 * t)
        if t > 0.72:
            prof *= (1.0 - (t - 0.72) / 0.28) ** 0.52
        hw = int(round(rx * max(0.0, prof)))
        yy = base_y - dy
        for dx in range(-hw, hw + 1):
            if hw == 0:
                cv.px(cx, yy, p_hi)
                continue
            nx = dx / float(hw)
            if abs(dx) == hw:
                cv.px(cx + dx, yy, p_rim)
                continue
            # Subtle vertical pearl dome ribs
            rib = abs((nx * 3.0) - round(nx * 3.0)) < 0.08 and dy < dome_h - 3
            if rib:
                c = p_aqua if nx > 0.0 else p_pale
            elif nx < -0.25 and 0.22 < t < 0.78:
                c = p_hi
            elif nx < 0.15:
                c = p_cream
            elif nx < 0.55:
                c = p_blush if (0.18 < t < 0.62 and (dx + dy) % 2 == 0) else p_pale
            else:
                c = p_aqua
            cv.px(cx + dx, yy, c)

    # Golden-pearl finial spire at dome apex
    sp_h = max(6, rx // 2 + 2)
    cv.vline(cx, base_y - dome_h - sp_h, base_y - dome_h, gold)
    cv.px(cx, base_y - dome_h - sp_h, p_hi)
    cv.circle(cx, base_y - dome_h - 2, 1.4, gold)
    cv.hline(cx - rx, cx + rx, base_y, p_rim)
    cv.hline(cx - rx + 1, cx + rx - 1, base_y - 1, gold)


def _draw_pearl_tower(cv: PixelCanvas, cx: int, bot_y: int, w_half: int, shaft_h: int, dome_rx: int, dome_h: int, silhouette: bool = False) -> None:
    top_y = bot_y - shaft_h
    if silhouette:
        c_sh, c_mid, c_lt = hx("#0a4c5b"), hx("#0f6272"), hx("#167c8c")
        cv.rect(cx - w_half, top_y, cx + w_half, bot_y, c_mid)
        cv.vline(cx - w_half, top_y, bot_y, c_lt)
        cv.vline(cx + w_half, top_y, bot_y, c_sh)
        # Tiny arched glowing window slits
        for wy in range(top_y + 6, bot_y - 8, 12):
            cv.vline(cx, wy, wy + 4, hx("#2ca8ad"))
        _draw_pearl_onion_dome(cv, cx, top_y, dome_rx, dome_h, silhouette=True)
        return

    p_rim = hx("#286e7a")
    p_sh = hx("#75bdbb")
    p_mid = hx("#bde6de")
    p_lt = hx("#eef0e2")
    p_hi = hx("#fffdf2")
    win_c = hx("#1c7b88")
    win_hi = hx("#6fe0d4")

    for y in range(top_y, bot_y + 1):
        for dx in range(-w_half, w_half + 1):
            nx = dx / max(1.0, float(w_half))
            if abs(dx) == w_half:
                c = p_rim
            elif nx < -0.45:
                c = p_hi
            elif nx < 0.05:
                c = p_lt
            elif nx < 0.55:
                c = p_mid
            else:
                c = p_sh
            cv.px(cx + dx, y, c)
    # Horizontal decorative cornice bands
    for by in range(top_y, bot_y, 16):
        cv.hline(cx - w_half - 1, cx + w_half + 1, by, p_rim)
        cv.hline(cx - w_half - 1, cx + w_half, by + 1, p_hi)
    # Arched colonnade windows
    n_win = max(1, (w_half * 2) // 6)
    step = (w_half * 2) / float(n_win + 1)
    for row_y in range(top_y + 5, bot_y - 10, 16):
        for wi in range(1, n_win + 1):
            wx = int(round(cx - w_half + wi * step))
            cv.rect(wx - 1, row_y + 1, wx + 1, row_y + 7, win_c)
            cv.px(wx, row_y, win_c)
            cv.px(wx, row_y + 2, win_hi)

    _draw_pearl_onion_dome(cv, cx, top_y, dome_rx, dome_h, silhouette=False)


def gen_ch9_far() -> Image.Image:
    """Ch.9 Coral Citadel far parallax (480x150, seamless mod 480)."""
    w, h = 480, 150
    cv = PixelCanvas(w, h, wrap_x=True)

    # Luminous underwater turquoise depth gradient (smooth Bayer fade at top y=0..26!)
    depth_ramp = [hx("#117a86"), hx("#0f6f7e"), hx("#0d6272"), hx("#0a5262"), hx("#084252")]
    for y in range(h):
        fade_top = clamp01((y - 2.0) / 26.0)
        dt = y / float(h - 1)
        for x in range(w):
            if fade_top >= 1.0 or fade_top > bayer(x, y):
                cv.px(x, y, pick_dither(dt, depth_ramp, x, y))

    # Diagonal 4x4 Bayer-dithered pale-aqua & warm-gold sunbeam shafts!
    # Slope wraps cleanly mod 480: u = (x + y * 0.85) % 480
    beam_specs = [
        (82, 20, 0.72),
        (114, 10, 0.55),
        (266, 26, 0.90),
        (304, 14, 0.68),
        (332, 8, 0.50),
        (428, 16, 0.62),
    ]
    for y in range(2, h - 18):
        fade_y = clamp01((y - 2.0) / 30.0) * clamp01(1.0 - (y - 34.0) / 112.0)
        for x in range(w):
            u = (x + y * 0.85) % w
            best = 0.0
            for bc, bw, bi in beam_specs:
                du = min(abs(u - bc), w - abs(u - bc))
                if du < bw:
                    val = (1.0 - (du / bw) ** 1.4) * bi * fade_y
                    if val > best:
                        best = val
            if best > 0.05 and best > bayer(x, y):
                if best > 0.66 and y < 78:
                    cv.px(x, y, hx("#eef8be"))
                elif best > 0.44:
                    cv.px(x, y, hx("#8ef2da"))
                elif best > 0.24:
                    cv.px(x, y, hx("#43d4c7"))
                else:
                    cv.px(x, y, hx("#24b2b2"))

    # Distant dark-teal silhouette sunken palace spires
    for tx, wh, sh, drx, dh in (
        (232, 9, 44, 10, 18),
        (250, 6, 34, 7, 14),
        (214, 5, 28, 6, 12),
        (438, 10, 50, 11, 20),
        (458, 6, 36, 7, 15),
        (38, 6, 32, 7, 14),
    ):
        _draw_pearl_tower(cv, tx, 134, wh, sh, drx, dh, silhouette=True)

    # Grand MOTHER-OF-PEARL domed sunken castle palace #1 (centered around x=122)
    _draw_pearl_tower(cv, 84, 132, 9, 50, 11, 18)
    _draw_pearl_tower(cv, 160, 132, 8, 46, 10, 16)
    _draw_pearl_tower(cv, 122, 132, 16, 60, 21, 31)
    # Linking pearl curtain wall with arched gallery
    cv.rect(93, 92, 151, 132, hx("#bde6de"))
    cv.hline(93, 151, 92, hx("#fffdf2"))
    for gx in range(98, 148, 8):
        cv.rect(gx - 1, 98, gx + 1, 107, hx("#1c7b88"))
        cv.px(gx, 97, hx("#1c7b88"))

    # Secondary mother-of-pearl sunken citadel #2 (centered around x=356)
    _draw_pearl_tower(cv, 326, 134, 7, 42, 9, 15)
    _draw_pearl_tower(cv, 386, 134, 7, 40, 8, 14)
    _draw_pearl_tower(cv, 356, 134, 13, 52, 16, 25)

    # Re-apply gentle upper sunbeam sheen lightly across palace tops via Bayer dither
    for y in range(18, 92):
        fade_y = clamp01(1.0 - (y - 18.0) / 80.0)
        for x in range(w):
            u = (x + y * 0.85) % w
            du = min(abs(u - 266), w - abs(u - 266))
            if du < 14 and (1.0 - du / 14.0) * 0.25 * fade_y > bayer(x, y):
                cv.px(x, y, hx("#b8fae2"))

    # Distant silhouette fish schools swimming in graceful arcs!
    fish_schools = [
        (56, 36, 1, [(0, 0), (9, -4), (16, 2), (24, -2), (-8, 5), (5, 7), (14, 9)]),
        (194, 42, -1, [(0, 0), (8, -3), (15, 1), (22, -4), (6, 6), (14, 7), (-7, 3), (28, 3)]),
        (398, 50, -1, [(0, 0), (10, -2), (18, 3), (26, -1), (-9, 4), (4, 7), (16, 8)]),
    ]
    f_col = hx("#084757")
    f_hi = hx("#0d5f70")
    for sx, sy, fdir, offsets in fish_schools:
        for ox, oy in offsets:
            fx, fy = sx + ox, sy + oy
            cv.hline(fx - 2, fx + 2, fy, f_col)
            cv.hline(fx - 1, fx + 1, fy - 1, f_hi)
            cv.px(fx - fdir * 3, fy - 1, f_col)
            cv.px(fx - fdir * 3, fy + 1, f_col)

    # Tiny distant rising pearl bubbles in the mid-depths
    for i in range(28):
        bx = int(hash2(i, 1, 909) * w)
        by = 18 + int(hash2(i, 2, 909) * 92)
        if i % 4 == 0:
            cv.px(bx, by - 1, hx("#b4f7e8"))
            cv.px(bx - 1, by, hx("#7ce0d8"))
            cv.px(bx + 1, by, hx("#43b8ba"))
            cv.px(bx, by + 1, hx("#43b8ba"))
        else:
            cv.px(bx, by, hx("#aef5e6"))

    # Distant rolling reef ridge & soft kelp silhouettes at bottom (solid by y=126..149)
    for x in range(w):
        ta = TWO_PI * x / w
        ry1 = int(round(118 - 8 * math.sin(ta * 3 + 0.2) - 5 * math.cos(ta * 6 - 0.9)))
        ry2 = int(round(128 - 6 * math.cos(ta * 4 + 1.0) - 4 * math.sin(ta * 8)))
        for y in range(ry1, h):
            if y < ry2:
                cv.px(x, y, hx("#117280") if y == ry1 else hx("#0c5b69"))
            else:
                cv.px(x, y, hx("#0a505e") if y < ry2 + 4 else hx("#073c4a"))
    # Distant wispy kelp spires behind mid layer
    for kx in range(14, w, 26):
        kh = 14 + int(hash2(kx, 3, 910) * 18)
        for k in range(kh):
            sx = kx + int(round(math.sin(k * 0.28 + kx) * 2.0))
            cv.px(sx, 126 - k, hx("#0d6470"))
            if k % 3 == 0:
                cv.px(sx + 1, 126 - k, hx("#137c85"))

    return enforce_binary_alpha(cv.to_image())


def _draw_brain_coral_arch(
    cv: PixelCanvas,
    cx: int,
    base_y: int,
    rx: float,
    ry: float,
    thick: float,
    palette: Tuple[RGBA, RGBA, RGBA, RGBA, RGBA],
    seed: float,
) -> None:
    """
    Draw a giant curved brain-coral arch textured with squiggly labyrinthine ridges!
    palette = (groove_dk, sh, mid, lt, hi)
    """
    c_gr, c_sh, c_mid, c_lt, c_hi = palette
    y0 = max(4, int(math.floor(base_y - ry - thick - 2)))
    y1 = min(cv.h - 1, base_y + 4)
    x0 = int(math.floor(cx - rx - thick - 2))
    x1 = int(math.ceil(cx + rx + thick + 2))
    r_avg = 0.5 * (rx + ry)

    for y in range(y0, y1 + 1):
        dy = y - base_y
        if dy > 2:
            continue
        for x in range(x0, x1 + 1):
            dx = x - cx
            # Normalized elliptical radius
            en = math.hypot(dx / rx, dy / ry)
            if en < 0.05:
                continue
            dist_mid = (en - 1.0) * r_avg
            half_t = thick * 0.5
            # Slight bumpy organic outer coral edge
            ang = math.atan2(dy, dx)
            bump = 1.1 * math.sin(ang * 19.0 + seed) + 0.6 * math.cos(ang * 31.0 - seed * 1.4)
            if abs(dist_mid) > half_t + bump:
                continue

            # Meandering brain-coral labyrinthine ridge field!
            u = ang * r_avg
            v = dist_mid
            wx = u + 2.7 * math.sin(u * 0.24 + v * 0.34 + seed) + 1.5 * math.cos(v * 0.48 - u * 0.18)
            wy = v + 2.5 * math.cos(u * 0.22 - v * 0.29 + seed * 1.6) + 1.3 * math.sin(u * 0.41 + v * 0.25)
            f = math.sin(wx * 0.72) * math.cos(wy * 0.52) + 0.58 * math.sin((wx - wy) * 0.55 + seed)

            # Sample slightly shifted up-left for beveled ridge highlight
            u2 = u - 0.9
            v2 = v - 0.9
            wx2 = u2 + 2.7 * math.sin(u2 * 0.24 + v2 * 0.34 + seed) + 1.5 * math.cos(v2 * 0.48 - u2 * 0.18)
            wy2 = v2 + 2.5 * math.cos(u2 * 0.22 - v2 * 0.29 + seed * 1.6) + 1.3 * math.sin(u2 * 0.41 + v2 * 0.25)
            f2 = math.sin(wx2 * 0.72) * math.cos(wy2 * 0.52) + 0.58 * math.sin((wx2 - wy2) * 0.55 + seed)

            # Macro lighting around tubular cross-section & arch upper side
            tube_lit = clamp01(0.55 + 0.45 * (dist_mid / half_t) * (-math.sin(ang)))
            sun_lit = clamp01(0.55 - 0.30 * math.cos(ang) - 0.35 * (dy / ry))
            macro = 0.52 * tube_lit + 0.48 * sun_lit

            if abs(f) < 0.21:
                col = c_gr
            elif dist_mid < -half_t + 1.6:
                col = c_gr
            elif abs(f2) < 0.21 and macro > 0.40:
                col = c_hi if macro > 0.65 else c_lt
            else:
                if macro > 0.74:
                    col = c_hi
                elif macro > 0.54:
                    col = c_lt
                elif macro > 0.34:
                    col = c_mid
                else:
                    col = c_sh
            cv.px(x, y, col)


def _draw_kelp_stalk(cv: PixelCanvas, bx: int, by: int, height: int, phase: float) -> None:
    k_dk = hx("#0c4544")
    k_mid = hx("#18786a")
    k_lt = hx("#2fb58c")
    k_hi = hx("#6ee0a8")
    for t in range(height):
        y = by - t
        if y < 6:
            break
        sway = math.sin(t * 0.14 + phase) * (2.5 + t * 0.05)
        sx = int(round(bx + sway))
        cv.px(sx, y, k_dk if t < height // 3 else k_mid)
        cv.px(sx - 1, y, k_mid if t % 2 == 0 else k_lt)
        # Alternating wavy ribbon leaves
        if t > 5 and t % 6 == 0:
            side = 1 if ((t // 6) % 2 == 0) else -1
            llen = 4 + int((1.0 - t / float(height)) * 5)
            for l in range(1, llen + 1):
                lx = sx + side * l
                ly = y - l // 2 + int(round(math.sin(l * 0.7 + phase)))
                cv.px(lx, ly, k_hi if l == llen else (k_lt if l > 1 else k_mid))
                if l < llen:
                    cv.px(lx, ly + 1, k_mid if l > 2 else k_dk)


def _draw_sea_fan(cv: PixelCanvas, bx: int, by: int, size: int, dark: RGBA, mid: RGBA, lt: RGBA, seed: int) -> None:
    """Branching violet or coral sea fan."""
    branches: List[Tuple[float, float, float, float]] = [(bx, by, -math.pi * 0.5, float(size))]
    for _depth in range(3):
        nxt: List[Tuple[float, float, float, float]] = []
        for x0, y0, ang, ln in branches:
            x1 = x0 + math.cos(ang) * ln
            y1 = y0 + math.sin(ang) * ln
            col = dark if _depth == 0 else (mid if _depth == 1 else lt)
            cv.line(x0, y0, x1, y1, col, thick=2 if _depth == 0 else 1)
            spread = 0.52 + 0.14 * hash2(int(x1), seed, _depth)
            nxt.append((x1, y1, ang - spread, ln * 0.68))
            nxt.append((x1, y1, ang + spread, ln * 0.68))
            if _depth == 0:
                nxt.append((x1, y1, ang + 0.08 * (seed % 3 - 1), ln * 0.78))
        branches = nxt


def gen_ch9_mid() -> Image.Image:
    """Ch.9 Coral Citadel mid parallax (480x130, seamless mod 480)."""
    w, h = 480, 130
    cv = PixelCanvas(w, h, wrap_x=True)

    pink_coral = (hx("#8c2d4a"), hx("#bd4b6b"), hx("#e3728a"), hx("#f7a1b0"), hx("#ffd1d9"))
    amber_coral = (hx("#87481c"), hx("#b86b28"), hx("#de943c"), hx("#f5bf5b"), hx("#ffe494"))

    # Giant curved pink & golden-amber brain-coral arches (layered back-to-front!)
    _draw_brain_coral_arch(cv, 214, 118, 46, 48, 15.0, amber_coral, seed=2.4)
    _draw_brain_coral_arch(cv, 444, 120, 42, 42, 13.5, amber_coral, seed=5.1)
    _draw_brain_coral_arch(cv, 102, 118, 56, 62, 17.5, pink_coral, seed=0.8)
    _draw_brain_coral_arch(cv, 344, 119, 52, 56, 16.5, pink_coral, seed=3.7)

    # Swaying emerald kelp clusters
    for kx, kh, ph in (
        (18, 86, 0.3), (26, 70, 1.5),
        (164, 62, 2.2), (173, 48, 0.8),
        (280, 78, 1.1), (289, 58, 2.9),
        (398, 72, 0.5), (407, 54, 1.9),
    ):
        _draw_kelp_stalk(cv, kx, 122, kh, ph)

    # Branching violet & coral-red sea fans along the reef base
    _draw_sea_fan(cv, 62, 116, 11, hx("#4e2a7d"), hx("#8451bd"), hx("#c296f5"), 1)
    _draw_sea_fan(cv, 146, 116, 10, hx("#9c2d3a"), hx("#db5a62"), hx("#ff9e96"), 2)
    _draw_sea_fan(cv, 248, 116, 12, hx("#4e2a7d"), hx("#8451bd"), hx("#c296f5"), 3)
    _draw_sea_fan(cv, 316, 116, 10, hx("#9c2d3a"), hx("#db5a62"), hx("#ff9e96"), 4)
    _draw_sea_fan(cv, 428, 117, 11, hx("#4e2a7d"), hx("#8451bd"), hx("#c296f5"), 5)

    # Cute tube-sponge clusters (amber, teal, violet)
    for sx, sy, c_dk, c_mid, c_lt in (
        (42, 116, hx("#9c4e24"), hx("#db7e42"), hx("#ffc082")),
        (190, 116, hx("#4a2575"), hx("#824ec2"), hx("#c99eff")),
        (372, 116, hx("#9c4e24"), hx("#db7e42"), hx("#ffc082")),
        (468, 116, hx("#4a2575"), hx("#824ec2"), hx("#c99eff")),
    ):
        for ox, th in ((-5, 9), (0, 13), (5, 8)):
            cv.rect(sx + ox - 2, sy - th, sx + ox + 2, sy, c_mid)
            cv.vline(sx + ox - 2, sy - th, sy, c_lt)
            cv.vline(sx + ox + 2, sy - th, sy, c_dk)
            cv.hline(sx + ox - 1, sx + ox + 1, sy - th, c_dk)

    # Lush sculpted teal-emerald foreground reef ledge (solid y=115..129)
    for x in range(w):
        ta = TWO_PI * x / w
        top_r = int(round(111 - 4 * math.sin(ta * 5 + 0.6) - 2.5 * math.cos(ta * 11)))
        for y in range(top_r, h):
            if y == top_r:
                cv.px(x, y, hx("#5ed19f"))
            elif y < top_r + 3:
                cv.px(x, y, hx("#279480"))
            elif y < top_r + 8:
                cv.px(x, y, hx("#15696c") if (x + y) % 3 != 0 else hx("#1e7e7a"))
            else:
                cv.px(x, y, hx("#0d4c59"))
        # Occasional bright coral polyps along reef bed
        if hash2(x, 1, 93) < 0.06:
            cv.px(x, top_r + 2, hx("#ffa8b8") if x % 2 == 0 else hx("#ffe082"))

    outlined = add_outline_wrap_x(cv.to_image(), INK, skip_bottom_row=True, skip_top_row=True)
    out_cv = PixelCanvas(w, h, wrap_x=True)
    out_cv.paste_img(outlined)

    # Rising pixel bubble columns (hollow crisp aqua/white rings, strict binary alpha!)
    for col_x, seed in ((54, 1), (154, 2), (264, 3), (388, 4)):
        for bi in range(6):
            by = 14 + bi * 15 + int(hash2(bi, seed, 95) * 6)
            bx = col_x + int(round(math.sin(bi * 1.3 + seed) * 5.0))
            br = 3 if (bi + seed) % 3 == 0 else 2
            for dy in range(-br, br + 1):
                for dx in range(-br, br + 1):
                    d = math.hypot(dx, dy)
                    if br - 0.8 <= d <= br + 0.35:
                        c = hx("#ffffff") if (dx <= 0 and dy <= 0) else hx("#8af5e6")
                        out_cv.px(bx + dx, by + dy, c)
            if br >= 3:
                out_cv.px(bx - 1, by - 1, hx("#ffffff"))

    return enforce_binary_alpha(out_cv.to_image())


def _draw_scallop_shell(cv: PixelCanvas, cx: int, cy: int, base: RGBA, hi: RGBA, dk: RGBA) -> None:
    """Adorable tiny ribbed scallop shell embedded in Ch.9 pearl promenade."""
    cv.hline(cx - 3, cx + 3, cy, base)
    cv.hline(cx - 2, cx + 2, cy - 1, hi)
    cv.hline(cx - 2, cx + 2, cy + 1, base)
    cv.hline(cx - 1, cx + 1, cy + 2, dk)
    # Fan ribs
    cv.px(cx - 2, cy, dk)
    cv.px(cx, cy, dk)
    cv.px(cx + 2, cy, dk)
    cv.px(cx - 1, cy - 1, hx("#ffffff"))


def gen_ch9_road() -> Image.Image:
    """Ch.9 Coral Citadel road parallax (480x72, seamless mod 480, 100% opaque)."""
    w, h = 480, 72
    cv = PixelCanvas(w, h, wrap_x=True)

    # 1) Deep luminous aqua grotto water behind reef-masonry arches
    water_ramp = [hx("#0d7a87"), hx("#0b6270"), hx("#094d5e"), hx("#063848"), hx("#042636")]
    for y in range(20, h):
        wt = (y - 20) / float(h - 21)
        for x in range(w):
            ta = TWO_PI * x / w
            caustic = 0.5 + 0.5 * math.sin(ta * 6 + y * 0.25 + math.cos(ta * 3 - y * 0.14) * 1.4)
            col = pick_dither(clamp01(wt * 0.85), water_ramp, x, y)
            if caustic > 0.84 and (y % 4 in (0, 1)):
                col = hx("#58e0cf") if wt < 0.45 else hx("#24a8ad")
            elif caustic > 0.72 and bayer(x, y) < 0.35:
                col = hx("#23a3ab") if wt < 0.55 else hx("#137887")
            cv.px(x, y, col)
    # Gentle floating grotto glow bubbles
    for i in range(26):
        bx = int(hash2(i, 2, 960) * w)
        by = 30 + int(hash2(i, 3, 960) * 38)
        cv.px(bx, by, hx("#9cf7ea"))
        if i % 4 == 0:
            cv.px(bx + 1, by + 1, hx("#36bfb8"))

    # 2) Sculpted reef-masonry arches (period 120px -> 4 arches across 480)
    st_dk = hx("#39636b")
    st_sh = hx("#639499")
    st_mid = hx("#9ec9c4")
    st_lt = hx("#d4ebe4")
    st_hi = hx("#f3f2e4")

    reef = PixelCanvas(w, h, wrap_x=True)
    span = 120
    for s in range(4):
        acx = s * span + span // 2
        acy = 70
        rx_in, ry_in = 46, 39
        rx_out, ry_out = 54, 47
        for y in range(22, h):
            for x in range(s * span, (s + 1) * span):
                dx = x - acx
                dy = y - acy
                din = math.hypot(dx / rx_in, dy / ry_in)
                if din < 1.0:
                    continue
                dout = math.hypot(dx / rx_out, dy / ry_out)
                if dout <= 1.0:
                    ang = math.atan2(dy, dx)
                    seg = int((ang + math.pi) / (math.pi / 12.0))
                    seam = abs(((ang + math.pi) / (math.pi / 12.0)) % 1.0) < 0.08
                    if seam or din < 1.05:
                        reef.px(x, y, st_dk)
                    elif dout > 0.94:
                        reef.px(x, y, st_hi if dx < 0 else st_lt)
                    else:
                        reef.px(x, y, st_lt if seg % 2 == 0 else st_mid)
                else:
                    row = (y - 22) // 7
                    off = (row % 2) * 7
                    if (y - 22) % 7 == 0 or (x + off) % 14 == 0:
                        reef.px(x, y, st_dk)
                    elif (y - 22) % 7 == 1:
                        reef.px(x, y, st_lt)
                    else:
                        reef.px(x, y, st_mid if hash2(x // 7, row, 97) > 0.4 else st_sh)

        # Pier coral-crust accent & carved giant pearl medallion at x = s * span
        pc = s * span
        reef.rect(pc - 10, 24, pc + 10, h - 1, st_mid)
        reef.vline(pc - 10, 24, h - 1, st_dk)
        reef.vline(pc + 10, 24, h - 1, st_dk)
        reef.vline(pc - 9, 24, h - 1, st_hi)
        reef.vline(pc - 8, 24, h - 1, st_lt)
        reef.vline(pc + 9, 24, h - 1, st_sh)
        for ry in range(30, h, 8):
            reef.hline(pc - 10, pc + 10, ry, st_dk)
        # Luminous inlaid mother-of-pearl orb on pier!
        reef.shaded_ellipse(pc, 40, 5, 5, hx("#63a8ad"), hx("#b8e8e0"), hx("#f6f4e4"), hx("#ffffff"))
        # Mini pink & amber coral tufts growing out of pier water-line
        reef.circle(pc - 8, 56, 3.2, hx("#eb7a90"))
        reef.circle(pc - 9, 55, 1.5, hx("#ffc2cc"))
        reef.circle(pc + 8, 52, 3.0, hx("#f0ad4a"))
        reef.circle(pc + 7, 51, 1.4, hx("#ffe494"))

        # Hanging emerald kelp ribbons from arch soffit
        for mx in (-30, -10, 14, 34):
            yy = int(acy - ry_in * math.sqrt(max(0.02, 1.0 - (mx / rx_in) ** 2)))
            drop = 4 + int(hash2(s, mx, 98) * 9)
            for k in range(drop):
                reef.px(acx + mx, yy + k, hx("#4cc998") if k < 2 else hx("#176e66"))

    cv.paste_img(add_outline_wrap_x(reef.to_image(), INK, skip_bottom_row=True, skip_top_row=True))

    # 3) Bright mosaic pearl-and-seashell stone promenade walking deck (y=0..12)
    cv.hline(0, w - 1, 0, INK)
    mosaic_cols = [hx("#f7f4e8"), hx("#dff2ec"), hx("#f0e2c9"), hx("#f5dee4"), hx("#c8e8e0")]
    mortar = hx("#639499")
    # Deterministic seamless Voronoi-like mosaic cobblestones (period 60px -> 8 repeats across 480!)
    tile_p = 60
    seeds: List[Tuple[float, float, RGBA]] = []
    for si in range(18):
        sx = hash2(si, 1, 991) * tile_p
        sy = 1.2 + hash2(si, 2, 991) * 9.8
        sc = mosaic_cols[si % len(mosaic_cols)]
        seeds.append((sx, sy, sc))
    for y in range(1, 12):
        for x in range(w):
            lx = x % tile_p
            best1, best2 = 1e9, 1e9
            best_c = mosaic_cols[0]
            for sx, sy, sc in seeds:
                dx = min(abs(lx - sx), tile_p - abs(lx - sx))
                dy = (y - sy) * 1.65  # foreshortened perspective flat cobbles!
                d = math.hypot(dx, dy)
                if d < best1:
                    best2 = best1
                    best1 = d
                    best_c = sc
                elif d < best2:
                    best2 = d
            if best2 - best1 < 0.72:
                cv.px(x, y, mortar)
            elif y <= 2:
                cv.px(x, y, hx("#fffef7"))
            else:
                cv.px(x, y, best_c)
    cv.hline(0, w - 1, 12, INK)

    # Scattered cute pink & golden-amber ribbed scallop shells on the promenade!
    for i, sx in enumerate(range(18, w, 40)):
        sy = 5 if i % 2 == 0 else 7
        if i % 2 == 0:
            _draw_scallop_shell(cv, sx, sy, hx("#f28da0"), hx("#ffc7d1"), hx("#a6425d"))
        else:
            _draw_scallop_shell(cv, sx, sy, hx("#f2ba54"), hx("#ffe496"), hx("#a36222"))

    # Carved pearl-bead curb fascia (y=13..22)
    cv.rect(0, 13, w - 1, 21, st_mid)
    cv.hline(0, w - 1, 13, st_hi)
    cv.hline(0, w - 1, 14, st_lt)
    cv.hline(0, w - 1, 20, st_sh)
    cv.hline(0, w - 1, 21, INK)
    for bx in range(0, w, 12):
        cv.vline(bx, 13, 20, st_dk)
        # Pearl cabochon boss or tiny pink shell relief
        if (bx // 12) % 2 == 0:
            cv.rect(bx + 4, 16, bx + 7, 18, hx("#f7f4e8"))
            cv.px(bx + 5, 16, hx("#ffffff"))
            cv.px(bx + 7, 18, st_sh)
        else:
            cv.hline(bx + 4, bx + 8, 17, hx("#f09aa9"))
            cv.hline(bx + 5, bx + 7, 16, hx("#ffd1d9"))
            cv.px(bx + 6, 18, hx("#a84b62"))

    return enforce_binary_alpha(cv.to_image())


# =============================================================================
# 3. CHAPTER 10 — SKY PALACE PARALLAX (480x150, 480x130, 480x72)
# =============================================================================

def _draw_windmill_airship(cv: PixelCanvas, cx: int, cy: int, facing: int = 1, scale: float = 1.0) -> None:
    """Adorable wooden windmill airship cruising across the golden Sky Palace sky!"""
    s = scale
    rim = hx("#472a28")
    wd_dk = hx("#633b27")
    wd_mid = hx("#945e3d")
    wd_lt = hx("#c48658")
    sail_sh = hx("#cfa87e")
    sail_mid = hx("#f0d7ae")
    sail_hi = hx("#fff6de")
    blade_c = hx("#d9a973")

    ship = PixelCanvas(64, 48)
    ox, oy = 32, 26

    # Balloon/arched ribbed canopy sail sitting over deck
    for dy in range(-14, 1):
        t = (dy + 14) / 14.0
        hw = int(round((11 * math.sin(t * math.pi * 0.78 + 0.32)) * s))
        yy = oy - int(round(4 * s)) + dy
        for dx in range(-hw, hw + 1):
            xx = ox - facing * int(round(3 * s)) + dx
            rib = (dx % max(2, int(round(4 * s))) == 0)
            if rib:
                c = sail_sh
            elif dy < -8:
                c = sail_hi
            elif dy < -3:
                c = sail_mid
            else:
                c = sail_sh
            ship.px(xx, yy, c)

    # Rigging strings connecting sail to boat hull
    ship.line(ox - facing * 10 * s, oy - 4 * s, ox - facing * 9 * s, oy + 2 * s, wd_dk)
    ship.line(ox - facing * 2 * s, oy - 4 * s, ox - facing * 2 * s, oy + 2 * s, wd_dk)
    ship.line(ox + facing * 5 * s, oy - 4 * s, ox + facing * 5 * s, oy + 2 * s, wd_dk)

    # Cozy windmill cabin tower on front/bow end
    tx = ox + facing * int(round(6 * s))
    ship.rect(tx - int(round(4 * s)), oy - int(round(8 * s)), tx + int(round(3 * s)), oy + int(round(2 * s)), wd_mid)
    ship.vline(tx - int(round(4 * s)), oy - int(round(8 * s)), oy + int(round(2 * s)), wd_lt)
    ship.vline(tx + int(round(3 * s)), oy - int(round(8 * s)), oy + int(round(2 * s)), wd_dk)
    ship.hline(tx - int(round(5 * s)), tx + int(round(4 * s)), oy - int(round(9 * s)), wd_dk)

    # Chunky curved wooden boat gondola hull
    hull_pts = [
        (ox - facing * 14 * s, oy + 1 * s),
        (ox + facing * 14 * s, oy + 1 * s),
        (ox + facing * 11 * s, oy + 7 * s),
        (ox - facing * 10 * s, oy + 7 * s),
    ]
    ship.poly(hull_pts, wd_mid)
    ship.hline(ox - facing * 13 * s, ox + facing * 13 * s, oy + 1 * s, wd_lt)
    ship.hline(ox - facing * 12 * s, ox + facing * 12 * s, oy + 2 * s, wd_lt)
    ship.hline(ox - facing * 10 * s, ox + facing * 10 * s, oy + 6 * s, wd_dk)
    ship.hline(ox - facing * 9 * s, ox + facing * 9 * s, oy + 7 * s, wd_dk)
    # Tiny bowsprit & aft wooden rudder tail
    ship.line(ox + facing * 14 * s, oy + 2 * s, ox + facing * 18 * s, oy + 0 * s, wd_lt)
    ship.rect(ox - facing * 13 * s, oy + 5 * s, ox - facing * 11 * s, oy + 9 * s, wd_dk)
    # Cute glowing golden porthole windows!
    for po in (-5, 0, 5):
        ship.px(ox + int(round(po * s)), oy + int(round(4 * s)), hx("#ffe894"))
    # Tiny crimson pennant flag fluttering off mast
    ship.vline(ox - facing * 3 * s, oy - 19 * s, oy - 14 * s, wd_dk)
    ship.hline(ox - facing * 3 * s, ox - facing * 8 * s, oy - 19 * s, hx("#e85b55"))
    ship.hline(ox - facing * 4 * s, ox - facing * 7 * s, oy - 18 * s, hx("#f5c242"))

    # Crossed 4-blade wooden WINDMILL propeller mounted on the bow tower!
    hx_w = tx + facing * int(round(1 * s))
    hy_w = oy - int(round(5 * s))
    bl = 11.0 * s
    for base_ang in (0.72, 0.72 + math.pi * 0.5, 0.72 + math.pi, 0.72 + math.pi * 1.5):
        bx1 = hx_w + math.cos(base_ang) * bl
        by1 = hy_w + math.sin(base_ang) * bl
        px_n = -math.sin(base_ang) * (2.6 * s)
        py_n = math.cos(base_ang) * (2.6 * s)
        ship.poly(
            [
                (hx_w + math.cos(base_ang) * 2.0 * s, hy_w + math.sin(base_ang) * 2.0 * s),
                (bx1, by1),
                (bx1 + px_n, by1 + py_n),
                (hx_w + math.cos(base_ang) * 3.0 * s + px_n * 0.7, hy_w + math.sin(base_ang) * 3.0 * s + py_n * 0.7),
            ],
            sail_mid,
        )
        ship.line(hx_w, hy_w, bx1, by1, wd_dk)
        ship.line(hx_w + math.cos(base_ang) * 3 * s + px_n * 0.6, hy_w + math.sin(base_ang) * 3 * s + py_n * 0.6, bx1 + px_n, by1 + py_n, blade_c)
    ship.circle(hx_w, hy_w, 1.5, hx("#f5c242"))

    outlined = add_outline(ship.to_image(), rim)
    cv.paste_img(outlined, cx - ox, cy - oy)


def _draw_cloud_aqueduct(cv: PixelCanvas, x0: int, x1: int, top_y: int, bot_y: int, arch_step: int = 20) -> None:
    """Distant floating warm ivory-rose stone aqueduct span peeking through the cloud sea."""
    aq_rim = hx("#8c6b64")
    aq_sh = hx("#b08c82")
    aq_mid = hx("#cfa998")
    aq_lt = hx("#ecd1b8")
    aq_hi = hx("#fff0d4")

    for x in range(x0, x1 + 1):
        cv.px(x, top_y - 1, aq_rim)
        cv.px(x, top_y, aq_hi)
        cv.px(x, top_y + 1, aq_lt)
        cv.px(x, top_y + 2, aq_mid)
        cv.px(x, top_y + 3, aq_sh)
        cv.px(x, top_y + 4, aq_mid)
        if x % 8 == 0:
            cv.px(x, top_y + 2, aq_rim)

    span_w = x1 - x0
    n_arch = max(2, span_w // arch_step)
    for i in range(n_arch + 1):
        px_c = x0 + i * arch_step
        if px_c > x1:
            break
        # Slender floating stone pier
        for y in range(top_y + 5, bot_y + 1):
            cv.px(px_c - 3, y, aq_rim)
            cv.px(px_c - 2, y, aq_lt)
            cv.px(px_c - 1, y, aq_mid)
            cv.px(px_c, y, aq_mid)
            cv.px(px_c + 1, y, aq_sh)
            cv.px(px_c + 2, y, aq_rim)
        # Arch curve connecting to next pier
        if i < n_arch and px_c + arch_step <= x1 + 2:
            acx = px_c + arch_step * 0.5
            acy = top_y + 13
            ar = arch_step * 0.5 - 2.5
            for y in range(top_y + 5, acy + 1):
                for x in range(px_c + 2, px_c + arch_step - 2):
                    if math.hypot(x - acx, y - acy) >= ar:
                        is_edge = math.hypot(x - acx, y - acy) < ar + 1.2
                        cv.px(x, y, aq_rim if is_edge else (aq_lt if x < acx else aq_sh))


def _draw_cloud_band(
    cv: PixelCanvas,
    base_y: int,
    puffs: Sequence[Tuple[int, int, int, int]],
    c_hi: RGBA,
    c_lt: RGBA,
    c_mid: RGBA,
    c_sh: RGBA,
    c_dk: RGBA,
    fill_to_bottom: bool = False,
) -> None:
    """Layered rounded golden cumulus cloud puffs with soft sunlit tops & coral-apricot undersides."""
    w, h = cv.w, cv.h
    mask = np.zeros((h, w), dtype=bool)
    top_map = np.full(w, h, dtype=np.int32)
    for cx, cy, rx, ry in puffs:
        y0 = max(4, cy - ry)
        y1 = min(h - 1, cy + ry)
        for y in range(y0, y1 + 1):
            ny = (y - cy) / float(max(1, ry))
            if ny * ny > 1.0:
                continue
            hw = int(math.floor(rx * math.sqrt(max(0.0, 1.0 - ny * ny))))
            for dx in range(-hw, hw + 1):
                wx = (cx + dx) % w
                mask[y, wx] = True
                if y < top_map[wx]:
                    top_map[wx] = y
    if fill_to_bottom:
        for x in range(w):
            ty = min(base_y, int(top_map[x]))
            if ty < h:
                mask[ty:, x] = True
                top_map[x] = ty

    for y in range(4, h):
        for x in range(w):
            if not mask[y, x]:
                continue
            dy_top = y - int(top_map[x])
            # Internal rounded puff highlight modulation
            puff_lit = 0.0
            for cx, cy, rx, ry in puffs:
                dx = min(abs(x - cx), w - abs(x - cx))
                if dx <= rx and abs(y - cy) <= ry:
                    d = math.hypot(dx / max(1, rx), (y - cy) / max(1, ry))
                    if d < 1.0:
                        val = clamp01(1.0 - d) * clamp01(0.65 - 0.55 * (y - cy) / max(1, ry))
                        if val > puff_lit:
                            puff_lit = val
            if dy_top <= 2 or puff_lit > 0.68:
                col = c_hi
            elif dy_top <= 6 or puff_lit > 0.44:
                col = c_lt
            elif dy_top <= 14 or puff_lit > 0.24:
                col = c_mid
            elif dy_top <= 24:
                col = c_sh
            else:
                col = pick_dither(clamp01((dy_top - 24) / 16.0), [c_sh, c_dk], x, y)
            cv.px(x, y, col)


def gen_ch10_far() -> Image.Image:
    """Ch.10 Sky Palace far parallax (480x150, seamless mod 480)."""
    w, h = 480, 150
    cv = PixelCanvas(w, h, wrap_x=True)

    # Radiant rising golden sun + radial 4x4 Bayer-dithered warm sunbeam rays (centered at x=240!)
    sun_x, sun_y = 240.0, 90.0
    for y in range(2, h):
        fade_top = clamp01((y - 2.0) / 30.0)
        for x in range(w):
            dx = x - sun_x
            if dx > w * 0.5:
                dx -= w
            elif dx < -w * 0.5:
                dx += w
            dy = y - sun_y
            d = math.hypot(dx, dy)
            ang = math.atan2(dy, dx)
            # Crisp glowing cream-gold sun disc
            if d <= 30.0:
                cv.px(x, y, hx("#fffbe3") if d < 24.0 else hx("#fff1b8"))
                continue
            # Rotating radial warm sunbeam rays fading cleanly via Bayer dithering
            ray = 0.5 + 0.5 * math.cos(ang * 16.0)
            radial = clamp01(1.0 - (d - 30.0) / 145.0)
            glow = radial * (0.45 + 0.55 * (ray ** 1.8)) * fade_top
            if d < 48.0:
                halo = clamp01(1.0 - (d - 30.0) / 18.0) * fade_top
                if halo * 0.92 > bayer(x, y):
                    cv.px(x, y, hx("#ffe8a3") if halo > 0.45 else hx("#fcd084"))
                    continue
            if glow > 0.08 and glow > bayer(x, y):
                if glow > 0.58:
                    cv.px(x, y, hx("#ffe6a0"))
                elif glow > 0.34:
                    cv.px(x, y, hx("#fbc67d"))
                else:
                    cv.px(x, y, hx("#f29d6d"))

    # Upper wispy sunlit cream clouds framing the grand sky
    upper_puffs = [
        (36, 46, 26, 12), (62, 54, 22, 10), (14, 58, 22, 10),
        (164, 52, 24, 10), (142, 60, 20, 9),
        (318, 52, 24, 10), (344, 60, 20, 9),
        (444, 48, 28, 12), (468, 56, 22, 10),
    ]
    _draw_cloud_band(
        cv, h, upper_puffs,
        hx("#fffbe6"), hx("#ffedc0"), hx("#f9c98c"), hx("#ed9e76"), hx("#d97c66"),
        fill_to_bottom=False,
    )

    # Distant background warm billowing cloud banks behind aqueducts
    back_puffs = [
        (0, 82, 34, 18), (48, 76, 30, 18), (94, 84, 34, 18), (142, 80, 28, 16),
        (192, 92, 34, 16), (240, 98, 36, 15), (288, 90, 32, 16),
        (338, 80, 30, 16), (388, 76, 34, 18), (436, 82, 32, 18),
    ]
    _draw_cloud_band(
        cv, 94, back_puffs,
        hx("#fff9df"), hx("#fde4a6"), hx("#f7bc7e"), hx("#e88f68"), hx("#cf6f5b"),
        fill_to_bottom=True,
    )

    # Floating distant ivory stone aqueduct spans! (Peeking out cleanly on left & right of sun)
    _draw_cloud_aqueduct(cv, 16, 136, 77, 108, arch_step=20)
    _draw_cloud_aqueduct(cv, 344, 464, 78, 109, arch_step=20)

    # 2 ADORABLE WOODEN WINDMILL AIRSHIPS cruising gently in the golden sky!
    # Centered cleanly inside the open cathedral arch spans (screen y~114, 100% below arch gold rim!)
    _draw_windmill_airship(cv, 82, 58, facing=1, scale=0.95)
    _draw_windmill_airship(cv, 398, 57, facing=-1, scale=1.02)

    # Mid & foreground radiant golden-apricot-coral cloud sea!
    # Slightly richer warm apricot-coral near y=112..149 so golden-cream Ch.10 sprites POP cleanly!
    mid_puffs = [
        (22, 104, 30, 16), (68, 98, 28, 15), (118, 104, 32, 16),
        (168, 100, 28, 15), (216, 106, 30, 15), (264, 105, 30, 15),
        (312, 100, 28, 15), (362, 104, 32, 16), (412, 98, 28, 15), (458, 104, 30, 16),
    ]
    _draw_cloud_band(
        cv, 114, mid_puffs,
        hx("#fff7d4"), hx("#fbd896"), hx("#f2a86f"), hx("#df7d5c"), hx("#bf5c4e"),
        fill_to_bottom=True,
    )

    near_puffs = [
        (0, 124, 34, 14), (56, 120, 32, 14), (110, 125, 34, 14),
        (164, 122, 32, 14), (220, 126, 36, 14), (278, 122, 34, 14),
        (334, 125, 34, 14), (390, 120, 32, 14), (442, 124, 34, 14),
    ]
    _draw_cloud_band(
        cv, 132, near_puffs,
        hx("#fde2a4"), hx("#f5b476"), hx("#e88c64"), hx("#cf6a55"), hx("#b04f47"),
        fill_to_bottom=True,
    )

    return enforce_binary_alpha(cv.to_image())


def _draw_halo_bell(cv: PixelCanvas, cx: int, cy: int) -> None:
    """Cute floating tiny golden halo bell with dainty shimmer."""
    g_hi = hx("#fff9c7")
    g_lt = hx("#ffdc66")
    g_mid = hx("#e6a22e")
    g_dk = hx("#8f5316")
    # Tiny floating golden halo above bell
    cv.hline(cx - 2, cx + 2, cy - 6, g_hi)
    cv.px(cx - 3, cy - 5, g_lt)
    cv.px(cx + 3, cy - 5, g_lt)
    cv.hline(cx - 2, cx + 2, cy - 5, g_mid)
    # Round jingle bell body
    cv.shaded_ellipse(cx, cy, 3.0, 3.0, g_dk, g_mid, g_lt, g_hi)
    # Iconic jingle-bell slit cross
    cv.hline(cx - 1, cx + 1, cy + 1, g_dk)
    cv.px(cx, cy + 2, g_dk)
    cv.px(cx, cy - 3, g_hi)


def gen_ch10_mid() -> Image.Image:
    """Ch.10 Sky Palace mid parallax (480x130, seamless mod 480)."""
    w, h = 480, 130
    cv = PixelCanvas(w, h, wrap_x=True)

    iv_dk = hx("#7d6245")
    iv_sh = hx("#ad8f68")
    iv_mid = hx("#d9c097")
    iv_lt = hx("#f2e3c2")
    iv_hi = hx("#fff9eb")

    g_dk = hx("#874d16")
    g_sh = hx("#bd781f")
    g_mid = hx("#e8ab35")
    g_lt = hx("#ffe06e")
    g_hi = hx("#fff9c7")

    # 1) Glowing ivory marble balustrade spanning the terrace base (y=93..129)
    rail_y = 93
    floor_y = 115
    cv.rect(0, floor_y, w - 1, h - 1, iv_mid)
    cv.hline(0, w - 1, floor_y, iv_hi)
    cv.hline(0, w - 1, floor_y + 1, g_lt)
    cv.hline(0, w - 1, floor_y + 2, g_mid)
    cv.hline(0, w - 1, floor_y + 3, g_dk)
    for x in range(0, w, 20):
        cv.vline(x, floor_y + 4, h - 1, iv_sh)
        cv.rect(x + 6, floor_y + 7, x + 14, floor_y + 11, iv_lt)
        cv.px(x + 10, floor_y + 9, g_mid)

    # Gilded handrail
    cv.hline(0, w - 1, rail_y, iv_hi)
    cv.hline(0, w - 1, rail_y + 1, g_lt)
    cv.hline(0, w - 1, rail_y + 2, g_mid)
    cv.hline(0, w - 1, rail_y + 3, iv_lt)
    cv.hline(0, w - 1, rail_y + 4, iv_dk)
    # Turned ivory balusters (period 10px -> 48 across 480!)
    for bx in range(5, w, 10):
        for y in range(rail_y + 5, floor_y):
            t = (y - rail_y - 5) / float(floor_y - rail_y - 5)
            hw = 2 if (0.40 < t < 0.78 or t < 0.14 or t > 0.88) else 1
            cv.hline(bx - hw, bx + hw, y, iv_mid)
            cv.px(bx - hw, y, iv_hi)
            cv.px(bx + hw, y, iv_sh)

    # 2) Soaring gilded ivory-and-gold sky-temple cathedral arches (3 grand spans of 160px!)
    # Pillars stand at x = 0, 160, 320 so openings center on x = 80, 240, 400!
    span = 160
    arch_top_y = 6  # Leaves y=0..5 transparent above cornice so sky merges softly
    for s in range(3):
        acx = s * span + span // 2  # 80, 240, 400
        acy = 56
        rx_in, ry_in = 65, 42
        rx_out, ry_out = 71, 48
        for y in range(arch_top_y, 62):
            for x in range(s * span, (s + 1) * span):
                dx = x - acx
                dy = y - acy
                din = math.hypot(dx / rx_in, dy / ry_in)
                if dy <= 0 and din < 1.0:
                    continue
                if dy > 0 and abs(dx) < rx_in:
                    continue
                dout = math.hypot(dx / rx_out, dy / ry_out)
                if dy <= 0 and dout <= 1.0:
                    # Bold gilded gold arch rib molding!
                    frac = (din - 1.0) / max(0.01, (rx_out / rx_in - 1.0))
                    if frac < 0.16 or frac > 0.88:
                        cv.px(x, y, g_dk)
                    elif 0.30 < frac < 0.58:
                        cv.px(x, y, g_hi if dx < 12 else g_lt)
                    else:
                        cv.px(x, y, g_mid if dx < 28 else g_sh)
                else:
                    # Sculpted ivory cathedral spandrel wall with subtle sunken relief line
                    if y == arch_top_y:
                        cv.px(x, y, g_hi)
                    elif y == arch_top_y + 1:
                        cv.px(x, y, g_lt)
                    elif y == arch_top_y + 2:
                        cv.px(x, y, g_mid)
                    elif y == arch_top_y + 3:
                        cv.px(x, y, g_dk)
                    else:
                        cv.px(x, y, iv_lt if abs(dx) > rx_out + 4 else iv_mid)
                        if y % 12 == 0:
                            cv.px(x, y, iv_sh)

        # Towering fluted gilded ivory cathedral pillar at x = s * span (0, 160, 320)
        pc = s * span
        pw = 11
        for dx in range(-pw, pw + 1):
            nx = dx / float(pw)
            groove = ((dx + pw) % 4 == 1) and abs(dx) < pw
            c = iv_dk if (groove and nx > 0.15) else (iv_sh if groove else (iv_hi if nx < -0.45 else (iv_lt if nx < 0.05 else (iv_mid if nx < 0.55 else iv_sh))))
            for y in range(52, floor_y + 2):
                cv.px(pc + dx, y, c)
        # Ornate gilded Corinthian column capital (y=43..53)
        cv.rect(pc - pw - 4, 45, pc + pw + 4, 51, g_mid)
        cv.hline(pc - pw - 5, pc + pw + 5, 44, g_hi)
        cv.hline(pc - pw - 5, pc + pw + 5, 45, g_lt)
        cv.hline(pc - pw - 4, pc + pw + 4, 51, g_dk)
        cv.hline(pc - pw - 3, pc + pw + 3, 52, iv_hi)
        cv.hline(pc - pw - 2, pc + pw + 2, 53, g_sh)
        for ox in (-9, -3, 3, 9):
            cv.vline(pc + ox, 46, 50, g_lt)
            cv.px(pc + ox + 1, 48, g_dk)
        # Molded golden base ring at terrace floor
        cv.rect(pc - pw - 3, floor_y - 4, pc + pw + 3, floor_y + 1, g_mid)
        cv.hline(pc - pw - 3, pc + pw + 3, floor_y - 4, g_hi)
        cv.hline(pc - pw - 4, pc + pw + 4, floor_y, g_dk)

        # Gold sunburst finial medallion on each arch apex
        cv.circle(acx, arch_top_y + 5, 4.0, g_mid)
        cv.circle(acx, arch_top_y + 5, 2.2, g_hi)
        cv.px(acx, arch_top_y + 5, hx("#d93b3b"))

    # 3) Floating tiny golden halo bells gently hovering inside the grand arches!
    for bx, by in ((42, 46), (118, 52), (198, 50), (282, 46), (362, 52), (438, 46)):
        _draw_halo_bell(cv, bx, by)

    # 4) Fluttering CRIMSON ROYAL BANNERS with GOLDEN-FISH CRESTS on each pier (x=0, 160, 320)!
    cr_dk = hx("#801b24")
    cr_sh = hx("#b02a32")
    cr_mid = hx("#de4b47")
    cr_lt = hx("#f57364")
    for s in range(3):
        bc = s * span  # 0, 160, 320 — wraps seamlessly at 0/480!
        by0 = 13
        bh = 52
        bw = 10
        # Gold hanging rod + finial spheres
        cv.hline(bc - bw - 4, bc + bw + 4, by0 - 1, g_hi)
        cv.hline(bc - bw - 4, bc + bw + 4, by0, g_mid)
        cv.hline(bc - bw - 4, bc + bw + 4, by0 + 1, g_dk)
        for side in (-1, 1):
            cv.circle(bc + side * (bw + 4), by0, 2.0, g_lt)
            cv.px(bc + side * (bw + 4) - 1, by0 - 1, g_hi)
        # Gently fluttering swallowtail banner cloth
        for dy in range(1, bh):
            t = dy / float(bh)
            flutter = int(round(-math.sin(t * math.pi * 0.85) * 3.0 * t))
            # Swallowtail V-notch cutout at bottom
            notch = int(round((dy - (bh - 13)) * 0.72)) if dy > bh - 13 else -1
            for dx in range(-bw, bw + 1):
                if abs(dx) < notch:
                    continue
                wx = bc + dx + flutter
                wy = by0 + dy
                is_trim = (abs(dx) >= bw - 1) or (dy <= 2) or (dy > bh - 15 and abs(dx) <= notch + 1)
                if is_trim:
                    cv.px(wx, wy, g_lt if dx < 2 else g_mid)
                elif abs(dx) == bw - 2:
                    cv.px(wx, wy, cr_dk)
                else:
                    fold = math.sin(dy * 0.22 + dx * 0.18)
                    if dx < -3 or fold > 0.55:
                        cv.px(wx, wy, cr_lt)
                    elif fold > -0.35:
                        cv.px(wx, wy, cr_mid)
                    else:
                        cv.px(wx, wy, cr_sh)
        # Crisp golden fish crest emblem centered on each royal banner!
        draw_tiny_fish_emblem(cv, bc - 1, by0 + 21, g_lt, g_hi, g_dk, facing_left=True)
        # Tiny decorative golden star dots above & below crest
        cv.px(bc - 1, by0 + 11, g_hi)
        cv.px(bc - 1, by0 + 31, g_hi)

    # Crisp 1px #1c1420 outline wrapping seamlessly across x=0/480!
    outlined = add_outline_wrap_x(cv.to_image(), INK, skip_bottom_row=True, skip_top_row=True)
    out_cv = PixelCanvas(w, h, wrap_x=True)
    out_cv.paste_img(outlined)

    # Subtle un-outlined cream-gold twinkle dots floating around the halo bells
    for bx, by in ((42, 46), (118, 52), (198, 50), (282, 46), (362, 52), (438, 46)):
        out_cv.px(bx - 6, by - 3, g_hi)
        out_cv.px(bx + 6, by + 2, g_hi)
        out_cv.px(bx + 5, by - 7, g_lt)

    return enforce_binary_alpha(out_cv.to_image())


def gen_ch10_road() -> Image.Image:
    """Ch.10 Sky Palace road parallax (480x72, seamless mod 480, 100% opaque)."""
    w, h = 480, 72
    cv = PixelCanvas(w, h, wrap_x=True)

    # 1) Background radiant sunlit apricot-gold sky & clouds behind colonnade arches
    sky_ramp = [hx("#f7b274"), hx("#ed9568"), hx("#de7a5d"), hx("#c76054")]
    for y in range(21, h):
        t = (y - 21) / float(h - 22)
        for x in range(w):
            cv.px(x, y, pick_dither(t, sky_ramp, x, y))
    far_cpuffs = [
        (30, 52, 34, 15), (90, 48, 32, 16), (150, 54, 34, 15), (210, 48, 32, 16),
        (270, 52, 34, 15), (330, 48, 32, 16), (390, 54, 34, 15), (450, 48, 32, 16),
    ]
    _draw_cloud_band(
        cv, 58, far_cpuffs,
        hx("#fff8dc"), hx("#fde2a0"), hx("#f5b476"), hx("#e38562"), hx("#c46052"),
        fill_to_bottom=True,
    )

    # 2) Carved gilded ivory colonnade arches (period 120px -> 4 arches across 480)
    iv_dk = hx("#7d6245")
    iv_sh = hx("#b0926c")
    iv_mid = hx("#dcc39a")
    iv_lt = hx("#f3e5c5")
    iv_hi = hx("#fffaf0")
    g_dk = hx("#874d16")
    g_sh = hx("#bd781f")
    g_mid = hx("#e8ab35")
    g_lt = hx("#ffe06e")
    g_hi = hx("#fff9c7")

    col_cv = PixelCanvas(w, h, wrap_x=True)
    span = 120
    for s in range(4):
        acx = s * span + span // 2
        acy = 66
        rx_in, ry_in = 46, 36
        rx_out, ry_out = 53, 43
        for y in range(22, h):
            for x in range(s * span, (s + 1) * span):
                dx = x - acx
                dy = y - acy
                din = math.hypot(dx / rx_in, dy / ry_in)
                if din < 1.0:
                    continue
                dout = math.hypot(dx / rx_out, dy / ry_out)
                if dout <= 1.0:
                    frac = (din - 1.0) / max(0.01, (rx_out / rx_in - 1.0))
                    if frac < 0.16 or frac > 0.86:
                        col_cv.px(x, y, g_dk)
                    elif 0.30 < frac < 0.58:
                        col_cv.px(x, y, g_hi if dx < 0 else g_lt)
                    else:
                        col_cv.px(x, y, g_mid)
                else:
                    row = (y - 22) // 7
                    if (y - 22) % 7 == 0:
                        col_cv.px(x, y, iv_sh)
                    else:
                        col_cv.px(x, y, iv_lt if row % 2 == 0 else iv_mid)

        # Fluted gilded colonnade pier at x = s * span
        pc = s * span
        pw = 11
        for dx in range(-pw, pw + 1):
            nx = dx / float(pw)
            gr = ((dx + pw) % 4 == 1) and abs(dx) < pw
            c = iv_dk if (gr and nx > 0.1) else (iv_sh if gr else (iv_hi if nx < -0.45 else (iv_lt if nx < 0.05 else (iv_mid if nx < 0.55 else iv_sh))))
            for y in range(30, h):
                col_cv.px(pc + dx, y, c)
        # Capital
        col_cv.rect(pc - pw - 3, 23, pc + pw + 3, 29, g_mid)
        col_cv.hline(pc - pw - 4, pc + pw + 4, 23, g_hi)
        col_cv.hline(pc - pw - 4, pc + pw + 4, 24, g_lt)
        col_cv.hline(pc - pw - 3, pc + pw + 3, 29, g_dk)
        col_cv.px(pc, 26, hx("#d93b3b"))
        # Hanging golden tassel from arch keystone
        col_cv.vline(acx, 30, 35, g_mid)
        col_cv.px(acx, 30, g_hi)
        col_cv.rect(acx - 1, 36, acx + 1, 38, hx("#de4b47"))
        col_cv.px(acx, 36, g_hi)

    cv.paste_img(add_outline_wrap_x(col_cv.to_image(), INK, skip_bottom_row=True, skip_top_row=True))

    # Draping sunlit cream-apricot cloud puffs hugging the bottoms of the colonnade piers!
    drape_puffs = [
        (0, 66, 22, 10), (22, 70, 18, 9), (98, 70, 18, 9),
        (120, 65, 22, 11), (142, 70, 18, 9), (218, 70, 18, 9),
        (240, 66, 22, 10), (262, 70, 18, 9), (338, 70, 18, 9),
        (360, 65, 22, 11), (382, 70, 18, 9), (458, 70, 18, 9),
    ]
    _draw_cloud_band(
        cv, h, drape_puffs,
        hx("#fffcf0"), hx("#ffedc2"), hx("#f9c98c"), hx("#ed9d72"), hx("#d6785e"),
        fill_to_bottom=False,
    )

    # 3) Polished gilded ivory-cream marble terrace tiles inlaid w/ tiny golden pixel fish! (y=0..12)
    cv.hline(0, w - 1, 0, INK)
    for y in range(1, 12):
        for x in range(w):
            # Subtle warm polished marble sheen variation
            tile_idx = (x // 30 + (1 if y >= 6 else 0)) % 2
            if y <= 2:
                c = iv_hi
            elif tile_idx == 0:
                c = iv_hi if y <= 5 else iv_lt
            else:
                c = iv_lt if y <= 5 else hx("#ebd9b5")
            cv.px(x, y, c)
    # Thin golden-ochre inlaid horizontal & perspective vertical tile seams (period 30px -> 16 tiles)
    cv.hline(0, w - 1, 5, g_sh)
    cv.hline(0, w - 1, 6, iv_hi)
    for tx in range(0, w, 30):
        cv.line(tx + 1, 1, tx, 4, g_sh)
        cv.line(tx + 2, 1, tx + 1, 4, iv_hi)
        cv.line(tx + 15, 6, tx + 14, 11, g_sh)
        cv.line(tx + 16, 6, tx + 15, 11, iv_hi)
    # Inlaid tiny golden pixel fish emblems on alternating gilded marble tiles (every 60px -> 8 across!)
    for fx in range(15, w, 60):
        draw_tiny_fish_emblem(cv, fx, 3, g_mid, g_lt, g_dk, facing_left=(fx // 60) % 2 == 0)
        fx2 = (fx + 30) % w
        cv.px(fx2 - 9, 7, iv_sh)
        cv.px(fx2 + 9, 7, iv_sh)
        cv.px(fx2 - 9, 10, iv_sh)
        cv.px(fx2 + 9, 10, iv_sh)
        draw_tiny_fish_emblem(cv, fx2, 9, g_mid, g_hi, g_dk, facing_left=(fx // 60) % 2 == 1)

    cv.hline(0, w - 1, 12, INK)

    # 4) Ornate gold cornice trim with dentil blocks & crimson cabochons (y=13..22)
    cv.hline(0, w - 1, 13, g_hi)
    cv.hline(0, w - 1, 14, g_lt)
    cv.hline(0, w - 1, 15, g_mid)
    cv.hline(0, w - 1, 16, g_dk)
    cv.rect(0, 17, w - 1, 20, g_mid)
    for dx in range(0, w, 6):
        cv.rect(dx, 17, dx + 3, 19, g_lt)
        cv.px(dx, 17, g_hi)
        cv.rect(dx + 4, 17, dx + 5, 19, g_dk)
    # Periodic gleaming ruby cabochon studs along the cornice
    for rx in range(15, w, 30):
        cv.rect(rx - 2, 14, rx + 2, 18, g_dk)
        cv.rect(rx - 1, 15, rx + 1, 17, hx("#e04343"))
        cv.px(rx - 1, 15, hx("#ffada6"))
    cv.hline(0, w - 1, 20, g_sh)
    cv.hline(0, w - 1, 21, INK)

    return enforce_binary_alpha(cv.to_image())


# =============================================================================
# 4. LATE-GAME REGULAR ENEMIES (`enemies_sheet_3.png`, 144x144, 4x4 of 36x36)
#    Cols: 0: walkA | 1: walkB | 2: attack | 3: hurt  (Facing LEFT, y=33)
# =============================================================================

def _draw_astral_moth(frame: int) -> Image.Image:
    """r0: Fluffy indigo-lavender cosmic moth w/ golden star eye-spots on wings."""
    cv = PixelCanvas(36, 36)
    w_dk = hx("#251b4d")
    w_mid = hx("#433282")
    w_lt = hx("#6f58bd")
    w_edge = hx("#a58cf0")
    fur_sh = hx("#8f7dc4")
    fur_mid = hx("#c7b8f0")
    fur_hi = hx("#f2ecff")
    g_hi = hx("#fffbe0")
    g_lt = hx("#ffd859")
    g_dk = hx("#c27b20")

    # Pose deltas (0: walkA, 1: walkB, 2: attack, 3: hurt)
    if frame == 0:
        bx, by = 18, 21
        wing_up = -5
    elif frame == 1:
        bx, by = 18, 19
        wing_up = 2
    elif frame == 2:
        bx, by = 15, 21
        wing_up = -5
    else:  # hurt
        bx, by = 20, 21
        wing_up = 4

    # Rear left-facing upper wing (swept upward on far side)
    rwx, rwy = bx - 5, by - 7 + wing_up // 2
    cv.poly([(bx - 2, by - 1), (bx - 12, rwy - 2), (bx - 10, rwy + 7), (bx - 2, by + 3)], w_dk)
    cv.poly([(bx - 3, by - 1), (bx - 11, rwy - 1), (bx - 9, rwy + 5), (bx - 3, by + 2)], w_mid)
    cv.px(bx - 10, rwy, w_edge)
    cv.px(bx - 7, rwy + 2, g_lt)

    # Grand foreground right-swept upper wing w/ golden star eye-spot!
    u_pts = [
        (bx + 1, by - 2),
        (bx + 10, by - 12 + wing_up),
        (bx + 14, by - 7 + wing_up),
        (bx + 13, by + 1 + wing_up // 2),
        (bx + 2, by + 3),
    ]
    cv.poly(u_pts, w_mid)
    # Inner lighter violet wing panel & lavender scalloped edge
    cv.poly([
        (bx + 2, by - 2),
        (bx + 9, by - 10 + wing_up),
        (bx + 12, by - 6 + wing_up),
        (bx + 11, by - 1 + wing_up // 2),
        (bx + 3, by + 1),
    ], w_lt)
    cv.line(bx + 10, by - 12 + wing_up, bx + 14, by - 7 + wing_up, w_edge)
    cv.line(bx + 14, by - 7 + wing_up, bx + 13, by + 1 + wing_up // 2, w_edge)
    # Golden 4-point star eye-spot on big upper wing!
    ex_w = bx + 8
    ey_w = by - 5 + (wing_up * 2) // 3
    cv.circle(ex_w, ey_w, 3.0, w_dk)
    cv.star4(ex_w, ey_w, 2, g_hi, g_lt)
    cv.px(ex_w + 3, ey_w - 2, g_dk)

    # Graceful swallowtail hindwing reaching gracefully down toward y=32 (outline hits y=33!)
    h_pts = [
        (bx + 1, by + 1),
        (bx + 11, by + 3 + max(-2, wing_up // 3)),
        (bx + 10, by + 11),
        (bx + 6, by + 9),
        (bx + 2, by + 11),
    ]
    cv.poly(h_pts, w_dk)
    cv.poly([(bx + 2, by + 2), (bx + 9, by + 4 + max(-2, wing_up // 3)), (bx + 8, by + 8), (bx + 3, by + 8)], w_mid)
    cv.px(bx + 6, by + 6, g_lt)
    cv.px(bx + 10, by + 11, w_edge)

    # Plump fluffy indigo-violet abdomen + trailing silk ribbon tail-tuft grounding cleanly at y=32
    cv.shaded_ellipse(bx + 1, by + 4, 4.5, 5.2, w_dk, w_mid, w_lt, w_edge)
    # Cute dark-gold band stripes on plump moth belly
    cv.hline(bx - 2, bx + 3, by + 4, g_dk)
    cv.hline(bx - 1, bx + 3, by + 6, g_lt)
    # Grounding dainty moth silk legs + tail streamer strictly landing at y=32 -> outline y=33!
    cv.line(bx - 3, by + 7, bx - 4, 32, w_dk)
    cv.line(bx, by + 8, bx - 1, 32, w_dk)
    cv.line(bx + 3, by + 8, bx + 4, 32, w_dk)
    if frame == 1:
        cv.px(bx - 4, 31, g_lt)
        cv.px(bx + 4, 31, g_lt)
    else:
        cv.px(bx - 1, 32, g_lt)

    # Extra-fluffy lavender-white collar mane ruff around chest/neck!
    for ox, oy, r in ((-4, -1, 3.0), (0, -2, 3.4), (3, -1, 2.8), (-2, 1, 2.8), (2, 1, 2.6)):
        cv.shaded_ellipse(bx + ox, by + oy, r, r, fur_sh, fur_mid, fur_hi)

    # Adorable round head facing LEFT
    hx_m, hy_m = bx - 3, by - 4
    cv.shaded_ellipse(hx_m, hy_m, 4.5, 4.2, w_mid, w_lt, fur_mid, fur_hi)
    # Cute fluffy feathered golden-lavender antennae!
    ant_tilt = -2 if frame == 2 else (3 if frame == 3 else 0)
    cv.line(hx_m - 2, hy_m - 4, hx_m - 6 + ant_tilt, hy_m - 10, g_lt)
    cv.px(hx_m - 7 + ant_tilt, hy_m - 10, g_hi)
    cv.px(hx_m - 5 + ant_tilt, hy_m - 8, w_edge)
    cv.line(hx_m + 1, hy_m - 4, hx_m + 1 + ant_tilt, hy_m - 11, g_lt)
    cv.px(hx_m + 2 + ant_tilt, hy_m - 11, g_hi)
    cv.px(hx_m + 0 + ant_tilt, hy_m - 9, w_edge)

    # Expressive big round cosmic moth eyes
    if frame == 3:  # hurt
        cv.rect(hx_m - 4, hy_m - 1, hx_m - 2, hy_m + 1, hx("#ffffff"))
        cv.px(hx_m - 3, hy_m, INK)
        cv.px(hx_m - 1, hy_m, hx("#ffffff"))
        cv.px(hx_m - 2, hy_m + 2, hx("#ff99b8"))
    elif frame == 2:  # attack fierce-cute glowing golden eyes + launched star-dust bolt!
        cv.rect(hx_m - 4, hy_m - 1, hx_m - 2, hy_m + 1, g_hi)
        cv.px(hx_m - 4, hy_m, g_lt)
        cv.px(hx_m - 3, hy_m - 2, INK)  # cute angry brow
        # Radiant golden star burst cast LEFT!
        cv.star4(5, hy_m + 1, 3, g_hi, g_lt)
        cv.px(9, hy_m - 2, w_edge)
        cv.px(8, hy_m + 4, g_lt)
    else:
        cv.rect(hx_m - 4, hy_m - 1, hx_m - 2, hy_m + 1, INK)
        cv.px(hx_m - 4, hy_m - 1, g_hi)  # bright golden-white catchlight
        cv.px(hx_m - 2, hy_m + 1, g_lt)
        cv.px(hx_m - 1, hy_m + 2, hx("#f5a6c8"))  # tiny blush cheek

    out = add_outline(cv.to_image(), INK)
    return shift_to_ground(out, 33)


def _draw_starlight_golem(frame: int) -> Image.Image:
    """r1: Floating heavy ancient marble-and-gold rune golem w/ bright lavender-gold star core."""
    cv = PixelCanvas(36, 36)
    m_dk = hx("#4c4761")
    m_sh = hx("#78728f")
    m_mid = hx("#aba4bf")
    m_lt = hx("#d9d3e6")
    m_hi = hx("#f5f1fa")
    g_dk = hx("#965c1a")
    g_mid = hx("#e6a835")
    g_hi = hx("#fff6bd")
    core_v = hx("#b978ff")
    core_lt = hx("#ecd1ff")
    core_w = hx("#ffffff")

    bob = -1 if frame == 1 else (0 if frame == 0 else (1 if frame == 3 else 0))
    lean = -2 if frame == 2 else (2 if frame == 3 else 0)
    cx = 19 + lean

    # Grounded floating-rune pedestal foot-stones (always seated flat on y=32 -> outline y=33!)
    f_spread = 1 if frame == 1 else 0
    for side in (-1, 1):
        fx = 18 + side * (5 + f_spread) + (lean // 2)
        cv.rect(fx - 3, 28, fx + 3, 32, m_mid)
        cv.hline(fx - 3, fx + 2, 28, m_hi)
        cv.hline(fx - 3, fx + 3, 32, m_dk)
        cv.vline(fx + 3, 28, 32, m_dk)
        cv.px(fx, 30, g_hi if frame == 2 else core_v)  # glowing levitation rune dot

    # Subtle levitation energy arc pixels floating between feet & torso
    cv.px(cx - 2, 26 + bob, core_lt)
    cv.px(cx + 2, 26 + bob, g_hi)
    cv.px(cx, 25 + bob, core_v)

    # Rear right stone arm (holding steady or raised on hurt)
    rax = cx + 9
    ray = 15 + bob + (-3 if frame == 3 else (1 if frame == 1 else 0))
    cv.rect(rax - 3, ray, rax + 3, ray + 8, m_sh)
    cv.hline(rax - 3, rax + 2, ray, m_lt)
    cv.vline(rax + 3, ray, ray + 8, m_dk)
    cv.hline(rax - 2, rax + 2, ray + 4, g_mid)

    # Heavy beveled ancient marble torso framing BRIGHT LAVENDER-GOLD DIAMOND STAR CORE!
    ty = 12 + bob
    # Sculpted chamfered shoulder lintel block (ancient temple pediment silhouette!)
    cv.poly([(cx - 9, ty + 4), (cx - 7, ty), (cx + 7, ty), (cx + 9, ty + 4)], m_lt)
    cv.hline(cx - 7, cx + 6, ty, m_hi)
    cv.hline(cx - 9, cx + 9, ty + 4, m_sh)
    cv.line(cx + 7, ty, cx + 9, ty + 4, m_dk)
    # Carved ancient shoulder rune pauldrons (Ionic scroll caplets)
    cv.rect(cx - 9, ty + 2, cx - 7, ty + 5, m_hi)
    cv.px(cx - 8, ty + 3, g_mid)
    cv.rect(cx + 7, ty + 2, cx + 9, ty + 5, m_sh)
    cv.px(cx + 8, ty + 3, g_dk)
    # Gold classical rune trim across lintel
    for gx in range(cx - 5, cx + 6, 3):
        cv.px(gx, ty + 2, g_mid)
        cv.px(gx + 1, ty + 2, g_hi)
    # Tapered fluted marble ribs framing cosmic hollow
    cv.poly([(cx - 8, ty + 4), (cx - 4, ty + 4), (cx - 3, ty + 13), (cx - 6, ty + 13)], m_mid)
    cv.line(cx - 8, ty + 4, cx - 6, ty + 13, m_hi)
    cv.poly([(cx + 4, ty + 4), (cx + 8, ty + 4), (cx + 6, ty + 13), (cx + 3, ty + 13)], m_sh)
    cv.line(cx + 8, ty + 4, cx + 6, ty + 13, m_dk)
    # Lower weathered marble waist keystone
    cv.poly([(cx - 6, ty + 12), (cx + 6, ty + 12), (cx + 4, ty + 15), (cx - 4, ty + 15)], m_mid)
    cv.hline(cx - 4, cx + 4, ty + 15, m_dk)
    cv.px(cx, ty + 13, g_hi)
    cv.px(cx, ty + 14, g_mid)
    # Dark cosmic cavity + BRIGHT GLOWING LAVENDER-GOLD DIAMOND STAR CORE!
    cv.rect(cx - 3, ty + 5, cx + 3, ty + 11, hx("#221542"))
    cv.poly([(cx, ty + 5), (cx + 3, ty + 8), (cx, ty + 11), (cx - 3, ty + 8)], core_v)
    cv.star4(cx, ty + 8, 3 if frame == 2 else 2, core_w, g_hi)
    cv.px(cx - 1, ty + 7, core_lt)
    cv.px(cx + 1, ty + 9, g_mid)

    # Ancient carved crescent-crowned marble monolith head (headroom y >= 2 -> outline >= 1!)
    hy = 5 + bob + (-1 if frame == 3 else 0)
    cv.poly([(cx - 5, hy + 6), (cx - 5, hy + 1), (cx - 3, hy), (cx + 3, hy), (cx + 4, hy + 1), (cx + 4, hy + 6)], m_lt)
    cv.hline(cx - 3, cx + 2, hy, m_hi)
    cv.vline(cx - 5, hy + 1, hy + 6, m_hi)
    cv.vline(cx + 4, hy + 1, hy + 6, m_dk)
    # Glowing golden crescent halo-crest crowning brow
    cv.px(cx - 3, hy - 1, g_hi)
    cv.px(cx - 2, hy - 2, g_hi)
    cv.hline(cx - 1, cx + 1, hy - 1, g_mid)
    cv.px(cx + 2, hy - 2, g_mid)
    cv.px(cx + 3, hy - 1, g_dk)
    # Draped emerald moss tuft on weathered shoulder
    cv.hline(cx + 3, cx + 7, ty, hx("#7ec958"))
    cv.px(cx + 6, ty + 1, hx("#428048"))
    cv.px(cx + 7, ty + 2, hx("#2b5c3e"))
    # Glowing visor slot facing LEFT
    cv.rect(cx - 5, hy + 2, cx + 1, hy + 4, hx("#261947"))
    if frame == 3:
        cv.px(cx - 4, hy + 3, hx("#ff85a8"))
        cv.px(cx - 2, hy + 2, core_w)
        cv.px(cx, hy + 4, hx("#ff85a8"))
    else:
        cv.hline(cx - 4, cx - 1, hy + 3, g_hi if frame == 2 else core_lt)
        cv.px(cx - 3, hy + 3, core_w)

    # Massive foreground LEFT rune-marble fist (slams forward left on attack!)
    if frame == 2:
        fx, fy = 7, 17
        cv.rect(fx - 4, fy - 4, fx + 4, fy + 4, m_lt)
        cv.hline(fx - 4, fx + 4, fy - 4, m_hi)
        cv.vline(fx - 4, fy - 4, fy + 4, m_hi)
        cv.hline(fx - 4, fx + 4, fy + 4, m_dk)
        cv.vline(fx + 4, fy - 4, fy + 4, m_sh)
        # Golden knuckle runes + slam star flash!
        cv.rect(fx - 2, fy - 1, fx + 2, fy + 1, g_mid)
        cv.star4(fx - 5, fy, 2, core_w, g_hi)
        cv.px(fx - 5, fy - 3, core_lt)
        cv.px(fx - 5, fy + 3, core_lt)
    else:
        fx = cx - 9 + (1 if frame == 1 else (2 if frame == 3 else 0))
        fy = 18 + bob + (-3 if frame == 3 else (-1 if frame == 1 else 0))
        cv.rect(fx - 3, fy - 4, fx + 3, fy + 4, m_lt)
        cv.hline(fx - 3, fx + 2, fy - 4, m_hi)
        cv.vline(fx - 3, fy - 4, fy + 4, m_hi)
        cv.hline(fx - 3, fx + 3, fy + 4, m_dk)
        cv.vline(fx + 3, fy - 4, fy + 4, m_sh)
        cv.hline(fx - 2, fx + 2, fy, g_mid)
        cv.px(fx - 1, fy, g_hi)
        # Tiny diagonal fracture crack on hurt
        if frame == 3:
            cv.line(cx - 2, ty + 1, cx + 1, ty + 3, m_dk)
            cv.star4(cx - 8, hy, 1, core_w, g_hi)

    out = add_outline(cv.to_image(), INK)
    return shift_to_ground(out, 33)


def _draw_reef_lancer(frame: int) -> Image.Image:
    """r2: Coral-pink/teal armored nautilus/seahorse knight thrusting a gleaming pearl trident."""
    cv = PixelCanvas(36, 36)
    cp_dk = hx("#8f2d49")
    cp_mid = hx("#db5c78")
    cp_lt = hx("#f799aa")
    cp_hi = hx("#ffd4dc")
    tl_dk = hx("#0e4a57")
    tl_mid = hx("#1b828c")
    tl_lt = hx("#4cc9be")
    pr_sh = hx("#8cc7c4")
    pr_mid = hx("#daf2ec")
    pr_hi = hx("#ffffff")
    g_mid = hx("#f0b53e")
    g_hi = hx("#fff2a6")

    step = 1 if frame == 1 else 0
    lunge = -3 if frame == 2 else (2 if frame == 3 else 0)
    cx = 20 + lunge
    by = 19 + (1 if frame == 2 else (-1 if frame == 1 else 0))

    # Sweeping ribbed teal seahorse dorsal fin behind back
    for fy in range(-4, 6):
        flen = 4 - abs(fy - 1) // 2
        cv.hline(cx + 4, cx + 4 + flen, by + fy, tl_mid if fy % 2 == 0 else tl_lt)
        cv.px(cx + 4 + flen, by + fy, cp_lt if fy % 2 == 0 else tl_dk)

    # Curled armored seahorse tail + stout teal greaved feet grounded strictly at y=32!
    cv.shaded_ellipse(cx + 6, 29, 4.0, 3.2, cp_dk, cp_mid, cp_lt)
    cv.circle(cx + 7, 29, 1.4, tl_dk)  # cute curled spiral center
    # Two armored feet
    lfx = cx - 4 - step + (1 if frame == 2 else 0)
    rfx = cx + 2 + step
    cv.rect(lfx - 2, 27, lfx + 2, 32, tl_mid)
    cv.hline(lfx - 2, lfx + 1, 27, tl_lt)
    cv.hline(lfx - 2, lfx + 2, 32, tl_dk)
    cv.rect(rfx - 2, 27, rfx + 2, 32, tl_dk)
    cv.hline(rfx - 2, rfx + 1, 27, tl_mid)

    # Segmented coral-pink & teal breastplate torso
    cv.shaded_ellipse(cx, by + 3, 5.8, 6.2, cp_dk, cp_mid, cp_lt, cp_hi)
    # Ribbed pearl belly plates (classic seahorse knight!)
    for py in range(by, by + 8, 2):
        cv.hline(cx - 5, cx - 2, py, pr_mid)
        cv.px(cx - 4, py, pr_hi)
        cv.hline(cx - 5, cx - 2, py + 1, pr_sh)
    # Teal shoulder pauldron w/ gold boss
    cv.shaded_ellipse(cx + 2, by, 4.0, 3.0, tl_dk, tl_mid, tl_lt)
    cv.px(cx + 1, by, g_hi)

    # Iconic spiraled NAUTILUS-SHELL KNIGHT HELM!
    hx_k, hy_k = cx - 1, by - 7 + (-1 if frame == 3 else 0)
    # Spiraled shell dome leaning back-right
    cv.shaded_ellipse(hx_k + 3, hy_k - 1, 6.2, 5.6, cp_dk, cp_mid, cp_lt, cp_hi)
    # Nautilus spiral bands in cream-pearl & dark rose!
    cv.circle(hx_k + 4, hy_k - 1, 2.2, cp_dk)
    cv.px(hx_k + 4, hy_k - 1, pr_hi)
    cv.line(hx_k + 3, hy_k - 6, hx_k + 3, hy_k - 3, pr_mid)
    cv.line(hx_k + 7, hy_k - 4, hx_k + 5, hy_k - 2, pr_mid)
    cv.line(hx_k + 8, hy_k + 1, hx_k + 6, hy_k, pr_mid)
    # Teal crest plume fluttering top (clamped to y>=2 for complete #1c1420 outline!)
    pl_top = max(2, hy_k - 9)
    cv.poly([(hx_k - 1, hy_k - 6), (hx_k + 2, pl_top), (hx_k + 6, hy_k - 7)], tl_lt)
    cv.px(hx_k + 2, pl_top + 1, pr_hi)
    # Cute armored seahorse snout & dark visor slit facing LEFT
    cv.rect(hx_k - 6, hy_k, hx_k - 1, hy_k + 3, cp_lt)
    cv.hline(hx_k - 6, hx_k - 2, hy_k, cp_hi)
    cv.hline(hx_k - 6, hx_k - 1, hy_k + 3, cp_dk)
    cv.rect(hx_k - 4, hy_k - 3, hx_k + 1, hy_k + 1, tl_dk)
    if frame == 3:  # hurt wide startled eye + tiny bubble pop
        cv.rect(hx_k - 3, hy_k - 2, hx_k - 1, hy_k, pr_hi)
        cv.px(hx_k - 2, hy_k - 1, INK)
        cv.circle(hx_k - 7, hy_k - 5, 1.5, pr_hi)
    else:
        cv.px(hx_k - 3, hy_k - 1, g_hi)
        cv.px(hx_k - 2, hy_k - 1, pr_hi if frame == 2 else g_mid)
        if frame == 2:
            cv.px(hx_k - 3, hy_k - 2, cp_dk)

    # GLEAMING PEARL & GOLD TRIDENT thrusting LEFT!
    tr_y = by + 2 + (-1 if frame == 1 else (0 if frame == 0 else (-2 if frame == 3 else 0)))
    shaft_x0 = 5 if frame == 2 else (9 if frame in (0, 1) else 12)
    shaft_x1 = min(33, cx + 10)
    # Long golden-teal shaft
    cv.hline(shaft_x0 + 4, shaft_x1, tr_y, g_mid)
    cv.hline(shaft_x0 + 4, shaft_x1, tr_y - 1, g_hi)
    # Gauntleted hand gripping shaft
    cv.rect(cx - 4, tr_y - 2, cx - 1, tr_y + 1, tl_lt)
    cv.px(cx - 2, tr_y + 1, tl_dk)
    # Sculpted 3-prong mother-of-pearl trident head!
    cv.vline(shaft_x0 + 4, tr_y - 4, tr_y + 3, g_mid)
    cv.px(shaft_x0 + 4, tr_y - 1, g_hi)
    # Center long spear prong
    cv.hline(shaft_x0 - 2, shaft_x0 + 3, tr_y - 1, pr_hi)
    cv.hline(shaft_x0 - 1, shaft_x0 + 3, tr_y, pr_mid)
    # Upper & lower barbed pearl prongs
    cv.hline(shaft_x0, shaft_x0 + 3, tr_y - 4, pr_hi)
    cv.px(shaft_x0 + 1, tr_y - 3, pr_sh)
    cv.hline(shaft_x0, shaft_x0 + 3, tr_y + 3, pr_mid)
    cv.px(shaft_x0 + 1, tr_y + 2, pr_sh)
    # Crisp aqua-white thrust streak on attack!
    if frame == 2:
        cv.hline(1, shaft_x0 - 2, tr_y - 1, pr_hi)
        cv.px(2, tr_y - 4, tl_lt)
        cv.px(2, tr_y + 3, tl_lt)
        cv.star4(shaft_x0 - 2, tr_y - 1, 2, pr_hi, tl_lt)

    out = add_outline(cv.to_image(), INK)
    return shift_to_ground(out, 33)


def _draw_cloud_griffin(frame: int) -> Image.Image:
    """r3: Chubby golden-cream winged lion-bird royal sky guard swooping cheerfully."""
    cv = PixelCanvas(36, 36)
    cr_sh = hx("#c99858")
    cr_mid = hx("#f2cd83")
    cr_lt = hx("#fce8b3")
    cr_hi = hx("#fffaf0")
    g_dk = hx("#965c1a")
    g_mid = hx("#e8a832")
    g_hi = hx("#fff2a6")
    rb_dk = hx("#911e28")
    rb_lt = hx("#ed5550")

    bob = -1 if frame == 1 else (0 if frame == 0 else (1 if frame == 2 else 0))
    shift_x = -2 if frame == 2 else (2 if frame == 3 else 0)
    cx = 19 + shift_x
    by = 22 + bob

    # Cute tufted golden lion tail curling up on right!
    cv.line(cx + 7, by, cx + 11, by - 4, cr_sh, thick=1)
    cv.line(cx + 7, by + 1, cx + 11, by - 3, cr_mid, thick=1)
    cv.shaded_ellipse(cx + 12, by - 5, 2.5, 2.5, g_dk, g_mid, g_hi)

    # Rear left-side wing peeking behind head
    if frame in (0, 2):
        cv.poly([(cx - 1, by - 4), (cx - 4, by - 14), (cx + 3, by - 11), (cx + 3, by - 3)], cr_mid)
        cv.line(cx - 4, by - 14, cx + 2, by - 11, cr_hi)

    # Chubby golden-cream lion body
    cv.shaded_ellipse(cx + 1, by + 2, 7.6, 5.8, cr_sh, cr_mid, cr_lt, cr_hi)
    # Soft sunlit belly undercurve
    cv.ellipse(cx, by + 5, 5.2, 2.2, cr_hi)

    # Cute stout paws/talons grounded strictly at y=32!
    step = 2 if frame == 1 else 0
    if frame == 2:
        # Playful diving claw swoop: front eagle talons extended left, hind paws anchored at y=32!
        cv.rect(cx - 10, by + 2, cx - 6, by + 5, g_mid)
        cv.px(cx - 11, by + 2, g_hi)
        cv.px(cx - 11, by + 4, g_hi)
        cv.rect(cx + 2, 27, cx + 6, 32, cr_mid)
        cv.hline(cx + 2, cx + 5, 32, cr_hi)
        cv.rect(cx - 2, 28, cx + 1, 32, cr_sh)
    else:
        # Front golden eagle talons
        fx = cx - 4 - (1 if step else 0)
        cv.rect(fx - 2, 27, fx + 2, 32, g_mid)
        cv.hline(fx - 3, fx + 1, 32, g_hi)
        cv.px(fx + 2, 32, g_dk)
        # Rear plump cream lion paws
        rx = cx + 5 + (1 if step else 0)
        cv.rect(rx - 2, 27, rx + 2, 32, cr_lt)
        cv.hline(rx - 2, rx + 1, 32, cr_hi)
        cv.vline(rx + 2, 27, 32, cr_sh)
        # Far paw peeking
        cv.rect(cx + 1, 28, cx + 3, 32, cr_sh)

    # Royal crimson-and-gold neck scarf ribbon!
    cv.hline(cx - 7, cx + 1, by - 2, rb_lt)
    cv.hline(cx - 6, cx + 1, by - 1, rb_dk)
    cv.px(cx - 3, by - 1, g_hi)  # tiny golden brooch bell!
    cv.line(cx + 1, by - 2, cx + 5, by - 4 + (1 if frame == 1 else 0), rb_lt)

    # Soaring feathery cream-gold foreground wing with rich amber feather layers!
    if frame == 0:
        w_pts = [(cx, by - 1), (cx + 7, by - 12), (cx + 13, by - 10), (cx + 10, by - 1), (cx + 3, by + 2)]
    elif frame == 1:
        w_pts = [(cx, by - 1), (cx + 10, by - 3), (cx + 13, by + 4), (cx + 7, by + 6), (cx + 2, by + 3)]
    elif frame == 2:
        w_pts = [(cx, by - 2), (cx + 9, by - 13), (cx + 14, by - 9), (cx + 11, by), (cx + 3, by + 2)]
    else:
        w_pts = [(cx, by - 1), (cx + 10, by - 9), (cx + 12, by - 2), (cx + 6, by + 3)]
    cv.poly(w_pts, cr_mid)
    cv.poly([w_pts[0], w_pts[1], ((w_pts[1][0] + w_pts[2][0]) // 2, (w_pts[1][1] + w_pts[2][1]) // 2), w_pts[3]], cr_lt)
    cv.line(w_pts[0][0], w_pts[0][1], w_pts[1][0], w_pts[1][1], cr_hi, thick=2)
    cv.line(w_pts[1][0], w_pts[1][1], w_pts[2][0], w_pts[2][1], cr_hi)
    # Crisp layered amber feather contour arcs & scalloped tips
    cv.line(w_pts[2][0], w_pts[2][1], w_pts[3][0], w_pts[3][1], g_mid)
    mx0 = (w_pts[0][0] + w_pts[1][0]) // 2
    my0 = (w_pts[0][1] + w_pts[1][1]) // 2
    mx1 = (w_pts[2][0] + w_pts[3][0]) // 2
    my1 = (w_pts[2][1] + w_pts[3][1]) // 2
    cv.line(mx0 + 1, my0 + 2, mx1 - 1, my1, cr_sh)
    cv.line(w_pts[0][0] + 1, w_pts[0][1] + 2, w_pts[3][0] - 1, w_pts[3][1], g_dk)
    # Subtle warm gold chest shadow curve separating body & wing
    cv.vline(cx - 1, by, by + 3, cr_sh)
    cv.hline(cx - 2, cx + 4, by + 5, g_mid)

    # Adorable round fluffy eagle-owl griffin head facing LEFT!
    hx_g, hy_g = cx - 4, by - 7 + (-1 if frame == 3 else 0)
    cv.shaded_ellipse(hx_g, hy_g, 5.5, 5.0, cr_mid, cr_lt, cr_hi)
    # Cute feathery ear tufts + tiny royal golden guard headband!
    cv.poly([(hx_g + 1, hy_g - 4), (hx_g + 5, hy_g - 8), (hx_g + 4, hy_g - 3)], cr_hi)
    cv.poly([(hx_g - 3, hy_g - 4), (hx_g - 1, hy_g - 8), (hx_g, hy_g - 4)], cr_lt)
    cv.hline(hx_g - 4, hx_g + 3, hy_g - 4, g_mid)
    cv.px(hx_g - 2, hy_g - 4, g_hi)
    cv.px(hx_g - 2, hy_g - 5, rb_lt)  # mini ruby crown dot

    # Curved golden eagle beak
    if frame == 3:  # open squawk!
        cv.poly([(hx_g - 5, hy_g - 1), (hx_g - 9, hy_g - 1), (hx_g - 6, hy_g + 1)], g_mid)
        cv.poly([(hx_g - 5, hy_g + 1), (hx_g - 8, hy_g + 3), (hx_g - 5, hy_g + 3)], g_dk)
        cv.px(hx_g - 6, hy_g + 1, rb_lt)
    else:
        cv.poly([(hx_g - 5, hy_g - 1), (hx_g - 9, hy_g + 1), (hx_g - 8, hy_g + 3), (hx_g - 5, hy_g + 2)], g_mid)
        cv.hline(hx_g - 8, hx_g - 5, hy_g, g_hi)
        cv.px(hx_g - 8, hy_g + 2, g_dk)

    # Expressive cheerful eyes!
    if frame == 3:
        cv.px(hx_g - 3, hy_g - 2, INK)
        cv.px(hx_g - 2, hy_g - 1, INK)
        cv.px(hx_g - 3, hy_g, INK)
    elif frame == 2:
        cv.rect(hx_g - 4, hy_g - 2, hx_g - 2, hy_g, INK)
        cv.px(hx_g - 4, hy_g - 2, cr_hi)
        cv.hline(hx_g - 4, hx_g - 1, hy_g - 3, g_dk)
        # Gleaming wind-swoop arc left!
        cv.line(2, by - 4, 5, by + 5, cr_hi)
        cv.star4(4, by + 1, 1, cr_hi, g_hi)
    else:
        # Happy bright sparkly eye + rosy cheek!
        cv.rect(hx_g - 4, hy_g - 2, hx_g - 2, hy_g, INK)
        cv.px(hx_g - 4, hy_g - 2, cr_hi)
        cv.px(hx_g - 1, hy_g + 1, hx("#f79e99"))

    out = add_outline(cv.to_image(), INK)
    return shift_to_ground(out, 33)


def gen_enemies_sheet_3() -> Image.Image:
    """144x144 RGBA sprite sheet (4 cols x 4 rows of 36x36)."""
    sheet = Image.new("RGBA", (144, 144), TRANSPARENT)
    builders = [_draw_astral_moth, _draw_starlight_golem, _draw_reef_lancer, _draw_cloud_griffin]
    for r, fn in enumerate(builders):
        for c in range(4):
            cell = fn(c)
            sheet.paste(cell, (c * 36, r * 36))
    return enforce_binary_alpha(sheet)


# =============================================================================
# 5. FINAL CHAPTER BOSSES (`bosses_sheet_3.png`, 144x108, 4x3 of 36x36)
#    Cols: 0: walkA | 1: walkB | 2: attack | 3: hurt  (Facing LEFT, y=33)
# =============================================================================

def _draw_astral_owl(frame: int) -> Image.Image:
    """r0: Grand Orbis — plump indigo constellation owl w/ round brass spectacles & moon wizard hat."""
    cv = PixelCanvas(36, 36)
    o_dk = hx("#221947")
    o_mid = hx("#392d73")
    o_lt = hx("#5c4da3")
    o_face = hx("#8f81d4")
    o_fhi = hx("#bfb5f0")
    hat_dk = hx("#2b1e5c")
    hat_mid = hx("#4e3894")
    hat_lt = hx("#795cc7")
    g_dk = hx("#8f5318")
    g_mid = hx("#e8a832")
    g_lt = hx("#ffdc66")
    g_hi = hx("#fffbe0")
    st_pink = hx("#f2b0ff")
    bk_c = hx("#f09b3a")

    bob = -1 if frame == 1 else 0
    lean = -2 if frame == 2 else (2 if frame == 3 else 0)
    cx = 19 + lean
    cy = 22 + bob

    # Golden-brown sturdy owl talons grounded strictly at y=32!
    step = 1 if frame == 1 else 0
    for side in (-1, 1):
        tx = cx + side * (4 + (step if side < 0 else -step)) - 1
        cv.rect(tx - 1, 29, tx + 1, 31, g_dk)
        cv.hline(tx - 3, tx + 2, 32, bk_c)
        cv.px(tx - 3, 32, g_lt)
        cv.px(tx, 32, g_hi)

    # Rear left-side outstretched starry wing
    if frame == 2:
        lw_pts = [(cx - 6, cy - 3), (cx - 14, cy - 9), (cx - 15, cy), (cx - 10, cy + 5), (cx - 6, cy + 2)]
    elif frame == 1:
        lw_pts = [(cx - 6, cy - 3), (cx - 14, cy - 6), (cx - 13, cy + 2), (cx - 6, cy + 4)]
    elif frame == 3:
        lw_pts = [(cx - 6, cy - 2), (cx - 13, cy - 8), (cx - 11, cy + 1), (cx - 6, cy + 3)]
    else:
        lw_pts = [(cx - 6, cy - 2), (cx - 13, cy - 2), (cx - 12, cy + 6), (cx - 6, cy + 5)]
    cv.poly(lw_pts, o_dk)
    cv.line(lw_pts[0][0], lw_pts[0][1], lw_pts[1][0], lw_pts[1][1], o_lt)
    cv.px(lw_pts[1][0] + 2, lw_pts[1][1] + 3, g_hi)
    cv.px(lw_pts[1][0] + 4, lw_pts[1][1] + 5, st_pink)

    # Foreground right-side outstretched constellation wing!
    if frame == 2:
        rw_pts = [(cx + 6, cy - 3), (cx + 15, cy - 9), (cx + 15, cy + 2), (cx + 9, cy + 6), (cx + 5, cy + 4)]
    elif frame == 1:
        rw_pts = [(cx + 5, cy - 2), (cx + 14, cy - 6), (cx + 14, cy + 3), (cx + 8, cy + 6), (cx + 5, cy + 4)]
    elif frame == 3:
        rw_pts = [(cx + 5, cy - 2), (cx + 13, cy - 7), (cx + 12, cy + 3), (cx + 6, cy + 5)]
    else:
        rw_pts = [(cx + 5, cy - 2), (cx + 14, cy - 1), (cx + 13, cy + 7), (cx + 8, cy + 8), (cx + 5, cy + 5)]
    cv.poly(rw_pts, o_dk)
    cv.poly([rw_pts[0], (rw_pts[1][0] - 1, rw_pts[1][1] + 1), (rw_pts[2][0] - 2, rw_pts[2][1] - 1), rw_pts[3]], o_mid)
    cv.line(rw_pts[0][0], rw_pts[0][1], rw_pts[1][0], rw_pts[1][1], o_lt)
    # Wing constellation stars
    cv.px(cx + 10, cy + (0 if frame == 0 else -2), g_hi)
    cv.px(cx + 12, cy + (3 if frame == 0 else 1), st_pink)
    cv.px(cx + 8, cy + 3, g_lt)

    # Plump majestic round owl belly & tail feathers
    cv.poly([(cx + 5, cy + 6), (cx + 11, cy + 7), (cx + 9, cy + 9), (cx + 4, cy + 8)], o_dk)
    cv.shaded_ellipse(cx, cy + 1, 8.6, 8.8, o_dk, o_mid, o_lt)
    # Fluffy lavender-blue feather ruff collar across upper chest
    for ox in range(-6, 6, 3):
        cv.circle(cx + ox, cy - 3, 2.0, o_face)
        cv.px(cx + ox, cy - 4, o_fhi)
    # Constellation lines & twinkling gold/violet stars across plump belly!
    cv.line(cx - 4, cy + 2, cx - 1, cy + 5, hx("#7c6bc4"))
    cv.line(cx - 1, cy + 5, cx + 3, cy + 3, hx("#7c6bc4"))
    cv.line(cx + 3, cy + 3, cx + 5, cy + 6, hx("#7c6bc4"))
    cv.star4(cx - 1, cy + 0, 1, g_hi, g_lt)
    cv.px(cx - 4, cy + 2, st_pink)
    cv.px(cx - 1, cy + 5, g_hi)
    cv.px(cx + 3, cy + 3, st_pink)
    cv.px(cx + 5, cy + 6, g_lt)
    cv.px(cx - 5, cy + 5, g_lt)

    # Round lavender-periwinkle owl head & facial disc (facing LEFT 3/4!)
    hx_o, hy_o = cx - 1, cy - 6
    cv.shaded_ellipse(hx_o, hy_o, 7.2, 5.4, o_mid, o_lt, o_face, o_fhi)
    # Facial heart-disc behind spectacles
    cv.ellipse(hx_o - 1, hy_o + 1, 5.6, 3.6, o_face)

    # HUGE ICONIC ROUND GOLDEN BRASS SPECTACLES w/ crisp dark-indigo inner glass ring!
    tilt_l = 1 if frame == 3 else 0
    tilt_r = -1 if frame == 3 else 0
    lx_e, ly_e = hx_o - 4, hy_o + tilt_l
    rx_e, ry_e = hx_o + 2, hy_o + tilt_r
    for ex, ey in ((lx_e, ly_e), (rx_e, ry_e)):
        cv.circle(ex, ey, 3.2, g_mid)
        cv.circle(ex, ey, 2.2, hx("#1e163d"))
        # Top-left bright gold brass rim gleam & bottom-right warm bronze shade
        cv.px(ex - 2, ey - 2, g_hi)
        cv.px(ex - 1, ey - 3, g_hi)
        cv.px(ex - 3, ey - 1, g_lt)
        cv.px(ex + 2, ey + 2, g_dk)
        # Expressive warm glowing owl eyes nested sharply inside dark spectacle glass!
        if frame == 3:  # hurt startled wide white eyes
            cv.circle(ex, ey, 1.4, hx("#ffffff"))
            cv.px(ex, ey, INK)
        elif frame == 2:  # radiant casting pale-gold eyes!
            cv.circle(ex, ey, 1.4, g_hi)
            cv.px(ex, ey, hx("#ffffff"))
        else:
            cv.circle(ex, ey, 1.4, g_hi)
            cv.px(ex - 1, ey, INK)
            cv.px(ex, ey, INK)
            cv.px(ex - 1, ey - 1, hx("#ffffff"))
    # Golden spectacle bridge & temple arm
    cv.hline(lx_e + 3, rx_e - 3, hy_o, g_hi)
    cv.hline(rx_e + 3, hx_o + 6, hy_o + tilt_r, g_mid)
    # Cute amber hooked beak nestled right between spectacles
    cv.poly([(hx_o - 2, hy_o + 2), (hx_o, hy_o + 2), (hx_o - 1, hy_o + 5)], bk_c)
    cv.px(hx_o - 2, hy_o + 2, g_hi)

    # TALL CROOKED CRESCENT-MOON STARRY WIZARD HAT (y>=2 so full #1c1420 top outline wraps!)
    hat_y = hy_o - 4 + (-1 if frame == 3 else 0)
    hat_tilt = 2 if frame == 3 else 0
    # Wide curving wizard hat brim
    cv.ellipse(hx_o + 1 + hat_tilt, hat_y, 11.2, 2.4, hat_dk)
    cv.hline(hx_o - 9 + hat_tilt, hx_o + 10 + hat_tilt, hat_y - 1, hat_lt)
    cv.hline(hx_o - 10 + hat_tilt, hx_o + 11 + hat_tilt, hat_y, hat_mid)
    # Tall crooked starry cone pointing up-right!
    cone = [
        (hx_o - 6 + hat_tilt, hat_y - 1),
        (hx_o + 1 + hat_tilt, max(2, hat_y - 10)),
        (hx_o + 9 + hat_tilt, max(3, hat_y - 8)),
        (hx_o + 11 + hat_tilt, max(6, hat_y - 4)),
        (hx_o + 6 + hat_tilt, hat_y - 1),
    ]
    cv.poly(cone, hat_mid)
    cv.line(hx_o - 5 + hat_tilt, hat_y - 2, hx_o + 1 + hat_tilt, max(2, hat_y - 9), hat_lt, thick=2)
    # Golden hatband
    cv.hline(hx_o - 6 + hat_tilt, hx_o + 6 + hat_tilt, hat_y - 2, g_mid)
    cv.hline(hx_o - 4 + hat_tilt, hx_o + 2 + hat_tilt, hat_y - 2, g_hi)
    # Bright GOLDEN CRESCENT MOON emblem on front of wizard hat!
    mx, my = hx_o - 1 + hat_tilt, max(4, hat_y - 6)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if math.hypot(dx, dy) <= 2.4 and math.hypot(dx - 1.3, dy) > 1.7:
                cv.px(mx + dx, my + dy, g_hi if dy <= 0 else g_lt)
    cv.px(mx + 3, my - 1, g_hi)
    # Dangling glowing 4-point star at the curled right hat tip!
    sx_t = min(33, hx_o + 11 + hat_tilt)
    sy_t = max(4, hat_y - 4 + (1 if frame == 1 else 0))
    cv.star4(sx_t, sy_t, 2, g_hi, g_lt)

    # ATTACK: Radiant golden-and-lavender STAR-BURST unleashed LEFT!
    if frame == 2:
        cv.star4(5, cy - 5, 4, g_hi, g_lt)
        cv.px(3, cy - 7, st_pink)
        cv.px(7, cy - 7, st_pink)
        cv.px(3, cy - 3, g_lt)
        cv.px(7, cy - 3, g_lt)
        cv.star4(9, cy + 1, 2, g_hi, st_pink)

    out = add_outline(cv.to_image(), INK)
    return shift_to_ground(out, 33)


def _draw_kraken_chef(frame: int) -> Image.Image:
    """r1: Kraken Chef — goofy googly-eyed violet octopus w/ puffy white toque, frying pan & spatula."""
    cv = PixelCanvas(36, 36)
    p_dk = hx("#4d207a")
    p_mid = hx("#7d3eb8")
    p_lt = hx("#a864e3")
    p_hi = hx("#deb5ff")
    suck = hx("#f0d4ff")
    tq_sh = hx("#9eb3cc")
    tq_mid = hx("#dce8f5")
    tq_hi = hx("#ffffff")
    pan_dk = hx("#4e5e73")
    pan_mid = hx("#92a6bd")
    pan_lt = hx("#d4e2f0")
    pan_hi = hx("#ffffff")
    wd = hx("#8f5830")
    g_hi = hx("#fff6bd")

    bob = -1 if frame == 1 else (1 if frame == 2 else 0)
    lean = -2 if frame == 2 else (2 if frame == 3 else 0)
    cx = 19 + lean
    cy = 20 + bob

    # 6 curling goofy purple tentacles grounded cleanly across y=32!
    sway = 2 if frame == 1 else 0
    tent_specs = [
        (cx - 8, 29, -1, 31 - (1 if frame == 1 else 0)),
        (cx - 5, 31, -1, 32),
        (cx - 1, 32, -1, 32),
        (cx + 3, 32, 1, 32),
        (cx + 7, 31, 1, 32),
        (cx + 10, 28, 1, 30),
    ]
    for i, (tx, ty, sdir, gy) in enumerate(tent_specs):
        ox = tx + (sway if i % 2 == 0 else -sway) // 2
        cv.line(cx + sdir * 2, cy + 4, ox, gy, p_mid, thick=3)
        cv.line(cx + sdir * 2 - 1, cy + 4, ox - 1, gy - 1, p_lt, thick=1)
        # Curled tentacle tip + cute lilac suction cups!
        cv.circle(ox + sdir * 2, gy - 2, 1.8, p_mid if i % 2 == 0 else p_dk)
        cv.px(ox + sdir * 2, gy - 3, p_lt)
        cv.px(ox, gy, suck)
        cv.px(ox + sdir, gy - 1, p_dk)

    # Rear right waving tentacle holding SLOTTED FISH-SPATULA!
    rx_a = min(31, cx + 11)
    ry_a = cy - 1 + (2 if frame == 1 else (-2 if frame == 3 else 0))
    cv.line(cx + 5, cy + 3, rx_a, ry_a + 2, p_mid, thick=2)
    cv.line(rx_a, ry_a + 1, rx_a + 1, ry_a - 4, wd, thick=1)
    # Slotted metal fish-spatula head!
    cv.rect(rx_a - 1, ry_a - 9, rx_a + 3, ry_a - 4, pan_lt)
    cv.vline(rx_a + 3, ry_a - 9, ry_a - 4, pan_mid)
    cv.px(rx_a, ry_a - 8, pan_dk)
    cv.px(rx_a + 2, ry_a - 8, pan_dk)
    cv.px(rx_a, ry_a - 6, pan_dk)
    cv.px(rx_a + 2, ry_a - 6, pan_dk)
    cv.hline(rx_a - 1, rx_a + 2, ry_a - 9, pan_hi)

    # Plump bulbous glossy violet octopus mantle head!
    cv.shaded_ellipse(cx, cy + 3, 7.6, 5.8, p_dk, p_mid, p_lt)
    cv.shaded_ellipse(cx, cy - 3, 6.8, 7.2, p_dk, p_mid, p_lt, p_hi)
    # Bright glossy cartoon octopus dome bubble highlights!
    cv.ellipse(cx - 2, cy - 7, 2.0, 1.2, p_hi)
    cv.px(cx + 3, cy - 6, p_hi)
    cv.circle(cx + 4, cy - 2, 1.0, p_dk)

    # TALL PUFFY PLEATED WHITE CHEF TOQUE HAT perched jauntily (complete top outline y>=1!)
    hx_t = cx + (2 if frame == 3 else 0)
    hy_t = max(10, cy - 9)
    # Pleated cylindrical chef band
    cv.rect(hx_t - 5, hy_t - 3, hx_t + 5, hy_t + 1, tq_mid)
    cv.hline(hx_t - 5, hx_t + 5, hy_t + 1, tq_sh)
    cv.vline(hx_t - 2, hy_t - 3, hy_t, tq_sh)
    cv.vline(hx_t + 2, hy_t - 3, hy_t, tq_sh)
    cv.hline(hx_t - 5, hx_t + 4, hy_t - 3, tq_hi)
    # Three big billowy white chef toque puffs (radius keeps top >= y=2!)
    cv.shaded_ellipse(hx_t - 4, max(5, hy_t - 4), 3.1, 2.6, tq_sh, tq_mid, tq_hi)
    cv.shaded_ellipse(hx_t + 4, max(5, hy_t - 4), 3.1, 2.6, tq_sh, tq_mid, tq_hi)
    cv.shaded_ellipse(hx_t, max(5, hy_t - 5), 3.6, 3.0, tq_sh, tq_mid, tq_hi)

    # HILARIOUS DISTINCT MISMATCHED GOOGLY EYES! (Crisp purple divider between them!)
    ex_l, ey_l = cx - 4, cy - 1
    ex_r, ey_r = cx + 2, cy - 1
    cv.circle(ex_l, ey_l, 2.4, p_dk)
    cv.circle(ex_l, ey_l, 1.9, tq_hi)
    cv.circle(ex_r, ey_r, 2.9, p_dk)
    cv.circle(ex_r, ey_r, 2.3, tq_hi)
    cv.vline(cx - 1, ey_l - 2, ey_l + 2, p_dk)
    cv.px(ex_r + 1, ey_r + 2, tq_sh)
    if frame == 3:  # cross-eyed bonked shock!
        cv.px(ex_l + 1, ey_l - 1, INK)
        cv.px(ex_r - 1, ey_r + 1, INK)
        cv.circle(cx - 1, cy + 3, 1.3, p_dk)
        cv.px(cx - 6, cy + 2, hx("#ff8fb8"))
    elif frame == 2:  # funny furious chef brows during PAN-BONK SLAM!
        cv.px(ex_l - 1, ey_l, INK)
        cv.px(ex_r - 1, ey_r, INK)
        cv.line(ex_l - 2, ey_l - 3, ex_l + 1, ey_l - 2, INK)
        cv.line(ex_r + 2, ey_r - 3, ex_r - 1, ey_r - 2, INK)
        cv.hline(cx - 4, cx + 1, cy + 3, INK)
    else:
        # Goofy mismatched googly pupils!
        cv.px(ex_l - 1, ey_l - (1 if frame == 1 else 0), INK)
        cv.rect(ex_r, ey_r + (1 if frame == 1 else 0), ex_r + 1, ey_r + (1 if frame == 1 else 0), INK)
        cv.px(cx - 2, cy + 3, p_dk)
        cv.px(cx - 1, cy + 3, p_dk)

    # FRONT LEFT TENTACLE WAVING GLEAMING SILVER FRYING PAN!
    if frame == 2:
        # DRAMATIC PAN-BONK SLAM down-left w/ motion swoosh arc & clang spark!
        cv.line(cx - 6, cy + 2, 10, 22, p_lt, thick=2)
        cv.line(10, 22, 7, 25, wd, thick=2)
        cv.shaded_ellipse(5, 28, 4.4, 3.6, pan_dk, pan_mid, pan_lt, pan_hi)
        cv.ellipse(5, 28, 2.8, 2.2, pan_mid)
        cv.px(3, 27, pan_hi)
        # Bold cartoon motion arc & golden *BONK* sparkles!
        cv.line(5, 13, 2, 18, pan_hi)
        cv.line(2, 18, 2, 23, g_hi)
        cv.star4(2, 31, 1, pan_hi, g_hi)
        cv.px(9, 12, g_hi)
    else:
        py_off = -3 if frame == 1 else (-4 if frame == 3 else 0)
        px_h = cx - 10
        py_h = cy + 2 + py_off
        cv.line(cx - 5, cy + 3, px_h + 1, py_h + 1, p_lt, thick=2)
        # Handle
        cv.line(px_h, py_h, px_h - 3, py_h - 4, wd, thick=2)
        # Gleaming round silver frying pan face!
        pcx = max(5, px_h - 4)
        pcy = max(8, py_h - 7)
        cv.shaded_ellipse(pcx, pcy, 4.2, 4.6, pan_dk, pan_mid, pan_lt, pan_hi)
        cv.ellipse(pcx, pcy, 2.6, 3.0, pan_mid)
        cv.line(pcx - 2, pcy - 2, pcx - 1, pcy - 3, pan_hi)
        cv.px(pcx + 1, pcy + 2, pan_dk)

    out = add_outline(cv.to_image(), INK)
    return shift_to_ground(out, 33)


def _draw_celestial_dragon(frame: int) -> Image.Image:
    """r2: Aurelion Whisker — majestic adorable fluffy golden-ivory sky dragon w/ curly cat whiskers, bell halo & fish-orb!"""
    cv = PixelCanvas(36, 36)
    dr_dk = hx("#b87c2b")
    dr_mid = hx("#f0c165")
    dr_lt = hx("#fde5a4")
    dr_hi = hx("#fffbe8")
    mane_sh = hx("#e8cc92")
    mane_lt = hx("#fff6d9")
    mane_hi = hx("#ffffff")
    ant_dk = hx("#5c3620")
    ant_lt = hx("#945b36")
    g_dk = hx("#965514")
    g_mid = hx("#f2b12e")
    g_lt = hx("#ffe266")
    g_hi = hx("#fffce0")
    orb_org = hx("#e88420")
    nose_pk = hx("#f08a8c")

    bob = -1 if frame == 1 else 0
    lean = -2 if frame == 2 else (2 if frame == 3 else 0)
    cx = 18 + lean
    cy = 20 + bob

    # Floating glowing GOLDEN OVAL HALO + orbiting miniature JINGLE BELLS (halo y>=3 so outline >=1!)
    halo_y = max(3, 4 + bob + (1 if frame == 3 else 0))
    halo_x = cx - 2 + (2 if frame == 3 else 0)
    cv.ellipse(halo_x, halo_y, 5.2, 1.4, g_mid)
    cv.hline(halo_x - 4, halo_x + 4, halo_y - 1, g_hi)
    cv.ellipse(halo_x, halo_y, 3.0, 0.6, TRANSPARENT)
    # Two tiny orbiting golden jingle-bells flanking mane!
    b1_y = 10 + (0 if frame % 2 == 0 else -1)
    b2_y = 9 + (0 if frame % 2 == 0 else 1)
    cv.circle(max(3, cx - 10), b1_y, 1.6, g_mid)
    cv.px(max(3, cx - 10), b1_y - 1, g_hi)
    cv.circle(min(32, cx + 8), b2_y, 1.6, g_mid)
    cv.px(min(32, cx + 8), b2_y - 1, g_hi)

    # S-curved plump serpentine golden eastern dragon body w/ crisp honey-gold coil shading!
    cv.shaded_ellipse(cx + 8, cy + 2, 5.8, 7.6, dr_dk, dr_mid, dr_lt)
    # Deep amber S-loop inner shadow recess so coiled tail reads instantly!
    cv.ellipse(cx + 6, cy + 1, 2.3, 4.1, ant_lt)
    cv.ellipse(cx + 5, cy + 1, 1.2, 2.8, dr_dk)
    # Cream scalloped dorsal spine crest along dragon coil
    for dy_c in (-4, -1, 2, 5):
        cv.circle(cx + 12, cy + dy_c, 1.5, mane_lt)
        cv.px(cx + 11, cy + dy_c, dr_dk)
        cv.px(cx + 13, cy + dy_c, mane_hi)
    # Fluffy flame-tuft tail sweeping up right!
    tx_t = min(33, cx + 13)
    ty_t = cy + 6 + (-2 if frame == 1 else 0)
    cv.poly([(cx + 10, cy + 8), (tx_t, ty_t), (tx_t - 1, ty_t - 5), (cx + 10, cy + 5)], mane_lt)
    cv.px(tx_t - 1, ty_t - 4, mane_hi)

    # Lower coiled belly firmly seated at y=31..32 + cute TINY FLUFFY PAWS grounded strictly at y=32!
    cv.shaded_ellipse(cx + 2, 27, 8.6, 5.2, dr_dk, dr_mid, dr_lt)
    # Crisp warm amber rim under belly & pale ivory segmented dragon scales
    cv.ellipse(cx + 1, 29, 6.4, 2.4, dr_hi)
    cv.hline(cx - 4, cx + 6, 26, dr_dk)
    for bx_s in range(cx - 4, cx + 6, 3):
        cv.vline(bx_s, 28, 30, dr_mid)
    # Cute tiny stubby dragon paws firmly grounded at y=32!
    p_shift = 1 if frame == 1 else 0
    for px_p in (cx - 3 - p_shift, cx + 3 + p_shift, cx + 8):
        cv.rect(px_p - 1, 29, px_p + 1, 32, dr_mid)
        cv.px(px_p - 1, 32, mane_hi)
        cv.px(px_p + 1, 32, dr_dk)

    # Lush FLUFFY CREAM LION-MANE RUFF w/ warm golden-amber edge separation!
    hx_d, hy_d = cx - 3, cy - 5
    mane_puffs = [
        (-5, -2, 3.2), (-5, 2, 3.2), (-2, 4, 3.4), (2, 4, 3.4),
        (5, 2, 3.5), (6, -2, 3.4), (4, -5, 3.2), (0, -5, 3.2), (-3, -5, 2.8),
    ]
    for ox, oy, mr in mane_puffs:
        cv.circle(hx_d + ox, hy_d + oy + 1, mr, dr_dk)
    for ox, oy, mr in mane_puffs:
        cv.shaded_ellipse(hx_d + ox, hy_d + oy, mr, mr, mane_sh, mane_lt, mane_hi)

    # Stubby warm brown branching dragon antlers!
    cv.line(hx_d - 2, hy_d - 5, hx_d - 4, max(3, hy_d - 10), ant_dk, thick=1)
    cv.px(hx_d - 3, max(4, hy_d - 8), ant_lt)
    cv.line(hx_d + 2, hy_d - 5, hx_d + 5, max(3, hy_d - 10), ant_dk, thick=1)
    cv.px(hx_d + 4, max(4, hy_d - 8), ant_lt)
    cv.px(hx_d + 3, max(5, hy_d - 9), ant_lt)

    # Cute fluffy golden cat-dragon ears peeking out of mane
    cv.poly([(hx_d - 4, hy_d - 3), (hx_d - 5, hy_d - 7), (hx_d - 1, hy_d - 4)], dr_lt)
    cv.poly([(hx_d + 2, hy_d - 3), (hx_d + 5, hy_d - 7), (hx_d + 5, hy_d - 2)], dr_lt)
    cv.px(hx_d + 4, hy_d - 5, nose_pk)

    # Adorable round sunlit golden cat-dragon face!
    cv.shaded_ellipse(hx_d - 1, hy_d, 5.2, 4.4, dr_mid, dr_lt, dr_hi)
    # Soft snout muzzle
    cv.ellipse(hx_d - 4, hy_d + 1, 2.6, 1.9, dr_hi)
    cv.px(hx_d - 5, hy_d + 0, nose_pk)  # boopable pink cat nose!

    # Super expressive happy squinting cat-dragon eyes & smile!
    if frame == 3:  # hurt adorable pinched > < & tiny 'o' mouth!
        cv.px(hx_d - 4, hy_d - 2, INK)
        cv.px(hx_d - 3, hy_d - 1, INK)
        cv.px(hx_d - 4, hy_d, INK)
        cv.px(hx_d + 1, hy_d - 2, INK)
        cv.px(hx_d, hy_d - 1, INK)
        cv.px(hx_d + 1, hy_d, INK)
        cv.circle(hx_d - 3, hy_d + 2, 1.1, hx("#b84452"))
    elif frame == 2:  # joyful triumphant blessing roar!
        cv.hline(hx_d - 4, hx_d - 2, hy_d - 2, INK)
        cv.px(hx_d - 3, hy_d - 3, INK)
        cv.hline(hx_d, hx_d + 2, hy_d - 2, INK)
        cv.px(hx_d + 1, hy_d - 3, INK)
        cv.rect(hx_d - 5, hy_d + 1, hx_d - 2, hy_d + 3, hx("#c94b5a"))
        cv.px(hx_d - 4, hy_d + 3, nose_pk)
    else:
        # Sweet happy `^ ^` squinting crescent smile!
        cv.px(hx_d - 4, hy_d - 1, INK)
        cv.px(hx_d - 3, hy_d - 2, INK)
        cv.px(hx_d - 2, hy_d - 1, INK)
        cv.px(hx_d, hy_d - 1, INK)
        cv.px(hx_d + 1, hy_d - 2, INK)
        cv.px(hx_d + 2, hy_d - 1, INK)
        cv.hline(hx_d - 4, hx_d - 2, hy_d + 2, hx("#b84452"))
        cv.px(hx_d + 2, hy_d + 1, nose_pk)  # rosy cheek

    # Iconic LONG CURLY CAT WHISKERS!
    wy = hy_d + 1 + (-1 if frame == 3 else 0)
    # Left long outward curly whisker
    cv.hline(max(2, hx_d - 9), hx_d - 6, wy, ant_lt)
    cv.px(max(2, hx_d - 10), wy - 1, ant_dk)
    cv.px(max(2, hx_d - 9), wy - 2, ant_lt)
    # Right curling cheek whisker
    cv.hline(hx_d - 1, hx_d + 3, wy + 1, ant_lt)
    cv.px(hx_d + 4, wy, ant_dk)
    cv.px(hx_d + 3, wy - 1, ant_lt)

    # Front tiny fluffy paws cradling GLOWING GOLDEN FISH-ORB!
    if frame == 2:
        ox_o, oy_o = 6, cy + 1
        cv.circle(ox_o, oy_o, 4.6, g_lt)
        cv.circle(ox_o, oy_o, 3.4, g_hi)
        # Radiant tiny golden fish silhouette inside orb!
        cv.hline(ox_o - 2, ox_o + 1, oy_o, orb_org)
        cv.px(ox_o, oy_o - 1, orb_org)
        cv.px(ox_o + 2, oy_o - 1, orb_org)
        cv.px(ox_o + 2, oy_o + 1, orb_org)
        # Golden blessing burst sparkles around orb!
        cv.star4(ox_o - 4, oy_o - 4, 1, mane_hi, g_lt)
        cv.star4(ox_o + 2, oy_o - 6, 1, mane_hi, g_lt)
        cv.star4(ox_o - 3, oy_o + 5, 1, mane_hi, g_lt)
        cv.rect(cx - 8, cy, cx - 5, cy + 2, dr_hi)
    else:
        ox_o, oy_o = cx - 7, cy + 2 + (0 if frame == 0 else -1)
        cv.circle(ox_o, oy_o, 3.6, g_mid)
        cv.circle(ox_o, oy_o, 2.7, g_lt)
        cv.circle(ox_o, oy_o, 1.8, g_hi)
        # Tiny orange-gold pixel fish inside the orb!
        cv.hline(ox_o - 1, ox_o + 1, oy_o, orb_org)
        cv.px(ox_o + 2, oy_o - 1, orb_org)
        cv.px(ox_o + 2, oy_o + 1, orb_org)
        # Cute front paws gently hugging orb sides!
        cv.rect(ox_o + 2, oy_o, ox_o + 4, oy_o + 2, dr_hi)
        cv.px(ox_o - 3, oy_o + 1, dr_lt)

    out = add_outline(cv.to_image(), INK)
    return shift_to_ground(out, 33)


def gen_bosses_sheet_3() -> Image.Image:
    """144x108 RGBA sprite sheet (4 cols x 3 rows of 36x36)."""
    sheet = Image.new("RGBA", (144, 108), TRANSPARENT)
    builders = [_draw_astral_owl, _draw_kraken_chef, _draw_celestial_dragon]
    for r, fn in enumerate(builders):
        for c in range(4):
            cell = fn(c)
            sheet.paste(cell, (c * 36, r * 36))
    return enforce_binary_alpha(sheet)


# =============================================================================
# 6. BOSS DIALOGUE PORTRAITS (`boss_portraits_3.png`, 96x32, 3x 32x32, flat y=29)
# =============================================================================

def _finalize_portrait(cv: PixelCanvas) -> Image.Image:
    """Clip bottom to y<=28, add crisp 1px #1c1420 outline so flat bust base lands strictly at y=29!"""
    cv.arr[29:, :, :] = 0
    cv.arr[0, :, :] = 0
    cv.arr[:, 0, :] = 0
    cv.arr[:, 31, :] = 0
    out = add_outline(cv.to_image(), INK)
    arr = np.array(out, dtype=np.uint8)
    arr[30:, :, :] = 0
    return Image.fromarray(arr, mode="RGBA")


def _draw_portrait_orbis() -> Image.Image:
    """Frame 0: Grand Orbis — close-up owl spectacles + crescent-moon starry wizard hat (flat y=29)."""
    cv = PixelCanvas(32, 32)
    o_dk = hx("#221947")
    o_mid = hx("#392d73")
    o_lt = hx("#5c4da3")
    o_face = hx("#8f81d4")
    o_fhi = hx("#c7bef5")
    hat_dk = hx("#2b1e5c")
    hat_mid = hx("#4e3894")
    hat_lt = hx("#7d60cf")
    g_dk = hx("#8f5318")
    g_mid = hx("#e8a832")
    g_lt = hx("#ffdc66")
    g_hi = hx("#fffbe0")
    st_pk = hx("#f2b0ff")

    # Plump indigo starry bust filling flat bottom y=28 (outline y=29, wide ~22px base!)
    cv.poly([(5, 29), (6, 21), (24, 21), (26, 29)], o_dk)
    cv.poly([(6, 29), (7, 22), (23, 22), (24, 29)], o_mid)
    # Lavender ruffled chest collar
    for ox in range(8, 23, 3):
        cv.circle(ox, 22, 2.2, o_face)
        cv.px(ox, 21, o_fhi)
    # Constellation stars across chest
    cv.line(9, 25, 14, 27, hx("#7c6bc4"))
    cv.line(14, 27, 20, 25, hx("#7c6bc4"))
    cv.star4(15, 24, 1, g_hi, g_lt)
    cv.px(9, 25, st_pk)
    cv.px(14, 27, g_hi)
    cv.px(20, 25, st_pk)
    cv.px(22, 27, g_lt)

    # Big round expressive owl head (facing slightly LEFT 3/4)
    cv.shaded_ellipse(15, 17, 9.2, 6.2, o_mid, o_lt, o_face, o_fhi)
    cv.ellipse(14, 18, 7.6, 4.4, o_face)

    # HUGE ROUND GOLDEN BRASS SPECTACLES w/ sharp dark-indigo inner glass ring!
    for ex, ey in ((10, 17), (18, 17)):
        cv.circle(ex, ey, 3.9, g_mid)
        cv.circle(ex, ey, 2.8, hx("#1e163d"))
        cv.px(ex - 2, ey - 3, g_hi)
        cv.px(ex - 1, ey - 3, g_hi)
        cv.px(ex - 3, ey - 2, g_lt)
        cv.px(ex + 2, ey + 3, g_dk)
        # Warm glowing cream-gold owl eye sharply framed inside dark glass!
        cv.circle(ex, ey, 1.9, g_hi)
        cv.rect(ex - 1, ey - 1, ex, ey + 1, INK)
        cv.px(ex - 1, ey - 1, hx("#ffffff"))
        cv.px(ex + 1, ey + 1, g_lt)
    # Spectacle bridge & side brass arm
    cv.hline(13, 15, 17, g_hi)
    cv.hline(22, 24, 17, g_mid)
    # Hooked amber beak
    cv.poly([(12, 19), (15, 19), (13, 22)], hx("#f09b3a"))
    cv.px(13, 19, g_hi)
    cv.px(13, 22, g_dk)

    # Tall crooked starry CRESCENT-MOON WIZARD HAT!
    # Wide brim
    cv.ellipse(15, 12, 12.2, 2.4, hat_dk)
    cv.hline(4, 26, 11, hat_lt)
    cv.hline(3, 27, 12, hat_mid)
    # Crooked cone peaking at y=2!
    cv.poly([(8, 11), (15, 2), (24, 3), (27, 8), (22, 11)], hat_mid)
    cv.line(9, 10, 15, 3, hat_lt, thick=2)
    # Gold hatband
    cv.hline(8, 22, 10, g_mid)
    cv.hline(9, 18, 10, g_hi)
    # Bright golden crescent moon right on the front!
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if math.hypot(dx, dy) <= 2.5 and math.hypot(dx - 1.3, dy) > 1.7:
                cv.px(14 + dx, 6 + dy, g_hi if dy <= 0 else g_lt)
    cv.px(18, 5, g_hi)
    cv.px(11, 7, st_pk)
    # Dangling glowing mini star at hat tip
    cv.star4(27, 8, 2, g_hi, g_lt)

    return _finalize_portrait(cv)


def _draw_portrait_kraken() -> Image.Image:
    """Frame 1: Kraken Chef — googly eyes + tall white toque + mini frying pan peek (flat y=29)."""
    cv = PixelCanvas(32, 32)
    p_dk = hx("#4d207a")
    p_mid = hx("#7d3eb8")
    p_lt = hx("#a864e3")
    p_hi = hx("#e2bdff")
    suck = hx("#f2d9ff")
    tq_sh = hx("#9eb3cc")
    tq_mid = hx("#dce8f5")
    tq_hi = hx("#ffffff")
    pan_dk = hx("#4e5e73")
    pan_mid = hx("#92a6bd")
    pan_lt = hx("#d4e2f0")
    wd = hx("#8f5830")

    # Curling purple shoulder tentacles flat across y=28 (wide ~23px base!)
    cv.poly([(6, 29), (7, 22), (26, 22), (28, 29)], p_dk)
    cv.poly([(8, 29), (9, 21), (25, 21), (26, 29)], p_mid)
    for tx in (10, 14, 18, 22, 25):
        cv.vline(tx, 24, 28, p_lt)
        cv.px(tx + 1, 27, suck)
    cv.circle(26, 24, 2.2, p_mid)
    cv.px(26, 23, p_lt)

    # Bulbous glossy violet octopus head
    cv.shaded_ellipse(18, 18, 8.2, 8.0, p_dk, p_mid, p_lt, p_hi)
    # Big shiny bubble highlight on forehead
    cv.ellipse(15, 13, 2.4, 1.3, p_hi)
    cv.px(22, 14, p_hi)

    # Tall puffy pleated WHITE CHEF TOQUE HAT!
    cv.rect(12, 8, 23, 12, tq_mid)
    cv.hline(12, 23, 12, tq_sh)
    cv.vline(15, 8, 11, tq_sh)
    cv.vline(19, 8, 11, tq_sh)
    cv.hline(12, 22, 8, tq_hi)
    cv.shaded_ellipse(13, 6, 3.8, 3.2, tq_sh, tq_mid, tq_hi)
    cv.shaded_ellipse(23, 6, 3.8, 3.2, tq_sh, tq_mid, tq_hi)
    cv.shaded_ellipse(18, 5, 4.5, 3.8, tq_sh, tq_mid, tq_hi)

    # Goofy oversized DISTINCT mismatched GOOGLY EYES!
    cv.circle(13, 19, 3.2, p_dk)
    cv.circle(13, 19, 2.5, tq_hi)
    cv.circle(21, 19, 3.7, p_dk)
    cv.circle(21, 19, 3.0, tq_hi)
    cv.vline(16, 16, 22, p_dk)
    cv.px(14, 21, tq_sh)
    cv.px(22, 22, tq_sh)
    # Intentionally wacky mismatched pupils!
    cv.rect(11, 18, 12, 19, INK)
    cv.rect(20, 19, 21, 20, INK)
    cv.px(11, 18, tq_hi)
    cv.px(20, 19, tq_hi)
    # Derpy cheerful tiny smile
    cv.hline(14, 17, 24, p_dk)
    cv.px(13, 23, p_dk)

    # Cheeky MINI FRYING PAN peeking up on the left side!
    cv.line(7, 28, 7, 22, wd, thick=2)
    cv.shaded_ellipse(6, 17, 4.3, 4.8, pan_dk, pan_mid, pan_lt, tq_hi)
    cv.ellipse(6, 17, 2.6, 3.1, pan_mid)
    cv.line(4, 15, 5, 14, tq_hi)
    cv.px(7, 19, pan_dk)
    # Tiny purple tentacle tip gripping the pan handle
    cv.rect(6, 25, 9, 27, p_lt)
    cv.px(8, 27, p_dk)

    return _finalize_portrait(cv)


def _draw_portrait_aurelion() -> Image.Image:
    """Frame 2: Aurelion Whisker — fluffy smiling golden cat-dragon w/ curly whiskers & mini gold halo (flat y=29)."""
    cv = PixelCanvas(32, 32)
    dr_dk = hx("#b87c2b")
    dr_mid = hx("#f0c165")
    dr_lt = hx("#fde5a4")
    dr_hi = hx("#fffbe8")
    mane_sh = hx("#e6c88e")
    mane_lt = hx("#fff6d9")
    mane_hi = hx("#ffffff")
    ant_dk = hx("#5c3620")
    ant_lt = hx("#945b36")
    g_mid = hx("#f2b12e")
    g_lt = hx("#ffe266")
    g_hi = hx("#fffce0")
    nose_pk = hx("#f08a8c")

    # MINI FLOATING GOLDEN HALO perched above head!
    cv.ellipse(16, 4, 6.2, 1.8, g_mid)
    cv.hline(11, 21, 3, g_hi)
    cv.ellipse(16, 4, 3.6, 0.7, TRANSPARENT)
    # Tiny floating golden jingle-bell glimmer flanking halo!
    cv.circle(6, 8, 1.8, g_mid)
    cv.px(5, 7, g_hi)
    cv.circle(26, 9, 1.8, g_mid)
    cv.px(25, 8, g_hi)

    # Golden dragon neck/chest bust flat across y=28 (wide ~24px base!)
    cv.poly([(4, 29), (6, 22), (26, 22), (28, 29)], dr_mid)
    cv.poly([(6, 29), (8, 23), (24, 23), (25, 29)], dr_lt)
    cv.poly([(10, 29), (11, 24), (20, 24), (21, 29)], dr_hi)
    # Mini glowing golden fish-orb peeking right at lower chest center!
    cv.circle(13, 27, 3.0, g_lt)
    cv.circle(13, 27, 2.0, g_hi)
    cv.hline(11, 14, 27, hx("#e88420"))

    # Lush spiky FLUFFY CREAM LION-MANE RUFF w/ warm golden-amber shadow lip!
    puffs = [
        (8, 16, 4.0), (8, 21, 4.2), (12, 23, 4.2), (17, 23, 4.4),
        (22, 21, 4.4), (24, 16, 4.2), (22, 11, 3.8), (16, 10, 4.0), (11, 11, 3.6),
    ]
    for px_m, py_m, mr in puffs:
        cv.circle(px_m, py_m + 1, mr, dr_dk)
    for px_m, py_m, mr in puffs:
        cv.shaded_ellipse(px_m, py_m, mr, mr, mane_sh, mane_lt, mane_hi)

    # Warm brown dragon antlers rising behind ears
    cv.line(12, 10, 10, 5, ant_dk, thick=2)
    cv.px(11, 7, ant_lt)
    cv.line(20, 10, 23, 5, ant_dk, thick=2)
    cv.px(21, 7, ant_lt)
    cv.px(20, 6, ant_lt)

    # Cute fluffy golden dragon-cat ears
    cv.poly([(9, 12), (8, 8), (12, 10)], dr_lt)
    cv.poly([(20, 11), (24, 8), (24, 13)], dr_lt)
    cv.px(22, 10, nose_pk)

    # Big warm smiling golden-ivory cat-dragon face (3/4 LEFT)!
    cv.shaded_ellipse(15, 16, 6.8, 5.6, dr_mid, dr_lt, dr_hi)
    # Plump pale cream muzzle
    cv.ellipse(12, 18, 3.6, 2.5, dr_hi)
    # Boopable rosy pink cat nose
    cv.hline(10, 12, 17, nose_pk)
    cv.px(11, 18, hx("#d6656c"))

    # Adorable happy `^ ^` squinting crescent eyes!
    cv.px(10, 15, INK)
    cv.hline(11, 12, 14, INK)
    cv.px(13, 15, INK)
    cv.px(16, 15, INK)
    cv.hline(17, 18, 14, INK)
    cv.px(19, 15, INK)
    # Soft rosy cheek blush
    cv.hline(19, 20, 17, nose_pk)
    # Cheerful happy open cat smile!
    cv.hline(11, 15, 19, hx("#a83846"))
    cv.hline(12, 14, 20, nose_pk)

    # Iconic LONG CURLY CAT WHISKERS swooping joyfully!
    # Left long curly whisker reaching out to x=2!
    cv.hline(4, 10, 18, ant_lt)
    cv.px(3, 17, ant_dk)
    cv.px(3, 16, ant_lt)
    cv.px(4, 15, ant_lt)
    cv.px(5, 16, ant_dk)
    # Right curling cheek whisker
    cv.hline(15, 21, 19, ant_lt)
    cv.px(22, 18, ant_dk)
    cv.px(22, 17, ant_lt)
    cv.px(21, 16, ant_lt)

    return _finalize_portrait(cv)


def gen_boss_portraits_3() -> Image.Image:
    """96x32 RGBA boss portraits strip (3x 32x32, flat bottom grounded at y=29)."""
    strip = Image.new("RGBA", (96, 32), TRANSPARENT)
    for i, fn in enumerate((_draw_portrait_orbis, _draw_portrait_kraken, _draw_portrait_aurelion)):
        strip.paste(fn(), (i * 32, 0))
    return enforce_binary_alpha(strip)


# =============================================================================
# 7. STORY CARD PROCESSING (EXACT 16:9 CENTER-CROP, LANCZOS + MILD UNSHARP)
# =============================================================================

def center_crop_16_9(img: Image.Image) -> Image.Image:
    w, h = img.size
    target = 16.0 / 9.0
    cur = w / float(h)
    if cur > target + 1e-4:
        nw = int(round(h * target))
        left = (w - nw) // 2
        return img.crop((left, 0, left + nw, h))
    if cur < target - 1e-4:
        nh = int(round(w / target))
        top = (h - nh) // 2
        return img.crop((0, top, w, top + nh))
    return img


def process_story_cards() -> None:
    ART_DIR.mkdir(parents=True, exist_ok=True)
    for src_path, stem in STORY_SOURCES:
        if not src_path.exists():
            print(f"  [WARN] Source story card missing (skipping): {src_path}")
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
        print(f"  [CARD] {stem}: {raw.size} -> crop {cropped.size} -> {sd_path.name} {sd.size}, {hd_path.name} {hd.size}")


# =============================================================================
# 8. STRICT VERIFICATION & CONTACT SHEET (`artifacts/sprint16_preview.png`)
# =============================================================================

def verify_all() -> None:
    rgba_specs: List[Tuple[Path, Tuple[int, int]]] = [
        (BG_DIR / "bg_ch8_far.png", (480, 150)),
        (BG_DIR / "bg_ch8_mid.png", (480, 130)),
        (BG_DIR / "bg_ch8_road.png", (480, 72)),
        (BG_DIR / "bg_ch9_far.png", (480, 150)),
        (BG_DIR / "bg_ch9_mid.png", (480, 130)),
        (BG_DIR / "bg_ch9_road.png", (480, 72)),
        (BG_DIR / "bg_ch10_far.png", (480, 150)),
        (BG_DIR / "bg_ch10_mid.png", (480, 130)),
        (BG_DIR / "bg_ch10_road.png", (480, 72)),
        (SPRITES_DIR / "enemies_sheet_3.png", (144, 144)),
        (SPRITES_DIR / "bosses_sheet_3.png", (144, 108)),
        (SPRITES_DIR / "boss_portraits_3.png", (96, 32)),
    ]
    for path, exp_size in rgba_specs:
        assert path.exists(), f"Missing {path}"
        im = Image.open(path)
        assert im.mode == "RGBA", f"{path.name}: expected RGBA, got {im.mode}"
        assert im.size == exp_size, f"{path.name}: expected {exp_size}, got {im.size}"
        a = np.array(im, dtype=np.uint8)[:, :, 3]
        uniq = set(np.unique(a).tolist())
        assert uniq.issubset({0, 255}), f"{path.name}: non-binary alpha! unique={sorted(uniq)}"
        extra = ""
        if path.name.endswith("_road.png"):
            assert int((a == 255).sum()) == 480 * 72, f"{path.name}: road must be 100% opaque!"
            extra = " (100% opaque)"
        elif path.name.endswith("_far.png") or path.name.endswith("_mid.png"):
            top_op = int((a[0, :] > 0).sum())
            bot_op = int((a[-1, :] > 0).sum())
            assert bot_op == 480, f"{path.name}: bottom row must be 100% opaque (got {bot_op})"
            extra = f" (top_op={top_op}, bot_op={bot_op})"
        print(f"  [OK] {path.relative_to(ROOT)}  {im.size} RGBA  alpha={sorted(uniq)}{extra}")

    # Grounding checks on enemies_sheet_3 & bosses_sheet_3 (strict y=33 bottom!)
    for sname, rows in (("enemies_sheet_3.png", 4), ("bosses_sheet_3.png", 3)):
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

    # Portrait flat bottom checks at y=29
    parr = np.array(Image.open(SPRITES_DIR / "boss_portraits_3.png"), dtype=np.uint8)
    for c in range(3):
        sub = parr[:, c * 32 : (c + 1) * 32, 3]
        ys = np.where(sub.max(axis=1) > 0)[0]
        assert int(ys[-1]) == 29, f"boss_portraits_3 col {c} bottom y={ys[-1]} (expected 29)"
        bot_w = int((sub[29, :] == 255).sum())
        assert bot_w >= 16, f"boss_portraits_3 col {c} bottom width too narrow: {bot_w}"
        print(f"       boss_portraits_3 frame {c}: y=[{int(ys[0])}..{int(ys[-1])}], flat_base_w={bot_w}px")

    # Story card checks
    for stem in ("story_ch8_starlight", "story_ch9_coral", "story_ch10_sky"):
        for suf, sz in (("", (480, 270)), ("_hd", (960, 540))):
            p = ART_DIR / f"{stem}{suf}.png"
            assert p.exists(), f"Missing story card {p}"
            im = Image.open(p)
            assert im.mode == "RGB", f"{p.name}: expected RGB, got {im.mode}"
            assert im.size == sz, f"{p.name}: expected {sz}, got {im.size}"
            print(f"  [OK] {p.relative_to(ROOT)}  {im.size} RGB")


def _make_preview_sky(preset: str, w: int = 480, h: int = 210) -> Image.Image:
    cv = PixelCanvas(w, h)
    if preset == "starlight":
        ramp = [hx("#171133"), hx("#281d52"), hx("#45306e"), hx("#7a4d86"), hx("#c27b90"), hx("#f0ae88")]
    elif preset == "coral":
        ramp = [hx("#084d5c"), hx("#0d6c7a"), hx("#168e98"), hx("#22adaf"), hx("#36c7c0")]
    else:  # sky palace
        ramp = [hx("#e07458"), hx("#f09869"), hx("#f9be7d"), hx("#fde2a2"), hx("#fff6cc")]
    for y in range(h):
        t = y / float(max(1, h - 1))
        for x in range(w):
            cv.px(x, y, pick_dither(t, ramp, x, y))
    return cv.to_image()


def build_preview() -> Path:
    """Build artifacts/sprint16_preview.png with Ch.8-10 composites, +240px seams, 3x sprites, portraits & cards."""
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    pad = 16
    hdr = 20
    panel_w, panel_h = 480, 270
    row_h = hdr + panel_h + 14

    canvas_w = pad * 3 + panel_w * 2  # 1008px
    sprites_band_h = 528
    # 3 story cards scaled cleanly to 314x177 side-by-side inside 976px!
    card_w, card_h = 314, 177
    cards_band_h = hdr + card_h + 16
    canvas_h = pad + row_h * 3 + sprites_band_h + cards_band_h + pad

    sheet = Image.new("RGBA", (canvas_w, canvas_h), (24, 18, 28, 255))
    draw = ImageDraw.Draw(sheet)

    en3 = Image.open(SPRITES_DIR / "enemies_sheet_3.png").convert("RGBA")
    bs3 = Image.open(SPRITES_DIR / "bosses_sheet_3.png").convert("RGBA")
    bp3 = Image.open(SPRITES_DIR / "boss_portraits_3.png").convert("RGBA")

    mochi = None
    cats_path = SPRITES_DIR / "cats_sheet.png"
    if cats_path.exists():
        cats_im = Image.open(cats_path).convert("RGBA")
        if cats_im.width >= 32 and cats_im.height >= 32:
            mochi = cats_im.crop((0, 0, 32, 32))

    def composite_ch(ch_id: int, preset: str, shift: int, show_actors: bool) -> Image.Image:
        frame = Image.new("RGBA", (480, 270), (24, 18, 28, 255))
        frame.alpha_composite(_make_preview_sky(preset, 480, 210), (0, 0))
        far = Image.open(BG_DIR / f"bg_ch{ch_id}_far.png").convert("RGBA")
        mid = Image.open(BG_DIR / f"bg_ch{ch_id}_mid.png").convert("RGBA")
        road = Image.open(BG_DIR / f"bg_ch{ch_id}_road.png").convert("RGBA")
        if shift:
            far = roll_x(far, shift)
            mid = roll_x(mid, shift)
            road = roll_x(road, shift)
        # Exact BattleScene.ts placement (GROUND_Y=200): far=57, mid=79, road=198
        frame.alpha_composite(far, (0, 57))
        frame.alpha_composite(mid, (0, 79))
        frame.alpha_composite(road, (0, 198))
        if show_actors:
            if mochi is not None:
                frame.alpha_composite(mochi, (96, 174))
            if ch_id == 8:
                frame.alpha_composite(en3.crop((0, 0, 36, 36)), (226, 169))
                frame.alpha_composite(en3.crop((0, 36, 36, 72)), (284, 169))
                frame.alpha_composite(bs3.crop((0, 0, 36, 36)), (354, 169))
            elif ch_id == 9:
                frame.alpha_composite(en3.crop((0, 72, 36, 108)), (256, 169))
                frame.alpha_composite(en3.crop((72, 72, 108, 108)), (306, 169))
                frame.alpha_composite(bs3.crop((0, 36, 36, 72)), (364, 169))
            else:
                frame.alpha_composite(en3.crop((0, 108, 36, 144)), (248, 169))
                frame.alpha_composite(en3.crop((36, 108, 72, 144)), (300, 169))
                frame.alpha_composite(bs3.crop((0, 72, 36, 108)), (360, 169))
        return frame

    chapters = [
        (8, "CH.8 STARLIGHT RUIN [0px + Mochi / Moth / Golem / Grand Orbis @ GROUND_Y=200]", "starlight"),
        (9, "CH.9 CORAL CITADEL [0px + Mochi / Reef Lancer / Kraken Chef @ GROUND_Y=200]", "coral"),
        (10, "CH.10 SKY PALACE [0px + Mochi / Cloud Griffin / Aurelion Whisker @ GROUND_Y=200]", "sky"),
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

    # Sprites & Portraits Band @ 3x on warm parchment frames!
    sy = pad + row_h * 3 + 6
    draw.text((pad, sy), "enemies_sheet_3.png (144x144) @ 3x on parchment  [walkA | walkB | attack | hurt]  y=33 red tick", fill=(255, 236, 196, 255))
    en_x, en_y = pad, sy + 18
    draw.rectangle((en_x - 3, en_y - 3, en_x + 432 + 2, en_y + 432 + 2), fill=(108, 70, 44, 255), outline=INK)
    draw.rectangle((en_x, en_y, en_x + 431, en_y + 431), fill=(243, 228, 198, 255), outline=(74, 46, 28, 255))
    for r in range(4):
        for c in range(4):
            cx_b, cy_b = en_x + c * 108, en_y + r * 108
            if (r + c) % 2 == 1:
                draw.rectangle((cx_b, cy_b, cx_b + 107, cy_b + 107), fill=(232, 215, 183, 255))
            gy = cy_b + 33 * 3 + 2
            draw.line((cx_b, gy, cx_b + 107, gy), fill=(212, 130, 116, 255))
    sheet.alpha_composite(en3.resize((432, 432), Image.Resampling.NEAREST), (en_x, en_y))
    for r in range(4):
        draw.text((en_x + 3, en_y + r * 108 + 2), f"r{r}", fill=(120, 82, 52, 255))
    draw.text((en_x, en_y + 439), "r0: astral_moth  |  r1: starlight_golem  |  r2: reef_lancer  |  r3: cloud_griffin", fill=(226, 212, 236, 255))
    draw.text((en_x, en_y + 455), "Cols: 0: walkA   1: walkB   2: attack   3: hurt   (facing LEFT, grounded y=33)", fill=(176, 166, 194, 255))

    # Right column: Bosses (4x3 @ 3x = 432x324) + Boss Portraits (3 @ 3x = 96x96 each!)
    bx = pad * 2 + 452
    draw.text((bx, sy), "bosses_sheet_3.png (144x108) @ 3x  [Grand Orbis | Kraken Chef | Aurelion Whisker]", fill=(255, 236, 196, 255))
    draw.rectangle((bx - 3, en_y - 3, bx + 432 + 2, en_y + 324 + 2), fill=(108, 70, 44, 255), outline=INK)
    draw.rectangle((bx, en_y, bx + 431, en_y + 323), fill=(243, 228, 198, 255), outline=(74, 46, 28, 255))
    for r in range(3):
        for c in range(4):
            cx_b, cy_b = bx + c * 108, en_y + r * 108
            if (r + c) % 2 == 1:
                draw.rectangle((cx_b, cy_b, cx_b + 107, cy_b + 107), fill=(232, 215, 183, 255))
            gy = cy_b + 33 * 3 + 2
            draw.line((cx_b, gy, cx_b + 107, gy), fill=(212, 130, 116, 255))
    sheet.alpha_composite(bs3.resize((432, 324), Image.Resampling.NEAREST), (bx, en_y))
    for r in range(3):
        draw.text((bx + 3, en_y + r * 108 + 2), f"r{r}", fill=(120, 82, 52, 255))

    # Portraits strip @ 3x parchment wooden frames + native 1x + dark checker
    py_p = en_y + 338
    draw.text((bx, py_p), "boss_portraits_3.png (96x32) @ 3x parchment frames + native 1x (flat y=29)", fill=(255, 236, 196, 255))
    p_labels = ["0: Grand Orbis", "1: Kraken Chef", "2: Aurelion Whisker"]
    for i in range(3):
        fx = bx + i * 108
        fy = py_p + 18
        draw.rectangle((fx, fy, fx + 101, fy + 101), fill=(112, 72, 44, 255), outline=INK)
        draw.rectangle((fx + 3, fy + 3, fx + 98, fy + 98), fill=(243, 228, 198, 255), outline=(74, 46, 28, 255))
        draw.line((fx + 3, fy + 3 + 29 * 3 + 2, fx + 98, fy + 3 + 29 * 3 + 2), fill=(212, 130, 116, 255))
        fr = bp3.crop((i * 32, 0, (i + 1) * 32, 32)).resize((96, 96), Image.Resampling.NEAREST)
        sheet.alpha_composite(fr, (fx + 3, fy + 3))
        draw.text((fx + 2, fy + 105), p_labels[i], fill=(226, 212, 236, 255))

    # Native 1x strip + mini dark checker box tucked beside frame 2
    nx_p, ny_p = bx + 328, py_p + 18
    draw.rectangle((nx_p, ny_p, nx_p + 99, ny_p + 35), fill=(243, 228, 198, 255), outline=(92, 62, 38, 255))
    sheet.alpha_composite(bp3, (nx_p + 2, ny_p + 2))
    draw.text((nx_p + 4, ny_p + 39), "native 1x (96x32)", fill=(208, 194, 218, 255))
    # Dark checkerboard 1x contrast check
    ck_y = ny_p + 58
    for cy_k in range(0, 32, 4):
        for cx_k in range(0, 96, 4):
            cc = (42, 32, 50, 255) if ((cx_k // 4 + cy_k // 4) % 2 == 0) else (62, 48, 74, 255)
            draw.rectangle((nx_p + 2 + cx_k, ck_y + 2 + cy_k, nx_p + 5 + cx_k, ck_y + 5 + cy_k), fill=cc)
    draw.rectangle((nx_p, ck_y, nx_p + 99, ck_y + 35), outline=(120, 98, 132, 255))
    sheet.alpha_composite(bp3, (nx_p + 2, ck_y + 2))
    draw.text((nx_p + 4, ck_y + 39), "dark checker 1x", fill=(186, 174, 200, 255))

    # Bottom Row: 3 Processed Story Cards side-by-side!
    cy_card = sy + sprites_band_h
    card_gap = 17
    for i, (stem, label) in enumerate(
        (
            ("story_ch8_starlight", "story_ch8_starlight.png (480x270 / HD 960x540)"),
            ("story_ch9_coral", "story_ch9_coral.png (480x270 / HD 960x540)"),
            ("story_ch10_sky", "story_ch10_sky.png (480x270 / HD 960x540)"),
        )
    ):
        px_c = pad + i * (card_w + card_gap)
        draw.text((px_c, cy_card + 4), label, fill=(255, 236, 196, 255))
        cp = ART_DIR / f"{stem}.png"
        if cp.exists():
            cim = Image.open(cp).convert("RGBA").resize((card_w, card_h), Image.Resampling.LANCZOS)
            sheet.paste(cim, (px_c, cy_card + hdr))
            draw.rectangle((px_c - 1, cy_card + hdr - 1, px_c + card_w, cy_card + hdr + card_h), outline=(100, 82, 112, 255))

    out_path = ARTIFACTS_DIR / "sprint16_preview.png"
    sheet.convert("RGB").save(out_path, optimize=True)
    print(f"  [PREVIEW] Wrote {out_path.relative_to(ROOT)} ({sheet.width}x{sheet.height})")
    return out_path


def generate_all() -> None:
    BG_DIR.mkdir(parents=True, exist_ok=True)
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)

    outputs: List[Tuple[Path, Callable[[], Image.Image]]] = [
        (BG_DIR / "bg_ch8_far.png", gen_ch8_far),
        (BG_DIR / "bg_ch8_mid.png", gen_ch8_mid),
        (BG_DIR / "bg_ch8_road.png", gen_ch8_road),
        (BG_DIR / "bg_ch9_far.png", gen_ch9_far),
        (BG_DIR / "bg_ch9_mid.png", gen_ch9_mid),
        (BG_DIR / "bg_ch9_road.png", gen_ch9_road),
        (BG_DIR / "bg_ch10_far.png", gen_ch10_far),
        (BG_DIR / "bg_ch10_mid.png", gen_ch10_mid),
        (BG_DIR / "bg_ch10_road.png", gen_ch10_road),
        (SPRITES_DIR / "enemies_sheet_3.png", gen_enemies_sheet_3),
        (SPRITES_DIR / "bosses_sheet_3.png", gen_bosses_sheet_3),
        (SPRITES_DIR / "boss_portraits_3.png", gen_boss_portraits_3),
    ]
    print("Generating Sprint 16 Ch.8-10 parallax (9), enemy/boss sheets (2), portraits (1)...")
    for path, fn in outputs:
        img = fn()
        img.save(path, optimize=True)
    print("Processing Ch.8-10 AI story cards (6 RGB PNGs)...")
    process_story_cards()
    print("Running strict verification (dimensions, binary alpha {0, 255}, grounding)...")
    verify_all()


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Sprint 16 Ch.8 Starlight Ruin, Ch.9 Coral Citadel & Ch.10 Sky Palace assets.")
    parser.add_argument("--preview", action="store_true", help="Build artifacts/sprint16_preview.png contact sheet.")
    args = parser.parse_args()
    generate_all()
    if args.preview:
        build_preview()


if __name__ == "__main__":
    main()
