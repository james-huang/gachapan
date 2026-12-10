import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {rhyme} from '../games/party.js';

const fixtures = JSON.parse(readFileSync(new URL('../docs/usability-review/game-fixtures.json', import.meta.url), 'utf8'));
const focused = new Set(['iOS WebKit 390x844', 'Android Chromium 390x844']);

test.beforeEach(async ({page}, testInfo) => {
  test.skip(!focused.has(testInfo.project.name), 'Focused room and recovery flows in both browser engines');
  await page.addInitScript(() => {
    class Events {
      listeners = new Map();
      on(name, listener) { this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]); return this; }
      off(name, listener) { this.listeners.set(name, (this.listeners.get(name) ?? []).filter(item => item !== listener)); return this; }
      emit(name, ...args) { for (const listener of [...(this.listeners.get(name) ?? [])]) listener(...args); }
    }
    globalThis.testPeers = [];
    class Peer extends Events {
      destroyed = false;
      disconnected = false;
      constructor(id) { super(); this.id = id; testPeers.push(this); }
      destroy() { this.destroyed = true; this.emit('close'); }
      connect(target, options) {
        this.target = target;
        const connection = new Events();
        Object.assign(connection, options, {open: false, sent: [], send(packet) { this.sent.push(packet); }, close() { this.open = false; this.emit('close'); }});
        this.connection = connection;
        return connection;
      }
      acceptGuest(name = 'Guest', token = 'a'.repeat(32)) {
        const connection = new Events();
        Object.assign(connection, {label: 'gachapan-v1', serialization: 'raw', open: true, sent: [],
          send(packet) { this.sent.push(packet); }, close() { this.open = false; this.emit('close'); }});
        this.emit('connection', connection);
        connection.emit('data', JSON.stringify({type: 'hello', name, token}));
        return connection;
      }
    }
    globalThis.peerjs = {Peer};
  });
});

async function host(page, id = 'bahamut') {
  await page.locator(`[data-play="${id}"]`).click();
  await page.locator('[data-mode=host]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await expect(page.locator('#setup-form')).toHaveAttribute('aria-busy', 'true');
}

test('closing a pending host cancels it and cannot hijack a later local table', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await host(page);
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.locator('.modal-close').click();
  expect(await page.evaluate(() => testPeers[0].destroyed)).toBe(true);
  await page.locator('[data-play=jelly]').click();
  await page.locator('#setup-form button[type=submit]').click();
  const match = await page.locator('[data-game]').getAttribute('data-match');
  await page.evaluate(() => testPeers[0].emit('open'));
  await expect(page.locator('[data-game=jelly]')).toHaveAttribute('data-match', match);
  await expect(page.locator('.room-code')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Escape and Cancel connection leave a reusable form and do not cancel the next room', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await host(page);
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => testPeers[0].destroyed)).toBe(true);
  await host(page, 'jelly');
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(2);
  await page.locator('[data-cancel-connection]').focus();
  await page.locator('[data-cancel-connection]').press('Enter');
  await expect(page.locator('#setup-form')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#setup-form button[type=submit]')).toBeFocused();
  await expect(page.locator('#host-name')).toHaveValue('Player 1');
  await page.locator('#setup-form button[type=submit]').click();
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(3);
  await page.evaluate(() => { testPeers[0].emit('open'); testPeers[1].emit('open'); testPeers[2].emit('open'); });
  await expect(page.locator('.lobby h2')).toHaveText('JELLY! · Drop Rainbow');
  expect(await page.evaluate(() => testPeers[2].destroyed)).toBe(false);
  await page.locator('[data-leave]').click();
  await expect(page.locator('#modal-content')).toContainText('No game has started yet.');
  await page.locator('[data-confirm-leave]').click();
  expect(errors).toEqual([]);
});

