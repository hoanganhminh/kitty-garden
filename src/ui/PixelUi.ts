import Phaser from 'phaser';
import { CAT_BREED_MAP } from '../data/cats.ts';
import { HAT_MAP, WEAPON_MAP } from '../data/cosmetics.ts';
import type { CatInstanceState } from '../systems/gameState.ts';
import { sound } from '../audio/SoundEngine.ts';

export type PixelFontKey = 'pixel_sm_outline' | 'pixel_sm_plain' | 'pixel_lg_outline';

export interface PixelTextOptions {
  font?: PixelFontKey;
  size?: number;
  color?: string | number;
  originX?: number;
  originY?: number;
  maxWidth?: number;
  align?: 'left' | 'center' | 'right';
  letterSpacing?: number;
  lineSpacing?: number;
  depth?: number;
}

const FONT_NATIVE_SIZE: Record<PixelFontKey, number> = {
  pixel_sm_outline: 13,
  pixel_sm_plain: 13,
  pixel_lg_outline: 16,
};

/**
 * Normalizes strings for Phaser 3 BitmapText (UTF-16 BMP only).
 * Replaces SMP emojis that break `charCodeAt` while preserving all Vietnamese
 * diacritics and supported BMP symbols (`★ ♥ ⚙ ⚡ ✓ ✨ ♫ ▶ ◀ × • … ← ↑ → ↓ ∞`).
 */
export function sanitizePixelText(text: string): string {
  const input = String(text ?? '');
  const hadLeadingStripEmoji = /^(?:🔒|🎣|🐟|🐱|⚔️?|📦|🔥|🎁|🍤|🍱|🪱|📷|🪵|🎯|🌱)\s*/u.test(input);
  let out = input
    .replace(/\u00a0/g, ' ')
    .replace(/👑|🌟|⭐|🏆/gu, '★')
    .replace(/🔒/gu, '')
    .replace(/🎉/gu, '✨')
    .replace(/🎣|🐟|🐱|⚔️?|📦|🔥|🎁|🍤|🍱|🪱|📷|🪵|🎯|🌱/gu, '')
    .replace(/[\uFE0E\uFE0F\u200D]/g, '')
    // Strip any remaining UTF-16 surrogate pairs so BitmapText never drops/corrupts chars
    .replace(/[\uD800-\uDFFF]/g, '');
  if (hadLeadingStripEmoji) {
    out = out.replace(/^ +/, '');
  }
  return out;
}

/**
 * Converts a CSS hex color string (e.g. `'#fff4dc'`, `'#ffd'`) or numeric hex to `0xRRGGBB`.
 */
export function cssColorToHex(color: string | number): number {
  if (typeof color === 'number') {
    return Number.isFinite(color) ? (Math.floor(color) & 0xffffff) : 0xfff4dc;
  }
  const raw = String(color ?? '').trim().replace(/^#|^0x/i, '');
  if (raw.length === 3) {
    const expanded = raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2];
    const parsed = Number.parseInt(expanded, 16);
    return Number.isFinite(parsed) ? parsed : 0xfff4dc;
  }
  if (raw.length >= 6) {
    const parsed = Number.parseInt(raw.slice(0, 6), 16);
    return Number.isFinite(parsed) ? parsed : 0xfff4dc;
  }
  return 0xfff4dc;
}

/**
 * Creates a razor-sharp pixel BitmapText snapped to integer coordinates.
 * Uses multiplicative `.setTint(hex)` so white glyph fills dye cleanly while baked
 * `#1a121e` outlines stay dark and crisp!
 */
