// Run against the installed debug app in the Simulator's current orientation.
// Click Open if iOS displays a confirmation during either room-link check.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {games} from '../js/catalog.js';
import {privacyKey} from '../js/privacy.js';
import {connectIOS} from './ios-driver.mjs';
import {confirmTableChange} from './table-change-driver.mjs';

const bundleId = 'com.gachapan.arcade';
const device = process.env.IOS_SIMULATOR_UDID || 'booted';
const folder = process.env.GACHAPAN_IOS_OUTPUT || 'output/ios-tests';
const orientation = process.env.GACHAPAN_IOS_ORIENTATION || 'portrait';
const gameplayOnly = process.env.GACHAPAN_IOS_GAMEPLAY_ONLY === '1';
const saveKey = 'gachapan.save.v1';
const exec = promisify(execFile);
const env = {...process.env, DEVELOPER_DIR: process.env.DEVELOPER_DIR || '/Applications/Xcode.app/Contents/Developer'};
const report = {device, orientation, gameplayOnly, startedAt: new Date().toISOString(), games: [], native: {}, failures: [], runtimeErrors: []};
let page;
let previousSave;

async function simctl(...args) {
  const {stdout} = await exec('xcrun', ['simctl', ...args], {env, timeout: 30_000});
  return stdout.trim();
}

async function reconnect({cold = false, url} = {}) {
  await page?.close();
  page = null;
  if (cold) await simctl('terminate', device, bundleId).catch(() => {});
  if (url) await simctl('openurl', device, url);
  else await simctl('launch', device, bundleId);
  page = await connectIOS({device, timeout: url ? 90_000 : 30_000});
  page.onConsole?.(message => {
    if (message.level === 'error' && (message.source === 'javascript' || message.type === 'exception')) {
      report.runtimeErrors.push(message.text);
    }
  });
}

function exists(selector) {
  return page.evaluate(query => Boolean(document.querySelector(query)?.getClientRects().length), selector);
}

function visible(selector) {
  return page.waitFor(query => Boolean(document.querySelector(query)?.getClientRects().length), selector, {description: selector});
}

function readSave() {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey);
}

function screenshot(name) {
  return page.screenshot({path: path.join(folder, `${name}.png`)});
}

async function fits(label) {
  const geometry = await page.evaluate(() => {
    const controls = document.querySelectorAll('.seat, .player-name, .play-top h1, .privacy h2, .privacy button, #modal[open] .rules-list, #modal[open] .hand-preview-text');
    const clipped = [...controls].filter(element => element.clientWidth && element.scrollWidth > element.clientWidth + 2)
      .map(element => element.textContent.trim().slice(0, 45));
    const modal = document.querySelector('#modal[open]');
    const inset = document.createElement('div');
    inset.style.cssText = 'position:fixed;visibility:hidden;padding:0 env(safe-area-inset-right) 0 env(safe-area-inset-left)';
    document.body.append(inset);
    const {paddingLeft, paddingRight} = getComputedStyle(inset);
    const safeArea = {left: parseFloat(paddingLeft), right: parseFloat(paddingRight)};
    inset.remove();
    const unsafe = [...document.querySelectorAll('.play-top, .play-status, #modal[open], .privacy [data-reveal]')]
      .filter(element => {
        const {width, left, right} = element.getBoundingClientRect();
        return width > 0 && (left < safeArea.left - 1 || right > innerWidth - safeArea.right + 1);
      })
      .map(element => element.id || element.className);
    return {width: innerWidth, height: innerHeight, content: document.documentElement.scrollWidth,
      modal: modal && [modal.clientWidth, modal.scrollWidth], safeArea, unsafe, clipped};
  });
  assert(geometry.content <= geometry.width + 1, `${label}: page overflows horizontally ${JSON.stringify(geometry)}`);
  assert(!geometry.modal || geometry.modal[1] <= geometry.modal[0] + 1, `${label}: dialog overflows horizontally ${JSON.stringify(geometry)}`);
  assert.deepEqual(geometry.unsafe, [], `${label}: extends past the horizontal safe area ${JSON.stringify(geometry.safeArea)}`);
  assert.deepEqual(geometry.clipped, [], `${label}: text exceeds its control width`);
  return geometry;
}

async function returnHome() {
  if (await exists('#modal[open] .modal-close')) await page.click('.modal-close');
  if (await exists('[data-game-home]')) await page.click('[data-game-home]');
  await visible('[data-play]');
}

