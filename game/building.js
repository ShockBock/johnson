import { World, WALL } from "../engine/world.js";
import { beside } from "../engine/walls.js";
import { rng } from "../engine/math.js";
import { raise, wallsBetween, middle, crumble } from "./storeys.js";
import { toMap } from "./maps.js";

export const NARROWEST = 6;   // the least a room may measure, in cells
export const LOWER = [WALL.low, WALL.waist, WALL.waist];   // heights of what is left of a wall
export const WIDEST = 60, HIGHEST_BUILDING = 6;   // of buildings made in the editor: cells, storeys
const MARGIN = 3, TRIES = 60, BRICK = 0.4;   // BRICK: how many buildings are of brick, the rest are concrete

/** Split a rectangle into rooms by repeated halving. add(x0, y0, x1, y1) is called for each. */
export function divide(R, a, b, c, d, add) {
  const w = c - a, h = d - b, wide = w > h || (w === h && R.chance(0.5)), n = wide ? w : h;
  if (n < 2 * NARROWEST || (w * h < 120 && R.chance(0.5))) return add(a, b, c, d);
  const cut = R.int(NARROWEST, n - NARROWEST);
  if (wide) { divide(R, a, b, a + cut, d, add); divide(R, a + cut, b, c, d, add); } else { divide(R, a, b, c, b + cut, add); divide(R, a, b + cut, c, d, add); }
}

/** Put walls with doors and windows round the rooms of a building's ground floor. Returns the edges of its outer walls. */
export function wallBuilding(world, R, roomAt, x0, y0, x1, y1, ruined = R.chance(0.35)) {
  const outer = [], inner = [];
  for (const p of wallsBetween(roomAt, x0, y0, x1, y1)) {
    p.height = p.a && R.chance(0.15) ? WALL.waist : WALL.full;   // some partitions are counters
    for (const e of p.edges) world.setEdge(e.dir, e.i, e.j, { height: p.height });
    (p.a ? inner : outer).push(p);
  }
  const door = e => {
    const wall = world.edge(e.dir, e.i, e.j);
    world.setEdge(e.dir, e.i, e.j, wall.height < WALL.full ? null : { ...wall, kind: "door" });   // low walls just get a gap
    e.used = true;
  };
  // Doors: enough to join every room, plus a few spare, then the ways in from outside
  const group = new Map(), root = r => { while (group.has(r)) r = group.get(r); return r; };
  for (const p of shuffle(R, inner)) {
    const a = root(p.a), b = root(p.b);
    if (a === b && !R.chance(0.3)) continue;
    if (a !== b) group.set(a, b);
    const options = middle(p.edges);
    door(R.pick(options.length ? options : p.edges));
  }
  const wall = outer.flatMap(p => middle(p.edges));
  for (let n = R.int(2, 3); n > 0; n--) { const e = R.pick(wall.filter(e => !e.used)); if (e) door(e); }
  for (const e of wall) if (!e.used && R.chance(0.34)) { world.setEdge(e.dir, e.i, e.j, { ...world.edge(e.dir, e.i, e.j), kind: "window" }); e.used = true; }
  const edges = outer.flatMap(p => p.edges);
  if (ruined) crumble(R, world, edges, LOWER);
  return edges;
}

function shuffle(R, list) { for (let i = list.length - 1; i > 0; i--) { const k = R.int(0, i); [list[i], list[k]] = [list[k], list[i]]; } return list; }

/**
 * Say on which side of its line each wall of some buildings stands, and what it looks like: plaster between two rooms, and outside what the building is made of. Call it when all walls are there.
 * rooms: for each storey and each cell of it the number of its room, 0 outdoors. buildings: {first, last, upper: [first, last][]} numbers of their rooms, on the ground and above, and their
 * style, "concrete" or "brick", which they are given if they have none.
 */
export function finishWalls(world, rooms, buildings, seed) {
  const R = rng(seed * 31 + 7), looks = [];
  for (const b of buildings) {
    const brick = R.chance(BRICK);
    b.style ??= brick ? "brick" : "concrete";
    for (const [first, last] of [[b.first, b.last], ...b.upper]) for (let n = first; n <= last; n++) looks[n] = b.style;
  }
  for (let c = 0; c < world.room.length; c++) world.room[c] = rooms[0][c] ? 1 : 0;
  world.standWalls();
  for (const s of world.storeys) for (let j = 0; j <= world.h; j++) for (let i = 0; i <= world.w; i++) for (const dir of ["v", "h"]) {
    const e = s.edge(dir, i, j);
    if (!e) continue;
    const [a, b] = beside(dir, i, j).map(([p, q]) => world.inside(p, q) ? rooms[s.storey][world.cell(p, q)] : 0);
    if (a || b) e.look = a && b ? "inner" : looks[a || b];
  }
}

/**
 * One building for the editor, by the rules of the town generator: {objects, as in maps.js, with the inner corner of its south-west room cell at 0, 0, storeys: how many there was room for}.
 * w, h: cells inside. style: "concrete" or "brick". ruined: walls have come down on the top storey. The same seed gives the same building.
 */
export function makeBuilding({ w, h, storeys: wanted, style, ruined, seed }) {
  let best = null;
  for (let t = 0; t < TRIES && best?.storeys !== wanted; t++) {
    const R = rng(seed * 101 + t), W = w + 2 * MARGIN, H = h + 2 * MARGIN, world = new World(W, H), room = new Int32Array(W * H), x0 = MARGIN, y0 = MARGIN, x1 = x0 + w, y1 = y0 + h;
    let rooms = 0;
    divide(R, x0, y0, x1, y1, (a, b, c, d) => { rooms++; for (let j = b; j < d; j++) for (let i = a; i < c; i++) room[world.cell(i, j)] = rooms; });
    const b = { x0, y0, x1, y1, first: 1, last: rooms, upper: [], storeys: 1, style }, list = [room], keep = new Set();
    let walls = wallBuilding(world, R, (i, j) => world.inside(i, j) ? room[world.cell(i, j)] : 0, x0, y0, x1, y1, false);
    while (b.storeys < wanted) {
      const from = rooms + 1, next = raise(world, R, b, b.storeys - 1, list, () => ++rooms, keep);
      if (!next) break;
      walls = next; b.upper.push([from, rooms]); b.storeys++;
    }
    if (!best || b.storeys > best.storeys) best = { R, world, b, list, walls, storeys: b.storeys };
  }
  const { R, world, b, list, walls, storeys } = best;
  if (ruined) crumble(R, world.storeys[storeys - 1], walls, LOWER);
  finishWalls(world, list, [b], seed);
  world.build();
  const { objects } = toMap({ world, tiles: [], people: [], spawn: [1.5, 1.5] }, "urban");
  return { storeys, objects: objects.filter(o => o.t !== "start").map(o => ({ ...o, x: o.x - MARGIN, y: o.y - MARGIN })) };
}
