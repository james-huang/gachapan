// These agents see only the same filtered view as their seat. Performance
// games expose their generated text as a public cue, never a hidden answer.
const rhymePairs = {
  night: "light", light: "night", train: "rain", rain: "train",
  glow: "snow", snow: "glow", cat: "hat", hat: "cat", moon: "spoon",
  spoon: "moon", sweet: "street", street: "beat", dream: "stream",
  stream: "dream", beat: "feet", feet: "beat", blue: "shoe", shoe: "blue",
  spark: "park", park: "spark", flow: "show", show: "flow",
  cheese: "breeze", breeze: "cheese", time: "rhyme", rhyme: "time",
  ocean: "motion", motion: "ocean", adventure: "venture",
  remember: "December", electric: "dielectric", fantastic: "elastic",
  celebration: "imagination", imagination: "celebration",
};
const scenes = {
  "A disastrous dinner": "The dinner burned; the plates began to fly",
  "School of the future": "At future school, our robot teachers fly",
  "A very tiny adventure": "Our tiny crew climbed grass a mile high",
  "A road trip": "On our road trip, the mountains rolled on by",
  "Pets with secret jobs": "Our secret-agent pets slipped past the spy",
  "A rainy day": "The rain came down; we watched the puddles rise",
  "A party in space": "At our space party, stars danced in the sky",
  "The perfect snack": "We made the perfect snack; give it a try",
  "Video game heroes": "Our game heroes reached a castle in the sky",
  "Life under the sea": "Under the sea, bright fish came swimming by",
};
// Public conversation prompts depend on seat and round, never anyone's taboo.
// Humans can flag a breach visible in this text just as they can spoken words.
const conversation = [
  "I think a blue robot should organize our next picnic. What would you bring?",
  "My imaginary cat has become a detective. What mystery should it solve?",
  "Yes, three pancakes would make a very good breakfast.",
  "I'd take a train to Paris because the journey sounds fun.",
  "A rainy afternoon is perfect for listening to music.",
  "My brother once tried to invent a new sport with a balloon.",
  "No, I would never trust a dragon to look after my sandwiches.",
  "Really, a tiny bakery on the moon sounds delightful. Who wants to visit?",
];
// Original text descriptions of eating gestures. The mapping is public so a
// bot can interpret another bot's text mime without receiving its secret.
const foodMimes = [
  "I lift a triangular slice with both hands, stretch a stringy topping, and bite the tip.",
  "I twirl long strands around an imaginary fork, then slurp a mouthful of tomato-coated strands.",
  "I scoop warm liquid from a deep bowl with a spoon, blow on it, and sip.",
  "I hold a tiny rice roll in chopsticks, dip it, and eat it in one bite.",
  "I hold a cone, lick a melting frozen scoop, and catch a drip.",
  "I hold a long cob horizontally, nibble across a row, and rotate it.",
  "I hold two slices of bread around a filling with both hands and bite the corner.",
  "I drizzle syrup over a flat breakfast stack, cut a triangle with a fork, and eat it.",
  "I hold a huge juicy wedge, bite its red center, and spit out a seed.",
  "I polish a round crunchy fruit, bite through its skin, and rotate around the core.",
  "I lift long strands out of a steaming bowl with chopsticks and slurp them.",
  "I blow out tiny candles, cut a frosted celebration slice, and lift it with a fork.",
  "I tilt my head to bite a curved crunchy shell full of fillings without spilling them.",
  "I pick up a small folded dough parcel with chopsticks, dip it, and nibble carefully.",
  "I pinch a thin golden potato stick, dip its end in sauce, and crunch it.",
  "I scoop airy little popped kernels from a tub and toss them into my mouth.",
  "I unwrap a dark sweet bar, snap off a square, and let it melt in my mouth.",
  "I peel back the skin of a curved yellow fruit in strips and bite the soft end.",
];

