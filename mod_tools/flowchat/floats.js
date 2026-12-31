// The Float speech page: sets of lines the NPC says over their head, outside any dialogue
import { el } from "../../game/dom.js";
import { dragging, reorder } from "./reorder.js";
import { line } from "./widgets.js";

const label = text => el("span.dim", {}, text), count = strings => { const n = strings.filter(s => s.trim()).length; return `${n} string${n === 1 ? "" : "s"}`; };

/** One box for each set. Clicking one opens it for editing. One is open at a time. */
export class Floats {
  opened = null;               // id of the open set
  cards = new Map();           // of what is shown: {root, focus(kind, i)}

  constructor(app) {
    this.app = app;
    this.search = el("input.glass", { type: "search", placeholder: "Search", title: app.ctrl + "F", "aria-label": "Search", spellcheck: false, oninput: () => this.rebuild() });
    this.list = el(".sets", {}); this.note = el("p.dim", {});
    this.scroll = el(".scroll", { tabIndex: -1, onpointerdown: e => { if (!e.target.closest(".float, .node")) this.close(); } }, this.list, this.note);
    this.root = el(".floats", { hidden: true }, el(".find.metal", {}, this.search), this.scroll);
  }
  focus() { this.scroll.focus({ preventScroll: true }); }
  /** What is scrolled while dragging. */
  get view() { return { rect: () => this.scroll.getBoundingClientRect(), by: by => { this.scroll.scrollTop += by; } }; }

