import { isYtVideoId } from './ytMusic.ts';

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

/** A song the player added from YouTube Music. `videoId` is the YouTube watch id. */
export interface MusicLibraryTrack {
  videoId: string;
  title: string;
  artist: string;
}

export type MusicPickId = JukeboxTrackId | `yt:${string}`;

const MAX_MUSIC_LIBRARY = 24;

export function musicLibraryPickId(videoId: string): `yt:${string}` {
  return `yt:${videoId}`;
}

/** Returns the watch id when `pick` points at a library song. */
export function libraryVideoId(pick: string): string | null {
  if (!pick.startsWith('yt:')) return null;
  const videoId = pick.slice(3);
  return isYtVideoId(videoId) ? videoId : null;
}

export function sanitizeMusicLibrary(raw: unknown): MusicLibraryTrack[] {
  if (!Array.isArray(raw)) return [];
  const out: MusicLibraryTrack[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const videoId = typeof rec.videoId === 'string' ? rec.videoId : '';
    if (!isYtVideoId(videoId) || seen.has(videoId)) continue;
    seen.add(videoId);
    out.push({
      videoId,
      title: clipLibraryText(rec.title, 'Untitled'),
      artist: clipLibraryText(rec.artist, ''),
    });
    if (out.length >= MAX_MUSIC_LIBRARY) break;
  }
  return out;
}

/** Keeps a built-in jukebox id, or a library pick that is still in the collection. */
export function sanitizeMusicPick(pick: unknown, library: readonly MusicLibraryTrack[]): MusicPickId {
  if (isValidJukeboxTrack(pick)) return pick;
  const videoId = typeof pick === 'string' ? libraryVideoId(pick) : null;
  if (videoId && library.some((track) => track.videoId === videoId)) {
    return musicLibraryPickId(videoId);
  }
  return 'auto';
}

function musicPickOrder(library: readonly MusicLibraryTrack[]): MusicPickId[] {
  return [...JUKEBOX_TRACKS.map((track) => track.id), ...library.map((track) => musicLibraryPickId(track.videoId))];
}

export function nextMusicPick(cur: string, library: readonly MusicLibraryTrack[], dir: 1 | -1 = 1): MusicPickId {
  const order = musicPickOrder(library);
  const idx = order.indexOf(sanitizeMusicPick(cur, library));
  const start = idx < 0 ? 0 : idx;
  const step = dir < 0 ? -1 : 1;
  return order[(start + step + order.length) % order.length];
}

export function upsertMusicLibrary(
  library: readonly MusicLibraryTrack[],
  track: MusicLibraryTrack,
): MusicLibraryTrack[] {
  if (!isYtVideoId(track.videoId)) return sanitizeMusicLibrary(library);
  const without = library.filter((item) => item.videoId !== track.videoId);
  const next = [
    ...without,
    {
      videoId: track.videoId,
      title: clipLibraryText(track.title, 'Untitled'),
      artist: clipLibraryText(track.artist, ''),
    },
  ];
  if (next.length > MAX_MUSIC_LIBRARY) {
    next.splice(0, next.length - MAX_MUSIC_LIBRARY);
  }
  return next;
}

export function removeMusicLibraryTrack(
  library: readonly MusicLibraryTrack[],
  videoId: string,
): MusicLibraryTrack[] {
  return library.filter((item) => item.videoId !== videoId);
}

export function musicPickLabel(pick: string, library: readonly MusicLibraryTrack[], lang: 'en' | 'vi'): string {
  if (isValidJukeboxTrack(pick)) {
    const track = getJukeboxTrack(pick);
    const name = lang === 'vi' ? track.nameVi : track.name;
    return track.bpm > 0 ? `${name} • ${track.bpm} BPM` : name;
  }
  const videoId = libraryVideoId(pick);
  const found = library.find((track) => track.videoId === videoId);
  if (!found) return lang === 'vi' ? 'Tự Động' : 'Auto (Scene)';
  return found.artist ? `${found.title} - ${found.artist}` : found.title;
}

function clipLibraryText(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/\s+/g, ' ').trim().slice(0, 80);
  return trimmed || fallback;
}
