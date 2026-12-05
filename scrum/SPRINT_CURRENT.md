# Current Sprint — Sprint 24 (`GOAL-23`: Photo Studio 2.0 — 16 Stickers, 5 Frames, 4 Filters & Scrapbook Album → `v0.24.0`)

- **Status**: `IN PROGRESS`
- **Previous Sprint**: Sprint 23 (`GOAL-22`, `v0.23.0`, **`10.0 / 10`**, `96/96` Vitest, `64/64` Playwright screenshots, `0` errors)
- **Open Backlog Tasks**: `35` (`GOAL-23` → `GOAL-29`, auto-evolve threshold: `25`)
- **Pre-baked & Verified Assets (`10/10`)**: `tools/generate_stickers_pack.py` → `public/assets/sprites/photo_stickers.png` (`96×96`, `4×4` of `24×24`, 16 glossy binary-alpha pixel stickers!), plus pure `src/systems/scrapbook.ts`!

## Sprint 24 Goals (`KG-230` .. `KG-234`)
1. **`KG-230` & `KG-231` & `KG-232`**: Build reusable **`src/ui/PhotoStudio.ts`** (`PhotoStudioController`, `depth = 955`) replacing static plain photo mode in both **`GardenScene`** & **`CottageScene`**!
   - **16 draggable, right-click-flippable, undoable pixel stickers** (`photo_stickers.png`, `24×24`, crisp integer pixel snapping!).
   - **5 switchable vintage pixel frames** (*Classic Cream*, *Sakura Press*, *Walnut Brass*, *Starlight Stamp*, *Sunset Card*) w/ cycleable bilingual `EN`/`VI` captions & zone/season stamp!
   - **4 live color-grade filters** (*Natural*, *Warm Sepia*, *Twilight*, *Sakura Soft*)!
   - One-click **SAVE TO ALBUM** (captures compressed thumbnail via `renderer.snapshot()` into `store.saveScrapbookPhoto(...)`!) + **PNG EXPORT** download + **ALBUM (X/12)** corkboard modal!
2. **`KG-233`**: Persistent in-game **Scrapbook Album** (`2×3` paginated 2-page corkboard storing up to `12` snapshots, pin/favorite protection, delete, frame/caption/date badges, full-res thumbnail preview!).
3. **`KG-234`**: Camera shutter `shutterClick()` & `stickerPop()` SFX in `SoundEngine.ts`, 1 new achievement (`memory_keeper` → **`46` total!**), suppress achievement toasts & HUD during capture, Vitest scrapbook quota/pin/migration tests & Playwright Photo Studio 2.0 verification (`57_photo_studio_v2.png`) @ 0 errors!
