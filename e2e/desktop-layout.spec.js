import {test, expect} from '@playwright/test';

test('web Bahamut retains compact counters and menu bot controls on desktop', async ({page},testInfo) => {
  test.skip(testInfo.project.name !== 'Android Chromium 390x844', 'One desktop Chromium pass');
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/');
  await page.locator('[data-play="bahamut"]').click();
  await page.locator('[data-fill-bots]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await page.locator('[data-game-menu]').click();
  await page.locator('#modal [data-bot-pause]').click();
  await expect(page.locator('#modal [data-bot-pause]')).toHaveText('Resume bots');
  await page.locator('.modal-close').click();
  await expect(page.locator('.bot-panel')).toBeHidden();
  await expect(page.locator('[data-hide], [data-reveal]')).toHaveCount(0);
  const layout = await page.evaluate(() => {
    const rect = selector => {
      const {left,right,top} = document.querySelector(selector).getBoundingClientRect();
      return {left,right,top};
    };
    return {resources:rect('.table-resources'),players:rect('.duel-players'),piles:rect('.hand-piles'),hand:rect('.hand-area'),overflow:document.documentElement.scrollWidth-innerWidth};
  });
  expect(layout.overflow).toBeLessThanOrEqual(1);
  expect(layout.resources.right).toBeLessThanOrEqual(layout.players.left);
  expect(Math.abs(layout.resources.top-layout.players.top)).toBeLessThanOrEqual(1);
  expect(layout.piles.right).toBeLessThanOrEqual(layout.hand.left);
  for (const [control,title] of [['[data-history]','Turn history'],['[data-discard]','Discard pile']]) {
    await page.locator(control).click();
    await expect(page.locator('#modal h2')).toHaveText(title);
    await page.locator('.modal-close').click();
  }
  await page.screenshot({path:'output/web-review/bahamut-desktop.png'});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'output/web-review/bahamut-phone.png'});
});
