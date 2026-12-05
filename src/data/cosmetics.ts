export type CosmeticSlot = 'hat' | 'weapon' | 'trail';

export interface HatDef {
  id: string;
  name: string;
  nameVi: string;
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
];

export const WEAPONS: readonly WeaponDef[] = [
  { id: 'none', name: 'Soft Paws', nameVi: 'Chân Mềm', frame: 0, cost: 0, atkBonus: 0, critBonus: 0, flavor: 'Gentle baps only.', flavorVi: 'Chỉ vỗ yêu nhẹ nhàng bằng đệm thịt hồng hào.' },
  { id: 'knight_sword', name: 'Tiny Sword', nameVi: 'Kiếm Nhỏ', frame: 1, cost: 0, atkBonus: 5, critBonus: 0.05, flavor: 'Shiny, pointy, slightly smaller than a trout.', flavorVi: 'Sáng bóng, sắc bén, và ngắn hơn con cá hồi một xíu.' },
  { id: 'bamboo_rod', name: 'Bamboo Rod', nameVi: 'Cần Trúc', frame: 2, cost: 30, atkBonus: 4, critBonus: 0.08, flavor: 'Double duty: catches carp and pokes crows.', flavorVi: 'Đa năng hai trong một: sáng câu cá chép, chiều chọc mấy con quạ.' },
  { id: 'baguette', name: 'Stale Baguette', nameVi: 'Bánh Mì Cứng', frame: 3, cost: 65, atkBonus: 9, critBonus: 0.1, flavor: 'Baked three sunsets ago. Indestructible.', flavorVi: 'Nướng từ ba mùa hoàng hôn trước. Đập không sứt một mẩu.' },
  { id: 'fishbone', name: 'Mega Fishbone', nameVi: 'Xương Cá Bự', frame: 4, cost: 120, atkBonus: 14, critBonus: 0.12, flavor: 'Souvenir from a very satisfying dinner.', flavorVi: 'Kỷ niệm từ một bữa tối no căng rốn.' },
  { id: 'star_wand', name: 'Starlight Wand', nameVi: 'Đũa Ánh Sao', frame: 5, cost: 190, atkBonus: 20, critBonus: 0.18, flavor: 'Channels pure golden sunset sparkles.', flavorVi: 'Triệu hồi những tia nắng hoàng hôn lấp lánh thuần khiết.' },
];

export const TRAILS: readonly TrailDef[] = [
  { id: 'none', name: 'No Aura', nameVi: 'Không', particleFrame: -1, tint: 0xffffff, cost: 0, flavor: 'Stealthy pawsteps.', flavorVi: 'Bước chân êm ru, không một tiếng động.' },
  { id: 'leaf', name: 'Oak Leaves', nameVi: 'Lá Sồi Bay', particleFrame: 1, tint: 0x95b254, cost: 40, flavor: 'Fluttering meadow breeze wherever you trot.', flavorVi: 'Mỗi bước lon ton đều kéo theo làn gió đồng cỏ mát rượi.' },
  { id: 'bubble', name: 'Pond Bubbles', nameVi: 'Bong Bóng Nước', particleFrame: 3, tint: 0xb8f2ff, cost: 60, flavor: 'Pop! Pop! Fresh out of the koi pond.', flavorVi: 'Bụp! Bụp! Tươi rói như vừa nhảy khỏi ao cá koi.' },
  { id: 'petal', name: 'Sakura Petals', nameVi: 'Cánh Hoa Đào', particleFrame: 4, tint: 0xffb3cf, cost: 95, flavor: 'Main-character anime breeze included.', flavorVi: 'Tặng kèm hiệu ứng gió thổi chuẩn nhân vật chính anime.' },
  { id: 'sparkle', name: 'Golden Stars', nameVi: 'Sao Lấp Lánh', particleFrame: 2, tint: 0xffe478, cost: 130, flavor: 'Baron Crow hates how shiny this is.', flavorVi: 'Nam Tước Quạ cay cú lắm vì chẳng được chói bằng.' },
  { id: 'ember', name: 'Sunset Embers', nameVi: 'Tàn Lửa Hoàng Hôn', particleFrame: 7, tint: 0xff8b4d, cost: 175, flavor: 'Warm glowing sparks from the evening hearth.', flavorVi: 'Đốm lửa ấm áp như ngồi cạnh lò sưởi lúc chạng vạng.' },
];

export const HAT_MAP = Object.fromEntries(HATS.map((h) => [h.id, h])) as Record<string, HatDef>;
export const WEAPON_MAP = Object.fromEntries(WEAPONS.map((w) => [w.id, w])) as Record<string, WeaponDef>;
export const TRAIL_MAP = Object.fromEntries(TRAILS.map((t) => [t.id, t])) as Record<string, TrailDef>;
