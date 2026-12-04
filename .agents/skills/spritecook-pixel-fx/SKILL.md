---
name: spritecook-pixel-fx
description: Implements SpriteCook-inspired 2D pixel-art shaders, interactive tall grass, multi-layer reflective pond water, Bayer-dithered sky & room transitions, Boids birds/fish flocking, and crisp game juice in Phaser 3.
---

# SpriteCook Pixel FX & Juice Playbook

Derived from visual analysis of the project reference plates (`docs/references/ref_01`–`ref_04`) and SpriteCook pixel-art shader recipes adapted to Phaser 3 (`480x270` virtual canvas).

## 1. Interactive Tall Grass (Top-Down Sanctuary)
- Render each grass tuft as an **individual Y-sorted object** (`depth = baseY`), never a flat background tile.
- Each tuft holds spring state: `lean` (angle/shear in px), `leanVel`, `trample` (`0..1`), `phase` (spatial wave offset from `x * 0.08 + y * 0.05`).
- On each frame:
  - Ambient wind: `wind = sin(time * 2.1 + phase) * 1.4 + sin(time * 4.7 + x * 0.13) * 0.4`
  - Entity push: for every cat within radius `18px`, apply radial velocity impulse proportional to cat speed, clamp horizontal shear/skew `[-5, 5]` px, add `trample = min(1, trample + dt * 3.2)`.
  - Hooke's law spring recovery: `leanVel += ((targetLean - lean) * stiffness - leanVel * damping) * dt`.
  - Trample slowly recovers (`trample = max(0, trample - dt * 0.35)`).
  - Emit 1–2 tiny leaf/pollen pixel particles + quiet filtered-noise rustle SFX (cooldown ≥ 220ms) when entering a dense patch.
- Wading feel: draw dark contact shadow under the tuft, cats sorted at `depth = cat.footY` so grass blades in front naturally mask paws!

## 2. Multi-Layer Reflective Pixel Water (Woodland Pond & Fishing)
- Never paint flat cyan rectangles. Build at least **5 distinct layers**:
  1. Recessed earthy bank + dark outline edge + shoreline shadow band (`2–3px`).
  2. Stepped depth gradient (shallow teal `#3a8696` → mid teal `#266678` → deep slate-teal `#194456`), with optional 4×4 Bayer dither transition rows.
  3. Horizontally scanline-shifted inverted reflections of trees/sky/sun (`offsetX = round(sin(time * 2.6 + row * 0.45) * 1.5)`).
  4. Animated horizontal highlight speckles & gentle foam edge dashes hugging banks, rocks, and lily pads.
  5. Floating Y-sorted lily pads (tiny vertical bob + occasional pink lotus) + expanding pixel-ring ripples when fish jump, leaves land, or bobber hits!

## 3. Bayer-Dithered Sky & Room Transitions
- Use an ordered `4×4` Bayer matrix normalized to `[0..15]/16`:
  ```ts
  export const BAYER_4X4 = [
     0,  8,  2, 10,
    12,  4, 14,  6,
     3, 11,  1,  9,
    15,  7, 13,  5,
  ];
  ```
- Sky bands: interpolate palette stops (`magenta → coral → peach → warm cream gold`) using ordered Bayer threshold per pixel row — zero smooth anti-aliased gradients!
- Scene transitions: support multiple retro pixel wipes (`bayer`, `iris`, `curtain`, `diagonal`) over `320–450ms` while safely locking input during switch.

## 4. Craig Reynolds Boids (Flocking Birds & Fish Schools)
- Keep pure simulation in `src/systems/boids.ts`.
- Classic 3 steering rules + soft bounds + gentle current/threat avoidance:
  - **Separation** (avoid crowding neighbors)
  - **Alignment** (match neighbor heading)
  - **Cohesion** (steer toward local group center)
  - **Target / Lure attraction** (for curious fish swimming toward fishing bobber!)
  - **Flee impulse** (when bobber splashes loudly or bird startled)
- Always snap rendered positions with `Math.round(x)`, `Math.round(y)` to avoid sub-pixel shimmer.

## 5. Combat & Pet Care Juice Checklist
- **Hitstop**: freeze attacker/target micro-timer `35–60ms` on heavy sword hit or boss crit.
- **White Hit-Flash**: `setTintFill(0xfff7e6)` for `70ms` on damage.
- **Squash & Stretch**: pet click → `scaleX: 1.22, scaleY: 0.80` spring back to `1, 1` with `Back.Out`.
- **Slash Arcs & Dust Puffs**: pixel-drawn crisp 3-frame crescent arc + tiny footstep dust pixels.
- **Pixel Floating Text**: crisp outlined damage (`-14`, `CRIT! -28`), `+15g`, `+♥`, `NEW FISH!`.
- **Subtle Camera Shake**: `1.5–3px` for `80–140ms`, toggleable via `Settings.screenShake`.
