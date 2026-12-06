import type { SettingsState } from '../systems/gameState.ts';
import {
  AMBIENT_CHANNELS,
  defaultAmbientMix,
  isValidJukeboxTrack,
  libraryVideoId,
  sanitizeAmbientMix,
  sanitizeMusicLibrary,
  sanitizeMusicPick,
  type AmbientChannelId,
} from '../systems/jukebox.ts';

export type BgmTrack =
  | 'none'
  | 'title'
  | 'garden'
  | 'fishing'
  | 'battle'
  | 'boss'
  | 'sakura'
  | 'glacier'
  | 'volcano'
  | 'tet';

const NOTE_HZ: Record<string, number> = {
  A2: 110.0, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51,
};

interface TrackPattern {
  bpm: number;
  lead: (string | null)[];
  bass: (string | null)[];
  wave: OscillatorType;
  percussion?: 'boss' | 'forge' | 'tet';
  shimmer?: boolean;
}

const TRACKS: Record<Exclude<BgmTrack, 'none'>, TrackPattern> = {
  title: {
    bpm: 88,
    wave: 'triangle',
    lead: ['E5', null, 'G5', 'E5', 'D5', null, 'C5', null, 'A4', 'C5', 'D5', 'E5', 'G5', null, 'E5', null],
    bass: ['C3', null, null, null, 'G3', null, null, null, 'F3', null, null, null, 'G3', null, null, null],
  },
  garden: {
    bpm: 84,
    wave: 'triangle',
    lead: ['C5', null, 'E5', null, 'G5', 'E5', 'D5', null, 'A4', null, 'C5', 'D5', 'E5', null, 'C5', null],
    bass: ['C3', null, 'G3', null, 'A3', null, 'E3', null, 'F3', null, 'C3', null, 'G3', null, 'G3', null],
  },
  fishing: {
    bpm: 72,
    wave: 'sine',
    lead: ['F4', 'A4', 'C5', null, 'E5', null, 'C5', 'A4', 'D4', 'F4', 'A4', null, 'C5', null, 'G4', null],
    bass: ['F3', null, null, null, 'C3', null, null, null, 'D3', null, null, null, 'C3', null, null, null],
  },
  battle: {
    bpm: 132,
    wave: 'square',
    lead: ['C5', 'E5', 'G5', 'E5', 'F5', 'E5', 'D5', null, 'E5', 'G5', 'A5', 'G5', 'E5', 'D5', 'C5', null],
    bass: ['C3', null, 'G3', null, 'F3', null, 'G3', null, 'A3', null, 'E3', null, 'G3', 'G3', 'C3', null],
  },
  boss: {
    bpm: 146,
    wave: 'square',
    percussion: 'boss',
    lead: ['A4', 'C5', 'E5', 'A5', 'G5', 'E5', 'F5', 'E5', 'D5', 'F5', 'A5', 'G5', 'E5', 'D5', 'C5', 'B4'],
    bass: ['A2', null, 'E3', null, 'F3', null, 'E3', null, 'D3', null, 'F3', null, 'E3', 'E3', 'A2', null],
  },
  sakura: {
    bpm: 78,
    wave: 'triangle',
    shimmer: true,
    lead: ['A4', null, 'A4', 'B4', null, 'A4', 'B4', null, 'A4', 'B4', 'C5', 'B4', 'A4', 'F4', 'E4', null],
    bass: ['A3', null, null, null, 'E3', null, null, null, 'F3', null, null, null, 'E3', null, null, null],
  },
  glacier: {
    bpm: 68,
    wave: 'sine',
    shimmer: true,
    lead: ['E5', null, 'B5', null, 'G5', 'A5', 'B5', null, 'D6', null, 'B5', 'A5', 'G5', null, 'E5', null],
    bass: ['E3', null, null, null, 'C3', null, null, null, 'G3', null, null, null, 'D3', null, null, null],
  },
  volcano: {
    bpm: 124,
    wave: 'sawtooth',
    percussion: 'forge',
    lead: ['D4', 'F4', 'A4', null, 'G4', 'F4', 'D4', 'C4', 'D4', 'A4', 'C5', 'A4', 'G4', 'F4', 'E4', null],
    bass: ['D3', null, 'D3', null, 'C3', null, 'A2', null, 'D3', null, 'F3', null, 'G3', 'F3', 'D3', null],
  },
  tet: {
    bpm: 104,
    wave: 'triangle',
    percussion: 'tet',
    shimmer: true,
    lead: ['G5', 'E5', 'D5', 'E5', 'G5', 'A5', 'G5', null, 'C6', 'A5', 'G5', 'E5', 'D5', 'E5', 'G5', null],
    bass: ['C3', null, 'G3', null, 'A3', null, 'G3', null, 'F3', null, 'C3', null, 'G3', null, 'C3', null],
  },
};

