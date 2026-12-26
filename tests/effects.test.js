import test from "node:test";
import assert from "node:assert/strict";
import { Sprites, bloodCode, billows, LOOKS } from "../engine/effects.js";
import { Particles } from "../engine/particles.js";
import { Combat } from "../game/combat.js";
import { World } from "../engine/world.js";
import { blast, ring } from "../game/blasts.js";

const HOUR = 3600e3;
const combat = () => new Combat({ world: new World(12, 12), everyone: [], particles: new Particles(), log() {} });

test("blood takes an hour of the game's clock to dry", () => {
  const c = combat(), start = 5e12;
  c.dry(start);
  c.stain([5, 5, 0], 0.4, [0.5, 0, 0], 1);
  c.drop({ pos: [5, 5, 0], vel: [1, 0, -3], size: 0.02, color: [0.5, 0, 0], look: "drop" });
  for (let k = 1; k <= 30; k++) c.dry(start + k * 60e3);
  assert.ok(Math.abs(c.stains[0].dry - 0.5) < 1e-6 && Math.abs(c.spatter[0].dry - 0.5) < 1e-6);
  c.dry(start - 9 * HOUR);   // set back, by the Dev override
  assert.ok(Math.abs(c.stains[0].dry - 0.5) < 1e-6, "it doesn't get wet again, nor dry");
  c.stain([6, 6, 0], 0.4, [0.5, 0, 0], 1);
  c.dry(start - 8.5 * HOUR);
  assert.deepEqual(c.stains.map(s => +s.dry.toFixed(6)), [1, 0.5]);
  c.dry(start);
  assert.deepEqual(c.stains.map(s => s.dry), [1, 1]);
});

test("a blood mark's shape, variety and dryness survive being one number in the graphics card", () => {
  for (const [i, shape] of ["pool", "splat", "drop", "wall"].entries()) for (const seed of [0, 412.7, 999]) for (const dry of [0, 0.3, 1]) {
    const code = Math.fround(bloodCode(shape, seed, dry));
    assert.equal(Math.floor(code / 1000), i); assert.equal(Math.floor(code) % 1000, Math.floor(seed)); assert.ok(Math.abs(code % 1 / 0.99 - dry) < 1e-3);
  }
});

test("drops leave a long mark the flatter they come in, along their way, and are gone", () => {
  const c = combat(), P = c.game.particles;
  P.splat = p => c.drop(p);
  P.add({ look: "drop", pos: [5, 5, 0.5], vel: [6, 0, 0], size: 0.02, gravity: 9.8, life: 3, color: [1, 0, 0], splat: true });
  P.add({ look: "drop", pos: [5, 5, 0.5], vel: [0, 0, 0], size: 0.02, gravity: 9.8, life: 3, color: [1, 0, 0], splat: true });
  for (let k = 0; k < 60; k++) P.update(1 / 60);
  assert.equal(P.list.length, 0); assert.equal(c.spatter.length, 2);
  const long = s => Math.hypot(...s.a) / Math.hypot(...s.b), [flat, steep] = [...c.spatter].sort((a, b) => long(b) - long(a));
  assert.ok(long(flat) > 1.5 && long(steep) < 1.2 && flat.a[0] > 0 && Math.abs(flat.a[1]) < 1e-9);
});

test("blasts of every type burn out, and stay within bounds", () => {
  for (const type of ["explosion", "plasma", "emp"]) {
    const P = new Particles();
    blast(P, [5, 5, 0.2], 0, 1.15, type, true);
    assert.ok(P.list.length > 100 && P.list.length < 700);
    let most = 0;
    for (let k = 0; k < 60 * 12; k++) { P.update(1 / 60); most = Math.max(most, P.list.length); for (const p of P.list) assert.ok(p.pos.every(Number.isFinite) && Math.hypot(p.pos[0] - 5, p.pos[1] - 5) < 25); }
    assert.equal(P.list.length, 0); assert.ok(most < 1500, String(most));
  }
  const at = age => ring({ pos: [0, 0, 0], power: 1, age, life: 0.4 });
  assert.ok(at(0.3)[3] > at(0.1)[3] && at(0.4)[4] === 0);
});

test("sprites are drawn from the farthest to the nearest, however many there are", () => {
  const S = new Sprites(), n = 1300;
  for (let i = 0; i < n; i++) S.add({ pos: [i * 37 % n, 0, 0], size: 1, look: "puff", color: [1, 1, 1] });
  const d = S.sorted([1, 0, 0]);
  assert.equal(d.length, n * 16);
  for (let i = 0; i < n; i++) assert.equal(d[i * 16], n - 1 - i);
  assert.equal(d[7], LOOKS.puff);
});

test("the billows of smoke repeat without a seam", () => {
  const n = 64, b = billows(n), at = (x, y) => b[(y * n + x) * 4];
  let inside = 0, seam = 0;
  for (let k = 0; k < n; k++) { seam = Math.max(seam, Math.abs(at(0, k) - at(n - 1, k)), Math.abs(at(k, 0) - at(k, n - 1))); for (let x = 1; x < n; x++) inside = Math.max(inside, Math.abs(at(x, k) - at(x - 1, k))); }
  assert.ok(seam <= inside * 1.3, `${seam} ${inside}`);
});
