import test from "node:test";
import assert from "node:assert/strict";
import { World, WALL, STOREY, SLAB, FLIGHT, RISERS, BODY } from "../engine/world.js";
import { findPath } from "../engine/nav.js";
import { Camera } from "../engine/camera.js";
import { Particles } from "../engine/particles.js";
import { rng } from "../engine/math.js";
import { makeTown } from "../game/town.js";
import { Cutaway } from "../game/cutaway.js";
import { Character } from "../game/character.js";
import { Combat } from "../game/combat.js";
import { Battle } from "../game/battle.js";
import { weapon } from "../game/weapons.js";
import { Sheet } from "../game/rules.js";

const round = b => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1].map(v => Math.round(v * 1000) / 1000 + 0).join(" ");
const towns = [1, 2, 3, 4, 5, 6].map(s => makeTown(s)), high = makeTown(7, 140, 6);

/** A house of w x h cells from (2, 2) on, with some storeys and stairs up the east side. */
function house(storeys = 2, w = 8, h = 8) {
  const world = new World(w + 6, h + 6);
  for (let k = 0; k < storeys; k++) {
    const s = k ? world.addStorey() : world;
    for (let i = 2; i < 2 + w; i++) { s.setEdge("h", i, 2, {}); s.setEdge("h", i, 2 + h, {}); }
    for (let j = 2; j < 2 + h; j++) { s.setEdge("v", 2, j, {}); s.setEdge("v", 2 + w, j, {}); }
    if (k) for (let j = 2; j < 2 + h; j++) for (let i = 2; i < 2 + w; i++) s.floored[world.cell(i, j)] = 1;
  }
  world.setEdge("h", 4, 2, { kind: "door" });
  for (let k = 0; k < storeys - 1; k++) world.addFlight(k, 1 + w - 2 * k, 4, "n");
  return world.build();
}

test("upper floors are tiled as in johnson_prompt_demo.blend, with short tiles where outer walls stand", () => {
  // The demo's room is 4 x 4 cells: tiles of 1 m, and of 0.8 m along the two sides whose walls stand on its cells. Turned half round, as in world.test.js
  const w = new World(8, 8), s = w.addStorey();
  for (let k = 1; k < 5; k++) { w.setEdge("h", k, 1, {}); w.setEdge("h", k, 5, {}); w.setEdge("v", 1, k, {}); w.setEdge("v", 5, k, {}); }
  for (let j = 1; j < 5; j++) for (let i = 1; i < 5; i++) s.floored[w.cell(i, j)] = 1;
  const slabs = w.build().boxes.filter(b => b.slab), lines = [1.2, 2, 3, 4, 5], want = [];
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) want.push(round({ x0: lines[a], y0: lines[b], z0: 1.9, x1: lines[a + 1], y1: lines[b + 1], z1: 2 }));
  assert.deepEqual(slabs.map(round).sort(), want.sort());
  assert.deepEqual([SLAB, STOREY], [0.1, WALL.full]);
});

test("upper floors run on over the walls inside a building", () => {
  const w = house();
  for (let j = 2; j < 10; j++) if (j !== 4) w.setEdge("v", 6, j, {});
  for (let i = 2; i < 6; i++) w.setEdge("h", i, 6, {});
  w.build();
  const at = (i, j) => w.boxes.filter(b => b.slab && Math.floor(b.x0 + 1e-6) === i && Math.floor(b.y0 + 1e-6) === j).map(round);
  assert.deepEqual(at(6, 6), ["6 6 1.9 7 7 2"]); assert.deepEqual(at(6, 2), ["6 2.2 1.9 7 3 2"]); assert.deepEqual(at(2, 6), ["2.2 6 1.9 3 6.2 2", "2.2 6.2 1.9 3 7 2"]);   // beside a post and a wall
 
});

