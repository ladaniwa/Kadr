"""Offline metadata regression cases. No IPA download or release needed."""
import copy
import io
import json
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
