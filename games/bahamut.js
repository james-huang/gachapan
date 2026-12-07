import { clone, shuffle, act, validate, namesValid, log } from "../js/utils.js";
export const cards = {
  goblin: {
    title: "Reflecting Goblin",
    icon: "👺",
    type: "Monster",
    text: "While in play, redirect damage you would take to your opponent. Hungry Bahamut’s 4 damage ignores this protection.",
  },
  baby: {
    title: "Baby Bahamut",
    icon: "🐣",
    type: "Monster",
    text: "At the start of your turn, deal 1 damage.",
  },
  bahamut: {
    title: "Hungry Bahamut",
    icon: "🐉",
    type: "Monster",
    text: "Cannot be played directly from your hand. Use a spell to summon it. At the start of your turn, deal 4 damage.",
  },
  knife: {
    title: "Flying Knife",
    icon: "🗡️",
    type: "Action",
    text: "Deal 2 damage to your opponent.",
  },
  swap: {
    title: "Switcheroo!",
    icon: "🔀",
    type: "Spell",
    text: "Swap Baby and Hungry Bahamut, wherever they are. Shuffle if the deck was searched.",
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
    text: "Discard a monster from either play area.",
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
    text: "Inspect the opponent’s hand and discard a card of your choice.",
  },
  crystal: {
    title: "Inspiration Crystal",
    icon: "🔮",
    type: "Action",
    text: "Name a card. If the opponent holds it, take it.",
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
function damage(s, p, n, adult = false) {
  if (!adult && s.players[p].field.includes("goblin")) p = 1 - p;
  s.players[p].life = Math.max(0, s.players[p].life - n);
  log(
    s,
    `${s.players[p].name} takes ${n} damage${adult ? " from Hungry Bahamut" : ""}.`,
  );
  if (!s.players[p].life) s.winner = s.players[1 - p].name;
}
function done(s) {
  if (s.resolving) {
    s.discard.push(s.resolving);
    s.resolving = null;
  }
  s.phase = "play";
  s.choice = null;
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
function resolve(s) {
  const p = s.turn,
    me = s.players[p],
    id = s.resolving;
  switch (id) {
    case "goblin":
    case "baby":
      me.field.push(id);
      s.resolving = null;
      done(s);
      break;
    case "knife":
      damage(s, 1 - p, 2);
      done(s);
      break;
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
      draw(s, p, id === "blackcat" ? 2 : 3);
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
  const p = s.turn,
    me = s.players[p],
    kind = s.choice?.kind;
  switch (kind) {
    case "discard":
      return me.hand.map((id) =>
        cact(`choose:${id}`, id, "Discard " + cards[id].title),
      );
    case "summon":
      return me.hand.filter(monster).map((id) => cact(`choose:${id}`, id));
    case "revive":
      return s.discard.filter(monster).map((id) => cact(`choose:${id}`, id));
    case "destroy":
      return s.players.flatMap((pl, i) =>
        pl.field.map((id) =>
          cact(
            `choose:${i}:${id}`,
            id,
            `Remove ${cards[id].title} (${pl.name})`,
          ),
        ),
      );
    case "crow":
      return s.discard.map((id) => cact(`choose:${id}`, id));
    case "glasses":
      return [...s.deck].sort().map((id) => cact(`choose:${id}`, id));
    case "dart":
      return s.players[1 - p].hand.map((id) =>
        cact(`choose:${id}`, id, "Discard " + cards[id].title),
      );
    case "crystal":
      return Object.keys(cards).map((id) =>
        cact(`choose:${id}`, id, "Name " + cards[id].title),
      );
    default:
      return [];
  }
}
function next(s) {
  s.turn = 1 - s.turn;
  s.turnNumber++;
  s.plays = 2;
  s.attacks = s.players[s.turn].field.filter(
    (id) => id === "baby" || id === "bahamut",
  );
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
  players: [2, 2],
  icon: "🐉",
  color: "#ed6155",
  duration: "10 min",
  tag: "Card duel",
  edition: "Photographed 16-card edition • unofficial English adaptation",
  source:
    "https://jelly2games.com/wp-content/uploads/2023/05/harapeko_rule.pdf",
  rules: [
    "Shuffle 16 cards; deal 5 each. Each player starts with 4 life and 2 cancellation books; 2 books remain in reserve. Choose the first player before starting.",
    "Your turn: resolve your creatures’ attacks, draw 1, play up to 2 cards, then discard down to 5. The first opening skips drawing and allows 1 play. Creature attacks begin on their controller’s next turn.",
    "After a card is announced, its opponent may spend 1 book to cancel it. The active player may spend 2 books to overturn that cancellation. Choose targets only after this exchange. Creature attacks cannot be canceled.",
    "Hungry Bahamut cannot be played directly from your hand. Use a spell to summon it.",
    "While Reflecting Goblin is in play, damage you would take is dealt to your opponent instead. Hungry Bahamut’s attacks ignore this protection.",
    "Reach 0 life and you lose immediately.",
    "An empty draw pile gets refilled with shuffled discarded cards.",
    "Each player uses their own device in an online room. Private hands and inspection choices appear only on the deciding player’s screen.",
  ],
  setup(names) {
    names = namesValid(names, 2, 2);
    const deck = shuffle(Object.keys(cards));
    return {
      game: "bahamut",
      players: names.map((name) => ({
        name,
        life: 4,
        books: 2,
        field: [],
        hand: deck.splice(0, 5),
      })),
      deck,
      discard: [],
      reserve: 2,
      turn: 0,
      turnNumber: 1,
      plays: 1,
      phase: "play",
      resolving: null,
      choice: null,
      attacks: [],
      winner: null,
      log: [
        "The duel begins. The opening player has one play and does not draw.",
      ],
    };
  },
  actions(s, p) {
    if (s.winner || !s.players[p]) return [];
    if (s.phase === "react")
      return p === 1 - s.turn
        ? [
            act("allow", "Let it resolve"),
            ...(s.players[p].books
              ? [act("cancel", "Cancel · spend 1 book")]
              : []),
          ]
        : [];
    if (s.phase === "counter")
      return p === s.turn
        ? [
            act("accept", "Accept cancellation"),
            ...(s.players[p].books >= 2
              ? [act("counter", "Overturn · spend 2 books")]
              : []),
          ]
        : [];
    if (p !== s.turn) return [];
    if (s.phase === "attack")
      return s.attacks.map((id) =>
        cact(`attack:${id}`, id, "Attack with " + cards[id].title),
      );
    if (s.phase === "choice") return choices(s);
    if (s.phase === "trim")
      return s.players[p].hand.map((id) =>
        cact(`trim:${id}`, id, "Discard " + cards[id].title),
      );
    return [
      ...(s.plays > 0
        ? s.players[p].hand
            .filter((id) => id !== "bahamut")
            .map((id) => cact(`play:${id}`, id))
        : []),
      act("end", "End turn"),
    ];
  },
  reduce(state, action, p) {
    validate(game, state, action, p);
    const s = clone(state),
      parts = action.id.split(":"),
      id = parts[1],
      me = s.players[s.turn],
      opp = s.players[1 - s.turn];
    switch (parts[0]) {
      case "play":
        me.hand.splice(me.hand.indexOf(id), 1);
        s.plays--;
        s.resolving = id;
        s.phase = "react";
        log(s, `${me.name} plays ${cards[id].title}.`);
        if (!opp.books) resolve(s);
        break;
      case "allow":
        resolve(s);
        break;
      case "cancel":
        opp.books--;
        s.reserve++;
        s.phase = "counter";
        log(s, `${opp.name} spends a book to cancel.`);
        break;
      case "accept":
        done(s);
        break;
      case "counter":
        me.books -= 2;
        s.reserve += 2;
        log(s, `${me.name} spends two books to overturn the cancellation.`);
        resolve(s);
        break;
      case "attack":
        s.attacks.splice(s.attacks.indexOf(id), 1);
        damage(s, 1 - s.turn, id === "baby" ? 1 : 4, id === "bahamut");
        if (!s.attacks.length && !s.winner) {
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
          const target = s.players[Number(parts[1])];
          const cid = parts[2];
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
          take(opp.hand);
          s.discard.push(id);
          log(s, `${cards[id].title} is discarded from ${opp.name}’s hand.`);
        }
        if (kind === "crystal") {
          log(s, `${me.name} names ${cards[id].title}.`);
          if (opp.hand.includes(id)) me.hand.push(take(opp.hand));
        }
        done(s);
        break;
      }
    }
    if (!s.winner && s.phase === "play" && s.plays <= 0) endTurn(s);
    return s;
  },
  view(s, p) {
    const v = clone(s);
    v.deckCount = v.deck.length;
    v.deck = [];
    for (let i = 0; i < v.players.length; i++) {
      v.players[i].handCount = v.players[i].hand.length;
      if (i !== p) v.players[i].hand = [];
    }
    return v;
  },
  status(s, p) {
    if (s.winner) return `${s.winner} wins!`;
    if (s.phase === "react") {
      const opponent = s.players[1 - s.turn];
      return opponent.books
        ? `${opponent.name}: cancel ${cards[s.resolving].title}, or let it resolve?`
        : `${opponent.name}: let ${cards[s.resolving].title} resolve.`;
    }
    if (s.phase === "counter")
      return `${s.players[s.turn].name}: ${s.players[s.turn].books >= 2 ? "accept cancellation, or spend two books?" : "accept cancellation."}`;
    if (s.phase === "attack")
      return `${s.players[s.turn].name}: choose the next creature to attack.`;
    if (s.phase === "choice")
      return `${s.players[s.turn].name}: ${s.choice.kind === "discard" ? `discard ${quantity(s.choice.remaining, "more card")}` : cards[s.resolving]?.text}`;
    if (s.phase === "trim")
      return `${s.players[s.turn].name}: discard down to five.`;
    return `${s.players[s.turn].name}’s turn · ${s.plays} ${s.plays === 1 ? "play" : "plays"} left`;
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
        kind: "hand",
        title: "Your hand",
        cards: s.players[p]?.hand.map((id) => ({
          ...cards[id],
          actionId: s.phase === "play" ? `play:${id}`
            : s.phase === "trim" ? `trim:${id}`
            : s.phase === "choice" && ["discard", "summon"].includes(s.choice?.kind) ? `choose:${id}`
            : null,
        })) || [],
      },
      ...(s.resolving
        ? [{ kind: "resolving", title: "Resolving", cards: [cards[s.resolving]] }]
        : []),
      {
        kind: "discard",
        title: "Discard pile · public",
        cards: s.discard.map((id) => cards[id]),
      },
    ];
  },
};
export default game;
