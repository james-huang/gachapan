import test from "node:test";
import assert from "node:assert/strict";
import split from "../games/split.js";
import jelly from "../games/jelly.js";
import { rhyme, pakumogu } from "../games/party.js";

const names = ["Alex", "Morgan", "Sam"];

test("SPLIT keeps the selected shape beside the target without repeating selectable pieces", () => {
  let state = split.setup(names.slice(0, 2));
  state = split.reduce(state, { id: "piece:0" }, 0);
  const tables = split.table(split.view(state, 0), 0);
  assert.deepEqual(tables.map((table) => table.title), [
    "Target · fill this outline", "Your first piece · choose its partner",
  ]);
  assert.deepEqual(tables[1].cards[0].cells, state.pieces[0].sides[0]);
  assert.equal(tables[1].cards[0].title, "Piece 1");
  assert.equal(tables[1].kind, "selected-piece");
  state.locked.push(1);
  assert.equal(split.table(split.view(state, 1), 1).at(-1).cards.length, 8,
    "locked players still see every public piece");
  assert.ok(!split.table(split.view(state, 1), 1).some((table) => table.kind === "selected-piece"),
    "another player's unfinished selection stays private");
});

test("JELLY explains the cards at risk and the consequence of taking instead of banking", () => {
  const state = jelly.setup(names.slice(0, 2));
  state.turn = 0;
  state.current = 2;
  state.run = [0, 1];
  const actions = jelly.actions(jelly.view(state), 0);
  assert.match(actions[0].label, /risk 3 cards/);
  assert.match(actions[0].card.text, /repeated run color loses the whole run/);
  assert.equal(actions[1].label, "Bank 2 cards · end turn");
  assert.match(jelly.status(state), /2 cards at risk/);
  assert.ok(!jelly.table(jelly.view(state), 0).some((table) => table.title === "Face-up card"),
    "the acting player already sees the face-up card as a choice");
  assert.ok(jelly.table(jelly.view(state), 1).some((table) => table.title === "Face-up card"),
    "other players still see the public face-up card");
  state.run = [0];
  assert.equal(jelly.actions(state, 0)[1].label, "Bank 1 card · end turn");
});

test("Rhyme Party removes repeated choices but restores the board and named prompt while judging", () => {
  let state = rhyme.setup(names);
  assert.equal(rhyme.table(rhyme.view(state), 0).length, 0);
  state = rhyme.reduce(state, { id: "claim:0" }, 0);
  const visible = rhyme.view(state);
  assert.equal(rhyme.table(visible, 1)[0].cards.length, 9);
  assert.ok(rhyme.status(visible).includes(state.board[0].title));
  assert.ok(rhyme.status(visible).includes(state.theme));
});

test("Pakumogu keeps secret prompts and passive food boards while removing duplicate guessing cards", () => {
  let state = pakumogu.setup(names);
  const performer = state.turn;
  const guesser = (performer + 1) % names.length;
  state = pakumogu.reduce(state, { id: "ready" }, performer);
  assert.equal(pakumogu.table(pakumogu.view(state, performer), performer)[0].title, "Your secret prompt");
  assert.equal(pakumogu.table(pakumogu.view(state, performer), performer)[0].kind, "prompt");
  assert.equal(pakumogu.table(pakumogu.view(state, guesser), guesser).length, 0);
  const wrongFood = (state.prompt + 1) % 18;
  state = pakumogu.reduce(state, { id: `guess:${wrongFood}` }, guesser);
  assert.equal(pakumogu.table(pakumogu.view(state, guesser), guesser)[0].cards.length, 18);
  assert.notEqual(pakumogu.table(pakumogu.view(state, guesser), guesser)[0].kind, "prompt");
  assert.match(pakumogu.status(state, guesser), /guess missed/);
});