test("floors fill the rooms, run over inner walls and never into an outer one", () => {
  for (const { world } of [...towns, high]) {
    const covered = new Float32Array(world.w * world.h * world.storeys.length), n = world.w * world.h;
    for (const b of world.boxes) {
      const c = world.cell(Math.floor(b.x0 + 1e-6), Math.floor(b.y0 + 1e-6));
      if (b.slab) covered[b.storey * n + c] += (b.x1 - b.x0) * (b.y1 - b.y0);
      const [i, j] = [Math.floor(b.x0 + 1e-6), Math.floor(b.y0 + 1e-6)], s = world.storeys[b.storey], under = world.storeys[b.storey - 1], out = (i, j) => !s?.floored[world.cell(i, j)] && !under?.stair[world.cell(i, j)];
      if (b.slab) for (const o of world.lookup[c]) if (o !== b && o.storey < b.storey && !o.rail && (o.prop || (out(i - 1, j) && o.x1 < i + 0.201) || (out(i, j - 1) && o.y1 < j + 0.201))) assert.ok(Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0) < 1e-6 || Math.min(b.y1, o.y1) - Math.max(b.y0, o.y0) < 1e-6 || o.z1 <= b.z0 + 1e-6, `${round(b)} | ${round(o)}`);
    }
    for (const s of world.storeys.slice(1)) for (let c = 0; c < n; c++) {
      const area = covered[s.storey * n + c];
      if (!s.floored[c]) assert.equal(area, 0); else assert.ok(area >= 0.6 && area <= 1 + 1e-6, "" + area);
    }
  }
});

test("every wall above the ground stands on a wall or a floor, and none on a ruined one", () => {
  for (const { world } of [...towns, high]) for (const b of world.boxes) {
    if (!b.storey || !b.wall || b.prop || b.z0 > b.storey * STOREY + 1e-6) continue;
    const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2;
    assert.ok(world.lookup[world.cell(Math.floor(x), Math.floor(y))].some(o => Math.abs(o.z1 - b.z0) < 1e-6 && x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1), round(b));
  }
});

test("towns have buildings of one, two and three storeys, all of it within reach", () => {
  const heights = new Set();
  for (const { world, buildings, spawn, rooms } of [...towns, high]) {
    const seen = world.flood(...spawn.map(Math.floor)), n = world.w * world.h;
    for (const b of buildings) heights.add(b.storeys);
    if (world !== high.world) assert.ok(buildings.every(b => b.storeys <= 3));
    for (const s of world.storeys.slice(1)) for (let c = 0; c < n; c++) {
      if (s.floored[c] && !s.crate[c]) assert.ok(seen[s.storey * n + c], `storey ${s.storey}, cell ${c % world.w}, ${Math.floor(c / world.w)}`);
      if (s.floored[c]) { assert.ok(rooms[s.storey][c] && s.block[c]); assert.ok(world.storeys[s.storey - 1].floored[c] || world.storeys[s.storey - 1].stair[c] || rooms[s.storey - 1][c], "over a room"); }
    }
    for (const f of world.flights) {
      for (const [i, j] of world.steps(f)) assert.ok(world.storeys[f.storey].stair[world.cell(i, j)] && !world.storeys[f.storey + 1].floored[world.cell(i, j)], "a gap above the stairs");
      for (const [k, at] of [[0, -1], [1, FLIGHT]]) { const [[i, j]] = world.steps(f, at, at); assert.ok(world.storeys[f.storey + k].empty(i, j), "room at both ends"); }
    }
  }
  for (const k of [1, 2, 3, 6]) assert.ok(heights.has(k), k + " storeys");
});

