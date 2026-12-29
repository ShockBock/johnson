import { HEADROOM, World, STEP, STOREY, SLAB, FLIGHT, LINTEL, SILL, WINDOW_TOP, WALL, BODY } from "../engine/world.js";
import { standsOn, LOOKS } from "../engine/walls.js";
import { CURB, PAVING } from "./ground.js";
import { KIND, wallKind } from "../engine/renderer.js";
import { ASSETS, URBAN_SETS, VAULT_SETS } from "./assets.js";
import { furniture, columnBoxes, LIP, CAR, DUCTS } from "./vault.js";

/**
 * Maps made in the editor. A map is {name, kind: "urban" or "vault", which says what light and music there is, width, height: in cells, objects}. Every object is one asset standing somewhere:
 * {t: name of the asset, see assets.js, x, y: the middle of its first cell, z: height in steps of 0.1 m, r: quarter turns to the left}, and if it needs them
 *   c: color, [r, g, b]     k: see KINDS     door: what slides in a doorway     a: the way a person faces, in radians, in place of r
 *   g: the number of the plan it belongs to
 * plans are what the editor keeps of things made in one go, so that they can be changed as a whole (see mapedit.js). The game itself has no use for them. All have an id:
 * {type: "building", x, y, z, w, h, storeys, style, ruined, seed: as in building.js}, {type: "road", dir: "x" or "y", x, y, len, w: width of the asphalt, worn: with holes in it}, {type: "group", name}.
 * With r at 0 a wall stands on the east side of its cell, at 1 on the north side, 2 west, 3 south. The outer walls of a building stand on the cells around it. Vaults' own are always west or south, where the camera sees them.
 * Ground lies at z 0 or -1. Where a cell is lower, those around it bend down to it by themselves, but for curbs, see layOf().
 * What one can walk on and hide behind follows from the objects, see toPlace().
 */
export const VERSION = 1, SMALLEST = 8, LARGEST = 250, LOWEST = -20, HIGHEST = 120, LEVEL = Math.round(STOREY / STEP);   // LEVEL: steps from one storey to the next
const MOST = 400000, KINDS = { solid: KIND.solid, wall: KIND.wall, x: KIND.wallX, y: KIND.wallY, post: KIND.post, cross: KIND.cross };   // how a piece makes way for the view, where it isn't as usual
const TURNS = [[1, 0], [0, 1], [-1, 0], [0, -1]], SIDES = "enws", WHITE = [1, 1, 1], GREY = [0.9, 0.9, 0.9], BOX = [0.75, 0.75, 0.75], SLAB_GREY = [0.784, 0.784, 0.784];
export const LEAVES = { lifting: ["vault_door_lifting"], armored: ["vault_door_leaf_armored"], elevator: ["elevator_door_left", "elevator_door_right"] };
const HIGH = STOREY, TILED = { height: HIGH, tiled: true };   // walls with tiles, as in vaults
const round = v => Math.round(v * 1e4) / 1e4, cellOf = v => Math.floor(v + 1e-6), centered = o => Math.abs(o.x % 1 - 0.5) < 1e-6 && Math.abs(o.y % 1 - 0.5) < 1e-6;

export const newMap = (kind, width, height) => ({ name: null, kind, width, height, objects: [{ t: "start", x: Math.floor(width / 2) + 0.5, y: Math.floor(height / 2) + 0.5, z: 0, r: 0 }], plans: [] });

