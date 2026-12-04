# Current Sprint — Sprint 2 (Queued for Overnight `/goal` Loop)

- **Sprint Goal**: Elevate visual taste & atmosphere toward `8.8+/10` via custom WebGL GLSL pixel shaders (with Canvas fallback), dynamic weather (drizzle w/ pond ripple hits, floating petals, breeze), expressive `32×32` dialogue portraits, leaping pond koi, and complete English/Vietnamese localization polish.
- **Target Stories**: `KG-020` through `KG-025` (see `scrum/BACKLOG.md`).
- **Carryover Polish Notes from Sprint 1 Visual Audit**:
  - In `BattleScene`, place the small control hint line (`A/D Move Mochi...`) cleanly inside a slightly darker translucent strip or inside the dock header so it reads effortlessly against the bright grassy brick edge.
  - Ensure `Achievement Toast` auto-hides behind or below top modal tabs when a modal is open (`04_wardrobe.png`).
  - Consider bitmap pixel font (`Press Start 2P` / `Silkscreen` or custom generated pixel bitmap font via `tools/generate_sprites.py`) for authentic crispy retro typography!
- **Definition of Done**:
  1. `npm run typecheck` — 0 errors.
  2. `npm test` — 100% passing (add tests for weather & portrait/i18n coverage).
  3. `npm run build` — clean production bundle.
  4. `npm run verify:visual` — 0 console/page/HTTP errors + screenshots inspected via `read_file`.
  5. Atomic conventional commit & `git push origin main`.