test("stairs: ten steps of 0.2 m, walked from one floor to the next", () => {
  const w = house(), f = w.flights[0], steps = w.boxes.filter(b => b.step);
  assert.equal(steps.length, RISERS);
  steps.sort((a, b) => a.z1 - b.z1).forEach((b, k) => { assert.ok(Math.abs(b.z1 - 0.2 * (k + 1)) < 1e-9); assert.ok(Math.abs(b.y1 - b.y0 - 0.3) < 1e-9); });
  for (const b of steps) assert.ok(Math.abs(w.floor((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.z1) - b.z1) < 1e-9, "in the middle of a step one stands on it");
  const [i, j] = [f.i + 0.5, f.j];
  assert.equal(w.floor(i, j - 0.5, 0), 0); assert.equal(w.floor(i, j + FLIGHT + 0.5, 2), 2); assert.equal(w.floor(i, j + FLIGHT + 0.5, 0), 0);
  assert.deepEqual([w.storeyAt(i, j + 2.9, 1.95), w.storeyAt(i, j + 3.1, 2), w.storeyAt(4.5, 4.5, 1.8), w.storeyAt(4.5, 4.5, 2)], [0, 1, 0, 1]);

  for (const [from, to] of [[[4.5, 1.5, 0], [4.5, 8.5, 2]], [[4.5, 8.5, 2], [4.5, 1.5, 0]]]) {
    const c = new Character(from[0], from[1], 0, {}), path = findPath(w, from, to);
    c.pos = [...from];
    assert.deepEqual(path.at(-1), to);
    for (const run of [false, true]) {
      c.pos = [...from]; c.follow(path, run);
      let fast = 0;
      for (let n = 0; c.path.length && n < 4000; n++) { const z = c.pos[2]; c.update(1 / 60, w); fast = Math.max(fast, Math.abs(c.pos[2] - z)); assert.ok(Math.abs(c.pos[2] - w.floor(...c.pos.slice(0, 2), c.pos[2] + 0.25)) < 0.12, "feet on the steps"); }
      assert.ok(Math.hypot(c.pos[0] - to[0], c.pos[1] - to[1]) < 0.01 && Math.abs(c.pos[2] - to[2]) < 0.01 && fast < 0.08, `${c.pos} ${fast}`);
    }
  }
});

test("stairs: nobody walks onto them from the side, in under them, or off the floor above", () => {
  const w = house(), { i, j } = w.flights[0];
  for (let k = 0; k < FLIGHT; k++) for (const s of [0, 1]) assert.equal(w.next(s, i - 1, j + k, 1, 0), -1);
  assert.equal(w.next(0, i, j + FLIGHT, 0, -1), -1, "from behind");
  assert.equal(w.next(1, i, j - 1, 0, 1), -1, "off the floor above, at the low end");
  assert.ok(!w.clear([i - 0.5, j + 1.5, 0], [i + 0.5, j + 1.5, 0]) && !w.clear([i - 0.5, j + 1.5, 2], [i + 0.5, j + 1.5, 2]) && !w.clear([i + 0.5, j - 0.5, 2], [i + 0.5, j + 1, 2]));
  assert.ok(w.clear([i + 0.5, j + 3.5, 2], [i + 0.5, j + 2.6, 2]), "on at the top");
  const p = w.resolve([i - 0.1, j + 1.5, 2]);
  assert.ok(Math.abs(p[0] - i + BODY) < 1e-6, "pushed back from the railing");
});

test("a way leads up and down through any building, one storey after another", () => {
  for (const { world, buildings, spawn } of [towns[0], towns[4], high]) for (const b of buildings.filter(b => b.storeys > 2)) {
    const top = world.storeys[b.storeys - 1];
    let to = null;
    for (let j = b.y0; j < b.y1; j++) for (let i = b.x0; i < b.x1; i++) if (top.empty(i, j)) to ??= [i + 0.5, j + 0.5, top.z];
    const path = findPath(world, [...spawn, world.floor(...spawn)], to);
    assert.equal(path.at(-1)[2], top.z);
    for (let k = 1; k < path.length; k++) {
      assert.ok(Math.abs(path[k][2] - path[k - 1][2]) < 0.8, "no jumps");
      if (path[k][2] === path[k - 1][2]) assert.ok(world.clear(path[k - 1], path[k], BODY - 1e-4), `blocked leg ${path[k - 1]} -> ${path[k]}`);
    }
  }
});

test("floors stop shots, sight and what falls; the gap above the stairs doesn't", () => {
  const w = house();
  assert.ok(!w.sees([4.5, 4.5, 1.4], [4.5, 4.5, 3.4]) && !w.sees([4.5, 4.5, 3.4], [6.5, 6.5, 1]));
  const { i, j } = w.flights[0];
  assert.ok(w.sees([i + 0.5, j + 1, 1.7], [i + 0.5, j + 1, 3.4]) && w.sees([i - 0.5, j + 1, 3.4], [i + 0.5, j + 1, 1.5]), "railings are no cover");
  const P = new Particles();
  P.floor = (x, y, z) => w.floor(x, y, z);
  P.add({ pos: [4.5, 4.5, 3.5], vel: [0, 0, 0], size: 0.05, gravity: 9.8, life: 9 }); P.add({ pos: [4.5, 4.5, 1.5], vel: [0, 0, 0], size: 0.05, gravity: 9.8, life: 9 });
  for (let n = 0; n < 200; n++) P.update(1 / 60);
  assert.deepEqual(P.list.map(p => Math.round(p.pos[2] * 1000) / 1000), [2.025, 0.025]);
});

test("a click lands on the first floor that is shown, and on stairs", () => {
  const w = house(3), cam = new Camera(), from = p => p.map((v, a) => v - cam.fwd[a] * 50), near = (a, b) => assert.ok(Math.hypot(...a.map((v, k) => v - b[k])) < 1e-6, `${a} for ${b}`);
  for (const s of w.storeys) s.block.fill(s.storey);
  near(w.look(from([4.5, 4.5, 4]), cam.fwd).point, [4.5, 4.5, 4]);
  near(w.look(from([4.5, 4.5, 2]), cam.fwd, b => b < 2).point, [4.5, 4.5, 2]);
  near(w.look(from([4.5, 4.5, 0]), cam.fwd, () => false).point, [4.5, 4.5, 0]);
  const f = w.flights[0], hit = w.look(from([f.i + 0.5, f.j + 1.5, w.climb(f, 1.5)]), cam.fwd, () => false);
  assert.equal(hit.flight, f); near(hit.point, [f.i + 0.5, f.j + 1.5, w.climb(f, 1.5)]);
  assert.equal(w.look(from([f.i + 0.5, f.j + 1.5, 2]), cam.fwd, b => b < 2).flight, f, "by way of the gap above");
});

test("storeys above the player, and those in front, are out of sight", () => {
  const { world, buildings } = high, cam = new Camera(), view = new Cutaway(world, buildings), R = rng(4);
  const b = buildings.find(b => b.storeys > 2), blocks = [1, 2].map(k => { const s = world.storeys[k]; for (let j = b.y0; j < b.y1; j++) for (let i = b.x0; i < b.x1; i++) if (s.floored[world.cell(i, j)]) return s.block[world.cell(i, j)]; });
  const f = world.flights.find(f => f.storey === 0 && f.i >= b.x0 && f.i < b.x1 && f.j >= b.y0 && f.j < b.y1), at = (k, z) => { const [[i, j]] = world.steps(f, k, k); return [i + 0.5, j + 0.5, z]; };
  assert.deepEqual(blocks.map(n => view.hidden(at(-1, 0), cam.fwd).has(n)), [true, true]);
  assert.deepEqual(blocks.map(n => view.hidden(at(FLIGHT, 2), cam.fwd).has(n)), [false, true]);
  view.update(1, at(-1, 0), cam.fwd); assert.ok(!view.shows(blocks[0]) && view.list[blocks[0]] === 0 && view.shows(0));
  view.update(1, null, cam.fwd); assert.ok(view.list.every(v => v === 255));
  // Wherever one stands, no floor that is shown lies between them and the camera
  for (let n = 0; n < 400; n++) {
    const p = [R() * world.w, R() * world.h, 0], hide = view.hidden(p, cam.fwd), eye = p.map((v, a) => v - cam.fwd[a] * 60 + (a === 2 ? 1 : 0)), hit = world.look(eye, cam.fwd, k => !hide.has(k));
    assert.ok(hit.point[2] <= 1, `${p}: ${hit.point}`);
  }
});

test("a fight upstairs stays there: blasts, shots and what they leave behind", () => {
  const world = house(), sheet = () => new Sheet({ hpBonus: 500 }), C = { skin: [1, 1, 1], joint: [0, 0, 0], pad: [1, 1, 1] };
  const [who, near, below] = [[3.5, 3.5, 2], [5.5, 5.5, 2], [5.5, 5.5, 0]].map(([x, y, z], k) => { const c = new Character(x, y, 0, C, { sheet: sheet(), side: k ? "hostile" : "player" }); c.pos[2] = z; return c; });
  const game = { world, everyone: [who, near, below], player: who, particles: new Particles(), time: 0, log() {}, fightChanged() {} };
  game.battle = new Battle(game); const combat = game.combat = new Combat(game);
  combat.random = rng(1);
  who.arm(weapon("Hunting Rifle"));
  assert.ok(combat.judge(who, { body: near }).ok);
  assert.equal(combat.judge(who, { body: below }).reason, "blocked");
  const w = weapon("Grenade (Frag)"), hp = [near.hp, below.hp];
  combat.explode([4.8, 4.8, 2.1], 2.5, 1, { who, weapon: w, mode: w.modes[0] });
  assert.ok(near.hp < hp[0]); assert.equal(below.hp, hp[1]);
  combat.stain([4, 4, 3.1], 0.3, [1, 0, 0], 1);
  assert.deepEqual([combat.scorches[0].pos[2], combat.stains[0].pos[2]], [2, 2]);
  who.arm(w); who.modeIndex = 0;
  assert.ok(Math.abs(combat.preview(who, [7.5, 7.5, 2]).end[2] - 2.06) < 0.02, "a grenade comes to rest upstairs");
  for (let n = 0; n < 120; n++) { near.update(1 / 60, world); assert.ok(near.pos[2] >= 2 - 1e-6 && world.free(near.pos[0], near.pos[1], BODY - 0.01, 2)); }
});

test("a town with upper storeys is the same each time", () => {
  const key = t => JSON.stringify([t.tiles, t.people, t.buildings, t.world.flights, t.world.storeys.map(s => [...s.crate])]);
  assert.equal(key(makeTown(3)), key(towns[2]));
});
