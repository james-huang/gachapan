import assert from "node:assert/strict";
import { test } from "node:test";
import bahamut, { cards } from "../games/bahamut.js";

const play = (s, p, id) => bahamut.reduce(s, { id }, p);
function fixture(count = 2) {
  const s = bahamut.setup(["Ada", "Bo", "Cleo"].slice(0, count));
  s.turn = 0;
  s.plays = 2;
  s.players.forEach(p => { p.books = 0; p.hand = []; p.field = []; });
  s.deck = ["broom", "hourglass"];
  s.discard = [];
  return s;
}
const context = (s, viewer = 0) => bahamut.table(bahamut.view(s, viewer), viewer).find(t => t.kind === "last-move");

test("a winning Flying Knife stays visible with its damage after leaving the resolving area", () => {
  const s = fixture();
  s.players[0].hand = ["knife"];
  s.players[1].life = 2;
  s.players[1].books = 1;
  const announced = play(s, 0, "play:knife");
  assert.equal(context(announced), undefined);
  assert.ok(bahamut.table(announced, 0).some(t => t.kind === "resolving"));
  const ended = play(announced, 1, "allow");
  assert.equal(ended.winner, "Ada");
  assert.equal(ended.resolving, null);
  assert.ok(ended.discard.includes("knife"));
  assert.equal(context(ended).title, "Last card played · Ada");
  assert.deepEqual(context(ended).cards, [cards.knife]);
  assert.match(context(ended).description, /Bo takes 2 damage \(0 life left\) and is eliminated/);
  assert.deepEqual(context(ended, 0), context(ended, 1));
  assert.equal(announced.lastMove.status, "pending");
});

test("the last move survives a turn change and is replaced by the next played card", () => {
  const s = fixture();
  s.players[0].hand = ["knife"];
  s.plays = 1;
  const nextTurn = play(s, 0, "play:knife");
  assert.equal(nextTurn.turn, 1);
  assert.equal(context(nextTurn).cards[0].title, "Flying Knife");
  assert.match(context(nextTurn).description, /Bo takes 2 damage \(2 life left\)/);
  const nextMove = play(nextTurn, 1, "play:hourglass");
  assert.equal(context(nextMove).title, "Last card played · Bo");
  assert.equal(context(nextMove).cards[0].title, "Starfall Hourglass");
  assert.equal(context(bahamut.setup(["Ada", "Bo"])), undefined);
});

test("a lethal creature attack stays visible after the game ends", () => {
  const s = fixture(3);
  s.players[0].field = ["bahamut"];
  s.phase = "attack";
  s.attacks = ["bahamut"];
  const ended = play(s, 0, "attack:bahamut");
  assert.equal(ended.winner, "Ada");
  assert.equal(context(ended).title, "Last attack · Ada");
  assert.deepEqual(context(ended).cards, [cards.bahamut]);
  for (const name of ["Bo", "Cleo"]) assert.ok(context(ended).description.includes(`${name} takes 4 damage (0 life left) and is eliminated`));
});

test("reflected lethal damage explains why the attacker lost", () => {
  const s = fixture();
  s.players[0].hand = ["knife"];
  s.players[0].life = 2;
  s.players[1].field = ["goblin"];
  const ended = play(s, 0, "play:knife");
  assert.equal(ended.winner, "Bo");
  assert.match(context(ended).description, /Bo reflects 2 damage back to Ada/);
  assert.match(context(ended).description, /Ada takes 2 damage \(0 life left\) and is eliminated/);
  assert.deepEqual(context(ended).cards, [cards.knife]);
});

test("a simultaneous elimination retains the attack and both damage results", () => {
  const s = fixture(3);
  s.players[0].field = ["baby"];
  s.players[1].field = ["goblin"];
  s.players[0].life = s.players[2].life = 1;
  s.phase = "attack";
  s.attacks = ["baby"];
  const ended = play(s, 0, "attack:baby");
  assert.equal(ended.winner, "Bo");
  assert.deepEqual(context(ended).cards, [cards.baby]);
  for (const name of ["Ada", "Cleo"]) assert.ok(context(ended).description.includes(`${name} takes 1 damage (0 life left) and is eliminated`));
});

test("a canceled card remains visible without implying that its effect resolved", () => {
  const s = fixture();
  s.players[0].hand = ["knife"];
  s.players[1].books = 1;
  const canceled = play(play(play(s, 0, "play:knife"), 1, "cancel"), 0, "accept");
  assert.equal(canceled.players[1].life, 4);
  assert.equal(context(canceled).description, "Canceled; its effect did not resolve.");
  assert.deepEqual(context(canceled).cards, [cards.knife]);
});

test("an older saved resolving card acquires a retained public move when it finishes", () => {
  const s = fixture(3);
  delete s.lastMove;
  s.resolving = "knife";
  s.phase = "choice";
  s.choice = { kind: "target", effect: "knife" };
  const resolved = play(s, 0, "target:1");
  assert.deepEqual(context(resolved).cards, [cards.knife]);
  assert.match(context(resolved).description, /Bo takes 2 damage/);
});
