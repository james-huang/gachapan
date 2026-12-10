import {expect, test} from '@playwright/test';

const phoneProjects = new Set(['iOS WebKit 390x844', 'Android Chromium 390x844']);
test.beforeEach(async ({page}, testInfo) => {
  test.skip(!phoneProjects.has(testInfo.project.name), 'Focused keyboard checks in both browser engines');
  await page.goto('/');
});

test('setup refreshes keep keyboard focus on the selected mode and player count', async ({page}) => {
  await page.locator('[data-play="bahamut"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal h2')).toBeFocused();
  await page.locator('[data-mode="host"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-mode="host"]')).toBeFocused();
  await expect(page.locator('[data-mode="host"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await expect(page.locator('#host-name')).toBeFocused();
  await page.locator('[data-mode="local"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-mode="local"]')).toBeFocused();
  await page.locator('#player-count').focus();
  await page.locator('#player-count').selectOption('4');
  await expect(page.locator('#player-count')).toBeFocused();
  await expect(page.locator('#player-3')).toBeAttached();
});

test('rules navigation gives the new view a reading position and Escape returns to the menu opener', async ({page}) => {
  await page.locator('[data-play="bahamut"]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await page.locator('[data-game-menu]').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', {name: 'Game menu', exact: true})).toBeFocused();
  await page.locator('[data-menu-rules]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal h2')).toHaveText('Hungry Bahamut');
  await expect(page.locator('#modal h2')).toBeFocused();
  expect(await page.locator('#modal').evaluate(dialog => dialog.scrollTop)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
  await expect(page.locator('[data-game-menu]')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.locator('[data-menu-rules]').click();
  await page.locator('#modal').evaluate(dialog => {dialog.scrollTop = dialog.scrollHeight;});
  expect(await page.locator('#modal').evaluate(dialog => dialog.scrollTop)).toBeGreaterThan(500);
  await page.locator('.modal-close').click();
  await page.locator('[data-game-menu]').click();
  await page.locator('[data-menu-rules]').click();
  expect(await page.locator('#modal').evaluate(dialog => dialog.scrollTop)).toBe(0);
  await expect(page.locator('#modal h2')).toBeInViewport({ratio: 1});
});

test('catalog filters retain keyboard position and game buttons have distinct names', async ({page, browserName}) => {
  await expect(page.getByRole('button', {name: 'Play game · Hungry Bahamut', exact: true})).toHaveCount(1);
  await expect(page.getByRole('button', {name: 'How to play · Hungry Bahamut', exact: true})).toHaveCount(1);
  await page.locator('[data-filter="two"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-filter="two"]')).toBeFocused();
  await expect(page.locator('[data-filter="two"]')).toHaveAttribute('aria-pressed', 'true');
  if (browserName === 'chromium') {
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-filter="party"]')).toBeFocused();
  }
});

