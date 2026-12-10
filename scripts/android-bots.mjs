// Focused Android regression for the shared compact layout and bot controls.
import {_android as android, expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {confirmTableChange} from './table-change-driver.mjs';

const adb = path.join(process.env.ANDROID_HOME || path.join(process.env.HOME, 'Library/Android/sdk'), 'platform-tools/adb');
const device = (await android.devices()).find(d => !process.env.ANDROID_SERIAL || d.serial() === process.env.ANDROID_SERIAL);
if (!device) throw new Error('Boot an Android test emulator first.');
const shell = (...args) => execFileSync(adb, ['-s', device.serial(), 'shell', ...args], {encoding:'utf8'});
const folder = 'output/android-bots';
await mkdir(folder, {recursive:true});
const report = {passed:false, layouts:[], errors:[]};
let page, previous;
async function connect() {
  shell('am', 'force-stop', 'com.gachapan.arcade');
  shell('am', 'start', '-W', '-n', 'com.gachapan.arcade/.MainActivity');
  const pid = shell('pidof', 'com.gachapan.arcade').trim();
  page = await (await device.webView({socketName:`webview_devtools_remote_${pid}`})).page();
  page.on('pageerror', e => report.errors.push(e.message));
  await page.locator('[data-play]').first().waitFor();
  await page.emulateMedia({reducedMotion:'reduce'});
}
try {
  await connect();
  previous = await page.evaluate(() => ({save:localStorage.getItem('gachapan.save.v1'),hand:localStorage.getItem('gachapan.hand-layout.v1')}));
  await expect(page.locator('html')).toHaveClass(/native-android/);
  shell('settings', 'put', 'system', 'accelerometer_rotation', '0');
  shell('settings', 'put', 'system', 'user_rotation', '0');
  await page.locator('[data-play="bahamut"]').click();
  await page.locator('[data-fill-bots]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await confirmTableChange(page);
  await expect(page.locator('[data-hide], [data-reveal]')).toHaveCount(0);
  await expect(page.locator('.bot-panel')).toBeHidden();
  await page.locator('[data-game-menu]').click();
  await page.locator('#modal [data-bot-pause]').click();
  await expect(page.locator('#modal [data-bot-pause]')).toHaveText('Resume bots');
  await page.screenshot({path:`${folder}/bot-menu.png`});
  await page.locator('.modal-close').click();
  for (const [rotation, name] of [[0,'portrait'],[1,'landscape']]) {
    shell('settings', 'put', 'system', 'user_rotation', String(rotation));
    await expect.poll(() => page.evaluate(() => innerWidth > innerHeight)).toBe(rotation === 1);
    const layout = await page.evaluate(() => {
      const rect = selector => {
        const {left,right,top,bottom} = document.querySelector(selector).getBoundingClientRect();
        return {left,right,top,bottom};
      };
      return {resources:rect('.table-resources'),players:rect('.duel-players'),piles:rect('.hand-piles'),hand:rect('.hand-area'),statusHeight:document.querySelector('.play-status').getBoundingClientRect().height,overflow:document.documentElement.scrollWidth-innerWidth};
    });
    expect(layout.overflow).toBeLessThanOrEqual(1);
    expect(layout.resources.right).toBeLessThanOrEqual(layout.players.left);
    expect(Math.abs(layout.resources.top-layout.players.top)).toBeLessThanOrEqual(1);
    expect(layout.piles.right).toBeLessThanOrEqual(layout.hand.left);
    expect(Math.abs(layout.piles.top-layout.hand.top)).toBeLessThanOrEqual(1);
    expect(layout.statusHeight).toBeLessThan(65);
    report.layouts.push({orientation:name,...layout});
    await page.screenshot({path:`${folder}/${name}.png`});
  }
  shell('settings', 'put', 'system', 'user_rotation', '0');
  await expect.poll(() => page.evaluate(() => innerHeight > innerWidth)).toBe(true);
  for (const [control,title] of [['[data-history]','Turn history'],['[data-discard]','Discard pile']]) {
    await page.locator(control).click();
    await expect(page.locator('#modal h2')).toHaveText(title);
    await page.locator('.modal-close').click();
  }
  shell('input', 'keyevent', '3');
  shell('am', 'start', '-W', '-n', 'com.gachapan.arcade/.MainActivity');
  await expect(page.locator('[data-hide], [data-reveal]')).toHaveCount(0);
  await expect(page.locator('[data-hand-card]').first()).toBeVisible();
  await connect();
  await page.locator('[data-resume]').click();
  await expect(page.locator('[data-hide], [data-reveal]')).toHaveCount(0);
  await page.locator('[data-game-menu]').click();
  await page.locator('#modal [data-bot-pause]').click();
  await expect(page.locator('#modal [data-bot-pause]')).toHaveText('Pause bots');
  await page.locator('#modal [data-bot-pause]').click();
  expect(report.errors).toEqual([]);
  report.passed = true;
  report.historyAndDiscard = report.backgroundAndColdResume = report.menuPauseAndResume = true;
} catch (error) {
  report.error = error.stack;
  process.exitCode = 1;
} finally {
  await writeFile(`${folder}/results.json`, JSON.stringify(report,null,2));
  if (page && previous) {
    if (!await page.locator('#modal').isVisible() && await page.locator('[data-game-menu]').count()) await page.locator('[data-game-menu]').click();
    await page.evaluate(({save,hand}) => {
      for (const [key,value] of [['gachapan.save.v1',save],['gachapan.hand-layout.v1',hand]]) {
        if (value === null) localStorage.removeItem(key); else localStorage.setItem(key,value);
      }
    },previous);
  }
  shell('settings', 'put', 'system', 'user_rotation', '0');
  shell('settings', 'put', 'system', 'accelerometer_rotation', '1');
  shell('am', 'force-stop', 'com.gachapan.arcade');
  await device.close();
}
console.log(JSON.stringify(report,null,2));
