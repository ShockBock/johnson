import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeTown } from "../game/town.js";
import { WALL } from "../engine/world.js";
import { readGlb, cutEnd } from "../engine/tiles.js";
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
        near.push([Math.floor(x), Math.floor(y)]);
        for (let [x0, y0, z0, x1, y1, z1] of a.collision[k]) {
          if (t.short) t.turns === 2 ? y1 = Math.min(y1, 0.3) : y0 = Math.max(y0, -0.3);
          if (y1 <= y0) continue;
          const X = [c * x0 - s * y0, c * x1 - s * y1], Y = [s * x0 + c * y0, s * x1 + c * y1], box = [x + Math.min(...X), y + Math.min(...Y), z0, x + Math.max(...X), y + Math.max(...Y), z1];
          for (let q = Math.floor(box[1]); q <= Math.floor(box[4]); q++) for (let p = Math.floor(box[0]); p <= Math.floor(box[3]); p++) drawn[world.cell(p, q)].push(box);
        }
      });
    }
    let walls = 0;
    const within = (b, x, y, z) => x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5];
    for (let n = 0; n < 40000; n++) {
      const [ci, cj] = R.pick(near), x = ci - 0.3 + R() * 1.6, y = cj - 0.3 + R() * 1.6, z = 0.02 + R() * 1.96, c = world.cell(Math.floor(x), Math.floor(y));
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
  const spare = Object.keys(assets).filter(n => !used.has(n) && !n.startsWith("red_brick_upper_")).sort();   // towns have no upper storeys yet
  // Those need rooms or gateways of their own, or lie between tiles that are cut to fit
  assert.deepEqual(spare, ["goth_conc_gate", "goth_conc_inner_corner", "goth_conc_inner_short", "goth_conc_inner_short_left", "goth_conc_wall_curve", "goth_conc_wall_curve_in"]);
});

test("town walls: lower walls stay as they are, and a town is the same each time", () => {
  assert.deepEqual(makeTown(3).tiles, towns[2].tiles);
  for (const { world } of towns.slice(0, 5)) for (const b of world.boxes) if (b.wall && !b.crate && !b.prop) assert.ok(b.tall || b.z1 <= WALL.chest);
});

test("tiles: a wall cut short for a post keeps its shape and its picture", () => {
  const [{ data }] = glb("red_brick_wall");
  for (const right of [false, true]) {
    const cut = cutEnd(data, right), side = d => { let a = 0; for (let k = 0; k < d.length; k += 36) { const [p, q, r] = [0, 12, 24].map(c => d.subarray(k + c, k + c + 3)); if (d[k + 3] > 0.9 && p[0] > 0.45) a += Math.abs((q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1])) / 2; } return a; };
    for (let k = 0; k < cut.length; k += 12) assert.ok(right ? cut[k + 1] <= 0.3 + 1e-6 : cut[k + 1] >= -0.3 - 1e-6);
    assert.ok(Math.abs(side(cut) / side(data) - 0.8) < 0.02, `${side(cut)} of ${side(data)}`);
  }
});
