// What the editor does to a map. A map is never changed in place: all of these return new {objects, plans}, so that going back is as easy as keeping the old ones
import { STEP } from "../../engine/world.js";
import { beside } from "../../engine/walls.js";
import { ASSETS } from "../../game/assets.js";
import { cellsOf, edgesOf, layOf, byEdge, LEVEL, SMALLEST } from "../../game/maps.js";
import { fencePieces } from "../../game/fences.js";
import { makeBuilding } from "../../game/building.js";
import { layRoads } from "../../game/roads.js";

const role = o => ASSETS[o.t].role, SIDED = ["wall", "block", "entry", "column", "fence"];

/** What can't be in the same place twice: a new one takes the place of the old. */
export function placeOf(o) {
  const r = role(o), cell = cellsOf(o)[0].join();
  if (r === "start") return ["start"];
  if (r === "floor") return ["floor " + [o.z === -1 ? 0 : o.z, cell]];   // a cell of the ground has one floor, whether it is lowered or not
  if (r === "person") return ["person " + [o.z, cell]];
  const edges = edgesOf(o);
  if (edges) return edges.map(e => "edge " + [o.z, e.dir, e.i, e.j]);
  return [`${SIDED.includes(r) ? "side" : r} ${[o.z, cell, o.r]}`];
}

/** The number of the next plan. */
export const nextId = map => 1 + map.plans.reduce((a, p) => Math.max(a, p.id), 0);

/** Can these be moved that many steps up or down? The ground lies at 0 or a step lower, nowhere else. */
export const canLift = (items, dz) => items.every(o => !ASSETS[o.t].ground || o.z + dz === 0 || o.z + dz === -1);

/** Take objects away and add others, which push out what is in their place. What stands on ground that has been lowered or raised is put down on it. roads: have any changed? gone: those that are no more. */
export function change(map, { remove = new Set(), add = [], plans = map.plans, roads = false, gone = new Set() }) {
  const taken = new Set(add.flatMap(placeOf));
  let objects = map.objects.filter(o => !remove.has(o)), touched = new Set(add);
  if (add.length) {
    const box = add.reduce((b, o) => [Math.min(b[0], o.x), Math.min(b[1], o.y), Math.max(b[2], o.x), Math.max(b[3], o.y)], [Infinity, Infinity, -Infinity, -Infinity]), start = taken.has("start");
    objects = objects.filter(o => (start && o.t === "start") ? false : o.x < box[0] - 6 || o.y < box[1] - 6 || o.x > box[2] + 6 || o.y > box[3] + 6 || !placeOf(o).some(k => taken.has(k)));
    for (const o of add) objects.push(o);
  }
  if (roads) { objects = layRoads({ ...map, objects, plans }, gone); touched = null; }   // it may be anywhere
  if ([...remove, ...add].some(o => role(o) === "floor" && Math.abs(o.z) <= 1)) touched = null;
  const lay = layOf({ ...map, objects }), base = (i, j) => Math.min(...lay.tops(i, j));
  objects = objects.map(o => {
    if ((o.z !== 0 && o.z !== -1) || ["floor", "person", "start"].includes(role(o)) || (touched && !touched.has(o))) return o;
    const [e] = byEdge(o) && edgesOf(o) || [], z = e ? Math.max(...beside(e.dir, e.i, e.j).filter(([i, j]) => i >= 0 && j >= 0 && i < map.width && j < map.height).map(c => base(...c))) : base(Math.floor(o.x), Math.floor(o.y));   // as World.foot()
    return z === o.z || z < -1 || z > 0 ? o : { ...o, z };
  });
  const used = new Set(objects.map(o => o.g));
  return { objects, plans: plans.filter(p => used.has(p.id)) };
}

/** Put a building in the map, or build it anew after its plan has changed. Returns {objects, plans, storeys: how many there was room for}. */
export function build(map, plan) {
  const old = map.plans.some(p => p.id === plan.id), { objects, storeys } = makeBuilding(plan), { x, y, z, w, h } = plan;
  const add = objects.map(o => ({ ...o, x: o.x + x, y: o.y + y, z: o.z + z, g: plan.id })), top = z + storeys * LEVEL;
  // A new one clears its ground. Later on what has been put in it stays
  const remove = new Set(map.objects.filter(o => old ? o.g === plan.id : o.x >= x && o.y >= y && o.x < x + w && o.y < y + h && o.z >= z - 1 && o.z < top && !["person", "start"].includes(role(o))));
  const now = { ...plan, storeys };
  return { ...change(map, { remove, add, plans: [...map.plans.filter(p => p.id !== plan.id), now], roads: map.plans.some(p => p.type === "road") }), storeys };
}

