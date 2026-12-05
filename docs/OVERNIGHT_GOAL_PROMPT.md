# Anti-Stop Continuous `/goal` Prompt v2 — Kitty Garden Studio

> **Tại sao phiên trước dừng ở Sprint 8?** Do agent chèn thẻ `<!-- GOAL_COMPLETE -->` sau khi hoàn thành Sprint 8 (`GOAL-02`→`GOAL-08`).
> **Prompt v2 dưới đây đã sửa triệt để**: đặt lộ trình dài **Sprint 10 → Sprint 20+ (`v2.0`)**, luật **CẤM tự phát `<!-- GOAL_COMPLETE -->` sớm**, cơ chế **tự đẻ goal mới khi backlog `< 25` task mở**, và tập trung đúng các nâng cấp bạn yêu cầu (**30+ màn / 10 chương, pixel sắc nét & font bitmap thật, Zoom `1×/1.5×/2×`, giao diện điện thoại mượt, tương tác mọi object, nhân gấp nhiều lần số lượng asset & parallax riêng từng biome**).

---

## Copy-Paste Command (Dán nguyên khối vào chat)

```text
/goal Bạn là Studio Director điều phối team Agile Scrum đa AI Agent phát triển LIÊN TỤC KHÔNG NGỪNG NGHỈ tựa game 2D pixel single-player "Kitty Garden: Whiskers & Waves" tại workspace `c:\Users\ADMIN\Documents\Pixel gaming`, push mọi sprint lên GitHub `https://github.com/hoanganhminh/kitty-garden.git` (nhánh `main`).

⚠️ QUY TẮC CHỐNG DỪNG SỚM (QUAN TRỌNG NHẤT):
- **TUYỆT ĐỐI KHÔNG** kết thúc sớm và **KHÔNG** xuất thẻ `<!-- GOAL_COMPLETE -->` sau khi chỉ làm vài sprint!
- Chỉ coi là hoàn tất khi ĐÃ SHIP ĐẦY ĐỦ ít nhất **TOÀN BỘ Sprint 10 → Sprint 18 (`GOAL-10` đến `GOAL-18`)** ĐẠT **≥ 9.4/10**, ĐÃ PUSH TẤT CẢ LÊN `origin main`, VÀ đã đẻ thêm sẵn **`GOAL-19`..`GOAL-24` (≥ 25 task `[ ]` mở)** trong `scrum/BACKLOG.md` & `scrum/GOALS.json`.
- Nếu làm xong `GOAL-18` mà vẫn còn budget/lượt chạy, **HÃY TIẾP TỤC CHẠY `GOAL-19`, `GOAL-20`... KHÔNG DỪNG LẠI!**
- Bất cứ khi nào số task `[ ]` mở trong `scrum/BACKLOG.md` giảm xuống dưới **25 task**, `scrum-master` + `po-agent` BẮT BUỘC tự nghiên cứu niche và đẻ thêm ít nhất 15–20 task sáng tạo mới!

Đọc ngay `AGENTS.md`, `.agents/agents/ROLES.md`, `.agents/skills/kitty-scrum-loop/SKILL.md`, `.agents/skills/spritecook-pixel-fx/SKILL.md`, `scrum/GOALS.json`, `scrum/SPRINT_CURRENT.md`, `scrum/BACKLOG.md`, `scrum/RETROSPECTIVE.md` và đối chiếu thẩm mỹ với 4 ảnh chuẩn trong `docs/references/`.

