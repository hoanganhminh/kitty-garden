# Current Sprint — Sprint 18 (In Progress • `GOAL-18`)

> **Completed Prior Sprint**: **Sprint 17 (`v0.17.0`, `GOAL-17`) COMPLETE** — `79/79` Vitest tests, `45/45` Playwright screenshots, **8 Fishing Biomes, 40 Unique Fish, 32 Funny Hats (incl. Vietnamese Tết Pack: *Nón Lá, Khăn Đóng, Đào Mai, Đèn Ông Sao!*), 16 Weapons (incl. *Quạt Lì Xì Tết!*), 5 Sanctuary Seasons (`SUMMER/SPRING/AUTUMN/WINTER/TET ★`)**, `36` achievements, slim **`3.26 MB`** web zip, **`9.5 / 10` visual audit**, pushed to `origin main`.

- **Sprint Goal**: Ship the **Audio Jukebox, Ambient Foley Mixer, Object Pooling & 60 FPS Optimization, Visual Micro-Polish Pass & Refreshed HD Animated Trailer GIF!**
  - **In-Game Cozy Music Jukebox & Ambient Foley Mixer** (`src/systems/jukebox.ts` + `src/audio/SoundEngine.ts` + Settings/Garden Jukebox UI):
    - Browse & play **8 distinct procedural pentatonic Web Audio tracks** (*Woodland Meadow*, *Sunset Cove*, *Castle March*, *Boss Percussion*, *Sakura Twilight*, *Glacier Aurora*, *Volcano Forge*, *Tết Festival Chimes*!) with `AUTO / LOCK TRACK` mode!
    - **Independent Ambient Foley Channel toggles/volume** (*Ocean Waves*, *Campfire Crackle*, *Rain Drizzle*, *Night Crickets*, *Seagull Breeze*) safely synthesized via Web Audio filtered noise bursts & zero external MP3 bloat!
  - **60 FPS Object Pooling & Optimization (`src/fx/ObjectPool.ts` + `src/fx/FloatingText.ts` + `vite.config.ts`)**:
    - Reusable generic `ObjectPool<T>` utility (covered by Vitest!) + smooth Vite manual chunk splitting (`phaser`, `data`, `index` — bringing main chunk comfortably under `500 kB`!).
  - **Grand Visual Micro-Polish Pass (Sprint 17 P2 cleanup → `≥ 9.7/10` everywhere!)**:
    - Ground *Glacier Fjord* mountain peak bases behind the waterline + add vibrant mint-violet aurora ribbon across the fishing sky; soften *Lava Spring* smoke puff contours into organic pixel circles.
    - Pure-white `2×2` pixel snowflakes (`alpha=0.92`, higher density) for Winter Garden + denser pink *hoa đào* / gold *hoa mai* petals in Tết season.
    - Fix the tiny left-leaning apostrophe (`’` / `'`) bitmap glyph tilt in `tools/generate_font.py` so `Orbis's`, `Shiver's`, `Pyroclast's` lean cleanly right/straight!
  - **Refreshed HD Gameplay Showcase GIF & Storefront `README.md` (`tools/record_showcase.py`)**:
    - Regenerate **`docs/showcase/gameplay_preview.gif`** featuring our brand-new `v0.18.0` crisp bitmap fonts, `960×540` 4-zone sanctuary, Tết Nón Lá Mochi, *Lily Pad Hop*, bespoke Ch.2–10 parallax worlds & *Glacier Fjord* fishing!
    - Update `docs/showcase/*.png` hero gallery stills & final `kitty-garden-v0.18.0-web.zip`!
- **Version Target**: `v0.18.0` (Visual Taste Bar: **`>= 9.7 / 10`**)
- **Goal Reference**: `GOAL-18` in [GOALS.json](./GOALS.json)