export function makePixelText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  opts: PixelTextOptions = {},
): Phaser.GameObjects.BitmapText {
  const requestedFont: PixelFontKey = opts.font ?? 'pixel_sm_outline';
  const font: PixelFontKey = scene.cache.bitmapFont.exists(requestedFont)
    ? requestedFont
    : scene.cache.bitmapFont.exists('pixel_sm_outline')
      ? 'pixel_sm_outline'
      : requestedFont;
  const nativeSize = FONT_NATIVE_SIZE[font];
  // Strictly enforce positive integer multiples of native size (13/26/39 or 16/32/48)
  // so nearest-neighbor `pixelArt: true` NEVER drops 1px-wide white glyph columns!
  const requestedSize = opts.size ?? nativeSize;
  const mult = Number.isFinite(requestedSize) ? Math.max(1, Math.round(requestedSize / nativeSize)) : 1;
  const size = nativeSize * mult;
  const alignCode =
    opts.align === 'center'
      ? Phaser.GameObjects.BitmapText.ALIGN_CENTER
      : opts.align === 'right'
        ? Phaser.GameObjects.BitmapText.ALIGN_RIGHT
        : Phaser.GameObjects.BitmapText.ALIGN_LEFT;

  const clean = sanitizePixelText(text);
  const bt = scene.add.bitmapText(Math.round(x), Math.round(y), font, clean, size, alignCode);
  bt.setOrigin(opts.originX ?? 0, opts.originY ?? 0);
  bt.setTint(cssColorToHex(opts.color ?? '#fff4dc'));
  const isOutlined = font !== 'pixel_sm_plain';
  if (opts.letterSpacing !== undefined && opts.letterSpacing !== 0) {
    // Outlined fonts already share their 1px dark border at letterSpacing=0;
    // negative spacing overlaps opaque #1a121e outline pixels onto the prior glyph's right stroke!
    const safeSpacing = isOutlined ? Math.max(0, opts.letterSpacing) : opts.letterSpacing;
    if (safeSpacing !== 0) {
      bt.setLetterSpacing(safeSpacing);
    }
  }
  bt.setLineSpacing(opts.lineSpacing ?? 1);
  if (opts.maxWidth !== undefined && opts.maxWidth > 0) {
    bt.setMaxWidth(Math.round(opts.maxWidth));
  }
  if (opts.depth !== undefined) {
    bt.setDepth(opts.depth);
  }
  return bt;
}

/**
 * Keeps BitmapText crisp at 1:1 scale (never downscales below native or squashes X).
 * Only applies `letterSpacing: -1` to `pixel_sm_plain` (no opaque outline to clip the
 * previous glyph's rightmost white pixel column).
 */
export function fitPixelText(
  bt: Phaser.GameObjects.BitmapText,
  maxWidthPx: number,
  _legacyMinFontSize?: number,
): Phaser.GameObjects.BitmapText {
  bt.setScale(1, 1);
  if (maxWidthPx <= 0) return bt;
  bt.setLetterSpacing(0);
  if (bt.font === 'pixel_sm_plain' && bt.getTextBounds(false).local.width > maxWidthPx) {
    bt.setLetterSpacing(-1);
  }
  return bt;
}

/**
 * Creates a crisp 9-slice RPG frame from `ui_frames.png` (8px corner insets, top-left origin).
 * Frames: `0 = walnut_brass`, `1 = parchment`, `2 = twilight_gold`.
 */
export function makeNineSlicePanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  frame: 0 | 1 | 2 = 0,
  depth?: number,
): Phaser.GameObjects.NineSlice {
  const ns = scene.add
    .nineslice(
      Math.round(x),
      Math.round(y),
      'ui_frames',
      frame,
      Math.max(16, Math.round(w)),
      Math.max(16, Math.round(h)),
      8,
      8,
      8,
      8,
    )
    .setOrigin(0, 0);
  if (depth !== undefined) {
    ns.setDepth(depth);
  }
  return ns;
}

export const PIXEL_FONT = '"Trebuchet MS", "Segoe UI", Tahoma, sans-serif';

export function pixelTextStyle(
  fontSize = 9,
  color = '#fff4dc',
  strokeThickness = 2,
): Phaser.Types.GameObjects.Text.TextStyle {
  const safeSize = Math.max(7, Math.round(fontSize <= 6 ? fontSize + 1.5 : fontSize));
  const small = safeSize <= 9;
  return {
    fontFamily: PIXEL_FONT,
    fontSize: `${safeSize}px`,
    fontStyle: 'bold',
    color,
    stroke: small ? '#1c1420' : '#1c1420',
    strokeThickness: small ? 1.5 : Math.max(2, strokeThickness),
    shadow: {
      offsetX: 1,
      offsetY: 1,
      color: '#140c18',
      blur: 0,
      fill: true,
      stroke: true,
    },
    resolution: 2,
  };
}

