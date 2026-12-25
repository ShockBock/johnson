import test from "node:test";
import assert from "node:assert/strict";
import { MOVES } from "../game/moves.js";
import { sample, joints, THIGH, SHIN, UPPER, FORE } from "../game/poses.js";
import { deathFor, Death } from "../game/deaths.js";
import { sunAt, clockText, LAMPS } from "../game/sun.js";
import { World } from "../engine/world.js";
import { Particles } from "../engine/particles.js";
import { Character } from "../game/character.js";
import { Combat } from "../game/combat.js";
import { Battle } from "../game/battle.js";

const C = { skin: [1, 1, 1], joint: [0, 0, 0], pad: [1, 1, 1] };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("every frame of every move is a whole body above ground", () => {
  for (const [name, [n]] of Object.entries(MOVES)) for (let k = 0; k < n; k += 0.5) {
    const p = sample(name, k), j = joints(p), at = `${name} ${k}`;
    assert.ok(p.every(Number.isFinite), at);
    for (const s of ["L", "R"]) {
      for (const [a, b, l] of [["hip", "knee", THIGH], ["knee", "ankle", SHIN], ["shoulder", "elbow", UPPER], ["elbow", "wrist", FORE]])
        assert.ok(Math.abs(far(j[a + s], j[b + s]) - l) < 0.005, `${at}: ${a}${s}`);
    }
    for (const [joint, pos] of Object.entries(j)) assert.ok(pos[2] > -0.02, `${at}: ${joint} at ${pos[2]}`);
  }
});

test("a killing blow picks its death", () => {
  const how = (type, more = {}) => deathFor({ type, amount: 5, ...more }, () => 0);
  assert.equal(how("normal"), null);
  assert.equal(how("normal", { critical: true, kind: "single" }), "hole");
  assert.equal(how("normal", { bloody: true, kind: "burst" }), "riddled");
  assert.equal(how("normal", { critical: true, kind: "swing", model: "knife" }), "half");
  for (const [type, death] of [["fire", "burn"], ["plasma", "melt"], ["electrical", "shock"], ["explosion", "blast"], ["laser", "half"]])
    assert.equal(how(type, { critical: true }), death);
});

for (const kind of ["hole", "rip", "riddled", "half", "burn", "shock", "melt", "blast"]) test(`death comes to an end: ${kind}`, () => {
  const world = new World(30, 30);
  world.build();
  const a = new Character(12, 15, 0, C), b = new Character(15, 15, 0, C);
  const game = { world, everyone: [a, b], player: a, particles: new Particles(), time: 0, log() {}, fightChanged() {} };
  game.battle = new Battle(game);
  game.combat = new Combat(game);
  const step = () => { b.update(1 / 60, world); game.combat.update(1 / 60); game.particles.update(1 / 60); };
  step();
  b.hurt(9999, a.pos);
  b.death = new Death(b, kind, a.pos);
  step();
  assert.ok(b.death.busy);
  for (let i = 0; i < 600; i++) step();
  assert.ok(!b.death.busy);
  assert.ok([...b.pos].every(Number.isFinite));
  for (const p of b.death.pieces) assert.ok(p.pos.every(Number.isFinite) && p.pos[2] > -0.05 && p.pos[2] < 0.6, `piece at ${p.pos}`);
  b.death.draw({ add(mesh, ...rest) { assert.ok(rest.slice(0, 4).flat().every(Number.isFinite)); }, next() {} });
});

test("the sun goes from east by south to west, and is gone at night", () => {
  assert.ok(sunAt(8).dir[0] > 0.5 && sunAt(16).dir[0] < -0.5);
  const noon = sunAt(12).dir;
  assert.ok(noon[1] < 0 && Math.abs(noon[0]) < 1e-9 && noon[2] > sunAt(9).dir[2]);
  assert.ok(sunAt(10).strength > 0.4);
  for (const h of [0, 3, 5.9, 18.1, 22]) assert.equal(sunAt(h).strength, 0);
  for (let h = 0; h <= 24; h += 0.25) { const s = sunAt(h); assert.ok(Math.abs(Math.hypot(...s.dir) - 1) < 1e-9 && s.tint.every(v => v > 0 && v <= 1)); }
  assert.deepEqual([0, 9.0834, 12, 13.5, 24].map(clockText), ["12:00 AM", "9:05 AM", "12:00 PM", "1:30 PM", "12:00 AM"]);
});

