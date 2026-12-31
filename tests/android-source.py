"""Exercise the private source package check on tracked files only."""
from pathlib import Path
import subprocess
import tempfile
import zipfile

names = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")[:-1]
with tempfile.TemporaryDirectory() as directory:
    archive = Path(directory) / "source.zip"
    for case in ("tracked", "headroom", "incomplete", "missing", "oversize"):
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as source:
            for name in names:
                if case=="incomplete" and name=="App/sensor.js":
                    continue
                if case!="missing" or not name.startswith("android/"):
                    source.write(name)
            extra = {"headroom": 8, "oversize": 513-len(names)}.get(case, 0)
            for index in range(extra):
                source.writestr(f"tests/extra-{index}.js", "")
        if case=="tracked":
            with zipfile.ZipFile(archive) as source:
                if source.namelist()!=names or any(source.read(n)!=Path(n).read_bytes() for n in names):
                    raise RuntimeError("tracked source manifest mismatch")
        result = subprocess.run(["node", "tools/check-release.js", *(["--tracked"] if case!="headroom" else []), str(archive)], capture_output=True)
        if case in ("tracked","headroom"):
            if result.returncode:
                raise RuntimeError(result.stderr.decode())
        elif case=="incomplete":
            if not result.returncode or b"missing tracked source" not in result.stderr:
                raise RuntimeError("missing sensor accepted")
        elif case=="oversize":
            if not result.returncode or b"archive entry limit" not in result.stderr:
                raise RuntimeError("excess source entries accepted")
        elif not result.returncode or b"missing Android source" not in result.stderr:
            raise RuntimeError("missing Android tree was not specifically rejected")
print("PASS tracked manifest, bounded growth, missing Android and excess entry rejection")
