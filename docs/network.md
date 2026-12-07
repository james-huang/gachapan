# Browser multiplayer

Serve the project over HTTPS or from localhost. Players can create and join rooms with the same build of the site. One browser hosts the lobby and game. Each remote browser connects directly to that host with a reliable, ordered WebRTC data channel. A room supports eight players, including the host.

The application loads the vendored PeerJS 1.5.5 browser distribution when someone opens a room. PeerJS Cloud handles signaling and Google STUN helps peers discover a direct route. Network policies or some combinations of NAT can prevent a connection. This deployment uses STUN and has no TURN relay. [PeerJS FAQ](https://peerjs.com/client/faq)

The host must keep the game open. A guest can rejoin with the same code in the original browser tab, including after a reload, as long as the host still has the room open. Guest seats are reserved for that room's lifetime and the host assigns the same seat using the tab's session token. Clearing session storage or joining from a fresh tab gives the visitor a new token. A host reload ends the room.

## Transport contract

- `await room.host(name)` and `await room.join(code, name)` resolve with `{ players, code, selfIndex, isHost }`. They reject with a readable setup error. A new attempt closes any current room on that instance.
- `room.peers` contains a copy of the roster, including the local player and any reserved seats. Each record has `{ name, index, connected }`. The host has index `0`.
- Listen for `lobby` on hosts and guests to receive up-to-date rosters. Call `room.lock()` on the host when a game begins to reserve the current line-up. Guests with existing seats can still rejoin.
- `room.sendAction(action)` accepts JSON-compatible objects with a string `type`. The host receives a local or remote `action` event with `{ action, playerIndex }`. The transport assigns `playerIndex` using the connection's seat. The game must validate action fields, turn order and permissions against its authoritative state.
- `room.broadcast(index => playerView(index))` sends each connected guest a fresh view for their seat. It emits the host's own `state` event locally. The game supplies the view and should include only data the corresponding player is allowed to see. Broadcast a fresh view when a guest reconnects.
- Runtime signaling warnings emit `error` with a string. Host connection loss emits `disconnect` on the guest with `{ code, message }`. `room.close()` releases local resources. A guest closing causes a lobby update for everyone still in the room.

Room codes have four characters drawn from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, excluding ambiguous letters and digits. Hosting automatically tries a fresh random code when PeerJS reports that a code is already taken, up to ten attempts in total. Failed attempts release their peers; other connection failures are reported without retrying. Names are capped at 24 Unicode code points. Guest packets are bounded to 4 KiB, state packets to 48 KiB, and action floods cause the sender's connection to close. Only the host keeps the full game state. This model assumes players trust the person hosting the game.
