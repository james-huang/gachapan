import assert from "node:assert/strict";
import { test } from "node:test";
import bahamut from "../games/bahamut.js";
import jelly from "../games/jelly.js";
import wordHive from "../games/mitsukaruta.js";
import { pakumogu, poiyone } from "../games/party.js";
import { privacyKey } from "../js/privacy.js";

const names = ["Host", "Guest 1", "Guest 2", "Guest 3", "Guest 4", "Guest 5", "Guest 6"];

for (const game of [bahamut, jelly, wordHive, pakumogu, poiyone]) {
  test(`${game.id} can start with any seat without changing player identities`, (t) => {
    for (let count = game.players[0]; count <= game.players[1]; count++) {
      for (let starter = 0; starter < count; starter++) {
        t.mock.method(Math, "random", () => (starter + 0.5) / count);
        const state = game.setup(names.slice(0, count));
        assert.equal(game.id === "poiyone" ? state.parent : state.turn, starter);
        assert.deepEqual(state.players.map(player => player.name), names.slice(0, count));
        for (let seat = 0; seat < count; seat++) {
          assert.equal(game.actions(state, seat).length > 0, seat === starter);
          assert.equal(game.view(state, seat).players[seat].name, names[seat]);
        }
        if (game.id === "bahamut") {
          assert.equal(state.turnNumber, 1);
          assert.equal(state.plays, 1);
          assert.ok(state.players.every(player => player.hand.length === 5));
          const next = game.reduce(state, { id: "end" }, starter);
          assert.equal(next.turn, (starter + 1) % count);
          assert.equal(next.plays, 2);
          assert.equal(next.players[next.turn].hand.length, 6);
        }
        if (game.id === "pakumogu") {
          assert.equal(state.hands[starter].length, Math.floor(18 / count) - 1);
          for (let seat = 0; seat < count; seat++) {
            assert.equal(game.view(state, seat).prompt, seat === starter ? state.prompt : null);
          }
        }
        if (game.id === "poiyone") {
          const assigned = game.reduce(state, { id: "assign:0" }, starter);
          const child = (starter + 1) % count;
          assert.deepEqual(game.view(assigned, child).assignments, {});
          assert.deepEqual(game.view(assigned, starter).assignments, { 0: 0 });
          assert.notEqual(privacyKey(game, assigned, starter), null);
          assert.equal(privacyKey(game, assigned, child), null);
          assert.equal(game.describe(state)[1].value, names[starter]);
          let guessing = assigned;
          for (let i = 1; i < count; i++) {
            guessing = game.reduce(guessing, { id: `assign:${i}` }, starter);
          }
          assert.equal(guessing.phase, "guess");
          assert.deepEqual(game.actions(guessing, starter), []);
          assert.ok(game.actions(guessing, child).length > 0);
        }
        t.mock.restoreAll();
      }
    }
  });
}

test("Word Hive visits every opening seat once even when it wraps past the host", (t) => {
  t.mock.method(Math, "random", () => 0.99);
  for (let count = 2; count <= 6; count++) {
    let state = wordHive.setup(names.slice(0, count));
    const visited = [];
    const cardCount = state.piles.flat().length;
    for (let i = 0; i < count; i++) {
      assert.equal(state.phase, "opening");
      visited.push(state.turn);
      state = wordHive.reduce(state, wordHive.actions(state, state.turn)[0], state.turn);
    }
    assert.equal(new Set(visited).size, count);
    assert.equal(state.phase, "race");
    assert.equal(state.piles.flat().length, cardCount - count);
  }
});

test("older Word Hive and association saves retain their opening behavior", () => {
  let state = wordHive.setup(names.slice(0, 3));
  delete state.openingRemaining;
  state.turn = 1;
  for (const seat of [1, 2]) {
    state = wordHive.reduce(state, wordHive.actions(state, seat)[0], seat);
  }
  assert.equal(state.phase, "race");
  const association = poiyone.setup(names.slice(0, 3));
  delete association.parent;
  assert.ok(poiyone.actions(association, 0).length > 0);
  assert.deepEqual(poiyone.actions(association, 1), []);
  assert.notEqual(privacyKey(poiyone, association, 0), null);
});
