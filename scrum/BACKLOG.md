# Kitty Garden — Product Backlog (Agile Scrum)

Status legend: `[x]` Done | `[~]` In Progress | `[ ]` Ready | `[!]` Blocked
Priority: `P0` Critical | `P1` High | `P2` Medium | `P3` Delight / Polish

## Completed — Sprint 0 (Foundation & Studio Setup)
- [x] `KG-001` (P0) Initialize git repo `kitty-garden`, remote `origin`, `.gitignore`, folder architecture
- [x] `KG-002` (P0) Import 4 reference art plates into `docs/references/`
- [x] `KG-003` (P0) Install 20 Apache-2.0 gamedev agent skills from `gamedev-skills/awesome-gamedev-agent-skills` + notices
- [x] `KG-004` (P0) Author `AGENTS.md`, `GEMINI.md`, custom skills (`spritecook-pixel-fx`, `kitty-scrum-loop`), GDD, Story Bible, Art Style Guide
- [x] `KG-005` (P0) Generate custom pixel-art key illustrations (`title_hero.png`, `story_crow_crown.png`)

## Completed — Sprint 1 (Playable Vertical Slice)
- [x] `KG-010` (P0) Python deterministic pixel-art sprite generator (`tools/generate_sprites.py`) — 22 crisp binary-alpha sheets (7 cat breeds × 6 anims, 10 funny hats/armor, 6 weapons, 5 enemies incl. Baron Crow boss, 12 fish species, tall grass tufts, oak tree, pond decals, cat wagon, crow tower, 4 seamless sunset castle parallax layers, icons & particles)
- [x] `KG-011` (P0) Pure TypeScript simulation layer (`gameState`, `saveSystem`, `boids`, `combatMath`, `fishingSim`, `grassPhysics`, `achievements`, `i18n`) + 9 Vitest unit tests
- [x] `KG-012` (P0) Procedural Web Audio synthesizer (`SoundEngine.ts`) with cozy BGM loops (Title/Garden/Fishing/Battle) & rich SFX
- [x] `KG-013` (P0) SpriteCook FX module (`PixelTransition` Bayer/Iris/Curtain wipes, `1x1` `BayerSky`, multi-layer pond reflection, floating pixel popups)
- [x] `KG-014` (P0) `TitleScene` (custom `title_hero` pixel art + animated shimmer/birds/leaves + Continue/Play/Story/VI-EN) & `StoryScene` (4-beat Prologue comic card)
- [x] `KG-015` (P0) `GardenScene` — Top-down cozy meadow, continuous dirt trail, interactive Y-sorted swaying tall grass, reflective koi pond with lily pads/lotus/ripples, drifting leaves/fireflies, Day/Sunset/Night cycle, walkable Mochi + autonomous squad cats, Pet/Mood/Hearts
- [x] `KG-016` (P0) `FishingScene` — Side-view cross-section sunset ocean/pond/sakura brook, `1x1` Bayer-dithered sky & depth tiers, Boids birds, layered sinusoidal pixel waves, swaying kelp, Boids fish school reacting to lure, cast arc + tension reel mini-game + catch popup
- [x] `KG-017` (P0) `BattleScene` — Side-view parallax sunset medieval castle lane combat (Battle Cats × Hero Mochi), deploy customized cats wearing real equipped cosmetics, Auto-Battle toggle, hitstop/flash/slash arcs/shake, 4 stages incl. Baron Crow Boss
- [x] `KG-018` (P0) Core Overlays: Wardrobe (hat/weapon/trail), Recruit/Feed Cat Squad, Fishdex Encyclopedia + Sell All, Achievements + Toast, Story Journal, Settings (audio/shake/time/lang/save/reset)
- [x] `KG-019` (P0) `PlatformAdapter.ts` (Web + Discord/Steam/Capacitor readiness) & `tools/verify_visual.py` Playwright 6-scene smoke/screenshot verifier (0 errors)

