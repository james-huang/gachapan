import {
  clone,
  shuffle,
  act,
  validate,
  namesValid,
  log,
  scoreWinner,
  finishScores,
} from "../js/utils.js";
const source = "https://jelly2games.com/microboardgames";
export const foods = [
  ["Pizza", "🍕"],
  ["Spaghetti", "🍝"],
  ["Soup", "🥣"],
  ["Sushi", "🍣"],
  ["Ice cream", "🍦"],
  ["Corn on the cob", "🌽"],
  ["Sandwich", "🥪"],
  ["Pancakes", "🥞"],
  ["Watermelon", "🍉"],
  ["Apple", "🍎"],
  ["Noodles", "🍜"],
  ["Birthday cake", "🎂"],
  ["Taco", "🌮"],
  ["Dumpling", "🥟"],
  ["French fries", "🍟"],
  ["Popcorn", "🍿"],
  ["Chocolate", "🍫"],
  ["Banana", "🍌"],
];
const prompts = [
  "Most likely to befriend a ghost",
  "Most likely to pack snacks for everyone",
  "Most likely to secretly be royalty",
  "Most likely to build a robot",
  "Most likely to win a dance battle",
  "Most likely to live on the moon",
  "Most likely to be a brilliant detective",
  "Most likely to name every plant",
  "Most likely to adopt a dragon",
  "Most likely to run a tiny bakery",
  "Most likely to find a secret door",
  "Most likely to start a band",
  "Most likely to bring a map",
  "Most likely to talk to birds",
  "Most likely to invent a sport",
];
const words = [
  "night",
  "light",
  "train",
  "rain",
  "glow",
  "snow",
  "cat",
  "hat",
  "moon",
  "spoon",
  "sweet",
  "street",
  "dream",
  "stream",
  "beat",
  "feet",
  "blue",
  "shoe",
  "spark",
  "park",
  "flow",
  "show",
  "cheese",
  "breeze",
  "time",
  "rhyme",
  "ocean",
  "motion",
  "adventure",
  "remember",
  "electric",
  "fantastic",
  "galaxy",
  "gravity",
  "celebration",
  "imagination",
];
const themes = [
  "A disastrous dinner",
  "School of the future",
  "A very tiny adventure",
  "A road trip",
  "Pets with secret jobs",
  "A rainy day",
  "A party in space",
  "The perfect snack",
  "Video game heroes",
  "Life under the sea",
];
const ng = [
  "Mention a color",
  "Say a number",
  "Name an animal",
  "Say “yes”",
  "Say “no”",
  "Mention a food",
  "Say a player’s name",
  "Ask a question",
  "Laugh out loud",
  "Touch your hair",
  "Cross your arms",
  "Mention the weather",
  "Say “I think”",
  "Name a city",
  "Mention a family member",
  "Say “really”",
  "Name a sport",
  "Point at someone",
  "Say “because”",
  "Mention music",
];
const objects = [
  ["Rocket", "🚀"],
  ["Teapot", "🫖"],
  ["Umbrella", "☂️"],
  ["Cactus", "🌵"],
  ["Telescope", "🔭"],
  ["Cupcake", "🧁"],
  ["Robot", "🤖"],
  ["Bicycle", "🚲"],
  ["Lighthouse", "🗼"],
  ["Piano", "🎹"],
  ["Kite", "🪁"],
  ["Compass", "🧭"],
  ["Cloud", "☁️"],
  ["Treasure chest", "🧰"],
  ["Book", "📚"],
  ["Hot air balloon", "🎈"],
  ["Mushroom", "🍄"],
  ["Sailboat", "⛵"],
  ["Headphones", "🎧"],
  ["Chess knight", "♞"],
];
const base = (names, id, min, max) => ({
  game: id,
  players: namesValid(names, min, max).map((name) => ({ name, score: 0 })),
  turn: 0,
  round: 1,
  winner: null,
  log: [],
});
const scoreDesc = (s) =>
  s.players.map((p) => ({ label: p.name, value: p.score + (p.score === 1 ? " point" : " points") }));
const nameActs = (s, prefix, exclude = -1) =>
  s.players.flatMap((p, i) => (i !== exclude ? [act(prefix + i, p.name)] : []));
