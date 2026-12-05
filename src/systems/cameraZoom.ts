export const VIEW_W = 480;
export const VIEW_H = 270;
export const SANCTUARY_W = 960;
export const SANCTUARY_H = 540;

export type GardenZoneId = 'meadow' | 'orchard' | 'cottage' | 'cove';

export interface GardenZoneDef {
  id: GardenZoneId;
  i18nKey: 'zoneMeadow' | 'zoneOrchard' | 'zoneCottage' | 'zoneCove';
  camX: number;
  camY: number;
  spawnX: number;
  spawnY: number;
  bounds: { x: number; y: number; w: number; h: number };
}

export const GARDEN_ZONES: readonly GardenZoneDef[] = [
  {
    id: 'meadow',
    i18nKey: 'zoneMeadow',
    camX: 240,
    camY: 135,
    spawnX: 112,
    spawnY: 142,
    bounds: { x: 0, y: 0, w: VIEW_W, h: VIEW_H },
  },
  {
    id: 'orchard',
    i18nKey: 'zoneOrchard',
    camX: 720,
    camY: 135,
    spawnX: 640,
    spawnY: 148,
    bounds: { x: VIEW_W, y: 0, w: VIEW_W, h: VIEW_H },
  },
  {
    id: 'cottage',
    i18nKey: 'zoneCottage',
    camX: 240,
    camY: 405,
    spawnX: 240,
    spawnY: 422,
    bounds: { x: 0, y: VIEW_H, w: VIEW_W, h: VIEW_H },
  },
  {
    id: 'cove',
    i18nKey: 'zoneCove',
    camX: 720,
    camY: 405,
    spawnX: 675,
    spawnY: 410,
    bounds: { x: VIEW_W, y: VIEW_H, w: VIEW_W, h: VIEW_H },
  },
];

export const ZOOM_LEVELS: readonly number[] = [1, 1.5, 2];

/**
 * Returns the 2x2 sanctuary zone containing world coordinate `(x, y)`.
 */
export function getZoneAtPoint(x: number, y: number): GardenZoneId {
  const east = Number.isFinite(x) && x >= VIEW_W;
  const south = Number.isFinite(y) && y >= VIEW_H;
  if (!south && !east) return 'meadow';
  if (!south && east) return 'orchard';
  if (south && !east) return 'cottage';
  return 'cove';
}

/**
 * Cycles clockwise/reading-order through the 4 sanctuary zones (`meadow -> orchard -> cottage -> cove -> meadow`).
 */
export function nextGardenZone(current: GardenZoneId): GardenZoneDef {
  const idx = GARDEN_ZONES.findIndex((z) => z.id === current);
  if (idx < 0) return GARDEN_ZONES[0];
  return GARDEN_ZONES[(idx + 1) % GARDEN_ZONES.length];
}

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
  viewW = VIEW_W,
  viewH = VIEW_H,
  worldW = viewW,
  worldH = viewH,
): { scrollX: number; scrollY: number } {
  const safeViewW = Number.isFinite(viewW) && viewW > 0 ? viewW : VIEW_W;
  const safeViewH = Number.isFinite(viewH) && viewH > 0 ? viewH : VIEW_H;
  const safeWorldW = Number.isFinite(worldW) && worldW > 0 ? worldW : safeViewW;
  const safeWorldH = Number.isFinite(worldH) && worldH > 0 ? worldH : safeViewH;
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const safeFocusX = Number.isFinite(focusX) ? focusX : safeWorldW * 0.5;
  const safeFocusY = Number.isFinite(focusY) ? focusY : safeWorldH * 0.5;

  const visW = safeViewW / safeZoom;
  const visH = safeViewH / safeZoom;

  let centerX: number;
  if (visW >= safeWorldW) {
    centerX = safeWorldW * 0.5;
  } else {
    const halfW = visW * 0.5;
    centerX = Math.max(halfW, Math.min(safeWorldW - halfW, safeFocusX));
  }

  let centerY: number;
  if (visH >= safeWorldH) {
    centerY = safeWorldH * 0.5;
  } else {
    const halfH = visH * 0.5;
    centerY = Math.max(halfH, Math.min(safeWorldH - halfH, safeFocusY));
  }

  const scrollX = centerX - safeViewW * 0.5;
  const scrollY = centerY - safeViewH * 0.5;
  return {
    scrollX: scrollX === 0 ? 0 : scrollX,
    scrollY: scrollY === 0 ? 0 : scrollY,
  };
}

/**
 * Computes a calm cozy camera focus target with a rectangular deadzone around `(camX, camY)`.
 * Only nudges the camera once `|target - cam| > dead` so small strolls stay steady.
 */
export function computeDeadzoneFollow(
  camX: number,
  camY: number,
  targetX: number,
  targetY: number,
  deadX = 48,
  deadY = 26,
): { x: number; y: number } {
  const safeCamX = Number.isFinite(camX) ? camX : 0;
  const safeCamY = Number.isFinite(camY) ? camY : 0;
  const safeTargetX = Number.isFinite(targetX) ? targetX : safeCamX;
  const safeTargetY = Number.isFinite(targetY) ? targetY : safeCamY;
  const safeDeadX = Number.isFinite(deadX) ? Math.max(0, deadX) : 48;
  const safeDeadY = Number.isFinite(deadY) ? Math.max(0, deadY) : 26;

  const dx = safeTargetX - safeCamX;
  const dy = safeTargetY - safeCamY;

  let x = safeCamX;
  if (dx > safeDeadX) x = safeTargetX - safeDeadX;
  else if (dx < -safeDeadX) x = safeTargetX + safeDeadX;

  let y = safeCamY;
  if (dy > safeDeadY) y = safeTargetY - safeDeadY;
  else if (dy < -safeDeadY) y = safeTargetY + safeDeadY;

  return {
    x: x === 0 ? 0 : x,
    y: y === 0 ? 0 : y,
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
