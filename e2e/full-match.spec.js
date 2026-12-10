import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { chooseBotMove } from "../js/bots.js";
import { games } from "../js/catalog.js";
import { privacyKey, shouldCover } from "../js/privacy.js";

const names = ["Ada", "Ben", "Cam"];

async function readSave(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("gachapan.save.v1")));
}

// Off-screen conversations and performances are simulated by the test.
// Each move is still submitted through the current human seat's controls.
function chooseMove(game, state, viewer) {
  let preferred = viewer;
  if (game.id === "rhyme" && state.phase === "claim") preferred = 0;
  if (game.id === "split" && !Object.keys(state.selected).length) preferred = (state.round - 1) % names.length;
  const order = [preferred, ...names.keys()].filter((seat, index, seats) => seats.indexOf(seat) === index);
  for (const seat of order) {
    const actions = game.actions(state, seat);
    if (!actions.length) continue;
    const move = scriptedMove(game.id, state, actions) ??
      chooseBotMove(game, state, seat, { random: () => 0 }) ??
      (game.id === "mitsukaruta" ? actions.find((action) => action.id === "refresh") : null);
    if (move) return { seat, ...move };
  }
  throw new Error(`No move for ${game.title}, round ${state.round}, phase ${state.phase}`);
}

function scriptedMove(id, state, actions) {
  switch (id) {
    case "rhyme":
      return state.phase === "claim"
        ? actions.find((action) => action.id.startsWith("claim:") && action.card.value === 2) ?? actions[0]
        : { id: "yes" };
    case "mitsukaruta":
      return state.phase === "judge" ? { id: "yes" } : null;
    case "pakumogu":
      return { id: state.phase === "perform" ? "ready" : `guess:${state.prompt}` };
    case "henken":
      return { id: state.phase === "result" ? "next" : "vote:0" };
    case "taboo":
      return { id: state.phase === "talk" ? "challenge" : "yes" };
    case "poiyone":
      return state.phase === "assign" ? actions[0] : { id: `guess:${state.assignments[state.target]}` };
    default:
      return null;
  }
}

async function showSeat(shell, game, save, seat) {
  if (seat !== save.viewer) await shell.locator(`[data-seat="${seat}"]`).tap();
  await expect(shell).toHaveAttribute("data-viewer", String(seat));
  const curtain = shell.locator("[data-reveal]");
  if (seat !== save.viewer && privacyKey(game, save.state, seat)) await expect(curtain).toBeVisible();
  if (!(await curtain.isVisible())) return false;

  await expect(shell.getByRole("heading", { name: `Pass to ${names[seat]}.` })).toBeVisible();
  await expect(shell.locator(".game-board, [data-hand-card], [data-action], [data-input-action]")).toHaveCount(0);
  await curtain.tap();
  if (game.id === "taboo") {
    await expect(shell.getByText("Your secret taboo", { exact: true })).toBeVisible();
    await expect(shell.getByText(save.state.secrets[seat], { exact: true })).toHaveCount(0);
  }
  return true;
}

async function playMove(page, shell, game, save, move) {
  const handoff = await showSeat(shell, game, save, move.seat);
  const actions = game.actions(save.state, move.seat);
  const index = actions.findIndex((action) => action.id === move.id);
  const label = `${game.title}, round ${save.state.round}, ${names[move.seat]}: ${move.id}`;
  expect(index, label).toBeGreaterThanOrEqual(0);

  const handCard = shell.locator(`[data-hand-action="${move.id}"]`).first();
  if (await handCard.count()) {
    const spread = shell.getByRole("button", { name: "Spread", exact: true });
    if (await spread.count()) await spread.tap();
    await handCard.tap();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("[data-hand-confirm]").tap();
  } else if (actions[index].input) {
    const form = shell.locator(`[data-input-action="${index}"]`);
    await form.getByRole("textbox").fill(move.value);
    await form.getByRole("button", { name: actions[index].label }).tap();
  } else {
    const control = shell.locator(`[data-action="${index}"]`);
    await expect(control, label).toContainText(actions[index].label);
    await control.tap();
  }

  const next = await readSave(page);
  expect(next.state, label).not.toEqual(save.state);
  if (shouldCover(game, save.state, move.seat, next.state, next.viewer)) {
    await expect(shell.locator("[data-reveal]"), label).toBeVisible();
  }
  return { next, handoff };
}

