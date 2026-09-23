"""PlatformIO pre-build hook: keep bundled themes in sync with assets/gif."""
from pathlib import Path
import json
import subprocess
import sys

from firmware_size_report import build_report

Import("env")

project = Path(env.subst("$PROJECT_DIR"))
generator = project / "tools" / "generate_visual_themes.py"
result = subprocess.run([sys.executable, str(generator)], cwd=project.parent, check=False)
if result.returncode:
    raise RuntimeError("Visual theme generation failed; see the generator error above")


def report_firmware_size(target, source, env):
    binary = Path(str(target[0]))
    partitions = project / env.GetProjectOption("board_build.partitions")
    manifest = project.parent / "generated" / "visual-themes" / "visual-themes.json"
    config = json.loads((project / "tools" / "visual_theme_config.json").read_text())
    report = build_report(binary, partitions, manifest, int(config["partitionHeadroomWarningBytes"]))
    print(
        "Firmware partition: binary={binaryBytes:,} bytes, capacity={partitionBytes:,} bytes, "
        "remaining={remainingBytes:,} bytes, used={usedPercent:.2f}%, GIF payload={generatedGifBytes:,} bytes".format(**report)
    )
    if report["overflow"]:
        raise RuntimeError(
            f"Firmware exceeds application partition '{report['partition']}' by {-report['remainingBytes']:,} bytes"
        )
    if report["warning"]:
        print(
            f"WARNING: firmware application-partition headroom is below "
            f"{config['partitionHeadroomWarningBytes']:,} bytes"
        )


env.AddPostAction("$BUILD_DIR/${PROGNAME}.bin", report_firmware_size)
