import { dist2d, apart } from "../engine/math.js";
import { cutPath, pathLength } from "./character.js";
import { isMelee, reach, weaponSkill } from "./rules.js";
import { UNARMED } from "./weapons.js";

export const RELOAD_AP = 2;

const REFILL = 3;          // in real time, seconds to win back a full set of action points
const FORGET = 12;         // seconds out of sight before a hostile gives up
/** The best weapon someone has: the best to shoot or throw with that isn't out of ammo, else the best for a brawl. null for bare hands. */
export function bestWeapon(c) {
  const worth = w => {
    const skill = c.sheet.skill(weaponSkill(w, w.modes[0])) - 20 * Math.max(0, w.st - c.sheet.stat(0));
    return (w.min + w.max) * Math.max(5, Math.min(95, skill));
  };
  const usable = c.bag.entries.filter(e => e.item.kind === "weapon" && (c.bag.ready(e) || c.bag.canLoad(e))).sort((a, b) => worth(b.item) - worth(a.item));
  const melee = usable.find(e => isMelee(e.item.modes[0]));
  return usable.find(e => !isMelee(e.item.modes[0])) ?? (melee && worth(melee.item) > worth(UNARMED) ? melee : null);
}
const enemies = (a, b) => (a.side === "hostile") !== (b.side === "hostile") && a.side !== "neutral" && b.side !== "neutral";

/** Who is fighting whom, whose turn it is, and what everyone but the player does about it. */
export class Battle {
  active = false;
  turns = true;            // turn-based, or real time with pause
  order = []; index = 0; round = 0;
  #think = 0; #look = 0; #idle = 0; #turnTime = 0; #quiet = 0;

  constructor(game) { this.game = game; }

  /** Whose turn it is in a turn-based fight, else null. */
  get current() { return this.active && this.turns ? this.order[this.index] ?? null : null; }
  /** The player's own people who are alive. */
  get squad() { return this.game.everyone.filter(c => c.side === "player" && !c.dead); }
  /** May the player give orders to the one they control now? */
  get playerMay() { const p = this.game.player; return !p.dead && (!this.current || (this.current === p && this.mayEnd)); }
  /** Is it the turn of one of the player's people, with nothing going on? */
  get mayEnd() { const c = this.current; return c?.side === "player" && !c.busy && c.up && !this.game.combat.flying; }

  setTurns(on) {
    this.turns = on;
    if (this.active && on) { this.#line(this.game.player); this.#begin(); }
  }

  /** Someone starts a fight, and in turns gets the first go. byHand: the player just wants to, so it lasts a round. */
  start(first, byHand = false) {
    if (this.active) return;
    this.byHand = byHand;
    this.active = true;
    this.round = 1; this.#quiet = 0;
    for (const c of this.game.everyone) { c.ap = c.sheet.maxAp; c.spareAp = 0; if (c !== first || !this.turns) c.stop(); }
    this.game.log("Combat begins.");
    this.game.sounds?.ui("fight");
    this.#line(first);
    if (this.turns) this.#begin(true);
    this.game.fightChanged();
  }

  end() {
    this.active = false;
    this.order = [];
    for (const c of this.game.everyone) { c.aware = false; c.ap = c.sheet.maxAp; c.spareAp = 0; if (c.side !== "player") c.stop(); if (!c.dead) c.down = Math.min(c.down, 1); }
    this.game.log("Combat ends.");
    this.game.sounds?.ui("peace");
    this.game.fightChanged();
  }

  /** The player asks to stop fighting (Enter). */
  tryEnd() {
    if (!this.active) return;
    if (this.game.everyone.some(c => c.side === "hostile" && c.aware && !c.dead && this.squad.some(p => this.game.world.sees(c.eye, [p.pos[0], p.pos[1], p.pos[2] + 1])))) this.game.log("You can't end combat with hostile creatures nearby.");
    else this.end();
  }

  // Everyone in the fight, quickest first
  #line(first) {
    const { squad } = this, all = this.game.everyone.filter(c => !c.dead && (c.side === "player" || c.aware || (c.side === "friendly" && squad.some(p => dist2d(c.pos, p.pos) < 25))));
    this.order = all.sort((a, b) => (b === first) - (a === first) || b.sheet.sequence - a.sheet.sequence);
    this.index = 0;
  }