/** Turned and moved: a box [x0, y0, z0, x1, y1, z1] of an asset, where an object stands. */
const placed = ([x0, y0, z0, x1, y1, z1], { x, y, z, r }, [a, b] = [0, 0]) => {
  const [c, s] = TURNS[r & 3], p = [c * (x0 + a) - s * (y0 + b), c * (x1 + a) - s * (y1 + b)], q = [s * (x0 + a) + c * (y0 + b), s * (x1 + a) + c * (y1 + b)];
  return { x0: x + Math.min(...p), x1: x + Math.max(...p), y0: y + Math.min(...q), y1: y + Math.max(...q), z0: z * STEP + z0, z1: z * STEP + z1 };
};
/** The boxes an object is solid in, some with a color of their own. None for people. */
export function boxesOf(o) {
  const a = ASSETS[o.t], [i, j] = [cellOf(o.x), cellOf(o.y)];
  if (a.role === "thing") return furniture(a.thing, SIDES[o.r & 3], i, j).boxes.map(b => ({ ...b, z0: b.z0 + o.z * STEP, z1: b.z1 + o.z * STEP }));
  if (a.role === "stairs") return Array.from({ length: FLIGHT }, (_, k) => ({ x0: i + (o.r ? 0 : k), x1: i + (o.r ? 1 : k + 1), y0: j + (o.r ? k : 0), y1: j + (o.r ? k + 1 : 1), z0: o.z * STEP, z1: o.z * STEP + (k + 1) * STOREY / FLIGHT }));
  return (a.collision ?? []).flatMap((boxes, k) => boxes.map(b => placed(b, o, a.cells[k])));
}
/** The cells an object stands on. */
export function cellsOf(o) {
  const a = ASSETS[o.t], [c, s] = TURNS[o.r & 3], i = cellOf(o.x), j = cellOf(o.y);
  if (a.role === "thing") return furniture(a.thing, SIDES[o.r & 3], i, j).cells;
  return a.cells?.map(([p, q]) => [i + c * p - s * q, j + s * p + c * q]) ?? [[i, j]];
}
/**
 * How the ground of a map lies: {top: the floor on each cell of it, the highest that is no more than a step off, tops(i, j): how high its corners are, in steps, [north-west, north-east, south-west, south-east],
 * foot(i, j): the lowest its corners could be}. The same as World.tops(), for the editor.
 */
export function layOf({ width: w, height: h, objects }) {
  const top = new Map(), low = new Set();
  for (const o of objects) if (Math.abs(o.z) <= 1 && ASSETS[o.t].role === "floor") { const c = cellOf(o.y) * w + cellOf(o.x); if (!(top.get(c)?.z >= o.z)) top.set(c, o); }
  const corners = (i, j) => { const a = j * (w + 1) + i, b = a + w + 1; return [b, b + 1, a, a + 1]; };
  for (const [c, o] of top) if (o.z < 0) for (const a of corners(c % w, Math.floor(c / w))) low.add(a);
  const bent = (i, j) => corners(i, j).map(a => low.has(a) ? -1 : 0);
  return { width: w, top, foot: (i, j) => Math.min(...bent(i, j)), tops: (i, j) => { const o = top.get(j * w + i); return o && !ASSETS[o.t].bends ? Array(4).fill(o.z) : bent(i, j); } };
}

/** Does it stand as high as the ground on either side of its edge, whichever is higher, as World.foot() says? The others stand on their own cell. */
export const byEdge = o => { const { role, fence, outer } = ASSETS[o.t]; return role === "block" || !!fence || !!outer; };

