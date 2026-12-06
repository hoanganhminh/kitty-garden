import { sound } from '../audio/SoundEngine.ts';
import { t, type I18nKey } from '../data/i18n.ts';
import { store } from '../systems/store.ts';
import { libraryVideoId } from '../systems/jukebox.ts';
import {
  coerceYtTrack,
  parseYoutubeMusicUrl,
  sanitizeMusicQuery,
  youtubeVolumePercent,
  type YtTrack,
} from '../systems/ytMusic.ts';

interface YtPlayer {
  loadVideoById(videoId: string): void;
  playVideo(): void;
  stopVideo(): void;
  setVolume(volume: number): void;
}

interface YtPlayerOptions {
  width: string;
  height: string;
  videoId?: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: { target: YtPlayer }) => void;
    onStateChange?: (event: { data: number }) => void;
    onError?: () => void;
  };
}

declare global {
  interface Window {
    YT?: {
      Player: new (el: HTMLElement, opts: YtPlayerOptions) => YtPlayer;
      PlayerState: { ENDED: number; PLAYING: number; BUFFERING: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let search: SongSearch | null = null;
let player: LibraryPlayer | null = null;
let ytApiPromise: Promise<void> | null = null;

/** Follows the music-row selection and plays a library song in place of the garden tune. */
export function initMusicLibrary(): void {
  if (typeof document === 'undefined' || player) return;
  player = new LibraryPlayer();
}

/** Opens search so a YouTube Music song can be added to the music list. */
export function openMusicSearch(): void {
  if (typeof document === 'undefined') return;
  initMusicLibrary();
  if (!search) search = new SongSearch();
  search.open();
}

class LibraryPlayer {
  private readonly stage: HTMLDivElement;
  private readonly host: HTMLDivElement;
  private embed: YtPlayer | null = null;
  private playingId: string | null = null;
  private isActivelyPlaying = false;
  private lastLoopMs = 0;

  constructor() {
    this.stage = document.createElement('div');
    this.stage.className = 'kg-lib-audio';
    this.stage.hidden = true;
    this.stage.setAttribute('aria-hidden', 'true');
    this.stage.innerHTML = `<div class="kg-lib-host"></div>`;
    ensureLibraryStyles();
    document.body.appendChild(this.stage);
    this.host = this.stage.querySelector('.kg-lib-host') as HTMLDivElement;
    const retryOnGesture = () => {
      if (!this.playingId || this.isActivelyPlaying) return;
      try {
        this.applyVolume();
        this.embed?.playVideo();
      } catch {
        // Ignore if iframe not yet ready
      }
    };
    window.addEventListener('pointerdown', retryOnGesture, { capture: true, passive: true });
    window.addEventListener('keydown', retryOnGesture, { capture: true, passive: true });
    store.subscribe(() => this.sync());
    this.sync();
  }

  private sync(): void {
    const settings = store.state.settings;
    const videoId = libraryVideoId(settings.jukeboxTrack);
    const track = settings.musicLibrary.find((row) => row.videoId === videoId) ?? null;
    this.applyVolume();
    if (!track) {
      this.playingId = null;
      this.isActivelyPlaying = false;
      sound.setExternalBgmFallback(false);
      this.stop();
      this.stage.hidden = true;
      return;
    }
    this.stage.hidden = false;
    if (this.playingId === track.videoId && this.embed) return;
    this.playingId = track.videoId;
    this.isActivelyPlaying = false;
    // Keep procedural BGM audible until YouTube actually starts playing (prevents silent reloads!)
    sound.setExternalBgmFallback(true);
    void this.play(track.videoId);
  }

  private async play(videoId: string): Promise<void> {
    sound.unlock();
    try {
      await loadYtIframeApi();
      // Guard against stale async resolution after the user switched/cleared tracks
      if (this.playingId !== videoId) return;
      const YT = window.YT;
      if (!YT) {
        sound.setExternalBgmFallback(true);
        return;
      }
      if (!this.embed) {
        this.embed = new YT.Player(this.host, {
          width: '240',
          height: '135',
          videoId,
          playerVars: {
            autoplay: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              event.target.setVolume(this.volume());
              if (this.playingId === videoId) {
                try {
                  event.target.playVideo();
                } catch {
                  // Autoplay may still await user gesture; retryOnGesture handles it
                }
              }
            },
            onStateChange: (event) => this.onState(event.data),
            onError: () => {
              this.isActivelyPlaying = false;
              sound.setExternalBgmFallback(true);
            },
          },
        });
      } else {
        this.embed.loadVideoById(videoId);
        this.applyVolume();
      }
    } catch {
      this.playingId = null;
      this.isActivelyPlaying = false;
      this.stage.hidden = true;
      sound.setExternalBgmFallback(true);
    }
  }

  private onState(state: number): void {
    const states = window.YT?.PlayerState;
    if (!states) return;
    if (state === states.PLAYING) {
      this.isActivelyPlaying = true;
      sound.setExternalBgmFallback(false);
      this.applyVolume();
      return;
    }
    if (state === states.BUFFERING) {
      this.applyVolume();
      return;
    }
    if (state !== states.ENDED || this.playingId === null) return;
    const now = Date.now();
    if (now - this.lastLoopMs < 800) return;
    this.lastLoopMs = now;
    try {
      this.embed?.loadVideoById(this.playingId);
    } catch {
      // The music-row selection stays; the next sync can load the song again.
    }
  }

  private stop(): void {
    try {
      this.embed?.stopVideo();
    } catch {
      // Player may not be ready.
    }
  }

  private applyVolume(): void {
    const cfg = store.state.settings;
    try {
      this.embed?.setVolume(youtubeVolumePercent(cfg.masterVolume, cfg.bgmVolume, cfg.muted));
    } catch {
      // Ignore until the embed is ready.
    }
  }

  private volume(): number {
    const cfg = store.state.settings;
    return youtubeVolumePercent(cfg.masterVolume, cfg.bgmVolume, cfg.muted);
  }
}

class SongSearch {
  private readonly root: HTMLDivElement;
  private readonly titleEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly savedEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly input: HTMLInputElement;
  private readonly searchBtn: HTMLButtonElement;
  private readonly closeBtn: HTMLButtonElement;
  private tracks: YtTrack[] = [];
  private busy = false;
  private hintKey: I18nKey = 'addHint';

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'kg-lib';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="kg-lib-backdrop"></div>
      <section class="kg-lib-panel" role="dialog" aria-modal="true">
        <header class="kg-lib-head">
          <h2 class="kg-lib-title"></h2>
          <button type="button" class="kg-lib-close"></button>
        </header>
        <form class="kg-lib-form">
          <input class="kg-lib-input" type="search" maxlength="80" enterkeyhint="search" />
          <button type="submit" class="kg-lib-search"></button>
        </form>
        <p class="kg-lib-hint"></p>
        <p class="kg-lib-saved-label"></p>
        <div class="kg-lib-saved"></div>
        <div class="kg-lib-list"></div>
      </section>
    `;
    ensureLibraryStyles();
    document.body.appendChild(this.root);
    this.titleEl = this.require('kg-lib-title');
    this.hintEl = this.require('kg-lib-hint');
    this.savedEl = this.require('kg-lib-saved') as HTMLDivElement;
    this.listEl = this.require('kg-lib-list') as HTMLDivElement;
    this.input = this.root.querySelector('.kg-lib-input') as HTMLInputElement;
    this.searchBtn = this.root.querySelector('.kg-lib-search') as HTMLButtonElement;
    this.closeBtn = this.root.querySelector('.kg-lib-close') as HTMLButtonElement;
    const form = this.root.querySelector('.kg-lib-form') as HTMLFormElement;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.search();
    });
    this.closeBtn.addEventListener('click', () => {
      this.root.hidden = true;
    });
    for (const el of [this.input, this.root]) {
      el.addEventListener('keydown', (event) => event.stopPropagation());
      el.addEventListener('keyup', (event) => event.stopPropagation());
    }
    store.subscribe(() => {
      if (this.root.hidden) return;
      this.applyChrome();
      this.paintSaved();
      this.paintResults();
    });
    this.applyChrome();
  }

  open(): void {
    this.root.hidden = false;
    this.applyChrome();
    this.paintSaved();
    this.paintResults();
    this.input.focus();
  }

  private async search(): Promise<void> {
    if (this.busy) return;
    const lang = store.state.settings.lang;
    const raw = this.input.value;
    const linked = parseYoutubeMusicUrl(raw);
    if (linked) {
      store.addLibraryTrack({ videoId: linked, title: t(lang, 'addLink'), artist: 'YouTube Music' });
      this.hintKey = 'addHint';
      this.applyChrome();
      this.paintSaved();
      return;
    }
    const query = sanitizeMusicQuery(raw);
    if (!query) return;
    this.busy = true;
    this.searchBtn.disabled = true;
    try {
      const endpoint = new URL('api/ytm/search', document.baseURI);
      endpoint.searchParams.set('q', query);
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error('search_failed');
      const body: unknown = await res.json();
      const rows = body && typeof body === 'object' ? (body as { tracks?: unknown }).tracks : [];
      this.tracks = Array.isArray(rows) ? rows.map(coerceYtTrack).filter((row): row is YtTrack => row !== null) : [];
      this.hintKey = this.tracks.length > 0 ? 'addHint' : 'addEmpty';
    } catch {
      this.tracks = [];
      this.hintKey = 'addOffline';
    } finally {
      this.busy = false;
      this.searchBtn.disabled = false;
      this.applyChrome();
      this.paintResults();
    }
  }

  private paintSaved(): void {
    const lang = store.state.settings.lang;
    const label = this.root.querySelector('.kg-lib-saved-label');
    if (label) label.textContent = t(lang, 'addSaved');
    this.savedEl.replaceChildren();
    const library = store.state.settings.musicLibrary;
    if (library.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'kg-lib-hint';
      empty.textContent = t(lang, 'addNone');
      this.savedEl.appendChild(empty);
      return;
    }
    for (const track of library) {
      const row = document.createElement('div');
      row.className = 'kg-lib-row';
      const name = document.createElement('span');
      name.textContent = track.artist ? `${track.title} - ${track.artist}` : track.title;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'kg-lib-remove';
      remove.textContent = t(lang, 'addRemove');
      remove.addEventListener('click', () => store.removeLibraryTrack(track.videoId));
      row.append(name, remove);
      this.savedEl.appendChild(row);
    }
  }

  private paintResults(): void {
    const lang = store.state.settings.lang;
    const owned = new Set(store.state.settings.musicLibrary.map((track) => track.videoId));
    this.listEl.replaceChildren();
    for (const track of this.tracks) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'kg-lib-result';
      const title = document.createElement('span');
      title.className = 'kg-lib-result-title';
      title.textContent = track.title;
      const meta = document.createElement('span');
      meta.className = 'kg-lib-result-meta';
      const action = owned.has(track.videoId) ? t(lang, 'addAdded') : t(lang, 'addAction');
      meta.textContent = [track.artist, track.duration, action].filter(Boolean).join('  ');
      button.append(title, meta);
      button.disabled = owned.has(track.videoId);
      button.addEventListener('click', () => {
        store.addLibraryTrack({ videoId: track.videoId, title: track.title, artist: track.artist });
      });
      this.listEl.appendChild(button);
    }
  }

  private applyChrome(): void {
    const lang = store.state.settings.lang;
    this.titleEl.textContent = t(lang, 'addTitle');
    this.searchBtn.textContent = t(lang, 'addSearch');
    this.closeBtn.textContent = t(lang, 'addClose');
    this.closeBtn.setAttribute('aria-label', t(lang, 'addClose'));
    this.input.placeholder = t(lang, 'addTitle');
    this.input.setAttribute('aria-label', t(lang, 'addSearch'));
    this.hintEl.textContent = t(lang, this.hintKey);
    this.root.querySelector('.kg-lib-panel')?.setAttribute('aria-label', t(lang, 'addTitle'));
  }

  private require(className: string): HTMLElement {
    const el = this.root.querySelector(`.${className}`);
    if (!el || !(el instanceof HTMLElement)) {
      throw new Error(`MusicLibrary missing .${className}`);
    }
    return el;
  }
}

function loadYtIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('yt_timeout'));
    }, 8000);
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timer);
      previous?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timer);
      ytApiPromise = null;
      reject(new Error('yt_script'));
    };
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

function ensureLibraryStyles(): void {
  if (document.getElementById('kg-lib-styles')) return;
  const style = document.createElement('style');
  style.id = 'kg-lib-styles';
  style.textContent = `
    .kg-lib { position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; padding: 12px; }
    .kg-lib[hidden] { display: none !important; }
    .kg-lib-backdrop { position: absolute; inset: 0; background: rgba(12, 7, 16, 0.55); }
    .kg-lib-panel {
      position: relative; width: min(360px, 100%); max-height: min(92dvh, 640px); overflow: auto;
      background: #241722; color: #fff5db; border: 2px solid #b8824c; box-shadow: 4px 4px 0 #120b15;
      font-family: var(--kg-font, ui-monospace, monospace); padding: 10px; display: flex; flex-direction: column; gap: 8px;
    }
    .kg-lib-head, .kg-lib-form, .kg-lib-row { display: flex; align-items: center; gap: 6px; }
    .kg-lib-title { flex: 1; font-size: 14px; color: #ffd54a; }
    .kg-lib-close, .kg-lib-search, .kg-lib-remove, .kg-lib-result {
      font-family: inherit; color: #fff5db; background: #3b2d34; border: 2px solid #8f5d38; cursor: pointer;
    }
    .kg-lib-close, .kg-lib-search, .kg-lib-remove { padding: 4px 8px; font-size: 12px; }
    .kg-lib-search { background: #3b6e4c; border-color: #f5c242; }
    .kg-lib-input {
      flex: 1; min-width: 0; font-family: inherit; font-size: 14px; color: #fff5db; background: #120b15;
      border: 2px solid #8f5d38; padding: 6px 8px; user-select: text; -webkit-user-select: text;
    }
    .kg-lib-hint, .kg-lib-saved-label, .kg-lib-result-meta { font-size: 12px; line-height: 1.35; color: #e4cfab; }
    .kg-lib-saved, .kg-lib-list { display: flex; flex-direction: column; gap: 4px; max-height: 140px; overflow: auto; }
    .kg-lib-row span { flex: 1; font-size: 12px; }
    .kg-lib-result { text-align: left; padding: 6px 8px; display: flex; flex-direction: column; gap: 2px; }
    .kg-lib-result:disabled { opacity: 0.55; cursor: default; }
    .kg-lib-result-title { font-size: 13px; }
    .kg-lib-audio {
      position: fixed; left: -4000px; top: 0; width: 240px; height: 135px;
      opacity: 0; pointer-events: none; overflow: hidden;
    }
    .kg-lib-audio[hidden] { display: none !important; }
    .kg-lib-host, .kg-lib-audio iframe { width: 240px; height: 135px; border: 0; }
  `;
  document.head.appendChild(style);
}
