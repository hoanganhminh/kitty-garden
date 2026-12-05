# Sprint Retrospectives

## Sprint 0 Retrospective
- **What went well**:
  - Combining `image-generator` for key 16-bit illustrations (`title_hero`, `story_crow_crown`) with deterministic Python Pillow+NumPy pixel generation gives us BOTH studio-grade cover art AND razor-sharp, grid-locked animated sprites.
  - `phaser@3.90.0` (LTS) avoids Phaser 4 breaking-change churn while keeping full WebGL shader & pixel-art pipeline maturity.
  - `gamedev-skills/awesome-gamedev-agent-skills` provided clean, modular Apache-2.0 `SKILL.md` references already tailored for Phaser, shaders, game feel, audio, dialogue, save systems, RPG, and tower defense.
- **Improvements for Sprint 1+**:
  - When downscaling AI key art to `480×270`, check nearest vs box/lanczos + dark outline crispness so thin lines never fragment.
  - Keep every simulation rule pure in `src/systems/` so `vitest` executes in <1 second without browser overhead.
  - Visually inspect EVERY scene screenshot with `read_file` after `verify:visual` — never trust exit code alone for art quality.

## Sprints 1–7 Arc Summary (v0.1.0 → v0.7.0)
- **Quality Trajectory**: Visual polish rose from **8.3 / 10** (Sprint 1) → **9.1** (Sprint 2) → **9.2** (Sprints 3–4) → **9.5** (Sprints 5–6) → **9.6 / 10** (Sprint 7).
- **Test & Verification Growth**: Vitest unit tests grew from **9 → 35** (`100%` passing, `<1s`); Playwright visual smoke verification expanded from **6 → 16** live scenes with **0 console / page / HTTP errors**.
- **Scope Shipped**: 3 core loops (*Woodland Garden*, *5-Biome Cross-Section Fishing*, *5-Chapter / 15-Stage Lane Combat + Endless*), 3 playable mini-games (*Fishing*, *Firefly Catcher*, *Fish Grill*), 24 fish species + golden shinies + trophy crowns, 5 animated bosses, 18 hats, 10 weapons, 10 cat skins, 8 trails, 8 draggable interactive decor props, 25 achievements, Polaroid Photo Mode, CI/CD GitHub Pages workflow, itch.io packager (`3.32 MB`), and 60-frame `ffmpeg` animated README showcase.

## Sprint-by-Sprint Wins & Key Lessons (Sprints 1–7)
- **Sprint 1 (Vertical Slice — 8.3/10)**:
  - *Win*: Full 6-scene playable loop shipped immediately with deterministic Pillow+NumPy pixel sheets and pure simulation tests (`9/9`).
  - *Lesson*: Switching Bayer dithering from `2×2` blocks to native `1×1` texels and interpolating continuous dirt paths dramatically improved perceived resolution at `480×270`. Inline SVG favicon eliminated spurious 404 noise.
- **Sprint 2 (GLSL Shaders, Weather, Portraits & EN/VI — 9.1/10)**:
  - *Win*: `CozyAtmospherePostFX` and `FishingWaterPostFX` brought living warmth & underwater caustic shimmer with clean Canvas fallback; full `EN`/`VI` bilingual support landed cleanly.
  - *Lesson*: **Always render HUD/modals on a separate un-shaded `uiCam` when applying screen-space GLSL distortion shaders** (`FishingWaterPostFX` rippled the Tension Reel gauge until `uiCam` separated world from UI). Enlarging Boss Banter popups to `h=46` with **integer `1:1` (`32×32`) portraits** prevented sub-pixel shimmer and clipped ears. Keep achievement toasts at depth `1500` behind open modals (`2000`).
- **Sprint 3 (Decor, Grass Secrets & Firefly Mini-Game — 9.2/10)**:
  - *Win*: 8 interactive draggable decorations with autonomous cat AI, twinkling tall-grass secrets, `emotes_sheet.png`, and *Dusk Firefly & Leaf Catcher*.
  - *Lesson*: **Use layered `fillCircle` / `fillEllipse` organic glow halos instead of hard rectangles** for fireflies, lanterns, and campfires — swapping halos alone bumped visual score from `9.0 → 9.2/10`. Ground every `32×32` top-down prop consistently (e.g., `y=29`) and add explicit save migrations when renaming item IDs (`'paper_lantern' -> 'lantern'`).