/** The walls of a World that an object makes, if it stands along an edge, and for tiles that has to be on the west or south side of its cell: {dir, i, j, wall: as for Storey.setEdge}[], or null. */
export function edgesOf(o) {
  const a = ASSETS[o.t], r = o.r & 3, i = cellOf(o.x), j = cellOf(o.y);
  if (!centered(o) || !["wall", "entry", "corner", "column", "block", "fence"].includes(a.role)) return null;
  if (a.role === "block") return [{ dir: r & 1 ? "h" : "v", i: i + (r === 0), j: j + (r === 1), wall: { height: a.tall, side: r < 2 ? -1 : 1, kind: a.opening ?? "wall", ...(a.look ? { look: a.look } : {}) } }];
  const along = (from, to) => (r % 3 ? [0.5 - to, 0.5 - from] : [from + 0.5, to + 0.5]).map(round);
  if (a.outer) {   // one wall, or the two of a corner. What there is of one with an opening, and of a short one, is as its collision boxes say
    const boxes = a.role === "corner" || a.rock ? [] : a.collision[0].map(([, from, z0, , to, z1]) => [...along(from, to), z0, z1]), whole = boxes.length === 1 && String(boxes[0]) === String([0, 1, 0, a.tall]);
    return (a.role === "corner" ? [r, (r + 1) & 3] : [r]).map(r => ({ dir: r & 1 ? "h" : "v", i: i + (r === 0), j: j + (r === 1), wall: { height: a.tall, side: r < 2 ? -1 : 1, tiled: true, kind: a.opening ?? "wall", ...(boxes.length && !whole ? { boxes } : {}) } }));
  }
  if (a.fence) {
    const [[, from, , , to]] = a.collision[0], [p, q] = along(from, to);   // short ones leave room for a post
    return [{ dir: r & 1 ? "h" : "v", i: i + (r === 0), j: j + (r === 1), wall: { height: a.tall, side: r < 2 ? -1 : 1, tiled: true, ...(q - p < 0.999 ? { boxes: [[p, q, 0, a.tall]] } : {}) } }];
  }
  if (a.role === "corner") return r === 2 ? [{ dir: "v", i, j, wall: { ...TILED } }, { dir: "h", i, j, wall: { ...TILED } }] : null;
  if (r < 2) return null;
  const dir = r === 3 ? "h" : "v", n = a.role === "column" ? 1 : a.cells.length, first = dir === "h" ? [i, j] : [i, j - n + 1];
  const wall = k => {
    if (a.role === "entry") return { ...TILED, kind: "door", boxes: [k ? [0.7, 1, 0, LINTEL] : [0, 0.3, 0, LINTEL], [0, 1, LINTEL, HIGH]], mid: dir === "v" ? [first[0] + 0.1, first[1] + 1] : [first[0] + 1, first[1] + 0.1] };
    if (a.span) return { ...TILED, kind: "window", boxes: k === 0 ? [[0, 0.7, 0, HIGH], [0.7, 1, 0, SILL], [0.7, 1, WINDOW_TOP, HIGH]] : k === n - 1 ? [[0.3, 1, 0, HIGH], [0, 0.3, 0, SILL], [0, 0.3, WINDOW_TOP, HIGH]] : [[0, 1, 0, SILL], [0, 1, WINDOW_TOP, HIGH]] };
    return { ...TILED };
  };
  return Array.from({ length: n }, (_, k) => ({ dir, i: first[0] + (dir === "h" ? k : 0), j: first[1] + (dir === "v" ? k : 0), wall: wall(k) }));
}

/** The vertex that a corner or a post stands at. */
const vertexOf = o => { const r = o.r & 3; return [cellOf(o.x) + (r === 0 || r === 3 ? 1 : 0), cellOf(o.y) + (r < 2 ? 1 : 0)]; };
/** Is there a post where this one stands, made by the walls around? Those of vaults have theirs at the near corner of their cell only. */
export function madeBy(o, storey) {
  const r = o.r & 3, p = (byEdge(o) || r === 2) && storey.post(...vertexOf(o));
  return !!p && (r === 0 || r === 3 ? p.x0 < 0 : p.x1 > 0) && (r < 2 ? p.y0 < 0 : p.y1 > 0);
}

// Which way a piece runs, which says when it makes way for the view of the player
export function kindOf(o, world, k) {
  const a = ASSETS[o.t], s = world.storeys[k] ?? world, i = cellOf(o.x), j = cellOf(o.y);
  if (o.k) return KINDS[o.k];
  if (["floor", "button", "car"].includes(a.role)) return KIND.solid;
  if (a.rock || ["rock", "solid"].includes(a.role)) return KIND.wall;
  if (byEdge(o) && a.role === "post" && !madeBy(o, s)) for (const q of [o.r & 3, (o.r + 1) & 3]) if (s.edge(q & 1 ? "h" : "v", i + (q === 0), j + (q === 1))?.tiled) return q & 1 ? KIND.wallX : KIND.wallY;   // beside a gate or a doorway: like the wall it ends
  return ["post", "corner"].includes(a.role) ? wallKind((byEdge(o) ? madeBy(o, s) && s.post(...vertexOf(o)) : s.post(i, j)) || {}) : o.r & 1 ? KIND.wallX : KIND.wallY;
}

/** Which tiles a map needs: those of towns ("urban"), of vaults, or all. */
export function tilesOf(map) {
  const sets = [...new Set(map.objects.map(o => ASSETS[o.t].set).filter(Boolean))];
  return sets.length ? [["urban", URBAN_SETS], ["vault", VAULT_SETS]].find(([, has]) => sets.every(s => has.includes(s)))?.[0] ?? "all" : map.kind;
}

