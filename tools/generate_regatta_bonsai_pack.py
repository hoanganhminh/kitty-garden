#!/usr/bin/env python3
"""
Deterministic 16-bit Pixel-Art Asset Pack Generator for Sprint 22 (GOAL-21):
Paper Boat Regatta & Zen Bonsai Trim — Kitty Garden: Whiskers & Waves.

Generates:
  1. public/assets/sprites/regatta_sheet.png   -- 192 x 64 RGBA (6x2 grid of 32x32, top-3/4 view)
  2. public/assets/sprites/bonsai_sheet.png    -- 192 x 48 RGBA (4x1 grid of 48x48, ground y=44)
  3. artifacts/regatta_bonsai_preview.png      -- 3x nearest-neighbor labeled preview + context swatches

Exact regatta_sheet.png frame layout (index = row * 6 + col, 32x32 cells):
  Row 0 (0..5):
    0: boat_newsprint  -- Classic cream/newsprint origami boat pointing RIGHT w/ sail fold & red line
    1: boat_sakura     -- Folded pink Sakura Washi paper boat pointing RIGHT w/ tiny white blossom dots
    2: boat_golden     -- Folded gleaming Golden Foil origami boat pointing RIGHT w/ specular gleams
    3: boat_sardine    -- Playful teal-silver-crimson Sardine Wrapper boat pointing RIGHT w/ fish print
    4: lotus_swirl     -- Spinning turquoise & cream-foam river whirlpool spiral w/ 2 tiny pink petals
    5: star_petal      -- Radiant glowing golden 5-point star-blossom collectible
  Row 1 (6..11):
    6: rival_duck      -- Adorable yellow racing duckling swimming RIGHT wearing a tiny red bandana
    7: rival_frog      -- Plucky emerald pond frog paddling a tiny lily-leaf raft RIGHT
    8: brook_rock      -- Mossy smooth river stone emerging from water w/ crisp white foam collar
    9: lily_cluster    -- Broad notched emerald lily pad topped with a blooming pink lotus
   10: ripple_boost    -- Bright glowing cyan-white double chevron current speed-boost pad pointing RIGHT
   11: finish_buoy     -- Festive red-and-cream bamboo river marker flag buoy

Exact bonsai_sheet.png frame layout (col 0..3, 48x48 cells, grounded y=44):
    0: bonsai_sakura   -- Twisted dark-bark bonsai in cobalt glazed tray w/ pink cherry-blossom clouds
    1: bonsai_maple    -- Sweeping windswept bonsai in dark slate pot w/ crimson-amber maple leaf clouds
    2: bonsai_pine     -- Classic zen jade pine bonsai in terracotta oval pot w/ deep-emerald needle pads
    3: bonsai_plum     -- Festive golden Hoa Mai plum-blossom bonsai in ornate red-and-gold ceramic pot

Strict technical guarantees:
  - Deterministic seeded generation (identical pixel output every run)
  - Exact RGBA dimensions
  - Strict binary alpha {0, 255} ONLY (zero semi-transparent pixels)
  - Zero RGB under alpha=0 (transparent pixels strictly (0, 0, 0, 0))
  - Zero opaque pixels touching cell borders (x=0, x=max, y=0, y=max)
  - Crisp 1px cardinal #1c1420 dark outer outline (100% of exterior boundary pixels)
  - Every bonsai cell has its lowest opaque #1c1420 ground row strictly at y=44

Usage:
  py tools/generate_regatta_bonsai_pack.py              # generate, verify, and save preview
  py tools/generate_regatta_bonsai_pack.py --no-preview # generate & verify only
"""

from __future__ import annotations

import argparse
import hashlib
import math
from pathlib import Path
from typing import Callable, Sequence

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ARTIFACTS_DIR = ROOT / "artifacts"

REGATTA_PATH = SPRITES_DIR / "regatta_sheet.png"
BONSAI_PATH = SPRITES_DIR / "bonsai_sheet.png"
PREVIEW_PATH = ARTIFACTS_DIR / "regatta_bonsai_preview.png"

SEED = 202622

RGBA = tuple[int, int, int, int]
TRANSPARENT: RGBA = (0, 0, 0, 0)
INK: RGBA = (28, 20, 32, 255)        # #1c1420 signature Kitty Garden outline
INK_SOFT: RGBA = (48, 34, 52, 255)   # subtle dark plum interior crease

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
    tc = max(0.0, min(0.9999, t))
    sc = tc * n
    i = int(sc)
    return bayer_pick(x, y, sc - i, ramp[i], ramp[min(n, i + 1)])


def ih(x: int, y: int, seed: int = SEED) -> float:
    """Deterministic integer hash in [0, 1)."""
    v = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    v = ((v ^ (v >> 13)) * 1274126177) & 0xFFFFFFFF
    v ^= v >> 16
    return v / 4294967296.0


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def clamp01(v: float) -> float:
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def point_in_poly(px: float, py: float, pts: Sequence[tuple[float, float]]) -> bool:
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def dist_point_seg(
    px: float, py: float, x0: float, y0: float, x1: float, y1: float
) -> tuple[float, float]:
    """Return (distance, clamped_t) from point (px, py) to segment (x0,y0)-(x1,y1)."""
    dx = x1 - x0
    dy = y1 - y0
    l2 = dx * dx + dy * dy
    if l2 <= 1e-9:
        return math.hypot(px - x0, py - y0), 0.0
    t = clamp01(((px - x0) * dx + (py - y0) * dy) / l2)
    qx = x0 + t * dx
    qy = y0 + t * dy
    return math.hypot(px - qx, py - qy), t