  #begin(fresh = false) {
    const c = this.current;
    this.#turnTime = this.#idle = 0; this.#think = 0.25;
    if (!c) return;
    if (!fresh) c.ap = c.sheet.maxAp;
    c.spareAp = 0;
    if (c.down > 0) { c.down = 0; c.ap = Math.max(0, c.ap - 3); }   // getting up
    if (c.side === "player") { this.game.select?.(c); this.game.log(c === (this.game.leader ?? c) ? "Your turn." : c.name + "'s turn."); this.game.sounds?.ui("yourTurn"); }
  }

  /** Finish the current turn. Unspent action points help armour class until the next one. */
  next() {
    const c = this.current;
    if (!c) return;
    if (c.side === "player") this.game.sounds?.ui("turnOver");
    c.stop();
    c.spareAp = Math.floor(c.ap);
    do this.index++; while (this.order[this.index]?.dead);
    if (this.index >= this.order.length) {
      this.round++;
      this.#line();
      if (!this.#fighters()) return this.end();
    }
    this.#begin();
  }

  endPlayerTurn() { if (this.mayEnd) this.next(); }

  #fighters() { return this.game.everyone.some(c => c.side === "hostile" && c.aware && !c.dead); }

  /** An attack is made on someone: bystanders turn on whoever does it, and a fight starts. */
  provoke(who, target) {
    if (who.side === "player" && target.side !== "hostile" && target.side !== "player") {
      this.game.log(target.name + " turns hostile.");
      target.side = "hostile";
    }
    this.#alert(target.side === "hostile" ? target : who);
    this.start(who);
  }

  /** Someone was hurt, perhaps by accident. */
  wounded(who, target) {
    if (target.dead || who === target) return;
    if (who.side === "player" && target.side !== "hostile" && target.side !== "player") target.side = "hostile";
    if (target.side === "hostile") this.#alert(target);
    this.start(who);
  }

  #alert(c) {
    if (c.side !== "hostile") return;
    for (const o of this.game.everyone) if (o.side === "hostile" && !o.dead && (o === c || dist2d(o.pos, c.pos) < 9)) { o.aware = true; o.lastSeen = this.game.time; o.setStance(0); this.#join(o); }
  }

  #join(c) { if (this.active && !this.order.includes(c)) this.order.push(c); }

  /** How far a hostile notices one of the player's people from. */
  sight(c, p = this.game.player) {
    const r = 2 + 2 * c.sheet.stat(1);
    return p.sneaking ? r * Math.max(0.25, 1 - p.sheet.skill(8) / 130) : r;
  }

  update(dt) {
    const { game, squad } = this;
    if (!squad.length || game.leader?.dead) return;
    if ((this.#look -= dt) <= 0) {
      this.#look = 0.25;
      for (const c of game.everyone) {
        if (c.side !== "hostile" || c.dead) continue;
        const sees = squad.some(p => dist2d(c.pos, p.pos) < (c.aware ? 40 : this.sight(c, p)) && p.spots.some(s => game.world.sees(c.eye, s)));
        if (sees) c.lastSeen = game.time;
        if (sees && !c.aware) { this.#alert(c); this.start(c); }
        else if (c.aware && !this.turns && game.time - c.lastSeen > FORGET) c.aware = false;
      }
    }
    if (!this.active) return;
    this.#quiet = this.#fighters() ? 0 : this.#quiet + dt;
    if (this.#quiet > (this.byHand && this.round < 2 ? 20 : 1) && !game.combat.flying && !squad.some(p => p.action)) return this.end();

    if (!this.turns) {
      for (const c of game.everyone) {
        if (c.dead) continue;
        c.spareAp = 0;
        c.ap = Math.min(c.sheet.maxAp, c.ap + c.sheet.maxAp / REFILL * dt);
        if (c.side === "player" || !c.up || c.action) continue;
        if ((c.wait = (c.wait ?? Math.random() * 0.6) - dt) > 0) continue;
        c.wait = 0.35 + Math.random() * 0.3;
        if (c.aware || c.side === "friendly") this.#decide(c);
      }
      return;
    }

    const c = this.current;
    if (!c) return this.next();
    this.#turnTime += dt;
    if (c.dead) return this.next();
    if (c.busy || game.combat.flying) { this.#idle = 0; if (this.#turnTime < 25) return; }
    this.#idle += dt;
    if (c.side === "player") { if (c.ap < 1 && this.#idle > 0.5) this.next(); return; }
    if ((this.#think -= dt) > 0) return;
    this.#think = 0.15;
    if (this.#turnTime > 15 || !this.#decide(c)) this.next();
  }

  // One decision for a character the computer plays: attack or close in. Returns false when there is nothing (more) to do.
  #decide(c) {
    const { combat, world, everyone } = this.game;
    const foes = everyone.filter(o => !o.dead && enemies(c, o)).sort((a, b) => dist2d(a.pos, c.pos) - dist2d(b.pos, c.pos));
    const foe = foes[0];
    if (!foe || dist2d(foe.pos, c.pos) > 45) return false;
    if (!c.bag.held || !c.bag.ready(c.bag.held)) {
      if (c.bag.held && c.bag.canLoad(c.bag.held)) {
        if (c.ap < RELOAD_AP) return !this.turns;
        c.ap -= RELOAD_AP;
        c.bag.load(c.bag.held);
        this.game.sounds?.ready(c.weapon, c.pos);
        return true;
      }
      const other = bestWeapon(c);
      if (other !== c.bag.held) {
        c.wield(other);
        if (other) this.game.sounds?.ready(c.weapon, c.pos);
        this.game.log(c.name + (other ? " switches to " + c.weapon.name : " has nothing left to fight with") + ".");
        return true;
      }
    }
    let best = null;
    for (const body of foes.slice(0, 3)) c.weapon.modes.forEach((mode, i) => {
      const info = combat.judge(c, { body }, { mode, aimed: false });
      if (!info.ok || info.chance < (info.distance < 3 ? 1 : 10)) return;
      const worth = info.chance * (mode.kind === "burst" ? (info.distance < 7 ? 2 : 0.7) : 1);
      if (!best || worth > best.worth) best = { info, body, worth, i };
    });
    const waiting = c.ap < Math.min(...c.weapon.modes.map(m => m.ap));
    const farther = best && best.info.chance < 35 && best.info.distance > 6 && c.ap > best.info.ap + 2;
    if (best && !farther) { c.modeIndex = best.i; combat.attack(c, { body: best.body }, best.info); return true; }
    if (waiting && !this.turns && combat.judge(c, { body: foe }).seen.length && !isMelee(c.mode)) return true;   // stand and get the points back

    // Walk until there is a shot, or an arm's length away
    const route = c.route(world, foe.pos, everyone.filter(o => o !== c && o !== foe && o.up).map(o => o.pos));
    const total = pathLength(route), close = isMelee(c.weapon.modes[0]);
    let want = close ? reach(c.sheet, c.weapon.modes[0]) - 0.25 : Math.min(reach(c.sheet, c.weapon.modes[0]) - 1, 12);
    if (!best && !waiting && !close) want = Math.min(want, Math.max(1.5, dist2d(foe.pos, c.pos) - 3));   // no shot worth taking from here
    let go = total;
    for (let d = 0; d < total; d += 0.4) {
      const at = cutPath(route, d).at(-1);
      if (apart([at[0], at[1], at[2] ?? 0], foe.pos) <= want && world.sees([at[0], at[1], (at[2] ?? 0) + 1.4], [foe.pos[0], foe.pos[1], foe.pos[2] + (foe.stance > 0.5 ? 0.6 : 1.2)])) { go = d; break; }
    }
    if (farther && go < 0.5) go = Math.min(total, 3);
    if (this.turns) go = Math.min(go, c.ap / c.stepCost);
    if (best && go < 0.5) { c.modeIndex = best.i; combat.attack(c, { body: best.body }, best.info); return true; }
    if (go < 0.4) return false;
    c.follow(cutPath(route, go), true);
    return c.path.length > 0;
  }
}
