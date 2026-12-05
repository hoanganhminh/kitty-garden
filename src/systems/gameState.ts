import { CAT_BREEDS, CAT_BREED_MAP, type CatBreedId } from '../data/cats.ts';
import { HATS, HAT_MAP, TRAILS, WEAPONS, WEAPON_MAP } from '../data/cosmetics.ts';
import { BAIT_MAP, FISH_MAP, ROD_MAP, type BaitId, type FishingSpotId, type RodId } from '../data/fish.ts';
import type { Lang } from '../data/i18n.ts';
import type { DailyQuestBoard } from './dailyQuests.ts';
import type { SizeCrown } from './fishingSim.ts';
import type { ActiveBentoBuff } from './grillSim.ts';
import type { TouchMode } from './touchInput.ts';

export type SkyMood = 'auto' | 'day' | 'sunset' | 'night';
export type WeatherSetting = 'clear' | 'breeze' | 'petals' | 'drizzle';

export interface CatInstanceState {
  breedId: CatBreedId;
  level: number;
  xp: number;
  bond: number; // 0..100+
  mood: number; // 0..100
  hatId: string;
  weaponId: string;
  trailId: string;
}

export interface FishDexEntry {
  caughtCount: number;
  bestWeight: number;
  hasShiny?: boolean;
  bestCrown?: SizeCrown;
}

export interface SettingsState {
  masterVolume: number; // 0..1
  bgmVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
  screenShake: boolean;
  skyMood: SkyMood;
  weather: WeatherSetting;
  shadersEnabled: boolean;
  lang: Lang;
  autoBattle: boolean;
  touchControls: TouchMode;
}

export const DECOR_MIN_X = 24;
export const DECOR_MAX_X = 936;
export const DECOR_MIN_Y = 36;
export const DECOR_MAX_Y = 504;

export interface PlacedDecor {
  id: string;
  x: number;
  y: number;
  flipX?: boolean;
}

export interface StatsState {
  totalPets: number;
  totalFishCaught: number;
  totalFishFed: number;
  totalBattlesWon: number;
  totalEnemiesDefeated: number;
  totalGrassRustles: number;
  totalGrassSecrets: number;
  bestFireflyScore: number;
  bestLilyHopScore: number;
  lilyHopGames: number;
  lilyHopCrossings: number;
  totalShinyCaught: number;
  totalTreasuresOpened: number;
  bestEndlessWave: number;
  perfectBentosCooked: number;
  bossBaronDefeated: boolean;
  defeatedBosses: string[];
}

export interface GameStateData {
  version: number;
  coins: number;
  storySeen: boolean;
  selectedCatId: CatBreedId;
  activeFishingSpot: FishingSpotId;
  unlockedSpots: FishingSpotId[];
  equippedRod: RodId;
  ownedRods: RodId[];
  activeBait: BaitId;
  baitBag: Record<string, number>;
  cats: Record<string, CatInstanceState>;
  ownedCats: CatBreedId[];
  ownedHats: string[];
  ownedWeapons: string[];
  ownedTrails: string[];
  ownedDecor: string[];
  placedDecor: PlacedDecor[];
  fishBag: Record<string, number>; // fishId -> count
  fishDex: Record<string, FishDexEntry>;
  activeBento: ActiveBentoBuff | null;
  dailyQuests: DailyQuestBoard | null;
  clearedStages: string[];
  unlockedAchievements: string[];
  settings: SettingsState;
  stats: StatsState;
}

export function xpNeededForLevel(level: number): number {
  return Math.round(30 + (level - 1) * 28 + Math.pow(level - 1, 1.45) * 14);
}

export function createInitialGameState(): GameStateData {
  const starter = CAT_BREED_MAP.mochi;
  return {
    version: 1,
    coins: 65,
    storySeen: false,
    selectedCatId: 'mochi',
    activeFishingSpot: 'harbor',
    unlockedSpots: ['harbor', 'pond'],
    equippedRod: 'bamboo',
    ownedRods: ['bamboo'],
    activeBait: 'none',
    baitBag: { worm: 3 },
    ownedCats: ['mochi'],
    cats: {
      mochi: {
        breedId: 'mochi',
        level: 1,
        xp: 0,
        bond: 10,
        mood: 90,
        hatId: starter.defaultHat,
        weaponId: starter.defaultWeapon,
        trailId: 'none',
      },
    },
    ownedHats: ['none', 'knight_helm'],
    ownedWeapons: ['none', 'knight_sword'],
    ownedTrails: ['none'],
    ownedDecor: ['lantern'],
    placedDecor: [{ id: 'lantern', x: 246, y: 118 }],
    fishBag: { sardine: 1 },
    fishDex: {},
    activeBento: null,
    dailyQuests: null,
    clearedStages: [],
    unlockedAchievements: [],
    settings: {
      masterVolume: 0.75,
      bgmVolume: 0.45,
      sfxVolume: 0.8,
      muted: false,
      screenShake: true,
      skyMood: 'sunset',
      weather: 'breeze',
      shadersEnabled: true,
      lang: 'en',
      autoBattle: false,
      touchControls: 'auto',
    },
    stats: {
      totalPets: 0,
      totalFishCaught: 0,
      totalFishFed: 0,
      totalBattlesWon: 0,
      totalEnemiesDefeated: 0,
      totalGrassRustles: 0,
      totalGrassSecrets: 0,
      bestFireflyScore: 0,
      bestLilyHopScore: 0,
      lilyHopGames: 0,
      lilyHopCrossings: 0,
      totalShinyCaught: 0,
      totalTreasuresOpened: 0,
      bestEndlessWave: 0,
      perfectBentosCooked: 0,
      bossBaronDefeated: false,
      defeatedBosses: [],
    },
  };
}

