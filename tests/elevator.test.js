import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { THICK, WALL, LINTEL, BODY } from "../engine/world.js";

const HIGH = 2;   // of the walls of vaults

const load = set => { const dir = new URL(`../assets/${set}/`, import.meta.url); return { dir, info: JSON.parse(readFileSync(new URL(set + ".json", dir))) }; };
const { dir, info } = load("elevator"), vault = load("vault").info, near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-4, `${what}: ${a} is not ${b}`);

/** The meshes of a .glb: {name, lo, hi, materials, points}. */
function meshes(file) {
  const data = readFileSync(new URL(file, dir)), length = data.readUInt32LE(12), g = JSON.parse(data.subarray(20, 20 + length)), bin = data.subarray(28 + length);
  assert.ok(!g.images, file + " has no pictures of its own");
  return g.nodes.map(node => {
    const points = [], hit = node.name.includes(".collision"), uvs = [];
    const read = (k, n) => { const a = g.accessors[k], at = (g.bufferViews[a.bufferView].byteOffset || 0) + (a.byteOffset || 0); return Array.from({ length: a.count }, (_, i) => Array.from({ length: n }, (_, c) => bin.readFloatLE(at + (i * n + c) * 4))); };
    const list = g.meshes[node.mesh].primitives;
    for (const p of list) { points.push(...read(p.attributes.POSITION, 3)); if (!hit) { assert.ok("TANGENT" in p.attributes && "NORMAL" in p.attributes, file); uvs.push(...read(p.attributes.TEXCOORD_0, 2)); } }
    return { name: node.name, hit, points, uvs, materials: hit ? [] : list.map(p => g.materials[p.material].name), lo: [0, 1, 2].map(c => Math.min(...points.map(p => p[c]))), hi: [0, 1, 2].map(c => Math.max(...points.map(p => p[c]))) };
  });
}
const all = Object.fromEntries(Object.entries(info.assets).map(([name, a]) => [name, meshes(a.file)])), drawn = name => all[name].filter(m => !m.hit);

test("elevator: one set of maps, no files left over, every tile within the vertex budget", () => {
  assert.deepEqual(readdirSync(dir).sort(), ["elevator.json", ...Object.values(info.textures), ...Object.values(info.assets).map(a => a.file)].sort());
  for (const [name, a] of Object.entries(info.assets)) for (const [k, m] of drawn(name).entries()) {
    assert.ok(m.points.length <= 1000, name); assert.equal(m.points.length, a.vertices[k], name);
    assert.ok(m.materials.every(n => n in info.materials), name); assert.ok(m.uvs.every(uv => uv.every(v => v > -1e-4 && v < 1.0001)), name + " outside the maps");
  }
});

test("elevator: walls stand where the vault's do, with rock behind them if need be", () => {
  const walls = Object.keys(info.assets).filter(n => n.startsWith("elevator_wall")); assert.equal(walls.length, 16);
  for (const name of walls) for (const m of drawn(name)) {
    const short = name.includes("meter") && !name.includes("angle") ? [-0.5, 0.3] : name.includes("duct") ? [-0.3, 0.5] : [-0.5, 0.5], rock = name.endsWith("_rock");
    near(m.lo[2], 0, name); near(m.hi[2], HIGH, name); near(m.lo[0], rock || name.includes("angle") ? -0.5 : 0.5 - THICK, name);
    if (!rock) { near(m.lo[1], short[0], name); near(m.hi[1], short[1], name); }
    for (const y of short) assert.ok(m.points.some(p => Math.hypot(p[0] - 0.5, p[1] - y, p[2] - HIGH) < 1e-4), name + " corner");
  }
});

test("elevator: the doorway is as wide as the vault's others, and its doors fit in the wall", () => {
  const { collision } = info.assets.elevator_doorway, flat = collision.map(boxes => boxes.filter(b => b[0] < 0.5));
  assert.deepEqual(flat, vault.assets.vault_wall_door_sluice.collision);
  // Around it a lip curves out from the wall, clear of the opening
  for (const [k, m] of drawn("elevator_doorway").entries()) {
    near(m.hi[0], 0.67, "lip"); const jamb = y => k ? -y : y, lip = m.points.filter(p => p[0] > 0.501);
    assert.ok(new Set(lip.map(p => p[0].toFixed(3))).size >= 5, "curved");
    for (const p of lip) assert.ok(jamb(p[1]) < -0.2 + 1e-4 || p[2] > LINTEL - 0.17, "lip in the opening");
    assert.equal(collision[k].length, 4); for (const b of collision[k].filter(b => b[0] >= 0.5)) near(b[3], m.hi[0], "lip is solid");
  }
  for (const [name, cell, way] of [["elevator_door_left", 0, -1], ["elevator_door_right", 1, 1]]) {
    const { door } = info.assets[name], [m] = drawn(name); assert.equal(door.in, "elevator_doorway"); assert.equal(door.cell, cell);
    assert.ok(m.lo[0] > 0.5 - THICK && m.hi[0] < 0.5 && m.hi[2] > LINTEL, name);
    near(way < 0 ? m.hi[1] : m.lo[1], -0.5 * way, name + " meets the other");
    assert.ok(way * ((way < 0 ? m.hi[1] : m.lo[1]) + door.opens[1]) + cell * 1 - (way < 0 ? 0 : 1) >= 0.2 - 1e-6, name + " clears the opening");
  }
});

test("elevator: the car stands on 2 by 2 cells behind the wall, open in front and with room inside", () => {
  const [car] = drawn("elevator_car"), [roof] = drawn("elevator_car_roof"), boxes = info.assets.elevator_car.collision[0];
  assert.deepEqual(info.assets.elevator_car.size, [2, 2]);
  assert.ok(car.lo[0] > -1.5 && car.hi[0] < 0.5 - THICK && car.lo[1] > -0.5 && car.hi[1] < 1.5); near(roof.lo[2], car.hi[2], "roof on the car");
  const solid = (x, y, z) => boxes.some(b => x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5]);
  for (const y of [0, 1]) for (const x of [0, -1]) for (const dx of [-BODY, BODY]) for (const dy of [-BODY, BODY]) assert.ok(!solid(x + dx, y + dy, 1), `${x} ${y}`);
  for (const y of [-0.15, 0.5, 1.15]) assert.ok(!solid(car.hi[0] - 0.02, y, 1), "open in front");
  assert.ok(solid(car.lo[0] + 0.02, 0.5, 1) && solid(-0.5, car.lo[1] + 0.02, 1) && solid(-0.5, car.hi[1] - 0.02, 1));
});

test("elevator: every tile has a collision mesh, the same as the boxes in the list", () => {
  for (const [name, a] of Object.entries(info.assets)) for (const [k, m] of drawn(name).entries()) {
    const hit = all[name].find(h => h.name === m.name + ".collision"); assert.ok(hit, m.name);
    for (const b of a.collision[k]) {
      for (const c of [0, 1, 2]) assert.ok(b[c] < b[c + 3], name + " box inside out");
      for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) for (const z of [b[2], b[5]]) assert.ok(hit.points.some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < 6e-4), name + " corner");
    }
    for (const [i, b] of a.collision[k].entries()) for (const o of a.collision[k].slice(i + 1)) assert.ok([0, 1, 2].some(c => b[c] >= o[c + 3] - 1e-4 || o[c] >= b[c + 3] - 1e-4), name + " boxes overlap");
  }
});
