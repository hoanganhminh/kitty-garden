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

## Sprint 2 — GLSL Shaders, Dynamic Weather, Portraits & EN/VI Polish (2026-12-05)
- **Shipped**:
  - `src/fx/PixelShaders.ts`: GLSL ES 1.00 WebGL 1/2 `CozyAtmospherePostFX` (mood color grading, soft vignette, rain mist) & `FishingWaterPostFX` (underwater pixel-quantized scanline shimmer & stepped teal caustic bands) with graceful Canvas fallback. Separated un-shaded UI camera in `FishingScene` so reel gauge & text stay razor-straight.
  - `src/systems/weather.ts` & `src/fx/WeatherLayer.ts`: 4 dynamic weather states (`clear`, `breeze`, `petals`, `drizzle`) driving real pond/ocean raindrop ripples, wind-boosted tall grass sway (`grassPhysics.ts`), soft pink-noise rain ambience (`SoundEngine.ts`), and top-right live weather toggle.
  - `public/assets/sprites/portraits_sheet.png` (8 expressive `32×32` character portraits) & `cursor_paw.png` (`16×16` pink toe-bean pixel pointer).
  - Expanded `StoryScene` (6-beat Prologue + Ch.1 Victory epilogue, typewriter reveal, portrait pop-in) + `BattleScene` Baron Crow pre-boss portrait banter popup + crisp hint ribbon.
  - Leaping pond koi ambient arc FX (`koiSplash` SFX + bubble bursts + concentric ripples).
  - +50 bilingual `EN`/`VI` keys in `src/data/i18n.ts` + `flavorVi` on all 12 fish & 22 cosmetics.
  - Toast layering fixed (depth `1500` behind open modals at `2000`); wood button hover scale & `uiHover()` SFX.
- **Quality Gate**: `typecheck` PASS | `vitest` 16/16 PASS | `build` PASS (3.11s) | `verify:visual` PASS (7/7 scenes, 0 errors).
- **Visual Score**: **9.1 / 10** (up from 8.3/10).

## Sprint 2 — GLSL Shaders, Dynamic Weather, Portraits & VI/EN i18n (2026-12-05)
- **Shipped**:
  - `src/fx/PixelShaders.ts`: `CozyAtmospherePostFX` (warm sunset/night grade + subtle vignette + rain mist) & `FishingWaterPostFX` (pixel-quantized underwater scanline wave shimmer + stepped teal caustic ribbons), verified on WebGL 1 & WebGL 2 with clean Canvas fallback.
  - Separate un-shaded `uiCam` in `FishingScene` so water refraction ripples pilings/kelp/fish while the wooden Tension Reel bar & HUD remain 100% razor-sharp straight pixels.
  - `src/systems/weather.ts` + `src/fx/WeatherLayer.ts`: 4 dynamic weather states (`clear`, `breeze`, `petals`, `drizzle`) boosting tall grass wind sway, generating real concentric raindrop ripples on the woodland pond & fishing surface, plus looping filtered rain noise in `SoundEngine.ts`.
  - `portraits_sheet.png` (8 expressive `32×32` dark-outlined bust portraits) & `cursor_paw.png` (`16×16` pink toe-bean pixel cursor).
  - Typewriter dialogue & portrait framing in `StoryScene` (6-beat Prologue + Chapter 1 Victory Epilogue) and pre-boss `BOSS_BANTER_CH1` popup in `BattleScene`.
  - Leaping koi / golden sardine ambient pond arcs w/ splash bubbles & sound (`GardenScene`).
  - +50 bilingual `EN`/`VI` keys + witty `flavorVi` across all fish & cosmetics.
  - Fixed P1 visual audit catches (enlarged Boss Banter popup to `h=46` w/ `1:1` integer portrait, separated `FishingScene` UI camera, live-synced top-right Weather/Mood labels, toast layered cleanly under modals).
- **Quality Gate**: `typecheck` PASS | `vitest` 16/16 PASS | `build` PASS (3.35s) | `verify:visual` PASS (7/7 scenes, 0 errors).
- **Visual Score**: **9.1 / 10** (up from 8.3/10 in Sprint 1!).

