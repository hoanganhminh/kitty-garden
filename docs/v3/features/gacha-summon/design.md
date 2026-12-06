# Golden Bell gacha shrine

**Status:** designed · **Updated:** 2026-12-06 · [GDD](../../GDD.md)

Hệ thống triệu hồi **100% single-player công bằng (không nạp tiền thật)** đặt tại **Đền Chuông Vàng** trong *Whisker Village*. Người chơi dùng **Vé Chuông Vàng (*Golden Bell Tickets*)** kiếm từ mở rương, hoàn thành quest, hạ Boss lần đầu, đào Hang Pha Lê và Thử Thách Tuần để quay ra mèo hiếm từ `R` đến **`MYTHIC` khổng lồ biết bay** (tiêu điểm: **Pyro Whisker Wyrm — Mèo Rồng Lửa `2.5×`**). Phục vụ Pillar #3 (*Sưu tầm công bằng & Tỉ lệ cơ thể ấn tượng*).

## Rules
1. **Tiền tệ & Nguồn kiếm (không khóa sau paywall):**
   - `1` lượt quay = `1` **Vé Chuông Vàng** (hoặc **`180` Xu Cá** quy đổi trực tiếp `[ASSUMPTION]`).
   - Quay `10` lượt cùng lúc = `10` vé, **giữ đúng luật pity** và có hiệu ứng rung chuông liên hoàn + nút `Skip`.
   - Nguồn vé miễn phí: Quest chính Ch.1 (`+10` vé đảm bảo), rương ẩn trên map, hạ Boss lần đầu (`+3` vé/boss), Thử Thách Tuần (`+2..5` vé/tuần), chế tạo từ Đá Sao trong Hang Pha Lê.
2. **4 bậc hiếm & khác biệt gameplay rõ rệt:**
   - **`R` (Thường — `1.0×`):** Mèo cơ bản (Sesame, Cloud, Cinnamon...), `1` đòn đánh + `1` passive nhỏ.
   - **`SR` (Tinh Anh — `1.15–1.25×`):** Mèo chuyên role (Matcha, Midnight, Sakura, Lady Whisker...), `1` Skill chủ động + `1` Passive.
   - **`SSR` (Sử Thi — `1.4–1.55×`):** Mèo đặc biệt (Golden Fortuna, Lavender Starwitch, Jade Monk...), `1` Skill chủ động + **Ultimate cắt cảnh ngắn** + hiệu ứng nguyên tố.
   - **`MYTHIC` (Thần Thoại — `2.2–2.8×`, bay / hào quang riêng):** *Pyro Whisker Wyrm* (Mèo Rồng Lửa bay khè lửa), kế tiếp ở M4: *Glacier Phoenix Cat* (Mèo Phượng Hoàng Băng), *Astral Sovereign Cat* (Mèo Thiên Hà).
3. **Hệ thống Pity minh bạch (luôn hiển thị bộ đếm trên UI, lưu trong `Save v2`):**
   - **SR+ Pity (`10` lượt):** Tối đa 9 lượt `R` liên tiếp; lượt thứ `10` **chắc chắn `SR` trở lên** (nếu quay ra `SSR`/`MYTHIC` cũng reset bộ đếm `SR+`).
   - **Soft Pity (`40` → `49` lượt):** Mỗi lượt tăng thêm `+5%` tỉ lệ ra `SSR`/`MYTHIC`.
   - **Hard Pity (`50` lượt):** Lượt thứ `50` **chắc chắn `SSR` hoặc `MYTHIC`**.
   - **Mythic Guarantee (`100` lượt):** Lần nổ Hard Pity thứ `2` (nếu lần đầu là `SSR`) **chắc chắn `MYTHIC`**!
4. **Trùng mèo → Mảnh Sao (`Star Shards`) — Không có lượt quay vô nghĩa:**
   - Quay trùng mèo đã sở hữu tự động chuyển thành **Mảnh Sao** của mèo đó (`R: +5`, `SR: +10`, `SSR: +20`, `MYTHIC: +30`) để nâng cấp từ **★1 → ★5** (mở khóa thêm sát thương skill & hào quang ngoại hình).
   - Khi mèo đã đạt **★5 tối đa**, mảnh dư đổi thành **Xu Chuông (*Bell Tokens*)** để mua thẳng **mèo/mũ/vũ khí mong muốn** trong tiệm Đền!
