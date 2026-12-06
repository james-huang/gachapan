# Validation

Validation performed on December 6, 2026.

## Automated checks

- `npm run check`: verifies the HTML entry point, referenced local assets, module imports, JavaScript syntax, and all nine game exports.
- `npm test`: 40 meaningful rule, immutable-state, privacy, invalid-actor, decision-window/replay, and WebRTC transport tests using Node’s built-in runner.
- `npm run build`: emits a static deployable `dist/` containing only the interface and its assets.
- Generated 600 SPLIT targets across 50 complete 12-puzzle matches. Every target admitted a valid pair under the same rotation/reflection/placement checker used in play, and each match reached a winner.

## Browser checks

Chrome desktop interface:

- Catalog and all nine game entries rendered; the tenth entry is explicitly a Wizard’s Cup rule study.
- Local Hungry Bahamut setup began with five cards per hand, six in deck, four life, and one opening play.
- Private handoff screen withheld the hand and controls; reveal exposed only the selected seat’s cards.
- Announcing Flying Knife handed the device to the opponent; allowing it resolved damage and handed back to the active player.
- Created a live public-signaling WebRTC room and joined from a second browser tab through its invite URL.
- Host and guest received different hands; online card announcement, cancellation, acceptance, end of turn, and drawing synchronized correctly.
- Guest reloaded and rejoined the locked room with the same tab-session token, preserving their seat, hand, and game phase.
- At a 390 × 844 viewport, the game screen fit the width without horizontal overflow. Temporary viewport override was reset.
- No app-origin browser errors were observed. The installed password-manager extension produced an unrelated autofill DOM warning on the guest tab.

The transport was also exercised with two independent browser contexts for seat-filtered state, actions, and locked-room guest reconnection. Browser connection tests covered one network; they do not establish connectivity across every NAT/firewall. There is no TURN relay.

## Publication

The Pages workflow runs the same checks and tests before building and deploying. Its final live URL and workflow status are verified at handoff. The existing root website, custom-domain file, and DNS are outside this change.
