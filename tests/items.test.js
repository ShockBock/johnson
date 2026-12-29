import test from "node:test";
import assert from "node:assert/strict";
import { ITEMS, CATEGORIES, item, fits } from "../game/items.js";
import { WEAPONS, UNARMED, weapon } from "../game/weapons.js";
import { Bag, describe } from "../game/bag.js";
import { weigh } from "../game/weights.js";
import { person, startingBag, PEOPLE } from "../game/people.js";
import { Character } from "../game/character.js";
import { bestWeapon } from "../game/battle.js";
import { Sheet, rollDamage } from "../game/rules.js";
import { BUFFS, applyBuff } from "../game/buffs.js";
import { START, HOUR, DAY, hourOf, atHour, onDay, dayOf, weekday, clockText } from "../game/sun.js";
import { rng } from "../engine/math.js";

const pistol = weapon("10mm Pistol"), jhp = item("10mm JHP"), ap = item("10mm AP");

test("every item has one name and a heading, and every gun has ammo that fits", () => {
  assert.equal(new Set(ITEMS.map(i => i.name)).size, ITEMS.length);
  const kinds = CATEGORIES.map(c => c[1]);
  for (const i of ITEMS) assert.ok(kinds.includes(i.kind), i.name);
  for (const k of kinds) assert.ok(ITEMS.some(i => i.kind === k), k);
  for (const w of WEAPONS) if (w !== UNARMED) { if (w.ammo) assert.ok(w.capacity > 0 && fits(item(w.ammo), w), w.name); if (["single", "burst", "flame"].includes(w.modes[0].kind)) assert.ok(w.capacity > 0, w.name); }
});

test("everyone starts with a pistol, 20 rounds and 5 stimpaks", () => {
  const b = startingBag();
  assert.deepEqual(b.entries.map(describe).sort(), ["10mm JHP x8", "10mm Pistol (12/12)", "Stimpak x5"]);
  assert.equal(b.held.item, pistol);
  assert.equal(b.hands[1], null);
});

test("loading, swapping ammo and unloading never makes or loses a round", () => {
  const b = new Bag(), gun = b.add(pistol, 1, { loaded: 0, ammo: null });
  b.add(jhp, 15); b.add(ap, 5);
  const total = i => b.count(i) + (gun.ammo === i ? gun.loaded : 0);
  assert.ok(!b.ready(gun) && b.canLoad(gun));
  assert.equal(b.load(gun), 12);
  assert.ok(!b.canLoad(gun), "full");
  gun.loaded = 2; b.remove(b.entries.find(e => e.item === jhp));
  assert.ok(!b.canLoad(gun), "no topping up with another kind");
  assert.equal(b.load(gun, b.entries.find(e => e.item === ap)), 5);
  assert.deepEqual([total(jhp), total(ap)], [2, 5]);
  b.unload(gun);
  assert.deepEqual([gun.loaded, b.count(jhp), b.count(ap)], [0, 2, 5]);
  assert.equal(b.load(gun, b.add(item("5mm JHP"), 20)), 0, "wrong caliber");
});

test("handing things over takes them out of hands and off the body", () => {
  const a = new Bag(), b = new Bag(), gun = a.add(pistol), coat = a.add(item("Leather Armor"));
  a.hold(gun); a.worn = coat; gun.loaded = 3;
  a.give(gun, b); a.give(coat, b);
  assert.deepEqual([a.entries.length, a.held, a.worn], [0, null, null]);
  assert.equal(b.entries[0].loaded, 3);
  const caps = a.add(item("Money"), 50);
  a.give(caps, b, 20); a.give(caps, b, 10);
  assert.deepEqual([caps.count, b.count(item("Money"))], [20, 30]);
  a.give(caps, b, 999);
  assert.deepEqual([a.entries.length, b.count(item("Money"))], [0, 50]);
  const c = new Bag(), one = c.add(pistol);
  c.hold(one, 0); c.hold(one, 1);
  assert.deepEqual(c.hands, [null, one]);
});

test("someone out of ammo picks another gun, then a blade, then fists", () => {
  const c = new Character(0, 0, 0, {}, { bag: new Bag(), sheet: new Sheet() });
  const rifle = c.bag.add(weapon("Hunting Rifle"), 1, { loaded: 0 }), gun = c.bag.add(pistol, 1, { loaded: 0 }), knife = c.bag.add(weapon("Knife")), better = c.bag.add(weapon("Combat Knife"));
  const rounds = c.bag.add(jhp, 4);
  assert.equal(bestWeapon(c), gun, "an empty gun with rounds to spare will do");
  c.bag.remove(rounds);
  assert.equal(bestWeapon(c), better);
  rifle.loaded = 1;
  assert.equal(bestWeapon(c), rifle);
  for (const e of [rifle, knife, better]) c.bag.remove(e);
  assert.equal(bestWeapon(c), null);
});

