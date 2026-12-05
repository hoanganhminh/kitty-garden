# 🐱 Kitty Garden: Whiskers & Waves

> A cozy, charming, subtly hilarious **2D pixel-art single-player game** blending **woodland cat sanctuary raising**, **sunset cross-section fishing**, **cozy mini-games**, and **Battle-Cats-style tactical lane combat** — built end-to-end by an autonomous Agile Scrum multi-agent studio (`v0.18.0`).

![Kitty Garden Gameplay Showcase](./docs/showcase/gameplay_preview.gif)

---

## 🎮 Live Gameplay Gallery

| Cozy Woodland Garden (Tall Grass + Pond + Decor) | Moonlit Lagoon Fishing (40 Species + GLSL Water) |
| :---: | :---: |
| ![Cozy Garden](./docs/showcase/garden.png) | ![Moonlit Lagoon](./docs/showcase/fishing_lagoon.png) |
| **Castle Road Finale (5 Bosses + Sardine Cannon)** | **Mini-Game #3: Grandpa Biscuit's Fish Grill** |
| ![Castle Battle Finale](./docs/showcase/battle_finale.png) | ![Fish Grill](./docs/showcase/fish_grill.png) |
| **Mini-Game #2: Dusk Firefly & Leaf Catcher** | **Campaign Ending: The Grand Sardine Feast** |
| ![Firefly Catcher](./docs/showcase/firefly_minigame.png) | ![Ending Feast](./docs/showcase/ending_feast.png) |
| **Vietnamese Tết Season (Nón Lá + Lì Xì Fan)** | **Glacier Fjord Aurora Fishing (8 Waters)** |
| ![Tet Garden](./docs/showcase/garden_tet.png) | ![Glacier Fjord](./docs/showcase/fishing_glacier.png) |
| **Mini-Game #4: Lily Pad Hop (7 Lanes)** | **Ch.10 Finale: Aurelion Whisker (30 Stages)** |
| ![Lily Pad Hop](./docs/showcase/lily_hop.png) | ![Sky Palace](./docs/showcase/sky_palace.png) |

---

## ✨ Feature Highlights (`v0.18.0` — Sprints 0–18 Complete • `9.4–9.8/10` Visual Audits)

- **🌿 Cozy Woodland Garden (Top-Down 2.5D)**
  - **Interactive Y-Sorted Tall Grass** (`Hooke's law` spring physics, dynamic weather wind scaling, trample recovery, leaf puffs, rustle SFX) hiding **twinkling tall-grass secrets** (Fish Coins, Shiny Beetles, mood-filling Catnip).
  - **Multi-Layer Reflective Koi Pond** with recessed earthen shore, stepped teal depths, scanline-shifted sky/canopy reflections, bobbing lily pads & blooming pink lotus, swaying cattails, raindrop ripple hits & **leaping koi / golden sardines**.
  - **🗺️ 2× Scrollable 4-Zone Woodland Sanctuary (`960×540` World)**: Explore *Mochi's Meadow & Pond*, *Blossom Orchard* (Koi Brook, Arched Wooden Bridge & Flower Archway), *Cottage Hill* (glowing cat-ear **Cozy Cat Cottage** w/ chimney smoke & toggleable warm amber windows), and *Whispering Pines & Tide Cove* (campfire, trailing baby ducklings & coral crabs) — complete with **5 multi-species wind-swaying trees** (*Pine*, *Birch*, *Willow*, *Sakura*, *Maple*), grab-and-drag pan at `1×/1.5×/2×`, and a bottom-right **Zone Quick-Jump Pill**.
  - **🪑 24 Drag-and-Drop Interactive Decorations + `FLIP` Mirroring**: Categorized 3-page Decor Shop (`ALL / COZY / NATURE / WATER / FUN`) featuring 8 classic + 16 brand-new props (*Stone Birdbath*, *Sunset Hammock*, *Matcha Tea Table*, *Frog Guardian*, *Catnip Planter*, *Koi Windsock*, *Snow-View Lamp*, *Porch Swing*, *Sardine Rack*, *Picnic Blanket*, *Mouse Chase Ring*, *Mini Windmill*...) draggable anywhere across `960×540`, right-click/button **`flipX` mirroring**, plus autonomous **Cat-Decor Interaction AI** & **6 emote bubbles**.
  - **Dynamic Weather & Lighting**: `Clear` (sunbeams), `Breeze` (oak leaves + wind wisps), `Petals` (sakura drift), `Drizzle` (slanted pixel rain + pond ripples + looping filtered rain noise) × `Day` / `Sunset` / `Night` / `Auto` moods + **WebGL GLSL PostFX** (`CozyAtmospherePostFX`, graceful Canvas fallback).
  - **📸 Polaroid Photo Mode (`[P]` / `CAM`) & Crisp Camera Zoom (`1× / 1.5× / 2×`)**: Hide HUD (and suppress toasts/hints) to export a spotless warm Polaroid PNG snapshot, or zoom into your sanctuary with mouse wheel, `Z`/`+`/`-`, 2-finger pinch, or the bottom-right zoom pill while HUD & modals stay locked `1:1` on a dedicated `uiCam`.
  - **🪵 Deep Interactive World Objects & Living Wildlife**: Shake Oak & Pine trees for leaves/coins, flush fluttering butterflies from bushes, toss wishes in the Wishing Well, read rotating `EN`/`VI` postcards from the Cat-Ear Mailbox, forage the Mushroom Ring & Fallen Log, toggle Lantern glow, peek into the Cardboard Fort, and tap the lily-pad frog & swimming pond duckling!

