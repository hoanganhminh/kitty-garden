"""
Deterministic 16-bit Pixel Art Mega-Pack Generator — Sprint 17 (GOAL-17, v0.17.0)
Kitty Garden: Whiskers & Waves

Generates 3 brand-new crisp dark-outlined (#1c1420) RGBA pixel-art sprite sheets
with strict binary alpha {0, 255} and zero blurry anti-aliasing:

  1. public/assets/sprites/fish_sheet_3.png    — 384 x 32 (16 cols x 2 rows of 24x16)
     Row 0 (frames 0..15)  = swim pose A
     Row 1 (frames 16..31) = tail-wag pose B
     (All fish swim RIGHT, matching fish_sheet.png & fish_sheet_2.png!)
     Cols 0..15:
       0: clownfish        1: blue_tang       2: seahorse        3: pearl_clam
       4: mantis_shrimp    5: crown_angelfish 6: ice_minnow      7: arctic_char
       8: snow_squid       9: narwhal_pup    10: aurora_ray     11: ember_guppy
      12: cinder_eel      13: magma_puffer   14: steam_crab     15: phoenix_koi

  2. public/assets/sprites/hats_sheet_3.png    — 448 x 32 (14 cols x 1 row of 32x32)
     Exact cats_sheet.png head/ear anchor (head center x=16, ears y=8..11, eyes y=14..16).
     Frames 0..13:
       0: non_la           1: khan_dong       2: tet_blossom     3: star_lantern
       4: santa_cap        5: pumpkin_mask    6: reindeer_antlers 7: bubble_diver
       8: dragon_horns     9: astral_wizard  10: pirate_bicorne 11: acorn_beret
      12: teacup_hat      13: frog_crown

  3. public/assets/sprites/weapons_sheet_3.png — 192 x 32 (6 cols x 1 row of 32x32)
     Exact cats_sheet.png right paw grip anchor (paw x=20..22, y=23..26, sweeping up-right).
     Frames 0..5:
       0: li_xi_fan        1: star_staff      2: candy_cane
       3: frost_popsicle   4: coral_trident   5: celestial_blade

Usage:
    py tools/generate_mega_pack.py
    py tools/generate_mega_pack.py --preview
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path
from typing import Callable, List, Optional, Sequence, Tuple

sys.dont_write_bytecode = True

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ARTIFACTS_DIR = ROOT / "artifacts"

RGBA = Tuple[int, int, int, int]

# Universal deep ink outline (#1c1420 — never pure #000000)
INK: RGBA = (28, 20, 32, 255)
INK_SOFT: RGBA = (46, 33, 50, 255)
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

FISH_NAMES: List[str] = [
    "clownfish",
    "blue_tang",
    "seahorse",
    "pearl_clam",
    "mantis_shrimp",
    "crown_angelfish",
    "ice_minnow",
    "arctic_char",
    "snow_squid",
    "narwhal_pup",
    "aurora_ray",
    "ember_guppy",
    "cinder_eel",
    "magma_puffer",
    "steam_crab",
    "phoenix_koi",
]

HAT_NAMES: List[str] = [
    "non_la",
    "khan_dong",
    "tet_blossom",
    "star_lantern",
    "santa_cap",
    "pumpkin_mask",
    "reindeer_antlers",
    "bubble_diver",
    "dragon_horns",
    "astral_wizard",
    "pirate_bicorne",
    "acorn_beret",
    "teacup_hat",
    "frog_crown",
]

WEAPON_NAMES: List[str] = [
    "li_xi_fan",
    "star_staff",
    "candy_cane",
    "frost_popsicle",
    "coral_trident",
    "celestial_blade",
]


def hx(code: str, a: int = 255) -> RGBA:
    """Convert '#rrggbb' hex string to an RGBA tuple."""
    s = code.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def add_outline(img: Image.Image, color: RGBA = INK) -> Image.Image:
    """Add crisp 4-neighbor cardinal 1px dark outline around non-transparent pixels."""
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


def star_points(
    cx: float,
    cy: float,
    r_outer: float,
    r_inner: float,
    points: int = 5,
    start_deg: float = -90.0,
) -> List[Tuple[int, int]]:
    """Return integer polygon vertices for a symmetric multi-point star."""
    verts: List[Tuple[int, int]] = []
    step = 180.0 / points
    for i in range(points * 2):
        ang = math.radians(start_deg + i * step)
        r = r_outer if i % 2 == 0 else r_inner
        verts.append((int(round(cx + r * math.cos(ang))), int(round(cy + r * math.sin(ang)))))
    return verts


class PixelCanvas:
    """Strict integer-grid RGBA pixel canvas with zero anti-aliasing."""

    def __init__(self, w: int, h: int) -> None:
        self.w = w
        self.h = h
        self.arr = np.zeros((h, w, 4), dtype=np.uint8)

    def px(self, x: int, y: int, col: RGBA) -> None:
        ix = int(round(x))
        iy = int(round(y))
        if 0 <= ix < self.w and 0 <= iy < self.h:
            self.arr[iy, ix] = col

    def is_solid(self, x: int, y: int) -> bool:
        ix = int(round(x))
        iy = int(round(y))
        if 0 <= ix < self.w and 0 <= iy < self.h:
            return bool(self.arr[iy, ix, 3] > 0)
        return False

    def px_if_solid(self, x: int, y: int, col: RGBA) -> None:
        if self.is_solid(x, y):
            self.px(x, y, col)

    def erase(self, x: int, y: int) -> None:
        self.px(x, y, TRANSPARENT)

    def rect(self, x0: int, y0: int, x1: int, y1: int, col: RGBA) -> None:
        if x0 > x1:
            x0, x1 = x1, x0
        if y0 > y1:
            y0, y1 = y1, y0
        for y in range(max(0, y0), min(self.h - 1, y1) + 1):
            for x in range(max(0, x0), min(self.w - 1, x1) + 1):
                self.arr[y, x] = col

    def rect_dither(
        self, x0: int, y0: int, x1: int, y1: int, col_a: RGBA, col_b: RGBA, t: float
    ) -> None:
        if x0 > x1:
            x0, x1 = x1, x0
        if y0 > y1:
            y0, y1 = y1, y0
        for y in range(max(0, y0), min(self.h - 1, y1) + 1):
            for x in range(max(0, x0), min(self.w - 1, x1) + 1):
                c = col_b if BAYER_4X4[y & 3, x & 3] < t else col_a
                self.arr[y, x] = c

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

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, col: RGBA) -> None:
        if rx <= 0 or ry <= 0:
            self.px(int(round(cx)), int(round(cy)), col)
            return
        x0 = max(0, int(math.floor(cx - rx)))
        x1 = min(self.w - 1, int(math.ceil(cx + rx)))
        y0 = max(0, int(math.floor(cy - ry)))
        y1 = min(self.h - 1, int(math.ceil(cy + ry)))
        inv_rx2 = 1.0 / (rx * rx)
        inv_ry2 = 1.0 / (ry * ry)
        for y in range(y0, y1 + 1):
            dy2 = (y - cy) * (y - cy) * inv_ry2
            for x in range(x0, x1 + 1):
                if (x - cx) * (x - cx) * inv_rx2 + dy2 <= 1.02:
                    self.arr[y, x] = col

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
        deep: Optional[RGBA] = None,
        lx: float = -0.35,
        ly: float = -0.60,
    ) -> None:
        x0 = max(0, int(math.floor(cx - rx)))
        x1 = min(self.w - 1, int(math.ceil(cx + rx)))
        y0 = max(0, int(math.floor(cy - ry)))
        y1 = min(self.h - 1, int(math.ceil(cy + ry)))
        for y in range(y0, y1 + 1):
            ny = (y - cy) / max(ry, 0.5)
            for x in range(x0, x1 + 1):
                nx = (x - cx) / max(rx, 0.5)
                if nx * nx + ny * ny <= 1.02:
                    dot = nx * lx + ny * ly
                    if spec is not None and dot > 0.54:
                        col = spec
                    elif dot > 0.14:
                        col = light
                    elif dot > -0.30:
                        col = mid
                    elif deep is not None and dot < -0.62:
                        col = deep
                    else:
                        col = dark
                    self.arr[y, x] = col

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
                a = int(math.floor(xs[i] + 0.20))
                b = int(math.ceil(xs[i + 1] - 0.20))
                for x in range(max(0, a), min(self.w - 1, b) + 1):
                    self.arr[y, x] = col

    def to_image(self) -> Image.Image:
        return Image.fromarray(self.arr, mode="RGBA")

    def outlined(self, color: RGBA = INK) -> Image.Image:
        return add_outline(self.to_image(), color)


def paste_frame(sheet: Image.Image, frame: Image.Image, col: int, row: int, fw: int, fh: int) -> None:
    sheet.paste(frame, (col * fw, row * fh))


def enforce_binary_alpha(img: Image.Image) -> Image.Image:
    """Guarantee alpha is strictly 0 or 255 and fully zero RGB of transparent pixels."""
    arr = np.array(img.convert("RGBA"), dtype=np.uint8)
    mask = arr[:, :, 3] >= 128
    arr[~mask] = (0, 0, 0, 0)
    arr[mask, 3] = 255
    return Image.fromarray(arr, mode="RGBA")


def put_sparkle(arr: np.ndarray, cx: int, cy: int, core: RGBA, arm: RGBA) -> None:
    """Place a crisp un-outlined 3x3 plus sparkle glint safely within frame bounds."""
    h, w, _ = arr.shape
    for ox, oy, col in [
        (0, 0, core),
        (-1, 0, arm),
        (1, 0, arm),
        (0, -1, arm),
        (0, 1, arm),
    ]:
        xx, yy = cx + ox, cy + oy
        if 0 <= xx < w and 0 <= yy < h:
            arr[yy, xx] = col


# =============================================================================
# 1. FISH SHEET 3 — 384 x 32 (16 cols x 2 rows of 24x16, swimming RIGHT)
# =============================================================================
def draw_fish3_frame(species: int, pose_b: bool) -> Image.Image:
    c = PixelCanvas(24, 16)
    ty = 1 if pose_b else -1  # Tail oscillation offset

    def tail_fork(tx: int, cy: int, length: int, spread: int, light: RGBA, dark: RGBA, spec: Optional[RGBA] = None) -> None:
        y_top = max(1, cy - spread + ty)
        y_bot = min(14, cy + spread + ty)
        y_mid = max(2, min(13, cy + ty))
        c.poly([(tx, cy), (tx - length, y_top), (tx - max(1, length - 2), y_mid), (tx - length, y_bot)], light)
        c.line(tx, cy, tx - length, y_bot, dark)
        if spec is not None:
            c.line(tx - 1, cy - 1, tx - length, y_top, spec)

    # -------------------------------------------------------------------------
    # CORAL REEF SPECIES (0..5)
    # -------------------------------------------------------------------------
    if species == 0:
        # 0: clownfish — vivid tangerine anemonefish w/ 3 crisp black-edged snow-white bands
        o_sp = hx("#ffe29e")
        o_hi = hx("#ffa033")
        o_md = hx("#f05a1a")
        o_dk = hx("#b83012")
        o_dp = hx("#751a11")
        wh_h = hx("#ffffff")
        wh_s = hx("#d4dfed")
        fin_d = hx("#2b1e29")

        # Rounded scalloped reef fan tail (black edge trim!) — lively vertical wag
        t_off = 1 if pose_b else -1
        c.ellipse(4.5, 8 + t_off * 0.75, 2.6, 2.9, o_md)
        c.vline(2, 6 + t_off, 10 + t_off, fin_d)
        c.vline(3, 6 + t_off, 9 + t_off, o_hi)
        c.px(4, 10 + t_off, o_dk)

        # Double-lobed rounded clownfish dorsal & ventral fins w/ dark fin rim
        c.hline(10, 14, 3, o_hi); c.px(11, 2, o_sp); c.px(12, 2, o_hi)
        c.hline(15, 17, 3, o_md); c.px(16, 2, o_hi)
        c.hline(9, 13, 12, o_dk); c.hline(10, 12, 13, fin_d)

        # Plump rounded oval body
        c.ellipse_shaded(13.5, 8, 6.9, 4.1, o_hi, o_md, o_dk, spec=o_sp, deep=o_dp, lx=0.05, ly=-0.75)

        # 3 crisp iconic snow-white saddle bands bordered w/ thin dark ink!
        # Tail peduncle band (x=7..8), center pinched band (x=11..13), head collar band (x=16..17)
        for y in range(4, 13):
            # Band 1: tail wrist
            if c.is_solid(7, y):
                c.px(7, y, wh_h if y < 9 else wh_s)
            if c.is_solid(8, y):
                c.px(8, y, INK_SOFT)
            # Band 2: bold middle saddle (pinches slightly forward at y=7..9!)
            mid_shift = 1 if 7 <= y <= 9 else 0
            bx0 = 11
            bx1 = 12 + mid_shift
            if c.is_solid(bx0 - 1, y):
                c.px(bx0 - 1, y, INK_SOFT)
            for xx in range(bx0, bx1 + 1):
                if c.is_solid(xx, y):
                    c.px(xx, y, wh_h if y < 9 else wh_s)
            if c.is_solid(bx1 + 1, y):
                c.px(bx1 + 1, y, INK_SOFT)
            # Band 3: head band curving behind eye
            hx_b = 16 + (1 if y in (5, 11) else 0)
            if c.is_solid(hx_b - 1, y):
                c.px(hx_b - 1, y, INK_SOFT)
            if c.is_solid(hx_b, y):
                c.px(hx_b, y, wh_h if y < 9 else wh_s)
            if c.is_solid(hx_b + 1, y) and y != 7:
                c.px(hx_b + 1, y, INK_SOFT)

        # Cute fluttering rounded pectoral fin w/ dark edge
        py_f = 9 + (1 if pose_b else 0)
        c.rect(13, py_f, 15, py_f + 1, o_hi)
        c.px(13, py_f, o_sp); c.px(15, py_f + 1, fin_d)
        # Cheerful bright snout, smile & glossy dark eye
        c.px(20, 8, o_hi); c.px(20, 9, o_dp)
        c.px(18, 7, wh_h); c.px(19, 7, INK)
        c.px(18, 6, o_sp)
        return c.outlined(INK)

    if species == 1:
        # 1: blue_tang — vivid royal sapphire surgeonfish w/ canary-yellow wedge tail & palette stripe
        b_sp = hx("#9be3ff")
        b_hi = hx("#47a3ff")
        b_md = hx("#175cd6")
        b_dk = hx("#0e338a")
        b_dp = hx("#091d54")
        y_sp = hx("#ffffd1")
        y_hi = hx("#ffe83b")
        y_md = hx("#dea20b")
        y_dk = hx("#9c6806")

        # Bold canary-yellow triangular wedge tail sweeping into body base!
        c.poly([(8, 8), (2, 4 + ty), (3, 8 + ty), (2, 12 + ty)], y_hi)
        c.line(7, 7, 2, 4 + ty, y_sp)
        c.line(7, 9, 2, 12 + ty, y_md)
        c.px(3, 5 + ty, y_sp); c.px(4, 10 + ty, y_dk)

        # Tall sleek oval royal-blue reef body
        c.ellipse_shaded(14.0, 8.0, 6.8, 4.4, b_hi, b_md, b_dk, spec=b_sp, deep=b_dp, lx=0.1, ly=-0.75)
        # Yellow triangle tail spine wedge biting cleanly into rear blue flank
        c.px(8, 8, y_hi); c.px(9, 8, y_sp); c.px(7, 7, y_hi); c.px(7, 9, y_md)

        # Crisp dorsal & anal fins (yellow-tipped edge hint!)
        c.hline(9, 16, 3, b_hi); c.hline(11, 15, 2, b_sp)
        c.hline(10, 16, 12, b_dk); c.hline(11, 15, 13, b_dp)

        # Iconic jet-black painter's palette stripe arcing along upper side!
        c.hline(7, 17, 5, INK)
        c.hline(6, 16, 6, INK)
        c.hline(9, 13, 4, INK)
        c.hline(7, 10, 7, INK)
        c.hline(15, 17, 6, INK)
        # Bright sapphire-cyan oval teardrop trapped cleanly inside the palette loop!
        c.hline(11, 14, 6, b_hi)
        c.px(12, 6, b_sp)
        c.hline(11, 14, 7, b_md)
        # Lower edge of black stripe trailing toward tail base
        c.px(8, 9, INK); c.px(9, 9, INK)

        # Bright lemon-yellow pectoral fin fluttering!
        fy_p = 9 + (1 if pose_b else 0)
        c.line(13, fy_p + 1, 15, fy_p, y_hi)
        c.px(13, fy_p + 1, y_sp); c.px(14, fy_p + 1, y_md)
        # Crisp snout & alert glossy eye
        c.px(21, 8, b_md); c.px(20, 9, b_dp)
        c.px(18, 7, hx("#ffffff")); c.px(19, 7, INK)
        c.px(18, 6, y_sp)  # Subtle golden iris glint
        return c.outlined(INK)

    if species == 2:
        # 2: seahorse — adorable curled golden-coral royal seahorse w/ fluttering fin & coronet
        s_sp = hx("#fff6bd")
        s_hi = hx("#ffc352")
        s_md = hx("#f27944")
        s_dk = hx("#c44335")
        s_dp = hx("#7d2029")
        pk = hx("#ffa6b8")
        bob = 1 if pose_b else 0

        # Delicate fluttering golden dorsal fan fin on left back
        if pose_b:
            c.poly([(9, 7), (5, 6), (5, 10), (9, 10)], s_hi)
            c.px(6, 7, s_sp); c.px(6, 9, s_sp); c.px(7, 8, s_md)
        else:
            c.poly([(9, 7), (6, 7), (6, 10), (9, 10)], s_md)
            c.px(7, 7, s_sp); c.px(7, 8, s_hi); c.px(7, 9, s_hi)

        # Curled spiral prehensile tail at bottom (bobs smoothly!)
        spiral = [
            (11, 11), (10, 12), (9, 13), (10, 14), (12, 14),
            (13, 13), (13, 12), (12, 12),
        ]
        for k, (tx, ty_p) in enumerate(spiral):
            yy = min(14, ty_p + (0 if k > 4 else 0))
            c.px(tx, yy, s_md if k < 3 else (s_dk if k < 6 else s_hi))
        c.px(11, 14, s_dp)
        if pose_b:
            c.px(12, 13, s_sp)
        else:
            c.px(14, 13, s_dk)

        # Plump curved ribbed belly & armored back ridges
        c.ellipse_shaded(12.2, 8.2 + bob * 0.25, 3.0, 3.3, s_hi, s_md, s_dk, spec=s_sp, deep=s_dp, lx=0.45, ly=-0.45)
        for ry in (7, 9, 10):
            c.hline(12, 14, ry, s_sp if ry in (7, 9) else s_hi)
            c.px(9, ry, s_dp if ry == 10 else s_dk)
        # Cute little knobby back spine pearls
        c.px(9, 6, s_hi); c.px(9, 11, s_hi)

        # Curved neck + adorable crowned head
        c.rect(11, 4, 13, 6, s_md)
        c.ellipse_shaded(13.2, 4.3, 2.7, 2.2, s_hi, s_md, s_dk, spec=s_sp, lx=-0.1, ly=-0.7)
        # Triple-spike golden reef coronet crown!
        c.px(11, 2, s_sp); c.px(12, 2, s_hi); c.px(13, 1, s_sp); c.px(15, 2, s_hi)
        # Iconic tubular trumpet snout pointing RIGHT with flared tip!
        c.hline(15, 19, 4, s_sp)
        c.hline(15, 19, 5, s_hi)
        c.hline(15, 18, 6, s_dk)
        c.px(19, 4, s_hi); c.px(19, 5, s_md)
        # Glossy cute eye & rosy cheek blush!
        c.px(14, 4, INK); c.px(13, 3, hx("#ffffff"))
        c.px(14, 5, pk)
        return c.outlined(INK)

    if species == 3:
        # 3: pearl_clam — pink-cream scalloped giant clam revealing a glowing iridescent pearl!
        sh_w = hx("#fff7fa")
        sh_hi = hx("#ffc7dc")
        sh_md = hx("#e87fa6")
        sh_dk = hx("#ad446d")
        sh_dp = hx("#692040")
        in_d = hx("#40162e")
        in_m = hx("#752d52")
        pr_w = hx("#ffffff")
        pr_aq = hx("#d1fbff")
        pr_pk = hx("#ffe6f4")
        pr_sh = hx("#9ec5d6")

        gap = 2 if pose_b else 1  # Hinged mouth opens wider in pose B!
        # Warm cream-pink hinge knob on left
        c.rect(4, 7, 6, 10, sh_dk)
        c.px(5, 8, sh_hi); c.px(5, 9, sh_md)

        # Dark velvety clam interior cavity behind pearl
        c.poly([(6, 9), (19, 6 - gap), (19, 11), (6, 10)], in_d)
        c.hline(8, 18, 10, in_m)
        if pose_b:
            c.hline(10, 18, 7, in_d)

        # Lower scalloped cup shell (horizontal base, x=5..20, y=10..13)
        c.poly([(5, 10), (20, 10), (18, 13), (8, 13)], sh_md)
        c.hline(6, 19, 10, sh_hi)
        c.hline(8, 18, 13, sh_dp)
        # Radial scalloped flute ridges on bottom shell
        for rx in (8, 11, 14, 17):
            c.vline(rx, 11, 12, sh_dk)
            c.px(rx + 1, 11, sh_w)

        # Upper scalloped domed lid shell tilting open UP-RIGHT!
        lift = 2 if pose_b else 0
        c.poly([
            (5, 9),
            (8, 4 - (1 if pose_b else 0)),
            (14, 2 if pose_b else 3),
            (20, 6 - lift),
            (19, 8 - lift),
            (6, 9),
        ], sh_md)
        # Dome highlight & fluted scallop ribs fanning from hinge (5,9)
        c.ellipse_shaded(12.2, 5.8 - lift * 0.4, 5.6, 2.7, sh_hi, sh_md, sh_dk, spec=sh_w, lx=-0.25, ly=-0.8)
        for tx_r, ty_r in [(10, 4), (14, 3), (18, 5 - (1 if pose_b else 0))]:
            c.line(7, 8, tx_r, ty_r, sh_dk)
            c.px(tx_r - 1, ty_r + 1, sh_w)
        # Crisp scalloped wavy front rim highlight on top lid
        for sx, sy in [(11, 7), (14, 7), (17, 7), (19, 6)]:
            c.px(sx, max(2, sy - lift), sh_w)

        # GLEAMING IRIDESCENT PEARL nestled proudly right inside!
        py_c = 8 if pose_b else 9
        c.ellipse(14.5, py_c, 2.6, 2.3, pr_pk)
        c.ellipse(14.2, py_c - 0.3, 2.1, 1.8, pr_aq)
        c.rect(13, py_c - 1, 14, py_c, pr_w)
        c.px(16, py_c + 1, pr_sh); c.px(15, py_c + 1, pr_sh)
        # Tiny rosy cute scalloped mantle ruffle edge at bottom opening
        c.px(18, 10, hx("#ff99b8")); c.px(10, 10, hx("#ff99b8"))

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        if pose_b:
            put_sparkle(arr, 19, 2, pr_w, pr_aq)
            arr[8, 21] = pr_w
        else:
            arr[4, 20] = pr_aq
            arr[9, 21] = pr_w
        return Image.fromarray(arr, mode="RGBA")

    if species == 4:
        # 4: mantis_shrimp — rainbow jade-magenta armored reef boxer shrimp!
        jd_sp = hx("#b8ffe0")
        jd_hi = hx("#3be095")
        jd_md = hx("#169666")
        jd_dk = hx("#0d5748")
        mg_hi = hx("#ff99e6")
        mg_md = hx("#e0319d")
        mg_dk = hx("#871461")
        gd_hi = hx("#ffe866")
        gd_md = hx("#e88c24")
        cb_hi = hx("#63b8ff")
        cb_dk = hx("#1c4db8")

        # Neon magenta-and-cobalt pleated tail fan on LEFT
        c.poly([(6, 8), (2, 5 + ty), (2, 11 + ty)], mg_md)
        c.line(5, 7, 2, 5 + ty, mg_hi)
        c.line(5, 9, 2, 11 + ty, mg_dk)
        c.px(3, 8 + ty, cb_hi); c.px(2, 8 + ty, gd_hi)

        # Overlapping segmented armored rainbow carapace (jade -> gold trim -> magenta rims!)
        segs = [(7, 8, 2.5), (10, 7, 2.8), (13, 7, 3.0), (16, 7, 2.8)]
        for i, (sx, sy, ry) in enumerate(segs):
            c.ellipse(sx, sy + (0 if i < 2 else 0), 2.1, ry, jd_md)
            c.vline(sx - 1, sy - 2, sy + 1, jd_hi if i % 2 == 0 else jd_sp)
            c.px(sx, sy - 2, jd_sp)
            # Rainbow gold & magenta segment joints!
            c.vline(sx + 1, sy - 2, sy + 1, mg_md if i % 2 == 0 else gd_hi)
            c.px(sx, sy + 2, jd_dk)
            # Little swimming pleopod legs twinkling underneath!
            leg_x = sx + (1 if (pose_b and i % 2 == 0) else 0)
            c.px(leg_x, 11, mg_hi if i % 2 == 0 else gd_md)
            c.px(leg_x - (1 if pose_b else 0), 12, mg_dk)

        # Armored head shield on right
        c.rect(17, 5, 20, 9, jd_hi)
        c.hline(17, 20, 5, jd_sp)
        c.hline(17, 20, 9, cb_dk)
        c.px(19, 7, gd_hi)

        # ICONIC SPRING-LOADED COBALT & GOLD BOXING CLAWS (jab forward in pose B!)
        jab = 1 if pose_b else 0
        c.line(17, 10, 19 + jab, 12, gd_md)
        c.rect(19 + jab, 10, 21 + jab, 12, cb_hi)
        c.px(20 + jab, 10, hx("#ffffff"))
        c.px(21 + jab, 11, gd_hi); c.px(21 + jab, 12, mg_md)
        c.px(18 + jab, 12, cb_dk)

        # Stalked vivid rainbow eyes + sweeping magenta antennae!
        c.px(19, 4, mg_hi); c.rect(20, 3, 21, 4, hx("#ffffff")); c.px(21, 4, INK)
        c.px(18, 4, gd_hi)
        c.line(20, 6, 22, 3 if pose_b else 5, mg_hi)
        c.line(20, 7, 22, 9 if pose_b else 7, gd_hi)
        return c.outlined(INK)

    if species == 5:
        # 5: crown_angelfish — tall dramatic gold-striped turquoise reef angelfish!
        t_sp = hx("#c4fff9")
        t_hi = hx("#4ae6dc")
        t_md = hx("#189ca8")
        t_dk = hx("#0e5a75")
        t_dp = hx("#093552")
        g_sp = hx("#fffcd1")
        g_hi = hx("#ffd947")
        g_md = hx("#d98d14")
        g_dk = hx("#8f520a")
        ry_b = hx("#3366e6")

        # Graceful sweeping ribbon tail fin on left
        tail_fork(7, 8, 4, 3, t_hi, t_dk, spec=g_hi)
        c.px(3, 5 + ty, g_sp); c.px(3, 11 + ty, ry_b)

        # Tall majestic diamond reef angelfish body + long top/bottom streamer fins!
        c.poly([(7, 8), (11, 2), (16, 4), (21, 8), (16, 12), (11, 14)], t_md)
        # Sweeping trailing royal streamer points at top & bottom (flick slightly in pose B!)
        st_x = 8 if pose_b else 7
        c.line(11, 2, st_x, 1, g_hi); c.px(st_x, 1, g_sp)
        c.line(12, 2, 9, 2, t_hi)
        c.line(11, 14, st_x, 14, ry_b); c.px(st_x, 14, t_sp)
        # Shaded core disc
        c.ellipse_shaded(13.8, 8.0, 5.2, 4.1, t_hi, t_md, t_dk, spec=t_sp, deep=t_dp, lx=0.1, ly=-0.65)

        # Iconic vertical curved imperial GOLD stripes sweeping across turquoise flank!
        for bx in (10, 14, 17):
            for y in range(2, 14):
                cx_s = bx + (1 if abs(y - 8) <= 2 else 0)
                if c.is_solid(cx_s, y):
                    c.px(cx_s, y, g_sp if y < 6 else (g_hi if y < 10 else g_md))
                if bx == 14 and c.is_solid(cx_s - 1, y):
                    c.px(cx_s - 1, y, g_dk if y > 10 else g_md)

        # Tiny glowing royal 3-point crown crest tucked on upper brow!
        c.px(15, 2, g_sp); c.px(16, 3, g_hi); c.px(17, 2, g_sp)
        # Delicate fluttering golden pectoral fin & bright eye
        c.px(15, 9 + (1 if pose_b else 0), t_sp)
        c.px(19, 7, hx("#ffffff")); c.px(20, 7, INK)
        c.px(21, 8, g_hi)  # Cute pointed angel kiss-snout
        return c.outlined(INK)

    # -------------------------------------------------------------------------
    # GLACIER / ARCTIC SPECIES (6..10)
    # -------------------------------------------------------------------------
    if species == 6:
        # 6: ice_minnow — sparkling translucent-cyan crystalline frost dart!
        i_w = hx("#ffffff")
        i_sp = hx("#d9fcff")
        i_hi = hx("#7ce5fa")
        i_md = hx("#2da1d4")
        i_dk = hx("#17598f")
        lav = hx("#d6dcff")

        # Sharp crystalline frosted forked dart tail
        tail_fork(6, 8, 4, 3, i_sp, i_md, spec=i_w)
        c.px(2, 5 + ty, i_w); c.px(2, 11 + ty, lav)

        # Sleek narrow dart body
        c.ellipse_shaded(13.5, 8.0, 7.6, 2.7, i_hi, i_md, i_dk, spec=i_sp, lx=0.1, ly=-0.8)
        # Translucent-look icy diagonal prism shimmer bands!
        c.hline(8, 19, 6, i_sp)
        c.hline(10, 17, 10, lav)
        for fx in (9, 13, 16):
            c.px(fx, 7, i_w); c.px(fx + 1, 8, i_sp); c.px(fx, 9, lav)
            c.px(fx - 1, 8, i_dk)
        # Crisp crystal dorsal icicle fin & tiny ventral fin
        c.poly([(11, 5), (13, 3), (15, 5)], i_sp)
        c.px(13, 3, i_w)
        c.px(12, 11, i_hi); c.px(11, 12, lav)
        # Pointed frost snout & deep sapphire sparkling eye
        c.px(21, 8, i_sp); c.px(22, 8, i_w)
        c.px(19, 7, i_w); c.px(20, 7, hx("#112c5c"))

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        if pose_b:
            put_sparkle(arr, 17, 2, i_w, i_hi)
            arr[13, 7] = i_sp
        else:
            put_sparkle(arr, 8, 2, i_w, i_hi)
            arr[13, 18] = i_sp
        return Image.fromarray(arr, mode="RGBA")

    if species == 7:
        # 7: arctic_char — handsome silver-slate salmonid w/ vivid rosy-coral belly & white fin rims!
        sl_sp = hx("#f2f8fc")
        sl_hi = hx("#b5c9db")
        sl_md = hx("#637d99")
        sl_dk = hx("#394d66")
        sl_dp = hx("#223045")
        rs_hi = hx("#ffc2b5")
        rs_md = hx("#f2726b")
        rs_dk = hx("#bd3b46")
        wh = hx("#ffffff")

        # Sleek notched slate tail fin
        tail_fork(6, 8, 4, 3, sl_hi, sl_dk, spec=sl_sp)
        # Adipose tiny rear dorsal fin (signature salmonid detail!) + main dorsal fin
        c.poly([(11, 5), (10, 3), (14, 5)], sl_md); c.px(11, 3, sl_hi)
        c.px(8, 5, sl_hi)
        # Streamlined salmonid torso
        c.ellipse_shaded(13.8, 8.0, 7.6, 3.6, sl_hi, sl_md, sl_dk, spec=sl_sp, deep=sl_dp, lx=0.05, ly=-0.8)
        # Vivid rosy-coral arctic belly sweep!
        for x in range(8, 20):
            for y in range(9, 12):
                if c.is_solid(x, y):
                    if y == 9:
                        c.px(x, y, rs_hi if (x % 2 == 0) else rs_md)
                    elif y == 10:
                        c.px(x, y, rs_md)
                    else:
                        c.px(x, y, rs_dk)
        # Delicate pale-cream arctic char dorsal speckles + silver lateral line
        c.hline(9, 17, 7, sl_sp)
        for sx, sy in [(9, 6), (12, 5), (14, 6), (16, 6), (11, 8), (15, 8)]:
            c.px(sx, sy, rs_hi if sy == 8 else sl_sp)
        # Signature CRISP WHITE-EDGED coral lower fins!
        c.hline(10, 12, 12, rs_dk); c.px(10, 12, wh)
        py_f = 10 + (1 if pose_b else 0)
        c.px(15, py_f, rs_md); c.px(16, py_f, wh)
        # Gill curve, expressive snout & bright eye
        c.vline(17, 7, 9, sl_dp)
        c.px(21, 8, sl_md); c.px(21, 9, rs_dk)
        c.px(19, 7, wh); c.px(20, 7, INK)
        return c.outlined(INK)

    if species == 8:
        # 8: snow_squid — adorable bobbing pale-aqua icy squid drifting RIGHT!
        q_w = hx("#ffffff")
        q_sp = hx("#e3feff")
        q_hi = hx("#96ebf2")
        q_md = hx("#4db2cf")
        q_dk = hx("#23688a")
        q_pr = hx("#c7d9ff")
        blush = hx("#ffa8c5")

        # 5 waving pale-aqua & frost-periwinkle tentacles trailing LEFT!
        t_bases = [5, 7, 8, 10, 11]
        for idx_t, by in enumerate(t_bases):
            length = 8 if idx_t in (1, 3) else 6
            for s in range(length):
                xx = 10 - s
                ph = math.pi if pose_b else 0.0
                wave = int(round(math.sin(s * 0.85 + ph + idx_t * 0.9) * (1.1 if s > 1 else 0.4)))
                yy = max(2, min(13, by + wave))
                col = q_sp if s == 0 else (q_hi if (s + idx_t) % 2 == 0 else (q_pr if s == length - 1 else q_md))
                c.px(xx, yy, col)

        # Cute neck collar + round face box facing RIGHT-ISH
        c.ellipse_shaded(12.2, 8.0, 2.8, 3.2, q_hi, q_md, q_dk, spec=q_sp, lx=0.2, ly=-0.6)
        # Flapping icy diamond side-fins near right pointed mantle tip!
        fin_sp = 5 if pose_b else 3
        c.poly([(16, 8), (19, 8 - fin_sp), (22, 8), (19, 8 + fin_sp)], q_hi)
        c.line(17, 7, 19, 8 - fin_sp, q_w)
        c.line(17, 9, 19, 8 + fin_sp, q_md)

        # Glossy frosted torpedo-bell squid mantle hood on RIGHT (x=12..21)
        c.poly([(12, 4), (17, 4), (22, 8), (17, 12), (12, 12)], q_md)
        c.ellipse_shaded(15.6, 8.0, 4.6, 3.8, q_hi, q_md, q_dk, spec=q_sp, lx=-0.1, ly=-0.75)
        # Bright frosty crown shine streak & icy snowflake diamond spots!
        c.hline(14, 18, 5, q_w)
        c.px(17, 7, q_sp); c.px(19, 8, q_w); c.px(16, 10, q_pr)
        # Big kawaii dark sparkling eyes + tiny rosy cheeks!
        c.rect(11, 6, 12, 7, INK); c.px(11, 6, q_w)
        c.rect(11, 9, 12, 10, INK); c.px(11, 9, q_w)
        c.px(13, 8, blush)
        return c.outlined(INK)

    if species == 9:
        # 9: narwhal_pup — ADORABLE chubby tiny baby arctic narwhal w/ ivory spiral horn!
        n_sp = hx("#f0f8ff")
        n_hi = hx("#bedaf0")
        n_md = hx("#75a2c7")
        n_dk = hx("#436a91")
        n_dp = hx("#274263")
        bel_h = hx("#fffef7")
        bel_s = hx("#d4e4f0")
        h_sp = hx("#ffffff")
        h_hi = hx("#fff0ba")
        h_md = hx("#d9b45d")
        h_dk = hx("#8c692b")
        pk = hx("#ff9eb5")

        # Cute horizontal whale tail fluke bobbing up/down on LEFT!
        fy_t = 9 + ty
        c.poly([(6, 9), (2, fy_t - 2), (3, fy_t), (2, fy_t + 2)], n_md)
        c.px(3, fy_t - 1, n_hi); c.px(2, fy_t + 2, n_dp)

        # Chubby plush baby whale body (x=5..17, y=5..13)
        c.ellipse_shaded(11.6, 8.8, 5.9, 3.9, n_hi, n_md, n_dk, spec=n_sp, deep=n_dp, lx=0.1, ly=-0.75)
        # Warm soft cream-white rounded belly!
        c.ellipse(12.4, 10.9, 4.4, 1.7, bel_h)
        c.hline(9, 15, 12, bel_s)
        # Cute arctic narwhal mottled speckles across back!
        for sx, sy in [(8, 7), (10, 6), (12, 7), (9, 8), (13, 6)]:
            c.px(sx, sy, n_dk if (sx + sy) % 2 == 0 else n_sp)
        # Little stubby flipper hugging side (waves in pose B!)
        c.rect(11, 11, 13, 12 + (1 if pose_b else 0), n_dk)
        c.px(11, 11, n_hi)
        # Tiny joyful water-spout droplet? Keep silhouette iconic baby narwhal!
        # Cute beaming eye, rosy cheek & tiny happy smile!
        c.px(14, 8, hx("#ffffff")); c.px(15, 8, INK); c.px(15, 9, INK)
        c.px(14, 10, pk)
        c.px(17, 10, n_dp)

        # ICONIC SPIRAL IVORY-GOLD TUSK HORN pointing proudly forward-right (17,7 -> 22,4)!
        horn = [(17, 7), (18, 7), (19, 6), (20, 6), (21, 5), (22, 4)]
        for k, (hx_x, hy_y) in enumerate(horn):
            col = h_sp if k in (1, 5) else (h_hi if k % 2 == 0 else h_md)
            c.px(hx_x, hy_y, col)
            if k < 4:
                c.px(hx_x, hy_y + 1, h_dk if k % 2 == 0 else h_md)  # Crisp spiral twist notches!
        return c.outlined(INK)

    if species == 10:
        # 10: aurora_ray — glowing mint-and-violet celestial arctic manta ray!
        mt_w = hx("#e8fff8")
        mt_hi = hx("#66ffd1")
        mt_md = hx("#1ec2a1")
        in_md = hx("#333b87")
        in_dk = hx("#1e1f54")
        vl_sp = hx("#f7b8ff")
        vl_hi = hx("#c45eff")
        vl_md = hx("#7c24bf")
        st = hx("#fff9c7")

        # Long graceful undulating whip tail trailing LEFT!
        for x in range(1, 10):
            wt = (9 - x) / 8.0
            wy = int(round(8.0 + ty * 2.0 * math.sin(wt * 2.4)))
            c.px(x, max(2, min(13, wy)), mt_hi if x <= 3 else (vl_hi if x == 5 else in_dk))

        # Wide luminous flapping manta wings (pose A spread wide, pose B arched sleekly!)
        span = 6 if not pose_b else 4
        c.poly([(9, 8), (14, 8 - span), (20, 7), (20, 9), (14, 8 + span)], in_md)
        # Iridescent AURORA gradient bands radiating from mint spine -> indigo -> violet tips!
        for y in range(1, 15):
            for x in range(9, 21):
                if c.is_solid(x, y):
                    dist = abs(y - 8)
                    if dist <= 1:
                        c.px(x, y, mt_hi if (x % 2 == 0) else mt_md)
                    elif dist == 2:
                        c.px(x, y, mt_md if BAYER_4X4[y & 3, x & 3] < 0.5 else in_md)
                    elif dist >= span - 1:
                        c.px(x, y, vl_sp if dist == span else vl_hi)
                    elif dist == span - 2:
                        c.px(x, y, vl_md if y > 8 else vl_hi)
                    else:
                        c.px(x, y, in_dk if y > 8 else in_md)
        # Bright mint-white aurora spine glint & twin glowing speckles!
        c.hline(12, 18, 8, mt_w if pose_b else mt_hi)
        c.px(15, 6, st); c.px(14, 10, st); c.px(12, 7, mt_w)
        # Twin graceful curved cephalic manta horn fins facing RIGHT!
        c.px(21, 6, mt_hi); c.px(22, 6, mt_w)
        c.px(21, 10, vl_hi); c.px(22, 10, vl_sp)
        c.px(19, 7, hx("#ffffff")); c.px(20, 7, INK)
        c.px(19, 9, in_dk)
        return c.outlined(INK)

    # -------------------------------------------------------------------------
    # VOLCANIC ONSEN / HOT-SPRING SPECIES (11..15)
    # -------------------------------------------------------------------------
    if species == 11:
        # 11: ember_guppy — fiery orange-gold hot-spring guppy w/ dramatic flowing flame-veil tail!
        f_w = hx("#fffde0")
        f_sp = hx("#ffe85c")
        f_hi = hx("#ffa226")
        f_md = hx("#eb3d1e")
        f_dk = hx("#9c1622")
        f_dp = hx("#5c0d1b")

        # HUGE billowing ruffled flame-veil tail fanning far LEFT (x=2..11)!
        c.poly([(11, 8), (3, 3 + ty), (5, 6 + ty), (2, 8 + ty), (5, 10 + ty), (3, 13 + ty)], f_md)
        c.poly([(11, 8), (5, 5 + ty), (4, 8 + ty), (5, 11 + ty)], f_hi)
        c.line(10, 8, 5, 8 + ty, f_sp)
        c.px(3, 3 + ty, f_sp); c.px(2, 8 + ty, f_w); c.px(3, 13 + ty, f_dk)
        c.line(9, 10, 4, 12 + ty, f_dk)

        # Flowing flame-crest dorsal sail fin!
        c.poly([(12, 6), (10, 3 if pose_b else 4), (16, 6)], f_hi)
        c.px(11, 4, f_sp); c.px(13, 5, f_md)

        # Plump glowing tiny golden-orange guppy body (x=11..20)
        c.ellipse_shaded(15.6, 8.2, 4.6, 2.9, f_sp, f_hi, f_md, spec=f_w, deep=f_dk, lx=0.2, ly=-0.7)
        c.px(13, 8, f_w); c.px(14, 9, f_md); c.px(12, 10, f_dp)
        # Cute fluttering ember pectoral fin & bright eye
        c.px(15, 10 + (1 if pose_b else 0), f_sp)
        c.px(18, 7, f_w); c.px(19, 7, INK)
        c.px(20, 8, f_hi)

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        # Tiny rising ember sparks!
        if pose_b:
            arr[2, 7] = f_sp; arr[1, 14] = f_w
        else:
            arr[1, 6] = f_hi; arr[2, 16] = f_sp
        return Image.fromarray(arr, mode="RGBA")

    if species == 12:
        # 12: cinder_eel — coiled obsidian moray eel w/ glowing molten-orange magma fins & cracks!
        ob_sp = hx("#9a91b0")
        ob_hi = hx("#675d7d")
        ob_md = hx("#423a54")
        ob_dk = hx("#272136")
        lv_w = hx("#fff9c7")
        lv_hi = hx("#ffbf30")
        lv_md = hx("#ff511c")
        lv_dk = hx("#b81d18")

        phase = math.pi if pose_b else 0.0
        for x in range(2, 19):
            t = (x - 2) / 16.0
            cy = 8.4 + 2.2 * math.sin(t * 2.5 * math.pi + phase)
            iy = int(round(cy))
            thick = 1 if x < 5 else 2
            # Bold jagged glowing MOLTEN-ORANGE dorsal flame fin running entire spine!
            fin_h = 3 if (x % 2 == (1 if pose_b else 0) and x >= 5) else 2
            if thick == 2:
                c.px(x, iy - fin_h, lv_w if (fin_h == 3 and x % 4 == 1) else (lv_hi if fin_h == 3 else lv_md))
                if fin_h == 3:
                    c.px(x, iy - 2, lv_md)
            else:
                c.px(x, iy - 1, lv_hi if x <= 3 else lv_md)
            # Obsidian armored serpentine torso with crisp cool-slate specular contrast
            c.px(x, iy - 1, ob_sp if (x % 3 == 0) else ob_hi)
            c.px(x, iy, ob_md)
            if thick == 2:
                c.px(x, iy + 1, ob_dk)
                if x % 2 == 0 and x > 5:
                    c.px(x, iy + 2, lv_md if x % 4 == 0 else lv_dk)  # Lower ember fin fringe!
            # Bright glowing cracked molten magma veins!
            if x in (6, 10, 14, 17):
                c.px(x, iy, lv_w if x in (10, 14) else lv_hi)
                c.px(x, iy + 1, lv_md)
            elif x in (8, 12, 16):
                c.px(x, iy, lv_hi)

        # Sleek fierce obsidian eel head facing RIGHT w/ fiery grin!
        hy = int(round(8.0 + 1.0 * math.sin(phase)))
        c.rect(17, hy - 2, 21, hy + 1, ob_md)
        c.hline(17, 21, hy - 2, ob_sp)
        c.px(18, hy - 3, lv_w); c.px(19, hy - 3, lv_hi); c.px(20, hy - 3, lv_md)  # Fiery head crest!
        c.px(22, hy - 1, ob_hi)
        c.px(22, hy + 1, ob_dk)
        c.px(21, hy, lv_w); c.px(22, hy, lv_hi)  # Molten glowing open jaw!
        # Fierce glowing golden-white volcanic eye!
        c.px(19, hy - 1, lv_w); c.px(20, hy - 1, lv_hi)
        return c.outlined(INK)

    if species == 13:
        # 13: magma_puffer — round spiky volcanic red-amber pufferfish!
        m_w = hx("#fff7b8")
        m_hi = hx("#ffb326")
        m_md = hx("#eb461a")
        m_dk = hx("#9c1a1f")
        m_dp = hx("#471722")
        bs_h = hx("#5c5261")
        bs_d = hx("#2e2633")

        puff = 0.45 if pose_b else 0.0
        # Tiny fluttering glowing amber tail on LEFT
        c.poly([(7, 8), (3, 6 + ty), (3, 10 + ty)], m_hi)
        c.px(3, 6 + ty, m_w); c.px(4, 10 + ty, m_dk)

        # Sharp volcanic basalt & glowing-ember radial spikes (pop sharper in pose B!)
        spikes = [
            (13, 2, m_w, 0, -1), (9, 3, m_hi, -1, -1), (17, 3, m_hi, 1, -1),
            (7, 5, m_md, -1, 0), (19, 5, m_hi, 1, 0),
            (13, 14, m_hi, 0, 1), (9, 13, m_md, -1, 1), (17, 13, m_md, 1, 1),
            (7, 11, bs_h, -1, 0), (19, 11, m_md, 1, 0),
        ]
        for sx, sy, scol, ox, oy in spikes:
            c.px(max(1, min(22, sx)), max(1, min(14, sy)), scol)
            if pose_b:
                c.px(max(1, min(22, sx + ox)), max(1, min(14, sy + oy)), scol)

        # Round plump swollen volcanic basalt-and-crimson globe!
        c.ellipse_shaded(13.2, 8.0, 5.5 + puff, 4.7 + puff, m_hi, m_md, m_dk, spec=m_w, deep=m_dp, lx=-0.1, ly=-0.55)
        # Charred dark basalt dorsal armor patches w/ glowing molten belly glow!
        c.ellipse(12.2, 5.5, 3.6, 1.5, bs_d)
        c.hline(10, 14, 4, bs_h)
        c.px(11, 5, m_hi); c.px(14, 6, m_w)  # Lava cracks peaking through basalt!
        c.ellipse(13.8, 10.6, 3.6, 1.4, m_hi)
        c.hline(12, 15, 10, m_w)
        # Side bump spikes on flank
        c.px(10, 8, bs_h); c.px(12, 9, m_dp); c.px(9, 10, m_w)
        # Tiny fiery side pectoral fin
        c.rect(11, 8 + (1 if pose_b else 0), 12, 9 + (1 if pose_b else 0), m_w)
        # Grumpy adorable glowing yellow eye & little "o" ember pout mouth!
        c.rect(15, 6, 16, 7, m_w); c.px(16, 7, INK)
        c.px(15, 5, bs_d)  # Tiny grumpy brow!
        c.px(19, 8, m_dp); c.px(20, 8, m_hi); c.px(19, 9, m_w)
        return c.outlined(INK)

    if species == 14:
        # 14: steam_crab — bright crimson relaxed boiled-look onsen crab w/ tiny white towel!
        cr_sp = hx("#ffc7b3")
        cr_hi = hx("#ff5947")
        cr_md = hx("#db2424")
        cr_dk = hx("#94121d")
        cr_dp = hx("#520b15")
        tw_w = hx("#ffffff")
        tw_s = hx("#d4e2eb")
        tw_d = hx("#9ab0bf")
        tw_st = hx("#52b3b8")  # Classic Japanese onsen teal stripe on folded white towel!
        blush = hx("#ff9ec4")

        # 3 pairs of little scuttling crab legs underneath (alternate slightly in pose B!)
        step = 1 if pose_b else 0
        for lx_b, ly_b in [(6, 11), (5, 13 - step), (8, 12), (7, 14), (10, 13), (9, 14 - step)]:
            c.px(lx_b, ly_b, cr_dk)
        for rx_b, ry_b in [(17, 11), (18, 13 + (0 if pose_b else 1) - 1), (15, 12), (16, 14), (13, 13), (14, 14)]:
            c.px(rx_b, min(14, ry_b), cr_dk)
        c.line(7, 11, 5, 13 - step, cr_md)
        c.line(16, 11, 18, 12 + step, cr_md)
        c.line(8, 12, 7, 14, cr_dk)
        c.line(15, 12, 16, 14, cr_dk)
        c.line(10, 12, 9, 14 - step, cr_dp)
        c.line(13, 12, 14, 13 + step, cr_dp)

        # Two cute raised cheerful lobster-crimson snapping claws (left & right!)
        cl_y = 6 if pose_b else 7
        # Left claw
        c.line(6, 9, 4, cl_y + 1, cr_md)
        c.rect(2, cl_y - 1, 5, cl_y + 1, cr_hi)
        c.px(2, cl_y - 1, cr_sp); c.px(5, cl_y + 1, cr_dk)
        if pose_b:
            c.erase(3, cl_y - 1)  # Snapping open V-notch!
        # Right claw (slightly bigger facing right!)
        c.line(17, 9, 19, cl_y + 1, cr_md)
        c.rect(18, cl_y - 1, 21, cl_y + 1, cr_hi)
        c.px(19, cl_y - 1, cr_sp); c.px(21, cl_y + 1, cr_dk)
        if pose_b:
            c.erase(20, cl_y - 1)

        # Wide plump glossy boiled-crimson oval crab shell body (x=6..17, y=6..12)
        c.ellipse_shaded(11.8, 9.2, 5.8, 3.4, cr_hi, cr_md, cr_dk, spec=cr_sp, deep=cr_dp, lx=-0.25, ly=-0.65)
        c.hline(8, 15, 11, hx("#ffd9c2"))  # Warm pale underside belly rim
        c.hline(9, 14, 12, cr_dk)

        # Blissful relaxed happy onsen '^ ^' closed eyes + big rosy steamy cheeks!
        c.px(9, 8, INK); c.px(10, 7, INK); c.px(11, 8, INK)
        c.px(13, 8, INK); c.px(14, 7, INK); c.px(15, 8, INK)
        c.px(8, 9, blush); c.px(16, 9, blush)
        c.hline(11, 13, 10, INK_SOFT)  # Content tiny smile!

        # TINY FOLDED WHITE ONSEN TOWEL balanced on top of crab's shell (x=8..15, y=4..6)!
        c.rect(8, 4, 15, 6, tw_w)
        c.hline(8, 15, 6, tw_d)
        c.hline(9, 14, 5, tw_s)
        c.vline(10, 4, 5, tw_st); c.vline(13, 4, 5, tw_st)  # Onsen stripe detail!
        c.px(8, 6, tw_s); c.px(15, 6, tw_d)  # Soft draped towel corners!

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        # Cute rising white hot-spring steam wisps above the towel!
        if pose_b:
            arr[1, 10] = tw_w; arr[2, 11] = tw_s
            arr[1, 14] = tw_s; arr[2, 13] = tw_w
        else:
            arr[2, 10] = tw_w; arr[1, 11] = tw_s
            arr[2, 14] = tw_w; arr[1, 15] = tw_s
        return Image.fromarray(arr, mode="RGBA")

    if species == 15:
        # 15: phoenix_koi — LEGENDARY glowing gold-crimson flame-tailed grand imperial koi!
        g_w = hx("#ffffff")
        g_sp = hx("#fff9bd")
        g_hi = hx("#ffd940")
        g_md = hx("#e38d14")
        g_dk = hx("#944b0a")
        r_hi = hx("#ff6640")
        r_md = hx("#e62429")
        r_dk = hx("#8f1120")

        # Majestic 3-ribbon flowing PHOENIX-FLAME veil tail fanning far LEFT (strictly inside y=1..14!)
        yt = max(1, 3 + ty)
        ym = max(2, min(13, 8 + ty))
        yb = min(14, 13 + ty)
        c.poly([(8, 8), (1, yt), (4, max(2, 6 + ty)), (1, ym), (4, min(13, 10 + ty)), (1, yb)], r_md)
        c.line(8, 7, 2, yt, g_hi); c.px(1, yt, g_sp)
        c.line(8, 8, 2, ym, g_sp); c.px(1, ym, g_w)
        c.line(8, 9, 2, yb, r_hi); c.px(1, yb, g_hi)
        c.px(4, max(2, 5 + ty), g_sp); c.px(5, min(13, 10 + ty), r_dk)

        # Tall billowing flame-gold dorsal crest fin along spine!
        c.poly([(9, 5), (11, 2), (14, 3 if pose_b else 2), (17, 5)], r_hi)
        c.px(11, 2, g_w); c.px(12, 3, g_sp); c.px(14, 3, g_hi); c.px(15, 4, r_md)

        # Regal plump pearl-gold imperial koi body (x=7..21)
        c.ellipse_shaded(14.2, 8.2, 6.7, 3.8, g_sp, g_hi, g_md, spec=g_w, deep=g_dk, lx=0.1, ly=-0.75)
        # Blazing Kohaku imperial vermilion-crimson flame patches across golden flank!
        c.ellipse(10.8, 7.2, 2.2, 1.8, r_md)
        c.px(10, 6, r_hi); c.px(11, 6, g_sp)
        c.ellipse(15.2, 6.8, 2.3, 1.6, r_md)
        c.px(15, 6, r_hi); c.px(16, 7, r_dk)
        # Iconic crimson Tancho sun-crown spot on forehead!
        c.rect(18, 6, 19, 7, r_hi); c.px(18, 6, g_w)

        # Sweeping phoenix-wing ventral/pectoral fins waving dramatically!
        wf = 1 if pose_b else 0
        c.poly([(13, 10), (10, 13 + wf), (15, 12 + wf)], g_hi)
        c.px(11, 13 + wf, r_hi); c.px(13, 11, g_sp)
        c.line(16, 11, 14, 13, r_md); c.px(14, 13, g_sp)

        # Regal ruby-gold eye & twin flowing golden dragon-koi barbels!
        c.px(19, 8, r_md); c.px(18, 8, g_w)
        c.px(21, 8, g_sp); c.px(21, 9, g_md)
        c.line(20, 10, 22, 12 - wf, g_hi)
        c.px(22, 12 - wf, g_sp)

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        # Legendary alternating crisp white-gold sparkle stars!
        if pose_b:
            put_sparkle(arr, 18, 2, g_w, g_hi)
            arr[1, 6] = g_sp
        else:
            put_sparkle(arr, 7, 2, g_w, g_hi)
            arr[2, 20] = g_sp
        return Image.fromarray(arr, mode="RGBA")

    return c.outlined(INK)


def build_fish_sheet_3() -> Image.Image:
    """384 x 32 (16 cols x 2 rows of 24x16) crisp dark-outlined Sprint 17 mega fish sheet."""
    sheet = Image.new("RGBA", (384, 32), TRANSPARENT)
    for col in range(16):
        paste_frame(sheet, draw_fish3_frame(col, False), col, 0, 24, 16)
        paste_frame(sheet, draw_fish3_frame(col, True), col, 1, 24, 16)
    return enforce_binary_alpha(sheet)


# =============================================================================
# 2. HATS SHEET 3 — 448 x 32 (14 cols x 1 row of 32x32, exact cats_sheet anchor)
# Mochi head geometry (32x32 idle col 0):
#   left ear: x=10..14, y=8..11 (tip 12,8) | right ear: x=18..22, y=8..11 (tip 20,8)
#   crown: x=11..21, y=11 | forehead: x=11..21, y=12..13
#   eyes: x=13..15 & x=18..20, y=14..16 | nose/mouth: x=16..18, y=18 | chin: y=20
# =============================================================================
def draw_hat3_frame(idx: int) -> Image.Image:
    c = PixelCanvas(32, 32)

    if idx == 0:
        # 0: non_la — Iconic Vietnamese Nón Lá (wide true conical golden-straw palm-leaf hat + crimson ribbon!)
        st_sp = hx("#fff8cf")
        st_hi = hx("#f7df8d")
        st_md = hx("#deb24e")
        st_dk = hx("#ad7c28")
        st_dp = hx("#6e4918")
        rb_sp = hx("#ff8a8f")
        rb_hi = hx("#e82e3d")
        rb_md = hx("#b31727")
        rb_dk = hx("#6e0d1a")

        # Graceful flowing crimson silk chin-ribbon (quai nón) looping softly down outer left cheek!
        # Stays cleanly outside Mochi's warm orange cheek & eyes (x=13..20, y=14..16)!
        for rx, ry, rcol in [
            (8, 13, rb_md), (8, 14, rb_hi), (8, 15, rb_hi), (9, 16, rb_hi),
            (9, 17, rb_md), (10, 18, rb_hi), (11, 19, rb_md),
            # Adorable fluttering crimson silk bow & trailing ribbons below left cheek/chin!
            (12, 20, rb_sp), (13, 20, rb_hi), (14, 20, rb_md),
            (10, 20, rb_hi), (9, 21, rb_hi), (8, 22, rb_md),
            (11, 21, rb_md), (11, 22, rb_dk), (13, 21, rb_md),
        ]:
            c.px(rx, ry, rcol)

        # Warm shaded recessed underside lip of conical rim (y=11..13, x=4..28)
        c.ellipse(16.0, 12.1, 12.6, 1.5, st_dp)
        c.hline(4, 28, 12, st_dk)

        # Wide iconic TRUE CONICAL palm-leaf dome: peak (16, 2) flaring gracefully to (2, 12) & (30, 12)!
        for y in range(2, 13):
            t = (y - 2) / 10.0  # 0 at tip -> 1 at rim
            half_w = t * 13.6 + 0.35
            x0 = max(2, int(round(16.0 - half_w)))
            x1 = min(30, int(round(16.0 + half_w)))
            for x in range(x0, x1 + 1):
                nx = (x - 16.0) / max(half_w, 1.0)
                # Warm left-lit conical straw shading!
                if nx < -0.45:
                    col = st_sp if y < 10 else st_hi
                elif nx < 0.08:
                    col = st_hi
                elif nx < 0.58:
                    col = st_md
                else:
                    col = st_dk
                c.px(x, y, col)

        # Iconic concentric horizontal bamboo hoop ribs (vành nón)!
        for ry in (5, 8, 11):
            t = (ry - 2) / 10.0
            hw = int(round(t * 13.2))
            for x in range(max(3, 16 - hw), min(29, 16 + hw) + 1):
                c.px(x, ry, st_md if x < 14 else (st_dk if x < 23 else st_dp))
        # Subtle radiating diagonal palm-leaf stitching seams!
        for tx_e in (6, 11, 16, 21, 26):
            for s in range(2, 9):
                sy = 2 + s
                sx = int(round(16.0 + (tx_e - 16.0) * (s / 10.0)))
                if sy not in (5, 8, 11) and (s % 2 == 0):
                    c.px_if_solid(sx, sy, st_dk if tx_e >= 16 else st_md)
        # Bright sunlit rim highlight arc & crisp apex tip knot (chóp nón)
        c.hline(3, 15, 12, st_hi)
        c.hline(4, 10, 10, st_sp)
        c.px(16, 2, st_sp); c.px(16, 3, st_dk)
        # Clean dark underside shadow on outer wings only (keep brow right above eyes light & clear!)
        c.hline(5, 9, 13, st_dp)
        c.hline(23, 27, 13, st_dp)
        return c.outlined(INK)

    if idx == 1:
        # 1: khan_dong — Royal Vietnamese Khăn Đóng Tết (crimson & gold pleated brocade turban crown!)
        r_sp = hx("#ff8780")
        r_hi = hx("#eb313c")
        r_md = hx("#b81a2a")
        r_dk = hx("#7a1020")
        r_dp = hx("#470813")
        g_w = hx("#fffee0")
        g_sp = hx("#fff29e")
        g_hi = hx("#ffda42")
        g_md = hx("#d48a12")
        g_dk = hx("#874f08")

        # Grand stately flared circular stacked-pleat brocade halo (x=7..25, y=4..13)!
        # Outer upper turban cushion ring
        c.ellipse_shaded(16.0, 8.2, 8.8, 4.4, r_hi, r_md, r_dk, spec=r_sp, deep=r_dp, lx=-0.35, ly=-0.65)
        # Solid snug royal base band covering ears cleanly (x=9..23, y=9..13)
        c.rect(9, 9, 23, 12, r_md)
        c.hline(10, 22, 13, r_dk)
        c.vline(9, 9, 12, r_hi); c.vline(23, 9, 12, r_dp)

        # Stacked iconic horizontal layered silk pleats & diagonal X-crossing front folds (chữ Nhân 人)!
        for py in (5, 7, 9, 11):
            x_in = 8 if py in (7, 9) else 10
            c.hline(x_in, 32 - x_in, py, r_dp if py == 11 else r_dk)
            c.hline(x_in + 1, 15, py - 1, r_sp if py == 5 else r_hi)
        # Gleaming gold brocade pattern dots along folded crimson tiers!
        for gx, gy in [(10, 6), (13, 6), (19, 6), (22, 6), (9, 8), (12, 8), (20, 8), (23, 8), (11, 10), (21, 10)]:
            c.px(gx, gy, g_hi if gx < 17 else g_md)
        # Signature Vietnamese Khăn Đóng inverted-V overlapping front pleat creases!
        c.line(16, 4, 10, 12, g_hi)
        c.line(16, 4, 22, 12, g_md)
        c.line(15, 4, 9, 11, r_sp)
        c.line(17, 4, 23, 11, r_dp)
        # Rich braided gold lower forehead trim band (y=12)
        for x in range(10, 23):
            c.px(x, 12, g_sp if x % 3 == 0 and x < 18 else (g_hi if x < 18 else g_md))

        # GLEAMING IMPERIAL GOLDEN TẾT COIN / THỌ MEDALLION BADGE centered at (16, 9)!
        c.ellipse(16.0, 9.0, 2.5, 2.5, g_hi)
        c.rect(14, 7, 18, 11, g_hi)
        c.hline(14, 17, 7, g_w)
        c.hline(15, 18, 11, g_dk)
        c.vline(18, 8, 11, g_md)
        # Inner square lucky coin cutout glowing crimson + tiny golden sparkle!
        c.rect(15, 8, 17, 10, r_md)
        c.px(16, 9, g_w)
        # Top golden crest pearl finial
        c.hline(15, 17, 3, g_hi); c.px(16, 3, g_w)
        # Festive dangling golden silk tassel hanging beside left cheek!
        c.px(8, 12, g_hi); c.px(7, 13, r_hi); c.px(7, 14, g_hi); c.px(7, 15, r_md); c.px(6, 16, g_md)
        return c.outlined(INK)

    if idx == 2:
        # 2: tet_blossom — Tết Peach (Hoa Đào pink) & Apricot (Hoa Mai yellow) Festive Flower Crown!
        bk_m = hx("#693f28")
        bk_d = hx("#3d2217")
        lf_sp = hx("#c4f06c")
        lf_hi = hx("#7cc440")
        lf_md = hx("#3e7d2b")
        lf_dk = hx("#214a22")
        # Hoa Đào (Northern Tết bright pink peach blossom)
        pk_w = hx("#fff5f9")
        pk_hi = hx("#ff9ec4")
        pk_md = hx("#f04688")
        pk_dk = hx("#a61e56")
        # Hoa Mai (Southern Tết radiant golden-yellow apricot blossom)
        yl_w = hx("#ffffe0")
        yl_hi = hx("#ffec40")
        yl_md = hx("#f2a312")
        yl_dk = hx("#a85f08")
        rd = hx("#eb2a3b")

        # Clean lush braided spring-leaf wreath base snugly covering ears (x=8..24, y=9..12)
        c.ellipse(16.0, 10.6, 8.2, 2.2, lf_md)
        c.hline(9, 23, 12, bk_d)
        c.hline(10, 22, 11, lf_dk)
        c.hline(9, 23, 9, lf_hi)
        # Clean balanced flanking leaves (no noisy pixel chatter!)
        for lx, ly, col in [
            (7, 10, lf_sp), (7, 9, lf_hi), (8, 8, lf_hi),
            (25, 10, lf_hi), (25, 9, lf_md), (24, 8, lf_dk),
            (13, 7, lf_sp), (19, 7, lf_hi),
        ]:
            c.px(lx, ly, col)

        # Clean 3-BLOOM HERO COMPOSITION for instant 1x readability!
        # Left hero: lush bright pink HOA ĐÀO peach blossom at (11, 9)!
        c.ellipse(11.0, 9.2, 2.4, 2.2, pk_hi)
        c.hline(10, 12, 7, pk_w); c.px(9, 8, pk_w)
        c.hline(10, 12, 11, pk_md); c.px(13, 10, pk_dk)
        c.px(11, 9, yl_w)

        # Right hero: lush bright pink HOA ĐÀO peach blossom at (21, 9)!
        c.ellipse(21.0, 9.2, 2.4, 2.2, pk_hi)
        c.hline(20, 22, 7, pk_w); c.px(19, 8, pk_w)
        c.hline(20, 22, 11, pk_md); c.px(23, 10, pk_dk)
        c.px(21, 9, yl_w)

        # Center-top STAR HERO: radiant golden-yellow HOA MAI 5-petal apricot blossom at (16, 8)!
        c.ellipse(16.0, 8.0, 2.8, 2.6, yl_hi)
        c.hline(15, 17, 5, yl_w); c.rect(14, 6, 15, 7, yl_w)
        c.hline(14, 18, 10, yl_md); c.px(18, 9, yl_dk)
        c.px(16, 8, rd); c.px(16, 7, yl_w)  # Warm red-amber apricot stamen heart!

        # Tiny glowing yellow side buds & crisp lucky crimson Tết ribbon tails!
        c.rect(7, 10, 8, 11, yl_hi); c.px(7, 10, yl_w)
        c.rect(24, 10, 25, 11, yl_hi); c.px(24, 10, yl_w)
        c.px(8, 12, rd); c.px(7, 13, rd); c.px(7, 14, hx("#911424"))
        c.px(24, 12, rd); c.px(25, 13, hx("#911424"))
        return c.outlined(INK)

    if idx == 3:
        # 3: star_lantern — Đèn Ông Sao (festive red-and-gold 5-point Mid-Autumn bamboo star-lantern crown!)
        g_w = hx("#ffffff")
        g_sp = hx("#fff9b8")
        g_hi = hx("#ffe24a")
        g_md = hx("#db9214")
        g_dk = hx("#8f540a")
        r_hi = hx("#ff3842")
        r_md = hx("#cf1b2c")
        r_dk = hx("#820f1e")
        jd = hx("#47d99a")

        # Festive cushioned red-and-gold headband sitting snugly over ears (x=10..22, y=11..13)
        c.rect(10, 11, 22, 13, r_md)
        c.hline(10, 22, 11, g_hi)
        c.hline(11, 18, 11, g_sp)
        c.hline(10, 22, 13, r_dk)
        c.px(16, 12, g_hi)

        # Classic circular golden bamboo outer hoop linking the 5 star points!
        cx_s, cy_s = 16.0, 6.4
        for y in range(1, 13):
            for x in range(9, 24):
                r = math.hypot(x - cx_s, y - cy_s)
                if 4.8 <= r <= 5.5:
                    c.px(x, y, g_sp if y < 6 else (g_hi if y < 9 else g_md))

        # Razor-crisp 5-POINT RED CELLOPHANE STAR (clean concave pockets inside the gold ring; tips stay y>=1!)
        outer_star = star_points(cx_s, cy_s, 5.2, 1.85, 5, -90.0)
        c.poly(outer_star, r_md)
        # Re-enforce sharp iconic 5 star tips in bright gold-trimmed crimson!
        tips = [(16, 1), (10, 5), (22, 5), (12, 11), (20, 11)]
        for tx, ty_p in tips:
            c.line(16, 6, tx, ty_p, r_hi)
            c.px(tx, ty_p, g_w if ty_p == 1 else (g_sp if ty_p == 5 else g_hi))
        # Dark concave indentation pixels carving unmistakable 5-point silhouette inside hoop!
        for vx, vy in [(13, 3), (19, 3), (12, 8), (20, 8), (16, 10)]:
            c.erase(vx, vy)
        # Bright glowing warm golden candle center!
        c.rect(15, 5, 17, 7, g_hi)
        c.px(16, 5, g_sp); c.px(15, 6, g_sp); c.px(17, 6, g_hi); c.px(16, 7, r_dk)
        c.px(16, 6, g_w)
        # Festive tiny jade-and-gold Mid-Autumn paper tassels fluttering cleanly below side rim!
        c.px(9, 11, jd); c.px(8, 12, jd); c.px(8, 13, g_hi)
        c.px(23, 11, jd); c.px(24, 12, g_md)
        return c.outlined(INK)

    if idx == 4:
        # 4: santa_cap — Cozy plush crimson Santa hat flopping gently left w/ fluffy white fur rim & pom-pom!
        r_sp = hx("#ff8085")
        r_hi = hx("#eb2f3b")
        r_md = hx("#b81828")
        r_dk = hx("#780e1c")
        f_w = hx("#ffffff")
        f_hi = hx("#eef3fa")
        f_md = hx("#c7d4e3")
        f_dk = hx("#8f9fb5")

        # Main plush domed velvet crimson cone sweeping up and curving softly LEFT!
        c.poly([(10, 11), (11, 5), (16, 2), (21, 5), (22, 11)], r_md)
        c.ellipse_shaded(16.0, 6.4, 5.6, 4.1, r_hi, r_md, r_dk, spec=r_sp, lx=-0.35, ly=-0.75)
        # Floppy bent crimson tail cascading down-left over side toward pom-pom!
        c.poly([(14, 3), (8, 4), (5, 8), (6, 11), (9, 10), (11, 7)], r_md)
        c.line(13, 3, 7, 5, r_hi)
        c.hline(12, 15, 3, r_sp)
        c.line(6, 7, 6, 10, r_hi)
        # Soft plush fabric fold crease shadow at the bend!
        c.line(10, 7, 13, 6, r_dk)
        c.line(18, 6, 21, 10, r_dk)

        # Extra-fluffy scalloped snow-white fur cuff trim across forehead (x=8..24, y=10..13)!
        for fx in (10, 13, 16, 19, 22):
            c.ellipse(fx, 11.4, 2.3, 1.8, f_hi)
        c.hline(9, 23, 10, f_w)
        c.hline(9, 23, 12, f_md)
        c.hline(10, 22, 13, f_dk)
        for px_f in (11, 15, 19):
            c.px(px_f, 11, f_w)
            c.px(px_f + 2, 12, f_dk)

        # Big bouncy plush white fur POM-POM bobbing on flopped left tip (x=4..8, y=10..14)!
        c.ellipse_shaded(5.8, 12.2, 2.5, 2.4, f_w, f_hi, f_md, deep=f_dk, lx=-0.3, ly=-0.6)
        c.px(5, 11, f_w); c.px(7, 13, f_dk); c.px(6, 14, f_dk)
        return c.outlined(INK)

    if idx == 5:
        # 5: pumpkin_mask — Cheerful glowing-eye grinning orange Halloween jack-o'-lantern helm w/ green stem!
        p_sp = hx("#ffd278")
        p_hi = hx("#ff9129")
        p_md = hx("#e05912")
        p_dk = hx("#a1320b")
        p_dp = hx("#5c1808")
        st_hi = hx("#a3e657")
        st_md = hx("#599c2c")
        st_dk = hx("#2d5c1c")
        gl_w = hx("#ffffff")
        gl_hi = hx("#fff475")
        gl_md = hx("#ffaa1c")

        # Curled mossy-green pumpkin stem + tiny playful vine spiral atop crown (y=2..6)!
        c.poly([(14, 6), (15, 3), (18, 2), (19, 3), (17, 6)], st_md)
        c.line(15, 3, 17, 2, st_hi)
        c.px(15, 5, st_hi); c.px(17, 5, st_dk)
        # Cute little curling vine tendril leaf on left of stem!
        c.px(12, 4, st_hi); c.px(13, 5, st_md); c.px(11, 5, st_dk)

        # Big plump round ribbed pumpkin helm covering Mochi's head & ears completely (x=8..24, y=6..19)!
        c.ellipse_shaded(16.0, 12.8, 8.2, 6.7, p_hi, p_md, p_dk, spec=p_sp, deep=p_dp, lx=-0.3, ly=-0.65)
        # Slight notched pumpkin crown & flat bottom rim at y=19
        c.rect(10, 18, 22, 19, p_dk)
        c.hline(11, 21, 19, p_dp)
        # Iconic curved vertical gourd rib grooves!
        for rx_c in (11, 16, 21):
            for y in range(7, 19):
                bend = int(round(math.sin((y - 6) / 13.0 * math.pi) * ( -1.0 if rx_c < 16 else (1.0 if rx_c > 16 else 0.0))))
                xx = rx_c + bend
                if c.is_solid(xx, y):
                    c.px(xx, y, p_dk if rx_c <= 16 else p_dp)
                    if rx_c <= 16 and y < 12:
                        c.px_if_solid(xx - 1, y, p_sp if rx_c == 11 else p_hi)
        # Sunny highlight arcs on upper-left ribs
        c.vline(12, 8, 10, p_sp); c.vline(14, 7, 9, p_hi)

        # CHEERFUL GLOWING GOLDEN CARVED TRIANGLE EYES (3/4 right facing like Mochi!)
        # Left carved eye (x=12..14, y=11..13)
        c.hline(12, 14, 13, gl_md); c.hline(12, 14, 12, gl_hi); c.px(13, 11, gl_w)
        c.px(13, 12, gl_w)
        c.px(12, 11, p_dp); c.px(14, 11, p_dp)
        # Right carved eye (x=18..20, y=11..13)
        c.hline(18, 20, 13, gl_md); c.hline(18, 20, 12, gl_hi); c.px(19, 11, gl_w)
        c.px(19, 12, gl_w)
        c.px(18, 11, p_dp); c.px(20, 11, p_dp)
        # Tiny cute glowing carved nose triangle!
        c.px(16, 14, gl_hi)
        # BIG JOYFUL TOOTHY GLOWING JACK-O'-LANTERN GRIN (x=11..21, y=15..17)!
        c.hline(12, 20, 16, gl_w)
        c.hline(13, 19, 17, gl_hi)
        c.px(11, 15, gl_hi); c.px(21, 15, gl_hi)
        c.px(12, 16, gl_hi); c.px(20, 16, gl_hi)
        c.px(13, 17, gl_md); c.px(19, 17, gl_md)
        # Adorable carved jack-o'-lantern square teeth!
        c.px(14, 15, p_dp); c.px(18, 15, p_dp)
        c.px(16, 17, p_dp)
        return c.outlined(INK)

    if idx == 6:
        # 6: reindeer_antlers — Cozy branched chestnut antlers w/ gold jingle-bell & holly leaf!
        an_sp = hx("#e0a66e")
        an_hi = hx("#ad703e")
        an_md = hx("#7a4723")
        an_dk = hx("#472613")
        r_hi = hx("#ff4a56")
        r_md = hx("#c41d2c")
        r_dk = hx("#750f1c")
        hl_hi = hx("#7ce055")
        hl_md = hx("#368a32")
        hl_dk = hx("#1c4f24")
        g_w = hx("#fffde0")
        g_hi = hx("#ffe44d")
        g_md = hx("#d48a14")

        # Cozy knitted festive crimson headband bridging right across crown & ear bases (x=10..22, y=10..12)
        c.rect(10, 10, 22, 12, r_md)
        c.hline(11, 21, 10, r_hi)
        c.hline(10, 22, 12, r_dk)
        # Subtle white/gold knit stitch specks
        for kx in (12, 15, 18, 20):
            c.px(kx, 11, hx("#ffe8cc") if kx % 2 == 0 else r_hi)

        # LEFT BRANCHED REINDEER ANTLER sweeping up-left (x=5..13, y=1..10)!
        c.line(12, 10, 8, 5, an_md, thick=2)
        c.line(11, 9, 8, 5, an_hi)
        c.line(8, 5, 6, 2, an_hi); c.px(6, 2, an_sp)      # Outer main tine
        c.line(9, 5, 10, 2, an_hi); c.px(10, 2, an_sp)    # Inner upper tine
        c.line(9, 7, 5, 6, an_md); c.px(5, 6, an_hi)      # Low brow tine
        c.px(12, 10, an_dk); c.px(10, 8, an_dk)

        # RIGHT BRANCHED REINDEER ANTLER sweeping up-right (x=19..27, y=1..10)!
        c.line(20, 10, 24, 5, an_md, thick=2)
        c.line(20, 9, 23, 5, an_hi)
        c.line(24, 5, 26, 2, an_hi); c.px(26, 2, an_sp)    # Outer main tine
        c.line(23, 5, 22, 2, an_hi); c.px(22, 2, an_sp)    # Inner upper tine
        c.line(23, 7, 27, 6, an_md); c.px(27, 6, an_hi)    # Low brow tine
        c.px(20, 10, an_dk); c.px(22, 8, an_dk)

        # Festive HOLLY LEAF CLUSTER & bright crimson berries nestled at center headband!
        for hx_l, hy_l, hcol in [
            (13, 9, hl_hi), (14, 9, hl_md), (13, 10, hl_md), (12, 8, hl_hi),
            (18, 9, hl_hi), (19, 9, hl_md), (19, 10, hl_dk), (20, 8, hl_md),
        ]:
            c.px(hx_l, hy_l, hcol)
        c.px(16, 9, r_hi); c.px(15, 10, r_hi); c.px(17, 10, r_md)
        c.px(16, 9, hx("#ff9ea6"))

        # TINY GLEAMING GOLDEN JINGLE-BELL dangling happily off right antler base!
        c.rect(22, 9, 24, 11, g_hi)
        c.px(22, 9, g_w); c.px(24, 11, g_md); c.px(23, 11, INK_SOFT)  # Bell slot!
        return c.outlined(INK)

    if idx == 7:
        # 7: bubble_diver — Coral Bubble Dome (rimmed aqua-white glass diver sphere w/ specular glint & brass coral collar!)
        gl_w = hx("#ffffff")
        gl_sp = hx("#d9feff")
        gl_hi = hx("#6eeeff")
        gl_md = hx("#24b8db")
        gl_dk = hx("#147699")
        br_sp = hx("#fff2ad")
        br_hi = hx("#ebb942")
        br_md = hx("#b5761d")
        br_dk = hx("#6e4110")
        cr_hi = hx("#ff8fa3")
        cr_md = hx("#e04868")

        cx_d, cy_d, rx_d, ry_d = 16.0, 13.0, 9.0, 8.6
        # Crisp bright-rimmed hollow aqua-white glass bubble ring (strictly transparent interior!)
        for y in range(3, 23):
            for x in range(6, 27):
                nx = (x - cx_d) / rx_d
                ny = (y - cy_d) / ry_d
                d = math.hypot(nx, ny)
                if 0.85 <= d <= 1.02:
                    if nx + ny < -0.55:
                        c.px(x, y, gl_sp if d < 0.94 else gl_hi)
                    elif nx + ny < 0.25:
                        c.px(x, y, gl_hi)
                    elif d > 0.95:
                        c.px(x, y, gl_dk)
                    else:
                        c.px(x, y, gl_md)

        # Gorgeous glossy curved white glass specular reflection arc on upper-left!
        for gx, gy, gcol in [
            (10, 7, gl_w), (11, 6, gl_w), (12, 6, gl_w), (13, 5, gl_sp),
            (9, 8, gl_w), (9, 9, gl_sp), (8, 10, gl_hi),
            (11, 7, gl_sp), (10, 8, gl_sp),
            # Secondary dainty lower-right bounce gleam dot!
            (22, 16, gl_w), (21, 17, gl_sp),
        ]:
            c.px(gx, gy, gcol)

        # Cute brass-and-coral mini diver top air valve cap + rising bubble!
        c.rect(14, 3, 18, 4, br_hi)
        c.hline(14, 17, 3, br_sp); c.px(18, 4, br_md)
        c.px(16, 2, cr_hi)  # Tiny coral gem top valve button!
        # Tiny coral reef pearl ornament tucked at left helmet joint
        c.rect(6, 14, 7, 15, cr_hi); c.px(7, 15, cr_md)

        # Sturdy antique brass & coral diving suit neck ring collar (y=20..21)
        c.rect(9, 20, 23, 21, br_md)
        c.hline(10, 22, 20, br_hi)
        c.hline(10, 14, 20, br_sp)
        c.hline(9, 23, 21, br_dk)
        # Rivet bolts & center glowing aqua-coral pressure clasp!
        for bx in (11, 21):
            c.px(bx, 20, br_sp)
        c.rect(15, 19, 17, 21, br_hi)
        c.px(16, 20, cr_hi); c.px(15, 19, br_sp)

        # Add outer dark #1c1420 outline ONLY on the outside of the dome & collar (keep glass interior clean!)
        arr = c.arr.copy()
        solid = arr[:, :, 3] > 0
        out = arr.copy()
        for y in range(32):
            for x in range(32):
                if solid[y, x]:
                    continue
                nx = (x - cx_d) / rx_d
                ny = (y - cy_d) / ry_d
                d = math.hypot(nx, ny)
                if d >= 0.96 or y >= 19 or y <= 4:
                    for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        xx, yy = x + ox, y + oy
                        if 0 <= xx < 32 and 0 <= yy < 32 and solid[yy, xx]:
                            out[y, x] = INK
                            break
        # Tiny crisp un-outlined floating aqua bubble beside top-right rim!
        out[4, 25] = gl_w; out[4, 26] = gl_hi; out[5, 25] = gl_hi; out[5, 26] = gl_md
        out[2, 27] = gl_sp
        return Image.fromarray(out, mode="RGBA")

    if idx == 8:
        # 8: dragon_horns — Sky Dragon Horns (curved golden-ivory eastern dragon horns + tiny floating golden halo!)
        h_w = hx("#fffff0")
        h_sp = hx("#fff2ad")
        h_hi = hx("#f0bf42")
        h_md = hx("#bf7e1c")
        h_dk = hx("#75450b")
        jd_w = hx("#d1ffea")
        jd_hi = hx("#4cf2a8")
        jd_md = hx("#169c6c")
        cl_h = hx("#e8f0ff")

        # Royal jade-and-gold eastern brow circlet sitting right across forehead/ear bases (x=10..22, y=10..12)
        c.hline(10, 22, 11, h_hi)
        c.hline(10, 22, 12, h_md)
        c.hline(11, 18, 11, h_sp)
        c.px(10, 12, h_dk); c.px(22, 12, h_dk)
        # Radiant jade sky-dragon gem socket centered on brow!
        c.rect(15, 10, 17, 12, h_hi)
        c.px(16, 11, jd_hi); c.px(16, 10, jd_w); c.px(15, 12, jd_md)

        # LEFT GRACEFULLY CURVED EASTERN DRAGON HORN (x=5..13, y=2..10) w/ ivory fork tine!
        c.poly([(13, 11), (10, 9), (7, 6), (6, 2), (8, 3), (10, 6), (13, 9)], h_hi)
        c.line(6, 2, 10, 7, h_w)
        c.line(8, 4, 12, 9, h_sp)
        c.line(10, 9, 13, 11, h_dk)
        # Ringed horn ridges & delicate eastern antler fork tine!
        c.px(8, 6, h_md); c.px(10, 8, h_md)
        c.line(8, 5, 11, 4, h_sp); c.px(11, 3, h_w)

        # RIGHT GRACEFULLY CURVED EASTERN DRAGON HORN (x=19..27, y=2..10) w/ ivory fork tine!
        c.poly([(19, 11), (22, 9), (25, 6), (26, 2), (24, 3), (22, 6), (19, 9)], h_hi)
        c.line(26, 2, 22, 7, h_sp)
        c.line(25, 6, 21, 10, h_md)
        c.line(22, 9, 19, 11, h_dk)
        c.px(24, 6, h_dk); c.px(22, 8, h_dk)
        c.line(24, 5, 21, 4, h_sp); c.px(21, 3, h_w)
        c.px(26, 2, h_w)

        # TINY RADIANT FLOATING GOLDEN HALO RING hovering serenely between the horns (x=13..19, y=2..4)!
        c.hline(14, 18, 2, h_w)
        c.px(13, 3, h_sp); c.px(19, 3, h_hi)
        c.hline(14, 18, 4, h_hi)
        c.px(15, 4, h_sp); c.px(17, 4, h_md)
        return c.outlined(INK)

    if idx == 9:
        # 9: astral_wizard — Starlight Moon Hat (starry midnight-indigo pointed wizard hat curving RIGHT w/ bright crescent moon!)
        i_sp = hx("#6e7ce6")
        i_hi = hx("#434cb5")
        i_md = hx("#262773")
        i_dk = hx("#17154a")
        g_w = hx("#ffffff")
        g_sp = hx("#fff7ad")
        g_hi = hx("#ffd642")
        g_md = hx("#c98512")
        cy = hx("#8ff5ff")

        # Tall cosmic pointed wizard cone sweeping & bending jauntily UP-RIGHT!
        c.poly([(9, 11), (12, 4), (19, 2), (23, 11)], i_md)
        c.poly([(16, 3), (23, 1), (27, 4), (25, 5), (21, 4)], i_md)
        c.line(12, 4, 19, 2, i_hi)
        c.line(19, 2, 24, 2, i_sp)
        c.line(11, 6, 13, 10, i_hi)
        c.px(13, 5, i_sp)
        c.line(20, 5, 22, 10, i_dk)

        # Wide sweeping starry indigo brim lined with gleaming gold trim (x=4..28, y=11..13)!
        c.hline(5, 27, 11, i_hi)
        c.hline(4, 28, 12, i_md)
        c.hline(5, 27, 13, g_md)
        c.hline(6, 19, 13, g_hi)
        c.hline(7, 13, 12, i_sp)

        # Glowing starlight ribbon band around cone base (y=10)
        c.hline(10, 22, 10, g_hi)
        c.hline(11, 16, 10, g_sp)
        c.hline(19, 22, 10, g_md)

        # LARGE BRIGHT GOLDEN CRESCENT MOON emblem pinned on center-left cone (x=14..18, y=5..9)!
        for mx, my, mcol in [
            (16, 5, g_w), (17, 5, g_sp),
            (15, 6, g_w), (14, 7, g_sp),
            (15, 8, g_hi), (16, 9, g_hi), (17, 9, g_md),
            (15, 7, g_hi),
        ]:
            c.px(mx, my, mcol)

        # Tiny glowing cyan & gold constellation stars dotted across hat!
        c.px(11, 8, cy); c.px(20, 7, g_sp); c.px(21, 4, cy); c.px(7, 12, g_sp); c.px(24, 12, cy)
        # Cute dangling silver-gold star charm hanging off bent right hat tip!
        c.px(26, 6, g_md); c.px(26, 7, g_w); c.px(25, 7, g_hi); c.px(27, 7, g_hi); c.px(26, 8, g_sp)
        return c.outlined(INK)

    if idx == 10:
        # 10: pirate_bicorne — Admiral Bicorne (grand gold-trimmed navy pirate hat w/ golden anchor emblem!)
        nv_sp = hx("#5c78b3")
        nv_hi = hx("#395085")
        nv_md = hx("#213057")
        nv_dk = hx("#141c38")
        g_w = hx("#fffde0")
        g_sp = hx("#fff29c")
        g_hi = hx("#ffd642")
        g_md = hx("#c78214")
        g_dk = hx("#804b08")
        r_hi = hx("#ff4a56")
        r_md = hx("#b81b2c")

        # Grand wide upturned crescent Napoleon/Admiral bicorne silhouette (x=2..30, y=3..13)!
        c.poly([
            (3, 10), (7, 6), (12, 4), (16, 3), (20, 4), (25, 6), (29, 10),
            (27, 12), (22, 13), (10, 13), (5, 12),
        ], nv_md)
        # Volumetric crown lighting (brighter upper-left, deeper right & lower fold)
        c.poly([(6, 10), (10, 6), (16, 4), (18, 8), (11, 11)], nv_hi)
        c.line(9, 7, 15, 5, nv_sp)
        c.hline(9, 23, 12, nv_dk)
        c.hline(10, 22, 13, nv_dk)
        # Deep folded wing corner creases
        c.line(4, 10, 8, 12, nv_dk)
        c.line(28, 10, 24, 12, nv_dk)

        # Gleaming thick GOLDEN ADMIRAL BRAID TRIM along ENTIRE sweeping upper crest!
        trim_pts = [
            (3, 9), (4, 8), (5, 7), (6, 6), (7, 6), (8, 5), (9, 5), (10, 4), (11, 4),
            (12, 3), (13, 3), (14, 3), (15, 3), (16, 3), (17, 3), (18, 3), (19, 3), (20, 3),
            (21, 4), (22, 4), (23, 5), (24, 5), (25, 6), (26, 6), (27, 7), (28, 8), (29, 9),
        ]
        for tx, ty_p in trim_pts:
            c.px(tx, ty_p, g_w if 10 <= tx <= 16 else (g_hi if tx < 22 else g_md))
        # Tiny dangling gold tassel tips on bicorne corners!
        c.px(3, 11, g_hi); c.px(29, 11, g_md)

        # Crisp TINY GOLDEN ANCHOR EMBLEM centered on the navy front (x=14..18, y=6..11)!
        c.px(16, 6, g_w)              # Anchor top ring
        c.hline(15, 17, 7, g_sp)      # Anchor crossbar stock
        c.vline(16, 7, 10, g_hi)      # Anchor vertical shank
        c.hline(15, 17, 11, g_md)     # Bottom curved crown
        c.px(14, 10, g_sp); c.px(18, 10, g_hi)  # Left & right upturned flukes!
        c.px(14, 9, g_w); c.px(18, 9, g_md)

        # Cocky tiny crimson admiral cockade rosette & plume peeking on left side!
        c.rect(9, 7, 11, 9, r_md)
        c.px(9, 7, r_hi); c.px(10, 8, g_sp)
        c.px(8, 6, r_hi); c.px(9, 6, g_dk)
        return c.outlined(INK)

    if idx == 11:
        # 11: acorn_beret — Cozy crosshatched woodland oak acorn cap beret w/ tiny sprout leaf!
        w_sp = hx("#e0aa72")
        w_hi = hx("#b87946")
        w_md = hx("#854f2b")
        w_dk = hx("#573018")
        w_dp = hx("#361b0e")
        lf_sp = hx("#d1f779")
        lf_hi = hx("#82cc41")
        lf_md = hx("#43872c")
        lf_dk = hx("#24521f")

        # Chunky woody acorn stem atop crown (x=14..16, y=3..6)
        c.poly([(15, 6), (14, 3), (16, 2), (17, 6)], w_md)
        c.px(14, 3, w_sp); c.px(15, 4, w_hi); c.px(16, 5, w_dk)
        # Adorable fresh spring-green sprout leaf curling off stem to the right!
        c.poly([(17, 4), (19, 2), (22, 3), (20, 5), (17, 5)], lf_hi)
        c.px(19, 2, lf_sp); c.px(18, 3, lf_sp); c.px(21, 3, lf_md); c.px(20, 5, lf_dk)
        c.line(17, 4, 20, 4, lf_md)

        # Plump softly-tilted domed oak acorn cap beret (x=7..25, y=6..13)!
        c.ellipse_shaded(16.0, 9.6, 8.6, 4.1, w_hi, w_md, w_dk, spec=w_sp, deep=w_dp, lx=-0.3, ly=-0.7)
        c.arr[14:, :] = 0
        # Crisp cozy DIAMOND CROSSHATCHED ACORN-SCALE TEXTURE across the entire dome!
        for y in range(6, 11):
            for x in range(8, 25):
                if c.is_solid(x, y):
                    d1 = (x + y) % 4 == 0
                    d2 = (x - y) % 4 == 0
                    if d1 or d2:
                        c.px(x, y, w_dp if (x > 20 or y == 10) else w_dk)
                    elif ((x + y) % 4 == 2) and x < 18 and y < 10:
                        c.px(x, y, w_sp)
        # Thick cozy rolled beret brim cuff lip at y=11..13 (eyes stay bright at y=14..16!)
        c.hline(8, 24, 11, w_hi)
        c.hline(9, 16, 11, w_sp)
        c.hline(8, 24, 12, w_md)
        c.hline(9, 23, 13, w_dp)
        # Subtle brim stitch grooves
        for bx in range(10, 23, 3):
            c.px(bx, 12, w_dk)
        return c.outlined(INK)

    if idx == 12:
        # 12: teacup_hat — Matcha Teacup (dainty white-and-jade ceramic teacup + saucer + steam curl!)
        pc_w = hx("#ffffff")
        pc_hi = hx("#edf4f7")
        pc_md = hx("#bfd1db")
        pc_dk = hx("#839aa8")
        jd_sp = hx("#b8ffd0")
        jd_hi = hx("#5cd68d")
        jd_md = hx("#289962")
        jd_dk = hx("#165c40")
        mt_hi = hx("#b6f261")
        mt_md = hx("#65bf37")
        gd = hx("#f5ca45")

        # Dainty curved porcelain saucer plate resting neatly over ears/crown (x=8..24, y=11..13)!
        c.hline(8, 24, 11, pc_w)
        c.hline(9, 23, 12, pc_md)
        c.hline(11, 21, 13, pc_dk)
        c.px(8, 11, gd); c.px(24, 11, gd)  # Subtle gold-painted saucer rim!
        c.hline(10, 22, 11, jd_hi); c.hline(12, 20, 11, pc_hi)

        # Delicate looping curved teacup handle on RIGHT side (x=20..24, y=6..10)!
        for hx_t, hy_t, col in [
            (21, 6, pc_w), (22, 6, pc_hi), (23, 7, pc_hi),
            (23, 8, pc_md), (22, 9, pc_md), (21, 10, pc_dk),
        ]:
            c.px(hx_t, hy_t, col)

        # Rounded glossy white porcelain teacup body (x=10..21, y=5..11)!
        c.ellipse_shaded(15.5, 8.2, 5.4, 3.6, pc_hi, pc_md, pc_dk, spec=pc_w, lx=-0.4, ly=-0.5)
        c.rect(11, 5, 20, 9, pc_hi)
        c.vline(11, 5, 9, pc_w); c.vline(12, 6, 9, pc_w)
        c.rect(18, 5, 20, 9, pc_md); c.vline(20, 6, 9, pc_dk)
        c.hline(12, 19, 11, pc_dk)
        # Painted jade-emerald ceramic tea band & dainty matcha leaf motif across cup belly!
        c.hline(11, 20, 7, jd_md)
        c.hline(11, 16, 7, jd_hi)
        c.px(12, 7, jd_sp)
        c.px(15, 8, jd_hi); c.px(16, 9, jd_md); c.px(14, 9, jd_dk); c.px(15, 9, gd)
        # Golden rim lip + peek of creamy frothy MATCHA GREEN TEA inside top oval (y=5..6)!
        c.hline(11, 20, 5, gd)
        c.hline(12, 19, 5, mt_hi)
        c.hline(13, 18, 6, mt_md)
        c.px(14, 5, hx("#e8ffbd"))  # Frothy whisked matcha foam!

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        # Delicate un-outlined rising white-silver steam curl floating above matcha cup (strict binary alpha!)
        st_w = hx("#ffffff")
        st_s = hx("#b9ccd6")
        for sx, sy, col in [
            (14, 3, st_w), (13, 2, st_s), (14, 1, st_w),
            (17, 3, st_s), (18, 2, st_w), (17, 1, st_s),
        ]:
            arr[sy, sx] = col
        return Image.fromarray(arr, mode="RGBA")

    if idx == 13:
        # 13: frog_crown — Golden Frog Hood (adorable beaming golden-emerald frog hood w/ big eyes & tiny royal crown!)
        em_sp = hx("#c4ff7a")
        em_hi = hx("#4ee36b")
        em_md = hx("#1da850")
        em_dk = hx("#0f6b3a")
        em_dp = hx("#084027")
        g_w = hx("#ffffff")
        g_sp = hx("#fff9b5")
        g_hi = hx("#ffde42")
        g_md = hx("#db9114")
        g_dk = hx("#8c5208")
        rb = hx("#ff2e51")
        pk = hx("#ff91b0")

        # Cozy royal emerald frog hood wrapping crown, ears & cheeks (matches frog_hood / bee_hood alignment!)
        c.ellipse_shaded(16.0, 13.4, 7.3, 5.2, em_hi, em_md, em_dk, spec=em_sp, deep=em_dp, lx=-0.3, ly=-0.7)
        c.rect(9, 14, 12, 19, em_md)
        c.vline(9, 14, 18, em_hi)
        c.vline(11, 14, 19, g_hi)  # Golden royal inner hood piping trim!
        c.rect(22, 14, 23, 18, em_dk)
        c.vline(22, 14, 18, g_md)
        c.hline(11, 21, 20, em_dp)
        c.hline(12, 20, 19, g_md)

        # Golden crown-piping stripe above face opening + beaming tiny frog smile!
        c.hline(12, 21, 13, g_hi)
        c.hline(13, 17, 13, g_sp)
        c.hline(14, 18, 11, em_sp)
        c.px(15, 12, em_dp); c.px(16, 12, em_dp); c.px(17, 12, em_dp)  # Cute beaming frog brow smile!
        # Big cheerful rosy blush dots on hood cheeks!
        c.rect(10, 11, 11, 11, pk)
        c.rect(21, 11, 22, 11, pk)

        # TWO BIG CUTE BULGING FROG EYES perched wide at left (10.8, 7.6) & right (21.2, 7.6)!
        for ex in (11, 21):
            c.ellipse_shaded(ex, 7.6, 2.7, 2.7, em_hi, em_md, em_dk, spec=em_sp, lx=-0.3, ly=-0.6)
            c.rect(ex - 1, 6, ex + 1, 8, hx("#fffff7"))
            c.px(ex, 7, INK); c.px(ex + 1, 7, INK)
            c.px(ex, 8, INK)
            c.px(ex - 1, 6, g_w)  # Sparkling kawaii eye highlight!
            c.px(ex + 1, 8, g_hi)  # Subtle golden iris glint!

        # GLEAMING TINY ROYAL GOLDEN FROG-PRINCE CROWN perched right between the eyes (x=13..19, y=2..7)!
        c.rect(14, 5, 18, 7, g_hi)
        c.hline(14, 18, 7, g_md)
        c.hline(14, 18, 6, g_hi)
        # 3 crisp royal crown prongs topped w/ gleaming pearl dots!
        c.vline(14, 3, 5, g_hi); c.px(14, 2, g_w)
        c.vline(16, 2, 5, g_sp); c.px(16, 2, g_w)
        c.vline(18, 3, 5, g_md); c.px(18, 2, g_sp)
        c.px(16, 6, rb)  # Tiny ruby crown jewel!

        # Open face cutout so BOTH Mochi's cute eyes, nose & ':3' smile shine cleanly!
        for y in range(14, 20):
            for x in range(12, 22):
                c.erase(x, y)
        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        arr[14:19, 13:22] = TRANSPARENT
        return Image.fromarray(arr, mode="RGBA")

    return c.outlined(INK)


def build_hats_sheet_3() -> Image.Image:
    """448 x 32 (14 cols x 1 row of 32x32) crisp dark-outlined Sprint 17 seasonal/Tết hats."""
    sheet = Image.new("RGBA", (448, 32), TRANSPARENT)
    for col in range(14):
        paste_frame(sheet, draw_hat3_frame(col), col, 0, 32, 32)
    return enforce_binary_alpha(sheet)


# =============================================================================
# 3. WEAPONS SHEET 3 — 192 x 32 (6 cols x 1 row of 32x32, exact paw anchor)
# Right paw grip center: x=20..22, y=23..26, sweeping diagonally up-right!
# =============================================================================
def draw_weapon3_frame(idx: int) -> Image.Image:
    c = PixelCanvas(32, 32)

    if idx == 0:
        # 0: li_xi_fan — Tết Lì Xì Fan (crimson-and-gold lucky envelope folding fan w/ gold tassel!)
        r_sp = hx("#ff8085")
        r_hi = hx("#eb2a37")
        r_md = hx("#b81424")
        r_dk = hx("#730a18")
        g_w = hx("#fffee0")
        g_sp = hx("#fff29c")
        g_hi = hx("#ffda42")
        g_md = hx("#d18812")
        g_dk = hx("#854c08")
        wd = hx("#52261e")

        # Festive dangling gold-and-crimson lucky silk tassel below paw pivot (x=19..21, y=25..29)!
        c.px(20, 26, g_hi)
        c.px(20, 27, r_hi); c.px(19, 28, g_hi); c.px(20, 28, r_hi); c.px(21, 28, g_md)
        c.px(19, 29, g_md); c.px(20, 29, r_md); c.px(21, 29, g_dk)

        # Broad unfolded pleated crimson-and-gold folding fan arc fanning up-right from (21, 24)!
        for y in range(11, 26):
            for x in range(19, 31):
                dx_f = x - 21.0
                dy_f = y - 24.0
                r = math.hypot(dx_f, dy_f)
                ang = math.atan2(dy_f, dx_f)
                if 2.2 <= r <= 11.2 and -1.62 <= ang <= -0.06:
                    if r >= 9.9:
                        col = g_w if ang < -1.1 else (g_hi if ang < -0.5 else g_md)  # Gleaming gold rim!
                    elif r <= 4.1:
                        rib = int(round((ang + 1.7) * 6.5)) % 2
                        col = g_hi if rib == 0 else wd  # Gilded bamboo inner spokes!
                    else:
                        pleat = int(round((ang + 1.7) * 8.5)) % 2
                        if r > 7.8:
                            col = r_sp if (pleat == 0 and ang < -0.8) else (r_hi if pleat == 0 else r_md)
                        else:
                            col = r_hi if pleat == 0 else r_dk
                    c.px(x, y, col)

        # Painted lucky GOLDEN LÌ XÌ DIAMOND MEDALLION & mini apricot blossom across open red face!
        for ox, oy, mcol in [
            (0, -2, g_w), (-1, -1, g_sp), (0, -1, g_hi), (1, -1, g_hi),
            (-2, 0, g_sp), (-1, 0, g_hi), (0, 0, r_md), (1, 0, g_hi), (2, 0, g_md),
            (-1, 1, g_hi), (0, 1, g_hi), (1, 1, g_md), (0, 2, g_md),
        ]:
            c.px(26 + ox, 18 + oy, mcol)
        c.px(26, 18, g_w)  # Tiny lucky coin sparkle inside diamond!
        # Subtle gold accent dots along fan folds
        c.px(22, 16, g_sp); c.px(29, 22, g_hi)
        # Lacquered handle pivot rivet held at Mochi's right paw (21, 24)
        c.rect(20, 23, 22, 25, wd)
        c.px(21, 24, g_w)
        return c.outlined(INK)

    if idx == 1:
        # 1: star_staff — Star Lantern Staff (wooden wand topped w/ glowing 5-point red-gold Mid-Autumn star!)
        w_hi = hx("#cf9155")
        w_md = hx("#91582d")
        w_dk = hx("#522d16")
        r_hi = hx("#ff3b45")
        r_md = hx("#cc1929")
        r_dk = hx("#800f1e")
        g_w = hx("#ffffff")
        g_sp = hx("#fff9b5")
        g_hi = hx("#ffde42")
        g_md = hx("#d98b14")

        # Turned warm wooden lantern wand shaft held at right paw (19, 27) -> (25, 15)
        c.line(19, 27, 25, 15, w_md, thick=2)
        c.line(19, 26, 24, 15, w_hi)
        c.line(20, 27, 25, 16, w_dk)
        c.px(19, 27, g_hi)  # Golden butt cap
        # Festive tied red-gold festival ribbon streamers right below star collar!
        c.rect(24, 15, 26, 16, g_hi)
        c.px(23, 17, r_hi); c.px(22, 18, r_hi); c.px(22, 19, r_md)
        c.px(26, 17, r_md); c.px(27, 18, g_hi)

        # Glowing 5-POINT MID-AUTUMN STAR LANTERN centered safely at (25.5, 10.2) — tips strictly inside x=21..30!
        cx_s, cy_s = 25.5, 10.2
        # Delicate gold circular bamboo halo ring touching the star points!
        for y in range(5, 16):
            for x in range(21, 31):
                r = math.hypot(x - cx_s, y - cy_s)
                if 4.0 <= r <= 4.65:
                    c.px(x, y, g_sp if y < 10 else g_md)
        # Vivid red cellophane 5-point star + crisp golden bamboo tips!
        pts_o = star_points(cx_s, cy_s, 4.4, 1.7, 5, -90.0)
        c.poly(pts_o, r_md)
        for tx, ty_p in [(25, 6), (26, 6), (21, 9), (30, 9), (23, 14), (28, 14)]:
            c.line(25, 10, tx, ty_p, r_hi)
            c.px(tx, ty_p, g_sp if ty_p <= 9 else g_hi)
        # Crisp concave indentation pixels so 5 points pop inside the gold ring!
        for vx, vy in [(23, 8), (28, 8), (23, 11), (28, 11), (26, 13)]:
            c.erase(vx, vy)
        # Bright glowing warm inner candle core!
        c.rect(25, 9, 26, 11, g_hi)
        c.px(25, 10, g_w); c.px(26, 10, g_sp); c.px(25, 9, g_sp)

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        arr[4, 21] = g_w; arr[4, 29] = g_sp; arr[14, 30] = g_hi
        return Image.fromarray(arr, mode="RGBA")

    if idx == 2:
        # 2: candy_cane — Candy Cane Club (festive striped crimson-and-white hooked peppermint staff!)
        wh_w = hx("#ffffff")
        wh_hi = hx("#edf3fa")
        wh_sh = hx("#b6c6d9")
        r_sp = hx("#ff858e")
        r_hi = hx("#eb2638")
        r_md = hx("#b81425")
        r_dk = hx("#730a18")
        lf_h = hx("#6ee055")
        lf_d = hx("#25702a")

        # Build chunky hooked candy-cane centerline path: paw (20,27) -> straight up-right to (24,10) -> hook arch to (29,12)!
        cane_pts: List[Tuple[float, float]] = []
        # Shaft segment (lifted 1px at y=26 for crisp floor clearance!)
        for i in range(17):
            t = i / 16.0
            cane_pts.append((20.0 + t * 3.8, 25.6 - t * 15.6))
        # Curved semicircular top hook arching right & down!
        for i in range(1, 13):
            ang = math.radians(180.0 - i * 16.5)  # 180 deg (left) -> -18 deg (right-down)
            cane_pts.append((26.6 + 2.8 * math.cos(ang), 10.0 - 3.0 * math.sin(ang)))

        # Paint chunky rounded cross-section with crisp diagonal peppermint stripes!
        for idx_p, (px_f, py_f) in enumerate(cane_pts):
            ix, iy = int(round(px_f)), int(round(py_f))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if abs(dx) + abs(dy) > 1 and idx_p > 16:
                        continue
                    xx, yy = ix + dx, iy + dy
                    if 1 <= xx <= 30 and 1 <= yy <= 30:
                        stripe = ((xx + yy) // 2) % 2 == 0
                        is_spec = (dx == -1 and dy <= 0)
                        is_shade = (dx == 1 or dy == 1)
                        if stripe:
                            col = r_sp if is_spec else (r_dk if (dx == 1 and dy == 1) else (r_md if is_shade else r_hi))
                        else:
                            col = wh_w if (is_spec or (dx == 0 and dy == 0)) else (wh_sh if is_shade else wh_hi)
                        c.px(xx, yy, col)

        # Clean glossy left sugar-glaze rim sheen along shaft
        for sy in range(11, 25, 3):
            sx = int(round(20.0 + (27 - sy) / 17.0 * 3.8)) - 1
            c.px_if_solid(sx, sy, wh_w)
        # Cute tiny green festive holly ribbon bow tied near mid-upper shaft!
        c.px(21, 17, lf_h); c.px(22, 18, lf_d); c.px(24, 17, lf_h); c.px(24, 18, lf_d)
        c.px(23, 18, r_hi); c.px(22, 17, r_sp)
        return c.outlined(INK)

    if idx == 3:
        # 3: frost_popsicle — Frost Popsicle (sparkling cyan frozen sardine-on-a-stick club!)
        sk_hi = hx("#f7e2bc")
        sk_md = hx("#cca46a")
        sk_dk = hx("#876135")
        ic_w = hx("#ffffff")
        ic_sp = hx("#d9feff")
        ic_hi = hx("#7eeafa")
        ic_md = hx("#2eb5e0")
        ic_dk = hx("#166b9c")
        sd_hi = hx("#e8f2fa")
        sd_md = hx("#4e7096")
        sd_dk = hx("#203654")

        # Wooden birch popsicle stick gripped at right paw (19, 27) -> (22, 20)
        c.line(19, 27, 22, 20, sk_md, thick=2)
        c.line(19, 26, 22, 20, sk_hi)
        c.line(20, 27, 23, 21, sk_dk)

        # Tilted chunky rounded rectangular frozen ice-pop block (center axis (23,19) -> (27,9))!
        # Draw oriented box in local (u along axis, v across axis) coordinates for razor-crisp pixel bevels!
        ax, ay = 25.4, 14.0
        ux, uy = 0.34, -0.94  # Pointing up-right
        vx, vy = 0.94, 0.34   # Perpendicular right-down
        for y in range(6, 23):
            for x in range(19, 31):
                dx, dy = x - ax, y - ay
                u = dx * ux + dy * uy
                v = dx * vx + dy * vy
                # Rounded dome top (u > 3.5), slightly chamfered bottom (u < -4.5)
                half_v = 3.55
                if u > 3.2:
                    t_top = (u - 3.2) / 3.4
                    if t_top * t_top + (v / half_v) ** 2 > 1.0:
                        continue
                elif u < -5.8 or abs(v) > half_v:
                    continue
                elif u < -5.0 and abs(v) > 2.7:
                    continue
                # Crystalline faceted frost shading!
                if v < -2.3 or (u > 4.6 and v < 0.8):
                    col = ic_w if (u > 1.0 or v < -2.9) else ic_sp
                elif v < -0.7:
                    col = ic_sp if ((x + y) % 3 == 0) else ic_hi
                elif v < 1.9:
                    col = ic_hi if (u > 0.5 and (x + y) % 2 == 0) else ic_md
                else:
                    col = ic_dk
                c.px(x, y, col)

        # HILARIOUS TINY FROZEN SARDINE encased straight inside the cyan ice block!
        # Head up-right near (27, 11), tail down-left near (24, 17)!
        for fx, fy, fcol in [
            (27, 10, sd_hi), (26, 11, sd_hi), (27, 11, sd_md),
            (25, 12, sd_hi), (26, 12, sd_md), (27, 12, sd_dk),
            (25, 13, sd_hi), (26, 13, sd_md),
            (24, 14, sd_hi), (25, 14, sd_md), (26, 14, sd_dk),
            (24, 15, sd_md), (25, 15, sd_dk),
            # Frozen sardine forked tail fin!
            (23, 16, sd_dk), (25, 16, sd_dk), (23, 17, sd_hi), (25, 17, sd_md),
            # Tiny frozen fish eye!
            (26, 10, INK),
        ]:
            c.px(fx, fy, fcol)
        # Diagonal glass-ice specular glare slicing right across the frozen sardine!
        c.line(23, 11, 25, 9, ic_w)
        c.px(23, 13, ic_sp); c.px(26, 15, ic_sp)
        # Cute little hanging icy melt drip nub at bottom-right corner
        c.px(27, 20, ic_hi); c.px(27, 21, ic_sp)

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        put_sparkle(arr, 21, 7, ic_w, ic_hi)
        arr[12, 30] = ic_w
        return Image.fromarray(arr, mode="RGBA")

    if idx == 4:
        # 4: coral_trident — Coral Trident (turquoise-coral three-pronged pearl reef trident!)
        aq_w = hx("#e8ffff")
        aq_sp = hx("#96fff5")
        aq_hi = hx("#3be0d5")
        aq_md = hx("#179ba6")
        aq_dk = hx("#0d586e")
        cr_sp = hx("#ffd4d9")
        cr_hi = hx("#ff7585")
        cr_md = hx("#db3957")
        cr_dk = hx("#8c1b37")
        pr_w = hx("#ffffff")
        pr_sh = hx("#d4f5ff")

        # Sleek sea-teal pearl-inlaid trident shaft from paw (19, 27) -> fork (25, 15)
        c.line(19, 27, 25, 15, aq_md, thick=2)
        c.line(19, 26, 24, 15, aq_hi)
        c.line(20, 27, 25, 16, aq_dk)
        c.px(19, 27, cr_hi); c.px(21, 23, aq_sp); c.px(23, 19, cr_hi)  # Coral shaft rings!

        # Living branching CORAL-PINK curved crossbar brace (20, 13) .. (29, 17)!
        c.line(20, 13, 25, 15, cr_hi, thick=2)
        c.line(25, 15, 29, 17, cr_md, thick=2)
        c.px(20, 13, cr_sp); c.px(21, 13, cr_sp); c.px(28, 17, cr_dk); c.px(29, 17, cr_dk)

        # THREE RAZOR-CRISP TURQUOISE TRIDENT PRONGS fanning up-right w/ clean air gaps!
        # Left outer barbed prong: (20, 13) -> (22, 7)
        c.line(20, 13, 22, 7, aq_hi)
        c.px(22, 7, aq_w); c.px(21, 8, aq_sp); c.px(21, 11, aq_md)  # Sharp outer barb!
        # Center tall hero spear prong: (25, 14) -> (29, 5)
        c.line(25, 14, 29, 5, aq_hi, thick=2)
        c.line(25, 13, 28, 6, aq_sp)
        c.line(26, 14, 29, 7, aq_md)
        c.px(29, 5, aq_w); c.px(29, 4, aq_w)
        c.px(27, 6, aq_w); c.px(30, 7, aq_dk)  # Dual spearhead barbs!
        # Right outer barbed prong: (28, 16) -> (30, 10)
        c.line(28, 16, 30, 10, aq_md)
        c.px(30, 10, aq_w); c.px(29, 11, aq_hi); c.px(30, 12, aq_dk)

        # GLEAMING IRIDESCENT WHITE PEARL cradled right in the coral fork heart (25, 15)!
        c.rect(24, 14, 26, 16, pr_sh)
        c.px(24, 14, pr_w); c.px(25, 14, pr_w); c.px(25, 15, pr_w)
        c.px(26, 16, aq_md)
        return c.outlined(INK)

    if idx == 5:
        # 5: celestial_blade — Aurelion Sunblade (radiant gleaming golden-ivory sky-palace greatsword!)
        iv_w = hx("#ffffff")
        iv_sp = hx("#fffde6")
        g_sp = hx("#fff59e")
        g_hi = hx("#ffd63b")
        g_md = hx("#e08b14")
        g_dk = hx("#8f4d08")
        sk_w = hx("#e6ffff")
        sk_hi = hx("#52e8ff")
        sk_md = hx("#2368c9")

        # Royal sapphire-and-ivory wrapped hilt at Mochi's right paw (19, 26) -> (22, 22)
        hilt = [(19, 26), (20, 25), (21, 24), (21, 23), (22, 22)]
        for i, (hx_x, hy_y) in enumerate(hilt):
            c.px(hx_x, hy_y, sk_md if i % 2 == 0 else iv_sp)
            c.px(hx_x + 1, hy_y, g_dk if i % 2 == 0 else g_md)
        # Radiant sun-orb golden pommel (lifted 1px above floor line!)
        c.rect(18, 26, 19, 27, g_hi)
        c.px(18, 26, iv_w); c.px(19, 27, g_dk)

        # BROAD HEROIC GOLDEN-IVORY GREATSWORD BLADE sweeping up-right from (22, 21) -> (30, 4)!
        c.poly([(21, 20), (28, 6), (30, 4), (30, 7), (24, 22)], g_hi)
        # Razor-gleaming pure ivory-white outer beveled cutting edges!
        c.line(21, 20, 28, 6, iv_sp)
        c.line(22, 18, 29, 5, iv_w)
        c.line(24, 21, 30, 7, g_md)
        c.line(23, 21, 29, 8, g_hi)
        # Glowing sunlit gold fuller groove down blade spine w/ ivory sun-runes!
        c.line(23, 19, 28, 8, g_md)
        for rx, ry in [(24, 17), (26, 13), (28, 9)]:
            c.px(rx, ry, g_sp)
        c.px(30, 4, iv_w); c.px(29, 5, iv_w); c.px(30, 5, g_sp)

        # GRAND WINGED GOLDEN SUNBURST CROSSGUARD spanning (19, 19) .. (26, 24)!
        c.line(19, 19, 26, 24, g_hi, thick=2)
        c.line(19, 19, 25, 23, g_sp)
        c.line(20, 21, 26, 24, g_dk)
        # Sweeping upturned angelic wing-tips on crossguard!
        c.px(18, 18, iv_w); c.px(19, 18, g_sp)
        c.px(27, 23, g_hi); c.px(27, 24, g_md)
        # Luminous sky-cyan star jewel set in center of sunburst guard!
        c.rect(22, 21, 23, 22, sk_hi)
        c.px(22, 21, sk_w)

        img = c.outlined(INK)
        arr = np.array(img, dtype=np.uint8)
        # Dazzling un-outlined celestial sun-sparkles dancing alongside the greatsword!
        put_sparkle(arr, 24, 7, iv_w, g_sp)
        put_sparkle(arr, 29, 14, iv_w, g_hi)
        arr[2, 29] = iv_w
        return Image.fromarray(arr, mode="RGBA")

    return c.outlined(INK)


def build_weapons_sheet_3() -> Image.Image:
    """192 x 32 (6 cols x 1 row of 32x32) crisp dark-outlined Sprint 17 bonus weapons."""
    sheet = Image.new("RGBA", (192, 32), TRANSPARENT)
    for col in range(6):
        paste_frame(sheet, draw_weapon3_frame(col), col, 0, 32, 32)
    return enforce_binary_alpha(sheet)


# =============================================================================
# QA VALIDATION & CONTACT SHEET PREVIEW
# =============================================================================
def validate_sheet(
    path: Path,
    img: Image.Image,
    exp_w: int,
    exp_h: int,
    fw: int,
    fh: int,
    names: Sequence[str],
    rows: int = 1,
) -> None:
    assert img.mode == "RGBA", f"{path.name}: expected RGBA, got {img.mode}"
    assert img.size == (exp_w, exp_h), f"{path.name}: expected {exp_w}x{exp_h}, got {img.size}"
    arr = np.array(img, dtype=np.uint8)
    alphas = set(np.unique(arr[:, :, 3]).tolist())
    assert alphas.issubset({0, 255}), f"{path.name}: non-binary alpha values found: {sorted(alphas)}"
    cols = exp_w // fw
    assert cols == len(names), f"{path.name}: col count {cols} != {len(names)}"
    for r in range(rows):
        for col in range(cols):
            cell = arr[r * fh : (r + 1) * fh, col * fw : (col + 1) * fw]
            solid = int(np.sum(cell[:, :, 3] == 255))
            assert solid > 10, f"{path.name}: frame ({col},{r}) '{names[col]}' is nearly empty ({solid}px)"
    print(f"  [OK] {path.name}: {exp_w}x{exp_h}, {cols}x{rows} frames of {fw}x{fh}, alpha={sorted(alphas)}")


def make_checker(w: int, h: int, tile: int = 6, c1: RGBA = (232, 224, 206, 255), c2: RGBA = (212, 202, 182, 255)) -> Image.Image:
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    ys, xs = np.indices((h, w))
    mask = ((xs // tile) + (ys // tile)) % 2 == 0
    arr[mask] = c1
    arr[~mask] = c2
    return Image.fromarray(arr, mode="RGBA")


def build_preview(fish: Image.Image, hats: Image.Image, weapons: Image.Image) -> Path:
    """Build artifacts/sprint17_preview.png with:
    - All 16 fish_sheet_3 species (Row 0 & Row 1) at 3x over deep ocean water tiles
    - All 14 hats_sheet_3 composited directly onto Mochi (cats_sheet.png idle frame 0) at 3x + raw row at 2x
    - All 6 weapons_sheet_3 composited directly onto Mochi (idle col 0 + attack col 4 swing) at 3x + raw row at 2x
    """
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    cats_img = Image.open(SPRITES_DIR / "cats_sheet.png").convert("RGBA")
    mochi_idle = cats_img.crop((0, 0, 32, 32))
    mochi_atk = cats_img.crop((4 * 32, 0, 5 * 32, 32))

    # Canvas sizing
    pad = 16
    card_w = 104
    fish_cols_per_row = 8
    w_canvas = max(
        pad * 2 + fish_cols_per_row * card_w + (fish_cols_per_row - 1) * 8,
        pad * 2 + 7 * 116 + 6 * 8,
    )
    h_canvas = 1120
    canvas = Image.new("RGBA", (w_canvas, h_canvas), hx("#1d1624"))
    draw = ImageDraw.Draw(canvas)

    # Header banner
    draw.rectangle([0, 0, w_canvas, 34], fill=hx("#2c2036"))
    draw.text((pad, 10), "SPRINT 17 MEGA-PACK VISUAL QA - fish_sheet_3 (16x2), hats_sheet_3 (14), weapons_sheet_3 (6) on Mochi @ 3x", fill=hx("#ffe885"))

    y_cur = 46

    # --- SECTION 1: FISH SHEET 3 (16 species x 2 poses @ 3x) ---
    draw.text((pad, y_cur), "1. fish_sheet_3.png - 384x32 (16 cols x 2 rows of 24x16) | 3x zoom | Row A (top) & Row B (bottom)", fill=hx("#8ceeff"))
    y_cur += 18
    biome_bg = [
        hx("#1c6378"), hx("#1c6378"), hx("#1c6378"), hx("#1c6378"), hx("#1c6378"), hx("#1c6378"),  # Reef
        hx("#1b3f63"), hx("#1b3f63"), hx("#1b3f63"), hx("#1b3f63"), hx("#1b3f63"),                 # Arctic
        hx("#38212b"), hx("#38212b"), hx("#38212b"), hx("#38212b"), hx("#38212b"),                 # Onsen
    ]
    for i, name in enumerate(FISH_NAMES):
        br = i // fish_cols_per_row
        bc = i % fish_cols_per_row
        bx = pad + bc * (card_w + 8)
        by = y_cur + br * 132
        draw.rectangle([bx, by, bx + card_w - 1, by + 124], fill=biome_bg[i], outline=hx("#4d3c5c"))
        draw.text((bx + 4, by + 3), f"{i}: {name[:13]}", fill=hx("#fff5d6"))
        fa = fish.crop((i * 24, 0, (i + 1) * 24, 16)).resize((72, 48), Image.Resampling.NEAREST)
        fb = fish.crop((i * 24, 16, (i + 1) * 24, 32)).resize((72, 48), Image.Resampling.NEAREST)
        canvas.alpha_composite(fa, (bx + 16, by + 18))
        draw.line([bx + 6, by + 69, bx + card_w - 7, by + 69], fill=hx("#ffffff", 255) if False else hx("#3c556e"))
        canvas.alpha_composite(fb, (bx + 16, by + 72))
        draw.text((bx + 3, by + 36), "A", fill=hx("#b8d9e8"))
        draw.text((bx + 3, by + 90), "B", fill=hx("#b8d9e8"))

    y_cur += 2 * 132 + 12

    # --- SECTION 2: HATS SHEET 3 (14 hats composited on Mochi @ 3x + raw @ 1x corner) ---
    draw.text((pad, y_cur), "2. hats_sheet_3.png - 448x32 (14 x 32x32) | Composited pixel-for-pixel on Mochi (cats_sheet frame 0) @ 3x + raw 1x inset", fill=hx("#ffd478"))
    y_cur += 18
    hat_cols = 7
    h_card_w = 118
    h_card_h = 136
    for i, name in enumerate(HAT_NAMES):
        br = i // hat_cols
        bc = i % hat_cols
        bx = pad + bc * (h_card_w + 8)
        by = y_cur + br * (h_card_h + 8)
        # Cozy meadow-olive card backdrop (exact GardenScene palette!)
        draw.rectangle([bx, by, bx + h_card_w - 1, by + h_card_h - 1], fill=hx("#69873d"), outline=hx("#354723"))
        draw.rectangle([bx + 1, by + 1, bx + h_card_w - 2, by + 16], fill=hx("#2d2233"))
        draw.text((bx + 4, by + 3), f"{i}: {name[:14]}", fill=hx("#fff5d6"))
        # Subtle ground shadow ellipse matching createCatRig
        draw.ellipse([bx + 32, by + 101, bx + 86, by + 115], fill=hx("#3b5225"))
        # Exact pixel-for-pixel composite at 1x, then nearest-neighbor scale 3x!
        hat_cell = hats.crop((i * 32, 0, (i + 1) * 32, 32))
        comp = mochi_idle.copy()
        comp.alpha_composite(hat_cell, (0, 0))
        comp3 = comp.resize((96, 96), Image.Resampling.NEAREST)
        canvas.alpha_composite(comp3, (bx + 11, by + 20))
        # Raw 1x hat inset on tiny warm parchment square in bottom-left
        inset = make_checker(34, 24, tile=4)
        canvas.paste(inset, (bx + 3, by + h_card_h - 27))
        canvas.alpha_composite(hat_cell.crop((0, 0, 32, 24)), (bx + 4, by + h_card_h - 27))

    y_cur += 2 * (h_card_h + 8) + 12

    # --- SECTION 3: WEAPONS SHEET 3 (6 weapons composited on Mochi idle + attack @ 3x) ---
    draw.text((pad, y_cur), "3. weapons_sheet_3.png - 192x32 (6 x 32x32) | Composited on Mochi Idle @ 3x + Attack col 4 @ 2x + raw 1x inset", fill=hx("#ffb3c9"))
    y_cur += 18
    w_card_w = 140
    w_card_h = 152
    for i, name in enumerate(WEAPON_NAMES):
        bx = pad + i * (w_card_w + 8)
        by = y_cur
        # Warm sunset castle road backdrop for weapons!
        draw.rectangle([bx, by, bx + w_card_w - 1, by + w_card_h - 1], fill=hx("#8c6449"), outline=hx("#3d2822"))
        draw.rectangle([bx + 1, by + 1, bx + w_card_w - 2, by + 16], fill=hx("#2d2233"))
        draw.text((bx + 4, by + 3), f"{i}: {name[:15]}", fill=hx("#fff5d6"))
        draw.rectangle([bx + 1, by + 112, bx + w_card_w - 2, by + w_card_h - 2], fill=hx("#614334"))
        draw.ellipse([bx + 18, by + 109, bx + 72, by + 122], fill=hx("#3d2820"))

        wep_cell = weapons.crop((i * 32, 0, (i + 1) * 32, 32))
        comp_idle = mochi_idle.copy()
        comp_idle.alpha_composite(wep_cell, (0, 0))
        canvas.alpha_composite(comp_idle.resize((96, 96), Image.Resampling.NEAREST), (bx - 2, by + 26))

        # Raw 2x weapon isolated on parchment box on right side!
        chk = make_checker(40, 64, tile=4)
        canvas.paste(chk, (bx + 94, by + 24))
        wep_crop = wep_cell.crop((14, 0, 32, 32)).resize((36, 64), Image.Resampling.NEAREST)
        canvas.alpha_composite(wep_crop, (bx + 96, by + 24))

        # Mini attack col 4 composite preview bottom-right (weapon offset y=-1 like createCatRig!)
        comp_atk = mochi_atk.copy()
        comp_atk.alpha_composite(wep_cell, (0, 0))
        canvas.alpha_composite(comp_atk.resize((48, 48), Image.Resampling.NEAREST), (bx + 88, by + 96))
        draw.text((bx + 6, by + 132), "Idle 3x", fill=hx("#f2dfc2"))
        draw.text((bx + 96, by + 138), "Atk", fill=hx("#f2dfc2"))

    # --- SECTION 4: FUN COMBO SHOWCASE (Mochi wearing Tết/Seasonal hat + weapon pairs @ 3x!) ---
    y_cur += w_card_h + 14
    draw.text((pad, y_cur), "4. Bonus Combo Sanity Check - createCatRig Layer Order [body -> weapon -> hat] @ 3x", fill=hx("#b8ffaa"))
    y_cur += 18
    combos = [
        (0, 0, "Non La + Li Xi"),
        (1, 0, "Khan Dong + Li Xi"),
        (2, 0, "Tet Crown + Li Xi"),
        (3, 1, "Den Sao + Staff"),
        (4, 2, "Santa + Candy"),
        (7, 4, "Diver + Trident"),
        (8, 5, "Dragon + Sunblade"),
    ]
    for k, (hi, wi, label) in enumerate(combos):
        bx = pad + k * 124
        by = y_cur
        draw.rectangle([bx, by, bx + 116, by + 124], fill=hx("#4d6940"), outline=hx("#263620"))
        draw.text((bx + 4, by + 3), label, fill=hx("#fff5d6"))
        comp = mochi_idle.copy()
        comp.alpha_composite(weapons.crop((wi * 32, 0, (wi + 1) * 32, 32)), (0, 0))
        comp.alpha_composite(hats.crop((hi * 32, 0, (hi + 1) * 32, 32)), (0, 0))
        canvas.alpha_composite(comp.resize((96, 96), Image.Resampling.NEAREST), (bx + 10, by + 20))

    # Crop unused bottom margin cleanly
    final_h = y_cur + 142
    out_img = canvas.crop((0, 0, w_canvas, final_h)).convert("RGB")
    out_path = ARTIFACTS_DIR / "sprint17_preview.png"
    out_img.save(out_path, optimize=True)
    print(f"  [PREVIEW] Saved {out_path} ({out_img.size[0]}x{out_img.size[1]})")
    return out_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Sprint 17 Mega-Pack Sprite Generator")
    parser.add_argument("--preview", action="store_true", help="Also generate artifacts/sprint17_preview.png")
    args = parser.parse_args()

    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    print("Generating Sprint 17 Mega-Pack sprite sheets...")

    fish = build_fish_sheet_3()
    fish_path = SPRITES_DIR / "fish_sheet_3.png"
    fish.save(fish_path, optimize=True)
    validate_sheet(fish_path, fish, 384, 32, 24, 16, FISH_NAMES, rows=2)

    hats = build_hats_sheet_3()
    hats_path = SPRITES_DIR / "hats_sheet_3.png"
    hats.save(hats_path, optimize=True)
    validate_sheet(hats_path, hats, 448, 32, 32, 32, HAT_NAMES, rows=1)

    weapons = build_weapons_sheet_3()
    weapons_path = SPRITES_DIR / "weapons_sheet_3.png"
    weapons.save(weapons_path, optimize=True)
    validate_sheet(weapons_path, weapons, 192, 32, 32, 32, WEAPON_NAMES, rows=1)

    if args.preview:
        build_preview(fish, hats, weapons)

    print("Done! All 3 sheets verified strictly binary alpha {0, 255}.")


if __name__ == "__main__":
    main()
