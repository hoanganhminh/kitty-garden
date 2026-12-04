"""
Deterministic 16-bit Pixel Art Sprite & Parallax Generator
Kitty Garden: Whiskers & Waves

Generates all crisp dark-outlined (#1c1420) RGBA pixel-art sprite sheets under
`public/assets/sprites/` and seamless sunset castle parallax layers under
`public/assets/bg/`. Zero anti-aliasing: alpha is strictly 0 or 255 everywhere.

Usage:
    py tools/generate_sprites.py
    py tools/generate_sprites.py --contact-sheet
"""

from __future__ import annotations

import argparse
import math
import random
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
BG_DIR = ROOT / "public" / "assets" / "bg"
ARTIFACTS_DIR = ROOT / "artifacts"

RGBA = Tuple[int, int, int, int]

# Universal deep ink outline (#1c1420 — never pure #000000)
INK: RGBA = (28, 20, 32, 255)
INK_SOFT: RGBA = (44, 31, 44, 255)
TRANSPARENT: RGBA = (0, 0, 0, 0)

BAYER_4X4 = np.array(
    [
        [0, 8, 2, 10],
        [12, 4, 14, 6],
        [3, 11, 1, 9],
        [15, 7, 13, 5],
    ],
    dtype=np.float32,
) / 16.0


def hx(code: str, a: int = 255) -> RGBA:
    """Convert '#rrggbb' hex string to an RGBA tuple."""
    s = code.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def add_outline(img: Image.Image, color: RGBA = INK) -> Image.Image:
    """Add a crisp 4-neighbor cardinal 1px dark outline around non-transparent pixels."""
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


def add_outline_wrap_x(img: Image.Image, color: RGBA = INK) -> Image.Image:
    """4-neighbor cardinal 1px outline that wraps seamlessly across left/right edges."""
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

    out = arr.copy()
    out[edge] = color
    return Image.fromarray(out, mode="RGBA")


class PixelCanvas:
    """Integer-grid RGBA pixel canvas with zero anti-aliasing."""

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
        if y < 0 or y >= self.h:
            return TRANSPARENT
        if self.wrap_x:
            x %= self.w
        elif x < 0 or x >= self.w:
            return TRANSPARENT
        c = self.arr[y, x]
        return (int(c[0]), int(c[1]), int(c[2]), int(c[3]))

    def is_solid(self, x: int, y: int) -> bool:
        if y < 0 or y >= self.h:
            return False
        if self.wrap_x:
            x %= self.w
        elif x < 0 or x >= self.w:
            return False
        return bool(self.arr[y, x, 3] > 0)

    def px_if_solid(self, x: int, y: int, col: RGBA) -> None:
        if self.is_solid(x, y):
            self.px(x, y, col)

    def erase(self, x: int, y: int) -> None:
        self.px(x, y, TRANSPARENT)

    def rect(self, x0: int, y0: int, x1: int, y1: int, col: RGBA) -> None:
        """Inclusive integer rectangle fill [x0..x1] x [y0..y1]."""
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
        for y in range(max(0, y0), min(self.h - 1, y1) + 1):
            for x in range(x0, x1 + 1):
                c = col_b if BAYER_4X4[y & 3, x & 3] < t else col_a
                self.px(x, y, c)

    def hline(self, x0: int, x1: int, y: int, col: RGBA) -> None:
        self.rect(x0, y, x1, y, col)

    def vline(self, x: int, y0: int, y1: int, col: RGBA) -> None:
        self.rect(x, y0, x, y1, col)

    def line(self, x0: int, y0: int, x1: int, y1: int, col: RGBA, thick: int = 1) -> None:
        """Crisp Bresenham integer line."""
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

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, col: RGBA) -> None:
        if rx <= 0 or ry <= 0:
            self.px(int(round(cx)), int(round(cy)), col)
            return
        x0 = int(math.floor(cx - rx))
        x1 = int(math.ceil(cx + rx))
        y0 = max(0, int(math.floor(cy - ry)))
        y1 = min(self.h - 1, int(math.ceil(cy + ry)))
        inv_rx2 = 1.0 / (rx * rx)
        inv_ry2 = 1.0 / (ry * ry)
        for y in range(y0, y1 + 1):
            dy2 = (y - cy) * (y - cy) * inv_ry2
            for x in range(x0, x1 + 1):
                if (x - cx) * (x - cx) * inv_rx2 + dy2 <= 1.02:
                    self.px(x, y, col)

    def ellipse_shaded(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        light: RGBA,
        mid: RGBA,
        dark: RGBA,
        spec: Optional[RGBA] = None,
        lx: float = -0.35,
        ly: float = -0.55,
    ) -> None:
        x0 = int(math.floor(cx - rx))
        x1 = int(math.ceil(cx + rx))
        y0 = max(0, int(math.floor(cy - ry)))
        y1 = min(self.h - 1, int(math.ceil(cy + ry)))
        for y in range(y0, y1 + 1):
            ny = (y - cy) / max(ry, 0.5)
            for x in range(x0, x1 + 1):
                nx = (x - cx) / max(rx, 0.5)
                if nx * nx + ny * ny <= 1.02:
                    dot = nx * lx + ny * ly
                    if spec is not None and dot > 0.58:
                        col = spec
                    elif dot > 0.16:
                        col = light
                    elif dot > -0.34:
                        col = mid
                    else:
                        col = dark
                    self.px(x, y, col)

    def poly(self, pts: Sequence[Tuple[int, int]], col: RGBA) -> None:
        if len(pts) < 3:
            return
        min_y = max(0, min(p[1] for p in pts))
        max_y = min(self.h - 1, max(p[1] for p in pts))
        n = len(pts)
        for y in range(min_y, max_y + 1):
            sy = y + 0.01
            xs: List[float] = []
            for i in range(n):
                x1, y1 = pts[i]
                x2, y2 = pts[(i + 1) % n]
                if (y1 <= sy < y2) or (y2 <= sy < y1):
                    xs.append(x1 + (sy - y1) * (x2 - x1) / (y2 - y1))
            xs.sort()
            for i in range(0, len(xs) - 1, 2):
                a = int(math.floor(xs[i] + 0.25))
                b = int(math.ceil(xs[i + 1] - 0.25))
                for x in range(a, b + 1):
                    self.px(x, y, col)

    def bitmap(self, ox: int, oy: int, rows: Sequence[str], pal: Dict[str, RGBA]) -> None:
        for dy, row in enumerate(rows):
            for dx, ch in enumerate(row):
                if ch in pal:
                    self.px(ox + dx, oy + dy, pal[ch])

    def blit(self, other: "PixelCanvas", ox: int = 0, oy: int = 0) -> None:
        src = other.arr
        sh, sw, _ = src.shape
        for y in range(sh):
            dy = oy + y
            if dy < 0 or dy >= self.h:
                continue
            for x in range(sw):
                if src[y, x, 3] > 0:
                    dx = ox + x
                    if self.wrap_x:
                        self.arr[dy, dx % self.w] = src[y, x]
                    elif 0 <= dx < self.w:
                        self.arr[dy, dx] = src[y, x]

    def to_image(self) -> Image.Image:
        return Image.fromarray(self.arr, mode="RGBA")

    def outlined(self, color: RGBA = INK) -> Image.Image:
        if self.wrap_x:
            return add_outline_wrap_x(self.to_image(), color)
        return add_outline(self.to_image(), color)


def paste_frame(sheet: Image.Image, frame: Image.Image, col: int, row: int, fw: int, fh: int) -> None:
    sheet.paste(frame, (col * fw, row * fh), frame)


def draw_leaf_cluster(
    c: PixelCanvas,
    cx: int,
    cy: int,
    rx: float,
    ry: float,
    pal: Sequence[RGBA],
    seed: int,
    sun_dx: float = -0.35,
    sun_dy: float = -0.6,
) -> None:
    """Organic scalloped pixel leaf cluster with multi-tier tonal dithering."""
    rng = random.Random(seed)
    n_pal = len(pal)
    for y in range(int(cy - ry - 2), int(cy + ry + 3)):
        for x in range(int(cx - rx - 2), int(cx + rx + 3)):
            nx = (x - cx) / max(rx, 0.5)
            ny = (y - cy) / max(ry, 0.5)
            ang = math.atan2(ny, nx)
            scallop = 0.14 * math.sin(ang * 5.0 + seed) + 0.08 * math.cos(ang * 3.0 - seed * 0.7)
            d = nx * nx + ny * ny
            if d <= 1.0 + scallop:
                # Notch occasional edge pixel for crisp leafy texture
                if d > 0.85 + scallop and ((x * 7 + y * 13 + seed) % 5 == 0):
                    continue
                shade = (nx * sun_dx + ny * sun_dy) * 0.55 + 0.50
                # Leaf-tuft micro-texture
                tuft = 0.14 * (((x ^ (y * 3) ^ seed) & 3) / 3.0 - 0.5)
                dith = (BAYER_4X4[y & 3, x & 3] - 0.5) * 0.22
                val = max(0.0, min(0.999, shade + tuft + dith))
                idx = int(val * n_pal)
                c.px(x, y, pal[idx])
    # Tiny crisp highlight leaf flecks on top-left crown
    for _ in range(max(1, int(rx * 0.8))):
        fx = cx + rng.randint(int(-rx * 0.65), int(rx * 0.35))
        fy = cy + rng.randint(int(-ry * 0.75), int(-ry * 0.05))
        if c.is_solid(fx, fy):
            c.px(fx, fy, pal[-1])


# =============================================================================
# 1. CATS SHEET — 192 x 224 (32x32, 6 cols x 7 rows)
# =============================================================================
CAT_BREEDS = [
    {
        "name": "mochi",
        "light": hx("#f8a64d"),
        "mid": hx("#df772d"),
        "dark": hx("#a6471f"),
        "belly": hx("#fde7c5"),
        "belly_sh": hx("#e8c89e"),
        "ear_in": hx("#f29ca3"),
        "nose": hx("#f2798f"),
        "sclera": hx("#fffdf5"),
        "pupil": INK,
        "stripes": True,
    },
    {
        "name": "sesame",
        "light": hx("#4b5060"),
        "mid": hx("#2e313d"),
        "dark": hx("#1f222d"),
        "belly": hx("#f5f4f0"),
        "belly_sh": hx("#cfd2db"),
        "ear_in": hx("#d98b9a"),
        "nose": hx("#f08da0"),
        "sclera": hx("#fffdf5"),
        "pupil": INK,
        "tuxedo": True,
    },
    {
        "name": "matcha",
        "light": hx("#f5e8cf"),
        "mid": hx("#e3d1b1"),
        "dark": hx("#bfa886"),
        "belly": hx("#fdf6e8"),
        "belly_sh": hx("#e0d0b4"),
        "ear_in": hx("#f0a1ab"),
        "nose": hx("#e87b8e"),
        "sclera": hx("#fffdf5"),
        "pupil": INK,
        "calico": True,
        "patch_a": (hx("#f59b45"), hx("#cf6a25")),
        "patch_b": (hx("#66533b"), hx("#423526")),
    },
    {
        "name": "cloud",
        "light": hx("#f2eadc"),
        "mid": hx("#dfd3c0"),
        "dark": hx("#baab95"),
        "belly": hx("#faf4e8"),
        "belly_sh": hx("#ded2be"),
        "ear_in": hx("#8c6b5e"),
        "nose": hx("#47332c"),
        "sclera": hx("#8fe3ff"),
        "pupil": hx("#1d3d61"),
        "siamese": True,
        "point_l": hx("#6e5449"),
        "point_d": hx("#45322b"),
    },
    {
        "name": "midnight",
        "light": hx("#594f78"),
        "mid": hx("#302a42"),
        "dark": hx("#1f1a2c"),
        "belly": hx("#42395c"),
        "belly_sh": hx("#252036"),
        "ear_in": hx("#7a5575"),
        "nose": hx("#c486a1"),
        "sclera": hx("#ffe052"),
        "pupil": INK,
        "void": True,
    },
    {
        "name": "sakura",
        "light": hx("#fad0de"),
        "mid": hx("#f7b2c7"),
        "dark": hx("#d97395"),
        "belly": hx("#fff2f6"),
        "belly_sh": hx("#ebd0da"),
        "ear_in": hx("#ff8cab"),
        "nose": hx("#e85880"),
        "sclera": hx("#fffdf8"),
        "pupil": INK,
        "sakura": True,
    },
    {
        "name": "golden",
        "light": hx("#ffea7a"),
        "mid": hx("#f5c23b"),
        "dark": hx("#c4811a"),
        "belly": hx("#fff6cc"),
        "belly_sh": hx("#ebd186"),
        "ear_in": hx("#f29688"),
        "nose": hx("#e05e5e"),
        "sclera": hx("#fffdf5"),
        "pupil": INK,
        "golden": True,
    },
]


def draw_cat_frame(breed: dict, anim: int) -> Image.Image:
    """
    Draw one 32x32 cat frame facing RIGHT.
    Centered at x=16, feet bottom outline at y=29, head crown inner at y=12 (outline y=11).
    anim: 0=idle0, 1=idle1, 2=walk0, 3=walk1, 4=attack, 5=sleep
    """
    c = PixelCanvas(32, 32)
    light = breed["light"]
    mid = breed["mid"]
    dark = breed["dark"]
    belly = breed["belly"]
    belly_sh = breed["belly_sh"]
    ear_in = breed["ear_in"]
    nose = breed["nose"]
    sclera = breed["sclera"]
    pupil = breed["pupil"]

    is_siamese = breed.get("siamese", False)
    is_tux = breed.get("tuxedo", False)
    is_calico = breed.get("calico", False)
    is_stripes = breed.get("stripes", False)
    is_sakura = breed.get("sakura", False)
    is_golden = breed.get("golden", False)
    is_void = breed.get("void", False)

    if anim == 5:
        # SLEEP — cozy curled loaf resting on y=20..28 (outline y=29)
        # Curled body oval
        c.ellipse_shaded(14.5, 24.5, 7.2, 4.0, light, mid, dark, lx=-0.25, ly=-0.7)
        # Extra flat bottom loaf base so outline sits nicely on y=29
        c.hline(9, 21, 28, dark)
        c.hline(9, 20, 27, mid)
        # Subtle belly fluff peek
        c.rect(14, 26, 19, 27, belly_sh)
        # Breed back markings on loaf
        if is_stripes or is_golden:
            stripe_c = dark
            c.vline(11, 21, 24, stripe_c)
            c.vline(14, 21, 23, stripe_c)
        if is_calico:
            pa_l, pa_d = breed["patch_a"]
            pb_l, pb_d = breed["patch_b"]
            c.ellipse(11, 23, 2.5, 2.0, pa_l)
            c.px(10, 24, pa_d)
            c.ellipse(15, 22, 1.8, 1.5, pb_l)
        if is_sakura:
            c.px(12, 22, dark)
            c.px(13, 23, dark)

        # Tucked sleeping head on right
        hx_c, hy_c = 19, 23
        c.ellipse_shaded(hx_c, hy_c, 4.8, 3.9, light, mid, dark, lx=-0.2, ly=-0.7)
        c.hline(16, 22, 27, mid)
        c.hline(17, 21, 28, dark)
        # Relaxed tilted ears
        ear_c_l = breed["point_l"] if is_siamese else light
        ear_c_d = breed["point_d"] if is_siamese else mid
        if is_calico:
            ear_c_l = breed["patch_a"][0]
        for ex, ey in [(16, 19), (17, 19), (16, 18), (15, 20), (16, 20), (17, 20)]:
            c.px(ex, ey, ear_c_l)
        c.px(16, 19, ear_in)
        ear_r_c = breed["patch_b"][0] if is_calico else (breed["point_l"] if is_siamese else light)
        for ex, ey in [(21, 19), (22, 19), (22, 18), (20, 20), (21, 20), (22, 20)]:
            c.px(ex, ey, ear_r_c)
        c.px(21, 19, ear_in)
        if is_siamese:
            c.ellipse(20, 24, 2.6, 2.0, breed["point_d"])
            c.ellipse(20, 23.5, 2.2, 1.6, breed["point_l"])
        if is_tux:
            c.rect(18, 25, 22, 26, belly)
            c.px(20, 24, belly)
        elif not is_siamese and not is_void:
            c.rect(18, 25, 21, 26, belly)
        if is_stripes or is_golden:
            c.px(18, 20, dark)
            c.px(20, 20, dark)
        # Happy closed 'u u' sleepy eyes
        eye_line = hx("#e8d4ff") if is_void else INK
        c.px(17, 24, eye_line)
        c.px(18, 24, eye_line)
        c.px(21, 24, eye_line)
        c.px(22, 24, eye_line)
        c.px(20, 25, nose)
        if is_sakura:
            c.px(16, 25, hx("#ff668c"))
            c.px(22, 25, hx("#ff668c"))
        if is_golden:
            c.hline(16, 20, 27, hx("#e03c45"))
            c.px(18, 27, hx("#fff4a3"))
        # Cozy wrapped tail curled in front (left-bottom)
        tail_l = breed["point_l"] if is_siamese else light
        tail_d = breed["point_d"] if is_siamese else dark
        for tx, ty in [(8, 25), (8, 26), (9, 27), (10, 27), (11, 27), (12, 27), (13, 27), (14, 27), (15, 27)]:
            c.px(tx, ty, tail_l)
            c.px(tx, ty + 1 if ty < 28 else ty, tail_d)
        if is_stripes:
            c.px(10, 27, dark)
            c.px(13, 27, dark)
        if is_tux:
            c.px(14, 27, belly)
            c.px(15, 27, belly)
        # Crisp dark separation notch between tail & body and head & back
        c.px(15, 22, INK_SOFT)
        c.px(15, 23, INK_SOFT)
        c.px(15, 24, INK_SOFT)
        c.hline(10, 14, 26, INK_SOFT)
        return c.outlined(INK)

    # Standing / Walking / Attacking geometry
    hx_off = 0
    hy_off = 0
    by_off = 0
    ear_dy = 0
    if anim == 1:  # idle1 breathe down 1px
        hy_off = 1
        by_off = 1
    elif anim == 2:  # walk0 bouncy hop
        hy_off = -1
        by_off = -1
    elif anim == 3:  # walk1 alternate stride + ear bounce
        ear_dy = -1
    elif anim == 4:  # attack eager forward lean!
        hx_off = 1

    # --- TAIL (drawn behind body on left) ---
    tail_l = breed["point_l"] if is_siamese else (breed["patch_b"][0] if is_calico else light)
    tail_m = breed["point_d"] if is_siamese else (breed["patch_b"][1] if is_calico else mid)
    tail_d = breed["point_d"] if is_siamese else dark

    if anim == 0:
        tpts = [(11, 25), (9, 25), (8, 24), (7, 22), (7, 20), (6, 18), (7, 17)]
    elif anim == 1:
        tpts = [(11, 26), (9, 26), (8, 24), (8, 22), (8, 20), (7, 18), (6, 17)]
    elif anim == 2:
        tpts = [(11, 24), (9, 23), (7, 22), (6, 20), (6, 18), (7, 16), (8, 16)]
    elif anim == 3:
        tpts = [(11, 25), (9, 24), (8, 23), (7, 21), (6, 19), (5, 18), (6, 17)]
    else:  # attack bristled tail sweeping straight back!
        tpts = [(11, 24), (9, 24), (7, 23), (5, 22), (4, 20), (5, 19)]

    for i, (tx, ty) in enumerate(tpts):
        is_band = (is_stripes or is_golden) and (i in (2, 4))
        is_tip = is_tux and i >= len(tpts) - 2
        c_top = belly if is_tip else (tail_d if is_band else tail_l)
        c_bot = belly_sh if is_tip else (tail_d if is_band else tail_m)
        c.px(tx, ty, c_top)
        c.px(tx + 1, ty, c_top)
        c.px(tx, ty + 1, c_bot)
        c.px(tx + 1, ty + 1, c_bot)

    # --- LEGS (feet touch y=28 so outline hits y=29!) ---
    paw_c = belly if is_tux else (breed["point_d"] if is_siamese else (belly if is_stripes else mid))
    leg_c = breed["point_l"] if is_siamese else mid
    leg_sh = breed["point_d"] if is_siamese else dark

    if anim in (0, 1):
        # Cute stubby grounded stance
        c.rect(12, 25 + by_off, 14, 28, leg_sh)
        c.rect(12, 25 + by_off, 13, 27, leg_c)
        c.hline(12, 14, 28, paw_c)
        c.rect(18, 25 + by_off, 20, 28, leg_c)
        c.px(18, 26, leg_sh)
        c.hline(18, 20, 28, paw_c)
    elif anim == 2:
        # Walk stride wide
        c.rect(10, 25, 12, 27, leg_sh)
        c.hline(10, 12, 27, paw_c)
        c.rect(19, 25, 21, 28, leg_c)
        c.hline(19, 21, 28, paw_c)
    elif anim == 3:
        # Walk stride narrow/alternate
        c.rect(13, 25, 15, 28, leg_c)
        c.hline(13, 15, 28, paw_c)
        c.rect(17, 25, 19, 27, leg_sh)
        c.hline(17, 19, 27, paw_c)
    elif anim == 4:
        # Attack braced lunge stance
        c.rect(10, 25, 12, 28, leg_sh)
        c.hline(10, 12, 28, paw_c)
        c.rect(18, 25, 20, 28, leg_c)
        c.hline(18, 21, 28, paw_c)

    # --- BODY (plump cozy chibi pear) ---
    bx = 16 + (1 if anim == 4 else 0)
    by = 23 + by_off
    c.ellipse_shaded(bx, by, 5.4, 3.8, light, mid, dark, lx=-0.35, ly=-0.6)
    # Cozy cream belly patch on front-right
    c.ellipse(bx + 1.6, by + 0.6, 2.8, 2.7, belly)
    c.hline(bx, bx + 3, by + 3, belly_sh)
    c.px(bx - 1, by + 2, belly_sh)

    # Breed body markings
    if is_stripes or is_golden:
        c.hline(bx - 4, bx - 2, by - 1, dark)
        c.hline(bx - 5, bx - 3, by + 1, dark)
    if is_calico:
        pa_l, pa_d = breed["patch_a"]
        pb_l, pb_d = breed["patch_b"]
        c.rect(bx - 4, by - 2, bx - 2, by, pa_l)
        c.px(bx - 4, by, pa_d)
        c.rect(bx - 4, by + 1, bx - 1, by + 2, pb_l)
    if is_tux:
        # Crisp white chest bib triangle
        c.rect(bx, by - 2, bx + 3, by + 1, belly)
        c.rect(bx + 1, by + 2, bx + 2, by + 2, belly_sh)
    if is_golden:
        # Lucky red collar & golden bell!
        c.hline(bx - 3, bx + 4, by - 3, hx("#e03c45"))
        c.px(bx + 4, by - 3, hx("#9c1e2e"))
        c.rect(bx + 1, by - 2, bx + 2, by - 1, hx("#ffea7a"))
        c.px(bx + 1, by - 2, hx("#fffbe0"))
        c.px(bx + 2, by - 1, hx("#b5721a"))

    # Tiny cute right paw nub (extended boldly in attack!)
    if anim == 4:
        c.rect(21, 21, 25, 23, mid)
        c.hline(21, 24, 21, light)
        c.rect(24, 21, 25, 23, paw_c)
        c.px(24, 23, dark)
    else:
        c.rect(20, 22 + by_off, 21, 24 + by_off, light)
        c.px(21, 24 + by_off, paw_c)

    # --- HEAD (inner x=10..22, y=12..20 when off=0) ---
    hcx = 16 + hx_off
    hcy = 16 + hy_off

    # Pointed triangular cat ears (y=9..12)
    el_col = breed["point_l"] if is_siamese else (breed["patch_a"][0] if is_calico else light)
    el_sh = breed["point_d"] if is_siamese else (breed["patch_a"][1] if is_calico else dark)
    er_col = breed["point_l"] if is_siamese else (breed["patch_b"][0] if is_calico else light)
    er_sh = breed["point_d"] if is_siamese else (breed["patch_b"][1] if is_calico else dark)

    ey_top = 9 + hy_off + ear_dy
    # Left ear
    c.poly([(hcx - 5, hcy - 3), (hcx - 4, ey_top), (hcx - 2, hcy - 3)], el_col)
    c.px(hcx - 5, hcy - 4 + ear_dy, el_sh)
    c.px(hcx - 4, ey_top + 2, ear_in)
    c.px(hcx - 3, ey_top + 2, ear_in)
    # Right ear
    c.poly([(hcx + 2, hcy - 3), (hcx + 4, ey_top), (hcx + 5, hcy - 3)], er_col)
    c.px(hcx + 5, hcy - 4 + ear_dy, er_sh)
    c.px(hcx + 3, ey_top + 2, ear_in)
    c.px(hcx + 4, ey_top + 2, ear_in)

    # Rounded plump cat head
    c.ellipse_shaded(hcx, hcy, 6.2, 4.3, light, mid, dark, lx=-0.35, ly=-0.65)
    # Slightly fuller adorable cheeks
    c.hline(hcx - 6, hcx + 6, hcy + 1, mid)
    c.px(hcx - 6, hcy + 1, light)
    c.px(hcx + 6, hcy + 1, dark)
    c.hline(hcx - 5, hcx + 5, hcy + 2, mid)
    c.hline(hcx - 4, hcx + 4, hcy + 3, dark)
    c.hline(hcx - 3, hcx + 4, hcy + 3, mid)
    # Specular forehead gloss on top-left
    if is_golden:
        c.hline(hcx - 3, hcx - 1, hcy - 3, hx("#fff9c7"))
    elif is_void:
        c.hline(hcx - 3, hcx - 1, hcy - 3, hx("#635887"))
    else:
        c.hline(hcx - 3, hcx, hcy - 3, light)

    # Breed head markings
    if is_stripes or is_golden:
        # Forehead classic tabby M-stripes
        c.vline(hcx - 2, hcy - 4, hcy - 3, dark)
        c.vline(hcx, hcy - 4, hcy - 3, dark)
        c.vline(hcx + 2, hcy - 4, hcy - 3, dark)
        # Cute left cheek whisker stripes
        c.hline(hcx - 6, hcx - 5, hcy, dark)
        c.hline(hcx - 6, hcx - 5, hcy + 2, dark)
    if is_calico:
        pa_l, pa_d = breed["patch_a"]
        pb_l, pb_d = breed["patch_b"]
        c.ellipse(hcx - 4, hcy - 2, 2.2, 1.8, pa_l)
        c.px(hcx - 5, hcy - 1, pa_d)
        c.ellipse(hcx + 3.5, hcy - 2.3, 2.2, 1.5, pb_l)
        c.px(hcx + 5, hcy - 2, pb_d)
    if is_siamese:
        # Iconic warm dark cocoa Siamese face mask!
        c.ellipse(hcx + 1.2, hcy + 0.6, 4.1, 2.6, breed["point_l"])
        c.ellipse(hcx + 1.5, hcy + 1.5, 3.0, 1.6, breed["point_d"])
    if is_tux:
        # Cute rounded white tuxedo muzzle separated cleanly from eyes by charcoal fur at y=hcy+1
        c.rect(hcx - 1, hcy + 2, hcx + 4, hcy + 3, belly)
        c.px(hcx + 1, hcy + 1, belly)
        c.hline(hcx, hcx + 3, hcy + 4, belly_sh)
    elif not is_siamese and not is_void:
        # Cream muzzle cheek puffs
        c.rect(hcx - 1, hcy + 2, hcx + 4, hcy + 3, belly)
        c.px(hcx + 1, hcy + 1, belly)
    if is_sakura:
        c.px(hcx, hcy - 3, dark)
        c.px(hcx - 1, hcy - 4, dark)
        c.px(hcx + 1, hcy - 4, dark)

    # --- EXPRESSIVE WIDE EYES (3/4 view facing RIGHT) ---
    # 3x2 bright rounded eyes at y=hcy-1..hcy (leaving y=hcy+1 crisp fur rim above muzzle!)
    # Right eye sits at x=18..20, y=15..16 -> peeks hilariously wide right out of knight_helm visor!
    ey = hcy
    # Left (near-mid) eye sclera & right (front) eye sclera
    c.rect(hcx - 3, ey - 1, hcx - 1, ey, sclera)
    c.rect(hcx + 2, ey - 1, hcx + 4, ey, sclera)
    # Soft warm-fur cheek separation directly under eyes so white muzzle never merges
    under_c = breed["point_l"] if is_siamese else mid
    c.hline(hcx - 3, hcx - 1, ey + 1, under_c)
    c.hline(hcx + 2, hcx + 4, ey + 1, under_c)

    if anim == 4:
        # Fierce determined wide attack eyes w/ angled eyebrows!
        c.px(hcx - 1, ey, pupil)
        c.px(hcx - 2, ey, pupil)
        c.px(hcx + 4, ey, pupil)
        c.px(hcx + 3, ey, pupil)
        c.px(hcx - 3, ey - 1, hx("#ffffff") if not is_void else hx("#fff9bd"))
        c.px(hcx + 2, ey - 1, hx("#ffffff") if not is_void else hx("#fff9bd"))
        # Cute angry tilted brows
        c.px(hcx - 3, ey - 2, INK)
        c.px(hcx - 2, ey - 2, INK)
        c.px(hcx - 1, ey - 1, INK)
        c.px(hcx + 4, ey - 2, INK)
        c.px(hcx + 3, ey - 2, INK)
        c.px(hcx + 2, ey - 1, INK)
    else:
        # Big adorable expressive symmetrical eyes with bright white glint & crisp dark cat pupil!
        c.vline(hcx - 2, ey - 1, ey, pupil)
        c.px(hcx - 3, ey - 1, hx("#ffffff") if not is_void else hx("#fff9bd"))
        c.px(hcx - 1, ey, sclera)
        c.vline(hcx + 3, ey - 1, ey, pupil)
        c.px(hcx + 2, ey - 1, hx("#ffffff") if not is_void else hx("#fff9bd"))
        c.px(hcx + 4, ey, sclera)
        # Crisp subtle upper lash curve above each eye
        c.hline(hcx - 3, hcx - 1, ey - 2, INK_SOFT)
        c.hline(hcx + 2, hcx + 4, ey - 2, INK_SOFT)

    # Pink nose & adorable ':3' mouth
    c.px(hcx + 1, ey + 1, nose)
    mouth_c = hx("#876374") if is_void else INK_SOFT
    if anim == 4:
        # Excited tiny open battle-meow mouth
        c.px(hcx + 1, ey + 2, hx("#e04a66"))
        c.px(hcx, ey + 2, mouth_c)
        c.px(hcx + 2, ey + 2, mouth_c)
    else:
        c.px(hcx, ey + 2, mouth_c)
        c.px(hcx + 1, ey + 2, belly if not is_siamese and not is_void else under_c)
        c.px(hcx + 2, ey + 2, mouth_c)

    # Cute rosy cheek blush
    if is_sakura:
        c.px(hcx - 4, ey + 1, hx("#ff6b91"))
        c.px(hcx + 5, ey + 1, hx("#ff6b91"))
    elif is_stripes or is_golden or is_calico:
        c.px(hcx - 4, ey + 1, hx("#f58d7a"))

    # Subtle chin separation line
    c.hline(hcx - 3, hcx + 3, hcy + 4, INK_SOFT)

    # Sesame's dapper tiny red bowtie (drawn over chin line so it pops!)
    if is_tux:
        by_tie = hcy + 4
        c.px(hcx, by_tie, hx("#e03c45"))
        c.px(hcx + 1, by_tie, hx("#9c1e2e"))
        c.px(hcx + 2, by_tie, hx("#e03c45"))
        c.px(hcx, by_tie + 1, hx("#9c1e2e"))
        c.px(hcx + 2, by_tie + 1, hx("#9c1e2e"))

    return c.outlined(INK)


