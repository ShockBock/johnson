import { CATEGORIES } from "./items.js";
import { describe } from "./bag.js";
import { weigh } from "./weights.js";
import { SKILLS, weaponSkill, apCost } from "./rules.js";
import { amountBox, giveMenu } from "./panels.js";
import { el } from "./dom.js";

const note = (bag, e) => bag.hands[0] === e ? "hand 1" : bag.hands[1] === e ? "hand 2" : bag.worn === e ? "worn" : "";

/** What is in a bag, under the headings of CATEGORIES. pick(entry) is called for a click. */
function contents(bag, pick, at = null) {
  const out = [];
  for (const [title, kind] of CATEGORIES) {
    const list = bag.entries.filter(e => e.item.kind === kind).sort((a, b) => a.item.name.localeCompare(b.item.name));
    if (!list.length) continue;
    out.push(el("h3", {}, title), ...list.map(e => el("button.row" + (e === at ? ".at" : ""), { onclick: () => pick(e) }, el("span", {}, describe(e)), el("span.note", {}, note(bag, e)))));
  }
  return out.length ? out : [el("p.none", {}, "Nothing.")];
}

/** The player's inventory: everything carried on the left, hands and armor on the right, and what can be done with the item picked. */
export class Inventory {
  constructor(game, close) {
    Object.assign(this, { game, close, bag: game.player.bag });
    this.at = this.bag.held ?? this.bag.entries[0] ?? null;
    this.list = el(".list.glass", { tabIndex: -1 });
    this.side = el(".side", {});
    this.root = el(".screen.dim", {}, el(".page.inventory.metal", {}, el(".top", {}, el("h2", {}, "INVENTORY" + (game.squad.length > 1 ? ": " + game.player.sheet.short.toUpperCase() : "")), el(".ends", {}, ...(game.close.length > 1 ? [el("button.word", { onclick: () => this.give() }, "GIVE")] : []), el("button.word", { onclick: close }, "DONE"))), el(".split", {}, this.list, this.side)));
    this.draw();
  }

  draw() {
    const { bag, game } = this, p = game.player;
    if (this.at && !bag.entries.includes(this.at)) this.at = bag.held ?? bag.entries[0] ?? null;
    const top = this.list.scrollTop;
    this.list.replaceChildren(...contents(bag, e => { this.at = e; this.draw(); }, this.at));
    this.list.scrollTop = top;
    const slot = (label, e, empty, on) => el("button.slot.glass" + (on ? ".on" : ""), { disabled: !e, onclick: () => { this.at = e; this.draw(); } }, el("span.label", {}, label), el("span", {}, e ? describe(e) : empty));
    this.side.replaceChildren(
      slot("Hand 1", bag.hands[0], "Empty", bag.active === 0), slot("Hand 2", bag.hands[1], "Empty", bag.active === 1), slot("Armor", bag.worn, "None", false),
      el(".stats.glass", {}, el("p", {}, el("span", {}, "Hit Points"), el("span", {}, p.hp + "/" + p.sheet.maxHp)), el("p", {}, el("span", {}, "Armor Class"), el("span", {}, p.ac)), el("p" + (p.laden ? ".bad" : ""), {}, el("span", {}, "Weight"), el("span", {}, bag.weight + "/" + p.sheet.carry)), ...(this.at ? this.about(this.at) : [])),
      el(".acts", {}, ...(this.at ? this.acts(this.at) : []).map(([label, act]) => el("button.word", { onclick: () => { act(); this.draw(); } }, label))));
  }

  about({ item: i, loaded, ammo, count }) {
    const s = this.game.player.sheet, line = (k, v, bad) => el("p" + (bad ? ".bad" : ""), {}, el("span", {}, k), el("span", {}, v));
    const signed = n => (n > 0 ? "+" : "") + n;
    const out = [el("h3", {}, i.name)];
    if (i.kind === "weapon") {
      const skill = weaponSkill(i, i.modes[0]);
      out.push(line("Damage", `${i.min}-${i.max} ${i.type}`), line(SKILLS[skill].name, s.skill(skill) + "%"), line("Strength", i.st, i.st > s.stat(0)));
      for (const m of i.modes) out.push(line(m.kind[0].toUpperCase() + m.kind.slice(1), `range ${m.range}, AP ${apCost(s, m)}`));
      if (i.capacity) out.push(line("Loaded", `${loaded}/${i.capacity}${loaded && ammo ? " " + ammo.name : ""}`));
    } else if (i.kind === "ammo") out.push(line("Caliber", i.caliber), line("Target's AC", signed(i.ac)), line("Target's DR", signed(i.dr) + "%"), line("Damage", `x${i.mult}/${i.div}`));
    else if (i.kind === "apparel") out.push(line("Armor Class", i.ac), ...Object.entries(i.dt).filter(([k]) => k !== "emp").map(([k, dt]) => line(k[0].toUpperCase() + k.slice(1), `${dt} / ${i.dr[k]}%`)));
    else if (i.heal) out.push(line("Heals", i.heal[0] === i.heal[1] ? i.heal[0] : i.heal.join("-")));
    else out.push(el("p", {}, "No use yet."));
    out.push(line("Weight", weigh(i.name, count)));
    return out;
  }