export interface ComputedCatStats {
  maxHp: number;
  atk: number;
  critChance: number;
  moveSpeed: number;
  attackRange: number;
  attackInterval: number;
  deployCost: number;
  cooldownSec: number;
}

export function getCatCombatStats(cat: CatInstanceState): ComputedCatStats {
  const breed = CAT_BREED_MAP[cat.breedId];
  const hat = HAT_MAP[cat.hatId] ?? HAT_MAP.none;
  const weapon = WEAPON_MAP[cat.weaponId] ?? WEAPON_MAP.none;
  const lvScale = 1 + (cat.level - 1) * 0.16;
  const bondBonus = 1 + Math.min(cat.bond, 200) * 0.0015;
  const moodBonus = cat.mood >= 80 ? 1.08 : 1.0;

  return {
    maxHp: Math.round((breed.baseHp * lvScale + hat.hpBonus) * bondBonus),
    atk: Math.round((breed.baseAtk * lvScale + hat.atkBonus + weapon.atkBonus) * bondBonus * moodBonus),
    critChance: Math.min(0.65, 0.08 + weapon.critBonus + (cat.mood >= 90 ? 0.05 : 0)),
    moveSpeed: breed.moveSpeed,
    attackRange: breed.attackRange,
    attackInterval: breed.attackInterval,
    deployCost: breed.deployCost,
    cooldownSec: breed.cooldownSec,
  };
}

export function petCat(state: GameStateData, breedId: CatBreedId): { bondGain: number; coinBonus: number } {
  const cat = state.cats[breedId];
  if (!cat) return { bondGain: 0, coinBonus: 0 };
  cat.mood = Math.min(100, cat.mood + 10);
  cat.bond += 2;
  state.stats.totalPets += 1;
  const coinBonus = state.stats.totalPets % 5 === 0 ? 5 : 1;
  state.coins += coinBonus;
  return { bondGain: 2, coinBonus };
}

const CROWN_RANK: Record<SizeCrown, number> = { S: 0, M: 1, L: 2, KING: 3 };

export function addCaughtFish(
  state: GameStateData,
  fishId: string,
  weight: number,
  isShiny = false,
  crown?: SizeCrown,
): { isNewSpecies: boolean; isNewRecord: boolean } {
  state.fishBag[fishId] = (state.fishBag[fishId] ?? 0) + 1;
  state.stats.totalFishCaught += 1;
  if (isShiny) state.stats.totalShinyCaught += 1;

  const prev = state.fishDex[fishId];
  const isNewSpecies = !prev;
  const isNewRecord = !prev || weight > prev.bestWeight;
  let bestCrown = prev?.bestCrown;
  if (crown && (!bestCrown || CROWN_RANK[crown] > CROWN_RANK[bestCrown])) {
    bestCrown = crown;
  }

  state.fishDex[fishId] = {
    caughtCount: (prev?.caughtCount ?? 0) + 1,
    bestWeight: prev ? Math.max(prev.bestWeight, weight) : weight,
    hasShiny: Boolean(prev?.hasShiny || isShiny),
    bestCrown,
  };
  return { isNewSpecies, isNewRecord };
}

export function feedFishToCat(
  state: GameStateData,
  breedId: CatBreedId,
  fishId: string,
): { ok: boolean; leveledUp: boolean; newLevel: number; xpGain: number } {
  const cat = state.cats[breedId];
  const def = FISH_MAP[fishId];
  const count = state.fishBag[fishId] ?? 0;
  if (!cat || !def || count <= 0) {
    return { ok: false, leveledUp: false, newLevel: cat?.level ?? 1, xpGain: 0 };
  }
  state.fishBag[fishId] = count - 1;
  if (state.fishBag[fishId] <= 0) delete state.fishBag[fishId];

  const xpGain = def.xpValue;
  cat.xp += xpGain;
  cat.mood = Math.min(100, cat.mood + 18);
  cat.bond += 4;
  state.stats.totalFishFed += 1;

  let leveledUp = false;
  while (cat.xp >= xpNeededForLevel(cat.level)) {
    cat.xp -= xpNeededForLevel(cat.level);
    cat.level += 1;
    leveledUp = true;
  }
  return { ok: true, leveledUp, newLevel: cat.level, xpGain };
}

