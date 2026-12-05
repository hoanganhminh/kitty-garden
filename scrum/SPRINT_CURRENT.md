# Current Sprint — Sprint 10 (Queued Next • `GOAL-10`)

> **Active Handoff Note**: Sprint 9 (`GOAL-09`: `KG-090` Camera Zoom `1×/1.5×/2×`, `KG-091` Deep Interactive World Objects, `KG-092` Extra Woodland Props & Animated Butterflies, `KG-093` Crowned Mochi 9th Portrait Frame, `KG-094` Pond Fish Shadow Variety & Proximity Prompts) is currently in progress (`[~]` in [BACKLOG.md](./BACKLOG.md)). Immediately after Sprint 9 passes all quality gates and commits, execute **Sprint 10 (`GOAL-10`)** below as the visual foundation for our expanded `v0.9.0 → v2.0.0` roadmap (`GOAL-10..GOAL-18`).

- **Sprint Goal**: Elevate pixel-art fidelity and crispness across every single screen by shipping a **custom deterministic bitmap pixel font** (full `EN` + Vietnamese `VI` diacritics, zero blurry/spindly system canvas strokes) and a **high-detail multi-pass texture upgrade** for the woodland meadow, reflective koi pond rim, and walnut-wood & brass 9-slice UI frames — gorgeous both at `1×` and zoomed in at `1.5× / 2×`!
- **Version Target**: `v0.10.0` (Visual Taste Bar: **`>= 9.7 / 10`**)
- **Goal Reference**: `GOAL-10` in [GOALS.json](./GOALS.json)

## Target Stories & Owners

| Story | Priority | Summary | Primary Owners |
| :--- | :---: | :--- | :--- |
| `KG-100` | `P0` | **Custom Crisp Bitmap Pixel Font Atlas (ASCII + Full Vietnamese)** | `art-agent` + `dev-agent` |
| `KG-101` | `P0` | **Global `BitmapText` Migration & Typography Readability Audit** | `dev-agent` + `qa-agent` |
| `KG-102` | `P1` | **High-Detail Multi-Pass Meadow & Dirt Trail Tileset** | `art-agent` + `dev-agent` |
| `KG-103` | `P1` | **Richer Reflective Pond Rim & Caustic Water Pass** | `art-agent` + `dev-agent` |
| `KG-104` | `P1` | **Hand-Pixelled Cozy Wood & Brass 9-Slice UI Frames** | `art-agent` + `dev-agent` |

## Concrete Acceptance Criteria

1. **`KG-100` — Custom Crisp Bitmap Pixel Font Atlas (ASCII + Full Vietnamese)**
   - Deterministic Python script (integrated into `tools/generate_sprites.py` or `npm run assets:generate`) outputs strict binary-alpha (`[0, 255]`) `.png` + `.xml` BMFont atlases for **2 weights/sizes**:
     - Small HUD/body pixel font (e.g., `6×8` / `5×7` cap height + ascender/descender space for stacked Vietnamese diacritics).
     - Bold header/title/badge pixel font (e.g., `8×10` crisp display weight).
   - Built-in glyph coverage includes printable ASCII, symbols (`♥ ★ ▶ ◀ ∞ • × + - / : ! ? % [ ]`), and **100% of uppercase & lowercase Vietnamese letters** (`ă â đ ê ô ơ ư` + all 5 tone marks including stacked marks like `ấ ậ ề ễ ồ ộ ờ ợ ứ ự ắ ặ`).
   - Verified via a Vitest unit test checking that **every single character in `src/data/i18n.ts` (`EN` & `VI`), fish flavor text, and cosmetic names exists in the generated font XML** (0 missing/tofu glyphs!).
   - Rendered glyph contact sheet inspected at 2×/4× zoom confirming crisp 1px `#1e1722` shadow/outline and zero clipped tone marks.

