"""
Deterministic Hand-Pixelled Proportional BMFont Generator
Kitty Garden: Whiskers & Waves (Sprint 10 — GOAL-10)

Generates 3 crisp binary-alpha ([0, 255]) AngelCode XML + PNG BMFont atlases
compatible with Phaser 3.90 `this.load.bitmapFont(key, pngUrl, xmlUrl)`:
  1. public/assets/fonts/pixel_sm_outline.{png,xml}  (lineHeight=13, base=10, white + #1a121e outline/shadow)
  2. public/assets/fonts/pixel_sm_plain.{png,xml}    (lineHeight=13, base=10, pure white, identical metrics)
  3. public/assets/fonts/pixel_lg_outline.{png,xml}  (lineHeight=16, base=12, bold display + #1a121e outline/shadow)

Full coverage (254 glyphs per font):
  - Printable ASCII 32..126 (95 glyphs)
  - All 134 canonical precomposed Vietnamese Unicode letters (67 upper + 67 lower)
  - 25 UI & punctuation BMP symbols

Usage:
    py tools/generate_font.py
    py tools/generate_font.py --preview
"""

from __future__ import annotations

import argparse
import unicodedata
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple
from xml.sax.saxutils import escape

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
FONTS_DIR = ROOT / "public" / "assets" / "fonts"
ARTIFACTS_DIR = ROOT / "artifacts"

WHITE = (255, 255, 255, 255)
OUTLINE = (26, 18, 30, 255)  # #1a121e crisp deep ink outline + shadow
TRANSPARENT = (0, 0, 0, 0)

# All 134 canonical precomposed Vietnamese Unicode letters (67 upper + 67 lower)
VIETNAMESE_CHARS = (
    "ÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝ"
    "àáâãèéêìíòóôõùúý"
    "ĂăĐđĨĩŨũƠơƯư"
    "ẠạẢảẤấẦầẨẩẪẫẬậ"
    "ẮắẰằẲẳẴẵẶặ"
    "ẸẹẺẻẼẽẾếỀềỂểỄễỆệ"
    "ỈỉỊị"
    "ỌọỎỏỐốỒồỔổỖỗỘộ"
    "ỚớỜờỞởỠỡỢợ"
    "ỤụỦủỨứỪừỬửỮữỰự"
    "ỲỳỴỵỶỷỸỹ"
)

UI_SYMBOLS = (
    "\u00d7"  # ×
    "\u00b7"  # ·
    "\u00b0"  # °
    "\u2013"  # –
    "\u2014"  # —
    "\u2018"  # ‘
    "\u2019"  # ’
    "\u201c"  # “
    "\u201d"  # ”
    "\u2022"  # •
    "\u2026"  # …
    "\u2190"  # ←
    "\u2191"  # ↑
    "\u2192"  # →
    "\u2193"  # ↓
    "\u221e"  # ∞
    "\u25b6"  # ▶
    "\u25c0"  # ◀
    "\u2605"  # ★
    "\u2665"  # ♥
    "\u2699"  # ⚙
    "\u26a1"  # ⚡
    "\u2713"  # ✓
    "\u2728"  # ✨
    "\u266b"  # ♫
)

assert len(VIETNAMESE_CHARS) == 134 and len(set(VIETNAMESE_CHARS)) == 134
assert len(UI_SYMBOLS) == 25 and len(set(UI_SYMBOLS)) == 25

ALL_CHARS: List[str] = [chr(c) for c in range(32, 127)] + list(VIETNAMESE_CHARS) + list(UI_SYMBOLS)
assert len(ALL_CHARS) == len(set(ALL_CHARS)) == 254


# =============================================================================
# BITMAP HELPERS
# =============================================================================
def parse_mask(rows: Sequence[str]) -> np.ndarray:
    """Convert ASCII '#' / '.' rows into a boolean (H, W) numpy mask."""
    if not rows:
        return np.zeros((0, 0), dtype=bool)
    w = max(len(r) for r in rows)
    h = len(rows)
    m = np.zeros((h, w), dtype=bool)
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch == "#":
                m[y, x] = True
    return m


def stamp(canvas: np.ndarray, mask: np.ndarray, ox: int, oy: int) -> None:
    """OR-stamp a boolean mask onto canvas at integer (ox, oy)."""
    ch, cw = canvas.shape
    mh, mw = mask.shape
    for y in range(mh):
        dy = oy + y
        if dy < 0 or dy >= ch:
            continue
        for x in range(mw):
            if mask[y, x]:
                dx = ox + x
                if 0 <= dx < cw:
                    canvas[dy, dx] = True


def render_outlined_rgba(mask: np.ndarray, add_outline: bool) -> Image.Image:
    """
    Convert a boolean foreground mask (already padded with >=1px border when outlined)
    into strictly binary-alpha RGBA.
    Outline = 4-neighbor 1px dark rim + 1px bottom-right (dx+1, dy+1) hard drop shadow.
    """
    h, w = mask.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)
    if add_outline:
        edge = np.zeros((h, w), dtype=bool)
        if h > 1:
            edge[1:, :] |= mask[:-1, :]
            edge[:-1, :] |= mask[1:, :]
        if w > 1:
            edge[:, 1:] |= mask[:, :-1]
            edge[:, :-1] |= mask[:, 1:]
        # Hard 1px bottom-right diagonal drop shadow (dx+1, dy+1) for crisp 16-bit legibility
        if h > 1 and w > 1:
            edge[1:, 1:] |= mask[:-1, :-1]
        edge &= ~mask
        out[edge] = OUTLINE
    out[mask] = WHITE
    return Image.fromarray(out, mode="RGBA")


def decompose_vn(ch: str) -> Tuple[str, Optional[str], Optional[str]]:
    """
    Return (base_letter, shape_mark, tone_mark) for a Vietnamese precomposed letter.
    shape_mark in {None, 'circumflex', 'breve', 'horn', 'stroke'}
    tone_mark in {None, 'acute', 'grave', 'hook', 'tilde', 'dot'}
    """
    if ch == "Đ":
        return ("D", "stroke", None)
    if ch == "đ":
        return ("d", "stroke", None)
    decomp = unicodedata.normalize("NFD", ch)
    base = decomp[0]
    shape = None
    tone = None
    for m in decomp[1:]:
        cp = ord(m)
        if cp == 0x0302:
            shape = "circumflex"
        elif cp == 0x0306:
            shape = "breve"
        elif cp == 0x031B:
            shape = "horn"
        elif cp == 0x0301:
            tone = "acute"
        elif cp == 0x0300:
            tone = "grave"
        elif cp == 0x0309:
            tone = "hook"
        elif cp == 0x0303:
            tone = "tilde"
        elif cp == 0x0323:
            tone = "dot"
        else:
            raise ValueError(f"Unexpected combining mark U+{cp:04X} for {ch!r}")
    return (base, shape, tone)


