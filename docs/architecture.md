# Architecture

Gachapan is a static site with a browser UI, a game-engine module for each title, and a PeerJS transport for online rooms. Local matches and room hosts use the same game engines. Development uses Node's built-in tools through `npm run dev`, `npm run check`, and `npm test`. `npm run build` creates the static deployment.

## Game engines

Each game exports its title, player range, rules, and methods used by the UI. `setup(names)` produces the initial state. `actions(state, seat)` returns the legal controls for one seat. `reduce(state, action, seat)` applies a move and produces the next state. `view(state, seat)` removes hidden information before a state reaches a player. The UI calls `status`, `describe`, and `table` with the player view to build the screen.

Treat both a view and its action descriptors as data the recipient can inspect. Make sure private information can’t be recovered from object keys, list order, omitted entries, card text, or the game log. The host owns the full state, including secrets, and remote players trust the host. Local pass-and-play uses the selected seat’s view and keeps the full state in the shared browser.

## Room protocol

The host sets up the game in stable room-seat order. Every participating seat must be connected, and the roster must fit the game’s player range. Starting the game locks the lineup. Returning guests reclaim their reserved seats with a tab-scoped token and receive a freshly filtered snapshot. A host leaving or reloading ends the room. See [Browser multiplayer](network.md).

Guests send a move ID, optional input, match identifier, decision-window key, and per-seat sequence. The host binds the move to its transport-assigned seat and validates all those fields against the current game before committing the reducer result. Separate sequence counters reject repeats from the same player without rejecting independent simultaneous votes. Decision-window keys reject actions from an earlier turn, puzzle, or voting case. In simultaneous games, the host commits valid moves in arrival order. If a decision has already closed, the guest receives a retry message.

Each guest snapshot contains the game ID, seat, revision, filtered state, and that seat’s action descriptors. A client renders only its own snapshot. Data from player names, room messages, and text input should reach the page through text nodes or HTML escaping.

## Verification

Local bot seats use separate policies in `js/bots/` and the router in `js/bots.js`. They receive the same filtered view and legal actions as a human seat and commit through the existing reducer. Bot assignments and pause settings live in optional save metadata, outside engine state and online rooms. See [Local JavaScript bots](bots.md) for strategies, public performance cues, and human judgment limits.

Run `npm run check` to verify local assets linked from the site entry page, JavaScript syntax, and the importable game and transport interfaces. Run `npm test` to exercise game rules and room behavior, including action attribution, view isolation, capacity, reconnects, and rate limits. A live WebRTC check can use two independent browser sessions on the development server. Some games require a separate voice or video call for remote performances and discussion.
