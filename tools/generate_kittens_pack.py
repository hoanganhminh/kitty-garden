#!/usr/bin/env python3
"""
Deterministic 16-bit Pixel-Art Asset Pack Generator for Sprint 23 (GOAL-22):
Kitten Nursery & Evening Sanctuary Festivals — Kitty Garden: Whiskers & Waves.

Generates:
  1. public/assets/sprites/kittens_sheet.png   --  64 x 96 RGBA (4 cols x 6 rows of 16x16)
  2. public/assets/sprites/festival_props.png  -- 128 x 32 RGBA (4 cols x 1 row of 32x32)
  3. artifacts/kittens_pack_preview.png        --  4x nearest-neighbor labeled preview sheet
                                                   on dark checkerboard + grassy meadow swatch

Exact kittens_sheet.png layout (facing RIGHT, bottom #1c1420 grounded at y=14):
  Rows (6 coats):
    0: tuxedo         -- charcoal-navy coat, snowy white chest bib, muzzle, paws & rosy ears
    1: calico         -- warm cream coat w/ ginger & dark espresso patches
    2: tabby          -- golden-brown mackerel tabby w/ darker forehead M-stripe & tail rings
    3: cream          -- soft butter-cream w/ warm caramel spots & tiny pink nose
    4: siamese        -- toasted-tip ivory coat w/ cocoa ears, mask, tail & sky-blue eyes
    5: starry_ginger  -- bright marmalade ginger w/ cream belly & pale gold star dot on cheek/back
  Cols (4 anim frames):
    0: idle           -- plump round sitting kitten, wide bright eyes, tiny tail curled up
    1: hop            -- bouncy joyful mid-hop stride, paws stretched, happy ears
    2: pounce         -- playful crouched wiggle-pounce, tail high up
    3: nap            -- adorable compact curled loaf sleeping w/ closed happy curved eyes

Exact festival_props.png layout (32x32 cells):
    0: milk_bowl      -- pastel-blue ceramic kitten saucer w/ creamy milk & tiny heart (y=29)
    1: sky_lantern    -- glowing amber-gold floating paper sky lantern w/ tassel (centered)
    2: picnic_mat     -- pink-and-cream checkered sakura blanket w/ tea tray & petals (y=29)
    3: dango_stand    -- wooden Mid-Autumn tsukimi dango table w/ tri-color pyramid & pampas (y=29)

Strict technical guarantees:
  - Deterministic generation (identical SHA-256 on every run)
  - Exact RGBA dimensions
  - Strict binary alpha {0, 255} ONLY (zero semi-transparent pixels)
  - Zero RGB under alpha=0 (transparent pixels strictly (0, 0, 0, 0))
  - Zero opaque pixels touching cell borders (x=0, x=max, y=0, y=max)
  - Crisp 1px cardinal #1c1420 outline on 100% of exterior boundary pixels
  - Exact bottom grounding rows (kittens y=14, grounded props y=29)

Usage:
  py tools/generate_kittens_pack.py              # generate, verify, and write 4x preview
  py tools/generate_kittens_pack.py --no-preview # generate & verify only
"""

from __future__ import annotations

import argparse
import hashlib
import math
from pathlib import Path
from typing import Sequence

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
ARTIFACTS_DIR = ROOT / "artifacts"

KITTENS_PATH = SPRITES_DIR / "kittens_sheet.png"
PROPS_PATH = SPRITES_DIR / "festival_props.png"
PREVIEW_PATH = ARTIFACTS_DIR / "kittens_pack_preview.png"

RGBA = tuple[int, int, int, int]
TRANSPARENT: RGBA = (0, 0, 0, 0)
INK: RGBA = (28, 20, 32, 255)  # #1c1420 signature Kitty Garden outline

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


def clamp01(v: float) -> float:
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def apply_cardinal_outline(arr: np.ndarray, outline: RGBA = INK) -> np.ndarray:
    """Wrap all opaque pixels with a crisp 1px 4-connected cardinal outline."""
    h, w, _ = arr.shape
    out = arr.copy()
    alpha = arr[:, :, 3] > 127
    neighbor = np.zeros_like(alpha)
    neighbor[1:, :] |= alpha[:-1, :]
    neighbor[:-1, :] |= alpha[1:, :]
    neighbor[:, 1:] |= alpha[:, :-1]
    neighbor[:, :-1] |= alpha[:, 1:]
    border = neighbor & (~alpha)
    out[border] = outline
    # Enforce zero RGB under alpha=0 and strict binary alpha
    empty = out[:, :, 3] <= 127
    out[empty] = (0, 0, 0, 0)
    out[~empty, 3] = 255
    return out


