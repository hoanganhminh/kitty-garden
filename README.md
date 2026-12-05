# 🐱 Kitty Garden: Whiskers & Waves

> A cozy, charming, subtly hilarious **2D pixel-art single-player game** blending **woodland cat sanctuary raising**, **sunset cross-section fishing**, **cozy mini-games**, and **Battle-Cats-style tactical lane combat** — built end-to-end by an autonomous Agile Scrum multi-agent studio (`v0.12.0`).

![Kitty Garden Gameplay Showcase](./docs/showcase/gameplay_preview.gif)

---

## 🎮 Live Gameplay Gallery

| Cozy Woodland Garden (Tall Grass + Pond + Decor) | Moonlit Lagoon Fishing (24 Species + GLSL Water) |
| :---: | :---: |
| ![Cozy Garden](./docs/showcase/garden.png) | ![Moonlit Lagoon](./docs/showcase/fishing_lagoon.png) |
| **Castle Road Finale (5 Bosses + Sardine Cannon)** | **Mini-Game #3: Grandpa Biscuit's Fish Grill** |
| ![Castle Battle Finale](./docs/showcase/battle_finale.png) | ![Fish Grill](./docs/showcase/fish_grill.png) |
| **Mini-Game #2: Dusk Firefly & Leaf Catcher** | **Campaign Ending: The Grand Sardine Feast** |
| ![Firefly Catcher](./docs/showcase/firefly_minigame.png) | ![Ending Feast](./docs/showcase/ending_feast.png) |

---

## ✨ Feature Highlights (`v0.12.0` — Sprints 0–12 Complete • `9.6/10` Dual Audit)

- **🌿 Cozy Woodland Garden (Top-Down 2.5D)**
  - **Interactive Y-Sorted Tall Grass** (`Hooke's law` spring physics, dynamic weather wind scaling, trample recovery, leaf puffs, rustle SFX) hiding **twinkling tall-grass secrets** (Fish Coins, Shiny Beetles, mood-filling Catnip).
  - **Multi-Layer Reflective Koi Pond** with recessed earthen shore, stepped teal depths, scanline-shifted sky/canopy reflections, bobbing lily pads & blooming pink lotus, swaying cattails, raindrop ripple hits & **leaping koi / golden sardines**.
  - **8 Drag-and-Drop Garden Decorations** (*Velvet Cushion*, *Cozy Lantern*, *Sardine Shrine*, *Campfire* w/ rising embers, *Sisal Scratcher*, *Sunset Bench*, *Sakura Tree* w/ falling petals, *Cardboard Box Fort*) + autonomous **Cat-Decor Interaction AI** & **6 expressive emote speech bubbles**.
  - **Dynamic Weather & Lighting**: `Clear` (sunbeams), `Breeze` (oak leaves + wind wisps), `Petals` (sakura drift), `Drizzle` (slanted pixel rain + pond ripples + looping filtered rain noise) × `Day` / `Sunset` / `Night` / `Auto` moods + **WebGL GLSL PostFX** (`CozyAtmospherePostFX`, graceful Canvas fallback).
  - **📸 Polaroid Photo Mode (`[P]` / `CAM`) & Crisp Camera Zoom (`1× / 1.5× / 2×`)**: Hide HUD (and suppress toasts/hints) to export a spotless warm Polaroid PNG snapshot, or zoom into your sanctuary with mouse wheel, `Z`/`+`/`-`, 2-finger pinch, or the bottom-right zoom pill while HUD & modals stay locked `1:1` on a dedicated `uiCam`.
  - **🪵 Deep Interactive World Objects & Living Wildlife**: Shake Oak & Pine trees for leaves/coins, flush fluttering butterflies from bushes, toss wishes in the Wishing Well, read rotating `EN`/`VI` postcards from the Cat-Ear Mailbox, forage the Mushroom Ring & Fallen Log, toggle Lantern glow, peek into the Cardboard Fort, and tap the lily-pad frog & swimming pond duckling!

- **🎣 Multi-Biome Cross-Section Fishing Mini-Game**
  - **5 Unlockable Waters** with bespoke `1×1` ordered **4×4 Bayer-dithered skies** & horizon silhouettes (*Sunset Cove*, *Willow Pond*, *Sakura Brook*, *Moonlit Lagoon*, *Castle Moat*).
  - **Craig Reynolds Boids** flocks of silhouette birds overhead & underwater fish schools reacting to your lure + custom **`FishingWaterPostFX`** GLSL underwater shimmer & caustic shader rendered behind a **separate un-shaded crisp UI camera**.
  - **24 Collectible Pixel Fish Species** (`fish_sheet` + `fish_sheet_2`), **Golden Shiny variants** (`2.2×` coins / `1.6×` XP), **Trophy Size Crowns** (`S` / `M` / `L` / `👑KING`), **Sunken Treasure Chests**, and an in-scene **Tackle Shop** (**5 Fishing Rods** w/ dyed shafts + **4 Baits**).

- **✨ Mini-Game #2: Dusk Firefly & Leaf Catcher**
  - Cozy 30-second twilight clearing arcade: catch glowing golden fireflies, rare flapping cyan Moon-Moths & maple leaves while dodging spiky pine burrs, chaining combos for Rank `S` / `A` / `B` / `C` rewards & saved high scores.

