import { VIEW_H, VIEW_W } from './cameraZoom.ts';

export type OrientationMode = 'landscape' | 'portrait';
export type PortraitFrameMode = 'fill' | 'fit';

export interface PortraitStageLayout {
  mode: OrientationMode;
  preferredFrame: PortraitFrameMode;
  effectiveFrame: PortraitFrameMode;
  headerH: number;
  stageW: number;
  stageH: number;
  deckH: number;
  canvasW: number;
  canvasH: number;
  offsetX: number;
  offsetY: number;
  scale: number;
}

/**
 * Returns `true` when the viewport is mobile/tablet portrait (`height > width * 1.12` and narrow enough
 * to benefit from the vertical Handheld Portrait Console Deck).
 */
export function isPortraitViewport(winW: number, winH: number): boolean {
  if (!Number.isFinite(winW) || !Number.isFinite(winH) || winW <= 0 || winH <= 0) {
    return false;
  }
  return winH > winW * 1.12 && winW <= 900;
}

/**
 * Computes crisp responsive viewport metrics for both Desktop/Mobile Landscape (`480x270` centered FIT)
 * and Mobile Portrait Handheld Mode (warm top status strip + large zoomed/fitted pixel canvas +
 * bottom thumb-friendly touch console deck with zero wasted black void).
 */
export function computePortraitStageLayout(
  winW: number,
  winH: number,
  preferredFrame: PortraitFrameMode = 'fill',
  forceFit = false,
  focusNormX = 0.5,
): PortraitStageLayout {
  const safeW = Math.max(240, Math.round(Number.isFinite(winW) ? winW : VIEW_W));
  const safeH = Math.max(200, Math.round(Number.isFinite(winH) ? winH : VIEW_H));
  const aspect = VIEW_W / VIEW_H;

  if (!isPortraitViewport(safeW, safeH)) {
    const scale = Math.min(safeW / VIEW_W, safeH / VIEW_H);
    const canvasW = Math.max(1, Math.round(VIEW_W * scale));
    const canvasH = Math.max(1, Math.round(VIEW_H * scale));
    return {
      mode: 'landscape',
      preferredFrame,
      effectiveFrame: 'fit',
      headerH: 0,
      stageW: safeW,
      stageH: safeH,
      deckH: 0,
      canvasW,
      canvasH,
      offsetX: Math.round((safeW - canvasW) * 0.5),
      offsetY: Math.round((safeH - canvasH) * 0.5),
      scale,
    };
  }

  const headerH = safeH >= 740 ? 44 : 38;
  const usableH = Math.max(240, safeH - headerH);
  const effectiveFrame: PortraitFrameMode = forceFit ? 'fit' : preferredFrame;
  const minDeckH = safeH >= 760 ? 290 : Math.round(usableH * 0.44);

  if (effectiveFrame === 'fit') {
    const fitScale = safeW / VIEW_W;
    const canvasW = safeW;
    const canvasH = Math.max(120, Math.round(VIEW_H * fitScale));
    const stageH = Math.min(usableH - 180, Math.max(canvasH + 16, Math.round(usableH * 0.36)));
    const deckH = Math.max(180, usableH - stageH);
    return {
      mode: 'portrait',
      preferredFrame,
      effectiveFrame: 'fit',
      headerH,
      stageW: safeW,
      stageH,
      deckH,
      canvasW,
      canvasH,
      offsetX: 0,
      offsetY: Math.round((stageH - canvasH) * 0.5),
      scale: fitScale,
    };
  }

  // 'fill' mode: tall, zoomed pixel viewport tracking active hero/bobber horizontally!
  const targetStageH = Math.min(
    usableH - minDeckH,
    Math.max(Math.round(safeW / aspect) + 60, Math.round(usableH * 0.52)),
  );
  const stageH = Math.max(Math.round(safeW / aspect), targetStageH);
  const deckH = Math.max(180, usableH - stageH);
  const fillScale = Math.max(safeW / VIEW_W, stageH / VIEW_H);
  const canvasW = Math.round(VIEW_W * fillScale);
  const canvasH = Math.round(VIEW_H * fillScale);

  const clampedFocus = Number.isFinite(focusNormX) ? Math.max(0, Math.min(1, focusNormX)) : 0.5;
  const maxPanX = Math.max(0, canvasW - safeW);
  const desiredLeft = clampedFocus * canvasW - safeW * 0.5;
  const rawOff = Math.round(Math.max(0, Math.min(maxPanX, desiredLeft)));
  const offsetX = rawOff === 0 ? 0 : -rawOff;
  const rawOffY = Math.round((stageH - canvasH) * 0.5);
  const offsetY = rawOffY === 0 ? 0 : rawOffY;

  return {
    mode: 'portrait',
    preferredFrame,
    effectiveFrame: 'fill',
    headerH,
    stageW: safeW,
    stageH,
    deckH,
    canvasW,
    canvasH,
    offsetX,
    offsetY,
    scale: fillScale,
  };
}

/**
 * Toggles preferred mobile portrait viewport framing between zoomed `'fill'` and full-frame `'fit'`.
 */
export function togglePortraitFrameMode(cur: PortraitFrameMode): PortraitFrameMode {
  return cur === 'fill' ? 'fit' : 'fill';
}
