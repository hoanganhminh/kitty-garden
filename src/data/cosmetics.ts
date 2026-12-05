export type CosmeticSlot = 'hat' | 'weapon' | 'trail';

export interface HatDef {
  id: string;
  name: string;
  nameVi: string;
  sheet?: 'hats_sheet' | 'hats_sheet_2'; // defaults to 'hats_sheet'
  frame: number;
  cost: number;
  hpBonus: number;
  atkBonus: number;
  flavor: string;
  flavorVi: string;
}

export interface WeaponDef {
  id: string;
  name: string;
  nameVi: string;
  sheet?: 'weapons_sheet' | 'weapons_sheet_2'; // defaults to 'weapons_sheet'
  frame: number;
  cost: number;
  atkBonus: number;
  critBonus: number;
  flavor: string;
  flavorVi: string;
}

export interface TrailDef {
  id: string;
  name: string;
  nameVi: string;
  particleFrame: number; // -1 = none
  tint: number;
  cost: number;
  flavor: string;
  flavorVi: string;
}

export const HATS: readonly HatDef[] = [
  { id: 'none', name: 'Bare Ears', nameVi: 'Tai Trần', frame: 0, cost: 0, hpBonus: 0, atkBonus: 0, flavor: 'Maximum ear wiggle freedom.', flavorVi: 'Tự do vểnh tai, bắt sóng tiếng khui pate cực nhạy.' },
  { id: 'knight_helm', name: 'Knight Helm', nameVi: 'Mũ Hiệp Sĩ', frame: 1, cost: 0, hpBonus: 20, atkBonus: 2, flavor: 'Oversized iron helm with dramatic red plume.', flavorVi: 'Mũ sắt hơi rộng kèm chỏm lông đỏ tung bay rất kịch tính.' },
  { id: 'straw_hat', name: 'Fisher Straw', nameVi: 'Nón Lá Câu', frame: 3, cost: 35, hpBonus: 12, atkBonus: 1, flavor: 'Woven by Grandpa Biscuit for sunny piers.', flavorVi: 'Ông Nội Bánh Quy tự đan cho những chiều ngồi cầu gỗ nắng ấm.' },
  { id: 'frog_hood', name: 'Froggy Hood', nameVi: 'Mũ Ếch Xanh', frame: 2, cost: 55, hpBonus: 24, atkBonus: 3, flavor: 'Ribbit. Surprisingly cozy in tall grass.', flavorVi: 'Ộp ộp. Trốn trong bụi cỏ cao vừa ấm vừa ngụy trang hết sẩy.' },
  { id: 'pirate_bandana', name: 'Pirate Bandana', nameVi: 'Khăn Hải Tặc', frame: 7, cost: 70, hpBonus: 14, atkBonus: 6, flavor: 'Arrr! Give back the shiny sardines!', flavorVi: 'Gừừừ! Khôn hồn thì nộp ngay đàn cá mòi lấp lánh!' },
  { id: 'box_armor', name: 'Cardboard Box', nameVi: 'Giáp Hộp Carton', frame: 5, cost: 85, hpBonus: 48, atkBonus: 0, flavor: 'If it fits, it tanks.', flavorVi: 'Vừa người là chui, chui vào là cân cả thế giới.' },
  { id: 'sushi_band', name: 'Sushi Headband', nameVi: 'Băng Đô Sushi', frame: 8, cost: 110, hpBonus: 22, atkBonus: 7, flavor: 'Fresh salmon nigiri balanced with zen poise.', flavorVi: 'Đội miếng cá hồi tươi mà không lén ăn—đỉnh cao thiền định.' },
  { id: 'wizard_hat', name: 'Starry Wizard', nameVi: 'Mũ Pháp Sư', frame: 4, cost: 140, hpBonus: 20, atkBonus: 10, flavor: 'Smells faintly of chamomile and stardust.', flavorVi: 'Thoang thoảng mùi trà hoa cúc, bụi sao và chút cỏ mèo.' },
  { id: 'astro_bubble', name: 'Astro Dome', nameVi: 'Mũ Phi Hành Gia', frame: 9, cost: 200, hpBonus: 55, atkBonus: 8, flavor: 'Purrs echo delightfully inside the glass.', flavorVi: 'Tiếng rừ rừ vang vọng cực đã bên trong vòm kính.' },
  { id: 'sardine_crown', name: 'Sardine Crown', nameVi: 'Vương Miện Cá', frame: 6, cost: 350, hpBonus: 65, atkBonus: 15, flavor: 'The legendary replica of Willow Pond!', flavorVi: 'Bản sao huyền thoại của Vườn Ao Liễu—chói lóa mọi ánh nhìn!' },
  // 8 expansion hats (hats_sheet_2: 0=chef, 1=kabuto, 2=shroom, 3=bee, 4=witch, 5=lantern, 6=wreath, 7=melon)
  { id: 'chef_toque', name: 'Chef Toque', nameVi: 'Mũ Đầu Bếp', sheet: 'hats_sheet_2', frame: 0, cost: 65, hpBonus: 18, atkBonus: 5, flavor: 'Secret ingredient: one stray orange whisker.', flavorVi: 'Gia vị bí mật: một cọng ria mèo cam rớt vô tình.' },
  { id: 'flower_wreath', name: 'Daisy Wreath', nameVi: 'Vòng Hoa Cúc', sheet: 'hats_sheet_2', frame: 6, cost: 75, hpBonus: 32, atkBonus: 3, flavor: 'Attracts butterflies and suspiciously polite bees.', flavorVi: 'Hút bướm lượn vòng vòng và mấy bé ong siêu lịch sự.' },
  { id: 'mushroom_cap', name: 'Toadstool Cap', nameVi: 'Mũ Nấm Đỏ', sheet: 'hats_sheet_2', frame: 2, cost: 95, hpBonus: 42, atkBonus: 4, flavor: 'Bouncy polka-dot umbrella for cozy drizzle naps.', flavorVi: 'Chiếc ô chấm bi núng nính để ngủ gật giữa trời mưa phùn.' },
  { id: 'melon_helm', name: 'Melon Helmet', nameVi: 'Mũ Dưa Hấu', sheet: 'hats_sheet_2', frame: 7, cost: 105, hpBonus: 50, atkBonus: 2, flavor: 'Hollowed out during lunch. Smells refreshingly heroic!', flavorVi: 'Vừa khoét ăn tráng miệng hồi trưa. Thơm mát mà cứng bất ngờ!' },
  { id: 'bee_hood', name: 'Bumble Hood', nameVi: 'Mũ Ong Béo', sheet: 'hats_sheet_2', frame: 3, cost: 125, hpBonus: 28, atkBonus: 8, flavor: 'Bzz-meow! Tiny antennae bob violently during sprints.', flavorVi: 'Vo ve meo! Đôi râu nhỏ rung bần bật mỗi khi chạy nước rút.' },
  { id: 'lantern_hat', name: 'Lantern Hat', nameVi: 'Mũ Đèn Lồng', sheet: 'hats_sheet_2', frame: 5, cost: 155, hpBonus: 36, atkBonus: 10, flavor: 'Cozy paper glow so you never trip over Midnight at dusk.', flavorVi: 'Tỏa sáng ấm áp để tối khỏi vấp trúng Mực Đêm trong bụi cỏ.' },
  { id: 'witch_bow', name: 'Witchy Bow', nameVi: 'Nơ Phù Thủy', sheet: 'hats_sheet_2', frame: 4, cost: 185, hpBonus: 32, atkBonus: 13, flavor: 'Oversized ribbon knotted with mischievous dusk magic.', flavorVi: 'Chiếc nơ siêu to thắt bằng phép thuật tinh nghịch lúc chạng vạng.' },
  { id: 'samurai_kabuto', name: 'Kabuto Helm', nameVi: 'Mũ Samurai', sheet: 'hats_sheet_2', frame: 1, cost: 260, hpBonus: 60, atkBonus: 13, flavor: 'Golden crescent horns forged for the honor of dinner!', flavorVi: 'Cặp sừng trăng khuyết vàng rực, rèn nên vì danh dự bữa tối!' },
];

