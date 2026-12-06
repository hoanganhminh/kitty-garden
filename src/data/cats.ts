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
  | 'jade'
  | 'whisker';

export type CatBarkContext = 'clear' | 'drizzle' | 'petals' | 'night' | 'buddy' | 'idle';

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
  barks: readonly string[];
  barksVi: readonly string[];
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
    bio: 'One orange braincell, boundless lunch heart.',
    bioVi: 'Một tế bào não cam, dũng khí vì bữa trưa.',
    barks: ['Is it lunch yet?', 'For the sardines!', 'Braincell loading...'],
    barksVi: ['Tới giờ ăn chưa?', 'Vì đàn cá mòi!', 'Não cam đang tải...'],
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
    bio: 'Formal tuxedo. Thinks tall grass hides him.',
    bioVi: 'Vest bảnh bao, tin bụi cỏ giúp tàng hình.',
    barks: ['You saw nothing.', 'Tuxedo zoomies!', 'Ninja mode: ON.'],
    barksVi: ['Không thấy em đâu.', 'Chạy loạn kiểu vest!', 'Bật chế độ ninja.'],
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
    bio: 'Sips warm tea; zaps thieves very politely.',
    bioVi: 'Uống trà ấm, bắn phép đuổi trộm cực nhã.',
    barks: ['Care for warm tea?', 'Polite sparkle zap!', 'Nap on spellbook...'],
    barksVi: ['Làm tách trà ấm nhé?', 'Phép thuật lịch sự!', 'Ngủ trên sách phép...'],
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
    bio: 'Refuses to move from doorways. Peak shield.',
    bioVi: 'Lười tránh khỏi cửa. Tấm khiên đỉnh nhất.',
    barks: ['No. I sit here.', 'If it fits, I tank.', 'Bring snacks closer.'],
    barksVi: ['Không. Mình ngồi đây.', 'Vừa hộp là cân hết.', 'Đưa đồ ăn lại gần.'],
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
    bio: 'Amber eyes in reeds. +10% fishing luck!',
    bioVi: 'Mắt vàng trong lau sậy. +10% hên câu cá!',
    barks: ['...fish are near.', 'The reeds whisper.', 'Soft void purrs.'],
    barksVi: ['...cá đang tới gần.', 'Lau sậy thì thầm.', 'Tiếng gừ trong đêm.'],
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
    bio: 'Twirls in petals; bonks crows with grace.',
    bioVi: 'Múa giữa cánh hoa, gõ đầu quạ duyên dáng.',
    barks: ['Dance with petals!', 'Graceful crow bonk!', 'Spring smells sweet.'],
    barksVi: ['Múa cùng hoa đào!', 'Gõ quạ thật duyên!', 'Hương xuân ngọt quá.'],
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
    bio: 'Lucky bell jingles extra Fish Coins loose.',
    bioVi: 'Rung chuông may mắn, rớt thêm xu cá về.',
    barks: ['Jingle, shiny coins!', 'Fortune smiles, nya!', 'Purring prosperity!'],
    barksVi: ['Leng keng rớt xu!', 'Thần tài gõ cửa nha!', 'Phát tài rừ rừ!'],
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
    bio: 'Smells like warm rolls. Protects dessert.',
    bioVi: 'Thơm mùi bánh quế, chiến đấu vì đồ ngọt.',
    barks: ['Fresh out the oven!', 'Hands off my buns!', 'Smells like glaze!'],
    barksVi: ['Vừa ra lò nóng hổi!', 'Cấm đụng khay bánh!', 'Thơm mùi quế quá!'],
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
    bio: 'Lilac daydreamer with spicy dusk sparkles.',
    bioVi: 'Mèo tím mơ màng, tia phép chiều đau điếng.',
    barks: ['Drifting in twilight.', 'Dreamy lil sparkles.', 'Purr... five more min.'],
    barksVi: ['Lơ lửng chiều tím.', 'Lấp lánh mơ màng.', 'Grừ... năm phút nữa.'],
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
    bio: 'Serene emerald guardian of lily & bento.',
    bioVi: 'Hộ vệ ngọc bích, giữ lá sen và bento.',
    barks: ['Peace by the pond.', 'Every bento is safe.', 'Calm like still jade.'],
    barksVi: ['Yên bình bên ao sen.', 'Bento luôn an toàn.', 'Tĩnh lặng như ngọc.'],
  },
  {
    id: 'whisker',
    name: 'Lady Whisker',
    nameVi: 'Tiểu Thư Râu',
    rowIndex: 7,
    role: 'hero',
    roleLabel: 'Ribbon Knight',
    cost: 240,
    deployCost: 40,
    cooldownSec: 2.6,
    baseHp: 125,
    baseAtk: 18,
    moveSpeed: 50,
    attackRange: 26,
    attackInterval: 0.74,
    accentHex: '#f278a0',
    defaultHat: 'none',
    defaultWeapon: 'knight_sword',
    bio: 'Cream knight. Rose bow on, sword very serious.',
    bioVi: 'Hiệp sĩ kem, nơ hồng, kiếm rất nghiêm túc.',
    barks: ['For the rose banner!', 'Bow stays on. Always.', 'En garde, little crow!'],
    barksVi: ['Vì lá cờ nơ hồng!', 'Nơ không được rơi.', 'Vào thế, quạ con!'],
  },
];

