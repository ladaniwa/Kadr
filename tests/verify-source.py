"""Offline metadata regression cases. No IPA download or release needed."""
import copy
import hashlib
import io
import json
import plistlib
import runpy
import unittest
from contextlib import redirect_stdout
from pathlib import Path

verify = runpy.run_path("tools/verify-source.py")
feed = json.loads(Path("source.json").read_bytes())


class FeedTests(unittest.TestCase):
    def check(self, data):
        with redirect_stdout(io.StringIO()):
            verify["validate"](data, Path("."), "metadata")

    def test_numeric_order(self):
        data = copy.deepcopy(feed)
        app = data["apps"][0]
        first = app["versions"][0]
        app["versions"] = []
        for n in ("10", "9"):
            v = dict(first, version="2.6." + n, buildVersion=n)
            v["downloadURL"] = verify["identity"](v)[2]
            app["versions"].append(v)
        app.update({k: app["versions"][0][k] for k in ("version", "downloadURL")})
        self.check(data)
        for bad in (list(reversed(app["versions"])), [v, v]):
            app["versions"] = bad
            app.update({k: bad[0][k] for k in ("version", "downloadURL")})
            with self.assertRaises(ValueError):
                self.check(data)

    def test_candidate_identity_and_integrity(self):
        v = dict(version="2.8.6", buildVersion="6", size=3, sha256="0" * 64)
        key, name, url = verify["identity"](v)
        self.assertEqual(key, (2, 8, 6))
        self.assertEqual(name, "Kadr-2.8-build6-unsigned.ipa")
        self.assertTrue(url.endswith("/v2.8-build.6/" + name))
        for size, digest in [(3, "0" * 64), (4, hashlib.sha256(b"ipa").hexdigest())]:
            with self.assertRaisesRegex(ValueError, "IPA size/hash"):
                verify["archive"](b"ipa", {}, dict(v, size=size, sha256=digest))

    def test_ios_candidate_crosses_major_version(self):
        info = plistlib.loads(Path("App/Info.plist").read_bytes())
        v = dict(version=info["CFBundleShortVersionString"], buildVersion=info["CFBundleVersion"])
        key, name, url = verify["identity"](v)
        self.assertEqual(key, (3, 0, 8))
        self.assertEqual(name, "Kadr-3.0-build8-unsigned.ipa")
        self.assertTrue(url.endswith("/v3.0-build.8/" + name))
        self.assertGreater(key, (2, 9, 10))
        with self.assertRaises(ValueError):
            verify["identity"](dict(v, buildVersion="10"))

    def test_malformed(self):
        for field, value in (("version", "2.06.1"), ("buildVersion", "01"), ("buildVersion", 1),
                             ("date", "2026-02-31T00:00:00Z"), ("size", True), ("size", -1),
                             ("sha256", "g" * 64), ("downloadURL", "https://example.org/file")):
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                data = copy.deepcopy(feed)
                app = data["apps"][0]
                app["versions"][0][field] = value
                if field in app:
                    app[field] = value
                self.check(data)


if __name__ == "__main__":
    unittest.main()