async function checkGame(game) {
  const maxSeats = game.players[1];
  const names = Array.from({length: maxSeats}, (_, index) => `Player${index + 1}LongNameForPhones`);
  await page.click(`[data-play="${game.id}"]`);
  await page.evaluate(count => {
    const select = document.querySelector('#player-count');
    select.value = String(count);
    select.dispatchEvent(new Event('change', {bubbles: true}));
  }, maxSeats);
  for (const [index, name] of names.entries()) await page.fill(`#player-${index}`, name);
  await fits(`${game.id} setup`);
  await page.click('#setup-form button[type=submit]');
  await confirmTableChange(page);
  await visible(`[data-game="${game.id}"]`);
  const initial = await readSave();
  assert.deepEqual(initial.state.players.map(player => player.name), names);
  const privateOpening = Boolean(privacyKey(game, initial.state, initial.viewer));
  assert.equal(await exists('[data-reveal]'), privateOpening, `${game.id}: opening privacy curtain`);
  if (privateOpening) {
    assert.equal(await page.evaluate(() => document.querySelectorAll('.game-board, [data-hand-card], [data-action], [data-input-action]').length), 0);
    await page.click('[data-reveal]');
  } else {
    await visible('.game-board');
  }
  if (game.id === 'taboo') {
    const words = initial.state.secrets;
    const board = await page.evaluate(() => document.querySelector('.game-board').textContent);
    assert(!board.includes(words[initial.viewer]), 'Taboo displays the viewing player’s secret');
    assert(words.some((word, seat) => seat !== initial.viewer && board.includes(word)), 'Taboo should show other seats’ secrets');
  }
  await fits(`${game.id} opening`);

  let handPreview = false;
  if (await exists('[data-hand-action]')) {
    if (await exists('[data-hand-spread][aria-pressed="false"]')) await page.click('[data-hand-spread]');
    await page.click('[data-hand-action]');
    await visible('#modal[open] .hand-preview-text');
    await fits(`${game.id} hand preview`);
    await screenshot(`${game.id}-hand-preview`);
    await page.click('[data-hand-confirm]');
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-hand-preview]'))), false);
    handPreview = true;
  } else {
    await page.click('[data-action]:not(:disabled)');
  }
  const after = await readSave();
  assert.notDeepEqual(after.state, initial.state, `${game.id}: applying a legal move should update autosave`);
  if (await exists('[data-reveal]')) await page.click('[data-reveal]');
  await page.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
  const geometry = await fits(`${game.id} after a move`);
  await screenshot(`${game.id}-${orientation}`);
  await page.click('[data-game-menu]');
  await page.click('[data-menu-rules]');
  await visible('#modal[open] .rules-list');
  await fits(`${game.id} rules`);
  await page.click('.modal-close');
  await returnHome();
  return {id: game.id, maxSeats, legalMove: true, rules: true, handPreview, privateOpening, geometry};
}

async function checkKeyboard() {
  await returnHome();
  await page.click('[data-join]');
  const unfocusedHeight = await page.evaluate(() => visualViewport.height);
  await page.evaluate(() => { document.querySelector('#guest-name').focus(); }, undefined, {emulateUserGesture: true});
  try {
    await page.waitFor(height => visualViewport.height < height - 100, unfocusedHeight, {description: 'the iOS software keyboard'});
    await delay(700);
    const geometry = await page.evaluate(() => {
      const inset = document.createElement('div');
      inset.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top)';
      document.body.append(inset);
      const safeTop = parseFloat(getComputedStyle(inset).paddingTop);
      inset.remove();
      const {height, offsetTop} = visualViewport;
      const {top, bottom} = document.querySelector('.modal-close').getBoundingClientRect();
      return {viewport: {height, offsetTop, safeTop}, close: {top, bottom}};
    });
    report.native.keyboardGeometry = {...geometry, unfocusedHeight};
    await screenshot('keyboard-join');
    // The iOS WKWebView reports bounding boxes from the visible origin when panned.
    assert(geometry.close.top >= geometry.viewport.safeTop - 1,
      `Join dialog close is above the visible safe area ${JSON.stringify(geometry)}`);
    assert(geometry.close.bottom <= geometry.viewport.height + 1,
      `Join dialog close is below the visible viewport ${JSON.stringify(geometry)}`);
    return true;
  } finally {
    await page.evaluate(() => { document.activeElement.blur(); });
    await page.waitFor(height => visualViewport.height >= height - 1, unfocusedHeight, {description: 'keyboard to dismiss'});
    await page.click('.modal-close');
  }
}

async function check(name, callback) {
  try {
    const evidence = await callback();
    console.log(`Passed ${name}`);
    return evidence;
  } catch (error) {
    report.failures.push({name, message: error.message});
    console.error(`${name}: ${error.message}`);
    if (page) await screenshot(`${name}-failure`).catch(() => {});
  }
}

