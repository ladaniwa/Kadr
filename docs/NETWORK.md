# Network and playback

## Diagnostics in 2.5.7

Open Diagnostics from the toolbar. Read the current state and possible cause, then open connection settings and go back to the chart. After 4.2 seconds without player data, the next expiry check clears the chart. A gap of 6.5 seconds or longer between interface readings requires a fresh valid pair before showing a rate. A dash does not mean zero usage.

Pick a period and connection in Traffic. Device, player and page observations overlap. Do not add them together. Alerts use local estimates and can differ from your carrier bill.

Wi-Fi profiles, including ADSL, adjust the buffer target. AVPlayer controls actual buffering. Preloading can absorb short drops. Sustained throughput below the stream bitrate calls for a lower bitrate.

Interface counters include other traffic on the phone. AVPlayer reports available measurements for native playback. The web view can see only exposed resource sizes. Adding these measurements can double count traffic.

On unmetered Wi-Fi you can enable local profile scores. Reset them in Wi-Fi settings or turn learning off to delete them. Scores affect only the initial target. A manual buffer takes priority. Selecting a resolution disables the adaptive bitrate cap while data-saving limits remain in effect. Returning to higher quality after a sustained refill can increase data use.

[Русский](NETWORK.ru.md)
