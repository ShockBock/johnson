import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { readGlb } from "../engine/tiles.js";
import { WALL } from "../engine/walls.js";
import { makeTown } from "../game/town.js";

const dir = new URL("../assets/low_walls/", import.meta.url), info = JSON.parse(readFileSync(new URL("low_walls.json", dir))), names = Object.keys(info.assets);
/** The corners of the triangles of a tile, in the order of readGlb. */
const load = name => { const b = readFileSync(new URL(info.assets[name].file, dir)), [part, ...more] = readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); assert.equal(more.length, 0); return Array.from({ length: part.data.length / 12 }, (_, k) => part.data.subarray(k * 12, k * 12 + 12)); };
const all = Object.fromEntries(names.map(n => [n, load(n)]));

test("low walls: the pieces of a fence, one set of 2K maps, and all of the classic ones covered", () => {
  assert.deepEqual(names, ["1", "2", "3", "broken", "brace_left", "brace_right", "short_left", "short_right", "post"].map(n => "low_walls_fence_" + n));
  assert.deepEqual(readdirSync(dir).filter(f => !f.endsWith(".json")).sort(), [...Object.values(info.textures), ...names.map(n => n + ".glb")].sort());
  const fen = [...["1000", "2000", "2001", "3000", "3001", "4000", "5000", "5001", "6000", "7000", "7001", "8000"], ...Array.from({ length: 20 }, (_, k) => 9000 + k)].map(n => "fen" + n);
  assert.deepEqual(Object.values(info.assets).flatMap(a => a.fen).sort(), fen.sort());
});

test("low walls: 1 m high, on their own cell and side, and light on vertices", () => {
  for (const n of names) {
    const p = all[n], top = Math.max(...p.map(v => v[2])), lying = n.endsWith("broken") ? v => v[2] < 0.1 : () => false;
    assert.ok(/brace|short/.test(n) ? top > 0.7 && top < 0.8 : Math.abs(top - WALL.waist) < 0.011, `${n} is ${top} high`);   // braced ones have no post of their own
    assert.ok(info.assets[n].vertices[0] <= 90, n);
    for (const v of p) {
      assert.ok(Math.abs(v[0]) < 0.5001 && Math.abs(v[1]) < 0.5001 && v[2] > -0.0301, `${n} leaves its cell: ${v.slice(0, 3)}`);
      assert.ok(v[0] > 0.299 || lying(v), `${n} is not along its side: ${v.slice(0, 3)}`);
      assert.ok(v[6] >= 0 && v[6] <= 1 && v[7] >= 0 && v[7] <= 1, n + " outside the maps"); assert.ok(Math.abs(Math.hypot(v[3], v[4], v[5]) - 1) < 1e-3, n);
    }
    const [, from, to] = n.endsWith("post") ? [0, 0.3, 0.5] : n.endsWith("short_left") ? [0, -0.5, 0.3] : n.endsWith("short_right") ? [0, -0.3, 0.5] : [0, -0.5, 0.5];   // short ones are 0.8 m long
    assert.deepEqual(info.assets[n].collision, [[[0.3, from, 0, 0.5, to, 1]]], n); assert.ok(p.every(v => v[1] > from - 1e-4 && v[1] < to + 1e-4), n + " is longer than it should be");
    for (const b of info.assets[n].collision[0]) { assert.equal(b[2], 0); assert.equal(b[5], WALL.waist); }
  }
});

