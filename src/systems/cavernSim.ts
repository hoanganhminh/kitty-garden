import {
  CAVERN_PROP_FRAME,
  ORE_DEFS,
  ORE_MAP,
  PICKAXE_DEFS,
  PICKAXE_MAP,
  RELIC_CATALOG,
  RELIC_MAP,
  computeRelicPerks,
  type OreId,
  type PickaxeId,
  type RelicId,
} from '../data/relics.ts';

export interface CavernSaveState {
  equippedPickaxe: PickaxeId;
  ownedPickaxes: PickaxeId[];
  ores: Record<OreId, number>;
  foundRelics: RelicId[];
  deepestFloor: number;
  totalMined: number;
  geodesCracked: number;
  visits: number;
}

export type CavernNodeKind = 'vein' | 'geode' | 'spring' | 'mole' | 'frog';
export type SwingGrade = 'good' | 'great' | 'perfect';

export interface CavernNode {
  id: number;
  kind: CavernNodeKind;
  x: number;
  frame: number;
  oreId?: OreId;
  hp: number;
  maxHp: number;
  depleted: boolean;
  interacted: boolean;
}

export interface CavernExpeditionState {
  depth: number;
  stamina: number;
  maxStamina: number;
  nodes: CavernNode[];
  sessionOres: Record<OreId, number>;
  sessionRelics: RelicId[];
  sessionCoins: number;
  seed: number;
}

export interface SwingOutcome {
  hit: boolean;
  broken: boolean;
  damage: number;
  staminaCost: number;
  oreGained?: { id: OreId; qty: number };
  bonusOres?: Array<{ id: OreId; qty: number }>;
  relicFound?: RelicId;
  coinsFound: number;
  outOfStamina: boolean;
}

export const BASE_CAVERN_STAMINA = 48;
export const SPRING_HEAL_AMOUNT = 15;
export const SWING_STAMINA_COST = 4;

const ORE_IDS = new Set<string>(ORE_DEFS.map((o) => o.id));
const PICK_IDS = new Set<string>(PICKAXE_DEFS.map((p) => p.id));
const RELIC_IDS = new Set<string>(RELIC_CATALOG.map((r) => r.id));

function emptyOres(): Record<OreId, number> {
  return { quartz: 0, jade: 0, amethyst: 0, stargold: 0 };
}

/**
 * Deterministic mulberry32 PRNG for reproducible cavern rooms and unit tests.
 */
