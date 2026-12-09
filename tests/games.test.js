import assert from "node:assert/strict";
import { test } from "node:test";
import { game as bahamut, cards } from "../games/bahamut.js";
import { game as jelly } from "../games/jelly.js";
import { game as mitsukaruta } from "../games/mitsukaruta.js";
import { canFit, game as split, transforms } from "../games/split.js";
import {
  henken,
  pakumogu,
  partyGames,
  poiyone,
  rhyme,
  taboo,
} from "../games/party.js";

const seats = ["Ada", "Bo", "Cleo", "Dan", "Eli", "Flo", "Gil", "Hana"];
const play = (game, state, playerIndex, id, value) =>
  game.reduce(state, { id, value }, playerIndex);
const actionIds = (game, state, playerIndex) =>
  game.actions(state, playerIndex).map(({ id }) => id);
const scores = (state) => state.players.map(({ score }) => score);

for (const game of [bahamut, jelly, mitsukaruta, split, ...partyGames]) {
  test(`${game.id} validates setup and actions and changes state immutably`, () => {
    const [min, max] = game.players;
    assert.throws(() => game.setup(seats.slice(0, min - 1)), /players/);
    assert.throws(() => game.setup(Array(max + 1).fill("Ada")), /players/);
    const state = game.setup(seats.slice(0, min));
    const original = structuredClone(state);
    assert.deepEqual(
      state.players.map(({ name }) => name),
      seats.slice(0, min),
    );
    assert.equal(state.winner, null);
    assert.throws(
      () => play(game, state, 0, "unknown-action"),
      /no longer available/,
    );
    assert.deepEqual(state, original);
    const actor = state.players.findIndex((_, i) => game.actions(state, i).length);
    const [firstAction] = actionIds(game, state, actor);
    for (const invalidSeat of [-1, state.players.length, 0.5, "0"]) {
      assert.throws(
        () => play(game, state, invalidSeat, firstAction),
        /no longer available/,
      );
    }
    const next = play(game, state, actor, firstAction);
    assert.notEqual(next, state);
    assert.notDeepEqual(next, original);
    assert.deepEqual(state, original);
  });
}

test("Bahamut deals unique cards and omits the deck and other hands from views", () => {
  const state = bahamut.setup(seats.slice(0, 2));
  const [first, second] = state.players;
  assert.deepEqual(
    [first.hand.length, second.hand.length, state.deck.length],
    [5, 5, 6],
  );
  assert.deepEqual(
    new Set([...first.hand, ...second.hand, ...state.deck]),
    new Set(Object.keys(cards)),
  );
  const view = bahamut.view(state, 1);
  assert.deepEqual(view.deck, []);
  assert.equal(view.deckCount, 6);
  assert.deepEqual(view.players[0].hand, []);
  assert.equal(view.players[0].handCount, 5);
  assert.deepEqual(view.players[1].hand, second.hand);
});

function duelFixture({
  hand,
  field = [],
  opposingField = [],
  deck = [],
  discard = [],
}) {
  const state = bahamut.setup(seats.slice(0, 2));
  state.turn = 0;
  state.players[0].hand = hand;
  state.players[1].hand = [];
  state.players[0].field = field;
  state.players[1].field = opposingField;
  state.deck = deck;
  state.discard = discard;
  return state;
}

test("Bahamut announces a spell before cancellation and only then offers public targets", () => {
  const initial = duelFixture({
    hand: ["destroy"],
    field: ["baby"],
    opposingField: ["goblin"],
    deck: ["broom"],
  });
  const original = structuredClone(initial);
  const announced = play(bahamut, initial, 0, "play:destroy");
  assert.notEqual(announced, initial);
  assert.deepEqual(initial, original);
  assert.deepEqual(actionIds(bahamut, announced, 0), []);
  assert.deepEqual(actionIds(bahamut, announced, 1), ["allow", "cancel"]);
  assert.throws(
    () => play(bahamut, announced, 0, "choose:1:goblin"),
    /no longer available/,
  );

  const canceled = play(bahamut, announced, 1, "cancel");
  assert.deepEqual(
    canceled.players.map(({ books }) => books),
    [2, 1],
  );
  assert.equal(canceled.reserve, 3);

  const canceledForGood = play(bahamut, canceled, 0, "accept");
  assert.deepEqual(canceledForGood.players[1].field, ["goblin"]);
  assert.deepEqual(canceledForGood.discard, ["destroy"]);
  assert.equal(canceledForGood.turn, 1);

  const overturned = play(bahamut, canceled, 0, "counter");
  assert.equal(overturned.reserve, 5);
  assert.deepEqual(
    overturned.players.map(({ books }) => books),
    [0, 1],
  );
  assert.deepEqual(actionIds(bahamut, overturned, 0), [
    "choose:0:baby",
    "choose:1:goblin",
  ]);
  const resolved = play(bahamut, overturned, 0, "choose:1:goblin");
  assert.deepEqual(resolved.players[0].field, ["baby"]);
  assert.deepEqual(resolved.players[1].field, []);
  assert.deepEqual(resolved.discard, ["goblin", "destroy"]);
  assert.deepEqual(canceled.players[1].field, ["goblin"]);
});

