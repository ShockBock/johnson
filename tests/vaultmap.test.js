import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeVault } from "../game/vault.js";
import { slideDoors } from "../game/doors.js";
import { person } from "../game/people.js";
import { findPath } from "../engine/nav.js";
import { BODY } from "../engine/world.js";
import { rng } from "../engine/math.js";

const assets = Object.assign({}, ...["vault", "caves"].map(k => JSON.parse(readFileSync(new URL(`../assets/${k}/${k}.json`, import.meta.url))).assets));
const vaults = Array.from({ length: 60 }, (_, k) => makeVault(k + 1));

test("vault maps: every room is at least 6 wide, and every free cell can be walked to", () => {
  for (const [k, { world, spawn, areas, area }] of vaults.entries()) {
    for (const a of areas) for (const [x0, y0, x1, y1] of a.rects) assert.ok(x1 - x0 >= 6 && y1 - y0 >= 6, `${k + 1} ${a.kind}`);
    const seen = world.flood(...spawn.map(Math.floor));
    for (let c = 0; c < seen.length; c++) {
      assert.equal(!area[c], !!world.solid[c]);
      if (area[c] && !world.taken[c]) assert.ok(seen[c], `${k + 1}: cell ${c} of the ${areas[area[c] - 1].kind}`);
    }
  }
});

test("vault maps: the same seed gives the same vault, others differ", () => {
  assert.deepEqual(makeVault(5).tiles, vaults[4].tiles);
  assert.notDeepEqual(vaults[4].area, vaults[5].area);
});

test("vault maps: one elevator, quarters, a reactor behind an armored door, and nobody hostile", () => {
  for (const { world, areas, people } of vaults) {
    const count = kind => areas.filter(a => a.kind === kind).length;
    for (const kind of ["elevator", "airlock", "entrance", "guards", "clinic", "hall", "reactor", "lounge"]) assert.equal(count(kind), 1, kind);
    assert.ok(count("quarters") >= 8);
    assert.equal(world.doors.filter(d => d.name === "lifting").length, 1);
    assert.equal(world.doors.filter(d => d.name === "armored").length, 2);
    assert.ok(people.length >= 12);
    for (const p of people) {
      assert.ok(["dweller", "security"].includes(p.kind) && world.free(p.x, p.y));
      assert.notEqual(person(p.kind).side, "hostile");
    }
  }
});

test("vault maps: what is drawn is what is solid", () => {
  const spin = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (const { world, tiles, area } of vaults.slice(0, 6)) {
    const drawn = Array.from({ length: world.w * world.h }, () => []), R = rng(3);
    for (const t of tiles) {
      const a = assets[t.name], [c, s] = spin[t.turns & 3];
      assert.ok(a, t.name);
      if (t.name === "vault_floor" || t.name === "vault_button") continue;
      a.cells.forEach(([out, along], k) => {
        const x = t.x + c * out - s * along, y = t.y + s * out + c * along;
        for (const [x0, y0, z0, x1, y1, z1] of a.collision[k]) {
          const X = [c * x0 - s * y0, c * x1 - s * y1], Y = [s * x0 + c * y0, s * x1 + c * y1];
          drawn[world.cell(Math.floor(x), Math.floor(y))].push([x + Math.min(...X), y + Math.min(...Y), z0, x + Math.max(...X), y + Math.max(...Y), z1]);
        }
      });
    }
    let walls = 0;
    for (let n = 0; n < 60000; n++) {
      const x = 23 + R() * (world.w - 46), y = 23 + R() * (world.h - 46), z = 0.05 + R() * 1.9, i = Math.floor(x), j = Math.floor(y);
      if ([-1, 0, 1].every(a => [-1, 0, 1].every(b => !area[world.cell(i + a, j + b)]))) continue;   // deep in the rock
      if ([...world.lookup[world.cell(i, j)]].some(b => b.color || b.door || b.z1 === 1.16)) continue;   // furniture, door leaves, buttons
      const mine = world.lookup[world.cell(i, j)].some(b => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && z > b.z0 && z < b.z1);
      const seen = drawn[world.cell(i, j)].some(b => x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5]);
      assert.equal(mine, seen, `${x} ${y} ${z}`);
      walls += mine;
    }
    assert.ok(walls > 1000);
  }
});

test("vault maps: ways lead through the doorways from the entrance to every room", () => {
  for (const { world, spawn, areas } of vaults.slice(0, 12)) for (const a of areas) {
    const [x0, y0, x1, y1] = a.rects[0], cells = [];
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) if (world.empty(i, j) && world.free(i + 0.5, j + 0.5)) cells.push([i + 0.5, j + 0.5]);
    const to = cells[Math.floor(cells.length / 2)], path = findPath(world, spawn, to);
    assert.ok(Math.hypot(path.at(-1)[0] - to[0], path.at(-1)[1] - to[1]) < 0.01, a.kind);
    for (let k = 1; k < path.length; k++) for (let t = 0; t <= 1; t += 0.05) {
      const p = [0, 1].map(c => path[k - 1][c] + (path[k][c] - path[k - 1][c]) * t);
      assert.ok(world.free(...p, BODY - 0.02), `${a.kind}: ${p}`);
    }
  }
});

test("vault doors: they stop shots and sight until open, never people", () => {
  const { world } = vaults[0], d = world.doors[0], v = d.dir === "v", x = d.i + (v ? 0.1 : 1), y = d.j + (v ? 1 : 0.1);
  const [a, b] = v ? [[x - 0.6, y, 1.2], [x + 0.6, y, 1.2]] : [[x, y - 0.6, 1.2], [x, y + 0.6, 1.2]];
  assert.ok(!world.sees(a, b) && world.clear(a, b));
  d.open = 1;
  assert.ok(world.sees(a, b));
  d.open = 0;
});

test("vault doors: open for those going through, not past, and are heard once each way", () => {
  const door = { dir: "h", i: 4, j: 5, open: 0, name: "sluice" }, heard = [], run = (body, s) => { for (let t = 0; t < s; t += 0.05) slideDoors([door], [body], 0.05, name => heard.push(name)); };
  run({ pos: [2, 4], path: [[9, 4]], up: true }, 1);                    // along the wall
  run({ pos: [5, 1], path: [[5, 9]], up: true }, 1);                    // on the way, but far off
  assert.deepEqual([door.open, heard], [0, []]);
  run({ pos: [5, 3.5], path: [[5, 4.5], [5, 9]], up: true }, 1);
  assert.deepEqual([door.open, heard], [1, ["sodoorsa"]]);
  run({ pos: [5.2, 5.2], path: [], up: false }, 2);                     // someone lies in it
  assert.equal(door.open, 1);
  run({ pos: [5, 9], path: [], up: true }, 2);
  assert.deepEqual([door.open, heard], [0, ["sodoorsa", "scdoorsa"]]);
});
