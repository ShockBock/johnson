import test from "node:test";
import assert from "node:assert/strict";
import { newMap, toPlace, toMap, readMap, writeMap, edgesOf, LEVEL } from "../game/maps.js";
import { build, pave, change, move, erase, breakApart, pack, unpack, canLift, wallLine, wallRoom, area, nextId, placeOf } from "../mod_tools/map_editor/mapedit.js";
import { makeBuilding } from "../game/building.js";
import { joinEnds } from "../game/roads.js";
import { checkMap } from "../mod_tools/map_editor/mapcheck.js";
import { makeTown } from "../game/town.js";
import { makeVault } from "../game/vault.js";
import { ASSETS } from "../game/assets.js";
import { findPath } from "../engine/nav.js";
import { rng } from "../engine/math.js";

const blank = (n = 60, kind = "urban") => ({ ...newMap(kind, n, n), objects: [{ t: "start", x: 2.5, y: 2.5, z: 0, r: 0 }] });
const on = (map, { objects = map.objects, plans = map.plans }) => ({ ...map, objects, plans }), house = more => ({ id: 1, type: "building", x: 20, y: 20, z: 0, w: 14, h: 12, storeys: 1, style: "brick", ruined: false, seed: 3, ...more });
const road = (id, dir, x, y, len, w = 7, worn = false) => ({ id, type: "road", dir, x, y, len, w, worn }), tileAt = (map, x, y) => map.objects.filter(o => ASSETS[o.t].role === "floor" && Math.abs(o.z) <= 1 && Math.floor(o.x) === x && Math.floor(o.y) === y).sort((a, b) => b.z - a.z);
const sound = map => { const keys = map.objects.flatMap(placeOf); assert.equal(keys.length, new Set(keys).size, "two in one place"); assert.deepEqual(readMap("x", JSON.parse(writeMap(map))).map, { ...map, name: "x" }); };

test("buildings: any size, height and style, and every storey can be reached from the street", () => {
  for (const [w, h, storeys] of [[6, 6, 1], [6, 6, 2], [8, 20, 2], [14, 12, 3], [30, 25, 4], [16, 16, 6]]) for (const style of ["concrete", "brick"]) for (const ruined of [false, true]) {
    const map = on(blank(), build(blank(), house({ w, h, storeys, style, ruined })));
    const got = map.plans[0].storeys;
    assert.ok(got >= Math.min(storeys, 2), `${w} x ${h}: ${got} of ${storeys} storeys`);
    sound(map);
    const { world } = toPlace(map), seen = world.flood(2, 2), size = 60 * 60;
    assert.equal(world.storeys.length, got);
    for (let k = 0; k < got; k++) assert.ok(world.storeys[k].floored.some((f, c) => f && seen[k * size + c] && c % 60 > 20), `storey ${k} of ${w} x ${h}`);
    assert.ok(map.objects.some(o => o.t === style + "_wall") && !map.objects.some(o => o.t.startsWith(style === "brick" ? "concrete" : "brick")));
    assert.ok(ruined || !checkMap(map).length, checkMap(map).map(c => c.text).join());
  }
  assert.deepEqual(makeBuilding(house()), makeBuilding(house()));
});

test("buildings: a new one clears its ground, a changed one leaves what has been put in it", () => {
  let map = on(blank(), { objects: [...blank().objects, ...area({ t: "block_crate_10" }, [18, 18], [40, 40], 0), { t: "person_raider", x: 25.5, y: 25.5, z: 0, r: 0 }] });
  map = on(map, build(map, house()));
  const inside = o => o.x > 20 && o.x < 34 && o.y > 20 && o.y < 32, crates = () => map.objects.filter(o => o.t === "block_crate_10" && inside(o)).length;
  assert.equal(crates(), 0); assert.ok(map.objects.some(o => o.t === "person_raider"));
  map = on(map, change(map, { add: [{ t: "block_crate_10", x: 27.5, y: 26.5, z: 0, r: 0 }] }));
  map = on(map, build(map, { ...map.plans[0], w: 18, style: "concrete" }));
  assert.equal(crates(), 1); assert.ok(!map.objects.some(o => o.t.startsWith("brick"))); assert.equal(map.plans.length, 1);
});

