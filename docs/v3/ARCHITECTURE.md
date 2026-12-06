# Kitty Garden v3 — Architecture

**Updated:** 2026-12-06 · [GDD](GDD.md)

> **Trạng thái:** **Kế hoạch chuyển đổi từ v2 (`e281dbd`) sang v3 Clean Core.** Các đường dẫn có nhãn *(hiện có)* là code thật đang chạy trong repo; nhãn *(v3 mới)* là module sẽ tạo từ Milestone M1.

## 1. Stack
| | |
|---|---|
| Engine / framework | Phaser `3.90.0` (WebGL + Canvas fallback, `pixelArt: true`, `roundPixels: true`) |
| Language | TypeScript `5.9` (`strict: true`, zero `any` escape hatches) |
| Build / bundler | Vite `6.4` + manual Rollup chunks (`phaser`, `game-data`, `game-ui`, `game-minigames`) |
| Target runtime | Modern Desktop Chrome/Edge/Firefox/Safari + Mobile Chrome/Safari **Landscape** (`16:9` → `20:9`, chạm 2 ngón) |
| Key libraries | `phaser` `3.90.0`, Vitest `3.2` (unit test), Python `3.12` + Pillow + NumPy (pixel generator), Playwright (visual QA) |
| Hosting / distribution | GitHub Pages (`./` base), itch.io zip, Vercel (optional API proxy), Discord Activities / Steam (Tauri) / Mobile (Capacitor) via `PlatformAdapter` |

## 2. Structure
Kiến trúc tách **3 tầng nghiêm ngặt**: **Pure Simulation (`src/systems/`)** → **Thin Phaser View (`src/scenes/` + `src/world/`)** → **Crisp DOM UI Shell (`src/ui/dom/`)**.

```
                      ┌─────────────────────────────────────────┐
                      │       DOM Pixel UI Shell (native)       │
                      │  HUD, Dialogue, Quest, Map, Gacha, Bag  │
                      │  Floating Touch Joystick / Skill Pads   │
                      └───────────────────▲─────────────────────┘
                                          │ snapshot / action events
                      ┌───────────────────┴─────────────────────┐
                      │         Typed Event Bus + Store         │
                      │   (sliced subscriptions, Save v2)       │
                      └───────────────────▲─────────────────────┘
                                          │ fixed step dt (<= 0.05s)
┌─────────────────────────────────────────┴─────────────────────────────────────────┐
│                    Pure TypeScript Simulation (0 Phaser imports)                  │
│  worldSim (zones, portals, collision) · combatSim (hitbox, stagger, skills, AI)   │
│  questSim (DAG gating, NPC flags) · tamingSim (lasso/bell) · gachaSim (pity RNG)  │
└─────────────────────────────────────────▲─────────────────────────────────────────┘
                                          │ read-only render state
                      ┌───────────────────┴─────────────────────┐
                      │     Thin Phaser 3.90 World Renderer     │
                      │  BootScene → TitleScene → WorldScene    │
                      │  Tilemap, Y-sort sprites, FX, Shaders   │
                      └─────────────────────────────────────────┘
```

- **Quy tắc chống monolith:** Không có file Scene nào vượt quá **`600–800` dòng** (so với `GardenScene.ts` `6,160` dòng ở v2). Bản đồ, prop, AI, kỹ năng và UI đều là **dữ liệu (data-driven)** hoặc module riêng.
- **Tích hợp song song an toàn với v2:** Khi dựng M1–M2, giữ nhánh `main` luôn build xanh; có thể tách route/flag `?mode=v3` hoặc nhánh `v3/vertical-slice` rồi thay thế hoàn toàn khi M2 đạt chuẩn playtest.

## 3. Module map

