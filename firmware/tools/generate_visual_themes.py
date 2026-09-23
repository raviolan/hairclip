#!/usr/bin/env python3
"""Build deterministic screen-ready GIFs and synchronized device/app catalogs."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path
from typing import Sequence

from PIL import Image, ImageSequence

ROOT = Path(__file__).resolve().parents[2]
SOURCE_DIR = ROOT / "assets" / "gif"
FIRMWARE_INCLUDE = ROOT / "firmware" / "include" / "generated"
FIRMWARE_SRC = ROOT / "firmware" / "src" / "generated"
COMPANION_ASSETS = ROOT / "companion" / "assets" / "visualThemes"
COMPANION_CATALOG = ROOT / "companion" / "src" / "device" / "generated"
MANIFEST = ROOT / "generated" / "visual-themes" / "visual-themes.json"
CONFIG_PATH = Path(__file__).with_name("visual_theme_config.json")
SCREEN_SIZE = (320, 170)
FPS_TIERS = (12, 10, 8, 6)
TARGET_INTERVAL_MS = 84
GIF_TICK_MS = 10
GENERATOR_VERSION = 3

FILENAME_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


@dataclass
class GifInfo:
    width: int
    height: int
    loop: int
    frames: list[Image.Image]
    delays: list[int]
    disposals: list[int]
    transparency: bool


def display_name(stem: str) -> str:
    return " ".join(word.capitalize() for word in stem.split("-"))


def discover_sources(source_dir: Path = SOURCE_DIR) -> list[tuple[Path, str, str]]:
    paths = sorted(
        (path for path in source_dir.iterdir() if path.is_file() and path.suffix.lower() == ".gif"),
        key=lambda path: path.name,
    )
    if not paths:
        raise ValueError(f"No GIF themes found in {source_dir}")
    return catalog_sources(paths)


def catalog_sources(paths: Sequence[Path]) -> list[tuple[Path, str, str]]:
    themes: list[tuple[Path, str, str]] = []
    seen: set[str] = set()
    for path in paths:
        stable_id = path.stem
        if not FILENAME_RE.fullmatch(stable_id):
            raise ValueError(
                f"Invalid GIF filename '{path.name}'. Use lowercase kebab-case, e.g. pink-rainbow.gif"
            )
        if stable_id in seen:
            raise ValueError(f"Duplicate visual theme ID '{stable_id}'")
        seen.add(stable_id)
        themes.append((path, stable_id, display_name(stable_id)))
    return themes


def _flatten_on_black(frame: Image.Image) -> Image.Image:
    rgba = frame.convert("RGBA")
    canvas = Image.new("RGBA", rgba.size, (0, 0, 0, 255))
    canvas.alpha_composite(rgba)
    return canvas.convert("RGB")


def read_gif(path: Path) -> GifInfo:
    with Image.open(path) as image:
        width, height = image.size
        loop = int(image.info.get("loop", 0))
        frames: list[Image.Image] = []
        delays: list[int] = []
        disposals: list[int] = []
        transparency = image.info.get("transparency") is not None
        for frame in ImageSequence.Iterator(image):
            # Pillow exposes fully composited frames here, including disposal 2/3.
            transparency = transparency or frame.info.get("transparency") is not None or "A" in frame.getbands()
            delays.append(max(GIF_TICK_MS, int(frame.info.get("duration", 100))))
            disposals.append(int(getattr(frame, "disposal_method", 0)))
            frames.append(_flatten_on_black(frame.copy()))
    if not frames:
        raise ValueError(f"{path.name}: contains no frames")
    return GifInfo(width, height, loop, frames, delays, disposals, transparency)


def fit_frame(frame: Image.Image) -> Image.Image:
    if frame.size == SCREEN_SIZE:
        return frame.copy()
    scale = min(SCREEN_SIZE[0] / frame.width, SCREEN_SIZE[1] / frame.height)
    size = (max(1, round(frame.width * scale)), max(1, round(frame.height * scale)))
    fitted = frame.resize(size, Image.Resampling.NEAREST)
    canvas = Image.new("RGB", SCREEN_SIZE, (0, 0, 0))
    canvas.paste(fitted, ((SCREEN_SIZE[0] - size[0]) // 2, (SCREEN_SIZE[1] - size[1]) // 2))
    return canvas


def collapse_consecutive(frames: Sequence[Image.Image], delays: Sequence[int]) -> tuple[list[Image.Image], list[int]]:
    collapsed_frames: list[Image.Image] = []
    collapsed_delays: list[int] = []
    previous: bytes | None = None
    for frame, delay in zip(frames, delays):
        pixels = frame.tobytes()
        if previous == pixels:
            collapsed_delays[-1] += delay
        else:
            collapsed_frames.append(frame)
            collapsed_delays.append(delay)
            previous = pixels
    return collapsed_frames, collapsed_delays


def select_timing_aware(
    frames: Sequence[Image.Image], delays: Sequence[int], minimum_interval_ms: int = TARGET_INTERVAL_MS
) -> tuple[list[Image.Image], list[int], list[int]]:
    """Select source states on their timeline without speeding up the loop."""
    if len(frames) != len(delays) or not frames:
        raise ValueError("frames and delays must be non-empty and have equal length")
    starts: list[int] = []
    elapsed = 0
    for delay in delays:
        starts.append(elapsed)
        elapsed += int(delay)
    # Preserve a source whose effective presentation rate is already at or
    # below the ceiling, including variable-delay animations with short
    # individual transitions.
    if len(frames) * minimum_interval_ms <= elapsed:
        return list(frames), list(delays), list(range(len(frames)))
    selected = [0]
    for index in range(1, len(frames)):
        if starts[index] - starts[selected[-1]] >= minimum_interval_ms:
            selected.append(index)
    while len(selected) > 1 and elapsed - starts[selected[-1]] < minimum_interval_ms:
        selected.pop()
    selected_delays = [
        (starts[selected[pos + 1]] if pos + 1 < len(selected) else elapsed) - starts[index]
        for pos, index in enumerate(selected)
    ]
    return [frames[index] for index in selected], selected_delays, selected


def quantize_delays(delays: Sequence[int], tick_ms: int = GIF_TICK_MS) -> list[int]:
    """Quantize event boundaries with cumulative error, not per-frame drift."""
    if not delays:
        raise ValueError("at least one delay is required")
    result: list[int] = []
    exact_total = 0
    emitted_total = 0
    for delay in delays:
        exact_total += int(delay)
        rounded_boundary = max(emitted_total + tick_ms, ((exact_total + tick_ms // 2) // tick_ms) * tick_ms)
        result.append(rounded_boundary - emitted_total)
        emitted_total = rounded_boundary
    return result


def _encode_normalized(frames: Sequence[Image.Image], delays: Sequence[int], loop: int, output: Path) -> None:
    palettes = [frame.convert("P", palette=Image.Palette.ADAPTIVE, colors=256) for frame in frames]
    palettes[0].save(
        output,
        save_all=True,
        append_images=palettes[1:],
        duration=list(delays),
        loop=loop,
        disposal=1,
        optimize=False,
    )


def gifsicle_version(executable: str) -> str:
    result = subprocess.run([executable, "--version"], check=True, capture_output=True, text=True)
    return result.stdout.splitlines()[0].strip()


def optimize_gif(executable: str, source: Path, output: Path) -> None:
    subprocess.run(
        [executable, "-O3", "--no-comments", str(source), "-o", str(output)],
        check=True,
        capture_output=True,
        text=True,
    )


def _timeline(info: GifInfo) -> list[tuple[int, bytes]]:
    timeline: list[tuple[int, bytes]] = []
    for frame, delay in zip(info.frames, info.delays):
        pixels = frame.tobytes()
        if timeline and timeline[-1][1] == pixels:
            timeline[-1] = (timeline[-1][0] + delay, pixels)
        else:
            timeline.append((delay, pixels))
    return timeline


def validate_candidate(
    path: Path, intended_frames: Sequence[Image.Image], intended_delays: Sequence[int], loop: int
) -> GifInfo:
    result = read_gif(path)
    if (result.width, result.height) != SCREEN_SIZE:
        raise ValueError(f"{path.name}: generated canvas is {result.width}x{result.height}, expected 320x170")
    if result.loop != loop:
        raise ValueError(f"{path.name}: loop changed from {loop} to {result.loop}")
    intended = GifInfo(320, 170, loop, list(intended_frames), list(intended_delays), [], False)
    result_timeline = _timeline(result)
    intended_timeline = _timeline(intended)
    if len(result_timeline) != len(intended_timeline):
        raise ValueError(f"{path.name}: optimized frame states changed")
    for (actual_delay, actual_pixels), (expected_delay, expected_pixels) in zip(result_timeline, intended_timeline):
        if actual_delay != expected_delay or actual_pixels != expected_pixels:
            raise ValueError(f"{path.name}: optimized compositing, colors, or timing changed")
    return result


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _load_config() -> dict:
    config = json.loads(CONFIG_PATH.read_text())
    required = {
        "acceptedAggregateBytes",
        "materialAggregateGrowthBytes",
        "partitionHeadroomWarningBytes",
        "inflationExceptions",
    }
    missing = sorted(required - config.keys())
    if missing:
        raise ValueError(f"Missing visual-theme config keys: {', '.join(missing)}")
    return config


def _generator_fingerprint(sources: Sequence[tuple[Path, str, str]], config: dict, tool_version: str) -> str:
    digest = hashlib.sha256()
    digest.update(f"generator-version={GENERATOR_VERSION}\n".encode())
    digest.update(Path(__file__).read_bytes())
    digest.update(json.dumps(config, sort_keys=True, separators=(",", ":")).encode())
    digest.update(tool_version.encode())
    for path, stable_id, name in sources:
        digest.update(path.name.encode())
        digest.update(stable_id.encode())
        digest.update(name.encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()


def _artifact_unchanged(path: Path, expected_hash: str) -> bool:
    return path.is_file() and _sha256(path.read_bytes()) == expected_hash


def outputs_are_current(fingerprint: str, sources: Sequence[tuple[Path, str, str]]) -> bool:
    try:
        manifest = json.loads(MANIFEST.read_text())
        if manifest.get("generatorFingerprint") != fingerprint:
            return False
        hashes = manifest["artifactSha256"]
        fixed = {
            FIRMWARE_INCLUDE / "visual_theme_assets.h": hashes["firmwareHeader"],
            FIRMWARE_SRC / "visual_theme_assets.cpp": hashes["firmwareSource"],
            COMPANION_CATALOG / "visualThemeCatalog.ts": hashes["companionCatalog"],
        }
        if not all(_artifact_unchanged(path, digest) for path, digest in fixed.items()):
            return False
        themes = {theme["id"]: theme for theme in manifest["themes"]}
        if set(themes) != {stable_id for _, stable_id, _ in sources}:
            return False
        return all(
            _artifact_unchanged(COMPANION_ASSETS / f"{stable_id}.gif", themes[stable_id]["generatedSha256"])
            for _, stable_id, _ in sources
        )
    except (KeyError, OSError, TypeError, ValueError, json.JSONDecodeError):
        return False


def packed_words(data: bytes) -> str:
    padded = data + b"\0" * ((4 - len(data) % 4) % 4)
    return ",".join(f"0x{int.from_bytes(padded[i:i + 4], 'little'):08x}" for i in range(0, len(padded), 4))


def render_firmware(themes: Sequence[dict]) -> tuple[bytes, bytes]:
    declarations: list[str] = []
    definitions: list[str] = []
    entries: list[str] = []
    ids: list[str] = []
    for theme in themes:
        symbol = re.sub(r"[^a-z0-9]", "_", theme["id"])
        data = theme["_gifData"]
        declarations.append(f"extern const uint32_t kVisual_{symbol}[] PROGMEM;")
        definitions.append(f"const uint32_t kVisual_{symbol}[] PROGMEM = {{{packed_words(data)}}};")
        entries.append(
            f'  {{"{theme["id"]}", reinterpret_cast<const uint8_t *>(kVisual_{symbol}), {len(data)}, '
            f'{theme["generatedWidth"]}, {theme["generatedHeight"]}, {theme["generatedFrameCount"]}}},'
        )
        ids.append(f'  "{theme["id"]}",')
    header = (
        "#pragma once\n#include <Arduino.h>\n#include <pgmspace.h>\nnamespace visual_themes {\n"
        "struct Asset { const char *id; const uint8_t *gifData; uint32_t gifSize; uint16_t width; uint16_t height; uint16_t frameCount; };\n"
        f"constexpr uint8_t kAssetCount = {len(themes)};\n"
        "extern const char *const kVisualThemeIds[kAssetCount];\n"
        + "\n".join(declarations)
        + "\nextern const Asset kAssets[kAssetCount];\n}\n"
    )
    source = (
        '#include "generated/visual_theme_assets.h"\nnamespace visual_themes {\n'
        "const char *const kVisualThemeIds[kAssetCount] = {\n"
        + "\n".join(ids)
        + "};\n"
        + "\n".join(definitions)
        + "\nconst Asset kAssets[kAssetCount] = {\n"
        + "\n".join(entries)
        + "\n};\n}\n"
    )
    return header.encode(), source.encode()


def render_companion(themes: Sequence[dict]) -> bytes:
    imports: list[str] = []
    entries: list[str] = []
    for theme in themes:
        imports.append(f"  '{theme['id']}': require('../../../assets/visualThemes/{theme['id']}.gif'),")
        entries.append(
            "  { id: '%s', name: '%s', width: %d, height: %d, frameCount: %d, frameDelaysMs: %s, loop: %d, sourceFilename: '%s', sourceBytes: %d, transparency: %s, generatedDeviceBytes: %d, generatedAssetBytes: %d, generatedRuntimeWidth: %d, generatedRuntimeHeight: %d, optimization: '%s' },"
            % (
                theme["id"], theme["displayName"], theme["sourceWidth"], theme["sourceHeight"],
                theme["generatedFrameCount"], json.dumps(theme["generatedFrameDelaysMs"]), theme["generatedLoop"],
                theme["sourceFilename"], theme["sourceBytes"], str(theme["sourceTransparency"]).lower(),
                theme["generatedBytes"], theme["generatedBytes"], theme["generatedWidth"],
                theme["generatedHeight"], theme["optimizationMode"],
            )
        )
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
""" % (
        " | ".join("'" + theme["id"] + "'" for theme in themes),
        ", ".join("'" + theme["id"] + "'" for theme in themes),
        "\n".join(entries),
        "\n".join(imports),
    )
    return catalog.encode()


