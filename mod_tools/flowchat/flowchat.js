import { el } from "../../game/dom.js";
import { panel } from "../../game/panels.js";
import { Browser } from "./browser.js";
import { Canvas, ZOOM } from "./canvas.js";
import { floatProblems, problems } from "./check.js";
import { parse } from "./context.js";
import { baseOf, folderOf, loadContext, loadDialogue, saveContext, saveDialogue } from "./files.js";
import { Floats } from "./floats.js";
import { Doc } from "./model.js";
import { Play } from "./play.js";
import { COLORS, DASH, HEX, KINDS, LONGEST, SHORTEST, prefs, set } from "./preferences.js";
import { dragging } from "./reorder.js";
import { GROUP_HEAD, GROUP_PAD, drawWire, forget, groupFoot, titleWidth } from "./render.js";
import { number } from "./widgets.js";
import { SyncButton } from "../sync.js";

const MAC = /^Mac/.test(navigator.platform ?? ""), CTRL = MAC ? "\u2318" : "Ctrl+", MOST_WARNINGS = 15, FLOATS = [80, 200];
// Six across: three rows of hues from pale to dark, then grays and a few extras
const PALETTE = "f2a0a0 f5c78e f0e68c a8d8a0 9cc9f0 cfaee8 e05252 e8893a e0c23a 5cb85c 4a90d9 a066d0 a83232 b0602a 8f7d1e 3d7a45 3a5f8f 6b4596 e6e6e6 a8a8a8 6e6e6e 5a3a24 1f7a7a c2407f".split(" ").map(c => "#" + c);
const HELP = [["Click node", "Open"], ["Click name bar", "Select"], ["Double-click name bar or group title", "Rename"], ["Esc, or click empty space", "Close"], ["Enter, in a response", "Next response"], ["Drag a response's number", "Reorder"], ["Drag socket to a node", "Link"], ["Drag socket to empty space", "New node"], ["Drag wire off its input", "Unlink"], ["Right-click", "Node, wire and canvas menus"], ["Shift+A", "Add node"], ["Shift+D", "Duplicate selected"], ["Drag, Shift+click", "Select several"], [CTRL + "J", "Group selected"], ["Drag node in or out of a group", "Add, remove"], ["Triangle on group", "Collapse, expand"], ["Square on group", "Color"], ["Delete", "Delete selected"], [`${CTRL}Z / ${CTRL}Y`, "Undo / redo"], ["Wheel", "Zoom"], ["Drag bottom right corner", "Resize node"], ["Middle-drag, Space+drag", "Pan"], ["Home", "Show all"]];
const TIP = "Use <PC> in dialogue if you want the NPC to refer to the player character by name.";
const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const button = (text, onclick, more = {}) => el("button.word", { onclick, ...more }, text);
let style = null;
/** The style sheet, loaded the first time the editor opens. */
const styled = () => style ??= new Promise((done, fail) => document.head.append(el("link", { rel: "stylesheet", href: new URL("flowchat.css", import.meta.url).href, onload: done, onerror: () => { style = null; fail(new Error("Can't load the dialogue editor.")); } })));

/** Open the dialogue editor. Resolves to a screen. leave() is called to go back. */
export async function openFlowchat(leave) { await styled(); return new Flowchat(leave); }

/** Flowchat, the dialogue editor: a screen of its own. */
class Flowchat {
  opaque = true;                  // nothing behind it needs to be drawn
  mac = MAC; ctrl = CTRL;
  doc = new Doc();
  page = "dialogue";              // or "floats"
  universal = [];                 // the universal context of float speech, as last read
  box = null; popup = null;       // an open window, and a menu
  bugs = null;                    // the list of problems, if it is open
  #shutBy = null; #back = null;