test("Bahamut uses the remaining deck before recycling discard and excludes the resolving card", () => {
  const initial = duelFixture({
    hand: ["silvercat"],
    opposingField: ["baby"],
    deck: ["knife"],
    discard: ["baby", "goblin"],
  });
  const announced = play(bahamut, initial, 0, "play:silvercat");
  const drawing = play(bahamut, announced, 1, "allow");
  assert.equal(drawing.resolving, "silvercat");
  assert.equal(drawing.players[0].hand[0], "knife");
  assert.deepEqual(
    new Set(drawing.players[0].hand),
    new Set(["knife", "baby", "goblin"]),
  );
  assert.deepEqual(drawing.deck, []);
  assert.deepEqual(drawing.discard, []);

  const firstDiscard = play(bahamut, drawing, 0, "choose:baby");
  assert.deepEqual(firstDiscard.discard, ["baby"]);
  assert.equal(firstDiscard.resolving, "silvercat");
  const resolved = play(bahamut, firstDiscard, 0, "choose:goblin");
  assert.equal(resolved.resolving, null);
  assert.deepEqual(resolved.discard, ["baby", "goblin", "silvercat"]);
  assert.deepEqual(resolved.players[0].hand, ["knife"]);
  assert.equal(resolved.turn, 1);
  assert.equal(resolved.phase, "attack");
});

test("Bahamut offers the acting seat its inspection choices and keeps other decks private", () => {
  const initial = duelFixture({ hand: ["glasses"], deck: ["knife", "broom"] });
  const announced = play(bahamut, initial, 0, "play:glasses");
  const choosing = play(bahamut, announced, 1, "allow");
  assert.deepEqual(actionIds(bahamut, choosing, 1), []);
  assert.deepEqual(bahamut.view(choosing, 1).deck, []);
  assert.deepEqual(
    new Set(actionIds(bahamut, choosing, 0)),
    new Set(["choose:broom", "choose:knife"]),
  );
  const resolved = play(bahamut, choosing, 0, "choose:broom");
  assert.deepEqual(resolved.deck, []);
  assert.deepEqual(resolved.players[1].hand, ["knife"]);
  assert.deepEqual(resolved.players[0].hand, ["broom"]);
  assert.deepEqual(bahamut.view(resolved, 1).players[0].hand, []);
});

test("Bahamut ends the turn after the last play resolves and draws for the next player", () => {
  const initial = duelFixture({ hand: ["knife", "bahamut"], deck: ["broom"] });
  const announced = play(bahamut, initial, 0, "play:knife");
  assert.equal(announced.turn, 0);
  assert.equal(announced.plays, 0);
  assert.equal(announced.phase, "react");

  const resolved = play(bahamut, announced, 1, "allow");
  assert.equal(resolved.turn, 1);
  assert.equal(resolved.turnNumber, 2);
  assert.equal(resolved.plays, 2);
  assert.equal(resolved.phase, "play");
  assert.equal(resolved.players[1].life, 2);
  assert.deepEqual(resolved.players[1].hand, ["broom"]);
  assert.deepEqual(actionIds(bahamut, resolved, 0), []);
});

