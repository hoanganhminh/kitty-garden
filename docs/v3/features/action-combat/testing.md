# Action combat & party AI: testing

**Updated:** 2026-12-06 · [Design](design.md) · [Implementation](implementation.md)

## Acceptance criteria
- [x] Mọi điểm spawn Hero, interactable và quái trong `ch1_whispering_meadow` nằm trên tile `16×16` đi được; ao chặn mèo đi bộ nhưng cho phép mèo bay (`ignoresWater`). *(`tests/v3Core.test.ts` › WorldGrid & Ch.1 Meadow Safety)*
- [x] Đi chéo chạm mép nước trượt mượt theo trục còn lại; vòng tròn kẹt trong ao tự đẩy ra điểm an toàn. *(`tests/v3Core.test.ts` › WorldGrid & Ch.1 Meadow Safety)*
- [x] Combo 3 đòn gây sát thương `1.0× / 1.15× / 1.45×` ATK và reset về bước 0 khi hết cửa sổ `0.55 s`. *(`tests/v3Core.test.ts` › Action Combat Simulation (M1))*
- [x] Dash cấp i-frame miễn sát thương telegraph và kích hoạt Perfect Dodge (`slowMoT > 0`, `+20` Ult) khi né sát giờ nổ `≤ 0.15 s`. *(`tests/v3Core.test.ts` › Action Combat Simulation (M1))*
- [x] Mọi archetype quái/boss có `telegraphWindupSec >= 0.60 s`; vỡ Poise choáng `3.0 s` nhận `1.5×` sát thương; Boss chuyển Phase 2 ở `≤ 50%` HP. *(`tests/v3Core.test.ts` › Action Combat Simulation (M1))*
- [x] Đồng hành phân vai thật: `matcha` bắn đạn phép, `sakura` thả vòng hồi máu tăng HP, `pyro_wyrm` (`2.5×`, `ignoresWater`) khè nón lửa `120 px` + Burn DoT. *(`tests/v3Core.test.ts` › Action Combat Simulation (M1))*
- [x] Rương chỉ mở được 1 lần; Waystone hồi `100%` HP Hero và hồi sinh đồng hành gục. *(`tests/v3Core.test.ts` › Action Combat Simulation (M1))*
- [ ] Playtest thủ công 60 FPS trên điện thoại thật (`844×390` landscape) né 5 đòn liên tiếp. *(not proven: needs real device playtest)*

## Playtest checks
1. Mở `?mode=v3` (hoặc bấm `★ PLAY V3 RPG (M1) ★` trên màn Title), chạy `WASD` men sát mép Ao Koi kiểm tra trượt tường mượt, không kẹt.
2. Nói chuyện với `Elder Matcha (!)` bằng phím `E`, đi về phía đông thử combo 3 đòn (`SPACE`/Click) và `SHIFT` Dash xuyên vòng đỏ lúc viền chuyển vàng để nghe chime **NÉ HOÀN HẢO**.
3. Bấm `DRAGON 2.5×` + `BOSS` ở góc trên phải, bấm `[1]` (hoặc chạm thẻ Pyro Wyrm) để xem cột lửa `120 px` + Burn DoT và thanh Poise/Stagger của Baron Crow.

## History
- 2026-12-06: M1 criteria & unit test proofs written.