def replace_if_changed(path: Path, data: bytes) -> bool:
    if path.is_file() and path.read_bytes() == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as temporary:
            temporary.write(data)
            temporary.flush()
            os.fsync(temporary.fileno())
        os.replace(temporary_name, path)
    except Exception:
        try:
            os.unlink(temporary_name)
        except FileNotFoundError:
            pass
        raise
    return True


def validate_inflation(stable_id: str, source_bytes: int, generated_bytes: int, exceptions: dict) -> str | None:
    delta = generated_bytes - source_bytes
    ratio = generated_bytes / source_bytes
    material = delta > 128 * 1024 and ratio > 1.5
    exception = exceptions.get(stable_id)
    if material and not exception:
        raise ValueError(
            f"{stable_id}: material inflation ({generated_bytes:,} bytes, {ratio:.2f}x source); "
            "add a reasoned inflationExceptions entry to visual_theme_config.json to accept it"
        )
    return str(exception) if material else None


def validate_aggregate(generated_bytes: int, accepted_bytes: int, threshold_bytes: int) -> None:
    growth = generated_bytes - accepted_bytes
    if growth > threshold_bytes:
        raise ValueError(
            f"aggregate growth {growth:,} exceeds the configured {threshold_bytes:,}-byte threshold; "
            "do not change acceptedAggregateBytes until the increase is intentional, the selected candidates "
            "justify it, and a complete firmware build proves that the application partition still has adequate "
            "headroom; never accept a GIF payload that cannot fit the application partition"
        )


