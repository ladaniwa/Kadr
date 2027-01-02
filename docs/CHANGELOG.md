# Changelog

## [3.0.8](https://github.com/ladaniwa/Kadr/releases/tag/v3.0-build.8)

- **iOS.** When you choose audio or subtitles in a local MP4/MOV, Kadr shows the title stored in the file if it can match the track reliably. Unmatched names may appear separately under “Titles in the file”.
- **Lens.** Controls wrap on narrow screens and long track lists scroll. Picture in Picture restoration now checks that the same player is still active.
- **Android 3.0.7.** [Source only](../android/README.md). Includes a local library, a Media3 player, a browser and theme selection. Video detection and ad filtering vary by site. No public APK is included.

Tested on iPhone 14 Pro.

## 2.9.10

Final stabilization release:

- Remove the hand-written iOS declarations and Windows linker path. Windows remains a platform for web resources, browser tests and portable C checks; macOS with the official Apple SDK builds and validates the device executable.
- Use one catalogue for the five existing built-in sources, so their default home paths agree between the panel and iOS.
- Separate interface readings when the active route or set of interfaces changes. A missing interface is not a measured zero. Bridge v2 still carries unsigned 32-bit counters; fixtures exercise the existing wrap handling and cumulative totals above 4 GiB. Interface traffic includes other apps; Android still has no traffic measurement.
- Require the Android instrumentation suite to run on an official API 35 emulator and the synthetic HLS fixtures to decode on Linux. Building a test APK alone is not a device result.

- Android rotation tests compare the restored position to the actual pause callback without increasing tolerance. Android API 35 instrumentation passed 6/6, without skips.
- Standard iOS simulator test now waits for foreground and matching network epoch and verifies actual player ownership before exercising playback.

