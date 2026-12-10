// Focused native regression for compact bot controls and human-only privacy.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {connectIOS} from './ios-driver.mjs';
import {confirmTableChange} from './table-change-driver.mjs';

const device = process.env.IOS_SIMULATOR_UDID || 'booted';
const env = {...process.env,DEVELOPER_DIR:process.env.DEVELOPER_DIR || '/Applications/Xcode.app/Contents/Developer'};
const simctl = (...args) => execFileSync('xcrun',['simctl',...args],{env,encoding:'utf8'});
const folder = 'output/ios-bots';
await mkdir(folder,{recursive:true});
let page, previous;
const report = {passed:false};
try {
  page = await connectIOS({device});
  previous = await page.evaluate(() => ({save:localStorage.getItem('gachapan.save.v1'),hand:localStorage.getItem('gachapan.hand-layout.v1')}));
  assert(await page.evaluate(() => document.documentElement.classList.contains('native-ios')));
  if (await page.evaluate(() => Boolean(document.querySelector('#modal[open]')))) await page.click('.modal-close');
  if (await page.evaluate(() => Boolean(document.querySelector('[data-game-home]')))) {
    await page.click('[data-game-home]');
    if (await page.evaluate(() => Boolean(document.querySelector('[data-confirm-leave]')))) await page.click('[data-confirm-leave]');
  }
  await page.click('[data-play="bahamut"]');
  await page.click('[data-fill-bots]');
  await page.click('#setup-form button[type=submit]');
  await confirmTableChange(page);
  await page.waitFor(() => Boolean(document.querySelector('[data-game="bahamut"]')));
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-reveal], [data-hide]').length),0);
  assert.equal(await page.evaluate(() => document.querySelector('.bot-panel').getClientRects().length),0);
  await page.click('[data-game-menu]');
  await page.click('#modal [data-bot-pause]');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).botsPaused),true);
  assert.equal(await page.evaluate(() => document.querySelector('#modal [data-bot-pause]').textContent),'Resume bots');
  await page.screenshot({path:`${folder}/bot-settings-menu.png`});
  await page.click('.modal-close');
  await page.evaluate(() => window.scrollTo(0,0));
  report.soloStatusHeight = await page.evaluate(() => document.querySelector('.play-status').getBoundingClientRect().height);
  report.handDock = await page.evaluate(() => {
    const rect = selector => {
      const {left,right,top,bottom,width} = document.querySelector(selector).getBoundingClientRect();
      return {left,right,top,bottom,width};
    };
    return {piles:rect('.hand-piles'),hand:rect('.hand-area'),overflow:document.documentElement.scrollWidth-innerWidth};
  });
  assert(report.handDock.piles.right <= report.handDock.hand.left);
  assert(report.handDock.piles.top < report.handDock.hand.bottom && report.handDock.hand.top < report.handDock.piles.bottom);
  assert(report.handDock.overflow <= 1);
  report.playerStatus = await page.evaluate(() => {
    const rect = selector => {
      const {left,right,top,bottom} = document.querySelector(selector).getBoundingClientRect();
      return {left,right,top,bottom};
    };
    return {resources:rect('.table-resources'),players:rect('.duel-players')};
  });
  assert(report.playerStatus.resources.right <= report.playerStatus.players.left);
  assert(Math.abs(report.playerStatus.resources.top-report.playerStatus.players.top) <= 1);
  await page.screenshot({path:`${folder}/solo-bots-game.png`});
  await page.click('[data-history]');
  assert.equal(await page.evaluate(() => document.querySelector('#modal[open] h2').textContent),'Turn history');
  await page.click('.modal-close');
  report.historyOpens = true;
  await page.click('[data-discard]');
  assert.equal(await page.evaluate(() => document.querySelector('#modal[open] h2').textContent),'Discard pile');
  await page.click('.modal-close');
  report.discardOpens = true;

  simctl('launch',device,'com.apple.Preferences');
  await page.waitFor(() => document.hidden);
  simctl('launch',device,'com.gachapan.arcade');
  await page.waitFor(() => !document.hidden);
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-reveal], [data-hide]').length),0);
  assert(await page.evaluate(() => Boolean(document.querySelector('[data-hand-card]'))));
  report.backgroundStaysRevealed = true;
  await page.close(); page = null;
  simctl('terminate',device,'com.gachapan.arcade');
  simctl('launch',device,'com.gachapan.arcade');
  page = await connectIOS({device});
  await page.click('[data-resume]');
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-reveal], [data-hide]').length),0);
  report.resumeStaysRevealed = true;
  await page.click('[data-game-menu]');
  await page.click('#modal [data-bot-pause]');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).botsPaused),false);
  await page.click('#modal [data-bot-pause]');
  await page.click('.modal-close');
  await page.click('[data-game-home]');

  await page.click('[data-play="bahamut"]');
  await page.fill('#player-count','3');
  for (let seat=0;seat<3;seat++) await page.fill(`#controller-${seat}`,seat === 2 ? 'bot' : 'human');
  await page.click('#setup-form button[type=submit]');
  await confirmTableChange(page);
  await page.waitFor(() => Boolean(document.querySelector('[data-reveal]')));
  await page.click('[data-reveal]');
  assert(await page.evaluate(() => Boolean(document.querySelector('[data-hide]'))));
  report.sharedStatusHeight = await page.evaluate(() => document.querySelector('.play-status').getBoundingClientRect().height);
  assert(report.soloStatusHeight < report.sharedStatusHeight * .65,JSON.stringify(report));
  report.multipleHumansStillProtected = true;
  report.passed = true;
} catch(error) {
  report.error = error.stack;
  process.exitCode = 1;
} finally {
  await writeFile(`${folder}/results.json`,JSON.stringify(report,null,2));
  if (page && previous) {
    // Keep a menu open so a test bot cannot overwrite the restored user save.
    try { await page.click('[data-game-menu]'); } catch {}
    await page.evaluate(({save,hand}) => {
      for (const [key,value] of [['gachapan.save.v1',save],['gachapan.hand-layout.v1',hand]]) {
        if (value === null) localStorage.removeItem(key); else localStorage.setItem(key,value);
      }
    },previous);
    await page.close(); page = null;
    simctl('terminate',device,'com.gachapan.arcade');
    simctl('launch',device,'com.gachapan.arcade');
    page = await connectIOS({device});
    if (previous.save && await page.evaluate(() => Boolean(document.querySelector('[data-resume]')))) await page.click('[data-resume]');
  }
  await page?.close();
}
console.log(JSON.stringify(report,null,2));