test('selecting the current human seat keeps the revealed hand in place', async ({page}) => {
  await page.locator('[data-play="bahamut"]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await page.locator('[data-reveal]').click();
  const seat = await page.locator('[data-viewer]').getAttribute('data-viewer');
  const before = await page.evaluate(() => localStorage.getItem('gachapan.save.v1'));
  const hand = await page.locator('[data-hand-card]').first().getAttribute('data-hand-name');
  await page.locator(`[data-seat="${seat}"]`).click();
  await expect(page.locator('[data-reveal]')).toHaveCount(0);
  await expect(page.locator('[data-hand-card]')).toHaveCount(5);
  expect(await page.locator('[data-hand-card]').first().getAttribute('data-hand-name')).toBe(hand);
  expect(await page.evaluate(() => localStorage.getItem('gachapan.save.v1'))).toBe(before);
});

test('ordinary player names stay on one line without crowding their life indicators', async ({page}) => {
  const names = ['Morgan', 'Alexandra', 'Charlotte', 'Sebastian'];
  await page.locator('[data-play="bahamut"]').click();
  await page.locator('#player-count').selectOption('4');
  for (const [seat, name] of names.entries()) await page.locator(`#player-${seat}`).fill(name);
  await page.locator('#setup-form button[type=submit]').click();
  await page.evaluate(() => document.fonts.ready);
  const namesOnCards = await page.locator('.player-status-card').evaluateAll(cards => cards.map(card => {
    const name = card.querySelector('.player-name');
    const range = document.createRange();
    range.selectNodeContents(name);
    const lines = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0).length;
    const nameRect = name.getBoundingClientRect();
    const hearts = card.querySelector('.player-hearts').getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    const overlap = Math.min(nameRect.right, hearts.right) > Math.max(nameRect.left, hearts.left) + 1 &&
      Math.min(nameRect.bottom, hearts.bottom) > Math.max(nameRect.top, hearts.top) + 1;
    return {name: name.textContent.trim(), lines, overlap,
      lifeWithinCard: hearts.left >= bounds.left && hearts.right <= bounds.right && hearts.bottom <= bounds.bottom};
  }));
  expect(namesOnCards.map(player => player.name)).toEqual(names);
  for (const player of namesOnCards) {
    expect(player.lines, `${player.name} should remain a whole readable name`).toBe(1);
    expect(player.overlap, `${player.name} should not overlap life indicators`).toBe(false);
    expect(player.lifeWithinCard).toBe(true);
  }
});

test('the primary Start control keeps sufficient text contrast at phone size', async ({page}) => {
  await page.locator('[data-play="bahamut"]').click();
  const colors = await page.locator('#setup-form button[type=submit]').evaluate(button => {
    const style = getComputedStyle(button);
    return {color: style.color, background: style.backgroundColor};
  });
  const luminance = color => {
    const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(channel => {
      const value = channel / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    });
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const [dark, light] = [luminance(colors.color), luminance(colors.background)].sort((a, b) => a - b);
  expect((light + .05) / (dark + .05), 'normal-size primary button text should meet 4.5:1 contrast').toBeGreaterThanOrEqual(4.5);
});

test('dialog refreshes preserve the text selection without reusing it in a different view', async ({page}) => {
  const result = await page.evaluate(async () => {
    const {createDialogFocus} = await import('/js/dialog-focus.js');
    const opener = document.createElement('button');
    const fallback = document.createElement('button');
    const dialog = document.createElement('dialog');
    opener.textContent = 'Open draft';
    fallback.textContent = 'Return to table';
    document.body.append(opener, fallback, dialog);
    const focus = createDialogFocus(dialog, {fallback: () => fallback});
    const content = value => `<h2>Draft</h2><input id="draft-name" value="${value}">`;
    opener.focus();
    let previous = focus.capture();
    dialog.innerHTML = content('Morgan');
    dialog.setAttribute('aria-label', 'Draft');
    dialog.showModal();
    focus.restore(previous);
    const input = dialog.querySelector('input');
    input.focus();
    input.setSelectionRange(1, 4, 'backward');
    previous = focus.capture();
    dialog.innerHTML = content('Morgan');
    focus.restore(previous);
    const current = dialog.querySelector('input');
    const selection = {focused: document.activeElement === current, start: current.selectionStart,
      end: current.selectionEnd, direction: current.selectionDirection};
    previous = focus.capture();
    dialog.innerHTML = content('Other player');
    dialog.setAttribute('aria-label', 'Other view');
    focus.restore(previous);
    const newViewHasHeadingFocus = document.activeElement === dialog.querySelector('h2');
    opener.remove();
    dialog.close();
    focus.returnFocus();
    const fallbackFocused = document.activeElement === fallback;
    fallback.remove();
    dialog.remove();
    return {selection, newViewHasHeadingFocus, fallbackFocused};
  });
  expect(result.selection).toEqual({focused: true, start: 1, end: 4, direction: 'backward'});
  expect(result.newViewHasHeadingFocus).toBe(true);
  expect(result.fallbackFocused).toBe(true);
});