- **Sprint 4 (5 Fishing Biomes, 24 Fish & Tackle Shop — 9.2/10)**:
  - *Win*: Bespoke palettes/silhouettes for all 5 fishing maps (`Moonlit Lagoon` scored `9.4/10`, later `9.6/10`), 24 unique fish (`fish_sheet_2.png`), shiny variants, size crowns, Tackle Shop, and Sunken Treasure chests (`0 P0/P1 defects`).
  - *Lesson*: **Always run binary-alpha (`[0, 255]`) contact-sheet QA at 2×/4× zoom** on newly generated sprite sheets so outline breaks, stray alpha fringes, or silhouette clutter are caught before wiring scenes. Paginating dense RPG overlays (`1/2`, `2/2`) keeps `480×270` layouts cozy and uncrowded.
- **Sprint 5 (5-Chapter Campaign, 5 Bosses & Endless Mode — 9.5/10)**:
  - *Win*: All 15 stages, 4 new animated bosses (`bosses_sheet.png`), *Giant Sardine Splash* Cat Cannon, dynamic Boss BGM percussion, Endless survival mode, and custom AI key art ending (`story_ending_feast.png`, `9.6/10`).
  - *Lesson*: Reusing shared parallax tint tables + bespoke sky gradients scales biome identity efficiently without bloating bundle size. Subtle spacing polish (like horizon reflection & `TACKLE` button breathing room) compounds older scenes to `9.5+/10`.
- **Sprint 6 (Fish Grill Mini-Game & Cosmetics Expansion — 9.5/10)**:
  - *Win*: *Grandpa Biscuit's Fish Grill* closed the Garden ↔ Fishing ↔ Battle economy via tangible Battle Bento buffs; doubled wardrobe depth (18 hats, 10 weapons, 8 trails, 10 skins).
  - *Lesson*: **Explicitly cross-check multi-sheet frame index maps between `art-agent` and `po-agent`/`dev-agent`**, and guard multi-sheet cosmetic rigs with `id !== 'none'` checks to prevent phantom index-0 hats/weapons rendering when unequipped. Also verify small HUD icon anchor coordinates (`CANNON [C]` fish icon at `x=399`).
- **Sprint 7 (Photo Mode, Touch Controls, Packaging & Showcase — 9.6/10)**:
  - *Win*: Polaroid Photo Mode PNG export, touch battle pads, first-time `♥ PET ME!` signifier, JSON Save Export, GitHub Pages CI, `3.32 MB` itch.io zip, and crisp `917 KB` 60-frame gameplay GIF in `README.md`.
  - *Lesson*: Bind custom pixel cursors via runtime canvas data URLs instead of CSS static URLs to eliminate Vite relative-base build warnings (`0` warnings achieved). Polaroid capture revealed that transient toasts/helpers must be explicitly suppressed during snapshots (tracked in Sprint 8 `KG-083`).

- **Sprint 8 (Daily Quests, Save Import, Story Viewer & Clean Photo Mode — `v0.8.0`, `9.5/10`)**:
  - *Win*: Deterministic date-seeded `dailyQuests.ts`, safe JSON Save Import w/ migration guards, quick Prologue/Ending replay buttons, spotless Polaroid Photo Mode suppressing toasts & floating pond hints (`10_photo_mode.png`: `9.6/10`), **38/38** Vitest tests, **17/17** scenes @ 0 errors.
  - *Lesson*: Suppressing transient UI overlays explicitly during snapshot capture eliminates accidental toast clutter in souvenir exports. Pure delta-based quest tracking keeps daily resets deterministic and trivial to unit-test.
- **Sprint 9 (Camera Zoom, Deep World Objects, Critters & Crowned Mochi — `v0.9.0`, `8369ec6`, `9.7/10`)**:
  - *Win*: Nearest-neighbor `1×/1.5×/2×` camera zoom (`cameraZoom.ts`), 11+ interactive woodland objects & living pond/meadow critters, `portrait_mochi_crown.png` (`08_ending.png`: **`9.9/10`**, `10_photo_mode.png`: **`9.8/10`**), mega-roadmap expanded through `GOAL-18` (49 open `[ ]` tasks), **41/41** Vitest tests, **18/18** scenes @ 0 errors.
  - *Lessons*:
    - **`uiCam` layer isolation for zoom & modals**: A dedicated `POST_UPDATE` `syncCameraLayers()` split (world `depth < 850` on `cameras.main`, UI/modals/toasts/Polaroid `depth >= 850` on un-zoomed `uiCam`) paired with `cameras.main.getWorldPoint()` pointer projection keeps HUD elements locked razor-sharp `1:1` with zero doubling, distortion, or edge clipping across zoom levels.
    - **Binary-alpha MD5 preservation checks**: Verifying strict `[0, 255]` alpha across all `36/36` sheets *plus* checking byte-identical MD5 hashes on untouched sheets (`33/33` preserved) prevents accidental sprite regressions whenever `tools/generate_sprites.py` grows.
    - **Anti-stop `/goal` v2 discipline**: Never emit a premature completion tag (`<!-- GOAL_COMPLETE -->`) before reaching the full milestone target — codified in `docs/OVERNIGHT_GOAL_PROMPT.md` so autonomous multi-sprint loops stay relentless.
    - **Why true bitmap pixel fonts matter at `480×270`**: System canvas `Phaser.GameObjects.Text` introduces sub-pixel anti-aliasing, gray halo fringes, and spindly 1px strokes at tiny virtual resolutions (exposed even more sharply at `2×` zoom). Custom deterministic binary-alpha BMFont atlases lock every glyph pixel—including stacked Vietnamese diacritics—cleanly onto the integer pixel grid (Sprint 10 `KG-100..101`).

