# 🐱 Kitty Garden: Whiskers & Waves

> A cozy, charming, subtly hilarious **2D pixel-art single-player game** blending **cat sanctuary raising**, **sunset cross-section fishing**, and **Battle-Cats-style tactical lane combat** — built by an autonomous Agile Scrum multi-agent studio.

![Kitty Garden Hero](./public/assets/art/title_hero_hd.png)

## ✨ Features (Sprint 1 Vertical Slice)
- **🌿 Cozy Woodland Garden (Top-Down 2.5D)**
  - **Interactive Y-Sorted Tall Grass** with Hooke's law spring physics, ambient wind waves, trample recovery, flying leaf particles & rustle SFX.
  - **Multi-Layer Reflective Koi Pond** with recessed earthen shore, stepped teal depths, scanline-warped sky & canopy reflections, bobbing lily pads (plus blooming lotus!), swaying cattails, swimming koi shadows & expanding pixel ripples.
  - **Living Atmosphere**: Day / Golden Sunset / Starlight Night sky moods, drifting leaves, glowing fireflies.
  - **Raise & Bond**: Control Hero **Mochi** (`WASD` / Arrows / Click), watch companion cats roam & nap (`zZz`), click any cat to **pet** (squash-stretch purr, hearts, bond XP, coin tips) and **feed** caught fish to level up.
- **🎣 Sunset Cross-Section Fishing Mini-Game**
  - **4×4 Ordered Bayer-Dithered Skies** + horizon silhouettes across **3 unlockable waters** (*Sunset Cove*, *Willow Pond*, *Sakura Brook*).
  - **Craig Reynolds Boids** flocks of pixel silhouette birds overhead & curious underwater fish schools reacting to your lure.
  - Layered sinusoidal pixel waves with foam crests, swaying seaweed/kelp silhouettes, parabolic cast arc, and tactile **Tension Reel Mini-Game**.
  - **12 Collectible Fish Species** (Common → Legendary *Golden Sardine*) tracked in the **Fishdex** with record weights.
- **⚔️ Castle Road Tactical Lane Combat**
  - Multi-layer **parallax medieval sunset castle** (`clouds`, `castle spires`, `timber town roofs & red banners`, `grassy brick rampart`).
  - Deploy customized squad cats wearing their **actual equipped hats, armor, weapons & aura trails** using regenerating **Fish Energy** (with mid-battle Worker Energy upgrades!).
  - Directly pilot **Captain Mochi** (`A/D` move, `SPACE`/`J` sword slash, `K` Plume Dash special) or toggle **AUTO-BATTLE**.
  - **4 Stages** including **BOSS: Baron Crow** wearing the stolen Golden Sardine Crown!
  - Game feel juice: hitstop freeze frames, white hit-flash, 3-frame pixel slash arcs, knockback, floating damage/CRIT numbers, screen shake.
- **👑 Wardrobe, Squad, Story, Achievements & Audio**
  - **7 Cat Breeds**, **10 Funny Hats & Armor** (Oversized Knight Helm w/ Red Plume, Froggy Hood, Fisher Straw, Starry Wizard, Cardboard Box Armor, Sushi Headband, Astro Dome, Sardine Crown...), **6 Weapons** (Tiny Sword, Stale Baguette, Mega Fishbone, Starlight Wand...), **6 Step Aura Trails**.
  - **Story Prologue** with custom 16-bit pixel comic cards & bilingual **English / Vietnamese (`EN` / `VI`)** switch.
  - **12 Achievements** with slide-down golden toast notifications & coin rewards.
  - **Procedural Web Audio Synth** (cozy pentatonic BGM loops for Title, Garden, Fishing, Battle + custom SFX) with persistent volume/mute settings & auto-save (`localStorage`).
  - **Multi-Platform Ready**: Clean `480×270` integer pixel scaling (`pixelArt: true`), relative `./assets/` paths, and `PlatformAdapter.ts` ready for Web, itch.io, Discord Activities, Steam (Electron/Tauri), and Mobile (Capacitor).

## 🚀 Quick Start

```powershell
npm install
npm run dev
```

Open `http://localhost:5173` in your browser!

### Useful Scripts (Windows PowerShell)
| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite dev server with HMR |
| `npm run build` | Typecheck + production bundle to `dist/` |
| `npm run typecheck` | Strict TypeScript validation |
| `npm test` | Run Vitest pure-simulation unit tests |
| `npm run assets:generate` | Regenerate deterministic crisp pixel-art sprite sheets (`py tools/generate_sprites.py`) |
| `npm run verify:visual` | Run Playwright headless 6-scene smoke test & screenshot capture |

## 🤖 Autonomous Multi-Agent Agile Scrum Studio
- Constitution & Rules: [`AGENTS.md`](./AGENTS.md)
- Agent Roles (`po-agent`, `art-agent`, `dev-agent`, `qa-agent`, `scrum-master`): [`.agents/agents/ROLES.md`](./.agents/agents/ROLES.md)
- Installed Skills: **20** Apache-2.0 gamedev skills (`awesome-gamedev-agent-skills`) + **2** custom skills (`spritecook-pixel-fx`, `kitty-scrum-loop`) under [`.agents/skills/`](./.agents/skills/)
- Live Backlog & Goals: [`scrum/BACKLOG.md`](./scrum/BACKLOG.md) • [`scrum/GOALS.json`](./scrum/GOALS.json) • [`scrum/SPRINT_LOG.md`](./scrum/SPRINT_LOG.md)
- Design & Story Docs: [`docs/GDD.md`](./docs/GDD.md) • [`docs/STORY_BIBLE.md`](./docs/STORY_BIBLE.md) • [`docs/ART_STYLE_GUIDE.md`](./docs/ART_STYLE_GUIDE.md)
- Overnight Autonomous `/goal` Prompt: [`docs/OVERNIGHT_GOAL_PROMPT.md`](./docs/OVERNIGHT_GOAL_PROMPT.md)

## 📜 License & Notices
See [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) for open-source dependency and skill attributions.