/**
 * Draws a cozy dark-outlined wooden pixel RPG panel with beveled inner frame.
 */
export function drawWoodPanel(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  fillHex = 0x3b2628,
  borderHex = 0x8c5a37,
  alpha = 0.96,
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  // Drop shadow
  g.fillStyle(0x120c16, 0.45);
  g.fillRect(rx + 2, ry + 2, rw, rh);
  // Dark ink outer outline
  g.fillStyle(0x1c1420, 1);
  g.fillRect(rx, ry, rw, rh);
  // Wood rim
  g.fillStyle(borderHex, 1);
  g.fillRect(rx + 1, ry + 1, rw - 2, rh - 2);
  // Top highlight bevel
  g.fillStyle(0xb87d4b, 1);
  g.fillRect(rx + 2, ry + 1, rw - 4, 1);
  // Inner ink hairline
  g.fillStyle(0x24161d, 1);
  g.fillRect(rx + 3, ry + 3, rw - 6, rh - 6);
  // Panel interior
  g.fillStyle(fillHex, alpha);
  g.fillRect(rx + 4, ry + 4, rw - 8, rh - 8);
  // Cute corner gold rivets
  g.fillStyle(0xf5c242, 1);
  g.fillRect(rx + 2, ry + 2, 1, 1);
  g.fillRect(rx + rw - 3, ry + 2, 1, 1);
  g.fillRect(rx + 2, ry + rh - 3, 1, 1);
  g.fillRect(rx + rw - 3, ry + rh - 3, 1, 1);
}

export interface WoodButtonOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  onClick: () => void;
  fillHex?: number;
  hoverHex?: number;
  borderHex?: number;
  textColor?: string;
  fontSize?: number;
  iconFrame?: number;
  depth?: number;
}

export function makeWoodButton(
  scene: Phaser.Scene,
  opts: WoodButtonOptions,
): Phaser.GameObjects.Container {
  const {
    x,
    y,
    w,
    h,
    label,
    onClick,
    fillHex = 0x5c3a28,
    hoverHex = 0x7d5034,
    borderHex = 0xb57c49,
    textColor = '#fff5db',
    fontSize = 8,
    iconFrame,
    depth = 100,
  } = opts;

  const container = scene.add.container(Math.round(x), Math.round(y)).setDepth(depth);
  const bg = scene.add.graphics();
  const draw = (fill: number, pressed = false) => {
    const oy = pressed ? 1 : 0;
    bg.clear();
    if (!pressed) {
      bg.fillStyle(0x120c16, 0.55);
      bg.fillRect(-w / 2 + 1, -h / 2 + 2, w, h);
    }
    bg.fillStyle(0x1c1420, 1);
    bg.fillRect(-w / 2, -h / 2 + oy, w, h);
    bg.fillStyle(borderHex, 1);
    bg.fillRect(-w / 2 + 1, -h / 2 + 1 + oy, w - 2, h - 2);
    bg.fillStyle(fill, 1);
    bg.fillRect(-w / 2 + 2, -h / 2 + 2 + oy, w - 4, h - 4);
    bg.fillStyle(0xffe6b8, 0.25);
    bg.fillRect(-w / 2 + 2, -h / 2 + 2 + oy, w - 4, 1);
  };
  draw(fillHex);
  container.add(bg);

  let textX = 0;
  if (iconFrame !== undefined && scene.textures.exists('icons')) {
    const icon = scene.add.image(-w / 2 + 8, 0, 'icons', iconFrame).setScale(0.75);
    container.add(icon);
    textX = label ? 6 : 0;
    if (!label) icon.setX(0);
  }

  if (label) {
    const cleanLabel = sanitizePixelText(label);
    if (scene.cache.bitmapFont.exists('pixel_sm_outline')) {
      const useLarge = fontSize >= 12 && scene.cache.bitmapFont.exists('pixel_lg_outline');
      const availW = Math.max(8, w - (iconFrame !== undefined ? 18 : 6));
      const tx = iconFrame !== undefined ? Math.round(textX + 1) : 0;
      const txt = makePixelText(scene, tx, -1, cleanLabel, {
        font: useLarge ? 'pixel_lg_outline' : 'pixel_sm_outline',
        size: useLarge ? 16 : 13,
        color: textColor,
        originX: 0.5,
        originY: 0.5,
        align: 'center',
      });
      fitPixelText(txt, availW);
      container.add(txt);
    } else {
      const txt = scene.add.text(textX, 0, cleanLabel, pixelTextStyle(fontSize, textColor, 2)).setOrigin(0.5);
      container.add(txt);
    }
  }

  const hit = scene.add.rectangle(0, 0, w, h, 0x000000, 0).setInteractive({ useHandCursor: true });
  hit.on('pointerover', () => {
    draw(hoverHex);
    sound.uiHover();
    scene.tweens.killTweensOf(container);
    container.setScale(1.03);
  });
  hit.on('pointerout', () => {
    draw(fillHex);
    container.setScale(1);
  });
  hit.on('pointerdown', () => {
    sound.unlock();
    draw(hoverHex, true);
    container.setScale(0.97);
  });
  hit.on('pointerup', () => {
    draw(hoverHex, false);
    container.setScale(1);
    sound.uiClick();
    onClick();
  });
  container.add(hit);
  container.setData('redraw', draw);
  return container;
}

