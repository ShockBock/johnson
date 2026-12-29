import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { World, STEP } from "../engine/world.js";
import { rng } from "../engine/math.js";
import { Camera } from "../engine/camera.js";
import { findPath } from "../engine/nav.js";
import { makeTown } from "../game/town.js";
import { chooseTiles, fitting, settle, CURB } from "../game/ground.js";

const info = {};
for (const set of ["desert", "road"]) for (const [name, a] of Object.entries(JSON.parse(readFileSync(new URL(`../assets/${set}/${set}.json`, import.meta.url))).assets)) info[name] = { ...a, set };
const SEEDS = Array.from({ length: 30 }, (_, k) => k + 1), towns = new Map(), town = s => { if (!towns.has(s)) towns.set(s, makeTown(s)); return towns.get(s); };
info[CURB] = { set: "curb" };

/** A square road round a block, so that there are curbs of all kinds, with open ground and cracks at random. */
function ring(seed) {
  const size = 24, world = new World(size, size), R = rng(seed);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const d = Math.max(Math.abs(i - 11.5), Math.abs(j - 11.5)); if (d > 4 && d < 9) world.road[world.cell(i, j)] = 1; }
  world.sink();
  for (let c = 0; c < world.dirt.length; c++) { world.dirt[c] = R.chance(0.15 + 0.2 * (seed % 4)) ? 1 : 0; world.cracked[c] = R.chance(0.5) ? 1 : 0; }
  settle(world, () => true);
  const ground = chooseTiles(world, () => true, { x: [], y: [] }, R);
  world.build();
  return { world, ground };
}
const byCell = ({ world, ground }) => { const out = new Array(world.w * world.h); for (const g of ground) out[world.cell(g.i, g.j)] = g; return out; };

test("town ground: every cell outdoors has the tile that fits its corners, and none indoors", () => {
  for (const seed of SEEDS) {
    const t = town(seed), { world, room } = t, tiles = byCell(t);
    assert.equal(t.ground.length, room.filter(r => !r).length);
    for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) {
      const c = world.cell(i, j), g = tiles[c], at = `${seed}: ${i}, ${j} ${g?.name}`;
      if (room[c]) { assert.equal(g, undefined); assert.ok(world.level(i, j) && world.ground(i + 0.5, j + 0.5) === 0, at); continue; }
      const a = info[g.name], dirt = world.corners(world.dirt, i, j), z = world.corners(world.height, i, j);
      if (dirt.every(Boolean)) { assert.equal(a.set, "desert", at); assert.equal(a.corners, world.corners(world.cracked, i, j).join(""), at); assert.deepEqual(g.heights, z.map(v => v * STEP)); continue; }
      if (world.road[c]) { assert.equal(a.set, "road", at); assert.equal(a.corners, dirt.join(""), at); assert.deepEqual(g.heights, [-STEP, -STEP, -STEP, -STEP], at); continue; }
      assert.equal(g.name, CURB, at); assert.deepEqual(g.heights, [0, 0, 0, 0], at + " never bends");
    }
  }
});

test("town ground: the same seed gives the same ground, and another seed another", () => {
  const key = s => { const { world, ground } = makeTown(s); return JSON.stringify([ground, [...world.height], [...world.dirt], [...world.cracked]]); };
  for (const seed of [1, 2, 3]) assert.equal(key(seed), key(seed));
  assert.notEqual(key(1), key(2));
});

test("town ground: plain asphalt and lines are where they belong", () => {
  const seen = new Set();
  for (const seed of SEEDS) {
    const t = town(seed), { world, roads } = t, tiles = byCell(t), at = (i, j) => world.inside(i, j) ? tiles[world.cell(i, j)] : undefined;
    const crossing = (list, a) => list.some(([from, to]) => a >= from && a < to);
    for (const g of t.ground) {
      const { name, i, j } = g, line = { x: [roads.y, j, roads.x, i], y: [roads.x, i, roads.y, j] }[info[name].line];
      seen.add(name);
      assert.ok(!["road_01", "road_03", "road_04", "road_05", "road_09"].includes(name), "no gutters");
      
if (info[name].set === "road" && info[name].corners === "0000" && [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([a, b]) => at(i + a, j + b)?.name === CURB)) assert.equal(name, "road_02", "plain beside a curb");
      if (line) assert.ok(line[0].some(([from, to]) => to - from === 7 && line[1] === from + 3) && !crossing(line[2], line[3]), `${seed}: ${name} ${i}, ${j}`);
    }
  }
  for (const [name, a] of Object.entries(info)) if (a.set === "desert") assert.ok(seen.has(name), name + " is never used");
});

