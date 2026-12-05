"""Record a crisp pixel-art animated showcase GIF via Playwright + ffmpeg and export README stills."""
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
FRAMES_DIR = ROOT / "artifacts" / "gif_frames"
SHOWCASE_DIR = ROOT / "docs" / "showcase"
PORT = 4181
URL = f"http://127.0.0.1:{PORT}/"


def wait_port(port: int, timeout: float = 12.0) -> None:
    end = time.time() + timeout
    while time.time() < end:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                return
        time.sleep(0.15)
    raise RuntimeError(f"Port {port} did not open")


def launch_browser(p):
    args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    for kw in (
        {"headless": True, "args": args},
        {"headless": True, "channel": "chrome", "args": args},
        {"headless": True, "channel": "msedge", "args": args},
    ):
        try:
            return p.chromium.launch(**kw)
        except Exception:
            continue
    raise RuntimeError("No Chromium/Chrome/Edge found")


def main() -> int:
    if not (DIST / "index.html").exists():
        print("ERROR: Build first with `npm run build`.", file=sys.stderr)
        return 1

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        print("ERROR: ffmpeg not found on PATH.", file=sys.stderr)
        return 1

    if FRAMES_DIR.exists():
        shutil.rmtree(FRAMES_DIR)
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    SHOWCASE_DIR.mkdir(parents=True, exist_ok=True)

    server = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", str(DIST)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    frame_idx = 0

    def snap(page, n: int, delay_ms: int = 110):
        nonlocal frame_idx
        for _ in range(n):
            frame_idx += 1
            page.screenshot(path=str(FRAMES_DIR / f"f_{frame_idx:04d}.png"))
            page.wait_for_timeout(delay_ms)

    try:
        wait_port(PORT)
        with sync_playwright() as p:
            browser = launch_browser(p)
            page = browser.new_page(viewport={"width": 480, "height": 270})
            page.goto(URL, wait_until="networkidle")
            page.wait_for_timeout(700)

            # Segment 1: Cozy Title Screen
            snap(page, 8, 120)

            # Segment 2: Enter Garden w/ Decor, tall grass wading, leaping koi & heart emote
            page.keyboard.press("Enter")
            page.wait_for_timeout(450)
            page.mouse.click(426, 247)  # SKIP story in 480x270 viewport
            page.wait_for_function("() => Boolean(window.__kittyDebug && window.__kittyDebug.demoDecor)")
            page.evaluate("window.__kittyDebug.demoDecor()")
            page.evaluate("window.__kittyDebug.leapKoi()")
            page.keyboard.down("KeyA")
            snap(page, 6, 95)
            page.keyboard.up("KeyA")
            page.keyboard.down("KeyD")
            snap(page, 6, 95)
            page.keyboard.up("KeyD")

            # Segment 3: Sunset Cove Fishing + Reel bar
            page.evaluate("window.__kittyDebug.go('FishingScene')")
            page.wait_for_timeout(600)
            page.evaluate("window.__kittyDebug.startReelDemo()")
            snap(page, 10, 100)

            # Segment 4: Moonlit Lagoon night fishing
            page.evaluate("window.__kittyDebug.setSpot('lagoon')")
            page.wait_for_timeout(600)
            snap(page, 8, 110)

            # Segment 5: Grandpa Biscuit's Fish Grill
            page.evaluate("window.__kittyDebug.go('GrillScene')")
            page.wait_for_timeout(550)
            snap(page, 5, 95)
            page.keyboard.press("Space")
            snap(page, 5, 95)

            # Segment 6: Castle Road Finale vs Emperor Seagull + Giant Sardine Splash Cannon!
            page.evaluate("window.__kittyDebug.go('BattleScene', { stageIdx: 14 })")
            page.wait_for_timeout(600)
            page.evaluate("window.__kittyDebug.spawnBoss('emperor_seagull')")
            page.wait_for_timeout(150)
            page.evaluate("window.__kittyDebug.fireCannon()")
            snap(page, 12, 75)

            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=4)
        except subprocess.TimeoutExpired:
            server.kill()

    out_gif = SHOWCASE_DIR / "gameplay_preview.gif"
    palette = FRAMES_DIR / "palette.png"
    vf_scale = "fps=10,scale=640:-1:flags=neighbor"

    subprocess.run(
        [ffmpeg, "-y", "-framerate", "10", "-i", str(FRAMES_DIR / "f_%04d.png"), "-vf", f"{vf_scale},palettegen=max_colors=128:stats_mode=diff", str(palette)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    subprocess.run(
        [ffmpeg, "-y", "-framerate", "10", "-i", str(FRAMES_DIR / "f_%04d.png"), "-i", str(palette), "-lavfi", f"{vf_scale}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3", str(out_gif)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    # Copy crisp selected stills from artifacts/screenshots/ if present
    src_shots = ROOT / "artifacts" / "screenshots"
    picks = [
        ("03_garden.png", "garden.png"),
        ("05b_fishing_lagoon.png", "fishing_lagoon.png"),
        ("06b_battle_finale.png", "battle_finale.png"),
        ("09_grill.png", "fish_grill.png"),
        ("07_firefly.png", "firefly_minigame.png"),
        ("08_ending.png", "ending_feast.png"),
    ]
    for src_name, dst_name in picks:
        src_p = src_shots / src_name
        if src_p.exists():
            shutil.copyfile(src_p, SHOWCASE_DIR / dst_name)

    size_kb = out_gif.stat().st_size / 1024
    print(f"Generated {out_gif} ({frame_idx} frames, {size_kb:.0f} KB) + exported README showcase stills!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
