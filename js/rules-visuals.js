import {cards} from '../games/bahamut.js';
import {cardArt} from './art.js';

const escapeText = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

function deckReference() {
  return `<section class="rules-deck" aria-labelledby="bahamut-deck">
    <div class="eyebrow">Card reference</div>
    <h3 id="bahamut-deck">The whole deck</h3>
    <p>16 card types · one copy each for 2 players, two copies each for 3–4. Browse every card and its effect.</p>
    <div class="rules-deck-grid">${Object.values(cards).map(item => `<article class="hand-card is-focused rules-deck-card ${escapeText(item.type.toLowerCase())}" aria-label="${escapeText(item.type)} card">
      <div class="hand-card-art">${cardArt('bahamut', item)}</div>
      <h4><strong>${escapeText(item.title)}</strong></h4>
      <p class="hand-card-text">${escapeText(item.text)}</p>
    </article>`).join('')}</div>
  </section>`;
}

const arrow = '<span class="rule-flow-arrow" aria-hidden="true">→</span>';
const card = (key, label) => `<div class="rule-node"><div class="rule-mini-art">${cardArt('bahamut', cards[key])}</div><strong>${cards[key].title}</strong><span>${label}</span></div>`;
const outcome = (title, detail, kind = '') => `<div class="rule-node rule-outcome ${kind}"><strong>${title}</strong><span>${detail}</span></div>`;
const stack = (label, faceUp = false) => `<div class="rule-node"><svg class="rule-stack" viewBox="0 0 100 85" aria-hidden="true"><rect x="29" y="7" width="49" height="65" rx="6" fill="#c9d9df" stroke="#233443" transform="rotate(12 53 40)"/><rect x="17" y="10" width="49" height="65" rx="6" fill="#eacb87" stroke="#233443" transform="rotate(-9 42 43)"/><rect x="23" y="15" width="49" height="65" rx="6" fill="${faceUp ? '#fff8df' : '#b8a6d5'}" stroke="#233443"/>${faceUp ? '<path d="M38 52l10-18 10 18-10 12z" fill="#e67d5f"/>' : '<path d="M47 31l4 11 12 3-12 4-4 12-4-12-12-4 12-3z" fill="#fff8df"/>'}</svg><strong>${label}</strong></div>`;

export function rulesVisuals(id) {
  if (id !== 'bahamut') return '';
  return `<section class="rules-visuals" aria-labelledby="bahamut-examples">
    <div class="eyebrow">A few examples</div>
    <h3 id="bahamut-examples">See it in play</h3>
    <article class="rule-scene">
      <h4>Summon the dragon with a spell</h4>
      <p>Hungry Bahamut cannot be played directly from your hand.</p>
      <div class="rule-flow">
        ${card('bahamut', 'In your hand')}
        <span class="rule-flow-arrow" aria-hidden="true">+</span>
        ${card('summon', 'Play this spell')}
        ${arrow}
        ${outcome('On your table', 'Hungry Bahamut is now in play.', 'rule-safe')}
      </div>
      <p class="rule-scene-note">At the start of your next turn, and each of your turns after that, it deals 4 damage to every opponent simultaneously.</p>
    </article>
    <article class="rule-scene">
      <h4>The Goblin sends damage back</h4>
      <div class="rule-flow">
        ${card('knife', 'Opponent attacks for 2')}
        ${arrow}
        ${card('goblin', 'On your table · you take 0')}
        ${arrow}
        ${outcome('Opponent takes 2', 'The damage is redirected.', 'rule-hit')}
      </div>
      <p class="rule-scene-note">The Goblin stays on your table and keeps redirecting damage. Its protection is not used up. Damage returns to its source once; extra Goblins do not multiply it.</p>
      <h4 class="rule-exception">Hungry Bahamut gets through</h4>
      <div class="rule-flow">
        ${card('bahamut', 'Opponent attacks for 4')}
        ${arrow}
        ${card('goblin', 'Cannot block this attack')}
        ${arrow}
        ${outcome('You take 4', 'At 4 life, you fall to 0 and lose immediately.', 'rule-hit')}
      </div>
    </article>
    <article class="rule-scene">
      <h4>An empty draw pile gets refilled with shuffled discarded cards.</h4>
      <div class="rule-flow">
        ${stack('Discarded cards', true)}
        ${arrow}
        ${outcome('Shuffle', 'Mix the discarded cards.')}
        ${arrow}
        ${stack('New draw pile')}
      </div>
    </article>
  </section>${deckReference()}`;
}
