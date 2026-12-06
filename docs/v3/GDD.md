# Kitty Garden v3: Whiskers & Waves — Game Design Document

**Version:** 0.1 · **Updated:** 2026-12-06 · [Architecture](ARCHITECTURE.md) · [Features](#feature-index) · [Decisions](#decisions) · [Change log](#change-log)

## Summary
*Kitty Garden v3* tái định hướng từ game thủ thành lane rời rạc sang **Top-Down 2D Pixel-Art Action RPG** (phong cách *Wildaria × Zelda: Minish Cap × Stardew Valley*). Người chơi điều khiển đội trưởng **Mochi** khám phá các vùng đất liên thông (làng mạc, rừng sồi, cảng biển & hải trình ra đảo, hang pha lê, phế tích), làm nhiệm vụ mở map từ NPC, chiến đấu thời gian thực cùng **đội hình mèo đồng hành** (kể cả **Mèo Huyền Thoại khổng lồ biết bay** từ Đền Gacha Chuông Vàng), và **thu phục Boss Thần Thú** về làm quân mình sau mỗi trận đấu kỹ năng nhiều giai đoạn.

| | |
|---|---|
| Genre and camera | Top-Down 2.5D Action-Adventure RPG & Companion Taming (Y-sorted pixel art) |
| Audience | Người chơi casual-đến-midcore (12+), thích phiêu lưu, sưu tầm thú, cày tiến trình & try-hard né đòn Boss |
| Platforms and input | **PC Web + Mobile Landscape-first** (chuột/phím WASD, Gamepad, hoặc floating touch controls trong suốt 2 góc — 100% full màn ngang) |
| Session | Phiên ngắn 5–10 phút (quest/câu cá/đào hang) hoặc phiên dài 30–60 phút (mở vùng đất & hạ Boss); mục tiêu chiến dịch 15–25 giờ `[ASSUMPTION]` |
| Engine | Phaser `3.90.0` + TypeScript `5.9` (strict) + Vite `6` + Vitest `3` (tái sử dụng `119` asset & `src/systems/` pure-TS từ v2) |
| Scope | Phát triển dài hạn 6–12 tháng theo mô hình **Vertical Slice** (ship Ch.1 đạt 9.5/10 trước khi mở rộng Ch.2–10) |
| References | *Wildaria* (thu phục pet/boss real-time, đánh cùng party, khám phá nhiều biome), *Zelda: Minish Cap* (tương tác map & dungeon ngắn gọn), *Genshin Impact* (cảm giác mở vùng đất, cốt truyện dẫn dắt, Gacha có pity & đội hình xoay chiêu), *Hollow Knight* (telegraph đòn Boss rõ ràng, đòi hỏi kỹ năng né) |

## Pillars
1. **Khám phá có dẫn dắt, mở map có giá trị.** Mọi vùng đất, cảng biển và Boss đều bị khóa sau **nhiệm vụ cốt truyện / chìa khóa thế giới** — loại bỏ kiểu mở sẵn 30/30 ải từ giây đầu như v2.
2. **Chiến đấu bằng kỹ năng + Đội hình mèo sống động.** Người chơi thắng nhờ **đọc telegraph, dash có i-frame, phá choáng (stagger)** và phối hợp **kỹ năng riêng của từng mèo** — không còn mèo stat-stick đánh chung 1 `slash_arc`.
3. **Sưu tầm công bằng & Tỉ lệ cơ thể ấn tượng.** Mọi vé Gacha cày được trong game (single-player fair, không pay-to-win); đơn vị hiếm phải **khác biệt rõ rệt** (từ mèo làng `1.0×` đến **Mèo Rồng Lửa `2.5×` biết bay khè lửa** và **Boss thu phục**).
4. **Sâu hơn rộng — 1 chương 9.5/10 hơn 10 chương 5/10.** Cắt bỏ minigame rời rạc; mọi hoạt động phụ (câu cá, nấu bento, đào hang pha lê) phải phục vụ trực tiếp cho **khám phá, trang bị, triệu hồi hoặc đánh Boss**.
5. **100% màn hình ngang tràn viền, chữ luôn sắc nét.** Không crop CSS hay thu nhỏ modal `0.75×` trên điện thoại; camera mở rộng theo tỉ lệ thật (`16:9` → `20:9`), mọi menu/thoại/túi đồ dùng **DOM pixel crisp**.

## Core loop
```
[Nhận Quest & Chuẩn bị ở Làng]
       │ (nấu Bento, đổi đội hình, quay Gacha)
       ▼
[Khám phá Map / Vượt Biển / Hang Động] ──▶ [Tương tác cây, rương, NPC, câu cá, đào quặng]
       │ (mở cổng/đèn hiệu, gặp quái tuần tra)
       ▼
[Combat Real-Time + Kỹ năng Đội Mèo] ──▶ [Đền Thờ Boss: Intro → Né đòn 2-3 Phase → Stagger]
       │ (hạ HP Boss < 10%)
       ▼
[Thu phục Boss (Lasso / Chuông Thần)] ──▶ Mở vùng đất mới + Vé Gacha + Mảnh Sao + Trang bị ──▶ quay lại Làng
```
- **Seconds:** Di chuyển 8 hướng mượt (có trượt tường), combo chém 3 đòn, dash né vùng đỏ, tương tác vật phẩm (`E` / nút chạm) — [action-combat](features/action-combat/design.md).
- **Minutes:** Dọn bãi quái, mở rương ẩn, hoàn thành bước quest NPC, kích hoạt điểm dịch chuyển, gọi Ultimate đội mèo — [quest-overworld](features/quest-overworld/design.md).
- **Session and between sessions:** Đánh & thu phục Boss chương ([boss-taming](features/boss-taming/design.md)), quay **Đền Chuông Vàng** săn SR/SSR/Mythic ([gacha-summon](features/gacha-summon/design.md)), nâng sao & giong thuyền sang quốc gia mới.

## Feature index

| Feature | Status | Scope | Summary | Docs |
|---|---|---|---|---|
| Action combat & party AI | in progress | MVP | Chiến đấu top-down real-time: combo 3 đòn, dash i-frame, skill từng role, Mèo Rồng `2.5×` biết bay | [design](features/action-combat/design.md) |
| Overworld & quest gating | designed | MVP | 4 vùng Ch.1 liên thông, cổng dịch chuyển, NPC `!`/`?`, rương/vật phẩm tương tác, khóa mở map theo truyện | [design](features/quest-overworld/design.md) |
| Multi-phase boss & taming | designed | MVP | Intro cutscene, thanh stagger, đòn telegraph 2–3 phase, minigame **Chuông/Lasso** thu phục Boss về đội | [design](features/boss-taming/design.md) |
| Golden Bell gacha shrine | designed | MVP | Triệu hồi single-player công bằng (R/SR/SSR/Mythic), pity 10/50, vé cày từ map/quest/boss | [design](features/gacha-summon/design.md) |
| Responsive landscape shell | idea | MVP | Camera tràn `16:9`–`20:9`, floating touch joystick/skill trong suốt, modal DOM pixel sắc nét | — |
| Web audio & adaptive BGM | idea | MVP | Màn chào *Tap to Enter*, nhạc động theo vùng/combat/boss, foley va chạm punchy | — |
| Sea voyage & islands | idea | later | Chèo thuyền từ *Sunset Harbor* sang các đảo/vương quốc Ch.3–Ch.9 (thủy chiến/câu cá biển sâu) | — |
| Integrated fishing & cooking | idea | later | Tích hợp câu cá & nướng bento ngay bên bờ ao/lửa trại để chế mồi gọi Boss & buff trước dungeon | — |
| Crystal cavern dungeon | idea | later | Chuyển `CavernScene` thành hang top-down nhiều tầng kiếm Đá Sao & Cổ Vật có perk thật | — |
| Star upgrade & gear forge | idea | later | Nâng sao bằng mảnh trùng, rèn mũ/vũ khí có chỉ số & hiệu ứng nguyên tố | — |
| Cottage base & nursery | idea | later | Nhà Mèo nghỉ ngơi, trưng bày cúp Boss & cổ vật, ấp mèo con cộng buff bị động thật | — |
| Boss Rush & Weekly Arena | idea | later | Đấu liên hoàn có phòng nghỉ chọn buff (roguelite) & đấu trường tuần có modifier thật | — |

## Milestones
1. **M0 — Ổn định v2 (`main`):** Đã vá sạch bug P0/P1 (mèo kẹt ao `i = 2`, Boss Rush tụt đội hình, AI quay trái, audio unlock + YT fallback, nối dây Relic/Kitten/Weekly Arena, sanitize save) · *done when:* `typecheck` + `113` tests + `build` + `verify:visual` xanh `0` lỗi.
2. **M1 — Greybox Core Combat & Landscape Camera:** `WorldScene` khung sạch + di chuyển 8 hướng trượt tường + combo/dash + 2 mèo AI + 1 quái có telegraph + camera responsive ngang + touch nổi · *done when:* 1 người chơi né được 5 đòn liên tiếp ở 60 FPS trên PC & mobile ngang `844×390`.
3. **M2 — Ch.1 Vertical Slice (Playable Demo):** Đủ 4 khu Ch.1 (*Whisker Village, Whispering Meadow, Sunset Pier, Crow Ruin*), chuỗi 5 quest chính tuyến có NPC, 15+ vật phẩm tương tác, rương ẩn, Boss **Baron Crow** 2 phase có intro cutscene + **thu phục được** · *done when:* người chơi mới chơi từ đầu đến lúc bắt xong Baron Crow trong 15–20 phút mà không cần hướng dẫn ngoài.
4. **M3 — Gacha, Mèo Rồng & Ch.2–Ch.3 (Biển cả):** Đền Chuông Vàng có pity, ra mắt **Pyro Whisker Wyrm (`2.5×`, bay khè lửa)**, mở *Mossy Aqueduct* (Ch.2) & *Sunset Harbor* có thuyền vượt biển (Ch.3) · *done when:* quay đủ pity nổ SSR/Mythic, Mèo Rồng khè lửa AoE mượt 60 FPS, chèo thuyền cập bến đảo Ch.3.
5. **M4 — Mở rộng Vương quốc Ch.4–Ch.10 & Endgame:** Tái sử dụng toàn bộ asset Ch.4–Ch.10 (mỗi sprint 1 vùng đất hoàn chỉnh), Boss Rush roguelite, Save v2 migration, đóng gói Web / Steam / Capacitor.

## Screens and flow
```
Boot → Title ("Chạm để vào ♪" mở khóa audio) → WorldScene (Overworld / Dungeon / Boss Arena)
                                                  ⇄ DOM Overlays (Map, Quest, Squad, Gacha, Bag, Settings)
                                                  ⇄ Cutscene / Dialogue Overlay (tranh truyện HD + chân dung)
```

## Direction
- **Art & Palette:** Giữ trọn chuẩn pixel art v2 (`#1e1722` outline, `pixelArt: true`, `roundPixels: true`, alpha nhị phân `[0, 255]`, warm-sunset + earthy-olive + deep-teal). Mọi vùng nguy hiểm dùng **telegraph đỏ cam viền sáng `#ff5a5f`**; vùng hồi máu/an toàn dùng **ngọc lục bảo `#5be39d`**.
- **Audio:** Giải thích mượt giới hạn autoplay trình duyệt bằng nút/màn chào vào game; nhạc chuyển lớp êm giữa *Thám hiểm → Giao chiến → Boss Phase 2* (`Web Audio` lookahead clock, thang âm lượng dB `[ASSUMPTION]`).
- **Localization:** Song ngữ **Tiếng Việt (`vi`) & Tiếng Anh (`en`)** cho 100% thoại, quest, tên skill, lore Boss.

## Decisions

| ID | Date | Decision | Alternatives considered | Why | Affects |
|---|---|---|---|---|---|
| D-001 | 2026-12-06 | Chọn **Hướng A: Top-Down Action RPG** (*Wildaria × Zelda*) cho v3 | Hướng B (Side-view *Ninja School / Hollow Knight*); Hướng C (nâng cấp lane battle cũ) | Phù hợp nhất với mục tiêu khám phá map rộng, đi biển, tương tác vật phẩm, bắt Boss & tái sử dụng ~85% asset vườn/cây/ao/mèo/boss hiện có | [action-combat](features/action-combat/design.md), [quest-overworld](features/quest-overworld/design.md), [boss-taming](features/boss-taming/design.md) |
| D-002 | 2026-12-06 | Chốt **PC Web + Mobile Landscape-first** (tràn màn 100%, bỏ `PortraitDeck` nâu) | Giữ màn dọc CSS crop `480×270`; Hybrid ngang + dọc | Trên iPhone `390×844`, `PortraitDeck` ăn `50.7%` chiều cao, `fill` xén `47.3%` map còn `fit` co chữ xuống `4.5 CSS px` không đọc nổi | [ARCHITECTURE](ARCHITECTURE.md) |
| D-003 | 2026-12-06 | **Tái kiến trúc chọn lọc ("Clean Core v3")** thay vì viết lại từ 0 | Đập bỏ toàn bộ repo; chỉ vá chồng lên `GardenScene` 6,160 dòng | `public/assets/` (`119` files), `src/fx/` và `src/systems/` (`9,334` dòng pure TS) rất tốt; nút thắt chỉ nằm ở `src/scenes/` monolith (`32,019` dòng) | [ARCHITECTURE](ARCHITECTURE.md) |
| D-004 | 2026-12-06 | Tích hợp **Gacha single-player công bằng** (có pity) + **Mèo Mythic khổng lồ biết bay** + **Thu phục Boss** | Chỉ mua mèo thẳng bằng xu trong shop | Tạo động lực sưu tầm dài hạn, khoảnh khắc vỡ òa khi mở ra *Mèo Rồng Lửa `2.5×`* hoặc bắt được Boss chương | [gacha-summon](features/gacha-summon/design.md), [boss-taming](features/boss-taming/design.md) |
| D-005 | 2026-12-06 | Áp dụng **Vertical Slice**: hoàn thiện Ch.1 đạt 9.5/10 trước khi mở rộng Ch.2–10 | Làm dàn trải cả 10 chương & 7 minigame cùng lúc | Tránh lặp lại lỗi *rộng 1 km, sâu 1 cm* của v2; học bài học scope 5 năm của *Wildaria* | [quest-overworld](features/quest-overworld/design.md) |
| D-006 | 2026-12-06 | Vá sạch bug P0/P1 trên v2 `main` trước khi dựng base v3 | Bỏ mặc v2 để viết v3 ngay | Đảm bảo bản live trên GitHub Pages & nhánh làm việc cùng anh Thành (`thanh52`) luôn ổn định, chơi mượt | [ARCHITECTURE](ARCHITECTURE.md) |

## Open questions
- **Assumptions to confirm:**
  - `[ASSUMPTION]` Tổng thời lượng chiến dịch mục tiêu 15–25 giờ (10 chương × 1.5–2.5h)?
  - `[ASSUMPTION]` Tỉ lệ màn dọc trên mobile: hiện màn nhắc xoay ngang (*Rotate to Landscape*) hay cho phép xoay dọc tạm chỉ khi mở Menu/Gacha?
  - `[ASSUMPTION]` Số mèo đồng hành ra sân cùng Mochi là **3 con** (đổi nóng từ team 6 con) hay **4 con** chạy theo cùng lúc?
- **Risks:**
  - *Art animation cost:* Mèo hiện có 6 frame/con; thêm animation đánh 3 hướng / bay / khè lửa cho Mythic cần nâng cấp `tools/generate_sprites.py` từng đợt (kiểm chứng ngay ở M1 với 3 mèo + 1 Mèo Rồng).
  - *Scope creep:* Ôm thêm tính năng sea combat hay procedural world quá sớm sẽ kéo dài M2 → khóa cứng M2 ở **4 map hand-crafted Ch.1**.
  - *Mobile performance:* Nhiều hiệu ứng lửa/hạt + cỏ tương tác trên điện thoại tầm trung → kiểm chứng FPS sớm với object pooling & giới hạn hạt.

## Change log
- **0.2 (2026-12-06):** Dựng Milestone M1 trên nhánh `feature/v3-action-rpg` (`WorldScene`, `combatSim`, `worldGrid`, `V3HudShell`, *Pyro Wyrm* `2.5×` preview); `action-combat` chuyển sang `in progress`.
- **0.1 (2026-12-06):** Phiên bản nháp đầu tiên cho định hướng v3 (Top-Down Action RPG, PC + Mobile Landscape-first, Vertical Slice Ch.1); ghi nhận `D-001`–`D-006` và thiết kế 4 feature cốt lõi ([action-combat](features/action-combat/design.md), [quest-overworld](features/quest-overworld/design.md), [boss-taming](features/boss-taming/design.md), [gacha-summon](features/gacha-summon/design.md)).