test("body parts at rest never stick into walls, crates or curbs", () => {
  let gone = 0, kept = 0;
  for (const kind of ["blast", "rip", "half"]) for (let n = 0; n < 30; n++) {
    const world = new World(12, 12);
    for (let i = 2; i < 10; i++) { world.setEdge("h", i, 7, {}); world.setEdge("v", 2, i - 1, { height: 1 }); }
    world.crate[world.cell(8, 5)] = 1;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) world.road[world.cell(i, j)] = 1;
    world.build();
    const a = new Character(5, 2 + n % 3, 0, C), b = new Character(5 + n % 4, 5.6, n, C);
    const game = { world, everyone: [a, b], player: a, particles: new Particles(), time: 0, log() {}, fightChanged() {} };
    game.battle = new Battle(game);
    game.combat = new Combat(game);
    const step = () => { b.update(1 / 60, world); game.combat.update(1 / 60); };
    step();
    b.hurt(9999, a.pos);
    b.death = new Death(b, kind, a.pos);
    for (let i = 0; i < 700; i++) step();
    for (const p of b.death.pieces) { assert.ok(p.still && !p.clips(world), `${kind}: ${p.group} at ${p.pos}`); kept++; }
    gone += (kind === "blast" ? 7 - b.death.pieces.length : kind === "rip" ? b.death.look.hide.size - 2 + 2 - b.death.pieces.length : b.death.look.hide.size);
  }
  assert.ok(gone > 5 && kept > 20, `${gone} taken away, ${kept} kept`);
});

test("after a messy death nothing of the body moves again, even when hit", () => {
  for (const kind of ["hole", "riddled", "half", "rip", "burn", "shock", "melt", "blast"]) for (let n = 0; n < 4; n++) {
    const world = new World(14, 14);
    for (let i = 3; i < 11; i++) world.setEdge("h", i, 8, {});
    world.build();
    const a = new Character(4, 7, 0, C), b = new Character(7, 7, n, C);
    const game = { world, everyone: [a, b], player: a, particles: new Particles(), time: 0, log() {}, fightChanged() {} };
    game.battle = new Battle(game);
    game.combat = new Combat(game);
    const run = steps => { for (let i = 0; i < steps; i++) { b.update(1 / 60, world); game.combat.update(1 / 60); } };
    const look = () => { const o = []; b.draw({ add: (...item) => o.push(item.slice(0, 6)), next() {} }); return JSON.stringify(o); };
    run(1);
    b.hurt(9999, a.pos);
    b.death = new Death(b, kind, a.pos);
    run(60 * 6.5);
    assert.ok(b.death.frozen, kind);
    const before = look();
    b.hurt(50, [7, 5, 0], { force: 8, down: true });
    run(150);
    assert.equal(look(), before, kind);
  }
});

test("lamps in vaults light tiles evenly enough, and never those under the sun", () => {
  const { fill, key, from } = LAMPS.lamps, light = n => fill.map((f, c) => f + key[c] * Math.max(0, n[0] * from[0] + n[1] * from[1] + n[2] * from[2]));
  assert.ok(Math.abs(Math.hypot(...from) - 1) < 1e-2);
  // Walls to the south and west and floors: none dark, and none with a cast that would muddy the green
  for (const n of [[0, -1, 0], [-1, 0, 0], [0, 0, 1]]) { const l = light(n); assert.ok(Math.min(...l) > 0.5 && Math.max(...l) < 1.1); assert.ok(Math.max(...l) / Math.min(...l) < 1.1, `${n}: ${l}`); }
  for (const h of [0, 6, 12]) assert.equal(sunAt(h).lamps, undefined);
});
