// Only preserve an unfinished move for the same player in the same match.
export function preservedDraft(previous, current) {
  if (!previous || !current || previous.game !== current.game ||
      previous.viewer !== current.viewer || previous.match !== current.match ||
      previous.action !== current.action) return null;
  return { value: previous.value, start: previous.start, end: previous.end };
}
