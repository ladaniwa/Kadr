# Kadr 2.8.6 verification

Build before running panel checks. Use the same checkout for the binary, packaged HTML and test scripts. Keep the public feed untouched.

## Local checks

- Run `node tests/player.js`, `node tests/shared.js`, `node tests/lens-appearance.js`, `node tests/metered-policy.js`, `node tests/continuity.js`, `node tests/intro.js`, `node tests/archive.js`, `node tests/lens.js` and `node tests/tracks.js`. Repeat the browser checks with `--webkit`. Browser screenshots show the settings panel only.
- With previous unsigned IPAs beside the candidate run `node tests/migration.js --available --require-27`, then repeat with `--webkit`. This gate requires the pinned 2.7.3 and unpublished 2.7.4 cross builds. Read the list of tested IPAs. The 2.0 build 2 case uses the original test state. This gate cannot test native storage or prove a complete historical chain.
- Run `python3 tests/verify-source.py`, `node tools/check-release.js Kadr-2.8-build6-unsigned.ipa` and `python3 tools/verify-source.py --candidate .build/offline-check.json --tag v2.8-build.6` with a fresh output filename. The generated record is for offline validation only. Cross and SDK outputs can have different hashes.

## Apple SDK

Run `sh build-mac.sh` then `sh tests/simulator.sh` and repeat the simulator script with each of `archive`, `lens` and `media`. The default run must pass invalid and oversized traffic, session seed and clear, cold playback and teardown, mirror recovery and byte preservation. Archive uses a disposable container, real files and defaults, injected backup bytes and simulated loss of access. Verify actual Keychain entitlements and locked-device behavior separately.

Lens checks denial during 2× and refuses boost if it observes waiting. The fixture does not force a stall. Media temporarily duplicates the selected AVFoundation option in memory and restores the registry before continuing. It cannot prove audible studio identity. Test the two-track control and a real multi-studio file by ear. Keep fragmented MP4 rejection.

## Device follow-up

Update in place with matching signing identities. Check empty, valid and damaged records, opt-in backup, lock/unlock, revoke retry, archive position, PiP and rotation. Pause a web video, press Home immediately, switch to LTE and return. Check consent expiry, source and episode changes, page reload and pause state. Test 1.25× → hold 2× → stall → offline → release → reconnect on the same item. Confirm no extra playback and no stuck boost.

Compare identical signed builds of each revision on the same phone under matched conditions. Use five cold launches per revision, then at least three alternating five-minute pairs per network profile. Record first frame and playing separately, unplanned waits, quality, buffer, traffic, CPU, memory and energy. Keep failed runs and report ranges with medians.
