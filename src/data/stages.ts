export type EnemyId =
  | 'crow'
  | 'slime'
  | 'crab'
  | 'raccoon'
  | 'baron_crow'
  | 'king_slime'
  | 'admiral_crab'
  | 'ronin_raccoon'
  | 'emperor_seagull'
  | 'ember_beetle'
  | 'cinder_imp'
  | 'frost_puffin'
  | 'glacier_walrus'
  | 'magma_tortoise'
  | 'yeti_penguin';

export type EnemySheetKey = 'enemies_sheet' | 'enemies_2' | 'bosses_sheet' | 'bosses_2';

export interface EnemyDef {
  id: EnemyId;
  name: string;
  nameVi: string;
  sheet?: EnemySheetKey; // defaults to 'enemies_sheet'
  rowIndex: number;
  hp: number;
  atk: number;
  moveSpeed: number;
  attackRange: number;
  attackInterval: number;
  rewardCoins: number;
  rewardEnergy: number;
  isBoss?: boolean;
  scale?: number;
  splitsInto?: EnemyId;
  splitCount?: number;
  armor?: number; // 0..0.5 fractional damage reduction
  chillSlow?: number; // 0..0.5 fractional slow on hit
  knockbackResist?: number; // 0..1 knockback resistance
}

export interface WaveSpawn {
  timeSec: number;
  enemyId: EnemyId;
  count: number;
  spacingSec: number;
}

export interface BiomeTint {
  far: number;
  mid: number;
  road: number;
  clouds: number;
}

export interface StageDef {
  id: string;
  chapter: number;
  number: number;
  name: string;
  nameVi: string;
  subtitle: string;
  skyPreset: 'sunset' | 'dusk' | 'sakura' | 'day' | 'night' | 'volcano' | 'aurora';
  biomeTint?: BiomeTint;
  enemyBaseHp: number;
  rewardCoins: number;
  firstClearBonus: number;
  recommendedLv: number;
  waves: readonly WaveSpawn[];
  bossId?: EnemyId;
}

