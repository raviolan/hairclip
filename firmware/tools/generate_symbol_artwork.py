#!/usr/bin/env python3
"""Generate synchronized monochrome Hairclip symbol artwork for firmware and app.

Run from any directory with:
  python3 firmware/tools/generate_symbol_artwork.py

Pillow is the only runtime dependency. Fonts are local OFL sources under
assets/fonts/symbol-artwork; no font rasterization is used on either target.
"""
from __future__ import annotations

import struct
from pathlib import Path

from PIL import Image, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONT_DIR = ROOT / "assets/fonts/symbol-artwork"
FONT_SIZE = 60
STAR_WIDTH_INCREASE_PERCENT = 4
FIRMWARE_OUTPUT = ROOT / "firmware/include/generated/symbol_artwork.h"
COMPANION_OUTPUT = ROOT / "companion/src/device/generated/symbolArtwork.ts"
COMPANION_ASSETS = ROOT / "companion/assets/symbolArtwork"

# The variation selector is part of the requested Unicode sequence. Pillow's
# FreeType interface addresses cmap glyphs by scalar value, so rasterization
# uses the base character after confirming the sequence's FE0E selector.
SYMBOLS = (
    ("smile", ":smile:", "\u263a\ufe0e", "NotoSansSymbols[wght].ttf"),
    ("frown", ":frown:", "\u2639", "NotoSansSymbols[wght].ttf"),
    ("moon", ":moon:", "\u263e", "NotoSansSymbols[wght].ttf"),
    ("heart", ":heart:", "\u2764\ufe0e", "NotoSansSymbols2-Regular.ttf"),
    ("star", ":star:", "\u2606", "NotoSansSymbols2-Regular.ttf"),
    ("swirl", ":swirl:", "\uaa5c", "NotoSansCham[wght].ttf"),
)


def cmap_has_codepoint(path: Path, codepoint: int) -> bool:
    """Read TrueType cmap 4/12 tables so missing glyphs fail before rasterizing."""
    data = path.read_bytes()
    table_count = struct.unpack_from(">H", data, 4)[0]
    cmap_offset = None
    for index in range(table_count):
        record = 12 + index * 16
        tag = data[record:record + 4]
        if tag == b"cmap":
            cmap_offset = struct.unpack_from(">I", data, record + 8)[0]
            break
    if cmap_offset is None:
        raise ValueError(f"{path.name}: no cmap table")
    subtable_count = struct.unpack_from(">H", data, cmap_offset + 2)[0]
    subtables = []
    for index in range(subtable_count):
        record = cmap_offset + 4 + index * 8
        offset = cmap_offset + struct.unpack_from(">I", data, record + 4)[0]
        fmt = struct.unpack_from(">H", data, offset)[0]
        if fmt in (4, 12):
            subtables.append((fmt, offset))
    for fmt, offset in subtables:
        if fmt == 12:
            groups = struct.unpack_from(">I", data, offset + 12)[0]
            for group in range(groups):
                start, end, glyph = struct.unpack_from(">III", data, offset + 16 + group * 12)
                if start <= codepoint <= end:
                    return glyph + codepoint - start != 0
        elif codepoint <= 0xFFFF:
            seg_count = struct.unpack_from(">H", data, offset + 6)[0] // 2
            end_start = offset + 14
            start_start = end_start + seg_count * 2 + 2
            delta_start = start_start + seg_count * 2
            range_start = delta_start + seg_count * 2
            for segment in range(seg_count):
                end = struct.unpack_from(">H", data, end_start + segment * 2)[0]
                start = struct.unpack_from(">H", data, start_start + segment * 2)[0]
                if start <= codepoint <= end:
                    delta = struct.unpack_from(">h", data, delta_start + segment * 2)[0]
                    range_offset_address = range_start + segment * 2
                    range_offset = struct.unpack_from(">H", data, range_offset_address)[0]
                    if range_offset == 0:
                        return (codepoint + delta) & 0xFFFF != 0
                    glyph_address = range_offset_address + range_offset + (codepoint - start) * 2
                    glyph = struct.unpack_from(">H", data, glyph_address)[0]
                    return glyph != 0 and ((glyph + delta) & 0xFFFF) != 0
    return False


def load_font(path: Path) -> ImageFont.FreeTypeFont:
    if not path.exists():
        raise FileNotFoundError(f"Missing symbol source font: {path}")
    return ImageFont.truetype(str(path), FONT_SIZE)


