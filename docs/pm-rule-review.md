# Product review and resolved findings

Reviewed December 6, 2026. All findings below were fixed and rechecked. [Browser validation evidence](validation.md) records the completed matches and practical limits.

## Rules and results

- **Taboo Talk deadline race:** a challenge's final approval arriving after expiry could beat the next timer tick. The reducer now resolves the deadline before accepting the move. A focused regression checks this boundary.
- **Rhyme Party refill:** an eight-player match could refill with duplicate face-up words before anyone reached ten points. Refills now exclude every displayed title and preserve hard-card values.
- **That's So You! loss feedback:** a missed association previously received generic victory effects and an incomplete comparison. Losses now use neutral feedback, show every parent assignment beside the group guess, and offer Try again.
- **Pakumogu completion:** the final round retained a stale secret prompt and mime instruction. Ending now clears the prompt and enters a finished phase. Won food pictures also leave future guessing choices.
- **Word Hive judging:** matched letter stacks now receive a visible marker, including repeated-letter accounting.

## Local play and continuity

- Public guessing/race boards remain visible when changing seats. New mime prompts, private hands, assignments, and ballots still receive privacy curtains.
- Repeated names receive distinct stable seat labels. Blank names show a useful setup error, and changing the player count preserves entered names.
- Local games and online hosts can start another match directly from the result. Online rematches keep the room, refresh the match identifier, and require all seats to reconnect first.
- Keyboard focus follows replacement game controls. An online update preserves an unfinished word, selection, and focus only for the same game, player, match, and input action.
- Disconnected guests retain the room code and Rejoin target, with a clear message if the host has closed the room.
- Save export/import and resumed pending card reactions were checked through Chrome. Invalid imports preserve the existing saved game.
- Filter state is exposed through aria-pressed. Phone layouts support long names, wrapping cards, large touch controls, and a direct shortcut to moves.

## Build and assets

The site checker now follows nested module imports/re-exports and stylesheet dependencies, including catalog cover images. A fixture test proves missing nested assets fail validation. Original covers and card illustrations are bundled and respect reduced motion.

## Engine stress review

136 simulated sessions covered the advertised minimum and maximum player counts of all nine games. Every action round-tripped each seat's view through JSON and exercised board, status, and scoring projections. Hungry Bahamut retained exactly sixteen cards and six cancellation books; Drop Rainbow retained nine cards of each color and its single Rainbow. Separately, 600 generated SPLIT targets across fifty matches were solvable using the production geometry checker.

These simulations supplement the browser matches; they do not replace human judgments of words, performances, or social prompts.
