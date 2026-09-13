# Animated visual themes

The built-in animated themes use only the source GIFs in `assets/gif/`. Friendly,
content-based IDs and the checked-in inventory are generated with:

```text
python3 firmware/tools/generate_visual_themes.py
```

The generator writes the development inventory to
`generated/visual-themes/visual-themes.json`, companion preview GIFs and catalog
metadata to `companion/assets/visualThemes/` and
`companion/src/device/generated/`, and firmware catalog data to
`firmware/include/generated/` and `firmware/src/generated/`. Add a new source GIF,
update the mapping in the generator when a friendly name is needed, run it, then
rebuild both targets.

To keep all 11 built-ins within the ESP32-S3 flash budget, each source frame is
converted to an indexed RGB332 frame at 64×34 (nearest-neighbor expansion to the
device's 320×170 display). Frame order, delays, looping, and source dimensions are
retained in the manifest. Firmware renders only the active theme, one scanline at a
time, so it does not decode all frames into RAM. The generated firmware payload is
approximately 1.98 MiB; companion previews use the same adapted 64×34 composition.

BLE configuration carries only the visual-theme IDs and rotation, never GIF bytes.