export const WEAPONS: readonly WeaponDef[] = [
  { id: 'none', name: 'Soft Paws', nameVi: 'Chân Mềm', frame: 0, cost: 0, atkBonus: 0, critBonus: 0, flavor: 'Gentle baps only.', flavorVi: 'Chỉ vỗ yêu nhẹ nhàng bằng đệm thịt hồng hào.' },
  { id: 'knight_sword', name: 'Tiny Sword', nameVi: 'Kiếm Nhỏ', frame: 1, cost: 0, atkBonus: 5, critBonus: 0.05, flavor: 'Shiny, pointy, slightly smaller than a trout.', flavorVi: 'Sáng bóng, sắc bén, và ngắn hơn con cá hồi một xíu.' },
  { id: 'bamboo_rod', name: 'Bamboo Rod', nameVi: 'Cần Trúc', frame: 2, cost: 30, atkBonus: 4, critBonus: 0.08, flavor: 'Double duty: catches carp and pokes crows.', flavorVi: 'Đa năng hai trong một: sáng câu cá chép, chiều chọc mấy con quạ.' },
  { id: 'baguette', name: 'Stale Baguette', nameVi: 'Bánh Mì Cứng', frame: 3, cost: 65, atkBonus: 9, critBonus: 0.1, flavor: 'Baked three sunsets ago. Indestructible.', flavorVi: 'Nướng từ ba mùa hoàng hôn trước. Đập không sứt một mẩu.' },
  { id: 'fishbone', name: 'Mega Fishbone', nameVi: 'Xương Cá Bự', frame: 4, cost: 120, atkBonus: 14, critBonus: 0.12, flavor: 'Souvenir from a very satisfying dinner.', flavorVi: 'Kỷ niệm từ một bữa tối no căng rốn.' },
  { id: 'star_wand', name: 'Starlight Wand', nameVi: 'Đũa Ánh Sao', frame: 5, cost: 190, atkBonus: 20, critBonus: 0.18, flavor: 'Channels pure golden sunset sparkles.', flavorVi: 'Triệu hồi những tia nắng hoàng hôn lấp lánh thuần khiết.' },
  // 4 expansion weapons (weapons_sheet_2: 0=spatula, 1=fan, 2=katana, 3=spoon)
  { id: 'giant_spoon', name: 'Giant Spoon', nameVi: 'Muỗng Khổng Lồ', sheet: 'weapons_sheet_2', frame: 3, cost: 55, atkBonus: 7, critBonus: 0.09, flavor: 'Technically for soup. Mostly for dramatic bonks.', flavorVi: 'Lý thuyết là để múc súp. Thực tế để gõ đầu quạ kêu boong.' },
  { id: 'spatula', name: 'Grill Spatula', nameVi: 'Xẻng Nướng Cá', sheet: 'weapons_sheet_2', frame: 0, cost: 95, atkBonus: 12, critBonus: 0.11, flavor: 'Flips sardines and grumpy crows with equal wrist flair.', flavorVi: 'Lật cá mòi hay hất văng quạ quạu đều mượt như nhau.' },
  { id: 'sakura_fan', name: 'Sakura Fan', nameVi: 'Quạt Hoa Đào', sheet: 'weapons_sheet_2', frame: 1, cost: 150, atkBonus: 17, critBonus: 0.16, flavor: 'A polite breeze—followed by an extremely rude crit.', flavorVi: 'Một làn gió thoảng lịch sự—kèm cú chí mạng hơi bị đau.' },
  { id: 'golden_katana', name: 'Golden Katana', nameVi: 'Kiếm Vàng Katana', sheet: 'weapons_sheet_2', frame: 2, cost: 290, atkBonus: 28, critBonus: 0.22, flavor: 'Folded 1,000 times to slice sushi and gull egos alike.', flavorVi: 'Rèn gấp nghìn lần để thái sushi lẫn sĩ diện của hải âu.' },
];

