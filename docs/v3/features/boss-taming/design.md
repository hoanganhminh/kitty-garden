# Multi-phase boss & taming

**Status:** designed · **Updated:** 2026-12-06 · [GDD](../../GDD.md)

Xóa bỏ hoàn toàn cảnh *"Boss tự dưng lòi ra rồi chết cụt lủn"*. Mỗi Boss là một **nhân vật có lai lịch, màn giới thiệu điện ảnh, thanh Poise (Choáng), 2–3 phase đòn đánh telegraph đòi hỏi kỹ năng né**, và đặc biệt khi suy yếu có thể **thu phục bằng kỹ năng (*Chuông Thần / Dây Lasso*)** để gia nhập đội hình người chơi như một **Linh Thú Boss** độc nhất! Phục vụ Pillar #2 (*Kỹ năng*) và Pillar #3 (*Sưu tầm ấn tượng*).

## Rules
1. **Cinematic Boss Intro (lần gặp đầu tiên — cho phép bấm giữ `Skip` khi đánh lại):**
   - Bước qua cửa Đấu trường → khóa cửa bằng rào năng lượng, tạm dừng combat, camera trượt tới Boss (`0.8 s`).
   - Hiển thị **dải banner tên + danh hiệu + chân dung pixel** (vd: *BARON CROW — BÁ TƯỚC CÁ MÒI SA ĐỌA*) kèm **2–3 câu thoại ngắn** giải thích *hắn là ai & tại sao phải đánh*.
   - Nhạc chuyển sang **Boss Theme** (`Crow Fanfare` cho Ch.1).
2. **Mẫu hình chiến đấu 2 Phase — Ví dụ chuẩn Ch.1: Baron Crow (`HP = 900` `[ASSUMPTION]`):**
   - **Phase 1 (`100% → 50% HP`):**
     - *Peck Lunge:* Vẽ vệt đỏ thẳng (`0.65 s`), lao tới mổ `1` lần.
     - *Feather Fan:* Bắn 3 lông vũ hình quạt (`0.75 s` báo trước).
     - *Crow Call:* Gọi tối đa `2` *Grumpy Crow* (cooldown `14 s`).
   - **Chuyển Phase (`50% HP`):** Hét gầm đẩy nhẹ + rung màn hình `0.25 s`, chuyển nền trời rực cam, nhạc tăng nhịp trống.
   - **Phase 2 (`50% → 0% HP`):**
     - *Royal Dive:* Bay lên khỏi bóng (`0.9 s` vòng đỏ đuổi theo Hero `0.5 s` rồi khóa chỗ), lao xuống nổ AoE (`radius = 48 px`).
     - *Whirlwind Cloak:* Xoay áo choàng bắn 6 lông vũ `360°`.
     - *Double Lunge:* Lao 2 nhịp liên tiếp (phạt người spam dash quá sớm).
3. **Thanh Poise / Stagger (Phá Giáp):**
   - Đòn combo 3, Perfect Dodge counter và Ultimate mèo rút thanh Poise trắng dưới thanh HP Boss.
   - Khi Poise về `0`: Boss **choáng `3.0 s`**, ngồi bệt nhấp nháy sao, nhận **`1.5×` sát thương** — tạo nhịp cao trào *né → phá giáp → dồn sát thương*!
4. **Cơ chế Thu Phục Boss (*Spirit Capture — Taming*):**
   - Khi HP Boss tụt xuống **`≤ 12%`** lần đầu trong trận (Boss vào trạng thái **Kiệt Sức — vòng vàng quay quanh** trong **`6.0 s`**):
     - Người chơi có 2 lựa chọn: **kết liễu nhanh** (nhận thưởng xu + **Mảnh Hồn Boss** đảm bảo) HOẶC bấm nút **`BẮT BOSS [F]`** để mở **Nghi Thức Thu Phục**!
     - **Nghi Thức Thu Phục (`tamingSim.ts`):** Giữ/chạm đúng vùng vàng trên **vòng Chuông/Lasso 3 nhịp** (hoặc xoay vòng Lasso quanh Boss `1` vòng nếu nâng cấp ở M3 `[ASSUMPTION]`).
     - **Thành công:** Boss biến thành quả cầu sáng bay vào đội hình → mở khóa thẻ **Companion Boss** (dạng *Mini-Boss* scale `1.35–1.65×`, có 1 chiêu đặc trưng của chính Boss đó!).
     - **Thất bại:** Boss bật dậy với **`18% HP`**, hồi `100%` Poise, rơi **+3 Mảnh Hồn** (bảo hiểm **Pity Thu Phục:** gom đủ `10` Mảnh Hồn qua các lần đánh lại chắc chắn triệu hồi được Boss — không bao giờ cay cú vì hụt tay!).