  constructor(leave) {
    this.leave = leave;
    const only = (page, ...buttons) => buttons.map(b => { b.dataset.page = page; return b; });
    this.name = el("span.file", {}); this.said = el("span.said", { role: "status" }); this.count = el("span.count", {});
    this.canvas = new Canvas(this); this.floats = new Floats(this);
    this.sync = new SyncButton(() => this.doc.name && `dialogues/${this.doc.name}.txt`);
    this.bar = el(".toolbar.metal", {},
      this.#menuButton("File", () => [["New", () => this.newFile(), "Alt+N"], ["Open...", () => this.askOpen(), CTRL + "O"], null, ["Save", () => this.save(), CTRL + "S"], ["Save as...", () => this.saveAs(), CTRL + "Shift+S"]]),
      this.#menuButton("Edit", () => [["Undo", this.doc.past.length && (() => this.undo()), CTRL + "Z"], ["Redo", this.doc.future.length && (() => this.redo()), CTRL + "Y"], null, ["Preferences", [["Socket colors...", () => this.#socketColors()], ["Wire dash length...", () => this.#dashLength()]]]]),
      this.#menuButton("Tools", () => this.page === "floats"
        ? [["Sort by context", () => this.floats.sort()], ["Collapse all", () => this.floats.collapseAll(true)], ["Expand all", () => this.floats.collapseAll(false)], ["Debug", () => this.findBugs()]]
        : [["Arrange", () => this.arrange()], ["Group selected", this.canvas.selection.size && (() => this.canvas.groupSelected()), CTRL + "J"], ["Group node rename", this.canvas.groups.size && (() => this.canvas.renameFromGroups())], ["Debug", () => this.findBugs()]]),
      ...only("dialogue", this.#tool("+ NPC node", () => this.canvas.addNode(), { title: "Shift+A" }), this.#tool("Test-run", () => this.testRun(), { title: "Play the dialogue" })),
      ...only("floats", this.#tool("+ Float speech set", () => this.floats.add())),
      this.#tool("Universal context", () => this.editUniversal(this.page), { title: "Shared by all dialogues" }),
      this.name, this.said, this.count, this.sync.root, this.#zoomer(), this.#tool("Help", () => this.help(), { title: "F1" }), button("EXIT", () => this.exit()));
    const field = (key, name, size) => { const box = this.fields[key] = el("input.glass", { type: "text", size, spellcheck: false, oninput: () => { this.doc.checkpoint(key); this.doc.d[key] = box.value; this.changed(); }, onkeydown: e => { if (e.key === "Enter") this.focusPage(); } }); return el("label.field", {}, name, box); };
    this.fields = {};
    this.tabs = [["dialogue", "Dialogue"], ["floats", "Float speech"]].map(([page, name]) => Object.assign(el("button.tab", { role: "tab", onclick: () => this.showPage(page) }, el("span", {}, name)), { page }));
    this.side = el(".bugs.metal", { hidden: true, role: "region", "aria-label": "Debug" });
    this.root = el(".screen.flowchat.metal", {
      onkeydown: e => e.stopPropagation(), oncontextmenu: e => { if (!e.target.closest("input, textarea")) e.preventDefault(); }
    }, this.bar, el(".tabs", {}, el("span.sheets", { role: "tablist" }, ...this.tabs), field("title", "Dialogue", 26), field("npc_name", "NPC", 16)), this.canvas.root, this.floats.root, this.side);
    this.root.addEventListener("pointerdown", e => this.#outside(e), true);
    try { this.root.style.setProperty("--barZoom", (Number(localStorage.getItem("johnson-designer-zoom")) || 100) / 100); } catch { /* storage may be turned off */ }   // as large as the campaign designer's
    this.listeners = [["keydown", e => this.#key(e)], ["keyup", e => { if (e.key === " ") this.canvas.space = false; }], ["blur", () => { this.canvas.space = false; }], ["beforeunload", e => { if (this.doc.dirty) e.preventDefault(); }]];
    for (const [name, act] of this.listeners) window.addEventListener(name, act, true);
    this.showPage("dialogue", true);
    this.#show();
    this.#begin();
  }
  dispose() {
    for (const [name, act] of this.listeners) window.removeEventListener(name, act, true);
    this.canvas.dispose();
    this.sync.dispose();
  }
  key() {}                        // see #key

  /** Go on with the dialogue that was open last. */
  async #begin() {
    this.readUniversal("floats");
    await this.canvas.ready;
    if (prefs.last != null && await this.#open(prefs.last, true)) return;
    this.canvas.openNode(this.doc.d.start);
  }

  /* ---- the toolbar ---- */

  #tool(text, act, more) { return button(text, () => { this.canvas.finishRename(); act(); }, more); }
  #menuButton(title, entries) { const b = this.#tool(title, () => this.menu(b, entries()), { "aria-haspopup": "menu" }); return b; }
  /** For the nodes, or for the sets of float speech: each page has its own. */
  #zoomer() {
    this.slider = el("input", { type: "range", step: 5, "aria-label": "Zoom", oninput: () => this.#zoom(Number(this.slider.value)) });
    this.shown = button("", () => this.#zoom(100), { title: "Back to 100%" });
    return el("span.zoom", { title: "Zoom" }, el("span.word", {}, "Zoom"), this.slider, this.shown);
  }
  #zoom(percent) { if (this.page === "dialogue") return this.canvas.zoomTo(percent / 100); set({ floatZoom: percent }); this.zoomed(); }
  /** Show how large things are now. */
  zoomed() {
    if (!this.slider) return;
    const nodes = this.page === "dialogue", percent = Math.round(nodes ? this.canvas.zoom * 100 : prefs.floatZoom);
    [this.slider.min, this.slider.max] = nodes ? ZOOM.map(z => z * 100) : FLOATS;
    this.slider.value = percent;
    this.shown.textContent = percent + "%";
    this.floats.root.style.setProperty("--zoom", prefs.floatZoom / 100);
  }

  /* ---- menus, and other things that lie on top ---- */

  /** Show something next to an element or a rectangle, until a press elsewhere or Escape. Returns whether it did: a second click on what opened it only closes it. */
  pop(anchor, what) {
    if (this.#shutBy && this.#shutBy === anchor) { this.#shutBy = null; return false; }
    this.shut();
    this.#back = document.activeElement;
    this.popup = Object.assign(el(".popup.metal", {}, what), { anchor });
    this.root.append(this.popup);
    const a = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor, { width: w, height: h } = this.popup.getBoundingClientRect(), below = a.bottom + 2 + h < innerHeight - 4;
    Object.assign(this.popup.style, { left: Math.max(4, Math.min(a.left, innerWidth - w - 4)) + "px", top: (below ? a.bottom + (a.height ? 2 : 0) : Math.max(4, Math.min(a.top - h - 2, innerHeight - h - 4))) + "px" });
    return true;
  }
  shut() {
    if (!this.popup) return;
    this.popup.remove(); this.popup = null;
    if (this.#back?.isConnected) this.#back.focus({ preventScroll: true });
  }
  #outside(e) {
    this.#shutBy = null;
    if (!this.popup || this.popup.contains(e.target)) return;
    const { anchor } = this.popup;
    this.shut();
    if (anchor instanceof Element && anchor.contains(e.target)) this.#shutBy = anchor; else if (this.canvas.root.contains(e.target)) e.stopPropagation();   // this press only closes the menu
  }
  /**
   * entries: [text, act, note], a heading, or null for a line between them. Without act it can't be chosen; a list of entries in its place opens beside it.
   * on: the one to begin with. look: "plain" for what the user wrote themself, which is shown as in a text box.
   */
  menu(anchor, entries, on = -1, look = "") {
    let beside = null, begun = false;   // beside: the list that is open next to another
    const fold = () => { beside?.list.remove(); beside?.from.setAttribute("aria-expanded", "false"); beside = null; };
    const unfold = (from, entries) => {
      if (beside?.from !== from) {
        fold();
        const list = make(entries, from), a = from.getBoundingClientRect();
        list.classList.add("beside", "metal");
        beside = { list, from };
        from.setAttribute("aria-expanded", "true");
        this.popup.append(list);
        const { width: w, height: h } = list.getBoundingClientRect();
        Object.assign(list.style, { left: (a.right + w < innerWidth - 4 ? a.right : Math.max(4, a.left - w)) + "px", top: Math.max(4, Math.min(a.top - 4, innerHeight - h - 4)) + "px" });
      }
      return beside.list;
    };
    const first = list => list.querySelector("button:enabled")?.focus();
    const item = ([text, act, note], nested) => {
      const more = Array.isArray(act) ? act : null;
      const b = el("button", { role: "menuitem", disabled: !act, onclick: () => { if (more) return first(unfold(b, more)); this.shut(); act(); }, onfocus: () => { if (!begun) return; if (more) unfold(b, more); else if (!nested) fold(); }, onpointermove: () => { if (document.activeElement !== b) b.focus({ preventScroll: true }); else if (more) unfold(b, more); } },
        el("span", {}, text), ...(more ? [el("kbd", {}, "\u25b8")] : note ? [el("kbd", {}, note)] : []));
      if (more) { b.setAttribute("aria-haspopup", "menu"); b.setAttribute("aria-expanded", "false"); }
      b.open = more && (() => first(unfold(b, more)));
      return b;
    };
    const make = (entries, from = null) => {
      const list = el(".entries" + (look && "." + look), { role: "menu" }, ...entries.map(e => !e ? el("hr", {}) : typeof e === "string" ? el("p", {}, e) : item(e, from)));
      list.onkeydown = e => {
        const all = [...list.querySelectorAll("button:enabled")], i = all.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowUp: i < 0 ? all.length - 1 : i - 1, Home: 0, End: all.length - 1 }[e.key];
        if (e.key === "Tab") { e.preventDefault(); this.shut(); }
        if (e.key === "ArrowRight" && all[i]?.open) { e.preventDefault(); all[i].open(); }
        if (e.key === "ArrowLeft" && from) { e.preventDefault(); from.focus(); fold(); }
        if (to != null) { e.preventDefault(); all.at(to % all.length)?.focus(); }
      };
      return list;
    };
    const list = make(entries);
    if (!this.pop(anchor, list)) return;
    if (on >= 0) list.children[on]?.focus(); else first(list);
    begun = true;
  }
  /** choose() gets "#rrggbb", or "" for the default. */
  colorMenu(anchor, current, choose) {
    const pick = color => { this.shut(); choose(color); };
    const own = el("input", { type: "color", value: current || "#3a5f8f", onchange: () => pick(own.value) });
    this.pop(anchor, el(".palette", {}, ...PALETTE.map(c => el("button.swatch" + (c === current ? ".on" : ""), { title: c, "aria-label": c, style: { background: c }, onclick: () => pick(c) })), button("Default", () => pick("")), button("RGB...", () => own.click()), own));
  }
  show(box) { this.close(); this.#back = document.activeElement; this.box = box; this.root.append(box.root); (box.root.querySelector("input[type=text], textarea") ?? box.first ?? box.root.querySelector(".ends button"))?.focus(); }
  close = () => { this.box?.root.remove(); this.box = null; };
  /** Say something that has to be seen. */
  tell(title, texts) { this.show(panel(title, this.close, {}, el(".told", {}, ...texts.map(t => el("p", {}, t))), el(".ends", {}, button("CLOSE", this.close)))); }

  /* ---- the two pages ---- */

  showPage(page, always = false) {
    if (page === this.page && !always) return;
    this.canvas.finishRename();
    this.page = page;
    this.canvas.root.hidden = page !== "dialogue"; this.floats.root.hidden = page !== "floats";
    for (const b of this.bar.querySelectorAll("[data-page]")) b.hidden = b.dataset.page !== page;
    for (const t of this.tabs) { t.classList.toggle("on", t.page === page); t.setAttribute("aria-selected", t.page === page); }
    this.zoomed();
    this.#showCount();
    this.focusPage();
    this.#findAgain();
  }
  focusPage() { (this.page === "floats" ? this.floats : this.canvas).focus(); }
  #showCount() {
    const { d } = this.doc;
    this.count.textContent = this.page === "floats" ? many(d.floats.length, "set") + " · " + many(d.floats.flatMap(f => f.strings).filter(s => s.trim()).length, "string") : `${many(d.nodes.length, "node")} · ${this.doc.looseEnds()} unlinked`;
  }

  /* ---- state ---- */

  say(text) { this.said.textContent = this.said.title = text; }
  #showName() { this.name.textContent = this.name.title = (this.doc.dirty ? "*" : "") + (this.doc.name ?? "untitled"); }
  /** Call after every change to the dialogue. */
  changed() {
    this.#showName();
    this.#showCount();
    this.say("");
    this.canvas.viewChanged();
    this.canvas.panel?.showName(this.canvas.panel.id);      // its group or color may have changed
    this.#findAgain();
  }
  /** Show another dialogue, or another state of this one. */
  #show() {
    for (const key in this.fields) if (this.fields[key].value !== this.doc.d[key]) this.fields[key].value = this.doc.d[key];
    this.canvas.rebuild();
    this.floats.rebuild();
    this.focusPage();
    this.changed();
  }
  undo() { this.#step(() => this.doc.undo()); }
  redo() { this.#step(() => this.doc.redo()); }
  #step(act) {
    const was = this.doc.d, differs = (...keys) => keys.some(k => JSON.stringify(was[k]) !== JSON.stringify(this.doc.d[k]));
    if (this.canvas.dragging || !act()) return;
    if (differs("floats")) this.showPage("floats"); else if (differs("nodes", "groups", "start", "start_mood")) this.showPage("dialogue");     // where the change is
    this.#show();
  }
  arrange() {
    this.canvas.closeNode();
    this.doc.arrange(n => { const g = this.canvas.closed(n); return [g.w, Math.round(g.h)]; }, g => titleWidth(g.title), groupFoot, { pad: GROUP_PAD, head: GROUP_HEAD });
    this.changed();
    this.canvas.fit();
  }
  testRun(start = this.doc.d.start) { const play = new Play(this, start, () => { this.close(); this.focusPage(); }); this.show(play); play.box.focus({ preventScroll: true }); }

  /* ---- the list of problems, which keeps up with changes ---- */

  findBugs() { this.side.hidden = !this.side.hidden; this.bugs = null; this.#findAgain(); }
  #findAgain() {
    if (this.side.hidden) return;
    const title = id => this.doc.floatSet(id).title || "(untitled)", floats = this.page === "floats";
    const found = floats ? floatProblems(this.doc.d).map(([id, kind, i, text]) => ({ where: title(id), text, go: () => this.floats.goTo(id, kind, i) })) : problems(this.doc.d).map(([id, i, text]) => ({ where: id ?? "Dialogue", text, go: id != null && (() => this.canvas.goTo(id, i)) }));
    const now = JSON.stringify([floats, found]);
    if (now === this.bugs) return;
    this.bugs = now;
    this.side.replaceChildren(el(".top", {}, el("b", {}, found.length ? many(found.length, "problem") : "No problems found"), button("CLOSE", () => this.findBugs())),
      el(".found.glass", {}, ...found.map(f => el("button", { disabled: !f.go, onclick: () => f.go() }, el("span", { title: f.where }, f.where), el("span", {}, f.text)))));
  }

  /* ---- universal context ---- */

  // There are two lists, one for each page: "dialogue" and "floats"
  #lists = { dialogue: [], floats: [] };
  /** Read anew each time, so that edits made elsewhere show up. */
  async readUniversal(page) { try { this.#lists[page] = parse(await loadContext(page)); } catch { /* as it was, then */ } this.universal = this.#lists.floats; return this.#lists[page]; }
  async editUniversal(page) {
    let text;
    try { text = await loadContext(page); } catch (e) { return this.say(e.message); }
    const box = el("textarea.glass", { value: text, spellcheck: false, "aria-label": "Universal context" }), note = el("p.said", { role: "alert" });
    const save = async () => {
      try { await saveContext(page, box.value.trimEnd() + "\n"); } catch (e) { note.textContent = e.message; return; }
      this.close();
      await this.readUniversal(page);
      if (page === "floats") this.floats.rebuild();
      this.say("Saved.");
    };
    this.show(panel(page === "floats" ? "FLOAT SPEECH CONTEXT" : "DIALOGUE CONTEXT", this.close, {}, box, note, el(".ends", {}, button("SAVE", save), button("CANCEL", this.close))));
  }

  /* ---- preferences: changes show at once and are kept ---- */

  #recolor(colors) { set({ colors }); forget(); this.canvas.draw(); }
  #socketColors() {
    const boxes = KINDS.map(([key, name]) => { const box = el("input", { type: "color", value: prefs.colors[key], "aria-label": name, oninput: () => { if (HEX.test(box.value)) this.#recolor({ ...prefs.colors, [key]: box.value }); } }); return [key, name, box]; });
    this.show(panel("SOCKET COLORS", this.close, {}, el(".settings", {}, ...boxes.flatMap(([, name, box]) => [el("span", {}, name), box])),
      el(".ends", {}, button("RESET", () => { this.#recolor({ ...COLORS }); for (const [key, , box] of boxes) box.value = COLORS[key]; }), button("CLOSE", this.close))));
  }
  #dashLength() {
    const sample = el("canvas", { width: 560, height: 100 }), c = sample.getContext("2d");
    const draw = () => { c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, 280, 50); drawWire(c, [12, 12], [268, 38], [prefs.colors.dumb, prefs.colors.female]); };
    const box = number(prefs.dash, SHORTEST, LONGEST, dash => { set({ dash }); draw(); this.canvas.draw(); }, { name: "Dash length" });
    draw();
    this.show(panel("WIRE DASH LENGTH", this.close, {}, el(".settings", {}, el("span", {}, "Mixed-color wires"), box), sample, el(".ends", {}, button("RESET", () => box.set(DASH)), button("CLOSE", this.close))));
  }
  help() { this.show(panel("HELP", this.close, {}, el(".help.glass", {}, ...HELP.flatMap(([a, b]) => [el("span", {}, a), el("span", {}, b)])), el("p", {}, TIP), el(".ends", {}, button("CLOSE", this.close)))); }

  /* ---- files ---- */

  /** Resolves to true once unsaved work is saved, or knowingly dropped. */
  mayDiscard() {
    if (!this.doc.dirty) return Promise.resolve(true);
    return new Promise(done => {
      const end = value => { this.close(); done(value); };
      const box = panel("SAVE CHANGES?", () => end(false), {}, el(".ends", {}, button("SAVE", async () => { this.close(); done(await this.save()); }), button("DON'T SAVE", () => end(true)), button("CANCEL", () => end(false))));
      this.show(box);
    });
  }
  async exit() { if (await this.mayDiscard()) this.leave(); }
  /** Save what isn't yet, as the program may be about to end. A new dialogue gets a name by the time. */
  async keep() {
    const { doc } = this, two = n => String(n).padStart(2, "0"), d = new Date();
    if (!doc.dirty || this.#keeping) return;
    this.#keeping = true;
    try { if (await this.#write(doc, doc.name ?? `unsaved ${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`, true) && this.doc === doc) this.#showName(); } catch (e) { this.say(e.message); } finally { this.#keeping = false; }
  }
  #keeping = false;
  async newFile() {
    if (!await this.mayDiscard()) return;
    this.#replace(new Doc());
    Object.assign(this.canvas, { zoom: 1, off: [40, 40] });
    this.canvas.openNode(this.doc.d.start, { focus: this.page === "dialogue" });
    this.say("");
  }
  #replace(doc) {
    this.canvas.closeNode();
    this.canvas.select();
    this.floats.opened = null;
    this.floats.search.value = "";
    this.doc = doc;
    this.#show();
  }
  #opened(doc) {
    this.#replace(doc);
    this.canvas.fit();
    if (doc.converted) this.say("START is now a node of its own, in front of the old one. Save to keep it.");
    if (doc.warnings.length) this.tell("DAMAGED FILE", ["Parts of this file could not be used as they are. Saving over it will lose or change them.", ...doc.warnings.slice(0, MOST_WARNINGS)]);
  }
  /** first: the one that was open last, which may be gone. */
  async #open(name, first = false) {
    let doc;
    try {
      const text = await loadDialogue(name);
      if (text == null) throw new Error("Not found: " + name);
      doc = Doc.load(name, text);
    } catch (e) { this.say(e.message); return false; }
    if (first && this.doc.dirty) return true;             // begun on something else meanwhile
    set({ last: name });
    this.#opened(doc);
    return true;
  }
  askOpen() {
    const pick = async path => {
      const { doc } = this;
      if (!await this.mayDiscard()) return;
      if (await this.#open(path)) { if (!this.doc.warnings.length) this.close(); } else if (this.box === browser) browser.say(this.said.textContent); else this.tell("NOT OPENED", [this.said.textContent]);
      if (this.doc !== doc) this.focusPage();
    };
    const browser = new Browser(this, { title: "OPEN DIALOGUE", folder: this.#folder, close: () => { this.close(); this.focusPage(); }, pick });
    this.show(browser);
    return browser.ready;
  }
  /** The folder that was last used. */
  get #folder() { return folderOf(this.doc.name ?? prefs.last ?? ""); }
  /** A dialogue or a folder has another path now. The open dialogue may be the one, or in it. */
  moved(from, to, isFolder) {
    const now = path => path === from && !isFolder ? to : isFolder && path?.startsWith(from + "/") ? to + path.slice(from.length) : path;
    this.doc.name = now(this.doc.name);
    set({ last: now(prefs.last) });
    this.#showName();
  }
  async #write(doc, name, replace) {
    const text = doc.text();
    if (!await saveDialogue(name, text, replace)) return false;
    doc.wrote(name, text);
    set({ last: name });
    if (this.doc === doc) { this.changed(); this.say("Saved."); }
    return true;
  }
  /** Resolves to whether it is saved. */
  async save() {
    if (this.doc.name == null) return this.saveAs();
    try { return await this.#write(this.doc, this.doc.name, true); } catch (e) { this.tell("NOT SAVED", [e.message]); return false; }
  }
  saveAs() {
    const { doc } = this, words = doc.d.title.normalize("NFD").replace(/[^A-Za-z0-9 _-]+/g, "").trim().slice(0, 60).toLowerCase().split(/\s+/).join("_");
    return new Promise(done => {
      const end = value => { this.close(); this.focusPage(); done(value); };
      const go = async (path, sure) => { const good = await this.#write(doc, path, sure); if (good) end(true); return good; };
      const browser = new Browser(this, { title: "SAVE DIALOGUE AS", folder: this.#folder, close: () => end(false), save: { name: doc.name == null ? words || "dialogue" : baseOf(doc.name), go } });
      this.show(browser);
      browser.input.select();
    });
  }

  /* ---- keys ---- */

  #key(e) {
    const ctrl = MAC ? e.metaKey : e.ctrlKey, took = act => { e.preventDefault(); e.stopPropagation(); act?.(); }, floats = this.page === "floats";
    if (dragging) return took(e.key === "Escape" ? () => dragging.cancel() : null);               // nothing else until the drag ends
    if (e.key === "Escape") return took(() => { if (this.popup) this.shut(); else if (this.box) this.box.key("Escape"); else if (floats) this.floats.cancel(); else this.canvas.cancel(); });
    if (this.popup || this.box) { if (ctrl && ["s", "o"].includes(e.key.toLowerCase())) e.preventDefault(); return; }
    const files = { s: () => e.shiftKey ? this.saveAs() : this.save(), o: () => this.askOpen(), z: () => e.shiftKey ? this.redo() : this.undo(), y: () => this.redo(), f: floats && (() => this.floats.search.focus()) };
    const act = ctrl && !e.altKey ? files[e.key.toLowerCase()] : e.altKey && !ctrl && e.code === "KeyN" ? () => this.newFile() : e.key === "F1" ? () => this.help() : null;
    if (act) return took(() => { this.canvas.finishRename(); act(); });
    const on = document.activeElement;
    if (!floats && !e.altKey && (on === this.canvas.root || on === document.body) && this.canvas.key(e, ctrl)) took();
  }
}
