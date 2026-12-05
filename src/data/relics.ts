export type OreId = 'quartz' | 'jade' | 'amethyst' | 'stargold';
export type PickaxeId = 'copper' | 'jade' | 'amethyst' | 'starlight';
export type RelicRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type RelicPerkKind =
  | 'coinPct'
  | 'fishLuckPct'
  | 'battleAtkPct'
  | 'mineYieldPct'
  | 'staminaFlat';

export type RelicId =
  | 'sardine_fossil'
  | 'brass_compass'
  | 'jade_seal'
  | 'singing_quartz'
  | 'amber_paw'
  | 'star_bell'
  | 'mole_teacup'
  | 'coral_crown'
  | 'lantern_core'
  | 'moon_mirror'
  | 'moss_idol'
  | 'golden_yarn';

export interface OreDef {
  id: OreId;
  frame: number; // 0..3 in cavern_sheet.png (32x32, 8x3)
  name: string;
  nameVi: string;
  valueCoins: number;
  colorHex: number;
  accentHex: string;
  minDepth: number;
  baseHp: number;
}

export interface PickaxeDef {
  id: PickaxeId;
  frame: number; // 8..11 in cavern_sheet.png (32x32, 8x3)
  name: string;
  nameVi: string;
  desc: string;
  descVi: string;
  cost: number;
  power: number;
  sweetBonus: number; // extra half-width for perfect timing band
  staminaBonus: number;
  relicBonus: number; // flat bonus to relic discovery probability
}

export interface RelicDef {
  id: RelicId;
  frame: number; // 12..23 in cavern_sheet.png (32x32, 8x3)
  name: string;
  nameVi: string;
  lore: string;
  loreVi: string;
  rarity: RelicRarity;
  minDepth: number;
  perkKind: RelicPerkKind;
  perkValue: number;
  perkLabel: string;
  perkLabelVi: string;
}

export interface StackedRelicPerks {
  coinPct: number;
  fishLuckPct: number;
  battleAtkPct: number;
  mineYieldPct: number;
  staminaFlat: number;
}

export const CAVERN_PROP_FRAME = {
  quartz: 0,
  jade: 1,
  amethyst: 2,
  stargold: 3,
  geode: 4,
  spring: 5,
  mole: 6,
  frog: 7,
} as const;

export const ORE_DEFS: readonly OreDef[] = [
  {
    id: 'quartz',
    frame: 0,
    name: 'Ice Quartz',
    nameVi: 'Thạch Anh Băng',
    valueCoins: 10,
    colorHex: 0xbfe9ff,
    accentHex: '#cfefff',
    minDepth: 1,
    baseHp: 2,
  },
  {
    id: 'jade',
    frame: 1,
    name: 'Moss Jade',
    nameVi: 'Ngọc Bích Rêu',
    valueCoins: 18,
    colorHex: 0x5be39d,
    accentHex: '#84f2b8',
    minDepth: 1,
    baseHp: 3,
  },
  {
    id: 'amethyst',
    frame: 2,
    name: 'Amethyst',
    nameVi: 'Thạch Anh Tím',
    valueCoins: 30,
    colorHex: 0xc585ff,
    accentHex: '#dbb0ff',
    minDepth: 2,
    baseHp: 4,
  },
  {
    id: 'stargold',
    frame: 3,
    name: 'Star-Gold',
    nameVi: 'Vàng Ánh Sao',
    valueCoins: 52,
    colorHex: 0xffd54a,
    accentHex: '#ffe680',
    minDepth: 4,
    baseHp: 6,
  },
];

export const ORE_MAP: Record<OreId, OreDef> = Object.fromEntries(
  ORE_DEFS.map((o) => [o.id, o]),
) as Record<OreId, OreDef>;

