#!/usr/bin/env python3
"""Report firmware binary usage against the configured ESP32 app partition."""
from __future__ import annotations

import csv
import json
from pathlib import Path


def parse_size(value: str) -> int:
    value = value.strip()
    suffix = value[-1:].upper()
    multiplier = 1
    if suffix == "K":
        multiplier, value = 1024, value[:-1]
    elif suffix == "M":
        multiplier, value = 1024 * 1024, value[:-1]
    return int(value, 0) * multiplier


def application_partition_capacity(partitions: Path) -> tuple[str, int]:
    with partitions.open(newline="") as stream:
        rows = csv.reader(line for line in stream if line.strip() and not line.lstrip().startswith("#"))
        apps = []
        for row in rows:
            if len(row) >= 5 and row[1].strip() == "app":
                apps.append((row[0].strip(), parse_size(row[4])))
    if len(apps) != 1:
        raise ValueError(f"expected exactly one application partition in {partitions}, found {len(apps)}")
    return apps[0]


def build_report(binary: Path, partitions: Path, manifest: Path, warning_bytes: int) -> dict:
    name, capacity = application_partition_capacity(partitions)
    binary_bytes = binary.stat().st_size
    gif_bytes = int(json.loads(manifest.read_text())["aggregate"]["generatedBytes"])
    remaining = capacity - binary_bytes
    return {
        "partition": name,
        "binaryBytes": binary_bytes,
        "partitionBytes": capacity,
        "remainingBytes": remaining,
        "usedPercent": binary_bytes * 100 / capacity,
        "generatedGifBytes": gif_bytes,
        "warning": remaining >= 0 and remaining < warning_bytes,
        "overflow": remaining < 0,
    }
