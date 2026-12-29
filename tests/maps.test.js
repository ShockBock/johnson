import test from "node:test";
import assert from "node:assert/strict";
import { makeTown } from "../game/town.js";
import { makeVault } from "../game/vault.js";
import { toMap, toPlace, readMap, writeMap, newMap, tilesOf, layOf } from "../game/maps.js";
import { ASSETS, CATALOG } from "../game/assets.js";
import { STOREY } from "../engine/world.js";
import { KIND } from "../engine/renderer.js";
import { findPath } from "../engine/nav.js";
import { rng } from "../engine/math.js";
import { WALL } from "../engine/walls.js";
import { policeMap } from "../game/police.js";
import { checkMap } from "../mod_tools/map_editor/mapcheck.js";

const n3 = v => (Math.round(v * 1e3) / 1e3 || 0).toString(), box = b => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1].map(n3).join(" ") + " " + [b.storey ?? 0, !!b.tall, !!b.crate, !!b.post, !!b.step, !!b.rail, !!b.door, b.color ?? "", !!b.glow, b.part ?? "", b.part && b.tall ? b.look ?? "" : "", !!b.tiled];
const tile = t => [t.name, n3(t.x), n3(t.y), n3(t.z ?? 0), t.turns, t.kind, t.tint ?? [1, 1, 1], t.storey ?? 0].join(" ");
const same = (a, b, what) => { const x = [...a].sort(), y = [...b].sort(), i = x.findIndex((v, k) => v !== y[k]); assert.ok(i < 0 && x.length === y.length, `${what}: ${x.length} and ${y.length}, ${x[i]} | ${y[i]}`); };
const again = map => readMap("x", JSON.parse(writeMap(map)));

for (const [kind, make, seeds] of [["urban", makeTown, [1, 2, 3, 4, 5, 6]], ["vault", makeVault, [1, 2, 3, 4, 5, 6, 7, 8]]]) for (const seed of seeds) test(`maps: ${kind} ${seed} is the same place after it has been saved as a map and loaded`, () => {
  const a = make(seed), { map, lost } = again(toMap(a, kind)), b = toPlace(map), [v, w] = [a.world, b.world], R = rng(seed);
  assert.equal(lost, 0);
  same(v.boxes.map(box), w.boxes.map(box), "boxes");
  same(v.slabs.map(box), w.slabs.map(box), "floors");
  same(a.tiles.map(tile), b.tiles.map(tile), "tiles");
  const flat = p => [...(p.floors ?? []).map(f => [f.name, f.i, f.j, ...Array(4).fill(f.storey * STOREY)].join()), ...(p.ground ?? []).map(g => [g.name, g.i, g.j, ...(g.heights ?? [g.z]).map(n3)].join())];
  same(flat(a), flat(b), "ground and floors");
  assert.deepEqual(b.people.map(p => [p.kind, p.x, p.y, p.z]), a.people.map(p => [p.kind, p.x, p.y, p.z ?? 0]));
  assert.ok(Math.hypot(a.spawn[0] - b.spawn[0], a.spawn[1] - b.spawn[1]) < 1e-3);
  assert.deepEqual(w.doors.map(d => [d.dir, d.i, d.j, d.name, d.leaves].join()).sort(), v.doors.map(d => [d.dir, d.i, d.j, d.name, d.leaves].join()).sort());
  for (const s of v.storeys) for (let j = 0; j < v.h; j++) for (let i = 0; i < v.w; i++) for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) if ((p || q) && s.empty(i, j)) assert.equal(w.next(s.storey, i, j, p, q), v.next(s.storey, i, j, p, q), `${s.storey} ${i} ${j} ${p} ${q}`);
  for (let k = 0; k < 4000; k++) { const x = R() * v.w, y = R() * v.h, z = R() * 5; assert.ok(Math.abs(v.floor(x, y, z) - w.floor(x, y, z)) < 1e-9, `height at ${x} ${y}`); }
  assert.equal(tilesOf(map), kind);
});

const at = (t, x, y, z = 0, r = 0, more) => ({ t, x: x + 0.5, y: y + 0.5, z, r, ...more }), floor = (x0, y0, x1, y1, z, t = "cement_floor_1") => { const out = []; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) out.push(at(t, i, j, z)); return out; };
const place = (objects, kind = "urban") => toPlace({ ...newMap(kind, 16, 16), objects: [at("start", 8, 8), ...objects] });
const way = (world, from, to) => { const p = findPath(world, from, to).at(-1); return Math.hypot(p[0] - to[0], p[1] - to[1]) < 0.6; };

