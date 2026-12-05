export type SeasonId = 'summer' | 'spring' | 'autumn' | 'winter' | 'tet';

export interface SeasonConfig {
  id: SeasonId;
  i18nKey: 'seasonSummer' | 'seasonSpring' | 'seasonAutumn' | 'seasonWinter' | 'seasonTet';
  overlayHex: number; // subtle atmospheric tint glaze (0x000000 when none)
  overlayAlpha: number; // 0..0.22 gentle cozy mood without muddying sprites!
  groundTint: number; // tint applied to sanctuary ground texture (0xffffff = classic olive summer)
  particleColors: readonly number[]; // falling seasonal leaves/petals/snow/confetti
  particleKind: 'leaf' | 'petal' | 'snow' | 'confetti';
  particleSpeedY: number;
  particleDriftX: number;
  accentGlowHex: number; // lantern / cottage warm seasonal halo hint
}

export const SEASON_ORDER: readonly SeasonId[] = ['summer', 'spring', 'autumn', 'winter', 'tet'];

export const SEASON_MAP: Record<SeasonId, SeasonConfig> = {
  summer: {
    id: 'summer',
    i18nKey: 'seasonSummer',
    overlayHex: 0x000000,
    overlayAlpha: 0,
    groundTint: 0xffffff,
    particleColors: [0xa9c45a, 0x8eb046, 0xc9d96e],
    particleKind: 'leaf',
    particleSpeedY: 11,
    particleDriftX: 12,
    accentGlowHex: 0xffd27a,
  },
  spring: {
    id: 'spring',
    i18nKey: 'seasonSpring',
    overlayHex: 0xffd6e6,
    overlayAlpha: 0.06,
    groundTint: 0xf6ffec,
    particleColors: [0xffb7d1, 0xffd6e6, 0xfff5f8, 0xf799bc],
    particleKind: 'petal',
    particleSpeedY: 10,
    particleDriftX: 15,
    accentGlowHex: 0xffe0c8,
  },
  autumn: {
    id: 'autumn',
    i18nKey: 'seasonAutumn',
    overlayHex: 0xe88a38,
    overlayAlpha: 0.08,
    groundTint: 0xffe4b8,
    particleColors: [0xd94b38, 0xe88a38, 0xf2bf49, 0xb83c2e],
    particleKind: 'leaf',
    particleSpeedY: 14,
    particleDriftX: 18,
    accentGlowHex: 0xffb357,
  },
  winter: {
    id: 'winter',
    i18nKey: 'seasonWinter',
    overlayHex: 0xaad8ff,
    overlayAlpha: 0.11,
    groundTint: 0xd6ecff,
    particleColors: [0xffffff, 0xe6f4ff, 0xc4e4ff],
    particleKind: 'snow',
    particleSpeedY: 15,
    particleDriftX: 8,
    accentGlowHex: 0xffe2a8,
  },
  tet: {
    id: 'tet',
    i18nKey: 'seasonTet',
    overlayHex: 0xffb366,
    overlayAlpha: 0.07,
    groundTint: 0xfff5dc,
    particleColors: [0xff9ec2, 0xffe04a, 0xe84848],
    particleKind: 'confetti',
    particleSpeedY: 12,
    particleDriftX: 14,
    accentGlowHex: 0xffcc55,
  },
};

/**
 * Type guard verifying persisted or incoming sanctuary season identifiers.
 */
export function isValidSeason(val: unknown): val is SeasonId {
  return (
    val === 'summer' ||
    val === 'spring' ||
    val === 'autumn' ||
    val === 'winter' ||
    val === 'tet'
  );
}

/**
 * Cycles to the next sanctuary season in `SEASON_ORDER`
 * (`'summer' -> 'spring' -> 'autumn' -> 'winter' -> 'tet' -> 'summer'`).
 */
export function nextSeason(cur: SeasonId): SeasonId {
  const idx = SEASON_ORDER.indexOf(cur);
  if (idx < 0) return 'summer';
  return SEASON_ORDER[(idx + 1) % SEASON_ORDER.length];
}
