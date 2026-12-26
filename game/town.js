import { World, WALL, STOREY } from "../engine/world.js";
import { rng } from "../engine/math.js";
import { dressWalls } from "./facades.js";
import { layFloors } from "./floors.js";
import { raise, wallsBetween, middle, crumble } from "./storeys.js";
import { layGround, YARD_ZONE, ALLEY_ZONE, WALK_ZONE, ROAD_ZONE } from "./ground.js";

const NARROWEST = 6;   // the least a room may measure, in cells
const ARTERIAL = 7, LOCAL = 4, SIDEWALK = 3;   // widths of roads, and of the sidewalk on either side, in cells
const GROUND = 172, ROAD = 128, WALK = 186, ALLEY = 160, FLOOR = 200, YARD = 166;
const MARGIN = 2, SHORTEST = 20, SPREAD = 11;   // cells round the edge of the map, in the shortest side of a block, and the most added to it
const HIGHER = [0.7, 0.5];   // chances of a second storey, and of each one after that
const LOWER = [WALL.low, WALL.waist, WALL.waist, WALL.chest];

/** Build a town of roofless buildings, up to `tallest` storeys high. Returns {world, spawn: [x, y], people: [{x, y, z, kind, yaw}], buildings: {x0, y0, x1, y1,
 * storeys, and as in facades.js}[], room and rooms: the room of each cell on the ground and on every storey, roads: {x, y}, each [from, to][],
 * tiles for the full-height walls (see facades.js), ground: tiles for the ground (see ground.js), floors: those indoors (see floors.js)}. */