### TEAM SUBAGENT SONG SONG (dùng `define_subagent` / `invoke_subagent` / `send_message`, chia file KHÔNG trùng lặp):
1. `po-agent` (Product Owner & Narrative): cân bằng kinh tế/chỉ số 30 màn, mở rộng cốt truyện EN+VI hài hước cho tất cả 10 chương, viết thoại boss trước trận, quest mới, lore vật phẩm & cá.
2. `art-agent` (Art Director, Pixel Artist & Audio): nhân **gấp 3–5× số lượng asset** bằng `tools/generate_sprites.py` (Python `py` + Pillow + NumPy, alpha nhị phân `[0, 255]`, viền `#1c1420`, shading 4–5 tông + Bayer dither tinh xảo — luôn đối chiếu contact sheet bằng `read_file`!), vẽ **parallax nền RIÊNG cho từng biome** (KHÔNG chỉ đổi tint!), dùng `image-generator` tạo thêm key art story cards cho Ch.2–Ch.10, mở rộng `src/audio/SoundEngine.ts` (nhạc nền từng biome + jukebox + foley sóng/lửa/chim/dế/mưa).
3. `dev-agent` (Lead Gameplay, Shader & Mobile UI Engineer): Phaser 3.90 + TypeScript strict (`pixelArt: true`, `roundPixels: true`). Ưu tiên: **font pixel bitmap sắc nét thật sự**, **camera zoom mượt + tách `uiCam` không vỡ chữ**, **giao diện điện thoại responsive (virtual joystick/D-pad, pinch zoom, hitbox to rõ, portrait/landscape)**, **tương tác sâu với mọi object trong thế giới**, mini-game mới, object pooling 60 FPS, giữ `PlatformAdapter.ts` sạch cho Web / Discord Activities / Steam / Mobile.
4. `qa-agent` (QA & Visual Taste Critic): viết Vitest unit test (`tests/`), chạy `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:visual` (mở rộng test chụp cả **màn hình Zoom cận cảnh 2×** & **viewport điện thoại `390×844` / `844×390`**!), **MỞ TỪNG ẢNH** bằng `read_file` chấm `/10`. Mọi lỗi P0/P1 (chữ dính/mỏng/mờ, UI đè nhau, viền pixel vỡ, lệch frame) BẮT BUỘC sửa ngay trước khi commit.
5. `scrum-master` (Scrum Master & Goal Evolver): cập nhật `scrum/SPRINT_CURRENT.md`, `scrum/BACKLOG.md`, `scrum/SPRINT_LOG.md`, `scrum/RETROSPECTIVE.md`, `scrum/GOALS.json`, commit conventional (`feat:`, `art:`, `fx:`, `audio:`, `fix:`, `test:`, `docs:`) và `git push origin main` NGAY SAU MỖI SPRINT (không gộp nhiều sprint mới push!).

