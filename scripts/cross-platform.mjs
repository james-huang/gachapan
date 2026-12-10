// Exercise the installed iOS and Android apps and a browser in the same rooms.
import {_android as android, chromium} from '@playwright/test';
import {execFileSync, spawn} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {connectIOS} from './ios-driver.mjs';
import {games} from '../js/catalog.js';
import {chooseBotMove} from '../js/bots.js';
import {partyBotCue} from '../js/bots/party.js';
import {confirmTableChange} from './table-change-driver.mjs';

const output = 'output/cross-platform';
const hostPlatform = process.env.GACHAPAN_HOST || 'ios';
if (!['ios','android','web'].includes(hostPlatform)) throw new Error('GACHAPAN_HOST must be ios, android or web');
await mkdir(output, {recursive: true});
const report = {startedAt: new Date().toISOString(), games: [], errors: [], passed: false};
const adb = path.join(process.env.ANDROID_HOME || path.join(process.env.HOME, 'Library/Android/sdk'), 'platform-tools/adb');
let ios, device, androidPage, browser, web, server;
async function wait(check, description, timeout = 30000) {
  const deadline = Date.now() + timeout;
  do { if (await check()) return; await delay(100); } while (Date.now() < deadline);
  throw new Error(`Timed out: ${description}`);
}
async function tap(client, selector) {
  await wait(() => client.evaluate(selector => {
    const el = document.querySelector(selector);
    if (!el || el.matches(':disabled') || !el.getClientRects().length) return false;
    el.click(); return true;
  }, selector), selector);
}
async function fill(client, selector, value) {
  await client.evaluate(({selector, value}) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`Missing ${selector}`);
    el.value = value;
    el.dispatchEvent(new Event('input', {bubbles: true}));
    el.dispatchEvent(new Event('change', {bubbles: true}));
  }, {selector, value});
}
const state = client => client.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state);
async function move(client, action, index) {
  await client.evaluate(({action, index}) => {
    const input = [...document.querySelectorAll('[data-draft-action]')].find(el => el.dataset.draftAction === action.id);
    if (input) {
      input.querySelector('input').value = action.value;
      input.requestSubmit(); return;
    }
    const hand = [...document.querySelectorAll('[data-hand-action]')].find(el => el.dataset.handAction === action.id);
    if (hand) {
      const spread = document.querySelector('[data-hand-spread]');
      if (spread.getAttribute('aria-pressed') !== 'true') spread.click();
      hand.click();
      const confirm = document.querySelector('[data-hand-confirm]');
      if (!confirm) throw new Error(`Missing preview for ${action.id}`);
      confirm.click(); return;
    }
    const el = document.querySelector(`[data-action="${index}"]`);
    if (!el || el.disabled) throw new Error(`Missing action ${index}: ${action.id}`);
    el.click();
  }, {action, index});
}
function choose(game, s, seat) {
  let cue;
  if (game.id === 'pakumogu') cue = partyBotCue(game.view(s, s.turn), s.turn);
  if (game.id === 'rhyme' && s.phase === 'vote') cue = partyBotCue(game.view(s, s.claim.player), s.claim.player);
  const actions = game.actions(s, seat);
  return chooseBotMove(game, s, seat, {cue, observedVerdict: true, random: () => .3})
    || (actions.some(a => a.id === 'refresh') ? {id:'refresh'}
      : game.id === 'taboo' ? actions.find(a => a.id === 'challenge')
      : actions.find(a => !a.input));
}
try {
  const port = await new Promise(resolve => {
    const probe = net.createServer(); probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port; probe.close(() => resolve(port));
    });
  });
  server = spawn(process.execPath, ['scripts/serve.mjs'], {env: {...process.env, PORT: String(port)}, stdio: 'ignore'});
  await wait(async () => { try { return (await fetch(`http://127.0.0.1:${port}`)).ok; } catch { return false; } }, 'guest server');
  const sim = process.env.IOS_SIMULATOR_UDID || 'booted';
  const simEnv = {...process.env, DEVELOPER_DIR: process.env.DEVELOPER_DIR || '/Applications/Xcode.app/Contents/Developer'};
  try { execFileSync('xcrun',['simctl','terminate',sim,'com.gachapan.arcade'],{env:simEnv,stdio:'ignore'}); } catch {}
  execFileSync('xcrun',['simctl','launch',sim,'com.gachapan.arcade'],{env:simEnv,stdio:'ignore'});
  ios = await connectIOS();
  device = (await android.devices())[0];
  if (!device) throw new Error('Boot the Android test emulator first.');
  const shell = (...args) => execFileSync(adb, ['-s', device.serial(), 'shell', ...args], {encoding:'utf8'});
  shell('svc','wifi','enable'); shell('svc','data','enable');
  shell('am','force-stop','com.gachapan.arcade');
  shell('am','start','-W','-n','com.gachapan.arcade/.MainActivity');
  const pid = shell('pidof','com.gachapan.arcade').trim();
  androidPage = await (await device.webView({socketName:`webview_devtools_remote_${pid}`},{timeout:30000})).page();
  androidPage.on('pageerror', error => report.errors.push({platform:'Android',message:error.message}));
  browser = await chromium.launch();
  web = await browser.newPage({viewport:{width:390,height:844}});
  web.on('pageerror', error => report.errors.push({platform:'web',message:error.message}));
  const platforms = ['ios','android','web'];
  const physical = [ios,androidPage,web];
  const hostIndex = platforms.indexOf(hostPlatform);
  const order = [hostIndex,...[0,1,2].filter(index => index !== hostIndex)];
  const clients = order.map(index => physical[index]);
  const host = clients[0];
  await wait(() => ios.evaluate(() => Boolean(document.querySelector('[data-play]'))), 'iOS collection');
  const selected = process.env.GACHAPAN_GAME ? games.filter(g => g.id === process.env.GACHAPAN_GAME) : games;
  for (const game of selected) {
    await web.goto(`http://127.0.0.1:${port}`);
    await tap(host, `[data-play="${game.id}"]`);
    await tap(host, '[data-mode="host"]');
    await fill(host, '#host-name', `${hostPlatform} Host`);
    await tap(host, '#setup-form button[type=submit]');
    await confirmTableChange(host);
    await wait(() => host.evaluate(() => Boolean(document.querySelector('.room-code'))), `${game.id} host room`, 60000);
    const code = await host.evaluate(() => document.querySelector('.room-code').textContent.trim());
    for (const [seat, client] of [[1, clients[1]], [2, clients[2]]]) {
      await tap(client, '[data-join]');
      await fill(client, '#guest-name', `${platforms[order[seat]]} Guest`);
      await fill(client, '#room-code', code);
      await tap(client, '#join-form button[type=submit]');
      await wait(() => host.evaluate(n => document.querySelectorAll('.roster li').length === n, seat + 1), `${game.id} join ${seat}`, 60000);
    }
    await tap(host, '[data-start-room]');
    await confirmTableChange(host);
    const match = await host.evaluate(() => document.querySelector('[data-match]').dataset.match);
    for (const client of clients) await wait(() => client.evaluate(match => document.querySelector('[data-match]')?.dataset.match === match, match), `${game.id} same match`);
    const result = {game:game.id, roomCode:code, platforms:order.map(index => platforms[index]), host:hostPlatform, moves:[], finished:false, rematch:false};
    report.games.push(result);
    if (process.env.GACHAPAN_REJOIN === '1') {
      result.coldRejoins = [];
      for (const seat of [1,2]) {
        const platform = platforms[order[seat]];
        if (platform === 'web') continue;
        if (platform === 'ios') {
          await ios.close();
          execFileSync('xcrun',['simctl','terminate',sim,'com.gachapan.arcade'],{env:simEnv,stdio:'ignore'});
          execFileSync('xcrun',['simctl','launch',sim,'com.gachapan.arcade'],{env:simEnv,stdio:'ignore'});
          ios = await connectIOS(); clients[seat] = ios;
        } else {
          shell('am','force-stop','com.gachapan.arcade');
          shell('am','start','-W','-n','com.gachapan.arcade/.MainActivity');
          const pid = shell('pidof','com.gachapan.arcade').trim();
          androidPage = await (await device.webView({socketName:`webview_devtools_remote_${pid}`},{timeout:30000})).page();
          clients[seat] = androidPage;
        }
        const client = clients[seat];
        await tap(client,'[data-join]');
        await fill(client,'#guest-name',`${platform} Guest`);
        await fill(client,'#room-code',code);
        await tap(client,'#join-form button[type=submit]');
        await wait(() => client.evaluate(match => document.querySelector('[data-match]')?.dataset.match === match || Boolean(document.querySelector('.dialog-notice:not([hidden])')?.textContent),match),`${platform} cold rejoin`,60000);
        const outcome = await client.evaluate(() => ({seat:document.querySelector('[data-viewer]')?.dataset.viewer,error:document.querySelector('.dialog-notice:not([hidden])')?.textContent}));
        if (outcome.error || outcome.seat !== String(seat)) throw new Error(`${platform} could not recover its seat after restart: ${JSON.stringify(outcome)}`);
        result.coldRejoins.push(platform);
      }
    }
    if (game.id === 'bahamut') {
      const initial = await state(host);
      for (const [p,client] of clients.entries()) {
        const expected = game.table(game.view(initial,p),p).find(t => t.kind === 'hand').cards.map(c => c.title);
        const actual = await client.evaluate(() => [...document.querySelectorAll('[data-hand-name]')].map(el => el.dataset.handName));
        if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Wrong private hand for seat ${p}`);
      }
      result.privateHands = true;
    }
    console.log(`Started ${game.title} on all three platforms`);
    const limit = game.id === 'taboo' ? 15 : 180;
    for (let step=0; step<limit; step++) {
      const s = await state(host);
      if (s.winner) { result.finished = true; break; }
      let seat = -1, action;
      const preferred = ['split','rhyme','mitsukaruta'].includes(game.id) ? ((s.round || 1)-1)%3 : 0;
      const order = [preferred, ...[0,1,2].filter(p => p !== preferred)];
      for (const p of order) {
        const candidate = choose(game,s,p);
        if (candidate) {seat=p;action=candidate;break;}
      }
      if (seat < 0) throw new Error(`${game.id} stalled at ${s.phase}`);
      const index = game.actions(s,seat).findIndex(a => a.id === action.id);
      await move(clients[seat], action, index);
      await wait(async () => JSON.stringify(await state(host)) !== JSON.stringify(s), `${game.id} ${action.id}`);
      const after = await state(host);
      for (const [p,client] of clients.entries()) {
        const expected = game.status(game.view(after,p),p);
        await wait(() => client.evaluate(text => document.querySelector('.play-status h2')?.textContent === text, expected), `${game.id} ${action.id} synchronized to seat ${p}`);
      }
      result.moves.push({seat,action:action.id,phase:after.phase});
    }
    if (!result.finished && !(await state(host)).winner) throw new Error(`${game.id} did not finish in ${limit} moves`);
    result.finished = true;
    for (const client of clients) await wait(() => client.evaluate(() => Boolean(document.querySelector('[data-result]'))), `${game.id} result`);
    await ios.screenshot({path:`${output}/${game.id}-${hostPlatform}-host-ios-result.png`});
    await web.screenshot({path:`${output}/${game.id}-${hostPlatform}-host-web-result.png`});
    await tap(host,'[data-rematch]');
    for (const client of clients) await wait(() => client.evaluate(old => document.querySelector('[data-match]')?.dataset.match !== old && !document.querySelector('[data-result]'),match),`${game.id} rematch`);
    result.rematch = true;
    for (const client of clients) {
      await tap(client,'[data-game-menu]');
      await tap(client,'[data-menu-leave]');
      await tap(client,'[data-confirm-leave]');
    }
    console.log(`Finished and rematched ${game.title}: ${result.moves.length} synchronized moves`);
  }
  if (report.errors.length) throw new Error(`Runtime errors: ${JSON.stringify(report.errors)}`);
  report.passed = true;
} catch (error) {
  report.failure = {message:error.message,stack:error.stack};
  console.error(error); process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  await writeFile(`${output}/results-${hostPlatform}.json`,JSON.stringify(report,null,2));
  if (ios) { await writeFile(`${output}/ios-last.html`,await ios.content().catch(()=>'')); await ios.close().catch(()=>{}); }
  await browser?.close(); await device?.close(); server?.kill();
}
