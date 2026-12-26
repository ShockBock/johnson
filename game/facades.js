import { WALL, THICK, BODY } from "../engine/world.js";
import { KIND, wallKind } from "../engine/renderer.js";
import { rng } from "../engine/math.js";

const BRICK = 0.4;                      // how many buildings are of brick; the rest are concrete
const TURNS = { h: 3, v: 2 };           // a wall along the south side of its cell, and along the west side
const OUTSIDE = 0, WINDOWS = ["amber", "frosted", "frosted", "red"];

// What the outside of a concrete building is made of, most of it, and what turns up in it now and then
const CONCRETE = [
  { most: ["panel", "panel_2"], some: ["panel_rust", "slit", "grille", "speaker"] },
  { most: ["plain", "plain", "plain_2"], some: ["cracked", "cracked", "timber", "speaker"] },
  { most: ["blocks"], some: ["slit", "grille", "timber"] }
];
// Ornaments for the corners of concrete buildings: from where to where each is solid, from the middle of its cell, as in goth_conc.json
const ORNAMENTS = {
  scarab: [0.3, 0.63], projector: [0.3, 0.64], skyline: [0.3, 0.64], boiler: [0.3, 0.72], ringed: [0.3, 0.61], clustered: [0.3, 0.56], pier: [0.12, 0.59],
  herald: [0.3, 0.65], sentinel: [0.3, 0.66], eagle: [0.3, 0.66], winged: [0.3, 0.64]
};
const LANE = 0.5 - THICK - BODY;   // how far a wall on the north or east side may stick out before people can't walk past it along the middle of the cells
const OUTWARD = { "1,1": 0, "-1,1": 1, "-1,-1": 2, "1,-1": 3 };   // quarter turns for a corner that points this way
const PLASTER = {   // the walls of a room
  paper: { wall: ["paper", "paper", "paper_2", "paper_2", "paper_3", "paper_4", "paper_5"], window: "paper_window", door: "paper_doorway" },
  lath: { wall: ["lath", "lath", "lath_2", "lath_3", "lath_4"], window: "window_lath", door: "doorway_lath" },
  plain: { wall: ["wall", "wall_2"], window: "window", door: "doorway" }
};

/**
 * Tiles for all full-height walls of a town: {name, x, y, z, turns, kind, short, storey}[]. The camera only ever sees the south and west side of a
 * wall. So a wall is concrete or brick if there is street on that side, and the plaster of the room there if not, whatever is behind it.
 * Every corner of a concrete building that points outward has the same ornament, on all its storeys.
 * Call it before world.build(): where a wall has come down it changes the shape of the last piece. At corners with ornaments ruined walls stand up again, crates make way, and
 * the ornaments are added to the world's props.
 * rooms: for each storey and each cell of it the number of its room, 0 outdoors. buildings: {first, last, upper: [first, last][]} numbers of their rooms, on the ground and above.
 */
