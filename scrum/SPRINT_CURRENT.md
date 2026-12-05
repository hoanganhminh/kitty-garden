# Current Sprint — Sprint 9 (Queued Next • `GOAL-09`)

> **Active Handoff Note**: Sprint 8 (`GOAL-08`: `KG-080` Daily Cozy Quests, `KG-081` JSON Save Import, `KG-082` Story Epilogue Viewer, `KG-083` Photo Mode Toast Suppression) is currently wrapping implementation & QA verification (`[~]` in `scrum/BACKLOG.md`). Once Sprint 8 passes all quality gates and commits, execute Sprint 9 immediately below.

- **Sprint Goal**: Ship **Mini-Game #4 (*Lily Pad Hop*)**, introduce charming **Cat Friendship Pair Synergy buffs**, expand `portraits_sheet.png` with the **Crowned Mochi (9th) portrait frame**, and elevate woodland liveliness with **idle cat blink animations** and **multi-species pond fish shadows**.
- **Version Target**: `v0.9.0` (Visual Taste Bar: **`>= 9.6 / 10`**)
- **Goal Reference**: `GOAL-09` in [GOALS.json](./GOALS.json)

## Target Stories & Owners

| Story | Priority | Summary | Primary Owners |
| :--- | :---: | :--- | :--- |
| `KG-090` | `P1` | **Mini-Game #4: *Lily Pad Hop*** (`lilyHopSim.ts` + `LilyHopScene.ts`) | `dev-agent` + `art-agent` |
| `KG-091` | `P1` | **Cat Friendship Pair Synergy Buffs** (`pairBonds.ts` + Battle/Garden/Cats UI) | `po-agent` + `dev-agent` |
| `KG-092` | `P2` | **Crowned Mochi 9th Portrait Frame** (`portraits_sheet.png` 9th `32×32` bust) | `art-agent` + `po-agent` |
| `KG-093` | `P2` | **Cat Blink & Ear-Twitch Micro-Animation Frames** (all 10 skins) | `art-agent` + `dev-agent` |
| `KG-094` | `P2` | **Fish Shadow Variety in Woodland Pond** (minnow, koi, catfish, rare golden king) | `dev-agent` + `art-agent` |

## Concrete Acceptance Criteria

1. **`KG-090` — Mini-Game #4: *Lily Pad Hop***
   - Pure simulation module `src/systems/lilyHopSim.ts` encapsulates drifting pad rows, pad sink timers, leaping koi boost pads, golden dragonfly combo scoring, fall detection, and `S / A / B / C` rank thresholds (covered by `>= 5` deterministic Vitest tests).
   - `LilyHopScene.ts` is accessible from `GardenScene` pond/top navigation with both keyboard (`WASD`/Arrows/`Space`) and tap/click touch controls.
   - Visuals honor reference pond palette (`ref_04_woodland_pond_water.jpg`): concentric splash ripples, organic `fillCircle` dragonfly sparkles, dark-outlined lily/lotus sprites, and un-warped `uiCam` HUD/summary card.
   - Best score & rank persist across save/load, rewarding coins (and optional mood boost) with crisp jump/splash/combo Web Audio SFX.
   - Bilingual `EN` / `VI` labels for title, instructions, HUD, and rank summary.

2. **`KG-091` — Cat Friendship Pair Synergy Buffs**
   - Pure module `src/systems/pairBonds.ts` defines `>= 5` charming named cat duo synergies with modest, cozy combat buffs (e.g., `+8% HP`, `+8% ATK`, `+6% Crit`, `+10% Coin`, `-8% Cooldown`), with unit tests verifying active pair resolution and no duplicate stacking bugs.
   - When paired cats stand/nap near each other in `GardenScene`, emit a cute floating double-heart emote cue.
   - `BattleScene` applies active duo bonuses cleanly via `combatMath` and displays a compact, non-overlapping synergy badge/tooltip.
   - `Cats` modal lists each cat's favorite buddy & localized `EN`/`VI` synergy name.

3. **`KG-092` — Crowned Mochi 9th Portrait Frame**
   - `tools/generate_sprites.py` expands `portraits_sheet.png` from 8 → 9 binary-alpha (`[0, 255]`) dark-outlined `32×32` busts; frame index `8` depicts triumphant Mochi wearing the Golden Sardine Crown with crisp silhouette at `1:1` integer scale.
   - Exported portrait frame-index constants are cross-checked between `art-agent` sprite output and `po-agent` dialogue scripts (unit test asserts every referenced portrait index is in `[0..8]`).
   - Verified on a 2×/4× contact sheet and rendered in integer `1:1` frames in Ch.5 Epilogue / post-campaign victory banter without cropping the crown tip.

4. **`KG-093` — Cat Blink Animation Frames**
   - Resting/idle cats across all 10 breeds/skins display natural randomized blinking (staggered timer so cats never blink in eerie unison) inside `GardenScene` and `Wardrobe` preview without shifting equipped hats/weapons.
   - Zero semi-transparent alpha smear or outline flicker verified in contact sheet / live screenshot.

5. **`KG-094` — Fish Shadow Variety in Woodland Pond**
   - Woodland pond spawns at least 4 distinguishable ambient shadow silhouettes (slim minnow, plump koi, whiskered catfish/loach, rare tiny golden-glint shadow) cruising smoothly underneath lily pads and water reflections.
   - Stays strictly inside pond shoreline bounds and keeps smooth 60 FPS with zero overlap artifacts during `drizzle` rain ripples.

## Carryover Guardrails from Sprints 1–7 Retro
- Keep any screen-space water distortion off HUD text/gauges via a separate un-shaded `uiCam`.
- Use layered `fillCircle` / `fillEllipse` glow halos for dragonflies, sparkles, and lamps — never hard rectangle tints.
- Keep `portraits_sheet.png` rendering at integer `1:1` (`32×32`) inside generously padded dialogue frames (`h >= 46`).
- Guard save loading with additive defaults (`bestLilyHopScore ?? 0`, etc.) so existing `v0.7`/`v0.8` saves load seamlessly.

## Definition of Done (Mandatory Quality Gate)
1. `npm run assets:generate` run cleanly + 2×/4× binary-alpha visual check on modified sheets.
2. `npm run typecheck` — **0 errors**.
3. `npm test` — **100% passing** (including new tests for `lilyHopSim`, `pairBonds`, portrait index bounds & save migration).
4. `npm run build` — **0 errors, 0 asset warnings**.
5. `npm run verify:visual` — **0 console / page / HTTP errors**, plus capture `LilyHopScene` screenshot and inspect EVERY screenshot via `read_file`.
6. Update `scrum/SPRINT_LOG.md`, `scrum/RETROSPECTIVE.md`, `scrum/BACKLOG.md`, `scrum/GOALS.json`, queue Sprint 10 (`GOAL-10`), atomic conventional commit & `git push origin main`.
