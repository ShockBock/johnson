import test from "node:test";
import assert from "node:assert/strict";
import { World, WALL } from "../engine/world.js";
import { Particles } from "../engine/particles.js";
import { Combat } from "../game/combat.js";
import { Character } from "../game/character.js";
import { Battle } from "../game/battle.js";
import { weapon, WEAPONS } from "../game/weapons.js";
import { person } from "../game/people.js";
import { makeTown } from "../game/town.js";
import { Sheet, isMelee } from "../game/rules.js";
import { rng } from "../engine/math.js";
import { BODY_BOX, MUZZLE_Z } from "../game/rig.js";

const C = { skin: [1, 1, 1], joint: [0, 0, 0], pad: [1, 1, 1] };
/** Shooter at (3, 5) facing a target at x, with a line of wall just in front of the target. */
function range(wall, stance, targetStance, x = 11.5) {
  const world = new World(24, 11);
  if (wall) for (let j = 0; j < 11; j++) world.setEdge("v", 11, j, { side: -1, ...wall });
  world.build();
  const sure = { extra: Object.fromEntries([0, 1, 2, 3, 4, 5].map(i => [i, 250])) };
  const who = new Character(3, 5.5, 0, C, { stance, side: "player", sheet: new Sheet({ ...sure, base: [10, 10, 5, 5, 5, 5, 1] }), weapon: weapon("Hunting Rifle") });
  const foe = new Character(x, 5.5, Math.PI / 2, C, { stance: targetStance, sheet: new Sheet({ name: "Dummy", hpBonus: 500 }) });
  return stage(world, [who, foe]);
}
function stage(world, everyone, seed = 1) {
  const game = { world, everyone, player: everyone[0], particles: new Particles(), time: 0, lines: [], log(s) { this.lines.push(s); }, fightChanged() {} };
  game.battle = new Battle(game);
  game.combat = new Combat(game);
  game.combat.random = rng(seed);
  game.step = (dt = 1 / 60) => {
    game.time += dt;
    game.battle.update(dt);
    for (const c of everyone) c.update(dt, world, !!game.battle.current);
    game.combat.update(dt);
    game.particles.update(dt);
  };
  return { game, who: everyone[0], foe: everyone[1], combat: game.combat };
}
/** Make one attack and let it play out. The other side holds still. */
function attack(r, name, target = { body: r.foe }, mode = 0) {
  r.who.equip(weapon(name)); r.who.modeIndex = mode; r.who.ap = 20;
  const info = r.combat.judge(r.who, target);
  assert.ok(info.ok, name + ": " + info.reason);
  r.combat.attack(r.who, target, info);
  for (let i = 0; i < 60 * 8 && (r.who.action || r.combat.flying); i++) { for (const c of r.game.everyone) c.update(1 / 60, r.game.world); r.combat.update(1 / 60); }
  assert.ok(!r.who.action, name + " finished");
  return info;
}
const exposed = ({ combat, who, foe }) => combat.judge(who, { body: foe }).ok;

test("bodies are lower than the wall that should hide them", () => {
  assert.ok(BODY_BOX[1][3] < WALL.waist && BODY_BOX[2][3] < WALL.low);
  assert.ok(MUZZLE_Z[0] > WALL.waist && MUZZLE_Z[1] > WALL.low && MUZZLE_Z[1] < WALL.waist && MUZZLE_Z[2] < WALL.low);
});

const LOW = { height: WALL.low }, WAIST = { height: WALL.waist }, FULL = {}, WINDOW = { kind: "window" }, DOOR = { kind: "door" };
for (const [name, wall, me, foe, want] of [
  ["no wall", null, 0, 2, true],
  ["over a waist wall at someone standing", WAIST, 0, 0, true],
  ["waist wall hides someone crouched", WAIST, 0, 1, false],
  ["crouched can't shoot over a waist wall", WAIST, 1, 1, false],
  ["crouched shoots over a low wall at someone crouched", LOW, 1, 1, true],
  ["low wall hides someone prone", LOW, 1, 2, false],
  ["full wall stops everything", FULL, 0, 0, false],
  ["through a window at someone standing", WINDOW, 0, 0, true],
  ["window sill hides someone crouched", WINDOW, 0, 1, false],
  ["through a doorway at someone prone", DOOR, 0, 2, true]
]) test("cover: " + name, () => assert.equal(exposed(range(wall, me, foe)), want));

test("half a body showing is harder to hit than all of it", () => {
  const chance = wall => { const r = range(wall, 0, 0); r.who.sheet.extra[0] = 40; r.who.sheet.base[1] = 5; return r.combat.judge(r.who, { body: r.foe }).chance; };
  assert.ok(chance(null) > chance(WAIST) + 10 && chance(WAIST) > 5, chance(null) + " " + chance(WAIST));
});

