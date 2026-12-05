export type FishRarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export type FishingSpotId = 'pond' | 'harbor' | 'sakura' | 'lagoon' | 'moat' | 'reef' | 'glacier' | 'volcano';
export type RodId = 'bamboo' | 'oak' | 'coral' | 'starlight' | 'golden';
export type BaitId = 'none' | 'worm' | 'shrimp' | 'royal';

export interface FishDef {
  id: string;
  name: string;
  nameVi: string;
  sheet?: 'fish_sheet' | 'fish_sheet_2' | 'fish_sheet_3'; // defaults to 'fish_sheet'
  frame: number; // col index in sheet (0..11 or 0..15)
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
  skyPreset: 'sunset' | 'day' | 'sakura' | 'night' | 'dusk' | 'coral' | 'aurora' | 'volcano';
  waterColors: [number, number, number, number]; // foam, shallow, mid, deep
  unlockCost: number;
  description: string;
}

export interface RodDef {
  id: RodId;
  name: string;
  nameVi: string;
  cost: number;
  barBonus: number;
  luckBonus: number;
  reelSpeedMult: number;
  colorHex: string;
  flavor: string;
  flavorVi: string;
}

export interface BaitDef {
  id: BaitId;
  name: string;
  nameVi: string;
  packCost: number;
  packQty: number;
  waitMult: number;
  luckBonus: number;
  shinyBonus: number;
  chestBonus: number;
  colorHex: string;
  flavor: string;
  flavorVi: string;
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
  {
    id: 'lagoon',
    name: 'Moonlit Lagoon',
    nameVi: 'Đầm Ánh Trăng',
    skyPreset: 'night',
    waterColors: [0xdcf7ff, 0x3b78a8, 0x1d4770, 0x0d1e38],
    unlockCost: 160,
    description: 'Silver-lit cove shimmering with moon jellies, gliding rays & deep secrets.',
  },
  {
    id: 'moat',
    name: 'Castle Moat',
    nameVi: 'Hào Lâu Đài',
    skyPreset: 'dusk',
    waterColors: [0xf2e4ee, 0x5c7d82, 0x324b57, 0x182530],
    unlockCost: 240,
    description: 'Ancient stone waters beneath Sunset Castle guarding legends & chests.',
  },
  {
    id: 'reef',
    name: 'Coral Reef',
    nameVi: 'San Hô',
    skyPreset: 'coral',
    waterColors: [0xe6fffa, 0x3bc2b8, 0x1a878a, 0x0c4252],
    unlockCost: 320,
    description: 'Sunlit turquoise shallows teeming with radiant reef fish & pearls.',
  },
  {
    id: 'glacier',
    name: 'Glacier Fjord',
    nameVi: 'Vịnh Băng',
    skyPreset: 'aurora',
    waterColors: [0xe8fbff, 0x5da8cc, 0x2a5f8a, 0x102542],
    unlockCost: 460,
    description: 'Starry aurora waters home to chilled char, narwhal pups & crystal rays.',
  },
  {
    id: 'volcano',
    name: 'Lava Spring',
    nameVi: 'Suối Nóng',
    skyPreset: 'volcano',
    waterColors: [0xfff0d4, 0xd46a44, 0x87302c, 0x3b1219],
    unlockCost: 620,
    description: 'Crimson-gold geothermal caldera steaming with fiery embers & phoenix koi.',
  },
];

