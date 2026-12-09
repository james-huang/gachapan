import assert from "node:assert/strict";
import { test } from "node:test";
import split from "../games/split.js";
import hive from "../games/mitsukaruta.js";
import jelly from "../games/jelly.js";
import { choosePuzzle, hiveWords, puzzleBotNote } from "../js/bots/puzzles.js";

const names = ["Ada", "Bo", "Cleo", "Dan", "Eli", "Flo", "Gil", "Hana"];
const choose = (game, state, seat) => choosePuzzle(
  game.view(state, seat), seat, game.actions(state, seat), { random: () => 0.4 },
);

test("SPLIT bots solve every generated puzzle from visible faces at both table sizes", () => {
  for (const count of [2, 8]) {
    let state = split.setup(names.slice(0, count));
    for (let turn = 0; turn < 300 && !state.winner; turn++) {
      const seat = turn % count;
      const action = choose(split, state, seat);
      assert.ok(action, `No move on puzzle ${state.round}`);
      const oldScore = state.players.reduce((sum, p) => sum + p.score, 0);
      state = split.reduce(state, action, seat);
      assert.deepEqual(state.locked, [], "The solver never claims an incorrect pair");
      if (state.players.reduce((sum, p) => sum + p.score, 0) > oldScore)
        assert.equal(state.round, oldScore + 2);
    }
    assert.ok(state.winner);
    assert.equal(state.players.reduce((sum, p) => sum + p.score, 0), 12);
  }
});

test("SPLIT clears a partial selection without a matching partner and never silently skips", () => {
  const state = split.setup(names.slice(0, 2));
  state.target = [[0, 0]];
  state.selected[1] = 0;
  assert.deepEqual(choose(split, state, 1), { id: "clear" });
  delete state.selected[1];
  assert.equal(choose(split, state, 0), null);
});

test("Word Hive chooses real offline words, respects letter counts and maximizes matched stacks", () => {
  let state = hive.setup(names.slice(0, 2));
  state.phase = "race";
  state.piles = [..."APPLEPP"].map((letter) => [letter]);
  const original = structuredClone(state);
  const action = choose(hive, state, 0);
  assert.equal(action.id, "word");
  assert.ok(hiveWords.includes(action.value));
  state = hive.reduce(state, action, 0);
  assert.ok(state.claim.used.length >= 5);
  assert.ok(state.claim.used.length <= action.value.length);
  assert.deepEqual(choose(hive, state, 1), { id: "yes" });
  assert.deepEqual(original.piles, [..."APPLEPP"].map((letter) => [letter]));
});

test("Word Hive asks people about unknown words and group refreshes", () => {
  let state = hive.setup(names.slice(0, 2));
  state.phase = "race";
  state.piles = [..."EULOGYZ"].map((letter) => [letter]);
  state = hive.reduce(state, { id: "word", value: "EULOGY" }, 0);
  assert.equal(choose(hive, state, 1), null);
  assert.match(puzzleBotNote(hive.view(state, 1)), /Please judge/);
  state.phase = "race";
  state.piles = [..."ZZZZZZZ"].map((letter) => [letter]);
  assert.equal(choose(hive, state, 0), null);
  assert.match(puzzleBotNote(hive.view(state, 0)), /Agree as a group/);
});

test("Word Hive bots can finish a match with explicit group permission for refreshes", () => {
  let state = hive.setup(names.slice(0, 6));
  let decisionCount = 0;
  while (!state.winner && decisionCount++ < 300) {
    let moved = false;
    for (let seat = 0; seat < state.players.length; seat++) {
      const action = choose(hive, state, seat);
      if (action) {
        state = hive.reduce(state, action, seat);
        moved = true;
        break;
      }
    }
    if (!moved) {
      assert.equal(state.phase, "race");
      // This represents an explicit human group-agreement action, not a bot move.
      state = hive.reduce(state, { id: "refresh" }, 0);
    }
  }
  assert.ok(state.winner);
});

test("JELLY bots take an empty run, protect a complete rainbow and bank a risky run", () => {
  const state = jelly.setup(names.slice(0, 2));
  state.turn = 0;
  assert.deepEqual(choose(jelly, state, 0), { id: "take" });
  state.players[0].bank = [0, 1, 2, 3, 4, 5];
  state.run = [6];
  state.current = 0;
  assert.deepEqual(choose(jelly, state, 0), { id: "stop" });
  state.players[0].bank = [];
  state.run = [0, 1, 2, 3, 4];
  state.current = 5;
  assert.deepEqual(choose(jelly, state, 0), { id: "stop" });
});

test("JELLY bots finish games at both table sizes without peeking at deck order", () => {
  for (const count of [2, 5]) {
    let state = jelly.setup(names.slice(0, count));
    for (let decision = 0; decision < 200 && !state.winner; decision++) {
      const seat = state.turn;
      const action = choose(jelly, state, seat);
      assert.ok(action);
      assert.equal(jelly.view(state, seat).deck.length, 0);
      const reversed = { ...state, deck: [...state.deck].reverse() };
      assert.deepEqual(choose(jelly, reversed, seat), action);
      state = jelly.reduce(state, action, seat);
    }
    assert.ok(state.winner);
  }
});

test("Puzzle choices do not mutate filtered views or actions and ignore hidden geometry", () => {
  for (const game of [split, hive, jelly]) {
    const state = game.setup(names.slice(0, 2));
    const seat = game === hive || game === jelly ? state.turn : 0;
    const view = game.view(state, seat);
    const actions = game.actions(state, seat);
    const before = structuredClone({ view, actions });
    choosePuzzle(view, seat, actions);
    assert.deepEqual({ view, actions }, before);
    assert.equal(choosePuzzle({ ...view, winner: "Ada" }, seat, actions), null);
    assert.equal(choosePuzzle(view, seat, []), null);
  }
  const state = split.setup(names.slice(0, 2));
  const changed = structuredClone(state);
  changed.pieces.forEach((piece) => { piece.sides[1 - piece.face] = [[999, 999]]; });
  assert.deepEqual(choose(split, changed, 0), choose(split, state, 0));
});
