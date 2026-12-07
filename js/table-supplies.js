// Tiny tabletop pieces: one layer per public card/book, never a deck identity.
export function supplyArt(kind, value) {
  const count = Math.max(0, Math.min(16, Math.floor(Number(value) || 0)));
  let pieces = '';
  if (kind === 'deck' || kind === 'discard') {
    pieces = count ? Array.from({length: count}, (_, i) => {
      const y = 25 - i * 1.3, x = 23 + (i % 2) * 1.2;
      const top = i === count - 1;
      return `<g class="supply-piece"><rect x="${x + 1}" y="${y + 2}" width="31" height="35" rx="5" fill="#243746" opacity=".13"/><rect x="${x}" y="${y}" width="31" height="35" rx="5" fill="${kind === 'deck' ? '#c9bddf' : '#fffaf0'}" stroke="#657182" stroke-width="1.5"/>${top ? `<rect x="${x + 3}" y="${y + 3}" width="25" height="29" rx="3" fill="none" stroke="${kind === 'deck' ? '#f9f4ff' : '#d7e5dd'}"/><path d="M${x + 15.5} ${y + 7}l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="${kind === 'deck' ? '#fff2be' : '#9ebdab'}"/><path d="M${x + 11} ${y + 27}q4.5 4 9 0" fill="none" stroke="#657182" stroke-width="1.4" stroke-linecap="round"/>` : ''}</g>`;
    }).join('') : '<rect x="23" y="25" width="31" height="35" rx="5" fill="#f6f2e8" stroke="#a9b5b4" stroke-width="1.5" stroke-dasharray="3 3"/>';
  } else if (kind === 'books') {
    pieces = count ? Array.from({length: count}, (_, i) => {
      const y = 48 - i * 8, x = 19 + (i % 2) * 3;
      return `<g class="supply-piece"><rect x="${x + 1}" y="${y + 2}" width="37" height="12" rx="3" fill="#243746" opacity=".13"/><rect x="${x}" y="${y}" width="37" height="12" rx="3" fill="#c3d8c4" stroke="#668276" stroke-width="1.5"/><path d="M${x + 5} ${y + 4}h29v5H${x + 5}" fill="#fff9e8" stroke="#9caa95" stroke-width="1"/><path d="M${x + 24} ${y + 3}v8l3-2 3 2V${y + 3}" fill="#dbab63"/></g>`;
    }).join('') : '<rect x="20" y="48" width="37" height="12" rx="3" fill="#f6f2e8" stroke="#a9b5b4" stroke-dasharray="3 3"/>';
  } else if (kind === 'turn') {
    pieces = '<ellipse cx="39" cy="57" rx="19" ry="4" fill="#243746" opacity=".12"/><circle cx="39" cy="36" r="21" fill="#e9c97d" stroke="#a78a57" stroke-width="1.5"/><circle cx="39" cy="34" r="17" fill="#fff0bf" stroke="#fdf7df" stroke-width="2"/><path d="M30 26q9-7 18 0M30 42q9 7 18 0" fill="none" stroke="#ad894c" stroke-width="2" stroke-linecap="round"/><path d="M30 26v6l18 6v4M48 26v6l-18 6v4" fill="#d2b3a1" stroke="#ad894c" stroke-width="1.5"/><circle cx="28" cy="36" r="2" fill="#edb9a5"/><circle cx="50" cy="36" r="2" fill="#edb9a5"/>';
  } else return '';
  return `<svg class="supply-art supply-${kind}" viewBox="0 0 78 66" aria-hidden="true">${pieces}</svg>`;
}
