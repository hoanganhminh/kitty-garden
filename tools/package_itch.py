"""Package Kitty Garden production dist/ into a clean itch.io-ready HTML5 zip archive."""
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
OUT_DIR = ROOT / "artifacts" / "releases"


def main() -> int:
    if not (DIST / "index.html").exists():
        print("ERROR: dist/index.html missing. Run `npm run build` first.", file=sys.stderr)
        return 1

    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    version = pkg.get("version", "0.7.0")

    index_html = (DIST / "index.html").read_text(encoding="utf-8")
    if 'src="/' in index_html or 'href="/' in index_html:
        print("WARNING: Found root-absolute asset URL in dist/index.html (check vite base: './').")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    zip_path = OUT_DIR / f"kitty-garden-v{version}-web.zip"

    file_count = 0
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for f in sorted(DIST.rglob("*")):
            if f.is_file():
                rel = f.relative_to(DIST).as_posix()
                zf.write(f, rel)
                file_count += 1

    size_mb = zip_path.stat().st_size / (1024 * 1024)
    print(f"Packaged {file_count} files -> {zip_path} ({size_mb:.2f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
