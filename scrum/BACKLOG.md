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

## Completed — Sprint 8 (Daily Cozy Quests, Save Import, Story Journal & Clean Polaroid Snapshots)
- [x] `KG-080` (P1) **Daily Cozy Quests Board** — 3 rotating daily tasks spanning Garden, Fishing, Battle & Fish Grill (`dailyQuests.ts`), live progress bars, claimable coin/bait rewards, date-key reset & full `EN`/`VI` labels
- [x] `KG-081` (P1) **JSON Save Import** — `IMPORT JSON` button in Settings w/ file picker, strict save schema validation, version migration fallback, friendly toast feedback & safe guard against malformed JSON
- [x] `KG-082` (P2) **Story Epilogue Viewer** — Replayable chapter gallery in Story Journal unlocking Prologue, Ch.1 Victory & Ch.5 *Sunset Sardine Feast* epilogue comic cards anytime once seen
- [x] `KG-083` (P1) **Photo Mode Toast Suppression** — Hide achievement toasts, `♥ PET ME!` pointers, and floating popups during Polaroid framing & `renderer.snapshot()` capture for spotless PNG souvenirs

## Completed — Sprint 9 (`GOAL-09`: Camera Zoom, Deep Interactive Objects, Woodland Props & Crowned Mochi)
- [x] `KG-090` (P0) **Camera Zoom (`1× / 1.5× / 2×`) & Un-Zoomed `uiCam`** (`src/systems/cameraZoom.ts` + `GardenScene.ts`) — Mouse wheel, `Z`/`+`/`=`/`-` keys, 2-finger mobile pinch (`touch-action: none`) & compact bottom-right `1x`/`1.5x`/`2x` pill w/ smooth exponential Hero Mochi follow while HUD, modals, toasts & Polaroid frames stay locked `1:1` on dedicated `garden_ui` camera
- [x] `KG-091` (P0) **Deep Interactive World Objects** — Clickable cooldown interactions (`canTriggerInteract`) w/ bounce, burst particles & SFX: Oak & Pine Trees (shake + leaves + `+2..4g`), Bushes (flush temporary fluttering butterflies + `+2g`), Fallen Log & Mushroom Ring (`+4g`), Wishing Well (`+6g` or `+4♥`), Mailbox (4 rotating `EN`/`VI` postcards), Lantern ON/OFF toggle, Sardine Shrine (`+5g` blessing), Cardboard Fort (`"Meow?!"` + hearts) & clickable Fish Sign
- [x] `KG-092` (P1) **Extra Woodland Props & Animated Critters** — Deterministic binary-alpha `[0, 255]` `props_extra.png` (`192×32`, 6 props: wishing well, cat-ear mailbox, mushroom ring, flower picket fence, pine tree, wooden fish sign) + `critters_sheet.png` (`96×32`, 6×2 anim: 3 butterflies, cyan dragonfly, lily-pad frog, swimming pond duckling) — **36 total pixel sheets**
- [x] `KG-093` (P1) **Crowned Mochi `32×32` Portrait** — Dedicated binary-alpha `portrait_mochi_crown.png` (jubilant `^ ^` Mochi in Golden Sardine Crown & crimson royal collar) wired into `StoryScene` Ch.5 *Grand Sardine Feast* ending epilogue
- [x] `KG-094` (P2) **Interactive Pond Wildlife & QA Zoom Gate** — Clickable lily-pad frog (croak hop `+2g`), clickable swimming duckling (ripple trail `+2g`), ambient dragonfly & 3+5 flushed butterflies; `41/41` Vitest tests & `12_garden_zoom.png` (`18/18` Playwright suite)

