# GEMINI.md

Read and follow [AGENTS.md](./AGENTS.md) for all project rules, architecture, visual taste standards, quality gates, and Agile Scrum subagent orchestration in `kitty-garden`.

Quick commands (Windows PowerShell 5.1 — use `;`, not `&&`):
- `npm run assets:generate` — regenerate crisp pixel sprite sheets via Python (`py tools/generate_sprites.py`)
- `npm run typecheck` — strict TypeScript validation
- `npm test` — run Vitest unit tests
- `npm run build` — production Vite bundle
- `npm run verify:visual` — run Playwright headless browser smoke + multi-scene screenshot capture
