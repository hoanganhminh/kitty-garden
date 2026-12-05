#!/usr/bin/env python3
"""
Deterministic 16-bit Pixel-Art Asset Pack Generator for Sprint 24 (GOAL-23):
Photo Studio 2.0 — Stickers & Scrapbook — Kitty Garden: Whiskers & Waves.

Generates:
  1. public/assets/sprites/photo_stickers.png  -- 96 x 96 RGBA (4 cols x 4 rows of 24x24)
  2. artifacts/stickers_pack_preview.png       -- 3x nearest-neighbor labeled preview sheet
                                                  on dark checkerboard + cream Polaroid swatch

Exact photo_stickers.png layout (4 cols x 4 rows of 24x24, centered inside each cell):
  Row 0:
     0: paw      -- pink cat paw print w/ soft toe-beans
     1: heart    -- glossy rose pixel heart w/ white shine
     2: stars    -- sparkling 4-point golden star duo
     3: crown    -- tiny golden Sardine Crown w/ red gem
  Row 1:
     4: sardine  -- smiling Golden Sardine fish
     5: sakura   -- blooming 5-petal pink sakura flower
     6: zzz      -- sleepy floating lavender-cream zZ bubble
     7: bang     -- bright comic crimson-gold ! pop mark
  Row 2:
     8: matcha   -- steaming matcha green teacup
     9: moth     -- glowing pale blue-gold moon moth
    10: camera   -- tiny pixel camera icon w/ sky-blue lens
    11: music    -- cute yellow double music note
  Row 3:
    12: rainbow  -- pastel rainbow arc w/ 2 tiny clouds
    13: lantern  -- warm glowing red-gold Tet paper lantern
    14: yarn     -- cozy knit ball of coral yarn
    15: moon     -- happy golden crescent moon & tiny star

Strict technical guarantees:
  - Deterministic generation (identical SHA-256 on every run)
  - Exact 96x96 RGBA dimensions (4x4 grid of 24x24 cells)
  - Strict binary alpha {0, 255} ONLY (zero semi-transparent pixels)
  - Zero RGB under alpha=0 (transparent pixels strictly (0, 0, 0, 0))
  - Zero opaque pixels on cell borders (x=0, x=23, y=0, y=23)
  - Crisp 1px cardinal #1c1420 outline on 100% of exterior boundary pixels
  - Every sticker balanced & centered within its 24x24 cell

Usage:
  py tools/generate_stickers_pack.py              # generate, verify, and write 3x preview
  py tools/generate_stickers_pack.py --no-preview # generate & verify only
"""

from __future__ import annotations

import argparse
import hashlib
import math
from pathlib import Path
from typing import Mapping, Sequence

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ARTIFACTS_DIR = ROOT / "artifacts"

STICKERS_PATH = SPRITES_DIR / "photo_stickers.png"
PREVIEW_PATH = ARTIFACTS_DIR / "stickers_pack_preview.png"

CELL = 24
COLS = 4
ROWS = 4
SHEET_W = COLS * CELL  # 96
SHEET_H = ROWS * CELL  # 96

RGBA = tuple[int, int, int, int]
TRANSPARENT: RGBA = (0, 0, 0, 0)
INK: RGBA = (28, 20, 32, 255)  # #1c1420 signature Kitty Garden outline

BAYER_4X4 = (
    (0, 8, 2, 10),
    (12, 4, 14, 6),
    (3, 11, 1, 9),
    (15, 7, 13, 5),
)

STICKER_NAMES = [
    "PAW",
    "HEART",
    "STARS",
    "CROWN",
    "SARDINE",
    "SAKURA",
    "ZZZ",
    "BANG",
    "MATCHA",
    "MOTH",
    "CAMERA",
    "MUSIC",
    "RAINBOW",
    "LANTERN",
    "YARN",
    "MOON",
]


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


def new_cell(w: int = CELL, h: int = CELL) -> np.ndarray:
    return np.zeros((h, w, 4), dtype=np.uint8)


def apply_cardinal_outline(arr: np.ndarray, outline: RGBA = INK) -> np.ndarray:
    """Wrap all non-outline opaque pixels with a crisp 1px 4-connected cardinal outline."""
    out = arr.copy()
    alpha = arr[:, :, 3] > 127
    is_ink = (
        alpha
        & (arr[:, :, 0] == outline[0])
        & (arr[:, :, 1] == outline[1])
        & (arr[:, :, 2] == outline[2])
    )
    fg = alpha & (~is_ink)

    neighbor = np.zeros_like(fg)
    neighbor[1:, :] |= fg[:-1, :]
    neighbor[:-1, :] |= fg[1:, :]
    neighbor[:, 1:] |= fg[:, :-1]
    neighbor[:, :-1] |= fg[:, 1:]

    border = neighbor & (~alpha)
    out[border] = outline

    empty = out[:, :, 3] <= 127
    out[empty] = TRANSPARENT
    out[~empty, 3] = 255
    return out


def finalize_sticker(
    canvas: np.ndarray,
    name: str,
    dx_nudge: int = 0,
    dy_nudge: int = 0,
) -> np.ndarray:
    """Apply 1px #1c1420 cardinal outline on padded buffer and center inside 24x24 cell."""
    h, w, _ = canvas.shape
    padded = np.zeros((h + 2, w + 2, 4), dtype=np.uint8)
    padded[1 : h + 1, 1 : w + 1] = canvas
    outlined = apply_cardinal_outline(padded, INK)

    ys, xs = np.where(outlined[:, :, 3] > 127)
    assert len(xs) > 0, f"Sticker {name} is empty!"
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    crop = outlined[y0 : y1 + 1, x0 : x1 + 1]
    ch, cw, _ = crop.shape
    assert cw <= CELL - 2 and ch <= CELL - 2, (
        f"Sticker {name} outlined size {cw}x{ch} exceeds max interior {CELL - 2}x{CELL - 2}!"
    )

    tx = (CELL - cw) // 2 + dx_nudge
    ty = (CELL - ch) // 2 + dy_nudge
    tx = max(1, min(CELL - 1 - cw, tx))
    ty = max(1, min(CELL - 1 - ch, ty))

    cell = new_cell()
    cell[ty : ty + ch, tx : tx + cw] = crop
    return cell


def paint_grid(
    rows: Sequence[str],
    palette: Mapping[str, RGBA],
    name: str,
    dx_nudge: int = 0,
    dy_nudge: int = 0,
) -> np.ndarray:
    """Parse an ASCII pixel grid into a centered, outlined 24x24 sticker cell."""
    h = len(rows)
    assert h > 0, f"{name}: empty grid"
    w = len(rows[0])
    canvas = np.zeros((h, w, 4), dtype=np.uint8)
    for y, line in enumerate(rows):
        assert len(line) == w, f"{name}: row {y} length {len(line)} != {w}"
        for x, ch in enumerate(line):
            if ch == "." or ch == " ":
                continue
            assert ch in palette, f"{name}: unknown symbol '{ch}' at ({x},{y})"
            canvas[y, x] = palette[ch]
    return finalize_sticker(canvas, name, dx_nudge=dx_nudge, dy_nudge=dy_nudge)


# ---------------------------------------------------------------------------
# 16 Hand-Crafted Cozy 16-Bit Pixel Stickers (24x24 each)
# ---------------------------------------------------------------------------