def build_cats_sheet() -> Image.Image:
    sheet = Image.new("RGBA", (192, 224), TRANSPARENT)
    for r, breed in enumerate(CAT_BREEDS):
        for col in range(6):
            frame = draw_cat_frame(breed, col)
            paste_frame(sheet, frame, col, r, 32, 32)
    return sheet


# =============================================================================
# 2. HATS SHEET — 320 x 32 (32x32, 10 cols x 1 row)
# Aligned to wear atop 32x32 cat facing right (head inner x=10..22, y=12..20,
# right eye at x=18..20, y=15..17, left eye at x=13..15, y=15..17)
# =============================================================================
def draw_hat_frame(idx: int) -> Image.Image:
    c = PixelCanvas(32, 32)
    if idx == 0:
        return c.to_image()

    if idx == 1:
        # KNIGHT HELM (ICONIC Ref #1!)
        s_spec = hx("#eef4f8")
        s_light = hx("#c8d2dc")
        s_mid = hx("#8391a3")
        s_dark = hx("#495366")
        s_deep = hx("#303747")
        r_hi = hx("#ff6b6b")
        r_mid = hx("#e03c45")
        r_dk = hx("#9c1e2e")
        gold = hx("#ffd24d")

        # Glorious waving crimson feather plume sweeping up-left!
        plume_pts = [(12, 8), (11, 5), (9, 3), (6, 2), (4, 3), (4, 5), (6, 7), (8, 7), (10, 8)]
        c.poly(plume_pts, r_mid)
        c.line(5, 3, 11, 6, r_hi)
        c.line(6, 2, 10, 4, hx("#ff8c87"))
        c.px(3, 3, r_hi)
        c.px(3, 5, r_mid)
        c.px(5, 7, r_dk)
        c.line(6, 6, 10, 8, r_dk)
        c.px(8, 5, r_dk)
        # Golden plume socket clasp on top of dome
        c.rect(11, 7, 13, 8, gold)
        c.px(11, 7, hx("#fff5b0"))

        # Main oversized domed steel skull covering ears & head!
        c.ellipse_shaded(15.5, 13.8, 7.2, 5.8, s_light, s_mid, s_dark, spec=s_spec, lx=-0.45, ly=-0.65)
        # Flared curved neck tail guard on back-left
        c.poly([(8, 16), (6, 19), (11, 19), (11, 15)], s_mid)
        c.hline(7, 10, 19, s_dark)
        c.line(8, 16, 6, 18, s_light)

        # Articulated pointed visor brow peaking RIGHT
        c.poly([(13, 10), (21, 9), (25, 13), (22, 14), (14, 14)], s_light)
        c.line(15, 10, 21, 10, s_spec)
        c.line(21, 10, 24, 13, s_spec)
        c.hline(14, 24, 13, s_mid)
        c.hline(15, 22, 14, s_dark)
        # Central raised crest ridge gleam
        c.line(13, 9, 19, 9, s_spec)
        c.line(10, 12, 14, 9, s_spec)

        # Lower cheek & pointed bevor chin guard
        c.poly([(11, 18), (24, 18), (22, 21), (12, 21)], s_mid)
        c.hline(12, 23, 18, s_light)
        c.hline(13, 21, 20, s_dark)
        c.hline(14, 20, 21, s_deep)
        # Tiny vertical breather slits on bevor
        c.px(18, 19, INK)
        c.px(20, 19, INK)
        c.px(22, 19, INK)

        # Steel side cheekplate joining brow & chin guard on left of eye window
        c.rect(10, 14, 15, 19, s_mid)
        c.rect(10, 14, 12, 17, s_light)
        c.vline(15, 14, 18, s_dark)
        # Rivet pivot stud + armor trim line
        c.px(13, 16, s_spec)
        c.px(13, 17, s_deep)
        c.line(11, 14, 15, 14, INK_SOFT)
        c.px(10, 18, s_dark)

        # Carve wide open EYE CUTOUT so the cat's cute right eye (x=18..20, y=15..16) + cheek (y=17) peek out cleanly!
        for y in range(15, 18):
            for x in range(16, 24):
                c.erase(x, y)
        c.hline(13, 20, 21, s_dark)

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        # Crisp open visor slit showing FULL white sclera + pupil + warm orange fur sliver (Ref #1!)
        arr[15:18, 17:22] = TRANSPARENT
        arr[14, 16:23] = INK
        arr[18, 16:23] = INK
        arr[15:18, 16] = INK
        arr[15:18, 22] = TRANSPARENT
        return Image.fromarray(arr, mode="RGBA")

    if idx == 2:
        # FROG HOOD
        g_hi = hx("#9fe05e")
        g_mid = hx("#69a83b")
        g_dk = hx("#3f7025")
        g_dp = hx("#294d1a")
        # Hood wrapping crown, ears, and sides of head
        c.ellipse_shaded(16, 13.5, 7.2, 5.2, g_hi, g_mid, g_dk, lx=-0.3, ly=-0.7)
        c.rect(9, 14, 12, 19, g_mid)
        c.vline(9, 14, 18, g_hi)
        c.vline(11, 15, 19, g_dk)
        c.rect(22, 14, 23, 18, g_dk)
        # Chin strap tie
        c.hline(11, 21, 20, g_dk)
        c.hline(12, 20, 19, g_dp)
        # Two adorable round bulging frog eyes perched on top!
        for ex in (12, 20):
            c.ellipse_shaded(ex, 7.5, 2.7, 2.7, g_hi, g_mid, g_dk, lx=-0.3, ly=-0.6)
            c.rect(ex - 1, 6, ex + 1, 8, hx("#fffef7"))
            c.px(ex + 1, 7, INK)
            c.px(ex, 7, INK)
            c.px(ex - 1, 6, hx("#ffffff"))
        # Cute rosy frog blush marks on hood cheeks & tiny belly dots
        c.px(11, 11, hx("#ff91a4"))
        c.px(21, 11, hx("#ff91a4"))
        c.hline(14, 18, 10, g_hi)
        # Open face cutout so BOTH cat eyes + nose + smile show cleanly!
        for y in range(14, 20):
            for x in range(12, 22):
                c.erase(x, y)
        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        arr[14:19, 13:22] = TRANSPARENT
        return Image.fromarray(arr, mode="RGBA")

    if idx == 3:
        # STRAW HAT (cozy golden woven fisher hat w/ crimson ribbon)
        st_hi = hx("#fce69c")
        st_lt = hx("#f2cb6f")
        st_md = hx("#c9953e")
        st_dk = hx("#8f6224")
        r_lt = hx("#f0545c")
        r_md = hx("#c92c38")
        r_dk = hx("#871925")

        # Domed crown
        c.ellipse_shaded(16, 9, 6.2, 3.6, st_hi, st_lt, st_md, lx=-0.35, ly=-0.7)
        c.rect(10, 9, 22, 11, st_lt)
        # Woven diagonal straw texture
        for y in range(6, 11):
            for x in range(11, 22):
                if (x + y) % 3 == 0 and c.is_solid(x, y):
                    c.px(x, y, st_md)
        # Wide sunny floppy brim
        c.hline(5, 27, 11, st_lt)
        c.hline(4, 28, 12, st_hi)
        c.hline(5, 27, 13, st_md)
        c.hline(7, 25, 14, st_dk)
        # Weave notches on brim
        for x in range(6, 27, 3):
            c.px(x, 12, st_md)
            c.px(x + 1, 13, st_dk)
        # Crimson ribbon band
        c.hline(10, 22, 10, r_md)
        c.hline(10, 22, 11, r_dk)
        c.hline(11, 17, 10, r_lt)
        # Fluttering ribbon bow tails on left
        c.px(9, 10, r_lt)
        c.px(8, 11, r_md)
        c.px(7, 12, r_dk)
        c.px(8, 10, r_md)
        return c.outlined(INK)

    if idx == 4:
        # WIZARD HAT (dramatic tilted indigo cone w/ gold star buckle)
        w_hi = hx("#7764b5")
        w_md = hx("#4b3d78")
        w_dk = hx("#312554")
        g_hi = hx("#fff4a3")
        g_md = hx("#ffda5c")
        g_dk = hx("#c48619")

        # Dramatic curved floppy pointed cone
        c.poly([(10, 11), (12, 5), (17, 3), (22, 11)], w_md)
        c.poly([(12, 5), (7, 2), (5, 4), (9, 6), (13, 6)], w_md)
        c.line(7, 2, 16, 4, w_hi)
        c.line(12, 6, 14, 10, w_hi)
        c.line(18, 5, 21, 10, w_dk)
        c.line(6, 4, 10, 6, w_dk)
        c.px(16, 3, w_hi)
        # Wide dramatic sloped brim
        c.hline(6, 26, 11, w_md)
        c.hline(5, 27, 12, w_hi)
        c.hline(6, 26, 13, w_dk)
        c.hline(20, 26, 12, w_md)
        # Gold band + bright tiny star buckle!
        c.hline(10, 22, 10, g_md)
        c.hline(19, 22, 10, g_dk)
        c.px(18, 9, g_hi)
        c.px(17, 10, g_hi)
        c.px(18, 10, hx("#ffffff"))
        c.px(19, 10, g_hi)
        c.px(18, 11, g_md)
        # Tiny decorative gold star fleck on cone
        c.px(14, 6, g_hi)
        return c.outlined(INK)

    if idx == 5:
        # BOX ARMOR (hilarious corrugated cardboard box over cat's body!)
        b_hi = hx("#e3b681")
        b_md = hx("#c28d57")
        b_dk = hx("#946338")
        b_dp = hx("#633f22")
        tape = hx("#f2dfb6")
        tape_sh = hx("#d4bc8c")

        # Main boxy chassis covering shoulders/body (x=9..23, y=20..26)
        c.rect(10, 20, 22, 26, b_md)
        c.rect(10, 20, 12, 26, b_hi)  # Left lit face
        c.vline(13, 20, 26, b_dp)     # Crisp box corner crease
        c.hline(10, 22, 26, b_dk)
        c.vline(22, 20, 26, b_dk)
        # Flared top open cardboard flaps!
        c.poly([(8, 21), (10, 19), (13, 20), (10, 22)], b_hi)
        c.poly([(22, 20), (24, 19), (25, 21), (22, 22)], b_dk)
        # Packing tape strip across front-right side
        c.rect(16, 20, 18, 22, tape)
        c.hline(16, 18, 22, tape_sh)
        # Subtle corrugated ridges & cute red 'FRAGILE / FISH' stamp doodle
        c.hline(14, 21, 25, b_dk)
        c.px(16, 24, hx("#c94242"))
        c.px(17, 23, hx("#c94242"))
        c.px(18, 24, hx("#c94242"))
        c.px(19, 24, hx("#c94242"))
        c.px(20, 23, hx("#c94242"))
        c.px(20, 24, hx("#c94242"))
        return c.outlined(INK)

    if idx == 6:
        # SARDINE CROWN (royal gleaming golden sardine-shaped crown seated snugly on crown!)
        g_sp = hx("#fff9c7")
        g_hi = hx("#ffe26a")
        g_md = hx("#e09f24")
        g_dk = hx("#9c5f11")
        ruby = hx("#ff3b5c")
        aqua = hx("#45e0d0")

        # Forked golden sardine tail fin poking left
        c.poly([(6, 7), (10, 10), (6, 12), (8, 10)], g_hi)
        c.px(6, 7, g_sp)
        c.px(6, 12, g_md)
        # Crown curved band hugging head at y=9..12
        c.rect(10, 9, 22, 12, g_hi)
        c.hline(10, 22, 12, g_md)
        c.hline(10, 22, 13, g_dk)
        c.hline(11, 19, 9, g_sp)
        # Cute sardine snout curve on right
        c.px(23, 10, g_hi)
        c.px(23, 11, g_md)
        c.px(21, 10, INK)  # Tiny sardine eye!
        # Royal pointed dorsal-crown spires!
        for sx, sh in [(12, 7), (16, 5), (20, 7)]:
            c.vline(sx, sh, 9, g_hi)
            c.px(sx, sh, g_sp)
            c.px(sx + 1, sh + 1, g_md)
            if sx == 16:
                c.px(sx - 1, sh + 2, g_hi)
                c.px(sx + 1, sh + 2, g_md)
        # Sparkling jewels (center ruby + side aquas)
        c.rect(15, 10, 17, 11, ruby)
        c.px(15, 10, hx("#ffb3c1"))
        c.px(12, 11, aqua)
        c.px(19, 11, aqua)
        img = c.outlined(INK)
        # Pure un-outlined gleaming twinkle above center spire!
        arr = np.array(img, dtype=np.uint8)
        arr[2, 16] = g_sp
        arr[3, 15] = g_hi
        arr[3, 16] = hx("#ffffff")
        arr[3, 17] = g_hi
        return Image.fromarray(arr, mode="RGBA")

    if idx == 7:
        # PIRATE BANDANA (crimson forehead wrap cleanly covering ear bases w/ white bone & twin tails)
        r_hi = hx("#ff666b")
        r_md = hx("#e03c45")
        r_dk = hx("#9c1e2e")
        wh = hx("#fff9f0")

        # Main rounded dome wrap covering y=8..13
        c.rect(10, 9, 22, 13, r_md)
        c.hline(11, 21, 8, r_hi)
        c.hline(10, 19, 9, r_hi)
        c.hline(10, 22, 13, r_dk)
        # Fold crease lines
        c.hline(11, 14, 12, r_dk)
        c.hline(20, 22, 12, r_dk)
        # Crisp tiny white pixel skull/fishbone emblem on front right
        c.hline(16, 19, 11, wh)
        c.px(16, 10, wh)
        c.px(19, 12, wh)
        c.px(17, 12, wh)
        # Knot & twin fluttering tails on left
        c.rect(8, 11, 9, 12, r_hi)
        c.px(9, 12, r_dk)
        c.line(7, 11, 4, 10, r_md)
        c.px(4, 10, r_hi)
        c.line(7, 13, 5, 15, r_dk)
        c.px(6, 13, r_md)
        return c.outlined(INK)

    if idx == 8:
        # SUSHI BAND (white chef hachimaki headband + plump salmon nigiri perched cleanly on top!)
        wh = hx("#ffffff")
        wh_sh = hx("#cfd6e0")
        sal_hi = hx("#ffc2a8")
        sal_md = hx("#ff8566")
        sal_dk = hx("#d4513b")
        nori = hx("#233329")
        nori_hi = hx("#395242")

        # Crisp white hachimaki headband across forehead
        c.hline(10, 22, 11, wh)
        c.hline(10, 22, 12, wh_sh)
        c.px(9, 11, wh)
        c.px(7, 11, wh)
        c.px(8, 12, wh_sh)
        c.px(6, 13, wh_sh)

        # Wide plump rice pillow covering ear bases cleanly (x=11..21, y=8..10)
        c.rect(11, 8, 21, 10, wh)
        c.hline(11, 21, 10, wh_sh)
        c.px(12, 9, wh_sh)
        c.px(20, 9, wh_sh)

        # Glossy draped salmon slice (x=10..22, y=5..8)
        c.ellipse(16, 7.0, 5.8, 2.2, sal_md)
        c.hline(11, 21, 6, sal_md)
        c.hline(12, 20, 5, sal_md)
        c.hline(11, 21, 8, sal_dk)
        # Diagonal creamy salmon marbling stripes!
        c.line(12, 7, 14, 5, sal_hi)
        c.line(15, 7, 17, 5, sal_hi)
        c.line(18, 7, 20, 5, sal_hi)

        # Crisp dark nori seaweed belt hugging the center!
        c.rect(15, 5, 17, 10, nori)
        c.vline(15, 6, 9, nori_hi)
        return c.outlined(INK)

    if idx == 9:
        # ASTRO BUBBLE (retro glossy pale-cyan glass dome — strictly transparent center!)
        gl_hi = hx("#e8fbff")
        gl_lt = hx("#9beeff")
        gl_md = hx("#59c1db")
        col_wh = hx("#e8edf2")
        col_sh = hx("#8f9eb0")
        gold = hx("#ffda5c")

        cx, cy, rx, ry = 16.0, 13.0, 8.6, 8.2
        for y in range(3, 22):
            for x in range(6, 27):
                nx = (x - cx) / rx
                ny = (y - cy) / ry
                d = math.sqrt(nx * nx + ny * ny)
                if 0.87 <= d <= 1.02:
                    if nx + ny < -0.5:
                        c.px(x, y, gl_lt)
                    else:
                        c.px(x, y, gl_md)
        # Crisp bright white curved specular glass highlight arc on upper-left
        for gx, gy in [(10, 8), (11, 7), (12, 7), (10, 9), (9, 10)]:
            c.px(gx, gy, gl_hi)
        c.px(13, 6, gl_hi)
        c.px(10, 11, gl_lt)
        # Tiny counter-gleam dot on lower-right
        c.px(22, 16, gl_hi)
        # Sturdy retro spacesuit neck collar ring
        c.rect(10, 20, 22, 21, col_wh)
        c.hline(10, 22, 21, col_sh)
        c.rect(15, 20, 17, 21, gold)
        c.px(16, 20, hx("#e03c45"))
        # Dark outer outline ONLY around outside (keep glass interior clean!)
        img = c.to_image()
        arr = np.array(img, dtype=np.uint8)
        solid = arr[:, :, 3] > 0
        out = arr.copy()
        for y in range(32):
            for x in range(32):
                if solid[y, x]:
                    continue
                nx = (x - cx) / rx
                ny = (y - cy) / ry
                d = math.sqrt(nx * nx + ny * ny)
                if d >= 0.96 or y >= 19:
                    nb = False
                    for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        xx, yy = x + ox, y + oy
                        if 0 <= xx < 32 and 0 <= yy < 32 and solid[yy, xx]:
                            nb = True
                            break
                    if nb:
                        out[y, x] = INK
        return Image.fromarray(out, mode="RGBA")

    return c.to_image()