/**
 * Make a place to play in out of a map, as makeTown() and makeVault() return them. Floors can be walked on at the ground, up to a step higher or lower, and at every storey above, 2 m apart.
 * Whatever else has a place there does what it does in towns and vaults: walls shut off cells, doors open, stairs lead up. All that stands at other heights is simply solid.
 */
export function toPlace(map) {
  const { width: w, height: h, objects } = map, vault = map.kind === "vault", world = new World(w, h), size = w * h;
  const at = o => world.cell(cellOf(o.x), cellOf(o.y)), role = o => ASSETS[o.t].role, all = {};
  for (const o of objects) (all[role(o)] ??= []).push(o);
  const of = (...roles) => roles.flatMap(r => all[r] ?? []);

  // Storeys are as many as there are floors, or stairs to them
  const levels = [0, ...of("floor").map(o => o.z / LEVEL), ...of("stairs").map(o => o.z / LEVEL + 1)].filter(k => Number.isInteger(k) && k > 0);
  while (world.storeys.length <= Math.max(0, ...levels)) world.addStorey();
  /** The storey an object stands on the floor of, or -1. */
  const levelOf = o => {
    if (o.z > 0) return o.z % LEVEL === 0 && o.z / LEVEL < world.storeys.length ? o.z / LEVEL : -1;
    const [e] = byEdge(o) && edgesOf(o) || [];
    return Math.abs((e ? world.foot(0, e.dir, e.i, e.j) : world.base(cellOf(o.x), cellOf(o.y))) - o.z * STEP) < 1e-6 ? 0 : -1;
  };
  const near = z => Math.min(world.storeys.length - 1, Math.max(0, Math.floor(z / STOREY + 1e-6)));

  const tiles = [], ground = [], floors = [], loose = [], { top: earth } = layOf(map);
  for (const [c, o] of earth) {
    const a = ASSETS[o.t], i = c % w, j = (c - i) / w, marks = a.corners ?? "0000", v = world.at(i, j);
    [v + w + 1, v + w + 2, v, v + 1].forEach((p, k) => {
      if (a.set === "desert") { world.dirt[p] = 1; world.cracked[p] = +marks[k]; } else if (+marks[k]) world.dirt[p] = 1;
    });
    if (o.z < 0) world.road[c] = 1;
    if (!a.bends) world.flat[c] = o.z;
    if (o.t === CURB) world.shade[c] = PAVING;
  }
  world.sink();
  for (const o of of("floor")) {
    const i = cellOf(o.x), j = cellOf(o.y), k = o.z / LEVEL, a = ASSETS[o.t];
    if (a.indoor && k >= 0 && Number.isInteger(k)) { world.shade[at(o)] = 200; if (!k) world.room[at(o)] = 1; }
    if (earth.get(at(o)) === o) {
      const tops = world.tops(i, j);
      if (!a.set && !a.ground) world.room[at(o)] = 1;   // drawn plain
      else if (vault && a.set && tops.every(v => v === o.z)) tiles.push({ name: o.t, x: o.x, y: o.y, z: o.z * STEP, turns: o.r, kind: KIND.solid, tint: o.c ?? WHITE, storey: 0 });
      else ground.push({ name: o.t, i, j, heights: tops.map(v => v * STEP) });
    } else if (k > 0 && Number.isInteger(k)) { world.storeys[k].floored[at(o)] = 1; if (a.set) floors.push({ name: o.t, i, j, storey: k }); }
    else {
      const top = o.z * STEP;
      if (a.set) tiles.push({ name: o.t, x: o.x, y: o.y, z: top, turns: o.r, kind: KIND.solid, tint: o.c ?? WHITE, storey: near(top) });
      loose.push({ x0: i, x1: i + 1, y0: j, y1: j + 1, z0: top - SLAB, z1: top - 0.004, color: SLAB_GREY });
    }
  }
  for (const o of objects) if ((ASSETS[o.t].rock || role(o) === "rock") && !o.z) world.solid[at(o)] = 1;
  if (vault) for (let c = 0; c < size; c++) if (!earth.has(c)) world.solid[c] = 1;   // nothing there: nobody gets in

  // Walls
  const solid = b => world.props.push({ ...b, storey: near(b.z0) });
  for (const o of of("wall", "entry", "corner", "column", "block", "fence")) {
    const k = levelOf(o), edges = k >= 0 && edgesOf(o), a = ASSETS[o.t], [first] = edges || [];
    if (!edges || edges.some(e => !world.inside(...standsOn(e.wall, e.dir, e.i, e.j)))) { loose.push(...boxesOf(o).map(b => a.role === "block" ? { ...b, color: LOOKS[a.look]?.color ?? GREY } : b)); continue; }
    for (const e of edges) world.storeys[k].setEdge(e.dir, e.i, e.j, e.wall);
    if (a.role === "column") {
      columnBoxes(first.dir, first.i, first.j).forEach(b => solid({ ...b, z0: b.z0 + o.z * STEP, z1: b.z1 + o.z * STEP }));
      const [i, j] = first.dir === "v" ? [first.i - 1, first.j] : [first.i, first.j - 1];
      if (world.inside(i, j)) world.storeys[k].taken[world.cell(i, j)] = 1;
    }
    if (o.door && !k) world.doors.push({ dir: first.dir, i: first.i, j: first.j, open: 0, name: o.door, leaves: LEAVES[o.door] });
  }
  for (const o of of("post")) if (levelOf(o) < 0 || !madeBy(o, world.storeys[levelOf(o)])) loose.push(...boxesOf(o));

  // What stands about
  for (const o of of("crate")) { const k = levelOf(o); if (k >= 0) world.storeys[k].crate[at(o)] = ASSETS[o.t].tall; else loose.push(...boxesOf(o).map(b => ({ ...b, color: BOX }))); }
  for (const o of of("thing", "button")) {
    const k = levelOf(o), cells = cellsOf(o).filter(([i, j]) => world.inside(i, j));
    if (k < 0) { loose.push(...boxesOf(o)); continue; }
    if (role(o) === "button") solid({ x0: o.x - 0.1, x1: o.x + 0.1, y0: o.y - 0.1, y1: o.y + 0.1, z0: o.z * STEP, z1: o.z * STEP + 1.16 }); else boxesOf(o).forEach(solid);
    for (const [i, j] of cells) world.storeys[k].taken[world.cell(i, j)] = 1;
  }
  for (const o of of("car")) {
    const x = o.x - 1.5, y = o.y - 0.5, i = cellOf(x), j = cellOf(y);   // the near corner of the shaft
    if ((o.r & 3) !== 3 || levelOf(o) !== 0 || !world.inside(i, j) || !world.inside(i + 3, j + 2)) { loose.push(...boxesOf(o)); continue; }
    const shaft = of("wall").some(e => e.t.startsWith("elevator_wall_duct") && cellOf(e.x) === i && cellOf(e.y) === j + 3);   // the machinery at its far wall
    for (const [a, b, c, d, z0, z1] of [...LIP, ...CAR, ...(shaft ? DUCTS : [])]) solid({ x0: x + a, x1: x + b, y0: y + c, y1: y + d, z0, z1 });
    for (let q = 0; q < 3; q++) for (let p = 0; p < 4; p++) if (p === 0 || p === 3 || q === 2) world.taken[world.cell(i + p, j + q)] = 1;
  }
  for (const o of of("solid")) if (o.t !== "elevator_car_roof" || !of("car").some(c => c.x === o.x && c.y === o.y)) loose.push(...boxesOf(o));
  for (const o of of("rock")) if (o.z) loose.push(...boxesOf(o));
  for (const o of of("stairs")) {
    const k = levelOf(o), f = { i: cellOf(o.x), j: cellOf(o.y), dir: o.r & 1 ? "n" : "e" }, cells = world.steps(f);
    if (k >= 0 && k + 1 < world.storeys.length && cells.every(([i, j]) => world.inside(i, j) && !world.storeys[k].stair[world.cell(i, j)])) world.addFlight(k, f.i, f.j, f.dir);
    else loose.push(...boxesOf(o).map(b => ({ ...b, color: GREY })));
  }
  for (const b of loose) bar(world, b, near(b.z0 + 0.2));

  for (const o of objects) if (["wall", "entry", "corner", "column", "fence", "post", "rock", "button", "car", "solid"].includes(role(o))) {
    const k = levelOf(o);
    tiles.push({ name: o.t, x: o.x, y: o.y, z: o.z * STEP, turns: o.r, kind: kindOf(o, world, Math.max(0, k)), tint: o.c ?? WHITE, storey: k >= 0 ? k : near(o.z * STEP) });
  }
  const buildings = blocks(world);
  world.build();

  const start = of("start")[0], people = of("person").filter(o => world.inside(cellOf(o.x), cellOf(o.y))).map(o => ({ x: o.x, y: o.y, z: Math.max(0, o.z * STEP), kind: ASSETS[o.t].kind, yaw: o.a ?? o.r * Math.PI / 2 }));
  return { world, spawn: roomFor(world, start ? [start.x, start.y] : [w / 2, h / 2]), people, buildings, tiles, ground, floors };
}

