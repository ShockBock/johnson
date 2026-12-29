import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { THICK, WALL, LINTEL, SILL, WINDOW_TOP } from "../engine/world.js";

const HIGH = 2;   // of the walls of vaults

const DIR = new URL("../assets/vault/", import.meta.url);
const info = JSON.parse(readFileSync(new URL("vault.json", DIR)));
const RELIEF = 0.06;   // how far frames and vents may stand out from a wall

/** The meshes of a .glb: {name, at, materials, lo, hi, points}. Those to be drawn, or the collision meshes. */
function meshes(file, hit = false, dir = DIR) {
  const data = readFileSync(new URL(file, dir)), length = data.readUInt32LE(12), g = JSON.parse(data.subarray(20, 20 + length)), bin = data.subarray(28 + length);
  assert.ok(!g.images, file + " has no pictures of its own");
  return g.nodes.filter(node => node.name.includes(".collision") === hit).map(node => {
    const points = [], materials = [], of = {};
    for (const p of g.meshes[node.mesh].primitives) {
      if (!hit) for (const need of ["NORMAL", "TANGENT", "TEXCOORD_0"]) assert.ok(need in p.attributes, file + " " + need);
      const a = g.accessors[p.attributes.POSITION], at = (g.bufferViews[a.bufferView].byteOffset || 0) + (a.byteOffset || 0);
      for (let k = 0; k < a.count; k++) points.push([0, 1, 2].map(c => bin.readFloatLE(at + k * 12 + c * 4)));
      if (!hit) { materials.push(g.materials[p.material].name); of[materials.at(-1)] = points.slice(-a.count); }
    }
    const ends = f => [0, 1, 2].map(c => f(...points.map(p => p[c])));
    return { name: node.name, at: node.translation || [0, 0, 0], materials, points, of, lo: ends(Math.min), hi: ends(Math.max) };
  });
}
const all = Object.fromEntries(Object.entries(info.assets).map(([name, a]) => [name, meshes(a.file)]));
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-4, `${what}: ${a} is not ${b}`);

/** Width and height of a WebP picture. */
function webp(buf) {
  const kind = buf.toString("latin1", 12, 16);
  if (kind === "VP8X") return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  if (kind === "VP8L") { const b = buf.readUInt32LE(21); return [(b & 0x3fff) + 1, (b >> 14 & 0x3fff) + 1]; }
  return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
}

test("vault: one 2K picture for each kind of map", () => {
  assert.deepEqual(Object.keys(info.textures).sort(), ["albedo", "metallic", "normal", "roughness"]);
  for (const file of Object.values(info.textures)) assert.deepEqual(webp(readFileSync(new URL(file, DIR))), [2048, 2048], file);
  assert.equal(readdirSync(DIR).filter(f => f.endsWith(".webp")).length, 4);
});

test("vault: every tile is within the vertex budget and uses the shared materials", () => {
  assert.equal(Object.keys(all).length, 37);
  for (const [name, list] of Object.entries(all)) for (const [k, m] of list.entries()) {
    assert.ok(m.points.length <= 1000, m.name + " " + m.points.length);
    assert.equal(m.points.length, info.assets[name].vertices[k]);
    for (const mat of m.materials) assert.ok(mat in info.materials, mat);
    const [out, along] = info.assets[name].cells[k];
    near(m.at[0], out, name); near(m.at[1], along, name); near(m.at[2], 0, name);
  }
});

test("vault: walls stand where the engine's do and close up edge to edge", () => {
  const walls = Object.entries(all).filter(([name]) => /wall_(?!angle|short)|window/.test(name) && !name.endsWith("_rock"));
  assert.equal(walls.length, 13);
  for (const [name, list] of walls) for (const m of list) {
    if (m.at[0]) continue;   // the front of the column, on the next cell
    for (const c of [1]) { near(m.lo[c], -0.5, name); near(m.hi[c], 0.5, name); }
    near(m.lo[2], 0, name); near(m.hi[2], HIGH, name);
    assert.ok(m.hi[0] <= 0.5 + RELIEF && m.hi[0] >= 0.5 - 1e-4 && m.lo[0] >= 0.5 - THICK - RELIEF && m.lo[0] <= 0.5 - THICK + 1e-4, `${name} ${m.lo[0]} ${m.hi[0]}`);
    // The corners of the slab itself, at both ends, or no gap would show
    for (const y of [-0.5, 0.5]) for (const x of [0.5 - THICK, 0.5]) assert.ok(m.points.some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - HIGH) < 1e-4), name + " corner");
  }
  const [post] = all.vault_wall_angle_external, [short] = all.vault_wall_short, [floor] = all.vault_floor;
  for (const c of [0, 1]) { near(post.lo[c], 0.5 - THICK, "post"); near(post.hi[c], 0.5, "post"); near(floor.lo[c], -0.5, "floor"); near(floor.hi[c], 0.5, "floor"); }
  near(short.hi[1], 0.5 - THICK, "short"); near(floor.hi[2], 0, "floor");
  const front = all.vault_wall_column[1];
  for (const c of [0, 1]) assert.ok(front.lo[c] >= -0.5 - 1e-4 && front.hi[c] <= 0.5 + 1e-4, "column stays on its cells");
});