test("town ground: yellow lines fade out where paint or asphalt is gone, and are cut off only at crossings", () => {
  const TO = { E: [1, 0], W: [-1, 0], N: [0, 1], S: [0, -1] }, ALONG = { x: "EW", y: "NS" }, BACK = { E: "W", W: "E", N: "S", S: "N" }, seen = new Set();
  const n = { painted: 0, bare: 0, cut: 0, scuffed: 0 };
  for (const seed of SEEDS) {
    const t = town(seed), { world, roads } = t, tiles = byCell(t), on = (list, a, wide) => list.some(([from, to]) => wide ? to - from === 7 && a === from + 3 : a >= from && a < to);
    const crossing = (i, j) => on(roads.x, i) && on(roads.y, j);
    for (const { name, i, j } of t.ground) {
      const { line, fades } = info[name], at = `${seed}: ${name} ${i}, ${j}`;
      if (!line) { if (name === "road_02" && !crossing(i, j) && (on(roads.x, i, true) || on(roads.y, j, true))) n.bare++; continue; }
      seen.add(name); n.painted++;
      for (const side of ALONG[line]) {
        const [a, b] = TO[side], inside = world.inside(i + a, j + b), next = inside && info[tiles[world.cell(i + a, j + b)].name];
        if (fades === side) { assert.ok(inside && next.line !== line, at + " fades where the line goes on"); if (crossing(i + a, j + b)) n.scuffed++; }
        else if (inside && next.line === line) assert.notEqual(next.fades, BACK[side], at + " meets a bare end");
        else if (inside) { assert.ok(crossing(i + a, j + b), at + " is cut off"); n.cut++; }
      }
    }
  }
  assert.equal(seen.size, 10);
  const share = n.bare / (n.bare + n.painted);
  assert.ok(share > 0.15 && share < 0.6 && n.cut > 20 && n.scuffed > 20, JSON.stringify(n));
});

test("town ground: no gaps: cells that bend meet all along their sides, and curbs reach down to the foot of what lies beside them", () => {
  let curbs = 0, slopes = 0;
  for (const { world } of [...SEEDS.map(town), ...[1, 2, 3, 4].map(ring)]) {
    const slab = new Map(world.slabs.filter(s => !s.storey).map(s => [world.cell(s.i, s.j), s]));
    for (const [c, s] of slab) for (const [a, b, mine, its] of [[1, 0, [1, 3], [0, 2]], [0, 1, [0, 1], [2, 3]]]) {
      const o = world.inside(s.i + a, s.j + b) && slab.get(c + a + b * world.w);
      if (!o) continue;
      const one = mine.map(k => s.corners[k]), two = its.map(k => o.corners[k]);
      if (String(one) === String(two)) continue;
      const [high, low, edge] = Math.max(...one) > Math.min(...two) ? [s, o, two] : [o, s, one];
      assert.ok(world.flat[world.cell(high.i, high.j)] === 0, `${high.i}, ${high.j} should bend`);
      assert.ok(high.z0 <= Math.min(...edge) - STEP + 1e-9, "a gap below the curb"); curbs++;
    }
    for (const s of slab.values()) {
      if (!world.level(s.i, s.j)) slopes++;
      for (let n = 0; n < 4; n++) assert.ok(Math.abs(world.ground(s.i + (n & 1 ? 1 - 1e-9 : 0), s.j + (n > 1 ? 1 - 1e-9 : 0)) - s.corners[[2, 3, 0, 1][n]]) < 1e-6, "floor() is what is drawn");
    }
  }
  assert.ok(curbs > 5000 && slopes > 1000, curbs + " " + slopes);
});

test("town ground: open ground and cracks that no tile has are taken back, whatever they were", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { world, ground } = ring(seed);
    assert.equal(ground.length, world.w * world.h);
    for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) assert.ok(fitting(world, i, j).names);
  }
});

test("town ground: steps of a tenth of a metre stop nobody", () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const { world } = town(seed);
    let tried = 0;
    for (let j = 1; j < world.h - 1; j++) for (let i = 1; i < world.w - 1; i++) {
      if (world.road[world.cell(i, j)] || world.crate[world.cell(i, j)]) continue;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = world.cell(i + a, j + b);
        if (!world.road[c] || world.crate[c] || world.between(i, j, a, b)) continue;
        const from = [i + a + 0.5, j + b + 0.5], to = [i + 0.5, j + 0.5], path = findPath(world, from, to, []);
        tried++;
        assert.deepEqual(path.at(-1).slice(0, 2), to, `${seed}: ${from} to ${to}`);
        assert.ok(world.clear(from, to, 0.24 - 1e-4) ? path.length === 2 : true, "straight across");
      }
    }
    assert.ok(tried > 200);
  }
});

test("town ground: where a ray lands is on the ground", () => {
  const R = rng(9), cam = new Camera();
  for (const { world } of [...SEEDS.slice(0, 5).map(town), ring(1)]) for (let n = 0; n < 3000; n++) {
    const d = n % 2 ? cam.fwd : [R() - 0.5, R() - 0.5, -R() * 0.4 - 0.02], o = [R() * world.w, R() * world.h, 1.5], t = world.land(o, d), at = k => [0, 1, 2].map(a => o[a] + d[a] * k);
    const [x, y, z] = at(t), before = at(t - 1e-4);
    const [p, q] = at(t + 1e-6);   // it may be the face of a curb
    assert.ok(z <= Math.max(world.ground(x, y), world.ground(p, q)) + 1e-4 && z >= world.lowest - 1e-6, "not above it");
    assert.ok(before[2] >= world.ground(before[0], before[1]) - 1e-4, "nor below it before");
    // It has not gone through a rise on the way
    for (let k = 0; k < 40; k++) { const p = at(t * k / 40); assert.ok(p[2] >= world.ground(p[0], p[1]) - 1e-4); }
  }
});
