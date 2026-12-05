/** Song metadata returned by a YouTube Music search. Playback uses the video id only. */
export interface YtTrack {
  videoId: string;
  title: string;
  artist: string;
  album: string;
  duration: string;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YTM_SEARCH_URL = 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false';
/** YouTube Music "Songs" filter used by the WEB_REMIX client. */
const YTM_SONG_PARAMS = 'EgWKAQIIAWoKEAMQBBAJEAoQBQ==';
/** Keep this aligned with music.youtube.com `INNERTUBE_CLIENT_VERSION`. A stale value is rejected with HTTP 400. */
const YTM_CLIENT_VERSION = '1.20261130.07.00';
const MAX_QUERY = 80;
const MAX_TRACKS = 12;

export function isYtVideoId(value: string): boolean {
  return VIDEO_ID.test(value);
}

export function sanitizeMusicQuery(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY);
}

/**
 * Reads a watch id from a YouTube or YouTube Music URL. Bare text is not an id.
 */
export function parseYoutubeMusicUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] ?? '';
    return isYtVideoId(id) ? id : null;
  }
  if (host !== 'youtube.com' && host !== 'music.youtube.com' && host !== 'm.youtube.com') {
    return null;
  }
  const fromQuery = url.searchParams.get('v');
  if (fromQuery && isYtVideoId(fromQuery)) return fromQuery;
  const parts = url.pathname.split('/').filter(Boolean);
  const head = parts[0] ?? '';
  if ((head === 'embed' || head === 'shorts' || head === 'live') && parts[1] && isYtVideoId(parts[1])) {
    return parts[1];
  }
  return null;
}

/** Maps the game's linear BGM slider onto the YouTube player's 0–100 volume. */
export function youtubeVolumePercent(master: number, bgm: number, muted: boolean): number {
  if (muted) return 0;
  const master01 = clamp01(master);
  const bgm01 = clamp01(bgm);
  return Math.round(master01 * bgm01 * 100);
}

export function parseYtMusicSearch(payload: unknown): YtTrack[] {
  const tracks: YtTrack[] = [];
  const seen = new Set<string>();
  const tabs = arrayAt(field(field(field(payload, 'contents'), 'tabbedSearchResultsRenderer'), 'tabs'));
  for (const tab of tabs) {
    const sections = arrayAt(
      field(field(field(field(tab, 'tabRenderer'), 'content'), 'sectionListRenderer'), 'contents'),
    );
    for (const section of sections) {
      const items = arrayAt(field(field(section, 'musicShelfRenderer'), 'contents'));
      for (const item of items) {
        const row = asRecord(field(item, 'musicResponsiveListItemRenderer'));
        const track = row ? parseSongRow(row) : null;
        if (!track || seen.has(track.videoId)) continue;
        seen.add(track.videoId);
        tracks.push(track);
        if (tracks.length >= MAX_TRACKS) return tracks;
      }
    }
  }
  return tracks;
}

export function coerceYtTrack(value: unknown): YtTrack | null {
  const row = asRecord(value);
  if (!row) return null;
  const videoId = typeof row.videoId === 'string' ? row.videoId : '';
  if (!isYtVideoId(videoId)) return null;
  return {
    videoId,
    title: clipText(row.title, 'Untitled'),
    artist: clipText(row.artist, ''),
    album: clipText(row.album, ''),
    duration: clipText(row.duration, ''),
  };
}

/**
 * Server-side search against music.youtube.com. Callers must be the dev server,
 * the Cloudflare Worker, or the Vercel function — the browser cannot call this host directly.
 */
export async function searchYoutubeMusic(query: string, fetchImpl: typeof fetch = fetch): Promise<YtTrack[]> {
  const q = sanitizeMusicQuery(query);
  if (!q) return [];
  const res = await fetchImpl(YTM_SEARCH_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://music.youtube.com',
      Referer: 'https://music.youtube.com/',
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB_REMIX',
          clientVersion: YTM_CLIENT_VERSION,
          hl: 'en',
          gl: 'US',
        },
      },
      query: q,
      params: YTM_SONG_PARAMS,
    }),
  });
  if (!res.ok) {
    throw new Error(`ytm_${res.status}`);
  }
  const json: unknown = await res.json();
  return parseYtMusicSearch(json);
}

function parseSongRow(row: Record<string, unknown>): YtTrack | null {
  const playlistId = stringField(field(row, 'playlistItemData'), 'videoId');
  const videoId = isYtVideoId(playlistId) ? playlistId : watchIdFromOverlay(field(row, 'overlay'));
  if (!isYtVideoId(videoId)) return null;

  const columns = arrayAt(row.flexColumns);
  const titleRuns = runsOfColumn(columns[0]);
  const title = titleRuns.find((text) => text.trim().length > 0)?.trim() ?? '';
  const meta = splitMeta(runsOfColumn(columns[1]));
  return {
    videoId,
    title: title || 'Untitled',
    album: meta.album,
    artist: meta.artists.join(', '),
    duration: meta.duration,
  };
}

function splitMeta(runs: string[]): { artists: string[]; album: string; duration: string } {
  const artists: string[] = [];
  let album = '';
  let duration = '';
  let phase: 0 | 1 | 2 = 0;
  for (const run of runs) {
    if (run.trim() === '•') {
      phase = phase === 0 ? 1 : 2;
      continue;
    }
    const text = run.trim();
    if (!text || text === ',' || text === '&') continue;
    if (phase === 0) artists.push(text);
    else if (phase === 1 && !album) album = text;
    else if (phase === 2 && !duration) duration = text;
  }
  return { artists, album, duration };
}

function runsOfColumn(column: unknown): string[] {
  const text = field(field(column, 'musicResponsiveListItemFlexColumnRenderer'), 'text');
  const runs = arrayAt(field(text, 'runs'));
  const out: string[] = [];
  for (const run of runs) {
    const value = stringField(run, 'text');
    if (value) out.push(value);
  }
  return out;
}

function watchIdFromOverlay(overlay: unknown): string {
  const button = field(
    field(field(overlay, 'musicItemThumbnailOverlayRenderer'), 'content'),
    'musicPlayButtonRenderer',
  );
  const endpoint = field(field(button, 'playNavigationEndpoint'), 'watchEndpoint');
  return stringField(endpoint, 'videoId');
}

function clipText(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/\s+/g, ' ').trim().slice(0, 180);
  return trimmed || fallback;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function field(value: unknown, key: string): unknown {
  return asRecord(value)?.[key];
}

function arrayAt(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringField(value: unknown, key: string): string {
  const found = field(value, key);
  return typeof found === 'string' ? found : '';
}
