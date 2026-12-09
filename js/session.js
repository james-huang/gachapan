export function decisionKey(state) {
  // Include public decision context only. This key is sent to every seat.
  const visibleLetters =
    state.game === "mitsukaruta"
      ? state.piles?.map((pile) => pile.at(-1) ?? null)
      : null;
  return JSON.stringify([
    state.game,
    state.phase,
    state.round,
    state.turn,
    state.turnNumber,
    state.resolving,
    state.choice?.kind,
    state.choice?.remaining,
    state.choice?.target,
    state.game === "bahamut" ? state.cardNumber : null,
    state.game === "bahamut" ? state.attacks?.length : null,
    state.claim?.player,
    state.claim?.index,
    state.claim?.word,
    state.case?.type,
    state.case?.target,
    state.target,
    state.current,
    state.theme,
    Boolean(state.winner),
    visibleLetters,
  ]);
}

export function isCurrentAction(state, packet, matchId, expectedSeq) {
  return Boolean(
    state &&
      packet &&
      packet.matchId === matchId &&
      packet.seq === expectedSeq &&
      packet.window === decisionKey(state),
  );
}
