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

## In Progress — Sprint 8 (Daily Cozy Quests, Save Import, Story Journal & Clean Polaroid Snapshots)
- [x] `KG-080` (P1) **Daily Cozy Quests Board** — 3 rotating daily tasks spanning Garden, Fishing, Battle & Fish Grill (`dailyQuests.ts`), live progress bars, claimable coin/bait rewards, date-key reset & full `EN`/`VI` labels
- [x] `KG-081` (P1) **JSON Save Import** — `IMPORT JSON` button in Settings w/ file picker, strict save schema validation, version migration fallback, friendly toast feedback & safe guard against malformed JSON
- [x] `KG-082` (P2) **Story Epilogue Viewer** — Replayable chapter gallery in Story Journal unlocking Prologue, Ch.1 Victory & Ch.5 *Sunset Sardine Feast* epilogue comic cards anytime once seen
- [x] `KG-083` (P1) **Photo Mode Toast Suppression** — Hide achievement toasts, `♥ PET ME!` pointers, and floating popups during Polaroid framing & `renderer.snapshot()` capture for spotless PNG souvenirs

## Queued — Sprint 9 (Mini-Game #4 Lily Pad Hop, Cat Pair Bonds & Crowned Mochi Portrait)
- [ ] `KG-090` (P1) **Mini-Game #4: *Lily Pad Hop*** (`lilyHopSim.ts` + `LilyHopScene.ts`) — Cozy pond-crossing timing arcade with drifting lotus pads, leaping koi boost pads, golden dragonfly combo pickups, wobbling sink cues, ripple FX, S/A/B/C ranks & persisted best score
- [ ] `KG-091` (P1) **Cat Friendship Pair Synergy Buffs** (`pairBonds.ts`) — Named duo bonuses when favorite cat pairs deploy together (e.g., *Tea & Rice Cake*, *Sunset Mariners*), subtle double-heart emote when loafing near each other in Garden & synergy badge in Battle/Cats UI
- [ ] `KG-092` (P2) **Crowned Mochi 9th Portrait Frame** — Expand `portraits_sheet.png` to 9 crisp `32×32` dark-outlined busts with triumphant Mochi wearing the reclaimed Golden Sardine Crown (shared frame-index constant cross-checked across `art-agent` & `po-agent`, shown in post-Ch.5 banter & Epilogue)
- [ ] `KG-093` (P2) **Cat Blink Animation Frames** — Subtle idle eye-blink & ear-twitch micro-frames across all 10 cat breeds/skins in `GardenScene` and `Wardrobe` preview so resting kitties feel extra expressive
- [ ] `KG-094` (P2) **Fish Shadow Variety in Woodland Pond** — Distinct underwater silhouette classes (slim minnow, plump koi, whiskered loach/catfish & rare golden-glint king shadow) drifting smoothly beneath the pond water reflection layers

## Planned — Sprint 10 (Seasonal Festivals: Tết, Winter Snow, Spooky Night & Mid-Autumn)
- [ ] `KG-100` (P1) **Tết Festival Skin Pack** — Festive *Áo Dài* outfit trim, *Nón Lá* conical palm hat, blooming *Peach Blossom (Hoa Đào)* placeable garden tree with drifting pink petals & lucky red envelope (`Lì Xì`) tall-grass collectible
- [ ] `KG-101` (P1) **Winter Cozy Snowfall Shader & Red Scarf** — Gentle parallax pixel snowfall shader/particle layer with subtle ground glint, knit *Red Scarf* cosmetic hat/wrap, frosty pond-rim accents & warm breath puffs in `GardenScene`
- [ ] `KG-102` (P2) **Spooky Lantern Night Pack** — Carved *Pumpkin Hat*, glowing amber/violet low-lying fog weather preset, drifting mischievous cat-shaped wisps & glowing jack-o'-lantern garden decoration
- [ ] `KG-103` (P2) **Mid-Autumn Mooncake Bento & Star Lantern** — Cookable golden *Mooncake Bento* recipe in `GrillScene` (balanced HP/ATK/Coin feast buff) + interactive *Đèn Ông Sao* bamboo paper star lantern prop with soft `fillCircle` warm halo
- [ ] `KG-104` (P1) **Seasonal Theme Switcher** — Cozy theme toggle in Settings/Garden (`Auto`, `Classic`, `Tết Blossom`, `Mid-Autumn`, `Spooky Night`, `Cozy Winter`) persisted in save data, tinting mood lighting, drifting foliage & festival greeting banner

