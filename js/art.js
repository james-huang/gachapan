import {coreCardArt} from './art-core.js';
import {partyCardArt} from './art-party.js';

// Only public/seat-filtered card data reaches the illustration renderers.
export function cardArt(gameId, card) {
  return coreCardArt(gameId, card) || partyCardArt(gameId, card);
}

export const coverDescriptions = {
  bahamut: 'A hungry little dragon in a world of spellbooks and stars',
  split: 'Colorful geometric puzzle pieces fitting together',
  rhyme: 'A microphone surrounded by playful rhythm and sound',
  pakumogu: 'A joyful feast of illustrated food',
  mitsukaruta: 'A little bee exploring a golden honeycomb',
  henken: 'Friendly characters sharing ideas and raising their hands',
  jelly: 'A rainbow of jewel-like jelly characters',
  taboo: 'Whispering characters and mysterious speech bubbles',
  poiyone: 'An imaginative collection of objects and personality keepsakes',
  wizards: 'A whimsical wizard with a magical tournament cup',
};

export function coverArt(id, {className = '', eager = false} = {}) {
  if (!Object.hasOwn(coverDescriptions, id)) return '';
  return `<img class="cover-art ${className}" src="./assets/covers/${id}.webp" alt="${coverDescriptions[id]}" width="960" height="640" loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
}

// Compare only already-rendered, visible DOM. Never inspect hidden game state.
export function captureTable(root) {
  const cards = new Map();
  for (const el of root.querySelectorAll('.playing-card')) {
    const sections = [...root.querySelectorAll('.board-section')];
    const key = `${sections.indexOf(el.closest('.board-section'))}|${el.textContent}`;
    cards.set(key, (cards.get(key) || 0) + 1);
  }
  return {
    game: root.querySelector('[data-game]')?.dataset.game,
    cards,
    scores: [...root.querySelectorAll('.score')].map(el => el.textContent),
    winner: !!root.querySelector('.victory'),
  };
}

export function animateTable(root, before) {
  const shell = root.querySelector('[data-game]');
  if (!shell) return;
  const sameGame = shell.dataset.game === before.game;
  let dealt = 0;
  for (const el of root.querySelectorAll('.playing-card')) {
    const sections = [...root.querySelectorAll('.board-section')];
    const key = `${sections.indexOf(el.closest('.board-section'))}|${el.textContent}`;
    const count = sameGame ? before.cards.get(key) || 0 : 0;
    if (count) before.cards.set(key, count - 1);
    else {
      el.classList.add('card-dealt');
      el.style.setProperty('--deal-delay', `${Math.min(dealt++, 8) * 35}ms`);
    }
  }
  root.querySelectorAll('.score').forEach((el, i) => {
    if (sameGame && before.scores[i] && before.scores[i] !== el.textContent) el.classList.add('score-changed');
  });
  if (sameGame && before.winner) root.querySelector('.victory')?.classList.add('already-won');
}