class PixelCanvas:
    """Strict binary-alpha integer pixel grid."""

    def __init__(self, w: int, h: int) -> None:
        self.w = w
        self.h = h
        self.arr = np.zeros((h, w, 4), dtype=np.uint8)

    def copy(self) -> PixelCanvas:
        out = PixelCanvas(self.w, self.h)
        out.arr[:] = self.arr
        return out

    def px(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            if color[3] == 0:
                self.arr[y, x] = TRANSPARENT
            else:
                self.arr[y, x] = (color[0], color[1], color[2], 255)

    def px_if_empty(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h and self.arr[y, x, 3] == 0:
            self.px(x, y, color)

    def px_if_filled(self, x: int, y: int, color: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h and self.arr[y, x, 3] == 255:
            self.px(x, y, color)

    def is_opaque(self, x: int, y: int) -> bool:
        return 0 <= x < self.w and 0 <= y < self.h and self.arr[y, x, 3] == 255

    def get(self, x: int, y: int) -> RGBA:
        if 0 <= x < self.w and 0 <= y < self.h:
            r, g, b, a = self.arr[y, x]
            return (int(r), int(g), int(b), int(a))
        return TRANSPARENT

    def rect(self, x: int, y: int, w: int, h: int, color: RGBA) -> None:
        x0 = max(0, x)
        y0 = max(0, y)
        x1 = min(self.w, x + w)
        y1 = min(self.h, y + h)
        if x0 < x1 and y0 < y1:
            c = TRANSPARENT if color[3] == 0 else (color[0], color[1], color[2], 255)
            self.arr[y0:y1, x0:x1] = c

    def hline(self, x0: int, x1: int, y: int, color: RGBA) -> None:
        if y < 0 or y >= self.h:
            return
        if x1 < x0:
            x0, x1 = x1, x0
        x0 = max(0, x0)
        x1 = min(self.w - 1, x1)
        if x0 <= x1:
            c = TRANSPARENT if color[3] == 0 else (color[0], color[1], color[2], 255)
            self.arr[y, x0 : x1 + 1] = c

    def vline(self, x: int, y0: int, y1: int, color: RGBA) -> None:
        if x < 0 or x >= self.w:
            return
        if y1 < y0:
            y0, y1 = y1, y0
        y0 = max(0, y0)
        y1 = min(self.h - 1, y1)
        if y0 <= y1:
            c = TRANSPARENT if color[3] == 0 else (color[0], color[1], color[2], 255)
            self.arr[y0 : y1 + 1, x] = c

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
                    self.px(xx, yy, color)

    def poly(self, pts: Sequence[tuple[float, float]], color: RGBA) -> None:
        if len(pts) < 3:
            return
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        x0 = max(0, int(math.floor(min(xs) - 1)))
        x1 = min(self.w - 1, int(math.ceil(max(xs) + 1)))
        y0 = max(0, int(math.floor(min(ys) - 1)))
        y1 = min(self.h - 1, int(math.ceil(max(ys) + 1)))
        for yy in range(y0, y1 + 1):
            for xx in range(x0, x1 + 1):
                if point_in_poly(xx + 0.05, yy + 0.05, pts):
                    self.px(xx, yy, color)

    def poly_fn(
        self, pts: Sequence[tuple[float, float]], fn: Callable[[int, int], RGBA | None]
    ) -> None:
        if len(pts) < 3:
            return
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        x0 = max(0, int(math.floor(min(xs) - 1)))
        x1 = min(self.w - 1, int(math.ceil(max(xs) + 1)))
        y0 = max(0, int(math.floor(min(ys) - 1)))
        y1 = min(self.h - 1, int(math.ceil(max(ys) + 1)))
        for yy in range(y0, y1 + 1):
            for xx in range(x0, x1 + 1):
                if point_in_poly(xx + 0.05, yy + 0.05, pts):
                    c = fn(xx, yy)
                    if c is not None:
                        self.px(xx, yy, c)

    def blit(self, src: PixelCanvas, ox: int = 0, oy: int = 0) -> None:
        sx0 = max(0, -ox)
        sy0 = max(0, -oy)
        dx0 = max(0, ox)
        dy0 = max(0, oy)
        bw = min(src.w - sx0, self.w - dx0)
        bh = min(src.h - sy0, self.h - dy0)
        if bw <= 0 or bh <= 0:
            return
        patch = src.arr[sy0 : sy0 + bh, sx0 : sx0 + bw]
        mask = patch[:, :, 3] == 255
        dst = self.arr[dy0 : dy0 + bh, dx0 : dx0 + bw]
        dst[mask] = patch[mask]

    def outline_cardinal(self, color: RGBA = INK, skip_border: bool = True) -> None:
        """Add crisp 1px 4-connected exterior outline around all opaque pixels."""
        alpha = self.arr[:, :, 3] == 255
        padded = np.pad(alpha, 1, mode="constant", constant_values=False)
        adj = (
            padded[:-2, 1:-1]
            | padded[2:, 1:-1]
            | padded[1:-1, :-2]
            | padded[1:-1, 2:]
        )
        edge = adj & (~alpha)
        if skip_border:
            edge[0, :] = False
            edge[-1, :] = False
            edge[:, 0] = False
            edge[:, -1] = False
        self.arr[edge] = color

    def outline_mask(self, mask: np.ndarray, color: RGBA = INK) -> None:
        """Add 1px cardinal outline onto current canvas around a boolean mask where empty or overwriting."""
        padded = np.pad(mask, 1, mode="constant", constant_values=False)
        adj = (
            padded[:-2, 1:-1]
            | padded[2:, 1:-1]
            | padded[1:-1, :-2]
            | padded[1:-1, 2:]
        )
        edge = adj & (~mask)
        edge[0, :] = False
        edge[-1, :] = False
        edge[:, 0] = False
        edge[:, -1] = False
        self.arr[edge] = color

    def scrub_transparent_rgb(self) -> None:
        zero = self.arr[:, :, 3] < 128
        self.arr[zero] = TRANSPARENT
        self.arr[~zero, 3] = 255

    def to_image(self) -> Image.Image:
        self.scrub_transparent_rgb()
        return Image.fromarray(self.arr, mode="RGBA")


def draw_outlined_layer(dst: PixelCanvas, fn: Callable[[PixelCanvas], None], outline: RGBA = INK) -> None:
    """Draw into a temp layer, outline with cardinal INK, and composite over dst."""
    layer = PixelCanvas(dst.w, dst.h)
    fn(layer)
    layer.outline_cardinal(outline)
    dst.blit(layer)


# ==============================================================================
# COHESIVE KITTY GARDEN COLOR RAMPS (hue-shifted 5-6 tones)
# ==============================================================================

# Water & crisp brook foam
FOAM_RAMP = [hx("#4c9fae"), hx("#8ad8de"), hx("#cbf3f2"), hx("#f0fbfa"), hx("#ffffff")]
WATER_SWIRL = [
    hx("#153c4f"),  # deep abyss eye
    hx("#1d5a70"),  # inner vortex teal
    hx("#287f94"),  # river turquoise shadow
    hx("#3fa9b8"),  # vibrant turquoise mid
    hx("#6ed4d6"),  # bright sunlit cyan
    hx("#b5f4f0"),  # near-foam aqua
]
BOOST_CYAN = [
    hx("#1b627d"),
    hx("#2797b0"),
    hx("#4fd3de"),
    hx("#98f5f5"),
    hx("#e3ffff"),
    hx("#ffffff"),
]

# Origami boats
NEWSPRINT_RAMP = [
    hx("#827263"),  # deep cavity shadow
    hx("#a3927d"),  # fold shade
    hx("#c4b49c"),  # cool right-plane parchment
    hx("#dfd1b9"),  # mid warm newsprint
    hx("#f2e6cf"),  # sunlit paper
    hx("#fcf6e8"),  # crisp bright crease edge
]
NEWSPRINT_RED = [hx("#8f2424"), hx("#c43330"), hx("#e34e44")]
NEWSPRINT_INK = hx("#695d52")

SAKURA_PAPER = [
    hx("#8c385c"),  # deep cavity plum-pink
    hx("#b55078"),  # shadow fold
    hx("#d9749b"),  # cool right-plane rose
    hx("#f29ec0"),  # mid sakura washi
    hx("#ffc8de"),  # sunlit blush
    hx("#fff0f6"),  # bright highlight edge
]

GOLD_FOIL = [
    hx("#5e3112"),  # deepest cavity bronze
    hx("#8f4f16"),  # shadow umber-gold
    hx("#c77e1d"),  # burnished bronze-gold
    hx("#edb532"),  # rich mirror gold
    hx("#ffe361"),  # bright sun gold
    hx("#fffbe0"),  # crisp white-gold specular
]

SARDINE_SILVER = [
    hx("#4b5f73"),
    hx("#6f859c"),
    hx("#9ab0c4"),
    hx("#c9d9e6"),
    hx("#e8f2f7"),
    hx("#ffffff"),
]
SARDINE_TEAL = [
    hx("#1a4d5c"),
    hx("#256f80"),
    hx("#3a9da8"),
    hx("#66c7cb"),
    hx("#a5e6e6"),
]
SARDINE_RED = [
    hx("#6e1820"),
    hx("#a8242b"),
    hx("#db3b37"),
    hx("#f5695b"),
]

# Star-petal gold
STAR_GOLD = [
    hx("#914815"),
    hx("#cc771b"),
    hx("#f5ad27"),
    hx("#ffd84d"),
    hx("#fff299"),
    hx("#ffffff"),
]
STAR_BLUSH = hx("#ff9d5c")

# Duckling & frog
DUCK_YELLOW = [
    hx("#9e5d14"),
    hx("#cf8719"),
    hx("#f2b629"),
    hx("#ffdb47"),
    hx("#fff085"),
    hx("#fffbe0"),
]
DUCK_BILL = [hx("#a33e14"), hx("#d95e1a"), hx("#f78828"), hx("#ffb357")]
BANDANA_RED = [hx("#781822"), hx("#b3242b"), hx("#e33c36"), hx("#ff7566")]

FROG_GREEN = [
    hx("#1b4a2f"),
    hx("#2b7040"),
    hx("#449c4d"),
    hx("#6ec758"),
    hx("#a4e36f"),
]
FROG_BELLY = [hx("#99bf62"), hx("#cde388"), hx("#eef7be")]
PADDLE_WOOD = [hx("#54331d"), hx("#7d4f2c"), hx("#ab7441"), hx("#d49e61")]

# Brook rock & moss (harmonized with ref_04_woodland_pond_water.jpg)
ROCK_SLATE = [
    hx("#262d3b"),
    hx("#394454"),
    hx("#536173"),
    hx("#748394"),
    hx("#9ba9b8"),
    hx("#c2ced9"),
]
ROCK_WET = hx("#223242")
MOSS_RAMP = [
    hx("#24452b"),
    hx("#376634"),
    hx("#558f3d"),
    hx("#7cb84b"),
    hx("#add964"),
]

# Lily pad & lotus
LILY_RAMP = [
    hx("#19422b"),
    hx("#27633b"),
    hx("#3d8c4a"),
    hx("#5db357"),
    hx("#88d46c"),
    hx("#b5eb8a"),
]
LOTUS_PINK = [
    hx("#8a2c53"),
    hx("#ba4573"),
    hx("#e36d99"),
    hx("#fa9ec0"),
    hx("#ffd1e2"),
    hx("#fff2f7"),
]

# Buoy bamboo & festive stripes
BAMBOO_RAMP = [hx("#315227"), hx("#4e7d34"), hx("#78ab48"), hx("#a9d466"), hx("#d4ed93")]
CREAM_STRIPE = [hx("#b39b7d"), hx("#d9c5a7"), hx("#f2e5ce"), hx("#fff9ed")]

# Bonsai pots
POT_COBALT = [
    hx("#16234d"),
    hx("#223b7a"),
    hx("#355ca8"),
    hx("#5584d4"),
    hx("#8ab4f2"),
    hx("#cfe3ff"),
]
POT_SLATE = [
    hx("#20222e"),
    hx("#313647"),
    hx("#495166"),
    hx("#68738c"),
    hx("#8e9ab3"),
    hx("#b8c2d6"),
]
POT_TERRA = [
    hx("#4a1f1a"),
    hx("#753325"),
    hx("#a34c33"),
    hx("#cc6f49"),
    hx("#e89768"),
    hx("#f7c294"),
]
POT_LACQUER = [
    hx("#470e18"),
    hx("#751722"),
    hx("#ad232a"),
    hx("#de3a35"),
    hx("#fa6d5c"),
    hx("#ffab99"),
]
SOIL_RAMP = [hx("#291a19"), hx("#3d2722"), hx("#57392e"), hx("#704c3c")]

# Bonsai bark ramps
BARK_CHERRY = [hx("#241924"), hx("#382635"), hx("#52394a"), hx("#735366"), hx("#967486")]
BARK_MAPLE = [hx("#291e21"), hx("#453333"), hx("#664c47"), hx("#8a6a60"), hx("#ad8b7c")]
BARK_PINE = [hx("#2b1c1c"), hx("#4a2f26"), hx("#6e4735"), hx("#946348"), hx("#b88563")]
BARK_PLUM = [hx("#24181e"), hx("#3b282c"), hx("#593f3e"), hx("#7d5b54"), hx("#a17c70")]

# Bonsai foliage ramps (harmonized with trees_sheet.png)
SAKURA_CLOUD = [
    hx("#6e2648"),
    hx("#9c3a63"),
    hx("#cf5f8a"),
    hx("#f090b5"),
    hx("#ffc2d9"),
    hx("#ffe8f1"),
    hx("#fff7fa"),
]
MAPLE_CLOUD = [
    hx("#541320"),
    hx("#871c29"),
    hx("#bf312a"),
    hx("#e35e29"),
    hx("#f5932f"),
    hx("#ffc847"),
    hx("#fff099"),
]
PINE_CLOUD = [
    hx("#122b28"),
    hx("#1a453a"),
    hx("#27664c"),
    hx("#3c8c5e"),
    hx("#61b570"),
    hx("#91d986"),
    hx("#c2f0a8"),
]
PLUM_CLOUD = [
    hx("#7d3d0e"),
    hx("#b56214"),
    hx("#e39019"),
    hx("#fabd24"),
    hx("#ffe047"),
    hx("#fff485"),
    hx("#fffde0"),
]


# ==============================================================================
# ORIGAMI PAPER BOAT SHARED GEOMETRY (32x32, top-3/4 pointing RIGHT)
# ==============================================================================

def _draw_origami_boat_base(
    c: PixelCanvas,
    ramp: Sequence[RGBA],
    variant: str,
) -> None:
    """
    Crisp, unmistakable folded origami paper boat in top-3/4 profile pointing RIGHT!
    Leaves generous margin inside x=2..29, y=4..27 so 1px INK outline stays inside 1..30.
    """
    # Swept trailing white wake ribbon behind stern (left) + crisp bow splash curling under RIGHT prow!
    c.hline(3, 21, 26, FOAM_RAMP[2])
    c.hline(4, 19, 26, FOAM_RAMP[3])
    c.hline(6, 15, 26, FOAM_RAMP[4])
    c.hline(2, 5, 25, FOAM_RAMP[4])   # trailing speed wake tail on LEFT!
    c.px(24, 24, FOAM_RAMP[3])
    c.px(25, 23, FOAM_RAMP[4])
    c.px(26, 22, FOAM_RAMP[4])        # crisp white bow-wave droplet climbing RIGHT prow!

    # Back-rim far gunwale peeking behind central sail (top-3/4 depth cue, longer sleek bow pointing RIGHT!)
    back_rim = [(4, 17.5), (10, 14.5), (23, 14.2), (29.2, 15.0), (24, 20), (6, 20)]
    c.poly_fn(
        back_rim,
        lambda x, y: ramp[1] if x > 17 else ramp[2],
    )

    # Recessed dark origami cavity pocket inside hull
    cavity_left = [(5, 18), (10.5, 15.5), (14, 19), (7, 20)]
    cavity_right = [(18, 15.2), (27, 16.0), (23, 20), (15, 19)]
    c.poly(cavity_left, ramp[0])
    c.poly(cavity_right, ramp[0])

    # Crisp internal back crease highlights on upper-left & sleek prow-right gunwale tips
    c.line(4, 17, 10, 14, ramp[4])
    c.line(21, 14, 28, 15, ramp[3])

    # Central crisp triangular origami pyramid sail fold!
    # Positioned slightly aft-of-center (apex x=14.5, y=5) behind a long sleek pointed RIGHT prow -> instant RIGHT read!
    apex = (14.8, 5.0)
    sail_left_pts = [(8.2, 19.0), apex, (14.5, 19.5)]
    sail_right_pts = [apex, (22.2, 18.4), (14.5, 19.5)]

    if variant == "sardine":
        # Waxed silver-white triangular sail fold!
        def sail_l(x: int, y: int) -> RGBA:
            t = clamp01(0.76 - (y - 5) * 0.015 - (x - 9) * 0.012)
            return bayer_ramp(x, y, t, SARDINE_SILVER[2:])

        def sail_r(x: int, y: int) -> RGBA:
            t = clamp01(0.48 - (y - 5) * 0.02 - (x - 15) * 0.025)
            return bayer_ramp(x, y, t, SARDINE_SILVER[:4])

        c.poly_fn(sail_left_pts, sail_l)
        c.poly_fn(sail_right_pts, sail_r)
        # Crisp bright left folded edge & center ridge line
        c.line(8, 18, 15, 5, SARDINE_SILVER[5])
        c.line(15, 6, 14, 19, SARDINE_SILVER[1])
        c.line(14, 7, 13, 18, SARDINE_SILVER[5])
    elif variant == "golden":
        # Mirror-like diagonal specular bands on golden foil sail!
        def foil_l(x: int, y: int) -> RGBA:
            diag = (x * 0.85 + y * 0.55)
            if 13.8 <= diag <= 16.0 or 20.0 <= diag <= 21.4:
                return GOLD_FOIL[5]
            t = clamp01(0.78 - (y - 5) * 0.02 + math.sin(diag * 0.65) * 0.14)
            return bayer_ramp(x, y, t, GOLD_FOIL[2:])

        def foil_r(x: int, y: int) -> RGBA:
            diag = (x * 0.75 - y * 0.45)
            if 9.0 <= diag <= 10.3:
                return GOLD_FOIL[4]
            t = clamp01(0.46 - (x - 15) * 0.035 - (y - 5) * 0.018)
            return bayer_ramp(x, y, t, GOLD_FOIL[:4])

        c.poly_fn(sail_left_pts, foil_l)
        c.poly_fn(sail_right_pts, foil_r)
        c.line(8, 18, 15, 5, GOLD_FOIL[5])
        c.line(15, 6, 14, 19, GOLD_FOIL[1])
        c.line(14, 7, 13, 18, GOLD_FOIL[5])
    else:
        # Newsprint & Sakura paper planes
        def paper_l(x: int, y: int) -> RGBA:
            t = clamp01(0.84 - (y - 5) * 0.024 - (x - 9) * 0.01)
            return bayer_ramp(x, y, t, ramp[2:])

        def paper_r(x: int, y: int) -> RGBA:
            t = clamp01(0.55 - (y - 5) * 0.024 - (x - 15) * 0.028)
            return bayer_ramp(x, y, t, ramp[1:4])

        c.poly_fn(sail_left_pts, paper_l)
        c.poly_fn(sail_right_pts, paper_r)
        c.line(8, 18, 15, 5, ramp[5])
        c.line(15, 6, 14, 19, ramp[1])
        c.line(14, 7, 13, 18, ramp[5])

    # Crisp dark origami crease edges framing triangular sail fold
    c.line(8, 18, 22, 18, INK_SOFT)
    c.line(15, 5, 22, 18, INK_SOFT)
    c.line(8, 18, 14, 6, INK_SOFT)

    # Re-sharpen crisp inner sunlit bevel along left sail fold (1px inside INK_SOFT edge)
    bevel_c = SARDINE_SILVER[5] if variant == "sardine" else ramp[5]
    c.line(9, 18, 14, 7, bevel_c)

    # Sleek asymmetric front folded origami hull: shorter upright stern LEFT (4,18)-(6,25), sharp lifted bow RIGHT (29.4,15.0)-(22.5,25)!
    hull_pts = [(4.0, 17.8), (14.5, 19.0), (29.4, 15.0), (22.6, 25.0), (6.2, 25.0)]
    hull_shadow_lower = [(5.8, 22.8), (24.4, 22.2), (22.6, 25.0), (6.2, 25.0)]

    if variant == "sardine":
        def sard_hull(x: int, y: int) -> RGBA:
            if y >= 23:
                t = clamp01(0.75 - (x - 6) * 0.025)
                return bayer_ramp(x, y, t, SARDINE_RED[1:])
            if y == 19 or (x > 21 and y <= 18):
                return SARDINE_RED[2] if x < 21 else SARDINE_RED[1]
            t = clamp01(0.85 - (y - 19) * 0.14 - (x - 5) * 0.015)
            return bayer_ramp(x, y, t, SARDINE_TEAL)

        c.poly_fn(hull_pts, sard_hull)
        c.line(4, 17, 14, 19, SARDINE_SILVER[5])
        c.line(15, 19, 28, 15, SARDINE_SILVER[4])
        c.line(14, 19, 15, 24, SARDINE_TEAL[0])
        c.line(13, 19, 14, 24, SARDINE_TEAL[4])
        c.hline(7, 22, 25, SARDINE_RED[0])
    elif variant == "golden":
        def gold_hull(x: int, y: int) -> RGBA:
            diag = x * 0.7 + y * 0.9
            if 24.4 <= diag <= 26.2 or 31.8 <= diag <= 33.4:
                return GOLD_FOIL[5]
            t = clamp01(0.84 - (y - 17) * 0.085 - (x - 5) * 0.012)
            return bayer_ramp(x, y, t, GOLD_FOIL[1:])

        c.poly_fn(hull_pts, gold_hull)
        c.poly_fn(
            hull_shadow_lower,
            lambda x, y: bayer_ramp(x, y, clamp01(0.5 - (y - 23) * 0.25), GOLD_FOIL[:4]),
        )
        c.line(4, 17, 14, 19, GOLD_FOIL[5])
        c.line(15, 19, 28, 15, GOLD_FOIL[4])
        c.line(14, 19, 15, 24, GOLD_FOIL[1])
        c.line(13, 19, 14, 23, GOLD_FOIL[5])
        c.hline(7, 22, 25, GOLD_FOIL[0])
    else:
        def std_hull(x: int, y: int) -> RGBA:
            side_bias = -0.18 if x > 14 else 0.08
            t = clamp01(0.76 + side_bias - (y - 17) * 0.075)
            return bayer_ramp(x, y, t, ramp[1:])

        c.poly_fn(hull_pts, std_hull)
        c.poly_fn(
            hull_shadow_lower,
            lambda x, y: bayer_ramp(
                x, y, clamp01(0.52 - (x > 14) * 0.2 - (y - 23) * 0.22), ramp[:4]
            ),
        )
        c.line(4, 17, 14, 19, ramp[5])
        c.line(15, 19, 28, 15, ramp[4])
        c.line(14, 19, 15, 24, ramp[1])
        c.line(13, 19, 14, 23, ramp[5])
        c.hline(7, 22, 25, ramp[0])

    # Crisp dark fold crease along gunwale + sharp prow slant crease pointing RIGHT
    c.line(4, 18, 14, 19, ramp[5] if variant != "sardine" else SARDINE_SILVER[5])
    c.line(4, 17, 9, 18, INK_SOFT)
    c.line(21, 17, 28, 15, INK_SOFT)
    c.line(28, 16, 22, 24, ramp[1] if variant != "sardine" else SARDINE_RED[0])

    # Variant-specific charming signature prints!
    if variant == "newsprint":
        # Iconic tiny red ruled line sweeping along hull cuff + red headline dash on sail!
        c.line(6, 21, 14, 22, NEWSPRINT_RED[2])
        c.line(15, 22, 25, 19, NEWSPRINT_RED[1])
        c.line(11, 12, 13, 12, NEWSPRINT_RED[2])
        c.line(16, 13, 19, 13, NEWSPRINT_RED[1])
        # Tiny dotted newspaper print lines
        for xx in (10, 12):
            c.px(xx, 14, NEWSPRINT_INK)
        for xx in (10, 11, 13):
            c.px(xx, 16, NEWSPRINT_INK)
        for xx in (16, 17, 19):
            c.px(xx, 15, NEWSPRINT_INK)
        for xx in (7, 9, 11, 12):
            c.px(xx, 20, NEWSPRINT_INK)
        for xx in (17, 19, 21):
            c.px(xx, 19, NEWSPRINT_INK)
        for xx in (8, 10, 12, 16, 18, 20):
            c.px(xx, 23, NEWSPRINT_INK)

    elif variant == "sakura":
        # Tiny white Sakura Washi blossom dots (crisp cross flowers + warm gold heart)
        blooms = [(12, 13), (18, 15), (9, 21), (20, 20), (14, 23)]
        for bx, by in blooms:
            c.px(bx, by, hx("#ffe070"))
            c.px(bx - 1, by, hx("#ffffff"))
            c.px(bx + 1, by, hx("#ffffff"))
            c.px(bx, by - 1, hx("#ffffff"))
            c.px(bx, by + 1, hx("#fff0f6"))
        for fx, fy in ((14, 9), (10, 16), (6, 19), (25, 17), (17, 22)):
            c.px(fx, fy, hx("#ffffff"))
        c.hline(7, 22, 24, SAKURA_PAPER[0])

    elif variant == "golden":
        # Two crisp gleaming 4-point starlight sparkles near sail apex & sharp RIGHT prow!
        for sx, sy in ((9, 8), (24, 10)):
            c.px(sx, sy, hx("#ffffff"))
            c.px(sx - 1, sy, GOLD_FOIL[4])
            c.px(sx + 1, sy, GOLD_FOIL[4])
            c.px(sx, sy - 1, GOLD_FOIL[4])
            c.px(sx, sy + 1, GOLD_FOIL[4])
        c.px(28, 15, hx("#ffffff"))
        c.px(14, 6, hx("#ffffff"))

    elif variant == "sardine":
        # Super crisp vintage navy-printed tiny sardine fish on the silver sail pointing RIGHT!
        navy = hx("#16384f")
        c.hline(12, 17, 14, navy)
        c.hline(13, 16, 13, navy)
        c.hline(13, 16, 15, SARDINE_TEAL[1])
        c.px(16, 14, hx("#ffffff"))  # crisp eye dot pointing RIGHT!
        c.px(11, 13, navy)           # forked sardine tail top
        c.px(11, 15, navy)           # forked sardine tail bottom
        # Tiny vintage crimson dash below sail fish
        c.hline(12, 18, 16, SARDINE_RED[2])
        # Two adorable miniature silver sardines printed along front teal hull pointing RIGHT!
        for fx in (8, 18):
            c.hline(fx, fx + 3, 21, SARDINE_SILVER[5])
            c.px(fx + 1, 20, SARDINE_SILVER[4])
            c.px(fx + 2, 20, SARDINE_SILVER[4])
            c.px(fx + 3, 21, navy)
            c.px(fx - 1, 20, SARDINE_SILVER[4])
            c.px(fx - 1, 22, SARDINE_SILVER[4])

    c.outline_cardinal(INK)


# ==============================================================================
# REGATTA SHEET FRAMES (12 x 32x32)
# ==============================================================================

def draw_boat_newsprint() -> PixelCanvas:
    c = PixelCanvas(32, 32)
    _draw_origami_boat_base(c, NEWSPRINT_RAMP, "newsprint")
    return c


def draw_boat_sakura() -> PixelCanvas:
    c = PixelCanvas(32, 32)
    _draw_origami_boat_base(c, SAKURA_PAPER, "sakura")
    return c


def draw_boat_golden() -> PixelCanvas:
    c = PixelCanvas(32, 32)
    _draw_origami_boat_base(c, GOLD_FOIL, "golden")
    return c


def draw_boat_sardine() -> PixelCanvas:
    c = PixelCanvas(32, 32)
    _draw_origami_boat_base(c, SARDINE_SILVER, "sardine")
    return c


def draw_lotus_swirl() -> PixelCanvas:
    """Frame 4: Spinning turquoise & cream-foam river whirlpool spiral w/ 2 tiny pink petals."""
    c = PixelCanvas(32, 32)
    cx, cy = 15.8, 15.6
    rx, ry = 12.8, 11.4

    for y in range(2, 30):
        for x in range(2, 30):
            nx = (x - cx) / rx
            ny = (y - cy) / ry
            r = math.hypot(nx, ny)
            ang = math.atan2(ny, nx)
            # Symmetric 3-armed spiral scallop edge centered cleanly for wobble-free spinning!
            edge_r = 0.92 + 0.10 * math.sin(3.0 * ang - 2.4 * r)
            if r > edge_r:
                continue
            # Tight logarithmic-like spiral phase (3 swirling arms)
            phase = math.sin(3.0 * ang + r * 9.2)
            foam_crest = math.sin(3.0 * ang + r * 9.2 - 0.55)

            if r < 0.17:
                c.px(x, y, WATER_SWIRL[0])
            elif r < 0.28 and phase < 0.25:
                c.px(x, y, WATER_SWIRL[1])
            elif foam_crest > 0.62 and r > 0.24:
                # Crisp cream-white swirling foam ribbon!
                c.px(x, y, hx("#fff9eb") if foam_crest > 0.78 else hx("#d7f5f0"))
            else:
                # Smooth Bayer-dithered turquoise whirlpool depth gradient
                depth = clamp01(0.18 + r * 0.65 + phase * 0.26)
                c.px(x, y, bayer_ramp(x, y, depth, WATER_SWIRL))

    # Crisp dark spiral eye center pinprick + subtle inner highlight curl
    c.px(15, 16, INK_SOFT)
    c.px(16, 16, WATER_SWIRL[0])
    c.px(14, 15, WATER_SWIRL[4])
    c.px(17, 17, hx("#d7f5f0"))

    # Two distinct, adorable floating pink lotus petals riding opposite spiral arms!
    # Petal 1: upper-left crest angled softly right-up
    p1 = PixelCanvas(32, 32)
    p1_pts = [(7.0, 11.5), (10.0, 8.5), (13.2, 9.8), (11.2, 13.0), (8.0, 13.2)]
    p1.poly(p1_pts, LOTUS_PINK[3])
    p1.px(9, 10, LOTUS_PINK[5])
    p1.px(10, 10, LOTUS_PINK[4])
    p1.px(11, 11, LOTUS_PINK[2])
    p1.px(9, 12, LOTUS_PINK[1])
    p1.outline_cardinal(INK_SOFT)
    c.blit(p1)

    # Petal 2: lower-right crest angled left-down
    p2 = PixelCanvas(32, 32)
    p2_pts = [(19.0, 19.8), (22.5, 19.0), (24.5, 21.8), (21.2, 23.6), (18.4, 22.0)]
    p2.poly(p2_pts, LOTUS_PINK[3])
    p2.px(21, 20, LOTUS_PINK[5])
    p2.px(22, 21, LOTUS_PINK[4])
    p2.px(20, 22, LOTUS_PINK[1])
    p2.px(22, 22, LOTUS_PINK[2])
    p2.outline_cardinal(INK_SOFT)
    c.blit(p2)

    c.outline_cardinal(INK)
    return c


def draw_star_petal() -> PixelCanvas:
    """Frame 5: Radiant glowing golden 5-point star-blossom collectible."""
    c = PixelCanvas(32, 32)
    cx, cy = 15.5, 15.8

    # First draw subtle small glowing petal-rays nestled in the 5 valleys for floral flair
    for i in range(5):
        ang = -math.pi / 2 + (i + 0.5) * (2 * math.pi / 5)
        rx = cx + math.cos(ang) * 7.8
        ry = cy + math.sin(ang) * 7.8
        c.ellipse(rx, ry, 2.0, 2.0, STAR_GOLD[1])
        c.px(int(round(rx)), int(round(ry)), STAR_GOLD[3])

    # Plump, crisp 5-point star-blossom body
    for y in range(2, 30):
        for x in range(2, 30):
            dx = x - cx
            dy = y - cy
            r = math.hypot(dx, dy)
            ang = math.atan2(dy, dx) + math.pi / 2.0
            # Softened rounded-petal 5-point star polar curve
            wave = math.cos(5.0 * ang)
            # Blend plump lobe peak with crisp star indentation
            lobe = 0.5 + 0.5 * wave
            max_r = 5.6 + 6.9 * (lobe ** 1.15)
            if r <= max_r:
                nr = r / max_r
                # Top-left warm lighting bias
                light = (-dx * 0.45 - dy * 0.65) / 14.0
                val = clamp01(1.02 - nr * 0.72 + light * 0.25)
                col = bayer_ramp(x, y, val, STAR_GOLD)
                # Subtle warm peach-gold blossom crease along the 5 petal valleys
                if wave < -0.58 and 0.38 < nr < 0.90:
                    col = STAR_BLUSH if nr < 0.72 else STAR_GOLD[1]
                c.px(x, y, col)

    # Crisp central 5-petal golden-white radiant core + cross twinkle
    c.ellipse(cx, cy, 3.0, 3.0, STAR_GOLD[4])
    c.ellipse(cx - 0.3, cy - 0.3, 1.9, 1.9, STAR_GOLD[5])
    # Tiny petal vein creases radiating outward toward each point
    for i in range(5):
        ang = -math.pi / 2 + i * (2 * math.pi / 5)
        for step in (3.6, 5.2, 6.8):
            vx = int(round(cx + math.cos(ang) * step))
            vy = int(round(cy + math.sin(ang) * step))
            c.px(vx, vy, STAR_GOLD[5] if step < 6 else STAR_GOLD[4])
        # Subtle warm amber tip rim shadow on lower petals
        if i in (2, 3):
            tx = int(round(cx + math.cos(ang) * 10.8))
            ty = int(round(cy + math.sin(ang) * 10.8))
            c.px(tx, ty, STAR_GOLD[1])

    # Specular jewel dots on upper-left & top star-petals
    c.px(15, 6, STAR_GOLD[5])
    c.px(15, 7, STAR_GOLD[5])
    c.px(8, 12, STAR_GOLD[5])
    c.px(9, 12, STAR_GOLD[5])

    # Subtle golden cheek/jewel dot ring right around bright heart
    for i in range(5):
        ang = -math.pi / 2 + (i + 0.5) * (2 * math.pi / 5)
        c.px(int(round(cx + math.cos(ang) * 2.8)), int(round(cy + math.sin(ang) * 2.8)), STAR_BLUSH)

    c.outline_cardinal(INK)
    return c


def draw_rival_duck() -> PixelCanvas:
    """Frame 6: Adorable yellow racing duckling swimming RIGHT wearing a tiny red bandana!"""
    c = PixelCanvas(32, 32)

    # Buoyant water foam wake collar under belly (y=23..26)
    c.ellipse(14.5, 24.8, 10.5, 2.3, FOAM_RAMP[2])
    c.ellipse(15.0, 24.4, 9.6, 1.8, FOAM_RAMP[3])
    c.hline(8, 22, 24, FOAM_RAMP[4])
    c.px(4, 24, FOAM_RAMP[4])
    c.px(25, 23, FOAM_RAMP[4])

    # Fluttering red bandana tails streaming LEFT behind head (high-speed racing vibe!)
    tail_top = [(14, 9), (9, 6), (5, 7), (7, 9), (13, 11)]
    tail_bot = [(14, 10), (8, 10), (4, 12), (6, 14), (13, 12)]
    c.poly_fn(
        tail_bot,
        lambda x, y: BANDANA_RED[1] if y >= 12 else BANDANA_RED[2],
    )
    c.poly_fn(
        tail_top,
        lambda x, y: BANDANA_RED[3] if y <= 7 else BANDANA_RED[2],
    )
    c.line(6, 11, 11, 11, BANDANA_RED[0])
    # Tiny crisp white speed-dot on bandana tail
    c.px(7, 8, hx("#fff5eb"))
    c.px(6, 12, hx("#fff5eb"))

    # Cute upturned fluffy tail tuft on the LEFT
    tail_pts = [(5, 16), (9, 16), (10, 22), (6, 22), (4, 18)]
    c.poly_fn(tail_pts, lambda x, y: DUCK_YELLOW[4] if y < 18 else DUCK_YELLOW[2])

    # Plump floating duckling body (facing RIGHT)
    for y in range(15, 25):
        for x in range(5, 25):
            dx = (x - 14.5) / 8.8
            dy = (y - 20.0) / 4.8
            if dx * dx + dy * dy <= 1.0:
                t = clamp01(0.76 - dy * 0.35 - dx * 0.14)
                c.px(x, y, bayer_ramp(x, y, t, DUCK_YELLOW))

    # Cute tucked wing with layered feather ridge
    wing_pts = [(9, 18), (16, 18), (18, 21), (14, 23), (8, 22)]
    c.poly_fn(
        wing_pts,
        lambda x, y: bayer_ramp(x, y, clamp01(0.82 - (y - 18) * 0.14), DUCK_YELLOW[1:]),
    )
    c.line(8, 22, 14, 23, DUCK_YELLOW[0])
    c.line(15, 23, 18, 21, DUCK_YELLOW[0])
    c.line(10, 19, 15, 19, DUCK_YELLOW[5])
    # Tiny feather notch strokes
    c.px(10, 21, DUCK_YELLOW[1])
    c.px(13, 22, DUCK_YELLOW[1])

    # Bright orange flat-curved racing bill pointing RIGHT (x=24..29, y=12..16)
    bill_pts = [(23, 12), (28, 12), (29, 14), (27, 16), (23, 15)]
    c.poly_fn(
        bill_pts,
        lambda x, y: DUCK_BILL[3] if y == 12 else (DUCK_BILL[2] if y == 13 else (DUCK_BILL[1] if y == 14 else DUCK_BILL[0])),
    )
    c.hline(24, 27, 14, DUCK_BILL[0])  # happy bill smile crease
    c.px(25, 12, hx("#ffd89c"))        # glossy bill highlight

    # Big adorable round duckling head (cx=19.2, cy=11.5)
    for y in range(5, 18):
        for x in range(12, 26):
            dx = (x - 19.0) / 5.9
            dy = (y - 11.4) / 5.7
            if dx * dx + dy * dy <= 1.0:
                t = clamp01(0.84 - dy * 0.34 - dx * 0.16)
                c.px(x, y, bayer_ramp(x, y, t, DUCK_YELLOW))

    # Tiny tuft of downy head fuzz crowning top!
    c.px(17, 5, DUCK_YELLOW[4])
    c.px(18, 5, DUCK_YELLOW[5])
    c.px(19, 4, DUCK_YELLOW[4])

    # Bold red racing bandana wrapped snugly across forehead!
    for y in range(7, 11):
        for x in range(13, 25):
            dx = (x - 19.0) / 5.9
            dy = (y - 11.4) / 5.7
            if dx * dx + dy * dy <= 1.03:
                band_y = 8.4 + (x - 13) * 0.08
                if abs(y - band_y) <= 1.25:
                    if y < band_y - 0.3:
                        c.px(x, y, BANDANA_RED[3] if x < 21 else BANDANA_RED[2])
                    elif y > band_y + 0.55:
                        c.px(x, y, BANDANA_RED[0])
                    else:
                        c.px(x, y, BANDANA_RED[2] if x < 22 else BANDANA_RED[1])
    # Crisp bandana knot on back-left of head
    c.rect(12, 8, 2, 3, BANDANA_RED[1])
    c.px(13, 8, BANDANA_RED[3])
    # Tiny white racing stripe dash on front of bandana!
    c.hline(17, 21, 9, hx("#fff5eb"))
    # Subtle dark crease beneath bandana for determined eyebrow read!
    c.line(18, 10, 23, 10, INK_SOFT)

    # Expressive determined racing eye (clearly separated below bandana) + sparkle + rosy cheek!
    c.rect(20, 12, 2, 2, INK)
    c.px(20, 12, hx("#ffffff"))
    c.px(18, 14, hx("#ff8570"))
    c.px(19, 14, hx("#ff8570"))

    # Subtle foam droplets lapping over very bottom yellow rim
    c.hline(7, 21, 24, FOAM_RAMP[4])
    c.px(11, 23, FOAM_RAMP[3])
    c.px(19, 23, FOAM_RAMP[3])

    c.outline_cardinal(INK)
    return c


def draw_rival_frog() -> PixelCanvas:
    """Frame 7: Plucky emerald pond frog paddling a tiny lily-leaf raft RIGHT!"""
    c = PixelCanvas(32, 32)

    # Subtle trailing white wake foam underneath raft (y=25..27)
    c.hline(4, 24, 27, FOAM_RAMP[2])
    c.hline(6, 22, 27, FOAM_RAMP[3])
    c.px(3, 26, FOAM_RAMP[4])
    c.px(26, 25, FOAM_RAMP[4])
    c.px(27, 24, FOAM_RAMP[3])

    # Tiny buoyant curled-edge lily-leaf raft pointing RIGHT (deeper cool pine-teal green for instant frog pop!)
    raft_ramp = [hx("#123629"), hx("#1c523c"), hx("#2b734e"), hx("#41945f"), hx("#68ba78")]
    raft_pts = [(3, 21), (8, 19), (24, 19), (29, 20), (26, 25), (21, 26), (7, 26), (4, 24)]
    c.poly_fn(
        raft_pts,
        lambda x, y: bayer_ramp(
            x, y, clamp01(0.84 - (y - 19) * 0.13 - (x > 22) * 0.08), raft_ramp
        ),
    )
    # Dark shadowed underside thickness of raft
    c.hline(6, 25, 25, raft_ramp[0])
    c.hline(7, 23, 26, raft_ramp[0])
    # Curled bright top rim lip + upturned prow on right
    c.line(4, 21, 10, 19, raft_ramp[4])
    c.line(22, 19, 28, 20, raft_ramp[4])
    # Cute classic V-notch on rear left edge of lily raft
    c.line(5, 22, 8, 23, raft_ramp[0])
    # Leaf vein ribs across raft
    c.line(12, 23, 22, 23, raft_ramp[3])
    c.line(16, 23, 19, 21, raft_ramp[3])
    c.line(21, 23, 25, 22, raft_ramp[3])
    # Crisp dark separation shadow right under plucky bright frog
    c.ellipse(15.5, 21.8, 6.8, 2.3, INK_SOFT)

    # Plucky emerald pond frog sitting on raft facing RIGHT!
    # Crouched back left thigh
    c.ellipse(11.5, 19.5, 3.6, 2.8, FROG_GREEN[1])
    c.ellipse(11.0, 18.8, 2.8, 2.0, FROG_GREEN[3])
    c.px(10, 18, FROG_GREEN[4])
    c.hline(9, 13, 22, FROG_GREEN[0])  # webbed hind foot tucked on raft

    # Plump frog torso
    for y in range(12, 22):
        for x in range(10, 23):
            dx = (x - 16.0) / 5.8
            dy = (y - 17.2) / 4.6
            if dx * dx + dy * dy <= 1.0:
                if x >= 17 and y >= 15:
                    # Bright cream-chartreuse round belly facing forward-right
                    t = clamp01(0.85 - (y - 15) * 0.14)
                    c.px(x, y, bayer_ramp(x, y, t, FROG_BELLY))
                else:
                    t = clamp01(0.76 - dy * 0.28 - dx * 0.18)
                    c.px(x, y, bayer_ramp(x, y, t, FROG_GREEN))

    # Cute broad frog head angled RIGHT
    for y in range(8, 16):
        for x in range(12, 24):
            dx = (x - 18.0) / 5.4
            dy = (y - 12.2) / 3.5
            if dx * dx + dy * dy <= 1.0:
                t = clamp01(0.82 - dy * 0.32 - dx * 0.14)
                c.px(x, y, bayer_ramp(x, y, t, FROG_GREEN))

    # Big adorable bulging twin frog eyes crowning head!
    # Far (right-most) eye bump
    c.ellipse(20.5, 8.8, 2.3, 2.3, FROG_GREEN[2])
    c.rect(20, 8, 2, 2, hx("#fffbe8"))
    c.px(21, 8, INK)
    c.px(21, 9, INK)
    c.px(20, 8, hx("#ffffff"))
    # Near (left) eye bump
    c.ellipse(16.2, 8.6, 2.4, 2.4, FROG_GREEN[3])
    c.px(15, 7, FROG_GREEN[4])
    c.rect(16, 8, 2, 2, hx("#fffbe8"))
    c.px(17, 8, INK)
    c.px(17, 9, INK)
    c.px(16, 8, hx("#ffffff"))

    # Happy plucky wide grin + rosy cheek dot!
    c.line(18, 14, 22, 13, INK_SOFT)
    c.px(23, 12, INK_SOFT)
    c.px(16, 13, hx("#ff8e7a"))
    c.px(17, 13, hx("#ff8e7a"))
    # Cream chin highlight
    c.hline(19, 22, 15, FROG_BELLY[2])

    # Tiny darker spots on frog's emerald back
    c.px(12, 15, FROG_GREEN[1])
    c.px(13, 14, FROG_GREEN[1])
    c.px(13, 17, FROG_GREEN[1])

    # Miniature wooden/bamboo paddle held diagonally across body into water!
    # Shaft goes from upper-right paw (20, 17) down-left to splashy paddle blade (10, 25)
    c.line(21, 15, 11, 24, PADDLE_WOOD[0])
    c.line(21, 14, 11, 23, PADDLE_WOOD[2])
    c.line(20, 14, 14, 20, PADDLE_WOOD[3])
    # Paddle blade dipping into water on left side of raft
    blade_pts = [(11, 23), (13, 25), (9, 27), (7, 25)]
    c.poly(blade_pts, PADDLE_WOOD[1])
    c.line(8, 25, 11, 23, PADDLE_WOOD[3])
    c.px(10, 26, PADDLE_WOOD[0])
    # Cute bright white splash droplet kicked up by paddle!
    c.px(6, 25, FOAM_RAMP[4])
    c.px(7, 27, FOAM_RAMP[4])
    c.px(11, 27, FOAM_RAMP[4])

    # Frog's front webbed arm gripping the paddle shaft
    c.line(17, 17, 20, 16, FROG_GREEN[3])
    c.px(19, 16, FROG_GREEN[4])
    c.px(16, 19, FROG_GREEN[4])
    c.px(17, 18, FROG_GREEN[2])

    c.outline_cardinal(INK)
    return c


def draw_brook_rock() -> PixelCanvas:
    """Frame 8: Mossy smooth river stone emerging from water w/ crisp white foam collar."""
    c = PixelCanvas(32, 32)

    # Undulating crisp white & pale-turquoise river foam collar at water base (y=19..27)
    for y in range(18, 28):
        for x in range(2, 30):
            dx = (x - 16.0) / 13.0
            dy = (y - 22.8) / 4.1
            ang = math.atan2(dy, dx)
            wob = 0.90 + 0.11 * math.sin(ang * 5.0 + 0.7) + 0.06 * math.cos(ang * 3.0)
            r = math.hypot(dx, dy)
            if r <= wob:
                if r > wob - 0.18:
                    c.px(x, y, FOAM_RAMP[1] if y > 24 else FOAM_RAMP[2])
                elif r > wob - 0.36:
                    c.px(x, y, FOAM_RAMP[3])
                else:
                    c.px(x, y, FOAM_RAMP[4])

    # Main smooth rounded river boulder (cx=14.6, cy=16.5, rx=10.2, ry=8.5)
    for y in range(6, 25):
        for x in range(3, 26):
            dx = (x - 14.5) / 10.2
            dy = (y - 16.4) / 8.2
            # Natural flattened bottom & slightly organic top lobe
            if dy > 0:
                dy *= 1.15
            ang = math.atan2(dy, dx)
            rad = 0.96 + 0.06 * math.sin(ang * 3.0 - 0.5)
            d = math.hypot(dx, dy)
            if d <= rad and y <= 23:
                # Wet darkened waterline strip just above foam
                if y >= 21:
                    c.px(x, y, ROCK_WET if y >= 22 else ROCK_SLATE[1])
                else:
                    light = clamp01(0.72 - dx * 0.34 - dy * 0.42 - d * 0.14)
                    # Subtle stone surface mineral dither
                    grain = (ih(x, y, SEED + 81) - 0.5) * 0.08
                    c.px(x, y, bayer_ramp(x, y, clamp01(light + grain), ROCK_SLATE))

    # Subtle curved boulder crack & glossy river highlight pebble lines
    c.line(18, 14, 21, 18, ROCK_SLATE[0])
    c.line(18, 15, 20, 18, ROCK_SLATE[4])
    c.line(7, 16, 10, 17, ROCK_SLATE[4])

    # Secondary smaller smooth companion stone nestled right-front (cx=23.2, cy=19.8)
    for y in range(15, 24):
        for x in range(19, 28):
            dx = (x - 23.0) / 4.2
            dy = (y - 19.6) / 3.4
            if dx * dx + dy * dy <= 1.0:
                if y >= 22:
                    c.px(x, y, ROCK_WET)
                else:
                    light = clamp01(0.66 - dx * 0.32 - dy * 0.40)
                    c.px(x, y, bayer_ramp(x, y, light, ROCK_SLATE))
    # Subtle contact seam between main boulder and companion rock
    c.line(19, 19, 21, 22, INK_SOFT)

    # Velvety olive-emerald moss cap draping warmly over top-left crown (matching ref_04!)
    for y in range(6, 17):
        for x in range(5, 22):
            dx = (x - 13.0) / 7.8
            dy = (y - 10.6) / 4.6
            # Scalloped overhanging organic moss fringe along bottom edge
            drip = 0.25 * math.sin(x * 0.95) + 0.16 * math.cos(x * 1.7)
            if dx * dx + (dy - drip) ** 2 <= 1.0 and c.is_opaque(x, y):
                # Keep bottom moss rim dark & pillowy
                edge_d = math.hypot(dx, dy - drip)
                if edge_d > 0.86 and y > 11:
                    c.px(x, y, MOSS_RAMP[0])
                else:
                    mt = clamp01(0.84 - dy * 0.35 - dx * 0.22)
                    c.px(x, y, bayer_ramp(x, y, mt, MOSS_RAMP))
    # Tiny moss patch perched on companion stone
    c.ellipse(22.5, 17.5, 2.1, 1.1, MOSS_RAMP[2])
    c.px(22, 17, MOSS_RAMP[4])
    c.px(23, 17, MOSS_RAMP[3])
    # Tiny sunny moss-spore buds / woodland charm specks
    c.px(10, 9, hx("#e8f089"))
    c.px(15, 10, hx("#e8f089"))
    c.px(12, 12, MOSS_RAMP[4])

    # Crisp lapping white foam crest overlapping bottom of stones
    for x in range(4, 27):
        fy = 23 + (1 if (x in (8, 9, 14, 15, 16, 21, 22)) else 0)
        c.px(x, fy, FOAM_RAMP[4])
        if x % 3 == 0:
            c.px(x, fy - 1, FOAM_RAMP[3])
    # Extra foamy current splash on upstream left cheek
    c.px(4, 21, FOAM_RAMP[4])
    c.px(5, 22, FOAM_RAMP[4])
    c.px(6, 21, FOAM_RAMP[3])

    c.outline_cardinal(INK)
    return c


def draw_lily_cluster() -> PixelCanvas:
    """Frame 9: Broad notched emerald lily pad topped with a blooming pink lotus!"""
    c = PixelCanvas(32, 32)

    # Tiny cozy baby companion lily pad peeking behind upper-left for lush cluster feel
    for y in range(8, 17):
        for x in range(3, 12):
            dx = (x - 7.2) / 4.2
            dy = (y - 12.6) / 3.1
            ang = math.atan2(dy, dx)
            if dx * dx + dy * dy <= 1.0 and not (-2.6 < ang < -2.0):
                t = clamp01(0.75 - dy * 0.28 - dx * 0.20)
                c.px(x, y, bayer_ramp(x, y, t, LILY_RAMP[:5]))
    # Crisp interior edge between baby pad and main pad will be added naturally by main pad dark rim

    # Subtle water-kissing aqua ripple beneath broad pad
    c.ellipse(16.0, 24.4, 11.0, 2.2, FOAM_RAMP[1])
    c.hline(8, 22, 25, FOAM_RAMP[2])

    # Broad notched emerald main lily pad (top-3/4 oval)
    cx, cy = 15.8, 18.6
    rx, ry = 12.4, 7.6
    for y in range(10, 28):
        for x in range(2, 30):
            dx = (x - cx) / rx
            dy = (y - cy) / ry
            d = math.hypot(dx, dy)
            ang = math.atan2(dy, dx)
            # Crisp classic V-notch opening toward lower-right (clearly legible at 1x!)
            if -0.02 < ang < 0.72 and d > 0.16:
                continue
            if d <= 1.0:
                if d > 0.90 and dy > 0.15:
                    # Slight shaded curled rim thickness
                    c.px(x, y, LILY_RAMP[0])
                elif d > 0.88 and dy < -0.1:
                    # Sunlit curled upper-left rim lip
                    c.px(x, y, LILY_RAMP[4])
                else:
                    # Subtle radial leaf rib undulation
                    vein = 0.08 * math.cos(ang * 8.0)
                    t = clamp01(0.70 - dy * 0.26 - dx * 0.16 + vein)
                    c.px(x, y, bayer_ramp(x, y, t, LILY_RAMP[:5]))

    # Crisp dark edge on V-notch walls + delicate radial pale veins
    c.line(18, 19, 27, 18, LILY_RAMP[0])
    c.line(18, 19, 26, 22, LILY_RAMP[0])
    for ang_deg in (125, 165, 205, 255, 315, 72):
        rad = math.radians(ang_deg)
        x1 = int(round(cx + math.cos(rad) * (rx * 0.78)))
        y1 = int(round(cy + math.sin(rad) * (ry * 0.74)))
        c.line(int(round(cx)), int(round(cy)), x1, y1, LILY_RAMP[4])

    # Two glistening aqua dewdrop pearls on pad
    c.px(8, 20, FOAM_RAMP[4])
    c.px(9, 20, FOAM_RAMP[2])
    c.px(13, 23, FOAM_RAMP[4])

    # Dark nestled contact shadow beneath lotus blossom
    c.ellipse(15.5, 17.5, 6.2, 2.3, LILY_RAMP[0])

    # Blooming layered pink lotus blossom sitting proudly on pad!
    lotus = PixelCanvas(32, 32)
    # Back outer sepals/petals
    outer_petals = [
        [(15, 15), (7, 13), (9, 17), (14, 18)],       # far left
        [(16, 15), (24, 13), (22, 17), (17, 18)],     # far right
        [(15, 14), (10, 8), (13, 8), (15, 13)],       # upper-left
        [(16, 14), (21, 8), (18, 8), (16, 13)],       # upper-right
    ]
    for i, pts in enumerate(outer_petals):
        shade = LOTUS_PINK[2] if i in (0, 2) else LOTUS_PINK[1]
        lotus.poly(pts, shade)
        # Bright petal tip accents
        tip_x, tip_y = pts[1]
        lotus.px(tip_x, tip_y, LOTUS_PINK[4] if i in (0, 2) else LOTUS_PINK[3])

    # Middle wide cupped blush petals
    mid_left = [(15, 16), (9, 11), (11, 10), (15, 13)]
    mid_right = [(16, 16), (22, 11), (20, 10), (16, 13)]
    mid_front_l = [(15, 17), (9, 15), (12, 18), (15, 18)]
    mid_front_r = [(16, 17), (22, 15), (19, 18), (16, 18)]
    lotus.poly(mid_left, LOTUS_PINK[3])
    lotus.poly(mid_right, LOTUS_PINK[2])
    lotus.poly(mid_front_l, LOTUS_PINK[3])
    lotus.poly(mid_front_r, LOTUS_PINK[2])

    # Tall center upright lotus crown petal
    center_back = [(15.5, 5.5), (12.5, 11.5), (15.5, 15.5), (18.5, 11.5)]
    lotus.poly_fn(
        center_back,
        lambda x, y: LOTUS_PINK[5] if y <= 8 else (LOTUS_PINK[4] if x <= 15 else LOTUS_PINK[3]),
    )

    # Golden glowing lotus stamen heart tucked inside front cup!
    lotus.ellipse(15.5, 13.5, 2.2, 1.5, hx("#ffd84d"))
    lotus.px(15, 13, hx("#fffbe0"))
    lotus.px(16, 14, hx("#d98a1c"))
    lotus.px(14, 13, hx("#fff299"))

    # Front delicate cupped lower-center petals hugging the golden heart
    front_l = [(12, 14), (15, 15), (15, 18), (11, 17)]
    front_r = [(19, 14), (16, 15), (16, 18), (20, 17)]
    lotus.poly(front_l, LOTUS_PINK[4])
    lotus.poly(front_r, LOTUS_PINK[3])
    lotus.px(12, 14, LOTUS_PINK[5])
    lotus.px(19, 14, LOTUS_PINK[4])
    lotus.hline(13, 18, 18, LOTUS_PINK[0])
    # Subtle petal crease accents
    lotus.px(15, 16, LOTUS_PINK[1])
    lotus.px(16, 16, LOTUS_PINK[1])
    # Subtle crisp interior lotus crease ONLY where overlapping lily pad (keeps outer top outline 1px INK!)
    la = lotus.arr[:, :, 3] == 255
    lp = np.pad(la, 1, mode="constant", constant_values=False)
    ladj = lp[:-2, 1:-1] | lp[2:, 1:-1] | lp[1:-1, :-2] | lp[1:-1, 2:]
    ledge = ladj & (~la) & (c.arr[:, :, 3] == 255)
    c.arr[ledge] = INK_SOFT
    c.blit(lotus)

    c.outline_cardinal(INK)
    return c


def draw_ripple_boost() -> PixelCanvas:
    """Frame 10: Bright glowing cyan-white double chevron current speed-boost pad pointing RIGHT!"""
    c = PixelCanvas(32, 32)

    # Subtle swept current wake cushion connecting the chevrons into a lively brook pad (centered!)
    for y in range(6, 26):
        dy = abs(y - 15.5)
        x_back = int(round(4.5 + (9.5 - dy) * 0.25))
        x_front = int(round(28.5 - dy * 0.85))
        if dy <= 7.5 and x_back < x_front:
            if y in (11, 15, 16, 20):
                for x in range(x_back, x_front):
                    c.px(x, y, BOOST_CYAN[2] if y in (11, 20) else BOOST_CYAN[3])

    # Two bold, juicy, high-visibility >> chevron arrows pointing RIGHT!
    for apex_x, boost_bright in ((17.8, 0.02), (28.8, 0.10)):
        for y in range(5, 27):
            dy = abs(y - 15.5)
            if dy > 10.0:
                continue
            front_x = apex_x - dy * 0.92 - (dy * dy) * 0.015
            thick = 5.6 - dy * 0.06
            back_x = front_x - thick
            for x in range(2, 30):
                if back_x <= x <= front_x:
                    u = (x - back_x) / thick
                    ridge = 1.0 - abs(u - 0.62) * 2.0
                    center_glow = 1.0 - (dy / 10.5) * 0.28
                    if u < 0.18:
                        c.px(x, y, BOOST_CYAN[1])
                    elif u > 0.86:
                        c.px(x, y, BOOST_CYAN[3] if dy > 6 else BOOST_CYAN[4])
                    elif ridge > 0.62 and dy < 8.5:
                        c.px(x, y, BOOST_CYAN[5])
                    else:
                        t = clamp01(0.42 + ridge * 0.46 + center_glow * 0.22 + boost_bright)
                        c.px(x, y, bayer_ramp(x, y, t, BOOST_CYAN))

    c.px(16, 15, BOOST_CYAN[5])
    c.px(16, 16, BOOST_CYAN[5])
    c.px(27, 15, BOOST_CYAN[5])
    c.px(27, 16, BOOST_CYAN[5])
    c.hline(5, 8, 15, BOOST_CYAN[4])
    c.hline(5, 8, 16, BOOST_CYAN[3])

    c.outline_cardinal(INK)
    return c


def draw_finish_buoy() -> PixelCanvas:
    """Frame 11: Festive red-and-cream bamboo river marker flag buoy!"""
    c = PixelCanvas(32, 32)

    # Buoyant crisp white water foam collar encircling buoy base (y=23..28)
    c.ellipse(12.5, 25.4, 9.2, 2.7, FOAM_RAMP[1])
    c.ellipse(12.5, 25.0, 8.2, 2.2, FOAM_RAMP[3])
    c.hline(6, 19, 25, FOAM_RAMP[4])
    c.px(3, 25, FOAM_RAMP[3])
    c.px(21, 24, FOAM_RAMP[4])

    # Plump festive lacquered red-and-cream striped float buoy (cx=12.5, cy=21.8)
    for y in range(17, 26):
        for x in range(5, 21):
            dx = (x - 12.5) / 7.2
            dy = (y - 21.8) / 3.9
            if dx * dx + dy * dy <= 1.0 and y <= 24:
                # Curved vertical alternating festive stripes (red / cream / red / cream / red)
                stripe_val = dx + (dy * 0.08)
                is_red = (
                    stripe_val < -0.52
                    or (-0.16 <= stripe_val <= 0.18)
                    or stripe_val > 0.54
                )
                light = clamp01(0.84 - dy * 0.34 - dx * 0.24)
                ramp = BANDANA_RED if is_red else CREAM_STRIPE
                c.px(x, y, bayer_ramp(x, y, light, ramp))

    # Crisp golden braided rope collar hugging top crown of float
    c.ellipse(12.5, 18.8, 3.8, 1.3, GOLD_FOIL[2])
    c.hline(10, 14, 18, GOLD_FOIL[4])
    c.px(11, 19, GOLD_FOIL[1])
    c.px(13, 19, GOLD_FOIL[1])
    c.px(15, 19, GOLD_FOIL[1])

    # Lapping white foam droplets over waterline
    for fx in (6, 8, 9, 12, 13, 14, 17, 18):
        c.px(fx, 24, FOAM_RAMP[4])

    # Fluttering festive red-and-cream regatta flag flying RIGHT (x=13..28, y=6..15)!
    for x in range(13, 29):
        u = (x - 13) / 15.0  # 0 at pole, 1 at flying tip
        wave = math.sin(u * math.pi * 1.8 - 0.3) * 1.15
        top_y = 6.2 + u * 1.6 + wave
        bot_y = 14.8 - u * 1.8 + wave
        # Classic festive swallowtail V-notch cut in flying tip (x >= 25)
        for y in range(5, 17):
            if top_y <= y <= bot_y:
                mid_y = (top_y + bot_y) * 0.5
                if x >= 25 and abs(y - mid_y) < (x - 24) * 0.65:
                    continue
                # Wave lighting fold
                fold_l = 0.72 + math.cos(u * math.pi * 1.8 - 0.3) * 0.22 - (y - top_y) * 0.03
                # High-contrast crisp red-and-cream festive regatta finish pennant!
                if y - top_y < 0.85 or bot_y - y < 0.85:
                    c.px(x, y, BANDANA_RED[3] if y - top_y < 0.85 else BANDANA_RED[1])
                elif 17 <= x <= 24:
                    chk = ((x - 17) // 2 + int(y - top_y + 0.3) // 2) % 2 == 0
                    ramp = CREAM_STRIPE if chk else BANDANA_RED
                    c.px(x, y, bayer_ramp(x, y, clamp01(fold_l), ramp))
                else:
                    ramp = CREAM_STRIPE if x in (14, 15) else BANDANA_RED
                    c.px(x, y, bayer_ramp(x, y, clamp01(fold_l), ramp))

    # Segmented bamboo mast pole (x=11..13, y=5..18)
    for y in range(5, 19):
        if y in (8, 12, 16):
            # Crisp bamboo node ring!
            c.px(11, y, BAMBOO_RAMP[4])
            c.px(12, y, BAMBOO_RAMP[1])
            c.px(13, y, BAMBOO_RAMP[0])
        else:
            c.px(11, y, BAMBOO_RAMP[3])
            c.px(12, y, BAMBOO_RAMP[2])
            c.px(13, y, BAMBOO_RAMP[1])
    # Tiny cream binding cords tying flag to bamboo mast
    c.hline(11, 13, 6, CREAM_STRIPE[3])
    c.hline(11, 13, 14, CREAM_STRIPE[3])

    # Gleaming golden spherical bamboo finial ornament crowning mast (y=3..4)
    c.rect(11, 3, 3, 2, GOLD_FOIL[3])
    c.px(11, 3, GOLD_FOIL[5])
    c.px(12, 3, GOLD_FOIL[4])
    c.px(13, 4, GOLD_FOIL[1])

    c.outline_cardinal(INK)
    return c


# ==============================================================================
# BONSAI SHARED SCULPTURAL HELPERS (48x48, grounded strictly at y=44!)
# ==============================================================================

def _draw_tapered_branch(
    c: PixelCanvas,
    pts: Sequence[tuple[float, float, float]],
    bark: Sequence[RGBA],
    seed_off: int = 0,
    lenticels: bool = False,
) -> None:
    """
    Draw a gnarled tapered bonsai trunk/branch along control points [(x, y, radius), ...].
    Uses warm top-left cylinder shading + organic bark texture.
    """
    mask = np.zeros((c.h, c.w), dtype=bool)
    min_x = max(2, int(math.floor(min(p[0] - p[2] for p in pts) - 1)))
    max_x = min(c.w - 3, int(math.ceil(max(p[0] + p[2] for p in pts) + 1)))
    min_y = max(2, int(math.floor(min(p[1] - p[2] for p in pts) - 1)))
    max_y = min(c.h - 4, int(math.ceil(max(p[1] + p[2] for p in pts) + 1)))

    for y in range(min_y, max_y + 1):
        for x in range(min_x, max_x + 1):
            best_n = 999.0
            best_side = 0.0
            best_r = 1.0
            for i in range(len(pts) - 1):
                x0, y0, r0 = pts[i]
                x1, y1, r1 = pts[i + 1]
                d, t = dist_point_seg(x, y, x0, y0, x1, y1)
                rad = lerp(r0, r1, t)
                if rad <= 0.15:
                    continue
                nd = d / rad
                if nd < best_n:
                    best_n = nd
                    best_r = rad
                    # Tangent perpendicular pointing upper-left
                    tx, ty = x1 - x0, y1 - y0
                    tl = math.hypot(tx, ty) + 1e-6
                    nx, ny = -ty / tl, tx / tl
                    if nx * (-0.7) + ny * (-0.7) < 0:
                        nx, ny = -nx, -ny
                    qx, qy = lerp(x0, x1, t), lerp(y0, y1, t)
                    best_side = ((x - qx) * nx + (y - qy) * ny) / rad
            if best_n <= 1.0:
                mask[y, x] = True
                grain = (ih(x // 1, y // 2, SEED + seed_off) - 0.5) * 0.22
                lit = clamp01(0.50 + best_side * 0.44 + grain)
                col = bayer_ramp(x, y, lit, bark)
                if lenticels and best_r >= 1.9 and (y % 4 == 0) and ih(x, y, SEED + 909) > 0.65:
                    col = bark[-1]
                c.px(x, y, col)

    # Crisp dark interior bark outline where bordering transparent or lower layer
    padded = np.pad(mask, 1, mode="constant", constant_values=False)
    adj = (
        padded[:-2, 1:-1]
        | padded[2:, 1:-1]
        | padded[1:-1, :-2]
        | padded[1:-1, 2:]
    )
    edge = adj & (~mask)
    edge[0, :] = False
    edge[-1, :] = False
    edge[:, 0] = False
    edge[:, -1] = False
    # Interior dark crease ONLY where bordering existing opaque pixels (final pass adds crisp 1px outer INK!)
    for y, x in np.argwhere(edge):
        if c.arr[y, x, 3] == 255:
            c.arr[y, x] = INK_SOFT


def _draw_cloud_pad(
    c: PixelCanvas,
    lobes: Sequence[tuple[float, float, float, float]],
    ramp: Sequence[RGBA],
    style: str,
    seed_off: int,
    outline: RGBA = INK_SOFT,
) -> None:
    """
    Paint a lush, multi-lobed bonsai foliage cloud pad into a layer with style-specific
    silhouette texture:
      - 'sakura': plump pillowy blossom puffs + tiny white-pink 5-dot flowers
      - 'maple' : jagged feathered star-leaf serrated edges + vibrant amber-to-crimson gradient
      - 'pine'  : flat-bottomed sculptural tamamono needle pad + crisp spiky top tufts
      - 'plum'  : bursting airy golden Hoa Mai flower clusters + orange stamen centers
    """
    layer = PixelCanvas(c.w, c.h)
    xs = [l[0] for l in lobes]
    ys = [l[1] for l in lobes]
    rxs = [l[2] for l in lobes]
    rys = [l[3] for l in lobes]
    cx = sum(xs) / len(xs)
    cy = sum(ys) / len(ys)
    min_x = max(3, int(math.floor(min(x - rx for x, rx in zip(xs, rxs)) - 2)))
    max_x = min(c.w - 4, int(math.ceil(max(x + rx for x, rx in zip(xs, rxs)) + 2)))
    min_y = max(3, int(math.floor(min(y - ry for y, ry in zip(ys, rys)) - 2)))
    max_y = min(c.h - 5, int(math.ceil(max(y + ry for y, ry in zip(ys, rys)) + 2)))
    bot_flat_y = max(y + ry * 0.58 for y, ry in zip(ys, rys))

    for y in range(min_y, max_y + 1):
        for x in range(min_x, max_x + 1):
            best_d = 999.0
            best_lobe = lobes[0]
            for lb in lobes:
                lx, ly, rx, ry = lb
                dx = (x - lx) / rx
                dy = (y - ly) / ry
                ang = math.atan2(dy, dx)
                if style == "maple":
                    # Feathered jagged autumn maple leaf tips!
                    jag = 0.14 * math.sin(ang * 7.0 + lx) + 0.08 * math.cos(ang * 11.0 - ly)
                elif style == "pine":
                    # Crisp tiny upward needle fan serrations along top edge
                    jag = (0.14 * math.sin(x * 1.9 + seed_off)) if dy < 0.05 else 0.0
                elif style == "plum":
                    # Scalloped lively flower-cluster edge
                    jag = 0.12 * math.sin(ang * 6.0 + ly * 0.7)
                else:
                    # Soft puffy sakura cloud scallop
                    jag = 0.08 * math.sin(ang * 5.0 + lx * 0.6)
                d = math.hypot(dx, dy) - jag
                if d < best_d:
                    best_d = d
                    best_lobe = lb

            if style == "pine" and y > bot_flat_y + 0.5:
                continue
            if best_d <= 1.0:
                lx, ly, rx, ry = best_lobe
                ldx = (x - lx) / rx
                ldy = (y - ly) / ry
                gdx = (x - cx) / max(4.0, (max_x - min_x) * 0.5)
                gdy = (y - cy) / max(3.0, (max_y - min_y) * 0.5)
                noise = (ih(x, y, SEED + seed_off) - 0.5) * 0.18

                # Combine individual sub-lobe roundness + overall top-left canopy light!
                lit = 0.62 - (ldy * 0.28 + gdy * 0.30) - (ldx * 0.14 + gdx * 0.18) + noise

                if style == "pine":
                    # Crisp shadowed flat underside on manicured pine pads
                    if y >= bot_flat_y - 1.1:
                        lit -= 0.38
                    # Tiny diagonal needle-fan bristle texture
                    if ((x + y * 2) % 3 == 0) and ldy < 0.2:
                        lit += 0.10
                elif style == "maple":
                    # Push fiery amber-gold tips up-left and rich burgundy shadows down-right
                    lit += 0.06 if (gdx < 0 and gdy < 0.1) else -0.05
                    if best_d > 0.78 and gdy > 0.2:
                        lit -= 0.22
                elif style == "sakura":
                    if best_d > 0.82 and ldy > 0.25:
                        lit -= 0.22
                elif style == "plum":
                    lit += 0.08
                    if best_d > 0.80 and ldy > 0.25:
                        lit -= 0.24

                layer.px(x, y, bayer_ramp(x, y, clamp01(lit), ramp))

    # Crisp interior detail clusters per botanical species!
    hi0 = ramp[-1]
    hi1 = ramp[-2] if len(ramp) >= 2 else ramp[-1]
    if style == "sakura":
        for lx, ly, rx, ry in lobes:
            bx = int(round(lx - rx * 0.25))
            by = int(round(ly - ry * 0.28))
            if layer.is_opaque(bx, by):
                layer.px(bx, by, hi0)
                layer.px_if_filled(bx - 1, by, hi1)
                layer.px_if_filled(bx + 1, by, hi1)
                layer.px_if_filled(bx, by - 1, hi1)
            # Tiny deep rose blossom eye accents
            ex = int(round(lx + rx * 0.22))
            ey = int(round(ly + ry * 0.12))
            layer.px_if_filled(ex, ey, ramp[1])

    elif style == "maple":
        # Tiny bright sunlit gold maple leaf star specks on upper-left crest
        for lx, ly, rx, ry in lobes:
            bx = int(round(lx - rx * 0.28))
            by = int(round(ly - ry * 0.25))
            layer.px_if_filled(bx, by, hi0)
            layer.px_if_filled(bx - 1, by, hi1)
            layer.px_if_filled(bx, by - 1, hi1)
            # Rich shadow notch between leaf tiers
            sx = int(round(lx + rx * 0.15))
            sy = int(round(ly + ry * 0.35))
            layer.px_if_filled(sx, sy, ramp[0])

    elif style == "pine":
        # Crisp upward-fanning 2px jade needle highlights along crowns
        for lx, ly, rx, ry in lobes:
            tx = int(round(lx - rx * 0.15))
            ty = int(round(ly - ry * 0.40))
            layer.px_if_filled(tx, ty, hi0)
            layer.px_if_filled(tx - 1, ty + 1, hi1)
            layer.px_if_filled(tx + 1, ty + 1, hi1)

    elif style == "plum":
        # Distinct tiny 5-petal golden Hoa Mai blossoms with warm orange stamen hearts!
        for i, (lx, ly, rx, ry) in enumerate(lobes):
            fx = int(round(lx + (i % 2 - 0.5) * 1.4))
            fy = int(round(ly - ry * 0.15))
            if layer.is_opaque(fx, fy):
                layer.px(fx, fy, hx("#c95a14"))  # warm terracotta-orange Hoa Mai stamen!
                layer.px_if_filled(fx - 1, fy, hi0)
                layer.px_if_filled(fx + 1, fy, hi1)
                layer.px_if_filled(fx, fy - 1, hi0)
                layer.px_if_filled(fx, fy + 1, hi1)

    # Paint interior depth crease ONLY over existing canvas pixels so outer silhouette stays a crisp 1px INK line!
    alpha = layer.arr[:, :, 3] == 255
    padded = np.pad(alpha, 1, mode="constant", constant_values=False)
    adj = (
        padded[:-2, 1:-1]
        | padded[2:, 1:-1]
        | padded[1:-1, :-2]
        | padded[1:-1, 2:]
    )
    edge = adj & (~alpha)
    c_opaque = c.arr[:, :, 3] == 255
    interior_edge = edge & c_opaque
    c.arr[interior_edge] = outline
    c.blit(layer)


def _draw_soil_and_moss(
    c: PixelCanvas,
    x0: int,
    x1: int,
    rim_y: int,
    moss_mounds: Sequence[tuple[float, float, float, float]],
    fallen_petals: Sequence[tuple[int, int, RGBA]] = (),
    seed_off: int = 0,
) -> None:
    """Fill dark textured soil bed inside ceramic rim, sculpted velvet moss mounds, and fallen petals."""
    for y in range(rim_y - 2, rim_y + 1):
        for x in range(x0, x1 + 1):
            t = clamp01(0.45 + (ih(x, y, SEED + seed_off) - 0.5) * 0.65 - (y == rim_y) * 0.2)
            c.px(x, y, bayer_ramp(x, y, t, SOIL_RAMP))

    for mx, my, rx, ry in moss_mounds:
        for y in range(int(my - ry - 1), int(my + ry + 1)):
            for x in range(int(mx - rx - 1), int(mx + rx + 1)):
                if x < x0 or x > x1 or y > rim_y:
                    continue
                dx = (x - mx) / rx
                dy = (y - my) / ry
                if dx * dx + dy * dy <= 1.0:
                    mt = clamp01(0.80 - dy * 0.36 - dx * 0.18)
                    c.px(x, y, bayer_ramp(x, y, mt, MOSS_RAMP))

    for px, py, pcol in fallen_petals:
        c.px(px, py, pcol)


# ==============================================================================
# BONSAI SHEET FRAMES (4 x 48x48, bottom #1c1420 ground row strictly at y=44!)
# ==============================================================================

def draw_bonsai_sakura() -> PixelCanvas:
    """
    Col 0: bonsai_sakura -- Twisted dark-bark bonsai in cobalt glazed ceramic tray
    w/ lush pink cherry-blossom clouds! Bottom #1c1420 ground row at y=44.
    """
    c = PixelCanvas(48, 48)

    # --- 1. Back lower sakura cloud (depth behind trunk) ---
    _draw_cloud_pad(
        c,
        [(23, 21, 5.2, 3.4), (27, 22, 4.0, 2.8)],
        SAKURA_CLOUD[:5],
        style="sakura",
        seed_off=101,
        outline=INK_SOFT,
    )

    # --- 2. Soil bed & moss mounds inside cobalt tray rim (y=34) ---
    _draw_soil_and_moss(
        c,
        x0=12,
        x1=35,
        rim_y=35,
        moss_mounds=[
            (16.5, 34.4, 4.6, 2.0),
            (29.0, 34.2, 5.2, 2.2),
            (22.5, 34.8, 3.8, 1.5),
        ],
        fallen_petals=[
            (14, 34, SAKURA_CLOUD[5]),
            (15, 34, SAKURA_CLOUD[4]),
            (31, 33, SAKURA_CLOUD[5]),
            (32, 34, SAKURA_CLOUD[3]),
        ],
        seed_off=102,
    )

    # --- 3. Twisted Moyogi (S-curve) dark cherry-bark trunk & exposed nebari roots ---
    # Exposed surface roots gripping moss
    _draw_tapered_branch(c, [(21.5, 32.5, 2.2), (17.5, 34.5, 1.3), (15.5, 35.0, 0.8)], BARK_CHERRY, 103)
    _draw_tapered_branch(c, [(24.0, 32.5, 2.2), (27.8, 34.5, 1.3), (29.8, 35.0, 0.8)], BARK_CHERRY, 104)
    # Main sinuous S-curve trunk
    _draw_tapered_branch(
        c,
        [
            (23.0, 34.2, 3.5),
            (20.5, 30.0, 3.0),
            (16.2, 26.0, 2.6),
            (18.5, 21.5, 2.2),
            (24.5, 18.0, 1.9),
            (23.0, 13.0, 1.4),
        ],
        BARK_CHERRY,
        seed_off=105,
        lenticels=True,
    )
    # Left sweeping secondary bough
    _draw_tapered_branch(
        c,
        [(16.8, 25.0, 1.8), (12.0, 22.8, 1.3), (8.8, 21.0, 0.9)],
        BARK_CHERRY,
        seed_off=106,
    )
    # Right graceful bough
    _draw_tapered_branch(
        c,
        [(23.5, 19.0, 1.6), (29.8, 19.2, 1.2), (34.8, 18.2, 0.9)],
        BARK_CHERRY,
        seed_off=107,
    )
    # Tiny upward crown fork
    _draw_tapered_branch(
        c,
        [(21.5, 15.8, 1.2), (18.2, 12.2, 0.9)],
        BARK_CHERRY,
        seed_off=108,
    )

    # --- 4. Cobalt glazed ceramic rectangular bonsai tray (grounded strictly at y=44!) ---
    # Corner bracket feet body at y=42..43 -> cardinal INK outline puts bottom ground line at y=44!
    for fx0, fx1 in ((12, 16), (31, 35)):
        for y in (42, 43):
            for x in range(fx0, fx1 + 1):
                c.px(x, y, POT_COBALT[2] if x < fx0 + 2 else POT_COBALT[0])
        c.px(fx0, 42, POT_COBALT[3])

    # Tapered glazed tray belly (y=36..41)
    for y in range(36, 42):
        inset = int((y - 36) * 0.45)
        x0 = 10 + inset
        x1 = 37 - inset
        for x in range(x0, x1 + 1):
            u = (x - x0) / max(1, x1 - x0)
            v = (y - 36) / 5.0
            # Glossy cobalt ceramic vertical highlight stripe near left-third!
            if 0.14 <= u <= 0.24 and y <= 40:
                c.px(x, y, POT_COBALT[5] if y <= 38 else POT_COBALT[4])
            elif y == 41:
                c.px(x, y, POT_COBALT[0])
            else:
                t = clamp01(0.80 - u * 0.50 - v * 0.28)
                c.px(x, y, bayer_ramp(x, y, t, POT_COBALT[:5]))

    # Subtle recessed framed panel + tiny pale celadon-blue wave accent on center front
    c.hline(16, 31, 37, POT_COBALT[1])
    c.hline(16, 31, 40, POT_COBALT[0])
    c.px(21, 39, POT_COBALT[4])
    c.px(22, 38, POT_COBALT[5])
    c.px(23, 39, POT_COBALT[4])
    c.px(24, 38, POT_COBALT[5])
    c.px(25, 39, POT_COBALT[4])
    c.px(26, 38, POT_COBALT[4])

    # Crisp rolled overhanging ceramic rim lip (y=34..36)
    c.hline(9, 38, 34, POT_COBALT[4])
    c.hline(10, 21, 34, POT_COBALT[5])
    c.hline(9, 38, 35, POT_COBALT[3])
    c.hline(28, 38, 35, POT_COBALT[2])
    c.hline(10, 37, 36, POT_COBALT[0])  # crisp under-lip shadow
    # Re-expose dark soil edge slightly peaking inside rim top at y=34 where trunk meets
    c.hline(12, 35, 34, SOIL_RAMP[1])
    for mx, col in ((14, MOSS_RAMP[3]), (15, MOSS_RAMP[4]), (16, MOSS_RAMP[3]), (17, MOSS_RAMP[2]),
                    (28, MOSS_RAMP[3]), (29, MOSS_RAMP[4]), (30, MOSS_RAMP[3]), (31, SAKURA_CLOUD[5]),
                    (32, MOSS_RAMP[2]), (18, BARK_CHERRY[2]), (21, BARK_CHERRY[3]), (22, BARK_CHERRY[2]),
                    (23, BARK_CHERRY[2]), (24, BARK_CHERRY[1]), (25, BARK_CHERRY[1]), (26, BARK_CHERRY[2])):
        c.px(mx, 34, col)

    # --- 5. Lush billowing pink cherry-blossom cloud pads ---
    # Left lower pad
    _draw_cloud_pad(
        c,
        [(7.5, 20.5, 4.4, 3.2), (11.5, 19.0, 4.8, 3.5), (14.5, 21.2, 3.6, 2.7)],
        SAKURA_CLOUD,
        style="sakura",
        seed_off=110,
    )
    # Right graceful pad
    _draw_cloud_pad(
        c,
        [(31.5, 17.5, 4.6, 3.3), (36.2, 16.5, 4.9, 3.6), (39.5, 18.8, 3.8, 2.8), (34.5, 20.2, 4.0, 2.6)],
        SAKURA_CLOUD,
        style="sakura",
        seed_off=111,
    )
    # Hero grand upper-center cherry-blossom crown!
    _draw_cloud_pad(
        c,
        [
            (15.5, 11.2, 5.2, 3.8),
            (21.5, 8.8, 6.2, 4.6),
            (28.0, 10.2, 5.4, 4.0),
            (19.0, 13.5, 4.8, 3.2),
            (26.0, 13.4, 4.6, 3.1),
        ],
        SAKURA_CLOUD,
        style="sakura",
        seed_off=112,
    )

    # Two cute tiny drifting blossoms nestled right against canopy silhouette (connected smoothly)
    c.outline_cardinal(INK)
    # Ground shadow/rim bar clean check: ensure feet bottom at y=44 is flat crisp INK
    return c


def draw_bonsai_maple() -> PixelCanvas:
    """
    Col 1: bonsai_maple -- Sweeping windswept bonsai in dark slate pot
    w/ vibrant crimson-amber autumn maple leaf clouds! Bottom #1c1420 ground row at y=44.
    """
    c = PixelCanvas(48, 48)

    # --- 1. Soil bed & autumn olive-moss cushions ---
    _draw_soil_and_moss(
        c,
        x0=10,
        x1=37,
        rim_y=36,
        moss_mounds=[
            (14.5, 35.4, 4.5, 1.9),
            (25.5, 35.3, 5.5, 2.0),
            (33.5, 35.6, 3.4, 1.5),
        ],
        fallen_petals=[
            (24, 34, MAPLE_CLOUD[4]),
            (25, 35, MAPLE_CLOUD[2]),
            (31, 35, MAPLE_CLOUD[3]),
            (32, 34, MAPLE_CLOUD[5]),
            (12, 35, MAPLE_CLOUD[2]),
        ],
        seed_off=201,
    )

    # --- 2. Dramatic Fukinagashi (windswept!) trunk rooted LEFT, sweeping boldly RIGHT ---
    # Strong anchoring surface roots gripping left side against the autumn wind!
    _draw_tapered_branch(c, [(15.2, 33.8, 2.1), (11.5, 35.6, 1.2), (10.0, 36.0, 0.7)], BARK_MAPLE, 202)
    _draw_tapered_branch(c, [(17.0, 34.0, 2.0), (20.8, 35.8, 1.1)], BARK_MAPLE, 203)
    # Main sweeping trunk curving gracefully left -> right
    _draw_tapered_branch(
        c,
        [
            (15.6, 35.2, 3.2),
            (14.6, 30.8, 2.7),
            (17.5, 26.2, 2.4),
            (23.2, 22.0, 2.0),
            (28.0, 17.4, 1.6),
            (32.5, 13.0, 1.1),
        ],
        BARK_MAPLE,
        seed_off=204,
    )
    # Lower wind-trained cascading right branch
    _draw_tapered_branch(
        c,
        [(18.5, 25.8, 1.6), (26.5, 25.0, 1.2), (35.5, 24.4, 0.85)],
        BARK_MAPLE,
        seed_off=205,
    )
    # Upper-left trailing branch bent hard RIGHT by wind
    _draw_tapered_branch(
        c,
        [(17.0, 24.5, 1.5), (14.5, 19.8, 1.2), (18.5, 15.8, 1.0), (24.0, 13.8, 0.8)],
        BARK_MAPLE,
        seed_off=206,
    )
    # Mid sweeping upper-right bough
    _draw_tapered_branch(
        c,
        [(25.5, 19.6, 1.3), (32.8, 18.6, 1.0), (39.0, 17.5, 0.75)],
        BARK_MAPLE,
        seed_off=207,
    )

    # --- 3. Wide low beveled dark slate zen stone pot (grounded strictly at y=44!) ---
    # Sleek carved low corner slate feet (y=42..43 -> INK outline bottom at y=44)
    for fx0, fx1 in ((10, 15), (32, 37)):
        for y in (42, 43):
            for x in range(fx0, fx1 + 1):
                c.px(x, y, POT_SLATE[2] if x < fx0 + 2 else POT_SLATE[0])
        c.px(fx0, 42, POT_SLATE[3])
    # Subtle center support nub recessed shadow
    c.hline(16, 31, 42, INK_SOFT)

    # Low wide angular hexagonal slate tray body (y=37..41)
    for y in range(37, 42):
        inset = int((y - 37) * 0.65)
        x0 = 8 + inset
        x1 = 39 - inset
        for x in range(x0, x1 + 1):
            u = (x - x0) / max(1, x1 - x0)
            v = (y - 37) / 4.0
            # Crisp matte faceted bevel planes (left bevel, broad front face, right shaded bevel)
            if u < 0.16:
                lit = 0.76 - v * 0.20
            elif u > 0.84:
                lit = 0.24 - v * 0.12
            else:
                lit = 0.56 - u * 0.22 - v * 0.24
            grain = (ih(x, y, SEED + 208) - 0.5) * 0.10
            c.px(x, y, bayer_ramp(x, y, clamp01(lit + grain), POT_SLATE))

    # Crisp beveled facet ridge vertical ticks & slate rim
    c.vline(13, 37, 41, POT_SLATE[4])
    c.vline(34, 37, 41, POT_SLATE[0])
    c.hline(7, 40, 35, POT_SLATE[4])
    c.hline(8, 20, 35, POT_SLATE[5])
    c.hline(7, 40, 36, POT_SLATE[2])
    c.hline(8, 39, 37, POT_SLATE[0])
    # Re-expose moss/trunk peeking inside rim at y=35
    c.hline(10, 37, 35, SOIL_RAMP[1])
    for x in range(11, 18):
        c.px(x, 35, BARK_MAPLE[2] if x in (14, 15, 16) else MOSS_RAMP[2])
    for x in (23, 24, 25, 26, 27, 32, 33):
        c.px(x, 35, MOSS_RAMP[3])
    c.px(25, 35, MAPLE_CLOUD[4])
    c.px(31, 35, MAPLE_CLOUD[3])

    # --- 4. Windswept vibrant crimson-amber autumn maple leaf clouds (angled rightward!) ---
    # Back shadowed depth layer
    _draw_cloud_pad(
        c,
        [(23.0, 17.5, 4.5, 2.7), (28.5, 16.5, 4.5, 2.8)],
        MAPLE_CLOUD[:5],
        style="maple",
        seed_off=210,
    )
    # Lower far-right windswept trailing tier
    _draw_cloud_pad(
        c,
        [(30.5, 24.4, 4.4, 2.5), (35.5, 24.0, 4.8, 2.7), (40.2, 24.4, 3.6, 2.2)],
        MAPLE_CLOUD,
        style="maple",
        seed_off=211,
    )
    # Mid-left trailing plume pushed rightward
    _draw_cloud_pad(
        c,
        [(9.5, 18.8, 4.2, 2.8), (14.5, 17.6, 4.8, 3.1), (19.5, 17.2, 4.0, 2.6)],
        MAPLE_CLOUD,
        style="maple",
        seed_off=212,
    )
    # Mid-right sweeping crimson-scarlet tier
    _draw_cloud_pad(
        c,
        [(31.5, 17.4, 4.6, 2.9), (36.8, 16.6, 4.7, 3.0), (40.4, 16.8, 2.7, 2.0)],
        MAPLE_CLOUD,
        style="maple",
        seed_off=213,
    )
    # Hero sunlit golden-amber-crimson swept apex crown!
    _draw_cloud_pad(
        c,
        [
            (17.5, 11.2, 4.8, 3.2),
            (23.5, 9.6, 5.8, 3.8),
            (30.2, 9.4, 5.6, 3.6),
            (36.0, 10.2, 4.5, 2.9),
            (40.2, 10.8, 3.0, 2.1),
        ],
        MAPLE_CLOUD,
        style="maple",
        seed_off=214,
    )

    c.outline_cardinal(INK)
    return c


def draw_bonsai_pine() -> PixelCanvas:
    """
    Col 2: bonsai_pine -- Classic zen sculptural jade pine bonsai in terracotta oval pot
    w/ deep-emerald manicured needle pads! Bottom #1c1420 ground row at y=44.
    """
    c = PixelCanvas(48, 48)

    # --- 1. Soil bed, jade moss mounds & miniature zen grey scholar-stone ---
    _draw_soil_and_moss(
        c,
        x0=12,
        x1=35,
        rim_y=34,
        moss_mounds=[
            (16.0, 33.4, 4.4, 2.1),
            (26.5, 33.4, 4.8, 2.0),
            (32.5, 33.7, 3.0, 1.5),
        ],
        seed_off=301,
    )
    # Cute miniature zen rock resting on right side of moss
    c.ellipse(31.8, 32.6, 2.2, 1.5, ROCK_SLATE[2])
    c.px(31, 32, ROCK_SLATE[4])
    c.px(32, 32, ROCK_SLATE[3])
    c.px(33, 33, ROCK_SLATE[0])

    # --- 2. Ancient thick gnarled scaly pine trunk + dramatic exposed nebari roots ---
    _draw_tapered_branch(c, [(20.2, 31.4, 2.4), (15.5, 33.6, 1.5), (13.6, 34.4, 0.9)], BARK_PINE, 302)
    _draw_tapered_branch(c, [(23.8, 31.6, 2.3), (27.8, 33.7, 1.4), (29.4, 34.4, 0.8)], BARK_PINE, 303)
    _draw_tapered_branch(c, [(22.0, 32.0, 2.2), (22.4, 34.4, 1.3)], BARK_PINE, 304)
    # Classic sculptural double-twist trunk
    _draw_tapered_branch(
        c,
        [
            (22.0, 33.5, 4.0),
            (25.2, 28.8, 3.5),
            (27.0, 24.4, 3.0),
            (22.2, 20.4, 2.6),
            (17.5, 16.5, 2.1),
            (21.5, 12.2, 1.6),
            (23.5, 9.8, 1.2),
        ],
        BARK_PINE,
        seed_off=305,
    )
    # Lower-right sculptural pad arm
    _draw_tapered_branch(
        c,
        [(26.5, 24.8, 1.9), (32.5, 23.6, 1.4), (37.2, 23.2, 0.95)],
        BARK_PINE,
        seed_off=306,
    )
    # Lower-left classic cantilevered horizontal pad arm
    _draw_tapered_branch(
        c,
        [(20.8, 20.5, 1.8), (13.8, 21.0, 1.3), (8.8, 20.6, 0.9)],
        BARK_PINE,
        seed_off=307,
    )
    # Upper-right balancing arm
    _draw_tapered_branch(
        c,
        [(21.5, 14.5, 1.4), (28.5, 14.8, 1.0), (33.5, 14.4, 0.8)],
        BARK_PINE,
        seed_off=308,
    )
    # Tiny crisp pale bleached driftwood 'jin' stub peeking right for authentic ancient bonsai soul!
    c.line(27, 27, 30, 26, hx("#d9ceb8"))
    c.px(30, 26, hx("#f2ead8"))

    # --- 3. Classic warm unglazed terracotta oval bonsai pot (grounded strictly at y=44!) ---
    # Two stubby arched terracotta oval feet (y=42..43 -> INK outline row strictly at y=44!)
    for fx0, fx1 in ((14, 18), (29, 33)):
        for y in (42, 43):
            for x in range(fx0, fx1 + 1):
                c.px(x, y, POT_TERRA[2] if x < fx0 + 2 else POT_TERRA[0])
        c.px(fx0, 42, POT_TERRA[3])

    # Rounded oval belly terracotta pot body (y=35..41)
    for y in range(35, 42):
        # Smooth oval taper
        v = (y - 35) / 6.0
        half_w = 14.2 - (v ** 1.65) * 3.4
        cx_p = 23.5
        for x in range(int(cx_p - half_w), int(cx_p + half_w) + 1):
            u = (x - cx_p) / half_w  # -1..1
            # Curved cylindrical matte clay lighting from top-left
            lit = clamp01(0.68 - u * 0.38 - v * 0.28 + (1.0 - u * u) * 0.14)
            grain = (ih(x, y, SEED + 309) - 0.5) * 0.12
            if y == 41:
                c.px(x, y, POT_TERRA[0])
            elif y == 38:
                # Subtle classic carved horizontal twin band rib on terracotta pot
                c.px(x, y, bayer_ramp(x, y, clamp01(lit - 0.18), POT_TERRA))
            elif y == 37:
                c.px(x, y, bayer_ramp(x, y, clamp01(lit + 0.12), POT_TERRA))
            else:
                c.px(x, y, bayer_ramp(x, y, clamp01(lit + grain), POT_TERRA))

    # Rolled rounded terracotta top rim lip (y=33..35)
    c.hline(9, 38, 33, POT_TERRA[4])
    c.hline(10, 21, 33, POT_TERRA[5])
    c.hline(9, 38, 34, POT_TERRA[3])
    c.hline(29, 38, 34, POT_TERRA[1])
    c.hline(10, 37, 35, POT_TERRA[0])
    # Re-expose moss & broad flared trunk base sitting in pot at y=33
    c.hline(12, 35, 33, SOIL_RAMP[1])
    for x in range(13, 20):
        c.px(x, 33, MOSS_RAMP[3] if x < 17 else BARK_PINE[2])
    for x in range(20, 26):
        c.px(x, 33, BARK_PINE[3] if x < 23 else BARK_PINE[1])
    for x in range(26, 34):
        c.px(x, 33, MOSS_RAMP[3] if x < 31 else ROCK_SLATE[1])

    # --- 4. Sculptural flat-bottomed jade-emerald pine needle pads (tamamono!) ---
    # Mid-right lower cantilevered pad
    _draw_cloud_pad(
        c,
        [(31.0, 22.8, 4.8, 2.7), (36.5, 22.2, 5.4, 3.0), (41.0, 22.8, 3.5, 2.3)],
        PINE_CLOUD,
        style="pine",
        seed_off=310,
    )
    # Mid-left broad classic pad
    _draw_cloud_pad(
        c,
        [(6.8, 20.0, 3.8, 2.5), (11.5, 19.2, 5.4, 3.2), (16.8, 19.8, 4.6, 2.6)],
        PINE_CLOUD,
        style="pine",
        seed_off=311,
    )
    # Upper-right balanced tier pad
    _draw_cloud_pad(
        c,
        [(28.0, 14.0, 4.4, 2.6), (33.5, 13.4, 5.0, 2.8), (38.0, 14.0, 3.2, 2.2)],
        PINE_CLOUD,
        style="pine",
        seed_off=312,
    )
    # Upper-left stepping pad
    _draw_cloud_pad(
        c,
        [(11.5, 13.8, 4.2, 2.5), (16.2, 13.0, 4.8, 2.8)],
        PINE_CLOUD,
        style="pine",
        seed_off=313,
    )
    # Regal sculpted zen apex pine crown!
    _draw_cloud_pad(
        c,
        [
            (17.2, 9.2, 4.8, 3.0),
            (23.5, 7.6, 6.2, 3.9),
            (29.8, 9.0, 4.8, 3.0),
        ],
        PINE_CLOUD,
        style="pine",
        seed_off=314,
    )

    # Two adorable miniature pine-cone accents tucked right under needle pad undersides!
    for cx_c, cy_c in ((11, 22), (36, 24)):
        c.rect(cx_c, cy_c, 2, 2, BARK_PINE[2])
        c.px(cx_c, cy_c, BARK_PINE[4])

    c.outline_cardinal(INK)
    return c


def draw_bonsai_plum() -> PixelCanvas:
    """
    Col 3: bonsai_plum -- Festive golden Hoa Mai plum-blossom bonsai in ornate
    red-and-gold ceramic pot bursting w/ bright yellow blooms! Bottom #1c1420 ground row at y=44.
    """
    c = PixelCanvas(48, 48)

    # --- 1. Soil bed, vibrant lucky moss & fallen golden Hoa Mai petals ---
    _draw_soil_and_moss(
        c,
        x0=13,
        x1=34,
        rim_y=33,
        moss_mounds=[
            (16.8, 32.4, 4.0, 1.8),
            (29.0, 32.3, 4.6, 1.9),
            (23.2, 32.8, 3.6, 1.4),
        ],
        fallen_petals=[
            (15, 32, PLUM_CLOUD[5]),
            (16, 31, PLUM_CLOUD[4]),
            (30, 32, PLUM_CLOUD[5]),
            (31, 31, PLUM_CLOUD[4]),
            (32, 32, PLUM_CLOUD[3]),
        ],
        seed_off=401,
    )

    # --- 2. Back golden blossom cluster for lush depth ---
    _draw_cloud_pad(
        c,
        [(23.5, 19.5, 4.6, 3.0), (28.5, 19.0, 4.0, 2.7)],
        PLUM_CLOUD[:5],
        style="plum",
        seed_off=402,
    )

    # --- 3. Classic knotted angular zig-zag Hoa Mai plum-wood trunk & shoots ---
    _draw_tapered_branch(c, [(21.5, 30.8, 2.1), (17.5, 32.6, 1.2)], BARK_PLUM, 403)
    _draw_tapered_branch(c, [(24.5, 30.8, 2.1), (28.5, 32.6, 1.2)], BARK_PLUM, 404)
    _draw_tapered_branch(
        c,
        [
            (23.0, 32.4, 3.3),
            (20.0, 28.0, 2.8),
            (26.5, 23.6, 2.4),
            (21.2, 18.6, 2.0),
            (24.8, 13.5, 1.5),
            (22.5, 9.2, 1.0),
        ],
        BARK_PLUM,
        seed_off=405,
    )
    # Angular left festive blossoming branch
    _draw_tapered_branch(
        c,
        [(20.8, 26.2, 1.7), (14.2, 23.5, 1.3), (8.6, 19.6, 0.85)],
        BARK_PLUM,
        seed_off=406,
    )
    # Angular right upward-reaching branch
    _draw_tapered_branch(
        c,
        [(26.2, 23.2, 1.6), (33.5, 21.0, 1.2), (38.8, 17.5, 0.85)],
        BARK_PLUM,
        seed_off=407,
    )
    # Dainty budding upper-right twig shoot!
    c.line(25, 12, 34, 8, BARK_PLUM[1])
    c.line(18, 14, 10, 10, BARK_PLUM[1])

    # Tiny festive crimson-and-gold lucky silk tassel hanging from lower-left branch crook!
    c.vline(15, 25, 26, GOLD_FOIL[4])        # gold cord
    c.rect(14, 27, 3, 2, POT_LACQUER[3])     # lucky red knot / mini envelope charm
    c.px(15, 27, GOLD_FOIL[5])               # gold dot emblem
    c.px(14, 29, POT_LACQUER[2])             # dangling silk tassel fringes
    c.px(15, 30, POT_LACQUER[3])
    c.px(16, 29, POT_LACQUER[1])

    # --- 4. Ornate imperial lacquer red-and-gold ceramic pot (grounded strictly at y=44!) ---
    # Sculpted curved gold-trimmed red ceramic corner feet (y=42..43 -> INK row at y=44!)
    for fx0, fx1 in ((13, 17), (30, 34)):
        for y in (42, 43):
            for x in range(fx0, fx1 + 1):
                c.px(x, y, POT_LACQUER[2] if x < fx0 + 2 else POT_LACQUER[0])
        c.px(fx0, 42, GOLD_FOIL[4])
        c.px(fx1, 42, GOLD_FOIL[2])

    # Ornate tapered imperial red lacquer pot body (y=34..41)
    for y in range(34, 42):
        v = (y - 34) / 7.0
        half_w = 13.0 - v * 2.4
        cx_p = 23.5
        for x in range(int(cx_p - half_w), int(cx_p + half_w) + 1):
            u = (x - cx_p) / half_w
            if -0.74 <= u <= -0.56 and 35 <= y <= 40:
                # Glossy imperial porcelain highlight sheen!
                c.px(x, y, POT_LACQUER[5] if y <= 37 else POT_LACQUER[4])
            elif y == 41:
                c.px(x, y, GOLD_FOIL[2] if u < 0.3 else GOLD_FOIL[1])  # lower gold trim base!
            elif y == 35:
                c.px(x, y, POT_LACQUER[0])  # crisp collar shadow
            else:
                lit = clamp01(0.76 - u * 0.42 - v * 0.24)
                c.px(x, y, bayer_ramp(x, y, lit, POT_LACQUER[:5]))

    # Ornate golden diamond-medallion luck motif centered on front of red lacquer pot!
    c.line(23, 36, 20, 38, GOLD_FOIL[4])
    c.line(24, 36, 27, 38, GOLD_FOIL[3])
    c.line(20, 38, 23, 40, GOLD_FOIL[3])
    c.line(27, 38, 24, 40, GOLD_FOIL[2])
    c.rect(22, 37, 4, 3, POT_LACQUER[1])
    c.rect(23, 38, 2, 1, GOLD_FOIL[5])
    # Delicate gold side fret corner ticks
    c.hline(14, 16, 37, GOLD_FOIL[4])
    c.hline(14, 15, 39, GOLD_FOIL[3])
    c.hline(31, 33, 37, GOLD_FOIL[3])
    c.hline(32, 33, 39, GOLD_FOIL[2])

    # Stepped rolled gold-rimmed top collar lip (y=32..34)
    c.hline(10, 37, 32, GOLD_FOIL[4])
    c.hline(11, 22, 32, GOLD_FOIL[5])
    c.hline(10, 37, 33, POT_LACQUER[3])
    c.hline(29, 37, 33, POT_LACQUER[1])
    c.hline(11, 36, 34, GOLD_FOIL[3])
    c.hline(12, 20, 34, GOLD_FOIL[5])
    # Re-expose dark soil & lucky moss peeking over top lip y=32
    c.hline(13, 34, 32, SOIL_RAMP[1])
    for x in (14, 15, 16, 17, 18, 27, 28, 29, 30, 31, 32):
        c.px(x, 32, MOSS_RAMP[3])
    c.px(15, 32, PLUM_CLOUD[5])
    c.px(30, 32, PLUM_CLOUD[5])
    for x in (21, 22, 23, 24, 25):
        c.px(x, 32, BARK_PLUM[2] if x < 24 else BARK_PLUM[1])

    # --- 5. Bursting sprays of radiant golden Hoa Mai yellow blossoms! ---
    # Left vibrant floral spray
    _draw_cloud_pad(
        c,
        [(7.5, 19.2, 4.2, 3.1), (11.8, 18.2, 4.6, 3.3), (14.8, 21.0, 3.5, 2.6)],
        PLUM_CLOUD,
        style="plum",
        seed_off=410,
    )
    # Right lush floral spray
    _draw_cloud_pad(
        c,
        [(32.5, 19.6, 4.4, 3.0), (37.2, 17.6, 4.8, 3.4), (40.5, 19.8, 3.4, 2.5)],
        PLUM_CLOUD,
        style="plum",
        seed_off=411,
    )
    # Upper-left satellite cluster along angular twig
    _draw_cloud_pad(
        c,
        [(10.2, 11.2, 3.8, 2.8), (14.2, 12.2, 3.6, 2.6)],
        PLUM_CLOUD,
        style="plum",
        seed_off=412,
    )
    # Upper-right festive satellite cluster along shooting twig
    _draw_cloud_pad(
        c,
        [(33.8, 10.0, 3.9, 2.8), (37.6, 11.2, 3.2, 2.3)],
        PLUM_CLOUD,
        style="plum",
        seed_off=413,
    )
    # Hero sunlit central Hoa Mai crown!
    _draw_cloud_pad(
        c,
        [
            (18.0, 10.6, 4.8, 3.4),
            (23.5, 8.2, 5.8, 4.2),
            (29.0, 10.4, 4.8, 3.4),
            (21.5, 13.6, 4.4, 2.9),
            (26.8, 13.4, 4.0, 2.7),
        ],
        PLUM_CLOUD,
        style="plum",
        seed_off=414,
    )

    # Tender young spring lime-green sprout leaves peeking cheerfully around yellow blooms!
    sprouts = [
        (5, 17), (16, 17), (19, 6), (29, 7), (41, 16), (31, 22), (8, 9), (38, 9),
    ]
    for sx, sy in sprouts:
        c.px(sx, sy, hx("#69ad42"))
        c.px(sx + (1 if sx < 24 else -1), sy, hx("#a3e062"))

    # Tiny warm marigold flower buds dotting outer twig tips
    for bx, by in ((6, 22), (35, 6), (13, 7), (42, 20)):
        c.px(bx, by, PLUM_CLOUD[4])
        c.px(bx, by + 1, PLUM_CLOUD[2])

    c.outline_cardinal(INK)
    return c


# ==============================================================================
# SHEET ASSEMBLY
# ==============================================================================

REGATTA_SPECS: list[tuple[str, Callable[[], PixelCanvas]]] = [
    ("0:boat_newsprint", draw_boat_newsprint),
    ("1:boat_sakura", draw_boat_sakura),
    ("2:boat_golden", draw_boat_golden),
    ("3:boat_sardine", draw_boat_sardine),
    ("4:lotus_swirl", draw_lotus_swirl),
    ("5:star_petal", draw_star_petal),
    ("6:rival_duck", draw_rival_duck),
    ("7:rival_frog", draw_rival_frog),
    ("8:brook_rock", draw_brook_rock),
    ("9:lily_cluster", draw_lily_cluster),
    ("10:ripple_boost", draw_ripple_boost),
    ("11:finish_buoy", draw_finish_buoy),
]

BONSAI_SPECS: list[tuple[str, Callable[[], PixelCanvas]]] = [
    ("0:bonsai_sakura", draw_bonsai_sakura),
    ("1:bonsai_maple", draw_bonsai_maple),
    ("2:bonsai_pine", draw_bonsai_pine),
    ("3:bonsai_plum", draw_bonsai_plum),
]


def build_regatta_sheet() -> PixelCanvas:
    sheet = PixelCanvas(192, 64)
    for idx, (_name, fn) in enumerate(REGATTA_SPECS):
        col = idx % 6
        row = idx // 6
        cell = fn()
        assert (cell.w, cell.h) == (32, 32)
        sheet.blit(cell, col * 32, row * 32)
    sheet.scrub_transparent_rgb()
    return sheet


def build_bonsai_sheet() -> PixelCanvas:
    sheet = PixelCanvas(192, 48)
    for col, (_name, fn) in enumerate(BONSAI_SPECS):
        cell = fn()
        assert (cell.w, cell.h) == (48, 48)
        sheet.blit(cell, col * 48, 0)
    sheet.scrub_transparent_rgb()
    return sheet


# ==============================================================================
# STRICT VERIFICATION SUITE
# ==============================================================================

def verify_sheet(
    path: Path,
    expected_w: int,
    expected_h: int,
    cols: int,
    rows: int,
    names: Sequence[str],
    expected_ground_y: int | None = None,
) -> dict[str, object]:
    img = Image.open(path)
    assert img.mode == "RGBA", f"{path.name}: expected RGBA, got {img.mode}"
    assert img.size == (expected_w, expected_h), (
        f"{path.name}: expected {(expected_w, expected_h)}, got {img.size}"
    )
    arr = np.array(img, dtype=np.uint8)
    alpha = arr[:, :, 3]
    uniq_alpha = set(int(v) for v in np.unique(alpha))
    assert uniq_alpha == {0, 255}, f"{path.name}: non-binary alpha values: {sorted(uniq_alpha)}"

    # Zero RGB under alpha == 0
    trans_rgb = arr[alpha == 0, :3]
    assert np.all(trans_rgb == 0), (
        f"{path.name}: found {int(np.count_nonzero(trans_rgb))} non-zero RGB channels under alpha=0"
    )

    cw = expected_w // cols
    ch = expected_h // rows
    ink_arr = np.array(INK, dtype=np.uint8)
    cell_stats = []

    for idx in range(cols * rows):
        col = idx % cols
        row = idx // cols
        cell = arr[row * ch : (row + 1) * ch, col * cw : (col + 1) * cw]
        ca = cell[:, :, 3] == 255
        opaque_cnt = int(ca.sum())
        label = names[idx]
        assert opaque_cnt >= 60, f"{path.name} [{label}]: suspiciously sparse ({opaque_cnt} px)"

        # Zero opaque pixels on borders 0 or max
        assert not ca[0, :].any(), f"{path.name} [{label}]: opaque pixels on top border y=0"
        assert not ca[ch - 1, :].any(), f"{path.name} [{label}]: opaque pixels on bottom border y={ch-1}"
        assert not ca[:, 0].any(), f"{path.name} [{label}]: opaque pixels on left border x=0"
        assert not ca[:, cw - 1].any(), f"{path.name} [{label}]: opaque pixels on right border x={cw-1}"

        # Strict 1px cardinal #1c1420 outline on 100% of exterior boundary pixels
        padded = np.pad(ca, 1, mode="constant", constant_values=False)
        touches_trans = (
            (~padded[:-2, 1:-1])
            | (~padded[2:, 1:-1])
            | (~padded[1:-1, :-2])
            | (~padded[1:-1, 2:])
        )
        boundary = ca & touches_trans
        boundary_px = cell[boundary]
        bad_outline = np.any(boundary_px != ink_arr, axis=1)
        assert not bad_outline.any(), (
            f"{path.name} [{label}]: {int(bad_outline.sum())} exterior boundary pixels are not #1c1420"
        )

        ys, xs = np.nonzero(ca)
        min_x, max_x = int(xs.min()), int(xs.max())
        min_y, max_y = int(ys.min()), int(ys.max())

        if expected_ground_y is not None:
            assert max_y == expected_ground_y, (
                f"{path.name} [{label}]: expected ground max_y={expected_ground_y}, got {max_y}"
            )
            gy_px = cell[expected_ground_y, ca[expected_ground_y, :]]
            assert np.all(gy_px == ink_arr), (
                f"{path.name} [{label}]: non-#1c1420 pixels on ground row y={expected_ground_y}"
            )

        cell_stats.append(
            f"{label}: bbox=({min_x},{min_y})-({max_x},{max_y}) opaque={opaque_cnt}"
        )

    uniq_colors = len(np.unique(arr[alpha == 255].reshape(-1, 4), axis=0))
    digest = hashlib.sha256(arr.tobytes()).hexdigest()[:12]
    return {
        "file": path.name,
        "size": f"{expected_w}x{expected_h}",
        "colors": uniq_colors,
        "sha256": digest,
        "cells": cell_stats,
    }


# ==============================================================================
# CRISP 3x5 / 5x7 BUILT-IN BITMAP FONT & 3x LABELED PREVIEW SHEET
# ==============================================================================

FONT_3X5: dict[str, tuple[str, ...]] = {
    "A": ("010", "101", "111", "101", "101"),
    "B": ("110", "101", "110", "101", "110"),
    "C": ("011", "100", "100", "100", "011"),
    "D": ("110", "101", "101", "101", "110"),
    "E": ("111", "100", "110", "100", "111"),
    "F": ("111", "100", "110", "100", "100"),
    "G": ("011", "100", "101", "101", "011"),
    "H": ("101", "101", "111", "101", "101"),
    "I": ("111", "010", "010", "010", "111"),
    "J": ("001", "001", "001", "101", "010"),
    "K": ("101", "101", "110", "101", "101"),
    "L": ("100", "100", "100", "100", "111"),
    "M": ("101", "111", "111", "101", "101"),
    "N": ("110", "101", "101", "101", "101"),
    "O": ("010", "101", "101", "101", "010"),
    "P": ("110", "101", "110", "100", "100"),
    "Q": ("010", "101", "101", "111", "001"),
    "R": ("110", "101", "110", "101", "101"),
    "S": ("011", "100", "010", "001", "110"),
    "T": ("111", "010", "010", "010", "010"),
    "U": ("101", "101", "101", "101", "111"),
    "V": ("101", "101", "101", "101", "010"),
    "W": ("101", "101", "111", "111", "101"),
    "X": ("101", "101", "010", "101", "101"),
    "Y": ("101", "101", "010", "010", "010"),
    "Z": ("111", "001", "010", "100", "111"),
    "0": ("111", "101", "101", "101", "111"),
    "1": ("010", "110", "010", "010", "111"),
    "2": ("111", "001", "111", "100", "111"),
    "3": ("111", "001", "111", "001", "111"),
    "4": ("101", "101", "111", "001", "001"),
    "5": ("111", "100", "111", "001", "111"),
    "6": ("111", "100", "111", "101", "111"),
    "7": ("111", "001", "001", "010", "010"),
    "8": ("111", "101", "111", "101", "111"),
    "9": ("111", "101", "111", "001", "111"),
    ":": ("000", "010", "000", "010", "000"),
    "_": ("000", "000", "000", "000", "111"),
    "-": ("000", "000", "111", "000", "000"),
    ".": ("000", "000", "000", "000", "010"),
    "/": ("001", "001", "010", "100", "100"),
    "(": ("010", "100", "100", "100", "010"),
    ")": ("010", "001", "001", "001", "010"),
    "=": ("000", "111", "000", "111", "000"),
    "+": ("000", "010", "111", "010", "000"),
    "@": ("111", "101", "111", "100", "111"),
    "#": ("101", "111", "101", "111", "101"),
    "|": ("010", "010", "010", "010", "010"),
    ",": ("000", "000", "000", "010", "100"),
    " ": ("000", "000", "000", "000", "000"),
}


def draw_text(
    arr: np.ndarray, x: int, y: int, text: str, color: RGBA, scale: int = 1
) -> None:
    h, w, _ = arr.shape
    cx = x
    for ch in text.upper():
        glyph = FONT_3X5.get(ch, FONT_3X5[" "])
        for gy, row_s in enumerate(glyph):
            for gx, bit in enumerate(row_s):
                if bit == "1":
                    px0 = cx + gx * scale
                    py0 = y + gy * scale
                    px1 = min(w, px0 + scale)
                    py1 = min(h, py0 + scale)
                    if px0 >= 0 and py0 >= 0 and px0 < px1 and py0 < py1:
                        arr[py0:py1, px0:px1] = color
        cx += 4 * scale


def fill_checker(
    arr: np.ndarray, x: int, y: int, w: int, h: int, tile: int = 6
) -> None:
    c0 = np.array(hx("#221e2b"), dtype=np.uint8)
    c1 = np.array(hx("#2d2838"), dtype=np.uint8)
    yy, xx = np.indices((h, w))
    mask = ((xx // tile) + (yy // tile)) % 2 == 0
    patch = np.where(mask[:, :, None], c0, c1)
    arr[y : y + h, x : x + w] = patch


def blit_scaled_nn(
    dst: np.ndarray, src_arr: np.ndarray, ox: int, oy: int, scale: int = 3
) -> None:
    up = np.repeat(np.repeat(src_arr, scale, axis=0), scale, axis=1)
    sh, sw, _ = up.shape
    dh, dw, _ = dst.shape
    sx0 = max(0, -ox)
    sy0 = max(0, -oy)
    dx0 = max(0, ox)
    dy0 = max(0, oy)
    bw = min(sw - sx0, dw - dx0)
    bh = min(sh - sy0, dh - dy0)
    if bw <= 0 or bh <= 0:
        return
    p = up[sy0 : sy0 + bh, sx0 : sx0 + bw]
    m = p[:, :, 3] == 255
    view = dst[dy0 : dy0 + bh, dx0 : dx0 + bw]
    view[m] = p[m]


def build_preview(regatta: PixelCanvas, bonsai: PixelCanvas) -> Image.Image:
    """
    Crisp 3x nearest-neighbor labeled preview sheet on dark checkerboard
    + live river water swatch & warm cedar wood veranda shelf swatch!
    """
    scale = 3
    pw = 676
    ph = 834
    canvas = np.zeros((ph, pw, 4), dtype=np.uint8)
    canvas[:, :] = hx("#17131f")

    # Header bar
    canvas[0:38, :] = hx("#231c2e")
    canvas[38:40, :] = hx("#524163")
    draw_text(
        canvas, 16, 10,
        "SPRINT 22 / GOAL-21 : PAPER BOAT REGATTA + ZEN BONSAI TRIM (3X)",
        hx("#ffe8a3"), scale=2,
    )
    draw_text(
        canvas, 16, 26,
        "BINARY ALPHA (0/255)  |  #1C1420 1PX OUTLINE  |  ZERO BORDER TOUCH  |  BONSAI GROUND Y=44",
        hx("#b8adc7"), scale=1,
    )

    # --- Section 1: regatta_sheet.png 3x labeled grid on dark checkerboard ---
    y_sec1 = 52
    draw_text(canvas, 16, y_sec1, "1. REGATTA_SHEET.PNG  (192X64 : 6X2 OF 32X32 @ 3X)", hx("#8be4eb"), scale=2)
    cell_box = 32 * scale  # 96px
    gap_x = 12
    gap_y = 22
    start_x = 18
    grid_y = y_sec1 + 18

    for idx, (label, _) in enumerate(REGATTA_SPECS):
        col = idx % 6
        row = idx // 6
        bx = start_x + col * (cell_box + gap_x)
        by = grid_y + row * (cell_box + gap_y)
        # Subtle frame border
        canvas[by - 1 : by + cell_box + 1, bx - 1 : bx + cell_box + 1] = hx("#4c3f5c")
        fill_checker(canvas, bx, by, cell_box, cell_box, tile=6)
        sub = regatta.arr[row * 32 : (row + 1) * 32, col * 32 : (col + 1) * 32]
        blit_scaled_nn(canvas, sub, bx, by, scale=scale)
        # Label text centered beneath box
        txt_w = len(label) * 4
        tx = bx + (cell_box - txt_w) // 2
        draw_text(canvas, max(bx, tx), by + cell_box + 5, label, hx("#f2e9dc"), scale=1)

    # --- Section 2: Regatta In-Context Brook Water Swatch (3x) ---
    y_sec2 = grid_y + 2 * (cell_box + gap_y) + 8
    draw_text(canvas, 16, y_sec2, "2. IN-CONTEXT TEAL BROOK WATER SWATCH (3X)", hx("#8be4eb"), scale=2)
    wx, wy = 18, y_sec2 + 16
    ww_lo, wh_lo = 213, 44  # x3 = 639 x 132
    water_lo = np.zeros((wh_lo, ww_lo, 4), dtype=np.uint8)
    for yy in range(wh_lo):
        for xx in range(ww_lo):
            if yy < 3:
                # Top mossy riverbank rim hint
                water_lo[yy, xx] = MOSS_RAMP[1 if yy == 0 else (2 if yy == 1 else 0)]
            elif yy == 3:
                water_lo[yy, xx] = hx("#1c4a5c")
            else:
                rip = math.sin(xx * 0.22 + yy * 0.65) + 0.5 * math.cos(xx * 0.11 - yy * 0.4)
                if rip > 1.26 and (yy % 4 in (1, 2)):
                    water_lo[yy, xx] = hx("#52b3bf")
                else:
                    wt = clamp01(0.28 + (yy / wh_lo) * 0.24 + rip * 0.12)
                    water_lo[yy, xx] = bayer_ramp(xx, yy, wt, [hx("#215f73"), hx("#2b7a8c"), hx("#3693a3"), hx("#45a8b5")])
    water_up = np.repeat(np.repeat(water_lo, scale, axis=0), scale, axis=1)
    canvas[wy - 1 : wy + water_up.shape[0] + 1, wx - 1 : wx + water_up.shape[1] + 1] = hx("#5a4d6b")
    canvas[wy : wy + water_up.shape[0], wx : wx + water_up.shape[1]] = water_up

    # Place key regatta sprites harmoniously across brook water!
    placements = [
        (9, 4, 8),     # lily_cluster
        (10, 36, 9),   # ripple_boost
        (0, 68, 7),    # boat_newsprint
        (1, 97, 4),    # boat_sakura
        (2, 127, 9),   # boat_golden
        (3, 155, 5),   # boat_sardine
        (11, 182, 5),  # finish_buoy
    ]
    for fidx, lx, ly in placements:
        r0, c0 = fidx // 6, fidx % 6
        sub = regatta.arr[r0 * 32 : (r0 + 1) * 32, c0 * 32 : (c0 + 1) * 32]
        blit_scaled_nn(canvas, sub, wx + lx * scale, wy + ly * scale, scale=scale)

    # Compact row indicator for 1x native sheets tucked on the right? Better put in bottom right!
    # --- Section 3: bonsai_sheet.png 3x labeled grid on dark checkerboard ---
    y_sec3 = wy + water_up.shape[0] + 16
    draw_text(canvas, 16, y_sec3, "3. BONSAI_SHEET.PNG  (192X48 : 4X1 OF 48X48 @ 3X, GROUND Y=44)", hx("#ffd28a"), scale=2)
    b_box = 48 * scale  # 144px
    b_gap = 20
    b_sx = 20
    b_gy = y_sec3 + 18

    for col, (label, _) in enumerate(BONSAI_SPECS):
        bx = b_sx + col * (b_box + b_gap)
        by = b_gy
        canvas[by - 1 : by + b_box + 1, bx - 1 : bx + b_box + 1] = hx("#4c3f5c")
        fill_checker(canvas, bx, by, b_box, b_box, tile=6)
        # Subtle dashed coral ground-line indicator exactly at row y=44 (bottom pixel of 3x cell row 44)
        gy_line = by + 44 * scale + 2
        for dx in range(0, b_box, 6):
            canvas[gy_line, bx + dx : min(bx + b_box, bx + dx + 3)] = hx("#ff857a")
        sub = bonsai.arr[:, col * 48 : (col + 1) * 48]
        blit_scaled_nn(canvas, sub, bx, by, scale=scale)
        txt_w = len(label) * 4
        draw_text(canvas, bx + (b_box - txt_w) // 2, by + b_box + 5, label, hx("#f2e9dc"), scale=1)

    # --- Section 4: Bonsai In-Context Shoji + Cozy Cedar Veranda Shelf Swatch (3x) ---
    y_sec4 = b_gy + b_box + 22
    draw_text(canvas, 16, y_sec4, "4. IN-CONTEXT SHOJI + CEDAR WOOD SHELF SWATCH (2X)  +  NATIVE 1X SHEETS", hx("#ffd28a"), scale=2)
    sx, sy = 18, y_sec4 + 16
    sh_scale = 2
    sw_lo, sh_lo = 216, 60  # 432 x 120
    shelf_lo = np.zeros((sh_lo, sw_lo, 4), dtype=np.uint8)
    for yy in range(sh_lo):
        for xx in range(sw_lo):
            if yy < 46:
                # Warm sunlit cream shoji screen + soft cedar lattice muntins
                if (xx % 24 == 0) or (yy % 15 == 0):
                    shelf_lo[yy, xx] = hx("#c9b08e")
                else:
                    t = clamp01(0.3 + (yy / 46.0) * 0.4)
                    shelf_lo[yy, xx] = bayer_ramp(xx, yy, t, [hx("#f7eedb"), hx("#efe2c6"), hx("#e3d2b1")])
            elif yy == 46:
                shelf_lo[yy, xx] = hx("#523221")
            elif yy < 54:
                # Warm cedar wood tabletop plank top
                g = (ih(xx // 5, yy, SEED + 777) - 0.5) * 0.25
                shelf_lo[yy, xx] = bayer_ramp(xx, yy, clamp01(0.62 - (yy - 47) * 0.06 + g),
                                              [hx("#6e432b"), hx("#8c5838"), hx("#ab7049"), hx("#c4885c")])
            elif yy == 54:
                shelf_lo[yy, xx] = hx("#3b2116")
            else:
                # Front apron shadow of wooden shelf
                shelf_lo[yy, xx] = hx("#593422") if yy < 58 else hx("#3d2217")
    shelf_up = np.repeat(np.repeat(shelf_lo, sh_scale, axis=0), sh_scale, axis=1)
    canvas[sy - 1 : sy + shelf_up.shape[0] + 1, sx - 1 : sx + shelf_up.shape[1] + 1] = hx("#5a4d6b")
    canvas[sy : sy + shelf_up.shape[0], sx : sx + shelf_up.shape[1]] = shelf_up
    for col in range(4):
        sub = bonsai.arr[:, col * 48 : (col + 1) * 48]
        # Ground row y=44 sits squarely at shelf tabletop y=49!
        ox = sx + (6 + col * 52) * sh_scale
        oy = sy + 5 * sh_scale
        # Soft wood contact shadow bar
        canvas[oy + 44 * sh_scale : oy + 46 * sh_scale, ox + 10 * sh_scale : ox + 38 * sh_scale] = hx("#52311f")
        blit_scaled_nn(canvas, sub, ox, oy, scale=sh_scale)

    # Native 1x strips side-by-side on lower-right for true pixel-scale check!
    nx = sx + shelf_up.shape[1] + 16
    draw_text(canvas, nx, sy, "1X REGATTA (192X64)", hx("#8be4eb"), scale=1)
    fill_checker(canvas, nx, sy + 8, 192, 64, tile=4)
    blit_scaled_nn(canvas, regatta.arr, nx, sy + 8, scale=1)
    draw_text(canvas, nx, sy + 78, "1X BONSAI (192X48)", hx("#ffd28a"), scale=1)
    fill_checker(canvas, nx, sy + 86, 192, 48, tile=4)
    blit_scaled_nn(canvas, bonsai.arr, nx, sy + 86, scale=1)

    return Image.fromarray(canvas, mode="RGBA")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate Sprint 22 Regatta & Zen Bonsai pixel-art sprite sheets."
    )
    parser.add_argument(
        "--no-preview",
        action="store_true",
        help="Skip generating artifacts/regatta_bonsai_preview.png",
    )
    args = parser.parse_args()

    SPRITES_DIR.mkdir(parents=True, exist_ok=True)

    regatta = build_regatta_sheet()
    bonsai = build_bonsai_sheet()

    # Determinism sanity check: confirm second build matches byte-for-byte
    assert np.array_equal(regatta.arr, build_regatta_sheet().arr), "regatta_sheet is non-deterministic!"
    assert np.array_equal(bonsai.arr, build_bonsai_sheet().arr), "bonsai_sheet is non-deterministic!"

    regatta.to_image().save(REGATTA_PATH, format="PNG", optimize=True)
    bonsai.to_image().save(BONSAI_PATH, format="PNG", optimize=True)

    r_info = verify_sheet(
        REGATTA_PATH, 192, 64, 6, 2, [s[0] for s in REGATTA_SPECS], expected_ground_y=None
    )
    b_info = verify_sheet(
        BONSAI_PATH, 192, 48, 4, 1, [s[0] for s in BONSAI_SPECS], expected_ground_y=44
    )

    print(f"[OK] {r_info['file']} ({r_info['size']}, {r_info['colors']} colors, sha={r_info['sha256']})")
    for line in r_info["cells"]:  # type: ignore[union-attr]
        print(f"  - {line}")
    print(f"[OK] {b_info['file']} ({b_info['size']}, {b_info['colors']} colors, sha={b_info['sha256']})")
    for line in b_info["cells"]:  # type: ignore[union-attr]
        print(f"  - {line}")

    if not args.no_preview:
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        prev = build_preview(regatta, bonsai)
        prev.save(PREVIEW_PATH, format="PNG", optimize=True)
        print(f"[OK] Preview saved -> {PREVIEW_PATH} ({prev.size[0]}x{prev.size[1]})")


if __name__ == "__main__":
    main()