export interface CatAvatarRig {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  body: Phaser.GameObjects.Image;
  hat: Phaser.GameObjects.Image;
  weapon: Phaser.GameObjects.Image;
  setFrame: (col: number) => void;
  setFacing: (facingRight: boolean) => void;
  applyCosmetics: (cat: CatInstanceState) => void;
  flashWhite: (ms?: number) => void;
  squash: (sx?: number, sy?: number) => void;
}

/** Convenient alias for `CatAvatarRig`. */
export type CatRig = CatAvatarRig;

const CAT_CHEEK_FUR_HEX: readonly number[] = [
  0xf8a64d, // row 0: mochi
  0x4b5060, // row 1: sesame
  0xf5e8cf, // row 2: matcha
  0xf2eadc, // row 3: cloud (+ tinted breeds)
  0x594f78, // row 4: midnight
  0xfad0de, // row 5: sakura
  0xffea7a, // row 6: golden (+ tinted breeds)
  0xf6d7b4, // row 7: lady whisker
];

function multiplyHexTint(baseHex: number, tintHex?: number): number {
  if (tintHex === undefined) return baseHex;
  const r = Math.round((((baseHex >> 16) & 0xff) * ((tintHex >> 16) & 0xff)) / 255);
  const g = Math.round((((baseHex >> 8) & 0xff) * ((tintHex >> 8) & 0xff)) / 255);
  const b = Math.round(((baseHex & 0xff) * (tintHex & 0xff)) / 255);
  return (r << 16) | (g << 8) | b;
}

function posMod(v: number, period: number): number {
  return ((v % period) + period) % period;
}

/**
 * Drives subtle, crisp organic idle micro-life on a pixel cat rig:
 * staggered eye-blinks, gentle breathing / biscuit-knead micro-bounce,
 * brief ±2° ear-twitch flicks, and periodic soft stretch-bows.
 * Resets strictly to native 1:1 `baseScale` & `0°` while walking so
 * pixel sharpness never distorts, and yields cleanly during active `squash()` tweens.
 */
