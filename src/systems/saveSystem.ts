import { CAT_BREED_MAP, type CatBreedId } from '../data/cats.ts';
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
  type CatInstanceState,
  type GameStateData,
  type PlacedDecor,
} from './gameState.ts';
import type { ActiveBentoBuff } from './grillSim.ts';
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

function sanitizeStringArray(raw: unknown, fallback: string[], required: readonly string[] = []): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out = new Set<string>(required);
  for (const item of raw) {
    if (typeof item === 'string' && item.length > 0) out.add(item);
  }
  return Array.from(out);
}

function sanitizeOwnedCats(raw: unknown, fallback: CatBreedId[]): CatBreedId[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out: CatBreedId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    if (!Object.prototype.hasOwnProperty.call(CAT_BREED_MAP, item)) continue;
    const id = item as CatBreedId;
    if (!out.includes(id)) out.push(id);
  }
  return out.length > 0 ? out : [...fallback];
}

function sanitizeCatsMap(
  raw: unknown,
  ownedCats: readonly CatBreedId[],
  fallbackCats: Record<string, CatInstanceState>,
): Record<string, CatInstanceState> {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, CatInstanceState> = {};
  const keys = new Set<string>([...ownedCats, ...Object.keys(src)]);
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(CAT_BREED_MAP, key)) continue;
    const id = key as CatBreedId;
    const breed = CAT_BREED_MAP[id];
    const base = fallbackCats[id];
    const entry = src[id] && typeof src[id] === 'object' ? (src[id] as Partial<CatInstanceState>) : {};
    out[id] = {
      breedId: id,
      level: Math.max(1, sanitizeNonNegInt(entry.level, base?.level ?? 1)),
      xp: sanitizeNonNegInt(entry.xp, base?.xp ?? 0),
      bond: sanitizeNonNegInt(entry.bond, base?.bond ?? 0),
      mood: Math.min(100, sanitizeNonNegInt(entry.mood, base?.mood ?? 80)),
      hatId: typeof entry.hatId === 'string' && entry.hatId.length > 0 ? entry.hatId : (base?.hatId ?? breed.defaultHat),
      weaponId:
        typeof entry.weaponId === 'string' && entry.weaponId.length > 0
          ? entry.weaponId
          : (base?.weaponId ?? breed.defaultWeapon),
      trailId: typeof entry.trailId === 'string' && entry.trailId.length > 0 ? entry.trailId : (base?.trailId ?? 'none'),
    };
  }
  if (!out.mochi && fallbackCats.mochi) out.mochi = { ...fallbackCats.mochi };
  return out;
}

function sanitizeActiveBento(raw: unknown): ActiveBentoBuff | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const b = raw as Partial<ActiveBentoBuff>;
  const kind = b.kind;
  const grade = b.grade;
  if (
    (kind !== 'grilled' && kind !== 'soup' && kind !== 'sushi' && kind !== 'feast') ||
    (grade !== 'perfect' && grade !== 'good' && grade !== 'charred') ||
    typeof b.atkMult !== 'number' ||
    !Number.isFinite(b.atkMult) ||
    typeof b.hpMult !== 'number' ||
    !Number.isFinite(b.hpMult) ||
    typeof b.coinMult !== 'number' ||
    !Number.isFinite(b.coinMult) ||
    typeof b.critBonus !== 'number' ||
    !Number.isFinite(b.critBonus) ||
    typeof b.battlesLeft !== 'number' ||
    !Number.isFinite(b.battlesLeft) ||
    b.battlesLeft <= 0
  ) {
    return null;
  }
  return {
    kind,
    grade,
    atkMult: Math.max(0.5, Math.min(3, b.atkMult)),
    hpMult: Math.max(0.5, Math.min(3, b.hpMult)),
    coinMult: Math.max(0.5, Math.min(3, b.coinMult)),
    critBonus: Math.max(0, Math.min(0.5, b.critBonus)),
    battlesLeft: Math.min(10, Math.max(1, Math.floor(b.battlesLeft))),
  };
}

export function deserializeState(raw: string | null): GameStateData {
  const fallback = createInitialGameState();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<GameStateData>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    const ownedCats = sanitizeOwnedCats(parsed.ownedCats, fallback.ownedCats);
    const selectedCatId: CatBreedId =
      typeof parsed.selectedCatId === 'string' && ownedCats.includes(parsed.selectedCatId as CatBreedId)
        ? (parsed.selectedCatId as CatBreedId)
        : ownedCats[0];
    const cats = sanitizeCatsMap(parsed.cats, ownedCats, fallback.cats);
    const musicLibrary = sanitizeMusicLibrary(parsed.settings?.musicLibrary);
    return {
      ...fallback,
      ...parsed,
      version: fallback.version,
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : fallback.coins,
      ownedCats,
      selectedCatId,
      squadDeck: sanitizeSquadDeck(parsed.squadDeck, ownedCats),
      cats,
      activeBento: sanitizeActiveBento(parsed.activeBento),
      ownedHats: sanitizeStringArray(parsed.ownedHats, fallback.ownedHats, ['none', 'knight_helm']),
      ownedWeapons: sanitizeStringArray(parsed.ownedWeapons, fallback.ownedWeapons, ['none', 'knight_sword']),
      ownedTrails: sanitizeStringArray(parsed.ownedTrails, fallback.ownedTrails, ['none']),
      ownedDecor: Array.isArray(parsed.ownedDecor)
        ? Array.from(
            new Set([
              'lantern',
              ...parsed.ownedDecor
                .filter((d): d is string => typeof d === 'string' && d.length > 0)
                .map((d) => (d === 'paper_lantern' ? 'lantern' : d)),
            ]),
          )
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
      unlockedSpots: sanitizeStringArray(parsed.unlockedSpots, fallback.unlockedSpots, ['harbor', 'pond']) as GameStateData['unlockedSpots'],
      ownedRods: sanitizeStringArray(parsed.ownedRods, fallback.ownedRods, ['bamboo']) as GameStateData['ownedRods'],
      equippedRod: parsed.equippedRod ?? fallback.equippedRod,
      activeBait: parsed.activeBait ?? fallback.activeBait,
      baitBag: parsed.baitBag && typeof parsed.baitBag === 'object' ? parsed.baitBag : fallback.baitBag,
      fishBag: parsed.fishBag && typeof parsed.fishBag === 'object' ? parsed.fishBag : fallback.fishBag,
      fishDex: parsed.fishDex && typeof parsed.fishDex === 'object' ? parsed.fishDex : fallback.fishDex,
      clearedStages: sanitizeStringArray(parsed.clearedStages, fallback.clearedStages),
      unlockedAchievements: sanitizeStringArray(parsed.unlockedAchievements, fallback.unlockedAchievements),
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
        defeatedBosses: sanitizeStringArray(parsed.stats?.defeatedBosses, fallback.stats.defeatedBosses),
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
