export type KittenCoatId = 'tuxedo' | 'calico' | 'tabby' | 'cream' | 'siamese' | 'starry_ginger';

export type KittenTraitId =
  | 'lucky_paws'
  | 'nap_aura'
  | 'bubble_chaser'
  | 'sunbeam_scout'
  | 'yarn_acrobat'
  | 'purr_harmony'
  | 'crisp_whiskers'
  | 'star_dreamer';

export interface KittenCoatDef {
  id: KittenCoatId;
  row: number; // 0..5 in kittens_sheet.png (16x16, 4 cols x 6 rows)
  name: string;
  nameVi: string;
  accentHex: number;
  cost: number;
}

export interface KittenTraitDef {
  id: KittenTraitId;
  name: string;
  nameVi: string;
  perkEn: string;
  perkVi: string;
  coinBonusPct?: number;
  bondBonusFlat?: number;
  fishLuckPct?: number;
  cozyBonusFlat?: number;
}

export interface AdoptedKitten {
  id: string;
  name: string;
  nameVi: string;
  coat: KittenCoatId;
  trait: KittenTraitId;
  mentorCatId: string; // breedId of adult cat this kitten playfully trails
  affection: number; // 0..100+
  fedCount: number;
  parents?: [string, string];
}

export interface NurserySaveState {
  kittens: AdoptedKitten[];
  milkBowlsFilled: number;
  totalKittenPets: number;
}

export const MAX_ADOPTED_KITTENS = 6;
export const KITTEN_SHEET_COLS = 4;

export const KITTEN_COATS: readonly KittenCoatDef[] = [
  { id: 'tuxedo', row: 0, name: 'Tuxedo', nameVi: 'Mèo Tuxedo', accentHex: 0x3b4259, cost: 80 },
  { id: 'calico', row: 1, name: 'Calico', nameVi: 'Tam Thể Xinh', accentHex: 0xf29f4b, cost: 95 },
  { id: 'tabby', row: 2, name: 'Mackerel Tabby', nameVi: 'Mướp Vằn', accentHex: 0xc98a42, cost: 85 },
  { id: 'cream', row: 3, name: 'Spotted Cream', nameVi: 'Kem Đốm Ngọt', accentHex: 0xffe0a6, cost: 105 },
  { id: 'siamese', row: 4, name: 'Toasted Tip', nameVi: 'Xiêm Tai Nâu', accentHex: 0x7ec8f2, cost: 120 },
  { id: 'starry_ginger', row: 5, name: 'Starry Ginger', nameVi: 'Cam Đốm Sao', accentHex: 0xffc845, cost: 145 },
];

export const KITTEN_COAT_MAP: Record<KittenCoatId, KittenCoatDef> = Object.fromEntries(
  KITTEN_COATS.map((c) => [c.id, c]),
) as Record<KittenCoatId, KittenCoatDef>;

export const KITTEN_TRAITS: readonly KittenTraitDef[] = [
  { id: 'lucky_paws', name: 'Lucky Paws', nameVi: 'Chân May Mắn', perkEn: '+3% Garden Coins', perkVi: '+3% Vàng Vườn', coinBonusPct: 3 },
  { id: 'nap_aura', name: 'Nap Aura', nameVi: 'Hào Quang Ngủ Ngon', perkEn: '+8 Cottage Cozy', perkVi: '+8 Ấm Cúng Nhà', cozyBonusFlat: 8 },
  { id: 'bubble_chaser', name: 'Bubble Chaser', nameVi: 'Đuổi Bong Bóng', perkEn: '+3% Fish Luck', perkVi: '+3% May Mắn Câu', fishLuckPct: 3 },
  { id: 'sunbeam_scout', name: 'Sunbeam Scout', nameVi: 'Săn Tia Nắng', perkEn: '+1 Pet Bond', perkVi: '+1 Gắn Kết Nựng', bondBonusFlat: 1 },
  { id: 'yarn_acrobat', name: 'Yarn Acrobat', nameVi: 'Xiếc Cuộn Len', perkEn: '+6 Cottage Cozy', perkVi: '+6 Ấm Cúng Nhà', cozyBonusFlat: 6 },
  { id: 'purr_harmony', name: 'Purr Harmony', nameVi: 'Gừ Êm Dịu', perkEn: '+2 Pet Bond', perkVi: '+2 Gắn Kết Nựng', bondBonusFlat: 2 },
  { id: 'crisp_whiskers', name: 'Crisp Whiskers', nameVi: 'Ria Nhạy Bén', perkEn: '+4% Fish Luck', perkVi: '+4% May Mắn Câu', fishLuckPct: 4 },
  { id: 'star_dreamer', name: 'Star Dreamer', nameVi: 'Mơ Ánh Sao', perkEn: '+5% Garden Coins', perkVi: '+5% Vàng Vườn', coinBonusPct: 5 },
];

