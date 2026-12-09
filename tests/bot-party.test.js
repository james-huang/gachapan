import assert from "node:assert/strict";
import { test } from "node:test";
import { rhyme, pakumogu, henken, taboo, poiyone } from "../games/party.js";
import { chooseParty, partyBotCue, partyBotNote } from "../js/bots/party.js";

const names = ["Ada", "Bo", "Cleo", "Dan", "Eli", "Flo", "Gil", "Hana"];
function choice(game, state, seat, options) {
  const view = game.view(state, seat);
  const before = structuredClone(view);
  const actions = game.actions(state, seat);
  const result = chooseParty(view, seat, actions, options);
  assert.deepEqual(view, before, "a bot must not mutate its view");
  if (result) assert.ok(actions.some(action => action.id === result.id));
  return result;
}

test("Rhyme bots perform public written verses and complete a match", () => {
  let state = rhyme.setup(names.slice(0, 3)), cue = null;
  for (let step = 0; step < 150 && !state.winner; step++) {
    const seat = state.players.findIndex((_, index) => rhyme.actions(state, index).length);
    const action = choice(rhyme, state, seat, {cue});
    assert.ok(action);
    state = rhyme.reduce(state, action, seat);
    cue = state.phase === "vote"
      ? partyBotCue(rhyme.view(state, state.claim.player), state.claim.player) : null;
    if (cue) assert.ok(cue.includes(state.board[state.claim.index].title));
  }
  assert.ok(state.winner);
});

test("Rhyme bots require assistance to judge unheard human performances", () => {
  let state = rhyme.setup(names.slice(0, 2));
  state = rhyme.reduce(state, {id: "claim:0"}, 0);
  assert.equal(choice(rhyme, state, 1), null);
  assert.deepEqual(choice(rhyme, state, 1, {observedVerdict: false}), {id: "no"});
});

test("a written Rhyme performance ends its lines with the claimed word and its rhyme", () => {
  const state = rhyme.setup(names.slice(0, 2));
  state.board[0] = {title: "ocean", value: 2};
  const claimed = rhyme.reduce(state, {id: "claim:0"}, 0);
  const cue = partyBotCue(rhyme.view(claimed, 0), 0);
  const lines = cue.split("\n");
  assert.match(lines[1], /\bocean;$/);
  assert.match(lines[2], /\bmotion\.$/);
  assert.deepEqual(choice(rhyme, claimed, 1, {cue}), {id: "yes"});
  assert.equal(choice(rhyme, claimed, 1, {cue: "A placeholder without a rhyme"}), null);
});

test("Pakumogu bots interpret public text gestures without accessing the prompt", () => {
  let state = pakumogu.setup(names.slice(0, 3)), cue = null;
  for (let step = 0; step < 100 && !state.winner; step++) {
    if (state.phase === "perform")
      cue = partyBotCue(pakumogu.view(state, state.turn), state.turn);
    const seat = state.players.findIndex((_, index) => pakumogu.actions(state, index).length);
    if (state.phase === "guess") {
      assert.equal(pakumogu.view(state, seat).prompt, null);
      assert.equal(partyBotCue(pakumogu.view(state, seat), seat), null);
    }
    const action = choice(pakumogu, state, seat, {cue});
    assert.ok(action);
    state = pakumogu.reduce(state, action, seat);
  }
  assert.ok(state.winner);
  assert.equal(state.claimed.length, 18);
});

test("Pakumogu bots wait for assistance when they cannot see a human mime", () => {
  let state = pakumogu.setup(names.slice(0, 3));
  const seat = (state.turn + 1) % state.players.length;
  state = pakumogu.reduce(state, {id: "ready"}, state.turn);
  assert.equal(choice(pakumogu, state, seat), null);
});

test("First Impressions bots use public prompt/name associations and finish", () => {
  let state = henken.setup(names.slice(0, 4));
  for (let step = 0; step < 50 && !state.winner; step++) {
    const seat = state.players.findIndex((_, index) => henken.actions(state, index).length);
    const action = choice(henken, state, seat);
    assert.ok(action);
    state = henken.reduce(state, action, seat);
  }
  assert.ok(state.winner);
});

test("Poiyone bots find a shared association using only the public occupied set", () => {
  for (let count = 2; count <= 6; count++) {
    let state = poiyone.setup(names.slice(0, count));
    for (let step = 0; step < count * 2; step++) {
      const seat = state.players.findIndex((_, index) => poiyone.actions(state, index).length);
      if (state.phase === "guess")
        assert.deepEqual(poiyone.view(state, seat).assignments, {});
      const action = choice(poiyone, state, seat);
      assert.ok(action);
      state = poiyone.reduce(state, action, seat);
    }
    assert.equal(state.winner, "Everyone · perfect match");
  }
});

test("Taboo bots never invent breaches, taboo guesses, or observed judgments", () => {
  let state = taboo.setup(names.slice(0, 3));
  for (let seat = 0; seat < 3; seat++) {
    assert.equal(choice(taboo, state, seat), null);
    assert.equal(taboo.view(state, seat).secrets[seat], "Your secret taboo");
  }
  state = taboo.reduce(state, {id: "flag:1"}, 0);
  assert.equal(choice(taboo, state, 2), null);
  assert.deepEqual(choice(taboo, state, 2, {observedVerdict: true}), {id: "yes"});
  state.endsAt = Date.now() - 1;
  state = taboo.tick(state);
  assert.equal(state.winner, names.slice(0, 3).join(" & "));
  assert.equal(choice(taboo, state, 0), null);
});

test("Taboo conversation is public text independent of all hidden taboos", () => {
  const state = taboo.setup(names.slice(0, 3));
  const view = taboo.view(state, 1);
  const cue = partyBotCue(view, 1);
  assert.equal(typeof cue, "string");
  const changedSecrets = {...view, secrets: ["changed A", "changed B", "changed C"]};
  assert.equal(partyBotCue(changedSecrets, 1), cue);
  assert.notEqual(partyBotCue({...view, round: view.round + 1}, 1), cue);
  assert.notEqual(partyBotCue(view, 2), cue);
  assert.equal(partyBotCue({...view, phase: "vote"}, 1), null);
  const outView = structuredClone(view);
  outView.players[1].out = true;
  assert.equal(partyBotCue(outView, 1), null);
  assert.equal(partyBotCue({...view, winner: "Ada"}, 1), null);
  assert.match(partyBotNote("taboo"), /written conversation/);
});

test("every party game explains its local bot capabilities", () => {
  for (const game of [rhyme, pakumogu, henken, taboo, poiyone]) {
    assert.equal(typeof partyBotNote(game.id), "string");
    const state = game.setup(names.slice(0, game.players[0]));
    assert.equal(chooseParty(game.view(state, 0), 0, []), null);
  }
});
