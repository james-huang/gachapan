export const clone = (s) => structuredClone(s);
export function randomId() {
  if (typeof globalThis.crypto.randomUUID === "function")
    return globalThis.crypto.randomUUID();
  // randomUUID requires a secure context; getRandomValues also works over HTTP.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return [hex.slice(0, 4), hex.slice(4, 6), hex.slice(6, 8),
    hex.slice(8, 10), hex.slice(10)].map((part) => part.join("")).join("-");
}
export function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const x = new Uint32Array(1);
    globalThis.crypto.getRandomValues(x);
    const j = x[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const act = (id, label, rest = {}) => ({ id, label, ...rest });
export function validate(game, s, a, p) {
  if (
    !Number.isInteger(p) ||
    p < 0 ||
    p >= s.players.length ||
    !a ||
    typeof a.id !== "string" ||
    !game.actions(s, p).some((x) => x.id === a.id)
  )
    throw new Error("That action is no longer available.");
}
export function scoreWinner(s, target) {
  const best = Math.max(...s.players.map((p) => p.score));
  if (best >= target)
    s.winner = s.players
      .filter((p) => p.score === best)
      .map((p) => p.name)
      .join(" & ");
}
export function finishScores(s) {
  const best = Math.max(...s.players.map((p) => p.score));
  s.winner = s.players
    .filter((p) => p.score === best)
    .map((p) => p.name)
    .join(" & ");
}
export function namesValid(names, min, max) {
  if (!Array.isArray(names) || names.length < min || names.length > max)
    throw new Error(`Choose ${min}–${max} players.`);
  if (names.some(name => typeof name !== 'string' || !name.trim()))
    throw new Error('Enter a name for every player.');
  const used = new Set();
  return names.map((name, i) => {
    const base = Array.from(name.trim()).slice(0, 24).join('');
    let label = base, suffix = i + 1;
    while (used.has(label.normalize('NFKC').toLowerCase())) {
      label = `${Array.from(base).slice(0, 18).join('')} · ${suffix++}`;
    }
    used.add(label.normalize('NFKC').toLowerCase());
    return label;
  });
}
export function log(s, message) {
  s.log.push(message);
  s.log = s.log.slice(-50);
}
