<img src="preview/logo.svg" width="72" alt="" />

# Kadr

**A video player for imperfect connections**

**Kadr 2.9.10** · iPhone with iOS 16 or newer. [Published builds](https://github.com/ladaniwa/Kadr/releases) · [What changed](docs/CHANGELOG.md) · [Install and update](docs/INSTALLATION.md)

![Kadr demonstration on iPhone](preview/iphone-demo.webp)

*iPhone demo · version 2.6.7*

*Video excerpt: Big Buck Bunny © 2008 Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), edited.*

Kadr 2.6.7 control panel screenshots with sample data.

[![Download IPA](https://img.shields.io/badge/Download%20IPA-58c4ed?style=for-the-badge)](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.9)

On the release page, open **Assets** and download the file ending in **`-unsigned.ipa`**. Sign it with your own certificate before installing.

[![Release](https://img.shields.io/github/v/release/ladaniwa/Kadr)](https://github.com/ladaniwa/Kadr/releases) ![iOS 16+](https://img.shields.io/badge/iOS-16%2B-333333) [![MIT](https://img.shields.io/badge/license-MIT-333333)](LICENSE)

[Русский](README.ru.md) · [Installation](docs/INSTALLATION.md) · [FAQ](docs/FAQ.md) · [Contributing](CONTRIBUTING.md) · [Roadmap](ROADMAP.md)

## On a slow connection

The ADSL profile targets a larger buffer. Preloading helps absorb short drops in throughput, and a quality limit helps manage mobile data.

[Network and playback](docs/NETWORK.md) · [Privacy](docs/PRIVACY.md) · [Report a security issue](SECURITY.md)

<p>
  <img src="preview/en/traffic.png" width="29%" alt="Data usage">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/profiles.png" width="29%" alt="Wi-Fi profile selection">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/native.png" width="29%" alt="Native buffer diagnostics">
</p>

On first launch, choose your language, Wi-Fi profile and source. Try ADSL for an unstable connection. Skip the guide or reopen it at the bottom of Settings.

## Credits

Created by [@ladaniwa](https://github.com/ladaniwa). Co-developed with **OpenAI Codex**.

## What’s new in 2.9.10

- Final 2.x stabilization: native iOS builds now use only the official Apple SDK; Windows retains web and portable tests.
- One catalogue for built-in sources and route-aware interface counters that distinguish missing measurements from zero.
- Android instrumentation on API 35 passed all six cases, and HLS fixtures were decoded. Android remains source-only.
- [CI #65](https://github.com/ladaniwa/Kadr/actions/runs/53131994304) passed Windows, Android, metadata, Apple SDK, native simulator and migration tests. Tested on iPhone 14 Pro. Detailed local audio track titles and website sign-in after a cold launch remain open.

[Release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.10)

## What’s new in 2.9.9

- Suspends redundant idle and hidden panel timers; refines PiP restoration and the preferences import preview.
- Android pauses on transient audio focus loss; no public APK.
- Official Apple SDK, Windows, Android, metadata and native simulator checks passed in private CI, including a separate rerun with a corrected test. Tested on iPhone 14 Pro; website sign-in may still be lost after force-closing. General speed and battery improvements have not been established.

[Release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.9)

## What’s new in 2.9.8

- Lens resolution limits when multiple variants are available, and explicit file source switching with position recovery when seeking is supported.
- Full-frame rotation, opaque expanded settings backdrop, dedicated settings transfer and refined mobile-data permissions.
- Apple SDK/macOS, Android, metadata and a separate Windows CI rerun passed.

[Release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.8)

## What’s new in 2.9.7

- Sanitized diagnostic report export as JSON.
- Settings import/export with preview and confirmation, excluding history, sign-in data and network consent.
- Bilingual project credits.
- Fixed page reload during system autofill on ordinary Wi-Fi, verified on a physical iPhone 14 Pro. Website sign-in persistence after force-closing remains unresolved.
- Android: native document selection and Media3 local video playback; APK remains private for testing.
- [CI #57](https://github.com/ladaniwa/Kadr/actions/runs/52968168170): Windows, Apple SDK/macOS, four native simulator suites, Android and metadata passed. Physical Android checks remain open.

[Release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.7)

## What’s new in 2.9.6

- Refined network recovery and saved mobile consent, including homepages with paths.
- Avoided redundant diagnostic updates while hidden and unchanged chart formatting.
- Android foundation: renderer recovery, navigation checks and 3/3 native instrumentation tests on the official emulator; no public APK.
- [CI #53](https://github.com/ladaniwa/Kadr/actions/runs/52935716607) passed Windows, Apple SDK/macOS, Android and metadata. Paired five-minute iPhone 14 Pro playback checks did not establish a general startup or battery improvement; full physical LTE and Android coverage and persistent website sign-in remain open.

[Release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.6)

## What’s new in 2.9.5 (Android, source only)

- First native Android host with Kotlin, Media3, a local panel and secured bridge.
- Offline prototype with a bundled test clip; launch and playback verified, full Android device validation remains pending.
- [2.9.5 source](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.5) is published without APK or IPA. At the time of this release, the current iOS build was 2.9.4. [Android build guide](android/README.md).

## What’s new in 2.9.4

- Shared platform-neutral logic for addresses, preferences, library, traffic, updates and adaptive playback.
- Refined bridge capabilities, viewing ownership, stale-command rejection, cancellation, retries and network recovery. Existing iOS presentation and storage formats are retained.
- [CI #48](https://github.com/ladaniwa/Kadr/actions/runs/52821957835) passed Windows Edge/WebKit, official Apple SDK, four native simulator suites, 843 contract vectors and panel migrations from 2.8.10/2.9.1–2.9.3. Operation verified on a physical iPhone 14 Pro.
- At the time of 2.9.4, the native Android host was the next step. Website sign-in persistence, recurrent LTE prompts and comparable physical measurements remain open. [Release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.4) · [Bridge contract](docs/BRIDGE.md).

## What’s new in 2.9.3

- A versioned, shared JSON bridge validates 50 commands and 40 events, negotiates host capabilities and rejects malformed or outdated messages. Data formats and familiar playback interfaces are retained.
- Signed media URLs no longer invalidate safe measurements; sensitive document identities are not resumable or saved. Manual playback and diagnostics continue where supported.
- [CI #44](https://github.com/ladaniwa/Kadr/actions/runs/52761671257) passed Windows Edge/WebKit, Apple SDK, four native simulator suites, 777 contract vectors and panel migration from 2.8.10/2.9.1/2.9.2. No issues were observed during testing on a physical iPhone 14 Pro.
- At the time of 2.9.3, shared logic and the native Android host were planned. [Bridge contract](docs/BRIDGE.md) · [Release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.3).

## What’s new in 2.9.2

- Starting in 2.9.2, production IPAs used the official Apple SDK. The Windows job at that time ran ABI diagnostics and web tests.
- Dedicated modules own storage write queues, network monitoring and HTTP requests, website sessions, the archive and Lens/AVKit surface lifecycle. Both native surfaces share one AVPlayer; retired controls detach on teardown.
- Existing interface and data formats are unchanged. [CI #38](https://github.com/ladaniwa/Kadr/actions/runs/52725939664) and [CI #39](https://github.com/ladaniwa/Kadr/actions/runs/52741388928) passed, including iOS Simulator. No issues were observed during testing on a physical iPhone 14 Pro.
- At the time of 2.9.2, a versioned bridge protocol, shared core and Android host were still planned. Website sign-in, some network transitions and comparable physical performance measurements remain open. [Release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.2) · [Changelog](docs/CHANGELOG.md).

## What’s new in 2.8.10

- Three independent modules now manage local storage, mobile network permission and the playback session. The cross-built IPA startup crash was fixed in 2.8.9; launch was confirmed on an iPhone 14 Pro.
- Lens has a compact dark audio/subtitle menu with a white checkmark. It uses verified track metadata, with language/number fallback. Appearance includes seasonal theme previews and black OLED, graphite or theme-colored video margins.
- Statistics update in place. Storage safeguards and paused playback recovery were improved. A repeat LTE prompt and website reload after returning to the app may still occur. Some websites may require sign-in again.
- Historical builds 2.8.1–2.8.8 are preserved for reference, not recommended for installation. The update feed stayed on 2.8.10 during development; 2.9.10 is now available. Physical battery, startup and buffering comparisons remain open. [Release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.8-build.10) · [Changelog](docs/CHANGELOG.md).

## What’s new in 2.7.3

- **On Device:** import an MP4 or MOV from Files. A private copy is kept for offline playback, with saved position, title and thumbnail. Deleting the copy does not delete the original.
- The experimental native Lens player adds a floating audio/subtitle menu and local track diagnostics. Labels depend on available metadata and verified AVFoundation association; language/number fallback remains. The system iOS player is still available.
- Mobile playback permission can be requested each time or granted for one hour, 24 hours, or until revoked. Local offline video does not need this permission; it does not authorize auxiliary network requests.
- Spring, Summer, Autumn, Halloween and Retro Cinema have revised offline illustrations across the four main tabs. See the [release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.7-build.3) for physical tests and known limits.

![Standard, winter and festive themes](https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/demo.webp)

*Standard, winter and festive themes in the 2.6.7 panel. Additional seasonal themes are shown below.*

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/themes.png" width="29%" alt="Theme selection">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/holiday-settings.png" width="29%" alt="Festive settings">
</p>

For earlier versions, see the [changelog](docs/CHANGELOG.md).

## Navigation

- Switch between Library, Sources, Traffic and Settings using the bottom bar. Swipe across an empty area or tap a tab again to scroll to the top. Use the playback button to return to an open video.
- The control panel keeps its full viewport while the 56-point playback toolbar is active. Page zoom and Reset page zoom apply to the website only. Transitions respect Reduce Motion.
- Choosing a source opens its home page. Resume retains the selected episode and position while waiting for Wi-Fi or permission to use a metered connection. Websites decide when sign-in is required.

<p align="center">
  <img src="preview/en/settings.png" width="29%" alt="Settings overview">
</p>

### Updates

Open **Settings → Kadr updates** to check manually or change automatic checks. By default, Kadr requests [the latest public release](https://github.com/ladaniwa/Kadr/releases/latest) on launch when unmetered Wi-Fi is available, at most once per 24 hours. Wi-Fi only also applies to manual checks. An in-app notice offers release details, a 24-hour reminder or skipping that specific build. It does not cover playback. No push service is configured.

An explicit tap opens the release or IPA link in your browser. Kadr does not install the update. Check the file against the SHA-256 published for that release before signing it.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/updates.png" width="29%" alt="Update checks">
</p>

## Library and playback

- Your local library holds up to 120 history entries, 80 favorites and 80 Watch later entries. Tap the heart to save a film or episode. Turn off Last source to launch into the library.
- Resume opens the page. When playback starts and the address, episode and duration match, Kadr requests one seek. Some sites require manual episode selection.
- Open Settings → Player controls to choose a speed from 0.75× to 2×, change the double-tap interval, turn off individual gestures or auto-hide, or enable haptic feedback.
- In Sources, edit a site and select Temporary session to open it without saved cookies. The default mode uses persistent WebKit storage. Diagnostics show whether site data exists, not its contents. Even when data exists, some websites require signing in again after the app is fully closed.
- Open the Traffic tab for [data usage](preview/en/traffic.png) for up to 90 days. Device totals can overlap with player and web observations. Records stay local.

<p align="center">
  <img src="preview/en/library.png" width="29%" alt="Personal library">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/source-edit.png" width="29%" alt="Website session settings">
</p>

## Player controls

Kadr gestures work in the native player. Start in the middle band of the video. Repeated double taps show the cumulative skip time. Video volume is relative to iPhone system volume. Brightness resets when you leave playback. Filling the screen may crop the picture. With VoiceOver on, the controls stay visible and custom gestures are disabled.

- **Picture in Picture** is enabled for supported videos. Tap the system PiP icon while playing, or enable **Settings → Automatic Picture in Picture** for the iOS player. Automatic start is off by default. Website players may restrict PiP.
- **Full screen:** in the system player, use the outward arrows to rotate the picture inside the app; tap ✕ to exit full screen. In Lens, use **Rotate screen**: iOS manages the orientation.
- **Video quality** opens from the resolution label in the toolbar. For HLS, Kadr lists distinct variant heights reported by AVFoundation and requests a preferred maximum. Automatic selection, bandwidth, the metered bitrate preference and buffered segments affect actual playback. A direct file may have only one resolution. For labeled alternatives on the same host, Kadr can open another file and seek to the current position. File switching removes any previously pinned link.

[Playback settings](https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/playback.png) · [Clear data](https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/erase.png) · [Privacy](docs/PRIVACY.md)

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/player-tools.png" width="29%" alt="Playback gestures and controls">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/lens-tracks.png" width="29%" alt="Audio and subtitle selection">
</p>

## Language and Wi-Fi

Choose **Settings → App language** to switch between English and Russian. New installations start in Russian on a Russian-language system and English otherwise. Existing choices are retained. Older preferences without language or Wi-Fi fields default to Russian and ADSL. Websites and iOS control the language of their own content, system playback controls and the Home Screen label.

Choose **Settings → Wi-Fi profile** to change buffering while watching. One selection applies to all unmetered Wi-Fi networks. Kadr does not run a speed test to select the profile.

| Connection | iOS player | Manual buffer on websites |
| --- | --- | --- |
| Fast Wi-Fi · default for new installs | iOS or 32 s when throughput falls | 10 s |
| Balanced Wi-Fi | 20–40 s | 10 s |
| ADSL | 45–90 s | 25 s |
| Unstable network | 60–120 s | 10 s |
| Data saver profile | 5–15 s, 1.5 Mbps target | 10 s |
| Low Data Mode on unmetered Wi-Fi | 8 s target | 10 s |
| Cellular or other metered networks | 8 s target after consent | Unavailable |

The player decides how much data it can actually buffer. See [Apple’s buffer duration documentation](https://developer.apple.com/documentation/avfoundation/avplayeritem/preferredforwardbufferduration).

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/wifi.png" width="29%" alt="Wi-Fi profiles and buffer settings">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/limit.png" width="29%" alt="Metered bitrate limit">
</p>

## Watching a video

1. **Direct link** opens an HTTPS URL in AVPlayer without loading a website. Support depends on the format and codecs available in iOS. Examples include HLS (`.m3u8`) and MP4.
2. In the **Website** tab, choose a source from the list or enter a domain or HTTPS page URL. Use trusted sites and only watch content you have permission to access.
3. Start the video on the site. If **iOS player** appears in the toolbar, tap it and check the video host. For seekable video, Kadr tries to keep your position. **Back** returns to the site.
4. **Settings → Last source** opens the last website or saved stream at launch. Turn it off to pick a source each time. Kadr remembers one last page per website.
5. **Resume without the website** saves one permanent public MP4, M4V, MOV or M3U8 URL without query parameters. On the next launch, Kadr opens the video at its saved position. Closing playback removes the startup pin. Saved entries can remain in History or Favorites until removed there.

<p align="center">
  <img src="preview/en/sites.png" width="29%" alt="Website sources">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/video.png" width="29%" alt="Direct video link">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/transfer.png" width="29%" alt="Transfer to iOS player">
</p>

### Why the iOS player button may be missing

Kadr reads the selected HTML5 video element’s `currentSrc`, including video in embedded frames. A site using `blob:`, MediaSource, DRM or its own authentication may require its web player. Temporary URLs can expire. Kadr does not copy WebKit cookies to the iOS player or bypass access controls. If a transferred stream fails, use **Return to website**.

## Data usage and diagnostics

Diagnostics distinguish player readiness from the first advance in playback time. Neither measures the first displayed frame or proves an improvement on weak networks.

- By default, Kadr asks before playback switches from Wi-Fi to cellular. To allow switching in advance, open a website on Wi-Fi and before starting the player select **Settings → Switch networks without asking again → Allow for this viewing session**. You can revoke the permission there, too. In Mobile data for viewing, you can also choose one hour, 24 hours, or until revoked. After backgrounding a paused website video and switching Wi-Fi to LTE, another consent prompt and a reload may still occur. Kadr tries to keep the page and playback intact, but iOS may still discard buffered video. To block cellular data entirely, use your iPhone’s Cellular settings.
- **Settings → Metered bitrate** requests a preferred limit for adaptive streams. The iOS player selects automatically by default. At 1.5 Mbps, one hour uses roughly 675 MB. At 2 Mbps, it uses about 900 MB. Single-quality video may ignore the preference. It is not a hard data cap.
- Website filtering uses two local WebKit rule lists plus a separate banner filter. You can disable filtering if it interferes with playback. On unmetered Wi-Fi, diagnostics lets you pause a web video to build up a buffer. Some sites stop loading while paused.

Tap the network indicator in the bottom bar to see the buffer chart and event history.

| Metric | Meaning |
| --- | --- |
| Buffered video | Continuous video available ahead of the playhead |
| Stalls and wait time | Web player events or AVPlayer data. Wait time for direct streams is estimated by sampling once per second |
| Player data | Bytes in available AVPlayer access log events for this session, refreshed about every five seconds |
| Packets and errors | Changes to en0 or pdp_ip interface counters across the whole phone, including other apps |
| HTTP, DNS and first byte | Timing for the main web page when reported by WebKit |
| Reported web traffic | Resources whose sizes WebKit discloses |

Phone queue drops do not measure packet loss on the ADSL line. A shrinking buffer may mean that data arrives more slowly than the stream consumes it. Direct links skip the website while video still uses bandwidth. Switching from a web player can download some video data twice.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/stats.png" width="29%" alt="Playback diagnostics">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/usage.png" width="29%" alt="Data usage alerts">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/session-consent.png" width="29%" alt="Permission for the current viewing session">
</p>

## Ad filtering

**Settings → Ad blocking** reloads the current website. Kadr blocks known advertising hosts, common video ad requests and new browser windows. The page filter also hides recognized banners and overlays that appear after loading. If a legitimate link or player stops working, turn off filtering for the session and try again. The switch is saved for all sites.

Diagnostics shows whether both rule lists loaded. The counters show hidden elements and declined windows on this page. They do not count blocked requests. The filter runs inside WebKit without changing DNS. It cannot remove ads embedded in the movie or filter the native player's traffic.

The bundled host list is adapted from [AdAway](https://github.com/AdAway/adaway.github.io) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). See [credits and changes](App/AdAway.txt). No filter updates are fetched during playback.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/adblock.png" width="29%" alt="Ad filtering diagnostics">
</p>

## Updating without losing data

Install over the current app with the same signed bundle identifier, signing team and website domain. Avoid any installer option that deletes the app or its data first. [Settings → Library and data](https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/backup.png) shows the installed bundle ID and whether settings were found on launch. A fresh data container can result in a new website login.

Enable the optional local backup before a later update to save preferences, sites and the last saved page per site to this iPhone's Keychain. It excludes library history, favorites, Watch Later, Wi-Fi scores, pinned stream links, passwords and website cookies. Kadr attempts recovery only if no local preferences exist and the signed app still has access. A backup cannot restore a website login. Persistent sign-in depends on the site and its WebKit data. Use the site's remember-me option if available.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/backup.png" width="29%" alt="Local backup and data settings">
</p>

## Local data

Kadr migrates its preferences, saved URLs and history from UserDefaults into a local file using iOS Complete File Protection and marks the directory for backup exclusion. Saved pages keep their path and recognized episode fragment, without query parameters. Stream URLs stay in memory unless you choose to save a permanent link. Avoid saving private links containing secrets in their path. Turning off **Remember playback** clears bookmarks. WebKit keeps website data separately. To delete app settings, history and website sessions, use **Settings → Clear app data** and confirm. This also stops playback.

Kadr has no analytics server. Websites and media hosts receive normal network requests. The app reads interface counters without inspecting packet contents.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/main/preview/en/erase.png" width="29%" alt="Clear app data confirmation">
</p>

## Build and install

The unsigned build ends in `-unsigned.ipa`. Sign it with your own certificate and a provisioning profile for your device. A different bundle identifier creates a separate installation. History and website sessions from 1.0 with the old identifier do not migrate automatically.

Only macOS with the iPhoneOS SDK produces an unsigned IPA in [GitHub Actions](.github/workflows/build.yml). The artifact includes SHA-256 checksums and build provenance. The workflow does not publish releases.

### Windows x64

Use Node.js 22.15 or newer, PowerShell, curl and bsdtar. From the project root, run

```powershell
.\build.ps1 -Test
```

The Windows build stages panel resources without compiling or linking native iOS code. With `-Test`, it uses a SHA-256-verified Zig 0.13.0 compiler for portable Windows C tests and exercises the panel in Edge through Playwright. Set `EDGE` to select a different Chromium executable. Native ABI and launch checks use the Apple SDK build on macOS.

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
node tests/ads.js --webkit
node tests/ui.js --webkit
node tests/ui.js --webkit --en
```

To compare builds, run `node tests/panel-benchmark.js` after each build on the same machine and WebKit version. It loads 280 records and measures panel initialization, tab changes and searches in each collection. After three warm-ups it reports 15 samples and medians in milliseconds. Measurements cover JavaScript and layout, excluding iOS startup and painting.

### macOS

After building, run `sh tests/simulator.sh` to check panel startup, offline video playback and player dismissal. This requires an iPhone 16 simulator runtime. The test creates and deletes its own virtual device.

With Xcode, the iPhoneOS SDK and Node.js 22.15+, run `sh build-mac.sh`.

### Data migration

Place available older and current unsigned IPAs in the project root. Run `node tests/migration.js --available` and repeat with `--webkit`. For the internal gate with both 2.7.3 and unpublished 2.7.4, add `--require-27` to `--available`. Without `--available`, the full historical chain is required. These checks use local panels and sample records. Verify in-place updates on iPhone separately.
