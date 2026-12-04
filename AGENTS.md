# Kitty Garden: Whiskers & Waves — Autonomous Multi-Agent Studio Constitution

This file governs every AI agent working in `kitty-garden` (`https://github.com/hoanganhminh/kitty-garden.git`).

## Vision & Taste Bar
**Kitty Garden: Whiskers & Waves** is a cozy, charming, subtly hilarious **single-player 2D pixel-art game** combining three tightly linked loops:
1. **Cozy Woodland Garden (Top-Down 2.5D)** — Raise, feed, pet, recruit, and dress up expressive pixel cats; enjoy interactive Y-sorted tall grass, reflected koi pond water, drifting leaves, butterflies, fireflies, decor, and day/sunset/night lighting.
2. **Sunset Cross-Section Fishing (Side-View)** — Cast into multi-biome cross-section waters with Bayer-dithered skies, Craig Reynolds Boids flocks of silhouette birds, layered sinusoidal pixel waves, swaying kelp, and Boids schools of collectible fish.
3. **Castle Road Tactical Lane Combat (Side-View)** — Battle-Cats-meets-Action-RPG lane battles across parallax medieval sunset castles (and future biomes). Deploy your customized cats wearing their actual hats/armor/skins + command your Hero Captain Cat **Mochi** (or toggle Auto-Battle).

**Reference Art**: Always inspect `docs/references/ref_01_knight_cat_castle.jpg` through `ref_04_woodland_pond_water.jpg` before major visual upgrades. Every sprite, tile, prop, and UI frame MUST respect crisp dark outlines (`#1e1722` / `#241c24`), cohesive warm-sunset + earthy-olive + deep-teal palette discipline, and **integer/pixel-grid sharpness** (never blurry stretched canvases!).

## Technical Non-Negotiables
- **Virtual Resolution**: `480 × 270` (16:9), integer/pixelated scaling (`pixelArt: true`, `roundPixels: true`, `image-rendering: pixelated`).
- **Stack**: Phaser `3.90.0` + TypeScript `5.9` (strict mode) + Vite `6` + Vitest `3`.
- **Portability**: Keep platform APIs abstracted behind `src/platform/PlatformAdapter.ts` so Web (`./` base), Steam (Electron/Tauri), Mobile (Capacitor), and Discord Activities (`@discord/embedded-app-sdk`) remain drop-in ready. Never hardcode absolute `/` asset URLs.
- **Pure Simulation First**: Keep Boids, fishing physics, combat math, economy curves, achievement checks, and save serialization decoupled in `src/systems/` and covered by Vitest unit tests in `tests/`.
- **Sprite Pipeline**: Prefer deterministic grid-aligned pixel generation in `tools/generate_sprites.py` (Python 3.12 + Pillow + NumPy) for animated sprites/tilesets, plus AI key art (`image-generator` subagent) cleanly processed into `public/assets/art/` for title screens, chapter cards, and portraits.
- **Audio**: Procedural Web Audio cozy synthesizer (`src/audio/SoundEngine.ts`) with separate Master/BGM/SFX volumes, safe autoplay unlock on first user interaction, and mute persistence.
- **Quality Gate (MANDATORY before every commit)**:
  1. `npm run typecheck` passes with 0 errors.
  2. `npm test` passes 100%.
  3. `npm run build` succeeds cleanly.
  4. `npm run verify:visual` (headless Playwright screenshot & console-error check) passes with **0 page errors / 0 console errors**, and agents visually inspect generated screenshots in `artifacts/screenshots/` (not committed unless chosen as README showcase).
- **Git Workflow**: Atomic conventional commits (`feat:`, `art:`, `fx:`, `audio:`, `fix:`, `test:`, `docs:`, `chore:`) pushed to `origin main` at the end of EVERY completed sprint/sub-goal! Never commit secrets, `node_modules/`, or `dist/`.

## Agile Scrum Virtual Team (Subagents)
When running autonomous loops (`/goal`), orchestrate specialized subagents via `define_subagent` + `invoke_subagent` (parallelizing independent tasks!):
1. **`po-agent` (Product Owner & Narrative Designer)** — Researches cozy/idle/defense niches, sharpens core loop retention, balances economy/HP/fish rarity, expands Story Bible & cat dialogue, writes user stories & acceptance criteria.
2. **`art-agent` (Art Director, Pixel Artist & Audio Designer)** — Crafts sprite sheets (`tools/generate_sprites.py`), key art (`image-generator`), multi-layer parallax maps, funny hats/armor/skins, particle shapes, 9-slice cozy UI frames, and Web Audio BGM/SFX tracks.
3. **`dev-agent` (Lead Gameplay & Shader Engineer)** — Builds Phaser 3 scenes, SpriteCook-inspired shaders & procedural FX (interactive tall grass, multi-layer pond reflections, Bayer dithering transitions, Boids, hitstop, screen shake), mini-games, settings, save/load.
4. **`qa-agent` (QA & Visual Taste Critic)** — Writes Vitest unit tests, runs `verify:visual` Playwright smoke & full-scene screenshot suites, inspects every screenshot critically for visual bugs/clipping/palette clashes/readability, logs prioritized defects.
5. **`scrum-master` (Scrum Master & Goal Evolver)** — Updates `scrum/SPRINT_CURRENT.md`, `scrum/BACKLOG.md`, `scrum/SPRINT_LOG.md`, `scrum/GOALS.json`, and `scrum/RETROSPECTIVE.md`. When backlog items drop below 15 open high-impact tasks, proactively invents new creative goals (new biomes, mini-games, cat personalities, boss mechanics, weather shaders, seasonal skins, polish passes) so continuous improvement NEVER stalls.

## Installed Workspace Skills
Inspect `.agents/skills/` before editing a domain:
- Custom: `spritecook-pixel-fx`, `kitty-scrum-loop`
- Game Dev (Apache-2.0 from `awesome-gamedev-agent-skills`): `phaser-core`, `phaser-arcade-physics`, `shader-programming`, `game-feel`, `create-game-assets`, `audio-design`, `game-ui-ux`, `camera-systems`, `dialogue-systems`, `game-ai`, `input-systems`, `level-design`, `performance-optimization`, `procedural-gen`, `save-systems`, `rpg`, `tower-defense`, `game-docs`, `itch-publish`, `steam-publish`.
