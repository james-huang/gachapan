import {
  clone,
  shuffle,
  act,
  validate,
  namesValid,
  finishScores,
  log,
} from "../js/utils.js";
const normalize = (shape) => {
  const x = Math.min(...shape.map((c) => c[0])),
    y = Math.min(...shape.map((c) => c[1]));
  return shape
    .map((c) => [c[0] - x, c[1] - y])
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
};
const key = (shape) => JSON.stringify(normalize(shape));
export function transforms(shape) {
  const seen = new Map();
  for (const flip of [1, -1])
    for (let r = 0; r < 4; r++) {
      let xs = shape.map(([x, y]) => [x * flip, y]);
      for (let i = 0; i < r; i++) xs = xs.map(([x, y]) => [-y, x]);
      xs = normalize(xs);
      seen.set(key(xs), xs);
    }
  return [...seen.values()];
}
export function canFit(a, b, target) {
  if (a.length + b.length !== target.length) return false;
  const cells = new Set(target.map((c) => c.join(",")));
  for (const x of transforms(a))
    for (const [tx, ty] of target)
      for (const [ax, ay] of x) {
        const dx = tx - ax,
          dy = ty - ay,
          placed = x.map(([cx, cy]) => [cx + dx, cy + dy]);
        if (!placed.every((c) => cells.has(c.join(",")))) continue;
        const occupied = new Set(placed.map((c) => c.join(",")));
        const rest = target.filter((c) => !occupied.has(c.join(",")));
        if (transforms(b).some((z) => key(z) === key(rest))) return true;
      }
  return false;
}
const shapes = [
  [
    [0, 0],
    [1, 0],
    [2, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 2],
  ],
  [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 2],
    [2, 2],
  ],
];
function targetFor(pieces) {
  const pair = shuffle(pieces.map((_, i) => i)).slice(0, 2);
  const a = shuffle(transforms(pieces[pair[0]].sides[pieces[pair[0]].face]))[0],
    b = shuffle(transforms(pieces[pair[1]].sides[pieces[pair[1]].face]))[0];
  const dx = Math.max(...a.map((c) => c[0])) + 1;
  const ys = [...new Set(a.filter((c) => c[0] === dx - 1).map((c) => c[1]))];
  const by = b.filter((c) => c[0] === 0)[0][1];
  const dy = shuffle(ys)[0] - by;
  return normalize([...a, ...b.map(([x, y]) => [x + dx, y + dy])]);
}
const shapeCard = (shape, title, text = "") => ({
  title,
  text,
  cells: shape,
  icon: "",
});
export const game = {
  id: "split",
  localPlay: true,
  title: "SPLIT",
  subtitle: "Two pieces. One perfect fit.",
  icon: "🧩",
  color: "#77c2df",
  players: [2, 8],
  duration: "10 min",
  tag: "Spatial race",
  source: "https://jelly2games.com/wp-content/uploads/2024/07/split_rule.pdf",
  edition: "Rules adaptation • original generated puzzles and geometric pieces",
  rules: [
    "Find two face-up pieces that combine to fill the target exactly, with no overlap. You may rotate or mirror either visible shape. Select your two pieces; the app checks every placement.",
    "The first correct pair earns 1 point. Both piece cards then flip to their reverse shapes, and a new target appears. A wrong pair locks that player out of the current puzzle. If everyone is stuck, agree to skip.",
    "After 12 puzzles, highest score wins. This web edition uses a shorter match and generated puzzles with original piece shapes, rather than reproducing the unavailable retail puzzle cards. Race results use host arrival order online, so latency can affect close claims.",
  ],
  setup(names) {
    const pieces = shapes.map((shape, i) => ({
      sides: [shape, shapes[(i + 3) % shapes.length]],
      face: 0,
    }));
    return {
      game: "split",
      players: namesValid(names, 2, 8).map((name) => ({ name, score: 0 })),
      pieces,
      target: targetFor(pieces),
      selected: {},
      locked: [],
      round: 1,
      turn: 0,
      winner: null,
      log: [],
    };
  },
  actions(s, p) {
    if (s.winner) return [];
    const xs = s.locked.includes(p)
      ? []
      : s.pieces.flatMap((piece, i) =>
          s.selected[p] !== i
            ? [
                act("piece:" + i, `Choose piece ${i + 1}`, {
                  card: shapeCard(
                    piece.sides[piece.face],
                    `Piece ${i + 1}`,
                    s.selected[p] === undefined
                      ? "First piece"
                      : "Pair with piece " + (s.selected[p] + 1),
                  ),
                }),
              ]
            : [],
        );
    if (s.selected[p] !== undefined)
      xs.push(act("clear", "Clear my selection"));
    if (p === 0) xs.push(act("skip", "Skip puzzle · group agreement"));
    return xs;
  },
  reduce(state, a, p) {
    validate(game, state, a, p);
    const s = clone(state);
    let advance = a.id === "skip";
    if (a.id === "clear") delete s.selected[p];
    if (a.id.startsWith("piece:")) {
      const i = Number(a.id.split(":")[1]);
      if (s.selected[p] === undefined) s.selected[p] = i;
      else {
        const j = s.selected[p],
          a = s.pieces[i],
          b = s.pieces[j];
        if (canFit(a.sides[a.face], b.sides[b.face], s.target)) {
          s.players[p].score++;
          log(
            s,
            `${s.players[p].name} solved puzzle ${s.round} with pieces ${i + 1} and ${j + 1}.`,
          );
          a.face = 1 - a.face;
          b.face = 1 - b.face;
          advance = true;
        } else {
          s.locked.push(p);
          delete s.selected[p];
          log(s, `${s.players[p].name} chose a pair that does not fit.`);
        }
      }
    }
    if (advance) {
      s.round++;
      s.selected = {};
      s.locked = [];
      if (s.round > 12) finishScores(s);
      else s.target = targetFor(s.pieces);
    }
    return s;
  },
  view(s, p) {
    const v = clone(s);
    v.pieces.forEach((piece) => {
      piece.sides[1 - piece.face] = null;
    });
    v.selected = s.selected[p] === undefined ? {} : { [p]: s.selected[p] };
    return v;
  },
  status(s, p) {
    return s.winner
      ? `${s.winner} wins!`
      : s.locked.includes(p)
        ? "That pair did not fit. Wait for the next puzzle."
        : s.selected[p] !== undefined
          ? `Piece ${s.selected[p] + 1} selected. Choose its partner.`
          : `Puzzle ${s.round}/12 · find the two matching pieces.`;
  },
  describe(s) {
    return s.players.map((p) => ({
      label: p.name,
      value: p.score + " puzzles",
    }));
  },
  table(s, p = 0) {
    const selected = s.selected[p];
    const choosing = game.actions(s, p).some((action) => action.card);
    return [
      {
        title: "Target · fill this outline",
        cards: [shapeCard(s.target, "Target")],
      },
      ...(selected !== undefined ? [{
        kind: "selected-piece",
        title: "Your first piece · choose its partner",
        cards: [shapeCard(s.pieces[selected].sides[s.pieces[selected].face], `Piece ${selected + 1}`, "Rotate or mirror it to fill the target.")],
      }] : []),
      ...(!choosing ? [{
        title: "Face-up pieces · rotations and reflections allowed",
        cards: s.pieces.map((p, i) =>
          shapeCard(p.sides[p.face], `Piece ${i + 1}`),
        ),
      }] : []),
    ];
  },
};
export default game;
