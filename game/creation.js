import { Sheet, STATS, STAT_SHORT, STAT_WORDS, SKILLS, TRAITS, MAX_TAGS } from "./rules.js";
import { STAT_TEXT, SKILL_TEXT, TRAIT_TEXT, DERIVED_TEXT, CONDITION_TEXT, TOPIC_TEXT } from "./texts.js";
import { el, at } from "./dom.js";

const two = n => String(Math.max(0, n)).padStart(2, "0");

/**
 * The classic character screen, laid out on its 640 x 480 grid but built from flat blocks of colour.
 * With a character it is the read-only sheet, otherwise the editor. done(sheet) and cancel() close it.
 */
export class CharacterScreen {
  constructor({ sheet = new Sheet(), character = null, done, cancel, refuse = () => {} }) {
    Object.assign(this, { sheet, character, done, cancel, refuse });
    this.card = ["Strength", STAT_TEXT[0]];
    this.page = el(".page.creation", {});
    this.root = el(".screen.dim", {}, this.page);
    this.message = "";
    this.draw();
  }

  get locked() { return !!this.character; }

  // Everything is rebuilt on a change; there is little of it
  draw() {
    const { sheet: s, locked } = this, parts = [], focus = document.activeElement?.dataset?.id;
    const block = (cls, x, y, w, h, ...inner) => { const e = el("div." + cls, { style: at(x, y, w, h) }, ...inner); parts.push(e); return e; };
    const button = (id, cls, x, y, w, h, label, act, on, name = label) => {
      const b = el("button." + cls + (on ? ".on" : ""), { style: at(x, y, w, h), onclick: act, disabled: !act, "aria-label": name }, label);
      b.dataset.id = id;
      parts.push(b);
      return b;
    };
    const info = (e, title, text) => {
      e.onmouseenter = () => this.show(title, text);
      if (this.card[0] === title) e.classList.add("lit");
      return e;
    };
    const change = act => () => { this.message = ""; act(); if (this.message) this.refuse(); this.draw(); };

    // Name, age and sex
    if (this.naming && !locked) {
      const input = el("input", { value: s.name === "None" ? "" : s.name, maxLength: 11, "aria-label": "Name", style: at(19, 2, 134, 27) });
      const finish = () => { if (!this.naming) return; this.naming = false; s.name = input.value.trim() || "None"; this.draw(); };
      input.onblur = finish;
      input.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") finish(); };
      parts.push(input);
      setTimeout(() => input.focus());
    } else info(button("name", "tab", 19, 1, 134, 28, s.name === "None" ? "NAME" : s.name.toUpperCase(), locked ? null : () => { this.naming = true; this.draw(); }), "Name", TOPIC_TEXT.Name);
    info(block("tab", 155, 1, 78, 28, "AGE " + s.age), "Age", TOPIC_TEXT.Age);
    if (!locked) {
      button("age-", "step", 157, 8, 13, 13, "-", s.age > 16 ? change(() => s.age--) : null, false, "Younger");
      button("age+", "step", 218, 8, 13, 13, "+", s.age < 35 ? change(() => s.age++) : null, false, "Older");
    }
    info(button("sex", "tab", 235, 1, 79, 28, s.sex.toUpperCase(), locked ? null : change(() => { s.sex = s.sex === "Male" ? "Female" : "Male"; }), false, "Sex: " + s.sex), "Sex", TOPIC_TEXT.Sex);

    // Primary stats
    block("metal", 11, 32, 159, 233);
    STATS.forEach((name, i) => {
      const y = 37 + 33 * i, v = s.stat(i);
      info(block("stat", 15, y, 133, 24, el("b", {}, STAT_SHORT[i]), el("span.num" + (v > 10 || v < 1 ? ".bad" : ""), {}, two(v)), el("span.word", {}, STAT_WORDS[Math.max(1, Math.min(10, v))])), name, STAT_TEXT[i]);
      if (locked) return;
      button("up" + i, "step", 151, y, 15, 11, "+", s.canRaise(i) ? change(() => s.raise(i)) : null, false, "Raise " + name);
      button("down" + i, "step", 151, y + 12, 15, 11, "-", s.canLower(i) ? change(() => s.lower(i)) : null, false, "Lower " + name);
    });
    info(block("metal.plate", 11, 270, 159, 48, el("span", {}, locked ? "LEVEL" : "CHAR POINTS"), el("span.num", {}, two(locked ? s.level : s.points))), locked ? "Level" : "Character Points", TOPIC_TEXT[locked ? "Level" : "Character Points"]);

    // Condition and derived stats
    const line = (label, value, title, text, on = true) => info(el("p" + (on ? "" : ".off"), {}, el("span", {}, label), value == null ? "" : el("span", {}, String(value))), title, text);
    const hurts = this.character?.hurts ?? new Set(), hp = this.character?.hp ?? s.maxHp;
    block("metal.framed", 175, 32, 156, 131, el(".glass", {},
      line("Hit Points", hp + "/" + s.maxHp, "Hit Points", DERIVED_TEXT["Hit Points"]),
      line("Poisoned", null, "Poisoned", CONDITION_TEXT.Poisoned, false), line("Radiated", null, "Radiated", CONDITION_TEXT.Radiated, false),
      line("Eye Damage", null, "Eye Damage", CONDITION_TEXT["Eye Damage"], hurts.has("eyes")),
      line("Crippled Arm", null, "Crippled Arm", CONDITION_TEXT["Crippled Arm"], hurts.has("arm")),
      line("Crippled Leg", null, "Crippled Leg", CONDITION_TEXT["Crippled Leg"], hurts.has("leg"))));
    block("metal.framed", 175, 166, 156, 153, el(".glass", {}, ...[
      ["Armor Class", this.character?.ac ?? s.ac], ["Action Points", s.maxAp], ["Carry Weight", this.character ? this.character.bag.weight + "/" + s.carry : s.carry], ["Melee Damage", s.melee], ["Damage Res.", (this.character?.guard("normal").dr ?? s.dr) + "%"],
      ["Poison Res.", s.poison + "%"], ["Radiation Res.", s.radiation + "%"], ["Sequence", s.sequence], ["Healing Rate", s.healing], ["Critical Chance", s.crit + "%"]
    ].map(([k, v]) => line(k, v, k, DERIVED_TEXT[k]))));

    // Traits
    info(block("metal.header", 16, 324, 306, 24, "OPTIONAL TRAITS"), "Optional Traits", TOPIC_TEXT["Optional Traits"]);
    block("metal", 16, 346, 306, 125);
    block("glass", 45, 348, 249, 109);
    TRAITS.forEach((t, i) => {
      const right = i > 7, y = 351 + 13 * (i % 8), on = s.has(t), act = locked ? null : change(() => { if (!s.toggleTrait(t)) this.message = "Only two traits. Drop one first."; });
      info(button("trait" + i, "led", right ? 299 : 23, y + 1, 17, 10, "", act, on, t), t, TRAIT_TEXT[t]);
      info(button("traitname" + i, "line", right ? 172 : 50, y, 118, 13, t, act, on), t, TRAIT_TEXT[t]).tabIndex = -1;
    });

    // Skills
    info(block("metal.header", 341, 3, 291, 21, "SKILLS"), "Skills", TOPIC_TEXT.Skills);
    block("metal", 341, 22, 291, 206);
    block("glass", 368, 25, 250, 200);
    SKILLS.forEach((k, i) => {
      const y = 27 + 11 * i, on = s.tags.has(i), act = locked ? null : change(() => { if (!s.toggleTag(i)) this.message = "All three tag skills are taken. Drop one first."; });
      info(button("tag" + i, "led", 347, y + 1, 16, 9, "", act, on, "Tag " + k.name), k.name, SKILL_TEXT[i]);
      info(button("skill" + i, "line", 374, y, 238, 11, "", act, on, k.name), k.name, SKILL_TEXT[i]).append(el("span", {}, k.name), el("span", {}, s.skill(i) + "%"));
      parts.at(-1).tabIndex = -1;
    });
    info(block("metal.plate", 341, 226, 291, 32, el("span", {}, "TAG SKILLS"), el("span.num", {}, two(MAX_TAGS - s.tags.size))), "Tag Skills", TOPIC_TEXT["Tag Skills"]);

    // Card and buttons
    this.cardBox = block("card", 341, 264, 289, 178);
    this.show(...this.card);
    if (locked) button("done", "metal.word", 545, 449, 87, 24, "DONE", () => this.done(s));
    else {
      button("options", "metal.word", 334, 449, 109, 24, "RANDOM", change(() => this.random()));
      button("done", "metal.word", 446, 449, 95, 24, "DONE", () => { if (s.problem) { this.message = s.problem; this.refuse(); this.draw(); } else this.done(s); });
      button("cancel", "metal.word", 544, 449, 92, 24, "CANCEL", () => this.cancel());
    }
    this.page.replaceChildren(...parts);
    if (focus) this.page.querySelector(`[data-id="${focus}"]`)?.focus({ preventScroll: true });
  }

  show(title, text) {
    this.card = [title, text];
    this.cardBox.replaceChildren(el("h2", {}, title), el("p", {}, text), ...(this.message ? [el("p.warn", { role: "alert" }, this.message)] : []));
  }

  /** A playable character by chance; the name, age and sex stay. */
  random() {
    const s = this.sheet, pick = n => Math.floor(Math.random() * n);
    s.base = [5, 5, 5, 5, 5, 5, 5]; s.points = 5; s.tags.clear(); s.traits.clear();
    for (let n = 0; n < 3; n++) s.lower(pick(7));
    while (s.points > 0) s.raise(pick(7));
    while (s.tags.size < MAX_TAGS) { const i = pick(18); if (!s.tags.has(i)) s.toggleTag(i); }
  }

  key(code) {
    if (code === "Escape") (this.locked ? () => this.done(this.sheet) : this.cancel)();
    else if (code === "KeyC" && this.locked) this.done(this.sheet);
  }
}
