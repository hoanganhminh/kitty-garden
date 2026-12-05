export type PlatformKind = 'web' | 'discord' | 'steam' | 'mobile';

export interface PlatformAdapter {
  readonly kind: PlatformKind;
  readonly discordReady: boolean;
  init(): Promise<void>;
  setPresence(activityText: string): void;
  unlockPlatformAchievement(id: string): void;
  vibrate(ms: number): void;
  resolveAssetUrl(relativePath: string): string;
}

interface DiscordSdkLike {
  ready(): Promise<void>;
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

/**
 * Optional runtime lazy-loader for `@discord/embedded-app-sdk` that stays completely
 * tree-shaken / zero-bundle-bloat on standard Web, itch.io, Steam & Mobile builds.
 */
async function tryInitDiscordEmbeddedSdk(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    __KITTY_DISCORD_CLIENT_ID__?: string;
    __KITTY_DISCORD_SDK__?: DiscordSdkLike;
  };
  try {
    if (w.__KITTY_DISCORD_SDK__ && typeof w.__KITTY_DISCORD_SDK__.ready === 'function') {
      await w.__KITTY_DISCORD_SDK__.ready();
      return true;
    }
    const clientId = w.__KITTY_DISCORD_CLIENT_ID__;
    if (!clientId) return false;
    // Dynamic specifier string prevents Vite/Rollup from requiring the package at web build time
    const pkg = '@discord/' + 'embedded-app-sdk';
    const mod = (await import(/* @vite-ignore */ pkg)) as {
      DiscordSDK?: new (id: string) => DiscordSdkLike;
    };
    if (typeof mod?.DiscordSDK === 'function') {
      const sdk = new mod.DiscordSDK(clientId);
      await sdk.ready();
      w.__KITTY_DISCORD_SDK__ = sdk;
      return true;
    }
  } catch {
    // Gracefully fall back when SDK package is absent or running outside Discord Activity iframe
  }
  return false;
}

class UniversalPlatformAdapter implements PlatformAdapter {
  readonly kind: PlatformKind = detectPlatformKind();
  discordReady = false;

  async init(): Promise<void> {
    if (this.kind === 'discord') {
      this.discordReady = await tryInitDiscordEmbeddedSdk();
    }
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

  resolveAssetUrl(relativePath: string): string {
    const clean = relativePath.replace(/^\/+/, '');
    return clean.startsWith('./') ? clean : `./${clean}`;
  }
}

export const platform: PlatformAdapter = new UniversalPlatformAdapter();