def make_paw() -> np.ndarray:
    """0: Pink cat paw print w/ soft toe-beans."""
    pal = {
        "k": INK,
        "W": hx("#fff7fa"),  # glossy highlight
        "l": hx("#ffd4e3"),  # soft blush pink
        "p": hx("#ff99bd"),  # sakura pastel pink
        "m": hx("#e86192"),  # juicy rose mid
        "d": hx("#b33767"),  # berry shadow
    }
    # Strictly symmetric 18-wide silhouette (mirror of x is 17-x) with upper-left highlight
    grid = [
        ".....ll....ll.....",
        "....lWpp..lWpp....",
        "....lWpm..lWpm....",
        "....ppmd..ppmd....",
        ".ll..dd....dd..ll.",
        "lWpp..kppppk..lWpp",
        "lWpm.kpllllpk.lWpm",
        "ppmdkpWWlppppkppmd",
        ".dd.kWllppppmk.dd.",
        "....plppppppmm....",
        "...kppppppppmmk...",
        "...kpppppppmmmk...",
        "...kppmmmmmmmmk...",
        "...kpmmmmddmmmk...",
        "....kmddk..kddk...",
        ".....dd......dd...",
    ]
    # Enforce exact left-right symmetry on bottom lobes (cols 4..7 mirror 10..13; 5..6 mirror 11..12)
    grid[14] = "....kmddk.kddmk..."
    grid[15] = ".....dd....dd....."
    return paint_grid(grid, pal, "paw")


def make_heart() -> np.ndarray:
    """1: Glossy rose pixel heart w/ white shine."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # pure specular glint
        "c": hx("#ffccd9"),  # blush halo
        "l": hx("#ff7aa2"),  # bright warm rose-pink
        "r": hx("#f53b70"),  # vibrant rose
        "m": hx("#d11d55"),  # rich crimson-rose
        "d": hx("#8f113c"),  # deep wine shadow
        "b": hx("#ff96b2"),  # soft lower-right bounce rim
    }
    grid = [
        "..clll.....llll..",
        ".ccllrr...lllrrr.",
        "cWWlrrrrklllrrrrm",
        "cWlrrrrrrrrrrrrrm",
        "cWlrrrrrrrrrrrrmd",
        "clrrrrrrrrrrrrrmd",
        "cWrrrrrrrrrrrrmbd",
        ".lrrrrrrrrrrrmbd.",
        ".mrrrrrrrrrrmbbd.",
        "..mrrrrrrrrrmbd..",
        "...mrrrrrrrmbd...",
        "....mrrrrrmmd....",
        ".....mrrrmmd.....",
        "......mmmdd......",
        ".......ddd.......",
    ]
    return paint_grid(grid, pal, "heart")


def make_stars() -> np.ndarray:
    """2: Sparkling 4-point golden star duo + tiny twinkle."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # radiant white core
        "c": hx("#fff7bd"),  # pale butter cream
        "y": hx("#ffe047"),  # sunny gold
        "g": hx("#f5a623"),  # honey amber
        "d": hx("#c46a12"),  # warm bronze edge
    }
    grid = [
        "..............c....",
        "..............y....",
        ".............cWy...",
        ".............yWg...",
        "......c....cyWWWyd.",
        "......y......yWg...",
        ".....cWy.....gyd...",
        ".....cWy......d....",
        "....ccWWy..........",
        "...cyWWWWg.........",
        ".cyWWWWWWWyg.......",
        "cWWWWWWWWWWgd......",
        ".gyWWWWWWygd.......",
        "...gyWWggd.....c...",
        "....gyygd.....cWg..",
        ".....gyd.......d...",
        ".....gd............",
        "......d............",
    ]
    return paint_grid(grid, pal, "stars")


def make_crown() -> np.ndarray:
    """3: Tiny golden Sardine Crown w/ red gem (matches Mochi's canonical crown!)."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # specular glint
        "c": hx("#fff6bd"),  # ivory-gold peak highlight
        "y": hx("#ffe04a"),  # bright gold
        "g": hx("#e89d1c"),  # warm honey gold
        "d": hx("#a35c0e"),  # deep bronze shadow
        "v": hx("#7a1d3a"),  # royal crimson velvet backing
        "V": hx("#4f1228"),  # dark velvet crease
        "R": hx("#ff5978"),  # ruby red gem bright
        "r": hx("#e01b43"),  # ruby red gem mid
        "s": hx("#8f0e2c"),  # ruby red gem shadow
        "A": hx("#b8fff7"),  # aqua side-gem shine
        "a": hx("#3cd6d6"),  # aqua sardine-gem mid
        "t": hx("#1d8a99"),  # aqua side-gem shade
    }
    # 3 sardine-fin vertical golden peaks (matching portrait_mochi_crown.png!),
    # royal velvet cushion behind, central faceted ruby gem + flanking aqua studs!
    grid = [
        "........cc........",
        "........cW........",
        "...c...cyyg...c...",
        "..cWg..cyyg..cWg..",
        "..cygkvcWWgvkygg..",
        "c.cygkvcWWgvkygg.y",
        "yccygkVcyygVkygggd",
        ".ccyyyycyygyyyygg.",
        ".cyyWyykRRkyyyyyg.",
        ".cyAkgyRWWrygAkyg.",
        ".cyatgyRrrrygatyg.",
        ".cgggggksskgggggd.",
        ".kddddddddddddddk.",
        "..yyyyyyyyggggdd..",
        "...ggggddddddddd..",
    ]
    return paint_grid(grid, pal, "crown")


def make_sardine() -> np.ndarray:
    """4: Smiling Golden Sardine fish (facing LEFT, bright twinkle eye & smile)."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # gleam & sparkle
        "c": hx("#fffad1"),  # cream-gold belly / top shine
        "y": hx("#ffdf4d"),  # bright golden scale
        "g": hx("#eba01c"),  # rich honey gold
        "d": hx("#a85c10"),  # bronze dorsal/tail shadow
        "p": hx("#ff8fab"),  # rosy smiling cheek blush
        "f": hx("#ffd06b"),  # translucent golden fin
    }
    # Clean crisp joyful smile, smooth bronze tail transition & bright shiny eye
    grid = [
        ".W......cy.........",
        ".......cyyg........",
        "......cyggdd.....cy",
        "....ccyyyyygg...cyg",
        "..ccWWyyyycyyg.cygd",
        ".cyyyWyyyyyyyydcygd",
        "cyyWkyygyycyyydggd.",
        "cyykkpyygyyyyydggd.",
        "cyyggpyyycygyyggdd.",
        ".ckkccWWccccggdgggd",
        "..ddccccccccgd..ggd",
        ".....dddfffdd....dd",
    ]
    return paint_grid(grid, pal, "sardine")