test("armor and ammo change the damage", () => {
  const avg = (guard, ammo) => { const r = rng(3); let n = 0; for (let i = 0; i < 4000; i++) n += rollDamage(r, new Sheet(), pistol, pistol.modes[0], guard, null, ammo); return n / 4000; };
  const c = new Character(0, 0, 0, {}, {}), bare = c.guard("normal");
  c.bag.worn = c.bag.add(item("Combat Armor"));
  const clad = c.guard("normal");
  assert.deepEqual([bare, clad], [{ dt: 0, dr: 0 }, { dt: 5, dr: 40 }]);
  assert.equal(c.ac, c.sheet.ac + 20);
  assert.ok(avg(clad) < avg(bare) / 2);
  assert.ok(Math.abs(avg(bare, jhp) - 2 * avg(bare) * 0.75) < 0.4 && avg(bare, ap) < avg(bare));
});

test("people carry what they fight with", () => {
  const r = rng(4), names = new Set();
  for (let n = 0; n < 200; n++) for (const kind of ["townsperson", "guard", "thug", "raider", "gunner"]) {
    const { bag } = person(kind, r);
    if (bag.held) { assert.ok(bag.entries.includes(bag.held) && bag.ready(bag.held)); names.add(bag.held.item.name); }
    for (const e of bag.entries) assert.ok(e.count > 0 && (!e.item.capacity || e.count === 1));
  }
  assert.ok(names.size > 10);
});

test("levels add hit points", () => {
  const s = new Sheet({ tags: [0] }), hp = s.maxHp;
  s.level = 5;
  assert.equal(s.maxHp, hp + 16);
});

test("each ready-made character has the right ammo for both guns", () => {
  assert.deepEqual(BUFFS.map(b => [b.name, b.level, b.skills]), [["Chad", 5, 25], ["Chad's dad", 10, 50], ["Super chad", 15, 75], ["Mega chad", 20, 100], ["Giga chad", 30, 150]]);
  for (const b of BUFFS) {
    assert.ok(fits(b.ammo[0][0], b.left) && fits(b.ammo[1][0], b.right), b.name);
    assert.equal(b.armor.kind, "apparel");
  }
});

test("becoming one sets level, skills, hands, armor and ammo, and again adds nothing", () => {
  const c = new Character(0, 0, 0, {}, { bag: startingBag(), sheet: new Sheet({ tags: [0] }) }), before = c.sheet.skill(0);
  c.bag.held.loaded = 3;
  for (const b of [...BUFFS, ...BUFFS]) {
    applyBuff(c, b);
    const look = () => [c.sheet.level, c.sheet.skill(0) - before, ...c.bag.hands.map(h => h.item), c.weapon, c.bag.worn.item, ...b.ammo.map(([a]) => c.bag.count(a))], first = look();
    assert.deepEqual(first, [b.level, b.skills, b.left, b.right, b.left, b.armor, ...first.slice(6)]);
    b.ammo.forEach(([a, n]) => assert.ok(c.bag.count(a) >= n));
    for (const h of c.bag.hands) assert.ok(h.loaded === h.item.capacity && fits(h.ammo, h.item));
    assert.equal(c.hp, c.sheet.maxHp);
    const size = c.bag.entries.length;
    applyBuff(c, b);
    assert.deepEqual([look(), c.bag.entries.length], [first, size]);
  }
  const gun = c.bag.hands[1], cells = item("Micro Fusion Cell");
  applyBuff(c, BUFFS[0]);
  assert.ok(c.bag.entries.includes(gun), "nothing is taken away");
  c.bag.load(c.bag.hands[0], c.bag.add(ap, 50));
  applyBuff(c, BUFFS[0]);
  assert.deepEqual([c.bag.count(ap), c.bag.held.ammo, c.bag.count(cells)], [50, jhp, 100], "other ammo goes back in the bag");
});

test("the calendar starts on Saturday, June 28, 2132 and carries over midnight", () => {
  assert.deepEqual([weekday(START), dayOf(START), hourOf(START)], ["Saturday", "2132-06-28", 9]);
  assert.equal(dayOf(START + 72 * HOUR), "2132-07-01");
  const late = atHour(START, 23.75);
  assert.deepEqual([dayOf(late), clockText(hourOf(late)), dayOf(late + HOUR)], ["2132-06-28", "11:45 PM", "2132-06-29"]);
  const other = onDay(late, "1998-10-29");
  assert.deepEqual([dayOf(other), hourOf(other)], ["1998-10-29", 23.75]);
  assert.equal(onDay(START, ""), START);
  assert.equal(hourOf(-HOUR), 23);
  assert.equal(DAY, 24 * HOUR);
});

test("things weigh what they do in Fallout 2: ammo by the pack, guns with what is in them, power armor half", () => {
  const { bag } = new Character(0, 0, 0, {}, { bag: startingBag() });
  assert.equal(bag.weight, 3 + 1 + 1);   // the pistol, the rounds in it, the rounds beside it
  assert.deepEqual([["10mm JHP", 24], ["10mm JHP", 25], ["Explosive Rocket", 4], ["Minigun", 1], ["Stimpak", 9], ["Hardened Power Armor", 1]].map(a => weigh(...a)), [1, 2, 12, 28, 0, 50]);
  for (const i of ITEMS) assert.ok(weigh(i.name) >= 0 && (i.kind !== "ammo" || weigh(i.name) > 0) && (i.kind !== "apparel" || weigh(i.name) > 0), i.name);
  for (const kind of Object.keys(PEOPLE)) for (let k = 0; k < 40; k++) { const p = person(kind); assert.ok(p.bag.weight <= p.sheet.carry, kind); }
});