class PixelCanvas:
    """Crisp integer-grid RGBA pixel canvas enforcing strict binary alpha."""

    def __init__(self, w: int, h: int) -> None:
        self.w = w
        self.h = h
        self.arr = np.zeros((h, w, 4), dtype=np.uint8)

    def px(self, x: int, y: int, c: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            self.arr[y, x] = c if c[3] > 127 else (0, 0, 0, 0)

    def px_if_opaque(self, x: int, y: int, c: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h and self.arr[y, x, 3] > 127:
            self.arr[y, x] = c

    def rect(self, x: int, y: int, w: int, h: int, c: RGBA) -> None:
        x0, y0 = max(0, x), max(0, y)
        x1, y1 = min(self.w, x + w), min(self.h, y + h)
        if x0 < x1 and y0 < y1:
            self.arr[y0:y1, x0:x1] = c if c[3] > 127 else (0, 0, 0, 0)

    def hline(self, x0: int, x1: int, y: int, c: RGBA) -> None:
        if x0 > x1:
            x0, x1 = x1, x0
        self.rect(x0, y, x1 - x0 + 1, 1, c)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, c: RGBA) -> None:
        for y in range(max(0, int(math.floor(cy - ry))), min(self.h, int(math.ceil(cy + ry)) + 1)):
            for x in range(max(0, int(math.floor(cx - rx))), min(self.w, int(math.ceil(cx + rx)) + 1)):
                dx = (x - cx) / rx
                dy = (y - cy) / ry
                if dx * dx + dy * dy <= 1.0:
                    self.arr[y, x] = c

    def outlined(self) -> np.ndarray:
        return apply_cardinal_outline(self.arr, INK)


# ==============================================================================
# 1. KITTENS SHEET (64x96: 4 cols x 6 rows of 16x16, facing RIGHT, grounded y=14)
# ==============================================================================

KITTEN_COLS = ["idle", "hop", "pounce", "nap"]

# Semantic ASCII templates (exact 16x16, interior strictly in x=[2..13], y=[2..13]).
# Cardinal 1px #1c1420 outline wraps around opaque interior so bottom sits strictly at y=14.
#
# Codes:
#   .  transparent
#   L  left (back) ear outer       l  left ear inner pink
#   R  right (front) ear outer     r  right ear inner pink
#   H  coat highlight (top crown/back)
#   M  coat mid (primary body/face)
#   D  coat shadow (lower flank, underside, crease)
#   K  forehead M-stripe / crown mark
#   S  body stripe / spot zone A
#   Z  secondary spot / calico patch B (dark espresso on calico)
#   G  calico patch A (ginger on calico)
#   B  belly / chest bib / muzzle highlight
#   b  belly / muzzle soft shadow
#   P  front paw                   p  rear paw
#   T  tail tip / highlight        t  tail mid / base
#   u  tail ring stripe
#   W  eye bright catchlight/sclera
#   E  eye pupil / closed sleeping eye curve
#   N  tiny nose
#   C  warm cheek blush
#   Q  muzzle zone (white on tuxedo, cocoa mask on siamese, coat/cream on others)
#   X  mask zone around eyes (cocoa on siamese, coat on others)
#   *  pale gold star freckle/mark (starry_ginger only, else coat)

KITTEN_TEMPLATES: dict[str, list[str]] = {
    # Col 0: idle — plump sitting kitten, upright cute ears, wide sparkling eyes, curled tail left
    "idle": [
        "................",  # 00 (border)
        "................",  # 01
        "................",  # 02 (outline top over ears)
        ".....L.....R....",  # 03 ear tips (6px span)
        ".....lHKHKHr....",  # 04 ear bases + forehead stripes
        "....GHKHHKHHZ...",  # 05 crown highlight + patches
        "....GXXWEXWEX...",  # 06 wide bright eyes looking RIGHT
        "..T.GCXWEXWEC...",  # 07 tall wide eyes + rosy cheeks (nose on next or between)
        "..t..DQQNQQb....",  # 08 puffy muzzle + tiny nose
        "..t.HHSMBBBM....",  # 09 plump shoulders + chest bib
        "..u.MMSMBBBZ....",  # 10 round body + stripes + bib
        "..t.DMSMBBBZ....",  # 11 cozy plump hip + bib
        "...tuDDbBBbD....",  # 12 tail root + lower belly shade
        ".....pp.PP.P....",  # 13 grounded paws -> #1c1420 at y=14!
        "................",  # 14 (bottom outline row)
        "................",  # 15 (border)
    ],
    # Col 1: hop — joyful bouncy mid-hop stride, head lifted 1px & forward, front paws outstretched,
    #              rear paw pushing off at y=13 (grounding #1c1420 cleanly at y=14!)
    "hop": [
        "................",  # 00 (border)
        "................",  # 01 (outline top over perked ears!)
        "......L.....R...",  # 02 high happy perked ears
        "......lHKHKHr...",  # 03 crown + stripes
        ".....GHKHHKHHZ..",  # 04 forehead
        ".....GXXWEXWEX..",  # 05 wide joyful sparkling eyes
        ".....GCXENEXEM..",  # 06 happy face + tiny nose tucked between cheeks
        "..T...DQQQQQb...",  # 07 lifted bright muzzle
        "..u..HHSMBBBM...",  # 08 arching body forward
        "...t.MMSMBBBBM..",  # 09 stretched tummy + bib
        "....tDZSMMBBPP..",  # 10 front paws reaching joyously right!
        "....pDDb..P..P..",  # 11 leaping front paw tips lifted in air!
        "....pD..........",  # 12 pushing-off hind leg
        "...pp...........",  # 13 hind toe spring-off -> #1c1420 at y=14!
        "................",  # 14 (bottom outline row)
        "................",  # 15 (border)
    ],
    # Col 2: pounce — playful crouched wiggle-pounce, rump & tail HIGH up, head low & eager!
    "pounce": [
        "................",  # 00 (border)
        "................",  # 01 (outline top over tail tip!)
        "..TT............",  # 02 high curled playful tail tip!
        "..tu............",  # 03 question-mark tail high!
        "..t.............",  # 04 vertical excited tail
        "..u...L.....R...",  # 05 tail + alert ears crouched low
        "..t...lHKHKHr...",  # 06 ear bases + forehead
        "...t.GHKHHKHHZ..",  # 07 low crown
        "..HZZGXXWEXWEX..",  # 08 raised wiggly rump + focused pounce eyes
        "..MSSGCXWEXWEC..",  # 09 curved back + bright eyes
        "..MDZMDQQNQQb...",  # 10 crouched shoulders + nose
        "...DDMbbBBBBM...",  # 11 low tucked belly
        "...pD.b..bPPD...",  # 12 coiled hind leg + crouching front arms
        "...pp....PP.PP..",  # 13 rear & outstretched front paws -> #1c1420 at y=14!
        "................",  # 14 (bottom outline row)
        "................",  # 15 (border)
    ],
    # Col 3: nap — adorable compact curled sleeping loaf w/ closed happy curved eyes!
    "nap": [
        "................",  # 00 (border)
        "................",  # 01
        "................",  # 02
        "................",  # 03
        "................",  # 04
        "................",  # 05
        "................",  # 06 (outline top over curled ears)
        ".......L...R....",  # 07 cozy relaxed ears
        "....HHGlHKHrZ...",  # 08 smooth sleeping back + crown
        "...HGSMHHKHHZM..",  # 09 warm rounded loaf curve + forehead
        "..HMSZMXXEXXEM..",  # 10 soft body + closed happy eyes
        "..MDZZMCEXNXEC..",  # 11 curled flank + rosy cheeks & tiny nose
        "...tTuDDQQQQb...",  # 12 tucked fluffy tail wrapping round + muzzle
        "....ttutbbbbPP..",  # 13 flat cozy bottom + tucked paws -> #1c1420 at y=14!
        "................",  # 14 (bottom outline row)
        "................",  # 15 (border)
    ],
}

# Coat palettes harmonized directly with cats_sheet.png (mochi, sesame, matcha, cloud)
KITTEN_COATS: list[dict] = [
    {
        "name": "tuxedo",
        "hi": hx("#59627a"),       # charcoal-navy highlight (reads clearly vs #1c1420 ink)
        "mid": hx("#393f54"),      # rich charcoal-navy body
        "dark": hx("#25293b"),     # deep slate-navy shadow
        "belly": hx("#fcfbf7"),    # snowy white bib & muzzle
        "belly_sh": hx("#d2d7e3"), # cool soft white shadow
        "paw": hx("#ffffff"),      # crisp white mittens
        "ear_in": hx("#f59eb0"),   # rosy pink inner ears
        "nose": hx("#f7839c"),     # sweet pink nose
        "cheek": hx("#e8899f"),    # rosy cheek blush
        "eye_w": hx("#fffef8"),
        "eye_e": INK,
        "kind": "tuxedo",
    },
    {
        "name": "calico",
        "hi": hx("#fffaf0"),       # crisp snowy-cream highlight
        "mid": hx("#f5ead6"),      # clean warm ivory-cream base (pops against bold patches!)
        "dark": hx("#d4c3a7"),     # soft warm ivory shadow
        "belly": hx("#fffdf7"),    # pure bright cream bib
        "belly_sh": hx("#dfd0b8"),
        "paw": hx("#ffffff"),
        "ear_in": hx("#f59eab"),
        "nose": hx("#f07890"),
        "cheek": hx("#f7b2b5"),
        "eye_w": hx("#fffef8"),
        "eye_e": INK,
        "patch_g_hi": hx("#ff9d3b"),
        "patch_g": hx("#e6721e"),
        "patch_g_dk": hx("#b04712"),
        "patch_e_hi": hx("#634532"),
        "patch_e": hx("#3f2a1d"),
        "patch_e_dk": hx("#2a1b13"),
        "kind": "calico",
    },
    {
        "name": "tabby",
        "hi": hx("#ebb86c"),       # golden-brown warm highlight
        "mid": hx("#c98a40"),      # mackerel tabby golden-brown
        "dark": hx("#945c24"),     # warm chestnut shade
        "stripe": hx("#663914"),   # crisp dark forehead M-stripe & tail rings
        "stripe_lt": hx("#804b1d"),
        "belly": hx("#fcecd2"),    # warm ivory chest/muzzle
        "belly_sh": hx("#dfc095"),
        "paw": hx("#f5dfc0"),
        "ear_in": hx("#f2a6a2"),
        "nose": hx("#e87a7a"),
        "cheek": hx("#e89d79"),
        "eye_w": hx("#fffdf5"),
        "eye_e": INK,
        "kind": "tabby",
    },
    {
        "name": "cream",
        "hi": hx("#fff4bf"),       # soft warm butter-cream highlight
        "mid": hx("#f7d67e"),      # distinct golden butter-cream coat
        "dark": hx("#d4a84e"),     # honey-butter shadow
        "spot_hi": hx("#de9240"),  # warm caramel spot highlight
        "spot": hx("#bf6e26"),     # warm caramel spots
        "spot_dk": hx("#8f4e18"),
        "belly": hx("#fffbe3"),    # soft vanilla cream
        "belly_sh": hx("#e6c982"),
        "paw": hx("#fff8d6"),
        "ear_in": hx("#f7a4b5"),
        "nose": hx("#ff789a"),     # tiny bright pink nose
        "cheek": hx("#f7a6a1"),
        "eye_w": hx("#fffef8"),
        "eye_e": INK,
        "kind": "cream",
    },
    {
        "name": "siamese",
        "hi": hx("#fcf5e8"),       # toasted ivory highlight
        "mid": hx("#ebddc6"),      # warm ivory body
        "dark": hx("#c9b599"),     # soft toasted shadow
        "belly": hx("#fffaf0"),    # pale ivory chest
        "belly_sh": hx("#dfd0b8"),
        "point_hi": hx("#805f4f"), # velvety cocoa highlight
        "point": hx("#5e4236"),    # cocoa ears, mask, tail, paws
        "point_dk": hx("#402b23"), # deep cocoa shade
        "paw": hx("#543a2f"),
        "ear_in": hx("#a17a6c"),   # soft muted rose-cocoa inner ear
        "nose": hx("#3b2620"),     # tiny dark cocoa nose
        "cheek": hx("#8c685a"),    # blended mask edge
        "eye_w": hx("#8be4ff"),    # luminous sky-blue iris!
        "eye_e": hx("#1a4370"),    # deep sapphire pupil!
        "kind": "siamese",
    },
    {
        "name": "starry_ginger",
        "hi": hx("#ffbc57"),       # bright marmalade highlight
        "mid": hx("#ed8328"),      # vibrant marmalade ginger
        "dark": hx("#b84f18"),     # rich tangerine shadow
        "stripe": hx("#cc621b"),   # subtle soft ginger forehead accent
        "belly": hx("#fff1d6"),    # fluffy cream belly & muzzle
        "belly_sh": hx("#ebd0a4"),
        "paw": hx("#fff3db"),
        "ear_in": hx("#f7a1ad"),
        "nose": hx("#f5748c"),
        "cheek": hx("#ffa67d"),
        "star_core": hx("#fffce0"),# gleaming pale gold star dot!
        "star_glow": hx("#ffe270"),# warm soft gold star halo pixel
        "eye_w": hx("#fffef5"),
        "eye_e": INK,
        "kind": "starry_ginger",
    },
]


def render_kitten_cell(coat: dict, frame_name: str) -> np.ndarray:
    """Render one 16x16 kitten cell with coat-specific markings and 1px #1c1420 outline."""
    tmpl = KITTEN_TEMPLATES[frame_name]
    c = PixelCanvas(16, 16)
    kind = coat["kind"]

    for y in range(16):
        row = tmpl[y]
        for x in range(16):
            ch = row[x]
            if ch == ".":
                continue

            col: RGBA = coat["mid"]

            if ch == "L":
                if kind == "calico":
                    col = coat["patch_g"]
                elif kind == "siamese":
                    col = coat["point"]
                elif kind == "cream":
                    col = coat["spot"]
                else:
                    col = coat["hi"]
            elif ch == "R":
                if kind == "calico":
                    col = coat["patch_e"]
                elif kind == "siamese":
                    col = coat["point"]
                else:
                    col = coat["hi"]
            elif ch in ("l", "r"):
                col = coat["ear_in"]
            elif ch == "H":
                col = coat["hi"]
            elif ch == "M":
                col = coat["mid"]
            elif ch == "D":
                col = coat["dark"]
            elif ch == "K":
                if kind == "tabby":
                    col = coat["stripe"]
                elif kind == "starry_ginger":
                    col = coat["stripe"]
                elif kind == "calico":
                    col = coat["patch_g_hi"] if x <= 8 else coat["hi"]
                else:
                    col = coat["hi"]
            elif ch == "S":
                if kind == "tabby":
                    col = coat["stripe"]
                elif kind == "cream":
                    col = coat["spot"]
                elif kind == "calico":
                    col = coat["patch_g"]
                elif kind == "starry_ginger":
                    col = coat["hi"]
                else:
                    col = coat["mid"]
            elif ch == "G":
                if kind == "calico":
                    col = coat["patch_g_hi"] if y <= 5 else coat["patch_g"]
                elif kind == "cream":
                    col = coat["spot_hi"] if y <= 5 else coat["hi"]
                elif kind == "tabby":
                    col = coat["hi"] if y <= 5 else coat["mid"]
                else:
                    col = coat["hi"] if y <= 5 else coat["mid"]
            elif ch == "Z":
                if kind == "calico":
                    col = coat["patch_e"] if y <= 9 else coat["patch_e_dk"]
                elif kind == "cream":
                    col = coat["spot"] if (y >= 9) else coat["mid"]
                elif kind == "tabby":
                    col = coat["stripe_lt"] if y >= 9 else coat["mid"]
                else:
                    col = coat["mid"] if y <= 9 else coat["dark"]
            elif ch == "B":
                col = coat["belly"]
            elif ch == "b":
                col = coat["belly_sh"]
            elif ch in ("P", "p"):
                if kind == "siamese":
                    col = coat["point"] if ch == "P" else coat["point_dk"]
                elif kind == "tuxedo":
                    col = coat["paw"] if ch == "P" else coat["belly_sh"]
                elif kind == "starry_ginger":
                    col = coat["paw"] if ch == "P" else coat["belly_sh"]
                else:
                    col = coat["paw"] if ch == "P" else coat["dark"]
            elif ch == "T":
                if kind == "tuxedo":
                    col = coat["belly"]  # adorable snowy tail tip!
                elif kind == "calico":
                    col = coat["patch_e_hi"]
                elif kind == "siamese":
                    col = coat["point_dk"]
                elif kind == "cream":
                    col = coat["spot"]
                elif kind == "tabby":
                    col = coat["hi"]
                elif kind == "starry_ginger":
                    col = coat["belly"]
            elif ch == "t":
                if kind == "calico":
                    col = coat["patch_e"]
                elif kind == "siamese":
                    col = coat["point"]
                elif kind == "tabby":
                    col = coat["mid"]
                else:
                    col = coat["hi"] if frame_name == "nap" else coat["mid"]
            elif ch == "u":
                if kind == "tabby":
                    col = coat["stripe"]  # crisp mackerel tail rings!
                elif kind == "calico":
                    col = coat["patch_g"]
                elif kind == "siamese":
                    col = coat["point_dk"]
                elif kind == "cream":
                    col = coat["spot"]
                elif kind == "starry_ginger":
                    col = coat["dark"]
                else:
                    col = coat["dark"]
            elif ch == "W":
                col = coat["eye_w"]
            elif ch == "E":
                col = coat["eye_e"]
            elif ch == "N":
                col = coat["nose"]
            elif ch == "C":
                if kind == "siamese":
                    col = coat["point_hi"]
                elif kind == "calico" and x <= 6:
                    col = coat["patch_g"]
                else:
                    col = coat["cheek"]
            elif ch == "Q":
                if kind == "siamese":
                    col = coat["point"]
                elif kind == "tuxedo":
                    col = coat["belly"]
                elif kind in ("tabby", "starry_ginger"):
                    col = coat["belly"]
                else:
                    col = coat["belly"]
            elif ch == "X":
                if kind == "siamese":
                    col = coat["point"]
                else:
                    col = coat["mid"]

            c.px(x, y, col)

    # Coat-specific artisanal pixel accents per frame for unmistakable silhouette & charm
    if kind == "tuxedo":
        # Crisp white muzzle triangle peaking up slightly between eyes + tiny white chin sheen
        if frame_name == "idle":
            c.px(9, 7, coat["belly"])
            c.px(9, 9, coat["paw"])
            c.px(10, 9, coat["paw"])
            c.px(5, 6, coat["hi"])
        elif frame_name == "hop":
            c.px(10, 5, coat["mid"])
            c.px(10, 7, coat["paw"])
            c.px(11, 8, coat["paw"])
        elif frame_name == "pounce":
            c.px(10, 9, coat["belly"])
            c.px(10, 11, coat["paw"])
        elif frame_name == "nap":
            c.px(10, 12, coat["paw"])
            c.px(11, 12, coat["belly"])

    elif kind == "calico":
        # Bold readable ivory-cream + bright ginger + rich dark espresso tri-color patches
        if frame_name == "idle":
            c.px(6, 4, coat["patch_g_hi"])
            c.px(5, 5, coat["patch_g_hi"])
            c.px(6, 5, coat["patch_g"])
            c.px(5, 6, coat["patch_g"])
            c.px(5, 9, coat["patch_g_hi"])
            c.px(6, 9, coat["patch_g"])
            c.px(5, 10, coat["patch_g"])
            c.px(6, 10, coat["patch_g_dk"])
            # Bold espresso right-ear / temple & hip patch
            c.px(10, 4, coat["patch_e_hi"])
            c.px(10, 5, coat["patch_e_hi"])
            c.px(11, 5, coat["patch_e"])
            c.px(12, 5, coat["patch_e_dk"])
            c.px(11, 9, coat["patch_e_hi"])
            c.px(11, 10, coat["patch_e"])
            c.px(11, 11, coat["patch_e_dk"])
            c.px(10, 11, coat["patch_e"])
            c.px(2, 8, coat["patch_e"])
            c.px(2, 9, coat["patch_e_dk"])
        elif frame_name == "hop":
            c.px(6, 4, coat["patch_g_hi"])
            c.px(7, 4, coat["patch_g"])
            c.px(6, 5, coat["patch_g"])
            c.px(6, 8, coat["patch_g_hi"])
            c.px(7, 8, coat["patch_g"])
            c.px(11, 3, coat["patch_e_hi"])
            c.px(11, 4, coat["patch_e"])
            c.px(12, 4, coat["patch_e_dk"])
            c.px(13, 4, coat["patch_e_dk"])
            c.px(5, 10, coat["patch_e"])
            c.px(6, 10, coat["patch_e_dk"])
            c.px(5, 11, coat["patch_e_dk"])
        elif frame_name == "pounce":
            c.px(6, 7, coat["patch_g_hi"])
            c.px(7, 7, coat["patch_g"])
            c.px(6, 8, coat["patch_g"])
            c.px(3, 8, coat["patch_e_hi"])
            c.px(4, 8, coat["patch_e"])
            c.px(3, 9, coat["patch_e"])
            c.px(4, 10, coat["patch_e_dk"])
            c.px(11, 6, coat["patch_e_hi"])
            c.px(11, 7, coat["patch_e"])
            c.px(12, 7, coat["patch_e_dk"])
            c.px(13, 7, coat["patch_e_dk"])
        elif frame_name == "nap":
            c.px(5, 8, coat["patch_g_hi"])
            c.px(6, 8, coat["patch_g"])
            c.px(4, 9, coat["patch_g"])
            c.px(5, 9, coat["patch_g"])
            c.px(4, 11, coat["patch_e"])
            c.px(5, 11, coat["patch_e"])
            c.px(6, 11, coat["patch_e_dk"])
            c.px(10, 8, coat["patch_e_hi"])
            c.px(11, 8, coat["patch_e"])
            c.px(12, 8, coat["patch_e_dk"])
            c.px(12, 9, coat["patch_e"])

    elif kind == "tabby":
        # Distinct dark forehead "M" stripe & crisp back stripes + ringed tail
        st = coat["stripe"]
        if frame_name == "idle":
            # M-stripe on crown y=4..5
            c.px(7, 4, st)
            c.px(9, 4, st)
            c.px(11, 4, st)
            c.px(8, 5, st)
            c.px(10, 5, st)
            # Back mackerel ribs
            c.px(5, 10, st)
            c.px(6, 10, coat["stripe_lt"])
            c.px(5, 12, st)
            c.px(2, 8, st)
            c.px(2, 10, st)
        elif frame_name == "hop":
            c.px(8, 3, st)
            c.px(10, 3, st)
            c.px(12, 3, st)
            c.px(9, 4, st)
            c.px(11, 4, st)
            c.px(7, 9, st)
            c.px(5, 9, coat["stripe_lt"])
        elif frame_name == "pounce":
            c.px(8, 6, st)
            c.px(10, 6, st)
            c.px(12, 6, st)
            c.px(9, 7, st)
            c.px(11, 7, st)
            c.px(4, 9, st)
            c.px(3, 10, coat["stripe_lt"])
            c.px(2, 3, st)
            c.px(2, 5, st)
        elif frame_name == "nap":
            c.px(8, 8, st)
            c.px(10, 8, st)
            c.px(9, 9, st)
            c.px(5, 9, st)
            c.px(4, 10, st)
            c.px(6, 10, st)
            c.px(5, 12, st)

    elif kind == "cream":
        # Soft warm caramel spots clustered playfully on flank/back & brow
        sp = coat["spot"]
        sph = coat["spot_hi"]
        if frame_name == "idle":
            c.px(5, 5, sph)
            c.px(6, 9, sph)
            c.px(6, 10, sp)
            c.px(7, 10, sph)
            c.px(11, 11, sp)
            c.px(2, 7, sp)
        elif frame_name == "hop":
            c.px(6, 4, sph)
            c.px(7, 8, sph)
            c.px(7, 9, sp)
            c.px(8, 9, sph)
            c.px(2, 7, sp)
        elif frame_name == "pounce":
            c.px(3, 8, sph)
            c.px(4, 9, sp)
            c.px(5, 9, sph)
            c.px(2, 2, sp)
            c.px(3, 2, sph)
        elif frame_name == "nap":
            c.px(4, 9, sph)
            c.px(5, 9, sp)
            c.px(5, 10, sp)
            c.px(11, 8, sph)

    elif kind == "siamese":
        # Rich velvety cocoa mask around sky-blue eyes! Keep ivory crown crisp.
        pt = coat["point"]
        pth = coat["point_hi"]
        if frame_name == "idle":
            c.px(9, 6, pt)
            c.px(9, 7, pt)
            c.px(6, 5, pth)
            c.px(11, 5, pth)
            c.px(7, 8, pth)
            c.px(11, 8, pth)
            # Soft warm glow rim on ivory back
            c.px(5, 9, coat["hi"])
            c.px(6, 9, coat["hi"])
        elif frame_name == "hop":
            c.px(10, 5, pt)
            c.px(10, 6, coat["nose"])
            c.px(7, 6, pth)
            c.px(12, 6, pth)
        elif frame_name == "pounce":
            c.px(10, 8, pt)
            c.px(10, 9, pt)
            c.px(7, 10, pth)
            c.px(12, 10, pth)
        elif frame_name == "nap":
            # Soft cocoa sleep mask around curved sky-blue-tinted lashes
            c.px(9, 10, pt)
            c.px(8, 10, coat["point_dk"])
            c.px(11, 10, coat["point_dk"])
            c.px(9, 11, pt)
            c.px(11, 11, coat["point_dk"])
            c.px(8, 11, coat["point_dk"])
            c.px(10, 11, coat["nose"])

    elif kind == "starry_ginger":
        # Crisp tiny pale-gold star dot on cheek AND sparkling pale-gold star dot on back/flank!
        sc = coat["star_core"]
        sg = coat["star_glow"]
        dk = coat["dark"]
        if frame_name == "idle":
            # Cheek star freckle framed by rich ginger
            c.px(5, 7, sc)
            c.px(4, 7, dk)
            # Back/flank twinkling star diamond
            c.px(6, 10, sc)
            c.px(5, 10, sg)
            c.px(6, 9, sg)
            c.px(6, 11, dk)
            c.px(2, 7, sc)
        elif frame_name == "hop":
            c.px(6, 6, sc)
            c.px(7, 9, sc)
            c.px(6, 9, sg)
            c.px(7, 8, sg)
            c.px(7, 10, dk)
            c.px(2, 7, sc)
        elif frame_name == "pounce":
            c.px(6, 9, sc)
            c.px(4, 9, sc)
            c.px(3, 9, sg)
            c.px(4, 8, sg)
            c.px(4, 10, dk)
            c.px(2, 2, sc)
        elif frame_name == "nap":
            c.px(6, 11, sc)  # bright cheek star dot
            c.px(5, 9, sc)   # cozy sleeping back star!
            c.px(4, 9, sg)
            c.px(5, 10, dk)
            c.px(4, 12, sc)  # glowing tail tip

    # Subtle chin-under-neck shading crease so round chubby head pops cleanly above body!
    if frame_name == "idle":
        c.px(7, 9, coat["dark"])
        c.px(8, 9, coat["belly_sh"])
        c.px(10, 9, coat["belly_sh"])
        # Tiny pink/cocoa nose sits cleanly at (9,8) surrounded by muzzle (8,8)(10,8)
        c.px(9, 8, coat["nose"])
        # Keep bridge between tall eyes clean
        if kind != "siamese":
            c.px(9, 6, coat["hi"])
            c.px(9, 7, coat["mid"] if kind != "tuxedo" else coat["belly"])
    elif frame_name == "hop":
        c.px(8, 8, coat["dark"])
        c.px(9, 8, coat["belly_sh"])
        c.px(10, 6, coat["nose"])
        c.px(10, 7, coat["belly"] if kind != "siamese" else coat["point"])
        # Cute closed happy lower-eye cheek smile curve: bright catchlights on y=5
        c.px(8, 5, coat["eye_w"])
        c.px(9, 5, coat["eye_e"])
        c.px(11, 5, coat["eye_w"])
        c.px(12, 5, coat["eye_e"])
        c.px(8, 6, coat["cheek"] if kind != "siamese" else coat["point_hi"])
        c.px(9, 6, coat["eye_e"])
        c.px(11, 6, coat["eye_e"])
        c.px(12, 6, coat["cheek"] if kind != "siamese" else coat["point_hi"])
    elif frame_name == "pounce":
        c.px(8, 11, coat["belly_sh"])
        c.px(10, 10, coat["nose"])
        if kind != "siamese":
            c.px(10, 8, coat["hi"])
            c.px(10, 9, coat["mid"] if kind != "tuxedo" else coat["belly"])
    elif frame_name == "nap":
        # Crisp happy closed curved sleeping eyes (`u` / `-` shapes at y=10..11)
        lash = INK if kind != "siamese" else hx("#241714")
        bg = coat["mid"] if kind != "siamese" else coat["point"]
        c.px(8, 10, bg)
        c.px(9, 10, bg)
        c.px(11, 10, bg)
        c.px(12, 10, bg)
        # Cute sleepy curved horizontal lashes
        c.px(7, 10, lash)
        c.px(8, 11, lash)
        c.px(11, 11, lash)
        c.px(12, 10, lash)
        c.px(9, 11, coat["belly"] if kind != "siamese" else coat["point"])
        c.px(10, 11, coat["nose"])
        if kind != "siamese":
            c.px(7, 11, coat["cheek"])
            c.px(12, 11, coat["cheek"])

    return c.outlined()


def build_kittens_sheet() -> np.ndarray:
    """Build 64x96 RGBA sheet (4 cols x 6 rows of 16x16)."""
    sheet = np.zeros((96, 64, 4), dtype=np.uint8)
    for r, coat in enumerate(KITTEN_COATS):
        for col_idx, frame_name in enumerate(KITTEN_COLS):
            cell = render_kitten_cell(coat, frame_name)
            sheet[r * 16 : (r + 1) * 16, col_idx * 16 : (col_idx + 1) * 16] = cell
    return sheet


# ==============================================================================
# 2. FESTIVAL PROPS SHEET (128x32: 4 cols x 1 row of 32x32)
# ==============================================================================

# Harmonized cozy festival ramps (4-6 hue-shifted values per material)
CERAMIC_BLUE = [
    hx("#2a4f78"),  # deep cobalt-slate shadow
    hx("#4377ab"),  # shadowed periwinkle-blue
    hx("#6ba6d9"),  # mid pastel sky ceramic
    hx("#9fd0f5"),  # bright pastel baby-blue
    hx("#d4eeff"),  # pale icy-sky rim glaze
    hx("#ffffff"),  # specular ceramic highlight
]
MILK_RAMP = [
    hx("#c4b7a3"),  # warm subtle meniscus edge shadow
    hx("#e6dcc8"),  # shaded cream milk
    hx("#f5efe2"),  # warm milk mid
    hx("#fffcf2"),  # bright creamy milk
    hx("#ffffff"),  # glossy highlight
]
HEART_RAMP = [
    hx("#9e2645"),  # deep berry heart rim
    hx("#e64e71"),  # vibrant coral-rose heart
    hx("#ff8fab"),  # soft rosy highlight
    hx("#ffd6e2"),  # tiny glint
]
LANTERN_RAMP = [
    hx("#6e2214"),  # warm dusk umber paper edge
    hx("#a83c19"),  # burnt vermilion paper shadow
    hx("#db6721"),  # rich amber-orange
    hx("#f79c31"),  # glowing marigold gold
    hx("#ffd15c"),  # warm luminous butter-gold
    hx("#fff0a8"),  # bright inner paper glow
    hx("#fffef2"),  # incandescent flame core
]
TASSEL_RED = [
    hx("#5e1422"),
    hx("#9c2334"),
    hx("#db424c"),
    hx("#ff7873"),
    hx("#ffb8a8"),
]
BRASS = [
    hx("#593311"),
    hx("#915919"),
    hx("#c98824"),
    hx("#f2be38"),
    hx("#ffe070"),
    hx("#fff7c2"),
]
WOOD = [
    hx("#361d15"),  # dark espresso-walnut crevice
    hx("#5c3322"),  # shaded warm cedar
    hx("#8c5232"),  # mid rich hinoki/cedar
    hx("#bd7b48"),  # sunlit warm wood
    hx("#e3a96b"),  # bright edge bevel
    hx("#fae0ad"),  # warm pale highlight
]
GINGHAM_CREAM = [
    hx("#cfb89f"),  # shaded cream fold
    hx("#ebd8bf"),  # soft cream mid
    hx("#fff6e8"),  # bright sunlit cream
]
GINGHAM_PINK = [
    hx("#c96b86"),  # shaded sakura check
    hx("#f29cb4"),  # mid pastel sakura pink
    hx("#ffc7d7"),  # bright sunlit sakura pink
]
GINGHAM_DEEP = [
    hx("#a84866"),  # shaded woven rose intersection
    hx("#db708f"),  # mid rose gingham intersection
    hx("#f593ae"),  # bright rose gingham intersection
]
SAKURA_PETAL = [
    hx("#d4577c"),
    hx("#ff8fb0"),
    hx("#ffd4e2"),
    hx("#fff5f8"),
]
MATCHA = [
    hx("#254a2e"),
    hx("#3f7546"),
    hx("#6db064"),
    hx("#a6db8a"),
    hx("#ddf7be"),
    hx("#ffffff"),
]
DANGO_PINK = [
    hx("#8c2d4a"),
    hx("#c95374"),
    hx("#f28ca8"),
    hx("#ffc2d4"),
    hx("#ffeaf0"),
    hx("#ffffff"),
]
DANGO_WHITE = [
    hx("#a69a8a"),
    hx("#cfc4b2"),
    hx("#ebe3d5"),
    hx("#fbf7ef"),
    hx("#ffffff"),
]
VASE_INDIGO = [
    hx("#1d334f"),
    hx("#31587d"),
    hx("#5186ad"),
    hx("#87bddb"),
    hx("#cbe8f7"),
    hx("#ffffff"),
]
PAMPAS = [
    hx("#7d6237"),
    hx("#b59252"),
    hx("#e0c27d"),
    hx("#f7e3ab"),
    hx("#fff8db"),
]
STEM_GREEN = [
    hx("#27472a"),
    hx("#467542"),
    hx("#74a65e"),
]
LACQUER_TRAY = [
    hx("#2e1518"),
    hx("#592222"),
    hx("#8c3830"),
    hx("#bd5a42"),
    hx("#e38866"),
]


def draw_milk_bowl() -> np.ndarray:
    """Col 0 (32x32): Cozy pastel-blue ceramic kitten saucer w/ creamy milk & tiny heart (grounded y=29)."""
    c = PixelCanvas(32, 32)
    cx = 15.5

    # Foot ring base grounded at y=28 -> #1c1420 bottom outline strictly at y=29
    for y in range(26, 29):
        rx = 8.4 if y == 26 else (7.8 if y == 27 else 6.9)
        for x in range(4, 28):
            nx = (x - cx) / rx
            if abs(nx) <= 1.0:
                # Top-left directional glaze shade
                t = clamp01(0.42 - 0.34 * nx - 0.16 * (y - 26))
                c.px(x, y, bayer_ramp(x, y, t, CERAMIC_BLUE[:4]))

    # Curved flared ceramic saucer body (y=16..27)
    for y in range(16, 28):
        # Smooth tapered bowl belly: wide near rim y=17..19, tapers gently into foot at y=27
        v = (y - 16.0) / 11.0
        rx = 11.2 - 3.6 * (v ** 1.75) + 0.5 * math.sin(v * math.pi)
        for x in range(3, 29):
            nx = (x - cx) / rx
            if abs(nx) <= 1.0:
                nz = math.sqrt(max(0.0, 1.0 - nx * nx))
                # Light from upper-left (-0.52, -0.45, 0.72)
                ny = (v - 0.25) * 0.85
                ndotl = clamp01((-0.52 * nx - 0.40 * ny + 0.75 * nz) * 0.92)
                # Subtle rim under-shadow directly under rolled ceramic lip
                if y == 21 and abs(nx) < 0.88:
                    ndotl *= 0.76
                col = bayer_ramp(x, y, ndotl, CERAMIC_BLUE[:5])
                c.px(x, y, col)

    # Thick rolled glossy pastel-blue outer saucer rim oval (cy=16.6, rx=11.5, ry=4.4)
    for y in range(12, 22):
        for x in range(3, 29):
            dx = (x - cx) / 11.5
            dy = (y - 16.6) / 4.4
            d = dx * dx + dy * dy
            if d <= 1.0:
                # Rim lip bright on top-left and front upper bevel
                rim_t = clamp01(0.70 - 0.28 * dx - 0.18 * dy)
                if dy > 0.45:
                    rim_t = clamp01(rim_t + 0.14)
                c.px(x, y, bayer_ramp(x, y, rim_t, CERAMIC_BLUE[1:]))

    # Subtle interior glaze crease ring separating ceramic rim from creamy milk pool
    for y in range(13, 21):
        for x in range(5, 27):
            dx = (x - cx) / 9.8
            dy = (y - 16.4) / 3.3
            if dx * dx + dy * dy <= 1.0:
                c.px(x, y, CERAMIC_BLUE[0] if dy < 0 else CERAMIC_BLUE[1])

    # Rich creamy milk pool filling the oval saucer (cy=16.7, rx=9.2, ry=2.95)
    for y in range(13, 21):
        for x in range(5, 27):
            dx = (x - cx) / 9.2
            dy = (y - 16.7) / 2.95
            d = dx * dx + dy * dy
            if d <= 1.0:
                # Slight meniscus shadow at the back (top) rim, creamy bright in center-front
                t = clamp01(0.76 + 0.22 * dy - 0.18 * dx - 0.30 * max(0.0, d - 0.62))
                if dy < -0.52:
                    t *= 0.42
                c.px(x, y, bayer_ramp(x, y, t, MILK_RAMP))

    # Glossy pure-white milk sheen & tiny happy milk ripple bubble
    c.hline(9, 13, 16, MILK_RAMP[4])
    c.px(10, 15, MILK_RAMP[4])
    c.hline(11, 15, 17, MILK_RAMP[4])
    c.px(18, 17, MILK_RAMP[4])
    c.px(19, 17, MILK_RAMP[4])
    # Tiny cream-foam droplet sparkle
    c.px(21, 16, MILK_RAMP[4])
    c.px(16, 15, MILK_RAMP[1])
    c.px(17, 15, MILK_RAMP[1])

    # Crisp diagonal white ceramic glaze shine on left rim & front-left bowl belly
    c.px(6, 14, CERAMIC_BLUE[5])
    c.px(7, 13, CERAMIC_BLUE[5])
    c.px(8, 13, CERAMIC_BLUE[5])
    c.px(6, 19, CERAMIC_BLUE[4])
    c.px(7, 20, CERAMIC_BLUE[5])
    c.px(8, 22, CERAMIC_BLUE[4])
    c.px(8, 23, CERAMIC_BLUE[5])
    c.px(9, 24, CERAMIC_BLUE[4])

    # Delicate pale white trim dots flanking the heart on the front curve
    c.px(10, 23, CERAMIC_BLUE[4])
    c.px(10, 24, CERAMIC_BLUE[5])
    c.px(21, 23, CERAMIC_BLUE[3])
    c.px(21, 24, CERAMIC_BLUE[4])

    # Tiny cozy painted coral-pink heart emblem centered symmetrically on front belly (x=13..18, y=22..25)
    sym_heart = [
        ".H..R.",  # 22: two rounded top lobes
        "HSHRRR",  # 23: plump cheeks + white-pink shine
        ".HRRRr",  # 24: taper
        "..Rrr.",  # 25: cute cozy heart point
    ]
    for dy, row in enumerate(sym_heart):
        for dx, ch in enumerate(row):
            if ch == ".":
                continue
            col = {
                "S": HEART_RAMP[3],
                "H": HEART_RAMP[2],
                "R": HEART_RAMP[1],
                "r": HEART_RAMP[0],
            }[ch]
            c.px(13 + dx, 22 + dy, col)
    # Soft deep-blue rim shadow directly underneath heart point
    c.px(15, 26, CERAMIC_BLUE[0])
    c.px(16, 26, CERAMIC_BLUE[0])

    # Crisp dark-blue grounding line at bottom of foot ring (y=28 interior -> #1c1420 at y=29)
    for x in range(9, 23):
        c.px(x, 28, CERAMIC_BLUE[0])
    c.px(10, 28, CERAMIC_BLUE[1])
    c.px(11, 28, CERAMIC_BLUE[1])

    # Small recessed groove above foot ring for crisp 3D ceramic lip
    for x in range(8, 24):
        if x not in (15, 16):
            c.px(x, 26, CERAMIC_BLUE[0] if x > 14 else CERAMIC_BLUE[1])

    return c.outlined()


def draw_sky_lantern() -> np.ndarray:
    """Col 1 (32x32): Glowing amber-gold floating paper sky lantern w/ tassel & Bayer glow (centered)."""
    c = PixelCanvas(32, 32)
    cx = 15.5

    # Tiny brass-and-wood top crown finial cap (y=4, outline top at y=3)
    c.hline(14, 17, 4, BRASS[3])
    c.px(14, 4, BRASS[4])
    c.px(17, 4, BRASS[1])
    c.hline(12, 19, 5, WOOD[2])
    c.px(13, 5, WOOD[4])
    c.px(14, 5, WOOD[4])
    c.px(18, 5, WOOD[1])
    c.px(19, 5, WOOD[0])

    # Classic buoyant Kongming paper sky lantern dome (y=6..21)
    def lantern_half_w(y: float) -> float:
        # Rounded full upper dome tapering gracefully inward to bottom aperture ring
        t = clamp01((y - 5.2) / 16.0)
        if t < 0.32:
            # Smooth rounded shoulder arch
            u = t / 0.32
            return 4.2 + 4.9 * math.sin(u * math.pi * 0.5) ** 0.72
        else:
            # Buoyant taper down to aperture
            u = (t - 0.32) / 0.68
            return 9.1 - 3.9 * (u ** 1.18)

    for y in range(6, 22):
        hw = lantern_half_w(y)
        for x in range(5, 27):
            dx = x - cx
            if abs(dx) <= hw:
                nx = dx / max(1.0, hw)
                # Internal incandescent flame sits near (cx, 17.2) radiating warm Bayer glow upward!
                gx = (x - cx) / 7.8
                gy = (y - 16.4) / 8.8
                dist = math.sqrt(gx * gx + gy * gy)
                # Slight top-left warm moon/ambient sheen combined with strong radial inner glow
                glow = clamp01(1.06 - dist * 0.78 - 0.16 * (nx * nx) - 0.05 * nx)
                col = bayer_ramp(x, y, glow, LANTERN_RAMP)
                c.px(x, y, col)

    # Subtle decorative vermilion-gold upper festival collar trim (y=6..7)
    for x in range(9, 23):
        if c.arr[6, x, 3] > 127:
            nx = (x - cx) / 6.5
            c.px(x, 6, LANTERN_RAMP[1] if nx > 0.25 else LANTERN_RAMP[2])
    for x in range(10, 22, 2):
        c.px(x, 7, BRASS[4] if x < 16 else BRASS[3])

    # Delicate vertical curved paper-fold ribs radiating from crown to bottom bamboo collar
    for rib_frac in (-0.58, -0.22, 0.22, 0.58):
        for y in range(7, 21):
            hw = lantern_half_w(y)
            rx = int(round(cx + rib_frac * hw))
            # Ribs fade warmer & brighter over the incandescent belly center!
            gy = abs(y - 16.0) / 10.0
            if abs(rib_frac) > 0.4:
                rc = LANTERN_RAMP[1] if (y < 10 or y > 19 or rib_frac > 0) else LANTERN_RAMP[2]
            else:
                rc = LANTERN_RAMP[3] if gy < 0.48 else LANTERN_RAMP[2]
            c.px_if_opaque(rx, y, rc)

    # Subtle horizontal paper seam belt across lower belly (y=12)
    for x in range(7, 25):
        if c.arr[12, x, 3] > 127 and (x % 3 != 0):
            nx = abs(x - cx) / 8.8
            c.px(x, 12, LANTERN_RAMP[2] if nx > 0.55 else LANTERN_RAMP[4])

    # Pure bright warm Bayer heart highlight spot inside glowing center (y=14..18)
    for y in range(14, 19):
        for x in range(12, 20):
            d = math.hypot((x - cx) / 3.4, (y - 16.5) / 2.6)
            if d < 0.58:
                c.px(x, y, LANTERN_RAMP[6])
            elif d < 1.0:
                c.px(x, y, bayer_pick(x, y, 1.0 - (d - 0.58) / 0.42, LANTERN_RAMP[4], LANTERN_RAMP[5]))

    # Bottom wooden/bamboo collar ring & open glowing flame aperture (y=20..22)
    for x in range(10, 22):
        nx = (x - cx) / 5.6
        if abs(nx) <= 1.0:
            c.px(x, 20, LANTERN_RAMP[3] if abs(nx) < 0.55 else LANTERN_RAMP[1])
            c.px(x, 21, WOOD[3] if nx < 0 else WOOD[1])
            c.px(x, 22, WOOD[2] if nx < -0.1 else WOOD[0])
    # Warm glowing aperture slit showing flickering candle flame at center (x=13..18, y=21)
    c.px(13, 21, LANTERN_RAMP[2])
    c.px(14, 21, LANTERN_RAMP[4])
    c.px(15, 21, LANTERN_RAMP[6])
    c.px(16, 21, LANTERN_RAMP[6])
    c.px(17, 21, LANTERN_RAMP[4])
    c.px(18, 21, LANTERN_RAMP[2])
    # Tiny wick base under flame
    c.px(15, 22, BRASS[3])
    c.px(16, 22, BRASS[2])

    # Hanging golden bead knot + swaying crimson silk festival tassel (y=23..27, outline y=28)
    # Symmetrically balances top outline y=3: (3+28)/2 = 15.5!
    c.px(15, 23, BRASS[4])
    c.px(16, 23, BRASS[2])
    c.px(15, 24, TASSEL_RED[3])
    c.px(16, 24, TASSEL_RED[2])
    c.px(14, 25, TASSEL_RED[3])
    c.px(15, 25, TASSEL_RED[2])
    c.px(16, 25, TASSEL_RED[1])
    c.px(17, 25, TASSEL_RED[1])
    c.px(14, 26, TASSEL_RED[2])
    c.px(15, 26, TASSEL_RED[3])
    c.px(16, 26, TASSEL_RED[1])
    c.px(17, 26, TASSEL_RED[0])
    # Split silk tassel fringe tips at y=27
    c.px(14, 27, TASSEL_RED[1])
    c.px(15, 27, BRASS[4])  # tiny gold tip gleam!
    c.px(17, 27, TASSEL_RED[0])

    return c.outlined()


def draw_picnic_mat() -> np.ndarray:
    """Col 2 (32x32): Cute pink-and-cream checkered sakura picnic blanket w/ tea tray & petals (y=29)."""
    c = PixelCanvas(32, 32)
    cx = 15.5

    # Perspective trapezoid blanket (top y=11: x=6..25, bottom y=27: x=2..29, fabric edge y=28 -> #1c1420 y=29)
    y_top, y_bot = 11, 27
    for y in range(y_top, y_bot + 1):
        v = (y - y_top) / float(y_bot - y_top)
        hw = 9.6 + 4.1 * v
        # Subtle organic wavy cloth edge ripple (tiny 0.3px)
        x_l = int(round(cx - hw))
        x_r = int(round(cx + hw))
        for x in range(max(2, x_l), min(30, x_r + 1)):
            u = (x - (cx - hw)) / max(1.0, 2.0 * hw)  # [0, 1] across blanket width

            # Soft cream stitched border hem around edges
            is_hem = (y == y_top) or (y == y_bot) or (x <= x_l + 1) or (x >= x_r - 1)
            # Soft directional shade across blanket (warmer/brighter upper-left, shaded lower-right)
            shade_t = clamp01(0.75 - 0.25 * u - 0.28 * v)
            # Gentle diagonal fabric ripple
            ripple = 0.08 * math.sin((u * 5.0 + v * 2.5) * math.pi)
            shade_t = clamp01(shade_t + ripple)

            if is_hem:
                col = bayer_ramp(x, y, clamp01(shade_t + 0.16), GINGHAM_CREAM)
                # Subtle dashed sakura pink stitch along inside of top/bottom hem
                if y in (y_top, y_bot) and ((x & 1) == 0) and (x_l + 2 <= x <= x_r - 2):
                    col = GINGHAM_PINK[1] if y == y_top else GINGHAM_PINK[0]
                c.px(x, y, col)
            else:
                # Crisp high-readability 3-tone sakura gingham check mapped in perspective!
                cu = int(math.floor(u * 6.0)) & 1
                cv = int(math.floor(v * 4.0)) & 1
                if cu == 0 and cv == 0:
                    c.px(x, y, GINGHAM_CREAM[2] if shade_t > 0.42 else GINGHAM_CREAM[1])
                elif cu == 1 and cv == 1:
                    c.px(x, y, GINGHAM_DEEP[2] if shade_t > 0.56 else (GINGHAM_DEEP[1] if shade_t > 0.28 else GINGHAM_DEEP[0]))
                else:
                    c.px(x, y, GINGHAM_PINK[2] if shade_t > 0.56 else (GINGHAM_PINK[1] if shade_t > 0.28 else GINGHAM_PINK[0]))

    # Grounded soft folded front blanket thickness lip at y=28 -> bottom #1c1420 strictly at y=29!
    for x in range(3, 29):
        u = (x - 3) / 25.0
        # Alternating cream/pink fringe thickness edge
        c.px(x, 28, GINGHAM_CREAM[0] if (x % 3 != 0) else GINGHAM_DEEP[0])
    # Tiny soft woven cream fringe tassels along bottom corners
    c.px(2, 27, GINGHAM_CREAM[1])
    c.px(29, 27, GINGHAM_CREAM[0])

    # Cast soft dark-rose shadow beneath wooden tea tray onto the gingham blanket
    for x in range(10, 23):
        c.px(x, 22, GINGHAM_DEEP[0])
    for y in range(16, 22):
        c.px(22, y, GINGHAM_DEEP[0])

    # Cozy rimmed wooden tea tray seated slightly upper-center (x=9..21, y=14..21)
    for y in range(14, 22):
        for x in range(9, 22):
            if y == 14:
                c.px(x, y, WOOD[4] if x < 16 else WOOD[3])
            elif y == 21:
                c.px(x, y, WOOD[1] if x < 16 else WOOD[0])
            elif y == 20:
                c.px(x, y, WOOD[2] if x < 15 else WOOD[1])
            elif x == 9:
                c.px(x, y, WOOD[3])
            elif x == 21:
                c.px(x, y, WOOD[1])
            else:
                # Smooth recessed walnut/cedar tray surface w/ subtle woodgrain
                gt = clamp01(0.56 - 0.03 * (x - 10) - 0.04 * (y - 15) + (0.06 if (y & 1) == 0 else -0.04))
                c.px(x, y, bayer_ramp(x, y, gt, WOOD[1:5]))
    # Dark interior tray lip crevice along top inner edge
    c.hline(10, 20, 15, WOOD[0])

    # Adorable plump matcha-green ceramic kyusu teapot on tray left (x=10..15, y=11..18)
    # Cast shadow under teapot on tray
    c.hline(11, 15, 19, WOOD[0])
    # Tiny teapot handle (wooden stick pointing right-back / top loop)
    c.px(12, 10, WOOD[3])
    c.px(13, 10, WOOD[4])
    c.px(14, 10, WOOD[2])
    c.px(11, 11, WOOD[2])
    c.px(15, 11, WOOD[1])
    # Tiny spout poking left
    c.px(9, 14, MATCHA[3])
    c.px(9, 15, MATCHA[1])
    c.px(10, 15, MATCHA[2])
    # Plump round teapot body (x=11..15, y=13..18)
    for y in range(13, 19):
        for x in range(10, 16):
            dx = (x - 12.8) / 2.6
            dy = (y - 15.6) / 2.6
            if dx * dx + dy * dy <= 1.0:
                t = clamp01(0.68 - 0.36 * dx - 0.28 * dy)
                c.px(x, y, bayer_ramp(x, y, t, MATCHA[:5]))
    # Teapot lid rim & golden knob
    c.hline(11, 14, 13, MATCHA[1])
    c.hline(12, 13, 12, MATCHA[4])
    c.px(12, 12, BRASS[4])
    c.px(13, 12, BRASS[3])
    # White ceramic specular dot on teapot belly
    c.px(11, 14, MATCHA[5])
    c.px(11, 15, MATCHA[4])
    c.px(12, 18, MATCHA[0])
    c.px(13, 18, MATCHA[0])
    c.px(14, 18, MATCHA[0])

    # Two cozy white-and-matcha teacups on tray right!
    # Back teacup (x=17..19, y=14..16)
    c.rect(17, 14, 3, 3, DANGO_WHITE[3])
    c.px(17, 14, DANGO_WHITE[4])
    c.px(18, 14, MATCHA[2])  # green tea inside!
    c.px(19, 15, DANGO_WHITE[1])
    c.px(19, 16, DANGO_WHITE[0])
    c.px(18, 16, DANGO_WHITE[1])
    c.px(17, 16, DANGO_WHITE[2])
    # Front teacup (x=16..18, y=17..19)
    c.rect(16, 17, 3, 3, DANGO_WHITE[3])
    c.px(16, 17, DANGO_WHITE[4])
    c.px(17, 17, MATCHA[3])  # warm green tea surface!
    c.px(18, 18, DANGO_WHITE[1])
    c.px(18, 19, DANGO_WHITE[0])
    c.px(17, 19, DANGO_WHITE[1])
    c.px(16, 19, DANGO_WHITE[2])
    # Tiny pink sakura mochi sweet beside cups (x=19..20, y=18..19)
    c.px(19, 18, DANGO_PINK[3])
    c.px(20, 18, DANGO_PINK[2])
    c.px(19, 19, MATCHA[1])  # tiny sakura leaf wrap!
    c.px(20, 19, MATCHA[0])

    # Scattered curved pink sakura blossom petals resting playfully across blanket corners
    def draw_petal(px: int, py: int, flip: bool = False) -> None:
        if not flip:
            c.px(px, py, SAKURA_PETAL[3])
            c.px(px + 1, py, SAKURA_PETAL[2])
            c.px(px + 1, py + 1, SAKURA_PETAL[1])
            c.px(px + 2, py + 1, SAKURA_PETAL[0])
        else:
            c.px(px + 1, py, SAKURA_PETAL[3])
            c.px(px, py, SAKURA_PETAL[2])
            c.px(px, py + 1, SAKURA_PETAL[1])
            c.px(px - 1, py + 1, SAKURA_PETAL[0])

    draw_petal(6, 14, False)     # top-left petal
    draw_petal(23, 13, True)     # top-right petal
    draw_petal(5, 23, False)     # bottom-left petal
    draw_petal(11, 24, True)     # front-center-left petal
    draw_petal(24, 22, False)    # bottom-right petal
    draw_petal(20, 25, True)     # front-right petal
    # One full tiny 5-pixel sakura blossom accent in lower-right corner!
    c.px(25, 25, SAKURA_PETAL[3])
    c.px(24, 25, SAKURA_PETAL[1])
    c.px(26, 25, SAKURA_PETAL[1])
    c.px(25, 24, SAKURA_PETAL[2])
    c.px(25, 26, SAKURA_PETAL[0])
    c.px(25, 25, BRASS[4])       # golden blossom center!

    return c.outlined()


def draw_dango_stand() -> np.ndarray:
    """Col 3 (32x32): Traditional wooden Mid-Autumn tsukimi dango table w/ tri-color pyramid & pampas (y=29)."""
    c = PixelCanvas(32, 32)

    # ---- 1. Low traditional wooden tsukimi offering table (x=4..27, y=18..28 -> #1c1420 at y=29) ----
    # Beveled raised tabletop rim (x=3..28, y=18..21)
    for y in range(18, 22):
        for x in range(3, 29):
            nx = (x - 15.5) / 13.0
            if y == 18:
                # Sunlit top bevel plane
                t = clamp01(0.84 - 0.18 * nx)
                c.px(x, y, bayer_ramp(x, y, t, WOOD[1:]))
            elif y == 19:
                # Top plane shaded center
                t = clamp01(0.72 - 0.18 * nx + (0.05 if (x % 4 == 0) else 0.0))
                c.px(x, y, bayer_ramp(x, y, t, WOOD[1:]))
            elif y == 20:
                # Crisp front edge band
                t = clamp01(0.56 - 0.20 * nx)
                c.px(x, y, bayer_ramp(x, y, t, WOOD[:5]))
            else:
                # Under-lip shadow
                c.px(x, y, WOOD[1] if nx < 0.1 else WOOD[0])

    # Tiny brass corner studs on tabletop edge
    c.px(4, 20, BRASS[4])
    c.px(27, 20, BRASS[3])

    # Recessed front table apron rail (x=5..26, y=22..23)
    for y in (22, 23):
        for x in range(5, 27):
            nx = (x - 15.5) / 11.0
            t = clamp01((0.50 if y == 22 else 0.34) - 0.18 * nx)
            c.px(x, y, bayer_ramp(x, y, t, WOOD[:4]))
    # Decorative crimson-gold festival accent medallion center of apron
    c.hline(14, 17, 22, LACQUER_TRAY[3])
    c.hline(14, 17, 23, LACQUER_TRAY[1])
    c.px(15, 22, BRASS[4])
    c.px(16, 22, BRASS[3])

    # Sturdy curved side legs grounded strictly at y=28 -> #1c1420 bottom at y=29!
    for leg_x0, is_left in ((5, True), (23, False)):
        for y in range(23, 29):
            for dx in range(4):
                x = leg_x0 + dx
                # Subtle classic inward foot notch at y=26
                if y == 28:
                    c.px(x, y, WOOD[1] if (is_left and dx < 2) else WOOD[0])
                elif dx == 0:
                    c.px(x, y, WOOD[4] if is_left else WOOD[2])
                elif dx == 1:
                    c.px(x, y, WOOD[3] if is_left else WOOD[2])
                elif dx == 2:
                    c.px(x, y, WOOD[2] if is_left else WOOD[1])
                else:
                    c.px(x, y, WOOD[1] if is_left else WOOD[0])
    # Graceful lower stretcher rail connecting legs (x=9..22, y=26) leaving cozy arched open gap underneath
    for x in range(9, 23):
        c.px(x, 25, WOOD[3] if x < 15 else WOOD[2])
        c.px(x, 26, WOOD[1] if x < 16 else WOOD[0])
    # Subtle side corner braces tucked under apron
    c.px(9, 24, WOOD[1])
    c.px(22, 24, WOOD[0])

    # ---- 2. Lacquer offering dish + white folded washi paper doily (x=5..19, y=16..18) ----
    c.hline(5, 18, 18, LACQUER_TRAY[1])
    c.hline(6, 17, 18, LACQUER_TRAY[2])
    c.px(6, 18, LACQUER_TRAY[3])
    c.px(18, 18, LACQUER_TRAY[0])
    # Crisp folded white diamond washi corner peeking over front edge of dish!
    c.hline(6, 17, 17, DANGO_WHITE[3])
    c.hline(9, 14, 18, DANGO_WHITE[4])
    c.hline(10, 13, 19, DANGO_WHITE[3])
    c.px(11, 20, DANGO_WHITE[2])
    c.px(12, 20, DANGO_WHITE[1])

    # ---- 3. Stacked white / pink / matcha rice-dumpling (tsukimi dango) pyramid ----
    def draw_dango_ball(bx: float, by: float, rad: float, ramp: Sequence[RGBA]) -> None:
        # Tiny dark crease halo behind/around ball to separate stacked mochi spheres cleanly
        y0 = max(2, int(math.floor(by - rad - 0.5)))
        y1 = min(20, int(math.ceil(by + rad + 0.5)))
        x0 = max(2, int(math.floor(bx - rad - 0.5)))
        x1 = min(22, int(math.ceil(bx + rad + 0.5)))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                dx = (x - bx) / rad
                dy = (y - by) / rad
                d2 = dx * dx + dy * dy
                if d2 <= 1.0:
                    nz = math.sqrt(max(0.0, 1.0 - d2))
                    # Soft chewy glossy mochi shading (light upper-left)
                    t = clamp01(0.18 + 0.78 * (-0.42 * dx - 0.45 * dy + 0.78 * nz))
                    if d2 > 0.72 and (dx > 0.15 or dy > 0.22):
                        c.px(x, y, ramp[0])
                    else:
                        c.px(x, y, bayer_ramp(x, y, t, ramp[:-1]))
        # Crisp pure-white glossy mochi highlight dot top-left
        c.px(int(round(bx - rad * 0.36)), int(round(by - rad * 0.36)), ramp[-1])

    # Back depth peek balls (subtle silhouette fullness)
    draw_dango_ball(9.2, 14.5, 2.0, MATCHA)
    draw_dango_ball(14.2, 14.5, 2.0, MATCHA)
    # Bottom tier (3 plump MATCHA GREEN dango balls w/ crisp dark creases between spheres!)
    draw_dango_ball(7.6, 15.6, 2.15, MATCHA)
    draw_dango_ball(15.8, 15.6, 2.15, MATCHA)
    c.px(9, 15, MATCHA[0])
    c.px(9, 16, MATCHA[0])
    c.px(14, 15, MATCHA[0])
    c.px(14, 16, MATCHA[0])
    draw_dango_ball(11.7, 15.8, 2.15, MATCHA)
    c.px(9, 16, MATCHA[0])
    c.px(14, 16, MATCHA[0])
    # Middle tier (2 plump SAKURA PINK dango balls w/ central vertical crease!)
    draw_dango_ball(9.5, 12.6, 2.2, DANGO_PINK)
    draw_dango_ball(13.9, 12.6, 2.2, DANGO_PINK)
    c.px(11, 13, DANGO_PINK[0])
    c.px(12, 12, DANGO_PINK[0])
    c.px(12, 13, DANGO_PINK[0])
    # Top apex tier (1 luminous MOON-WHITE dango ball!)
    draw_dango_ball(11.7, 9.3, 2.3, DANGO_WHITE)
    # Crisp shaded underside ticks between stacked tiers so every sphere reads round & plump
    c.px(10, 14, MATCHA[0])
    c.px(11, 14, DANGO_PINK[0])
    c.px(12, 14, DANGO_PINK[0])
    c.px(13, 14, MATCHA[0])
    c.px(10, 11, DANGO_WHITE[0])
    c.px(11, 11, DANGO_WHITE[0])
    c.px(12, 11, DANGO_WHITE[0])
    c.px(13, 11, DANGO_WHITE[0])

    # ---- 4. Tiny indigo ceramic vase of golden feathery pampas grass (susuki) ----
    # Slender curving sage stems arching up from vase neck (x=22..23, y=12)
    stem_pts = [
        # Left leaning stalk -> arching over right of dango
        (22, 12), (21, 11), (21, 10), (20, 9), (20, 8),
        # Tall center stalk
        (23, 12), (23, 11), (23, 10), (23, 9), (24, 8), (24, 7),
        # Right graceful drooping stalk
        (24, 12), (25, 11), (26, 10), (26, 9),
    ]
    for sx, sy in stem_pts:
        c.px(sx, sy, STEM_GREEN[1] if sx <= 23 else STEM_GREEN[0])
    # Slender leaf blade arching outward-right
    for lx, ly in ((24, 12), (25, 12), (26, 11), (27, 11), (28, 12)):
        c.px(lx, ly, STEM_GREEN[2] if ly <= 11 else STEM_GREEN[0])
    # Tiny left leaf blade
    c.px(21, 12, STEM_GREEN[2])
    c.px(20, 12, STEM_GREEN[1])

    # Fluffy drooping golden-cream feathery pampas grass plumes (susuki)!
    def draw_plume(pts: list[tuple[int, int, int]]) -> None:
        for px, py, lvl in pts:
            c.px(px, py, PAMPAS[lvl])

    # Tall center plume arching top-right (y=3..7, outline top at y=2!)
    draw_plume([
        (23, 3, 4), (24, 3, 3), (25, 3, 2),
        (22, 4, 4), (23, 4, 4), (24, 4, 3), (25, 4, 2), (26, 4, 1),
        (23, 5, 3), (24, 5, 3), (25, 5, 2), (26, 5, 1), (27, 5, 0),
        (23, 6, 2), (24, 6, 2), (25, 6, 1),
        (24, 7, 1),
    ])
    # Left plume leaning gently left-up (y=5..8)
    draw_plume([
        (18, 5, 3), (19, 5, 4), (20, 5, 3),
        (17, 6, 2), (18, 6, 4), (19, 6, 3), (20, 6, 2),
        (19, 7, 3), (20, 7, 2), (21, 7, 1),
        (20, 8, 1),
    ])
    # Right drooping plume (y=7..10)
    draw_plume([
        (26, 7, 4), (27, 7, 3), (28, 7, 2),
        (25, 8, 3), (26, 8, 4), (27, 8, 2), (28, 8, 1), (29, 8, 0),
        (26, 9, 2), (27, 9, 1), (28, 9, 0),
    ])

    # Miniature bulbous indigo stoneware vase (x=20..26, y=12..18, resting on table)
    # Flared narrow lip at y=12
    c.hline(21, 24, 12, VASE_INDIGO[3])
    c.px(21, 12, VASE_INDIGO[4])
    c.px(24, 12, VASE_INDIGO[1])
    # Neck at y=13
    c.px(22, 13, VASE_INDIGO[3])
    c.px(23, 13, VASE_INDIGO[1])
    # Plump bulbous vase belly (y=14..18)
    for y in range(14, 19):
        for x in range(20, 27):
            dx = (x - 22.8) / 2.7
            dy = (y - 16.0) / 2.4
            if dx * dx + dy * dy <= 1.0:
                nz = math.sqrt(max(0.0, 1.0 - dx * dx - dy * dy))
                t = clamp01(0.15 + 0.80 * (-0.48 * dx - 0.35 * dy + 0.78 * nz))
                c.px(x, y, bayer_ramp(x, y, t, VASE_INDIGO[:5]))
    # Subtle pale glaze shoulder streak & brass twine band around vase waist
    c.px(21, 15, VASE_INDIGO[5])
    c.px(21, 16, VASE_INDIGO[4])
    c.hline(21, 24, 18, VASE_INDIGO[0])
    c.px(21, 18, VASE_INDIGO[1])
    # Tiny cream ceramic glaze band
    c.px(22, 16, VASE_INDIGO[4])
    c.px(23, 16, VASE_INDIGO[3])
    c.px(24, 16, VASE_INDIGO[1])

    return c.outlined()


PROP_NAMES = ["milk_bowl", "sky_lantern", "picnic_mat", "dango_stand"]


def build_festival_props_sheet() -> np.ndarray:
    """Build 128x32 RGBA sheet (4 cols x 1 row of 32x32)."""
    builders = [draw_milk_bowl, draw_sky_lantern, draw_picnic_mat, draw_dango_stand]
    sheet = np.zeros((32, 128, 4), dtype=np.uint8)
    for i, fn in enumerate(builders):
        sheet[:, i * 32 : (i + 1) * 32] = fn()
    return sheet


# ==============================================================================
# 3. STRICT VERIFICATION SUITE
# ==============================================================================

def verify_sheet(
    arr: np.ndarray,
    name: str,
    expected_w: int,
    expected_h: int,
    cw: int,
    ch: int,
    ground_y_by_cell: dict[tuple[int, int], int],
    centered_cells: set[tuple[int, int]] | None = None,
) -> None:
    """Assert every strict pixel-art technical guarantee."""
    h, w, channels = arr.shape
    assert (w, h, channels) == (expected_w, expected_h, 4), (
        f"{name}: bad shape {(w, h, channels)}, expected {(expected_w, expected_h, 4)}"
    )

    alphas = set(np.unique(arr[:, :, 3]).tolist())
    assert alphas.issubset({0, 255}), f"{name}: non-binary alpha values {sorted(alphas)}"

    empty = arr[:, :, 3] == 0
    assert np.all(arr[empty, :3] == 0), f"{name}: non-zero RGB under alpha=0!"

    cols = w // cw
    rows = h // ch
    seen_hashes: dict[str, tuple[int, int]] = {}

    for r in range(rows):
        for c_idx in range(cols):
            cell = arr[r * ch : (r + 1) * ch, c_idx * cw : (c_idx + 1) * cw]
            a = cell[:, :, 3] > 0
            assert np.any(a), f"{name} cell ({r},{c_idx}): empty!"

            # Zero opaque pixels touching cell borders 0 / max
            assert not np.any(a[0, :]), f"{name} cell ({r},{c_idx}): opaque pixel on top border y=0"
            assert not np.any(a[ch - 1, :]), f"{name} cell ({r},{c_idx}): opaque pixel on bottom border y={ch - 1}"
            assert not np.any(a[:, 0]), f"{name} cell ({r},{c_idx}): opaque pixel on left border x=0"
            assert not np.any(a[:, cw - 1]), f"{name} cell ({r},{c_idx}): opaque pixel on right border x={cw - 1}"

            # Crisp 1px #1c1420 outer outline: every opaque pixel cardinally adjacent to empty MUST be INK
            empty_nb = np.zeros_like(a)
            empty_nb[1:, :] |= ~a[:-1, :]
            empty_nb[:-1, :] |= ~a[1:, :]
            empty_nb[:, 1:] |= ~a[:, :-1]
            empty_nb[:, :-1] |= ~a[:, 1:]
            exterior = a & empty_nb
            ext_pixels = cell[exterior]
            bad_ext = np.any(ext_pixels != np.array(INK, dtype=np.uint8), axis=1)
            assert not np.any(bad_ext), (
                f"{name} cell ({r},{c_idx}): {int(np.sum(bad_ext))} exterior pixels not #1c1420!"
            )

            ys, xs = np.where(a)
            min_y, max_y = int(ys.min()), int(ys.max())
            min_x, max_x = int(xs.min()), int(xs.max())

            # Grounding assertion
            if (r, c_idx) in ground_y_by_cell:
                gy = ground_y_by_cell[(r, c_idx)]
                assert max_y == gy, f"{name} cell ({r},{c_idx}): max_y={max_y}, expected ground y={gy}"
                bottom_px = cell[gy, a[gy, :]]
                assert np.all(bottom_px == np.array(INK, dtype=np.uint8)), (
                    f"{name} cell ({r},{c_idx}): ground row y={gy} has non-INK pixel!"
                )

            # Centered floating check
            if centered_cells and (r, c_idx) in centered_cells:
                cy = 0.5 * (min_y + max_y)
                cx = 0.5 * (min_x + max_x)
                target_cy = 0.5 * (ch - 1)
                target_cx = 0.5 * (cw - 1)
                assert abs(cy - target_cy) <= 1.5 and abs(cx - target_cx) <= 1.5, (
                    f"{name} cell ({r},{c_idx}): bbox center ({cx:.1f},{cy:.1f}) off from ({target_cx:.1f},{target_cy:.1f})"
                )

            digest = hashlib.md5(cell.tobytes()).hexdigest()
            assert digest not in seen_hashes, (
                f"{name} cell ({r},{c_idx}): duplicate of {seen_hashes[digest]}!"
            )
            seen_hashes[digest] = (r, c_idx)


# ==============================================================================
# 4. 4x NEAREST-NEIGHBOR LABELED PREVIEW SHEET + MEADOW CONTEXT SWATCH
# ==============================================================================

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
    "N": ("##.", "#.#", "#.#", "#.#", "#.#"),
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
    "3": ("###", "..#", "###", "..#", "###"),
    "4": ("#.#", "#.#", "###", "..#", "..#"),
    "5": ("###", "#..", "###", "..#", "###"),
    "6": ("###", "#..", "###", "#.#", "###"),
    "7": ("###", "..#", ".#.", ".#.", ".#."),
    "8": ("###", "#.#", "###", "#.#", "###"),
    "9": ("###", "#.#", "###", "..#", "###"),
    "_": ("...", "...", "...", "...", "###"),
    "-": ("...", "...", "###", "...", "..."),
    ":": ("...", ".#.", "...", ".#.", "..."),
    "/": ("..#", "..#", ".#.", "#..", "#.."),
    "(": (".#.", "#..", "#..", "#..", ".#."),
    ")": (".#.", "..#", "..#", "..#", ".#."),
    "|": (".#.", ".#.", ".#.", ".#.", ".#."),
    "+": ("...", ".#.", "###", ".#.", "..."),
    "=": ("...", "###", "...", "###", "..."),
    ".": ("...", "...", "...", "...", ".#."),
    "@": (".##", "#.#", "###", "#..", ".##"),
    " ": ("...", "...", "...", "...", "..."),
}


