# 🐱 Kitty Garden: Whiskers & Waves (`v2.0.0`)

> A cozy, charming, subtly hilarious **2D pixel-art single-player game** blending **woodland cat sanctuary raising**, **enterable cottage decorating**, **underground crystal mining**, **sunset cross-section fishing**, **6 cozy mini-games**, **mobile portrait handheld play**, and **30-stage tactical lane combat** — built end-to-end by an autonomous Agile Scrum multi-agent studio (**Sprints 0–25 • `GOAL-00`..`GOAL-24` Complete • `9.9–10.0/10` Visual Audits**).

![Kitty Garden Gameplay Showcase](./docs/showcase/gameplay_preview.gif)

---

## 🎮 Live Gameplay Gallery (`v2.0.0 — Grand Cozy Edition`)

| Cozy Woodland Garden (Tall Grass + Koi Pond + Origami Boat) | True Mobile Portrait Handheld Mode (`390×844` Zero Black Void!) |
| :---: | :---: |
| ![Cozy Garden](./docs/showcase/garden.png) | ![Mobile Portrait](./docs/showcase/mobile_portrait.png) |
| **Interactive 3-Tab World Map (Sanctuary / Campaign / Fishing)** | **Cozy Cat Cottage Interior Decorator (12 Props + Live Bay Window)** |
| ![World Map](./docs/showcase/world_map.png) | ![Cat Cottage](./docs/showcase/cottage.png) |
| **Crystal Cavern Expedition (Parallax + 12 Museum Relics)** | **Evening Lantern Night Festival & Living `16×16` Kittens** |
| ![Crystal Cavern](./docs/showcase/cavern.png) | ![Lantern Festival](./docs/showcase/festival_lantern.png) |
| **Mini-Game #5A: Paper Boat Regatta (4 Origami Hulls)** | **Mini-Game #5B: Zen Bonsai Trim (4 Seasonal Species)** |
| ![Paper Boat Regatta](./docs/showcase/regatta.png) | ![Zen Bonsai Trim](./docs/showcase/bonsai.png) |
| **Kitten Nursery & Coat Pattern Genetics (6 Coats × 8 Traits)** | **Photo Studio 2.0 (16 Stickers + 5 Frames + 4 Filters + Album)** |
| ![Kitten Nursery](./docs/showcase/nursery.png) | ![Photo Studio 2.0](./docs/showcase/photo_studio.png) |
| **Vietnamese Tết Season (Nón Lá + Lì Xì Fan + Hanging Lanterns)** | **Ch.10 Finale: Aurelion Whisker (30 Stages + 10 Bosses)** |
| ![Tet Garden](./docs/showcase/garden_tet.png) | ![Sky Palace](./docs/showcase/sky_palace.png) |

---

## ✨ Feature Highlights (`v2.0.0` — 13 Playable Scenes • 100 Unit Tests • 67 Verified Screenshots)

- **📱 True Mobile Portrait Handheld Mode (`PortraitDeck.ts` + `viewportLayout.ts` + `mobileBridge.ts`)**
  - Full-height responsive console layout for vertical phones (`390×844`, `412×915`, `360×780`, `375×667`) — eliminates letterbox voids with a walnut-brass header strip (`FIT/ZOOM | MAP | MENU`), crisp nearest-neighbor zoomed hero/bobber tracking (auto-`FIT` when modals/maps open, synced `displayScale` touch accuracy), and **scene-adaptive touch console decks** across Garden, Cottage, Cavern, Regatta, Bonsai, Battle, Fishing, Lily Hop, Grill & Firefly!
  - **Decluttered Cozy HUD & Symmetric `KITTY MENU` Hub** (`4×2` Play + `4×2` Sanctuary + `6`-button footer + `ARENA ★` button) + **Live `64×36` Corner Minimap** + **3-Tab Interactive World Map** (Sanctuary click-warp, 10-Chapter/30-Stage Campaign Atlas, 8-Biome Fishing Atlas).

- **🌿 4-Zone Woodland Sanctuary (`960×540`), Kittens & Evening Festivals**
  - Hooke's-law **Y-sorted interactive tall grass**, multi-layer **reflective Koi Pond** (with floating clickable **Origami Paper Boat**!), diagonal golden **sunbeams**, **5 seasonal themes** (*Summer, Spring, Autumn, Winter, Tết ★*), **24 draggable/flippable outdoor decor props**, deep interactive world objects, and living critters.
  - **🐾 Kitten Nursery & Coat Genetics (`NurseryModal.ts`)**: Adopt up to **6 miniature `16×16` kittens** across 6 coats (*Tuxedo, Calico, Mackerel Tabby, Spotted Cream, Toasted Tip, Starry Ginger*) w/ pair-bond genetics, 8 stackable traits, ceramic milk-bowl care, and autonomous mentor-following AI outdoors & inside the Cottage!
  - **🏮 Rotating Evening Sanctuary Festivals**: Host *Lantern Night* (8 clickable rising Kongming sky lanterns + warm catenary string lights), *Sakura Picnic* (gingham blossom mat + petal drifts), and *Harvest Moon* (shimmering pond moon reflection + dango stand)!

- **🏡 Enterable Cozy Cat Cottage Interior (`CottageScene.ts`)**
  - Click the glowing cottage on Cottage Hill to decorate a warm timber-framed cutaway room: **5 wallpapers**, **4 wood/tatami/slate floorings**, **5 woven rugs**, **12 interactive `48×48` furniture props** (drag-and-drop + `flipX`, live crackling fireplace flames, swimming aquarium koi, steaming kettle, kumiko lamp glow!), a **live outdoor weather bay window**, autonomous loafing/perching cats, indoor kittens, and a cedar shelf showcasing up to **3 trimmed Zen Bonsai pots**!

