import test from "node:test";
import assert from "node:assert/strict";
import { World, WALL, BODY, DROP, SLAB, STOREY } from "../engine/world.js";
import { beside } from "../engine/walls.js";
import { BODY_BOX } from "../game/rig.js";
import { findPath } from "../engine/nav.js";
import { Camera } from "../engine/camera.js";
import { makeTown } from "../game/town.js";

const round = b => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1].map(v => Math.round(v * 1000) / 1000).join(" ");

const DEMO = {   // from, to, along x, y and z
  wall: [[-3.2, -3, 0, 1, 0, 1.9], [-3.2, -3, -1, 0, 0, 1.9], [-3.2, -3, -2, -1, 0, 1.9], [-3, -2, -2.2, -2, 0, 1.9], [-2, -1, -2.2, -2, 0, 1.9], [-1, 0, -2.2, -2, 0, 1.9], [0, 1, -2.2, -2, 0, 1.9],
    [-3, -2, 4, 4.2, 0, 1.9], [-3.2, -3, 1, 2, 0, 1.9], [3, 3.2, -1, 0, 0, 1.9], [3, 3.2, -2, -1, 0, 1.9], [3, 3.2, 1, 2, 0, 1.9], [-3.2, -3, 2, 3, 0, 1.9], [-3.2, -3, 3, 4, 0, 1.9],
    [1, 2, 4, 4.2, 0, 1.9], [2, 3, 4, 4.2, 0, 1.9], [3, 3.2, 2, 3, 0, 1.9], [3, 3.2, 3, 4, 0, 1.9], [1, 2, -2.2, -2, 0, 1.9], [2, 3, -2.2, -2, 0, 1.9], [1, 2, 0.8, 1, 0, 1.9],
    [2, 3, 0.8, 1, 0, 1.9], [3, 3.2, -2.2, -2, 0, 1.9], [3, 3.2, 4, 4.2, 0, 1.9], [-3.2, -3, 4, 4.2, 0, 1.9], [-3.2, -3, -2.2, -2, 0, 1.9], [3, 3.2, 0.8, 1, 0, 1.9], [-2, -1.2, 4, 4.2, 0, 1.9],
    [0.2, 1, 4, 4.2, 0, 1.9], [3, 3.2, 0, 0.8, 0, 1.9]],
  frame: [[-1.2, -1, 4, 4.2, 0, 1.9], [0, 0.2, 4, 4.2, 0, 1.9], [-1, 0, 4, 4.2, 1.8, 1.9]],   // the lintel is 0.2 m high in the demo, too low for people to pass under
  cap: [[3, 3.2, 3, 4, 1.9, 2], [3, 3.2, 2, 3, 1.9, 2], [3, 3.2, 1, 2, 1.9, 2], [3, 3.2, 0, 1, 1.9, 2], [3, 3.2, -1, 0, 1.9, 2], [3, 3.2, -2, -1, 1.9, 2], [2, 3, -2.2, -2, 1.9, 2],
    [1, 2, -2.2, -2, 1.9, 2], [0, 1, -2.2, -2, 1.9, 2], [-1, 0, -2.2, -2, 1.9, 2], [-2, -1, -2.2, -2, 1.9, 2], [-3, -2, -2.2, -2, 1.9, 2], [-3.2, -3, -2, -1, 1.9, 2], [-3.2, -3, -1, 0, 1.9, 2],
    [-3.2, -3, 0, 1, 1.9, 2], [-3.2, -3, 1, 2, 1.9, 2], [-3.2, -3, 2, 3, 1.9, 2], [-3.2, -3, 3, 4, 1.9, 2], [-3, -2, 4, 4.2, 1.9, 2], [-2, -1, 4, 4.2, 1.9, 2], [-1, 0, 4, 4.2, 1.9, 2],
    [0, 1, 4, 4.2, 1.9, 2], [1, 2, 4, 4.2, 1.9, 2], [2, 3, 4, 4.2, 1.9, 2], [-3.2, -3, -2.2, -2, 1.9, 2], [-3.2, -3, 4, 4.2, 1.9, 2], [3, 3.2, 4, 4.2, 1.9, 2], [3, 3.2, -2.2, -2, 1.9, 2]],
  trim: [[3.2, 3.3, 3, 4, 1.9, 2], [3.2, 3.3, 2, 3, 1.9, 2], [3.2, 3.3, 1, 2, 1.9, 2], [3.2, 3.3, 0, 1, 1.9, 2], [3.2, 3.3, -1, 0, 1.9, 2], [3.2, 3.3, -2, -1, 1.9, 2], [2, 3, -2.3, -2.2, 1.9, 2],
    [1, 2, -2.3, -2.2, 1.9, 2], [0, 1, -2.3, -2.2, 1.9, 2], [-1, 0, -2.3, -2.2, 1.9, 2], [-2, -1, -2.3, -2.2, 1.9, 2], [-3, -2, -2.3, -2.2, 1.9, 2], [-3.3, -3.2, -2, -1, 1.9, 2],
    [-3.3, -3.2, -1, 0, 1.9, 2], [-3.3, -3.2, 0, 1, 1.9, 2], [-3.3, -3.2, 1, 2, 1.9, 2], [-3.3, -3.2, 2, 3, 1.9, 2], [-3.3, -3.2, 3, 4, 1.9, 2], [-3, -2, 4.2, 4.3, 1.9, 2],
    [-2, -1, 4.2, 4.3, 1.9, 2], [-1, 0, 4.2, 4.3, 1.9, 2], [0, 1, 4.2, 4.3, 1.9, 2], [1, 2, 4.2, 4.3, 1.9, 2], [2, 3, 4.2, 4.3, 1.9, 2]],
  "corner trim": [[-3.3, -3, -2.3, -2, 1.9, 2], [-3.3, -3, 4, 4.3, 1.9, 2], [3, 3.3, 4, 4.3, 1.9, 2], [3, 3.3, -2.3, -2, 1.9, 2]]
};
/** The demo's building: 6 x 6 cells, with a doorway in the north wall and one wall inside, moved so that its south-west cell is 3, 4. */
function demo() {
  const w = new World(12, 14), s = w.addStorey(), look = "concrete";
  for (let k = 0; k < 6; k++) { w.setEdge("h", 3 + k, 4, { look }); w.setEdge("h", 3 + k, 10, { look, ...(k === 2 ? { kind: "door" } : {}) }); w.setEdge("v", 3, 4 + k, { look }); w.setEdge("v", 9, 4 + k, { look }); }
  for (const i of [7, 8]) w.setEdge("h", i, 7, { look: "inner" });
  for (let j = 4; j < 10; j++) for (let i = 3; i < 9; i++) w.room[w.cell(i, j)] = s.floored[w.cell(i, j)] = 1;
  w.standWalls();
  return w.build();
}
const at = ([x0, x1, y0, y1, z0, z1]) => ({ x0: x0 + 6, x1: x1 + 6, y0: y0 + 6, y1: y1 + 6, z0, z1 });