def make_sakura() -> np.ndarray:
    """5: Blooming 5-petal pink sakura flower with iconic notched petal tips."""
    w, h = 19, 19
    cx, cy = 9.0, 9.3
    canvas = np.zeros((h, w, 4), dtype=np.uint8)

    c_white = hx("#fff8fb")
    c_tip = hx("#ffd6e6")
    c_mid = hx("#ff9ec1")
    c_deep = hx("#eb6798")
    c_core = hx("#c93c74")
    c_crease = hx("#9c2656")
    c_gold_hi = hx("#fff29c")
    c_gold = hx("#ffcf40")
    c_amber = hx("#d98018")

    # 5 petals rotated so top petal points straight up (-pi/2)
    base_angle = -math.pi / 2.0

    for y in range(h):
        for x in range(w):
            dx = x - cx
            dy = y - cy
            r = math.hypot(dx, dy)
            ang = math.atan2(dy, dx) - base_angle
            # Wrap to nearest petal axis (spacing 2*pi/5)
            step = 2.0 * math.pi / 5.0
            rel = ((ang + step * 0.5) % step) - step * 0.5
            # Normalize relative angle in [-1, 1] across a single petal sector
            u = abs(rel) / (step * 0.5)

            # Broad rounded cherry-blossom petal shape with crisp center notch at u ~ 0
            lobe = math.cos(u * math.pi * 0.52) ** 0.55 if u < 0.96 else 0.0
            # Authentic subtle V-notch right at the outer tip of each petal
            notch = 1.65 * math.exp(-((u / 0.22) ** 2))
            max_r = 1.9 + 7.7 * lobe - notch * (1.0 if r > 5.0 else 0.0)

            if r <= max_r and (u < 0.90 or r < 3.6):
                # Subtle upper-left sunlight directional lift
                light = (-dx * 0.03 - dy * 0.03)
                t = (r / 8.8) + light
                if r < 2.1:
                    col = c_core
                elif u > 0.78 and r < 5.6:
                    col = c_crease
                elif t < 0.34:
                    col = c_core
                elif t < 0.55:
                    col = bayer_pick(x, y, (t - 0.34) / 0.21, c_deep, c_mid)
                elif t < 0.78:
                    col = bayer_pick(x, y, (t - 0.55) / 0.23, c_mid, c_tip)
                else:
                    col = bayer_pick(x, y, (t - 0.78) / 0.22, c_tip, c_white)
                canvas[y, x] = col

    # Soft stamen ring + golden heart center
    icx, icy = 9, 9
    stamen_pts = [
        (icx, icy - 2),
        (icx + 2, icy - 1),
        (icx + 1, icy + 2),
        (icx - 1, icy + 2),
        (icx - 2, icy - 1),
    ]
    for sx, sy in stamen_pts:
        canvas[sy, sx] = c_gold_hi if sy <= icy else c_gold
    canvas[icy - 1, icx] = c_core
    canvas[icy + 1, icx] = c_core
    canvas[icy, icx - 1] = c_core
    canvas[icy, icx + 1] = c_core
    canvas[icy, icx] = c_amber
    canvas[icy - 1, icx - 1] = c_gold
    canvas[icy - 1, icx + 1] = c_gold

    # Deepen thin crease line near outer gap between adjacent petals for extra pop
    for k in range(5):
        ga = base_angle + (k + 0.5) * step
        for rr in (2.8, 3.8):
            gx = int(round(cx + math.cos(ga) * rr))
            gy = int(round(cy + math.sin(ga) * rr))
            if 0 <= gx < w and 0 <= gy < h and canvas[gy, gx, 3] > 127:
                canvas[gy, gx] = c_crease

    return finalize_sticker(canvas, "sakura")


def make_zzz() -> np.ndarray:
    """6: Sleepy floating lavender-cream zZ thought bubble."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # snowy cloud highlight
        "c": hx("#faf3ff"),  # dreamy lavender-cream
        "l": hx("#e2d0fa"),  # soft lilac tint
        "m": hx("#bfa2eb"),  # cozy lavender mid
        "s": hx("#9370c9"),  # sleepy plum-lavender bottom shade
        "z": hx("#4a3687"),  # deep indigo zZ ink
        "Z": hx("#6e57b8"),  # soft periwinkle zZ top highlight
        "g": hx("#ffe059"),  # tiny gold dream star
    }
    # Clean crisp dreamy 'z' (lower-left) and 'Z' (upper-right) inside fluffy cloud bubble
    grid = [
        ".....WWWW..WWWW....",
        "...WWccccWWccccW...",
        "..WcccccccccccccW..",
        ".WcccccccZZZZZcccW.",
        "WcccccccccccczccccW",
        "Wccccccccccczcccccl",
        "WccZZZZcccczccccccl",
        "Wccccczccczcccccccl",
        "Wcccczccczzzzzccccl",
        "Wccczcccccccccccclm",
        "lcczzzzccccccccclmm",
        ".lllccccccccccclms.",
        "..mmmllllllllmmms..",
        "....sssmmmmssss....",
        "...................",
        "..WW...............",
        "..cm...............",
        "W..................",
    ]
    return paint_grid(grid, pal, "zzz")


def make_bang() -> np.ndarray:
    """7: Bright comic crimson-gold ! pop mark."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # glossy highlight
        "c": hx("#fff9c7"),  # electric cream-yellow flash
        "y": hx("#ffe045"),  # bright comic gold
        "g": hx("#f79f1f"),  # warm orange-gold burst
        "o": hx("#d96614"),  # burnt tangerine edge
        "P": hx("#ff7a90"),  # coral-pink rim shine
        "r": hx("#f02241"),  # bold comic crimson
        "d": hx("#a30f2b"),  # deep ruby shadow
    }
    grid = [
        "........cc........",
        "..c....cyyg....y..",
        "..cy..cyyyyg..yg..",
        "...cyckkkkkkygg...",
        ".c.cykPWWrrrkyg.y.",
        "ccyyykPWrrrrkyyyyg",
        ".cyyykPWrrrrkyyyg.",
        "..cyykPrrrrdkyyg..",
        "..cyykPrrrrdkyyg..",
        ".cyyykrrrrddkyyyg.",
        "..cyykrrrrddkyyg..",
        "...yyykrrddkyygo..",
        "..cyyykkkkkkyygg..",
        ".cyyyckPWWrrkyyyg.",
        "..gyyykPWrrrkygg..",
        "...gyykrrrddkygo..",
        "....ggkkkkkkggo...",
        "...g...gygg...o...",
    ]
    return paint_grid(grid, pal, "bang")


def make_matcha() -> np.ndarray:
    """8: Steaming matcha green teacup (cozy yunomi w/ frothy jade tea & curling steam)."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # pure steam & highlight
        "s": hx("#e8e4f0"),  # soft cool steam shade
        "e": hx("#faf4e6"),  # warm cream ceramic rim/foot
        "f": hx("#d9ccb4"),  # warm stoneware shadow
        "F": hx("#a8977d"),  # deep clay foot shadow
        "h": hx("#e3fc9f"),  # frothy matcha foam shine
        "M": hx("#96de4e"),  # bright whisked matcha green
        "m": hx("#56ab32"),  # rich ceremonial matcha
        "t": hx("#327024"),  # deep matcha rim shade
        "c": hx("#c4ebbb"),  # celadon glaze highlight
        "g": hx("#7bc47f"),  # pastel matcha teacup glaze
        "G": hx("#4a9459"),  # teacup mid-shadow green
        "D": hx("#2c613e"),  # teacup deep green shadow
    }
    grid = [
        ".....W....W.....",
        "....Ws...Ws.....",
        ".....W....W.....",
        "......W....W....",
        ".....Ws...Ws....",
        "................",
        "....eeeeeeee....",
        "..eeekttttkeee..",
        ".eekttmmmmttkef.",
        ".ekmMMhWWhMMmke.",
        ".eekmmMMMMmmkef.",
        "..eeekkkkkkeef..",
        "..cggcggggGGDD..",
        "..cWgcggggGGDD..",
        "..cggcggccGGDD..",
        "..cgggggGGGGDD..",
        "...gGGGGGGGDD...",
        "...eeeffffFFF...",
        "....eeffffFF....",
    ]
    return paint_grid(grid, pal, "matcha")


def make_moth() -> np.ndarray:
    """9: Glowing pale blue-gold moon moth."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # moonlit white glow
        "i": hx("#e0f8ff"),  # pale ice blue
        "b": hx("#9ae0fc"),  # glowing sky-aqua blue
        "m": hx("#56add9"),  # moonlit cerulean mid
        "d": hx("#2e6c99"),  # twilight blue shadow
        "c": hx("#fff9c7"),  # golden cream highlight
        "y": hx("#ffdb4d"),  # warm moon-gold
        "g": hx("#e0921f"),  # honey amber accent
        "f": hx("#f7ecd0"),  # fuzzy cream moth body
        "s": hx("#c9b086"),  # fuzzy tan body shade
        "p": hx("#ff9eb5"),  # tiny cute cheek tint
    }
    # 20 wide (perfect bilateral symmetry!), 17 tall -> 22x19 outlined
    grid = [
        ".....yy......yy.....",
        "......yc....cy......",
        ".yy.....c..c.....yy.",
        "cWWii....ff....iiWWc",
        "iWWbbii.fkfk.iibbWWi",
        "ibbbWWWiffffiWWWbbbi",
        "ibbbcgybffffbygcbbbi",
        "ibbbgyWbffffbWygbbbi",
        ".mbbbybbffccbbbybbm.",
        "..mmmddmffccmmddmm..",
        "...iibbmmssmmbbii...",
        "..ibWWbbmssmbbWWbi..",
        "..ibbybbmssmbbybbi..",
        "..mmbbbbmssmbbbbmm..",
        "...dmmdm.ss.dmmdm...",
        "...ddm........mdd...",
        "..yd............dy..",
    ]
    return paint_grid(grid, pal, "moth")


