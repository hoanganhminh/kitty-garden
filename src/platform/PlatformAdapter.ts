export type PlatformKind = 'web' | 'discord' | 'steam' | 'mobile';

export interface PlatformAdapter {
  readonly kind: PlatformKind;
  init(): Promise<void>;
  setPresence(activityText: string): void;
  unlockPlatformAchievement(id: string): void;
  vibrate(ms: number): void;
}

class WebPlatformAdapter implements PlatformAdapter {
  readonly kind: PlatformKind = 'web';

  async init(): Promise<void> {
    // Future hook: detect Discord Activity frame query params (`frame_id`)
    // and dynamically initialize `@discord/embedded-app-sdk`, or Electron/Steam bridge.
  }

  setPresence(activityText: string): void {
    if (typeof document !== 'undefined') {
      document.title = `Kitty Garden — ${activityText}`;
    }
  }

  unlockPlatformAchievement(_id: string): void {
    // No-op on plain web; Steamworks / Discord bridge hooks here later.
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

export const platform: PlatformAdapter = new WebPlatformAdapter();