test("walls, frames, caps and trims match johnson_prompt_demo.blend box for box", () => {
  const w = demo(), of = part => w.boxes.filter(b => b.part === part);
  for (const part of ["wall", "frame", "cap"]) assert.deepEqual(of(part).map(round).sort(), DEMO[part].map(at).map(round).sort(), part);
  // At the corners the demo's trim is one piece bent round them, given here by the square it fits in
  const trims = of("trim").map(round), straight = DEMO.trim.map(at).map(round);
  for (const b of straight) assert.ok(trims.includes(b), "trim " + b);
  const corners = of("trim").filter(b => !straight.includes(round(b)));
  assert.equal(corners.length, 8);
  for (const c of DEMO["corner trim"].map(at)) {
    const mine = corners.filter(b => b.x0 > c.x0 - 1e-6 && b.x1 < c.x1 + 1e-6 && b.y0 > c.y0 - 1e-6 && b.y1 < c.y1 + 1e-6);
    assert.equal(round({ x0: Math.min(...mine.map(b => b.x0)), x1: Math.max(...mine.map(b => b.x1)), y0: Math.min(...mine.map(b => b.y0)), y1: Math.max(...mine.map(b => b.y1)), z0: 1.9, z1: 2 }), round(c));
    assert.ok(Math.abs(mine.reduce((s, b) => s + (b.x1 - b.x0) * (b.y1 - b.y0), 0) - 0.05) < 1e-6, "0.1 m wide round the corner");
  }
});

