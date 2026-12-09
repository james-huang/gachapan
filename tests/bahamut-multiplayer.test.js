import assert from 'node:assert/strict';
import { test } from 'node:test';
import bahamut, { cards } from '../games/bahamut.js';
import { decisionKey, isCurrentAction } from '../js/session.js';
import { resultMarkup } from '../js/result.js';

const names = ['Ada', 'Bo', 'Cleo', 'Dan'];
const move = (s, p, id) => bahamut.reduce(s, { id }, p);
const ids = (s, p) => bahamut.actions(s, p).map(a => a.id);
function fixture(count = 4) {
  const s = bahamut.setup(names.slice(0, count));
  for (const p of s.players) { p.hand = []; p.field = []; }
  s.deck = []; s.discard = []; s.plays = 2; s.turn = 0;
  return s;
}
function attack(s, id = 'baby') {
  s.phase = 'attack'; s.attacks = [...s.players[s.turn].field.filter(x => x === 'baby' || x === 'bahamut')];
  return move(s, s.turn, `attack:${id}`);
}
function noBooks(s) { for (const p of s.players) p.books = 0; }

for (const count of [2, 3, 4]) {
  test(`Bahamut ${count}-player setup preserves exact card and Book quantities`, () => {
    const s = bahamut.setup(names.slice(0, count));
    const copies = count === 2 ? 1 : 2;
    const all = [...s.deck, ...s.players.flatMap(p => p.hand)];
    assert.equal(all.length, 16 * copies);
    for (const id of Object.keys(cards)) assert.equal(all.filter(x => x === id).length, copies);
    assert.equal(s.deck.length, 16 * copies - 5 * count);
    assert.ok(s.players.every(p => p.life === 4 && p.books === 2 && p.hand.length === 5));
    assert.equal(s.reserve, 2);
    assert.equal(s.plays, 1);
  });
}

test('blind cancellation hides choices and spends exactly one randomly selected volunteer Book', t => {
  let s = fixture();
  s.players[0].hand = ['knife'];
  s = move(s, 0, 'play:knife');
  const announced = structuredClone(s);
  assert.deepEqual([1, 2, 3].map(p => ids(s, p)), Array(3).fill(['allow', 'cancel']));
  assert.deepEqual(ids(s, 0), []);
  assert.equal(s.choice, null);
  s = move(s, 1, 'cancel');
  assert.equal(s.phase, 'react');
  assert.deepEqual(s.players.map(p => p.books), [2, 2, 2, 2]);
  assert.deepEqual(s.log, announced.log);
  assert.deepEqual(ids(s, 1), []);
  assert.throws(() => move(s, 1, 'allow'), /no longer available/);
  const passedInstead = structuredClone(s); passedInstead.cancelVotes[1] = false;
  for (const p of [0, 2, 3]) {
    assert.deepEqual(bahamut.view(s, p), bahamut.view(passedInstead, p));
    assert.deepEqual(bahamut.actions(s, p), bahamut.actions(passedInstead, p));
  }
  assert.equal(bahamut.view(s, 1).cancelVotes[1], true);
  s = move(s, 2, 'allow');
  // With two volunteers this swaps seat 3 to the front, proving seat 1 is not automatically charged.
  t.mock.method(globalThis.crypto, 'getRandomValues', values => { values.fill(0); return values; });
  s = move(s, 3, 'cancel');
  assert.equal(s.phase, 'counter');
  assert.deepEqual(s.players.map(p => p.books), [2, 2, 2, 1]);
  assert.equal(s.reserve, 3);
  assert.deepEqual(s.cancelVotes, {});
  assert.match(s.log.at(-1), /^Dan spends/);
  assert.deepEqual(ids(s, 1), []);
  assert.equal(s.choice, null);
  const overturned = move(s, 0, 'counter');
  assert.equal(overturned.phase, 'choice');
  assert.equal(overturned.choice.kind, 'target');
  assert.deepEqual(overturned.players.map(p => p.books), [0, 2, 2, 1]);
  assert.equal(overturned.reserve, 5);
  for (const p of [1, 2, 3]) assert.deepEqual(ids(overturned, p), []);
  const accepted = move(s, 0, 'accept');
  assert.deepEqual(accepted.discard, ['knife']);
  assert.equal(accepted.players[2].life, 4);
});

