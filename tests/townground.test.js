import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { World, STEP } from "../engine/world.js";
import { readGlb } from "../engine/tiles.js";
import { rng } from "../engine/math.js";
import { Camera } from "../engine/camera.js";
import { findPath } from "../engine/nav.js";
import { makeTown } from "../game/town.js";
import { chooseTiles, fitting, settle } from "../game/ground.js";

const info = {};
for (const set of ["desert", "road", "curb"]) for (const [name, a] of Object.entries(JSON.parse(readFileSync(new URL(`../assets/${set}/${set}.json`, import.meta.url))).assets)) info[name] = { ...a, set };
const SEEDS = Array.from({ length: 30 }, (_, k) => k + 1), towns = new Map(), town = s => { if (!towns.has(s)) towns.set(s, makeTown(s)); return towns.get(s); };

// The highest surface of a tile over a point of its cell, both from 0 to 1. The triangles are sorted into a grid, as there are many questions
const N = 16, meshes = {};
function mesh(name) {
  return meshes[name] ??= (() => {
    const b = readFileSync(new URL(`../assets/${info[name].set}/${info[name].file}`, import.meta.url)), [{ data }] = readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const grid = Array.from({ length: N * N }, () => []);
    for (let k = 0; k < data.length; k += 36) {
      const t = [0, 12, 24].map(o => [data[k + o] + 0.5, data[k + o + 1] + 0.5, data[k + o + 2]]), [p, q, r] = t, area = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      if (Math.abs(area) < 1e-9) continue;
      const cell = (axis, f) => Math.min(N - 1, Math.max(0, Math.floor(f(...t.map(c => c[axis])) * N + (f === Math.max ? 1e-6 : -1e-6))));
      for (let j = cell(1, Math.min); j <= cell(1, Math.max); j++) for (let i = cell(0, Math.min); i <= cell(0, Math.max); i++) grid[j * N + i].push([p, q, r, area]);
    }
    return grid;
  })();
}
function top(name, x, y) {
  let best = -Infinity;
  for (const [p, q, r, area] of mesh(name)[Math.min(N - 1, Math.floor(y * N)) * N + Math.min(N - 1, Math.floor(x * N))]) {
    const u = ((x - p[0]) * (r[1] - p[1]) - (y - p[1]) * (r[0] - p[0])) / area, v = ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / area;
    if (u > -1e-5 && v > -1e-5 && u + v < 1 + 1e-5) best = Math.max(best, p[2] + u * (q[2] - p[2]) + v * (r[2] - p[2]));
  }
  return best;
}
/** Height of what is drawn for a tile, at a point of its cell. */
function drawn({ name, heights, z }, x, y) {
  if (!heights) return z + top(name, x, y);
  const [nw, ne, sw, se] = heights;
  if (info[name].set === "curb") return nw + top(name, x, y);   // level, but may have rubble on it
  return x >= y ? sw + (se - sw) * x + (ne - se) * y : sw + (nw - sw) * y + (ne - nw) * x;
}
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
      const g = tiles[world.cell(i, j)], at = `${seed}: ${i}, ${j} ${g?.name}`;
      if (room[world.cell(i, j)]) { assert.equal(g, undefined); assert.ok(world.level(i, j) && world.ground(i + 0.5, j + 0.5) === 0, at); continue; }
      const a = info[g.name], dirt = world.corners(world.dirt, i, j), z = world.corners(world.height, i, j), high = Math.max(...z), low = z.map(v => high - v).join("");
      assert.ok(Math.max(...z) - Math.min(...z) <= 1 && low !== "0110" && low !== "1001", at);
      if (dirt.every(Boolean)) { assert.equal(a.set, "desert", at); assert.equal(a.corners, world.corners(world.cracked, i, j).join(""), at); assert.deepEqual(g.heights, z.map(v => v * STEP)); continue; }
      assert.equal(a.corners, dirt.join(""), at);
      if (world.road[world.cell(i, j)]) { assert.equal(a.set, "road", at); assert.deepEqual(g.heights.map(v => v - a.level), [0, 0, 0, 0], at); continue; }
      assert.equal(a.set, "curb", at);
      assert.equal(a.curb ?? "", { "0000": "", "0011": "S", "1100": "N", "1010": "W", "0101": "E", "1011": "SW", "0111": "SE", "1110": "NW", "1101": "NE", "0010": "SW inner", "0001": "SE inner", "1000": "NW inner", "0100": "NE inner" }[low], at);
      assert.equal(g.z ?? g.heights[0], high * STEP, at);
    }
  }
});

test("town ground: the same seed gives the same ground, and another seed another", () => {
  const key = s => { const { world, ground } = makeTown(s); return JSON.stringify([ground, [...world.height], [...world.dirt], [...world.cracked]]); };
  for (const seed of [1, 2, 3]) assert.equal(key(seed), key(seed));
  assert.notEqual(key(1), key(2));
});