test("vault: the top of a sloped panel is level, and as high as the seam of the double wall", () => {
  for (const side of ["left", "right"]) for (const rock of ["", "_rock"]) {
    const top = all[`vault_wall_grid_${side}${rock}`][0].points.filter(p => p[0] > 0.51 && p[2] > 0.5);
    assert.ok(new Set(top.map(p => p[1].toFixed(3))).size >= 2, side); for (const p of top) near(p[2], 0.7, side + rock);
  }
});

test("vault: doors and windows open where the engine expects", () => {
  for (const name of ["vault_wall_door_sluice", "vault_wall_door_lifting"]) for (const m of all[name]) {
    // Over the middle of the doorway nothing hangs lower than the lintel
    const middle = m.at[1] ? -0.5 : 0.5, low = Math.min(...m.points.filter(p => Math.abs(p[1] - middle) < 1e-4).map(p => p[2]));
    near(low, LINTEL, name);
  }
  const glass = all.vault_window_3[1], z = glass.points.map(p => p[2]);
  assert.ok(z.some(v => Math.abs(v - SILL) < 1e-4) && z.some(v => Math.abs(v - WINDOW_TOP) < 1e-4));
  for (const [name, a] of Object.entries(info.assets)) if (a.door) {
    const [m] = all[name], wall = info.assets[a.door.in];
    assert.ok(wall && a.door.cell < wall.cells.length, name);
    assert.ok(m.lo[0] >= 0.5 - THICK && m.hi[0] <= 0.5, name + " fits inside the wall it slides into");
  }
});

test("vault: every tile has a collision mesh of boxes that fits it", () => {
  const eps = 1e-4;
  for (const [name, list] of Object.entries(all)) {
    const a = info.assets[name], hits = meshes(a.file, true);
    assert.equal(a.collision.length, list.length, name);
    for (const [k, m] of list.entries()) {
      const solid = hits.find(h => h.name === m.name + ".collision"), boxes = a.collision[k];
      assert.ok(solid && boxes.length, m.name);
      assert.deepEqual(solid.at, m.at);
      // The mesh in the file and the boxes in the list are the same thing
      for (const b of boxes) for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) for (const z of [b[2], b[5]]) {
        assert.ok(solid.points.some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < eps), m.name + " corner");
      }
      for (const [i, b] of boxes.entries()) {
        for (const c of [0, 1, 2]) assert.ok(b[c] < b[c + 3], m.name + " box inside out");
        for (const o of boxes.slice(i + 1)) assert.ok([0, 1, 2].some(c => b[c] >= o[c + 3] - eps || o[c] >= b[c + 3] - eps), m.name + " boxes overlap");
      }
      // No farther out than the tile, nor much smaller. The floor alone is thicker than it looks
      for (const c of name === "vault_floor" ? [0, 1] : [0, 1, 2]) {
        assert.ok(solid.lo[c] >= m.lo[c] - 0.011 && solid.hi[c] <= m.hi[c] + 0.011, `${m.name} sticks out: ${solid.lo} ${solid.hi} / ${m.lo} ${m.hi}`);
        assert.ok(solid.lo[c] - m.lo[c] < 0.081 && m.hi[c] - solid.hi[c] < 0.081, `${m.name} too small: ${solid.lo} ${solid.hi} / ${m.lo} ${m.hi}`);
      }
      assert.equal(!!a.glass?.[k].length, m.materials.includes("vault_glass"), m.name + " glass");
      if (a.glass) assert.ok(hits.some(h => h.name === m.name + ".collision_glass"));
    }
  }
});