- **🎣 Multi-Biome Cross-Section Fishing Mini-Game**
  - **8 Unlockable Waters** with bespoke `1×1` ordered **4×4 Bayer-dithered skies** & horizon silhouettes (*Sunset Cove*, *Willow Pond*, *Sakura Brook*, *Moonlit Lagoon*, *Castle Moat*).
  - **Craig Reynolds Boids** flocks of silhouette birds overhead & underwater fish schools reacting to your lure + custom **`FishingWaterPostFX`** GLSL underwater shimmer & caustic shader rendered behind a **separate un-shaded crisp UI camera**.
  - **40 Collectible Pixel Fish Species** (`fish_sheet` + `fish_sheet_2`), **Golden Shiny variants** (`2.2×` coins / `1.6×` XP), **Trophy Size Crowns** (`S` / `M` / `L` / `👑KING`), **Sunken Treasure Chests**, and an in-scene **Tackle Shop** (**5 Fishing Rods** w/ dyed shafts + **4 Baits**).

- **✨ Mini-Game #2: Dusk Firefly & Leaf Catcher**
  - Cozy 30-second twilight clearing arcade: catch glowing golden fireflies, rare flapping cyan Moon-Moths & maple leaves while dodging spiky pine burrs, chaining combos for Rank `S` / `A` / `B` / `C` rewards & saved high scores.

- **🐸 Mini-Game #4: Lily Pad Hop (`HOP`)**
  - Recessed 7-lane koi-pond crossing arcade with drifting emerald lily pads, blooming pink lotus bonuses, sinking wobbling pads, `koi_boost` `+2`-lane vaults, golden dragonfly combos, touch-swipe & mobile D-pad, `S/A/B/C` ranks & persisted high score!

- **🔥 Mini-Game #3: Grandpa Biscuit's Fish Grill**
  - Warm izakaya hibachi shack with sunset shoji window, glowing charcoal embers, sizzling parabolic fish flips, Grandpa Biscuit commentary & 3-round rhythm bar — cook caught fish (or free Practice Sardines) into **4 Gourmet Battle Bentos** (`+ATK`, `+HP`, `+CRIT`, `+COINS`) applied directly inside `BattleScene`!

- **⚔️ Castle Road Tactical Lane Combat (10 Chapters / 30 Stages + Boss Rush + Endless)**
  - **10 Bespoke Hand-Pixelled Seamless Parallax Biomes** (*Sunset Gate*, *Mossy Aqueduct* w/ waterfalls, *Sunset Harbor* w/ lighthouse & tall ships, *Sakura Bridge* w/ torii, pagoda & koi, *Golden Belfry* w/ bronze bells & cathedral rose windows — zero tint shortcuts, rotating every 3 waves in Endless!).
  - **10 Animated Chapter Bosses**: *Baron Crow*, *King Mudslime* (splits on death!), *Admiral Pinch Crab*, *Ronin Raccoon*, and Final Boss *Emperor Seagull*.
  - Directly pilot **Hero Captain Mochi** (`A/D` or Mobile Touch `◀ / ▶`, `SPACE` slash, `K` Plume Dash) or toggle **AUTO-BATTLE**, deploy customized squad cats, upgrade Worker Energy, and unleash the **Giant Sardine Splash Cat Cannon (`[C]`)**!
  - **Endless Sunset Survival (`∞ WAVE`)** scaling mode with rotating bosses every 3 waves & saved best wave record.

