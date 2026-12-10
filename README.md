# Gachapan

An unofficial English microboard game arcade with private browser-to-browser multiplayer and local pass-and-play with browser saves. Built as static HTML, CSS, and JavaScript for GitHub Pages.

**Play:** https://gachapan.com/

**Source:** https://github.com/james-huang/gachapan

This project uses its own GitHub Pages custom domain, `gachapan.com`, registered with Namecheap. See [Publish](#publish) for the repository settings and DNS records.

## The collection

| Game                                 | Players | What is implemented                                                                                                               |
| ------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Hungry Bahamut                       | 2–4     | 16-card duel or doubled multiplayer deck, simultaneous creature damage, blind cancellation votes, targeted effects, elimination |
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

## Run locally

Install Node 22 or newer. The browser arcade runs directly from the checked-in assets. Use `npm ci` for native builds and automated browser tests.

```sh
npm run dev
```

Open `http://localhost:4173`. If that port is busy, use `PORT=4174 npm run dev`.

All nine playable games offer **Play game → One device** for local play, JavaScript bots and testing, or **Host online** for one device per player. Enter player names to start locally, then switch seats to make each player’s moves. Private screens are covered when switching players; use **Hide my screen** before passing the device. Race games and simultaneous choices are taken in turn on one device.

**Local bots:** Set any local seat to **Local bot**, or click **Fill other seats with bots**. Keep at least one human. Bots run entirely in browser JavaScript and use only their own filtered player view. Pause/resume them at the table; seat assignments and pause settings survive saves and rematches. Party bots provide written verses, eating gestures or conversation starters. Human performances, Taboo judgments and unfamiliar Word Hive words need a person’s help through the bot panel. See [bot strategies and limits](docs/bots.md).

Every game saves automatically in the browser. **Export save** downloads the full table, including private hands. **Import a save** in the collection restores it for one-device play, and **Resume game** appears above the introduction when a table is saved. Existing version 1 saves can be resumed or imported for any playable game. The browser keeps one table; starting or importing over unfinished progress offers an export and an explicit replacement choice. Unreadable saved data is retained with a backup action instead of breaking the collection. Shared private screens are covered when the browser or app goes into the background.

## Play online

Choose **Play game → Host online** and enter your name to create a room. Share the room code or invite link; friends choose **Join a room** and can paste either one. Start when the required number of players is connected. The host chooses the game and takes the first seat. Canceling or failing a replacement connection leaves the previous table intact. Disconnected guests retain a read-only view and can rejoin; a host whose room has ended can continue the saved match on one device or create a new online room.

The host holds authoritative state. Each connection receives a separate filtered view and only legal actions for that seat. Guest actions are validated against the current decision window; room and match identifiers prevent replay across games. Simultaneous votes and race claims use host arrival order. Keep the host tab open. Guests can reload and rejoin from the same browser tab; a host reload ends the room. The host’s saved table can be resumed on one device.

PeerJS 1.5.5 is vendored with its MIT license. Public PeerJS Cloud supplies signaling; Google STUN helps establish a direct WebRTC connection. Optional Cloudflare Realtime TURN adds a relay for restrictive networks using a small Worker that issues temporary credentials. Until its public endpoint is configured, rooms use STUN only. There is no player account system, dedicated game backend, matchmaking, host migration, built-in voice/video, or online bot seats. Local bots are available in One device mode. Human party performances require a separate call and human judgment. See [network details, TURN setup, and the efficiency audit](docs/network.md).

Original artwork includes ten generated illustrated covers and code-native card illustrations for the playable decks. Card dealing, score changes, and game-specific details animate with support for reduced motion. See [art prompts and provenance](docs/art-prompts.md). Phone and tablet layouts include larger touch controls, wrapping for long player names, game-specific card grids, and a shortcut to the current moves.

## Verify and build

**Native apps:** iOS and Android projects are included. See [mobile builds and tests](docs/mobile.md) for SDK setup, APK/Simulator build commands, native behavior and the screen-fit test matrix.

```sh
npm run check
npm test
npm run build
```

Run `npm run audit:network` to sample gameplay packet sizes and host fan-out across all nine games. Optional TURN deployment uses `npm run turn:login` and `npm run turn:deploy`; see [setup instructions](docs/network.md#cloudflare-turn-setup).

The build copies only site assets to `dist/`. Tests use Node’s built-in runner. The site checker verifies the entry point, imports, asset references, JavaScript syntax, and every game’s API.

## Publish

The `main` branch workflow tests and builds before publishing `dist/` with GitHub Pages. In [this repository’s Pages settings](https://github.com/james-huang/gachapan/settings/pages), use **GitHub Actions** as the source and set **Custom domain** to `gachapan.com`. With a custom Actions workflow, GitHub stores the domain in repository settings; a repository or build-output `CNAME` file is ignored and is not required.

In Namecheap, open **Domain List → gachapan.com → Manage → Advanced DNS**. Use Namecheap BasicDNS and these host records (Automatic TTL is fine):

| Type | Host | Value |
| ---- | ---- | ----- |
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| CNAME | `www` | `james-huang.github.io` |

Replace Namecheap’s default `www` parking CNAME and `@` URL redirect with these records. The `www` CNAME points to the account’s GitHub Pages hostname without a repository path. GitHub Pages redirects `www.gachapan.com` to the configured apex domain. Once DNS validation and certificate provisioning finish, enable **Enforce HTTPS** in Pages settings. DNS propagation and HTTPS availability can take up to 24 hours.

Verify the DNS and site after setup:

```sh
dig +short gachapan.com A
dig +short www.gachapan.com CNAME
curl -I https://gachapan.com/
```

See [GitHub’s custom-domain documentation](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) for the authoritative DNS values and HTTPS setup.

All asset and module paths are relative, so the build works at the custom-domain root and under a project subpath. The static game does not require Node, browser API keys, a database, or a build server after deployment. Optional TURN credentials are issued by a separate Cloudflare Worker with server-side secrets. Browser saves belong to their original origin; export a save from the previous site and import it on `gachapan.com` to carry it over.

## Research and implementation notes

- [December 9 usability review, screenshots, and delivery report](docs/usability-review/index.html)
- [Second usability pass: navigation, recovery, accessibility, and game feedback](docs/usability-review/round-two/index.html)
- [Implementation plan and completed phases](docs/implementation-plan.md)
- [Game catalog, sources, and adaptation choices](docs/catalog.md)
- [Game-module architecture](docs/architecture.md)
- [Local bot implementation plan and strategies](docs/bots.md)
- [Hungry Bahamut translation](docs/bahamut.md)
- [SPLIT research](docs/split.md)
- [Pakumogu research](docs/pakumogu.md)
- [Wizard’s Cup research](docs/wizards.md)
- [Validation evidence](docs/validation.md)

Game names and underlying designs belong to their respective creators. This is an independent, unofficial adaptation with original interface illustrations and replacement English prompts. See [credits](NOTICE.md).
