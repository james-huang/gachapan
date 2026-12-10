// Real installed Android WebView host + desktop Chromium guest, using public signaling.
import {_android as android, chromium, expect} from '@playwright/test';
import {execFileSync, spawn} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import {confirmTableChange} from './table-change-driver.mjs';

const folder = 'output/android-online';
const adb = process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, 'platform-tools/adb') : 'adb';
await mkdir(folder, {recursive: true});
const port = await new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => { const {port} = probe.address(); probe.close(() => resolve(port)); });
});
const server = spawn(process.execPath, ['scripts/serve.mjs'], {env: {...process.env, PORT: String(port)}, stdio: ['ignore', 'pipe', 'pipe']});
let serverLog = '';
server.stdout.on('data', data => { serverLog += data; });
server.stderr.on('data', data => { serverLog += data; });
const report = {startedAt: new Date().toISOString(), guestURL: `http://127.0.0.1:${port}`, errors: [], consoleErrors: [], requestsFailed: [], moves: [], passed: false};
let device, browser, host, guest;
const observe = (page, name) => {
  page.on('pageerror', error => report.errors.push({page: name, message: error.message}));
  page.on('console', message => { if (message.type() === 'error') report.consoleErrors.push({page: name, message: message.text()}); });
  page.on('requestfailed', request => report.requestsFailed.push({page: name, url: request.url(), error: request.failure()?.errorText}));
};
try {
  await expect.poll(() => serverLog, {timeout: 15000}).toContain('Gachapan:');
  device = (await android.devices()).find(item => !process.env.ANDROID_SERIAL || item.serial() === process.env.ANDROID_SERIAL);
  if (!device) throw new Error('No connected Android emulator/device.');
  const shell = (...args) => execFileSync(adb, ['-s', device.serial(), 'shell', ...args], {encoding: 'utf8'});
  report.device = {serial: device.serial(), model: device.model()};
  shell('svc', 'wifi', 'enable');
  shell('svc', 'data', 'enable');
  shell('am', 'force-stop', 'com.gachapan.arcade');
  shell('am', 'start', '-W', '-n', 'com.gachapan.arcade/.MainActivity');
  const pid = shell('pidof', 'com.gachapan.arcade').trim();
  host = await (await device.webView({socketName: `webview_devtools_remote_${pid}`}, {timeout: 30000})).page();
  observe(host, 'native-host');
  host.setDefaultTimeout(30000);
  await expect(host.locator('html')).toHaveClass(/native-app/);
  await host.locator('[data-play="bahamut"]').click();
  await host.locator('[data-mode="host"]').click();
  await host.locator('#host-name').fill('Android Host');
  await host.locator('#setup-form button[type=submit]').click();
  await host.locator('.room-code').waitFor({timeout: 60000});
  report.roomCode = (await host.locator('.room-code').innerText()).trim();
  console.log(`Native Android host created room ${report.roomCode}`);
  browser = await chromium.launch();
  guest = await browser.newPage({viewport: {width: 412, height: 915}});
  observe(guest, 'chromium-guest');
  guest.setDefaultTimeout(30000);
  await guest.goto(report.guestURL);
  await guest.locator('[data-join]').first().click();
  await guest.locator('#guest-name').fill('Chromium Guest');
  await guest.locator('#room-code').fill(report.roomCode);
  await guest.locator('#join-form button[type=submit]').click();
  await expect(host.locator('.roster li')).toHaveCount(2, {timeout: 60000});
  await expect(host.locator('[data-start-room]')).toBeEnabled({timeout: 60000});
  await host.locator('[data-start-room]').click();
  await confirmTableChange(host);
  await expect(host.locator('[data-game="bahamut"]')).toBeVisible();
  await expect(guest.locator('[data-game="bahamut"]')).toBeVisible();
  await expect(guest.locator('[data-game]')).toHaveAttribute('data-match', await host.locator('[data-game]').getAttribute('data-match'));
  const state = () => host.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state);
  report.initial = await state();
  // Opening player is random. End both players' turns so one verified move is native.
  for (let index = 0; index < 2; index++) {
    const before = await state();
    const actor = before.turn === 0 ? host : guest;
    await actor.locator('[data-action]').filter({hasText: /^End turn$/}).click();
    await expect.poll(async () => JSON.stringify(await state())).not.toBe(JSON.stringify(before));
    if ((await state()).phase === 'trim') {
      await actor.locator('[data-hand-spread]').click();
      await actor.locator('[data-hand-action^="trim:"]').first().click();
      await actor.locator('[data-hand-confirm]').click();
    }
    await expect.poll(async () => (await state()).turnNumber).toBeGreaterThan(before.turnNumber);
    const after = await state();
    const latest = after.log.at(-1);
    await guest.locator('[data-history]').click();
    await expect(guest.locator('#modal .dialog-sub')).toContainText(`Turn ${after.turnNumber} ·`);
    await expect(guest.locator('#modal .log li').last()).toHaveText(latest);
    await guest.locator('.modal-close').click();
    report.moves.push({actor: before.turn === 0 ? 'native-host' : 'chromium-guest', beforeTurn: before.turnNumber, afterTurn: after.turnNumber, latestEvent: latest, guestHistoryMatched: true});
    console.log(`Synced ${report.moves.at(-1).actor} move: ${latest}`);
  }
  report.final = await state();
  if (report.errors.length) throw new Error(`Runtime errors: ${JSON.stringify(report.errors)}`);
  report.passed = true;
  console.log('Passed real native Android ↔ Chromium multiplayer room, start and two synced turns.');
} catch (error) {
  report.failure = {message: error.message, stack: error.stack};
  process.exitCode = 1;
  console.error(error);
} finally {
  for (const [name, page] of [['native-host', host], ['chromium-guest', guest]]) {
    if (!page) continue;
    try {
      await page.screenshot({path: `${folder}/${name}.png`, fullPage: true, timeout: 10000});
      await writeFile(`${folder}/${name}.html`, await page.content());
    } catch (error) { report.errors.push({page: name, artifactError: error.message}); }
  }
  report.finishedAt = new Date().toISOString();
  await writeFile(`${folder}/results.json`, JSON.stringify(report, null, 2));
  await browser?.close();
  await device?.close();
  server.kill();
}
