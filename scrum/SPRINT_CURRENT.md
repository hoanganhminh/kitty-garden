# Current Sprint — Sprint 23 (`GOAL-22`: Kitten Nursery, Playful Traits & Evening Sanctuary Festivals → `v0.23.0`)

- **Status**: `IN PROGRESS`
- **Previous Sprint**: Sprint 22 (`GOAL-21`, `v0.22.0`, **`10.0 / 10`**, `94/94` Vitest, `62/62` Playwright screenshots, `0` errors)
- **Open Backlog Tasks**: `30` (`GOAL-22` → `GOAL-27`, auto-evolve threshold: `25`)
- **Pre-baked & Verified Assets (`10/10`)**: `tools/generate_kittens_pack.py` → `kittens_sheet.png` (`64×96`, `4×6` of `16×16`: 6 coats × 4 anim frames) & `festival_props.png` (`128×32`, `4×1` of `32×32`: milk bowl, sky lantern, sakura picnic mat, dango stand), plus `src/systems/kittenTraits.ts` & `src/systems/festivals.ts`!

## Sprint 23 Goals (`KG-220` .. `KG-224`)
1. **`KG-220` & `KG-221`**: Wire `nursery` & `festivals` into `gameState.ts`, `saveSystem.ts`, `store.ts`, `BootScene.ts` + build crisp 9-slice **`NurseryFestivalModal.ts`** (`2` tabs: *KITTEN NURSERY* adopt across 6 coats w/ pair-bond genetics button, fill milk bowl `+10♥` all kittens, inspect traits & stacked perks; *FESTIVALS* host/preview *Lantern Night*, *Sakura Picnic*, *Harvest Moon* & claim keepsakes!).
2. **`KG-222`**: **Live Autonomous Kittens in `GardenScene` & `CottageScene`!** Adopted miniature `16×16` pixel kittens hop, trail their favorite adult mentor cat, crouch-pounce butterflies, curl into sleepy loaves (`nap`), and burst tiny double-hearts (`+6♥ +3g`, `sound.kittenMew()`) when petted! Plus interactive ceramic Milk Bowl prop in the Meadow!
3. **`KG-223`**: **Magical Rotating Evening Sanctuary Festivals in `GardenScene`!**
   - *Lantern Night*: rising glowing amber Kongming **sky lanterns** (`festival_props` frame `1`) drifting across the meadow sky + pond glow reflections + warm hanging string lights!
   - *Sakura Picnic*: pink-and-cream checkered **picnic blanket** (`festival_props` frame `2`) set out in the meadow + rich swirling cherry blossom drifts!
   - *Harvest Moon*: luminous golden **full moon reflection** shimmering inside the Koi Pond + traditional **Tsukimi Dango stand** (`festival_props` frame `3`) + firefly sparkles!
4. **`KG-224`**: Soft `kittenMew()` & `festivalChime()` SFX in `SoundEngine.ts`, 2 new achievements (`kitten_keeper`, `festival_host` → **`45` total!**), `MenuDrawer.ts` 1-tap `NURSERY` & `FESTIVALS` access, Vitest tests & Playwright captures (`55_nursery_modal.png`, `56_garden_lantern_festival.png`) @ 0 errors!