test('all-pass voting resolves only after all eligible opponents vote, regardless of order', () => {
  let s = fixture(); s.players[0].hand = ['hourglass'];
  s.players[2].books = 0;
  s = move(s, 0, 'play:hourglass');
  assert.deepEqual(ids(s, 2), []);
  s = move(s, 3, 'allow');
  assert.equal(s.phase, 'react');
  assert.equal(s.plays, 1);
  s = move(s, 1, 'allow');
  assert.equal(s.phase, 'play');
  assert.equal(s.plays, 3);
  assert.equal(s.reserve, 2);
});

test('creature attacks damage every living opponent equally and copies attack separately', () => {
  let s = fixture(); s.players[0].field = ['baby', 'baby'];
  s = attack(s);
  assert.deepEqual(s.players.map(p => p.life), [4, 3, 3, 3]);
  assert.deepEqual(s.attacks, ['baby']);
  assert.equal(s.phase, 'attack');
  s = move(s, 0, 'attack:baby');
  assert.deepEqual(s.players.map(p => p.life), [4, 2, 2, 2]);
  assert.equal(s.phase, 'play');
});

test('Hungry Bahamut eliminates all opponents together and bypasses every Goblin', () => {
  const s = fixture(); s.players[0].field = ['bahamut'];
  s.players[1].field = ['goblin', 'goblin'];
  s.players[2].field = ['goblin'];
  s.players[3].hand = ['knife'];
  const result = attack(s, 'bahamut');
  assert.deepEqual(result.players.map(p => p.life), [4, 0, 0, 0]);
  assert.equal(result.winner, 'Ada');
  assert.equal(result.phase, 'finished');
  assert.equal(result.turnNumber, 1);
  assert.equal(result.reserve, 8);
  assert.ok(result.players.slice(1).every(p => p.out && p.hand.length === 0 && p.field.length === 0 && p.books === 0));
  assert.deepEqual(result.discard.sort(), ['goblin', 'goblin', 'goblin', 'knife'].sort());
});

test('Goblins return each defender’s share to the source once without doubling or bouncing', () => {
  const s = fixture();
  s.players[0].field = ['baby', 'goblin'];
  s.players[1].field = ['goblin', 'goblin'];
  s.players[2].field = ['goblin'];
  const result = attack(s);
  assert.deepEqual(result.players.map(p => p.life), [2, 4, 4, 3]);
});

test('simultaneous reflection can eliminate the attacker and another player, awarding a third survivor', () => {
  const s = fixture(3);
  s.players[0].field = ['baby']; s.players[0].life = 1;
  s.players[1].field = ['goblin'];
  s.players[2].life = 1;
  const result = attack(s);
  assert.deepEqual(result.players.map(p => p.life), [0, 4, 0]);
  assert.equal(result.winner, 'Bo');
  assert.equal(result.players[2].out, true);
});

test('a no-survivor result renders as a neutral draw', () => {
  const s = fixture(3);
  s.players.forEach(p => { p.life = 0; });
  s.winner = 'Draw'; s.draw = true;
  assert.match(bahamut.status(s, 0), /Draw/);
  assert.match(resultMarkup(bahamut, s), /data-result="neutral"/);
  assert.deepEqual(ids(s, 0), []);
});

test('reflection ends an eliminated attacker’s turn without resolving their remaining creatures', () => {
  const s = fixture();
  s.players[0].life = 1; s.players[0].field = ['baby', 'bahamut'];
  s.players[1].field = ['goblin'];
  s.players[2].field = ['baby'];
  s.deck = ['hourglass'];
  const result = attack(s);
  assert.equal(result.winner, null);
  assert.deepEqual(result.players.map(p => p.life), [0, 4, 3, 3]);
  assert.equal(result.turn, 1);
  assert.deepEqual(result.attacks, []);
  assert.deepEqual(result.players[1].hand, ['hourglass']);
  assert.equal(result.players[0].out, true);
});

test('eliminations skip turns, release Books/cards, and keep a doubled deck intact', () => {
  let s = fixture(); noBooks(s);
  s.players[0].hand = ['knife']; s.players[1].life = 2;
  s.players[1].books = 0; s.players[1].hand = ['bahamut']; s.players[1].field = ['baby'];
  s.deck = ['broom'];
  s = move(s, 0, 'play:knife');
  assert.equal(s.choice.kind, 'target');
  s = move(s, 0, 'target:1');
  assert.equal(s.winner, null);
  assert.equal(s.players[1].out, true);
  assert.deepEqual(s.players[1].hand, []);
  assert.deepEqual(ids(s, 1), []);
  assert.ok(s.discard.includes('bahamut') && s.discard.includes('baby'));
  s = move(s, 0, 'end');
  assert.equal(s.turn, 2);
  assert.deepEqual(s.players[2].hand, ['broom']);
  assert.equal(s.players.length, 4);
});

