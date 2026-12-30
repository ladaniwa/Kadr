# Network and playback

## Returning to the app (2.8.10–2.9.2)

Kadr rechecks saved permission for the same viewing context. That preference alone cannot start video or authorize background transfers. Expiry, revocation or inaccessible protected data block this grant. The site or WebKit may reload the page, discard the buffer or require sign-in again. On iPhone, the repeat LTE consent dialog after a background-to-foreground transition remains a known issue.

## Local playback and network permission in 2.7.3

Imported MP4/MOV can play without a network or metered permission. For viewing from a website or remote player, use Mobile data for viewing: Ask each time, one hour, 24 hours, or until revoked. Auxiliary network requests still have separate rules. On iPhone 14 Pro, active website playback continued through Wi-Fi ↔ LTE; paused website video may still prompt again and reload if the app is backgrounded during a Wi-Fi-to-LTE transition. This known recovery limitation and persistent website sign-in remain unresolved.

## Changing networks in 2.6.5

When iOS reports a metered connection, Kadr stops the current transport before requesting consent. You can allow this connection, wait for Wi-Fi or cancel recovery. Consent expires on a disconnect or a change of network type. iOS delivers path changes asynchronously. Already issued requests and bytes in flight can overlap a transition.

The iOS player keeps one temporary in-memory position. After consent, or on return to Wi-Fi, Kadr checks the source and the seekable interval before resuming supported on-demand video. A player created with cellular permission must be rebuilt to remove that permission. The old buffer and per-item track choices can be lost. Live streams, expired links, changed durations and unavailable positions may require reopening manually.

For websites, the latest position can be used even with history disabled. Automatic seeking requires the same public page, matching episode or identified movie, similar duration and one identifiable video in the main frame. A paused page requires a user gesture for playback after recovery. Kadr never forces play. Embedded players, login redirects, temporary browsing sessions and sites without seekable video can require manual recovery. Closing the session discards the temporary position.

During a short Wi-Fi outage Kadr keeps a player that already blocks metered access and keeps the current Wi-Fi page. Pending website commands expire when the path changes. The page or player may still lose its buffer or report an error. A player with metered permission is closed on disconnect or revocation.

For a rebuild, the player controls and automatic Picture in Picture remain unavailable until the position is verified. A seek requested in Kadr can supply the pending destination. While dragging the system AVKit scrubber, only the position exposed by AVPlayer is available. A stale request or an unsuccessful seek requires a manual retry. Recovery snapshots are valid for up to two minutes. Website playback speed is restored only when available between 0.5× and 2×, without requesting playback.

## Native playback measurements in 2.6.4

In Diagnostics, first-frame readiness and the first playing status are measured from the session request. Either can precede motion. Active time to first advance ends at the first plausible increase in media time between samples. It includes startup wait, the stationary intervals before that advance. Audio alone can advance the clock. Neither signal proves a frame appeared on screen.

Samples are about a second apart. A wait up to the pause sample counts, then accounting stops until playback resumes. Initial seeking, preload, pauses, inactive scenes, detected jumps and gaps over four seconds are excluded from active startup time. The first usable position supplies the baseline. Short waits, small unannounced seeks and movement within one sample can be ambiguous. Subsequent waits and wait per hour are separate from startup. Website players retain their own measurements.

## Diagnostics in 2.5.7

Open Diagnostics from the toolbar. Read the current state and possible cause, then open connection settings and go back to the chart. After 4.2 seconds without player data, the next expiry check clears the chart. A gap of 6.5 seconds or longer between interface readings requires a fresh valid pair before showing a rate. A dash does not mean zero usage.

Pick a period and connection in Traffic. Device, player and page observations overlap. Do not add them together. Alerts use local estimates and can differ from your carrier bill.

Wi-Fi profiles, including ADSL, adjust the buffer target. AVPlayer controls actual buffering. Preloading can absorb short drops. Sustained throughput below the stream bitrate calls for a lower bitrate.

Interface counters include other traffic on the phone. AVPlayer reports available measurements for native playback. The web view can see only exposed resource sizes. Adding these measurements can double count traffic.

On unmetered Wi-Fi you can enable local profile scores. Reset them in Wi-Fi settings or turn learning off to delete them. Scores affect only the initial target. A manual buffer takes priority. Selecting a resolution disables the adaptive bitrate cap while data-saving limits remain in effect. Returning to higher quality after a sustained refill can increase data use.

[Русский](NETWORK.ru.md)