## Completed — Sprint 10 (`GOAL-10`: True Crisp Pixel Bitmap Font & High-Detail Texture Upgrade Pass)
- [x] `KG-100` (P0) **Custom Crisp Bitmap Pixel Font Atlas (ASCII + Full Vietnamese)** — `tools/generate_font.py` builds 3 strict binary-alpha `[0, 255]` proportional BMFont atlases (`pixel_sm_outline`, `pixel_sm_plain`, `pixel_lg_outline` — **254 glyphs** each: 95 ASCII + **all 134 canonical precomposed Vietnamese letters** + 25 BMP symbols), wired into `npm run assets:generate` & verified 0 missing glyphs in Vitest!
- [x] `KG-101` (P0) **Global `BitmapText` Migration & Typography Audit** — `makePixelText()`, `fitPixelText()`, `sanitizePixelText()`, `cssColorToHex()` strictly enforcing positive integer native multiples (`13/26/39`, `16/32/48`) and banning negative `letterSpacing` on outlined fonts across **100% of all 7 scenes + `Modals.ts` + `FloatingText.ts` + `PixelUi.ts`** (0 legacy `.add.text` calls remaining!) + live Vietnamese `13_garden_vi.png` Playwright verification!
- [x] `KG-102` (P1) **High-Detail Multi-Pass Meadow & Dirt Trail Tileset** — Seamless toroidal `meadow_tiles_hd.png` (`128×32`, 4 variants: lawn, clover, wildflowers, mossy shade), dappled canopy `fillEllipse` shadows & ordered `1×1` Bayer dirt-path edge speckles + pebbles (seam-free at `1×` & `2×` zoom!)
- [x] `KG-103` (P1) **Richer Reflective Pond Rim & Caustic Water Pass** — `pond_rim_details.png` (`96×16`: mossy shore pebbles, draped grass tufts, animated water-foam arcs, stepping stones, mini lotus buds) + outer emerald-to-teal shallow shelf + duckling swim track shifted north clear of south pond rock
- [x] `KG-104` (P1) **Hand-Pixelled Cozy Wood & Brass 9-Slice UI Frames** — `ui_frames.png` (`96×32`, `8px` corner insets: `0:walnut_brass`, `1:parchment`, `2:twilight_gold`) via `makeNineSlicePanel()` w/ Canvas fallback across Modals, Story, Boss Banter, Daily Quests, Tackle Shop, Fish Grill (parchment Grandpa Biscuit bubble!), Achievement FIFO toast queue & top/bottom Garden HUD pills

## Completed — Sprint 11 (`GOAL-11`: Mobile-First Touch UI, Virtual Joystick & Pinch Zoom)
- [x] `KG-110` (P0) **Responsive Portrait & Landscape Viewport Engine** — Safe-area-aware (`env(safe-area-inset-*)`) `#140e18` framing, fixed `Phaser.Scale.NO_CENTER` + CSS flexbox exact 50/50 centering (eliminating double-margin drift on non-16:9 screens!), `touch-action: none`, `overscroll-behavior: none`, crisp portrait-only rotate tip
- [x] `KG-111` (P0) **Translucent Virtual Thumb Joystick (`TouchControls.ts` + `touchInput.ts`)** — Cozy walnut-brass translucent pixel stick w/ 4 cardinal pips, enlarged `32px` radius thumb hit zone, multi-touch separation, auto-hide on desktop WASD/Arrow keys, plus `TOUCH PAD: AUTO / ON / OFF` (`CẢM ỨNG`) toggle in Settings w/ additive save migration; wired in `GardenScene`, `FireflyScene` & synced `◀ / ▶` pads in `BattleScene`
- [x] `KG-112` (P1) **Two-Finger Pinch-to-Zoom & Drag-to-Pan** — Hysteresis pinch zoom (`computePinchZoomTarget` across `1×/1.5×/2×`) + single-finger damped map panning when `zoom > 1` (`computePanFocus` clamped strictly within valid bounds), cleanly yielding to joystick capture, decor drag, modals & Photo Mode
- [x] `KG-113` (P1) **Enlarged Touch Hitboxes & Contextual `PET ♥` / `NET ★` Action Pads** — Non-overlapping enlarged thumb hit zones (`CAM` `26×26`, `⚙` `24×26`, zoom `34×24`, action pills `56×30`, Battle `◀ / ▶` `28×30`) + contextual `triggerNearestInteraction()` petting closest cat or activating closest world prop
- [x] `KG-114` (P2) **Mobile Playwright Verification Matrix** — Automated `14_mobile_landscape.png` (`844×390`) & `15_mobile_portrait.png` (`390×844`) captures (`21/21` screenshots, 0 console errors) + `48/48` Vitest tests + fixed leftover maple leaf/burr square glow halos in `FireflyScene` & widened Wardrobe `HATS & ARMOR` tab

