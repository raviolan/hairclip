#!/usr/bin/env python3
"""Generate the shared visual-theme inventory and compact runtime assets.

Source GIFs live in assets/gif. Device assets are 64x34 RGB332 frames: each
source pixel expands to a 5x5 block on the 320x170 display, preserving the
source aspect ratio with nearest-neighbor sampling. Frames are never decoded
as a complete animation at runtime; BoardRuntime expands one row at a time.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from PIL import Image, ImageSequence

ROOT = Path(__file__).resolve().parents[2]
SOURCE_DIR = ROOT / "assets" / "gif"
FIRMWARE_INCLUDE = ROOT / "firmware" / "include" / "generated"
FIRMWARE_SRC = ROOT / "firmware" / "src" / "generated"
COMPANION_ASSETS = ROOT / "companion" / "assets" / "visualThemes"
COMPANION_CATALOG = ROOT / "companion" / "src" / "device" / "generated"
MANIFEST = ROOT / "generated" / "visual-themes" / "visual-themes.json"
TARGET_SIZE = (64, 34)

THEMES = [
    ("1.gif", "rainbow-land", "Rainbow Land"),
    ("2.gif", "pastry-party", "Pastry Party"),
    ("3.gif", "glitter-stars", "Glitter Stars"),
    ("4.gif", "falling-stars", "Falling Stars"),
    ("5.gif", "neon-heart", "Neon Heart"),
    ("6.gif", "rainbow-heart", "Rainbow Heart"),
    ("7.gif", "pixel-aquarium", "Pixel Aquarium"),
    ("8.gif", "cosmic-rainbow", "Cosmic Rainbow"),
    ("9.gif", "pastel-flight", "Pastel Flight"),
    ("10.gif", "optical-swirl", "Optical Swirl"),
    ("11.gif", "neon-spiral", "Neon Spiral"),
]


def rgb332(pixel: tuple[int, int, int]) -> int:
    r, g, b = pixel
    return ((r * 7 + 127) // 255 << 5) | ((g * 7 + 127) // 255 << 2) | ((b * 3 + 127) // 255)


def inspect_gif(path: Path) -> tuple[list[bytes], list[int], dict]:
    image = Image.open(path)
    frames: list[bytes] = []
    delays: list[int] = []
    transparency = False
    for frame in ImageSequence.Iterator(image):
        transparency = transparency or frame.info.get("transparency") is not None
        rgb = frame.convert("RGB").resize(TARGET_SIZE, Image.Resampling.NEAREST)
        frames.append(bytes(rgb332(pixel) for pixel in rgb.getdata()))
        delays.append(max(10, int(frame.info.get("duration", 100))))
    return frames, delays, {
        "width": image.width,
        "height": image.height,
        "loop": int(image.info.get("loop", 0)),
        "transparency": transparency,
        "sourceBytes": path.stat().st_size,
    }


def cpp_bytes(data: bytes) -> str:
    return ",".join(f"0x{value:02x}" for value in data)


def write_firmware(themes: list[dict]) -> int:
    FIRMWARE_INCLUDE.mkdir(parents=True, exist_ok=True)
    FIRMWARE_SRC.mkdir(parents=True, exist_ok=True)
    declarations: list[str] = []
    definitions: list[str] = []
    catalog_entries: list[str] = []
    ids: list[str] = []
    total = 0
    for theme in themes:
        symbol = re.sub(r"[^a-z0-9]", "_", theme["id"])
        frames = theme.pop("_frames")
        delays = theme["frameDelaysMs"]
        blob = b"".join(frames)
        total += len(blob)
        offsets = [i * TARGET_SIZE[0] * TARGET_SIZE[1] for i in range(len(frames))]
        declarations.append(f"extern const uint8_t kVisual_{symbol}[] PROGMEM;")
        declarations.append(f"extern const uint16_t kVisual_{symbol}_Delays[] PROGMEM;")
        definitions.append(f"const uint8_t kVisual_{symbol}[] PROGMEM = {{{cpp_bytes(blob)}}};")
        definitions.append(f"const uint16_t kVisual_{symbol}_Delays[] PROGMEM = {{{','.join(str(delay) for delay in delays)}}};")
        catalog_entries.append(f'  {{"{theme["id"]}", kVisual_{symbol}, kVisual_{symbol}_Delays, {len(frames)}}},')
        ids.append(f'  "{theme["id"]}",')
        theme["generatedAssetBytes"] = len(blob)
        theme["generatedRuntimeWidth"] = TARGET_SIZE[0]
        theme["generatedRuntimeHeight"] = TARGET_SIZE[1]
        theme["frameOffsets"] = offsets
    header = "#pragma once\n#include <Arduino.h>\n#include <pgmspace.h>\nnamespace visual_themes {\nstruct Asset { const char *id; const uint8_t *pixels; const uint16_t *delaysMs; uint16_t frameCount; };\nconstexpr uint8_t kAssetCount = %d;\nextern const char *const kVisualThemeIds[kAssetCount];\n" % len(themes) + "\n".join(declarations) + "\nextern const Asset kAssets[kAssetCount];\n}\n"
    FIRMWARE_INCLUDE.joinpath("visual_theme_assets.h").write_text(header)
    source = '#include "generated/visual_theme_assets.h"\nnamespace visual_themes {\nconst char *const kVisualThemeIds[kAssetCount] PROGMEM = {\n' + "\n".join(ids) + "};\n" + "\n".join(definitions) + "\nconst Asset kAssets[kAssetCount] PROGMEM = {\n" + "\n".join(catalog_entries) + "\n};\n}\n"
    FIRMWARE_SRC.joinpath("visual_theme_assets.cpp").write_text(source)
    return total


def write_companion(themes: list[dict]) -> None:
    COMPANION_ASSETS.mkdir(parents=True, exist_ok=True)
    COMPANION_CATALOG.mkdir(parents=True, exist_ok=True)
    imports = []
    entries = []
    for theme in themes:
        source = SOURCE_DIR / theme["sourceFilename"]
        frames, delays, info = inspect_gif(source)
        # Save the same adapted 64x34 animation used by firmware.
        image = Image.open(source)
        output = COMPANION_ASSETS / f'{theme["id"]}.gif'
        image.seek(0)
        adapted_frames = []
        adapted_durations = []
        for frame in ImageSequence.Iterator(image):
            adapted_frames.append(frame.convert("RGB").resize(TARGET_SIZE, Image.Resampling.NEAREST))
            adapted_durations.append(max(10, int(frame.info.get("duration", 100))))
        adapted_frames[0].save(output, save_all=True, append_images=adapted_frames[1:], duration=adapted_durations, loop=info["loop"], optimize=True)
        theme.update(info, frameDelaysMs=delays, frameCount=len(frames), generatedPreviewFilename=output.name)
        imports.append(f"  '{theme['id']}': require('../../../assets/visualThemes/{theme['id']}.gif'),")
        entries.append("  { id: '%s', name: '%s', width: %d, height: %d, frameCount: %d, frameDelaysMs: %s, loop: %d, sourceFilename: '%s', sourceBytes: %d, transparency: %s, generatedAssetBytes: %d, generatedRuntimeWidth: %d, generatedRuntimeHeight: %d }," % (
            theme["id"], theme["displayName"], theme["width"], theme["height"], theme["frameCount"], json.dumps(theme["frameDelaysMs"]), theme["loop"], theme["sourceFilename"], theme["sourceBytes"], str(theme["transparency"]).lower(), output.stat().st_size, TARGET_SIZE[0], TARGET_SIZE[1]))
    catalog = """// Generated by firmware/tools/generate_visual_themes.py. Do not edit.\nexport type VisualThemeId = %s;\nexport type VisualThemeDescriptor = { id: VisualThemeId; name: string; width: number; height: number; frameCount: number; frameDelaysMs: number[]; loop: number; sourceFilename: string; sourceBytes: number; transparency: boolean; generatedAssetBytes: number; generatedRuntimeWidth: number; generatedRuntimeHeight: number };\nexport const visualThemeIds = [%s] as const;\nexport const visualThemeCatalog: VisualThemeDescriptor[] = [\n%s\n];\nexport const visualThemeAssets: Record<VisualThemeId, number> = {\n%s\n};\n""" % (" | ".join("'" + t["id"] + "'" for t in themes), ", ".join("'" + t["id"] + "'" for t in themes), "\n".join(entries), "\n".join(imports))
    COMPANION_CATALOG.joinpath("visualThemeCatalog.ts").write_text(catalog)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.parse_args()
    themes = []
    for filename, stable_id, display_name in THEMES:
        path = SOURCE_DIR / filename
        frames, delays, info = inspect_gif(path)
        themes.append({"id": stable_id, "displayName": display_name, "sourceFilename": filename, "frameDelaysMs": delays, "frameCount": len(frames), "_frames": frames, **info})
    total = write_firmware(themes)
    # write_firmware consumes frame bytes; regenerate metadata-only frame info for companion.
    companion_themes = []
    for filename, stable_id, display_name in THEMES:
        frames, delays, info = inspect_gif(SOURCE_DIR / filename)
        companion_themes.append({"id": stable_id, "displayName": display_name, "sourceFilename": filename, "frameDelaysMs": delays, "frameCount": len(frames), **info})
    write_companion(companion_themes)
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    manifest_themes = []
    for theme in companion_themes:
        output = COMPANION_ASSETS / f'{theme["id"]}.gif'
        theme = dict(theme)
        theme["generatedAssetBytes"] = output.stat().st_size
        theme["generatedRuntimeWidth"] = TARGET_SIZE[0]
        theme["generatedRuntimeHeight"] = TARGET_SIZE[1]
        theme["generatedPreviewFilename"] = output.name
        manifest_themes.append(theme)
    MANIFEST.write_text(json.dumps({"generator": "firmware/tools/generate_visual_themes.py", "strategy": "64x34 RGB332 frames, nearest-neighbor 5x expansion, one-row runtime decode", "targetWidth": 320, "targetHeight": 170, "firmwareFrameBytes": total, "themes": manifest_themes}, indent=2) + "\n")
    print(f"Generated {len(manifest_themes)} visual themes; firmware frame bytes: {total:,}")


if __name__ == "__main__":
    main()