- **🔥 Mini-Game #3: Grandpa Biscuit's Fish Grill**
  - Warm izakaya hibachi shack with sunset shoji window, glowing charcoal embers, sizzling parabolic fish flips, Grandpa Biscuit commentary & 3-round rhythm bar — cook caught fish (or free Practice Sardines) into **4 Gourmet Battle Bentos** (`+ATK`, `+HP`, `+CRIT`, `+COINS`) applied directly inside `BattleScene`!

- **⚔️ Castle Road Tactical Lane Combat (5 Chapters / 15 Stages + Endless)**
  - **5 Bespoke Hand-Pixelled Seamless Parallax Biomes** (*Sunset Gate*, *Mossy Aqueduct* w/ waterfalls, *Sunset Harbor* w/ lighthouse & tall ships, *Sakura Bridge* w/ torii, pagoda & koi, *Golden Belfry* w/ bronze bells & cathedral rose windows — zero tint shortcuts, rotating every 3 waves in Endless!).
  - **5 Animated Chapter Bosses**: *Baron Crow*, *King Mudslime* (splits on death!), *Admiral Pinch Crab*, *Ronin Raccoon*, and Final Boss *Emperor Seagull*.
  - Directly pilot **Hero Captain Mochi** (`A/D` or Mobile Touch `◀ / ▶`, `SPACE` slash, `K` Plume Dash) or toggle **AUTO-BATTLE**, deploy customized squad cats, upgrade Worker Energy, and unleash the **Giant Sardine Splash Cat Cannon (`[C]`)**!
  - **Endless Sunset Survival (`∞ WAVE`)** scaling mode with rotating bosses every 3 waves & saved best wave record.

- **👑 Customization, Story, Audio & Portability**
  - **10 Cat Breeds/Skins**, **18 Funny Hats & Armor** (*Knight Helm*, *Chef Toque*, *Samurai Kabuto*, *Melon Helmet*, *Toadstool Cap*, *Bumble Hood*, *Cardboard Box*, *Astro Dome*, *Sardine Crown*...), **10 Weapons** (*Tiny Sword*, *Grill Spatula*, *Stale Baguette*, *Mega Fishbone*, *Sakura Fan*, *Golden Katana*, *Giant Spoon*...), **8 Aura Step Trails**.
  - **6 Custom 16-bit Key Art Story Cards** (Title Hero, Prologue, Ch.2 *Mossy Aqueduct*, Ch.3 *Sunset Harbor*, Ch.4 *Sakura Bridge*, Grand Sardine Feast Finale — replayable anytime in Settings!) + **13 expressive `32×32` dialogue portraits** (8 heroes/NPCs + **Crowned Mochi** + **4 bespoke Chapter Boss busts!**) + **25 Achievements** + **Daily Cozy Quests** board + full **English / Vietnamese (`EN` / `VI`)** localization + **JSON Save Export & Import**.
  - **Procedural Web Audio Synth** (`SoundEngine.ts`): 4 pentatonic BGM loops with dynamic **Boss Phase percussion**, looping rain ambience & custom SFX.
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
| `npm test` | Run Vitest pure-simulation unit test suite (`51` tests incl. glyphs, touch & asset checks) |
| `npm run assets:generate` | Regenerate all pixel sheets, bespoke parallax worlds & 3 BMFont atlases (`67` total PNGs) |
| `npm run verify:visual` | Run Playwright headless 25-scene matrix (all 5 biomes, `2×` zoom, live `VI` & mobile!) |
| `npm run package:itch` | Build upload-ready itch.io HTML5 `.zip` archive in `artifacts/releases/` |
| `npm run record:showcase` | Record animated `ffmpeg` gameplay GIF & export `docs/showcase/` stills |

---

## 🤖 Autonomous Multi-Agent Agile Scrum Studio
- Studio Constitution: [`AGENTS.md`](./AGENTS.md) • Roles (`po-agent`, `art-agent`, `dev-agent`, `qa-agent`, `scrum-master`): [`.agents/agents/ROLES.md`](./.agents/agents/ROLES.md)
- Installed Skills: **20** Apache-2.0 skills (`awesome-gamedev-agent-skills`) + **2** custom skills (`spritecook-pixel-fx`, `kitty-scrum-loop`) under [`.agents/skills/`](./.agents/skills/)
- Live Agile Scrum Tracker: [`scrum/BACKLOG.md`](./scrum/BACKLOG.md) • [`scrum/GOALS.json`](./scrum/GOALS.json) • [`scrum/SPRINT_LOG.md`](./scrum/SPRINT_LOG.md) • [`scrum/RETROSPECTIVE.md`](./scrum/RETROSPECTIVE.md)
- Design & Publishing Docs: [`docs/GDD.md`](./docs/GDD.md) • [`docs/STORY_BIBLE.md`](./docs/STORY_BIBLE.md) • [`docs/ART_STYLE_GUIDE.md`](./docs/ART_STYLE_GUIDE.md) • [`docs/PUBLISHING.md`](./docs/PUBLISHING.md)
- Third-Party Attributions: [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)
