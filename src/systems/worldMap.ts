import { FISH_CATALOG, type FishingSpotId } from '../data/fish.ts';
import { CHAPTERS, STAGES, type EnemyId } from '../data/stages.ts';
import { SANCTUARY_H, SANCTUARY_W, type GardenZoneId } from './cameraZoom.ts';
import type { FishDexEntry } from './gameState.ts';

export interface SanctuaryLandmarkDef {
  id: string;
  zone: GardenZoneId;
  x: number;
  y: number;
  label: string;
  labelVi: string;
  color: number;
  icon: 'pond' | 'gate' | 'cottage' | 'campfire' | 'arch' | 'well' | 'cave' | 'bridge';
  quickScene?:
    | 'FishingScene'
    | 'BattleScene'
    | 'LilyHopScene'
    | 'GrillScene'
    | 'FireflyScene'
    | 'CottageScene'
    | 'CavernScene'
    | 'RegattaScene'
    | 'BonsaiScene';
}

export const SANCTUARY_LANDMARKS: readonly SanctuaryLandmarkDef[] = [
  { id: 'campfire', zone: 'meadow', x: 222, y: 146, label: 'Campfire', labelVi: 'Lửa Trại', color: 0xff9b42, icon: 'campfire' },
  { id: 'well', zone: 'meadow', x: 152, y: 66, label: 'Well', labelVi: 'Giếng Ước', color: 0x9ce3ff, icon: 'well' },
  { id: 'koi_pond', zone: 'meadow', x: 332, y: 154, label: 'Koi Pond', labelVi: 'Ao Cá Koi', color: 0x4bc2d4, icon: 'pond', quickScene: 'FishingScene' },
  { id: 'castle_gate', zone: 'meadow', x: 438, y: 112, label: 'Castle Rd', labelVi: 'Đường Thành', color: 0xf5c242, icon: 'gate', quickScene: 'BattleScene' },
  { id: 'sakura_arch', zone: 'orchard', x: 642, y: 98, label: 'Blossom Arch', labelVi: 'Cổng Hoa Đào', color: 0xffa8cb, icon: 'arch' },
  { id: 'brook_bridge', zone: 'orchard', x: 752, y: 162, label: 'Cedar Bridge', labelVi: 'Cầu Gỗ', color: 0xd49c5e, icon: 'bridge' },
  { id: 'cat_cottage', zone: 'cottage', x: 204, y: 360, label: 'Cat Cottage', labelVi: 'Nhà Mèo', color: 0xffcf70, icon: 'cottage', quickScene: 'CottageScene' },
  { id: 'cove_pond', zone: 'cove', x: 734, y: 406, label: 'Tide Cove', labelVi: 'Vịnh Thông', color: 0x3ba8bf, icon: 'pond', quickScene: 'FishingScene' },
  { id: 'crystal_arch', zone: 'cove', x: 626, y: 356, label: 'Crystal Cave', labelVi: 'Hang Pha Lê', color: 0xc585ff, icon: 'cave', quickScene: 'CavernScene' },
];

export interface CampaignMapNode {
  chapter: number;
  nx: number; // normalized 0..1 across map canvas width
  ny: number; // normalized 0..1 across map canvas height
  fillHex: number;
  ringHex: number;
  bossId: EnemyId;
  shortTag: string;
  shortTagVi: string;
}

export const CAMPAIGN_MAP_NODES: readonly CampaignMapNode[] = [
  { chapter: 1, nx: 0.08, ny: 0.72, fillHex: 0xc96b4b, ringHex: 0xffd57a, bossId: 'baron_crow', shortTag: 'Gate', shortTagVi: 'Cổng' },
  { chapter: 2, nx: 0.18, ny: 0.34, fillHex: 0x4c8a5e, ringHex: 0xaef0a8, bossId: 'king_slime', shortTag: 'Aqueduct', shortTagVi: 'Cầu Rêu' },
  { chapter: 3, nx: 0.28, ny: 0.74, fillHex: 0x3b789c, ringHex: 0x9ceeff, bossId: 'admiral_crab', shortTag: 'Harbor', shortTagVi: 'Bến Cảng' },
  { chapter: 4, nx: 0.38, ny: 0.30, fillHex: 0xc26c98, ringHex: 0xffcce2, bossId: 'ronin_raccoon', shortTag: 'Sakura', shortTagVi: 'Anh Đào' },
  { chapter: 5, nx: 0.49, ny: 0.68, fillHex: 0xb8842e, ringHex: 0xffe878, bossId: 'emperor_seagull', shortTag: 'Belfry', shortTagVi: 'Tháp Vàng' },
  { chapter: 6, nx: 0.59, ny: 0.28, fillHex: 0xb53c28, ringHex: 0xffa64d, bossId: 'magma_tortoise', shortTag: 'Volcano', shortTagVi: 'Núi Lửa' },
  { chapter: 7, nx: 0.69, ny: 0.74, fillHex: 0x3c8ab5, ringHex: 0xb8f6ff, bossId: 'yeti_penguin', shortTag: 'Glacier', shortTagVi: 'Sông Băng' },
  { chapter: 8, nx: 0.78, ny: 0.30, fillHex: 0x5c469c, ringHex: 0xd6b8ff, bossId: 'astral_owl', shortTag: 'Starlight', shortTagVi: 'Ánh Sao' },
  { chapter: 9, nx: 0.86, ny: 0.72, fillHex: 0x268c82, ringHex: 0x8efae8, bossId: 'kraken_chef', shortTag: 'Coral', shortTagVi: 'San Hô' },
  { chapter: 10, nx: 0.93, ny: 0.26, fillHex: 0xd4a030, ringHex: 0xfff5b0, bossId: 'celestial_dragon', shortTag: 'Sky Palace', shortTagVi: 'Thiên Cung' },
];