test('invalid joins and failed replacement connections keep the current local table intact', async ({page}) => {
  await page.goto('/');
  await page.locator('[data-play=jelly]').click();
  await page.locator('#setup-form button[type=submit]').click();
  const match = await page.locator('[data-game]').getAttribute('data-match');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state);
  await page.locator('[data-game-menu]').click();
  await page.locator('[data-menu-join]').click();
  await page.locator('#guest-name').fill('Casey');
  await page.locator('#room-code').fill('AB23garbage');
  await page.locator('#join-form button[type=submit]').click();
  await expect(page.locator('.dialog-notice')).toContainText('exactly four');
  expect(await page.evaluate(() => testPeers.length)).toBe(0);
  await page.locator('#room-code').fill('https://gachapan.com/?room=ab23');
  await page.locator('#join-form button[type=submit]').click();
  await expect(page.locator('[data-game=jelly]')).toHaveAttribute('data-match', match);
  await expect(page.locator('[data-change-confirm]')).toBeVisible();
  await page.locator('[data-change-confirm]').click();
  await expect(page.locator('#room-code')).toHaveValue('AB23');
  await expect(page.locator('#guest-name')).toHaveValue('Casey');
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.evaluate(() => testPeers[0].emit('error', {type: 'network'}));
  await expect(page.locator('.dialog-notice')).toContainText('signaling service');
  await expect(page.locator('[data-game=jelly]')).toHaveAttribute('data-match', match);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state)).toEqual(saved);
  await page.locator('.modal-close').click();
  await page.locator('[data-game-menu]').click();
  await page.locator('[data-menu-join]').click();
  await expect(page.locator('#guest-name')).toHaveValue('Casey');
  await expect(page.locator('#room-code')).toHaveValue('AB23');
});

test('a typed code is normalized and a successful guest connection replaces a table only after confirmation', async ({page}) => {
  await page.goto('/');
  await page.locator('[data-join]').first().click();
  await page.locator('#guest-name').fill('Casey');
  await page.locator('#room-code').fill(' a b 2 3 ');
  await page.locator('#join-form button[type=submit]').click();
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.evaluate(() => testPeers[0].emit('open'));
  await expect.poll(() => page.evaluate(() => testPeers[0].target)).toBe('gachapan-v1-AB23');
  await page.evaluate(() => {
    const connection = testPeers[0].connection;
    connection.open = true;
    connection.emit('open');
    connection.emit('data', JSON.stringify({type: 'welcome', index: 1, players: [
      {index: 0, name: 'Host', connected: true}, {index: 1, name: 'Casey', connected: true},
    ]}));
  });
  await expect(page.locator('.room-code')).toHaveText('AB23');
  await expect(page.locator('.roster')).toContainText('Casey');
});

test('canceling a replacement connection preserves an existing online room', async ({page}) => {
  await page.goto('/');
  await host(page);
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.evaluate(() => testPeers[0].emit('open'));
  await expect(page.locator('.room-code')).toBeVisible();
  const originalCode = await page.locator('.room-code').textContent();
  await page.locator('[data-join]').first().click();
  await page.locator('#room-code').fill('AB23');
  await page.locator('#join-form button[type=submit]').click();
  await expect(page.locator('#modal-content')).toContainText('closes your current room for everyone');
  await page.locator('[data-change-confirm]').click();
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(2);
  expect(await page.evaluate(() => testPeers[0].destroyed)).toBe(false);
  await page.locator('[data-cancel-connection]').click();
  expect(await page.evaluate(() => testPeers.map(peer => peer.destroyed))).toEqual([false, true]);
  await page.locator('.modal-close').click();
  await expect(page.locator('.room-code')).toHaveText(originalCode);
  await page.locator('[data-leave]').click();
  await page.locator('[data-confirm-leave]').click();
});

