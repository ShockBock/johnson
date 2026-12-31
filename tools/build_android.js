// Puts together the Android app as a website: node tools/build_android.js <folder>. Takes only the files it needs, follows their imports to find them, and lists them for the service worker.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url)), WORKER = "android/sw.js";
// Names and lists of tiles are read by paths made as the program runs, so they can't be found by looking
const START = ["android/index.html", "android/app.js", "android/manifest.webmanifest", ...["female_forenames", "male_forenames", "surnames"].map(f => `data/names/${f}.txt`),
  ...fs.readdirSync(path.join(ROOT, "assets")).map(d => `assets/${d}/${d}.json`).filter(f => fs.existsSync(path.join(ROOT, f)))];
const FIND = { ".js": [/\bfrom\s*"(\.[^"]+)"/g, /\bimport\s*\(?\s*"(\.[^"]+)"/g, /new URL\("([^"]+\.(?:css|js))", import\.meta\.url\)/g], ".css": [/url\("?([^"):]+)"?\)/g], ".html": [/(?:href|src)="([^":]+)"/g], ".webmanifest": [/"src": "([^"]+)"/g] };

/** All files that these lead to, themselves included, as paths from the root. */
export function needed(start) {
  const found = new Set(), todo = [...start];
  for (let file; (file = todo.pop());) {
    if (found.has(file)) continue;
    found.add(file);
    const rules = FIND[path.posix.extname(file)];
    if (rules) { const text = fs.readFileSync(path.join(ROOT, file), "utf8"); for (const r of rules) for (const [, to] of text.matchAll(r)) todo.push(path.posix.join(path.posix.dirname(file), to)); }
  }
  return [...found].sort();
}

export function build(out) {
  const files = needed(START), worker = needed([WORKER]), hash = createHash("sha256");
  for (const f of new Set([...files, ...worker])) hash.update(f + "\0").update(fs.readFileSync(path.join(ROOT, f)));
  const put = (f, data) => { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), data); };
  for (const f of [...files, ...worker, "LICENSE", "ATTRIBUTIONS.md"]) put(f, fs.readFileSync(path.join(ROOT, f)));
  const old = 'const VERSION = "dev", FILES = [];', sw = fs.readFileSync(path.join(ROOT, WORKER), "utf8");
  if (!sw.includes(old)) throw new Error("sw.js has no place for the list of files");
  put(WORKER, sw.replace(old, `const VERSION = "${hash.digest("hex").slice(0, 12)}", FILES = ${JSON.stringify(files)};`));
  put("index.html", '<!DOCTYPE html>\n<html lang="en">\n<meta charset="utf-8">\n<title>Johnson Tools</title>\n<meta http-equiv="refresh" content="0; url=android/">\n<a href="android/">Johnson Tools</a>\n</html>\n');
  return files;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { console.error("node tools/build_android.js <folder>"); process.exit(1); }
  const files = build(path.resolve(process.argv[2]));
  console.log(`${files.length} files, ${Math.round(files.reduce((n, f) => n + fs.statSync(path.join(ROOT, f)).size, 0) / 1024)} KB`);
}