def frame_rectangle_counts(path: Path) -> tuple[int, int]:
    full = 0
    partial = 0
    with Image.open(path) as image:
        for index in range(getattr(image, "n_frames", 1)):
            image.seek(index)
            boxes = [tile[1] for tile in image.tile if len(tile) > 1]
            rectangle = boxes[0] if boxes else (0, 0, image.width, image.height)
            if rectangle == (0, 0, image.width, image.height):
                full += 1
            else:
                partial += 1
    return full, partial


def _candidate(path: Path, info: GifInfo, mode: str, target_fps: int | None, accepted: bool = False) -> dict:
    data = path.read_bytes()
    full, partial = frame_rectangle_counts(path)
    duration = sum(info.delays)
    return {
        "mode": mode,
        "targetFps": target_fps,
        "bytes": len(data),
        "frameCount": len(info.frames),
        "frameDelaysMs": info.delays,
        "totalDurationMs": duration,
        "effectiveFps": round(len(info.frames) * 1000 / duration, 3),
        "loop": info.loop,
        "fullFrameRectangles": full,
        "deltaFrameRectangles": partial,
        "acceptedCompatibilityCandidate": accepted,
        "sha256": _sha256(data),
        "_gifData": data,
        "_info": info,
    }


def _accepted_manifest_themes() -> dict[str, dict]:
    try:
        return {theme["id"]: theme for theme in json.loads(MANIFEST.read_text())["themes"]}
    except (OSError, KeyError, TypeError, json.JSONDecodeError):
        return {}


