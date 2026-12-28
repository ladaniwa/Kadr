"""Offline Classic source validation against both release archives. Run from repo root."""
from pathlib import Path
import hashlib, json, plistlib, struct, zipfile
from datetime import datetime

data = json.loads(Path("source.json").read_text())
assert data["name"] and data["identifier"] and len(data["apps"]) == 1
app = data["apps"][0]
assert all(app[k] for k in ("name", "developerName", "localizedDescription", "iconURL", "screenshotURLs"))
assert app["bundleIdentifier"] == "app.ladaniwa.kadr"
raw = "https://raw.githubusercontent.com/ladaniwa/Kadr/main/"
assert data["sourceURL"] == raw + "source.json"
for image in [data["iconURL"], app["iconURL"], *app["screenshotURLs"]]:
    assert image.startswith(raw + "preview/") and ".." not in image
    assert Path(image[len(raw):]).read_bytes()[:8] == bytes.fromhex("89504e470d0a1a0a")
assert [v["version"] for v in app["versions"]] == ["2.5.7", "2.5.6"]
for v in app["versions"]:
    datetime.fromisoformat(v["date"].replace("Z", "+00:00"))
    build = v["buildVersion"]
    file = Path(f"Kadr-2.5-build{build}-unsigned.ipa")
    assert v["downloadURL"] == f"https://github.com/ladaniwa/Kadr/releases/download/v2.5-build.{build}/{file}"
    assert file.stat().st_size == v["size"]
    assert hashlib.sha256(file.read_bytes()).hexdigest() == v["sha256"]
    with zipfile.ZipFile(file) as z:
        root = "Payload/Kadr.app/"
        info = plistlib.loads(z.read(root + "Info.plist"))
        binary = z.read(root + info["CFBundleExecutable"])
        assert binary[:4] == bytes.fromhex("cffaedfe")
        pos = 32
        for _ in range(struct.unpack_from("<I", binary, 16)[0]):
            kind, length = struct.unpack_from("<II", binary, pos)
            assert kind != 0x1d and length >= 8, "Review signed entitlements before publishing"
            pos += length
        assert not any(x.endswith(".mobileprovision") or "_CodeSignature/" in x for x in z.namelist())
        assert app["appPermissions"] == {"entitlements": [], "privacy": {k:s for k,s in info.items() if "UsageDescription" in k}}
        assert info["CFBundleIdentifier"] == app["bundleIdentifier"]
        assert info["MinimumOSVersion"] == v["minOSVersion"]
        assert (info["CFBundleShortVersionString"], info["CFBundleVersion"]) == (v["version"], build)
    print("PASS", file, v["size"], v["sha256"])
for k in ("version","size","downloadURL","sha256"):
    assert app[k] == app["versions"][0][k]
assert app["versionDate"] == app["versions"][0]["date"]
