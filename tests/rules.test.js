import test from "node:test";
import assert from "node:assert/strict";
import { Sheet, SKILL, toHit, rollDamage, rollAttack, apCost, canAim, reach, chanceColor, START_POINTS } from "../game/rules.js";
import { WEAPONS, weapon, MODELS, BY_SKILL } from "../game/weapons.js";
import { rng } from "../engine/math.js";

test("a plain character has the classic numbers", () => {
  const s = new Sheet();
  assert.deepEqual([s.maxHp, s.maxAp, s.ac, s.carry, s.melee, s.sequence, s.healing, s.crit, s.poison, s.radiation], [30, 7, 5, 150, 1, 10, 1, 5, 25, 10]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(i => s.skill(i)),
    [25, 10, 10, 50, 40, 20, 20, 15, 20, 20, 15, 20, 20, 15, 25, 20, 25, 20]);
});

test("tags and traits", () => {
  const s = new Sheet();
  s.toggleTag(0); s.toggleTrait("Gifted"); s.toggleTrait("Small Frame");
  assert.equal(s.toggleTrait("Bruiser"), false, "only two traits");
  assert.deepEqual(s.base.map((_, i) => s.stat(i)), [6, 6, 6, 6, 6, 7, 6]);
  assert.equal(s.skill(0), 5 + 4 * 7 + 20 - 10);
  assert.equal(s.carry, 25 + 15 * 6);
  const k = new Sheet({ traits: ["Kamikaze", "Heavy Handed"] });
  assert.deepEqual([k.ac, k.sequence, k.melee], [0, 15, 5]);
  assert.equal(new Sheet({ traits: ["Bruiser"] }).maxAp, 5);
});

test("creation spends points and won't start half done", () => {
  const s = new Sheet();
  assert.match(s.problem, /character points/);
  for (let i = 0; i < START_POINTS; i++) assert.ok(s.raise(5));
  assert.equal(s.raise(0), false);
  assert.equal(s.stat(5), 10);
  assert.match(s.problem, /tag skills/);
  [0, 4, 5].forEach(i => s.toggleTag(i));
  assert.equal(s.toggleTag(6), false);
  assert.equal(s.problem, null);
  s.toggleTrait("Small Frame");
  assert.match(s.problem, /between 1 and 10/);
});

const pistol = weapon("10mm Pistol"), shot = (sheet, more = {}) => toHit({ sheet, weapon: pistol, mode: pistol.modes[0], distance: 6, ac: 5, ...more });
test("to-hit follows skill, distance, armour class, cover and strength", () => {
  const s = new Sheet(), good = new Sheet({ tags: [0], base: [5, 8, 5, 5, 5, 9, 5] });
  assert.equal(shot(s), 25 - 0 - 5);                      // six metres is exactly what Perception 5 makes up for
  assert.equal(shot(s, { distance: 10 }), 25 - 16 - 5);
  assert.equal(shot(s, { distance: 1 }), 25 + 20 - 5);    // point blank
  assert.ok(shot(good) > shot(s) + 30);
  assert.equal(shot(good, { exposed: 0.5 }), shot(good) - 20);
  assert.equal(shot(good, { crowd: 1, distance: 14 }), shot(good, { distance: 14 }) - 10);
  assert.ok(shot(good, { stance: 2, distance: 20 }) > shot(good, { distance: 20 }));
  assert.equal(shot(s, { targetDown: true }), shot(s) + 40);
  const weak = new Sheet({ base: [2, 8, 5, 5, 5, 9, 5], tags: [0] });
  assert.equal(shot(weak, { distance: 12 }), shot(good, { distance: 12 }) - 20);
  assert.equal(shot(new Sheet({ extra: { 0: 300 } })), 95);
});

test("each weapon uses the right skill", () => {
  const using = i => BY_SKILL.find(g => g[0] === i)?.[1].map(w => w.name) ?? [];
  assert.ok(using("Small Guns").includes("Hunting Rifle") && using("Big Guns").includes("Rocket Launcher") && using("Energy Weapons").includes("Plasma Rifle"));
  assert.ok(using("Unarmed").includes("Power Fist") && using("Melee Weapons").includes("Super Sledge") && using("Throwing").includes("Grenade (Frag)"));
  assert.equal(BY_SKILL.flatMap(g => g[1]).length, WEAPONS.length);
  assert.equal(new Set(WEAPONS.map(w => w.name)).size, WEAPONS.length);
  for (const w of WEAPONS) { assert.ok(MODELS[w.model], w.name); for (const m of w.modes) assert.ok(m.range > 0 && m.ap >= 0 && w.max >= w.min, w.name); }
});

test("action points and aiming", () => {
  const s = new Sheet(), fast = new Sheet({ traits: ["Fast Shot"] }), knife = weapon("Knife");
  assert.equal(apCost(s, pistol.modes[0]), 5);
  assert.equal(apCost(s, pistol.modes[0], true), 6);
  assert.equal(apCost(fast, pistol.modes[0]), 4);
  assert.equal(apCost(fast, knife.modes[0]), 3);
  assert.ok(canAim(s, pistol.modes[0]) && !canAim(fast, pistol.modes[0]) && !canAim(s, weapon("Minigun").modes[0]));
  assert.equal(reach(s, weapon("Rock").modes[0]), 15.5);
  assert.equal(reach(new Sheet({ base: [2, 5, 5, 5, 5, 5, 5] }), weapon("Rock").modes[0]), 6.5);
});

test("damage and rolls", () => {
  const r = rng(5), s = new Sheet(), bare = { dt: 0, dr: 0 }, tough = { dt: 4, dr: 40 };
  const avg = (w, t, sheet = s) => { let n = 0; for (let i = 0; i < 4000; i++) n += rollDamage(r, sheet, w, w.modes[0], t); return n / 4000; };
  assert.ok(Math.abs(avg(pistol, bare) - 8.5) < 0.2);
  assert.ok(Math.abs(avg(pistol, tough) - 4.5 * 0.6) < 0.3);
  assert.ok(avg(weapon("Knife"), bare, new Sheet({ base: [10, 5, 5, 5, 5, 5, 5] })) > avg(weapon("Knife"), bare) + 1.5);
  assert.equal(avg(weapon("Grenade (Pulse)"), bare), 0);
  let hits = 0;
  for (let i = 0; i < 8000; i++) hits += ["hit", "critical"].includes(rollAttack(r, 60, s)) ? 1 : 0;
  assert.ok(Math.abs(hits / 8000 - 0.6) < 0.02);
});

test("to-hit colours run from red to green", () => {
  assert.equal(chanceColor(5), "#ff0000");
  assert.equal(chanceColor(95), "#00fc00");
  assert.equal(new Set([5, 30, 50, 70, 90].map(chanceColor)).size, 5);
});
