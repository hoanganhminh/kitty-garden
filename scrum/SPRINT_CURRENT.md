# Current Sprint — Sprint 21 (`GOAL-20`: Crystal Cavern Expedition & Relic Mining → `v0.21.0`)

- **Status**: `IN PROGRESS`
- **Previous Sprint**: Sprint 20 (`GOAL-19`, `v0.20.0`, **`9.9 / 10`**, `88/88` Vitest, `56/56` Playwright screenshots, `0` errors)
- **Open Backlog Tasks**: `40` (`GOAL-20` → `GOAL-27`, auto-evolve threshold: `25`)

## Sprint 21 Goals (`KG-200` .. `KG-204`)
1. **`KG-200`**: Side-view `CavernScene.ts` entered via Pine Cove glowing cave arch (and `MenuDrawer` / Sanctuary Map shortcut!) with seamless `mod 480` glowing amethyst/jade crystal parallax (`bg_cavern_{far,mid,ground}.png`), drifting lantern-moths & pooled sparkle motes.
2. **`KG-201`**: Pure `src/systems/cavernSim.ts` depth-room mining expedition loop with crisp timing-ring pickaxe swings, 4 ore tiers (*Quartz*, *Jade*, *Amethyst*, *Star-Gold*), lucky geodes, sleepy mole cameos, gem sell / stamina recovery & gentle warp-home keeping all loot.
3. **`KG-202`**: Soft concentric circular headlamp cone lighting following Mochi, 4 upgradeable cozy pickaxes (*Copper*, *Moss-Jade*, *Amethyst*, *Starlight*) & harmonic crystal chime SFX in `SoundEngine.ts`.
4. **`KG-203`**: 12 collectible underground **Museum Relics** (`src/data/relics.ts`, frames `12..23` in `cavern_sheet.png`) with witty `EN`/`VI` lore, Sanctuary Relic Shelf drawer & mild stackable passive perks (garden coins, fishing luck, battle ATK/energy, mining yield).
5. **`KG-204`**: Glowing healing **Crystal Springs** (`+15` stamina) + shy crystal cave-frog cameo, **3 new achievements** (`crystal_delver`, `geode_cracker`, `relic_curator` → `41` total), additive save migration, bespoke `PortraitDeck.ts` Cavern touch deck, Vitest tests & Playwright cavern desktop + portrait captures (`0` console errors).

## Parallel Subagent Assignments
- **`art-agent` (`Cavern Pixel Artist`)**: `tools/generate_cavern_pack.py` → `bg_cavern_{far,mid,ground}.png` + `cavern_sheet.png` (`256×96`, `8×3` of `32×32`, strict binary alpha `{0, 255}`) + `artifacts/cavern_pack_preview.png`.
- **Coordinator (`po` + core wiring)**: `src/data/relics.ts`, `src/systems/cavernSim.ts`, `gameState.ts`, `saveSystem.ts`, `store.ts`, `achievements.ts`, `SoundEngine.ts`, `i18n.ts`, `BootScene.ts`, `GardenScene.ts` (Pine Cove cave arch!), `MenuDrawer.ts`, `PortraitDeck.ts`, `main.ts`, `TitleScene.ts`, `package.json`, `tests/core.test.ts`, `tools/verify_visual.py`.
- **`dev-agent` (`Cavern Scene Engineer`)**: `src/scenes/CavernScene.ts`.