export const FISH_CATALOG: readonly FishDef[] = [
  // Classic 12 species (fish_sheet)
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
  // 12 expansion species (fish_sheet_2)
  { id: 'clownfish', name: 'Clownfish', nameVi: 'Cá Hề', sheet: 'fish_sheet_2', frame: 0, rarity: 'common', spots: ['harbor', 'lagoon'], minWeight: 0.1, maxWeight: 0.4, sellValue: 16, xpValue: 16, pullStrength: 0.42, depthMin: 0.14, depthMax: 0.52, speed: 40, colorHex: '#ff8243', flavor: 'Tells terrible reef jokes. Mochi still laughs.', flavorVi: 'Kể chuyện cười nhạt thếch ngoài rạn san hô, vậy mà Mochi vẫn khoái.' },
  { id: 'seahorse', name: 'Coral Seahorse', nameVi: 'Cá Ngựa San Hô', sheet: 'fish_sheet_2', frame: 1, rarity: 'uncommon', spots: ['harbor', 'sakura'], minWeight: 0.05, maxWeight: 0.25, sellValue: 34, xpValue: 32, pullStrength: 0.56, depthMin: 0.34, depthMax: 0.74, speed: 24, colorHex: '#f7b267', flavor: 'Too tiny to ride into battle, sadly.', flavorVi: 'Bé xíu nên tiếc là không cưỡi ra trận đánh quạ được.' },
  { id: 'jellyfish', name: 'Moon Jelly', nameVi: 'Sứa Ánh Trăng', sheet: 'fish_sheet_2', frame: 2, rarity: 'uncommon', spots: ['lagoon'], minWeight: 0.3, maxWeight: 1.2, sellValue: 38, xpValue: 36, pullStrength: 0.60, depthMin: 0.22, depthMax: 0.68, speed: 22, colorHex: '#d5a6ff', flavor: 'Wobbly floating umbrella. Do not boop the fringe!', flavorVi: 'Chiếc ô núng nính phát sáng. Cấm lấy đệm thịt chọc tua nhé!' },
  { id: 'blue_tang', name: 'Azure Tang', nameVi: 'Cá Đuôi Gai Xanh', sheet: 'fish_sheet_2', frame: 3, rarity: 'common', spots: ['harbor', 'lagoon'], minWeight: 0.3, maxWeight: 1.0, sellValue: 18, xpValue: 18, pullStrength: 0.46, depthMin: 0.18, depthMax: 0.58, speed: 45, colorHex: '#4aa3f0', flavor: 'Forgets it just saw your bobber three seconds ago.', flavorVi: 'Vừa thấy cái phao ba giây trước đã quên sạch sành sanh.' },
  { id: 'eel', name: 'Ribbon Eel', nameVi: 'Lươn Ruy Băng', sheet: 'fish_sheet_2', frame: 4, rarity: 'uncommon', spots: ['lagoon', 'moat'], minWeight: 1.2, maxWeight: 4.0, sellValue: 44, xpValue: 42, pullStrength: 0.72, depthMin: 0.52, depthMax: 0.88, speed: 48, colorHex: '#5ad1a8', flavor: 'Slippery sea noodle with dramatic curls.', flavorVi: 'Sợi mì đại dương trơn tuột, uốn lượn cực kỳ điệu đà.' },
  { id: 'moon_ray', name: 'Moonlight Ray', nameVi: 'Cá Đuối Trăng', sheet: 'fish_sheet_2', frame: 5, rarity: 'rare', spots: ['lagoon'], minWeight: 5.0, maxWeight: 15.0, sellValue: 86, xpValue: 78, pullStrength: 0.88, depthMin: 0.48, depthMax: 0.88, speed: 42, colorHex: '#9bc4ff', flavor: 'Glides beneath ripples like a folded silk scarf.', flavorVi: 'Lướt nhẹ dưới làn nước như dải khăn lụa bạc giữa đêm trăng.' },
  { id: 'catfish', name: 'Whisker Catfish', nameVi: 'Cá Trê Ria Dài', sheet: 'fish_sheet_2', frame: 6, rarity: 'common', spots: ['pond', 'moat'], minWeight: 1.5, maxWeight: 5.5, sellValue: 22, xpValue: 22, pullStrength: 0.52, depthMin: 0.58, depthMax: 0.90, speed: 27, colorHex: '#7c8b8f', flavor: 'Honorable mustache rival to Grandpa Biscuit.', flavorVi: 'Đối thủ đọ ria mép ngang tài ngang sức với Ông Nội Bánh Quy.' },
  { id: 'pike', name: 'Iron Moat Pike', nameVi: 'Cá Măng Sắt', sheet: 'fish_sheet_2', frame: 7, rarity: 'uncommon', spots: ['moat'], minWeight: 2.5, maxWeight: 8.5, sellValue: 48, xpValue: 46, pullStrength: 0.76, depthMin: 0.30, depthMax: 0.76, speed: 54, colorHex: '#8fa87e', flavor: 'Grumpy moat guard who glares at shiny hooks.', flavorVi: 'Lính gác hào thành khó tính, lườm nguýt mọi lưỡi câu sáng bóng.' },
  { id: 'angler_queen', name: 'Angler Queen', nameVi: 'Nữ Hoàng Cá Đèn', sheet: 'fish_sheet_2', frame: 8, rarity: 'rare', spots: ['lagoon', 'moat'], minWeight: 3.2, maxWeight: 9.5, sellValue: 98, xpValue: 88, pullStrength: 0.94, depthMin: 0.68, depthMax: 0.94, speed: 34, colorHex: '#80ffea', flavor: 'Carries her own bedside reading lamp everywhere.', flavorVi: 'Đi đâu cũng mang theo chiếc đèn ngủ cá nhân siêu chói.' },
  { id: 'octopus', name: 'Cheeky Octopus', nameVi: 'Bạch Tuộc Tinh Nghịch', sheet: 'fish_sheet_2', frame: 9, rarity: 'rare', spots: ['harbor', 'moat'], minWeight: 1.8, maxWeight: 6.4, sellValue: 88, xpValue: 80, pullStrength: 0.90, depthMin: 0.54, depthMax: 0.90, speed: 38, colorHex: '#e86f8c', flavor: 'Could pet eight kittens at the exact same time!', flavorVi: 'Có thể nựng cùng lúc tám bé mèo con—quá đỉnh!' },
  { id: 'crystal_carp', name: 'Crystal Carp', nameVi: 'Cá Chép Pha Lê', sheet: 'fish_sheet_2', frame: 10, rarity: 'rare', spots: ['sakura', 'pond'], minWeight: 1.6, maxWeight: 4.8, sellValue: 82, xpValue: 76, pullStrength: 0.84, depthMin: 0.42, depthMax: 0.84, speed: 36, colorHex: '#b8f4ff', flavor: 'Scales chime faintly like glass windbells.', flavorVi: 'Lớp vảy long lanh khẽ ngân như tiếng chuông gió thủy tinh.' },
  { id: 'crown_leviathan', name: 'Crown Leviathan', nameVi: 'Thủy Quái Vương Miện', sheet: 'fish_sheet_2', frame: 11, rarity: 'legendary', spots: ['lagoon', 'moat'], minWeight: 18.0, maxWeight: 48.0, sellValue: 220, xpValue: 190, pullStrength: 1.16, depthMin: 0.72, depthMax: 0.95, speed: 60, colorHex: '#ffcf4d', flavor: 'Ancient monarch of the deep! Even Baron Crow trembles.', flavorVi: 'Bá chủ cổ đại dưới đáy sâu! Đến Nam Tước Quạ cũng phải rụng lông.' },
  // 16 expansion species (fish_sheet_3, frames 0..15)
  // Note: frames 0..2 use distinct IDs (`coral_clownfish`, `regal_tang`, `golden_seahorse`) to avoid colliding with `fish_sheet_2`.
  { id: 'coral_clownfish', name: 'Royal Clownfish', nameVi: 'Cá Hề San Hô', sheet: 'fish_sheet_3', frame: 0, rarity: 'common', spots: ['reef'], minWeight: 0.15, maxWeight: 0.5, sellValue: 26, xpValue: 26, pullStrength: 0.50, depthMin: 0.14, depthMax: 0.50, speed: 42, colorHex: '#ff8a47', flavor: 'Reef stand-up comic wearing extra-bright stripes.', flavorVi: 'Danh hài rạn san hô diện áo sọc rực rỡ nhất vùng.' },
  { id: 'regal_tang', name: 'Regal Blue Tang', nameVi: 'Cá Bảng Xanh', sheet: 'fish_sheet_3', frame: 1, rarity: 'common', spots: ['reef'], minWeight: 0.4, maxWeight: 1.3, sellValue: 28, xpValue: 28, pullStrength: 0.54, depthMin: 0.18, depthMax: 0.58, speed: 47, colorHex: '#3aa8ff', flavor: 'Swims in dazzling loops—pure turquoise energy.', flavorVi: 'Bơi vòng vèo siêu đẹp—tràn đầy năng lượng xanh ngọc.' },
  { id: 'golden_seahorse', name: 'Sun Seahorse', nameVi: 'Cá Ngựa Nắng', sheet: 'fish_sheet_3', frame: 2, rarity: 'uncommon', spots: ['reef'], minWeight: 0.08, maxWeight: 0.35, sellValue: 52, xpValue: 48, pullStrength: 0.64, depthMin: 0.32, depthMax: 0.72, speed: 26, colorHex: '#ffd166', flavor: 'Curls its golden tail neatly around coral twigs.', flavorVi: 'Cuộn chiếc đuôi vàng gọn gàng quanh nhánh san hô.' },
  { id: 'pearl_clam', name: 'Pearl Clam', nameVi: 'Sò Ngọc Trai', sheet: 'fish_sheet_3', frame: 3, rarity: 'uncommon', spots: ['reef'], minWeight: 0.6, maxWeight: 2.2, sellValue: 62, xpValue: 56, pullStrength: 0.66, depthMin: 0.68, depthMax: 0.94, speed: 18, colorHex: '#f5e6ff', flavor: 'Shy bivalve hiding a shiny moon-white pearl.', flavorVi: 'Bé sò hay ngại, ôm khư khư viên ngọc trắng lấp lánh.' },
  { id: 'mantis_shrimp', name: 'Mantis Shrimp', nameVi: 'Tôm Tít Cầu Vồng', sheet: 'fish_sheet_3', frame: 4, rarity: 'rare', spots: ['reef'], minWeight: 0.4, maxWeight: 1.6, sellValue: 112, xpValue: 98, pullStrength: 0.94, depthMin: 0.50, depthMax: 0.88, speed: 54, colorHex: '#6df5c8', flavor: 'Punches like a tiny rainbow boxer. Respect!', flavorVi: 'Đấm cực mạnh như võ sĩ cầu vồng tí hon. Quá nể!' },
  { id: 'crown_angelfish', name: 'Crown Angelfish', nameVi: 'Cá Thần Tiên Hoàng Kim', sheet: 'fish_sheet_3', frame: 5, rarity: 'legendary', spots: ['reef'], minWeight: 1.8, maxWeight: 4.9, sellValue: 265, xpValue: 225, pullStrength: 1.14, depthMin: 0.58, depthMax: 0.92, speed: 56, colorHex: '#ffe066', flavor: 'Glides through reefs like living stained glass!', flavorVi: 'Lướt qua rạn san hô hệt như bức tranh kính biết bơi!' },
  { id: 'ice_minnow', name: 'Ice Minnow', nameVi: 'Cá Lòng Tong Băng', sheet: 'fish_sheet_3', frame: 6, rarity: 'common', spots: ['glacier'], minWeight: 0.1, maxWeight: 0.45, sellValue: 34, xpValue: 32, pullStrength: 0.56, depthMin: 0.14, depthMax: 0.48, speed: 44, colorHex: '#c4f2ff', flavor: 'Crunchy chilled snack straight out of the fjord.', flavorVi: 'Món ăn vặt mát lạnh ướp đá tự nhiên từ vịnh băng.' },
  { id: 'arctic_char', name: 'Arctic Char', nameVi: 'Cá Hồi Bắc Cực', sheet: 'fish_sheet_3', frame: 7, rarity: 'uncommon', spots: ['glacier'], minWeight: 2.2, maxWeight: 6.8, sellValue: 68, xpValue: 62, pullStrength: 0.74, depthMin: 0.30, depthMax: 0.74, speed: 50, colorHex: '#ff9b85', flavor: 'Rosy belly glows warm beneath drifting ice floes.', flavorVi: 'Chiếc bụng hồng ửng sáng ấm áp dưới tảng băng trôi.' },
  { id: 'snow_squid', name: 'Snow Squid', nameVi: 'Mực Tuyết', sheet: 'fish_sheet_3', frame: 8, rarity: 'uncommon', spots: ['glacier'], minWeight: 1.0, maxWeight: 3.6, sellValue: 76, xpValue: 68, pullStrength: 0.78, depthMin: 0.42, depthMax: 0.84, speed: 46, colorHex: '#e0f4ff', flavor: 'Squirts glittery frost puffs when startled!', flavorVi: 'Giật mình là phun ra đám khói tuyết lấp lánh!' },
  { id: 'narwhal_pup', name: 'Narwhal Pup', nameVi: 'Kỳ Lân Biển Con', sheet: 'fish_sheet_3', frame: 9, rarity: 'rare', spots: ['glacier'], minWeight: 6.5, maxWeight: 18.0, sellValue: 138, xpValue: 118, pullStrength: 0.98, depthMin: 0.52, depthMax: 0.90, speed: 52, colorHex: '#a3d8ff', flavor: 'Uses its mini horn purely for booping bubbles.', flavorVi: 'Chiếc sừng bé xíu chỉ dùng để chọc bong bóng nước.' },
  { id: 'aurora_ray', name: 'Aurora Ray', nameVi: 'Cá Đuối Cực Quang', sheet: 'fish_sheet_3', frame: 10, rarity: 'legendary', spots: ['glacier'], minWeight: 8.0, maxWeight: 24.0, sellValue: 320, xpValue: 270, pullStrength: 1.19, depthMin: 0.62, depthMax: 0.94, speed: 58, colorHex: '#7efad4', flavor: 'Its wings ripple with northern lights in the dark!', flavorVi: 'Đôi cánh dệt bằng ánh cực quang rực rỡ giữa đêm!' },
  { id: 'ember_guppy', name: 'Ember Guppy', nameVi: 'Cá Bảy Màu Lửa', sheet: 'fish_sheet_3', frame: 11, rarity: 'common', spots: ['volcano'], minWeight: 0.1, maxWeight: 0.4, sellValue: 42, xpValue: 38, pullStrength: 0.62, depthMin: 0.14, depthMax: 0.50, speed: 48, colorHex: '#ff9248', flavor: 'Tiny spicy spark-tail that tastes faintly smoky.', flavorVi: 'Đuôi lửa bé xíu cay nhẹ, thoang thoảng mùi hun khói.' },
  { id: 'cinder_eel', name: 'Cinder Eel', nameVi: 'Lươn Tro Nóng', sheet: 'fish_sheet_3', frame: 12, rarity: 'uncommon', spots: ['volcano'], minWeight: 1.8, maxWeight: 5.4, sellValue: 84, xpValue: 74, pullStrength: 0.82, depthMin: 0.44, depthMax: 0.86, speed: 54, colorHex: '#ff6b4a', flavor: 'Pre-grilled right out of the hot spring. Handy!', flavorVi: 'Câu lên là chín sẵn từ suối nóng. Quá tiện luôn!' },
  { id: 'magma_puffer', name: 'Magma Puffer', nameVi: 'Cá Nóc Dung Nham', sheet: 'fish_sheet_3', frame: 13, rarity: 'uncommon', spots: ['volcano'], minWeight: 1.1, maxWeight: 3.4, sellValue: 92, xpValue: 82, pullStrength: 0.86, depthMin: 0.36, depthMax: 0.80, speed: 32, colorHex: '#ffae42', flavor: 'Puffs up like a grumpy glowing coal lantern.', flavorVi: 'Phồng lên tròn quay hệt cục than hồng đang dỗi.' },
  { id: 'steam_crab', name: 'Steam Crab', nameVi: 'Cua Hấp Suối Nóng', sheet: 'fish_sheet_3', frame: 14, rarity: 'rare', spots: ['volcano'], minWeight: 2.0, maxWeight: 6.2, sellValue: 165, xpValue: 140, pullStrength: 1.02, depthMin: 0.66, depthMax: 0.94, speed: 34, colorHex: '#ff7066', flavor: 'Enjoys spa day so much it whistles like a kettle.', flavorVi: 'Mê tắm suối nóng tới mức kêu xì xì như ấm trà.' },
  { id: 'phoenix_koi', name: 'Phoenix Koi', nameVi: 'Cá Koi Phượng Hoàng', sheet: 'fish_sheet_3', frame: 15, rarity: 'legendary', spots: ['volcano'], minWeight: 4.5, maxWeight: 12.5, sellValue: 390, xpValue: 320, pullStrength: 1.24, depthMin: 0.68, depthMax: 0.95, speed: 62, colorHex: '#ffcf4a', flavor: 'Mythic golden flame koi—blesses feasts forever!', flavorVi: 'Cá koi lửa vàng thần thoại—ban phước tiệc no mãi!' },
];

