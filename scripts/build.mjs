import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url),
  out = new URL("../dist/", import.meta.url);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const file of [
  "index.html",
  "style.css",
  "assets",
  "js",
  "games",
  "vendor",
  "docs",
])
  await cp(new URL(file, root), new URL(file, out), { recursive: true });

// Only a public Worker URL is injected. Secrets never enter the static build.
if (process.env.GACHAPAN_TURN_URL) {
  const endpoint = new URL(process.env.GACHAPAN_TURN_URL);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
    throw new Error("GACHAPAN_TURN_URL must be an HTTPS credential endpoint without secrets or query parameters.");
  await writeFile(new URL("js/network-config.js", out),
    `export const TURN_CREDENTIALS_URL = ${JSON.stringify(endpoint.href)};\n`);
}

// Version the entire module graph together so a new entry point cannot reuse
// a cached dependency from an older deployment on GitHub Pages.
async function sources(directory, prefix = "") {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = prefix + entry.name;
    if (entry.isDirectory())
      files.push(...await sources(new URL(entry.name + "/", directory), name + "/"));
    else if (/\.(?:html|css|m?js)$/.test(name)) files.push(name);
  }
  return files;
}
const files = await sources(out);
const contents = new Map();
const hash = createHash("sha256");
for (const file of files.sort()) {
  const content = await readFile(new URL(file, out), "utf8");
  contents.set(file, content);
  hash.update(file + "\0" + content + "\0");
}
const version = hash.digest("hex").slice(0, 16);
for (const [file, content] of contents) {
  let versioned = content;
  if (/\.m?js$/.test(file) && !file.startsWith("vendor/"))
    versioned = content.replace(
      /(["'])(\.{1,2}\/[^"'\s?#]+\.m?js)\1/g,
      (_, quote, url) => `${quote}${url}?v=${version}${quote}`,
    );
  if (/\.html$/.test(file))
    versioned = content.replace(
      /((?:src|href)\s*=\s*)(["'])(\.{1,2}\/[^"'\s?#]+\.(?:css|m?js))\2/g,
      (_, attr, quote, url) => `${attr}${quote}${url}?v=${version}${quote}`,
    );
  if (versioned !== content) await writeFile(new URL(file, out), versioned);
}
await writeFile(new URL(".nojekyll", out), "");
console.log(`Built static site at ${fileURLToPath(out)}`);
