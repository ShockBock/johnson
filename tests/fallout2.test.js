import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { deflateSync } from "node:zlib";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { decodeAcm } from "../engine/acm.js";
import { WEAPONS, UNARMED } from "../game/weapons.js";

/** An ACM file with one band: each value is a plain 4-bit number times 100. */
function acm(values) {
  const bits = [], push = (v, n) => { for (let i = 0; i < n; i++) bits.push(v >> i & 1); };
  push(4, 4); push(100, 16); push(4, 5);
  for (const v of values) push(v + 8, 4);
  const b = Buffer.alloc(14 + Math.ceil(bits.length / 8));
  b.writeUInt32LE(0x01032897, 0); b.writeUInt32LE(values.length, 4); b.writeUInt16LE(1, 8); b.writeUInt16LE(22050, 10); b.writeUInt16LE(values.length << 4, 12);
  bits.forEach((v, i) => { b[14 + (i >> 3)] |= v << (i & 7); });
  return b;
}

/** A .dat archive of {name: contents}. */
function dat(files) {
  const data = [], tree = [];
  let at = 0;
  Object.entries(files).forEach(([name, body], i) => {
    const packed = i % 2 ? deflateSync(body) : body, e = Buffer.alloc(17 + name.length);
    e.writeUInt32LE(name.length, 0); e.write(name, 4, "latin1"); e[4 + name.length] = i % 2;
    e.writeUInt32LE(body.length, 5 + name.length); e.writeUInt32LE(packed.length, 9 + name.length); e.writeUInt32LE(at, 13 + name.length);
    tree.push(e); data.push(packed); at += packed.length;
  });
  const count = Buffer.alloc(4), end = Buffer.alloc(8), dir = Buffer.concat([count, ...tree]);
  count.writeUInt32LE(tree.length); dir.writeUInt32LE(tree.length, 0);
  end.writeUInt32LE(dir.length, 0); end.writeUInt32LE(at + dir.length + 8, 4);
  return Buffer.concat([...data, dir, end]);
}

test("ACM sounds decode", () => {
  const values = [0, 1, -1, 7, -8, 3, 0, 2], { samples, rate } = decodeAcm(acm(values));
  assert.equal(rate, 22050);
  assert.deepEqual([...samples], values.map(v => v * 100));
  assert.throws(() => decodeAcm(new Uint8Array(20)));
  assert.equal(decodeAcm(acm(values).subarray(0, 15)).samples.length, 8, "a cut-off file still ends");
});