export const PICKAXE_DEFS: readonly PickaxeDef[] = [
  {
    id: 'copper',
    frame: 8,
    name: 'Copper Pick',
    nameVi: 'Cuốc Đồng Ấm',
    desc: 'Sturdy starter pickaxe handed down by Grandpa Biscuit.',
    descVi: 'Chiếc cuốc đồng bền bỉ của Ông Nội Bánh Quy.',
    cost: 0,
    power: 1,
    sweetBonus: 0,
    staminaBonus: 0,
    relicBonus: 0,
  },
  {
    id: 'jade',
    frame: 9,
    name: 'Moss-Jade Pick',
    nameVi: 'Cuốc Ngọc Bích',
    desc: 'Hums lightly near buried jade & widens the gold ring.',
    descVi: 'Rung khẽ gần mỏ ngọc và mở rộng vòng đánh chuẩn.',
    cost: 120,
    power: 1.6,
    sweetBonus: 0.03,
    staminaBonus: 12,
    relicBonus: 0.04,
  },
  {
    id: 'amethyst',
    frame: 10,
    name: 'Amethyst Pick',
    nameVi: 'Cuốc Thạch Tím',
    desc: 'Twin crystal spikes shatter thick geodes in one snap.',
    descVi: 'Mũi pha lê đôi bổ đôi đá geode chỉ trong chớp mắt.',
    cost: 280,
    power: 2.4,
    sweetBonus: 0.05,
    staminaBonus: 24,
    relicBonus: 0.08,
  },
  {
    id: 'starlight',
    frame: 11,
    name: 'Starlight Pick',
    nameVi: 'Cuốc Ánh Sao',
    desc: 'Forged from fallen star-gold. Rings like a cozy chime!',
    descVi: 'Rèn từ vàng sao rơi. Vang lên như chuông gió êm dịu!',
    cost: 520,
    power: 3.5,
    sweetBonus: 0.075,
    staminaBonus: 40,
    relicBonus: 0.14,
  },
];

export const PICKAXE_MAP: Record<PickaxeId, PickaxeDef> = Object.fromEntries(
  PICKAXE_DEFS.map((p) => [p.id, p]),
) as Record<PickaxeId, PickaxeDef>;

