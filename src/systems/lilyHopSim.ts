/**
 * Pure simulation logic for Mini-Game #4: Lily Pad Hop.
 * Zero Phaser imports so Vitest executes deterministically in Node.
 */

export const LILY_LANES = 7; // row 0 = south safe bank, rows 1..5 = drifting pond lanes, row 6 = north finish bank
export const LILY_PLAY_LEFT = 24;
export const LILY_PLAY_RIGHT = 456;
export const LILY_STEP_X = 36;
export const LILY_START_LIVES = 3;
export const LILY_MAX_TIME = 45;

const START_ROW = 0;
const FINISH_ROW = LILY_LANES - 1;
const START_X = Math.round((LILY_PLAY_LEFT + LILY_PLAY_RIGHT) * 0.5); // 240
const PAD_LAND_FORGIVENESS = 9;
const DRAGONFLY_PICKUP_DIST = 22;
const WOBBLE_SINK_SEC = 1.15;
const WOBBLE_RESPAWN_SEC = 2.2;
const WRAP_MARGIN = 34;
const CARRY_OUT_MARGIN = 14;
const BASE_LANE_SPEEDS: readonly number[] = [0, 26, -32, 37, -31, 41, 0];

export type PadKind = 'normal' | 'lotus' | 'wobble' | 'koi_boost';
export type HopDir = 'up' | 'down' | 'left' | 'right';
export type LilyRank = 'S' | 'A' | 'B' | 'C';

export interface LilyPad {
  id: number;
  row: number;
  x: number;
  radius: number;
  kind: PadKind;
  wobbleTimer: number;
  sunk: boolean;
  respawnTimer: number;
}

export interface LilyDragonfly {
  id: number;
  row: number;
  x: number;
  speed: number;
  collected: boolean;
  phase: number;
}

