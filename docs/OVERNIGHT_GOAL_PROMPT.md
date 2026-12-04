# Overnight `/goal` Prompt — Kitty Garden Autonomous Multi-Agent Studio

> **Cách dùng:** Copy toàn bộ khối prompt bên dưới (bắt đầu bằng `/goal `) và dán thẳng vào khung chat Antigravity trước khi đi ngủ.
>
> **Khuyến nghị cài đặt trước khi ngủ (Settings → App / Project):**
> - Bật **Keep computer awake** & **Run in background** (Windows PowerShell/Sleep mode chỉnh *Never sleep* khi cắm sạc).
> - Đặt **Tool Execution Policy** cho project `Pixel gaming` sang chế độ tự động (`always-proceed` hoặc allowlist `npm`, `py`, `git`) để agent không bị đứng chờ bạn bấm duyệt lúc nửa đêm.
> - Bật **Internet Access Policy** = `allow` nếu muốn agent kéo thêm thư viện / skill / tham khảo GitHub hoặc YouTube tips.

---

## Copy-Paste Command (Dán trực tiếp vào chat)

```text
/goal Bạn là Studio Director điều phối một team Agile Scrum đa AI Agent phát triển liên tục KHÔNG NGỪNG NGHỈ tựa game 2D pixel single-player "Kitty Garden: Whiskers & Waves" tại workspace hiện tại (`c:\Users\ADMIN\Documents\Pixel gaming`), đẩy toàn bộ tiến độ lên GitHub `https://github.com/hoanganhminh/kitty-garden.git` (nhánh `main`).

Đọc ngay `AGENTS.md`, `.agents/agents/ROLES.md`, `.agents/skills/kitty-scrum-loop/SKILL.md`, `.agents/skills/spritecook-pixel-fx/SKILL.md`, `scrum/GOALS.json`, `scrum/BACKLOG.md`, `docs/GDD.md`, `docs/STORY_BIBLE.md`, `docs/ART_STYLE_GUIDE.md` và đối chiếu thẩm mỹ với 4 ảnh tham khảo trong `docs/references/`.

### CẤU TRÚC TEAM SUBAGENT (dùng `define_subagent` + `invoke_subagent`, chạy song song các việc độc lập):
1. `po-agent` (Product Owner & Narrative): nghiên cứu niche game indie cozy/battle-cats/fishing, cân bằng kinh tế/chỉ số/rarity, mở rộng cốt truyện & thoại hài hước dễ thương (EN + VI), viết user story & acceptance criteria.
2. `art-agent` (Art Director, Pixel Artist & Audio): nâng cấp `tools/generate_sprites.py` (Python `py` + Pillow + NumPy) cho sprite sắc nét viền tối `#1c1420`, dùng subagent `image-generator` tạo thêm key art / chapter story cards (Ch.2-5 + Ending) rồi nén pixel-crisp vào `public/assets/art/`, nâng cấp parallax background nhiều lớp, trang phục/mũ/giáp hài hước, và nâng cấp nhạc nền/SFX ấm áp trong `src/audio/SoundEngine.ts`.
3. `dev-agent` (Lead Gameplay & Shader Engineer): code Phaser 3.90 + TypeScript strict + Vite (`480x270`, `pixelArt: true`), custom WebGL GLSL shader kiểu SpriteCook (`@spritecookai`) có Canvas fallback (cỏ cao tương tác nhún lò xo + bụi lá, mặt hồ phản chiếu gợn sóng nhiều lớp, mưa/lá bay/hoa đào/đom đóm, bầu trời & chuyển cảnh Bayer dither, Boids chim & đàn cá, hitstop, hit-flash, screen shake), mini-game mới, trang trí vườn, boss đa phase, giữ `PlatformAdapter.ts` sẵn sàng cho Web / Discord Activities / Steam / Mobile.
4. `qa-agent` (QA & Visual Taste Critic): viết unit test Vitest (`tests/`), chạy `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:visual`, và **MỞ TỪNG ẢNH** trong `artifacts/screenshots/` bằng `read_file` để chấm điểm thẩm mỹ `/10` (viền pixel, độ nét, bảng màu, HUD gọn đẹp không che nhân vật, độ sống động). Bug P0/P1 phải sửa ngay trong sprint.
5. `scrum-master` (Scrum Master & Goal Evolver): cập nhật `scrum/SPRINT_CURRENT.md`, `scrum/BACKLOG.md`, `scrum/SPRINT_LOG.md`, `scrum/RETROSPECTIVE.md`, `scrum/GOALS.json`, commit chuẩn conventional commits (`feat:`, `art:`, `fx:`, `audio:`, `fix:`, `test:`, `docs:`) và `git push origin main` sau MỖI sprint hoàn chỉnh.

