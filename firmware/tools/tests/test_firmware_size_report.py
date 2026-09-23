from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from firmware_size_report import application_partition_capacity, parse_size


class FirmwareSizeTests(unittest.TestCase):
    def test_size_formats(self):
        self.assertEqual(parse_size("0x10000"), 65536)
        self.assertEqual(parse_size("2M"), 2 * 1024 * 1024)

    def test_reads_single_app_partition(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "partitions.csv"
            path.write_text("# name,type,subtype,offset,size\napp0,app,ota_0,0x10000,0xF00000\n")
            self.assertEqual(application_partition_capacity(path), ("app0", 0xF00000))


if __name__ == "__main__":
    unittest.main()