export interface LilyHopState {
  phase: 'playing' | 'done';
  timeLeft: number;
  score: number;
  lives: number;
  combo: number;
  maxCombo: number;
  wave: number;
  crossings: number;
  dragonfliesCaught: number;
  playerRow: number;
  playerX: number;
  ridingPadId: number | null;
  laneSpeeds: number[];
  pads: LilyPad[];
  dragonflies: LilyDragonfly[];
  nextId: number;
  lastEvent: 'none' | 'hop' | 'lotus' | 'koi' | 'bug' | 'cross' | 'splash';
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function wrapX(x: number, minX: number, maxX: number): number {
  const span = maxX - minX;
  if (span <= 0) return minX;
  if (x > maxX) return minX + ((x - minX) % span);
  if (x < minX) return maxX - ((maxX - x) % span);
  return x;
}

function padRadiusFor(kind: PadKind): number {
  switch (kind) {
    case 'normal':
      return 21;
    case 'lotus':
      return 21;
    case 'koi_boost':
      return 20;
    case 'wobble':
      return 19;
  }
}

function populateWaveLanes(state: LilyHopState, rng: () => number): void {
  const wrapLeft = LILY_PLAY_LEFT - WRAP_MARGIN;
  const wrapRight = LILY_PLAY_RIGHT + WRAP_MARGIN;
  const wrapSpan = wrapRight - wrapLeft;
  const speedScale = Math.min(1.85, 1 + (state.wave - 1) * 0.11);

  const laneSpeeds: number[] = [];
  for (let r = 0; r < LILY_LANES; r++) {
    const base = BASE_LANE_SPEEDS[r] ?? 0;
    if (base === 0) {
      laneSpeeds.push(0);
    } else {
      const sign = base > 0 ? 1 : -1;
      const jitter = (rng() - 0.5) * 4;
      laneSpeeds.push(sign * Math.max(18, Math.abs(base) * speedScale + jitter));
    }
  }
  state.laneSpeeds = laneSpeeds;

  const pads: LilyPad[] = [];
  for (let row = 1; row < FINISH_ROW; row++) {
    // Generous, always-playable 3-4 pads per drifting water lane
    const count =
      row === 1
        ? 4
        : state.wave <= 2
          ? row === 4
            ? 3
            : 4
          : row % 2 === 1
            ? 4
            : 3;
    const spacing = wrapSpan / count;
    const maxJitter = Math.min(20, spacing * 0.18);

    // Align row 1 gently near START_X so opening hop is immediately welcoming
    const baseOffset =
      row === 1
        ? (((START_X - wrapLeft) % spacing) + spacing) % spacing
        : rng() * spacing;

    let wobblesInRow = 0;
    let lotusesInRow = 0;
    let koisInRow = 0;
    for (let i = 0; i < count; i++) {
      let rawX = wrapLeft + baseOffset + i * spacing;
      const isWelcomeCenter = row === 1 && Math.abs(rawX - START_X) < spacing * 0.35;
      if (isWelcomeCenter) {
        rawX = START_X + (rng() - 0.5) * 10;
      } else {
        rawX += (rng() - 0.5) * 2 * maxJitter;
      }
      const x = wrapX(rawX, wrapLeft, wrapRight);

      let kind: PadKind = 'normal';
      if (!isWelcomeCenter) {
        const roll = rng();
        const wobbleChance = Math.min(0.26, 0.14 + (state.wave - 1) * 0.025);
        if (roll < 0.16 && lotusesInRow < 1) {
          kind = 'lotus';
          lotusesInRow += 1;
        } else if (roll >= 0.16 && roll < 0.16 + wobbleChance && wobblesInRow < count - 2) {
          kind = 'wobble';
          wobblesInRow += 1;
        } else if (
          roll >= 0.16 + wobbleChance &&
          roll < 0.27 + wobbleChance &&
          koisInRow < 1 &&
          row <= FINISH_ROW - 2
        ) {
          kind = 'koi_boost';
          koisInRow += 1;
        }
      }

      pads.push({
        id: state.nextId++,
        row,
        x,
        radius: padRadiusFor(kind),
        kind,
        wobbleTimer: 0,
        sunk: false,
        respawnTimer: 0,
      });
    }
  }

  // Guarantee variety every wave: at least one lotus, one wobble, and one koi_boost
  const pickVisibleNormal = (preferredRows: readonly number[]): LilyPad | undefined => {
    for (const r of preferredRows) {
      const candidate = pads.find(
        (p) =>
          p.row === r &&
          p.kind === 'normal' &&
          p.x >= LILY_PLAY_LEFT + 56 &&
          p.x <= LILY_PLAY_RIGHT - 56 &&
          !(r === 1 && Math.abs(p.x - START_X) < 34),
      );
      if (candidate) return candidate;
    }
    return pads.find((p) => p.kind === 'normal' && !(p.row === 1 && Math.abs(p.x - START_X) < 34));
  };

  if (!pads.some((p) => p.kind === 'lotus')) {
    const p = pickVisibleNormal([2, 4, 3, 5]);
    if (p) {
      p.kind = 'lotus';
      p.radius = padRadiusFor('lotus');
    }
  }
  if (!pads.some((p) => p.kind === 'koi_boost')) {
    const p = pickVisibleNormal([3, 2, 4, 1]);
    if (p) {
      p.kind = 'koi_boost';
      p.radius = padRadiusFor('koi_boost');
    }
  }
  if (!pads.some((p) => p.kind === 'wobble')) {
    const p = pickVisibleNormal([4, 5, 3, 2]);
    if (p) {
      p.kind = 'wobble';
      p.radius = padRadiusFor('wobble');
    }
  }

  state.pads = pads;

  // Spawn 2-3 golden dragonflies drifting gently across distinct water lanes
  const bugCount = rng() < 0.35 ? 2 : 3;
  const candidateRows = [2, 4, 3, 5, 1];
  const shift = Math.floor(rng() * candidateRows.length);
  const dragonflies: LilyDragonfly[] = [];
  for (let i = 0; i < bugCount; i++) {
    const row = candidateRows[(shift + i * 2) % candidateRows.length];
    const dir = (laneSpeeds[row] ?? 1) >= 0 ? -1 : 1;
    const speed = dir * (18 + rng() * 12) * Math.min(1.5, 1 + (state.wave - 1) * 0.08);
    const x =
      LILY_PLAY_LEFT +
      72 +
      ((i * 124 + Math.floor(rng() * 54)) % (LILY_PLAY_RIGHT - LILY_PLAY_LEFT - 144));
    dragonflies.push({
      id: state.nextId++,
      row,
      x,
      speed,
      collected: false,
      phase: rng() * Math.PI * 2,
    });
  }
  state.dragonflies = dragonflies;
}

function findPadAt(state: LilyHopState, row: number, x: number): LilyPad | null {
  let best: LilyPad | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < state.pads.length; i++) {
    const pad = state.pads[i];
    if (pad.row !== row || pad.sunk) continue;
    const dist = Math.abs(x - pad.x);
    if (dist <= pad.radius + PAD_LAND_FORGIVENESS && dist < bestDist) {
      best = pad;
      bestDist = dist;
    }
  }
  return best;
}

