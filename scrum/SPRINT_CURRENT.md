# Current Sprint — Sprint 22 (`GOAL-21`: Mini-Game #5 — Paper Boat Regatta & Zen Bonsai Trim → `v0.22.0`)

- **Status**: `IN PROGRESS`
- **Previous Sprint**: Sprint 21 (`GOAL-20`, `v0.21.0`, **`9.95 / 10`**, `91/91` Vitest, `59/59` Playwright screenshots, `0` errors)
- **Open Backlog Tasks**: `35` (`GOAL-21` → `GOAL-27`, auto-evolve threshold: `25`)
- **Pre-baked & Verified Assets (`10/10`)**: `tools/generate_regatta_bonsai_pack.py` → `regatta_sheet.png` (`192×64`, `6×2` of `32×32`) & `bonsai_sheet.png` (`192×48`, `4×1` of `48×48`), plus `src/systems/regattaSim.ts` & `src/systems/bonsaiSim.ts`!

## Sprint 22 Goals (`KG-210` .. `KG-214`)
1. **`KG-210` & `KG-211`**: Playable **`RegattaScene.ts`** — race 4 unlockable folded origami boats (*Newsprint Fold*, *Sakura Washi*, *Sardine Wrap*, *Golden Foil*) down the Blossom Orchard koi brook dodging spinning lotus swirls & river stones, riding turquoise chevron tailwinds, grabbing golden star-petals vs friendly racers *Quackers* (duckling) & *Ribbit* (frog on lily raft), `S/A/B/C` ranks + best time & score persistence!
2. **`KG-212`**: Playable **`BonsaiScene.ts`** — serene shoji-veranda pruning corner where players snip overgrown twigs, mist healthy inner buds & balance canopy harmony (`0..100`) across 4 seasonal species (*Sakura Cloud*, *Autumn Maple*, *Jade Zen Pine*, *Golden Hoa Mai*), saving up to 3 trimmed bonsai pots!
3. **`KG-213`**: **Live Sanctuary Trophies!** Float the player's active unlocked origami boat gently drifting with wake ripples on the `GardenScene` Koi Pond, AND display up to 3 saved trimmed bonsai pots inside `CottageScene` along the window/back wall shelf!
4. **`KG-214`**: Soothing `snip()`, `waterMist()` & `boatBoost()` SFX in `SoundEngine.ts`, Vite `game-minigames` manual chunk split (keeping `index` well under `400 kB`!), bespoke `PortraitDeck.ts` touch decks for BOTH `RegattaScene` & `BonsaiScene`, **2 new achievements** (`origami_skipper`, `zen_pruner` → **`43` total!**), `MenuDrawer` / Orchard access, Vitest tests & Playwright captures (`0` errors).
