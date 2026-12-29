import { World } from "../engine/world.js";
import { rng } from "../engine/math.js";
import { layGround, YARD_ZONE, WALK_ZONE, ROAD_ZONE } from "./ground.js";
import { THINGS } from "./vault.js";
import { toPlace } from "./maps.js";

const SET = "police_station_", W = 64, H = 54;       // cells of the map
const ROAD = [8, 15], WALK = 3;                       // the road in front runs along x between these. WALK: how wide the sidewalks are
const FRONT = 21, SOUTH = 8, MIDDLE = 6, NORTH = 8;   // where the building begins, and how deep its rooms, corridor and back rooms are
const HOLED = 0.2;                                    // how many walls have a hole in their concrete: never two side by side
const TURNS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const BOARDS = new Set(["chief"]), DARK = new Set(["cell", "armory"]);   // rooms with floors of wood, and those without windows

// What each room gets, as far as there is room, and who is in it
const ROOMS = {
  lobby: { things: ["desk", "desk", "shelf"], people: ["townsperson"] }, squad: { things: ["desk", "desk", "desk", "locker", "shelf"], people: ["guard"] }, interview: { things: ["desk", "locker"], people: [] },
  cell: { things: ["cot", "sink"], people: [] }, armory: { things: ["locker", "locker", "shelf", "boxes"], people: [] }, chief: { things: ["desk", "shelf", "locker"], people: [] }, corridor: { things: ["boxes", "locker"], people: ["townsperson"] }
};

/** Cut a row of rooms {kind, x0, y0, x1, y1} from left to right: list of [kind, width]. */
const row = (list, x, y0, y1) => list.map(([kind, w]) => ({ kind, x0: x, y0, x1: x += w, y1 }));

/**
 * A derelict police station on a road, as a map (see maps.js), of the tiles in assets/police_station: lobby, squad room and interview room in front, cells, armory and the chief's office at the back,
 * and a corridor between them. The same seed gives the same one.
 */
