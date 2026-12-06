import { spawnSync } from "node:child_process";
import { access, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as vm from "node:vm";

// Node's parser finds static imports and re-exports without running browser code.
if (!vm.SourceTextModule) {
  const result = spawnSync(process.execPath, [
    "--experimental-vm-modules",
    "--disable-warning=ExperimentalWarning",
    ...process.argv.slice(1),
  ], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const root = path.resolve(process.argv[2] ?? projectRoot);
const errors = [];
const checkedFiles = new Map();
const checkedDependencies = new Set();
const coverTemplate = "./assets/covers/${id}.webp";
const coverIds = new Set();
let usesCoverTemplate = false;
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

function requireFile(relativePath, origin) {
  if (!checkedFiles.has(relativePath)) {
    checkedFiles.set(relativePath, (async () => {
      try {
        if ((await stat(path.join(root, relativePath))).isFile()) return true;
      } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
      }
      const context = origin ? ` (referenced by ${origin})` : "";
      fail(`Required file is missing: ${relativePath}${context}`);
      return false;
    })());
  }
  return checkedFiles.get(relativePath);
}

function attribute(tag, name) {
  const pattern = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  );
  const match = tag.match(pattern);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

function localFile(reference, baseFile) {
  reference = reference.trim();
  if (!reference || reference.includes("${") ||
      /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference)) return null;
  const pathname = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
  if (!pathname) return null;
  const base = pathname.startsWith("/") ? root : path.dirname(path.join(root, baseFile));
  const resolved = path.relative(root, path.resolve(base, pathname.replace(/^\/+/, "")));
  if (resolved.startsWith(`..${path.sep}`) || resolved === "..") {
    fail(`Site asset points outside the project: ${reference}`);
    return null;
  }
  return resolved;
}

const tags = /<(script|link|img|source|audio|video|track|iframe|embed|object|input|use)\b(?:[^'"<>]|'[^']*'|"[^"]*")*>/gi;

function markupAssets(html) {
  const assets = [];
  for (const [tag, element] of html.matchAll(tags)) {
    const name = element.toLowerCase();
    if (["link", "use"].includes(name)) assets.push(attribute(tag, "href"));
    else if (name === "object") assets.push(attribute(tag, "data"));
    else assets.push(attribute(tag, "src"));
    if (name === "video") assets.push(attribute(tag, "poster"));
    if (["img", "source", "link"].includes(name)) {
      const srcset = attribute(tag, name === "link" ? "imagesrcset" : "srcset");
      for (const [, url] of srcset.matchAll(/\s*([^,\s]\S*)(?:\s+[^,]+)?/g)) {
        assets.push(url.replace(/,+$/, ""));
      }
    }
  }
  return assets.filter(Boolean);
}

async function checkReference(reference, origin, baseFile = origin) {
  const relativePath = localFile(reference, baseFile);
  if (!relativePath) return;
  await checkDependency(relativePath, origin);
}

async function checkDependency(relativePath, origin) {
  if (checkedDependencies.has(relativePath)) return;
  checkedDependencies.add(relativePath);
  if (!(await requireFile(relativePath, origin))) return;
  if (/\.(?:js|mjs)$/.test(relativePath)) await checkModuleDependencies(relativePath);
  if (/\.css$/i.test(relativePath)) {
    await checkCss(await readFile(path.join(root, relativePath), "utf8"), relativePath);
  }
}

async function checkCss(css, origin) {
  const content = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const references = [];
  for (const [, double, single, bare] of content.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi)) {
    references.push(double ?? single ?? bare);
  }
  for (const [, double, single] of content.matchAll(/@import\s+(?:"([^"]*)"|'([^']*)')/gi)) {
    references.push(double ?? single);
  }
  await Promise.all(references.map((reference) => checkReference(reference, origin)));
}

async function checkModuleDependencies(relativePath) {
  const source = await readFile(path.join(root, relativePath), "utf8");
  let module;
  try {
    module = new vm.SourceTextModule(source, { identifier: relativePath });
  } catch (error) {
    fail(`${relativePath} failed module syntax validation: ${error.message}`);
    return;
  }
  const imports = module.moduleRequests?.map(({ specifier }) => specifier) ?? module.dependencySpecifiers;
  const literalImports = source.matchAll(/\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*[,)]/g);
  const literalUrls = source.matchAll(/\bnew\s+URL\(\s*(['"])([^'"\n]+)\1\s*,\s*import\.meta\.url\s*\)/g);
  const assetRefs = markupAssets(source);
  if (assetRefs.includes(coverTemplate)) usesCoverTemplate = true;
  for (const [, , id] of source.matchAll(/\bcoverArt\(\s*(['"])([\w-]+)\1/g)) coverIds.add(id);
  const moduleRefs = [...imports, ...Array.from(literalImports, ([, , value]) => value)];
  const localModules = moduleRefs.filter((specifier) => /^(?:\.{1,2}\/|\/)/.test(specifier));
  await Promise.all([
    ...localModules.map((reference) => checkReference(reference, relativePath)),
    ...Array.from(literalUrls, ([, , value]) => checkReference(value, relativePath)),
    ...assetRefs.map((reference) => checkReference(reference, relativePath, "index.html")),
  ]);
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
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    const isScript = /^<script\b/i.test(tag);
    const relativePath = localFile(attribute(tag, isScript ? "src" : "href"), "index.html");
    if (!relativePath) continue;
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
  await Promise.all([
    ...markupAssets(html).map((reference) => checkReference(reference, "index.html")),
    ...Array.from(html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi), ([, css]) => checkCss(css, "index.html")),
  ]);
  return scripts;
}

async function findScripts(directory) {
  const entries = await readdir(path.join(root, directory), {
    withFileTypes: true,
  }).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return [];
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
if (usesCoverTemplate) {
  // Every playable title and any explicitly rendered title needs a cover.
  const ids = new Set([...seen, ...coverIds]);
  await Promise.all(Array.from(ids, (id) =>
    checkReference(coverTemplate.replace("${id}", id), "index.html")));
}
const transport = await loadModule("js/network.js");
if (transport && typeof transport.NetworkRoom !== "function")
  fail("js/network.js must export NetworkRoom.");

if (errors.length) {
  console.error(errors.join("\n\n"));
  process.exitCode = 1;
} else {
  console.log(
    `Checked the site dependency graph, ${scripts.length} JavaScript files and ${seen.size} game exports.`,
  );
}
