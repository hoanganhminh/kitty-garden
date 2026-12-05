export type PlatformKind = 'web' | 'discord' | 'steam' | 'mobile';

export interface PlatformAdapter {
  readonly kind: PlatformKind;
  init(): Promise<void>;
  setPresence(activityText: string): void;
  unlockPlatformAchievement(id: string): void;
  vibrate(ms: number): void;
}

function detectPlatformKind(): PlatformKind {
  if (typeof window === 'undefined') return 'web';
  const params = new URLSearchParams(window.location.search);
  if (params.has('frame_id') && params.has('instance_id')) return 'discord';
  const w = window as unknown as { __TAURI__?: unknown; steamBridge?: unknown; Capacitor?: unknown };
  if (w.__TAURI__ || w.steamBridge) return 'steam';
  if (w.Capacitor) return 'mobile';
  return 'web';
}

class UniversalPlatformAdapter implements PlatformAdapter {
  readonly kind: PlatformKind = detectPlatformKind();

  async init(): Promise<void> {
    // Drop-in initialization seam for Discord Embedded App SDK (`frame_id`),
    // Tauri/Electron Steamworks bridge, or Capacitor haptics/storage plugins.
  }

  setPresence(activityText: string): void {
    if (typeof document !== 'undefined') {
      document.title = `Kitty Garden — ${activityText}`;
    }
  }

  unlockPlatformAchievement(id: string): void {
    if (typeof window === 'undefined') return;
    const bridge = (window as unknown as { steamBridge?: { unlockAchievement?: (k: string) => void } }).steamBridge;
    try {
      bridge?.unlockAchievement?.(id);
    } catch {
      // gracefully ignore on plain web
    }
  }

  vibrate(ms: number): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {
      // ignore unsupported browsers
    }
  }
}

export const platform: PlatformAdapter = new UniversalPlatformAdapter();
