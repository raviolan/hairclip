# Animated visual themes

The built-in animated themes use only the source GIFs in `assets/gif/`. Friendly,
content-based IDs and the checked-in inventory are generated with:

```text
python3 firmware/tools/generate_visual_themes.py
```

`pio run` invokes the same generator through the PlatformIO pre-build hook, so
adding or removing a kebab-case `.gif` in `assets/gif/` is enough; no catalog or
firmware source editing is required.

The generator writes the development inventory to
`generated/visual-themes/visual-themes.json`, companion preview GIFs and catalog
metadata to `companion/assets/visualThemes/` and
`companion/src/device/generated/`, and firmware catalog data to
`firmware/include/generated/` and `firmware/src/generated/`. Add a new source GIF,
update the mapping in the generator when a friendly name is needed, run it, then
rebuild both targets.

To keep all 11 built-ins within the ESP32-S3 flash budget, the generator preserves
the prepared 320×170 screen pixels and source palette, then samples animation
frequency per theme where needed (durations are accumulated). Frames are stored as
compressed, fully composited GIF data; the firmware decodes only the active theme
into the existing sprite and converts palette RGB directly to RGB565. No RGB332 or
64×34 intermediate is used. The current generated device payload is about 4.20 MiB;
the manifest records each theme's output dimensions, frame count, timing, and
optimization strategy. Companion previews use the same generated GIFs.

BLE configuration carries only the visual-theme IDs and rotation, never GIF bytes.