test("Bahamut skips reactions when the opponent has no books even if the active player does", () => {
  const initial = duelFixture({ hand: ["knife", "broom"] });
  initial.players[1].books = 0;
  initial.plays = 2;
  const resolved = play(bahamut, initial, 0, "play:knife");
  assert.equal(resolved.players[1].life, 2);
  assert.equal(resolved.resolving, null);
  assert.equal(resolved.turn, 0);
  assert.equal(resolved.plays, 1);
  assert.equal(resolved.phase, "play");
  assert.deepEqual(actionIds(bahamut, resolved, 1), []);
  assert.deepEqual(actionIds(bahamut, resolved, 0), ["play:broom", "end"]);
  assert.equal(initial.players[1].life, 4);
});

test("Bahamut waits for final card targets before automatically starting the next turn's attacks", () => {
  const initial = duelFixture({ hand: ["summon", "bahamut"], opposingField: ["baby"] });
  initial.players[1].books = 0;
  const choosing = play(bahamut, initial, 0, "play:summon");
  assert.equal(choosing.phase, "choice");
  assert.equal(choosing.turn, 0);
  assert.deepEqual(actionIds(bahamut, choosing, 0), ["choose:bahamut"]);
  const resolved = play(bahamut, choosing, 0, "choose:bahamut");
  assert.deepEqual(resolved.players[0].field, ["bahamut"]);
  assert.equal(resolved.turn, 1);
  assert.equal(resolved.phase, "attack");
  assert.deepEqual(actionIds(bahamut, resolved, 1), ["attack:baby"]);
});

test("Bahamut keeps the turn when the last card grants extra plays", () => {
  for (const id of ["hourglass", "blackcat"]) {
    const initial = duelFixture({ hand: [id, "knife"], deck: ["baby", "goblin"] });
    initial.players[1].books = 0;
    let resolved = play(bahamut, initial, 0, `play:${id}`);
    if (id === "blackcat") {
      assert.equal(resolved.phase, "choice");
      resolved = play(bahamut, resolved, 0, "choose:baby");
      resolved = play(bahamut, resolved, 0, "choose:goblin");
    }
    assert.equal(resolved.turn, 0);
    assert.equal(resolved.phase, "play");
    assert.equal(resolved.plays, id === "hourglass" ? 2 : 1);
    assert.ok(actionIds(bahamut, resolved, 0).includes("play:knife"));
  }
});

test("Bahamut trims an oversized hand before automatically ending an exhausted turn", () => {
  const initial = duelFixture({
    hand: ["glasses", "baby", "bahamut", "summon", "destroy", "crow", "dart"],
    deck: ["broom", "knife"],
  });
  initial.players[1].books = 0;
  const choosing = play(bahamut, initial, 0, "play:glasses");
  const trimming = play(bahamut, choosing, 0, "choose:knife");
  assert.equal(trimming.turn, 0);
  assert.equal(trimming.phase, "trim");
  assert.ok(actionIds(bahamut, trimming, 0).every((id) => id.startsWith("trim:")));
  const stillTrimming = play(bahamut, trimming, 0, "trim:baby");
  assert.equal(stillTrimming.phase, "trim");
  assert.equal(stillTrimming.turn, 0);
  const next = play(bahamut, stillTrimming, 0, "trim:bahamut");
  assert.equal(next.players[0].hand.length, 5);
  assert.equal(next.turn, 1);
  assert.deepEqual(next.players[1].hand, ["broom"]);
});

test("Bahamut automatically finishes a last card with no targets", () => {
  const initial = duelFixture({ hand: ["destroy"], deck: ["broom"] });
  initial.players[1].books = 0;
  const resolved = play(bahamut, initial, 0, "play:destroy");
  assert.equal(resolved.turn, 1);
  assert.equal(resolved.phase, "play");
  assert.equal(resolved.choice, null);
  assert.equal(resolved.resolving, null);
  assert.deepEqual(resolved.discard, ["destroy"]);
});

test("Bahamut stops on a winning last play without starting another turn", () => {
  const initial = duelFixture({ hand: ["knife"], opposingField: ["bahamut"], deck: ["broom"] });
  initial.players[1].books = 0;
  initial.players[1].life = 2;
  const resolved = play(bahamut, initial, 0, "play:knife");
  assert.equal(resolved.winner, "Ada");
  assert.equal(resolved.turn, 0);
  assert.equal(resolved.turnNumber, 1);
  assert.deepEqual(resolved.deck, ["broom"]);
  assert.deepEqual(actionIds(bahamut, resolved, 1), []);
});