  acts(e) {
    const { bag, game } = this, i = e.item;
    if (i.kind === "weapon") return [
      ...[0, 1].map(h => bag.hands[h] === e ? ["EMPTY HAND " + (h + 1), () => game.hold(null, h)] : ["HAND " + (h + 1), () => game.hold(e, h)]),
      ...(bag.canLoad(e) ? [["RELOAD", () => { bag.load(e); game.sounds.ready(i, game.player.pos); }]] : []),
      ...(e.loaded && e.ammo ? [["UNLOAD", () => bag.unload(e)]] : [])];
    if (i.kind === "ammo") return bag.hands.map((h, n) => [h, n]).filter(([h]) => h && h.item.ammo && bag.fits(i, h) && (h.loaded < h.item.capacity || h.ammo !== i))
      .map(([h, n]) => ["LOAD HAND " + (n + 1), () => { bag.load(h, e); game.sounds.ready(h.item, game.player.pos); }]);
    if (i.kind === "apparel") return [bag.worn === e ? ["TAKE OFF", () => { bag.worn = null; }] : ["WEAR", () => { bag.worn = e; }]];
    return i.heal ? [["USE", () => game.useItem(e)]] : [];
  }

  /** Hand things to someone of the squad close by, and take some. */
  give() {
    const { game, close } = this, back = () => game.open(() => new Inventory(game, close));
    game.open(() => giveMenu(game, back, c => game.open(() => new Loot(game, c, back))));
  }

  key(code) { if (code === "Escape" || code === "KeyI") this.close(); }
}

/** Going through someone's things: yours on the left, theirs on the right. A click hands an item over. */
export class Loot {
  constructor(game, source, close) {
    Object.assign(this, { game, source, close });
    this.mine = el(".list.glass", { tabIndex: -1 });
    this.theirs = el(".list.glass", { tabIndex: -1 });
    this.weight = el("span", {});
    this.all = el("button.word", { onclick: () => { for (const e of [...source.bag.entries]) source.bag.give(e, game.player.bag); game.sounds.ui("pickUp"); this.draw(); } }, "TAKE ALL");
    this.root = el(".screen.dim", {}, el(".page.loot.metal", {},
      el(".two", {}, el("h2", {}, game.player.sheet.short), el("h2", {}, source.name === "None" ? "You" : source.name), this.mine, this.theirs),
      el(".ends", {}, this.weight, this.all, el("button.word", { onclick: close }, "DONE"))));
    this.draw();
  }

  draw() {
    const me = this.game.player.bag, them = this.source.bag;
    for (const [list, from, to] of [[this.mine, me, them], [this.theirs, them, me]]) {
      const top = list.scrollTop;
      list.replaceChildren(...contents(from, e => this.move(e, from, to)));
      list.scrollTop = top;
    }
    this.all.disabled = !them.entries.length;
    const { player } = this.game;
    this.weight.className = player.laden ? "bad" : "";
    this.weight.textContent = `Weight ${me.weight}/${player.sheet.carry}`;
  }

  move(e, from, to) {
    const go = n => { this.ask(null); from.give(e, to, n); this.game.sounds.ui(to === this.source.bag ? "putDown" : "pickUp"); this.draw(); };
    if (e.count === 1) go(1);
    else this.ask(amountBox(e.item.name, e.count, e.count, "OK", go, () => this.ask(null)));
  }

  ask(box) {
    this.box?.root.remove();
    this.box = box;
    if (box) { this.root.append(box.root); box.focus(); }
  }

  key(code) {
    if (this.box) this.box.key(code);
    else if (code === "Escape") this.close();
  }
}
