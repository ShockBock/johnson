// The files on this device. Answers what the editors ask of the game's local server (see ../serve.py, ../mapfiles.py), and keeps in step with GitHub the way ../sync.py does.
import { merge } from "./merge.js";
import { Away, GitHub, Late, REPO, Refused } from "./github.js";

const QUIET = 8000, MOST = 45000, FRESH = 30000, LARGEST = 64 << 20, AT_ONCE = 6;   // milliseconds without a save before syncing, at most until then, and how long a sync counts as recent
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9 _-]{0,58}[A-Za-z0-9_-])?$/, RESERVED = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i, IMAGE = /^[0-9a-f]{32}\.(png|jpg|gif|webp|avif|bmp)$/;
const BAD = "Use letters, digits, spaces, - and _ for the name.", NONE = "There is none by that name.", NO_FOLDER = "There is no such folder.";
const HEAD = "# DIALOGUE SCRIPT v1\n", TREE = "dialogues/";
const KINDS = { campaigns: { top: "campaigns/", ending: ".json", kind: "application/json" }, dialogues: { top: TREE, ending: ".txt", kind: "text/plain; charset=utf-8", deep: true }, dialogue_context: { top: TREE, ending: ".md", kind: "text/plain; charset=utf-8" } };

const hex = buffer => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, "0")).join(""), digest = async (how, data) => hex(await crypto.subtle.digest(how, data));
/** What git calls these bytes. */
export function shaOf(data) {
  const head = new TextEncoder().encode(`blob ${data.length}\0`), all = new Uint8Array(head.length + data.length);
  all.set(head); all.set(data, head.length);
  return digest("SHA-1", all);
}
const lower = s => s.toLowerCase(), good = p => NAME.test(p) && !RESERVED.test(p);
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const json = (body, status = 200) => ({ status, kind: "application/json", body: JSON.stringify(body) });
const parts = name => { const all = name.split("/"); return all.every(good) ? all : fail(BAD); };

function pictureEnding(d) {
  const at = (i, s) => [...s].every((c, k) => d[i + k] === c.charCodeAt(0));
  if (at(4, "ftyp")) { const size = Math.min(new DataView(d.buffer, d.byteOffset).getUint32(0), 256); for (let i = 8; i < size; i += 4) if (at(i, "avif") || at(i, "avis")) return "avif"; return null; }
  for (const [start, ending] of [["\x89PNG\r\n\x1a\n", "png"], ["\xff\xd8\xff", "jpg"], ["GIF87a", "gif"], ["GIF89a", "gif"], ["BM", "bmp"]]) if (at(0, start)) return ending;
  return at(0, "RIFF") && at(8, "WEBP") ? "webp" : null;
}

/**
 * All there is to know but the contents of files is one record, so that it is always written whole:
 * files {path: {sha, changed}}, folders that may be empty, seen {path: the version an editor has}, base {commit, root, files: {path: sha}} as of the last sync.
 */
const fresh = () => ({ files: {}, folders: [], seen: {}, base: { commit: null, root: null, files: {} }, at: null, problem: null, away: false });

export class Device {
  #running = null; #next = null; #first = 0; #last = 0; #tried = 0; #due = null; #timer = 0;
  /** box: get, put, delete and keys(kind) by [kind, key]. lock(act): one at a time. */
  constructor(box, lock, { net = {}, quiet = QUIET } = {}) { this.box = box; this.lock = lock; this.net = net; this.quiet = quiet; }

  #look(act) { return this.lock(async () => act(await this.box.get("state", "state") ?? fresh())); }
  #change(act) { return this.lock(async () => { const s = await this.box.get("state", "state") ?? fresh(), result = await act(s); await this.box.put("state", "state", s); return result; }); }
  async #keep(data) { const sha = await shaOf(data); if (!await this.box.has("blobs", sha)) await this.box.put("blobs", sha, data); return sha; }
  #blob(sha) { return sha ? this.box.get("blobs", sha) : null; }
  async #write(s, path, data) { s.files[path] = { sha: await this.#keep(data), changed: Date.now() / 1000 }; }

