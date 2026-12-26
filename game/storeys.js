import { WALL, FLIGHT, RISERS, STOREY } from "../engine/world.js";
import { KIND, GROUND } from "../engine/renderer.js";

const MERGE = 0.2, SETBACK = 0.3, COUNTER = 0.15, WINDOW = 0.34;   // chances: two rooms are one upstairs, a room has none above it, a partition is a counter, a wall has a window
const FLOOR = [0.784, 0.784, 0.784], CONCRETE = [0.66, 0.65, 0.63], IRON = [0.24, 0.23, 0.22];
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const shuffle = (R, list) => { for (let i = list.length - 1; i > 0; i--) { const k = R.int(0, i); [list[i], list[k]] = [list[k], list[i]]; } return list; };

/** The edges between each pair of rooms on the cells from x0, y0 to x1, y1: {a, b: the rooms, a < b, 0 is outdoors, edges: {dir, i, j}[]}[]. */
export function wallsBetween(roomAt, x0, y0, x1, y1) {
  const pairs = new Map();
  const note = (dir, i, j, a, b) => {   // a is the west or south cell's room, b the east or north one's
    if (a === b) return;
    const key = Math.min(a, b) + ":" + Math.max(a, b);
    if (!pairs.has(key)) pairs.set(key, { a: Math.min(a, b), b: Math.max(a, b), edges: [] });
    pairs.get(key).edges.push({ dir, i, j });
  };
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    if (j < y1) note("v", i, j, roomAt(i - 1, j), roomAt(i, j));
    if (i < x1) note("h", i, j, roomAt(i, j - 1), roomAt(i, j));
  }
  return [...pairs.values()];
}

/** Those edges with the same wall carrying on at both ends, so that openings keep off corners. */
export function middle(edges) {
  const has = new Set(edges.map(e => e.dir + e.i + "," + e.j));
  return edges.filter(e => e.dir === "v" ? has.has("v" + e.i + "," + (e.j - 1)) && has.has("v" + e.i + "," + (e.j + 1))
    : has.has("h" + (e.i - 1) + "," + e.j) && has.has("h" + (e.i + 1) + "," + e.j));
}

/** Knock runs of plain outer wall down to lower heights. Edges with `used` are spared. */
export function crumble(R, storey, edges, lower) {
  let height = WALL.full;
  for (const e of edges) {
    if (R.chance(0.3)) height = R.pick([WALL.full, WALL.full, ...lower]);
    if (!e.used && height < WALL.full) storey.setEdge(e.dir, e.i, e.j, { ...storey.edge(e.dir, e.i, e.j), height });
  }
}

/**
 * Put a storey on a building, over the rooms of the one below that have whole walls to carry it, and stairs up to it.
 * building: {x0, y0, x1, y1}, below: the number of the storey to build on, rooms: for each storey the room of each cell, name(): a new room number.
 * keep: a set of nodes (see World.next) to leave free, which is added to. Returns the edges of its outer walls, or null if it can't be done.
 */