function findNearestUnsunkPad(state: LilyHopState, row: number, x: number): LilyPad | null {
  let best: LilyPad | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < state.pads.length; i++) {
    const pad = state.pads[i];
    if (pad.row !== row || pad.sunk) continue;
    if (pad.x < LILY_PLAY_LEFT || pad.x > LILY_PLAY_RIGHT) continue;
    const dist = Math.abs(x - pad.x);
    if (dist < bestDist) {
      best = pad;
      bestDist = dist;
    }
  }
  if (best) return best;
  for (let i = 0; i < state.pads.length; i++) {
    const pad = state.pads[i];
    if (pad.row !== row || pad.sunk) continue;
    const dist = Math.abs(x - pad.x);
    if (dist < bestDist) {
      best = pad;
      bestDist = dist;
    }
  }
  return best;
}

function collectNearbyDragonflies(state: LilyHopState): boolean {
  let caught = false;
  const mult = Math.max(1, Math.min(state.combo, 5));
  for (let i = 0; i < state.dragonflies.length; i++) {
    const bug = state.dragonflies[i];
    if (bug.collected || bug.row !== state.playerRow) continue;
    if (Math.abs(state.playerX - bug.x) <= DRAGONFLY_PICKUP_DIST) {
      bug.collected = true;
      state.dragonfliesCaught += 1;
      state.score += 45 * mult;
      caught = true;
    }
  }
  return caught;
}

function triggerSplash(state: LilyHopState): 'splash' {
  state.lives = Math.max(0, state.lives - 1);
  state.combo = 0;
  state.playerRow = START_ROW;
  state.playerX = START_X;
  state.ridingPadId = null;
  if (state.lives <= 0) {
    state.phase = 'done';
  }
  state.lastEvent = 'splash';
  return 'splash';
}

function completeCrossing(state: LilyHopState, rng: () => number): 'cross' {
  state.combo += 1;
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;
  state.score += 120 + state.wave * 20;
  state.crossings += 1;
  state.wave += 1;
  state.playerRow = START_ROW;
  state.playerX = START_X;
  state.ridingPadId = null;
  populateWaveLanes(state, rng);
  state.lastEvent = 'cross';
  return 'cross';
}

/**
 * Creates a fresh Lily Pad Hop arcade run with generous drifting lanes and golden dragonflies.
 */
export function createLilyHopState(rng: () => number = Math.random): LilyHopState {
  const state: LilyHopState = {
    phase: 'playing',
    timeLeft: LILY_MAX_TIME,
    score: 0,
    lives: LILY_START_LIVES,
    combo: 0,
    maxCombo: 0,
    wave: 1,
    crossings: 0,
    dragonfliesCaught: 0,
    playerRow: START_ROW,
    playerX: START_X,
    ridingPadId: null,
    laneSpeeds: new Array<number>(LILY_LANES).fill(0),
    pads: [],
    dragonflies: [],
    nextId: 1,
    lastEvent: 'none',
  };
  populateWaveLanes(state, rng);
  return state;
}