test('Knife selects one opponent after voting and can kill its caster by reflection', () => {
  let s = fixture(); noBooks(s); s.players[0].hand = ['knife'];
  s.players[0].life = 2; s.players[0].field = ['goblin']; s.players[2].field = ['goblin'];
  s.deck = ['broom'];
  s = move(s, 0, 'play:knife');
  assert.deepEqual(ids(s, 0), ['target:1', 'target:2', 'target:3']);
  assert.throws(() => move(s, 0, 'target:0'), /no longer available/);
  s = move(s, 0, 'target:2');
  assert.equal(s.players[0].out, true);
  assert.equal(s.players[2].life, 4);
  assert.equal(s.players[3].life, 4);
  assert.equal(s.turn, 1);
  assert.ok(s.discard.includes('knife'));
});

test('Blow Dart exposes the complete selected hand only to its caster and removes one duplicate', () => {
  let s = fixture(); noBooks(s);
  s.players[0].hand = ['dart']; s.players[1].hand = ['bahamut'];
  s.players[2].hand = ['baby', 'baby', 'knife']; s.players[3].hand = ['goblin'];
  s = move(s, 0, 'play:dart');
  assert.equal(bahamut.view(s, 0).inspectedHand, undefined);
  s = move(s, 0, 'target:2');
  assert.deepEqual(ids(s, 0), ['choose:baby', 'choose:knife']);
  const caster = bahamut.view(s, 0);
  assert.deepEqual(caster.inspectedHand, ['baby', 'baby', 'knife']);
  assert.deepEqual(caster.players[1].hand, []);
  assert.deepEqual(caster.players[3].hand, []);
  for (const p of [1, 2, 3]) {
    const v = bahamut.view(s, p);
    assert.equal(v.inspectedHand, undefined);
    assert.deepEqual(ids(s, p), []);
    if (p !== 2) assert.deepEqual(v.players[2].hand, []);
  }
  assert.equal(bahamut.table(caster, 0).find(t => t.kind === 'inspection').cards.length, 3);
  s = move(s, 0, 'choose:baby');
  assert.deepEqual(s.players[2].hand, ['baby', 'knife']);
  assert.equal(bahamut.view(s, 0).inspectedHand, undefined);
});

test('Crystal targets one player, names one type, and takes only one copy', () => {
  let s = fixture(); noBooks(s);
  s.players[0].hand = ['crystal']; s.players[1].hand = ['baby', 'baby']; s.players[2].hand = ['baby'];
  s = move(s, 0, 'play:crystal'); s = move(s, 0, 'target:1');
  s = move(s, 0, 'choose:baby');
  assert.deepEqual(s.players[0].hand, ['baby']);
  assert.deepEqual(s.players[1].hand, ['baby']);
  assert.deepEqual(s.players[2].hand, ['baby']);
});

test('global Switcheroo exchanges every dragon across all zones while preserving quantities', () => {
  let s = fixture(); noBooks(s);
  s.players[0].hand = ['swap', 'baby']; s.players[0].field = ['bahamut'];
  s.players[1].hand = ['bahamut']; s.players[2].field = ['baby'];
  s.deck = ['baby', 'bahamut', 'knife']; s.discard = ['baby', 'bahamut'];
  s = move(s, 0, 'play:swap');
  assert.deepEqual(s.players[0].hand, ['bahamut']);
  assert.deepEqual(s.players[0].field, ['baby']);
  assert.deepEqual(s.players[1].hand, ['baby']);
  assert.deepEqual(s.players[2].field, ['bahamut']);
  assert.deepEqual(s.deck.sort(), ['baby', 'bahamut', 'knife'].sort());
  assert.deepEqual(s.discard, ['bahamut', 'baby', 'swap']);
});

