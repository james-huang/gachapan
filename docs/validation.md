# Validation

Validation performed on December 6, 2026.

## Automated checks

- `npm run check`: recursively checks the entry point, local assets, module imports/re-exports, stylesheet dependencies, JavaScript syntax, and all nine game exports.
- `npm test`: **72 passing tests** covering rules, immutable state, privacy, invalid actors, match/decision replay protection, WebRTC transport, dependency checking, artwork, and product regressions.
- `npm run build`: produces static `dist/` assets for the project subpath.
- 136 simulated sessions covered each game's minimum and maximum supported player count, seat-filtered JSON views, legal moves, and resource conservation.
- 600 generated SPLIT targets across fifty complete twelve-puzzle matches had valid solutions under the production rotation/reflection/placement checker.

## Hungry Bahamut multiplayer

- Added 24 multiplayer tests covering exact 16/32-card inventories; blind cancellation, random payer selection, and hidden votes; simultaneous creature attacks and reflection; elimination and turn skipping; duplicate-card effects; private hand inspection; and stale online actions. Random legal play also checked card/Book conservation and seat privacy for 2–4 players.
- A live four-player online room started with five cards per player and 12 in the deck. Two opponents offered cancellation; only the randomly selected player spent a Book. The caster paid two Books to overturn it, selected a Blow Dart target, and privately inspected/discarded a card. The turn then advanced correctly.
- All four browser clients had no console errors. At a 390-pixel viewport, all four player summaries fit in a two-column grid without page overflow.
- The full test suite, site checker, production build, and whitespace checks passed.

## Play mode update

One-device local play and testing are restored for all nine playable games. Headless Chrome checks confirmed that every setup dialog offers both One device and Host online, and that each game starts locally and allows switching player seats.

Private opening screens in Bahamut, Pakumogu, First Impressions, Taboo Talk, and That’s So You! stayed covered until revealed; Hide my screen restored the curtain. The randomized parent starts with legal assignment controls in That’s So You!.

Every game exported a save, resumed the selected seat after reload, and imported the exported save successfully. No browser errors occurred. All 110 tests, the site checker, production build, and whitespace checks passed.

The complete-match checks below record earlier validation of the local game flows.

## Complete Chrome matches

All nine games were played through their real interface to a result. Actions used visible game information and ordinary controls; no hidden state or browser-side test API was used to advance games.

| Game | Browser scenario |
| --- | --- |
| Hungry Bahamut | 42 legal moves through victory; cancellation and two-book overturn, creature effects, private handoffs |
| SPLIT | All 12 puzzles solved using rendered geometry; deliberately wrong claim locked that seat; final score 12 |
| Word Hive | Both opening removals, invalid short word, rejected and accepted claims, matched-stack cues; 14 claims to a depleted-pile ending, 33–29 |
| Pakumogu | All 18 food prompts, one deliberately wrong guess, all 17 private performer handoffs; 36 total awarded points, no stale final prompt |
| Rhyme Party | One rejected performance and approved normal/hard performances through a 10-point win |
| First Impressions | Private ballots, volunteering, simultaneous reveal, duplicate-name labels; two rounds to a 4/2/2 result |
| JELLY! / Drop Rainbow | 41 moves including busts and banking to a seven-color victory |
| Taboo Talk | A real five-minute session expired automatically while other games were tested; survivors received the result |
| That's So You! | Deliberately mismatched associations produced a neutral loss with complete comparison; Try again then completed a perfect cooperative match |

## Online Chrome checks

- Created live WebRTC rooms through the public signaling service and joined separate browser tabs using invite links.
- A three-player First Impressions match accepted concurrent ballots from all seats without leaking private ballots. All seats received the same final scores.
- Host rematch reset the game within the same room and updated guest screens automatically.
- Guest reload/rejoin retained the reserved seat and current phase.
- Hungry Bahamut host and guest received different private hands and synchronized card reactions.
- Host departure disabled guest moves; room code and Rejoin target remained available. A closed room returned a useful not-found message.
- While a Word Hive guest typed CHARACTERISTICALLY, the host refreshed the letters. The word, cursor at position 1, and input focus all survived the update.
- Decision-window and per-seat sequence tests reject duplicate moves and moves from previous matches.

