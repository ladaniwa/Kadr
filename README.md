<img src="preview/logo.svg" width="72" alt="" />

# Kadr

**A video player for imperfect connections**

**Kadr 2.5.7** · iPhone with iOS 16 or newer. [Published builds](https://github.com/ladaniwa/Kadr/releases) · [What changed](docs/CHANGELOG.md) · [Install and update](docs/INSTALLATION.md)

![Kadr demonstration on iPhone](https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.6/preview/demo.webp)

*iPhone demo · version 2.3.6*

![Standard, winter and festive themes](preview/en/demo.webp)

Screenshots of the local control panel with sample data. System AVKit controls depend on iOS.

[![Download IPA](https://img.shields.io/badge/Download%20IPA-58c4ed?style=for-the-badge)](https://github.com/ladaniwa/Kadr/releases/latest)

On the release page, open **Assets** and download the file ending in **`-unsigned.ipa`**. Sign it with your own certificate before installing.

[![Release](https://img.shields.io/github/v/release/ladaniwa/Kadr)](https://github.com/ladaniwa/Kadr/releases) ![iOS 16+](https://img.shields.io/badge/iOS-16%2B-333333) [![MIT](https://img.shields.io/badge/license-MIT-333333)](LICENSE)

[Русский](README.ru.md) · [Installation](docs/INSTALLATION.md) · [FAQ](docs/FAQ.md) · [Contributing](CONTRIBUTING.md) · [Roadmap](ROADMAP.md)

## On a slow connection

The ADSL profile targets a larger buffer. Preloading helps absorb short drops in throughput, and a quality limit helps manage mobile data.

[Network and playback](docs/NETWORK.md) · [Privacy](docs/PRIVACY.md) · [Report a security issue](SECURITY.md)

<p>
  <img src="preview/en/traffic.png" width="29%" alt="Data usage">
  <img src="preview/en/profiles.png" width="29%" alt="Wi-Fi profile selection">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/native.png" width="29%" alt="Native buffer diagnostics">
</p>

On first launch, choose your language, Wi-Fi profile and source. Try ADSL for an unstable connection. Skip the guide or reopen it at the bottom of Settings.

## Credits

Created by [@ladaniwa](https://github.com/ladaniwa). Co-developed with **OpenAI Codex**.

## Changes in 2.5.7

- Tap a Settings card to jump to a section. The up arrow returns to the index. Reduce Motion makes the jump immediate.
- Tap Home to return to the website’s starting page. Check the host before switching to the iOS player. Confirm again if the stream changes.
- Tap the speed in the player to change it or set a timer. Back from a connection profile opened through Diagnostics returns to the measurements. A dash indicates missing or expired data.
- Choose a [theme](preview/en/themes.png). Standard pairs mint with graphite, Winter uses ice blue and Holiday uses gold. All illustrations work offline.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/themes.png" width="29%" alt="Theme selection">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/holiday-settings.png" width="29%" alt="Festive settings">
</p>

## Builds 2.5.1–2.5.6

- Graphite/mint styling and four New Year header scenes; the design system is still being refined.
- Improved tab selection, onboarding, compact header and navigation. Buffer-chart history survives pausing and Wi-Fi learning protects unreadable data.
- A compact Continue Watching card, easier search and filters, improved episode presentation and empty-library illustration.

- Separate website and direct video inputs, prominent primary source, distinct network and session status; fixed stale probe cancellation.
- Simplified web and native player controls, quicker speed/quality/timer access and clearer actual versus capped resolution. Locking while preloading no longer starts playback early.
- Six settings groups, clearer diagnostic summary and incremental updates, distinct device/player/web traffic observations. Some stale measurement states and final visual polish remain for Build 7.

## Previous changes

- When the entire remainder of a video is buffered, Kadr clears the adaptive bitrate cap and stops predicting a stall as the buffer drains.
- In the main tabs, scroll down to hide the header and up to bring it back.
- Choose Default, Winter or New Year in Settings → Appearance. New Year lights stay still during playback and with Reduce Motion enabled.

- Hiding additional sites now hides saved entries too, preserving their addresses and settings. Confirming Show additional sites also restores removed suggestions. Use Restore default list to bring back regular suggestions.
- iOS player diagnostics now show startup, preloading, waiting and recovery times. Wait per hour appears after one minute of played video. Measurements are approximate and cover the current session.

- Choose your language, Wi-Fi profile and video source on first launch. The tour is optional.
- Refreshed the library, sources, traffic and settings screens. The library includes an offline coastal illustration.
- Tap + next to the library heading to choose a new source when your library has videos.

- The player handles startup, seeking and playback errors independently. If the control panel restarts, Kadr reconnects to the current video and restores the quality options.
- With history enabled, Kadr saves progress for bookmarked videos playing in the background or in Picture in Picture.
- Website players receive seek and buffering commands in order.
- Each tab has its own winter illustration. Back to video now fits on narrow screens. Snow stops when you return to the video or enable Reduce Motion.

[Changelog](docs/CHANGELOG.md) · [MIT](LICENSE)

## Navigation

- Switch between Library, Sources, Traffic and Settings using the bottom bar. Swipe across an empty area or tap a tab again to scroll to the top. Use the playback button to return to an open video.
- The control panel keeps its full viewport while the 56-point playback toolbar is active. Page zoom and Reset page zoom apply to the website only. Transitions respect Reduce Motion.
- Choosing a source opens its home page. Resume retains the selected episode and position while waiting for Wi-Fi or permission to use a metered connection. Websites decide when sign-in is required.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/settings.png" width="29%" alt="Settings overview">
</p>

### Updates

Open [Settings → Kadr updates](preview/en/updates.png) to check manually or change automatic checks. By default, Kadr requests [the latest public release](https://github.com/ladaniwa/Kadr/releases/latest) on launch when unmetered Wi-Fi is available, at most once per 24 hours. Wi-Fi only also applies to manual checks. An in-app notice offers release details, a 24-hour reminder or skipping that specific build. It does not cover playback. No push service is configured.

An explicit tap opens the release or IPA link in your browser. Kadr does not install the update. Check the file against the SHA-256 published for that release before signing it.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/updates.png" width="29%" alt="Update checks">
</p>

## Library and playback

- Your local library holds up to 120 history entries, 80 favorites and 80 Watch later entries. Tap the heart to save a film or episode. Turn off Last source to launch into the library.
- Resume opens the page. When playback starts and the address, episode and duration match, Kadr requests one seek. Some sites require manual episode selection.
- Open Settings → Player controls to choose a speed from 0.75× to 2×, change the double-tap interval, turn off individual gestures or auto-hide, or enable haptic feedback.
- In Sources, edit a site and select Temporary session to open it without saved cookies. The default mode uses persistent WebKit storage. The site decides when your login expires.
- Open the Traffic tab for [data usage](preview/en/traffic.png) for up to 90 days. Device totals can overlap with player and web observations. Records stay local.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/library.png" width="29%" alt="Personal library">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/source-edit.png" width="29%" alt="Website session settings">
</p>

## Player controls

Kadr gestures work in the native player. Start in the middle band of the video. Repeated double taps show the cumulative skip time. Video volume is relative to iPhone system volume. Brightness resets when you leave playback. Filling the screen may crop the picture. With VoiceOver on, the controls stay visible and custom gestures are disabled.

- **Picture in Picture** is enabled for supported videos. Tap the system PiP icon while playing, or enable **Settings → Automatic Picture in Picture** for the iOS player. Automatic start is off by default. Website players may restrict PiP.
- **Full screen** uses the outward arrows in the iOS player toolbar. The player rotates inside Kadr. Tap the video, then ✕ to exit.
- **Video quality** opens from the resolution label in the toolbar. For HLS, Kadr lists distinct variant heights reported by AVFoundation and requests a preferred maximum. Automatic selection, bandwidth, the metered bitrate preference and buffered segments affect actual playback. A direct file may have only one resolution. For labeled alternatives on the same host, Kadr can open another file and seek to the current position. File switching removes any previously pinned link.

[Quality menu](preview/en/quality.png) · [Playback settings](preview/en/playback.png) · [Clear data](preview/en/erase.png) · [Privacy](docs/PRIVACY.md)

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/player-tools.png" width="29%" alt="Playback gestures and controls">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/quality.png" width="29%" alt="Video quality selection">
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

[Wi-Fi profile](preview/en/wifi.png) · [Metered bitrate](preview/en/limit.png)

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/wifi.png" width="29%" alt="Wi-Fi profiles and buffer settings">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/limit.png" width="29%" alt="Metered bitrate limit">
</p>

## Watching a video

1. **Direct link** opens an HTTPS URL in AVPlayer without loading a website. Support depends on the format and codecs available in iOS. Examples include HLS (`.m3u8`) and MP4.
2. In the **Website** tab, choose a source from the list or enter a domain or HTTPS page URL. Use trusted sites and only watch content you have permission to access.
3. Start the video on the site. When **iOS player** appears in the bottom toolbar, tap it, check the video host and confirm. Kadr closes the page and tries to resume at the current position if seeking is supported. **Back** reloads the page. You may need to select the episode or audio track again.
4. **Settings → Last source** opens the last website or saved stream at launch. Turn it off to pick a source each time. Kadr remembers one last page per website.
5. **Resume without the website** saves one permanent public MP4, M4V, MOV or M3U8 URL without query parameters. On the next launch, Kadr opens the video at its saved position. Closing playback removes the startup pin. Saved entries can remain in History or Favorites until removed there.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/sites.png" width="29%" alt="Website sources">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/video.png" width="29%" alt="Direct video link">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/transfer.png" width="29%" alt="Transfer to iOS player">
</p>

### Why the iOS player button may be missing

Kadr reads the selected HTML5 video element’s `currentSrc`, including video in embedded frames. A site using `blob:`, MediaSource, DRM or its own authentication may require its web player. Temporary URLs can expire. Kadr does not copy WebKit cookies to the iOS player or bypass access controls. If a transferred stream fails, use **Return to website**.

## Data usage and diagnostics

- When iOS switches to cellular or another metered connection, Kadr stops loading until you give permission. A stream started on normal Wi-Fi also disables cellular access through AVURLAsset. Web requests may pass before iOS signals a network change. To block all cellular access, turn off Kadr in your iPhone’s Cellular settings.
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
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/stats.png" width="29%" alt="Playback diagnostics">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/usage.png" width="29%" alt="Data usage alerts">
  <img src="preview/en/cell.png" width="29%" alt="Cellular data permission">
</p>

## Ad filtering

**Settings → Ad blocking** reloads the current website. Kadr blocks known advertising hosts, common video ad requests and new browser windows. The page filter also hides recognized banners and overlays that appear after loading. If a legitimate link or player stops working, turn off filtering for the session and try again. The switch is saved for all sites.

[Diagnostics](preview/en/adblock.png) shows whether both rule lists loaded. The counters show hidden elements and declined windows on this page. They do not count blocked requests. The filter runs inside WebKit without changing DNS. It cannot remove ads embedded in the movie or filter the native player's traffic.

The bundled host list is adapted from [AdAway](https://github.com/AdAway/adaway.github.io) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). See [credits and changes](App/AdAway.txt). No filter updates are fetched during playback.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/adblock.png" width="29%" alt="Ad filtering diagnostics">
</p>

## Updating without losing data

Install over the current app with the same signed bundle identifier, signing team and website domain. Avoid any installer option that deletes the app or its data first. [Settings → Library and data](preview/en/backup.png) shows the installed bundle ID and whether settings were found on launch. A fresh data container can result in a new website login.

Enable the optional local backup before a later update to save preferences, sites and the last saved page per site to this iPhone's Keychain. It excludes library history, favorites, Watch Later, Wi-Fi scores, pinned stream links, passwords and website cookies. Kadr attempts recovery only if no local preferences exist and the signed app still has access. A backup cannot restore a website login. Persistent sign-in depends on the site and its WebKit data. Use the site's remember-me option if available.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/backup.png" width="29%" alt="Local backup and data settings">
</p>

## Local data

Kadr migrates its preferences, saved URLs and history from UserDefaults into a local file using iOS Complete File Protection and marks the directory for backup exclusion. Saved pages keep their path and recognized episode fragment, without query parameters. Stream URLs stay in memory unless you choose to save a permanent link. Avoid saving private links containing secrets in their path. Turning off **Remember playback** clears bookmarks. WebKit keeps website data separately. To delete app settings, history and website sessions, use **Settings → Clear app data** and confirm. This also stops playback.

Kadr has no analytics server. Websites and media hosts receive normal network requests. The app reads interface counters without inspecting packet contents.

<p align="center">
  <img src="https://raw.githubusercontent.com/ladaniwa/Kadr/v2.5-build.7/preview/en/erase.png" width="29%" alt="Clear app data confirmation">
</p>

## Build and install

The output is `Kadr-2.5-build7-unsigned.ipa`. Sign it with your own certificate and a provisioning profile for your device. A different bundle identifier creates a separate installation. History and website sessions from 1.0 with the old identifier do not migrate automatically.

The [GitHub Actions workflow](.github/workflows/build.yml) runs manually. It produces separate Windows and macOS builds with SHA-256 checksums and leaves releases unpublished.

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
