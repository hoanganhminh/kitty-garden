# Action combat & party AI: implementation

**Updated:** 2026-12-06 · [Design](design.md) · [Testing](testing.md)

## Approach
Tách 100% logic combat, va chạm `16×16` và AI đồng hành vào pure TypeScript (`src/v3/systems/`, **0 import Phaser**), phát ra mảng `V3CombatEvent[]` cho `WorldScene.ts` render sprite/VFX/SFX và `V3HudShell.ts` render DOM HUD sắc nét. Bỏ cách viết monolith như `BattleScene.ts` (`2,424` dòng) / `GardenScene.ts` (`6,160` dòng) ở v2.

## Code map
| File / module | Role in this feature |
|---|---|
| `src/v3/data/skills.ts` | Bảng thông số `V3_HERO_CONFIG`, `V3_COMPANIONS` (`cloud`, `matcha`, `sakura`, `sesame`, `pyro_wyrm`), scale & ultimate |
| `src/v3/systems/worldGrid.ts` | Lưới `16×16` (`TileKind`), `isCirclePassable`, `findNearestSafePoint`, `moveWithSlide` (axis sliding + auto-unstick) |
| `src/v3/systems/combatSim.ts` | `stepV3Sim`: combo 3 đòn, input buffer, dash i-frame, Perfect Dodge, telegraph (`circle`/`line`/`cone`), Poise/Stagger, party AI, projectiles, ground zones |
| `src/v3/data/ch1Regions.ts` | Dữ liệu vùng mẫu `buildCh1MeadowSlice()` (`60×34` tiles = `960×544 px`) |
| `src/v3/scenes/WorldScene.ts` | Thin Phaser renderer + camera responsive `16:9`→`20:9` (giữ virtual height `270 px`) |
| `src/v3/ui/V3HudShell.ts` | Native DOM pixel HUD, dialogue overlay, floating semi-transparent mobile landscape touch pads |

## Data and config
- **Config constants:** `V3_HERO_CONFIG` trong `src/v3/data/skills.ts` ánh xạ trực tiếp bảng số ở [design.md](design.md#numbers).
- **Persistence:** Xu thưởng từ quái/rương cộng vào `store.addCoins()`; Vé Chuông Vàng tạm giữ trong session M1 cho đến khi Save v2 & `gachaSim` vào ở M3.

## Deviations from design
- Sprite *Pyro Whisker Wyrm (`2.5×` = `80×80 px`)* tạm tái sử dụng `bosses_3` row `2` (`celestial_dragon`, giữ màu vàng kem nguyên bản sắc nét) cho M1 preview; sẽ vẽ sheet riêng nhiều frame cánh ở M3.
- Đổi nóng 3 mèo dự bị & thu nhỏ trong `Cottage` (`1.4×`) chưa làm ở M1 (chuyển sang M2).

## History
- 2026-12-06: M1 core implemented on branch `feature/v3-action-rpg`.