These checks used one physical network. They do not prove connectivity through all NAT/firewall combinations. Optional TURN Worker support is available, but no relay endpoint was configured for these checks. Host migration is not provided.

## Saves, keyboard, and responsive checks

- Exported a pending Hungry Bahamut reaction to JSON, returned to the collection, and imported it through Chrome's file chooser. The same private seat, handoff, and reaction resumed correctly.
- Reload/resume retained a pending reaction. Invalid JSON save content was rejected without replacing the existing save.
- Setup rejected whitespace-only names, distinguished repeated names, and retained entered names when changing player count.
- Keyboard setup submission focused the private reveal control; revealing focused the first legal move. Input drafts stay within the same seat and match.
- All nine games passed 27 additional layout cases at 320 × 740, 390 × 844, and 768 × 1024 with long names: no horizontal page overflow, clipped card text, or broken images. Main game controls met the mobile touch-target check.
- A separate artwork/responsive pass covered maximum player counts, landscape layout, rules dialogs, reduced motion, and tablet collection overflow. Temporary viewport overrides were reset.
- No application-origin Chrome errors were observed. An installed password-manager extension emitted an unrelated autofill DOM warning.

## Fix and recheck loop

The review fixed deadline handling, deck refills, incomplete results, privacy interruptions, stale prompts, name ambiguity, rematch continuity, disconnection details, typed-move persistence, and nested dependency validation. See [resolved findings](pm-rule-review.md).

No known blocking defects remain in the tested flows. Human judging remains intentional for word, performance, and conversation games. Replacement English decks and generated puzzles are labeled as adaptations. Wizard's Cup remains a researched guide with a licensed-play link because its complete capsule card manifest is unverified.

## Native and cross-platform checks — 2026-12-08

- Android debug APK and unsigned iOS Simulator app build successfully. Xcode 26.6 compiles the iOS project, including its native plugins and privacy manifest.
- All 165 unit tests and the site dependency/syntax check pass.
- All 117 browser checks pass: 108 game/layout cases across WebKit and Chromium, plus nine complete mobile matches through result and rematch. Word Hive also exports and imports a mid-judgment save.
- Actual iPhone 17 Pro and iPad mini Simulators on iOS 26.5 pass all nine games in portrait and landscape with maximum seats and long names. Native save sharing, clipboard, room links, cold autosave resume and background privacy pass. Keyboard-visible dialogs stay inside the safe area.
- An actual iOS Files round trip exports a Split save to On My iPhone, replaces the current table with Jelly, imports the JSON through the native file picker, and verifies the full imported and resumed Split state against the exported payload.
- The Android API 36 emulator passes all nine games in both orientations with network disabled, plus native Back, save sharing, clipboard, room links, cold resume and background privacy.
- All nine games complete matches and rematches with an iOS host, Android guest and Chromium guest using public signaling. Every move's status is compared across all three clients. Android and browser hosting also pass a complete Bahamut match and rematch.
- Terminating and relaunching both native guest processes preserves their original seats in a locked browser-hosted room. The recovered guests finish the match and rematch successfully.

This pass fixed iOS build discovery when Command Line Tools remains selected, keyboard-panned dialogs hiding their Close control, and native guest credentials being lost on process restart. The optional relay configuration now permits both native origins, with origin restrictions verified by Worker tests. Native screenshot captures wait for rotation and share-sheet animations to settle.

Reproduction commands and report locations are in [mobile builds and tests](mobile.md). These are Simulator/emulator checks on one network, using matching local builds and scripted human judgments. Physical-device signing, App Store/Play submission and live TURN relays were not tested. The public website was not deployed by this validation pass.

## Publication

The GitHub Pages workflow checks, tests, builds, and deploys the same source from [james-huang/gachapan](https://github.com/james-huang/gachapan). The project’s custom domain is [gachapan.com](https://gachapan.com/). See the [publishing instructions](../README.md#publish) for Pages settings, Namecheap DNS records, and live verification commands. Domain configuration alone does not establish that DNS propagation or HTTPS certificate provisioning has completed; verify both after setup.
