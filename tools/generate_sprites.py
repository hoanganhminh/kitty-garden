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
# 1. CATS SHEET — 192 x 256 (32x32, 6 cols x 8 rows)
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
    {
        "name": "whisker",
        "light": hx("#f6d7b4"),
        "mid": hx("#e2b88a"),
        "dark": hx("#b88862"),
        "belly": hx("#fff1df"),
        "belly_sh": hx("#ecd2b4"),
        "ear_in": hx("#f29cb0"),
        "nose": hx("#e87890"),
        "sclera": hx("#fffdf5"),
        "pupil": INK,
        "lady": True,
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
    is_lady = breed.get("lady", False)
    bow = hx("#f278a0")
    bow_hi = hx("#ffd0e0")
    bow_dk = hx("#c44b78")
    plate = hx("#9aa6b4")
    plate_hi = hx("#d5dee8")
    plate_dk = hx("#5e6a78")
    gold = hx("#f0c85a")
    gold_dk = hx("#b88828")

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
        if is_lady:
            # Nap-time cuirass: a small steel patch with a gold hem
            c.rect(12, 22, 15, 23, plate)
            c.hline(12, 15, 22, plate_hi)
            c.hline(12, 15, 23, gold)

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
        if is_lady:
            # Rose bow still tied between the sleeping ears
            c.px(17, 20, bow)
            c.px(18, 20, bow_hi)
            c.px(19, 20, bow_dk)
            c.px(20, 20, bow_hi)
            c.px(21, 20, bow)
            c.px(18, 21, bow_dk)
            c.px(20, 21, bow)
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
    if is_lady:
        paw_c = plate_dk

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

    if is_lady:
        # Gold buckle on the front sabaton
        buckle_x = 19 if anim in (0, 1, 4) else (20 if anim == 2 else 14)
        c.px(buckle_x, 28, gold)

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
    if is_lady:
        # Steel cuirass with a gold hem; cream fur still shows at the sides
        c.rect(bx - 2, by - 2, bx + 2, by, plate)
        c.hline(bx - 2, bx + 1, by - 2, plate_hi)
        c.vline(bx + 2, by - 2, by, plate_dk)
        c.hline(bx - 2, bx + 2, by + 1, gold)
        c.px(bx + 2, by + 1, gold_dk)
        c.px(bx, by - 1, gold)

    # Tiny cute right paw nub (extended boldly in attack!)
    if anim == 4:
        c.rect(21, 21, 25, 23, mid)
        c.hline(21, 24, 21, light)
        c.rect(24, 21, 25, 23, paw_c)
        c.px(24, 23, dark)
        if is_lady:
            # Gauntlet closed around the upright hilt
            c.rect(22, 21, 24, 24, plate)
            c.hline(22, 24, 21, plate_hi)
            c.px(23, 23, gold)
    else:
        c.rect(20, 22 + by_off, 21, 24 + by_off, light)
        c.px(21, 24 + by_off, paw_c)
        if is_lady:
            # Gauntlet reaches forward to the upright hilt
            c.rect(21, 22 + by_off, 24, 24 + by_off, plate)
            c.hline(21, 24, 22 + by_off, plate_hi)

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
    elif is_lady:
        c.px(hcx - 4, ey + 1, hx("#f29cb0"))
        c.px(hcx + 5, ey + 1, hx("#f29cb0"))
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

    # Rose bow between the ears (two loops, a knot, and short tails)
    if is_lady:
        k = hcy - 6
        c.px(hcx - 2, k - 1, bow_hi)
        c.px(hcx - 1, k - 1, bow)
        c.px(hcx - 3, k, bow)
        c.px(hcx - 2, k, bow_dk)
        c.px(hcx - 1, k, bow)
        c.px(hcx - 2, k + 1, bow)
        c.px(hcx, k, bow_hi)
        c.px(hcx, k + 1, bow_dk)
        c.px(hcx + 1, k - 1, bow)
        c.px(hcx + 2, k - 1, bow_hi)
        c.px(hcx + 1, k, bow)
        c.px(hcx + 2, k, bow_dk)
        c.px(hcx + 3, k, bow)
        c.px(hcx + 2, k + 1, bow)
        c.px(hcx - 1, k + 2, bow_dk)
        c.px(hcx + 1, k + 2, bow)

    return c.outlined(INK)


def _whisker_hilt(c: PixelCanvas, hx0: int, hy0: int) -> None:
    """Small gold crossguard, wrapped grip, and pommel. Hilt pixel is (hx0, hy0)."""
    g_hi = hx("#fff0b0")
    g_md = hx("#e2b14a")
    g_dk = hx("#a67a22")
    grip = hx("#6a4328")
    c.hline(hx0 - 3, hx0 + 3, hy0 - 1, g_hi)
    c.hline(hx0 - 3, hx0 + 3, hy0, g_md)
    c.px(hx0 - 3, hy0 + 1, g_dk)
    c.px(hx0 + 3, hy0 + 1, g_dk)
    c.px(hx0, hy0 - 1, g_hi)
    c.vline(hx0, hy0 + 1, hy0 + 3, grip)
    c.px(hx0, hy0 + 2, g_md)
    c.px(hx0, hy0 + 4, g_md)
    c.px(hx0 - 1, hy0 + 4, g_dk)


def build_whisker_sword() -> Image.Image:
    """144x48: rest, wind-up, and forward slash. Hilt locked at (16, 32) in every frame."""
    s_sp = hx("#f7fbff")
    s_lt = hx("#d7e2ec")
    s_md = hx("#8e9bab")
    s_dk = hx("#5a6776")
    sheet = Image.new("RGBA", (144, 48), TRANSPARENT)
    frames: list[Image.Image] = []

    # 0 rest — long blade held upright, tip leaning slightly back
    rest = PixelCanvas(48, 48)
    rest.line(15, 6, 16, 30, s_lt, thick=2)
    rest.line(15, 6, 15, 29, s_sp)
    rest.line(17, 8, 17, 30, s_md)
    rest.px(15, 5, s_sp)
    rest.px(16, 5, s_lt)
    rest.px(17, 30, s_dk)
    _whisker_hilt(rest, 16, 32)
    frames.append(rest.outlined(INK))

    # 1 wind-up — blade cocked back over the shoulder
    wind = PixelCanvas(48, 48)
    wind.line(8, 12, 16, 30, s_lt, thick=2)
    wind.line(8, 12, 15, 28, s_sp)
    wind.line(9, 14, 17, 30, s_md)
    wind.px(7, 11, s_sp)
    wind.px(8, 11, s_lt)
    _whisker_hilt(wind, 16, 32)
    frames.append(wind.outlined(INK))

    # 2 slash — blade swung forward, tip leading
    slash = PixelCanvas(48, 48)
    slash.line(18, 30, 44, 26, s_lt, thick=2)
    slash.line(18, 29, 43, 25, s_sp)
    slash.line(18, 31, 43, 27, s_md)
    slash.px(45, 25, s_sp)
    slash.px(45, 26, s_lt)
    slash.px(18, 31, s_dk)
    _whisker_hilt(slash, 16, 32)
    frames.append(slash.outlined(INK))

    for i, frame in enumerate(frames):
        paste_frame(sheet, frame, i, 0, 48, 48)
    return sheet


def build_cats_sheet() -> Image.Image:
    sheet = Image.new("RGBA", (192, 32 * len(CAT_BREEDS)), TRANSPARENT)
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
# 23. DIALOGUE PORTRAITS SHEET — 256 x 32 (32x32, 8 cols x 1 row)
# Expressive storybook bust portraits filling x=2..29, y=2..29 (transparent bg)
# 0:mochi_happy, 1:mochi_fierce, 2:grandpa_biscuit, 3:baron_crow,
# 4:crown_emblem, 5:sesame, 6:matcha, 7:cloud
# =============================================================================
def draw_portrait_mochi(fierce: bool = False) -> Image.Image:
    c = PixelCanvas(32, 32)
    t_hi = hx("#ffba66")
    t_lt = hx("#f8a64d")
    t_md = hx("#df772d")
    t_dk = hx("#a6471f")
    crm = hx("#fde7c5")
    crm_sh = hx("#e3c196")
    s_sp = hx("#f2f7fa")
    s_lt = hx("#c8d2dc")
    s_md = hx("#8391a3")
    s_dk = hx("#495366")
    s_dp = hx("#2e3545")
    r_sp = hx("#ff8a85")
    r_hi = hx("#f04b54")
    r_md = hx("#c92a36")
    r_dk = hx("#871825")
    gd_hi = hx("#fff4a3")
    gd_md = hx("#f2bd38")
    gd_dk = hx("#b57a16")

    # Bust shoulders & mini steel pauldrons grounded cleanly at y=28 (outline y=29)
    c.ellipse_shaded(15.5, 27.5, 9.5, 4.2, t_lt, t_md, t_dk, lx=-0.3, ly=-0.7)
    c.rect(7, 26, 24, 28, t_md)
    c.hline(7, 24, 28, t_dk)
    # Cozy cream chest fluff
    c.ellipse(16, 27, 4.8, 2.8, crm)
    c.hline(12, 20, 28, crm_sh)
    # Left & right cute steel shoulder pauldrons
    c.ellipse_shaded(8.5, 26.2, 3.4, 2.4, s_lt, s_md, s_dk, spec=s_sp, lx=-0.4, ly=-0.6)
    c.ellipse_shaded(22.5, 26.2, 3.4, 2.4, s_lt, s_md, s_dk, lx=-0.2, ly=-0.6)
    # Tiny heroic crimson scarf ribbon under chin
    c.hline(10, 21, 24, r_md)
    c.hline(11, 20, 23, r_hi)
    c.px(13, 25, r_hi); c.px(14, 25, r_dk)
    c.px(16, 24, gd_hi)  # Tiny gold clasp

    # Waving crimson red helmet plume sweeping up-left across y=3..9
    if fierce:
        c.poly([(16, 8), (12, 4), (7, 3), (3, 5), (5, 8), (11, 9)], r_md)
        c.line(4, 5, 13, 5, r_hi)
        c.line(7, 3, 12, 4, r_sp)
        c.line(5, 7, 12, 8, r_dk)
        c.px(3, 4, r_hi)
    else:
        c.poly([(15, 8), (12, 4), (8, 3), (5, 4), (4, 6), (7, 8), (12, 9)], r_md)
        c.line(6, 4, 13, 5, r_hi)
        c.line(8, 3, 12, 4, r_sp)
        c.line(6, 7, 12, 8, r_dk)
        c.px(4, 5, r_hi)
    # Golden plume clasp socket
    c.rect(14, 6, 17, 8, gd_md)
    c.hline(14, 16, 6, gd_hi)

    # Big round plump tabby cat face (puffed wider cheeks when fierce!)
    cheek_rx = 9.4 if fierce else 8.8
    c.ellipse_shaded(15.8, 17.5, cheek_rx, 6.8, t_lt, t_md, t_dk, spec=t_hi, lx=-0.35, ly=-0.55)
    c.hline(8, 23, 21, t_md)
    c.hline(9, 22, 22, t_md)
    c.hline(10, 21, 23, t_dk)
    # Warm tabby cheek stripes!
    for sy in (18, 20):
        c.hline(7, 9, sy, t_dk)
        c.hline(22, 24, sy, t_dk)
    # Cream round muzzle cheeks
    c.ellipse(16.5, 20.8, 4.4, 2.2, crm)
    c.hline(13, 20, 22, crm_sh)

    # Shiny oversized steel knight helmet hugging upper head & sides!
    brow_y = 14 if fierce else 13
    c.ellipse_shaded(15.5, 12.2, 9.6, 5.4, s_lt, s_md, s_dk, spec=s_sp, lx=-0.42, ly=-0.65)
    # Carve open face front cleanly below brow line so big adorable eyes shine!
    for y in range(brow_y, 20):
        for x in range(8, 24):
            c.px(x, y, t_lt if y < 16 else t_md)
    # Forehead tabby M stripes peeking just beneath helmet rim!
    c.vline(13, brow_y, brow_y + 1, t_dk)
    c.vline(16, brow_y, brow_y + 1, t_dk)
    c.vline(19, brow_y, brow_y + 1, t_dk)
    # Restore side curved steel helmet cheek guards framing Mochi's chubby cheeks
    c.poly([(5, 13), (8, 13), (8, 20), (6, 19), (4, 17)], s_md)
    c.line(5, 14, 5, 17, s_lt)
    c.vline(8, 13, 19, s_dp)
    c.px(6, 16, s_sp)  # Left rivet stud
    c.poly([(23, 13), (26, 13), (26, 17), (24, 20), (23, 19)], s_dk)
    c.vline(23, 13, 19, s_dp)
    c.px(24, 15, s_lt)  # Right rivet stud
    # Sculpted pointed curved visor brim across forehead!
    c.poly([(5, brow_y), (16, brow_y - 3), (26, brow_y), (25, brow_y + 1), (16, brow_y - 1), (6, brow_y + 1)], s_lt)
    c.line(7, brow_y - 1, 16, brow_y - 3, s_sp)
    c.line(16, brow_y - 3, 25, brow_y - 1, s_lt)
    c.hline(8, 23, brow_y, s_dp)
    c.px(16, brow_y - 1, s_dp)
    # Central steel dome specular gleam band
    c.line(11, 8, 18, 8, s_sp)
    c.line(9, 10, 14, 8, s_sp)
    c.hline(12, 20, 7, s_lt)
    # Gold helmet rivets along brim
    c.px(9, brow_y - 1, gd_hi)
    c.px(22, brow_y - 1, gd_md)

    # Restore cream muzzle (in case face redraw touched top row)
    c.ellipse(16.5, 21.0, 4.3, 2.0, crm)
    c.hline(13, 20, 22, crm_sh)
    # Re-apply tabby cheek stripes
    c.hline(8, 9, 18, t_dk); c.hline(8, 9, 20, t_dk)
    c.hline(22, 23, 18, t_dk); c.hline(22, 23, 20, t_dk)

    # HUGE EXPRESSIVE EYES!
    if fierce:
        # Wide determined sparkling eyes under fierce V-angled eyebrows!
        for ex in (12, 20):
            c.rect(ex - 2, 16, ex + 1, 19, hx("#fffef7"))
            c.rect(ex - 1, 16, ex + 1, 18, INK)
            c.px(ex - 1, 16, hx("#ffffff"))  # Sharp determination glint
            c.px(ex + 1, 18, hx("#614038"))  # Warm iris rim
        # Heavy fierce V eyebrows!
        c.line(9, 15, 14, 17, INK)
        c.line(10, 14, 14, 16, t_dk)
        c.line(23, 15, 18, 17, INK)
        c.line(22, 14, 18, 16, t_dk)
        # Puffed rosy battle-blush cheeks!
        c.rect(8, 19, 10, 20, hx("#ff7d73"))
        c.px(9, 19, hx("#ffa89e"))
        c.rect(21, 19, 23, 20, hx("#ff7d73"))
        c.px(22, 19, hx("#ffa89e"))
        # Cute pink nose + puffed determined little shout/pout!
        c.hline(16, 17, 19, hx("#f26d85"))
        c.px(15, 21, INK)
        c.px(16, 20, INK)
        c.px(17, 20, INK)
        c.px(18, 21, INK)
        c.px(16, 21, hx("#e04a66"))
        c.px(17, 21, hx("#ffffff"))  # Tiny heroic fang!
        # Tiny gleaming knight sword tip held upright-right in foreground!
        for i in range(11):
            bx = 26
            by = 23 - i
            c.px(bx, by, s_lt)
            c.px(bx - 1, by, s_sp if i < 9 else s_lt)
            c.px(bx + 1, by, s_md if i < 8 else s_lt)
        c.px(26, 12, s_sp)
        c.px(26, 11, hx("#ffffff"))
        # Mini golden crossguard & grip near bottom-right
        c.hline(23, 28, 24, gd_md)
        c.hline(24, 27, 23, gd_hi)
        c.rect(25, 25, 26, 27, hx("#6b442a"))
        c.px(26, 28, gd_dk)
    else:
        # Huge round derpy sparkling wide eyes!
        for ex in (12, 20):
            c.ellipse(ex - 0.3, 17.2, 2.2, 2.3, hx("#fffef7"))
            c.rect(ex - 1, 16, ex + 1, 18, INK)
            c.px(ex - 1, 16, hx("#ffffff"))  # Big glossy star catchlight!
            c.px(ex + 1, 18, hx("#ffd6a8"))  # Warm lower eye sparkle
            c.hline(ex - 2, ex + 1, 15, INK_SOFT)
        # Cute round peach cheek blushes
        c.hline(8, 10, 19, hx("#ff9187"))
        c.hline(21, 23, 19, hx("#ff9187"))
        # Cute pink nose & crisp happy ':3' cat smile!
        c.hline(16, 17, 19, hx("#f57a92"))
        c.px(14, 20, INK_SOFT)
        c.px(15, 21, INK)
        c.px(16, 20, INK)
        c.px(17, 21, INK)
        c.px(18, 21, INK)
        c.px(19, 20, INK_SOFT)

    # Clip bust cleanly at y=28 so crisp dark outline rests along y=29 (matching frame bounds x=2..29, y=2..29)
    c.arr[29:, :] = 0
    for xx in range(32):
        if c.is_solid(xx, 28) and xx in range(7, 25):
            if 12 <= xx <= 20:
                c.px(xx, 28, crm_sh)
            elif xx <= 9 or xx >= 22:
                c.px(xx, 28, s_dk)
            else:
                c.px(xx, 28, t_dk)

    img = c.outlined(INK)
    if fierce:
        # Un-outlined crisp white/gold glint sparkle beside sword tip (pops on both dark & parchment!)
        arr = np.array(img, dtype=np.uint8)
        arr[8, 27] = gd_md
        arr[9, 27] = hx("#ffffff")
        arr[10, 26] = gd_md
        arr[10, 27] = hx("#ffffff")
        arr[10, 28] = gd_md
        arr[11, 27] = gd_hi
        return Image.fromarray(arr, mode="RGBA")
    return img


def draw_portrait_grandpa_biscuit() -> Image.Image:
    """Cozy warm-cream elder cat w/ fluffy white mustache, round golden spectacles & straw fisher hat."""
    c = PixelCanvas(32, 32)
    cr_hi = hx("#fff6e3")
    cr_lt = hx("#f2e3c4")
    cr_md = hx("#d9c39e")
    cr_dk = hx("#a8906b")
    wh = hx("#ffffff")
    wh_sh = hx("#d4dae3")
    st_sp = hx("#fff0b3")
    st_hi = hx("#f5cf73")
    st_md = hx("#c9933b")
    st_dk = hx("#875c1f")
    r_hi = hx("#e84c54")
    r_dk = hx("#96222d")
    vest_l = hx("#5d8049")
    vest_m = hx("#405e34")
    vest_d = hx("#283d23")
    gd_hi = hx("#fff299")
    gd_md = hx("#e0a024")
    gl = hx("#d4f0f5")

    # Cozy olive-green knitted fisher cardigan shoulders (y=24..28)
    c.ellipse_shaded(16, 27.5, 10.2, 4.4, vest_l, vest_m, vest_d, lx=-0.3, ly=-0.7)
    c.rect(6, 26, 25, 28, vest_m)
    c.hline(6, 25, 28, vest_d)
    # Ribbed sweater vertical texture + warm brown suspenders
    for sx in (8, 10, 21, 23):
        c.vline(sx, 25, 28, vest_d)
    c.vline(11, 24, 28, hx("#875632"))
    c.vline(20, 24, 28, hx("#875632"))
    # Fluffy elder white chest bib
    c.poly([(13, 24), (19, 24), (17, 28), (15, 28)], wh)
    c.vline(16, 26, 28, wh_sh)

    # Cozy warm-cream round elder cat face
    c.ellipse_shaded(16, 18.2, 8.6, 6.8, cr_hi, cr_lt, cr_md, lx=-0.3, ly=-0.6)
    c.hline(9, 22, 23, cr_dk)
    # Soft fluffy cheek fur tufts poking left & right
    c.poly([(6, 18), (9, 16), (9, 21)], cr_lt)
    c.px(6, 19, cr_hi)
    c.poly([(25, 18), (22, 16), (22, 21)], cr_md)
    # Gentle elder tabby cheek lines
    c.hline(8, 10, 17, cr_dk)
    c.hline(21, 23, 17, cr_dk)

    # Golden woven fisher STRAW HAT perched comfortably across top (x=3..28, y=3..13)
    c.ellipse_shaded(16, 7.6, 7.6, 4.0, st_sp, st_hi, st_md, lx=-0.35, ly=-0.7)
    c.rect(9, 7, 23, 10, st_hi)
    # Diagonal straw weave texture
    for y in range(4, 10):
        for x in range(10, 22):
            if (x + y) % 3 == 0 and c.is_solid(x, y):
                c.px(x, y, st_md)
    # Crimson ribbon hatband + tiny tucked fishing lure feather!
    c.hline(9, 23, 9, r_hi)
    c.hline(9, 23, 10, r_dk)
    c.line(21, 8, 24, 6, hx("#63c7cf"))
    c.px(24, 6, hx("#fff4a3"))
    # Wide arching cozy straw brim shading forehead!
    c.hline(5, 26, 10, st_hi)
    c.hline(3, 28, 11, st_sp)
    c.hline(3, 28, 12, st_hi)
    c.hline(4, 27, 13, st_md)
    c.hline(6, 25, 14, st_dk)
    for x in range(5, 27, 3):
        c.px(x, 12, st_md)
        c.px(x + 1, 13, st_dk)
    # Soft warm hat-brim cast shadow on upper forehead
    c.hline(9, 22, 14, cr_dk)

    # Cute bushy snow-white elder eyebrows!
    c.hline(9, 13, 15, wh)
    c.px(10, 14, wh)
    c.hline(18, 22, 15, wh)
    c.px(21, 14, wh)

    # Tiny round GOLDEN SPECTACLES + kindly smiling '^ ^' eyes!
    gd_dk = hx("#9e6312")
    for gx in (11, 20):
        # Round gold wire frame (5x5 hollow ring w/ crisp warm-bronze lower contrast)
        c.hline(gx - 1, gx + 1, 15, gd_md)
        c.hline(gx - 1, gx + 1, 19, gd_dk)
        c.vline(gx - 2, 16, 18, gd_md)
        c.vline(gx + 2, 16, 18, gd_dk)
        c.px(gx - 1, 15, gd_hi)
        # Soft tinted spectacle glass inside
        c.rect(gx - 1, 16, gx + 1, 18, gl)
        c.px(gx - 1, 16, wh)  # Glass glint!
        # Warm kindly crinkled happy '^' eyes!
        c.px(gx - 1, 18, INK)
        c.px(gx, 17, INK)
        c.px(gx + 1, 18, INK)
    # Gold nose bridge connecting glasses
    c.hline(14, 17, 17, gd_dk)
    c.hline(15, 16, 17, gd_hi)
    # Rosy grandpa cheeks
    c.px(8, 19, hx("#f29494"))
    c.px(23, 19, hx("#f29494"))

    # GLORIOUS FLUFFY WHITE HANDLEBAR MUSTACHE & WHISKERS + goatee beard!
    c.ellipse(16, 24.5, 2.8, 1.8, wh_sh)
    c.hline(15, 17, 24, wh)
    # Left mustache plume
    c.poly([(15, 20), (11, 20), (7, 22), (8, 24), (12, 23), (15, 22)], wh)
    c.hline(9, 14, 23, wh_sh)
    c.hline(8, 14, 24, hx("#8f7758"))  # Crisp warm shadow under mustache
    c.px(6, 22, wh)
    c.px(7, 21, wh)
    # Right mustache plume
    c.poly([(16, 20), (20, 20), (24, 22), (23, 24), (19, 23), (16, 22)], wh)
    c.hline(17, 22, 23, wh_sh)
    c.hline(17, 23, 24, hx("#8f7758"))
    c.px(25, 22, wh)
    c.px(24, 21, wh)
    # Subtle whisker curl notches + cozy dark center crease
    c.px(16, 22, hx("#786146"))
    c.px(15, 23, hx("#d96b7d"))  # Warm gentle smile peeking beneath mustache
    c.px(16, 23, hx("#d96b7d"))
    # Soft pink elder nose atop mustache
    c.hline(15, 16, 19, hx("#ed8594"))
    c.px(15, 20, hx("#b85466"))
    c.px(16, 20, hx("#b85466"))

    c.arr[29:, :] = 0
    c.hline(6, 25, 28, vest_d)
    c.hline(15, 17, 28, wh_sh)
    return c.outlined(INK)


def draw_portrait_baron_crow() -> Image.Image:
    """Pompous grumpy black crow bust w/ amber eye, beak smirk, Golden Sardine Crown & crimson collar."""
    c = PixelCanvas(32, 32)
    f_sp = hx("#7d739e")
    f_lt = hx("#524a6e")
    f_md = hx("#2d273d")
    f_dk = hx("#1d1829")
    cp_hi = hx("#f25059")
    cp_md = hx("#c42535")
    cp_dk = hx("#781322")
    erm = hx("#faf1de")
    erm_sh = hx("#d9ccb2")
    bk_sp = hx("#ffea94")
    bk_hi = hx("#ffc947")
    bk_md = hx("#e08b22")
    bk_dk = hx("#8f4a11")
    g_sp = hx("#fffbe0")
    g_hi = hx("#ffe26a")
    g_md = hx("#e09f24")
    g_dk = hx("#9c5f11")
    ruby = hx("#ff3b5c")
    aqua = hx("#45e0d0")

    # Dramatic high upturned royal crimson velvet cape collar behind head!
    c.poly([(5, 28), (6, 18), (11, 21), (22, 20), (28, 14), (27, 28)], cp_md)
    c.line(28, 14, 26, 27, cp_dk)
    c.line(27, 15, 22, 21, cp_hi)
    c.line(6, 19, 10, 22, cp_hi)
    # Inner dark collar lining & gold braid edge
    c.line(27, 14, 23, 19, g_hi)
    c.line(6, 18, 9, 21, g_md)

    # Broad regal crow chest & shoulders
    c.ellipse_shaded(17, 25.5, 8.8, 5.2, f_lt, f_md, f_dk, lx=-0.25, ly=-0.6)
    c.rect(9, 26, 25, 28, cp_md)
    c.hline(9, 25, 28, cp_dk)
    c.rect(12, 25, 22, 28, f_dk)
    # Fluffy white spotted ERMINE collar trim!
    c.ellipse(16.8, 24.8, 8.2, 2.3, erm)
    c.hline(10, 23, 26, erm_sh)
    for sx in (11, 15, 20, 23):
        c.px(sx, 25, INK)
    # Royal ruby & gold throat brooch clasp!
    c.rect(14, 25, 16, 27, g_hi)
    c.px(15, 26, ruby)
    c.px(14, 25, g_sp)

    # Pompous broad raven-indigo head (facing 3/4 LEFT!)
    c.ellipse_shaded(16.8, 16.5, 7.6, 6.8, f_lt, f_md, f_dk, spec=f_sp, lx=-0.2, ly=-0.7)
    # Ruffled spiky nape crown feathers sticking out right
    c.poly([(22, 13), (27, 11), (25, 15), (27, 17), (23, 18)], f_md)
    c.line(23, 13, 26, 11, f_lt)
    c.px(25, 16, f_lt)

    # Sharp hooked golden-orange beak sweeping LEFT w/ cocky smirk!
    c.poly([(11, 14), (3, 17), (4, 19), (12, 19)], bk_hi)
    c.line(10, 14, 4, 16, bk_sp)
    c.poly([(12, 19), (5, 19), (7, 21), (13, 21)], bk_md)
    c.hline(7, 12, 21, bk_dk)
    c.px(3, 18, bk_dk)  # Sharp hook tip
    # Cocky angled beak smirk line curling UP at corner!
    c.hline(5, 11, 19, INK)
    c.px(12, 18, INK)
    c.px(13, 17, INK_SOFT)
    c.px(9, 16, bk_dk)  # Nostril slit

    # Fierce furrowed glowing AMBER boss eye + gleaming gold monocle!
    c.rect(12, 13, 17, 17, hx("#ffea4d"))
    c.hline(12, 17, 17, hx("#ff9d2e"))
    c.rect(13, 14, 14, 16, INK)
    c.px(12, 15, hx("#ff3b3b"))  # Dramatic grumpy glint
    c.px(15, 14, hx("#ffffff"))
    # Heavy pompous diagonal angry brow overshadowing eye!
    c.poly([(10, 12), (18, 11), (18, 13), (11, 15)], f_dk)
    c.line(11, 12, 18, 11, f_sp)
    c.line(11, 14, 17, 13, INK)
    # Gold monocle lower rim + tiny dangling gold chain!
    c.hline(12, 17, 18, g_hi)
    c.px(18, 16, g_hi); c.px(18, 17, g_md)
    c.px(19, 19, g_md); c.px(20, 21, g_hi); c.px(20, 23, g_md)

    # GLEAMING GOLDEN SARDINE CROWN tilted jauntily on head (y=3..11)!
    c.poly([(9, 10), (22, 8), (23, 11), (10, 12)], g_hi)
    c.line(10, 12, 23, 11, g_dk)
    c.line(10, 11, 22, 10, g_md)
    # Forked golden sardine tail fin poking right!
    c.poly([(22, 9), (27, 5), (25, 9), (27, 11)], g_hi)
    c.px(27, 5, g_sp)
    # Sardine snout tip on left
    c.px(8, 10, g_hi); c.px(8, 11, g_md); c.px(10, 10, INK)
    # Three tall royal spires!
    for sx, sy, sh in [(11, 9, 5), (15, 9, 4), (19, 8, 4)]:
        c.rect(sx, sy - sh, sx + 1, sy, g_hi)
        c.px(sx, sy - sh, g_sp)
        c.px(sx + 1, sy - sh + 1, g_md)
    # Ruby center & aqua side jewels
    c.rect(14, 9, 16, 10, ruby)
    c.px(14, 9, hx("#ffb8c6"))
    c.px(12, 10, aqua)
    c.px(19, 9, aqua)

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_portrait_crown_emblem() -> Image.Image:
    """Ornate gleaming Golden Sardine Crown resting on a royal crimson velvet cushion + sparkles!"""
    c = PixelCanvas(32, 32)
    cp_sp = hx("#ff7582")
    cp_hi = hx("#e83c4c")
    cp_md = hx("#b51f32")
    cp_dk = hx("#701022")
    cp_dp = hx("#470816")
    g_sp = hx("#fffde0")
    g_hi = hx("#ffe566")
    g_md = hx("#e39b1e")
    g_dk = hx("#995b0d")
    ruby = hx("#ff2e54")
    ruby_h = hx("#ffc2cf")
    aqua = hx("#45e8d8")

    # Plump royal crimson velvet cushion (x=4..27, y=17..27)
    c.ellipse_shaded(16, 22.8, 11.4, 5.2, cp_hi, cp_md, cp_dk, spec=cp_sp, lx=-0.35, ly=-0.65)
    c.hline(7, 25, 27, cp_dp)
    # Soft central indented shadow where the heavy gold crown rests!
    c.ellipse(16, 20.0, 7.6, 2.0, cp_dk)
    c.hline(10, 22, 20, cp_dp)
    # Velvet pleat crease highlights
    c.line(8, 22, 11, 25, cp_hi)
    c.line(24, 22, 21, 25, cp_dk)
    # Braided golden piping cord across cushion rim!
    for x in range(6, 27):
        yy = 24 + (1 if 10 <= x <= 22 else 0)
        c.px(x, yy, g_hi if x % 2 == 0 else g_md)
    # Ornate plump GOLDEN TASSELS on all 4 corners!
    for tx, ty in [(4, 23), (27, 23), (7, 26), (24, 26)]:
        c.rect(tx - 1, ty, tx + 1, ty + 2, g_md)
        c.px(tx, ty, g_sp)
        c.px(tx - 1, ty + 2, g_dk)

    # ORNATE LARGE GOLDEN SARDINE CROWN resting proudly at center (x=4..27, y=6..20)!
    # Lush forked golden sardine tail fin arcing up-left
    c.poly([(9, 15), (4, 9), (7, 14), (4, 19)], g_hi)
    c.line(4, 9, 8, 14, g_sp)
    c.line(5, 18, 9, 16, g_dk)
    c.px(6, 11, g_md)
    # Sweeping thick arched royal gold band
    c.rect(9, 13, 24, 19, g_hi)
    c.hline(9, 24, 13, g_sp)
    c.hline(9, 24, 14, g_hi)
    c.hline(9, 24, 18, g_md)
    c.hline(10, 23, 19, g_dk)
    # Subtle golden scale shimmer dither
    for sy in (15, 17):
        for sx in range(10, 23, 3):
            c.px(sx + (sy % 2), sy, g_md)
    # Sculpted curved golden sardine head / snout on right!
    c.poly([(23, 12), (27, 15), (27, 17), (23, 19)], g_hi)
    c.px(25, 14, g_sp)
    c.px(26, 17, g_dk)
    c.px(24, 15, aqua)  # Jeweled sardine eye!
    c.px(24, 16, INK)
    c.px(26, 16, g_dk)  # Cute crown-sardine smile
    # FIVE soaring royal dorsal crown spires topped with bright pearl-gold orbs!
    spires = [(10, 9), (13, 8), (16, 6), (19, 8), (22, 9)]
    for sx, top_y in spires:
        w_s = 2 if sx == 16 else 1
        c.poly([(sx - w_s, 13), (sx, top_y), (sx + w_s, 13)], g_hi)
        c.line(sx - w_s, 13, sx, top_y, g_sp)
        c.line(sx + 1, top_y + 2, sx + w_s, 13, g_md)
        c.px(sx, top_y - 1, g_sp)  # Tiny crown finial orb!
    # Bold faceted central RUBY + flanking AQUA jewels!
    c.rect(14, 14, 18, 17, g_dk)
    c.rect(15, 15, 17, 16, ruby)
    c.px(15, 15, ruby_h)
    c.px(16, 14, ruby_h)
    for jx in (11, 21):
        c.rect(jx, 15, jx + 1, 16, aqua)
        c.px(jx, 15, hx("#d6fff9"))

    img = c.outlined(INK)
    # Pure un-outlined twinkling storybook star sparkles around the relic (gold rim reads on parchment too!)
    arr = np.array(img, dtype=np.uint8)
    for sx, sy, big in [(6, 5, True), (25, 5, True), (16, 2, False), (28, 11, False)]:
        arr[sy, sx] = hx("#ffffff")
        if big:
            for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                arr[sy + oy, sx + ox] = g_md
            if sy - 2 >= 2:
                arr[sy - 2, sx] = g_hi
            if sy + 2 < 30:
                arr[sy + 2, sx] = g_hi
        else:
            arr[sy, sx - 1] = g_md
            arr[sy, sx + 1] = g_md
    return Image.fromarray(arr, mode="RGBA")


def draw_portrait_sesame() -> Image.Image:
    """Dramatic tuxedo black-and-white cat w/ confident grin & red pirate/ninja headband!"""
    c = PixelCanvas(32, 32)
    ch_sp = hx("#697087")
    ch_lt = hx("#4b5063")
    ch_md = hx("#2e313d")
    ch_dk = hx("#1f222d")
    wh = hx("#f7f6f2")
    wh_sh = hx("#cfd4de")
    r_sp = hx("#ff8085")
    r_hi = hx("#e8414a")
    r_md = hx("#b82330")
    r_dk = hx("#7a1420")
    ear_in = hx("#d98b9a")

    # Dapper tuxedo shoulders & snowy chest bib (y=24..28)
    c.ellipse_shaded(16.5, 27.5, 9.6, 4.2, ch_lt, ch_md, ch_dk, lx=-0.3, ly=-0.7)
    c.rect(7, 26, 25, 28, ch_md)
    c.hline(7, 25, 28, ch_dk)
    c.poly([(13, 24), (20, 24), (18, 28), (15, 28)], wh)
    c.hline(15, 18, 28, wh_sh)
    # Crisp dashing red bowtie at throat!
    c.rect(14, 24, 15, 26, r_hi)
    c.rect(18, 24, 19, 26, r_md)
    c.rect(16, 25, 17, 25, r_dk)
    c.px(14, 24, r_sp)
    c.px(16, 24, hx("#ffe566"))  # Tiny gold tie-pin glint!

    # Fluttering dramatic ninja/pirate crimson headband tails sweeping LEFT (kept inside x>=3 for outline x>=2!)
    c.poly([(9, 12), (5, 10), (3, 12), (6, 13), (9, 13)], r_hi)
    c.line(4, 11, 7, 11, r_sp)
    c.poly([(9, 13), (5, 16), (4, 18), (6, 18), (9, 15)], r_md)
    c.line(5, 18, 8, 15, r_dk)

    # Tall pointed tuxedo ears poking cleanly above headband (y=4..10)
    c.poly([(8, 11), (10, 4), (14, 10)], ch_md)
    c.line(10, 4, 8, 10, ch_lt)
    c.poly([(10, 9), (10, 6), (12, 9)], ear_in)
    c.poly([(19, 10), (23, 4), (25, 11)], ch_md)
    c.line(23, 4, 20, 9, ch_lt)
    c.poly([(21, 9), (23, 6), (23, 9)], ear_in)

    # Sleek round charcoal tuxedo cat head
    c.ellipse_shaded(16.8, 17.0, 8.6, 7.2, ch_lt, ch_md, ch_dk, spec=ch_sp, lx=-0.35, ly=-0.65)
    c.hline(10, 23, 23, ch_dk)
    # Iconic inverted-V snowy white tuxedo muzzle (separated below eyes cleanly!)
    c.poly([(10, 22), (16.5, 18), (24, 22), (22, 23), (12, 23)], wh)
    c.ellipse(17, 21.5, 5.2, 2.2, wh)
    c.hline(12, 22, 23, wh_sh)
    # Fluffy little white cheek tufts
    c.px(9, 20, ch_lt); c.px(25, 20, ch_dk)

    # BOLD RED PIRATE / NINJA HEADBAND wrapping forehead (y=9..13)!
    c.rect(8, 10, 25, 13, r_md)
    c.hline(9, 24, 9, r_hi)
    c.hline(8, 21, 10, r_hi)
    c.hline(9, 17, 9, r_sp)
    c.hline(8, 25, 13, r_dk)
    # Headband knot on left temple
    c.rect(7, 11, 9, 13, r_hi)
    c.px(8, 12, r_dk)
    # Crisp gleaming silver ninja forehead crest plate w/ tiny fish mark!
    c.rect(14, 10, 20, 12, hx("#c8d2dc"))
    c.hline(14, 19, 10, hx("#f2f7fa"))
    c.hline(14, 20, 12, hx("#6e7d91"))
    c.hline(16, 18, 11, INK_SOFT)
    c.px(15, 11, hx("#e03c45"))

    # Confident suave half-lidded bright eyes (one raised dramatic eyebrow!)
    for ex, raised in [(13, False), (21, True)]:
        c.rect(ex - 2, 15, ex + 1, 18, hx("#fffef7"))
        c.rect(ex - 1, 16, ex + 1, 18, INK)
        c.px(ex - 1, 16, hx("#ffffff"))
        c.px(ex + 1, 17, hx("#69c9ff"))  # Dramatic cool blue-steel glint!
        # Confident slanted upper eyelid
        if raised:
            c.hline(ex - 2, ex + 1, 15, ch_md)
            c.px(ex + 1, 14, wh)
        else:
            c.hline(ex - 2, ex + 1, 15, ch_dk)
            c.px(ex, 16, ch_dk)
            c.hline(ex - 2, ex, 14, wh)

    # Crisp cute pink nose & confident asymmetrical SMIRK w/ tiny fang!
    c.hline(16, 18, 19, hx("#f58298"))
    c.line(15, 21, 20, 21, INK)
    c.px(21, 20, INK)  # Cheeky upward smirk corner!
    c.px(20, 22, wh)   # Tiny white grin highlight
    c.px(19, 22, hx("#d4576e"))
    c.px(14, 21, wh_sh)

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_portrait_matcha() -> Image.Image:
    """Cozy calico cat blinking happily w/ wizard hat rim & tiny steaming green teacup!"""
    c = PixelCanvas(32, 32)
    cr_hi = hx("#fff9ed")
    cr_lt = hx("#f5e8cf")
    cr_md = hx("#decba8")
    cr_dk = hx("#b8a17e")
    gn_hi = hx("#f8a64d")
    gn_md = hx("#d9712b")
    ol_hi = hx("#6e5940")
    ol_md = hx("#4a3b2a")
    w_sp = hx("#8f7cd1")
    w_hi = hx("#6b59a8")
    w_md = hx("#4b3d78")
    w_dk = hx("#2e2252")
    gd_hi = hx("#fff4a3")
    gd_md = hx("#f2c23d")
    cup_l = hx("#8fd16b")
    cup_m = hx("#589643")
    cup_d = hx("#33612b")

    # Cozy indigo wizard cloak shoulders (y=24..28)
    c.ellipse_shaded(14, 27.5, 9.2, 4.2, w_hi, w_md, w_dk, lx=-0.3, ly=-0.7)
    c.rect(5, 26, 23, 28, w_md)
    c.hline(5, 23, 28, w_dk)
    c.line(9, 24, 13, 28, gd_md)
    c.line(19, 24, 15, 28, gd_md)
    c.ellipse(14, 25.5, 3.2, 1.8, cr_hi)

    # Cozy round calico cat face (shifted slightly left so teacup shines cleanly on right!)
    c.ellipse_shaded(14, 18.2, 8.2, 6.4, cr_hi, cr_lt, cr_md, lx=-0.3, ly=-0.65)
    c.hline(8, 20, 23, cr_dk)
    # Bold calico ginger patch on left forehead/cheek
    c.ellipse(8.5, 16.5, 3.3, 3.4, gn_hi)
    c.ellipse(7.5, 18.5, 2.2, 2.2, gn_md)
    # Cozy olive-brown calico patch on right cheek/temple
    c.ellipse(19.5, 16.0, 2.8, 2.8, ol_hi)
    c.px(21, 17, ol_md); c.px(20, 18, ol_md)
    # Re-trim clean face silhouette
    c.px(6, 14, TRANSPARENT)

    # Dramatic tilted INDIGO WIZARD HAT peak & wide starry rim across top (y=3..13)!
    c.poly([(7, 11), (10, 5), (16, 3), (22, 11)], w_md)
    c.poly([(11, 6), (5, 3), (3, 6), (8, 7)], w_md)
    c.line(5, 3, 15, 4, w_hi)
    c.line(9, 6, 12, 10, w_hi)
    c.px(14, 4, w_sp)
    c.line(17, 5, 21, 10, w_dk)
    # Wide gently arching wizard hat brim
    c.hline(4, 25, 11, w_md)
    c.hline(3, 26, 12, w_hi)
    c.hline(4, 25, 13, w_dk)
    c.hline(5, 14, 12, w_sp)
    # Golden star buckle band!
    c.hline(7, 21, 10, gd_md)
    c.px(14, 9, gd_hi)
    c.hline(13, 15, 10, gd_hi)
    c.px(14, 10, hx("#ffffff"))
    c.px(14, 11, gd_md)
    c.px(9, 7, gd_hi)  # Tiny star motif on hat cone!

    # Cozy happy BLINKING curved '^ ^' eyes!
    for ex in (10, 18):
        c.px(ex - 2, 18, INK)
        c.px(ex - 1, 17, INK)
        c.px(ex, 17, INK)
        c.px(ex + 1, 18, INK)
        # Soft rosy blush directly underneath!
        c.hline(ex - 2, ex, 19, hx("#ff99ad"))
    # Sweet pink nose & cozy happy ':3' tea-sipping cat smile!
    c.hline(13, 14, 19, hx("#f07d94"))
    c.px(11, 20, INK_SOFT)
    c.px(12, 21, INK)
    c.px(13, 21, INK)
    c.px(14, 20, INK_SOFT)
    c.px(15, 21, INK)
    c.px(16, 20, INK_SOFT)

    # Cute tiny ceramic GREEN MATCHA TEACUP held in bottom-right (x=20..28, y=21..28)!
    c.rect(21, 22, 27, 27, cup_m)
    c.rect(21, 22, 23, 26, cup_l)
    c.vline(27, 22, 27, cup_d)
    c.hline(22, 26, 28, cup_d)
    # Cream porcelain lip + frothy vibrant matcha green tea inside!
    c.hline(21, 27, 21, hx("#f7f2e4"))
    c.hline(22, 26, 22, hx("#a9eb67"))
    c.px(23, 22, hx("#e0ffb8"))
    # Tiny cream stripe motif on cup
    c.hline(22, 26, 25, hx("#d6ebc2"))
    # Cute cup handle on right
    c.px(28, 23, cup_m); c.px(28, 24, cup_m); c.px(28, 25, cup_d)
    # Matcha's little cream paw hugging cup bottom-left!
    c.rect(18, 25, 21, 27, cr_hi)
    c.hline(19, 21, 27, cr_dk)

    c.arr[29:, :] = 0
    img = c.outlined(INK)
    # Delicate curling matcha steam wisps (soft mint-sage tint + white highlight so readable on parchment too!)
    arr = np.array(img, dtype=np.uint8)
    st_w = hx("#ffffff")
    st_c = hx("#a9c99f")
    for sx, sy, col in [
        (23, 19, st_w), (22, 18, st_c), (23, 17, st_w), (24, 16, st_c), (23, 15, st_c),
        (26, 19, st_c), (27, 18, st_w), (26, 17, st_c), (25, 16, st_c),
    ]:
        arr[sy, sx] = col
    return Image.fromarray(arr, mode="RGBA")


def draw_portrait_cloud() -> Image.Image:
    """Aloof fluffy cream/seal-point Siamese peeking out of a brown cardboard box top!"""
    c = PixelCanvas(32, 32)
    iv_sp = hx("#fffbf2")
    iv_lt = hx("#f2eadc")
    iv_md = hx("#dbd0bc")
    iv_dk = hx("#b5a58d")
    pt_lt = hx("#75594d")
    pt_md = hx("#523c33")
    pt_dk = hx("#362620")
    bl_hi = hx("#b8f1ff")
    bl_md = hx("#59c5eb")
    bl_dk = hx("#1f4d78")
    bx_hi = hx("#e8be8b")
    bx_lt = hx("#cfa069")
    bx_md = hx("#b5814c")
    bx_dk = hx("#855730")
    bx_dp = hx("#59371d")
    tape = hx("#f5e3be")

    # Tall regal dark-cocoa Siamese ears (y=3..11)
    c.poly([(7, 12), (8, 3), (14, 10)], pt_md)
    c.line(8, 3, 7, 11, pt_lt)
    c.poly([(9, 10), (9, 6), (12, 10)], pt_dk)
    c.poly([(18, 10), (24, 3), (25, 12)], pt_md)
    c.line(24, 3, 19, 9, pt_lt)
    c.poly([(20, 10), (23, 6), (23, 10)], pt_dk)

    # Dark inner shadow interior of cardboard box behind neck
    c.rect(6, 18, 25, 22, bx_dp)

    # Fluffy ivory-cream Siamese head & cheek ruffs peeking right above box rim!
    c.ellipse_shaded(16, 14.5, 8.6, 6.2, iv_sp, iv_lt, iv_md, lx=-0.3, ly=-0.65)
    # Fluffy cheek fur spikes
    c.poly([(6, 16), (9, 13), (9, 18)], iv_lt)
    c.px(6, 15, iv_sp)
    c.poly([(26, 16), (23, 13), (23, 18)], iv_md)
    c.rect(10, 18, 22, 20, iv_md)
    # Tiny fluffy ivory tuft on crown
    c.px(15, 8, iv_sp); c.px(16, 8, iv_lt)

    # Velvety dark cocoa Siamese oval face mask!
    c.ellipse_shaded(16, 15.2, 5.8, 3.6, pt_lt, pt_md, pt_dk, lx=-0.2, ly=-0.5)
    c.hline(12, 20, 12, pt_lt)

    # ALOOF half-lidded icy sky-blue Siamese eyes (peak unbothered cat energy!)
    for ex in (12, 20):
        c.rect(ex - 2, 13, ex + 1, 16, bl_hi)
        c.hline(ex - 2, ex + 1, 16, bl_md)
        c.rect(ex - 1, 14, ex, 16, bl_dk)
        c.px(ex - 1, 14, hx("#ffffff"))  # Cool pinpoint gleam
        # Heavy flat unimpressed upper eyelid!
        c.hline(ex - 2, ex + 1, 13, INK)
        c.hline(ex - 2, ex + 1, 14, pt_dk)
        c.px(ex - 2, 14, bl_hi)
        c.px(ex + 1, 14, bl_md)
    # Tiny cocoa nose & aloof flat mouth
    c.hline(15, 16, 17, hx("#291c18"))
    c.hline(14, 17, 18, pt_dk)
    c.px(15, 18, hx("#d6a39a"))

    # Corrugated BROWN CARDBOARD BOX front filling lower third (x=5..26, y=20..28)!
    c.rect(6, 20, 25, 28, bx_md)
    c.rect(6, 20, 10, 28, bx_lt)
    c.hline(6, 25, 20, bx_hi)  # Crisp bright top rim
    c.hline(6, 25, 21, bx_lt)
    c.hline(6, 25, 28, bx_dk)
    c.vline(25, 20, 28, bx_dk)
    # Flared open angled cardboard side flaps (kept inside x=3..28 so outline lands strictly on x=2..29!)
    c.poly([(6, 20), (3, 22), (4, 25), (6, 24)], bx_hi)
    c.line(3, 22, 6, 20, hx("#f5d7a8"))
    c.hline(4, 6, 24, bx_dk)
    c.poly([(25, 20), (28, 22), (27, 25), (25, 24)], bx_dk)
    c.line(25, 20, 28, 22, bx_lt)
    # Glossy tan packing tape strip down center seam
    c.rect(14, 21, 17, 25, tape)
    c.hline(14, 17, 25, hx("#d4bc8c"))
    c.vline(15, 21, 24, hx("#fff5de"))
    # Subtle corrugated cardboard lines & tiny red 'CAT/FISH' stamp doodle!
    c.hline(8, 23, 27, bx_dk)
    c.px(19, 25, hx("#c94242")); c.px(20, 24, hx("#c94242"))
    c.px(21, 25, hx("#c94242")); c.px(22, 25, hx("#c94242"))
    c.px(23, 24, hx("#c94242")); c.px(23, 25, hx("#c94242"))

    # TWO ADORABLE DARK-COCOA PAWS draped over the top rim of the cardboard box!
    for px0 in (9, 19):
        c.rect(px0, 19, px0 + 3, 21, pt_md)
        c.hline(px0, px0 + 3, 19, pt_lt)
        c.hline(px0, px0 + 3, 22, bx_dp)  # Tiny shadow under paw
        c.px(px0 + 1, 21, pt_dk)          # Toe notch!
        c.px(px0 + 2, 21, pt_dk)

    return c.outlined(INK)


def build_portraits_sheet() -> Image.Image:
    """256 x 32 (32x32, 8 cols x 1 row) crisp dark-outlined storybook dialogue portraits."""
    sheet = Image.new("RGBA", (256, 32), TRANSPARENT)
    frames = [
        draw_portrait_mochi(fierce=False),
        draw_portrait_mochi(fierce=True),
        draw_portrait_grandpa_biscuit(),
        draw_portrait_baron_crow(),
        draw_portrait_crown_emblem(),
        draw_portrait_sesame(),
        draw_portrait_matcha(),
        draw_portrait_cloud(),
    ]
    for col, frame in enumerate(frames):
        paste_frame(sheet, frame, col, 0, 32, 32)
    return sheet


# =============================================================================
# 24. CURSOR PAW — 16 x 16
# Cute crisp dark-outlined cream/peach cat-paw arrow cursor pointing top-left (1,1)
# =============================================================================
def build_cursor_paw() -> Image.Image:
    """16 x 16 cute cream/peach pixel cat-paw arrow cursor pointing top-left (1,1) w/ pink toe-beans."""
    pal = {
        "k": INK,
        "w": hx("#fffbf2"),   # Bright cream top-left specular / claw pointer tip
        "c": hx("#fce4c4"),   # Warm cream-peach lit fur
        "m": hx("#f0bf8e"),   # Cozy peach midtone fur
        "d": hx("#c48656"),   # Warm toasted lower-right shade
        "p": hx("#ffa8c0"),   # Pink toe-bean highlight
        "P": hx("#eb547d"),   # Vivid rosy pink toe-bean pad
        "r": hx("#a82c50"),   # Crisp deep-rose toe-bean shadow
    }
    # Diagonal cat-paw arrow: sharp top-left pointer tip at (1,1), 3 rounded paw-toes & distinct pink toe-beans!
    rows = [
        "................",
        ".kk.............",
        ".kwkk...........",
        ".kwwckk.........",
        ".kwwccckkkk.....",
        "..kwcPccwcck....",
        "..kcPrccPPck....",
        "..kcccccrccmk...",
        ".kkwcccpPccmk...",
        ".kccPPcpPPmdk...",
        ".kccPrcPPrmdk...",
        "..kmmmcrrmddk...",
        "...kkkmmmmddk...",
        "......kkmdddk...",
        "........kkkk....",
        "................",
    ]
    c = PixelCanvas(16, 16)
    c.bitmap(0, 0, rows, pal)
    return c.to_image()


# =============================================================================
# 25. GARDEN DECOR SHEET — 256 x 32 (32x32, 8 cols x 1 row, grounded at y=29)
# 0:cushion, 1:lantern, 2:fish_shrine, 3:campfire,
# 4:scratch_post, 5:wood_bench, 6:sakura_tree, 7:cardboard_fort
# =============================================================================
def draw_decor_cushion() -> Image.Image:
    """Plump crimson-and-gold quilted velvet cat pillow w/ 4 golden corner tassels & stitched fish."""
    c = PixelCanvas(32, 32)
    v_sp = hx("#ff7a88")
    v_hi = hx("#e03c45")
    v_md = hx("#ad2132")
    v_dk = hx("#6e1121")
    v_dp = hx("#470a16")
    g_sp = hx("#fff9c7")
    g_hi = hx("#ffe26a")
    g_md = hx("#d9951e")
    g_dk = hx("#8f590e")

    # Back corner golden tassels (drawn behind cushion body)
    for tx in (5, 26):
        c.rect(tx - 1, 15, tx + 1, 17, g_md)
        c.px(tx, 15, g_sp)

    # Plump lower pillow skirt resting on y=27..28 (outline touches y=29!)
    c.ellipse_shaded(15.5, 23.0, 11.4, 5.2, v_hi, v_md, v_dk, lx=-0.3, ly=-0.6)
    c.hline(7, 24, 28, v_dp)
    # Upper quilted plush top cushion dome (2.5D top-down angle!)
    c.ellipse_shaded(15.5, 20.6, 11.0, 4.9, v_hi, v_md, v_dk, spec=v_sp, lx=-0.35, ly=-0.7)
    # Braided golden piping cord along cushion equator seam
    for x in range(5, 27):
        nx = (x - 15.5) / 11.2
        yy = int(round(22.2 + 3.2 * math.sqrt(max(0.0, 1.0 - nx * nx))))
        c.px(x, min(26, yy), g_hi if (x % 2 == 0) else g_md)

    # Soft tufted quilt rim crease & gently sunken cozy center sleeping dip
    c.ellipse(15.5, 20.4, 7.6, 2.9, v_md)
    c.ellipse(15.5, 20.8, 6.2, 2.1, v_dk)
    c.ellipse(15.5, 20.2, 5.6, 1.8, v_md)
    # Radial subtle quilt stitch dimples around outer puff
    for qx, qy in [(8, 18), (23, 18), (9, 23), (22, 23), (15, 16), (16, 16)]:
        c.px(qx, qy, v_dk)
        c.px(qx, qy - 1, v_sp if qy < 20 else v_hi)

    # Cute embroidered golden pixel FISH motif stitched right in center!
    c.hline(13, 18, 20, g_hi)
    c.hline(14, 17, 19, g_sp)
    c.hline(14, 17, 21, g_md)
    c.px(11, 19, g_hi); c.px(12, 20, g_hi); c.px(11, 21, g_md)  # Tail fin
    c.px(19, 20, g_hi)                                          # Nose
    c.px(17, 20, v_dp)                                          # Tiny fish eye!

    # Front corner golden tassels resting at y=26..28!
    for tx, ty in [(5, 25), (26, 25)]:
        c.rect(tx - 1, ty, tx + 1, ty + 2, g_md)
        c.px(tx, ty, g_sp)
        c.px(tx - 1, ty + 1, g_hi)
        c.px(tx + 1, ty + 2, g_dk)

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_decor_lantern() -> Image.Image:
    """Cozy carved wood woodland garden post lantern w/ moss-touched roof & warm amber paper window."""
    c = PixelCanvas(32, 32)
    w_hi = hx("#b57c4b")
    w_md = hx("#825230")
    w_dk = hx("#54331d")
    w_dp = hx("#331d12")
    s_hi = hx("#929e9c")
    s_md = hx("#667070")
    s_dk = hx("#40484c")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    m_dk = hx("#46612d")
    rf_hi = hx("#8f5f47")
    rf_md = hx("#633e2f")
    rf_dk = hx("#3b231d")
    gl_sp = hx("#fffde3")
    gl_hi = hx("#ffe47a")
    gl_md = hx("#f29d38")
    gl_dk = hx("#c96b22")

    # Stepped mossy granite pedestal footing grounded cleanly at y=28 (outline y=29)
    c.rect(10, 26, 21, 28, s_md)
    c.hline(10, 21, 26, s_hi)
    c.hline(10, 21, 28, s_dk)
    c.vline(21, 26, 28, s_dk)
    c.rect(12, 24, 19, 26, s_md)
    c.hline(12, 19, 24, s_hi)
    # Clinging base moss flecks
    c.hline(10, 12, 27, m_md); c.px(11, 26, m_hi)
    c.hline(19, 21, 27, m_dk); c.px(20, 26, m_md)

    # Sturdy carved vertical oak post (x=14..17, y=16..24)
    c.rect(14, 16, 17, 24, w_md)
    c.vline(14, 16, 24, w_hi)
    c.vline(17, 16, 24, w_dk)
    c.px(15, 19, w_dk); c.px(16, 22, w_hi)
    # Decorative curved support brackets beneath lantern deck
    c.line(12, 16, 14, 18, w_dk)
    c.line(19, 16, 17, 18, w_dp)

    # Lantern wooden deck tray (x=9..22, y=15..16)
    c.rect(9, 15, 22, 16, w_md)
    c.hline(9, 22, 15, w_hi)
    c.hline(10, 21, 16, w_dp)

    # Cozy lantern box chamber w/ GLOWING WARM AMBER SHOJI PAPER WINDOW (x=10..21, y=9..15)!
    c.rect(10, 9, 21, 14, w_dk)
    c.rect(11, 10, 20, 14, gl_dk)
    c.rect(12, 10, 19, 14, gl_md)
    c.rect(13, 10, 18, 13, gl_hi)
    c.rect(14, 11, 17, 12, gl_sp)  # Bright inner warm candle flame glow!
    c.px(15, 11, hx("#ffffff"))
    # Crisp dark carved lattice crossbars & outer corner timber posts
    c.vline(11, 9, 14, w_hi)
    c.vline(20, 9, 14, w_dp)
    c.vline(14, 10, 14, w_dk)
    c.vline(17, 10, 14, w_dk)
    c.hline(12, 19, 12, w_md)
    # Keep candle core peeking extra bright through center pane!
    c.rect(15, 11, 16, 13, gl_hi)
    c.px(15, 11, gl_sp); c.px(16, 12, gl_sp)

    # Flared upturned Japanese/woodland pitched cedar roof (x=6..25, y=4..10)!
    c.poly([(6, 9), (15, 4), (16, 4), (25, 9), (24, 10), (7, 10)], rf_md)
    c.line(7, 9, 15, 4, rf_hi)
    c.line(8, 9, 15, 5, rf_hi)
    c.line(16, 4, 24, 9, rf_dk)
    # Upturned eave tips
    c.px(5, 8, rf_hi); c.px(6, 9, rf_md)
    c.px(26, 8, rf_dk); c.px(25, 9, rf_dk)
    c.hline(6, 25, 9, rf_dk)
    # Roof shingle stripes
    for sx in (11, 14, 18, 21):
        c.px(sx, 7, rf_dk)
        c.px(sx - 1, 8, rf_hi if sx < 16 else rf_dk)
    # Cute top finial lotus-bud orb
    c.rect(15, 2, 16, 4, w_md)
    c.px(15, 2, w_hi)
    # Draping olive moss patch touching the pitched roof!
    for mx, my, mc in [
        (18, 5, m_hi), (19, 6, m_hi), (20, 6, m_md), (21, 7, m_md), (22, 8, m_dk),
        (19, 7, m_md), (20, 7, m_dk), (11, 7, m_md), (10, 8, m_hi),
    ]:
        c.px(mx, my, mc)

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_decor_fish_shrine() -> Image.Image:
    """Adorable mossy granite mini cat-ear shrine holding a golden sardine offering + red cloth bow!"""
    c = PixelCanvas(32, 32)
    s_sp = hx("#b0bab8")
    s_hi = hx("#8f9b99")
    s_md = hx("#657070")
    s_dk = hx("#434c50")
    s_dp = hx("#2b3238")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    m_dk = hx("#46612d")
    r_hi = hx("#ff5e68")
    r_md = hx("#d42c39")
    r_dk = hx("#871925")
    g_sp = hx("#fffde0")
    g_hi = hx("#ffe566")
    g_md = hx("#e39b1e")
    g_dk = hx("#9c5d0c")

    # Stepped granite foundation plinth resting at y=28 (outline y=29)
    c.rect(6, 26, 25, 28, s_md)
    c.hline(6, 25, 26, s_hi)
    c.hline(6, 25, 28, s_dp)
    c.rect(8, 23, 23, 26, s_md)
    c.hline(8, 23, 23, s_sp)
    c.vline(23, 23, 26, s_dk)
    # Stone crack line on base
    c.px(12, 27, s_dp); c.px(13, 28, s_dp)

    # Main carved stone shrine body (x=9..22, y=11..23)
    c.rect(9, 11, 22, 23, s_md)
    c.rect(9, 11, 11, 23, s_hi)
    c.rect(20, 11, 22, 23, s_dk)
    # Deep recessed arched shrine alcove niche
    c.rect(11, 14, 20, 22, hx("#221c29"))
    c.ellipse(15.5, 14.5, 4.5, 2.2, hx("#221c29"))
    # Warm subtle inner glow behind golden sardine relic!
    c.ellipse(15.5, 17.8, 3.6, 2.2, hx("#3d2d3b"))
    # Tiny dark-wood offering stand inside alcove
    c.hline(12, 19, 21, hx("#875632"))
    c.hline(13, 18, 22, hx("#54331d"))
    c.px(13, 20, hx("#b57a4a")); c.px(18, 20, hx("#b57a4a"))

    # TINY GLEAMING GOLDEN SARDINE OFFERING perched inside the niche!
    c.hline(14, 18, 17, g_sp)
    c.hline(13, 19, 18, g_hi)
    c.hline(14, 18, 19, g_md)
    c.px(12, 17, g_hi); c.px(12, 19, g_md)  # Forked golden tail
    c.px(18, 18, INK)                       # Tiny sardine eye!

    # Carved granite shrine roof w/ TWO ADORABLE STONE CAT EARS on top (y=3..11)!
    # Left & right sculpted stone cat ears
    c.poly([(8, 9), (10, 3), (14, 8)], s_hi)
    c.poly([(10, 8), (10, 5), (12, 8)], s_dk)
    c.poly([(17, 8), (21, 3), (23, 9)], s_md)
    c.line(21, 3, 18, 8, s_hi)
    c.poly([(19, 8), (21, 5), (21, 8)], s_dp)
    # Rounded gable roof eaves
    c.poly([(6, 11), (10, 7), (21, 7), (25, 11)], s_md)
    c.hline(10, 21, 7, s_sp)
    c.hline(8, 22, 8, s_hi)
    c.hline(6, 25, 11, s_dp)
    c.hline(7, 24, 10, s_dk)

    # Draping olive moss cushions across roof & plinth!
    for mx, my, mc in [
        (7, 10, m_hi), (8, 9, m_hi), (9, 9, m_md), (8, 10, m_dk),
        (19, 7, m_hi), (20, 7, m_hi), (21, 8, m_md), (22, 9, m_md), (23, 10, m_dk),
        (6, 26, m_hi), (7, 27, m_md), (8, 27, m_dk), (23, 25, m_hi), (24, 26, m_md),
    ]:
        c.px(mx, my, mc)

    # Festive RED CLOTH SHIMENAWA RIBBON & BOW tied across brow w/ mini gold bell!
    c.hline(9, 22, 12, r_md)
    c.hline(9, 17, 12, r_hi)
    # Cute bow loops & hanging tails centered at x=15..16
    c.rect(13, 11, 14, 13, r_hi)
    c.rect(17, 11, 18, 13, r_md)
    c.px(13, 13, r_dk); c.px(18, 13, r_dk)
    c.rect(15, 12, 16, 13, g_hi)  # Tiny golden shrine bell!
    c.px(15, 12, g_sp)
    c.px(14, 14, r_md); c.px(17, 14, r_dk)  # Hanging cloth tails

    img = c.outlined(INK)
    # Crisp un-outlined gold twinkle above offering!
    arr = np.array(img, dtype=np.uint8)
    arr[15, 16] = hx("#ffffff")
    arr[15, 15] = g_hi
    return Image.fromarray(arr, mode="RGBA")


def draw_decor_campfire() -> Image.Image:
    """Circle of mossy grey cobble stones around crossed oak logs w/ bright layered pixel flame!"""
    c = PixelCanvas(32, 32)
    s_wm = hx("#b89584")  # Fire-lit warm inner stone face!
    s_hi = hx("#8f9b99")
    s_md = hx("#636d6e")
    s_dk = hx("#3f474d")
    s_dp = hx("#282e33")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    l_hi = hx("#9e6840")
    l_md = hx("#6b4226")
    l_dk = hx("#3d2214")
    f_red = hx("#d93c24")
    f_org = hx("#ff7d26")
    f_yel = hx("#ffd642")
    f_crm = hx("#fffbe0")
    wh = hx("#ffffff")

    # Back-half ring of cobble stones
    for sx, sy, rx, ry in [(10, 20, 2.8, 2.0), (16, 19, 3.0, 2.0), (22, 20, 2.8, 2.0), (6, 22, 2.8, 2.1), (25, 22, 2.8, 2.1)]:
        c.ellipse_shaded(sx, sy, rx, ry, s_hi, s_md, s_dk, lx=-0.2, ly=-0.6)
        c.hline(int(sx - 1), int(sx + 1), int(sy + 1), s_wm)

    # Dark charred ash pit + glowing hot coals center!
    c.ellipse(15.5, 23.0, 7.6, 3.2, hx("#29191f"))
    for ex, ey, ec in [
        (11, 23, f_red), (13, 24, f_org), (15, 23, f_yel), (17, 24, f_org),
        (19, 23, f_red), (20, 22, f_red), (14, 22, f_red), (18, 22, f_org),
    ]:
        c.px(ex, ey, ec)

    # Crossed oak firewood logs stacked neatly inside stone ring!
    c.line(8, 21, 22, 25, l_dk, thick=3)
    c.line(8, 20, 22, 24, l_md, thick=2)
    c.line(9, 20, 14, 22, l_hi)
    c.line(23, 21, 9, 25, l_dk, thick=3)
    c.line(23, 20, 9, 24, l_md, thick=2)
    c.line(18, 22, 22, 20, l_hi)
    # Glowing charred ember edge where logs cross
    c.px(14, 22, f_org); c.px(16, 22, f_red); c.px(17, 23, f_org)

    # Front-half ring of chunky mossy cobble stones grounded solidly at y=28 (outline y=29)!
    front_stones = [
        (6, 25, 2.8, 2.1, True),
        (10, 26.5, 3.1, 2.1, False),
        (15.5, 27.0, 3.3, 2.0, False),
        (21, 26.5, 3.1, 2.1, True),
        (25, 25, 2.8, 2.1, False),
    ]
    for sx, sy, rx, ry, has_moss in front_stones:
        c.ellipse_shaded(sx, sy, rx, ry, s_wm, s_md, s_dp, lx=0.0, ly=-0.8)
        c.hline(int(sx - 1), int(sx + 1), int(sy - 1), s_wm)
        if has_moss:
            c.px(int(sx - 2), int(sy), m_hi)
            c.px(int(sx - 1), int(sy + 1), m_md)

    # BRIGHT LAYERED PIXEL CAMPFIRE FLAME dancing boldly upward (y=6..23)!
    # Outer deep vermilion-red tongues
    c.ellipse(15.5, 18.5, 5.8, 4.4, f_red)
    c.poly([(10, 18), (11, 12), (14, 16)], f_red)
    c.poly([(12, 17), (15, 7), (17, 10), (20, 17)], f_red)
    c.poly([(18, 17), (22, 11), (21, 18)], f_red)
    c.px(15, 6, f_red); c.px(16, 7, f_org)
    # Vivid tangerine-orange mid flame
    c.ellipse(15.5, 19.2, 4.7, 3.6, f_org)
    c.poly([(11, 18), (12, 13), (14, 17)], f_org)
    c.poly([(13, 18), (15, 9), (19, 18)], f_org)
    c.poly([(18, 18), (21, 13), (20, 19)], f_org)
    # Sunny golden-yellow inner core
    c.ellipse(15.5, 20.0, 3.5, 2.8, f_yel)
    c.poly([(13, 19), (15, 13), (18, 19)], f_yel)
    c.px(19, 17, f_yel)
    # Hot cream-white heart!
    c.ellipse(15.5, 20.8, 2.0, 1.8, f_crm)
    c.px(15, 19, wh); c.px(16, 20, wh)

    c.arr[29:, :] = 0
    img = c.outlined(INK)
    # Cute floating un-outlined rising glowing sparks!
    arr = np.array(img, dtype=np.uint8)
    arr[4, 13] = f_yel
    arr[3, 17] = f_org
    arr[6, 22] = f_yel
    arr[8, 9] = f_org
    return Image.fromarray(arr, mode="RGBA")


def draw_decor_scratch_post() -> Image.Image:
    """Wooden base + tan sisal-wrapped cat scratching tower w/ cream perch & dangling red feather toy!"""
    c = PixelCanvas(32, 32)
    w_hi = hx("#c48854")
    w_md = hx("#8f5c35")
    w_dk = hx("#5c381f")
    w_dp = hx("#382012")
    rp_hi = hx("#f2dcad")
    rp_md = hx("#cfa96b")
    rp_dk = hx("#94713e")
    fl_sp = hx("#fffdf7")
    fl_hi = hx("#f5e9d3")
    fl_md = hx("#d6c3a5")
    fl_dk = hx("#a89579")
    r_sp = hx("#ff8c85")
    r_hi = hx("#e8414a")
    r_dk = hx("#961c28")

    # Sturdy beveled wooden platform base resting at y=28 (outline y=29)
    c.rect(6, 24, 21, 28, w_md)
    c.hline(6, 21, 24, w_hi)
    c.hline(7, 20, 25, w_hi)
    c.rect(6, 26, 21, 28, w_dk)
    c.hline(6, 21, 28, w_dp)
    c.vline(6, 24, 27, w_hi)
    c.vline(21, 24, 28, w_dp)
    # Cute tiny wood-carved paw stamp on base front
    c.hline(13, 14, 27, w_hi)
    c.px(12, 26, w_hi); c.px(15, 26, w_hi)

    # Thick cylindrical tan SISAL ROPE-WRAPPED scratching post (x=11..16, y=10..24)!
    c.rect(11, 10, 16, 24, rp_md)
    for y in range(10, 25):
        for x in range(11, 17):
            coil = (x + y * 2) % 3
            if x == 11:
                c.px(x, y, rp_hi if y % 2 == 0 else rp_md)
            elif x == 16:
                c.px(x, y, rp_dk)
            elif coil == 0:
                c.px(x, y, rp_dk)
            elif coil == 1:
                c.px(x, y, rp_hi if x < 14 else rp_md)
            else:
                c.px(x, y, rp_md)
    # Shadow tucked directly under top perch overhang
    c.hline(11, 16, 10, w_dp)
    c.hline(11, 16, 11, rp_dk)

    # Plush fluffy cream-fleece cat perch bed perched atop tower (x=6..21, y=5..10)!
    c.rect(6, 7, 21, 10, fl_md)
    c.ellipse(13.5, 6.8, 7.6, 2.4, fl_hi)
    c.ellipse(13.5, 6.2, 5.4, 1.2, fl_md)  # Soft recessed sleeping hollow!
    c.hline(7, 19, 5, fl_sp)
    c.hline(6, 21, 10, fl_dk)
    c.vline(21, 7, 10, fl_dk)
    # Cozy wood trim lip beneath fleece
    c.hline(7, 20, 10, w_md)

    # Curved wooden teaser arm on right suspending a dangling RED FEATHER TOY!
    c.line(21, 8, 25, 7, w_hi)
    c.line(25, 7, 26, 9, w_md)
    # Outline tower + toy cleanly, keeping delicate hanging string crisp!
    c.px(26, 15, hx("#ffe566"))  # Tiny gold bell bead above feather!
    # Lush red dangling feather toy (x=24..28, y=16..22)!
    c.poly([(26, 16), (24, 19), (26, 22), (28, 19)], r_hi)
    c.line(26, 16, 25, 20, r_sp)
    c.line(27, 18, 26, 22, r_dk)
    c.px(25, 22, r_dk)

    c.arr[29:, :] = 0
    img = c.outlined(INK)
    # Draw crisp thin twine cord connecting arm (26,10) down to gold bell (26,14)
    arr = np.array(img, dtype=np.uint8)
    for sy in range(10, 15):
        arr[sy, 26] = hx("#f2e5ce") if sy % 2 == 0 else hx("#bfa67c")
    return Image.fromarray(arr, mode="RGBA")


def draw_decor_wood_bench() -> Image.Image:
    """Charming rustic plank garden bench w/ warm sunlit top edge & tiny patch of moss!"""
    c = PixelCanvas(32, 32)
    w_sp = hx("#db9f67")  # Warm golden-hour sunlit top rim!
    w_hi = hx("#b87c49")
    w_md = hx("#875530")
    w_dk = hx("#59351e")
    w_dp = hx("#361f12")
    ir_h = hx("#9eadbd")
    ir_d = hx("#434d5e")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    m_dk = hx("#46612d")

    # Back vertical support posts (y=11..28)
    for px0 in (5, 24):
        c.rect(px0, 11, px0 + 2, 27, w_dk)
        c.vline(px0, 11, 26, w_md)
        c.vline(px0 + 2, 11, 27, w_dp)

    # Rustic lower stretcher bar connecting front/back legs
    c.hline(7, 24, 25, w_dp)
    c.hline(7, 24, 24, w_dk)

    # Front sturdy legs grounded flat at y=28 (outline y=29)
    for px0 in (4, 25):
        c.rect(px0, 21, px0 + 2, 28, w_md)
        c.vline(px0, 21, 27, w_hi)
        c.vline(px0 + 2, 21, 28, w_dp)
        c.hline(px0, px0 + 2, 28, w_dp)

    # Two horizontal rustic backrest planks (y=11..14 and y=16..19)
    for y0 in (11, 16):
        c.rect(3, y0, 28, y0 + 2, w_md)
        c.hline(3, 28, y0, w_sp if y0 == 11 else w_hi)
        c.hline(3, 28, y0 + 2, w_dk)
        # Wood grain dashes
        c.hline(9, 13, y0 + 1, w_hi)
        c.hline(19, 22, y0 + 1, w_dk)
        # Iron bolt heads on posts
        c.px(6, y0 + 1, ir_h); c.px(25, y0 + 1, ir_d)

    # Wide cozy horizontal plank bench seat (y=20..23)!
    c.rect(2, 20, 29, 23, w_md)
    c.hline(2, 29, 20, w_sp)  # Bright sunlit top front bevel!
    c.hline(2, 29, 21, w_hi)
    c.hline(3, 28, 22, w_md)  # Plank groove shadow
    c.hline(2, 29, 23, w_dp)
    c.hline(8, 12, 22, w_dk); c.hline(20, 24, 21, w_sp)

    # Short sculpted side armrests wrapping ends (x=2..4 & x=27..29)
    c.rect(2, 17, 4, 20, w_hi)
    c.hline(2, 4, 17, w_sp)
    c.vline(4, 18, 20, w_dk)
    c.rect(27, 17, 29, 20, w_md)
    c.hline(27, 29, 17, w_hi)
    c.vline(27, 18, 20, w_dp)

    # Cozy draping olive moss patch + tiny blossom on left backrest corner & right foot!
    for mx, my, mc in [
        (3, 11, m_hi), (4, 11, m_hi), (5, 11, m_md), (6, 11, m_hi),
        (3, 12, m_md), (4, 12, m_md), (5, 12, m_dk), (4, 13, m_dk),
        (25, 27, m_md), (26, 26, m_hi), (27, 27, m_dk), (24, 27, m_md),
        (22, 20, m_hi), (23, 20, m_md),
    ]:
        c.px(mx, my, mc)
    c.px(5, 10, hx("#fff5c2"))  # Tiny cream meadow flower bud!

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_decor_sakura_tree() -> Image.Image:
    """Cute dwarf blooming sakura tree w/ gnarled dark bark & layered pastel-pink blossom clusters!"""
    c = PixelCanvas(32, 32)
    b0 = hx("#2b1c26")
    b1 = hx("#4d323d")
    b2 = hx("#754f57")
    b3 = hx("#9c7073")
    sak_pal = [
        hx("#8c3b5c"),  # Deep berry-rose canopy shade
        hx("#c25b82"),  # Rich rose mid-shadow
        hx("#eb88ad"),  # Vibrant sakura pink mid
        hx("#fabad2"),  # Soft pastel blossom light
        hx("#ffe8f2"),  # Sunlit cream-pink petal rim
    ]

    # Gnarled dwarf cherry-bark trunk & flared roots resting at y=28 (outline y=29)
    c.poly([(13, 17), (19, 17), (19, 25), (22, 27), (20, 28), (16, 27), (12, 28), (10, 27), (13, 25)], b1)
    c.line(14, 20, 9, 16, b1, thick=2)
    c.line(18, 20, 23, 16, b0, thick=2)
    # Warm dappled left bark highlight + dark furrow creases
    for y in range(18, 27):
        c.px(14, y, b2 if y % 2 else b3)
        c.px(15, y, b2)
        c.px(18, y, b0)
    c.vline(16, 21, 26, b0)
    c.rect(13, 17, 19, 20, b0)  # Deep canopy under-shadow
    # Tiny moss tuff & 2 fallen sakura petals at root base!
    c.hline(11, 13, 27, hx("#69873d")); c.px(12, 26, hx("#95b254"))
    c.px(20, 27, hx("#fabad2")); c.px(10, 28, hx("#ffe8f2"))

    # Lush overlapping scalloped pastel-pink blossom clusters!
    draw_leaf_cluster(c, 9, 15, 6.2, 5.0, sak_pal[:4], 601)
    draw_leaf_cluster(c, 23, 15, 6.2, 5.0, sak_pal[:4], 602)
    draw_leaf_cluster(c, 16, 17, 7.6, 4.8, sak_pal[:4], 603)
    draw_leaf_cluster(c, 11, 10, 6.4, 5.2, sak_pal[1:], 604)
    draw_leaf_cluster(c, 21, 10, 6.2, 5.0, sak_pal[1:], 605)
    draw_leaf_cluster(c, 16, 8, 7.2, 5.2, sak_pal[2:], 606)
    draw_leaf_cluster(c, 15, 13, 5.2, 4.0, sak_pal[1:], 607)

    # Extra crisp white-pink petal shimmer & dark cluster overlap dots
    for sx, sy in [(11, 6), (14, 5), (17, 6), (9, 10), (13, 11), (20, 8)]:
        c.px_if_solid(sx, sy, hx("#fff7fb"))
    for dx, dy in [(11, 16), (12, 16), (20, 16), (18, 13), (12, 13)]:
        c.px_if_solid(dx, dy, sak_pal[0])

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_decor_cardboard_fort() -> Image.Image:
    """Hilarious stacked brown cardboard box castle w/ crenulated flaps, tape, arched cat door & flag!"""
    c = PixelCanvas(32, 32)
    bx_sp = hx("#f2cfa0")
    bx_hi = hx("#e3b681")
    bx_lt = hx("#cca06a")
    bx_md = hx("#b07d48")
    bx_dk = hx("#82552e")
    bx_dp = hx("#57351b")
    tape_h = hx("#fff7e3")
    tape_m = hx("#f2dfb6")
    tape_d = hx("#cfba8c")
    r_hi = hx("#ff666b")
    r_md = hx("#e03c45")
    r_dk = hx("#961c28")

    # Toothpick flagpole + tiny waving crimson pennant on top turret (y=2..8)!
    c.vline(15, 2, 8, bx_sp)
    c.px(15, 2, hx("#ffe566"))
    c.poly([(16, 2), (24, 4), (21, 5), (24, 6), (16, 7)], r_md)
    c.hline(16, 21, 3, r_hi)
    c.hline(16, 21, 6, r_dk)
    c.px(18, 4, hx("#ffe566"))  # Tiny golden fish-dot crest on flag!

    # Upper stacked cardboard box turret (x=9..22, y=8..16)
    c.rect(9, 9, 22, 16, bx_md)
    c.rect(9, 9, 11, 16, bx_lt)
    c.vline(22, 9, 16, bx_dk)
    c.hline(9, 22, 16, bx_dp)
    # Crenellated hand-cut cardboard castle battlements atop upper turret!
    for tx in (9, 13, 17, 20):
        c.rect(tx, 7, tx + 2, 9, bx_hi if tx < 15 else bx_md)
        c.hline(tx, tx + 2, 7, bx_sp if tx < 15 else bx_hi)
    # Crooked cute cut-out arrow-slit window in upper turret!
    c.rect(14, 11, 17, 14, hx("#21161d"))
    c.vline(13, 11, 14, bx_dp)
    c.hline(14, 17, 11, bx_dp)
    # Shimmering tiny curious golden cat-eyes peeking from inside the dark turret slit? Even better — cozy warm glint!
    c.px(15, 13, hx("#ffe26a")); c.px(16, 13, hx("#ffe26a"))

    # Wide bottom cardboard keep box resting flat on y=28 (outline y=29)!
    c.rect(5, 17, 26, 28, bx_md)
    c.rect(5, 17, 9, 28, bx_lt)
    c.rect(23, 17, 26, 28, bx_dk)
    c.hline(5, 26, 17, bx_hi)
    c.hline(5, 26, 28, bx_dp)
    # Crenellated side tower teeth + flared open angled cardboard flaps sticking out!
    c.rect(5, 15, 7, 17, bx_hi); c.hline(5, 7, 15, bx_sp)
    c.rect(24, 15, 26, 17, bx_md); c.hline(24, 26, 15, bx_hi)
    c.poly([(5, 17), (2, 19), (3, 21), (5, 20)], bx_hi)
    c.hline(3, 5, 20, bx_dk)
    c.poly([(26, 17), (29, 19), (28, 21), (26, 20)], bx_dk)
    c.line(26, 17, 29, 19, bx_lt)

    # Glossy tan PACKING TAPE strips heroically holding the box castle together!
    c.rect(9, 15, 11, 19, tape_m); c.vline(9, 15, 18, tape_h); c.hline(9, 11, 19, tape_d)
    c.rect(20, 15, 22, 19, tape_m); c.vline(20, 15, 18, tape_h); c.hline(20, 22, 19, tape_d)
    c.hline(12, 19, 17, tape_m); c.hline(13, 17, 17, tape_h)

    # Hand-cut arched CAT DOORWAY at bottom center (x=11..20, y=20..28)!
    c.rect(12, 22, 19, 28, hx("#1e151c"))
    c.ellipse(15.5, 22.0, 3.8, 2.3, hx("#1e151c"))
    # Corrugated cut-edge bevel rim around arch
    c.vline(11, 22, 28, bx_dp)
    c.vline(20, 22, 28, bx_dp)
    # Tiny cozy folded cardboard flap ramp / rug dot inside door
    c.hline(13, 18, 28, hx("#5c2a30"))

    # Hilarious tiny red crayon fish/arrow stamp + corrugated groove lines!
    c.hline(6, 9, 26, bx_dk)
    c.px(7, 22, r_md); c.px(8, 21, r_md); c.px(8, 22, r_md); c.px(8, 23, r_md)
    c.px(22, 23, r_md); c.px(23, 22, r_md); c.px(24, 23, r_md); c.px(25, 23, r_md)

    c.arr[29:, :] = 0
    return c.outlined(INK)


def build_decor_sheet() -> Image.Image:
    """256 x 32 (32x32, 8 cols x 1 row) grounded placeable cozy woodland garden decor."""
    sheet = Image.new("RGBA", (256, 32), TRANSPARENT)
    drawers = [
        draw_decor_cushion,
        draw_decor_lantern,
        draw_decor_fish_shrine,
        draw_decor_campfire,
        draw_decor_scratch_post,
        draw_decor_wood_bench,
        draw_decor_sakura_tree,
        draw_decor_cardboard_fort,
    ]
    for col, fn in enumerate(drawers):
        paste_frame(sheet, fn(), col, 0, 32, 32)
    return sheet


# =============================================================================
# 26. EMOTE BUBBLES SHEET — 96 x 16 (16x16, 6 cols x 1 row)
# Crisp cream-white rounded speech bubble w/ tiny tail at y=14 & #1c1420 outline
# 0:heart, 1:fish, 2:music, 3:sparkle, 4:sleepy, 5:bug
# =============================================================================
def make_emote_bubble_canvas() -> PixelCanvas:
    """Base inner rounded cream-white bubble (outlined to x=1..14, y=0..12, tail tip y=14)."""
    c = PixelCanvas(16, 16)
    bg = hx("#fffbf2")     # Pure warm cream highlight
    sh = hx("#e6d8be")     # Soft parchment bottom-edge shade
    # Rounded rectangle body x=2..13, y=2..11 (outline lands on x=1..14, y=1..12)
    c.rect(3, 2, 12, 11, bg)
    c.rect(2, 3, 13, 10, bg)
    c.hline(3, 12, 11, sh)
    c.px(2, 10, sh); c.px(13, 10, sh)
    # Tiny centered bottom speech tail (inner y=12..13 -> crisp dark tip pixel at y=14!)
    c.hline(6, 8, 12, sh)
    c.px(7, 13, sh)
    return c


def build_emotes_sheet() -> Image.Image:
    """96 x 16 (16x16, 6 cols x 1 row) crisp dark-outlined pixel cat emote bubbles."""
    sheet = Image.new("RGBA", (96, 16), TRANSPARENT)

    # 0: heart (vivid rosy-pink pixel heart inside!)
    c0 = make_emote_bubble_canvas()
    c0.bitmap(
        4, 3,
        [
            ".rr.rr..",
            "rprrrrR.",
            "rprrrrR.",
            "rrrrrrR.",
            ".rrrrR..",
            "..rrR...",
            "...R....",
        ],
        {
            "p": hx("#ffc2d1"),
            "r": hx("#ff476e"),
            "R": hx("#bd1e45"),
        },
    )
    c0.px(5, 4, hx("#ffffff"))
    paste_frame(sheet, c0.outlined(INK), 0, 0, 16, 16)

    # 1: fish (cute tiny sky-teal fish craving icon!)
    c1 = make_emote_bubble_canvas()
    c1.bitmap(
        3, 4,
        [
            "....tt....",
            "d..ltttt..",
            "dtltttteT.",
            "d..tttTTT.",
            "....TT....",
        ],
        {
            "l": hx("#b5f4fc"),
            "t": hx("#3cb8cc"),
            "T": hx("#1f6c82"),
            "d": hx("#2a8fa3"),
            "e": INK,
        },
    )
    paste_frame(sheet, c1.outlined(INK), 1, 0, 16, 16)

    # 2: music (cheerful golden eighth note!)
    c2 = make_emote_bubble_canvas()
    c2.bitmap(
        4, 3,
        [
            "...ygg..",
            "...g.gD.",
            "...g..D.",
            "...g....",
            ".yyg....",
            "yggD....",
            ".DD.....",
        ],
        {
            "y": hx("#ffea66"),
            "g": hx("#e89c17"),
            "D": hx("#99580a"),
        },
    )
    paste_frame(sheet, c2.outlined(INK), 2, 0, 16, 16)

    # 3: sparkle (golden '!' + 4-point star curiosity!)
    c3 = make_emote_bubble_canvas()
    c3.bitmap(
        3, 3,
        [
            ".yg...g...",
            ".yg..gyg..",
            ".gD.gywyg.",
            ".gD..gyg..",
            "......g...",
            ".yD.......",
            ".DD.......",
        ],
        {
            "w": hx("#ffffff"),
            "y": hx("#ffe85c"),
            "g": hx("#eb9d17"),
            "D": hx("#9c5a09"),
        },
    )
    paste_frame(sheet, c3.outlined(INK), 3, 0, 16, 16)

    # 4: sleepy (soft blue staggered crisp 'zZ'!)
    c4 = make_emote_bubble_canvas()
    c4.bitmap(
        3, 3,
        [
            ".....bbbb.",
            ".......bB.",
            "......bB..",
            "llll.bB...",
            "..l..BBBB.",
            ".b........",
            "DDDD......",
        ],
        {
            "l": hx("#6faef5"),
            "b": hx("#4a84d9"),
            "B": hx("#2a5199"),
            "D": hx("#3562b0"),
        },
    )
    paste_frame(sheet, c4.outlined(INK), 4, 0, 16, 16)

    # 5: bug (adorable tiny glowing amber firefly w/ twin aqua wings & warm glow rays!)
    c5 = make_emote_bubble_canvas()
    c5.bitmap(
        3, 3,
        [
            "...cc.c...",
            ".k.cwcc.g.",
            "..kkkc.oy.",
            "..kkkoywyo",
            "...kk.oyo.",
            ".......go.",
            "........g.",
        ],
        {
            "k": hx("#2c2438"),
            "c": hx("#62c4db"),
            "w": hx("#ffffff"),
            "y": hx("#ffe852"),
            "o": hx("#e07414"),
            "g": hx("#f5b82e"),
        },
    )
    paste_frame(sheet, c5.outlined(INK), 5, 0, 16, 16)

    return sheet


# =============================================================================
# 27. FISH SHEET 2 — 288 x 32 (24x16, 12 cols x 2 swim rows, facing RIGHT)
# Row 0 = pose A, Row 1 = pose B (matches fish_sheet.png contract!)
# 0:clownfish, 1:seahorse, 2:jellyfish, 3:blue_tang, 4:eel, 5:moon_ray,
# 6:catfish, 7:pike, 8:angler_queen, 9:octopus, 10:crystal_carp, 11:crown_leviathan
# =============================================================================
def draw_fish2_frame(species: int, pose_b: bool) -> Image.Image:
    c = PixelCanvas(24, 16)
    ty = 1 if pose_b else -1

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

    if species == 0:  # clownfish (vivid tangerine-orange & crisp white dark-bordered bands)
        o_hi = hx("#ffb042")
        o_md = hx("#ff721c")
        o_dk = hx("#bf4010")
        wh = hx("#ffffff")
        wh_s = hx("#d4dfe8")
        # Rounded fan tail rimmed dark
        c.ellipse(5, 8 + ty, 2.5, 3.0, o_md)
        c.vline(3, 6 + ty, 10 + ty, o_dk)
        # Plump rounded oval body
        c.ellipse_shaded(13, 8, 6.4, 4.1, o_hi, o_md, o_dk, lx=0.0, ly=-0.7)
        # Cute rounded dorsal & ventral fins
        c.ellipse(12, 4, 3.0, 1.4, o_md)
        c.hline(10, 14, 3, o_hi)
        c.hline(11, 14, 12, o_dk)
        # Iconic 3 dark-bordered crisp white reef bands!
        for bx, bw in [(8, 1), (12, 2), (16, 1)]:
            for y in range(4, 12):
                if c.is_solid(bx, y):
                    c.px(bx - 1, y, INK_SOFT)
                    for dx in range(bw):
                        if c.is_solid(bx + dx, y):
                            c.px(bx + dx, y, wh if y < 9 else wh_s)
                    if c.is_solid(bx + bw, y):
                        c.px(bx + bw, y, INK_SOFT)
        # Cute fluttering pectoral fin & glossy dark eye
        c.rect(14, 8 + (1 if pose_b else 0), 15, 9 + (1 if pose_b else 0), o_hi)
        c.px(18, 7, INK)
        c.px(18, 6, wh)

    elif species == 1:  # seahorse (cute curved golden-coral miniature seahorse w/ dorsal flutter)
        s_sp = hx("#ffed94")
        s_hi = hx("#ffb35c")
        s_md = hx("#f06e54")
        s_dk = hx("#a83838")
        bob = 1 if pose_b else 0
        # Fluttering delicate dorsal fin on back-left!
        if pose_b:
            c.rect(6, 7, 8, 9, s_sp)
            c.px(6, 8, s_hi)
        else:
            c.rect(7, 7, 8, 9, s_hi)
            c.px(7, 8, s_sp)
        # Curled spiral prehensile tail at bottom (y=11..13)
        for tx, ty_p in [(11, 11), (10, 12), (10, 13), (11, 13), (12, 14), (13, 13), (13, 12)]:
            c.px(tx, min(14, ty_p), s_md if ty_p < 13 else s_dk)
        c.px(12, 13 - (1 if pose_b else 0), s_hi)
        # Arched plump belly & segmented torso
        c.ellipse_shaded(11.8, 8.2 + bob * 0.3, 2.8, 3.2, s_hi, s_md, s_dk, lx=0.35, ly=-0.5)
        for ry in (7, 9, 10):
            c.hline(12, 14, ry, s_sp if ry != 10 else s_hi)
            c.px(10, ry, s_dk)
        # Slender curved neck + crowned head
        c.rect(11, 4, 13, 6, s_md)
        c.ellipse_shaded(13, 4.2, 2.5, 2.1, s_hi, s_md, s_dk, lx=-0.2, ly=-0.7)
        # Tiny coronet crest spikes on crown
        c.px(11, 2, s_sp); c.px(13, 2, s_hi); c.px(14, 2, s_sp)
        # Iconic slender tubular snout poking right!
        c.hline(15, 18, 5, s_hi)
        c.hline(15, 18, 6, s_dk)
        c.px(18, 5, s_sp)
        # Cute bright glossy eye
        c.px(14, 4, INK)
        c.px(13, 3, hx("#ffffff"))

    elif species == 2:  # jellyfish (dreamy pastel pink-lavender moon jelly w/ pulsing bell & waving tentacles)
        j_sp = hx("#fff5fc")
        j_hi = hx("#ffc4e4")
        j_md = hx("#da9be8")
        j_dk = hx("#975eb5")
        j_gl = hx("#8ef2ff")
        # Graceful drifting rightward tilt: waving tentacles trail left, pulsing bell leads right!
        t_rows = [5, 7, 9, 11]
        for idx_t, base_y in enumerate(t_rows):
            length = 7 if idx_t in (1, 2) else 5
            for s in range(length):
                xx = 11 - s
                wave = int(round(math.sin(s * 0.9 + (math.pi if pose_b else 0.0) + idx_t * 1.1)))
                yy = max(2, min(13, base_y + wave))
                col = j_hi if (s + idx_t) % 2 == 0 else (j_md if s < length - 1 else j_dk)
                c.px(xx, yy, col)
        # Pulsing translucent-look moon jelly umbrella bell (pose B flares wider!)
        bell_rx = 4.2 if pose_b else 4.8
        bell_ry = 5.4 if pose_b else 4.5
        c.ellipse_shaded(15.2, 8, bell_rx, bell_ry, j_hi, j_md, j_dk, spec=j_sp, lx=0.4, ly=-0.5)
        # Trim slightly concave trailing left bell rim w/ ruffled frill
        for y in range(3, 13):
            if c.is_solid(11, y) and (y % 2 == (1 if pose_b else 0)):
                c.px(11, y, j_sp)
            if c.is_solid(12, y):
                c.px(12, y, j_dk if y % 2 == 0 else j_hi)
        # Glowing cyan moon-jelly inner clover spots + glossy dome highlight arc!
        c.px(15, 6, j_gl); c.px(15, 10, j_gl); c.px(16, 8, j_sp)
        c.line(16, 4, 18, 6, j_sp)
        # Tiny kawaii bead eyes near dome edge
        c.px(18, 7, INK); c.px(18, 9, INK)

    elif species == 3:  # blue_tang (sleek royal sapphire w/ black stripe & lemon-yellow tail!)
        b_hi = hx("#5cb0ff")
        b_md = hx("#1e67db")
        b_dk = hx("#103682")
        y_sp = hx("#fff9a8")
        y_hi = hx("#ffed4a")
        y_md = hx("#e0a912")
        # Bright lemon-yellow wedge tail swinging!
        c.poly([(7, 8), (2, 4 + ty), (3, 8 + ty), (2, 12 + ty)], y_hi)
        c.line(6, 7, 2, 4 + ty, y_sp)
        c.line(6, 9, 2, 12 + ty, y_md)
        # Sleek oval royal-blue reef body
        c.ellipse_shaded(14, 8, 7.0, 4.2, b_hi, b_md, b_dk, lx=0.0, ly=-0.75)
        # Dorsal & ventral sapphire fins
        c.hline(9, 16, 3, b_hi)
        c.hline(10, 15, 12, b_dk)
        # Iconic jet-black palette surgeonfish stripe!
        c.hline(7, 17, 6, INK)
        c.hline(10, 14, 5, INK)
        c.hline(9, 12, 7, INK)
        c.px(8, 7, b_hi)  # Blue teardrop oval inside stripe!
        c.px(11, 7, b_hi)
        c.hline(11, 14, 8, b_md)
        # Bright yellow-tipped pectoral fin + crisp eye
        c.px(14, 9 + (1 if pose_b else 0), y_hi)
        c.px(13, 10 + (1 if pose_b else 0), y_sp)
        c.px(18, 7, hx("#ffffff"))
        c.px(19, 7, INK)

    elif species == 4:  # eel (sinuous emerald-violet spotted ribbon eel undulating horizontally)
        e_hi = hx("#69e395")
        e_md = hx("#289c68")
        e_dk = hx("#135947")
        v_hi = hx("#c794ff")
        v_md = hx("#7a42c2")
        spot = hx("#ffe880")
        phase = math.pi if pose_b else 0.0
        for x in range(2, 20):
            t = (x - 2) / 17.0
            cy = 8.0 + 2.2 * math.sin(t * 2.4 * math.pi + phase)
            iy = int(round(cy))
            thick = 1 if x < 6 else 2
            # Flowing violet ribbon dorsal crest on top!
            c.px(x, iy - 2 if thick == 2 else iy - 1, v_hi if (x % 3 != 0) else v_md)
            c.px(x, iy - 1, e_hi)
            c.px(x, iy, e_md)
            if thick == 2:
                c.px(x, iy + 1, e_dk)
                # Subtle lower violet ribbon edge
                if x % 2 == 0 and x > 7:
                    c.px(x, iy + 2, v_md)
            if x in (8, 12, 16):
                c.px(x, iy, spot)
        # Expressive sleek eel head facing RIGHT w/ little grin!
        hy = int(round(8.0 + 1.1 * math.sin(phase)))
        c.rect(18, hy - 2, 21, hy + 1, e_md)
        c.hline(18, 21, hy - 2, e_hi)
        c.px(22, hy - 1, e_hi)
        c.px(22, hy + 1, e_dk)  # Slight open lower jaw
        c.px(20, hy - 1, hx("#ffe84d"))
        c.px(21, hy - 1, INK)
        c.px(19, hy - 3, v_hi)  # Head ribbon crest!

    elif species == 5:  # moon_ray (graceful indigo-aqua star-speckled mini manta ray w/ whip tail)
        r_hi = hx("#6e82e0")
        r_md = hx("#3b438a")
        r_dk = hx("#212352")
        aq_h = hx("#8ff5fc")
        aq_m = hx("#36a9bd")
        star = hx("#fff7bd")
        # Long delicate whip tail trailing far LEFT (waves up/down!)
        for x in range(2, 11):
            wt = (10 - x) / 8.0
            wy = int(round(8.0 + ty * 1.9 * math.sin(wt * 2.2)))
            c.px(x, wy, r_dk if x < 6 else r_md)
        # Flapping diamond manta wings!
        span = 6 if not pose_b else 4
        c.poly([(9, 8), (14, 8 - span), (20, 7), (20, 9), (14, 8 + span)], r_md)
        c.poly([(11, 8), (15, 8 - span + 1), (19, 8)], r_hi)
        c.poly([(11, 8), (15, 8 + span - 1), (19, 8)], r_dk)
        # Shimmering aqua wingtip gradients!
        c.px(14, 8 - span, aq_h); c.px(15, 8 - span + 1, aq_m); c.px(13, 8 - span + 1, aq_m)
        c.px(14, 8 + span, aq_h); c.px(15, 8 + span - 1, aq_m); c.px(13, 8 + span - 1, aq_m)
        # Glowing starry constellation speckles across back!
        c.px(13, 7, star); c.px(16, 6, aq_h); c.px(15, 9, star); c.px(12, 9, aq_h)
        # Two cute curved cephalic manta snout fins facing RIGHT!
        c.px(21, 6, aq_m); c.px(21, 10, aq_m)
        c.px(19, 7, hx("#ffffff")); c.px(19, 9, r_dk)
        c.px(20, 7, INK)

    elif species == 6:  # catfish (plump earthy-olive mud catfish w/ adorable drooping pixel whiskers!)
        m_hi = hx("#a5ba61")
        m_md = hx("#69823c")
        m_dk = hx("#3e5225")
        bel = hx("#e3dbb0")
        bel_s = hx("#b8b086")
        # Rounded cozy paddle tail
        c.poly([(6, 8), (2, 5 + ty), (2, 11 + ty)], m_md)
        c.line(5, 9, 2, 11 + ty, m_dk)
        # Plump pudgy catfish body
        c.ellipse_shaded(13, 8, 7.2, 4.1, m_hi, m_md, m_dk, lx=0.0, ly=-0.7)
        c.ellipse(14, 10.1, 5.5, 1.8, bel)
        c.hline(10, 18, 11, bel_s)
        # Mossy mud freckles on back & tiny dorsal fin
        for fx, fy in [(9, 6), (12, 5), (14, 6), (11, 7)]:
            c.px(fx, fy, m_dk)
        c.hline(10, 12, 3, m_md); c.px(11, 3, m_hi)
        # Cute wide friendly derpy eye & smile!
        c.px(17, 6, hx("#fffbe8"))
        c.px(18, 6, INK)
        c.hline(19, 20, 8, m_dk)
        # ADORABLE DROOPING CATFISH WHISKERS (barbels)!
        w_dx = 1 if pose_b else 0
        c.line(19, 9, 22 - w_dx, 12, bel)
        c.px(22 - w_dx, 13, bel_s)
        c.line(18, 10, 20 - w_dx, 13, bel_s)
        c.px(21, 9, m_hi)  # Tiny upper cheek whisker nub!

    elif species == 7:  # pike (fierce armored steel-grey castle moat pike w/ metallic sheen & ruby eye)
        s_sp = hx("#f2f7fc")
        s_hi = hx("#c0cfe0")
        s_md = hx("#75879c")
        s_dk = hx("#404c5e")
        # Sleek sharp forked tail
        tail_fork(5, 8, 3, 3, s_hi, s_dk)
        # Long torpedo armored body
        c.ellipse_shaded(13, 8, 8.2, 3.0, s_hi, s_md, s_dk, spec=s_sp, lx=0.0, ly=-0.8)
        c.hline(8, 19, 6, s_sp)  # Bright metallic dorsal specular glint!
        c.hline(9, 18, 10, s_hi)
        # Diagonal armor-plate scale chevrons!
        for sx in (8, 11, 14):
            c.px(sx, 7, s_dk); c.px(sx + 1, 8, s_dk); c.px(sx, 9, s_dk)
            c.px(sx + 1, 7, s_sp)
        # Classic rear-swept pike dorsal & anal fins
        c.poly([(7, 5), (5, 3), (9, 5)], s_md)
        c.px(6, 3, s_hi)
        c.poly([(7, 11), (5, 13), (9, 11)], s_dk)
        # Menacing elongated jaw + crisp white tooth glint!
        c.hline(18, 22, 8, s_md)
        c.hline(19, 22, 7, s_hi)
        c.hline(19, 22, 9, INK)
        c.px(20, 9, s_sp); c.px(22, 9, s_sp)  # Tiny sharp teeth!
        c.hline(19, 21, 10, s_dk)
        # Fierce glowing RUBY EYE!
        c.px(18, 7, hx("#ff294d"))
        c.px(17, 7, hx("#ffc2cc"))

    elif species == 8:  # angler_queen (royal purple bioluminescent angler w/ pulsing gold-cyan lure!)
        p_hi = hx("#9d63de")
        p_md = hx("#612e99")
        p_dk = hx("#321559")
        g_hi = hx("#ffe866")
        g_md = hx("#d98f1a")
        cy_h = hx("#e8ffff")
        cy_m = hx("#4cf0ff")
        tail_fork(6, 9, 3, 3, p_hi, p_dk)
        c.ellipse_shaded(12, 9, 5.8, 4.3, p_hi, p_md, p_dk, lx=-0.2, ly=-0.7)
        # Tiny jeweled royal gold queen crest on back!
        c.px(10, 4, g_hi); c.px(11, 3, hx("#fffbe0")); c.px(12, 4, g_md)
        # Sparkling bioluminescent lavender-cyan flank dots
        c.px(8, 10, cy_m); c.px(10, 11, g_hi); c.px(12, 11, cy_m)
        # Fierce queen grin w/ ivory fangs!
        c.hline(14, 17, 11, hx("#180c2b"))
        c.px(14, 10, hx("#fff5f7")); c.px(16, 10, hx("#fff5f7")); c.px(17, 11, hx("#fff5f7"))
        c.px(15, 8, g_hi); c.px(16, 8, INK)
        # Graceful arching lantern stalk & PULSING GOLD-CYAN LURE!
        c.line(13, 5, 17, 2, hx("#b888f0"))
        c.line(17, 2, 20, 5, g_hi)
        if pose_b:
            c.rect(19, 5, 21, 7, cy_m)
            c.px(20, 6, hx("#ffffff"))
            c.px(20, 4, g_hi); c.px(20, 8, g_hi); c.px(22, 6, g_hi)
        else:
            c.rect(19, 5, 21, 7, g_hi)
            c.px(20, 6, cy_h)
            c.px(19, 6, cy_m); c.px(21, 6, cy_m)

    elif species == 9:  # octopus (adorable grumpy berry-crimson baby octopus w/ curled arms!)
        o_sp = hx("#ffd1db")
        o_hi = hx("#ff6e89")
        o_md = hx("#db3257")
        o_dk = hx("#8f1938")
        sk = hx("#ffbfd0")  # Cute tiny sucker cup dots!
        # Bulbous glossy domed octopus head!
        c.ellipse_shaded(14, 6.2, 5.2, 4.3, o_hi, o_md, o_dk, lx=-0.25, ly=-0.65)
        c.px(12, 4, o_sp); c.px(13, 3, o_sp); c.px(11, 5, o_hi)
        # 5 cute curled waving pixel arms sweeping left & down!
        if pose_b:
            arms = [
                [(10, 9), (7, 9), (5, 8), (4, 9)],
                [(11, 10), (8, 11), (6, 12), (5, 11)],
                [(13, 10), (11, 12), (10, 13), (12, 13)],
                [(15, 10), (15, 12), (14, 13)],
                [(17, 10), (19, 11), (20, 10)],
            ]
        else:
            arms = [
                [(10, 9), (7, 10), (5, 10), (4, 8)],
                [(11, 10), (9, 12), (7, 13), (6, 12)],
                [(13, 10), (12, 12), (11, 13), (13, 13)],
                [(15, 10), (16, 12), (15, 13)],
                [(17, 10), (18, 12), (20, 12)],
            ]
        for arm in arms:
            for k, (ax, ay) in enumerate(arm):
                c.px(ax, ay, o_md if k < len(arm) - 1 else o_dk)
                if k == 1:
                    c.px(ax, min(14, ay + 1), sk)
        # Adorable grumpy furrowed eyes facing RIGHT!
        c.rect(13, 6, 14, 7, hx("#fff7cc"))
        c.px(14, 7, INK)
        c.rect(17, 6, 18, 7, hx("#fff7cc"))
        c.px(18, 7, INK)
        c.px(13, 5, o_dk); c.px(14, 6, INK)  # Grumpy tilted brows!
        c.px(18, 5, o_dk); c.px(17, 6, INK)
        c.px(16, 8, o_dk)  # Tiny pout!

    elif species == 10:  # crystal_carp (shimmering faceted ice-aqua glass koi w/ diamond glints!)
        i_w = hx("#ffffff")
        i_sp = hx("#e0fcff")
        i_hi = hx("#82e9f7")
        i_md = hx("#39accf")
        i_dk = hx("#1c648f")
        i_pr = hx("#c7d6ff")  # Pastel periwinkle prism refraction!
        # Faceted flowing crystal ribbon tail
        tail_fork(6, 8, 4, 4, i_hi, i_md)
        c.px(3, 5 + ty, i_sp); c.px(3, 11 + ty, i_pr)
        # Plump crystalline koi body
        c.ellipse_shaded(13, 8, 6.8, 4.0, i_hi, i_md, i_dk, spec=i_sp, lx=-0.1, ly=-0.75)
        # Sharp geometric diamond glass facets across flank!
        c.poly([(11, 5), (14, 8), (11, 11), (8, 8)], i_sp)
        c.poly([(11, 6), (13, 8), (11, 10), (9, 8)], i_hi)
        c.poly([(15, 5), (18, 8), (15, 11), (13, 8)], i_pr)
        c.px(14, 7, i_w); c.px(10, 7, i_w); c.px(12, 9, i_dk); c.px(16, 9, i_md)
        # Jagged prism dorsal & pectoral fins
        c.poly([(10, 4), (12, 2), (15, 4)], i_sp)
        c.px(12, 2, i_w)
        c.hline(11, 13, 12, i_hi)
        # Sapphire crystal eye & delicate barbel
        c.px(18, 7, hx("#14396b"))
        c.px(17, 6, i_w)
        c.px(20, 10, i_sp)
        img = c.outlined(INK)
        # Alternating twinkling un-outlined white diamond glints!
        arr = np.array(img, dtype=np.uint8)
        gx, gy = (19, 3) if pose_b else (7, 1)
        arr[gy, gx] = i_w
        arr[gy + 1, gx - 1] = i_sp; arr[gy + 1, gx] = i_w; arr[gy + 1, gx + 1] = i_sp
        if gy + 2 < 16:
            arr[gy + 2, gx] = i_w
        return Image.fromarray(arr, mode="RGBA")

    elif species == 11:  # crown_leviathan (LEGENDARY jade-emerald & royal-gold jeweled dragon-fish!)
        j_sp = hx("#9cffbd")
        j_hi = hx("#3ad47e")
        j_md = hx("#178552")
        j_dk = hx("#0c4a38")
        g_sp = hx("#fffde0")
        g_hi = hx("#ffe566")
        g_md = hx("#e09619")
        rb = hx("#ff3355")
        # Ornate fanned crimson-and-gold dragon tail!
        c.poly([(6, 9), (2, 4 + ty), (3, 9 + ty), (2, 13 + ty)], rb)
        c.line(6, 8, 2, 4 + ty, g_hi)
        c.line(6, 10, 2, 13 + ty, g_md)
        c.px(3, 9 + ty, g_sp)
        # Sinuous jeweled jade-emerald dragon-fish torso w/ molten gold belly plates!
        for x in range(6, 18):
            wave = int(round(math.sin((x - 6) * 0.55 + (1.2 if pose_b else 0.0))))
            cy = 9 + (wave if x < 14 else 0)
            c.px(x, cy - 3, g_hi if x % 2 == 0 else rb)  # Royal dorsal ridge mane!
            c.px(x, cy - 2, j_sp if x % 3 == 0 else j_hi)
            c.px(x, cy - 1, j_hi if x % 2 == 0 else j_md)
            c.px(x, cy, j_md)
            c.px(x, cy + 1, j_dk)
            c.px(x, cy + 2, g_hi if x % 2 == 0 else g_md)  # Gold belly scales!
        # Regal sculpted dragon head on right (x=16..21)
        c.rect(16, 6, 20, 10, j_hi)
        c.hline(16, 20, 6, j_sp)
        c.hline(17, 21, 10, g_hi)
        c.px(21, 8, j_hi); c.px(21, 9, j_md)
        c.px(19, 8, rb); c.px(18, 7, g_sp)  # Fierce jeweled ruby eye!
        # Sweeping golden dragon whisker!
        c.line(20, 11, 22, 12 + (1 if pose_b else 0), g_hi)
        # GLEAMING TINY GOLDEN CROWN CREST atop head!
        c.hline(15, 19, 5, g_hi)
        c.px(15, 3, g_sp); c.px(15, 4, g_hi)
        c.px(17, 2, g_sp); c.px(17, 3, g_hi); c.px(17, 4, g_hi)
        c.px(19, 3, g_sp); c.px(19, 4, g_hi)
        c.px(17, 5, rb)  # Ruby crown jewel!
        img = c.outlined(INK)
        # Legendary twinkling golden sparkles alternating by pose!
        arr = np.array(img, dtype=np.uint8)
        sx, sy = (10, 2) if not pose_b else (12, 2)
        arr[sy, sx] = g_sp
        arr[sy + 1, sx - 1] = g_hi; arr[sy + 1, sx] = hx("#ffffff"); arr[sy + 1, sx + 1] = g_hi
        arr[sy + 2, sx] = g_sp
        return Image.fromarray(arr, mode="RGBA")

    return c.outlined(INK)


def build_fish_sheet_2() -> Image.Image:
    """288 x 32 (24x16, 12 cols x 2 swim rows) crisp dark-outlined multi-biome fish sheet 2."""
    sheet = Image.new("RGBA", (288, 32), TRANSPARENT)
    for col in range(12):
        paste_frame(sheet, draw_fish2_frame(col, False), col, 0, 24, 16)
        paste_frame(sheet, draw_fish2_frame(col, True), col, 1, 24, 16)
    return sheet


# =============================================================================
# 28. TREASURE CHEST — 48 x 24 (24x24, 2 cols x 1 row, grounded at y=22)
# 0: closed sunken oak-and-iron chest w/ brass lock & kelp/barnacles
# 1: open chest overflowing w/ golden Fish Coins, turquoise pearl & ruby sparkle!
# =============================================================================
def draw_chest_base(c: PixelCanvas) -> None:
    """Shared sturdy weathered oak-and-iron chest base box (y=14..21 -> outline y=22)."""
    w_hi = hx("#b07646")
    w_md = hx("#82512e")
    w_dk = hx("#54311c")
    w_dp = hx("#331c11")
    ir_h = hx("#8c9cb0")
    ir_m = hx("#566275")
    ir_d = hx("#313847")
    rv = hx("#d4e0ed")

    # Oak plank body (x=3..20, y=14..21)
    c.rect(3, 14, 20, 21, w_md)
    for y in (15, 18, 21):
        c.hline(3, 20, y, w_dk)
    c.hline(4, 19, 16, w_hi)
    c.hline(4, 19, 19, w_hi)
    c.hline(3, 20, 21, w_dp)
    # Subtle wood grain flecks
    c.px(9, 17, w_dk); c.px(15, 20, w_dk)

    # Vertical forged-iron reinforcing straps & bottom corner brackets!
    for ix in (3, 4, 19, 20):
        c.vline(ix, 14, 21, ir_m if ix in (4, 19) else ir_d)
    c.vline(4, 14, 20, ir_h)
    c.rect(7, 14, 8, 21, ir_m); c.vline(7, 14, 20, ir_h)
    c.rect(15, 14, 16, 21, ir_m); c.vline(16, 14, 21, ir_d)
    c.hline(3, 20, 21, ir_d)
    # Tiny gleaming iron rivets!
    for rx, ry in [(4, 16), (4, 19), (7, 19), (16, 19), (19, 16), (19, 19)]:
        c.px(rx, ry, rv)


def draw_chest_sea_accents(c: PixelCanvas) -> None:
    """Tiny sunken olive-teal kelp sprig (left) & pale ivory-pink barnacles (bottom-right)."""
    k_hi = hx("#7cc45e")
    k_md = hx("#478543")
    k_dk = hx("#264f30")
    # Curling sea kelp draping on left side!
    for kx, ky, kc in [
        (3, 16, k_hi), (2, 17, k_hi), (3, 17, k_md), (4, 18, k_md),
        (3, 19, k_hi), (2, 20, k_md), (3, 20, k_dk), (4, 21, k_dk), (5, 21, k_md),
    ]:
        c.px(kx, ky, kc)
    # Two cute tiny sunken barnacles clinging near bottom-right!
    c.rect(17, 20, 18, 21, hx("#e8e0cf"))
    c.px(17, 20, hx("#fffaf0")); c.px(18, 20, hx("#7a6f68"))
    c.px(19, 21, hx("#d4c9b8")); c.px(20, 21, hx("#9c9084"))


def build_treasure_chest() -> Image.Image:
    """48 x 24 (24x24, 2 cols x 1 row, grounded at y=22): closed & overflowing open treasure chest."""
    sheet = Image.new("RGBA", (48, 24), TRANSPARENT)
    w_sp = hx("#c98d59")
    w_hi = hx("#b07646")
    w_md = hx("#82512e")
    w_dk = hx("#54311c")
    w_dp = hx("#2e1810")
    ir_h = hx("#8c9cb0")
    ir_m = hx("#566275")
    ir_d = hx("#313847")
    g_sp = hx("#fffde0")
    g_hi = hx("#ffe566")
    g_md = hx("#e39b1e")
    g_dk = hx("#9c5d0c")

    # --- COL 0: CLOSED SUNKEN TREASURE CHEST ---
    c0 = PixelCanvas(24, 24)
    draw_chest_base(c0)
    # Curved arched oak barrel lid (x=3..20, y=8..14)
    c0.rect(4, 8, 19, 13, w_md)
    c0.rect(3, 10, 20, 13, w_md)
    c0.hline(5, 18, 8, w_sp)
    c0.hline(4, 19, 9, w_hi)
    c0.hline(3, 20, 11, w_dk)
    c0.hline(3, 20, 12, w_hi)
    c0.hline(3, 20, 13, w_dp)  # Dark lid lip seam!
    # Matching curved forged-iron lid straps
    for ix in (3, 4, 19, 20):
        c0.vline(ix, 10 if ix in (3, 20) else 8, 13, ir_m if ix in (4, 19) else ir_d)
    c0.vline(4, 9, 12, ir_h)
    c0.rect(7, 8, 8, 13, ir_m); c0.vline(7, 8, 12, ir_h)
    c0.rect(15, 8, 16, 13, ir_m); c0.vline(16, 8, 13, ir_d)
    c0.hline(3, 20, 13, ir_d)
    # Gleaming BRASS LOCK & KEYHOLE CLASP centered at x=10..13, y=12..16!
    c0.rect(10, 12, 13, 16, g_md)
    c0.hline(10, 13, 12, g_sp)
    c0.vline(10, 12, 15, g_hi)
    c0.hline(10, 13, 16, g_dk)
    c0.vline(13, 13, 16, g_dk)
    c0.px(11, 14, INK); c0.px(12, 14, INK); c0.px(11, 15, INK)  # Tiny keyhole!
    # Drape tiny extra kelp leaf over lid lip
    c0.px(4, 13, hx("#7cc45e")); c0.px(3, 14, hx("#478543")); c0.px(3, 15, hx("#7cc45e"))
    draw_chest_sea_accents(c0)
    paste_frame(sheet, c0.outlined(INK), 0, 0, 24, 24)

    # --- COL 1: OPEN OVERFLOWING TREASURE CHEST ---
    c1 = PixelCanvas(24, 24)
    # Swung-open arched lid tilted dramatically backward (x=3..20, y=3..11)!
    c1.rect(4, 3, 19, 10, w_dk)
    c1.rect(3, 5, 20, 11, w_dp)
    c1.hline(5, 18, 3, w_sp)   # Lit outer top lip of open lid!
    c1.hline(4, 19, 4, ir_h)   # Steel lid trim rim
    c1.rect(5, 5, 18, 10, hx("#3b2219"))  # Hollow dark recessed inner lid!
    c1.hline(5, 18, 7, hx("#543223"))
    c1.hline(5, 18, 9, hx("#291611"))
    # Inner iron side rims + flipped golden clasp tongue at top center!
    c1.vline(3, 5, 11, ir_d); c1.vline(4, 4, 11, ir_m)
    c1.vline(19, 4, 11, ir_m); c1.vline(20, 5, 11, ir_d)
    c1.rect(10, 3, 13, 4, g_hi); c1.hline(10, 12, 3, g_sp)

    # Sturdy base box (identical y=14..21 anchor -> zero jump when opening!)
    draw_chest_base(c1)
    # Inner rim cavity right behind front plank
    c1.rect(4, 11, 19, 14, hx("#241512"))

    # OVERFLOWING HEAP OF GLEAMING GOLDEN FISH COINS (x=4..19, y=8..15)!
    c1.ellipse(11.5, 12.2, 7.2, 3.4, g_md)
    c1.ellipse(11.5, 11.4, 6.2, 2.5, g_hi)
    # Individual sparkling stacked coin highlights & bevels
    for cx, cy, col in [
        (5, 12, g_hi), (6, 11, g_sp), (7, 13, g_dk), (8, 10, g_sp),
        (9, 12, g_hi), (10, 9, g_hi), (11, 9, g_sp), (12, 10, g_sp),
        (13, 12, g_hi), (14, 10, g_hi), (15, 11, g_sp), (16, 13, g_dk),
        (17, 11, g_hi), (18, 12, g_sp), (6, 14, g_hi), (17, 14, g_md),
        (11, 14, g_sp), (12, 14, g_hi),
    ]:
        c1.px(cx, cy, col)
    # Subtle coin stacking shadow dimples
    for dx, dy in [(7, 11), (10, 11), (13, 10), (16, 12), (9, 13)]:
        c1.px(dx, dy, g_dk)

    # LUSTROUS GIANT ROUND TURQUOISE SEA PEARL nestled left-center (x=7..9, y=10..12)!
    c1.rect(7, 10, 9, 12, hx("#2eb8c9"))
    c1.rect(7, 10, 8, 11, hx("#8af7fa"))
    c1.px(7, 10, hx("#ffffff"))
    c1.px(9, 10, hx("#5ce0eb"))
    c1.px(9, 12, g_dk)  # Rounded bottom corner tucked into gold coins!

    # DAZZLING FACETED CRIMSON RUBY GEM gleaming right-center (x=13..15, y=10..12)!
    c1.rect(13, 10, 15, 12, hx("#ff2950"))
    c1.px(13, 10, hx("#ffc7d4"))
    c1.px(14, 10, hx("#ffffff"))
    c1.px(15, 12, hx("#96122d"))
    c1.px(13, 12, hx("#c91a3d"))
    # Tiny bonus jade-emerald bead peeking in center!
    c1.px(11, 12, hx("#4ce68a")); c1.px(11, 11, hx("#d6ffea"))

    # Open lower brass lock plate mounted on front plank (x=10..13, y=15..17)
    c1.rect(10, 15, 13, 17, g_md)
    c1.hline(10, 12, 15, g_hi)
    c1.hline(10, 13, 17, g_dk)
    c1.px(11, 16, INK)

    draw_chest_sea_accents(c1)
    img1 = c1.outlined(INK)
    # Pure un-outlined twinkling gold & ruby-white treasure sparkles floating ABOVE the open lid!
    arr1 = np.array(img1, dtype=np.uint8)
    for sx, sy, rim in [(2, 2, g_hi), (21, 2, hx("#ff7a96")), (12, 8, g_hi), (22, 9, g_sp)]:
        arr1[sy, sx] = hx("#ffffff")
        if sy == 2:
            arr1[sy - 1, sx] = rim; arr1[sy + 1, sx] = rim
            arr1[sy, sx - 1] = rim; arr1[sy, sx + 1] = rim
        elif sy == 8:
            arr1[sy - 1, sx] = g_hi; arr1[sy, sx - 1] = g_hi; arr1[sy, sx + 1] = g_hi
    paste_frame(sheet, Image.fromarray(arr1, mode="RGBA"), 1, 0, 24, 24)

    return sheet


# =============================================================================
# 29. BOSSES SHEET — 144 x 144 (36x36, 4 cols x 4 rows, facing LEFT, y=33)
# Cols: 0=idle/walk0, 1=walk1, 2=attack, 3=hurt (matches enemies_sheet.png!)
# Rows: 0=king_slime, 1=admiral_crab, 2=ronin_raccoon, 3=emperor_seagull
# =============================================================================
def draw_boss_king_slime(anim: int) -> Image.Image:
    """Ch.2 Boss: huge mossy emerald mudslime w/ golden lotus-crown, bubbles & lily leaf crest."""
    c = PixelCanvas(36, 36)
    g_sp = hx("#ebffde")
    g_hi = hx("#96f07a")
    g_lt = hx("#56c45e")
    g_md = hx("#2d8a56")
    g_dk = hx("#195443")
    g_dp = hx("#103830")
    bub_h = hx("#f0ffff")
    bub_m = hx("#7cebe0")
    lf_hi = hx("#95b254")
    lf_md = hx("#69873d")
    lf_dk = hx("#385426")
    gd_sp = hx("#fffde0")
    gd_hi = hx("#ffe566")
    gd_md = hx("#e09619")
    gd_dk = hx("#9c5d0c")
    pk_hi = hx("#ffe0ec")
    pk_md = hx("#ff6e9c")
    pk_dk = hx("#b82e5c")

    dx = -2 if anim == 2 else (2 if anim == 3 else 0)
    bot_y = 31 if anim == 1 else 32
    if anim == 1:    # tall bouncy upward stretch!
        cx, top_y, rx = 18 + dx, 11, 11.4
    elif anim == 2:  # huge dramatic slime-slam lunge left!
        cx, top_y, rx = 17 + dx, 15, 14.2
    elif anim == 3:  # flattened comic wobble recoil!
        cx, top_y, rx = 19 + dx, 16, 13.8
    else:
        cx, top_y, rx = 18 + dx, 13, 12.6

    # Huge organic translucent-feel emerald jelly dome!
    for y in range(top_y, bot_y + 1):
        t = (y - top_y) / max(1.0, bot_y - top_y)
        half_w = rx * math.sin(min(1.0, t ** 0.70) * math.pi * 0.64)
        if y == bot_y:
            half_w *= 0.93
        x0 = max(1, int(math.floor(cx - half_w)))
        x1 = min(34, int(math.ceil(cx + half_w)))
        for x in range(x0, x1 + 1):
            nx = (x - cx) / max(1.0, rx)
            ny = (t - 0.42) * 2.0
            dot = -nx * 0.35 - ny * 0.65
            dith = (BAYER_4X4[y & 3, x & 3] - 0.5) * 0.14
            if y >= bot_y - 1:
                col = g_dp
            elif dot + dith > 0.50:
                col = g_hi
            elif dot + dith > 0.14:
                col = g_lt
            elif dot + dith > -0.26:
                col = g_md
            else:
                col = g_dk
            c.px(x, y, col)

    # Splashy dramatic forward-left jelly wave crest on attack lunge!
    if anim == 2:
        c.poly([(6, 23), (2, 20), (4, 27), (6, 30)], g_lt)
        c.line(2, 20, 5, 24, g_hi)
        c.px(2, 20, g_sp)
        c.px(4, 29, g_md)

    # Glossy glass-like curved specular jelly reflection arcs!
    c.line(int(cx - rx * 0.56), top_y + 5, int(cx - rx * 0.22), top_y + 2, g_sp)
    c.line(int(cx - rx * 0.60), top_y + 7, int(cx - rx * 0.48), top_y + 5, g_sp)
    c.px(int(cx - rx * 0.64), top_y + 9, hx("#ffffff"))
    c.px(int(cx + rx * 0.48), top_y + 6, g_hi)

    # Tiny suspended aqua-mint bubbles & mossy pebbles floating INSIDE the slime!
    b_shift = -1 if anim == 1 else (1 if anim == 3 else 0)
    for bx, by, big in [(cx + 6, bot_y - 7 + b_shift, True), (cx - 7, bot_y - 5, False), (cx + 3, bot_y - 11 + b_shift, False)]:
        if c.is_solid(bx, by):
            c.px(bx, by, bub_h)
            if big and c.is_solid(bx + 1, by + 1):
                c.px(bx + 1, by, bub_m)
                c.px(bx, by + 1, bub_m)
                c.px(bx + 1, by + 1, g_dk)
    # Muddy sunken leaf/pebble flecks near bottom
    for mx, my in [(cx - 6, bot_y - 2), (cx + 1, bot_y - 2), (cx + 6, bot_y - 3), (cx - 2, bot_y - 3)]:
        if c.is_solid(mx, my):
            c.px(mx, my, hx("#362b24"))

    # Notched pond lily-pad leaf crest sitting jauntily atop dome!
    ly = top_y
    c.ellipse(cx + 1, ly + 1, 7.6, 2.2, lf_md)
    c.hline(cx - 5, cx + 6, ly, lf_hi)
    c.hline(cx - 4, cx + 7, ly + 2, lf_dk)
    # Cute notched leaf V on right
    c.px(cx + 7, ly + 1, g_lt)

    # GLEAMING TILTED GOLDEN LOTUS-CROWN perched proudly atop lily pad!
    cr_x = cx + (2 if anim == 3 else 0)
    cr_y = ly - 1 - (1 if anim == 3 else 0)
    tilt = 1 if anim == 3 else 0
    c.poly([(cr_x - 6, cr_y - 1), (cr_x + 5, cr_y - 2 + tilt), (cr_x + 5, cr_y + 1 + tilt), (cr_x - 5, cr_y + 1)], gd_hi)
    c.hline(cr_x - 5, cr_x + 5, cr_y + 1, gd_dk)
    c.hline(cr_x - 5, cr_x + 4, cr_y, gd_md)
    # Ornate pointed gold lotus-crown spires!
    for ox, h_s in [(-5, 4), (-2, 5), (2, 5), (5, 4)]:
        c.vline(cr_x + ox, max(2, cr_y - h_s), cr_y, gd_hi)
        c.px(cr_x + ox, max(2, cr_y - h_s), gd_sp)
        c.px(cr_x + ox + 1, max(2, cr_y - h_s + 2), gd_md)
    # Blooming PINK ROYAL LOTUS blossom nestled right in center of crown!
    c.poly([(cr_x - 2, cr_y), (cr_x, max(2, cr_y - 6)), (cr_x + 2, cr_y)], pk_md)
    c.vline(cr_x, max(2, cr_y - 6), cr_y - 1, pk_hi)
    c.px(cr_x - 2, cr_y - 1, pk_dk); c.px(cr_x + 2, cr_y - 1, pk_dk)
    c.px(cr_x, cr_y - 1, gd_sp)

    # Cute GRUMPY FURROWED KING EYES facing LEFT!
    ey = top_y + int((bot_y - top_y) * 0.56)
    ex_l, ex_r = cx - 6, cx + 1
    if anim == 3:
        # Comic X_X hurt eyes!
        for ex in (ex_l, ex_r):
            c.px(ex - 1, ey - 1, INK); c.px(ex + 1, ey + 1, INK)
            c.px(ex + 1, ey - 1, INK); c.px(ex - 1, ey + 1, INK)
            c.px(ex, ey, INK)
        c.ellipse(cx - 3, ey + 3, 2.0, 1.1, g_dp)
    else:
        for ex in (ex_l, ex_r):
            c.rect(ex - 1, ey - 1, ex + 1, ey + 1, hx("#fffdf2"))
            c.rect(ex - 1, ey, ex, ey + 1, INK)
            c.px(ex + 1, ey - 1, hx("#ffffff"))
        # Grumpy diagonal king brows!
        c.line(ex_l - 2, ey - 2, ex_l + 1, ey - 1, INK)
        c.line(ex_r + 2, ey - 2, ex_r - 1, ey - 1, INK)
        # Cute glossy cheeks
        c.px(ex_l - 2, ey + 2, g_hi)
        c.px(ex_r + 2, ey + 2, g_hi)
        if anim == 2:
            # Big royal slime roar mouth!
            c.rect(cx - 5, ey + 2, cx, ey + 4, g_dp)
            c.hline(cx - 4, cx - 1, ey + 2, hx("#ebffd9"))
        else:
            # Pompous wobbly king frown
            c.hline(cx - 4, cx - 1, ey + 3, INK)
            c.px(cx - 5, ey + 4, INK); c.px(cx, ey + 4, INK)

    c.arr[33:, :] = 0
    return c.outlined(INK)


def draw_boss_admiral_crab(anim: int) -> Image.Image:
    """Ch.3 Boss: crimson-and-brass naval crab w/ indigo-gold tricorn hat & HUGE golden snapping claw!"""
    c = PixelCanvas(36, 36)
    r_sp = hx("#ff998a")
    r_hi = hx("#f26157")
    r_md = hx("#c73238")
    r_dk = hx("#821b27")
    r_dp = hx("#4d0e1a")
    gd_sp = hx("#fffde0")
    gd_hi = hx("#ffe566")
    gd_md = hx("#d99219")
    gd_dk = hx("#8c520b")
    nv_hi = hx("#4f5f9e")
    nv_md = hx("#2a3363")
    nv_dk = hx("#181d3d")
    wh = hx("#ffffff")

    dx = -1 if anim == 2 else (1 if anim == 3 else 0)
    dy = -1 if anim == 1 else 0

    # 6 sturdy jointed armored scuttling legs touching y=32 (outline y=33)!
    lift_a = 1 if anim == 1 else 0
    for i, (lx, dir_x) in enumerate([(13, -3), (17, -2), (21, 1), (25, 2), (28, 3)]):
        lf = lift_a if (i % 2 == 0) else (0 if anim != 1 else 0)
        foot_y = 32 - (1 if (anim == 1 and i % 2 == 1) else 0)
        c.line(lx + dx, 26 + dy, lx + dir_x + dx, foot_y, r_dk, thick=2)
        c.px(lx + dir_x + dx, 29 + dy, gd_md)  # Brass leg joint ring!
        c.px(lx + dir_x + dx, foot_y, r_dp)

    # Compact armored crimson-brass secondary back claw (right side)
    c.line(28 + dx, 23 + dy, 31 + dx, 20 + dy, r_dk, thick=2)
    c.ellipse_shaded(31 + dx, 19 + dy, 3.0, 2.5, r_hi, r_md, r_dk)
    c.px(29 + dx, 19 + dy, INK)
    c.px(32 + dx, 17 + dy, gd_hi)

    # Wide imposing chunky crimson naval-armored carapace shell (tall dome anchoring hat solidly!)
    c.ellipse_shaded(20 + dx, 21.5 + dy, 10.6, 7.6, r_hi, r_md, r_dk, spec=r_sp, lx=-0.25, ly=-0.65)
    c.hline(12 + dx, 28 + dx, 28 + dy, r_dp)
    # Chunky upper crimson brow dome supporting tricorn hat (zero floating gap!)
    c.ellipse_shaded(19.5 + dx, 15.5 + dy, 7.2, 4.2, r_hi, r_md, r_dk, lx=-0.3, ly=-0.7)
    # Compact navy-and-brass Admiral Naval Sash tucked across mid-shell (leaving rich crimson flanks visible!)
    c.rect(15 + dx, 23 + dy, 26 + dx, 26 + dy, nv_md)
    c.hline(15 + dx, 26 + dx, 23 + dy, gd_hi)
    c.hline(15 + dx, 26 + dx, 26 + dy, gd_md)
    for bx in (17, 20, 24):
        c.px(bx + dx, 24 + dy, gd_sp)  # Shiny brass admiral coat buttons!
    # Gleaming riveted brass carapace shoulder trim & golden fringe epaulette!
    c.hline(13 + dx, 27 + dx, 20 + dy, gd_hi)
    c.hline(13 + dx, 27 + dx, 21 + dy, gd_dk)
    for rx in (15, 20, 25):
        c.px(rx + dx, 20 + dy, gd_sp)
    c.rect(26 + dx, 20 + dy, 30 + dx, 22 + dy, gd_hi)
    c.px(27 + dx, 22 + dy, gd_dk); c.px(29 + dx, 22 + dy, gd_dk)  # Tassel fringe

    # Grumpy protruding admiral crab eyes nestled right beneath tricorn brim + eyepatch & white mustache!
    for ex, patch in [(15, False), (22, True)]:
        c.rect(ex - 2 + dx, 14 + dy, ex + 1 + dx, 17 + dy, hx("#fffbe8"))
        if anim == 3:
            c.px(ex - 1 + dx, 15 + dy, INK)
            c.px(ex + dx, 16 + dy, INK)
        elif patch:
            # Badass tiny admiral eyepatch on back eye + diagonal strap!
            c.rect(ex - 2 + dx, 14 + dy, ex + 1 + dx, 17 + dy, INK)
            c.px(ex + dx, 15 + dy, hx("#4e5669"))
            c.line(ex - 2 + dx, 14 + dy, ex + 3 + dx, 13 + dy, INK)
        else:
            c.rect(ex - 2 + dx, 15 + dy, ex - 1 + dx, 16 + dy, INK)
            c.px(ex + dx, 15 + dy, wh)
            c.hline(ex - 2 + dx, ex + 1 + dx, 14 + dy, INK)
    # Fluffy grumpy white salty sea-captain mustache!
    c.hline(13 + dx, 23 + dx, 18 + dy, wh)
    c.hline(14 + dx, 22 + dx, 19 + dy, hx("#d4dce6"))
    c.px(12 + dx, 19 + dy, wh); c.px(18 + dx, 19 + dy, r_dk)
    c.px(24 + dx, 19 + dy, wh)

    # INDIGO-GOLD TRICORN ADMIRAL HAT seated snugly right onto crab's crimson brow!
    hy = 12 + dy - (1 if anim == 3 else 0)
    c.poly([(9 + dx, hy), (15 + dx, hy - 6), (24 + dx, hy - 6), (31 + dx, hy), (27 + dx, hy + 2), (12 + dx, hy + 2)], nv_md)
    c.line(15 + dx, hy - 6, 24 + dx, hy - 6, nv_hi)
    c.poly([(16 + dx, hy - 6), (20 + dx, hy - 2), (24 + dx, hy - 6)], nv_hi)
    # Bold gleaming GOLDEN braided tricorn brim trim!
    c.line(9 + dx, hy, 15 + dx, hy - 6, gd_hi)
    c.line(24 + dx, hy - 6, 31 + dx, hy, gd_md)
    c.line(10 + dx, hy + 1, 19 + dx, hy - 1, gd_sp)
    c.line(19 + dx, hy - 1, 30 + dx, hy + 1, gd_md)
    # Golden anchor emblem + tiny crimson-white cockade plume on hat peak!
    c.px(19 + dx, hy - 4, gd_sp); c.px(19 + dx, hy - 3, gd_hi)
    c.px(18 + dx, hy - 3, gd_md); c.px(20 + dx, hy - 3, gd_md)
    c.poly([(24 + dx, hy - 6), (27 + dx, max(2, hy - 9)), (29 + dx, hy - 6)], r_hi)
    c.px(27 + dx, max(2, hy - 9), wh)

    # ONE HUGE GLEAMING GOLDEN SNAPPING CLAW hoisted dramatically on LEFT!
    cl_x = 8 + dx - (1 if anim == 2 else 0)
    cl_y = 20 + dy - (4 if anim == 1 else (1 if anim == 2 else -1))
    # Heavy brass arm strut joining claw to carapace
    c.line(13 + dx, 24 + dy, cl_x + 3, cl_y + 2, gd_dk, thick=3)
    c.line(13 + dx, 23 + dy, cl_x + 3, cl_y + 1, gd_md, thick=2)
    # Colossal golden pincer gauntlet!
    if anim == 2:
        # WIDE OPEN CRUSHING SNAP!!
        c.poly([(cl_x + 5, cl_y), (cl_x + 1, cl_y - 6), (max(1, cl_x - 6), cl_y - 4), (cl_x - 1, cl_y - 1)], gd_hi)
        c.line(cl_x + 1, cl_y - 6, max(1, cl_x - 5), cl_y - 4, gd_sp)
        c.poly([(cl_x + 5, cl_y + 2), (cl_x + 1, cl_y + 7), (max(1, cl_x - 6), cl_y + 5), (cl_x - 1, cl_y + 2)], gd_md)
        c.hline(max(1, cl_x - 5), cl_x + 1, cl_y + 6, gd_dk)
        # Sharp gleaming serrated teeth inside open jaw!
        c.px(max(2, cl_x - 4), cl_y - 2, gd_sp); c.px(max(2, cl_x - 2), cl_y - 1, gd_sp)
        c.px(max(2, cl_x - 4), cl_y + 3, gd_hi)
        c.ellipse_shaded(cl_x + 3, cl_y + 1, 3.6, 3.6, gd_hi, gd_md, gd_dk, spec=gd_sp)
    else:
        c.ellipse_shaded(cl_x, cl_y, 6.2, 4.8, gd_hi, gd_md, gd_dk, spec=gd_sp, lx=-0.35, ly=-0.65)
        # Crisp curved snapping jaw slit + serrated tooth glint!
        c.line(max(2, cl_x - 6), cl_y + 1, cl_x - 1, cl_y + 1, INK)
        c.px(cl_x, cl_y, INK)
        c.px(max(2, cl_x - 4), cl_y, gd_sp)
        c.px(max(2, cl_x - 2), cl_y + 2, gd_sp)
        # Bright metallic shine line across golden claw dome
        c.line(cl_x - 3, cl_y - 3, cl_x + 2, cl_y - 3, gd_sp)

    c.arr[33:, :] = 0
    return c.outlined(INK)


def draw_boss_ronin_raccoon(anim: int) -> Image.Image:
    """Ch.4 Boss: bandit raccoon samurai w/ woven bamboo kasa hat, indigo sakura haori & fish-katana!"""
    c = PixelCanvas(36, 36)
    g_hi = hx("#b0acb8")
    g_md = hx("#787382")
    g_dk = hx("#4d4957")
    mask = hx("#231e2c")
    wh = hx("#f2efe9")
    in_sp = hx("#6975bd")
    in_hi = hx("#475194")
    in_md = hx("#292e5e")
    in_dk = hx("#171938")
    sk_hi = hx("#ffd1e2")
    sk_md = hx("#ff85b0")
    bm_sp = hx("#fff2b8")
    bm_hi = hx("#f2c866")
    bm_md = hx("#bd8630")
    bm_dk = hx("#784d16")
    r_hi = hx("#eb4654")
    r_dk = hx("#8f1b2c")
    st_sp = hx("#ffffff")
    st_hi = hx("#d4e0ed")
    st_md = hx("#7c8ea3")
    gd = hx("#ffe054")

    dx = -1 if anim == 2 else (1 if anim == 3 else 0)
    dy = -1 if anim == 1 else 0

    # Fluffy banded striped raccoon tail billowing behind right (strictly inside x<=34!)
    tpts = [(24, 27), (27, 25), (30, 23), (32, 20), (32, 17)]
    for i, (tx, ty_p) in enumerate(tpts):
        xx = min(33, tx + dx)
        col = mask if (i % 2 == 1) else g_hi
        c.rect(xx - 1, ty_p + dy - 1, xx + 1, ty_p + dy + 1, mask if (i % 2 == 1) else g_md)
        c.px(xx - 1, ty_p + dy - 1, col)

    # Sturdy samurai legs / wooden geta sandals touching y=32 (outline y=33)!
    if anim == 1:
        c.rect(13 + dx, 28, 16 + dx, 31, mask)
        c.hline(12 + dx, 16 + dx, 31, bm_md)
        c.rect(20 + dx, 28, 23 + dx, 32, mask)
        c.hline(19 + dx, 23 + dx, 32, bm_md)
    elif anim == 2:
        c.rect(10 + dx, 28, 13 + dx, 32, mask)
        c.hline(9 + dx, 13 + dx, 32, bm_md)
        c.rect(21 + dx, 28, 24 + dx, 32, mask)
        c.hline(20 + dx, 24 + dx, 32, bm_md)
    else:
        c.rect(13 + dx, 28, 16 + dx, 32, mask)
        c.hline(12 + dx, 16 + dx, 32, bm_md)
        c.rect(20 + dx, 28, 23 + dx, 32, mask)
        c.hline(19 + dx, 23 + dx, 32, bm_md)

    # Billowing DEEP-INDIGO HAORI SAMURAI CLOAK sweeping dynamically back-right!
    flare = 2 if anim in (1, 2) else 0
    c.poly(
        [
            (13 + dx, 17 + dy),
            (24 + dx, 17 + dy),
            (min(33, 30 + dx + flare), 28 + dy),
            (11 + dx, 29 + dy),
        ],
        in_md,
    )
    c.line(14 + dx, 18 + dy, 12 + dx, 28 + dy, in_hi)
    c.line(23 + dx, 18 + dy, min(32, 29 + dx + flare), 27 + dy, in_hi)
    c.hline(11 + dx, min(33, 30 + dx + flare), 29 + dy, in_dk)
    # Crisp white inner kimono V-collar + crimson obi sash belt!
    c.poly([(15 + dx, 17 + dy), (19 + dx, 17 + dy), (17 + dx, 22 + dy)], wh)
    c.hline(13 + dx, 24 + dx, 24 + dy, r_hi)
    c.hline(13 + dx, 24 + dx, 25 + dy, r_dk)
    c.px(17 + dx, 24 + dy, gd)  # Sash cord knot
    # Adorable PASTEL-PINK SAKURA BLOSSOM CREST on billowing indigo haori!!
    scx, scy = 24 + dx, 23 + dy
    c.px(scx, scy - 1, sk_hi); c.px(scx - 1, scy, sk_md)
    c.px(scx + 1, scy, sk_md); c.px(scx, scy + 1, sk_hi)
    c.px(scx, scy, gd)
    c.px(scx - 2, scy + 3, sk_md)  # Falling petal accent on hem!

    # Raccoon head peeking coolly beneath deep kasa hat shadow!
    hx_c, hy_c = 17 + dx, 15 + dy
    c.ellipse_shaded(hx_c, hy_c, 6.2, 4.2, g_hi, g_md, g_dk, lx=-0.25, ly=-0.5)
    # Dark bandit eye mask & fierce glowing golden samurai eyes squinting LEFT!
    c.rect(hx_c - 5, hy_c - 1, hx_c + 4, hy_c + 1, mask)
    c.rect(hx_c - 6, hy_c + 1, hx_c - 1, hy_c + 2, wh)  # Pointy white snout
    c.px(hx_c - 6, hy_c + 1, mask)                      # Nose tip
    # Crimson kasa hat chin-strap ribbon!
    c.line(hx_c - 2, hy_c + 2, hx_c + 1, hy_c + 4, r_hi)
    if anim == 3:
        c.rect(hx_c - 4, hy_c - 1, hx_c - 3, hy_c, wh)
        c.rect(hx_c, hy_c - 1, hx_c + 1, hy_c, wh)
    else:
        c.hline(hx_c - 4, hx_c - 3, hy_c, gd)
        c.px(hx_c - 4, hy_c, hx("#fffbe0"))
        c.hline(hx_c, hx_c + 1, hy_c, gd)

    # WIDE CONICAL WOVEN BAMBOO KASA SAMURAI HAT (x=4..31, y=4..13)!
    ky = 12 + dy - (1 if anim == 3 else 0)
    tip_y = max(3, ky - 8)
    c.poly([(max(2, 5 + dx), ky), (17 + dx, tip_y), (min(33, 30 + dx), ky)], bm_md)
    # Radiating woven bamboo ribs & sunny left conical highlight!
    c.poly([(max(2, 5 + dx), ky), (17 + dx, tip_y), (16 + dx, ky)], bm_hi)
    c.line(max(3, 6 + dx), ky, 17 + dx, tip_y, bm_sp)
    for rx in (10, 14, 18, 22, 26):
        c.line(17 + dx, tip_y + 1, min(32, rx + dx), ky, bm_dk)
    # Concentric horizontal bamboo weave rings!
    c.hline(12 + dx, 22 + dx, tip_y + 4, bm_dk)
    c.hline(max(2, 5 + dx), min(33, 30 + dx), ky, bm_dk)
    c.hline(max(3, 6 + dx), 18 + dx, ky - 1, bm_sp)
    # Cute little woven top knot cap
    c.rect(16 + dx, tip_y, 18 + dx, tip_y + 1, r_hi)
    c.px(17 + dx, tip_y, gd)

    # GLEAMING FISH-SKEWER KATANA BLADE held pointed LEFT!
    if anim == 2:
        # Dramatic horizontal Iaido slash lunge ALL THE WAY left!
        c.hline(1, 14, 21, st_sp)
        c.hline(2, 14, 22, st_hi)
        c.hline(4, 14, 23, st_md)
        c.vline(14, 19, 24, gd)          # Golden tsuba guard!
        c.rect(15, 21, 18, 22, r_hi)     # Wrapped hilt
        c.rect(15, 20, 17, 23, mask)     # Front paw gripping hilt
        # Hilarious tiny roasted fish-skewer charm dangling/mounted on blade base!
        c.rect(9, 20, 11, 21, hx("#ff9c73"))
        c.px(10, 20, hx("#fff0c2"))
    elif anim == 3:
        # Knocked slightly tilted up on hurt recoil
        c.line(15, 21, 5, 16, st_hi)
        c.line(15, 22, 6, 17, st_md)
        c.rect(14, 20, 15, 22, gd)
    else:
        by_k = 22 + dy
        c.line(14 + dx, by_k, max(1, 2 + dx), by_k - 2, st_sp)
        c.line(14 + dx, by_k + 1, max(2, 3 + dx), by_k - 1, st_md)
        c.vline(14 + dx, by_k - 2, by_k + 2, gd)      # Golden fish-tsuba guard!
        c.hline(15 + dx, 18 + dx, by_k, r_hi)         # Wrapped katana hilt
        c.rect(14 + dx, by_k, 16 + dx, by_k + 2, mask)
        # Cute tiny golden-coral grilled fish-skewer silhouette skewered on tip!
        c.rect(7 + dx, by_k - 2, 9 + dx, by_k, hx("#ff9966"))
        c.px(8 + dx, by_k - 2, hx("#ffe8a3"))
        c.px(10 + dx, by_k - 1, hx("#d45d3b"))

    c.arr[33:, :] = 0
    return c.outlined(INK)


def draw_boss_emperor_seagull(anim: int) -> Image.Image:
    """Ch.5 FINAL BOSS: rotund pompous snowy-white Emperor Seagull w/ sideways Golden Sardine Crown & plum ermine cape!"""
    c = PixelCanvas(36, 36)
    wh_sp = hx("#ffffff")
    wh_lt = hx("#f5f2eb")
    wh_md = hx("#d4dae6")
    wh_dk = hx("#9aa6ba")
    sl_hi = hx("#92a1b5")
    sl_md = hx("#617085")
    sl_dk = hx("#394254")
    sl_dp = hx("#212633")
    pl_hi = hx("#b0428a")
    pl_md = hx("#75225c")
    pl_dk = hx("#451138")
    gd_sp = hx("#fffde0")
    gd_hi = hx("#ffe566")
    gd_md = hx("#e09619")
    gd_dk = hx("#9c5d0c")
    bk_hi = hx("#ffe05c")
    bk_md = hx("#f09d1f")
    bk_dk = hx("#a65a0e")
    ruby = hx("#ff2e54")
    aqua = hx("#45e8d8")

    dx = -1 if anim == 2 else (1 if anim == 3 else 0)
    dy = -1 if anim == 1 else 0

    # DRAMATIC ROYAL PLUM-AND-GOLD VELVET CAPE billowing behind right!
    flare = 2 if anim in (1, 2) else 0
    c.poly(
        [
            (17 + dx, 15 + dy),
            (min(33, 30 + dx + flare), 16 + dy - (1 if anim == 1 else 0)),
            (34, 30),
            (22 + dx, 31),
            (18 + dx, 25 + dy),
        ],
        pl_md,
    )
    c.line(19 + dx, 16 + dy, min(32, 29 + dx + flare), 17 + dy, pl_hi)
    c.line(23 + dx, 22 + dy, 33, 25, pl_hi)
    c.line(24 + dx, 26, 33, 29, pl_dk)
    c.hline(22 + dx, 33, 30, gd_hi)  # Embroidered gold royal hem!
    c.hline(23 + dx, 33, 31, gd_dk)

    # Sturdy webbed orange seagull feet grounded at y=32 (outline y=33)!
    if anim == 1:
        c.rect(12 + dx, 29, 14 + dx, 31, bk_md); c.hline(9 + dx, 15 + dx, 31, bk_hi)
        c.rect(19 + dx, 29, 21 + dx, 32, bk_md); c.hline(16 + dx, 22 + dx, 32, bk_hi)
    else:
        c.rect(12 + dx, 28, 14 + dx, 32, bk_md); c.hline(8 + dx, 15 + dx, 32, bk_hi)
        c.rect(19 + dx, 28, 21 + dx, 32, bk_md); c.hline(16 + dx, 22 + dx, 32, bk_hi)

    # HILARIOUSLY ROUND ABSOLUTE-UNIT SNOWY-WHITE SEAGULL BODY!!
    c.ellipse_shaded(16.5 + dx, 22.5 + dy, 10.2, 8.2, wh_lt, wh_md, wh_dk, spec=wh_sp, lx=-0.4, ly=-0.6)
    # Puffed smug glistening belly chest highlight!
    c.ellipse(12 + dx, 22 + dy, 4.8, 5.2, wh_sp)
    c.ellipse(13 + dx, 23 + dy, 4.0, 4.5, wh_lt)
    # Fluffy chest feather scallops
    c.px(10 + dx, 25 + dy, wh_md); c.px(13 + dx, 27 + dy, wh_dk)

    # Spotted snow-white ERMINE ROYAL COLLAR & giant ruby imperial brooch!
    c.ellipse(15.5 + dx, 16.5 + dy, 8.4, 2.4, hx("#faf2e1"))
    c.hline(9 + dx, 22 + dx, 18 + dy, hx("#d9ccb2"))
    for sx in (10, 14, 18, 21):
        c.px(sx + dx, 16 + dy, INK)
    c.rect(11 + dx, 17 + dy, 13 + dx, 19 + dy, gd_hi)
    c.px(12 + dx, 18 + dy, ruby)
    c.px(11 + dx, 17 + dy, gd_sp)

    # Plump pompous round snowy gull head
    hx_c, hy_c = 14 + dx, 12 + dy
    c.ellipse_shaded(hx_c, hy_c, 6.4, 5.0, wh_lt, wh_md, wh_dk, spec=wh_sp, lx=-0.35, ly=-0.7)
    # Slate-grey gull back mantle wrapping into WIDE REGAL FLAPPING WINGS!
    if anim in (1, 2):
        # Wide soaring dramatic slate-grey wing w/ crisp charcoal flight-feather tips!
        c.poly([(17 + dx, 19 + dy), (25 + dx, 7 + dy), (33, 9 + dy), (34, 15 + dy), (25 + dx, 23 + dy)], sl_md)
        c.line(18 + dx, 18 + dy, 26 + dx, 8 + dy, sl_hi)
        c.line(25 + dx, 8 + dy, 33, 9 + dy, wh_sp)  # Crisp white gull wing leading edge!
        c.poly([(29, 9 + dy), (33, 9 + dy), (34, 15 + dy), (29, 16 + dy)], sl_dp)
        c.px(32, 11 + dy, wh_sp); c.px(32, 14 + dy, wh_sp)  # Gull wingtip mirrors!
        c.line(22 + dx, 20 + dy, 30, 14 + dy, sl_dk)
    elif anim == 3:
        # Hilariously flailing ruffled wing!
        c.poly([(18 + dx, 20 + dy), (29 + dx, 13 + dy), (32, 19 + dy), (23 + dx, 25 + dy)], sl_md)
        c.line(20 + dx, 19 + dy, 28 + dx, 14 + dy, sl_hi)
        c.rect(28, 15 + dy, 31, 18 + dy, sl_dp)
    else:
        # Smug folded regal slate-grey wing w/ charcoal tip!
        c.ellipse_shaded(22 + dx, 21 + dy, 6.6, 4.4, sl_hi, sl_md, sl_dk, lx=-0.3, ly=-0.6)
        c.poly([(25 + dx, 20 + dy), (30 + dx, 22 + dy), (27 + dx, 25 + dy), (23 + dx, 24 + dy)], sl_dp)
        c.px(28 + dx, 22 + dy, wh_sp)
        c.line(17 + dx, 20 + dy, 24 + dx, 19 + dy, wh_lt)

    # ANGRY HOOKED GOLDEN SEAGULL BEAK (w/ iconic red seagull lower-bill spot!)
    if anim == 2:
        # Wide open shrieking "MINE!!" final-boss roar!
        c.poly([(9 + dx, 10 + dy), (1, 9 + dy), (9 + dx, 13 + dy)], bk_hi)
        c.line(8 + dx, 10 + dy, 2, 9 + dy, hx("#fff7b8"))
        c.poly([(9 + dx, 14 + dy), (2, 18 + dy), (9 + dx, 17 + dy)], bk_md)
        c.px(4, 16 + dy, ruby)  # Authentic red seagull bill spot!
        c.rect(5 + dx, 13 + dy, 8 + dx, 14 + dy, hx("#d43b55"))
    else:
        c.poly([(9 + dx, 11 + dy), (1, 13 + dy), (2, 15 + dy), (9 + dx, 15 + dy)], bk_hi)
        c.line(8 + dx, 11 + dy, 2, 12 + dy, hx("#fff7b8"))
        c.hline(3, 8 + dx, 15 + dy, bk_md)
        c.px(1, 14 + dy, bk_dk)
        c.px(4, 15 + dy, ruby)  # Authentic red seagull bill spot!
        c.hline(3, 8 + dx, 14 + dy, INK_SOFT)

    # Pompous angry glaring seagull eye!
    if anim == 3:
        c.rect(hx_c - 4, hy_c - 2, hx_c - 1, hy_c + 1, gd_hi)
        c.rect(hx_c - 3, hy_c - 1, hx_c - 2, hy_c, wh_sp)
        c.px(hx_c - 3, hy_c, INK)
    else:
        c.rect(hx_c - 4, hy_c - 1, hx_c - 1, hy_c + 1, gd_hi)
        c.px(hx_c - 3, hy_c, INK)
        c.px(hx_c - 2, hy_c - 1, wh_sp)
        # Dramatic thick scowling gull brow!
        c.line(hx_c - 5, hy_c - 2, hx_c - 1, hy_c - 1, INK)
        c.hline(hx_c - 4, hx_c - 1, hy_c - 2, sl_md)

    # THE STOLEN GOLDEN SARDINE CROWN — TILTED SIDEWAYS JAUNTILY ON HEAD!!
    cy_l = 7 + dy - (1 if anim == 3 else 0)
    cy_r = 4 + dy - (1 if anim == 3 else 0)
    c.poly([(9 + dx, cy_l), (20 + dx, cy_r), (21 + dx, cy_r + 3), (10 + dx, cy_l + 3)], gd_hi)
    c.line(10 + dx, cy_l + 2, 21 + dx, cy_r + 2, gd_md)
    c.line(10 + dx, cy_l + 3, 20 + dx, cy_r + 3, gd_dk)
    # Forked golden sardine tail fin poking up-right!
    c.poly([(20 + dx, cy_r + 1), (24 + dx, max(1, cy_r - 2)), (23 + dx, cy_r + 4)], gd_hi)
    c.px(24 + dx, max(1, cy_r - 2), gd_sp)
    # Tiny sardine eye on left snout of tilted crown
    c.px(8 + dx, cy_l + 1, gd_hi); c.px(10 + dx, cy_l + 1, INK)
    # Tilted royal crown spikes!
    for sx, sy, sh in [(11, cy_l, 3), (14, cy_l - 1, 4), (18, cy_r + 1, 3)]:
        c.vline(sx + dx, max(1, sy - sh), sy, gd_hi)
        c.px(sx + dx, max(1, sy - sh), gd_sp)
        c.px(sx + dx + 1, max(1, sy - sh + 1), gd_md)
    # Gleaming center RUBY & side AQUA jewels!
    c.rect(14 + dx, cy_l - 1, 15 + dx, cy_l, ruby)
    c.px(14 + dx, cy_l - 1, hx("#ffc2cf"))
    c.px(12 + dx, cy_l + 1, aqua)
    c.px(18 + dx, cy_r + 1, aqua)

    c.arr[33:, :] = 0
    return c.outlined(INK)


def build_bosses_sheet() -> Image.Image:
    """144 x 144 (36x36, 4 cols x 4 rows, facing LEFT, grounded y=33) Chapter 2-5 Bosses."""
    sheet = Image.new("RGBA", (144, 144), TRANSPARENT)
    drawers = [
        draw_boss_king_slime,
        draw_boss_admiral_crab,
        draw_boss_ronin_raccoon,
        draw_boss_emperor_seagull,
    ]
    for r, fn in enumerate(drawers):
        for col in range(4):
            paste_frame(sheet, fn(col), col, r, 36, 36)
    return sheet


# =============================================================================
# 30. SARDINE CANNON MISSILE — 48 x 24 (facing RIGHT)
# Comical giant gleaming silver-gold flying Sardine Wave Missile w/ frothy splash crest!
# =============================================================================
def build_sardine_cannon() -> Image.Image:
    """48 x 24 giant gleaming silver-gold Sardine Wave Missile wrapped in frothy aqua-cream splash."""
    c = PixelCanvas(48, 24)
    w_w = hx("#ffffff")
    w_fm = hx("#e8f5ee")   # Foam cream
    w_aq = hx("#7ce8f2")   # Bright shallow aqua
    w_md = hx("#349ab0")   # Mid ocean teal
    w_dk = hx("#1c5870")   # Deep wave shadow
    sv_sp = hx("#f5fbff")
    sv_hi = hx("#d4ecf2")
    sv_md = hx("#89bac7")
    sv_dk = hx("#2b667d")
    gd_sp = hx("#fffde0")
    gd_hi = hx("#ffe566")
    gd_md = hx("#e09619")
    gd_dk = hx("#9c5d0c")

    # Rear jet-stream foaming wave wake shooting LEFT behind tail (x=2..26, y=3..20)!
    c.poly([(2, 12), (10, 6), (26, 4), (32, 12), (26, 20), (10, 18)], w_md)
    c.poly([(5, 12), (14, 7), (26, 6), (28, 12), (24, 17), (12, 16)], w_aq)
    c.hline(3, 16, 12, w_fm)
    c.line(6, 9, 19, 6, w_fm)
    c.line(6, 15, 19, 18, w_dk)
    # Curling frothy upper & lower wave crests flanking the missile!
    c.poly([(14, 5), (20, 2), (29, 3), (35, 6), (26, 7)], w_aq)
    c.line(16, 4, 21, 2, w_w); c.hline(21, 28, 2, w_fm)
    c.poly([(14, 19), (21, 22), (31, 21), (36, 18), (26, 17)], w_dk)
    c.line(16, 20, 22, 22, w_aq); c.hline(22, 30, 21, w_md)

    # GIANT FORKED GOLDEN-SILVER TURBINE TAIL FIN kicking LEFT (x=7..15)!
    c.poly([(15, 12), (7, 4), (11, 12), (7, 20)], gd_hi)
    c.line(14, 10, 8, 4, gd_sp)
    c.line(14, 14, 8, 20, gd_dk)
    c.poly([(15, 12), (10, 7), (12, 12), (10, 17)], sv_md)

    # HERO GIANT TORPEDO-PLUMP FLYING SARDINE BODY (x=13..43, y=5..19)!
    c.ellipse_shaded(28, 12, 14.8, 6.2, sv_hi, sv_md, sv_dk, spec=sv_sp, lx=0.1, ly=-0.75)
    # Rich metallic deep ocean-teal dorsal back
    c.ellipse(28, 8.0, 12.6, 2.4, sv_dk)
    c.hline(19, 37, 6, hx("#438da6"))
    # Dazzling gleaming horizontal silver-white missile reflection stripe!
    c.hline(16, 40, 11, w_w)
    c.hline(17, 39, 12, sv_sp)
    c.hline(18, 37, 16, sv_hi)
    # Iconic sardine lateral dark teal shimmer spots
    for sx in (19, 22, 25, 28, 31):
        c.px(sx, 9, hx("#194054"))
        c.px(sx, 10, w_aq)

    # ROYAL GOLDEN ARMOR MISSILE BANDS & ROCKET NOSE-CONE RING!
    for gx in (21, 33):
        for y in range(6, 19):
            if c.is_solid(gx, y):
                c.px(gx, y, gd_sp if 10 <= y <= 12 else (gd_hi if y < 14 else gd_md))
                c.px(gx - 1, y, gd_hi if y < 14 else gd_dk)
    # Golden racing nose-tip cap pointing RIGHT (x=41..44)!
    c.poly([(40, 9), (44, 12), (40, 15)], gd_hi)
    c.line(40, 9, 43, 11, gd_sp)
    c.line(40, 15, 43, 13, gd_dk)
    c.px(44, 12, w_w)

    # Swept golden dorsal & ventral rocket fins!
    c.poly([(24, 6), (20, 2), (28, 5)], gd_hi)
    c.line(21, 2, 27, 5, gd_sp)
    c.poly([(23, 18), (20, 21), (27, 18)], gd_md)
    # Swept golden side pectoral wing-fin
    c.poly([(29, 13), (24, 16), (29, 16)], gd_hi)
    c.line(29, 13, 25, 15, gd_sp)

    # HILARIOUS DETERMINED HEROIC WIDE SARDINE EYE & BATTLE GRIN!!
    c.rect(35, 9, 38, 12, w_w)
    c.rect(37, 10, 38, 11, INK)
    c.px(36, 10, w_w)
    c.px(38, 10, w_w)
    # Fierce angled heroic eyebrow!
    c.line(35, 8, 38, 9, INK)
    c.px(35, 9, INK)
    # Cheeky heroic battle-smirk & gill crescent!
    c.hline(39, 41, 14, INK)
    c.px(38, 13, INK_SOFT)
    c.vline(34, 10, 14, sv_dk)

    # FOREGROUND CURLING FROTHY BOW-SPLASH COLLAR wrapping around flanks & belly!
    c.poly([(31, 18), (37, 15), (42, 16), (38, 19), (30, 21)], w_aq)
    c.line(33, 17, 41, 16, w_w)
    c.hline(31, 38, 19, w_fm)
    c.poly([(31, 6), (37, 8), (41, 7), (36, 4), (29, 4)], w_fm)
    c.line(32, 4, 39, 6, w_w)
    # Dynamic speed-foam ribs hugging waist
    for fx, fy in [(20, 15), (21, 16), (22, 16), (16, 14), (17, 8), (18, 7), (35, 16), (36, 15)]:
        c.px(fx, fy, w_w)

    img = c.outlined(INK)
    # Un-outlined high-speed pixel spray droplets & supersonic golden nose glints!
    arr = np.array(img, dtype=np.uint8)
    for dx_p, dy_p, col in [
        (1, 7, w_fm), (2, 17, w_aq), (4, 4, w_w), (5, 19, w_fm), (11, 2, w_w), (12, 21, w_aq),
        (45, 7, w_w), (46, 7, gd_hi), (45, 6, gd_hi), (45, 8, gd_hi), (44, 7, gd_hi),
        (45, 16, w_fm), (46, 12, w_w),
    ]:
        arr[dy_p, dx_p] = col
    return Image.fromarray(arr, mode="RGBA")


# =============================================================================
# 31. HATS SHEET 2 — 256 x 32 (32x32, 8 cols x 1 row, exact cats_sheet anchor)
# 0:chef_toque, 1:samurai_kabuto, 2:mushroom_cap, 3:bee_hood,
# 4:witch_bow, 5:lantern_hat, 6:flower_wreath, 7:melon_helm
# =============================================================================
def draw_hat2_frame(idx: int) -> Image.Image:
    c = PixelCanvas(32, 32)

    if idx == 0:
        # CHEF TOQUE (tall puffy pleated white chef hat w/ crimson band!)
        wh_sp = hx("#ffffff")
        wh_lt = hx("#f2f4f8")
        wh_md = hx("#cfd6e2")
        wh_dk = hx("#9ca6b8")
        r_hi = hx("#ff636b")
        r_md = hx("#d9323e")
        r_dk = hx("#8f1a27")

        # Tall puffy multi-lobe cloud toque crown (y=2..9)!
        c.ellipse_shaded(11, 5.5, 3.6, 3.0, wh_sp, wh_lt, wh_md, lx=-0.3, ly=-0.7)
        c.ellipse_shaded(21, 5.5, 3.6, 3.0, wh_lt, wh_md, wh_dk, lx=-0.3, ly=-0.7)
        c.ellipse_shaded(16, 4.4, 4.4, 3.1, wh_sp, wh_lt, wh_md, lx=-0.3, ly=-0.7)
        # Cylindrical pleated white collar trunk covering ears cleanly (x=10..22, y=7..11)
        c.rect(10, 7, 22, 11, wh_lt)
        c.vline(10, 7, 11, wh_sp)
        c.rect(20, 7, 22, 11, wh_md)
        # Crisp vertical chef toque pleat folds!
        for px in (12, 15, 18, 20):
            c.vline(px, 6, 10, wh_dk if px >= 18 else wh_md)
        c.hline(12, 18, 2, wh_sp)
        # Dapper crimson chef band across forehead (y=11..13)
        c.rect(10, 11, 22, 13, r_md)
        c.hline(10, 19, 11, r_hi)
        c.hline(10, 22, 13, r_dk)
        c.px(19, 12, hx("#ffe566"))  # Tiny gold chef pin button!
        return c.outlined(INK)

    if idx == 1:
        # SAMURAI KABUTO (crimson-lacquer & charcoal helmet w/ gleaming golden crescent horns!)
        ch_hi = hx("#545b6e")
        ch_md = hx("#323745")
        ch_dk = hx("#1f222e")
        r_hi = hx("#f24952")
        r_md = hx("#b82330")
        r_dk = hx("#751220")
        g_sp = hx("#fffde0")
        g_hi = hx("#ffe566")
        g_md = hx("#e09619")
        g_dk = hx("#9c5d0c")

        # Flared layered crimson-lacquer neck guard (shikoro) fanning out at sides behind cheeks!
        c.poly([(9, 11), (5, 16), (9, 17), (10, 13)], r_md)
        c.line(8, 12, 5, 16, r_hi)
        c.hline(6, 9, 14, ch_dk); c.hline(5, 9, 16, r_dk)
        c.poly([(22, 11), (26, 15), (23, 16), (22, 13)], r_dk)
        c.hline(23, 25, 14, ch_dk)

        # Riveted charcoal-iron domed kabuto bowl covering ears (x=9..23, y=7..13)
        c.ellipse_shaded(16, 10.2, 7.2, 3.6, ch_hi, ch_md, ch_dk, lx=-0.35, ly=-0.7)
        c.rect(10, 10, 22, 13, ch_md)
        c.vline(13, 8, 12, ch_hi); c.vline(16, 7, 12, ch_dk); c.vline(19, 8, 12, ch_dk)
        # Keep face area below visor open so cat's full y=15..16 eyes gleam beneath!
        for yy in range(14, 17):
            for xx in range(10, 23):
                c.erase(xx, yy)
        # Crimson-lacquer flared visor brow (mabizashi) lifted 1px so full cat eyes shine fiercely below!
        c.hline(9, 24, 11, r_hi)
        c.hline(8, 25, 12, r_md)
        c.hline(9, 24, 13, r_dk)
        # Tiny golden front crest gem socket
        c.rect(16, 9, 18, 11, g_hi)
        c.px(17, 10, r_hi)

        # GLEAMING GOLDEN CRESCENT HORNS (kuwagata) sweeping grandly up-left & up-right!
        c.poly([(16, 10), (11, 6), (8, 2), (10, 2), (14, 7), (17, 9)], g_hi)
        c.line(8, 2, 14, 7, g_sp)
        c.poly([(18, 10), (22, 6), (25, 2), (23, 2), (20, 7), (17, 9)], g_hi)
        c.line(23, 2, 19, 7, g_sp)
        c.line(25, 2, 22, 7, g_md)
        c.px(16, 10, g_dk); c.px(18, 10, g_dk)
        return c.outlined(INK)

    if idx == 2:
        # MUSHROOM CAP (adorable plump red-and-cream spotted toadstool mushroom cap!)
        r_sp = hx("#ff8075")
        r_hi = hx("#eb4242")
        r_md = hx("#c42530")
        r_dk = hx("#7d1522")
        sp_h = hx("#fffbf0")
        sp_m = hx("#f0e1c4")
        gl_l = hx("#e8d5b3")
        gl_d = hx("#bfa682")

        # Soft ribbed cream toadstool gills rim underneath (y=10..12 so cat's full eyes shine at y=15..16!)
        c.ellipse(16, 10.6, 9.6, 2.0, gl_l)
        for gx in range(8, 25, 2):
            c.px(gx, 11, gl_d)
        c.hline(9, 23, 12, gl_d)

        # Big plump domed toadstool cap (x=5..27, y=3..11)!
        c.ellipse_shaded(16, 8.2, 10.6, 5.0, r_hi, r_md, r_dk, spec=r_sp, lx=-0.35, ly=-0.7)
        c.hline(6, 26, 10, r_md)
        c.hline(7, 25, 11, r_dk)
        # Re-open cute curved cream gill peek at bottom lip (y=11..12)
        c.hline(9, 23, 11, gl_l)
        for gx in (11, 14, 17, 20):
            c.px(gx, 11, gl_d)
        c.arr[13:, :] = 0

        # Adorable plump cream toadstool polka-dot spots!
        c.ellipse(11, 6.2, 2.0, 1.6, sp_h); c.px(12, 7, sp_m)
        c.ellipse(18, 5.0, 1.8, 1.4, sp_h); c.px(19, 6, sp_m)
        c.ellipse(23, 8.0, 1.5, 1.2, sp_m); c.px(22, 8, sp_h)
        c.rect(7, 8, 8, 9, sp_h)
        c.px(15, 8, sp_h); c.px(16, 8, sp_m)
        return c.outlined(INK)

    if idx == 3:
        # BEE HOOD (fuzzy golden-yellow & charcoal striped bumblebee hood w/ 2 bouncy antennae!)
        y_sp = hx("#fff9b8")
        y_hi = hx("#ffe24d")
        y_md = hx("#f0b822")
        y_dk = hx("#b87b12")
        st = hx("#2b2636")
        st_h = hx("#453f57")

        # Two bouncy cute pixel antennae w/ golden bobble tips!
        c.line(12, 8, 9, 4, st)
        c.rect(8, 2, 10, 4, y_hi); c.px(8, 2, y_sp); c.px(10, 4, y_dk)
        c.line(20, 8, 23, 4, st)
        c.rect(22, 2, 24, 4, y_hi); c.px(22, 2, y_sp); c.px(24, 4, y_dk)

        # Cozy hood wrapping crown, ears & cheeks (matches frog_hood alignment!)
        c.ellipse_shaded(16, 13.5, 7.2, 5.2, y_hi, y_md, y_dk, spec=y_sp, lx=-0.3, ly=-0.7)
        c.rect(9, 14, 12, 19, y_md)
        c.vline(9, 14, 18, y_hi)
        c.rect(22, 14, 23, 18, y_dk)
        c.hline(11, 21, 20, y_dk)
        # Iconic bold fuzzy charcoal bumblebee stripes arcing across hood crown!
        for sx in (11, 16, 21):
            c.vline(sx, 8, 13, st)
            c.px(sx, 9, st_h)
            if sx == 16:
                c.vline(sx - 1, 8, 12, st)
        c.hline(9, 11, 16, st)
        c.hline(9, 11, 18, st)
        # Cute rosy fuzzy cheek nub
        c.px(10, 12, y_sp); c.px(13, 9, y_sp)
        # Open face cutout so BOTH cat eyes, nose & ':3' smile peek out clearly!
        for y in range(14, 20):
            for x in range(12, 22):
                c.erase(x, y)
        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        arr[14:19, 13:22] = TRANSPARENT
        return Image.fromarray(arr, mode="RGBA")

    if idx == 4:
        # WITCH BOW (cozy plum-violet tilted witch hat adorned w/ cute pastel-pink ribbon bow!)
        p_sp = hx("#a168b5")
        p_hi = hx("#7c4991")
        p_md = hx("#542d69")
        p_dk = hx("#331845")
        b_sp = hx("#ffe3ed")
        b_hi = hx("#ff9ec0")
        b_md = hx("#e86494")
        b_dk = hx("#a83462")

        # Cozy bent plum-violet witch cone curving slightly left
        c.poly([(10, 11), (12, 5), (17, 3), (22, 11)], p_md)
        c.poly([(12, 5), (8, 2), (6, 4), (10, 6)], p_md)
        c.line(8, 2, 16, 4, p_hi)
        c.line(12, 6, 14, 10, p_hi)
        c.px(14, 4, p_sp)
        c.line(18, 5, 21, 10, p_dk)
        # Soft floppy curved brim (x=5..27, y=11..13)
        c.hline(6, 26, 11, p_md)
        c.hline(5, 27, 12, p_hi)
        c.hline(6, 26, 13, p_dk)
        c.hline(7, 15, 12, p_sp)
        # Pastel-pink ribbon hatband + ADORABLE PLUMP SIDE BOW on right-front!
        c.hline(10, 22, 10, b_hi)
        c.hline(10, 22, 11, b_md)
        # Plump twin bow loops centered around (19, 9)
        c.rect(16, 8, 18, 10, b_hi); c.px(16, 8, b_sp); c.px(17, 10, b_md)
        c.rect(20, 8, 22, 10, b_hi); c.px(21, 8, b_sp); c.px(22, 10, b_dk)
        c.rect(19, 9, 19, 10, b_dk); c.px(19, 9, hx("#ffe866"))  # Tiny gold pearl knot!
        c.px(18, 11, b_md); c.px(21, 11, b_dk)                   # Hanging ribbon tails!
        return c.outlined(INK)

    if idx == 5:
        # LANTERN HAT (glowing warm amber miniature paper lantern balanced atop head w/ gold cap!)
        g_sp = hx("#fffde0")
        g_hi = hx("#ffe566")
        g_md = hx("#d99219")
        g_dk = hx("#8f550d")
        gl_w = hx("#ffffff")
        gl_sp = hx("#fff6bd")
        gl_hi = hx("#ffd659")
        gl_md = hx("#f29430")
        gl_dk = hx("#c45921")
        r_hi = hx("#ff5c66")
        r_dk = hx("#961c28")

        # Cozy dark-gold cushioned base collar covering ear tops cleanly (x=10..22, y=11..13)
        c.rect(10, 11, 22, 12, r_dk)
        c.hline(10, 22, 11, g_md)
        c.hline(11, 20, 11, g_hi)
        c.hline(10, 22, 12, r_hi)
        c.hline(11, 21, 13, g_dk)
        # Plump ribbed glowing warm amber paper chochin lantern (x=11..21, y=4..11)!
        c.ellipse_shaded(16, 7.6, 5.2, 3.6, gl_hi, gl_md, gl_dk, spec=gl_sp, lx=-0.1, ly=-0.1)
        # Warm glowing inner candle core!
        c.ellipse(16, 7.6, 2.8, 2.2, gl_sp)
        c.rect(15, 7, 17, 8, gl_w)
        # Horizontal curved bamboo lantern rib lines
        for ry in (6, 9):
            c.hline(11, 21, ry, gl_dk)
            c.hline(14, 18, ry, gl_md)
        c.vline(13, 5, 10, gl_md); c.vline(19, 5, 10, gl_dk)
        # Ornate top gold metal cap & tiny carrying ring!
        c.rect(13, 3, 19, 4, g_md)
        c.hline(13, 18, 3, g_sp)
        c.hline(15, 17, 2, g_hi)
        # Cute dangling crimson silk tassel on left cheek edge!
        c.px(10, 12, g_hi)
        c.px(9, 13, r_hi); c.px(8, 14, r_hi); c.px(8, 15, r_dk)
        return c.outlined(INK)

    if idx == 6:
        # FLOWER WREATH (charming spring daisy & sakura pink blossom crown halo!)
        lf_h = hx("#95b254")
        lf_m = hx("#69873d")
        lf_d = hx("#385426")
        wh = hx("#fffdf5")
        wh_s = hx("#e0d6c3")
        pk_h = hx("#ffd6e5")
        pk_m = hx("#ff85b0")
        pk_d = hx("#c94978")
        bl_h = hx("#a6ccff")
        bl_m = hx("#5e8ae0")
        gd = hx("#ffe24d")

        # Braided leafy woodland halo band resting cleanly over ears (x=9..23, y=9..12)
        c.ellipse(16, 10.6, 7.4, 2.1, lf_m)
        c.hline(9, 23, 12, lf_d)
        c.hline(10, 22, 9, lf_h)
        # Perky little side sprout leaves
        c.px(8, 10, lf_h); c.px(24, 10, lf_m); c.px(13, 7, lf_h); c.px(19, 7, lf_m)
        # Cream-white spring daisy (left-center)
        for ox, oy in [(0, -1), (-1, 0), (1, 0), (0, 1), (-1, -1), (1, 1)]:
            c.px(11 + ox, 10 + oy, wh if oy <= 0 else wh_s)
        c.px(11, 10, gd)
        # Big hero SAKURA PINK blossom (top-center)!
        for ox, oy in [(0, -1), (-1, 0), (1, 0), (0, 1), (-1, -1), (1, -1)]:
            c.px(16 + ox, 8 + oy, pk_h if oy <= 0 else pk_m)
        c.px(16, 10, pk_d); c.px(16, 8, gd)
        # Cream-white spring daisy (right)
        for ox, oy in [(0, -1), (-1, 0), (1, 0), (0, 1)]:
            c.px(21 + ox, 10 + oy, wh if ox <= 0 else wh_s)
        c.px(21, 10, gd)
        # Tiny sakura & periwinkle buds tucking gaps!
        c.px(13, 11, bl_h); c.px(14, 11, bl_m)
        c.px(18, 11, pk_h); c.px(19, 11, pk_m)
        c.px(23, 9, bl_h)
        return c.outlined(INK)

    if idx == 7:
        # MELON HELM (hilarious carved striped watermelon rind helmet — cat's eyes peek underneath!)
        g_sp = hx("#b6e86b")
        g_hi = hx("#7cc445")
        g_md = hx("#458c34")
        g_dk = hx("#1f4d27")
        g_dp = hx("#13301c")
        rind = hx("#f2f7d4")
        rind_s = hx("#cde09e")
        pink = hx("#ff5e78")

        # Tiny curled dark-green watermelon stem nub at very top!
        c.px(15, 5, g_md); c.px(16, 6, g_dk); c.px(14, 5, g_hi)
        # Big round domed carved watermelon bowl covering head & ears (x=8..24, y=7..14)!
        c.ellipse_shaded(16, 11.8, 7.8, 4.9, g_hi, g_md, g_dk, spec=g_sp, lx=-0.35, ly=-0.7)
        # Slight side cheek-ear flaps dropping snugly around sides (leaving face x=12..22 wide open!)
        c.rect(8, 12, 11, 16, g_md)
        c.vline(8, 12, 15, g_hi)
        c.rect(22, 12, 24, 15, g_dk)
        # Trim lower front face opening cleanly at y=14 so Mochi's wide cute eyes peek right beneath!
        for y in range(14, 18):
            for x in range(12, 23):
                c.erase(x, y)
        # Iconic wavy dark-green tiger watermelon stripes!
        for sx in (10, 14, 18, 22):
            for sy in range(7, 14):
                wx = sx + (1 if (sy % 3 == 1 and sx < 20) else 0)
                if c.is_solid(wx, sy):
                    c.px(wx, sy, g_dp if sy > 11 or sx > 18 else g_dk)
        # Crisp bright glossy sunlit melon highlight curve on upper-left!
        c.line(11, 8, 13, 8, g_sp); c.px(12, 9, g_sp)
        # Pale-cream sliced inner watermelon RIND lip + tiny juicy pink rim peeking symmetrically above BOTH eyes!
        c.hline(11, 22, 13, rind)
        c.hline(10, 11, 14, rind_s)
        c.px(14, 13, pink); c.px(19, 13, pink)  # Cute juicy hint!
        c.px(9, 16, rind_s); c.px(10, 16, rind)
        return c.outlined(INK)

    return c.to_image()


def build_hats_sheet_2() -> Image.Image:
    """256 x 32 (32x32, 8 cols x 1 row) crisp dark-outlined Sprint 6 bonus cat hats."""
    sheet = Image.new("RGBA", (256, 32), TRANSPARENT)
    for col in range(8):
        paste_frame(sheet, draw_hat2_frame(col), col, 0, 32, 32)
    return sheet


# =============================================================================
# 32. WEAPONS SHEET 2 — 128 x 32 (32x32, 4 cols x 1 row, right paw x=21..30)
# 0:spatula, 1:sakura_fan, 2:golden_katana, 3:giant_spoon
# =============================================================================
def draw_weapon2_frame(idx: int) -> Image.Image:
    c = PixelCanvas(32, 32)

    if idx == 0:
        # SPATULA (gleaming steel kitchen grill spatula flipping a tiny golden sardine!)
        s_sp = hx("#f5f9fc")
        s_hi = hx("#c8d4e0")
        s_md = hx("#7b8b9e")
        wd_h = hx("#8f5b38")
        wd_d = hx("#52301b")
        g_sp = hx("#fffde0")
        g_hi = hx("#ffe252")
        g_md = hx("#d98b18")

        # Wooden handle at right paw (20,26 -> 24,20)
        c.line(20, 26, 23, 22, wd_h, thick=2)
        c.line(21, 26, 23, 23, wd_d)
        c.px(20, 26, s_hi)  # Tiny hanging eyelet rivet
        # Slender steel neck up to slotted grill blade (24,21 -> 26,18)
        c.line(23, 21, 25, 18, s_hi)
        c.px(24, 21, s_md)
        # Wide angled gleaming slotted steel spatula head (24..30, 12..18)!
        c.poly([(24, 17), (26, 12), (30, 14), (28, 19)], s_hi)
        c.line(26, 12, 24, 17, s_sp)
        c.line(30, 14, 28, 19, s_md)
        # Crisp grill slots etched in spatula face
        c.line(26, 15, 27, 13, INK_SOFT)
        c.line(27, 17, 29, 14, INK_SOFT)
        # HILARIOUS TINY GOLDEN SARDINE flipping sizzling above the spatula head!
        c.hline(23, 28, 8, g_hi)
        c.hline(24, 27, 7, g_sp)
        c.hline(24, 28, 9, g_md)
        c.px(22, 7, g_hi); c.px(22, 9, g_md)  # Tail fin
        c.px(27, 8, INK)                       # Tiny fish eye!
        img = c.outlined(INK)
        # Crisp tiny sizzle/flip spark dot!
        arr = np.array(img, dtype=np.uint8)
        arr[5, 25] = g_sp
        arr[10, 30] = g_hi
        return Image.fromarray(arr, mode="RGBA")

    if idx == 1:
        # SAKURA FAN (unfolded pink-and-gold cherry blossom war fan!)
        pk_sp = hx("#fff0f5")
        pk_hi = hx("#ffc2d9")
        pk_md = hx("#f27ea8")
        pk_dk = hx("#b83d6b")
        g_sp = hx("#fffbe0")
        g_hi = hx("#ffe259")
        g_md = hx("#cf8817")
        wd = hx("#69352b")

        # Pivot rivet handle held at right paw (21, 24)
        c.rect(20, 23, 22, 25, wd)
        c.px(21, 24, g_sp)
        # Broad unfolded pleated fan arc fanning up-right (cx=21, cy=24, radius 9..11)!
        for y in range(11, 26):
            for x in range(20, 31):
                dx_f = x - 21.0
                dy_f = y - 24.0
                r = math.hypot(dx_f, dy_f)
                ang = math.atan2(dy_f, dx_f)
                if 2.2 <= r <= 10.6 and -1.52 <= ang <= -0.10:
                    if r >= 9.6:
                        col = g_sp if ang < -0.9 else g_hi  # Golden outer lacquer fan rim!
                    elif r <= 4.0:
                        col = g_md if (int(round((ang + 1.6) * 6)) % 2 == 0) else wd
                    else:
                        pleat = int(round((ang + 1.6) * 8.0)) % 2
                        if r > 7.4:
                            col = pk_sp if pleat == 0 else pk_hi
                        else:
                            col = pk_hi if pleat == 0 else pk_md
                    c.px(x, y, col)
        # Cute painted crimson-gold cherry blossom motif across center of fan!
        c.px(26, 18, pk_dk); c.px(27, 17, pk_dk); c.px(28, 18, pk_dk); c.px(27, 19, pk_dk)
        c.px(27, 18, g_sp)
        c.px(24, 16, pk_dk); c.px(29, 21, pk_dk)
        return c.outlined(INK)

    if idx == 2:
        # GOLDEN KATANA (slender shimmering curved royal-gold katana w/ crimson hilt wrap!)
        g_w = hx("#ffffff")
        g_sp = hx("#fff9bd")
        g_hi = hx("#ffe252")
        g_md = hx("#db9214")
        g_dk = hx("#8f550a")
        r_hi = hx("#ff5c66")
        r_dk = hx("#961c28")

        # Crimson-wrapped slender tsuka hilt near right paw (19,27 -> 22,23)
        for i, (hx_x, hy_y) in enumerate([(19, 27), (20, 26), (21, 25), (21, 24), (22, 23)]):
            c.px(hx_x, hy_y, r_hi if i % 2 == 0 else r_dk)
        c.px(19, 27, g_hi)  # Golden pommel cap
        # Ornate compact golden tsuba disc guard!
        c.line(21, 21, 24, 24, g_dk)
        c.px(22, 22, g_sp); c.px(23, 23, g_hi)
        # Slender gracefully CURVED shimmering royal-gold katana blade sweeping to (30, 8)!
        blade = [
            (23, 21), (24, 20), (24, 19), (25, 18), (26, 17), (26, 16),
            (27, 15), (27, 14), (28, 13), (28, 12), (29, 11), (29, 10), (30, 9), (30, 8),
        ]
        for i, (bx, by) in enumerate(blade):
            c.px(bx, by, g_hi if i % 3 else g_sp)
            if i < len(blade) - 1:
                c.px(bx + 1, by, g_w if i > 4 else g_sp)  # Gleaming curved razor cutting edge!
                if i < 10:
                    c.px(bx - 1, by, g_md)
        c.px(30, 7, g_w)
        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        arr[6, 28] = g_w
        arr[12, 24] = g_sp
        return Image.fromarray(arr, mode="RGBA")

    if idx == 3:
        # GIANT SPOON (comical oversized polished wooden soup ladle!)
        w_sp = hx("#e8b47c")
        w_hi = hx("#c4864d")
        w_md = hx("#8f582f")
        w_dk = hx("#573219")
        w_dp = hx("#361d0e")

        # Chunky polished wooden handle sweeping diagonally up-right (19,27 -> 26,16)
        c.line(19, 27, 25, 17, w_md, thick=2)
        c.line(19, 26, 25, 16, w_hi)
        c.line(20, 27, 26, 17, w_dk)
        c.px(19, 27, w_sp)
        # COMICAL OVERSIZED round deep polished wooden ladle bowl (cx=26.5, cy=12.5)!
        c.ellipse_shaded(26.5, 12.5, 4.1, 4.6, w_hi, w_md, w_dk, spec=w_sp, lx=-0.4, ly=-0.6)
        # Deep scooped hollow wood concavity inside bowl!
        c.ellipse(26.8, 12.4, 2.6, 3.1, w_dp)
        c.ellipse(27.2, 12.8, 1.9, 2.3, w_dk)
        # Warm rim highlight & tiny golden broth shine droplet inside ladle!
        c.line(24, 9, 27, 8, w_sp)
        c.px(23, 11, w_sp); c.px(23, 12, w_hi)
        c.rect(26, 12, 27, 13, hx("#f5c242"))
        c.px(26, 12, hx("#fff9c7"))
        return c.outlined(INK)

    return c.to_image()


def build_weapons_sheet_2() -> Image.Image:
    """128 x 32 (32x32, 4 cols x 1 row) crisp dark-outlined Sprint 6 bonus cat weapons."""
    sheet = Image.new("RGBA", (128, 32), TRANSPARENT)
    for col in range(4):
        paste_frame(sheet, draw_weapon2_frame(col), col, 0, 32, 32)
    return sheet


# =============================================================================
# 33. BENTO ICONS — 64 x 16 (16x16, 4 cols x 1 row)
# 0:grilled_bento (ATK+), 1:soup_bento (HP+), 2:sushi_bento (CRIT+), 3:feast_bento (ALL+)
# =============================================================================
def build_bento_icons() -> Image.Image:
    """64 x 16 (16x16, 4 cols x 1 row) cute dark-outlined lacquered wooden pixel bento icons."""
    sheet = Image.new("RGBA", (64, 16), TRANSPARENT)
    w_hi = hx("#b07243")
    w_md = hx("#7a4929")
    w_dk = hx("#472617")
    rc_h = hx("#ffffff")
    rc_s = hx("#dce2eb")
    g_sp = hx("#fffde0")
    g_hi = hx("#ffe566")
    g_md = hx("#e09619")
    g_dk = hx("#96570c")
    lf_h = hx("#8fd457")
    lf_d = hx("#438032")

    # 0: grilled_bento (sizzling golden sardine over fluffy rice - ATK+!)
    c0 = PixelCanvas(16, 16)
    c0.rect(2, 4, 13, 13, w_md)
    c0.hline(2, 13, 4, w_hi); c0.hline(2, 13, 13, w_dk); c0.hline(2, 13, 12, w_dk)
    # Fluffy white rice compartment bed
    c0.rect(3, 5, 12, 10, rc_h)
    c0.hline(3, 12, 10, rc_s); c0.px(5, 6, rc_s); c0.px(10, 9, rc_s)
    # Fresh green lettuce garnish on left + tiny crimson umeboshi plum!
    c0.rect(3, 5, 5, 7, lf_h); c0.px(4, 7, lf_d); c0.px(3, 6, lf_d)
    c0.px(11, 6, hx("#e8384d"))
    # Sizzling golden grilled sardine resting diagonally across rice!
    c0.line(5, 9, 11, 7, g_hi, thick=2)
    c0.line(6, 8, 10, 6, g_sp)
    c0.line(6, 10, 11, 8, g_md)
    c0.px(4, 9, g_md); c0.px(4, 10, g_dk)  # Charred tail fin
    c0.px(7, 8, g_dk); c0.px(9, 7, g_dk)   # Grill sear marks!
    c0.px(11, 7, INK)                      # Tiny sardine eye
    img0 = c0.outlined(INK)
    # Tiny sizzle steam puff pixel above box!
    arr0 = np.array(img0, dtype=np.uint8)
    arr0[2, 7] = rc_h; arr0[1, 8] = g_sp
    paste_frame(sheet, Image.fromarray(arr0, mode="RGBA"), 0, 0, 16, 16)

    # 1: soup_bento (warm steaming koi miso lacquered bowl - HP+!)
    c1 = PixelCanvas(16, 16)
    lac_h = hx("#cf3a44")
    lac_m = hx("#94202c")
    lac_d = hx("#4d111b")
    # Rounded dark-red Japanese lacquer miso bowl + foot ring
    c1.ellipse_shaded(7.5, 9.2, 5.6, 3.8, lac_h, lac_m, lac_d, lx=-0.35, ly=-0.4)
    c1.rect(5, 12, 10, 13, lac_d)
    c1.hline(5, 10, 12, lac_m)
    # Golden rim + warm glowing miso broth ellipse on top!
    c1.ellipse(7.5, 7.2, 5.4, 2.2, hx("#f2a83b"))
    c1.ellipse(7.5, 7.0, 4.4, 1.5, hx("#ffd966"))
    # Floating pink-white narutomaki fish-cake swirl + green scallion specks + tofu cube!
    c1.rect(9, 6, 11, 7, rc_h); c1.px(10, 6, hx("#ff6e91"))
    c1.px(5, 7, lf_h); c1.px(7, 6, lf_d); c1.px(8, 8, lf_h)
    c1.rect(4, 6, 5, 6, hx("#fff5de"))
    # Tiny chopstick pair resting diagonally across back rim
    c1.line(2, 6, 6, 5, w_hi)
    img1 = c1.outlined(INK)
    # Delicate rising warm steam wisps (soft cool-silver rim reads on parchment AND wood!)
    arr1 = np.array(img1, dtype=np.uint8)
    st_s = hx("#b8c2cf")
    for sx, sy, col in [(6, 3, rc_h), (7, 2, st_s), (6, 1, st_s), (10, 3, st_s), (9, 2, rc_h)]:
        arr1[sy, sx] = col
    paste_frame(sheet, Image.fromarray(arr1, mode="RGBA"), 1, 0, 16, 16)

    # 2: sushi_bento (pink salmon sakura sushi rolls cleanly separated by lacquer divider - CRIT+!)
    c2 = PixelCanvas(16, 16)
    c2.rect(2, 4, 13, 13, w_md)
    c2.hline(2, 13, 4, w_hi); c2.hline(2, 13, 12, w_dk); c2.hline(2, 13, 13, w_dk)
    c2.rect(3, 5, 12, 10, hx("#2e2028"))  # Dark lacquer tray interior
    # Two crisp glossy pink salmon nigiri on top row (y=5..6)!
    for nx in (3, 8):
        c2.hline(nx, nx + 3, 6, rc_h)
        c2.hline(nx, nx + 3, 5, hx("#ff7d5e"))
        c2.px(nx + 1, 5, hx("#ffd4c2"))
        c2.vline(nx + 2, 5, 6, hx("#1f3626"))  # Crisp dark nori belt!
    # Clean horizontal wood divider separating nigiri from sakura maki rolls (y=7)!
    c2.hline(3, 12, 7, w_dk)
    # Two adorable round pink-centered sakura maki rolls on bottom row (y=8..10) + bright green wasabi!
    for mx in (3, 7):
        c2.rect(mx, 8, mx + 2, 10, hx("#1f3626"))
        c2.rect(mx + 1, 8, mx + 1, 10, rc_h)
        c2.px(mx, 9, rc_h); c2.px(mx + 2, 9, rc_h)
        c2.px(mx + 1, 9, hx("#ff5e8a"))  # Vivid pink sakura-salmon maki core!
    c2.rect(11, 9, 12, 10, lf_h); c2.px(12, 10, lf_d)  # Bright green wasabi scoop!
    c2.px(12, 6, hx("#ffb8cf"))                        # Tiny pickled pink ginger flower!
    paste_frame(sheet, c2.outlined(INK), 2, 0, 16, 16)

    # 3: feast_bento (ornate royal golden-trimmed red-lacquer feast bento w/ star sparkle - ALL+!)
    c3 = PixelCanvas(16, 16)
    rl_h = hx("#e83848")
    rl_m = hx("#a81c2e")
    rl_d = hx("#5c0d1b")
    # Ornate tiered crimson-lacquer & gold outer feast box!
    c3.rect(2, 4, 13, 13, rl_m)
    c3.hline(2, 13, 4, g_hi)   # Gleaming gold rim border!
    c3.hline(2, 13, 11, g_md)
    c3.hline(2, 13, 12, rl_h)
    c3.hline(2, 13, 13, rl_d)
    c3.vline(2, 4, 12, g_hi); c3.vline(13, 4, 12, g_md)
    c3.px(7, 12, g_sp); c3.px(8, 12, g_hi)  # Royal gold front clasp!
    # 4-quadrant golden divider inside box packed with deluxe treats!
    c3.rect(3, 5, 12, 10, rc_h)
    c3.vline(7, 5, 10, g_dk); c3.hline(3, 12, 7, g_dk)
    # Top-left: golden tamago & leaf; Top-right: glossy salmon sashimi!
    c3.rect(3, 5, 6, 6, g_hi); c3.px(4, 5, g_sp); c3.px(6, 6, lf_h)
    c3.rect(8, 5, 12, 6, hx("#ff7d63")); c3.px(9, 5, hx("#ffd1bd")); c3.px(11, 5, hx("#ffd1bd"))
    # Bottom-left: sakura shrimp curl; Bottom-right: golden sardine jewel roll!
    c3.rect(3, 8, 6, 10, rc_s)
    c3.hline(4, 6, 9, hx("#ff8fb1")); c3.px(4, 8, hx("#ffe0eb"))
    c3.rect(8, 8, 12, 10, hx("#243b2c"))
    c3.hline(9, 11, 9, g_sp); c3.px(10, 8, hx("#ff3355"))  # Ikura ruby caviar dot!
    img3 = c3.outlined(INK)
    # Pure un-outlined twinkling royal gold star sparkle above corner!
    arr3 = np.array(img3, dtype=np.uint8)
    arr3[2, 13] = hx("#ffffff")
    arr3[1, 13] = g_hi; arr3[3, 13] = g_hi; arr3[2, 12] = g_hi; arr3[2, 14] = g_hi
    arr3[1, 4] = g_sp
    paste_frame(sheet, Image.fromarray(arr3, mode="RGBA"), 3, 0, 16, 16)

    return sheet


# =============================================================================
# 34. PROPS EXTRA SHEET — 192 x 32 (32x32, 6 cols x 1 row, grounded at y=29)
# 0:wishing_well, 1:mailbox, 2:mushroom_ring, 3:fence_h, 4:tree_pine, 5:sign_fish
# =============================================================================
def draw_prop_wishing_well() -> Image.Image:
    """Adorable mossy stone garden wishing well w/ timber posts, tiled gable roof, crank & bucket!"""
    c = PixelCanvas(32, 32)
    s_sp = hx("#b0bab8")
    s_hi = hx("#8f9c9a")
    s_md = hx("#646f70")
    s_dk = hx("#40484d")
    s_dp = hx("#282e33")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    m_dk = hx("#3e5928")
    w_hi = hx("#b87c4b")
    w_md = hx("#855430")
    w_dk = hx("#54321c")
    w_dp = hx("#331c11")
    rf_sp = hx("#f08569")
    rf_hi = hx("#d45d4a")
    rf_md = hx("#a33b36")
    rf_dk = hx("#662024")
    aq_h = hx("#8cf0f5")
    aq_m = hx("#2f8da1")
    aq_d = hx("#184557")
    st_h = hx("#c8d4e0")
    st_d = hx("#525e70")

    # Twin timber roof-support posts behind front well lip (x=7..8 and x=23..24, y=9..21)
    for px0 in (7, 23):
        c.rect(px0, 9, px0 + 1, 21, w_md)
        c.vline(px0, 9, 20, w_hi if px0 < 16 else w_dk)
        c.vline(px0 + 1, 9, 20, w_dk if px0 < 16 else w_dp)

    # Horizontal rope windlass axle & iron crank handle poking right!
    c.hline(9, 22, 12, w_md); c.hline(9, 22, 11, w_hi)
    c.rect(13, 11, 18, 12, hx("#e6cf9e"))  # Coiled hemp rope around spool!
    c.px(14, 12, hx("#a88b59")); c.px(16, 11, hx("#fff0c4")); c.px(17, 12, hx("#a88b59"))
    c.hline(25, 27, 12, st_h); c.vline(27, 12, 14, st_d); c.px(28, 14, w_hi)

    # Hanging rope down to tiny gleaming oak-and-iron bucket!
    c.vline(15, 13, 15, hx("#d6ba84"))
    c.rect(13, 15, 18, 19, w_md)
    c.vline(13, 15, 19, w_hi); c.vline(18, 15, 19, w_dk)
    c.hline(13, 18, 16, st_h); c.hline(13, 18, 18, st_d)  # Iron bucket hoops!
    c.hline(14, 17, 15, aq_h)                             # Gleaming water brim!

    # Deep circular well interior water peek (y=18..21)
    c.ellipse(15.5, 20.0, 9.2, 2.8, s_hi)
    c.ellipse(15.5, 20.1, 7.0, 1.8, aq_d)
    c.hline(11, 19, 20, aq_m)
    c.px(13, 20, aq_h); c.px(17, 19, aq_h)  # Wishing coin shimmer!
    # Re-stamp bottom of suspended bucket over back rim so it hangs INSIDE the well!
    c.rect(13, 15, 18, 19, w_md)
    c.vline(13, 15, 19, w_hi); c.vline(18, 15, 19, w_dk)
    c.hline(13, 18, 16, st_h); c.hline(13, 18, 18, st_d)
    c.hline(14, 17, 15, aq_h)

    # Curved mossy granite stone masonry well base grounded flat at y=28 (outline y=29)!
    c.rect(6, 20, 25, 27, s_md)
    c.ellipse(15.5, 26.8, 9.8, 2.2, s_dk)
    c.hline(8, 23, 28, s_dp)
    # Top stone coping lip ring
    for x in range(6, 26):
        ny = 21 if 9 <= x <= 22 else 20
        c.px(x, ny, s_sp if x < 16 else (s_hi if x < 21 else s_md))
        c.px(x, ny + 1, s_dk)
    # Staggered masonry courses w/ Bayer stone texture!
    for row_i, sy in enumerate((22, 25)):
        off = 3 if row_i else 0
        c.hline(6, 25, sy, s_dp)
        for bx in range(6, 26, 5):
            xx = bx + off
            if 6 <= xx <= 25:
                c.vline(xx, sy, min(28, sy + 2), s_dp)
            for yy in range(sy + 1, min(28, sy + 3)):
                for ix in range(max(6, xx + 1), min(26, xx + 5)):
                    if ix < 12:
                        tone = s_hi if BAYER_4X4[yy & 3, ix & 3] < 0.65 else s_sp
                    elif ix > 20:
                        tone = s_dk if BAYER_4X4[yy & 3, ix & 3] < 0.65 else s_dp
                    else:
                        tone = s_md if (ix + yy) % 3 else s_hi
                    c.px(ix, yy, tone)
    # Lush olive moss draping down well stones & root foot!
    for mx, my, mc in [
        (6, 21, m_hi), (7, 21, m_hi), (7, 22, m_md), (8, 22, m_md), (7, 23, m_dk),
        (21, 21, m_hi), (22, 21, m_md), (22, 22, m_dk),
        (6, 27, m_md), (7, 26, m_hi), (8, 27, m_dk), (23, 27, m_md), (24, 26, m_hi),
    ]:
        c.px(mx, my, mc)

    # Terracotta tiled pitched gable roof (x=4..27, y=3..10)!
    c.poly([(4, 9), (15, 3), (16, 3), (27, 9), (26, 10), (5, 10)], rf_md)
    for sy in range(4, 10):
        span = int((sy - 3) * 1.85) + 1
        for sx in range(max(4, 15 - span), min(27, 16 + span) + 1):
            shingle = ((sx + (sy // 2) * 2) % 3 == 0)
            if sx > 19 + (sy - 4) * 0.4:
                c.px(sx, sy, rf_dk)
            elif shingle and sy > 4:
                c.px(sx, sy, rf_dk)
            elif sx < 16:
                c.px(sx, sy, rf_sp if sy < 6 or BAYER_4X4[sy & 3, sx & 3] < 0.35 else rf_hi)
            else:
                c.px(sx, sy, rf_md)
    c.hline(4, 27, 10, w_dp)
    c.hline(5, 26, 9, w_hi if True else w_md)
    c.hline(17, 26, 9, w_dk)
    c.hline(14, 17, 3, hx("#ffe073"))  # Warm golden wood ridge cap!
    # Tiny moss patch nestled on shady roof corner
    c.px(21, 6, m_hi); c.px(22, 7, m_hi); c.px(23, 7, m_md); c.px(23, 8, m_dk)

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_prop_mailbox() -> Image.Image:
    """Charming cozy red-roofed wooden cat-ear mailbox post w/ tiny white letter flag peeking out!"""
    c = PixelCanvas(32, 32)
    w_sp = hx("#d4965f")
    w_hi = hx("#b07241")
    w_md = hx("#7d4c2a")
    w_dk = hx("#4d2c19")
    w_dp = hx("#2e1810")
    r_sp = hx("#ff8078")
    r_hi = hx("#e8464c")
    r_md = hx("#b52834")
    r_dk = hx("#731622")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    m_dk = hx("#3b5426")
    wh = hx("#ffffff")
    wh_s = hx("#d6dce6")

    # Cozy mossy earthen foot & pebbles grounded at y=28 (outline y=29)
    c.ellipse(15, 27.5, 5.5, 1.8, m_dk)
    c.hline(11, 19, 27, m_md); c.hline(12, 16, 26, m_hi)
    c.px(10, 27, hx("#8f9c9a")); c.px(20, 27, hx("#646f70"))
    c.px(19, 26, hx("#fff4bd"))  # Tiny daisy bud at post base!

    # Sturdy vertical oak post + diagonal angled bracket brace
    c.rect(13, 18, 17, 27, w_md)
    c.vline(13, 18, 27, w_hi); c.vline(14, 19, 26, w_sp if True else w_hi)
    c.vline(16, 18, 27, w_dk); c.vline(17, 18, 27, w_dp)
    c.px(14, 21, w_md); c.px(14, 25, w_md); c.px(15, 23, w_dk)
    c.line(10, 18, 13, 21, w_dk, thick=2)
    c.line(20, 18, 17, 21, w_dp, thick=2)
    c.hline(8, 23, 18, w_hi); c.hline(8, 23, 19, w_dp)  # Supporting tray shelf

    # Raised cheerful RED POSTAL FLAG on back-left side of mailbox!
    c.vline(9, 4, 11, hx("#c8d4e0"))
    c.rect(5, 4, 9, 7, r_hi)
    c.hline(5, 8, 4, r_sp); c.hline(5, 9, 7, r_dk)
    c.px(7, 5, hx("#ffe566"))  # Tiny gold paw/star stamp on flag!

    # Warm cream-and-oak wooden mailbox house body (x=7..23, y=10..18)
    c.rect(8, 11, 22, 18, w_md)
    c.rect(8, 11, 16, 18, w_hi)  # Sunlit side panel
    # Decorative subtle plank lines + tiny painted paw badge on side!
    c.hline(8, 16, 14, w_md); c.hline(8, 16, 17, w_dk)
    c.rect(10, 13, 13, 15, hx("#f5e8cf"))
    c.px(11, 14, r_hi); c.px(12, 14, r_hi); c.px(11, 13, r_md)
    c.vline(16, 11, 18, w_dp)  # Corner crease between side & front door!

    # Recessed dark front letter-door mouth (x=17..22, y=12..17) + PEEKING WHITE LETTER!
    c.rect(17, 12, 22, 17, hx("#241921"))
    c.hline(17, 22, 17, w_dk)
    # Crisp white letter envelope poking cheerfully out right w/ crimson wax seal!
    c.poly([(18, 14), (25, 13), (26, 16), (19, 17)], wh)
    c.line(19, 17, 26, 16, wh_s)
    c.line(19, 14, 22, 15, wh_s); c.line(25, 13, 22, 15, wh_s)
    c.px(22, 15, r_hi)  # Tiny red wax heart seal!

    # Charming crimson pitched roof w/ TWO ADORABLE CARVED CAT EARS on top (y=5..12)!
    c.poly([(9, 9), (11, 5), (14, 8)], r_hi)
    c.px(11, 5, r_sp); c.px(11, 7, hx("#ffbfd0"))  # Left inner pink ear!
    c.poly([(17, 8), (20, 5), (22, 9)], r_md)
    c.px(20, 5, r_hi); c.px(20, 7, hx("#f09cb3"))  # Right inner pink ear!
    c.poly([(6, 11), (10, 8), (20, 8), (24, 11), (24, 12), (6, 12)], r_md)
    c.hline(10, 19, 8, r_sp)
    c.hline(8, 21, 9, r_hi)
    for sx in (9, 13, 17, 21):
        c.px(sx, 10, r_dk)
    c.hline(6, 24, 12, r_dk)
    c.px(7, 11, m_hi); c.px(8, 10, m_md)  # Cute moss speck on left eave!

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_prop_mushroom_ring() -> Image.Image:
    """Lush cluster of 3 spotted red-and-cream toadstools + tiny golden glowing shroom in moss!"""
    c = PixelCanvas(32, 32)
    m_sp = hx("#b8cc6e")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    m_dk = hx("#405c29")
    m_dp = hx("#263b21")
    st_h = hx("#fffbf0")
    st_m = hx("#ebd9ba")
    st_d = hx("#bfa580")
    r_sp = hx("#ff8578")
    r_hi = hx("#eb4242")
    r_md = hx("#bf2430")
    r_dk = hx("#781422")
    g_w = hx("#ffffff")
    g_sp = hx("#fffbe0")
    g_hi = hx("#ffe566")
    g_md = hx("#e89a1c")
    g_dk = hx("#9c580e")

    # Lush mossy fairy-ring cushion bed grounded cleanly at y=28 (outline y=29)!
    c.ellipse_shaded(15.5, 25.5, 11.8, 3.6, m_hi, m_md, m_dk, spec=m_sp, lx=-0.3, ly=-0.7)
    c.hline(6, 25, 28, m_dp)
    for gx in range(5, 27, 2):
        if BAYER_4X4[25 & 3, gx & 3] < 0.55:
            c.px(gx, 24, m_hi if gx < 18 else m_md)
            c.px(gx, 23, m_sp if gx in (7, 15, 21) else m_hi)

    def toadstool(cx: int, cap_y: int, rx: float, ry: float, stalk_h: int, spots: Sequence[Tuple[int, int, int]]) -> None:
        # Plump tapered cream stalk
        sw = max(1, int(rx * 0.36))
        c.rect(cx - sw, cap_y + 1, cx + sw, cap_y + stalk_h, st_m)
        c.vline(cx - sw, cap_y + 1, cap_y + stalk_h, st_h)
        c.vline(cx + sw, cap_y + 1, cap_y + stalk_h, st_d)
        c.hline(cx - sw, cx + sw, cap_y + 2, st_d)  # Shadow right under cap!
        # Soft ribbed cream gills underside
        c.ellipse(cx, cap_y + 1.4, rx * 0.88, max(1.1, ry * 0.42), st_m)
        for gx in range(int(cx - rx + 2), int(cx + rx - 1), 2):
            c.px(gx, cap_y + 2, st_d)
        # Plump spotted crimson dome cap!
        c.ellipse_shaded(cx, cap_y, rx, ry, r_hi, r_md, r_dk, spec=r_sp, lx=-0.35, ly=-0.7)
        for ox, oy, big in spots:
            c.px(cx + ox, cap_y + oy, st_h)
            if big:
                c.px(cx + ox + 1, cap_y + oy, st_h)
                c.px(cx + ox, cap_y + oy + 1, st_m)
                c.px(cx + ox + 1, cap_y + oy + 1, st_m)

    # 1. Hero tall toadstool (back left-center)
    toadstool(11, 13, 6.8, 4.4, 12, [(-4, -1, 1), (1, -3, 1), (4, 0, 0), (-1, 1, 0)])
    # 2. Medium companion toadstool (right)
    toadstool(22, 17, 5.2, 3.4, 9, [(-3, -1, 1), (2, -2, 0), (3, 1, 0)])
    # 3. Baby toadstool (front left)
    toadstool(6, 22, 3.2, 2.2, 5, [(-1, -1, 0), (1, 0, 0)])

    # 4. TINY GLOWING GOLDEN WOODLAND SHROOM nestled magically in front-center!
    c.rect(15, 22, 17, 27, g_hi)
    c.vline(15, 22, 27, g_sp); c.vline(17, 23, 27, g_md)
    c.ellipse_shaded(16, 21.0, 3.8, 2.4, g_hi, g_md, g_dk, spec=g_sp, lx=-0.25, ly=-0.7)
    c.hline(14, 18, 20, g_w)
    c.px(14, 21, g_sp); c.px(17, 21, g_sp)
    # Warm golden reflected light on moss right around the glowing shroom!
    c.hline(13, 19, 27, m_sp)
    c.px(12, 26, g_hi); c.px(20, 26, m_sp)

    c.arr[29:, :] = 0
    img = c.outlined(INK)
    # Pure un-outlined floating magical golden spore glints!
    arr = np.array(img, dtype=np.uint8)
    for sx, sy, col in [(16, 15, g_w), (19, 11, g_hi), (14, 6, g_sp), (25, 11, g_hi)]:
        arr[sy, sx] = col
    return Image.fromarray(arr, mode="RGBA")


def draw_prop_fence_h() -> Image.Image:
    """Rustic dark-outlined split-rail wooden picket fence segment w/ climbing ivy leaf & flower!"""
    c = PixelCanvas(32, 32)
    w_sp = hx("#db9f67")
    w_hi = hx("#b87c4a")
    w_md = hx("#855430")
    w_dk = hx("#57331d")
    w_dp = hx("#361e12")
    ir_h = hx("#c4d0dc")
    ir_d = hx("#404a5c")
    iv_sp = hx("#b8cc6e")
    iv_hi = hx("#7cb545")
    iv_md = hx("#4d7d30")
    iv_dk = hx("#2c4f22")
    pk_h = hx("#ffd1e2")
    pk_m = hx("#ff82ad")

    # Twin horizontal rustic split rails spanning x=1..30 (seamless-friendly garden runs!)
    for ry in (17, 23):
        c.rect(1, ry, 30, ry + 2, w_md)
        c.hline(1, 30, ry, w_sp if ry == 17 else w_hi)
        c.hline(1, 30, ry + 2, w_dp)
        for gx in range(3, 29, 5):
            c.hline(gx, gx + 2, ry + 1, w_hi if (gx + ry) % 2 == 0 else w_dk)

    # 3 chamfered middle wooden pickets grounded cleanly at y=28
    for px0 in (9, 15, 21):
        c.rect(px0, 14, px0 + 2, 28, w_md)
        c.vline(px0, 14, 27, w_hi)
        c.vline(px0 + 2, 14, 28, w_dk)
        c.px(px0 + 1, 13, w_sp)  # Pointed chamfered picket tip!
        c.px(px0, 14, w_sp)
        c.hline(px0, px0 + 2, 28, w_dp)
        # Tiny iron nail dots where picket meets rails!
        c.px(px0 + 1, 18, ir_d); c.px(px0 + 1, 24, ir_d)

    # 2 sturdy thick beveled end anchor posts (x=2..5 & x=26..29, taller w/ warm cap!)
    for px0 in (2, 26):
        c.rect(px0, 12, px0 + 3, 28, w_md)
        c.vline(px0, 12, 27, w_hi)
        c.vline(px0 + 1, 12, 26, w_sp if px0 == 2 else w_hi)
        c.vline(px0 + 3, 12, 28, w_dp)
        c.hline(px0 + 1, px0 + 2, 11, w_sp)
        c.hline(px0, px0 + 3, 12, w_hi)
        c.hline(px0, px0 + 3, 28, w_dp)
        # Iron bolt catchlights & wood grain notch
        c.px(px0 + 1, 18, ir_h); c.px(px0 + 2, 24, ir_d)
        c.px(px0 + 2, 15, w_dk)

    # Climbing olive IVY VINE curling gracefully across left post & upper rail!
    vine_pts = [
        (4, 27, iv_dk), (5, 26, iv_md), (6, 25, iv_hi), (5, 23, iv_md), (4, 22, iv_hi),
        (5, 20, iv_md), (6, 19, iv_hi), (7, 17, iv_hi), (8, 16, iv_sp), (10, 16, iv_hi),
        (11, 17, iv_md), (12, 18, iv_hi), (13, 17, iv_md), (15, 16, iv_hi), (16, 17, iv_dk),
        (26, 27, iv_md), (27, 26, iv_hi), (28, 27, iv_dk), (25, 27, iv_hi),
    ]
    for vx, vy, vc in vine_pts:
        c.px(vx, vy, vc)
    # Plump little ivy leaf clusters
    for lx, ly in [(5, 21), (8, 15), (12, 19), (16, 16)]:
        c.px(lx, ly, iv_hi); c.px(lx + 1, ly, iv_sp if ly < 17 else iv_md)
        c.px(lx, ly + 1, iv_dk)
    # Two adorable tiny woodland blossoms tucked in the ivy!
    c.px(7, 15, pk_h); c.px(6, 16, pk_m); c.px(8, 16, pk_m); c.px(7, 17, pk_m); c.px(7, 16, hx("#ffe566"))
    c.px(14, 18, hx("#fff9e0")); c.px(13, 18, hx("#fff9e0")); c.px(14, 17, hx("#ffe566"))

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_prop_tree_pine() -> Image.Image:
    """Rich dark-outlined layered conifer pine sapling w/ jagged needle boughs & Bayer dithering!"""
    c = PixelCanvas(32, 32)
    b_hi = hx("#96694a")
    b_md = hx("#694530")
    b_dk = hx("#3d251c")
    p_pal = [
        hx("#172924"),  # Deep forest shade
        hx("#234232"),  # Cool dark pine
        hx("#38663f"),  # Rich conifer evergreen
        hx("#5e8f45"),  # Warm olive sunlit mid
        hx("#95b856"),  # Bright sunlit needle tip!
    ]
    cone = hx("#8f5534")

    # Flared mossy conifer trunk grounded cleanly at y=28 (outline y=29, matching all other props!)
    c.poly([(13, 21), (18, 21), (18, 26), (20, 28), (16, 28), (11, 28), (13, 26)], b_md)
    c.hline(12, 19, 28, b_dk)
    c.vline(14, 22, 27, b_hi); c.vline(17, 22, 27, b_dk)
    c.hline(13, 18, 22, b_dk)
    c.px(12, 27, hx("#69873d")); c.px(19, 27, hx("#46612d"))

    # 4 overlapping jagged scalloped evergreen needle bough tiers (bottom -> top)!
    tiers = [
        # (top_y, bot_y, half_w_bot, seed)
        (15, 24, 11.0, 11),
        (10, 19, 9.2, 22),
        (6, 14, 7.0, 33),
        (2, 9, 4.4, 44),
    ]
    cx = 15.5
    for top_y, bot_y, hw, seed in tiers:
        th = max(1, bot_y - top_y)
        for y in range(top_y, bot_y + 1):
            t = (y - top_y) / th
            w_row = max(0.5, hw * (t ** 0.85))
            x0 = int(math.floor(cx - w_row))
            x1 = int(math.ceil(cx + w_row))
            for x in range(x0, x1 + 1):
                # Jagged natural pine-bough bottom fringe droop!
                if y == bot_y and ((x + seed) % 3 == 0):
                    continue
                if y == bot_y - 1 and abs(x - cx) > w_row - 0.8 and ((x + seed) % 2 == 0):
                    continue
                nx = (x - cx) / max(1.0, hw)
                # Warm sunlight from top-left, cool deep evergreen shade underneath & right!
                shade = (-nx * 0.42 + (1.0 - t) * 0.56) * 0.72 + 0.30
                if y >= bot_y - 1:
                    shade -= 0.28
                dith = (BAYER_4X4[y & 3, x & 3] - 0.5) * 0.24
                needle = 0.12 * (((x * 3 + y * 5 + seed) & 3) / 3.0 - 0.5)
                val = max(0.0, min(0.999, shade + dith + needle))
                c.px(x, y, p_pal[int(val * len(p_pal))])
        # Crisp bright sunlit left-edge bough tips!
        c.px(int(round(cx - hw * 0.6)), bot_y - 2, p_pal[4])
        c.px(int(round(cx - hw * 0.25)), bot_y - 2, p_pal[3])
    # Starry upright leader spire needle at top
    c.px(15, 2, p_pal[4]); c.px(16, 2, p_pal[3])
    # Two adorable tiny warm brown pinecones tucked under boughs!
    c.px(11, 21, cone); c.px(11, 22, b_dk)
    c.px(20, 17, cone); c.px(19, 17, b_hi)

    c.arr[29:, :] = 0
    return c.outlined(INK)


def draw_prop_sign_fish() -> Image.Image:
    """Cute rustic wooden arrow signpost w/ tiny painted blue-teal fish plank!"""
    c = PixelCanvas(32, 32)
    w_sp = hx("#db9f67")
    w_hi = hx("#b87c4a")
    w_md = hx("#855430")
    w_dk = hx("#57331d")
    w_dp = hx("#361e12")
    pl_h = hx("#e8d3b0")  # Lighter bleached painted plank face for contrast!
    pl_m = hx("#cfb286")
    pl_d = hx("#9e7f56")
    t_sp = hx("#c7f9ff")
    t_hi = hx("#4cd0e0")
    t_md = hx("#23849c")
    t_dk = hx("#164c61")
    m_hi = hx("#95b254")
    m_md = hx("#69873d")
    m_dk = hx("#3b5426")

    # Cozy mossy stones & tiny periwinkle wildflower at foot (y=26..28, outline y=29)
    c.ellipse(14.5, 27.5, 5.4, 1.8, m_dk)
    c.hline(10, 19, 27, m_md); c.hline(11, 16, 26, m_hi)
    c.px(9, 27, hx("#8f9c9a")); c.px(19, 27, hx("#646f70"))
    c.px(18, 25, hx("#9bc0ff")); c.px(19, 26, hx("#567dd6")); c.px(18, 26, hx("#fff4a3"))

    # Sturdy vertical oak signpost (x=12..16, y=5..27) w/ chamfered top cap
    c.rect(12, 6, 16, 27, w_md)
    c.vline(12, 6, 27, w_hi); c.vline(13, 6, 26, w_sp)
    c.vline(15, 6, 27, w_dk); c.vline(16, 6, 27, w_dp)
    c.hline(13, 15, 5, w_sp)
    c.px(13, 21, w_md); c.px(14, 24, w_dk)
    # Moss touch clinging near post cap!
    c.px(12, 6, m_hi); c.px(13, 6, m_md)

    # Secondary tiny lower directional plank pointing slightly left (y=19..22)
    c.poly([(8, 20), (10, 19), (18, 19), (18, 22), (10, 22)], w_dk)
    c.hline(10, 18, 19, w_hi); c.hline(10, 17, 20, w_md)
    c.px(14, 20, hx("#c4d0dc"))

    # WIDE RUSTIC POINTED ARROW SIGNBOARD pointing RIGHT (x=5..28, y=9..17)!
    c.poly([(5, 9), (23, 9), (28, 13), (23, 17), (5, 17)], w_md)
    c.hline(5, 23, 9, w_sp)
    c.line(23, 9, 28, 13, w_sp)
    c.hline(5, 23, 17, w_dp)
    c.line(23, 17, 27, 14, w_dp)
    c.vline(5, 9, 17, w_hi)
    # Recessed bleached cream-wood inner painted plaque so teal fish pops!
    c.poly([(6, 10), (22, 10), (26, 13), (22, 16), (6, 16)], pl_m)
    c.hline(6, 22, 10, pl_h)
    c.hline(6, 22, 16, pl_d)
    # Iron corner nails attaching board to post
    c.px(13, 10, hx("#404a5c")); c.px(13, 16, hx("#404a5c"))

    # CRISP PAINTED BLUE-TEAL PIXEL FISH EMBLEM pointing RIGHT across arrow plank!
    c.poly([(11, 13), (8, 11), (8, 15)], t_md)
    c.px(8, 11, t_hi)
    c.ellipse(16, 13, 4.8, 2.1, t_hi)
    c.hline(13, 19, 12, t_sp)
    c.hline(13, 19, 14, t_md)
    c.hline(14, 18, 15, t_dk)
    c.px(15, 11, t_md)  # Tiny dorsal fin
    c.px(19, 13, INK)   # Crisp painted fish eye!
    c.px(23, 13, t_dk); c.px(24, 13, t_md)  # Mini painted arrow chevron

    c.arr[29:, :] = 0
    return c.outlined(INK)


def build_props_extra() -> Image.Image:
    """192 x 32 (32x32, 6 cols x 1 row, grounded cleanly at y=29) Sprint 9 woodland props."""
    sheet = Image.new("RGBA", (192, 32), TRANSPARENT)
    drawers = [
        draw_prop_wishing_well,
        draw_prop_mailbox,
        draw_prop_mushroom_ring,
        draw_prop_fence_h,
        draw_prop_tree_pine,
        draw_prop_sign_fish,
    ]
    for col, fn in enumerate(drawers):
        paste_frame(sheet, fn(), col, 0, 32, 32)
    return sheet


# =============================================================================
# 35. CRITTERS SHEET — 96 x 32 (16x16, 6 cols x 2 rows, 2 anim frames each!)
# 0:butterfly_gold, 1:butterfly_sakura, 2:butterfly_sky, 3:dragonfly, 4:frog, 5:duck
# =============================================================================
def draw_butterfly(c_sp: RGBA, c_hi: RGBA, c_md: RGBA, c_dk: RGBA, pose_b: bool) -> Image.Image:
    c = PixelCanvas(16, 16)
    bd = hx("#2e2436")
    if not pose_b:
        # Row 0: Wide joyful spread wings!
        for sgn in (-1, 1):
            # Upper wide scalloped forewing
            c.ellipse(7.5 + sgn * 3.2, 6.2, 2.7, 2.4, c_md)
            c.rect(int(7.5 + sgn * 2) - 1, 5, int(7.5 + sgn * 2) + 1, 6, c_hi)
            c.px(int(round(7.5 + sgn * 4.5)), 5, c_sp)   # Wingtip dot!
            c.px(int(round(7.5 + sgn * 4.5)), 7, c_dk)
            # Lower cute rounded hindwing
            c.ellipse(7.5 + sgn * 2.5, 9.8, 2.0, 1.8, c_md)
            c.px(int(round(7.5 + sgn * 2.5)), 10, c_hi)
            c.px(int(round(7.5 + sgn * 3.5)), 11, c_dk)
        # Delicate slender body & twin antennae
        c.vline(7, 5, 10, bd); c.vline(8, 5, 10, bd)
        c.px(6, 4, bd); c.px(9, 4, bd)
        c.px(7, 6, c_sp)
    else:
        # Row 1: Fluttering symmetrical buoyant upbeat folded wings (lifted 1px!)
        for sgn in (-1, 1):
            bx = 7 if sgn < 0 else 8
            c.poly(
                [
                    (bx, 8),
                    (bx + sgn * 3, 3),
                    (bx + sgn * 4, 5),
                    (bx + sgn * 2, 10),
                ],
                c_md,
            )
            c.px(bx + sgn * 2, 5, c_hi)
            c.px(bx + sgn * 3, 4, c_sp)
            c.px(bx + sgn * 2, 9, c_dk)
        c.vline(7, 6, 11, bd); c.vline(8, 6, 11, bd)
        c.px(6, 5, bd); c.px(9, 5, bd)
    return c.outlined(INK)


def draw_dragonfly(pose_b: bool) -> Image.Image:
    """Shimmering emerald-aqua pond dragonfly facing RIGHT w/ buzzing translucent-feel wings!"""
    c = PixelCanvas(16, 16)
    e_sp = hx("#9cffc4")
    e_hi = hx("#36cf88")
    e_md = hx("#1c7d64")
    e_dk = hx("#124745")
    wg_w = hx("#ffffff")
    wg_c = hx("#99f2ff")
    wg_d = hx("#52bfd4")

    # Long slender iridescent segmented abdomen tail stretching LEFT (x=2..9, y=8..9)
    for x in range(2, 10):
        c.px(x, 8, e_hi if x % 2 == 0 else e_md)
        if x >= 6:
            c.px(x, 9, e_dk)
    c.px(2, 8, e_sp)
    # Plump metallic aqua thorax & big cute compound bead eye head facing RIGHT!
    c.rect(9, 7, 11, 9, e_hi)
    c.hline(9, 11, 7, e_sp); c.hline(9, 11, 9, e_dk)
    c.rect(12, 7, 13, 9, hx("#5ce6ff"))
    c.px(13, 8, INK); c.px(12, 7, wg_w)

    # Twin shimmering fluttering wings!
    if not pose_b:
        # High V upbeat wings
        c.poly([(10, 7), (6, 2), (9, 2), (11, 7)], wg_c)
        c.line(7, 2, 10, 6, wg_w)
        c.poly([(9, 7), (4, 4), (7, 4), (10, 7)], wg_d)
        c.px(5, 4, wg_w)
    else:
        # Sleek buzzing back-swept wings keeping head & bead eye completely crisp!
        c.poly([(10, 7), (4, 5), (9, 5), (11, 7)], wg_w)
        c.hline(5, 9, 6, wg_c)
        c.poly([(10, 9), (5, 11), (9, 11), (11, 9)], wg_c)
        c.hline(6, 9, 10, wg_d)
        # Re-stamp crisp iridescent head & eye on top
        c.rect(12, 7, 13, 9, hx("#5ce6ff"))
        c.px(13, 8, INK); c.px(12, 7, wg_w)
    return c.outlined(INK)


def draw_frog(pose_b: bool) -> Image.Image:
    """Adorable plump olive-green pond frog facing RIGHT w/ big golden eyes (idle / croak puff!)."""
    c = PixelCanvas(16, 16)
    g_sp = hx("#b6e665")
    g_hi = hx("#82bf41")
    g_md = hx("#4e872c")
    g_dk = hx("#2d521d")
    bel = hx("#f5efbe")
    eye = hx("#ffea54")
    sac_h = hx("#fff2eb")
    sac_m = hx("#ffa8bd")
    sac_d = hx("#db6e8c")

    # Cute crouched webbed feet grounded at y=13 (outline y=14)
    c.hline(3, 7, 13, g_dk)
    c.hline(9, 12, 13, g_md)
    # Plump frog body & cozy cream belly!
    lift = -1 if pose_b else 0
    c.ellipse_shaded(7.5, 9.8 + lift * 0.5, 4.4, 3.2, g_hi, g_md, g_dk, spec=g_sp, lx=-0.3, ly=-0.65)
    c.ellipse(9.2, 11.0 + lift * 0.4, 2.5, 1.8, bel)
    # Folded chunky hind frog thigh on left
    c.ellipse(5.2, 11.2, 2.3, 1.9, g_md)
    c.px(4, 10, g_hi); c.hline(4, 6, 12, g_dk)
    # Cute back freckles
    c.px(6, 8 + lift, g_dk); c.px(8, 8 + lift, g_dk)

    # TWO big adorable bulging golden-eyed bumps on top!
    for ex in (7, 11):
        c.rect(ex - 1, 5 + lift, ex + 1, 7 + lift, g_hi)
        c.rect(ex - 1, 5 + lift, ex, 6 + lift, eye)
        c.px(ex, 6 + lift, INK)
        c.px(ex - 1, 5 + lift, hx("#ffffff"))

    if pose_b:
        # ADORABLE PUFFED-OUT PINK-CREAM *RIBBIT* CROAK VOCAL SAC!
        c.ellipse_shaded(12.2, 10.2, 2.3, 2.1, sac_h, sac_m, sac_d, lx=-0.2, ly=-0.6)
        c.px(11, 9, hx("#ffffff"))
        c.hline(10, 12, 8, g_dk)
    else:
        # Sweet smug tiny frog smile & blush!
        c.hline(10, 12, 9, g_dk)
        c.px(9, 9, hx("#ff9eb5"))

    c.arr[14:, :] = 0
    return c.outlined(INK)


def draw_duck(pose_b: bool) -> Image.Image:
    """Tiny round rubber-cute snowy-white & amber pond duckling swimming RIGHT!"""
    c = PixelCanvas(16, 16)
    wh_sp = hx("#ffffff")
    wh_lt = hx("#f7f4eb")
    wh_md = hx("#d4dce8")
    wh_dk = hx("#9aa8bd")
    bk_hi = hx("#ffd647")
    bk_md = hx("#f0941d")
    bk_dk = hx("#b05a0e")
    fm = hx("#e8f5ee")
    aq = hx("#63d2e0")

    dy = -1 if pose_b else 0
    # Cute upturned fluffy tail tip on left!
    c.poly([(2, 8 + dy), (5, 9 + dy), (4, 11 + dy)], wh_lt)
    c.px(2, 8 + dy, wh_sp)
    # Round plump floating duckling body
    c.ellipse_shaded(7.2, 10.2 + dy, 4.4, 2.6, wh_lt, wh_md, wh_dk, spec=wh_sp, lx=-0.2, ly=-0.7)
    # Cute little tucked/fluttering wing!
    if pose_b:
        c.ellipse(6.5, 9.2 + dy, 2.3, 1.3, wh_sp)
        c.hline(5, 8, 10 + dy, wh_dk)
    else:
        c.hline(5, 8, 10 + dy, wh_dk)
        c.hline(5, 7, 9 + dy, wh_sp)
    # Round head + tiny fluffy tuft crest!
    c.ellipse_shaded(10.0, 6.4 + dy, 3.0, 2.8, wh_lt, wh_md, wh_dk, spec=wh_sp, lx=-0.3, ly=-0.7)
    c.px(9, 3 + dy, wh_sp); c.px(10, 3 + dy, wh_lt)
    # Bright golden-amber rounded duck bill poking RIGHT!
    c.rect(12, 6 + dy, 14, 7 + dy, bk_hi)
    c.hline(12, 14, 7 + dy, bk_md)
    c.px(14, 7 + dy, bk_dk)
    # Glossy bead eye & tiny rosy cheek!
    c.px(11, 5 + dy, INK); c.px(10, 5 + dy, wh_sp)
    c.px(10, 7 + dy, hx("#ff9eb5"))

    c.arr[13:, :] = 0
    img = c.outlined(INK)
    # Crisp un-outlined shimmering pond water ripple dashes under duck!
    arr = np.array(img, dtype=np.uint8)
    if not pose_b:
        for rx in (2, 3, 5, 6, 7, 8, 10, 11):
            arr[13, rx] = fm if rx in (3, 6, 7, 10) else aq
    else:
        for rx in (1, 2, 4, 5, 7, 8, 9, 12):
            arr[13, rx] = fm if rx in (2, 5, 8, 9) else aq
    return Image.fromarray(arr, mode="RGBA")


def build_critters_sheet() -> Image.Image:
    """96 x 32 (16x16, 6 cols x 2 anim rows) crisp dark-outlined ambient garden & pond critters."""
    sheet = Image.new("RGBA", (96, 32), TRANSPARENT)
    specs = [
        lambda b: draw_butterfly(hx("#fff7bd"), hx("#ffe14d"), hx("#f0981f"), hx("#9c490e"), b),
        lambda b: draw_butterfly(hx("#fff2f7"), hx("#ffbfd6"), hx("#f073a3"), hx("#a12f5e"), b),
        lambda b: draw_butterfly(hx("#e6fdff"), hx("#63ebff"), hx("#248de8"), hx("#163d82"), b),
        draw_dragonfly,
        draw_frog,
        draw_duck,
    ]
    for col, fn in enumerate(specs):
        paste_frame(sheet, fn(False), col, 0, 16, 16)
        paste_frame(sheet, fn(True), col, 1, 16, 16)
    return sheet


# =============================================================================
# 36. PORTRAIT MOCHI CROWN — 32 x 32 (Ending Feast jubilant celebration portrait!)
# Exact portraits_sheet.png bounds x=2..29, y=2..29
# =============================================================================
def build_portrait_mochi_crown() -> Image.Image:
    """32 x 32 jubilant happy '^ ^' orange tabby Mochi wearing the Golden Sardine Crown (no helmet!)."""
    c = PixelCanvas(32, 32)
    t_sp = hx("#ffc978")
    t_hi = hx("#f8a64d")
    t_md = hx("#df772d")
    t_dk = hx("#a6471f")
    crm = hx("#fde7c5")
    crm_sh = hx("#e3c196")
    ear_in = hx("#ff99ad")
    ear_d = hx("#d96a82")
    r_sp = hx("#ff7a85")
    r_hi = hx("#e83c48")
    r_md = hx("#b82132")
    r_dk = hx("#751222")
    g_sp = hx("#fffde0")
    g_hi = hx("#ffe566")
    g_md = hx("#e09619")
    g_dk = hx("#9c5d0c")
    ruby = hx("#ff2950")
    aqua = hx("#45e8d8")

    # Cozy festive royal-cape shoulders & hero crimson scarf grounded flat at y=28 (outline y=29)!
    c.ellipse_shaded(16, 27.5, 9.8, 4.2, r_hi, r_md, r_dk, lx=-0.3, ly=-0.7)
    c.rect(7, 26, 24, 28, r_md)
    c.line(8, 25, 11, 28, g_hi)  # Golden embroidered cape trim!
    c.line(23, 25, 20, 28, g_md)
    # Warm tabby fur chest + fluffy cream bib!
    c.ellipse(16, 26.8, 5.4, 2.8, crm)
    c.hline(12, 20, 28, crm_sh)
    # Plump heroic crimson scarf ribbon w/ gleaming golden sardine clasp!
    c.hline(9, 22, 24, r_md); c.hline(10, 21, 23, r_hi)
    c.px(11, 23, r_sp); c.px(12, 25, r_hi); c.px(13, 25, r_dk)
    c.rect(15, 23, 17, 25, g_hi); c.px(15, 23, g_sp); c.px(16, 24, ruby)

    # TWO ADORABLE POINTED ORANGE TABBY CAT EARS standing tall & clearly visible beside crown!
    # Left ear
    c.poly([(5, 15), (5, 6), (12, 12)], t_hi)
    c.line(5, 6, 5, 14, t_sp)
    c.poly([(6, 13), (6, 9), (10, 12)], ear_in)
    c.px(8, 12, ear_d)
    # Right ear
    c.poly([(20, 12), (26, 6), (26, 15)], t_md)
    c.line(26, 6, 21, 11, t_hi)
    c.poly([(21, 12), (25, 9), (25, 13)], ear_in)
    c.px(23, 12, ear_d)

    # Big round joyful warm orange tabby cat head!
    c.ellipse_shaded(16, 17.5, 9.4, 6.8, t_hi, t_md, t_dk, spec=t_sp, lx=-0.35, ly=-0.65)
    # Soft fluffy cheek tufts poking gently out left & right
    c.px(6, 18, t_hi); c.px(6, 19, t_md)
    c.px(25, 18, t_md); c.px(25, 19, t_dk)
    c.hline(9, 22, 23, t_dk)
    # Classic bold tabby forehead M-stripes & cheek stripes!
    c.vline(13, 12, 13, t_dk); c.vline(16, 11, 13, t_dk); c.vline(19, 12, 13, t_dk)
    c.hline(7, 9, 17, t_dk); c.hline(7, 9, 19, t_dk)
    c.hline(22, 24, 17, t_dk); c.hline(22, 24, 19, t_dk)

    # Cozy cream round muzzle cheeks
    c.ellipse(16, 20.6, 4.6, 2.3, crm)
    c.hline(12, 20, 22, crm_sh)

    # JUBILANT ECSTATIC '^ ^' HAPPY ARCHED SMILING EYES!!
    for ex in (12, 20):
        c.px(ex - 2, 17, INK)
        c.px(ex - 1, 16, INK)
        c.px(ex, 16, INK)
        c.px(ex + 1, 17, INK)
        c.px(ex - 1, 15, t_sp)  # Subtle joyful raised lid catchlight!
        c.px(ex, 15, t_sp)
    # Extra-glowy rosy celebration blush spots!
    c.rect(8, 18, 10, 19, hx("#ff8085")); c.px(9, 18, hx("#ffb8b8"))
    c.rect(21, 18, 23, 19, hx("#ff8085")); c.px(22, 18, hx("#ffb8b8"))
    # Cute pink triangular nose + BIG joyous open ':D' celebration cat-grin!
    c.hline(15, 16, 18, hx("#f26d85"))
    c.px(13, 19, INK_SOFT); c.px(18, 19, INK_SOFT)
    c.hline(14, 17, 20, INK)
    c.rect(14, 20, 17, 21, hx("#db3b59"))
    c.hline(15, 16, 21, hx("#ff99ab"))  # Tiny happy tongue!
    c.px(13, 20, INK); c.px(18, 20, INK)
    c.hline(14, 17, 22, INK_SOFT)

    # GLEAMING GOLDEN SARDINE CROWN nestled snugly BETWEEN Mochi's pointed tabby ears (x=8..23, y=3..11)!
    # Forked golden sardine tail fin poking left
    c.poly([(11, 9), (8, 6), (10, 8), (8, 10)], g_hi)
    c.px(8, 6, g_sp); c.px(8, 10, g_dk)
    # Ornate arched golden royal band
    c.rect(11, 8, 21, 11, g_hi)
    c.hline(11, 21, 8, g_sp)
    c.hline(11, 21, 10, g_md)
    c.hline(11, 21, 11, g_dk)
    # Cute curved golden sardine snout & eye on right!
    c.poly([(21, 8), (23, 9), (23, 10), (21, 11)], g_hi)
    c.px(22, 9, g_sp); c.px(21, 9, INK)
    # Crisp subtle dark shadow separating crown base from forehead fur
    c.hline(11, 21, 12, t_dk)
    # 3 soaring royal crown spires topped w/ white-gold pearl orbs!
    for sx, top_y in [(12, 5), (16, 4), (20, 5)]:
        c.vline(sx, top_y, 8, g_hi)
        c.px(sx, top_y, g_sp)
        c.px(sx + 1, top_y + 1, g_md)
        if sx == 16:
            c.px(sx - 1, top_y + 2, g_hi)
            c.px(sx + 1, top_y + 2, g_md)
            c.px(sx, top_y - 1, g_sp)
    # Sparkling central RUBY & flanking AQUA jewels!
    c.rect(15, 9, 17, 10, ruby); c.px(15, 9, hx("#ffc2cf"))
    c.px(12, 9, aqua); c.px(19, 9, aqua)

    # Clean flat storybook bust bottom at y=28 -> crisp dark outline on y=29!
    c.arr[29:, :] = 0
    for xx in range(7, 25):
        if c.is_solid(xx, 28):
            c.px(xx, 28, crm_sh if 12 <= xx <= 20 else r_dk)

    img = c.outlined(INK)
    # Pure un-outlined gold-rimmed celebration star sparkles (reads on BOTH parchment & dark UI!)
    arr = np.array(img, dtype=np.uint8)
    for sx, sy, big in [(4, 4, True), (27, 4, True), (27, 15, False), (4, 15, False)]:
        arr[sy, sx] = hx("#ffffff")
        if big:
            for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                arr[sy + oy, sx + ox] = g_md
            arr[sy - 1, sx] = g_hi
        else:
            arr[sy, sx - 1] = g_md; arr[sy, sx + 1] = g_md
    return Image.fromarray(arr, mode="RGBA")


# =============================================================================
# 37. MEADOW TILES HD — 128 x 32 (4 seamless 32x32 earthy-olive ground tiles)
# Palette matched to ref_04_woodland_pond_water.jpg (opaque alpha 255, zero seams!)
# 0:olive lawn, 1:clover cluster, 2:wildflower pocket, 3:mossy shade tile
# =============================================================================
def _meadow_base_tile(seed_phase: float = 0.0) -> PixelCanvas:
    """Shared periodic toroidal 32x32 earthy-olive base so ANY two tiles meet seamlessly!"""
    c = PixelCanvas(32, 32)
    c_mid = hx("#5b6e2f")
    c_sh = hx("#4e6127")
    c_hi = hx("#687c37")
    c_dp = hx("#425321")
    for y in range(32):
        # Smooth periodic torus coordinates (matches cleanly at x=0/31 and y=0/31!)
        sy = 2.0 * math.pi * y / 32.0
        for x in range(32):
            sx = 2.0 * math.pi * x / 32.0
            # Edge-locked shared wave (independent of tile variant on border, subtle blend inside!)
            ex = min(x, 31 - x) / 6.0
            ey = min(y, 31 - y) / 6.0
            interior = min(1.0, max(0.0, min(ex, ey)))
            shared = (
                0.48 * math.sin(sx + sy)
                + 0.32 * math.cos(2.0 * sx - sy)
                + 0.20 * math.sin(sx - 2.0 * sy)
            )
            local = 0.42 * math.sin(2.0 * sx + seed_phase) * math.cos(2.0 * sy - seed_phase)
            val = shared * (1.0 - 0.45 * interior) + (shared * 0.55 + local) * interior
            dith = (BAYER_4X4[y & 3, x & 3] - 0.5) * 0.46
            v = val + dith
            if v > 0.36:
                col = c_hi
            elif v > -0.28:
                col = c_mid
            elif v > -0.78:
                col = c_sh
            else:
                col = c_dp
            c.px(x, y, col)
    return c


def build_meadow_tiles_hd() -> Image.Image:
    """128 x 32 (4 seamless 32x32 opaque earthy-olive woodland meadow tiles)."""
    sheet = Image.new("RGBA", (128, 32), hx("#5b6e2f"))
    c_mid = hx("#5b6e2f")
    c_sh = hx("#4e6127")
    c_hi = hx("#687c37")
    c_lit = hx("#758c3e")
    c_dp = hx("#425321")
    c_clv_d = hx("#3c4e1e")
    c_clv_l = hx("#728a3d")

    # Tile 0: soft textured olive lawn w/ delicate 2px angled grass blades & warm moss mottling
    t0 = _meadow_base_tile(0.0)
    blades_0 = [
        (5, 6, -1), (14, 9, 1), (24, 5, -1), (9, 16, 1), (19, 14, -1),
        (26, 18, 1), (6, 25, 1), (15, 24, -1), (23, 27, -1), (11, 12, -1),
    ]
    for bx, by, lean in blades_0:
        t0.px(bx, by, c_dp)
        t0.px(bx, by - 1, c_sh)
        t0.px(bx + lean, by - 2, c_hi if (bx + by) % 2 == 0 else c_lit)
        if (bx + by) % 3 == 0:
            t0.px(bx + 1, by, c_sh)
            t0.px(bx + 1, by - 1, c_hi)
    paste_frame(sheet, t0.to_image(), 0, 0, 32, 32)

    # Tile 1: clover-cluster meadow tile w/ 3-leaf pixel clovers (#3c4e1e / #728a3d)
    t1 = _meadow_base_tile(1.4)
    for cx, cy in [(8, 9), (12, 12), (22, 8), (19, 21), (24, 24), (8, 24), (15, 17)]:
        t1.px(cx, cy + 1, c_clv_d)
        t1.px(cx - 1, cy, c_clv_l)
        t1.px(cx + 1, cy, c_hi)
        t1.px(cx, cy - 1, c_clv_l)
        t1.px(cx, cy, c_clv_d)
        if (cx + cy) % 2 == 0:
            t1.px(cx - 1, cy + 1, c_dp)
            t1.px(cx + 1, cy + 1, c_clv_d)
    # Soft balancing tiny grass ticks
    for bx, by in [(5, 17), (26, 14), (16, 6)]:
        t1.px(bx, by, c_dp); t1.px(bx, by - 1, c_hi)
    paste_frame(sheet, t1.to_image(), 1, 0, 32, 32)

    # Tile 2: dappled wildflower pocket w/ tiny cream daisies & golden buttercup flecks
    t2 = _meadow_base_tile(2.7)
    d_w = hx("#f2e8ce")
    d_s = hx("#d4c4a1")
    y_h = hx("#f0ca54")
    y_m = hx("#c99930")
    # Tiny cream woodland daisies nestled in soft dark-olive leaves
    for fx, fy in [(9, 10), (22, 14), (12, 23)]:
        t2.px(fx - 1, fy + 1, c_clv_d); t2.px(fx + 1, fy + 1, c_clv_d); t2.px(fx, fy + 1, c_dp)
        t2.px(fx, fy - 1, d_w); t2.px(fx - 1, fy, d_w); t2.px(fx + 1, fy, d_s)
        t2.px(fx, fy, y_h)
    # Delicate golden buttercup flecks!
    for fx, fy in [(16, 8), (24, 24), (6, 19), (18, 20), (13, 14)]:
        t2.px(fx, fy + 1, c_clv_d)
        t2.px(fx, fy, y_h if (fx + fy) % 2 == 0 else y_m)
        if fx in (16, 24):
            t2.px(fx + 1, fy, y_m)
            t2.px(fx - 1, fy + 1, c_sh)
    for bx, by in [(5, 7), (26, 8), (8, 27), (20, 27)]:
        t2.px(bx, by, c_dp); t2.px(bx + 1, by - 1, c_lit)
    paste_frame(sheet, t2.to_image(), 2, 0, 32, 32)

    # Tile 3: lush mossy shade tile near trees/pond w/ velvety organic shade + damp specks (zero harsh checker!)
    t3 = _meadow_base_tile(4.1)
    c_moss_d = hx("#39491d")
    for y in range(32):
        for x in range(32):
            nx = (x - 15.5) / 14.0
            ny = (y - 15.5) / 13.5
            wob = 0.14 * math.sin(nx * 4.0 + ny * 3.0) + 0.10 * math.cos(nx * 3.0 - ny * 5.0)
            dist = math.hypot(nx, ny) + wob
            b = BAYER_4X4[y & 3, x & 3]
            if dist < 0.44:
                t3.px(x, y, c_moss_d if ((x * 5 + y * 11) % 7 == 0) else c_dp)
            elif dist < 0.68:
                t3.px(x, y, c_dp if b < (0.68 - dist) / 0.24 else c_sh)
            elif dist < 0.90 and b < (0.90 - dist) / 0.28:
                t3.px(x, y, c_sh)
    # Soft velvety moss cushion highlights & damp specks
    for mx, my in [(10, 11), (19, 10), (13, 17), (21, 19), (11, 22), (17, 24)]:
        t3.px(mx, my, c_hi); t3.px(mx + 1, my, c_mid)
        t3.px(mx, my + 1, c_moss_d); t3.px(mx + 1, my + 1, c_dp)
    paste_frame(sheet, t3.to_image(), 3, 0, 32, 32)

    return sheet


# =============================================================================
# 38. POND RIM DETAILS — 96 x 16 (6 x 16x16 shoreline embellishments, binary alpha)
# 0:pebble pair, 1:grass left-draped, 2:grass right-draped,
# 3:water-foam arc, 4:stepping stone, 5:mini pink lotus bud on pad
# =============================================================================
def build_pond_rim_details() -> Image.Image:
    """96 x 16 (16x16, 6 cols x 1 row) crisp dark-outlined pond shoreline embellishments."""
    sheet = Image.new("RGBA", (96, 16), TRANSPARENT)
    r_sp = hx("#b0bab8")
    r_hi = hx("#8f9c9a")
    r_md = hx("#636e70")
    r_dk = hx("#40484d")
    r_dp = hx("#282f36")
    g0 = hx("#293d26")
    g1 = hx("#46612d")
    g2 = hx("#69873d")
    g3 = hx("#95b254")
    g4 = hx("#b8cc6e")

    # 0: mossy shore pebble pair
    c0 = PixelCanvas(16, 16)
    c0.ellipse_shaded(6.0, 9.5, 4.2, 3.0, r_hi, r_md, r_dk, spec=r_sp, lx=-0.35, ly=-0.65)
    c0.hline(3, 9, 12, r_dp)
    c0.ellipse(5.5, 7.2, 2.8, 1.1, g2); c0.hline(4, 6, 6, g3); c0.px(7, 8, g1)
    c0.ellipse_shaded(11.8, 11.0, 2.4, 1.9, r_hi, r_md, r_dp, lx=-0.3, ly=-0.6)
    c0.px(11, 9, g3)
    paste_frame(sheet, c0.outlined(INK), 0, 0, 16, 16)

    # 1: overhanging olive grass tuft (left-draped over pond rim!)
    c1 = PixelCanvas(16, 16)
    c1.ellipse(10.5, 9.0, 3.2, 2.2, g0)
    c1.hline(8, 13, 8, g1)
    blades_l = [
        (12, 5, 3), (11, 3, 5), (10, 2, 8), (9, 3, 12), (11, 6, 13), (13, 9, 4), (12, 10, 12),
    ]
    for bx, tx, ty in blades_l:
        steps = 8
        for s in range(steps + 1):
            t = s / steps
            px = bx + (tx - bx) * (t ** 1.15)
            py = 8.5 + (ty - 8.5) * (t ** 1.25)
            col = g0 if t < 0.25 else (g1 if t < 0.5 else (g2 if t < 0.78 else (g3 if t < 0.94 else g4)))
            c1.px(int(round(px)), int(round(py)), col)
    paste_frame(sheet, c1.outlined(INK), 1, 0, 16, 16)

    # 2: overhanging olive grass tuft (right-draped over pond rim!)
    c2 = PixelCanvas(16, 16)
    c2.ellipse(5.2, 9.0, 3.2, 2.2, g0)
    c2.hline(3, 7, 8, g1)
    blades_r = [
        (4, 11, 3), (5, 13, 6), (6, 14, 9), (7, 12, 12), (5, 9, 13), (3, 7, 4), (4, 6, 12),
    ]
    for bx, tx, ty in blades_r:
        steps = 8
        for s in range(steps + 1):
            t = s / steps
            px = bx + (tx - bx) * (t ** 1.15)
            py = 8.5 + (ty - 8.5) * (t ** 1.25)
            col = g0 if t < 0.25 else (g1 if t < 0.5 else (g2 if t < 0.78 else (g3 if t < 0.94 else g4)))
            c2.px(int(round(px)), int(round(py)), col)
    c2.px(11, 3, hx("#fff5c2"))  # Tiny sunny sprout bud!
    paste_frame(sheet, c2.outlined(INK), 2, 0, 16, 16)

    # 3: subtle shoreline pixel water-foam arc (#b8e8ea / #72bac4 + crisp #e8f5ee crest)
    c3 = PixelCanvas(16, 16)
    fm_w = hx("#e8f5ee")
    fm_l = hx("#b8e8ea")
    fm_m = hx("#72bac4")
    fm_d = hx("#235d6e")
    arc_pts = [(2, 10), (3, 9), (4, 8), (5, 8), (6, 7), (7, 7), (8, 7), (9, 7), (10, 8), (11, 8), (12, 9), (13, 10)]
    for i, (ax, ay) in enumerate(arc_pts):
        c3.px(ax, ay + 1, fm_m)
        c3.px(ax, ay, fm_w if i in (2, 4, 5, 6, 8, 9) else fm_l)
        if 3 <= i <= 8:
            c3.px(ax, ay + 2, fm_d if i % 2 == 0 else fm_m)
    # Tiny crisp drifting foam dots near arc tips
    c3.px(4, 11, fm_l); c3.px(11, 11, fm_l); c3.px(7, 10, fm_w); c3.px(14, 11, fm_m); c3.px(1, 11, fm_m)
    paste_frame(sheet, c3.to_image(), 3, 0, 16, 16)

    # 4: flat warm stepping stone w/ moss corner
    c4 = PixelCanvas(16, 16)
    st_sp = hx("#c7bfb0")
    st_hi = hx("#aba293")
    st_md = hx("#80786c")
    st_dk = hx("#524d47")
    c4.ellipse(7.5, 9.2, 5.8, 3.6, st_dk)
    c4.ellipse(7.5, 8.2, 5.6, 3.2, st_md)
    c4.ellipse(7.2, 7.8, 4.6, 2.3, st_hi)
    c4.hline(5, 9, 6, st_sp); c4.px(4, 7, st_sp)
    # Subtle weathered stone fissure
    c4.px(9, 8, st_dk); c4.px(10, 9, st_dk); c4.px(8, 9, st_md)
    # Cozy olive moss corner draping top-left!
    for mx, my, mc in [(3, 6, g3), (4, 6, g4), (5, 6, g3), (3, 7, g2), (4, 7, g2), (5, 7, g1), (3, 8, g1)]:
        c4.px(mx, my, mc)
    paste_frame(sheet, c4.outlined(INK), 4, 0, 16, 16)

    # 5: blooming mini pink lotus bud on dark-green pad highlight
    c5 = PixelCanvas(16, 16)
    c5.ellipse_shaded(7.5, 9.6, 5.6, 3.4, g2, g1, g0, lx=-0.3, ly=-0.6)
    c5.hline(4, 8, 7, g3)
    c5.erase(11, 10); c5.erase(12, 10); c5.erase(13, 10)  # Cute lily notch!
    # Plump blooming pink lotus bud centered atop pad!
    p_sp = hx("#ffe6f0")
    p_hi = hx("#ff9ec0")
    p_md = hx("#e36292")
    p_dk = hx("#9e2c59")
    c5.poly([(4, 8), (6, 5), (8, 9)], p_md)
    c5.poly([(11, 8), (9, 5), (7, 9)], p_dk)
    c5.poly([(5, 9), (7, 3), (8, 3), (10, 9)], p_hi)
    c5.vline(7, 3, 7, p_sp); c5.px(8, 4, p_sp)
    c5.hline(5, 10, 9, p_dk)
    c5.px(8, 6, hx("#ffe166"))  # Tiny golden stamen peek!
    paste_frame(sheet, c5.outlined(INK), 5, 0, 16, 16)

    return sheet


# =============================================================================
# 39. UI FRAMES (9-SLICE) — 96 x 32 (3 x 32x32 panels for 8px corner insets!)
# Strict binary alpha [0, 255], crisp #1c1420 1px outer border
# 0: Walnut Wood & Brass, 1: Warm Parchment Card, 2: Dark Twilight Gold Badge
# =============================================================================
def build_ui_frames() -> Image.Image:
    """96 x 32 (32x32, 3 cols x 1 row) hand-pixelled 9-slice UI panels for 8px corner insets."""
    sheet = Image.new("RGBA", (96, 32), TRANSPARENT)

    def _draw_rounded_frame(c: PixelCanvas, fill: RGBA) -> None:
        """Chamfered 32x32 inner shape (leaves 1px corner notches so #1c1420 outer rim looks cozy!)."""
        c.rect(2, 1, 29, 30, fill)
        c.rect(1, 2, 30, 29, fill)

    # --- COL 0: WALNUT WOOD & BRASS ---
    w0 = PixelCanvas(32, 32)
    wd_sp = hx("#c78d57")  # Top inner highlight bevel
    wd_hi = hx("#9e673f")  # Lit walnut edge
    wd_md = hx("#7a4c2f")  # Primary walnut rim
    wd_dk = hx("#5a3622")  # Shaded walnut edge
    wd_in = hx("#24161d")  # Crisp inner hairline
    wd_bg = hx("#352226")  # Deep cozy panel fill
    gd_sp = hx("#fff2a8")  # Brass rivet specular glint
    gd_hi = hx("#f5c242")  # Brass highlight
    gd_md = hx("#c48823")  # Brass body
    gd_dk = hx("#6e4312")  # Brass shadow

    _draw_rounded_frame(w0, wd_md)
    # Clean horizontal & vertical bevels (uniform across x=8..23 & y=8..23 for seamless 9-slice!)
    w0.hline(2, 29, 1, wd_hi)
    w0.hline(1, 30, 2, wd_sp)  # Bright sunlit top edge
    w0.hline(1, 30, 3, wd_hi)
    w0.hline(1, 30, 4, wd_md)
    w0.hline(1, 30, 27, wd_md)
    w0.hline(1, 30, 28, wd_dk)
    w0.hline(1, 30, 29, wd_dk)
    w0.hline(2, 29, 30, hx("#422518"))
    w0.vline(1, 2, 29, wd_hi)
    w0.vline(2, 3, 28, wd_hi)
    w0.vline(3, 3, 28, wd_md)
    w0.vline(4, 4, 27, wd_md)
    w0.vline(27, 4, 27, wd_dk)
    w0.vline(28, 3, 28, wd_dk)
    w0.vline(29, 3, 28, wd_dk)
    w0.vline(30, 2, 29, hx("#422518"))
    # Subtle horizontal wood-grain highlight along top inner bevel & side ribs (cleanly stretchable!)
    w0.hline(5, 26, 5, wd_sp)
    w0.hline(5, 26, 26, wd_dk)
    w0.vline(5, 5, 26, wd_hi)
    w0.vline(26, 5, 26, wd_dk)
    # Crisp inner hairline #24161d + deep cozy fill #352226
    w0.rect(6, 6, 25, 25, wd_in)
    w0.rect(7, 7, 24, 24, wd_bg)
    # Subtle inner top shadow strip inside panel for cozy recessed depth
    w0.hline(7, 24, 7, hx("#2b1b1f"))
    # Tiny repeating subtle wood-grain tone bands strictly inside 8..23? Keep pure for smooth linear stretch;
    # rich wood grain ticks tucked inside the 8x8 corners!
    for gx, gy in [(6, 3), (25, 3), (6, 28), (25, 28)]:
        w0.px(gx, gy, wd_dk)
    # Ornate chamfered brass corner brackets + gleaming gold brass rivets (strictly inside 0..7 & 24..31!)
    corners = [(2, 2, 1, 1), (29, 2, -1, 1), (2, 29, 1, -1), (29, 29, -1, -1)]
    for cx, cy, sx, sy in corners:
        # L-shaped brass corner strap rim
        for k in range(5):
            w0.px(cx + sx * k, cy, gd_md if (sx > 0 and sy > 0) else gd_dk)
            w0.px(cx, cy + sy * k, gd_md if sx > 0 else gd_dk)
        w0.px(cx + sx, cy, gd_hi); w0.px(cx, cy + sy, gd_hi)
        # 2x2 gleaming round brass rivet stud!
        rx = min(cx + sx, cx + sx * 2)
        ry = min(cy + sy, cy + sy * 2)
        w0.rect(rx, ry, rx + 1, ry + 1, gd_hi)
        w0.px(rx, ry, gd_sp)
        w0.px(rx + 1, ry + 1, gd_dk)
        # Crisp dark rivet-bracket corner pin
        w0.px(cx + sx * 4, cy + sy * 4, gd_md)
    # Clean crisp #1c1420 1px outer frame border
    paste_frame(sheet, w0.outlined(INK), 0, 0, 32, 32)

    # --- COL 1: WARM PARCHMENT CARD ---
    p1 = PixelCanvas(32, 32)
    pc_sp = hx("#fff9eb")  # Top cream sheen
    pc_hi = hx("#efe0be")  # Warm parchment highlight
    pc_md = hx("#d6be91")  # Shaded parchment edge
    pc_dk = hx("#b09464")  # Deep antique rim
    pc_st = hx("#9e7c51")  # Stitched cream border thread
    pc_tr = hx("#5e412c")  # Dark walnut inner trim
    pc_bg = hx("#f5e8cc")  # Clean cozy parchment interior fill

    _draw_rounded_frame(p1, pc_hi)
    # Outer antique beveled rim
    p1.hline(2, 29, 1, pc_sp)
    p1.hline(1, 30, 2, pc_hi)
    p1.hline(1, 30, 29, pc_md)
    p1.hline(2, 29, 30, pc_dk)
    p1.vline(1, 2, 29, pc_hi)
    p1.vline(30, 2, 29, pc_md)
    # Dark walnut crisp inner trim line (#5e412c) at inset 3
    p1.rect(3, 3, 28, 28, pc_tr)
    p1.rect(4, 4, 27, 27, pc_md)
    p1.rect(5, 5, 26, 26, pc_bg)
    p1.hline(5, 26, 5, pc_sp)
    p1.hline(5, 26, 26, pc_hi)
    # Subtle antique corner notches & crisp hand-stitched corner accents (strictly inside 8x8 corners!)
    for cx, cy, sx, sy in corners:
        p1.px(cx + sx * 2, cy + sy * 2, pc_dk)
        p1.px(cx + sx * 3, cy + sy * 3, pc_tr)
        p1.px(cx + sx * 4, cy + sy * 4, pc_st)
        p1.px(cx + sx * 5, cy + sy * 4, pc_md)
        p1.px(cx + sx * 4, cy + sy * 5, pc_md)
        p1.px(cx + sx * 4, cy + sy * 2, pc_sp)
        p1.px(cx + sx * 2, cy + sy * 4, pc_sp)
    # Clean stretch-safe delicate inner parchment rule along x=8..23 & y=8..23 (zero dash wobble!)
    pc_rule = hx("#e3d0ab")
    p1.hline(8, 23, 6, pc_rule); p1.hline(8, 23, 25, pc_rule)
    p1.vline(6, 8, 23, pc_rule); p1.vline(25, 8, 23, pc_rule)
    # Tiny antique corner notch cutouts on outer perimeter
    p1.erase(2, 1); p1.erase(1, 2)
    p1.erase(29, 1); p1.erase(30, 2)
    p1.erase(2, 30); p1.erase(1, 29)
    p1.erase(29, 30); p1.erase(30, 29)
    paste_frame(sheet, p1.outlined(INK), 1, 0, 32, 32)

    # --- COL 2: DARK TWILIGHT GOLD BADGE ---
    t2 = PixelCanvas(32, 32)
    pl_bg = hx("#271a2b")  # Deep twilight plum fill
    pl_hi = hx("#3b2842")  # Subtle inner plum rim glow
    pl_dk = hx("#1c1120")  # Deep groove between double gold rails
    fg_w = hx("#fffbe0")   # Filigree star specular
    fg_hi = hx("#ffe07d")  # Bright gold filigree
    fg_md = hx("#d99f2b")  # Royal gold rail
    fg_dk = hx("#8c5911")  # Antique bronze lower shade

    _draw_rounded_frame(t2, pl_bg)
    # Outer royal gold rail (inset 1..2)
    t2.hline(2, 29, 1, fg_hi)
    t2.hline(1, 30, 2, fg_md)
    t2.hline(1, 30, 29, fg_md)
    t2.hline(2, 29, 30, fg_dk)
    t2.vline(1, 2, 29, fg_hi)
    t2.vline(2, 2, 29, fg_md)
    t2.vline(29, 2, 29, fg_md)
    t2.vline(30, 2, 29, fg_dk)
    # Deep twilight plum groove separating DOUBLE gold rim (inset 3)
    t2.rect(3, 3, 28, 28, pl_dk)
    # Inner fine gold filigree rail (inset 4)
    t2.rect(4, 4, 27, 27, fg_md)
    t2.hline(4, 27, 4, fg_hi)
    t2.hline(4, 27, 27, fg_dk)
    t2.vline(4, 4, 27, fg_hi)
    t2.vline(27, 4, 27, fg_dk)
    # Deep twilight plum interior w/ soft inner rim sheen at inset 5
    t2.rect(5, 5, 26, 26, pl_hi)
    t2.rect(6, 6, 25, 25, pl_bg)
    # Ornate diamond-tipped golden filigree corner flourishes (inside 8x8 corners!)
    for cx, cy, sx, sy in corners:
        t2.px(cx, cy, fg_w)
        t2.px(cx + sx, cy + sy, fg_hi)
        t2.px(cx + sx * 2, cy + sy * 2, fg_w)
        t2.px(cx + sx * 3, cy + sy * 2, fg_hi)
        t2.px(cx + sx * 2, cy + sy * 3, fg_hi)
        t2.px(cx + sx * 4, cy + sy * 4, fg_md)
        t2.px(cx + sx * 3, cy + sy * 4, fg_hi)
        t2.px(cx + sx * 4, cy + sy * 3, fg_hi)
        t2.px(cx + sx * 5, cy + sy * 2, fg_hi)
        t2.px(cx + sx * 2, cy + sy * 5, fg_hi)
    paste_frame(sheet, t2.outlined(INK), 2, 0, 32, 32)

    return sheet


# =============================================================================
# VERIFICATION & CONTACT SHEET GENERATOR
# =============================================================================
EXPECTED_FILES: List[Tuple[Path, int, int]] = [
    (SPRITES_DIR / "cats_sheet.png", 192, 256),
    (SPRITES_DIR / "whisker_sword.png", 144, 48),
    (SPRITES_DIR / "hats_sheet.png", 320, 32),
    (SPRITES_DIR / "hats_sheet_2.png", 256, 32),
    (SPRITES_DIR / "weapons_sheet.png", 192, 32),
    (SPRITES_DIR / "weapons_sheet_2.png", 128, 32),
    (SPRITES_DIR / "bento_icons.png", 64, 16),
    (SPRITES_DIR / "enemies_sheet.png", 144, 180),
    (SPRITES_DIR / "bosses_sheet.png", 144, 144),
    (SPRITES_DIR / "sardine_cannon.png", 48, 24),
    (SPRITES_DIR / "fish_sheet.png", 288, 32),
    (SPRITES_DIR / "fish_sheet_2.png", 288, 32),
    (SPRITES_DIR / "treasure_chest.png", 48, 24),
    (SPRITES_DIR / "grass_tufts.png", 80, 20),
    (SPRITES_DIR / "tree_oak.png", 64, 72),
    (SPRITES_DIR / "bush_moss.png", 32, 26),
    (SPRITES_DIR / "rock_moss.png", 48, 18),
    (SPRITES_DIR / "fallen_log.png", 44, 22),
    (SPRITES_DIR / "lily_pad.png", 60, 14),
    (SPRITES_DIR / "cattail.png", 32, 28),
    (SPRITES_DIR / "flowers.png", 48, 12),
    (SPRITES_DIR / "props_extra.png", 192, 32),
    (SPRITES_DIR / "critters_sheet.png", 96, 32),
    (SPRITES_DIR / "meadow_tiles_hd.png", 128, 32),
    (SPRITES_DIR / "pond_rim_details.png", 96, 16),
    (SPRITES_DIR / "ui_frames.png", 96, 32),
    (SPRITES_DIR / "cat_wagon.png", 64, 56),
    (SPRITES_DIR / "crow_tower.png", 64, 68),
    (SPRITES_DIR / "slash_arc.png", 84, 28),
    (SPRITES_DIR / "particles.png", 64, 8),
    (SPRITES_DIR / "icons.png", 160, 16),
    (SPRITES_DIR / "portraits_sheet.png", 256, 32),
    (SPRITES_DIR / "portrait_mochi_crown.png", 32, 32),
    (SPRITES_DIR / "cursor_paw.png", 16, 16),
    (SPRITES_DIR / "decor_sheet.png", 256, 32),
    (SPRITES_DIR / "emotes_sheet.png", 96, 16),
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
    native_w, native_h = 520, 772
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

    # 3. CATS SHEET (192x256)
    box(20, 290, 192, 256, hx("#576b43"), "CATS SHEET (192x256 - 8 breeds x 6 anims)")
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
    box(20, 564, 288, 32, hx("#205468"), "FISH SHEET (288x32 - 12 species x 2 swim frames)")
    bg.alpha_composite(fish, (20, 564))

    # 8. HATS & WEAPONS RAW SHEETS + BASES CLOSE-UP
    box(20, 614, 320, 32, hx("#3a3245"), "HATS SHEET RAW (320x32)")
    bg.alpha_composite(hats, (20, 614))
    box(20, 662, 192, 32, hx("#3a3245"), "WEAPONS SHEET RAW (192x32)")
    bg.alpha_composite(weapons, (20, 662))
    box(356, 614, 64, 56, hx("#4d3f52"), "CAT WAGON")
    bg.alpha_composite(wagon, (356, 614))
    box(432, 602, 64, 68, hx("#4d3f52"), "CROW TOWER")
    bg.alpha_composite(tower, (432, 602))

    # 9. SEAMLESS WRAP SEAM TEST (castle_mid + brick_road shifted by 240px!)
    box(20, 712, 480, 48, hx("#d96b6b"), "SEAMLESS WRAP CHECK (shifted +240px - seam at center x=240)")
    seam = Image.new("RGBA", (480, 48), hx("#f49b6a"))
    seam.alpha_composite(cmid.crop((240, 100, 480, 130)), (0, 0))
    seam.alpha_composite(cmid.crop((0, 100, 240, 130)), (240, 0))
    seam.alpha_composite(road.crop((240, 0, 480, 28)), (0, 20))
    seam.alpha_composite(road.crop((0, 0, 240, 28)), (240, 20))
    bg.paste(seam, (20, 712))

    zoomed = bg.resize((native_w * 2, native_h * 2), Image.Resampling.NEAREST)
    zoomed.save(out_path, "PNG")


def generate_all(make_contact: bool = False) -> None:
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    BG_DIR.mkdir(parents=True, exist_ok=True)

    outputs: List[Tuple[Path, Image.Image]] = [
        (SPRITES_DIR / "cats_sheet.png", build_cats_sheet()),
        (SPRITES_DIR / "whisker_sword.png", build_whisker_sword()),
        (SPRITES_DIR / "hats_sheet.png", build_hats_sheet()),
        (SPRITES_DIR / "hats_sheet_2.png", build_hats_sheet_2()),
        (SPRITES_DIR / "weapons_sheet.png", build_weapons_sheet()),
        (SPRITES_DIR / "weapons_sheet_2.png", build_weapons_sheet_2()),
        (SPRITES_DIR / "bento_icons.png", build_bento_icons()),
        (SPRITES_DIR / "enemies_sheet.png", build_enemies_sheet()),
        (SPRITES_DIR / "bosses_sheet.png", build_bosses_sheet()),
        (SPRITES_DIR / "sardine_cannon.png", build_sardine_cannon()),
        (SPRITES_DIR / "fish_sheet.png", build_fish_sheet()),
        (SPRITES_DIR / "fish_sheet_2.png", build_fish_sheet_2()),
        (SPRITES_DIR / "treasure_chest.png", build_treasure_chest()),
        (SPRITES_DIR / "grass_tufts.png", build_grass_tufts()),
        (SPRITES_DIR / "tree_oak.png", build_tree_oak()),
        (SPRITES_DIR / "bush_moss.png", build_bush_moss()),
        (SPRITES_DIR / "rock_moss.png", build_rock_moss()),
        (SPRITES_DIR / "fallen_log.png", build_fallen_log()),
        (SPRITES_DIR / "lily_pad.png", build_lily_pad()),
        (SPRITES_DIR / "cattail.png", build_cattail()),
        (SPRITES_DIR / "flowers.png", build_flowers()),
        (SPRITES_DIR / "props_extra.png", build_props_extra()),
        (SPRITES_DIR / "critters_sheet.png", build_critters_sheet()),
        (SPRITES_DIR / "meadow_tiles_hd.png", build_meadow_tiles_hd()),
        (SPRITES_DIR / "pond_rim_details.png", build_pond_rim_details()),
        (SPRITES_DIR / "ui_frames.png", build_ui_frames()),
        (SPRITES_DIR / "cat_wagon.png", build_cat_wagon()),
        (SPRITES_DIR / "crow_tower.png", build_crow_tower()),
        (SPRITES_DIR / "slash_arc.png", build_slash_arc()),
        (SPRITES_DIR / "particles.png", build_particles()),
        (SPRITES_DIR / "icons.png", build_icons()),
        (SPRITES_DIR / "portraits_sheet.png", build_portraits_sheet()),
        (SPRITES_DIR / "portrait_mochi_crown.png", build_portrait_mochi_crown()),
        (SPRITES_DIR / "cursor_paw.png", build_cursor_paw()),
        (SPRITES_DIR / "decor_sheet.png", build_decor_sheet()),
        (SPRITES_DIR / "emotes_sheet.png", build_emotes_sheet()),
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
