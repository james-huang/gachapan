import { expect, test } from "@playwright/test";
import { games } from "../js/catalog.js";
import { cards as bahamutCards } from "../games/bahamut.js";

const openingMoves = {
  split: /Choose piece 1/,
  mitsukaruta: /Remove top letter/,
  pakumogu: /start miming/,
  rhyme: /Perform with/,
  henken: /nominate myself/,
  jelly: /^Take /,
  taboo: /say my taboo aloud/,
  poiyone: /Assign to/,
};
const privateOpenings = new Set(["bahamut", "pakumogu", "henken", "taboo", "poiyone"]);
const readableText = [
  ".play-title h1",
  ".play-status h2",
  ".play-status .button",
  ".privacy h2",
  ".privacy p",
  ".privacy .button",
  ".score small",
  ".score strong",
  ".player-name",
  ".player-turn",
  ".board-section h3",
  ".playing-card strong",
  ".playing-card p",
  ".actions-row button strong",
  ".actions-row button p",
  ".actions-row > .button",
  ".input-action label",
  ".input-action .button",
  ".seat",
  ".seat-count",
  ".log li",
  ".log summary",
];
const dialogText = [
  "h2",
  ".form-note",
  ".dialog-sub",
  "label",
  ".game-menu-actions .button",
  ".rules-list li",
  ".edition",
  ".rules-deck-card .hand-card-text",
  ".rule-scene-note",
  ".hand-preview-text",
  ".hand-preview-actions .button",
];

async function checkLayout(root, selectors, label) {
  const layout = await root.evaluate((element, selectors) => {
    const { clientWidth, scrollWidth } = document.documentElement;
    const frame = element.getBoundingClientRect();
    const clipped = [...element.querySelectorAll(selectors.join(","))].flatMap((node) => {
      if (!node.getClientRects().length || !node.textContent.trim() || !node.clientWidth) return [];
      if (node.scrollWidth <= node.clientWidth + 2 && node.scrollHeight <= node.clientHeight + 2) return [];
      return [node.textContent.trim().replace(/\s+/g, " ").slice(0, 100)];
    });
    return {
      documentOverflow: scrollWidth - clientWidth,
      containerOverflow: Math.max(0, -frame.left, frame.right - clientWidth),
      dialogOverflow: element.tagName === "DIALOG" ? element.scrollWidth - element.clientWidth : 0,
      clippedText: clipped,
    };
  }, selectors);
  expect.soft(layout.documentOverflow, `${label} should fit the document`).toBeLessThanOrEqual(1);
  expect.soft(layout.containerOverflow, `${label} should fit the viewport`).toBeLessThanOrEqual(1);
  expect.soft(layout.dialogOverflow, `${label} should scroll vertically`).toBeLessThanOrEqual(1);
  expect.soft(layout.clippedText, `${label} should show complete text`).toEqual([]);
}

async function closeDialog(dialog) {
  await dialog.getByRole("button", { name: "Close dialog" }).tap();
  await expect(dialog).toBeHidden();
}

