import assert from "node:assert/strict";
import { test } from "node:test";
import bahamut from "../games/bahamut.js";
import { chooseBahamut } from "../js/bots/bahamut.js";

function fixture(n = 2) {
  const s = bahamut.setup(["Ada", "Bo", "Cleo", "Dan"].slice(0, n));
  s.turn = 0; s.plays = 2; s.deck = []; s.discard = [];
  for (const pl of s.players) { pl.hand = []; pl.field = []; }
  return s;
}
const choose = (s, p = s.turn) => chooseBahamut(bahamut.view(s, p), p, bahamut.actions(s, p), { random: () => 0 });

test("Bahamut bot seeks a lethal knife and avoids reflected self-elimination", () => {
  const s = fixture(3);
  s.phase = "choice"; s.resolving = "knife"; s.choice = { kind: "target", effect: "knife" };
  s.players[0].life = 2; s.players[1].field = ["goblin"]; s.players[2].life = 2;
  assert.equal(choose(s).id, "target:2");
  s.phase = "play"; s.choice = null; s.players[0].hand = ["knife"];
  s.players[2].field = ["goblin"];
  assert.equal(choose(s).id, "end");
});

test("Bahamut bot summons the adult and attacks with it before a reflected baby", () => {
  const s = fixture();
  s.players[0].hand = ["bahamut", "summon", "baby"];
  assert.equal(choose(s).id, "play:summon");
  s.phase = "choice"; s.choice = { kind: "summon" }; s.resolving = "summon";
  assert.equal(choose(s).id, "choose:bahamut");
  s.phase = "attack"; s.attacks = ["baby", "bahamut"];
  s.players[0].life = 1; s.players[1].field = ["goblin"];
  assert.equal(choose(s).id, "attack:bahamut");
  assert.equal(bahamut.reduce(s, choose(s), 0).winner, "Ada");
});

test("Bahamut bot removes an opposing adult rather than its own creatures", () => {
  const s = fixture(3);
  s.phase = "choice"; s.choice = { kind: "destroy" }; s.resolving = "destroy";
  s.players[0].field = ["bahamut"]; s.players[1].field = ["baby"]; s.players[2].field = ["bahamut"];
  assert.equal(choose(s).id, "choose:2:bahamut");
});

test("Bahamut bot uses public board advantage to decide whether to swap", () => {
  const s = fixture();
  s.players[0].hand = ["swap"];
  s.players[0].field = ["bahamut"]; s.players[1].field = ["baby"];
  assert.equal(choose(s).id, "end");
  s.players[0].field = ["baby"]; s.players[1].field = ["bahamut"];
  assert.equal(choose(s).id, "play:swap");
});

test("Bahamut bot saves books for threats and counters an adult summoning", () => {
  const s = fixture();
  s.phase = "react"; s.resolving = "broom";
  assert.equal(choose(s, 1).id, "allow");
  s.resolving = "summon";
  assert.equal(choose(s, 1).id, "cancel");
  s.phase = "counter"; s.players[0].hand = ["bahamut"];
  assert.equal(choose(s).id, "counter");
});

test("Bahamut bot trims expendable cards while preserving the summon combo", () => {
  const s = fixture(); s.phase = "trim";
  s.players[0].hand = ["bahamut", "summon", "knife", "baby", "goblin", "broom"];
  s.reserve = 0;
  assert.equal(choose(s).id, "trim:broom");
});

test("Bahamut bot uses search availability and ignores impossible Crystal guesses", () => {
  const s = fixture();
  s.players[0].hand = ["bahamut"]; s.deck = ["summon", "knife", "broom"];
  s.phase = "choice"; s.resolving = "glasses"; s.choice = { kind: "glasses" };
  assert.equal(choose(s).id, "choose:summon");
  s.resolving = "crystal"; s.choice = { kind: "crystal", target: 1 };
  s.discard = ["summon", "knife", "revive", "destroy", "baby", "goblin", "swap"];
  assert.notEqual(choose(s).id, "choose:bahamut");
});

test("Bahamut bot decisions are unchanged by hidden hands, deck order and private votes", () => {
  const s = fixture(3); s.players[0].hand = ["baby", "knife"];
  s.players[1].hand = ["summon"]; s.players[2].hand = ["bahamut"];
  s.deck = ["dart", "crystal", "goblin"];
  const other = structuredClone(s);
  other.players[1].hand = ["broom"]; other.players[2].hand = ["hourglass"];
  other.deck.reverse();
  assert.deepEqual(choose(s), choose(other));
  s.phase = other.phase = "react"; s.resolving = other.resolving = "summon";
  s.cancelVotes = { 1: true }; other.cancelVotes = { 1: false };
  assert.deepEqual(choose(s, 2), choose(other, 2));
});

test("Bahamut bots finish complete 2–4 player matches through legal filtered decisions", t => {
  let seed = 1;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  t.mock.method(globalThis.crypto, "getRandomValues", values => {
    for (let i = 0; i < values.length; i++) values[i] = Math.floor(random() * 0x100000000);
    return values;
  });
  for (const n of [2, 3, 4]) {
    for (let run = 0; run < 8; run++) {
      seed = 100 * n + run + 1;
      let s = bahamut.setup(["Ada", "Bo", "Cleo", "Dan"].slice(0, n));
      s.turn = run % n;
      for (let step = 0; step < 1500 && !s.winner; step++) {
        const p = s.players.findIndex((_, i) => bahamut.actions(s, i).length);
        assert.ok(p >= 0, `No available seat in ${s.phase}`);
        const view = bahamut.view(s, p), actions = bahamut.actions(s, p);
        const before = structuredClone(view);
        const action = chooseBahamut(view, p, actions, { random });
        assert.deepEqual(view, before, "bot must not mutate its view");
        assert.ok(actions.some(a => a.id === action?.id));
        s = bahamut.reduce(s, action, p);
      }
      assert.ok(s.winner, `${n}-player match did not finish`);
    }
  }
  assert.equal(chooseBahamut({ players: [] }, 0, []), null);
});