def make_camera() -> np.ndarray:
    """10: Tiny pixel camera icon w/ glossy sky-blue lens."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # glass glint & flash
        "s": hx("#f5efe6"),  # warm cream-silver top plate
        "a": hx("#d6ccbe"),  # silver mid bevel
        "g": hx("#9e9286"),  # metal ring shade
        "r": hx("#f54e67"),  # coral-red shutter button
        "y": hx("#ffe059"),  # warm gold flash/stripe
        "t": hx("#6ee0b0"),  # mint Polaroid accent stripe
        "p": hx("#6e4f68"),  # cozy plum-leather body highlight
        "b": hx("#4f364c"),  # plum-leather body mid
        "d": hx("#342236"),  # plum-leather body shadow
        "L": hx("#c4f3ff"),  # sky-blue lens bright
        "l": hx("#56c8f5"),  # vivid sky-blue lens
        "u": hx("#2282c4"),  # deep azure lens
        "n": hx("#154875"),  # lens aperture core
    }
    grid = [
        "......ssssaa......",
        ".rr..ssWWssaa.....",
        "ssssssaaaaaaaasaa.",
        "sWWssssssssasWyaa.",
        "aaaaaaaaaaaasggaa.",
        "kppppppkkkkpppppdk",
        "ppbbbpksssskbbbbdd",
        "prbbbksLLLLskbbbdd",
        "pybbbkLWWlllgbbbdd",
        "ptbbbkLWllnugbbbdd",
        "pbbbbkLlluuugbbbdd",
        "pbbbbkglluuagbbbdd",
        "pddbbdkggggkddddbd",
        ".dddddkkkkkdddddd.",
    ]
    # Trim trailing space/dot to clean 17-wide? Wait lines 2-13 are 18 chars; check line 2..4!
    grid = [
        "......ssssaa......",
        ".rr..ssWWssaa.....",
        "ssssssaaaaaaaassaa",
        "sWWssssssssassWyaa",
        "aaaaaaaaaaaassggaa",
        "kppppppkkkkpppppdk",
        "ppbbbpksssskbbbbdd",
        "prbbbksLLLLskbbbdd",
        "pybbbkLWWlllgbbbdd",
        "ptbbbkLWllnugbbbdd",
        "pbbbbkLlluuugbbbdd",
        "pbbbbkglluuagbbbdd",
        "pddbbdkggggkddddbd",
        ".dddddkkkkkdddddd.",
    ]
    return paint_grid(grid, pal, "camera")


def make_music() -> np.ndarray:
    """11: Cute yellow double music note (double-beamed eighth notes)."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # glossy specular shine
        "c": hx("#fff7bd"),  # soft butter-cream top
        "y": hx("#ffe045"),  # sunny joyful yellow
        "g": hx("#f2a21b"),  # warm honey gold
        "d": hx("#bd680f"),  # deep amber shadow
    }
    grid = [
        ".............ccyy",
        ".........ccyyyyyg",
        ".....ccyyyyyyggdd",
        "....cyygggggdd.yg",
        "....cykddddk...yg",
        "....cyyyyyyy...yg",
        "....cyyggddd...yg",
        "....cyk........yg",
        "....cyk.......cyg",
        "....cyk....ccWyyg",
        "....cyk...cWWyyyg",
        ".ccWyyk...cWyyyyg",
        "cWWyyyg...yyyyggd",
        "cWyyyyg....gggdd.",
        "yyyyggd..........",
        ".gggdd........W..",
    ]
    # Remove isolated bottom-right dot so silhouette stays super iconic, or keep cute beam angle crisp!
    grid = [
        ".............ccyy",
        "..........ccyyyyg",
        ".......ccyyyyyggd",
        "....ccyyyyygggddg",
        "....cyyggdddk..yg",
        "....cy.kccyyyyyyg",
        "....cyyyyyyygggdd",
        "....cyggdddk...yg",
        "....cyg........yg",
        "....cyg....ccWyyg",
        "....cyg...cWWyyyg",
        ".ccWyyg...cWyyyyg",
        "cWWyyyg...yyyyggd",
        "cWyyyyg...ygggdd.",
        "yyyyggd....dddd..",
        ".gggdd...........",
    ]
    # Smooth clean double beam with crisp hollow gap between the two parallel beams!
    grid = [
        "............ccyyg",
        ".........ccyyyygg",
        "......ccyyyyyggdg",
        "....ccyyyygggddyg",
        "....cyggddk....yg",
        "....cyk.....ccyyg",
        "....cyk..ccyyyygg",
        "....cyyyyyygggddg",
        "....cyggddk....yg",
        "....cyg....ccWyyg",
        "....cyg...cWWyyyg",
        ".ccWyyg...cWyyyyg",
        "cWWyyyg...yyyyggd",
        "cWyyyyg...ygggdd.",
        "yyyyggd....ddd...",
        ".gggdd...........",
    ]
    # Remove diagonal 'k' gaps that touch empty inside window so cardinal outline traces cleanly
    grid[4] = "....cygd.......yg"
    grid[5] = "....cyg.....ccyyg"
    grid[6] = "....cyg..ccyyyygg"
    grid[8] = "....cygd.......yg"
    return paint_grid(grid, pal, "music")