def pack_rows(mask: Image.Image) -> list[int]:
    pixels = mask.load()
    stride = (mask.width + 7) // 8
    packed = [0] * (stride * mask.height)
    for y in range(mask.height):
        for x in range(mask.width):
            if pixels[x, y]:
                packed[y * stride + x // 8] |= 0x80 >> (x % 8)
    return packed


def rasterize(name: str, shortcode: str, sequence: str, font_path: Path) -> dict:
    base = ord(sequence[0])
    if not cmap_has_codepoint(font_path, base):
        raise ValueError(f"{font_path.name} does not contain U+{base:04X} for {shortcode}")
    if len(sequence) > 1 and sequence[1:] != "\ufe0e":
        raise ValueError(f"Unsupported variation sequence for {shortcode}: {sequence!r}")
    font = load_font(font_path)
    # Make the variable source's intended text style explicit and deterministic.
    if "[" in font_path.name:
        font.set_variation_by_name("Regular")
    character = chr(base)
    left, top, right, bottom = font.getbbox(character, anchor="ls")
    raw = font.getmask(character, mode="L")
    if raw.size != (right - left, bottom - top):
        raise ValueError(f"Unexpected raster bounds for {shortcode}: {raw.size} vs {(right-left, bottom-top)}")
    gray = Image.frombytes("L", raw.size, bytes(raw))
    mask = gray.point(lambda value: 255 if value >= 128 else 0, mode="1")
    if mask.width <= 0 or mask.height <= 0 or mask.getbbox() is None:
        raise ValueError(f"U+{base:04X} rendered empty for {shortcode}")
    advance = round(font.getlength(character))
    bearing_x = left
    if name == "star":
        # Widen the source ☆ mask 4% horizontally only (62 px rounds to 64).
        source_width = mask.width
        target_width = (source_width * (100 + STAR_WIDTH_INCREASE_PERCENT) + 50) // 100
        mask = mask.resize((target_width, mask.height), Image.Resampling.NEAREST)
        bearing_x = round(left * target_width / source_width)
        advance = round(advance * target_width / source_width)
    ascent, descent = font.getmetrics()
    line_height = ascent + descent
    if name == "star" and top < 0:
        # Noto Sans Symbols 2 gives this glyph a negative top that protrudes
        # above the Hairclip text line. Keep the complete Unicode mask inside
        # that line so the firmware ticker band cannot clip its top point.
        ascent = max(ascent, (-top * line_height + FONT_SIZE - 1) // FONT_SIZE)
    return {
        "name": name,
        "shortcode": shortcode,
        "sequence": sequence,
        "font": font_path.name,
        "bitmap": pack_rows(mask),
        "image": mask,
        "width": mask.width,
        "height": mask.height,
        "bearing_x": bearing_x,
        "bearing_y": top,
        "advance": advance,
        "ascent": ascent,
        "line_height": line_height,
    }


def format_values(values: list[int], width: int = 12) -> str:
    return "\n".join("  " + ", ".join(f"0x{value:02x}" for value in values[i:i + width]) + "," for i in range(0, len(values), width))


def codepoint_comment(sequence: str) -> str:
    return " ".join(f"U+{ord(character):04X}" for character in sequence)


def generate() -> None:
    assets = [
        rasterize(name, shortcode, sequence, FONT_DIR / font)
        for name, shortcode, sequence, font in SYMBOLS
    ]
    COMPANION_ASSETS.mkdir(parents=True, exist_ok=True)
    for asset in assets:
        rgba = Image.new("RGBA", asset["image"].size, (0, 0, 0, 0))
        rgba.putalpha(asset["image"].convert("L"))
        rgba.save(COMPANION_ASSETS / f"{asset['name']}.png", optimize=False)

    header = """#pragma once

// Generated by firmware/tools/generate_symbol_artwork.py.
// Sources: Noto Sans Symbols / Noto Sans Symbols 2 / Noto Sans Cham (SIL Open Font License 1.1).
// Masks use row-major, MSB-first packed bits; metrics are at 60 px font size.
// The star ascent is adjusted to keep its full source glyph inside the text line.
#include <Arduino.h>

namespace hairclip { namespace symbols {
struct Artwork {
  const uint8_t *mask;
  uint8_t width;
  uint8_t height;
  int8_t bearingX;
  int8_t bearingY;
  uint8_t advance;
  uint8_t ascent;
  uint8_t lineHeight;
};
"""
    for asset in assets:
        header += f"\n// {asset['shortcode']} = {codepoint_comment(asset['sequence'])}, {asset['font']}\n"
        header += f"const uint8_t k{asset['name'].title()}Mask[] PROGMEM = {{\n{format_values(asset['bitmap'])}\n}};\n"
        header += (
            f"const Artwork k{asset['name'].title()} = {{ k{asset['name'].title()}Mask, "
            f"{asset['width']}, {asset['height']}, {asset['bearing_x']}, {asset['bearing_y']}, "
            f"{asset['advance']}, {asset['ascent']}, {asset['line_height']} }};\n"
        )
    header += "\n} }  // namespace hairclip::symbols\n"
    FIRMWARE_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    COMPANION_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    FIRMWARE_OUTPUT.write_text(header, encoding="utf-8")

    ts = """// Generated by firmware/tools/generate_symbol_artwork.py.
// Source glyphs: Noto Sans Symbols / Noto Sans Symbols 2 / Noto Sans Cham, SIL OFL 1.1.
// Dimensions, bearings and advance are in source pixels at 60 px font size.
// The star ascent is adjusted to keep its full source glyph inside the text line.
export const symbolArtwork = {
"""
    for asset in assets:
        ts += (
            f"  '{asset['shortcode']}': {{ image: require('../../../assets/symbolArtwork/{asset['name']}.png'), "
            f"width: {asset['width']}, height: {asset['height']}, bearingX: {asset['bearing_x']}, "
            f"bearingY: {asset['bearing_y']}, advance: {asset['advance']}, ascent: {asset['ascent']}, "
            f"lineHeight: {asset['line_height']}, codepoints: '{codepoint_comment(asset['sequence'])}' }},\n"
        )
    ts += "} as const;\n"
    COMPANION_OUTPUT.write_text(ts, encoding="utf-8")


if __name__ == "__main__":
    generate()