export function raise(world, R, { x0, y0, x1, y1 }, below, rooms, name, keep) {
  const under = world.storeys[below], size = world.w * world.h, old = rooms[below];
  const cells = []; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) if (old[world.cell(i, j)]) cells.push([i, j]);
  const oldAt = (i, j) => world.inside(i, j) ? old[world.cell(i, j)] : 0, whole = p => p.edges.every(e => under.edge(e.dir, e.i, e.j)?.height === WALL.full);
  const pairs = wallsBetween(oldAt, x0, y0, x1, y1), area = new Map();
  for (const [i, j] of cells) area.set(oldAt(i, j), (area.get(oldAt(i, j)) ?? 0) + 1);

  // Rooms whose walls to what stays open to the sky are whole, and of those the largest group that hangs together
  let up = new Set(area.keys());
  if (up.size > 2 && R.chance(SETBACK)) up.delete(R.pick([...up]));
  for (let again = true; again;) {
    again = false;
    for (const p of pairs) if (up.has(p.a) !== up.has(p.b) && !whole(p)) { up.delete(p.a); up.delete(p.b); again = true; }
  }
  const joined = (list, ok) => { const to = new Map(), root = r => { while (to.has(r)) r = to.get(r); return r; }; for (const p of list) if (ok(p)) { const a = root(p.a), b = root(p.b); if (a !== b) to.set(a, b); } return root; };
  const inner = pairs.filter(p => up.has(p.a) && up.has(p.b)), part = joined(inner, () => true), sum = new Map();
  for (const r of up) sum.set(part(r), (sum.get(part(r)) ?? 0) + area.get(r));
  const best = [...sum].sort((a, b) => b[1] - a[1])[0]?.[0];
  up = new Set([...up].filter(r => part(r) === best));
  if (!up.size) return null;

  // Stairs, along a wall on the far side, where the camera sees them best; with a cell to get on and one to get off
  const doorBy = (s, i, j) => SIDES.some(([a, b]) => { const e = s.between(i, j, a, b); return e?.kind === "door"; });
  const above = world.storeys[below + 1] ?? null, free = (i, j) => under.empty(i, j) && !keep.has(below * size + world.cell(i, j));
  const places = [];
  for (const [i, j] of cells) for (const dir of ["n", "e"]) {
    const f = { i, j, dir }, all = world.steps(f, -1, FLIGHT), flight = world.steps(f), room = oldAt(i, j);
    if (!up.has(room) || !all.every(([a, b]) => oldAt(a, b) === room && free(a, b))) continue;
    if (flight.some(([a, b]) => under.edge("v", a, b) || under.edge("h", a, b) || doorBy(under, a, b))) continue;
    if (!flight.every(([a, b]) => { const e = dir === "n" ? under.edge("v", a + 1, b) : under.edge("h", a, b + 1); return e?.kind !== "door" && e?.height === WALL.full; })) continue;
    if (below && flight.some(([a, b]) => [-1, 0, 1].some(p => [-1, 0, 1].some(q => under.inside(a + p, b + q) && oldAt(a + p, b + q) && !under.floored[world.cell(a + p, b + q)])))) continue;   // clear of the stairs that come up here
    places.push(f);
  }
  if (!places.length) return null;
  const { i, j, dir } = R.pick(places), s = above ?? world.addStorey(), room = rooms[below + 1] ??= new Int32Array(size);

  // The rooms are those below, some of them made into one
  const one = joined(pairs.filter(p => up.has(p.a) && up.has(p.b)), p => !whole(p) || R.chance(MERGE)), names = new Map();
  for (const [a, b] of cells) {
    const r = oldAt(a, b), c = world.cell(a, b);
    if (!up.has(r)) continue;
    if (!names.has(one(r))) names.set(one(r), name());
    room[c] = names.get(one(r));
    s.floored[c] = 1;
  }
  const flight = world.addFlight(below, i, j, dir), gap = new Set(world.steps(flight).map(([a, b]) => world.cell(a, b)));
  for (const [a, b] of world.steps(flight, -1, FLIGHT - 1)) keep.add(below * size + world.cell(a, b));
  for (const [a, b] of world.steps(flight, -1, FLIGHT)) keep.add((below + 1) * size + world.cell(a, b));

  const roomAt = (a, b) => world.inside(a, b) ? room[world.cell(a, b)] : 0, walls = wallsBetween(roomAt, x0, y0, x1, y1);
  const byGap = e => gap.has(world.cell(e.i, e.j)) || gap.has(e.dir === "v" ? world.cell(e.i - 1, e.j) : world.cell(e.i, e.j - 1));
  const set = (e, more) => s.setEdge(e.dir, e.i, e.j, { ...s.edge(e.dir, e.i, e.j), ...more });
  for (const p of walls) { p.height = p.a && R.chance(COUNTER) ? WALL.waist : WALL.full; for (const e of p.edges) set(e, { height: p.height }); }
  const group = new Map(), root = r => { while (group.has(r)) r = group.get(r); return r; };
  for (const p of shuffle(R, walls.filter(p => p.a))) {
    const a = root(p.a), b = root(p.b);
    if (a === b && !R.chance(0.3)) continue;
    const some = middle(p.edges).filter(e => !byGap(e)), e = R.pick(some.length ? some : p.edges.filter(e => !byGap(e)));
    if (!e) continue;
    if (a !== b) group.set(a, b);
    if (p.height < WALL.full) s.setEdge(e.dir, e.i, e.j, null); else set(e, { kind: "door" });
  }
  const outer = walls.filter(p => !p.a);
  for (const e of outer.flatMap(p => middle(p.edges))) if (R.chance(WINDOW)) { set(e, { kind: "window" }); e.used = true; }
  return outer.flatMap(p => p.edges);
}

