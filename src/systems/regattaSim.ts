export type BoatSkinId = 'newsprint' | 'sakura' | 'golden' | 'sardine';
export type RegattaRank = 'S' | 'A' | 'B' | 'C';
export type RegattaEntityKind = 'swirl' | 'rock' | 'lily' | 'boost' | 'petal';

export interface BoatSkinDef {
  id: BoatSkinId;
  frame: number; // 0..3 in regatta_sheet.png (32x32, 6x2)
  name: string;
  nameVi: string;
  cost: number;
  speedBonus: number; // slight cozy multiplier (1.0 .. 1.09)
  turnBonus: number;
}

export interface RegattaSaveState {
  selectedBoat: BoatSkinId;
  ownedBoats: BoatSkinId[];
  pondBoat: BoatSkinId | 'none'; // floated live on GardenScene Koi Pond!
  bestTimeSec: number; // 0 = never finished
  bestScore: number;
  racesCompleted: number;
}

export interface RegattaEntity {
  id: number;
  kind: RegattaEntityKind;
  x: number; // world brook distance in px (0..COURSE_LENGTH)
  y: number; // vertical lane coord inside [BROOK_MIN_Y..BROOK_MAX_Y]
  radius: number;
  frame: number;
  collected: boolean;
  hitCooldown: number;
}

export interface RegattaRival {
  id: 'duck' | 'frog';
  name: string;
  nameVi: string;
  frame: number;
  x: number;
  y: number;
  baseSpeed: number;
  wavePhase: number;
  waveAmp: number;
}

export interface RegattaRunState {
  boatId: BoatSkinId;
  x: number;
  y: number;
  vy: number;
  speed: number;
  baseSpeed: number;
  boostTimer: number;
  spinTimer: number;
  elapsedSec: number;
  petalsCollected: number;
  totalPetals: number;
  boostsHit: number;
  hazardsHit: number;
  score: number;
  finished: boolean;
  place: number; // 1 | 2 | 3
  rank: RegattaRank;
  rewardCoins: number;
  entities: RegattaEntity[];
  rivals: RegattaRival[];
}

export const REGATTA_PROP_FRAME = {
  swirl: 4,
  petal: 5,
  rivalDuck: 6,
  rivalFrog: 7,
  rock: 8,
  lily: 9,
  boost: 10,
  buoy: 11,
} as const;

export const BROOK_MIN_Y = 76;
export const BROOK_MAX_Y = 204;
export const COURSE_LENGTH = 2600;
export const BASE_BOAT_SPEED = 112;

export const BOAT_SKINS: readonly BoatSkinDef[] = [
  { id: 'newsprint', frame: 0, name: 'Newsprint Fold', nameVi: 'Thuyền Giấy Báo', cost: 0, speedBonus: 1.0, turnBonus: 1.0 },
  { id: 'sakura', frame: 1, name: 'Sakura Washi', nameVi: 'Giấy Anh Đào', cost: 90, speedBonus: 1.04, turnBonus: 1.06 },
  { id: 'sardine', frame: 3, name: 'Sardine Wrap', nameVi: 'Giấy Gói Cá Mòi', cost: 140, speedBonus: 1.06, turnBonus: 1.08 },
  { id: 'golden', frame: 2, name: 'Golden Foil', nameVi: 'Thuyền Giấy Vàng', cost: 180, speedBonus: 1.09, turnBonus: 1.12 },
];

export const BOAT_SKIN_MAP: Record<BoatSkinId, BoatSkinDef> = Object.fromEntries(
  BOAT_SKINS.map((b) => [b.id, b]),
) as Record<BoatSkinId, BoatSkinDef>;

const BOAT_IDS = new Set<string>(BOAT_SKINS.map((b) => b.id));

