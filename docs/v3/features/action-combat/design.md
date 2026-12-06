# Action combat & party AI

**Status:** in progress · **Updated:** 2026-12-06 · [GDD](../../GDD.md) · [Implementation](implementation.md) · [Testing](testing.md)

Biến giao chiến từ đẩy lane thụ động thành **hành động top-down thời gian thực sướng tay**: người chơi trực tiếp điều khiển đội trưởng Mochi chạy 8 hướng, đánh combo 3 đòn, **dash né đòn có i-frame**, đọc vòng telegraph đỏ của quái/Boss, đồng thời chiến đấu cùng **3–4 mèo đồng hành** chạy/bay sau lưng có **kỹ năng riêng theo role** và **tỉ lệ cơ thể đa dạng** (bao gồm **Mèo Rồng Lửa `2.5×` biết bay khè lửa AoE**). Phục vụ Pillar #2 (*Chiến đấu bằng kỹ năng + Đội hình mèo sống động*) và Pillar #3 (*Tỉ lệ cơ thể ấn tượng*).

## Rules
1. **Di chuyển 8 hướng mượt:** Chuẩn hóa vector chéo (`len = 1`), luôn có **trượt tường theo trục (`axis sliding`)** và kiểm tra đẩy ra điểm đi được gần nhất nếu bị knockback sát mép nước/tường.
2. **Combo 3 đòn của Hero (`Space` / Click trái / Nút Attack):**
   - Nhát 1 (chém ngang nhanh) → Nhát 2 (chém ngược rộng hơn) → Nhát 3 (chém mạnh `1.45×` ATK, đẩy lùi, tạo hitstop & hồi thêm năng lượng Ultimate).
   - Cửa sổ nối combo là `0.55 s`; quá thời gian reset về nhát 1. Cho phép **input buffering `0.14 s`**.
3. **Dash né đòn (`Shift` / `K` / Nút Dash):**
   - Lướt theo hướng di chuyển (hoặc hướng đang nhìn), cấp **i-frame (bất tử tạm thời)** trong suốt pha lướt.
   - **Perfect Dodge:** Né xuyên qua vùng telegraph trong `0.15 s` trước khi đòn nổ sẽ kích hoạt slow-mo nhẹ `0.18 s`, tóe tia vàng, +`20` Nộ đội hình và reset `50%` cooldown Skill Hero.
4. **Role & Kỹ năng thật của mèo đồng hành (3 con ra sân + 3 con dự bị đổi nóng `[ASSUMPTION]`):**
   - `tank`: Khiêu khích (taunt) bán kính `72 px`, dựng khiên chặn `35%` sát thương.
   - `dps` / `rogue`: Lao sau lưng mục tiêu, tỉ lệ bạo kích cao + vệt chém riêng.
   - `mage` / `ranged`: Giữ khoảng cách `64–96 px`, **bắn đạn phép thật** (cầu trà xanh, tia sao, tên san hô) — không dùng `slash_arc` cận chiến.
   - `support`: Đặt **vòng hồi máu / buff ATK** dưới đất cho Hero & đồng đội thấp HP nhất.
   - `mythic_aerial` (vd: **Pyro Whisker Wyrm — Mèo Rồng Lửa**): Bay lơ lửng (`zOffset = 14 px`, bóng đổ riêng, **không bị chặn bởi ao/suối/hố nhỏ**), kích thước **`2.5×`**, đánh thường phun cầu lửa nổ nhỏ; **Ultimate** quét cột lửa hình nón `120 px` gây sát thương lớn + **Burn DoT**.
5. **Bấm gọi Ultimate đồng hành (`1`/`2`/`3` hoặc chạm chân dung góc phải):** Khi thanh Nộ đạt `100`, kích hoạt đòn đặc trưng của mèo kèm flash ngắn `0.15 s`, tên chiêu và hiệu ứng hạt rõ ràng.
6. **Telegraph & Hitstop:** Mọi đòn nặng của quái/Boss **bắt buộc** hiển thị vùng cảnh báo đỏ (`circle`, `cone`, hoặc `line`) nạp dần từ `0% → 100%` trước khi gây sát thương.

