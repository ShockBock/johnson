import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { webcrypto } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { merge } from "../android/merge.js";
import { Device } from "../android/device.js";
import { build } from "../tools/build_android.js";
import { add, change, cardOf, newCampaign, read, remove, write } from "../mod_tools/campaign_designer/campaign.js";

globalThis.crypto ??= webcrypto;
const ROOT = new URL("../", import.meta.url).pathname.replace(/%20/g, " "), TOKEN = "github_pat_" + "x".repeat(30), J = "dialogues/joe", script = text => "# DIALOGUE SCRIPT v1\n" + text + "\n";
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
const git = (cwd, args, input) => execFileSync("git", args, { cwd, env: ENV, input, maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "pipe"] }), line = (...a) => git(...a).toString().trim();

/** GitHub's API for one repository, as far as the app uses it, on top of a real one. */
class Hub {
  away = false; calls = []; before = {};
  constructor(folder) { this.folder = folder; }
  fetch = async (url, { method = "GET", headers, body }) => {
    const what = new URL(url).pathname.replace("/repos/me/story/git/", ""), said = body && JSON.parse(body), json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
    if (this.away) throw new TypeError("Failed to fetch");
    this.calls.push(method + " " + what.split("/")[0]);
    if (headers.Authorization !== "Bearer " + TOKEN) return json({}, 401);
    if (!new URL(url).pathname.startsWith("/repos/me/story/")) return json({}, 404);
    const [kind, ref] = what.split("/");
    await this.before[method + " " + kind]?.();
    if (what === "ref/heads/main") return json({ object: { sha: line(this.folder, ["rev-parse", "main"]) } });
    if (method === "PATCH") {
      const now = line(this.folder, ["rev-parse", "main"]);
      try { git(this.folder, ["merge-base", "--is-ancestor", now, said.sha]); } catch { return json({ message: "Update is not a fast forward" }, 422); }
      git(this.folder, ["update-ref", "refs/heads/main", said.sha, now]); return json({ object: { sha: said.sha } });
    }
    if (method === "GET" && kind === "commits") return json({ tree: { sha: line(this.folder, ["rev-parse", ref + "^{tree}"]) } });
    if (method === "GET" && kind === "trees") return json({ truncated: false, tree: git(this.folder, ["ls-tree", "-r", "-t", "-z", ref]).toString().split("\0").filter(Boolean).map(l => { const [about, p] = l.split("\t"), [mode, type, sha] = about.split(" "); return { path: p, mode, type, sha }; }) });
    if (method === "GET" && kind === "blobs") return new Response(git(this.folder, ["cat-file", "blob", ref]));
    if (kind === "blobs") return json({ sha: line(this.folder, ["hash-object", "-w", "--stdin"], Buffer.from(said.content, "base64")) }, 201);
    if (kind === "trees") {
      const index = path.join(this.folder, "index-" + Math.random()), run = (args, input) => execFileSync("git", args, { cwd: this.folder, env: { ...ENV, GIT_INDEX_FILE: index }, input }).toString().trim();
      run(["read-tree", said.base_tree]);
      run(["update-index", "-z", "--index-info"], said.tree.map(e => e.sha ? `${e.mode} ${e.sha}\t${e.path}\0` : `0 ${"0".repeat(40)}\t${e.path}\0`).join(""));
      const sha = run(["write-tree"]); fs.rmSync(index); return json({ sha }, 201);
    }
    return json({ sha: line(this.folder, ["commit-tree", said.tree, ...said.parents.flatMap(p => ["-p", p]), "-m", said.message]) }, 201);
  };
}
function memory() {
  const all = { state: new Map(), blobs: new Map() };
  return { all, get: async (k, key) => structuredClone(all[k].get(key)), has: async (k, key) => all[k].has(key), put: async (k, key, v) => { all[k].set(key, structuredClone(v)); }, delete: async (k, key) => { all[k].delete(key); }, keys: async k => [...all[k].keys()] };
}
const locks = () => { let last = Promise.resolve(); return act => { const now = last.then(act); last = now.catch(() => {}); return now; }; };
const encode = what => { const [kind, ...rest] = what.split("/"); return kind + (rest.length ? "/" + encodeURIComponent(rest.join("/")) : ""); }, bytes = b => typeof b === "string" ? new TextEncoder().encode(b) : b;

