# Press Start 2P

`PressStart2P-Regular.ttf` is the canonical project font. Its SIL Open Font
License is preserved as `OFL.txt` in this directory.

The firmware artifact `firmware/include/fonts/press_start_2p_30.h` is generated
from this file for ASCII U+0020–U+007E only, which covers normal companion
message editing. Regenerate it with:

```sh
python3 firmware/tools/generate_press_start_font.py
```
