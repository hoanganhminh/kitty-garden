import { ZOOM_LEVELS } from './cameraZoom.ts';

export type TouchMode = 'auto' | 'on' | 'off';

export interface JoystickState {
  dx: number; // normalized -1..1 (0 inside deadzone)
  dy: number; // normalized -1..1 (0 inside deadzone)
  magnitude: number; // 0..1 after deadzone rescale
  knobX: number; // local pixel offset clamped to maxRadius
  knobY: number; // local pixel offset clamped to maxRadius
  active: boolean;
}

const TOUCH_MODE_ORDER: readonly TouchMode[] = ['auto', 'on', 'off'];

function cleanZero(v: number): number {
  return v === 0 ? 0 : v;
}

function nearestZoomIndex(zoom: number): number {
  if (!Number.isFinite(zoom)) return 0;
  let bestIdx = 0;
  let bestDist = Math.abs(zoom - ZOOM_LEVELS[0]);
  for (let i = 1; i < ZOOM_LEVELS.length; i++) {
    const d = Math.abs(zoom - ZOOM_LEVELS[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Type guard verifying persisted touch-control setting values.
 */
export function isValidTouchMode(value: unknown): value is TouchMode {
  return value === 'auto' || value === 'on' || value === 'off';
}

/**
 * Safely detects touch / coarse-pointer devices (returns `false` in Node/Vitest).
 */
export function detectCoarsePointer(): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      if (window.matchMedia('(pointer: coarse)').matches) return true;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number') {
      if (navigator.maxTouchPoints > 0) return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Cycles touch overlay visibility mode: `'auto' -> 'on' -> 'off' -> 'auto'`.
 */
export function nextTouchMode(current: TouchMode): TouchMode {
  const idx = TOUCH_MODE_ORDER.indexOf(current);
  if (idx < 0) return 'auto';
  return TOUCH_MODE_ORDER[(idx + 1) % TOUCH_MODE_ORDER.length];
}

/**
 * Determines whether virtual touch controls should currently be visible.
 */
export function shouldShowTouchControls(
  mode: TouchMode,
  isTouchDevice: boolean,
  lastInputWasKeyboard: boolean,
): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return Boolean(isTouchDevice) && !lastInputWasKeyboard;
}

/**
 * Computes radial-deadzone analog thumbstick vector & clamped visual knob offset.
 * Diagonals share uniform circular length (`magnitude <= 1`).
 */
export function computeJoystickVector(
  originX: number,
  originY: number,
  ptrX: number,
  ptrY: number,
  maxRadius = 18,
  deadzone = 3.5,
): JoystickState {
  if (
    !Number.isFinite(originX) ||
    !Number.isFinite(originY) ||
    !Number.isFinite(ptrX) ||
    !Number.isFinite(ptrY) ||
    !Number.isFinite(maxRadius) ||
    maxRadius <= 0
  ) {
    return { dx: 0, dy: 0, magnitude: 0, knobX: 0, knobY: 0, active: false };
  }

  const safeDead = Number.isFinite(deadzone)
    ? Math.max(0, Math.min(maxRadius - 0.001, deadzone))
    : 0;
  const rx = ptrX - originX;
  const ry = ptrY - originY;
  const dist = Math.hypot(rx, ry);

  if (dist <= 0) {
    return { dx: 0, dy: 0, magnitude: 0, knobX: 0, knobY: 0, active: false };
  }

  const ux = rx / dist;
  const uy = ry / dist;
  const clampedDist = Math.min(dist, maxRadius);
  const knobX = cleanZero(ux * clampedDist);
  const knobY = cleanZero(uy * clampedDist);

  if (dist <= safeDead) {
    return { dx: 0, dy: 0, magnitude: 0, knobX, knobY, active: false };
  }

  const magnitude = Math.min(1, (dist - safeDead) / (maxRadius - safeDead));
  return {
    dx: cleanZero(ux * magnitude),
    dy: cleanZero(uy * magnitude),
    magnitude: cleanZero(magnitude),
    knobX,
    knobY,
    active: true,
  };
}

/**
 * Maps a two-finger pinch distance ratio onto discrete `ZOOM_LEVELS` (`[1, 1.5, 2]`)
 * with hysteresis so small finger tremors never oscillate zoom levels.
 */
export function computePinchZoomTarget(
  startDist: number,
  currDist: number,
  startZoom: number,
): number {
  const startIdx = nearestZoomIndex(startZoom);
  if (
    !Number.isFinite(startDist) ||
    startDist <= 0 ||
    !Number.isFinite(currDist) ||
    currDist <= 0
  ) {
    return ZOOM_LEVELS[startIdx];
  }

  const ratio = currDist / startDist;
  const maxIdx = ZOOM_LEVELS.length - 1;
  if (ratio >= 1.65) return ZOOM_LEVELS[maxIdx];
  if (ratio >= 1.24) return ZOOM_LEVELS[Math.min(maxIdx, startIdx + 1)];
  if (ratio <= 0.6) return ZOOM_LEVELS[0];
  if (ratio <= 0.8) return ZOOM_LEVELS[Math.max(0, startIdx - 1)];
  return ZOOM_LEVELS[startIdx];
}

/**
 * Computes clamped grab-and-drag camera focus coordinates (`startFocus - dragScreen / zoom`)
 * kept strictly within `[halfViewW..worldW - halfViewW]` so zero black edge ever peeks.
 */
export function computePanFocus(
  startFocusX: number,
  startFocusY: number,
  dragScreenDx: number,
  dragScreenDy: number,
  zoom: number,
  worldW = 480,
  worldH = 270,
): { x: number; y: number } {
  const safeW = Number.isFinite(worldW) && worldW > 0 ? worldW : 480;
  const safeH = Number.isFinite(worldH) && worldH > 0 ? worldH : 270;
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const sx = Number.isFinite(startFocusX) ? startFocusX : safeW * 0.5;
  const sy = Number.isFinite(startFocusY) ? startFocusY : safeH * 0.5;
  const dx = Number.isFinite(dragScreenDx) ? dragScreenDx : 0;
  const dy = Number.isFinite(dragScreenDy) ? dragScreenDy : 0;

  const rawX = sx - dx / safeZoom;
  const rawY = sy - dy / safeZoom;

  const halfViewW = (safeW / safeZoom) * 0.5;
  const halfViewH = (safeH / safeZoom) * 0.5;

  const x =
    halfViewW >= safeW * 0.5
      ? safeW * 0.5
      : Math.max(halfViewW, Math.min(safeW - halfViewW, rawX));
  const y =
    halfViewH >= safeH * 0.5
      ? safeH * 0.5
      : Math.max(halfViewH, Math.min(safeH - halfViewH, rawY));

  return { x: cleanZero(x), y: cleanZero(y) };
}
