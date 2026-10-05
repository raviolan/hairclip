# Press Start 2P

`PressStart2P-Regular.ttf` is the canonical project font. Its SIL Open Font
License is preserved as `OFL.txt` in this directory.

The firmware artifacts `firmware/include/fonts/press_start_2p_{20,30,40,50,60}.h`
are generated from this file for the contiguous range U+0020–U+00F6. This
includes the Swedish characters `ä` (U+00E4), `å` (U+00E5), `ö` (U+00F6), and
the ASCII apostrophe `'` (U+0027). Regenerate them with:

```sh
python3 firmware/tools/generate_press_start_font.py
```

## Symbol artwork sources

`symbol-artwork/NotoSansCham[wght].ttf` is used only by
`firmware/tools/generate_symbol_artwork.py` to rasterize U+AA5C (`꩜`). Its
SIL Open Font License is included as `symbol-artwork/NotoSansCham-OFL.txt`.
The generated monochrome bitmap and metrics are committed for the firmware
and companion preview; neither runtime loads this font.
