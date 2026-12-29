# Network and playback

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