def build_hats_sheet() -> Image.Image:
    sheet = Image.new("RGBA", (320, 32), TRANSPARENT)
    for col in range(10):
        frame = draw_hat_frame(col)
        paste_frame(sheet, frame, col, 0, 32, 32)
    return sheet


# =============================================================================
# 3. WEAPONS SHEET — 192 x 32 (32x32, 6 cols x 1 row)
# Anchored near cat's right paw x=21..30, y=14..26 facing right
# =============================================================================
def draw_weapon_frame(idx: int) -> Image.Image:
    c = PixelCanvas(32, 32)
    if idx == 0:
        return c.to_image()

    if idx == 1:
        # KNIGHT SWORD (shiny angled steel shortsword w/ golden crossguard)
        s_sp = hx("#f2f7fa")
        s_lt = hx("#c8d2dc")
        s_md = hx("#7c8ba1")
        g_hi = hx("#ffe97d")
        g_md = hx("#d99a26")
        wood = hx("#6b442a")

        # Hilt & pommel near cat's paw (21,25)
        c.px(20, 26, g_md)
        c.px(21, 25, wood)
        c.px(22, 24, wood)
        # Golden angled crossguard
        c.line(20, 22, 24, 25, g_md)
        c.px(21, 22, g_hi)
        c.px(22, 23, g_hi)
        # Gleaming diagonal blade up to (30,13)
        for i in range(8):
            bx = 23 + i
            by = 22 - i
            c.px(bx, by, s_lt)
            if i < 7:
                c.px(bx - 1, by, s_sp)
                c.px(bx, by + 1, s_md)
        # Razor point
        c.px(30, 14, s_sp)
        c.px(30, 15, s_lt)
        return c.outlined(INK)

    if idx == 2:
        # BAMBOO ROD (graceful diagonal bamboo rod w/ hanging silver hook)
        bm_hi = hx("#d9c26c")
        bm_md = hx("#a89242")
        bm_dk = hx("#635421")
        line_c = hx("#dceef2")
        hook = hx("#d0dbe6")

        # Diagonal shaft from (19,26) to (29,6)
        pts = [
            (19, 26), (20, 24), (20, 25), (21, 22), (21, 23),
            (22, 20), (22, 21), (23, 18), (23, 19), (24, 16),
            (24, 17), (25, 14), (25, 15), (26, 12), (26, 13),
            (27, 10), (27, 11), (28, 8), (28, 9), (29, 6), (29, 7),
        ]
        for i, (rx, ry) in enumerate(pts):
            col = bm_dk if (i % 5 == 2) else (bm_hi if ry % 2 == 0 else bm_md)
            c.px(rx, ry, col)
            if ry > 18:
                c.px(rx + 1, ry, bm_md)
        # Tiny wooden handle wrap & brass reel
        c.rect(20, 24, 22, 25, hx("#784c2e"))
        c.px(22, 25, hx("#ffd559"))
        # Outline rod first, then add delicate crisp fishing line + silver J-hook
        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        for ly in range(7, 17):
            arr[ly, 30] = line_c if ly % 2 == 0 else hx("#98b7c4")
        # Silver hook + red tiny bobber bead
        arr[12, 30] = hx("#e03c45")
        arr[13, 30] = hx("#ffffff")
        arr[17, 30] = hook
        arr[18, 30] = hook
        arr[19, 29] = hook
        arr[18, 28] = hook
        arr[19, 30] = INK
        arr[20, 29] = INK
        return Image.fromarray(arr, mode="RGBA")

    if idx == 3:
        # BAGUETTE (golden-crust French baguette blade w/ score marks!)
        bg_sp = hx("#fff0c2")
        bg_hi = hx("#f7cc6f")
        bg_md = hx("#d9923b")
        bg_dk = hx("#9c581e")

        for i in range(11):
            bx = 20 + int(i * 0.9)
            by = 25 - int(i * 1.15)
            c.rect(bx, by, bx + 1, by + 2, bg_md)
            c.px(bx, by, bg_hi)
            c.px(bx + 1, by + 2, bg_dk)
        # Crisp diagonal baker score slashes
        for sx, sy in [(22, 22), (24, 19), (26, 16), (28, 13)]:
            c.px(sx, sy, bg_sp)
            c.px(sx + 1, sy + 1, bg_dk)
        return c.outlined(INK)

    if idx == 4:
        # FISHBONE (funny giant cartoon white fishbone club!)
        wh = hx("#ffffff")
        lt = hx("#dfe6f0")
        sh = hx("#9ca8ba")

        # Forked tail handle at bottom-left
        c.px(19, 25, lt)
        c.px(20, 27, sh)
        c.px(21, 25, wh)
        # Spine shaft up-right
        c.line(21, 25, 27, 15, wh)
        c.line(21, 26, 27, 16, sh)
        # 3 pairs of curved rib bones!
        for rx, ry in [(22, 23), (24, 20), (26, 17)]:
            c.line(rx - 2, ry - 1, rx + 2, ry + 1, lt)
            c.px(rx, ry, wh)
            c.px(rx + 2, ry + 1, sh)
        # Cartoonish fish skull at tip
        c.ellipse(28, 13, 2.2, 2.2, wh)
        c.px(29, 14, sh)
        c.px(28, 12, INK)  # Skull eye socket
        c.px(29, 11, lt)
        return c.outlined(INK)

    if idx == 5:
        # STAR WAND (purple wizard staff topped with glowing golden 4-point star!)
        wd_hi = hx("#8f6bd1")
        wd_md = hx("#58398f")
        wd_dk = hx("#361f61")
        st_w = hx("#fffde6")
        st_hi = hx("#ffe75c")
        st_md = hx("#e39519")

        # Staff shaft
        c.line(20, 26, 25, 17, wd_md)
        c.line(21, 26, 26, 17, wd_dk)
        c.px(22, 23, wd_hi)
        c.px(24, 19, wd_hi)
        # Gold ribbon ferrule
        c.hline(24, 26, 18, st_md)
        c.px(24, 18, st_hi)
        # Glowing golden star head centered at (26, 13)
        c.rect(25, 12, 27, 14, st_hi)
        c.vline(26, 10, 16, st_hi)
        c.hline(23, 29, 13, st_hi)
        c.px(26, 10, st_w)
        c.px(26, 13, st_w)
        c.px(25, 12, st_w)
        c.px(27, 14, st_md)
        c.px(29, 13, st_md)
        c.px(26, 16, st_md)
        img = c.outlined(INK)
        # Add 2 tiny floating un-outlined glint sparkles
        arr = np.array(img, dtype=np.uint8)
        arr[8, 29] = st_w
        arr[17, 29] = st_hi
        return Image.fromarray(arr, mode="RGBA")

    return c.to_image()


def build_weapons_sheet() -> Image.Image:
    sheet = Image.new("RGBA", (192, 32), TRANSPARENT)
    for col in range(6):
        frame = draw_weapon_frame(col)
        paste_frame(sheet, frame, col, 0, 32, 32)
    return sheet


# =============================================================================
# 4. ENEMIES SHEET — 144 x 180 (36x36, 4 cols x 5 rows, facing LEFT, feet y=32)
# Rows: 0=crow, 1=slime, 2=crab, 3=raccoon, 4=baron_crow
# Cols: 0=idle/walk0, 1=walk1, 2=attack, 3=hurt
# =============================================================================
def draw_crow(anim: int) -> Image.Image:
    c = PixelCanvas(36, 36)
    f_sp = hx("#696285")
    f_lt = hx("#4c4663")
    f_md = hx("#2e2a3b")
    f_dk = hx("#1e1b29")
    bk_hi = hx("#ffc247")
    bk_md = hx("#e08b22")
    bk_dk = hx("#9c5214")
    leg = hx("#db842e")
    eye = hx("#ffe047")

    dx = -2 if anim == 2 else (2 if anim == 3 else 0)
    dy = -2 if anim == 1 else (0 if anim in (0, 2) else -1)

    # Skinny orange talons touching y=31 (outline y=32)
    if anim == 1:
        c.vline(16 + dx, 27, 29, leg)
        c.hline(14 + dx, 17 + dx, 29, leg)
        c.vline(21 + dx, 27, 30, leg)
        c.hline(19 + dx, 22 + dx, 30, leg)
    elif anim == 3:
        c.line(16 + dx, 27, 14 + dx, 31, leg)
        c.line(21 + dx, 27, 22 + dx, 31, leg)
    else:
        c.vline(16 + dx, 27, 31, leg)
        c.hline(13 + dx, 17 + dx, 31, leg)
        c.vline(21 + dx, 27, 31, leg)
        c.hline(18 + dx, 22 + dx, 31, leg)

    # Short ruffled fan tail poking right
    c.poly([(24 + dx, 22 + dy), (31 + dx, 18 + dy), (32 + dx, 23 + dy), (25 + dx, 25 + dy)], f_dk)
    c.line(25 + dx, 22 + dy, 30 + dx, 19 + dy, f_lt)
    c.line(26 + dx, 23 + dy, 31 + dx, 21 + dy, f_md)

    # Plump round grumpy body (matches Ref #1 crow!)
    c.ellipse_shaded(18 + dx, 21 + dy, 7.8, 6.6, f_lt, f_md, f_dk, spec=f_sp, lx=-0.25, ly=-0.65)
    # Fluffy breast feathers
    c.px(12 + dx, 23 + dy, f_dk)
    c.px(14 + dx, 25 + dy, f_dk)

    # Head merged smoothly on upper-left
    hx_c = 13 + dx
    hy_c = 16 + dy
    c.ellipse_shaded(hx_c, hy_c, 5.2, 4.8, f_lt, f_md, f_dk, spec=f_sp, lx=-0.3, ly=-0.7)
    # Spiky grumpy crown feather tufts
    c.line(hx_c + 1, hy_c - 5, hx_c + 3, hy_c - 7, f_lt)
    c.px(hx_c + 2, hy_c - 5, f_md)
    c.line(hx_c - 1, hy_c - 5, hx_c, hy_c - 6, f_sp)

    # Wing (resting, flapping up, wide attack slash, or ruffled!)
    if anim == 1:
        c.poly([(17 + dx, 18 + dy), (24 + dx, 10 + dy), (29 + dx, 13 + dy), (24 + dx, 21 + dy)], f_lt)
        c.line(18 + dx, 17 + dy, 24 + dx, 11 + dy, f_sp)
        c.line(22 + dx, 19 + dy, 27 + dx, 14 + dy, f_dk)
        c.px(28 + dx, 15 + dy, f_md)
    elif anim == 2:
        c.poly([(16 + dx, 17 + dy), (23 + dx, 9 + dy), (30 + dx, 11 + dy), (26 + dx, 20 + dy)], f_lt)
        c.line(18 + dx, 16 + dy, 25 + dx, 10 + dy, f_sp)
        c.line(22 + dx, 17 + dy, 28 + dx, 13 + dy, f_dk)
    elif anim == 3:
        c.poly([(18 + dx, 20 + dy), (26 + dx, 14 + dy), (28 + dx, 19 + dy), (22 + dx, 24 + dy)], f_md)
        c.line(20 + dx, 19 + dy, 26 + dx, 15 + dy, f_lt)
    else:
        c.ellipse_shaded(21 + dx, 21 + dy, 5.5, 3.6, f_lt, f_md, f_dk, lx=-0.2, ly=-0.6)
        c.line(17 + dx, 20 + dy, 24 + dx, 20 + dy, f_sp)
        c.line(18 + dx, 23 + dy, 25 + dx, 22 + dy, INK_SOFT)
        c.px(25 + dx, 21 + dy, f_lt)
        c.px(26 + dx, 22 + dy, f_dk)

    # Sharp amber hooked beak pointing LEFT!
    if anim == 2:
        # Open shrieking peck!
        c.poly([(9 + dx, 15 + dy), (3 + dx, 13 + dy), (9 + dx, 17 + dy)], bk_hi)
        c.poly([(9 + dx, 18 + dy), (4 + dx, 20 + dy), (9 + dx, 20 + dy)], bk_dk)
        c.px(8 + dx, 17 + dy, hx("#c93842"))
    else:
        c.poly([(9 + dx, 15 + dy), (4 + dx, 17 + dy), (9 + dx, 19 + dy)], bk_md)
        c.line(8 + dx, 15 + dy, 5 + dx, 16 + dy, bk_hi)
        c.hline(6 + dx, 8 + dx, 18 + dy, bk_dk)
        c.px(4 + dx, 18 + dy, bk_dk)

    # Angry furrowed yellow eye!
    if anim == 3:
        # Shocked wide O / X hurt eye
        c.rect(hx_c - 3, hy_c - 1, hx_c - 1, hy_c + 1, hx("#ffffff"))
        c.px(hx_c - 2, hy_c, INK)
        # Tiny comic sweat/feather puff
        c.px(hx_c + 6, hy_c - 5, f_lt)
    else:
        c.rect(hx_c - 3, hy_c - 1, hx_c - 1, hy_c + 1, eye)
        c.px(hx_c - 3, hy_c, INK)
        c.px(hx_c - 1, hy_c - 1, hx("#fff7b8"))
        # Grumpy diagonal brow overhanging eye!
        c.px(hx_c - 3, hy_c - 1, INK)
        c.px(hx_c - 2, hy_c - 2, INK)
        c.px(hx_c - 1, hy_c - 2, f_sp)

    return c.outlined(INK)


def draw_slime(anim: int) -> Image.Image:
    c = PixelCanvas(36, 36)
    g_sp = hx("#ebffd6")
    g_hi = hx("#9fd968")
    g_lt = hx("#7cb565")
    g_md = hx("#578a52")
    g_dk = hx("#32593a")
    mud = hx("#3d342b")

    dx = -2 if anim == 2 else (2 if anim == 3 else 0)
    if anim == 1:  # tall bouncy stretch hop
        cx, cy, rx, ry = 18 + dx, 21, 7.6, 8.6
    elif anim == 2:  # splat lunge left
        cx, cy, rx, ry = 17 + dx, 24, 10.2, 6.8
    elif anim == 3:  # squished recoil
        cx, cy, rx, ry = 19 + dx, 25, 9.6, 6.2
    else:
        cx, cy, rx, ry = 18 + dx, 23, 8.8, 7.5

    # Smooth organic RPG droplet jelly dome resting snugly on y=31 (outline y=32)
    bot_y = 30 if anim == 1 else 31
    top_y = int(round(cy - ry))
    for y in range(top_y, bot_y + 1):
        t = (y - top_y) / max(1.0, bot_y - top_y)
        # Rounded top swelling softly into wide cozy jelly base!
        half_w = rx * math.sin(min(1.0, t ** 0.72) * math.pi * 0.62)
        if y == bot_y:
            half_w *= 0.90
        for x in range(int(math.floor(cx - half_w)), int(math.ceil(cx + half_w)) + 1):
            nx = (x - cx) / max(1.0, rx)
            ny = (t - 0.42) * 2.0
            dot = -nx * 0.35 - ny * 0.68
            if y >= bot_y - 1 or dot < -0.35:
                col = g_dk
            elif dot > 0.48:
                col = g_hi
            elif dot > 0.08:
                col = g_lt
            else:
                col = g_md
            c.px(x, y, col)
    # Glossy jelly curved specular bubble highlight!
    c.line(int(cx - rx * 0.46), int(top_y + 3), int(cx - rx * 0.14), int(top_y + 2), g_sp)
    c.px(int(cx - rx * 0.52), int(top_y + 5), g_sp)
    # Mossy mud speckles inside lower jelly
    for mx, my in [(cx - 4, bot_y - 2), (cx + 2, bot_y - 2), (cx + 5, bot_y - 3), (cx - 1, bot_y - 3)]:
        if c.is_solid(mx, my):
            c.px(mx, my, mud)

    # Cute twin-leaf woodland sprout on top!
    sy = int(cy - ry)
    c.vline(cx, sy - 4, sy, hx("#4e8732"))
    c.poly([(cx, sy - 4), (cx - 4, sy - 7), (cx - 5, sy - 4), (cx - 1, sy - 3)], g_hi)
    c.px(cx - 3, sy - 6, g_sp)
    c.poly([(cx, sy - 3), (cx + 4, sy - 6), (cx + 4, sy - 3), (cx + 1, sy - 2)], g_lt)
    c.px(cx + 3, sy - 5, g_hi)

    # Grumpy cute face pointing LEFT
    ey = cy + 1
    if anim == 3:
        # X_X hurt face
        c.px(cx - 5, ey - 1, INK); c.px(cx - 3, ey + 1, INK)
        c.px(cx - 3, ey - 1, INK); c.px(cx - 5, ey + 1, INK)
        c.px(cx - 4, ey, INK)
        c.px(cx, ey - 1, INK); c.px(cx + 2, ey + 1, INK)
        c.px(cx + 2, ey - 1, INK); c.px(cx, ey + 1, INK)
        c.px(cx + 1, ey, INK)
        c.hline(cx - 3, cx - 1, ey + 3, INK)
    else:
        c.rect(cx - 5, ey - 1, cx - 4, ey + 1, INK)
        c.px(cx - 5, ey - 1, hx("#ffffff"))
        c.rect(cx, ey - 1, cx + 1, ey + 1, INK)
        c.px(cx, ey - 1, hx("#ffffff"))
        # Grumpy brows
        c.px(cx - 4, ey - 2, g_dk)
        c.px(cx, ey - 2, g_dk)
        # Wobbly frown or open lunge mouth
        if anim == 2:
            c.rect(cx - 3, ey + 2, cx - 1, ey + 3, hx("#273b2c"))
        else:
            c.hline(cx - 3, cx - 1, ey + 2, INK)
            c.px(cx - 4, ey + 3, INK)
            c.px(cx, ey + 3, INK)

    return c.outlined(INK)


def draw_crab(anim: int) -> Image.Image:
    c = PixelCanvas(36, 36)
    r_hi = hx("#f57367")
    r_md = hx("#c94646")
    r_dk = hx("#8f2b35")
    r_dp = hx("#5c1a25")
    st_hi = hx("#dce4ed")
    st_md = hx("#92a1b5")
    st_dk = hx("#525e70")

    dx = -2 if anim == 2 else (2 if anim == 3 else 0)
    dy = -1 if anim == 1 else 0

    # Jointed scuttling crab legs touching y=31
    leg_off = 1 if anim == 1 else 0
    for i, lx in enumerate((12, 16, 21, 25)):
        lift = leg_off if (i % 2 == 0) else (1 - leg_off)
        if anim in (0, 2, 3):
            lift = 0
        c.line(lx + dx, 26 + dy, lx + (2 if lx > 18 else -2) + dx, 31 - lift, r_dk, thick=2)
        c.px(lx + (2 if lx > 18 else -2) + dx, 31 - lift, r_dp)

    # Armored wide carapace shell
    c.ellipse_shaded(19 + dx, 23 + dy, 8.6, 5.2, r_hi, r_md, r_dk, lx=-0.25, ly=-0.7)
    c.hline(12 + dx, 26 + dx, 27 + dy, r_dp)
    # Tin-plated riveted steel armor band across top of shell!
    c.ellipse_shaded(19 + dx, 20 + dy, 6.2, 2.7, st_hi, st_md, st_dk, lx=-0.3, ly=-0.7)
    for rx in (15, 19, 23):
        c.px(rx + dx, 20 + dy, st_dk)
        c.px(rx + dx, 19 + dy, st_hi)

    # Angry stalked eyes on upper left/front
    for ex in (14, 19):
        c.vline(ex + dx, 14 + dy, 17 + dy, r_md)
        c.rect(ex - 1 + dx, 12 + dy, ex + 1 + dx, 14 + dy, hx("#fff9e6"))
        if anim == 3:
            c.px(ex + dx, 13 + dy, INK)
        else:
            c.px(ex - 1 + dx, 13 + dy, INK)
            c.hline(ex - 1 + dx, ex + 1 + dx, 12 + dy, INK)

    # Big chunky snapping left claw (front weapon!)
    cx_claw = 8 + dx - (2 if anim == 2 else 0)
    cy_claw = 20 + dy - (2 if anim == 1 else 0)
    c.line(12 + dx, 23 + dy, cx_claw + 2, cy_claw + 1, r_dk, thick=2)
    c.ellipse_shaded(cx_claw, cy_claw, 4.0, 3.2, r_hi, r_md, r_dk, lx=-0.3, ly=-0.6)
    # Pincer V-mouth notch
    if anim == 2:
        c.rect(cx_claw - 4, cy_claw - 1, cx_claw - 1, cy_claw + 1, TRANSPARENT)
        c.hline(cx_claw - 4, cx_claw - 2, cy_claw - 2, st_hi)
        c.hline(cx_claw - 4, cx_claw - 2, cy_claw + 2, r_hi)
    else:
        c.hline(cx_claw - 4, cx_claw - 1, cy_claw, INK)
    # Secondary back claw on right
    c.ellipse_shaded(28 + dx, 21 + dy, 2.8, 2.3, r_hi, r_md, r_dk)
    c.px(26 + dx, 21 + dy, INK)

    return c.outlined(INK)


def draw_raccoon(anim: int) -> Image.Image:
    c = PixelCanvas(36, 36)
    g_hi = hx("#a8a4b3")
    g_md = hx("#75717d")
    g_dk = hx("#4d4a54")
    mask = hx("#25212e")
    wh = hx("#edeae4")
    sack_hi = hx("#d9b482")
    sack_md = hx("#b08758")
    sack_dk = hx("#785735")

    dx = -2 if anim == 2 else (2 if anim == 3 else 0)
    dy = -1 if anim == 1 else 0

    # Fluffy banded striped raccoon tail curving up-right!
    tpts = [(23, 25), (26, 24), (28, 22), (30, 19), (30, 16), (29, 14)]
    for i, (tx, ty) in enumerate(tpts):
        col = mask if (i % 2 == 1) else g_hi
        col_b = mask if (i % 2 == 1) else g_md
        c.rect(tx + dx - 1, ty + dy - 1, tx + dx + 1, ty + dy + 1, col_b)
        c.px(tx + dx - 1, ty + dy - 1, col)

    # Legs / dark bandit paws touching y=31
    if anim == 1:
        c.rect(13 + dx, 27, 15 + dx, 30, mask)
        c.rect(19 + dx, 27, 21 + dx, 31, mask)
    elif anim == 2:
        c.rect(11 + dx, 27, 14 + dx, 31, mask)
        c.rect(20 + dx, 27, 22 + dx, 31, mask)
    else:
        c.rect(13 + dx, 27, 15 + dx, 31, mask)
        c.rect(19 + dx, 27, 21 + dx, 31, mask)

    # Plump furry bandit body
    c.ellipse_shaded(17 + dx, 23 + dy, 5.6, 5.0, g_hi, g_md, g_dk, lx=-0.3, ly=-0.6)
    c.ellipse(15 + dx, 24 + dy, 2.5, 3.0, wh)

    # Cheeky burlap loot sack slung over back!
    c.ellipse_shaded(23 + dx, 18 + dy, 4.4, 4.2, sack_hi, sack_md, sack_dk, lx=-0.3, ly=-0.6)
    c.px(20 + dx, 15 + dy, hx("#e03c45"))  # Rope tie
    c.px(22 + dx, 17 + dy, sack_dk)        # Patch line
    c.px(23 + dx, 18 + dy, sack_dk)

    # Raccoon head facing LEFT
    hx_c, hy_c = 14 + dx, 15 + dy
    # Cute rounded-point ears w/ pale rims
    c.poly([(hx_c - 4, hy_c - 3), (hx_c - 3, hy_c - 7), (hx_c - 1, hy_c - 3)], g_dk)
    c.px(hx_c - 3, hy_c - 6, wh)
    c.poly([(hx_c + 1, hy_c - 3), (hx_c + 3, hy_c - 7), (hx_c + 4, hy_c - 3)], g_dk)
    c.px(hx_c + 3, hy_c - 6, wh)

    c.ellipse_shaded(hx_c, hy_c, 5.8, 4.5, g_hi, g_md, g_dk, lx=-0.25, ly=-0.65)
    # Dark bandit eye mask!
    c.rect(hx_c - 5, hy_c - 1, hx_c + 3, hy_c + 1, mask)
    c.hline(hx_c - 4, hx_c + 2, hy_c - 2, wh)  # White eyebrow highlight rim
    # Pointy white snout poking LEFT
    c.rect(hx_c - 6, hy_c + 1, hx_c - 2, hy_c + 3, wh)
    c.px(hx_c - 6, hy_c + 1, mask)  # Button nose
    # Mischievous squinting eyes
    if anim == 3:
        c.rect(hx_c - 4, hy_c - 1, hx_c - 3, hy_c, hx("#ffffff"))
        c.rect(hx_c, hy_c - 1, hx_c + 1, hy_c, hx("#ffffff"))
    else:
        c.px(hx_c - 4, hy_c, hx("#ffe866"))
        c.px(hx_c, hy_c, hx("#ffe866"))

    # Front paw swiping left during attack!
    if anim == 2:
        c.rect(6 + dx, 21 + dy, 11 + dx, 23 + dy, mask)
        c.px(6 + dx, 21 + dy, wh)  # Tiny claws
        c.px(6 + dx, 23 + dy, wh)
    else:
        c.rect(11 + dx, 22 + dy, 13 + dx, 24 + dy, mask)

    return c.outlined(INK)


