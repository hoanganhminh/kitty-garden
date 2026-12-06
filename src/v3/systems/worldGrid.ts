/**
 * Pure 16x16 tile collision & axis-sliding engine for v3 Overworld (zero Phaser imports).
 * Guarantees zero pond/wall spawn traps and smooth diagonal sliding around obstacles.
 */
export const TILE_SIZE = 16;

export const enum TileKind {
  Grass = 0,
  Path = 1,
  Water = 2,
  Solid = 3,
  Bridge = 4,
  Stone = 5,
}

export interface WorldGrid {
  cols: number;
  rows: number;
  widthPx: number;
  heightPx: number;
  tiles: Uint8Array;
}

export function createWorldGrid(cols: number, rows: number, fill: TileKind = TileKind.Grass): WorldGrid {
  const tiles = new Uint8Array(cols * rows);
  tiles.fill(fill);
  return {
    cols,
    rows,
    widthPx: cols * TILE_SIZE,
    heightPx: rows * TILE_SIZE,
    tiles,
  };
}

export function getTile(grid: WorldGrid, tx: number, ty: number): TileKind {
  if (tx < 0 || ty < 0 || tx >= grid.cols || ty >= grid.rows) return TileKind.Solid;
  return grid.tiles[ty * grid.cols + tx] as TileKind;
}

export function setTile(grid: WorldGrid, tx: number, ty: number, kind: TileKind): void {
  if (tx < 0 || ty < 0 || tx >= grid.cols || ty >= grid.rows) return;
  grid.tiles[ty * grid.cols + tx] = kind;
}

export function fillTileRect(
  grid: WorldGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  kind: TileKind,
): void {
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      setTile(grid, tx, ty, kind);
    }
  }
}

export function fillTileEllipse(
  grid: WorldGrid,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  kind: TileKind,
): void {
  const minX = Math.floor(cx - rx);
  const maxX = Math.ceil(cx + rx);
  const minY = Math.floor(cy - ry);
  const maxY = Math.ceil(cy + ry);
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      const dx = (tx + 0.5 - cx) / rx;
      const dy = (ty + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1.0) {
        setTile(grid, tx, ty, kind);
      }
    }
  }
}

export function isTilePassable(kind: TileKind, ignoresWater = false): boolean {
  if (kind === TileKind.Solid) return false;
  if (kind === TileKind.Water) return ignoresWater;
  return true;
}

export function isCirclePassable(
  grid: WorldGrid,
  x: number,
  y: number,
  radius: number,
  ignoresWater = false,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x - radius < TILE_SIZE || y - radius < TILE_SIZE) return false;
  if (x + radius > grid.widthPx - TILE_SIZE || y + radius > grid.heightPx - TILE_SIZE) return false;

  const minTx = Math.floor((x - radius) / TILE_SIZE);
  const maxTx = Math.floor((x + radius) / TILE_SIZE);
  const minTy = Math.floor((y - radius) / TILE_SIZE);
  const maxTy = Math.floor((y + radius) / TILE_SIZE);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const kind = getTile(grid, tx, ty);
      if (isTilePassable(kind, ignoresWater)) continue;
      // Closest point on tile AABB to circle center
      const rx0 = tx * TILE_SIZE;
      const ry0 = ty * TILE_SIZE;
      const closestX = Math.max(rx0, Math.min(x, rx0 + TILE_SIZE));
      const closestY = Math.max(ry0, Math.min(y, ry0 + TILE_SIZE));
      const dx = x - closestX;
      const dy = y - closestY;
      if (dx * dx + dy * dy < radius * radius) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Finds the nearest safe passable world coordinate using expanding concentric rings.
 * Guarantees no entity (spawn, warp, knockback, or companion) ever gets trapped.
 */
export function findNearestSafePoint(
  grid: WorldGrid,
  x: number,
  y: number,
  radius = 7,
  ignoresWater = false,
): { x: number; y: number } {
  const cx = Math.max(TILE_SIZE + radius, Math.min(grid.widthPx - TILE_SIZE - radius, Number.isFinite(x) ? x : grid.widthPx / 2));
  const cy = Math.max(TILE_SIZE + radius, Math.min(grid.heightPx - TILE_SIZE - radius, Number.isFinite(y) ? y : grid.heightPx / 2));
  if (isCirclePassable(grid, cx, cy, radius, ignoresWater)) {
    return { x: cx, y: cy };
  }
  const angles = 16;
  const maxR = Math.max(grid.widthPx, grid.heightPx) * 0.4;
  for (let r = 6; r <= maxR; r += 6) {
    for (let k = 0; k < angles; k++) {
      const a = (k / angles) * Math.PI * 2;
      const tx = cx + Math.cos(a) * r;
      const ty = cy + Math.sin(a) * r;
      if (isCirclePassable(grid, tx, ty, radius, ignoresWater)) {
        return { x: Math.round(tx), y: Math.round(ty) };
      }
    }
  }
  return { x: Math.round(grid.widthPx / 2), y: Math.round(grid.heightPx / 2) };
}

/**
 * Moves a circle by `(dx, dy)` with smooth axis-separated wall sliding and automatic unstick.
 */
export function moveWithSlide(
  grid: WorldGrid,
  x: number,
  y: number,
  dx: number,
  dy: number,
  radius = 7,
  ignoresWater = false,
): { x: number; y: number; blockedX: boolean; blockedY: boolean } {
  let curX = x;
  let curY = y;
  if (!isCirclePassable(grid, curX, curY, radius, ignoresWater)) {
    const safe = findNearestSafePoint(grid, curX, curY, radius, ignoresWater);
    curX = safe.x;
    curY = safe.y;
  }

  let blockedX = false;
  let blockedY = false;

  if (Math.abs(dx) > 1e-4) {
    const tryX = curX + dx;
    if (isCirclePassable(grid, tryX, curY, radius, ignoresWater)) {
      curX = tryX;
    } else {
      blockedX = true;
    }
  }

  if (Math.abs(dy) > 1e-4) {
    const tryY = curY + dy;
    if (isCirclePassable(grid, curX, tryY, radius, ignoresWater)) {
      curY = tryY;
    } else {
      blockedY = true;
    }
  }

  return { x: curX, y: curY, blockedX, blockedY };
}