test("maps: an empty one can be walked on, and a vault only where it has a floor", () => {
  const town = toPlace(newMap("urban", 20, 12));
  assert.ok(way(town.world, [1.5, 1.5, 0], [18.5, 10.5, 0]));
  assert.throws(() => toPlace(newMap("vault", 20, 20)), /nowhere to stand/);
  const { world, spawn } = place(floor(2, 2, 6, 6, 0, "vault_floor"), "vault");
  assert.deepEqual(spawn, [5.5, 5.5]);
  assert.ok(way(world, [2.5, 2.5, 0], [5.5, 5.5, 0]) && !way(world, [2.5, 2.5, 0], [8.5, 8.5, 0]));
});

test("maps: walls bar the way whichever way they are turned, and doorways don't", () => {
  for (const wall of ["concrete_wall", "block_wall_10", "low_walls_fence_2", "vault_wall_standard", "brick_window", "police_station_wall_1", "police_station_window", "police_station_wall_2_tall"]) for (let r = 0; r < 4; r++) {
    const line = Array.from({ length: 16 }, (_, k) => r & 1 ? at(wall, k, 5, 0, r) : at(wall, 5, k, 0, r)), [from, to] = r & 1 ? [[8.5, 2.5, 0], [8.5, 12.5, 0]] : [[2.5, 8.5, 0], [12.5, 8.5, 0]];
    const { world } = place(line);
    assert.ok(!way(world, from, to), `${wall} ${r}`);
    assert.equal(world.sees([from[0], from[1], 0.6], [to[0], to[1], 0.6]), false);
    line[8] = at("inner_doorway", ...(r & 1 ? [8, 5] : [5, 8]), 0, r);
    assert.ok(way(place(line).world, from, to), `doorway ${wall} ${r}`);
  }
});

test("maps: walls of the police station stand where their pieces do, with columns at corners and doorways", () => {
  const p = (n, x, y, r) => at("police_station_" + n, x, y, 0, r & 3), T = [[1, 0], [0, 1], [-1, 0], [0, -1]], size = b => [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0].map(v => Math.round(v * 100) / 100).sort().join();
  for (let r = 0; r < 4; r++) {
    const own = b => b.x0 >= 5 && b.x1 <= 6 && b.y0 >= 5 && b.y1 <= 6, [a, b] = T[r], [c, d] = T[(r + 1) % 4], boxes = list => { const { world } = place(list); return [world.boxes.filter(own).map(size).sort(), world]; };
    const [corner, w] = boxes([p("column", 5, 5, r), p("wall_1", 5 + a, 5 + b, r + 1), p("wall_1", 5 + c, 5 + d, r)]);
    assert.deepEqual(corner, ["0.2,0.2,1.9"]); assert.equal(w.props.length, 0, "made by the walls");
    assert.deepEqual(boxes([p("corner_tall", 5, 5, r)])[0], ["0.2,0.2,2", "0.2,0.8,2", "0.2,0.8,2"]);
    assert.deepEqual(boxes([p("window", 5, 5, r)])[0], ["0.1,0.2,1", "0.2,0.2,0.8", "0.2,0.2,0.8", "0.2,1,1"]);
    // A doorway: a lintel between two short walls with columns. The way through is clear, and the columns are solid
    const { world, tiles } = place([p("lintel", 5, 5, r), p("wall_short", 5 - c, 5 - d, r), p("column", 5 - c, 5 - d, r), p("wall_short_left", 5 + c, 5 + d, r), p("column", 5 + c, 5 + d, r + 3)]);
    assert.ok(way(world, [5.5 - 2 * a, 5.5 - 2 * b, 0], [5.5 + 2 * a, 5.5 + 2 * b, 0])); assert.ok(world.open(5, 5, a, b)); assert.ok(!world.open(5 + c, 5 + d, a, b) && !world.open(5 - c, 5 - d, a, b));
    assert.equal(world.props.length, 2); assert.equal(new Set(tiles.map(t => t.kind)).size, 1, "all make way for the view together");
  }
  const rock = place([p("wall_1_rock", 5, 5, 0), p("corner_rock", 5, 8, 0)]).world;
  assert.ok(rock.solid[rock.cell(5, 5)] && rock.solid[rock.cell(5, 8)]);
});

