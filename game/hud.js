import { el } from "./dom.js";
import { RELOAD_AP } from "./battle.js";
import { apCost, canAim } from "./rules.js";

const SQUAD = 6;           // tabs: the main character and five companions
const set = (e, text) => { if (e.textContent !== String(text)) e.textContent = text; };
// Little figures for the stances, as [x, y, width, height] on a grid of 20
const FIGURES = {
  Stand: [[8, 1, 4, 4], [6, 6, 8, 7], [7, 13, 2.5, 6], [10.5, 13, 2.5, 6]],
  Crouch: [[8, 5, 4, 4], [6, 10, 8, 5], [5, 15, 4, 4], [10, 15, 6, 2], [13, 15, 3, 4]],
  Prone: [[1, 9, 4, 4], [5.5, 10, 7, 4], [12.5, 11, 7, 3]]
};
const figure = boxes => { const s = el("span"); s.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true">${boxes.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`).join("")}</svg>`; return s; };

/** The interface bar, laid out as in Fallout Tactics: messages, a tab for each of the squad, the one controlled with both hands and stances, and the menus. */
export class Hud {
  constructor(game) {
    this.game = game;
    const button = (cls, label, title, act) => el("button." + cls, { title, onclick: e => { e.currentTarget.blur(); act(e); } }, label);
    this.lines = el(".log.glass", { role: "log", "aria-label": "Messages" });
    this.tabs = Array.from({ length: SQUAD }, (_, i) => {
      const name = el("span"), health = el("i"), tab = button("member", name, "", e => { if (e.shiftKey) game.select(game.squad[i], true); else game.pickTab(i); });
      tab.append(el(".health", {}, health));
      return { tab, name, health };
    });
    this.lamps = Array.from({ length: 10 }, () => el("i"));
    this.letter = el("span.letter"); this.hp = el("span"); this.ac = el("span");
    this.portrait = button("portrait.glass", this.letter, "Show (Home)", () => game.center());
    this.portrait.append(el("span.vitals", {}, this.hp, this.ac));
    this.hands = [0, 1].map(h => {
      const name = el(".wname"), mode = el(".wmode"), cost = el(".wcost"), ammo = el(".wammo"), load = el("i");
      const item = el("button.item", { onclick: e => { e.currentTarget.blur(); game.useWeapon(h); }, oncontextmenu: e => { e.preventDefault(); if (game.player.bag.active === h) game.cycleMode(); } }, name, ammo, cost, mode, el(".load", {}, load));
      return { item, name, mode, cost, ammo, load };
    });
    this.stances = ["Stand", "Crouch", "Prone"].map((name, s) => { const b = button("word", figure(FIGURES[name]), name + ["", " (Q)", " (E)"][s], () => game.setStance(s)); b.setAttribute("aria-label", name); return b; });
    this.all = button("word.all", "ALL", "Select all (A)", () => game.selectAll());
    this.end = button("word", "", "Space", () => game.space());
    this.stop = button("word", "END COMBAT", "Enter", () => game.battle.tryEnd());
    this.state = el(".state", { "aria-live": "polite" });
    this.root = el(".hud", {},
      this.state,
      el(".fight.metal", {}, this.end, this.stop),
      el(".bar.metal", {}, this.lines,
        el(".team", {},
          el(".members", {}, ...this.tabs.map(t => t.tab)),
          el(".lamps", {}, ...this.lamps),
          el(".held", {}, this.all, this.portrait, ...this.hands.map(h => h.item), el(".stances", {}, ...this.stances))),
        el(".menus", {}, ...[["SKILL", "skilldex", "S"], ["INVENTORY", "inventory", "I"], ["CHARACTER", "character", "C"], ["PIP BOY", "pipboy", "P"], ["MENU", "options", "Esc"]].map(([label, what, key]) => button("word", label, key, () => game.toggle(what))))));
    // The number beside the cursor
    this.tip = el(".tip");
    this.fps = el(".fps", { "aria-hidden": "true" });
  }

  log(text) {
    this.lines.append(el("p", {}, text));
    while (this.lines.children.length > 60) this.lines.firstChild.remove();
    this.lines.scrollTop = this.lines.scrollHeight;
  }

  update() {
    const g = this.game, p = g.player, b = g.battle, turnBased = b.active && b.turns, mine = !b.current || b.current === p;
    this.tabs.forEach(({ tab, name, health }, i) => {
      const c = g.squad[i], share = c ? c.hp / c.sheet.maxHp : 0;
      tab.disabled = !c || c.dead;
      tab.className = "member" + (!c ? " empty" : c.dead ? " dead" : c === p ? " on" : !turnBased && g.selected.has(c) ? " chosen" : "");
      set(name, c ? c.sheet.short : "");
      const title = c ? `${c.sheet.short === "You" ? "You" : c.sheet.name} (${i + 1})   ${c.hp}/${c.sheet.maxHp}` : "";
      if (tab.title !== title) tab.title = title;
      health.style.width = share * 100 + "%";
      health.className = share > 0.6 ? "" : share > 0.3 ? "hurt" : "bad";
    });
    const ap = b.active ? p.ap : p.sheet.maxAp;
    this.lamps.forEach((l, i) => { l.className = !mine ? "red" : i < Math.floor(ap + 0.001) ? "green" : ""; });
    set(this.letter, p.letter ?? "");
    set(this.hp, p.hp + " HP"); set(this.ac, p.ac + " AC");
    this.hp.classList.toggle("bad", p.hp < p.sheet.maxHp / 3);
    this.hands.forEach((h, n) => this.#hand(h, n));
    this.stances.forEach((s, n) => s.classList.toggle("on", p.stanceGoal === n));
    this.all.disabled = turnBased || g.squad.length < 2;
    set(this.end, turnBased ? "END TURN" : g.paused ? "RESUME" : "PAUSE");
    this.end.disabled = turnBased && !b.mayEnd;
    this.stop.disabled = !b.active;
    this.root.classList.toggle("fighting", b.active);
    set(this.state, g.paused ? "PAUSED" : turnBased ? (b.current === g.leader ? "YOUR TURN" : (b.current?.name.toUpperCase() ?? "")) : p.sneaking ? "SNEAK" : "");
  }

  #hand({ item, name, mode, cost, ammo, load }, n) {
    const p = this.game.player, { bag } = p, held = bag.hands[n], on = bag.active === n, weapon = on ? p.weapon : held?.item;
    item.classList.toggle("on", on);
    const title = on ? "Click: aim or reload   Right-click: attack mode (N)" : "Use this hand (B)";
    if (item.title !== title) item.title = title;
    set(name, weapon?.name ?? "Empty");
    set(ammo, !held ? "" : held.item.capacity ? `${held.loaded}/${held.item.capacity}` : held.count > 1 ? "x" + held.count : "");
    ammo.classList.toggle("bad", !!held && !bag.ready(held));
    load.style.height = held?.item.capacity ? held.loaded / held.item.capacity * 100 + "%" : "0";
    const m = on ? p.mode : weapon?.modes[0], aimed = on && p.aimed, reload = on && p.reloading;
    set(mode, reload ? "reload" : m ? (aimed ? "aimed " : "") + m.kind : "");
    set(cost, reload ? RELOAD_AP + " AP" : m ? apCost(p.sheet, m, aimed && canAim(p.sheet, m)) + " AP" : "");
  }

  /** Frames per second, in the bottom left corner. */
  rate(n) { set(this.fps, n + " FPS"); }

  /** Show text by the cursor: {text, color} or null. */
  point(tip, x, y) {
    this.tip.style.display = tip ? "" : "none";
    if (!tip) return;
    set(this.tip, tip.text);
    this.tip.style.color = tip.color;
    this.tip.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 4)}px)`;
  }
}
