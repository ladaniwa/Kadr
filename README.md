# Kadr

**English** · [Русский](README.ru.md)

An iPhone video player with two ways to watch. Open a direct HTTPS video link, or find a video on a website and switch to the iOS player when a usable link is available. On first launch, Kadr waits for you to choose a source before contacting any of the listed websites.

**Version 2.1 · build 2** · iOS 16+ · arm64 · `app.ladaniwa.kadr`

<p>
  <img src="preview/en/library.png" width="29%" alt="Library">
  <img src="preview/en/traffic.png" width="29%" alt="Data usage">
  <img src="preview/en/native.png" width="29%" alt="Playback diagnostics">
</p>

Screenshots use test data. No films or accounts are bundled.

## Credits

Concept, feature design, iPhone testing, and releases by [@ladaniwa](https://github.com/ladaniwa). Code, automated tests, and documentation written in collaboration with **OpenAI Codex**.

## 2.1 · Build 2

[Library](preview/en/library.png) · [Saved websites](preview/en/sites.png) · [Edit a source](preview/en/source-edit.png)

- On a public film page, open Settings → Watch later to save it before playback. Favorites and Watch later stay available with automatic history off.
- Search by title or domain, sort by title or last viewed and filter by known media type. Open the menu beside an entry to rename it, mark it watched or reset progress. Episodes with explicit identifiers on the same page are grouped and retain individual positions.
- Website artwork is off by default. Enable it in Settings to load compatible images on unmetered Wi-Fi. Metered access requires a separate choice. Initials appear when no image is available.
- Use the sliders beside a saved website to change its name, domain, home page or order. Pin a site or select it as primary for automatic opening. Changing its domain keeps existing library links on their original site. Check domain runs only on request.

## 2.1 · Build 1

[Player controls](preview/en/player-tools.png) · [Data alerts](preview/en/usage.png)

- In Settings → Player controls, pick a double-tap skip interval (5, 10, 15 or 30 seconds) or turn it off. Tap twice in the middle band along either edge of a seekable video. The iOS player remembers speed and preferred HLS height. Reset both from this screen.
- During native playback you can lock touches or set a sleep timer for 1–1440 minutes or the end of the item. A timed stop counts down during pauses. The time to finish uses playback speed. The lock leaves system controls outside the app available. Website players provide their own controls.
- Diagnostics estimates traffic per hour and to the end from the current variant. Data alerts use observed player bytes and visible web loads only. Set separate limits in MB by session, local calendar day or month on Wi-Fi and cellular. Alerts default to off. Choose a notification, pause or confirmation at 50%, 80% and 100%. Resume web playback manually. Pausing may leave buffered transfers running.
- Adaptive Wi-Fi buffering reacts to declining reserves, playback speed and stalls. A manual 10–90 second target is available. Low Data Mode and metered networks retain priority.

## Navigation

- Switch between Library, Sources, Traffic and Settings using the bottom bar. Swipe across an empty area or tap a tab again to scroll to the top. Use the playback button to return to an open video.
- The control panel keeps its full viewport while the 56-point playback toolbar is active. Page zoom and Reset page zoom apply to the website only. Transitions respect Reduce Motion.
- Choosing a source opens its home page. Resume retains the selected episode and position while waiting for Wi-Fi or permission to use a metered connection. Websites decide when sign-in is required.

### Updates

Open [Settings → Kadr updates](preview/en/updates.png) to check manually or change automatic checks. By default, Kadr requests [the latest public release](https://github.com/ladaniwa/Kadr/releases/latest) on launch when unmetered Wi-Fi is available, at most once per 24 hours. Wi-Fi only also applies to manual checks. An in-app notice offers release details, a 24-hour reminder or skipping that specific build. It does not cover playback. No push service is configured.

An explicit tap opens the release or IPA link in your browser. Kadr does not install the update. Check the file against the SHA-256 published for that release before signing it.

## Library and playback

- Your local library holds up to 120 history entries, 80 favorites and 80 Watch later entries. Tap the heart to save a film or episode. Turn off Last source to launch into the library.
- Resume opens the page. When playback starts and the address, episode and duration match, Kadr requests one seek. Some sites require manual episode selection.
- Native speed options range from 0.75× to 2×. The landscape exit button returns on tap or pause and stays available with VoiceOver. While playing, its fade timer is independent of AVKit.
- Gesture zoom is restricted by default. One supported domain has an optional seven-day session cookie setting. Enable it before login. The website may end a session earlier. Sign out on the site to end it.
- Open the Traffic tab for [data usage](preview/en/traffic.png) over a day, week or 30 days. Device totals can overlap with player and web observations. Records stay local.
- Run `node tools/shared.js` to build the shared panel for iOS and a future Android host. This release includes no APK.

## Player controls

- **Picture in Picture** is enabled for supported videos. Tap the system PiP icon while playing, or enable **Settings → Automatic Picture in Picture** for the iOS player. Automatic start is off by default. Website players may restrict PiP.
- **Landscape full screen** is the four-corner button in the Kadr toolbar during native playback. It rotates the player inside the app, including when the iPhone is locked to portrait. Tap **✕** to return. The standard iOS fullscreen button is separate.
- **Video quality** opens from the resolution label in the toolbar. For HLS, Kadr lists distinct variant heights reported by AVFoundation and requests a preferred maximum. Automatic selection, bandwidth, the metered bitrate preference and buffered segments affect actual playback. A direct file may have only one resolution. For labeled alternatives on the same host, Kadr can open another file and seek to the current position. File switching removes any previously pinned link.

[Quality menu](preview/en/quality.png) · [Playback settings](preview/en/playback.png) · [Clear data](preview/en/erase.png) · [Privacy](docs/PRIVACY.md)

## Language and Wi-Fi

Choose **Settings → App language** to switch between English and Russian. New installations start in Russian on a Russian-language system and English otherwise. Existing choices are retained. Older preferences without language or Wi-Fi fields default to Russian and ADSL. Websites and iOS control the language of their own content, system playback controls and the Home Screen label.

Choose **Settings → Wi-Fi profile** to change buffering while watching. One selection applies to all unmetered Wi-Fi networks. Kadr does not run a speed test to select the profile.

| Connection | iOS player | Manual buffer on websites |
| --- | --- | --- |
| Fast Wi-Fi · default for new installs | iOS or 32 s when throughput falls | 10 s |
| ADSL or unstable Wi-Fi | 35–55 s target | 25 s |
| Low Data Mode on unmetered Wi-Fi | 8 s target | 10 s |
| Cellular or other metered networks | 8 s target after consent | Unavailable |

The player decides how much data it can actually buffer. See [Apple’s buffer duration documentation](https://developer.apple.com/documentation/avfoundation/avplayeritem/preferredforwardbufferduration).

[Wi-Fi profile](preview/en/wifi.png) · [Metered bitrate](preview/en/limit.png)

## Watching a video

1. **Direct link** opens an HTTPS URL in AVPlayer without loading a website. Support depends on the format and codecs available in iOS. Examples include HLS (`.m3u8`) and MP4.
2. In the **Website** tab, choose a source from the list or enter a domain or HTTPS page URL. Use trusted sites and only watch content you have permission to access.
3. Start the video on the site. When **▶** appears in the bottom toolbar, tap it, check the video host and confirm. Kadr closes the page and tries to resume at the current position if seeking is supported. **Back** reloads the page. You may need to select the episode or audio track again.
4. **Settings → Last source** opens the last website or saved stream at launch. Turn it off to pick a source each time. Kadr remembers one last page per website.
5. **Resume without the website** saves one permanent public MP4, M4V, MOV or M3U8 URL without query parameters. On the next launch, Kadr opens the video at its saved position. Closing playback removes the startup pin. Saved entries can remain in History or Favorites until removed there.

### Why the ▶ button may be missing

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

## Ad filtering

**Settings → Ad blocking** reloads the current website. Kadr blocks known advertising hosts, common video ad requests and new browser windows. The page filter also hides recognized banners and overlays that appear after loading. If a legitimate link or player stops working, turn off filtering for the session and try again. The switch is saved for all sites.

[Diagnostics](preview/en/adblock.png) shows whether both rule lists loaded. The counters show hidden elements and declined windows on this page. They do not count blocked requests. The filter runs inside WebKit without changing DNS. It cannot remove ads embedded in the movie or filter the native player's traffic.

The bundled host list is adapted from [AdAway](https://github.com/AdAway/adaway.github.io) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). See [credits and changes](App/AdAway.txt). No filter updates are fetched during playback.

## Updating without losing data

Install over the current app with the same signed bundle identifier, signing team and website domain. Avoid any installer option that deletes the app or its data first. [Settings → Updates and data](preview/en/backup.png) shows the installed bundle ID and whether settings were found on launch. A fresh data container can result in a new website login.

Enable the optional local backup before a later update to save preferences, sites and viewing history to this iPhone's Keychain. It excludes pinned stream links, passwords and website cookies. Kadr attempts recovery only if no local preferences exist and the signed app still has access. A backup cannot restore a website login. Persistent sign-in depends on the site and its WebKit data. Use the site's remember-me option if available.

## Local data

Kadr migrates its preferences, saved URLs and history from UserDefaults into a local file using iOS Complete File Protection and marks the directory for backup exclusion. Saved pages keep their path and recognized episode fragment, without query parameters. Stream URLs stay in memory unless you choose to save a permanent link. Avoid saving private links containing secrets in their path. Turning off **Remember playback** clears bookmarks. WebKit keeps website data separately. To delete app settings, history and website sessions, use **Settings → Clear app data** and confirm. This also stops playback.

Kadr has no analytics server. Websites and media hosts receive normal network requests. The app reads interface counters without inspecting packet contents.

## Build and install

The output is `Kadr-2.1-build2-unsigned.ipa`. Sign it with your own certificate and a provisioning profile for your device. A different bundle identifier creates a separate installation. History and website sessions from 1.0 with the old identifier do not migrate automatically.

### Windows x64

Use Node.js 22.15 or newer, PowerShell, curl and bsdtar. From the project root, run

```powershell
.\build.ps1 -Test
```

The script downloads Zig 0.13.0 and rust-lld from Rust 1.83.0, verifies the archive hashes and extracts the tools under `.build`. The cross-build uses declarations in `tools/Bindings.h` and links against iOS system libraries. The `-Test` switch checks the library, traffic, playback, update handling, sensor replies and ad filtering, then runs both UI languages in Edge through Playwright. Set the EDGE environment variable to select a different executable.

To run both languages in WebKit after the test build, use

```powershell
node .build/node_modules/playwright-core/cli.js install webkit
node tests/navigation.js --shots
node tests/player.js
node tests/usage.js
node tests/updates.js --webkit
node tests/library.js --webkit
node tests/shared.js --webkit
node tests/ads.js --webkit
node tests/ui.js --webkit
node tests/ui.js --webkit --en
```

### macOS

With Xcode, the iPhoneOS SDK and Node.js 22.15+, run `sh build-mac.sh`. The Mac build path has not been verified.

## Verification of 2.1 build 2

Windows checks cover Mach-O and IPA structure, language switching, Wi-Fi profiles, previous 1.1 settings, resolution selection, rotation requests, PiP preferences, data reset, first launch, source selection, metered access, video links, resume and error handling. Edge and WebKit tests simulate native events without loading third-party films. They do not execute UIKit or AVPlayer on an iPhone.

For local upgrade tests, place the unsigned 2.0 build 2 and both 2.1 IPAs in the project root. Run `node tests/migration.js` and repeat with `--webkit`. The test uses generated records and the packaged panels.

On a device, test an accessible MP4 or HLS link, seeking, returning to a website, relaunch, switching from Wi-Fi to cellular and full-screen playback. Keep private URLs, credentials and signing materials out of bug reports.
