# Kadr roadmap

[Русский](ROADMAP.ru.md) · [Changelog](docs/CHANGELOG.md) · [Download the latest release](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.9)

**2.9.10** is the latest published iOS IPA; Android remains a source-only foundation. 2.8.1–2.8.9 remain available as historical builds. [Builds on GitHub](https://github.com/ladaniwa/Kadr/releases).

## Available now

| Version | What changed |
| --- | --- |
| [2.3.6](https://github.com/ladaniwa/Kadr/releases/tag/v2.3-build.6) | Refreshed the library and added an optional tour for choosing a language, Wi-Fi profile and video source. |
| [2.4.1](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.1) | Fixed hiding and restoring additional sites. The iOS player now reports startup, waiting and recovery times in diagnostics. |
| [2.4.2](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.2) | Moved adaptive playback decisions into a standalone module. Fixed false warnings when the rest of a video is already buffered. The header hides as you scroll, and Settings offers three themes. |
| [2.4.3](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.3) | Optional on-device Wi-Fi learning and corrected warnings for fully buffered video. |
| [2.4.4](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.4) | Buffer depletion forecasts, bounded preloading and stepwise buffer targets. |
| [2.4.5](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.5) | Asymmetric quality adaptation and safer recovery after network changes. |
| [2.4.6](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.6) | Playback explanations, startup and recovery details, and less redundant UI work. |
| [2.4.7](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.7) | Stabilized Wi-Fi learning, recovery and migration; Windows and macOS CI, including iOS Simulator, passed. |
| [2.5.1](https://github.com/ladaniwa/Kadr/releases/tag/v2.5-build.1) | Visual foundation and four New Year scenes. |
| [2.5.2](https://github.com/ladaniwa/Kadr/releases/tag/v2.5-build.2) | Navigation, onboarding, header fix, chart and Wi-Fi learning fixes. |
| [2.5.3](https://github.com/ladaniwa/Kadr/releases/tag/v2.5-build.3) | Compact library, search, filters and episode presentation. |
| [2.5.4](https://github.com/ladaniwa/Kadr/releases/tag/v2.5-build.4) | Faster source launch, site and direct video paths, session and network status. |
| [2.5.5](https://github.com/ladaniwa/Kadr/releases/tag/v2.5-build.5) | Improved iOS player controls and diagnostics; private Windows/macOS CI including iOS Simulator passed. |
| [2.5.6](https://github.com/ladaniwa/Kadr/releases/tag/v2.5-build.6) | Grouped settings, clearer diagnostics and separate traffic observations. |
| [2.5.7](https://github.com/ladaniwa/Kadr/releases/tag/v2.5-build.7) | Themes, one-handed controls, fresh measurements and Classic source installation. |
| [2.6.7](https://github.com/ladaniwa/Kadr/releases/tag/v2.6-build.7) | Experimental Lens controls over AVPlayer, audio and subtitle choices for compatible streams, playback diagnostics, additional offline themes and revised network consent. |
| [2.7.3](https://github.com/ladaniwa/Kadr/releases/tag/v2.7-build.3) | Local MP4/MOV library, Lens controls and track choices, mobile playback consent, new seasonal illustrations. Track labels and paused-background network recovery still have known limits. |
| [2.8.10](https://github.com/ladaniwa/Kadr/releases/tag/v2.8-build.10) | Independent storage, network and player modules, optimized statistics, compact track menu, appearance options and startup fix. |
| [2.9.1](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.1) | Official Apple SDK IPA, binary provenance and migration checks. |
| [2.9.2](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.2) | Extracted storage, network, site session, archive and player surface lifecycles. |
| [2.9.3](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.3) | Versioned bridge, capabilities and strict command/event validation. |
| [2.9.4](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.4) | Platform-neutral shared logic, bridge lifecycle and host capability tests. |
| [2.9.5](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.5) | Native Android foundation, source only. |
| [2.9.6](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.6) | Network recovery, diagnostic updates, Android instrumentation and paired iPhone checks. |
| [2.9.7](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.7) | Preferences and diagnostic export, credits, native Android local media and autofill continuity. |
| [2.9.8](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.8) | Lens quality limits, settings transfer, rotation and network consent. |
| [2.9.9](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.9) | Regression checks, panel timers, PiP and Android audio focus. |
| [2.9.10](https://github.com/ladaniwa/Kadr/releases/tag/v2.9-build.10) | SDK-only iOS builds, common source catalogue, counter continuity and mandatory native Android tests. |

## 2.4 results

The five later builds passed 158 local automated checks. The target of 30% less waiting was not demonstrated in comparable synthetic scenarios; real-device measurements on slow and unstable networks remain necessary. Simulator results are not physical-device results.

## How we’ll measure progress

Our main measure is **seconds spent waiting for playback to resume per hour of video played**. We track manual pauses and seeks separately. We’ll also compare time to first frame including preloading, picture quality, player data usage and battery use.

We’ll repeat tests on the same iPhone with the same videos and cache conditions across stable Wi-Fi, slow ADSL, bandwidth drops and brief outages. We’ll report simulations and device measurements separately.

The source matters. If a video has only one quality level and the connection stays slower than its bitrate, the buffer will eventually run out. Websites control playback in their own players. [More about networks and playback](docs/NETWORK.md).

## 2.9 release history

- **2.8.10 (published)** separates storage, network permission and playback sessions into modules. Statistics, track selection and appearance have changed. Paired iPhone measurements and network transitions after a pause remain open.
- **2.9.1 (published):** official Apple SDK, ABI and provenance.
- **2.9.2 (published):** dedicated storage, network, website, archive and player surface modules.
- **2.9.3 (published):** versioned bridge protocol, validated events and negotiated host capabilities.
- **2.9.4 (published):** shared platform-neutral logic, lifecycle and ownership contract tests.
- **2.9.5 (source published):** native Android foundation with Kotlin, Material 3 and Media3; private APK, verified launch and playback. At the time of 2.9.5, full official emulator checks were pending.
- **2.9.6 (published):** network recovery and diagnostic updates; 3/3 Android instrumentation checks; paired iPhone measurements did not establish a general speedup.
- **2.9.7 (published):** preferences import/export, sanitized diagnostic export, credits, native Android local video and autofill continuity.
- **2.9.8 (published)** adds Lens resolution limits, keeps the whole frame visible on rotation and clarifies settings transfer and network consent.
- **2.9.9 (published)** focuses on regression checks, idle panel activity, Picture in Picture restoration and Android audio focus.
- **2.9.10 (published):** SDK-only native iOS builds, built-in source consistency, interface-counter handling and stricter Android/media fixture checks. [Validation record](tests/B10-CANDIDATE.md).

### 2.9 outcome and remaining validation

The published 2.9.8–2.9.10 IPAs were built with the official Apple SDK. [CI #65](https://github.com/ladaniwa/Kadr/actions/runs/53131994304) passed all jobs, including six Android API 35 instrumentation tests. Tested on iPhone 14 Pro; sign-in after a cold launch still fails on some sites and local audio titles may be limited to the language. Further iOS 16/current iOS, VoiceOver, large text, fresh-install and Wi-Fi/cellular pause-transition tests remain. Further Cinema refactoring and a decision about the separate Lens and system AVKit control surfaces remain open.

### Toward 3.0

Android remains an offline foundation. Test local file access, interruptions and recovery on Android 13, a low-memory phone and a current emulator. Extend native instrumentation to the production Android feature set and verify release signing and R8 before distribution. Improve deterministic local audio-track labels without inventing studio names. Shared panel coverage, persistent storage and network permissions still need work. There is no Android release date. A movie catalog and media server are outside the scope of 2.x.