## Golden Technical Playbook (Carry Forward into Sprints 10–18)
1. **Un-shaded `uiCam` separation**: Any scene with GLSL refraction, snowfall distortion, or fog post-FX keeps HUD, gauges, and modals on an un-shaded pixel-locked camera.
2. **Binary-alpha contact-sheet gate**: Every `tools/generate_sprites.py` change enforces strict `[0, 255]` alpha, dark outlines (`#1c1420` / `#1e1722`), shared baseline grounding, and 2×/4× visual inspection.
3. **Organic circular glow halos**: Lamps, fireflies, hibachi embers, moon-lanterns, and spooky wisps use concentric low-alpha `fillCircle` / `fillEllipse` steps — never flat boxes.
4. **Integer `1:1` portraits & crisp bounds**: Render `32×32` dialogue busts at integer scale with generous padded frames (`h >= 46`) and readable contrast.
5. **Single-source frame-index maps**: Export named constants (e.g., `PORTRAIT_INDEX`, `DECOR_FRAME`, `HAT_SHEET_MAP`) agreed between `art-agent` and `po-agent` before implementing dialogue or new cosmetic packs (`KG-092`, `KG-100`, `KG-114`).
6. **Pure systems + safe save migration**: Every new mini-game or mechanic (`dailyQuests`, `cameraZoom`, `lilyHopSim`, `pairBonds`, `bossRushSim`) begins as pure TypeScript under `src/systems/` with deterministic Vitest coverage and additive save-schema migration.
7. **Deterministic asset regression guard**: Check byte-identical MD5 hashes on untouched sprite sheets after `npm run assets:generate` to confirm zero unintended pixel drift.
8. **Grid-locked bitmap typography**: Prefer deterministic binary-alpha `BitmapText` atlases over system canvas `Text` at `480×270` to eliminate sub-pixel aliasing and guarantee crisp `EN`/`VI` readability at both `1×` and `2×` zoom.

## Sprints 10–18 Arc Summary (`v0.10.0` → `v0.18.0` — **9 Consecutive Autonomous Sprints, `9.8 / 10`!**)
- **Growth**: Vitest unit tests **`41 → 82`** (`100%` pass, `<1s`, automated EN/VI 254-glyph coverage); Playwright visual smoke matrix **`18 → 46`** live screenshots (`0` console/page/HTTP errors); PNG asset library **`36 → 105+`** strict binary-alpha `{0, 255}` sheets + 11 bespoke 16-bit AI key art cards; campaign **`15 → 30` stages / `10` unique bosses + Boss Rush**; fishing **`5 → 8` waters / `24 → 40` species**; wardrobe **`18 → 32` hats (incl. Vietnamese Tết Pack!) / `10 → 16` weapons**; sanctuary **`480×270` → `960×540` 4-zone scrollable world + `24` decor**; audio **`4 → 8` BGM Jukebox + `5` Foley channels**; itch.io zip optimized **`6.72 MB → 3.26 MB`** (`9.12 MB` raw `*_hd.png` excluded); main JS chunk split **`507 kB → 412 kB`**.
- **Top Engineering Wins**:
  - Locking proportional BMFont `makePixelText()` to exact positive integer multiples (`13/26/39`, `16/32/48`) and banning negative `letterSpacing` on outlined fonts completely ended nearest-neighbor column drops across both `EN` and all 134 canonical Vietnamese accented letters.
  - Using `Phaser.Scale.NO_CENTER` + CSS flexbox with `env(safe-area-inset-*)` achieved exact 50/50 centering on non-16:9 mobile portrait (`390×844`) & landscape (`844×390`) viewports.
  - Self-contained deterministic Python asset scripts (`generate_sprites`, `generate_font`, `generate_parallax`, `generate_garden_pack`, `generate_ch6_7`, `generate_ch8_10`, `generate_mega_pack`) enabled parallel zero-regression asset multiplication (`+240px` wrap seam checks & pixel-for-pixel cat-body composite audits!).
  - Next queue **`GOAL-19`..`GOAL-24`** (`30+` open `[ ]` stories) is ready for the next infinite evolution wave (*Cottage Interior, Crystal Mining, Paper Boat Regatta, Kitten Genetics, Sticker Studio, Weekly Gauntlet*).

