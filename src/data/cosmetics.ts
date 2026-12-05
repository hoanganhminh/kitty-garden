export type CosmeticSlot = 'hat' | 'weapon' | 'trail';

export interface HatDef {
  id: string;
  name: string;
  nameVi: string;
  sheet?: 'hats_sheet' | 'hats_sheet_2' | 'hats_sheet_3'; // defaults to 'hats_sheet'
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
  sheet?: 'weapons_sheet' | 'weapons_sheet_2' | 'weapons_sheet_3'; // defaults to 'weapons_sheet'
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
  // 14 expansion hats (hats_sheet_3, frames 0..13 — featuring Vietnamese Tết & Festival Pack!)
  { id: 'non_la', name: 'Nón Lá', nameVi: 'Nón Lá Quê', sheet: 'hats_sheet_3', frame: 0, cost: 65, hpBonus: 22, atkBonus: 4, flavor: 'Hand-stitched palm leaf shade for cozy sunny naps.', flavorVi: 'Chóp lá cọ mộc mạc, che nắng câu cá bao mát.' },
  { id: 'khan_dong', name: 'Tết Turban', nameVi: 'Khăn Đóng Tết', sheet: 'hats_sheet_3', frame: 1, cost: 120, hpBonus: 38, atkBonus: 9, flavor: 'Velvet red & gold pleats—ready for lucky envelopes!', flavorVi: 'Vành đỏ viền vàng cực bảnh—xin lì xì hết sẩy!' },
  { id: 'tet_blossom', name: 'Peach Crown', nameVi: 'Vương Miện Đào Mai', sheet: 'hats_sheet_3', frame: 2, cost: 165, hpBonus: 44, atkBonus: 12, flavor: 'Twin spring blossoms bringing luck & full fish bowls.', flavorVi: 'Hoa đào hoa mai đua nở, rước lộc đầy bát cá.' },
  { id: 'star_lantern', name: 'Star Lantern', nameVi: 'Đèn Ông Sao', sheet: 'hats_sheet_3', frame: 3, cost: 145, hpBonus: 36, atkBonus: 11, flavor: 'Glowing Mid-Autumn star—mooncake crumbs optional.', flavorVi: 'Tỏa sáng đêm Trung Thu—tặng kèm mơ ước bánh nướng.' },
  { id: 'santa_cap', name: 'Santa Cap', nameVi: 'Mũ Ông Già Noel', sheet: 'hats_sheet_3', frame: 4, cost: 135, hpBonus: 42, atkBonus: 8, flavor: 'Fluffy pom-pom bobs wildly down every chimney.', flavorVi: 'Quả bông trắng lúc lắc, chuyên phát cá mòi đêm đông.' },
  { id: 'pumpkin_mask', name: 'Pumpkin Helm', nameVi: 'Mũ Bí Ngô', sheet: 'hats_sheet_3', frame: 5, cost: 150, hpBonus: 52, atkBonus: 7, flavor: 'Spooky carved grin! Trick or treat? Give sardines.', flavorVi: 'Mặt bí ngô siêu ngầu! Cho cá hay bị cào ghế đây?' },
  { id: 'reindeer_antlers', name: 'Antler Bells', nameVi: 'Sừng Tuần Lộc', sheet: 'hats_sheet_3', frame: 6, cost: 175, hpBonus: 40, atkBonus: 13, flavor: 'Jingles merrily, ruining every single stealth ambush.', flavorVi: 'Leng keng vui tai, phá hỏng toàn bộ kế hoạch lén lút.' },
  { id: 'bubble_diver', name: 'Bubble Dome', nameVi: 'Mũ Bóng Biển', sheet: 'hats_sheet_3', frame: 7, cost: 230, hpBonus: 68, atkBonus: 12, flavor: 'Keeps whiskers bone-dry inside sunken coral reefs.', flavorVi: 'Giữ ria mèo khô ráo tuyệt đối khi lặn rạn san hô.' },
  { id: 'dragon_horns', name: 'Dragon Horns', nameVi: 'Sừng Rồng Mèo', sheet: 'hats_sheet_3', frame: 8, cost: 460, hpBonus: 92, atkBonus: 22, flavor: 'Blessed by Aurelion Whisker with eternal sunset fire!', flavorVi: 'Phúc lành từ Rồng Mèo Thiên Giới—ngầu phát sáng!' },
  { id: 'astral_wizard', name: 'Moon Wizard', nameVi: 'Mũ Cú Ánh Sao', sheet: 'hats_sheet_3', frame: 9, cost: 320, hpBonus: 58, atkBonus: 20, flavor: 'Stitched with star charts. Still cannot find the tuna.', flavorVi: 'Thêu bản đồ sao lấp lánh—vẫn tìm chưa ra hộp cá ngừ.' },
  { id: 'pirate_bicorne', name: 'Pirate Hat', nameVi: 'Mũ Đô Đốc Cua', sheet: 'hats_sheet_3', frame: 10, cost: 245, hpBonus: 54, atkBonus: 16, flavor: 'Official harbor captain hat. Zero fish tax allowed!', flavorVi: 'Mũ thuyền trưởng chính hiệu. Miễn thuế cá toàn cảng!' },
  { id: 'acorn_beret', name: 'Acorn Beret', nameVi: 'Mũ Hạt Sồi', sheet: 'hats_sheet_3', frame: 11, cost: 85, hpBonus: 28, atkBonus: 5, flavor: 'Autumn chic straight from Willow Pond’s oldest oak.', flavorVi: 'Chuẩn gu mùa thu hái từ cây sồi già Vườn Ao Liễu.' },
  { id: 'teacup_hat', name: 'Matcha Cup', nameVi: 'Mũ Tách Trà', sheet: 'hats_sheet_3', frame: 12, cost: 195, hpBonus: 50, atkBonus: 14, flavor: 'Warm frothy matcha balanced with one calm braincell.', flavorVi: 'Đội tách trà xanh bốc khói bằng một tế bào não bình tĩnh.' },
  { id: 'frog_crown', name: 'Frog Hood', nameVi: 'Mũ Ếch Vàng', sheet: 'hats_sheet_3', frame: 13, cost: 285, hpBonus: 74, atkBonus: 16, flavor: 'Royal golden ribbit—instant VIP on every lily pad!', flavorVi: 'Ộp ộp hoàng kim—vé VIP trên mọi chiếc lá sen!' },
];