/**
 * Executes a single directional hop (up/down 1 lane, left/right by `LILY_STEP_X`).
 * Handles bank safety, north finish crossings, lotus bonuses, wobble activation,
 * koi boost +2 lane vaults, dragonfly collection, and splash penalties.
 */
export function tryHop(
  state: LilyHopState,
  dir: HopDir,
  rng: () => number = Math.random,
): LilyHopState['lastEvent'] {
  if (state.phase !== 'playing') {
    state.lastEvent = 'none';
    return 'none';
  }

  let targetRow = state.playerRow;
  let targetX = state.playerX;

  switch (dir) {
    case 'up':
      targetRow = Math.min(FINISH_ROW, state.playerRow + 1);
      break;
    case 'down':
      if (state.playerRow <= START_ROW) {
        state.lastEvent = 'none';
        return 'none';
      }
      targetRow = Math.max(START_ROW, state.playerRow - 1);
      break;
    case 'left':
      targetX = clamp(state.playerX - LILY_STEP_X, LILY_PLAY_LEFT, LILY_PLAY_RIGHT);
      break;
    case 'right':
      targetX = clamp(state.playerX + LILY_STEP_X, LILY_PLAY_LEFT, LILY_PLAY_RIGHT);
      break;
  }

  // Safe south starting bank
  if (targetRow === START_ROW) {
    if (state.playerRow === START_ROW && targetX === state.playerX) {
      state.lastEvent = 'none';
      return 'none';
    }
    state.playerRow = START_ROW;
    state.playerX = targetX;
    state.ridingPadId = null;
    state.lastEvent = 'hop';
    return 'hop';
  }

  // North golden-lotus finish bank!
  if (targetRow >= FINISH_ROW) {
    return completeCrossing(state, rng);
  }

  // Water lanes (rows 1..5)
  const landed = findPadAt(state, targetRow, targetX);
  if (!landed) {
    return triggerSplash(state);
  }

  state.playerRow = targetRow;
  state.playerX = targetX;
  state.ridingPadId = landed.id;

  state.combo += 1;
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;
  const mult = Math.min(state.combo, 5);
  state.score += 15 * mult;

  if (landed.kind === 'wobble' && landed.wobbleTimer <= 0) {
    landed.wobbleTimer = WOBBLE_SINK_SEC;
  }

  if (landed.kind === 'lotus') {
    state.score += 30;
  }

  const caughtHere = collectNearbyDragonflies(state);

  if (landed.kind === 'koi_boost') {
    const vaultRow = Math.min(FINISH_ROW, targetRow + 2);
    if (vaultRow >= FINISH_ROW) {
      return completeCrossing(state, rng);
    }
    const directPad = findPadAt(state, vaultRow, targetX);
    const destPad = directPad ?? findNearestUnsunkPad(state, vaultRow, targetX);
    state.playerRow = vaultRow;
    if (destPad) {
      state.playerX = directPad ? targetX : clamp(destPad.x, LILY_PLAY_LEFT, LILY_PLAY_RIGHT);
      state.ridingPadId = destPad.id;
      if (destPad.kind === 'wobble' && destPad.wobbleTimer <= 0) {
        destPad.wobbleTimer = WOBBLE_SINK_SEC;
      } else if (destPad.kind === 'lotus') {
        state.score += 30;
      }
    } else {
      state.ridingPadId = null;
    }
    collectNearbyDragonflies(state);
    state.lastEvent = 'koi';
    return 'koi';
  }

  const evt: LilyHopState['lastEvent'] = caughtHere
    ? 'bug'
    : landed.kind === 'lotus'
      ? 'lotus'
      : 'hop';
  state.lastEvent = evt;
  return evt;
}