test("shape matching accepts translated rotations and reflections without overlap", () => {
  const hook = [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 2],
  ];
  const bar = [
    [0, 0],
    [1, 0],
    [2, 0],
  ];
  const target = [
    [6, 4],
    [6, 5],
    [6, 6],
    [5, 6],
    [7, 4],
    [7, 5],
    [7, 6],
  ];
  const impossible = Array.from({ length: 7 }, (_, index) => [index, 0]);
  assert.equal(transforms(hook).length, 8);
  assert.equal(canFit(hook, bar, target), true);
  assert.equal(canFit(hook, bar, impossible), false);
});

test("Split privately tracks first selections and flips exactly the pieces that solve a puzzle", () => {
  const state = split.setup(seats.slice(0, 2));
  state.target = [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [3, 1],
    [4, 1],
  ];
  const original = structuredClone(state);
  const selected = play(split, state, 1, "piece:0");
  assert.deepEqual(split.view(selected, 0).selected, {});
  assert.deepEqual(split.view(selected, 1).selected, { 1: 0 });
  assert.throws(
    () => play(split, selected, 1, "piece:0"),
    /no longer available/,
  );

  const failed = play(split, selected, 1, "piece:2");
  assert.deepEqual(failed.locked, [1]);
  assert.deepEqual(actionIds(split, failed, 1), []);

  const afterFirst = play(split, failed, 0, "piece:0");
  const next = play(split, afterFirst, 0, "piece:1");
  assert.deepEqual(scores(next), [1, 0]);
  assert.deepEqual(
    next.pieces.map(({ face }) => face),
    [1, 1, 0, 0, 0, 0, 0, 0],
  );
  assert.equal(next.round, 2);
  assert.deepEqual(next.locked, []);
  assert.deepEqual(state, original);
});

test("Split views contain no information about the hidden reverse geometry", () => {
  const state = split.setup(seats.slice(0, 2));
  const otherBack = structuredClone(state);
  otherBack.pieces[0].sides[1] = [
    [0, 0],
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
  ];
  assert.deepEqual(split.view(state, 1), split.view(otherBack, 1));
});

test("Jelly keeps the duplicate card for the next seat after a bust", () => {
  const initial = jelly.setup(seats.slice(0, 2));
  const state = { ...initial, turn: 0, current: 0, deck: [7, 0, 1] };
  const first = play(jelly, state, 0, "take");
  const busted = play(jelly, first, 0, "take");
  assert.deepEqual(busted.run, []);
  assert.deepEqual(busted.discard, [0, 1]);
  assert.equal(busted.current, 0);
  assert.equal(busted.turn, 1);
  assert.deepEqual(scores(busted), [0, 0]);
  assert.deepEqual(jelly.view(busted, 1).deck, []);

  const finished = play(jelly, busted, 1, "take");
  assert.equal(finished.winner, "Bo");
  assert.deepEqual(scores(finished), [0, 1]);
});

test("Word Hive spends repeated letters only once per available copy and waits for review", () => {
  const state = mitsukaruta.setup(seats.slice(0, 3));
  state.phase = "race";
  state.piles = [
    ["X", "A"],
    ["Y", "P"],
    ["Z", "P"],
    ["Q", "L"],
    ["W", "E"],
    ["C", "P"],
    ["V", "T"],
  ];
  const claimed = play(mitsukaruta, state, 0, "word", "Apple");
  assert.deepEqual(claimed.claim.used, [0, 1, 2, 3, 4]);
  assert.deepEqual(actionIds(mitsukaruta, claimed, 0), []);
  const oneVote = play(mitsukaruta, claimed, 1, "yes");
  assert.deepEqual(scores(oneVote), [0, 0, 0]);
  assert.deepEqual(mitsukaruta.view(oneVote, 2).votes, { 1: null });
  const approved = play(mitsukaruta, oneVote, 2, "yes");
  assert.deepEqual(scores(approved), [5, 0, 0]);
  assert.deepEqual(approved.piles[5], ["C", "P"]);
  assert.deepEqual(mitsukaruta.view(approved, 2).piles[0], {
    letter: "X",
    count: 1,
  });
});