test("every weapon can be used in every mode and does its damage", () => {
  for (const w of WEAPONS) w.modes.forEach((m, k) => {
    let hurt = 0;
    for (let n = 0; n < 6 && !hurt; n++) {
      const r = range(null, 0, 0, isMelee(m) ? 3.9 : m.range > 7 ? 10 : 6);
      r.combat.random = rng(n + 3);
      attack(r, w.name, { body: r.foe }, k);
      hurt = r.foe.sheet.maxHp - r.foe.hp;
      assert.ok(r.game.battle.active, "a fight starts");
    }
    assert.ok(w.type === "emp" ? hurt === 0 : hurt > 0, w.name + " " + m.kind);
  });
});

test("shots land about as often as promised", () => {
  let hits = 0, promised = 0;
  for (let n = 0; n < 300; n++) {
    const r = range(null, 0, 0);
    r.who.sheet.extra[0] = 40; r.who.sheet.base[1] = 4; r.combat.random = rng(n + 1);
    promised += attack(r, "Hunting Rifle").chance / 300;
    hits += r.foe.hp < r.foe.sheet.maxHp ? 1 : 0;
  }
  assert.ok(promised > 20 && promised < 80 && Math.abs(hits / 3 - promised) < 9, `${hits / 3} for ${promised}`);
});

test("no shooting through walls, out of range, or without the action points", () => {
  const r = range(FULL, 0, 0), judge = () => r.combat.judge(r.who, { body: r.foe }).reason;
  assert.equal(judge(), "blocked");
  const o = range(null, 0, 0);
  o.who.equip(weapon("Knife"));
  assert.equal(o.combat.judge(o.who, { body: o.foe }).reason, "range");
  o.who.equip(weapon("Hunting Rifle")); o.game.battle.active = true; o.who.ap = 3;
  assert.equal(o.combat.judge(o.who, { body: o.foe }).reason, "ap");
});

test("grenades clear a full wall, land by the target and go off", () => {
  for (const goal of [13, 15, 20]) {
    const r = range(FULL, 0, 0, 22.5);
    r.who.pos[0] = 8;
    r.who.equip(weapon("Grenade (Frag)"));
    const { end } = r.combat.preview(r.who, [goal, 5.5, 0]);
    assert.ok(end[0] > 11 && Math.abs(end[0] - goal) < 1.6, `aimed ${goal}, ended ${end[0]}`);
    attack(r, "Grenade (Frag)", { point: [goal, 5.5, 0] });
    assert.ok(Math.abs(r.combat.scorches[0].pos[0] - end[0]) < 0.1, "goes off where the preview said");
  }
});

test("blasts are stopped by walls", () => {
  for (const [wall, hurt] of [[null, true], [FULL, false]]) {
    const r = range(wall, 0, 0), w = weapon("Grenade (Frag)");
    r.combat.explode([10, 5.5, 0.1], 3.5, 1, { who: r.who, weapon: w, mode: w.modes[0] });
    assert.equal(r.foe.hp < r.foe.sheet.maxHp, hurt);
    for (let i = 0; i < 60; i++) r.foe.update(1 / 60, r.game.world);
    assert.ok(r.game.world.free(...r.foe.pos), "never thrown into a wall");
  }
});

test("rockets go off at the ground aimed at or the wall in the way", () => {
  for (const [wall, x] of [[null, 9], [FULL, 10.8]]) {
    const r = range(wall, 0, 0, 21);
    let at = null;
    const { explode } = r.combat;
    r.combat.explode = function (p, ...rest) { at = p[0]; return explode.call(this, p, ...rest); };
    attack(r, "Rocket Launcher", { point: [wall ? 13 : 9, 5.5, 0] });
    assert.ok(Math.abs(at - x) < 0.6, `burst at ${at}, wanted ${x}`);
  }
});

for (const turns of [true, false]) test((turns ? "turn-based" : "real-time") + " battles run to an end by themselves", () => {
  for (let seed = 1; seed <= 6; seed++) {
    const town = makeTown(seed), R = rng(seed), [x, y] = town.spawn;
    const everyone = [new Character(x, y, 0, C, { side: "player", sheet: new Sheet({ hpBonus: 100000 }) })];
    const near = town.people.slice(0, 7);
    near.forEach((p, i) => { const { colors, ...o } = person(i < 2 ? "guard" : i % 2 ? "raider" : "thug", R); everyone.push(new Character(p.x, p.y, p.yaw, C, o)); });
    const { game } = stage(town.world, everyone, seed);
    game.battle.turns = turns;
    const old = Math.random; Math.random = R;
    try {
      game.battle.wounded(everyone[0], everyone[3]);
      let t = 0;
      for (; t < 60 * 600 && game.battle.active; t++) { game.battle.endPlayerTurn(); game.step(); for (const c of everyone) assert.ok(c.ap > -1e-6 && Number.isFinite(c.pos[0])); }
      const left = everyone.filter(c => c.side === "hostile" && !c.dead);
      assert.ok(game.lines.some(s => / hits? /.test(s)), "someone was hit");
      assert.ok(!game.battle.active, `seed ${seed}: still fighting after ${t / 60 | 0} s, ${left.length} hostile, round ${game.battle.round}`);
    } finally { Math.random = old; }
  }
});
