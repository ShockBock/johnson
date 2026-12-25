import { World, WALL } from "../engine/world.js";
import { rng } from "../engine/math.js";
import { dressWalls } from "./facades.js";
import { layGround, YARD_ZONE, ALLEY_ZONE, WALK_ZONE, ROAD_ZONE } from "./ground.js";

const NARROWEST = 6;   // the least a room may measure, in cells
const ARTERIAL = 7, LOCAL = 4, SIDEWALK = 3;   // widths of roads, and of the sidewalk on either side, in cells
const GROUND = 172, ROAD = 128, WALK = 186, ALLEY = 160, FLOOR = 200, YARD = 166;
const MARGIN = 2, SHORTEST = 20, SPREAD = 11;   // cells round the edge of the map, in the shortest side of a block, and the most added to it
const LOWER = [WALL.low, WALL.waist, WALL.waist, WALL.chest];

/** Build a town of roofless single-storey buildings. Returns {world, spawn: [x, y], people: [{x, y, kind, yaw}], buildings, roads: {x, y}, each [from, to][],
 * tiles for the full-height walls (see facades.js), ground: tiles for the ground (see ground.js)}. */
export function makeTown(seed, size = 140) {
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
    // Collect the edges between each pair of rooms.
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
    // Edges with the same wall carrying on at both ends, so openings keep off corners
    const middle = edges => {
      const has = new Set(edges.map(e => e.dir + e.i + "," + e.j));
      return edges.filter(e => e.dir === "v" ? has.has("v" + e.i + "," + (e.j - 1)) && has.has("v" + e.i + "," + (e.j + 1))
        : has.has("h" + (e.i - 1) + "," + e.j) && has.has("h" + (e.i + 1) + "," + e.j));
    };
    const ruined = R.chance(0.35);
    const outer = [], inner = [];
    for (const p of pairs.values()) {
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
    if (ruined) {   // knock runs of the plain outer wall down to lower heights
      let height = WALL.full;
      for (const e of outer.flatMap(p => p.edges)) {
        if (R.chance(0.3)) height = R.pick([WALL.full, WALL.full, ...LOWER]);
        if (!e.used && height < WALL.full) world.setEdge(e.dir, e.i, e.j, { ...world.edge(e.dir, e.i, e.j), height });
      }
    }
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
  const attempt = (place, undo, cells) => {
    place();
    const n = count(world.flood(si, sj));
    if (n < reach - cells) undo(); else reach = n;
  };
  for (let n = 0; n < 70; n++) {
    const dir = R.pick(["v", "h"]), i = R.int(3, size - 8), j = R.int(3, size - 8), run = R.int(2, 4), height = R.pick([WALL.low, WALL.waist, WALL.waist, WALL.chest]);
    const spots = Array.from({ length: run }, (_, k) => dir === "v" ? [i, j + k] : [i + k, j]);
    const under = world.shade[world.cell(i, j)];   // never across a curb
    if (under !== ROAD && under !== WALK) continue;
    const outdoors = ([a, b]) => [[0, 0], [-1, 0], [0, -1], [-1, -1], [1, 0], [0, 1], [1, 1], [1, -1], [-1, 1]].every(([p, q]) => world.shade[world.cell(a + p, b + q)] === under && !world.edge("v", a + p, b + q) && !world.edge("h", a + p, b + q));
    if (!spots.every(outdoors) || !farFromSpawn(i, j, 4)) continue;
    attempt(() => spots.forEach(([a, b]) => world.setEdge(dir, a, b, { height })), () => spots.forEach(([a, b]) => world.setEdge(dir, a, b, null)), 0);
  }
  for (let n = 0; n < 300; n++) {
    const i = R.int(1, size - 2), j = R.int(1, size - 2), c = world.cell(i, j);
    const byDoor = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => world.between(i, j, a, b)?.kind === "door");
    if (world.crate[c] || byDoor || !farFromSpawn(i, j, 4) || ([ROAD, WALK].includes(world.shade[c]) && R.chance(0.6))) continue;
    const height = R.pick([WALL.low, WALL.waist, WALL.waist, WALL.chest]);
    if (!world.level(i, j)) continue;   // not on a curb or a slope
    attempt(() => { world.crate[c] = height; }, () => { world.crate[c] = 0; }, 1);
  }
  const tiles = dressWalls(world, room, buildings, seed);
  const inLot = new Uint8Array(size * size);
  for (const [x0, y0, x1, y1] of lots) fill(x0, y0, x1, y1, (i, j) => { inLot[world.cell(i, j)] = 1; });
  const ground = layGround(world, (i, j) => { const c = world.cell(i, j); return world.road[c] ? ROAD_ZONE : inLot[c] ? YARD_ZONE : world.shade[c] === WALK ? WALK_ZONE : ALLEY_ZONE; }, room, { x: roadsX, y: roadsY }, seed);
  world.build();

  // People: bystanders and friends near the start, and bands of hostiles farther off
  const seen = world.flood(si, sj), people = [];
  const fits = (i, j) => world.inside(i, j) && seen[world.cell(i, j)] && !people.some(o => Math.hypot(o.x - i - 0.5, o.y - j - 0.5) < 1.6)
    && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => { const e = world.between(i, j, a, b); return e ? e.kind === "wall" : true; });
  const place = (kind, ci, cj, near, far) => {
    for (let tries = 0; tries < 300; tries++) {
      const i = Math.round(ci + (R() * 2 - 1) * far), j = Math.round(cj + (R() * 2 - 1) * far);
      if (Math.hypot(i - ci, j - cj) < near || !fits(i, j)) continue;
      people.push({ x: i + 0.5, y: j + 0.5, kind, yaw: R() * Math.PI * 2 });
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
  return { world, spawn: [si + 0.5, sj + 0.5], people, buildings, room, tiles, ground, roads: { x: roadsX, y: roadsY } };
}

const count = seen => seen.reduce((a, b) => a + b, 0);
