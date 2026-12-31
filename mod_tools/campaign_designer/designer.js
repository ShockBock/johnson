import { el } from "../../game/dom.js";
import { panel } from "../../game/panels.js";
import { savedMaps } from "../../game/mapfiles.js";
import { fullName } from "../../game/names.js";
import { savedDialogues } from "../flowchat/files.js";
import { TRACKS } from "../../game/music.js";
import { rng } from "../../engine/math.js";
import { newCampaign, add, change, reorder, remove, duplicate, usesOf, nameOf, cardOf, areasOf, goesWith, holds, ranked, search, read, write, History, NAME } from "./campaign.js";
import { warnings } from "./checks.js";
import { form, grabbable, link, placeOf, openAreas } from "./form.js";
import { FormatBar, choose, chosen } from "./richbox.js";
import { plain } from "./rich.js";
import { portrait } from "./portrait.js";
import { questPage, questSummary } from "./questpage.js";
import { FACTS, minutes, readingTime } from "./areapages.js";
import { worldPage } from "./worldpage.js";
import { AREA_PAGES, CAMPAIGN_PAGES, COLORS, INFO, SIGNIFICANCE, TYPES, fieldsOf, pageFields } from "./schema.js";
import { savedCampaigns, loadCampaign, saveCampaign, backUp } from "./files.js";
import { SyncButton } from "../sync.js";

const WAIT = 1000, AGAIN = 5000, MOST_FOUND = 80, SMALL = 80, LARGE = 200, ZOOM = "johnson-designer-zoom", CTRL = /^Mac/.test(navigator.platform ?? "") ? "\u2318" : "Ctrl+", MAC = CTRL !== "Ctrl+";
const day = t => new Date(t * 1000).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const button = (text, onclick, more = {}) => el("button.word", { onclick, ...more }, text);
let style = null;
/** The style sheet, loaded the first time the designer opens. */
const styled = () => style ??= new Promise((done, fail) => document.head.append(el("link", { rel: "stylesheet", href: new URL("designer.css", import.meta.url).href, onload: done, onerror: () => { style = null; fail(new Error("Can't load the designer.")); } })));

/** Open the designer. Resolves to a screen. leave() is called to go back. */
export async function openDesigner(leave) { await styled(); return new Designer(leave); }

/** The campaign designer: a screen of its own. The campaign is only ever changed by #set, with what campaign.js makes of it. */
class Designer {
  opaque = true;                             // nothing behind it needs to be drawn
  name = null;                               // of the file. Without one, nothing is open
  history = new History(newCampaign(""));
  area = null; pages = new Map();            // the open tab: the id of an area, or null for the campaign. And which page is open in each
  opened = new Set();                        // cards that are unfolded
  folds = new Map();                         // sections that were folded or unfolded by hand
  pictures = new Map();                      // those that are shown, by where
  filters = {};                              // for quests
  box = null; popup = null;                  // an open window, and a list to choose from
  focusNext = null;                          // what gets the focus after the next drawing
  #live = []; #written = null; #timer = 0; #saving = null; #drops = new WeakMap(); #grouping = false; #at = null; #gone = null;

