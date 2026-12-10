import {
  clone,
  shuffle,
  act,
  validate,
  namesValid,
  finishScores,
  log,
} from "../js/utils.js";
const letters =
  "AAAAAAAEEEEEEEEEEIIIIIOOOOOUUUBBCCDDFFGGHHLLLMMMNNNNPPPRRRRSSSSTTTTTTVWY";
function checkEnd(s) {
  if (s.piles.filter((p) => p.length).length < 3) finishScores(s);
}
export const game = {
  id: "mitsukaruta",
  localPlay: true,
  title: "Word Hive",
  subtitle: "Seven letters. A world of words.",
  icon: "🐝",
  color: "#f5cd51",
  players: [2, 6],
  duration: "10 min",
  tag: "Word race",
  source:
    "https://jelly2games.com/wp-content/uploads/2023/05/mitsukaruta_rule.pdf",
  edition:
    "Mitsukaruta English adaptation • original English letter distribution",
  rules: [
    "Make seven roughly equal letter stacks. Each player removes one top letter to begin. Everyone then races to say an English word using letters from at least three visible stacks. Extra letters in your word are allowed.",
    "Submit the word; matched letters are highlighted. The other players judge whether it is a valid word. A successful word collects the matched cards, exposing new letters. A word using all seven stacks wins immediately.",
    "When fewer than three stacks remain, most cards wins. If everyone is stuck, agree to refresh all top letters. The app checks letter counts, while players judge vocabulary. This localizes the Japanese syllable game with an English alphabet deck.",
  ],
  setup(names) {
    const deck = shuffle([...letters]),
      s = {
        game: "mitsukaruta",
        players: namesValid(names, 2, 6).map((name) => ({ name, score: 0 })),
        piles: Array.from({ length: 7 }, (_, i) =>
          deck.filter((_, j) => j % 7 === i),
        ),
        turn: Math.floor(Math.random() * names.length),
        openingRemaining: names.length,
        phase: "opening",
        claim: null,
        votes: {},
        winner: null,
        round: 1,
        log: [],
      };
    return s;
  },
  actions(s, p) {
    if (s.winner) return [];
    if (s.phase === "opening")
      return p === s.turn
        ? s.piles.flatMap((x, i) =>
            x.length
              ? [
                  act(
                    "remove:" + i,
                    "Remove top letter " + x.at(-1) + " · pile " + (i + 1),
                  ),
                ]
              : [],
          )
        : [];
    if (s.phase === "judge")
      return p !== s.claim.player && s.votes[p] === undefined
        ? [act("yes", "Valid word"), act("no", "Invalid word")]
        : [];
    return [
      act("word", "Submit word", {
        input: {
          label: "An English word using 3+ visible letters",
          placeholder: "Type your word",
          maxLength: 40,
        },
      }),
      ...(p === 0 ? [act("refresh", "Refresh letters · group agreement")] : []),
    ];
  },
  reduce(state, a, p) {
    validate(game, state, a, p);
    const s = clone(state);
    if (a.id.startsWith("remove:")) {
      s.piles[Number(a.id.split(":")[1])].pop();
      s.openingRemaining = (s.openingRemaining ?? s.players.length - s.turn) - 1;
      s.turn = (s.turn + 1) % s.players.length;
      if (s.openingRemaining === 0) {
        s.phase = "race";
        s.turn = 0;
      }
    } else if (a.id === "refresh") {
      s.piles.forEach((x) => x.pop());
      s.round++;
      checkEnd(s);
    } else if (a.id === "word") {
      const word = String(a.value || "")
        .trim()
        .toUpperCase();
      if (!/^[A-Z]{3,40}$/.test(word))
        throw new Error("Use a word of 3–40 English letters.");
      const counts = {};
      for (const c of word) counts[c] = (counts[c] || 0) + 1;
      const used = [];
      s.piles.forEach((xs, i) => {
        const c = xs.at(-1);
        if (c && counts[c] > 0) {
          counts[c]--;
          used.push(i);
        }
      });
      if (used.length < 3)
        throw new Error(
          "Your word must use letters from at least three visible stacks.",
        );
      s.claim = { player: p, word, used };
      s.phase = "judge";
      s.votes = {};
    } else {
      s.votes[p] = a.id === "yes";
      if (Object.keys(s.votes).length === s.players.length - 1) {
        if (Object.values(s.votes).every(Boolean)) {
          const n = s.claim.used.length;
          s.players[s.claim.player].score += n;
          s.claim.used.forEach((i) => s.piles[i].pop());
          log(
            s,
            `${s.players[s.claim.player].name}: ${s.claim.word} · ${n} cards.`,
          );
          if (n === 7) s.winner = s.players[s.claim.player].name;
          else checkEnd(s);
        } else log(s, `${s.claim.word} was not accepted. No cards taken.`);
        s.phase = "race";
        s.claim = null;
        s.votes = {};
        s.round++;
      }
    }
    return s;
  },
  view(s) {
    const v = clone(s);
    v.piles = s.piles.map((xs) => ({ letter: xs.at(-1), count: xs.length }));
    v.votes = Object.fromEntries(Object.keys(v.votes).map((k) => [k, null]));
    return v;
  },
  status(s, p) {
    if (s.winner) return `${s.winner} wins!`;
    if (s.phase === "opening") return `${s.players[s.turn].name}: choose one top letter to remove.`;
    if (s.phase === "judge") {
      const remaining = s.players.length - 1 - Object.keys(s.votes).length;
      const waiting = `Waiting for ${remaining} more ${remaining === 1 ? "judgment" : "judgments"}.`;
      if (p === s.claim.player) return `Your word “${s.claim.word}” is being judged. ${waiting}`;
      if (Object.hasOwn(s.votes, p)) return `Judgment submitted for “${s.claim.word}”. ${waiting}`;
      return `${s.players[s.claim.player].name} claims “${s.claim.word}”. Is it a word?`;
    }
    return "Find a word using at least three of the visible letters.";
  },
  describe(s) {
    return s.players.map((p) => ({ label: p.name, value: p.score + " cards" }));
  },
  table(s) {
    return [
      {
        title: "The seven stacks",
        cards: s.piles.map((p, i) => ({
          title: p.letter || "Empty",
          icon: "",
          text: `${s.phase === 'judge' && s.claim.used.includes(i) ? 'Matched · ' : ''}Pile ${i + 1} · ${p.count} left`,
          matched: s.phase === 'judge' && s.claim.used.includes(i),
          letter: true,
        })),
      },
    ];
  },
};
export default game;