def make_rainbow() -> np.ndarray:
    """12: Pastel rainbow arc w/ 2 tiny fluffy clouds."""
    w, h = 20, 14
    canvas = np.zeros((h, w, 4), dtype=np.uint8)
    cx, cy = 9.5, 10.6

    # Pastel sunset-candy rainbow bands (outer -> inner)
    c_pink_hi = hx("#ffb0c5")
    c_pink = hx("#ff82a4")
    c_peach = hx("#ffbe78")
    c_yellow = hx("#ffea78")
    c_mint = hx("#7ce3b3")
    c_sky = hx("#75c8ff")
    c_lav = hx("#bfa6ff")

    for y in range(h):
        for x in range(w):
            if y > 10:
                continue
            r = math.hypot(x - cx, y - cy)
            if 3.6 <= r <= 9.6:
                if r >= 8.3:
                    canvas[y, x] = c_pink_hi if (y <= 3 and x <= 11) else c_pink
                elif r >= 7.1:
                    canvas[y, x] = c_peach
                elif r >= 5.9:
                    canvas[y, x] = c_yellow
                elif r >= 4.7:
                    canvas[y, x] = c_mint
                else:
                    canvas[y, x] = c_sky if r >= 4.0 else c_lav

    # Two tiny puffy clouds sitting neatly over both rainbow feet
    c_w = hx("#ffffff")
    c_c = hx("#f2f6ff")
    c_l = hx("#cddbf5")
    c_s = hx("#9ab0db")

    cloud_shape = [
        "..kk...",
        ".kWWkk.",
        "kWWWWck",
        "kWWccck",
        "kclllsk",
        ".ksssk.",
    ]
    cmap = {"k": INK, "W": c_w, "c": c_c, "l": c_l, "s": c_s}

    def stamp_cloud(ox: int, oy: int, flip: bool = False) -> None:
        for ry, row in enumerate(cloud_shape):
            line = row[::-1] if flip else row
            for rx, ch in enumerate(line):
                if ch == ".":
                    continue
                px, py = ox + rx, oy + ry
                if 0 <= px < w and 0 <= py < h:
                    # Only paint internal 'k' where it sits on rainbow pixels; outer outline is added automatically!
                    if ch == "k":
                        if canvas[py, px, 3] > 127:
                            canvas[py, px] = INK
                    else:
                        canvas[py, px] = cmap[ch]

    stamp_cloud(0, 8, flip=False)
    stamp_cloud(13, 8, flip=True)

    return finalize_sticker(canvas, "rainbow")


def make_lantern() -> np.ndarray:
    """13: Warm glowing red-gold Tet paper lantern."""
    w, h = 15, 20
    canvas = np.zeros((h, w, 4), dtype=np.uint8)
    cx = 7.0
    cy = 8.0

    # Gold & lacquer collar palette
    g_hi = hx("#fff7bd")
    g_mid = hx("#ffcf40")
    g_amb = hx("#d98316")
    g_dk = hx("#8f470c")
    lacq = hx("#3b1520")

    # Radiant red-to-gold lantern silk ramp (vibrant ruby -> lucky crimson -> glow orange -> gold -> cream)
    r_deep = hx("#8c1129")
    r_dark = hx("#c41b33")
    r_mid = hx("#f23343")
    r_glow = hx("#ff6e3d")
    y_glow = hx("#ffc23d")
    y_core = hx("#fff4ad")
    w_core = hx("#ffffe6")

    # Tiny hanging gold loop at top (y=0)
    canvas[0, 6] = g_hi
    canvas[0, 7] = g_mid
    canvas[0, 8] = g_amb

    # Plump ribbed oval lantern body (y=3..13, half-w=7.2, half-h=5.4)
    for y in range(3, 14):
        for x in range(w):
            nx = (x - cx) / 7.2
            ny = (y - cy) / 5.4
            d2 = nx * nx + ny * ny
            if d2 <= 1.0:
                # Warm glowing heart slightly above-center
                gnx = (x - cx) / 4.2
                gny = (y - (cy + 0.1)) / 3.8
                glow = max(0.0, 1.0 - math.hypot(gnx, gny))
                # Vertical curved silk ribs at |nx| ~ 0.36 and 0.72
                rib_pos = abs(nx) / max(0.35, math.sqrt(max(0.0, 1.0 - ny * ny * 0.75)))
                is_rib = abs(rib_pos - 0.38) < 0.085 or abs(rib_pos - 0.74) < 0.085

                # Combine radial warmth + edge depth + top-left lift
                lum = glow * 0.85 + (1.0 - math.sqrt(d2)) * 0.25 - ny * 0.08 - nx * 0.05
                if is_rib:
                    lum -= 0.22

                ramp = (r_deep, r_dark, r_mid, r_glow, y_glow, y_core, w_core)
                canvas[y, x] = bayer_ramp(x, y, max(0.0, min(1.0, lum)), ramp)

    # Ornate golden top cap (y=1..2)
    for x in range(4, 11):
        canvas[1, x] = g_hi if x <= 6 else (g_mid if x <= 8 else g_amb)
        canvas[2, x] = lacq if x in (5, 7, 9) else g_dk
    canvas[2, 4] = g_mid
    canvas[2, 10] = g_dk
    # Crisp 1px gold trim line on top collar corner
    canvas[3, 4] = g_amb
    canvas[3, 10] = g_dk

    # Ornate golden bottom cap (y=14..15)
    for x in range(4, 11):
        canvas[14, x] = lacq if x in (5, 7, 9) else g_amb
        canvas[15, x] = g_hi if x <= 5 else (g_mid if x <= 8 else g_dk)
    canvas[14, 4] = g_mid
    canvas[14, 10] = g_dk

    # Golden knot bead (y=16)
    canvas[16, 6] = g_hi
    canvas[16, 7] = g_mid
    canvas[16, 8] = g_amb

    # Flowing red-and-gold silk tassel (y=17..19)
    canvas[17, 6] = r_mid
    canvas[17, 7] = g_mid
    canvas[17, 8] = r_dark
    canvas[18, 5] = r_mid
    canvas[18, 6] = r_glow
    canvas[18, 7] = g_hi
    canvas[18, 8] = r_mid
    canvas[18, 9] = r_dark
    canvas[19, 5] = r_dark
    canvas[19, 6] = r_mid
    canvas[19, 7] = g_amb
    canvas[19, 8] = r_dark

    return finalize_sticker(canvas, "lantern")


def make_yarn() -> np.ndarray:
    """14: Cozy knit ball of coral yarn w/ playful curly loose tail."""
    pal = {
        "k": INK,
        "W": hx("#fff2eb"),  # soft yarn highlight
        "l": hx("#ffb5a0"),  # pastel peach-coral
        "c": hx("#f5735e"),  # rich warm coral
        "m": hx("#cf4343"),  # terracotta-rose mid
        "d": hx("#8f222e"),  # cozy berry-coral shadow
        "g": hx("#5e1422"),  # deep thread groove
    }
    grid = [
        "....llllcc........",
        "..lWllggllcc......",
        ".lWllgWllgccc.....",
        ".lllgWllgcgccm....",
        "llggWllgcgcgcmd...",
        "lWgggggccgcgcmd...",
        "lWllclgggmgmmdd...",
        "cllggllcmggdmmd...",
        "cmglllgllcmdggd...",
        ".ggllcmgllggcmd...",
        ".mgllcmgmmcmgdd...",
        "..mmggmmddmggd..cc",
        "...dddmmdddgg..cgc",
        "....ddddddd...cm.c",
        ".........ccmmmcd..",
        "..........dddd....",
    ]
    # Make thread strand sweep super readable & cozy with an adorable looping tail!
    grid = [
        "....llcccc........",
        "..lWWgllccc.......",
        ".lWWgWWgllccm.....",
        ".llgWWgllgcmd.....",
        "llgWWgllgcgmdd....",
        "lWggllllccgcmd....",
        "lWlgggggggcgmmd...",
        "llcccmgllggcmmd...",
        "ccgmmgllccgcmdd...",
        ".cgmgllccggmddd...",
        ".mggllccmgmmdd....",
        "..gggccmmgmmdd.lc.",
        "...dmmdmddmdd.lgcm",
        "....ddddddddd.cm.m",
        "........clcccmcd..",
        ".........ddmmdd...",
    ]
    return paint_grid(grid, pal, "yarn")