test("town ground: gutters, lines and damaged paving are where they belong", () => {
  const seen = new Set(), DAMAGED = ["curb_17", "curb_18", "curb_19"];
  for (const seed of SEEDS) {
    const t = town(seed), { world, roads } = t, tiles = byCell(t), at = (i, j) => world.inside(i, j) ? tiles[world.cell(i, j)] : undefined;
    const whole = (g, side) => !!g && info[g.name].set === "curb" && info[g.name].corners === "0000" && (info[g.name].curb ?? "").split(" ")[0].includes(side);
    const crossing = (list, a) => list.some(([from, to]) => a >= from && a < to);
    for (const g of t.ground) {
      const { name, i, j } = g, line = { x: [roads.y, j, roads.x, i], y: [roads.x, i, roads.y, j] }[info[name].line];
      seen.add(name);
      for (const [gutter, a, b, side] of [["road_01", 0, 1, "S"], ["road_05", 0, -1, "N"], ["road_03", 1, 0, "W"], ["road_09", -1, 0, "E"]]) if (name === gutter) assert.ok(whole(at(i + a, j + b), side), `${seed}: ${name} ${i}, ${j}`);
      if (name === "road_04") assert.ok(info[at(i + 1, j + 1).name].curb === "SW");
      if (line) assert.ok(line[0].some(([from, to]) => to - from === 7 && line[1] === from + 3) && !crossing(line[2], line[3]), `${seed}: ${name} ${i}, ${j}`);
      if (DAMAGED.includes(name)) for (const [a, b] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) assert.ok(!DAMAGED.includes(at(i + a, j + b)?.name), "two damaged ones together");
    }
  }
  for (const [name, a] of Object.entries(info)) if ((a.curb && !a.curb.includes("inner")) || a.set === "desert") assert.ok(seen.has(name), name + " is never used");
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

test("town ground: heights agree along the side shared by two cells, but for a curb and its gutter", () => {
  let checked = 0;
  // Rubble may be out by this much. Around a slab that is loose, in curb_17 and curb_19, there is a crack
  const LOOSE = ["curb_17", "curb_19"], ROUGH = 0.012, POINTS = [0.03, 0.2, 0.4, 0.49, 0.51, 0.6, 0.8, 0.97], E = 1e-4, worst = {};
  for (const t of [...SEEDS.slice(0, 10).map(town), ...[1, 2, 3, 4].map(ring)]) {
    const { world } = t, tiles = byCell(t);
    for (const g of t.ground) for (const [a, b] of [[1, 0], [0, 1]]) {
      const o = world.inside(g.i + a, g.j + b) ? tiles[world.cell(g.i + a, g.j + b)] : undefined;
      if (!o || LOOSE.includes(g.name) || LOOSE.includes(o.name)) continue;
      for (const p of POINTS) {
        const one = a ? drawn(g, 1 - E, p) : drawn(g, p, 1 - E), two = a ? drawn(o, E, p) : drawn(o, p, E), off = Math.abs(one - two);
        checked++;
        if (off <= ROUGH) continue;
        const key = [info[g.name].set, info[o.name].set].join("-"), what = `${g.i}, ${g.j} ${g.name} / ${o.name} at ${p}: ${one} ${two}`;
        // Along the ends of a curb its gutter meets the paving or the slope of the next cell
        const face = [g, o].some(c => info[c.name].curb && Math.abs((c === g ? one : two) - (c.z - STEP)) < 0.02);
        if (!face && off > (worst[key]?.off ?? 0)) worst[key] = { off, what };
      }
    }
  }
  assert.ok(checked > 1e5);
  assert.deepEqual(worst, {});
});

test("town ground: floor() is the height of what is drawn", () => {
  const R = rng(5), off = {}, open = g => info[g.name].corners !== "0000";
  for (const t of [...SEEDS.slice(0, 10).map(town), ...[1, 2, 3, 4].map(ring)]) for (const g of t.ground) for (let n = 0; n < 4; n++) {
    const x = R(), y = R();
    (off[g.name] ??= []).push(Math.abs(drawn(g, x, y) - t.world.ground(g.i + x, g.j + y)));
  }
  // Slabs that are loose, a grating, drains and splashes: what lies on the ground or is sunk in it does not count
  const ODD = ["curb_09", "curb_12", "curb_17", "curb_18", "curb_19", "curb_51"];
  for (const [name, list] of Object.entries(off)) {
    list.sort((a, b) => a - b);
    const nine = list[Math.floor(list.length * 0.9)];
    if (info[name].set !== "curb") assert.ok(list.at(-1) < 1e-6, `${name} ${list.at(-1)}`);
    else assert.ok(nine < (open({ name }) || ODD.includes(name) ? 0.101 : 0.002), `${name} ${nine}`);   // the face of a curb is rounded, and broken paving has rubble
  }
});

test("town ground: all twelve curbs, along a road with bends", () => {
  const seen = new Set();
  for (const seed of [1, 2, 3, 4]) for (const g of ring(seed).ground) if (info[g.name].curb) seen.add(info[g.name].curb);
  assert.equal(seen.size, 12);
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
    assert.ok(z <= world.ground(x, y) + 1e-4 && z >= world.lowest - 1e-6, "not above it");
    assert.ok(before[2] >= world.ground(before[0], before[1]) - 1e-4, "nor below it before");
    // It has not gone through a rise on the way
    for (let k = 0; k < 40; k++) { const p = at(t * k / 40); assert.ok(p[2] >= world.ground(p[0], p[1]) - 1e-4); }
  }
});