2. **`KG-101` — Global `BitmapText` Migration & Typography Readability Audit**
   - Provide a shared `makePixelText()` helper producing integer-snapped (`Math.round(x)`, `Math.round(y)`) Phaser `BitmapText` objects with clean tint support (warm cream `#fff6e0`, parchment gold `#ffd36e`, soft walnut `#3b2621`, alert coral `#ff7a6b`).
   - Migrate HUD bars, dock labels, buttons, floating popups, modal titles/tabs, dialogue boxes, and mini-game rank cards across `TitleScene`, `StoryScene`, `GardenScene`, `FishingScene`, `BattleScene`, `FireflyScene`, and `GrillScene`.
   - Zero anti-aliased fuzzy edges or spindly 1px sub-pixel strokes in both `EN` and `VI` screenshots (verify at least 1 `VI` screenshot in `tools/verify_visual.py`).
   - All HUD `BitmapText` stays on un-shaded `uiCam` so GLSL water/atmosphere refraction never bends characters.

3. **`KG-102` — High-Detail Multi-Pass Meadow & Dirt Trail Tileset**
   - Upgrade `GardenScene` ground plane using cohesive `ref_04_woodland_pond_water.jpg` earthy-olive / warm-moss palette ramps:
     - Multi-variant textured grass tiles (subtle blades, clover patches, tiny daisies/buttercups, soft mossy pockets).
     - Ordered `1×1` Bayer-dithered dirt-trail borders with scattered warm pebbles & worn ruts so the path looks organic even when zoomed to **`2×`**.
     - Subtle dappled tree-canopy light/shadow patches layered smoothly beneath Y-sorted grass, cats, and props.
   - Zero visible rectangular tile seams or harsh grid banding across the full meadow.

4. **`KG-103` — Richer Reflective Pond Rim & Caustic Water Pass**
   - Hand-shaded mossy bank rim stones/tufts around the pond perimeter with dark `#1e1722` water-edge grounding.
   - Stepped emerald → deep-teal underwater shelf depth rings, subtle animated shoreline pixel foam dots, highlighted lotus blooms/pads, and clear scanline-shifted inverted reflections of nearby trees & passing cats.
   - Looks razor-sharp at both `1×` overview and `2×` camera zoom during `clear` and `drizzle` weather.

5. **`KG-104` — Hand-Pixelled Cozy Wood & Brass 9-Slice UI Frames**
   - Generate crisp dark-outlined (`#1e1722`) walnut wood-grain panel tiles with warm top inner bevel, deep underside shade, brass corner rivets, and optional tiny leaf accent (`ui_frames.png`, strict binary alpha `[0, 255]`).
   - Apply via Phaser `NineSlice` (or pixel-exact tile assembly avoiding fractional blur) across `Modals.ts`, top HUD pills, bottom dock buttons, dialogue/banter frames, and achievement/daily-quest cards.
   - Maintain crisp high contrast behind the new `BitmapText` labels with generous padding and zero text overflow/overlap on `EN` and `VI`.

## Carryover Guardrails from Sprints 1–9
- **Verify at `2×` zoom too!** Capture both `1×` and `2×` zoomed `GardenScene` shots so meadow textures, pond rim & bitmap font sharpness pass close inspection.
- **Un-shaded `uiCam` discipline**: Never pass `BitmapText`, 9-slice modals, or zoom controls through screen-space distortion post-FX.
- **Organic `fillCircle` glow halos**: Keep all lamp/campfire/firefly/lotus glows soft concentric circles, never boxy rectangles.
- **Zero relative-asset URL warnings**: Load font PNG/XML via Phaser `this.load.bitmapFont(...)` with `./assets/...` relative paths only (`PlatformAdapter` portable).

## Definition of Done (Mandatory Quality Gate)
1. `npm run assets:generate` builds cleanly + 2×/4× binary-alpha contact sheet audit of font atlases, terrain tiles & UI 9-slice sheet.
2. `npm run typecheck` — **0 errors**.
3. `npm test` — **100% passing** (incl. automated glyph-coverage test validating every `EN`/`VI` string character against the generated bitmap font XML).
4. `npm run build` — **0 errors, 0 asset warnings**.
5. `npm run verify:visual` — **0 console / page / HTTP errors**, inspect ALL captured screenshots (incl. `1×`/`2×` zoom & `VI` locale pass) via `read_file`.
6. Log Sprint 10 in `scrum/SPRINT_LOG.md` & `scrum/RETROSPECTIVE.md`, flip `GOAL-10` → `"done"`, queue **Sprint 11 (`GOAL-11` Mobile-First Touch UI)** in `scrum/SPRINT_CURRENT.md`, atomic conventional commit & `git push origin main`.
