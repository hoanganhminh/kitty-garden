import { sanitizeBonsaiState } from './bonsaiSim.ts';
import { sanitizeCavernState } from './cavernSim.ts';
import { sanitizeCottageState } from './cottageLayout.ts';
import { sanitizeFestivalState } from './festivals.ts';
import { sanitizeNurseryState } from './kittenTraits.ts';
import { sanitizeRegattaState } from './regattaSim.ts';
import { sanitizeScrapbookState } from './scrapbook.ts';
import { sanitizeWeeklyArenaState } from './weeklyArena.ts';
import type { DailyQuestBoard, DailyQuestItem } from './dailyQuests.ts';
import {
  DECOR_MAX_X,
  DECOR_MAX_Y,
  DECOR_MIN_X,
  DECOR_MIN_Y,
  MAX_SQUAD_DECK,
  createInitialGameState,
  type GameStateData,
  type PlacedDecor,
} from './gameState.ts';
import { sanitizeAmbientMix, sanitizeMusicLibrary, sanitizeMusicPick } from './jukebox.ts';
import { isValidSeason } from './seasons.ts';
import { isValidTouchMode } from './touchInput.ts';

function sanitizeNonNegInt(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : fallback;
}

function sanitizeNonNegTime(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.max(0, Math.round(raw * 100) / 100)
    : fallback;
}

function sanitizeSquadDeck(raw: unknown, ownedCats: readonly string[]): string[] {
  const ownedSet = new Set<string>(ownedCats);
  const out: string[] = [];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry !== 'string' || !ownedSet.has(entry) || out.includes(entry)) continue;
      out.push(entry);
      if (out.length >= MAX_SQUAD_DECK) break;
    }
  }
  if (out.length === 0) {
    for (const id of ownedCats) {
      if (typeof id !== 'string' || out.includes(id)) continue;
      out.push(id);
      if (out.length >= MAX_SQUAD_DECK) break;
    }
  }
  return out.length > 0 ? out : ['mochi'];
}

function sanitizePlacedDecor(raw: unknown): PlacedDecor[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PlacedDecor[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const d = entry as Partial<PlacedDecor>;
    if (typeof d.id !== 'string' || d.id.length === 0) continue;
    const id = d.id === 'paper_lantern' ? 'lantern' : d.id;
    const rx = typeof d.x === 'number' && Number.isFinite(d.x) ? Math.round(d.x) : 240;
    const ry = typeof d.y === 'number' && Number.isFinite(d.y) ? Math.round(d.y) : 135;
    const x = Math.max(DECOR_MIN_X, Math.min(DECOR_MAX_X, rx));
    const y = Math.max(DECOR_MIN_Y, Math.min(DECOR_MAX_Y, ry));
    if (d.flipX !== undefined) {
      out.push({ id, x, y, flipX: Boolean(d.flipX) });
    } else {
      out.push({ id, x, y });
    }
  }
  return out;
}

function isValidQuestBoard(value: unknown): value is DailyQuestBoard {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<DailyQuestBoard>;
  if (typeof candidate.dateKey !== 'string' || !Array.isArray(candidate.quests)) return false;
  return candidate.quests.every((q: unknown) => {
    if (!q || typeof q !== 'object') return false;
    const item = q as Partial<DailyQuestItem>;
    return (
      typeof item.id === 'string' &&
      typeof item.metric === 'string' &&
      typeof item.title === 'string' &&
      typeof item.titleVi === 'string' &&
      typeof item.baseline === 'number' &&
      Number.isFinite(item.baseline) &&
      typeof item.targetDelta === 'number' &&
      Number.isFinite(item.targetDelta) &&
      typeof item.rewardCoins === 'number' &&
      Number.isFinite(item.rewardCoins) &&
      typeof item.claimed === 'boolean'
    );
  });
}

export const SAVE_STORAGE_KEY = 'kitty_garden_save_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function serializeState(state: GameStateData): string {
  return JSON.stringify(state);
}

