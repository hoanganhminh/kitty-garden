export type FishRarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export type FishingSpotId = 'pond' | 'harbor' | 'sakura';

export interface FishDef {
  id: string;
  name: string;
  nameVi: string;
  frame: number; // col index 0..11 in fish_sheet.png
  rarity: FishRarity;
  spots: readonly FishingSpotId[];
  minWeight: number; // kg
  maxWeight: number;
  sellValue: number;
  xpValue: number;
  pullStrength: number; // 0.3..1.25 difficulty for tension mini-game
  depthMin: number; // normalized 0..1 inside underwater zone
  depthMax: number;
  speed: number;
  colorHex: string;
  flavor: string;
  flavorVi: string;
}

export interface FishingSpotDef {
  id: FishingSpotId;
  name: string;
  nameVi: string;
  skyPreset: 'sunset' | 'day' | 'sakura';
  waterColors: [number, number, number, number]; // foam, shallow, mid, deep
  unlockCost: number;
  description: string;
}

export const FISHING_SPOTS: readonly FishingSpotDef[] = [
  {
    id: 'harbor',
    name: 'Sunset Cove',
    nameVi: 'Vịnh Hoàng Hôn',
    skyPreset: 'sunset',
    waterColors: [0xeaf5ee, 0x62abb2, 0x2f7688, 0x16394a],
    unlockCost: 0,
    description: 'Golden-pink dithered horizon packed with sardines and flocking birds.',
  },
  {
    id: 'pond',
    name: 'Willow Pond',
    nameVi: 'Ao Liễu Xanh',
    skyPreset: 'day',
    waterColors: [0xe6f4ec, 0x56a39a, 0x2a6c6d, 0x153b40],
    unlockCost: 0,
    description: 'Calm woodland water sheltering plump carp and prized calico koi.',
  },
  {
    id: 'sakura',
    name: 'Sakura Brook',
    nameVi: 'Suối Hoa Đào',
    skyPreset: 'sakura',
    waterColors: [0xfff0f5, 0x6baec7, 0x3b729c, 0x1e365c],
    unlockCost: 90,
    description: 'Blossom-dusted twilight stream hiding glowing lanternfish & treasures.',
  },
];