test("police station: whole, all of it within reach, and the same each time", () => {
  for (let s = 1; s <= 30; s++) {
    const map = policeMap(s), { world } = toPlace(map), names = map.objects.map(o => o.t), count = t => names.filter(n => n === t).length;
    assert.deepEqual(checkMap(map), [], `seed ${s}`); assert.equal(tilesOf(map), "all");
    const seen = world.flood(...map.objects.filter(o => o.t === "start").flatMap(o => [Math.floor(o.x), Math.floor(o.y)]));
    for (const o of map.objects) if (ASSETS[o.t].indoor && world.empty(Math.floor(o.x), Math.floor(o.y))) assert.ok(seen[world.cell(Math.floor(o.x), Math.floor(o.y))], `seed ${s}: ${o.x} ${o.y}`);
    assert.equal(count("police_station_column"), 4 + 2 * count("police_station_lintel")); assert.ok(count("police_station_window") >= 4); assert.equal(count("thing_cot"), 3);
    assert.ok(names.filter(n => n.startsWith("police_")).every(n => ASSETS[n].tall === WALL.full));
    assert.deepEqual(policeMap(s), map); assert.deepEqual(again(map).map.objects, map.objects);
  }
});

test("maps: fences stand on their own cell however they are turned, and posts make corners and gates", () => {
  const f = (n, x, y, r) => at("low_walls_fence_" + n, x, y, 0, r & 3), T = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (let r = 0; r < 4; r++) {
    const own = b => b.x0 >= 5 && b.x1 <= 6 && b.y0 >= 5 && b.y1 <= 6, size = b => [b.x1 - b.x0, b.y1 - b.y0].map(v => Math.round(v * 100) / 100).sort().join(), [a, b] = T[r], [c, d] = T[(r + 1) % 4];
    // Round an outward corner: the post stands on the cell between the two
    const { world } = place([f("post", 5, 5, r), f("brace_right", 5 + a, 5 + b, r + 1), f("brace_right", 5 + c, 5 + d, r)]), [post, ...more] = world.boxes.filter(b => own(b));
    assert.equal(size(post), "0.2,0.2"); assert.equal(more.length, 0); assert.equal(world.props.length, 0, "made by the walls");
    // An inward one: two short pieces and a post on one cell
    const inner = place([f("post", 5, 5, r), f("short_left", 5, 5, r), f("short_right", 5, 5, r + 1)]).world;
    assert.deepEqual(inner.boxes.filter(own).map(size).sort(), ["0.2,0.2", "0.2,0.8", "0.2,0.8"]); assert.equal(inner.props.length, 0);
    // Beside a gate the post is solid by itself, and the way through stays open
    for (const [n, q] of [["short_left", r], ["short_right", r + 3]]) {
      const { world: gate, tiles } = place([f("post", 5, 5, q), f(n, 5, 5, r)]), list = gate.boxes.filter(own);
      assert.deepEqual(list.map(size).sort(), ["0.2,0.2", "0.2,0.8"]); assert.ok(list.every(b => b.z1 === 1)); assert.equal(gate.props.length, 1); assert.equal(tiles[0].kind, tiles[1].kind, "both make way for the view together");
      assert.ok(Math.min(...list.map(b => Math.hypot(b.x0 + b.x1 - 11, b.y0 + b.y1 - 11))) > 0.5);
    }
  }
});

test("maps: upper floors with stairs can be reached, and what stands at other heights is solid", () => {
  const { world, floors, buildings } = place([...floor(3, 3, 11, 11, 20), at("stairs", 5, 5)]);
  assert.equal(floors.length, 64); assert.equal(buildings.length, 1);
  assert.ok(way(world, [2.5, 2.5, 0], [10.5, 10.5, STOREY]));
  assert.equal(world.floor(10.5, 10.5, 2), STOREY);
  const shelf = place(floor(3, 3, 6, 6, 8)).world, high = place(floor(3, 3, 6, 6, 33)).world;
  assert.ok(!way(shelf, [1.5, 4.5, 0], [4.5, 4.5, 0]), "a floor at 0.8 m is in the way");
  assert.ok(way(high, [1.5, 4.5, 0], [4.5, 4.5, 0]), "one at 3.3 m is overhead");
  assert.ok(!high.sees([4.5, 4.5, 1], [4.5, 4.5, 5]) && high.sees([8.5, 4.5, 1], [8.5, 4.5, 5]));
});

