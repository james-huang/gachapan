import assert from "node:assert/strict";
import { test } from "node:test";
import { decisionKey, isCurrentAction } from "../js/session.js";

function moveFrom(state, seq = 0, matchId = "room-game-1") {
  return { matchId, seq, window: decisionKey(state) };
}

test("independent votes and ballots stay within one decision", () => {
  const voting = {
    game: "rhyme",
    phase: "vote",
    round: 2,
    claim: { player: 0, index: 1 },
    votes: {},
  };
  const secondVote = moveFrom(voting);
  assert.ok(
    isCurrentAction(
      { ...voting, votes: { 1: true } },
      secondVote,
      secondVote.matchId,
      0,
    ),
  );
  assert.ok(
    !isCurrentAction(
      { ...voting, phase: "claim" },
      secondVote,
      secondVote.matchId,
      0,
    ),
  );

  const ballot = { game: "henken", phase: "vote", round: 3, ballots: {} };
  const secondBallot = moveFrom(ballot);
  assert.ok(
    isCurrentAction(
      { ...ballot, ballots: { 0: 1 } },
      secondBallot,
      secondBallot.matchId,
      0,
    ),
  );
});

test("another player can select a Split piece, but the next puzzle invalidates old moves", () => {
  const puzzle = {
    game: "split",
    round: 4,
    target: [
      [0, 0],
      [1, 0],
    ],
    selected: {},
    locked: [],
  };
  const packet = moveFrom(puzzle);
  const otherPlayerSelected = { ...puzzle, selected: { 0: 3 } };
  assert.ok(isCurrentAction(otherPlayerSelected, packet, packet.matchId, 0));
  assert.ok(
    !isCurrentAction(
      { ...otherPlayerSelected, round: 5 },
      packet,
      packet.matchId,
      0,
    ),
  );
});

test("a repeated move and a move from an older match are rejected", () => {
  const state = { game: "split", round: 1, selected: {} };
  const packet = moveFrom(state, 3);
  assert.ok(isCurrentAction(state, packet, packet.matchId, 3));
  assert.ok(!isCurrentAction(state, packet, packet.matchId, 4));
  assert.ok(!isCurrentAction(state, packet, "room-game-2", 3));
});

test("Word Hive keys include the visible letters and hide buried letters", () => {
  const board = {
    game: "mitsukaruta",
    phase: "race",
    piles: [["X", "A"], ["Y", "B"], []],
  };
  const previous = moveFrom(board);
  assert.ok(
    isCurrentAction(
      { ...board, piles: [["Q", "A"], ["Z", "B"], []] },
      previous,
      previous.matchId,
      0,
    ),
  );
  assert.ok(
    !isCurrentAction(
      { ...board, piles: [["X"], ["Y", "B"], []] },
      previous,
      previous.matchId,
      0,
    ),
  );
});