## Completed — Sprint 2 (Visual Juice, Shaders & Bilingual VI/EN Polish)
- [x] `KG-020` (P1) Custom WebGL GLSL PostFX pipelines (`CozyAtmospherePostFX`, `FishingWaterPostFX` w/ un-shaded UI camera) & Canvas fallback
- [x] `KG-021` (P1) Complete Vietnamese (`VI`) & English (`EN`) localization (+50 keys, `flavorVi` on all fish & cosmetics)
- [x] `KG-022` (P1) Expressive `32×32` pixel dialogue portraits (`portraits_sheet.png`, 8 busts) + typewriter dialogue + Ch.1 Boss banter & Epilogue
- [x] `KG-023` (P1) Garden pond fish shadow swimming + random splashing rings + leaping koi ambient FX
- [x] `KG-024` (P1) Dynamic weather system (`clear`, `breeze`, `petals`, `drizzle` w/ real pond ripple hits, soft pink-noise rain ambience & grass wind boost)
- [x] `KG-025` (P1) Polished hover scale/SFX wood buttons, custom pixel cat-paw cursor (`cursor_paw.png`), achievement toast layered neatly behind open modals

## Completed — Sprint 3 (Second Mini-Game, Garden Decor & Deeper Cat Care)
- [x] `KG-030` (P1) 8 placeable, draggable Garden Decorations (`decor_sheet.png`: Cushion, Cozy Lantern, Sardine Shrine, Campfire w/ warm glow & rising embers, Sisal Scratcher, Sunset Bench, Sakura Tree w/ petals, Cardboard Box Fort) + Decor Shop modal tab + Cat-Decor interaction AI
- [x] `KG-031` (P1) Interactive Tall Grass discoveries (`grassSecrets.ts`: twinkling hidden Coins, Shiny Beetles, mood-filling Catnip sprouts)
- [x] `KG-032` (P1) Mini-Game #2: *Dusk Firefly & Leaf Catcher* (`fireflySim.ts` + `FireflyScene.ts` — 30s twilight arcade, cyan Moon-Moths, golden Maple Leaves, spiky Burrs, combos, ranks S/A/B/C, best score persistence)
- [x] `KG-033` (P1) Expressive `16×16` pixel Emote Speech Bubbles (`emotes_sheet.png`: heart, fish craving, music note, sparkle `!`, sleepy `zZ`, firefly bug)
- [x] `KG-034` (P2) 4-step bouncy cat walk cadence + save migration `'paper_lantern' -> 'lantern'` + 3 Sprint 3 achievements (`decor_cozy`, `grass_explorer`, `firefly_ace`)

## Completed — Sprint 4 (Multi-Biome Fishing Expansion & Rod Upgrades)
- [x] `KG-040` (P1) All 5 Fishing Biomes unlocked & playable w/ distinct Bayer skies, palettes & skyline silhouettes (*Sunset Cove*, *Willow Pond*, *Sakura Brook*, *Moonlit Lagoon*, *Castle Moat*)
- [x] `KG-041` (P1) Expanded Fishdex to **24 unique pixel species** (`fish_sheet.png` + `fish_sheet_2.png`) w/ 2-page Fishdex pagination, **Golden Shiny** rare variants (`2.2×` coins / `1.6×` XP), and **trophy size crowns** (`S`/`M`/`L`/`★KING`)
- [x] `KG-042` (P1) In-scene **Tackle Shop** modal (`5 Rods` w/ dyed rod shaft color & bar/luck/speed upgrades + `4 Baits` w/ wait/shiny/treasure bonuses)
- [x] `KG-043` (P2) **Sunken Treasure Chests** (`treasure_chest.png` closed→open gold/pearl/ruby animation + coins & bonus bait pack + `master_angler` / `shiny_hunter` / `treasure_diver` achievements + 2-page Achievements pagination)