export const TRAILS: readonly TrailDef[] = [
  { id: 'none', name: 'No Aura', nameVi: 'Không', particleFrame: -1, tint: 0xffffff, cost: 0, flavor: 'Stealthy pawsteps.', flavorVi: 'Bước chân êm ru, không một tiếng động.' },
  { id: 'leaf', name: 'Oak Leaves', nameVi: 'Lá Sồi Bay', particleFrame: 1, tint: 0x95b254, cost: 40, flavor: 'Fluttering meadow breeze wherever you trot.', flavorVi: 'Mỗi bước lon ton đều kéo theo làn gió đồng cỏ mát rượi.' },
  { id: 'bubble', name: 'Pond Bubbles', nameVi: 'Bong Bóng Nước', particleFrame: 3, tint: 0xb8f2ff, cost: 60, flavor: 'Pop! Pop! Fresh out of the koi pond.', flavorVi: 'Bụp! Bụp! Tươi rói như vừa nhảy khỏi ao cá koi.' },
  { id: 'petal', name: 'Sakura Petals', nameVi: 'Cánh Hoa Đào', particleFrame: 4, tint: 0xffb3cf, cost: 95, flavor: 'Main-character anime breeze included.', flavorVi: 'Tặng kèm hiệu ứng gió thổi chuẩn nhân vật chính anime.' },
  { id: 'sparkle', name: 'Golden Stars', nameVi: 'Sao Lấp Lánh', particleFrame: 2, tint: 0xffe478, cost: 130, flavor: 'Baron Crow hates how shiny this is.', flavorVi: 'Nam Tước Quạ cay cú lắm vì chẳng được chói bằng.' },
  { id: 'ember', name: 'Sunset Embers', nameVi: 'Tàn Lửa Hoàng Hôn', particleFrame: 7, tint: 0xff8b4d, cost: 175, flavor: 'Warm glowing sparks from the evening hearth.', flavorVi: 'Đốm lửa ấm áp như ngồi cạnh lò sưởi lúc chạng vạng.' },
  { id: 'heart_trail', name: 'Purr Hearts', nameVi: 'Tim Bay Phấp Phới', particleFrame: 0, tint: 0xff8fb8, cost: 115, flavor: 'Tiny pink hearts trail after every headpat-powered step.', flavorVi: 'Từng trái tim hồng rớt theo mỗi bước chân đầy năng lượng nựng.' },
  { id: 'coin_trail', name: 'Coin Shower', nameVi: 'Mưa Xu Hoàng Kim', particleFrame: 5, tint: 0xffe266, cost: 220, flavor: 'Pure decorative sparkle—please don’t try to spend them.', flavorVi: 'Lấp lánh cho sang chảnh thôi—đừng cúi xuống nhặt xài nhé.' },
];

export const HAT_MAP = Object.fromEntries(HATS.map((h) => [h.id, h])) as Record<string, HatDef>;
export const WEAPON_MAP = Object.fromEntries(WEAPONS.map((w) => [w.id, w])) as Record<string, WeaponDef>;
export const TRAIL_MAP = Object.fromEntries(TRAILS.map((t) => [t.id, t])) as Record<string, TrailDef>;
