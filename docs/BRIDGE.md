# Panel protocol v2

[Русский](BRIDGE.ru.md)

[Bridge.json](../App/Bridge.json) defines 52 commands and 45 events. Run `node tools/contract.js --write` after edits and commit both generated files. The bundler verifies the native schema and dispatch list before embedding the same schema in the panel.

## Messages

Each JSON object contains `v` (2), `panel` (uppercase UUID), `seq` (positive safe integer increasing independently in each direction), `fence` (clear counter starting at zero), `value` and exactly one of `op` for commands or `type` for events. Events in `bindings.site` also require the active `webSession` and `documentID`. The dictionary and JSON string transports carry the same object.

The optional `variants.selectedHeight` reports a limit already applied by the host for this player. Zero means Auto. Require multiple distinct available heights and validate any nonzero selection against them. Save the preference without echoing a command. Only `streamSample.height` describes the observed picture.

The stream-bound `controlsQuality` event opens the existing file picker for distinct validated alternatives from the same site. Only an explicit selection requests a new stream at the last known position. No URL is carried by this event.

Records are closed. A leading `?` marks an optional key. Null requires an explicit null rule. Strings use UTF-16 lengths. Numeric and list bounds are inclusive. Integers must be safe, numbers finite and booleans distinct. `match` covers the entire string. `enum` lists literal values and `one` lists alternatives.

The host sends `hello` at sequence 1 with a fresh UUID and unique supported capabilities including `core`. The panel echoes them once in `ready` at sequence 1. It waits for `stores`, optional `streamRecovered` and archive data, then `init`. Installation and path reports follow. Opaque snapshot strings retain the empty string sentinel. Settings and backup allow 64000 units each, library 1000000, traffic 512000 and updates 48000. A malformed handshake cannot initialize storage.

## Optional app traffic (v1)

The capability registry is not a host offer. iOS advertises only `offers.ios`; Android currently advertises only `core` and `playback`. Neither offers `appTrafficV1` or measures app traffic in this build. The `counters` event is unchanged: its raw interface counters are modulo 2³² and may include other apps.

A future host that negotiates `appTrafficV1` can send the separate `appTraffic` event after initialization. `{"status":"available","epoch":1,"rxBytes":{"hi":0,"lo":0},"txBytes":{"hi":1,"lo":0}}` reports zero received and 4 GiB sent. These are cumulative byte totals for the app UID across all interfaces, not a route, playback delta or device total. Each word is an unsigned 32-bit JSON integer: value = hi × 2³² + lo. Use exact integer arithmetic, not a JavaScript Number for the combined value.

`{"status":"unsupported"}` means the host cannot supply this measurement. `{"status":"unavailable"}` means no valid sample is available now. Neither carries totals or an epoch; neither means zero. Compare adjacent available samples only within the same panel, clear fence and positive producer epoch. Start a new baseline after a gap, reset, regression or changed epoch; do not apply the legacy wrap rule. A host must advance its epoch when it knows the counter source or continuity has changed.

## Authority and replies

Each rule declares its capability. Web, local media, playback, tracks, rate, quality, picture in picture, backup, updates, artwork, probes and haptics are independently advertised. The host checks phase and permission again before effects. Controls require the bundled main frame. Site sensors use a separate isolated channel. Only scoped HTTPS fields can request network operations. Local media uses registry UUIDs. Presence reports carry counts or flags only. Never send credentials or local paths.

`replies` maps requests to result events by ID and path epoch where present. Resume also checks the previous ID and token. Other commands need no generic reply. A new clear fence invalidates earlier messages. Site sessions, network paths, policy epochs, player generations and track revisions remain independent. The panel returns local rejection codes from `errors` for invalid packets, unsupported features or stale state. Native validation discards invalid commands silently. Valid requests denied by policy retain their operation-specific results.

## Lifecycle and limits

Only the internal handshake can send before `init`. The panel becomes active before dispatching that event. A clear completion waits for the replacement document to negotiate if its predecessor was terminated. Probe results must match host, ID and original path epoch. A network cancellation may arrive before the next path report. That report retires the old probe. A lower policy revision on the same path is stale.