  /* ---- names ---- */

  /** All folders of dialogues, whether anything is in them or not. */
  #folders(s) {
    const all = new Set(s.folders);
    for (const p of Object.keys(s.files)) if (p.startsWith(TREE)) { const up = p.slice(TREE.length).split("/").slice(0, -1); up.forEach((_, i) => all.add(up.slice(0, i + 1).join("/"))); }
    return [...all].filter(f => f.split("/").every(good)).sort();
  }
  /** A folder as it is written, whatever case it was asked for in. */
  #place(s, folder) {
    const all = this.#folders(s);
    let at = "";
    for (const p of folder) { const want = at ? at + "/" + p : p; at = all.includes(want) ? want : all.find(f => lower(f) === lower(want)) ?? want; }
    return at;
  }
  #path(s, { top, ending, deep }, name) {
    if (!deep) return good(name) ? top + name + ending : fail(BAD);
    const all = parts(name), folder = this.#place(s, all.slice(0, -1));
    return top + (folder ? folder + "/" : "") + all.at(-1) + ending;
  }
  #find(s, store, name) { const want = this.#path(s, store, name); return s.files[want] ? want : Object.keys(s.files).find(p => lower(p) === lower(want)); }

  /* ---- what the editors ask ---- */

  /** Answer a request: {status, kind, body}. what: the path behind api/, not yet decoded. */
  async answer(method, what, query = "", data = null) {
    try {
      const [kind, ...rest] = what.split("/"), name = decodeURIComponent(rest.join("/"));
      if (kind === "sync") { if (method === "POST") await this.now(20000); return json(await this.status()); }
      if (kind === "settings") return method === "POST" ? json(await this.connect(JSON.parse(new TextDecoder().decode(data)))) : json({ repo: (await this.box.get("state", "settings"))?.repo ?? null });
      if (kind === "forget" && method === "POST") return json(await this.forget());
      return method === "POST" ? json({ saved: await this.#post(kind, name, query, data ?? new Uint8Array()) }) : await this.#get(kind, name);
    } catch (e) {
      if (!e.status) console.error(e);
      return json({ problem: e.status || e instanceof Refused || e instanceof Away ? e.message : e.name === "QuotaExceededError" ? "This device is full." : "Something went wrong on this device." }, e.status ?? 500);
    }
  }

  async #get(kind, name) {
    if (kind === "fallout2") return json({ linked: false, path: null, problem: null });
    if (["maps", "prefabs", "sounds", "music", "campaign_backups"].includes(kind) && !name) return json([]);
    if (kind === "campaign_images") {
      const file = IMAGE.test(name) && await this.#look(s => this.#blob(s.files["campaigns/images/" + name]?.sha));
      return file ? { status: 200, kind: "image/" + name.split(".")[1].replace("jpg", "jpeg"), body: file } : fail(NONE, 404);
    }
    if (kind === "dialogue_folders") { await this.#recent(); return json(await this.#look(s => this.#folders(s))); }
    const store = KINDS[kind] ?? fail("Not found.", 404);
    if (!name) {
      await this.#recent();
      return json(await this.#look(s => Object.entries(s.files).filter(([p]) => p.startsWith(store.top) && p.endsWith(store.ending)).map(([p, f]) => ({ name: p.slice(store.top.length, -store.ending.length), changed: f.changed, official: false }))
        .filter(f => store.deep ? f.name.split("/").every(good) : good(f.name)).sort((a, b) => b.changed - a.changed)));
    }
    const body = await this.#change(async s => {
      let path;
      try { path = this.#find(s, store, name); } catch (e) { fail(e.message, 404); }
      if (!path) fail(NONE, 404);
      s.seen[path] = s.files[path].sha;
      return this.#blob(s.files[path].sha);
    });
    return { status: 200, kind: store.kind, body };
  }

  async #post(kind, name, query, data) {
    if (data.length > LARGEST) fail("This file is too large.");
    if (kind === "campaign_backups") return true;   // the history on GitHub does that
    if (kind === "campaign_images") {
      const ending = pictureEnding(data) ?? fail("Use a .png, .jpg, .gif, .webp, .avif or .bmp."), file = (await digest("SHA-256", data)).slice(0, 32) + "." + ending;
      await this.#change(async s => { if (!s.files["campaigns/images/" + file]) await this.#write(s, "campaigns/images/" + file, data); });
      this.touched();
      return file;
    }
    const text = () => { try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data); } catch { return fail("That is not text."); } };
    if (kind === "dialogue_folders") return this.#change(s => this.#folder(s, name, query, query === "?move" ? text() : null)).then(done => { if (done) this.touched(); return done; });
    const store = KINDS[kind] ?? fail("Not found.", 404);
    if (query === "?move" && store.deep) return this.#change(s => this.#move(s, store, name, text())).then(done => { if (done) this.touched(); return done; });
    if (query && query !== "?replace") fail("That can't be done here.");
    if (kind === "campaigns") { let c; try { c = JSON.parse(text()); } catch { /* not one, then */ } if (c?.format !== "johnson-campaign") fail("That is not a campaign."); } else if (kind === "dialogues" ? !text().startsWith(HEAD) : text() == null) fail("That is not a dialogue script.");
    const done = await this.#change(async s => {
      const old = this.#find(s, store, name), path = this.#path(s, store, name);
      if (old && !query) return false;
      let keep = data;
      if (old && s.seen[old] && s.seen[old] !== s.files[old].sha) {   // something came in since the editor read it
        const now = await this.#blob(s.files[old].sha), [merged, clash] = merge(old, await this.#blob(s.seen[old]) ?? null, data, now);
        if (clash) await this.#copy(s, old, now);
        keep = merged;
      }
      if (old && old !== path) { delete s.files[old]; delete s.seen[old]; }
      await this.#write(s, path, keep);
      s.seen[path] = await this.#keep(data);
      return true;
    });
    if (done) this.touched();
    return done;
  }

  /** Give files other paths. to(path) gives the new one, or the same. */
  #rename(s, to) { for (const what of ["files", "seen"]) s[what] = Object.fromEntries(Object.entries(s[what]).map(([p, v]) => [to(p), v])); }
  #move(s, store, name, to) {
    const old = this.#find(s, store, name) ?? fail(NONE), there = this.#find(s, store, to), path = this.#path(s, store, to), up = p => p.slice(TREE.length).split("/").slice(0, -1).join("/");
    if (there && there !== old) return false;
    if (up(path) && !this.#folders(s).includes(up(path))) fail(NO_FOLDER);
    if (up(old)) s.folders = [...new Set([...s.folders, up(old)])];   // it stays, even with nothing left in it
    delete s.seen[path === old ? "" : path];
    this.#rename(s, p => p === old ? path : p);
    return true;
  }
  #folder(s, name, query, to) {
    const asked = parts(name), at = this.#place(s, asked), all = this.#folders(s), there = all.includes(at);
    if (!query) { if (there) return false; s.folders.push(at); return true; }
    if (!there) fail(NO_FOLDER);
    const inside = p => p.startsWith(at + "/");
    if (query === "?remove") {
      if (all.some(inside) || Object.keys(s.files).some(p => p.startsWith(TREE + at + "/"))) fail("It isn't empty.");
      s.folders = s.folders.filter(f => f !== at);
      return true;
    }
    if (query !== "?move") fail("That can't be done here.");
    const want = parts(to);
    if (lower(to + "/").startsWith(lower(name) + "/") && want.length > asked.length) fail("A folder can't go inside itself.");
    const now = this.#place(s, want), up = this.#place(s, want.slice(0, -1));
    if (all.includes(now) && now !== at) return false;
    if (up && !all.includes(up)) fail(NO_FOLDER);
    const next = (up ? up + "/" : "") + want.at(-1), above = at.split("/").slice(0, -1).join("/"), shift = f => f === at ? next : inside(f) ? next + f.slice(at.length) : f;
    s.folders = [...new Set([...all.map(shift), ...(above ? [above] : [])])];
    this.#rename(s, p => p.startsWith(TREE + at + "/") ? TREE + next + p.slice(TREE.length + at.length) : p);
    return true;
  }

  /** Keep the other version of a file beside it, under a name the editors can open. */
  async #copy(s, path, data) {
    const dot = path.lastIndexOf("."), slash = path.lastIndexOf("/") + 1, two = n => String(n).padStart(2, "0");
    for (let at = Date.now(); ; at += 1000) {
      const d = new Date(at), when = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
      const other = `${path.slice(0, slash)}${path.slice(slash, dot).slice(0, 34).trimEnd()} conflict ${when}${path.slice(dot)}`;
      if (!s.files[other]) return this.#write(s, other, data);
    }
  }

  /* ---- syncing ---- */

  /** What isn't on GitHub yet: {path: sha, or null if it is deleted}. */
  #unsent(s) {
    const out = {};
    for (const [p, f] of Object.entries(s.files)) if (s.base.files[p] !== f.sha) out[p] = f.sha;
    for (const p of Object.keys(s.base.files)) if (!s.files[p]) out[p] = null;
    return out;
  }
  async status() {
    const repo = (await this.box.get("state", "settings"))?.repo;
    return this.#look(s => {
      const unsent = Object.keys(this.#unsent(s)).length;
      return {
        linked: !!repo, repo: repo ?? null, unsent, at: s.at, problem: s.problem, state: this.#running ? "syncing" : s.problem ? (s.away ? "offline" : "failed") : unsent || !s.at ? "waiting" : "synced",
        stale: Object.keys(s.seen).filter(p => s.files[p] && s.files[p].sha !== s.seen[p]), conflicts: Object.keys(s.files).map(p => p.slice(p.lastIndexOf("/") + 1)).filter(p => p.includes(" conflict ")).sort()
      };
    });
  }

  /** Use a repository with a token, if that works. */
  async connect({ repo, token }) {
    repo = String(repo ?? "").trim().replace(/^https:\/\/github\.com\//, "").replace(/(\.git)?\/?$/, ""); token = String(token ?? "").trim();
    if (!REPO.test(repo)) fail("Repository: owner/name.");
    if (!/^[\x21-\x7e]{20,}$/.test(token)) fail("That is not a token.");
    const now = await this.box.get("state", "settings");
    if (now && lower(now.repo) !== lower(repo)) fail("Sign out first to use another repository.");
    await new GitHub({ repo, token }, this.net).head();
    await this.box.put("state", "settings", { repo, token });
    await this.now(120000);
    return this.status();
  }
  /** Remove everything from this device. */
  async forget() {
    await this.#running;
    return this.lock(async () => { for (const kind of ["state", "blobs"]) for (const key of await this.box.keys(kind)) await this.box.delete(kind, key); return { linked: false }; });
  }

  /** Something was saved: sync when it has been quiet for a while. Resolves when that is done. */
  touched() {
    this.#last = Date.now(); this.#first ||= this.#last;
    return this.#due ??= (async () => {
      for (let left; (left = Math.min(this.#last + this.quiet, this.#first + MOST) - Date.now()) > 0;) await new Promise(done => { this.#timer = setTimeout(done, left); });
      this.#due = null; this.#first = 0;
      await this.now();
    })();
  }
  /** Leave what was saved for the next sync. */
  stop() { clearTimeout(this.#timer); }
  /** What is going on, for the service worker to stay awake for. */
  get busy() { return Promise.all([this.#due, this.#next ?? this.#running]); }

  /** Sync at once. Resolves when it is done, or after so many milliseconds. */
  now(most = 0) {
    const run = () => this.#running = this.#once().catch(e => console.error(e)).finally(() => { this.#running = null; });
    const done = this.#running ? this.#next ??= this.#running.then(() => { this.#next = null; return run(); }) : run();   // one that has begun may have missed the latest
    if (!most) return done;
    let timer;
    return Promise.race([done, new Promise(late => { timer = setTimeout(late, most); })]).finally(() => clearTimeout(timer));
  }
  async #recent() { if (Date.now() - this.#tried > FRESH) await this.now(3000); }

  async #once() {
    const settings = await this.box.get("state", "settings");
    if (!settings) return;
    let problem = null, away = false;
    try {
      const hub = new GitHub(settings, this.net);
      for (let go = 0; ; go++) try { if (await this.#round(hub)) break; if (go > 4) throw new Away("Other devices are busy. Try again."); } catch (e) { if (!(e instanceof Late) || go > 4) throw e; }
    } catch (e) {
      away = e instanceof Away; problem = away || e instanceof Refused ? e.message : e.name === "QuotaExceededError" ? "This device is full." : "Sync went wrong: " + e.message;
      if (!away && !(e instanceof Refused)) console.error(e);
    }
    this.#tried = Date.now();
    await this.#change(async s => {
      s.problem = problem; s.away = away;
      if (problem) return;
      s.at = Date.now() / 1000;
      const used = new Set([...Object.values(s.files).map(f => f.sha), ...Object.values(s.base.files), ...Object.values(s.seen)]);
      for (const sha of await this.box.keys("blobs")) if (!used.has(sha)) await this.box.delete("blobs", sha);
    });
  }

  /** Bring in what is new, then send what is ours. Resolves to false if it has to be done again. */
  async #round(hub) {
    const head = await hub.head(), before = await this.#look(s => s.base.commit);
    if (head !== before) {
      const { root, files } = await hub.tree(head), missing = [];
      for (const sha of new Set(Object.values(files))) if (!await this.box.has("blobs", sha)) missing.push(sha);
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (let sha; (sha = missing.pop());) { const data = await hub.blob(sha); if (await shaOf(data) !== sha) throw new Away("A file arrived damaged. Try again."); await this.box.put("blobs", sha, data); }
      }));
      const took = await this.#change(async s => {
        if (s.base.commit !== before) return false;
        for (const path of new Set([...Object.keys(s.files), ...Object.keys(files)])) {
          const b = s.base.files[path], o = s.files[path]?.sha, t = files[path];
          if (o === t || t === b) continue;
          if (o === b) { if (t) s.files[path] = { sha: t, changed: Date.now() / 1000 }; else delete s.files[path]; continue; }
          const theirs = await this.#blob(t) ?? null, [data, clash] = merge(path, await this.#blob(b) ?? null, await this.#blob(o) ?? null, theirs);
          if (clash) await this.#copy(s, path, theirs);
          await this.#write(s, path, data);
        }
        s.base = { commit: head, root, files };
        return true;
      });
      if (!took) return false;
    }
    const { base, unsent, now } = await this.#look(s => ({ base: s.base, unsent: this.#unsent(s), now: Object.fromEntries(Object.entries(s.files).map(([p, f]) => [p, f.sha])) }));
    const paths = Object.keys(unsent);
    if (!paths.length) return true;
    const known = new Set(Object.values(base.files));
    for (const sha of new Set(Object.values(unsent))) if (sha && !known.has(sha)) { const got = await hub.upload(await this.#blob(sha)); if (got !== sha) throw new Error("GitHub has something else"); }
    const names = paths.map(p => p.slice(p.lastIndexOf("/") + 1).replace(/\.\w+$/, ""));
    const made = await hub.commit(base.commit, base.root, unsent, "Android: " + names.slice(0, 4).join(", ") + (names.length > 4 ? ` and ${names.length - 4} more` : ""));
    await this.#change(s => { if (s.base.commit === base.commit) s.base = { ...made, files: now }; });
    return true;
  }
}
