// The open node: real text boxes, which lie on the canvas and are scaled along with it
import { writtenContext } from "./context.js";
import { el } from "../../game/dom.js";
import { GENDERS, SKILLS, SPECIAL, TRAITS, capital, checkText, fadeText, moodLimits, requirements } from "./fallout.js";
import { SYMBOLS, ink, outKey, shownName } from "./render.js";
import { prefs } from "./preferences.js";
import { reorder } from "./reorder.js";
import { choice, fit, limit, line, lines, number, tick } from "./widgets.js";

const WIDTH = 460;
export const NARROWEST = 380;
const label = (text, more = "") => el("span.dim" + more, {}, text);
const colored = g => el("span", { style: { color: prefs.colors[g] } }, SYMBOLS[g]);

/** Presses beside its boxes and buttons go on to the canvas, so that its header drags like that of any node. */
export class Panel {
  rows = [];             // of each response: {text, context, summary, fail, form, root}

  constructor(app, id, expanded = [], notesOpen = false) {
    Object.assign(this, { app, id, expanded: new Set(expanded) });   // expanded: responses whose context is showing
    const { node: n } = this, start = this.isStart = id === app.doc.d.start;
    this.name = el("span.name", {});
    this.head = el(".head", {}, this.name, el("button.flat", { title: "Close (Esc)", "aria-label": "Close", onclick: () => app.canvas.closeNode() }, "▾"));
    const row = el(".row", {});
    if (start) row.append(label("Mood at start of game"), limit(app.doc.d.start_mood, m => this.#startMood(m), "Mood at start of game"));
    else {
      this.into = label("NPC says");
      this.says = el(".says", {});
      this.gender = el("button.gender", { tabIndex: -1, onclick: () => this.#split() });
      this.mood = number(n.mood, -999, 999, m => this.#moodChanged(m), { plus: true, name: "Mood", title: "Added to the NPC's mood here" });
      row.append(this.gender, label("Mood"), this.mood);
    }
    this.notes = lines(n.notes, "Notes for scripting", text => this.#type("notes", text), { least: 60 });
    this.notes.classList.add("notes");
    this.notesButton = el("button", { tabIndex: -1, onclick: () => { this.#showNotes(this.notes.hidden); if (!this.notes.hidden) { this.notes.focus({ preventScroll: true }); app.canvas.reveal(); } } }, "Scripting notes");
    row.append(this.notesButton);
    this.list = el(".responses", {});
    const add = el("button.wide", { onclick: () => this.addResponse() }, start ? "+ Add situation" : "+ Add player response");
    this.root = el(".node.open", { role: "group" }, this.head, el(".inner", {}, ...(start ? [] : [this.into, this.says]), row, this.notes, label(start ? "Situation" : "Player responses"), this.list, add));
    this.#showNotes(Boolean(n.notes) || notesOpen);
    if (!start) this.#fillSays();
    this.showName(id);
    this.fillRows();
  }
  get node() { return this.app.doc.node(this.id); }
  get notesOpen() { return !this.notes.hidden; }

  /** Call when it is on the page: only then can text be measured. */
  shown() { this.applySize(); }
  showName(id) {
    this.id = id;
    const color = this.app.canvas.titleColor(id);
    Object.assign(this.head.style, { background: color, color: ink(color) });
    this.name.textContent = shownName(id, this.isStart);
  }
  focusFirst() { (this.npc ?? this.rows[0]?.text)?.focus({ preventScroll: true }); }

  /* ---- size ---- */

  /** The size it was dragged to. It is still as tall as what is in it needs. */
  applySize() {
    const [w, h] = this.node.open_size ?? [WIDTH, 0];
    this.root.style.width = Math.max(w, NARROWEST) + "px";
    this.root.style.minHeight = h + "px";
    this.fit();
  }
  fit() { for (const box of this.root.querySelectorAll("textarea")) if (box.offsetParent) fit(box); }
  leastHeight(width) { Object.assign(this.root.style, { width: width + "px", minHeight: "0" }); this.fit(); return this.root.offsetHeight; }
  /** As closed() in render.js gives it: size and sockets, in the units of the dialogue. */
  geo() {
    const { root } = this, w = root.offsetWidth, top = root.getBoundingClientRect(), z = top.width / w || 1;
    const middle = e => { const r = e.getBoundingClientRect(); return (r.top + r.height / 2 - top.top) / z; };
    const outs = new Map();
    this.node.choices.forEach((c, i) => {
      const r = this.rows[i];
      if (!r) return;
      outs.set(outKey([0, i]), c.end ? null : [w, middle(r.text)]);
      if (c.check) outs.set(outKey([0, i, "fail"]), c.fail_end ? null : [w, middle(r.context)]);
    });
    return { w, h: root.offsetHeight, into: this.into ? [0, middle(this.into)] : null, outs };
  }

  /* ---- responses ---- */

  fillRows(focus = null) {
    const { doc, canvas } = this.app, view = { rect: () => canvas.root.getBoundingClientRect(), by: by => canvas.scrollBy(by) };
    this.rows = this.node.choices.map((c, i) => {
      const r = {}, handle = el(".handle", { title: "Drag to move" }, label(`${i + 1}.`), label("⠿"));
      r.text = lines(c.text, this.isStart ? "Situation…" : "Player says…", text => this.#set(i, "text", { text }), { entered: () => this.#next(i) });
      r.context = el("button", { tabIndex: -1, onclick: () => this.#toggleContext(i) }, "Context ▾");
      r.summary = el("span.context", {});
      const end = tick("END", c.end, on => this.#end([this.id, i], on), "Ends the dialogue");
      r.fail = tick("END", c.fail_end, on => this.#end([this.id, i, "fail"], on), "Failure ends the dialogue");
      for (const t of [end, r.fail]) t.classList.add("end");
      r.under = el(".under", {}, r.context, r.summary, r.fail);
      r.body = el(".body", {}, el(".said", {}, r.text, ...(this.isStart ? [] : [end]), el("button.flat", { title: "Remove", "aria-label": "Remove", onclick: () => this.#remove(i) }, "✕")), r.under);   // a situation always leads somewhere
      r.root = el(".response", {}, handle, r.body);
      reorder(handle, r.root, view, place => this.#move(i, place));
      return r;
    });
    this.list.replaceChildren(...this.rows.map(r => r.root));
    this.rows.forEach((_, i) => { this.#summary(i); if (this.expanded.has(i)) this.#addForm(i); });
    if (this.root.isConnected) this.fit();
    if (focus != null) this.rows[focus]?.text.focus({ preventScroll: true });
  }
  #summary(i) {
    const c = this.node.choices[i], r = this.rows[i];
    r.summary.textContent = r.summary.title = [c.dumb && "DUMB", capital(c.gender), ...requirements(c), ...moodLimits(c), c.check && checkText(c), fadeText(c)].filter(Boolean).join(" · ");
    r.fail.hidden = !c.check || this.isStart;
  }
  #next(i) { if (i + 1 < this.rows.length) this.rows[i + 1].text.focus({ preventScroll: true }); else this.addResponse(); }
  addResponse() {
    this.app.doc.addChoice(this.id);
    this.fillRows(this.rows.length);
    this.app.canvas.reveal(true);
    this.app.changed();
  }
  #move(i, place) {
    this.app.doc.moveChoice([this.id, i], place);
    const order = this.rows.map((_, k) => k);        // the old index of each response
    order.splice(place, 0, ...order.splice(i, 1));
    this.expanded = new Set(order.flatMap((old, k) => this.expanded.has(old) ? [k] : []));
    this.fillRows();
    this.app.changed();
  }
  #remove(i) {
    this.app.doc.removeChoice([this.id, i]);
    this.expanded = new Set([...this.expanded].filter(k => k !== i).map(k => k - (k > i)));
    this.fillRows();
    this.app.changed();
  }

  /* ---- context ---- */

  #toggleContext(i) {
    if (this.expanded.delete(i)) { this.rows[i].form.remove(); this.rows[i].context.classList.remove("on"); return this.app.canvas.draw(); }
    this.expanded.add(i);
    this.#addForm(i);
    this.app.canvas.draw();
    this.app.canvas.reveal();
  }
  #addForm(i) {
    const { app } = this, c = this.node.choices[i], form = el(".form", {});
    const row = (name, ...boxes) => form.append(label(name, name.startsWith("d100") ? ".indent" : ""), el(".boxes", {}, ...boxes));
    // Without a check there is no failure to lead anywhere
    const pick = (key, names, name, none = "—") => choice(app, !c[key] || names.includes(c[key]) ? names : [...names, c[key]], none, c[key], v => this.#set(i, null, { [key]: v, ...(key === "check" && !v ? { fail_target: "", fail_end: false } : {}) }), name);
    const amount = (key, low, high, name, more) => number(c[key], low, high, v => this.#set(i, key, { [key]: v }), { name, ...more });
    const least = (key, name) => limit(c[key], v => this.#set(i, key, { [key]: v }), name);
    const typed = (key, hint) => line(c[key], hint, v => this.#set(i, key, { [key]: v }));
    row("Intelligence", Object.assign(tick("DUMB", c.dumb, on => { app.doc.setDumb([this.id, i], on); this.#summary(i); app.changed(); }, "Low intelligence only"), { className: "tick dumb" }));
    row("Gender", pick("gender", GENDERS, "Gender", "Both"));
    row("Has item", typed("item", "Item"), label("×"), amount("quantity", 1, 99999, "How many"));
    row("Minimum skill", pick("skill", SKILLS, "Minimum skill"), amount("skill_min", 0, 300, "Lowest value"));
    row("Minimum SPECIAL", pick("special", SPECIAL, "Minimum SPECIAL"), amount("special_min", 1, 10, "Lowest value"));
    row("Has trait", pick("trait", TRAITS, "Has trait"));
    row("Has tagged skill", pick("tagged", SKILLS, "Has tagged skill"));
    row("Mood", label("<"), least("mood_below", "Mood below"), label(">="), least("mood_min", "Mood at least"));
    row("Skill check", pick("check", SKILLS, "Skill check"));
    row("d100 roll modifier", amount("check_mod", -300, 300, "Roll modifier", { plus: true, title: "Added to the roll: + is harder, - is easier" }));
    const other = typed("condition", "Anything else"), others = el("button", { title: "Written before", "aria-label": "Written before", "aria-haspopup": "menu", onclick: () => this.#others(others, other) }, "▾");
    row("Other", other, others);
    const time = [Math.floor((c.fade ?? 60) / 60), (c.fade ?? 60) % 60], fade = tick("", c.fade != null, () => faded(), "Fade out and back in: time passes");
    const faded = () => { for (const b of [hours, minutes]) b.disabled = !fade.box.checked; this.#set(i, null, { fade: fade.box.checked ? time[0] * 60 + time[1] : null }); };
    const part = (k, unit, steps) => {
      const names = [...new Set([...steps, time[k]])].filter(Boolean).sort((a, b) => a - b).map(v => `${v} ${unit}`);
      return Object.assign(choice(app, names, "0 " + unit, time[k] ? `${time[k]} ${unit}` : "", v => { time[k] = parseInt(v, 10) || 0; faded(); }, k ? "Minutes" : "Hours"), { title: "Time to advance", disabled: c.fade == null });
    };
    const hours = part(0, "hr", Array.from({ length: 24 }, (_, k) => k)), minutes = part(1, "min", Array.from({ length: 12 }, (_, k) => k * 5));
    row("Fade-and-back", fade, hours, minutes);
    this.rows[i].form = form;
    this.rows[i].context.classList.add("on");
    this.rows[i].body.append(form);
  }
  /** Choose what was written there before, in any response of this dialogue, or what is meant for all dialogues. */
  async #others(anchor, box) {
    const now = box.value.trim(), all = (await this.app.readUniversal("dialogue")).filter(t => t !== now), used = writtenContext(this.app.doc.d).filter(t => t !== now && !all.includes(t));
    const some = (title, texts) => texts.length ? [title, ...texts.map(text => [text, () => { box.value = text; box.oninput({ target: box }); }]), null] : [];
    if (anchor.isConnected) this.app.menu(anchor, [...some("In this dialogue", used), ...some("In all dialogues", all), ["Edit universal context...", () => this.app.editUniversal("dialogue")]], -1, "plain");
  }

  /* ---- edits ---- */

  /** The NPC's line: one box, or one for each gender of player. */
  #fillSays() {
    const n = this.node, box = (key, gender) => lines(n[key], "", text => this.#type(key, text), { least: gender ? 60 : 90, name: gender ? `To a ${gender} player` : "NPC says" });
    this.npc = box("npc", n.by_gender ? "male" : ""); this.npcFemale = n.by_gender ? box("npc_female", "female") : null;
    this.says.replaceChildren(...(n.by_gender ? [["male", this.npc], ["female", this.npcFemale]].map(([g, b]) => el(".row", {}, Object.assign(colored(g), { className: "symbol", title: `To a ${g} player` }), b)) : [el(".row", {}, this.npc)]));
    this.gender.replaceChildren(...(n.by_gender ? GENDERS.map(colored) : [SYMBOLS[""]]));
    this.gender.title = n.by_gender ? "Use one line for both genders" : "Said to both genders. Click to split";
    this.#colorMood(n.mood);
  }
  #split() {
    this.app.doc.splitByGender(this.id, !this.node.by_gender);
    this.#fillSays();
    this.fit();
    this.npc.focus({ preventScroll: true });
    this.app.changed();
    this.app.canvas.reveal();
  }
  #type(key, text) { this.app.doc.checkpoint([this.id, key]); this.node[key] = text; this.app.changed(); }
  #moodChanged(mood) {
    this.#colorMood(mood);
    if (mood === this.node.mood) return;
    this.app.doc.checkpoint([this.id, "mood"]);
    this.node.mood = mood;
    this.app.changed();
  }
  #colorMood(mood) { for (const b of [this.mood.box, this.npc, this.npcFemale]) { b?.classList.toggle("goodMood", mood > 0); b?.classList.toggle("badMood", mood < 0); } }
  #startMood(mood) {
    const { doc } = this.app;
    if ((mood ?? 0) === doc.d.start_mood) return;
    doc.checkpoint("start_mood");
    doc.d.start_mood = mood ?? 0;
    this.app.changed();
  }
  #showNotes(on) { this.notes.hidden = !on; this.notesButton.classList.toggle("on", on); if (on && this.root?.isConnected) fit(this.notes); this.app.canvas.draw(); }
  /** typing: the field, of which quick changes make one undo step. */
  #set(i, typing, values) {
    const c = this.node.choices[i];
    if (Object.entries(values).every(([k, v]) => c[k] === v)) return;
    this.app.doc.checkpoint(typing && [this.id, i, typing]);
    Object.assign(c, values);
    this.#summary(i);
    this.app.changed();
  }
  #end(ref, on) { this.app.doc.setEnd(ref, on); this.app.changed(); }
}