export const FISH_MAP = Object.fromEntries(FISH_CATALOG.map((f) => [f.id, f])) as Record<string, FishDef>;

export const RODS: readonly RodDef[] = [
  {
    id: 'bamboo',
    name: 'Bamboo Rod',
    nameVi: 'Cần Trúc',
    cost: 0,
    barBonus: 0,
    luckBonus: 0,
    reelSpeedMult: 1.0,
    colorHex: '#c9a66b',
    flavor: 'Grandpa Biscuit’s trusty spare. Smells like river breeze.',
    flavorVi: 'Chiếc cần dự phòng bền bỉ của Ông Nội Bánh Quy, thơm mùi gió sông.',
  },
  {
    id: 'oak',
    name: 'Oakwood Rod',
    nameVi: 'Cần Gỗ Sồi',
    cost: 65,
    barBonus: 0.03,
    luckBonus: 0.08,
    reelSpeedMult: 1.1,
    colorHex: '#9c6644',
    flavor: 'Sturdy meadow oak with a smooth brass reel.',
    flavorVi: 'Gỗ sồi chắc nịch gắn cuộn dây đồng quay êm ru.',
  },
  {
    id: 'coral',
    name: 'Coral Rod',
    nameVi: 'Cần San Hô',
    cost: 140,
    barBonus: 0.06,
    luckBonus: 0.16,
    reelSpeedMult: 1.2,
    colorHex: '#f28482',
    flavor: 'Carved from rosy tide-branch. Reef fish adore it.',
    flavorVi: 'Gọt từ nhánh san hô hồng dịu, cá biển cứ thích bơi lại ngắm.',
  },
  {
    id: 'starlight',
    name: 'Starlight Rod',
    nameVi: 'Cần Ánh Sao',
    cost: 240,
    barBonus: 0.09,
    luckBonus: 0.26,
    reelSpeedMult: 1.32,
    colorHex: '#7ef2ff',
    flavor: 'Hums softly under moonlit ripples to lure deep rarities.',
    flavorVi: 'Ngân vang dịu nhẹ dưới sóng trăng, dụ mấy loài cá hiếm đáy sâu.',
  },
  {
    id: 'golden',
    name: 'Golden Rod',
    nameVi: 'Cần Hoàng Kim',
    cost: 420,
    barBonus: 0.13,
    luckBonus: 0.4,
    reelSpeedMult: 1.45,
    colorHex: '#ffd54a',
    flavor: 'Forged for legends. Fish practically line up for selfies.',
    flavorVi: 'Chế tác cho huyền thoại. Cá xếp hàng cắn câu như đi chụp ảnh.',
  },
];

