# Gachapan

An unofficial English microboard game arcade with local pass-and-play, browser saves, and private browser-to-browser multiplayer. Built as static HTML, CSS, and JavaScript for GitHub Pages.

**Play:** https://www.growthalytics.com/gachapan/  
**Source:** https://github.com/james-huang/gachapan

The account site’s existing `CNAME` is `www.growthalytics.com`; GitHub Pages inherits it for this project. The conventional `https://james-huang.github.io/gachapan/` address may redirect there. This project does not modify the account-site repository, DNS, CNAME, or root-site redirects.

## The collection

| Game                                 | Players | What is implemented                                                                                                               |
| ------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Hungry Bahamut                       | 2       | All 16 photographed cards, 4-life setup, cancellation and counter-cancellation, targeted effects, creature timing, deck recycling |
| SPLIT                                | 2–8     | Spatial race, geometric solution checks, piece flips, wrong-claim lockouts; original generated puzzles, 12-puzzle matches         |
| Rhyme Party                          | 2–8     | Word claims, theme changes, peer judging, normal/hard scoring; original English word deck                                         |
| Pakumogu                             | 3–7     | Secret food prompts, public food board, guess lockouts, performer and guesser scoring; original 18-food deck                      |
| Word Hive / Mitsukaruta              | 2–6     | Seven stacks, letter-count verification, peer word judging, collection scoring; English alphabet localization                     |
| First Impressions / Henken Tango-cho | 3–8     | Private pointing/volunteer ballots, simultaneous reveal, matched-pair scoring; friendly original prompts                          |
| JELLY! / Drop Rainbow                | 2–5     | One of the retail collection’s seven games: push-your-luck colors, busts, banking, rainbow ending, tie scoring                    |
| Taboo Talk                           | 2–8     | Hidden personal taboo, breach votes, challenges, elimination, silent five-minute timer; original English taboo prompts            |
| That’s So You! / Poiyone             | 2–6     | Cooperative short game, private parent assignments, group guesses, full-match victory; original object deck                       |
| Wizard’s Cup                         | 2       | English rule study and licensed online-play link; no simulator because the complete capsule power/value manifest was not verified |

The [publisher’s microgame page](https://jelly2games.com/microboardgames) links retail rulebooks and explicitly warns that capsule contents differ. Each in-game guide states its edition and adaptations. Translated rules are condensed English paraphrases; the photographed card text is translated in [the full Hungry Bahamut reference](docs/bahamut.md). Original publisher illustrations and the user’s photo are not distributed.

## Play locally

Install Node 22 or newer. There are no npm runtime dependencies or install step.

```sh
npm run dev
```

Open `http://localhost:4173`. If that port is busy, use `PORT=4174 npm run dev`.

Choose a game, enter names, and pass the device using the player tabs. Private information is removed from the screen until its player reveals it. In simultaneous games, choose the next player’s seat to enter their choice. Pure speed races work best with one device per player in an online room.

Local play saves automatically in the browser. **Export save** downloads the entire table, including all private hands. **Import a saved game** in the collection (or **About the project → Load an exported local save**) restores it. The browser keeps the most recent game, not a permanent history of every game.

## Play online

Choose **Play game → Host online**. Share the room code or invite link; friends choose **Join a room**. Start when the required number of players is connected. The host chooses the game and takes the first seat.

The host holds authoritative state. Each connection receives a separate filtered view and only legal actions for that seat. Guest actions are validated against the current decision window; room and match identifiers prevent replay across games. Simultaneous votes and race claims use host arrival order. Keep the host tab open. Guests can reload and rejoin from the same browser tab; a host reload ends the room, and its saved table can be resumed locally.

PeerJS 1.5.5 is vendored with its MIT license. Public PeerJS Cloud supplies signaling; Google STUN helps establish a direct WebRTC connection. There is no TURN relay, account system, dedicated game backend, matchmaking, host migration, built-in voice/video, or AI opponent. Some network policies/NAT combinations will prevent connection. Party performances require a separate call and human judgment. See [network details](docs/network.md).

Original artwork includes ten generated illustrated covers and code-native card illustrations for the playable decks. Card dealing, score changes, and game-specific details animate with support for reduced motion. See [art prompts and provenance](docs/art-prompts.md). Phone and tablet layouts include larger touch controls, wrapping for long player names, game-specific card grids, and a shortcut to the current moves.

## Verify and build

```sh
npm run check
npm test
npm run build
```

The build copies only site assets to `dist/`. Tests use Node’s built-in runner. The site checker verifies the entry point, imports, asset references, JavaScript syntax, and every game’s API.

## Publish

The `main` branch workflow tests and builds before publishing `dist/` with GitHub Pages. In this repository’s **Settings → Pages**, set the source to **GitHub Actions**. No project-level custom domain is required; it inherits the account site’s existing domain.

All asset and module paths are relative, so the same build works under the project subpath. Production does not require Node, API keys, a database, or a build server after deployment.

## Research and implementation notes

- [Implementation plan and completed phases](docs/implementation-plan.md)
- [Game catalog, sources, and adaptation choices](docs/catalog.md)
- [Game-module architecture](docs/architecture.md)
- [Hungry Bahamut translation](docs/bahamut.md)
- [SPLIT research](docs/split.md)
- [Pakumogu research](docs/pakumogu.md)
- [Wizard’s Cup research](docs/wizards.md)
- [Validation evidence](docs/validation.md)

Game names and underlying designs belong to their respective creators. This is an independent, unofficial adaptation with original interface illustrations and replacement English prompts. See [credits](NOTICE.md).