test("maps: every asset of the editor can stand anywhere, turned any way, at any height", () => {
  const items = CATALOG.flatMap(c => c.parts.flatMap(p => p.items));
  assert.deepEqual(Object.keys(ASSETS).filter(n => !items.some(i => i.make.t === n)), []);
  for (const kind of ["urban", "vault"]) for (const { make } of items) for (const [x, y, z, r] of [[5, 5, 0, 0], [5, 5, 0, 1], [5, 5, 0, 2], [5, 5, 0, 3], [0, 0, 0, 2], [15, 15, 0, 3], [15, 15, 20, 1], [4, 4, 7, 2], [4, 4, -20, 0], [4, 4, -1, 0], [9, 9, 120, 3]]) {
    if (ASSETS[make.t].ground && z && z !== -1) { assert.equal(again({ ...newMap(kind, 16, 16), objects: [at(make.t, 5, 5, z)] }).lost, 1, "ground lies at 0 or a step lower"); continue; }
    const map = { ...newMap(kind, 16, 16), objects: [...floor(0, 0, 16, 16, 0, "vault_floor"), at("start", 8, 8), { ...make, x: x + 0.5, y: y + 0.5, z, r }] }, { map: read, lost } = again(map);
    assert.equal(lost, 0); assert.deepEqual(read.objects, map.objects);
    const { world, tiles } = toPlace(read);
    for (const b of world.boxes) assert.ok([b.x0, b.y0, b.z0, b.x1, b.y1, b.z1].every(Number.isFinite), make.t);
    for (const t of tiles) assert.ok(Object.values(KIND).includes(t.kind), make.t);
  }
});

test("maps: damaged files are refused, and unknown assets left out", () => {
  const good = JSON.parse(writeMap(newMap("urban", 10, 10)));
  for (const bad of [null, [], {}, { ...good, format: "x" }, { ...good, version: 99 }, { ...good, kind: "moon" }, { ...good, width: 1e9 }, { ...good, height: 5.5 }, { ...good, objects: 3 }]) assert.throws(() => readMap("x", bad));
  const { map, lost } = readMap("x", { ...good, objects: [...good.objects, ["no_such_tile", 1.5, 1.5, 0, 0], ["constructor", 1.5, 1.5, 0, 0], ["road_02", 99, 1, 0, 0], ["road_02", 1.5, 1.5, 0.5, 0], 7, ["road_02", 1.5, 1.5, -1, 0, { h: "12", b: "no", x: 1, door: "constructor" }]] });
  assert.equal(lost, 5); assert.deepEqual(map.objects.at(-1), { t: "road_02", x: 1.5, y: 1.5, z: -1, r: 0 });
});

test("maps: walls get caps outdoors, none under a floor or between rooms", () => {
  const caps = objects => place(objects).world.boxes.filter(b => b.part === "cap").length;
  const wall = at("concrete_wall", 5, 5, 0, 3);   // on the south side of cell 5, 5
  assert.equal(caps([wall]), 1); assert.equal(caps([wall, at("floor", 5, 5)]), 1);
  assert.equal(caps([wall, at("floor", 5, 5), at("floor", 5, 4)]), 0, "between rooms");
  assert.equal(caps([wall, at("floor", 5, 5, 20)]), 0, "under a floor");
  assert.equal(caps([wall, at("floor", 5, 4, 20)]), 1, "beside one");
  assert.equal(caps([at("vault_wall_standard", 5, 5, 0, 3)]), 0);
});

test("maps: where ground is lowered, all around it bends down, tiles or none, but for curbs", () => {
  const { world } = place([at("desert_1000", 5, 5, -1), at("curb", 6, 5), at("road_02", 5, 6), at("floor", 4, 5)]), tops = (i, j) => world.tops(i, j).map(v => v || 0).join();
  assert.equal(tops(5, 5), "-1,-1,-1,-1"); assert.equal(tops(6, 5), "0,0,0,0"); assert.equal(tops(4, 5), "0,0,0,0");
  assert.equal(tops(5, 6), "0,0,-1,-1"); assert.equal(tops(5, 4), "-1,-1,0,0"); assert.equal(tops(6, 6), "0,0,-1,0"); assert.equal(tops(7, 7), "0,0,0,0");
  assert.equal(world.slabs.find(s => s.i === 6 && s.j === 5).z0, -0.2);
  assert.ok(way(world, [2.5, 5.5, 0], [8.5, 5.5, 0]) && way(world, [5.5, 2.5, 0], [5.5, 8.5, 0]), "nobody is stopped by it");
  // The editor sees the same
  const map = toMap(makeTown(2), "urban"), lay = layOf(map), w = toPlace(map).world;
  for (let j = 0; j < w.h; j++) for (let i = 0; i < w.w; i++) assert.equal(String(lay.tops(i, j).map(v => v || 0)), String(w.tops(i, j).map(v => v || 0)));
});