test("vault: collision boxes match the engine's walls, and doorways and windows are clear", () => {
  const whole = [0.5 - THICK, -0.5, 0, 0.5, 0.5, HIGH];
  for (const name of ["standard", "double", "grid_left", "grid_right", "junction_box", "technical_panel", "ventilation"]) assert.deepEqual(info.assets["vault_wall_" + name].collision, [[whole]]);
  const inside = (name, y, z) => info.assets[name].collision.some((boxes, k) => boxes.some(b => { const v = y - info.assets[name].cells[k][1]; return v > b[1] && v < b[4] && z > b[2] && z < b[5]; }));
  for (const name of ["vault_wall_door_sluice", "vault_wall_door_lifting"]) {
    for (const y of [-0.15, 0.4, 0.6, 1.15]) { assert.ok(!inside(name, y, 0.1) && !inside(name, y, LINTEL - 0.01)); assert.ok(inside(name, y, LINTEL + 0.05)); }
    for (const y of [-0.4, 1.4]) assert.ok(inside(name, y, 1));
  }
  for (const [name, n] of [["vault_window_2", 2], ["vault_window_3", 3], ["vault_window_5", 5]]) for (let y = 0.25; y < n - 1.2; y += 0.2) {
    assert.ok(inside(name, y, SILL - 0.05) && inside(name, y, WINDOW_TOP + 0.05) && !inside(name, y, 1.4), name + " " + y);
  }
});

// ---------------------------------------------------------------- rock

const CAVES = new URL("../assets/caves/", import.meta.url), caves = JSON.parse(readFileSync(new URL("caves.json", CAVES)));
const corners = points => [...new Set(points.map(p => p.map(v => Math.round(v * 1000) / 1000 + 0).join(" ")))].sort();

test("caves: solid rock is underground.solid of johnson_prompt_demo.blend, corner for corner", () => {
  const demo = [];
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [0, 2]) demo.push([x, y, z]);
  assert.equal(Object.keys(caves.assets).length, 4);
  for (const [name, a] of Object.entries(caves.assets)) {
    const [m] = meshes(a.file, false, CAVES), [hit] = meshes(a.file, true, CAVES);
    assert.deepEqual(corners(m.points), corners(demo), name); assert.deepEqual(corners(hit.points), corners(demo), name);
    assert.deepEqual(m.materials, ["caves"]);
    assert.deepEqual(a.collision, [[[-0.5, -0.5, 0, 0.5, 0.5, 2]]]);
  }
  for (const file of Object.values(caves.textures)) assert.deepEqual(webp(readFileSync(new URL(file, CAVES))), [2048, 2048], file);
});

test("vault: walls with rock are underground.solid_with_wall: 0.2 m of wall, and rock to the far side of the cell", () => {
  const rocky = Object.keys(all).filter(name => name.endsWith("_rock"));
  assert.equal(rocky.length, 12);
  assert.equal(info.materials.caves.set, "../caves/caves.json");
  // The demo's rock has its wall to the south; here it is to the east
  const demo = [];
  for (const x of [-0.5, 0.3]) for (const y of [-0.5, 0.5]) for (const z of [0, 2]) demo.push([x, y, z]);
  for (const name of rocky) {
    const [m] = all[name], [plain] = all[name.replace("_rock", "")];
    assert.deepEqual([...m.materials].sort(), ["caves", "vault"], name);
    const wall = m.of.vault, rock = m.of.caves;
    if (!name.includes("angle")) {
      assert.deepEqual(corners(rock), corners(demo), name);
      assert.ok(wall.every(p => p[0] >= 0.5 - THICK - 1e-4), name);
    }
    // The wall is the same wall, and the two of them fill the cell
    const kept = new Set(corners(plain.points)); assert.ok(corners(wall).every(p => kept.has(p)), name);
    for (const c of [0, 1]) near(m.lo[c], -0.5, name);
    near(m.hi[2], HIGH, name);
    const boxes = info.assets[name].collision[0], area = boxes.reduce((sum, b) => sum + (b[3] - b[0]) * (b[4] - b[1]), 0);
    near(area, name.includes("short") ? 1 - THICK * THICK : 1, name + " fills its cell");
  }
  // A post fits beside either short wall
  near(all.vault_wall_short[0].hi[1], 0.3, "short"); near(all.vault_wall_short_left[0].lo[1], -0.3, "short left");
});
