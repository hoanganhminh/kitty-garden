# Sprint Retrospectives

## Sprint 0 Retrospective
- **What went well**:
  - Combining `image-generator` for key 16-bit illustrations (`title_hero`, `story_crow_crown`) with deterministic Python Pillow+NumPy pixel generation gives us BOTH studio-grade cover art AND razor-sharp, grid-locked animated sprites.
  - `phaser@3.90.0` (LTS) avoids Phaser 4 breaking-change churn while keeping full WebGL shader & pixel-art pipeline maturity.
  - `gamedev-skills/awesome-gamedev-agent-skills` provided clean, modular Apache-2.0 `SKILL.md` references already tailored for Phaser, shaders, game feel, audio, dialogue, save systems, RPG, and tower defense.
- **Improvements for Sprint 1+**:
  - When downscaling AI key art to `480×270`, check nearest vs box/lanczos + dark outline crispness so thin lines never fragment.
  - Keep every simulation rule pure in `src/systems/` so `vitest` executes in <1 second without browser overhead.
  - Visually inspect EVERY scene screenshot with `read_file` after `verify:visual` — never trust exit code alone for art quality.