function repository(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "johnson-android-")), folder = path.join(tmp, "hub.git"), seed = path.join(tmp, "seed");
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  git(tmp, ["init", "-q", "--bare", "-b", "main", folder]); git(tmp, ["init", "-q", "-b", "main", seed]);
  fs.writeFileSync(path.join(seed, "README.md"), "Mine\n"); fs.writeFileSync(path.join(seed, ".gitignore"), "backup/\n");
  git(seed, ["add", "-A"]); git(seed, ["commit", "-qm", "start"]); git(seed, ["push", "-q", folder, "main"]);
  return { tmp, hub: new Hub(folder) };
}
const phones = [];
after(() => phones.forEach(d => d.stop()));
function phone(hub) {
  const box = memory(), device = new Device(box, locks(), { net: { fetch: hub.fetch }, quiet: 1e6 }); phones.push(device);
  const ask = async (method, what, query, body) => { const r = await device.answer(method, encode(what), query, body == null ? null : bytes(body)); return { ...r, text: typeof r.body === "string" ? r.body : new TextDecoder().decode(r.body) }; };
  const post = async (what, body = "", query = "") => { const r = await ask("POST", what, query, body); return { status: r.status, ...JSON.parse(r.text) }; };
  return {
    box, device, ask, post, get: async what => { const r = await ask("GET", what); return [r.status, r.kind.includes("json") ? JSON.parse(r.text) : r.text]; }, connect: () => post("settings", JSON.stringify({ repo: "https://github.com/me/story", token: TOKEN })),
    load: async what => { const r = await ask("GET", what); return r.status === 200 ? r.text : null; }, save: async (what, text) => assert.equal((await post(what, text, "?replace")).saved, true),
    sync: async () => { await device.now(); return device.status(); }, list: async what => JSON.parse((await ask("GET", what)).text).map(f => f.name).sort()
  };
}
async function desktop(t, tmp, hub) {
  const folder = path.join(tmp, "desktop"), home = path.join(tmp, "home"), settings = path.join(home, "project-johnson");
  git(tmp, ["clone", "-q", hub.folder, folder]); fs.mkdirSync(settings, { recursive: true }); fs.writeFileSync(path.join(settings, "settings.json"), JSON.stringify({ mod_files: folder }));
  const p = spawn("python3", ["-B", ROOT + "serve.py", "--no-open"], { env: { ...ENV, PORT: "0", JOHNSON_MAPS: home, XDG_CONFIG_HOME: home, APPDATA: home } });
  t.after(() => p.kill("SIGKILL"));
  const base = (await new Promise((ok, no) => { p.stdout.once("data", d => ok(String(d))); p.once("exit", () => no(new Error("server ended"))); })).match(/http:\S+\//)[0], at = what => base + "api/" + encode(what);
  const post = async (what, body = "", query = "") => { const r = await fetch(at(what) + query, { method: "POST", body, headers: { Origin: base.slice(0, -1) } }); return { status: r.status, ...await r.json() }; };
  return { folder, post, get: async what => { const r = await fetch(at(what)); return [r.status, (r.headers.get("Content-Type") ?? "").includes("json") ? await r.json() : await r.text()]; }, load: async what => { const r = await fetch(at(what)); return r.ok ? r.text() : null; }, save: async (what, text) => assert.equal((await post(what, text, "?replace")).saved, true), sync: () => post("sync"), list: async what => (await (await fetch(at(what))).json()).map(f => f.name).sort() };
}

test("android: merges exactly as the desktop does", () => {
  let seed = 7;
  const r = n => (seed = (seed * 48271) % 2147483647) % n, clone = structuredClone, words = ["a", "é ☢", "", 3, true, null, ["x", "y"], { image: "p", x: 0.25 }, [], {}];
  const play = c => {
    c = clone(c);
    for (let i = r(5); i >= 0; i--) {
      const k = r(9), card = c.cards.length ? c.cards[r(c.cards.length)] : null;
      if (k < 3 && card) card[["name", "about", "area", "ways"][r(4)]] = r(5) ? words[r(words.length)] : "c" + (1 + r(8));
      else if (k === 3 && card) delete card[["name", "about", "area"][r(3)]];
      else if (k === 4 && card) c.cards.splice(c.cards.indexOf(card), 1);
      else if (k === 5 && card) { c.cards.splice(c.cards.indexOf(card), 1); c.cards.splice(r(c.cards.length + 1), 0, card); }
      else if (k === 6) c.info[["title", "start", "map"][r(3)]] = words[r(3)];
      else { const id = "c" + (1 + r(12)); if (!c.cards.some(x => x.id === id)) c.cards.splice(r(c.cards.length + 1), 0, { id, type: "quest", name: id, area: "c" + (1 + r(8)) }); }
    }
    return c;
  };
  const lines = () => Array.from({ length: r(6) }, () => ["", "# note", "- Idle", "- Hit", "- Späť"][r(5)]).join("\n") + (r(2) ? "\n" : ""), cases = [];
  for (let i = 0; i < 1500; i++) { const b = play({ format: "johnson-campaign", version: 1, info: { title: "T" }, cards: [] }), w = c => JSON.stringify(c, null, 1); cases.push(["campaigns/x.json", r(12) ? w(b) : null, r(15) ? w(play(b)) : r(2) ? null : "damaged", r(15) ? w(play(b)) : null]); }
  for (let i = 0; i < 300; i++) cases.push([r(2) ? "dialogues/CONTEXT.md" : "dialogues/joe.txt", ...[0, 1, 2].map(() => r(6) ? lines() : null)]);
  const python = `import sys, json; sys.path.insert(0, ${JSON.stringify(ROOT)}); import sync
e = lambda s: None if s is None else s.encode()
def go(p, b, o, t):
    d, c = sync.merge(p, e(b), e(o), e(t))
    return [None if d is None else d.decode(), c]
json.dump([go(*c) for c in json.load(sys.stdin)], sys.stdout)`;
  const theirs = JSON.parse(execFileSync("python3", ["-B", "-c", python], { input: JSON.stringify(cases), maxBuffer: 1 << 28 }));
  let clashes = 0;
  cases.forEach(([p, ...all], i) => { const [data, clash] = merge(p, ...all.map(x => x == null ? null : bytes(x))); clashes += clash; assert.deepEqual([data && new TextDecoder().decode(data), clash], theirs[i], JSON.stringify(cases[i])); });
  assert.ok(clashes > 100 && clashes < 1500, "of both kinds: " + clashes);
});

test("android: answers the editors just as the desktop's server does", async t => {
  const { tmp, hub } = repository(t), pc = await desktop(t, tmp, hub), a = phone(hub);
  await a.connect();
  const png = Buffer.from("89504e470d0a1a0a00", "hex"), c = JSON.stringify({ format: "johnson-campaign", a: 1 }), s = script("☢");
  const steps = [
    ["campaigns"], ["campaigns/My tale", c], ["campaigns/my TALE", c], ["campaigns/my TALE", c, "?replace"], ["campaigns"], ["campaigns/MY tale"], ["campaigns/none"], ["campaigns/x", "[]"], ["campaigns/x", "nonsense"], ["campaigns/../x", c], ["campaigns/nul", c],
    ["campaign_images", png], ["campaign_images", "text"], ["campaign_images/none.png"], ["campaign_backups/My tale", c, "?replace"], ["maps"], ["dialogue_folders"], ["dialogues"],
    ["dialogues/Joe", s], ["dialogues/joe", s], ["dialogues/x", "Dear diary"], ["dialogues/x", Buffer.concat([Buffer.from(s), Buffer.from([255])])], ["dialogues/Joe"], ["dialogues/none"], ["dialogues/../x"], ["dialogue_context/CONTEXT"], ["dialogue_context/CONTEXT", "- One\n", "?replace"], ["dialogue_context/CONTEXT"],
    ["dialogue_folders/Vault 30", "x"], ["dialogue_folders/vault 30", "x"], ["dialogue_folders/Vault 30/Lower", "x"], ["dialogue_folders/a..b", "x"], ["dialogue_folders"], ["dialogues/Joe", "vault 30/Joe", "?move"], ["dialogues/Joe", s], ["dialogues/Joe", "Vault 30/joe", "?move"], ["dialogues/Joe", "Nowhere/Joe", "?move"], ["dialogues/none", "x", "?move"],
    ["dialogues/VAULT 30/lower/Ann", s], ["dialogues"], ["dialogue_folders/Vault 30/Lower", "Upper", "?move"], ["dialogue_folders/Upper", "Vault 30", "?move"], ["dialogue_folders/Vault 30", "Vault 30/In", "?move"], ["dialogue_folders/Vault 30", "vault 30", "?move"], ["dialogue_folders/vault 30", "x", "?remove"], ["dialogue_folders/Upper", "Nowhere/Upper", "?move"],
    ["dialogues/Upper/Ann", "Ann", "?move"], ["dialogue_folders"], ["dialogue_folders/Upper", "x", "?remove"], ["dialogue_folders/Upper", "x", "?remove"], ["dialogue_folders"], ["dialogues"], ["dialogues/Ann", "x", "?what"], ["nonsense/x", "x"]
  ];
  const plain = v => v?.problem ? "a problem" : Array.isArray(v) && v.every(x => x?.name) ? v.map(x => x.name).sort() : Array.isArray(v) ? [...v].sort() : v;
  for (const [what, body, query] of steps) {
    if (what === "nonsense/x") { assert.equal((await a.post(what, body)).status, 404); continue; }
    const [mine, theirs] = await Promise.all([a, pc].map(async d => body == null ? (([status, v]) => [status, plain(v)])(await d.get(what)) : d.post(what, body, query).then(({ status, saved, problem }) => [status, saved, !!problem])));
    assert.deepEqual(mine, theirs, [what, query].join(" "));
  }
});

test("android: a phone, a tablet and the desktop work on one campaign", async t => {
  const { tmp, hub } = repository(t), pc = await desktop(t, tmp, hub), a = phone(hub), b = phone(hub), C = "campaigns/Test", png = Buffer.from("89504e470d0a1a0a0102", "hex");
  assert.match((await a.post("settings", JSON.stringify({ repo: "me/story", token: "y".repeat(30) }))).problem, /wrong or has expired/); assert.equal((await a.get("settings"))[1].repo, null);
  assert.match((await a.post("settings", JSON.stringify({ repo: "me/other", token: TOKEN }))).problem, /Not found/);
  for (const d of [a, b]) assert.equal((await d.connect()).state, "synced");
  let s = newCampaign("Test"), town, joe;
  [s, town] = add(s, "area", { name: "Town" }); [s, joe] = add(s, "character", { name: "Joe", area: town, about: "é ☢" });
  await a.save(C, write(s)); const picture = (await a.post("campaign_images", png)).saved; assert.equal((await a.device.status()).unsent, 2); assert.equal((await a.sync()).unsent, 0); await pc.sync(); await b.sync();
  for (const d of [pc, b]) assert.equal(await d.load(C), write(s), "byte for byte");
  assert.deepEqual((await b.ask("GET", "campaign_images/" + picture)).body, new Uint8Array(png)); assert.ok(fs.readFileSync(path.join(pc.folder, "campaigns/images", picture)).equals(png));
  assert.equal(line(hub.folder, ["show", "main:README.md"]), "Mine", "the rest of the repository stays");
  // All three have it open, and change something
  const state = async d => read(JSON.parse(await d.load(C))).state, all = [await state(a), await state(b), await state(pc)], mine = [change(all[0], joe, ["name"], "Joseph"), change(all[1], joe, ["about"], "A miner"), change(all[2], town, ["name"], "Big Town")];
  await a.save(C, write(mine[0])); await b.save(C, write(mine[1])); await pc.save(C, write(mine[2]));
  await a.sync(); await pc.sync(); const now = await b.sync(); await a.sync(); await pc.sync();
  assert.deepEqual([now.state, now.stale, now.conflicts], ["synced", [C + ".json"], []]);
  // The open editor goes on with what it has
  await b.save(C, write(change(mine[1], joe, ["about"], "An old miner"))); await b.sync(); await a.sync(); await pc.sync();
  const end = await state(b); assert.deepEqual([cardOf(end, joe).name, cardOf(end, joe).about, cardOf(end, town).name], ["Joseph", "An old miner", "Big Town"]);
  for (const d of [a, pc]) assert.equal(await d.load(C), await b.load(C));
  // The same field in two places
  await a.save(C, write(change(await state(a), joe, ["name"], "Al"))); await b.save(C, write(change(await state(b), joe, ["name"], "Bob"))); await a.sync();
  assert.equal((await b.sync()).conflicts.length, 1); assert.equal(cardOf(await state(b), joe).name, "Bob");
  await pc.sync(); await a.sync();
  assert.deepEqual(await pc.list("campaigns"), await b.list("campaigns")); assert.equal((await a.list("campaigns")).length, 2);
  // Deleted here, changed there
  await a.save(C, write(remove(await state(a), town))); await b.save(C, write(change(await state(b), joe, ["about"], "Back"))); await a.sync(); await b.sync(); await a.sync();
  assert.deepEqual([cardOf(await state(a), joe).about, cardOf(await state(a), town).name], ["Back", "Big Town"]);
});

test("android: saves while syncing, races and lost connections lose nothing", async t => {
  const { hub } = repository(t), a = phone(hub), b = phone(hub);
  await a.connect(); await b.connect();
  await a.save(J, script("one")); hub.before["POST commits"] = async () => { hub.before = {}; await a.save(J, script("two")); };   // typed on while it is being sent
  await a.sync(); assert.equal(await a.load(J), script("two")); assert.equal((await a.device.status()).unsent, 1); await a.sync(); await b.sync(); assert.equal(await b.load(J), script("two"));
  // Another device gets in between
  await a.save("dialogues/ann", script("ann")); await b.save("dialogues/bob", script("bob"));
  hub.before["PATCH refs"] = async () => { hub.before = {}; await b.sync(); };
  assert.equal((await a.sync()).state, "synced"); await b.sync();
  for (const d of [a, b]) assert.deepEqual(await d.list("dialogues"), ["ann", "bob", "joe"]);
  // No connection, and one that ends just as the work was done
  hub.away = true; await a.save(J, script("alone"));
  let now = await a.sync(); assert.deepEqual([now.state, now.unsent], ["offline", 1]); assert.equal(await a.load(J), script("alone"));
  hub.away = false; const real = hub.fetch; hub.fetch = null;
  const c = new Device(a.box, locks(), { net: { fetch: async (u, o) => { const r = await real(u, o); if (o.method === "PATCH") throw new TypeError("lost"); return r; } } });   // the app was ended and started again
  await c.now(); assert.equal((await c.status()).state, "offline"); hub.fetch = real;
  now = await a.sync(); assert.deepEqual([now.state, now.unsent, now.conflicts], ["synced", 0, []]); await b.sync(); assert.equal(await b.load(J), script("alone"));
  // Both change a dialogue: both are kept. Moving one is no change to it
  await a.post("dialogue_folders/Vault", "x"); await a.post(J, "Vault/joe", "?move"); await a.sync(); await b.sync(); assert.ok((await b.list("dialogues")).includes("Vault/joe"));
  await a.save("dialogues/Vault/joe", script("a's")); await b.load("dialogues/Vault/joe"); await b.save("dialogues/Vault/joe", script("b's")); await b.sync(); now = await a.sync();
  assert.equal(now.conflicts.length, 1); assert.equal(await a.load("dialogues/Vault/" + now.conflicts[0].slice(0, -4)), script("b's"));
  assert.ok(a.box.all.blobs.size < 12, "old versions are cleared away");
  // Signing out
  await a.post("forget"); assert.deepEqual([a.box.all.state.size, a.box.all.blobs.size, (await a.device.status()).linked], [0, 0, false]);
});

test("android: a save is sent by itself when it has been quiet for a while", async t => {
  const { hub } = repository(t), a = phone(hub), d = new Device(a.box, locks(), { net: { fetch: hub.fetch }, quiet: 60 });
  await a.connect(); hub.calls = [];
  for (let i = 0; i < 4; i++) { await d.answer("POST", encode(J), "?replace", bytes(script("v" + i))); await new Promise(ok => setTimeout(ok, 15)); }
  await d.busy;
  assert.equal(line(hub.folder, ["show", "main:dialogues/joe.txt"]), script("v3").trim()); assert.equal(hub.calls.filter(c => c === "PATCH refs").length, 1);
});

test("android: the build has every file the app needs, and none of anyone's own", async t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "johnson-site-")); t.after(() => fs.rmSync(out, { recursive: true }));
  const files = build(out), sw = fs.readFileSync(path.join(out, "android/sw.js"), "utf8");
  for (const f of ["android/index.html", "android/icon-512.png", "style.css", "fonts/gothic_condensed.TTF", "data/names/surnames.txt", "mod_tools/sync.js", "mod_tools/flowchat/flowchat.css", "mod_tools/campaign_designer/designer.js"]) assert.ok(files.includes(f), f);
  assert.match(sw, /VERSION = "[0-9a-f]{12}", FILES = \["android/);
  // The editors load from there alone, with all that they read as they start
  fs.writeFileSync(path.join(out, "package.json"), '{"type":"module"}'); globalThis.navigator ??= {}; globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }) };
  for (const f of ["mod_tools/campaign_designer/designer.js", "mod_tools/flowchat/flowchat.js"]) await import(pathToFileURL(path.join(out, f)).href);
  const all = fs.readdirSync(out, { recursive: true }).map(f => String(f).replace(/\\/g, "/")); assert.ok(!all.some(f => /dialogues\/|campaigns\/|\.py$/.test(f) || f.endsWith('.txt') && !f.startsWith('data/names/')), "nothing private");
});