const AMBIENT_BASE_SCALE: Record<AmbientChannelId, number> = {
  waves: 0.2,
  campfire: 0.17,
  rain: 0.16,
  crickets: 0.022,
  breeze: 0.15,
};

/**
 * Pure Web Audio API retro-cozy procedural music box, jukebox, ambient foley mixer,
 * and SFX synthesizer. Zero external audio assets required; gracefully silent in headless browsers.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private requestedTrack: BgmTrack = 'none';
  private currentTrack: BgmTrack = 'none';
  private stepIdx = 0;
  private timerId: number | null = null;
  private lastGrassMs = 0;
  private lastHoverMs = 0;
  private rainActive = false;
  private bossPhase = false;
  private externalBgmFallback = false;
  private globalUnlockBound = false;
  private pendingFirstTick = false;
  private ambientGains: Partial<Record<AmbientChannelId, GainNode>> = {};
  private ambientStarted = new Set<AmbientChannelId>();
  private settings: SettingsState = {
    masterVolume: 0.75,
    bgmVolume: 0.45,
    sfxVolume: 0.8,
    muted: false,
    screenShake: true,
    skyMood: 'sunset',
    weather: 'breeze',
    shadersEnabled: true,
    lang: 'en',
    autoBattle: false,
    touchControls: 'auto',
    season: 'summer',
    jukeboxTrack: 'auto',
    musicLibrary: [],
    ambientMix: defaultAmbientMix(),
  };

  applySettings(s: SettingsState): void {
    const musicLibrary = sanitizeMusicLibrary(s.musicLibrary);
    this.settings = {
      ...s,
      musicLibrary,
      jukeboxTrack: sanitizeMusicPick(s.jukeboxTrack, musicLibrary),
      ambientMix: sanitizeAmbientMix(s.ambientMix),
    };
    this.applyEffectiveBgm();
    this.updateAmbientMix();
  }

  syncSettings(s: SettingsState): void {
    this.applySettings(s);
  }

  getCurrentTrack(): BgmTrack {
    return this.currentTrack;
  }

  getRequestedTrack(): BgmTrack {
    return this.requestedTrack;
  }

  isRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  /**
   * Re-enables procedural BGM temporarily while a saved external YouTube Music track
   * is blocked by autoplay, loading, or errored — eliminating silent page reloads.
   */
  setExternalBgmFallback(active: boolean): void {
    const next = Boolean(active);
    if (this.externalBgmFallback === next) return;
    this.externalBgmFallback = next;
    this.applyEffectiveBgm();
  }

  /**
   * Installs capture-phase window listeners once so ANY pointer/touch/key interaction
   * across canvas or DOM HUD immediately unlocks Web Audio and plays note 0 with zero lag.
   */
  bindGlobalUnlock(): void {
    if (this.globalUnlockBound || typeof window === 'undefined') return;
    this.globalUnlockBound = true;
    const onGesture = () => {
      this.unlock();
    };
    window.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onGesture, { capture: true, passive: true });
    window.addEventListener('click', onGesture, { capture: true, passive: true });
  }

  private onContextRunning(): void {
    this.updateAmbientMix();
    if (this.pendingFirstTick && this.currentTrack !== 'none' && !this.settings.muted) {
      this.pendingFirstTick = false;
      this.tickBgm();
    }
  }

  unlock(): void {
    try {
      if (typeof window === 'undefined') return;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx
          .resume()
          .then(() => {
            if (this.ctx?.state === 'running') {
              this.onContextRunning();
            }
          })
          .catch(() => {
            // Still blocked until next user gesture
          });
      } else if (this.ctx.state === 'running') {
        this.onContextRunning();
      }
    } catch {
      // Headless or blocked autoplay
    }
  }

  setRainAmbience(active: boolean): void {
    this.rainActive = active;
    this.updateAmbientMix();
  }

  updateAmbientMix(): void {
    try {
      const baseVol = this.settings.muted ? 0 : this.settings.masterVolume * this.settings.bgmVolume;
      for (const ch of AMBIENT_CHANNELS) {
        const active =
          ch === 'rain' ? this.rainActive || this.settings.ambientMix.rain : this.settings.ambientMix[ch];
        if (active && this.ctx && !this.ambientStarted.has(ch)) {
          this.startAmbientChannel(ch);
        }
        const gain = this.ambientGains[ch];
        if (gain && this.ctx) {
          const target =
            active && baseVol > 0.002 ? Math.max(0.0001, baseVol * AMBIENT_BASE_SCALE[ch]) : 0.0001;
          gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.16);
        }
      }
    } catch {
      // ignore in headless browsers or restricted audio contexts
    }
  }

  private startAmbientChannel(ch: AmbientChannelId): void {
    if (!this.ctx || this.ambientStarted.has(ch)) return;
    try {
      const ctx = this.ctx;
      const sr = ctx.sampleRate;
      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.0001;
      masterGain.connect(ctx.destination);

      if (ch === 'rain') {
        const len = Math.max(1, Math.floor(sr * 2));
        const buf = ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          last = last * 0.72 + w * 0.28;
          data[i] = last;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1150;

        src.connect(filter);
        filter.connect(masterGain);
        src.start();
      } else if (ch === 'waves') {
        const len = Math.max(1, Math.floor(sr * 3));
        const buf = ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          last = last * 0.92 + w * 0.08;
          data[i] = Math.max(-1, Math.min(1, last * 2.2));
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 460;

        const swell = ctx.createGain();
        swell.gain.value = 0.65;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.16;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0.32;
        lfo.connect(lfoDepth);
        lfoDepth.connect(swell.gain);

        src.connect(filter);
        filter.connect(swell);
        swell.connect(masterGain);
        src.start();
        lfo.start();
      } else if (ch === 'campfire') {
        const len = Math.max(1, Math.floor(sr * 2.5));
        const buf = ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        let rumble = 0;
        let pop = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          rumble = rumble * 0.95 + w * 0.05;
          if (Math.random() < 0.0014) {
            pop = (Math.random() * 0.9 + 0.35) * (Math.random() < 0.5 ? 1 : -1);
          } else {
            pop *= 0.86;
          }
          data[i] = Math.max(-1, Math.min(1, rumble * 1.9 + pop * 0.45));
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1800;

        src.connect(filter);
        filter.connect(masterGain);
        src.start();
      } else if (ch === 'crickets') {
        const chirp = ctx.createGain();
        chirp.gain.value = 0.5;

        const oscA = ctx.createOscillator();
        oscA.type = 'sine';
        oscA.frequency.value = 3920;

        const oscB = ctx.createOscillator();
        oscB.type = 'sine';
        oscB.frequency.value = 4080;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 6.5;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0.45;
        lfo.connect(lfoDepth);
        lfoDepth.connect(chirp.gain);

        oscA.connect(chirp);
        oscB.connect(chirp);
        chirp.connect(masterGain);
        oscA.start();
        oscB.start();
        lfo.start();
      } else {
        // Soft woodland breeze with slowly sweeping bandpass filter
        const len = Math.max(1, Math.floor(sr * 3));
        const buf = ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          last = last * 0.84 + w * 0.16;
          data[i] = last;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 620;
        filter.Q.value = 1.8;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.12;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 220;
        lfo.connect(lfoDepth);
        lfoDepth.connect(filter.frequency);

        src.connect(filter);
        filter.connect(masterGain);
        src.start();
        lfo.start();
      }

      this.ambientGains[ch] = masterGain;
      this.ambientStarted.add(ch);
    } catch {
      // ignore in headless browsers
    }
  }

  setBossPhase(active: boolean): void {
    this.bossPhase = active;
  }

  startBgm(track: BgmTrack): void {
    this.playBgm(track);
  }

  playBgm(track: BgmTrack): void {
    this.requestedTrack = track;
    if (track !== 'battle') this.bossPhase = false;
    this.applyEffectiveBgm();
  }

  private resolveEffectiveTrack(): BgmTrack {
    if (libraryVideoId(this.settings.jukeboxTrack) && !this.externalBgmFallback) return 'none';
    const locked = this.settings.jukeboxTrack;
    if (isValidJukeboxTrack(locked) && locked !== 'auto') {
      return locked;
    }
    return this.requestedTrack;
  }

  private applyEffectiveBgm(): void {
    const target = this.resolveEffectiveTrack();
    if (this.currentTrack === target) return;
    this.currentTrack = target;
    this.stepIdx = 0;
    this.pendingFirstTick = target !== 'none';
    try {
      if (this.timerId !== null && typeof window !== 'undefined') {
        window.clearInterval(this.timerId);
        this.timerId = null;
      }
      if (target === 'none' || typeof window === 'undefined') return;
      const pat = TRACKS[target];
      const stepMs = Math.round((60 / pat.bpm / 2) * 1000);
      this.timerId = window.setInterval(() => this.tickBgm(), stepMs);
      if (this.ctx?.state === 'running' && !this.settings.muted) {
        this.pendingFirstTick = false;
        this.tickBgm();
      }
    } catch {
      // Safe no-op in headless/restricted contexts
    }
  }

  private tickBgm(): void {
    try {
      if (this.currentTrack === 'none' || this.settings.muted || !this.ctx || this.ctx.state !== 'running') {
        return;
      }
      const vol = this.settings.masterVolume * this.settings.bgmVolume;
      if (vol <= 0.005) return;
      const pat = TRACKS[this.currentTrack];
      const i = this.stepIdx % pat.lead.length;
      this.stepIdx++;

      const leadNote = pat.lead[i];
      if (leadNote && NOTE_HZ[leadNote]) {
        const hz = NOTE_HZ[leadNote];
        const leadGain =
          pat.wave === 'square' || pat.wave === 'sawtooth' ? vol * 0.062 : vol * 0.14;
        this.tone(hz, pat.shimmer ? 0.32 : 0.24, pat.wave, leadGain, 0.012);
        if (pat.shimmer && i % 2 === 0 && hz < 950) {
          this.tone(hz * 2, 0.2, 'sine', vol * 0.036, 0.008);
        }
      }
      const bassNote = pat.bass[i];
      if (bassNote && NOTE_HZ[bassNote]) {
        this.tone(NOTE_HZ[bassNote], 0.36, 'triangle', vol * 0.14, 0.015);
      }

      // Layered dynamic percussion during Boss phase / Boss fanfare / Forge / Tet tracks
      if (pat.percussion === 'boss' || (this.currentTrack === 'battle' && this.bossPhase)) {
        if (i % 4 === 0) {
          this.tone(110, 0.09, 'sine', vol * 0.22, 0.002, 42);
        } else if (i % 4 === 2) {
          this.noise(0.055, 2400, vol * 0.11, 1.2);
        } else if (i % 2 === 1) {
          this.noise(0.025, 6200, vol * 0.04, 2.0);
        }
      } else if (pat.percussion === 'forge') {
        if (i % 4 === 0) {
          this.tone(96, 0.12, 'sine', vol * 0.19, 0.002, 38);
        } else if (i % 8 === 4) {
          // Soft blacksmith anvil chime
          this.tone(1174.66, 0.08, 'triangle', vol * 0.065, 0.002, 987.77);
        } else if (i % 4 === 2) {
          this.noise(0.045, 1900, vol * 0.075, 1.6);
        }
      } else if (pat.percussion === 'tet') {
        if (i % 4 === 0) {
          this.tone(140, 0.08, 'triangle', vol * 0.11, 0.003, 78);
        } else if (i % 4 === 2) {
          // Cozy wooden clapper pulse
          this.noise(0.03, 3100, vol * 0.05, 2.4);
        }
      }
    } catch {
      // Safe no-op in headless/restricted contexts
    }
  }

  private sfxGain(): number {
    if (this.settings.muted || !this.ctx || this.ctx.state !== 'running') return 0;
    return this.settings.masterVolume * this.settings.sfxVolume;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    attack = 0.008,
    endFreq?: number,
    delay = 0,
  ): void {
    if (!this.ctx || volume <= 0.001) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Safe no-op in headless/restricted contexts
    }
  }

  private noise(duration: number, filterHz: number, volume: number, q = 1.2, delaySec = 0): void {
    if (!this.ctx || volume <= 0.001) return;
    try {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.max(1, Math.floor(sampleRate * duration));
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterHz;
      filter.Q.value = q;

      const gain = this.ctx.createGain();
      const now = this.ctx.currentTime + delaySec;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch {
      // Safe no-op in headless/restricted contexts
    }
  }

  uiClick(): void {
    const g = this.sfxGain();
    this.tone(540, 0.06, 'triangle', g * 0.18, 0.004, 720);
  }

  uiHover(): void {
    const now = performance.now();
    if (now - this.lastHoverMs < 70) return;
    this.lastHoverMs = now;
    const g = this.sfxGain();
    this.tone(680, 0.03, 'sine', g * 0.05, 0.002, 760);
  }

  koiSplash(): void {
    const g = this.sfxGain();
    this.tone(310, 0.08, 'sine', g * 0.11, 0.004, 520);
    this.noise(0.08, 1500, g * 0.06, 1.1);
  }

  cannonSplash(): void {
    const g = this.sfxGain();
    this.tone(180, 0.28, 'sawtooth', g * 0.14, 0.005, 58);
    this.noise(0.32, 950, g * 0.22, 0.7);
    this.tone(523, 0.16, 'triangle', g * 0.15, 0.01, 784, 0.06);
  }

  coin(): void {
    const g = this.sfxGain();
    this.tone(988, 0.07, 'square', g * 0.07, 0.004);
    this.tone(1319, 0.16, 'triangle', g * 0.16, 0.005, undefined, 0.06);
  }

  meow(): void {
    const g = this.sfxGain();
    const pitch = 520 + Math.random() * 140;
    this.tone(pitch, 0.12, 'triangle', g * 0.2, 0.015, pitch * 1.38);
    this.tone(pitch * 1.35, 0.16, 'sine', g * 0.18, 0.01, pitch * 0.92, 0.09);
  }

  grassRustle(): void {
    const now = performance.now();
    if (now - this.lastGrassMs < 240) return;
    this.lastGrassMs = now;
    const g = this.sfxGain();
    this.noise(0.075, 1900 + Math.random() * 600, g * 0.08, 1.8);
  }

  waterPlop(): void {
    const g = this.sfxGain();
    this.tone(240, 0.09, 'sine', g * 0.24, 0.004, 590);
    this.noise(0.09, 1200, g * 0.1, 0.9);
  }

  biteAlert(): void {
    const g = this.sfxGain();
    this.tone(740, 0.07, 'square', g * 0.09, 0.003);
    this.tone(1046, 0.12, 'square', g * 0.09, 0.003, undefined, 0.07);
  }

  fishCatch(rare = false): void {
    const g = this.sfxGain();
    const notes = rare ? [523, 659, 784, 1046, 1318] : [523, 659, 784, 1046];
    notes.forEach((hz, idx) => {
      this.tone(hz, 0.16, 'triangle', g * 0.2, 0.008, undefined, idx * 0.075);
    });
  }

  swordSlash(crit = false): void {
    const g = this.sfxGain();
    this.noise(0.08, crit ? 2800 : 1800, g * 0.16, 1.4);
    this.tone(crit ? 420 : 290, 0.09, 'sawtooth', g * 0.08, 0.003, 110);
  }

  crowCaw(): void {
    const g = this.sfxGain();
    this.tone(360, 0.14, 'sawtooth', g * 0.07, 0.01, 250);
  }

  victory(): void {
    const g = this.sfxGain();
    const notes = [523, 659, 784, 659, 1046];
    notes.forEach((hz, i) => {
      this.tone(hz, i === 4 ? 0.42 : 0.13, 'triangle', g * 0.22, 0.008, undefined, i * 0.1);
    });
  }

  defeat(): void {
    const g = this.sfxGain();
    [392, 349, 311, 261].forEach((hz, i) => {
      this.tone(hz, 0.22, 'triangle', g * 0.18, 0.01, undefined, i * 0.13);
    });
  }

  levelUp(): void {
    const g = this.sfxGain();
    [440, 554, 659, 880].forEach((hz, i) => {
      this.tone(hz, 0.18, 'triangle', g * 0.2, 0.008, undefined, i * 0.07);
    });
  }

  comboChime(combo: number, rare = false): void {
    const g = this.sfxGain();
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
    const hz = scale[Math.min(scale.length - 1, Math.max(0, combo - 1))];
    this.tone(hz, rare ? 0.24 : 0.14, 'triangle', g * 0.2, 0.004);
    if (rare) {
      this.tone(hz * 1.5, 0.2, 'sine', g * 0.16, 0.006, undefined, 0.055);
    }
  }

  mothBonk(): void {
    const g = this.sfxGain();
    this.tone(210, 0.14, 'sawtooth', g * 0.1, 0.005, 120);
  }

  fireSlam(): void {
    const g = this.sfxGain();
    // Deep volcanic stomp + warm ember crackle
    this.tone(135, 0.26, 'sawtooth', g * 0.22, 0.005, 48);
    this.tone(92, 0.3, 'triangle', g * 0.24, 0.004, 42);
    this.noise(0.22, 680, g * 0.22, 0.8);
    this.noise(0.14, 2100, g * 0.1, 1.8, 0.05);
  }

  frostGale(): void {
    const g = this.sfxGain();
    // Crisp popsicle smash + sparkling icy wind shimmer
    this.noise(0.26, 2600, g * 0.18, 1.2);
    this.tone(1174, 0.14, 'triangle', g * 0.14, 0.004, 880);
    this.tone(1568, 0.16, 'sine', g * 0.12, 0.005, 1046, 0.045);
    this.tone(180, 0.18, 'triangle', g * 0.18, 0.004, 72);
  }

  snowballHit(): void {
    const g = this.sfxGain();
    this.noise(0.08, 3000, g * 0.1, 1.6);
    this.tone(988, 0.07, 'sine', g * 0.09, 0.003, 660);
  }

  doorChime(): void {
    const g = this.sfxGain();
    // Warm wooden bell shop chime when stepping into/out of the Cat Cottage
    this.tone(659.25, 0.16, 'triangle', g * 0.16, 0.006);
    this.tone(880, 0.22, 'sine', g * 0.15, 0.008, undefined, 0.075);
    this.tone(1318.5, 0.28, 'sine', g * 0.1, 0.01, undefined, 0.14);
  }

  woodPlace(): void {
    const g = this.sfxGain();
    // Soft hollow oak thump + tiny brass latch click
    this.tone(175, 0.085, 'triangle', g * 0.2, 0.003, 95);
    this.noise(0.045, 820, g * 0.11, 1.4);
    this.tone(420, 0.04, 'sine', g * 0.07, 0.002, 520, 0.025);
  }

  pickClink(perfect = false): void {
    const g = this.sfxGain();
    this.noise(0.05, perfect ? 3400 : 2100, g * 0.14, 2.2);
    this.tone(perfect ? 1046.5 : 740, 0.1, 'triangle', g * 0.16, 0.002, perfect ? 1568 : 620);
    if (perfect) {
      this.tone(1568, 0.16, 'sine', g * 0.12, 0.004, undefined, 0.035);
    }
  }

  crystalChime(tier = 0): void {
    const g = this.sfxGain();
    const notes = [587.33, 783.99, 987.77, 1174.66, 1479.98];
    const base = notes[Math.max(0, Math.min(notes.length - 2, tier))];
    this.tone(base, 0.2, 'sine', g * 0.15, 0.005);
    this.tone(base * 1.5, 0.26, 'triangle', g * 0.12, 0.006, undefined, 0.055);
  }

  geodeBurst(): void {
    const g = this.sfxGain();
    this.noise(0.11, 1400, g * 0.16, 1.0);
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((hz, i) => {
      this.tone(hz, 0.22, 'sine', g * 0.14, 0.005, undefined, i * 0.05);
    });
  }

  springSparkle(): void {
    const g = this.sfxGain();
    this.tone(440, 0.14, 'sine', g * 0.12, 0.008, 660);
    this.tone(880, 0.22, 'sine', g * 0.11, 0.01, 1174, 0.07);
    this.noise(0.09, 1600, g * 0.05, 1.4);
  }

  snip(): void {
    const g = this.sfxGain();
    // Crisp wooden bonsai-shears double-clip
    this.noise(0.032, 3200, g * 0.16, 2.5);
    this.tone(920, 0.03, 'triangle', g * 0.1, 0.001, 460);
    this.noise(0.025, 2600, g * 0.09, 2.0, 0.028);
  }

  waterMist(): void {
    const g = this.sfxGain();
    // Gentle fine spray spritz + tiny shimmering dew chime
    this.noise(0.18, 4200, g * 0.11, 0.9);
    this.tone(1174.66, 0.14, 'sine', g * 0.08, 0.01, 1568, 0.04);
  }

  boatBoost(): void {
    const g = this.sfxGain();
    // Breezy rushing brook chevron tailwind whoosh + cheerful chord
    this.noise(0.16, 1750, g * 0.12, 1.1);
    this.tone(523.25, 0.12, 'triangle', g * 0.14, 0.005, 783.99);
    this.tone(783.99, 0.16, 'sine', g * 0.12, 0.005, 1046.5, 0.045);
  }

  kittenMew(): void {
    const g = this.sfxGain();
    // Tiny high-pitched joyful baby kitten squeak-mew!
    const base = 920 + Math.random() * 140;
    this.tone(base, 0.085, 'sine', g * 0.15, 0.008, base * 1.42);
    this.tone(base * 1.38, 0.095, 'triangle', g * 0.12, 0.006, base * 1.05, 0.055);
  }

  festivalChime(): void {
    const g = this.sfxGain();
    // Warm pentatonic paper-lantern evening chime arpeggio
    [523.25, 659.25, 783.99, 987.77, 1318.5].forEach((hz, i) => {
      this.tone(hz, 0.34, 'sine', g * 0.13, 0.012, undefined, i * 0.075);
    });
  }

  shutterClick(): void {
    const g = this.sfxGain();
    this.noise(0.03, 3800, g * 0.18, 2.2);
    this.tone(1100, 0.025, 'square', g * 0.06, 0.001, 480);
    this.noise(0.045, 2200, g * 0.12, 1.8, 0.035);
    this.tone(1318.5, 0.12, 'sine', g * 0.09, 0.005, undefined, 0.06);
  }

  stickerPop(): void {
    const g = this.sfxGain();
    this.tone(540, 0.06, 'sine', g * 0.14, 0.003, 980);
  }
}

export const sound = new SoundEngine();
