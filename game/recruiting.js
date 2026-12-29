import { SKILLS } from "./rules.js";
import { el, at } from "./dom.js";

/** Six ready-made characters in a grid, to pick companions from. done(list of {letter, sheet}) and back() close it. */
export class RecruitScreen {
  constructor({ sheet, recruits, done, back, refuse = () => {} }) {
    Object.assign(this, { recruits, done, back, refuse, most: sheet.maxCompanions, chosen: new Set() });
    this.count = el("span.num");
    this.said = el("p.said", { role: "status", style: at(20, 449, 340, 24) });
    this.cards = recruits.map((r, n) => this.#card(r, n));
    this.root = el(".screen.dim", {}, el(".page.recruits", {},
      el(".metal.header", { style: at(11, 5, 618, 26) }, "CHOOSE YOUR COMPANIONS"), ...this.cards,
      el(".metal.plate", { style: at(11, 410, 618, 30) }, el("span", {}, "COMPANIONS"), this.count), this.said,
      el("button.metal.word", { style: at(424, 449, 100, 24), onclick: back }, "BACK"),
      el("button.metal.word", { style: at(529, 449, 100, 24), onclick: () => this.finish() }, "START")));
    this.draw();
  }

  #card({ letter, sheet: s }, n) {
    const name = s.name.toUpperCase();
    return el("button.metal.recruit", { style: at(11 + 209 * (n % 3), 38 + 185 * Math.floor(n / 3), 200, 177), onclick: () => this.toggle(n), "aria-label": s.name },
      el(".portrait.glass", {}, letter),
      el(".about", {}, el("p", {}, s.sex), el("p", {}, "Age " + s.age), el("h3", {}, "Tag skills"), ...[...s.tags].sort((a, b) => a - b).map(i => el("p", {}, SKILLS[i].name))),
      el(".tab", {}, name));
  }

  toggle(n) {
    const { chosen, most } = this;
    this.said.textContent = "";
    if (chosen.has(n)) chosen.delete(n);
    else if (chosen.size < most) chosen.add(n);
    else { this.said.textContent = most ? `Your Charisma allows ${most}.` : "Your Charisma is too low."; this.refuse(); }
    this.draw();
  }

  draw() {
    this.count.textContent = `${this.chosen.size} / ${this.most}`;
    this.cards.forEach((c, n) => { const on = this.chosen.has(n); c.classList.toggle("on", on); c.setAttribute("aria-pressed", on); });
  }

  finish() { this.done(this.recruits.filter((_, n) => this.chosen.has(n))); }

  key(code) {
    const n = ["KeyA", "KeyB", "KeyC", "KeyD", "KeyE", "KeyF"].indexOf(code);
    if (n >= 0) this.toggle(n);
    else if (code === "Escape") this.back();
    else if (code === "Enter" && document.activeElement?.tagName !== "BUTTON") this.finish();
  }
}
