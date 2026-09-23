from __future__ import annotations

import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import generate_press_start_font as generator


class PressStartFontTests(unittest.TestCase):
    def test_ascii_straight_apostrophe_has_bitmap_and_metrics(self):
        for size in generator.SIZES:
            header, bitmap, glyphs = generator.render(size)
            index = 0x27 - generator.FIRST
            offset, width, height, advance, x_offset, y_offset = glyphs[index]
            next_offset = glyphs[index + 1][0]

            checked_in = generator.ROOT / f"firmware/include/fonts/press_start_2p_{size}.h"
            self.assertEqual(checked_in.read_text(encoding="utf-8"), header)
            self.assertTrue(any(bitmap[offset:next_offset]), f"empty apostrophe at {size}px")
            self.assertGreater(width, 0)
            self.assertGreater(height, 0)
            self.assertGreater(advance, 0)
            self.assertGreaterEqual(x_offset, 0)
            self.assertLessEqual(x_offset + width, advance)
            self.assertLess(y_offset, 0)

    def test_required_apostrophe_cannot_fall_outside_generated_range(self):
        original_first = generator.FIRST
        try:
            generator.FIRST = 0x28
            with self.assertRaisesRegex(ValueError, "U\\+0027"):
                generator.render(20)
        finally:
            generator.FIRST = original_first

    def test_lookup_order_and_neighboring_ascii_mappings(self):
        _, _, glyphs = generator.render(20)
        self.assertEqual(len(glyphs), generator.LAST - generator.FIRST + 1)
        self.assertEqual(ord("&") - generator.FIRST, 6)
        self.assertEqual(ord("'") - generator.FIRST, 7)
        self.assertEqual(ord("(") - generator.FIRST, 8)

    def test_representative_text_measurement_uses_apostrophe_advance(self):
        _, _, glyphs = generator.render(20)
        apostrophe_advance = glyphs[ord("'") - generator.FIRST][3]
        self.assertGreater(apostrophe_advance, 0)
        for text in ("DON'T", "I'M", "HAIRCLIP'S", "'HELLO'", "CAN'T STOP"):
            measured = sum(glyphs[ord(character) - generator.FIRST][3] for character in text)
            without_apostrophes = sum(
                glyphs[ord(character) - generator.FIRST][3]
                for character in text if character != "'"
            )
            self.assertEqual(measured - without_apostrophes, text.count("'") * apostrophe_advance)

    def test_generation_is_deterministic_and_does_not_rewrite(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "font.h"
            self.assertTrue(generator.generate(20, output))
            first = output.read_bytes()
            first_mtime = output.stat().st_mtime_ns
            time.sleep(0.01)
            self.assertFalse(generator.generate(20, output))
            self.assertEqual(output.read_bytes(), first)
            self.assertEqual(output.stat().st_mtime_ns, first_mtime)


if __name__ == "__main__":
    unittest.main()