export const FISH_CATALOG: readonly FishDef[] = [
  { id: 'minnow', name: 'Silver Minnow', nameVi: 'Cá Lòng Tong', frame: 0, rarity: 'common', spots: ['pond', 'harbor', 'sakura'], minWeight: 0.1, maxWeight: 0.4, sellValue: 8, xpValue: 10, pullStrength: 0.34, depthMin: 0.12, depthMax: 0.45, speed: 34, colorHex: '#b8d0d8', flavor: 'Tiny bite-sized appetizer.', flavorVi: 'Món khai vị bé xíu, nuốt cái rột là hết.' },
  { id: 'sardine', name: 'Sunset Sardine', nameVi: 'Cá Mòi Hoàng Hôn', frame: 1, rarity: 'common', spots: ['harbor'], minWeight: 0.2, maxWeight: 0.6, sellValue: 12, xpValue: 14, pullStrength: 0.40, depthMin: 0.15, depthMax: 0.58, speed: 42, colorHex: '#89b7c7', flavor: 'Travels in glittering schools. Mochi’s favorite!', flavorVi: 'Bơi thành từng đàn lấp lánh. Món khoái khẩu số một của Mochi!' },
  { id: 'carp', name: 'Mossy Carp', nameVi: 'Cá Chép Rêu', frame: 2, rarity: 'common', spots: ['pond'], minWeight: 0.8, maxWeight: 2.5, sellValue: 14, xpValue: 16, pullStrength: 0.44, depthMin: 0.35, depthMax: 0.78, speed: 28, colorHex: '#b8945e', flavor: 'Chubby, sleepy, loves lily pad shade.', flavorVi: 'Mũm mĩm, hay buồn ngủ, mê tít bóng râm dưới lá sen.' },
  { id: 'perch', name: 'Stripe Perch', nameVi: 'Cá Rô Sọc', frame: 3, rarity: 'common', spots: ['pond', 'sakura'], minWeight: 0.4, maxWeight: 1.4, sellValue: 15, xpValue: 16, pullStrength: 0.46, depthMin: 0.25, depthMax: 0.65, speed: 33, colorHex: '#7da663', flavor: 'Always wears neat vertical stripes.', flavorVi: 'Lúc nào cũng diện áo kẻ sọc chỉn chu như đi họp.' },
  { id: 'trout', name: 'Brook Trout', nameVi: 'Cá Hồi Suối', frame: 4, rarity: 'uncommon', spots: ['pond', 'sakura'], minWeight: 1.0, maxWeight: 3.2, sellValue: 24, xpValue: 26, pullStrength: 0.58, depthMin: 0.28, depthMax: 0.72, speed: 44, colorHex: '#5fa39d', flavor: 'Sprightly jumper with sunset speckles.', flavorVi: 'Nhảy tung tăng cực khỏe, trên mình lấm tấm đốm hoàng hôn.' },
  { id: 'salmon', name: 'Autumn Salmon', nameVi: 'Cá Hồi Thu', frame: 5, rarity: 'uncommon', spots: ['harbor', 'sakura'], minWeight: 2.0, maxWeight: 5.5, sellValue: 30, xpValue: 32, pullStrength: 0.66, depthMin: 0.38, depthMax: 0.82, speed: 48, colorHex: '#e38176', flavor: 'Rich pink fillets worthy of a knight.', flavorVi: 'Thớ thịt hồng béo ngậy, xứng tầm thực đơn hiệp sĩ.' },
  { id: 'puffer', name: 'Grumpy Puffer', nameVi: 'Cá Nóc Quạu', frame: 6, rarity: 'uncommon', spots: ['harbor'], minWeight: 0.6, maxWeight: 1.9, sellValue: 28, xpValue: 28, pullStrength: 0.62, depthMin: 0.42, depthMax: 0.80, speed: 26, colorHex: '#ebd070', flavor: 'Puffs up dramatically when booped.', flavorVi: 'Mới chọc nhẹ một cái đã phồng má dỗi cả thế giới.' },
  { id: 'cherry_shrimp', name: 'Sakura Prawn', nameVi: 'Tôm Hoa Đào', frame: 9, rarity: 'uncommon', spots: ['sakura'], minWeight: 0.1, maxWeight: 0.5, sellValue: 32, xpValue: 30, pullStrength: 0.54, depthMin: 0.55, depthMax: 0.88, speed: 36, colorHex: '#f598b5', flavor: 'Smells faintly sweet like spring blossoms.', flavorVi: 'Thơm ngọt dịu nhẹ tựa cánh hoa đào đầu xuân.' },
  { id: 'koi', name: 'Imperial Koi', nameVi: 'Cá Koi Hoàng Gia', frame: 7, rarity: 'rare', spots: ['pond', 'sakura'], minWeight: 2.4, maxWeight: 6.2, sellValue: 55, xpValue: 55, pullStrength: 0.80, depthMin: 0.45, depthMax: 0.86, speed: 35, colorHex: '#f46a45', flavor: 'Believed to bless gardens with cozy naps.', flavorVi: 'Tương truyền mang lại phước lành cho những giấc ngủ trưa cực êm.' },
  { id: 'tuna', name: 'Bluefin Tuna', nameVi: 'Cá Ngừ Đại Dương', frame: 8, rarity: 'rare', spots: ['harbor'], minWeight: 8.0, maxWeight: 22.0, sellValue: 68, xpValue: 65, pullStrength: 0.90, depthMin: 0.55, depthMax: 0.90, speed: 56, colorHex: '#4b7ca8', flavor: 'Heavier than three Mochi knights stacked up!', flavorVi: 'Nặng hơn cả ba hiệp sĩ Mochi chồng lên nhau!' },
  { id: 'lanternfish', name: 'Starlight Lantern', nameVi: 'Cá Đèn Lồng Sao', frame: 10, rarity: 'rare', spots: ['sakura'], minWeight: 0.9, maxWeight: 2.8, sellValue: 75, xpValue: 70, pullStrength: 0.86, depthMin: 0.62, depthMax: 0.92, speed: 40, colorHex: '#7ef2ff', flavor: 'Its tiny bulb glows like a sunken firefly.', flavorVi: 'Chiếc đèn nhỏ phát sáng hệt như chú đom đóm lạc dưới đáy suối.' },
  { id: 'golden_sardine', name: 'Golden Sardine', nameVi: 'Cá Mòi Hoàng Kim', frame: 11, rarity: 'legendary', spots: ['pond', 'harbor', 'sakura'], minWeight: 1.2, maxWeight: 3.0, sellValue: 160, xpValue: 140, pullStrength: 1.05, depthMin: 0.65, depthMax: 0.92, speed: 58, colorHex: '#ffd74a', flavor: 'A shimmering cousin of the stolen Crown!', flavorVi: 'Họ hàng lấp lánh của chiếc Vương Miện bị trộm mất!' },
];

export const FISH_MAP = Object.fromEntries(FISH_CATALOG.map((f) => [f.id, f])) as Record<string, FishDef>;

export const RARITY_COLOR: Record<FishRarity, string> = {
  common: '#d7e3e8',
  uncommon: '#82d173',
  rare: '#6ec3ff',
  legendary: '#ffd54a',
};