export function deserializeState(raw: string | null): GameStateData {
  const fallback = createInitialGameState();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<GameStateData>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    const ownedCats =
      Array.isArray(parsed.ownedCats) && parsed.ownedCats.length > 0
        ? parsed.ownedCats
        : fallback.ownedCats;
    const musicLibrary = sanitizeMusicLibrary(parsed.settings?.musicLibrary);
    return {
      ...fallback,
      ...parsed,
      version: fallback.version,
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : fallback.coins,
      ownedCats,
      squadDeck: sanitizeSquadDeck(parsed.squadDeck, ownedCats),
      cats: parsed.cats && Object.keys(parsed.cats).length > 0 ? parsed.cats : fallback.cats,
      ownedHats: Array.isArray(parsed.ownedHats) ? Array.from(new Set(['none', 'knight_helm', ...parsed.ownedHats])) : fallback.ownedHats,
      ownedWeapons: Array.isArray(parsed.ownedWeapons) ? Array.from(new Set(['none', 'knight_sword', ...parsed.ownedWeapons])) : fallback.ownedWeapons,
      ownedTrails: Array.isArray(parsed.ownedTrails) ? Array.from(new Set(['none', ...parsed.ownedTrails])) : fallback.ownedTrails,
      ownedDecor: Array.isArray(parsed.ownedDecor)
        ? Array.from(new Set(['lantern', ...parsed.ownedDecor.map((d) => (d === 'paper_lantern' ? 'lantern' : d))]))
        : fallback.ownedDecor,
      placedDecor: sanitizePlacedDecor(parsed.placedDecor) ?? fallback.placedDecor,
      cottage: sanitizeCottageState(parsed.cottage),
      cavern: sanitizeCavernState(parsed.cavern),
      regatta: sanitizeRegattaState(parsed.regatta),
      bonsai: sanitizeBonsaiState(parsed.bonsai),
      nursery: sanitizeNurseryState(parsed.nursery),
      festivals: sanitizeFestivalState(parsed.festivals),
      scrapbook: sanitizeScrapbookState(parsed.scrapbook),
      weeklyArena: sanitizeWeeklyArenaState(parsed.weeklyArena),
      unlockedSpots: Array.isArray(parsed.unlockedSpots) ? Array.from(new Set(['harbor', 'pond', ...parsed.unlockedSpots])) : fallback.unlockedSpots,
      ownedRods: Array.isArray(parsed.ownedRods) ? Array.from(new Set(['bamboo', ...parsed.ownedRods])) : fallback.ownedRods,
      equippedRod: parsed.equippedRod ?? fallback.equippedRod,
      activeBait: parsed.activeBait ?? fallback.activeBait,
      baitBag: parsed.baitBag && typeof parsed.baitBag === 'object' ? parsed.baitBag : fallback.baitBag,
      fishBag: parsed.fishBag && typeof parsed.fishBag === 'object' ? parsed.fishBag : fallback.fishBag,
      fishDex: parsed.fishDex && typeof parsed.fishDex === 'object' ? parsed.fishDex : fallback.fishDex,
      clearedStages: Array.isArray(parsed.clearedStages) ? parsed.clearedStages : fallback.clearedStages,
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements) ? parsed.unlockedAchievements : fallback.unlockedAchievements,
      dailyQuests: isValidQuestBoard(parsed.dailyQuests) ? parsed.dailyQuests : null,
      settings: {
        ...fallback.settings,
        ...(parsed.settings ?? {}),
        touchControls: isValidTouchMode(parsed.settings?.touchControls)
          ? parsed.settings.touchControls
          : 'auto',
        season: isValidSeason(parsed.settings?.season)
          ? parsed.settings.season
          : 'summer',
        musicLibrary,
        jukeboxTrack: sanitizeMusicPick(parsed.settings?.jukeboxTrack, musicLibrary),
        ambientMix: sanitizeAmbientMix(parsed.settings?.ambientMix),
        captainTitle: typeof parsed.settings?.captainTitle === 'string' ? parsed.settings.captainTitle.slice(0, 28) : 'meadow_squire',
        reducedMotion: Boolean(parsed.settings?.reducedMotion),
        highContrast: Boolean(parsed.settings?.highContrast),
        colorblindBar: Boolean(parsed.settings?.colorblindBar),
      },
      stats: {
        ...fallback.stats,
        ...(parsed.stats ?? {}),
        bestLilyHopScore: sanitizeNonNegInt(parsed.stats?.bestLilyHopScore, fallback.stats.bestLilyHopScore),
        lilyHopGames: sanitizeNonNegInt(parsed.stats?.lilyHopGames, fallback.stats.lilyHopGames),
        lilyHopCrossings: sanitizeNonNegInt(parsed.stats?.lilyHopCrossings, fallback.stats.lilyHopCrossings),
        bestBossRushCleared: Math.min(
          10,
          sanitizeNonNegInt(parsed.stats?.bestBossRushCleared, fallback.stats.bestBossRushCleared),
        ),
        bestBossRushTimeSec: sanitizeNonNegTime(
          parsed.stats?.bestBossRushTimeSec,
          fallback.stats.bestBossRushTimeSec,
        ),
        seasonsChanged: sanitizeNonNegInt(
          parsed.stats?.seasonsChanged,
          fallback.stats.seasonsChanged,
        ),
      },
    };
  } catch {
    return fallback;
  }
}

export function saveToStorage(state: GameStateData, storage: StorageLike | null = getDefaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_STORAGE_KEY, serializeState(state));
    return true;
  } catch {
    return false;
  }
}

export function loadFromStorage(storage: StorageLike | null = getDefaultStorage()): {
  state: GameStateData;
  hadSave: boolean;
} {
  if (!storage) return { state: createInitialGameState(), hadSave: false };
  try {
    const raw = storage.getItem(SAVE_STORAGE_KEY);
    return { state: deserializeState(raw), hadSave: Boolean(raw) };
  } catch {
    return { state: createInitialGameState(), hadSave: false };
  }
}

export function clearStorage(storage: StorageLike | null = getDefaultStorage()): void {
  try {
    storage?.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // ignore storage errors in restricted contexts
  }
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}
