import test from "node:test";
import assert from "node:assert/strict";
import { World, WALL, BODY, DROP, CURB } from "../engine/world.js";
import { findPath } from "../engine/nav.js";
import { Camera } from "../engine/camera.js";
import { makeTown } from "../game/town.js";

const round = b => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1].map(v => Math.round(v * 1000) / 1000).join(" ");

test("walls match johnson_wall_demo.blend box for box", () => {
  // The demo's coordinates, moved by +5 so that its 10 x 10 floor starts at the origin
  const demo = [[-1.1, -1.1, -0.9, -0.9], [-0.9, -1.1, 0, -0.9], [0, -1.1, 1, -0.9], [1, -1.1, 2, -0.9], [2, -1.1, 3, -0.9],
    [-1.1, -0.9, -0.9, 0], [-1.1, 0, -0.9, 1], [-1.1, 1, -0.9, 2], [-1.1, 2, -0.9, 3]]
    .map(([a, b, c, d]) => round({ x0: a + 5, y0: b + 5, z0: 0, x1: c + 5, y1: d + 5, z1: 2 }));
  const w = new World(10, 10);
  for (const i of [4, 5, 6, 7]) w.setEdge("h", i, 4, {});
  for (const j of [4, 5, 6, 7]) w.setEdge("v", 4, j, {});
  assert.deepEqual(w.build().boxes.map(round).sort(), demo.sort());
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
      assert.equal(world.floor(i + 0.5, j + 0.5), on(roads.x, i) || on(roads.y, j) ? -DROP : 0);
    }
    for (const b of world.boxes) if (b.crate) assert.equal(b.z0, world.floor(b.x0, b.y0));
    const curbs = world.curbs(), length = curbs.reduce((s, c) => s + Math.max(c.x1 - c.x0, c.y1 - c.y0), 0);
    assert.equal(curbs.length, 48);   // 16 blocks, with a curb on each side that has a road
    assert.ok(length > 8 * 140 * 1.2);
    for (const c of curbs) assert.equal(world.floor((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2), 0, "on the sidewalk");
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
  for (let c = 0; c < room.length; c++) if (!world.crate[c]) { if (!seen[c]) shut++; if (room[c]) open.set(room[c], open.get(room[c]) || !!seen[c]); }
  assert.equal(shut, 0, "cells shut off");
  assert.ok([...open.values()].every(Boolean), "every room can be entered");

  for (const a of world.boxes) for (const b of world.lookup[world.cell(Math.min(world.w - 1, Math.max(0, Math.floor((a.x0 + a.x1) / 2))), Math.min(world.h - 1, Math.max(0, Math.floor((a.y0 + a.y1) / 2))))]) {
    if (a === b || a.crate || b.crate) continue;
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