export const SEASONAL_HAT_IDS: readonly string[] = [
  'non_la',
  'khan_dong',
  'tet_blossom',
  'star_lantern',
  'santa_cap',
  'pumpkin_mask',
  'reindeer_antlers',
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
  // 6 expansion weapons (weapons_sheet_3, frames 0..5)
  { id: 'li_xi_fan', name: 'Lì Xì Fan', nameVi: 'Quạt Lì Xì Tết', sheet: 'weapons_sheet_3', frame: 0, cost: 110, atkBonus: 15, critBonus: 0.14, flavor: 'Flutters lucky red envelopes straight into battle!', flavorVi: 'Phất nhẹ một cái là bay rợp trời bao lì xì đỏ!' },
  { id: 'star_staff', name: 'Star Staff', nameVi: 'Gậy Đèn Ông Sao', sheet: 'weapons_sheet_3', frame: 1, cost: 180, atkBonus: 22, critBonus: 0.17, flavor: 'Dazzles grumpy crows with festival lantern sparks.', flavorVi: 'Chiếu lóa mắt bầy quạ bằng ánh sao đêm rằm.' },
  { id: 'candy_cane', name: 'Candy Cane', nameVi: 'Gậy Kẹo Giáng Sinh', sheet: 'weapons_sheet_3', frame: 2, cost: 155, atkBonus: 19, critBonus: 0.15, flavor: 'Minty striped bonk stick. Slightly sticky after duels.', flavorVi: 'Gậy bạc hà sọc đỏ—đánh xong hơi dính lông một xíu.' },
  { id: 'frost_popsicle', name: 'Fish Popsicle', nameVi: 'Chày Cá Đông Lạnh', sheet: 'weapons_sheet_3', frame: 3, cost: 340, atkBonus: 34, critBonus: 0.2, flavor: 'Inspired by Lord Shiver. Instant villain brainfreeze!', flavorVi: 'Hàng hiệu Lãnh Chúa Cánh Cụt—gõ cái là ê răng ngay!' },
  { id: 'coral_trident', name: 'Coral Trident', nameVi: 'Đinh Ba San Hô', sheet: 'weapons_sheet_3', frame: 4, cost: 420, atkBonus: 40, critBonus: 0.23, flavor: 'Forks three giant sardines at once with regal grace.', flavorVi: 'Xiên một phát ba con cá mòi bự đầy khí chất đại dương.' },
  { id: 'celestial_blade', name: 'Sunblade', nameVi: 'Thánh Kiếm Hoàng Hôn', sheet: 'weapons_sheet_3', frame: 5, cost: 540, atkBonus: 52, critBonus: 0.28, flavor: 'Forged from golden sunset rays—ultimate feast blade!', flavorVi: 'Rèn từ tia nắng hoàng hôn rực rỡ—bảo vệ mọi bữa tiệc!' },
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
