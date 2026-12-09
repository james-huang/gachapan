import { clone, shuffle, act, validate, namesValid, log } from "../js/utils.js";
export const cards = {
  goblin: {
    title: "Reflecting Goblin",
    icon: "👺",
    type: "Monster",
    text: "Redirect incoming damage back to its source once. Multiple Goblins do not multiply damage. Hungry Bahamut ignores this protection.",
  },
  baby: {
    title: "Baby Bahamut",
    icon: "🐣",
    type: "Monster",
    text: "At the start of your turn, deal 1 damage to every opponent simultaneously.",
  },
  bahamut: {
    title: "Hungry Bahamut",
    icon: "🐉",
    type: "Monster",
    text: "Cannot be played directly from your hand. Use a spell to summon it. At the start of your turn, deal 4 damage to every opponent simultaneously.",
  },
  knife: {
    title: "Flying Knife",
    icon: "🗡️",
    type: "Action",
    text: "Deal 2 damage to one chosen opponent.",
  },
  swap: {
    title: "Switcheroo!",
    icon: "🔀",
    type: "Spell",
    text: "Swap every Baby and Hungry Bahamut, wherever they are. Shuffle if the deck was searched.",
  },
  revive: {
    title: "Rise Again!",
    icon: "🌱",
    type: "Spell",
    text: "Put a monster from the discard pile into your play area.",
  },
  summon: {
    title: "Come Forth!",
    icon: "✨",
    type: "Spell",
    text: "Put a monster from your hand into your play area.",
  },
  destroy: {
    title: "Farewell!",
    icon: "💨",
    type: "Spell",
    text: "Discard one monster from any player’s play area.",
  },
  blackcat: {
    title: "Black Cat’s Tail",
    icon: "🐈‍⬛",
    type: "Action",
    text: "Draw 2, discard 2, and gain 1 additional play this turn.",
  },
  silvercat: {
    title: "Silver Cat’s Tail",
    icon: "🐈",
    type: "Action",
    text: "Draw 3, then discard 2.",
  },
  crow: {
    title: "Crow’s Errand",
    icon: "🐦‍⬛",
    type: "Action",
    text: "Return any card from the discard pile to your hand.",
  },
  glasses: {
    title: "Fairy’s Glasses",
    icon: "👓",
    type: "Action",
    text: "Choose a card from the deck for your hand. Shuffle afterward.",
  },
  dart: {
    title: "Demon’s Blow Dart",
    icon: "🎯",
    type: "Action",
    text: "Choose one opponent, privately inspect their whole hand, and discard one card of your choice.",
  },
  crystal: {
    title: "Inspiration Crystal",
    icon: "🔮",
    type: "Action",
    text: "Choose one opponent and name a card. If they hold it, take one copy.",
  },
  hourglass: {
    title: "Starfall Hourglass",
    icon: "⌛",
    type: "Action",
    text: "Gain 2 additional plays this turn.",
  },
  broom: {
    title: "Witch’s Delivery",
    icon: "🧹",
    type: "Action",
    text: "Take 1 Book of Cancellation from the reserve, if available.",
  },
};
const monster = (id) => cards[id]?.type === "Monster";
const unique = (xs) => [...new Set(xs)];
const living = (s) => s.players.flatMap((p, i) => p.life > 0 ? [i] : []);
const opponents = (s) => living(s).filter((i) => i !== s.turn);
const voters = (s) => opponents(s).filter((i) => s.players[i].books > 0);
const hasVoted = (s, p) => Object.hasOwn(s.cancelVotes ?? {}, p);
const quantity = (count, label) => `${count} ${label}${count === 1 ? "" : "s"}`;
const cact = (id, key, label) =>
  act(id, label || cards[key].title, { card: cards[key] });