test("roads: crossings, junctions, ends and close neighbours all find tiles that fit", () => {
  const R = rng(4);
  for (let n = 0; n < 60; n++) {
    let map = blank();
    for (let k = 1; k <= 1 + n % 6; k++) { const dir = R.pick(["x", "y"]), w = R.pick([4, 7]), len = R.int(4, 50); map = on(map, pave(map, joinEnds(road(k, dir, R.int(0, 55), R.int(0, 55), len, w, R.chance(0.5)), map))); }
    sound(map);
    const { world } = toPlace(map);
    for (const o of map.objects) if (o.g && ASSETS[o.t].set === "road" && tileAt(map, Math.floor(o.x), Math.floor(o.y))[0] === o) assert.ok(world.road[world.cell(Math.floor(o.x), Math.floor(o.y))]);
    for (const p of map.plans) for (let k = 0; k < p.len; k++) { const [i, j] = p.dir === "x" ? [p.x + k, p.y + 1] : [p.x + 1, p.y + k]; if (i < 60 && j < 60) assert.equal(tileAt(map, i, j)[0].t === "curb", false, "asphalt all along"); }
  }
});

test("roads: they meet across a sidewalk, and changing one leaves the rest of the ground as it was", () => {
  let map = on(blank(), pave(blank(), road(1, "x", 0, 30, 60)));
  const side = joinEnds(road(2, "y", 20, 10, 18, 4), map);
  assert.deepEqual([side.y, side.len], [10, 20]);
  const key = o => [o.x, o.y, o.z, o.t].join(), before = new Set(map.objects.map(key));
  map = on(map, pave(map, side));
  assert.equal(ASSETS[tileAt(map, 21, 29)[0].t].set, "road");
  assert.ok(map.objects.filter(o => o.x > 32 || o.x < 8).every(o => before.has(key(o))));
  const without = on(map, erase(map, map.objects.filter(o => o.g === 2)));
  assert.equal(without.plans.length, 1);
  assert.deepEqual(without.objects.map(key).sort(), [...before].sort());
  const loose = on(map, breakApart(map, map.objects.filter(o => o.g === 1)));   // asphalt nobody owns is still a road
  const again = on(loose, pave(loose, loose.plans[0]));
  assert.equal(ASSETS[tileAt(again, 21, 31)[0].t].set, "road"); assert.equal(ASSETS[tileAt(again, 21, 29)[0].t].set, "road");
  const clean = m => m.objects.every(o => ASSETS[o.t].set !== "desert"), worn = pave(map, { ...map.plans[0], worn: true });
  assert.ok(clean(map) && !clean(worn));
  // Through a generated town
  const town = toMap(makeTown(3), "urban");
  sound(on(town, pave(town, road(1, "x", 10, 60, 100))));
});

test("what stands on a road is put down on it, and buildings aren't paved over", () => {
  let map = on(blank(), change(blank(), { add: [{ t: "block_crate_10", x: 30.5, y: 32.5, z: 0, r: 0 }] }));
  map = on(map, build(map, house()));
  const floors = map.objects.filter(o => o.g === 1).length;
  map = on(map, pave(map, road(2, "x", 0, 29, 60)));
  assert.equal(map.objects.find(o => o.t === "block_crate_10").z, -1);
  assert.equal(map.objects.filter(o => o.g === 1).length, floors);
  map = on(map, erase(map, map.objects.filter(o => o.g === 2)));
  assert.equal(map.objects.find(o => o.t === "block_crate_10").z, 0);
});

test("moving, copying, packing and breaking apart keep what belongs together", () => {
  let map = on(blank(), build(blank(), house({ storeys: 2 })));
  const n = map.objects.length, all = map.objects.filter(o => o.g);
  let out = move(map, all, [-10, 5, 0]);
  assert.equal(out.objects.length, n); assert.equal(out.chosen.length, all.length); assert.deepEqual([out.plans[0].x, out.plans[0].y, out.plans[0].id], [10, 25, 1]);
  out = move(map, all, [20, 20, 0], true);
  assert.equal(out.objects.length, n + all.length); assert.deepEqual(out.plans.map(p => p.id), [1, 2]);
  const box = pack(all, map.plans), back = unpack(blank(), box, [19, 19, 0]);   // the walls stand on the cells around
 
  assert.deepEqual(back.objects.filter(o => o.g).map(o => JSON.stringify({ ...o, g: 1 })).sort(), all.map(o => JSON.stringify(o)).sort());
  assert.equal(back.plans[0].x, 20); assert.ok(back.plans[0].id > 0); sound(on(blank(), { objects: back.objects, plans: back.plans }));
  const apart = breakApart(map, all);
  assert.ok(!apart.plans.length && apart.objects.every(o => !("g" in o)) && apart.objects.length === n);
  assert.equal(nextId(map), 2); assert.equal(map.objects.length, n, "the old map is untouched");
});