/**
 * Advances round timer, drifting lily pads, wobble/respawn timers, player pad-riding drift,
 * and golden dragonfly movement + proximity pickup.
 */
export function stepLilyHop(
  state: LilyHopState,
  dt: number,
  _rng: () => number = Math.random,
): LilyHopState['lastEvent'] {
  if (state.phase !== 'playing' || !Number.isFinite(dt) || dt <= 0) {
    return 'none';
  }

  state.timeLeft = Math.max(0, state.timeLeft - dt);
  if (state.timeLeft <= 0) {
    state.phase = 'done';
    state.lastEvent = 'none';
    return 'none';
  }

  const wrapLeft = LILY_PLAY_LEFT - WRAP_MARGIN;
  const wrapRight = LILY_PLAY_RIGHT + WRAP_MARGIN;
  let event: LilyHopState['lastEvent'] = 'none';

  for (let i = 0; i < state.pads.length; i++) {
    const pad = state.pads[i];
    const speed = state.laneSpeeds[pad.row] ?? 0;
    pad.x = wrapX(pad.x + speed * dt, wrapLeft, wrapRight);

    if (pad.sunk) {
      pad.respawnTimer -= dt;
      if (pad.respawnTimer <= 0) {
        pad.sunk = false;
        pad.respawnTimer = 0;
        pad.wobbleTimer = 0;
      }
    } else if (pad.kind === 'wobble') {
      if (pad.wobbleTimer === 0 && state.ridingPadId === pad.id) {
        pad.wobbleTimer = WOBBLE_SINK_SEC;
      }
      if (pad.wobbleTimer > 0) {
        pad.wobbleTimer -= dt;
        if (pad.wobbleTimer <= 0) {
          pad.wobbleTimer = 0;
          pad.sunk = true;
          pad.respawnTimer = WOBBLE_RESPAWN_SEC;
          if (state.ridingPadId === pad.id) {
            event = triggerSplash(state);
          }
        }
      }
    }
  }

  // Carry player horizontally while standing on a drifting pad
  if (
    state.phase === 'playing' &&
    state.playerRow >= 1 &&
    state.playerRow < FINISH_ROW &&
    state.ridingPadId !== null
  ) {
    const speed = state.laneSpeeds[state.playerRow] ?? 0;
    state.playerX += speed * dt;
    if (
      state.playerX < LILY_PLAY_LEFT - CARRY_OUT_MARGIN ||
      state.playerX > LILY_PLAY_RIGHT + CARRY_OUT_MARGIN
    ) {
      event = triggerSplash(state);
    }
  }

  // Drift golden dragonflies and check proximity collection
  for (let i = 0; i < state.dragonflies.length; i++) {
    const bug = state.dragonflies[i];
    if (bug.collected) continue;
    bug.x = wrapX(bug.x + bug.speed * dt, wrapLeft, wrapRight);
    bug.phase += dt * 6.5;
  }

  if (state.phase === 'playing' && collectNearbyDragonflies(state)) {
    if (event !== 'splash') event = 'bug';
  }

  state.lastEvent = event;
  return event;
}

/**
 * Computes arcade letter rank from final score.
 */
export function computeLilyRank(score: number): LilyRank {
  if (score >= 550) return 'S';
  if (score >= 320) return 'A';
  if (score >= 150) return 'B';
  return 'C';
}

/**
 * Computes generous cozy coin & captain XP payout for a finished run.
 */
export function computeLilyRewards(
  score: number,
  crossings: number,
  bugs: number,
): { coins: number; xp: number } {
  const safeScore = Math.max(0, Number.isFinite(score) ? score : 0);
  const safeCross = Math.max(0, Number.isFinite(crossings) ? crossings : 0);
  const safeBugs = Math.max(0, Number.isFinite(bugs) ? bugs : 0);
  return {
    coins: Math.max(8, Math.round(safeScore / 11) + safeCross * 8 + safeBugs * 4),
    xp: Math.max(6, Math.round(safeScore / 18) + safeCross * 6),
  };
}