def draw_baron_crow(anim: int) -> Image.Image:
    """BIG regal grumpy Baron Crow BOSS filling 36x36 w/ crimson cape & Golden Sardine Crown!"""
    c = PixelCanvas(36, 36)
    f_sp = hx("#756c96")
    f_lt = hx("#4e4669")
    f_md = hx("#2c273b")
    f_dk = hx("#1c1826")
    cp_hi = hx("#f25059")
    cp_md = hx("#c42535")
    cp_dk = hx("#7a1322")
    erm = hx("#faf1de")
    g_sp = hx("#fff9c7")
    g_hi = hx("#ffe26a")
    g_md = hx("#e09f24")
    g_dk = hx("#9c5f11")
    bk_hi = hx("#ffd059")
    bk_md = hx("#e08b22")
    bk_dk = hx("#944d12")
    ruby = hx("#ff3b5c")

    dx = -1 if anim == 2 else (1 if anim == 3 else 0)
    dy = -1 if anim == 1 else 0

    # Dramatic billowing crimson royal velvet cape sweeping back-right (strictly inside x<=33!)
    cape_flare = 2 if anim in (1, 2) else 0
    c.poly(
        [
            (16 + dx, 15 + dy),
            (min(32, 30 + dx + (1 if cape_flare else 0)), 17 + dy - cape_flare),
            (33, 30),
            (22 + dx, 31),
            (17 + dx, 26 + dy),
        ],
        cp_md,
    )
    c.line(18 + dx, 16 + dy, min(31, 29 + dx), 18 + dy - cape_flare, cp_hi)
    c.line(22 + dx, 22 + dy, 31, 26, cp_hi)
    c.line(23 + dx, 26, 32, 30, cp_dk)
    c.hline(22 + dx, 32, 30, g_md)  # Gold embroidered cape hem!
    c.hline(24 + dx, 31, 31, cp_dk)

    # Sturdy golden-orange armored boss talons touching y=32 (outline y=33)
    c.rect(12 + dx, 28, 14 + dx, 32, bk_md)
    c.hline(9 + dx, 15 + dx, 32, bk_hi)
    c.rect(19 + dx, 28, 21 + dx, 32, bk_md)
    c.hline(16 + dx, 22 + dx, 32, bk_hi)

    # Massive imposing raven-indigo body!
    c.ellipse_shaded(17 + dx, 22 + dy, 9.2, 8.2, f_lt, f_md, f_dk, spec=f_sp, lx=-0.3, ly=-0.65)
    # Fluffy cream-ermine spotted royal collar!
    c.ellipse(15 + dx, 17 + dy, 7.6, 2.3, erm)
    for ex in (10, 14, 18, 21):
        c.px(ex + dx, 17 + dy, INK)
    c.px(13 + dx, 18 + dy, ruby)  # Royal clasp brooch
    c.px(14 + dx, 18 + dy, g_hi)

    # Broad regal head
    hx_c, hy_c = 14 + dx, 13 + dy
    c.ellipse_shaded(hx_c, hy_c, 6.4, 5.2, f_lt, f_md, f_dk, spec=f_sp, lx=-0.3, ly=-0.7)

    # Wide flapping feathered wing!
    if anim in (1, 2):
        c.poly([(18 + dx, 19 + dy), (27 + dx, 9 + dy), (33, 12 + dy), (28 + dx, 22 + dy)], f_lt)
        c.line(20 + dx, 18 + dy, 28 + dx, 10 + dy, f_sp)
        c.line(24 + dx, 19 + dy, 31, 14 + dy, f_dk)
        c.line(22 + dx, 21 + dy, 30, 17 + dy, f_dk)
    else:
        c.ellipse_shaded(22 + dx, 22 + dy, 6.2, 4.4, f_lt, f_md, f_dk, spec=f_sp, lx=-0.25, ly=-0.6)
        c.line(18 + dx, 24 + dy, 27 + dx, 22 + dy, INK_SOFT)
        c.line(19 + dx, 22 + dy, 26 + dx, 21 + dy, f_sp)

    # Big hooked regal amber beak pointing LEFT
    if anim == 2:
        c.poly([(9 + dx, 11 + dy), (2, 10 + dy), (9 + dx, 14 + dy)], bk_hi)
        c.poly([(9 + dx, 15 + dy), (3, 18 + dy), (9 + dx, 17 + dy)], bk_dk)
        c.rect(6 + dx, 14 + dy, 8 + dx, 15 + dy, cp_hi)
    else:
        c.poly([(9 + dx, 11 + dy), (2, 14 + dy), (9 + dx, 16 + dy)], bk_md)
        c.line(8 + dx, 11 + dy, 3, 13 + dy, bk_hi)
        c.hline(4, 8 + dx, 15 + dy, bk_dk)
        c.px(2, 15 + dy, bk_dk)

    # Fierce glowing amber boss eye & monocle ring glint!
    if anim == 3:
        c.rect(hx_c - 4, hy_c - 2, hx_c - 1, hy_c + 1, hx("#ffffff"))
        c.px(hx_c - 3, hy_c, INK)
    else:
        c.rect(hx_c - 4, hy_c - 1, hx_c - 1, hy_c + 1, hx("#ffea4d"))
        c.px(hx_c - 4, hy_c, hx("#ff3b3b"))
        c.px(hx_c - 3, hy_c, INK)
        c.px(hx_c - 1, hy_c - 1, hx("#ffffff"))
        # Dramatic thick grumpy angled brow
        c.line(hx_c - 5, hy_c - 2, hx_c - 1, hy_c - 3, INK)
        c.px(hx_c - 4, hy_c - 1, INK)
        # Tiny gold monocle rim bottom
        c.hline(hx_c - 4, hx_c - 1, hy_c + 2, g_hi)

    # GLEAMING GOLDEN SARDINE CROWN tilted jauntily on head!!
    cy_cr = 6 + dy
    c.rect(9 + dx, cy_cr, 20 + dx, cy_cr + 2, g_hi)
    c.hline(9 + dx, 20 + dx, cy_cr + 2, g_md)
    c.hline(10 + dx, 19 + dx, cy_cr + 3, g_dk)
    # Tail fin sticking right
    c.poly([(20 + dx, cy_cr + 1), (23 + dx, cy_cr - 2), (23 + dx, cy_cr + 3)], g_hi)
    c.px(23 + dx, cy_cr - 2, g_sp)
    # Tall regal crown peaks!
    for sx, sh in [(10, cy_cr - 3), (14, cy_cr - 4), (18, cy_cr - 3)]:
        c.vline(sx + dx, sh, cy_cr, g_hi)
        c.px(sx + dx, sh, g_sp)
        c.px(sx + dx + 1, sh + 1, g_md)
    c.rect(13 + dx, cy_cr + 1, 15 + dx, cy_cr + 2, ruby)
    c.px(13 + dx, cy_cr + 1, hx("#ffb3c1"))
    c.px(10 + dx, cy_cr + 1, hx("#45e0d0"))
    c.px(18 + dx, cy_cr + 1, hx("#45e0d0"))

    return c.outlined(INK)


def build_enemies_sheet() -> Image.Image:
    sheet = Image.new("RGBA", (144, 180), TRANSPARENT)
    drawers = [draw_crow, draw_slime, draw_crab, draw_raccoon, draw_baron_crow]
    for r, fn in enumerate(drawers):
        for col in range(4):
            paste_frame(sheet, fn(col), col, r, 36, 36)
    return sheet


