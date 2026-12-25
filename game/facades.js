import { WALL, THICK } from "../engine/world.js";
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
// Ornaments for the corner nearest the camera: how far the middle of each reaches from the middle of its cell, as in goth_conc.json
const ORNAMENTS = {
  scarab: [0.3, 0.63], projector: [0.3, 0.64], skyline: [0.3, 0.64], boiler: [0.3, 0.72], ringed: [0.3, 0.61], clustered: [0.3, 0.56], pier: [0.12, 0.59],
  herald: [0.3, 0.65], sentinel: [0.3, 0.66], eagle: [0.3, 0.66], winged: [0.3, 0.64]
};
const PLASTER = {   // the walls of a room
  paper: { wall: ["paper", "paper", "paper_2", "paper_2", "paper_3", "paper_4", "paper_5"], window: "paper_window", door: "paper_doorway" },
  lath: { wall: ["lath", "lath", "lath_2", "lath_3", "lath_4"], window: "window_lath", door: "doorway_lath" },
  plain: { wall: ["wall", "wall_2"], window: "window", door: "doorway" }
};

/**
 * Tiles for all full-height walls of a town: {name, x, y, turns, kind, short}[]. The camera only ever sees the south and west side of a
 * wall. So a wall is concrete or brick if there is street on that side, and the plaster of the room there if not, whatever is behind it.
 * Call it before world.build(): where a wall has come down it changes the shape of the last piece, and ornaments are added to the world's props.
 * room: for each cell the number of its room, 0 outdoors. buildings: {first, last} numbers of their rooms.
 */
export function dressWalls(world, room, buildings, seed) {
  const R = rng(seed * 31 + 7), tiles = [], looks = [], styles = [];
  for (const { first, last } of buildings) {
    const look = { brick: R.chance(BRICK), ...R.pick(CONCRETE), glass: R.pick(WINDOWS), every: R.int(3, 4), from: R.int(0, 3) };
    for (let n = first; n <= last; n++) { looks[n] = look; styles[n] = PLASTER[R.pick(["paper", "paper", "lath", "plain"])]; }
  }
  const at = (i, j) => world.inside(i, j) ? room[world.cell(i, j)] : OUTSIDE;
  const full = (dir, i, j) => { const e = world.edge(dir, i, j); return e?.height === WALL.full ? e : null; };
  const step = (dir, i, j, k) => dir === "v" ? [dir, i, j + k] : [dir, i + k, j];
  const facing = (dir, i, j) => dir === "v" ? at(i - 1, j) : at(i, j - 1);   // the room on the side in view
  const clear = cells => cells.every(([i, j]) => world.inside(i, j) && !world.crate[world.cell(i, j)]);
  const put = (name, dir, i, j, kind = dir === "h" ? KIND.wallX : KIND.wallY, short = false, n = 1) =>   // a tile's first cell is at the left, seen from the front
    tiles.push({ name, x: i + 0.5, y: j + (dir === "v" ? n - 0.5 : 0.5), turns: TURNS[dir], kind, short });
  const done = new Set();   // walls that are part of a tile already

  // Where a wall has come down, next to a lower one. Not where there is a post
  for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) for (const dir of ["v", "h"]) {
    const e = full(dir, i, j), after = step(dir, i, j, 1);
    if (e?.kind !== "wall" || world.post(i, j) || world.post(after[1], after[2])) continue;
    const start = !full(...step(dir, i, j, -1)), end = !full(...after);
    if (start === end) continue;
    const left = start === (dir === "h"), side = left ? "broken_left" : "broken_right", inside = facing(dir, i, j);
    world.setEdge(dir, i, j, { ...e, boxes: start ? [[0.38, 1, 0, WALL.full], [0.2, 0.38, 0, 0.9]] : [[0, 0.62, 0, WALL.full], [0.62, 0.8, 0, 0.9]] });
    put((inside ? "goth_conc_inner_" : looks[at(i, j)].brick ? "red_brick_" : "goth_conc_wall_") + side, dir, i, j);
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
    if (corner && plain && !inside) {
      let name = look.brick ? "red_brick_corner" : "goth_conc_corner";
      if (!look.brick && R.chance(0.7) && clear([[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]])) {
        const kind = R.pick(Object.keys(ORNAMENTS)), [from, to] = ORNAMENTS[kind], out = to - 0.5, deep = 0.5 - from, add = (x0, y0, x1, y1) => world.props.push({ x0: i + x0, y0: j + y0, z0: 0, x1: i + x1, y1: j + y1, z1: WALL.full });
        name += "_" + kind;
        add(-out, -out, 0, deep); add(0, -out, deep, 0);
        if (deep > THICK) add(THICK, THICK, deep, deep);
      }
      put(name, "v", i, j, kind);
      done.add("v" + i + "," + j).add("h" + i + "," + j);
    } else if (n && s && n.kind !== "door") through.add("v" + i + "," + j);
    else if (e && w && e.kind !== "door") through.add("h" + i + "," + j);
    else put(inside ? "goth_conc_post_plaster" : look.brick ? "red_brick_post" : R.chance(0.3) ? "goth_conc_post_cable" : "goth_conc_post", "v", i, j, kind);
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
        put("red_brick_round_window", dir, i, j, undefined, false, 2);
        world.props.push({ ...(dir === "v" ? { x0: i - 0.2, x1: i, y0: j1 - 0.21, y1: j1 + 0.21 } : { x0: i1 - 0.21, x1: i1 + 0.21, y0: j - 0.2, y1: j }), z0: 0.87, z1: 1.29 });
        done.add(next);
      } else set("red_brick_" + (e.kind === "door" ? "doorway" : e.kind === "window" ? "window_broken" : glazed && !short ? "window_frosted" : R.chance(0.2) ? "wall_2" : "wall"));
    } else set("goth_conc_wall_" + (e.kind === "door" ? "doorway" : e.kind === "window" ? "window_broken" : glazed && !short ? "window_" + look.glass : R.pick(!short && R.chance(0.12) ? look.some : look.most)));
  }
  return tiles;
}