export const CAT_BREED_MAP: Record<CatBreedId, CatBreedDef> = Object.fromEntries(
  CAT_BREEDS.map((b) => [b.id, b]),
) as Record<CatBreedId, CatBreedDef>;

const CONTEXT_BARKS: Record<Exclude<CatBarkContext, 'idle'>, { en: readonly string[]; vi: readonly string[] }> = {
  clear: {
    en: ['Warm sunbeam nap!', 'Perfect fishing sky.'],
    vi: ['Nắng ấm sưởi lông!', 'Trời đẹp đi câu thôi.'],
  },
  drizzle: {
    en: ['Soggy ears!', 'Puddle watch time.', 'Stay cozy & dry!'],
    vi: ['Ướt hết tai rồi!', 'Ngắm mưa phùn chill.', 'Trú mưa thôi nào!'],
  },
  petals: {
    en: ['A petal on my nose!', 'Pretty pink snow!', 'Catch the blossoms!'],
    vi: ['Hoa rơi trúng mũi!', 'Tuyết hồng đẹp quá!', 'Vồ cánh hoa đào!'],
  },
  night: {
    en: ['Ooh, fireflies!', 'Moonbeam nap time.', 'Night patrol meow.'],
    vi: ['Ôi, đom đóm kìa!', 'Ngủ dưới ánh trăng.', 'Tuần tra đêm meo.'],
  },
  buddy: {
    en: ['Best pals forever!', 'Purr duet time ♥', 'Nap together? ♥'],
    vi: ['Bạn thân mãi đỉnh!', 'Song ca rừ rừ ♥', 'Ngủ chung nhé? ♥'],
  },
};

/**
 * Picks a short floating garden bark (`<= 28` chars) mixing signature breed lines
 * with weather, night, and bonded-buddy reactions while avoiding immediate repeats.
 */
export function pickCatBark(
  breedId: string,
  lang: 'en' | 'vi',
  context: CatBarkContext,
  lastBark?: string,
  rng: () => number = Math.random,
): string {
  const breed = CAT_BREEDS.find((b) => b.id === breedId) ?? CAT_BREEDS[0];
  const breedPool = lang === 'vi' ? breed.barksVi : breed.barks;
  const ctxPool = context === 'idle' ? [] : CONTEXT_BARKS[context][lang];

  const ctxChance =
    context === 'buddy' ? 0.65 : context === 'clear' ? 0.3 : context === 'idle' ? 0 : 0.5;
  const useContext = ctxPool.length > 0 && rng() < ctxChance;
  const primary = useContext ? ctxPool : breedPool;

  const filtered = primary.filter((line) => line !== lastBark);
  const pool =
    filtered.length > 0
      ? filtered
      : [...breedPool, ...ctxPool].filter((line) => line !== lastBark);
  const finalPool = pool.length > 0 ? pool : breedPool;

  const raw = Math.floor(rng() * finalPool.length);
  const idx = Math.max(0, Math.min(finalPool.length - 1, raw));
  return finalPool[idx];
}