export function tickCatIdleLife(
  rig: CatRig,
  timeSec: number,
  seed: number,
  isWalking: boolean,
  isSleeping = false,
): void {
  if (!rig?.body?.active || !rig.container?.active) return;

  const eyelid = rig.container.getData('__eyelid') as Phaser.GameObjects.Graphics | undefined;
  const baseScale = (rig.container.getData('__baseScale') as number | undefined) ?? 1;
  const currentCol = (rig.container.getData('__currentCol') as number | undefined) ?? 0;
  const flashing = Boolean(rig.container.getData('__flashing'));

  if (rig.body.scene?.tweens?.isTweening(rig.body)) {
    if (eyelid?.active) eyelid.setVisible(false);
    return;
  }

  const flipSign = rig.body.flipX ? -1 : 1;
  const isAttackPose = currentCol === 4;

  if (isWalking) {
    rig.body.setScale(baseScale, baseScale).setAngle(0);
    rig.hat.setScale(baseScale, baseScale).setAngle(0);
    rig.weapon.setScale(baseScale, baseScale);
    if (!isAttackPose && !rig.container.getData('__ladySwing')) rig.weapon.setAngle(0);
    if (eyelid?.active) eyelid.setVisible(false);
    return;
  }

  if (isSleeping) {
    const breath = Math.sin((timeSec + seed * 3.17) * 1.85) * 0.032;
    const sx = baseScale * (1 + breath);
    const sy = baseScale * (1 - breath * 0.9);
    rig.body.setScale(sx, sy).setAngle(0);
    rig.hat.setScale(sx, sy).setAngle(0);
    rig.weapon.setScale(sx, sy);
    if (!isAttackPose && !rig.container.getData('__ladySwing')) rig.weapon.setAngle(0);
    if (eyelid?.active) eyelid.setVisible(false);
    return;
  }

  // Idle awake: soft breathing + occasional biscuit-knead bounce
  const t = timeSec + seed * 3.17;
  const breath = Math.sin(t * 2.35) * 0.018;

  const kneadPhase = posMod(timeSec + seed * 4.13, 10.7);
  const knead =
    kneadPhase < 0.85
      ? Math.sin((kneadPhase / 0.85) * Math.PI * 4) * 0.016 * Math.sin((kneadPhase / 0.85) * Math.PI)
      : 0;

  // Periodic soft stretch-bow easing toward scaleX: 1.08, scaleY: 0.92
  const bowPhase = posMod(timeSec + seed * 5.71, 13.9);
  const bowEnv = bowPhase < 1.15 ? Math.sin((bowPhase / 1.15) * Math.PI) : 0;

  const sx = baseScale * (1 + breath + knead + 0.08 * bowEnv);
  const sy = baseScale * (1 - breath - knead - 0.08 * bowEnv);

  // Brief ±2° ear-twitch micro-angle keeping equipped hats & weapons parented steady
  const twitchPhase = posMod(timeSec + seed * 2.83, 6.7);
  const angle = twitchPhase < 0.22 ? Math.sin((twitchPhase / 0.22) * Math.PI * 2) * 2.0 : 0;

  rig.body.setScale(sx, sy).setAngle(angle);
  rig.hat.setScale(sx, sy).setAngle(angle);
  rig.weapon.setScale(sx, sy);
  if (!isAttackPose && !rig.container.getData('__ladyBlade') && !rig.container.getData('__ladySwing')) {
    rig.weapon.setAngle(angle);
  }

  // Staggered pixel-crisp eye blink (with occasional cute double-blink) on idle frames 0/1
  if (eyelid?.active) {
    const blinkClock = timeSec + seed * 1.93;
    const bp = posMod(blinkClock, 4.3);
    const cycleIdx = Math.floor(blinkClock / 4.3);
    const canBlink = !flashing && (currentCol === 0 || currentCol === 1);
    const isBlinking = canBlink && (bp < 0.13 || (cycleIdx % 3 === 0 && bp >= 0.24 && bp < 0.34));
    eyelid.setVisible(isBlinking);
    if (isBlinking) {
      eyelid.setScale(flipSign * sx, sy).setAngle(angle).setY((currentCol === 1 ? 1 : 0) * sy);
    }
  }
}

/**
 * Modular layered pixel cat rig rendering breed + equipped hat/armor + equipped weapon.
 */
