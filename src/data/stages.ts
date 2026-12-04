export type EnemyId = 'crow' | 'slime' | 'crab' | 'raccoon' | 'baron_crow';

export interface EnemyDef {
  id: EnemyId;
  name: string;
  nameVi: string;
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
}

export interface WaveSpawn {
  timeSec: number;
  enemyId: EnemyId;
  count: number;
  spacingSec: number;
}

export interface StageDef {
  id: string;
  chapter: number;
  number: number;
  name: string;
  nameVi: string;
  subtitle: string;
  skyPreset: 'sunset' | 'dusk' | 'sakura';
  enemyBaseHp: number;
  rewardCoins: number;
  firstClearBonus: number;
  recommendedLv: number;
  waves: readonly WaveSpawn[];
  bossId?: EnemyId;
}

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
};

export const STAGES: readonly StageDef[] = [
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
  {
    id: 'ch2_1',
    chapter: 2,
    number: 1,
    name: '2-1 Sakura Causeway',
    nameVi: '2-1 Cầu Đá Hoa Đào',
    subtitle: 'Armored tin crabs march through falling petals!',
    skyPreset: 'sakura',
    enemyBaseHp: 620,
    rewardCoins: 170,
    firstClearBonus: 150,
    recommendedLv: 4,
    waves: [
      { timeSec: 1.0, enemyId: 'crab', count: 2, spacingSec: 4.0 },
      { timeSec: 10.0, enemyId: 'raccoon', count: 3, spacingSec: 2.8 },
      { timeSec: 20.0, enemyId: 'slime', count: 3, spacingSec: 3.2 },
      { timeSec: 31.0, enemyId: 'crow', count: 5, spacingSec: 1.8 },
      { timeSec: 40.0, enemyId: 'crab', count: 3, spacingSec: 3.0 },
    ],
  },
];