// Something solid where nothing of the kind belongs: it stops shots, and people if it is in their way
function bar(world, b, k) {
  const s = world.storeys[k], floor = k * STOREY, r = BODY, mid = (i, j) => [i + 0.5, j + 0.5];
  world.props.push({ ...b, storey: k });
  if (b.z0 > floor + HEADROOM || b.z1 < floor + 0.15) return;
  const hits = (x0, y0, x1, y1) => b.x0 < Math.max(x0, x1) + r && b.x1 > Math.min(x0, x1) - r && b.y0 < Math.max(y0, y1) + r && b.y1 > Math.min(y0, y1) - r;
  const free = (i, j) => world.inside(i, j) && !s.taken[world.cell(i, j)];
  const from = [Math.max(0, Math.floor(b.x0 - r)), Math.max(0, Math.floor(b.y0 - r))], to = [Math.min(world.w - 1, Math.floor(b.x1 + r)), Math.min(world.h - 1, Math.floor(b.y1 + r))];
  for (let j = from[1]; j <= to[1]; j++) for (let i = from[0]; i <= to[0]; i++) if (hits(...mid(i, j), ...mid(i, j))) s.taken[world.cell(i, j)] = 1;
  for (let j = from[1]; j <= to[1] + 1; j++) for (let i = from[0]; i <= to[0] + 1; i++) for (const [dir, p, q] of [["v", i - 1, j], ["h", i, j - 1]])
    if (free(i, j) && free(p, q) && !s.edge(dir, i, j) && hits(...mid(p, q), ...mid(i, j))) s.setEdge(dir, i, j, { height: 0, boxes: [], ghost: true });
}