# =============================================================================
# SMALL PROPORTIONAL PIXEL FONT (cap=7px at y=3..9, x-height=5px at y=5..9,
# descender=2px to y=11, lineHeight=13, base=10)
# =============================================================================
# Format: char -> (top_y_in_line, rows)  where baseline bottom white pixel = row 9
SM_GLYPHS: Dict[str, Tuple[int, List[str]]] = {
    # --- UPPERCASE A-Z (cap height 7px: y=3..9) ---
    "A": (3, [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"]),
    "B": (3, ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."]),
    "C": (3, [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."]),
    "D": (3, ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."]),
    "E": (3, ["####", "#...", "#...", "###.", "#...", "#...", "####"]),
    "F": (3, ["####", "#...", "#...", "###.", "#...", "#...", "#..."]),
    "G": (3, [".###.", "#...#", "#....", "#..##", "#...#", "#...#", ".###."]),
    "H": (3, ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"]),
    "I": (3, ["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"]),
    "J": (3, ["..###", "...#.", "...#.", "...#.", "#..#.", "#..#.", ".##.."]),
    "K": (3, ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"]),
    "L": (3, ["#...", "#...", "#...", "#...", "#...", "#...", "####"]),
    "M": (3, ["#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#", "#...#"]),
    "N": (3, ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"]),
    "O": (3, [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."]),
    "P": (3, ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."]),
    "Q": (3, [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"]),
    "R": (3, ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"]),
    "S": (3, [".####", "#....", "#....", ".###.", "....#", "....#", "####."]),
    "T": (3, ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."]),
    "U": (3, ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."]),
    "V": (3, ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."]),
    "W": (3, ["#...#", "#...#", "#...#", "#...#", "#.#.#", "##.##", "#...#"]),
    "X": (3, ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"]),
    "Y": (3, ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."]),
    "Z": (3, ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"]),

    # --- LOWERCASE a-z (x-height 5px: y=5..9, ascender y=3..9, descender to y=11) ---
    "a": (5, [".###.", "....#", ".####", "#...#", ".####"]),
    "b": (3, ["#...", "#...", "###.", "#..#", "#..#", "#..#", "###."]),
    "c": (5, [".###", "#...", "#...", "#...", ".###"]),
    "d": (3, ["...#", "...#", ".###", "#..#", "#..#", "#..#", ".###"]),
    "e": (5, [".##.", "#..#", "####", "#...", ".###"]),
    "f": (3, [".##", "#..", "###", "#..", "#..", "#..", "#.."]),
    "g": (5, [".###", "#..#", "#..#", "#..#", ".###", "...#", "###."]),
    "h": (3, ["#...", "#...", "###.", "#..#", "#..#", "#..#", "#..#"]),
    "i": (3, ["#", ".", "#", "#", "#", "#", "#"]),
    "j": (3, [".#", "..", ".#", ".#", ".#", ".#", ".#", ".#", "#."]),
    "k": (3, ["#...", "#...", "#..#", "#.#.", "##..", "#.#.", "#..#"]),
    "l": (3, ["#", "#", "#", "#", "#", "#", "#"]),
    "m": (5, ["##.##", "#.#.#", "#.#.#", "#.#.#", "#...#"]),
    "n": (5, ["###.", "#..#", "#..#", "#..#", "#..#"]),
    "o": (5, [".##.", "#..#", "#..#", "#..#", ".##."]),
    "p": (5, ["###.", "#..#", "#..#", "#..#", "###.", "#...", "#..."]),
    "q": (5, [".###", "#..#", "#..#", "#..#", ".###", "...#", "...#"]),
    "r": (5, ["#.##", "##..", "#...", "#...", "#..."]),
    "s": (5, [".###", "#...", ".##.", "...#", "###."]),
    "t": (3, [".#.", ".#.", "###", ".#.", ".#.", ".#.", "..#"]),
    "u": (5, ["#..#", "#..#", "#..#", "#..#", ".###"]),
    "v": (5, ["#...#", "#...#", "#...#", ".#.#.", "..#.."]),
    "w": (5, ["#...#", "#...#", "#.#.#", "#.#.#", ".#.#."]),
    "x": (5, ["#..#", "#..#", ".##.", "#..#", "#..#"]),
    "y": (5, ["#..#", "#..#", "#..#", "#..#", ".###", "...#", "###."]),
    "z": (5, ["####", "..#.", ".#..", "#...", "####"]),

    # --- DIGITS 0-9 (height 7px: y=3..9) ---
    "0": (3, [".##.", "#..#", "#.##", "##.#", "#..#", "#..#", ".##."]),
    "1": (3, [".#.", "##.", ".#.", ".#.", ".#.", ".#.", "###"]),
    "2": (3, [".##.", "#..#", "...#", "..#.", ".#..", "#...", "####"]),
    "3": (3, ["###.", "...#", "...#", ".##.", "...#", "...#", "###."]),
    "4": (3, ["#..#", "#..#", "#..#", "####", "...#", "...#", "...#"]),
    "5": (3, ["####", "#...", "#...", "###.", "...#", "...#", "###."]),
    "6": (3, [".##.", "#...", "#...", "###.", "#..#", "#..#", ".##."]),
    "7": (3, ["####", "...#", "...#", "..#.", ".#..", ".#..", ".#.."]),
    "8": (3, [".##.", "#..#", "#..#", ".##.", "#..#", "#..#", ".##."]),
    "9": (3, [".##.", "#..#", "#..#", ".###", "...#", "...#", ".##."]),

    # --- ASCII PUNCTUATION ---
    "!": (3, ["#", "#", "#", "#", "#", ".", "#"]),
    '"': (3, ["#.#", "#.#"]),
    "#": (3, [".#.#.", "#####", ".#.#.", ".#.#.", "#####", ".#.#."]),
    "$": (2, ["..#..", ".####", "#.#..", ".###.", "..#.#", "####.", "..#.."]),
    "%": (3, ["##..#", "##.#.", "..#..", ".#...", "#..##", "...##"]),
    "&": (3, [".##..", "#..#.", ".##..", "#.#.#", "#..#.", "#..#.", ".##.#"]),
    "'": (3, ["#", "#"]),
    "(": (3, [".#", "#.", "#.", "#.", "#.", "#.", ".#"]),
    ")": (3, ["#.", ".#", ".#", ".#", ".#", ".#", "#."]),
    "*": (4, ["#.#", ".#.", "###", ".#.", "#.#"]),
    "+": (4, ["..#..", "..#..", "#####", "..#..", "..#.."]),
    ",": (8, [".#", ".#", "#."]),
    "-": (6, ["###"]),
    ".": (9, ["#"]),
    "/": (3, ["...#", "...#", "..#.", "..#.", ".#..", "#...", "#..."]),
    ":": (5, ["#", ".", ".", ".", "#"]),
    ";": (5, [".#", "..", "..", "..", ".#", ".#", "#."]),
    "<": (4, ["..#", ".#.", "#..", ".#.", "..#"]),
    "=": (5, ["####", "....", "####"]),
    ">": (4, ["#..", ".#.", "..#", ".#.", "#.."]),
    "?": (3, [".##.", "#..#", "...#", "..#.", ".#..", "....", ".#.."]),
    "@": (3, [".###.", "#...#", "#.##.", "#.#.#", "#.###", "#....", ".###."]),
    "[": (3, ["##", "#.", "#.", "#.", "#.", "#.", "##"]),
    "\\": (3, ["#...", "#...", ".#..", "..#.", "..#.", "...#", "...#"]),
    "]": (3, ["##", ".#", ".#", ".#", ".#", ".#", "##"]),
    "^": (3, [".#.", "#.#"]),
    "_": (10, ["####"]),
    "`": (3, ["#.", ".#"]),
    "{": (3, [".##", ".#.", ".#.", "#..", ".#.", ".#.", ".##"]),
    "|": (3, ["#", "#", "#", "#", "#", "#", "#"]),
    "}": (3, ["##.", ".#.", ".#.", "..#", ".#.", ".#.", "##."]),
    "~": (6, [".#.#", "#.#."]),

    # --- UI & PUNCTUATION BMP SYMBOLS (25 glyphs) ---
    "\u00d7": (5, ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"]),  # ×
    "\u00b7": (6, ["#"]),                                           # ·
    "\u00b0": (3, [".#.", "#.#", ".#."]),                           # °
    "\u2013": (6, ["####"]),                                        # –
    "\u2014": (6, ["######"]),                                      # —
    "\u2018": (3, [".#", "#.", "#."]),                               # ‘
    "\u2019": (3, [".#", ".#", "#."]),                               # ’
    "\u201c": (3, [".#.#", "#.#.", "#.#."]),                         # “
    "\u201d": (3, [".#.#", ".#.#", "#.#."]),                         # ”
    "\u2022": (5, [".#.", "###", ".#."]),                           # •
    "\u2026": (9, ["#.#.#"]),                                       # …
    "\u2190": (4, ["..#..", ".#...", "#####", ".#...", "..#.."]),   # ←
    "\u2191": (4, ["..#..", ".###.", "#.#.#", "..#..", "..#.."]),   # ↑
    "\u2192": (4, ["..#..", "...#.", "#####", "...#.", "..#.."]),   # →
    "\u2193": (4, ["..#..", "..#..", "#.#.#", ".###.", "..#.."]),   # ↓
    "\u221e": (5, [".##..##.", "#..##..#", "#..##..#", ".##..##."]), # ∞
    "\u25b6": (4, ["#...", "##..", "###.", "##..", "#..."]),        # ▶
    "\u25c0": (4, ["...#", "..##", ".###", "..##", "...#"]),        # ◀
    "\u2605": (3, ["...#...", "...#...", "#######", ".#####.", "..###..", ".##.##.", "#.....#"]),  # ★
    "\u2665": (4, [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."]),             # ♥
    "\u2699": (3, ["..#.#..", ".#####.", "##...##", ".#.#.#.", "##...##", ".#####.", "..#.#.."]),  # ⚙
    "\u26a1": (3, ["...##", "..##.", ".##..", "#####", "..##.", ".##..", "##..."]),                 # ⚡
    "\u2713": (4, [".....#", "....#.", "...#..", "#.#...", ".#...."]),                              # ✓
    "\u2728": (3, ["..#....", "..#....", "#####..", "..#..#.", "..#.###", ".....#."]),            # ✨
    "\u266b": (3, ["..#####", "..#...#", "..#...#", "..#...#", "###.###", "###.###", ".#...#."]),  # ♫
}

# Shortened 6px uppercase vowel bases (y=4..9) for accented uppercase Vietnamese letters
# Leaves y=1..2 for crisp diacritics + y=3 empty separation gap + y=0 top dark outline!
SM_UPPER_SHORT: Dict[str, List[str]] = {
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#"],
    "E": ["####", "#...", "###.", "#...", "#...", "####"],
    "I": ["###", ".#.", ".#.", ".#.", ".#.", "###"],
    "O": [".###.", "#...#", "#...#", "#...#", "#...#", ".###."],
    "U": ["#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "Y": ["#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
}

# Compact 5px uppercase vowel bases for double-stacked uppercase (Â/Ă/Ê/Ô + tone when 3px tall)
SM_UPPER_5: Dict[str, List[str]] = {
    "A": [".###.", "#...#", "#####", "#...#", "#...#"],
    "E": ["####", "#...", "###.", "#...", "####"],
    "O": [".###.", "#...#", "#...#", "#...#", ".###."],
}

# Dotless lowercase 'i' (y=5..9) for ì í ỉ ĩ
SM_LOWER_DOTLESS_I = ["#", "#", "#", "#", "#"]

# Small-font diacritic bitmaps (all crisp 2px or 3px tall, zero mush!)
SM_SINGLE_MARKS: Dict[str, List[str]] = {
    "acute":      [".#", "#."],
    "grave":      ["#.", ".#"],
    "hook":       ["##", ".#"],      # Clean crisp 2px? Better 3px on lowercase!
    "tilde":      [".##", "##."],
    "circumflex": [".#.", "#.#"],
    "breve":      ["#.#", ".#."],
}

# Crisp 3px-tall lowercase & compact Vietnamese question-curl 'dấu hỏi' (never looks like a ring!)
SM_HOOK_3 = ["##.", "..#", ".#."]
SM_TILDE_3 = [".#.#", "#.#."]

# Side-tucked 3px-tall DOUBLE diacritics (shape + tone) — ZERO pixel fusion, unmistakable!
SM_DOUBLE_MARKS: Dict[Tuple[str, str], List[str]] = {
    # circumflex (^) + tone
    ("circumflex", "acute"): [
        "....#",
        ".#.#.",
        "#.#..",
    ],
    ("circumflex", "grave"): [
        "#....",
        ".#.#.",
        "..#.#",
    ],
    ("circumflex", "hook"): [
        "..##.",
        ".#..#",
        "#.#..",
    ],
    ("circumflex", "tilde"): [
        "....#.#",
        ".#.#.#.",
        "#.#....",
    ],
    # breve (u-arc) + tone
    ("breve", "acute"): [
        "....#",
        "#.##.",
        ".#...",
    ],
    ("breve", "grave"): [
        "#....",
        ".##.#",
        "...#.",
    ],
    ("breve", "hook"): [
        "...##",
        "#.#.#",
        ".#...",
    ],
    ("breve", "tilde"): [
        "....#.#",
        "#.##.#.",
        ".#.....",
    ],
}


def build_sm_mask(ch: str) -> Tuple[np.ndarray, int]:
    """
    Build a (13, W_canvas) boolean white-pixel mask for `ch` in pixel_sm coordinates:
      - y=0 is reserved empty for top outline pixel!
      - baseline bottom white pixel = y=9 (base=10)
      - descenders / dot-below reach y=11 (leaving y=12 for bottom outline/shadow!)
    Returns (mask_with_1px_lr_padding, base_xadvance).
    """
    if ch == " ":
        return np.zeros((0, 0), dtype=bool), 3

    if ch in SM_GLYPHS:
        top_y, rows = SM_GLYPHS[ch]
        bm = parse_mask(rows)
        bh, bw = bm.shape
        # Extra 1px left + 1px right padding for outline
        canvas = np.zeros((13, bw + 2), dtype=bool)
        stamp(canvas, bm, 1, top_y)
        xadv = bw + 1
        return canvas, xadv

    # Vietnamese precomposed letter!
    base, shape, tone = decompose_vn(ch)
    is_upper = base.isupper()

    if shape == "stroke":
        top_y, rows = SM_GLYPHS[base]
        bm = parse_mask(rows)
        bh, bw = bm.shape
        if base == "D":
            # Crisp crossbar extending 1px left of D stem!
            canvas = np.zeros((13, bw + 3), dtype=bool)
            stamp(canvas, bm, 2, top_y)
            canvas[6, 1:5] = True
            return canvas, bw + 2
        else:
            # đ: crossbar across upper vertical ascender on right!
            canvas = np.zeros((13, bw + 3), dtype=bool)
            stamp(canvas, bm, 1, top_y)
            canvas[4, bw - 1:bw + 2] = True
            return canvas, bw + 2

    # Choose base bitmap & vertical position (bottom always stays at y=9!)
    has_top_shape = shape in ("circumflex", "breve")
    has_top_tone = tone in ("acute", "grave", "hook", "tilde")
    has_dot = (tone == "dot")

    if is_upper:
        if has_top_shape and has_top_tone:
            base_rows = SM_UPPER_5[base]
            base_y = 5  # Leaves y=1..3 (3 full rows!) + y=4 clean gap + y=0 top outline!
        elif has_top_shape or has_top_tone:
            base_rows = SM_UPPER_SHORT[base]
            base_y = 4  # Leaves y=1..2 (2 rows!) + y=3 clean gap + y=0 top outline!
        else:
            base_y, base_rows = SM_GLYPHS[base]
    else:
        if base == "i" and has_top_tone:
            base_rows = SM_LOWER_DOTLESS_I
            base_y = 5
        else:
            base_y, base_rows = SM_GLYPHS[base]

    bm = parse_mask(base_rows)
    bh, bw = bm.shape

    # Determine horn extension on right for Ơ/ơ/Ư/ư
    horn_ext = 0
    if shape == "horn":
        horn_ext = 2 if (is_upper or base == "u") else 1

    # Select top accent bitmap
    top_bm: Optional[np.ndarray] = None
    top_y = 1
    if has_top_shape and has_top_tone:
        assert shape is not None and tone is not None
        top_bm = parse_mask(SM_DOUBLE_MARKS[(shape, tone)])
        top_y = 1  # spans y=1..3 -> clean gap at y=4 -> base at y=5..9!
    elif has_top_shape:
        assert shape is not None
        top_bm = parse_mask(SM_SINGLE_MARKS[shape])
        top_y = 1 if is_upper else 2  # gap at y=3 (upper) or y=4 (lower)!
    elif has_top_tone:
        assert tone is not None
        if not is_upper and tone == "hook":
            top_bm = parse_mask(SM_HOOK_3)
            top_y = 1
        elif tone == "tilde":
            top_bm = parse_mask(SM_TILDE_3)
            top_y = 1 if is_upper else 2
        elif is_upper and tone == "hook":
            top_bm = parse_mask(["##.", "..#"])
            top_y = 1
        else:
            top_bm = parse_mask(SM_SINGLE_MARKS[tone])
            top_y = 1 if is_upper else 2

    aw = top_bm.shape[1] if top_bm is not None else 0
    core_w = max(bw + horn_ext, aw)
    # Give narrow 'i' w/ wide accent (ì/í/ỉ/ĩ) comfortable width
    canvas_w = core_w + 2
    canvas = np.zeros((13, canvas_w), dtype=bool)

    # Center base letter inside core_w (offset +1 for left outline gutter)
    base_ox = 1 + (core_w - (bw + horn_ext)) // 2
    stamp(canvas, bm, base_ox, base_y)

    # Stamp authentic Vietnamese horn on upper-right side of O/o/U/u!
    if shape == "horn":
        hx_r = base_ox + bw
        if base == "O":
            canvas[base_y, hx_r] = True
            canvas[base_y + 1, hx_r] = True
            canvas[base_y + 1, hx_r - 1] = True
        elif base == "o":
            canvas[base_y, hx_r] = True
            canvas[base_y + 1, hx_r] = True
            canvas[base_y, hx_r - 1] = True
        elif base == "U":
            canvas[base_y, hx_r] = True
            canvas[base_y + 1, hx_r] = True
            canvas[base_y + 1, hx_r - 1] = True
        elif base == "u":
            canvas[base_y, hx_r] = True
            canvas[base_y + 1, hx_r] = True
            canvas[base_y + 2, hx_r - 1] = True

    # Center top accent over base letter body!
    if top_bm is not None:
        base_cx = base_ox + bw // 2
        acc_ox = max(1, min(canvas_w - 1 - aw, base_cx - aw // 2))
        stamp(canvas, top_bm, acc_ox, top_y)

    # Dot-below (nặng) centered cleanly at y=11 (y=10 blank gap below y=9 baseline!)
    if has_dot:
        dot_x = base_ox + (bw - 1) // 2
        if base in ("y",):
            # Keep y top at exact x-height y=5 so ỵ aligns cleanly with ỳ / ỷ / ỹ!
            canvas[:, :] = False
            y_short = parse_mask(["#..#", "#..#", ".###", "...#", "###."])
            stamp(canvas, y_short, base_ox, 5)  # y=5..9 -> clean gap y=10 -> dot y=11!
            canvas[11, base_ox + 1] = True
        else:
            canvas[11, dot_x] = True

    xadv = core_w + 1
    return canvas, xadv


# =============================================================================
# LARGE BOLD DISPLAY PIXEL FONT (cap=9px at y=3..11, x-height=6px at y=6..11,
# descender=2px to y=13, lineHeight=16, base=12) — 2px bold vertical strokes!
# =============================================================================
LG_GLYPHS: Dict[str, Tuple[int, List[str]]] = {
    # --- UPPERCASE A-Z (cap height 9px: y=3..11, bold 2px stems!) ---
    "A": (3, [".####.", "##..##", "##..##", "##..##", "######", "######", "##..##", "##..##", "##..##"]),
    "B": (3, ["#####.", "##..##", "##..##", "#####.", "#####.", "##..##", "##..##", "##..##", "#####."]),
    "C": (3, [".####.", "##..##", "##....", "##....", "##....", "##....", "##....", "##..##", ".####."]),
    "D": (3, ["####..", "##.##.", "##..##", "##..##", "##..##", "##..##", "##..##", "##.##.", "####.."]),
    "E": (3, ["#####", "##...", "##...", "####.", "####.", "##...", "##...", "##...", "#####"]),
    "F": (3, ["#####", "##...", "##...", "####.", "####.", "##...", "##...", "##...", "##..."]),
    "G": (3, [".####.", "##..##", "##....", "##....", "##.###", "##..##", "##..##", "##..##", ".####."]),
    "H": (3, ["##..##", "##..##", "##..##", "######", "######", "##..##", "##..##", "##..##", "##..##"]),
    "I": (3, ["####", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", "####"]),
    "J": (3, ["..####", "...##.", "...##.", "...##.", "...##.", "##.##.", "##.##.", "##.##.", ".###.."]),
    "K": (3, ["##..##", "##..##", "##.##.", "####..", "###...", "####..", "##.##.", "##..##", "##..##"]),
    "L": (3, ["##...", "##...", "##...", "##...", "##...", "##...", "##...", "#####", "#####"]),
    "M": (3, ["##...##", "###.###", "#######", "##.#.##", "##...##", "##...##", "##...##", "##...##", "##...##"]),
    "N": (3, ["##..##", "###.##", "###.##", "######", "##.###", "##.###", "##..##", "##..##", "##..##"]),
    "O": (3, [".####.", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."]),
    "P": (3, ["#####.", "##..##", "##..##", "##..##", "#####.", "##....", "##....", "##....", "##...."]),
    "Q": (3, [".####.", "##..##", "##..##", "##..##", "##..##", "##..##", "##.###", "##.##.", ".##.##"]),
    "R": (3, ["#####.", "##..##", "##..##", "##..##", "#####.", "##.##.", "##..##", "##..##", "##..##"]),
    "S": (3, [".#####", "##....", "##....", ".####.", "..####", "....##", "....##", "##..##", ".####."]),
    "T": (3, ["######", "######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##.."]),
    "U": (3, ["##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."]),
    "V": (3, ["##..##", "##..##", "##..##", "##..##", "##..##", "##..##", ".####.", ".####.", "..##.."]),
    "W": (3, ["##...##", "##...##", "##...##", "##...##", "##...##", "##.#.##", "#######", "###.###", "##...##"]),
    "X": (3, ["##..##", "##..##", ".####.", "..##..", "..##..", "..##..", ".####.", "##..##", "##..##"]),
    "Y": (3, ["##..##", "##..##", "##..##", ".####.", "..##..", "..##..", "..##..", "..##..", "..##.."]),
    "Z": (3, ["######", "....##", "...##.", "...##.", "..##..", ".##...", ".##...", "##....", "######"]),

    # --- LOWERCASE a-z (x-height 6px: y=6..11, ascender y=3..11, descender to y=13) ---
    "a": (6, [".####.", "....##", ".#####", "##..##", "##..##", ".#####"]),
    "b": (3, ["##...", "##...", "##...", "####.", "##.##", "##.##", "##.##", "##.##", "####."]),
    "c": (6, [".####", "##...", "##...", "##...", "##...", ".####"]),
    "d": (3, ["...##", "...##", "...##", ".####", "##.##", "##.##", "##.##", "##.##", ".####"]),
    "e": (6, [".###.", "##.##", "#####", "##...", "##...", ".####"]),
    "f": (3, [".###", "##..", "##..", "####", "##..", "##..", "##..", "##..", "##.."]),
    "g": (6, [".####", "##.##", "##.##", "##.##", "##.##", ".####", "...##", "####."]),
    "h": (3, ["##...", "##...", "##...", "####.", "##.##", "##.##", "##.##", "##.##", "##.##"]),
    "i": (3, ["##", "##", "..", "##", "##", "##", "##", "##", "##"]),
    "j": (3, [".##", ".##", "...", ".##", ".##", ".##", ".##", ".##", ".##", ".##", "##."]),
    "k": (3, ["##...", "##...", "##...", "##.##", "####.", "###..", "####.", "##.##", "##.##"]),
    "l": (3, ["##", "##", "##", "##", "##", "##", "##", "##", "##"]),
    "m": (6, ["###.###", "##.#.##", "##.#.##", "##.#.##", "##.#.##", "##...##"]),
    "n": (6, ["####.", "##.##", "##.##", "##.##", "##.##", "##.##"]),
    "o": (6, [".###.", "##.##", "##.##", "##.##", "##.##", ".###."]),
    "p": (6, ["####.", "##.##", "##.##", "##.##", "##.##", "####.", "##...", "##..."]),
    "q": (6, [".####", "##.##", "##.##", "##.##", "##.##", ".####", "...##", "...##"]),
    "r": (6, ["##.##", "###..", "##...", "##...", "##...", "##..."]),
    "s": (6, [".####", "##...", ".###.", "..###", "...##", "####."]),
    "t": (3, [".##.", ".##.", ".##.", "####", ".##.", ".##.", ".##.", ".##.", "..##"]),
    "u": (6, ["##.##", "##.##", "##.##", "##.##", "##.##", ".####"]),
    "v": (6, ["##..##", "##..##", "##..##", ".####.", ".####.", "..##.."]),
    "w": (6, ["##...##", "##...##", "##.#.##", "##.#.##", "#######", ".##.##."]),
    "x": (6, ["##..##", ".####.", "..##..", "..##..", ".####.", "##..##"]),
    "y": (6, ["##.##", "##.##", "##.##", "##.##", "##.##", ".####", "...##", "####."]),
    "z": (6, ["#####", "...##", "..##.", ".##..", "##...", "#####"]),

    # --- DIGITS 0-9 (height 9px: y=3..11, bold!) ---
    "0": (3, [".####.", "##..##", "##..##", "##.###", "######", "###.##", "##..##", "##..##", ".####."]),
    "1": (3, [".##.", "###.", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", "####"]),
    "2": (3, [".####.", "##..##", "....##", "...##.", "..##..", ".##...", "##....", "######", "######"]),
    "3": (3, ["#####.", "....##", "....##", "..###.", "..###.", "....##", "....##", "##..##", ".####."]),
    "4": (3, ["##..##", "##..##", "##..##", "##..##", "######", "######", "....##", "....##", "....##"]),
    "5": (3, ["######", "##....", "##....", "#####.", "....##", "....##", "....##", "##..##", ".####."]),
    "6": (3, [".####.", "##....", "##....", "#####.", "##..##", "##..##", "##..##", "##..##", ".####."]),
    "7": (3, ["######", "######", "....##", "...##.", "..##..", "..##..", ".##...", ".##...", ".##..."]),
    "8": (3, [".####.", "##..##", "##..##", ".####.", ".####.", "##..##", "##..##", "##..##", ".####."]),
    "9": (3, [".####.", "##..##", "##..##", "##..##", ".#####", "....##", "....##", "##..##", ".####."]),

    # --- PUNCTUATION ---
    "!": (3, ["##", "##", "##", "##", "##", "##", "..", "##", "##"]),
    '"': (3, ["##.##", "##.##", "##.##"]),
    "#": (3, [".##.##.", "#######", ".##.##.", ".##.##.", "#######", ".##.##.", ".##.##."]),
    "$": (2, ["..##..", ".#####", "##.##.", "##.##.", ".####.", "..####", "##.##.", "#####.", "..##.."]),
    "%": (3, ["##...##", "##..##.", "...##..", "..##...", ".##..##", "##...##"]),
    "&": (3, [".###..", "##.##.", ".###..", "###.##", "##.##.", "##.##.", "##.##.", "##.##.", ".##.##"]),
    "'": (3, ["##", "##", "#."]),
    "(": (3, [".##", "##.", "##.", "##.", "##.", "##.", "##.", "##.", ".##"]),
    ")": (3, ["##.", ".##", ".##", ".##", ".##", ".##", ".##", ".##", "##."]),
    "*": (4, ["##.##", ".###.", "#####", ".###.", "##.##"]),
    "+": (4, ["..##..", "..##..", "######", "######", "..##..", "..##.."]),
    ",": (9, [".##", ".##", "##."]),
    "-": (7, ["####", "####"]),
    ".": (10, ["##", "##"]),
    "/": (3, ["....##", "...##.", "...##.", "..##..", "..##..", ".##...", ".##...", "##....", "##...."]),
    ":": (6, ["##", "##", "..", "..", "##", "##"]),
    ";": (6, [".##", ".##", "...", "...", ".##", ".##", "##."]),
    "<": (4, ["...##", "..##.", ".##..", "##...", ".##..", "..##.", "...##"]),
    "=": (6, ["#####", ".....", ".....", "#####"]),
    ">": (4, ["##...", ".##..", "..##.", "...##", "..##.", ".##..", "##..."]),
    "?": (3, [".####.", "##..##", "....##", "...##.", "..##..", "..##..", "......", "..##..", "..##.."]),
    "@": (3, [".#####.", "##...##", "##.###.", "##.#.##", "##.####", "##.....", "##...##", ".#####."]),
    "[": (3, ["###", "##.", "##.", "##.", "##.", "##.", "##.", "##.", "###"]),
    "\\": (3, ["##....", "##....", ".##...", ".##...", "..##..", "..##..", "...##.", "...##.", "....##"]),
    "]": (3, ["###", ".##", ".##", ".##", ".##", ".##", ".##", ".##", "###"]),
    "^": (3, [".##.", "####", "#..#"]),
    "_": (12, ["#####"]),
    "`": (3, ["##.", ".##"]),
    "{": (3, [".##", ".#.", ".#.", ".#.", "#..", ".#.", ".#.", ".#.", ".##"]),
    "|": (3, ["##", "##", "##", "##", "##", "##", "##", "##", "##"]),
    "}": (3, ["##.", ".#.", ".#.", ".#.", "..#", ".#.", ".#.", ".#.", "##."]),
    "~": (7, [".##.##", "##.##."]),

    # --- UI & PUNCTUATION BMP SYMBOLS (bold crisp 7-9px!) ---
    "\u00d7": (5, ["##...##", ".##.##.", "..###..", ".##.##.", "##...##"]),
    "\u00b7": (7, ["##", "##"]),
    "\u00b0": (3, [".##.", "#..#", "#..#", ".##."]),
    "\u2013": (7, ["#####", "#####"]),
    "\u2014": (7, ["#######", "#######"]),
    "\u2018": (3, [".##", "##.", "##."]),
    "\u2019": (3, [".##", ".##", "##."]),
    "\u201c": (3, [".##.##", "##.##.", "##.##."]),
    "\u201d": (3, [".##.##", ".##.##", "##.##."]),
    "\u2022": (6, [".##.", "####", "####", ".##."]),
    "\u2026": (10, ["##.##.##", "##.##.##"]),
    "\u2190": (4, ["...#...", "..##...", "#######", "#######", "..##...", "...#..."]),
    "\u2191": (4, ["...#...", "..###..", ".#####.", "##.#.##", "...#...", "...#..."]),
    "\u2192": (4, ["...#...", "...##..", "#######", "#######", "...##..", "...#..."]),
    "\u2193": (4, ["...#...", "...#...", "##.#.##", ".#####.", "..###..", "...#..."]),
    "\u221e": (6, [".##...##.", "##.#.#.##", "##..#..##", "##.#.#.##", ".##...##."]),
    "\u25b6": (4, ["##...", "###..", "####.", "#####", "####.", "###..", "##..."]),
    "\u25c0": (4, ["...##", "..###", ".####", "#####", ".####", "..###", "...##"]),
    "\u2605": (3, ["...##...", "...##...", "########", ".######.", "..####..", ".##..##.", "##....##"]),
    "\u2665": (4, [".##..##.", "########", "########", "########", ".######.", "..####..", "...##..."]),
    "\u2699": (3, ["..##.##..", ".#######.", "##.....##", "##.###.##", "##.....##", ".#######.", "..##.##.."]),
    "\u26a1": (3, ["....###", "...###.", "..###..", "#######", "...###.", "..###..", ".###..."]),
    "\u2713": (4, ["......##", ".....##.", "....##..", "##.##...", ".###....", "..#....."]),
    "\u2728": (3, ["..#.....", "..#.....", "#####...", "..#...#.", "..#..###", "......#."]),
    "\u266b": (3, ["..######", "..##..##", "..##..##", "..##..##", "..##..##", "####.###", "####.###", ".##..##."]),
}

# Shortened bold uppercase vowel bases for single (8px at y=4..11) and double (7px at y=5..11) accents
LG_UPPER_8: Dict[str, List[str]] = {
    "A": [".####.", "##..##", "##..##", "######", "######", "##..##", "##..##", "##..##"],
    "E": ["#####", "##...", "##...", "####.", "##...", "##...", "##...", "#####"],
    "I": ["####", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", "####"],
    "O": [".####.", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."],
    "U": ["##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."],
    "Y": ["##..##", "##..##", ".####.", "..##..", "..##..", "..##..", "..##..", "..##.."],
}

LG_UPPER_7: Dict[str, List[str]] = {
    "A": [".####.", "##..##", "##..##", "######", "##..##", "##..##", "##..##"],
    "E": ["#####", "##...", "####.", "##...", "##...", "##...", "#####"],
    "O": [".####.", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."],
}

LG_LOWER_DOTLESS_I = ["##", "##", "##", "##", "##", "##"]

LG_SINGLE_MARKS: Dict[str, List[str]] = {
    "acute":      ["..##", ".##."],
    "grave":      ["##..", ".##."],
    "hook":       ["###.", "...#", ".##."],
    "tilde":      [".##..#", "##.##."],
    "circumflex": [".##.", "#..#"],
    "breve":      ["#..#", ".##."],
}

LG_DOUBLE_MARKS: Dict[Tuple[str, str], List[str]] = {
    ("circumflex", "acute"): [
        ".....##",
        ".##.##.",
        "#..#...",
    ],
    ("circumflex", "grave"): [
        "##.....",
        ".##.##.",
        "...#..#",
    ],
    ("circumflex", "hook"): [
        "...###.",
        ".##...#",
        "#..#.#.",
    ],
    ("circumflex", "tilde"): [
        "....#.#.",
        ".##.##.#",
        "#..#....",
    ],
    ("breve", "acute"): [
        ".....##",
        "#..###.",
        ".##....",
    ],
    ("breve", "grave"): [
        "##.....",
        ".###..#",
        "....##.",
    ],
    ("breve", "hook"): [
        "....###",
        "#..#..#",
        ".##..#.",
    ],
    ("breve", "tilde"): [
        "....#.#.",
        "#..###.#",
        ".##.....",
    ],
}


def build_lg_mask(ch: str) -> Tuple[np.ndarray, int]:
    """
    Build a (16, W_canvas) boolean white-pixel mask for `ch` in pixel_lg coordinates:
      - y=0 reserved empty for top dark outline!
      - baseline bottom white pixel = y=11 (base=12)
      - descenders / dot-below reach y=13 (outline+shadow bottom y=14..15 inside lineHeight=16!)
    """
    if ch == " ":
        return np.zeros((0, 0), dtype=bool), 4

    if ch in LG_GLYPHS:
        top_y, rows = LG_GLYPHS[ch]
        bm = parse_mask(rows)
        bh, bw = bm.shape
        canvas = np.zeros((16, bw + 2), dtype=bool)
        stamp(canvas, bm, 1, top_y)
        return canvas, bw + 1

    base, shape, tone = decompose_vn(ch)
    is_upper = base.isupper()

    if shape == "stroke":
        top_y, rows = LG_GLYPHS[base]
        bm = parse_mask(rows)
        bh, bw = bm.shape
        if base == "D":
            canvas = np.zeros((16, bw + 3), dtype=bool)
            stamp(canvas, bm, 2, top_y)
            canvas[7, 1:5] = True
            return canvas, bw + 2
        else:
            canvas = np.zeros((16, bw + 3), dtype=bool)
            stamp(canvas, bm, 1, top_y)
            canvas[4, bw - 2:bw + 2] = True
            return canvas, bw + 2

    has_top_shape = shape in ("circumflex", "breve")
    has_top_tone = tone in ("acute", "grave", "hook", "tilde")
    has_dot = (tone == "dot")

    if is_upper:
        if has_top_shape and has_top_tone:
            base_rows = LG_UPPER_7[base]
            base_y = 5  # y=1..3 accents, y=4 gap, y=5..11 bold 7px cap!
        elif has_top_shape or has_top_tone:
            base_rows = LG_UPPER_8[base] if tone != "hook" else LG_UPPER_7.get(base, LG_UPPER_8[base])
            base_y = 12 - len(base_rows)
        else:
            base_y, base_rows = LG_GLYPHS[base]
    else:
        if base == "i" and has_top_tone:
            base_rows = LG_LOWER_DOTLESS_I
            base_y = 6
        else:
            base_y, base_rows = LG_GLYPHS[base]

    bm = parse_mask(base_rows)
    bh, bw = bm.shape
    horn_ext = 2 if shape == "horn" else 0

    top_bm: Optional[np.ndarray] = None
    top_y = 1
    if has_top_shape and has_top_tone:
        assert shape is not None and tone is not None
        top_bm = parse_mask(LG_DOUBLE_MARKS[(shape, tone)])
        top_y = 1 if is_upper else 2
    elif has_top_shape:
        assert shape is not None
        top_bm = parse_mask(LG_SINGLE_MARKS[shape])
        top_y = 1 if is_upper else 3
    elif has_top_tone:
        assert tone is not None
        if tone == "hook" and is_upper and base in ("I", "U", "Y"):
            top_bm = parse_mask([".##", "..#"])
            top_y = 1
        else:
            top_bm = parse_mask(LG_SINGLE_MARKS[tone])
            top_y = 1 if is_upper else (2 if top_bm.shape[0] == 3 else 3)

    aw = top_bm.shape[1] if top_bm is not None else 0
    core_w = max(bw + horn_ext, aw)
    canvas_w = core_w + 2
    canvas = np.zeros((16, canvas_w), dtype=bool)

    base_ox = 1 + (core_w - (bw + horn_ext)) // 2
    stamp(canvas, bm, base_ox, base_y)

    if shape == "horn":
        hx_r = base_ox + bw
        canvas[base_y, hx_r:hx_r + 2] = True
        canvas[base_y + 1, hx_r:hx_r + 2] = True
        canvas[base_y + 2, hx_r - 1:hx_r + 1] = True

    if top_bm is not None:
        base_cx = base_ox + bw // 2
        acc_ox = max(1, min(canvas_w - 1 - aw, base_cx - aw // 2))
        stamp(canvas, top_bm, acc_ox, top_y)

    if has_dot:
        dot_x = base_ox + (bw - 2) // 2
        if base == "y":
            canvas[:, :] = False
            y_short = parse_mask(["##.##", "##.##", ".####", "...##", "####."])
            stamp(canvas, y_short, base_ox, 6)  # exact x-height y=6..10, gap y=11..12, dot y=13!
            canvas[13, dot_x:dot_x + 2] = True
        else:
            canvas[13, dot_x:dot_x + 2] = True

    return canvas, core_w + 1


# =============================================================================
# ATLAS PACKING & ANGELCODE XML EXPORT
# =============================================================================
def generate_bmfont(
    name: str,
    line_height: int,
    base: int,
    add_outline: bool,
    builder,
    atlas_w: int = 256,
) -> Tuple[Path, Path, Tuple[int, int], int]:
    FONTS_DIR.mkdir(parents=True, exist_ok=True)
    rendered: List[Tuple[int, Optional[Image.Image], int, int, int]] = []

    for ch in ALL_CHARS:
        cp = ord(ch)
        mask, xadv = builder(ch)
        if mask.size == 0 or not mask.any():
            rendered.append((cp, None, 0, 0, xadv))
            continue

        img = render_outlined_rgba(mask, add_outline=add_outline)
        arr = np.array(img, dtype=np.uint8)
        solid = arr[:, :, 3] > 0
        ys, xs = np.where(solid)
        y0, y1 = int(ys.min()), int(ys.max())
        x0, x1 = int(xs.min()), int(xs.max())
        cropped = img.crop((x0, y0, x1 + 1, y1 + 1))

        # Preserve exact baseline alignment between outlined and plain variants!
        # In both variants, white foreground sits at the SAME (x0, y0) in `mask`.
        assert y0 >= 0, f"{name} char U+{cp:04X} ({ch!r}) has negative yoffset {y0}"
        rendered.append((cp, cropped, x0, y0, xadv))

    # Row-pack with strict 1px transparent gutter on all sides
    gutter = 1
    cx = gutter
    cy = gutter
    row_h = 0
    placements: List[Tuple[int, int, int, int, int, int, int, int]] = []
    # (id, x, y, w, h, xoff, yoff, xadv)

    for cp, cropped, xoff, yoff, xadv in rendered:
        if cropped is None:
            placements.append((cp, 0, 0, 0, 0, 0, 0, xadv))
            continue
        gw, gh = cropped.size
        if cx + gw + gutter > atlas_w:
            cx = gutter
            cy += row_h + gutter
            row_h = 0
        placements.append((cp, cx, cy, gw, gh, xoff, yoff, xadv))
        cx += gw + gutter
        if gh > row_h:
            row_h = gh

    raw_h = cy + row_h + gutter
    # Round atlas height up to multiple of 4 (WebGL/GPU friendly)
    atlas_h = ((raw_h + 3) // 4) * 4

    atlas = Image.new("RGBA", (atlas_w, atlas_h), TRANSPARENT)
    img_map = {cp: cropped for cp, cropped, _, _, _ in rendered}
    for cp, x, y, gw, gh, xoff, yoff, xadv in placements:
        im = img_map[cp]
        if im is not None:
            atlas.paste(im, (x, y))

    # Strict binary alpha verification
    a_arr = np.array(atlas, dtype=np.uint8)[:, :, 3]
    uniq_a = set(np.unique(a_arr).tolist())
    assert uniq_a.issubset({0, 255}), f"{name}: non-binary alpha {uniq_a}"

    png_path = FONTS_DIR / f"{name}.png"
    xml_path = FONTS_DIR / f"{name}.xml"
    atlas.save(png_path, "PNG", optimize=True)

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        "<font>",
        f'  <info face="{escape(name)}" size="{line_height}" bold="{1 if "lg" in name else 0}" '
        f'italic="0" charset="" unicode="1" stretchH="100" smooth="0" aa="0" '
        f'padding="0,0,0,0" spacing="1,1"/>',
        f'  <common lineHeight="{line_height}" base="{base}" scaleW="{atlas_w}" scaleH="{atlas_h}" '
        f'pages="1" packed="0"/>',
        "  <pages>",
        f'    <page id="0" file="{escape(name)}.png"/>',
        "  </pages>",
        f'  <chars count="{len(placements)}">',
    ]
    for cp, x, y, gw, gh, xoff, yoff, xadv in placements:
        lines.append(
            f'    <char id="{cp}" x="{x}" y="{y}" width="{gw}" height="{gh}" '
            f'xoffset="{xoff}" yoffset="{yoff}" xadvance="{xadv}" page="0" chnl="15"/>'
        )
    lines.append("  </chars>")
    lines.append("</font>")
    xml_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    return png_path, xml_path, (atlas_w, atlas_h), len(placements)


# =============================================================================
# VERIFICATION PREVIEW RENDERER (3x zoom, simulates Phaser BitmapText.setTint!)
# =============================================================================
def load_bmfont(name: str):
    import xml.etree.ElementTree as ET
    png = Image.open(FONTS_DIR / f"{name}.png").convert("RGBA")
    tree = ET.parse(FONTS_DIR / f"{name}.xml")
    root = tree.getroot()
    common = root.find("common")
    lh = int(common.attrib["lineHeight"])
    chars = {}
    for el in root.find("chars"):
        chars[int(el.attrib["id"])] = {k: int(v) for k, v in el.attrib.items()}
    return png, lh, chars


def draw_bmtext(
    dst: Image.Image,
    font_data,
    x: int,
    y: int,
    text: str,
    tint_rgb: Tuple[int, int, int],
) -> None:
    png, lh, chars = font_data
    d_arr = np.array(dst, dtype=np.uint8)
    s_arr = np.array(png, dtype=np.uint8)
    dh, dw, _ = d_arr.shape
    tr, tg, tb = tint_rgb

    cx = x
    cy = y
    for ch in text:
        if ch == "\n":
            cx = x
            cy += lh
            continue
        meta = chars.get(ord(ch))
        if meta is None:
            raise KeyError(f"Missing glyph U+{ord(ch):04X} ({ch!r}) in preview test!")
        gw, gh = meta["width"], meta["height"]
        if gw > 0 and gh > 0:
            sx, sy = meta["x"], meta["y"]
            dx0 = cx + meta["xoffset"]
            dy0 = cy + meta["yoffset"]
            sub = s_arr[sy:sy + gh, sx:sx + gw]
            for py in range(gh):
                dy = dy0 + py
                if dy < 0 or dy >= dh:
                    continue
                for px in range(gw):
                    if sub[py, px, 3] == 255:
                        dx = dx0 + px
                        if 0 <= dx < dw:
                            # Phaser WebGL multiplicative RGB tint!
                            r = (int(sub[py, px, 0]) * tr) // 255
                            g = (int(sub[py, px, 1]) * tg) // 255
                            b = (int(sub[py, px, 2]) * tb) // 255
                            d_arr[dy, dx] = (r, g, b, 255)
        cx += meta["xadvance"]

    dst.paste(Image.fromarray(d_arr, mode="RGBA"))


def build_font_preview(out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    f_sm_o = load_bmfont("pixel_sm_outline")
    f_sm_p = load_bmfont("pixel_sm_plain")
    f_lg_o = load_bmfont("pixel_lg_outline")

    W, H = 420, 308
    canvas = Image.new("RGBA", (W, H), (28, 20, 32, 255))
    dr = ImageDraw.Draw(canvas)

    # 1. Dark Wood Swatch (#3b2628) — pixel_sm_outline (cream #fff4dc & gold #ffd36e)
    dr.rectangle([6, 6, W - 7, 108], fill=(59, 38, 40, 255), outline=(158, 103, 63, 255))
    draw_bmtext(canvas, f_sm_o, 12, 10, "PIXEL_SM_OUTLINE (13px, base 10) - CREAM & GOLD", (255, 211, 110))
    draw_bmtext(canvas, f_sm_o, 12, 24, "ABCDEFGHIJKLMNOPQRSTUVWXYZ  0123456789", (255, 244, 220))
    draw_bmtext(canvas, f_sm_o, 12, 37, "abcdefghijklmnopqrstuvwxyz  !?.,:;-+*/=()[]{}<>\"'~@#%&", (255, 244, 220))
    draw_bmtext(canvas, f_sm_o, 12, 50, "FISH  BATTLE  FIREFLIES  STYLE  CATS  DECOR  FISHDEX  AWARDS", (255, 211, 110))
    draw_bmtext(canvas, f_sm_o, 12, 63, "♥ ★ ▶ ◀ ∞ • × → ← ↑ ↓ ⚡ ✓ ✨ ⚙ ♫ ° – — ‘ ’ “ ” … ·", (162, 232, 242))
    draw_bmtext(canvas, f_sm_o, 12, 76, "Mèo Mochi bắt cá mòi vàng! Tiếng Việt: ă â đ ê ô ơ ư — ĐẠI TIỆC CÁ MÒI!", (255, 244, 220))
    draw_bmtext(canvas, f_sm_o, 12, 91, "ắằẳẵặ ấầẩẫậ ếềểễệ ốồổỗộ ớờởỡợ ứừửữự ỳỵỷỹ ịỉạả", (255, 211, 110))

    # 2. Cream Polaroid Swatch (#f7ebd4) — pixel_sm_plain (dark walnut #3b2621)
    dr.rectangle([6, 114, W - 7, 194], fill=(247, 235, 212, 255), outline=(122, 76, 47, 255))
    draw_bmtext(canvas, f_sm_p, 12, 118, "PIXEL_SM_PLAIN (13px, no outline) - DARK WALNUT ON CREAM", (94, 52, 34))
    draw_bmtext(canvas, f_sm_p, 12, 132, "Mèo Mochi bắt cá mòi vàng! Tiếng Việt: ă â đ ê ô ơ ư — HOÀNG HÔN!", (59, 38, 33))
    draw_bmtext(canvas, f_sm_p, 12, 146, "ÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝ ĂĐĨŨƠƯ ẤẦẨẪẬ ẮẰẲẴẶ ẾỀỂỄỆ", (59, 38, 33))
    draw_bmtext(canvas, f_sm_p, 12, 160, "ỐỒỔỖỘ ỚỜỞỠỢ ỨỪỬỮỰ ỲỴỶỸ ẠẢẸẺẼỈỊỌỎỤỦ", (59, 38, 33))
    draw_bmtext(canvas, f_sm_p, 12, 174, "Polaroid #12 · 18.4 cm ★ Caught at Sunset Pier ♥ ×250g", (59, 38, 33))

    # 3. Dark Twilight Panel (#271a2b) — pixel_lg_outline (gold #ffd36e & cream)
    dr.rectangle([6, 200, W - 7, 301], fill=(39, 26, 43, 255), outline=(217, 159, 43, 255))
    draw_bmtext(canvas, f_lg_o, 12, 205, "KITTY GARDEN ★ ĐẠI TIỆC CÁ MÒI!", (255, 211, 110))
    draw_bmtext(canvas, f_lg_o, 12, 223, "Whiskers & Waves · 0123456789 ♥⚡✓✨", (255, 244, 220))
    draw_bmtext(canvas, f_lg_o, 12, 241, "Mèo Mochi bắt cá mòi vàng! Tiếng Việt", (255, 198, 170))
    draw_bmtext(canvas, f_lg_o, 12, 259, "ắằẳẵặ ấầẩẫậ ếềểễệ ốồổỗộ ớờởỡợ ứừửữự ỳỵỷỹ", (162, 232, 242))
    draw_bmtext(canvas, f_lg_o, 12, 278, "ĂÂĐÊÔƠƯ ẤẦẨẪẬ ẮẰẲẴẶ ẾỀỂỄỆ ỐỒỔỖỘ ỚỞỠ ỨỬỮ", (255, 230, 145))

    zoomed = canvas.resize((W * 3, H * 3), Image.Resampling.NEAREST)
    zoomed.save(out_path, "PNG")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate crisp BMFont pixel fonts.")
    parser.add_argument("--preview", action="store_true", help="Render 3x artifacts/font_preview.png")
    args = parser.parse_args()

    configs = [
        ("pixel_sm_outline", 13, 10, True, build_sm_mask, 256),
        ("pixel_sm_plain",   13, 10, False, build_sm_mask, 256),
        ("pixel_lg_outline", 16, 12, True, build_lg_mask, 320),
    ]
    print("Generated and verified crisp binary-alpha BMFont atlases:")
    for name, lh, base, outlined, fn, aw in configs:
        png_p, xml_p, (w, h), count = generate_bmfont(name, lh, base, outlined, fn, atlas_w=aw)
        kb = png_p.stat().st_size / 1024.0
        print(f"  OK  {png_p.relative_to(ROOT).as_posix():<44} {w:>3} x {h:<3}  glyphs={count}  ({kb:4.1f} KB)")

    if args.preview:
        prev = ARTIFACTS_DIR / "font_preview.png"
        build_font_preview(prev)
        print(f"  OK  preview -> {prev.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
