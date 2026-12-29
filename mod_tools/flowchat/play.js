// Test-run: plays the dialogue the way the Fallout games show it
import { el } from "../../game/dom.js";
import { chance, moodFits, requirements } from "./fallout.js";
import { prefs, set } from "./preferences.js";
import { exits, npcLine, playsDumb, seenBy } from "./script.js";
import { number, tick } from "./widgets.js";

const button = (text, onclick, more = {}) => el("button.word", { tabIndex: -1, onclick, ...more }, text);
const say = text => el("span.context", {}, text);

/** A box over the page, as Flowchat's show() takes it: {root, key(code)}. */
export class Play {
  roll = () => 1 + Math.floor(Math.random() * 100);
  gender = "male";
  met = new Map();               // each condition, and whether the player meets it
  skills = new Map();            // the player's, for skill checks
  nudges = [0];                  // changes made by hand to the mood, at each step of path
  options = [];

  constructor(app, start, close) {
    Object.assign(this, { app, start, close });
    this.who = el(".who", {}); this.said = el(".said", {}); this.result = el(".context", { role: "status" }); this.list = el(".glass.answers", {});
    this.conditions = el(".conditions", {});
    this.backButton = button("BACK", () => this.back());
    this.dumbButton = button("DUMB", () => { this.dumb = !this.dumb; this.start = app.doc.d.start; this.restart(); }, { title: "Play from START with low intelligence" });
    this.genderButton = button("MALE", () => { this.gender = this.gender === "male" ? "female" : "male"; this.#step(); }, { title: "Player gender" });
    const pc = el("input.glass.pc", { type: "text", value: prefs.pc, placeholder: "Player", spellcheck: false, title: "Player character's name, shown for <PC>", "aria-label": "Player character's name", oninput: () => { set({ pc: pc.value }); this.#step(this.result.textContent); } });
    this.mood = number(0, -9999, 9999, v => { const by = v - this.#moodNow(); if (by) { this.nudges[this.nudges.length - 1] += by; this.#step(this.result.textContent); } }, { name: "Mood", title: "NPC's mood now" });
    this.where = say("");
    const box = el(".play.metal", { tabIndex: -1, role: "dialog", "aria-label": "Test-run" }, el(".glass.upper", {}, this.who, this.said, this.result), this.list, this.conditions,
      el(".foot", {}, this.backButton, button("RESTART", () => this.restart()), button("EDIT THIS NODE", () => this.#edit()), this.dumbButton, this.genderButton, say("PC"), pc, say("Mood"), this.mood, this.where, button("CLOSE", close)));
    this.root = el(".screen.dim", { onpointerdown: e => { if (e.target === e.currentTarget) close(); }, onkeydown: e => this.#key(e) }, box);
    this.box = box;
    const { choices } = app.doc.node(start);
    this.dumb = start !== app.doc.d.start && choices.length > 0 && choices.every(c => c.dumb);       // started on a dumb branch
    this.restart();
  }
  key(code) { if (code === "Escape") this.close(); }

  /** Picks up any edits made since the last run. */
  restart() {
    this.d = structuredClone(this.app.doc.d);
    this.nodes = new Map(this.d.nodes.map(n => [n.id, n]));
    const first = this.nodes.has(this.start) ? this.start : this.d.start, choices = this.d.nodes.flatMap(n => n.choices), offered = playsDumb(this.d);
    this.path = [first];
    this.nudges.length = 1;
    this.dumb &&= offered || first !== this.d.start;
    this.dumbButton.hidden = !offered;
    this.genderButton.hidden = !this.d.nodes.some(n => n.by_gender) && !choices.some(c => c.gender);
    const needs = [...new Set(choices.flatMap(requirements))], checks = [...new Set(choices.map(c => c.check).filter(Boolean))];
    this.met = new Map(needs.map(t => [t, this.met.get(t) ?? true]));
    this.skills = new Map(checks.map(s => [s, this.skills.get(s) ?? 50]));
    this.conditions.replaceChildren(...needs.map(t => tick(t, this.met.get(t), on => { this.met.set(t, on); this.#step(); }, "Player meets this")),
      ...checks.map(s => el("span.skill", {}, say(s), number(this.skills.get(s), 0, 300, v => { if (v !== this.skills.get(s)) { this.skills.set(s, v); this.#step(); } }, { name: s, step: 5 }))));
    this.#step();
    this.box.focus({ preventScroll: true });
  }
  #moodNow() { return this.d.start_mood + this.nudges.reduce((a, b) => a + b, 0) + this.path.reduce((sum, id) => sum + (this.nodes.get(id)?.mood ?? 0), 0); }
  #available(node) {
    const mood = this.#moodNow();
    return seenBy(this.d, node, this.dumb).filter(c => (!c.gender || c.gender === this.gender) && requirements(c).every(r => this.met.get(r)) && moodFits(c, mood));
  }
  #named(text) { return text.replaceAll("<PC>", prefs.pc.trim() || "Player"); }

  /** path holds the ids of nodes. A last entry of null means the dialogue has ended. */
  #step(result = "") {
    const node = this.nodes.get(this.path.at(-1)), atStart = node?.id === this.d.start;
    this.result.textContent = result;
    this.options = [];
    this.backButton.disabled = this.path.length < 2;
    this.dumbButton.classList.toggle("on", this.dumb);
    this.genderButton.textContent = this.gender.toUpperCase();
    this.who.textContent = atStart ? "" : this.#named(this.d.npc_name);
    this.where.textContent = node?.id ?? "";
    this.mood.show(this.#moodNow());
    this.list.replaceChildren();
    if (!node) { this.said.textContent = "— End of dialogue —"; return this.#option("[Restart]", () => this.restart()); }
    this.said.textContent = atStart ? "Situation" : this.#named(npcLine(node, this.gender).trim()) || "(empty)";
    for (const c of this.#available(node)) {
      if (c.check) this.#option(`${c.text.trim() || "(empty)"}   [${c.check} ${chance(this.skills.get(c.check), c.check_mod)}%]`, () => this.#check(c));
      else this.#option(c.text, c.end || c.target ? () => this.#go(c.end ? null : c.target, this.#faded(c)) : null);
    }
    if (!this.options.length) this.#option("[Done]", () => this.#go(null));       // as the games do
  }
  #faded(c) { return c.fade == null ? "" : `Fade-and-back: ${Math.floor(c.fade / 60)} hr ${c.fade % 60} min pass.`; }
  #check(c) {
    const roll = this.roll(), skill = this.skills.get(c.check), total = roll + c.check_mod, passed = total <= skill, [, target, end] = exits(c)[passed ? 0 : 1];
    const text = `${c.check} ${skill}: rolled ${roll}${c.check_mod ? ` ${c.check_mod > 0 ? "+" : "-"} ${Math.abs(c.check_mod)} = ${total}` : ""}. ${passed ? "Success" : "Failure"}.`;
    if (target || end) this.#go(end ? null : target, [text, this.#faded(c)].filter(Boolean).join(" ")); else this.#step(text + " [not linked]");
  }
  #option(text, act) {
    const n = this.options.push(act);
    this.list.append(el("button" + (act ? "" : ".broken"), { onclick: () => act?.() }, `${n}.  ${this.#named(text.trim()) || "(empty)"}${act ? "" : "   [not linked]"}`));
  }
  #go(id, result = "") { this.path.push(id); this.nudges.push(0); this.#step(result); this.box.focus({ preventScroll: true }); }
  back() { if (this.path.length > 1) { this.path.pop(); this.nudges.pop(); this.#step(); } }
  #edit() {
    const id = this.path.findLast(Boolean);
    this.close();
    if (this.app.doc.node(id)) this.app.canvas.goTo(id);
  }
  #key(e) {
    if (e.target.matches("input[type=text]") || e.ctrlKey || e.metaKey || e.altKey) return;       // typing a name or a value
    if (e.key === "Backspace") this.back(); else if (/^[1-9]$/.test(e.key) && this.options[e.key - 1]) this.options[e.key - 1](); else return;
    e.preventDefault();
  }
}
