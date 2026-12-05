import { describe, expect, it, vi } from 'vitest';
import { sound } from '../src/audio/SoundEngine.ts';
import { createInitialGameState } from '../src/systems/gameState.ts';
import {
  musicLibraryPickId,
  musicPickLabel,
  nextMusicPick,
  sanitizeMusicLibrary,
  sanitizeMusicPick,
  upsertMusicLibrary,
} from '../src/systems/jukebox.ts';
import { GET } from '../src/server/vercelSearch.ts';
import {
  coerceYtTrack,
  parseYoutubeMusicUrl,
  parseYtMusicSearch,
  sanitizeMusicQuery,
  searchYoutubeMusic,
  youtubeVolumePercent,
} from '../src/systems/ytMusic.ts';

function songRow(id: string, title: string, meta: string[] = []): unknown {
  return {
    musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: id },
      flexColumns: [
        {
          musicResponsiveListItemFlexColumnRenderer: {
            text: { runs: [{ text: title }] },
          },
        },
        {
          musicResponsiveListItemFlexColumnRenderer: {
            text: { runs: meta.map((text) => ({ text })) },
          },
        },
      ],
    },
  };
}

function shelfPayload(rows: unknown[]): unknown {
  return {
    contents: {
      tabbedSearchResultsRenderer: {
        tabs: [
          {
            tabRenderer: {
              content: {
                sectionListRenderer: {
                  contents: [{ musicShelfRenderer: { contents: rows } }],
                },
              },
            },
          },
        ],
      },
    },
  };
}

describe('YouTube Music search metadata', () => {
  it('parses song rows, skips bad ids, and keeps artist, album, and duration', () => {
    const tracks = parseYtMusicSearch(
      shelfPayload([
        songRow('RCT1mYepaLY', 'The Lofi Cat Returns', [
          'Honshu Lo fi',
          ', ',
          'Lofi Ghibli',
          ' • ',
          "Howl's Moving Lounge",
          ' • ',
          '1:52',
        ]),
        songRow('nope', 'Skip me', ['Nope']),
        songRow('RCT1mYepaLY', 'Duplicate', ['Again']),
        {
          musicResponsiveListItemRenderer: {
            overlay: {
              musicItemThumbnailOverlayRenderer: {
                content: {
                  musicPlayButtonRenderer: {
                    playNavigationEndpoint: { watchEndpoint: { videoId: 'xrxRrQ2dhYI' } },
                  },
                },
              },
            },
            flexColumns: [
              {
                musicResponsiveListItemFlexColumnRenderer: {
                  text: { runs: [{ text: 'Overlay Only' }] },
                },
              },
            ],
          },
        },
      ]),
    );

    expect(tracks).toEqual([
      {
        videoId: 'RCT1mYepaLY',
        title: 'The Lofi Cat Returns',
        artist: 'Honshu Lo fi, Lofi Ghibli',
        album: "Howl's Moving Lounge",
        duration: '1:52',
      },
      {
        videoId: 'xrxRrQ2dhYI',
        title: 'Overlay Only',
        artist: '',
        album: '',
        duration: '',
      },
    ]);
    expect(parseYtMusicSearch(null)).toEqual([]);
    expect(parseYtMusicSearch({ contents: {} })).toEqual([]);
  });

  it('caps the list at 12 songs', () => {
    const rows = Array.from({ length: 15 }, (_, i) => songRow(`s${String(i).padStart(10, '0')}`, `Song ${i}`));
    expect(parseYtMusicSearch(shelfPayload(rows))).toHaveLength(12);
  });

  it('reads watch ids only from YouTube and YouTube Music URLs', () => {
    expect(parseYoutubeMusicUrl('https://music.youtube.com/watch?v=RCT1mYepaLY&list=RDAMVM')).toBe('RCT1mYepaLY');
    expect(parseYoutubeMusicUrl('https://www.youtube.com/watch?v=3WW7eWT69eU')).toBe('3WW7eWT69eU');
    expect(parseYoutubeMusicUrl('https://youtu.be/DYWhxdhm1_A')).toBe('DYWhxdhm1_A');
    expect(parseYoutubeMusicUrl('https://m.youtube.com/shorts/xrxRrQ2dhYI')).toBe('xrxRrQ2dhYI');
    expect(parseYoutubeMusicUrl('https://example.com/watch?v=RCT1mYepaLY')).toBeNull();
    expect(parseYoutubeMusicUrl('RCT1mYepaLY')).toBeNull();
    expect(parseYoutubeMusicUrl('javascript:alert(1)')).toBeNull();
  });

  it('sanitizes queries and maps the BGM slider onto YouTube volume', () => {
    expect(sanitizeMusicQuery('  lofi\ncat  ')).toBe('lofi cat');
    expect(sanitizeMusicQuery('a'.repeat(120))).toHaveLength(80);
    expect(sanitizeMusicQuery('   ')).toBe('');
    expect(youtubeVolumePercent(0.75, 0.45, false)).toBe(34);
    expect(youtubeVolumePercent(1, 1, true)).toBe(0);
    expect(youtubeVolumePercent(2, -4, false)).toBe(0);
    expect(youtubeVolumePercent(Number.NaN, 1, false)).toBe(0);
  });

  it('rejects tracks whose video id is not 11 safe characters', () => {
    expect(coerceYtTrack({ videoId: 'RCT1mYepaLY', title: ' Cat ', artist: 'A' })).toEqual({
      videoId: 'RCT1mYepaLY',
      title: 'Cat',
      artist: 'A',
      album: '',
      duration: '',
    });
    expect(coerceYtTrack({ videoId: 'https://evil.test/a', title: 'Nope' })).toBeNull();
    expect(coerceYtTrack(null)).toBeNull();
  });

  it('searches music.youtube.com through the injected fetch and ignores a blank query', async () => {
    const fetchImpl = vi.fn(async () => Response.json(shelfPayload([songRow('RCT1mYepaLY', 'Pond Loop', ['Mochi'])])));
    const tracks = await searchYoutubeMusic('  pond  ', fetchImpl as unknown as typeof fetch);
    expect(tracks[0]?.title).toBe('Pond Loop');
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('https://music.youtube.com/youtubei/v1/search');
    expect(String(init.body)).toContain('"query":"pond"');

    const skipped = vi.fn();
    await expect(searchYoutubeMusic('   ', skipped as unknown as typeof fetch)).resolves.toEqual([]);
    expect(skipped).not.toHaveBeenCalled();

    const failing = vi.fn(async () => new Response('nope', { status: 403 }));
    await expect(searchYoutubeMusic('pond', failing as unknown as typeof fetch)).rejects.toThrow('ytm_403');
  });

  it('answers an empty Vercel search with no tracks', async () => {
    const res = await GET(new Request('https://kitty-garden.vercel.app/api/ytm/search?q='));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ tracks: [] });
  });
});

