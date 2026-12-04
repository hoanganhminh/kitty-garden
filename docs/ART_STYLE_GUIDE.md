# Art & Audio Style Guide — Kitty Garden

## Reference Plates (`docs/references/`)
1. `ref_01_knight_cat_castle.jpg` — Battle lane palette, oversized comical helmet silhouette, medieval timber rooftops, red banners, glowing sunset castle silhouette, cracked warm brick terrace with green grass trim, crisp dark outlines.
2. `ref_02_interactive_tall_grass.jpg` — Top-down cozy earthy olive woodland grass, dense Y-sorted swaying grass tufts with dark base shadows, tiny wildflowers, mossy boulders, fallen log, dark-outlined cute pet wading inside grass.
3. `ref_03_sunset_ocean_fish_birds.jpg` — Side-view cross-section fishing composition, 4×4 Bayer-dithered peach-gold sunset sky, dark silhouette birds flocking, teal wave crests with white foam dots, dithered underwater depth tiers, silver-teal fish schools, dark foreground seaweed/kelp.
4. `ref_04_woodland_pond_water.jpg` — Top-down recessed woodland pond bank, stepped earthy-teal reflections, bobbing lily pads & pink lotus, cattails/reeds, water highlight dashes, dappled warm sunlight vs cool forest shade.

## Master Color Palette
### Outlines & Shadows
- Deep Ink: `#1c1420` (universal crisp dark sprite outline — never pure `#000000`)
- Warm Bark Shadow: `#2d1f26`
- Soft Contact Shadow: `rgba(20, 14, 24, 0.42)`

### Sunset Sky (Bayer-Dithered Stops)
- Twilight Berry: `#9e476e`
- Coral Rose: `#d96b6b`
- Warm Peach: `#f49b6a`
- Apricot Glow: `#f8c67c`
- Cream Sun: `#fff1c4`

### Cozy Woodland Garden
- Moss Highlight: `#95b254`
- Meadow Olive: `#69873d`
- Deep Grass: `#46612d`
- Pine Shade: `#293d26`
- Dirt Path Warm: `#8c6844` / `#6a4a31`
- Brick Warm: `#c46d4e` / `#994d3b` / `#66332c`

### Pond & Ocean Water
- Foam Cream: `#e8f5ee`
- Shallow Aqua: `#5ea8b0`
- Mid Teal: `#347c8e`
- Deep Teal: `#205468`
- Abyss Slate: `#122f40`

### Hero Tabby & Metal
- Tabby Light: `#f8a64d`
- Tabby Mid: `#df772d`
- Tabby Stripe: `#a6471f`
- Belly Cream: `#fde7c5`
- Steel Light: `#c8d2dc`
- Steel Mid: `#8391a3`
- Steel Dark: `#495366`
- Plume Crimson: `#e03c45` / `#9c1e2e`

### Cozy UI Wood & Parchment
- Frame Rim Dark: `#24181e`
- Wood Outer: `#6b442a`
- Wood Highlight: `#9a653c`
- Parchment Fill: `#f3e4c6`
- Parchment Shade: `#dbc298`
- Gold Accent: `#f5c242`

## Pixel Rules
- Native virtual canvas: **`480 × 270`**.
- **Consistent texel density**: character sprites built on `24×24` or `32×32` grids; fish on `16×10` to `24×14`; hats/armor modularly layered so any cat wears any cosmetic cleanly!
- **No blurry scaling**: every image rendered with `NEAREST` filtering (`pixelArt: true`).
- **Dark 1px outline** around all interactive foreground actors, enemies, fish, hats, and UI buttons so silhouettes read instantly against busy animated backgrounds.

## Audio Direction (Web Audio Procedural Cozy Synth)
- Warm pentatonic music-box / triangle-wave + soft sine-bass melodies:
  - **Title / Garden**: 84 BPM C-major pentatonic cozy lullaby with gentle plucked chords.
  - **Fishing**: 72 BPM F-major dreamy ambient arpeggio + subtle pink-noise wave wash.
  - **Battle**: 126 BPM cheerful bouncy knight-march square+triangle chiptune (funny heroic vibe, never harsh).
- **SFX**: pitch-bent cat meow, soft purr buzz, filtered noise grass rustle, bubble water plop, wooden reel clicks, splash noise burst, sparkly ascending catch fanfare, metallic sword clank, crow nasal caw, crisp wooden UI pop.