export const CHAPTERS: readonly { id: number; name: string; nameVi: string }[] = [
  { id: 1, name: 'Sunset Gate', nameVi: 'Cổng Hoàng Hôn' },
  { id: 2, name: 'Mossy Aqueduct', nameVi: 'Cầu Nước Rêu' },
  { id: 3, name: 'Sunset Harbor', nameVi: 'Cảng Hoàng Hôn' },
  { id: 4, name: 'Sakura Bridge', nameVi: 'Cầu Hoa Đào' },
  { id: 5, name: 'Golden Belfry', nameVi: 'Tháp Hoàng Kim' },
  { id: 6, name: 'Volcano Forge', nameVi: 'Lò Rèn Núi Lửa' },
  { id: 7, name: 'Frost Glacier', nameVi: 'Sông Băng Cực Quang' },
];

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  crow: {
    id: 'crow',
    name: 'Grumpy Crow',
    nameVi: 'Quạ Quạu',
    rowIndex: 0,
    hp: 65,
    atk: 10,
    moveSpeed: 38,
    attackRange: 22,
    attackInterval: 0.95,
    rewardCoins: 6,
    rewardEnergy: 12,
  },
  slime: {
    id: 'slime',
    name: 'Moss Slime',
    nameVi: 'Slime Rêu',
    rowIndex: 1,
    hp: 115,
    atk: 12,
    moveSpeed: 26,
    attackRange: 20,
    attackInterval: 1.15,
    rewardCoins: 9,
    rewardEnergy: 16,
  },
  crab: {
    id: 'crab',
    name: 'Tin Pinch Crab',
    nameVi: 'Cua Sắt',
    rowIndex: 2,
    hp: 170,
    atk: 18,
    moveSpeed: 30,
    attackRange: 24,
    attackInterval: 1.0,
    rewardCoins: 14,
    rewardEnergy: 22,
  },
  raccoon: {
    id: 'raccoon',
    name: 'Bandit Raccoon',
    nameVi: 'Gấu Mèo Đạo Chích',
    rowIndex: 3,
    hp: 130,
    atk: 24,
    moveSpeed: 50,
    attackRange: 26,
    attackInterval: 0.72,
    rewardCoins: 16,
    rewardEnergy: 24,
  },
  baron_crow: {
    id: 'baron_crow',
    name: 'Baron Crow',
    nameVi: 'Nam Tước Quạ',
    rowIndex: 4,
    hp: 540,
    atk: 28,
    moveSpeed: 28,
    attackRange: 34,
    attackInterval: 1.1,
    rewardCoins: 90,
    rewardEnergy: 45,
    isBoss: true,
    scale: 1.35,
  },
  king_slime: {
    id: 'king_slime',
    name: 'King Mudslime',
    nameVi: 'Vua Slime Bùn',
    sheet: 'bosses_sheet',
    rowIndex: 0,
    hp: 680,
    atk: 30,
    moveSpeed: 22,
    attackRange: 34,
    attackInterval: 1.25,
    rewardCoins: 120,
    rewardEnergy: 55,
    isBoss: true,
    scale: 1.38,
    splitsInto: 'slime',
    splitCount: 2,
  },
  admiral_crab: {
    id: 'admiral_crab',
    name: 'Admiral Pinch',
    nameVi: 'Đô Đốc Càng Sắt',
    sheet: 'bosses_sheet',
    rowIndex: 1,
    hp: 860,
    atk: 38,
    moveSpeed: 26,
    attackRange: 36,
    attackInterval: 1.08,
    rewardCoins: 160,
    rewardEnergy: 65,
    isBoss: true,
    scale: 1.4,
  },
  ronin_raccoon: {
    id: 'ronin_raccoon',
    name: 'Ronin Raccoon',
    nameVi: 'Gấu Mèo Lãng Khách',
    sheet: 'bosses_sheet',
    rowIndex: 2,
    hp: 980,
    atk: 46,
    moveSpeed: 40,
    attackRange: 36,
    attackInterval: 0.85,
    rewardCoins: 210,
    rewardEnergy: 75,
    isBoss: true,
    scale: 1.36,
  },
  emperor_seagull: {
    id: 'emperor_seagull',
    name: 'Emperor Seagull',
    nameVi: 'Hoàng Đế Hải Âu',
    sheet: 'bosses_sheet',
    rowIndex: 3,
    hp: 1380,
    atk: 54,
    moveSpeed: 31,
    attackRange: 42,
    attackInterval: 1.0,
    rewardCoins: 350,
    rewardEnergy: 95,
    isBoss: true,
    scale: 1.52,
  },
  // Ch.6 Volcano Forge & Ch.7 Frost Glacier regular enemies (`enemies_sheet_2.png`)
  ember_beetle: {
    id: 'ember_beetle',
    name: 'Ember Beetle',
    nameVi: 'Bọ Cánh Than',
    sheet: 'enemies_2',
    rowIndex: 0,
    hp: 255,
    atk: 26,
    moveSpeed: 28,
    attackRange: 24,
    attackInterval: 1.05,
    rewardCoins: 22,
    rewardEnergy: 28,
    armor: 0.25,
    knockbackResist: 0.35,
  },
  cinder_imp: {
    id: 'cinder_imp',
    name: 'Cinder Imp',
    nameVi: 'Tiểu Quỷ Lửa',
    sheet: 'enemies_2',
    rowIndex: 1,
    hp: 175,
    atk: 32,
    moveSpeed: 60,
    attackRange: 24,
    attackInterval: 0.66,
    rewardCoins: 24,
    rewardEnergy: 28,
  },
  frost_puffin: {
    id: 'frost_puffin',
    name: 'Frost Puffin',
    nameVi: 'Hải Âu Băng',
    sheet: 'enemies_2',
    rowIndex: 2,
    hp: 210,
    atk: 34,
    moveSpeed: 34,
    attackRange: 56,
    attackInterval: 1.15,
    rewardCoins: 28,
    rewardEnergy: 32,
    chillSlow: 0.25,
  },
  glacier_walrus: {
    id: 'glacier_walrus',
    name: 'Glacier Walrus',
    nameVi: 'Hải Mã Sông Băng',
    sheet: 'enemies_2',
    rowIndex: 3,
    hp: 420,
    atk: 38,
    moveSpeed: 21,
    attackRange: 28,
    attackInterval: 1.3,
    rewardCoins: 36,
    rewardEnergy: 38,
    scale: 1.12,
    knockbackResist: 0.7,
  },
  // Ch.6 & Ch.7 Chapter Bosses (`bosses_sheet_2.png`)
  magma_tortoise: {
    id: 'magma_tortoise',
    name: 'Pyroclast',
    nameVi: 'Rùa Dung Nham',
    sheet: 'bosses_2',
    rowIndex: 0,
    hp: 1680,
    atk: 64,
    moveSpeed: 20,
    attackRange: 42,
    attackInterval: 1.22,
    rewardCoins: 420,
    rewardEnergy: 110,
    isBoss: true,
    scale: 1.54,
    armor: 0.28,
    knockbackResist: 0.8,
  },
  yeti_penguin: {
    id: 'yeti_penguin',
    name: 'Lord Shiver',
    nameVi: 'Lãnh Chúa Cánh Cụt',
    sheet: 'bosses_2',
    rowIndex: 1,
    hp: 2080,
    atk: 76,
    moveSpeed: 27,
    attackRange: 46,
    attackInterval: 1.05,
    rewardCoins: 520,
    rewardEnergy: 125,
    isBoss: true,
    scale: 1.58,
    chillSlow: 0.35,
    knockbackResist: 0.75,
  },
};