export function dressWalls(world, rooms, buildings, seed) {
  let R = rng(seed * 31 + 7);
  const O = rng(seed * 31 + 9);
  const tiles = [], looks = [], styles = [];
  for (const { first, last } of buildings) {
    const look = { brick: R.chance(BRICK), ...R.pick(CONCRETE), glass: R.pick(WINDOWS), every: R.int(3, 4), from: R.int(0, 3) };
    if (!look.brick) look.ornament = O.pick(Object.keys(ORNAMENTS));
    for (let n = first; n <= last; n++) { looks[n] = look; styles[n] = PLASTER[R.pick(["paper", "paper", "lath", "plain"])]; }
  }
  const { props } = world;
  dress(world, rooms[0]);
  R = rng(seed * 31 + 8);
  for (const { first, upper = [] } of buildings) for (const [a, b] of upper) for (let n = a; n <= b; n++) { looks[n] = looks[first]; styles[n] = PLASTER[R.pick(["paper", "paper", "lath", "plain"])]; }
  for (const s of world.storeys.slice(1)) dress(s, rooms[s.storey]);
  return tiles;

  function dress(world, room) {   // one storey
    const brick = world.storey ? "red_brick_upper_" : "red_brick_";   // those above have no plinth
    const at = (i, j) => world.inside(i, j) ? room[world.cell(i, j)] : OUTSIDE;
    const full = (dir, i, j) => { const e = world.edge(dir, i, j); return e?.height === WALL.full ? e : null; };
    const step = (dir, i, j, k) => dir === "v" ? [dir, i, j + k] : [dir, i + k, j];
    const facing = (dir, i, j) => dir === "v" ? at(i - 1, j) : at(i, j - 1);   // the room on the side in view
    // The corners that get an ornament: which way they point
    const corners = new Map();
    for (let j = 0; j <= world.h; j++) for (let i = 0; i <= world.w; i++) {
      const around = [[-1, -1], [0, -1], [-1, 0], [0, 0]].filter(([a, b]) => at(i + a, j + b)), [[a, b] = []] = around, look = around.length === 1 && looks[at(i + a, j + b)];
      if (!look?.ornament) continue;
      const x = a ? 1 : -1, y = b ? 1 : -1, stand = (dir, p, q) => { const e = world.edge(dir, p, q); if (e?.kind === "wall" && e.height < WALL.full) world.setEdge(dir, p, q, { ...e, height: WALL.full }); };
      for (const k of [0, 1]) { stand("v", i, j + b - y * k); stand("h", i + a - x * k, j); }
      if (world.post(i, j)?.height === WALL.full) corners.set(i + "," + j, { x, y, look });
    }
    // One of them: with both its walls if they stand on its cell, as at the near corner. What sticks out and sticks in is solid
    const adorn = (i, j, { x, y, look }, whole, kind) => {
      const [from, to] = ORNAMENTS[look.ornament], out = to - 0.5, deep = 0.5 - from, cx = i + (x > 0 ? THICK : 0), cy = j + (y > 0 ? THICK : 0);
      const ox = x > 0 ? Math.min(out, LANE) : out, oy = y > 0 ? Math.min(out, LANE) : out, within = Math.min(deep, 0.5 - BODY);
      const add = (u0, v0, u1, v1) => props.push({ x0: Math.min(cx + x * u0, cx + x * u1), x1: Math.max(cx + x * u0, cx + x * u1), y0: Math.min(cy + y * v0, cy + y * v1), y1: Math.max(cy + y * v0, cy + y * v1), z0: world.z, z1: world.z + WALL.full, storey: world.storey });
      add(0, -deep, ox, oy); add(-deep, 0, 0, oy);
      if (deep > THICK) add(-within, -within, -THICK, -THICK);
      for (const p of [i - 1, i]) for (const q of [j - 1, j]) if (world.inside(p, q) && (deep > THICK || !at(p, q))) world.crate[world.cell(p, q)] = 0;
      tiles.push({ name: "goth_conc_corner_" + look.ornament, x: cx - x / 2, y: cy - y / 2, z: world.z, turns: OUTWARD[x + "," + y], kind, short: false, pillar: whole ? 0 : deep, storey: world.storey });
    };
    const clear = cells => cells.every(([i, j]) => world.inside(i, j) && !world.crate[world.cell(i, j)]);
    const put = (name, dir, i, j, kind = dir === "h" ? KIND.wallX : KIND.wallY, short = false, n = 1) =>   // a tile's first cell is at the left, seen from the front
      tiles.push({ name, x: i + 0.5, y: j + (dir === "v" ? n - 0.5 : 0.5), z: world.z, turns: TURNS[dir], kind, short, storey: world.storey });
    const done = new Set();   // walls that are part of a tile already

    // Where a wall has come down, next to a lower one. Not where there is a post
    for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) for (const dir of ["v", "h"]) {
      const e = full(dir, i, j), after = step(dir, i, j, 1);
      if (e?.kind !== "wall" || world.post(i, j) || world.post(after[1], after[2])) continue;
      const start = !full(...step(dir, i, j, -1)), end = !full(...after);
      if (start === end) continue;
      const left = start === (dir === "h"), side = left ? "broken_left" : "broken_right", inside = facing(dir, i, j);
      world.setEdge(dir, i, j, { ...e, boxes: start ? [[0.38, 1, 0, WALL.full], [0.2, 0.38, 0, 0.9]] : [[0, 0.62, 0, WALL.full], [0.62, 0.8, 0, 0.9]] });
      put((inside ? "goth_conc_inner_" : looks[at(i, j)].brick ? brick : "goth_conc_wall_") + side, dir, i, j);
      done.add(dir + i + "," + j);
    }

    // Posts, and corners that have both walls in one cell
    const through = new Set();   // walls that carry on over the place of a post
    for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) {
      const post = world.post(i, j);
      if (post?.height !== WALL.full) continue;
      const n = full("v", i, j), e = full("h", i, j), plain = [n, e].every(o => o?.kind === "wall"), kind = wallKind(post);
      const w = world.edge("h", i - 1, j), s = world.edge("v", i, j - 1), corner = !w && !s;
      const look = looks[at(i, j) || at(i - 1, j) || at(i, j - 1) || at(i - 1, j - 1)];
      const inside = !w ? at(i - 1, j) : !s ? at(i, j - 1) : OUTSIDE;   // what the post faces, if any of it can be seen
      const both = corner && plain && !inside, ornate = corners.get(i + "," + j);
      if (both) done.add("v" + i + "," + j).add("h" + i + "," + j);
      if (ornate) adorn(i, j, ornate, both, kind);
      else if (both) put(look.brick ? brick + "corner" : "goth_conc_corner", "v", i, j, kind);
      else if (n && s && n.kind !== "door") through.add("v" + i + "," + j);
      else if (e && w && e.kind !== "door") through.add("h" + i + "," + j);
      else put(inside ? "goth_conc_post_plaster" : look.brick ? brick + "post" : R.chance(0.3) ? "goth_conc_post_cable" : "goth_conc_post", "v", i, j, kind);
    }

    for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) for (const dir of ["v", "h"]) {
      const e = full(dir, i, j), id = dir + i + "," + j, inside = facing(dir, i, j), k = dir === "v" ? j : i;
      if (!e || done.has(id)) continue;
      const short = !!world.post(i, j) && !through.has(id), set = name => put(name, dir, i, j, undefined, short);
      if (inside) { const s = styles[inside]; set("goth_conc_inner_" + (e.kind === "wall" ? R.pick(s.wall) : s[e.kind])); continue; }
      const look = looks[at(i, j)], glazed = (k + look.from) % look.every === 0;   // windows with glass, at even distances
      if (look.brick) {
        const [, i1, j1] = step(dir, i, j, 1), next = dir + i1 + "," + j1;
        if (e.kind === "wall" && !short && R.chance(0.05) && full(dir, i1, j1)?.kind === "wall" && !done.has(next) && !world.post(i1, j1) && !facing(dir, i1, j1)
          && clear(dir === "v" ? [[i - 1, j], [i - 1, j1]] : [[i, j - 1], [i1, j - 1]])) {
          put(brick + "round_window", dir, i, j, undefined, false, 2);
          props.push({ ...(dir === "v" ? { x0: i - 0.2, x1: i, y0: j1 - 0.21, y1: j1 + 0.21 } : { x0: i1 - 0.21, x1: i1 + 0.21, y0: j - 0.2, y1: j }), z0: world.z + 0.87, z1: world.z + 1.29, storey: world.storey });
          done.add(next);
        } else set(brick + (e.kind === "door" ? "doorway" : e.kind === "window" ? "window_broken" : glazed && !short ? "window_frosted" : R.chance(0.2) ? "wall_2" : "wall"));
      } else set("goth_conc_wall_" + (e.kind === "door" ? "doorway" : e.kind === "window" ? "window_broken" : glazed && !short ? "window_" + look.glass : R.pick(!short && R.chance(0.12) ? look.some : look.most)));
    }
  }
}
