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
  const hat = scene.add.image(0, 0, 'hats_sheet', 0).setOrigin(0.5, 0.91).setScale(scale);
  const weapon = scene.add.image(0, 0, 'weapons_sheet', 0).setOrigin(0.5, 0.91).setScale(scale);
  container.add([shadow, body, weapon, hat]);

  let currentRow = CAT_BREED_MAP[cat.breedId].rowIndex;
  let currentTint: number | undefined = CAT_BREED_MAP[cat.breedId].tint;
  let hasWeapon = false;
  let currentCol = 0;

  const setFrame = (col: number) => {
    currentCol = col;
    body.setFrame(currentRow * 6 + col);
    // Subtle vertical bob synced to animation frame so hat & weapon stay glued to head/paw
    const bobY = col === 1 ? 1 * scale : col === 2 ? -1 * scale : col === 5 ? 5 * scale : 0;
    hat.setY(bobY);
    weapon.setY(col === 4 ? -1 * scale : bobY);
    weapon.setVisible(col !== 5 && hasWeapon);
    weapon.setAngle(col === 4 ? (body.flipX ? -24 : 24) : 0);
  };

  const setFacing = (facingRight: boolean) => {
    const flip = !facingRight;
    body.setFlipX(flip);
    hat.setFlipX(flip);
    weapon.setFlipX(flip);
  };

  const applyCosmetics = (next: CatInstanceState) => {
    const breedDef = CAT_BREED_MAP[next.breedId];
    currentRow = breedDef.rowIndex;
    currentTint = breedDef.tint;
    if (currentTint !== undefined) body.setTint(currentTint);
    else body.clearTint();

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
    if (hasWeapon) {
      weapon.setTexture(weapSheet, weapDef.frame).setVisible(currentCol !== 5);
    } else {
      weapon.setVisible(false);
    }
    setFrame(currentCol);
  };

  const flashWhite = (ms = 80) => {
    body.setTintFill(0xfff7e6);
    hat.setTintFill(0xfff7e6);
    scene.time.delayedCall(ms, () => {
      if (body.active) {
        if (currentTint !== undefined) body.setTint(currentTint);
        else body.clearTint();
      }
      if (hat.active) hat.clearTint();
    });
  };

  const squash = (sx = 1.22, sy = 0.8) => {
    scene.tweens.killTweensOf([body, hat, weapon]);
    body.setScale(scale * sx, scale * sy);
    hat.setScale(scale * sx, scale * sy);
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
