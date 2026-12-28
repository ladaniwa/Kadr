# Building and testing Kadr

[Back to README](../README.md) · [Русский](BUILD.ru.md)

The output is `Kadr-2.5-build7-unsigned.ipa`. Sign it with your own certificate and a provisioning profile for your device. A different bundle identifier creates a separate installation. History and website sessions from 1.0 with the old identifier do not migrate automatically.

The [GitHub Actions workflow](../.github/workflows/build.yml) runs manually. It produces separate Windows and macOS builds with SHA-256 checksums and leaves releases unpublished.

### Windows x64

Use Node.js 22.15 or newer, PowerShell, curl and bsdtar. From the project root, run

```powershell
.\build.ps1 -Test
```

The script downloads Zig 0.13.0 and rust-lld from Rust 1.83.0, verifies the archive hashes and extracts the tools under `.build`. The cross-build uses declarations in `tools/Bindings.h` and links against iOS system libraries. The `-Test` switch checks the library, traffic, playback, update handling, sensor replies and ad filtering, then runs both UI languages in Edge through Playwright. Set the EDGE environment variable to select a different executable.

On GitHub Actions, WebKit checks for input handling, persistence, the library and navigation follow the Edge tests. To run WebKit locally after the test build, use

```powershell
node .build/node_modules/playwright-core/cli.js install webkit
node tests/inputs.js --webkit
node tests/navigation.js --shots
node tests/recovery.js
node tests/intro.js --webkit
node tests/player.js
node tests/usage.js
node tests/updates.js --webkit
node tests/library.js --webkit
node tests/collections.js --webkit
node tests/shared.js --webkit
node tests/insights.js --webkit
node tests/cinema.js --webkit
node tests/traffic-dates.js --webkit
node tests/ads.js --webkit
node tests/ui.js --webkit
node tests/ui.js --webkit --en
```

To compare builds, run `node tests/panel-benchmark.js` after each build on the same machine and WebKit version. It loads 280 records and measures panel initialization, tab changes and searches in each collection. After three warm-ups it reports 15 samples and medians in milliseconds. Measurements cover JavaScript and layout, excluding iOS startup and painting.

### macOS

After building, run `sh tests/simulator.sh` to check panel startup, offline video playback and player dismissal. This requires an iPhone 16 simulator runtime. The test creates and deletes its own virtual device.

With Xcode, the iPhoneOS SDK and Node.js 22.15+, run `sh build-mac.sh`.

### Data migration

Place the earlier and current unsigned IPAs in the project root. For available builds from 2.0 through 2.5 run `node tests/migration.js --available` and `node tests/migration.js --available --webkit`. These tests use sample records and packaged panels. The full historical chain also requires Build 1 of 2.1 and 2.2.