  constructor(leave) {
    this.leave = leave;
    this.look = Object.assign(id => cardOf(this.state, id), { maps: [], dialogues: null, creatures: () => this.state.cards.filter(c => c.type === "creature") });
    savedMaps().then(all => { this.look.maps = all.map(m => m.name); }).catch(() => {});
    this.readDialogues();
    this.title = el("span.name", {}); this.said = el("span.said", { role: "status" });
    const find = button("Search", e => this.#search(e.currentTarget), { title: CTRL + "F" });
    this.find = find;
    this.sync = new SyncButton(() => this.name && `campaigns/${this.name}.json`, () => this.#save());
    this.bar = el(".toolbar.metal", {},
      this.#menu("File", [["New", () => this.#leaving(() => this.#new())], ["Open", () => this.#leaving(() => this.#load())], ["Save", () => this.#save(true), CTRL + "S"], ["Save as...", () => this.#saveAs()]]),
      this.#menu("Edit", [["Undo", () => this.undo(), CTRL + "Z"], ["Redo", () => this.redo(), CTRL + "Y"], null, ["Fold all", () => { this.opened.clear(); this.render(); }]]),
      find, this.title, this.said, this.sync.root, this.#zoomer(), button("EXIT", () => this.exit()));
    this.tabs = el("nav.tabs", { "aria-label": "Areas" }); this.side = el("nav.side.metal", { "aria-label": "Pages" }); this.main = el("main.paper.glass", { tabIndex: -1 });
    this.root = el(".screen.designer.metal", { onkeydown: e => { if (e.key !== "Escape") e.stopPropagation(); }, onpointerdown: e => { if (this.popup && !this.popup.contains(e.target)) this.#shut(); if (!e.target.closest(".menu")) this.#closeMenus(); } }, this.bar, this.tabs, this.side, this.main);
    this.format = new FormatBar(this, CTRL);
    this.zoom(this.percent, true);
    this.onKey = e => this.#shortcut(e);
    this.onUnload = e => { if (this.unsaved) { this.#save(); e.preventDefault(); } };
    window.addEventListener("keydown", this.onKey, true);
    window.addEventListener("beforeunload", this.onUnload);
    this.render();
    this.#load(true);
  }

  dispose() {
    this.format.dispose();
    this.sync.dispose();
    clearTimeout(this.#timer);
    window.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("beforeunload", this.onUnload);
  }

  exit() { return this.#leaving(this.leave); }
  /** Save what isn't yet, as the program may be about to end. */
  keep() { return this.#save(); }

  get state() { return this.history.state; }
  get unsaved() { return this.name != null && this.state !== this.#written; }
  say(text) { this.said.textContent = text; }

  /** The paths of the dialogues made with Flowchat, or null until they are known. */
  async readDialogues() {
    try { const all = (await savedDialogues()).map(f => f.name), was = this.look.dialogues; this.look.dialogues = all; if (this.name != null && !this.popup && was?.join("\n") !== all.join("\n")) this.render(); } catch { /* as it was, then */ }
    return this.look.dialogues ?? [];
  }

  /* ---- how large everything is ---- */

  #zoomer() {
    try { this.percent = Number(localStorage.getItem(ZOOM)) || 100; } catch { this.percent = 100; }   // storage may be turned off
    this.slider = el("input", { type: "range", min: SMALL, max: LARGE, step: 5, value: this.percent, "aria-label": "Zoom", oninput: () => this.zoom(Number(this.slider.value)), onchange: () => this.zoom(Number(this.slider.value), true) });
    this.shown = el("button.word", { title: "Back to 100%", onclick: () => this.zoom(100, true) });
    return el("span.zoom", { title: "Zoom" }, el("span.word", {}, "Zoom"), this.slider, this.shown);
  }
  /** done: the slider has been let go of. The bar only follows then, or it would slip away from under the pointer. */
  zoom(percent, done = false) {
    this.percent = Math.max(SMALL, Math.min(LARGE, percent));
    this.slider.value = this.percent;
    this.shown.textContent = this.percent + "%";
    this.#shut();
    this.root.style.setProperty("--zoom", this.percent / 100);
    if (done) { this.root.style.setProperty("--barZoom", this.percent / 100); try { localStorage.setItem(ZOOM, this.percent); } catch { /* only for now, then */ } }
  }

  /* ---- keys and menus ---- */

  key(code) { if (code === "Escape") this.#escape(); }
  #escape() {
    if (this.popup) this.#shut(); else if (this.box) this.box.key("Escape"); else if (this.bar.querySelector(".menu.open")) this.#closeMenus(); else document.activeElement?.blur?.();
  }
  #shortcut(e) {
    if (!(MAC ? e.metaKey : e.ctrlKey) || e.altKey || this.box || this.name == null) return;
    const act = { z: () => e.shiftKey ? this.redo() : this.undo(), y: () => this.redo(), s: () => this.#save(true), f: () => this.#search(this.find), ...(document.activeElement?.classList.contains("rich") ? { b: () => this.format.mark("b"), i: () => this.format.mark("i"), u: () => this.format.mark("u"), k: () => this.format.link() } : {}) }[e.key.toLowerCase()];
    if (act) { e.preventDefault(); e.stopPropagation(); act(); }
  }
  #closeMenus() { for (const m of this.bar.querySelectorAll(".menu.open")) m.classList.remove("open"); }
  #menu(title, entries) {
    const root = el(".menu", {}, button(title, () => { const was = root.classList.contains("open"); this.#closeMenus(); root.classList.toggle("open", !was); }, { "aria-haspopup": "true" }),
      el(".entries.metal", {}, ...entries.map(e => e ? button("", () => { this.#closeMenus(); e[1](); }) : el("hr", {}))));
    entries.forEach((e, i) => { if (e) root.lastChild.children[i].append(el("span", {}, e[0]), el("kbd", {}, e[2] ?? "")); });
    return root;
  }
  show(box) { this.#show(box); }
  close() { this.#close(); }
  #show(box) { this.#close(); this.box = box; this.root.append(box.root); (box.root.querySelector("input") ?? box.root.querySelector("button"))?.focus(); }
  #close = () => { this.box?.root.remove(); this.box = null; };

  /* ---- changes ---- */

  #set(state, key = null) {
    if (this.#grouping) { this.history.state = state; return; }
    this.history.set(state, key);
    this.say("");
    this.#later();
  }
  /** Several changes that are undone as one. */
  group(act) {
    const before = this.state;
    this.#grouping = true;
    try { act(); } finally { this.#grouping = false; }
    const after = this.state;
    this.history.state = before;
    this.#set(after);
    this.render();
  }
  edit(id, path, value, typing = false) {
    this.#set(change(this.state, id, path, value), typing ? [id, ...path].join("|") : null);
    if (this.#grouping) return;
    if (typing) for (const f of this.#live) f(); else this.render();
  }
  valueAt(id, path) { return path.reduce((o, k) => o?.[k], id == null ? this.state.info : cardOf(this.state, id)); }
  /** Make a card and give its id. The caller draws the page anew. */
  make(type, more) { const [state, id] = add(this.state, type, more); this.#set(state); return id; }
  undo() { this.#shut(); if (this.history.undo()) { this.#later(); this.render(); this.say("Undone."); } }
  redo() { this.#shut(); if (this.history.redo()) { this.#later(); this.render(); this.say("Redone."); } }

  /* ---- files ---- */

  #later(ms = WAIT) { clearTimeout(this.#timer); if (this.unsaved) this.#timer = setTimeout(() => this.#save(), ms); }
  /** Write what has changed. Resolves to whether all is saved. */
  async #save(aloud = false) {
    clearTimeout(this.#timer);
    if (this.name == null) return true;
    while (this.#saving) await this.#saving;
    const { state, name } = this;
    if (state === this.#written) { if (aloud) this.say("Saved."); return true; }
    this.#saving = saveCampaign(name, write(state), true);
    try { await this.#saving; if (this.name === name) this.#written = state; this.say("Saved."); } catch (e) { this.say("Not saved. " + e.message); this.#later(AGAIN); return false; } finally { this.#saving = null; }
    if (this.unsaved) this.#later();
    return true;
  }
  /** Save, then go on. If that can't be done, ask. */
  async #leaving(then) {
    if (await this.#save()) return then();
    this.#show(panel("NOT SAVED", this.#close, {}, el("p", {}, this.said.textContent), el(".ends", {}, button("STAY", this.#close), button("LEAVE ANYWAY", () => { this.#close(); clearTimeout(this.#timer); then(); }))));
  }
  #start(name, state, saved) {
    this.#close();
    Object.assign(this, { name, history: new History(state), area: null, pages: new Map(), opened: new Set(), folds: new Map(), pictures: new Map(), filters: {} });
    this.#written = saved ? state : null;
    this.say("");
    this.render();
    this.main.scrollTop = 0;
  }
  // Ask for a name nothing else has, or agree to replace. done(name, replace)
  #ask(title, word, value, done) {
    const input = el("input.glass.long", { type: "text", maxLength: 60, spellcheck: false, value, "aria-label": "Name" }), note = el("p.said", { role: "alert" });
    let sure = null;
    const go = async () => {
      const name = input.value.trim();
      if (!NAME.test(name)) { note.textContent = "Letters, digits, spaces, - and _ only."; return; }
      try { if (await done(name, sure === name)) return; } catch (e) { note.textContent = e.message; return; }
      sure = name; note.textContent = `There is one called ${name}. Press again to replace it.`;
    };
    input.onkeydown = e => { if (e.key === "Enter") go(); };
    const cancel = () => this.name == null ? this.#load(true) : this.#close();
    this.#show(panel(title, cancel, {}, input, note, el(".ends", {}, button(word, go), button("CANCEL", cancel))));
    input.select();
  }
  #new() {
    this.#ask("NEW CAMPAIGN", "CREATE", "", async (name, sure) => { const state = newCampaign(name); if (!await saveCampaign(name, write(state), sure)) return false; this.#start(name, state, true); return true; });
  }
  #saveAs() {
    if (this.name == null) return;
    this.#ask("SAVE CAMPAIGN AS", "SAVE", this.name, async (name, sure) => {
      if (name === this.name) { this.#close(); this.#save(true); return true; }
      const { state } = this;
      if (!await saveCampaign(name, write(state), sure)) return false;
      this.name = name; this.#written = state; this.#close(); this.say("Saved."); this.render(); this.#later();
      return true;
    });
  }
  /** Pick a campaign to open. first: there is none yet, so the way out is back to the menu. */
  #load(first = false) {
    const list = el(".finds.glass", { tabIndex: -1 }, el("p", {}, "Loading...")), note = el("p.said", { role: "alert" }), out = first ? this.leave : this.#close;
    const open = async name => {
      note.textContent = "Loading...";
      try {
        const data = await loadCampaign(name), { state, lost } = read(data);
        await backUp(name, JSON.stringify(data));
        this.#start(name, state, true);
        if (lost) this.say(`${lost} cards left out: unknown or damaged.`);
      } catch (e) { note.textContent = e.message; }
    };
    savedCampaigns().then(all => list.replaceChildren(...(all.length ? all.map(c => el("button.map", { onclick: () => open(c.name) }, el("span", {}, c.name), el("span", {}, c.official ? "Official" : day(c.changed)))) : [el("p", {}, "No campaigns yet.")])), e => { list.replaceChildren(); note.textContent = e.message; });
    this.#show(panel("CAMPAIGNS", out, {}, list, note, el(".ends", {}, button("NEW", () => this.#new()), button(first ? "BACK" : "CANCEL", out))));
  }

  /* ---- a list to choose from, with a box to type in ---- */

  /** find(words) gives [{name, note, act}]. make: [{name(text), act(text)}], ways to add what isn't there. gone(): it has been closed. */
  choose(anchor, label, find, make = [], gone = null) {
    this.#shut();
    const input = el("input.glass", { type: "text", placeholder: label, spellcheck: false, "aria-label": label }), list = el(".found", {});
    let all = [], on = 0;
    const pick = i => { const it = all[i]; if (!it) return; const text = input.value.trim(); this.#shut(); if (it.make) this.group(() => it.make(text)); else it.act(); };
    const mark = () => [...list.children].forEach((b, i) => { b.classList.toggle("on", i === on); if (i === on) b.scrollIntoView({ block: "nearest" }); });
    const fill = () => {
      const text = input.value.trim(), found = find(text.toLowerCase());
      all = [...found.slice(0, MOST_FOUND), ...make.map(m => ({ name: m.name(text), note: "", make: m.act }))]; on = 0;
      list.replaceChildren(...all.map((it, i) => el("button" + (it.make ? ".make" : ""), { tabIndex: -1, onclick: () => pick(i) }, el("span", {}, it.name), el("span.note", {}, it.note))), ...(found.length > MOST_FOUND ? [el("p", {}, `${found.length - MOST_FOUND} more. Type to narrow it down.`)] : all.length ? [] : [el("p", {}, text || make.length ? "Nothing found." : "Type to search.")]));
      mark();
    };
    input.oninput = fill;
    input.onkeydown = e => {
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (by) { e.preventDefault(); on = Math.max(0, Math.min(all.length - 1, on + by)); mark(); } else if (e.key === "Enter") { e.preventDefault(); pick(on); } else if (e.key === "Tab") this.#shut();
    };
    this.popup = el(".popup.metal", {}, input, list);
    this.root.append(this.popup);
    fill();
    const a = anchor.getBoundingClientRect(), { width: w, height: h } = this.popup.getBoundingClientRect(), px = v => v / (this.percent / 100) + "px";
    Object.assign(this.popup.style, { left: px(Math.max(4, Math.min(a.left, innerWidth - w - 4))), top: px(a.bottom + h + 6 < innerHeight ? a.bottom + 2 : Math.max(4, a.top - h - 2)) });
    this.#at = anchor.dataset.at ?? null; this.#gone = gone;
    input.focus();
  }
  #shut() {
    if (!this.popup) return;
    this.popup.remove(); this.popup = null;
    this.#gone?.(); this.#gone = null;
    if (this.#at) this.root.querySelector(`[data-at="${CSS.escape(this.#at)}"]`)?.focus();
  }
  #search(anchor) {
    if (this.name == null) return;
    this.choose(anchor, "Search the campaign", words => search(this.state, words).map(c => ({ name: c.name || "Unnamed", note: placeOf(this, c), act: () => this.open(c.id, words) })));
  }

  /* ---- dragging ---- */

  /** Let a box be dragged by its grip among others of its kind, and dropped by them: drop(what was dragged, whether after this one). */
  drag(grip, box, kind, what, drop = null) {
    grip.addEventListener("pointerdown", e => { if (e.button === 0) this.#take(e, grip, box, kind, what); });
    if (drop) this.dropOn(box, kind, (from, after) => { if (from !== what) drop(from, after); });
    return box;
  }
  dropOn(box, kind, drop) { box.dataset.drop = kind; this.#drops.set(box, drop); }
  // By way of the pointer, because browsers disagree on what they let one drag
  #take(e, grip, box, kind, what) {
    const from = [e.clientX, e.clientY], along = kind === "tab";
    let moving = false, over = null, after = false, scroll = 0, timer = 0, y = 0;
    grip.setPointerCapture(e.pointerId);   // at once: a quick move leaves a small grip behind
    const mark = () => { over?.classList.remove("before", "after"); };
    const find = (x, y) => {
      mark();
      over = document.elementsFromPoint(x, y).map(t => t.closest?.("[data-drop]")).find(t => t && t.dataset.drop === kind && this.#drops.has(t)) ?? null;
      if (!over) return;
      const r = over.getBoundingClientRect();
      after = along ? x > r.left + r.width / 2 : y > r.top + r.height / 2;
      if (over !== box) over.classList.add(after ? "after" : "before");
    };
    const move = e => {
      if (!moving && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5) return;
      if (!moving) { moving = true; box.classList.add("dragged"); this.root.classList.add("dragging"); timer = setInterval(() => { if (scroll) { this.main.scrollTop += scroll; find(from[0], y); } }, 30); }
      const r = this.main.getBoundingClientRect(); y = e.clientY; from[0] = e.clientX;
      scroll = along ? 0 : y < r.top + 40 ? -14 : y > r.bottom - 40 ? 14 : 0;
      find(e.clientX, y);
    };
    const end = e => {
      grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", end); grip.removeEventListener("pointercancel", end);
      clearInterval(timer);
      if (!moving) return;
      mark(); box.classList.remove("dragged"); this.root.classList.remove("dragging");
      grip.addEventListener("click", e => { e.stopImmediatePropagation(); e.preventDefault(); }, { capture: true, once: true });   // letting go is no click
      setTimeout(() => { if (e.type === "pointerup" && over?.isConnected && over !== box) this.#drops.get(over)(what, after); });
    };
    grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", end); grip.addEventListener("pointercancel", end);
  }
  /** Put a card before or after another in the order they are shown in. */
  place(id, other, after, shown) { const next = shown[shown.indexOf(other) + 1]; if (after && next === id) return; this.#set(reorder(this.state, id, after ? next ?? this.#behind(other) : other)); this.render(); }
  #behind(id) { const { cards } = this.state; return cards[cards.findIndex(c => c.id === id) + 1]?.id ?? null; }

  /* ---- drawing ---- */

  /** Do something now, and again whenever somebody types. */
  live(act) { this.#live.push(act); act(); }

  render() {
    const was = document.activeElement, inside = this.root.contains(was), at = this.focusNext ?? (inside ? was.dataset?.at : null), rich = inside && was.classList.contains("rich"), sel = this.focusNext || !inside ? null : rich ? chosen(was) : was.type === "text" ? [was.selectionStart, was.selectionEnd] : null, top = this.main.scrollTop, left = this.tabs.scrollLeft;
    this.focusNext = null;
    this.#live = [];
    if (this.area && !cardOf(this.state, this.area)) this.area = null;
    for (const part of [this.tabs, this.side, this.main]) part.hidden = this.name == null;
    if (this.name == null) return;
    this.title.textContent = this.name;
    this.live(() => { this.tabs.replaceChildren(...this.#tabs()); this.side.replaceChildren(...this.#side()); });
    this.main.replaceChildren(...this.#page());
    this.main.scrollTop = top; this.tabs.scrollLeft = left;
    const to = at && this.root.querySelector(`[data-at="${CSS.escape(at)}"]`);
    if (to) { to.focus({ preventScroll: true }); if (sel) rich ? choose(to, sel) : to.setSelectionRange(...sel); to.scrollIntoView({ block: "nearest" }); }
  }

  get page() { const all = this.area ? AREA_PAGES : CAMPAIGN_PAGES; return all.find(p => p.key === this.pages.get(this.area)) ?? all[0]; }
  /** Go to a tab and a page. */
  go(area, page) { this.#shut(); this.area = area; if (page) this.pages.set(area, page); this.render(); this.main.scrollTop = 0; }
  /** Go to a card, wherever it is. words: what was searched for, to find the right page of an area. */
  open(id, words = "") {
    const card = cardOf(this.state, id);
    if (!card) return;
    this.opened.add(id);
    this.filters = {};
    if (card.type === "area") return this.go(id, words && !card.name.toLowerCase().includes(words) ? AREA_PAGES.find(p => p.form && holds(card, pageFields(p.key, card), words))?.key ?? "overview" : "overview");
    this.go(card.area ?? null, (card.area ? AREA_PAGES : CAMPAIGN_PAGES).find(p => p.type === card.type).key);
    const at = this.main.querySelector(`[data-card="${id}"]`);
    at?.scrollIntoView({ block: "start" });
    at?.querySelector(".head")?.focus({ preventScroll: true });
  }

  #tabs() {
    const at = (e, key) => { e.dataset.at = key; return e; }, shown = [];
    const tab = area => {
      const color = COLORS.includes(area.color) ? area.color : "";
      const b = at(grabbable("div.tab" + (this.area === area.id ? ".on" : ""), { onclick: () => this.go(area.id) }, el("span", {}, area.name || "Unnamed")), "tab|" + area.id);
      if (color) b.style.setProperty("--tab", color);
      shown.push(area.id);
      return this.drag(b, b, "tab", area.id, (from, after) => this.place(from, area.id, after, shown));
    };
    const archive = areasOf(this.state).filter(a => a.archived);
    return [at(el("button.tab" + (this.area ? "" : ".on"), { onclick: () => this.go(null) }, el("span", {}, "Campaign")), "tab|"), ...openAreas(this.state).map(tab), at(el("button.tab.new", { title: "New area", "aria-label": "New area", onclick: () => this.#newArea() }, "+"), "newArea"),
      ...(archive.length ? [at(button(`Archive (${archive.length})`, e => this.choose(e.currentTarget, "Archived areas", words => archive.filter(a => a.name.toLowerCase().includes(words)).map(a => ({ name: a.name, note: "", act: () => this.open(a.id) })))), "archive")] : [])];
  }
  #side() {
    const area = this.area && cardOf(this.state, this.area), { page } = this, wrong = warnings(this.state), at = (e, key) => { e.dataset.at = key; return e; };
    const entry = p => {
      const cards = p.type ? this.state.cards.filter(c => c.type === p.type && (!area || c.area === area.id)) : p.form === "area" ? [area] : [], bad = cards.reduce((n, c) => n + (wrong.get(c.id) ?? []).filter(w => p.type || p.key === "overview" !== w.startsWith(p.title + ":") && (p.key !== "overview" || !AREA_PAGES.some(o => w.startsWith(o.title + ":")))).length, 0);
      return at(el("button.entry" + (p === page ? ".on" : ""), { onclick: () => this.go(this.area, p.key) }, el("span", {}, p.title), ...(bad ? [el("b.warned", { title: bad === 1 ? "1 warning" : bad + " warnings" }, "!" + bad)] : []), el("span.count", {}, p.type && cards.length ? String(cards.length) : "")), "page|" + p.key);
    };
    const tools = area ? [el(".areaTools", {},
      el(".colors", { role: "group", "aria-label": "Tab color" }, ...COLORS.map((c, i) => at(el("button" + ((area.color ?? "") === c ? ".on" : ""), { title: c ? "Tab color " + i : "No color", "aria-label": c ? "Tab color " + i : "No color", style: { background: c || "#3a3129" }, onclick: () => this.edit(area.id, ["color"], c || undefined) }), "color|" + i))),
      at(button("Duplicate area", () => { const [state, id] = duplicate(this.state, area.id); this.#set(state); this.go(id, "overview"); }), "again"), at(button(area.archived ? "Restore area" : "Archive area", () => { this.edit(area.id, ["archived"], area.archived ? undefined : true); this.say(area.archived ? "Restored." : "Archived. It is at the end of the tabs."); }), "shelve"), at(button("Delete area", () => this.delete(area.id)), "delete"))] : [];
    return [...(area ? AREA_PAGES : CAMPAIGN_PAGES).map(entry), ...tools];
  }

  #newArea() {
    const input = el("input.glass.long", { type: "text", maxLength: 100, "aria-label": "Name", placeholder: "Name" });
    const done = () => { this.#close(); this.go(this.make("area", { name: input.value.trim() || "New area" }), "overview"); };
    input.onkeydown = e => { if (e.key === "Enter") done(); };
    this.#show(panel("NEW AREA", this.#close, {}, input, el(".ends", {}, button("CREATE", done), button("CANCEL", this.#close))));
  }

  /** Delete a card. If it is in use, or takes others along, ask first. */
  delete(id) {
    const card = cardOf(this.state, id), gone = goesWith(this.state, id), ids = new Set(gone.map(c => c.id)), uses = gone.flatMap(c => usesOf(this.state, c.id)).filter(u => !ids.has(u.from.id));
    const go = () => { this.#close(); this.#set(remove(this.state, id)); this.render(); this.say(`${card.name || "Card"} deleted. ${CTRL}Z brings it back.`); };
    if (!uses.length && gone.length === 1) return go();
    this.#show(panel("DELETE", this.#close, {}, el("p", {}, `Delete ${card.name || "this card"}${gone.length > 1 ? ` and the ${gone.length - 1} card${gone.length > 2 ? "s" : ""} in it` : ""}?`), ...(uses.length ? [el("p", {}, "It will be taken out of:"), el(".finds.glass.short", {}, ...uses.map(u => el("p", {}, `${u.from.name || "Unnamed"} (${u.label})`)))] : []), el(".ends", {}, button("DELETE", go), button("CANCEL", this.#close))));
  }

  /* ---- pages ---- */

  #page() {
    const { page } = this, area = this.area && cardOf(this.state, this.area), title = text => el("h2", {}, text);
    if (page.form === "info") return [title("Campaign"), el(".fields", {}, ...form(this, null, [], this.state.info, INFO)), this.#areas()];
    if (page.form === "world") return [title(page.title), worldPage(this)];
    const prompt = page.prompt ? [el("p.prompt", {}, page.prompt)] : [];
    if (page.form === "area" && page.key !== "overview") {
      const parts = [...(FACTS[page.key] ? [FACTS[page.key](this, area)] : []), el(".fields", {}, ...form(this, area.id, [], area, pageFields(page.key, area)))];
      return [title(page.title), ...prompt, this.#warned(area, page.title), ...(page.key === "checklist" ? parts.reverse() : parts)];
    }
    if (page.form === "area") return [title(page.title), this.#warned(area), el(".fields", {}, this.#name(area), ...form(this, area.id, [], area, pageFields("overview", area))), this.#uses(area)];
    if (page.type === "quest") return [title(page.title), ...questPage(this, area)];
    if (area) return [title(page.title), ...prompt, ...(TYPES[page.type].kinds ?? [[null, null, null]]).map(([kind, , plural]) => this.section(area, page.type, kind, plural))];
    if (page.type === "character") return [title(page.title), ...this.everywhere(page.type)];
    return [title(page.title), ...prompt, this.section(null, page.type, null, null)];
  }
  /** Cards from all areas, sorted by them. keep: which. */
  everywhere(type, keep = () => true) {
    const parts = areasOf(this.state).map(a => [a, this.state.cards.filter(c => c.type === type && c.area === a.id && keep(c))]).filter(([, cards]) => cards.length);
    return parts.length ? parts.map(([a, cards]) => el("section.kind", {}, el("h3", {}, link(this, a.id)), ...this.cards(cards, type + a.id))) : [el("p.none", {}, "None.")];
  }

  /** All cards of a type, and of one kind if there are several, with a button for more. */
  section(area, type, kind, heading, keep = () => true) {
    const all = this.state.cards.filter(c => c.type === type && (!area || c.area === area.id) && (!kind || c.kind === kind)), cards = all.filter(keep), one = (TYPES[type].kinds?.find(k => k[0] === kind)?.[1] ?? TYPES[type].name).replace(/^[A-Z](?=[a-z])/, l => l.toLowerCase());
    const make = () => { const id = this.make(type, { ...(area ? { area: area.id } : {}), ...(kind ? { kind } : {}) }); this.opened.add(id); this.filters = {}; this.focusNext = id + "|name"; this.render(); this.root.querySelector(`[data-at="${id}|name"]`)?.select(); };
    return el("section.kind", {}, ...(heading ? [el("h3", {}, heading)] : []), ...this.cards(cards, type + (kind ?? "")), ...(cards.length < all.length ? [el("p.none", {}, `${all.length - cards.length} hidden by the filters.`)] : []),
      el(".more", {}, el("button.add", { onclick: make }, "+ New " + one)));
  }
  /** Cards can be dragged about within their group. */
  cards(cards, kind) { return ranked(cards).flatMap(([rank, group]) => { const shown = group.map(c => c.id); return group.map(c => this.card(c, kind + rank, shown)); }); }

  card(card, kind, shown) {
    const open = this.opened.has(card.id), name = el("b", {}), about = el("span.about", {}), bad = el("b.warned", {});
    this.live(() => { const c = cardOf(this.state, card.id), n = warnings(this.state).get(c.id)?.length ?? 0; name.textContent = (["front", "ending"].includes(c.type) ? shown.indexOf(c.id) + 1 + ". " : "") + (c.name || "Unnamed"); about.textContent = this.summary(c); bad.textContent = n ? "!" + n : ""; });
    const head = el("button.head", { "aria-expanded": String(open), onclick: () => { if (!this.opened.delete(card.id)) this.opened.add(card.id); this.render(); } }, name, about, bad);
    head.dataset.at = card.id + "|head";
        const grip = grabbable("span.grip", { title: "Drag, or press Up or Down", "aria-label": "Move", onkeydown: e => { const by = { ArrowUp: -1, ArrowDown: 1 }[e.key], other = by && shown[shown.indexOf(card.id) + by]; if (by) e.preventDefault(); if (other) this.place(card.id, other, by > 0, shown); } }, "\u2261");
    grip.dataset.at = card.id + "|grip";
    const box = el(".card" + (open ? ".open" : ""), {}, el(".top", {}, grip, head), ...(open ? [this.#body(card)] : []));
    box.dataset.card = card.id;
    return this.drag(grip, box, "card|" + kind, card.id, (from, after) => this.place(from, card.id, after, shown));
  }
  summary(c) {
    const at = id => id ? nameOf(this.state, id) : null, part = {
      quest: () => questSummary(this, c), character: () => [c.kind === "major" && (c.significance ?? SIGNIFICANCE[0]), c.role, at(c.faction)], location: () => [at(c.inside) && "in " + at(c.inside), c.size],
      flag: () => [`${c.stages?.length ?? 0} stages`], front: () => [plain(c.goal)], ending: () => [c.otherwise ? "When nothing else fits" : c.when?.length && `${c.when.length} condition${c.when.length > 1 ? "s" : ""}`, c.narration && minutes(readingTime(c.narration)) + " aloud"],
      sound: () => [c.track && TRACKS[c.track], c.sort, c.distance, at(c.location)], map: () => [c.saved, c.pins?.length && `${c.pins.length} pin${c.pins.length > 1 ? "s" : ""}`], item: () => [c.forQuest && "Quest item"], creature: () => [c.xp && c.xp + " XP", c.npc && "Can be NPC"]
    }[c.type]?.() ?? [];
    return part.filter(Boolean).join(" \u00b7 ");
  }

  #name(card) {
    const input = el("input.glass", { type: "text", value: card.name, maxLength: 200, "aria-label": "Name", oninput: () => this.edit(card.id, ["name"], input.value, true) });
    input.dataset.at = card.id + "|name";
    const roll = () => { const c = cardOf(this.state, card.id), R = rng(1 + Math.floor(Math.random() * 1e9)); this.edit(c.id, ["name"], fullName(R, ["Female", "Male"].includes(c.sex) ? c.sex : R.pick(["Female", "Male"]), this.state.cards.filter(o => o.type === "character").flatMap(o => o.name.split(" "))).join(" ")); };
    const dice = el("button.add", { title: "A colonial American name", onclick: roll }, "Random"); dice.dataset.at = card.id + "|dice";
    return el(".field.name", {}, el("span.label", {}, "Name"), el(".picks", {}, input, ...(card.type === "character" ? [dice] : [])));
  }
  /** page: only what is wrong there. */
  #warned(card, page = null) {
    const box = el("ul.warnings", { role: "status" });
    this.live(() => { const all = (warnings(this.state).get(card.id) ?? []).filter(w => !page || w.startsWith(page + ":")); box.hidden = !all.length; box.replaceChildren(...all.map(w => el("li", {}, w))); });
    return box;
  }
  #uses(card) {
    const uses = usesOf(this.state, card.id), words = { sets: "sets it", checks: "checks it", starts: "starts it", before: "needs it first" };
    if (!uses.length && (["front", "ending", "map"].includes(card.type) || (card.type === "quest" && card.kind !== "main"))) return "";   // nothing links to these
    return el(".uses", {}, el("span.label", {}, "Used in"), ...(uses.length ? uses.map(u => el("span.chip", {}, link(this, u.from.id), el("span.note", {}, card.type === "character" && u.role === "starts" ? "started by them" : words[u.role] ?? u.label))) : [el("span.note", {}, "Nowhere yet")]));
  }
  #body(card) {
    const act = (text, key, onclick) => { const b = button(text, onclick); b.dataset.at = card.id + "|" + key; return b; };
    const all = fieldsOf(card), k = all.findIndex(f => f.head || f.kind === "text"), fill = fields => form(this, card.id, [], card, fields);
    const fields = card.type === "character" ? [el(".person", {}, portrait(this, card), el(".fields", {}, this.#name(card), ...fill(all.slice(0, k)))), el(".fields", {}, ...fill(all.slice(k)))] : [el(".fields", {}, this.#name(card), ...fill(all))];
    return el(".body", {}, this.#warned(card), ...fields,
      this.#uses(card),
      el(".ends", {}, ...(card.type === "character" && card.kind === "companion" ? [act("Make a quest of it", "quest", () => this.#joining(card.id))] : []),
        act("Duplicate", "again", () => { const [state, id] = duplicate(this.state, card.id); this.#set(state); this.opened.delete(card.id); this.opened.add(id); this.focusNext = id + "|name"; this.render(); }), act("Delete", "delete", () => this.delete(card.id))));
  }
  // A quest to get a companion to join
  #joining(id) {
    const c = cardOf(this.state, id), quest = this.make("quest", { name: `Recruit ${c.name}`, area: c.area, initiator: id });
    this.open(quest);
  }

  #areas() {
    const wrong = warnings(this.state), all = areasOf(this.state);
    return el("section.kind", {}, el("h3", {}, "Areas"), ...(all.length ? [el("table", {}, el("tr", {}, ...["Area", "Locations", "Characters", "Quests", "Warnings"].map(t => el("th", {}, t))),
      ...all.map(a => { const cards = goesWith(this.state, a.id), count = type => el("td", {}, String(cards.filter(c => c.type === type).length || "")), bad = cards.reduce((k, c) => k + (wrong.get(c.id)?.length ?? 0), 0); return el("tr", {}, el("td", {}, link(this, a.id), a.archived ? " (archived)" : ""), count("location"), count("character"), count("quest"), el("td" + (bad ? ".warned" : ""), {}, String(bad || ""))); }))] : []),
      el(".more", {}, el("button.add", { onclick: () => this.#newArea() }, "+ New area")));
  }
}