export const KITTEN_TRAIT_MAP: Record<KittenTraitId, KittenTraitDef> = Object.fromEntries(
  KITTEN_TRAITS.map((t) => [t.id, t]),
) as Record<KittenTraitId, KittenTraitDef>;

export const PRESET_KITTEN_NAMES: readonly { en: string; vi: string }[] = [
  { en: 'Pip', vi: 'Bíp' },
  { en: 'Boba', vi: 'Trân Châu' },
  { en: 'Miso', vi: 'Miso' },
  { en: 'Pudding', vi: 'Bánh Flan' },
  { en: 'Yuzu', vi: 'Quýt Nhỏ' },
  { en: 'Nori', vi: 'Rong Biển' },
  { en: 'Taro', vi: 'Khoai Môn' },
  { en: 'Dango', vi: 'Dango' },
  { en: 'Bean', vi: 'Đậu Nhỏ' },
  { en: 'Pebble', vi: 'Sỏi Con' },
];

const COAT_IDS = new Set<string>(KITTEN_COATS.map((c) => c.id));
const TRAIT_IDS = new Set<string>(KITTEN_TRAITS.map((t) => t.id));

const BREED_COAT_AFFINITY: Record<string, KittenCoatId> = {
  mochi: 'starry_ginger',
  sesame: 'tuxedo',
  matcha: 'tabby',
  cloud: 'cream',
  midnight: 'tuxedo',
  sakura: 'calico',
  cocoa: 'siamese',
  golden: 'starry_ginger',
  tangerine: 'calico',
  jade: 'siamese',
};

/**
 * Returns the exact sprite frame index in `kittens_sheet.png` (4 cols x 6 rows of 16x16).
 */
export function getKittenFrame(coat: KittenCoatId, animCol: 0 | 1 | 2 | 3): number {
  const row = KITTEN_COAT_MAP[coat]?.row ?? 0;
  return row * KITTEN_SHEET_COLS + animCol;
}

/**
 * Deterministically derives a playful inherited coat from two parent cat breed IDs + seed.
 */
export function inheritKittenCoat(parentA: string, parentB: string, seed: number): KittenCoatId {
  const cA = BREED_COAT_AFFINITY[parentA] ?? 'tabby';
  const cB = BREED_COAT_AFFINITY[parentB] ?? 'calico';
  const bucket = Math.abs(Math.floor(seed)) % 10;
  if (bucket < 4) return cA;
  if (bucket < 8) return cB;
  return KITTEN_COATS[Math.abs(Math.floor(seed * 7 + 3)) % KITTEN_COATS.length].id;
}

export function createDefaultNurseryState(): NurserySaveState {
  return {
    kittens: [],
    milkBowlsFilled: 0,
    totalKittenPets: 0,
  };
}

