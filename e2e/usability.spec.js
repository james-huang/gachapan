import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import jelly from '../games/jelly.js';

const fixtures = JSON.parse(readFileSync(new URL('../docs/usability-review/game-fixtures.json', import.meta.url), 'utf8'));
const phoneProjects = new Set(['iOS WebKit 390x844', 'Android Chromium 390x844']);

async function resumeFixture(page, id) {
  await page.goto('/');
  await page.evaluate(save => localStorage.setItem('gachapan.save.v1', JSON.stringify(save)), fixtures[id]);
  await page.reload();
  await page.getByRole('button', { name: 'Resume game', exact: true }).tap();
  await expect(page.locator('[data-game]')).toHaveAttribute('data-game', id);
}

test.beforeEach(async ({}, testInfo) => {
  test.skip(!phoneProjects.has(testInfo.project.name), 'Focused phone usability checks in both browser engines');
});

test('two-player setup exposes Start playing without scrolling', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-play="bahamut"]').tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Player 1', { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByLabel('Player 2', { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('button', { name: 'Start playing', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('group', { name: 'Play mode' }).getByRole('button', { name: 'One device' })).toHaveAttribute('aria-pressed', 'true');
});

test('setup names stay above the pinned Start button when the software keyboard opens', async ({ page }) => {
  await page.addInitScript(() => {
    // Desktop browser automation does not open an OS keyboard. Model Safari's
    // independently shrinking/panning visual viewport and emit its real events.
    const viewport = new EventTarget();
    Object.assign(viewport, {
      width: innerWidth, height: innerHeight, scale: 1,
      offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0,
    });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  });
  await page.goto('/');
  await page.locator('[data-play="bahamut"]').tap();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Players', { exact: true }).selectOption('4');
  const normalBounds = await dialog.boundingBox();
  await expect(page.locator('html')).not.toHaveAttribute('data-keyboard-open', '');
  await expect(dialog.getByRole('button', { name: 'Start playing', exact: true })).toBeInViewport({ ratio: 1 });

  for (const [seat, offsetTop] of [[1, 0], [4, 24]]) {
    const input = dialog.getByLabel(`Player ${seat}`, { exact: true });
    await input.focus();
    await page.evaluate(offsetTop => {
      Object.assign(visualViewport, { height: 440, offsetTop });
      visualViewport.dispatchEvent(new Event('resize'));
    }, offsetTop);
    await expect(page.locator('html')).toHaveAttribute('data-keyboard-open', '');
    await expect.poll(() => input.evaluate(field => {
      const input = field.getBoundingClientRect();
      const modal = field.closest('dialog').getBoundingClientRect();
      const footer = field.closest('dialog').querySelector('.setup-submit').getBoundingClientRect();
      return {
        belowHeader: input.top >= modal.top + 56 - 1,
        aboveFooter: input.bottom <= footer.top - 12 + 1,
        withinVisibleViewport: input.top >= visualViewport.offsetTop &&
          input.bottom <= visualViewport.offsetTop + visualViewport.height,
      };
    })).toEqual({ belowHeader: true, aboveFooter: true, withinVisibleViewport: true });
    await expect(input).toBeFocused();

    await page.evaluate(() => {
      document.activeElement.blur();
      Object.assign(visualViewport, { height: innerHeight, offsetTop: 0 });
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await expect(page.locator('html')).not.toHaveAttribute('data-keyboard-open', '');
    await expect.poll(async () => Math.abs((await dialog.boundingBox()).height - normalBounds.height)).toBeLessThanOrEqual(1);
  }
});

test('setup retains player names, bot choices and the host name while changing modes and count', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-play="bahamut"]').tap();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Player 1', { exact: true }).fill('Alex');
  await dialog.getByLabel('Player 2', { exact: true }).fill('Morgan');
  await dialog.getByLabel('Control for Player 2', { exact: true }).selectOption('bot');
  await dialog.getByLabel('Players', { exact: true }).selectOption('3');
  await expect(dialog.getByLabel('Player 1', { exact: true })).toHaveValue('Alex');
  await expect(dialog.getByLabel('Player 2', { exact: true })).toHaveValue('Morgan');
  await expect(dialog.getByLabel('Control for Player 2', { exact: true })).toHaveValue('bot');
  await dialog.getByLabel('Player 3', { exact: true }).fill('Sam');
  await dialog.getByRole('button', { name: 'Host online', exact: true }).tap();
  await expect(dialog.getByRole('button', { name: 'Host online', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByLabel('Your name', { exact: true }).fill('Alex the host');
  await dialog.getByRole('button', { name: 'One device', exact: true }).tap();
  await expect(dialog.getByLabel('Player 3', { exact: true })).toHaveValue('Sam');
  await expect(dialog.getByLabel('Control for Player 2', { exact: true })).toHaveValue('bot');
  await dialog.getByLabel('Players', { exact: true }).selectOption('4');
  await dialog.getByRole('button', { name: 'Host online', exact: true }).tap();
  await expect(dialog.getByLabel('Your name', { exact: true })).toHaveValue('Alex the host');
});

test('shared-device seats announce the selected player and update the move owner', async ({ page }) => {
  await resumeFixture(page, 'split');
  const players = page.getByRole('group', { name: 'Choose a player' });
  const alex = players.getByRole('button', { name: /^Alex/ });
  const morgan = players.getByRole('button', { name: /^Morgan/ });
  await expect(alex).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Alex’s move', exact: true })).toBeVisible();
  await morgan.tap();
  await expect(morgan).toHaveAttribute('aria-pressed', 'true');
  await expect(alex).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('heading', { name: 'Morgan’s move', exact: true })).toBeVisible();
});

async function failGameStorage(page) {
  await page.addInitScript(() => {
    globalThis.gameStorageAvailable = false;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'gachapan.save.v1' && !globalThis.gameStorageAvailable)
        throw new DOMException('Storage full', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  });
}

async function exportCurrentTable(page, dialog) {
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export save', exact: true }).tap();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('gachapan-jelly-save.json');
  const save = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(save.version).toBe(1);
  expect(save.gameId).toBe('jelly');
  expect(save.state.game).toBe('jelly');
  expect(save.state.players).toHaveLength(2);
  await expect(dialog.locator('.dialog-notice')).toContainText('Save exported');
  return save;
}

test('a failed autosave offers valid exports and protects the table until leaving is explicit', async ({ page }) => {
  await failGameStorage(page);
  await page.goto('/');
  await page.locator('[data-play="jelly"]').tap();
  await page.getByRole('button', { name: 'Start playing', exact: true }).tap();
  const match = await page.locator('[data-game]').getAttribute('data-match');
  await expect(page.locator('.save-mark')).toContainText('Progress not saved');
  await expect(page.locator('.save-mark')).not.toContainText('✓ Progress saved');
  await page.getByRole('button', { name: 'Open game menu' }).tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Progress is not saved. Export a save before leaving.', { exact: true })).toBeVisible();
  const menuExport = await exportCurrentTable(page, dialog);
  await dialog.getByRole('button', { name: 'Close dialog' }).tap();

  await page.locator('[data-game-home]').tap();
  await expect(page.getByRole('dialog', { name: 'Unsaved progress', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep playing', exact: true }).tap();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-game]')).toHaveAttribute('data-match', match);
  await expect(page.locator('.save-mark')).toContainText('Progress not saved');

  await page.locator('[data-game-home]').tap();
  const guardExport = await exportCurrentTable(page, dialog);
  expect(guardExport.state).toEqual(menuExport.state);
  await expect(page.locator('[data-game]')).toHaveAttribute('data-match', match);
  await dialog.getByRole('button', { name: 'Leave without saving', exact: true }).tap();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-game]')).toHaveCount(0);
  await expect(page.locator('[data-play="jelly"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume game', exact: true })).toHaveCount(0);
});

test('storage recovery clears the warning and persists the current table after a move', async ({ page }) => {
  await failGameStorage(page);
  await page.goto('/');
  await page.locator('[data-play="jelly"]').tap();
  await page.getByRole('button', { name: 'Start playing', exact: true }).tap();
  await expect(page.locator('.save-mark')).toContainText('Progress not saved');
  await page.getByRole('button', { name: 'Open game menu' }).tap();
  const dialog = page.getByRole('dialog');
  const before = await exportCurrentTable(page, dialog);
  await dialog.getByRole('button', { name: 'Close dialog' }).tap();

  await page.evaluate(() => { globalThis.gameStorageAvailable = true; });
  await page.getByRole('button', { name: 'Pass · end turn with no cards', exact: true }).tap();
  await expect(page.locator('.save-mark')).toHaveText('✓ Progress saved');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')));
  expect(saved.state).toEqual(jelly.reduce(before.state, { id: 'stop' }, before.state.turn));
  await page.locator('[data-game-home]').tap();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-game]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Resume game', exact: true }).tap();
  await expect(page.locator('.save-mark')).toHaveText('✓ Progress saved');
  const resumed = await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')));
  expect(resumed.state).toEqual(saved.state);
});

test('SPLIT keeps the selected shape and target together above the remaining choices', async ({ page }) => {
  await resumeFixture(page, 'split');
  const targetHeading = page.getByRole('heading', { name: 'Target · fill this outline', exact: true });
  const selectedHeading = page.getByRole('heading', { name: 'Your first piece · choose its partner', exact: true });
  await targetHeading.scrollIntoViewIfNeeded();
  await expect(targetHeading).toBeInViewport();
  await expect(selectedHeading).toBeInViewport();
  await expect(page.getByRole('heading', { name: 'Face-up pieces · rotations and reflections allowed', exact: true })).toHaveCount(0);
  const target = await targetHeading.locator('..').boundingBox();
  const selected = await selectedHeading.locator('..').boundingBox();
  expect(Math.abs(target.y - selected.y)).toBeLessThanOrEqual(1);
  expect(target.x + target.width).toBeLessThanOrEqual(selected.x);
  await expect(selectedHeading.locator('..').getByText('Piece 1', { exact: true })).toBeVisible();
  const firstChoice = await page.locator('[data-decisions] [data-action]').first().boundingBox();
  expect(firstChoice.y).toBeGreaterThanOrEqual(Math.max(target.y + target.height, selected.y + selected.height));
});

test('Pakumogu shows the private food before asking the performer to start', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-play="pakumogu"]').tap();
  await page.getByRole('button', { name: 'Start playing', exact: true }).tap();
  await page.locator('[data-reveal]').tap();
  const promptHeading = page.getByRole('heading', { name: 'Your secret prompt', exact: true });
  const ready = page.getByRole('button', { name: 'I have my prompt · start miming', exact: true });
  await expect(promptHeading).toBeVisible();
  const prompt = await promptHeading.locator('..').boundingBox();
  const button = await ready.boundingBox();
  expect(prompt.y + prompt.height).toBeLessThanOrEqual(button.y);
  await ready.tap();
  await expect(promptHeading).toHaveCount(0);
  await expect(page.locator('[data-reveal]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /’s move$/ })).toBeVisible();
});

test('JELLY gives exact risk and bank amounts and banks the displayed run', async ({ page }) => {
  await resumeFixture(page, 'jelly');
  await expect(page.locator('.play-status h2')).toContainText('2 cards at risk');
  const take = page.getByRole('button', { name: /^Take .* · risk 3 cards/ });
  await expect(take).toContainText('A repeated run color loses the whole run.');
  await page.getByRole('button', { name: 'Bank 2 cards · end turn', exact: true }).tap();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('gachapan.save.v1')));
  expect(saved.state.players[0].bank).toEqual(fixtures.jelly.state.run);
  expect(saved.state.run).toEqual([]);
  expect(saved.state.turn).toBe(1);
  await expect(page.locator('.play-title')).toContainText('Morgan');
});
