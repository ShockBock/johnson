import test from "node:test";
import assert from "node:assert/strict";
import { World, WALL } from "../engine/world.js";
import { Particles } from "../engine/particles.js";
import { Combat } from "../game/combat.js";
import { Character } from "../game/character.js";
import { WEAPONS } from "../game/weapons.js";
import { BODY_BOX, MUZZLE_Z } from "../game/rig.js";

const C = { skin: [1, 1, 1], joint: [0, 0, 0], pad: [1, 1, 1] };
/** Shooter at (3, 5) facing a target at x, with a line of wall just in front of the target. */
function range(wall, stance, targetStance, x = 11.5) {
  const world = new World(24, 11);
  if (wall) for (let j = 0; j < 11; j++) world.setEdge("v", 11, j, { side: -1, ...wall });
  world.build();
  const who = new Character(3, 5.5, 0, C, stance), foe = new Character(x, 5.5, Math.PI / 2, C, targetStance);
  who.weapon = WEAPONS[1];
  const game = { world, everyone: [who, foe], particles: new Particles() };
  return { game, who, foe, combat: game.combat = new Combat(game) };
}
/** Can the shooter hit any part of the target? */
function exposed({ combat, who, foe }) {
  const top = BODY_BOX[foe.stance][3];
  for (let f = 0.05; f < 1; f += 0.05) {
    const point = [foe.pos[0], foe.pos[1], top * f], d = combat.line(who, { point, body: foe });
    if (combat.trace(who.eye, d, 90, who)?.body === foe) return true;
  }
  return false;
}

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

test("a rifle shot knocks a dummy down and it gets up again", () => {
  const r = range(null, 0, 0);
  r.combat.fire(r.who, { point: [11.5, 5.5, 1.1], body: r.foe });
  assert.ok(!r.foe.up);
  for (let i = 0; i < 60 * 7; i++) r.foe.update(1 / 60, r.game.world);
  assert.ok(r.foe.settled && r.foe.health === 100);
});

test("grenades clear a full wall, land by the target and go off", () => {
  for (const goal of [13, 15, 20]) {
    const r = range(FULL, 0, 0, 22);
    r.who.weapon = WEAPONS[4];
    r.who.pos[0] = 8;
    const { end } = r.combat.preview(r.who, [goal, 5.5, 0]);
    assert.ok(end[0] > 11 && Math.abs(end[0] - goal) < 1.6, `aimed ${goal}, ended ${end[0]}`);
    r.combat.throwGrenade(r.who, [goal, 5.5, 0]);
    for (let i = 0; i < 60 * 4; i++) r.combat.update(1 / 60);
    assert.equal(r.combat.grenades.length, 0);
    assert.ok(Math.hypot(r.combat.scorches[0].pos[0] - end[0]) < 0.1, "goes off where the preview said");
  }
});

test("blasts are stopped by walls", () => {
  for (const [wall, hurt] of [[null, true], [FULL, false]]) {
    const r = range(wall, 0, 0);
    r.combat.explode([10, 5.5, 0.1], 3.5);
    assert.equal(r.foe.hits > 0, hurt);
    for (let i = 0; i < 60; i++) r.foe.update(1 / 60, r.game.world);
    assert.ok(r.game.world.free(...r.foe.pos), "never thrown into a wall");
  }
});

test("rockets hit the ground aimed at, a body, or the wall in the way", () => {
  for (const [wall, target, x] of [[null, null, 9], [FULL, null, 10.8], [null, "foe", 11.4], [WAIST, null, 13]]) {
    const r = range(wall, 0, 0, target ? 11.5 : 21);
    r.who.weapon = WEAPONS[3];
    r.combat.fire(r.who, target ? { point: [11.4, 5.5, 1.1], body: r.foe } : { point: [wall ? 13 : 9, 5.5, 0] });
    let at = null;
    for (let i = 0; i < 300 && r.combat.rockets.length; i++) { at = r.combat.rockets[0].pos; const flash = r.combat.flashes.length; r.combat.update(1 / 60); if (r.combat.flashes.length > flash) at = r.combat.flashes.at(-1).pos; }
    assert.equal(r.combat.rockets.length, 0);
    assert.ok(Math.abs(at[0] - x) < 0.5, `burst at ${at[0]}, wanted ${x}`);
  }
});