/** Put a road in the map, or change it. */
export const pave = (map, road) => change(map, { plans: [...map.plans.filter(p => p.id !== road.id), road], roads: true });

/** Move, copy or delete: `items` go, and copies of them come back moved by dx, dy cells and dz steps. keep: leave the old ones, as when copying. */
export function move(map, items, [dx, dy, dz], keep = false) {
  const moved = new Map(items.map(o => o.g).filter(Boolean).map(g => [g, g])), next = nextId(map);
  if (keep) [...moved.keys()].forEach((g, k) => moved.set(g, next + k));
  const shifted = map.plans.filter(p => moved.has(p.id)).map(p => ({ ...p, id: moved.get(p.id), ...(p.type === "group" ? {} : { x: p.x + dx, y: p.y + dy }), ...(p.type === "building" ? { z: p.z + dz } : {}) }));
  const road = new Set(shifted.filter(p => p.type === "road").map(p => p.id)), add = [];
  for (const o of items) { const g = o.g && moved.get(o.g); if (!road.has(g)) add.push({ ...o, x: o.x + dx, y: o.y + dy, z: o.z + dz, ...(g ? { g } : {}) }); }
  const plans = [...map.plans.filter(p => keep || !moved.has(p.id)), ...shifted];
  const out = change(map, { remove: keep ? new Set() : new Set(items), add, plans, roads: road.size > 0 });
  const ids = new Set(moved.values()), fresh = new Set(add);
  return { ...out, chosen: out.objects.filter(o => o.g ? ids.has(o.g) : fresh.has(o) || add.length < 200 && add.some(a => a.t === o.t && a.x === o.x && a.y === o.y && a.r === o.r)) };
}

/** Delete objects, and the roads and buildings they belong to. */
export function erase(map, items) {
  const ids = new Set(items.map(o => o.g).filter(Boolean)), roads = map.plans.some(p => p.type === "road" && ids.has(p.id));
  return change(map, { remove: new Set(items), plans: map.plans.filter(p => !ids.has(p.id)), roads, gone: ids });
}

/** Make single assets of what belongs together. */
export function breakApart(map, items) {
  const ids = new Set(items.map(o => o.g).filter(Boolean));
  return { objects: map.objects.map(o => { if (!ids.has(o.g)) return o; const { g, ...rest } = o; return rest; }), plans: map.plans.filter(p => !ids.has(p.id)) };
}

/** Things to keep apart from any map, to be put down again: a map as small as they are, with the lowest corner at 0, 0 and their storey at the ground. */
export function pack(items, plans = [], name = null) {
  const list = items.filter(o => o.t !== "start"), cells = list.flatMap(cellsOf), x = Math.min(...cells.map(c => c[0])), y = Math.min(...cells.map(c => c[1])), low = Math.min(...list.map(o => o.z)), z = low < -1 ? low : Math.floor(Math.max(0, low) / LEVEL) * LEVEL;
  const ids = new Set(list.map(o => o.g)), wide = n => Math.max(...cells.map(c => c[n])) + 1;
  return { name, kind: "urban", width: Math.max(SMALLEST, wide(0) - x), height: Math.max(SMALLEST, wide(1) - y), size: [wide(0) - x, wide(1) - y],
    objects: list.map(o => ({ ...o, x: o.x - x, y: o.y - y, z: o.z - z })), plans: plans.filter(p => ids.has(p.id)).map(p => p.type === "group" ? p : { ...p, x: p.x - x, y: p.y - y, ...(p.type === "building" ? { z: p.z - z } : {}) }) };
}

/** Put down what was packed, at a cell and a height. */
export function unpack(map, { objects, plans }, [x, y, z]) {
  const at = { ...map, plans: [...map.plans, ...plans.map((p, k) => ({ ...p, id: -1 - k }))] }, ids = new Map(plans.map((p, k) => [p.id, -1 - k]));   // numbers of its own, which move() then replaces
  const out = move(at, objects.map(o => o.g ? { ...o, g: ids.get(o.g) } : o), [x, y, z], true);
  return { ...out, plans: out.plans.filter(p => p.id > 0) };
}

/* ---- walls and areas ---- */

