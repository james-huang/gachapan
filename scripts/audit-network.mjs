import { performance } from "node:perf_hooks";
import { games } from "../js/catalog.js";
import { decisionKey } from "../js/session.js";

const bytes = value => Buffer.byteLength(JSON.stringify(value), "utf8");
const matchId = "00000000-0000-4000-8000-000000000000";
const results = [];
let seed = 617203;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
// Reproducible fixtures in this separate audit process only, never in the game.
const originalRandomValues = crypto.getRandomValues;
crypto.getRandomValues = array => {
  const view = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  for (let i = 0; i < view.length; i++) view[i] = Math.floor(random() * 256);
  return array;
};

// Exercise real legal transitions, at minimum and maximum room sizes, with both
// normal names and the maximum 24-code-point names (including multibyte text).
for (const game of games) {
  const row = { game: game.id, initialSnapshotBytes: 0, maxSnapshotBytes: 0,
    maxActionBytes: 0, maxHostBytesPerUpdate: 0, maxAuthoritativeBytes: 0,
    maxLogEntries: 0, snapshots: 0, moves: 0, viewP95Ms: 0 };
  const timings = [];
  for (const count of new Set(game.players)) {
    for (const longNames of [false, true]) {
      let state = game.setup(Array.from({ length: count }, (_, i) =>
        longNames ? "🧙".repeat(23) + (i + 1) : `Player ${i + 1}`));
      const sequences = Array(count).fill(0);
      for (let revision = 0; revision <= 180; revision++) {
        let egress = 0;
        const window = decisionKey(state);
        row.maxAuthoritativeBytes = Math.max(row.maxAuthoritativeBytes, bytes(state));
        row.maxLogEntries = Math.max(row.maxLogEntries, state.log.length);
        const candidates = [];
        for (let seat = 0; seat < count; seat++) {
          const start = performance.now();
          const view = game.view(state, seat), actions = game.actions(state, seat);
          timings.push(performance.now() - start);
          const size = bytes({ type: "state", payload: {
            gameId: game.id, state: view, actions, viewer: seat, revision,
            matchId, window, seq: sequences[seat], feedback: null,
          } });
          row.snapshots++;
          row.maxSnapshotBytes = Math.max(row.maxSnapshotBytes, size);
          if (revision === 0) row.initialSnapshotBytes = Math.max(row.initialSnapshotBytes, size);
          if (seat) egress += size;
          for (const action of actions) {
            const value = action.input
              ? state.piles.map(pile => pile.at(-1) ?? "").join("")
              : undefined;
            const packet = { type: "move", id: action.id, value, revision,
              matchId, window, seq: sequences[seat] };
            row.maxActionBytes = Math.max(row.maxActionBytes, bytes({ type: "action", action: packet }));
            candidates.push({ seat, packet });
          }
        }
        row.maxHostBytesPerUpdate = Math.max(row.maxHostBytesPerUpdate, egress);
        if (state.winner || revision === 180 || !candidates.length) break;
        let advanced = false;
        while (candidates.length) {
          const index = Math.floor(random() * candidates.length);
          const [{ seat, packet }] = candidates.splice(index, 1);
          try {
            state = game.reduce(state, packet, seat);
            sequences[seat]++;
            row.moves++;
            advanced = true;
            break;
          } catch { /* An offered input action can still reject invalid text. */ }
        }
        if (!advanced) break;
      }
    }
  }
  timings.sort((a, b) => a - b);
  row.viewP95Ms = Number(timings[Math.floor(timings.length * .95)].toFixed(3));
  results.push(row);
}

crypto.getRandomValues = originalRandomValues;
if (process.argv.includes("--json")) console.log(JSON.stringify(results, null, 2));
else console.table(results);
if (results.some(row => row.maxSnapshotBytes > 48 * 1024 || row.maxActionBytes > 4096)) {
  console.error("Sampled game traffic exceeded the transport packet limits.");
  process.exitCode = 1;
}