const TINT_AQUEDUCT: BiomeTint = {
  far: 0xcde6cf,
  mid: 0xc2deb8,
  road: 0xc2d6b6,
  clouds: 0xe8f5e6,
};

const TINT_HARBOR: BiomeTint = {
  far: 0xc2dce8,
  mid: 0xbdd3e0,
  road: 0xd8d0c2,
  clouds: 0xffe4d1,
};

const TINT_SAKURA: BiomeTint = {
  far: 0xf5d4e2,
  mid: 0xe8c5d9,
  road: 0xe8d5dc,
  clouds: 0xffe3ee,
};

const TINT_BELFRY_GOLD: BiomeTint = {
  far: 0xf7dca6,
  mid: 0xebd0b0,
  road: 0xebd9bf,
  clouds: 0xffebb8,
};

const TINT_BELFRY_NIGHT: BiomeTint = {
  far: 0xc8c2e8,
  mid: 0xbfb8d9,
  road: 0xd0c9db,
  clouds: 0xe0d6ff,
};

const TINT_VOLCANO: BiomeTint = {
  far: 0xf2b59b,
  mid: 0xe3a894,
  road: 0xc9a399,
  clouds: 0xffcfb0,
};

const TINT_VOLCANO_DUSK: BiomeTint = {
  far: 0xd99aa0,
  mid: 0xc99194,
  road: 0xb8938f,
  clouds: 0xf5b8a8,
};

const TINT_GLACIER: BiomeTint = {
  far: 0xc4e8f7,
  mid: 0xb8dff2,
  road: 0xd9eef7,
  clouds: 0xe6f8ff,
};

const TINT_GLACIER_AURORA: BiomeTint = {
  far: 0xaedec8,
  mid: 0xaad4e6,
  road: 0xcce8f2,
  clouds: 0xc8fae6,
};

