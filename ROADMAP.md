# Kadr roadmap

[Русский](ROADMAP.ru.md) · [Changelog](docs/CHANGELOG.md) · [Download the latest release](https://github.com/ladaniwa/Kadr/releases/latest)

**[2.4.2](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.2) is available now.** The goal for 2.4 is to reduce the time viewers spend waiting for video to load on unstable connections while preserving picture quality, quick startup and control over data usage.

## Available now

| Version | What changed |
| --- | --- |
| [2.3.6](https://github.com/ladaniwa/Kadr/releases/tag/v2.3-build.6) | Refreshed the library and added an optional tour for choosing a language, Wi-Fi profile and video source. |
| [2.4.1](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.1) | Fixed hiding and restoring additional sites. The iOS player now reports startup, waiting and recovery times in diagnostics. |
| [2.4.2](https://github.com/ladaniwa/Kadr/releases/tag/v2.4-build.2) | Moved adaptive playback decisions into a standalone module. Fixed false warnings when the rest of a video is already buffered. The header hides as you scroll, and Settings offers three themes. |

## Next in 2.4

**2.4.3** is next. Testing on iPhone may change the order of later work.

| Build | What we plan to test and improve |
| --- | --- |
| **2.4.3 · Connection history** | Test whether summaries of past sessions help choose how much video to buffer at startup. We plan to keep summaries on the device, without network names, IP addresses or video URLs. Viewers will be able to disable and clear this history. |
| **2.4.4 · Buffering** | Detect the risk of an interruption earlier by tracking how quickly the buffer drains. Test automatic preloading on slow connections while keeping manual controls and the option to start sooner. |
| **2.4.5 · Quality and recovery** | Reduce frequent quality changes when bandwidth fluctuates. Test resuming at the same position after an outage and eliminate redundant downloads caused by Kadr. |
| **2.4.6 · Diagnostics** | Explain likely causes of interruptions and why the player limited quality. Keep detailed measurements available separately. |
| **2.4.7 · Stability** | Compare playback with 2.3.6. Check long sessions, network changes, Picture in Picture, screen locking and library preservation during upgrades. |

We also plan to give each of the four tabs its own New Year illustration, as in the Winter theme. This change has no assigned build yet.

## How we’ll measure progress

Our main measure is **seconds spent waiting for playback to resume per hour of video played**. We track manual pauses and seeks separately. We’ll also compare time to first frame including preloading, picture quality, player data usage and battery use.

We’ll repeat tests on the same iPhone with the same videos and cache conditions across stable Wi-Fi, slow ADSL, bandwidth drops and brief outages. We’ll report simulations and device measurements separately.

The source matters. If a video has only one quality level and the connection stays slower than its bitrate, the buffer will eventually run out. Websites control playback in their own players. [More about networks and playback](docs/NETWORK.md).

## Beyond 2.4

We’re considering library improvements, broader source compatibility and sharing playback logic with a future Android app. There is no Android release date yet. A movie catalog and media server are outside the scope of 2.x.
