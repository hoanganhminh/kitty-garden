import { CAT_BREEDS, CAT_BREED_MAP, type CatBreedId } from '../data/cats.ts';
import { HATS, HAT_MAP, TRAILS, WEAPONS, WEAPON_MAP } from '../data/cosmetics.ts';
import { BAIT_MAP, FISH_MAP, ROD_MAP, type BaitId, type FishingSpotId, type RodId } from '../data/fish.ts';
import { computeRelicPerks } from '../data/relics.ts';
import type { Lang } from '../data/i18n.ts';
import { createDefaultBonsaiState, type BonsaiSaveState } from './bonsaiSim.ts';
import { createDefaultCavernState, type CavernSaveState } from './cavernSim.ts';
import { createDefaultCottageState, type CottageSaveState } from './cottageLayout.ts';
import { createDefaultFestivalState, type FestivalSaveState } from './festivals.ts';
import { computeKittenPerks, createDefaultNurseryState, type NurserySaveState } from './kittenTraits.ts';
import { createDefaultRegattaState, type RegattaSaveState } from './regattaSim.ts';
import { createDefaultScrapbookState, type ScrapbookSaveState } from './scrapbook.ts';
import { createDefaultWeeklyArenaState, type WeeklyArenaSaveState } from './weeklyArena.ts';
import type { DailyQuestBoard } from './dailyQuests.ts';
import type { SizeCrown } from './fishingSim.ts';
import type { ActiveBentoBuff } from './grillSim.ts';
import {
  defaultAmbientMix,
  type AmbientMixState,
  type MusicLibraryTrack,
  type MusicPickId,
} from './jukebox.ts';
import type { SeasonId } from './seasons.ts';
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
  season: SeasonId;
  jukeboxTrack: MusicPickId;
  musicLibrary: MusicLibraryTrack[];
  ambientMix: AmbientMixState;
  captainTitle?: string;
  reducedMotion?: boolean;
  highContrast?: boolean;
  colorblindBar?: boolean;
}

export const MAX_SQUAD_DECK = 6;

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
  bestBossRushCleared: number;
  bestBossRushTimeSec: number;
  perfectBentosCooked: number;
  bossBaronDefeated: boolean;
  defeatedBosses: string[];
  seasonsChanged: number;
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
  squadDeck: string[];
  ownedHats: string[];
  ownedWeapons: string[];
  ownedTrails: string[];
  ownedDecor: string[];
  placedDecor: PlacedDecor[];
  cottage: CottageSaveState;
  cavern: CavernSaveState;
  regatta: RegattaSaveState;
  bonsai: BonsaiSaveState;
  nursery: NurserySaveState;
  festivals: FestivalSaveState;
  scrapbook: ScrapbookSaveState;
  weeklyArena: WeeklyArenaSaveState;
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
    squadDeck: ['mochi'],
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
    cottage: createDefaultCottageState(),
    cavern: createDefaultCavernState(),
    regatta: createDefaultRegattaState(),
    bonsai: createDefaultBonsaiState(),
    nursery: createDefaultNurseryState(),
    festivals: createDefaultFestivalState(),
    scrapbook: createDefaultScrapbookState(),
    weeklyArena: createDefaultWeeklyArenaState(),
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
      season: 'summer',
      jukeboxTrack: 'auto',
      musicLibrary: [],
      ambientMix: defaultAmbientMix(),
      captainTitle: 'meadow_squire',
      reducedMotion: false,
      highContrast: false,
      colorblindBar: false,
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
      bestBossRushCleared: 0,
      bestBossRushTimeSec: 0,
      perfectBentosCooked: 0,
      bossBaronDefeated: false,
      defeatedBosses: [],
      seasonsChanged: 0,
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
  if (!Array.isArray(state.squadDeck)) {
    state.squadDeck = state.ownedCats.slice(0, MAX_SQUAD_DECK);
  } else if (state.squadDeck.length < MAX_SQUAD_DECK && !state.squadDeck.includes(breedId)) {
    state.squadDeck.push(breedId);
  }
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

export interface SanctuaryPassiveBonuses {
  battleAtkMult: number;
  coinMult: number;
  fishLuckAdd: number;
  bondBonusFlat: number;
  cozyBonusFlat: number;
  relicAtkPct: number;
  totalCoinPct: number;
  totalFishLuckPct: number;
}

