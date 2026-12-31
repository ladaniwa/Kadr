"""Check the approved privacy contract in the checkout or a newly built IPA."""
import plistlib
import sys
import zipfile
from pathlib import Path
from unittest import TestCase


class UniqueKeys(dict):
    def __setitem__(self, key, value):
        if key in self:
            raise ValueError(f"duplicate plist key: {key}")
        super().__setitem__(key, value)


def check(data):
    manifest = plistlib.loads(data, dict_type=UniqueKeys)
    expect = TestCase()
    expect.assertEqual(set(manifest), {
        "NSPrivacyTracking", "NSPrivacyTrackingDomains",
        "NSPrivacyCollectedDataTypes", "NSPrivacyAccessedAPITypes",
    })
    expect.assertIs(manifest["NSPrivacyTracking"], False)
    expect.assertEqual(manifest["NSPrivacyTrackingDomains"], [])
    expect.assertEqual(manifest["NSPrivacyCollectedDataTypes"], [])
    # KadrArchiveStore checks capacity before importing; KadrStore migrates
    # app-private legacy preferences. Neither operation needs broader reasons.
    entries = manifest["NSPrivacyAccessedAPITypes"]
    expect.assertIsInstance(entries, list)
    expect.assertCountEqual(entries, [
        {"NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategory" + category,
         "NSPrivacyAccessedAPITypeReasons": [reason]}
        for category, reason in [("DiskSpace", "E174.1"), ("UserDefaults", "CA92.1")]
    ])


if __name__ == "__main__":
    if len(sys.argv) == 1:
        check(Path("App/PrivacyInfo.xcprivacy").read_bytes())
    elif len(sys.argv) == 2:
        with zipfile.ZipFile(sys.argv[1]) as archive:
            check(archive.read("Payload/Kadr.app/PrivacyInfo.xcprivacy"))
    else:
        sys.exit("usage: python3 tests/privacy-manifest.py [candidate.ipa]")
    print("PASS privacy manifest: archive import and private preferences only")
