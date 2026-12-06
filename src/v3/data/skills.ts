/**
 * Pure data-driven v3 companion skill & rarity catalog (zero Phaser imports).
 * Numbers map 1:1 to `docs/v3/features/action-combat/design.md`.
 */
import type { CatBreedId } from '../../data/cats.ts';

export type V3Rarity = 'R' | 'SR' | 'SSR' | 'MYTHIC';
export type V3Role = 'tank' | 'rogue' | 'mage' | 'support' | 'mythic_aerial';

export interface V3CompanionDef {
  id: string;
  breedId?: CatBreedId;
  /** Optional custom sprite sheet override for non-standard/boss/mythic rigs. */
  customSheet?: {
    key: 'bosses_3' | 'bosses_sheet' | 'bosses_2';
    rowIndex: number;
    tint?: number;
  };
  name: string;
  nameVi: string;
  title: string;
  titleVi: string;
  rarity: V3Rarity;
  role: V3Role;
  roleTag: string;
  roleTagVi: string;
  /** Render scale relative to standard 32x32 cat (Dragon Cat = 2.5x!). */
  scale: number;
  /** Vertical hover lift in px (0 = grounded, >0 = flying with separate shadow). */
  flyHeightPx: number;
  /** True for aerial/dragon units that pass effortlessly over ponds & brooks. */
  ignoresWater: boolean;
  maxHp: number;
  atk: number;
  critChance: number;
  moveSpeed: number;
  preferredRange: number;
  attackInterval: number;
  /** Passive damage reduction (0..0.6), e.g. Tank Cloud = 0.35. */
  damageReduce: number;
  /** Taunt pull radius in px for tanks. */
  tauntRadius: number;
  accentHex: string;
  accentNum: number;
  projectile?: {
    speed: number;
    radius: number;
    color: number;
    splashRadius?: number;
    burnDpsPct?: number;
  };
  healAura?: {
    cooldownSec: number;
    radius: number;
    durationSec: number;
    healPerPulse: number;
    pulseSec: number;
  };
  ultimate: {
    name: string;
    nameVi: string;
    kind: 'taunt_slam' | 'shadow_flurry' | 'star_barrage' | 'petal_sanctuary' | 'dragon_flame_cone';
    powerMult: number;
    poiseDamage: number;
    range: number;
    color: number;
    burnPctPerSec?: number;
    burnDurationSec?: number;
  };
}

export const V3_HERO_CONFIG = {
  baseSpeed: 84,
  maxHp: 220,
  baseAtk: 24,
  critChance: 0.16,
  comboMults: [1.0, 1.15, 1.45] as const,
  comboPoise: [14, 18, 34] as const,
  comboReach: [34, 38, 44] as const,
  comboArcRad: [Math.PI * 0.72, Math.PI * 0.86, Math.PI * 1.05] as const,
  comboCooldowns: [0.22, 0.24, 0.34] as const,
  comboWindowSec: 0.55,
  inputBufferSec: 0.14,
  comboLungePx: [5, 7, 12] as const,
  dashDistancePx: 54,
  dashDurationSec: 0.18,
  dashIframeSec: 0.22,
  dashCooldownSec: 1.6,
  perfectDodgeWindowSec: 0.15,
  perfectDodgeSlowSec: 0.18,
  perfectDodgeUltBonus: 20,
  hitstopNormalSec: 0.02,
  hitstopCritSec: 0.045,
  hitstopUltSec: 0.12,
  softAimHalfRad: (25 * Math.PI) / 180,
  softAimRangePx: 76,
  maxUltEnergy: 100,
  companionRespawnSec: 15,
} as const;

