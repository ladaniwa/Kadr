# Panel protocol v1

[Русский](BRIDGE.ru.md)

[Bridge.json](../App/Bridge.json) defines 50 commands and 40 events. Run `node tools/contract.js --write` after edits and commit both generated files. The bundler verifies the native schema and dispatch list before embedding the same schema in the panel.

## Messages

Each JSON object contains `v` (1), `panel` (uppercase UUID), `seq` (positive safe integer increasing independently in each direction), `fence` (clear counter starting at zero), `value` and exactly one of `op` for commands or `type` for events. Events in `bindings.site` also require the active `webSession`. The dictionary and JSON string transports carry the same object.

Records are closed. A leading `?` marks an optional key. Null requires an explicit null rule. Strings use UTF-16 lengths. Numeric and list bounds are inclusive. Integers must be safe, numbers finite and booleans distinct. `match` covers the entire string. `enum` lists literal values and `one` lists alternatives.

The host sends `hello` at sequence 1 with a fresh UUID and unique supported capabilities including `core`. The panel echoes them once in `ready` at sequence 1. It waits for `stores`, optional `streamRecovered` and archive data, then `init`. Installation and path reports follow. Opaque snapshot strings retain the empty string sentinel. Settings and backup allow 64000 units each, library 1000000, traffic 512000 and updates 48000. A malformed handshake cannot initialize storage.

## Authority and replies

Each rule declares its capability. Web, local media, playback, tracks, rate, quality, picture in picture, backup, updates, artwork, probes and haptics are independently advertised. The host checks phase and permission again before effects. Controls require the bundled main frame. Site sensors use a separate isolated channel. Only scoped HTTPS fields can request network operations. Local media uses registry UUIDs. Presence reports carry counts or flags only. Never send credentials or local paths.

`replies` maps requests to result events by ID and path epoch where present. Resume also checks the previous ID and token. Other commands need no generic reply. A new clear fence invalidates earlier messages. Site sessions, network paths, policy epochs, player generations and track revisions remain independent. The panel returns local rejection codes from `errors` for invalid packets, unsupported features or stale state. Native validation discards invalid commands silently. Valid requests denied by policy retain their operation-specific results.

## Lifecycle and limits

Only the internal handshake can send before `init`. The panel becomes active before dispatching that event. A clear completion waits for the replacement document to negotiate if its predecessor was terminated. Probe results must match host, ID and original path epoch. A network cancellation may arrive before the next path report. That report retires the old probe. A lower policy revision on the same path is stale.

An additional `also` capability is mandatory. The `ifPresent` map requires its named capability whenever the corresponding field exists. Recovery requires playback. Local recovery and local play require both playback and local media. Ineligible optional media URLs are omitted or empty at the sensor, while the episode and playback measurements remain available. The host reports `officialInstall` from its expected application identifier. This flag cannot authenticate a signing certificate. The original identifier stays on the host.

`stop {}` cancels the current session globally. Unticketed `pauseUsage {}` pauses the current presentation, including web media. Both are ordered within a panel and clear fence, but a delayed call created after a switch can affect the new item. Ticketed pauses check the player ID and ticket. A web session can also span several top-level navigations. Its ID alone cannot distinguish all delayed callbacks from an earlier document in the same view.

For an authorized page whose address cannot be shared, `page`, `finish` and `sample.url` carry `{"resumable":false}`. The panel clears the previous identity. Measurements and manual commands remain available. The marker cannot create history, a bookmark or a restore ticket. Ordinary permitted queries retain their exact identity.

## Verification

Run `node tools/contract.js`, `node tests/contract.js` and, after resource staging, `node tests/bridge-panel.js`. Repeat the last test with `--webkit`. The standard simulator runs the shared value vectors. The browser hosts are doubles. Partial UI fixtures use a separate domain adapter. Legacy hosts cannot negotiate v1. [Migration checks](../tests/STABILIZATION.md) load historic panels with their original message format and transfer data to the current panel.