test("low walls: faces look outward", () => {
  // The normals are smooth, but still have to be on the same side as the faces
  for (const n of names) for (let k = 0; k < all[n].length; k += 3) {
    const [a, b, c] = all[n].slice(k, k + 3), u = [0, 1, 2].map(i => b[i] - a[i]), w = [0, 1, 2].map(i => c[i] - a[i]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (Math.hypot(...f) < 1e-7) continue;
    for (const v of [a, b, c]) assert.ok(f[0] * v[3] + f[1] * v[4] + f[2] * v[5] > 0, `${n} triangle ${k / 3}`);
  }
});

const near = (v, axis, at) => Math.abs(v[axis] - at) < 1e-4, key = v => [...v.slice(0, 3)].map(x => (Math.round(x * 1000) / 1000 + 0).toFixed(3)).join();
test("low walls: rails meet wherever two tiles do, on the outside", () => {
  const at = (name, y) => new Set(all["low_walls_fence_" + name].filter(v => near(v, 1, y) && !(name.startsWith("brace") && v[2] > 0.56 && v[0] > 0.37 || name.startsWith("brace") && v[2] > 0.4 && v[2] < 0.6)).map(v => key([v[0], 0, v[2]])));
  const straight = at("1", 0.5); assert.equal(straight.size, 8);
  for (const name of ["1", "2", "3", "broken"]) for (const y of [-0.5, 0.5]) assert.deepEqual(at(name, y), straight, name);
  // The far ends of the braced ones, and at the post the same height and depth
  for (const [name, y] of [["brace_left", -0.5], ["brace_right", 0.5], ["short_left", -0.5], ["short_right", 0.5]]) assert.deepEqual(at(name, y), straight, name);
  for (const k of straight) assert.ok(+k.split(",")[0] < 0.37, "rails are on the side away from what the fence surrounds");
});

test("low walls: rails and braces end flat against the thick post", () => {
  const post = all["low_walls_fence_post"].filter(v => v[2] > 0 && v[2] < 0.99), flat = [Math.min(...post.filter(v => near(v, 1, 0.3)).map(v => v[0])), Math.max(...post.filter(v => near(v, 1, 0.3)).map(v => v[0]))];
  assert.ok(near([Math.min(...post.map(v => v[0]))], 0, 0.3) && near([Math.max(...post.map(v => v[0]))], 0, 0.5), "0.2 m wide");
  for (const [name, y] of [["brace_left", 0.5], ["brace_right", -0.5], ["short_left", 0.3], ["short_right", -0.3]]) {
    const end = all["low_walls_fence_" + name].filter(v => near(v, 1, y));
    assert.ok(end.every(v => v[0] > flat[0] - 1e-4 && v[0] < flat[1] + 1e-4), `${name}: ${flat}`);
    assert.ok(Math.max(...end.map(v => v[2])) > 0.72, name + " has a brace that holds the post");
    assert.ok(all["low_walls_fence_" + name].some(v => v[2] < 0 && Math.sign(v[1]) === -Math.sign(y)), name + " has its foot at the other end");
  }
});

test("low walls: fences of towns stand outside the lots they surround, closed all round but for gates 1 m wide between posts", () => {
  const T = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  let corners = 0, gates = 0, broken = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { world, tiles, room } = makeTown(seed), at = new Map(), posts = new Set();
    for (const t of tiles) {
      const n = t.name.replace("low_walls_fence_", ""), i = Math.floor(t.x), j = Math.floor(t.y), r = t.turns;
      assert.ok(!room[world.cell(i, j)] && !world.road[world.cell(i, j)] && world.level(i, j), `${seed}: a fence in a room or on a road`);
      if (n === "post") { const id = [i, j, r].join(); assert.ok(!posts.has(id)); posts.add(id); continue; }
      if (n === "broken") { broken++; assert.ok(!world.crate[world.cell(i, j)]); }
      const id = [i, j, r].join(), e = world.edge(r & 1 ? "h" : "v", i + (r === 0), j + (r === 1));
      assert.ok(!at.has(id)); at.set(id, n);
      assert.ok(e?.tiled && e.height === WALL.waist && e.side === (r < 2 ? -1 : 1) && !!e.boxes === n.startsWith("short"), `${seed}: no wall where a fence is`);
    }
    let walls = 0;
    for (let j = 0; j <= world.h; j++) for (let i = 0; i <= world.w; i++) for (const d of ["v", "h"]) if (world.edge(d, i, j)?.tiled) walls++;
    assert.equal(walls, at.size, `${seed}: walls without a fence`);
    // Follow each fence to its left: another piece, a corner, or a gate
    for (const [id, n] of at) for (const d of [1, -1]) {
      const [i, j, r] = id.split(",").map(Number), [a, b] = T[(r + 1) % 4].map(v => v * d), side = d > 0 ? "left" : "right", next = at.get([i + a, j + b, r].join()), corner = [i + a, j + b, d > 0 ? (r + 3) % 4 : r].join();
      if (next) assert.ok(!n.endsWith(side), `${seed}: ${n} beside ${next}`);
      else if (posts.has(corner)) { assert.equal(n, "brace_" + side); corners++; }
      else {
        assert.equal(n, "short_" + side, id); assert.ok(posts.has([i, j, d > 0 ? r : (r + 3) % 4].join()), "a post beside the gate");
        const [p, q] = [i + a, j + b], [x, y] = T[r]; let wide = 1; while (!at.has([i + a * (wide + 1), j + b * (wide + 1), r].join())) wide++;
        gates += 0.5; assert.ok(wide <= 5, `${seed}: a gate ${wide} m wide`);
        for (let k = 0; k < 9; k++) assert.ok(world.free(p + 0.5 + x * k / 8, q + 0.5 + y * k / 8, 0.24, 0), `${seed}: the gate at ${p}, ${q} is blocked`);
      }
    }
  }
  assert.ok(corners >= 80 && corners % 8 === 0 && gates > corners / 8 && broken > 20, `${corners / 8} fences, ${gates} gates, ${broken} broken`);
});