| Module / folder | Trạng thái | Trách nhiệm | Dùng bởi feature |
|---|---|---|---|
| `public/assets/**` (`119` files) | *hiện có — giữ 100%* | Sprites mèo/boss/quái/cá/mũ/vũ khí, `10` parallax, `11` key art HD, bitmap fonts EN+VI | Toàn bộ |
| `tools/generate_*.py` | *hiện có — mở rộng* | Sinh sprite pixel grid-aligned, alpha nhị phân `[0,255]`, outline `#1c1420` (bổ sung frame attack/fly/dragon) | [action-combat](features/action-combat/design.md), [boss-taming](features/boss-taming/design.md) |
| `src/fx/**` (`BayerSky`, `PixelShaders`, `WeatherLayer`, `PixelTransition`, `FloatingText`) | *hiện có — giữ* | Shader nước/cỏ/khí quyển, chuyển cảnh Bayer, thời tiết, số sát thương | [action-combat](features/action-combat/design.md), [quest-overworld](features/quest-overworld/design.md) |
| `src/platform/PlatformAdapter.ts` | *hiện có — giữ* | Trừu tượng hóa lưu trữ, presence, SDK Web/Steam/Mobile/Discord | Toàn bộ |
| `src/audio/SoundEngine.ts` | *hiện có — nâng cấp* | Web Audio synth + global unlock + lookahead clock + chuyển lớp nhạc Exploration/Combat/Boss | Toàn bộ |
| `src/systems/boids.ts`, `grassPhysics.ts`, `objectPool.ts`, `fishingSim.ts`, `grillSim.ts`, `pairBonds.ts` | *hiện có — giữ* | Các mô phỏng thuần TS (0 import Phaser) | [quest-overworld](features/quest-overworld/design.md) |
| `src/systems/saveSystem.ts` | *hiện có — nâng lên v2* | Validate schema chặt + pipeline migration `v1 → v2` (giữ được mèo/mũ/xu người chơi cũ) | Toàn bộ |
| `src/systems/worldSim.ts` | *v3 mới* | Tải region JSON, va chạm AABB/ellipse có axis-sliding, trigger cổng/rương/NPC/điểm dịch chuyển | [quest-overworld](features/quest-overworld/design.md) |
| `src/systems/combatSim.ts` | *v3 mới* | Vòng lặp hit/hurtbox, i-frame dash, poise/stagger, telegraph timer, đạn phép, status (burn/chill/stun), party AI | [action-combat](features/action-combat/design.md), [boss-taming](features/boss-taming/design.md) |
| `src/systems/questSim.ts` | *v3 mới* | Máy trạng thái quest chính/phụ, điều kiện mở cổng/chương, marker `!`/`?` | [quest-overworld](features/quest-overworld/design.md) |
| `src/systems/tamingSim.ts` | *v3 mới* | Minigame thu phục Boss (Chuông Thần / Lasso), lưu Chân Hồn Boss vào bộ sưu tập | [boss-taming](features/boss-taming/design.md) |
| `src/systems/gachaSim.ts` | *v3 mới* | Seeded RNG, tỉ lệ R/SR/SSR/Mythic, pity 10/50, đổi mảnh sao khi trùng | [gacha-summon](features/gacha-summon/design.md) |
| `src/scenes/WorldScene.ts` | *v3 mới* | 1 scene thống nhất render mọi vùng đất / hang / đấu trường Boss (thay thế 6 scene monolith cũ) | Toàn bộ |
| `src/ui/dom/**` | *v3 mới* | HUD góc màn hình, hộp thoại có chân dung, Modal Map/Quest/Gacha/Squad bằng HTML+CSS pixel crisp (≥ 13px chữ, ≥ 44px nút) | Toàn bộ |

## 4. Cross-cutting conventions
- **Camera & Responsive Landscape Scaling (thay thế `PortraitDeck`):**
  - Chiều cao ảo chuẩn cố định **`270 px`**; chiều rộng ảo **tự co giãn theo tỉ lệ màn hình thật** từ **`480 px` (`16:9`)** đến **`600 px` (`20:9`)** (`Phaser.Scale.RESIZE` với zoom nguyên/gần nguyên + `roundPixels: true`).
  - Không bao giờ crop CSS `overflow: hidden` như v2. Nếu người chơi mở bằng điện thoại màn dọc (`height > width`), hiển thị lớp nhắc xoay ngang gọn nhẹ (vẫn cho phép xem Menu/Gacha nếu cần `[ASSUMPTION]`).
- **UI Layering:**
  - **In-canvas:** Chỉ vẽ thế giới game, bóng đổ, thanh máu nhỏ trên đầu, vòng telegraph dưới chân, số sát thương nổi và icon `!`/`?` trên NPC.
  - **DOM Overlay:** Toàn bộ chữ dài, thoại cốt truyện, bảng Quest, Bản đồ, Túi đồ, Đền Gacha, Cài đặt và **Floating Touch Controls** (tự ẩn khi bấm bàn phím/gamepad).
- **Events & State Subscriptions:**
  - Thay `store.subscribe(fn)` toàn cục (gọi lại mọi listener cho mọi thay đổi ở v2) bằng **selector/channel events** (`coins`, `party`, `quest`, `inventory`, `audio`, `region`).
- **Data-Driven Content (`src/data/`):**
  - Mèo/Boss/Skill/Quest/Region định nghĩa thành registry thuần dữ liệu (`skills.ts`, `regions/ch1_*.ts`, `quests.ts`, `banners.ts`) — thêm 1 mèo mới hay 1 vùng đất mới không cần sửa engine `combatSim.ts`.
- **Persistence (`Save v2`):**
  - Khóa `kitty_garden_save_v2` (tự đọc & migrate 1 chiều từ `kitty_garden_save_v1` nếu có: giữ `coins`, `ownedCats`, `ownedHats`, `ownedWeapons`, `fishDex`, `foundRelics`).
  - Ghi atomic qua `PlatformAdapter` + `migrations: Record<number, MigrationFn>` + kiểm tra mọi ID với catalog map.