export const ROD_MAP: Record<RodId, RodDef> = Object.fromEntries(RODS.map((r) => [r.id, r])) as Record<RodId, RodDef>;

export const BAITS: readonly BaitDef[] = [
  {
    id: 'none',
    name: 'Bare Hook',
    nameVi: 'Không Mồi',
    packCost: 0,
    packQty: 0,
    waitMult: 1.0,
    luckBonus: 0,
    shinyBonus: 0,
    chestBonus: 0,
    colorHex: '#b8c4cc',
    flavor: 'Pure patience and optimistic orange-cat vibes.',
    flavorVi: 'Thuần kiên nhẫn và niềm tin mãnh liệt của mèo cam.',
  },
  {
    id: 'worm',
    name: 'Wiggly Worms',
    nameVi: 'Giun Đất Mũm',
    packCost: 18,
    packQty: 5,
    waitMult: 0.82,
    luckBonus: 0.08,
    shinyBonus: 0.02,
    chestBonus: 0.03,
    colorHex: '#e5989b',
    flavor: 'Freshly dug from tall grass. Faster bites guaranteed!',
    flavorVi: 'Mới đào ngay bụi cỏ cao. Cá cắn câu nhanh thấy rõ!',
  },
  {
    id: 'shrimp',
    name: 'Sweet Shrimp',
    nameVi: 'Tép Ngọt',
    packCost: 40,
    packQty: 5,
    waitMult: 0.68,
    luckBonus: 0.18,
    shinyBonus: 0.05,
    chestBonus: 0.07,
    colorHex: '#ff9ebb',
    flavor: 'Plump pink snack—try not to eat it before casting.',
    flavorVi: 'Tép hồng béo ngọt—ráng nhịn đừng ăn trước khi quăng cần nhé.',
  },
  {
    id: 'royal',
    name: 'Royal Paste',
    nameVi: 'Pate Hoàng Gia',
    packCost: 80,
    packQty: 5,
    waitMult: 0.55,
    luckBonus: 0.35,
    shinyBonus: 0.12,
    chestBonus: 0.15,
    colorHex: '#ffd74a',
    flavor: 'Five-star gourmet bait! Irresistible to shinies & chests.',
    flavorVi: 'Mồi thượng hạng năm sao! Hút cá ánh kim lẫn rương kho báu cực mạnh.',
  },
];

export const BAIT_MAP: Record<BaitId, BaitDef> = Object.fromEntries(BAITS.map((b) => [b.id, b])) as Record<BaitId, BaitDef>;

export const RARITY_COLOR: Record<FishRarity, string> = {
  common: '#d7e3e8',
  uncommon: '#82d173',
  rare: '#6ec3ff',
  legendary: '#ffd54a',
};
