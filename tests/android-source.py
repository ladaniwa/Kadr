"""Exercise the private source package check on tracked files only."""
from pathlib import Path
import subprocess
import tempfile
import zipfile

names = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")[:-1]
with tempfile.TemporaryDirectory() as directory:
    archive = Path(directory) / "source.zip"
    # Exercise the real scanner with the hosted Linux account, even on a local
    # developer machine. Keep production identifier and path checks unchanged.
    hosted_name = "run" + "ner"
    preload = Path(directory) / "hosted-account.cjs"
    preload.write_text(
        "const os=require('node:os');"
        "const actual=os.userInfo.bind(os);"
        "const user='run'+'ner';"
        "os.userInfo=(...args)=>({...actual(...args),username:user});"
        "os.homedir=()=>['','home',user].join('/');",
        encoding="utf-8",
    )
    cases = ("tracked", "headroom", "incomplete", "missing", "oversize",
             "hosted-account", "hosted-name", "hosted-payload")
    for case in cases:
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as source:
            for name in names:
                if case=="incomplete" and name=="App/sensor.js":
                    continue
                if case!="missing" or not name.startswith("android/"):
                    source.write(name)
            extra = {"headroom": 8, "oversize": 513-len(names)}.get(case, 0)
            for index in range(extra):
                source.writestr(f"tests/extra-{index}.js", "")
            if case=="hosted-name":
                source.writestr(f"tests/private-{hosted_name}.js", "")
            elif case=="hosted-payload":
                source.writestr("tests/private-identifier.js", hosted_name)
        if case in ("tracked", "hosted-account"):
            with zipfile.ZipFile(archive) as source:
                if source.namelist()!=names or any(source.read(n)!=Path(n).read_bytes() for n in names):
                    raise RuntimeError("tracked source manifest mismatch")
        command = ["node"]
        if case.startswith("hosted-"):
            command += ["--require", str(preload)]
        command += ["tools/check-release.js",
                    *(["--tracked"] if case not in ("headroom", "hosted-name", "hosted-payload") else []),
                    str(archive)]
        result = subprocess.run(command, capture_output=True)
        if case in ("tracked","headroom","hosted-account"):
            if result.returncode:
                raise RuntimeError(result.stderr.decode())
        elif case in ("hosted-name","hosted-payload"):
            if not result.returncode or b"local identifier" not in result.stderr:
                raise RuntimeError(f"{case}: local identifier was not specifically rejected")
        elif case=="incomplete":
            if not result.returncode or b"missing tracked source" not in result.stderr:
                raise RuntimeError("missing sensor accepted")
        elif case=="oversize":
            if not result.returncode or b"archive entry limit" not in result.stderr:
                raise RuntimeError("excess source entries accepted")
        elif not result.returncode or b"missing Android source" not in result.stderr:
            raise RuntimeError("missing Android tree was not specifically rejected")
print("PASS tracked manifest, bounded growth, missing Android, excess entries, hosted account and identifier rejection")
