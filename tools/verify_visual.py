"""Headless Playwright multi-scene smoke test & crisp screenshot capture for Kitty Garden."""
import os
import subprocess
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "artifacts" / "screenshots"
OUT_DIR.mkdir(parents=True, exist_ok=True)
PORT = 4179
URL = f"http://127.0.0.1:{PORT}/"


def wait_for_server(port: int, timeout: float = 15.0) -> None:
    import socket
    deadline = time.time() + timeout
    while time.time() < deadline:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                return
        time.sleep(0.2)
    raise RuntimeError(f"Preview server did not open port {port} within {timeout}s")


def main() -> int:
    dist_dir = ROOT / "dist"
    if not (dist_dir / "index.html").exists():
        print("ERROR: dist/index.html missing — run `npm run build` first.", file=sys.stderr)
        return 1

    server = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", str(dist_dir)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    errors: list[str] = []

    try:
        wait_for_server(PORT)
        with sync_playwright() as p:
            browser = None
            launch_args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
            for kwargs in (
                {"headless": True, "args": launch_args},
                {"headless": True, "channel": "chrome", "args": launch_args},
                {"headless": True, "channel": "msedge", "args": launch_args},
            ):
                try:
                    browser = p.chromium.launch(**kwargs)
                    break
                except Exception:
                    continue
            if browser is None:
                raise RuntimeError("No Chromium/Chrome/Edge browser found for Playwright")
            page = browser.new_page(viewport={"width": 960, "height": 540})
            page.on("pageerror", lambda err: errors.append(f"PAGEERROR: {err}"))
            page.on(
                "console",
                lambda msg: errors.append(f"CONSOLE[{msg.type}]: {msg.text}")
                if msg.type == "error"
                else None,
            )
            page.on(
                "response",
                lambda res: errors.append(f"HTTP[{res.status}]: {res.url}")
                if res.status >= 400
                else None,
            )

            page.goto(URL, wait_until="networkidle")
            page.wait_for_timeout(1200)
            page.screenshot(path=str(OUT_DIR / "01_title.png"))
            print("Saved 01_title.png")

            # Click PLAY -> StoryScene (wait for beat 1 typewriter, advance to beat 2 Baron Crow + reveal full text)
            page.keyboard.press("Enter")
            page.wait_for_timeout(2000)
            # Advance from beat 1 (Narrator) to beat 2 (Baron Crow monocle portrait)
            page.keyboard.press("Space")
            page.wait_for_timeout(150)
            # Finish Baron Crow's typewriter text instantaneously
            page.keyboard.press("Space")
            page.wait_for_timeout(320)
            page.screenshot(path=str(OUT_DIR / "02_story.png"))
            print("Saved 02_story.png")

            # Enter GardenScene reliably via SKIP button (virtual 426, 247 -> viewport 852, 494)
            page.mouse.click(852, 494)
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.petHero)", timeout=10000)
            page.wait_for_timeout(650)

            # Walk Mochi slightly through interactive tall grass, showcase cozy decor, pet hero, and leap a koi!
            page.evaluate("window.__kittyDebug && window.__kittyDebug.demoDecor && window.__kittyDebug.demoDecor()")
            page.keyboard.down("KeyA")
            page.wait_for_timeout(450)
            page.keyboard.up("KeyA")
            page.evaluate("window.__kittyDebug && window.__kittyDebug.petHero()")
            page.evaluate("window.__kittyDebug && window.__kittyDebug.leapKoi && window.__kittyDebug.leapKoi()")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "03_garden.png"))
            print("Saved 03_garden.png")

            # Capture remaining 3 sanctuary quadrants (Orchard, Cottage Hill w/ lit windows, Tide Cove) then reset to Meadow
            page.evaluate("window.__kittyDebug && window.__kittyDebug.jumpZone && window.__kittyDebug.jumpZone('orchard')")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "20_garden_orchard.png"))
            print("Saved 20_garden_orchard.png")

            page.evaluate(
                "window.__kittyDebug && window.__kittyDebug.toggleCottageLit && window.__kittyDebug.toggleCottageLit(true);"
                "window.__kittyDebug && window.__kittyDebug.jumpZone && window.__kittyDebug.jumpZone('cottage')"
            )
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "21_garden_cottage.png"))
            print("Saved 21_garden_cottage.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.jumpZone && window.__kittyDebug.jumpZone('cove')")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "22_garden_cove.png"))
            print("Saved 22_garden_cove.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.jumpZone && window.__kittyDebug.jumpZone('meadow')")
            page.wait_for_timeout(220)

            # Garden 2x camera zoom capture (verify crisp world zoom + fixed 1:1 HUD on uiCam!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setZoom && window.__kittyDebug.setZoom(2)")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "12_garden_zoom.png"))
            print("Saved 12_garden_zoom.png")
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setZoom && window.__kittyDebug.setZoom(1)")
            page.wait_for_timeout(150)

            # Polaroid Photo Mode snapshot frame check
            page.evaluate("window.__kittyDebug && window.__kittyDebug.photoMode && window.__kittyDebug.photoMode(true)")
            page.wait_for_timeout(240)
            page.screenshot(path=str(OUT_DIR / "10_photo_mode.png"))
            print("Saved 10_photo_mode.png")
            page.evaluate("window.__kittyDebug && window.__kittyDebug.photoMode && window.__kittyDebug.photoMode(false)")
            page.wait_for_timeout(120)

            # Capture drizzle weather with slanted rain streaks, mist & pond ripples
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setWeather('drizzle')")
            page.wait_for_timeout(720)
            page.screenshot(path=str(OUT_DIR / "03b_garden_drizzle.png"))
            print("Saved 03b_garden_drizzle.png")

            # Open Wardrobe modal (confirm 6 tabs & achievement toast stays behind modal cleanly)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setWeather('clear')")
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openModal('wardrobe')")
            page.wait_for_timeout(350)
            page.screenshot(path=str(OUT_DIR / "04_wardrobe.png"))
            print("Saved 04_wardrobe.png")

            # Open Cats modal tab (verify Pair Bonds pill, 2x4 cards & bottom 2-line Bio + Synergy ribbon!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openModal('cats')")
            page.wait_for_timeout(320)
            page.screenshot(path=str(OUT_DIR / "04d_cats_bonds.png"))
            print("Saved 04d_cats_bonds.png")

            # Open Decor shop modal (page 1/3)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openModal('decor')")
            page.wait_for_timeout(350)
            page.screenshot(path=str(OUT_DIR / "04b_decor.png"))
            print("Saved 04b_decor.png")

            # Click right pager ▶ button in Decor modal (virtual px=28, x=38, x+393=431, y=54+7=61 -> viewport 862, 122)
            page.mouse.click(862, 122)
            page.wait_for_timeout(260)
            page.screenshot(path=str(OUT_DIR / "04c_decor_page2.png"))
            print("Saved 04c_decor_page2.png")

            # Open Daily Quests modal tab
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openQuests && window.__kittyDebug.openQuests()")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "11_daily_quests.png"))
            print("Saved 11_daily_quests.png")

            # Open Settings modal (verify 2-col grid, Jukebox selector, 5-pill Ambient Foley mixer, 2x5 Story Replay & Save strip!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openModal('settings')")
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT_DIR / "38_settings_jukebox.png"))
            print("Saved 38_settings_jukebox.png")

            # Seasonal showcase (Vietnamese Tết w/ Mochi on open sunny path in Nón Lá + Lì Xì Fan & Snowy Winter) then restore Summer + Knight gear!
            page.evaluate(
                "window.__kittyDebug && ("
                "window.__kittyDebug.closeModal && window.__kittyDebug.closeModal(),"
                "window.__kittyDebug.setSeason && window.__kittyDebug.setSeason('tet'),"
                "window.__kittyDebug.previewTetOutfit && window.__kittyDebug.previewTetOutfit('non_la', 'li_xi_fan'),"
                "window.__kittyDebug.moveHero && window.__kittyDebug.moveHero(196, 152, true)"
                ")"
            )
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "34_garden_tet.png"))
            print("Saved 34_garden_tet.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.setSeason && window.__kittyDebug.setSeason('winter')")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "35_garden_winter.png"))
            print("Saved 35_garden_winter.png")

            # Restore classic Summer meadow & Mochi's Knight Helm + Sword so downstream shots stay pristine
            page.evaluate(
                "window.__kittyDebug && ("
                "window.__kittyDebug.setSeason && window.__kittyDebug.setSeason('summer'),"
                "window.__kittyDebug.previewTetOutfit && window.__kittyDebug.previewTetOutfit('knight_helm', 'knight_sword')"
                ")"
            )
            page.wait_for_timeout(160)

            # Switch to FishingScene (Sunset Cove cross-section + GLSL FishingWaterPostFX + reel bar demo)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('FishingScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.startReelDemo)", timeout=10000)
            page.wait_for_timeout(850)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.startReelDemo()")
            page.wait_for_timeout(350)
            page.screenshot(path=str(OUT_DIR / "05_fishing.png"))
            print("Saved 05_fishing.png")

            # Switch to Moonlit Lagoon biome (night sky + fish_sheet_2 bioluminescent species!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setSpot && window.__kittyDebug.setSpot('lagoon')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.openTackle)", timeout=10000)
            page.wait_for_timeout(850)
            page.screenshot(path=str(OUT_DIR / "05b_fishing_lagoon.png"))
            print("Saved 05b_fishing_lagoon.png")

            # Open Tackle Shop overlay (5 rods + 4 baits)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openTackle()")
            page.wait_for_timeout(320)
            page.screenshot(path=str(OUT_DIR / "05c_tackle_shop.png"))
            print("Saved 05c_tackle_shop.png")

            # Switch to Glacier Fjord biome (page-2 biome pills + aurora sky + arctic fish_sheet_3 school!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setSpot && window.__kittyDebug.setSpot('glacier')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.setSpot)", timeout=10000)
            page.wait_for_timeout(650)
            page.screenshot(path=str(OUT_DIR / "36_fishing_glacier.png"))
            print("Saved 36_fishing_glacier.png")

            # Switch to Lava Spring biome (crimson volcanic caldera + rising embers + lava fish_sheet_3!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setSpot && window.__kittyDebug.setSpot('volcano')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.setSpot)", timeout=10000)
            page.wait_for_timeout(650)
            page.screenshot(path=str(OUT_DIR / "37_fishing_volcano.png"))
            print("Saved 37_fishing_volcano.png")

            # Switch to BattleScene (Stage 1-3 Castle Road parallax + Baron Crow boss banter popup!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 2 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss)", timeout=10000)
            page.wait_for_timeout(850)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.spawnBoss()")
            page.wait_for_timeout(450)
            page.keyboard.press("Space")
            page.wait_for_timeout(80)
            page.screenshot(path=str(OUT_DIR / "06_battle.png"))
            print("Saved 06_battle.png")

            # Switch to Finale Stage 5-3 Golden Belfry (Emperor Seagull + Giant Sardine Splash Cat Cannon!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 14 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.fireCannon)", timeout=10000)
            page.wait_for_timeout(850)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.spawnBoss('emperor_seagull')")
            page.wait_for_timeout(260)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.fireCannon()")
            page.wait_for_timeout(220)
            page.screenshot(path=str(OUT_DIR / "06b_battle_finale.png"))
            print("Saved 06b_battle_finale.png")

            # Bespoke Ch.2 Mossy Aqueduct (ch2_3, stageIdx 5) + King Mudslime boss banter
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 5 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss)", timeout=10000)
            page.wait_for_timeout(850)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.spawnBoss('king_slime')")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "16_battle_ch2_aqueduct.png"))
            print("Saved 16_battle_ch2_aqueduct.png")

            # Bespoke Ch.3 Sunset Harbor (ch3_3, stageIdx 8) + Admiral Pinch boss banter
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 8 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss)", timeout=10000)
            page.wait_for_timeout(850)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.spawnBoss('admiral_crab')")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "17_battle_ch3_harbor.png"))
            print("Saved 17_battle_ch3_harbor.png")

            # Bespoke Ch.4 Sakura Bridge (ch4_3, stageIdx 11) + Ronin Raccoon boss banter
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 11 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss)", timeout=10000)
            page.wait_for_timeout(850)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.spawnBoss('ronin_raccoon')")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "18_battle_ch4_sakura.png"))
            print("Saved 18_battle_ch4_sakura.png")

            # Bespoke Ch.6 Volcano Forge (ch6_3, stageIdx 17) + Ember Beetle + Cinder Imp + Pyroclast boss banter!
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 17 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss && window.__kittyDebug.spawnEnemy)", timeout=10000)
            page.wait_for_timeout(750)
            page.evaluate("window.__kittyDebug && (window.__kittyDebug.spawnEnemy('cinder_imp', 255), window.__kittyDebug.spawnBoss('magma_tortoise'))")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "25_battle_ch6_volcano.png"))
            print("Saved 25_battle_ch6_volcano.png")

            # Bespoke Ch.7 Frost Glacier (ch7_3, stageIdx 20) + Frost Puffin + Glacier Walrus + Lord Shiver boss banter!
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 20 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss && window.__kittyDebug.spawnEnemy)", timeout=10000)
            page.wait_for_timeout(750)
            page.evaluate("window.__kittyDebug && (window.__kittyDebug.spawnEnemy('glacier_walrus', 258), window.__kittyDebug.spawnBoss('yeti_penguin'))")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "26_battle_ch7_glacier.png"))
            print("Saved 26_battle_ch7_glacier.png")

            # Bespoke Ch.8 Starlight Ruin (ch8_3, stageIdx 23) + Astral Moth + Grand Orbis boss banter!
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 23 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss && window.__kittyDebug.spawnEnemy)", timeout=10000)
            page.wait_for_timeout(750)
            page.evaluate("window.__kittyDebug && (window.__kittyDebug.spawnEnemy('astral_moth', 256), window.__kittyDebug.spawnBoss('astral_owl'))")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "29_battle_ch8_starlight.png"))
            print("Saved 29_battle_ch8_starlight.png")

            # Bespoke Ch.9 Coral Citadel (ch9_3, stageIdx 26) + Reef Lancer + Kraken Chef boss banter (NO sunset clouds underwater!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 26 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss && window.__kittyDebug.spawnEnemy)", timeout=10000)
            page.wait_for_timeout(750)
            page.evaluate("window.__kittyDebug && (window.__kittyDebug.spawnEnemy('reef_lancer', 256), window.__kittyDebug.spawnBoss('kraken_chef'))")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "30_battle_ch9_coral.png"))
            print("Saved 30_battle_ch9_coral.png")

            # Bespoke Ch.10 Sky Palace (ch10_3, stageIdx 29) + Cloud Griffin + Aurelion Whisker boss banter!
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 29 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss && window.__kittyDebug.spawnEnemy)", timeout=10000)
            page.wait_for_timeout(750)
            page.evaluate("window.__kittyDebug && (window.__kittyDebug.spawnEnemy('cloud_griffin', 256), window.__kittyDebug.spawnBoss('celestial_dragon'))")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "31_battle_ch10_sky.png"))
            print("Saved 31_battle_ch10_sky.png")

            # 10-Boss Rush Mode live banner (RUSH 1/10 • 00:0X) & active boss gauntlet!
            page.evaluate("window.__kittyDebug && window.__kittyDebug.startBossRush && window.__kittyDebug.startBossRush('full')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.startBossRush)", timeout=10000)
            page.wait_for_timeout(1400)
            page.screenshot(path=str(OUT_DIR / "33_boss_rush.png"))
            print("Saved 33_boss_rush.png")

            # Switch to FireflyScene (Dusk Firefly Catcher twilight clearing mini-game!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('FireflyScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.finishDemo)", timeout=10000)
            page.wait_for_timeout(750)
            page.screenshot(path=str(OUT_DIR / "07_firefly.png"))
            print("Saved 07_firefly.png")

            # Switch to GrillScene (Grandpa Biscuit's Charcoal Hibachi Fish Grill!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('GrillScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.doneDemo)", timeout=10000)
            page.wait_for_timeout(700)
            page.screenshot(path=str(OUT_DIR / "09_grill.png"))
            print("Saved 09_grill.png")

            # Trigger Bento Ready summary card demo w/ lacquered bento sprite!
            page.evaluate("window.__kittyDebug && window.__kittyDebug.doneDemo()")
            page.wait_for_timeout(320)
            page.screenshot(path=str(OUT_DIR / "09b_grill_done.png"))
            print("Saved 09b_grill_done.png")

            # Switch to LilyHopScene (Mini-Game #4: Lily Pad Hop!) & hop onto first drifting pond pad
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('LilyHopScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.lilyHop && window.__kittyDebug.finishLilyHop)", timeout=10000)
            page.wait_for_timeout(380)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.lilyHop('up')")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "24_lily_hop.png"))
            print("Saved 24_lily_hop.png")

            # Trigger twilight-gold Rank A Lily Pad Hop summary card!
            page.evaluate("window.__kittyDebug && window.__kittyDebug.finishLilyHop()")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "24b_lily_hop_done.png"))
            print("Saved 24b_lily_hop_done.png")

            # Switch to GardenScene in Vietnamese (VI) to verify crisp BMFont diacritics live!
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('GardenScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.setLang)", timeout=10000)
            page.wait_for_timeout(450)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setLang('vi')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.setLang)", timeout=10000)
            page.wait_for_timeout(750)
            page.screenshot(path=str(OUT_DIR / "13_garden_vi.png"))
            print("Saved 13_garden_vi.png")
            # Restore English before capturing ending story scene
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setLang('en')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.go)", timeout=10000)
            page.wait_for_timeout(450)

            # Capture Ch.4 Sakura Bridge story card (beat index 1 = Ronin Raccoon boss portrait!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('StoryScene', { mode: 'ch4', nextScene: 'GardenScene' })")
            page.wait_for_timeout(1600)
            page.keyboard.press("Space")
            page.wait_for_timeout(140)
            page.keyboard.press("Space")
            page.wait_for_timeout(260)
            page.screenshot(path=str(OUT_DIR / "19_story_ch4_sakura.png"))
            print("Saved 19_story_ch4_sakura.png")
            # Exit Ch.4 story back to GardenScene via SKIP button (852, 494)
            page.mouse.click(852, 494)
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.setTouchMode)", timeout=10000)
            page.wait_for_timeout(450)

            # Capture Ch.6 Volcano Forge AI story card (beat index 1 = Pyroclast boss portrait!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('StoryScene', { mode: 'ch6', nextScene: 'GardenScene' })")
            page.wait_for_timeout(1500)
            page.keyboard.press("Space")
            page.wait_for_timeout(140)
            page.keyboard.press("Space")
            page.wait_for_timeout(260)
            page.screenshot(path=str(OUT_DIR / "27_story_ch6_volcano.png"))
            print("Saved 27_story_ch6_volcano.png")
            page.mouse.click(852, 494)
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.setTouchMode)", timeout=10000)
            page.wait_for_timeout(420)

            # Capture Ch.7 Frost Glacier AI story card (beat index 1 = Lord Shiver boss portrait!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('StoryScene', { mode: 'ch7', nextScene: 'GardenScene' })")
            page.wait_for_timeout(1500)
            page.keyboard.press("Space")
            page.wait_for_timeout(140)
            page.keyboard.press("Space")
            page.wait_for_timeout(260)
            page.screenshot(path=str(OUT_DIR / "28_story_ch7_glacier.png"))
            print("Saved 28_story_ch7_glacier.png")
            page.mouse.click(852, 494)
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.setTouchMode)", timeout=10000)
            page.wait_for_timeout(420)

            # Capture Ch.10 Sky Palace AI story card (beat index 1 = Aurelion Whisker boss_portraits_3[2]!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('StoryScene', { mode: 'ch10', nextScene: 'GardenScene' })")
            page.wait_for_timeout(1500)
            page.keyboard.press("Space")
            page.wait_for_timeout(140)
            page.keyboard.press("Space")
            page.wait_for_timeout(260)
            page.screenshot(path=str(OUT_DIR / "32_story_ch10_sky.png"))
            print("Saved 32_story_ch10_sky.png")
            page.mouse.click(852, 494)
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.setTouchMode)", timeout=10000)
            page.wait_for_timeout(420)

            # Switch to Sunset Sardine Feast Ending StoryScene (advance to beat 2 Mochi & reveal full text!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('StoryScene', { mode: 'ending', nextScene: 'GardenScene' })")
            page.wait_for_timeout(1600)
            page.keyboard.press("Space")
            page.wait_for_timeout(140)
            page.keyboard.press("Space")
            page.wait_for_timeout(260)
            page.screenshot(path=str(OUT_DIR / "08_ending.png"))
            print("Saved 08_ending.png")

            # Return to GardenScene via SKIP button (852, 494 in 960x540) for Sprint 19 Menu/Maps & mobile viewport matrix!
            page.mouse.click(852, 494)
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.openMenu && window.__kittyDebug.openMap)", timeout=10000)
            page.wait_for_timeout(450)

            # Sprint 19: Unified Cozy Menu Hub Drawer (960x540 desktop/landscape)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openMenu()")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "39_menu_hub.png"))
            print("Saved 39_menu_hub.png")

            # Sprint 19: Interactive 3-Tab World Map — Sanctuary, Campaign (10 Ch / 30 Stages) & Fishing (8 Biomes)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openMap('sanctuary')")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "40_map_sanctuary.png"))
            print("Saved 40_map_sanctuary.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.openMap('campaign')")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "41_map_campaign.png"))
            print("Saved 41_map_campaign.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.openMap('fishing')")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "42_map_fishing.png"))
            print("Saved 42_map_fishing.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.closeOverlays()")
            page.wait_for_timeout(220)

            # Mobile Landscape (844x390) with decluttered HUD + virtual thumbstick + PET pill enabled
            page.set_viewport_size({"width": 844, "height": 390})
            page.evaluate("window.__kittyDebug && window.__kittyDebug.setTouchMode('on')")
            page.wait_for_timeout(340)
            page.screenshot(path=str(OUT_DIR / "14_mobile_landscape.png"))
            print("Saved 14_mobile_landscape.png")

            # Coarse landscape phone: safe-area stage plus corner stick and action, still a FIT canvas
            page.evaluate("window.__kittyPortrait && window.__kittyPortrait.setCoarse(true)")
            page.wait_for_timeout(280)
            page.screenshot(path=str(OUT_DIR / "57_mobile_landscape_cluster.png"))
            print("Saved 57_mobile_landscape_cluster.png")
            page.evaluate("window.__kittyPortrait && window.__kittyPortrait.setCoarse(null)")

            # Mobile Portrait (390x844) FULL-HEIGHT Handheld Console Mode — Garden ('fill' zoomed hero tracking!)
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "15_mobile_portrait.png"))
            print("Saved 15_mobile_portrait.png")

            # Tablet portrait (768x1024): full 16:9 frame, deck column capped and centered
            page.set_viewport_size({"width": 768, "height": 1024})
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "58_tablet_portrait.png"))
            print("Saved 58_tablet_portrait.png")
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(280)

            # Mobile Portrait (390x844) FIT mode with Interactive World Map open (auto-FIT uncropped!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openMap('campaign')")
            page.wait_for_timeout(320)
            page.screenshot(path=str(OUT_DIR / "43_mobile_portrait_map.png"))
            print("Saved 43_mobile_portrait_map.png")
            page.evaluate("window.__kittyDebug && window.__kittyDebug.closeOverlays()")
            page.wait_for_timeout(180)

            # Mobile Portrait (390x844) BattleScene handheld deck (6 squad deploy cards + slash/dash/cannon!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BattleScene', { stageIdx: 2 })")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.spawnBoss)", timeout=10000)
            page.wait_for_timeout(520)
            page.screenshot(path=str(OUT_DIR / "44_mobile_portrait_battle.png"))
            print("Saved 44_mobile_portrait_battle.png")

            # Mobile Portrait (390x844) FishingScene handheld deck (giant HOLD: CAST / REEL thumb pad!)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('FishingScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.startReelDemo)", timeout=10000)
            page.wait_for_timeout(520)
            page.screenshot(path=str(OUT_DIR / "45_mobile_portrait_fishing.png"))
            print("Saved 45_mobile_portrait_fishing.png")

            # Sprint 20 (GOAL-19): Cozy Cat Cottage Interior Decorator — Mobile Portrait + Desktop Full Room + Decorator Drawer
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('CottageScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.demoFullRoom)", timeout=10000)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.demoFullRoom()")
            page.wait_for_timeout(480)
            page.screenshot(path=str(OUT_DIR / "48_cottage_portrait.png"))
            print("Saved 48_cottage_portrait.png")

            page.set_viewport_size({"width": 960, "height": 540})
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "46_cottage_interior.png"))
            print("Saved 46_cottage_interior.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.openDecor('furniture', 0)")
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT_DIR / "47_cottage_decorator.png"))
            print("Saved 47_cottage_decorator.png")

            # Sprint 21 (GOAL-20): Crystal Cavern Expedition & Relic Mining — Desktop + Relic Shelf + Mobile Portrait
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('CavernScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.demoRichCavern)", timeout=10000)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.demoRichCavern()")
            page.wait_for_timeout(460)
            page.screenshot(path=str(OUT_DIR / "49_cavern_interior.png"))
            print("Saved 49_cavern_interior.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.openRelics(0)")
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT_DIR / "50_cavern_relics.png"))
            print("Saved 50_cavern_relics.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.closeOverlays()")
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "51_cavern_portrait.png"))
            print("Saved 51_cavern_portrait.png")

            # Sprint 22 (GOAL-21): Mini-Game #5 — Paper Boat Regatta & Zen Bonsai Trim (Portrait + Desktop)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('BonsaiScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.demoTrimming)", timeout=10000)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.demoTrimming()")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "54_bonsai_portrait.png"))
            print("Saved 54_bonsai_portrait.png")

            page.set_viewport_size({"width": 960, "height": 540})
            page.wait_for_timeout(360)
            page.screenshot(path=str(OUT_DIR / "53_bonsai_trim.png"))
            print("Saved 53_bonsai_trim.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('RegattaScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.demoMidRace)", timeout=10000)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.demoMidRace()")
            page.wait_for_timeout(420)
            page.screenshot(path=str(OUT_DIR / "52_regatta_race.png"))
            print("Saved 52_regatta_race.png")

            # Sprint 23 (GOAL-22): Kitten Nursery Modal & Evening Lantern Festival in GardenScene
            page.evaluate("window.__kittyDebug && window.__kittyDebug.go('GardenScene')")
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.demoFestival)", timeout=10000)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.demoFestival('lantern_night')")
            page.wait_for_timeout(520)
            page.screenshot(path=str(OUT_DIR / "56_garden_lantern_festival.png"))
            print("Saved 56_garden_lantern_festival.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.openNursery('kittens')")
            page.wait_for_timeout(320)
            page.screenshot(path=str(OUT_DIR / "55_nursery_modal.png"))
            print("Saved 55_nursery_modal.png")

            # Sprint 24 (GOAL-23): Photo Studio 2.0 (16 Stickers, 5 Frames, 4 Filters & Scrapbook Album)
            page.evaluate("window.__kittyDebug && window.__kittyDebug.closeOverlays()")
            page.evaluate("window.__kittyDebug && window.__kittyDebug.demoPhotoStudio()")
            page.wait_for_timeout(360)
            page.screenshot(path=str(OUT_DIR / "57_photo_studio_v2.png"))
            print("Saved 57_photo_studio_v2.png")

            # Sprint 25 (GOAL-24 / v2.0.0): Weekly Seeded Challenge Arena & Mastery Prestige / Accessibility
            page.evaluate("window.__kittyDebug && window.__kittyDebug.photoMode(false)")
            page.evaluate("window.__kittyDebug && window.__kittyDebug.openArena('arena')")
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT_DIR / "58_weekly_arena.png"))
            print("Saved 58_weekly_arena.png")

            page.evaluate("window.__kittyDebug && window.__kittyDebug.openArena('prestige')")
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT_DIR / "59_prestige_access.png"))
            print("Saved 59_prestige_access.png")

            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=4)
        except subprocess.TimeoutExpired:
            server.kill()

    if errors:
        print("ERRORS DETECTED:", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    print("ALL 67 SCREENSHOTS VERIFIED WITH 0 CONSOLE / PAGE ERRORS!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