function voteActions(s, p, yes = "Approve", no = "Reject") {
  return s.votes[p] === undefined
    ? [act("yes", yes), act("no", no)]
    : [];
}
function newRhyme(s) {
  s.board = s.deck.splice(0, 9);
  s.theme = shuffle(themes)[0];
  s.phase = "claim";
  s.claim = null;
  s.votes = {};
}
export const rhyme = {
  id: "rhyme",
  localPlay: true,
  title: "Rhyme Party",
  subtitle: "Find a word. Drop a verse.",
  icon: "🎤",
  color: "#b6a3ed",
  players: [2, 8],
  duration: "15 min",
  tag: "Performance",
  source:
    "https://jelly2games.com/wp-content/themes/jelly2games/pdf/rule_rhymeparty.pdf",
  edition:
    "English localization • original English prompt deck • voice call needed remotely",
  rules: [
    "Lay out nine words and one theme. Anyone may claim a word, perform a rap using it, and rhyme while staying on theme.",
    "Other players judge: rejection by at least half of all players makes the performance fail. Otherwise score 1 for a normal word or 2 for a hard word. First to 10 wins.",
    "Replace a scored word. Change the theme between performances by agreement. English rhymes use English sounds; this is an original English deck, rather than a transliteration of Japanese rhyme cards.",
  ],
  setup(names) {
    const s = base(names, "rhyme", 2, 8);
    s.deck = shuffle(
      words.map((title, i) => ({
        title,
        value: i >= 26 ? 2 : 1,
        icon: "🎵",
        text: i >= 26 ? "Hard · 2 points" : "Normal · 1 point",
      })),
    );
    newRhyme(s);
    return s;
  },
  actions(s, p) {
    if (s.winner) return [];
    if (s.phase === "vote")
      return p !== s.claim.player ? voteActions(s, p, "Accept performance", "Reject performance") : [];
    return [
      ...s.board.map((c, i) =>
        act("claim:" + i, "Perform with “" + c.title + "”", { card: c }),
      ),
      ...(p === 0 ? [act("theme", "Change theme · group agreement")] : []),
    ];
  },
  reduce(state, a, p) {
    validate(rhyme, state, a, p);
    const s = clone(state);
    if (a.id === "theme") {
      s.theme = shuffle(themes.filter((t) => t !== s.theme))[0];
      return s;
    }
    if (a.id.startsWith("claim:")) {
      s.claim = { player: p, index: Number(a.id.split(":")[1]) };
      s.votes = {};
      s.phase = "vote";
      log(
        s,
        `${s.players[p].name} performs with “${s.board[s.claim.index].title}”.`,
      );
    } else {
      s.votes[p] = a.id === "yes";
      if (Object.keys(s.votes).length === s.players.length - 1) {
        const rejects = Object.values(s.votes).filter((v) => !v).length;
        if (rejects < Math.ceil(s.players.length / 2)) {
          const card = s.board[s.claim.index];
          s.players[s.claim.player].score += card.value;
          log(s, "Performance accepted!");
          if (!s.deck.length)
            s.deck = shuffle(
              words.map((title, i) => ({
                title,
                value: i >= 26 ? 2 : 1,
                icon: "🎵",
                text: i >= 26 ? "Hard · 2 points" : "Normal · 1 point",
              })).filter(card => !s.board.some(visible => visible.title === card.title)),
            );
          s.board[s.claim.index] = s.deck.pop();
          scoreWinner(s, 10);
        } else log(s, "Performance rejected. No points.");
        s.phase = "claim";
        s.claim = null;
        s.round++;
      }
    }
    return s;
  },
  view(s) {
    const v = clone(s);
    v.deck = [];
    v.votes = Object.fromEntries(Object.keys(v.votes).map((k) => [k, null]));
    return v;
  },
  status(s, p) {
    if (s.winner) return `${s.winner} wins!`;
    if (s.phase !== "vote") return `Theme: ${s.theme} · choose a word and perform.`;
    const word = s.board[s.claim.index].title;
    const remaining = s.players.length - 1 - Object.keys(s.votes).length;
    const waiting = `Waiting for ${remaining} more ${remaining === 1 ? "judgment" : "judgments"}.`;
    if (p === s.claim.player) return `Perform with “${word}”. Theme: ${s.theme}. ${waiting}`;
    if (Object.hasOwn(s.votes, p)) return `Judgment submitted for “${word}”. ${waiting}`;
    return `${s.players[s.claim.player].name} performs with “${word}”. Theme: ${s.theme}. Judge the rhyme and theme.`;
  },
  describe: scoreDesc,
  table(s, p = 0) {
    return rhyme.actions(s, p).some((action) => action.card) ? [] : [{ title: s.theme, cards: s.board }];
  },
};
function nextFood(s) {
  s.failed = [];
  s.phase = "perform";
  let tries = 0;
  do {
    s.turn = (s.turn + 1) % s.players.length;
    tries++;
  } while (!s.hands[s.turn].length && tries <= s.players.length);
  if (!s.hands[s.turn].length) {
    finishScores(s);
    s.prompt = null;
    s.phase = 'ended';
    return;
  }
  s.prompt = s.hands[s.turn].pop();
  s.round++;
}
export const pakumogu = {
  id: "pakumogu",
  localPlay: true,
  title: "Pakumogu",
  subtitle: "A delicious game of charades.",
  icon: "🍜",
  color: "#ffbe65",
  players: [3, 7],
  duration: "15 min",
  tag: "Charades",
  source:
    "https://jelly2games.com/wp-content/uploads/2023/05/pakumogu_rule_compressed.pdf",
  edition:
    "Retail rules • original 18-food English deck • voice/video needed remotely",
  rules: [
    "Everyone receives an equal private stack of food prompts. Unclaimed matching food pictures stay visible. The performer secretly reads a prompt and mimes eating it; use imaginary utensils if helpful.",
    "Other players race to guess. A wrong guess locks you out for that performance. The first correct guesser and the performer each earn 1 point. If everyone is wrong, discard the prompt.",
    "Take turns until all dealt prompts are used. Highest combined score wins; ties share victory here. Remote play requires a separate video call.",
  ],
  setup(names) {
    const s = base(names, "pakumogu", 3, 7),
      deck = shuffle(foods.map((_, i) => i)),
      n = Math.floor(deck.length / names.length);
    s.hands = names.map(() => deck.splice(0, n));
    s.turn = Math.floor(Math.random() * names.length);
    s.prompt = s.hands[s.turn].pop();
    s.phase = "perform";
    s.failed = [];
    s.claimed = [];
    return s;
  },
  actions(s, p) {
    if (s.winner) return [];
    if (s.phase === "perform")
      return p === s.turn
        ? [act("ready", "I have my prompt · start miming")]
        : [];
    if (p === s.turn || s.failed.includes(p)) return [];
    return foods.flatMap(([title, icon], i) =>
      s.claimed.includes(i)
        ? []
        : [
            act("guess:" + i, title, {
              card: { title, icon, text: "Choose this food" },
            }),
          ],
    );
  },
  reduce(state, a, p) {
    validate(pakumogu, state, a, p);
    const s = clone(state);
    if (a.id === "ready") s.phase = "guess";
    else if (Number(a.id.split(":")[1]) === s.prompt) {
      s.players[p].score++;
      s.players[s.turn].score++;
      s.claimed.push(s.prompt);
      log(
        s,
        `${s.players[p].name} guessed ${foods[s.prompt][0]}. Both players score!`,
      );
      nextFood(s);
    } else {
      s.failed.push(p);
      log(
        s,
        `${s.players[p].name} guessed incorrectly and sits out this prompt.`,
      );
      if (s.failed.length === s.players.length - 1) {
        log(s, `The food was ${foods[s.prompt][0]}.`);
        nextFood(s);
      }
    }
    return s;
  },
  view(s, p) {
    const v = clone(s);
    v.hands = v.hands.map((h) => h.length);
    if (p !== s.turn) v.prompt = null;
    return v;
  },
  status(s, p) {
    return s.winner
      ? `${s.winner} wins!`
      : s.phase === "perform"
        ? `${s.players[s.turn].name} is reading the secret prompt.`
        : s.failed.includes(p)
          ? "Your guess missed. Watch the mime and wait for the next food."
          : p === s.turn
            ? "Mime eating your secret food. Let the others guess."
            : `${s.players[s.turn].name} is miming. Pick one food; a wrong guess sits out this prompt.`;
  },
  describe: scoreDesc,
  table(s, p) {
    if (pakumogu.actions(s, p).some((action) => action.card)) return [];
    return [
      {
        ...(p === s.turn && s.prompt !== null ? { kind: "prompt" } : {}),
        title: p === s.turn && s.prompt !== null ? "Your secret prompt" : "The food board",
        cards:
          p === s.turn && s.prompt !== null
            ? [
                {
                  title: foods[s.prompt][0],
                  icon: foods[s.prompt][1],
                  text: "Mime eating this. Do not say its name.",
                },
              ]
            : foods.flatMap(([title, icon], i) =>
                s.claimed.includes(i) ? [] : [{ title, icon, text: "" }],
              ),
      },
    ];
  },
};
export const henken = {
  id: "henken",
  localPlay: true,
  title: "First Impressions",
  subtitle: "Who seems most likely?",
  icon: "💡",
  color: "#d4ea69",
  players: [3, 8],
  duration: "5 min",
  tag: "Party vote",
  source:
    "https://jelly2games.com/wp-content/uploads/2026/11/f103b36f0e4d85952a2a37ff95afff19.png",
  edition:
    "Henken Tango-cho rules adaptation • original friendly English prompts",
  rules: [
    "Reveal a “most likely to” prompt. Simultaneously point to another player, or raise your hand to nominate yourself. Choose yourself here to raise your hand. Ballots stay secret until everyone chooses.",
    "When someone points to a player who raised their hand, both gain 1 point. Repeat with fresh prompts. First to 3 wins; simultaneous leaders share victory. Keep the prompts friendly.",
  ],
  setup(names) {
    const s = base(names, "henken", 3, 8);
    s.deck = shuffle(prompts);
    s.prompt = s.deck.pop();
    s.ballots = {};
    s.phase = "vote";
    return s;
  },
  actions(s, p) {
    if (s.winner) return [];
    if (s.phase === "result")
      return p === 0 ? [act("next", "Next prompt")] : [];
    return s.ballots[p] === undefined
      ? nameActs(s, "vote:").map((a) => ({
          ...a,
          label:
            Number(a.id.split(":")[1]) === p
              ? "Raise my hand · nominate myself"
              : a.label,
        }))
      : [];
  },
  reduce(state, a, p) {
    validate(henken, state, a, p);
    const s = clone(state);
    if (a.id === "next") {
      if (!s.deck.length) s.deck = shuffle(prompts);
      s.prompt = s.deck.pop();
      s.ballots = {};
      s.phase = "vote";
      s.round++;
    } else {
      s.ballots[p] = Number(a.id.split(":")[1]);
      if (Object.keys(s.ballots).length === s.players.length) {
        for (let i = 0; i < s.players.length; i++) {
          const target = s.ballots[i];
          if (target !== i && s.ballots[target] === target) {
            s.players[i].score++;
            s.players[target].score++;
          }
        }
        log(
          s,
          s.players
            .map(
              (x, i) =>
                `${x.name}: ${s.ballots[i] === i ? "raised hand" : s.players[s.ballots[i]].name}`,
            )
            .join(" · "),
        );
        s.phase = "result";
        scoreWinner(s, 3);
      }
    }
    return s;
  },
  view(s, p) {
    const v = clone(s);
    v.deck = [];
    if (v.phase !== "result")
      v.ballots = Object.fromEntries(
        Object.keys(v.ballots).map((k) => [
          k,
          Number(k) === p ? v.ballots[k] : null,
        ]),
      );
    return v;
  },
  status(s, p) {
    if (s.winner) return `${s.winner} wins!`;
    if (s.phase !== "vote") return "Reveal! Matching pointers and volunteers score.";
    if (Object.hasOwn(s.ballots, p)) {
      const remaining = s.players.length - Object.keys(s.ballots).length;
      return `Choice submitted. Waiting for ${remaining} other ${remaining === 1 ? "player" : "players"}.`;
    }
    return s.prompt;
  },
  describe: scoreDesc,
  table(s) {
    return [
      {
        title: "This round",
        cards: [
          {
            title: s.prompt,
            icon: "💭",
            text:
              s.phase === "result"
                ? s.players
                    .map(
                      (x, i) =>
                        `${x.name}: ${s.ballots[i] === i ? "raised a hand" : s.players[s.ballots[i]]?.name}`,
                    )
                    .join(" · ")
                : "Point to someone, or raise your hand. Votes reveal together.",
          },
        ],
      },
    ];
  },
};
function endTaboo(s) {
  const alive = s.players.filter((p) => !p.out);
  if (alive.length <= 1) {
    s.winner = alive.map((p) => p.name).join(" & ") || "No survivors";
    s.phase = "ended";
  }
}
export const taboo = {
  id: "taboo",
  localPlay: true,
  title: "Taboo Talk",
  subtitle: "Everyone knows your taboo. Except you.",
  icon: "🤫",
  color: "#88c9e8",
  players: [2, 8],
  duration: "5 min",
  tag: "Conversation",
  source:
    "https://jelly2games.com/wp-content/uploads/2026/11/539c140c446748aff2893c6579ec8125.pdf",
  edition:
    "Retail rules • original English taboo prompts • voice/video needed remotely",
  timer: true,
  rules: [
    "Each player gets one forbidden word category or action. Everyone can see it except its owner. Talk freely for 5 minutes; answer questions. The remaining time stays hidden.",
    "Flag a taboo breach. If at least half of all players approve, that player is eliminated. Eliminated players still talk and vote. A challenge to guess your own taboo succeeds with approval from at least half of all players and wins immediately; failure eliminates you.",
    "No challenges while a flag is being judged. Challenge and judgment discussion cannot trigger elimination. Last survivor, successful challenger, or all survivors when time expires win. Players judge meaning; the app does not listen. Explicit screen votes replace the physical five-second show of hands.",
  ],
  setup(names) {
    const s = base(names, "taboo", 2, 8);
    s.secrets = shuffle(ng).slice(0, names.length);
    s.players.forEach((p) => (p.out = false));
    s.phase = "talk";
    s.startedAt = Date.now();
    s.endsAt = s.startedAt + 300000;
    s.case = null;
    s.votes = {};
    return s;
  },
  actions(s, p) {
    if (s.winner) return [];
    if (s.phase === "vote")
      return s.case.type === "flag" || p !== s.case.target
        ? voteActions(s, p, ...(s.case.type === "flag"
          ? ["Taboo was broken", "No breach"] : ["Correct guess", "Incorrect guess"]))
        : [];
    return [
      ...nameActs(s, "flag:", p)
        .filter((a) => !s.players[Number(a.id.split(":")[1])].out)
        .map((a) => ({ ...a, label: "Flag " + a.label + " · discuss breach" })),
      ...(!s.players[p].out
        ? [act("challenge", "Challenge · say my taboo aloud")]
        : []),
      ...(p === 0 ? [act("time", "Check whether time is up")] : []),
    ];
  },
  reduce(state, a, p) {
    validate(taboo, state, a, p);
    // Enforce the host deadline inside the transaction, even between timer ticks.
    const expired = taboo.tick(state);
    if (expired !== state) return expired;
    const s = clone(state);
    if (a.id === "time") {
      if (Date.now() >= s.endsAt) {
        s.winner =
          s.players
            .filter((x) => !x.out)
            .map((x) => x.name)
            .join(" & ") || "No survivors";
        s.phase = "ended";
      }
      return s;
    }
    if (a.id === "challenge" || a.id.startsWith("flag:")) {
      s.case = {
        type: a.id === "challenge" ? "challenge" : "flag",
        target: a.id === "challenge" ? p : Number(a.id.split(":")[1]),
        caller: p,
      };
      s.votes = {};
      s.phase = "vote";
      s.round++;
    } else {
      s.votes[p] = a.id === "yes";
      if (
        Object.keys(s.votes).length ===
        s.players.length - (s.case.type === "challenge" ? 1 : 0)
      ) {
        const passed =
            Object.values(s.votes).filter(Boolean).length >=
            Math.ceil(s.players.length / 2),
          who = s.players[s.case.target];
        if (s.case.type === "challenge" && passed) {
          s.winner = who.name;
          s.phase = "ended";
          log(s, `${who.name} correctly identified their taboo and wins!`);
        } else {
          if (s.case.type === "challenge" || passed) {
            who.out = true;
            log(
              s,
              `${who.name} is eliminated. Taboo: ${s.secrets[s.case.target]}.`,
            );
          } else log(s, "Flag rejected. Conversation continues.");
          s.phase = "talk";
          s.case = null;
          s.votes = {};
          endTaboo(s);
        }
      }
    }
    return s;
  },
  view(s, p) {
    const v = clone(s);
    v.secrets[p] =
      v.players[p].out || v.winner ? v.secrets[p] : "Your secret taboo";
    v.votes = Object.fromEntries(Object.keys(v.votes).map((k) => [k, null]));
    v.timeExpired = Date.now() >= v.endsAt;
    delete v.endsAt;
    delete v.startedAt;
    return v;
  },
  status(s, p) {
    if (s.winner) return `${s.winner} wins!`;
    if (s.phase === "vote") {
      const who = s.players[s.case.target].name;
      const remaining = s.players.length - (s.case.type === "challenge" ? 1 : 0) - Object.keys(s.votes).length;
      const waiting = `Waiting for ${remaining} more ${remaining === 1 ? "judgment" : "judgments"}.`;
      if (s.case.type === "challenge" && p === s.case.target) return `Your taboo guess is being judged. ${waiting}`;
      if (Object.hasOwn(s.votes, p)) return `Judgment submitted for ${s.case.type === "challenge" ? `${who}’s guess` : `the flag on ${who}`}. ${waiting}`;
      return `${who}: ${s.case.type === "challenge" ? "says their taboo guess aloud. Is it correct?" : "was flagged. Was their taboo broken?"}`;
    }
    return s.players[p]?.out
      ? "You’re eliminated, but can still talk, flag breaches and judge. Your taboo is revealed."
      : "Talk freely. Your own taboo is hidden. The clock runs quietly.";
  },
  describe(s) {
    return s.players.map((p) => ({
      label: p.name,
      value: p.out ? "Eliminated · can still vote" : "Still in",
    }));
  },
  table(s, p) {
    return [
      {
        title: s.winner ? "All taboos · revealed"
          : s.players[p]?.out ? "Taboos · your eliminated seat is revealed"
          : "Everyone else’s taboos · keep your own hidden",
        cards: s.players.map((pl, i) => ({
          title: pl.name,
          icon: i === p ? "🙈" : "🤫",
          text: s.secrets[i],
        })),
      },
    ];
  },
};
export const poiyone = {
  id: "poiyone",
  localPlay: true,
  title: "That’s So You!",
  subtitle: "Think alike. Win together.",
  icon: "🫖",
  color: "#eeb4cc",
  players: [2, 6],
  duration: "5 min",
  tag: "Cooperative",
  source: "https://jelly2games.com/wp-content/uploads/2026/11/poiyone_rule.pdf",
  edition: "Poiyone short-game adaptation • original object deck",
  rules: [
    "One player is the parent. Reveal one more object than there are players. The parent secretly assigns every player, including themselves, to a different object, guided by personality associations.",
    "The other players discuss how the parent assigned everyone. A child submits a complete group guess; the parent gives no hints. Match every name to win together. Otherwise the short game ends in a loss.",
    "The parent makes assignments privately on their own device. Children discuss and submit guesses from theirs. Object illustrations and names here are an original replacement deck.",
  ],
  setup(names) {
    const s = base(names, "poiyone", 2, 6);
    s.parent = Math.floor(Math.random() * names.length);
    s.objects = shuffle(objects).slice(0, names.length + 1);
    s.assignments = {};
    s.guesses = {};
    s.phase = "assign";
    s.target = 0;
    return s;
  },
  actions(s, p) {
    if (s.winner) return [];
    if (s.phase === "assign" && p === (s.parent ?? 0)) {
      const used = Object.values(s.assignments);
      return s.objects.flatMap(([title, icon], i) =>
        !used.includes(i)
          ? [
              act("assign:" + i, title, {
                card: {
                  title,
                  icon,
                  text: "Assign to " + s.players[s.target].name,
                },
              }),
            ]
          : [],
      );
    }
    if (s.phase === "guess" && p !== (s.parent ?? 0)) {
      const used = Object.values(s.guesses);
      return s.objects.flatMap(([title, icon], i) =>
        !used.includes(i) && s.occupied.includes(i)
          ? [
              act("guess:" + i, title, {
                card: {
                  title,
                  icon,
                  text: "Group guess for " + s.players[s.target].name,
                },
              }),
            ]
          : [],
      );
    }
    return [];
  },
  reduce(state, a, p) {
    validate(poiyone, state, a, p);
    const s = clone(state),
      i = Number(a.id.split(":")[1]);
    if (s.phase === "assign") {
      s.assignments[s.target] = i;
      if (++s.target === s.players.length) {
        s.occupied = Object.values(s.assignments).sort((a, b) => a - b);
        s.target = 0;
        s.phase = "guess";
      }
    } else {
      s.guesses[s.target] = i;
      if (++s.target === s.players.length) {
        const ok = s.players.every((_, i) => s.assignments[i] === s.guesses[i]);
        s.winner = ok ? "Everyone · perfect match" : "The objects · try again";
        s.phase = "result";
        log(
          s,
          ok
            ? "Every association matched. The group wins!"
            : "The associations did not all match.",
        );
      }
    }
    return s;
  },
  view(s, p) {
    const v = clone(s);
    if (p !== (s.parent ?? 0) && s.phase !== "result") v.assignments = {};
    return v;
  },
  status(s, p) {
    if (s.phase === "result") return s.winner.startsWith("Everyone")
      ? "Everyone wins!" : "Not quite. Compare the associations and try again.";
    const parent = s.players[s.parent ?? 0].name;
    const step = `${s.target + 1} of ${s.players.length}`;
    const target = s.players[s.target].name;
    return s.phase === "assign"
      ? `${parent} (parent) · ${step}: secretly choose ${target}’s object.`
      : `${p === (s.parent ?? 0) ? "Parent: give no hints. Children" : "Discuss together"} · ${step}: what did ${parent} choose for ${target}?`;
  },
  describe(s) {
    return [
      { label: "Mode", value: "Cooperative short game" },
      { label: "Parent", value: s.players[s.parent ?? 0].name },
    ];
  },
  result(s) {
    const correct = s.players.filter((_, i) => s.assignments[i] === s.guesses[i]).length;
    return {
      tone: correct === s.players.length ? 'success' : 'neutral',
      title: correct === s.players.length ? 'Everyone wins!' : `${correct} of ${s.players.length} associations matched`,
      message: correct === s.players.length ? 'You read the parent’s mind. Every association matched.' : 'See what the parent chose and what the group guessed below. Then give it another try.',
    };
  },
  table(s, p) {
    const parent = s.parent ?? 0;
    const previous = s.phase === "assign" && p === parent ? s.assignments
      : s.phase === "guess" ? s.guesses : {};
    const entries = Object.entries(previous).map(([seat, object]) => ({
      label: s.players[Number(seat)].name, value: s.objects[object][0],
    }));
    if (s.phase === "guess") {
      const unused = s.objects.findIndex((_, index) => !s.occupied.includes(index));
      if (unused >= 0) entries.push({label: "Unused object", value: s.objects[unused][0]});
    }
    const summary = entries.length ? [{
      kind: "selection-summary",
      title: s.phase === "assign" ? "Your assignments · private" : "Group guesses so far",
      entries, cards: [],
    }] : [];
    const choosing = Number.isInteger(p) && poiyone.actions(s, p).some((action) => action.card);
    const comparison = s.phase === 'result' ? [{
      title: 'The reveal · parent choices and group guesses',
      cards: s.players.map((player, i) => ({
        title: player.name,
        icon: s.assignments[i] === s.guesses[i] ? '✓' : '↔',
        text: `Parent chose: ${s.objects[s.assignments[i]][0]}. Group guessed: ${s.objects[s.guesses[i]][0]}. ${s.assignments[i] === s.guesses[i] ? 'Match!' : 'Different association.'}`,
      })),
    }] : [];
    return [
      ...summary,
      ...comparison,
      ...(!choosing ? [{
        title: "The objects",
        cards: s.objects.map(([title, icon], i) => ({
          title,
          icon,
          text:
            s.phase === "result"
              ? s.players
                  .filter((_, j) => s.assignments[j] === i)
                  .map((p) => p.name)
                  .join(", ")
              : s.phase === "guess"
                ? s.occupied.includes(i)
                  ? "Assigned to someone"
                  : "Unused object"
                : "",
        })),
      }] : []),
    ];
  },
};
taboo.tick = function (state, now = Date.now()) {
  if (state.winner || now < state.endsAt) return state;
  const s = clone(state);
  s.winner =
    s.players
      .filter((x) => !x.out)
      .map((x) => x.name)
      .join(" & ") || "No survivors";
  s.phase = "ended";
  log(s, "Time is up. All remaining players win.");
  return s;
};
export const partyGames = [rhyme, pakumogu, henken, taboo, poiyone];
