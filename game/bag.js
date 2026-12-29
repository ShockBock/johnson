import { item, fits } from "./items.js";
import { weigh } from "./weights.js";

/**
 * What someone carries: a list of entries {item, count}. Weapons that take ammo never stack, and also have {loaded, ammo}:
 * how much is in them, and of what. What is in the hands and worn is in the list as well.
 */
export class Bag {
  entries = [];
  hands = [null, null];
  active = 0;            // the hand in use
  worn = null;

  get held() { return this.hands[this.active]; }

  count(what) { return this.entries.reduce((n, e) => n + (e.item === what ? e.count : 0), 0); }

  /** Pounds, with what is in the guns. */
  get weight() { return this.entries.reduce((sum, e) => sum + weigh(e.item.name, e.count) + (e.loaded && e.ammo ? weigh(e.ammo.name, e.loaded) : 0), 0); }

  /** Put something in. Weapons come loaded unless told otherwise. Returns the (last) entry. */
  add(what, count = 1, { loaded = what.capacity, ammo = what.ammo && item(what.ammo) } = {}) {
    if (what.capacity) {
      let e;
      for (let n = 0; n < count; n++) this.entries.push(e = { item: what, count: 1, loaded, ammo });
      return e;
    }
    let e = this.entries.find(e => e.item === what);
    if (e) e.count += count;
    else this.entries.push(e = { item: what, count });
    return e;
  }

  /** Take some or all of an entry out. */
  remove(entry, count = entry.count) {
    entry.count -= count;
    if (entry.count > 0) return;
    this.entries = this.entries.filter(e => e !== entry);
    this.hands = this.hands.map(h => h === entry ? null : h);
    if (this.worn === entry) this.worn = null;
  }

  /** Hand some or all of an entry over to another bag. */
  give(entry, to, count = entry.count) {
    count = Math.min(count, entry.count);
    this.remove(entry, count);
    to.add(entry.item, count, entry);
  }

  /** Put a weapon in a hand; from the other one if it is there. null empties the hand. */
  hold(entry, hand = this.active) {
    this.hands = this.hands.map((h, i) => i === hand ? entry : h === entry ? null : h);
  }

  /* ---- ammo ---- */

  /** Is there something to shoot, or no need for it? */
  ready(entry) { return !entry.item.capacity || entry.loaded > 0; }

  /** The ammo that would go into a weapon next: more of the same, or anything that fits an empty one. */
  spare(entry) {
    const all = this.entries.filter(e => fits(e.item, entry.item)), same = all.find(e => e.item === entry.ammo);
    return same ?? (entry.loaded ? null : all[0] ?? null);
  }
  fits(ammo, entry) { return fits(ammo, entry.item); }
  canLoad(entry) { return entry.loaded < entry.item.capacity && (!entry.item.ammo || !!this.spare(entry)); }

  /** Fill a weapon up. Another kind of ammo than what is in it replaces that. Returns how much went in. */
  load(entry, from = this.spare(entry)) {
    const { capacity, ammo } = entry.item;
    if (!ammo) { const n = capacity - entry.loaded; entry.loaded = capacity; return n; }   // the Solar Scorcher drinks sunlight
    if (!from || !fits(from.item, entry.item)) return 0;
    if (entry.loaded && entry.ammo !== from.item) this.unload(entry);
    const n = Math.min(capacity - entry.loaded, from.count);
    entry.ammo = from.item;
    entry.loaded += n;
    this.remove(from, n);
    return n;
  }

  unload(entry) {
    if (!entry.loaded || !entry.ammo) return;
    this.add(entry.ammo, entry.loaded);
    entry.loaded = 0;
  }
}

/** An entry in words: "10mm Pistol (12/12)", "10mm JHP x88". */
export function describe(e) {
  return e.item.name + (e.item.capacity ? ` (${e.loaded}/${e.item.capacity})` : e.count > 1 ? " x" + e.count : "");
}
