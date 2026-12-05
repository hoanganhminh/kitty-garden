export type JukeboxTrackId =
  | 'auto'
  | 'garden'
  | 'fishing'
  | 'battle'
  | 'boss'
  | 'sakura'
  | 'glacier'
  | 'volcano'
  | 'tet';

export type AmbientChannelId = 'waves' | 'campfire' | 'rain' | 'crickets' | 'breeze';
export type AmbientMixState = Record<AmbientChannelId, boolean>;

export interface JukeboxTrackDef {
  id: JukeboxTrackId;
  name: string;
  nameVi: string;
  bpm: number;
}

export const JUKEBOX_TRACKS: readonly JukeboxTrackDef[] = [
  { id: 'auto', name: 'Auto (Scene)', nameVi: 'Tự Động', bpm: 0 },
  { id: 'garden', name: 'Meadow Breeze', nameVi: 'Gió Đồng Cỏ', bpm: 84 },
  { id: 'fishing', name: 'Sunset Cove', nameVi: 'Vịnh Hoàng Hôn', bpm: 72 },
  { id: 'battle', name: 'Castle March', nameVi: 'Hành Khúc Thành', bpm: 132 },
  { id: 'boss', name: 'Crow Fanfare', nameVi: 'Khải Hoàn Quạ', bpm: 146 },
  { id: 'sakura', name: 'Sakura Twilight', nameVi: 'Chiều Anh Đào', bpm: 78 },
  { id: 'glacier', name: 'Aurora Box', nameVi: 'Hộp Nhạc Bắc Cực', bpm: 68 },
  { id: 'volcano', name: 'Forge Beat', nameVi: 'Nhịp Lò Rèn', bpm: 124 },
  { id: 'tet', name: 'Tet Chimes', nameVi: 'Chuông Ngày Tết', bpm: 104 },
] as const;

const TRACK_ID_SET = new Set<string>(JUKEBOX_TRACKS.map((tr) => tr.id));

export const AMBIENT_CHANNELS: readonly AmbientChannelId[] = [
  'waves',
  'campfire',
  'rain',
  'crickets',
  'breeze',
] as const;

/**
 * Creates a fresh default ambient foley mixer state with all channels disabled.
 */
export function defaultAmbientMix(): AmbientMixState {
  return {
    waves: false,
    campfire: false,
    rain: false,
    crickets: false,
    breeze: false,
  };
}

/**
 * Type guard verifying persisted or incoming jukebox track identifiers.
 */
export function isValidJukeboxTrack(val: unknown): val is JukeboxTrackId {
  return typeof val === 'string' && TRACK_ID_SET.has(val);
}

/**
 * Steps to the next or previous track in `JUKEBOX_TRACKS`, wrapping around both ends.
 */
export function nextJukeboxTrack(cur: JukeboxTrackId, dir: 1 | -1 = 1): JukeboxTrackId {
  const len = JUKEBOX_TRACKS.length;
  const idx = JUKEBOX_TRACKS.findIndex((tr) => tr.id === cur);
  if (idx < 0) return 'auto';
  const step = dir < 0 ? -1 : 1;
  return JUKEBOX_TRACKS[(idx + step + len) % len].id;
}

/**
 * Looks up metadata for a jukebox track, falling back to `'auto'` for unknown IDs.
 */
export function getJukeboxTrack(id: JukeboxTrackId): JukeboxTrackDef {
  return JUKEBOX_TRACKS.find((tr) => tr.id === id) ?? JUKEBOX_TRACKS[0];
}

/**
 * Safely normalizes untrusted/persisted ambient mixer JSON into a complete `AmbientMixState`.
 */
export function sanitizeAmbientMix(raw: unknown): AmbientMixState {
  const out = defaultAmbientMix();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return out;
  }
  const rec = raw as Record<string, unknown>;
  for (const ch of AMBIENT_CHANNELS) {
    out[ch] = rec[ch] === true;
  }
  return out;
}

/**
 * Returns the number of currently enabled ambient foley channels.
 */
export function countActiveAmbient(mix: AmbientMixState): number {
  let count = 0;
  for (const ch of AMBIENT_CHANNELS) {
    if (mix[ch] === true) count += 1;
  }
  return count;
}