function draw(s, p, count) {
  for (let i = 0; i < count; i++) {
    if (!s.deck.length && s.discard.length) {
      s.deck = shuffle(s.discard);
      s.discard = [];
      log(s, "The discard pile was shuffled into a new deck.");
    }
    if (s.deck.length) s.players[p].hand.push(s.deck.pop());
  }
}
function eliminate(s) {
  for (const p of s.players) {
    if (p.life > 0 || p.out) continue;
    p.out = true;
    s.discard.push(...p.hand, ...p.field);
    p.hand = [];
    p.field = [];
    s.reserve += p.books;
    p.books = 0;
    log(s, `${p.name} is eliminated.`);
  }
  const survivors = living(s);
  if (survivors.length <= 1) {
    s.draw = !survivors.length;
    s.winner = s.draw ? "Draw" : s.players[survivors[0]].name;
    s.phase = "finished";
  }
}
function damage(s, source, targets, n, adult = false) {
  // Compute the whole attack from the same board, then eliminate together.
  const totals = s.players.map(() => 0);
  const summary = [];
  for (const target of targets) {
    const reflected = !adult && s.players[target].field.includes("goblin");
    totals[reflected ? source : target] += n;
    if (reflected) summary.push(`${s.players[target].name} reflects ${n} damage back to ${s.players[source].name}.`);
  }
  totals.forEach((amount, i) => {
    if (!amount) return;
    s.players[i].life = Math.max(0, s.players[i].life - amount);
    log(s, `${s.players[i].name} takes ${amount} damage${adult ? " from Hungry Bahamut" : ""}.`);
    summary.push(`${s.players[i].name} takes ${amount} damage (${s.players[i].life} life left)${s.players[i].life === 0 ? " and is eliminated" : ""}.`);
  });
  if (s.lastMove) s.lastMove.summary = summary.join(" ");
  eliminate(s);
}
function done(s) {
  if (s.lastMove?.status === "pending") s.lastMove.status = "resolved";
  if (s.resolving) {
    s.discard.push(s.resolving);
    s.resolving = null;
  }
  s.phase = s.winner ? "finished" : "play";
  s.choice = null;
  s.cancelVotes = {};
}
function swapDragons(s) {
  const replace = (xs) =>
    xs.map((x) => (x === "baby" ? "bahamut" : x === "bahamut" ? "baby" : x));
  const inDeck = s.deck.some((x) => x === "baby" || x === "bahamut");
  s.deck = replace(s.deck);
  s.discard = replace(s.discard);
  for (const p of s.players) {
    p.hand = replace(p.hand);
    p.field = replace(p.field);
  }
  if (inDeck) s.deck = shuffle(s.deck);
}
function targetEffect(s, effect, target) {
  if (effect === "knife") {
    damage(s, s.turn, [target], 2);
    done(s);
  } else {
    s.phase = "choice";
    s.choice = { kind: effect, target };
    if (!choices(s).length) done(s);
  }
}
function resolve(s) {
  const me = s.players[s.turn], id = s.resolving;
  s.cancelVotes = {};
  switch (id) {
    case "goblin":
    case "baby":
      me.field.push(id);
      s.resolving = null;
      done(s);
      break;
    case "knife":
    case "dart":
    case "crystal": {
      const targets = opponents(s);
      if (targets.length === 1) targetEffect(s, id, targets[0]);
      else {
        s.phase = "choice";
        s.choice = { kind: "target", effect: id };
        if (!targets.length) done(s);
      }
      break;
    }
    case "swap":
      swapDragons(s);
      done(s);
      break;
    case "broom":
      if (s.reserve) {
        me.books++;
        s.reserve--;
      }
      done(s);
      break;
    case "hourglass":
      s.plays += 2;
      done(s);
      break;
    case "blackcat":
    case "silvercat":
      draw(s, s.turn, id === "blackcat" ? 2 : 3);
      if (id === "blackcat") s.plays++;
      s.choice = { kind: "discard", remaining: Math.min(2, me.hand.length) };
      s.phase = "choice";
      if (!s.choice.remaining) done(s);
      break;
    default:
      s.phase = "choice";
      s.choice = { kind: id };
      if (!choices(s).length) done(s);
  }
}
function choices(s) {
  const me = s.players[s.turn], kind = s.choice?.kind;
  switch (kind) {
    case "target":
      return opponents(s).map((i) => act(`target:${i}`, `Choose ${s.players[i].name}`));
    case "discard":
      return unique(me.hand).map((id) => cact(`choose:${id}`, id, "Discard " + cards[id].title));
    case "summon":
      return unique(me.hand.filter(monster)).map((id) => cact(`choose:${id}`, id));
    case "revive":
      return unique(s.discard.filter(monster)).map((id) => cact(`choose:${id}`, id));
    case "destroy":
      return living(s).flatMap((i) => unique(s.players[i].field).map((id) =>
        cact(`choose:${i}:${id}`, id, `Remove ${cards[id].title} (${s.players[i].name})`)));
    case "crow":
      return unique(s.discard).map((id) => cact(`choose:${id}`, id));
    case "glasses":
      return unique(s.deck).sort().map((id) => cact(`choose:${id}`, id));
    case "dart":
      return unique(s.players[s.choice.target].hand).map((id) =>
        cact(`choose:${id}`, id, "Discard " + cards[id].title));
    case "crystal":
      return Object.keys(cards).map((id) => cact(`choose:${id}`, id, "Name " + cards[id].title));
    default:
      return [];
  }
}
function finishVotes(s) {
  const eligible = voters(s);
  if (!eligible.every((i) => hasVoted(s, i))) return;
  const volunteers = eligible.filter((i) => s.cancelVotes[i]);
  if (!volunteers.length) {
    resolve(s);
    return;
  }
  const selected = shuffle(volunteers)[0];
  s.players[selected].books--;
  s.reserve++;
  s.cancelVotes = {};
  s.phase = "counter";
  log(s, `${s.players[selected].name} spends a book to cancel. Only the selected cancellation is revealed.`);
}
function next(s) {
  do { s.turn = (s.turn + 1) % s.players.length; }
  while (s.players[s.turn].life <= 0);
  s.turnNumber++;
  s.plays = 2;
  s.choice = null;
  s.cancelVotes = {};
  s.attacks = s.players[s.turn].field.filter((id) => id === "baby" || id === "bahamut");
  s.phase = s.attacks.length ? "attack" : "play";
  if (!s.attacks.length) draw(s, s.turn, 1);
}
function endTurn(s) {
  if (s.players[s.turn].hand.length > 5) s.phase = "trim";
  else next(s);
}
export const game = {
  id: "bahamut",
  localPlay: true,
  title: "Hungry Bahamut",
  subtitle: "Tiny deck. Enormous dragon.",
  players: [2, 4],
  icon: "🐉",
  color: "#ed6155",
  duration: "10 min",
  tag: "Card battle",
  edition: "Photographed 16-card edition • unofficial 2–4 player adaptation",
  source: "https://jelly2games.com/wp-content/uploads/2023/05/harapeko_rule.pdf",
  rules: [
    "Use 16 cards for 2 players, or 32 cards (two of each) for 3–4. Deal 5 each. Everyone starts with 4 life and 2 cancellation books; 2 books remain in reserve. The app randomly chooses the first player for each match.",
    "Your turn: resolve your creatures’ attacks, draw 1, play up to 2 cards, then discard down to 5. The first opening skips drawing and allows 1 play. Creature attacks begin on their controller’s next turn.",
    "Each creature attacks every living opponent for equal damage, simultaneously: Baby Bahamut deals 1 each, Hungry Bahamut deals 4 each. Choose your creatures’ attack order. Creature attacks cannot be canceled.",
    "After a card is announced, all opponents with books privately choose whether to cancel. Once everyone votes, randomly select one willing opponent to spend 1 book; nobody else pays and their choices stay private. The caster may spend 2 books to overturn it; this ends the exchange. Choose targets afterward.",
    "Hungry Bahamut cannot be played directly from your hand. Use a spell to summon it. Switcheroo swaps every Baby and Hungry Bahamut everywhere.",
    "Reflecting Goblin sends damage back to its source once; reflected damage cannot bounce again, and extra Goblins do not multiply it. Hungry Bahamut ignores Goblins.",
    "Flying Knife, Demon’s Blow Dart, and Inspiration Crystal affect one chosen opponent. Crystal takes only one copy. Farewell removes one monster from any player’s field.",
    "After each attack resolves completely, players at 0 life are eliminated: discard their hands and creatures and return their books. Skip their turns. Last survivor wins; no survivors means a draw. If reflection eliminates you, your turn ends.",
    "An empty draw pile gets refilled with shuffled discarded cards. Keep the original deck size after eliminations.",
    "Each player uses their own device in an online room. Private hands, cancellation votes, and inspection choices appear only on the deciding player’s screen.",
  ],
  setup(names) {
    names = namesValid(names, 2, 4);
    const copies = names.length > 2 ? 2 : 1;
    const deck = shuffle(Array.from({ length: copies }, () => Object.keys(cards)).flat());
    return {
      game: "bahamut",
      players: names.map((name) => ({ name, life: 4, books: 2, field: [], hand: deck.splice(0, 5) })),
      deck, discard: [], reserve: 2, turn: Math.floor(Math.random() * names.length), turnNumber: 1, cardNumber: 0,
      plays: 1, phase: "play", resolving: null, lastMove: null, choice: null, attacks: [],
      cancelVotes: {}, draw: false, winner: null,
      log: ["The battle begins. The opening player has one play and does not draw."],
    };
  },
  actions(s, p) {
    if (s.winner || !s.players[p] || s.players[p].life <= 0) return [];
    if (s.phase === "react")
      return voters(s).includes(p) && !hasVoted(s, p)
        ? [act("allow", "Let it resolve · private vote"), act("cancel", "Offer 1 book to cancel · private vote")]
        : [];
    if (s.phase === "counter")
      return p === s.turn ? [
        act("accept", "Accept cancellation"),
        ...(s.players[p].books >= 2 ? [act("counter", "Overturn · spend 2 books")] : []),
      ] : [];
    if (p !== s.turn) return [];
    if (s.phase === "attack")
      return unique(s.attacks).map((id) => cact(`attack:${id}`, id, "Attack with " + cards[id].title));
    if (s.phase === "choice") return choices(s);
    if (s.phase === "trim")
      return unique(s.players[p].hand).map((id) => cact(`trim:${id}`, id, "Discard " + cards[id].title));
    return [
      ...(s.plays > 0 ? unique(s.players[p].hand.filter((id) => id !== "bahamut"))
        .map((id) => cact(`play:${id}`, id)) : []),
      act("end", "End turn"),
    ];
  },
  reduce(state, action, p) {
    validate(game, state, action, p);
    const s = clone(state), parts = action.id.split(":"), id = parts[1], me = s.players[s.turn];
    // A saved game may already have a resolving card from an older version.
    if (s.resolving) s.lastMove ??= { kind: "card", card: s.resolving, player: s.turn, status: "pending" };
    switch (parts[0]) {
      case "play":
        me.hand.splice(me.hand.indexOf(id), 1);
        s.plays--;
        s.cardNumber = (s.cardNumber ?? 0) + 1;
        s.resolving = id;
        s.lastMove = { kind: "card", card: id, player: p, status: "pending" };
        s.phase = "react";
        s.cancelVotes = {};
        log(s, `${me.name} plays ${cards[id].title}.`);
        if (!voters(s).length) resolve(s);
        break;
      case "allow":
      case "cancel":
        s.cancelVotes ??= {};
        s.cancelVotes[p] = parts[0] === "cancel";
        finishVotes(s);
        break;
      case "accept":
        s.lastMove.status = "canceled";
        done(s);
        break;
      case "counter":
        me.books -= 2;
        s.reserve += 2;
        log(s, `${me.name} spends two books to overturn the cancellation.`);
        resolve(s);
        break;
      case "target":
        targetEffect(s, s.choice.effect, Number(id));
        break;
      case "attack":
        s.lastMove = { kind: "attack", card: id, player: p, status: "resolved" };
        s.attacks.splice(s.attacks.indexOf(id), 1);
        damage(s, s.turn, opponents(s), id === "baby" ? 1 : 4, id === "bahamut");
        if (!s.winner && me.life > 0 && !s.attacks.length) {
          draw(s, s.turn, 1);
          s.phase = "play";
        }
        break;
      case "trim":
        me.hand.splice(me.hand.indexOf(id), 1);
        s.discard.push(id);
        if (me.hand.length <= 5) next(s);
        break;
      case "end":
        endTurn(s);
        break;
      case "choose": {
        const kind = s.choice.kind;
        const take = (xs) => xs.splice(xs.indexOf(id), 1)[0];
        if (kind === "discard") {
          take(me.hand);
          s.discard.push(id);
          if (--s.choice.remaining > 0) break;
        }
        if (kind === "summon") me.field.push(take(me.hand));
        if (kind === "revive") me.field.push(take(s.discard));
        if (kind === "destroy") {
          const target = s.players[Number(parts[1])], cid = parts[2];
          target.field.splice(target.field.indexOf(cid), 1);
          s.discard.push(cid);
        }
        if (kind === "crow") {
          me.hand.push(take(s.discard));
          log(s, `${me.name} retrieves ${cards[id].title}.`);
        }
        if (kind === "glasses") {
          me.hand.push(take(s.deck));
          s.deck = shuffle(s.deck);
        }
        if (kind === "dart") {
          const target = s.players[s.choice.target];
          take(target.hand);
          s.discard.push(id);
          log(s, `${cards[id].title} is discarded from ${target.name}’s hand.`);
        }
        if (kind === "crystal") {
          const target = s.players[s.choice.target];
          log(s, `${me.name} names ${cards[id].title} against ${target.name}.`);
          if (target.hand.includes(id)) me.hand.push(take(target.hand));
        }
        done(s);
        break;
      }
    }
    if (!s.winner && me.life <= 0) next(s);
    else if (!s.winner && s.phase === "play" && s.plays <= 0) endTurn(s);
    return s;
  },
  view(s, p) {
    const v = clone(s);
    v.deckCount = v.deck.length;
    v.deck = [];
    v.cancelVotes = Object.fromEntries(Object.keys(v.cancelVotes ?? {}).map((i) =>
      [i, Number(i) === p ? v.cancelVotes[i] : null]));
    // Reveal the full inspected hand only to the caster, never to other clients.
    if (s.phase === "choice" && s.choice?.kind === "dart" && p === s.turn)
      v.inspectedHand = [...s.players[s.choice.target].hand];
    for (let i = 0; i < v.players.length; i++) {
      v.players[i].handCount = v.players[i].hand.length;
      if (i !== p) v.players[i].hand = [];
    }
    return v;
  },
  status(s, p) {
    if (s.winner) return s.draw ? "Draw — no survivors." : `${s.winner} wins!`;
    if (s.phase === "react") {
      if (s.players.length === 2) {
        const opponent = s.players[1 - s.turn];
        return opponent.books
          ? `${opponent.name}: cancel ${cards[s.resolving].title}, or let it resolve?`
          : `${opponent.name}: let ${cards[s.resolving].title} resolve.`;
      }
      return voters(s).includes(p) && !hasVoted(s, p)
        ? `${s.players[p].name}: privately choose whether to cancel ${cards[s.resolving].title}.`
        : "Waiting for private cancellation votes.";
    }
    if (s.phase === "counter")
      return `${s.players[s.turn].name}: ${s.players[s.turn].books >= 2 ? "accept cancellation, or spend two books?" : "accept cancellation."}`;
    if (s.phase === "attack") return `${s.players[s.turn].name}: choose the next creature to attack.`;
    if (s.phase === "choice") {
      const detail = s.choice.kind === "discard" ? `discard ${quantity(s.choice.remaining, "more card")}`
        : s.choice.kind === "target" ? "choose one opponent"
        : s.choice.kind === "dart" ? `inspect ${s.players[s.choice.target].name}’s hand and discard one card`
        : s.choice.kind === "crystal" ? `name a card in ${s.players[s.choice.target].name}’s hand`
        : cards[s.resolving]?.text;
      return `${s.players[s.turn].name}: ${detail}`;
    }
    if (s.phase === "trim") return `${s.players[s.turn].name}: discard down to five.`;
    return `${s.players[s.turn].name}’s turn · ${s.plays} ${s.plays === 1 ? "play" : "plays"} left`;
  },
  result(s) {
    return s.draw ? { tone: "neutral", title: "Draw — no survivors.", message: "The last players fell in the same attack." }
      : { tone: "success", title: `${s.winner} wins!`, message: "Good game. Ready for another round?" };
  },
  describe(s) {
    return [
      { label: "Deck", value: s.deckCount ?? s.deck.length, visual: "deck" },
      { label: "Discard", value: s.discard.length, visual: "discard" },
      { label: "Reserve books", value: s.reserve, visual: "books" },
      { label: "Turn history", value: s.turnNumber, visual: "turn" },
    ];
  },
  table(s, p) {
    return [
      ...s.players.map((pl, i) => ({
        kind: "player",
        title: `${pl.name}${p === i ? " · you" : ""} · ${"♥".repeat(pl.life) || "0 life"} · ${quantity(pl.books, "book")} · ${quantity(pl.handCount ?? pl.hand.length, "card")}`,
        cards: pl.field.map((id) => cards[id]),
      })),
      {
        kind: "hand", title: "Your hand",
        cards: s.players[p]?.hand.map((id) => ({
          ...cards[id],
          actionId: s.phase === "play" ? `play:${id}`
            : s.phase === "trim" ? `trim:${id}`
            : s.phase === "choice" && ["discard", "summon"].includes(s.choice?.kind) ? `choose:${id}` : null,
        })) || [],
      },
      ...(s.inspectedHand ? [{ kind: "inspection", title: `${s.players[s.choice.target].name}’s hand · private`,
        cards: s.inspectedHand.map((id) => cards[id]) }] : []),
      ...(s.resolving ? [{ kind: "resolving", title: "Resolving", cards: [cards[s.resolving]] }] : []),
      ...(!s.resolving && s.lastMove ? [{
        kind: "last-move",
        title: `${s.lastMove.kind === "attack" ? "Last attack" : "Last card played"} · ${s.players[s.lastMove.player].name}`,
        description: s.lastMove.summary || (s.lastMove.status === "canceled" ? "Canceled; its effect did not resolve." : "Resolved."),
        cards: [cards[s.lastMove.card]],
      }] : []),
      { kind: "discard", title: "Discard pile · public", cards: s.discard.map((id) => cards[id]) },
    ];
  },
};
export default game;
