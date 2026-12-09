# Browser multiplayer

The iOS and Android apps use the same room protocol. Native guest credentials persist in app storage across process restarts; browser credentials stay in session storage so separate tabs can take separate seats. Reopening a native app and joining the same room code recovers the guest's reserved seat while its host remains online. Host process restarts still end the online room.

Serve the project over HTTPS or from localhost. Players can create and join rooms with the same build of the site. One browser hosts the lobby and game. Each remote browser connects directly to that host with a reliable, ordered WebRTC data channel. A room supports eight players, including the host.

The application loads the vendored PeerJS 1.5.5 browser distribution when someone opens a room. PeerJS Cloud handles signaling and Google STUN helps peers discover a direct route. Optional Cloudflare Realtime TURN relays encrypted WebRTC traffic when a direct route is unavailable. A small Worker issues temporary credentials; it never receives game state or moves. Until a credential endpoint is configured, rooms use STUN only. [PeerJS FAQ](https://peerjs.com/client/faq)

The host must keep the game open. A guest can rejoin with the same code in the original browser tab, including after a reload, as long as the host still has the room open. Guest seats are reserved for that room's lifetime and the host assigns the same seat using the tab's session token. Clearing session storage or joining from a fresh tab gives the visitor a new token. A host reload ends the room.

## Transport contract

- `await room.host(name)` and `await room.join(code, name)` resolve with `{ players, code, selfIndex, isHost }`. They reject with a readable setup error. A new attempt closes any current room on that instance.
- `room.peers` contains a copy of the roster, including the local player and any reserved seats. Each record has `{ name, index, connected }`. The host has index `0`.
- Listen for `lobby` on hosts and guests to receive up-to-date rosters. Call `room.lock()` on the host when a game begins to reserve the current line-up. Guests with existing seats can still rejoin.
- `room.sendAction(action)` accepts JSON-compatible objects with a string `type`. The host receives a local or remote `action` event with `{ action, playerIndex }`. The transport assigns `playerIndex` using the connection's seat. The game must validate action fields, turn order and permissions against its authoritative state.
- `room.broadcast(index => playerView(index), playerIndex = null)` sends each connected guest a fresh view for their seat. With no target, it also emits the host's own `state` event locally. Supplying a seat sends only to that player; rejected or stale moves use this to refresh their sender without resending the whole room. The game supplies the view and should include only data the corresponding player is allowed to see. Broadcast a fresh view when a guest reconnects.
- Runtime signaling warnings emit `error` with a string. Host connection loss emits `disconnect` on the guest with `{ code, message }`. `room.close()` releases local resources. A guest closing causes a lobby update for everyone still in the room.

Room codes have four characters drawn from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, excluding ambiguous letters and digits. Hosting automatically tries a fresh random code when PeerJS reports that a code is already taken, up to ten attempts in total. Failed attempts release their peers; other connection failures are reported without retrying. Names are capped at 24 Unicode code points. Guest packets are bounded to 4 KiB, state packets to 48 KiB, and action floods cause the sender's connection to close. Only the host keeps the full game state. This model assumes players trust the person hosting the game.

## Cloudflare TURN setup

The Worker source and deployment configuration live in `workers/turn/`. GitHub Pages continues serving the game; no DNS or website hosting migration is needed. The Worker requires Cloudflare account access and a Realtime TURN key. See Cloudflare's [credential API](https://developers.cloudflare.com/realtime/turn/generate-credentials/) and [TURN pricing](https://developers.cloudflare.com/realtime/turn/faq/).

1. Run `npm run turn:login`, then `npm run turn:deploy`. The first deployment is safe without secrets: credential requests return 503 until setup is complete.
2. In the Cloudflare dashboard, open **Realtime → TURN Server** and create a key. Enter its ID and secret through Wrangler's terminal prompts:

   ```sh
   npx --yes wrangler@4.171.0 secret put TURN_KEY_ID --config workers/turn/wrangler.jsonc
   npx --yes wrangler@4.171.0 secret put TURN_KEY_API_TOKEN --config workers/turn/wrangler.jsonc
   ```

   Do not put the permanent key in a browser file, GitHub Pages variable, source control, or chat. `.dev.vars` files are ignored by Git. For local Worker development, place those two values in `workers/turn/.dev.vars` and run `npm run turn:dev`.
3. Set the public `TURN_CREDENTIALS_URL` in `js/network-config.js` to the deployed Worker URL followed by `/turn-credentials`. The game then works with TURN in local development and subsequent static builds. Alternatively, override the URL for a build with `GACHAPAN_TURN_URL`; GitHub Actions reads the repository variable of that name. This variable contains only the public endpoint, never a credential.
4. Build and deploy the static site through the existing Pages workflow. Open the same build on two browsers, host a room, and join. To prove the relay works rather than accepting a successful direct connection, add `?relay=1` to **both** browsers' URLs before hosting/joining. This uses WebRTC's relay-only policy and fails clearly if TURN is unavailable. Remove the parameter for normal play. Confirm that moves, private views, and a guest reload/rejoin all work.

The browser fetches credentials once per host/join attempt, reusing them across room-code collision retries. Requests time out after five seconds; failures fall back to STUN with a visible warning. A canceled attempt cannot open a late peer. Credentials are held in memory and are not written to browser saves or storage. They expire after 60 minutes. Cloudflare stops billing an expired credential and disconnects its active relay allocation shortly afterward; expiry affects existing relayed connections as well as new connections. Credentials are not automatically renewed, so recreate the room for relay sessions beyond one hour. Direct connections do not depend on TURN credential expiry. See the [TURN expiry behavior](https://developers.cloudflare.com/realtime/turn/faq/).

The Worker allows only the configured site, localhost, and native app origins, uses a per-IP rate limit of 20 requests per minute per Cloudflare location, and disables response caching. Rate limits are approximate; CORS is a browser restriction, not authentication or a hard billing cap. The app has no player accounts, so this is a public credential service with abuse throttling. Monitor Cloudflare usage during the trial. Requests return only normalized ICE URLs and temporary username/password fields; upstream error bodies and the permanent key are never returned. Cloudflare relays the encrypted data channel, while the browser host remains authoritative.

## State and protocol efficiency audit

Run `npm run audit:network` or `node scripts/audit-network.mjs --json`. The audit uses reproducible legal game transitions across all nine games, minimum and maximum player counts, and ordinary plus maximum-length multibyte names. It measures the actual UTF-8 JSON envelope used by the transport, host fan-out, and view/action generation time. These are sampled scenarios, not exhaustive worst-case proofs or an end-to-end TURN bandwidth measurement; WebRTC/TURN/signaling overhead is additional.

The December 6, 2026 sample covered 13,601 seat snapshots and 2,389 legal moves:

| Game | Largest sampled snapshot | Largest move packet |
| --- | ---: | ---: |
| Hungry Bahamut | 6,006 B | 274 B |
| SPLIT | 9,372 B | 300 B |
| Word Hive | 2,234 B | 313 B |
| Pakumogu | 9,440 B | 257 B |
| Rhyme Party | 6,649 B | 274 B |
| First Impressions | 8,520 B | 252 B |
| JELLY! | 6,855 B | 243 B |
| Taboo Talk | 2,910 B | 254 B |
| That's So You! | 2,623 B | 251 B |

The largest sampled fan-out was 64,988 bytes total from an eight-player host to its seven guests for one update. View plus action generation stayed below 0.1 ms at the 95th percentile on the development machine. Normal names usually produce smaller snapshots than the maximum-length name fixtures.

Findings and changes:

- Gameplay uses reliable, ordered WebRTC data channels and raw JSON strings. Card images, SVG illustrations, CSS, and audio/video are not sent in gameplay packets; browsers load their assets from the static site.
- Full filtered snapshots are sent after accepted moves, lobby changes/rejoins, and actual timer expiry. There is no gameplay polling stream or per-frame network loop. Taboo checks time locally once a second and sends only when expiry changes the state; PeerJS/WebRTC maintain their own signaling and connection traffic.
- Full state stays on the host. Guests receive seat-filtered snapshots and legal action descriptors. Match IDs, public decision keys, per-seat sequences, and transport-assigned seats prevent cross-match, stale, duplicate, or seat-spoofed moves. Simultaneous decisions retain independent sequence counters.
- Logs retain at most 50 entries; player names, free-text words, incoming packets, and action rates are bounded. Saves are one local JSON record and guests do not write the host state to local storage.
- Rejected moves previously resent every player's snapshot. They now refresh only the sender, reducing a rejected move's guest fan-out from seven packets to one in an eight-player room. The decision key is computed once for each broadcast.
- Delta encoding, binary packets, compression, and a game-state server would add complexity at these sizes. Full snapshots preserve straightforward reconnection and private-view filtering. Keep that design while measuring real usage; the audit exits unsuccessfully if a sampled packet exceeds the 4 KiB action or 48 KiB state limit.

Remaining limits: the browser host must stay open, host migration is not implemented, and a slow or suspended guest may accumulate reliable-channel backlog because there is no application-level snapshot queue/coalescing. The per-guest action limit reduces incoming floods; it is not a global bandwidth quota. The relay-only two-browser test remains necessary after credentials and deployment are available.
