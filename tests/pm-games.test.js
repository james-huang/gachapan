import assert from "node:assert/strict";
import { test } from "node:test";
import { game as wordHive } from "../games/mitsukaruta.js";
import { poiyone, rhyme, taboo } from "../games/party.js";

const seats = ["Ada", "Bo", "Cleo", "Dan", "Eli", "Flo", "Gil", "Hana"];

test("Taboo awards survivors when the final challenge vote arrives after expiry", () => {
  const initial = taboo.setup(seats.slice(0, 3));
  const challenge = taboo.reduce(initial, { id: "challenge" }, 0);
  const pending = taboo.reduce(challenge, { id: "yes" }, 1);
  const expired = { ...pending, endsAt: Date.now() - 1 };
  const accepted = taboo.reduce(expired, { id: "yes" }, 2);

  assert.equal(accepted.phase, "ended");
  assert.equal(accepted.winner, "Ada & Bo & Cleo");
  assert.ok(accepted.log.some((event) => event.includes("Time is up")));
  assert.equal(expired.winner, null);
});

test("an eight-player Rhyme match can replenish the deck without duplicating displayed words", () => {
  let state = rhyme.setup(seats);
  const refillAt = state.deck.length;

  for (let round = 0; round <= refillAt; round++) {
    const performer = round % seats.length;
    state = rhyme.reduce(state, { id: "claim:0" }, performer);
    for (let seat = 0; seat < seats.length; seat++) {
      if (seat !== performer) state = rhyme.reduce(state, { id: "yes" }, seat);
    }
  }

  assert.equal(state.winner, null);
  assert.equal(state.board.length, 9);
  assert.ok(state.deck.length > 0);
  const activeTitles = [...state.board, ...state.deck].map(({ title }) => title);
  assert.equal(new Set(activeTitles).size, activeTitles.length);
});

test("Word Hive highlights the matched stacks while the other seats judge a word", () => {
  const initial = wordHive.setup(seats.slice(0, 3));
  initial.phase = "race";
  initial.piles = [..."PXUBSYZ"].map((letter) => [letter]);
  const claim = wordHive.reduce(initial, { id: "word", value: "PUBS" }, 0);
  const [judgeBoard] = wordHive.table(wordHive.view(claim, 1));
  const highlighted = judgeBoard.cards.filter((card) => card.matched).map((card) => card.title);
  assert.deepEqual(highlighted, ["P", "U", "B", "S"]);
});

test("a missed association produces a neutral result with both choices in the reveal", () => {
  const initial = poiyone.setup(seats.slice(0, 3));
  initial.parent = 0;
  const assigned = [2, 1, 0].reduce(
    (state, index) => poiyone.reduce(state, { id: `assign:${index}` }, 0),
    initial,
  );
  const guessed = [1, 2, 0].reduce(
    (state, index) => poiyone.reduce(state, { id: `guess:${index}` }, 1),
    assigned,
  );
  const view = poiyone.view(guessed, 1);

  assert.equal(poiyone.result(view).tone, "neutral");
  assert.match(poiyone.result(view).title, /1 of 3/);
  const [reveal] = poiyone.table(view, 1);
  const firstPlayer = reveal.cards.find((card) => card.title === "Ada");
  assert.ok(firstPlayer.text.includes(initial.objects[2][0]));
  assert.ok(firstPlayer.text.includes(initial.objects[1][0]));
});