def _source_matches_previous(theme: dict, source: Path, info: GifInfo) -> bool:
    previous_loop = theme.get("sourceLoop", theme.get("loop"))
    return (
        theme.get("sourceFilename") == source.name
        and theme.get("sourceWidth") == info.width
        and theme.get("sourceHeight") == info.height
        and theme.get("sourceBytes") == source.stat().st_size
        and theme.get("sourceFrameCount") == len(info.frames)
        and theme.get("sourceFrameDelaysMs") == info.delays
        and previous_loop == info.loop
    )


def _accepted_candidate(source: Path, stable_id: str, source_info: GifInfo, previous: dict | None) -> dict | None:
    path = COMPANION_ASSETS / f"{stable_id}.gif"
    if not previous or not path.is_file() or not _source_matches_previous(previous, source, source_info):
        return None
    data = path.read_bytes()
    previous_bytes = previous.get("generatedBytes", previous.get("generatedDeviceBytes"))
    if previous_bytes != len(data):
        return None
    info = read_gif(path)
    if (info.width, info.height) != SCREEN_SIZE or info.loop != source_info.loop:
        return None
    if abs(sum(info.delays) - sum(source_info.delays)) > GIF_TICK_MS:
        return None
    return _candidate(path, info, "accepted generated compatibility fallback", None, accepted=True)