def make_moon() -> np.ndarray:
    """15: Happy golden crescent moon & tiny star."""
    pal = {
        "k": INK,
        "W": hx("#ffffff"),  # pure sparkle highlight
        "c": hx("#fff8c4"),  # pale butter cream
        "y": hx("#ffe047"),  # sunny butter gold
        "g": hx("#f2a31b"),  # warm honey amber
        "d": hx("#b86810"),  # toasted bronze shade
        "p": hx("#ff8ca8"),  # sweet rosy cheek blush
    }
    # Clean smiling crescent moon w/ sweet curved '^' happy eye, rosy blush & gentle smile
    grid = [
        ".......ccyy......",
        ".....ccWWyg......",
        "....cWWyyg.......",
        "...cWyyyg....c...",
        "..cWyyyyg....y...",
        ".cWyyyyg...cyWyg.",
        ".cWyyyyg....gyd..",
        "cWyykyyg.....d...",
        "cWykckyyg........",
        "cWyypyyyg........",
        "cyyyyyykgg.......",
        ".cyyyykygg.......",
        ".cyyyyyygggd...c.",
        "..gyyyyyygggg.cy.",
        "...gyyyyyyyyggyg.",
        "....dgggggggggd..",
        "......ddddddd....",
    ]
    grid[9] = "cWyyppyyg........"
    grid[10] = "cyyyyykkg........"
    grid[11] = ".cyyyyykgg......."
    return paint_grid(grid, pal, "moon")


STICKER_BUILDERS = [
    make_paw,
    make_heart,
    make_stars,
    make_crown,
    make_sardine,
    make_sakura,
    make_zzz,
    make_bang,
    make_matcha,
    make_moth,
    make_camera,
    make_music,
    make_rainbow,
    make_lantern,
    make_yarn,
    make_moon,
]


def build_stickers_sheet() -> np.ndarray:
    sheet = np.zeros((SHEET_H, SHEET_W, 4), dtype=np.uint8)
    assert len(STICKER_BUILDERS) == COLS * ROWS
    for idx, fn in enumerate(STICKER_BUILDERS):
        r, c = divmod(idx, COLS)
        cell = fn()
        sheet[r * CELL : (r + 1) * CELL, c * CELL : (c + 1) * CELL] = cell
    return sheet


# ---------------------------------------------------------------------------
# Strict Automated Technical Verification
# ---------------------------------------------------------------------------


def verify_sheet(sheet: np.ndarray) -> None:
    assert sheet.shape == (SHEET_H, SHEET_W, 4), f"Expected {(SHEET_H, SHEET_W, 4)}, got {sheet.shape}"
    assert sheet.dtype == np.uint8, f"Expected uint8, got {sheet.dtype}"

    # 1. Strict binary alpha {0, 255}
    unique_alpha = set(int(v) for v in np.unique(sheet[:, :, 3]))
    assert unique_alpha <= {0, 255}, f"Non-binary alpha values found: {unique_alpha}"

    # 2. Zero RGB under alpha == 0
    trans = sheet[:, :, 3] == 0
    assert np.all(sheet[trans, :3] == 0), "Non-zero RGB found under alpha=0!"

    # 3. Per-cell assertions: non-empty, empty cell borders, 100% #1c1420 exterior outline, centered
    for idx, name in enumerate(STICKER_NAMES):
        r, c = divmod(idx, COLS)
        cell = sheet[r * CELL : (r + 1) * CELL, c * CELL : (c + 1) * CELL]
        alpha = cell[:, :, 3] == 255
        assert np.any(alpha), f"Cell {idx} ({name}) is completely empty!"

        # Zero opaque pixels touching border row/col 0 or CELL-1
        assert not np.any(alpha[0, :]), f"Cell {idx} ({name}) touches top border y=0!"
        assert not np.any(alpha[CELL - 1, :]), f"Cell {idx} ({name}) touches bottom border y={CELL - 1}!"
        assert not np.any(alpha[:, 0]), f"Cell {idx} ({name}) touches left border x=0!"
        assert not np.any(alpha[:, CELL - 1]), f"Cell {idx} ({name}) touches right border x={CELL - 1}!"

        # Crisp 1px cardinal #1c1420 outline on 100% of exterior boundary pixels
        trans_nb = np.zeros_like(alpha)
        trans_nb[1:, :] |= ~alpha[:-1, :]
        trans_nb[:-1, :] |= ~alpha[1:, :]
        trans_nb[:, 1:] |= ~alpha[:, :-1]
        trans_nb[:, :-1] |= ~alpha[:, 1:]
        exterior = alpha & trans_nb
        ext_rgb = cell[exterior]
        ink_arr = np.array(INK, dtype=np.uint8)
        bad = ~np.all(ext_rgb == ink_arr, axis=1)
        assert not np.any(bad), (
            f"Cell {idx} ({name}) has {int(bad.sum())} exterior boundary pixels not equal to #1c1420!"
        )

        # Verify centering inside 24x24 (left/right and top/bottom padding differ by at most 2px)
        ys, xs = np.where(alpha)
        pad_l, pad_r = int(xs.min()), (CELL - 1) - int(xs.max())
        pad_t, pad_b = int(ys.min()), (CELL - 1) - int(ys.max())
        assert abs(pad_l - pad_r) <= 2, f"Cell {idx} ({name}) off-center X: pads L={pad_l}, R={pad_r}"
        assert abs(pad_t - pad_b) <= 2, f"Cell {idx} ({name}) off-center Y: pads T={pad_t}, B={pad_b}"


# ---------------------------------------------------------------------------
# Minimal Crisp 3x5 Pixel Bitmap Font & 3x Preview Renderer
# ---------------------------------------------------------------------------

FONT_3X5: dict[str, tuple[str, ...]] = {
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
    "Q": (".#.", "#.#", "#.#", ".##", "..#"),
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
    "3": ("###", "..#", ".##", "..#", "###"),
    "4": ("#.#", "#.#", "###", "..#", "..#"),
    "5": ("###", "#..", "###", "..#", "###"),
    "6": ("###", "#..", "###", "#.#", "###"),
    "7": ("###", "..#", "..#", ".#.", ".#."),
    "8": ("###", "#.#", "###", "#.#", "###"),
    "9": ("###", "#.#", "###", "..#", "###"),
    ":": ("...", ".#.", "...", ".#.", "..."),
    ".": ("...", "...", "...", "...", ".#."),
    "-": ("...", "...", "###", "...", "..."),
    "_": ("...", "...", "...", "...", "###"),
    "+": ("...", ".#.", "###", ".#.", "..."),
    "|": (".#.", ".#.", ".#.", ".#.", ".#."),
    "(": ("..#", ".#.", ".#.", ".#.", "..#"),
    ")": ("#..", ".#.", ".#.", ".#.", "#.."),
    "!": (".#.", ".#.", ".#.", "...", ".#."),
    "/": ("..#", "..#", ".#.", "#..", "#.."),
    "#": ("#.#", "###", "#.#", "###", "#.#"),
    "@": (".##", "#.#", "###", "#..", ".##"),
    ",": ("...", "...", "...", ".#.", "#.."),
    "{": (".##", ".#.", "#..", ".#.", ".##"),
    "}": ("##.", ".#.", "..#", ".#.", "##."),
    " ": ("...", "...", "...", "...", "..."),
}