test("walls: lines and rooms, closed all round", () => {
  assert.deepEqual(wallLine({ t: "brick_wall" }, [3, 3], [7, 4], 0).map(o => [o.x, o.r]), [3.5, 4.5, 5.5, 6.5, 7.5].map(x => [x, 3]));
  for (const t of ["concrete_wall", "inner_wall", "brick_wall", "vault_wall_standard", "block_wall_10", "low_walls_fence_1", "police_station_wall_1", "police_station_wall_3_tall"]) {
    const map = on(blank(20), change(blank(20), { add: wallRoom({ t }, [12, 13], [6, 6], 0) }));
    sound(map);
    const { world } = toPlace(map), seen = world.flood(2, 2);
    assert.ok(!seen[world.cell(8, 8)] && seen[world.cell(15, 15)], t);
    assert.equal(world.boxes.filter(b => b.post && b.part === "wall").length, 4, t);
    assert.ok(findPath(world, [7.5, 7.5, 0], [11.5, 12.5, 0]).length);
    assert.equal(map.objects.flatMap(o => edgesOf(o) ?? []).length, 30, t);
  }
});

test("the check finds what is wrong, and nothing in the game's own places", () => {
  for (let s = 1; s <= 4; s++) assert.deepEqual([...checkMap(toMap(makeVault(s), "vault")), ...checkMap(toMap(makeTown(s), "urban"))].map(c => c.text), []);
  const at = (t, x, y, z = 0, r = 0, more) => ({ t, x: x + 0.5, y: y + 0.5, z, r, ...more }), found = (objects, start = true) => checkMap({ ...blank(30), objects: [...(start ? blank().objects : []), ...objects] }).map(c => c.text).join(" ");
  assert.equal(found([]), "");
  assert.match(found([], false), /no start/);
  assert.match(found([at("block_crate_10", 2, 2)]), /start is blocked/);
  assert.match(found([at("stairs", 10, 10)]), /no floor at the top/);
  assert.match(found([at("stairs", 10, 10, 7)]), /aren't on a floor/);
  assert.match(found(wallRoom({ t: "brick_wall" }, [10, 10], [14, 14], 0)), /Can't be reached: 25 cells/);
  assert.match(found([at("block_crate_10", 9, 9), at("person_raider", 9, 9)]), /nowhere to stand/);
  assert.match(found(area({ t: "cement_floor_1" }, [10, 10], [14, 14], LEVEL)), /Can't be reached: 25 cells/);
  assert.match(checkMap(newMap("vault", 20, 20))[0].text, /nowhere to stand/);
});

test("ground: a lowered tile takes the place of the one that was there, things go down with it, and it goes no deeper", () => {
  const at = (t, x, y, z = 0) => ({ t, x: x + 0.5, y: y + 0.5, z, r: 0 }), tile = at("desert_1000", 5, 5), box = at("block_crate_10", 5, 5), beside = at("block_crate_10", 6, 5);
  let map = on(blank(20), change(blank(20), { add: [tile, at("curb", 6, 5), box, beside, at("floor", 9, 9, 20)] }));
  const crate = x => map.objects.find(o => o.t === "block_crate_10" && o.x === x).z, lowered = () => map.objects.find(o => o.t === "desert_1000");
  let out = move(map, [lowered()], [0, 0, -1]);
  assert.equal(out.chosen.length, 1); map = on(map, out);
  assert.deepEqual([lowered().z, crate(5.5), crate(6.5)], [-1, -1, 0]);   // the curb beside it stays
  assert.ok(!canLift([lowered()], -1) && canLift([lowered()], 1) && !canLift([tile], 1) && canLift([at("floor", 1, 1)], 20));
  map = on(map, change(map, { add: [at("road_02", 5, 5)] }));
  assert.ok(!lowered()); assert.equal(tileAt(map, 5, 5).length, 1); assert.equal(crate(5.5), 0);
  sound(map);
});