- **💎 Crystal Cavern Expedition & Relic Mining (`CavernScene.ts`)**
  - Enter via the glowing Pine Cove cave arch into a **seamless `mod 480` gothic crystal cathedral** with concentric headlamp lighting, timing-ring pickaxe swings, **4 ore tiers** (*Ice Quartz, Moss Jade, Amethyst, Star-Gold*), **Lucky Geodes**, healing **Crystal Springs (`+15⚡`)**, waving **Sleepy Mole** & shy **Cave Frog** cameos, **4 upgradeable pickaxes**, and **12 collectible Museum Relics** granting stackable passive perks!

- **🎣 Fishing & 5 Additional Cozy Mini-Games**
  - **Sunset Cross-Section Fishing**: **8 waters**, **40 fish species**, Golden Shinies, Trophy Crowns, Sunken Chests, Craig Reynolds Boids birds/fish, GLSL `FishingWaterPostFX`, **5 Rods + 4 Baits**.
  - **⛵ Paper Boat Regatta (`RegattaScene.ts`)**: Race 4 origami boat hulls (*Newsprint, Sakura Washi, Sardine Wrap, Golden Foil*) vs *Quackers* & *Ribbit* down the Blossom Orchard koi brook!
  - **🎋 Zen Bonsai Trim (`BonsaiScene.ts`)**: Serene shoji-screen veranda pruning & misting across 4 seasonal species (*Sakura Cloud, Autumn Maple, Jade Zen Pine, Golden Hoa Mai*).
  - **🐸 Lily Pad Hop** • **🔥 Grandpa Biscuit's Fish Grill (Battle Bentos)** • **✨ Dusk Firefly & Leaf Catcher**.

- **⚔️ Castle Road Tactical Lane Combat, Boss Rush & Weekly Challenge Arena**
  - **10 bespoke hand-pixelled seamless parallax biomes** (**30 stages / 10 unique bosses**), **6-Slot Squad Deck**, **Boss Rush Gauntlet**, **Endless Survival (`∞ WAVE`)**, and **ISO-Week Seeded Weekly Challenge Arena** (`6` rotating modifiers, Bronze/Silver/Gold/Crown medals!).
  - **⭐ Mastery Prestige, Codex Crowns, Gamepad API & Accessibility**: `0..5★` Prestige Stars, **5 golden 100% Codex Crowns**, **6 switchable EN/VI Captain Titles**, plug-and-play **HTML5 Gamepad API** (`gamepadInput.ts`), and **High-Contrast / Calm Motion / Pattern Bar** toggles.

- **📸 Photo Studio 2.0 & Persistent Scrapbook Album (`PhotoStudio.ts`)**
  - **16 draggable/flippable `24×24` pixel stickers**, **5 vintage/cozy frames**, **4 live color-grade filters**, bilingual captions, spotless PNG snapshot export & a persistent **12-photo Corkboard Scrapbook Album** with `PIN ★` protection across both Garden & Cottage!

- **🎵 Procedural Web Audio, Crisp EN+VI Bitmap Fonts & Multi-Platform Portability**
  - **8-track Cozy Music Jukebox** + **5-channel Ambient Foley Mixer** + rich procedural SFX (zero external MP3 bloat).
  - **254-glyph binary-alpha BMFont atlases** (full ASCII + all `134` canonical Vietnamese accented letters, `0` missing glyphs enforced by Vitest!).
  - **48 Achievements** • **Daily Cozy Quests** • **JSON Save Export/Import** • Slim **`~3.6 MB`** itch.io web zip • Discord Activities dynamic SDK hook • Steam Tauri v2 & SteamPipe templates in [`packaging/steam/`](./packaging/steam/).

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
| `npm run build` | TypeScript strict check + production bundle to `dist/` (`0` circular chunks!) |
| `npm run typecheck` | Strict TypeScript validation (`tsc --noEmit`) |
| `npm test` | Run Vitest pure-simulation unit test suite (**100 tests**, EN/VI BMFont guard) |
| `npm run assets:generate` | Regenerate all deterministic Python Pillow+NumPy pixel sheets & parallax worlds |
| `npm run verify:visual` | Run Playwright headless **67-screenshot** matrix (desktop, zoom, VI, mobile portrait/landscape, all scenes!) |
| `npm run package:itch` | Build slim upload-ready itch.io HTML5 `.zip` (skips archival `*_hd.png` masters) |
| `npm run record:showcase` | Record animated `ffmpeg` gameplay GIF & export `docs/showcase/` stills |

---

## 🤖 Autonomous Multi-Agent Agile Scrum Studio
- Studio Constitution: [`AGENTS.md`](./AGENTS.md) • Roles: [`.agents/agents/ROLES.md`](./.agents/agents/ROLES.md)
- Live Agile Scrum Tracker: [`scrum/BACKLOG.md`](./scrum/BACKLOG.md) • [`scrum/GOALS.json`](./scrum/GOALS.json) • [`scrum/SPRINT_LOG.md`](./scrum/SPRINT_LOG.md) • [`scrum/RETROSPECTIVE.md`](./scrum/RETROSPECTIVE.md)
- Publishing & Store Checklist: [`docs/PUBLISHING.md`](./docs/PUBLISHING.md) • [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)