5. **Trình diễn quay thưởng (Juice):**
   - Rung chuông vàng theo bậc cao nhất trong đợt quay: ánh sáng **xanh (`R`) → tím (`SR`) → vàng rực (`SSR`) → đỏ kim + bóng cánh rồng bay ngang (`MYTHIC`)**, kèm âm thanh `SoundEngine` leo thang & rung màn nhẹ (tắt khi bật `reducedMotion`).

## Numbers
*(Mọi con số là `[ASSUMPTION]` để kiểm chứng phân phối bằng test 100,000 lượt trong `gachaSim`.)*

| Name | Value | Unit | What to watch in playtests |
|---|---|---|---|
| Base rate `R` | `78.5` | % | Cảm giác roll đầu game có bị toàn rác? |
| Base rate `SR` | `17.0` | % | Thường ra 1–2 `SR` mỗi 10-pull |
| Base rate `SSR` | `3.5` | % | Cao hơn gacha thương mại để hợp game offline |
| Base rate `MYTHIC` | `1.0` | % | Đủ hiếm để vỡ òa, vẫn chạm được bằng cày |
| SR+ Hard Pity | `10` | pulls | Khớp đúng 10 vé miễn phí của Ch.1! |
| Soft Pity start / step | `40` / `+5` | pull / % | Nổ trung bình quanh lượt `38–44` |
| SSR+ Hard Pity | `50` | pulls | Người chơi hoàn thành Ch.1–Ch.2 chắc chắn có SSR+ |
| Mythic Guarantee | `100` | pulls | Đảm bảo sở hữu Mèo Rồng không bị xui vô hạn |
| Ticket coin price | `180` | coins | Cân bằng với thu nhập ~`250–400g` mỗi 15 phút |
| Star upgrade cost (★1→★5) | `10 / 20 / 35 / 50` | shards | Tiến trình dài hạn rõ rệt, +`12%` stat/sao |

## Interactions
- [action-combat](../action-combat/design.md): Mèo mới quay ra có thể bấm **`ĐƯA VÀO ĐỘI NGAY`** ngay trên màn kết quả triệu hồi.
- [quest-overworld](../quest-overworld/design.md): Quest `Q2_FIRST_BLOOD` tặng 3 vé hướng dẫn quay lần đầu; rương ẩn Ch.1 tặng thêm 7 vé.
- [boss-taming](../boss-taming/design.md): **Boss chương không nằm trong pool Gacha** — phải tự tay đánh & thu phục để giữ giá trị kỹ năng.

## Edge cases
- **Crash / F5 giữa animation mở chuông:** Kết quả quay được **commit & lưu Save ngay khi trừ vé** (trước khi chạy animation) để không mất vé và không roll-scum vô ý.
- **Lịch sử quay (`pullHistory`):** Lưu tối đa `50` lượt gần nhất (vòng đệm) để tránh phình `localStorage`.
- **Tài khoản bật `reducedMotion`:** Bỏ flash toàn màn & rung màn hình, thay bằng fade mượt hiện thẻ.
- **RNG kiểm thử được:** `gachaSim.rollPull(state, banner, rng)` nhận hàm `rng` thuần để Vitest kiểm tra chính xác pity 10/50/100 và bảo toàn tổng xác suất = `100%`.

## Open questions
- `[ASSUMPTION]` Có thêm **1 lượt `SR` chọn tự do** khi hoàn thành Quest Ch.1 (tránh người chơi bị thiếu tank/healer)?
- `[ASSUMPTION]` Banner xoay vòng theo tuần (tăng tỉ lệ *Mèo Rồng Lửa* vs *Mèo Phượng Hoàng Băng*) hay cho người chơi **tự chọn banner mong muốn (Target Wishlist)** bất kỳ lúc nào vì là game single-player? *(Nghiêng về **Target Wishlist** để tôn trọng thời gian người chơi!)*

## History
- 2026-12-06: designed (fair single-player pity & Mythic tier).
