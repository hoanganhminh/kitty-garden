# Game Design Document — Kitty Garden: Whiskers & Waves

## 1. High Concept & Market Niche
- **Title**: *Kitty Garden: Whiskers & Waves*
- **Genre**: Cozy Single-Player 2D Pixel-Art Pet Sanctuary × Fishing Mini-Game × Tactical Lane-Defense RPG (inspired by *The Battle Cats*, *Neko Atsume*, *Stardew Valley*, *Webfishing*, and *Kingdom Two Crowns* atmosphere).
- **Hook**: Raise derpy, adorable pixel cats in a lush interactive woodland garden, take them fishing at Bayer-dithered sunset cross-section waters swarming with Boids fish schools, dress them in hilarious armor/hats with magical aura trails, and march across parallax kingdoms to reclaim the stolen **Golden Sardine Crown**!
- **Target Platforms**:
  - Phase 1: Web (HTML5 / itch.io / GitHub Pages / Vercel — responsive desktop + mobile touch).
  - Phase 2: Discord Activities (`@discord/embedded-app-sdk` via `PlatformAdapter`).
  - Phase 3: Steam (`Tauri` / `Electron` + Steamworks) & Mobile (`Capacitor`).
- **Session Length**: Cozy 2-minute check-in OR bingeable 45-minute campaign session.

## 2. Core Gameplay Loop (The Golden Triangle)
```
 [COZY GARDEN]  ──(Raise, Pet, Feed, Dress Up, Decorate)──▶  Stronger / Happier Cats + Bond Buffs
       ▲                                                                    │
       │ (Coins, Relics,                                        (Deploy Customized Squad
       │  Recruit Cats,                                          + Captain Mochi Action)
       │  Story Chapters)                                                   ▼
  [FISHING COVE] ◀──(Unlock New Biomes & Rods, Bait)────────   [CASTLE ROAD BATTLE]
  (Catch Fish for XP, Coins, Fishdex, Gear Crafting, Energy)
```

## 3. Three Core Interactive Views
### A. Cozy Woodland Garden (Top-Down 2.5D — `GardenScene`)
- Lush dark-outlined woodland meadow + cobblestone path + recessed reflective koi pond + mossy logs/rocks + oak canopy.
- **Interactive Tall Grass**: Y-sorted individual grass tufts with spring-physics bend when cats wade through, wind wave ripple, trampled recovery, pollen/leaf particle puffs, and hidden shiny collectibles (bugs, clovers, lost coins).
- **Multi-Layer Reflective Pond**: Recessed shore shadow, stepped teal depth, horizontally scanline-warped sky/tree reflections, foam edge dashes, bobbing lily pads & lotus, expanding pixel ripples.
- **Living Atmosphere**: Day / Golden Sunset / Starlight Night mood selector (or automatic slow cycle), drifting autumn/oak leaves, fluttering butterflies (day), glowing fireflies (night), chimney smoke/warm vignette.
- **Cat Raising**: Click any cat to **Pet** (squash-stretch purr, floating hearts, bond XP), **Feed** caught fish (levels up stats + temporary battle buff), watch autonomous cat behaviors (wandering through grass, napping by pond, chasing butterflies, sitting proudly). Move Hero Mochi directly with WASD/Arrows or click ground!
- **Wardrobe & Recruitment**:
  - **6+ Cat Breeds/Skins** (Mochi Orange Tabby, Sesame Tuxedo, Matcha Calico, Cloud Siamese, Midnight Void, Sakura Pink Mochi, Gold Lucky Neko).
  - **10+ Funny Outfits & Hats** (Iron Knight Helm w/ Red Plume, Frog Hood, Straw Fisher Hat, Wizard Cone, Cardboard Box Armor, Royal Sardine Crown, Pirate Bandana, Sushi Headband, Chef Toque, Astro Bubble).
  - **6+ Weapons / Tools** (Tiny Knight Sword, Baguette Blade, Giant Fishbone, Wizard Wand, Bamboo Rod, Golden Katana).
  - **6+ Visual Aura / Step Trails** (None, Clover Leaves, Star Sparkles, Sunset Embers, Soap Bubbles, Sakura Petals).

### B. Sunset Cross-Section Fishing Mini-Game (`FishingScene`)
- Multiple unlockable spots/maps:
  1. **Woodland Pond** (Calm, earthy trees, beginner carp/perch/koi)
  2. **Sunset Harbor** (Bayer-dithered peach/magenta sky, Boids birds, sardines/tuna/pufferfish)
  3. **Sakura Brook** (Pink drifting petals, salmon/rainbow trout/cherry shrimp)
  4. **Moonlit Lagoon** (Indigo starry sky, glowing lanternfish/moon ray/abyssal koi)
  5. **Sunken Castle Moat** (Stormy violet, armored pike/golden sardine/crown eel)
