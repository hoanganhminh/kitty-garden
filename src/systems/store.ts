import type { AchievementDef } from '../data/achievements.ts';
import type { CatBreedId } from '../data/cats.ts';
import type { BaitId, FishingSpotId, RodId } from '../data/fish.ts';
import type { SizeCrown } from './fishingSim.ts';
import type { ActiveBentoBuff } from './grillSim.ts';
import {
  AMBIENT_CHANNELS,
  musicLibraryPickId,
  removeMusicLibraryTrack,
  sanitizeAmbientMix,
  sanitizeMusicLibrary,
  sanitizeMusicPick,
  upsertMusicLibrary,
  type AmbientChannelId,
  type MusicLibraryTrack,
  type MusicPickId,
} from './jukebox.ts';
import { isValidSeason, type SeasonId } from './seasons.ts';
import type { TouchMode } from './touchInput.ts';
import { sound } from '../audio/SoundEngine.ts';
import { platform } from '../platform/PlatformAdapter.ts';
import type { PickaxeId } from '../data/relics.ts';
import { evaluateAchievements } from './achievements.ts';
import {
  buyOrSelectBonsaiSpecies as buyOrSelectBonsaiSpeciesPure,
  finalizeBonsaiSession as finalizeBonsaiSessionPure,
  type BonsaiSessionState,
  type BonsaiSpeciesId,
} from './bonsaiSim.ts';
import {
  buyOrEquipPickaxe as buyOrEquipPickaxePure,
  sellAllCavernOres as sellAllCavernOresPure,
} from './cavernSim.ts';
import {
  applyRegattaResult as applyRegattaResultPure,
  buyOrSelectBoat as buyOrSelectBoatPure,
  type BoatSkinId,
  type RegattaRunState,
} from './regattaSim.ts';
import { hostSanctuaryFestival as hostFestivalPure, type FestivalId } from './festivals.ts';
import {
  adoptKitten as adoptKittenPure,
  feedNurseryMilkBowl as feedMilkPure,
  petAdoptedKitten as petKittenPure,
  type KittenCoatId,
} from './kittenTraits.ts';
import {
  addScrapbookEntry,
  deleteScrapbookEntry,
  toggleScrapbookPin as toggleScrapbookPinPure,
  type PhotoFilterId,
  type PhotoFrameId,
  type ScrapbookEntry,
} from './scrapbook.ts';
import { recordWeeklyArenaScore, type ArenaMedal } from './weeklyArena.ts';
import {
  buyOrSelectSurface,
  buyOrToggleFurniture,
  movePlacedFurniture,
  togglePlacedFurnitureFlip,
  type FurnitureId,
} from './cottageLayout.ts';
import {
  claimQuestReward,
  createDailyQuestBoard,
  getTodayKey,
  type DailyQuestBoard,
} from './dailyQuests.ts';
import {
  addCaughtFish,
  applyBossRushResult,
  applyDeckPreset,
  applyFireflyResult,
  applyLilyHopResult,
  applyTreasureLoot,
  buyBaitPack,
  buyOrEquipCosmetic,
  buyOrEquipRod,
  buyOrToggleDecor,
  collectGrassSecret,
  consumeActiveBait,
  createInitialGameState,
  feedFishToCat,
  movePlacedDecor,
  petCat,
  recruitCat,
  sellAllFish,
  toggleDeckCat,
  togglePlacedDecorFlip,
  type GameStateData,
  type SettingsState,
} from './gameState.ts';
import { clearStorage, deserializeState, loadFromStorage, saveToStorage } from './saveSystem.ts';

type Listener = () => void;
type AchievementListener = (def: AchievementDef) => void;

class GameStore {
  state: GameStateData;
  hadSave: boolean;
  private listeners = new Set<Listener>();
  private achListeners = new Set<AchievementListener>();
  private saveTimer: number | null = null;

