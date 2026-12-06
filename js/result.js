const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function resultMarkup(game, state, { network = false, isHost = false } = {}) {
  if (!state.winner) return '';
  const result = game.result?.(state) ?? {
    tone: 'success', title: game.status(state), message: 'Good game. Ready for another round?',
  };
  const success = result.tone === 'success';
  const art = success ? `<div class="victory-sparks" aria-hidden="true">${Array.from({length:12},(_,i)=>`<i style="--spark:${i}"></i>`).join('')}</div><span class="victory-star" aria-hidden="true">✦</span>` : '';
  return `<section class="${success ? 'victory' : 'round-result'}" data-result="${success ? 'success' : 'neutral'}">${art}<h2>${escape(result.title)}</h2><p>${escape(result.message)}</p><div class="result-actions">${!network || isHost ? `<button class="button primary small" data-rematch>${success ? 'Play again' : 'Try again'}</button>` : '<p class="form-note">The host can start another round.</p>'}<button class="button small ghost" data-leave>${network ? 'Leave room' : 'Collection'}</button></div></section>`;
}
