# Animated visual themes

`assets/gif/` is the only source inventory. A source filename must be lowercase
kebab-case (`pink-rainbow.gif`); its stem is the stable device/configuration ID
and its title-cased stem is the display name. IDs must be unique. Existing IDs
must not be renamed because saved selections and rotations refer to them.

## Generation

Install Python 3, Pillow, and Gifsicle (the verified build used 1.96). On macOS:

```text
brew install gifsicle
python3 -m pip install Pillow
```

Run generation from the repository root:

```text
python3 firmware/tools/generate_visual_themes.py
```

Use `--dry-run` to build, validate, allocate, and report every candidate without
replacing any checked-in output.

`pio run` invokes the same command through
`firmware/tools/generate_visual_themes_pre.py`. Missing Gifsicle is a hard error
with an installation hint; the pipeline does not fall back to Pillow-only
output. The generator fingerprints its own settings, source bytes, acceptance
configuration, and Gifsicle version. It verifies hashes before taking the fast
no-op path and does not rewrite unchanged outputs.

Add a GIF by copying a correctly named file into `assets/gif/` and running the
generator. One staged conversion supplies all outputs:

- compressed GIF bytes embedded by `firmware/src/generated/visual_theme_assets.cpp`;
- byte-identical companion previews in `companion/assets/visualThemes/`;
- the compatible TypeScript catalog in `companion/src/device/generated/`;
- the detailed report in `generated/visual-themes/visual-themes.json`.

All candidates are converted and validated before repository outputs are
atomically replaced. A conversion, fidelity, duplicate-ID, inflation, or budget
failure leaves the existing output set untouched.

## Timing, pixels, and GIF optimization

Output canvases are always 320×170. Exact-size inputs avoid resampling. Other
sizes retain the existing nearest-neighbor aspect-fit on a centered black
320×170 canvas; they are not stretched or cropped. The firmware continues to
decode compressed GIF bytes with AnimatedGIF into the existing full-screen
LovyanGFX sprite and RGB565 path.

The timing reducer works from composited source frames and their presentation
timestamps. It measures useful 12, 10, 8, and 6 FPS tiers. A tier never
duplicates frames, and an animation already slower than that tier retains its
native timing. For faster sources, retained transitions are selected from the
timeline, skipped durations are accumulated, loop duration and loop count are
preserved, and centisecond delays use cumulative-error rounding. Consecutive
identical composited states are collapsed.

Normalized candidates contain correctly composited frames and then pass through
`gifsicle -O3`, allowing unchanged regions to become optimized rectangles with
useful transparency and LZW compression. Exact-size/non-reduced sources use a
direct `-O3` candidate without Pillow re-encoding. The currently accepted
generated asset is also validated and retained as a compatibility fallback.
Generated candidates are
decoded again and compared as fully composited RGB frames, not accepted from GIF
metadata alone. The current source inventory uses transparency and disposal 1;
the tests also cover background disposal and transparent partial frames.

Selection starts with the smallest valid candidate for every theme. If that set
does not fit `acceptedAggregateBytes`, generation fails with the per-theme
minimum sizes. Remaining bytes are spent greedily on the upgrade with the most
additional retained frames, normalized by source frame count, per added byte.
Stable IDs break ties. Candidate size, tier, effective FPS, duration, frame
count, and full/delta rectangle counts are printed and stored in the manifest.
This deliberately measures rather than assumes that a lower tier is smaller.

## Storage acceptance and reports

`firmware/tools/visual_theme_config.json` is the source-controlled acceptance
file. `acceptedAggregateBytes` is never rewritten by generation.
`materialAggregateGrowthBytes` is the allowed aggregate growth before explicit
review, and `partitionHeadroomWarningBytes` controls the post-link warning.

Every size increase is printed and recorded. A single asset is materially
inflated only when it is both more than 128 KiB larger than its source and more
than 150% of its source. Such an asset fails unless
`inflationExceptions` contains its stable ID and a human-readable reason, for
example:

```json
{
  "inflationExceptions": {
    "example-theme": "Full-screen compositing is required to preserve disposal 3"
  }
}
```

There are currently no asset-specific exceptions. Only change
`acceptedAggregateBytes` after confirming that growth is intentional, selected
candidates justify it, a complete firmware build fits, and adequate application
headroom remains. Never accept a payload that cannot fit the partition; do not
raise the growth threshold merely to make a run pass.

The manifest reports source/generated dimensions, bytes, frame counts, every
delay, loop values, total durations, effective rates, transparency/disposal,
candidate choice, hashes, byte deltas, ratios, warnings, and aggregate totals.

The current checked-in catalog has 20 themes and 7,424,366 compressed GIF bytes,
11,124 bytes below the 7,435,490-byte accepted budget. The previous strategy's
19,334,737-byte all-high-quality result is retained as a diagnostic comparison,
not an accepted baseline. The current allocation doubles Aquarium from 14 to 28
frames, Hearts from 9 to 18, and Pixel Aquarium from 11 to all 22 source frames;
the other themes retain their accepted compatibility assets because their next
measured motion upgrades cost more than the remaining budget.

## Firmware size and device checks

After linking, the PlatformIO hook reads `firmware.bin`, parses the sole app
partition from `firmware/partitions_hairclip_16mb.csv`, and reports binary bytes,
partition capacity, remaining bytes, percentage used, and generated GIF payload.
It warns below the configured headroom threshold and independently fails if the
binary exceeds the partition. The partition layout remains unchanged. The
verified current build is 8,284,432 bytes in a 15,728,640-byte app partition,
leaving 7,444,208 bytes of headroom.

Enable GIF heap measurements with `-DHAIRCLIP_GIF_DIAGNOSTICS`. On hardware,
repeatedly boot in text mode, enter a theme, switch several themes, return to
text, and re-enter. Confirm no resets, flicker, stale regions, color/orientation
changes, or playback-speed anomalies, and verify that free heap after close
returns within allocator tolerance. Also change text, ticker, blink, brightness,
and unrelated configuration while a GIF is active; only a theme change or entry
into visual mode should reopen the decoder.
