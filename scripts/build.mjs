import { cp, mkdir, rm, writeFile } from "node:fs/promises";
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
await writeFile(new URL(".nojekyll", out), "");
console.log(`Built static site at ${fileURLToPath(out)}`);