export const RELIC_CATALOG: readonly RelicDef[] = [
  {
    id: 'sardine_fossil',
    frame: 12,
    name: 'Sardine Fossil',
    nameVi: 'Hóa Thạch Cá Mòi',
    lore: 'Even prehistoric kittens adored crunchy lunch snacks.',
    loreVi: 'Ngay cả mèo tiền sử cũng mê món cá mòi giòn rụm.',
    rarity: 'common',
    minDepth: 1,
    perkKind: 'fishLuckPct',
    perkValue: 4,
    perkLabel: '+4% Fish Luck',
    perkLabelVi: '+4% May Mắn Câu',
  },
  {
    id: 'brass_compass',
    frame: 13,
    name: 'Brass Compass',
    nameVi: 'La Bàn Tai Mèo',
    lore: 'Points relentlessly toward the sunniest nap spot.',
    loreVi: 'Kim lúc nào cũng chỉ thẳng tới chỗ ngủ trưa nhiều nắng.',
    rarity: 'common',
    minDepth: 1,
    perkKind: 'staminaFlat',
    perkValue: 6,
    perkLabel: '+6 Cavern Stamina',
    perkLabelVi: '+6 Thể Lực Hang',
  },
  {
    id: 'jade_seal',
    frame: 14,
    name: 'Koi Jade Seal',
    nameVi: 'Ấn Ngọc Cá Koi',
    lore: 'Stamped onto royal dinner invites 400 years ago.',
    loreVi: 'Từng dùng đóng dấu thiệp mời tiệc cá 400 năm trước.',
    rarity: 'rare',
    minDepth: 1,
    perkKind: 'coinPct',
    perkValue: 5,
    perkLabel: '+5% Coin Bonus',
    perkLabelVi: '+5% Vàng Thưởng',
  },
  {
    id: 'singing_quartz',
    frame: 15,
    name: 'Singing Quartz',
    nameVi: 'Pha Lê Ngân Nga',
    lore: 'Purrs in C-major whenever you tap it with a spoon.',
    loreVi: 'Phát tiếng gừ cung Đô trưởng mỗi khi gõ nhẹ thìa vào.',
    rarity: 'common',
    minDepth: 1,
    perkKind: 'mineYieldPct',
    perkValue: 8,
    perkLabel: '+8% Ore Value',
    perkLabelVi: '+8% Giá Quặng',
  },
  {
    id: 'amber_paw',
    frame: 16,
    name: 'Amber Paw Gem',
    nameVi: 'Hổ Phách Dấu Chân',
    lore: 'A mischievous ancient tabby stepped in warm pine sap.',
    loreVi: 'Một bé mèo mướp cổ đại từng giẫm nhầm nhựa thông ấm.',
    rarity: 'rare',
    minDepth: 2,
    perkKind: 'battleAtkPct',
    perkValue: 4,
    perkLabel: '+4% Squad ATK',
    perkLabelVi: '+4% Công Đội Mèo',
  },
  {
    id: 'star_bell',
    frame: 17,
    name: 'Astral Bell',
    nameVi: 'Chuông Cổ Ánh Sao',
    lore: 'Only rings when someone opens a fresh sardine tin.',
    loreVi: 'Chỉ rung leng keng khi có người khui hộp cá mòi mới.',
    rarity: 'epic',
    minDepth: 3,
    perkKind: 'battleAtkPct',
    perkValue: 6,
    perkLabel: '+6% Squad ATK',
    perkLabelVi: '+6% Công Đội Mèo',
  },
  {
    id: 'mole_teacup',
    frame: 18,
    name: 'Mole Teacup',
    nameVi: 'Tách Trà Chuột Chũi',
    lore: 'Signed politely: "Please brew chamomile, thank you."',
    loreVi: 'Đề chữ lịch sự: "Xin pha trà hoa cúc ấm, cảm ơn!"',
    rarity: 'common',
    minDepth: 2,
    perkKind: 'staminaFlat',
    perkValue: 8,
    perkLabel: '+8 Cavern Stamina',
    perkLabelVi: '+8 Thể Lực Hang',
  },
  {
    id: 'coral_crown',
    frame: 19,
    name: 'Mini Coral Crown',
    nameVi: 'Vương Miện San Hô',
    lore: 'Proves Pine Cove once rested beneath a tropical lagoon.',
    loreVi: 'Bằng chứng Vịnh Thông xưa kia từng là đầm san hô.',
    rarity: 'rare',
    minDepth: 2,
    perkKind: 'fishLuckPct',
    perkValue: 6,
    perkLabel: '+6% Fish Luck',
    perkLabelVi: '+6% May Mắn Câu',
  },
  {
    id: 'lantern_core',
    frame: 20,
    name: 'Lantern Core',
    nameVi: 'Lõi Đèn Đom Đóm',
    lore: 'Warm golden light that never burns sleepy whiskers.',
    loreVi: 'Ánh sáng vàng dịu không bao giờ làm nóng ria mèo.',
    rarity: 'epic',
    minDepth: 3,
    perkKind: 'mineYieldPct',
    perkValue: 12,
    perkLabel: '+12% Ore Value',
    perkLabelVi: '+12% Giá Quặng',
  },
  {
    id: 'moon_mirror',
    frame: 21,
    name: 'Moon-Moth Mirror',
    nameVi: 'Gương Bướm Trăng',
    lore: 'Whispers that you are indeed the fluffiest captain.',
    loreVi: 'Khẽ khen bạn chính là đội trưởng mèo xù lông nhất.',
    rarity: 'epic',
    minDepth: 4,
    perkKind: 'coinPct',
    perkValue: 8,
    perkLabel: '+8% Coin Bonus',
    perkLabelVi: '+8% Vàng Thưởng',
  },
  {
    id: 'moss_idol',
    frame: 22,
    name: 'Mossy Neko Idol',
    nameVi: 'Tượng Mèo Thần Rêu',
    lore: 'Waves its little stone paw for extra garden treasures.',
    loreVi: 'Vẫy bàn chân đá nhỏ xíu gọi thêm kho báu cho vườn.',
    rarity: 'legendary',
    minDepth: 4,
    perkKind: 'coinPct',
    perkValue: 10,
    perkLabel: '+10% Coin Bonus',
    perkLabelVi: '+10% Vàng Thưởng',
  },
  {
    id: 'golden_yarn',
    frame: 23,
    name: 'Golden Yarn Spool',
    nameVi: 'Cuộn Len Hoàng Kim',
    lore: 'Legend says unwinding it leads straight to a cozy bed.',
    loreVi: 'Truyền thuyết kể lần theo sợi len sẽ tới chiếc giường êm.',
    rarity: 'legendary',
    minDepth: 5,
    perkKind: 'battleAtkPct',
    perkValue: 8,
    perkLabel: '+8% Squad ATK',
    perkLabelVi: '+8% Công Đội Mèo',
  },
];

export const RELIC_MAP: Record<RelicId, RelicDef> = Object.fromEntries(
  RELIC_CATALOG.map((r) => [r.id, r]),
) as Record<RelicId, RelicDef>;

/**
 * Computes softly stacked passive sanctuary perks from collected Museum Relics.
 */
export function computeRelicPerks(foundRelics: readonly string[]): StackedRelicPerks {
  const seen = new Set<string>();
  const out: StackedRelicPerks = {
    coinPct: 0,
    fishLuckPct: 0,
    battleAtkPct: 0,
    mineYieldPct: 0,
    staminaFlat: 0,
  };
  for (const id of foundRelics) {
    if (seen.has(id)) continue;
    const def = RELIC_MAP[id as RelicId];
    if (!def) continue;
    seen.add(id);
    out[def.perkKind] += def.perkValue;
  }
  return out;
}