test("people fit under the top of a doorway, and can walk through", () => {
  const w = demo(), [lintel] = w.boxes.filter(b => b.part === "frame" && b.z0);
  assert.ok(lintel.z0 > BODY_BOX[0][3]);
  assert.ok(w.clear([5.5, 9], [5.5, 11], BODY));
});

test("a storey is 1.9 m of wall and 0.1 m of floor or cap, level all over", () => {
  const w = demo(), slabs = w.slabs.filter(b => b.storey);
  assert.deepEqual([WALL.full, SLAB, STOREY], [1.9, 0.1, 2]);
  assert.equal(slabs.length, 36);
  for (const b of slabs) assert.equal(round(b), round({ x0: b.i, x1: b.i + 1, y0: b.j, y1: b.j + 1, z0: 1.9, z1: 2 }), "no floor tile is cut short");
  const area = [...slabs, ...w.boxes.filter(b => b.part === "cap")].reduce((s, b) => s + (b.x1 - b.x0) * (b.y1 - b.y0), 0);
  assert.ok(Math.abs(area - 6.4 * 6.4) < 1e-6, "floor and caps leave no gap");
});

test("walls: they stand outside of buildings, on all four sides, and an inner one carries on an outer one", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { world } = makeTown(seed);
    let bent = 0, inner = 0;
    for (const s of world.storeys) for (let j = 0; j <= world.h; j++) for (let i = 0; i <= world.w; i++) for (const dir of ["v", "h"]) {
      const e = s.edge(dir, i, j);
      if (!e) continue;
      const [a, b] = beside(dir, i, j).map(c => world.indoors(s.storey, ...c));
      if (a !== b) { assert.equal(e.side, a ? 1 : -1); assert.notEqual(e.look, "inner"); }
      else if (a) { inner++; const next = s.edge(dir, dir === "h" ? i + 1 : i, dir === "v" ? j + 1 : j); if (next && next.side !== e.side) bent++; }
    }
    assert.ok(inner > 200 && bent <= 3, `${bent} of ${inner}`);
  }
});

test("every wall, post and crate stands on its ground, clear of the others", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { world, buildings } = makeTown(seed);
    let snug = 0;
    for (const b of world.boxes) {
      if (b.prop || b.step || b.rail) continue;   // stairs have tests of their own
      const i = Math.floor(b.x0 + 1e-6), j = Math.floor(b.y0 + 1e-6);
      if (b.z0 <= 0) assert.equal(b.z0, world.base(i, j), round(b));
      if (b.crate) {
        for (const o of world.lookup[world.cell(i, j)]) assert.ok(o === b || o.slab || o.storey !== b.storey || o.z0 >= b.z1 || Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0) < 1e-6 || Math.min(b.y1, o.y1) - Math.max(b.y0, o.y0) < 1e-6, `crate in a wall: ${round(b)} | ${round(o)} ${o.part} ${o.post}`);
        assert.ok(b.x1 - b.x0 > 0.59 && b.y1 - b.y0 > 0.59 && b.x1 <= i + 1 + 1e-6 && b.y1 <= j + 1 + 1e-6);
        if (b.x0 - i > 0.15 || b.y0 - j > 0.15) snug++;
      }
      // No wall on a sidewalk but loose cover, which is never full height
      if (b.tall) assert.ok(buildings.some(o => b.x0 > o.x0 - 0.31 && b.x1 < o.x1 + 0.31 && b.y0 > o.y0 - 0.31 && b.y1 < o.y1 + 0.31), "tall walls belong to buildings");
    }
    assert.ok(snug > 0);
  }
});

test("camera has Fallout's tile proportions", () => {
  const c = new Camera();
  c.width = c.height = 1000;
  const o = c.project([0, 0, 0]), e = c.project([1, 0, 0]), s = c.project([0, -1, 0]);
  assert.ok(Math.abs((e[0] - o[0]) / (o[1] - e[1]) - 48 / 12) < 1e-6);
  assert.ok(Math.abs((s[0] - o[0]) / (s[1] - o[1]) - 32 / 24) < 1e-6);
  const g = c.ground(...c.project([3.2, -7.1, 0]));
  assert.ok(Math.hypot(g[0] - 3.2, g[1] + 7.1) < 1e-6);
});