### LỘ TRÌNH SPRINT LIÊN HOÀN (từ Sprint 2 → Sprint 7 → Vòng tiến hóa vô hạn Sprint 8+):
- **Sprint 2 (GOAL-02)**: Custom WebGL GLSL shaders kiểu SpriteCook (water scanline ripple, warm sunset vignette, caustics) + Canvas fallback; hệ thống thời tiết động (Nắng nhẹ, Gió lá, Hoa đào, Mưa phùn có vòng sóng nước + tiếng mưa); portrait pixel `32x32` biểu cảm cho thoại; hoàn thiện song ngữ EN/VI toàn game; nâng cấp frame UI gỗ & hiệu ứng hover.
- **Sprint 3 (GOAL-03)**: Shop trang trí khu vườn đặt tự do (đệm mèo, đèn lồng, đền cá, lửa trại có đốm lửa, trụ cào móng, cầu gỗ, cây anh đào, pháo đài thùng carton) mà mèo tự tương tác; bí mật ẩn trong cỏ cao (đom đóm, bọ lấp lánh, xu rơi); **Mini-game #2: Bắt Đom Đóm & Lá Vàng Lúc Hoàng Hôn**; bong bóng cảm xúc trên đầu mèo; animation mèo mượt hơn (4-frame walk, chớp mắt, vẫy đuôi).
- **Sprint 4 (GOAL-04)**: Mở rộng đủ **5 bản đồ câu cá cross-section** có palette & nền động riêng (Ao Liễu, Vịnh Hoàng Hôn, Suối Hoa Đào, Đầm Ánh Trăng, Hào Lâu Đài); **24+ loài cá** + biến thể **Vàng/Shiny** + vương miện kích cỡ; shop nâng cấp Cần Câu & Mồi; rương kho báu dưới đáy biển.
- **Sprint 5 (GOAL-05)**: Hoàn thiện đủ **5 Chương chiến dịch (15 màn) + 5 Boss** (Baron Crow, King Mudslime, Admiral Pinch, Ronin Raccoon, Emperor Seagull) với parallax nền riêng từng chương; chọn đội hình Deck; kỹ năng đại bác mèo **Giant Sardine Splash**; chế độ **Endless Sunset Survival** lưu kỷ lục.
- **Sprint 6 (GOAL-06)**: **Mini-game #3: Bếp Nướng Cá Của Ông Nội** (canh nhịp nướng cá thành hộp bento buff trận đấu); mở rộng tủ đồ lên **18+ mũ/giáp ngộ nghĩnh, 10+ vũ khí, 8+ hiệu ứng bước chân, 10+ skin mèo**; nhạc BGM nhiều lớp (tăng trống khi gặp Boss + âm thanh môi trường sóng biển/mưa/lửa trại); dùng `image-generator` vẽ key art comic card cho Ch.2–5 và Ending Feast.
- **Sprint 7 (GOAL-07)**: Nút cảm ứng Mobile/Touch mượt mà; tutorial nhẹ nhàng cho người mới; **Photo Mode** trong khu vườn (ẩn HUD, khung ảnh, tải PNG); workflow GitHub Pages `.github/workflows/deploy.yml` + script đóng gói itch.io (`tools/package_itch.py`) + hướng dẫn Discord/Steam; tối ưu 60 FPS (object pooling); cập nhật `README.md` kèm ảnh chụp màn hình thật và **GIF gameplay quay bằng Playwright + `ffmpeg`**.
- **Sprint 8+ (Tự tiến hóa mục tiêu — KHÔNG DỪNG SỚM!)**: Sau khi hoàn tất Sprint 7 (hoặc bất cứ khi nào backlog còn dưới 15 task mở), `scrum-master` + `po-agent` TỰ ĐỘNG research thêm ý tưởng niche (quest hàng ngày, kết bạn/ghép cặp mèo, hệ thống combo nguyên tố, mini-game nhảy trên lá sen, skin theo mùa Halloween/Noel/Tết, boss rush, remix âm nhạc, shader ánh trăng, visual polish pass hướng tới **9.5/10**), thêm vào `scrum/GOALS.json` & `scrum/BACKLOG.md`, rồi tiếp tục chạy Sprint 8, 9, 10...

### QUY TẮC BẮT BUỘC:
- Môi trường Windows PowerShell 5.1: dùng `;` thay cho `&&`, chạy Python bằng `py`.
- Ưu tiên tối đa **GU THẨM MỸ, ĐỘ DỄ THƯƠNG, HÀI HƯỚC, HIỆU ỨNG TƯƠNG TÁC & ÂM THANH** — game phải trông có hồn như game indie bán trên Steam!
- Trước MỌI lần commit & push: `npm run typecheck` (0 lỗi), `npm test` (100% pass), `npm run build` (OK), `npm run verify:visual` (0 lỗi console/page) và đã xem ảnh screenshot bằng `read_file`.
- Commit nhỏ gọn, rõ ràng, đẩy lên `origin main` sau mỗi sprint (nếu push lỗi mạng thì retry 2 lần, ghi log, tiếp tục commit local không dừng việc).
- Không dừng lại để hỏi những quyết định nhỏ — bạn có toàn quyền sáng tạo miễn tôn trọng vision trong `AGENTS.md`. Khi hoàn tất một mốc lớn hoặc dừng theo giới hạn goal, tóm tắt rõ ràng những sprint đã ship, điểm visual score, commit hash mới nhất, và danh sách sprint tiếp theo.
```

---

## Mẹo bổ sung nếu muốn chạy siêu dài (>8 tiếng)
- Có thể kết hợp **`/schedule`** (ví dụ chạy định kỳ mỗi 2 giờ) gọi tiếp từ `scrum/SPRINT_CURRENT.md` trong trường hợp một phiên `/goal` hoàn tất hết mục tiêu sớm hơn dự kiến.
- Khi ngủ dậy, chạy `git log --oneline -n 20` hoặc xem file `scrum/SPRINT_LOG.md` để xem toàn bộ lịch sử các sprint đã ship + điểm visual audit của QA Agent!
- Chạy game thử trên máy:
  ```powershell
  npm run dev
  ```
  Sau đó mở trình duyệt tại `http://localhost:5173`.