## Sprint 19 Retrospective (`v0.19.0` • Mobile Portrait, Maps & Decluttered UX — `9.9 / 10`)
1. **Sync `game.scale.displayScale` with custom CSS portrait framing**: Switching Phaser to `Phaser.Scale.NONE` inside an `overflow: hidden` `#stage-frame` lets `'fill'` crop & track horizontally at `1.8×` crisp nearest-neighbor scale on `390×844` phones while keeping `getBoundingClientRect()` + `displayScale` touch coordinates 100% accurate — AND always hiding redundant in-canvas HUD bars during portrait mode eliminates ugly edge clipping on `BattleScene` & `FishingScene`.
2. **In-place DOM patching beats innerHTML rebuilds for touch controls**: Rebuilding `#portrait-deck` only when `scene:overlayState:lang` changes and patching dynamic counters/cooldowns in-place guarantees active thumbstick drags and `HOLD: CAST / REEL` presses never drop a pointer frame.
3. **Decluttering transforms game perception**: Moving infrequent secondary buttons (Grill, Hop, Firefly, Weather, Mood, Season, Decor, Fishdex, Settings) into a spacious 9-slice `KITTY MENU` drawer opened `+162px` of top canopy and `+152px` of bottom meadow wings, letting the live `64×36` minimap and pixel art breathe like a flagship indie release.

## Sprint 20 Retrospective (`v0.20.0` • Cozy Cat Cottage Interior Decorator — `9.9 / 10`)
1. **Cross-agent exact pixel anchor handoff eliminates misalignment passes**: Having `art-agent` inspect `cottage_furniture.png` and report exact open pixel cavities (`fireplace` firebox `dx=-8..+7, dy=-18..-10`, `aquarium` water `dx=-10..+9, dy=-30..-23`, `tea_stove` spout `dx=-9, dy=-33`) directly to `dev-agent` via `send_message` let live animated flames, swimming koi, candle flickers, and kettle steam land flush inside the sprites on the very first build (`0` P0/P1 defects, `56/56` screenshots green!).
2. **Parallel pipeline pipelining across consecutive sprints**: Launching `art-agent` (`Cavern Pixel Artist`) for Sprint 21 while Sprint 20 wrapped verification cuts inter-sprint wait time sharply; explicit-path `git add` keeps every sprint commit 100% atomic.
3. **Proactive Backlog Evolution (`40` open `[ ]` tasks)**: Evolving `GOAL-25` (*Onsen Resort*), `GOAL-26` (*Whisker Bakery Rhythm*), and `GOAL-27` (*Starlight Observatory & Almanac*) right as open count touched `25` keeps infinite continuous evolution rich and fresh.

## Sprint 21 Retrospective (`v0.21.0` • Crystal Cavern Expedition & Relic Mining — `9.95 / 10`)
1. **Offsetting far/mid architectural rhythms multiplies depth**: Placing far gothic piers at `x=120, 360` offset from mid oak mine-shaft posts (`x=0, 240`) with `73.9%` open mid play area guarantees glowing amber lantern alcoves & distant crystal spires shine unobstructed behind foreground gameplay sprites.
2. **Watch `13px` BMFont 2-line wrapped height inside dense 3-row cards**: In `RELIC MUSEUM` cards (`cardH=38`), a 1-line title + 1-line perk + 2-line lore sat 1px on the bottom border. Bumping `cardH` from `38 → 40` and trimming `gapY` `3 → 2` gave every card a crisp 4px velvet cushion — caught immediately via real screenshot inspection!
3. **Chunk-split next (`index` at `475.73 kB`)**: Adding `RegattaScene` & `BonsaiScene` in Sprint 22 would cross `500 kB`, so split side-scenes/mini-games into a `game-scenes` manual chunk inside `vite.config.ts`.