## Planned — Sprint 11 (Boss Rush Gauntlet, 6-Slot Squad Deck & Ch.2–4 Comic Story Cards)
- [ ] `KG-110` (P1) **Boss Rush Gauntlet Mode** (`bossRushSim.ts`) — Back-to-back 5-boss arena (*Baron Crow* → *King Mudslime* → *Admiral Pinch* → *Ronin Raccoon* → *Emperor Seagull*) with short intermission sardine heals, run timer, best clear record & trophy achievement
- [ ] `KG-111` (P1) **6-Slot Squad Deck Loadout Editor** — Interactive toggle/drag/reorder 6-cat deployment deck modal with energy cost curve summary, active Pair Synergy highlights & 2 quick-swap loadout presets
- [ ] `KG-112` (P2) **Elemental Weapon Bonus Badges** — Crisp `8×8` pixel badges (`Sun`, `Tide`, `Blossom`, `Iron`) across all 10 weapons granting gentle `1.15×` elemental bonuses against matching chapter foes with clear tooltip flavor
- [ ] `KG-113` (P1) **Ch.2, Ch.3 & Ch.4 AI Key Art Story Cards** — Generate custom 16-bit comic illustrations via `image-generator` (*Mossy Aqueduct*, *Sunset Harbor*, *Sakura Bridge*), downscaled crisply to `480×270` (`_hd.png` archived) with cohesive dark outlines & integrated into `StoryScene`
- [ ] `KG-114` (P2) **Ch.2–5 Pre-Boss Banter Dialogues** — Witty bilingual `EN`/`VI` typewriter portrait exchanges before *King Mudslime*, *Admiral Pinch*, *Ronin Raccoon* & *Emperor Seagull* wired via verified portrait index constants

## Planned — Sprint 12 (Ambient Sound Jukebox, Discord/Steam SDK Hooks & v1.0.0 Launch Polish)
- [ ] `KG-120` (P1) **Garden Music-Box Jukebox & Ambient Foley Mixer** — Interactive music-box prop/modal allowing players to spin any unlocked BGM loop plus independent procedural foley sliders (ocean waves, campfire crackle, distant seagulls, night crickets, gentle rain) in `SoundEngine.ts`
- [ ] `KG-121` (P1) **Object Pooling Stress Pass (100+ Entities @ 60 FPS)** — Pool particles, rain ripples, slash arcs, floating numbers & projectiles; benchmark `BattleScene` + `GardenScene` with `100+` simultaneous active entities ensuring smooth 60 FPS and minimal GC pauses
- [ ] `KG-122` (P2) **Discord Embedded App SDK Optional Dynamic Hook** — Lazy dynamic import hook for `@discord/embedded-app-sdk` inside `PlatformAdapter.ts` (`ready()` handshake + Activity URL proxy mapping) with graceful fallback and zero bundle bloat on web/itch builds
- [ ] `KG-123` (P2) **Tauri Steam Build Template Config** — Add drop-in desktop wrapper template config (`tauri.conf.json` snippet + integer pixel-scaling fullscreen flags + SteamPipe `app_build.vdf` template) documented in `docs/PUBLISHING.md`
- [ ] `KG-124` (P0) **v1.0.0 Release Trailer GIF & Full QA Regression Pass** — Capture high-charm multi-biome animated trailer GIF via Playwright + `ffmpeg`, polish `README.md`, audit all `EN`/`VI` strings, verify legacy save migration (`v0.1`→`v1.0`) & pass every scene screenshot with 0 errors