export function sellAllFish(state: GameStateData): { count: number; coinsEarned: number } {
  let count = 0;
  let coinsEarned = 0;
  for (const [fishId, qty] of Object.entries(state.fishBag)) {
    const def = FISH_MAP[fishId];
    if (!def || qty <= 0) continue;
    count += qty;
    coinsEarned += def.sellValue * qty;
  }
  state.fishBag = {};
  state.coins += coinsEarned;
  return { count, coinsEarned };
}

export function totalBagFishCount(state: GameStateData): number {
  return Object.values(state.fishBag).reduce((sum, n) => sum + (n > 0 ? n : 0), 0);
}

export function recruitCat(state: GameStateData, breedId: CatBreedId): boolean {
  const def = CAT_BREEDS.find((b) => b.id === breedId);
  if (!def || state.ownedCats.includes(breedId)) return false;
  if (state.coins < def.cost) return false;
  state.coins -= def.cost;
  state.ownedCats.push(breedId);
  const hatId = state.ownedHats.includes(def.defaultHat) ? def.defaultHat : 'none';
  const weaponId = state.ownedWeapons.includes(def.defaultWeapon) ? def.defaultWeapon : 'none';
  state.cats[breedId] = {
    breedId,
    level: 1,
    xp: 0,
    bond: 10,
    mood: 90,
    hatId,
    weaponId,
    trailId: 'none',
  };
  return true;
}

export function buyOrEquipCosmetic(
  state: GameStateData,
  breedId: CatBreedId,
  slot: 'hat' | 'weapon' | 'trail',
  itemId: string,
): { ok: boolean; bought: boolean } {
  const cat = state.cats[breedId];
  if (!cat) return { ok: false, bought: false };

  if (slot === 'hat') {
    const def = HATS.find((h) => h.id === itemId);
    if (!def) return { ok: false, bought: false };
    let bought = false;
    if (!state.ownedHats.includes(itemId)) {
      if (state.coins < def.cost) return { ok: false, bought: false };
      state.coins -= def.cost;
      state.ownedHats.push(itemId);
      bought = true;
    }
    cat.hatId = itemId;
    return { ok: true, bought };
  }

  if (slot === 'weapon') {
    const def = WEAPONS.find((w) => w.id === itemId);
    if (!def) return { ok: false, bought: false };
    let bought = false;
    if (!state.ownedWeapons.includes(itemId)) {
      if (state.coins < def.cost) return { ok: false, bought: false };
      state.coins -= def.cost;
      state.ownedWeapons.push(itemId);
      bought = true;
    }
    cat.weaponId = itemId;
    return { ok: true, bought };
  }

  const def = TRAILS.find((tr) => tr.id === itemId);
  if (!def) return { ok: false, bought: false };
  let bought = false;
  if (!state.ownedTrails.includes(itemId)) {
    if (state.coins < def.cost) return { ok: false, bought: false };
    state.coins -= def.cost;
    state.ownedTrails.push(itemId);
    bought = true;
  }
  cat.trailId = itemId;
  return { ok: true, bought };
}

export function getFishingLuckBonus(state: GameStateData): number {
  let bonus = 0;
  if (state.ownedCats.includes('midnight')) bonus += 0.12;
  if (state.ownedCats.includes('golden')) bonus += 0.1;
  bonus += ROD_MAP[state.equippedRod]?.luckBonus ?? 0;
  if (state.activeBait !== 'none' && (state.baitBag[state.activeBait] ?? 0) > 0) {
    bonus += BAIT_MAP[state.activeBait]?.luckBonus ?? 0;
  }
  return bonus;
}

export function buyOrEquipRod(state: GameStateData, rodId: RodId): { ok: boolean; bought: boolean } {
  const def = ROD_MAP[rodId];
  if (!def) return { ok: false, bought: false };
  if (state.ownedRods.includes(rodId)) {
    state.equippedRod = rodId;
    return { ok: true, bought: false };
  }
  if (state.coins < def.cost) return { ok: false, bought: false };
  state.coins -= def.cost;
  state.ownedRods.push(rodId);
  state.equippedRod = rodId;
  return { ok: true, bought: true };
}

export function buyBaitPack(state: GameStateData, baitId: BaitId): boolean {
  const def = BAIT_MAP[baitId];
  if (!def || baitId === 'none' || def.packQty <= 0) return false;
  if (state.coins < def.packCost) return false;
  state.coins -= def.packCost;
  state.baitBag[baitId] = (state.baitBag[baitId] ?? 0) + def.packQty;
  state.activeBait = baitId;
  return true;
}