test("lower ground and curbs match johnson_prompt_demo.blend, corner for corner", () => {
  const slab = (w, i, j) => { const s = w.slabs.find(s => s.i === i && s.j === j); return [...s.corners, s.z0].map(v => Math.round(v * 10) / 10 || 0); };
  // dirt_slope: the middle one of three by three tiles is 0.1 m lower. For each its corners NW NE SW SE, from the north-west tile on
  const slope = new World(5, 5);
  slope.road[slope.cell(2, 2)] = 1;
  slope.build();
  const L = -0.1, want = [[0, 0, 0, L], [0, 0, L, L], [0, 0, L, 0], [0, L, 0, L], [L, L, L, L], [L, 0, L, 0], [0, L, 0, 0], [L, L, 0, 0], [L, 0, 0, 0]];
  want.forEach((corners, k) => assert.deepEqual(slab(slope, 1 + k % 3, 3 - Math.floor(k / 3)).slice(0, 4), corners, "tile " + k));
  assert.equal(slab(slope, 0, 0)[4], -0.1);
  // road_slope_demo: two rows of curbs; south of them dirt, and road to the east of it. The curbs by the road are 0.2 m thick, the dirt leans beside them
  const edge = new World(3, 3);
  for (const j of [1, 2]) for (const i of [0, 1, 2]) edge.flat[edge.cell(i, j)] = 0;
  for (const i of [1, 2]) edge.road[edge.cell(i, 0)] = 1;
  edge.build();
  for (const i of [1, 2]) { assert.deepEqual(slab(edge, i, 1), [0, 0, 0, 0, -0.2]); assert.deepEqual(slab(edge, i, 0), [L, L, L, L, -0.2]); }
  assert.deepEqual(slab(edge, 0, 1), [0, 0, 0, 0, -0.2]);
  for (const i of [0, 1, 2]) assert.deepEqual(slab(edge, i, 2), [0, 0, 0, 0, -0.1]);
  assert.deepEqual(slab(edge, 0, 0).slice(0, 4), [0, L, 0, L]);
  assert.equal(edge.floor(1.5, 1.001), 0); assert.equal(edge.floor(1.5, 0.999), -DROP);   // a curb's face is on the line between the cells
});

test("roads lie lower, with a curb round every block, as in johnson_prompt_demo.blend", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { world, roads, buildings, room } = makeTown(seed);
    for (const list of [roads.x, roads.y]) {
      assert.deepEqual(list.map(([a, b]) => b - a).sort(), [4, 4, 7]);
      for (const [a, b] of list) for (const o of buildings) {
        const [lo, hi] = list === roads.x ? [o.x0, o.x1] : [o.y0, o.y1];
        assert.ok(hi <= a - 3 || lo >= b + 3, "3 m of sidewalk is kept free of buildings");
      }
    }
    for (let c = 0; c < room.length; c++) {
      const i = c % world.w, j = Math.floor(c / world.w), on = (list, v) => list.some(([a, b]) => v >= a && v < b);
      const z = world.ground(i + 0.5, j + 0.5), sloping = !world.level(i, j);
      if (on(roads.x, i) || on(roads.y, j)) assert.equal(z, -DROP);
      else if (sloping) assert.ok(z >= -DROP && z <= 0, "open ground slopes down to the road");
      else assert.equal(z, 0);
    }
    for (const b of world.boxes) if (b.crate) assert.equal(b.z0, world.floor(b.x0, b.y0, b.z0), "crates stand on level ground");
  }
});

test("a ray lands on the road or on the sidewalk", () => {
  const w = new World(4, 4);
  for (let i = 0; i < 4; i++) w.road[w.cell(i, 0)] = w.road[w.cell(i, 1)] = 1;
  w.flat.fill(0, 8);   // curbs
  w.build();
  assert.ok(Math.abs(w.land([1, 0.5, 1], [0, 0, -1]) - 1.1) < 1e-9);
  assert.ok(Math.abs(w.land([1, 3, 1], [0, 0, -1]) - 1) < 1e-9);
  assert.equal(w.land([1, 3, 1], [0, 0, 1]), Infinity);
  assert.deepEqual(w.floors(1, 1.9, 0.5).sort(), [-0.1, 0]);
});

