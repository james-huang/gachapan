import {test, expect} from '@playwright/test';
import {games} from '../js/catalog.js';
import {confirmTableChange} from '../scripts/table-change-driver.mjs';

for (const platform of ['web', 'native-ios', 'native-android']) {
test.describe(platform, () => {
test.beforeEach(async ({page}, testInfo) => {
  test.skip(!['iOS WebKit 390x844','Android Chromium 390x844'].includes(testInfo.project.name), 'Focused phone bot UI checks');
  if (platform !== 'web') await page.addInitScript(platform => document.addEventListener('DOMContentLoaded', () => document.documentElement.classList.add('native-app', platform)), platform);
  await page.goto('/');
});

test('all nine solo bot tables stay revealed and retain menu pause controls after resume',async ({page},testInfo) => {
  test.setTimeout(90_000);
  for (const game of games) {
    await page.locator(`[data-play="${game.id}"]`).tap();
    await page.locator('[data-fill-bots]').tap();
    await page.locator('#setup-form button[type=submit]').tap();
    await confirmTableChange(page);
    await expect(page.locator('[data-game]')).toHaveAttribute('data-game',game.id);
    await expect(page.locator('[data-reveal], [data-hide]')).toHaveCount(0);
    await expect(page.locator('#main .bot-toolbar')).toBeHidden();
    await expect(page.locator('#main .bot-panel > .form-note')).toHaveCount(0);
    await page.locator('[data-game-menu]').tap();
    await expect(page.locator('.bot-menu-settings .form-note')).toBeVisible();
    await page.locator('#modal [data-bot-pause]').tap();
    await expect(page.locator('#modal [data-bot-pause]')).toHaveText('Resume bots');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).botsPaused)).toBe(true);
    await page.locator('.modal-close').tap();
    await page.reload();
    await page.locator('[data-resume]').tap();
    await expect(page.locator('[data-reveal], [data-hide]')).toHaveCount(0);
    if (game.id === 'bahamut') {
      await expect(page.locator('.bot-panel')).toBeHidden();
      await page.screenshot({path:testInfo.outputPath('solo-bots-compact.png')});
      expect(await page.locator('.play-status').evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(65);
    }
    await page.locator('[data-game-menu]').tap();
    await page.locator('#modal [data-bot-pause]').tap();
    await expect(page.locator('#modal [data-bot-pause]')).toHaveText('Pause bots');
    await page.locator('.modal-close').tap();
    await page.locator('[data-game-home]').tap();
  }
});

test('mixed human-and-bot tables still cover private seat handoffs',async ({page}) => {
  await page.locator('[data-play="bahamut"]').tap();
  await page.locator('#player-count').selectOption('3');
  await page.locator('#controller-2').selectOption('bot');
  await page.locator('#setup-form button[type=submit]').tap();
  await expect(page.locator('[data-reveal]')).toBeVisible();
  await page.locator('[data-reveal]').tap();
  await expect(page.locator('[data-hide]')).toBeVisible();
  const seat = await page.locator('[data-game]').getAttribute('data-viewer');
  await page.locator(`[data-seat="${seat === '0' ? '1' : '0'}"]`).tap();
  await expect(page.locator('[data-reveal]')).toBeVisible();
});

test('necessary bot judging requests stay visible without a privacy curtain',async ({page}) => {
  await page.locator('[data-play="rhyme"]').tap();
  await page.locator('[data-fill-bots]').tap();
  await page.locator('#setup-form button[type=submit]').tap();
  await page.locator('[data-action]').first().tap();
  await expect(page.locator('.bot-help')).toBeVisible();
  await expect(page.locator('#main .bot-toolbar')).toBeHidden();
  await expect(page.locator('[data-reveal], [data-hide]')).toHaveCount(0);
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state.round);
  await page.locator('[data-bot-help]').first().tap();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')).state.round)).toBeGreaterThan(before);
});

});
}