function makeRng(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDefaultRegattaState(): RegattaSaveState {
  return {
    selectedBoat: 'newsprint',
    ownedBoats: ['newsprint'],
    pondBoat: 'newsprint',
    bestTimeSec: 0,
    bestScore: 0,
    racesCompleted: 0,
  };
}

export function sanitizeRegattaState(raw: unknown): RegattaSaveState {
  const def = createDefaultRegattaState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;
  const ownedBoats = Array.isArray(r.ownedBoats)
    ? Array.from(
        new Set<BoatSkinId>([
          'newsprint',
          ...r.ownedBoats.filter((v): v is BoatSkinId => typeof v === 'string' && BOAT_IDS.has(v)),
        ]),
      )
    : def.ownedBoats;
  const selectedBoat: BoatSkinId =
    typeof r.selectedBoat === 'string' && ownedBoats.includes(r.selectedBoat as BoatSkinId)
      ? (r.selectedBoat as BoatSkinId)
      : 'newsprint';
  const pondBoat: BoatSkinId | 'none' =
    r.pondBoat === 'none'
      ? 'none'
      : typeof r.pondBoat === 'string' && ownedBoats.includes(r.pondBoat as BoatSkinId)
        ? (r.pondBoat as BoatSkinId)
        : selectedBoat;
  const bestTimeSec =
    typeof r.bestTimeSec === 'number' && Number.isFinite(r.bestTimeSec) && r.bestTimeSec > 0
      ? Math.round(r.bestTimeSec * 100) / 100
      : 0;
  const bestScore =
    typeof r.bestScore === 'number' && Number.isFinite(r.bestScore) && r.bestScore >= 0
      ? Math.floor(r.bestScore)
      : 0;
  const racesCompleted =
    typeof r.racesCompleted === 'number' && Number.isFinite(r.racesCompleted) && r.racesCompleted >= 0
      ? Math.floor(r.racesCompleted)
      : 0;
  return { selectedBoat, ownedBoats, pondBoat, bestTimeSec, bestScore, racesCompleted };
}

export function buyOrSelectBoat(
  state: RegattaSaveState,
  coins: number,
  id: BoatSkinId,
): { ok: boolean; purchased: boolean; nextCoins: number } {
  const def = BOAT_SKIN_MAP[id];
  if (!def) return { ok: false, purchased: false, nextCoins: coins };
  if (state.ownedBoats.includes(id)) {
    state.selectedBoat = id;
    state.pondBoat = id;
    return { ok: true, purchased: false, nextCoins: coins };
  }
  if (coins < def.cost) return { ok: false, purchased: false, nextCoins: coins };
  state.ownedBoats.push(id);
  state.selectedBoat = id;
  state.pondBoat = id;
  return { ok: true, purchased: true, nextCoins: coins - def.cost };
}

export function generateRegattaCourse(seed = 202622): RegattaEntity[] {
  const rng = makeRng(seed);
  const entities: RegattaEntity[] = [];
  let id = 1;
  const laneYs = [92, 118, 140, 164, 188];

  for (let x = 220; x < COURSE_LENGTH - 120; x += 92) {
    const lane = Math.floor(rng() * laneYs.length);
    const y = laneYs[lane] + Math.round((rng() - 0.5) * 10);
    const roll = rng();
    if (roll < 0.27) {
      entities.push({ id: id++, kind: 'boost', x, y, radius: 15, frame: REGATTA_PROP_FRAME.boost, collected: false, hitCooldown: 0 });
      // Rewarding star petal right behind a boost chevron!
      entities.push({ id: id++, kind: 'petal', x: x + 44, y, radius: 13, frame: REGATTA_PROP_FRAME.petal, collected: false, hitCooldown: 0 });
    } else if (roll < 0.53) {
      entities.push({ id: id++, kind: 'swirl', x, y, radius: 13, frame: REGATTA_PROP_FRAME.swirl, collected: false, hitCooldown: 0 });
      const safeLane = (lane + 2) % laneYs.length;
      entities.push({ id: id++, kind: 'petal', x: x + 12, y: laneYs[safeLane], radius: 13, frame: REGATTA_PROP_FRAME.petal, collected: false, hitCooldown: 0 });
    } else if (roll < 0.74) {
      entities.push({ id: id++, kind: 'rock', x, y, radius: 12, frame: REGATTA_PROP_FRAME.rock, collected: false, hitCooldown: 0 });
    } else {
      entities.push({ id: id++, kind: 'lily', x, y, radius: 12, frame: REGATTA_PROP_FRAME.lily, collected: false, hitCooldown: 0 });
      if (rng() < 0.65) {
        const safeLane = (lane + 3) % laneYs.length;
        entities.push({ id: id++, kind: 'petal', x: x + 28, y: laneYs[safeLane], radius: 13, frame: REGATTA_PROP_FRAME.petal, collected: false, hitCooldown: 0 });
      }
    }
  }
  return entities;
}

export function createRegattaRun(boatId: BoatSkinId, seed = 202622): RegattaRunState {
  const skin = BOAT_SKIN_MAP[boatId] ?? BOAT_SKIN_MAP.newsprint;
  const entities = generateRegattaCourse(seed);
  const totalPetals = entities.filter((e) => e.kind === 'petal').length;
  return {
    boatId: skin.id,
    x: 0,
    y: 140,
    vy: 0,
    speed: BASE_BOAT_SPEED * skin.speedBonus,
    baseSpeed: BASE_BOAT_SPEED * skin.speedBonus,
    boostTimer: 0,
    spinTimer: 0,
    elapsedSec: 0,
    petalsCollected: 0,
    totalPetals,
    boostsHit: 0,
    hazardsHit: 0,
    score: 0,
    finished: false,
    place: 1,
    rank: 'B',
    rewardCoins: 0,
    entities,
    rivals: [
      { id: 'duck', name: 'Quackers', nameVi: 'Vịt Còi', frame: REGATTA_PROP_FRAME.rivalDuck, x: 18, y: 102, baseSpeed: 109, wavePhase: 0.4, waveAmp: 16 },
      { id: 'frog', name: 'Ribbit', nameVi: 'Ếch Xanh', frame: REGATTA_PROP_FRAME.rivalFrog, x: 10, y: 178, baseSpeed: 117, wavePhase: 2.1, waveAmp: 18 },
    ],
  };
}

export function computeRegattaRank(score: number, place: number): RegattaRank {
  if (score >= 420 && place === 1) return 'S';
  if (score >= 300 || place === 1) return 'A';
  if (score >= 180 || place === 2) return 'B';
  return 'C';
}

export interface RegattaStepEvents {
  petalPicked: boolean;
  boosted: boolean;
  swirled: boolean;
  bumped: boolean;
  justFinished: boolean;
}

/**
 * Pure fixed-timestep Regatta simulation step.
 * `steerY` in `[-1, +1]` (up/down); `targetY` optionally overrides with direct pointer/touch glide.
 */
export function stepRegattaRun(
  run: RegattaRunState,
  dtSec: number,
  steerY: number,
  targetY: number | null = null,
): RegattaStepEvents {
  const ev: RegattaStepEvents = {
    petalPicked: false,
    boosted: false,
    swirled: false,
    bumped: false,
    justFinished: false,
  };
  if (run.finished) return ev;

  const dt = Math.max(0, Math.min(0.05, dtSec));
  const skin = BOAT_SKIN_MAP[run.boatId] ?? BOAT_SKIN_MAP.newsprint;
  run.elapsedSec = Math.round((run.elapsedSec + dt) * 1000) / 1000;

  if (run.boostTimer > 0) run.boostTimer = Math.max(0, run.boostTimer - dt);
  if (run.spinTimer > 0) run.spinTimer = Math.max(0, run.spinTimer - dt);

  // Target forward speed from boost & swirl states
  const targetSpeed =
    run.spinTimer > 0
      ? run.baseSpeed * 0.52
      : run.boostTimer > 0
        ? run.baseSpeed * 1.56
        : run.baseSpeed;
  run.speed += (targetSpeed - run.speed) * Math.min(1, dt * 6.5);
  run.x += run.speed * dt;

  // Responsive steering (keyboard/stick OR touch drag targetY)
  const maxTurn = 138 * skin.turnBonus * (run.spinTimer > 0 ? 0.55 : 1);
  if (targetY !== null && Number.isFinite(targetY)) {
    const clampedTarget = Math.max(BROOK_MIN_Y, Math.min(BROOK_MAX_Y, targetY));
    const diff = clampedTarget - run.y;
    run.vy = Math.max(-maxTurn, Math.min(maxTurn, diff * 6.5));
  } else {
    const sy = Math.max(-1, Math.min(1, steerY));
    const desiredVy = sy * maxTurn;
    run.vy += (desiredVy - run.vy) * Math.min(1, dt * 11);
  }
  run.y = Math.max(BROOK_MIN_Y, Math.min(BROOK_MAX_Y, run.y + run.vy * dt));

  // Update friendly duckling & frog rivals
  for (const rv of run.rivals) {
    const wobble = Math.sin(run.elapsedSec * 1.7 + rv.wavePhase);
    rv.x += (rv.baseSpeed + wobble * 7.5) * dt;
    const homeY = rv.id === 'duck' ? 104 : 176;
    rv.y = Math.max(BROOK_MIN_Y, Math.min(BROOK_MAX_Y, homeY + Math.sin(run.elapsedSec * 1.3 + rv.wavePhase) * rv.waveAmp));
  }

  // Collisions
  const boatR = 11;
  for (const e of run.entities) {
    if (e.hitCooldown > 0) e.hitCooldown = Math.max(0, e.hitCooldown - dt);
    if (e.collected || e.hitCooldown > 0) continue;
    const dx = e.x - run.x;
    if (Math.abs(dx) > 36) continue;
    const dy = e.y - run.y;
    const rr = boatR + e.radius;
    if (dx * dx + dy * dy > rr * rr) continue;

    if (e.kind === 'petal') {
      e.collected = true;
      run.petalsCollected += 1;
      run.score += 30;
      ev.petalPicked = true;
    } else if (e.kind === 'boost') {
      e.hitCooldown = 0.8;
      run.boostTimer = Math.max(run.boostTimer, 1.35);
      run.boostsHit += 1;
      run.score += 20;
      ev.boosted = true;
    } else if (e.kind === 'swirl') {
      e.hitCooldown = 0.9;
      run.spinTimer = 0.85;
      run.hazardsHit += 1;
      ev.swirled = true;
    } else if (e.kind === 'rock' || e.kind === 'lily') {
      e.hitCooldown = 0.7;
      run.speed = Math.max(run.baseSpeed * 0.55, run.speed * 0.68);
      run.y = Math.max(BROOK_MIN_Y, Math.min(BROOK_MAX_Y, run.y + (dy >= 0 ? -12 : 12)));
      run.hazardsHit += 1;
      ev.bumped = true;
    }
  }

  // Live standing (1st / 2nd / 3rd)
  let ahead = 0;
  for (const rv of run.rivals) {
    if (rv.x > run.x) ahead += 1;
  }
  run.place = ahead + 1;

  if (run.x >= COURSE_LENGTH) {
    run.x = COURSE_LENGTH;
    run.finished = true;
    const timeBonus = Math.max(0, Math.round((32 - run.elapsedSec) * 14));
    const placeBonus = run.place === 1 ? 120 : run.place === 2 ? 65 : 25;
    const cleanBonus = run.hazardsHit === 0 ? 60 : 0;
    run.score += timeBonus + placeBonus + cleanBonus;
    run.rank = computeRegattaRank(run.score, run.place);
    run.rewardCoins =
      run.rank === 'S' ? 95 : run.rank === 'A' ? 68 : run.rank === 'B' ? 45 : 28;
    ev.justFinished = true;
  }
  return ev;
}

export function applyRegattaResult(
  save: RegattaSaveState,
  run: RegattaRunState,
): { isNewBestTime: boolean; isNewBestScore: boolean } {
  save.racesCompleted += 1;
  const roundedTime = Math.round(run.elapsedSec * 100) / 100;
  const isNewBestTime = save.bestTimeSec === 0 || (roundedTime > 0 && roundedTime < save.bestTimeSec);
  if (isNewBestTime && roundedTime > 0) save.bestTimeSec = roundedTime;
  const isNewBestScore = run.score > save.bestScore;
  if (isNewBestScore) save.bestScore = run.score;
  return { isNewBestTime, isNewBestScore };
}