test('canceling a join preserves unsaved in-memory progress after explicit replacement consent', async ({page}) => {
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'gachapan.save.v1') throw new DOMException('Storage full', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  });
  await page.goto('/');
  await page.locator('[data-play=jelly]').click();
  await page.locator('#setup-form button[type=submit]').click();
  const match = await page.locator('[data-game]').getAttribute('data-match');
  await page.locator('[data-game-menu]').click();
  await page.locator('[data-menu-join]').click();
  await page.locator('#room-code').fill('AB23');
  await page.locator('#join-form button[type=submit]').click();
  await expect(page.locator('[data-change-confirm]')).toHaveText('Continue without saving');
  await page.locator('[data-change-confirm]').click();
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.locator('[data-cancel-connection]').focus();
  await page.locator('[data-cancel-connection]').press('Enter');
  await expect(page.locator('#join-form button[type=submit]')).toBeFocused();
  await page.locator('.modal-close').click();
  await expect(page.locator('[data-game=jelly]')).toHaveAttribute('data-match', match);
  await expect(page.locator('.save-warning')).toBeVisible();
});

test('replacing a saved table requires a decision and can export the old table before starting', async ({page}) => {
  await page.goto('/');
  await page.evaluate(save => localStorage.setItem('gachapan.save.v1', JSON.stringify(save)), fixtures.jelly);
  await page.reload();
  await page.locator('[data-play=bahamut]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await expect(page.locator('#modal-content')).toContainText('replaces your JELLY!');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).gameId)).toBe('jelly');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-change-export]').click();
  const download = await downloadPromise;
  expect(JSON.parse(readFileSync(await download.path(), 'utf8')).state).toEqual(fixtures.jelly.state);
  await page.locator('[data-change-cancel]').click();
  await expect(page.locator('[data-resume]')).toBeVisible();
  await page.locator('[data-play=bahamut]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await page.locator('[data-change-confirm]').click();
  await expect(page.locator('[data-game=bahamut]')).toBeVisible();
});

test('import errors are readable, retrying the same file works, and canceling preserves the previous save', async ({page}) => {
  await page.goto('/');
  await page.evaluate(save => localStorage.setItem('gachapan.save.v1', JSON.stringify(save)), fixtures.jelly);
  await page.reload();
  const input = page.locator('#save-file');
  const invalid = {name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{broken')};
  await input.setInputFiles(invalid);
  await expect(page.locator('#toast')).toContainText('not valid JSON');
  await expect(input).toHaveValue('');
  const file = {name: 'split.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixtures.split))};
  await input.setInputFiles(file);
  await expect(page.locator('[data-change-confirm]')).toBeVisible();
  await expect(input).toHaveValue('');
  await page.locator('[data-change-cancel]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state)).toEqual(fixtures.jelly.state);
  await input.setInputFiles(file);
  await page.locator('[data-change-confirm]').click();
  await expect(page.locator('[data-game=split]')).toBeVisible();
});

test('an unreadable stored table cannot break the collection or be replaced without an exact backup option', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const raw = '{"version":1,"gameId":"jelly","state":{"game":"jelly","players":[null]}}';
  await page.goto('/');
  await page.evaluate(raw => localStorage.setItem('gachapan.save.v1', raw), raw);
  await page.reload();
  await expect(page.locator('[data-play]')).toHaveCount(9);
  await expect(page.locator('[data-resume]')).toHaveCount(0);
  await expect(page.locator('[data-save-backup]')).toBeVisible();
  await page.locator('[data-play=jelly]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await expect(page.locator('#modal-content')).toContainText('unreadable saved table');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-change-export]').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('gachapan-save-backup.json');
  expect(readFileSync(await download.path(), 'utf8')).toBe(raw);
  await page.locator('[data-change-cancel]').click();
  expect(await page.evaluate(() => localStorage.getItem('gachapan.save.v1'))).toBe(raw);
  await page.locator('[data-play=jelly]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await page.locator('[data-change-confirm]').click();
  await expect(page.locator('[data-game=jelly]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a late incompatible-card render returns to backup recovery instead of repeatedly offering Resume', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const save = structuredClone(fixtures.rhyme);
  save.state.board[0].type = {incompatible: true};
  const raw = JSON.stringify(save);
  await page.goto('/');
  await page.evaluate(raw => localStorage.setItem('gachapan.save.v1', raw), raw);
  await page.reload();
  await page.locator('[data-resume]').click();
  await expect(page.locator('[data-play]')).toHaveCount(9);
  await expect(page.locator('[data-resume]')).toHaveCount(0);
  await expect(page.locator('[data-save-backup]')).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-save-backup]').click();
  expect(readFileSync(await (await downloadPromise).path(), 'utf8')).toBe(raw);
  expect(await page.evaluate(() => localStorage.getItem('gachapan.save.v1'))).toBe(raw);
  expect(errors).toEqual([]);
});

test('starting an online game confirms saved-slot replacement without closing the host room', async ({page}) => {
  await page.goto('/');
  await page.evaluate(save => localStorage.setItem('gachapan.save.v1', JSON.stringify(save)), fixtures.jelly);
  await page.reload();
  await host(page);
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.evaluate(() => testPeers[0].emit('open'));
  await expect(page.locator('.room-code')).toBeVisible();
  await page.evaluate(() => testPeers[0].acceptGuest());
  await expect(page.locator('[data-start-room]')).toBeEnabled();
  await page.locator('[data-start-room]').click();
  await expect(page.locator('#modal-content')).toContainText('replaces your JELLY!');
  expect(await page.evaluate(() => testPeers[0].destroyed)).toBe(false);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).gameId)).toBe('jelly');
  await page.locator('[data-change-confirm]').click();
  await expect(page.locator('[data-game=bahamut]')).toBeVisible();
  expect(await page.evaluate(() => testPeers[0].destroyed)).toBe(false);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).gameId)).toBe('bahamut');
});

test('a disconnected guest can inspect choices, cannot send moves, and rejoins the same room without a switch warning', async ({page}) => {
  const full = rhyme.setup(['Host', 'Casey', 'Sam']);
  const payload = {gameId: 'rhyme', state: rhyme.view(full, 1), actions: rhyme.actions(full, 1), viewer: 1,
    revision: 0, matchId: 'connection-test'};
  await page.goto('/');
  await page.locator('[data-join]').first().click();
  await page.locator('#guest-name').fill('Casey');
  await page.locator('#room-code').fill('AB23');
  await page.locator('#join-form button[type=submit]').click();
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.evaluate(() => testPeers[0].emit('open'));
  await expect.poll(() => page.evaluate(() => Boolean(testPeers[0].connection))).toBe(true);
  await page.evaluate(payload => {
    const connection = testPeers[0].connection;
    connection.open = true;
    connection.emit('open');
    connection.emit('data', JSON.stringify({type: 'welcome', index: 1, players: [
      {index: 0, name: 'Host', connected: true}, {index: 1, name: 'Casey', connected: true},
      {index: 2, name: 'Sam', connected: true},
    ]}));
    connection.emit('data', JSON.stringify({type: 'state', payload}));
  }, payload);
  await expect(page.locator('[data-game=rhyme]')).toBeVisible();
  const choices = await page.locator('.action-card strong').allTextContents();
  expect(choices).toHaveLength(9);
  await page.evaluate(() => testPeers[0].connection.emit('close'));
  await expect(page.locator('[data-decisions]')).toContainText('Reconnect to make a move');
  expect(await page.locator('.action-card strong').allTextContents()).toEqual(choices);
  for (const choice of await page.locator('.action-card').all()) await expect(choice).toBeDisabled();
  const sent = await page.evaluate(() => testPeers[0].connection.sent.length);
  await page.locator('.action-card').first().evaluate(button => button.click());
  expect(await page.evaluate(() => testPeers[0].connection.sent.length)).toBe(sent);
  await page.locator('[data-rejoin]').click();
  await page.locator('#join-form button[type=submit]').click();
  await expect(page.locator('[data-change-confirm]')).toHaveCount(0);
  await expect(page.locator('#join-form')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('[data-game=rhyme]')).toBeVisible();
  await page.locator('[data-cancel-connection]').click();
});

test('a dead host lobby disables Start and offers a new room instead of joining its dead code', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await host(page);
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.evaluate(() => testPeers[0].emit('open'));
  await expect(page.locator('.room-code')).toBeVisible();
  await page.evaluate(() => testPeers[0].acceptGuest());
  await expect(page.locator('[data-start-room]')).toBeEnabled();
  await page.evaluate(() => testPeers[0].emit('close'));
  await expect(page.locator('[data-start-room]')).toBeDisabled();
  await expect(page.locator('[data-start-room]')).toHaveText('Room disconnected');
  await expect(page.locator('[data-rejoin]')).toHaveCount(0);
  await expect(page.locator('[data-continue-local]')).toHaveCount(0);
  await expect(page.locator('[data-copy], [data-share]')).toHaveCount(0);
  await expect(page.locator('[data-new-room]')).toBeVisible();
  await page.locator('[data-new-room]').click();
  await expect(page.locator('#modal-content h2')).toHaveText('Hungry Bahamut');
  await expect(page.locator('[data-mode=host]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#setup-form button[type=submit]').click();
  await expect(page.locator('[data-change-confirm]')).toHaveCount(0);
  await expect(page.locator('#setup-form')).toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(2);
  await page.locator('[data-cancel-connection]').click();
  expect(errors).toEqual([]);
});

test('a disconnected authoritative host continues the exact game locally with a new private handoff', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await host(page);
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.evaluate(() => testPeers[0].emit('open'));
  await expect(page.locator('.room-code')).toBeVisible();
  await page.evaluate(() => testPeers[0].acceptGuest());
  await page.locator('[data-start-room]').click();
  await expect(page.locator('[data-game=bahamut]')).toBeVisible();
  const match = await page.locator('[data-game]').getAttribute('data-match');
  const original = await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state);
  await page.evaluate(() => testPeers[0].emit('close'));
  await expect(page.locator('[data-rejoin]')).toHaveCount(0);
  await expect(page.locator('[data-continue-local]')).toBeVisible();
  await page.locator('[data-continue-local]').click();
  await expect(page.locator('[data-game=bahamut]')).toBeVisible();
  expect(await page.locator('[data-game]').getAttribute('data-match')).not.toBe(match);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state)).toEqual(original);
  await expect(page.locator('.disconnect')).toHaveCount(0);
  await expect(page.locator('[data-reveal]')).toBeVisible();
  await expect(page.locator('[data-hand-card]')).toHaveCount(0);
  await page.locator('[data-reveal]').click();
  await expect(page.locator('[data-hand-card]')).toHaveCount(5);
  const hand = page.locator('[data-hand-action]').first();
  if (await hand.count()) {
    if (await page.locator('[data-hand-spread]').getAttribute('aria-pressed') === 'false')
      await page.locator('[data-hand-spread]').click();
    await hand.click();
    await page.locator('[data-hand-confirm]').click();
  } else {
    await page.locator('[data-action]:not(:disabled)').first().click();
  }
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state)).not.toEqual(original);
  expect(await page.evaluate(() => testPeers[0].destroyed)).toBe(true);
  expect(errors).toEqual([]);
});

test('an over-capacity host lobby explains the game maximum and cannot start an illegal match', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await host(page);
  await expect.poll(() => page.evaluate(() => testPeers.length)).toBe(1);
  await page.evaluate(() => testPeers[0].emit('open'));
  await expect(page.locator('.room-code')).toBeVisible();
  await page.evaluate(() => {
    for (const [index, token] of ['a', 'b', 'c', 'd'].entries())
      testPeers[0].acceptGuest(`Guest ${index + 1}`, token.repeat(32));
  });
  await expect(page.locator('.roster li')).toHaveCount(5);
  await expect(page.locator('[data-start-room]')).toBeDisabled();
  await expect(page.locator('[data-start-room]')).toContainText('Too many players');
  await expect(page.locator('[data-start-room]')).toContainText('maximum 4');
  await page.locator('[data-start-room]').evaluate(button => button.click());
  await expect(page.locator('[data-game]')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('gachapan.save.v1'))).toBeNull();
  expect(errors).toEqual([]);
});
