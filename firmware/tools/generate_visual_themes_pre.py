"""PlatformIO pre-build hook: keep bundled themes in sync with assets/gif."""
from pathlib import Path
import subprocess
import sys

Import("env")

project = Path(env.subst("$PROJECT_DIR"))
generator = project / "tools" / "generate_visual_themes.py"
result = subprocess.run([sys.executable, str(generator)], cwd=project.parent, check=False)
if result.returncode:
    raise RuntimeError("Visual theme generation failed; see the generator error above")