def _deduplicate_candidates(candidates: Sequence[dict]) -> list[dict]:
    by_hash: dict[str, dict] = {}
    for candidate in candidates:
        existing = by_hash.get(candidate["sha256"])
        if existing is None or (
            candidate["frameCount"], not candidate["acceptedCompatibilityCandidate"], candidate["mode"]
        ) > (
            existing["frameCount"], not existing["acceptedCompatibilityCandidate"], existing["mode"]
        ):
            by_hash[candidate["sha256"]] = candidate
    return sorted(by_hash.values(), key=lambda item: (item["frameCount"], item["bytes"], item["mode"]))


def _build_theme_candidates(
    source: Path,
    stable_id: str,
    name: str,
    stage: Path,
    gifsicle: str,
    previous: dict | None,
) -> dict:
    source_info = read_gif(source)
    fitted = [fit_frame(frame) for frame in source_info.frames]
    collapsed_frames, collapsed_delays = collapse_consecutive(fitted, source_info.delays)
    candidates: list[dict] = []
    accepted = _accepted_candidate(source, stable_id, source_info, previous)
    if accepted:
        candidates.append(accepted)

    no_spatial_change = (source_info.width, source_info.height) == SCREEN_SIZE
    normalized_keys: set[tuple[tuple[int, ...], tuple[int, ...]]] = set()
    direct_added = False
    for tier in FPS_TIERS:
        interval = (1000 + tier - 1) // tier
        selected_frames, selected_delays, selected_indices = select_timing_aware(
            collapsed_frames, collapsed_delays, interval
        )
        generated_delays = quantize_delays(selected_delays)
        no_temporal_change = (
            len(selected_frames) == len(source_info.frames)
            and selected_indices == list(range(len(source_info.frames)))
        )
        if no_spatial_change and no_temporal_change:
            if direct_added:
                continue
            direct = stage / f"{stable_id}.direct.o3.gif"
            optimize_gif(gifsicle, source, direct)
            direct_info = validate_candidate(direct, fitted, quantize_delays(source_info.delays), source_info.loop)
            candidates.append(_candidate(direct, direct_info, "direct gifsicle -O3 (native timing)", tier))
            direct_added = True
            continue
        key = (tuple(selected_indices), tuple(generated_delays))
        if key in normalized_keys:
            continue
        normalized_keys.add(key)
        raw = stage / f"{stable_id}.{tier}fps.normalized.gif"
        optimized = stage / f"{stable_id}.{tier}fps.o3.gif"
        _encode_normalized(selected_frames, generated_delays, source_info.loop, raw)
        optimize_gif(gifsicle, raw, optimized)
        optimized_info = validate_candidate(optimized, selected_frames, generated_delays, source_info.loop)
        candidates.append(
            _candidate(optimized, optimized_info, f"timing-aware {tier} FPS tier + gifsicle -O3", tier)
        )

    candidates = _deduplicate_candidates(candidates)
    if not candidates:
        raise ValueError(f"{stable_id}: no valid GIF candidate was produced")
    return {
        "id": stable_id,
        "displayName": name,
        "sourceFilename": source.name,
        "sourceWidth": source_info.width,
        "sourceHeight": source_info.height,
        "sourceBytes": source.stat().st_size,
        "sourceSha256": _sha256(source.read_bytes()),
        "sourceFrameCount": len(source_info.frames),
        "sourceFrameDelaysMs": source_info.delays,
        "sourceLoop": source_info.loop,
        "sourceTotalDurationMs": sum(source_info.delays),
        "sourcePresentationFps": round(len(source_info.frames) * 1000 / sum(source_info.delays), 3),
        "sourceTransparency": source_info.transparency,
        "sourceDisposalModes": sorted(set(source_info.disposals)),
        "previousAcceptedBytes": previous.get("generatedBytes", previous.get("generatedDeviceBytes")) if previous else None,
        "_candidates": candidates,
    }


