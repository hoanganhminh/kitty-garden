# Multi-Platform Publishing Guide — Kitty Garden: Whiskers & Waves

Because **Kitty Garden** is built on strict Vite + TypeScript + Phaser `3.90` with `base: './'`, relative `./assets/...` URLs, crisp `480×270` scaling, and `src/platform/PlatformAdapter.ts`, the exact same `dist/` bundle ships everywhere:

## 1. GitHub Pages (Automated CI)
Already wired in [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)!
1. Open your GitHub repository **Settings → Pages**.
2. Under **Build and deployment**, choose **Source: GitHub Actions**.
3. Every push to `main` automatically runs `typecheck`, `vitest`, `vite build`, and deploys `dist/`!

## 2. itch.io (HTML5 Browser Game)
1. Build & zip cleanly:
   ```powershell
   npm run build; npm run package:itch
   ```
   Output: `artifacts/releases/kitty-garden-v<version>-web.zip`.
2. Upload via itch.io dashboard (check **"This file will be played in the browser"**, recommended viewport **`960 × 540`**, enable Fullscreen button & Mobile friendly), or automate with **butler**:
   ```powershell
   butler push artifacts/releases/kitty-garden-v0.7.0-web.zip hoanganhminh/kitty-garden:html5 --userversion 0.7.0
   ```

## 3. Discord Activities (Embedded App SDK)
1. `npm install @discord/embedded-app-sdk`
2. `src/platform/PlatformAdapter.ts` already includes a **zero-bundle-bloat lazy dynamic loader** (`tryInitDiscordEmbeddedSdk()`). Set `window.__KITTY_DISCORD_CLIENT_ID__ = '<YOUR_CLIENT_ID>'` before boot (or attach an existing SDK instance to `window.__KITTY_DISCORD_SDK__`) and `platform.init()` automatically runs `sdk.ready()` when `frame_id` & `instance_id` query params are present!
3. All asset paths use relative `./assets/...` URLs (`platform.resolveAssetUrl()`), compatible with Discord's activity URL proxy!

## 4. Steam Desktop (Tauri / Electron)
- Ready-to-use templates live under `packaging/steam/`:
  - `packaging/steam/tauri.conf.json` — Tauri v2 desktop wrapper pointing to `../../dist` (`960×540` crisp integer 2× default window, `#140e18` framing, scales nearest-neighbor cleanly to 1440p/4K!).
  - `packaging/steam/app_build.vdf` — SteamPipe depot upload template (replace `AppID` and `DepotID` before running `steamcmd +run_app_build`).
- Hook Steamworks achievements (`steamworks.js`) into `PlatformAdapter.unlockPlatformAchievement(id)` — all **36 achievement IDs** in `src/data/achievements.ts` already fire through this single method!

## 5. iOS & Android (Capacitor — Portrait & Landscape!)
```powershell
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap init "Kitty Garden" "com.hoanganhminh.kittygarden" --web-dir dist
npm run build; npx cap sync
```
Supports **both Mobile Landscape AND full-height Mobile Portrait Handheld Mode** (`env(safe-area-inset-*)` notch/home-bar safe areas, `ZOOM / FIT` framing toggle, live scene-adaptive walnut-brass touch console deck, virtual analog thumbstick, pinch-to-zoom, and 1-tap Map & Menu Drawer)!
