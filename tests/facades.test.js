import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeTown } from "../game/town.js";
import { WALL, STOREY } from "../engine/world.js";
import { readGlb, cutEnd, cutCorner } from "../engine/tiles.js";
import { rng } from "../engine/math.js";

const read = f => readFileSync(new URL("../assets/" + f, import.meta.url));
const assets = Object.assign({}, ...["goth_conc", "red_brick"].map(k => JSON.parse(read(`${k}/${k}.json`)).assets));
const glb = name => { const b = read(`${name.startsWith("red") ? "red_brick" : "goth_conc"}/${name}.glb`); return readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const towns = Array.from({ length: 30 }, (_, k) => makeTown(k + 1));

test("town walls: what is drawn is what is solid", () => {
  const spin = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (const [seed, { world, tiles, room }] of towns.entries()) {
    const drawn = Array.from({ length: world.w * world.h }, () => []), R = rng(3), near = [];
    for (const t of tiles) {
      const a = assets[t.name], [c, s] = spin[t.turns];
      assert.ok(a, t.name);
      a.cells.forEach(([out, along], k) => {
        const x = t.x + c * out - s * along, y = t.y + s * out + c * along;
        near.push([Math.floor(x), Math.floor(y), t.z]);
        for (let [x0, y0, z0, x1, y1, z1] of a.collision[k]) {
          if (t.short) t.turns === 2 ? y1 = Math.min(y1, 0.3) : y0 = Math.max(y0, -0.3);
          if (y1 <= y0) continue;
          if (t.pillar && x1 <= 0.5 && y1 <= 0.5) continue;   // without its walls
          const X = [c * x0 - s * y0, c * x1 - s * y1], Y = [s * x0 + c * y0, s * x1 + c * y1], box = [x + Math.min(...X), y + Math.min(...Y), t.z + z0, x + Math.max(...X), y + Math.max(...Y), t.z + z1];
          for (let q = Math.floor(box[1]); q <= Math.floor(box[4]); q++) for (let p = Math.floor(box[0]); p <= Math.floor(box[3]); p++) drawn[world.cell(p, q)].push(box);
        }
      });
    }
    // Where an ornament would leave people no room to walk past it is solid only as far as there is room
    const pillars = tiles.filter(t => t.pillar || t.name.startsWith("goth_conc_corner_")), tight = (x, y) => pillars.some(t => {
      const [c, s] = spin[t.turns], dx = x - t.x, dy = y - t.y, u = c * dx + s * dy, v = c * dy - s * dx, east = c - s > 0, north = s + c > 0, deep = u > 0.1 && u < 0.3 && v > 0.1 && v < 0.3;
      return u > 0.05 && v > 0.05 && u < 0.8 && v < 0.8 && (deep || (east && dx > 0.56) || (north && dy > 0.56));
    });
    let walls = 0;
    const within = (b, x, y, z) => x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5];
    for (let n = 0; n < 40000; n++) {
      const [ci, cj, foot] = R.pick(near), x = ci - 0.3 + R() * 1.6, y = cj - 0.3 + R() * 1.6, z = foot + 0.02 + R() * 1.96, c = world.cell(Math.floor(x), Math.floor(y));
      if (tight(x, y)) continue;
      const mine = world.lookup[c].filter(b => b.tall || b.prop).some(b => within([b.x0, b.y0, b.z0, b.x1, b.y1, b.z1], x, y, z)), seen = drawn[c].some(b => within(b, x, y, z));
      assert.equal(mine, seen, `town ${seed + 1}: ${x} ${y} ${z}`);
      walls += mine;
    }
    assert.ok(walls > 3000);
  }
});

test("town walls: concrete, brick and all kinds of plaster are used", () => {
  const used = new Set();
  for (const { tiles } of towns) for (const t of tiles) used.add(t.name);
  const spare = Object.keys(assets).filter(n => !used.has(n)).sort();
  for (const { tiles } of towns) for (const t of tiles) if (t.name.startsWith("red_brick_")) assert.equal(t.name.startsWith("red_brick_upper_"), t.storey > 0, t.name + " on storey " + t.storey);
  // Those need rooms or gateways of their own, or lie between tiles that are cut to fit. No door upstairs leads outdoors, and all corners of concrete have an ornament
  assert.deepEqual(spare, ["goth_conc_corner", "goth_conc_gate", "goth_conc_inner_corner", "goth_conc_inner_short", "goth_conc_inner_short_left", "goth_conc_wall_curve", "goth_conc_wall_curve_in", "red_brick_upper_doorway"]);
});