export const V3_COMPANIONS: readonly V3CompanionDef[] = [
  {
    id: 'cloud',
    breedId: 'cloud',
    name: 'Cloud',
    nameVi: 'Mây Bông',
    title: 'Cardboard Aegis',
    titleVi: 'Khiên Hộp Giấy',
    rarity: 'R',
    role: 'tank',
    roleTag: 'TANK',
    roleTagVi: 'ĐỠ ĐÒN',
    scale: 1.08,
    flyHeightPx: 0,
    ignoresWater: false,
    maxHp: 320,
    atk: 14,
    critChance: 0.08,
    moveSpeed: 64,
    preferredRange: 22,
    attackInterval: 0.92,
    damageReduce: 0.35,
    tauntRadius: 72,
    accentHex: '#dfd3c3',
    accentNum: 0xdfd3c3,
    ultimate: {
      name: 'Box Fortress Slam',
      nameVi: 'Giáng Khiên Pháo Đài',
      kind: 'taunt_slam',
      powerMult: 2.6,
      poiseDamage: 55,
      range: 68,
      color: 0xffd57a,
    },
  },
  {
    id: 'matcha',
    breedId: 'matcha',
    name: 'Matcha',
    nameVi: 'Trà Xanh',
    title: 'Sparkle Tea Mage',
    titleVi: 'Pháp Sư Trà Ấm',
    rarity: 'SR',
    role: 'mage',
    roleTag: 'MAGE',
    roleTagVi: 'PHÁP SƯ',
    scale: 1.16,
    flyHeightPx: 0,
    ignoresWater: false,
    maxHp: 145,
    atk: 26,
    critChance: 0.18,
    moveSpeed: 68,
    preferredRange: 84,
    attackInterval: 0.88,
    damageReduce: 0,
    tauntRadius: 0,
    accentHex: '#7be39b',
    accentNum: 0x7be39b,
    projectile: {
      speed: 175,
      radius: 5,
      color: 0x7ff5b0,
      splashRadius: 16,
    },
    ultimate: {
      name: 'Astral Matcha Volley',
      nameVi: 'Mưa Sao Trà Xanh',
      kind: 'star_barrage',
      powerMult: 1.45,
      poiseDamage: 16,
      range: 145,
      color: 0x9cf7c8,
    },
  },
  {
    id: 'sakura',
    breedId: 'sakura',
    name: 'Sakura',
    nameVi: 'Hoa Đào',
    title: 'Petal Oracle',
    titleVi: 'Vu Nữ Hoa Đào',
    rarity: 'SR',
    role: 'support',
    roleTag: 'HEAL',
    roleTagVi: 'HỖ TRỢ',
    scale: 1.16,
    flyHeightPx: 0,
    ignoresWater: false,
    maxHp: 165,
    atk: 17,
    critChance: 0.12,
    moveSpeed: 70,
    preferredRange: 72,
    attackInterval: 1.05,
    damageReduce: 0.08,
    tauntRadius: 0,
    accentHex: '#ff9ec2',
    accentNum: 0xff9ec2,
    projectile: {
      speed: 155,
      radius: 4,
      color: 0xffb8d4,
    },
    healAura: {
      cooldownSec: 7.5,
      radius: 44,
      durationSec: 3.6,
      healPerPulse: 18,
      pulseSec: 0.9,
    },
    ultimate: {
      name: 'Blossom Sanctuary',
      nameVi: 'Thánh Địa Anh Đào',
      kind: 'petal_sanctuary',
      powerMult: 1.6,
      poiseDamage: 24,
      range: 64,
      color: 0x5be39d,
    },
  },
  {
    id: 'sesame',
    breedId: 'sesame',
    name: 'Sesame',
    nameVi: 'Mè Đen',
    title: 'Tuxedo Phantom',
    titleVi: 'Ảnh Mèo Vest',
    rarity: 'R',
    role: 'rogue',
    roleTag: 'DPS',
    roleTagVi: 'SÁT THỦ',
    scale: 1.02,
    flyHeightPx: 0,
    ignoresWater: false,
    maxHp: 150,
    atk: 23,
    critChance: 0.34,
    moveSpeed: 88,
    preferredRange: 22,
    attackInterval: 0.56,
    damageReduce: 0,
    tauntRadius: 0,
    accentHex: '#9cb2d9',
    accentNum: 0x9cb2d9,
    ultimate: {
      name: 'Tuxedo Blink Flurry',
      nameVi: 'Liên Hoàn Ảnh Bộ',
      kind: 'shadow_flurry',
      powerMult: 3.1,
      poiseDamage: 38,
      range: 92,
      color: 0xaad4ff,
    },
  },
  {
    id: 'pyro_wyrm',
    customSheet: {
      key: 'bosses_3',
      rowIndex: 2,
    },
    name: 'Pyro Wyrm',
    nameVi: 'Mèo Rồng Lửa',
    title: 'Mythic Sky Sovereign',
    titleVi: 'Thần Rồng Khè Lửa',
    rarity: 'MYTHIC',
    role: 'mythic_aerial',
    roleTag: 'MYTHIC',
    roleTagVi: 'THẦN THOẠI',
    scale: 2.5,
    flyHeightPx: 14,
    ignoresWater: true,
    maxHp: 380,
    atk: 38,
    critChance: 0.24,
    moveSpeed: 76,
    preferredRange: 92,
    attackInterval: 1.02,
    damageReduce: 0.2,
    tauntRadius: 0,
    accentHex: '#ff7043',
    accentNum: 0xff7043,
    projectile: {
      speed: 195,
      radius: 7,
      color: 0xff6b35,
      splashRadius: 24,
      burnDpsPct: 0.04,
    },
    ultimate: {
      name: 'Solar Whisker Breath',
      nameVi: 'Long Hỏa Thiêu Đốt',
      kind: 'dragon_flame_cone',
      powerMult: 3.4,
      poiseDamage: 72,
      range: 120,
      color: 0xff5722,
      burnPctPerSec: 0.06,
      burnDurationSec: 3.0,
    },
  },
];

export const V3_COMPANION_MAP: Record<string, V3CompanionDef> = Object.fromEntries(
  V3_COMPANIONS.map((c) => [c.id, c]),
);

export const V3_DEFAULT_PARTY = ['cloud', 'matcha', 'sakura'] as const;
export const V3_MYTHIC_PARTY = ['pyro_wyrm', 'matcha', 'sakura'] as const;

export const RARITY_COLOR: Record<V3Rarity, string> = {
  R: '#89c4f4',
  SR: '#c585ff',
  SSR: '#ffd54a',
  MYTHIC: '#ff6b4a',
};