- **Randomness:**
  - Dùng PRNG có seed (`mulberry32`) cho `gachaSim` và loot rương để 100% deterministic trong Vitest.
- **Audio:**
  - Giữ global unlock tại `src/main.ts` + màn chào *Tap Anywhere to Enter* trên `TitleScene`.
  - Tách riêng YouTube Music optional (`MusicLibrary.ts`): **tự ẩn ô search online** nếu chạy trên static host không có `/api/ytm/search` (chỉ hiện dán link URL), luôn giữ procedural BGM fallback khi iframe lỗi/chưa chạy.

## 5. File layout (mục tiêu v3)
```text
src/
├── audio/          # SoundEngine (adaptive BGM, lookahead clock, SFX)
├── data/           # Static TS catalogs: cats, bosses, skills, quests, banners, regions/
├── fx/             # Shaders, BayerSky, WeatherLayer, particles, slash/beam pool
├── platform/       # PlatformAdapter (Web / Discord / Steam / Capacitor)
├── scenes/         # Thin scenes: BootScene, TitleScene, WorldScene (<800 LOC)
├── systems/        # Pure TS sims (0 Phaser imports): worldSim, combatSim, questSim, tamingSim, gachaSim, saveSystem
├── ui/
│   ├── dom/        # Crisp HTML/CSS pixel overlays + floating touch pads
│   └── PixelUi.ts  # Reusable in-world cat/boss sprite rig builder
└── world/          # Render helpers: RegionRenderer, EntityRenderer, TelegraphRenderer, GrassRenderer
```

## 6. Performance budget
- **Target FPS:** `60 FPS` ổn định trên Desktop & Mobile tầm trung (`844×390` landscape); sàn tối thiểu `45 FPS` khi Mèo Rồng khè lửa AoE đông quái `[ASSUMPTION]`.
- **Entities đồng thời trên 1 vùng:** ≤ `1` Hero + `4` companion active + `16` quái/boss + `40` projectile/telegraph + `120` hạt (dùng `objectPool.ts`, **không `new` Graphics/Container mỗi frame**).
- **Layout thrashing:** Cấm gọi `getBoundingClientRect()` trong `requestAnimationFrame` (khắc phục lỗi `PortraitDeck` ở v2); chỉ đo lại khi `resize` / `orientationchange`.
- **Bundle size:** Tải lần đầu ≤ `4.5 MB` (assets gzip), **0** circular Rollup chunks, lazy-load tranh truyện HD & vùng đất Ch.2+.

## 7. Testing and tooling
- **Unit tests (`npm test`):** Vitest `3` phủ 100% `src/systems/` (collision & unstick, combo/i-frame/stagger math, Boss phase switch, taming success/fail, Gacha pity/distribution, Quest DAG unlock, Save v1→v2 migration, BMFont/i18n glyph check).
- **Typecheck (`npm run typecheck`):** `tsc --noEmit` (`0` lỗi).
- **Build (`npm run build`):** `node tools/bundle_ytm_api.mjs && tsc --noEmit && vite build`.
- **Visual QA (`npm run verify:visual`):** Playwright headless chụp screenshot cả Desktop (`1280×720`) và Mobile Landscape (`844×390`), `0` console/page/HTTP errors.

## 8. Build and release
- **Dev server:** `npm run dev` (port `5173`, có Vite proxy `/api/ytm/search`).
- **Deploy tự động:** Push lên `main` chạy `.github/workflows/deploy.yml` → GitHub Pages (`https://hoanganhminh.github.io/kitty-garden/`).
- **Itch.io package:** `npm run package:itch` → `artifacts/releases/kitty-garden-v<ver>-web.zip`.
- **Lưu ý bảo trì CI:** Nâng các action Node 20 trong `.github/workflows/deploy.yml` khi có bản Node 24 ổn định để hết warning deprecation.

## 9. Open questions and tech risks
- `[ASSUMPTION]` Tái sử dụng 10 bộ parallax ngang (`bg_ch2..ch10`) làm **Chapter Transition Banner, Hải trình tàu biển & Boss Intro Backdrop** thay vì bỏ phí.
- **Tech risk — Collision map editing:** Dựng tay toạ độ ellipse/rect như `GardenScene` dễ lệch (đã gây bug mèo `i = 2` kẹt Ao Koi). Cần chuẩn hóa **grid collision (`16×16 px` tile layer)** hoặc exporter từ Tiled JSON để 100% điểm spawn/warp được kiểm tra ngay trong unit test!
- **Tech risk — Git merge giữa 2 người (`hoanganhminh` & `thanh52`):** Tách nhỏ theo `src/world/`, `src/systems/`, `src/data/regions/` giúp 2 người code song song trên PR khác nhau mà không đụng conflict trong 1 file 6,000 dòng.
