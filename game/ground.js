import { STEP } from "../engine/world.js";
import { rng } from "../engine/math.js";

// What is around: how readily open ground shows there depends on it
export const YARD_ZONE = 0, ALLEY_ZONE = 1, WALK_ZONE = 2, ROAD_ZONE = 3;
const EDGE_ZONE = 4;                                    // where a lot meets what is outside it
const SHOWS = [1, 0.42, 0.37, 0.29, 0.5], CRACKS = 0.44;   // open ground, and cracks in it, where the noise is below this

export const CURB = "curb", PAVING = 186;   // the plain block, see assets.js, and its shade of grey

/** The .json of a set of tiles. */
export const readSet = async set => {
  const url = new URL(`../assets/${set}/${set}.json`, import.meta.url);
  if (url.protocol === "file:") return JSON.parse((await import("node:fs")).readFileSync(url));   // the tests
  const r = await fetch(url);
  if (!r.ok) throw new Error("Can't load " + url);
  return r.json();
};
const [desert, road] = await Promise.all(["desert", "road"].map(readSet));
/** Names of the tiles of a set for each combination of corners. */
const sorted = ({ assets }) => { const out = {}; for (const [name, a] of Object.entries(assets)) (out[a.corners] ??= []).push(name); return out; };
const DESERT = sorted(desert), ROAD = sorted(road);

// The manifests don't say what these are for
const ASPHALT = "road_02", GUTTERS = ["road_01", "road_03", "road_04", "road_05", "road_09"];   // gutters are for putting down by hand
// Yellow lines, along x and along y: whole, and worn off toward one side
const LINES = {}, FADES = {};
for (const [name, a] of Object.entries(road.assets)) if (a.fades) (FADES[a.fades] ??= []).push(name); else if (a.line) LINES[a.line] = name;
const GRIMY = "road_08";   // brown all over, so it stands out as a square: not used
const WORN = ROAD["0000"].filter(n => ![ASPHALT, GRIMY, ...GUTTERS].includes(n) && !road.assets[n].line);
const PLAIN_ROAD = 0.965;   // how many are the plain ones
const BARE = 0.36, NEAR = 0.05;   // paint has worn off where its noise is below this, and where open ground is this close to showing
const SCUFFED = 0.5, SHORTEST = 3;   // how many lines are worn where they end at a crossing, and the shortest bit of line that is left, in cells

/** Smooth noise from 0 to 1, with patches of about `size` cells and a ragged edge. */
function noise(seed, size) {
  const at = (i, j, k) => { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed + k, 1274126177); n = Math.imul(n ^ n >>> 13, 1103515245); n = Math.imul(n ^ n >>> 15, 1911520717); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const smooth = t => t * t * (3 - 2 * t);
  const layer = (x, y, k) => {
    const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j);
    return (at(i, j, k) * (1 - u) + at(i + 1, j, k) * u) * (1 - v) + (at(i, j + 1, k) * (1 - u) + at(i + 1, j + 1, k) * u) * v;
  };
  return (x, y) => 0.75 * layer(x / size, y / size, 0) + 0.25 * layer(x / size * 2.7, y / size * 2.7, 1);
}

/**
 * The tiles that fit a cell, going by its corners: {set, names, key}. names is undefined if there is none. All that isn't road or open ground is a curb: a plain block for now.
 */
export function fitting(world, i, j) {
  const dirt = world.corners(world.dirt, i, j), key = dirt.join("");
  if (dirt.every(Boolean)) { const key = world.corners(world.cracked, i, j).join(""); return { set: "desert", names: DESERT[key], key }; }
  return world.road[world.cell(i, j)] ? { set: "road", names: ROAD[key], key } : { set: "curb", names: [CURB], key };
}

/** Where cells have no tile that fits, take open ground or cracks away from their corners until all have one. outside(i, j): does the cell need a tile? */
export function settle(world, outside) {
  const { w, h } = world;
  const sweep = (list, wrong) => {
    for (let again = true; again;) {
      again = false;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (!outside(i, j) || !wrong(fitting(world, i, j))) continue;
        const a = world.at(i, j), b = a + w + 1;
        if (!(list[a] || list[a + 1] || list[b] || list[b + 1])) continue;   // nothing left to take: heights that no tile has
        list[a] = list[a + 1] = list[b] = list[b + 1] = 0;
        again = true;
      }
    }
  };
  sweep(world.dirt, f => f.set === "road" && !f.names);
  sweep(world.cracked, f => f.set === "desert" && !f.names);
}