- **Mechanics**:
  - Hold Space / Click to charge cast arc; release to drop bobber with splash ripple.
  - Curious Boids fish notice the lure, inspect, nibble (`!` ripple), then **BITE (`!!`)**.
  - Interactive **Tension Bar Reel Mini-Game**: tap/hold to pull fish upward while keeping tension inside the sweet green/gold zone. Perfect catches grant bonus size (`★ BIG!`) and extra coins!
  - **12+ Fish Species** (4 rarity tiers: Common, Uncommon, Rare, Legendary) tracked in **Fishdex** with record weights & fun flavor text.

### C. Castle Road — Tactical Lane Defense (`BattleScene`)
- Side-view **Battle Cats × Mini-RPG** on grassy brick battlements across **5 Biomes / 15+ Stages**:
  - Chapter 1: *Sunset Gate* (3 stages + Boss: **Baron Crow**)
  - Chapter 2: *Mossy Aqueduct* (3 stages + Boss: **King Mudslime**)
  - Chapter 3: *Harbor Pier* (3 stages + Boss: **Admiral Pinch Crab**)
  - Chapter 4: *Sakura Bridge* (3 stages + Boss: **Ronin Raccoon**)
  - Chapter 5: *Golden Belfry* (3 stages + Final Boss: **Emperor Seagull**)
- **Controls & Feel**:
  - Regenerating **Fish Energy** (upgradable max/rate mid-battle like Battle Cats' Worker Cat!) spawns your recruited squad cats — rendered with their **equipped skin, hat, weapon, and aura**!
  - Directly pilot **Hero Captain Mochi** (`A/D` or `←/→` move, `Space`/`J` sword slash, `K` Plume Dash special) OR toggle **AUTO** for relaxed hands-free tactical management.
  - Enemy Base (Crow Watchtower / Fortress) vs Ally Base (Cozy Cat Wagon).
  - **Juice**: hitstop freeze frames, white hit-flash, crisp 3-frame pixel slash arcs, knockback arcs, floating damage/CRIT numbers, screen shake, dust puffs, victory coin fountain & fanfare.

### D. Additional Systems & Mini-Games
- **Mini-Game #2 (Planned Sprint 3)**: *Leaf & Firefly Catcher* (reflex bonus mini-game in the garden at dusk).
- **Mini-Game #3 (Planned Sprint 5)**: *Cat Kitchen Fish Grill* (timing rhythm grill to turn raw fish into gourmet battle bento buffs).
- **Achievements System**: 18+ tracked badges with Fish Coin & Cosmetic unlocks + animated toast popup.
- **Story & Dialogue System**: Expressive comic cards & pixel cat portrait dialogues, replayable anytime in the Story Journal.
- **Settings**: Master / BGM / SFX sliders, Mute toggle, Screen Shake toggle, Time-of-Day preference, Language (`EN` / `VI` planned Sprint 2), Auto-Save + Manual Export/Import JSON save + Reset Save.
- **Bilingual Support**: English & Vietnamese UI toggle (scaffolded cleanly via i18n dictionary).

## 4. Technical Architecture
- `src/main.ts` — Phaser 3 bootstrap (`480×270`, `pixelArt: true`, `Scale.FIT`, `autoCenter`).
- `src/data/` — Static strongly-typed catalogs (`cats.ts`, `cosmetics.ts`, `fish.ts`, `stages.ts`, `story.ts`, `achievements.ts`, `i18n.ts`).
- `src/systems/` — Pure unit-testable simulation (`gameState.ts`, `saveSystem.ts`, `boids.ts`, `combatMath.ts`, `fishingSim.ts`, `grassPhysics.ts`, `achievements.ts`).
- `src/audio/` — Web Audio procedural retro-cozy synthesizer (`SoundEngine.ts`).
- `src/fx/` — SpriteCook-inspired pixel effects (`PixelTransition.ts`, `BayerSky.ts`, `WaterRenderer.ts`, `Particles.ts`).
- `src/ui/` — Cozy pixel-outlined HUD widgets, panels, wardrobe modal, Fishdex, achievements, settings, story overlay.
- `src/scenes/` — `BootScene`, `TitleScene`, `StoryScene`, `GardenScene`, `FishingScene`, `BattleScene`, `OverlayHUDScene`.
- `src/platform/` — `PlatformAdapter.ts` (Web default, stubs for Discord Activities / Steam / Mobile Capacitor).
- `tools/` — `generate_sprites.py` (deterministic crisp pixel art builder), `verify_visual.py` (Playwright headless test & screenshot suite).
