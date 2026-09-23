from __future__ import annotations

import os
import shutil
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import generate_visual_themes as generator


def colored_frames(count: int) -> list[Image.Image]:
    return [Image.new("RGB", (320, 170), (index, index * 2, index * 3)) for index in range(count)]


class TimingTests(unittest.TestCase):
    def test_variable_delays_use_timeline_and_preserve_duration(self):
        frames, delays, indices = generator.select_timing_aware(colored_frames(5), [30, 60, 20, 100, 40])
        self.assertEqual(indices, [0, 2])
        self.assertEqual(delays, [90, 160])
        self.assertEqual(sum(delays), 250)
        self.assertEqual(len(frames), 2)

    def test_slow_animation_is_not_resampled(self):
        original = [120, 250, 90]
        _, delays, indices = generator.select_timing_aware(colored_frames(3), original)
        self.assertEqual(indices, [0, 1, 2])
        self.assertEqual(delays, original)

    def test_cumulative_delay_rounding_has_no_drift(self):
        rounded = generator.quantize_delays([85, 85, 85, 85])
        self.assertEqual(rounded, [90, 80, 90, 80])
        self.assertEqual(sum(rounded), 340)

    def test_consecutive_visual_states_are_collapsed(self):
        frames = colored_frames(2)
        collapsed, delays = generator.collapse_consecutive([frames[0], frames[0].copy(), frames[1]], [40, 50, 100])
        self.assertEqual(len(collapsed), 2)
        self.assertEqual(delays, [90, 100])


class GifTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("gifsicle"), "gifsicle is required")
    def test_loop_transparency_disposal_and_compositing_survive(self):
        with tempfile.TemporaryDirectory() as directory:
            directory = Path(directory)
            source = directory / "source.gif"
            optimized = directory / "optimized.gif"
            first = Image.new("RGBA", (320, 170), (0, 0, 0, 0))
            first.paste((255, 0, 0, 255), (0, 0, 80, 80))
            second = Image.new("RGBA", (320, 170), (0, 0, 0, 0))
            second.paste((0, 255, 0, 255), (80, 0, 160, 80))
            first.save(source, save_all=True, append_images=[second], duration=[120, 180], loop=3,
                       disposal=[2, 1], transparency=0)
            info = generator.read_gif(source)
            self.assertEqual(info.loop, 3)
            self.assertIn(2, info.disposals)
            self.assertTrue(info.transparency)
            fitted = [generator.fit_frame(frame) for frame in info.frames]
            raw = directory / "raw.gif"
            generator._encode_normalized(fitted, info.delays, info.loop, raw)
            generator.optimize_gif(shutil.which("gifsicle"), raw, optimized)
            result = generator.validate_candidate(optimized, fitted, info.delays, info.loop)
            self.assertEqual((result.width, result.height), (320, 170))
            self.assertEqual(sum(result.delays), 300)

    def test_fit_has_full_screen_canvas(self):
        result = generator.fit_frame(Image.new("RGB", (100, 100), "red"))
        self.assertEqual(result.size, (320, 170))
        self.assertEqual(result.getpixel((0, 0)), (0, 0, 0))
        self.assertEqual(result.getpixel((160, 85)), (255, 0, 0))


class ValidationTests(unittest.TestCase):
    @staticmethod
    def _theme(stable_id, candidates, source_frames=10):
        return {"id": stable_id, "sourceFrameCount": source_frames, "_candidates": candidates}

    @staticmethod
    def _candidate(size, frames, mode):
        return {"bytes": size, "frameCount": frames, "mode": mode}

    def test_budget_allocator_spends_on_best_motion_per_byte(self):
        themes = [
            self._theme("alpha", [self._candidate(100, 1, "base"), self._candidate(150, 2, "upgrade")]),
            self._theme("beta", [self._candidate(100, 1, "base"), self._candidate(150, 3, "upgrade")]),
        ]
        selected = generator.select_candidates_within_budget(themes, 250)
        self.assertEqual([candidate["frameCount"] for candidate in selected], [1, 3])

    def test_budget_allocator_uses_stable_id_as_tie_breaker(self):
        themes = [
            self._theme("alpha", [self._candidate(100, 1, "base"), self._candidate(150, 2, "upgrade")]),
            self._theme("beta", [self._candidate(100, 1, "base"), self._candidate(150, 2, "upgrade")]),
        ]
        selected = generator.select_candidates_within_budget(themes, 250)
        self.assertEqual([candidate["frameCount"] for candidate in selected], [2, 1])

    def test_budget_allocator_fails_when_minima_do_not_fit(self):
        themes = [self._theme("alpha", [self._candidate(101, 1, "base")])]
        with self.assertRaisesRegex(ValueError, "smallest valid candidate set"):
            generator.select_candidates_within_budget(themes, 100)

    def test_stable_ids_and_duplicate_rejection(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            first = root / "one" / "pink-heart.gif"
            second = root / "two" / "pink-heart.gif"
            first.parent.mkdir(); second.parent.mkdir()
            first.touch(); second.touch()
            with self.assertRaisesRegex(ValueError, "Duplicate visual theme ID"):
                generator.catalog_sources([first, second])
            self.assertEqual(generator.display_name("pink-heart"), "Pink Heart")

    def test_material_inflation_requires_reasoned_exception(self):
        with self.assertRaisesRegex(ValueError, "material inflation"):
            generator.validate_inflation("large", 100_000, 300_000, {})
        reason = generator.validate_inflation("large", 100_000, 300_000, {"large": "required fidelity"})
        self.assertEqual(reason, "required fidelity")

    def test_aggregate_baseline_threshold(self):
        generator.validate_aggregate(1_400, 1_000, 500)
        with self.assertRaisesRegex(ValueError, "aggregate growth"):
            generator.validate_aggregate(1_501, 1_000, 500)

    def test_unchanged_output_is_not_rewritten(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "artifact"
            path.write_bytes(b"same")
            before = path.stat().st_mtime_ns
            time.sleep(0.001)
            self.assertFalse(generator.replace_if_changed(path, b"same"))
            self.assertEqual(path.stat().st_mtime_ns, before)

    def test_failed_atomic_replace_preserves_old_file(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "artifact"
            path.write_bytes(b"old")
            with mock.patch.object(os, "replace", side_effect=OSError("injected failure")):
                with self.assertRaises(OSError):
                    generator.replace_if_changed(path, b"new")
            self.assertEqual(path.read_bytes(), b"old")


if __name__ == "__main__":
    unittest.main()