## Completed — Sprint 12 (`GOAL-12`: Bespoke Hand-Pixelled Parallax for Ch.2–Ch.5 & AI Story Cards)
- [x] `KG-120` (P0) **Ch.2 *Mossy Aqueduct* Bespoke Parallax** (`tools/generate_parallax.py` → `bg_ch2_{far,mid,road}.png`) — Seamless `mod 480` misty valley pine hills, 6 vaulted mossy stone viaduct arches draped in ivy, 3 turquoise cascading waterfalls & iron-grated cobblestone canal road (`.clearTint()`, zero tint shortcut!)
- [x] `KG-121` (P0) **Ch.3 *Sunset Harbor* Bespoke Parallax** (`bg_ch3_{far,mid,road}.png`) — Seamless `mod 480` striped headland lighthouse w/ Bayer-dithered golden beam, rigged sailing clipper ships, lit boathouses, harbor fish-crate crane & weathered barnacled pier pilings over teal waves
- [x] `KG-122` (P0) **Ch.4 *Sakura Bridge* Bespoke Parallax** (`bg_ch4_{far,mid,road}.png`) — Seamless `mod 480` misty violet peaks & 5-tier sunset pagoda, blooming 5-tone pink sakura canopies, vermilion torii gates, bamboo, stone *tōrō* lanterns, drifting petals & arched crimson bridge over kohaku koi stream
- [x] `KG-123` (P0) **Ch.5 *Golden Belfry* Bespoke Parallax** (`bg_ch5_{far,mid,road}.png`) — Seamless `mod 480` gothic cathedral spires & glowing rose-window halos, 4 giant hanging bronze bells, crimson-and-gold fish banners, ribbed golden cupolas & gilded castle parapet bricks (+ rotating biomes every 3 waves in Endless!)
- [x] `KG-124` (P1) **Ch.2, Ch.3 & Ch.4 Custom AI 16-Bit Story Cards + Boss Portraits & Banter** — 3 bespoke 16-bit cards (`story_ch{2_aqueduct,3_harbor,4_sakura}{,_hd}.png`), `boss_portraits_sheet.png` (4× `32×32` busts: *King Mudslime*, *Admiral Pinch*, *Ronin Raccoon*, *Emperor Seagull*), bilingual `CH{2,3,4}_*_BEATS` + `BOSS_BANTER_BY_CHAPTER` (`1..5`, 0 missing BMFont glyphs) & 5-button Settings Story Journal replay row!