/** Paint open ground and cracks, as they come. zone: as in layGround(). */
export function paintGround(world, zone, seed) {
  const { w, h } = world, open = noise(seed * 7 + 1, 7), cracks = noise(seed * 7 + 4, 6);
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    const around = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].filter(c => world.inside(...c)).map(c => zone(...c)), most = Math.max(...around), least = Math.min(...around);
    const kind = least === YARD_ZONE && most > YARD_ZONE ? EDGE_ZONE : most === ROAD_ZONE ? least : most, a = world.at(i, j);
    world.dirt[a] = kind === YARD_ZONE || open(i, j) < SHOWS[kind] ? 1 : 0;
    world.cracked[a] = cracks(i, j) < CRACKS ? 1 : 0;
  }
  return open;
}

/**
 * Paint open ground and cracks, and choose a tile for every cell outdoors: {name, i, j, heights: of its corners in metres, as World.tops()}[].
 * zone(i, j): one of the zones above. room: for each cell the number of its room, 0 outdoors. roads: {x, y}, each [from, to][], which may be followed by where the road starts and ends.
 */
export function layGround(world, zone, room, roads, seed) {
  room.forEach((r, c) => { if (r) world.flat[c] = 0; });
  const outside = (i, j) => !room[world.cell(i, j)], open = paintGround(world, zone, seed);
  settle(world, outside);
  const paint = noise(seed * 7 + 9, 6);
  const wear = { bare: (i, j) => paint(i, j) < BARE || open(i + 0.5, j + 0.5) < SHOWS[ROAD_ZONE] + NEAR, R: rng(seed * 13 + 6) };
  return chooseTiles(world, outside, roads, rng(seed * 13 + 5), wear);
}

/**
 * The yellow lines down the middle of arterial roads: a map from cells to tiles. They stop at crossings and where the asphalt is broken, and paint wears off
 * in patches. Next to a patch or broken asphalt a line always fades out; at a crossing it may. At the edge of the map it goes on.
 * wear: {bare(i, j): has the paint gone there?, R}.
 */
const within = (list, a, along) => list.some(([from, to, start = -Infinity, end = Infinity]) => a >= from && a < to && along >= start && along < end);
function centerLines(world, roads, { bare, R }) {
  const out = new Map();
  for (const [axis, list, across, size, ends] of [["x", roads.y, roads.x, world.w, "WE"], ["y", roads.x, roads.y, world.h, "SN"]]) for (const [from, to, start = 0, end = size] of list) {
    if (to - from !== 7) continue;
    const cell = k => axis === "x" ? [k, from + 3] : [from + 3, k];
    const painted = k => k >= start && k < end && k >= 0 && k < size && !within(across, k, from + 3) && !world.corners(world.dirt, ...cell(k)).some(Boolean) && !bare(...cell(k));
    for (let a = 0; a < size; a++) {
      if (!painted(a)) continue;
      let b = a; while (painted(b + 1)) b++;
      R.at?.(...cell(a));
      const fades = [a - 1, b + 1].map(k => k >= 0 && k < size && (!within(across, k, from + 3) || R.chance(SCUFFED)));
      if (b - a + 1 >= SHORTEST) for (let k = a; k <= b; k++) {
        const side = k === a && fades[0] ? ends[0] : k === b && fades[1] ? ends[1] : null;
        out.set(world.cell(...cell(k)), side ? R.pick(FADES[side]) : LINES[axis]);
      }
      a = b;
    }
  }
  return out;
}

/** A tile for every cell that is outside. Curbs are marked in World.flat, as they don't bend. wear: as in centerLines(). */
export function chooseTiles(world, outside, roads, R, wear = { bare: () => false, R }) {
  const { w, h } = world, tiles = [];
  const curbed = (i, j) => world.inside(i, j) && !world.road[world.cell(i, j)] && !world.corners(world.dirt, i, j).every(Boolean);
  const lines = centerLines(world, roads, wear), middle = (list, a, along) => list.some(([from, to, start = -Infinity, end = Infinity]) => to - from === 7 && a === from + 3 && along >= start && along < end);
  const asphalt = (i, j) => {
    if ([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([a, b]) => curbed(i + a, j + b))) return ASPHALT;   // nothing worn at the foot of a curb
    if ((middle(roads.y, j, i) && !within(roads.x, i, j)) || (middle(roads.x, i, j) && !within(roads.y, j, i))) return lines.get(world.cell(i, j)) ?? ASPHALT;
    return R.chance(PLAIN_ROAD) ? ASPHALT : R.pick(WORN);
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!outside(i, j)) continue;
    R.at?.(i, j);   // see roads.js
    const { set, names, key } = fitting(world, i, j), c = world.cell(i, j);
    if (!names) throw new Error(`No ground tile for cell ${i}, ${j}: ${set} ${key}`);
    if (set === "curb") { world.flat[c] = 0; world.shade[c] = PAVING; }
    tiles.push({ name: set === "road" && key === "0000" ? asphalt(i, j) : set === "curb" ? CURB : R.pick(names), i, j, heights: world.tops(i, j).map(v => v * STEP) });
  }
  return tiles;
}
