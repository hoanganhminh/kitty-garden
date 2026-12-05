export type CatBreedId =
  | 'mochi'
  | 'sesame'
  | 'matcha'
  | 'cloud'
  | 'midnight'
  | 'sakura'
  | 'golden'
  | 'cinnamon'
  | 'lavender'
  | 'jade';

export interface CatBreedDef {
  id: CatBreedId;
  name: string;
  nameVi: string;
  rowIndex: number;
  tint?: number;
  role: 'hero' | 'rogue' | 'mage' | 'tank' | 'angler' | 'support' | 'legend';
  roleLabel: string;
  cost: number; // Fish coins to recruit (0 = starter)
  deployCost: number; // Fish energy in battle
  cooldownSec: number;
  baseHp: number;
  baseAtk: number;
  moveSpeed: number; // px/s in battle
  attackRange: number;
  attackInterval: number;
  accentHex: string;
  defaultHat: string;
  defaultWeapon: string;
  bio: string;
  bioVi: string;
}

export const CAT_BREEDS: readonly CatBreedDef[] = [
  {
    id: 'mochi',
    name: 'Mochi',
    nameVi: 'Mochi Cam',
    rowIndex: 0,
    role: 'hero',
    roleLabel: 'Knight Captain',
    cost: 0,
    deployCost: 30,
    cooldownSec: 2.2,
    baseHp: 110,
    baseAtk: 16,
    moveSpeed: 48,
    attackRange: 24,
    attackInterval: 0.78,
    accentHex: '#f49b42',
    defaultHat: 'knight_helm',
    defaultWeapon: 'knight_sword',
    bio: 'One shared orange braincell, unlimited heart. Ready to fight crows for lunch.',
    bioVi: 'Một tế bào não cam duy nhất, trái tim bất khuất vì bữa trưa.',
  },
  {
    id: 'sesame',
    name: 'Sesame',
    nameVi: 'Mè Đen',
    rowIndex: 1,
    role: 'rogue',
    roleLabel: 'Swift Scout',
    cost: 60,
    deployCost: 35,
    cooldownSec: 2.0,
    baseHp: 85,
    baseAtk: 21,
    moveSpeed: 68,
    attackRange: 22,
    attackInterval: 0.58,
    accentHex: '#4f5a6e',
    defaultHat: 'pirate_bandana',
    defaultWeapon: 'baguette',
    bio: 'Formal tuxedo, chaotic sprints. Believes tall grass makes him completely invisible.',
    bioVi: 'Mặc vest lịch lãm, chạy loạn cực nhanh. Tin rằng bụi cỏ giúp tàng hình.',
  },
  {
    id: 'matcha',
    name: 'Matcha',
    nameVi: 'Matcha Tam Thể',
    rowIndex: 2,
    role: 'mage',
    roleLabel: 'Cozy Mage',
    cost: 120,
    deployCost: 55,
    cooldownSec: 3.6,
    baseHp: 90,
    baseAtk: 28,
    moveSpeed: 42,
    attackRange: 62,
    attackInterval: 1.15,
    accentHex: '#7fa650',
    defaultHat: 'wizard_hat',
    defaultWeapon: 'star_wand',
    bio: 'Sips warm tea and launches sparkly spells from a polite distance.',
    bioVi: 'Nhâm nhi trà ấm và bắn phép lấp lánh từ xa rất lịch sự.',
  },
  {
    id: 'cloud',
    name: 'Cloud',
    nameVi: 'Mây Bông',
    rowIndex: 3,
    role: 'tank',
    roleLabel: 'Box Tank',
    cost: 150,
    deployCost: 60,
    cooldownSec: 4.0,
    baseHp: 240,
    baseAtk: 13,
    moveSpeed: 32,
    attackRange: 20,
    attackInterval: 1.05,
    accentHex: '#dfd3c3',
    defaultHat: 'box_armor',
    defaultWeapon: 'fishbone',
    bio: 'Simply refuses to move out of the doorway. Best frontline shield in the realm.',
    bioVi: 'Đơn giản là lười tránh đường. Tấm khiên vững chắc nhất vương quốc.',
  },
  {
    id: 'midnight',
    name: 'Midnight',
    nameVi: 'Mực Đêm',
    rowIndex: 4,
    role: 'angler',
    roleLabel: 'Pond Ninja',
    cost: 210,
    deployCost: 50,
    cooldownSec: 3.0,
    baseHp: 125,
    baseAtk: 26,
    moveSpeed: 58,
    attackRange: 30,
    attackInterval: 0.72,
    accentHex: '#352f44',
    defaultHat: 'straw_hat',
    defaultWeapon: 'bamboo_rod',
    bio: 'Glowing amber eyes in the reeds. Grants +10% passive fishing luck!',
    bioVi: 'Đôi mắt vàng rực trong lau sậy. Tăng +10% may mắn câu cá!',
  },
  {
    id: 'sakura',
    name: 'Sakura',
    nameVi: 'Hoa Đào',
    rowIndex: 5,
    role: 'support',
    roleLabel: 'Petal Lancer',
    cost: 290,
    deployCost: 70,
    cooldownSec: 4.2,
    baseHp: 145,
    baseAtk: 34,
    moveSpeed: 52,
    attackRange: 44,
    attackInterval: 0.85,
    accentHex: '#f29cb8',
    defaultHat: 'frog_hood',
    defaultWeapon: 'knight_sword',
    bio: 'Dances in drifting petals and bonks thieves with unexpected grace.',
    bioVi: 'Nhảy múa giữa cánh hoa rơi và gõ đầu kẻ trộm đầy duyên dáng.',
  },
  {
    id: 'golden',
    name: 'Fortuna',
    nameVi: 'Thần Tài',
    rowIndex: 6,
    role: 'legend',
    roleLabel: 'Lucky Knight',
    cost: 480,
    deployCost: 90,
    cooldownSec: 5.5,
    baseHp: 210,
    baseAtk: 46,
    moveSpeed: 54,
    attackRange: 36,
    attackInterval: 0.74,
    accentHex: '#f5c242',
    defaultHat: 'sardine_crown',
    defaultWeapon: 'knight_sword',
    bio: 'Gleaming lucky neko whose bell attracts extra Fish Coins in battle.',
    bioVi: 'Mèo thần tài lấp lánh, rung chuông là rớt thêm xu cá.',
  },
  {
    id: 'cinnamon',
    name: 'Cinnamon',
    nameVi: 'Bánh Quế',
    rowIndex: 0,
    tint: 0xe8c4a6,
    role: 'support',
    roleLabel: 'Bakery Chef',
    cost: 180,
    deployCost: 48,
    cooldownSec: 2.8,
    baseHp: 155,
    baseAtk: 24,
    moveSpeed: 50,
    attackRange: 26,
    attackInterval: 0.78,
    accentHex: '#d49b72',
    defaultHat: 'chef_toque',
    defaultWeapon: 'giant_spoon',
    bio: 'Smells like warm cinnamon rolls. Bonks enemies strictly to protect dessert.',
    bioVi: 'Thơm nức mùi bánh quế ấm. Chỉ ra tay khi có kẻ nhòm ngó món tráng miệng.',
  },
  {
    id: 'lavender',
    name: 'Lavender',
    nameVi: 'Oải Hương',
    rowIndex: 5,
    tint: 0xd9c2ff,
    role: 'mage',
    roleLabel: 'Dusk Mystic',
    cost: 340,
    deployCost: 75,
    cooldownSec: 3.8,
    baseHp: 135,
    baseAtk: 40,
    moveSpeed: 46,
    attackRange: 66,
    attackInterval: 1.02,
    accentHex: '#b899f0',
    defaultHat: 'witch_bow',
    defaultWeapon: 'sakura_fan',
    bio: 'Floaty lilac daydreamer whose twilight sparkles pack a surprising wallop.',
    bioVi: 'Bé mèo tím mơ màng, vẩy nhẹ tia phép hoàng hôn mà đau điếng.',
  },
  {
    id: 'jade',
    name: 'Jade',
    nameVi: 'Ngọc Bích',
    rowIndex: 6,
    tint: 0x9ef0c8,
    role: 'tank',
    roleLabel: 'Pond Guardian',
    cost: 420,
    deployCost: 82,
    cooldownSec: 4.6,
    baseHp: 310,
    baseAtk: 34,
    moveSpeed: 38,
    attackRange: 30,
    attackInterval: 0.88,
    accentHex: '#62cfa0',
    defaultHat: 'samurai_kabuto',
    defaultWeapon: 'golden_katana',
    bio: 'Serene emerald guardian sworn to keep every lily pad and bento safe.',
    bioVi: 'Hộ vệ ngọc bích điềm tĩnh, thề bảo vệ từng chiếc lá sen và hộp bento.',
  },
];

export const CAT_BREED_MAP: Record<CatBreedId, CatBreedDef> = Object.fromEntries(
  CAT_BREEDS.map((b) => [b.id, b]),
) as Record<CatBreedId, CatBreedDef>;