/** Draw the floors and stairs of a world. */
export function drawStoreys(batch, world) {
  const { object } = batch, group = (k, x, y) => { batch.group = world.storeys[k]?.block[world.cell(Math.floor(x), Math.floor(y))] ?? 0; };
  for (const b of world.boxes) if (b.slab) {   // they are ground, like that below
    group(b.storey, b.x0, b.y0);
    batch.object = GROUND;
    batch.add("cube", [b.x1 - b.x0, 0, 0], [0, b.y1 - b.y0, 0], [0, 0, b.z1 - b.z0], [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.z0], FLOOR);
  }
  batch.object = object;
  for (const b of world.boxes) if (b.step) { group(b.storey, b.x0 + 1e-6, b.y0 + 1e-6); batch.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, CONCRETE); }
  const W = 0.045, HIGH = 0.9;
  for (const f of world.flights) {
    // Posts and rails: up the open side of the stairs, and round the gap in the floor above. The other side is a wall
    const z = f.storey * STOREY, east = f.dir === "e", side = 0.03, p = (a, b) => east ? [f.i + a, f.j + b] : [f.i + b, f.j + a];
    const bar = (a, b, z0, z1) => { const [x, y] = p(a, b); batch.box(x - W / 2, y - W / 2, z0, x + W / 2, y + W / 2, z1, IRON); };
    const rail = (a0, b0, z0, a1, b1, z1) => {
      const [x0, y0] = p(a0, b0), [x1, y1] = p(a1, b1), l = Math.hypot(x1 - x0, y1 - y0), t = [(x1 - x0) / l, (y1 - y0) / l];
      batch.next();
      batch.add("cube", [t[1] * W, -t[0] * W, 0], [x1 - x0, y1 - y0, z1 - z0], [0, 0, W], [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], IRON);
    };
    const climb = a => z + a / FLIGHT * STOREY, tread = FLIGHT / RISERS;
    group(f.storey, f.i, f.j);
    const post = k => bar((k + 0.5) * tread, side, z + (k + 1) * STOREY / RISERS, climb((k + 0.5) * tread) + HIGH + W);
    post(0); post(4);
    const top = z + STOREY, bend = FLIGHT * (1 - HIGH / STOREY);   // where the handrail passes the floor above: from there on it goes with that
    rail(0.5 * tread, side, climb(0.5 * tread) + HIGH, bend, side, top);
    group(f.storey + 1, f.i, f.j);
    rail(bend, side, top, FLIGHT, side, top + HIGH);
    post(7);
    for (const a of [side, 1, 2, FLIGHT - side]) bar(a, side, top - 0.1, top + HIGH);
    bar(side, 1 - side, top - 0.1, top + HIGH);
    for (const h of [HIGH / 2, HIGH]) { rail(0, side, top + h, FLIGHT, side, top + h); rail(side, 0, top + h, side, 1, top + h); }
  }
  batch.group = 0;
}
