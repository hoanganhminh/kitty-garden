import Phaser from 'phaser';
import { makePixelText, sanitizePixelText } from '../ui/PixelUi.ts';

/** Maximum simultaneous floating text popups per Phaser scene to prevent GC/WebGL bloat on huge AoE bursts. */
export const MAX_ACTIVE_FLOATING = 28;

type FloatingTextNode = Phaser.GameObjects.BitmapText | Phaser.GameObjects.Text;
const activeFloatingByScene = new WeakMap<Phaser.Scene, FloatingTextNode[]>();

function getSceneFloatingBucket(scene: Phaser.Scene): FloatingTextNode[] {
  let list = activeFloatingByScene.get(scene);
  if (!list) {
    list = [];
    activeFloatingByScene.set(scene, list);
    scene.events?.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      activeFloatingByScene.delete(scene);
    });
  }
  return list;
}

export function spawnFloatingText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  color = '#fff4d2',
  fontSize = 9,
  risePx = 22,
  durationMs = 760,
): void {
  const bucket = getSceneFloatingBucket(scene);
  // Prune any already-destroyed popups and recycle the oldest when at cap
  for (let i = bucket.length - 1; i >= 0; i--) {
    if (!bucket[i].active) bucket.splice(i, 1);
  }
  while (bucket.length >= MAX_ACTIVE_FLOATING) {
    const oldest = bucket.shift();
    if (oldest) {
      scene.tweens.killTweensOf(oldest);
      if (oldest.active) oldest.destroy();
    }
  }

  const rx = Math.round(x);
  const ry = Math.round(y);
  const clean = sanitizePixelText(label);

  let txt: FloatingTextNode;
  if (scene.cache.bitmapFont.exists('pixel_sm_outline')) {
    const useLarge = fontSize >= 11 && scene.cache.bitmapFont.exists('pixel_lg_outline');
    txt = makePixelText(scene, rx, ry, clean, {
      font: useLarge ? 'pixel_lg_outline' : 'pixel_sm_outline',
      size: useLarge ? 16 : 13,
      color,
      originX: 0.5,
      originY: 0.5,
      align: 'center',
      depth: 500,
    });
  } else {
    txt = scene.add
      .text(rx, ry, clean, {
        fontFamily: '"Trebuchet MS", "Segoe UI", Tahoma, sans-serif',
        fontSize: `${Math.max(8, fontSize)}px`,
        fontStyle: 'bold',
        color,
        stroke: '#1c1420',
        strokeThickness: 2,
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(500);
  }

  bucket.push(txt);
  const detach = () => {
    const idx = bucket.indexOf(txt);
    if (idx >= 0) bucket.splice(idx, 1);
  };
  txt.once(Phaser.GameObjects.Events.DESTROY, detach);

  scene.tweens.add({
    targets: txt,
    y: Math.round(y - risePx),
    alpha: { from: 1, to: 0 },
    duration: durationMs,
    ease: 'Cubic.Out',
    onComplete: () => {
      detach();
      if (txt.active) txt.destroy();
    },
  });
}

export function spawnParticleBurst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  frame: number,
  count = 5,
  tint = 0xffffff,
  speed = 26,
  depth = 420,
): void {
  if (!scene.textures.exists('particles')) return;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
    const dist = speed * (0.5 + Math.random() * 0.8);
    const p = scene.add
      .image(Math.round(x), Math.round(y), 'particles', frame)
      .setTint(tint)
      .setDepth(depth)
      .setScale(0.85 + Math.random() * 0.4);

    scene.tweens.add({
      targets: p,
      x: Math.round(x + Math.cos(angle) * dist),
      y: Math.round(y + Math.sin(angle) * dist - 8),
      alpha: 0,
      scale: 0.4,
      duration: 420 + Math.random() * 260,
      ease: 'Quad.Out',
      onComplete: () => p.destroy(),
    });
  }
}
