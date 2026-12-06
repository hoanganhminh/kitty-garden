# Overworld & quest gating

**Status:** designed · **Updated:** 2026-12-06 · [GDD](../../GDD.md)

Biến thế giới từ 1 khu vườn độc lập + menu chọn sẵn 30 ải thành **chuỗi vùng đất liên thông có cốt truyện, NPC giao nhiệm vụ, vật phẩm tương tác thật và cổng/tàu mở map**. Chương 1 (Vertical Slice) gồm **4 vùng hand-crafted** liên kết liền mạch, đủ để người chơi cảm nhận trọn vòng đời phiêu lưu: *nhận chuyện → khám phá → giải đố/thu thập → mở cổng → hạ Boss*. Phục vụ Pillar #1 (*Khám phá có dẫn dắt, mở map có giá trị*) và Pillar #5 (*Chiều sâu hơn số lượng*).

## Rules
1. **Bố cục 4 vùng Chương 1 (`16×16 px` collision grid — 0 điểm spawn lỗi):**
   - **Whisker Village** (`960×540`): Căn cứ an toàn — Nhà Mèo, Đền Gacha Chuông Vàng, Lửa Trại (nấu Bento & hồi máu), Ao Koi (câu cá), Bảng Nhiệm Vụ, **Cụ Mèo Trưởng Làng (*Elder Matcha*)**.
   - **Whispering Meadow** (`1280×720`): Đồng cỏ cao tương tác, rương gỗ/bạc, bụi quả hồi máu, cây rung rơi hạt/xu, đền cổ kích hoạt điểm dịch chuyển, 3 bãi quái (*Grumpy Crow*, *Moss Slime*) và **Cổng Đá Rêu** khóa bằng Quest #3.
   - **Sunset Pier** (`960×540`): Bến cảng hoàng hôn, ngư dân NPC (*Midnight*), điểm câu cá biển (cần câu thu mồi gọi Boss phụ), **Con Thuyền Gỗ hỏng** (mở khóa sang Ch.3 *Sunset Harbor* sau khi xong Ch.2!).
   - **Crow Ruin Shrine** (`960×540`): Khu phế tích có 2 công tắc cột chuông (đánh kích hoạt để hạ hàng rào), điểm hồi sức trước cửa, và **Đấu trường Boss Baron Crow**.
2. **Tương tác vật phẩm trên map (`E` / Click gần / Nút ngữ cảnh hiện icon rõ):**
   - Mọi vật thể tương tác được đều có **viền highlight vàng nhạt** khi Hero tiến vào bán kính `28 px` và nhãn ngắn (`MỞ RƯƠNG`, `NÓI CHUYỆN`, `CÂU CÁ`, `RUNG CÂY`, `KÍCH HOẠT`).
   - Rương báu lưu trạng thái đã mở (`openedChests[]`), thưởng xu + trang bị + **Vé Chuông Vàng**.
   - Vật phẩm tiêu hao / tài nguyên (cá, quả, gỗ, quặng pha lê) tái sinh theo chu kỳ vùng (`300 s` hoặc qua ngày `[ASSUMPTION]`).
3. **Chuỗi 5 Quest chính tuyến Chương 1 (gating chặt, không cho skip sang Boss ngay):**
   - `Q1_WAKE`: Nói chuyện với *Elder Matcha* (biết **Vương Miện Cá Mòi Vàng** bị Baron Crow đánh cắp + cắt cảnh Prologue).
   - `Q2_FIRST_BLOOD`: Ra *Whispering Meadow*, thu phục/mời *Sesame* vào đội, dọn 1 bãi quái Quạ & mở rương đầu tiên → nhận **3 Vé Chuông Vàng** (hướng dẫn quay Đền Gacha).
   - `Q3_PIER_SUPPLIES`: Tới *Sunset Pier*, câu 1 con cá & nướng 1 hộp Bento tại Lửa Trại → *Midnight* trao **Chìa Chuông Đồng** mở cổng *Crow Ruin Shrine*.
   - `Q4_BELL_PUZZLE`: Kích hoạt 2 cột chuông trong *Crow Ruin* (hạ nhóm lính gác) → mở cửa Đấu trường Boss.
   - `Q5_BARON_CROW`: Đánh bại (& thử thu phục) **Baron Crow** → cắt cảnh Epilogue Ch.1, mở **Cầu Nước Rêu (Ch.2)** & mở khóa **Dịch chuyển nhanh** giữa mọi cột đèn đã thắp.
