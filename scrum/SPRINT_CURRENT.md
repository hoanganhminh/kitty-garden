# Current Sprint — Sprint 14 (In Progress • `GOAL-14`)

> **Completed Prior Sprint**: **Sprint 13 (`v0.13.0`, `GOAL-13`) COMPLETE** — `57/57` Vitest tests, `29/29` Playwright screenshots, `960×540` 4-zone sanctuary, 5 tree species, glowing Cat Cottage, arched bridge, 24 categorized flippable decorations, expanded wildlife, slim **`1.85 MB`** web zip (`4.90 MB` saved!), **`9.6 / 10` visual audit**, pushed to `origin main`.

- **Sprint Goal**: Ship **Mini-Game #4 (*Lily Pad Hop*)**, **Cat Friendship Pair Synergy Buffs** (live in Garden & Battle!), **multi-frame organic cat idle life** (blinking eyes, ear twitches, wagging tails, cozy sleeping `zZz` / kneading), **bilingual personality bios & reactive idle barks**, AND fix the two tiny Sprint 13 footpath P2 seams in `GardenScene`!
- **Version Target**: `v0.14.0` (Visual Taste Bar: **`>= 9.6 / 10`**)
- **Goal Reference**: `GOAL-14` in [GOALS.json](./GOALS.json)

## Target Stories
- `KG-140` (P0) **Mini-Game #4: *Lily Pad Hop*** (`src/systems/lilyHopSim.ts` + `src/scenes/LilyHopScene.ts`) — Pond-crossing timing arcade w/ drifting lotus pads, leaping koi boost pads, golden dragonfly combo pickups, wobbling sink cues, ripple/splash FX, touch-swipe & keyboard play, `S/A/B/C` ranks & persisted `bestLilyHopScore`!
- `KG-141` (P1) **Cat Friendship Pair Synergy Buffs** (`src/systems/pairBonds.ts`) — Named duo bonuses when favorite cat pairs deploy together (*Tea & Rice Cake* `+8% HP`, *Sunset Mariners* `+10% Coins`, *Midnight Ninjas* `+8% Crit`, *Bakery Buddies* `+8% ATK`, *Blossom Guardians* `+6% HP/ATK`), active badge in `BattleScene` HUD, buddy info in `Cats` modal & double-heart Garden emote!
- `KG-142` (P1) **Organic Cat Eye-Blink, Ear-Twitch & Tail-Swish Animations** — Procedural staggered blink eyelids, micro ear-flick & curling tail-swish overlays inside `createCatRig` / `GardenScene` keeping equipped hats & weapons rock-steady!
- `KG-143` (P2) **Cozy Cat Sleep/Stretch States & Bilingual Personality Bios/Barks** (`src/data/cats.ts` + `GardenScene` + `Modals`) — Reactive EN/VI idle speech barks (reacting to weather, mood, zone & pair buddies w/ anti-repeat cooldown) + cozy nap/stretch cues + SE Cove footpath P2 finish!