def select_candidates_within_budget(themes: Sequence[dict], budget: int) -> list[dict]:
    selected: dict[str, dict] = {}
    for theme in themes:
        selected[theme["id"]] = min(
            theme["_candidates"], key=lambda candidate: (candidate["bytes"], -candidate["frameCount"], candidate["mode"])
        )
    base_total = sum(candidate["bytes"] for candidate in selected.values())
    if base_total > budget:
        details = ", ".join(
            f"{theme['id']}={selected[theme['id']]['bytes']:,}" for theme in sorted(themes, key=lambda item: item["id"])
        )
        raise ValueError(
            f"smallest valid candidate set is {base_total:,} bytes, exceeding the approved {budget:,}-byte budget; "
            f"per-asset minima: {details}"
        )

    while True:
        used = sum(candidate["bytes"] for candidate in selected.values())
        remaining = budget - used
        upgrades: list[tuple[Fraction, str, int, int, dict]] = []
        for theme in themes:
            current = selected[theme["id"]]
            for candidate in theme["_candidates"]:
                frame_gain = candidate["frameCount"] - current["frameCount"]
                byte_cost = candidate["bytes"] - current["bytes"]
                if frame_gain <= 0 or byte_cost > remaining:
                    continue
                score = Fraction(frame_gain, theme["sourceFrameCount"] * max(1, byte_cost))
                upgrades.append((score, theme["id"], -frame_gain, byte_cost, candidate))
        if not upgrades:
            break
        upgrades.sort(key=lambda item: (-item[0], item[1], item[2], item[3], item[4]["mode"]))
        _, stable_id, _, _, candidate = upgrades[0]
        selected[stable_id] = candidate
    return [selected[theme["id"]] for theme in themes]


