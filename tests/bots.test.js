import assert from 'node:assert/strict';
import { test } from 'node:test';
import { games, byId } from '../js/catalog.js';
import { normalizeBotSeats, chooseBotMove, nextBotDecision, publicBotCue, botNote } from '../js/bots.js';

test('bot metadata accepts valid unique seats and keeps a human on imported tables', () => {
  assert.deepEqual(normalizeBotSeats(undefined, 3), []);
  assert.deepEqual(normalizeBotSeats([2, 2, -1, 1.5, '1', 20], 3), [2]);
  assert.deepEqual(normalizeBotSeats([2, 1, 0], 3), [1, 2]);
  assert.deepEqual(normalizeBotSeats([0], 3), [0]);
});

test('every playable game has a policy and explanatory note, with immutable state', () => {
  for (const game of games) {
    const state = game.setup(['Ada', 'Bo', 'Cleo'].slice(0, game.players[0]));
    const original = structuredClone(state);
    assert.ok(botNote(game.id), game.id);
    for (let seat = 0; seat < state.players.length; seat++) {
      const move = chooseBotMove(game, state, seat, { random: () => 0.5 });
      if (move) assert.doesNotThrow(() => game.reduce(state, move, seat), game.id);
    }
    assert.deepEqual(state, original, game.id);
    assert.equal(chooseBotMove(game, { ...state, winner: 'Finished' }, 0), null);
  }
});

test('scheduler rotates simultaneous bot seats and never plays a human seat', () => {
  const game = byId.henken;
  const state = game.setup(['Ada', 'Bo', 'Cleo']);
  assert.equal(nextBotDecision(game, state, [1, 2], { cursor: 0 }).seat, 1);
  assert.equal(nextBotDecision(game, state, [1, 2], { cursor: 2 }).seat, 2);
  const decision = nextBotDecision(game, state, [2], { cursor: 0 });
  const next = game.reduce(state, decision.move, decision.seat);
  assert.equal(nextBotDecision(game, next, [2]).move, null);
  assert.deepEqual(nextBotDecision(game, state, []).waiting, []);
});

test('bot judgments on a human performance wait for assistance', () => {
  const game = byId.rhyme;
  const initial = game.setup(['Ada', 'Bo', 'Cleo']);
  const state = game.reduce(initial, { id: 'claim:0' }, 0);
  assert.equal(publicBotCue(game, state, [1, 2]), null);
  const decision = nextBotDecision(game, state, [1, 2]);
  assert.equal(decision.move, null);
  assert.deepEqual(decision.waiting, [1, 2]);
  const voted = game.reduce(state, { id: 'yes' }, 1);
  assert.deepEqual(nextBotDecision(game, voted, [1, 2]).waiting, [2]);
});

test('written food cues are public only for bot performers and survive ready transitions', () => {
  const game = byId.pakumogu;
  const state = game.setup(['Ada', 'Bo', 'Cleo']);
  state.turn = 1;
  state.prompt = 0;
  const cue = publicBotCue(game, state, [1, 2]);
  assert.equal(cue.seat, 1);
  assert.ok(cue.text.length > 20);
  assert.equal(publicBotCue(game, state, [2]), null);
  const ready = chooseBotMove(game, state, 1);
  const next = game.reduce(state, ready, 1);
  assert.deepEqual(publicBotCue(game, next, [1, 2]), cue);
  assert.equal(chooseBotMove(game, next, 2), null);
  assert.deepEqual(chooseBotMove(game, next, 2, { cue: cue.text }), { id: 'guess:0' });
  assert.equal(publicBotCue(game, { ...next, winner: 'Done' }, [1, 2]), null);
});

test('Taboo bot text never exposes the human viewer’s hidden taboo', () => {
  const game = byId.taboo;
  const state = game.setup(['Ada', 'Bo']);
  const cue = publicBotCue(game, state, [1]);
  assert.ok(cue?.text);
  state.secrets[0] = 'PRIVATE_TEST_SECRET';
  assert.deepEqual(publicBotCue(game, state, [1]), cue);
  assert.ok(!cue.text.includes('PRIVATE_TEST_SECRET'));
  assert.equal(nextBotDecision(game, state, [1]).move, null);
});
