"""Exercise the private source package check on tracked files only."""
from pathlib import Path
import subprocess
import tempfile
import zipfile

names = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")[:-1]
with tempfile.TemporaryDirectory() as directory:
    archive = Path(directory) / "source.zip"
    for include in (True, False):
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as source:
            for name in names:
                if include or not name.startswith("android/"):
                    source.write(name)
        result = subprocess.run(["node", "tools/check-release.js", str(archive)], capture_output=True)
        if include:
            if result.returncode:
                raise RuntimeError(result.stderr.decode())
        elif not result.returncode or b"missing Android source" not in result.stderr:
            raise RuntimeError("missing Android tree was not specifically rejected")
print("PASS complete tracked source ZIP and missing Android tree rejection")