## Sprint 22 Retrospective (`v0.22.0` • Paper Boat Regatta & Zen Bonsai Trim — `10.0 / 10`)
1. **Cross-loop live trophies make mini-games feel deeply rooted in the world**: Seeing your own purchased Origami Boat drift across the Garden Koi Pond (and tapping it to launch a race!) and seeing your trimmed Bonsai pots line the Cat Cottage window ledge ties all scenes into one unforgettable cozy sanctuary.
2. **Pre-baking next-sprint art while running Playwright cuts turnaround dramatically**: Running `art-agent` in parallel with `verify:visual` (and committing with explicit file paths) delivered both Sprint 22 AND pre-verified Sprint 23 (`kittens_sheet.png` + `festival_props.png`) & Sprint 24 (`photo_stickers.png`) with zero idle minutes and zero cross-sprint contamination.
3. **Always inspect organic attachment points at 2× zoom**: Pulling overgrown bonsai twig roots from `0.84` down to `0.42` of canopy offset instantly turned "floating sticks" into genuinely sprouting untidy shoots that feel deeply satisfying to snip.

## Sprint 23 Retrospective (`v0.23.0` • Kitten Nursery & Evening Sanctuary Festivals — `10.0 / 10`)
1. **Clean unidirectional chunk graph kills bundler warnings permanently**: Grouping `src/data/`, `src/systems/`, `src/audio/`, and `src/platform/` into `game-data` while placing `src/ui/` + `src/fx/` into `game-ui` removed Rollup's circular dependency (`store -> sound`) completely with `index` staying ultra-lean at `219 kB` (`67 kB` gzip).
2. **Audit `edit_file` replacement counts immediately**: Catching `Applied 11 edits (13 replacements)` before running builds caught two duplicate lines (`SHUTDOWN` cleanup & `mapModal` `onClose`) in 5 seconds instead of chasing runtime leaks later.
3. **Symmetric 4×2 + 4×2 + 6 Menu Hub scales gracefully**: Expanding from 6 → 8 Play tiles and 6 → 8 Sanctuary tiles while maintaining `400px` outer width gave every single scene, mini-game, nursery & festival 1-tap access with zero visual clutter.

## Sprint 24 Retrospective (`v0.24.0` • Photo Studio 2.0 & Scrapbook Album — `10.0 / 10`)
1. **Extract reusable controllers instead of duplicating overlays across scenes**: Replacing legacy inline Polaroid code in both `GardenScene` (`-148` lines) and `CottageScene` (`-97` lines) with a single camera-agnostic `PhotoStudioController` gave both scenes full 16-sticker, 5-frame, 4-filter & 12-photo Scrapbook Album parity with zero regressions.
2. **Screen-space pointer coords make `uiCam` drag accurate under zoom**: Reading `pointer.x`/`pointer.y` directly when dragging stickers guarantees `1:1` cursor lock even while `GardenScene`'s world camera is zoomed `1.5×` or `2×`.

## Sprints 19–25 Arc Summary (`v0.19.0` → `v2.0.0` — **7 Consecutive `9.9–10.0/10` Sprints!**)
- **Milestones Shipped**: Mobile Portrait Handheld Mode + Unified Menu Hub + 3-Tab Interactive World Map (`v0.19.0`) → Enterable Cat Cottage Interior (`v0.20.0`) → Crystal Cavern Mining & 12 Relics (`v0.21.0`) → Paper Boat Regatta & Zen Bonsai Trim (`v0.22.0`) → Kitten Nursery, Coat Genetics & 3 Evening Festivals (`v0.23.0`) → Photo Studio 2.0 & 12-Photo Scrapbook (`v0.24.0`) → Weekly Challenge Arena, Mastery Prestige, Gamepad API, Accessibility & `v2.0.0` Store-Launch Kit (`v2.0.0`)!
- **Metrics Growth (`v0.18.0` → `v2.0.0`)**: Playable scenes **`9 → 13`** • Vitest unit tests **`82 → 100`** (`100%` pass, `134ms`) • Verified Playwright captures **`46 → 67`** (`0` console/page errors!) • Achievements **`36 → 48`** • Main `index` JS chunk **cut in half `412 kB → 219 kB`** (`0` circular chunk warnings!) • Open backlog evolved continuously to **`35` open `[ ]` tasks (`GOAL-25`..`GOAL-31`)** ready for the `v2.x` wave (*Onsen Resort, Whisker Bakery Rhythm, Starlight Observatory, Botanical Glasshouse, Airship Bazaar, Seaside Lighthouse, Scenic Cat Railway*).
