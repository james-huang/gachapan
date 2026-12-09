import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

test("a dependency-only release invalidates the entry point and every nested module", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "gachapan-build-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ["scripts", "js", "games", "vendor", "assets", "docs"])
    await mkdir(path.join(root, dir));
  await cp(new URL("../scripts/build.mjs", import.meta.url), path.join(root, "scripts/build.mjs"));
  const files = {
    "index.html": '<link href="./style.css" rel="stylesheet"><script type="module" src="./js/app.js"></script>',
    "style.css": "body { color: black; }",
    "js/app.js": 'import { game } from "../games/example.js";',
    "games/example.js": 'export { value as game } from "../js/utils.js";',
    "js/utils.js": "export const value = 1;",
  };
  for (const [file, content] of Object.entries(files))
    await writeFile(path.join(root, file), content);
  const read = (file) => readFile(path.join(root, "dist", file), "utf8");
  async function build(endpoint = "") {
    const result = spawnSync(process.execPath, [path.join(root, "scripts/build.mjs")], {
      encoding: "utf8", env: { ...process.env, GACHAPAN_TURN_URL: endpoint },
    });
    assert.equal(result.status, 0, result.stderr);
    const html = await read("index.html");
    const version = html.match(/app\.js\?v=([a-f0-9]{16})/)?.[1];
    assert.ok(version, "entry point must have a release version");
    assert.ok(html.includes(`style.css?v=${version}`));
    assert.ok((await read("js/app.js")).includes(`../games/example.js?v=${version}`));
    assert.ok((await read("games/example.js")).includes(`../js/utils.js?v=${version}`));
    return version;
  }
  const first = await build();
  assert.equal(await build(), first, "unchanged inputs produce a stable release version");
  await writeFile(path.join(root, "js/utils.js"), "export const value = 2;");
  assert.notEqual(await build(), first);
  assert.equal(await read("js/utils.js"), "export const value = 2;");
  assert.equal(await readFile(path.join(root, "js/app.js"), "utf8"), files["js/app.js"]);
  await writeFile(path.join(root, ".dev.vars"), 'TURN_KEY_API_TOKEN="server-secret-fixture"');
  const endpoint = "https://gachapan-turn.example.workers.dev/turn-credentials";
  const withTurn = await build(endpoint);
  assert.equal(await read("js/network-config.js"), `export const TURN_CREDENTIALS_URL = "${endpoint}";\n`);
  assert.notEqual(withTurn, await build(), "changing the public relay endpoint invalidates browser caches");
  await assert.rejects(read(".dev.vars"), { code: "ENOENT" });
  await assert.rejects(read("workers/turn/index.js"), { code: "ENOENT" });
});