def _apply_selected_candidate(theme: dict, selected: dict, config: dict) -> dict:
    data = selected["_gifData"]
    info = selected["_info"]
    delta = len(data) - theme["sourceBytes"]
    ratio = len(data) / theme["sourceBytes"]
    warnings: list[str] = []
    if delta > 0:
        warnings.append(f"generated output is {delta:,} bytes larger than source")
    exception = validate_inflation(theme["id"], theme["sourceBytes"], len(data), config["inflationExceptions"])
    if exception:
        warnings.append(f"material inflation exception: {exception}")
    reports = []
    for candidate in theme["_candidates"]:
        reports.append({
            key: value for key, value in candidate.items() if not key.startswith("_")
        } | {"selected": candidate["sha256"] == selected["sha256"]})
    result = {key: value for key, value in theme.items() if key != "_candidates"}
    result.update({
        "generatedWidth": info.width,
        "generatedHeight": info.height,
        "generatedBytes": len(data),
        "generatedStorageBytes": len(data) + ((4 - len(data) % 4) % 4),
        "generatedFrameCount": len(info.frames),
        "generatedFrameDelaysMs": info.delays,
        "generatedLoop": info.loop,
        "generatedTotalDurationMs": sum(info.delays),
        "generatedPresentationFps": selected["effectiveFps"],
        "selectedTargetFps": selected["targetFps"],
        "optimizationMode": selected["mode"],
        "byteDelta": delta,
        "generatedToSourceRatio": round(ratio, 6),
        "warning": "; ".join(warnings) if warnings else None,
        "generatedSha256": selected["sha256"],
        "candidateReport": reports,
        "_gifData": data,
    })
    return result


def _print_candidate_report(themes: Sequence[dict], selected_themes: Sequence[dict]) -> None:
    selected_by_id = {theme["id"]: theme for theme in selected_themes}
    for theme in themes:
        selected_sha = selected_by_id[theme["id"]]["generatedSha256"]
        previous = theme.get("previousAcceptedBytes")
        print(f"{theme['id']}: previous accepted={previous if previous is not None else 'none'} bytes")
        for candidate in theme["_candidates"]:
            marker = "SELECTED" if candidate["sha256"] == selected_sha else "rejected"
            target = "native/accepted" if candidate["targetFps"] is None else f"{candidate['targetFps']} FPS tier"
            print(
                f"  {marker:8} {candidate['bytes']:>9,} bytes  {candidate['frameCount']:>3} frames  "
                f"{candidate['totalDurationMs']:>5} ms  {candidate['effectiveFps']:>6.3f} FPS  "
                f"rectangles full={candidate['fullFrameRectangles']} delta={candidate['deltaFrameRectangles']}  "
                f"{target}  {candidate['mode']}"
            )


