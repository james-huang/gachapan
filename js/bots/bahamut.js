// A bounded, information-limited policy: only the seat's filtered view and its
// legal actions are needed. No deck order, opposing hands, or vote values are read.
const monsters = new Set(["goblin", "baby", "bahamut"]);
const count = (xs, id) => xs.filter(x => x === id).length;
const aliveOpponents = (s, p) => s.players.flatMap((x, i) => i !== p && x.life > 0 ? [i] : []);
const monsterValue = id => ({ bahamut: 14, baby: 5, goblin: 5 })[id] ?? 0;

function best(xs, score, random) {
  let value = -Infinity, candidates = [];
  for (const x of xs) {
    const n = score(x);
    if (n > value) { value = n; candidates = [x]; }
    else if (n === value) candidates.push(x);
  }
  return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
}

function swapValue(s, p) {
  return s.players.reduce((sum, pl, i) => {
    if (pl.life <= 0) return sum;
    const delta = 9 * (count(pl.field, "baby") - count(pl.field, "bahamut"));
    return sum + (i === p ? delta : -delta);
  }, 0);
}

function knifeValue(s, p, target) {
  const pl = s.players[target];
  if (pl.field.includes("goblin")) return s.players[p].life <= 2 ? -100 : -5;
  return pl.life <= 2 ? 30 : 5;
}

function destroyValue(s, p, target, id) {
  if (target === p) return -monsterValue(id);
  // Removing a Goblin also prevents our baby attacks reflecting back at us.
  return monsterValue(id) + (id === "goblin" && s.players[p].field.includes("baby") ? 4 : 0);
}

function cardValue(s, p, id) {
  const me = s.players[p], hand = me.hand;
  const foes = aliveOpponents(s, p);
  switch (id) {
    case "bahamut": return hand.includes("summon") ? 15 : 4;
    case "goblin": return me.field.includes("goblin") ? 0.5 : 7;
    case "baby": {
      const reflects = foes.filter(i => s.players[i].field.includes("goblin")).length;
      return reflects >= me.life ? -2 : 6 + foes.length - 2 * reflects;
    }
    case "knife": return Math.max(-10, ...foes.map(i => knifeValue(s, p, i)));
    case "swap": return swapValue(s, p);
    case "summon": return Math.max(-2, ...hand.filter(x => monsters.has(x)).map(x => x === "bahamut" ? 16 : cardValue(s, p, x) - 1));
    case "revive": return Math.max(-2, ...s.discard.filter(x => monsters.has(x)).map(monsterValue));
    case "destroy": return Math.max(-2, ...s.players.flatMap((pl, i) => pl.life > 0 ? pl.field.map(x => destroyValue(s, p, i, x)) : []));
    case "hourglass": return hand.filter(x => x !== "hourglass" && x !== "bahamut").length > s.plays ? 8 : -1;
    case "blackcat": return 4;
    case "silvercat": return 3;
    case "broom": return s.reserve > 0 ? (me.books < 2 ? 4 : 1) : -1;
    case "crow": return Math.max(-2, ...s.discard.filter(x => x !== "crow").map(x => retrievalValue(s, p, x))) - 1;
    case "glasses": return (s.deckCount ?? 0) > 0 ? 4 : -1;
    case "dart": return foes.some(i => s.players[i].handCount > 0) ? 3 : -1;
    case "crystal": return foes.some(i => s.players[i].handCount > 0) ? 1 : -1;
    default: return 0;
  }
}

// Avoid recursive retrieval-spell valuation; seeking a creature or a missing
// combo piece is more useful than repeatedly retrieving another search card.
function retrievalValue(s, p, id) {
  if (id === "crow" || id === "glasses") return 2;
  if (id === "summon" && s.players[p].hand.includes("bahamut")) return 17;
  if (id === "bahamut") return s.players[p].hand.includes("summon") ? 17 : 3;
  return cardValue(s, p, id);
}

function cancellationThreat(s, p) {
  const caster = s.players[s.turn], me = s.players[p];
  switch (s.resolving) {
    case "summon": return 10; // The caster's chosen monster is still private.
    case "revive": return Math.max(0, ...s.discard.filter(x => monsters.has(x)).map(monsterValue));
    case "swap": return -swapValue(s, p);
    case "destroy": return Math.max(0, ...me.field.map(monsterValue));
    case "knife": return me.field.includes("goblin") ? -2 : me.life <= 2 ? 15 : 3;
    case "baby": return me.field.includes("goblin") ? -1 : 6;
    case "goblin": return me.field.includes("baby") || me.hand.includes("knife") ? 5 : 2;
    case "hourglass": return caster.handCount > 2 ? 4 : 1;
    case "dart": return me.hand.includes("bahamut") && me.hand.includes("summon") ? 6 : 2;
    default: return 2;
  }
}

function crystalValue(s, p, id) {
  // Count only public cards and our own hand. The remainder estimates what can
  // still be in the named opponent's hand, without inspecting that hand.
  const copies = s.players.length > 2 ? 2 : 1;
  const known = count(s.discard, id) + count(s.players[p].hand, id)
    + s.players.reduce((sum, pl) => sum + count(pl.field, id), 0)
    + (s.resolving === id ? 1 : 0);
  const remaining = Math.max(0, copies - known);
  return remaining * (Math.max(0, retrievalValue(s, p, id)) + 1);
}

/** Return a legal move, or null when this seat has no decision. */
export function chooseBahamut(s, p, actions, { random = Math.random } = {}) {
  if (!actions.length || s.winner || !s.players[p]) return null;
  const score = action => {
    const [kind, id, card] = action.id.split(":");
    if (kind === "attack") return id === "bahamut" ? 100 : 1;
    if (kind === "allow") return 0;
    if (kind === "cancel") {
      const threshold = s.players[p].books <= 1 ? 5 : 3;
      return cancellationThreat(s, p) - threshold;
    }
    if (kind === "accept") return 0;
    if (kind === "counter") return cardValue(s, p, s.resolving) - 6;
    if (kind === "end") return 0;
    if (kind === "play") return cardValue(s, p, id);
    if (kind === "trim" || s.choice?.kind === "discard") return -retrievalValue(s, p, id);
    if (kind === "target") {
      const target = Number(id);
      return s.choice.effect === "knife" ? knifeValue(s, p, target)
        : (s.players[target].handCount ?? 0) + s.players[target].field.reduce((n, x) => n + monsterValue(x) / 10, 0);
    }
    if (kind === "choose") {
      switch (s.choice?.kind) {
        case "destroy": return destroyValue(s, p, Number(id), card);
        case "summon": case "revive": return monsterValue(id);
        case "dart": return retrievalValue({ ...s, players: s.players.map((pl, i) => i === p ? { ...pl, hand: s.inspectedHand ?? [] } : pl) }, p, id);
        case "crystal": return crystalValue(s, p, id);
        default: return retrievalValue(s, p, id);
      }
    }
    return 0;
  };
  // Prefer conserving a book and ending a turn over a zero-benefit action.
  const adjustedScore = a => score(a) + (["allow", "accept", "end"].includes(a.id) ? 0.01 : 0);
  const chosen = best(actions, adjustedScore, random);
  return chosen ? { id: chosen.id } : null;
}
