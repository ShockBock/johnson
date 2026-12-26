import { el } from "./dom.js";
import { RELOAD_AP } from "./battle.js";

const three = n => (n < 0 ? "-" : "") + String(Math.abs(Math.round(n))).padStart(3, "0");
const set = (e, text) => { if (e.textContent !== String(text)) e.textContent = text; };

/** The interface bar: messages, inventory, weapon in hand, action points, hit points and armor class. */
export class Hud {
  constructor(game) {
    this.game = game;
    const button = (cls, label, title, act) => el("button." + cls, { title, onclick: e => { e.currentTarget.blur(); act(); } }, label);
    this.lines = el(".log.glass", { role: "log", "aria-label": "Messages" });
    this.lamps = Array.from({ length: 10 }, () => el("i"));
    this.name = el(".wname"); this.mode = el(".wmode"); this.cost = el(".wcost"); this.ammo = el(".wammo");
    this.item = el("button.item", { title: "Click: aim or reload   Right-click: attack mode (N)", onclick: () => game.useWeapon(), oncontextmenu: e => { e.preventDefault(); game.cycleMode(); } }, this.name, this.ammo, this.mode, this.cost);
    this.hand = button("word", "", "Other hand (B)", () => game.swapHands());
    this.hand.classList.add("hand");
    this.hp = el("span.num"); this.ac = el("span.num");
    this.turns = button("word", "", "Turn-based or real time (T)", () => game.toggleTurns());
    this.end = button("word", "", "Space", () => game.space());
    this.stop = button("word", "END COMBAT", "Enter", () => game.battle.tryEnd());
    this.state = el(".state", { "aria-live": "polite" });
    this.root = el(".hud", {},
      this.state,
      el(".bar.metal", {}, this.lines,
        el(".col", {}, button("word", "INV", "Inventory (I)", () => game.toggle("inventory")), button("word", "OPT", "Options (Esc)", () => game.toggle("options"))),
        el(".middle", {}, el(".lamps", {}, ...this.lamps), el(".held", {}, this.hand, this.item)),
        el(".counters", {}, el("label", {}, "HP"), this.hp, el("label", {}, "AC"), this.ac),
        el(".col", {}, button("word", "SKILLDEX", "Skilldex (S)", () => game.toggle("skilldex")), button("word", "CHA", "Character (C)", () => game.toggle("character")), this.turns),
        el(".col.fight", {}, this.end, this.stop)));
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
    const g = this.game, p = g.player, b = g.battle, mine = !b.current || b.current === p;
    const ap = b.active ? p.ap : p.sheet.maxAp;
    this.lamps.forEach((l, i) => { l.className = !mine ? "red" : i < Math.floor(ap + 0.001) ? "green" : ""; });
    set(this.name, p.weapon.name);
    const held = p.bag.held, reload = p.reloading;
    set(this.hand, p.bag.active + 1);
    set(this.ammo, !held ? "" : held.item.capacity ? `${held.loaded}/${held.item.capacity}` : held.count > 1 ? "x" + held.count : "");
    this.ammo.classList.toggle("bad", !!held && !p.bag.ready(held));
    set(this.mode, reload ? "reload" : (p.aimed ? "aimed " : "") + p.mode.kind);
    set(this.cost, "AP " + (reload ? RELOAD_AP : g.apFor(p.aimed)));
    set(this.hp, three(p.hp));
    this.hp.classList.toggle("bad", p.hp < p.sheet.maxHp / 3);
    set(this.ac, three(p.ac));
    set(this.turns, b.turns ? "TURNS" : "REAL TIME");
    const turnBased = b.active && b.turns;
    set(this.end, turnBased ? "END TURN" : g.paused ? "RESUME" : "PAUSE");
    this.end.disabled = turnBased && !b.playerMay;
    this.stop.disabled = !b.active;
    this.root.classList.toggle("fighting", b.active);
    set(this.state, g.paused ? "PAUSED" : turnBased ? (mine ? "YOUR TURN" : b.current.name.toUpperCase()) : p.sneaking ? "SNEAK" : "");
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
