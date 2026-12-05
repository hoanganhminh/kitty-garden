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
2. In `src/platform/PlatformAdapter.ts`, plug your Discord Application Client ID inside `DiscordPlatformAdapter.init()`:
   ```ts
   const { DiscordSDK } = await import('@discord/embedded-app-sdk');
   const sdk = new DiscordSDK(CLIENT_ID);
   await sdk.ready();
   ```
3. All asset paths are already relative (`./assets/...`), compatible with Discord's activity URL proxy!

## 4. Steam Desktop (Tauri / Electron)
- Wrap `dist/` inside a lightweight **Tauri v2** or **Electron** shell pointing at `dist/index.html` (`1280×720` default window, nearest-neighbor pixelated canvas scales crisply to 4K!).
- Hook Steamworks achievements (`steamworks.js`) into `PlatformAdapter.unlockPlatformAchievement(id)` — all **25 achievement IDs** in `src/data/achievements.ts` already fire through this single method!

## 5. iOS & Android (Capacitor)
```powershell
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap init "Kitty Garden" "com.hoanganhminh.kittygarden" --web-dir dist
npm run build; npx cap sync
```
Mobile touch hold pads (`◀ / ▶`), tap-to-move garden walking, tap-to-cast fishing, tap-to-catch fireflies, and tap-to-flip fish grilling work out of the box!