// Upper floors that hang together, or nearly so, are a building: its storeys come and go one by one, see cutaway.js
function blocks(world) {
  const { w, h, storeys } = world, over = new Uint8Array(w * h), out = [];
  if (storeys.length < 2) return out;
  for (const s of storeys.slice(1)) for (let c = 0; c < w * h; c++) if (s.floored[c] || storeys[s.storey - 1].stair[c]) over[c] = 1;
  for (let c = 0; c < w * h; c++) {
    if (over[c] !== 1) continue;
    const b = { x0: w, y0: h, x1: 0, y1: 0, storeys: storeys.length }, queue = [c];
    over[c] = 2;
    while (queue.length) {
      const at = queue.pop(), i = at % w, j = (at - i) / w;
      b.x0 = Math.min(b.x0, i); b.y0 = Math.min(b.y0, j); b.x1 = Math.max(b.x1, i + 1); b.y1 = Math.max(b.y1, j + 1);
      for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (world.inside(i + p, j + q) && over[at + p + q * w] === 1) { over[at + p + q * w] = 2; queue.push(at + p + q * w); }
    }
    out.push(b);
  }
  for (let again = true; again;) {
    again = false;
    for (let m = 0; m < out.length; m++) for (let n = out.length - 1; n > m; n--) {
      const a = out[m], b = out[n];
      if (a.x0 - 1 >= b.x1 + 1 || b.x0 - 1 >= a.x1 + 1 || a.y0 - 1 >= b.y1 + 1 || b.y0 - 1 >= a.y1 + 1) continue;
      Object.assign(a, { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
      out.splice(n, 1); again = true;
    }
  }
  out.forEach((b, n) => { for (const s of storeys.slice(1)) for (let j = Math.max(0, b.y0 - 1); j < Math.min(h, b.y1 + 1); j++) for (let i = Math.max(0, b.x0 - 1); i < Math.min(w, b.x1 + 1); i++) s.block[world.cell(i, j)] = 1 + n * (storeys.length - 1) + s.storey - 1; });
  return out;
}

/** That spot, or the free one nearest to it. */
export function roomFor(world, [x, y]) {
  const ok = (x, y) => world.inside(Math.floor(x), Math.floor(y)) && world.empty(Math.floor(x), Math.floor(y)) && world.free(x, y);
  if (ok(x, y)) return [x, y];
  let best = null, gap = Infinity;
  for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) { const d = Math.hypot(i + 0.5 - x, j + 0.5 - y); if (d < gap && ok(i + 0.5, j + 0.5)) { best = [i + 0.5, j + 0.5]; gap = d; } }
  if (!best) throw new Error("There is nowhere to stand on this map.");
  return best;
}

/** Make a map out of a place from makeTown() or makeVault(). */
export function toMap(place, kind) {
  const { world } = place, objects = [], names = new Map(Object.entries(KINDS).map(([k, v]) => [v, k]));
  const put = (t, x, y, z, r, more = {}) => { const o = { t, x: round(x), y: round(y), z: Math.round(z / STEP), r, ...more }; objects.push(o); return o; };
  for (const g of place.ground ?? []) put(g.name, g.i + 0.5, g.j + 0.5, world.road[world.cell(g.i, g.j)] ? -STEP : 0, 0);
  for (const s of world.storeys) for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) if (s.storey ? s.floored[world.cell(i, j)] : world.room[world.cell(i, j)]) put("floor", i + 0.5, j + 0.5, s.z, 0);
  const doors = new Map(world.doors.map(d => [[d.dir, d.i, d.j].join(), d.name]));
  for (const t of place.tiles) {
    const o = put(t.name, t.x, t.y, t.z ?? 0, t.turns & 3), a = ASSETS[t.name];
    if (t.tint?.some(v => v !== 1)) o.c = t.tint;
    if (a.role === "entry") { const [e] = edgesOf(o), door = doors.get([e.dir, e.i, e.j].join()); if (door) o.door = door; }
    if (kindOf(o, world, t.storey ?? 0) !== t.kind) o.k = names.get(t.kind);
  }
  for (const s of world.storeys) for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) {
    const z = s.storey ? s.z : world.base(i, j), crate = s.crate[world.cell(i, j)], id = tall => tall === WALL.low ? "05" : "10";
    if (crate) put("block_crate_" + id(crate), i + 0.5, j + 0.5, z, 0);
  }
  for (const s of world.storeys) for (let j = 0; j <= world.h; j++) for (let i = 0; i <= world.w; i++) for (const dir of ["v", "h"]) {
    const e = s.edge(dir, i, j);
    if (!e || e.tiled || e.ghost) continue;
    const [p, q] = standsOn(e, dir, i, j), name = e.height < WALL.full ? "block_wall_" + (e.height === WALL.low ? "05" : "10") : `${e.look ?? "concrete"}_${e.kind === "door" ? "doorway" : e.kind}`;
    put(name, p + 0.5, q + 0.5, world.foot(s.storey, dir, i, j), dir === "v" ? (e.side < 0 ? 0 : 2) : e.side < 0 ? 1 : 3);
  }
  for (const f of world.flights) put("stairs", f.i + 0.5, f.j + 0.5, f.storey * STOREY, f.dir === "n" ? 1 : 0);
  for (const { name, side, i, j } of place.things ?? []) put("thing_" + name, i + 0.5, j + 0.5, 0, SIDES.indexOf(side));
  for (const p of place.people) put("person_" + p.kind, p.x, p.y, p.z ?? 0, 0, { a: round(p.yaw) });
  put("start", ...place.spawn, 0, 0);
  return { name: null, kind, width: world.w, height: world.h, objects, plans: [] };
}