async function checkNativeIntegrations() {
  const finalSave = await readSave();
  const finalGame = games.find(game => game.id === finalSave.gameId);
  report.native.coldResume = await check('cold-resume', async () => {
    await reconnect({cold: true});
    await page.click('[data-resume]');
    await visible(`[data-game="${finalGame.id}"]`);
    assert.deepEqual(await readSave(), finalSave);
    await screenshot('cold-resume');
    return true;
  });

  report.native.backgroundPrivacy = await check('background-privacy', async () => {
    if (!(await exists('[data-game="bahamut"]'))) {
      await returnHome();
      await page.click('[data-play="bahamut"]');
      await page.click('#setup-form button[type=submit]');
      await confirmTableChange(page);
    }
    if (await exists('[data-reveal]')) await page.click('[data-reveal]');
    await visible('[data-hand-card]');
    await simctl('launch', device, 'com.apple.Preferences');
    await delay(800);
    await simctl('launch', device, bundleId);
    await visible('[data-reveal]');
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-hand-card]').length), 0);
    await screenshot('background-privacy');
    return true;
  });

  report.native.saveSharing = await check('native-save-share', async () => {
    const {savedAt, ...saved} = await readSave();
    await page.click('[data-game-menu]');
    await page.click('[data-menu-export]');
    try {
      await delay(5000);
      await screenshot('native-save-share');
      const notice = await page.evaluate(() => document.querySelector('.dialog-notice:not([hidden]), #toast:not([hidden])')?.textContent);
      assert(!notice, notice);
      const data = await simctl('get_app_container', device, bundleId, 'data');
      const filename = `gachapan-${saved.gameId}-save.json`;
      const {savedAt: exportedAt, ...exported} = JSON.parse(await readFile(path.join(data, 'Library/Caches', filename), 'utf8'));
      assert(exportedAt >= savedAt, 'Native export timestamp predates the latest autosave');
      assert.deepEqual(exported, saved);
      return {filename, matchesAutosave: true, screenshot: 'native-save-share.png'};
    } finally {
      await reconnect({cold: true});
    }
  });

  report.native.clipboard = await check('native-clipboard', async () => {
    await page.evaluate(() => {
      globalThis.gachapanClipboardTest = {};
      import('/js/native.js').then(async ({copyText, inviteURL}) => {
        const url = inviteURL('AB23').href;
        await copyText(url);
        globalThis.gachapanClipboardTest = {url};
      }).catch(error => {globalThis.gachapanClipboardTest = {error: error.message};});
    });
    const result = await page.waitFor(() => {
      const value = globalThis.gachapanClipboardTest;
      return value.error || value.url ? value : null;
    }, null, {description: 'the native Clipboard plugin'});
    assert.equal(result.error, undefined);
    const expected = 'https://gachapan.com/?room=AB23';
    assert.equal(result.url, expected);
    assert.equal(await simctl('pbpaste', device), expected);
    return expected;
  });

  report.native.warmRoomLink = await check('warm-room-link', async () => {
    console.log('Opening room AB23. Click Open if the Simulator asks for confirmation.');
    await simctl('openurl', device, 'gachapan://room?room=AB23');
    await page.waitFor(code => document.querySelector('#modal[open] #room-code')?.value === code, 'AB23', {description: 'room AB23 to open on the collection', timeout: 90_000});
    await screenshot('warm-room-link');
    await page.click('.modal-close');
    return true;
  });

  report.native.coldRoomLink = await check('cold-room-link', async () => {
    console.log('Opening room CD45 after terminating the app. Click Open if the Simulator asks for confirmation.');
    await reconnect({cold: true, url: 'gachapan://room?room=CD45'});
    await page.waitFor(code => document.querySelector('#modal[open] #room-code')?.value === code, 'CD45', {description: 'room CD45 to open on launch'});
    await screenshot('cold-room-link');
    await page.click('.modal-close');
    return true;
  });
  report.native.keyboard = await check('join-keyboard', checkKeyboard);
}

assert(['portrait', 'landscape'].includes(orientation), 'GACHAPAN_IOS_ORIENTATION must be portrait or landscape');
await mkdir(folder, {recursive: true});
try {
  await reconnect({cold: true});
  await visible('[data-play]');
  assert(await page.evaluate(() => document.documentElement.classList.contains('native-app')), 'Expected the installed iOS app');
  await page.waitFor(value => value === 'landscape' ? innerWidth > innerHeight : innerHeight > innerWidth,
    orientation, {description: `the ${orientation} iOS viewport`});
  report.deviceName = await simctl('getenv', device, 'SIMULATOR_DEVICE_NAME');
  report.runtime = await simctl('getenv', device, 'SIMULATOR_RUNTIME_VERSION');
  previousSave = await page.evaluate(key => localStorage.getItem(key), saveKey);

  for (const game of games.filter(item => item.localPlay)) {
    const result = await check(game.id, () => checkGame(game));
    if (result) report.games.push(result);
    else await returnHome();
  }

  if (!gameplayOnly) await checkNativeIntegrations();
} catch (error) {
  report.failures.push({name: 'setup or recovery', message: error.message});
  console.error(error);
} finally {
  if (previousSave !== undefined) {
    try {
      if (!page) await reconnect({cold: true});
      await page.evaluate(({key, value}) => {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }, {key: saveKey, value: previousSave});
    } catch (error) {
      report.failures.push({name: 'restore original save', message: error.message});
    }
  }
  await page?.close();
  report.finishedAt = new Date().toISOString();
  report.passed = report.games.length === games.filter(game => game.localPlay).length && !report.failures.length && !report.runtimeErrors.length;
  await writeFile(path.join(folder, 'results.json'), JSON.stringify(report, null, 2));
  console.log(`Passed ${report.games.length} of ${games.filter(game => game.localPlay).length} iOS games. Report at ${folder}/results.json.`);
  if (!report.passed) process.exitCode = 1;
}
