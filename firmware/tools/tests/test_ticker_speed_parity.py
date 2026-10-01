import pathlib
import re
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[3]
FIRMWARE = ROOT / "firmware" / "src" / "board_runtime.cpp"
COMPANION = ROOT / "companion" / "src" / "device" / "config.ts"


class TickerSpeedParityTests(unittest.TestCase):
    def test_calibrated_mapping_is_mirrored(self):
        firmware = FIRMWARE.read_text()
        companion = COMPANION.read_text()
        self.assertRegex(firmware, r"kPhysicalSwipeMinPixelsPerSecond = 36")
        self.assertRegex(firmware, r"kPhysicalSwipeMidPixelsPerSecond = 198")
        self.assertRegex(firmware, r"kPhysicalSwipeMaxPixelsPerSecond = 360")
        self.assertRegex(companion, r"MIN_SWIPE_PIXELS_PER_SECOND = 36")
        self.assertRegex(companion, r"MAX_SWIPE_PIXELS_PER_SECOND = 360")

    def test_documented_settings_have_identical_integer_trajectory(self):
        # Firmware uses (+100) / 200 integer rounding; companion uses Math.round.
        for speed, expected in ((0, 36), (25, 77), (50, 117), (100, 198), (150, 279), (200, 360)):
            firmware_pixels_per_second = 36 + (324 * speed + 100) // 200
            companion_pixels_per_second = int(36 + 324 * speed / 200 + 0.5)
            self.assertEqual(expected, firmware_pixels_per_second)
            self.assertEqual(firmware_pixels_per_second, companion_pixels_per_second)

    def test_input_polling_has_a_five_millisecond_deadline(self):
        header = (ROOT / "firmware" / "include" / "hardware" / "board_runtime.h").read_text()
        firmware = FIRMWARE.read_text()
        self.assertRegex(header, r"kInputPollingIntervalMs = 5")
        self.assertIn("now - lastButtonPollAtMs_ < kInputPollingIntervalMs", firmware)
        self.assertIn("until(lastButtonPollAtMs_ + kInputPollingIntervalMs)", firmware)


if __name__ == "__main__":
    unittest.main()
