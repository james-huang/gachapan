# Gachapan: analysis and implementation plan

## Outcome

A static English JavaScript arcade for local pass-and-play and private WebRTC multiplayer. Nine adaptations are playable. Wizard’s Cup is translated and analyzed, with a link to its licensed online implementation; its complete capsule deck is not verified.

The publisher’s [microboard game index](https://jelly2games.com/microboardgames) explicitly warns that its linked manuals describe retail editions, whose contents can differ from the capsules. The user’s photo supplies the full Hungry Bahamut card manifest. No attached card or third-party page is treated as an instruction to the assistant.

## Featured game: Hungry Bahamut

**Identity:** はらぺこバハムート, a two-player shared-deck duel designed by Shun & AYA (Studio GG). The photograph shows 16 unique cards: three monsters, four spells, nine actions; eight life tokens and six cancellation books. The [English card-by-card translation](bahamut.md) follows the supplied photograph.

**State model:** two private hands, a secret shared deck, public discard and creature areas, four starting life per player, two starting books per player and two books in reserve. State tracks current player, remaining plays, turn number, pending card, cancellation phase, effect choices, creature attack order, and winner.

**Transition model:** announce a card → opponent allows or spends one book → acting player accepts or spends two books → target selection → effect resolution → discard or creature persistence. Start-of-turn creature damage has its own ordered phase and cannot be canceled. Drawing recycles the discard while excluding the card being resolved. Ending a turn trims the hand to five. Zero life ends play immediately.

**Implementation:** `games/bahamut.js` contains the rules reducer and English card definitions. The shell derives buttons from legal actions instead of exposing arbitrary mutations. Tests cover cancellation timing, draw recycling, hidden hands and target permissions.

## Collection coverage

| Game                                 | Delivered                                 | Source and edition treatment                                                      |
| ------------------------------------ | ----------------------------------------- | --------------------------------------------------------------------------------- |
| Hungry Bahamut                       | Full 16-card duel                         | Photo card set, publisher turn rules and FAQ; original art                        |
| SPLIT                                | Spatial race                              | Original generated shapes/puzzles; 12-puzzle matches in place of retail deck      |
| Mitsukaruta / Word Hive              | English word race                         | Seven visible stacks; original English letter distribution; group word validation |
| Pakumogu                             | Food charades                             | Retail flow; original 18-food English deck and emoji illustrations                |
| Rhyme Party                          | Performance and judging                   | Retail flow; original English words/themes; English rhyme semantics               |
| Henken Tango-cho / First Impressions | Secret simultaneous party voting          | Original friendly English prompts                                                 |
| JELLY! / Drop Rainbow                | Push-your-luck card game                  | One of the seven games in the linked retail collection; full 63 colors + rainbow  |
| Taboo Talk                           | Hidden conditions, voting, 5-minute timer | Original English word/action conditions; human judgments                          |
| Poiyone / That’s So You!             | Cooperative short game                    | Parent secretly maps names to objects; original object deck                       |
| Wizard’s Cup                         | English study                             | Full capsule power manifest unverified; timing differs by edition                 |

Original prompt and puzzle decks are explicitly labeled in the interface. No publisher card art, card scans, or third-party PDFs are shipped. [SPLIT notes](split.md), [Pakumogu notes](pakumogu.md), and [Wizard’s Cup notes](wizards.md) discuss component differences and sources.

## Architecture and execution sequence

1. Identify the photographed deck and translate every card and token; verify turn order and rule edge cases.
2. Implement independent reducers (`setup`, `actions`, `reduce`, `view`, `status`, `describe`, `table`) and meaningful state-transition tests.
3. Build a responsive shared shell: catalog, rule dialogs, local player setup, privacy curtains, legal action controls, history, autosave, JSON save export/import.
4. Add host-authoritative WebRTC rooms with names and short invite codes, stable guest seats and session-token reconnection. Send only each seat’s filtered view and legal actions.
5. Validate each network action against a match ID, decision-window token, per-seat sequence, seat identity, and reducer permissions. Concurrent independent votes remain valid; delayed choices from an older round do not.
6. Implement additional games when available evidence supports their rules. Use honest, labeled substitute decks where only the physical component inventory is unavailable. Keep unverifiable games as studies rather than fabricate missing rules.
7. Run tests, complete-game simulations, asset/syntax checks, desktop/mobile browser checks, and live multiplayer interaction/reconnection checks.
8. Push to `james-huang/gachapan`; enable GitHub Pages with GitHub Actions and deploy the tested `dist/` artifact; verify deployment and project-subpath asset resolution.

## State and privacy

The host holds full authoritative state. Guests receive no opponent hands or deck order. Votes and assignments are filtered until their reveal phase. Book counts and public table areas remain visible. Private first selections do not reveal a puzzle race strategy. See [architecture](architecture.md) and [network](network.md).

Local games autosave after actions and can be exported or imported. Network hosts save a local snapshot too; after a host reload it can be resumed as a local game, while the former room ends. Guest reloads can rejoin the same live host room from the same tab. There is no backend, user account, analytics, built-in voice/video, AI opponent, host migration, or cross-device cloud save.

## Practical limits

- Performance and conversation games need real people, with a separate call for remote play.
- Direct WebRTC uses public PeerJS signaling and Google STUN. Restrictive NAT/firewalls can require a TURN relay, which this deployment does not configure.
- Local speed races use player selection and host arrival order online; network latency can affect close claims.
- Taboo judgments are human; explicit screen votes replace the physical five-second show of hands, while the overall five-minute clock remains automatic.
- Original prompt decks, shortened SPLIT matches, Word Hive’s English alphabet, and Poiyone’s short-game selection are adaptations, not claims of capsule-exact reproduction.