test("Pakumogu scores once for the first correct guess and the performer", () => {
  const state = pakumogu.setup(seats.slice(0, 3));
  state.turn = 0;
  state.hands = [[], [1], [2]];
  state.prompt = 0;
  assert.equal(pakumogu.view(state, 0).prompt, 0);
  assert.equal(pakumogu.view(state, 1).prompt, null);
  assert.deepEqual(pakumogu.view(state, 1).hands, [0, 1, 1]);

  const miming = play(pakumogu, state, 0, "ready");
  const missed = play(pakumogu, miming, 1, "guess:1");
  assert.deepEqual(scores(missed), [0, 0, 0]);
  assert.deepEqual(actionIds(pakumogu, missed, 1), []);
  assert.throws(
    () => play(pakumogu, missed, 1, "guess:0"),
    /no longer available/,
  );
  const guessed = play(pakumogu, missed, 2, "guess:0");
  assert.deepEqual(scores(guessed), [1, 0, 1]);
  assert.equal(guessed.turn, 1);
  assert.deepEqual(guessed.failed, []);
  assert.equal(pakumogu.view(guessed, 0).prompt, null);
  const nextPerformance = play(pakumogu, guessed, 1, "ready");
  assert.ok(!actionIds(pakumogu, nextPerformance, 0).includes("guess:0"));
  assert.throws(
    () => play(pakumogu, nextPerformance, 0, "guess:0"),
    /no longer available/,
  );
});

test("First Impressions hides ballots until reveal and awards a point for each match", () => {
  const state = henken.setup(seats.slice(0, 3));
  const volunteered = play(henken, state, 0, "vote:0");
  assert.deepEqual(henken.view(volunteered, 1).ballots, { 0: null });
  const onePointer = play(henken, volunteered, 1, "vote:0");
  assert.deepEqual(scores(onePointer), [0, 0, 0]);
  assert.throws(
    () => play(henken, onePointer, 1, "vote:2"),
    /no longer available/,
  );

  const revealed = play(henken, onePointer, 2, "vote:0");
  assert.equal(revealed.phase, "result");
  assert.deepEqual(scores(revealed), [2, 1, 1]);
  assert.deepEqual(henken.view(revealed, 1).ballots, { 0: 0, 1: 0, 2: 0 });
});

test("Rhyme Party scores only an approved performance and leaves a rejected card in play", () => {
  const state = rhyme.setup(seats.slice(0, 4));
  state.board[0] = { title: "fixture", value: 2 };
  const claimed = play(rhyme, state, 0, "claim:0");
  assert.deepEqual(actionIds(rhyme, claimed, 0), []);
  const oneReject = play(rhyme, claimed, 1, "no");
  const oneEach = play(rhyme, oneReject, 2, "yes");
  assert.deepEqual(rhyme.view(oneEach, 3).votes, { 1: null, 2: null });

  const approved = play(rhyme, oneEach, 3, "yes");
  assert.deepEqual(scores(approved), [2, 0, 0, 0]);
  assert.notEqual(approved.board[0].title, "fixture");
  const rejected = play(rhyme, oneEach, 3, "no");
  assert.deepEqual(scores(rejected), [0, 0, 0, 0]);
  assert.equal(rejected.board[0].title, "fixture");
});

test("Taboo Talk conceals the owner’s taboo and challenges need the required approvals", () => {
  const state = taboo.setup(seats.slice(0, 3));
  state.secrets = ["first secret", "second secret", "third secret"];
  const view = taboo.view(state, 1);
  assert.deepEqual(view.secrets, [
    "first secret",
    "Your secret taboo",
    "third secret",
  ]);
  assert.equal(Object.hasOwn(view, "endsAt"), false);
  const challenge = play(taboo, state, 1, "challenge");
  assert.deepEqual(actionIds(taboo, challenge, 1), []);
  const oneApproval = play(taboo, challenge, 0, "yes");
  const success = play(taboo, oneApproval, 2, "yes");
  assert.equal(success.winner, "Bo");
  const failure = play(taboo, oneApproval, 2, "no");
  assert.equal(failure.players[1].out, true);
  assert.equal(failure.winner, null);
  assert.equal(failure.phase, "talk");
});

