import { HATS, WEAPONS } from '../data/cosmetics.ts';
import { DECOR_CATALOG } from '../data/decor.ts';
import { FISH_CATALOG } from '../data/fish.ts';
import { RELIC_CATALOG } from '../data/relics.ts';
import { STAGES } from '../data/stages.ts';

export type CaptainTitleId =
  | 'meadow_squire'
  | 'sunset_angler'
  | 'crystal_delver'
  | 'cozy_architect'
  | 'catnip_captain'
  | 'sardine_sovereign';

export interface CaptainTitleDef {
  id: CaptainTitleId;
  name: string;
  nameVi: string;
  reqEn: string;
  reqVi: string;
  colorHex: string;
}

export interface CodexCrownStatus {
  fishdex: boolean;
  wardrobe: boolean;
  decor: boolean;
  campaign: boolean;
  relics: boolean;
  totalCrowns: number;
}

export interface PrestigeSummary {
  totalStars: number;
  crowns: CodexCrownStatus;
  unlockedTitles: CaptainTitleId[];
  activeTitle: CaptainTitleDef;
}

export interface PrestigeInspectableState {
  cats: Record<string, { level: number }>;
  ownedRods: readonly string[];
  clearedStages: readonly string[];
  fishDex: Record<string, unknown>;
  ownedHats: readonly string[];
  ownedWeapons: readonly string[];
  ownedDecor: readonly string[];
  cottage?: { placedFurniture: readonly unknown[] };
  cavern?: { foundRelics: readonly string[]; deepestFloor: number };
  stats: { totalFishCaught: number; bestBossRushCleared?: number };
  settings?: { captainTitle?: string };
}

export const CAPTAIN_TITLES: readonly CaptainTitleDef[] = [
  { id: 'meadow_squire', name: 'Meadow Squire', nameVi: 'Hiệp Sĩ Đồng Cỏ', reqEn: 'Starter title', reqVi: 'Danh hiệu khởi đầu', colorHex: '#e6f0c9' },
  { id: 'sunset_angler', name: 'Sunset Angler', nameVi: 'Ngư Ông Hoàng Hôn', reqEn: '12+ Fishdex species', reqVi: '12+ loài trong Sổ Cá', colorHex: '#9ceeff' },
  { id: 'crystal_delver', name: 'Crystal Delver', nameVi: 'Thợ Mỏ Pha Lê', reqEn: 'Cavern Floor 4+ or 4 relics', reqVi: 'Tầng 4+ Hang hoặc 4 cổ vật', colorHex: '#dbb0ff' },
  { id: 'cozy_architect', name: 'Cozy Architect', nameVi: 'Kiến Trúc Sư Ấm', reqEn: '6+ cottage props or 8+ decor', reqVi: '6+ nội thất hoặc 8+ trang trí', colorHex: '#ffcf86' },
  { id: 'catnip_captain', name: 'Catnip Legend', nameVi: 'Huyền Thoại Cỏ Mèo', reqEn: 'Clear 15+ stages', reqVi: 'Vượt 15+ màn chiến dịch', colorHex: '#ffb5ce' },
  { id: 'sardine_sovereign', name: 'Sardine Sovereign', nameVi: 'Chí Tôn Cá Mòi', reqEn: '30 stages or 2+ Codex Crowns', reqVi: 'Đủ 30 màn hoặc 2+ Vương Miện', colorHex: '#ffe466' },
];

export const CAPTAIN_TITLE_MAP: Record<CaptainTitleId, CaptainTitleDef> = Object.fromEntries(
  CAPTAIN_TITLES.map((t) => [t.id, t]),
) as Record<CaptainTitleId, CaptainTitleDef>;

/**
 * Computes 0..5 Mastery Prestige stars for a cat based on level without wiping progress.
 */
export function getCatPrestigeStars(level: number): number {
  if (!Number.isFinite(level) || level < 5) return 0;
  return Math.min(5, Math.floor((level - 2) / 3));
}

export function formatStars(count: number): string {
  const n = Math.max(0, Math.min(5, Math.floor(count)));
  return n === 0 ? '' : '★'.repeat(n);
}

export function computePrestigeSummary(state: PrestigeInspectableState): PrestigeSummary {
  const fishCount = Object.keys(state.fishDex).length;
  const nonNoneHats = state.ownedHats.filter((h) => h !== 'none').length;
  const nonNoneWeapons = state.ownedWeapons.filter((w) => w !== 'none').length;
  const totalHats = HATS.filter((h) => h.id !== 'none').length;
  const totalWeapons = WEAPONS.filter((w) => w.id !== 'none').length;
  const clearedCount = new Set(state.clearedStages).size;
  const relicCount = state.cavern?.foundRelics.length ?? 0;

  const fishdex = fishCount >= FISH_CATALOG.length;
  const wardrobe = nonNoneHats >= totalHats && nonNoneWeapons >= totalWeapons;
  const decor = state.ownedDecor.length >= DECOR_CATALOG.length;
  const campaign = clearedCount >= STAGES.length;
  const relics = relicCount >= RELIC_CATALOG.length;
  const totalCrowns =
    (fishdex ? 1 : 0) +
    (wardrobe ? 1 : 0) +
    (decor ? 1 : 0) +
    (campaign ? 1 : 0) +
    (relics ? 1 : 0);

  let catStars = 0;
  for (const c of Object.values(state.cats)) {
    catStars += getCatPrestigeStars(c.level);
  }
  const rodStars = Math.min(5, Math.max(0, state.ownedRods.length - 1));
  const chapterStars = Math.min(5, Math.floor(clearedCount / 6));
  const totalStars = catStars + rodStars + chapterStars;

  const unlockedTitles: CaptainTitleId[] = ['meadow_squire'];
  if (fishCount >= 12) unlockedTitles.push('sunset_angler');
  if ((state.cavern?.deepestFloor ?? 1) >= 4 || relicCount >= 4) unlockedTitles.push('crystal_delver');
  if ((state.cottage?.placedFurniture.length ?? 0) >= 6 || state.ownedDecor.length >= 8) {
    unlockedTitles.push('cozy_architect');
  }
  if (clearedCount >= 15) unlockedTitles.push('catnip_captain');
  if (campaign || totalCrowns >= 2) unlockedTitles.push('sardine_sovereign');

  const chosen = state.settings?.captainTitle as CaptainTitleId | undefined;
  const activeId: CaptainTitleId =
    chosen && unlockedTitles.includes(chosen) ? chosen : unlockedTitles[unlockedTitles.length - 1];

  return {
    totalStars,
    crowns: { fishdex, wardrobe, decor, campaign, relics, totalCrowns },
    unlockedTitles,
    activeTitle: CAPTAIN_TITLE_MAP[activeId],
  };
}