test("every weapon but bare hands has a sound letter", () => {
  for (const w of WEAPONS) assert.ok(w === UNARMED ? !w.sound : /^[0-9A-Z#]$/.test(w.sound), w.name);
});

test("the server links a Fallout 2 folder, reads its sounds and minds who asks", async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "johnson-")), game = path.join(tmp, "Games", "Fallout 2"), other = path.join(tmp, "Games", "Other");
  fs.mkdirSync(path.join(game, "DATA", "Sound", "SFX"), { recursive: true }); fs.mkdirSync(other);
  const click = acm([1, 2, 3, 4]), beep = acm([4, 3, 2, 1]);
  fs.writeFileSync(path.join(game, "MASTER.DAT"), dat({ "sound\\sfx\\IB1P1XX1.ACM": click, "maps\\artemple.map": Buffer.from("x"), "sound\\sfx\\wr#1xxx1.acm": beep, "sound\\sfx\\monitor.acm": click }));
  fs.writeFileSync(path.join(game, "critter.dat"), "");
  fs.writeFileSync(path.join(game, "DATA", "Sound", "SFX", "Monitor.acm"), beep);
  for (const [place, what] of [["sound", click], ["DATA/Sound", beep]]) { fs.mkdirSync(path.join(game, place, "Music"), { recursive: true }); fs.writeFileSync(path.join(game, place, "Music", "07Desert.ACM"), what); }
  fs.writeFileSync(path.join(game, "sound", "Music", "10labone.acm"), click); fs.writeFileSync(path.join(game, "sound", "Music", "notes.txt"), "no");
  fs.writeFileSync(path.join(other, "master.dat"), "not an archive"); fs.writeFileSync(path.join(other, "critter.dat"), "");

  const start = async () => {
    const p = spawn("python3", ["-B", new URL("../serve.py", import.meta.url).pathname.replace(/%20/g, " "), "--no-open"], { env: { ...process.env, PORT: "0", XDG_CONFIG_HOME: path.join(tmp, "config"), APPDATA: path.join(tmp, "config") } });
    const line = await new Promise((ok, no) => { p.stdout.once("data", d => ok(String(d))); p.once("exit", () => no(new Error("server ended"))); });
    return { p, base: /http:\S+\//.exec(line)[0] };
  };
  let { p, base } = await start();
  t.after(() => { p.kill(); fs.rmSync(tmp, { recursive: true }); });
  const get = async u => { const r = await fetch(base + "api/" + u); return { code: r.status, body: r.headers.get("content-type").includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) }; };
  const link = (to, origin = base.slice(0, -1)) => fetch(base + "api/fallout2", { method: "POST", headers: { Origin: origin }, body: JSON.stringify({ path: to }) });

  assert.deepEqual((await get("fallout2")).body, { linked: false, path: null, problem: null, old: false });
  assert.deepEqual((await get("sounds")).body, []);
  assert.deepEqual((await get("music")).body, []);
  const seen = (await get("folders?path=" + encodeURIComponent(path.join(tmp, "Games")))).body;
  assert.deepEqual(seen.folders.map(f => [f.name, f.game]), [["Fallout 2", true], ["Other", true]]);
  assert.equal(seen.up, tmp);
  assert.equal((await get("folders?path=" + encodeURIComponent(tmp + "/nowhere"))).code, 400);

  assert.equal((await link(other)).status, 400);
  assert.equal((await link(tmp)).status, 400);
  assert.equal((await link(game, "http://evil.example")).status, 403);
  assert.equal((await (await link(game)).json()).linked, true);
  assert.deepEqual((await get("sounds")).body, ["ib1p1xx1", "monitor", "wr#1xxx1"]);
  assert.deepEqual((await get("sounds/ib1p1xx1")).body, click);
  assert.deepEqual((await get("sounds/wr%231xxx1")).body, beep, "zlib-packed, with an odd name");
  assert.deepEqual((await get("sounds/monitor")).body, beep, "loose files win over the archive");
  assert.deepEqual((await get("music")).body, ["07desert", "10labone"]);
  assert.deepEqual((await get("music/10labone")).body, click);
  assert.deepEqual((await get("music/07desert")).body, beep, "a patch's music wins");
  for (const n of ["monitor", "notes", "..%2F..%2Fmaster"]) assert.equal((await fetch(base + "api/music/" + n)).status, 404);
  assert.equal((await fetch(base + "api/sounds/..%2F..%2Fsettings")).status, 404);

  const asked = headers => new Promise(ok => http.get(base + "api/folders", { headers }, r => { r.resume(); ok(r.statusCode); }));
  assert.equal(await asked({}), 200);
  assert.equal(await asked({ Host: "evil.example" }), 403, "a site whose name points here");
  assert.equal(await asked({ "Sec-Fetch-Site": "cross-site" }), 403);

  const gone = new Promise(ok => p.once("exit", ok));
  await fetch(base + "quit", { method: "POST", headers: { Origin: base.slice(0, -1) } });
  await gone;
  ({ p, base } = await start());
  assert.equal((await get("fallout2")).body.linked, true, "remembered");
  fs.renameSync(game, game + " moved");
  const lost = (await get("fallout2")).body;
  assert.ok(!lost.linked && /gone/.test(lost.problem));
});