export function makeCavernRng(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDefaultCavernState(): CavernSaveState {
  return {
    equippedPickaxe: 'copper',
    ownedPickaxes: ['copper'],
    ores: emptyOres(),
    foundRelics: [],
    deepestFloor: 1,
    totalMined: 0,
    geodesCracked: 0,
    visits: 0,
  };
}

export function sanitizeCavernState(raw: unknown): CavernSaveState {
  const def = createDefaultCavernState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;

  const ownedPickaxes = Array.isArray(r.ownedPickaxes)
    ? Array.from(
        new Set<PickaxeId>([
          'copper',
          ...r.ownedPickaxes.filter((v): v is PickaxeId => typeof v === 'string' && PICK_IDS.has(v)),
        ]),
      )
    : def.ownedPickaxes;

  const equippedPickaxe: PickaxeId =
    typeof r.equippedPickaxe === 'string' && ownedPickaxes.includes(r.equippedPickaxe as PickaxeId)
      ? (r.equippedPickaxe as PickaxeId)
      : 'copper';

  const ores = emptyOres();
  if (r.ores && typeof r.ores === 'object' && !Array.isArray(r.ores)) {
    const rawOres = r.ores as Record<string, unknown>;
    for (const o of ORE_DEFS) {
      const n = rawOres[o.id];
      if (typeof n === 'number' && Number.isFinite(n) && n > 0) {
        ores[o.id] = Math.floor(n);
      }
    }
  }

  const foundRelics = Array.isArray(r.foundRelics)
    ? Array.from(
        new Set<RelicId>(
          r.foundRelics.filter((v): v is RelicId => typeof v === 'string' && RELIC_IDS.has(v)),
        ),
      )
    : [];

  const nonNeg = (v: unknown, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fb;

  return {
    equippedPickaxe,
    ownedPickaxes,
    ores,
    foundRelics,
    deepestFloor: Math.max(1, nonNeg(r.deepestFloor, 1)),
    totalMined: nonNeg(r.totalMined, 0),
    geodesCracked: nonNeg(r.geodesCracked, 0),
    visits: nonNeg(r.visits, 0),
  };
}

export function getMaxCavernStamina(cavern: CavernSaveState): number {
  const pick = PICKAXE_MAP[cavern.equippedPickaxe] ?? PICKAXE_MAP.copper;
  const perks = computeRelicPerks(cavern.foundRelics);
  return BASE_CAVERN_STAMINA + pick.staminaBonus + perks.staminaFlat;
}

export function totalOreCount(ores: Readonly<Record<OreId, number>>): number {
  return (ores.quartz || 0) + (ores.jade || 0) + (ores.amethyst || 0) + (ores.stargold || 0);
}

export function previewOreSellValue(cavern: CavernSaveState): number {
  const perks = computeRelicPerks(cavern.foundRelics);
  const mult = 1 + perks.mineYieldPct / 100;
  let sum = 0;
  for (const o of ORE_DEFS) {
    sum += (cavern.ores[o.id] || 0) * o.valueCoins;
  }
  return Math.round(sum * mult);
}

export function sellAllCavernOres(cavern: CavernSaveState): { coinsEarned: number; totalSold: number } {
  const totalSold = totalOreCount(cavern.ores);
  if (totalSold <= 0) return { coinsEarned: 0, totalSold: 0 };
  const coinsEarned = previewOreSellValue(cavern);
  cavern.ores = emptyOres();
  return { coinsEarned, totalSold };
}

export function buyOrEquipPickaxe(
  cavern: CavernSaveState,
  coins: number,
  id: PickaxeId,
): { ok: boolean; purchased: boolean; nextCoins: number } {
  const def = PICKAXE_MAP[id];
  if (!def) return { ok: false, purchased: false, nextCoins: coins };
  if (cavern.ownedPickaxes.includes(id)) {
    cavern.equippedPickaxe = id;
    return { ok: true, purchased: false, nextCoins: coins };
  }
  if (coins < def.cost) return { ok: false, purchased: false, nextCoins: coins };
  cavern.ownedPickaxes.push(id);
  cavern.equippedPickaxe = id;
  return { ok: true, purchased: true, nextCoins: coins - def.cost };
}

/**
 * Evaluates a shrinking/oscillating timing ring value `pos` in `[0, 1]` centered at `0.5`.
 */
export function evaluateSwingTiming(pos: number, pickaxeId: PickaxeId): SwingGrade {
  const pick = PICKAXE_MAP[pickaxeId] ?? PICKAXE_MAP.copper;
  const dist = Math.abs(Math.max(0, Math.min(1, pos)) - 0.5);
  const perfectHalf = 0.085 + pick.sweetBonus;
  const greatHalf = 0.21 + pick.sweetBonus * 1.1;
  if (dist <= perfectHalf) return 'perfect';
  if (dist <= greatHalf) return 'great';
  return 'good';
}

function pickOreForDepth(depth: number, rng: () => number): OreId {
  const weights: Array<{ id: OreId; w: number }> = [
    { id: 'quartz', w: Math.max(12, 54 - depth * 6) },
    { id: 'jade', w: 28 + Math.min(18, depth * 3) },
    { id: 'amethyst', w: depth >= 2 ? 16 + Math.min(28, (depth - 1) * 6) : 0 },
    { id: 'stargold', w: depth >= 4 ? 8 + Math.min(26, (depth - 3) * 5) : 0 },
  ];
  const total = weights.reduce((acc, it) => acc + it.w, 0);
  let roll = rng() * total;
  for (const it of weights) {
    roll -= it.w;
    if (roll <= 0) return it.id;
  }
  return 'quartz';
}

/**
 * Generates 5 neatly spaced interactive floor nodes for a given cavern floor depth.
 */
export function generateCavernRoom(depth: number, seed: number): CavernNode[] {
  const safeDepth = Math.max(1, Math.floor(depth));
  const rng = makeCavernRng(seed + safeDepth * 7919);
  const slots = [132, 198, 266, 334, 400];
  const nodes: CavernNode[] = [];
  let nextId = safeDepth * 100 + 1;

  const hasSpring = safeDepth % 2 === 0 || rng() < 0.28;
  const hasGeode = safeDepth >= 2 ? rng() < 0.62 : rng() < 0.45;
  const cameoKind: 'mole' | 'frog' = safeDepth % 2 === 1 ? 'mole' : 'frog';
  const hasCameo = safeDepth === 1 || rng() < 0.65;

  const kinds: CavernNodeKind[] = ['vein', 'vein', 'vein', 'vein', 'vein'];
  if (hasGeode) kinds[2] = 'geode';
  if (hasSpring) kinds[3] = 'spring';
  if (hasCameo) kinds[hasSpring ? 4 : 3] = cameoKind;

  for (let i = 0; i < slots.length; i++) {
    const jitter = Math.round((rng() - 0.5) * 14);
    const x = Math.max(112, Math.min(416, slots[i] + jitter));
    const kind = kinds[i];
    if (kind === 'vein') {
      const oreId = pickOreForDepth(safeDepth, rng);
      const def = ORE_MAP[oreId];
      const hp = Math.max(1, Math.round(def.baseHp + Math.floor((safeDepth - 1) * 0.35)));
      nodes.push({
        id: nextId++,
        kind: 'vein',
        x,
        frame: def.frame,
        oreId,
        hp,
        maxHp: hp,
        depleted: false,
        interacted: false,
      });
    } else if (kind === 'geode') {
      const hp = 3 + Math.floor(safeDepth / 3);
      nodes.push({
        id: nextId++,
        kind: 'geode',
        x,
        frame: CAVERN_PROP_FRAME.geode,
        hp,
        maxHp: hp,
        depleted: false,
        interacted: false,
      });
    } else if (kind === 'spring') {
      nodes.push({
        id: nextId++,
        kind: 'spring',
        x,
        frame: CAVERN_PROP_FRAME.spring,
        hp: 1,
        maxHp: 1,
        depleted: false,
        interacted: false,
      });
    } else {
      nodes.push({
        id: nextId++,
        kind,
        x,
        frame: kind === 'mole' ? CAVERN_PROP_FRAME.mole : CAVERN_PROP_FRAME.frog,
        hp: 1,
        maxHp: 1,
        depleted: false,
        interacted: false,
      });
    }
  }
  return nodes;
}

export function createExpeditionState(cavern: CavernSaveState, seed = 2026): CavernExpeditionState {
  const maxStamina = getMaxCavernStamina(cavern);
  return {
    depth: 1,
    stamina: maxStamina,
    maxStamina,
    nodes: generateCavernRoom(1, seed),
    sessionOres: emptyOres(),
    sessionRelics: [],
    sessionCoins: 0,
    seed,
  };
}

function rollUndiscoveredRelic(
  depth: number,
  foundRelics: readonly RelicId[],
  chance: number,
  rng: () => number,
): RelicId | undefined {
  if (rng() > chance) return undefined;
  const pool = RELIC_CATALOG.filter(
    (r) => r.minDepth <= depth && !foundRelics.includes(r.id),
  );
  if (pool.length === 0) return undefined;
  const idx = Math.floor(rng() * pool.length);
  return pool[idx]?.id;
}

export function applyNodeSwing(
  exp: CavernExpeditionState,
  cavern: CavernSaveState,
  nodeId: number,
  grade: SwingGrade,
  rng: () => number = Math.random,
): SwingOutcome {
  const node = exp.nodes.find((n) => n.id === nodeId);
  if (!node || node.depleted || (node.kind !== 'vein' && node.kind !== 'geode')) {
    return { hit: false, broken: false, damage: 0, staminaCost: 0, coinsFound: 0, outOfStamina: false };
  }
  const staminaCost = grade === 'perfect' ? Math.max(2, SWING_STAMINA_COST - 2) : SWING_STAMINA_COST;
  if (exp.stamina <= 0) {
    return { hit: false, broken: false, damage: 0, staminaCost: 0, coinsFound: 0, outOfStamina: true };
  }
  exp.stamina = Math.max(0, exp.stamina - staminaCost);

  const pick = PICKAXE_MAP[cavern.equippedPickaxe] ?? PICKAXE_MAP.copper;
  const mult = grade === 'perfect' ? 2.1 : grade === 'great' ? 1.45 : 1.0;
  const damage = Math.max(1, Math.round(pick.power * mult * 10) / 10);
  node.hp = Math.max(0, Math.round((node.hp - damage) * 10) / 10);

  if (node.hp > 0) {
    return {
      hit: true,
      broken: false,
      damage,
      staminaCost,
      coinsFound: 0,
      outOfStamina: exp.stamina <= 0,
    };
  }

  node.depleted = true;
  cavern.totalMined += 1;

  if (node.kind === 'geode') {
    cavern.geodesCracked += 1;
    const o1 = pickOreForDepth(exp.depth + 1, rng);
    const o2 = pickOreForDepth(exp.depth + 2, rng);
    const qty1 = grade === 'perfect' ? 3 : 2;
    const qty2 = grade === 'perfect' ? 2 : 1;
    cavern.ores[o1] = (cavern.ores[o1] || 0) + qty1;
    cavern.ores[o2] = (cavern.ores[o2] || 0) + qty2;
    exp.sessionOres[o1] = (exp.sessionOres[o1] || 0) + qty1;
    exp.sessionOres[o2] = (exp.sessionOres[o2] || 0) + qty2;

    const relicChance = Math.min(0.85, 0.36 + pick.relicBonus + (grade === 'perfect' ? 0.16 : 0));
    const relicFound = rollUndiscoveredRelic(exp.depth + 1, cavern.foundRelics, relicChance, rng);
    if (relicFound && RELIC_MAP[relicFound]) {
      cavern.foundRelics.push(relicFound);
      exp.sessionRelics.push(relicFound);
    }
    const coinsFound = 12 + exp.depth * 4 + (grade === 'perfect' ? 8 : 0);
    exp.sessionCoins += coinsFound;
    return {
      hit: true,
      broken: true,
      damage,
      staminaCost,
      oreGained: { id: o1, qty: qty1 },
      bonusOres: [{ id: o2, qty: qty2 }],
      relicFound,
      coinsFound,
      outOfStamina: exp.stamina <= 0,
    };
  }

  // Standard ore vein
  const oid: OreId = node.oreId && ORE_IDS.has(node.oreId) ? node.oreId : 'quartz';
  const qty = 1 + (grade === 'perfect' ? 2 : grade === 'great' && rng() < 0.55 ? 1 : 0);
  cavern.ores[oid] = (cavern.ores[oid] || 0) + qty;
  exp.sessionOres[oid] = (exp.sessionOres[oid] || 0) + qty;

  const relicChance = Math.min(0.45, 0.08 + pick.relicBonus + (grade === 'perfect' ? 0.06 : 0));
  const relicFound = rollUndiscoveredRelic(exp.depth, cavern.foundRelics, relicChance, rng);
  if (relicFound && RELIC_MAP[relicFound]) {
    cavern.foundRelics.push(relicFound);
    exp.sessionRelics.push(relicFound);
  }
  const coinsFound = grade === 'perfect' ? 5 + exp.depth : 0;
  exp.sessionCoins += coinsFound;
  return {
    hit: true,
    broken: true,
    damage,
    staminaCost,
    oreGained: { id: oid, qty },
    relicFound,
    coinsFound,
    outOfStamina: exp.stamina <= 0,
  };
}

export function useCrystalSpring(exp: CavernExpeditionState, nodeId: number): number {
  const node = exp.nodes.find((n) => n.id === nodeId && n.kind === 'spring');
  if (!node || node.interacted) return 0;
  node.interacted = true;
  const before = exp.stamina;
  exp.stamina = Math.min(exp.maxStamina, exp.stamina + SPRING_HEAL_AMOUNT);
  return exp.stamina - before;
}

export function interactCavernCameo(
  exp: CavernExpeditionState,
  cavern: CavernSaveState,
  nodeId: number,
): { ok: boolean; kind?: 'mole' | 'frog'; coins: number; stamina: number; oreId?: OreId } {
  const node = exp.nodes.find((n) => n.id === nodeId && (n.kind === 'mole' || n.kind === 'frog'));
  if (!node || node.interacted) return { ok: false, coins: 0, stamina: 0 };
  node.interacted = true;
  if (node.kind === 'mole') {
    const oreId: OreId = exp.depth >= 4 ? 'stargold' : exp.depth >= 2 ? 'amethyst' : 'jade';
    cavern.ores[oreId] = (cavern.ores[oreId] || 0) + 1;
    exp.sessionOres[oreId] = (exp.sessionOres[oreId] || 0) + 1;
    const coins = 8 + exp.depth * 2;
    exp.sessionCoins += coins;
    return { ok: true, kind: 'mole', coins, stamina: 0, oreId };
  }
  const before = exp.stamina;
  exp.stamina = Math.min(exp.maxStamina, exp.stamina + 6);
  const coins = 6;
  exp.sessionCoins += coins;
  return { ok: true, kind: 'frog', coins, stamina: exp.stamina - before };
}

export function descendCavernFloor(
  exp: CavernExpeditionState,
  cavern: CavernSaveState,
): CavernNode[] {
  exp.depth += 1;
  if (exp.depth > cavern.deepestFloor) {
    cavern.deepestFloor = exp.depth;
  }
  exp.nodes = generateCavernRoom(exp.depth, exp.seed);
  return exp.nodes;
}

export const MOLE_TIPS: readonly { en: string; vi: string }[] = [
  { en: 'Tap inside the gold ring for 2x spark!', vi: 'Chạm đúng vòng vàng để bổ 2x!' },
  { en: 'Cracked geodes hide ancient cat relics!', vi: 'Đá geode nứt giấu nhiều cổ vật mèo!' },
  { en: 'Soak paws at glowing springs for +15 stamina.', vi: 'Suối pha lê hồi ngay +15 thể lực đó!' },
  { en: 'Deeper floors gleam with rare Star-Gold!', vi: 'Tầng sâu lấp lánh Vàng Ánh Sao hiếm lắm!' },
];