async function previewAndPlay(shell, dialog, capturePreview) {
  const hand = shell.getByRole("region", { name: /Hand cards/ });
  const spread = shell.getByRole("button", { name: "Spread", exact: true });
  await expect(hand.locator("[data-hand-card]")).toHaveCount(5);
  await spread.tap();
  await expect(shell.getByRole("button", { name: "Fan", exact: true })).toHaveAttribute("aria-pressed", "true");

  await hand.locator("[data-hand-card]").first().tap();
  await expect(dialog.getByRole("button", { name: "Previous card" })).toBeDisabled();
  for (let index = 0; index < 5; index++) {
    const card = hand.locator("[data-hand-card]").nth(index);
    const title = await card.getAttribute("data-hand-name");
    const description = await card.locator(".hand-card-text").textContent();
    await expect(dialog.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(dialog.locator(".hand-preview-text")).toHaveText(description.trim());
    await checkLayout(dialog, dialogText, `hand card ${index + 1}`);
    if (index < 4) await dialog.getByRole("button", { name: "Next card" }).tap();
  }
  await expect(dialog.getByRole("button", { name: "Next card" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Previous card" }).tap();
  await dialog.getByRole("button", { name: "Back to hand" }).tap();
  await expect(dialog).toBeHidden();

  const choice = hand.locator("[data-hand-action]").first();
  const title = await choice.getAttribute("data-hand-name");
  await choice.tap();
  await expect(dialog.getByRole("button", { name: `Play ${title}`, exact: true })).toBeVisible();
  if (capturePreview) await capturePreview();
  await dialog.getByRole("button", { name: `Play ${title}`, exact: true }).tap();
  await expect(dialog).toBeHidden();
}

async function savedState(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("gachapan.save.v1")).state);
}

async function submitWordClaim(shell, playerCount) {
  const removeLetter = shell.getByRole("button", { name: openingMoves.mitsukaruta }).first();
  for (let player = 1; player < playerCount; player++) await removeLetter.tap();
  const letters = await shell.locator(".playing-card strong").allTextContents();
  expect(letters).toHaveLength(7);
  const word = shell.getByRole("textbox", { name: /English word/ });
  await word.fill(letters.join("").toLowerCase());
  await checkLayout(shell, readableText, "word input");
  await shell.getByRole("button", { name: "Submit word", exact: true }).tap();
  await expect(shell.getByRole("button", { name: "Valid word", exact: true })).toBeVisible();
  await expect(shell.getByText("Matched · Pile", { exact: false })).toHaveCount(letters.length);
}

for (const game of games) {
  test(`${game.title} fits and plays one move offline`, async ({ page }, testInfo) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    // Serve the installed document and its local assets without external services.
    const localOrigin = new URL(testInfo.project.use.baseURL).origin;
    await page.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === localOrigin) return route.continue();
      return route.abort();
    });
    await page.goto("/");
    await expect(page.locator("[data-play]")).toHaveCount(games.length);

    const shell = page.locator(`[data-game="${game.id}"]`);
    const dialog = page.getByRole("dialog");
    const names = Array.from({ length: game.players[1] }, (_, index) => `WWWWWWWWWWWWWWWWWWWWWWW${index + 1}`);
    const capture = [320, 390, 667].includes(page.viewportSize().width);
    const screenshot = (name) => page.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      animations: "disabled",
    });

    await test.step("Set up the maximum number of players", async () => {
      await page.locator(`[data-play="${game.id}"]`).tap();
      await expect(dialog).toBeVisible();
      await dialog.getByLabel("Players", { exact: true }).selectOption(String(names.length));
      for (const [index, name] of names.entries())
        await dialog.getByLabel(`Player ${index + 1}`, { exact: true }).fill(name);
      await checkLayout(dialog, dialogText, "setup dialog");
      await dialog.getByRole("button", { name: "Start playing", exact: true }).tap();
      await expect(dialog).toBeHidden();
      await expect(shell.getByRole("heading", { name: game.title, exact: true })).toBeVisible();
      expect((await savedState(page)).players.map((player) => player.name)).toEqual(names);
    });

    await test.step("Open the menu and scroll through the rules", async () => {
      await shell.getByRole("button", { name: "Open game menu" }).tap();
      await expect(dialog.getByRole("heading", { name: "Game menu" })).toBeVisible();
      await checkLayout(dialog, dialogText, "game menu");
      await dialog.getByRole("button", { name: "How to play", exact: true }).tap();
      const ruleItems = dialog.locator(".rules-list li");
      await expect(ruleItems).toHaveCount(game.rules.length);
      await ruleItems.last().scrollIntoViewIfNeeded();
      await expect(ruleItems.last()).toBeInViewport();
      if (game.id === "bahamut") {
        const deck = dialog.locator(".rules-deck-card");
        await expect(deck).toHaveCount(Object.keys(bahamutCards).length);
        await deck.last().locator(".hand-card-text").scrollIntoViewIfNeeded();
        await expect(deck.last().locator(".hand-card-text")).toBeInViewport();
        if (capture) await screenshot("rules-card-reference");
      }
      await checkLayout(dialog, dialogText, "rules dialog");
      await closeDialog(dialog);
    });

    const reveal = shell.locator("[data-reveal]");
    if (privateOpenings.has(game.id)) {
      await expect(reveal).toBeVisible();
      if (game.id === "bahamut") await expect(shell.locator("[data-hand-card]")).toHaveCount(0);
      await checkLayout(shell, readableText, "private-screen curtain");
      await reveal.tap();
    }
    await expect(shell.locator("[data-seat]")).toHaveCount(names.length);
    await expect(shell.locator("[data-seat]")).toContainText(names);
    await checkLayout(shell, readableText, "opening table");
    if (game.id === "bahamut") {
      const rect = selector => shell.locator(selector).boundingBox();
      const resources = await rect('.table-resources');
      const players = await rect('.duel-players');
      const piles = await rect('.hand-piles');
      const hand = await rect('.hand-area');
      expect(resources.x + resources.width).toBeLessThanOrEqual(players.x);
      expect(Math.abs(resources.y - players.y)).toBeLessThanOrEqual(1);
      expect(piles.x + piles.width).toBeLessThanOrEqual(hand.x);
      expect(Math.abs(piles.y - hand.y)).toBeLessThanOrEqual(1);
      for (const [control, title] of [['[data-history]', 'Turn history'], ['[data-discard]', 'Discard pile']]) {
        await shell.locator(control).tap();
        await expect(dialog.getByRole('heading', {name: title, exact: true})).toBeVisible();
        await closeDialog(dialog);
      }
    }
    if (capture) await screenshot("opening-table");

    await test.step("Make and save a legal first move", async () => {
      // Once all local resources have loaded, disable the browser connection too.
      await page.waitForLoadState("load");
      await page.context().setOffline(true);
      const before = await savedState(page);
      if (game.id === "bahamut") {
        await previewAndPlay(shell, dialog, capture ? () => screenshot("hand-preview") : null);
      } else {
        await shell.getByRole("button", { name: openingMoves[game.id] }).first().tap();
      }
      expect(await savedState(page)).not.toEqual(before);
      if (game.id === "mitsukaruta") await submitWordClaim(shell, names.length);
      if (await reveal.isVisible()) await reveal.tap();
      await checkLayout(shell, readableText, "updated table");
      if (capture) await screenshot("updated-table");
    });

    expect(pageErrors).toEqual([]);
  });
}