for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) test(`town ${seed}: rooms reachable, no overlapping walls, paths stay clear`, () => {
  const { world, spawn, people, room, buildings } = makeTown(seed);
  assert.ok(buildings.length >= 9, "buildings " + buildings.length);
  assert.ok(people.length >= 20, "people " + people.length);
  assert.ok(people.filter(p => p.band).length >= 10 && people.every(p => !p.band || Math.hypot(p.x - spawn[0], p.y - spawn[1]) > 12), "hostiles about, but not on top of you");
  const kinds = new Set(), heights = new Set();
  for (const e of [...world.v, ...world.hz]) if (e) { kinds.add(e.kind); heights.add(e.height); }
  assert.deepEqual([...kinds].sort(), ["door", "wall", "window"]);
  assert.deepEqual([...heights].sort(), Object.values(WALL).sort());

  const size = new Map();
  for (let c = 0; c < room.length; c++) if (room[c]) {
    const i = c % world.w, j = Math.floor(c / world.w), b = size.get(room[c]) ?? [i, j, i, j];
    size.set(room[c], [Math.min(b[0], i), Math.min(b[1], j), Math.max(b[2], i), Math.max(b[3], j)]);
  }
  for (const [n, [a, b, c, d]] of size) assert.ok(c - a >= 5 && d - b >= 5, `room ${n} is ${c - a + 1} x ${d - b + 1}`);
  assert.ok(size.size >= 25, "rooms " + size.size);

  const seen = world.flood(...spawn.map(Math.floor));
  let shut = 0;
  const open = new Map();
  for (let c = 0; c < room.length; c++) if (!world.crate[c]) { if (!seen[c] && c % world.w < world.w - 1 && c < world.w * (world.h - 1)) shut++; if (room[c]) open.set(room[c], open.get(room[c]) || !!seen[c]); }
  assert.equal(shut, 0, "cells shut off");
  assert.ok([...open.values()].every(Boolean), "every room can be entered");

  for (const a of world.boxes) for (const b of world.lookup[world.cell(Math.min(world.w - 1, Math.max(0, Math.floor((a.x0 + a.x1) / 2))), Math.min(world.h - 1, Math.max(0, Math.floor((a.y0 + a.y1) / 2))))]) {
    if (a === b || a.crate || b.crate || a.rail || b.rail || a.step || b.step || a.slab || b.slab) continue;   // railings stand on the stairs, and for floors see storeys.test.js
    const over = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-6 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1e-6 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 1e-6;
    assert.ok(!over, `overlap ${round(a)} | ${round(b)}`);
  }

  let r = seed * 7919;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  let at = spawn;
  for (let n = 0; n < 60; n++) {
    const to = [rnd() * world.w, rnd() * world.h], path = findPath(world, at, to, people.map(d => [d.x, d.y]));
    for (let k = 1; k < path.length; k++) assert.ok(world.clear(path[k - 1], path[k], BODY - 1e-4), `blocked leg ${path[k - 1]} -> ${path[k]}`);
    const end = path.at(-1);
    assert.ok(world.free(...end), "ends in the clear");
    if (!world.crate[world.cell(Math.floor(to[0]), Math.floor(to[1]))]) assert.ok(Math.hypot(end[0] - to[0], end[1] - to[1]) < 1.8, `ended ${end} for ${to}`);
    at = end;
  }
});

test("wherever the way from one cell to the next is open, there is room to walk it", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { world } = makeTown(seed), n = world.w * world.h;
    let legs = 0;
    for (const s of world.storeys) for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) if (s.empty(i, j)) for (const [a, b] of [[1, 0], [0, 1]]) {
      const to = world.next(s.storey, i, j, a, b);
      if (Math.floor(to / n) !== s.storey || !s.empty(i + a, j + b)) continue;
      legs++;
      assert.ok(world.clear([i + 0.5, j + 0.5, s.z], [i + a + 0.5, j + b + 0.5, s.z], BODY - 1e-4), `${seed}: storey ${s.storey}, ${i} ${j} to ${i + a} ${j + b}`);
    }
    assert.ok(legs > 20000);
  }
});