# =============================================================================
# 5. FISH SHEET — 288 x 32 (24x16, 12 cols x 2 rows, facing RIGHT)
# Row 0 = tail up/mid, Row 1 = tail swung down
# =============================================================================
def draw_fish_frame(species: int, tail_down: bool) -> Image.Image:
    c = PixelCanvas(24, 16)
    ty = 1 if tail_down else -1

    def tail_fork(x_join: int, y_mid: int, length: int, spread: int, col_hi: RGBA, col_dk: RGBA) -> None:
        c.poly(
            [
                (x_join, y_mid),
                (x_join - length, y_mid - spread + ty),
                (x_join - length + 1, y_mid + ty),
                (x_join - length, y_mid + spread + ty),
            ],
            col_hi,
        )
        c.line(x_join - 1, y_mid + 1, x_join - length, y_mid + spread + ty, col_dk)

    if species == 0:  # minnow
        tail_fork(7, 8, 4, 3, hx("#92b5ad"), hx("#557a75"))
        c.ellipse_shaded(13, 8, 6.0, 2.8, hx("#d9e8e3"), hx("#92b5ad"), hx("#557a75"), lx=0.1, ly=-0.8)
        c.hline(9, 17, 6, hx("#557a75"))
        c.hline(10, 17, 9, hx("#edf7f4"))
        c.px(12, 4, hx("#7ca39c"))
        c.px(13, 5, hx("#7ca39c"))
        c.px(17, 7, INK)
        c.px(16, 7, hx("#ffffff"))
        c.px(15, 8, hx("#557a75"))

    elif species == 1:  # sardine (silver-teal w/ dark back — matches Ref #3!)
        tail_fork(6, 8, 4, 3, hx("#6fa8b5"), hx("#265266"))
        c.ellipse_shaded(13, 8, 7.0, 3.2, hx("#e6f5f7"), hx("#8ec3cc"), hx("#4e8a99"), lx=0.0, ly=-0.7)
        c.ellipse(13, 6, 5.8, 1.3, hx("#27596e"))
        c.hline(9, 18, 8, hx("#ffffff"))  # Gleaming silver stripe
        for sx in (10, 12, 14):
            c.px(sx, 7, hx("#1e4457"))
        c.hline(11, 14, 4, hx("#3a778c"))
        c.px(18, 7, INK)
        c.px(16, 8, hx("#326c82"))

    elif species == 2:  # carp (plump warm bronze-olive)
        tail_fork(6, 8, 4, 4, hx("#9e733b"), hx("#5c4324"))
        c.ellipse_shaded(13, 8, 6.8, 4.3, hx("#e0b56c"), hx("#a87b3e"), hx("#5c4324"), lx=-0.1, ly=-0.7)
        c.hline(9, 17, 11, hx("#e8d0a0"))
        # Subtle scale pattern
        for sy in (6, 8):
            for sx in range(9, 16, 2):
                c.px(sx + (sy % 2), sy, hx("#6e4f28"))
        c.hline(10, 15, 3, hx("#876030"))
        c.px(12, 12, hx("#a87b3e"))
        c.px(18, 7, INK)
        c.px(17, 6, hx("#fff2cc"))
        c.px(20, 10, hx("#b88844"))  # Barbel!

    elif species == 3:  # perch (green w/ dark vertical stripes + orange fins)
        tail_fork(6, 8, 4, 3, hx("#e88438"), hx("#a84d1b"))
        c.ellipse_shaded(13, 8, 6.8, 3.8, hx("#b5cf57"), hx("#6b963d"), hx("#355c28"), lx=0.0, ly=-0.7)
        c.hline(9, 17, 10, hx("#e8ebad"))
        for sx in (9, 12, 15):
            c.vline(sx, 5, 9, hx("#274720"))
        # Spiky dorsal fin
        for sx in (10, 12, 14):
            c.px(sx, 3, hx("#4e782e"))
            c.px(sx + 1, 4, hx("#6b963d"))
        c.hline(12, 14, 12, hx("#e87a35"))
        c.px(18, 7, hx("#ffe866"))
        c.px(18, 8, INK)

    elif species == 4:  # trout (aqua-teal w/ salmon stripe & dots)
        tail_fork(6, 8, 4, 3, hx("#458b94"), hx("#234f59"))
        c.ellipse_shaded(13, 8, 7.2, 3.3, hx("#78c4bd"), hx("#3e878c"), hx("#24555e"), lx=0.0, ly=-0.7)
        c.hline(8, 17, 8, hx("#f58c8c"))  # Rainbow salmon stripe
        c.hline(10, 17, 10, hx("#e0f2ef"))
        for sx, sy in [(9, 6), (11, 5), (13, 6), (15, 5), (10, 7), (14, 7)]:
            c.px(sx, sy, hx("#1c3d45"))
        c.hline(11, 13, 4, hx("#36727a"))
        c.px(18, 7, INK)
        c.px(17, 7, hx("#ffffff"))

    elif species == 5:  # salmon (rich coral-pink w/ teal back)
        tail_fork(6, 8, 4, 3, hx("#3b7c85"), hx("#214c54"))
        c.ellipse_shaded(13, 8, 7.4, 3.5, hx("#ffa594"), hx("#e8645a"), hx("#ab3a3a"), lx=0.0, ly=-0.5)
        c.ellipse(13, 5.8, 6.2, 1.4, hx("#2f6f78"))
        c.hline(10, 16, 4, hx("#4e999e"))
        c.px(20, 9, hx("#d4534c"))  # Hooked jaw hint
        c.px(18, 7, INK)
        c.px(16, 8, hx("#b84343"))
        c.hline(12, 14, 11, hx("#f28b7d"))

    elif species == 6:  # puffer (round yellow spiky grumpy fish!)
        # Cute small fluttering tail
        c.poly([(5, 8), (2, 6 + ty), (2, 10 + ty)], hx("#f0c435"))
        c.ellipse_shaded(13, 8, 6.2, 5.4, hx("#fff282"), hx("#f0c435"), hx("#b8821d"), lx=-0.25, ly=-0.65)
        c.ellipse(13, 10.5, 4.5, 2.3, hx("#fffbe0"))
        # Spiky pixel spines around round body!
        for sx, sy in [(10, 2), (14, 2), (17, 3), (8, 5), (10, 13), (15, 13), (18, 12)]:
            c.px(sx, sy, hx("#d69a22"))
        # Soft back freckles
        c.px(10, 6, hx("#b8821d"))
        c.px(13, 5, hx("#b8821d"))
        # Grumpy wide eye + cute 'o' pout mouth!
        c.rect(16, 6, 17, 7, hx("#ffffff"))
        c.px(17, 7, INK)
        c.hline(16, 17, 5, hx("#8f5d0f"))
        c.px(19, 9, hx("#e07060"))
        c.px(11, 9, hx("#fff5a8"))  # Tiny fin

    elif species == 7:  # koi (ivory white w/ vivid vermilion & charcoal calico spots!)
        tail_fork(6, 8, 4, 4, hx("#fcf7eb"), hx("#d6cbb8"))
        c.ellipse_shaded(13, 8, 7.0, 3.8, hx("#ffffff"), hx("#f7f0e1"), hx("#cfc3ae"), lx=0.0, ly=-0.7)
        # Vivid vermilion-orange patches
        c.ellipse(11, 6.5, 2.3, 1.8, hx("#f25029"))
        c.ellipse(16, 7.2, 2.0, 1.8, hx("#f25029"))
        c.px(16, 6, hx("#ff7d4d"))
        # Crisp charcoal spots
        c.rect(13, 7, 14, 8, hx("#2b2733"))
        c.px(9, 8, hx("#2b2733"))
        # Flowing ribbon fins
        c.hline(10, 14, 3, hx("#fffaf0"))
        c.rect(12, 11, 14, 12, hx("#f7f0e1"))
        c.px(18, 7, INK)
        c.px(20, 10, hx("#f25029"))  # Cute whisker barbel

    elif species == 8:  # tuna (sleek deep bluefin w/ silver belly & yellow finlets!)
        # Crescent sickle tail
        c.poly([(6, 8), (2, 3 + ty), (4, 8 + ty // 2), (2, 13 + ty)], hx("#2b4c7e"))
        c.ellipse_shaded(14, 8, 8.0, 4.0, hx("#4e84c2"), hx("#2b4c7e"), hx("#1b3257"), lx=0.0, ly=-0.8)
        c.ellipse(14, 9.6, 6.6, 2.0, hx("#dce8f2"))
        c.hline(10, 19, 11, hx("#a9c0d6"))
        # Swept dorsal fin + iconic yellow finlets!
        c.poly([(13, 4), (11, 1), (15, 4)], hx("#2b4c7e"))
        for fx in (7, 9, 11):
            c.px(fx, 4, hx("#ffd94a"))
            c.px(fx, 12, hx("#ffd94a"))
        c.px(19, 7, hx("#ffffff"))
        c.px(20, 7, INK)
        c.line(13, 9, 10, 10, hx("#5d92cc"))

    elif species == 9:  # cherry_shrimp (adorable curved sakura pink prawn w/ antennae!)
        sh_hi = hx("#ffd9e5")
        sh_md = hx("#ff8fb1")
        sh_dk = hx("#cf4e77")
        # Fan tail
        c.poly([(6, 10), (3, 9 + ty), (3, 12 + ty)], sh_dk)
        # Segmented arched body
        for i, (sx, sy) in enumerate([(7, 9), (9, 8), (11, 7), (13, 7), (15, 7), (17, 8)]):
            c.ellipse(sx, sy, 1.8, 2.1, sh_md if i % 2 == 0 else sh_hi)
            c.px(sx, sy + 2, sh_dk)
        # Tiny paddle legs underneath
        for lx in (10, 12, 14, 16):
            c.px(lx, 10 + (1 if tail_down and lx % 4 == 0 else 0), sh_dk)
        # Bead eye & swept antennae!
        c.px(18, 7, INK)
        c.px(19, 8, sh_md)
        c.line(18, 6, 13, 3, sh_hi)
        c.line(19, 7, 22, 5, sh_hi)

    elif species == 10:  # lanternfish (deep indigo angler w/ glowing cyan bulb!)
        tail_fork(6, 9, 3, 3, hx("#4c437d"), hx("#241e42"))
        c.ellipse_shaded(12, 9, 5.8, 4.2, hx("#564c8c"), hx("#2e274f"), hx("#1d1836"), lx=-0.2, ly=-0.7)
        # Bioluminescent belly dots
        for dx_dot in (9, 11, 13):
            c.px(dx_dot, 11, hx("#57f5ff"))
        # Cute little fang grin
        c.hline(14, 17, 11, hx("#141024"))
        c.px(15, 10, hx("#e8f7ff"))
        c.px(17, 10, hx("#e8f7ff"))
        c.px(15, 8, hx("#ffea78"))
        c.px(16, 8, INK)
        # Arching fishing lure stalk & glowing CYAN bulb (pulses brighter on swim frame 1!)
        c.line(14, 5, 18, 2, hx("#7c72b8"))
        c.line(18, 2, 20, 5, hx("#7c72b8"))
        c.rect(19, 5, 21, 7, hx("#5ef2ff") if tail_down else hx("#36e5f5"))
        c.px(20, 6, hx("#ffffff") if tail_down else hx("#d9ffff"))
        c.px(20, 5, hx("#d9ffff") if tail_down else hx("#b5fbff"))

    elif species == 11:  # golden_sardine (LEGENDARY gleaming gold w/ tiny crown!)
        g_sp = hx("#fffbe0")
        g_hi = hx("#ffe566")
        g_md = hx("#e39b1e")
        g_dk = hx("#9c5d0c")
        tail_fork(6, 9, 4, 3, g_hi, g_dk)
        c.ellipse_shaded(13, 9, 7.0, 3.4, g_hi, g_md, g_dk, spec=g_sp, lx=0.0, ly=-0.75)
        c.hline(9, 18, 9, g_sp)  # Dazzling gold sheen band!
        c.hline(10, 16, 11, g_hi)
        c.hline(11, 13, 5, g_hi)
        # TINY ROYAL CROWN on its head!!
        c.hline(15, 19, 5, g_hi)
        c.px(15, 3, g_sp); c.px(15, 4, g_hi)
        c.px(17, 2, g_sp); c.px(17, 3, g_hi); c.px(17, 4, g_hi)
        c.px(19, 3, g_sp); c.px(19, 4, g_hi)
        c.px(17, 5, hx("#ff3b5c"))  # Ruby gem
        c.px(18, 8, INK)
        c.px(17, 8, hx("#ffffff"))
        img = c.outlined(INK)
        # Crisp twinkle gleam pixels
        arr = np.array(img, dtype=np.uint8)
        arr[2, 10] = g_sp
        arr[3, 9] = g_hi
        arr[3, 11] = g_hi
        arr[4, 10] = g_sp
        return Image.fromarray(arr, mode="RGBA")

    return c.outlined(INK)


def build_fish_sheet() -> Image.Image:
    sheet = Image.new("RGBA", (288, 32), TRANSPARENT)
    for col in range(12):
        paste_frame(sheet, draw_fish_frame(col, False), col, 0, 24, 16)
        paste_frame(sheet, draw_fish_frame(col, True), col, 1, 24, 16)
    return sheet


# =============================================================================
# 6–13. WOODLAND GARDEN PROPS (Ref #2 & Ref #4 earthy olive aesthetic!)
# =============================================================================
def build_grass_tufts() -> Image.Image:
    """80 x 20 (20x20, 4 cols x 1 row) dark-outlined lush multi-blade olive tall grass."""
    sheet = Image.new("RGBA", (80, 20), TRANSPARENT)
    g0 = hx("#293d26")  # Pine shade root
    g1 = hx("#46612d")  # Deep grass
    g2 = hx("#69873d")  # Meadow olive
    g3 = hx("#95b254")  # Moss highlight
    g4 = hx("#b8cc6e")  # Sunny blade tip

    variants = [
        # (bx, tip_x, tip_y, thick) — fuller multi-blade Ref #2 meadow carpet tufts
        [(3, 1, 9, 1), (5, 3, 6, 2), (7, 5, 4, 2), (9, 8, 2, 2), (10, 11, 4, 2), (12, 13, 3, 2), (14, 16, 6, 1), (16, 18, 10, 1)],
        [(3, 4, 10, 1), (5, 6, 6, 2), (7, 9, 3, 2), (9, 11, 5, 2), (11, 13, 3, 2), (13, 16, 5, 2), (15, 18, 8, 1)],
        [(4, 2, 10, 1), (6, 4, 7, 2), (8, 7, 3, 2), (10, 10, 2, 2), (12, 12, 4, 2), (14, 15, 6, 2), (16, 18, 9, 1)],
        [(3, 2, 9, 1), (5, 4, 5, 2), (8, 7, 4, 2), (10, 10, 5, 2), (12, 13, 3, 2), (14, 16, 6, 2), (16, 18, 10, 1)],
    ]
    for col, blades in enumerate(variants):
        c = PixelCanvas(20, 20)
        # Solid grounded tuft base near y=15..17 (outline touches y=18!)
        c.ellipse(10, 16, 5.5, 2.0, g0)
        c.hline(6, 14, 15, g1)
        for bx, tx, ty, thick in blades:
            steps = max(4, 17 - ty)
            for s in range(steps + 1):
                t = s / steps
                # Slight natural parabolic blade curve
                px = bx + (tx - bx) * (t ** 1.35)
                py = 17 - (17 - ty) * t
                if t < 0.22:
                    col_b = g0
                elif t < 0.48:
                    col_b = g1
                elif t < 0.74:
                    col_b = g2
                elif t < 0.93:
                    col_b = g3
                else:
                    col_b = g4
                c.px(int(round(px)), int(round(py)), col_b)
                if thick == 2 and t < 0.65:
                    c.px(int(round(px)) + 1, int(round(py)), g1 if t < 0.4 else g2)
        if col == 3:
            # Tiny cream-butter woodland blossom buds!
            c.px(4, 5, hx("#fff4cf"))
            c.px(15, 5, hx("#ffe373"))
            c.px(10, 6, hx("#fff4cf"))
        paste_frame(sheet, c.outlined(INK), col, 0, 20, 20)
    return sheet


def build_tree_oak() -> Image.Image:
    """64 x 72 lush layered woodland oak tree matching Ref #4."""
    c = PixelCanvas(64, 72)
    b0 = hx("#2d1f26")
    b1 = hx("#4f3528")
    b2 = hx("#785239")
    b3 = hx("#a3734e")
    canopy_pal = [
        hx("#1e2e20"),
        hx("#293d26"),
        hx("#46612d"),
        hx("#69873d"),
        hx("#95b254"),
        hx("#bdcf6b"),
    ]

    # Gnarled trunk & flared roots (bottom y=68 -> outline y=69)
    c.poly([(25, 38), (39, 38), (38, 59), (44, 66), (40, 68), (35, 65), (32, 69), (28, 66), (22, 68), (19, 66), (26, 59)], b1)
    # Branch forks rising into canopy
    c.line(28, 43, 19, 36, b1, thick=3)
    c.line(35, 43, 45, 36, b0, thick=3)
    # Warm dappled sunlight bark grooves on left/front!
    for y in range(41, 66):
        w_l = 27 - max(0, (y - 57) // 2)
        c.px(w_l, y, b2)
        c.px(w_l + 1, y, b3 if (y % 3 != 0) else b2)
        c.px(w_l + 2, y, b2)
        c.px(w_l + 4, y, b2 if ((y + 1) % 2 == 0) else b1)
        c.px(36 + max(0, (y - 58) // 2), y, b0)
        c.px(35, y, b0 if (y % 2 == 0) else b1)
    # Dark bark furrow lines & hollow knot
    c.vline(30, 45, 58, b0)
    c.vline(33, 49, 63, b0)
    c.ellipse(31, 52, 1.5, 2.0, b0)
    # Deep shade directly beneath canopy overhang
    c.rect(25, 38, 39, 44, b0)
    # Clinging olive moss cushions on roots
    c.ellipse(23, 66, 2.6, 1.4, hx("#46612d"))
    c.hline(22, 24, 65, hx("#69873d"))
    c.ellipse(40, 65, 2.2, 1.3, hx("#46612d"))
    c.px(39, 64, hx("#95b254"))

    # Lush overlapping layered leaf-cluster canopy (back -> mid -> sunny top!)
    back_clusters = [
        (16, 36, 11, 9, 101),
        (48, 36, 11, 9, 102),
        (32, 39, 14, 9, 103),
        (13, 26, 10, 9, 104),
        (51, 26, 10, 9, 105),
    ]
    for cx, cy, rx, ry, seed in back_clusters:
        draw_leaf_cluster(c, cx, cy, rx, ry, canopy_pal[:4], seed)

    mid_clusters = [
        (21, 29, 12, 10, 201),
        (43, 29, 12, 10, 202),
        (32, 31, 13, 10, 203),
        (17, 19, 10, 8, 204),
        (46, 19, 10, 8, 205),
    ]
    for cx, cy, rx, ry, seed in mid_clusters:
        draw_leaf_cluster(c, cx, cy, rx, ry, canopy_pal[1:5], seed)

    top_clusters = [
        (24, 16, 11, 9, 301),
        (39, 16, 10, 8, 302),
        (31, 12, 12, 8, 303),
        (27, 23, 9, 7, 304),
    ]
    for cx, cy, rx, ry, seed in top_clusters:
        draw_leaf_cluster(c, cx, cy, rx, ry, canopy_pal[2:6], seed)

    # Subtle internal dark cluster separation accents for rich hand-pixeled depth
    for ax, ay in [
        (19, 34), (20, 35), (21, 35), (38, 35), (39, 34),
        (27, 28), (28, 29), (29, 29), (36, 25), (37, 26),
        (15, 25), (46, 25), (22, 20), (23, 21),
    ]:
        c.px_if_solid(ax, ay, hx("#1e2e20"))

    return c.outlined(INK)


def build_bush_moss() -> Image.Image:
    """32 x 26 dark-outlined rounded woodland bush w/ leaf clusters & tiny blossoms."""
    c = PixelCanvas(32, 26)
    pal = [hx("#293d26"), hx("#46612d"), hx("#69873d"), hx("#95b254"), hx("#b8cc6e")]
    draw_leaf_cluster(c, 9, 17, 7, 6, pal[:4], 401)
    draw_leaf_cluster(c, 23, 17, 7, 6, pal[:4], 402)
    draw_leaf_cluster(c, 16, 18, 9, 6, pal[:4], 403)
    draw_leaf_cluster(c, 12, 12, 7, 6, pal[1:], 404)
    draw_leaf_cluster(c, 20, 12, 6, 5, pal[1:], 405)
    draw_leaf_cluster(c, 16, 10, 7, 5, pal[2:], 406)
    # 3 adorable tiny woodland blossoms!
    for fx, fy, fc, cc in [
        (9, 14, hx("#ffb8cf"), hx("#fff099")),
        (19, 11, hx("#fff7e0"), hx("#f5c242")),
        (23, 16, hx("#ffb8cf"), hx("#fff099")),
    ]:
        c.px(fx - 1, fy, fc); c.px(fx + 1, fy, fc)
        c.px(fx, fy - 1, fc); c.px(fx, fy + 1, fc)
        c.px(fx, fy, cc)
    return c.outlined(INK)


def build_rock_moss() -> Image.Image:
    """48 x 18 (24x18, 2 cols) mossy cool-grey granite boulders matching Ref #2 & #4."""
    sheet = Image.new("RGBA", (48, 18), TRANSPARENT)
    r_hi = hx("#95a19f")
    r_md = hx("#697373")
    r_dk = hx("#475054")
    r_dp = hx("#2e353b")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    m_dk = hx("#46612d")

    # Col 0: chunky dome boulder + companion pebble
    c0 = PixelCanvas(24, 18)
    c0.ellipse_shaded(10, 12, 7.6, 5.2, r_hi, r_md, r_dk, lx=-0.35, ly=-0.65)
    c0.hline(4, 16, 16, r_dp)
    c0.hline(5, 15, 15, r_dk)
    # Cracks & rock facet sheen
    c0.line(8, 12, 10, 14, r_dp)
    c0.line(13, 11, 14, 13, r_dp)
    c0.hline(5, 8, 11, r_hi)
    # Thick draping olive moss cap!
    c0.ellipse(9.5, 8.2, 5.5, 2.2, m_md)
    c0.hline(6, 12, 7, m_hi)
    c0.hline(7, 10, 6, hx("#b8cc6e"))
    for mx in (5, 8, 12, 14):
        c0.px(mx, 10, m_dk)
    # Companion pebble on right
    c0.ellipse_shaded(20, 14, 2.5, 2.0, r_hi, r_md, r_dp)
    paste_frame(sheet, c0.outlined(INK), 0, 0, 24, 18)

    # Col 1: flat stepped riverside twin-rock cluster
    c1 = PixelCanvas(24, 18)
    c1.ellipse_shaded(15, 12, 6.8, 4.6, r_hi, r_md, r_dk, lx=-0.3, ly=-0.7)
    c1.ellipse_shaded(7, 13, 5.2, 3.6, r_hi, r_md, r_dk, lx=-0.35, ly=-0.65)
    c1.hline(3, 20, 16, r_dp)
    c1.line(11, 11, 11, 15, r_dp)
    # Moss cushion draping across step
    c1.ellipse(15, 9, 4.8, 1.8, m_md)
    c1.hline(12, 17, 8, m_hi)
    c1.ellipse(7, 10.5, 3.2, 1.3, m_md)
    c1.hline(5, 8, 10, m_hi)
    c1.px(14, 11, m_dk)
    c1.px(18, 11, m_dk)
    paste_frame(sheet, c1.outlined(INK), 1, 0, 24, 18)
    return sheet


def build_fallen_log() -> Image.Image:
    """44 x 22 hollow dark-outlined oak log w/ olive moss & tiny mushrooms (Ref #2!)."""
    c = PixelCanvas(44, 22)
    b_hi = hx("#8f6546")
    b_md = hx("#69462e")
    b_dk = hx("#452c1e")
    b_dp = hx("#2b1b15")
    in_lt = hx("#a8805c")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    m_dk = hx("#46612d")

    # Slightly angled cylinder body from (8,14) to (38,10)
    for x in range(8, 39):
        t = (x - 8) / 30.0
        cy = 14.5 - 4.0 * t
        for dy in range(-5, 6):
            y = int(round(cy + dy))
            if dy <= -3:
                col = b_hi
            elif dy <= 0:
                col = b_md
            elif dy <= 3:
                col = b_dk
            else:
                col = b_dp
            # Furrowed horizontal bark grain streaks
            if (x * 3 + dy * 7) % 11 == 0 and -2 <= dy <= 2:
                col = b_dp
            elif (x + dy * 5) % 9 == 0 and -3 <= dy <= 0:
                col = b_hi
            c.px(x, y, col)

    # Rounded right cut edge
    c.ellipse(38, 10.5, 2.2, 4.5, b_dk)
    c.vline(39, 8, 13, b_dp)

    # Broken stubby branch snag sticking up!
    c.poly([(26, 8), (29, 3), (32, 4), (30, 8)], b_md)
    c.line(27, 7, 29, 3, b_hi)
    c.px(30, 3, in_lt)

    # Hollow concentric wood-grain front-left end!
    c.ellipse(8, 14.5, 3.8, 5.0, b_md)
    c.ellipse(8, 14.5, 2.8, 3.8, in_lt)
    c.ellipse(8, 14.5, 1.8, 2.5, b_dp)
    c.px(7, 13, b_dk)

    # Lush olive moss blanket draped over top!
    for x in range(14, 34):
        t = (x - 14) / 20.0
        cy = 10.0 - 2.6 * t
        c.px(x, int(round(cy - 1)), m_hi if (x % 3 != 0) else hx("#b8cc6e"))
        c.px(x, int(round(cy)), m_md)
        if x % 2 == 0 or (17 <= x <= 25):
            c.px(x, int(round(cy + 1)), m_md if x % 3 else m_dk)
        if x in (18, 19, 23, 28, 29):
            c.px(x, int(round(cy + 2)), m_dk)

    # Two adorable tiny woodland red-capped spotted mushrooms near base!
    for mx, my, big in [(17, 19, True), (21, 19, False)]:
        c.vline(mx, my - (2 if big else 1), my, hx("#f5ebd6"))
        if big:
            c.hline(mx - 2, mx + 2, my - 3, hx("#d94848"))
            c.hline(mx - 1, mx + 1, my - 4, hx("#f0655b"))
            c.px(mx - 1, my - 3, hx("#fff7e6"))
            c.px(mx + 1, my - 4, hx("#fff7e6"))
        else:
            c.hline(mx - 1, mx + 1, my - 2, hx("#d94848"))
            c.px(mx, my - 3, hx("#fff7e6"))

    return c.outlined(INK)


def build_lily_pad() -> Image.Image:
    """60 x 14 (20x14, 3 cols): notched green pad, small twin pads, blooming pink lotus."""
    sheet = Image.new("RGBA", (60, 14), TRANSPARENT)
    g_hi = hx("#95b254")
    g_md = hx("#69873d")
    g_dk = hx("#46612d")
    g_dp = hx("#2e4523")

    # Col 0: classic notched lily pad
    c0 = PixelCanvas(20, 14)
    c0.ellipse_shaded(10, 7.5, 7.6, 4.4, g_hi, g_md, g_dk, lx=-0.3, ly=-0.65)
    c0.hline(5, 15, 11, g_dp)
    # Radial subtle veins
    c0.line(10, 7, 5, 6, g_dk)
    c0.line(10, 7, 11, 4, g_dk)
    c0.line(10, 7, 8, 10, g_dp)
    # Classic triangular notch on right!
    for nx, ny in [(13, 7), (14, 7), (15, 7), (16, 7), (17, 7), (15, 8), (16, 8), (17, 8), (18, 7)]:
        c0.erase(nx, ny)
    paste_frame(sheet, c0.outlined(INK), 0, 0, 20, 14)

    # Col 1: cozy small lily pad + baby pad
    c1 = PixelCanvas(20, 14)
    c1.ellipse_shaded(8, 8, 5.2, 3.2, g_hi, g_md, g_dk, lx=-0.3, ly=-0.6)
    c1.erase(11, 8); c1.erase(12, 8); c1.erase(13, 8)
    c1.ellipse_shaded(15, 5.5, 3.0, 2.0, g_hi, g_md, g_dk)
    c1.erase(17, 5)
    paste_frame(sheet, c1.outlined(INK), 1, 0, 20, 14)

    # Col 2: lily pad crowned w/ blooming pink lotus flower (Ref #4!)
    c2 = PixelCanvas(20, 14)
    c2.ellipse_shaded(10, 8.5, 7.4, 3.8, g_hi, g_md, g_dk, lx=-0.3, ly=-0.65)
    c2.erase(15, 9); c2.erase(16, 9); c2.erase(17, 9)
    # Lotus petals
    p_hi = hx("#ffe0ec")
    p_md = hx("#f58ab0")
    p_dk = hx("#c44d7a")
    c2.poly([(6, 6), (8, 4), (10, 7)], p_md)
    c2.poly([(14, 6), (12, 4), (10, 7)], p_dk)
    c2.poly([(7, 7), (10, 2), (13, 7)], p_hi)
    c2.hline(7, 13, 7, p_dk)
    c2.hline(8, 12, 6, p_md)
    c2.px(10, 3, p_hi)
    c2.px(9, 5, p_hi)
    c2.px(10, 5, hx("#ffe166"))  # Golden lotus stamen
    paste_frame(sheet, c2.outlined(INK), 2, 0, 20, 14)
    return sheet


def build_cattail() -> Image.Image:
    """32 x 28 (16x28, 2 cols): pond cattail reeds matching Ref #4."""
    sheet = Image.new("RGBA", (32, 28), TRANSPARENT)
    g_dp = hx("#293d26")
    g_dk = hx("#46612d")
    g_md = hx("#69873d")
    g_hi = hx("#95b254")
    br_hi = hx("#8f593e")
    br_md = hx("#5e3624")
    br_dk = hx("#3b2016")

    for col in range(2):
        c = PixelCanvas(16, 28)
        # Arching reed blades
        if col == 0:
            reeds = [(6, 2, 12), (8, 13, 10), (10, 14, 16), (5, 3, 19)]
            heads = [(6, 5, 11), (11, 9, 15)]
        else:
            reeds = [(5, 2, 14), (7, 4, 8), (10, 14, 11), (11, 13, 18)]
            heads = [(9, 4, 10), (4, 12, 17)]
        for bx, tx, ty in reeds:
            steps = 26 - ty
            for s in range(steps + 1):
                t = s / max(1, steps)
                px = bx + (tx - bx) * (t ** 1.4)
                py = 26 - (26 - ty) * t
                cc = g_dp if t < 0.25 else (g_dk if t < 0.55 else (g_md if t < 0.85 else g_hi))
                c.px(int(round(px)), int(round(py)), cc)
        # Upright stems + velvety sausage cattail heads!
        for hx_x, y_top, y_bot in heads:
            c.vline(hx_x, y_bot, 26, g_md)
            c.vline(hx_x, 22, 26, g_dp)
            c.rect(hx_x - 1, y_top, hx_x + 1, y_bot, br_md)
            c.vline(hx_x - 1, y_top + 1, y_bot - 1, br_hi)
            c.vline(hx_x + 1, y_top + 1, y_bot, br_dk)
            c.px(hx_x, y_top - 1, br_dk)
            c.px(hx_x, y_top - 2, g_dk)  # Tiny cattail spike tip!
        paste_frame(sheet, c.outlined(INK), col, 0, 16, 28)
    return sheet


def build_flowers() -> Image.Image:
    """48 x 12 (12x12, 4 cols): cream-white, butter yellow, sakura pink, periwinkle."""
    sheet = Image.new("RGBA", (48, 12), TRANSPARENT)
    specs = [
        (hx("#fff8e8"), hx("#e0d2b6"), hx("#f5c242")),
        (hx("#ffe56e"), hx("#dba023"), hx("#fff9d6")),
        (hx("#ffbad0"), hx("#de6f94"), hx("#ffe985")),
        (hx("#9bc0ff"), hx("#567dd6"), hx("#fff4a3")),
    ]
    lf_d = hx("#46612d")
    lf_l = hx("#69873d")
    for col, (p_hi, p_sh, ctr) in enumerate(specs):
        c = PixelCanvas(12, 12)
        # Tiny grounded leaf sprig
        c.hline(3, 8, 9, lf_d)
        c.px(2, 8, lf_l); c.px(9, 8, lf_l)
        c.vline(4, 6, 9, lf_l)
        c.vline(7, 5, 9, lf_d)
        # Twin crisp mini blooms
        for fx, fy in [(4, 5), (8, 4)]:
            c.px(fx, fy - 1, p_hi)
            c.px(fx - 1, fy, p_hi)
            c.px(fx + 1, fy, p_sh)
            c.px(fx, fy + 1, p_sh)
            c.px(fx, fy, ctr)
        # Tiny 3rd bud
        c.px(6, 7, p_hi)
        c.px(6, 8, lf_l)
        paste_frame(sheet, c.outlined(INK), col, 0, 12, 12)
    return sheet


# =============================================================================
# 14 & 15. BATTLE LANE BASES — cat_wagon.png (64x56) & crow_tower.png (64x68)
# =============================================================================
def build_cat_wagon() -> Image.Image:
    """64 x 56 adorable wooden medieval cat-guild caravan wagon (player base, faces right!)."""
    c = PixelCanvas(64, 56)
    w_hi = hx("#b57a4a")
    w_md = hx("#875632")
    w_dk = hx("#5c381f")
    w_dp = hx("#382114")
    rf_hi = hx("#e06358")
    rf_md = hx("#b53e3e")
    rf_dk = hx("#78242b")
    st_hi = hx("#b8c4d1")
    st_md = hx("#6f7d8f")
    st_dk = hx("#3e4757")
    gd_hi = hx("#fff099")
    gd_md = hx("#f2bd38")

    # Pennant pole & fluttering golden-crimson guild flag!
    c.vline(29, 3, 12, w_dk)
    c.px(29, 2, gd_hi)
    c.poly([(30, 3), (45, 5), (41, 7), (45, 9), (30, 10)], hx("#e03c45"))
    c.hline(30, 41, 4, hx("#ff6b6b"))
    c.hline(30, 39, 6, gd_hi)  # Gold stripe
    c.hline(30, 40, 9, hx("#9c1e2e"))

    # Under-carriage chassis & hitch shafts projecting right
    c.rect(7, 42, 51, 46, w_dk)
    c.hline(7, 51, 42, w_md)
    c.hline(7, 51, 46, w_dp)
    c.hline(51, 56, 44, w_md)
    c.px(56, 44, st_md)

    # Main cozy wooden timber caravan box body (x=9..49, y=24..42)
    c.rect(9, 24, 49, 42, w_md)
    # Individual vertical plank seams + alternating shading
    for x in range(10, 49):
        if (x - 9) % 4 == 0:
            c.vline(x, 24, 42, w_dk)
        elif (x - 9) % 4 == 1:
            c.vline(x, 25, 41, w_hi)
    # Horizontal timber frame trim & iron corner rivets
    c.hline(9, 49, 24, w_dp)
    c.hline(9, 49, 25, w_dk)
    c.hline(9, 49, 41, w_dk)
    c.rect(9, 25, 11, 41, w_dk)
    c.rect(47, 25, 49, 41, w_dk)
    for rx, ry in [(10, 26), (10, 40), (48, 26), (48, 40)]:
        c.rect(rx - 1, ry - 1, rx + 1, ry + 1, st_md)
        c.px(rx, ry, st_hi)

    # Cozy round glowing amber mullioned window on left side!
    c.ellipse(19, 33, 4.6, 4.6, w_dp)
    c.ellipse(19, 33, 3.4, 3.4, hx("#f5a638"))
    c.ellipse(18.5, 32.5, 2.3, 2.3, hx("#fff0a3"))
    c.vline(19, 30, 36, w_dk)
    c.hline(16, 22, 33, w_dk)
    # Cute tiny cat-flowerbox below window
    c.rect(15, 38, 23, 40, w_hi)
    c.hline(15, 23, 40, w_dp)
    for fx, fc in [(16, hx("#ff9eb5")), (19, hx("#fff5b8")), (22, hx("#ff9eb5"))]:
        c.px(fx, 37, fc)
        c.px(fx + 1, 37, hx("#69873d"))

    # Arched cat-guild deployment doorway on right side!
    c.rect(34, 29, 44, 42, w_dp)
    c.ellipse(39, 30, 5.0, 3.6, w_dp)
    c.rect(35, 30, 43, 42, hx("#21161d"))
    c.ellipse(39, 30, 4.0, 2.8, hx("#21161d"))
    # Warm golden interior glow strip inside door
    c.rect(36, 33, 38, 41, hx("#54312a"))
    c.vline(36, 35, 41, hx("#8f4f32"))
    # Little red curtain swag at arch top
    c.hline(36, 42, 29, rf_md)
    c.px(36, 30, rf_hi); c.px(42, 30, rf_dk)
    # Tiny wooden door frame highlight
    c.vline(33, 29, 41, w_hi)
    c.vline(45, 29, 41, w_hi)
    # Cute welcome step
    c.rect(36, 46, 44, 48, w_hi)
    c.hline(36, 44, 48, w_dp)

    # Curved/gabled shingled terracotta-crimson roof!
    c.poly([(4, 25), (12, 13), (29, 10), (46, 13), (54, 25)], rf_md)
    # Individual scalloped pixel shingle courses
    for sy in range(13, 25, 3):
        off = 2 if (sy // 3) % 2 else 0
        for sx in range(6, 52):
            if c.is_solid(sx, sy):
                if (sx + off) % 4 == 0:
                    c.px(sx, sy, rf_dk)
                elif sy < 20:
                    c.px(sx, sy, rf_hi)
            if c.is_solid(sx, sy + 1):
                c.px(sx, sy + 1, rf_dk if (sx + off) % 4 == 0 else rf_md)
    # Cute cat-ear gable finials on roof peaks!
    c.poly([(13, 13), (15, 8), (18, 12)], w_hi)
    c.px(15, 10, rf_hi)
    c.poly([(40, 12), (43, 8), (45, 13)], w_hi)
    c.px(43, 10, rf_hi)
    # Warm golden wood eaves & ridge cap
    c.hline(4, 54, 24, gd_md)
    c.hline(5, 53, 25, w_dp)
    c.line(12, 13, 29, 10, gd_hi)
    c.line(29, 10, 46, 13, gd_md)

    # Projecting hanging FISH EMBLEM tavern sign on front-right!
    c.hline(49, 60, 27, st_dk)
    c.line(49, 30, 52, 27, st_dk)
    c.px(53, 28, st_md); c.px(59, 28, st_md)
    c.rect(51, 29, 61, 36, w_hi)
    c.rect(52, 30, 60, 35, hx("#f3e4c6"))
    c.hline(51, 61, 36, w_dp)
    # Crisp tiny cyan-gold pixel fish emblem painted on sign!
    c.hline(54, 58, 32, hx("#3a96a8"))
    c.hline(55, 59, 33, hx("#5ec4d4"))
    c.px(53, 31, hx("#3a96a8"))
    c.px(53, 33, hx("#3a96a8"))
    c.px(58, 32, INK)

    # Glowing warm amber lantern hanging beside doorway!
    c.px(30, 26, st_dk)
    c.rect(28, 27, 31, 28, st_md)
    c.rect(28, 29, 31, 32, hx("#f5a638"))
    c.rect(29, 29, 30, 31, hx("#fff7bd"))
    c.hline(28, 31, 33, st_dk)

    # Two chunky dark-outlined wooden spoke wheels touching y=53 (outline y=54)
    for wcx in (17, 42):
        wcy = 46
        c.ellipse(wcx, wcy, 7.2, 7.2, st_dk)
        c.ellipse(wcx, wcy, 6.2, 6.2, w_hi)
        c.ellipse(wcx, wcy, 4.4, 4.4, hx("#21161d"))
        # Crisp spokes
        c.vline(wcx, wcy - 5, wcy + 5, w_md)
        c.hline(wcx - 5, wcx + 5, wcy, w_md)
        c.line(wcx - 3, wcy - 3, wcx + 3, wcy + 3, w_dk)
        c.line(wcx - 3, wcy + 3, wcx + 3, wcy - 3, w_dk)
        # Gleaming rim arc & iron hub
        c.px(wcx - 4, wcy - 4, st_hi)
        c.px(wcx - 5, wcy - 2, st_hi)
        c.rect(wcx - 1, wcy - 1, wcx + 1, wcy + 1, st_md)
        c.px(wcx, wcy, gd_hi)

    return c.outlined(INK)


def build_crow_tower() -> Image.Image:
    """64 x 68 quirky medieval stone-and-timber enemy crow watchtower (faces left!)."""
    c = PixelCanvas(64, 68)
    s_hi = hx("#8d859c")
    s_md = hx("#635b73")
    s_dk = hx("#433c52")
    s_dp = hx("#2b2638")
    t_hi = hx("#755344")
    t_md = hx("#4f382e")
    t_dk = hx("#30211d")
    rf_hi = hx("#77839c")
    rf_md = hx("#4d576e")
    rf_dk = hx("#2f3545")
    bn_hi = hx("#b83358")
    bn_md = hx("#872142")
    bn_dk = hx("#521229")
    moss = hx("#46612d")
    moss_l = hx("#69873d")

    # Plinth & tapered stone tower base (y=36..65, outline y=66)
    c.poly([(14, 65), (17, 35), (49, 35), (52, 65)], s_md)
    # Stacked medieval stone masonry courses!
    rng = random.Random(77)
    for row_i, sy in enumerate(range(36, 65, 5)):
        off = 4 if row_i % 2 else 0
        c.hline(15, 51, sy, s_dp)
        for sx in range(15, 51, 8):
            bx = sx + off
            if bx < 50:
                c.vline(bx, sy, min(65, sy + 4), s_dp)
            # Subtle per-stone shade variation
            tone = rng.choice([s_hi, s_md, s_md, s_dk])
            for yy in range(sy + 1, min(65, sy + 5)):
                for xx in range(max(16, bx + 1), min(50, bx + 8)):
                    if c.is_solid(xx, yy):
                        c.px(xx, yy, s_dk if xx > 42 else tone)
    # Right-side shadow column + left rim catchlight
    c.rect(44, 36, 49, 65, s_dk)
    c.vline(17, 37, 63, s_hi)
    # Jagged diagonal stone cracks!
    c.line(22, 41, 25, 45, s_dp)
    c.line(25, 45, 24, 48, s_dp)
    c.line(39, 53, 42, 57, s_dp)
    # Mossy bottom crevices
    for mx, mw in [(14, 5), (33, 4), (46, 5)]:
        c.rect(mx, 63, mx + mw, 65, moss)
        c.hline(mx + 1, mx + mw - 1, 62, moss_l)
    c.hline(13, 53, 65, s_dp)

    # Heavy studded dark-oak arched enemy gate facing LEFT-front!
    c.rect(18, 49, 30, 65, s_dp)
    c.ellipse(24, 50, 6.0, 4.5, s_dp)
    c.rect(19, 50, 29, 65, t_dk)
    c.ellipse(24, 50, 5.0, 3.6, t_dk)
    for gx in (21, 24, 27):
        c.vline(gx, 48, 65, hx("#1e1416"))
    c.hline(19, 29, 54, s_dk)
    c.hline(19, 29, 60, s_dk)
    for rx in (20, 23, 26, 28):
        c.px(rx, 54, s_hi)
        c.px(rx, 60, s_hi)

    # Diagonal timber support brackets under overhanging belfry
    c.line(13, 35, 18, 40, t_md, thick=2)
    c.line(52, 35, 47, 40, t_dk, thick=2)
    c.line(27, 35, 27, 38, t_dk, thick=2)
    c.line(39, 35, 39, 38, t_dk, thick=2)

    # Overhanging timber-framed belfry / crow roost upper floor (x=12..53, y=22..35)
    c.rect(12, 22, 53, 35, hx("#695966"))
    c.rect(44, 22, 53, 35, hx("#4a3e4d"))
    # Dark half-timber posts & X-bracing
    c.hline(12, 53, 22, t_dk)
    c.hline(12, 53, 23, t_md)
    c.hline(12, 53, 34, t_md)
    c.hline(12, 53, 35, t_dk)
    for tx in (12, 22, 33, 43, 52):
        c.rect(tx, 22, tx + 1, 35, t_md)
    c.line(14, 24, 21, 33, t_dk)
    c.line(21, 24, 14, 33, t_dk)
    c.line(45, 24, 51, 33, t_dk)
    c.line(51, 24, 45, 33, t_dk)

    # Menacing glowing warm amber arrow-slit windows!
    for wx in (26, 37):
        c.rect(wx, 25, wx + 4, 32, t_dk)
        c.rect(wx + 1, 26, wx + 3, 31, hx("#e87d28"))
        c.rect(wx + 1, 27, wx + 2, 30, hx("#ffd859"))
        c.px(wx + 2, 26, hx("#fff5b8"))
        c.vline(wx + 2, 26, 31, t_dk)
    # Stone slit window on middle tower
    c.rect(36, 43, 38, 49, s_dp)
    c.vline(37, 44, 48, hx("#f5a638"))
    c.px(37, 45, hx("#fff0a3"))

    # Perched wooden crow-roost beam sticking out LEFT w/ tiny feather & nest twig!
    c.hline(3, 12, 30, t_hi)
    c.hline(3, 12, 31, t_dk)
    c.px(5, 29, hx("#d6d2de"))  # Stray feather accent
    c.px(6, 28, hx("#363147"))
    c.px(7, 29, hx("#4f4866"))
    c.line(12, 34, 8, 31, t_dk)

    # Tattered crimson-purple crow banner draped down front wall!
    c.rect(33, 34, 42, 50, bn_md)
    c.vline(33, 35, 49, bn_hi)
    c.vline(42, 35, 48, bn_dk)
    c.hline(32, 43, 34, hx("#ffd452"))  # Hanging rod
    # Tattered notched bottom teeth
    c.poly([(33, 50), (35, 55), (37, 50)], bn_md)
    c.poly([(38, 50), (40, 54), (42, 50)], bn_dk)
    # Tiny golden crow-claw / crown crest emblem on banner
    c.px(37, 40, hx("#ffd859"))
    c.px(36, 42, hx("#ffd859"))
    c.px(38, 42, hx("#ffd859"))
    c.vline(37, 41, 44, hx("#ffd859"))
    c.px(35, 44, hx("#e09f24"))
    c.px(39, 44, hx("#e09f24"))

    # Tall whimsical slightly-crooked conical slate shingle roof!
    c.poly([(6, 23), (31, 4), (35, 3), (58, 23)], rf_md)
    for sy in range(6, 23, 3):
        off = 2 if (sy // 3) % 2 else 0
        for sx in range(7, 57):
            if c.is_solid(sx, sy):
                if sx > 36 + (sy - 6) * 0.45:
                    c.px(sx, sy, rf_dk)
                elif (sx + off) % 4 == 0:
                    c.px(sx, sy, rf_dk)
                else:
                    c.px(sx, sy, rf_hi if sx < 32 else rf_md)
    # Roof left sunlight edge & eaves shadow
    c.line(7, 22, 31, 4, rf_hi)
    c.hline(6, 58, 22, rf_dk)
    c.hline(7, 57, 23, t_dk)

    # Rusty weathervane finial w/ tiny crow silhouette atop spire!
    c.vline(34, 1, 5, s_dp)
    c.hline(30, 38, 2, s_md)
    c.px(30, 1, s_hi)

    return c.outlined(INK)


# =============================================================================
# 16. SLASH ARC — 84 x 28 (28x28, 3 cols)
# Crisp bright white / cream-gold crescent sword slash frames (no blurry alpha!)
# =============================================================================
def build_slash_arc() -> Image.Image:
    sheet = Image.new("RGBA", (84, 28), TRANSPARENT)
    w = hx("#ffffff")
    cr = hx("#fff4bd")
    gd = hx("#f7b749")
    am = hx("#d97136")

    def draw_arc(c: PixelCanvas, cx: float, cy: float, r_out: float, r_in: float, a0: float, a1: float, shift: float) -> None:
        for y in range(28):
            for x in range(28):
                dx = x - cx
                dy = y - cy
                r = math.hypot(dx, dy)
                if r <= r_out:
                    ang = math.atan2(dy, dx)
                    if a0 <= ang <= a1:
                        # Taper inner circle shifted slightly for razor crescent!
                        r2 = math.hypot(dx - shift, dy)
                        if r2 >= r_in:
                            t = (ang - a0) / max(0.001, a1 - a0)
                            rad_t = (r - r_in) / max(0.5, r_out - r_in)
                            if rad_t > 0.62 and 0.12 < t < 0.92:
                                c.px(x, y, w)
                            elif rad_t > 0.30 and 0.06 < t < 0.96:
                                c.px(x, y, cr)
                            elif rad_t > 0.12:
                                c.px(x, y, gd)
                            else:
                                c.px(x, y, am)

    # Frame 0: snappy leading upper crescent wind-up
    c0 = PixelCanvas(28, 28)
    draw_arc(c0, 8, 15, 13.5, 10.2, -1.35, 0.25, -1.8)
    c0.px(22, 9, w)
    paste_frame(sheet, c0.to_image(), 0, 0, 28, 28)

    # Frame 1: BIG juicy full sweeping crescent!
    c1 = PixelCanvas(28, 28)
    draw_arc(c1, 7, 14, 15.8, 9.8, -1.28, 1.28, -3.2)
    for sx, sy, sc in [(24, 5, w), (25, 14, w), (23, 23, cr), (19, 3, gd), (20, 25, gd)]:
        c1.px(sx, sy, sc)
    paste_frame(sheet, c1.to_image(), 1, 0, 28, 28)

    # Frame 2: dissipating broken crescent w/ trailing motion sparks
    c2 = PixelCanvas(28, 28)
    draw_arc(c2, 7, 14, 15.6, 12.6, -0.85, 1.38, -2.0)
    # Break arc rhythmically for crisp anime/16-bit dissipate effect
    for y in range(28):
        for x in range(28):
            if (x + y * 2) % 4 == 0:
                c2.erase(x, y)
    for sx, sy, sc in [(23, 8, cr), (25, 16, w), (21, 22, w), (15, 25, gd), (18, 6, gd)]:
        c2.px(sx, sy, sc)
    paste_frame(sheet, c2.to_image(), 2, 0, 28, 28)

    return sheet


# =============================================================================
# 17. PARTICLES — 64 x 8 (8x8, 8 cols)
# 0:heart, 1:leaf, 2:sparkle, 3:bubble, 4:petal, 5:coin, 6:dust, 7:ember
# =============================================================================
def build_particles() -> Image.Image:
    sheet = Image.new("RGBA", (64, 8), TRANSPARENT)
    pal = {
        "k": INK,
        "w": hx("#ffffff"),
        "r": hx("#ff4f73"),
        "R": hx("#c42548"),
        "p": hx("#ff9eb5"),
        "P": hx("#ffd1df"),
        "g": hx("#7cb045"),
        "G": hx("#4a702c"),
        "y": hx("#ffe566"),
        "Y": hx("#d68f1a"),
        "c": hx("#7ce8f5"),
        "C": hx("#3ca9bd"),
        "d": hx("#f0e3ca"),
        "D": hx("#c2b093"),
        "o": hx("#ff8533"),
        "O": hx("#d14226"),
    }
    sprites = [
        # 0: heart
        [
            ".kk.kk..",
            "kprkrrk.",
            "kprrrrk.",
            "krrrrRk.",
            ".krrRk..",
            "..kRk...",
            "...k....",
            "........",
        ],
        # 1: leaf
        [
            "....kk..",
            "..kgggk.",
            ".kgygGk.",
            ".kgGGk..",
            "..kGk...",
            ".k......",
            "........",
            "........",
        ],
        # 2: sparkle (4-point star)
        [
            "...y....",
            "...w....",
            "..ywy...",
            "ywwwwwy.",
            "..ywy...",
            "...w....",
            "...y....",
            "........",
        ],
        # 3: bubble
        [
            "..cccc..",
            ".cw..cc.",
            "cw....C.",
            "c.....C.",
            "c.....C.",
            ".C...CC.",
            "..CCCC..",
            "........",
        ],
        # 4: petal (sakura)
        [
            "...pp...",
            "..pPPp..",
            ".pPPpp..",
            ".ppppp..",
            "..ppp...",
            "...p....",
            "........",
            "........",
        ],
        # 5: coin
        [
            "..kkkk..",
            ".kwyyYk.",
            "kwyYyYYk",
            "kyYyyYYk",
            "kyyyyyYk",
            ".kYYYYk.",
            "..kkkk..",
            "........",
        ],
        # 6: dust puff
        [
            "........",
            "..ddd...",
            ".ddddd..",
            "ddddDDd.",
            ".ddDDD..",
            "..DDD...",
            "........",
            "........",
        ],
        # 7: ember
        [
            "........",
            "...o....",
            "..oyo...",
            ".oywyo..",
            "..oOo...",
            "...O....",
            "........",
            "........",
        ],
    ]
    for col, rows in enumerate(sprites):
        c = PixelCanvas(8, 8)
        c.bitmap(0, 0, rows, pal)
        paste_frame(sheet, c.to_image(), col, 0, 8, 8)
    return sheet


# =============================================================================
# 18. ICONS — 160 x 16 (16x16, 10 cols, crisp dark-outlined UI icons)
# 0:coin, 1:fish, 2:heart, 3:sword, 4:rod, 5:hat(knight helm), 6:trophy, 7:book, 8:gear, 9:sun
# =============================================================================
def build_icons() -> Image.Image:
    sheet = Image.new("RGBA", (160, 16), TRANSPARENT)

    # 0: coin
    c = PixelCanvas(16, 16)
    c.ellipse_shaded(7.5, 7.5, 5.5, 5.8, hx("#ffe86b"), hx("#e8a825"), hx("#a66812"), spec=hx("#fff9c7"), lx=-0.4, ly=-0.6)
    c.ellipse(7.5, 7.5, 3.6, 3.8, hx("#f2bd38"))
    # Embossed mini fish symbol
    c.hline(6, 9, 7, hx("#a66812"))
    c.hline(6, 9, 8, hx("#fff5b0"))
    c.px(5, 7, hx("#a66812")); c.px(5, 8, hx("#a66812"))
    c.px(10, 7, hx("#a66812"))
    paste_frame(sheet, c.outlined(INK), 0, 0, 16, 16)

    # 1: fish
    c = PixelCanvas(16, 16)
    c.poly([(5, 8), (2, 5), (2, 11)], hx("#3c8b9c"))
    c.ellipse_shaded(9, 8, 4.8, 3.2, hx("#bfeef2"), hx("#56aeb8"), hx("#2b6878"), lx=0.0, ly=-0.7)
    c.hline(7, 11, 5, hx("#2b6878"))
    c.px(9, 4, hx("#3c8b9c"))
    c.px(12, 7, INK)
    c.px(11, 7, hx("#ffffff"))
    paste_frame(sheet, c.outlined(INK), 1, 0, 16, 16)

    # 2: heart
    c = PixelCanvas(16, 16)
    c.ellipse(5, 6, 3.2, 3.0, hx("#ff4a6e"))
    c.ellipse(10, 6, 3.2, 3.0, hx("#e03056"))
    c.poly([(2, 7), (13, 7), (7, 13), (8, 13)], hx("#e03056"))
    c.poly([(3, 6), (8, 6), (7, 11)], hx("#ff4a6e"))
    c.rect(4, 4, 5, 5, hx("#ffa3b5"))
    c.px(4, 4, hx("#ffffff"))
    c.line(8, 12, 12, 8, hx("#9c1938"))
    paste_frame(sheet, c.outlined(INK), 2, 0, 16, 16)

    # 3: sword
    c = PixelCanvas(16, 16)
    for i in range(8):
        c.px(6 + i, 9 - i, hx("#c8d2dc"))
        if i < 7:
            c.px(5 + i, 9 - i, hx("#f2f7fa"))
            c.px(6 + i, 10 - i, hx("#6d7b8f"))
    c.line(3, 8, 8, 13, hx("#e3a324"))
    c.px(4, 8, hx("#fff2a1")); c.px(5, 9, hx("#fff2a1"))
    c.line(4, 11, 2, 13, hx("#6b442a"))
    c.px(2, 13, hx("#ffd859"))
    paste_frame(sheet, c.outlined(INK), 3, 0, 16, 16)

    # 4: rod
    c = PixelCanvas(16, 16)
    c.line(2, 13, 12, 2, hx("#c9b057"))
    c.line(3, 13, 12, 3, hx("#8f782e"))
    c.rect(2, 11, 4, 13, hx("#6b442a"))
    c.px(5, 11, hx("#ffd859"))
    c.vline(12, 3, 9, hx("#d6eef2"))
    c.px(12, 10, hx("#e03c45"))
    c.px(12, 11, hx("#ffffff"))
    c.px(12, 12, hx("#63d5eb"))
    c.px(11, 13, hx("#3aa4bd"))
    paste_frame(sheet, c.outlined(INK), 4, 0, 16, 16)

    # 5: hat (mini iconic knight helm w/ red plume!)
    c = PixelCanvas(16, 16)
    c.poly([(7, 5), (4, 2), (2, 4), (5, 6)], hx("#e03c45"))
    c.px(4, 2, hx("#ff7878"))
    c.ellipse_shaded(8, 9, 4.8, 4.2, hx("#dce5ed"), hx("#8391a3"), hx("#495366"), lx=-0.4, ly=-0.6)
    c.hline(9, 13, 9, INK)
    c.px(10, 9, hx("#fffdf5"))  # Tiny brave eye peeking!
    c.px(11, 9, INK)
    c.hline(6, 12, 12, hx("#495366"))
    c.px(6, 6, hx("#ffffff"))
    paste_frame(sheet, c.outlined(INK), 5, 0, 16, 16)

    # 6: trophy
    c = PixelCanvas(16, 16)
    c.rect(4, 3, 11, 7, hx("#ffda52"))
    c.rect(5, 8, 10, 9, hx("#e09b1d"))
    c.vline(5, 3, 7, hx("#fff7bd"))
    c.vline(10, 3, 7, hx("#b87212"))
    c.rect(2, 4, 3, 6, hx("#e09b1d"))
    c.rect(12, 4, 13, 6, hx("#b87212"))
    c.rect(7, 9, 8, 11, hx("#e09b1d"))
    c.rect(4, 12, 11, 13, hx("#784828"))
    c.hline(5, 10, 12, hx("#ffda52"))
    paste_frame(sheet, c.outlined(INK), 6, 0, 16, 16)

    # 7: book
    c = PixelCanvas(16, 16)
    c.rect(3, 2, 12, 13, hx("#8f4634"))
    c.rect(3, 2, 5, 13, hx("#5c2a21"))
    c.rect(6, 3, 11, 11, hx("#b85d43"))
    c.hline(5, 12, 12, hx("#f5ebd6"))
    c.hline(5, 12, 11, hx("#d6c4a1"))
    c.rect(7, 5, 10, 8, hx("#ffda5c"))
    c.px(8, 6, hx("#fff7c2"))
    c.vline(9, 12, 14, hx("#e03c45"))  # Bookmark ribbon
    paste_frame(sheet, c.outlined(INK), 7, 0, 16, 16)

    # 8: gear
    c = PixelCanvas(16, 16)
    c.ellipse_shaded(7.5, 7.5, 4.2, 4.2, hx("#d2dce6"), hx("#8594a6"), hx("#4e5a6b"), lx=-0.4, ly=-0.6)
    for tx, ty in [(7, 2), (8, 2), (7, 13), (8, 13), (2, 7), (2, 8), (13, 7), (13, 8),
                   (3, 3), (12, 3), (3, 12), (12, 12)]:
        c.px(tx, ty, hx("#a2b0c2") if ty < 8 else hx("#596678"))
    c.ellipse(7.5, 7.5, 1.8, 1.8, TRANSPARENT)
    paste_frame(sheet, c.outlined(INK), 8, 0, 16, 16)

    # 9: sun
    c = PixelCanvas(16, 16)
    c.ellipse_shaded(7.5, 7.5, 3.6, 3.6, hx("#fff7b8"), hx("#ffd94a"), hx("#eb9823"), lx=-0.3, ly=-0.6)
    for rx, ry in [(7, 1), (8, 2), (7, 13), (8, 14), (1, 7), (2, 8), (13, 7), (14, 8),
                   (3, 3), (12, 3), (3, 12), (12, 12)]:
        c.px(rx, ry, hx("#ffe566"))
    paste_frame(sheet, c.outlined(INK), 9, 0, 16, 16)

    return sheet


# =============================================================================
# 19–22. SEAMLESS SUNSET CASTLE PARALLAX BACKGROUNDS (public/assets/bg/)
# Inspired directly by docs/references/ref_01_knight_cat_castle.jpg!
# =============================================================================
def build_castle_clouds() -> Image.Image:
    """480 x 110 RGBA seamless fluffy dark-outlined peach/coral/cream sunset clouds."""
    W, H = 480, 110
    # Distant soft un-outlined wispy peach-cream cloud streaks behind main puffs
    far = PixelCanvas(W, H, wrap_x=True)
    w_hi = hx("#ffe7ba")
    w_md = hx("#f5b18c")
    w_sh = hx("#d97e79")
    wisps = [
        (45, 76, 42, 6), (165, 86, 54, 7), (295, 72, 48, 6), (415, 88, 52, 7),
        (110, 56, 34, 5), (355, 58, 38, 5),
    ]
    for wx, wy, wrx, wry in wisps:
        for y in range(wy - wry, wy + wry + 1):
            if y > wy + 2:
                continue
            for x in range(wx - wrx, wx + wrx + 1):
                nx = (x - wx) / wrx
                ny = (y - wy) / wry
                bump = 0.25 * math.sin(nx * 7.0 + wx)
                if nx * nx + ny * ny <= 1.0 + bump:
                    col = w_hi if ny < -0.25 else (w_md if ny < 0.2 else w_sh)
                    far.px(x, y, col)

    # Foreground hero dark-outlined sculpted clouds matching Ref #1!
    fg = PixelCanvas(W, H, wrap_x=True)
    c_sp = hx("#fff2cc")   # Cream sun top rim
    c_lt = hx("#fcc495")   # Warm apricot highlight
    c_md = hx("#ed927b")   # Coral peach puff
    c_sh = hx("#c4696e")   # Rose mauve underside
    c_dp = hx("#8c465c")   # Deep flat cloud belly

    cloud_banks = [
        # (center_x, base_y, list of (dx, dy, rx, ry))
        (68, 42, [(-42, -2, 16, 9), (-26, -10, 20, 15), (-4, -18, 25, 21), (20, -13, 22, 17), (40, -5, 18, 11), (54, -1, 12, 6)]),
        (195, 30, [(-34, -2, 14, 8), (-18, -9, 18, 14), (4, -14, 22, 18), (24, -8, 17, 13), (39, -2, 13, 7)]),
        (318, 46, [(-46, -2, 17, 9), (-28, -11, 22, 16), (-2, -20, 27, 22), (24, -14, 22, 16), (46, -5, 18, 10)]),
        (438, 34, [(-38, -2, 15, 8), (-18, -12, 21, 16), (6, -15, 22, 17), (28, -7, 17, 12), (42, -2, 12, 6)]),
        # Cute small floating puff accents matching Ref #1!
        (136, 48, [(-7, -1, 7, 5), (0, -4, 9, 7), (7, -1, 6, 4)]),
        (258, 22, [(-5, -1, 6, 4), (1, -3, 7, 6), (6, -1, 5, 4)]),
        (386, 20, [(-6, -1, 6, 4), (0, -4, 8, 6), (6, -1, 5, 4)]),
        (14, 62, [(-10, -1, 9, 5), (0, -4, 11, 7), (10, -1, 8, 4)]),
    ]

    for bx, by, puffs in cloud_banks:
        # Build binary mask inside local bank, flat-clipped softly along bottom!
        for dx, dy, rx, ry in puffs:
            pcx = bx + dx
            pcy = by + dy
            for y in range(max(2, pcy - ry), min(by + 2, pcy + ry + 1)):
                for x in range(pcx - rx, pcx + rx + 1):
                    nx = (x - pcx) / rx
                    ny = (y - pcy) / ry
                    if nx * nx + ny * ny <= 1.0:
                        # Height relative to flat base & puff normal
                        dist_base = by - y
                        dot = -nx * 0.28 - ny * 0.72
                        dith = (BAYER_4X4[y & 3, x & 3] - 0.5) * 0.16
                        if dist_base <= 1:
                            col = c_dp
                        elif dist_base <= 3 and dot < 0.1:
                            col = c_sh
                        elif dot + dith > 0.56:
                            col = c_sp
                        elif dot + dith > 0.22:
                            col = c_lt
                        elif dot + dith > -0.18:
                            col = c_md
                        else:
                            col = c_sh
                        fg.px(x, y, col)
        # Sculpted bumpy bottom lip variation
        min_dx = min(dx - rx for dx, dy, rx, ry in puffs)
        max_dx = max(dx + rx for dx, dy, rx, ry in puffs)
        for x in range(bx + min_dx + 4, bx + max_dx - 4):
            if fg.is_solid(x, by):
                fg.px(x, by, c_dp)
                if (x // 5) % 2 == 0 and fg.is_solid(x, by - 1):
                    fg.px(x, by - 1, c_sh)

    # Extra crisp cream rim pixel on the very top edge of each outlined puff
    arr = fg.arr.copy()
    solid = arr[:, :, 3] > 0
    for y in range(2, H - 2):
        for x in range(W):
            if solid[y, x] and not solid[y - 1, x]:
                arr[y, x] = c_sp
                if solid[y + 1, x] and arr[y + 1, x, 0] < 245:
                    arr[y + 1, x] = c_lt
    fg.arr = arr

    fg_img = add_outline_wrap_x(fg.to_image(), hx("#2b1926"))
    out = far.to_image()
    out.alpha_composite(fg_img)
    return out


def build_castle_far() -> Image.Image:
    """480 x 150 RGBA seamless atmospheric purple-mauve fairytale medieval castle silhouette."""
    W, H = 480, 150
    c = PixelCanvas(W, H, wrap_x=True)

    p_far = hx("#7d5870")   # Hazy sunlit distant layer
    p_mid = hx("#6a4a63")   # Main dusty purple-mauve castle body
    p_dk = hx("#50354e")    # Closer/shaded tower depth
    p_dp = hx("#3e2840")    # Deep buttress/base silhouette
    rim_w = hx("#f49b6a")   # Warm sunset peach rim highlight!
    rim_g = hx("#f8c67c")   # Bright apricot glint near sun center!
    win_g = hx("#f7b879")   # Distant glowing arched window

    def draw_flag(fx: int, fy: int, col: RGBA, length: int = 8) -> None:
        c.vline(fx, fy - 7, fy, col)
        for i in range(1, length + 1):
            wave = 1 if i > length // 2 else 0
            c.px(fx + i, fy - 7 + wave, col)
            if i < length - 1:
                c.px(fx + i, fy - 6 + wave, col)

    def draw_spire_tower(
        cx: int,
        w: int,
        eave_y: int,
        spire_h: int,
        body_col: RGBA,
        sh_col: RGBA,
        sun_side: int = -1,
        has_flag: bool = True,
        rim_col: Optional[RGBA] = rim_w,
        windows: bool = True,
    ) -> None:
        hw = w // 2
        # Main shaft down to bottom
        c.rect(cx - hw, eave_y, cx + hw, H - 1, body_col)
        # Shaded side
        if sun_side < 0:
            c.rect(cx + 1, eave_y, cx + hw, H - 1, sh_col)
        else:
            c.rect(cx - hw, eave_y, cx - 1, H - 1, sh_col)
        # Corbelled overhanging turret collar / machicolations
        c.rect(cx - hw - 2, eave_y - 4, cx + hw + 2, eave_y, body_col)
        c.hline(cx - hw - 1, cx + hw + 1, eave_y + 1, sh_col)
        # Crenellation notches along rim
        for bx in range(cx - hw - 2, cx + hw + 2, 3):
            c.px(bx, eave_y - 5, body_col)
        # Pointed fairytale conical spire
        tip_y = max(6, eave_y - 4 - spire_h)
        c.poly([(cx - hw - 3, eave_y - 4), (cx, tip_y), (cx + hw + 3, eave_y - 4)], body_col)
        if sun_side < 0:
            c.poly([(cx, tip_y), (cx + hw + 3, eave_y - 4), (cx + 1, eave_y - 4)], sh_col)
        else:
            c.poly([(cx - hw - 3, eave_y - 4), (cx, tip_y), (cx - 1, eave_y - 4)], sh_col)
        # Sunlit edge rim pixels!
        if rim_col is not None:
            if sun_side < 0:
                c.line(cx - hw - 3, eave_y - 4, cx, tip_y, rim_col)
                c.vline(cx - hw, eave_y + 1, min(H - 20, eave_y + 38), rim_col)
                c.px(cx - hw - 2, eave_y - 4, rim_col)
            else:
                c.line(cx + hw + 3, eave_y - 4, cx, tip_y, rim_col)
                c.vline(cx + hw, eave_y + 1, min(H - 20, eave_y + 38), rim_col)
                c.px(cx + hw + 2, eave_y - 4, rim_col)
        # Tiny arched glowing lancet windows
        if windows and w >= 12:
            for wy in range(eave_y + 10, min(H - 35, eave_y + 42), 14):
                c.rect(cx - 1, wy, cx, wy + 3, win_g)
                c.px(cx - 1, wy - 1, rim_w)
        if has_flag:
            draw_flag(cx, tip_y, sh_col, length=7 if w < 14 else 10)

    # Soft rolling distant hillside / aqueduct backdrop (seamless mod 480)
    for x in range(W):
        ang = 2.0 * math.pi * x / W
        hill_y = int(118 - 10 * math.cos(ang - 0.1) - 5 * math.sin(ang * 3.0))
        c.vline(x, hill_y, H - 1, p_far)

    # Distant flanking curtain walls & viaduct arches
    for wx0, wx1, wy in [(0, 130, 108), (350, 480, 108)]:
        c.rect(wx0, wy, wx1, H - 1, p_far)
        for bx in range(wx0, wx1, 6):
            c.rect(bx, wy - 3, bx + 2, wy, p_far)
        # Arched embrasures
        for ax in range(wx0 + 12, wx1 - 12, 22):
            c.rect(ax, wy + 10, ax + 8, wy + 26, p_mid)

    # Secondary left & right distant keeps (for seamless richness!)
    draw_spire_tower(44, 14, 88, 28, p_far, p_mid, sun_side=1, has_flag=True, rim_col=None, windows=False)
    draw_spire_tower(66, 18, 78, 36, p_far, p_mid, sun_side=1, has_flag=True, rim_col=rim_w, windows=False)
    draw_spire_tower(418, 16, 82, 34, p_far, p_mid, sun_side=-1, has_flag=True, rim_col=rim_w, windows=False)
    draw_spire_tower(442, 12, 92, 24, p_far, p_mid, sun_side=-1, has_flag=False, rim_col=None, windows=False)

    # Central MAJESTIC GRAND FAIRYTALE CASTLE mass (centered around x=240, matching Ref #1!)
    # Elevated flying sky-bridges between towers
    c.rect(164, 78, 314, 84, p_mid)
    for bx in range(170, 310, 14):
        c.ellipse(bx, 84, 4, 3, TRANSPARENT)
    # Main keep palace citadel
    c.rect(152, 74, 326, H - 1, p_mid)
    c.rect(182, 58, 296, H - 1, p_mid)
    # Battlements across palace wall
    for bx in range(152, 326, 6):
        c.rect(bx, 70, bx + 3, 74, p_mid)
    # Gabled great hall roof at center
    c.poly([(218, 60), (242, 34), (266, 60)], p_mid)
    c.poly([(242, 34), (266, 60), (243, 60)], p_dk)
    c.line(218, 60, 242, 34, rim_g)
    draw_flag(242, 34, p_dk, length=9)

    # Flanking outer slender Gothic spires (matching Ref #1's fairytale needle silhouette!)
    draw_spire_tower(134, 12, 78, 36, p_mid, p_dk, sun_side=-1, rim_col=rim_w)
    draw_spire_tower(166, 14, 62, 44, p_mid, p_dk, sun_side=1, rim_col=rim_g)
    # Flat crenellated watchtower turret
    c.rect(188, 56, 202, H - 1, p_mid)
    c.rect(196, 56, 202, H - 1, p_dk)
    for bx in range(187, 203, 4):
        c.rect(bx, 52, bx + 1, 56, p_mid)
    c.vline(188, 56, 86, rim_g)
    draw_flag(195, 52, p_dk, length=6)

    # TWIN HERO SOARING SLENDER SPIRES (Ref #1 iconic silhouette!)
    draw_spire_tower(218, 14, 52, 42, p_mid, p_dk, sun_side=-1, rim_col=rim_g)
    draw_spire_tower(272, 16, 48, 40, p_mid, p_dk, sun_side=-1, rim_col=rim_g)
    # Tiny delicate side bartizan spirelet clinging to tallest tower
    draw_spire_tower(284, 6, 52, 20, p_dk, p_dp, sun_side=-1, has_flag=False, rim_col=None, windows=False)

    # Right flanking slender spires
    c.rect(294, 62, 308, H - 1, p_dk)
    draw_flag(301, 62, p_dp, length=7)
    draw_spire_tower(318, 14, 62, 40, p_mid, p_dk, sun_side=-1, rim_col=rim_w)
    draw_spire_tower(346, 12, 76, 32, p_dk, p_dp, sun_side=-1, rim_col=None)

    # Closer foreground castle buttress shadow band near bottom for depth layering
    c.rect(146, 98, 334, H - 1, p_dk)
    c.poly([(160, 98), (176, 86), (192, 98)], p_dk)
    c.poly([(228, 98), (242, 82), (256, 98)], p_dp)
    c.poly([(298, 98), (314, 86), (330, 98)], p_dp)
    for bx in range(146, 334, 8):
        c.rect(bx, 95, bx + 4, 98, p_dk)
    # Warm base haze shadow
    c.rect_dither(0, 128, W - 1, 138, p_dk, p_dp, 0.5)
    c.rect(0, 139, W - 1, H - 1, p_dp)

    return c.to_image()


def build_castle_mid() -> Image.Image:
    """480 x 130 RGBA seamless rich dark-outlined medieval town skyline (Ref #1!)."""
    W, H = 480, 130
    c = PixelCanvas(W, H, wrap_x=True)

    line_c = INK_SOFT
    sl_hi = hx("#758099")
    sl_md = hx("#525b73")
    sl_dk = hx("#363d52")
    tr_hi = hx("#c4705a")
    tr_md = hx("#964e42")
    tr_dk = hx("#63302d")
    st_hi = hx("#96787e")
    st_md = hx("#735a63")
    st_dk = hx("#503d47")
    pl_hi = hx("#b0897c")
    pl_md = hx("#8c6860")
    pl_dk = hx("#664847")
    tm = hx("#2d1f26")
    bn_hi = hx("#db424c")
    bn_md = hx("#a82935")
    bn_dk = hx("#6e1824")
    gd = hx("#f2bd49")
    wn_hi = hx("#ffe480")
    wn_md = hx("#f09a43")
    wn_dk = hx("#3b252b")

    def window_glow(wx: int, wy: int, ww: int = 5, wh: int = 7, lit: bool = True) -> None:
        c.rect(wx, wy, wx + ww, wy + wh, tm)
        if lit:
            c.rect(wx + 1, wy + 1, wx + ww - 1, wy + wh - 1, wn_md)
            c.rect(wx + 1, wy + 1, wx + ww - 2, wy + wh - 2, wn_hi)
            # Crisp mullion cross
            c.vline(wx + ww // 2, wy + 1, wy + wh - 1, tm)
            c.hline(wx + 1, wx + ww - 1, wy + wh // 2, tm)
        else:
            c.rect(wx + 1, wy + 1, wx + ww - 1, wy + wh - 1, wn_dk)
        c.hline(wx - 1, wx + ww + 1, wy + wh + 1, st_hi)

    def banner(bx: int, by: int, bw: int = 7, bh: int = 18) -> None:
        c.hline(bx - 1, bx + bw + 1, by, gd)
        c.rect(bx, by + 1, bx + bw, by + bh, bn_md)
        c.vline(bx, by + 1, by + bh, bn_hi)
        c.vline(bx + bw, by + 1, by + bh, bn_dk)
        c.rect(bx + 1, by + bh - 2, bx + bw - 1, by + bh - 1, gd)
        # Swallowtail V notch
        mid = bx + bw // 2
        c.px(mid, by + bh, st_md)
        c.px(mid, by + bh - 1, st_dk)
        # Dark rim
        c.vline(bx - 1, by + 1, by + bh, line_c)
        c.vline(bx + bw + 1, by + 1, by + bh, line_c)

    def conical_turret(cx: int, w: int, eave_y: int, roof_h: int, roof_type: str = "slate", has_banner: bool = True) -> None:
        hw = w // 2
        # Stone tower shaft
        c.rect(cx - hw, eave_y, cx + hw, H - 1, st_md)
        c.rect(cx - hw, eave_y, cx - hw + max(2, w // 4), H - 1, st_hi)
        c.rect(cx + hw - max(3, w // 3), eave_y, cx + hw, H - 1, st_dk)
        # Subtle brick/stone block lines
        for sy in range(eave_y + 4, H, 6):
            c.hline(cx - hw, cx + hw, sy, st_dk)
            off = 4 if (sy // 6) % 2 else 0
            for sx in range(cx - hw + off, cx + hw, 8):
                c.vline(sx, sy, min(H - 1, sy + 5), st_dk)
        # Dark structural side border
        c.vline(cx - hw, eave_y, H - 1, line_c)
        c.vline(cx + hw, eave_y, H - 1, line_c)
        # Timber belfry band just under eaves
        c.rect(cx - hw - 1, eave_y, cx + hw + 1, eave_y + 7, tm)
        for ax in range(cx - hw + 1, cx + hw - 1, 4):
            c.rect(ax, eave_y + 2, ax + 1, eave_y + 5, wn_md if (ax + cx) % 3 == 0 else wn_dk)
        c.hline(cx - hw - 1, cx + hw + 1, eave_y + 8, line_c)

        # Conical shingled roof!
        r_hi, r_md, r_dk = (sl_hi, sl_md, sl_dk) if roof_type == "slate" else (tr_hi, tr_md, tr_dk)
        tip_y = max(4, eave_y - roof_h)
        c.poly([(cx - hw - 4, eave_y), (cx, tip_y), (cx + hw + 4, eave_y)], r_md)
        for sy in range(tip_y + 2, eave_y, 3):
            prog = (sy - tip_y) / max(1, eave_y - tip_y)
            span = int((hw + 4) * prog)
            off = 2 if (sy // 3) % 2 else 0
            for sx in range(cx - span, cx + span + 1):
                if sx > cx + span * 0.35:
                    c.px(sx, sy, r_dk)
                elif (sx + off) % 4 == 0:
                    c.px(sx, sy, r_dk)
                elif sx < cx:
                    c.px(sx, sy, r_hi)
        c.line(cx - hw - 4, eave_y, cx, tip_y, line_c)
        c.line(cx + hw + 4, eave_y, cx, tip_y, line_c)
        c.hline(cx - hw - 4, cx + hw + 4, eave_y, line_c)
        # Tiny metal roof finial
        c.vline(cx, max(1, tip_y - 4), tip_y, line_c)
        c.px(cx, max(1, tip_y - 2), gd)

        if has_banner and w >= 18:
            banner(cx - 3, eave_y + 11, bw=6, bh=19)
        elif w >= 14:
            window_glow(cx - 2, eave_y + 13, 4, 6, lit=True)

    def chimney(x: int, y_top: int, y_bot: int, smoke: bool = True) -> None:
        c.rect(x, y_top, x + 6, y_bot, tr_md)
        c.vline(x + 1, y_top, y_bot, tr_hi)
        c.vline(x + 5, y_top, y_bot, tr_dk)
        c.rect(x - 1, y_top, x + 7, y_top + 2, tr_dk)
        c.vline(x, y_top, y_bot, line_c)
        c.vline(x + 6, y_top, y_bot, line_c)
        c.hline(x - 1, x + 7, y_top, line_c)
        if smoke:
            for sx, sy in [(x + 3, y_top - 3), (x + 4, y_top - 5), (x + 6, y_top - 7)]:
                c.rect(sx, sy, sx + 1, sy + 1, hx("#f5d6c6"))

    def cottage(x0: int, w: int, eave_y: int, roof_h: int, roof_type: str = "terra", gabled_front: bool = True, lit_seed: int = 0) -> None:
        x1 = x0 + w
        cx = (x0 + x1) // 2
        # Plaster half-timber facade
        c.rect(x0, eave_y, x1, H - 1, pl_md)
        c.rect(x0, eave_y, x0 + 4, H - 1, pl_hi)
        c.rect(x1 - 5, eave_y, x1, H - 1, pl_dk)
        # Horizontal floor beam & vertical timber posts
        c.rect(x0, eave_y, x1, eave_y + 2, tm)
        mid_y = eave_y + 18
        if mid_y < H - 10:
            c.rect(x0, mid_y, x1, mid_y + 1, tm)
        for px in range(x0, x1 + 1, max(10, w // 3)):
            c.vline(px, eave_y, H - 1, tm)
        # Cozy dark X half-timber diagonal beams!
        c.line(x0 + 1, eave_y + 2, cx, min(H - 1, mid_y), tm)
        c.line(cx, eave_y + 2, x0 + 1, min(H - 1, mid_y), tm)
        c.line(cx, eave_y + 2, x1 - 1, min(H - 1, mid_y), tm)
        c.line(x1 - 1, eave_y + 2, cx, min(H - 1, mid_y), tm)

        # Roof
        r_hi, r_md, r_dk = (sl_hi, sl_md, sl_dk) if roof_type == "slate" else (tr_hi, tr_md, tr_dk)
        if gabled_front:
            # Side pitched roof + crisp triangular half-timber front gable!
            tip_y = eave_y - roof_h
            c.poly([(x0 - 3, eave_y), (cx, tip_y), (x1 + 3, eave_y)], r_md)
            c.poly([(x0 + 2, eave_y), (cx, tip_y + 5), (x1 - 2, eave_y)], pl_hi)
            c.vline(cx, tip_y + 5, eave_y, tm)
            c.line(x0 + 5, eave_y, cx, tip_y + 10, tm)
            c.line(x1 - 5, eave_y, cx, tip_y + 10, tm)
            # Thick pitched bargeboard eaves
            c.line(x0 - 3, eave_y, cx, tip_y, r_hi, thick=2)
            c.line(cx, tip_y, x1 + 3, eave_y, r_dk, thick=2)
            c.line(x0 - 3, eave_y - 1, cx, tip_y - 1, line_c)
            c.line(cx, tip_y - 1, x1 + 3, eave_y - 1, line_c)
            # Tiny attic window inside gable
            if roof_h >= 18:
                window_glow(cx - 2, tip_y + 10, 4, 5, lit=(lit_seed % 2 == 0))
        else:
            c.poly([(x0 - 2, eave_y), (x0 + 5, eave_y - roof_h), (x1 - 5, eave_y - roof_h), (x1 + 2, eave_y)], r_md)
            for sy in range(eave_y - roof_h + 2, eave_y, 3):
                c.hline(x0 + 2, x1 - 2, sy, r_dk)
                c.hline(x0 + 2, x1 - 6, sy - 1, r_hi)
            c.line(x0 - 2, eave_y, x0 + 5, eave_y - roof_h, line_c)
            c.line(x1 + 2, eave_y, x1 - 5, eave_y - roof_h, line_c)
            c.hline(x0 + 5, x1 - 5, eave_y - roof_h, line_c)
        c.vline(x0, eave_y, H - 1, line_c)
        c.vline(x1, eave_y, H - 1, line_c)

        # Warm glowing multi-pane cottage windows!
        if w >= 28:
            window_glow(x0 + 6, eave_y + 6, 5, 7, lit=(lit_seed % 3 != 1))
            window_glow(x1 - 12, eave_y + 6, 5, 7, lit=(lit_seed % 2 == 1))
            if mid_y + 14 < H:
                window_glow(x0 + 7, mid_y + 5, 5, 7, lit=True)
                window_glow(x1 - 12, mid_y + 5, 5, 7, lit=(lit_seed % 3 == 0))
        else:
            window_glow(cx - 2, eave_y + 6, 5, 7, lit=True)

    def bridge(x0: int, x1: int, y: int) -> None:
        c.rect(x0, y, x1, y + 8, tm)
        c.hline(x0, x1, y + 1, pl_md)
        c.hline(x0, x1, y + 7, line_c)
        for px in range(x0 + 2, x1, 5):
            c.rect(px, y + 2, px + 2, y + 5, st_dk)

    # --- BACK ROW: elevated connecting bridges & rear turrets ---
    bridge(28, 128, 62)
    bridge(150, 212, 58)
    bridge(310, 392, 60)
    bridge(418, 476, 62)

    # Stone battlement wall segment filling bottom half across entire 480px cleanly
    c.rect(0, 88, W - 1, H - 1, st_dk)
    for sx in range(0, W, 16):
        c.rect(sx, 102, sx + 10, H - 1, hx("#362630"))  # Arched recesses
        c.ellipse(sx + 5, 102, 5, 4, hx("#362630"))

    conical_turret(26, 26, 54, 34, "slate", has_banner=True)
    conical_turret(128, 28, 52, 36, "slate", has_banner=True)
    conical_turret(196, 24, 62, 28, "slate", has_banner=False)
    conical_turret(268, 22, 64, 28, "slate", has_banner=False)
    conical_turret(344, 26, 56, 34, "slate", has_banner=True)
    conical_turret(402, 28, 50, 36, "slate", has_banner=True)
    # Square crenellated stone gate tower on far right (wraps near x=460)
    c.rect(448, 52, 474, H - 1, st_md)
    c.rect(464, 52, 474, H - 1, st_dk)
    for bx in range(447, 475, 5):
        c.rect(bx, 47, bx + 2, 52, st_hi)
        c.hline(bx, bx + 2, 47, line_c)
    c.vline(448, 52, H - 1, line_c)
    c.vline(474, 52, H - 1, line_c)
    window_glow(457, 64, 5, 8, lit=True)
    banner(457, 78, bw=6, bh=16)

    # Tall gabled central watchtower (Ref #1 middle focal turret!)
    chimney(64, 48, 72, smoke=True)
    chimney(88, 50, 72, smoke=True)
    chimney(298, 52, 74, smoke=True)
    chimney(372, 56, 78, smoke=False)

    # --- MID ROW: cozy timber-framed gabled cottages ---
    cottage(42, 40, 74, 22, "terra", True, lit_seed=1)
    cottage(76, 40, 76, 20, "terra", True, lit_seed=2)
    conical_turret(222, 30, 48, 32, "slate", has_banner=True)
    cottage(242, 42, 82, 20, "slate", False, lit_seed=3)
    cottage(282, 46, 76, 22, "terra", True, lit_seed=4)
    cottage(360, 38, 78, 20, "slate", True, lit_seed=5)

    # --- FRONT ROW: charming lower gabled storefronts & banners ---
    cottage(0, 36, 98, 16, "slate", False, lit_seed=6)
    cottage(28, 42, 94, 20, "terra", True, lit_seed=7)
    cottage(96, 44, 96, 18, "slate", True, lit_seed=8)
    cottage(146, 46, 92, 20, "terra", False, lit_seed=9)
    cottage(208, 40, 96, 18, "slate", True, lit_seed=10)
    cottage(316, 42, 92, 20, "slate", True, lit_seed=11)
    cottage(414, 40, 94, 18, "terra", True, lit_seed=12)

    # Add cozy hanging red guild banners on front cottages
    banner(84, 86, bw=6, bh=14)
    banner(165, 98, bw=6, bh=14)
    banner(302, 84, bw=6, bh=15)

    # Crisp dark ink outer silhouette along sky boundary!
    return add_outline_wrap_x(c.to_image(), INK)


def build_brick_road() -> Image.Image:
    """480 x 72 RGBA seamless cracked warm terracotta brick rampart w/ overhanging lush grass trim (Ref #1!)."""
    W, H = 480, 72
    c = PixelCanvas(W, H, wrap_x=True)
    rng = random.Random(2026)

    mortar = hx("#2d181e")
    mortar_sh = hx("#1f1116")
    # 3 subtle warm terracotta brick tonal variations
    brick_sets = [
        (hx("#e08f65"), hx("#c46d4e"), hx("#994d3b"), hx("#66332c")),
        (hx("#d9825d"), hx("#ba6347"), hx("#8f4636"), hx("#5e2e29")),
        (hx("#e69c6c"), hx("#cc7752"), hx("#a1553c"), hx("#6b372c")),
    ]

    # Solid recessed dark mortar wall starting at y=7 down to y=71
    c.rect(0, 7, W - 1, H - 1, mortar)

    bw = 24  # 480 / 24 = 20 exact seamless bricks per row!
    bh = 11
    y_start = 9
    row_idx = 0
    y = y_start
    while y < H:
        x_off = (bw // 2) if (row_idx % 2 == 1) else 0
        for bi in range(W // bw):
            bx0 = (bi * bw + x_off) % W
            # Slightly darken lowest course for crisp base grounding
            b_hi, b_lt, b_md, b_dk = brick_sets[rng.randrange(len(brick_sets))]
            if row_idx >= 4:
                b_hi = hx("#c47452")
                b_lt = hx("#a6563e")
                b_md = hx("#7d3b2e")
                b_dk = hx("#4f2421")

            brick_h = min(bh - 1, H - y)
            for dy in range(brick_h):
                yy = y + dy
                for dx in range(1, bw - 1):
                    # Rounded-bevel corner chamfer!
                    if (dy == 0 or dy == bh - 2) and (dx == 1 or dx == bw - 2):
                        continue
                    xx = (bx0 + dx) % W
                    if dy == 0:
                        col = b_hi
                    elif dy == 1 and dx < bw - 3:
                        col = b_hi if dx < 4 else b_lt
                    elif dx == 1:
                        col = b_hi if dy < 4 else b_lt
                    elif dy == bh - 2:
                        col = b_dk
                    elif dy == bh - 3 or dx == bw - 2:
                        col = b_md
                    else:
                        # Subtle brick grain dither!
                        n = (xx * 17 + yy * 31 + bi * 7) % 19
                        if n == 0:
                            col = b_md
                        elif n == 1 and dy < 5:
                            col = b_hi
                        else:
                            col = b_lt
                    c.px(xx, yy, col)

            # Varied organic Ref #1 hand-pixeled brick cracks & weathered chips (~62% of bricks)
            if rng.random() < 0.62 and brick_h >= 7:
                ctype = rng.randrange(4)
                cx_k = bx0 + rng.randint(5, bw - 7)
                cy_k = y + rng.randint(2, 4)
                max_y = min(H - 1, y + bh - 3)
                if ctype == 0:
                    # Stepped diagonal fissure with catchlight
                    d = rng.choice([-1, 1])
                    pts_k = [(0, 0), (d, 1), (d, 2), (2 * d, 3), (3 * d, 3)]
                    for ox, oy in pts_k:
                        if cy_k + oy <= max_y:
                            c.px((cx_k + ox) % W, cy_k + oy, b_dk if oy < 3 else b_md)
                    if cy_k + 2 <= max_y:
                        c.px((cx_k - d) % W, cy_k + 1, b_md)
                elif ctype == 1:
                    # Hairline horizontal weathered fracture w/ tiny tick
                    hl = rng.randint(4, 7)
                    for ox in range(hl):
                        yy_k = min(max_y, cy_k + (1 if ox >= hl // 2 else 0))
                        c.px((cx_k + ox - 2) % W, yy_k, b_md if ox in (0, hl - 1) else b_dk)
                    c.px((cx_k + 1) % W, min(max_y, cy_k - 1), b_hi)
                elif ctype == 2:
                    # Subtle top-edge Y-chip crack
                    c.px(cx_k % W, y + 1, b_dk)
                    c.px((cx_k + 1) % W, y + 2, b_dk)
                    c.px((cx_k + 2) % W, y + 3, b_md)
                    c.px(cx_k % W, y + 3, b_md)
                    c.px((cx_k + 2) % W, y + 1, b_hi)
                else:
                    # Bottom creeping hairline + micro pit dots
                    c.px(cx_k % W, max_y, b_dk)
                    c.px((cx_k - 1) % W, max_y - 1, b_dk)
                    c.px((cx_k - 1) % W, max_y - 2, b_md)
                    c.px((cx_k + 4) % W, y + 3, b_md)

            # Scattered tiny bright olive moss tufts tucked into mortar corners!
            if row_idx <= 3 and rng.random() < 0.24:
                mx = bx0 % W
                my = y
                c.px(mx, my, hx("#69873d"))
                c.px((mx + 1) % W, my, hx("#95b254"))
                c.px((mx - 1) % W, my + 1, hx("#46612d"))
                c.px(mx, my + 1, hx("#69873d"))

        # Deeper mortar shadow directly under each brick course
        if y + bh - 1 < H:
            c.hline(0, W - 1, y + bh - 1, mortar_sh)
        y += bh
        row_idx += 1

    # Cast dark shadow beneath overhanging grass lip
    for x in range(W):
        drop = 10 + (x * 7 + (x // 5) * 3) % 3
        c.hline(x, x, min(H - 1, drop), mortar_sh)

    # --- LUSH OVERHANGING DARK-OUTLINED GREEN PIXEL GRASS TRIM (Ref #1!) ---
    grass = PixelCanvas(W, H, wrap_x=True)
    g0 = hx("#23361f")
    g1 = hx("#3b5728")
    g2 = hx("#69873d")
    g3 = hx("#95b254")
    g4 = hx("#c0d672")

    rng_g = random.Random(909)
    # Solid undulating turf ribbon spanning y=5..9 with scalloped hanging tufts y=9..12
    for x in range(W):
        hang = 8 + int(1.9 * math.sin(2.0 * math.pi * x / 16.0) + 1.2 * math.cos(2.0 * math.pi * x / 24.0))
        if (x * 11) % 13 == 0:
            hang += 2
        top = 5 + ((x // 3) % 2)
        for yy in range(top, hang + 1):
            if yy == top:
                col = g3
            elif yy <= 6:
                col = g2
            elif yy < hang:
                col = g1
            else:
                col = g0
            grass.px(x, yy, col)

    # Dense spiky curving sunlit grass blades along the top lip (y=1..6)!
    for bx in range(0, W, 3):
        h_blade = rng_g.randint(3, 5)
        lean = rng_g.choice([-1, 0, 0, 1])
        for s in range(h_blade + 1):
            t = s / max(1, h_blade)
            gx = bx + int(round(lean * t))
            gy = 6 - s
            if t > 0.78:
                col = g4
            elif t > 0.45:
                col = g3
            else:
                col = g2
            grass.px(gx, gy, col)
            if s <= 1:
                grass.px(gx + 1, gy, g2 if s == 1 else g1)

    # Subtle tiny yellow/white meadow clover dots nestled in grass rim
    for fx in range(14, W, 42):
        grass.px(fx, 4, hx("#fff5c2") if (fx % 84 == 14) else hx("#ffe066"))

    grass_img = add_outline_wrap_x(grass.to_image(), INK)
    out = c.to_image()
    out.alpha_composite(grass_img)
    return out


# =============================================================================
# VERIFICATION & CONTACT SHEET GENERATOR
# =============================================================================
EXPECTED_FILES: List[Tuple[Path, int, int]] = [
    (SPRITES_DIR / "cats_sheet.png", 192, 224),
    (SPRITES_DIR / "hats_sheet.png", 320, 32),
    (SPRITES_DIR / "weapons_sheet.png", 192, 32),
    (SPRITES_DIR / "enemies_sheet.png", 144, 180),
    (SPRITES_DIR / "fish_sheet.png", 288, 32),
    (SPRITES_DIR / "grass_tufts.png", 80, 20),
    (SPRITES_DIR / "tree_oak.png", 64, 72),
    (SPRITES_DIR / "bush_moss.png", 32, 26),
    (SPRITES_DIR / "rock_moss.png", 48, 18),
    (SPRITES_DIR / "fallen_log.png", 44, 22),
    (SPRITES_DIR / "lily_pad.png", 60, 14),
    (SPRITES_DIR / "cattail.png", 32, 28),
    (SPRITES_DIR / "flowers.png", 48, 12),
    (SPRITES_DIR / "cat_wagon.png", 64, 56),
    (SPRITES_DIR / "crow_tower.png", 64, 68),
    (SPRITES_DIR / "slash_arc.png", 84, 28),
    (SPRITES_DIR / "particles.png", 64, 8),
    (SPRITES_DIR / "icons.png", 160, 16),
    (BG_DIR / "castle_clouds.png", 480, 110),
    (BG_DIR / "castle_far.png", 480, 150),
    (BG_DIR / "castle_mid.png", 480, 130),
    (BG_DIR / "brick_road.png", 480, 72),
]


def verify_all() -> None:
    """Assert exact pixel dimensions and strict binary alpha (0 or 255) on every output."""
    for path, ew, eh in EXPECTED_FILES:
        if not path.exists():
            raise FileNotFoundError(f"Missing generated asset: {path}")
        im = Image.open(path).convert("RGBA")
        if im.size != (ew, eh):
            raise ValueError(f"{path.name}: expected {ew}x{eh}, got {im.size[0]}x{im.size[1]}")
        arr = np.array(im, dtype=np.uint8)
        alphas = set(np.unique(arr[:, :, 3]).tolist())
        if not alphas.issubset({0, 255}):
            raise ValueError(f"{path.name}: non-binary alpha detected: {sorted(alphas)[:10]}")


def make_sunset_sky(w: int, h: int) -> Image.Image:
    """4x4 Bayer-dithered sunset sky for the contact sheet battle preview."""
    stops = [
        hx("#9e476e"),
        hx("#d96b6b"),
        hx("#f49b6a"),
        hx("#f8c67c"),
        hx("#fff1c4"),
    ]
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    for y in range(h):
        t = (y / max(1, h - 1)) * (len(stops) - 1)
        i = min(len(stops) - 2, int(t))
        frac = t - i
        a, b = stops[i], stops[i + 1]
        for x in range(w):
            arr[y, x] = b if BAYER_4X4[y & 3, x & 3] < frac else a
    # Warm glowing sunset sun disc behind central castle spires
    scx, scy, sr = 205, 132, 46
    for y in range(max(0, scy - sr), min(h, scy + sr)):
        for x in range(max(0, scx - sr), min(w, scx + sr)):
            d = math.hypot(x - scx, y - scy) / sr
            if d < 0.58:
                arr[y, x] = hx("#fff4cc")
            elif d < 0.85 and BAYER_4X4[y & 3, x & 3] > (d - 0.58) / 0.27:
                arr[y, x] = hx("#fce09c")
    return Image.fromarray(arr, mode="RGBA")


def build_contact_sheet(out_path: Path) -> None:
    """Build a crisp 2x nearest-neighbor preview contact sheet inspecting all assets + layered scenes."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    native_w, native_h = 520, 740
    bg = Image.new("RGBA", (native_w, native_h), hx("#241b29"))
    draw = ImageDraw.Draw(bg)

    def box(x: int, y: int, w: int, h: int, fill: RGBA, label: str) -> None:
        draw.rectangle([x - 1, y - 1, x + w, y + h], fill=fill, outline=hx("#5e4d69"))
        draw.text((x + 2, y - 11), label, fill=hx("#f3e4c6"))

    cats = Image.open(SPRITES_DIR / "cats_sheet.png").convert("RGBA")
    hats = Image.open(SPRITES_DIR / "hats_sheet.png").convert("RGBA")
    weapons = Image.open(SPRITES_DIR / "weapons_sheet.png").convert("RGBA")
    enemies = Image.open(SPRITES_DIR / "enemies_sheet.png").convert("RGBA")
    fish = Image.open(SPRITES_DIR / "fish_sheet.png").convert("RGBA")

    # 1. LAYERED SUNSET CASTLE PREVIEW (480x210 crop w/ knight mochi vs crow + wagon + tower!)
    sky = make_sunset_sky(480, 210)
    clouds = Image.open(BG_DIR / "castle_clouds.png").convert("RGBA")
    cfar = Image.open(BG_DIR / "castle_far.png").convert("RGBA")
    cmid = Image.open(BG_DIR / "castle_mid.png").convert("RGBA")
    road = Image.open(BG_DIR / "brick_road.png").convert("RGBA")
    wagon = Image.open(SPRITES_DIR / "cat_wagon.png").convert("RGBA")
    tower = Image.open(SPRITES_DIR / "crow_tower.png").convert("RGBA")
    slash = Image.open(SPRITES_DIR / "slash_arc.png").convert("RGBA")

    scene = sky.copy()
    scene.alpha_composite(clouds, (0, 2))
    scene.alpha_composite(cfar, (0, 18))
    scene.alpha_composite(cmid, (0, 38))
    scene.alpha_composite(road, (0, 146))
    scene.alpha_composite(wagon, (8, 99))
    scene.alpha_composite(tower, (408, 88))

    # Hero Mochi wearing Knight Helm + Knight Sword facing Crow & Baron Crow!
    mochi_idle = cats.crop((0, 0, 32, 32))
    mochi_atk = cats.crop((4 * 32, 0, 5 * 32, 32))
    k_helm = hats.crop((32, 0, 64, 32))
    k_sword = weapons.crop((32, 0, 64, 32))
    wiz_hat = hats.crop((4 * 32, 0, 5 * 32, 32))
    star_w = weapons.crop((5 * 32, 0, 6 * 32, 32))
    sesame = cats.crop((0, 32, 32, 64))
    sakura = cats.crop((2 * 32, 5 * 32, 3 * 32, 6 * 32))
    frog_h = hats.crop((2 * 32, 0, 3 * 32, 32))
    baguette = weapons.crop((3 * 32, 0, 4 * 32, 32))

    # Deployed cat squad on brick road (ground at y=153)
    scene.alpha_composite(sesame, (98, 123))
    scene.alpha_composite(wiz_hat, (98, 123))
    scene.alpha_composite(star_w, (98, 123))

    scene.alpha_composite(sakura, (140, 123))
    scene.alpha_composite(frog_h, (140, 122))
    scene.alpha_composite(baguette, (140, 123))

    scene.alpha_composite(mochi_idle, (186, 123))
    scene.alpha_composite(k_helm, (186, 123))
    scene.alpha_composite(k_sword, (186, 123))

    scene.alpha_composite(mochi_atk, (232, 123))
    scene.alpha_composite(k_helm, (233, 123))
    scene.alpha_composite(k_sword, (234, 123))
    scene.alpha_composite(slash.crop((28, 0, 56, 28)), (250, 126))

    scene.alpha_composite(enemies.crop((0, 0, 36, 36)), (278, 120))          # crow
    scene.alpha_composite(enemies.crop((0, 36, 36, 72)), (318, 120))         # slime
    scene.alpha_composite(enemies.crop((0, 4 * 36, 36, 5 * 36)), (356, 120)) # baron crow

    box(20, 14, 480, 210, hx("#1c1420"), "LAYERED BATTLE PREVIEW (480x210 - Ref #1 Sunset Castle + Knight Cats vs Crows)")
    bg.paste(scene, (20, 14))

    # 2. ALL 10 HATS OVERLAID ON MOCHI CAT (alignment verification!)
    box(20, 240, 320, 32, hx("#4e6145"), "ALL 10 HATS OVERLAID ON MOCHI (32x32 align check)")
    for i in range(10):
        bg.alpha_composite(mochi_idle, (20 + i * 32, 240))
        bg.alpha_composite(hats.crop((i * 32, 0, (i + 1) * 32, 32)), (20 + i * 32, 240))

    # ALL 6 WEAPONS OVERLAID ON MOCHI
    box(352, 240, 148, 32, hx("#4e6145"), "WEAPONS (1..5 on Mochi)")
    for i in range(1, 6):
        ox = 352 + (i - 1) * 29
        bg.alpha_composite(mochi_idle, (ox, 240))
        bg.alpha_composite(weapons.crop((i * 32, 0, (i + 1) * 32, 32)), (ox, 240))

    # 3. CATS SHEET (192x224)
    box(20, 290, 192, 224, hx("#576b43"), "CATS SHEET (192x224 - 7 breeds x 6 anims)")
    bg.alpha_composite(cats, (20, 290))

    # 4. ENEMIES SHEET (144x180)
    box(224, 290, 144, 180, hx("#4f4359"), "ENEMIES SHEET (144x180)")
    bg.alpha_composite(enemies, (224, 290))

    # 5. ICONS, PARTICLES, SLASH ARC
    box(224, 486, 160, 16, hx("#3a2f42"), "ICONS (160x16)")
    bg.alpha_composite(Image.open(SPRITES_DIR / "icons.png").convert("RGBA"), (224, 486))
    box(396, 486, 64, 8, hx("#3a2f42"), "PARTICLES")
    bg.alpha_composite(Image.open(SPRITES_DIR / "particles.png").convert("RGBA"), (396, 486))
    box(396, 510, 84, 28, hx("#2e2536"), "SLASH ARC (84x28)")
    bg.alpha_composite(slash, (396, 510))

    # 6. WOODLAND PROPS OVER OLIVE MEADOW & TEAL POND SWATCH!
    box(380, 290, 124, 180, hx("#5d7335"), "WOODLAND PROPS")
    bg.alpha_composite(Image.open(SPRITES_DIR / "tree_oak.png").convert("RGBA"), (382, 292))
    bg.alpha_composite(Image.open(SPRITES_DIR / "bush_moss.png").convert("RGBA"), (452, 314))
    bg.alpha_composite(Image.open(SPRITES_DIR / "grass_tufts.png").convert("RGBA"), (386, 368))
    bg.alpha_composite(Image.open(SPRITES_DIR / "rock_moss.png").convert("RGBA"), (386, 392))
    bg.alpha_composite(Image.open(SPRITES_DIR / "fallen_log.png").convert("RGBA"), (442, 390))
    bg.alpha_composite(Image.open(SPRITES_DIR / "flowers.png").convert("RGBA"), (386, 414))
    # Pond water strip for lily pads & cattails
    draw.rectangle([382, 430, 502, 468], fill=hx("#347c8e"))
    bg.alpha_composite(Image.open(SPRITES_DIR / "lily_pad.png").convert("RGBA"), (386, 444))
    bg.alpha_composite(Image.open(SPRITES_DIR / "cattail.png").convert("RGBA"), (458, 434))

    # 7. FISH SHEET (288x32) OVER DEEP TEAL WATER!
    box(20, 532, 288, 32, hx("#205468"), "FISH SHEET (288x32 - 12 species x 2 swim frames)")
    bg.alpha_composite(fish, (20, 532))

    # 8. HATS & WEAPONS RAW SHEETS + BASES CLOSE-UP
    box(20, 582, 320, 32, hx("#3a3245"), "HATS SHEET RAW (320x32)")
    bg.alpha_composite(hats, (20, 582))
    box(20, 630, 192, 32, hx("#3a3245"), "WEAPONS SHEET RAW (192x32)")
    bg.alpha_composite(weapons, (20, 630))
    box(356, 582, 64, 56, hx("#4d3f52"), "CAT WAGON")
    bg.alpha_composite(wagon, (356, 582))
    box(432, 570, 64, 68, hx("#4d3f52"), "CROW TOWER")
    bg.alpha_composite(tower, (432, 570))

    # 9. SEAMLESS WRAP SEAM TEST (castle_mid + brick_road shifted by 240px!)
    box(20, 680, 480, 48, hx("#d96b6b"), "SEAMLESS WRAP CHECK (shifted +240px - seam at center x=240)")
    seam = Image.new("RGBA", (480, 48), hx("#f49b6a"))
    seam.alpha_composite(cmid.crop((240, 100, 480, 130)), (0, 0))
    seam.alpha_composite(cmid.crop((0, 100, 240, 130)), (240, 0))
    seam.alpha_composite(road.crop((240, 0, 480, 28)), (0, 20))
    seam.alpha_composite(road.crop((0, 0, 240, 28)), (240, 20))
    bg.paste(seam, (20, 680))

    zoomed = bg.resize((native_w * 2, native_h * 2), Image.Resampling.NEAREST)
    zoomed.save(out_path, "PNG")


def generate_all(make_contact: bool = False) -> None:
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    BG_DIR.mkdir(parents=True, exist_ok=True)

    outputs: List[Tuple[Path, Image.Image]] = [
        (SPRITES_DIR / "cats_sheet.png", build_cats_sheet()),
        (SPRITES_DIR / "hats_sheet.png", build_hats_sheet()),
        (SPRITES_DIR / "weapons_sheet.png", build_weapons_sheet()),
        (SPRITES_DIR / "enemies_sheet.png", build_enemies_sheet()),
        (SPRITES_DIR / "fish_sheet.png", build_fish_sheet()),
        (SPRITES_DIR / "grass_tufts.png", build_grass_tufts()),
        (SPRITES_DIR / "tree_oak.png", build_tree_oak()),
        (SPRITES_DIR / "bush_moss.png", build_bush_moss()),
        (SPRITES_DIR / "rock_moss.png", build_rock_moss()),
        (SPRITES_DIR / "fallen_log.png", build_fallen_log()),
        (SPRITES_DIR / "lily_pad.png", build_lily_pad()),
        (SPRITES_DIR / "cattail.png", build_cattail()),
        (SPRITES_DIR / "flowers.png", build_flowers()),
        (SPRITES_DIR / "cat_wagon.png", build_cat_wagon()),
        (SPRITES_DIR / "crow_tower.png", build_crow_tower()),
        (SPRITES_DIR / "slash_arc.png", build_slash_arc()),
        (SPRITES_DIR / "particles.png", build_particles()),
        (SPRITES_DIR / "icons.png", build_icons()),
        (BG_DIR / "castle_clouds.png", build_castle_clouds()),
        (BG_DIR / "castle_far.png", build_castle_far()),
        (BG_DIR / "castle_mid.png", build_castle_mid()),
        (BG_DIR / "brick_road.png", build_brick_road()),
    ]

    for path, img in outputs:
        img.save(path, "PNG", optimize=True)

    verify_all()
    print(f"Generated and verified {len(outputs)} crisp pixel-art assets:")
    for path, ew, eh in EXPECTED_FILES:
        rel = path.relative_to(ROOT).as_posix()
        size_kb = path.stat().st_size / 1024.0
        print(f"  OK  {rel:<40} {ew:>3} x {eh:<3}  ({size_kb:5.1f} KB)")

    if make_contact:
        contact = ARTIFACTS_DIR / "contact_sheet.png"
        build_contact_sheet(contact)
        print(f"  OK  contact sheet -> {contact.relative_to(ROOT).as_posix()}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Kitty Garden pixel-art assets.")
    parser.add_argument(
        "--contact-sheet",
        action="store_true",
        help="Also render 2x nearest-neighbor artifacts/contact_sheet.png preview.",
    )
    args = parser.parse_args()
    generate_all(make_contact=args.contact_sheet)


if __name__ == "__main__":
    main()