export function policeMap(seed) {
  const R = rng(seed), flip = list => R.chance(0.5) ? list.reverse() : list, wing = R.int(6, 8), squad = R.int(10, 12), lobby = R.int(10, 12), wide = wing + squad + lobby;
  const cells = [6, 6, 6], left = wide - 18, armory = R.int(6, Math.max(6, left - 6)), back = [...cells.map(w => ["cell", w]), ...(left >= 12 ? [["armory", armory], ["chief", left - armory]] : [["armory", left]])];
  const x0 = Math.floor((W - wide) / 2), x1 = x0 + wide, y0 = FRONT, y1 = y0 + SOUTH + MIDDLE + NORTH, a = y0 + SOUTH, b = a + MIDDLE;
  const rooms = [...row(flip([["interview", wing], ["lobby", lobby], ["squad", squad]]), x0, y0, a), { kind: "corridor", x0, y0: a, x1, y1: b }, ...row(flip(back), x0, b, y1)];
  const objects = [], put = (t, i, j, r = 0, z = 0) => objects.push({ t, x: i + 0.5, y: j + 0.5, z, r: r & 3 });
  const room = new Int32Array(W * H), roomAt = (i, j) => room[j * W + i];
  rooms.forEach((o, k) => { for (let j = o.y0; j < o.y1; j++) for (let i = o.x0; i < o.x1; i++) room[j * W + i] = k + 1; });

  // Ground: a road with sidewalks, a paved way to the door, and desert
  const door = rooms.find(o => o.kind === "lobby"), mid = Math.floor((door.x0 + door.x1) / 2), earth = new World(W, H);
  for (let j = ROAD[0]; j < ROAD[1]; j++) for (let i = 0; i < W; i++) earth.road[earth.cell(i, j)] = 1;
  earth.sink();
  const zone = (i, j) => earth.road[earth.cell(i, j)] ? ROAD_ZONE : (j >= ROAD[0] - WALK && j < ROAD[1] + WALK) || (Math.abs(i - mid) < 3 && j < FRONT && j >= ROAD[1]) ? WALK_ZONE : YARD_ZONE;
  for (const g of layGround(earth, zone, room, { x: [], y: [ROAD] }, seed)) put(g.name, g.i, g.j, 0, earth.road[earth.cell(g.i, g.j)] ? -1 : 0);
  for (const o of rooms) for (let j = o.y0; j < o.y1; j++) for (let i = o.x0; i < o.x1; i++) put(BOARDS.has(o.kind) ? "wood_floor_brown_" + R.int(1, 8) : "cement_floor_" + R.int(1, 8), i, j, BOARDS.has(o.kind) ? 0 : R.int(0, 3));

  // Walls: {cell they stand on, side of it: r, rooms on both sides}. Outer ones stand outside, those between two rooms on the one to the south or west
  const walls = new Map(), key = (i, j, r) => [i, j, r].join();
  for (let j = y0 - 1; j <= y1; j++) for (let i = x0 - 1; i <= x1; i++) TURNS.forEach(([p, q], r) => {
    const here = roomAt(i, j), there = roomAt(i + p, j + q);
    if (here !== there && (here ? there && r < 2 : there)) walls.set(key(i, j, r), { i, j, r, rooms: [here, there], piece: "wall_" + R.pick(["1", "3"]) });
  });
  const step = (w, k) => walls.get(key(w.i - k * TURNS[w.r][1], w.j + k * TURNS[w.r][0], w.r));   // the k-th one on from it, to the left as seen from its cell
  const same = (w, o) => o && String(o.rooms) === String(w.rooms), plain = w => w?.piece.startsWith("wall_"), room4 = w => [-2, -1, 1, 2].every(k => same(w, step(w, k)) && plain(step(w, k))) && plain(w);
  /** A doorway between two columns, with a short wall on each side. */
  const open = w => { w.piece = "lintel"; const before = step(w, -1), after = step(w, 1); before.piece = "wall_short"; after.piece = "wall_short_left"; put(SET + "column", before.i, before.j, w.r); put(SET + "column", after.i, after.j, w.r + 3); };
  const between = (m, n) => [...walls.values()].filter(w => String([...w.rooms].sort((p, q) => p - q)) === String([m, n].sort((p, q) => p - q)));
  const corridor = rooms.findIndex(o => o.kind === "corridor") + 1, center = list => { const all = list.filter(room4); return all.length ? all[Math.floor(all.length / 2)] : null; };
  open(between(0, rooms.indexOf(door) + 1).filter(w => w.r === 1).find(w => w.i === mid));
  rooms.forEach((o, k) => { if (k + 1 !== corridor) open(o.kind === "lobby" || o.kind === "squad" ? center(between(k + 1, corridor)) : R.pick(between(k + 1, corridor).filter(room4))); });
  for (const w of walls.values()) if (plain(w) && R.chance(HOLED) && [-1, 1].every(k => !/_[24]$/.test(step(w, k)?.piece))) w.piece = "wall_" + R.pick(["2", "4"]);
  // Windows, where nobody is locked up
  rooms.forEach((o, k) => { if (!DARK.has(o.kind)) for (const w of between(0, k + 1)) if ((w.r & 1 ? w.i - x0 : w.j - y0) % 3 === 1 && room4(w)) w.piece = "window"; });
  for (const w of walls.values()) {
    const wall = w.r === 0 && walls.has(key(w.i, w.j, 1));   // it ends at one that stands on the same cell
    put(SET + (wall ? "wall_short" : w.piece), w.i, w.j, w.r);
  }
  [[x0 - 1, y0 - 1], [x1, y0 - 1], [x1, y1], [x0 - 1, y1]].forEach(([i, j], r) => put(SET + "column", i, j, r));
  put("start", mid, ROAD[1] + 1);

  // Furniture along walls that take no room from the cell, and people, where they leave a way to everything else
  const map = { name: null, kind: "urban", width: W, height: H, objects, plans: [] }, { world } = toPlace(map), count = () => world.flood(mid, ROAD[1] + 1).reduce((n, v) => n + v, 0);
  const clear = (i, j) => { const o = rooms[roomAt(i, j) - 1]; return !!o && world.empty(i, j) && TURNS.every(([p, q], r) => !walls.has(key(i, j, r)) && !(world.between(i, j, p, q)?.kind === "door")); };
  const taken = new Set();
  let free = count();
  const claim = list => {
    for (const [i, j] of list) world.taken[world.cell(i, j)] = 1;
    const now = count();
    if (now === free - list.length) { free = now; return true; }
    for (const [i, j] of list) world.taken[world.cell(i, j)] = 0;
    return false;
  };
  for (const o of rooms) {
    for (const name of ROOMS[o.kind].things) {
      const { size: [n, out], loose } = THINGS[name], spots = [];
      for (const r of loose ? [3, 2] : [3, 2, 1, 0]) {
        const [sx, sy] = r & 1 ? [n, out] : [out, n], edge = loose ? 1 : 0;
        for (let j = o.y0 + edge; j <= o.y1 - sy - edge; j++) for (let i = o.x0 + edge; i <= o.x1 - sx - edge; i++) {
          if (!loose && (r === 3 ? j !== o.y0 : r === 1 ? j !== o.y1 - sy : r === 2 ? i !== o.x0 : i !== o.x1 - sx)) continue;
          const list = Array.from({ length: sx * sy }, (_, k) => [i + k % sx, j + Math.floor(k / sx)]), [p, q] = TURNS[r];
          if (list.every(([x, y]) => clear(x, y) && (loose || world.between(x, y, p, q)?.kind === "wall"))) spots.push({ i, j, r, list });
        }
      }
      for (let t = 0; t < 8 && spots.length; t++) {
        const [s] = spots.splice(R.int(0, spots.length - 1), 1);
        if (!claim(s.list)) continue;
        put("thing_" + name, s.i, s.j, s.r);
        break;
      }
    }
    for (const kind of ROOMS[o.kind].people) for (let t = 0; t < 60; t++) {
      const i = R.int(o.x0 + 1, o.x1 - 2), j = R.int(o.y0 + 1, o.y1 - 2);
      if (!clear(i, j) || taken.has(key(i, j, 0))) continue;
      taken.add(key(i, j, 0)); put("person_" + kind, i, j, R.int(0, 3));
      break;
    }
  }
  return map;
}

/** The same as a place to play in, as makeTown() returns it. */
export const makePolice = seed => toPlace(policeMap(seed));
