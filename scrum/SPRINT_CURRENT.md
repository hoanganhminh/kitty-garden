# Current Sprint — Sprint 25 (`GOAL-24` → `v0.25.0` / `v2.0.0` Milestone: Weekly Challenge Arena, Prestige Stars, Gamepad API, Accessibility & Store-Launch Kit)

- **Status**: `IN PROGRESS`
- **Previous Sprint**: Sprint 24 (`GOAL-23`, `v0.24.0`, **`10.0 / 10`**, `97/97` Vitest, `65/65` Playwright screenshots, `0` errors)
- **Open Backlog Tasks**: `30` (`GOAL-24` → `GOAL-29`, auto-evolve threshold: `25`)
- **Pre-written Pure Systems**: `src/systems/weeklyArena.ts`, `src/systems/prestige.ts`, `src/systems/gamepadInput.ts`!

## Sprint 25 Goals (`KG-240` .. `KG-244`)
1. **`KG-240`**: Wire **`weeklyArena`** into `gameState.ts`, `saveSystem.ts`, `store.ts` & add crisp **`ArenaPrestigeModal.ts`** (`ARENA` tab displaying deterministic ISO-week `YYYY-Www` seeded Cup, 2–3 rotating modifiers w/ score multipliers, Bronze/Silver/Gold/Crown medals & 1-tap `LAUNCH CHALLENGE ▶` straight into `BattleScene` applying active modifier multipliers!).
2. **`KG-241`**: Wire **`PRESTIGE`** tab inside `ArenaPrestigeModal.ts` showing total Mastery Prestige Stars (`★..★★★★★`), 5 golden **100% Codex Crowns** (*Fishdex*, *Wardrobe*, *Decor*, *Campaign*, *Relics*), and switchable bilingual **`EN`/`VI` Captain Vanity Titles** persisted in `settings.captainTitle`!
3. **`KG-242`**: Wire **`gamepadPoller`** (`src/systems/gamepadInput.ts`) live inside `GardenScene` & `BattleScene` `update()` loops (analog stick/D-pad walk, `A` pet/slash, `B` dash/close, `X` cannon, `Start` menu)!
4. **`KG-243`**: Add **Accessibility Settings** (`highContrast`, `reducedMotion`, `colorblindBar`) persisted in `settings` + save migration + applied safely to screen shake (`reducedMotion`), fishing tension bar pattern notches (`colorblindBar`), and crisp toggle pills in Settings!
5. **`KG-244`**: Refresh `README.md` showcase gallery w/ all new Sprint 19–25 captures (`cottage`, `cavern`, `regatta`, `bonsai`, `nursery`, `festival_lantern`, `photo_studio`, `mobile_portrait`, `world_map`), update `docs/PUBLISHING.md` v2.0.0 launch checklist + 2 new achievements (`weekly_challenger`, `grand_prestige` → **`48` total!**), Vitest tests (**100+ tests!**), Playwright verification & `v2.0.0` itch.io web zip!
