import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import jelly from '../games/jelly.js';

const first = JSON.parse(readFileSync(new URL('../docs/usability-review/game-fixtures.json', import.meta.url), 'utf8'));
const second = JSON.parse(readFileSync(new URL('../docs/usability-review/round-two/game-fixtures.json', import.meta.url), 'utf8'));
const handSave = JSON.parse(readFileSync(new URL('../docs/usability-review/round-two/bahamut-seat-fixture.json', import.meta.url), 'utf8'));
const focused = new Set(['iOS WebKit 390x844', 'Android Chromium 390x844']);
test.beforeEach(async ({}, info) => test.skip(!focused.has(info.project.name), 'Focused return and privacy flows'));
async function savedHome(page, save) {
  await page.goto('/');
  await page.evaluate(value => localStorage.setItem('gachapan.save.v1', JSON.stringify(value)), save);
  await page.reload();
}
async function resume(page, save) {
  await savedHome(page, save);
  await page.locator('[data-resume]').click();
  if (await page.locator('[data-reveal]').isVisible()) await page.locator('[data-reveal]').click();
}

test('saved games are visible before the hero on narrow phones and landscape', async ({page}) => {
  await savedHome(page, first.jelly);
  for (const [width, height] of [[320, 568], [390, 844], [667, 375]]) {
    await page.setViewportSize({width, height});
    await expect(page.locator('[data-resume]')).toBeInViewport({ratio: 1});
    const resume = await page.locator('.resume-home').boundingBox();
    const hero = await page.locator('.hero').boundingBox();
    expect(resume.y + resume.height).toBeLessThanOrEqual(hero.y + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.locator('[data-resume]').click();
  await expect(page.locator('[data-game=jelly]')).toBeVisible();
});

test('rules can launch setup and return to the same active table', async ({page}) => {
  await page.goto('/');
  await page.locator('[data-rules=jelly]').click();
  await expect(page.locator('[data-rules-play]')).toBeInViewport({ratio: 1});
  await page.locator('[data-rules-play]').click();
  await expect(page.locator('#setup-form')).toBeVisible();
  await page.locator('#setup-form button[type=submit]').click();
  const match = await page.locator('[data-match]').getAttribute('data-match');
  await page.locator('[data-game-menu]').click();
  await page.locator('[data-menu-rules]').click();
  await page.locator('[data-rules-back]').click();
  await expect(page.locator('#modal')).toBeHidden();
  await expect(page.locator('[data-match]')).toHaveAttribute('data-match', match);
});

test('the last public outcome remains readable beneath the current instruction', async ({page}) => {
  const save = second['jelly-bust'];
  await resume(page, save);
  await page.locator('[data-action]').filter({hasText: /^Take /}).first().click();
  const expected = jelly.reduce(save.state, {id: 'take'}, save.viewer).log.at(-1);
  await expect(page.locator('[data-recent-event]')).toContainText(expected);
  const heading = await page.locator('.play-status h2').boundingBox();
  const recent = await page.locator('[data-recent-event]').boundingBox();
  expect(recent.y).toBeGreaterThanOrEqual(heading.y + heading.height - 1);
  expect(recent.x + recent.width).toBeLessThanOrEqual(page.viewportSize().width);
});

test('private assignment summaries stay with the parent across seat handoffs', async ({page}) => {
  const save = second['poiyone-assignments'];
  await resume(page, save);
  const summary = page.locator('[data-section=selection-summary]');
  await expect(summary).toContainText('private');
  await expect(summary.locator('dd')).toHaveCount(Object.keys(save.state.assignments).length);
  const parent = save.state.parent ?? 0;
  const other = (parent + 1) % save.state.players.length;
  await page.locator(`[data-seat="${other}"]`).click();
  await expect(summary).toHaveCount(0);
  await page.locator(`[data-seat="${parent}"]`).click();
  await expect(page.locator('[data-reveal]')).toBeVisible();
  await expect(summary).toHaveCount(0);
  await page.locator('[data-reveal]').click();
  await expect(summary).toContainText('private');
});

test('backgrounding a shared browser covers private cards and removes open private previews', async ({page}) => {
  await resume(page, handSave);
  await page.locator('[data-hand-card]').first().click();
  if (!await page.locator('[data-hand-preview]').isVisible()) await page.locator('[data-hand-card]').first().click();
  await expect(page.locator('[data-hand-preview]')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', {configurable: true, value: false});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('[data-reveal]')).toBeVisible();
  await expect(page.locator('[data-hand-card], [data-hand-preview]')).toHaveCount(0);
  await expect(page.locator('#modal')).toBeHidden();
  await page.locator('[data-reveal]').click();
  await expect(page.locator('[data-hand-card]')).toHaveCount(5);
});

test('closing warnings are reserved for progress that could not be saved', async ({page}) => {
  await page.goto('/');
  const prevented = () => page.evaluate(() => {
    const event = new Event('beforeunload', {cancelable: true});
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(await prevented()).toBe(false);
  await page.evaluate(() => {
    const setter = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'gachapan.save.v1') throw new DOMException('Storage full', 'QuotaExceededError');
      return setter.call(this, key, value);
    };
  });
  await page.locator('[data-play=jelly]').click();
  await page.locator('#setup-form button[type=submit]').click();
  await expect(page.locator('.save-warning')).toBeVisible();
  expect(await prevented()).toBe(true);
});

test('setup drafts survive closing to read rules before starting', async ({page}) => {
  await page.goto('/');
  await page.locator('[data-play=bahamut]').click();
  await page.locator('#player-count').selectOption('4');
  await page.locator('#player-0').fill('Morgan');
  await page.locator('#player-3').fill('Alexandra');
  await page.locator('[data-fill-bots]').click();
  await page.locator('.modal-close').click();
  await page.locator('[data-rules=bahamut]').click();
  await page.locator('[data-rules-play]').click();
  await expect(page.locator('#player-count')).toHaveValue('4');
  await expect(page.locator('#player-0')).toHaveValue('Morgan');
  await expect(page.locator('#player-3')).toHaveValue('Alexandra');
  await expect(page.locator('#controller-3')).toHaveValue('bot');
});