export interface ChapterProgress {
  chapter: number;
  name: string;
  nameVi: string;
  clearedCount: number;
  totalCount: number;
  allCleared: boolean;
  bossCleared: boolean;
  firstStageIdx: number;
  stageIndices: number[];
}

export interface FishingSpotProgress {
  spotId: FishingSpotId;
  caughtSpecies: number;
  totalSpecies: number;
  shinySpecies: number;
  complete: boolean;
}

/**
 * Projects a sanctuary world coordinate `(wx, wy)` inside `960x540` onto map pixel rectangle `(mapX, mapY, mapW, mapH)`.
 */
export function projectWorldToMap(
  wx: number,
  wy: number,
  mapX: number,
  mapY: number,
  mapW: number,
  mapH: number,
): { x: number; y: number } {
  const safeX = Number.isFinite(wx) ? Math.max(0, Math.min(SANCTUARY_W, wx)) : 0;
  const safeY = Number.isFinite(wy) ? Math.max(0, Math.min(SANCTUARY_H, wy)) : 0;
  return {
    x: Math.round(mapX + (safeX / SANCTUARY_W) * mapW),
    y: Math.round(mapY + (safeY / SANCTUARY_H) * mapH),
  };
}

/**
 * Converts a click/tap coordinate `(mx, my)` on the Sanctuary map widget back into a safe walkable world coordinate.
 */
export function unprojectMapToWorld(
  mx: number,
  my: number,
  mapX: number,
  mapY: number,
  mapW: number,
  mapH: number,
): { x: number; y: number } {
  const safeW = mapW > 0 ? mapW : 1;
  const safeH = mapH > 0 ? mapH : 1;
  const nx = Math.max(0, Math.min(1, (mx - mapX) / safeW));
  const ny = Math.max(0, Math.min(1, (my - mapY) / safeH));
  return {
    x: Math.round(Math.max(28, Math.min(SANCTUARY_W - 28, nx * SANCTUARY_W))),
    y: Math.round(Math.max(46, Math.min(SANCTUARY_H - 36, ny * SANCTUARY_H))),
  };
}

/**
 * Computes cleared stage counts and indices for a campaign chapter (`1..10`).
 */
export function getChapterProgress(chapter: number, clearedStages: readonly string[]): ChapterProgress {
  const meta = CHAPTERS.find((c) => c.id === chapter) ?? CHAPTERS[0];
  const clearedSet = new Set(clearedStages);
  const stageIndices: number[] = [];
  let clearedCount = 0;
  let bossCleared = false;

  STAGES.forEach((st, idx) => {
    if (st.chapter !== meta.id) return;
    stageIndices.push(idx);
    if (clearedSet.has(st.id)) {
      clearedCount += 1;
      if (st.bossId) bossCleared = true;
    }
  });

  return {
    chapter: meta.id,
    name: meta.name,
    nameVi: meta.nameVi,
    clearedCount,
    totalCount: stageIndices.length,
    allCleared: stageIndices.length > 0 && clearedCount >= stageIndices.length,
    bossCleared,
    firstStageIdx: stageIndices[0] ?? 0,
    stageIndices,
  };
}

/**
 * Returns the first chapter with uncleared stages (`1..CHAPTERS.length`), or `CHAPTERS.length` when all 30 are cleared.
 */
export function getFrontierChapter(clearedStages: readonly string[]): number {
  const clearedSet = new Set(clearedStages);
  for (const ch of CHAPTERS) {
    const chStages = STAGES.filter((s) => s.chapter === ch.id);
    if (chStages.some((s) => !clearedSet.has(s.id))) {
      return ch.id;
    }
  }
  return CHAPTERS[CHAPTERS.length - 1]?.id ?? 1;
}

/**
 * Summarizes caught fish species & golden shinies for a specific fishing biome.
 */
export function getFishingSpotProgress(
  spotId: FishingSpotId,
  fishDex: Readonly<Record<string, FishDexEntry | undefined>>,
): FishingSpotProgress {
  const species = FISH_CATALOG.filter((f) => f.spots.includes(spotId));
  let caughtSpecies = 0;
  let shinySpecies = 0;
  for (const f of species) {
    const entry = fishDex[f.id];
    if (entry && entry.caughtCount > 0) {
      caughtSpecies += 1;
      if (entry.hasShiny) shinySpecies += 1;
    }
  }
  return {
    spotId,
    caughtSpecies,
    totalSpecies: species.length,
    shinySpecies,
    complete: species.length > 0 && caughtSpecies >= species.length,
  };
}
