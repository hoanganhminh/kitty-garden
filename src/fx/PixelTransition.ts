import Phaser from 'phaser';

export type TransitionStyle = 'bayer' | 'iris' | 'curtain';

const GAME_W = 480;
const GAME_H = 270;
const TILE = 15; // 32 x 18 crisp grid

/**
 * SpriteCook-inspired retro pixel room transitions (Bayer diagonal tile wipe / Iris / Curtain).
 */
export function transitionToScene(
  scene: Phaser.Scene,
  targetKey: string,
  data?: object,
  style: TransitionStyle = 'bayer',
  durationMs = 280,
): void {
  if (scene.data?.get('__transitioning')) return;
  scene.data?.set('__transitioning', true);

  const g = scene.add.graphics().setDepth(9999).setScrollFactor(0);
  const state = { p: 0 };
  scene.tweens.add({
    targets: state,
    p: 1,
    duration: durationMs,
    ease: 'Quad.InOut',
    onUpdate: () => drawMask(g, state.p, style, false),
    onComplete: () => {
      g.destroy();
      scene.data?.set('__transitioning', false);
      scene.scene.start(targetKey, { ...(data ?? {}), __transStyle: style });
    },
  });
}

export function playSceneEnterTransition(
  scene: Phaser.Scene,
  style: TransitionStyle = 'bayer',
  durationMs = 260,
): void {
  const g = scene.add.graphics().setDepth(9999).setScrollFactor(0);
  const state = { p: 1 };
  drawMask(g, 1, style, true);
  scene.tweens.add({
    targets: state,
    p: 0,
    duration: durationMs,
    ease: 'Quad.Out',
    onUpdate: () => drawMask(g, state.p, style, true),
    onComplete: () => g.destroy(),
  });
}

function drawMask(
  g: Phaser.GameObjects.Graphics,
  progress: number,
  style: TransitionStyle,
  invert: boolean,
): void {
  g.clear();
  if (progress <= 0.005) return;
  g.fillStyle(0x18121f, 1);

  if (style === 'curtain') {
    const h = Math.ceil((GAME_H / 2) * progress);
    g.fillRect(0, 0, GAME_W, h);
    g.fillRect(0, GAME_H - h, GAME_W, h);
    return;
  }

  const cols = Math.ceil(GAME_W / TILE);
  const rows = Math.ceil(GAME_H / TILE);
  const cx = cols / 2;
  const cy = rows / 2;
  const maxDist = Math.hypot(cx, cy);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let delay: number;
      if (style === 'iris') {
        const d = Math.hypot(c + 0.5 - cx, r + 0.5 - cy) / maxDist;
        delay = invert ? d : 1 - d;
      } else {
        const checker = ((c + r) & 1) * 0.14;
        delay = ((c / cols) * 0.65 + (r / rows) * 0.21 + checker);
      }
      const local = Math.max(0, Math.min(1, (progress * 1.65) - delay * 0.65));
      if (local <= 0.02) continue;
      const sz = Math.ceil(TILE * local);
      const ox = Math.floor((TILE - sz) / 2);
      g.fillRect(c * TILE + ox, r * TILE + ox, sz, sz);
    }
  }
}
