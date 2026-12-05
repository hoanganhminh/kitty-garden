/**
 * Cozy woodland garden decorations (`KG-030` + `GOAL-13` 24-item expansion).
 *
 * Frame indices in `decor_sheet.png` (`sheet: 'decor'`):
 * 0 = cushion, 1 = lantern, 2 = fish_shrine, 3 = campfire,
 * 4 = scratch_post, 5 = wood_bench, 6 = sakura_tree, 7 = cardboard_fort
 *
 * Frame indices in `decor_sheet_2.png` (`sheet: 'decor_2'`, 8×2 32×32 sheet):
 * 0 = birdbath, 1 = hammock, 2 = tea_table, 3 = frog_statue,
 * 4 = barrel_planter, 5 = wind_chime, 6 = catnip_patch, 7 = yarn_basket,
 * 8 = sun_umbrella, 9 = koi_banner, 10 = stepping_lamp, 11 = swing_bench,
 * 12 = fish_dryer, 13 = picnic_blanket, 14 = toy_mouse_track, 15 = mini_windmill
 */
export type DecorCategory = 'cozy' | 'nature' | 'water' | 'fun';
export type DecorSheetKey = 'decor' | 'decor_2';

export type DecorId =
  | 'cushion'
  | 'lantern'
  | 'fish_shrine'
  | 'campfire'
  | 'scratch_post'
  | 'wood_bench'
  | 'sakura_tree'
  | 'cardboard_fort'
  | 'birdbath'
  | 'hammock'
  | 'tea_table'
  | 'frog_statue'
  | 'barrel_planter'
  | 'wind_chime'
  | 'catnip_patch'
  | 'yarn_basket'
  | 'sun_umbrella'
  | 'koi_banner'
  | 'stepping_lamp'
  | 'swing_bench'
  | 'fish_dryer'
  | 'picnic_blanket'
  | 'toy_mouse_track'
  | 'mini_windmill';

export interface DecorDef {
  id: DecorId;
  name: string;
  nameVi: string;
  sheet: DecorSheetKey;
  category: DecorCategory;
  frame: number;
  cost: number;
  slotX: number;
  slotY: number;
  interaction: 'nap' | 'warm' | 'play' | 'admire';
  moodBonus: number;
  hasGlow?: boolean;
  hasEmbers?: boolean;
  hasPetals?: boolean;
  flavor: string;
  flavorVi: string;
}

