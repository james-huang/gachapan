// Run against an installed debug APK in a booted Android emulator/device.
import {_android as android, expect} from '@playwright/test';
import {mkdir, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {games} from '../js/catalog.js';
import {confirmTableChange} from './table-change-driver.mjs';

const adb = process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, 'platform-tools/adb') : 'adb';
const devices = await android.devices();
const device = devices.find(d => !process.env.ANDROID_SERIAL || d.serial() === process.env.ANDROID_SERIAL);
if (!device) throw new Error('Boot an Android emulator or attach a device with USB debugging.');
const shell = (...args) => execFileSync(adb, ['-s', device.serial(), 'shell', ...args], {encoding: 'utf8'});
const folder = 'output/android-tests';
await mkdir(folder, {recursive: true});
let page, previousStorage;
const results = [];
const errors = [];
async function connect() {
  shell('am', 'force-stop', 'com.gachapan.arcade');
  shell('am', 'start', '-W', '-n', 'com.gachapan.arcade/.MainActivity');
  const pid = shell('pidof', 'com.gachapan.arcade').trim();
  const view = await device.webView({socketName: `webview_devtools_remote_${pid}`}, {timeout: 30000});
  page = await view.page();
  page.on('pageerror', e => errors.push(e.message));
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.locator('[data-play]').first().waitFor();
}
async function fits(label) {
  const overflow = await page.evaluate(() => ({width: innerWidth, content: document.documentElement.scrollWidth}));
  if (overflow.content > overflow.width + 1) throw new Error(`${label}: page overflow ${JSON.stringify(overflow)}`);
}
async function captureScreen(name, orientation) {
  let previous;
  await expect.poll(async () => {
    const frame = await device.screenshot();
    // The PNG header reports the device orientation. Android may still animate
    // the old frame after the WebView has already resized.
    const landscape = frame.readUInt32BE(16) > frame.readUInt32BE(20);
    const matchesOrientation = landscape === (orientation === 'landscape');
    const stable = matchesOrientation && previous?.equals(frame);
    previous = frame;
    return Boolean(stable);
  }, {intervals: [250], message: `Wait for the ${name} screenshot to settle`}).toBe(true);
  await writeFile(`${folder}/${name}.png`, previous);
}
async function captureGame(game, orientation) {
  await expect.poll(() => page.evaluate(() => innerWidth > innerHeight)).toBe(orientation === 'landscape');
  await fits(`${game} ${orientation}`);
  await captureScreen(`${game}-${orientation}`, orientation);
}
try {
  await connect();
  await expect(page.locator('html')).toHaveClass(/native-app/);
  previousStorage = await page.evaluate(() => ({local: {...localStorage}, session: {...sessionStorage}}));
  // The app bundles the complete arcade; local play must survive no network.
  shell('svc', 'wifi', 'disable');
  shell('svc', 'data', 'disable');
  shell('settings', 'put', 'system', 'accelerometer_rotation', '0');
  shell('settings', 'put', 'system', 'user_rotation', '0');
  await page.reload();
  for (const game of games.filter(g => g.localPlay)) {
    await page.locator(`[data-play="${game.id}"]`).click();
    await page.locator('#player-count').selectOption(String(game.players[1]));
    const inputs = page.locator('[name=player]');
    for (let i=0; i<await inputs.count(); i++) await inputs.nth(i).fill(`Player${i+1}LongNameForPhones`);
    await page.locator('#setup-form button[type=submit]').click();
    await confirmTableChange(page);
    const reveal = page.locator('[data-reveal]');
    if (await reveal.count()) await reveal.click();
    await fits(`${game.id} opening`);
    const before = await page.evaluate(() => localStorage.getItem('gachapan.save.v1'));
    if (game.id === 'bahamut') {
      const spread = page.locator('[data-hand-spread]');
      if (await spread.getAttribute('aria-pressed') !== 'true') await spread.click();
      const card = page.locator('[data-hand-action]').first();
      if (await card.count()) {
        await card.click();
        await expect(page.locator('.hand-preview-text')).toBeVisible();
        await page.locator('[data-hand-confirm]').click();
      } else await page.locator('[data-action]').first().click();
    } else await page.locator('[data-action]').first().click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('gachapan.save.v1'))).not.toBe(before);
    if (await reveal.count()) await reveal.click();
    await captureGame(game.id, 'portrait');
    shell('settings', 'put', 'system', 'user_rotation', '1');
    await captureGame(game.id, 'landscape');
    shell('settings', 'put', 'system', 'user_rotation', '0');
    await expect.poll(() => page.evaluate(() => innerHeight > innerWidth)).toBe(true);
    await page.locator('[data-game-menu]').click();
    await page.locator('[data-menu-rules]').click();
    await expect(page.locator('#modal[open] .rules-list')).toBeVisible();
    await fits(`${game.id} rules`);
    shell('input', 'keyevent', '4');
    await expect(page.locator('#modal')).not.toHaveAttribute('open', '');
    await page.locator('[data-game-home]').click();
    results.push({game: game.id, offlineStart: true, legalMove: true, rules: true, nativeBack: true, screenFit: true});
    console.log(`Passed ${game.title}`);
  }
  await page.locator('[data-resume]').click();
  await expect(page.locator('[data-game=poiyone]')).toBeVisible();
  const reveal = page.locator('[data-reveal]');
  if (await reveal.count()) await reveal.click();
  await page.locator('[data-game-menu]').click();
  await page.locator('[data-menu-export]').click();
  await expect.poll(() => shell('dumpsys', 'window')).toMatch(/mCurrentFocus=.*ChooserActivity/);
  await captureScreen('native-save-share', 'portrait');
  shell('input', 'keyevent', '4');
  await expect.poll(() => shell('dumpsys', 'window')).toMatch(/mCurrentFocus=.*MainActivity/);
  // A translucent share sheet need not stop the app. Home does, and must hide
  // private cards before the player returns.
  shell('input', 'keyevent', '3');
  await expect(page.locator('[data-reveal]')).toBeAttached();
  shell('am', 'start', '-W', '-n', 'com.gachapan.arcade/.MainActivity');
  await expect(page.locator('[data-reveal]')).toBeVisible();
  // Restart the process, proving that autosave survived the app being killed.
  await connect();
  await page.locator('[data-resume]').click();
  await expect(page.locator('[data-game=poiyone]')).toBeVisible();
  await page.screenshot({path: `${folder}/resumed.png`});
  await page.locator('[data-game-home]').click();
  // Exercise a real native plugin round trip and public invitation origin.
  const copied = await page.evaluate(async () => {
    const native = await import('/js/native.js');
    const url = native.inviteURL('AB23').href;
    await native.copyText(url);
    const {registerPlugin} = await import('/vendor/capacitor/core.js');
    return (await registerPlugin('Clipboard').read()).value;
  });
  if (copied !== 'https://gachapan.com/?room=AB23') throw new Error(`Bad native clipboard: ${copied}`);
  // Warm custom-scheme links must route through the native App plugin.
  shell('am', 'start', '-a', 'android.intent.action.VIEW', '-d', 'gachapan://room?room=AB23', 'com.gachapan.arcade');
  await expect(page.locator('#room-code')).toHaveValue('AB23');
  await page.locator('.modal-close').click();
  if (errors.length) throw new Error(`WebView runtime errors: ${errors.join('; ')}`);
  await writeFile(`${folder}/results.json`, JSON.stringify({device: device.model(), results, clipboard: true, deepLink: true, coldResume: true, saveSharing: true, privacyOnBackground: true, portraitAndLandscape: true, errors}, null, 2));
  console.log(`Passed Android WebView tests for ${results.length} games in portrait/landscape, offline play, cold autosave resume, native Back, save sharing, background privacy, clipboard and room links.`);
} finally {
  if (page && previousStorage) {
    try {
      // Reload to the collection before restoring storage, so lifecycle saves
      // cannot write the test's in-memory table over the user's backup.
      await page.reload();
      await page.evaluate(previous => {
        for (const [storage, values] of [[localStorage, previous.local], [sessionStorage, previous.session]]) {
          storage.clear();
          for (const [key, value] of Object.entries(values)) storage.setItem(key, value);
        }
      }, previousStorage);
      // Stop any remaining test timer before it can overwrite restored progress.
      shell('am', 'force-stop', 'com.gachapan.arcade');
    } catch (error) { console.warn(`Save restoration: ${error.message}`); }
  }
  for (const command of [['svc','wifi','enable'], ['svc','data','enable'],
    ['settings','put','system','user_rotation','0'], ['settings','put','system','accelerometer_rotation','1']]) {
    try { shell(...command); } catch (error) { console.warn(`Emulator cleanup: ${error.message}`); }
  }
  await device.close();
}