export function createCatRig(
  scene: Phaser.Scene,
  x: number,
  y: number,
  cat: CatInstanceState,
  scale = 1,
): CatAvatarRig {
  const container = scene.add.container(Math.round(x), Math.round(y));
  const shadow = scene.add.ellipse(0, 1, 18 * scale, 6 * scale, 0x160f1c, 0.42);
  const body = scene.add.image(0, 0, 'cats_sheet', 0).setOrigin(0.5, 0.91).setScale(scale);
  const eyelid = scene.add.graphics().setScale(scale).setVisible(false);
  const hat = scene.add.image(0, 0, 'hats_sheet', 0).setOrigin(0.5, 0.91).setScale(scale);
  const weapon = scene.add.image(0, 0, 'weapons_sheet', 0).setOrigin(0.5, 0.91).setScale(scale);
  container.add([shadow, body, eyelid, weapon, hat]);
  container.setData('__baseScale', scale);
  container.setData('__eyelid', eyelid);
  container.setData('__currentCol', 0);
  container.setData('__flashing', false);

  let breedId = cat.breedId;
  let weaponId = cat.weaponId;
  let currentRow = CAT_BREED_MAP[cat.breedId].rowIndex;
  let currentTint: number | undefined = CAT_BREED_MAP[cat.breedId].tint;
  let hasWeapon = false;
  let currentCol = 0;
  let ladySwinging = false;
  let ladySlashTimer: Phaser.Time.TimerEvent | null = null;

  const ladyBlade = () =>
    breedId === 'whisker' && weaponId === 'knight_sword' && hasWeapon && scene.textures.exists('whisker_sword');

  /** Hilt pixel (16, 32) on the 48×48 sword lands in the front paw (mirrored when facing left). */
  const placeLadySword = (bobY: number, frame: number) => {
    const flip = body.flipX;
    const sign = flip ? -1 : 1;
    weapon.setOrigin(flip ? 32 / 48 : 16 / 48, 32 / 48);
    weapon.setPosition(sign * 9 * scale, (22 - 0.91 * 32) * scale + bobY);
    weapon.setAngle(0);
    weapon.setScale(scale, scale);
    if (scene.textures.exists('whisker_sword')) weapon.setFrame(frame);
  };

  const beginLadySwing = (bobY: number) => {
    ladySwinging = true;
    container.setData('__ladySwing', true);
    ladySlashTimer?.remove(false);
    scene.tweens.killTweensOf(weapon);
    placeLadySword(bobY, 1);
    ladySlashTimer = scene.time.delayedCall(70, () => {
      if (!weapon.active || !ladySwinging) return;
      weapon.setFrame(2);
    });
  };

  const redrawEyelid = () => {
    const baseFur = CAT_CHEEK_FUR_HEX[currentRow] ?? 0xf2eadc;
    const furHex = multiplyHexTint(baseFur, currentTint);
    eyelid.clear();
    // Exact 3x3 eye regions relative to (0.5, 0.91) foot origin on 32x32 frame
    eyelid.fillStyle(furHex, 1);
    eyelid.fillRect(-3, -15, 3, 2);
    eyelid.fillRect(2, -15, 3, 2);
    eyelid.fillStyle(0x1e1722, 1);
    eyelid.fillRect(-3, -13, 3, 1);
    eyelid.fillRect(2, -13, 3, 1);
  };

  const setFrame = (col: number) => {
    currentCol = col;
    container.setData('__currentCol', col);
    body.setFrame(currentRow * 6 + col);
    // Subtle vertical bob synced to animation frame so hat & weapon stay glued to head/paw
    const bobY = col === 1 ? 1 * scale : col === 2 ? -1 * scale : col === 5 ? 5 * scale : 0;
    hat.setY(bobY);
    eyelid.setY(col === 1 ? 1 * scale : 0);
    if (col !== 0 && col !== 1) eyelid.setVisible(false);
    const weaponBob = col === 4 ? -1 * scale : bobY;
    weapon.setVisible(col !== 5 && hasWeapon);
    if (ladyBlade()) {
      container.setData('__ladyBlade', true);
      if (col === 4) {
        if (!ladySwinging) beginLadySwing(weaponBob);
      } else {
        if (ladySwinging) {
          ladySlashTimer?.remove(false);
          ladySlashTimer = null;
          ladySwinging = false;
          container.setData('__ladySwing', false);
        }
        placeLadySword(weaponBob, 0);
      }
    } else {
      container.setData('__ladyBlade', false);
      container.setData('__ladySwing', false);
      ladySwinging = false;
      weapon.setOrigin(0.5, 0.91);
      weapon.setPosition(0, weaponBob);
      weapon.setAngle(col === 4 ? (body.flipX ? -24 : 24) : 0);
    }
  };

  const setFacing = (facingRight: boolean) => {
    const flip = !facingRight;
    body.setFlipX(flip);
    hat.setFlipX(flip);
    weapon.setFlipX(flip);
    if (ladyBlade()) {
      weapon.setOrigin(flip ? 32 / 48 : 16 / 48, 32 / 48);
      weapon.setX((facingRight ? 1 : -1) * 9 * scale);
    }
    eyelid.setScale((flip ? -1 : 1) * Math.abs(eyelid.scaleX || scale), eyelid.scaleY || scale);
  };

  const applyCosmetics = (next: CatInstanceState) => {
    const breedDef = CAT_BREED_MAP[next.breedId];
    currentRow = breedDef.rowIndex;
    currentTint = breedDef.tint;
    if (currentTint !== undefined) body.setTint(currentTint);
    else body.clearTint();
    redrawEyelid();

    breedId = next.breedId;
    weaponId = next.weaponId;
    const hatDef = HAT_MAP[next.hatId] ?? HAT_MAP.none;
    const weapDef = WEAPON_MAP[next.weaponId] ?? WEAPON_MAP.none;
    const hatSheet = hatDef.sheet ?? 'hats_sheet';
    const weapSheet = weapDef.sheet ?? 'weapons_sheet';
    if (hatDef.id !== 'none' && scene.textures.exists(hatSheet)) {
      hat.setTexture(hatSheet, hatDef.frame).setVisible(true);
    } else {
      hat.setVisible(false);
    }
    hasWeapon = weapDef.id !== 'none' && scene.textures.exists(weapSheet);
    if (hasWeapon && breedId === 'whisker' && weapDef.id === 'knight_sword' && scene.textures.exists('whisker_sword')) {
      weapon.setTexture('whisker_sword').setVisible(currentCol !== 5);
      container.bringToTop(weapon);
    } else if (hasWeapon) {
      weapon.setTexture(weapSheet, weapDef.frame).setVisible(currentCol !== 5);
      weapon.setOrigin(0.5, 0.91);
    } else {
      weapon.setVisible(false);
    }
    setFrame(currentCol);
  };

  const flashWhite = (ms = 80) => {
    container.setData('__flashing', true);
    eyelid.setVisible(false);
    body.setTintFill(0xfff7e6);
    hat.setTintFill(0xfff7e6);
    scene.time.delayedCall(ms, () => {
      if (container.active) container.setData('__flashing', false);
      if (body.active) {
        if (currentTint !== undefined) body.setTint(currentTint);
        else body.clearTint();
      }
      if (hat.active) hat.clearTint();
    });
  };

  const squash = (sx = 1.22, sy = 0.8) => {
    scene.tweens.killTweensOf([body, hat, weapon]);
    eyelid.setVisible(false);
    body.setScale(scale * sx, scale * sy).setAngle(0);
    hat.setScale(scale * sx, scale * sy).setAngle(0);
    weapon.setScale(scale * sx, scale * sy);
    scene.tweens.add({
      targets: [body, hat, weapon],
      scaleX: scale,
      scaleY: scale,
      duration: 240,
      ease: 'Back.Out',
    });
  };

  applyCosmetics(cat);

  return { container, shadow, body, hat, weapon, setFrame, setFacing, applyCosmetics, flashWhite, squash };
}

