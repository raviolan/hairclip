#!/usr/bin/env python3
"""Stage the current PlatformIO app image for the companion's web updater."""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BINARY = ROOT / "firmware/.pio/build/lilygo-t-display-s3/firmware.bin"
DEFAULT_DIST = ROOT / "companion/dist"
APP_OFFSET = 0x10000
APP_PARTITION_BYTES = 0xF00000
FIRMWARE_VERSION = "0.3.0"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", nargs="?", type=Path, default=DEFAULT_BINARY, help="PlatformIO firmware.bin (defaults to the LilyGo build artifact)")
    parser.add_argument("--dist-dir", type=Path, default=DEFAULT_DIST, help="completed Expo web export directory")
    args = parser.parse_args()

    binary = args.binary.expanduser().resolve()
    dist_dir = args.dist_dir.expanduser().resolve()
    if not binary.is_file():
        print(f"Firmware binary not found: {binary}\nBuild it first with: cd firmware && pio run", file=sys.stderr)
        return 1
    if not dist_dir.is_dir():
        print(f"Web export directory not found: {dist_dir}\nExport it first with: cd companion && npm run web:build", file=sys.stderr)
        return 1

    size = binary.stat().st_size
    with binary.open("rb") as image:
        magic = image.read(1)
    if magic != b"\xe9":
        print(f"Not an ESP app image (expected image magic 0xE9): {binary}", file=sys.stderr)
        return 1
    if size == 0 or size > APP_PARTITION_BYTES:
        print(f"App image is {size:,} bytes; the app partition allows at most {APP_PARTITION_BYTES:,} bytes.", file=sys.stderr)
        return 1

    firmware_dir = dist_dir / "firmware"
    firmware_dir.mkdir(parents=True, exist_ok=True)
    image_target = firmware_dir / "hairclip-latest.bin"
    manifest_target = firmware_dir / "manifest.json"
    shutil.copyfile(binary, image_target)
    manifest = {
        "name": "Hairclip",
        "version": FIRMWARE_VERSION,
        "builds": [
            {
                "chipFamily": "ESP32-S3",
                "parts": [{"path": "hairclip-latest.bin", "offset": APP_OFFSET}],
            }
        ],
    }
    manifest_target.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Staged {image_target} ({size:,} bytes)")
    print(f"Wrote {manifest_target} (app offset 0x{APP_OFFSET:X}, version {FIRMWARE_VERSION})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