test("town walls: a concrete building has the same ornament on every corner of every storey, and brick has none", () => {
  const kinds = new Set();
  for (const { world, tiles, buildings, rooms } of towns) {
    const at = new Map(), key = (x, y, k) => Math.round(x * 100) + "," + Math.round(y * 100) + "," + k;
    let ornate = 0;
    for (const t of tiles) if (t.name.includes("corner")) { at.set(key(t.x, t.y, t.storey), t); ornate += t.name.startsWith("goth_conc_corner_"); }
    for (const b of buildings) {
      const names = new Set();
      for (const [k, [first, last]] of [[b.first, b.last], ...b.upper].entries()) {
        const mine = (i, j) => { const r = world.inside(i, j) ? rooms[k][world.cell(i, j)] : 0; return r >= first && r <= last; };
        let n = 0;
        for (let j = b.y0; j <= b.y1; j++) for (let i = b.x0; i <= b.x1; i++) {
          const inner = [[-1, -1], [0, -1], [-1, 0], [0, 0]].filter(([p, q]) => mine(i + p, j + q));
          if (inner.length !== 1) continue;
          const x = inner[0][0] ? 1 : -1, y = inner[0][1] ? 1 : -1, t = at.get(key(i + (x > 0 ? 0.2 : 0) - x / 2, j + (y > 0 ? 0.2 : 0) - y / 2, k));   // its outer corner is that of the walls
          const name = t?.name.startsWith("goth_conc_corner_") ? t.name : "";
          if (name) { ornate--; assert.equal(t.turns, x > 0 ? (y > 0 ? 0 : 3) : y > 0 ? 1 : 2); assert.equal(world.storeys[k].post(i, j).height, WALL.full); }
          names.add(name); n++;
        }
        assert.ok(n >= 4, "corners");
      }
      assert.equal(names.size, 1, [...names].join()); kinds.add([...names][0]);
    }
    assert.equal(ornate, 0, "ornaments anywhere else");
  }
  assert.equal(kinds.size, 12);   // eleven, and none
});

test("tiles: an ornament cut from its corner keeps all that sticks out, and none of the walls beside it", () => {
  for (const name of Object.keys(assets).filter(n => n.startsWith("goth_conc_corner_"))) {
    const deep = name.endsWith("pier") ? 0.38 : 0.2, most = d => { const m = [-9, -9, -9]; for (let k = 0; k < d.length; k += 12) for (const a of [0, 1, 2]) m[a] = Math.max(m[a], d[k + a]); return m; };
    for (const { data } of glb(name)) {
      const cut = cutCorner(data, deep);
      assert.ok(cut.length > 36 * 100); assert.deepEqual(most(cut), most(data), name);
      for (let k = 0; k < cut.length; k += 12) assert.ok(cut[k] > 0.5 || cut[k + 1] > 0.5 || Math.min(cut[k], cut[k + 1]) >= 0.5 - deep - 1e-6, name);
    }
  }
});

test("town walls: lower walls stay as they are, and a town is the same each time", () => {
  assert.deepEqual(makeTown(3).tiles, towns[2].tiles);
  for (const { world } of towns.slice(0, 5)) for (const b of world.boxes) if (b.wall && !b.crate && !b.prop) assert.ok(b.tall || b.z1 - b.storey * STOREY <= WALL.chest);
});

test("tiles: a wall cut short for a post keeps its shape and its picture", () => {
  const [{ data }] = glb("red_brick_wall");
  for (const right of [false, true]) {
    const cut = cutEnd(data, right), side = d => { let a = 0; for (let k = 0; k < d.length; k += 36) { const [p, q, r] = [0, 12, 24].map(c => d.subarray(k + c, k + c + 3)); if (d[k + 3] > 0.9 && p[0] > 0.45) a += Math.abs((q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1])) / 2; } return a; };
    for (let k = 0; k < cut.length; k += 12) assert.ok(right ? cut[k + 1] <= 0.3 + 1e-6 : cut[k + 1] >= -0.3 - 1e-6);
    assert.ok(Math.abs(side(cut) / side(data) - 0.8) < 0.02, `${side(cut)} of ${side(data)}`);
  }
});