## Completed — Sprint 13 (`GOAL-13`: Massive Garden Asset Pack — 2× Sanctuary Map & Wildlife)
- [x] `KG-130` (P0) **2× Larger Scrollable Woodland Sanctuary (`960×540` World)** — `cameraZoom.ts` (`SANCTUARY_W=960, SANCTUARY_H=540`, `GARDEN_ZONES`, `getZoneAtPoint`, `nextGardenZone`, `computeDeadzoneFollow`) + `GardenScene.ts` 4 seamless connected zones (*Mochi's Meadow*, *Blossom Orchard*, *Cottage Hill*, *Pine Cove*), grab-and-drag panning at `1×/1.5×/2×`, dynamic Zone Quick-Jump Pill (`MEADOW ▶` / `BÃI CỎ ▶`) on `uiCam`, screen-space `WeatherLayer` across all 4 zones & `window.__kittyDebug.jumpZone()`
- [x] `KG-131` (P1) **Multi-Species Tree Pack (`trees_sheet.png`, `240×64`)** — Self-contained `tools/generate_garden_pack.py` generating 5 binary-alpha shaded `48×64` trees (*Evergreen Pine*, *Silver Birch*, *Weeping Willow*, *Grand Sakura*, *Autumn Maple*, grounded at `y=60`) w/ gentle wind sway & interactive species-colored shake loot
- [x] `KG-132` (P1) **Cozy Cat Cottage, Arched Pond Bridge & Flower Archway (`structures_sheet.png`, `256×64`)** — `64×64` cat-ear dormer cottage (Day + glowing amber Lit variant w/ concentric circular glow halos, rising chimney smoke, chime SFX & `+8g` toggle), arched cedar bridge spanning the NE Koi Brook, & belled Blossom Flower Archway (`+5g` petal burst)
- [x] `KG-133` (P1) **16 New Placeable Interactive Decorations (`decor_sheet_2.png` — 24 Total!)** — *Stone Birdbath*, *Sunset Hammock*, *Matcha Tea Table*, *Frog Guardian*, *Flower Barrel*, *Glass Wind Chime*, *Catnip Planter*, *Yarn Basket*, *Patio Parasol*, *Koi Windsock*, *Snow-View Lamp* (`hasGlow`), *Porch Swing*, *Sardine Rack*, *Picnic Blanket*, *Mouse Chase Ring* & *Mini Windmill* + `flipX` persistence (`[24..936] × [36..504]` drag + right-click mirror!)
- [x] `KG-134` (P1) **Expanded Animated Woodland Wildlife (`critters_extra.png`, `64×32`)** — Trailing Yellow Baby Ducklings behind Mother Duck, scuttling Shoreline Coral Crabs (`+3g`), scurrying Red Woodland Squirrels (`+3g`) & hovering Golden Bumblebees
- [x] `KG-135` (P2) **3-Page Categorized Decor Shop & Slim Web Packager** — 5 filter pills (`ALL/COZY/NATURE/WATER/FUN`, EN & VI verified at `letterSpacing=0`), `◀ 1/3 ▶` pagination, `1:1` `flipX`-aware previews, side-by-side `FLIP`/`HIDE` buttons, hover flavor ribbon; `tools/package_itch.py` skips archival `assets/art/*_hd.png` (`6.72 MB → 1.85 MB`!)

## Planned — Sprint 14 (`GOAL-14`: Mini-Game #4 Lily Pad Hop, Pair Synergies & Rich Cat Anims)
- [ ] `KG-140` (P0) **Mini-Game #4: *Lily Pad Hop*** (`lilyHopSim.ts` + `LilyHopScene.ts`) — Pond-crossing timing arcade with drifting lotus pads, leaping koi boost pads, golden dragonfly combo pickups, wobbling sink cues, ripple/splash FX, touch-swipe & keyboard play, `S/A/B/C` ranks & persisted best score
- [ ] `KG-141` (P1) **Cat Friendship Pair Synergy Buffs** (`pairBonds.ts`) — Named duo bonuses when favorite cat pairs deploy together (*Tea & Rice Cake* `+8% HP`, *Sunset Mariners* `+10% Coins`, *Midnight Ninjas* `+8% Crit`, *Bakery Buddies* `+8% ATK`), double-heart Garden emote when loafing nearby, Battle HUD badge & Cats modal buddy card
- [ ] `KG-142` (P1) **Cat Eye-Blink, Ear-Twitch & Tail-Swish Multi-Frame Animations** — Staggered organic idle blinks, tiny ear flicks & rhythmic curled tail-swish frames across all 10 cat breeds/skins keeping equipped hats & weapons rock-steady
- [ ] `KG-143` (P2) **Cozy Cat Sleep, Stretch & Biscuit-Knead Garden States** — Autonomous cat FSM expansion: curling up to nap on cushions/blankets (`zZ` emotes), big-stretch bows, happy paw-kneading after feeding & playful butterfly chasing
- [ ] `KG-144` (P2) **Bilingual Cat Personality Bios & Reactive Idle Barks** — Short witty `EN`/`VI` speech barks reacting to weather, time of day, nearby props & pair buddies with anti-repeat cooldown pool

## Planned — Sprint 15 (`GOAL-15`: Campaign Expansion Pt.1 — Chapters 6–7, 21 Total Stages)
- [ ] `KG-150` (P0) **Chapter 6 *Volcano Forge* (Stages `6-1..6-3`) + Bespoke Parallax** — Seamless `mod 480` 4-layer volcanic caldera background (ember-lit sunset dome, magma viaducts, smithy anvil silhouettes, basalt bridge w/ rising sparks & soft `fillCircle` heat glows)
- [ ] `KG-151` (P0) **Chapter 7 *Frost Glacier* (Stages `7-1..7-3` — 21 Total!) + Bespoke Parallax** — Seamless `mod 480` 4-layer aurora twilight background (mint-violet northern lights Bayer sky, jagged crystal peaks, icebound ship mast, snow-dusted timber causeway w/ falling pixel flakes)
- [ ] `KG-152` (P1) **4 New Regular Enemies (`enemies_sheet_2.png`)** — *Ember Beetle* (armored shell), *Cinder Imp* (fast leaping spark), *Frost Puffin* (ranged chilling snowball slow) & *Glacier Walrus* (heavy knockback-resistant tank) w/ walk/attack/hit frames
- [ ] `KG-153` (P1) **2 New Unique Chapter Bosses (`bosses_sheet_2.png`)** — **Magma Tortoise *Pyroclast*** (Ch.6-3: fiery shell-slam AoE wave + armor state) & **Yeti Penguin *Lord Shiver*** (Ch.7-3: freezing gale pushback + sliding belly charge)
- [ ] `KG-154` (P2) **Ch.6–7 AI Story Comic Cards, Banter & Balance Tests** — Custom 16-bit key art cards via `image-generator` (*Volcano Forge* & *Frost Glacier*), bilingual pre-boss banter, Vitest economy/HP curve tests (Stages 1–21) & 2 boss achievements

## Planned — Sprint 16 (`GOAL-16`: Campaign Expansion Pt.2 — Chapters 8–10, 30 Total Stages + Boss Rush!)
- [ ] `KG-160` (P0) **Chapter 8 *Starlight Ruin* (Stages `8-1..8-3`) + Bespoke Parallax** — Seamless `mod 480` 4-layer astral observatory background (nebula Bayer sky, shattered marble columns, rotating brass astrolabe rings & glowing runestone bridge)
- [ ] `KG-161` (P0) **Chapter 9 *Coral Citadel* (Stages `9-1..9-3`) + Bespoke Parallax** — Seamless `mod 480` 4-layer sunken reef fortress background (teal sunbeam shafts, giant brain-coral arches, swaying sea fans & pearl domes, mosaic shell promenade)
- [ ] `KG-162` (P0) **Chapter 10 *Sky Palace* (Stages `10-1..10-3` — 30 TOTAL STAGES!) + Bespoke Parallax** — Seamless `mod 480` 4-layer golden cloud-kingdom background (radiant sunset sea of clouds, floating ivory aqueducts, windmill airships & gilded sky-temple terrace)
- [ ] `KG-163` (P1) **4 New Late-Game Enemies (15+ Types!) & 3 Unique Final Bosses (10 Bosses!)** — Enemies: *Astral Moth*, *Starlight Golem*, *Reef Lancer*, *Cloud Griffin*; Bosses: **Astral Owl *Grand Orbis*** (Ch.8-3), **Leviathan Octopus *Kraken Chef*** (Ch.9-3) & **Celestial Dragon *Aurelion Whisker*** (Ch.10-3 grand finale!)
- [ ] `KG-164` (P1) **Boss Rush Gauntlet Mode (`bossRushSim.ts`)** — Back-to-back all-10-bosses marathon (plus classic Ch.1–5 tier!) w/ intermission grilled sardine snack heals, split timer, best clear records & Golden Crown trophy achievement
- [ ] `KG-165` (P1) **6-Slot Squad Deck Editor, Elemental Badges & Ch.8–10 AI Story Cards** — Drag/toggle 6-cat loadout modal w/ 2 presets & energy curve readout, crisp `8×8` elemental weapon badges (`Sun/Tide/Blossom/Frost/Flame/Star`) + custom 16-bit AI comic cards & grand finale epilogue for Ch.8–10

## Planned — Sprint 17 (`GOAL-17`: Fishing & Wardrobe Mega-Pack + Seasonal Festivals)
- [ ] `KG-170` (P0) **3 New Cross-Section Fishing Biomes (8 Total Fishing Maps!)** — Add *Volcanic Hot Spring*, *Glacier Ice Hole* & *Coral Reef Atoll* with bespoke Bayer skies, unique horizon silhouettes, custom underwater depth ramps & ambient bubble vents / ice chunks / swaying coral fronds
- [ ] `KG-171` (P0) **24 New Collectible Fish Species (`fish_sheet_3` & `_4` — 48 TOTAL!)** — Double Fishdex (`24 → 48` species!) incl. *Lava Koi*, *Magma Eel*, *Crystal Icefish*, *Aurora Jelly*, *Clownfish*, *Manta Ray*, *Celestial Whalelet* — all w/ Golden Shiny variants, trophy crowns, witty `EN`/`VI` flavor & 4-page Fishdex
- [ ] `KG-172` (P1) **18+ New Funny Hats & Armor (`hats_sheet_3` & `_4` — 36+ TOTAL!)** — Expand Wardrobe to `36+` iconic pieces (*Nón Lá*, *Áo Dài Ribbon*, *Red Knit Scarf*, *Carved Pumpkin*, *Astro Helmet*, *Viking Horns*, *Sushi Roll*, *Frog Hoodie*, *Paper Boat*, *Teapot Lid*, *Volcano Crown*, *Snowman Top-Hat*, *Coral Tiara*, *Cloud Halo*, *Cardboard Mecha*, *Pineapple Shades*, *Shiba Ears*, *Royal Cape*)
- [ ] `KG-173` (P1) **10 New Weapons (`weapons_sheet_3.png` — 20 TOTAL!) + New Rods & Baits** — Add 10 themed weapons (*Lava Ladle*, *Icicle Lance*, *Coral Trident*, *Starlight Wand*, *Bamboo Flute*, *Mooncake Mallet*, *Baguette Sword*, *Umbrella Rapier*, *Paper Fan XL*, *Celestial Scepter*) + 3 late-game Fishing Rods & 3 Special Baits
- [ ] `KG-174` (P1) **16+ Expressive Dialogue Portraits (`portraits_sheet_2.png`)** — Multiply portraits (`9 → 16+` crisp `32×32` binary-alpha busts: Mochi moods, squad cats, Grandpa Biscuit, smug/blushing Baron Crow & all major chapter bosses) cross-checked via single-source `PORTRAIT_INDEX`
- [ ] `KG-175` (P1) **Seasonal Festivals Pack (Tết, Winter Snow Shader, Halloween, Mid-Autumn)** — *Tết* (`Hoa Đào` peach tree + lucky `Lì Xì` grass secret), *Winter* (parallax snowfall shader + breath puffs + frosty pond rim), *Spooky Night* (glowing amber/violet fog + cat wisps + jack-o'-lantern) & *Mid-Autumn* (*Mooncake Bento* + *Đèn Ông Sao* paper star lantern)
- [ ] `KG-176` (P2) **Persistent Seasonal Theme Switcher & 10-Chapter World Map** — Festival toggle (`Auto`, `Classic`, `Tết`, `Mid-Autumn`, `Spooky`, `Winter`) persisted in save state + illustrated pixel **World Map** chapter selector in `BattleScene`

## Planned — Sprint 18 (`GOAL-18`: Audio Jukebox, 60 FPS Object Pooling & Showcase Trailer)
- [ ] `KG-180` (P1) **Garden Music-Box Jukebox & Ambient Foley Mixer** — Interactive garden music-box prop/modal allowing players to spin any unlocked biome/boss BGM loop plus independent procedural foley sliders (ocean waves, campfire crackle, seagulls, night crickets, gentle rain, wind chimes) in `SoundEngine.ts`
- [ ] `KG-181` (P0) **Object Pooling & 60 FPS Heavy-Load Stress Pass** — Pool particles, rain/snow flakes, pond ripples, slash arcs, projectiles & floating popups; automated Playwright benchmark guaranteeing 60 FPS with `120+` active entities on the 2× sanctuary map & Chapter 10 battles
- [ ] `KG-182` (P2) **Discord Embedded App SDK Optional Dynamic Hook** — Lazy dynamic import hook for `@discord/embedded-app-sdk` inside `PlatformAdapter.ts` (`ready()` handshake + Activity URL proxy mapping) with graceful fallback & zero bundle bloat on web/itch builds
- [ ] `KG-183` (P2) **Tauri Steam Build & Mobile Capacitor Release Templates** — Drop-in desktop wrapper template (`packaging/steam/` `tauri.conf.json` + SteamPipe `app_build.vdf` draft w/ integer fullscreen scaling) & Capacitor safe-area touch notes in `docs/PUBLISHING.md`
- [ ] `KG-184` (P0) **Full HD Showcase Trailer GIF, v1.5.0 Regression & Evolve `GOAL-19+`** — Multi-biome 120-frame crisp nearest-neighbor `ffmpeg` trailer GIF highlighting zoom, deep world objects, mobile controls, 10 bespoke biomes, 8 fishing maps & Boss Rush; full `EN`/`VI` audit + legacy save migration (`v0.1`→`v1.5`) @ 0 errors, then evolve `GOAL-19+` toward `v2.0.0`
