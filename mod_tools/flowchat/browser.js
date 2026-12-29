// The file browser: opening and saving dialogues, and keeping them in folders
import { el } from "../../game/dom.js";
import { panel } from "../../game/panels.js";
import { NAME, baseOf, dialogueFolders, folderOf, inFolder, makeFolder, moveDialogue, moveFolder, removeFolder, savedDialogues } from "./files.js";

const FAR = 5, day = t => new Date(t * 1000).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const button = (text, onclick, more = {}) => el("button.word", { onclick, ...more }, text), byName = (a, b) => a.localeCompare(b, "en", { numeric: true });

/**
 * A window for Flowchat's screen (app). folder: where to begin, "" for the top. close(): it is to go away.
 * pick(path): a dialogue was chosen. With save instead, it asks for a name: {name, go(path, sure)}. go resolves to false if there is one there already; sure: it may be replaced.
 */
export class Browser {
  files = []; folders = []; selected = null;
  #edit = null; #drag = null; #sure = null;

  constructor(app, { title, folder = "", close, pick, save }) {
    Object.assign(this, { app, folder, close, pick, save });
    this.crumbs = el(".crumbs", { role: "navigation", "aria-label": "Folder" });
    this.list = el(".finds.glass", { tabIndex: -1, onkeydown: e => this.#keys(e) }, el("p", {}, "Loading..."));
    this.note = el("p.said", { role: "alert" });
    if (save) this.input = el("input.glass.long", { type: "text", maxLength: 60, spellcheck: false, value: save.name, "aria-label": "Name", onkeydown: e => { if (e.key === "Enter") this.#save(); } });
    this.box = panel(title, close, {}, this.crumbs, this.list, ...(save ? [this.input] : []), this.note,
      el(".ends", {}, button("NEW FOLDER", () => this.#rename(null)), ...(save ? [button("SAVE", () => this.#save())] : []), button("CANCEL", close)));
    this.root = this.box.root;
    this.root.classList.add("browser");
    this.ready = this.refresh().then(() => { if (!save && !this.#edit) this.#focus(); });
  }

  key(code) {
    if (code !== "Escape") return;
    if (this.#drag) this.#drag.end(); else if (this.#edit) this.#edit.cancel(); else this.close();
  }
  say(text) { this.note.textContent = text; }

  /** Read anew what there is, and show it. */
  async refresh() {
    try { [this.files, this.folders] = await Promise.all([savedDialogues(), dialogueFolders()]); } catch (e) { this.list.replaceChildren(); this.say(e.message); return; }
    while (this.folder && !this.folders.includes(this.folder)) this.folder = folderOf(this.folder);
    this.#draw();
  }
  #go(folder) { this.folder = folder; this.selected = null; this.say(""); this.#draw(); this.#focus(); }
  #focus() { const rows = [...this.list.querySelectorAll(".row")]; (rows.find(r => r.dataset.path === this.selected) ?? rows[0] ?? this.list).focus(); }

  #draw() {
    this.#edit = null;
    const up = this.folder.split("/").filter(Boolean), crumb = (name, path) => el("button.word" + (path === this.folder ? ".on" : ""), { onclick: () => this.#go(path) }, name);
    const trail = [crumb("Dialogues", ""), ...up.map((name, i) => crumb(name, up.slice(0, i + 1).join("/")))];
    trail.forEach((b, i) => { b.dataset.into = up.slice(0, i).join("/"); });
    this.crumbs.replaceChildren(...trail.flatMap((b, i) => i ? [el("span", {}, "\u203a"), b] : [b]));
    const folders = this.folders.filter(f => folderOf(f) === this.folder).sort(byName), files = this.files.filter(f => folderOf(f.name) === this.folder);      // those come with the latest first
    const rows = [...folders.map(f => this.#row(f, true, () => this.#go(f), this.#count(f))), ...files.map(f => this.#row(f.name, false, () => this.#choose(f.name), day(f.changed)))];
    this.list.replaceChildren(...(rows.length ? rows : [el("p", {}, this.folder ? "Empty." : "No dialogues yet.")]));
  }
  #count(folder) { const n = this.files.filter(f => f.name.startsWith(folder + "/")).length; return n ? String(n) : "empty"; }
  #row(path, isFolder, act, note) {
    const more = el("button.more", { title: "More", "aria-label": "More", tabIndex: -1, onclick: e => { e.stopPropagation(); this.#menu(more, path, isFolder); } }, "\u22ef");
    const row = el(".row" + (isFolder ? ".folder" : "") + (path === this.selected ? ".on" : ""), { tabIndex: 0, role: "button", onclick: act, oncontextmenu: e => { e.preventDefault(); this.#menu(new DOMRect(e.clientX, e.clientY, 0, 0), path, isFolder); }, onpointerdown: e => { if (e.button === 0 && !more.contains(e.target)) this.#take(e, row, path, isFolder); } },
      el("i", {}), el("span.called", { title: baseOf(path) }, baseOf(path)), el("span.note", {}, note), more);
    row.dataset.path = path;
    row.dataset.kind = isFolder ? "folder" : "file";
    if (isFolder) row.dataset.into = path;
    return row;
  }
  #choose(path) {
    if (!this.save) return this.pick(path);
    this.input.value = baseOf(path);
    this.input.focus();
  }

  #keys(e) {
    const row = e.target.closest(".row");
    if (this.#edit || (e.target !== row && e.target !== this.list)) return;
    const rows = [...this.list.querySelectorAll(".row")], i = rows.indexOf(row), to = { ArrowDown: Math.min(i + 1, rows.length - 1), ArrowUp: Math.max(i - 1, 0), Home: 0, End: rows.length - 1 }[e.key], isFolder = row?.dataset.kind === "folder";
    const act = to != null ? () => rows[to]?.focus() : e.key === "Backspace" && this.folder ? () => { const from = this.folder; this.#go(folderOf(from)); this.selected = from; this.#focus(); } : !row ? null : e.key === "Enter" || e.key === " " ? () => row.click() : e.key === "F2" ? () => this.#rename(row) : e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey) ? () => this.#menu(row, row.dataset.path, isFolder) : null;
    if (act) { e.preventDefault(); act(); }
  }

  #menu(anchor, path, isFolder) {
    const row = () => [...this.list.querySelectorAll(".row")].find(r => r.dataset.path === path && (r.dataset.kind === "folder") === isFolder);
    this.app.menu(anchor, [["Rename", () => this.#rename(row()), "F2"], ["Move to...", () => this.#places(row(), path, isFolder)], ...(isFolder ? [["Remove", this.#isEmpty(path) && (() => this.#remove(path)), this.#isEmpty(path) ? "" : "not empty"]] : [])]);
  }
  #isEmpty(folder) { return ![...this.files.map(f => f.name), ...this.folders].some(p => p.startsWith(folder + "/")); }
  #places(row, path, isFolder) {
    const there = ["", ...[...this.folders].sort(byName)].filter(f => f !== folderOf(path) && !(isFolder && (f === path || f.startsWith(path + "/"))));
    this.app.menu(row, there.length ? there.map(f => [f ? f.split("/").join(" \u203a ") : "Dialogues", () => this.#move(path, inFolder(f, baseOf(path)), isFolder)]) : [["No other folders", null]]);
  }

  /** Move or rename. Resolves to whether it was done. */
  async #move(from, to, isFolder) {
    if (from === to) return true;
    try {
      if (!await (isFolder ? moveFolder : moveDialogue)(from, to)) { this.say(`There is one called ${baseOf(to)} there already.`); return false; }
    } catch (e) { this.say(e.message); return false; }
    this.app.moved(from, to, isFolder);
    this.say("");
    this.selected = to;
    await this.refresh();
    return true;
  }
  async #remove(folder) {
    try { await removeFolder(folder); this.say(""); } catch (e) { this.say(e.message); }
    await this.refresh();
    this.#focus();
  }

  /** Type a name in place of a row's, or that of a new folder if there is none. */
  #rename(row) {
    this.#edit?.cancel();
    const { path, kind } = row?.dataset ?? {}, isFolder = kind !== "file", input = el("input.glass", { type: "text", maxLength: 60, spellcheck: false, value: path ? baseOf(path) : "", placeholder: "Name", "aria-label": "Name" }), line = el(".editing" + (isFolder ? ".folder" : ""), {}, el("i", {}), input);
    let over = false;
    const end = () => { if (over) return; over = true; this.#edit = null; this.#draw(); this.#focus(); };
    const done = async leaving => {
      if (over) return;
      const name = input.value.trim(), to = inFolder(this.folder, name);
      if (!name || to === path) return end();
      if (!NAME.test(name)) { this.say("Letters, digits, spaces, - and _ only."); if (leaving) end(); return; }
      over = true;
      let good = false;
      if (path) good = await this.#move(path, to, isFolder);
      else try { good = await makeFolder(to); this.say(good ? "" : `There is one called ${name} there already.`); if (good) { this.selected = to; await this.refresh(); } } catch (e) { this.say(e.message); }
      if (good) return leaving ? null : this.#focus();
      over = false;
      if (leaving) end(); else input.focus();
    };
    input.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") done(false); };
    input.onblur = () => done(true);
    if (row) row.replaceWith(line); else { this.list.querySelector("p")?.remove(); this.list.prepend(line); }
    this.#edit = { cancel: end };
    line.scrollIntoView({ block: "nearest" });
    input.focus(); input.select();
  }

  /** Drag a row onto a folder, here or in the path above the list. */
  #take(e, row, path, isFolder) {
    const from = [e.clientX, e.clientY];
    let moving = false, over = null;
    const mark = to => { over?.classList.remove("into"); over = to; over?.classList.add("into"); };
    const move = e => {
      if (!moving && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < FAR) return;
      if (!moving) { moving = true; row.classList.add("moving"); this.root.classList.add("dragging"); }
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-into]"), into = to?.dataset.into;
      mark(to && this.root.contains(to) && into !== folderOf(path) && !(isFolder && (into === path || into.startsWith(path + "/"))) ? to : null);
    };
    const end = () => {
      row.removeEventListener("pointermove", move); row.removeEventListener("pointerup", drop); row.removeEventListener("pointercancel", end);
      this.#drag = null;
      row.classList.remove("moving"); this.root.classList.remove("dragging");
      mark(null);
      if (!moving) return;
      const stop = e => { e.stopPropagation(); e.preventDefault(); };          // letting go is no click
      window.addEventListener("click", stop, { capture: true, once: true });
      window.addEventListener("pointerdown", () => window.removeEventListener("click", stop, true), { capture: true, once: true });
    };
    const drop = () => { const into = over?.dataset.into; end(); if (into != null) this.#move(path, inFolder(into, baseOf(path)), isFolder); };
    row.setPointerCapture(e.pointerId);
    row.addEventListener("pointermove", move); row.addEventListener("pointerup", drop); row.addEventListener("pointercancel", end);
    this.#drag = { end };
  }

  async #save() {
    const name = this.input.value.trim().replace(/\.txt$/i, ""), path = inFolder(this.folder, name);
    if (!NAME.test(name)) return this.say("Letters, digits, spaces, - and _ only.");
    try { if (await this.save.go(path, this.#sure === path)) return; } catch (e) { return this.say(e.message); }
    this.#sure = path;
    this.say(`There is one called ${name} here. Press again to replace it.`);
  }
}