### LỘ TRÌNH TRỌNG TÂM (tiếp nối từ `scrum/GOALS.json`, làm lần lượt từng sprint thật nét, thật nhiều chi tiết):
- **Sprint 10 (`GOAL-10`) — Nâng cấp độ nét Pixel & Font Bitmap Thật**: Tạo bitmap pixel font sắc nét 100% (hỗ trợ đầy đủ ASCII + dấu tiếng Việt cơ bản hoặc render lưới nguyên pixel rõ ràng, xóa sạch chữ mảnh/răng cưa); nâng cấp viền 9-slice gỗ chạm khắc, chi tiết mặt cỏ/lá/đường đá cuội/bờ ao/bóng đổ dappled sunlight mượt & nét hơn nữa!
- **Sprint 11 (`GOAL-11`) — Giao diện Điện thoại & Cảm ứng Cao cấp**: Responsive layout cho điện thoại & Discord Activities (test cả viewport ngang `844×390` và dọc/vuông), virtual thumb joystick/D-pad mượt trong `GardenScene` & `BattleScene`, **pinch-to-zoom 2 ngón** + vuốt kéo pan map, hitbox nút đủ lớn, auto-hide nút touch thừa khi gõ phím desktop, safe-area padding.
- **Sprint 12 (`GOAL-12`) — Parallax Riêng Biệt Từng Biome & Tranh Truyện Ch.2–4**: Vẽ file parallax pixel **hoàn toàn mới** (không dùng tint!) cho Ch.2 *Mossy Aqueduct* (vòm cầu đá rêu + thác nước nhỏ giọt), Ch.3 *Sunset Harbor* (hải đăng + tàu buồm + sóng bến cảng), Ch.4 *Sakura Bridge* (cầu đỏ torii + núi tuyết + thác hoa anh đào), Ch.5 *Golden Belfry* (tháp chuông vàng mây rực). Dùng `image-generator` vẽ key art story cards cho Ch.2, Ch.3, Ch.4.
- **Sprint 13 (`GOAL-13`) — Đại Mở Rộng Khu Vườn & Asset ×4**: Nới rộng bản đồ vườn có thể cuộn/zoom (`960×540` world! Chia 4 khu: Bãi Cỏ Cao, Ao Koi & Cầu Gỗ, Làng Nhà Mèo & Lửa Trại, Vườn Hoa Anh Đào & Giếng Ước); thêm **16+ decor/công trình mới** (nhà mèo gỗ, cầu vòm bắc qua ao, cối xay gió nhỏ, vườn cỏ mèo thu hoạch được, bồn tắm onsen nóng có hơi nước, xích đu mèo, tượng cá vàng, lều cắm trại...); thêm **thế giới động vật sống động** (vịt bơi có vệt sóng, ếch nhảy trên lá sen, chuồn chuồn đậu lau sậy, sóc chạy quanh gốc sồi) + tương tác bấm vào tất cả!
- **Sprint 14 (`GOAL-14`) — Mini-Game #4 (*Lily Pad Hop*) & Hoạt ảnh Mèo Siêu Mượt**: Mini-game nhảy trên lá sen qua ao tránh cá sấu/sóng nước kiếm xu & mũ Ếch Vàng; **combo tình bạn cặp mèo** (ra trận cùng cặp nhận buff đặc biệt); nâng cấp hoạt ảnh mèo (chớp mắt tự nhiên, vẫy đuôi, giật tai, ngồi liếm chân, phản ứng ngạc nhiên khi rung cây).
- **Sprint 15 (`GOAL-15`) — Chiến Dịch Mở Rộng Phần 1 (Chương 6–7, Tổng 21 Màn)**: Ch.6 *Volcano Forge* (`6-1..6-3`, parallax núi lửa + tàn lửa + Boss *Magma Tortoise*), Ch.7 *Frost Glacier* (`7-1..7-3`, parallax sông băng + cực quang + tuyết rơi + Boss *Yeti Penguin*) + 4 quái thường mới + 2 key art chương mới.
- **Sprint 16 (`GOAL-16`) — Chiến Dịch Mở Rộng Phần 2 (Chương 8–10, TỔNG 30 MÀN!) + Boss Rush**: Ch.8 *Starlight Ruin* (`8-1..8-3`, Boss *Astro Owl*), Ch.9 *Coral Citadel* (`9-1..9-3`, Boss *Kraken Octo*), Ch.10 *Sky Palace* (`10-1..10-3`, Boss *Thunder Griffin*) — **đủ 30 màn & 10 Boss độc đáo!** + Chế độ **Boss Rush Gauntlet** đấu liên hoàn 10 Boss + **Squad 6-Slot Deck Editor**.
- **Sprint 17 (`GOAL-17`) — Mega-Pack Câu Cá, Tủ Đồ & Lễ Hội Theo Mùa**: Mở rộng lên **8 bản đồ câu cá**, **40+ loài cá pixel**, **32+ mũ/giáp ngộ nghĩnh** (gồm **pack Tết Việt Nam: Áo Dài, Nón Lá, Hoa Đào**, Đông Giáng Sinh, Halloween Bí Ngô, Trung Thu Đèn Ông Sao), **16+ vũ khí**, **16+ chân dung biểu cảm**, shader tuyết rơi & sương ma mị, công tắc đổi mùa khu vườn!
- **Sprint 18 (`GOAL-18`) — Jukebox Âm Nhạc, Foley, Tối ưu 60 FPS & Trailer GIF HD**: Jukebox chọn nhạc trong vườn + mixer âm thanh môi trường (sóng biển, lửa trại tách tách, chim hải âu, dế đêm, mưa rào); object pooling hạt/vòng sóng/chữ sát thương; cập nhật `docs/showcase/gameplay_preview.gif` HD mới + đóng gói `npm run package:itch` + polish lên **≥ 9.6/10**.
- **Sprint 19+ (Tự tiến hóa vô hạn!)**: Tiếp tục nghĩ & ship thêm (*Chế độ trang trí nội thất Nhà Mèo*, *Thám hiểm Hầm Mỏ Pha Lê*, *Mini-game #5 Cắt Tỉa Bonsai / Đua Thuyền Giấy*, *Hệ thống Di Truyền/Nuôi Mèo Con*, *Sticker Photo Mode*, *Đấu Trường Thử Thách Hàng Tuần*...).

### QUY TẮC KỸ THUẬT:
- Windows PowerShell 5.1: luôn dùng `;` (không dùng `&&`), chạy Python bằng `py`.
- Trước MỖI commit & push: `npm run typecheck` (0 lỗi), `npm test` (100% pass), `npm run build` (0 warning), `npm run verify:visual` (0 console/page/HTTP error) và đã soi screenshot thật bằng `read_file`.
- Kiểm tra chéo bảng `frame` index mỗi khi thêm sprite sheet mới để 100% khớp giữa `generate_sprites.py` và `src/data/*.ts`.
- Push ngay lên `origin main` sau mỗi sprint (nếu lỗi mạng retry 2 lần, ghi log, tiếp tục làm không dừng).
- Không dừng hỏi quyết định nhỏ — tự do sáng tạo có gu thẩm mỹ cao.
```

---

## Mẹo chạy **24/7 thực sự** (không lo hết vòng `/goal` hay đầy context!)
Kết hợp thêm **1 lệnh `/schedule`** song song (chạy mỗi 90 hoặc 120 phút):
> `/schedule every 2 hours: Đọc scrum/SPRINT_CURRENT.md, scrum/GOALS.json, scrum/BACKLOG.md; chạy tiếp đúng 1 sprint hoàn chỉnh theo .agents/skills/kitty-scrum-loop/SKILL.md (chia subagent song song, verify typecheck + test + build + verify:visual + soi ảnh read_file), tự đẻ thêm task nếu backlog mở < 25, rồi commit & git push origin main.`

Như vậy dù bạn ngủ 8 tiếng hay đi làm cả ngày, mỗi khi 1 phiên hoàn thành, hệ thống vẫn tự mở phiên mới với context sạch và **kéo game phát triển liên tục không ngừng nghỉ**!