export function consumeActiveBait(state: GameStateData): BaitId {
  const b = state.activeBait;
  if (b === 'none') return 'none';
  const count = state.baitBag[b] ?? 0;
  if (count <= 0) {
    state.activeBait = 'none';
    return 'none';
  }
  state.baitBag[b] = count - 1;
  if (state.baitBag[b] <= 0) {
    delete state.baitBag[b];
    state.activeBait = 'none';
  }
  return b;
}

export function applyTreasureLoot(
  state: GameStateData,
  coins: number,
  bonusBaitId: BaitId,
  bonusBaitQty: number,
): void {
  state.coins += Math.max(0, Math.floor(coins));
  if (bonusBaitId !== 'none' && bonusBaitQty > 0) {
    state.baitBag[bonusBaitId] = (state.baitBag[bonusBaitId] ?? 0) + bonusBaitQty;
  }
  state.stats.totalTreasuresOpened += 1;
}

export function buyOrToggleDecor(
  state: GameStateData,
  decorId: string,
  cost: number,
  defaultX: number,
  defaultY: number,
): { ok: boolean; bought: boolean; placed: boolean } {
  let bought = false;
  if (!state.ownedDecor.includes(decorId)) {
    if (state.coins < cost) return { ok: false, bought: false, placed: false };
    state.coins -= cost;
    state.ownedDecor.push(decorId);
    bought = true;
    state.placedDecor.push({ id: decorId, x: defaultX, y: defaultY });
    return { ok: true, bought: true, placed: true };
  }
  const idx = state.placedDecor.findIndex((p) => p.id === decorId);
  if (idx >= 0) {
    state.placedDecor.splice(idx, 1);
    return { ok: true, bought, placed: false };
  }
  state.placedDecor.push({ id: decorId, x: defaultX, y: defaultY });
  return { ok: true, bought, placed: true };
}

export function movePlacedDecor(state: GameStateData, decorId: string, x: number, y: number): boolean {
  const item = state.placedDecor.find((p) => p.id === decorId);
  if (!item) return false;
  item.x = Math.round(x);
  item.y = Math.round(y);
  return true;
}

export function togglePlacedDecorFlip(state: GameStateData, decorId: string): boolean | null {
  const item = state.placedDecor.find((p) => p.id === decorId);
  if (!item) return null;
  item.flipX = !item.flipX;
  return item.flipX;
}

export function collectGrassSecret(state: GameStateData, coins: number, bond = 1): void {
  state.coins += Math.max(0, Math.floor(coins));
  state.stats.totalGrassSecrets += 1;
  const sel = state.cats[state.selectedCatId];
  if (sel) {
    sel.bond += bond;
    sel.mood = Math.min(100, sel.mood + 3);
  }
}

export function applyFireflyResult(state: GameStateData, score: number, coins: number, bondGain: number): boolean {
  state.coins += Math.max(0, Math.floor(coins));
  const sel = state.cats[state.selectedCatId];
  if (sel) {
    sel.bond += bondGain;
    sel.mood = Math.min(100, sel.mood + 12);
  }
  const isNewBest = score > state.stats.bestFireflyScore;
  if (isNewBest) state.stats.bestFireflyScore = score;
  return isNewBest;
}

export function applyLilyHopResult(
  state: GameStateData,
  score: number,
  coins: number,
  xp: number,
  crossings = 0,
): boolean {
  const safeScore = Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0;
  const safeCoins = Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 0;
  const safeXp = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  const safeCrossings = Number.isFinite(crossings) ? Math.max(0, Math.floor(crossings)) : 0;

  state.coins += safeCoins;
  const sel = state.cats[state.selectedCatId] ?? state.cats.mochi;
  if (sel) {
    sel.xp += safeXp;
    sel.bond += 2;
    sel.mood = Math.min(100, sel.mood + 10);
    while (sel.xp >= xpNeededForLevel(sel.level)) {
      sel.xp -= xpNeededForLevel(sel.level);
      sel.level += 1;
    }
  }
  const prevBest = Number.isFinite(state.stats.bestLilyHopScore) ? state.stats.bestLilyHopScore : 0;
  const prevGames = Number.isFinite(state.stats.lilyHopGames) ? state.stats.lilyHopGames : 0;
  const prevCrossings = Number.isFinite(state.stats.lilyHopCrossings) ? state.stats.lilyHopCrossings : 0;
  state.stats.lilyHopGames = prevGames + 1;
  state.stats.lilyHopCrossings = prevCrossings + safeCrossings;
  const isNewBest = safeScore > prevBest;
  state.stats.bestLilyHopScore = Math.max(prevBest, safeScore);
  return isNewBest;
}
