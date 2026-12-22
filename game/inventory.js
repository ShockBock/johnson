import { BY_SKILL } from "./weapons.js";
import { SKILL, apCost } from "./rules.js";
import { el } from "./dom.js";

const MODE_WORDS = { punch: "punch", kick: "kick", swing: "swing", thrust: "thrust", throw: "throw", single: "single", burst: "burst", flame: "flame" };

/** The inventory: every weapon as a line of text. Click one to hold it, or press a number to put it on that key. */
export class Inventory {
  constructor(game, close) {
    this.game = game;
    this.close = close;
    this.rows = new Map();
    const p = game.player, list = el(".list", { tabIndex: -1 });
    for (const [skill, weapons] of BY_SKILL) {
      list.append(el(".group", {}, el("span", {}, skill), el("span", {}, p.sheet.skill(SKILL[skill]) + "%")));
      for (const w of weapons) {
        const row = el("button.row", { onclick: () => { game.equip(w); this.mark(); } },
          el("span.key"), el("span.name", {}, w.name), el("span", {}, `${w.min}-${w.max} ${w.type}`),
          el("span", {}, w.modes.map(m => MODE_WORDS[m.kind]).join("/")), el("span", {}, w.modes.map(m => m.range).join("/")),
          el("span", {}, w.modes.map(m => apCost(p.sheet, m)).join("/")), el("span" + (w.st > p.sheet.stat(0) ? ".bad" : ""), {}, w.st));
        row.onmouseenter = row.onfocus = () => { this.at = w; this.mark(); };
        this.rows.set(w, row);
        list.append(row);
      }
    }
    this.at = p.weapon;
    this.root = el(".screen.dim", {}, el(".page.inventory.metal", {},
      el(".top", {}, el("h2", {}, "INVENTORY"), el("span", {}, "Click: hold / 1-9, 0: put on key"), el("button.word", { onclick: close }, "DONE")),
      el(".row.head", {}, ...["Key", "Weapon", "Damage", "Attack", "Range", "AP", "ST"].map(t => el("span", {}, t))), list));
    this.mark();
    setTimeout(() => this.rows.get(p.weapon)?.scrollIntoView({ block: "center" }));
  }

  mark() {
    const { slots, player } = this.game;
    for (const [w, row] of this.rows) {
      const i = slots.indexOf(w);
      row.firstChild.textContent = i < 0 ? "" : (i + 1) % 10;
      row.classList.toggle("held", w === player.weapon);
      row.classList.toggle("at", w === this.at);
    }
  }

  key(code) {
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
    if (digit) { this.game.assign((Number(digit[1]) + 9) % 10, this.at); this.mark(); }
    else if (code === "Escape" || code === "KeyI") this.close();
  }
}
