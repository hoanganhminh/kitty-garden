import { ACHIEVEMENTS, type AchievementDef } from '../data/achievements.ts';
import { computeCottageCozyScore } from './cottageLayout.ts';
import { computePrestigeSummary } from './prestige.ts';
import type { GameStateData } from './gameState.ts';

const FESTIVE_HATS = new Set<string>([
  'non_la',
  'khan_dong',
  'tet_blossom',
  'star_lantern',
  'santa_cap',
  'pumpkin_mask',
  'reindeer_antlers',
]);

function isConditionMet(state: GameStateData, id: string): boolean {
  switch (id) {
    case 'first_pet':
      return state.stats.totalPets >= 1;
    case 'pet_lover':
      return state.stats.totalPets >= 15;
    case 'first_fish':
      return state.stats.totalFishCaught >= 1;
    case 'angler_10':
      return state.stats.totalFishCaught >= 10;
    case 'fishdex_5':
      return Object.keys(state.fishDex).length >= 5;
    case 'legend_catch':
      return (state.fishDex['golden_sardine']?.caughtCount ?? 0) >= 1;
    case 'fashion_cat':
      return (
        state.ownedHats.length > 2 ||
        state.ownedWeapons.length > 2 ||
        state.ownedTrails.length > 1
      );
    case 'full_squad':
      return state.ownedCats.length >= 3;
    case 'first_win':
      return state.clearedStages.length >= 1;
    case 'baron_slayer':
      return state.stats.bossBaronDefeated;
    case 'well_fed':
      return Object.values(state.cats).some((c) => c.level >= 2);
    case 'grass_hopper':
      return state.stats.totalGrassRustles >= 40;
    case 'cozy_decorator':
      return state.ownedDecor.length >= 3;
    case 'decor_cozy':
      return state.ownedDecor.length >= 2 && state.placedDecor.length >= 1;
    case 'grass_explorer':
      return state.stats.totalGrassSecrets >= 3;
    case 'grass_hunter':
      return state.stats.totalGrassSecrets >= 5;
    case 'firefly_ace':
      return state.stats.bestFireflyScore >= 18;
    case 'master_angler':
      return Object.keys(state.fishDex).length >= 14;
    case 'shiny_hunter':
      return state.stats.totalShinyCaught >= 1;
    case 'treasure_diver':
      return state.stats.totalTreasuresOpened >= 1;
    case 'slime_buster':
      return (state.stats.defeatedBosses ?? []).includes('king_slime') || state.clearedStages.includes('ch2_3');
    case 'crown_reclaimed':
      return (state.stats.defeatedBosses ?? []).includes('emperor_seagull') || state.clearedStages.includes('ch5_3');
    case 'endless_survivor':
      return (state.stats.bestEndlessWave ?? 0) >= 6;
    case 'master_chef':
      return (state.stats.perfectBentosCooked ?? 0) >= 1;
    case 'wardrobe_royalty': {
      const h = state.ownedHats.filter((x) => x !== 'none').length;
      const w = state.ownedWeapons.filter((x) => x !== 'none').length;
      const tr = state.ownedTrails.filter((x) => x !== 'none').length;
      return h + w + tr >= 8;
    }
    case 'lily_hopper':
      return (state.stats.lilyHopCrossings ?? 0) >= 1;
    case 'golden_frog_ace':
      return (state.stats.bestLilyHopScore ?? 0) >= 350;
    case 'magma_cracker':
      return (state.stats.defeatedBosses ?? []).includes('magma_tortoise') || state.clearedStages.includes('ch6_3');
    case 'frost_thawer':
      return (state.stats.defeatedBosses ?? []).includes('yeti_penguin') || state.clearedStages.includes('ch7_3');
    case 'star_scholar':
      return (state.stats.defeatedBosses ?? []).includes('astral_owl') || state.clearedStages.includes('ch8_3');
    case 'reef_gourmet':
      return (state.stats.defeatedBosses ?? []).includes('kraken_chef') || state.clearedStages.includes('ch9_3');
    case 'sky_champion':
      return (state.stats.defeatedBosses ?? []).includes('celestial_dragon') || state.clearedStages.includes('ch10_3');
    case 'boss_rush_legend':
      return (state.stats.bestBossRushCleared ?? 0) >= 10;
    case 'fish_master_40':
      return Object.keys(state.fishDex).length >= 30;
    case 'tet_fashionista': {
      const ownedFestive = new Set(state.ownedHats.filter((h) => FESTIVE_HATS.has(h)));
      return ownedFestive.size >= 3;
    }
    case 'season_traveler':
      return (state.stats.seasonsChanged ?? 0) >= 1;
    case 'home_sweet_meow':
      return (state.cottage?.visits ?? 0) >= 1;
    case 'interior_designer':
      return Boolean(
        state.cottage &&
          (computeCottageCozyScore(state.cottage) >= 110 ||
            state.cottage.placedFurniture.length >= 6),
      );
    case 'crystal_delver':
      return Boolean(
        state.cavern && (state.cavern.totalMined >= 5 || state.cavern.deepestFloor >= 3),
      );
    case 'geode_cracker':
      return (state.cavern?.geodesCracked ?? 0) >= 1;
    case 'relic_curator':
      return (state.cavern?.foundRelics?.length ?? 0) >= 4;
    case 'origami_skipper':
      return (state.regatta?.racesCompleted ?? 0) >= 1;
    case 'zen_pruner':
      return (state.bonsai?.bestHarmony ?? 0) >= 85;
    case 'kitten_keeper':
      return (state.nursery?.kittens?.length ?? 0) >= 1;
    case 'festival_host':
      return (state.festivals?.hostedFestivals?.length ?? 0) >= 1;
    case 'memory_keeper':
      return (state.scrapbook?.totalSnapshots ?? 0) >= 1;
    case 'weekly_challenger':
      return (state.weeklyArena?.totalMedals ?? 0) >= 1;
    case 'grand_prestige': {
      const ps = computePrestigeSummary(state);
      return ps.totalStars >= 5 || ps.crowns.totalCrowns >= 1;
    }
    default:
      return false;
  }
}

/**
 * Checks all locked achievements, awards coin rewards, and returns newly unlocked definitions.
 */
export function evaluateAchievements(state: GameStateData): AchievementDef[] {
  const newlyUnlocked: AchievementDef[] = [];
  for (const def of ACHIEVEMENTS) {
    if (state.unlockedAchievements.includes(def.id)) continue;
    if (isConditionMet(state, def.id)) {
      state.unlockedAchievements.push(def.id);
      state.coins += def.rewardCoins;
      newlyUnlocked.push(def);
    }
  }
  return newlyUnlocked;
}