export function sanitizeNurseryState(raw: unknown): NurserySaveState {
  const def = createDefaultNurseryState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;
  const kittens: AdoptedKitten[] = [];
  const seen = new Set<string>();
  if (Array.isArray(r.kittens)) {
    for (const item of r.kittens) {
      if (kittens.length >= MAX_ADOPTED_KITTENS) break;
      if (!item || typeof item !== 'object') continue;
      const k = item as Record<string, unknown>;
      const id = typeof k.id === 'string' && k.id.length > 0 ? k.id : `kit_${kittens.length + 1}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const coat: KittenCoatId =
        typeof k.coat === 'string' && COAT_IDS.has(k.coat) ? (k.coat as KittenCoatId) : 'calico';
      const trait: KittenTraitId =
        typeof k.trait === 'string' && TRAIT_IDS.has(k.trait) ? (k.trait as KittenTraitId) : 'lucky_paws';
      const fallbackName = PRESET_KITTEN_NAMES[kittens.length % PRESET_KITTEN_NAMES.length];
      kittens.push({
        id,
        name: typeof k.name === 'string' && k.name.trim().length > 0 ? k.name.slice(0, 14) : fallbackName.en,
        nameVi: typeof k.nameVi === 'string' && k.nameVi.trim().length > 0 ? k.nameVi.slice(0, 14) : fallbackName.vi,
        coat,
        trait,
        mentorCatId: typeof k.mentorCatId === 'string' && k.mentorCatId.length > 0 ? k.mentorCatId : 'mochi',
        affection: typeof k.affection === 'number' && Number.isFinite(k.affection) && k.affection >= 0 ? Math.floor(k.affection) : 10,
        fedCount: typeof k.fedCount === 'number' && Number.isFinite(k.fedCount) && k.fedCount >= 0 ? Math.floor(k.fedCount) : 0,
        ...(Array.isArray(k.parents) && k.parents.length === 2 && typeof k.parents[0] === 'string' && typeof k.parents[1] === 'string'
          ? { parents: [k.parents[0], k.parents[1]] as [string, string] }
          : {}),
      });
    }
  }
  const nonNeg = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return {
    kittens,
    milkBowlsFilled: nonNeg(r.milkBowlsFilled),
    totalKittenPets: nonNeg(r.totalKittenPets),
  };
}

export function adoptKitten(
  nursery: NurserySaveState,
  coins: number,
  coat: KittenCoatId,
  ownedCats: readonly string[],
  seed = 17,
): { ok: boolean; kitten?: AdoptedKitten; nextCoins: number; reason?: 'full' | 'coins' | 'invalid' } {
  const def = KITTEN_COAT_MAP[coat];
  if (!def) return { ok: false, nextCoins: coins, reason: 'invalid' };
  if (nursery.kittens.length >= MAX_ADOPTED_KITTENS) {
    return { ok: false, nextCoins: coins, reason: 'full' };
  }
  // First adopted kitten enjoys a cozy 50% welcome discount!
  const price = nursery.kittens.length === 0 ? Math.round(def.cost * 0.5) : def.cost;
  if (coins < price) return { ok: false, nextCoins: coins, reason: 'coins' };

  const idx = nursery.kittens.length;
  const preset = PRESET_KITTEN_NAMES[(idx + Math.abs(Math.floor(seed))) % PRESET_KITTEN_NAMES.length];
  const trait = KITTEN_TRAITS[(idx * 3 + Math.abs(Math.floor(seed))) % KITTEN_TRAITS.length].id;
  const mentor = ownedCats[idx % Math.max(1, ownedCats.length)] ?? 'mochi';
  const parents: [string, string] | undefined =
    ownedCats.length >= 2 ? [ownedCats[0], ownedCats[Math.min(ownedCats.length - 1, 1 + (idx % (ownedCats.length - 1)))]] : undefined;

  const kitten: AdoptedKitten = {
    id: `kit_${Date.now().toString(36)}_${idx}_${coat}`,
    name: preset.en,
    nameVi: preset.vi,
    coat,
    trait,
    mentorCatId: mentor,
    affection: 15,
    fedCount: 0,
    ...(parents ? { parents } : {}),
  };
  nursery.kittens.push(kitten);
  return { ok: true, kitten, nextCoins: coins - price };
}

export function petAdoptedKitten(
  nursery: NurserySaveState,
  kittenId: string,
): { ok: boolean; affectionGain: number; coinGift: number } {
  const k = nursery.kittens.find((x) => x.id === kittenId);
  if (!k) return { ok: false, affectionGain: 0, coinGift: 0 };
  k.affection += 6;
  nursery.totalKittenPets += 1;
  return { ok: true, affectionGain: 6, coinGift: 3 };
}

export function feedNurseryMilkBowl(
  nursery: NurserySaveState,
  coins: number,
): { ok: boolean; fedCount: number; nextCoins: number } {
  const cost = 15;
  if (nursery.kittens.length === 0 || coins < cost) {
    return { ok: false, fedCount: 0, nextCoins: coins };
  }
  for (const k of nursery.kittens) {
    k.affection += 10;
    k.fedCount += 1;
  }
  nursery.milkBowlsFilled += 1;
  return { ok: true, fedCount: nursery.kittens.length, nextCoins: coins - cost };
}

export function computeKittenPerks(kittens: readonly AdoptedKitten[]): {
  coinBonusPct: number;
  bondBonusFlat: number;
  fishLuckPct: number;
  cozyBonusFlat: number;
} {
  let coinBonusPct = 0;
  let bondBonusFlat = 0;
  let fishLuckPct = 0;
  let cozyBonusFlat = 0;
  for (const k of kittens) {
    const tr = KITTEN_TRAIT_MAP[k.trait];
    if (!tr) continue;
    coinBonusPct += tr.coinBonusPct ?? 0;
    bondBonusFlat += tr.bondBonusFlat ?? 0;
    fishLuckPct += tr.fishLuckPct ?? 0;
    cozyBonusFlat += tr.cozyBonusFlat ?? 0;
  }
  return { coinBonusPct, bondBonusFlat, fishLuckPct, cozyBonusFlat };
}
