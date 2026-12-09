// A curtain protects a genuinely private decision, while public boards stay visible.
export function privacyKey(game, state, viewer) {
  if (state.winner) return null;
  switch (game.id) {
    case 'bahamut': case 'taboo': return `${game.id}:${viewer}`;
    case 'henken': return state.phase === 'vote' ? `ballot:${state.round}:${viewer}` : null;
    case 'rhyme': return state.phase === 'vote' && viewer !== state.claim.player ? `judgment:${state.round}:${viewer}` : null;
    case 'pakumogu': return viewer === state.turn && state.prompt !== null ? `food:${state.round}:${viewer}` : null;
    case 'poiyone': return state.phase === 'assign' && viewer === (state.parent ?? 0) ? `parent:${state.round}` : null;
    default: return null;
  }
}

export function shouldCover(game, previous, previousViewer, next, nextViewer) {
  const key = privacyKey(game, next, nextViewer);
  return key !== null && (previousViewer !== nextViewer || key !== privacyKey(game, previous, previousViewer));
}

// Bots receive filtered views, so they do not need a screen-passing curtain.
export function localPrivacyKey(game, state, viewer, botSeats = []) {
  const humans = state.players.filter((_, seat) => !botSeats.includes(seat)).length;
  return humans > 1 ? privacyKey(game, state, viewer) : null;
}
