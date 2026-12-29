import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { THICK, WALL, LINTEL, SILL, WINDOW_TOP } from "../engine/world.js";

const HIGH = 2;   // of these walls: they were made before those of buildings became 1.9 m high, and are out of use until they are made anew

// Two sets that go together. In here the brick ones are called brick_wall and so on
const SETS = Object.fromEntries(["goth_conc", "red_brick"].map(set => { const dir = new URL(`../assets/${set}/`, import.meta.url); return [set, { dir, info: JSON.parse(readFileSync(new URL(set + ".json", dir))) }]; }));
const assets = Object.fromEntries(Object.entries(SETS).flatMap(([set, { dir, info }]) => Object.entries(info.assets).map(([name, a]) => {
  assert.ok(name.startsWith(set + "_") && a.file === name + ".glb", name); return [name.replace(set === "red_brick" ? "red_" : "goth_conc_", ""), { ...a, set, dir }];
})));
const IN = 0.5 - THICK, whole = [IN, -0.5, 0, 0.5, 0.5, HIGH];

/** The meshes of a .glb: {name, at, points, uvs, triangles}. Those to be drawn, or the collision meshes. */
function meshes({ file, dir }, hit = false) {
  const data = readFileSync(new URL(file, dir)), length = data.readUInt32LE(12), g = JSON.parse(data.subarray(20, 20 + length)), bin = data.subarray(28 + length);
  assert.ok(!g.images, file + " has no pictures of its own");
  const read = (k, n) => {
    const a = g.accessors[k], v = g.bufferViews[a.bufferView], at = (v.byteOffset || 0) + (a.byteOffset || 0), size = { 5126: 4, 5125: 4, 5123: 2 }[a.componentType];
    const one = i => a.componentType === 5126 ? bin.readFloatLE(at + i * 4) : bin.readUIntLE(at + i * size, size);
    return Array.from({ length: a.count }, (_, i) => n === 1 ? one(i) : Array.from({ length: n }, (_, c) => one(i * n + c)));
  };
  return g.nodes.filter(node => node.name.includes(".collision") === hit).map(node => {
    const list = g.meshes[node.mesh].primitives; assert.equal(list.length, 1, node.name);
    const [p] = list; if (!hit) for (const need of ["NORMAL", "TANGENT", "TEXCOORD_0"]) assert.ok(need in p.attributes, file + " " + need);
    const points = read(p.attributes.POSITION, 3), ends = f => [0, 1, 2].map(c => f(...points.map(q => q[c]))), index = read(p.indices, 1);
    return { name: node.name, at: node.translation || [0, 0, 0], points, uvs: hit ? [] : read(p.attributes.TEXCOORD_0, 2), material: hit ? null : g.materials[p.material].name,
      triangles: Array.from({ length: index.length / 3 }, (_, k) => index.slice(k * 3, k * 3 + 3)), lo: ends(Math.min), hi: ends(Math.max) };
  });
}
const all = Object.fromEntries(Object.entries(assets).map(([name, a]) => [name, meshes(a)]));
const asset = name => assets[name], names = Object.keys(all);
const near = (a, b, what, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${what}: ${a} is not ${b}`);
const solidAt = (name, y, z) => asset(name).collision[0].some(b => y > b[1] && y < b[4] && z > b[2] && z < b[5]);

test("city tiles: one 2K picture for each kind of map in each set, and no files left over", () => {
  for (const { dir, info } of Object.values(SETS)) {
  assert.deepEqual(Object.keys(info.textures).sort(), ["albedo", "metallic", "normal", "roughness"]);
  for (const file of Object.values(info.textures)) {
    const buf = readFileSync(new URL(file, dir)), kind = buf.toString("latin1", 12, 16);
    const size = kind === "VP8X" ? [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1] : kind === "VP8L" ? [(buf.readUInt32LE(21) & 0x3fff) + 1, (buf.readUInt32LE(21) >> 14 & 0x3fff) + 1] : [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
    assert.deepEqual(size, [2048, 2048], file);
  }
  assert.deepEqual(readdirSync(dir).filter(f => !f.endsWith(".json")).sort(), [...Object.values(info.textures), ...Object.values(info.assets).map(a => a.file)].sort());
  }
});

test("city tiles: every one of the 193 classic walls has a counterpart, and only one", () => {
  // The numbers in use from nec001 to nec205, and necrn01 to necrn20
  const want = "1-4 6 8-48 50-68 70-171 200-205".split(" ").flatMap(r => { const [a, b = a] = r.split("-").map(Number); return Array.from({ length: b - a + 1 }, (_, k) => "nec" + String(a + k).padStart(3, "0")); });
  for (let k = 1; k <= 20; k++) want.push("necrn" + String(k).padStart(2, "0"));
  const got = Object.values(assets).flatMap(a => a.nec);
  assert.equal(new Set(got).size, got.length, "none twice"); assert.equal(want.length, 193);
  assert.deepEqual([...got].sort(), [...want].sort());
});

test("city tiles: every tile is within the vertex budget, on its cell and inside the maps", () => {
  for (const name of names) for (const [k, m] of all[name].entries()) {
    assert.ok(m.points.length <= 1000, m.name + " " + m.points.length); assert.equal(m.points.length, asset(name).vertices[k]); assert.equal(m.material, asset(name).set);
    const [out, along] = asset(name).cells[k]; near(m.at[0], out, name); near(m.at[1], along, name); near(m.at[2], 0, name);
    assert.ok(m.uvs.every(uv => uv.every(v => v >= 0 && v <= 1)), name + " outside the maps");
    assert.ok(m.lo[2] > -0.011, name + " below the floor");
  }
});

test("city tiles: whole walls stand where the engine's do and close up edge to edge", () => {
  const walls = names.filter(n => /^(wall|brick|inner)_/.test(n) && !/curve|broken_(left|right)|corner|short|post/.test(n));
  assert.ok(walls.length > 30);
  for (const name of walls) for (const m of all[name]) {
    near(m.lo[1], -0.5, name); near(m.hi[1], 0.5, name); near(m.lo[2], 0, name); near(m.hi[2], HIGH, name);
    for (const y of [-0.5, 0.5]) for (const x of [IN, 0.5]) assert.ok(m.points.some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - HIGH) < 1e-4), name + " corner");
  }
});

test("city tiles: every red brick tile has one for upper storeys, with the same cells and boxes, a rail and no plinth", () => {
  const ground = names.filter(n => n.startsWith("brick_") && !n.startsWith("brick_upper_"));
  assert.equal(ground.length, 10); assert.equal(names.filter(n => n.startsWith("brick_upper_")).length, 10);
  for (const name of ground) {
    const a = asset(name), b = asset(name.replace("brick_", "brick_upper_"));
    assert.deepEqual(b.cells, a.cells, name); assert.deepEqual(b.collision, a.collision, name); assert.deepEqual(b.nec, [], name);
  }
  for (const [name, plinth] of [["brick_wall", 0.5], ["brick_upper_wall", 0.47]]) {
    near(profile(all[name][0], 0.5, 0.15, true), plinth, name + " foot"); near(profile(all[name][0], 0.5, 0.585, true), 0.5, name + " rail"); near(profile(all[name][0], 0.5, 1.2, true), 0.47, name + " bricks");
  }
});

test("city tiles: broken red brick walls step along the mortar, without iron or slanting edges", () => {
  for (const name of ["brick_broken_left", "brick_broken_right", "brick_upper_broken_left", "brick_upper_broken_right"]) {
    const m = all[name][0], way = name.endsWith("right") ? 1 : -1, ends = new Set();
    // Every face of the broken end, which starts where the wall's own end is not, is upright or level. Bricks on the ground lie beside the wall
    for (const t of m.triangles) {
      const [a, b, c] = t.map(k => m.points[k]); if ([a, b, c].some(p => p[0] < IN - 1e-4 || p[0] > 0.5 + 1e-4)) continue;
      const u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.hypot(...n); if (long < 1e-7) continue;
      if (n[1] * way / long > 0.5) { assert.ok(n[1] * way / long > 0.999, name + " slants"); ends.add(a[1].toFixed(3)); }
    }
    assert.ok(ends.size >= 4, `${name} has steps: ${[...ends]}`);
    assert.ok(m.lo[1] >= -0.5 - 1e-4 && m.hi[1] <= 0.5 + 1e-4, name + " stays on its cell");
  }
});

/** How far out a side of a tile is, at one end of it and this height. */
function profile(m, y, z, front) {
  const edge = [...new Map(m.points.filter(p => Math.abs(p[1] - y) < 1e-4 && p[0] > 0.4 === front).map(p => [p[2].toFixed(4), p])).values()].sort((a, b) => a[2] - b[2]);
  const k = edge.findIndex(p => p[2] >= z), [a, b] = [edge[k - 1], edge[k]];
  return a[0] + (b[0] - a[0]) * (z - a[2]) / (b[2] - a[2]);
}
test("city tiles: tiles that go next to each other have the same profile there", () => {
  for (const kind of [/^wall_(panel|panel_2|panel_rust|timber|speaker|window_\w+|grille|slit|plain|plain_2|cracked|doorway)$/, /^brick_(wall|wall_2|window_\w+|doorway)$/, /^brick_upper_(wall|wall_2|window_\w+|doorway)$/, /^inner_(wall|wall_2|paper|lath|lath_[234]|window|window_lath|doorway|doorway_lath|paper_\w+)$/]) {
    const list = names.filter(n => kind.test(n)); assert.ok(list.length > 4, kind);
    // Not right at a step, where a hair's breadth decides
    for (const front of [true, false]) for (const z of [0.09, 0.29, 0.71, 1.13, 1.55, 1.81, 1.95]) {
      const want = profile(all[list[0]][0], 0.5, z, front);
      for (const n of list) for (const y of [-0.5, 0.5]) near(profile(all[n][0], y, z, front), want, `${n} ${y} ${z}`, 0.0011);
    }
  }
});

test("city tiles: a corner closes up with the walls on both sides of it", () => {
  for (const name of names.filter(n => /corner/.test(n))) {
    const [m] = all[name];
    for (const [x, y] of [[IN, -0.5], [0.5, -0.5], [-0.5, IN], [-0.5, 0.5]]) assert.ok(m.points.some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - HIGH) < 1e-4), `${name} ${x} ${y}`);
  }
  for (const name of ["wall_curve", "wall_curve_in"]) for (const [x, y] of [[IN, -0.5], [0.5, -0.5], [-0.5, IN], [-0.5, 0.5]]) assert.ok(all[name][0].points.some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - HIGH) < 1e-4), `${name} ${x} ${y}`);
  near(all.inner_short[0].hi[1], IN, "short"); near(all.inner_short_left[0].lo[1], -IN, "short left");
});

test("city tiles: doorways and broken windows are open where the engine expects", () => {
  // Does the wall cover this spot, looked at from the front?
  const covered = (m, y, z) => m.triangles.some(t => {
    const [a, b, c] = t.map(k => m.points[k]), s = (p, q) => (q[1] - p[1]) * (z - p[2]) - (q[2] - p[2]) * (y - p[1]), d = [s(a, b), s(b, c), s(c, a)];
    return Math.abs((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])) > 1e-9 && (d.every(v => v > 0) || d.every(v => v < 0));
  });
  for (const name of names.filter(n => n.includes("doorway"))) {
    for (const y of [-0.37, -0.11, 0.13, 0.37]) for (const z of [0.05, 0.93, 1.55, LINTEL - 0.02]) { assert.ok(!covered(all[name][0], y, z), `${name} ${y} ${z}`); assert.ok(!solidAt(name, y, z)); }
    for (const y of [-0.45, 0.45]) { assert.ok(covered(all[name][0], y, 1.03), name); assert.ok(solidAt(name, y, 1.03)); }
    assert.ok(covered(all[name][0], 0.13, LINTEL + 0.08) && solidAt(name, 0.13, LINTEL + 0.08), name);
  }
  for (const name of ["wall_window_broken", "brick_window_broken", "inner_window", "inner_window_lath", "inner_paper_window"]) {
    assert.ok(!covered(all[name][0], 0.15, 1.27), name + " pane"); assert.ok(covered(all[name][0], 0.15, SILL - 0.06) && covered(all[name][0], 0.15, WINDOW_TOP + 0.06), name);
    assert.ok(!solidAt(name, 0.15, 1.27) && solidAt(name, 0.15, SILL - 0.05) && solidAt(name, 0.15, WINDOW_TOP + 0.05) && solidAt(name, 0.4, 1.27), name);
  }
  for (const name of ["wall_panel", "wall_window_amber", "brick_wall", "inner_paper"]) { assert.deepEqual(asset(name).collision, [[whole]]); for (const y of [-0.41, 0.03, 0.31]) for (const z of [0.31, 1.27, 1.93]) assert.ok(covered(all[name][0], y, z), name); }
});

test("city tiles: every tile has a collision mesh of boxes that fits it", () => {
  for (const name of names) {
    const a = asset(name), hits = meshes(a, true); assert.equal(a.collision.length, all[name].length, name);
    for (const [k, m] of all[name].entries()) {
      const solid = hits.find(h => h.name === m.name + ".collision"); assert.ok(solid && a.collision[k].length, m.name); assert.deepEqual(solid.at, m.at);
      for (const b of a.collision[k]) {
        for (const c of [0, 1, 2]) assert.ok(b[c] < b[c + 3], m.name + " box inside out");
        for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) for (const z of [b[2], b[5]]) assert.ok(solid.points.some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < 1e-4), m.name + " corner");
      }
      if (!name.includes("curve")) for (const [i, b] of a.collision[k].entries()) for (const o of a.collision[k].slice(i + 1)) assert.ok([0, 1, 2].some(c => b[c] >= o[c + 3] - 1e-4 || o[c] >= b[c + 3] - 1e-4), m.name + " boxes overlap");
      for (const c of [0, 1, 2]) assert.ok(solid.lo[c] >= m.lo[c] - 0.03 && solid.hi[c] <= m.hi[c] + 0.03, `${m.name} sticks out: ${solid.lo} ${solid.hi} / ${m.lo} ${m.hi}`);
    }
  }
});

test("city tiles: every tile shows its outside, from the front, the back and above", () => {
  const sub = (a, b) => a.map((v, k) => v - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (const name of names) for (const m of all[name]) {
    const faces = m.triangles.map(t => { const [a, b, c] = t.map(k => m.points[k]), u = sub(b, a), v = sub(c, a); return { a, u, v, n: cross(u, v) }; });
    // Slantwise only at corners: the parts of the gate are open where the next one joins
    const ways = [[-1, 0.001, -0.1], [1, 0.001, -0.1], [0.02, 0.03, -1]]; if (/corner|post|curve/.test(name)) ways.push([-0.6, -0.6, -0.45]);
    let hits = 0, wrong = 0;
    for (const d of ways) for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
      // A ray toward some place in the tile's box, starting well outside
      const f = [(i + 0.43) / 9, (j + 0.57) / 9], at = [0, 1, 2].map(c => m.lo[c] + (m.hi[c] - m.lo[c]) * (d[2] === -1 ? [f[0], f[1], 0.5] : [0.5, f[0], f[1]])[c]), from = at.map((v, c) => v - d[c] * 5);
      let first = Infinity, facing = 0;
      for (const { a, u, v, n } of faces) {
        const det = -dot(d, n); if (Math.abs(det) < 1e-12) continue;
        const s = sub(from, a), t = dot(s, n) / det, q = cross(s, d), y = dot(v, q) / det, z = -dot(u, q) / det;
        if (t > 0 && t < first && y >= 0 && z >= 0 && y + z <= 1) { first = t; facing = det; }
      }
      if (first < Infinity) { hits++; if (facing < 0) wrong++; }
    }
    assert.ok(hits > 15, `${m.name} hit ${hits}`); assert.ok(wrong <= hits * 0.02, `${m.name}: ${wrong} of ${hits} inside out`);
  }
});
