# Kadr 2.9.4 verification

Build before running panel checks. Use the same checkout for the binary, packaged HTML and test scripts. Keep the public feed untouched.

## Local checks

- Run `node tests/player.js`, `node tests/shared.js`, `node tests/lens-appearance.js`, `node tests/metered-policy.js`, `node tests/continuity.js`, `node tests/intro.js`, `node tests/archive.js`, `node tests/lens.js` and `node tests/tracks.js`. Repeat the browser checks with `--webkit`. Browser screenshots show the settings panel only.
- With published 2.0 build 2 and 2.8.10 beside the SDK candidate run `node tests/migration.js --available --require-28` and repeat with `--webkit`. With additional internal fixtures run `node tests/migration.js --available --require-27`, then repeat with `--webkit`. This gate requires the pinned 2.7.3 and unpublished 2.7.4 cross builds. Read the list of tested IPAs. The 2.0 build 2 case uses the original test state. This gate cannot test native storage or prove a complete historical chain.
- Run `python3 tests/verify-source.py`, `node tools/check-release.js Kadr-2.9-build4-unsigned.ipa` and `python3 tools/verify-source.py --candidate .build/offline-check.json --tag v2.9-build.4` with a fresh output filename. The generated record is for offline validation only. Keep the SDK IPA, provenance.txt and SHA256SUMS.txt together. Require green metadata, Windows and macOS jobs for the same commit. Windows produces only diagnostic fixtures.

## Required B10, B1, B2 and B3 migrations

CI pins the published B10 IPA by SHA-256. Windows runs `node tests/migration.js --learning-only --require-28` in Edge and WebKit. After IPA verification, macOS runs `node tests/migration.js --from-28` in Chromium and repeats with `--webkit`. Set `KADR_B10` to the B10 IPA path or place it in the project root after building. This checks panel stores from both IPAs and a restart. Native container migration still requires an iPhone.

Run `node tests/migration.js --from-b1`, `node tests/migration.js --from-b2` and `node tests/migration.js --from-b3` with both engines against the SDK candidate. Set `KADR_B1` to the CI 38 IPA to verify its hash and read the original panel. Without it, CI rebuilds the B1 panel and requires the identical SHA-256 from CI 38. B2 and B3 use their original pinned Git trees and panel digests. All rebuilds require full Git history. Local `--staged` exercises resources only. Test clean installation and separate updates from B10, B1, B2 and B3 with the same signing identity on iPhone.

An upload alone is insufficient. Check that the same workflow run for the exact candidate SHA succeeded in metadata, Windows and macOS, and match the downloaded provenance and checksums before device testing.

## Apple SDK

The workflow runs `sh build-mac.sh`, native C checks and `sh tests/simulator.sh all` on macOS. It runs the same standard pair, Archive, Lens and Media sequentially under separate test bundle identifiers, removing each app after its checks. Boot progress stays in the log. A boot error or a ten-minute boot timeout fails the run and records device status. The 600 seconds apply only to boot. Fixture deadlines are unchanged. Every fixture and uninstall must exit successfully. Individual invocations still create fresh devices.

The default run must pass invalid and oversized traffic, session seed and clear, cold playback and teardown, mirror recovery and byte preservation. Archive uses a disposable container, real files and defaults, injected backup bytes and simulated loss of access. With a trailing comma or UTF-8 BOM in the primary, check exact bytes and retained defaults. With a missing primary, check distinct backup error messages and relaunch after unlocking. Verify actual Keychain entitlements and locked-device behavior separately.

Lens checks denial during 2× and refuses boost if it observes waiting. The fixture also simulates zero rate during an active boost by pausing the underlying player before denying access. It does not force a real network stall. Media temporarily duplicates the selected AVFoundation option in memory and restores the registry before continuing. It cannot prove audible studio identity. Test the two-track control and a real multi-studio file by ear. Keep fragmented MP4 rejection.

## Device follow-up

Check `shasum -a 256 -c SHA256SUMS.txt` and match provenance to the approved commit and run before signing. Use Feather on the verified SDK IPA. First update 2.8.10 in place with the same signing identity, provisioning access and effective bundle ID. Verify existing settings, library, playback positions and protected storage after restart. Use a separate test installation or preserve data before a clean install. Verify cold start, foreground return, a real Lens tap and relaunch on iPhone. Record device, iOS, unsigned hash and results separately for both paths. Check empty, valid and damaged records, opt-in backup, lock/unlock, revoke retry, archive position, PiP and rotation. Pause a web video, press Home immediately, switch to LTE and return. After a permitted reload, verify a paused seek even if the last sample said playing and over ten seconds have passed since return. Require a manual Play. Check consent expiry, source and episode changes, page reload and pause state. Test 1.25× → hold 2× → stall → offline → release → reconnect on the same item. Confirm no extra playback and no stuck boost.

Compare identical signed builds of each revision on the same phone under matched conditions. Use five cold launches per revision, then at least three alternating five-minute pairs per network profile. Record first frame and playing separately, unplanned waits, quality, buffer, traffic, CPU, memory and energy. Keep failed runs and report ranges with medians.