test("group association guesses disclose the occupied set without revealing the assignment order", () => {
  const state = poiyone.setup(seats.slice(0, 3));
  state.parent = 0;
  const assigned = (indices) =>
    indices.reduce((s, index) => play(poiyone, s, 0, `assign:${index}`), state);
  const first = assigned([2, 0, 1]);
  const second = assigned([0, 2, 1]);
  assert.notDeepEqual(first.assignments, second.assignments);
  assert.deepEqual(poiyone.view(first, 1), poiyone.view(second, 1));

  const guesses = [2, 0, 1];
  const winning = guesses.reduce(
    (s, index) => play(poiyone, s, 1, `guess:${index}`),
    first,
  );
  assert.equal(winning.phase, "result");
  assert.match(winning.winner, /Everyone/);
  assert.deepEqual(poiyone.view(winning, 1).assignments, winning.assignments);
});

test("Taboo timer ends a pending vote and does not expose the countdown", () => {
  const s = taboo.setup(["A", "B", "C"]);
  const pending = taboo.reduce(s, { id: "flag:1" }, 0);
  const v = taboo.view(pending, 0);
  assert.equal(v.endsAt, undefined);
  assert.equal(v.startedAt, undefined);
  assert.equal(taboo.tick(pending, s.endsAt - 1), pending);
  const ended = taboo.tick(pending, s.endsAt);
  assert.equal(ended.winner, "A & B & C");
  assert.equal(ended.phase, "ended");
  assert.deepEqual(taboo.actions(ended, 0), []);
});

test("Taboo flagged players may vote; challengers cannot judge themselves", () => {
  const s = taboo.setup(["A", "B", "C"]);
  const flagged = taboo.reduce(s, { id: "flag:1" }, 0);
  assert.equal(taboo.actions(flagged, 1).length, 2);
  const challenge = taboo.reduce(s, { id: "challenge" }, 1);
  assert.equal(taboo.actions(challenge, 1).length, 0);
});

test("Every reducer rejects a nonexistent or noninteger player seat", () => {
  for (const game of [bahamut, jelly, mitsukaruta, split, ...partyGames]) {
    const state = game.setup(seats.slice(0, game.players[0]));
    const action = game.actions(state, 0)[0];
    for (const index of [-1, 0.5, 999])
      assert.throws(
        () => game.reduce(state, action, index),
        /no longer available/,
      );
  }
});
test("Fairy’s Glasses choices reveal membership without revealing deck order", () => {
  const state = duelFixture({
    hand: ["glasses"],
    deck: ["knife", "broom", "baby"],
  });
  const resolving = play(
    bahamut,
    play(bahamut, state, 0, "play:glasses"),
    1,
    "allow",
  );
  const reversed = structuredClone(resolving);
  reversed.deck.reverse();
  assert.deepEqual(bahamut.actions(resolving, 0), bahamut.actions(reversed, 0));
});
test("Pakumogu removes a won picture from later public choices", () => {
  let state = pakumogu.setup(seats.slice(0, 3));
  const id = state.prompt;
  const performer = state.turn;
  state = play(pakumogu, state, performer, "ready");
  state = play(pakumogu, state, (performer + 1) % 3, "guess:" + id);
  assert(state.claimed.includes(id));
  state = play(pakumogu, state, state.turn, "ready");
  const guesser = (state.turn + 1) % 3;
  assert(!actionIds(pakumogu, state, guesser).includes("guess:" + id));
});
test("Taboo timer ends even while a challenge vote is pending", () => {
  const start = taboo.setup(seats.slice(0, 3));
  const pending = play(taboo, start, 0, "challenge");
  assert.equal(taboo.tick(pending, pending.endsAt - 1), pending);
  const final = taboo.tick(pending, pending.endsAt);
  assert.equal(final.phase, "ended");
  assert.equal(final.winner, "Ada & Bo & Cleo");
  assert.equal(pending.winner, null);
});
test("Flagged Taboo player can vote and the threshold counts all players", () => {
  let state = taboo.setup(seats.slice(0, 3));
  state = play(taboo, state, 0, "flag:1");
  assert(actionIds(taboo, state, 1).includes("yes"));
  state = play(taboo, state, 0, "yes");
  state = play(taboo, state, 1, "no");
  state = play(taboo, state, 2, "yes");
  assert.equal(state.players[1].out, true);
});