An additional `also` capability is mandatory. The `ifPresent` map requires its named capability whenever the corresponding field exists. Recovery requires playback. Local recovery and local play require both playback and local media. Ineligible optional media URLs are omitted or empty at the sensor, while the episode and playback measurements remain available. The host reports `officialInstall` from its expected application identifier. This flag cannot authenticate a signing certificate. The original identifier stays on the host.

Ordinary `stop` and `pauseUsage` target a player `id` or a document by `webSession` and `documentID`. Capture `channel.owner()` at intent time. An explicit exit uses `channel.closeTarget()`. Its web form `{webSession, closeViewing:true}` spans navigations within that session. A pending resume cancellation carries `previousID`, `id`, `resumeToken` and `pathEpoch`. The host checks the issued handoff ticket or the successor's exact originating request, including if the successor is parked again. There is no empty global stop.

After a command in `bindings.transitions`, the host reports `ownership` with the command sequence `requestSeq` and actual `owner` (player, document or empty record). The panel tracks the requested state, outstanding sequence and `state().confirmed` separately. Older replies cannot replace a newer choice. A viewing close during replacement waits for the correlated ownership report. If the latest replacement leaves a different known prior owner mounted, the panel sends a scoped stop for that owner: the UI has already left the previous viewing. Accepted replacements and unknown or newer viewers are not stopped by this reconciliation. Recovery also needs `resumeDecision`. In `tests/lifecycle.json`, `intent` denotes a local rejection with no transmission. The `wireOnly` injections exercise native ingress and replay checks. Ingress consumes the sequence before checking ownership.

After a provisional navigation fails, WebKit republishes the retained page and finish with a fresh document number only after verifying the previous isolated-world marker. Child frames are checked on every message. Same-document SPA restoration still requires the exact page, frame and episode.

Use `channel.hasCapability(name)` or the immutable `channel.state()` after negotiation. The `hello` value includes `formats` exactly when offering `localMedia` (unique mp4 and/or mov) and `releaseSuffix` exactly when offering `updates`. The host chooses the file suffix and builds the permitted link from the validated tag. The `error` event requires `reason` (closed, timeout, dns, offline, tls, other) with optional diagnostic code. The supported BCP-47 tags for `lang` are ru and en. Stored language preferences are unchanged. Omitted `errors` or `drops` mean unknown. Numeric v1 traffic rows retain their layout with an optional `missing` map keyed by hour and network, using bits 1 and 2 respectively.

DOM-free modules are `addresses.js`, `adaptive.js`, `core.js`, `accounting.js` and `protocol.js`. Inject the clock and persistence callbacks. Run `node tests/core.js`. The JS channel and simulator packet guards exercise startup, player replacement and clear using `tests/lifecycle.json`. B3 compatibility covers persisted data. Host and panel must upgrade to v2 together.

For an authorized page whose address cannot be shared, `page`, `finish` and `sample.url` carry `{"resumable":false}`. The panel clears the previous identity. Measurements and manual commands remain available. The marker cannot create history, a bookmark or a restore ticket. Ordinary permitted queries retain their exact identity.

In `streamSample`, access-log `bytes`, `stalls`, `rate` and `peak` may be `null`. Zero is a reported value, not a placeholder. Incomplete cumulative counts are unavailable; bitrate values from an earlier policy epoch are withheld until a new transfer. The optional `targetSeconds` is the remote item's sampled `preferredForwardBufferDuration`, including any active preload. Zero means AVPlayer chooses the duration, not a measured zero-second buffer. Diagnostic exports use this sampled value; they do not infer it from panel preferences. An older host without this field, local media and web playback have no reported target.

## Verification

Run `node tools/contract.js`, `node tests/contract.js` and, after resource staging, `node tests/bridge-panel.js`. Repeat the last test with `--webkit`. The standard simulator runs the shared value vectors. The browser hosts are doubles. Partial UI fixtures use a separate domain adapter. Legacy hosts cannot negotiate v2. [Migration checks](../tests/STABILIZATION.md) load historic panels with their original message format and transfer data to the current panel.