## Completed — Sprint 5 (Campaign Chapters 2–5, New Enemies, Bosses & Tactical Depth)
- [x] `KG-050` (P1) Chapter 2 *Mossy Aqueduct* (3 stages + **King Mudslime** splitting boss + mossy parallax tint)
- [x] `KG-051` (P1) Chapter 3 *Sunset Harbor* (3 stages + **Admiral Pinch** tricorn golden-claw crab boss)
- [x] `KG-052` (P1) Chapter 4 *Sakura Bridge* (3 stages + **Ronin Raccoon** bamboo-kasa samurai boss)
- [x] `KG-053` (P1) Chapter 5 *Golden Belfry* (3 stages + **Emperor Seagull** final boss + custom `story_ending_feast.png` **Sunset Sardine Feast** epilogue!)
- [x] `KG-054` (P1) 5-Chapter / 15-Stage navigator + **Giant Sardine Splash** Cat Cannon (`[C]`, AoE wave + knockback + bubble burst) + dynamic Boss BGM percussion layer
- [x] `KG-055` (P2) **Endless Sunset Survival** (`∞ WAVE`) scaling waves w/ rotating bosses every 3 waves & persisted best wave record + 3 new achievements (`slime_buster`, `crown_reclaimed`, `endless_survivor`)

## Completed — Sprint 6 (Mini-Game #3 Fish Grill Kitchen, Gear Expansion & Audio Upgrade)
- [x] `KG-060` (P1) **Mini-Game #3: Grandpa Biscuit's Fish Grill** (`grillSim.ts` + `GrillScene.ts` + `bento.ts` — cozy izakaya hibachi timing mini-game cooking bag fish or Practice Sardine into real Battle Bento buffs applied to Hero & Squad in `BattleScene`!)
- [x] `KG-061` (P2) Expanded Wardrobe & Breeds: **18 funny hats/armor** (`hats_sheet_2.png`), **10 weapons** (`weapons_sheet_2.png`), **8 aura trails**, **10 cat breeds/skins** w/ paginated `1/2` Wardrobe & Cats modals + `bento_icons.png` + `master_chef` & `wardrobe_royalty` achievements (`25` total!)
- [x] `KG-062` (P1) Dynamic Boss BGM percussion layer + `cannonSplash()` + looping rain noise + `uiHover()` + `koiSplash()` in `SoundEngine.ts`
- [x] `KG-063` (P2) Custom 16-bit AI key art Ending card (`story_ending_feast.png` & `_hd.png`) + `ENDING_FEAST_BEATS` wired into `StoryScene`

## Completed — Sprint 7 (Polish, Accessibility, Store & Discord Readiness)
- [x] `KG-070` (P1) Mobile/Touch virtual `◀ / ▶` hold-to-move hero controls in `BattleScene` + tap-friendly interactions across all 3 mini-games
- [x] `KG-071` (P1) First-time gentle diegetic `♥ PET ME!` pointer above Mochi + JSON Save Export (`EXPORT JSON`) in Settings + ESC keyboard handling
- [x] `KG-072` (P2) **Polaroid Photo Mode (`[P]` / `CAM`)** in `GardenScene` (hides HUD, warm cream border w/ gold corner mounts, mood/weather stamp, downloads crisp PNG via `renderer.snapshot()`)
- [x] `KG-073` (P2) `UniversalPlatformAdapter` auto-detect (`discord`/`steam`/`mobile`/`web`), GitHub Pages CI (`.github/workflows/deploy.yml`), itch.io zip packager (`tools/package_itch.py` → `3.32 MB`), and `docs/PUBLISHING.md`
- [x] `KG-074` (P1) Eliminated Vite `cursor_paw.png` build warning via runtime canvas cursor binding + Grandpa Biscuit bold text & `FLIP!` spacing polish
- [x] `KG-075` (P2) Showcase `README.md` with **60-frame `ffmpeg` animated gameplay GIF** (`docs/showcase/gameplay_preview.gif`, `917 KB`) + 6 live gameplay stills (`docs/showcase/*.png`)
