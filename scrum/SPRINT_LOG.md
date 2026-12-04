# Kitty Garden — Sprint History Log

## Sprint 0 — Foundation & Studio Setup (2026-12-05)
- **Shipped**:
  - Initialized repository linked to `https://github.com/hoanganhminh/kitty-garden.git`.
  - Preserved 4 user visual reference plates in `docs/references/`.
  - Installed 20 Apache-2.0 skills from `gamedev-skills/awesome-gamedev-agent-skills` into `.agents/skills/` with license & notice attribution.
  - Created custom project skills: `spritecook-pixel-fx`, `kitty-scrum-loop`.
  - Authored `AGENTS.md`, `GEMINI.md`, `docs/GDD.md`, `docs/STORY_BIBLE.md`, `docs/ART_STYLE_GUIDE.md`, and Agile Scrum tracker files under `scrum/`.
  - Generated custom 16-bit pixel art key visual (`title_hero.png`) and Prologue comic card (`story_crow_crown.png`).
  - Configured Phaser `3.90.0`, TypeScript `5.9.3`, Vite `6.4.6`, Vitest `3.2.7`.
- **Visual Score**: N/A (Key art: 9.5/10 — strong match to all 4 reference plates).

## Sprint 1 — Playable Vertical Slice (2026-12-05)
- **Shipped**:
  - `tools/generate_sprites.py` generating 22 crisp binary-alpha (`[0, 255]`) dark-outlined (`#1c1420`) pixel sprite sheets & 4 seamless `mod 480` sunset castle parallax layers (verified via 2× & 4× contact sheet audit by `art-agent`).
  - Pure simulation modules under `src/systems/` + 9 passing Vitest unit tests (`tests/core.test.ts`).
  - Procedural Web Audio synthesizer (`src/audio/SoundEngine.ts`) with 4 BGM loops & 11 SFX.
  - SpriteCook-inspired pixel FX: `1×1` ordered 4×4 Bayer-dithered skies/water, Bayer/Iris/Curtain scene transitions, Hooke's law Y-sorted interactive tall grass, multi-layer scanline-shifted reflective pond water, Boids silhouette birds & fish schools, hitstop, white hit-flash, slash arcs, squash-stretch, screen shake.
  - All 6 scenes playable end-to-end (`Boot`, `Title`, `Story`, `Garden`, `Fishing`, `Battle`) + 5 RPG modals (`Wardrobe`, `Cats`, `Fishdex`, `Achievements`, `Settings`) + `EN`/`VI` toggle + auto-save.
  - Automated Playwright verifier (`tools/verify_visual.py`) with system Chrome/Edge fallback + HTTP 404 reporting.
- **Polish Pass Completed**:
  - Fixed `favicon.ico` 404 via inline SVG cat icon → **0 console/page/HTTP errors**.
  - Upgraded small UI font legibility at `480×270`, interpolated continuous winding woodland dirt path, shifted achievement toast clear of top bar, switched Bayer dither from `2×2` to silky `1×1` native texels, removed dark scrim rectangle on `TitleScene`.
- **Quality Gate**: `typecheck` PASS | `vitest` 9/9 PASS | `build` PASS (3.98s) | `verify:visual` PASS (6/6 scenes, 0 errors).
- **Visual Score**: **8.3 / 10** (Strong reference faithfulness; Sprint 2 queued for custom GLSL shaders, dynamic weather, pixel bitmap font, dialogue portraits, and modal toast polish).