/**
 * Combines unlocked Crystal Cavern Museum Relics and adopted Nursery Kitten Traits
 * into real stacked multipliers consumed by BattleScene, FishingScene, and rewards.
 */
export function getSanctuaryPassiveBonuses(state: GameStateData): SanctuaryPassiveBonuses {
  const relics = computeRelicPerks(state.cavern?.foundRelics ?? []);
  const kittens = computeKittenPerks(state.nursery?.kittens ?? []);
  const totalCoinPct = relics.coinPct + kittens.coinBonusPct;
  const totalFishLuckPct = relics.fishLuckPct + kittens.fishLuckPct;
  return {
    battleAtkMult: Math.round((1 + relics.battleAtkPct / 100) * 1000) / 1000,
    coinMult: Math.round((1 + totalCoinPct / 100) * 1000) / 1000,
    fishLuckAdd: Math.round((totalFishLuckPct / 100) * 10000) / 10000,
    bondBonusFlat: kittens.bondBonusFlat,
    cozyBonusFlat: kittens.cozyBonusFlat,
    relicAtkPct: relics.battleAtkPct,
    totalCoinPct,
    totalFishLuckPct,
  };
}

export function getFishingLuckBonus(state: GameStateData): number {
  let bonus = 0;
  if (state.ownedCats.includes('midnight')) bonus += 0.12;
  if (state.ownedCats.includes('golden')) bonus += 0.1;
  bonus += ROD_MAP[state.equippedRod]?.luckBonus ?? 0;
  if (state.activeBait !== 'none' && (state.baitBag[state.activeBait] ?? 0) > 0) {
    bonus += BAIT_MAP[state.activeBait]?.luckBonus ?? 0;
  }
  bonus += getSanctuaryPassiveBonuses(state).fishLuckAdd;
  return Math.round(bonus * 10000) / 10000;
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

export function getEffectiveBattleDeck(state: GameStateData): string[] {
  const owned = Array.isArray(state.ownedCats) ? state.ownedCats : [];
  const ownedSet = new Set<string>(owned);
  const out: string[] = [];

  if (Array.isArray(state.squadDeck)) {
    for (const id of state.squadDeck) {
      if (typeof id !== 'string' || !ownedSet.has(id) || out.includes(id)) continue;
      out.push(id);
      if (out.length >= MAX_SQUAD_DECK) return out;
    }
  }

  if (out.length === 0) {
    for (const id of owned) {
      if (typeof id !== 'string' || out.includes(id)) continue;
      out.push(id);
      if (out.length >= MAX_SQUAD_DECK) return out;
    }
  }

  if (out.length === 0) {
    out.push(state.selectedCatId || 'mochi');
  }

  return out;
}

export function toggleDeckCat(
  state: GameStateData,
  breedId: string,
): { ok: boolean; inDeck: boolean; reason?: 'not_owned' | 'min_one' | 'full' } {
  if (!Array.isArray(state.ownedCats) || !state.ownedCats.includes(breedId as CatBreedId)) {
    return { ok: false, inDeck: false, reason: 'not_owned' };
  }

  const deck = getEffectiveBattleDeck(state);
  const existingIdx = deck.indexOf(breedId);
  if (existingIdx >= 0) {
    if (deck.length <= 1) {
      state.squadDeck = deck;
      return { ok: false, inDeck: true, reason: 'min_one' };
    }
    deck.splice(existingIdx, 1);
    state.squadDeck = deck;
    return { ok: true, inDeck: false };
  }

  if (deck.length >= MAX_SQUAD_DECK) {
    state.squadDeck = deck;
    return { ok: false, inDeck: false, reason: 'full' };
  }

  deck.push(breedId);
  state.squadDeck = deck;
  return { ok: true, inDeck: true };
}

function scoreCatPower(state: GameStateData, breedId: string): number {
  const breed = CAT_BREEDS.find((b) => b.id === breedId);
  if (!breed) return 0;
  const inst = state.cats[breedId];
  const stats = inst
    ? getCatCombatStats(inst)
    : {
        maxHp: breed.baseHp,
        atk: breed.baseAtk,
        attackInterval: breed.attackInterval,
        attackRange: breed.attackRange,
      };
  const dps = stats.atk / Math.max(0.2, stats.attackInterval);
  return stats.maxHp * 0.45 + dps * 4.5 + stats.attackRange * 0.6;
}

export function applyDeckPreset(state: GameStateData, preset: 'balanced' | 'fast'): string[] {
  const owned = Array.isArray(state.ownedCats)
    ? Array.from(new Set<string>(state.ownedCats.filter((id) => typeof id === 'string')))
    : [];

  if (owned.length === 0) {
    const fallback = [state.selectedCatId || 'mochi'];
    state.squadDeck = fallback;
    return [...fallback];
  }

  const breedOrder = new Map<string, number>(CAT_BREEDS.map((b, i) => [b.id, i]));
  let picked: string[];

  if (preset === 'fast') {
    picked = [...owned]
      .sort((a, b) => {
        const ba = CAT_BREEDS.find((x) => x.id === a);
        const bb = CAT_BREEDS.find((x) => x.id === b);
        const costDiff = (ba?.deployCost ?? 999) - (bb?.deployCost ?? 999);
        if (costDiff !== 0) return costDiff;
        const cdDiff = (ba?.cooldownSec ?? 999) - (bb?.cooldownSec ?? 999);
        if (cdDiff !== 0) return cdDiff;
        const spdDiff = (bb?.moveSpeed ?? 0) - (ba?.moveSpeed ?? 0);
        if (spdDiff !== 0) return spdDiff;
        return (breedOrder.get(a) ?? 999) - (breedOrder.get(b) ?? 999);
      })
      .slice(0, MAX_SQUAD_DECK);
  } else {
    const byPower = [...owned].sort((a, b) => {
      const powerDiff = scoreCatPower(state, b) - scoreCatPower(state, a);
      if (Math.abs(powerDiff) > 0.001) return powerDiff;
      return (breedOrder.get(a) ?? 999) - (breedOrder.get(b) ?? 999);
    });

    picked = [];
    const seenRoles = new Set<string>();
    for (const id of byPower) {
      if (picked.length >= MAX_SQUAD_DECK) break;
      const role = CAT_BREEDS.find((b) => b.id === id)?.role;
      if (role && !seenRoles.has(role)) {
        seenRoles.add(role);
        picked.push(id);
      }
    }
    for (const id of byPower) {
      if (picked.length >= MAX_SQUAD_DECK) break;
      if (!picked.includes(id)) {
        picked.push(id);
      }
    }
  }

  state.squadDeck = picked;
  return [...picked];
}

export function applyBossRushResult(
  state: GameStateData,
  clearedCount: number,
  elapsedSec: number,
  completedFull: boolean,
  coins: number,
  xp: number,
): void {
  const safeCleared = Number.isFinite(clearedCount)
    ? Math.max(0, Math.min(10, Math.floor(clearedCount)))
    : 0;
  const safeElapsed = Number.isFinite(elapsedSec)
    ? Math.max(0, Math.round(elapsedSec * 100) / 100)
    : 0;
  const safeCoins = Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 0;
  const safeXp = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;

  state.coins += safeCoins;

  if (safeXp > 0) {
    const recipients = new Set<string>(getEffectiveBattleDeck(state));
    if (state.selectedCatId && state.cats[state.selectedCatId]) {
      recipients.add(state.selectedCatId);
    }
    for (const id of recipients) {
      const cat = state.cats[id];
      if (!cat) continue;
      cat.xp += safeXp;
      while (cat.xp >= xpNeededForLevel(cat.level)) {
        cat.xp -= xpNeededForLevel(cat.level);
        cat.level += 1;
      }
    }
  }

  const prevBestCleared = Number.isFinite(state.stats.bestBossRushCleared)
    ? state.stats.bestBossRushCleared
    : 0;
  state.stats.bestBossRushCleared = Math.max(prevBestCleared, safeCleared);

  if (completedFull && safeElapsed > 0) {
    const prevBestTime = Number.isFinite(state.stats.bestBossRushTimeSec)
      ? state.stats.bestBossRushTimeSec
      : 0;
    if (prevBestTime <= 0 || safeElapsed < prevBestTime) {
      state.stats.bestBossRushTimeSec = safeElapsed;
    }
  }
}
