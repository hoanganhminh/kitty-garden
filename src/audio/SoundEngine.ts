import type { SettingsState } from '../systems/gameState.ts';

export type BgmTrack = 'none' | 'title' | 'garden' | 'fishing' | 'battle';

const NOTE_HZ: Record<string, number> = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
};

interface TrackPattern {
  bpm: number;
  lead: (string | null)[];
  bass: (string | null)[];
  wave: OscillatorType;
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
};

/**
 * Pure Web Audio API retro-cozy procedural music box & SFX synthesizer.
 * Zero external audio assets required; gracefully silent in headless browsers.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private currentTrack: BgmTrack = 'none';
  private stepIdx = 0;
  private timerId: number | null = null;
  private lastGrassMs = 0;
  private lastHoverMs = 0;
  private rainNode: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainActive = false;
  private bossPhase = false;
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
  };

  syncSettings(s: SettingsState): void {
    this.settings = { ...s };
    this.updateRainGain();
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
        void this.ctx.resume();
      }
      if (this.rainActive && !this.rainNode) {
        this.startRainNode();
      }
    } catch {
      // Headless or blocked autoplay
    }
  }

  setRainAmbience(active: boolean): void {
    this.rainActive = active;
    if (active) {
      if (this.ctx && !this.rainNode) this.startRainNode();
      this.updateRainGain();
    } else if (this.rainGain && this.ctx) {
      try {
        this.rainGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
      } catch {
        // ignore
      }
    }
  }

  private startRainNode(): void {
    if (!this.ctx || this.rainNode) return;
    try {
      const sr = this.ctx.sampleRate;
      const len = sr * 2;
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        // Soft pink-ish filtered rain hiss
        last = last * 0.72 + w * 0.28;
        data[i] = last;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1150;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();
      this.rainNode = src;
      this.rainGain = gain;
      this.updateRainGain();
    } catch {
      // ignore in headless browsers
    }
  }

  private updateRainGain(): void {
    if (!this.rainGain || !this.ctx) return;
    const target =
      this.rainActive && !this.settings.muted
        ? Math.max(0.0001, this.settings.masterVolume * this.settings.bgmVolume * 0.16)
        : 0.0001;
    try {
      this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
    } catch {
      // ignore
    }
  }

  setBossPhase(active: boolean): void {
    this.bossPhase = active;
  }

  playBgm(track: BgmTrack): void {
    if (track !== 'battle') this.bossPhase = false;
    if (this.currentTrack === track) return;
    this.currentTrack = track;
    this.stepIdx = 0;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (track === 'none' || typeof window === 'undefined') return;
    const pat = TRACKS[track];
    const stepMs = Math.round((60 / pat.bpm / 2) * 1000);
    this.timerId = window.setInterval(() => this.tickBgm(), stepMs);
  }

  private tickBgm(): void {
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
      const leadGain = pat.wave === 'square' ? vol * 0.065 : vol * 0.14;
      this.tone(NOTE_HZ[leadNote], 0.24, pat.wave, leadGain, 0.012);
    }
    const bassNote = pat.bass[i];
    if (bassNote && NOTE_HZ[bassNote]) {
      this.tone(NOTE_HZ[bassNote], 0.36, 'triangle', vol * 0.14, 0.015);
    }
    // Layered dynamic percussion during Boss phase in Battle BGM!
    if (this.currentTrack === 'battle' && this.bossPhase) {
      if (i % 4 === 0) {
        this.tone(110, 0.09, 'sine', vol * 0.22, 0.002, 42);
      } else if (i % 4 === 2) {
        this.noise(0.055, 2400, vol * 0.11, 1.2);
      } else if (i % 2 === 1) {
        this.noise(0.025, 6200, vol * 0.04, 2.0);
      }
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
  }

  private noise(duration: number, filterHz: number, volume: number, q = 1.2, delaySec = 0): void {
    if (!this.ctx || volume <= 0.001) return;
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
}

export const sound = new SoundEngine();
