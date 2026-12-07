import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {cards} from '../games/bahamut.js';
import {foods} from '../games/party.js';
import {cardArt, coverArt, coverDescriptions} from '../js/art.js';
import {supplyArt} from '../js/table-supplies.js';

test('table supplies draw one piece per public card or book and show empty piles honestly', () => {
  for (const kind of ['deck','discard','books']) {
    for (const count of [0,1,2,6]) {
      const svg = supplyArt(kind,count);
      assert.equal((svg.match(/class="supply-piece"/g)||[]).length,count);
      assert.match(svg,/aria-hidden="true"/);
      if (!count) assert.match(svg,/stroke-dasharray/);
    }
  }
  assert.equal(supplyArt('unknown',5),'');
  assert.ok(!supplyArt('deck','<script>').includes('<script>'));
});

// Catch missed deck entries: artwork must cover the cards actually offered by play.
test('all Bahamut cards, foods and association objects have distinct original art', () => {
  const objects = ['Rocket','Teapot','Umbrella','Cactus','Telescope','Cupcake','Robot','Bicycle','Lighthouse','Piano','Kite','Compass','Cloud','Treasure chest','Book','Hot air balloon','Mushroom','Sailboat','Headphones','Chess knight'];
  for (const [game, deck] of [
    ['bahamut', Object.values(cards)],
    ['pakumogu', foods.map(([title]) => ({title}))],
    ['poiyone', objects.map(title => ({title}))],
  ]) {
    const art = deck.map(card => cardArt(game, card));
    assert.ok(art.every(svg => typeof svg === 'string' && svg.startsWith('<svg')), `${game} has a missing illustration`);
    assert.equal(new Set(art).size, deck.length, `${game} reuses an illustration for different cards`);
  }
});

test('art renderers escape letters and do not reveal taboo content', () => {
  const unsafe = '<img src=x onerror=alert(1)>';
  const letter = cardArt('mitsukaruta', {letter:true,title:unsafe});
  assert.ok(letter.includes('&lt;img'));
  assert.ok(!letter.includes(unsafe));
  const hidden = cardArt('taboo', {title:'Ada',text:'Your secret taboo'});
  const visible = cardArt('taboo', {title:unsafe,text:'A private forbidden category'});
  assert.match(hidden, /party-hidden/);
  assert.match(visible, /party-whisper/);
  assert.ok(!visible.includes('private forbidden') && !visible.includes(unsafe));
  for (const game of ['bahamut','jelly','pakumogu','poiyone']) {
    for (const title of ['toString','__proto__','constructor','Unrecognized card']) assert.equal(cardArt(game,{title}), '');
  }
});

test('each game cover is a bundled WebP image', async () => {
  for (const id of Object.keys(coverDescriptions)) {
    const image = await readFile(new URL(`../assets/covers/${id}.webp`, import.meta.url));
    assert.equal(image.toString('ascii',0,4),'RIFF');
    assert.equal(image.toString('ascii',8,12),'WEBP');
    assert.match(coverArt(id), new RegExp(`assets/covers/${id}\\.webp`));
  }
  assert.equal(coverArt('../secret'),'');
});