for (const [effect, zone, selected] of [
  ['summon', 'hand', 'baby'], ['revive', 'discard', 'baby'],
  ['crow', 'discard', 'knife'], ['glasses', 'deck', 'knife'],
]) {
  test(`${effect} moves exactly one duplicate card and offers no ambiguous duplicate actions`, () => {
    let s = fixture(); noBooks(s);
    s.players[0].hand = [effect];
    const pile = zone === 'hand' ? s.players[0].hand : s[zone]; pile.push(selected, selected);
    s = move(s, 0, `play:${effect}`);
    assert.deepEqual(ids(s, 0), [`choose:${selected}`]);
    s = move(s, 0, `choose:${selected}`);
    const remaining = zone === 'hand' ? s.players[0].hand : s[zone];
    assert.equal(remaining.filter(x => x === selected).length, 1);
    assert.equal((effect === 'summon' || effect === 'revive' ? s.players[0].field : s.players[0].hand).filter(x => x === selected).length, 1);
  });
}

test('Farewell removes one copy from any living player’s battlefield', () => {
  let s = fixture(); noBooks(s); s.players[0].hand = ['destroy'];
  s.players[0].field = ['baby']; s.players[3].field = ['goblin', 'goblin'];
  s = move(s, 0, 'play:destroy');
  assert.deepEqual(ids(s, 0), ['choose:0:baby', 'choose:3:goblin']);
  s = move(s, 0, 'choose:3:goblin');
  assert.deepEqual(s.players[3].field, ['goblin']);
  assert.deepEqual(s.players[0].field, ['baby']);
});

test('cancellation packets survive other private votes but not the next identical card', () => {
  let s = fixture(); s.players[0].hand = ['hourglass', 'hourglass'];
  s = move(s, 0, 'play:hourglass');
  const key = decisionKey(s);
  const packet = { matchId: 'match', seq: 0, window: key };
  const hiddenDifferent = structuredClone(s); hiddenDifferent.cancelVotes = { 1: true };
  assert.equal(decisionKey(hiddenDifferent), key);
  s = move(s, 1, 'allow');
  assert.ok(isCurrentAction(s, packet, 'match', 0));
  s = move(s, 2, 'allow'); s = move(s, 3, 'allow');
  s = move(s, 0, 'play:hourglass');
  assert.equal(s.turn, 0);
  assert.equal(s.resolving, 'hourglass');
  assert.notEqual(decisionKey(s), key);
  assert.ok(!isCurrentAction(s, packet, 'match', 0));
});

test('target and duplicate-creature decisions invalidate stale packets without including hand contents', () => {
  let s = fixture(); noBooks(s); s.players[0].hand = ['dart']; s.players[2].hand = ['baby'];
  s = move(s, 0, 'play:dart');
  const selecting = decisionKey(s);
  s = move(s, 0, 'target:2');
  assert.notEqual(decisionKey(s), selecting);
  const renamedHand = structuredClone(s); renamedHand.players[2].hand = ['knife'];
  assert.equal(decisionKey(s), decisionKey(renamedHand));
  s = fixture(); s.players[0].field = ['baby', 'baby']; s.phase = 'attack'; s.attacks = ['baby', 'baby'];
  const firstAttack = decisionKey(s);
  s = move(s, 0, 'attack:baby');
  assert.notEqual(decisionKey(s), firstAttack);
});

test('random legal multiplayer play preserves cards, Books, privacy, and valid decision makers', () => {
  let seed = 1729;
  const choose = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
  for (const count of [2, 3, 4]) {
    for (let run = 0; run < 5; run++) {
      let s = bahamut.setup(names.slice(0, count));
      const copies = count === 2 ? 1 : 2;
      for (let step = 0; step < 1000 && !s.winner; step++) {
        const inventory = [...s.deck, ...s.discard, ...s.players.flatMap(p => [...p.hand, ...p.field]), ...(s.resolving ? [s.resolving] : [])];
        for (const id of Object.keys(cards)) assert.equal(inventory.filter(x => x === id).length, copies, `${count} players, ${id}, step ${step}`);
        assert.equal(inventory.length, copies * 16);
        assert.equal(s.reserve + s.players.reduce((n, p) => n + p.books, 0), 2 * count + 2);
        const decisions = s.players.flatMap((_, p) => bahamut.actions(s, p).map(a => ({ p, a })));
        assert.ok(decisions.length, `stuck in ${s.phase}`);
        for (let p = 0; p < count; p++) {
          const view = bahamut.view(s, p);
          assert.deepEqual(view.deck, []);
          for (let other = 0; other < count; other++) if (other !== p) assert.deepEqual(view.players[other].hand, []);
        }
        const { p, a } = decisions[choose(decisions.length)];
        s = bahamut.reduce(s, a, p);
      }
    }
  }
});