5. **Chuyển tiếp Boss Rush (khắc phục triệt để bug v2):**
   - Sau khi hạ 1 Boss trong Boss Rush: **dọn sạch 100% quái phụ/đạn/slime tách**, đưa toàn bộ Hero & mèo đồng hành về **điểm xuất phát phía trái**, đặt lại camera, mở **màn nghỉ 1 bước** (*chọn 1 trong 3 buff nhỏ + hồi HP/Nộ + nút `TRÙM TIẾP THEO ▶`*) thay vì tự flash nhảy đè boss sau `950 ms`.

## Numbers
*(Tất cả là `[ASSUMPTION]` khởi đầu cho M2.)*

| Name | Value | Unit | What to watch in playtests |
|---|---|---|---|
| Baron Crow HP / ATK | `900` / `22` | pts | Trận đầu kéo dài lý tưởng `75–120 s` |
| Telegraph min wind-up | `0.60` | s | Đủ thời gian phản xạ trên cả cảm ứng mobile |
| Poise max / Stagger duration | `180` / `3.0` | pts / s | Phá giáp được khoảng `2–3` lần mỗi trận |
| Stagger damage multiplier | `1.5` | × | Dồn combo + ulti có cảm giác "đã tay"? |
| Capture HP threshold / window | `12%` / `6.0` | % / s | Có dễ lỡ tay đánh chết trước khi kịp bấm bắt? *(chặn chết ở 1 HP trong `1.5 s` đầu tiên khi vừa chạm `12%`!)* |
| Capture minigame rings | `3` | rings | Tỉ lệ thành công mục tiêu: ~`45%` lần đầu, ~`85%` khi quen tay |
| Capture retry boss heal | `18%` | max HP | Có đủ hồi hộp khi hụt bắt mà không kéo trận quá dài? |
| Soul Shard pity unlock | `10` (`3`/trận hụt hoặc diệt) | shards | Tối đa 4 trận chắc chắn sở hữu Boss |
| Tamed Boss companion scale | `1.35–1.65` | × | Nhỏ hơn bản Boss gốc một chút nhưng vẫn nổi bật hơn mèo `R` |

## Interactions
- [action-combat](../action-combat/design.md): Boss đọc vị trí Hero & đồng hành tank đang taunt; Boss đã thu phục gắn vào 1 trong 3 slot party active.
- [quest-overworld](../quest-overworld/design.md): Hạ Boss lần đầu mở rào, chạy cutscene Epilogue chương, mở khóa Waystone & vùng đất tiếp theo.
- [gacha-summon](../gacha-summon/design.md): Bắt trùng Boss đã sở hữu tự chuyển thành **Mảnh Sao** nâng cấp kỹ năng Boss đó (Boss chương **không** bán trong Gacha — chỉ có được bằng thực lực!).

## Edge cases
- **Đồng hành AI lỡ tay giết Boss khi đang ở ngưỡng `12%`:** Trong **`2.0 s` đầu** sau khi vào trạng thái *Kiệt Sức*, AI đồng hành tự động giữ khoảng cách và HP Boss khóa tối thiểu ở **`1`**, nhường quyền quyết định (bắt hay kết liễu) cho người chơi!
- **Bị quái phụ đánh trong lúc làm Nghi Thức Thu Phục:** Quái phụ tạm bị làm chậm `90%` (`bullet-time`) trong vòng bắt để không bị chết oan.
- **Song Trùm (Weekly Arena `double_boss`):** Thanh HP Boss hiển thị riêng 2 thanh mỏng xếp chồng; chỉ mở cửa thắng khi **cả 2 Boss** đã hạ/thu phục.

## Open questions
- `[ASSUMPTION]` Kiểu minigame bắt Boss ở M2: dùng **3 vòng timing Chuông Thần** (cực mượt cho cả phím lẫn cảm ứng mobile) hay **chạy quăng dây Lasso vòng quanh Boss** như *Wildaria* (có thể thêm như kỹ năng nâng cao cho quái thường trên map ở M3)?

## History
- 2026-12-06: designed (Baron Crow Ch.1 template + Spirit Capture).
