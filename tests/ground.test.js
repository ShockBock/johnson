import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const SETS = Object.fromEntries(["desert", "road", "curb", "wood_floor", "cement_floor"].map(set => { const dir = new URL(`../assets/${set}/`, import.meta.url); return [set, { dir, info: JSON.parse(readFileSync(new URL(set + ".json", dir))) }]; }));
const assets = Object.fromEntries(Object.entries(SETS).flatMap(([set, { dir, info }]) => Object.entries(info.assets).map(([name, a]) => [name, { ...a, set, dir }])));
const names = Object.keys(assets), PAN = 0.08, ROAD = -0.1;

/** The one mesh of a .glb, to be drawn or to bump into: {name, at, points, normals, uvs, triangles}. */
function mesh({ file, dir }, hit = false) {
  const data = readFileSync(new URL(file, dir)), length = data.readUInt32LE(12), g = JSON.parse(data.subarray(20, 20 + length)), bin = data.subarray(28 + length);
  assert.ok(!g.images, file + " has no pictures of its own");
  const read = (k, n) => {
    const a = g.accessors[k], v = g.bufferViews[a.bufferView], at = (v.byteOffset || 0) + (a.byteOffset || 0), size = { 5126: 4, 5125: 4, 5123: 2 }[a.componentType];
    const one = i => a.componentType === 5126 ? bin.readFloatLE(at + i * 4) : bin.readUIntLE(at + i * size, size);
    return Array.from({ length: a.count }, (_, i) => n === 1 ? one(i) : Array.from({ length: n }, (_, c) => one(i * n + c)));
  };
  const nodes = g.nodes.filter(node => node.name.includes(".collision") === hit); assert.equal(nodes.length, 1, file);
  const list = g.meshes[nodes[0].mesh].primitives; assert.equal(list.length, 1, file);
  const [p] = list, index = read(p.indices, 1); if (!hit) for (const need of ["NORMAL", "TANGENT", "TEXCOORD_0"]) assert.ok(need in p.attributes, file + " " + need);
  return { name: nodes[0].name, at: nodes[0].translation || [0, 0, 0], points: read(p.attributes.POSITION, 3), uvs: hit ? [] : read(p.attributes.TEXCOORD_0, 2), normals: hit ? [] : read(p.attributes.NORMAL, 3),
    triangles: Array.from({ length: index.length / 3 }, (_, k) => index.slice(k * 3, k * 3 + 3)) };
}
const all = Object.fromEntries(names.map(name => [name, mesh(assets[name])]));
const near = (a, b, what, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${what}: ${a} is not ${b}`);

test("ground tiles: one for each classic tile, and one 2K picture for each kind of map in each set", () => {
  const run = (a, b, digits, prefix) => Array.from({ length: b - a + 1 }, (_, k) => prefix + String(a + k).padStart(digits, "0") + ".frm");
  const want = { road: run(1, 39, 2, "road"), curb: run(1, 55, 2, "curb"),
    desert: [...[[1000, 1003], [2000, 2003], [3000, 3001], [4000, 4008], [5000, 5008], [6000, 6011], [7000, 7003]].flatMap(([a, b]) => run(a, b, 4, "edg")), ...run(0, 4, 3, "edgs")],
    wood_floor: ["004", "007", "013"].flatMap(k => Array(8).fill(`crbm${k}.frm`)), cement_floor: Array.from({ length: 8 }, (_, k) => `cmt${k + 1}000.frm`) };
  const called = { wood_floor: a => new RegExp(`^wood_floor_${a.color}_[1-8]$`), cement_floor: a => new RegExp(`^cement_floor_${a.classic[3]}$`) };
  for (const [set, { dir, info }] of Object.entries(SETS)) {
    assert.deepEqual(Object.values(info.assets).filter(a => !a.fades).map(a => a.classic).sort(), want[set].sort(), set);
    for (const [name, a] of Object.entries(info.assets)) if (a.fades) assert.match(name, new RegExp(`^${a.classic.replace("road", "road_").replace(".frm", "")}_fade_${a.fades.toLowerCase()}_[12]$`)); else if (called[set]) assert.match(name, called[set](a)); else assert.equal(name, `${set}_${a.classic.replace(".frm", "").replace(set === "desert" ? "edg" : set, "")}`);
    assert.deepEqual(Object.keys(info.textures).sort(), ["albedo", "metallic", "normal", "roughness"]);
    for (const file of Object.values(info.textures)) {
      const buf = readFileSync(new URL(file, dir)), kind = buf.toString("latin1", 12, 16);
      const size = kind === "VP8X" ? [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1] : kind === "VP8L" ? [(buf.readUInt32LE(21) & 0x3fff) + 1, (buf.readUInt32LE(21) >> 14 & 0x3fff) + 1] : [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
      assert.deepEqual(size, [2048, 2048], file);
    }
    assert.deepEqual(readdirSync(dir).filter(f => !f.endsWith(".json")).sort(), [...Object.values(info.textures), ...Object.values(info.assets).map(a => a.file)].sort());
  }
});

test("ground tiles: all but curbs are flat squares of four vertices, each with its own part of the maps", () => {
  const used = {};
  for (const name of names.filter(n => assets[n].set !== "curb")) {
    const m = all[name], { set } = assets[name]; assert.equal(m.points.length, 4, name); assert.equal(m.triangles.length, 2, name);
    assert.deepEqual(m.points.map(p => p.map(v => Math.round(v * 1e4) / 1e4 + 0).join()).sort(), ["-0.5,-0.5,0", "-0.5,0.5,0", "0.5,-0.5,0", "0.5,0.5,0"], name); assert.ok(m.normals.every(n => n[2] > 0.999), name);
    for (const [k, p] of m.points.entries()) for (const [j, q] of m.points.entries()) if (p[0] > q[0]) assert.ok(m.uvs[k][0] > m.uvs[j][0], name + " mirrored");
    near(Math.max(...m.uvs.map(u => u[0])) - Math.min(...m.uvs.map(u => u[0])), ({ wood_floor: 384, cement_floor: 640 }[set] ?? 256) / 2048, name);
    const at = m.uvs.map(u => u.map(v => v.toFixed(4)).join()).sort()[0]; assert.ok(!(used[set] ??= new Set()).has(at), name + " shares its picture"); used[set].add(at);
    assert.equal(assets[name].level ?? 0, set === "road" ? ROAD : 0);
  }
});

test("ground tiles: curbs are within the vertex budget, on their cell, face outward and fill it seen from above", () => {
  for (const name of names.filter(n => assets[n].set === "curb")) {
    const m = all[name], a = assets[name]; assert.ok(m.points.length <= 1000, name); assert.equal(m.points.length, a.vertices[0]); assert.ok(m.uvs.every(uv => uv.every(v => v >= 0 && v <= 1)), name + " outside the maps");
    for (const p of m.points) { assert.ok(Math.abs(p[0]) < 0.5001 && Math.abs(p[1]) < 0.5001, name + " over its side"); assert.ok(p[2] > -0.2201 && p[2] < 0.09, `${name} ${p}`); }
    const tops = m.triangles.map(t => t.map(k => m.points[k]));
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
      const x = -0.4913 + i * 0.0819, y = -0.4907 + j * 0.0817; let best = null;
      for (const [p, q, r] of tops) {
        const d = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); if (Math.abs(d) < 1e-9) continue;
        const u = ((x - p[0]) * (r[1] - p[1]) - (y - p[1]) * (r[0] - p[0])) / d, v = ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / d; if (u < 0 || v < 0 || u + v > 1) continue;
        const z = p[2] + u * (q[2] - p[2]) + v * (r[2] - p[2]); if (!best || z > best.z) best = { z, up: d > 0 };
      }
      assert.ok(best, `${name} has a gap at ${x} ${y}`); assert.ok(best.up, `${name} is inside out at ${x} ${y}`);
    }
  }
});

/** The height of a tile along one of its sides, at nine places from west to east or north to south, going by its highest edge there. */
function side(name, way) {
  const m = all[name], [c, at] = { E: [0, 0.5], W: [0, -0.5], N: [1, 0.5], S: [1, -0.5] }[way], o = 1 - c, edges = [];
  for (const t of m.triangles) for (let k = 0; k < 3; k++) { const p = m.points[t[k]], q = m.points[t[(k + 1) % 3]]; if (Math.abs(p[c] - at) < 1e-4 && Math.abs(q[c] - at) < 1e-4 && Math.abs(p[o] - q[o]) > 1e-5) edges.push([p, q]); }
  return [0.03, 0.05, 0.15, 0.33, 0.42, 0.58, 0.67, 0.85, 0.95, 0.97].map(t => { const w = o === 0 ? t - 0.5 : 0.5 - t; return Math.max(...edges.filter(([p, q]) => (p[o] - w) * (q[o] - w) <= 0).map(([p, q]) => p[2] + (q[2] - p[2]) * (w - p[o]) / (q[o] - p[o]))); });
}
test("ground tiles: curbs that go next to each other are as high along the whole of the side they share", () => {
  const seen = {}, curbed = n => assets[n].curb ?? "";
  for (const name of names.filter(n => assets[n].set === "curb")) for (const [way, ks] of [["N", [0, 1]], ["S", [2, 3]], ["W", [0, 2]], ["E", [1, 3]]]) {
    const inner = curbed(name).endsWith("inner"), c = curbed(name).replace(" inner", ""), line = "NS".includes(way) ? "EW" : "NS";
    if (!inner && c.includes(way)) { for (const z of side(name, way)) near(z, ROAD, `${name} ${way} at the road`); continue; }
    const across = inner && !c.includes(way) ? "" : [...c].filter(s => line.includes(s)).join(""), key = [line, across, ...ks.map(k => assets[name].corners[k])].join(" "), z = side(name, way);
    if (seen[key]) z.forEach((v, k) => near(v, seen[key].z[k], `${name} ${way} against ${seen[key].name}`, 0.0021)); else seen[key] = { name, z };
    if (!across) for (const [k, v] of z.entries()) if (ks.every(q => assets[name].corners[q] === "1") || ks.every(q => assets[name].corners[q] === "0")) near(v, 0, `${name} ${way} ${k} level`);
  }
  assert.ok(Object.keys(seen).length >= 16);
});

test("ground tiles: every tile has a collision mesh of boxes that fits it", () => {
  for (const name of names) {
    const a = assets[name], solid = mesh(a, true), [boxes] = a.collision; assert.equal(solid.name, name + ".collision"); assert.deepEqual(solid.at, all[name].at);
    let area = 0;
    for (const [i, b] of boxes.entries()) {
      for (const c of [0, 1, 2]) assert.ok(b[c] < b[c + 3], name + " box inside out"); area += (b[3] - b[0]) * (b[4] - b[1]);
      for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) for (const z of [b[2], b[5]]) assert.ok(solid.points.some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < 1e-4), name + " corner");
      for (const o of boxes.slice(i + 1)) assert.ok([0, 1].some(c => b[c] >= o[c + 3] - 1e-4 || o[c] >= b[c + 3] - 1e-4), name + " boxes overlap");
    }
    near(area, 1, name + " is not covered", 1e-3); assert.ok(boxes.every(b => b[5] === 0 || b[5] === ROAD), name);
    if (a.curb) assert.ok(boxes.some(b => b[5] === ROAD && Math.min(b[3] - b[0], b[4] - b[1]) - PAN < 1e-3), name + " gutter");
  }
});

test("floor tiles: eight of each color of wood, each color from one classic tile", () => {
  const colors = {};
  for (const a of Object.values(SETS.wood_floor.info.assets)) (colors[a.color] ??= []).push(a.classic);
  assert.deepEqual(Object.fromEntries(Object.entries(colors).map(([c, list]) => [c, [list.length, ...new Set(list)]])), { brown: [8, "crbm004.frm"], gray: [8, "crbm007.frm"], pale: [8, "crbm013.frm"] });
  assert.deepEqual(Object.entries(SETS.wood_floor.info.assets).filter(([, a]) => a.broken).map(([name]) => name), ["wood_floor_pale_7", "wood_floor_pale_8"]);
});

test("road tiles: a yellow line can wear off toward either end, in two ways each", () => {
  const { assets: road } = SETS.road.info, count = {};
  for (const a of Object.values(road)) if (a.fades) { count[a.line + a.fades] = (count[a.line + a.fades] ?? 0) + 1; assert.equal(a.corners, "0000"); }
  assert.deepEqual(count, { xE: 2, xW: 2, yN: 2, yS: 2 });
  assert.deepEqual(Object.keys(road).filter(n => road[n].line && !road[n].fades), ["road_06", "road_07"]); assert.equal(road.road_06.line, "x"); assert.equal(road.road_07.line, "y");
});