async function exportAndImport(page, shell, game, save, testInfo) {
  await shell.getByRole("button", { name: "Open game menu" }).tap();
  const dialog = page.getByRole("dialog");
  const downloading = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export save" }).tap();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(`gachapan-${game.id}-save.json`);
  const path = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(path);
  const exported = JSON.parse(await readFile(path, "utf8"));
  expect(exported).toMatchObject({ version: 1, gameId: game.id, state: save.state, viewer: save.viewer });

  await dialog.getByRole("button", { name: "Collection" }).tap();
  await page.locator(`[data-play="${game.id}"]`).tap();
  await dialog.getByRole("button", { name: "Start playing", exact: true }).tap();
  await expect(dialog.locator('[data-change-confirm]')).toBeVisible();
  await dialog.locator('[data-change-confirm]').tap();
  expect((await readSave(page)).state).not.toEqual(save.state);
  await shell.getByRole("button", { name: "Gachapan · return to collection" }).tap();
  await page.locator("#save-file").setInputFiles(path);
  await expect(dialog.locator('[data-change-confirm]')).toBeVisible();
  await dialog.locator('[data-change-confirm]').tap();
  await expect(shell).toBeVisible();
  expect(await readSave(page)).toEqual(exported);
  await expect(shell).toHaveAttribute("data-viewer", String(save.viewer));
}

for (const game of games) {
  test(`${game.title} plays from setup to result and starts a rematch`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "Android Chromium 390x844", "Full matches run on one mobile project");
    test.setTimeout(120_000);
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    // Reproduce deals and initial seats without injecting game state.
    await page.addInitScript(() => {
      let seed = 42;
      const next = () => seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      Math.random = () => next() / 4294967296;
      Object.defineProperty(crypto, "getRandomValues", {
        value: (values) => {
          for (let index = 0; index < values.length; index++) values[index] = next();
          return values;
        },
      });
    });
    await page.goto("/");

    const shell = page.locator(`[data-game="${game.id}"]`);
    await test.step("Set up three human players", async () => {
      await page.locator(`[data-play="${game.id}"]`).tap();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Players", { exact: true }).selectOption(String(names.length));
      for (const [index, name] of names.entries()) {
        await dialog.getByLabel(`Player ${index + 1}`, { exact: true }).fill(name);
      }
      await dialog.getByRole("button", { name: "Start playing", exact: true }).tap();
      await expect(shell.getByRole("heading", { name: game.title, exact: true })).toBeVisible();
    });

    let save = await readSave(page);
    expect(save.state.players.map((player) => player.name)).toEqual(names);
    expect(save.botSeats).toEqual([]);
    if (privacyKey(game, save.state, save.viewer)) await expect(shell.locator("[data-reveal]")).toBeVisible();
    let handoffs = 0;
    let imported = false;
    const seatsPlayed = new Set();
    await test.step("Play to a saved result", async () => {
      for (let count = 0; !save.state.winner && count < 220; count++) {
        const move = chooseMove(game, save.state, save.viewer);
        const { next, handoff } = await playMove(page, shell, game, save, move);
        seatsPlayed.add(move.seat);
        handoffs += Number(handoff);
        save = next;

        if (count === 1 && !save.state.winner) {
          await page.reload();
          await page.getByRole("button", { name: "Resume game" }).tap();
          await expect(shell).toBeVisible();
          const resumed = await readSave(page);
          const {savedAt: beforeReload, ...tableBeforeReload} = save;
          const {savedAt: afterReload, ...tableAfterReload} = resumed;
          // pagehide performs a final save before reload. Its timestamp can
          // advance; every part of the saved table must still be identical.
          expect(tableAfterReload).toEqual(tableBeforeReload);
          expect(afterReload).toBeGreaterThanOrEqual(beforeReload);
          save = resumed;
          if (privacyKey(game, save.state, save.viewer)) await expect(shell.locator("[data-reveal]")).toBeVisible();
        }
        if (game.id === "mitsukaruta" && save.state.phase === "judge" && !imported) {
          await test.step("Export and import a word claim awaiting judgment", () =>
            exportAndImport(page, shell, game, save, testInfo));
          imported = true;
        }
      }
      expect(save.state.winner, "The match must reach a result within 220 moves").toBeTruthy();
      expect(seatsPlayed.size).toBe(game.id === "poiyone" ? 2 : names.length);
      if (game.id === "mitsukaruta") expect(imported).toBe(true);
      if (["bahamut", "henken", "pakumogu", "poiyone", "rhyme", "taboo"].includes(game.id)) {
        expect(handoffs).toBeGreaterThan(0);
      }
    });

    await test.step("Verify the result and play again", async () => {
      const result = shell.locator('[data-result="success"]');
      const title = game.result?.(game.view(save.state, save.viewer))?.title ?? game.status(game.view(save.state, save.viewer));
      await expect(result.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await expect(shell.locator("[data-reveal], [data-action], [data-hand-action], [data-input-action]")).toHaveCount(0);
      const match = await shell.getAttribute("data-match");
      await result.getByRole("button", { name: "Play again", exact: true }).tap();
      await expect(shell).not.toHaveAttribute("data-match", match);
      await expect(result).toHaveCount(0);
      const rematch = await readSave(page);
      expect(rematch.state.winner).toBeNull();
      expect(rematch.state.players.map((player) => player.name)).toEqual(names);
      if (privacyKey(game, rematch.state, rematch.viewer)) await expect(shell.locator("[data-reveal]")).toBeVisible();
    });
    expect(pageErrors).toEqual([]);
  });
}
