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

## Verification

Run `node tools/contract.js`, `node tests/contract.js` and, after resource staging, `node tests/bridge-panel.js`. Repeat the last test with `--webkit`. The standard simulator runs the shared value vectors. The browser hosts are doubles. Partial UI fixtures use a separate domain adapter. Legacy hosts cannot negotiate v1. [Migration checks](../tests/STABILIZATION.md) load historic panels with their original message format and transfer data to the current panel.
