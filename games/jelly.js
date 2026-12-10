import { clone, shuffle, act, validate, namesValid, log } from "../js/utils.js";
const colors = [
  ["Ruby", "#ec6262", "◆"],
  ["Tangerine", "#f2a248", "●"],
  ["Sunshine", "#e7c83c", "☀"],
  ["Leaf", "#74b867", "♣"],
  ["Ocean", "#4caed2", "≋"],
  ["Violet", "#a288ca", "★"],
  ["Rose", "#df86b3", "♥"],
];
const card = (id) =>
  id === 7
    ? { title: "Rainbow", icon: "🌈", text: "Bank the run. Final scoring." }
    : {
        title: colors[id][0],
        icon: colors[id][2],
        color: colors[id][1],
        text: "One color card",
      };
function finish(s) {
  const stats = s.players.map((p) => [p.bank.length, new Set(p.bank).size]);
  const n = Math.max(...stats.map((x) => x[0])),
    u = Math.max(...stats.filter((x) => x[0] === n).map((x) => x[1]));
  s.winner = s.players
    .filter((p, i) => stats[i][0] === n && stats[i][1] === u)
    .map((p) => p.name)
    .join(" & ");
}
function bank(s) {
  const p = s.players[s.turn];
  p.bank.push(...s.run);
  p.score = p.bank.length;
  s.run = [];
  if (new Set(p.bank).size === 7) s.winner = p.name;
}
export const game = {
  id: "jelly",
  localPlay: true,
  title: "JELLY! · Drop Rainbow",
  subtitle: "One more card? Push your luck.",
  icon: "🌈",
  color: "#7dcab9",
  players: [2, 5],
  duration: "15 min",
  tag: "Push your luck",
  source: "https://jelly2games.com/wp-content/themes/jelly2games/pdf/jelly.pdf",
  edition: "Drop Rainbow rules from the seven-game JELLY! retail collection",
  rules: [
    "Shuffle nine cards of each of seven colors. Hide one rainbow card in the bottom half; reveal a first color. On your turn, choose whether to take it and reveal another, or stop.",
    "A newly revealed color already in your run makes you bust: discard your run, leaving that duplicate color for the next player. Stop to bank your run and leave the next face-up card for the next player. Passing with no cards is allowed.",
    "Bank all seven colors to win immediately. If the rainbow appears, the active player banks their run and the game ends. Most banked cards wins; ties break by number of distinct colors, then share victory. Symbols identify colors without relying on color vision.",
  ],
  setup(names) {
    const deck = shuffle(colors.flatMap((_, i) => Array(9).fill(i)));
    deck.splice(Math.floor(Math.random() * 31), 0, 7);
    return {
      game: "jelly",
      players: namesValid(names, 2, 5).map((name) => ({
        name,
        score: 0,
        bank: [],
      })),
      turn: Math.floor(Math.random() * names.length),
      deck,
      current: deck.pop(),
      run: [],
      discard: [],
      winner: null,
      round: 1,
      log: [],
    };
  },
  actions(s, p) {
    return s.winner || p !== s.turn
      ? []
      : [
          act("take", `Take ${card(s.current).title} · risk ${s.run.length + 1} ${s.run.length ? "cards" : "card"}`, {
            card: {
              ...card(s.current),
              text: "Take this color and reveal the next card. A repeated run color loses the whole run.",
            },
          }),
          act(
            "stop",
            s.run.length
              ? `Bank ${s.run.length} ${s.run.length === 1 ? "card" : "cards"} · end turn`
              : "Pass · end turn with no cards",
          ),
        ];
  },
  reduce(state, a, p) {
    validate(game, state, a, p);
    const s = clone(state);
    if (a.id === "stop") {
      const count = s.run.length;
      log(s, count ? `${s.players[p].name} banks ${count} ${count === 1 ? "card" : "cards"}.`
        : `${s.players[p].name} passes without taking a card.`);
      bank(s);
      if (!s.winner) {
        s.turn = (s.turn + 1) % s.players.length;
        s.round++;
      }
    } else {
      s.run.push(s.current);
      s.current = s.deck.pop();
      if (s.current === 7 || s.current === undefined) {
        bank(s);
        finish(s);
        log(s, "The rainbow appears. Final scoring!");
      } else if (s.run.includes(s.current)) {
        const count = s.run.length;
        log(s, `${s.players[p].name} busts on ${card(s.current).title} and loses ${count} ${count === 1 ? "card" : "cards"}.`);
        s.discard.push(...s.run);
        s.run = [];
        s.turn = (s.turn + 1) % s.players.length;
        s.round++;
      }
    }
    return s;
  },
  view(s) {
    const v = clone(s);
    v.deckCount = v.deck.length;
    v.deck = [];
    return v;
  },
  status(s) {
    return s.winner
      ? `${s.winner} wins!`
      : s.run.length
        ? `${s.players[s.turn].name}: ${s.run.length} ${s.run.length === 1 ? "card" : "cards"} at risk. Bank them, or take another color.`
        : `${s.players[s.turn].name}: take a color to start a run, or pass.`;
  },
  describe(s) {
    return s.players.map((p) => ({
      label: p.name,
      value: `${p.bank.length} cards · ${new Set(p.bank).size}/7 colors`,
    }));
  },
  table(s, p = 0) {
    return [
      ...(game.actions(s, p).some((action) => action.card) ? [] : [{
        title: "Face-up card",
        cards: s.current === undefined ? [] : [card(s.current)],
      }]),
      { title: `Current run · ${s.run.length} ${s.run.length === 1 ? "card" : "cards"} at risk`, cards: s.run.map(card) },
      ...s.players.map((p) => ({
        title: p.name + " · banked colors",
        cards: [...new Set(p.bank)].map((id) => {
          const count = p.bank.filter((x) => x === id).length;
          return { ...card(id), text: `${count} ${count === 1 ? "card" : "cards"}` };
        }),
      })),
    ];
  },
};
export default game;