## Sprint 3 — Interactive Garden Decor, Grass Secrets & Firefly Mini-Game (2026-12-05)
- **Shipped**:
  - `decor_sheet.png` (8 `32×32` dark-outlined binary-alpha props grounded at `y=29`) & `emotes_sheet.png` (6 `16×16` speech-bubble icons).
  - Drag-and-drop placeable Garden Decorations w/ warm flickering glows, rising campfire embers, drifting sakura petals, bounce clicks, Decor Shop tab in `Modals.ts`, and autonomous Cat-Decor interaction AI.
  - `src/systems/grassSecrets.ts`: twinkling hidden Coins, Shiny Beetles, and Catnip sprouts inside tall grass patches.
  - `src/systems/fireflySim.ts` + `src/scenes/FireflyScene.ts` (**Mini-Game #2: Dusk Firefly & Leaf Catcher** — 30s twilight arcade, cyan Moon-Moths, golden Maple Leaves, spiky Burrs, combos, rank S/A/B/C summary, best score persistence).
  - Polished circular glow halos (`fillCircle`/`fillEllipse`) & rounded stepping stones in `FireflyScene`, distinct dock icons, and nudged `sakura_tree` / `CASTLE ROAD ▶` sign spacing.
- **Quality Gate**: `typecheck` PASS | `vitest` 23/23 PASS | `build` PASS | `verify:visual` PASS (9/9 scenes, 0 errors).
- **Visual Score**: **9.2 / 10** (up from 9.0/10 pre-halo fix).

## Sprint 4 — 5 Fishing Biomes, 24 Fish Species, Rods/Bait & Sunken Treasure (2026-12-05)
- **Shipped**:
  - `fish_sheet_2.png` (+12 binary-alpha dark-outlined species = **24 total collectible fish**) & `treasure_chest.png` (closed/open overflowing gold chest).
  - 5 Fishing Biomes (`Sunset Cove`, `Willow Pond`, `Sakura Brook`, `Moonlit Lagoon`, `Castle Moat`) with bespoke Bayer skies & horizon silhouettes (Gothic castle ramparts on Moat, starry reflections on Lagoon).
  - `fishingSim.ts` upgrades: `SizeCrown` (`S`/`M`/`L`/`KING`), Golden **Shiny** variants (`2.2×` coins / `1.6×` XP), **Sunken Treasure Chests** (`rollTreasureHook` + `openSunkenTreasure`), rod bar & reel-speed bonuses.
  - Un-warped in-scene **Tackle Shop** (5 Rods w/ colored rod shafts + 4 Baits w/ live counts), 2-page **Fishdex (`1/2`, `2/2`)** & 2-page **Achievements** (`20` total badges).
- **Quality Gate**: `typecheck` PASS | `vitest` 27/27 PASS | `build` PASS | `verify:visual` PASS (11/11 scenes, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **9.2 / 10** (`05b_fishing_lagoon.png`: **9.4 / 10**!).

## Sprint 5 — 5-Chapter Campaign (15 Stages), 5 Bosses, Cat Cannon & Endless Mode (2026-12-05)
- **Shipped**:
  - `bosses_sheet.png` (4 new binary-alpha animated Chapter Bosses: *King Mudslime*, *Admiral Pinch*, *Ronin Raccoon*, *Emperor Seagull*) & `sardine_cannon.png` (**Giant Sardine Splash** flying wave missile).
  - Custom 16-bit key art `story_ending_feast.png` & `_hd.png` (*The Grand Sardine Feast* ending epilogue with Baron Crow holding a napkin!).
  - Complete **5 Chapters / 15 Campaign Stages** (`ch1_1`..`ch5_3`) with biome-tinted parallax skies/layers, King Mudslime split-on-death mechanic, dynamic Boss HP bar naming, and layered Boss BGM percussion in `SoundEngine.ts`.
  - **Giant Sardine Splash Cat Cannon (`[C]`)** sweeping full-lane AoE splash wave + massive knockback + `cannonSplash()` SFX.
  - **Endless Sunset Survival (`∞ WAVE`)** continuous scaling waves (`buildEndlessWave`) rotating all 5 bosses every 3 waves + saved `bestEndlessWave` record.
  - Fixed Sprint 4 `Moonlit Lagoon` horizon reflection & `TACKLE` button breathing room (`05b_fishing_lagoon.png`: **9.6/10**!).
- **Quality Gate**: `typecheck` PASS | `vitest` 31/31 PASS | `build` PASS | `verify:visual` PASS (13/13 scenes, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **9.5 / 10** (`08_ending.png`: **9.6/10**, `06b_battle_finale.png`: **9.5/10**!).

## Sprint 6 — Mini-Game #3 Fish Grill, Expanded Wardrobe (18 Hats / 10 Weapons / 10 Skins) & Bento Buffs (2026-12-05)
- **Shipped**:
  - `hats_sheet_2.png` (+8 hats = **18 total**: *Chef Toque*, *Samurai Kabuto*, *Toadstool Cap*, *Bumble Hood*, *Witchy Bow*, *Lantern Hat*, *Daisy Wreath*, *Melon Helmet*), `weapons_sheet_2.png` (+4 weapons = **10 total**: *Grill Spatula*, *Sakura Fan*, *Golden Katana*, *Giant Spoon*), `bento_icons.png` (4 lacquered bento lunchboxes).
  - +2 Aura Trails (**8 total**: *Purr Hearts*, *Coin Shower*) & +3 recruitable tinted cat skins (**10 total**: *Cinnamon*, *Lavender*, *Jade*), paginated Wardrobe & Cats modals, and `id !== 'none'` multi-sheet rig fix.
  - `src/systems/grillSim.ts` + `src/scenes/GrillScene.ts` (**Mini-Game #3: Grandpa Biscuit's Fish Grill** — cozy izakaya hibachi shack w/ sunset window, soft circular lantern glows, sizzling parabolic fish flips, Grandpa Biscuit reactions, 3-round rhythm heat bar, free Practice Sardine, Bento Ready summary card).
  - Real `activeBento` Battle Buffs (`hpMult`, `atkMult`, `critBonus`, `coinMult`, `battlesLeft`) wired into `BattleScene` + top-bar `GRILL` entrance pill & bento badge in `GardenScene`.
  - Fixed P1 Cat Cannon pixel fish icon position (`x=399` beside `CANNON [C]`).
- **Quality Gate**: `typecheck` PASS | `vitest` 35/35 PASS | `build` PASS | `verify:visual` PASS (15/15 scenes, 0 errors).
- **Visual Score**: **9.5 / 10** (`09_grill.png`: **9.5/10**, `09b_grill_done.png`: **9.5/10**!).

## Sprint 7 — Photo Mode, Touch Controls, CI/CD, Packaging & Animated GIF README (2026-12-05)
- **Shipped**:
  - **Polaroid Photo Mode (`[P]` / `CAM`)** in `GardenScene`: hides HUD, frames meadow in warm cream mount w/ gold corner tabs + `"KITTY GARDEN • WHISKERS & WAVES"` stamp, exports clean PNG via `renderer.snapshot()`.
  - Mobile/Touch translucent `◀ / ▶` hold-to-move hero pads in `BattleScene` + first-time pulsing `♥ PET ME!` helper over Mochi + `EXPORT JSON` save backup in Settings.
  - `.github/workflows/deploy.yml` (automated GitHub Pages build/test/deploy), `tools/package_itch.py` (`kitty-garden-v0.7.0-web.zip`, `3.32 MB`), `docs/PUBLISHING.md` (Pages / itch.io / Discord Activities / Steam / Capacitor), and `UniversalPlatformAdapter` platform detection.
  - `tools/record_showcase.py`: recorded crisp 60-frame nearest-neighbor Bayer-dithered **`docs/showcase/gameplay_preview.gif` (`917 KB`)** via Playwright + `ffmpeg` + 6 real gameplay stills embedded into an upgraded storefront-grade `README.md`.
  - Resolved Vite CSS `cursor_paw.png` warning (0 asset warnings!), bolded Grandpa Biscuit dialogue, polished `FLIP!` spacing, verified fixed Cat Cannon pixel fish icon.
- **Quality Gate**: `typecheck` PASS | `vitest` 35/35 PASS | `build` PASS (3.28s, 0 warnings) | `verify:visual` PASS (**16/16 scenes, 0 errors**).
- **Visual Score**: **9.6 / 10**!

## Sprint 8 — Daily Cozy Quests, Save Import, Story Viewer, Clean Photo Mode & Goal Evolution (2026-12-05)
- **Shipped (`v0.8.0`)**:
  - `src/systems/dailyQuests.ts`: deterministic date-seeded **Daily Cozy Quests** board (3 rotating quests/day from 7 EN/VI templates, baseline delta tracking, claimable coin rewards & notification dot) integrated inside `AWARDS` → `DAILY QUESTS` parchment noticeboard.
  - Safe **JSON Save Import (`IMPORT`)** alongside `EXPORT` + quick **PROLOGUE / ENDING** story replay buttons inside `Settings`.
  - **Spotless Polaroid Photo Mode**: active achievement toasts & floating pond hint badge automatically hide while in Photo Mode (`10_photo_mode.png`: **9.6/10**!).
  - **Autonomous Goal Evolution**: added **20 fresh open backlog stories** (`KG-090`–`KG-124`) and **4 future goals (`GOAL-09`..`GOAL-12`)** in `scrum/GOALS.json` & `scrum/BACKLOG.md`, plus full Sprints 1–7 engineering playbook in `scrum/RETROSPECTIVE.md`.
  - Repackaged `artifacts/releases/kitty-garden-v0.8.0-web.zip` (`42` files, `3.32 MB`).
- **Quality Gate**: `typecheck` PASS | `vitest` **38/38 PASS** | `build` PASS (0 warnings) | `verify:visual` PASS (**17/17 scenes, 0 errors, 0 P0/P1 defects**).
- **Visual Score**: **9.5 / 10** (`10_photo_mode.png` & `09_grill.png`: **9.6/10**!).

## Sprint 9 — Camera Zoom (`1×/1.5×/2×`), Deep World Object Interactions, Living Critters, Crowned Mochi & v2 Roadmap (2026-12-05)
- **Shipped (`v0.9.0`)**:
  - **Crisp Camera Zoom & Un-Zoomed `uiCam`** (`src/systems/cameraZoom.ts` + `GardenScene.ts` + `index.html`): nearest-neighbor `1× / 1.5× / 2×` zoom via mouse wheel, `Z`/`+`/`=`/`-`, 2-finger mobile pinch (`touch-action: none`), and compact bottom-right zoom badge with smooth hero follow & world-point pointer projection (`cameras.main.getWorldPoint`). Dedicated `POST_UPDATE` `syncCameraLayers()` cleanly isolates world (`depth < 850`) from `uiCam` (`depth >= 850`) so HUD, modals, toasts & Polaroid Photo Mode stay razor-sharp `1:1` with zero doubling or edge clipping.
  - **3 New Crisp Binary-Alpha Sprite Sheets** (**36/36** total in `tools/generate_sprites.py`, 33/33 prior sheets byte-identical MD5): `props_extra.png` (wishing well, cat-ear mailbox, mushroom ring, flower picket fence, pine tree, fish sign), `critters_sheet.png` (gold/sakura/sky butterflies, cyan dragonfly, lily-pad frog, swimming duckling), and `portrait_mochi_crown.png` (`32×32` jubilant crowned Mochi wired into `StoryScene` Ch.5 ending!).
  - **Deep Interactive World Objects & Living Wildlife**: click-interactive Oak/Pine trees (shake + leaves + coins), bushes (flush fluttering butterflies), fallen log & mushroom ring, wishing well (coins/hearts), mailbox (4 rotating `EN`/`VI` postcards), lantern ON/OFF toggle, sardine shrine blessing, cardboard fort peek, wooden fish sign, clickable lily-pad frog (croak hop) & swimming pond duckling (ripple trail).
  - **Anti-Stop `/goal` Prompt v2 & Mega-Roadmap**: rewrote `docs/OVERNIGHT_GOAL_PROMPT.md` forbidding premature `<!-- GOAL_COMPLETE -->` emission; expanded `scrum/GOALS.json` through `GOAL-18` (30 stages / 10 chapters, true bitmap pixel font w/ VI diacritics, mobile joystick UI, bespoke biome parallax, 2× scrollable sanctuary) with **49 open `[ ]` tasks** (`KG-100..KG-184`, `autoEvolveThreshold: 25`).
  - Repackaged `artifacts/releases/kitty-garden-v0.9.0-web.zip` (`45` files, `3.33 MB`).
- **Quality Gate**: `typecheck` PASS | `vitest` **41/41 PASS** (+3 `cameraZoom` suites) | `build` PASS (`296.17 kB`, 0 warnings) | `verify:visual` PASS (**18/18 scenes** incl. `12_garden_zoom.png`, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **9.7 / 10** (`08_ending.png`: **9.9/10**, `10_photo_mode.png`: **9.8/10**, `03_garden.png` & `12_garden_zoom.png`: **9.7/10**!).
- **Open P2 Polish Notes (carry into Sprint 10+)**: (1) Nudge pond duckling swim ellipse slightly north to clear the small center-south pond rock (`x≈340, y≈162`); (2) Add subtle dark ribbon behind bottom garden hint text when zoomed at `2×`.

## Sprint 10 — True Crisp Pixel Bitmap Fonts (EN + Full VI), 9-Slice Walnut/Brass UI & HD Meadow/Pond (2026-12-05)
- **Shipped (`v0.10.0`)**:
  - **Custom Proportional Binary-Alpha BMFont Pipeline (`tools/generate_font.py`)**: 3 AngelCode XML + PNG atlases (`pixel_sm_outline` `13px`, `pixel_sm_plain` `13px`, `pixel_lg_outline` `16px`) with **254 glyphs** each (95 ASCII + **all 134 canonical precomposed Vietnamese letters** + 25 BMP UI symbols), strict `[0, 255]` alpha, integrated into `npm run assets:generate`.
  - **100% Global `BitmapText` Migration**: `makePixelText`, `fitPixelText`, `sanitizePixelText`, `cssColorToHex` across **all 7 scenes + `Modals.ts` + `FloatingText.ts` + `PixelUi.ts`** (0 legacy `.add.text` calls remaining). Key engineering lesson fixed in P1 re-verification: strictly clamp font size to positive integer multiples (`13/26/39`, `16/32/48`) and **ban negative `letterSpacing` on outlined fonts** (shared `1px` `#1a121e` outline at `letterSpacing=0` would otherwise clip prior glyph's right white stroke!).
  - **3 New High-Detail Binary-Alpha Pixel Sheets (`39` total sprite/BG PNGs + `3` font PNGs = `42/42`, 36/36 prior MD5-identical)**: seamless toroidal `meadow_tiles_hd.png` (`128×32`), `pond_rim_details.png` (`96×16`), and `ui_frames.png` (`96×32`, `8px` corner insets: walnut brass, warm parchment, twilight gold).
  - **Bonus Visual Polish**: widened `CASTLE ROAD ▶` (`80×17`), rebalanced 8 bottom dock widths (`50,68,63,50,53,45,54,57`) for zero-kerning EN & VI fit, localized sky mood (`SÁNG`/`CHIỀU`/`ĐÊM`/`TỰ ĐỘNG`), FIFO sequential Achievement toast queue, 1-column readable Achievements cards (`404×24`), hand-pixelled padlock icons on locked fishing biomes, cream parchment Grandpa Biscuit speech bubble, plus **both Sprint 9 P2 fixes** (duckling orbit shifted north of south rock, dark translucent bottom hint ribbon at `2×` zoom).
  - Repackaged `artifacts/releases/kitty-garden-v0.10.0-web.zip` (`54` files, `3.36 MB`).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **43/43 PASS** (incl. automated full EN/VI corpus BMFont glyph coverage = 0 missing glyphs!) | `build` PASS (`306.70 kB`, 0 warnings) | `verify:visual` PASS (**19/19 scenes** incl. live Vietnamese `13_garden_vi.png`, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **`9.8 / 10`** *(up from `8.9/10` pre-P1 fix! `10_photo_mode.png` & `09_grill.png`: **10.0/10**, `01_title`, `08_ending`, `12_garden_zoom`, `04b_decor`, `09b_grill_done`: **9.9/10**!)*.

## Sprint 11 — Mobile-First Touch UI, Virtual Thumb Joystick, Pinch Zoom & Clamped Pan (2026-12-05)
- **Shipped (`v0.11.0`)**:
  - **Pure Touch Engine (`src/systems/touchInput.ts`)**: `TouchMode` (`'auto' | 'on' | 'off'`), `detectCoarsePointer`, `nextTouchMode`, `shouldShowTouchControls` (auto-hides on desktop WASD/Arrow keys!), radial-deadzone `computeJoystickVector`, hysteresis `computePinchZoomTarget` (`1.24 / 1.65 / 0.80 / 0.60`), and clamped `1/zoom` `computePanFocus` (`-0` normalized to `0`). Additive save migration in `saveSystem.ts` + Settings `TOUCH PAD` (`CẢM ỨNG`) toggle button.
  - **Cozy Pixel `TouchControls` (`src/ui/TouchControls.ts`)**: translucent dark-walnut & brass virtual thumbstick (4 cardinal pips, `32px` thumb hit radius, multi-touch pointer separation) + rosy beveled contextual action pill (`PET ♥` / `NỰNG ♥` in `GardenScene`, `NET ★` / `VỢT ★` in `FireflyScene`, enlarged `56×30` hit zone), cleanly synced on `uiCam` and auto-hidden in Photo Mode & open modals. Synced `BattleScene` `◀ / ▶` touch pads so desktop Cat Wagon is unobstructed.
  - **Pinch-to-Zoom + Single-Finger Clamped Pan & Enlarged Hitboxes**: upgraded `GardenScene` with hysteresis 2-finger pinch, `>7px` grab-and-drag pan when `zoom > 1` (yielding cleanly to joystick, decor drag, HUD bands, modals & Photo Mode), `capturedTouchPointers` guard against stray walk clicks, and non-overlapping enlarged touch hit zones (`CAM`, `⚙`, zoom badge, Battle pads).
  - **P1 Double-Centering Fix**: switched `src/main.ts` to `Phaser.Scale.NO_CENTER` + `margin: 0 !important` in `index.html` so CSS flexbox handles exact 50/50 centering inside `env(safe-area-inset-*)` on non-16:9 mobile landscape (`844×390`) & portrait (`390×844`) viewports (plus subtle CSS portrait rotate tip).
  - **Bonus Sprint 10 P2 Polish**: replaced remaining square `fillRect` halos on `drawMapleLeaf`/`drawPineBurr` in `FireflyScene.ts` with soft circular glows; widened `HATS & ARMOR` Wardrobe sub-tab (`w=77`).
  - Repackaged `artifacts/releases/kitty-garden-v0.11.0-web.zip` (`54` files, `3.36 MB`).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **48/48 PASS** (+5 touch/migration suites) | `build` PASS (`322.67 kB`, 0 warnings) | `verify:visual` PASS (**21/21 scenes** incl. `14_mobile_landscape.png` & `15_mobile_portrait.png`, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **`9.8 / 10`** (`10_photo_mode`: **10.0**, `01_title`/`03_garden`/`06_battle`/`04_wardrobe`/`07_firefly`: **9.9**, `14_mobile_landscape`: **9.8**, `15_mobile_portrait`: **9.4**!).

## Sprint 12 — Bespoke Ch.2–Ch.5 Hand-Pixelled Parallax, Boss Portraits & AI Story Cards (2026-12-05)
- **Shipped (`v0.12.0`)**:
  - **Self-Contained Seamless Parallax Generator (`tools/generate_parallax.py`)**: 12 brand-new seamless `mod 480` binary-alpha `[0, 255]` parallax PNGs (`bg_ch{2..5}_{far,mid,road}.png`, wired into `npm run assets:generate`, **0 tints!**) replacing recycled Ch.1 castle tints for **Ch.2 *Mossy Aqueduct*** (ivy aqueduct + 3 waterfalls + culvert drains), **Ch.3 *Sunset Harbor*** (lighthouse w/ Bayer light cone + tall ships + crane + lit boathouses + pier pilings), **Ch.4 *Sakura Bridge*** (5-tier pagoda + sakura canopies + torii gates + *tōrō* lanterns + arched koi bridge), and **Ch.5 *Golden Belfry*** (cathedral rose-window halos + 4 giant bronze bells + royal banners + gilded parapet). Plus automatic 3-wave biome rotation & ambient chapter particles (embers, mist, sea-spray, sakura petals, sun-motes) in `BattleScene.ts`!
  - **4 Expressive `32×32` Boss Portraits (`boss_portraits_sheet.png`)**: `0: King Mudslime`, `1: Admiral Pinch`, `2: Ronin Raccoon`, `3: Emperor Seagull` — matching `portraits_sheet.png` baseline & parchment framing (**13 total dialogue portraits** across the game!).
  - **3 Custom 16-Bit AI Chapter Story Cards** (`story_ch2_aqueduct`, `story_ch3_harbor`, `story_ch4_sakura` — `480×270` + `960×540` `_hd.png` archived), bilingual `EN`/`VI` `CH2..4` story arcs & `BOSS_BANTER_BY_CHAPTER[1..5]` (`src/data/story.ts`), wired into `StoryScene.ts` & Settings Story Replay strip (`PROLOGUE / CH.2 / CH.3 / CH.4 / ENDING`, verified exact `nextScene` payload!).
  - **67 total PNG assets** under `public/assets/` (0 existing assets modified). Repackaged `artifacts/releases/kitty-garden-v0.12.0-web.zip` (`73` files, `6.72 MB`).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **51/51 PASS** (non-empty disk checks on all 16 new assets, frame-bounds & 0 missing EN/VI BMFont glyphs!) | `build` PASS (`331.80 kB`, 0 warnings) | `verify:visual` PASS (**25/25 scenes** incl. `16_battle_ch2_aqueduct`, `17_battle_ch3_harbor`, `18_battle_ch4_sakura`, `19_story_ch4_sakura`, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **`9.6 / 10`** consensus *(strict critic: 9.3/10, taste critic: 9.9/10; `19_story_ch4_sakura.png`: **9.5–10.0/10**!)*
- **Carryover P2 Notes**: (1) Skip unused `*_hd.png` masters inside `tools/package_itch.py` to slim itch zip from `6.72 MB` → `~1.8 MB`; (2) Neutralize Ch.2 cloud tint to match cool day sky; (3) Surface in-campaign Ch.2–4 story intro triggers alongside Settings replay; (4) Match initial ambient starter scout mob to each chapter's biome.

## Sprint 13 — Massive Garden Asset Pack: 2× `960×540` 4-Zone Sanctuary, 24 Decor Items & Wildlife (2026-12-05)
- **Shipped (`v0.13.0`)**:
  - **Self-Contained Garden Pack Generator (`tools/generate_garden_pack.py`)**: 4 strict binary-alpha `[0, 255]` sheets (**71 total PNG assets** across `public/assets/`): `trees_sheet.png` (`240×64`, 5× `48×64`: *Pine, Birch, Willow, Sakura, Maple*), `structures_sheet.png` (`256×64`, 4× `64×64`: *Cat Cottage day/lit w/ cat-ear dormers, Arched Pond Bridge, Blossom Flower Archway*), `decor_sheet_2.png` (`256×64`, **16× `32×32` new placeable props → 24 total!**), and `critters_extra.png` (`64×32`: *Yellow Baby Duckling, Coral Crab, Red Squirrel, Golden Bumblebee*).
  - **2× Scrollable `960×540` 4-Zone Sanctuary (`GardenScene.ts` + `cameraZoom.ts`)**: seamless tiled *Mochi's Meadow* (NW classic view preserved!), *Blossom Orchard* (NE koi brook + arched timber bridge + rose archway + sakura/maple grove + bees), *Cottage Hill* (SW interactive glowing Cat Cottage + chimney smoke + willows + squirrels), and *Pine Cove* (SE campfire clearing + emerald tide-pool + mother duck leading 2 yellow ducklings + coral crabs). Smooth deadzone follow, single-finger pan at `1×/1.5×/2×`, and compact **`MEADOW ▶`** Zone Quick-Jump pill cleanly spaced beside `1×` zoom on desktop & mobile!
  - **3-Page Categorized Decor Shop & `flipX` Mirroring (`Modals.ts` + `decor.ts` + `saveSystem.ts`)**: 5 filter pills (`ALL / COZY / NATURE / WATER / FUN`), `◀ 1/3 ▶` pager, dynamic hover flavor ribbon, `FLIP / LẬT` button + right-click mirror on placed props, full `[24..936] × [36..504]` drag & additive save migration.
  - **Slimmed Itch.io Web Archive (`tools/package_itch.py`)**: skipped 6 unused `assets/art/*_hd.png` masters (preserving active `meadow_tiles_hd.png`!), cutting zip from **`6.72 MB` → `1.85 MB`** (`71` files, **4.90 MB raw saved!**).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **57/57 PASS** (+6 Sprint 13 suites, 0 missing EN/VI BMFont glyphs) | `build` PASS (`375.99 kB`, 0 warnings) | `verify:visual` PASS (**29/29 scenes** incl. `20_garden_orchard`, `21_garden_cottage`, `22_garden_cove`, `04c_decor_page2`, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **`9.6 / 10`** (`01_title` & `10_photo_mode`: **9.9**, `04b/04c_decor` & `12_garden_zoom` & `14/15_mobile`: **9.8**, `20_garden_orchard`: **9.7**, `13_garden_vi`: **9.6**!).
- **Open P2 Polish Notes**: (1) Extend SE Cove north footpath stub ~32px to meet the cove rim; (2) Gently curve SW Cottage north footpath around to front patio; (3) Optional trailing baby duckling in NW Meadow pond too.

## Sprint 14 — Mini-Game #4 (*Lily Pad Hop*), Cat Pair Synergies, Organic Cat Life & `GOAL-19..24` Evolution (2026-12-05)
- **Shipped (`v0.14.0`)**:
  - **Mini-Game #4: *Lily Pad Hop*** (`src/systems/lilyHopSim.ts` + `src/scenes/LilyHopScene.ts`, launched from new emerald **`HOP` / `NHẢY`** top-bar button): 45s recessed woodland koi-pond crossing arcade (`7` lanes, `3` lives, `4` distinct pad types: `normal`, `lotus`, `wobble` sinking + respawn, `koi_boost` `+2`-row vault, golden dragonfly combo pickups, parabolic hop arcs, concentric ripples, soft circular glow halos, equipped `createCatRig` cat, `S/A/B/C` twilight-gold summary card, keyboard/click/swipe/mobile D-pad, persisted `bestLilyHopScore` / `lilyHopGames` / `lilyHopCrossings` + **2 new achievements** `lily_hopper` & `golden_frog_ace` → **27 total!**).
  - **Cat Friendship Pair Synergy Buffs (`src/systems/pairBonds.ts`)**: 6 themed EN/VI duos covering all 10 breeds (*Stripe Brigade*, *Tea & Rice Cake*, *Midnight Ninjas*, *Bakery Buddies*, *Sakura Dreamers*, *Sunset Mariners*) applying live `hpMult`, `atkMult`, `critBonus`, and `coinMult` in `BattleScene` (with rose-gold `♥ DUO xN` HUD pill), twin bouncing hearts in `GardenScene` (`72px` proximity), and **`♥ PAIR BONDS`** header + 2-line interactive hover bio/synergy ribbon in `Modals.ts` (`Cats` tab).
  - **Organic Cat Idle Life & Reactive Bilingual Barks (`src/data/cats.ts` + `GardenScene.ts`)**: staggered eye-blinks, ear-twitch micro-tilts, breathing, big-stretch bows, biscuit-kneading, cozy nap states near nap decor (`zZz`), plus 60 breed barks + weather/mood/buddy reactive `pickCatBark` floating walnut-brass speech pills (auto-hidden in Photo Mode & modals).
  - **All 3 Sprint 13 P2 Polishes Fixed**: added trailing NW yellow baby duckling, extended SE *Pine Cove* north footpath to cove rim, S-curved SW *Cottage Hill* north footpath around west side into front patio, rebalanced all **8 top-bar pills** with `>= 4px` slack in EN & VI, plus fixed both Sprint 14 P1 overlaps (`showCatBark` hides overlapping `[♥]` emote & uses `depth: 825`; Cats modal card buttons widened/re-spaced so `FEED`/`CHO ĂN` & role labels have zero clipping!).
  - **Autonomous Goal Evolution**: added **`GOAL-19`..`GOAL-24`** (`totalSprintsPlanned: 24`, **25 goals total**) and **+30 new open `[ ]` stories (`KG-190..244`)** in `scrum/GOALS.json` & `scrum/BACKLOG.md` (**53 open `[ ]` tasks** after closing Sprint 14 — well above threshold `25`!), and deduplicated the Sprint 13 log entry.
  - Repackaged `artifacts/releases/kitty-garden-v0.14.0-web.zip` (`71` files, **`1.87 MB`**, saving `4.90 MB` raw).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **64/64 PASS** (+7 Sprint 14 suites, 0 missing EN/VI BMFont glyphs) | `build` PASS (`437.48 kB`, 0 warnings) | `verify:visual` PASS (**32/32 scenes** incl. `24_lily_hop`, `24b_lily_hop_done`, `04d_cats_bonds`, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **`9.8 / 10`** *(up from `9.3/10` pre-P1 fix! `24b_lily_hop_done` & `04d_cats_bonds`: **10.0/10**, `03_garden` / `01_title` / `10_photo_mode`: **9.9/10**, `13_garden_vi` / `14_mobile_landscape`: **9.8/10**, `24_lily_hop`: **9.7/10**!)*.

## Sprint 15 — Campaign Expansion Pt.1: Ch.6 *Volcano Forge* & Ch.7 *Frost Glacier* (21 Stages!) (2026-12-05)
- **Shipped (`v0.15.0`)**:
  - **Self-Contained Ch.6–7 Art Generator (`tools/generate_ch6_7.py` — 13 new PNGs, 84 total under `public/assets/`)**: 6 seamless `mod 480` strict binary-alpha parallax layers (`bg_ch6_{far,mid,road}.png`: caldera, smithy anvils, 3 lava waterfalls, basalt magma bridge; `bg_ch7_{far,mid,road}.png`: mint-violet Bayer aurora borealis, cat-eared Viking longship, crystal peaks, snow-dusted icicle causeway), `enemies_sheet_2.png` (*Ember Beetle*, *Cinder Imp*, *Frost Puffin*, *Glacier Walrus*), `bosses_sheet_2.png` (**Pyroclast** & **Lord Shiver** wielding giant frozen fish-popsicle!), `boss_portraits_2.png` (2× `32×32` busts → **15 total portraits!**), and 2 custom 16-bit AI Story Cards (`story_ch6_volcano{,_hd}.png`, `story_ch7_glacier{,_hd}.png`).
  - **7 Chapters / 21 Balanced Campaign Stages (`src/data/stages.ts`)** + bespoke `volcano` & `aurora` Bayer skies, rising embers & drifting snowflakes, rotating 7-biome Endless mode (`∞ WAVE`), cooler daytime Ch.2 clouds (`0xb8ddff`), and `sound.fireSlam()` / `sound.frostGale()` SFX!
  - **Tactical Enemy Combat Traits (`src/systems/combatMath.ts` + `BattleScene.ts`)**: `applyEnemyArmor` (damage reduction on armored shells), `applyKnockbackResist` (heavy tank poise), and `chillSlow` (`applyChillSpeed` + icy cyan tint slow debuff from arctic enemies!).
  - **Narrative, Settings & Achievements**: bilingual `CH6_VOLCANO_BEATS`, `CH7_GLACIER_BEATS`, `BOSS_BANTER_BY_CHAPTER[1..7]`, 1-row 7-button Settings Story Replay strip (`PROLOGUE • CH.2 • CH.3 • CH.4 • ENDING • CH.6 • CH.7`, 0 overflow EN/VI), and 2 boss achievements (`magma_cracker`, `frost_thawer` → **29 total!**).
  - Repackaged `artifacts/releases/kitty-garden-v0.15.0-web.zip` (`82` files, **`2.37 MB`**, skipped 8 unused `assets/art/*_hd.png` masters saving **`6.44 MB` raw!**).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **69/69 PASS** (+5 Sprint 15 suites, 0 missing EN/VI BMFont glyphs) | `build` PASS (`454.12 kB`, 0 warnings) | `verify:visual` PASS (**36/36 scenes** incl. `25_battle_ch6_volcano`, `26_battle_ch7_glacier`, `27_story_ch6_volcano`, `28_story_ch7_glacier`, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **`9.7 / 10`** (`27_story_ch6_volcano`: **9.9**, `25_battle_ch6_volcano` / `26_battle_ch7_glacier` / `01_title`: **9.8**, `28_story_ch7_glacier`: **9.7**!).

## Sprint 16 — Grand 30-Stage Campaign Finale (Ch.8–10), 10 Bosses, Boss Rush Gauntlet & 6-Slot Squad Deck (2026-12-05)
- **Shipped (`v0.16.0`)**:
  - **Self-Contained Ch.8–10 Finale Art Pack (`tools/generate_ch8_10.py` — 18 new PNGs!)**: 9 seamless `mod 480` strict binary-alpha parallax layers (`bg_ch8_{far,mid,road}`: *Starlight Ruin* 3D brass astrolabes, nebula, mossy observatory columns & runestone bridge; `bg_ch9_{far,mid,road}`: *Coral Citadel* underwater pearl onion domes, Bayer sunbeams, pink/amber brain-coral arches & **zero sunset clouds underwater!**; `bg_ch10_{far,mid,road}`: *Sky Palace* golden cloud sea, twin windmill airships, fish-crest banners & gilded terrace), `enemies_sheet_3.png` (*Astral Moth*, *Starlight Golem*, *Reef Lancer*, *Cloud Griffin*), `bosses_sheet_3.png` (**Grand Orbis**, **Kraken Chef**, **Aurelion Whisker**), `boss_portraits_3.png` (3× `32×32` busts → **18 total portraits!**), and 3 custom 16-bit AI Story Cards (`story_ch8_starlight`, `story_ch9_coral`, `story_ch10_sky` + `_hd.png`).
  - **FULL 10 Chapters / 30 Stages / 10 Unique Bosses / 22 Enemy Types (`src/data/stages.ts` + `BayerSky.ts`)**: added bespoke `'starlight'`, `'coral'`, and `'skypalace'` 4×4 Bayer sky presets, rising star-motes / underwater bubbles / gold sun-motes, biome-authentic pre-spawn scouts, Endless rotating across all 10 chapters, and Sprint 15 P2 fix (`story_ch7_glacier` `-8px` crop showing Mochi's full silhouette!).
  - **10-Boss Rush Gauntlet (`src/systems/bossRushSim.ts` + `BattleScene.ts`)**: launched via top-bar crimson-gold **`RUSH` / `TRÙM`** pill — fights all 10 bosses back-to-back with live split timer (`RUSH X/10 • MM:SS`), biome-switching parallax, portrait banter, **Grilled Sardine Snack Heal** between bosses (`+30%` Wagon HP, `+40%` Hero HP, `+60⚡`), persisted `bestBossRushCleared` & fastest `bestBossRushTimeSec`!
  - **6-Slot Squad Deck Editor (`Modals.ts` + `gameState.ts` + `saveSystem.ts`)**: `DECK X/6`, 1-click **`BAL` / `FAST`** presets, per-card **`IN` / `+`** toggle, auto-add newly recruited cats up to 6, deck-scoped Pair Bonds, additive save migration, plus **2 grid-aligned rows of 5 (10 total!) Story Replay buttons** in Settings & **4 new achievements** (`star_scholar`, `reef_gourmet`, `sky_champion`, `boss_rush_legend` → **33 total!**).
  - Removed 2 unused Sprint 15 orphan files (`generate_campaign_pt1.py`, `boss_portraits_sheet_2.png`). Repackaged `artifacts/releases/kitty-garden-v0.16.0-web.zip` (`97` files, **`3.24 MB`**, skipped 11 unused `assets/art/*_hd.png` masters saving **`9.12 MB` raw!**).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **74/74 PASS** (+5 Sprint 16 suites, 0 missing EN/VI BMFont glyphs) | `build` PASS (`484.73 kB`, 0 warnings) | `verify:visual` PASS (**41/41 scenes**, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **`9.8 / 10`** (`32_story_ch10_sky`, `33_boss_rush`, `04d_cats_bonds`: **9.9**, `28_story_ch7_glacier` & `01_title`: **9.8**, `31_battle_ch10_sky`: **9.7**, `29_battle_ch8_starlight` & `30_battle_ch9_coral`: **9.6**!).

## Sprint 17 — Mega-Pack: 8 Fishing Biomes, 40 Fish, 32 Hats (Vietnamese Tết Pack!), 16 Weapons & 5 Seasons (2026-12-05)
- **Shipped (`v0.17.0`)**:
  - **Self-Contained Mega-Pack Art Generator (`tools/generate_mega_pack.py`)**: 3 strict binary-alpha `{0, 255}` sheets (`edge_non_ink = 0`, visually composite-tested pixel-for-pixel on Mochi's body/head/paw anchors!):
    - `fish_sheet_3.png` (`384×32`, `16×2` of `24×16` → **40 unique fish species total!** incl. *Coral Clownfish*, *Pearl Clam*, *Mantis Shrimp*, *Narwhal Pup*, *Aurora Manta Ray*, *Onsen Steam Crab w/ head towel*, *Phoenix Koi* — fixed `stride = 16` swim pose B in `FishingScene.ts`!).
    - `hats_sheet_3.png` (`448×32`, `14× 32×32` → **32 total funny hats!** incl. **Vietnamese Tết & Mid-Autumn Festival Pack**: *Nón Lá* w/ crimson silk chin-ribbon, *Khăn Đóng Tết*, *Vương Miện Đào Mai*, *Đèn Ông Sao*, plus *Santa Cap*, *Pumpkin Helm*, *Reindeer Antlers*, *Coral Bubble Dome*, *Sky Dragon Horns*, *Moon Wizard*, *Pirate Bicorne*, *Acorn Beret*, *Matcha Teacup*, *Golden Frog Hood*!).
    - `weapons_sheet_3.png` (`192×32`, `6× 32×32` → **16 total weapons!** incl. *Quạt Lì Xì Tết*, *Gậy Đèn Ông Sao*, *Candy Cane*, *Frost Popsicle*, *Coral Trident*, *Aurelion Sunblade*!).
  - **8 Cross-Section Fishing Biomes (`src/data/fish.ts` + `FishingScene.ts`)**: added *Coral Reef* (`320g`), *Glacier Fjord* (`460g`), and *Lava Spring* (`620g`) with a clean **2-page × 4-spot `◀ / ▶` top-bar selector** (`0` overlap EN/VI on un-shaded `uiCam`), bespoke horizon silhouettes & snowflakes/embers!
  - **5 Sanctuary Seasons Switcher (`src/systems/seasons.ts` + `GardenScene.ts` + `Modals.ts`)**: `SUMMER / SPRING / AUTUMN / WINTER / TET ★` (`HẠ / XUÂN / THU / ĐÔNG / TẾT ★`) toggling ground tint, world-camera-only atmospheric glaze (`depth: 838 < 850`), drifting seasonal particles (leaves, sakura, snow, *hoa đào*/*hoa mai* Tết confetti), Polaroid seasonal stamp, Settings toggle, save migration, & **3 new achievements** (`fish_master_40`, `tet_fashionista`, `season_traveler` → **36 total!**).
  - Repackaged `artifacts/releases/kitty-garden-v0.17.0-web.zip` (`100` files, **`3.26 MB`**, `11` unused `*_hd.png` masters skipped saving **`9.12 MB` raw**).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **79/79 PASS** (+5 Sprint 17 suites, 0 missing EN/VI BMFont glyphs) | `build` PASS (`507.36 kB` raw / `168.63 kB` gz, 0 warnings) | `verify:visual` PASS (**45/45 scenes**, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **`9.5 / 10`** (`05_fishing`: **9.9**, `01_title`: **9.8**, `03_garden`: **9.7**, `37_fishing_volcano`: **9.5**, `36_fishing_glacier`: **9.4**; queued minor P2 horizon grounding + crisp white snow flakes for Sprint 18 polish pass!).

## Sprint 18 — Cozy 8-Track Jukebox, 5-Channel Ambient Foley Mixer, Object Pooling, Chunk Split, Grand Visual Polish & HD Showcase GIF (2026-12-05)
- **Shipped (`v0.18.0` — `GOAL-10..18` Milestone Complete!)**:
  - **Cozy 8-Track Music Jukebox & 5-Channel Ambient Foley Mixer** (`src/systems/jukebox.ts` + `src/audio/SoundEngine.ts` + `Modals.ts`): added 4 new procedural pentatonic Web Audio tracks (`sakura`, `glacier`, `volcano`, `tet` — **8 playable tracks + `AUTO` mode!**) + independent autoplay-safe Web Audio foley synthesizer (`waves`, `campfire`, `rain`, `crickets`, `breeze`) + additive save migration & redesigned symmetric **2-column Settings modal** (`♫ MUSIC: ◀ Auto ▶`, 5 tactile `FOLEY:` toggle pills, 2×5 10-card Story Replay grid, 4-button Save/Export/Import/Reset strip — all 72 EN/VI labels 0 overflow!).
  - **60 FPS Object Pooling & Vite Chunk Splitting** (`src/systems/objectPool.ts` + `src/fx/FloatingText.ts` + `vite.config.ts`): reusable generic `ObjectPool<T>` w/ O(1) double-release guard + `MAX_ACTIVE_FLOATING = 28` cap preventing AoE burst bloat; split `src/data/` into `'game-data'` (`108.41 kB`), dropping main `'index'` chunk from `507.36 kB` → **`412.43 kB`** (`< 500 kB`, gzip `133.58 kB`!).
  - **Grand Visual Micro-Polish Pass**:
    - Fixed right-curling curly apostrophe/quote glyphs (`’` / `”`) in `tools/generate_font.py` across all 3 binary-alpha 254-glyph BMFont atlases (`Orbis’s`, `Pyroclast’s`, `Shiver’s` now crisp!).
    - Grounded all 5 faceted *Glacier Fjord* ice peaks behind the waterline + sweeping luminous **mint-violet aurora borealis curtain** + pure-white `2×2` snow.
    - Upgraded *Lava Spring* volcano w/ organic billowing circular ash smoke clouds & 4 flanking craggy basalt ridges.
    - Pure-white `2×2`/`3×3` pixel snowflakes (`42` flakes, zero warm amber cores!) in Winter Garden + `42` festive pink *hoa đào* / gold *hoa mai* / red confetti petals in Tết Garden + `moveHero` debug hook displaying Mochi in full *Nón Lá* + *Lì Xì Fan* beside the campfire!
  - Refreshed **`docs/showcase/gameplay_preview.gif`** & storefront stills (`docs/showcase/*.png`); repackaged `artifacts/releases/kitty-garden-v0.18.0-web.zip` (`101` files, **`3.26 MB`**, 11 unused `*_hd.png` masters skipped saving `9.12 MB` raw).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **82/82 PASS** (+3 Sprint 18 suites, 0 missing EN/VI BMFont glyphs) | `build` PASS (`index` `412.43 kB`, `game-data` `108.41 kB`, 0 app warnings) | `verify:visual` PASS (**46/46 scenes** incl. `38_settings_jukebox.png`, 0 errors, **0 P0/P1 defects**).
- **Visual Score**: **`9.8 / 10`** (`38_settings_jukebox`, `29_battle_ch8_starlight`, `01_title`: **9.9**, `34_garden_tet`, `36_fishing_glacier`, `37_fishing_volcano`: **9.8**, `35_garden_winter`: **9.7**!).

## Sprint 19 (`v0.19.0` • `GOAL-19-UX`) — Mobile Portrait Handheld Mode, Unified Cozy Menu Hub, 3 Interactive Maps & Sunbeam Lighting Pass
- **Shipped**:
  - **True Mobile Portrait Handheld Mode** (`src/systems/viewportLayout.ts`, `src/systems/mobileBridge.ts`, `src/ui/PortraitDeck.ts`, `index.html`, `src/main.ts`): Eliminated the 74% black letterbox void on vertical phones (`390×844`, `412×915`, `360×780`, `375×667`). Added warm walnut-brass header (`coins/fish/cats/zone + FIT/ZOOM | MAP | MENU`), tall crisp pixelated `'fill'` viewport smoothly tracking hero/bobber with synced `game.scale.displayScale` for 100% accurate direct taps + auto-`'fit'` whenever modals/maps/title/story open, and zero-`innerHTML` scene-adaptive touch console decks across all 9 scenes (analog thumbstick + `PET ♥` in Garden, 6 squad cards + `SLASH/DASH/CANNON` in Battle, giant `HOLD: CAST / REEL` pad in Fishing, 4-way D-pad in Lily Hop, `FLIP!` in Grill, `NET ★` in Firefly). Cleanly hides redundant in-canvas HUD bars in portrait across `GardenScene`, `BattleScene` & `FishingScene`.
  - **Decluttered Garden HUD & Unified `MENU` Hub** (`src/ui/MenuDrawer.ts`, `src/scenes/GardenScene.ts`): Slimmed top bar to compact status pill + `162px` open canopy + 3 roomy pills (`MAP`, `CAM`, `MENU`), centered spacious 5-button primary dock (`FISH | BATTLE | CATS | STYLE | MORE` — zero tight borders in EN & VI!), symmetric `MEADOW ▶` pill, auto-fading onboarding hint, and 9-slice `KITTY MENU` drawer w/ Mood/Weather/Season/EN-VI/Music quick strip, 6 Play tiles, 6 Sanctuary tiles (w/ claimable daily quest badge) & footer.
  - **3-Tab Interactive World Map & Live Corner Minimap** (`src/systems/worldMap.ts`, `src/ui/MapModal.ts`): Live `64×36` `16:9` corner minimap (click or `[M]`) + 3-tab modal: *Sanctuary* (4-zone overhead Bayer map, pulsing Mochi beacon, live viewport box, click-anywhere warp), *Campaign* (illustrated 10-chapter / 30-stage atlas, compass rose, direct `X-1/X-2/X-3★`, `BOSS RUSH` & `∞ WAVE` launch — also opened via clickable `CH.X` in `BattleScene`!), and *Fishing* (8-biome 4×2 cross-section atlas w/ direct unlock & launch).
  - **Graphics, Chunk Split & Platform Templates**: Soft diagonal golden sunbeams in Day/Sunset Garden, glowing hanging crimson-gold Tết lanterns, grounded Winter snow drifts, Vite `game-ui` manual chunk split (`index` **`522 kB → 334.97 kB`**, `game-ui` `189.15 kB`, `game-data` `109.89 kB`), optional lazy `@discord/embedded-app-sdk` hook in `PlatformAdapter.ts`, Tauri v2 + SteamPipe templates in `packaging/steam/`, updated `docs/PUBLISHING.md`, and `artifacts/releases/kitty-garden-v0.19.0-web.zip` (`102` files, **`3.30 MB`**).
- **Quality Gate**: `typecheck` PASS (0 errors) | `vitest` **85/85 PASS** (+3 Sprint 19 suites, 0 missing EN/VI BMFont glyphs) | `build` PASS (`index` `334.97 kB`) | `verify:visual` PASS (**53/53 scenes**, 0 console/page errors, 4 visual polish tweaks verified in Pass 2).
- **Visual Score**: **`9.9 / 10`** (`15_mobile_portrait`, `44_mobile_portrait_battle`, `45_mobile_portrait_fishing`, `39_menu_hub`, `40_map_sanctuary`, `41_map_campaign`, `42_map_fishing`, `10_photo_mode`, `12_garden_zoom`: **10.0/10**; `03_garden`, `13_garden_vi`, `14_mobile_landscape`, `34_garden_tet`, `35_garden_winter`: **9.9/10**!).
