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

test("submitted First Impressions ballots acknowledge the choice without revealing other choices", async () => {
  const { henken } = await import("../games/party.js");
  let state = henken.setup(names);
  state = henken.reduce(state, {id: "vote:1"}, 0);
  const view = henken.view(state, 0);
  assert.match(henken.status(view, 0), /Choice submitted.*2 other players/);
  assert.equal(henken.actions(view, 0).length, 0);
  state = henken.reduce(state, {id: "vote:2"}, 1);
  const next = henken.view(state, 0);
  assert.equal(next.ballots[1], null);
  assert.match(henken.status(next, 0), /1 other player\./);
  assert.equal(henken.status(next, 2), state.prompt,
    "players who have not voted still see the current prompt");
});

test("Rhyme Party acknowledges submitted judgments and keeps vote values private", () => {
  let state = rhyme.setup(names);
  state = rhyme.reduce(state, {id: "claim:0"}, 0);
  const word = state.board[0].title;
  assert.match(rhyme.status(rhyme.view(state, 0), 0), /Waiting for 2 more judgments/);
  assert.deepEqual(rhyme.actions(state, 1).map(action => action.label), ["Accept performance", "Reject performance"]);
  state = rhyme.reduce(state, {id: "no"}, 1);
  const view = rhyme.view(state, 1);
  assert.equal(view.votes[1], null);
  assert.match(rhyme.status(view, 1), /Judgment submitted.*1 more judgment/);
  assert.ok(rhyme.status(view, 1).includes(word));
  assert.match(rhyme.status(rhyme.view(state, 2), 2), /Judge the rhyme and theme/);
  assert.equal(rhyme.actions(view, 1).length, 0);
});

test("Word Hive distinguishes the claimant, pending judges and submitted judgments", async () => {
  const {default: hive} = await import("../games/mitsukaruta.js");
  let state = hive.setup(names);
  state.phase = "race";
  state.piles = [["C"], ["A"], ["T"], [], [], [], []];
  state = hive.reduce(state, {id: "word", value: "cat"}, 0);
  assert.match(hive.status(hive.view(state, 0), 0), /Your word “CAT” is being judged.*2 more judgments/);
  state = hive.reduce(state, {id: "yes"}, 1);
  const view = hive.view(state, 1);
  assert.equal(view.votes[1], null);
  assert.match(hive.status(view, 1), /Judgment submitted for “CAT”.*1 more judgment/);
  assert.match(hive.status(hive.view(state, 2), 2), /Alex claims “CAT”. Is it a word/);
  assert.equal(hive.actions(view, 1).length, 0);
});

test("Taboo judgments name the consequence and eliminated players receive accurate instructions", async () => {
  const {taboo} = await import("../games/party.js");
  let state = taboo.setup(names);
  let flag = taboo.reduce(state, {id: "flag:1"}, 0);
  assert.deepEqual(taboo.actions(flag, 0).map(action => action.label), ["Taboo was broken", "No breach"]);
  flag = taboo.reduce(flag, {id: "yes"}, 0);
  assert.equal(taboo.view(flag, 0).votes[0], null);
  assert.match(taboo.status(taboo.view(flag, 0), 0), /Judgment submitted for the flag on Morgan.*2 more judgments/);
  let challenge = taboo.reduce(state, {id: "challenge"}, 0);
  assert.deepEqual(taboo.actions(challenge, 1).map(action => action.label), ["Correct guess", "Incorrect guess"]);
  assert.equal(taboo.actions(challenge, 0).length, 0);
  assert.match(taboo.status(taboo.view(challenge, 0), 0), /Your taboo guess is being judged.*2 more judgments/);
  challenge = taboo.reduce(challenge, {id: "yes"}, 1);
  challenge = taboo.reduce(challenge, {id: "no"}, 2);
  const eliminated = taboo.view(challenge, 0);
  assert.equal(eliminated.players[0].out, true);
  assert.match(taboo.status(eliminated, 0), /eliminated.*still talk, flag breaches and judge.*revealed/);
  assert.match(taboo.table(eliminated, 0)[0].title, /eliminated seat is revealed/);
  assert.equal(taboo.view(challenge, 1).secrets[1], "Your secret taboo");
  const ended = taboo.tick(challenge, challenge.endsAt);
  assert.equal(taboo.table(taboo.view(ended, 0), 0)[0].title, "All taboos · revealed");
});

test("Poiyone keeps previous choices visible without exposing private assignments to children", async () => {
  const {poiyone} = await import("../games/party.js");
  let state = poiyone.setup(names);
  const parent = state.parent;
  const child = (parent + 1) % names.length;
  state = poiyone.reduce(state, {id: "assign:0"}, parent);
  state = poiyone.reduce(state, {id: "assign:1"}, parent);
  const ownTable = poiyone.table(poiyone.view(state, parent), parent);
  assert.deepEqual(ownTable[0].entries, [
    {label: "Alex", value: state.objects[0][0]},
    {label: "Morgan", value: state.objects[1][0]},
  ]);
  assert.equal(ownTable[0].kind, "selection-summary");
  assert.equal(ownTable[0].cards.length, 0);
  assert.ok(!ownTable.some(section => section.title === "The objects"),
    "the parent sees remaining objects as choices and previous objects in the summary");
  const childTable = poiyone.table(poiyone.view(state, child), child);
  assert.ok(!childTable.some(section => section.kind === "selection-summary"));
  assert.equal(childTable.find(section => section.title === "The objects").cards.length, 4);
  assert.match(poiyone.status(state, parent), /3 of 3/);
  state = poiyone.reduce(state, {id: "assign:2"}, parent);
  state = poiyone.reduce(state, {id: "guess:1"}, child);
  const guessTable = poiyone.table(poiyone.view(state, child), child);
  assert.equal(guessTable[0].title, "Group guesses so far");
  assert.deepEqual(guessTable[0].entries, [
    {label: "Alex", value: state.objects[1][0]},
    {label: "Unused object", value: state.objects[3][0]},
  ]);
  assert.match(poiyone.status(state, child), /2 of 3/);
  assert.ok(!guessTable.some(section => section.title === "The objects"));
  assert.ok(poiyone.table(poiyone.view(state, parent), parent).some(section => section.title === "The objects"),
    "the non-acting parent keeps the public board");
});

test("JELLY public outcomes explain a bust loss, a one-card bank and a pass accurately", () => {
  const state = jelly.setup(names.slice(0, 2));
  state.turn = 0;
  state.run = [0, 1];
  state.current = 2;
  state.deck = [0];
  const bust = jelly.reduce(state, {id: "take"}, 0);
  assert.equal(bust.log.at(-1), "Alex busts on Ruby and loses 3 cards.");
  assert.deepEqual(bust.run, []);
  assert.deepEqual(bust.discard, [0, 1, 2]);
  assert.equal(bust.current, 0, "the duplicate still belongs to the next player");
  assert.equal(bust.turn, 1);
  state.run = [0];
  const bank = jelly.reduce(state, {id: "stop"}, 0);
  assert.equal(bank.log.at(-1), "Alex banks 1 card.");
  assert.equal(bank.players[0].bank.length, 1);
  assert.equal(jelly.table(jelly.view(bank), 0).find(section => section.title === "Alex · banked colors").cards[0].text, "1 card");
  state.run = [];
  const pass = jelly.reduce(state, {id: "stop"}, 0);
  assert.equal(pass.log.at(-1), "Alex passes without taking a card.");
  assert.deepEqual(pass.players[0].bank, []);
});
