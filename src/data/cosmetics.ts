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
}

export interface TrailDef {
  id: string;
  name: string;
  nameVi: string;
  particleFrame: number; // -1 = none
  tint: number;
  cost: number;
  flavor: string;
}

export const HATS: readonly HatDef[] = [
  { id: 'none', name: 'Bare Ears', nameVi: 'Tai Trần', frame: 0, cost: 0, hpBonus: 0, atkBonus: 0, flavor: 'Maximum ear wiggle freedom.' },
  { id: 'knight_helm', name: 'Knight Helm', nameVi: 'Mũ Hiệp Sĩ', frame: 1, cost: 0, hpBonus: 20, atkBonus: 2, flavor: 'Oversized iron helm with dramatic red plume.' },
  { id: 'straw_hat', name: 'Fisher Straw', nameVi: 'Nón Lá Câu', frame: 3, cost: 35, hpBonus: 12, atkBonus: 1, flavor: 'Woven by Grandpa Biscuit for sunny piers.' },
  { id: 'frog_hood', name: 'Froggy Hood', nameVi: 'Mũ Ếch Xanh', frame: 2, cost: 55, hpBonus: 24, atkBonus: 3, flavor: 'Ribbit. Surprisingly cozy in tall grass.' },
  { id: 'pirate_bandana', name: 'Pirate Bandana', nameVi: 'Khăn Hải Tặc', frame: 7, cost: 70, hpBonus: 14, atkBonus: 6, flavor: 'Arrr! Give back the shiny sardines!' },
  { id: 'box_armor', name: 'Cardboard Box', nameVi: 'Giáp Hộp Carton', frame: 5, cost: 85, hpBonus: 48, atkBonus: 0, flavor: 'If it fits, it tanks.' },
  { id: 'sushi_band', name: 'Sushi Headband', nameVi: 'Băng Đô Sushi', frame: 8, cost: 110, hpBonus: 22, atkBonus: 7, flavor: 'Fresh salmon nigiri balanced with zen poise.' },
  { id: 'wizard_hat', name: 'Starry Wizard', nameVi: 'Mũ Pháp Sư', frame: 4, cost: 140, hpBonus: 20, atkBonus: 10, flavor: 'Smells faintly of chamomile and stardust.' },
  { id: 'astro_bubble', name: 'Astro Dome', nameVi: 'Mũ Phi Hành Gia', frame: 9, cost: 200, hpBonus: 55, atkBonus: 8, flavor: 'Purrs echo delightfully inside the glass.' },
  { id: 'sardine_crown', name: 'Sardine Crown', nameVi: 'Vương Miện Cá', frame: 6, cost: 350, hpBonus: 65, atkBonus: 15, flavor: 'The legendary replica of Willow Pond!' },
];

export const WEAPONS: readonly WeaponDef[] = [
  { id: 'none', name: 'Soft Paws', nameVi: 'Chân Mềm', frame: 0, cost: 0, atkBonus: 0, critBonus: 0, flavor: 'Gentle baps only.' },
  { id: 'knight_sword', name: 'Tiny Sword', nameVi: 'Kiếm Nhỏ', frame: 1, cost: 0, atkBonus: 5, critBonus: 0.05, flavor: 'Shiny, pointy, slightly smaller than a trout.' },
  { id: 'bamboo_rod', name: 'Bamboo Rod', nameVi: 'Cần Trúc', frame: 2, cost: 30, atkBonus: 4, critBonus: 0.08, flavor: 'Double duty: catches carp and pokes crows.' },
  { id: 'baguette', name: 'Stale Baguette', nameVi: 'Bánh Mì Cứng', frame: 3, cost: 65, atkBonus: 9, critBonus: 0.1, flavor: 'Baked three sunsets ago. Indestructible.' },
  { id: 'fishbone', name: 'Mega Fishbone', nameVi: 'Xương Cá Bự', frame: 4, cost: 120, atkBonus: 14, critBonus: 0.12, flavor: 'Souvenir from a very satisfying dinner.' },
  { id: 'star_wand', name: 'Starlight Wand', nameVi: 'Đũa Ánh Sao', frame: 5, cost: 190, atkBonus: 20, critBonus: 0.18, flavor: 'Channels pure golden sunset sparkles.' },
];

export const TRAILS: readonly TrailDef[] = [
  { id: 'none', name: 'No Aura', nameVi: 'Không', particleFrame: -1, tint: 0xffffff, cost: 0, flavor: 'Stealthy pawsteps.' },
  { id: 'leaf', name: 'Oak Leaves', nameVi: 'Lá Sồi Bay', particleFrame: 1, tint: 0x95b254, cost: 40, flavor: 'Fluttering meadow breeze wherever you trot.' },
  { id: 'bubble', name: 'Pond Bubbles', nameVi: 'Bong Bóng Nước', particleFrame: 3, tint: 0xb8f2ff, cost: 60, flavor: 'Pop! Pop! Fresh out of the koi pond.' },
  { id: 'petal', name: 'Sakura Petals', nameVi: 'Cánh Hoa Đào', particleFrame: 4, tint: 0xffb3cf, cost: 95, flavor: 'Main-character anime breeze included.' },
  { id: 'sparkle', name: 'Golden Stars', nameVi: 'Sao Lấp Lánh', particleFrame: 2, tint: 0xffe478, cost: 130, flavor: 'Baron Crow hates how shiny this is.' },
  { id: 'ember', name: 'Sunset Embers', nameVi: 'Tàn Lửa Hoàng Hôn', particleFrame: 7, tint: 0xff8b4d, cost: 175, flavor: 'Warm glowing sparks from the evening hearth.' },
];

export const HAT_MAP = Object.fromEntries(HATS.map((h) => [h.id, h])) as Record<string, HatDef>;
export const WEAPON_MAP = Object.fromEntries(WEAPONS.map((w) => [w.id, w])) as Record<string, WeaponDef>;
export const TRAIL_MAP = Object.fromEntries(TRAILS.map((t) => [t.id, t])) as Record<string, TrailDef>;
