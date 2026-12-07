# Validation

Validation performed on December 6, 2026.

## Automated checks

- `npm run check`: recursively checks the entry point, local assets, module imports/re-exports, stylesheet dependencies, JavaScript syntax, and all nine game exports.
- `npm test`: **72 passing tests** covering rules, immutable state, privacy, invalid actors, match/decision replay protection, WebRTC transport, dependency checking, artwork, and product regressions.
- `npm run build`: produces static `dist/` assets for the project subpath.
- 136 simulated sessions covered each game's minimum and maximum supported player count, seat-filtered JSON views, legal moves, and resource conservation.
- 600 generated SPLIT targets across fifty complete twelve-puzzle matches had valid solutions under the production rotation/reflection/placement checker.

## Play mode update

Single-device play is now available only for JELLY! / Drop Rainbow. Browser checks confirmed that all other setup dialogs offer room creation only, while JELLY! offers both One device and Host online. A live Hungry Bahamut room reached the waiting lobby and displayed the updated host exit message.

JELLY! advanced to the next player without a privacy curtain and resumed the same turn after reload. Importing a legacy Bahamut save displayed the online-room guidance without replacing the existing JELLY! save. The resume reader accepted JELLY! and rejected saves for all eight online-only games. Site checks, all 72 tests, and the build passed.

The complete-match and save checks below record earlier validation, before this play mode restriction.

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

These checks used one physical network. They do not prove connectivity through all NAT/firewall combinations. No TURN relay or host migration is provided.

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

## Publication

The GitHub Pages workflow checks, tests, builds, and deploys the same source from [james-huang/gachapan](https://github.com/james-huang/gachapan). The project’s custom domain is [gachapan.com](https://gachapan.com/). See the [publishing instructions](../README.md#publish) for Pages settings, Namecheap DNS records, and live verification commands. Domain configuration alone does not establish that DNS propagation or HTTPS certificate provisioning has completed; verify both after setup.
