"""Run from repo root. Default validates all local IPAs. --metadata checks
only the feed and preview files. --live also compares the published feed
and verifies its remote assets. --candidate writes a separate one-build feed.
"""
import argparse
import hashlib
import io
import json
import plistlib
import re
import struct
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen

RAW = "https://raw.githubusercontent.com/ladaniwa/Kadr/main/"
RELEASE = "https://github.com/ladaniwa/Kadr/releases/download/"
BUNDLE = "app.ladaniwa.kadr"
LIMIT = 64 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "duplicate JSON key")
    return obj


def fetch(url, limit):
    with urlopen(url, timeout=30) as response:
        require(response.geturl().startswith("https://"), "insecure redirect")
        data = response.read(limit + 1)
    require(len(data) <= limit, "oversized response")
    return data


def identity(v):
    match = re.fullmatch(r"([1-9][0-9]*)\.(0|[1-9][0-9]*)\.([1-9][0-9]*)", v["version"])
    require(match and match[3] == v["buildVersion"], "invalid version/build")
    series = f"{match[1]}.{match[2]}"
    name = f"Kadr-{series}-build{match[3]}-unsigned.ipa"
    url = f"{RELEASE}v{series}-build.{match[3]}/{name}"
    return tuple(map(int, match.groups())), name, url


def archive(data, app, v):
    require(len(data) == v["size"] and hashlib.sha256(data).hexdigest() == v["sha256"], "IPA size/hash")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        root = "Payload/Kadr.app/"
        names = z.namelist()
        require(len(names) == len(set(names)) and sum(f.file_size for f in z.infolist()) <= LIMIT,
                "duplicate or oversized archive")
        require(all(n.startswith(root) and ".." not in n and "\\" not in n and
                    not n.endswith(".mobileprovision") and "_CodeSignature/" not in n for n in names),
                "unexpected or signed archive")
        info = plistlib.loads(z.read(root + "Info.plist"))
        expected = dict(CFBundleIdentifier=BUNDLE, CFBundleExecutable="Kadr",
                        MinimumOSVersion=v["minOSVersion"], CFBundleVersion=v["buildVersion"],
                        CFBundleShortVersionString=v["version"])
        require(all(info[k] == value for k, value in expected.items()), "IPA plist mismatch")
        privacy = {k: s for k, s in info.items() if "UsageDescription" in k}
        require(app["appPermissions"] == {"entitlements": [], "privacy": privacy}, "permissions")
        binary = z.read(root + "Kadr")
        magic, cpu, _, kind, count, size = struct.unpack_from("<6I", binary)
        require((magic, cpu, kind) == (0xfeedfacf, 0x100000c, 2) and count and
                count * 8 <= size <= len(binary) - 32, "ARM64 Mach-O")
        pos = 32
        for _ in range(count):
            cmd, length = struct.unpack_from("<II", binary, pos)
            require(cmd != 0x1d and length >= 8 and length % 8 == 0 and pos + length <= 32 + size,
                    "signature or invalid load command")
            pos += length
        require(pos == 32 + size, "load command size")


def validate(data, directory, mode):
    require(data["name"] == "Kadr" and data["identifier"] == BUNDLE + ".source"
            and data["sourceURL"] == RAW + "source.json" and len(data["apps"]) == 1, "source")
    app = data["apps"][0]
    require(app["bundleIdentifier"] == BUNDLE and app["name"] == "Kadr" and
            app["developerName"] and app["localizedDescription"] and app["screenshotURLs"], "app")
    for image in [data["iconURL"], app["iconURL"], *app["screenshotURLs"]]:
        require(image.startswith(RAW) and re.fullmatch(r"preview/(?:[\w-]+/)*[\w-]+\.png", image[len(RAW):]), "image URL")
        local = Path(image[len(RAW):]).read_bytes()
        require(local.startswith(b"\x89PNG\r\n\x1a\n"), "preview PNG")
        if mode == "live":
            require(fetch(image, len(local)) == local, "live preview")
    versions = app["versions"]
    require(isinstance(versions, list) and versions, "versions")
    previous = None
    for v in versions:
        key, name, url = identity(v)
        require(previous is None or key < previous, "versions must be unique and newest first")
        previous = key
        require(v["downloadURL"] == url, "noncanonical release URL")
        require(type(v["size"]) is int and 0 < v["size"] <= LIMIT and
                re.fullmatch("[0-9a-f]{64}", v["sha256"]), "size/SHA256")
        require(re.fullmatch(r"[0-9]+\.[0-9]+(?:\.[0-9]+)?", v["minOSVersion"]), "minimum OS")
        require(re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z", v["date"]), "UTC date")
        datetime.strptime(v["date"], "%Y-%m-%dT%H:%M:%SZ")
        if mode != "metadata":
            raw = fetch(url, v["size"]) if mode == "live" else (directory / name).read_bytes()
            archive(raw, app, v)
        print(mode, name, v["sha256"])
    for k in ("version", "size", "downloadURL", "sha256", "versionDate"):
        ref = versions[0]["date" if k == "versionDate" else k]
        require(type(app[k]) is type(ref) and app[k] == ref, "latest field " + k)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("source.json"))
    parser.add_argument("--assets", type=Path, default=Path("."))
    parser.add_argument("--tag", help="require this exact Git tag for the newest build")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--metadata", action="store_true")
    modes.add_argument("--live", action="store_true")
    modes.add_argument("--candidate", type=Path, metavar="NEW_JSON")
    args = parser.parse_args()
    data = json.loads(args.source.read_bytes(), object_pairs_hook=unique)
    if args.live:
        require(json.loads(fetch(RAW + "source.json", 1024 * 1024), object_pairs_hook=unique) == data, "live feed drift")
    if args.candidate:
        validate(data, args.assets, "metadata")
        app = data["apps"][0]
        info = plistlib.loads(Path("App/Info.plist").read_bytes())
        v = dict(version=info["CFBundleShortVersionString"], buildVersion=info["CFBundleVersion"],
                 minOSVersion=info["MinimumOSVersion"], date=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
        _, name, v["downloadURL"] = identity(v)
        raw = (args.assets / name).read_bytes()
        with zipfile.ZipFile(io.BytesIO(raw)) as package:
            actual = plistlib.loads(package.read("Payload/Kadr.app/Info.plist"))
        require(actual.get("CFBundleSupportedPlatforms") == ["iPhoneOS"] and
                actual.get("UIDeviceFamily") == [1] and
                "NSAllowsLocalNetworking" not in actual.get("NSAppTransportSecurity", {}),
                "candidate platform or simulator networking")
        expected = {k: value for k, value in actual.items() if k not in ("KadrCoreDigest", "KadrHostsDigest")}
        require(expected == info, "candidate diverges from App/Info.plist")
        v.update(size=len(raw), sha256=hashlib.sha256(raw).hexdigest())
        app.update(versions=[v], versionDate=v["date"], **{k: v[k] for k in ("version", "size", "downloadURL", "sha256")})
    validate(data, args.assets, "live" if args.live else "metadata" if args.metadata else "offline")
    if args.tag is not None:
        url = data["apps"][0]["versions"][0]["downloadURL"]
        require(args.tag == url.split("/")[-2], "Git tag does not match IPA")
    if args.candidate:
        with args.candidate.open("x", encoding="utf8") as out:
            json.dump(data, out, indent=2, ensure_ascii=False)
            out.write("\n")
    print("PASS")


if __name__ == "__main__":
    main()