  constructor() {
    const loaded = loadFromStorage();
    this.state = loaded.state;
    this.hadSave = loaded.hadSave;
    sound.syncSettings(this.state.settings);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onAchievement(fn: AchievementListener): () => void {
    this.achListeners.add(fn);
    return () => this.achListeners.delete(fn);
  }

  private emit(immediateSave = false): void {
    const unlocked = evaluateAchievements(this.state);
    for (const def of unlocked) {
      platform.unlockPlatformAchievement(def.id);
      sound.levelUp();
      this.achListeners.forEach((fn) => fn(def));
    }
    this.listeners.forEach((fn) => fn());
    this.scheduleSave(immediateSave);
  }

  private scheduleSave(immediate: boolean): void {
    if (immediate) {
      if (this.saveTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(this.saveTimer);
        this.saveTimer = null;
      }
      saveToStorage(this.state);
      this.hadSave = true;
      return;
    }
    if (typeof window === 'undefined') return;
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      saveToStorage(this.state);
      this.hadSave = true;
    }, 600);
  }

  saveNow(): void {
    this.scheduleSave(true);
  }

  resetAll(): void {
    clearStorage();
    this.state = createInitialGameState();
    this.hadSave = false;
    sound.syncSettings(this.state.settings);
    this.listeners.forEach((fn) => fn());
  }

  markStorySeen(): void {
    this.state.storySeen = true;
    this.emit(true);
  }

  selectCat(breedId: CatBreedId): void {
    if (!this.state.cats[breedId]) return;
    this.state.selectedCatId = breedId;
    this.emit();
  }

  pet(breedId: CatBreedId): { bondGain: number; coinBonus: number } {
    const res = petCat(this.state, breedId);
    this.emit();
    return res;
  }

  recordGrassRustle(count: number): void {
    if (count <= 0) return;
    this.state.stats.totalGrassRustles += count;
    if (this.state.stats.totalGrassRustles >= 40 && !this.state.unlockedAchievements.includes('grass_hopper')) {
      this.emit();
    }
  }

  catchFish(
    fishId: string,
    weight: number,
    isShiny = false,
    crown?: SizeCrown,
  ): { isNewSpecies: boolean; isNewRecord: boolean } {
    const res = addCaughtFish(this.state, fishId, weight, isShiny, crown);
    this.emit(true);
    return res;
  }

  buyOrEquipRod(rodId: RodId) {
    const res = buyOrEquipRod(this.state, rodId);
    if (res.ok) this.emit(true);
    return res;
  }

  buyBaitPack(baitId: BaitId): boolean {
    const ok = buyBaitPack(this.state, baitId);
    if (ok) this.emit(true);
    return ok;
  }

  selectBait(baitId: BaitId): void {
    if (baitId === 'none' || (this.state.baitBag[baitId] ?? 0) > 0) {
      this.state.activeBait = baitId;
      this.emit();
    }
  }

  consumeBait(): BaitId {
    const used = consumeActiveBait(this.state);
    if (used !== 'none') this.emit();
    return used;
  }

  recordTreasure(coins: number, bonusBaitId: BaitId, bonusBaitQty: number): void {
    applyTreasureLoot(this.state, coins, bonusBaitId, bonusBaitQty);
    this.emit(true);
  }

  feed(breedId: CatBreedId, fishId: string) {
    const res = feedFishToCat(this.state, breedId, fishId);
    if (res.ok) this.emit(true);
    return res;
  }

  sellAllFish() {
    const res = sellAllFish(this.state);
    if (res.count > 0) this.emit(true);
    return res;
  }

  recruit(breedId: CatBreedId): boolean {
    const ok = recruitCat(this.state, breedId);
    if (ok) {
      this.state.selectedCatId = breedId;
      this.emit(true);
    }
    return ok;
  }

  toggleSquadDeck(
    breedId: string,
  ): { ok: boolean; inDeck: boolean; reason?: 'not_owned' | 'min_one' | 'full' } {
    const res = toggleDeckCat(this.state, breedId);
    if (res.ok) this.emit(true);
    return res;
  }

  applySquadPreset(preset: 'balanced' | 'fast'): string[] {
    const deck = applyDeckPreset(this.state, preset);
    this.emit(true);
    return deck;
  }

  buyOrEquip(breedId: CatBreedId, slot: 'hat' | 'weapon' | 'trail', itemId: string) {
    const res = buyOrEquipCosmetic(this.state, breedId, slot, itemId);
    if (res.ok) this.emit(true);
    return res;
  }

  unlockSpot(spotId: FishingSpotId, cost: number): boolean {
    if (this.state.unlockedSpots.includes(spotId)) {
      this.state.activeFishingSpot = spotId;
      this.emit();
      return true;
    }
    if (this.state.coins < cost) return false;
    this.state.coins -= cost;
    this.state.unlockedSpots.push(spotId);
    this.state.activeFishingSpot = spotId;
    this.emit(true);
    return true;
  }

  setSpot(spotId: FishingSpotId): void {
    if (!this.state.unlockedSpots.includes(spotId)) return;
    this.state.activeFishingSpot = spotId;
    this.emit();
  }

  recordBattleVictory(stageId: string, coinsEarned: number, defeatedBoss: boolean, bossId?: string): boolean {
    const isFirst = !this.state.clearedStages.includes(stageId);
    if (isFirst) this.state.clearedStages.push(stageId);
    this.state.coins += coinsEarned;
    this.state.stats.totalBattlesWon += 1;
    if (defeatedBoss) {
      if (!bossId || bossId === 'baron_crow') this.state.stats.bossBaronDefeated = true;
      if (bossId && !this.state.stats.defeatedBosses.includes(bossId)) {
        this.state.stats.defeatedBosses.push(bossId);
      }
    }
    this.emit(true);
    return isFirst;
  }

  recordEndlessResult(waveReached: number, coinsEarned: number): boolean {
    this.state.coins += Math.max(0, Math.floor(coinsEarned));
    const isBest = waveReached > this.state.stats.bestEndlessWave;
    if (isBest) this.state.stats.bestEndlessWave = waveReached;
    this.emit(true);
    return isBest;
  }

  recordDefeatedBoss(bossId: string): void {
    if (!bossId) return;
    if (bossId === 'baron_crow') this.state.stats.bossBaronDefeated = true;
    if (!this.state.stats.defeatedBosses.includes(bossId)) {
      this.state.stats.defeatedBosses.push(bossId);
      this.emit(true);
    }
  }

  recordBossRushResult(
    clearedCount: number,
    elapsedSec: number,
    completedFull: boolean,
    coins: number,
    xp: number,
  ): void {
    applyBossRushResult(this.state, clearedCount, elapsedSec, completedFull, coins, xp);
    this.emit(true);
  }

  setBento(buff: ActiveBentoBuff): void {
    this.state.activeBento = { ...buff };
    if (buff.grade === 'perfect') {
      this.state.stats.perfectBentosCooked = (this.state.stats.perfectBentosCooked ?? 0) + 1;
    }
    this.emit(true);
  }

  consumeBattleBento(): void {
    const b = this.state.activeBento;
    if (!b) return;
    b.battlesLeft -= 1;
    if (b.battlesLeft <= 0) {
      this.state.activeBento = null;
    }
    this.emit(true);
  }

  addCoins(amount: number): void {
    if (amount <= 0) return;
    this.state.coins += Math.floor(amount);
    this.emit();
  }

  addEnemiesDefeated(count: number): void {
    this.state.stats.totalEnemiesDefeated += count;
  }

  updateSettings(patch: Partial<SettingsState>): void {
    const next: SettingsState = { ...this.state.settings, ...patch };
    next.musicLibrary = sanitizeMusicLibrary(next.musicLibrary);
    next.jukeboxTrack = sanitizeMusicPick(next.jukeboxTrack, next.musicLibrary);
    if (patch.ambientMix !== undefined) {
      next.ambientMix = sanitizeAmbientMix(patch.ambientMix);
    }
    this.state.settings = next;
    sound.applySettings(this.state.settings);
    this.emit(true);
  }

  setJukeboxTrack(id: MusicPickId): void {
    const pick = sanitizeMusicPick(id, this.state.settings.musicLibrary);
    if (pick !== id) return;
    this.state.settings.jukeboxTrack = pick;
    sound.applySettings(this.state.settings);
    this.emit(true);
  }

  addLibraryTrack(track: MusicLibraryTrack): void {
    const library = upsertMusicLibrary(this.state.settings.musicLibrary, track);
    if (!library.some((item) => item.videoId === track.videoId)) return;
    this.state.settings.musicLibrary = library;
    this.state.settings.jukeboxTrack = musicLibraryPickId(track.videoId);
    sound.applySettings(this.state.settings);
    this.emit(true);
  }

  removeLibraryTrack(videoId: string): void {
    this.state.settings.musicLibrary = removeMusicLibraryTrack(this.state.settings.musicLibrary, videoId);
    this.state.settings.jukeboxTrack = sanitizeMusicPick(this.state.settings.jukeboxTrack, this.state.settings.musicLibrary);
    sound.applySettings(this.state.settings);
    this.emit(true);
  }

  toggleAmbientChannel(ch: AmbientChannelId): boolean {
    if (!AMBIENT_CHANNELS.includes(ch)) return false;
    const mix = sanitizeAmbientMix(this.state.settings.ambientMix);
    const next = !mix[ch];
    mix[ch] = next;
    this.state.settings.ambientMix = mix;
    sound.applySettings(this.state.settings);
    this.emit(true);
    return next;
  }

  setTouchControls(mode: TouchMode): void {
    this.updateSettings({ touchControls: mode });
    try {
      if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('kitty:touch-mode', { detail: mode }));
      }
    } catch {
      // Safe no-op in headless/Node contexts
    }
  }

  setSeason(season: SeasonId): void {
    if (!isValidSeason(season)) return;
    if (this.state.settings.season !== season) {
      this.state.settings.season = season;
      this.state.stats.seasonsChanged = (this.state.stats.seasonsChanged ?? 0) + 1;
    }
    sound.syncSettings(this.state.settings);
    this.emit(true);
  }

  buyOrToggleDecor(decorId: string, cost: number, defaultX: number, defaultY: number) {
    const res = buyOrToggleDecor(this.state, decorId, cost, defaultX, defaultY);
    if (res.ok) this.emit(true);
    return res;
  }

  moveDecor(decorId: string, x: number, y: number): boolean {
    const ok = movePlacedDecor(this.state, decorId, x, y);
    if (ok) this.emit(true);
    return ok;
  }

  toggleDecorFlip(decorId: string): boolean | null {
    const next = togglePlacedDecorFlip(this.state, decorId);
    if (next !== null) this.emit(true);
    return next;
  }

  recordCottageVisit(): void {
    this.state.cottage.visits = (this.state.cottage.visits ?? 0) + 1;
    this.emit(true);
  }

  buyOrSelectCottageSurface(
    kind: 'wallpaper' | 'flooring' | 'rug',
    id: string,
  ): { ok: boolean; purchased: boolean } {
    const res = buyOrSelectSurface(this.state.cottage, this.state.coins, kind, id);
    if (res.ok) {
      this.state.coins = res.nextCoins;
      this.emit(true);
    }
    return { ok: res.ok, purchased: res.purchased };
  }

  buyOrToggleCottageFurniture(
    id: FurnitureId,
  ): { ok: boolean; purchased: boolean; placed: boolean } {
    const res = buyOrToggleFurniture(this.state.cottage, this.state.coins, id);
    if (res.ok) {
      this.state.coins = res.nextCoins;
      this.emit(true);
    }
    return { ok: res.ok, purchased: res.purchased, placed: res.placed };
  }

  moveCottageFurniture(id: FurnitureId, x: number, y: number): boolean {
    const ok = movePlacedFurniture(this.state.cottage, id, x, y);
    if (ok) this.emit(true);
    return ok;
  }

  flipCottageFurniture(id: FurnitureId): boolean | null {
    const next = togglePlacedFurnitureFlip(this.state.cottage, id);
    if (next !== null) this.emit(true);
    return next;
  }

  recordCavernVisit(): void {
    this.state.cavern.visits = (this.state.cavern.visits ?? 0) + 1;
    this.emit(true);
  }

  buyOrEquipPickaxe(id: PickaxeId): { ok: boolean; purchased: boolean } {
    const res = buyOrEquipPickaxePure(this.state.cavern, this.state.coins, id);
    if (res.ok) {
      this.state.coins = res.nextCoins;
      this.emit(true);
    }
    return { ok: res.ok, purchased: res.purchased };
  }

  sellAllCavernOres(): { coinsEarned: number; totalSold: number } {
    const res = sellAllCavernOresPure(this.state.cavern);
    if (res.coinsEarned > 0) {
      this.state.coins += res.coinsEarned;
      this.emit(true);
    }
    return res;
  }

  commitCavernProgress(bonusCoins = 0): void {
    if (bonusCoins > 0) {
      this.state.coins += Math.floor(bonusCoins);
    }
    this.emit(true);
  }

  buyOrSelectBoat(id: BoatSkinId): { ok: boolean; purchased: boolean } {
    const res = buyOrSelectBoatPure(this.state.regatta, this.state.coins, id);
    if (res.ok) {
      this.state.coins = res.nextCoins;
      this.emit(true);
    }
    return { ok: res.ok, purchased: res.purchased };
  }

  setPondBoat(id: BoatSkinId | 'none'): void {
    if (id === 'none' || this.state.regatta.ownedBoats.includes(id)) {
      this.state.regatta.pondBoat = id;
      this.emit(true);
    }
  }

  recordRegattaFinish(run: RegattaRunState): { isNewBestTime: boolean; isNewBestScore: boolean } {
    const res = applyRegattaResultPure(this.state.regatta, run);
    this.state.coins += Math.max(0, Math.floor(run.rewardCoins));
    this.emit(true);
    return res;
  }

  buyOrSelectBonsaiSpecies(id: BonsaiSpeciesId): { ok: boolean; purchased: boolean } {
    const res = buyOrSelectBonsaiSpeciesPure(this.state.bonsai, this.state.coins, id);
    if (res.ok) {
      this.state.coins = res.nextCoins;
      this.emit(true);
    }
    return { ok: res.ok, purchased: res.purchased };
  }

  recordBonsaiFinish(session: BonsaiSessionState) {
    const res = finalizeBonsaiSessionPure(session, this.state.bonsai);
    this.state.coins += Math.max(0, Math.floor(res.rewardCoins));
    this.emit(true);
    return res;
  }

  adoptKitten(coat: KittenCoatId, seed = Math.floor(Math.random() * 1000)) {
    const res = adoptKittenPure(this.state.nursery, this.state.coins, coat, this.state.ownedCats, seed);
    if (res.ok) {
      this.state.coins = res.nextCoins;
      this.emit(true);
    }
    return res;
  }

  petKitten(kittenId: string) {
    const res = petKittenPure(this.state.nursery, kittenId);
    if (res.ok) {
      this.state.coins += res.coinGift;
      this.emit(true);
    }
    return res;
  }

  feedKittensMilk() {
    const res = feedMilkPure(this.state.nursery, this.state.coins);
    if (res.ok) {
      this.state.coins = res.nextCoins;
      this.emit(true);
    }
    return res;
  }

  hostFestival(id: FestivalId) {
    const res = hostFestivalPure(this.state.festivals, id);
    if (res.rewardCoins > 0) {
      this.state.coins += res.rewardCoins;
    }
    this.emit(true);
    return res;
  }

  recordLanternReleased(): void {
    this.state.festivals.lanternsReleased += 1;
    this.state.coins += 2;
    this.emit();
  }

  saveScrapbookPhoto(entry: Omit<ScrapbookEntry, 'id' | 'pinned'>): ScrapbookEntry {
    const saved = addScrapbookEntry(this.state.scrapbook, entry);
    this.emit(true);
    return saved;
  }

  toggleScrapbookPin(id: string): boolean | null {
    const next = toggleScrapbookPinPure(this.state.scrapbook, id);
    if (next !== null) this.emit(true);
    return next;
  }

  deleteScrapbookPhoto(id: string): boolean {
    const ok = deleteScrapbookEntry(this.state.scrapbook, id);
    if (ok) this.emit(true);
    return ok;
  }

  setPhotoPrefs(frameId: PhotoFrameId, filterId: PhotoFilterId): void {
    this.state.scrapbook.lastFrame = frameId;
    this.state.scrapbook.lastFilter = filterId;
    this.emit(true);
  }

  recordWeeklyArenaRun(
    weekKey: string,
    rawScore: number,
  ): { medal: ArenaMedal; finalScore: number; rewardCoins: number; isNewBest: boolean } {
    const res = recordWeeklyArenaScore(this.state.weeklyArena, weekKey, rawScore);
    if (res.rewardCoins > 0) {
      this.state.coins += res.rewardCoins;
    }
    this.emit(true);
    return res;
  }

  setCaptainTitle(titleId: string): void {
    this.state.settings.captainTitle = titleId;
    this.emit(true);
  }

  toggleAccessibility(key: 'reducedMotion' | 'highContrast' | 'colorblindBar'): boolean {
    const next = !this.state.settings[key];
    this.state.settings[key] = next;
    if (key === 'reducedMotion' && next) {
      this.state.settings.screenShake = false;
    }
    this.emit(true);
    return next;
  }

  collectGrassSecret(coins: number, bond = 1): void {
    collectGrassSecret(this.state, coins, bond);
    this.emit();
  }

  recordFirefly(score: number, coins: number, bondGain: number): boolean {
    const isBest = applyFireflyResult(this.state, score, coins, bondGain);
    this.emit(true);
    return isBest;
  }

  recordLilyHopScore(score: number, coins: number, xp: number, crossings = 0): boolean {
    const isBest = applyLilyHopResult(this.state, score, coins, xp, crossings);
    this.emit(true);
    return isBest;
  }

  recordLilyHopResult(score: number, crossings: number, coins: number, xp: number): void {
    applyLilyHopResult(this.state, score, coins, xp, crossings);
    this.emit(true);
  }

  getDailyQuests(now?: Date): DailyQuestBoard {
    const today = getTodayKey(now);
    const cur = this.state.dailyQuests;
    if (!cur || cur.dateKey !== today || cur.quests.length === 0) {
      const fresh = createDailyQuestBoard(today, this.state.stats);
      this.state.dailyQuests = fresh;
      this.scheduleSave(false);
      return fresh;
    }
    return cur;
  }

  claimDailyQuest(questId: string): number {
    const board = this.getDailyQuests();
    const reward = claimQuestReward(board, questId, this.state.stats);
    if (reward > 0) {
      this.state.coins += reward;
      this.emit(true);
    }
    return reward;
  }

  importSaveJson(raw: string): boolean {
    if (typeof raw !== 'string' || raw.trim().length === 0) return false;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
      const obj = parsed as Record<string, unknown>;
      const hasVersion = typeof obj.version === 'number' && Number.isFinite(obj.version);
      const hasCoins = typeof obj.coins === 'number' && Number.isFinite(obj.coins);
      if (!hasVersion && !hasCoins) return false;

      this.state = deserializeState(raw);
      sound.syncSettings(this.state.settings);
      this.scheduleSave(true);
      this.listeners.forEach((fn) => fn());
      return true;
    } catch {
      return false;
    }
  }
}

export const store = new GameStore();

export function toggleSquadDeck(
  breedId: string,
): { ok: boolean; inDeck: boolean; reason?: 'not_owned' | 'min_one' | 'full' } {
  return store.toggleSquadDeck(breedId);
}

export function applySquadPreset(preset: 'balanced' | 'fast'): string[] {
  return store.applySquadPreset(preset);
}

export function recordBossRushResult(
  clearedCount: number,
  elapsedSec: number,
  completedFull: boolean,
  coins: number,
  xp: number,
): void {
  store.recordBossRushResult(clearedCount, elapsedSec, completedFull, coins, xp);
}