def draw_text(
    img: np.ndarray,
    x: int,
    y: int,
    text: str,
    color: RGBA,
    scale: int = 2,
) -> None:
    h, w, _ = img.shape
    cx = x
    for ch in text.upper():
        glyph = FONT_3X5.get(ch, FONT_3X5[" "])
        for gy, row in enumerate(glyph):
            for gx, bit in enumerate(row):
                if bit == "#":
                    px0 = cx + gx * scale
                    py0 = y + gy * scale
                    if 0 <= px0 and px0 + scale <= w and 0 <= py0 and py0 + scale <= h:
                        img[py0 : py0 + scale, px0 : px0 + scale] = color
        cx += 4 * scale


def fill_checker(
    img: np.ndarray,
    x: int,
    y: int,
    w: int,
    h: int,
    tile: int = 6,
    c0: RGBA = (42, 36, 52, 255),
    c1: RGBA = (56, 49, 68, 255),
) -> None:
    yy, xx = np.indices((h, w))
    mask = ((xx // tile) + (yy // tile)) % 2 == 0
    patch = img[y : y + h, x : x + w]
    patch[mask] = c0
    patch[~mask] = c1


def blit_rgba(
    dst: np.ndarray,
    src: np.ndarray,
    x: int,
    y: int,
    scale: int = 1,
) -> None:
    if scale > 1:
        s = np.repeat(np.repeat(src, scale, axis=0), scale, axis=1)
    else:
        s = src
    sh, sw, _ = s.shape
    dh, dw, _ = dst.shape
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(dw, x + sw), min(dh, y + sh)
    if x1 <= x0 or y1 <= y0:
        return
    sx0, sy0 = x0 - x, y0 - y
    sub = s[sy0 : sy0 + (y1 - y0), sx0 : sx0 + (x1 - x0)]
    mask = sub[:, :, 3] > 127
    dst_slice = dst[y0:y1, x0:x1]
    dst_slice[mask] = sub[mask]


def build_polaroid_swatch(sheet: np.ndarray) -> np.ndarray:
    """Build 1x cozy cream Polaroid scrapbook swatch showing all 16 stickers in context."""
    sw, sh = 196, 86
    scene = np.full((sh, sw, 4), hx("#e6d5b8"), dtype=np.uint8)

    # Subtle kraft-parchment dot grain
    for y in range(sh):
        for x in range(sw):
            if (x + y * 3) % 11 == 0 and bayer_t(x, y) > 0.68:
                scene[y, x] = hx("#dbc6a4")
            elif (x * 5 + y) % 13 == 0 and bayer_t(x, y) < 0.25:
                scene[y, x] = hx("#efe1c8")

    # Left Polaroid frame (warm cream paper border + sunset meadow mini-photo)
    def draw_polaroid(px: int, py: int, pw: int, ph: int, photo_h: int, mode: str) -> None:
        # Crisp pixel drop shadow
        scene[py + 2 : py + ph + 2, px + 2 : px + pw + 2] = hx("#bda684")
        # Outer dark frame & cream Polaroid card
        scene[py : py + ph, px : px + pw] = INK
        scene[py + 1 : py + ph - 1, px + 1 : px + pw - 1] = hx("#fff9ed")
        # Slight warm shade along bottom chin of Polaroid
        scene[py + ph - 4 : py + ph - 1, px + 1 : px + pw - 1] = hx("#f2e6cf")

        # Mini inset photo
        ix, iy, iw, ih = px + 5, py + 5, pw - 10, photo_h
        scene[iy - 1 : iy + ih + 1, ix - 1 : ix + iw + 1] = hx("#c9b595")
        sky_ramp = (
            (hx("#4f356b"), hx("#994b78"), hx("#e87b6f"), hx("#ffb878"), hx("#ffe49e"))
            if mode == "sunset"
            else (hx("#1d2b4f"), hx("#2e4a73"), hx("#497599"), hx("#7eb0c2"))
        )
        horizon = int(ih * 0.62)
        for ry in range(ih):
            for rx in range(iw):
                if ry < horizon:
                    scene[iy + ry, ix + rx] = bayer_ramp(rx, ry, ry / max(1, horizon - 1), sky_ramp)
                elif mode == "sunset":
                    grass = (hx("#436b38"), hx("#588a42"), hx("#76ab4d"))
                    scene[iy + ry, ix + rx] = bayer_ramp(rx, ry, (ry - horizon) / max(1, ih - horizon), grass)
                else:
                    water = (hx("#1e3f5c"), hx("#29587a"), hx("#3d7799"))
                    t = (ry - horizon) / max(1, ih - horizon)
                    col = bayer_ramp(rx, ry, t, water)
                    if ry in (horizon + 3, horizon + 8) and (rx % 9 < 3):
                        col = hx("#a8d8e6")
                    scene[iy + ry, ix + rx] = col

    # Card 1: Sunset Garden Polaroid (left)
    draw_polaroid(6, 7, 88, 72, 46, "sunset")
    # Card 2: Pure Cream Scrapbook Polaroid (right) — lets us inspect all light-bg contrast
    draw_polaroid(100, 7, 90, 72, 46, "night")

    # Small cream bottom-margin strip with ALL 16 stickers cleanly displayed across both cards
    # 8 stickers on Card 1 (row on photo + row on cream Polaroid chin/border)
    coords = [
        # On sunset photo & top rim
        (0, 8, 5),
        (1, 30, 5),
        (2, 52, 5),
        (3, 72, 5),
        # On left cream Polaroid chin & lower edge
        (4, 8, 29),
        (5, 30, 29),
        (6, 52, 29),
        (7, 72, 29),
        # Lower cream swatch band on left & right Polaroids
        (8, 10, 54),
        (9, 31, 54),
        (10, 52, 54),
        (11, 72, 54),
        # On right moonlit photo + chin
        (12, 104, 16),
        (13, 126, 14),
        (14, 148, 16),
        (15, 166, 14),
    ]
    # Even better: also stamp stickers 0..3 & 12..15 across the right cream chin? Keep 16 unique stickers uncluttered:
    # Let's arrange 2 crisp 4x2 blocks:
    # Left Polaroid (sunset sky/meadow + cream bottom): stickers 0..7
    # Right Polaroid (night pond + cream bottom): stickers 8..15
    scene_clean = scene.copy()
    coords = [
        # Left card: top 4 overlapping sunset sky/frame, bottom 4 sitting on cream Polaroid chin!
        (0, 6, 8),
        (1, 27, 10),
        (2, 49, 8),
        (3, 70, 10),
        (4, 6, 53),
        (5, 27, 52),
        (6, 49, 52),
        (7, 70, 52),
        # Right card: top 4 overlapping moonlit water/sky, bottom 4 sitting on cream Polaroid chin!
        (8, 101, 8),
        (9, 122, 10),
        (10, 144, 10),
        (11, 166, 8),
        (12, 101, 53),
        (13, 122, 52),
        (14, 144, 53),
        (15, 166, 52),
    ]
    for idx, sx, sy in coords:
        r, c = divmod(idx, COLS)
        cell = sheet[r * CELL : (r + 1) * CELL, c * CELL : (c + 1) * CELL]
        blit_rgba(scene_clean, cell, sx, sy, scale=1)

    return scene_clean


def build_cream_strip(sheet: np.ndarray) -> np.ndarray:
    """Dedicated pure cream Polaroid paper strip showing ALL 16 stickers cleanly side-by-side in 2 rows of 8."""
    w, h = 196, 54
    strip = np.full((h, w, 4), hx("#fff9ed"), dtype=np.uint8)
    strip[0, :] = hx("#cbb896")
    strip[-1, :] = hx("#cbb896")
    strip[:, 0] = hx("#cbb896")
    strip[:, -1] = hx("#cbb896")
    for idx in range(16):
        sr, sc = divmod(idx, COLS)
        cell = sheet[sr * CELL : (sr + 1) * CELL, sc * CELL : (sc + 1) * CELL]
        dr, dc = divmod(idx, 8)
        blit_rgba(strip, cell, 2 + dc * 24, 3 + dr * 24, scale=1)
    return strip


def build_preview(sheet: np.ndarray) -> np.ndarray:
    """Build crisp 3x nearest-neighbor labeled preview sheet on dark checkerboard + cream Polaroid swatch."""
    scale = 3
    w, h = 628, 964
    bg = np.full((h, w, 4), hx("#1c1724"), dtype=np.uint8)

    title_col = hx("#ffe7a8")
    sub_col = hx("#d4c7e3")
    label_col = hx("#f5f0fa")
    grid_col = hx("#594f6e")
    tick_col = hx("#5eead4")

    # Header bar
    bg[0:36, :] = hx("#282033")
    bg[36:38, :] = hx("#5e4b73")
    draw_text(bg, 18, 11, "KITTY GARDEN - SPRINT 24 PHOTO STICKERS PACK (3X)", title_col, scale=2)

    # ---- Section 1: 4x4 Labeled Grid on Dark Checkerboard (3x = 72x72 per cell) ----
    draw_text(bg, 18, 50, "PHOTO_STICKERS.PNG (96X96 | 4X4 @ 24X24 | CENTERED)", sub_col, scale=2)

    gx0, gy0 = 24, 78
    cell_px = CELL * scale  # 72
    gap_x = 14
    gap_y = 26

    for idx, name in enumerate(STICKER_NAMES):
        r, c = divmod(idx, COLS)
        rx = gx0 + c * (cell_px + gap_x)
        ry = gy0 + r * (cell_px + gap_y)

        fill_checker(bg, rx, ry, cell_px, cell_px, tile=6)
        # 1px grid frame
        bg[ry - 1, rx - 1 : rx + cell_px + 1] = grid_col
        bg[ry + cell_px, rx - 1 : rx + cell_px + 1] = grid_col
        bg[ry - 1 : ry + cell_px + 1, rx - 1] = grid_col
        bg[ry - 1 : ry + cell_px + 1, rx + cell_px] = grid_col

        # Center alignment ticks
        mid_x = rx + cell_px // 2
        mid_y = ry + cell_px // 2
        bg[ry - 4 : ry - 1, mid_x] = tick_col
        bg[ry + cell_px + 1 : ry + cell_px + 4, mid_x] = tick_col
        bg[mid_y, rx - 4 : rx - 1] = tick_col
        bg[mid_y, rx + cell_px + 1 : rx + cell_px + 4] = tick_col

        cell = sheet[r * CELL : (r + 1) * CELL, c * CELL : (c + 1) * CELL]
        blit_rgba(bg, cell, rx, ry, scale=scale)

        tag = f"{idx}:{name}"
        tx = rx + (cell_px - len(tag) * 8) // 2
        draw_text(bg, tx, ry + cell_px + 7, tag, label_col, scale=2)

    # Right sidebar: 2x raw + 1x raw stamps
    sx0 = gx0 + COLS * cell_px + (COLS - 1) * gap_x + 36
    draw_text(bg, sx0, gy0, "2X RAW (192X192)", title_col, scale=2)
    ry2 = gy0 + 18
    fill_checker(bg, sx0, ry2, SHEET_W * 2, SHEET_H * 2, tile=8)
    bg[ry2 - 1, sx0 - 1 : sx0 + SHEET_W * 2 + 1] = grid_col
    bg[ry2 + SHEET_H * 2, sx0 - 1 : sx0 + SHEET_W * 2 + 1] = grid_col
    bg[ry2 - 1 : ry2 + SHEET_H * 2 + 1, sx0 - 1] = grid_col
    bg[ry2 - 1 : ry2 + SHEET_H * 2 + 1, sx0 + SHEET_W * 2] = grid_col
    blit_rgba(bg, sheet, sx0, ry2, scale=2)

    ry1 = ry2 + SHEET_H * 2 + 22
    draw_text(bg, sx0, ry1, "1X RAW (96X96)", title_col, scale=2)
    fill_checker(bg, sx0, ry1 + 18, SHEET_W, SHEET_H, tile=4)
    blit_rgba(bg, sheet, sx0, ry1 + 18, scale=1)

    draw_text(bg, sx0, ry1 + 130, "OUTLINE: #1C1420", sub_col, scale=2)
    draw_text(bg, sx0, ry1 + 146, "ALPHA: {0, 255}", tick_col, scale=2)

    # ---- Section 2: Pure Cream Polaroid Paper Swatch (3x) ----
    cy_hdr = gy0 + ROWS * cell_px + (ROWS - 1) * gap_y + 28
    draw_text(bg, 18, cy_hdr, "CREAM POLAROID PAPER SWATCH (3X - ALL 16 STICKERS)", sub_col, scale=2)
    strip = build_cream_strip(sheet)
    sw_s = strip.shape[1] * scale
    sh_s = strip.shape[0] * scale
    cx0 = (w - sw_s) // 2
    cy0 = cy_hdr + 16
    bg[cy0 - 2 : cy0 + sh_s + 2, cx0 - 2 : cx0 + sw_s + 2] = hx("#5e4b73")
    blit_rgba(bg, strip, cx0, cy0, scale=scale)

    # ---- Section 3: Polaroid Scrapbook Context Swatch (3x) ----
    py_hdr = cy0 + sh_s + 18
    draw_text(bg, 18, py_hdr, "SCRAPBOOK POLAROID CONTEXT SWATCH (3X)", sub_col, scale=2)
    polaroid = build_polaroid_swatch(sheet)
    pw_s = polaroid.shape[1] * scale
    ph_s = polaroid.shape[0] * scale
    px0 = (w - pw_s) // 2
    py0 = py_hdr + 16
    bg[py0 - 2 : py0 + ph_s + 2, px0 - 2 : px0 + pw_s + 2] = hx("#5e4b73")
    blit_rgba(bg, polaroid, px0, py0, scale=scale)

    return bg


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:16]


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Sprint 24 Photo Stickers pack.")
    parser.add_argument("--no-preview", action="store_true", help="Skip generating 3x preview image.")
    args = parser.parse_args()

    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    sheet = build_stickers_sheet()

    # Strict technical verification before writing
    verify_sheet(sheet)

    Image.fromarray(sheet, mode="RGBA").save(STICKERS_PATH, optimize=False)

    # Re-read from disk & confirm lossless roundtrip
    disk = np.array(Image.open(STICKERS_PATH).convert("RGBA"))
    assert np.array_equal(disk, sheet), "photo_stickers.png roundtrip mismatch!"

    print(f"[OK] {STICKERS_PATH.relative_to(ROOT)}  {SHEET_W}x{SHEET_H} RGBA  sha256={sha256_file(STICKERS_PATH)}")

    if not args.no_preview:
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        prev = build_preview(sheet)
        Image.fromarray(prev, mode="RGBA").save(PREVIEW_PATH, optimize=False)
        print(f"[OK] {PREVIEW_PATH.relative_to(ROOT)}  {prev.shape[1]}x{prev.shape[0]} RGBA")

    print("[PASS] All dimension, binary alpha, zero-RGB-under-alpha0, border-margin, #1c1420 outline & centering checks passed!")


if __name__ == "__main__":
    main()