export function partyBotNote(gameId) {
  return {
    rhyme: "Bots perform short written verses. Human performances need your judgment; bots cannot hear speech.",
    pakumogu: "Bots show written eating gestures and can read other bot gestures. Choose a guess for a bot watching a human mime.",
    henken: "Bots make playful associations from the public prompt and player names; they do not know anyone's personality.",
    taboo: "Bots offer written conversation prompts you can flag for visible breaches. They cannot hear speech or observe gestures; handle their judgments yourself. They never invent breaches or guess their hidden taboo.",
    poiyone: "Bots associate public names with objects using a consistent local rule. Bot teams may agree easily; human associations can differ.",
  }[gameId] ?? null;
}

export function partyBotCue(view, seat) {
  if (view.winner) return null;
  if (view.game === "taboo" && view.phase === "talk" &&
      view.players[seat] && !view.players[seat].out) {
    const index = ((view.round - 1) * 3 + seat) % conversation.length;
    return conversation[index];
  }
  if (view.game === "pakumogu" && seat === view.turn &&
      Number.isInteger(view.prompt)) return foodMimes[view.prompt] ?? null;
  if (view.game === "rhyme" && view.phase === "vote" &&
      view.claim?.player === seat) {
    const word = view.board[view.claim.index]?.title;
    const partner = rhymePairs[word];
    if (!partner) return null;
    return `${scenes[view.theme] ?? `Our scene is ${view.theme}`}.
The scene gets a beat and a word: ${word};
The echo comes back with a rhyme: ${partner}.`;
  }
  return null;
}

function hash(text) {
  let result = 2166136261;
  for (const character of text.normalize("NFKC").toLowerCase()) {
    result ^= character.codePointAt(0);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

// Find the best one-to-one association from public names and objects. At most
// 7P6 = 5040 leaves, so this stays small and runs entirely in the browser.
function associations(view) {
  const available = view.phase === "guess"
    ? [...view.occupied].sort((a, b) => a - b)
    : view.objects.map((_, index) => index);
  let bestScore = -Infinity, best = [];
  function search(seat, remaining, picked, score) {
    if (seat === view.players.length) {
      if (score > bestScore) {
        bestScore = score;
        best = picked;
      }
      return;
    }
    for (const object of remaining) {
      const affinity = hash(`${view.players[seat].name}|${view.objects[object][0]}`) % 10000;
      search(seat + 1, remaining.filter(index => index !== object),
        [...picked, object], score + affinity);
    }
  }
  search(0, available, [], 0);
  return best;
}

export function chooseParty(view, seat, actions, {
  random = Math.random, cue = null, observedVerdict,
} = {}) {
  if (!actions?.length || view.winner) return null;
  const choose = id => actions.some(action => action.id === id) ? {id} : null;
  switch (view.game) {
    case "rhyme": {
      if (view.phase === "vote") {
        if (typeof observedVerdict === "boolean")
          return choose(observedVerdict ? "yes" : "no");
        const writtenPerformance = partyBotCue(view, view.claim.player);
        return writtenPerformance && cue === writtenPerformance ? choose("yes") : null;
      }
      const candidates = actions.filter(action => action.id.startsWith("claim:") &&
        rhymePairs[view.board[Number(action.id.split(":")[1])]?.title]);
      candidates.sort((a, b) => (b.card?.value ?? 1) - (a.card?.value ?? 1));
      // Unsupported words need a human performer; do not manufacture a rhyme.
      return candidates.length ? choose(candidates[0].id) : null;
    }
    case "pakumogu": {
      if (view.phase === "perform") return choose("ready");
      const food = foodMimes.indexOf(cue);
      // A human's real-world mime is not represented in the browser state.
      return food >= 0 ? choose(`guess:${food}`) : null;
    }
    case "henken": {
      if (view.phase === "result") return choose("next");
      let target = 0, best = -1;
      view.players.forEach((player, index) => {
        const affinity = hash(`${view.prompt}|${player.name}`);
        if (affinity > best) { target = index; best = affinity; }
      });
      return choose(`vote:${target}`);
    }
    case "poiyone": {
      const target = associations(view)[view.target];
      const prefix = view.phase === "assign" ? "assign" : "guess";
      return choose(`${prefix}:${target}`) ?? choose(actions[0].id);
    }
    case "taboo": {
      if (view.phase === "vote")
        return typeof observedVerdict === "boolean"
          ? choose(observedVerdict ? "yes" : "no") : null;
      return view.timeExpired ? choose("time") : null;
    }
    default: return null;
  }
}