const PIECES = [   // which corner and posts go with a wall: [walls, corner at the near end, posts at the others]
  [/^(vault|elevator)/, "vault_wall_angle_internal", "vault_wall_angle_external"]
];
const SHORT = ["vault_wall_short_left", "vault_wall_short"];   // beside a post: along x and along y
/** Can it be drawn as a line? */
export const isWall = make => { const a = ASSETS[make.t]; return a && ["wall", "block", "fence"].includes(a.role) && a.cells.length === 1; };
/** Can it be painted over an area? */
export const isPaint = make => { const a = ASSETS[make.t]; return a && (["floor", "rock", "crate", "post"].includes(a.role) || a.role === "thing" && a.cells.length === 1); };
const put = (make, i, j, z, r) => ({ ...make, x: i + 0.5, y: j + 0.5, z, r });

/** A straight wall between two cells, whichever way it is longer. r: the side of its cells it stands on; if that isn't along it, the south or west, and for a fence the north or east, with its rails to the camera. */
export function wallLine(make, [i0, j0], [i1, j1], z, r = 3) {
  const [along, up] = ASSETS[make.t].fence ? [1, 0] : [3, 2];
  const w = Math.abs(i1 - i0), h = Math.abs(j1 - j0);
  if (!w && !h) return [put(make, i0, j0, z, r)];
  return w >= h ? Array.from({ length: w + 1 }, (_, k) => put(make, Math.min(i0, i1) + k, j0, z, r & 1 ? r : along)) : Array.from({ length: h + 1 }, (_, k) => put(make, i0, Math.min(j0, j1) + k, z, r & 1 ? up : r));
}
/** Walls round the cells from one to another. They stand outside, on the cells around. Those of vaults stand on the near sides of cells, with a corner and posts that go with them. A fence stands outside as well, with posts and braces at its corners. */
export function wallRoom(make, a, b, z) {
  const x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]), x1 = Math.max(a[0], b[0]) + 1, y1 = Math.max(a[1], b[1]) + 1, [, corner, post] = PIECES.find(([test]) => test.test(make.t)) ?? [], out = [];
  if (ASSETS[make.t].role === "block") {
    for (let i = x0; i < x1; i++) out.push(put(make, i, y0 - 1, z, 1), put(make, i, y1, z, 3));
    for (let j = y0; j < y1; j++) out.push(put(make, x0 - 1, j, z, 0), put(make, x1, j, z, 2));
    return out;
  }
  if (ASSETS[make.t].outer) {
    const column = { t: `police_station_column${/_(tall|rock)$/.exec(make.t)?.[0] ?? ""}` };
    for (let i = x0; i < x1; i++) out.push(put(make, i, y0 - 1, z, 1), put(make, i, y1, z, 3));
    for (let j = y0; j < y1; j++) out.push(put(make, x0 - 1, j, z, 0), put(make, x1, j, z, 2));
    return [...out, ...[[x0 - 1, y0 - 1], [x1, y0 - 1], [x1, y1], [x0 - 1, y1]].map(([i, j], r) => put(column, i, j, z, r))];
  }
  if (ASSETS[make.t].fence) return fencePieces([x0, y0, x1, y1], () => false, make.t).map(o => ({ ...o, z }));
  for (let i = x0; i < x1; i++) for (const j of [y0, y1]) if (!(corner && i === x0 && j === y0)) out.push(put(post && i === x0 ? { t: SHORT[0] } : make, i, j, z, 3));
  for (let j = y0; j < y1; j++) for (const i of [x0, x1]) if (!(corner && i === x0 && j === y0)) out.push(put(post && j === y0 ? { t: SHORT[1] } : make, i, j, z, 2));
  if (corner) out.push(put({ t: corner }, x0, y0, z, 2));
  if (post) for (const [i, j] of [...(corner ? [] : [[x0, y0]]), [x1, y0], [x0, y1], [x1, y1]]) out.push(put({ t: post }, i, j, z, 2));
  return out;
}
/** The same thing on every cell from one to another. */
export function area(make, a, b, z, r = 0) {
  const out = [];
  for (let j = Math.min(a[1], b[1]); j <= Math.max(a[1], b[1]); j++) for (let i = Math.min(a[0], b[0]); i <= Math.max(a[0], b[0]); i++) out.push(put(make, i, j, z, r));
  return out;
}
/** The cells on a straight line between two. */
export function line([i0, j0], [i1, j1]) {
  const n = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0));
  return Array.from({ length: n + 1 }, (_, k) => [Math.round(i0 + (i1 - i0) * k / (n || 1)), Math.round(j0 + (j1 - j0) * k / (n || 1))]);
}
/** Height in meters, for the screen. */
export const meters = z => (z * STEP).toFixed(1);