const TOAST_LIST_KEY = '__toasts';
const TOAST_SUPPRESS_KEY = '__suppressToasts';

/**
 * Temporarily hides or shows any active achievement toast containers on `scene`
 * (used by Cozy Photo Mode so Polaroid snapshots are spotless!).
 */
export function setAchievementToastsVisible(scene: Phaser.Scene, visible: boolean): void {
  scene.data?.set(TOAST_SUPPRESS_KEY, !visible);
  const raw = scene.data?.get(TOAST_LIST_KEY) as Phaser.GameObjects.Container[] | undefined;
  if (!Array.isArray(raw)) return;
  for (let i = raw.length - 1; i >= 0; i--) {
    const toast = raw[i];
    if (!toast || !toast.active) {
      raw.splice(i, 1);
      continue;
    }
    toast.setVisible(visible);
  }
}

/**
 * Displays a cozy golden slide-down toast when an achievement unlocks.
 * Automatically stays at depth 1500 (above world HUD 900, neatly behind open RPG modals at 2000!).
 */
export function bindAchievementToast(scene: Phaser.Scene, subscribeFn: (fn: (def: { title: string; titleVi: string; rewardCoins: number }) => void) => () => void, getLang: () => 'en' | 'vi'): void {
  type ToastDef = { title: string; titleVi: string; rewardCoins: number };
  const queue: ToastDef[] = [];
  let showing = false;

  const getToastList = (): Phaser.GameObjects.Container[] => {
    const existing = scene.data?.get(TOAST_LIST_KEY) as Phaser.GameObjects.Container[] | undefined;
    if (Array.isArray(existing)) return existing;
    const fresh: Phaser.GameObjects.Container[] = [];
    scene.data?.set(TOAST_LIST_KEY, fresh);
    return fresh;
  };

  const pump = (): void => {
    if (showing || queue.length === 0 || !scene.sys.isActive()) return;
    const def = queue.shift()!;
    showing = true;

    const suppressed = Boolean(scene.data?.get(TOAST_SUPPRESS_KEY));
    const box = scene.add
      .container(358, -28)
      .setDepth(1500)
      .setScrollFactor(0)
      .setVisible(!suppressed);
    box.setData('__achToast', true);
    const list = getToastList();
    list.push(box);

    const removeFromList = () => {
      const idx = list.indexOf(box);
      if (idx >= 0) list.splice(idx, 1);
    };

    if (scene.textures.exists('ui_frames') && scene.game.renderer.type === Phaser.WEBGL) {
      box.add(makeNineSlicePanel(scene, -116, -15, 232, 30, 2));
    } else {
      const g = scene.add.graphics();
      drawWoodPanel(g, -116, -15, 232, 30, 0x2e2030, 0xf5c242, 0.98);
      box.add(g);
    }
    if (scene.textures.exists('icons')) {
      box.add(scene.add.image(-99, 0, 'icons', 6).setScale(0.85));
    }
    const name = getLang() === 'vi' ? def.titleVi : def.title;
    const headerLabel = getLang() === 'vi' ? 'THÀNH TỰU MỚI!' : 'ACHIEVEMENT!';
    const subLabel = `${name} (+${def.rewardCoins}g)`;
    if (scene.cache.bitmapFont.exists('pixel_sm_outline')) {
      box.add(
        fitPixelText(
          makePixelText(scene, -84, -6, headerLabel, {
            color: '#ffd54a',
            originX: 0,
            originY: 0.5,
          }),
          190,
        ),
      );
      box.add(
        fitPixelText(
          makePixelText(scene, -84, 6, subLabel, {
            color: '#fff6df',
            originX: 0,
            originY: 0.5,
          }),
          190,
        ),
      );
    } else {
      box.add(
        scene.add
          .text(-84, -5, headerLabel, pixelTextStyle(6, '#ffd54a', 1))
          .setOrigin(0, 0.5),
      );
      box.add(
        scene.add
          .text(-84, 5, subLabel, pixelTextStyle(7, '#fff6df', 1))
          .setOrigin(0, 0.5),
      );
    }

    const holdMs = queue.length > 0 ? 1500 : 2300;
    scene.tweens.add({
      targets: box,
      y: 41,
      duration: 260,
      ease: 'Back.Out',
      onComplete: () => {
        scene.time.delayedCall(holdMs, () => {
          if (!box.active) {
            removeFromList();
            showing = false;
            pump();
            return;
          }
          scene.tweens.add({
            targets: box,
            y: -30,
            alpha: 0,
            duration: 220,
            onComplete: () => {
              removeFromList();
              box.destroy();
              showing = false;
              pump();
            },
          });
        });
      },
    });
  };

  const unsub = subscribeFn((def) => {
    if (!scene.sys.isActive()) return;
    queue.push(def);
    pump();
  });

  const cleanup = () => {
    unsub();
    queue.length = 0;
    showing = false;
    scene.data?.set(TOAST_SUPPRESS_KEY, false);
    scene.data?.set(TOAST_LIST_KEY, []);
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
  scene.events.once(Phaser.Scenes.Events.DESTROY, cleanup);
}