/* ---- files ---- */

/** The text of a map's file. One object to a line: [asset, x, y, z, r, the rest]. */
export function writeMap({ kind, width, height, objects, plans = [] }) {
  const lines = objects.map(({ t, x, y, z, r, ...more }) => "    " + JSON.stringify(Object.keys(more).length ? [t, x, y, z, r, more] : [t, x, y, z, r]));
  return `{\n  "format": "johnson-map", "version": ${VERSION},\n  "kind": ${JSON.stringify(kind)}, "width": ${width}, "height": ${height},\n  "plans": [${plans.map(p => "\n    " + JSON.stringify(p)).join(",")}${plans.length ? "\n  " : ""}],\n  "objects": [\n${lines.join(",\n")}\n  ]\n}\n`;
}

const EXTRA = {
  g: v => Number.isInteger(v) && v > 0, k: v => Object.hasOwn(KINDS, v), door: v => Object.hasOwn(LEAVES, v), a: Number.isFinite,
  c: v => Array.isArray(v) && v.length === 3 && v.every(n => n >= 0 && n <= 4)
};
const int = (from, to) => v => Number.isInteger(v) && v >= from && v <= to, one = (...list) => v => list.includes(v), CELL = int(-LARGEST, LARGEST);
const PLANS = {
  building: { x: CELL, y: CELL, z: int(LOWEST, HIGHEST), w: int(1, LARGEST), h: int(1, LARGEST), storeys: int(1, 6), style: one("concrete", "brick"), ruined: one(true, false), seed: int(0, 1e9) },
  road: { dir: one("x", "y"), x: CELL, y: CELL, len: int(1, LARGEST), w: one(4, 7), worn: one(true, false) },
  group: { name: v => typeof v === "string" && v.length <= 60 }
};
const readPlan = p => {
  const what = p && typeof p === "object" && Object.hasOwn(PLANS, p.type) && PLANS[p.type];
  return what && int(1, 1e9)(p.id) && Object.entries(what).every(([k, ok]) => ok(p[k])) ? { id: p.id, type: p.type, ...Object.fromEntries(Object.keys(what).map(k => [k, p[k]])) } : null;
};
/** A map from what its file says: {map, lost: how many objects were left out, as there is no such asset or they lie outside}. Throws with the reason if it isn't one. */
export function readMap(name, data) {
  const whole = v => Number.isInteger(v) && v >= SMALLEST && v <= LARGEST;
  if (data?.format !== "johnson-map") throw new Error("This is not a map.");
  if (!(data.version <= VERSION)) throw new Error("This map is from a newer version of the game.");
  if (!["urban", "vault"].includes(data.kind) || !whole(data.width) || !whole(data.height) || !Array.isArray(data.objects) || data.objects.length > MOST) throw new Error("This map is damaged.");
  const objects = [];
  for (const line of data.objects) {
    const [t, x, y, z, r, more = {}] = Array.isArray(line) ? line : [];
    if (typeof t !== "string" || !Object.hasOwn(ASSETS, t) || ![x, y].every(Number.isFinite) || x < 0 || y < 0 || x >= data.width || y >= data.height || !Number.isInteger(z) || z < LOWEST || z > HIGHEST || ![0, 1, 2, 3].includes(r)) continue;
    if (ASSETS[t].ground && z !== 0 && z !== -1) continue;
    objects.push({ t, x, y, z, r, ...Object.fromEntries(Object.entries(more ?? {}).filter(([k, v]) => Object.hasOwn(EXTRA, k) && EXTRA[k](v))) });
  }
  const plans = [...new Map((Array.isArray(data.plans) ? data.plans : []).map(readPlan).filter(Boolean).map(p => [p.id, p])).values()], ids = new Set(plans.map(p => p.id));
  objects.forEach((o, k) => { if (o.g && !ids.has(o.g)) { const { g, ...rest } = o; objects[k] = rest; } });
  return { map: { name, kind: data.kind, width: data.width, height: data.height, objects, plans }, lost: data.objects.length - objects.length };
}
