/**
 * Cozy woodland garden decorations (`KG-030`).
 * Frame indices correspond to `decor_sheet.png`:
 * 0 = cushion, 1 = lantern, 2 = fish_shrine, 3 = campfire,
 * 4 = scratch_post, 5 = wood_bench, 6 = sakura_tree, 7 = cardboard_fort
 */
export type DecorId =
  | 'cushion'
  | 'lantern'
  | 'fish_shrine'
  | 'campfire'
  | 'scratch_post'
  | 'wood_bench'
  | 'sakura_tree'
  | 'cardboard_fort';

export interface DecorDef {
  id: DecorId;
  name: string;
  nameVi: string;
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
  {
    id: 'cushion',
    name: 'Velvet Cushion',
    nameVi: 'Đệm Nhung Êm',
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
];

export const DECOR_MAP: Record<DecorId, DecorDef> = Object.fromEntries(
  DECOR_CATALOG.map((d) => [d.id, d]),
) as Record<DecorId, DecorDef>;