export const STAGES: readonly StageDef[] = [
  // Chapter 1: Sunset Gate
  {
    id: 'ch1_1',
    chapter: 1,
    number: 1,
    name: '1-1 Sunset Gate',
    nameVi: '1-1 Cổng Hoàng Hôn',
    subtitle: 'Feather scouts blocking the brick terrace!',
    skyPreset: 'sunset',
    enemyBaseHp: 220,
    rewardCoins: 45,
    firstClearBonus: 40,
    recommendedLv: 1,
    waves: [
      { timeSec: 1.2, enemyId: 'crow', count: 2, spacingSec: 3.5 },
      { timeSec: 10.0, enemyId: 'crow', count: 3, spacingSec: 3.0 },
      { timeSec: 21.0, enemyId: 'slime', count: 2, spacingSec: 4.5 },
      { timeSec: 32.0, enemyId: 'crow', count: 4, spacingSec: 2.6 },
    ],
  },
  {
    id: 'ch1_2',
    chapter: 1,
    number: 2,
    name: '1-2 Lantern Rampart',
    nameVi: '1-2 Tường Thành Đèn Lồng',
    subtitle: 'Slimes and bandits raided the bakery!',
    skyPreset: 'dusk',
    enemyBaseHp: 340,
    rewardCoins: 75,
    firstClearBonus: 65,
    recommendedLv: 2,
    waves: [
      { timeSec: 1.0, enemyId: 'crow', count: 2, spacingSec: 2.5 },
      { timeSec: 7.5, enemyId: 'slime', count: 2, spacingSec: 3.6 },
      { timeSec: 16.0, enemyId: 'raccoon', count: 2, spacingSec: 4.0 },
      { timeSec: 26.0, enemyId: 'crow', count: 4, spacingSec: 2.2 },
      { timeSec: 36.0, enemyId: 'crab', count: 1, spacingSec: 1.0 },
    ],
  },
  {
    id: 'ch1_3',
    chapter: 1,
    number: 3,
    name: '1-3 Belltower Perch',
    nameVi: '1-3 Tháp Chuông Quạ',
    subtitle: 'BOSS: Baron Crow & The Sardine Crown!',
    skyPreset: 'sunset',
    enemyBaseHp: 480,
    rewardCoins: 130,
    firstClearBonus: 120,
    recommendedLv: 3,
    bossId: 'baron_crow',
    waves: [
      { timeSec: 1.2, enemyId: 'crow', count: 3, spacingSec: 2.2 },
      { timeSec: 9.0, enemyId: 'baron_crow', count: 1, spacingSec: 1.0 },
      { timeSec: 12.0, enemyId: 'slime', count: 2, spacingSec: 4.0 },
      { timeSec: 22.0, enemyId: 'crow', count: 4, spacingSec: 2.0 },
      { timeSec: 32.0, enemyId: 'crab', count: 2, spacingSec: 4.5 },
      { timeSec: 42.0, enemyId: 'raccoon', count: 2, spacingSec: 3.5 },
    ],
  },

  // Chapter 2: Mossy Aqueduct
  {
    id: 'ch2_1',
    chapter: 2,
    number: 1,
    name: '2-1 Mossy Sluice',
    nameVi: '2-1 Cửa Đập Rêu Xanh',
    subtitle: 'Bouncy mudslimes clogged the garden waterway!',
    skyPreset: 'day',
    biomeTint: TINT_AQUEDUCT,
    enemyBaseHp: 530,
    rewardCoins: 145,
    firstClearBonus: 110,
    recommendedLv: 4,
    waves: [
      { timeSec: 1.0, enemyId: 'slime', count: 3, spacingSec: 3.2 },
      { timeSec: 10.5, enemyId: 'crow', count: 4, spacingSec: 2.1 },
      { timeSec: 20.0, enemyId: 'crab', count: 2, spacingSec: 4.0 },
      { timeSec: 30.0, enemyId: 'slime', count: 4, spacingSec: 2.6 },
      { timeSec: 41.0, enemyId: 'raccoon', count: 2, spacingSec: 3.0 },
    ],
  },
  {
    id: 'ch2_2',
    chapter: 2,
    number: 2,
    name: '2-2 Sunken Arches',
    nameVi: '2-2 Vòm Đá Ngập Nước',
    subtitle: 'Slick arches guarded by slimes & sneaky bandits.',
    skyPreset: 'dusk',
    biomeTint: TINT_AQUEDUCT,
    enemyBaseHp: 590,
    rewardCoins: 165,
    firstClearBonus: 125,
    recommendedLv: 5,
    waves: [
      { timeSec: 1.0, enemyId: 'slime', count: 3, spacingSec: 2.8 },
      { timeSec: 8.5, enemyId: 'raccoon', count: 3, spacingSec: 2.6 },
      { timeSec: 18.0, enemyId: 'crab', count: 2, spacingSec: 3.6 },
      { timeSec: 27.5, enemyId: 'crow', count: 5, spacingSec: 1.7 },
      { timeSec: 38.0, enemyId: 'slime', count: 4, spacingSec: 2.3 },
    ],
  },
  {
    id: 'ch2_3',
    chapter: 2,
    number: 3,
    name: '2-3 Ooze Cistern',
    nameVi: '2-3 Bể Đá Vua Slime',
    subtitle: 'BOSS: King Mudslime splits into oozes when bonked!',
    skyPreset: 'day',
    biomeTint: TINT_AQUEDUCT,
    enemyBaseHp: 660,
    rewardCoins: 210,
    firstClearBonus: 165,
    recommendedLv: 6,
    bossId: 'king_slime',
    waves: [
      { timeSec: 1.0, enemyId: 'slime', count: 3, spacingSec: 2.4 },
      { timeSec: 8.5, enemyId: 'king_slime', count: 1, spacingSec: 1.0 },
      { timeSec: 12.0, enemyId: 'crow', count: 4, spacingSec: 1.9 },
      { timeSec: 22.0, enemyId: 'slime', count: 3, spacingSec: 2.8 },
      { timeSec: 32.0, enemyId: 'crab', count: 2, spacingSec: 3.5 },
      { timeSec: 42.0, enemyId: 'raccoon', count: 3, spacingSec: 2.6 },
    ],
  },

  // Chapter 3: Sunset Harbor
  {
    id: 'ch3_1',
    chapter: 3,
    number: 1,
    name: '3-1 Barnacle Pier',
    nameVi: '3-1 Cầu Tàu Hàu Biển',
    subtitle: 'Pinch-happy tin crabs patrol the fishing docks!',
    skyPreset: 'sunset',
    biomeTint: TINT_HARBOR,
    enemyBaseHp: 710,
    rewardCoins: 195,
    firstClearBonus: 140,
    recommendedLv: 7,
    waves: [
      { timeSec: 1.0, enemyId: 'crab', count: 2, spacingSec: 3.6 },
      { timeSec: 9.0, enemyId: 'crow', count: 4, spacingSec: 1.8 },
      { timeSec: 18.0, enemyId: 'crab', count: 3, spacingSec: 3.2 },
      { timeSec: 29.0, enemyId: 'raccoon', count: 3, spacingSec: 2.4 },
      { timeSec: 39.0, enemyId: 'slime', count: 4, spacingSec: 2.2 },
    ],
  },
  {
    id: 'ch3_2',
    chapter: 3,
    number: 2,
    name: '3-2 Lighthouse Jetty',
    nameVi: '3-2 Đê Hải Đăng',
    subtitle: 'Starlit waves carry armored claws & swift thieves.',
    skyPreset: 'night',
    biomeTint: TINT_HARBOR,
    enemyBaseHp: 770,
    rewardCoins: 220,
    firstClearBonus: 160,
    recommendedLv: 8,
    waves: [
      { timeSec: 0.9, enemyId: 'crab', count: 3, spacingSec: 3.0 },
      { timeSec: 8.5, enemyId: 'raccoon', count: 4, spacingSec: 2.2 },
      { timeSec: 18.5, enemyId: 'slime', count: 4, spacingSec: 2.4 },
      { timeSec: 28.0, enemyId: 'crab', count: 3, spacingSec: 2.8 },
      { timeSec: 38.0, enemyId: 'crow', count: 6, spacingSec: 1.4 },
    ],
  },
  {
    id: 'ch3_3',
    chapter: 3,
    number: 3,
    name: '3-3 Iron Drydock',
    nameVi: '3-3 Ụ Tàu Đô Đốc',
    subtitle: 'BOSS: Admiral Pinch commands the tin fleet!',
    skyPreset: 'sunset',
    biomeTint: TINT_HARBOR,
    enemyBaseHp: 830,
    rewardCoins: 265,
    firstClearBonus: 210,
    recommendedLv: 9,
    bossId: 'admiral_crab',
    waves: [
      { timeSec: 1.0, enemyId: 'crab', count: 2, spacingSec: 2.8 },
      { timeSec: 8.0, enemyId: 'admiral_crab', count: 1, spacingSec: 1.0 },
      { timeSec: 11.5, enemyId: 'crow', count: 5, spacingSec: 1.7 },
      { timeSec: 22.0, enemyId: 'crab', count: 3, spacingSec: 3.0 },
      { timeSec: 33.0, enemyId: 'raccoon', count: 4, spacingSec: 2.2 },
      { timeSec: 44.0, enemyId: 'slime', count: 4, spacingSec: 2.3 },
    ],
  },

  // Chapter 4: Sakura Bridge
  {
    id: 'ch4_1',
    chapter: 4,
    number: 1,
    name: '4-1 Sakura Causeway',
    nameVi: '4-1 Cầu Đá Hoa Đào',
    subtitle: 'Armored tin crabs march through falling petals!',
    skyPreset: 'sakura',
    biomeTint: TINT_SAKURA,
    enemyBaseHp: 880,
    rewardCoins: 245,
    firstClearBonus: 175,
    recommendedLv: 10,
    waves: [
      { timeSec: 0.9, enemyId: 'raccoon', count: 3, spacingSec: 2.2 },
      { timeSec: 8.5, enemyId: 'crab', count: 3, spacingSec: 2.8 },
      { timeSec: 18.0, enemyId: 'slime', count: 4, spacingSec: 2.2 },
      { timeSec: 28.0, enemyId: 'raccoon', count: 4, spacingSec: 2.0 },
      { timeSec: 38.0, enemyId: 'crow', count: 6, spacingSec: 1.3 },
      { timeSec: 47.0, enemyId: 'crab', count: 3, spacingSec: 2.5 },
    ],
  },
  {
    id: 'ch4_2',
    chapter: 4,
    number: 2,
    name: '4-2 Torii Terrace',
    nameVi: '4-2 Sân Đền Cổng Đỏ',
    subtitle: 'Masked bandits ambush beneath drifting blossoms!',
    skyPreset: 'sakura',
    biomeTint: TINT_SAKURA,
    enemyBaseHp: 940,
    rewardCoins: 275,
    firstClearBonus: 195,
    recommendedLv: 11,
    waves: [
      { timeSec: 0.8, enemyId: 'raccoon', count: 4, spacingSec: 1.9 },
      { timeSec: 9.0, enemyId: 'slime', count: 4, spacingSec: 2.1 },
      { timeSec: 18.0, enemyId: 'crab', count: 4, spacingSec: 2.5 },
      { timeSec: 29.0, enemyId: 'raccoon', count: 5, spacingSec: 1.8 },
      { timeSec: 39.5, enemyId: 'crow', count: 6, spacingSec: 1.2 },
    ],
  },
  {
    id: 'ch4_3',
    chapter: 4,
    number: 3,
    name: '4-3 Misty Tollbridge',
    nameVi: '4-3 Cầu Sương Lãng Khách',
    subtitle: 'BOSS: Ronin Raccoon demands your salmon bento!',
    skyPreset: 'dusk',
    biomeTint: TINT_SAKURA,
    enemyBaseHp: 1000,
    rewardCoins: 320,
    firstClearBonus: 250,
    recommendedLv: 12,
    bossId: 'ronin_raccoon',
    waves: [
      { timeSec: 0.9, enemyId: 'raccoon', count: 3, spacingSec: 2.0 },
      { timeSec: 7.5, enemyId: 'ronin_raccoon', count: 1, spacingSec: 1.0 },
      { timeSec: 11.5, enemyId: 'crab', count: 3, spacingSec: 2.8 },
      { timeSec: 22.0, enemyId: 'crow', count: 6, spacingSec: 1.4 },
      { timeSec: 32.5, enemyId: 'raccoon', count: 4, spacingSec: 1.9 },
      { timeSec: 43.0, enemyId: 'slime', count: 4, spacingSec: 2.2 },
    ],
  },

  // Chapter 5: Golden Belfry
  {
    id: 'ch5_1',
    chapter: 5,
    number: 1,
    name: '5-1 Sunlit Spire',
    nameVi: '5-1 Tháp Nắng Vàng',
    subtitle: 'Royal feather guards block the final ascent!',
    skyPreset: 'sunset',
    biomeTint: TINT_BELFRY_GOLD,
    enemyBaseHp: 1050,
    rewardCoins: 310,
    firstClearBonus: 220,
    recommendedLv: 13,
    waves: [
      { timeSec: 0.8, enemyId: 'crow', count: 5, spacingSec: 1.4 },
      { timeSec: 8.5, enemyId: 'crab', count: 4, spacingSec: 2.3 },
      { timeSec: 18.0, enemyId: 'raccoon', count: 5, spacingSec: 1.7 },
      { timeSec: 28.5, enemyId: 'slime', count: 5, spacingSec: 1.9 },
      { timeSec: 39.0, enemyId: 'crab', count: 4, spacingSec: 2.2 },
      { timeSec: 48.0, enemyId: 'crow', count: 6, spacingSec: 1.1 },
    ],
  },
  {
    id: 'ch5_2',
    chapter: 5,
    number: 2,
    name: '5-2 Starlight Gallery',
    nameVi: '5-2 Hành Lang Ánh Sao',
    subtitle: 'Every snack-thief guild rallies before the belfry!',
    skyPreset: 'night',
    biomeTint: TINT_BELFRY_NIGHT,
    enemyBaseHp: 1100,
    rewardCoins: 345,
    firstClearBonus: 250,
    recommendedLv: 14,
    waves: [
      { timeSec: 0.8, enemyId: 'crab', count: 4, spacingSec: 2.2 },
      { timeSec: 8.5, enemyId: 'raccoon', count: 5, spacingSec: 1.6 },
      { timeSec: 18.0, enemyId: 'crow', count: 7, spacingSec: 1.1 },
      { timeSec: 27.5, enemyId: 'slime', count: 5, spacingSec: 1.8 },
      { timeSec: 37.5, enemyId: 'crab', count: 4, spacingSec: 2.0 },
      { timeSec: 46.5, enemyId: 'raccoon', count: 5, spacingSec: 1.5 },
    ],
  },
  {
    id: 'ch5_3',
    chapter: 5,
    number: 3,
    name: '5-3 The Golden Belfry',
    nameVi: '5-3 Đỉnh Tháp Hoàng Kim',
    subtitle: 'FINAL BOSS: Emperor Seagull & The Sardine Crown!',
    skyPreset: 'sunset',
    biomeTint: TINT_BELFRY_GOLD,
    enemyBaseHp: 1150,
    rewardCoins: 460,
    firstClearBonus: 400,
    recommendedLv: 15,
    bossId: 'emperor_seagull',
    waves: [
      { timeSec: 0.8, enemyId: 'crow', count: 5, spacingSec: 1.3 },
      { timeSec: 7.5, enemyId: 'emperor_seagull', count: 1, spacingSec: 1.0 },
      { timeSec: 11.5, enemyId: 'crab', count: 4, spacingSec: 2.4 },
      { timeSec: 22.0, enemyId: 'raccoon', count: 5, spacingSec: 1.7 },
      { timeSec: 32.5, enemyId: 'slime', count: 5, spacingSec: 1.9 },
      { timeSec: 43.0, enemyId: 'crow', count: 7, spacingSec: 1.1 },
      { timeSec: 52.0, enemyId: 'crab', count: 4, spacingSec: 2.2 },
    ],
  },

  // Chapter 6: Volcano Forge
  {
    id: 'ch6_1',
    chapter: 6,
    number: 1,
    name: '6-1 Cinder Steps',
    nameVi: '6-1 Bậc Thang Tro Tàn',
    subtitle: 'Armored ember beetles & nimble imps guard the warm steps!',
    skyPreset: 'volcano',
    biomeTint: TINT_VOLCANO,
    enemyBaseHp: 1360,
    rewardCoins: 420,
    firstClearBonus: 310,
    recommendedLv: 16,
    waves: [
      { timeSec: 0.9, enemyId: 'ember_beetle', count: 3, spacingSec: 3.1 },
      { timeSec: 9.0, enemyId: 'cinder_imp', count: 4, spacingSec: 1.9 },
      { timeSec: 19.0, enemyId: 'crab', count: 3, spacingSec: 2.6 },
      { timeSec: 29.0, enemyId: 'ember_beetle', count: 4, spacingSec: 2.6 },
      { timeSec: 39.5, enemyId: 'cinder_imp', count: 5, spacingSec: 1.6 },
      { timeSec: 49.0, enemyId: 'raccoon', count: 4, spacingSec: 1.9 },
    ],
  },
  {
    id: 'ch6_2',
    chapter: 6,
    number: 2,
    name: '6-2 Anvil Viaduct',
    nameVi: '6-2 Cầu Đe Rực Lửa',
    subtitle: 'Sparks rain across basalt arches! Brace for imp rushes!',
    skyPreset: 'dusk',
    biomeTint: TINT_VOLCANO_DUSK,
    enemyBaseHp: 1620,
    rewardCoins: 480,
    firstClearBonus: 360,
    recommendedLv: 17,
    waves: [
      { timeSec: 0.8, enemyId: 'cinder_imp', count: 4, spacingSec: 1.7 },
      { timeSec: 8.5, enemyId: 'ember_beetle', count: 4, spacingSec: 2.6 },
      { timeSec: 18.5, enemyId: 'cinder_imp', count: 5, spacingSec: 1.5 },
      { timeSec: 28.0, enemyId: 'crab', count: 4, spacingSec: 2.3 },
      { timeSec: 38.0, enemyId: 'ember_beetle', count: 4, spacingSec: 2.4 },
      { timeSec: 47.5, enemyId: 'cinder_imp', count: 6, spacingSec: 1.3 },
    ],
  },
  {
    id: 'ch6_3',
    chapter: 6,
    number: 3,
    name: '6-3 Pyroclast’s Kiln',
    nameVi: '6-3 Lò Nung Dung Nham',
    subtitle: 'BOSS: Pyroclast & his extra-crispy shell forge!',
    skyPreset: 'volcano',
    biomeTint: TINT_VOLCANO,
    enemyBaseHp: 1940,
    rewardCoins: 600,
    firstClearBonus: 520,
    recommendedLv: 18,
    bossId: 'magma_tortoise',
    waves: [
      { timeSec: 0.8, enemyId: 'ember_beetle', count: 3, spacingSec: 2.5 },
      { timeSec: 7.5, enemyId: 'magma_tortoise', count: 1, spacingSec: 1.0 },
      { timeSec: 11.5, enemyId: 'cinder_imp', count: 5, spacingSec: 1.5 },
      { timeSec: 22.0, enemyId: 'ember_beetle', count: 4, spacingSec: 2.5 },
      { timeSec: 33.0, enemyId: 'raccoon', count: 5, spacingSec: 1.6 },
      { timeSec: 43.0, enemyId: 'cinder_imp', count: 6, spacingSec: 1.3 },
      { timeSec: 52.5, enemyId: 'ember_beetle', count: 4, spacingSec: 2.2 },
    ],
  },

  // Chapter 7: Frost Glacier
  {
    id: 'ch7_1',
    chapter: 7,
    number: 1,
    name: '7-1 Drifting Floes',
    nameVi: '7-1 Băng Trôi Cực Bắc',
    subtitle: 'Frost puffins lob chilly snowballs behind walruses!',
    skyPreset: 'day',
    biomeTint: TINT_GLACIER,
    enemyBaseHp: 2300,
    rewardCoins: 560,
    firstClearBonus: 420,
    recommendedLv: 19,
    waves: [
      { timeSec: 0.9, enemyId: 'glacier_walrus', count: 2, spacingSec: 4.2 },
      { timeSec: 6.0, enemyId: 'frost_puffin', count: 4, spacingSec: 2.0 },
      { timeSec: 17.5, enemyId: 'ember_beetle', count: 3, spacingSec: 2.8 },
      { timeSec: 27.5, enemyId: 'glacier_walrus', count: 3, spacingSec: 3.8 },
      { timeSec: 37.0, enemyId: 'frost_puffin', count: 5, spacingSec: 1.7 },
      { timeSec: 48.0, enemyId: 'cinder_imp', count: 5, spacingSec: 1.5 },
    ],
  },
  {
    id: 'ch7_2',
    chapter: 7,
    number: 2,
    name: '7-2 Viking Fjord',
    nameVi: '7-2 Vịnh Hẹp Băng Giá',
    subtitle: 'Aurora lights gleam over heavy tusks & icy flurries!',
    skyPreset: 'aurora',
    biomeTint: TINT_GLACIER_AURORA,
    enemyBaseHp: 2740,
    rewardCoins: 640,
    firstClearBonus: 480,
    recommendedLv: 20,
    waves: [
      { timeSec: 0.8, enemyId: 'glacier_walrus', count: 3, spacingSec: 3.6 },
      { timeSec: 5.5, enemyId: 'frost_puffin', count: 4, spacingSec: 1.8 },
      { timeSec: 16.5, enemyId: 'cinder_imp', count: 5, spacingSec: 1.4 },
      { timeSec: 26.0, enemyId: 'glacier_walrus', count: 3, spacingSec: 3.4 },
      { timeSec: 35.5, enemyId: 'frost_puffin', count: 6, spacingSec: 1.5 },
      { timeSec: 46.5, enemyId: 'ember_beetle', count: 4, spacingSec: 2.3 },
    ],
  },
  {
    id: 'ch7_3',
    chapter: 7,
    number: 3,
    name: '7-3 Shiver’s Spire',
    nameVi: '7-3 Đỉnh Tháp Lãnh Chúa',
    subtitle: 'BOSS: Lord Shiver swings the Giant Fish-Popsicle!',
    skyPreset: 'aurora',
    biomeTint: TINT_GLACIER_AURORA,
    enemyBaseHp: 3280,
    rewardCoins: 820,
    firstClearBonus: 700,
    recommendedLv: 22,
    bossId: 'yeti_penguin',
    waves: [
      { timeSec: 0.8, enemyId: 'glacier_walrus', count: 2, spacingSec: 3.2 },
      { timeSec: 4.5, enemyId: 'frost_puffin', count: 4, spacingSec: 1.8 },
      { timeSec: 7.8, enemyId: 'yeti_penguin', count: 1, spacingSec: 1.0 },
      { timeSec: 14.0, enemyId: 'cinder_imp', count: 5, spacingSec: 1.4 },
      { timeSec: 24.5, enemyId: 'glacier_walrus', count: 3, spacingSec: 3.4 },
      { timeSec: 34.5, enemyId: 'frost_puffin', count: 6, spacingSec: 1.5 },
      { timeSec: 45.5, enemyId: 'ember_beetle', count: 4, spacingSec: 2.2 },
      { timeSec: 54.0, enemyId: 'glacier_walrus', count: 3, spacingSec: 3.0 },
    ],
  },
];