describe('music library on the jukebox', () => {
  const pond = { videoId: 'RCT1mYepaLY', title: 'Pond Loop', artist: 'Mochi' };

  it('adds a song after the built-in tracks and keeps the pick only while it is in the collection', () => {
    const library = upsertMusicLibrary([], pond);
    expect(library).toEqual([pond]);
    expect(nextMusicPick('tet', library, 1)).toBe(musicLibraryPickId(pond.videoId));
    expect(nextMusicPick(musicLibraryPickId(pond.videoId), library, 1)).toBe('auto');
    expect(nextMusicPick('auto', library, -1)).toBe(musicLibraryPickId(pond.videoId));
    expect(sanitizeMusicPick(musicLibraryPickId(pond.videoId), library)).toBe('yt:RCT1mYepaLY');
    expect(sanitizeMusicPick('yt:RCT1mYepaLY', [])).toBe('auto');
    expect(sanitizeMusicPick('heavy_metal', library)).toBe('auto');
    expect(sanitizeMusicLibrary([{ videoId: 'nope', title: 'X', artist: '' }, pond, pond])).toEqual([pond]);
    expect(musicPickLabel(musicLibraryPickId(pond.videoId), library, 'en')).toBe('Pond Loop - Mochi');
  });

  it('silences the procedural tune while a library song is selected', () => {
    const settings = createInitialGameState().settings;
    sound.applySettings({
      ...settings,
      musicLibrary: [pond],
      jukeboxTrack: musicLibraryPickId(pond.videoId),
    });
    sound.playBgm('garden');
    expect(sound.getCurrentTrack()).toBe('none');
    sound.applySettings({ ...settings, jukeboxTrack: 'garden', musicLibrary: [pond] });
    expect(sound.getCurrentTrack()).toBe('garden');
    sound.applySettings(settings);
    sound.playBgm('none');
  });
});