export function makeTown(seed, size = 140, tallest = 3) {
  const R = rng(seed), world = new World(size, size);
  const room = new Int32Array(size * size);   // 0 outdoors, otherwise a room number unique in the town
  const buildings = [];
  let rooms = 0;

  // Streets cut the map into blocks, blocks into lots, and each lot gets one building.
  // Each way there are an arterial road, most often in the middle, and two local ones.
  const plan = () => {
    const wide = R.pick([0, 1, 1, 1, 2]), widths = [0, 1, 2].map(k => k === wide ? ARTERIAL : LOCAL), blocks = [], roads = [];
    let spare = size - 2 * MARGIN - widths.reduce((a, w) => a + w + 2 * SIDEWALK, 0) - 4 * SHORTEST, at = MARGIN;
    widths.concat(0).forEach((w, k) => {
      const more = k === 3 ? spare : R.int(Math.max(0, spare - (3 - k) * SPREAD), Math.min(SPREAD, spare)), end = at + SHORTEST + more;
      spare -= more;
      blocks.push([at, end]);
      if (w) roads.push([end + SIDEWALK, end + SIDEWALK + w]);
      at = end + w + 2 * SIDEWALK;
    });
    return { blocks, roads };
  };
  const { blocks: cols, roads: roadsX } = plan(), { blocks: rows, roads: roadsY } = plan(), lots = [];
  const on = (list, a, more = 0) => list.some(([from, to]) => a >= from - more && a < to + more);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const c = world.cell(i, j), road = on(roadsX, i) || on(roadsY, j);
    world.road[c] = road ? 1 : 0;
    world.shade[c] = road ? ROAD : on(roadsX, i, SIDEWALK) || on(roadsY, j, SIDEWALK) ? WALK : ALLEY;
  }
  world.sink();
  const split = (x0, y0, x1, y1) => {
    const w = x1 - x0, h = y1 - y0, wide = w >= h;
    if (Math.max(w, h) < 26 || (Math.max(w, h) < 30 && R.chance(0.35))) { lots.push([x0, y0, x1, y1]); return; }
    const cut = R.int(12, (wide ? w : h) - 14);   // leaves a 2 m alley
    if (wide) { split(x0, y0, x0 + cut, y1); split(x0 + cut + 2, y0, x1, y1); }
    else { split(x0, y0, x1, y0 + cut); split(x0, y0 + cut + 2, x1, y1); }
  };
  for (const [x0, x1] of cols) for (const [y0, y1] of rows) split(x0, y0, x1, y1);

  const fill = (x0, y0, x1, y1, f) => { for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) f(i, j); };
  const roomAt = (i, j) => world.inside(i, j) ? room[world.cell(i, j)] : 0;

  for (const [lx0, ly0, lx1, ly1] of lots) {
    fill(lx0, ly0, lx1, ly1, (i, j) => { world.shade[world.cell(i, j)] = GROUND; });
    const x0 = lx0 + R.int(1, 3), y0 = ly0 + R.int(1, 3), x1 = lx1 - R.int(2, 3), y1 = ly1 - R.int(2, 3);   // the far walls stand on the cells beyond, clear of the fence
    const first = rooms + 1;
    // Rooms by repeated halving
    const divide = (a, b, c, d) => {
      const w = c - a, h = d - b, wide = w > h || (w === h && R.chance(0.5)), n = wide ? w : h;
      if (n < 2 * NARROWEST || (w * h < 120 && R.chance(0.5))) { rooms++; fill(a, b, c, d, (i, j) => { room[world.cell(i, j)] = rooms; }); return; }
      const cut = R.int(NARROWEST, n - NARROWEST);
      if (wide) { divide(a, b, a + cut, d); divide(a + cut, b, c, d); } else { divide(a, b, c, b + cut); divide(a, b + cut, c, d); }
    };
    divide(x0, y0, x1, y1);
    if (R.chance(0.55) && rooms - first >= 2) {   // leave a corner room out for an L-shaped plan
      const gone = roomAt(R.pick([x0, x1 - 1]), R.pick([y0, y1 - 1]));
      fill(x0, y0, x1, y1, (i, j) => { if (roomAt(i, j) === gone) room[world.cell(i, j)] = 0; });
    }
    fill(x0, y0, x1, y1, (i, j) => { if (roomAt(i, j)) world.shade[world.cell(i, j)] = FLOOR; });
    buildings.push({ x0, y0, x1, y1, first, last: rooms });

    wallBuilding(x0, y0, x1, y1);
    if (R.chance(0.6)) fence(lx0, ly0, lx1, ly1);
  }

  function wallBuilding(x0, y0, x1, y1) {
    const ruined = R.chance(0.35);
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
    for (const p of shuffle(inner)) {
      const a = root(p.a), b = root(p.b);
      if (a === b && !R.chance(0.3)) continue;
      if (a !== b) group.set(a, b);
      const options = middle(p.edges);
      door(R.pick(options.length ? options : p.edges));
    }
    const wall = outer.flatMap(p => middle(p.edges));
    for (let n = R.int(2, 3); n > 0; n--) { const e = R.pick(wall.filter(e => !e.used)); if (e) door(e); }
    for (const e of wall) if (!e.used && R.chance(0.34)) { world.setEdge(e.dir, e.i, e.j, { ...world.edge(e.dir, e.i, e.j), kind: "window" }); e.used = true; }
    if (ruined) crumble(R, world, outer.flatMap(p => p.edges), LOWER);
  }

  // A low wall round the lot, with gates. All of it stands on the lot's own cells
  function fence(x0, y0, lx1, ly1) {
    const x1 = lx1 - 1, y1 = ly1 - 1;
    const height = R.pick(LOWER), edges = [];
    for (let i = x0; i < x1; i++) edges.push(["h", i, y0], ["h", i, y1]);
    for (let j = y0; j < y1; j++) edges.push(["v", x0, j], ["v", x1, j]);
    fill(x0, y0, x1, y1, (i, j) => { if (!roomAt(i, j)) world.shade[world.cell(i, j)] = YARD; });
    for (const [dir, i, j] of edges) world.setEdge(dir, i, j, { height });
    for (let n = R.int(2, 4); n > 0; n--) {
      const [dir, i, j] = R.pick(edges);
      for (let k = 0; k < 2; k++) if (dir === "v" ? j + k < y1 : i + k < x1) world.setEdge(dir, dir === "h" ? i + k : i, dir === "v" ? j + k : j, null);
    }
  }

  function shuffle(list) { for (let i = list.length - 1; i > 0; i--) { const k = R.int(0, i); [list[i], list[k]] = [list[k], list[i]]; } return list; }

  // Upper storeys, one after another. What they are is drawn apart, so that the ground stays as it is
  const U = rng(seed * 17 + 3), storeys = [room], keep = new Set(), nodes = size * size;
  for (const [n, b] of buildings.entries()) {
    b.storeys = 1; b.upper = [];
    for (let walls = null; ; b.storeys++) {
      const from = rooms + 1, next = b.storeys < tallest && U.chance(HIGHER[Math.min(b.storeys, HIGHER.length) - 1]) ? raise(world, U, b, b.storeys - 1, storeys, () => ++rooms, keep) : null;
      if (!next) { if (walls && U.chance(0.35)) crumble(U, world.storeys[b.storeys - 1], walls, LOWER); break; }
      walls = next;
      b.upper.push([from, rooms]);
      // One block for each storey, with the walls on the far sides and what sticks out
      const s = world.storeys[b.storeys];
      fill(b.x0 - 1, b.y0 - 1, b.x1 + 1, b.y1 + 1, (i, j) => { s.block[world.cell(i, j)] = 1 + n * (tallest - 1) + b.storeys - 1; });
    }
  }

  // Round the edge of the map. The far sides stand on the last row and column of cells, and shut them off
  const last = size - 1;
  for (let k = 0; k < last; k++) for (const at of [0, last]) {
    world.setEdge("h", k, at, { height: WALL.waist }); world.setEdge("v", at, k, { height: WALL.waist });
  }

  // Start in the street crossing nearest the middle
  const nearest = list => list.map(([from, to]) => (from + to) / 2).reduce((a, b) => Math.abs(b - size / 2) < Math.abs(a - size / 2) ? b : a);
  const spawn = [nearest(roadsX), nearest(roadsY)], si = Math.floor(spawn[0]), sj = Math.floor(spawn[1]);
  const farFromSpawn = (i, j, d) => Math.hypot(i - si, j - sj) > d;

  // Loose cover: straight bits of wall in the open, and crates. Anything that shuts off a cell is taken back.
  let reach = count(world.flood(si, sj));
  const attempt = (place, undo) => {
    place();
    const n = count(world.flood(si, sj));
    if (n < reach) undo(); else reach = n;
  };
  // Do the cells around one that is to be filled still reach each other by a short way? If not, look again with all of them
  const crate = (k, i, j, height) => {
    const s = world.storeys[k], c = world.cell(i, j), beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => world.next(k, i, j, a, b)).filter(n => n >= 0);
    s.crate[c] = height;
    const seen = new Set(beside.slice(0, 1)), queue = [...seen];
    while (queue.length) {
      const at = queue.pop(), l = Math.floor(at / nodes), x = at % size, y = Math.floor(at % nodes / size);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = world.next(l, x, y, a, b);
        if (n < 0 || seen.has(n) || Math.abs(x + a - i) > 3 || Math.abs(y + b - j) > 3) continue;
        seen.add(n); queue.push(n);
      }
    }
    if (beside.every(n => seen.has(n)) || count(world.flood(si, sj)) >= reach - 1) reach--; else s.crate[c] = 0;
  };
  for (let n = 0; n < 70; n++) {
    const dir = R.pick(["v", "h"]), i = R.int(3, size - 8), j = R.int(3, size - 8), run = R.int(2, 4), height = R.pick([WALL.low, WALL.waist, WALL.waist, WALL.chest]);
    const spots = Array.from({ length: run }, (_, k) => dir === "v" ? [i, j + k] : [i + k, j]);
    const under = world.shade[world.cell(i, j)];   // never across a curb
    if (under !== ROAD && under !== WALK) continue;
    const outdoors = ([a, b]) => [[0, 0], [-1, 0], [0, -1], [-1, -1], [1, 0], [0, 1], [1, 1], [1, -1], [-1, 1]].every(([p, q]) => world.shade[world.cell(a + p, b + q)] === under && !world.edge("v", a + p, b + q) && !world.edge("h", a + p, b + q));
    if (!spots.every(outdoors) || !farFromSpawn(i, j, 4)) continue;
    attempt(() => spots.forEach(([a, b]) => world.setEdge(dir, a, b, { height })), () => spots.forEach(([a, b]) => world.setEdge(dir, a, b, null)));
  }
  for (let n = 0; n < 300; n++) {
    const i = R.int(1, size - 2), j = R.int(1, size - 2), c = world.cell(i, j);
    const byDoor = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => world.between(i, j, a, b)?.kind === "door");
    if (world.crate[c] || keep.has(c) || byDoor || !farFromSpawn(i, j, 4) || ([ROAD, WALK].includes(world.shade[c]) && R.chance(0.6))) continue;
    const height = R.pick([WALL.low, WALL.waist, WALL.waist, WALL.chest]);
    if (!world.level(i, j)) continue;   // not on a curb or a slope
    crate(0, i, j, height);
  }
  for (const b of buildings) for (let k = 1; k < b.storeys; k++) for (let n = (b.x1 - b.x0) * (b.y1 - b.y0) / 50; n > 0; n--) {
    const s = world.storeys[k], i = U.int(b.x0, b.x1 - 1), j = U.int(b.y0, b.y1 - 1);
    if (!s.empty(i, j) || keep.has(k * nodes + world.cell(i, j)) || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => s.between(i, j, a, b)?.kind === "door")) continue;
    crate(k, i, j, U.pick(LOWER));
  }
  const tiles = dressWalls(world, storeys, buildings, seed);
  const inLot = new Uint8Array(size * size);
  for (const [x0, y0, x1, y1] of lots) fill(x0, y0, x1, y1, (i, j) => { inLot[world.cell(i, j)] = 1; });
  const ground = layGround(world, (i, j) => { const c = world.cell(i, j); return world.road[c] ? ROAD_ZONE : inLot[c] ? YARD_ZONE : world.shade[c] === WALK ? WALK_ZONE : ALLEY_ZONE; }, room, { x: roadsX, y: roadsY }, seed);
  const floors = layFloors(world, storeys, buildings, seed);
  world.build();

  // People: bystanders and friends near the start, and bands of hostiles farther off
  const seen = world.flood(si, sj), people = [];
  const fits = (i, j, k = 0) => world.inside(i, j) && seen[k * nodes + world.cell(i, j)] && world.storeys[k].empty(i, j) && !keep.has(k * nodes + world.cell(i, j)) && !people.some(o => o.z === k * STOREY && Math.hypot(o.x - i - 0.5, o.y - j - 0.5) < 1.6)
    && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => { const e = world.storeys[k].between(i, j, a, b); return e ? e.kind === "wall" : true; });
  const place = (kind, ci, cj, near, far, k = 0, Q = R) => {
    for (let tries = 0; tries < 300; tries++) {
      const i = Math.round(ci + (Q() * 2 - 1) * far), j = Math.round(cj + (Q() * 2 - 1) * far);
      if (Math.hypot(i - ci, j - cj) < near || !fits(i, j, k)) continue;
      people.push({ x: i + 0.5, y: j + 0.5, z: k * STOREY, kind, yaw: Q() * Math.PI * 2 });
      return true;
    }
    return false;
  };
  for (const kind of ["guard", "guard", "townsperson", "townsperson"]) place(kind, si, sj, 3, 10);
  for (let n = 0; n < 8; n++) place("townsperson", size / 2, size / 2, 14, size / 2 - 3);
  for (let bands = 0, tries = 0; bands < 8 && tries < 400; tries++) {
    const i = R.int(4, size - 5), j = R.int(4, size - 5), d = Math.hypot(i - si, j - sj);
    if (d < 19 || (bands < 2 && d > 34) || people.some(o => o.band && Math.hypot(o.x - i, o.y - j) < 18) || !fits(i, j)) continue;
    const from = people.length;
    for (const kind of R.pick([["raider", "raider", "thug"], ["thug", "thug"], ["raider", "gunner"], ["raider", "thug", "gunner"]])) place(kind, i, j, 0, 4);
    bands++;
    for (const p of people.slice(from)) p.band = bands;
  }
  // Some upper storeys have people of their own: hostile ones only well away from the start
  let band = 100;
  for (const b of buildings) for (let k = 1; k < b.storeys; k++) {
    if (!U.chance(0.45)) continue;
    const ci = (b.x0 + b.x1) / 2, cj = (b.y0 + b.y1) / 2, from = people.length, calm = Math.hypot(ci - si, cj - sj) < 30 || U.chance(0.4);
    for (const kind of calm ? ["townsperson"] : U.pick([["raider"], ["thug", "thug"], ["raider", "thug"]])) place(kind, ci, cj, 0, Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2, k, U);
    if (!calm) { band++; for (const p of people.slice(from)) p.band = band; }
  }
  return { world, rooms: storeys, spawn: [si + 0.5, sj + 0.5], people, buildings, room, tiles, ground, floors, roads: { x: roadsX, y: roadsY } };
}

const count = seen => { let n = 0; for (const v of seen) n += v; return n; };