  /** After undo, loading, searching or sorting. */
  rebuild() {
    const { d } = this.app.doc;
    if (!this.app.doc.floatSet(this.opened)) this.opened = null;
    this.cards = new Map(d.floats.map(f => [f.id, this.#card(f)]));
    this.list.replaceChildren(...[...this.cards.values()].map(c => c.root));
    this.note.textContent = !d.floats.length ? "No float speech yet" : [...this.cards.values()].every(c => c.root.hidden) ? "No matches" : "";
  }
  #found(f) { const text = [f.title, ...f.strings, ...f.conditions].join("\n").toLowerCase(); return this.search.value.toLowerCase().split(/\s+/).every(w => text.includes(w)); }
  #card(f) {
    const card = f.id === this.opened ? new Editor(this, f.id) : closedSet(this, f);
    card.root.hidden = f.id !== this.opened && !this.#found(f);
    return card;
  }
  open(id) { this.opened = id; this.rebuild(); return this.cards.get(id); }
  close() { if (this.opened != null) { this.opened = null; this.rebuild(); } this.focus(); }
  /** Escape: put back what is being dragged, else clear the search, else close the open set. */
  cancel() {
    if (dragging) dragging.cancel();
    else if (this.search.value && (document.activeElement === this.search || this.opened == null)) { this.search.value = ""; this.rebuild(); this.focus(); } else this.close();
  }
  add() {
    this.search.value = "";
    this.opened = this.app.doc.addFloat().id;
    this.rebuild();
    const { root, title } = this.cards.get(this.opened);
    root.scrollIntoView({ block: "nearest" });
    title.focus();
    this.app.changed();
  }
  #all(act) { this.close(); act(); this.rebuild(); this.app.changed(); }
  delete(id) { this.app.doc.deleteFloat(id); this.rebuild(); this.focus(); this.app.changed(); }
  move(id, place) { this.app.doc.moveFloat(id, place); this.app.changed(); }
  toggle(id) { this.app.doc.collapseFloats([id], !this.app.doc.floatSet(id).collapsed); this.rebuild(); this.app.changed(); }
  collapseAll(collapsed) { this.#all(() => this.app.doc.collapseFloats(this.app.doc.d.floats.map(f => f.id), collapsed)); }
  async sort() { const all = await this.app.readUniversal("floats"); this.#all(() => this.app.doc.sortFloats(all)); }
  goTo(id, kind = "strings", i = 0) {
    this.app.showPage("floats");
    if (!this.#found(this.app.doc.floatSet(id))) this.search.value = "";
    const card = this.open(id);
    card.root.scrollIntoView({ block: "nearest" });
    card.focus(kind, i);
  }
}

/** A closed set. Its title bar drags it. */
function closedSet(page, f) {
  const short = f.collapsed && !page.search.value;                       // a search shows what it found
  const strings = f.strings.filter(s => s.trim()), context = f.conditions.map(c => c.trim()).filter(Boolean).join(", "), open = () => page.open(f.id).focus("strings");
  const head = el(".head", { title: "Drag to move" }, el("span.heading", {}, f.title || "(untitled)"), ...(short ? [el("span.context", {}, context && `[${context}]`), label(count(strings))] : []));
  const fold = el("button.fold", { tabIndex: -1, "aria-label": short ? "Expand" : "Collapse", onpointerdown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); page.toggle(f.id); } }, short ? "▸" : "▾");
  head.prepend(fold);
  const root = el(".float", { onclick: e => { if (!head.contains(e.target)) open(); } }, head, ...(short ? [] : [el(".inner", {}, ...(strings.length ? strings.map(s => el("p", {}, s)) : [label("No float strings")]), ...(context ? [el("p.context", {}, `[${context}]`)] : []))]));
  reorder(head, root, page.view, place => page.move(f.id, place), open);
  return { root };
}

/** The open set. */
class Editor {
  lists = { strings: el(".lines", {}), conditions: el(".lines", {}) };
  constructor(page, id) {
    Object.assign(this, { page, app: page.app, id });
    this.title = line(this.set.title, "Title", text => { this.app.doc.checkpoint(["float", id, "title"]); this.set.title = text; this.app.changed(); });
    this.title.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) this.focus("strings"); };
    this.adds = { strings: el("button", { onclick: () => this.#add("strings") }, "+ Float string"), conditions: el("button", { "aria-haspopup": "menu", onclick: () => this.#chooseContext() }, "+ Context ▾") };
    this.root = el(".node", {}, el(".head", {}, this.title, el("button", { onclick: () => page.delete(id) }, "Delete set")),
      el(".inner", {}, label("Float strings"), this.lists.strings, this.adds.strings, label("Context"), this.lists.conditions, this.adds.conditions));
    this.#fill("strings"); this.#fill("conditions");
  }
  get set() { return this.app.doc.floatSet(this.id); }

  #fill(kind) {
    const strings = kind === "strings";
    this.lists[kind].replaceChildren(...this.set[kind].map((text, i) => {
      let box;
      if (!strings && this.app.universal.includes(text)) box = el("span.fixed", {}, text);
      else {
        box = line(text, strings ? "NPC floats…" : "New context", v => { this.app.doc.checkpoint(["float", this.id, kind, i]); this.set[kind][i] = v; this.app.changed(); });
        box.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); this.#next(kind, i, box); } };
        if (strings) box.onpaste = e => this.#paste(e, box, i); else box.classList.add("context");
      }
      const row = el(".row", {}, box, el("button.flat", { title: "Remove", "aria-label": "Remove", onclick: () => this.#remove(kind, i) }, "✕"));
      if (strings) {
        const handle = el("span.handle", { title: "Drag to move" }, label(`⠿ ${i + 1}.`));
        row.prepend(handle);
        reorder(handle, row, this.page.view, place => { this.app.doc.moveFloatLine(this.id, i, place); this.#fill(kind); this.focus(kind, place); this.app.changed(); });
      }
      return row;
    }));
  }
  focus(kind, i = 0) { (this.lists[kind].children[i]?.querySelector("input") ?? this.adds[kind]).focus(); }
  #next(kind, i, box) {
    if (i + 1 < this.set[kind].length || kind === "conditions") this.focus(kind, i + 1);      // after the last context comes the button, to choose another
    else if (box.value.trim()) this.#add(kind);                                               // Enter on an empty last line adds nothing
  }
  #add(kind, text = "") {
    this.app.doc.addFloatLine(this.id, kind, text);
    this.#fill(kind);
    this.focus(kind, this.set[kind].length - 1);
    this.app.changed();
  }
  #remove(kind, i) {
    this.app.doc.removeFloatLine(this.id, kind, i);
    this.#fill(kind);
    this.focus(kind, Math.max(0, Math.min(i, this.set[kind].length - 1)));
    this.app.changed();
  }
  /** Several pasted lines become a string each. */
  #paste(e, box, i) {
    const lines = e.clipboardData.getData("text").split(/\r\n|\r|\n/).map(s => s.trim()).filter(Boolean);
    if (lines.length < 2) return;                                                            // the box pastes it as usual
    e.preventDefault();
    lines[0] = box.value.slice(0, box.selectionStart) + lines[0];
    lines[lines.length - 1] += box.value.slice(box.selectionEnd);
    this.app.doc.replaceFloatLine(this.id, i, lines);
    this.#fill("strings");
    this.focus("strings", i + lines.length - 1);
    this.app.changed();
  }
  async #chooseContext() {
    const free = (await this.app.readUniversal("floats")).filter(c => !this.set?.conditions.includes(c));
    if (this.root.isConnected) this.app.menu(this.adds.conditions, [["New...", () => this.#add("conditions")], ...(free.length ? [null, ...free.map(c => [c, () => this.#add("conditions", c)])] : []), null, ["Edit universal context...", () => this.app.editUniversal("floats")]]);
  }
}
