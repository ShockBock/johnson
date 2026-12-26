import test from "node:test";
import assert from "node:assert/strict";
import { makeTown } from "../game/town.js";
import { FLOORS } from "../game/floors.js";
import { Tiles } from "../engine/tiles.js";

const towns = Array.from({ length: 20 }, (_, k) => makeTown(k + 1));
const kindOf = Object.fromEntries(Object.entries(FLOORS).flatMap(([k, { usual, rare }]) => [...usual, ...rare].map(n => [n, k])));

test("floors: one tile on every cell indoors that has a floor, on every storey, and none elsewhere", () => {
  for (const { world, rooms, floors } of towns) {
    const n = world.w * world.h, seen = new Set(floors.map(f => f.storey * n + world.cell(f.i, f.j)));
    assert.equal(seen.size, floors.length);
    for (const s of world.storeys) for (let c = 0; c < n; c++) assert.equal(seen.has(s.storey * n + c), !!(rooms[s.storey][c] && s.floored[c]));
    for (const b of world.boxes) if (b.slab) assert.ok(seen.has(b.storey * n + world.cell(Math.floor(b.x0 + 1e-6), Math.floor(b.y0 + 1e-6))), "every slab has one");
  }
});

test("floors: one kind to a room, never the same tile or broken boards side by side, and all tiles are used", () => {
  const used = new Map();
  for (const { world, rooms, floors } of towns) {
    const at = new Map(floors.map(f => [[f.storey, f.i, f.j].join(), f.name])), kinds = new Map(), broken = n => kindOf[n] !== "cement" && FLOORS[kindOf[n]].rare.includes(n);
    for (const { name, i, j, storey } of floors) {
      const room = rooms[storey][world.cell(i, j)];
      used.set(name, (used.get(name) ?? 0) + 1);
      assert.equal(kinds.get(room) ?? kindOf[name], kindOf[name]); kinds.set(room, kindOf[name]);
      for (const o of [at.get([storey, i - 1, j].join()), at.get([storey, i, j - 1].join())]) if (o) { assert.notEqual(o, name); assert.ok(!(broken(o) && broken(name))); }
    }
  }
  assert.equal(used.size, 32);
  const sum = list => list.reduce((n, k) => n + used.get(k), 0), dirty = sum(FLOORS.cement.rare) / sum(FLOORS.cement.usual);
  assert.ok(dirty > 0.27 && dirty < 0.4, "dirty cement is about a third as common as clean: " + dirty);
});

test("floors: the same seed gives the same floors", () => { assert.deepEqual(makeTown(3).floors, towns[2].floors); });

test("floors: a square is 16 numbers: cell, layer, picture, heights, part and group", () => {
  const tiles = new Tiles(null, null), corner = (x, y) => [x, y, 0, 0, 0, 1, x + 0.5, y + 0.5, 1, 0, 0, 1], list = [];
  tiles.assets.a = { cells: [[0, 0]], vertices: [4], parts: [{ data: [...corner(-0.5, -0.5), ...corner(0.5, -0.5), ...corner(0.5, 0.5)], layer: 3 }] };
  tiles.square(list, "a", 5, 6, [2, 2, 2, 2], 9, [0.2, 0, 1, 1]); tiles.square(list, "a", 7, 8, [0, 0, 0, 0]);
  assert.deepEqual(list, [5, 6, 3, 0, 0, 1, 1, 2, 2, 2, 2, 0.2, 0, 1, 1, 9, 7, 8, 3, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0]);
});
