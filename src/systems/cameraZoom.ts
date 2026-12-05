export const ZOOM_LEVELS: readonly number[] = [1, 1.5, 2];

function nearestZoomIndex(cur: number): number {
  if (!Number.isFinite(cur)) return 0;
  let bestIdx = 0;
  let bestDist = Math.abs(cur - ZOOM_LEVELS[0]);
  for (let i = 1; i < ZOOM_LEVELS.length; i++) {
    const dist = Math.abs(cur - ZOOM_LEVELS[i]);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Cycles to the next discrete zoom level (`1 -> 1.5 -> 2 -> 1`).
 */
export function nextZoomLevel(cur: number): number {
  const idx = nearestZoomIndex(cur);
  return ZOOM_LEVELS[(idx + 1) % ZOOM_LEVELS.length];
}

/**
 * Steps discrete zoom level from mouse wheel delta (`deltaY < 0` zooms in, `> 0` zooms out).
 */
export function stepZoomByWheel(cur: number, deltaY: number): number {
  const idx = nearestZoomIndex(cur);
  if (!Number.isFinite(deltaY) || deltaY === 0) return ZOOM_LEVELS[idx];
  if (deltaY < 0) {
    return ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, idx + 1)];
  }
  return ZOOM_LEVELS[Math.max(0, idx - 1)];
}

/**
 * Computes Phaser 3 center-origin camera `scrollX` / `scrollY` clamped strictly within
 * `[0, worldW] x [0, worldH]` so no black border ever peeks past world edges.
 */
export function computeZoomScroll(
  focusX: number,
  focusY: number,
  zoom: number,
  viewW = 480,
  viewH = 270,
  worldW = 480,
  worldH = 270,
): { scrollX: number; scrollY: number } {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const safeFocusX = Number.isFinite(focusX) ? focusX : worldW * 0.5;
  const safeFocusY = Number.isFinite(focusY) ? focusY : worldH * 0.5;

  const visW = viewW / safeZoom;
  const visH = viewH / safeZoom;

  let centerX: number;
  if (visW >= worldW) {
    centerX = worldW * 0.5;
  } else {
    const halfW = visW * 0.5;
    centerX = Math.max(halfW, Math.min(worldW - halfW, safeFocusX));
  }

  let centerY: number;
  if (visH >= worldH) {
    centerY = worldH * 0.5;
  } else {
    const halfH = visH * 0.5;
    centerY = Math.max(halfH, Math.min(worldH - halfH, safeFocusY));
  }

  const scrollX = centerX - viewW * 0.5;
  const scrollY = centerY - viewH * 0.5;
  return {
    scrollX: scrollX === 0 ? 0 : scrollX,
    scrollY: scrollY === 0 ? 0 : scrollY,
  };
}

/**
 * Checks whether an interactive world prop cooldown has elapsed.
 */
export function canTriggerInteract(
  lastTimeSec: number,
  nowSec: number,
  cooldownSec: number,
): boolean {
  if (!Number.isFinite(nowSec) || !Number.isFinite(cooldownSec)) return false;
  if (cooldownSec <= 0) return true;
  if (lastTimeSec === Number.NEGATIVE_INFINITY) return true;
  if (!Number.isFinite(lastTimeSec)) return false;
  return nowSec - lastTimeSec >= cooldownSec;
}