test("the server saves, lists and reads maps, minds their names, and never writes over one unasked", async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "johnson-")), made = path.join(tmp, "mod_tools", "map_editor"), folder = path.join(made, "maps", "user"), official = path.join(made, "maps", "official");
  const p = spawn("python3", ["-B", new URL("../serve.py", import.meta.url).pathname.replace(/%20/g, " "), "--no-open"], { env: { ...process.env, PORT: "0", JOHNSON_MAPS: tmp, XDG_CONFIG_HOME: tmp, APPDATA: tmp } });
  t.after(() => { p.kill(); fs.rmSync(tmp, { recursive: true }); });
  const base = (await new Promise((ok, no) => { p.stdout.once("data", d => ok(String(d))); p.once("exit", () => no(new Error("server ended"))); })).match(/http:\S+\//)[0], Origin = base.slice(0, -1);
  const get = async at => { const r = await fetch(base + "api/maps" + at); return [r.status, await r.json()]; }, body = more => JSON.stringify({ format: "johnson-map", ...more });
  const post = async (name, data, origin = Origin) => { const r = await fetch(base + "api/maps/" + name, { method: "POST", body: data, headers: origin ? { Origin: origin } : {} }); return [r.status, r.status === 403 ? null : await r.json()]; };
  assert.deepEqual(await get(""), [200, []]);
  assert.deepEqual(await post("My%20town", body({ a: 1 })), [200, { saved: true }]);
  assert.deepEqual(await post("my%20TOWN", body({ a: 2 })), [200, { saved: false }]);
  assert.equal((await get("/My%20town"))[1].a, 1);
  assert.deepEqual(await post("My%20town?replace", body({ a: 3 })), [200, { saved: true }]);
  assert.equal((await get("/My%20town"))[1].a, 3);
  assert.deepEqual((await get(""))[1].map(m => m.name), ["My town"]);
  for (const bad of ["..%2F..%2Fx", "a%2Fb", ".x", "nul", "x.json", "%20", "a%00", "é", "x".repeat(70)]) { assert.equal((await post(bad, body()))[0], 400, bad); assert.equal((await get("/" + bad))[0], 404, bad); }
  for (const bad of ["nonsense", "[]", "{}", "3"]) assert.equal((await post("x", bad))[0], 400, bad);
  for (const origin of [null, "http://example.com"]) assert.equal((await post("y", body(), origin))[0], 403);
  assert.deepEqual(fs.readdirSync(folder), ["My town.json"]);
  // Those that come with the game are never written to
  fs.mkdirSync(official, { recursive: true }); fs.writeFileSync(path.join(official, "Shady Sands.json"), body({ a: 7 }));
  assert.deepEqual((await get(""))[1].map(m => [m.name, m.official]).sort(), [["My town", false], ["Shady Sands", true]]);
  assert.equal((await get("/shady%20sands"))[1].a, 7);
  assert.deepEqual(await post("Shady%20Sands", body({ a: 8 })), [200, { saved: false }]);
  assert.deepEqual(await post("Shady%20Sands?replace", body({ a: 8 })), [200, { saved: true }]);
  assert.equal((await get("/Shady%20Sands"))[1].a, 8); assert.equal(JSON.parse(fs.readFileSync(path.join(official, "Shady Sands.json"))).a, 7);
  assert.deepEqual((await get(""))[1].map(m => m.official), [false, false]);
  // Dialogues are plain text, and the universal context lies beside them
  const talks = path.join(tmp, "mod_tools", "flowchat", "dialogues"), script = "# DIALOGUE SCRIPT v1\n# \u2622\n", say = async (at, data, origin = Origin) => { const r = await fetch(base + "api/" + at, { method: "POST", body: data, headers: origin ? { Origin: origin } : {} }); return [r.status, r.status === 403 ? null : (await r.json()).saved]; };
  assert.deepEqual([await say("dialogues/Joe", script), await say("dialogues/joe", script), await say("dialogues/Joe?replace", script + "x")], [[200, true], [200, false], [200, true]]);
  const joe = await fetch(base + "api/dialogues/Joe");
  assert.deepEqual([joe.headers.get("content-type"), await joe.text()], ["text/plain; charset=utf-8", script + "x"]);
  for (const bad of ["Dear diary", Buffer.concat([Buffer.from(script), Buffer.from([255])])]) assert.equal((await say("dialogues/x", bad))[0], 400);
  for (const origin of [null, "http://example.com"]) assert.equal((await say("dialogues/x", script, origin))[0], 403);
  assert.deepEqual([(await say("dialogues/..%2Fx", script))[0], (await fetch(base + "api/dialogues/none")).status], [400, 404]);
  assert.equal((await say("dialogue_context/CONTEXT?replace", "- Idle\n"))[0], 200);
  assert.deepEqual([fs.readdirSync(talks).sort(), (await (await fetch(base + "api/dialogues")).json()).map(d => d.name)], [["CONTEXT.md", "Joe.txt"], ["Joe"]]);
  // They can be kept in folders
  const e = encodeURIComponent, all = async what => (await (await fetch(base + "api/" + what)).json()).map(x => x.name ?? x).sort(), make = f => say("dialogue_folders/" + e(f), f), shift = (kind, from, to) => say(kind + "/" + e(from) + "?move", to), kinds = ["dialogues", "dialogue_folders"];
  assert.deepEqual([await make("Vault 30"), await make("vault 30"), await make("Vault 30/Lower/Cells")], [[200, true], [200, false], [200, true]]);
  assert.deepEqual([await shift(kinds[0], "Joe", "vault 30/Joe"), await say("dialogues/Joe", script), await shift(kinds[0], "Joe", "Vault 30/joe"), await shift(kinds[0], "Joe", "JOE")], [[200, true], [200, true], [200, false], [200, true]]);
  assert.deepEqual([await all(kinds[0]), await all(kinds[1])], [["JOE", "Vault 30/Joe"], ["Vault 30", "Vault 30/Lower", "Vault 30/Lower/Cells"]]);
  assert.deepEqual([await say("dialogues/" + e("VAULT 30/lower/Ann"), script), await shift(kinds[1], "Vault 30/Lower", "Upper"), await shift(kinds[1], "Upper", "Vault 30"), await shift(kinds[1], "Vault 30", "vault 30")], [[200, true], [200, true], [200, false], [200, true]]);
  assert.deepEqual([await all(kinds[0]), await all(kinds[1])], [["JOE", "Upper/Ann", "vault 30/Joe"], ["Upper", "Upper/Cells", "vault 30"]]);
  assert.equal(await (await fetch(base + "api/dialogues/" + e("Upper/Ann"))).text(), script);
  for (const [kind, from, to] of [[kinds[1], "Upper", "Upper/Cells/Upper"], [kinds[1], "gone", "x"], [kinds[1], "Upper", "../Upper"], [kinds[0], "JOE", "nowhere/JOE"], [kinds[0], "JOE", "../../JOE"], [kinds[0], "gone", "x"], ["campaigns", "a", "b"], ["maps", "a", "b"]]) assert.equal((await shift(kind, from, to))[0], 400, from + " to " + to);
  for (const bad of ["../x", "/x", "x/", "a//b", "con", "a/.."]) assert.equal((await make(bad))[0], 400, bad);
  for (const [f, status] of [["Upper", 400], ["Upper/Cells", 200], ["Upper/Cells", 400], ["", 400]]) assert.equal((await say("dialogue_folders/" + e(f) + "?remove", "x"))[0], status, f);
  for (const origin of [null, "http://example.com"]) assert.equal((await say("dialogue_folders/" + e("vault 30") + "?move", "x", origin))[0], 403);
  assert.deepEqual([await all(kinds[1]), fs.existsSync(path.join(talks, "Upper", "Ann.txt"))], [["Upper", "vault 30"], true]);
  const other = await fetch(base + "api/prefabs/Shack", { method: "POST", body: body(), headers: { Origin } });
  assert.deepEqual([other.status, fs.readdirSync(path.join(made, "prefabs", "user"))], [200, ["Shack.json"]]);
  // Pictures are named after what is in them, whatever they are said to be
  const images = path.join(tmp, "mod_tools", "campaign_designer", "campaigns", "user", "images"), send = async (data, origin = Origin) => { const r = await fetch(base + "api/campaign_images", { method: "POST", body: data, headers: origin ? { Origin: origin } : {} }); return [r.status, r.status === 403 ? null : await r.json()]; };
  const gif = Buffer.from("GIF89a and so on"), [, { saved }] = await send(gif);
  assert.match(saved, /^[0-9a-f]{32}\.gif$/); assert.equal((await send(gif))[1].saved, saved); assert.deepEqual(fs.readdirSync(images), [saved]);
  const back = await fetch(base + "api/campaign_images/" + saved);
  assert.deepEqual([back.headers.get("content-type"), Buffer.from(await back.arrayBuffer())], ["image/gif", gif]);
  for (const [start, ending] of [["89504e470d0a1a0a", "png"], ["ffd8ffe0", "jpg"], ["52494646000000005745425056503820", "webp"], ["0000001c667479706d696631000000006d69663161766966", "avif"], ["424d0000", "bmp"]]) assert.ok((await send(Buffer.from(start, "hex")))[1].saved.endsWith("." + ending), ending);
  for (const bad of ["<svg onload='x'/>", "<html>", "nonsense"]) assert.equal((await send(bad))[0], 400, bad);
  assert.equal((await send(gif, "http://example.com"))[0], 403);
  for (const bad of ["..%2FTown.json", "x.gif", "0".repeat(32) + ".png"]) assert.equal((await fetch(base + "api/campaign_images/" + bad)).status, 404, bad);
});
