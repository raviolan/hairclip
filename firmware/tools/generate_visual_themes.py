#!/usr/bin/env python3
"""Build screen-ready animated GIF assets and the device/app catalogs.

Sources are the prepared GIFs in assets/gif.  320x170 sources are kept at their
native pixel dimensions. Animation frequency is reduced per theme (durations are
accumulated) to fit flash; no spatial downsampling or RGB332 conversion occurs.
"""
from __future__ import annotations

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
SCREEN_SIZE = (320, 170)

FILENAME_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def display_name(stem: str) -> str:
    return " ".join(word.capitalize() for word in stem.split("-"))


def sample_step(frame_count: int) -> int:
    # Keep roughly 15 frames or fewer per generated loop while retaining every
    # frame for static assets. This is content-independent and needs no catalog
    # edit when a new GIF is dropped in.
    return max(1, (frame_count + 14) // 15)


def discover_sources() -> list[tuple[Path, str, str, int]]:
    paths = sorted((path for path in SOURCE_DIR.iterdir() if path.is_file() and path.suffix.lower() == ".gif"), key=lambda path: path.name)
    if not paths:
        raise ValueError(f"No GIF themes found in {SOURCE_DIR}")
    themes = []
    seen: set[str] = set()
    for path in paths:
        stem = path.stem
        if not FILENAME_RE.fullmatch(stem):
            raise ValueError(f"Invalid GIF filename '{path.name}'. Use lowercase kebab-case, e.g. pink-rainbow.gif")
        if stem in seen:
            raise ValueError(f"Duplicate visual theme ID '{stem}'")
        seen.add(stem)
        themes.append((path, stem, display_name(stem)))
    return [(path, stem, name, 1) for path, stem, name in themes]


def compose(frame: Image.Image) -> Image.Image:
    frame = frame.convert("RGB")
    if frame.size == SCREEN_SIZE:
        return frame
    scale = min(SCREEN_SIZE[0] / frame.width, SCREEN_SIZE[1] / frame.height)
    size = (max(1, round(frame.width * scale)), max(1, round(frame.height * scale)))
    fitted = frame.resize(size, Image.Resampling.NEAREST)
    canvas = Image.new("RGB", SCREEN_SIZE, (0, 0, 0))
    canvas.paste(fitted, ((SCREEN_SIZE[0] - size[0]) // 2, (SCREEN_SIZE[1] - size[1]) // 2))
    return canvas


def read_source(path: Path, step: int):
    image = Image.open(path)
    source_frames = [frame.copy() for frame in ImageSequence.Iterator(image)]
    source_delays = [max(10, int(frame.info.get("duration", 100))) for frame in source_frames]
    frames, delays = [], []
    for index in range(0, len(source_frames), step):
        frames.append(compose(source_frames[index]))
        delays.append(max(10, sum(int(frame.info.get("duration", 100)) for frame in source_frames[index:index + step])))
    return frames, delays, {"width": image.width, "height": image.height, "loop": int(image.info.get("loop", 0)), "transparency": any(frame.info.get("transparency") is not None for frame in source_frames), "sourceBytes": path.stat().st_size, "sourceFrameCount": len(source_frames), "sourceFrameDelaysMs": source_delays}


def encode_gif(frames, delays, loop: int, output: Path) -> bytes:
    encoded = []
    for frame, delay in zip(frames, delays):
        palette = frame.convert("P", palette=Image.Palette.ADAPTIVE, colors=256)
        palette.info["duration"] = delay
        palette.info.pop("transparency", None)
        encoded.append(palette)
    encoded[0].save(output, save_all=True, append_images=encoded[1:], loop=loop, optimize=True, disposal=1)
    return output.read_bytes()


def packed_words(data: bytes) -> str:
    padded = data + b"\0" * ((4 - len(data) % 4) % 4)
    return ",".join(f"0x{int.from_bytes(padded[i:i + 4], 'little'):08x}" for i in range(0, len(padded), 4))


def write_firmware(themes) -> int:
    FIRMWARE_INCLUDE.mkdir(parents=True, exist_ok=True); FIRMWARE_SRC.mkdir(parents=True, exist_ok=True)
    declarations, definitions, entries, ids = [], [], [], []
    total = 0
    for theme in themes:
        symbol = re.sub(r"[^a-z0-9]", "_", theme["id"]); data = theme.pop("_gifData"); total += len(data)
        declarations.append(f"extern const uint32_t kVisual_{symbol}[] PROGMEM;")
        definitions.append(f"const uint32_t kVisual_{symbol}[] PROGMEM = {{{packed_words(data)}}};")
        entries.append(f'  {{"{theme["id"]}", reinterpret_cast<const uint8_t *>(kVisual_{symbol}), {len(data)}, {theme["generatedWidth"]}, {theme["generatedHeight"]}, {theme["generatedFrameCount"]}}},')
        ids.append(f'  "{theme["id"]}",'); theme["generatedDeviceBytes"] = len(data); theme["generatedStorageBytes"] = len(data) + ((4 - len(data) % 4) % 4)
    header = "#pragma once\n#include <Arduino.h>\n#include <pgmspace.h>\nnamespace visual_themes {\nstruct Asset { const char *id; const uint8_t *gifData; uint32_t gifSize; uint16_t width; uint16_t height; uint16_t frameCount; };\nconstexpr uint8_t kAssetCount = %d;\nextern const char *const kVisualThemeIds[kAssetCount];\n%s\nextern const Asset kAssets[kAssetCount];\n}\n" % (len(themes), "\n".join(declarations))
    FIRMWARE_INCLUDE.joinpath("visual_theme_assets.h").write_text(header)
    source = '#include "generated/visual_theme_assets.h"\nnamespace visual_themes {\nconst char *const kVisualThemeIds[kAssetCount] = {\n' + "\n".join(ids) + "};\n" + "\n".join(definitions) + "\nconst Asset kAssets[kAssetCount] = {\n" + "\n".join(entries) + "\n};\n}\n"
    FIRMWARE_SRC.joinpath("visual_theme_assets.cpp").write_text(source)
    return total


def write_companion(themes) -> None:
    COMPANION_ASSETS.mkdir(parents=True, exist_ok=True); COMPANION_CATALOG.mkdir(parents=True, exist_ok=True)
    expected = {f"{theme['id']}.gif" for theme in themes}
    for stale in COMPANION_ASSETS.glob("*.gif"):
        if stale.name not in expected:
            stale.unlink()
    imports, entries = [], []
    for theme in themes:
        imports.append(f"  '{theme['id']}': require('../../../assets/visualThemes/{theme['id']}.gif'),")
        entries.append("  { id: '%s', name: '%s', width: %d, height: %d, frameCount: %d, frameDelaysMs: %s, loop: %d, sourceFilename: '%s', sourceBytes: %d, transparency: %s, generatedDeviceBytes: %d, generatedAssetBytes: %d, generatedRuntimeWidth: %d, generatedRuntimeHeight: %d, optimization: '%s' }," % (theme["id"], theme["displayName"], theme["sourceWidth"], theme["sourceHeight"], theme["generatedFrameCount"], json.dumps(theme["frameDelaysMs"]), theme["loop"], theme["sourceFilename"], theme["sourceBytes"], str(theme["transparency"]).lower(), theme["generatedDeviceBytes"], theme["generatedAssetBytes"], theme["generatedWidth"], theme["generatedHeight"], theme["optimization"]))
    catalog = """// Generated by firmware/tools/generate_visual_themes.py. Do not edit.
export type VisualThemeId = %s;
export type VisualThemeDescriptor = { id: VisualThemeId; name: string; width: number; height: number; frameCount: number; frameDelaysMs: number[]; loop: number; sourceFilename: string; sourceBytes: number; transparency: boolean; generatedDeviceBytes: number; generatedAssetBytes: number; generatedRuntimeWidth: number; generatedRuntimeHeight: number; optimization: string };
export const visualThemeIds = [%s] as const;
export const visualThemeCatalog: VisualThemeDescriptor[] = [
%s
];
export const visualThemeAssets: Record<VisualThemeId, number> = {
%s
};
""" % (" | ".join("'" + t["id"] + "'" for t in themes), ", ".join("'" + t["id"] + "'" for t in themes), "\n".join(entries), "\n".join(imports))
    COMPANION_CATALOG.joinpath("visualThemeCatalog.ts").write_text(catalog)


def main() -> None:
    try:
        sources = discover_sources()
        themes = []
        for source, stable_id, name, _ in sources:
            _, _, probe = read_source(source, 1)
            step = sample_step(probe["sourceFrameCount"])
            frames, delays, info = read_source(source, step)
            output = COMPANION_ASSETS / f"{stable_id}.gif"
            device_data = encode_gif(frames, delays, info["loop"], output)
            themes.append({"id": stable_id, "displayName": name, "sourceFilename": source.name, "sourceWidth": info["width"], "sourceHeight": info["height"], "sourceFrameDelaysMs": info["sourceFrameDelaysMs"], "frameDelaysMs": delays, "sourceFrameCount": info["sourceFrameCount"], "generatedFrameCount": len(frames), "loop": info["loop"], "transparency": info["transparency"], "sourceBytes": info["sourceBytes"], "generatedWidth": SCREEN_SIZE[0], "generatedHeight": SCREEN_SIZE[1], "generatedDeviceBytes": len(device_data), "generatedAssetBytes": len(device_data), "optimization": f"optimized screen-ready GIF; every {step} source frame(s) with accumulated duration", "_gifData": device_data})
    except Exception as error:
        raise SystemExit(f"Visual theme generation failed: {error}") from error
    total = write_firmware(themes); write_companion(themes); manifest = []
    for theme in themes:
        item = {k: v for k, v in theme.items() if k not in {"_gifData", "displayName"}}; item["generatedRuntimeWidth"] = item.pop("generatedWidth"); item["generatedRuntimeHeight"] = item.pop("generatedHeight"); item["generatedPreviewFilename"] = f"{theme['id']}.gif"; manifest.append(item)
    MANIFEST.parent.mkdir(parents=True, exist_ok=True); MANIFEST.write_text(json.dumps({"generator": "firmware/tools/generate_visual_themes.py", "strategy": "screen-ready optimized 320x170 GIFs; source palettes preserved to RGB565 at runtime; per-theme frame sampling only", "targetWidth": 320, "targetHeight": 170, "firmwareDeviceBytes": total, "themes": manifest}, indent=2) + "\n")
    print(f"Generated {len(manifest)} visual themes; compressed device bytes: {total:,}")


if __name__ == "__main__": main()
