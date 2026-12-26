import test from "node:test";
import assert from "node:assert/strict";
import { World, WALL, BODY, DROP, CURB } from "../engine/world.js";
import { findPath } from "../engine/nav.js";
import { Camera } from "../engine/camera.js";
import { makeTown } from "../game/town.js";

const round = b => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1].map(v => Math.round(v * 1000) / 1000).join(" ");

test("walls match johnson_prompt_demo.blend box for box, seen from the same side", () => {
  // The demo's walls: x from, to, y from, to. Its camera looks south-west and ours north-east, so the demo is turned half round,
  // and moved by +5 so that it lies on the map
  const demo = [[-3.2, -3, 1, 1.8], [-3.2, -3, -2.2, -2], [-3.2, -3, 0, 1], [-3.2, -3, -1, 0], [-3.2, -3, -2, -1], [0, 0.8, -2.2, -2], [-1, 0, -2.2, -2],
    [-2, -1, -2.2, -2], [-3, -2, -2.2, -2], [-3.2, -3, 1.8, 2], [0, 0.8, 1.8, 2], [-1, 0, 1.8, 2], [-2, -1, 1.8, 2], [-3, -2, 1.8, 2],
    [0.8, 1, -2.2, -2], [0.8, 1, 0, 1], [0.8, 1, -1, 0], [0.8, 1, -2, -1], [1, 2, -2.2, -2]]
    .map(([a, b, c, d]) => round({ x0: 5 - b, y0: 5 - d, z0: 0, x1: 5 - a, y1: 5 - c, z1: 2 }));
  const w = new World(10, 10);
  for (const i of [4, 5, 6, 7]) w.setEdge("h", i, 3, {});          // the demo's north wall
  for (const i of [3, 4, 5, 6, 7]) w.setEdge("h", i, 7, {});       // south
  for (const j of [3, 4, 5, 6]) w.setEdge("v", 8, j, {});          // west
  for (const j of [4, 5, 6]) w.setEdge("v", 4, j, {});             // east, with the way in at its end
  // There the demo leaves out the post, which here belongs to any wall end another wall could join
  const boxes = w.build().boxes.map(round).sort(), open = round({ x0: 4, y0: 3, z0: 0, x1: 5, y1: 3.2, z1: 2 });
  assert.deepEqual(boxes.map(b => b === open ? round({ x0: 4.2, y0: 3, z0: 0, x1: 5, y1: 3.2, z1: 2 }) : b).sort(), demo.sort());
});

test("every wall, post and crate stands on one cell, and on its ground", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { world, buildings } = makeTown(seed);
    let snug = 0;
    for (const b of world.boxes) {
      if (b.prop || b.slab || b.step || b.rail) continue;   // ornaments stand out from their wall, and floors and stairs have tests of their own
      const i = Math.floor(b.x0 + 1e-6), j = Math.floor(b.y0 + 1e-6);
      assert.ok(world.inside(i, j) && b.x1 <= i + 1 + 1e-6 && b.y1 <= j + 1 + 1e-6, round(b));
      if (b.z0 <= 0) assert.equal(b.z0, world.base(i, j), round(b));
      if (b.crate) { for (const o of world.lookup[world.cell(i, j)]) assert.ok(o === b || o.slab || o.storey !== b.storey || Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0) < 1e-6 || Math.min(b.y1, o.y1) - Math.max(b.y0, o.y0) < 1e-6, "crate in a wall"); if (b.x0 - i > 0.15) snug++; }
      else assert.ok(b.x0 - i < 1e-6 || b.y0 - j < 1e-6, "along the near side: " + round(b));
      // No wall on a sidewalk but loose cover, which is never full height
      if (b.z1 - b.z0 === WALL.full) assert.ok(buildings.some(o => i >= o.x0 && i <= o.x1 && j >= o.y0 && j <= o.y1), "tall walls belong to buildings");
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

test("roads lie lower, with a curb round every block, as in johnson_prompt_demo.blend", () => {
  assert.deepEqual([DROP, CURB], [0.1, 0.2]);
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
      const z = world.ground(i + 0.5, j + 0.5), sloping = !world.level(i, j) && world.corners(world.dirt, i, j).some(Boolean);
      if (on(roads.x, i) || on(roads.y, j)) assert.equal(z, -DROP);
      else if (sloping) assert.ok(z >= -DROP && z <= 0, "open ground slopes down to the road");
      else assert.equal(z, 0);
    }
    for (const b of world.boxes) if (b.crate) assert.equal(b.z0, world.floor(b.x0, b.y0, b.z0), "crates stand on level ground");
    const curbs = world.curbs(), length = curbs.reduce((s, c) => s + Math.max(c.x1 - c.x0, c.y1 - c.y0), 0);
    assert.equal(curbs.length, 48);   // 16 blocks, with a curb on each side that has a road
    assert.ok(length > 8 * 140 * 1.2);
    for (const c of curbs) assert.equal(world.road[world.cell(Math.floor((c.x0 + c.x1) / 2), Math.floor((c.y0 + c.y1) / 2))], 0, "on the sidewalk");
    for (const a of curbs) for (const b of curbs) assert.ok(a === b || Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) < 1e-6 || Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) < 1e-6, "no overlap");
  }
});

test("a ray lands on the road or on the sidewalk", () => {
  const w = new World(4, 4);
  for (let i = 0; i < 4; i++) w.road[w.cell(i, 0)] = w.road[w.cell(i, 1)] = 1;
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