4. **Dịch chuyển & Mốc bản đồ (Waystones):**
   - Chạm cột đèn đá xanh → thắp sáng vĩnh viễn (`unlockedWaystones[]`), hồi 100% HP đội hình và cho phép dịch chuyển từ bản đồ DOM.
   - Tọa độ landmark sinh từ **cùng 1 file dữ liệu region** (loại bỏ hoàn toàn lỗi lệch tọa độ như `campfire` ở v2!).
5. **Chỉ dẫn trực quan không rối mắt:**
   - NPC có dấu **`!` vàng** (quest mới), **`?` xám** (đang làm), **`?` vàng** (trả quest).
   - Góc trên trái hiển thị đúng **1 dòng mục tiêu hiện tại** + mũi tên la bàn nhỏ chỉ hướng cổng/mục tiêu.

## Numbers
*(Mọi con số là `[ASSUMPTION]` khởi đầu cho M2.)*

| Name | Value | Unit | What to watch in playtests |
|---|---|---|---|
| Collision tile size | `16 × 16` | px | Đường đi tối thiểu rộng ≥ `3` tile (`48 px`) để mèo không vướng |
| Interact prompt radius | `28` | px | Có hay bấm nhầm vật bên cạnh không? |
| Ch.1 total walkable area | `~3.2` | × `960×540` screens | Chạy qua hết mất ~2–3 phút, có bị trống trải? |
| Chests in Ch.1 | `8` (5 gỗ, 2 bạc, 1 vàng) | chests | Thưởng đủ **10 Vé Chuông Vàng** (1 lượt pity SR+ đầu tiên!) |
| Waystones in Ch.1 | `4` (1 mỗi vùng) | pillars | Giảm đi bộ lặp lại sau khi đã khám phá |
| Resource respawn timer | `300` | s | Đủ để quay lại farm mà không đứng chờ tại chỗ |
| Region fade transition | `240` | ms | Bayer dither nhanh, không làm đứt nhịp chạy |

## Edge cases
- **Dịch chuyển / chuyển cổng:** Luôn đặt Hero tại `spawnTile` được unit test xác nhận là tile đi được (`0` va chạm nước/tường).
- **Trả quest khi túi đầy / đã hoàn thành điều kiện trước lúc nhận:** Tự động ghi nhận ngay (retroactive check với key item/cột chuông đã bật).
- **Thoát game giữa *Crow Ruin*:** Load lại đặt Hero ở Waystone gần nhất đã kích hoạt, giữ nguyên các cột chuông & rương đã mở.
- **Tàu vượt biển (Ch.3+):** Ở M2, bấm vào thuyền hỏng hiện thoại rõ điều kiện mở khóa (*"Hoàn thành Ch.2 Cầu Nước Rêu để sửa buồm"*), tạo tò mò về đại dương phía trước.

## Open questions
- `[ASSUMPTION]` Sẽ có **quest phụ (Side Quests)** ở Ch.1 ngay trong M2 (2–3 quest ngắn kiểu tìm thư thất lạc/câu cá hiếm) hay để sang M3?
- `[ASSUMPTION]` Sau này kết nối sang các nước/đảo Ch.3–Ch.9: dùng **bản đồ biển chèo thuyền mini thật** (như *Zelda Wind Waker* 2D) kết hợp **Fast Travel** sau khi đã đặt chân lần đầu?

## History
- 2026-12-06: designed (Vertical Slice Ch.1).