[CI #65](https://github.com/ladaniwa/Kadr/actions/runs/53131994304) passed all jobs, including SDK, native simulators, migrations and Android instrumentation. Tested on iPhone 14 Pro. Website sign-in after force-closing and detailed audio track titles remain limited on some sources; Lens/AVKit consolidation and the Cinema refactor remain open. No battery or startup improvement is claimed. [Validation record](../tests/B10-CANDIDATE.md).

## 2.9.9

- The panel suspends its sample and traffic timers when idle or hidden. On return, it checks whether measurements have expired before displaying them.
- The settings import preview opens at its heading and scrolls on small screens. The Back label follows the selected language.
- On iPhone, a detached system player or a panel still loading cannot report a successful return from Picture in Picture.
- The offline Android player pauses on transient audio focus loss. Press Play to continue once focus returns.

Private Windows, Android, metadata and macOS CI checks passed across separate runs; the macOS rerun includes a corrected Standard test. Tested on iPhone 14 Pro; website sign-in after force-closing remains unresolved. Timer tests measure callback counts only. Battery life and playback speed have not been established. Latest Android instrumentation and physical checks remain open.

## 2.9.8

- Lens offers Auto and resolution limits when a stream reports multiple usable heights. The current picture can differ from the limit. Switching between separate files from a site opens a new stream and requests the previous position when seeking is available.
- New videos and orientation changes start with the whole frame visible. Expanded settings cover the edges of the screen while controls stay inside the safe area.
- Preferences transfer has its own screen. Import explains why the current site or video must be closed. Export remains available during playback.
- Network settings distinguish saved access from permission for the current viewing. Diagnostics distinguish missing measurements from measured zero.
- Cancelling a pending file selection or read allows a new attempt. An older result cannot take over the new selection.

## 2.9.7

- Sanitized diagnostic report export as JSON.
- Settings import/export with preview and confirmation, excluding history, sign-in data and network consent.
- Bilingual project credits.
- Fixed page reload during system autofill on ordinary Wi-Fi, verified on a physical iPhone 14 Pro. Website sign-in persistence after force-closing remains unresolved.
- Android: native document selection and Media3 local video playback; APK remains private for testing.
- [CI #57](https://github.com/ladaniwa/Kadr/actions/runs/52968168170): Windows, Apple SDK/macOS, four native simulator suites, Android and metadata passed. Physical Android checks remain open.

## 2.9.6

- Refined network recovery and saved mobile consent, including homepages with paths.
- Avoided redundant diagnostic updates while hidden and unchanged chart formatting.
- Android foundation: renderer recovery, navigation checks and 3/3 native instrumentation tests on the official emulator; no public APK.
- [CI #53](https://github.com/ladaniwa/Kadr/actions/runs/52935716607) passed Windows, Apple SDK/macOS, Android and metadata. Paired five-minute iPhone 14 Pro playback checks did not establish a general startup or battery improvement; full physical LTE and Android coverage and persistent website sign-in remain open.
- Website sign-in after force-closing and page reloads during system autofill remain unresolved.

## 2.9.5 (Android, source only)

- Native Kotlin host, independent Bridge v2 validation, a local panel and Media3.
- Keep-screen-on during playback, background decoder release, position recovery and RU/EN persistence.
- JVM 6/6, 843 contract vectors, Chromium, APK build and signature checks passed; launch and playback verified. Full emulator/instrumentation remains unverified.
- Separate Android CI and complete source archive validation. No IPA or public APK; iOS and AltSource unchanged.

## 2.9.4

- Shared platform-neutral logic for addresses, preferences, library, traffic, updates and adaptive playback.
- Refined bridge capabilities, viewing ownership, stale-command rejection, cancellation, retries and network recovery. Existing iOS presentation and storage formats are retained.
- [CI #48](https://github.com/ladaniwa/Kadr/actions/runs/52821957835) passed Windows Edge/WebKit, official Apple SDK, four native simulator suites, 843 contract vectors and panel migrations from 2.8.10/2.9.1–2.9.3. Operation verified on a physical iPhone 14 Pro.
- At the time of 2.9.4, the native Android host was the next step. Website sign-in persistence, recurrent LTE prompts and comparable physical measurements remain open.
- Corrected two Lens fixture races: controlled native test IDs now reserve the panel allocator floor; returned documents and close acknowledgments are awaited before stale-owner checks. No production safeguards were relaxed.

## 2.9.3

- Added the versioned JSON command/event contract and host capability negotiation, with strict input checks on both boundaries.
- Guarded startup, recovery, stale network replies and unsupported local media actions. Safe telemetry continues when media or page URLs must remain private; no automatic restoration for non-resumable document identities.
- [CI #44](https://github.com/ladaniwa/Kadr/actions/runs/52761671257) passed Windows Edge/WebKit, Apple SDK, four simulator suites, binary ABI, 777 contract vectors and B10/B1/B2 panel migrations. No issues were observed during testing on a physical iPhone 14 Pro.
- The Android mock verifies transport, not a native Android implementation. Some global stop/pause commands and same-WebView document identity still have documented lifecycle limitations. See [Bridge protocol](BRIDGE.md).

## 2.9.2

- Moved queued snapshot writes and the clear fence into KadrStore. Extracted KadrPathMonitor, KadrRequestClient, KadrSiteSession and KadrArchiveStore.
- Lens and AVKit mount one shared player through KadrPlayerSurface and unbind obsolete controls. Retained UI, settings, data formats and network policy.
- Added regressions for stale surface controls, queued writes and clear, archive import cancellation and thumbnail lifetime. Corrected the palette test to follow its native source.
- [CI #39](https://github.com/ladaniwa/Kadr/actions/runs/52741388928): Windows Edge/WebKit, Apple SDK, four native simulator suites, ABI and 2.8.10/2.9.1 panel migration passed. No issues were observed during testing on a physical iPhone 14 Pro. Full native migration from all earlier versions and paired performance measurements remain open.

## 2.9.1

- Production IPA builds use the official Apple iPhoneOS SDK. Windows legacy builds are diagnostic only.
- Validated the device linker, deployment target and Objective-C ivar layout; strengthened simulator isolation and pinned legacy migration.
- [CI #38](https://github.com/ladaniwa/Kadr/actions/runs/52725939664) passed; iPhone operation verified.

## 2.8.10

- With startup opening enabled, Kadr can open the selected saved site using valid mobile data consent without asking again. Select another saved site to switch. Restored web video waits for Play.
- Lens now shows audio and subtitles in a compact dark menu with a white checkmark. Tap outside to dismiss. The Russian language fallback follows the track locale.

- Known limits: a repeated LTE prompt on app return persisted on iPhone. Studio names are not inferred without reliable track association. The historical release tag did not pass its original CI; subsequent main and 2.9 candidates passed fresh native CI. Builds 2.8.1–2.8.8 are not recommended for installation because early cross-builds may crash on startup.

## 2.8.9 · Historical build

- Fixed a cross-build error that could close Kadr before the interface appeared. The fix also protects the playback session and timer objects. The build checks field offsets in the linked arm64 executable before packaging. Launch confirmed on iPhone 14 Pro (iOS 18.7.8).

## 2.8.8 · Historical build

- After a mobile network handoff that recreates the page, Kadr requests a paused seek when it can verify the same video and position. Press Play to continue. A stale playing sample cannot request autoplay.
- Trailing commas and a leading UTF-8 BOM in the settings file no longer cause earlier defaults to be discarded. Settings explains when changes last only for this session. If Keychain is unavailable, unlock the phone and fully restart Kadr.

## 2.8.7 · Historical build

- When settings are missing, Kadr checks the Keychain backup before writing. An unreadable or damaged backup blocks settings and backup changes. Restoration is reported only after a successful write.
- Losing access during a 2× hold cancels pending playback even when the reported rate has already fallen to zero.

## 2.8.6 · Historical build

- Reading an existing empty or malformed settings file, or one missing the expected site list, preserves the old UserDefaults copy. Kadr leaves the file in place.
- Added checks for two 2.7 migration sources, duplicate track options and loss of protected data access. There was no separate 2.7.4 release.

## 2.8.5 · Historical build

- Lens marks the current audio and subtitle selection in a scrollable menu. Local names come from the option itself. Otherwise the menu uses language and number. Container IDs are diagnostic only.
- Appearance adds previews for spring, summer, autumn, Halloween and Retro. Choose OLED black (default), graphite or the theme for the space around Lens video.
- Losing access during a 2× hold pauses the retained player without changing your saved speed.

## 2.8.4 · Historical build

- Live playback statistics now update chart paths and numbers in place. Player speed changes check access inside the session. Observer cadence and buffering policy are unchanged.

## 2.8.3 · Historical build

- Moved native playback, startup, seeking, observation and timing into KadrPlaybackSession. Request the original orientation again when a parked Lens session cannot resume.

## 2.8.2 · Historical build

- Moved metered access decisions into KadrNetworkGuard. Mobile data settings now have a dedicated screen with one-hour, one-day and until-revoked options.
- A valid saved foreground grant can continue a previously opened, verified viewing after a network change. Local files remain independent of network access. Explicit background viewing remains a separate choice.
- Web recovery uses a short-lived in-memory checkpoint. The page may reload. Unverified players, expired checkpoints and unavailable seek ranges may require manual playback.
- Locked data blocks new saved grants. Unlock rechecks the stored policy. An unconfirmed revocation stays visible for retry.
- Includes the 2.8.1 storage changes and unreleased 2.7.4 fixes. Apple SDK, iPhone and Windows validation are pending.

## 2.8.1 · Historical build

- Moved local storage into a separately compiled KadrStore module. Existing paths, JSON formats, library mirror and protected atomic writes are retained.
- Includes the unreleased 2.7.4 first-launch fix. Missing files are distinguished from read failures before restoring preferences or initializing local records.
- Updated simulator checks for session persistence and Lens after rotation. Device and simulator validation of this candidate is pending.

## 2.7.3

- In Library, open On Device, choose an MP4 or MOV and give it a title. Resume, start over or delete only the copy. Importing the same video again creates another copy.
- Positions and titles are validated before writing. If stored data is damaged, available videos can still open without replacing the damaged file.
- Other 2.7 changes cover Lens controls, track selection, return to the page and reading a backup.
- RC1: distinguish an empty local archive from unreadable or damaged data; add a small gap above the library tabs.
- RC2–RC3: put the Lens controls in sibling views separate from the video layer, switch to the modern Files picker and report coarse import error reasons.
- RC4: let Files supply a temporary copy; move or remove only an eligible app-owned temporary file. Importing local video was confirmed on an iPhone.
- RC5: add a compact local library with safe file names, embedded titles and locally generated thumbnails; show audio and subtitle choices in a native Lens popup; allow explicit mobile playback permission for one hour, one day or until revoked, without granting auxiliary requests. Twenty distinct seasonal illustrations replace the five newer theme sets.

- RC6–RC7: extend local audio track title discovery to track-level metadata. A title remains conditional on the source metadata and a verified association to AVPlayer’s selected track. If the association is unavailable, the numbered fallback remains. The local Lens popup now offers opt-in numeric diagnostics; the five newer seasonal sets have revised miniature illustrations. Real-device track labels still require verification.

On iPhone 14 Pro (iOS 18.7.8), import, offline playback, position after relaunch, landscape, PiP and active website network switching were checked. Four local track titles were parsed, but AVFoundation did not establish reliable track association. Paused website video may reload with another consent prompt after a background Wi-Fi-to-LTE transition. Website sign-in remains unresolved. See the [release notes](https://github.com/ladaniwa/Kadr/releases/tag/v2.7-build.3) for the Wi-Fi measurement and known limits.

## 2.6 · Build 7

- Spring, Summer, Autumn, Halloween and Retro Cinema join the three existing themes. Illustrations work offline and prior selections carry over.
- After a fresh release and IPA link check, Updates may briefly comment on the age of the build. The message is never saved and leaves update actions unchanged.
- AVKit remains the default. The experimental Lens controls use the same AVPlayer. Audio and subtitle choices depend on the tracks supplied by the source.
- Recovery after network changes depends on seeking support and matching the episode. Website players may require manual recovery. Local website data diagnostics cannot confirm a signed-in session.

Network changes, PiP, AirPlay, VoiceOver and signing in again on the same HDRezka mirror with Bitwarden still need iPhone testing. The cause of lost sign-in remains unknown. The cache model runs only in synthetic tests. No playback speedup has been measured.

## 2.5 · Build 7

- Distinct theme accents, smooth section jumps respecting Reduce Motion, a website Home button, consistent player controls and outward full-screen arrows.
- Expired rate and chart samples clear. An active stream waiting for data stays distinguishable from an idle player. Connection settings return to Diagnostics.
- Refreshed screenshots and [app source instructions](INSTALLATION.md).

## 2.5 · Build 6

- Grouped settings into six sections with current values and contextual navigation. Diagnostic summary and incremental updates preserve focus and expanded details. Separate traffic observations distinguish measured zero from missing data. Build 7 addresses the stale rate and chart.

## 2.5 · Build 5

- Refined web-to-native transfer, quick player controls, actual versus capped quality, indicators, lock and landscape behavior. Fixed unintended early playback on locking during preloading. Private Windows/macOS CI including iOS Simulator passed; physical-device controls still require testing.

## 2.5 · Build 4

- Reworked source launch cards, website versus direct video inputs, session and network states, error explanations. Fixed loading indicator and probe cancellation preserving the previous result. Added the previously omitted UI suites to CI.

## 2.5 · Build 3

- Compact Continue Watching card, search and filters, episode presentation, local cover fallback and empty-library illustration. Corrected isolated title wrapping at large text sizes.

## 2.5 · Build 2

- Refined tab selection, compact header, transitions and onboarding; fixed header accent alignment and nested theme art. Preserve the buffer chart across pause/resume and protect unavailable Wi-Fi learning storage.

## 2.5 · Build 1

- Graphite/mint visual foundation, harmonized controls and four distinct New Year scenes with theme previews. Historical header accent issue fixed in Build 2.

## 2.4 · Build 7

- Wi-Fi scores now account for steady transfers at normal playback speed. The player checks available headroom before returning to the previous quality. Seeking preserves the manual buffer target. Upgrades from earlier versions were tested.

## 2.4 · Build 6

- Statistics explain likely stall causes and quality limits. Expand startup and recovery details separately. Identical updates keep the current statistics view intact.

## 2.4 · Build 5

- On unmetered Wi-Fi, a severe shortfall triggers a quick bitrate reduction. Mild deficits need confirmation. Sustained recovery releases the cap in stages. Seeking, pausing or changing networks clears the previous estimate. Manual resolution and Data Saver retain priority.

## 2.4 · Build 4

- The buffer forecast uses a smoothed drain rate. Targets move in steps within the selected profile. Manual settings take priority. On unmetered Wi-Fi, preload waits at most 30 seconds or 8 seconds without meaningful progress. The player decides how much to load.

## 2.4 · Build 3

- Optional Wi-Fi learning stores one local pressure score per profile without addresses, network names, timestamps or video details. New observations reduce the weight of older ones. Reset clears scores and switching it off also stops collection. Fully buffered video no longer triggers low speed or short buffer warnings.

## 2.4 · Build 2

- When the entire remainder of a video is buffered, Kadr clears the adaptive bitrate cap and stops predicting a stall as the buffer drains.
- In the main tabs, scroll down to hide the header and up to bring it back.
- Choose Default, Winter or New Year in Settings → Appearance. New Year lights stay still during playback and with Reduce Motion enabled.

## 2.4 · Build 1

- Hiding additional sites now hides saved entries too, preserving their addresses and settings. Confirming Show additional sites also restores removed suggestions. Use Restore default list to bring back regular suggestions.
- iOS player diagnostics now show startup, preloading, waiting and recovery times. Wait per hour appears after one minute of played video. Measurements are approximate and cover the current session.

## 2.3 · Build 6

- The version now reads 2.3.6. The header spans the full screen width and the tour is available at the top of Settings during playback.
- Choose your language, Wi-Fi profile and video source on first launch. The tour is optional.
- Refreshed the library, sources, traffic and settings screens. The library includes an offline coastal illustration.
- Tap + next to the library heading to choose a new source when your library has videos.

## 2.3 · Build 5

- Late progress reports from a previous episode no longer overwrite the next episode's position.
- The native player respects rewinds to the beginning and retains available MP4 options when the panel reconnects.
- The initial seek has its own timeout when loading is slow.
- An unreadable traffic file no longer blocks settings and library saves.

## 2.3 · Build 4

- Date and number formatting follows the language selected in Kadr.
- Kadr checks website, home page and video addresses before saving them. You can play video links with temporary query parameters without adding them to the library.
- If individual entries fail validation, you can still browse the rest of your library. Saving pauses to protect the original data.
- The panel ignores incomplete network and playback reports.

## 2.3 · Build 3

- Kadr writes settings, library changes and playback progress on a background queue. If storage is temporarily unavailable, the latest changes stay in memory until the next attempt.
- The Automatic label fits on one line in the watched threshold controls.
- The README now links directly to the latest release. New guides cover installation, network settings, and contributing.

## 2.3 · Build 2

- The player handles startup, seeking and playback errors independently. If the control panel restarts, Kadr reconnects to the current video and restores the quality options.
- With history enabled, Kadr saves progress for bookmarked videos playing in the background or in Picture in Picture.
- Website players receive seek and buffering commands in order.
- Each tab has its own winter illustration. Back to video now fits on narrow screens. Snow stops when you return to the video or enable Reduce Motion.

## 2.3 · Build 1

- The new winter header features snowy evergreens, a crescent moon and a holiday star. Turn off Winter theme in Settings to restore the original colors.
- Kadr keeps a protected copy of the library on your iPhone. If the main file is damaged, Kadr tries to recover your lists from the copy. If neither file can be read, saving is paused.
- Playback progress is still saved locally. When optional backup is enabled, Kadr updates progress in Keychain less often.

## 2.2 · Build 3

- Landscape exit and lock icons keep auto-hide and lose their backgrounds. After a gesture seek of at least five seconds, you have six seconds to undo it.
- Player settings let you choose whether to ask before resuming from the library, how far to rewind and when to mark a video watched.
- Wi-Fi profiles offer 15, 30, 60 or 90 seconds of initial buffering. Tap Play now to skip the wait. Waiting is limited to 30 seconds after the video becomes ready. Metered and data-saving modes skip preloading.
- Additional websites appear after confirmation in Sources. Enable iOS password hints per saved domain, tap a login field and choose a saved password. Availability depends on the form and iPhone settings.
- Traffic shows up to 90 days of samples, custom dates and comparisons with the preceding period of equal length. The month-end estimate uses available device measurements.

## 2.2 · Build 2

Fixed a crash when opening the native player with gesture controls.

## 2.2 · Build 1

- Swipe up or down on the left to adjust brightness or on the right to change video volume.
- Drag horizontally to preview a time and release to seek. Hold either side of the video to play at 2×.
- Spread two fingers to fill the screen. Pinch to fit the entire frame again.
- In landscape, tap the video to bring back the exit and lock buttons. When locked, tap the video to reveal Unlock.

## 2.1 · Build 3

- Tap a visible pause or exit button once. Double-tap either side of the video to skip.
- Choose a temporary session for each website in the source editor. Changing the mode closes that site’s open page.
- If your iPhone is locked, Kadr retries saving playback progress after unlock while the app remains in memory.

## 2.1 · Build 2

[Library](../preview/en/library.png) · [Saved websites](../preview/en/sites.png) · [Edit a source](../preview/en/source-edit.png)

- On a public film page, open Settings → Watch later to save it before playback. Favorites and Watch later stay available with automatic history off.
- Search by title or domain, sort by title or last viewed and filter by known media type. Open the menu beside an entry to rename it, mark it watched or reset progress. Episodes with explicit identifiers on the same page are grouped and retain individual positions.
- Website artwork is off by default. Enable it in Settings to load compatible images on unmetered Wi-Fi. Metered access requires a separate choice. Initials appear when no image is available.
- Use the sliders beside a saved website to change its name, domain, home page or order. Pin a site or select it as primary for automatic opening. Changing its domain keeps existing library links on their original site. Check domain runs only on request.

## 2.1 · Build 1

[Player controls](../preview/en/player-tools.png) · [Data alerts](../preview/en/usage.png)

- In Settings → Player controls, pick a double-tap skip interval (5, 10, 15 or 30 seconds) or turn it off. Tap twice in the middle band along either edge of a seekable video. The iOS player remembers speed and preferred HLS height. Reset both from this screen.
- During native playback you can lock touches or set a sleep timer for 1–1440 minutes or the end of the item. A timed stop counts down during pauses. The time to finish uses playback speed. The lock leaves system controls outside the app available. Website players provide their own controls.
- Diagnostics estimates traffic per hour and to the end from the current variant. Data alerts use observed player bytes and visible web loads only. Set separate limits in MB by session, local calendar day or month on Wi-Fi and cellular. Alerts default to off. Choose a notification, pause or confirmation at 50%, 80% and 100%. Resume web playback manually. Pausing may leave buffered transfers running.
- Adaptive Wi-Fi buffering reacts to declining reserves, playback speed and stalls. A manual 10–90 second target is available. Low Data Mode and metered networks retain priority.