export const DECOR_CATALOG: readonly DecorDef[] = [
  // Original 8 decorations (decor_sheet.png, frames 0..7)
  {
    id: 'cushion',
    name: 'Velvet Cushion',
    nameVi: 'Đệm Nhung Êm',
    sheet: 'decor',
    category: 'cozy',
    frame: 0,
    cost: 45,
    slotX: 186,
    slotY: 174,
    interaction: 'nap',
    moodBonus: 6,
    flavor: 'Plump enough to swallow an entire loafed tabby.',
    flavorVi: 'Phồng êm tới mức nuốt gọn cả ổ bánh mì mèo cam.',
  },
  {
    id: 'lantern',
    name: 'Cozy Lantern',
    nameVi: 'Đèn Lồng Ấm',
    sheet: 'decor',
    category: 'cozy',
    frame: 1,
    cost: 55,
    slotX: 246,
    slotY: 118,
    interaction: 'admire',
    moodBonus: 8,
    hasGlow: true,
    flavor: 'Casts a honey-warm glow over evening whisker patrols.',
    flavorVi: 'Tỏa ánh vàng mật ong soi đường cho mấy ca tuần tra chiều muộn.',
  },
  {
    id: 'scratch_post',
    name: 'Sisal Scratcher',
    nameVi: 'Cột Cào Móng',
    sheet: 'decor',
    category: 'fun',
    frame: 4,
    cost: 70,
    slotX: 176,
    slotY: 86,
    interaction: 'play',
    moodBonus: 10,
    flavor: 'Officially saves Grandpa Biscuit’s wooden shack from claws.',
    flavorVi: 'Chính thức cứu chòi gỗ của Ông Nội Bánh Quy khỏi nạn cào móng.',
  },
  {
    id: 'wood_bench',
    name: 'Sunset Bench',
    nameVi: 'Ghế Gỗ Hoàng Hôn',
    sheet: 'decor',
    category: 'cozy',
    frame: 5,
    cost: 85,
    slotX: 248,
    slotY: 200,
    interaction: 'nap',
    moodBonus: 12,
    flavor: 'Reserved for afternoon sunbeams and dramatic ear twitches.',
    flavorVi: 'Góc VIP để hứng nắng chiều và vểnh tai suy tư chuyện bữa tối.',
  },
  {
    id: 'campfire',
    name: 'Cozy Campfire',
    nameVi: 'Lửa Trại Ấm',
    sheet: 'decor',
    category: 'cozy',
    frame: 3,
    cost: 110,
    slotX: 222,
    slotY: 152,
    interaction: 'warm',
    moodBonus: 15,
    hasGlow: true,
    hasEmbers: true,
    flavor: 'Crackles softly. Keeps paws toasty and sardines slightly smoky.',
    flavorVi: 'Nổ lách tách cực chill. Sưởi ấm đệm thịt và hun khói cá mòi bao thơm.',
  },
  {
    id: 'cardboard_fort',
    name: 'Cardboard Fort',
    nameVi: 'Pháo Đài Carton',
    sheet: 'decor',
    category: 'fun',
    frame: 7,
    cost: 130,
    slotX: 84,
    slotY: 88,
    interaction: 'play',
    moodBonus: 17,
    flavor: 'Two shipping boxes taped together. Impenetrable to crows.',
    flavorVi: 'Hai thùng hàng dán băng keo. Chống quạ, chống buồn, chống luôn gọi tắm.',
  },
  {
    id: 'fish_shrine',
    name: 'Sardine Shrine',
    nameVi: 'Miếu Cá Mòi',
    sheet: 'decor',
    category: 'water',
    frame: 2,
    cost: 160,
    slotX: 388,
    slotY: 92,
    interaction: 'admire',
    moodBonus: 20,
    hasGlow: true,
    flavor: 'Whisper a wish here for plump koi and zero empty bowls.',
    flavorVi: 'Thì thầm điều ước cá koi béo tròn và bát cơm luôn đầy ắp.',
  },
  {
    id: 'sakura_tree',
    name: 'Sakura Tree',
    nameVi: 'Cây Hoa Đào',
    sheet: 'decor',
    category: 'nature',
    frame: 6,
    cost: 195,
    slotX: 404,
    slotY: 196,
    interaction: 'admire',
    moodBonus: 24,
    hasPetals: true,
    flavor: 'Drifts pink petals right onto sleeping noses.',
    flavorVi: 'Rắc từng cánh hoa hồng bay thẳng lên mấy chiếc mũi đang ngủ gật.',
  },

  // 16 expansion decorations (decor_sheet_2.png, frames 0..15)
  {
    id: 'birdbath',
    name: 'Stone Birdbath',
    nameVi: 'Bồn Chim Đá',
    sheet: 'decor_2',
    category: 'water',
    frame: 0,
    cost: 45,
    slotX: 256,
    slotY: 94,
    interaction: 'admire',
    moodBonus: 7,
    flavor: 'Definitely for birds, not giant paws.',
    flavorVi: 'Cho chim tắm thôi, cấm nhúng chân nhé.',
  },
  {
    id: 'hammock',
    name: 'Sunset Hammock',
    nameVi: 'Võng Hoàng Hôn',
    sheet: 'decor_2',
    category: 'cozy',
    frame: 1,
    cost: 65,
    slotX: 136,
    slotY: 82,
    interaction: 'nap',
    moodBonus: 11,
    flavor: 'Sways gently into four-hour catnaps.',
    flavorVi: 'Đung đưa nhẹ là ngủ thẳng bốn tiếng.',
  },
  {
    id: 'tea_table',
    name: 'Matcha Tea Table',
    nameVi: 'Bàn Trà Matcha',
    sheet: 'decor_2',
    category: 'cozy',
    frame: 2,
    cost: 80,
    slotX: 210,
    slotY: 196,
    interaction: 'warm',
    moodBonus: 13,
    flavor: 'Steaming cups. Please do not knock over.',
    flavorVi: 'Trà nóng thơm lừng. Cấm gạt đổ cốc!',
  },
  {
    id: 'frog_statue',
    name: 'Frog Guardian',
    nameVi: 'Tượng Ếch Đá',
    sheet: 'decor_2',
    category: 'water',
    frame: 3,
    cost: 55,
    slotX: 274,
    slotY: 198,
    interaction: 'admire',
    moodBonus: 9,
    flavor: 'Ribbit. Judges every missed fish cast.',
    flavorVi: 'Ộp ộp. Lườm mỗi khi bạn câu hụt cá.',
  },
  {
    id: 'barrel_planter',
    name: 'Flower Barrel',
    nameVi: 'Thùng Hoa Gỗ',
    sheet: 'decor_2',
    category: 'nature',
    frame: 4,
    cost: 40,
    slotX: 156,
    slotY: 198,
    interaction: 'admire',
    moodBonus: 6,
    flavor: 'Sunny daisies. Also a sneaky chin rest.',
    flavorVi: 'Hoa cúc tươi rực. Gác cằm cực đã.',
  },
  {
    id: 'wind_chime',
    name: 'Glass Wind Chime',
    nameVi: 'Chuông Gió',
    sheet: 'decor_2',
    category: 'nature',
    frame: 5,
    cost: 50,
    slotX: 294,
    slotY: 84,
    interaction: 'admire',
    moodBonus: 8,
    flavor: 'Tinkles softly whenever a breeze tiptoes.',
    flavorVi: 'Ngân leng keng mỗi khi gió khẽ qua.',
  },
  {
    id: 'catnip_patch',
    name: 'Catnip Planter',
    nameVi: 'Vườn Cỏ Mèo',
    sheet: 'decor_2',
    category: 'nature',
    frame: 6,
    cost: 75,
    slotX: 66,
    slotY: 178,
    interaction: 'play',
    moodBonus: 14,
    flavor: 'Warning: triggers instant zoomies!',
    flavorVi: 'Cảnh báo: kích hoạt chạy loạn ngay!',
  },
  {
    id: 'yarn_basket',
    name: 'Yarn Basket',
    nameVi: 'Giỏ Cuộn Len',
    sheet: 'decor_2',
    category: 'fun',
    frame: 7,
    cost: 45,
    slotX: 158,
    slotY: 120,
    interaction: 'play',
    moodBonus: 7,
    flavor: 'Starts tidy. Ends up around your ears.',
    flavorVi: 'Lúc đầu gọn lắm. Lúc sau quấn đầy tai.',
  },
  {
    id: 'sun_umbrella',
    name: 'Patio Parasol',
    nameVi: 'Ô Nắng Sọc',
    sheet: 'decor_2',
    category: 'cozy',
    frame: 8,
    cost: 70,
    slotX: 422,
    slotY: 112,
    interaction: 'nap',
    moodBonus: 11,
    flavor: 'Cool shade for lazy poolside loafing.',
    flavorVi: 'Bóng râm mát rượi để nằm ườn bên ao.',
  },
  {
    id: 'koi_banner',
    name: 'Koi Windsock',
    nameVi: 'Cờ Cá Chép',
    sheet: 'decor_2',
    category: 'water',
    frame: 9,
    cost: 85,
    slotX: 344,
    slotY: 82,
    interaction: 'admire',
    moodBonus: 14,
    flavor: 'A flying fish Mochi still cannot reach.',
    flavorVi: 'Cá biết bay mà Mochi mãi vồ không tới.',
  },
  {
    id: 'stepping_lamp',
    name: 'Snow-View Lamp',
    nameVi: 'Đèn Đá Ao',
    sheet: 'decor_2',
    category: 'water',
    frame: 10,
    cost: 60,
    slotX: 214,
    slotY: 112,
    interaction: 'admire',
    moodBonus: 10,
    hasGlow: true,
    flavor: 'Soft amber glow for midnight snack runs.',
    flavorVi: 'Ánh đèn dịu soi đường đi ăn khuya.',
  },
  {
    id: 'swing_bench',
    name: 'Porch Swing',
    nameVi: 'Xích Đu Gỗ',
    sheet: 'decor_2',
    category: 'cozy',
    frame: 11,
    cost: 110,
    slotX: 318,
    slotY: 210,
    interaction: 'nap',
    moodBonus: 16,
    flavor: 'Fits two plump tabbies and one biscuit.',
    flavorVi: 'Vừa khít hai mèo ú và một cái bánh quy.',
  },
  {
    id: 'fish_dryer',
    name: 'Sardine Rack',
    nameVi: 'Giàn Phơi Cá',
    sheet: 'decor_2',
    category: 'water',
    frame: 12,
    cost: 95,
    slotX: 426,
    slotY: 162,
    interaction: 'admire',
    moodBonus: 15,
    flavor: 'Do NOT leave Mochi alone near this.',
    flavorVi: 'Tuyệt đối đừng để Mochi đứng một mình.',
  },
  {
    id: 'picnic_blanket',
    name: 'Picnic Blanket',
    nameVi: 'Thảm Dã Ngoại',
    sheet: 'decor_2',
    category: 'cozy',
    frame: 13,
    cost: 60,
    slotX: 114,
    slotY: 204,
    interaction: 'nap',
    moodBonus: 10,
    flavor: 'Checkered paradise for bentos & purrs.',
    flavorVi: 'Thiên đường caro cho bento và ngủ nướng.',
  },
  {
    id: 'toy_mouse_track',
    name: 'Mouse Chase Ring',
    nameVi: 'Vòng Đuổi Chuột',
    sheet: 'decor_2',
    category: 'fun',
    frame: 14,
    cost: 90,
    slotX: 186,
    slotY: 142,
    interaction: 'play',
    moodBonus: 15,
    flavor: 'Zero actual mice were inconvenienced.',
    flavorVi: 'Không chú chuột thật nào bị làm phiền.',
  },
  {
    id: 'mini_windmill',
    name: 'Mini Windmill',
    nameVi: 'Cối Xay Gió',
    sheet: 'decor_2',
    category: 'fun',
    frame: 15,
    cost: 130,
    slotX: 364,
    slotY: 206,
    interaction: 'admire',
    moodBonus: 19,
    flavor: 'Spins bravely. Mesmerizes orange cats.',
    flavorVi: 'Quay tít mù. Thôi miên mọi mèo cam.',
  },
];

export const DECOR_MAP: Record<DecorId, DecorDef> = Object.fromEntries(
  DECOR_CATALOG.map((d) => [d.id, d]),
) as Record<DecorId, DecorDef>;

export const DECOR_FRAME_MAP: Record<DecorId, { sheet: DecorSheetKey; frame: number }> = Object.fromEntries(
  DECOR_CATALOG.map((d) => [d.id, { sheet: d.sheet, frame: d.frame }]),
) as Record<DecorId, { sheet: DecorSheetKey; frame: number }>;