def generate(dry_run: bool = False) -> None:
    config = _load_config()
    gifsicle = shutil.which("gifsicle")
    if not gifsicle:
        raise RuntimeError("gifsicle is required (macOS: brew install gifsicle)")
    tool_version = gifsicle_version(gifsicle)
    sources = discover_sources()
    fingerprint = _generator_fingerprint(sources, config, tool_version)
    if not dry_run and outputs_are_current(fingerprint, sources):
        manifest = json.loads(MANIFEST.read_text())
        print(
            f"Visual themes are current: {len(sources)} themes, "
            f"{manifest['aggregate']['generatedBytes']:,} compressed bytes ({tool_version})"
        )
        return
    with tempfile.TemporaryDirectory(prefix="hairclip-visual-themes-") as temporary:
        stage = Path(temporary)
        previous_themes = _accepted_manifest_themes()
        candidate_themes = [
            _build_theme_candidates(path, stable_id, name, stage, gifsicle, previous_themes.get(stable_id))
            for path, stable_id, name in sources
        ]
        budget = int(config["acceptedAggregateBytes"])
        selected = select_candidates_within_budget(candidate_themes, budget)
        themes = [
            _apply_selected_candidate(theme, choice, config)
            for theme, choice in zip(candidate_themes, selected)
        ]
        _print_candidate_report(candidate_themes, themes)
        source_total = sum(theme["sourceBytes"] for theme in themes)
        generated_total = sum(theme["generatedBytes"] for theme in themes)
        accepted = budget
        threshold = int(config["materialAggregateGrowthBytes"])
        aggregate_delta = generated_total - accepted
        print(
            f"Aggregate GIF payload: {generated_total:,} bytes; accepted baseline {accepted:,}; "
            f"delta {aggregate_delta:+,} bytes"
        )
        for theme in themes:
            if theme["byteDelta"] > 0:
                print(f"SIZE INCREASE {theme['id']}: {theme['byteDelta']:+,} bytes ({theme['generatedToSourceRatio']:.2f}x)")
        validate_aggregate(generated_total, accepted, threshold)
        header, firmware_source = render_firmware(themes)
        companion_catalog = render_companion(themes)
        artifact_hashes = {
            "firmwareHeader": _sha256(header), "firmwareSource": _sha256(firmware_source),
            "companionCatalog": _sha256(companion_catalog),
        }
        manifest_themes = [{key: value for key, value in theme.items() if key != "_gifData"} for theme in themes]
        manifest = {
            "generator": "firmware/tools/generate_visual_themes.py", "generatorVersion": GENERATOR_VERSION,
            "generatorFingerprint": fingerprint, "gifsicleVersion": tool_version,
            "strategy": "storage-aware selection across validated native, 12/10/8/6 FPS, and accepted compatibility candidates",
            "targetWidth": SCREEN_SIZE[0], "targetHeight": SCREEN_SIZE[1],
            "minimumPresentationIntervalMs": TARGET_INTERVAL_MS, "acceptedAggregateBytes": accepted,
            "materialAggregateGrowthBytes": threshold,
            "aggregate": {"sourceBytes": source_total, "generatedBytes": generated_total,
                          "priorBaselineBytes": accepted, "deltaFromPriorBaselineBytes": aggregate_delta},
            "firmwareDeviceBytes": generated_total, "artifactSha256": artifact_hashes, "themes": manifest_themes,
        }
        manifest_bytes = (json.dumps(manifest, indent=2) + "\n").encode()
        replacements: list[tuple[Path, bytes]] = [
            (FIRMWARE_INCLUDE / "visual_theme_assets.h", header),
            (FIRMWARE_SRC / "visual_theme_assets.cpp", firmware_source),
            (COMPANION_CATALOG / "visualThemeCatalog.ts", companion_catalog),
        ]
        replacements.extend((COMPANION_ASSETS / f"{theme['id']}.gif", theme["_gifData"]) for theme in themes)
        replacements.append((MANIFEST, manifest_bytes))
        if dry_run:
            print("Dry run: validated staged outputs; repository artifacts were not replaced")
            return
        changed = sum(1 for path, data in replacements if replace_if_changed(path, data))
        expected = {f"{theme['id']}.gif" for theme in themes}
        for stale in sorted(COMPANION_ASSETS.glob("*.gif")):
            if stale.name not in expected:
                stale.unlink()
        print(
            f"Generated {len(themes)} visual themes; compressed device bytes: {generated_total:,}; "
            f"updated artifacts: {changed}; {tool_version}"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="build, validate, and report candidates without replacing outputs")
    args = parser.parse_args()
    try:
        generate(dry_run=args.dry_run)
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Visual theme generation failed: {error}") from error


if __name__ == "__main__":
    main()
