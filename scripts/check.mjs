import { spawnSync } from "node:child_process";
import { access, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const errors = [];
const requiredGameMethods = [
  "setup",
  "actions",
  "reduce",
  "view",
  "status",
  "describe",
  "table",
];

function fail(message) {
  errors.push(message);
}

async function requireFile(relativePath) {
  try {
    if ((await stat(path.join(root, relativePath))).isFile()) return true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  fail(`Required file is missing: ${relativePath}`);
  return false;
}

function attribute(tag, name) {
  const pattern = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  );
  const match = tag.match(pattern);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

function localFile(reference) {
  if (!reference || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference))
    return null;
  const relativePath = decodeURIComponent(
    reference.split(/[?#]/, 1)[0],
  ).replace(/^\/+/, "");
  const resolved = path.relative(root, path.resolve(root, relativePath));
  if (resolved.startsWith(`..${path.sep}`) || resolved === "..") {
    fail(`Site asset points outside the project: ${reference}`);
    return null;
  }
  return resolved;
}

async function checkPage() {
  if (!(await requireFile("index.html"))) return [];
  const html = (await readFile(path.join(root, "index.html"), "utf8")).replace(
    /<!--[\s\S]*?-->/g,
    "",
  );
  const scripts = [];
  const localModules = [];
  const styles = [];
  const files = new Set();
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    const isScript = /^<script\b/i.test(tag);
    const relativePath = localFile(attribute(tag, isScript ? "src" : "href"));
    if (!relativePath) continue;
    files.add(relativePath);
    if (isScript) {
      scripts.push(relativePath);
      if (attribute(tag, "type").toLowerCase() === "module")
        localModules.push(relativePath);
    } else if (
      attribute(tag, "rel").toLowerCase().split(/\s+/).includes("stylesheet")
    ) {
      styles.push(relativePath);
    }
  }
  if (!localModules.length)
    fail("index.html must load a local JavaScript module.");
  if (!styles.length) fail("index.html must load a local stylesheet.");
  await Promise.all(Array.from(files, requireFile));
  return scripts;
}

async function findScripts(directory) {
  const entries = await readdir(path.join(root, directory), {
    withFileTypes: true,
  });
  const found = await Promise.all(
    entries.map((entry) => {
      const relativePath = path.join(directory, entry.name);
      if (entry.isDirectory()) return findScripts(relativePath);
      return entry.isFile() && /\.(?:js|mjs)$/.test(entry.name)
        ? [relativePath]
        : [];
    }),
  );
  return found.flat();
}

function checkSyntax(relativePath) {
  const result = spawnSync(process.execPath, ["--check", relativePath], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status === 0) return;
  fail(
    `${relativePath} failed syntax validation.\n${result.error?.message ?? result.stderr.trim()}`,
  );
}

async function loadModule(relativePath) {
  const moduleUrl = pathToFileURL(path.join(root, relativePath));
  try {
    return await import(moduleUrl.href);
  } catch (error) {
    fail(`Could not import ${relativePath}: ${error.message}`);
    return null;
  }
}

function checkGame(game, relativePath, seen) {
  if (
    !game ||
    typeof game.id !== "string" ||
    !game.id ||
    typeof game.title !== "string" ||
    !game.title
  ) {
    fail(`${relativePath} exports a game with a missing ID or title.`);
    return;
  }
  if (seen.has(game.id))
    fail(`${relativePath} duplicates the game ID '${game.id}'.`);
  seen.add(game.id);
  const [min, max] = Array.isArray(game.players) ? game.players : [];
  if (
    !Number.isInteger(min) ||
    !Number.isInteger(max) ||
    min < 2 ||
    max < min ||
    max > 8
  ) {
    fail(`${game.id} sets an invalid player range.`);
  }
  for (const method of requiredGameMethods) {
    if (typeof game[method] !== "function")
      fail(`${game.id} is missing its ${method} function.`);
  }
}

const [entryScripts, games, ...otherScripts] = await Promise.all([
  checkPage(),
  findScripts("games"),
  findScripts("js"),
  findScripts("scripts"),
  findScripts("tests"),
]);
const requiredFiles = [
  "js/network.js",
  "vendor/peerjs.min.js",
  "vendor/peerjs.LICENSE",
];
await Promise.all(requiredFiles.map(requireFile));
const scripts = [
  ...new Set([
    ...entryScripts,
    ...games,
    ...otherScripts.flat(),
    "vendor/peerjs.min.js",
  ]),
];
for (const script of scripts) {
  try {
    await access(path.join(root, script));
    checkSyntax(script);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

const seen = new Set();
for (const gameScript of games) {
  const module = await loadModule(gameScript);
  if (!module) continue;
  const exports = module.partyGames ?? [module.default ?? module.game];
  for (const game of exports) checkGame(game, gameScript, seen);
}
if (seen.size === 0) fail("No game modules were found.");
const transport = await loadModule("js/network.js");
if (transport && typeof transport.NetworkRoom !== "function")
  fail("js/network.js must export NetworkRoom.");

if (errors.length) {
  console.error(errors.join("\n\n"));
  process.exitCode = 1;
} else {
  console.log(
    `Checked the site entry point, ${scripts.length} JavaScript files and ${seen.size} game exports.`,
  );
}