## Numbers
*(Tất cả giá trị khởi đầu đều là `[ASSUMPTION]` để tinh chỉnh ở Milestone M1.)*

| Name | Value | Unit | What to watch in playtests |
|---|---|---|---|
| Hero base speed | `84` | px/s | Có đủ nhanh để đi bộ né vòng đỏ nhỏ không? |
| Combo hit 1 / 2 / 3 mult | `1.0 / 1.15 / 1.45` | × ATK | Nhát 3 có đủ hấp dẫn để không spam dash-cancel? |
| Combo chain window | `0.55` | s | Có bị gãy combo vô lý khi đổi mục tiêu? |
| Dash distance / duration | `54` / `0.18` | px / s | Có vượt khỏi vòng AoE Boss cơ bản? |
| Dash i-frame / cooldown | `0.22` / `1.6` | s | Có quá dễ spam bất tử hay quá bí? |
| Perfect Dodge bonus energy | `+20` | ult pts | Người chơi giỏi có được thưởng rõ rệt? |
| Hitstop (normal / crit / ult) | `0.02 / 0.045 / 0.12` | s | Đòn có lực mà không gây cảm giác giật lag? |
| Active companions on field | `3` | cats | Màn hình có thoáng, đọc được telegraph? |
| Mythic Dragon Cat scale | `2.5` | × (`80×80` px) | Trông oai vệ nhưng không che kín Hero/Boss? |
| Dragon flame cone range / DoT | `120` px / `6%` HP×`3s` | px / dmg | Quá bá đạo hay xứng đáng bậc Mythic? |
| Burn / Chill duration | `3.0` / `2.5` | s | Có khuyến khích phối hệ nguyên tố? |

## Interactions
- [boss-taming](../boss-taming/design.md): Đòn combo 3, Perfect Dodge counter và Ultimate cộng sát thương **Poise/Stagger** để làm choáng Boss.
- [quest-overworld](../quest-overworld/design.md): Mèo đồng hành giữ đội hình bám theo Hero khi rời giao chiến; hạ quái cập nhật tiến độ quest.
- [gacha-summon](../gacha-summon/design.md): Bậc `R/SR/SSR/Mythic` quyết định số kỹ năng mở khóa & tỉ lệ scale (`1.0×` → `2.5×`).

## Edge cases
- **Hero gục (`HP <= 0`):** Không xóa save hay trừ bento; hiện hiệu ứng ngã, tự động hồi sinh về **Lửa Trại / Điểm dịch chuyển gần nhất** với 100% HP (Boss đang đánh sẽ reset phase).
- **Đồng hành gục:** Rút về dạng hồn mèo hồi sức `15 s` rồi tự quay lại trận; không mất vĩnh viễn.
- **Đạn bay ra ngoài mép vùng / chạm tường cứng:** Trả về `objectPool` ngay, tóe hạt va chạm nhỏ.
- **Spam phím khi đang mở UI / Cutscene:** Tạm dừng `combatSim` hoàn toàn (`paused = true`), xóa input buffer.
- **Mèo bay (`mythic_aerial`) khi Hero đứng trong nhà (`Cottage`):** Thu nhỏ gọn về `1.4×` dạng *mini-hover* để không chắn trần nhà `[ASSUMPTION]`.

## Open questions
- `[ASSUMPTION]` Có cho phép **đổi nhân vật điều khiển trực tiếp** sang bất kỳ mèo nào trong party (kiểu *Genshin*), hay luôn điều khiển Mochi + 3 mèo AI + gọi Ultimate? *(M1 ưu tiên Mochi + gọi Ultimate trước để giữ gọn animation.)*
- `[ASSUMPTION]` Đánh thường tự khóa nhẹ (`soft auto-aim` `±25°`) hướng về quái gần nhất trên Mobile Landscape để dễ bấm 1 ngón?

## History
- 2026-12-06: M1 core simulation & playable slice landed on `feature/v3-action-rpg` (`src/v3/`).
- 2026-12-06: designed (M0 → M1 blueprint).
