// Only preserve an unfinished move for the same player in the same match.
export function preservedDraft(previous, current) {
  if (!previous || !current || previous.game !== current.game ||
      previous.viewer !== current.viewer || previous.match !== current.match ||
      previous.action !== current.action) return null;
  return { value: previous.value, start: previous.start, end: previous.end };
}

// A preview is only an invitation to act; resolve its move against the live table.
export function previewAction(preview, current, actions) {
  if (!preview || !current || preview.game !== current.game ||
      preview.viewer !== current.viewer || preview.match !== current.match ||
      preview.revision !== current.revision) return null;
  return actions.find(action => action.id === preview.action) || null;
}
