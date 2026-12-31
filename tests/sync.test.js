import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { add, change, cardOf, newCampaign, read, remove, write } from "../mod_tools/campaign_designer/campaign.js";

const SERVE = new URL("../serve.py", import.meta.url).pathname.replace(/%20/g, " "), C = "campaigns/Test", D = "dialogues/joe", script = text => "# DIALOGUE SCRIPT v1\n" + text + "\n";
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** Two devices with a server each, and the repository they share. */
async function devices(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "johnson-sync-")), hub = path.join(tmp, "hub.git"), running = [];
  t.after(() => { for (const p of running) p.kill("SIGKILL"); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  git(tmp, "init", "-q", "--bare", "-b", "main", hub);
  git(tmp, "clone", "-q", hub, "seed");
  fs.writeFileSync(path.join(tmp, "seed", ".gitignore"), "backup/\n");
  git(path.join(tmp, "seed"), "checkout", "-q", "-B", "main"); git(path.join(tmp, "seed"), "add", "-A"); git(path.join(tmp, "seed"), "commit", "-qm", "start"); git(path.join(tmp, "seed"), "push", "-q", "origin", "main");
  const device = async name => {
    const folder = path.join(tmp, name), home = path.join(tmp, name + "-home"), settings = path.join(home, "project-johnson");
    git(tmp, "clone", "-q", hub, name);
    fs.mkdirSync(settings, { recursive: true }); fs.writeFileSync(path.join(settings, "settings.json"), JSON.stringify({ mod_files: folder }));
    const p = spawn("python3", ["-B", SERVE, "--no-open"], { env: { ...ENV, PORT: "0", JOHNSON_MAPS: home, XDG_CONFIG_HOME: home, APPDATA: home } });
    running.push(p);
    const base = (await new Promise((ok, no) => { p.stdout.once("data", d => ok(String(d))); p.once("exit", () => no(new Error("server ended"))); })).match(/http:\S+\//)[0], Origin = base.slice(0, -1);
    const at = what => base + "api/" + what.split("/").map((x, i, all) => i ? "" : x + (all.length > 1 ? "/" + encodeURIComponent(all.slice(1).join("/")) : "")).join("");
    const post = async (what, body = "", query = "") => (await fetch(at(what) + query, { method: "POST", body, headers: { Origin } })).json();
    return {
      folder, p, base, Origin, post, status: async () => (await fetch(at("sync"))).json(), sync: () => post("sync"),
      load: async what => { const r = await fetch(at(what)); return r.ok ? r.text() : null; },
      save: async (what, text) => assert.equal((await post(what, text, "?replace")).saved, true),
      list: async what => (await (await fetch(at(what))).json()).map(f => f.name).sort()
    };
  };
  return { hub, tmp, pair: await Promise.all([device("a"), device("b")]) };
}
const opened = async d => read(JSON.parse(await d.load(C))).state;

test("sync: two devices work on one campaign, and an open editor never undoes what came in", async t => {
  const { pair: [a, b] } = await devices(t);
  let s = newCampaign("Test"), town, joe, gone;
  [s, town] = add(s, "area", { name: "Town" }); [s, joe] = add(s, "character", { name: "Joe", area: town }); [s, gone] = add(s, "faction", { name: "Gone" });
  await a.save(C, write(s)); assert.equal((await a.sync()).state, "synced"); await b.sync();
  assert.equal(await b.load(C), write(s), "byte for byte");
  let ours = await opened(a), theirs = await opened(b), mine, yours;
  // Both change the same card in different fields, and each adds one; one deletes a card
  ours = change(ours, joe, ["about"], "A farmer"); [ours, mine] = add(ours, "faction", { name: "Mine" });
  theirs = change(theirs, joe, ["name"], "Joseph"); [theirs, yours] = add(theirs, "faction", { name: "Yours" }); theirs = remove(theirs, gone);
  assert.notEqual(mine, yours);
  await b.save(C, write(theirs)); await b.sync(); await a.save(C, write(ours));
  let now = await a.sync();
  assert.deepEqual([now.state, now.stale, now.conflicts], ["synced", [C + ".json"], []]);
  // The editor on a doesn't know yet, and goes on saving what it has
  ours = change(ours, town, ["name"], "Big Town"); await a.save(C, write(ours));
  ours = change(ours, town, ["name"], "Bigger Town"); await a.save(C, write(ours)); await a.sync(); await b.sync();
  assert.equal(await b.load(C), await a.load(C));
  const both = await opened(a);
  assert.deepEqual([cardOf(both, joe).name, cardOf(both, joe).about, cardOf(both, town).name, cardOf(both, mine).name, cardOf(both, yours).name, cardOf(both, gone)], ["Joseph", "A farmer", "Bigger Town", "Mine", "Yours", undefined]);
  assert.deepEqual((await a.status()).stale, [], "read anew");
  assert.deepEqual(await a.list("campaigns"), ["Test"]);
  // One deletes an area, the other works on someone in it: both stay
  await b.save(C, write(remove(await opened(b), town))); await a.save(C, write(change(await opened(a), joe, ["about"], "A miner")));
  await b.sync(); await a.sync();
  const back = await opened(a);
  assert.deepEqual([cardOf(back, joe).about, cardOf(back, town).name], ["A miner", "Bigger Town"]);
  // The same field: this device's stays, and the other version is kept whole
  await b.sync();
  await b.save(C, write(change(await opened(b), joe, ["name"], "Bob"))); await a.save(C, write(change(await opened(a), joe, ["name"], "Al")));
  await b.sync(); now = await a.sync();
  assert.equal(cardOf(await opened(a), joe).name, "Al"); assert.equal(now.conflicts.length, 1);
  const other = (await a.list("campaigns")).find(n => /^Test conflict \d{8}-\d{6}$/.test(n));
  assert.equal(cardOf(read(JSON.parse(await a.load("campaigns/" + other))).state, joe).name, "Bob");
  await b.sync(); assert.deepEqual(await b.list("campaigns"), await a.list("campaigns"));
  assert.equal(git(a.folder, "status", "--porcelain"), "");
});

test("sync: dialogues, their folders and the universal context", async t => {
  const { pair: [a, b] } = await devices(t);
  await a.save(D, script("one")); await a.save("dialogue_context/CONTEXT", "# One per line\n\n- Idle\n- Hit\n"); await a.sync(); await b.sync();
  assert.equal(await b.load(D), script("one"));
  // Moved here, and the open editor saves under the new path without a false conflict
  await a.load(D); assert.equal((await a.post("dialogue_folders/Vault 30", "x")).saved, true); assert.equal((await a.post(D, "Vault 30/joe", "?move")).saved, true);
  await a.save("dialogues/Vault 30/joe", script("two")); await a.sync(); await b.sync();
  assert.deepEqual(await b.list("dialogues"), ["Vault 30/joe"]);
  // Both changed: both are kept
  const J = "dialogues/Vault 30/joe";
  await a.load(J); await b.load(J);
  await b.save(J, script("theirs")); await b.sync(); await a.save(J, script("ours")); await a.sync(); await b.sync();
  assert.equal(await a.load(J), script("ours"));
  const copy = (await b.list("dialogues")).find(n => n.includes(" conflict ")); assert.equal(await b.load("dialogues/" + copy), script("theirs"));
  // What came in while the editor was open
  await a.load(J); await b.load(J); await b.save(J, script("newer")); await b.sync(); await a.sync();
  assert.deepEqual((await a.status()).stale, [J + ".txt"]);
  await a.save(J, script("older editor"));
  assert.equal((await a.list("dialogues")).filter(n => n.includes(" conflict ")).length, 2);
  await a.save(J, script("older editor 2")); assert.equal((await a.list("dialogues")).filter(n => n.includes(" conflict ")).length, 2, "only once");
  // Lists are joined
  const K = "dialogue_context/CONTEXT";
  await a.load(K); await b.load(K); await a.save(K, "# One per line\n\n- Idle\n- Hit\n- Ours\n"); await b.save(K, "# One per line\n\n- Idle\n- Theirs\n");
  await b.sync(); await a.sync();
  assert.deepEqual((await a.load(K)).split("\n").filter(l => l.startsWith("-")), ["- Idle", "- Ours", "- Theirs"]);
});

test("sync: without a connection work goes on, and leaving the game sends what is left", async t => {
  const { hub, pair: [a, b] } = await devices(t);
  await a.sync(); await b.sync();
  fs.renameSync(hub, hub + "x");
  await a.save(D, script("alone"));
  const now = await a.sync(); assert.equal(now.state, "failed"); assert.ok(now.problem);
  assert.equal(await a.load(D), script("alone")); assert.equal(git(a.folder, "status", "--porcelain"), "", "kept in its own history");
  fs.renameSync(hub + "x", hub);
  await a.save(D, script("last")); const ended = new Promise(ok => a.p.once("exit", ok));
  await fetch(a.base + "quit", { method: "POST", headers: { Origin: a.Origin } }); await ended;
  await b.sync(); assert.equal(await b.load(D), script("last"));
});
