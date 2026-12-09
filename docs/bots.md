# Local JavaScript bots

All nine playable games support local bot seats. Choose **Play game → One device**, then set seats to **Local bot**, or use **Fill other seats with bots**. Keep at least one human seat. The bots need no API, key, account, model download, or network connection. Online room seats remain human-controlled. Wizard’s Cup is a rules guide without a game engine, so it has no bot.

## Implementation plan and result

1. Keep the game reducers and online protocol authoritative. Put bot policies in separate JavaScript modules receiving only a seat’s filtered view and legal actions.
2. Build combat, puzzle, and party policies independently, then route all nine through one local controller.
3. Add per-seat setup, paced automatic moves, pause/resume, save/export/import metadata, and clear bot labels. Keep the screen on human seats so bot hands and prompts stay private.
4. Represent bot performances with public written cues. Ask a person to make choices requiring real-world observation or vocabulary outside the local list.
5. Verify legal moves, hidden-information invariance, completed matches, the browser controls, and the static production build.

These steps are implemented. This is an initial heuristic opponent set, with no learned model or difficulty selector.

## Policies

| Game | Local policy | Human involvement |
| --- | --- | --- |
| Hungry Bahamut | Values cards, summon combos, creature attacks, reflection, targets, cancellation books and retrieval. Counts publicly known cards for Crystal. | Normal play only; no search of opponents’ private hands or deck order. |
| SPLIT | Searches visible pairs with the game’s exact geometry checker. Clears invalid partial selections. | Group skips remain explicit human choices. |
| Word Hive | Searches a bundled original common-word list and maximizes matched stacks. Uses the same vocabulary to approve familiar claims. | Unknown words wait for a human verdict. A stuck board needs a submitted word or explicit group refresh. This is not a dictionary. |
| JELLY | Counts public colors and weighs likely busts against cards banked, color variety and a complete rainbow. | Normal play. Exact rainbow position stays hidden. |
| Rhyme Party | Chooses supported rhymes and displays a short written verse in the current theme. Recognizes the exact public text of another bot’s verse. | Humans judge bot verses. Human performances need explicit approval/rejection on behalf of bots. |
| Pakumogu | Displays a written eating gesture from its own secret prompt. Other bots recognize that public gesture. | A human mime needs a person to select a bot’s guess; there is no camera analysis. |
| First Impressions | Uses deterministic associations between public prompts and names. | Playful approximations, without personality knowledge. Bots often agree. |
| Taboo Talk | Displays a public conversation starter without consulting secrets. Lets the normal timer finish the game. | Humans flag observable breaches and handle bot judgments. Bots cannot hear speech, see gestures, invent breaches, or infer their own taboo. |
| That’s So You! | Finds a consistent one-to-one association between names and public objects using a bounded search. | Bot teams can agree easily because they share a rule. Human associations remain uncertain. |

## Runtime and privacy

With one human against bots, the game stays revealed: there is no pass-the-device curtain or Hide my screen control, including after resume or backgrounding. Multiple-human tables retain private handoffs. On web, iOS and Android, Pause/Resume and the strategy explanation live in Game menu; the game screen shows only necessary bot performances, requests for help, or errors.

`js/bots.js` routes policies and validates their returned move IDs. Each policy receives `game.view(state, seat)`, that seat’s legal action descriptors, and optional randomness / the public text cue. A policy returns `{ id, value? }`, or `null` when it needs help or has no decision. The controller applies moves through the normal `game.reduce` path.

The browser makes one fresh decision roughly every 1.6–2.4 seconds, rotates simultaneous bot seats, and pauses automatic moves while a dialog is open or the tab is hidden. It checks the current state when the timer fires, so a human move cannot leave a stale scheduled action. An exception pauses bots with an on-screen explanation. **Pause bots** also saves its setting.

Bot seats live in optional top-level `botSeats` save metadata alongside `botsPaused`; version 1 engine state stays unchanged. Old saves default to all-human seats. Import normalizes invalid metadata and reserves a human seat. Rematches preserve bot assignments. Human assistance displays only public board/word/performance choices; it never switches the viewer into a bot’s private hand or prompt. Public cues are recomputed from the current phase and round, so old performances cannot carry into a new decision.

## Verification and extension

Run `npm test`, `npm run check`, and `npm run build`. Bot tests cover legality, immutability, filtered information, seat rotation, public cue boundaries, complete matches where automation is meaningful, and explicit assistance for observation-dependent decisions. Browser smoke checks exercise local setup, bot progress, private-view isolation, pause/save restoration and party assistance.

Future improvements can add difficulty levels, larger licensed vocabularies, stronger bounded search, or user-provided text conversation. Preserve the filtered-view boundary and explicit human judgment for external observations.
