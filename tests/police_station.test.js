import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { readGlb } from "../engine/tiles.js";
import { WALL, HEAD, SILL } from "../engine/walls.js";

const REVEAL = 0.2;   // wall on either side of a window, as in engine/walls.js
const dir = new URL("../assets/police_station/", import.meta.url), info = JSON.parse(readFileSync(new URL("police_station.json", dir))), P = "police_station_", names = Object.keys(info.assets).map(n => n.slice(P.length));
/** The corners of the triangles of a piece, by material: [x, y, z, normal, uv, tangent] each. */
const load = name => {
  const b = readFileSync(new URL(P + name + ".glb", dir)), parts = {};
  for (const { material, data } of readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))) parts[material] = Array.from({ length: data.length / 12 }, (_, k) => [...data.slice(k * 12, k * 12 + 12)]);
  return parts;
};
const all = Object.fromEntries(names.map(n => [n, load(n)])), wall = n => all[n].police_station, near = (a, b) => Math.abs(a - b) < 1e-4;
const plain = ["wall_1", "wall_2", "wall_3", "wall_4", "wall_short", "wall_short_left", "column", "corner", "window", "lintel"], height = n => /_(tall|rock)$/.test(n) ? 2 : WALL.full;

test("police station: every piece as high as a storey and as high as rock, and walls with rock behind", () => {
  assert.deepEqual(names.slice().sort(), [...plain, ...plain.map(n => n + "_tall"), ...plain.filter(n => !/window|lintel/.test(n)).map(n => n + "_rock")].sort());
  assert.deepEqual(readdirSync(dir).filter(f => !f.endsWith(".json")).sort(), [...Object.values(info.textures), ...names.map(n => P + n + ".glb")].sort());
  for (const n of names) assert.deepEqual(Object.keys(all[n]).sort(), n.endsWith("_rock") ? ["caves", "police_station"] : ["police_station"], n);
});

test("police station: on their own cell and side, light on vertices, with faces that look outward", () => {
  for (const n of names) {
    const p = Object.values(all[n]).flat(), out = 0.0345, box = info.assets[P + n].collision[0];
    assert.ok(near(Math.max(...p.map(v => v[2])), height(n)), n); assert.ok(near(Math.min(...p.map(v => v[2])), n.startsWith("lintel") ? HEAD : 0), n); assert.ok(info.assets[P + n].vertices[0] <= 400, n);
    assert.equal(Math.max(...box.map(b => b[5])), height(n), n);
    for (const v of p) {
      assert.ok(Math.abs(v[0]) < 0.5 + out && Math.abs(v[1]) < 0.5 + out, `${n} leaves its cell: ${v.slice(0, 3)}`);   // but for the rail
      assert.ok(/corner|_rock/.test(n) || v[0] > 0.3 - out, `${n} is not along its side`); assert.ok(v[6] >= 0 && v[6] <= 1 && v[7] >= 0 && v[7] <= 1, n + " outside the maps");
    }
    for (let k = 0; k < wall(n).length; k += 3) {
      const [a, b, c] = wall(n).slice(k, k + 3), u = [0, 1, 2].map(i => b[i] - a[i]), w = [0, 1, 2].map(i => c[i] - a[i]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      assert.ok(f[0] * a[3] + f[1] * a[4] + f[2] * a[5] > 0, `${n} triangle ${k / 3}`);
    }
  }
});

test("police station: windows and doorways are where the plan of buildings has them", () => {
  for (const n of ["window", "window_tall"]) assert.deepEqual(info.assets[P + n].collision[0], [[0.3, -0.5, 0, 0.5, 0.5, SILL], [0.3, -0.5, SILL, 0.5, REVEAL - 0.5, HEAD], [0.3, 0.5 - REVEAL, SILL, 0.5, 0.5, HEAD], [0.3, -0.5, HEAD, 0.5, 0.5, height(n)]]);
  assert.deepEqual(info.assets[P + "lintel"].collision, [[[0.3, -0.5, HEAD, 0.5, 0.5, WALL.full]]]);
  assert.deepEqual(info.assets[P + "wall_short"].collision, [[[0.3, -0.5, 0, 0.5, 0.3, WALL.full]]]); assert.deepEqual(info.assets[P + "wall_short_left"].collision, [[[0.3, -0.3, 0, 0.5, 0.5, WALL.full]]]);
});

const ends = { wall_1: [-0.5, 0.5], wall_2: [-0.5, 0.5], wall_3: [-0.5, 0.5], wall_4: [-0.5, 0.5], window: [-0.5, 0.5], wall_short: [-0.5, 0.3], wall_short_left: [-0.3, 0.5], column: [0.3, 0.5] };
test("police station: all ends have the same corners, on both sides, so that no gaps show between pieces", () => {
  for (const end of ["", "_tall", "_rock"]) for (const [n, at] of Object.entries(ends)) {
    if (end === "_rock" && /window|column/.test(n)) continue;
    for (const x of end === "_rock" ? [0.5] : [0.3, 0.5]) for (const y of at) {
      const zs = [...new Set(wall(n + end).filter(v => near(v[0], x) && near(v[1], y)).map(v => v[2].toFixed(3)))].sort();
      for (const z of [0, 0.8, 0.9, SILL, HEAD, height(n + end)]) assert.ok(zs.includes(z.toFixed(3)), `${n + end} at ${x}, ${y}: ${zs}`);
    }
  }
});

test("police station: tiles are square, 10 to a meter, and end on a joint", () => {
  // A meter on the maps is as many pixels across as up, and pieces take up whole tiles
  for (const n of Object.keys(ends)) {
    const p = wall(n).filter(v => near(v[3], 1) && v[2] < 0.801 && near(v[0], 0.5)), y = p.map(v => v[1]), z = p.map(v => v[2]), u = p.map(v => v[6]), w = p.map(v => v[7]), size = a => Math.max(...a) - Math.min(...a);
    assert.ok(near(size(z), 0.8) && near(size(y) * 10, Math.round(size(y) * 10)), n); assert.ok(Math.abs(size(u) / size(y) - size(w) / size(z)) < 1e-3, n);
  }
});