- **👑 Customization, Story, Audio & Portability**
  - **10 Cat Breeds/Skins** (w/ **6 Pair Synergy Duo Buffs**, organic eye-blinks/stretches/naps & reactive bilingual `EN`/`VI` idle barks!), **32 Funny Hats & Armor (incl. Vietnamese Tết Pack: Nón Lá, Khăn Đóng, Đào Mai, Đèn Ông Sao!)** (*Knight Helm*, *Chef Toque*, *Samurai Kabuto*, *Melon Helmet*, *Toadstool Cap*, *Bumble Hood*, *Cardboard Box*, *Astro Dome*, *Sardine Crown*...), **16 Weapons** (*Tiny Sword*, *Grill Spatula*, *Stale Baguette*, *Mega Fishbone*, *Sakura Fan*, *Golden Katana*, *Giant Spoon*...), **8 Aura Step Trails**.
  - **11 Custom 16-bit Key Art Story Cards** (Title Hero, Prologue, Ch.2 *Mossy Aqueduct*, Ch.3 *Sunset Harbor*, Ch.4 *Sakura Bridge*, Grand Sardine Feast Finale — replayable anytime in Settings!) + **18 expressive `32×32` dialogue portraits** (8 heroes/NPCs + **Crowned Mochi** + **4 bespoke Chapter Boss busts!**) + **36 Achievements** + **Daily Cozy Quests** board + full **English / Vietnamese (`EN` / `VI`)** localization + **JSON Save Export & Import**.
  - **Procedural Web Audio Synth** (`SoundEngine.ts`): **8-track Cozy Music Jukebox** (*Meadow, Sunset Cove, Castle March, Crow Fanfare, Sakura Twilight, Aurora Box, Forge Beat, Tết Chimes* + `AUTO` mode) + **5-channel Ambient Foley Mixer** (*Waves, Campfire, Rain, Crickets, Breeze*) & custom SFX — 100% Web Audio zero-MP3!
  - **🔤 Custom Crisp Pixel Bitmap Fonts (`EN` + Full Vietnamese) & 9-Slice Walnut/Brass UI**: Hand-pixelled proportional binary-alpha BMFont atlases (`254` glyphs incl. all `134` canonical Vietnamese accented letters, integer `1:1` locked) framed in walnut-brass, cream parchment & twilight-gold 9-slice RPG panels across every scene.
  - **📱 Mobile-First Touch UI & Responsive Safe-Area Scaling**: Translucent virtual thumb joystick + contextual `PET ♥` / `NET ★` action pills, 2-finger pinch-to-zoom (`1×/1.5×/2×`) with hysteresis, 1-finger clamped camera pan when zoomed, enlarged thumb hitboxes, exact 50/50 centering inside `env(safe-area-inset-*)`, auto-hide on desktop keyboards & `TOUCH PAD: AUTO/ON/OFF` toggle in Settings.
  - **Multi-Platform Ready**: `480×270` integer pixel scaling (`pixelArt: true`), GitHub Pages CI (`.github/workflows/deploy.yml`), itch.io HTML5 packager (`npm run package:itch`), and `PlatformAdapter.ts` for Web, **Discord Activities**, **Steam**, and **Mobile** (see [docs/PUBLISHING.md](./docs/PUBLISHING.md)).

---

## 🚀 Quick Start

```powershell
npm install
npm run dev
```

Open `http://localhost:5173` in your browser!

### Scripts (Windows PowerShell)
| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite dev server with HMR |
| `npm run build` | TypeScript strict check + production bundle to `dist/` |
| `npm run typecheck` | Strict TypeScript validation (`tsc --noEmit`) |
| `npm test` | Run Vitest pure-simulation unit test suite (`82` tests incl. BMFont, 4-zone world & decor) |
| `npm run assets:generate` | Regenerate all pixel sheets, parallax worlds, garden pack & 3 BMFont atlases (`71` PNGs) |
| `npm run verify:visual` | Run Playwright headless **46-scene** matrix (4 sanctuary zones, 5 biomes, `2×` zoom, `VI` & mobile!) |
| `npm run package:itch` | Build slim upload-ready itch.io HTML5 `.zip` (`3.26 MB`, skipping archival `*_hd.png`) |
| `npm run record:showcase` | Record animated `ffmpeg` gameplay GIF & export `docs/showcase/` stills |

---

## 🤖 Autonomous Multi-Agent Agile Scrum Studio
- Studio Constitution: [`AGENTS.md`](./AGENTS.md) • Roles (`po-agent`, `art-agent`, `dev-agent`, `qa-agent`, `scrum-master`): [`.agents/agents/ROLES.md`](./.agents/agents/ROLES.md)
- Installed Skills: **20** Apache-2.0 skills (`awesome-gamedev-agent-skills`) + **2** custom skills (`spritecook-pixel-fx`, `kitty-scrum-loop`) under [`.agents/skills/`](./.agents/skills/)
- Live Agile Scrum Tracker: [`scrum/BACKLOG.md`](./scrum/BACKLOG.md) • [`scrum/GOALS.json`](./scrum/GOALS.json) • [`scrum/SPRINT_LOG.md`](./scrum/SPRINT_LOG.md) • [`scrum/RETROSPECTIVE.md`](./scrum/RETROSPECTIVE.md)
- Design & Publishing Docs: [`docs/GDD.md`](./docs/GDD.md) • [`docs/STORY_BIBLE.md`](./docs/STORY_BIBLE.md) • [`docs/ART_STYLE_GUIDE.md`](./docs/ART_STYLE_GUIDE.md) • [`docs/PUBLISHING.md`](./docs/PUBLISHING.md)
- Third-Party Attributions: [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)
