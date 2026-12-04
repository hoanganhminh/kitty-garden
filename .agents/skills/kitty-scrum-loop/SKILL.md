---
name: kitty-scrum-loop
description: Autonomous Agile Scrum execution loop for Kitty Garden allowing multi-agent teams to continuously plan, design, build, test, visually critique, commit, push, and evolve new goals without stalling.
---

# Kitty Garden Autonomous Scrum Loop

Execute this exact cadence on every autonomous sprint iteration:

## Phase 1: Sprint Planning (`scrum-master` + `po-agent`)
1. Read `scrum/GOALS.json`, `scrum/SPRINT_CURRENT.md`, and `scrum/BACKLOG.md`.
2. Inspect `git log -n 10 --oneline` to confirm repo state and ensure `git status` is clean.
3. Select 3–5 cohesive, high-value user stories (1 Sprint = ~15–25 minutes of focused parallel subagent work) prioritizing:
   - Visual charm, shader craft, animations, and pixel-art taste ("có gu")
   - Core loop depth (Garden raising ↔ Fishing mini-game ↔ Castle Road combat ↔ Story/Skins)
   - Sound design & interactive game feel
   - Bug fixes & UX polish identified in the previous sprint's QA critique
4. Update `scrum/SPRINT_CURRENT.md` with Goal, Stories, Owners, and concrete Acceptance Criteria.

## Phase 2: Parallel Design & Asset Production (`art-agent` + `po-agent`)
- Update `tools/generate_sprites.py` (or use `image-generator` for key illustrations/chapter cards/portraits, downscaled & cleaned cleanly).
- Run `npm run assets:generate` and inspect modified PNGs visually via `read_file`.
- Draft new story dialogue, item lore, fish species metadata, achievement definitions, or biome balance data.

## Phase 3: Implementation (`dev-agent`)
- Implement clean, strict TypeScript modules under `src/`.
- Pure logic goes into `src/systems/` and `src/data/` so it is 100% unit-testable.
- Update Phaser scenes, shaders/FX, audio cues, and responsive HUD.
- Keep `src/platform/PlatformAdapter.ts` compatible with Web, Steam, Mobile, and Discord Activities.

## Phase 4: Verification & Visual Taste Critique (`qa-agent`)
1. Write/update Vitest unit tests in `tests/`.
2. Run:
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   - `npm run verify:visual`
3. Open EVERY captured screenshot in `artifacts/screenshots/` with `read_file` and critique:
   - Crisp pixel outlines & zero blurry scaling?
   - HUD legible, cozy, uncluttered, never overlapping sprites/buttons?
   - Color harmony aligned with `docs/references/`?
   - Animations, particles, grass sway, water reflection, lighting alive?
4. Fix any defects rated P0/P1 immediately before finishing the sprint. Log P2 polish items in `scrum/BACKLOG.md`.

## Phase 5: Sprint Review, Git Commit/Push & Goal Evolution (`scrum-master`)
1. Append a concise entry to `scrum/SPRINT_LOG.md` (what shipped, tests passed, visual score `/10`, commit hash).
2. Write 3 concrete takeaways in `scrum/RETROSPECTIVE.md`.
3. Update `scrum/GOALS.json` (`done` statuses, version bump) and **evolve new backlog goals** whenever fewer than 15 open tasks remain (think: seasonal events, boss mechanics, new mini-games, weather system, furniture placement, cat genetics/traits, combo skills, photo mode, localization VI/EN!).
4. Commit with a conventional message and push to `origin main`:
   ```powershell
   git add -A; git commit -m "feat(sprint-N): <concise summary>"; git push origin main
   ```
5. Immediately start Sprint `N+1`! Do NOT stop early while higher polish or open goals remain.