def draw_text(img: np.ndarray, x: int, y: int, text: str, color: RGBA, scale: int = 2) -> None:
    h, w, _ = img.shape
    cx = x
    for ch in text.upper():
        glyph = FONT_3X5.get(ch, FONT_3X5[" "])
        for gy, row in enumerate(glyph):
            for gx, bit in enumerate(row):
                if bit == "#":
                    y0 = y + gy * scale
                    x0 = cx + gx * scale
                    if 0 <= y0 and y0 + scale <= h and 0 <= x0 and x0 + scale <= w:
                        img[y0 : y0 + scale, x0 : x0 + scale] = color
        cx += 4 * scale


def fill_checker(img: np.ndarray, x: int, y: int, w: int, h: int, tile: int = 8) -> None:
    c0 = np.array([34, 30, 42, 255], dtype=np.uint8)
    c1 = np.array([46, 40, 56, 255], dtype=np.uint8)
    yy = (np.arange(h) // tile)[:, None]
    xx = (np.arange(w) // tile)[None, :]
    mask = ((xx + yy) & 1) == 1
    patch = np.where(mask[:, :, None], c1, c0)
    img[y : y + h, x : x + w] = patch


def blit_rgba(dst: np.ndarray, src: np.ndarray, x: int, y: int, scale: int = 1) -> None:
    if scale > 1:
        src = np.repeat(np.repeat(src, scale, axis=0), scale, axis=1)
    sh, sw, _ = src.shape
    dh, dw, _ = dst.shape
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(dw, x + sw), min(dh, y + sh)
    if x0 >= x1 or y0 >= y1:
        return
    crop = src[y0 - y : y1 - y, x0 - x : x1 - x]
    m = crop[:, :, 3] > 127
    dst_slice = dst[y0:y1, x0:x1]
    dst_slice[m] = crop[m]


def build_meadow_scene(kittens: np.ndarray, props: np.ndarray) -> np.ndarray:
    """Build a 156x54 native-res cozy evening sanctuary meadow swatch for 4x preview."""
    mw, mh = 156, 54
    scene = np.zeros((mh, mw, 4), dtype=np.uint8)

    # Cozy sunset-twilight sky strip on top (y=0..16) w/ Bayer dithering
    sky_ramp = [hx("#2c2547"), hx("#523a63"), hx("#8c4f6b"), hx("#cc7264"), hx("#f2a679")]
    for y in range(17):
        t = y / 16.0
        for x in range(mw):
            scene[y, x] = bayer_ramp(x, y, t, sky_ramp)

    # Tiny distant starry dots in upper sky
    for sx, sy in ((14, 3), (41, 5), (67, 2), (98, 4), (126, 3), (144, 6)):
        scene[sy, sx] = hx("#fff4cc")

    # Distant rolling hedge silhouette (y=13..19)
    for x in range(mw):
        hy = int(round(15.5 + 1.8 * math.sin(x * 0.14) + 0.8 * math.cos(x * 0.31)))
        for y in range(hy, 20):
            scene[y, x] = hx("#233b2e") if y <= hy + 1 else hx("#1b2e24")

    # Cozy Kitty Garden olive-emerald grassy meadow (y=19..53)
    grass_ramp = [hx("#2f5732"), hx("#3f703b"), hx("#538a46"), hx("#6ba350")]
    for y in range(19, mh):
        v = (y - 19) / float(mh - 20)
        for x in range(mw):
            wave = 0.14 * math.sin(x * 0.11 + y * 0.25)
            t = clamp01(0.28 + 0.45 * v + wave)
            scene[y, x] = bayer_ramp(x, y, t, grass_ramp)

    # Subtle meadow grass blades & tiny blossoms
    for i in range(42):
        gx = (i * 37 + 11) % (mw - 4) + 2
        gy = 21 + ((i * 23 + 5) % (mh - 24))
        scene[gy, gx] = hx("#284a2b")
        scene[gy - 1, gx] = hx("#7cb559")
        if i % 5 == 0:
            scene[gy - 1, gx + 1] = hx("#ffd4e2") if (i % 10 == 0) else hx("#fff2ad")

    def ground_shadow(cx: int, cy: int, rx: int, ry: int) -> None:
        for y in range(max(19, cy - ry), min(mh, cy + ry + 1)):
            for x in range(max(0, cx - rx), min(mw, cx + rx + 1)):
                if ((x - cx) / max(1.0, rx)) ** 2 + ((y - cy) / max(1.0, ry)) ** 2 <= 1.0:
                    scene[y, x] = hx("#234227")

    # Place festival props naturally!
    milk_bowl = props[:, 0:32]
    sky_lantern = props[:, 32:64]
    picnic_mat = props[:, 64:96]
    dango_stand = props[:, 96:128]

    # Floating glowing sky lanterns high in the twilight breeze (cleanly framed!)
    blit_rgba(scene, sky_lantern, 90, 0)
    blit_rgba(scene, sky_lantern, 26, 0)

    # Soft ground shadows & grounded props
    ground_shadow(72, 39, 13, 2)
    blit_rgba(scene, picnic_mat, 56, 11)    # bottom y=40

    ground_shadow(132, 40, 11, 2)
    blit_rgba(scene, dango_stand, 116, 11)  # bottom y=40

    ground_shadow(28, 42, 9, 2)
    blit_rgba(scene, milk_bowl, 12, 13)     # bottom y=42

    # Scatter all 6 kitten coats around the evening sanctuary festival!
    placements = [
        (0, 0, 1, 29),    # tuxedo idle approaching milk bowl
        (1, 1, 38, 30),   # calico hop in meadow!
        (2, 2, 85, 29),   # tabby pounce near picnic mat!
        (3, 3, 52, 32),   # cream nap beside sakura blanket!
        (4, 0, 102, 31),  # siamese idle admiring dango stand!
        (5, 1, 139, 31),  # starry_ginger hop by dango!
    ]
    for r, col_idx, kx, ky in placements:
        ground_shadow(kx + 8, ky + 14, 5, 1)
        cell = kittens[r * 16 : (r + 1) * 16, col_idx * 16 : (col_idx + 1) * 16]
        blit_rgba(scene, cell, kx, ky)

    return scene


def build_preview(kittens: np.ndarray, props: np.ndarray) -> np.ndarray:
    """Build crisp 4x nearest-neighbor labeled preview sheet + grassy meadow context swatch."""
    scale = 4
    w, h = 688, 916
    bg = np.full((h, w, 4), hx("#1c1724"), dtype=np.uint8)

    title_col = hx("#ffe7a8")
    sub_col = hx("#d4c7e3")
    label_col = hx("#f5f0fa")
    grid_col = hx("#594f6e")
    ground_tick = hx("#5eead4")

    # Header bar
    bg[0:38, :] = hx("#282033")
    bg[38:40, :] = hx("#5e4b73")
    draw_text(bg, 18, 12, "KITTY GARDEN - SPRINT 23 KITTENS + FESTIVAL PACK (4X)", title_col, scale=2)

    # ---- Section 1: Kittens Sheet (4 cols x 6 rows @ 16x16 * 4 = 64x64 per cell) ----
    draw_text(bg, 18, 52, "KITTENS_SHEET.PNG (64X96 | 4X6 @ 16X16 | GROUND Y=14)", sub_col, scale=2)

    kx0, ky0 = 152, 92
    cell_px = 16 * scale  # 64
    gap = 6
    grid_w = 4 * cell_px + 3 * gap
    grid_h = 6 * cell_px + 5 * gap

    # Column headers
    for ci, cname in enumerate(KITTEN_COLS):
        cx = kx0 + ci * (cell_px + gap) + (cell_px - len(cname) * 8) // 2
        draw_text(bg, cx, ky0 - 16, cname, title_col, scale=2)

    for r, coat in enumerate(KITTEN_COATS):
        ry = ky0 + r * (cell_px + gap)
        lbl = f"{r}:{coat['name']}"
        draw_text(bg, 18, ry + (cell_px - 10) // 2, lbl, label_col, scale=2)
        for ci in range(4):
            rx = kx0 + ci * (cell_px + gap)
            fill_checker(bg, rx, ry, cell_px, cell_px, tile=8)
            # Subtle 1px cell outline frame
            bg[ry - 1, rx - 1 : rx + cell_px + 1] = grid_col
            bg[ry + cell_px, rx - 1 : rx + cell_px + 1] = grid_col
            bg[ry - 1 : ry + cell_px + 1, rx - 1] = grid_col
            bg[ry - 1 : ry + cell_px + 1, rx + cell_px] = grid_col
            # Grounding guide tick at y=14 bottom edge
            gy_px = ry + 14 * scale + (scale - 1)
            bg[gy_px, rx - 4 : rx] = ground_tick
            bg[gy_px, rx + cell_px : rx + cell_px + 4] = ground_tick
            cell = kittens[r * 16 : (r + 1) * 16, ci * 16 : (ci + 1) * 16]
            blit_rgba(bg, cell, rx, ry, scale=scale)

    # Also show 1x + 2x raw sheet reference stamp on the right of kittens grid
    rx_ref = kx0 + grid_w + 34
    draw_text(bg, rx_ref, ky0 - 16, "2X RAW", title_col, scale=2)
    fill_checker(bg, rx_ref, ky0, 64 * 2, 96 * 2, tile=8)
    blit_rgba(bg, kittens, rx_ref, ky0, scale=2)
    bg[ky0 - 1, rx_ref - 1 : rx_ref + 129] = grid_col
    bg[ky0 + 192, rx_ref - 1 : rx_ref + 129] = grid_col

    draw_text(bg, rx_ref, ky0 + 212, "1X RAW", title_col, scale=2)
    fill_checker(bg, rx_ref, ky0 + 228, 64, 96, tile=4)
    blit_rgba(bg, kittens, rx_ref, ky0 + 228, scale=1)

    draw_text(bg, rx_ref, ky0 + 344, "CYAN TICK", ground_tick, scale=2)
    draw_text(bg, rx_ref, ky0 + 360, "= GROUND Y", sub_col, scale=2)

    # ---- Section 2: Festival Props (4 cols x 1 row @ 32x32 * 4 = 128x128 per cell) ----
    py_hdr = ky0 + grid_h + 22
    draw_text(bg, 18, py_hdr, "FESTIVAL_PROPS.PNG (128X32 | 4X1 @ 32X32 | GROUND Y=29)", sub_col, scale=2)

    px0, py0 = 32, py_hdr + 22
    pcell = 32 * scale  # 128
    pgap = 16
    for i, pname in enumerate(PROP_NAMES):
        rx = px0 + i * (pcell + pgap)
        fill_checker(bg, rx, py0, pcell, pcell, tile=8)
        bg[py0 - 1, rx - 1 : rx + pcell + 1] = grid_col
        bg[py0 + pcell, rx - 1 : rx + pcell + 1] = grid_col
        bg[py0 - 1 : py0 + pcell + 1, rx - 1] = grid_col
        bg[py0 - 1 : py0 + pcell + 1, rx + pcell] = grid_col

        if i != 1:
            gy_px = py0 + 29 * scale + (scale - 1)
            bg[gy_px, rx - 5 : rx] = ground_tick
            bg[gy_px, rx + pcell : rx + pcell + 5] = ground_tick
        else:
            cy_px = py0 + 16 * scale
            bg[cy_px, rx - 5 : rx] = title_col
            bg[cy_px, rx + pcell : rx + pcell + 5] = title_col

        cell = props[:, i * 32 : (i + 1) * 32]
        blit_rgba(bg, cell, rx, py0, scale=scale)
        tag = f"{i}:{pname}"
        tx = rx + (pcell - len(tag) * 8) // 2
        draw_text(bg, tx, py0 + pcell + 6, tag, label_col, scale=2)

    # ---- Section 3: Evening Grassy Meadow Context Swatch (4x) ----
    my_hdr = py0 + pcell + 28
    draw_text(bg, 18, my_hdr, "EVENING SANCTUARY MEADOW CONTEXT SWATCH (4X)", sub_col, scale=2)
    meadow = build_meadow_scene(kittens, props)
    mx0 = (w - meadow.shape[1] * scale) // 2
    my0 = my_hdr + 18
    mw_s = meadow.shape[1] * scale
    mh_s = meadow.shape[0] * scale
    bg[my0 - 2 : my0 + mh_s + 2, mx0 - 2 : mx0 + mw_s + 2] = hx("#5e4b73")
    blit_rgba(bg, meadow, mx0, my0, scale=scale)

    return bg


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:16]


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Sprint 23 Kittens & Festival Props pack.")
    parser.add_argument("--no-preview", action="store_true", help="Skip generating 4x preview image.")
    args = parser.parse_args()

    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    kittens = build_kittens_sheet()
    props = build_festival_props_sheet()

    # Strict technical verification before saving
    kitten_ground = {(r, c): 14 for r in range(6) for c in range(4)}
    verify_sheet(kittens, "kittens_sheet.png", 64, 96, 16, 16, kitten_ground)

    prop_ground = {(0, 0): 29, (0, 2): 29, (0, 3): 29}
    verify_sheet(props, "festival_props.png", 128, 32, 32, 32, prop_ground, centered_cells={(0, 1)})

    # Save sheets
    Image.fromarray(kittens, mode="RGBA").save(KITTENS_PATH, optimize=False)
    Image.fromarray(props, mode="RGBA").save(PROPS_PATH, optimize=False)

    # Re-read from disk & re-verify roundtrip fidelity
    k_disk = np.array(Image.open(KITTENS_PATH).convert("RGBA"))
    p_disk = np.array(Image.open(PROPS_PATH).convert("RGBA"))
    assert np.array_equal(k_disk, kittens), "kittens_sheet.png roundtrip mismatch!"
    assert np.array_equal(p_disk, props), "festival_props.png roundtrip mismatch!"

    print(f"[OK] {KITTENS_PATH.relative_to(ROOT)}  64x96 RGBA  sha256={sha256_file(KITTENS_PATH)}")
    print(f"[OK] {PROPS_PATH.relative_to(ROOT)} 128x32 RGBA  sha256={sha256_file(PROPS_PATH)}")

    if not args.no_preview:
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        prev = build_preview(kittens, props)
        Image.fromarray(prev, mode="RGBA").save(PREVIEW_PATH, optimize=False)
        print(f"[OK] {PREVIEW_PATH.relative_to(ROOT)} {prev.shape[1]}x{prev.shape[0]} RGBA")

    print("[PASS] All binary alpha, zero-RGB-under-alpha0, border-margin, #1c1420 outline & grounding checks passed!")


if __name__ == "__main__":
    main()
