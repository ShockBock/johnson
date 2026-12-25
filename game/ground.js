import { CURBS, STEP } from "../engine/world.js";
import { rng } from "../engine/math.js";

// What is around: how readily open ground shows there depends on it
export const YARD_ZONE = 0, ALLEY_ZONE = 1, WALK_ZONE = 2, ROAD_ZONE = 3;
const EDGE_ZONE = 4;                                    // where a lot meets what is outside it
const SHOWS = [1, 0.42, 0.37, 0.29, 0.5], CRACKS = 0.44;   // open ground, and cracks in it, where the noise is below this

const read = async set => {
  const url = new URL(`../assets/${set}/${set}.json`, import.meta.url);
  if (url.protocol === "file:") return JSON.parse((await import("node:fs")).readFileSync(url));   // the tests
  const r = await fetch(url);
  if (!r.ok) throw new Error("Can't load " + url);
  return r.json();
};
const [desert, road, curb] = await Promise.all(["desert", "road", "curb"].map(read));
/** Names of the tiles of a set for each combination of corners, with the side of the curb before it if there is one. */
const sorted = ({ assets }) => { const out = {}; for (const [name, a] of Object.entries(assets)) (out[(a.curb ? a.curb + " " : "") + a.corners] ??= []).push(name); return out; };
const DESERT = sorted(desert), ROAD = sorted(road), CURB = sorted(curb);

// The manifests don't say what these are for
const PLAIN = { "0000": "curb_16", "S 0000": "curb_02", "W 0000": "curb_08", "E 0000": "curb_11", "N 0000": "curb_13" };
const ASPHALT = "road_02", GUTTERS = { N: "road_01", S: "road_05", E: "road_03", W: "road_09", corner: "road_04" }, LINES = { x: "road_06", y: "road_07" };
const GRIMY = "road_08";   // brown all over, so it stands out as a square: not used
const WORN = ROAD["0000"].filter(n => ![ASPHALT, GRIMY, ...Object.values(GUTTERS), ...Object.values(LINES)].includes(n));
const DAMAGED = new Set(CURB["0000"].filter(n => n !== PLAIN["0000"]));   // these never lie next to each other
const PLAIN_PAVING = 0.92, PLAIN_CURB = 0.8, PLAIN_ROAD = 0.965;   // how many are the plain ones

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
 * The tiles that fit a cell, going by its corners: {names, key, z} for one that lies level at a height, {names, key, heights} for one that takes the
 * heights of the corners [north-west, north-east, south-west, south-east]. names is undefined if there is none.
 */
export function fitting(world, i, j) {
  const dirt = world.corners(world.dirt, i, j), z = world.corners(world.height, i, j), heights = z.map(v => v * STEP), key = dirt.join("");
  if (dirt.every(Boolean)) { const key = world.corners(world.cracked, i, j).join(""); return { set: "desert", names: DESERT[key], key, heights }; }
  const c = world.cell(i, j), top = Math.max(...z), flat = world.level(i, j);
  if (world.road[c]) return { set: "road", names: flat ? ROAD[key] : undefined, key, heights };
  if (flat) return { set: "curb", names: CURB[key], key, heights };
  const side = CURBS[z.map(v => top - v).join("")], full = side + " " + key;
  return { set: "curb", names: side && CURB[full], key: full, z: top * STEP };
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
  sweep(world.dirt, f => f.set !== "desert" && !f.names);
  sweep(world.cracked, f => f.set === "desert" && !f.names);
}

/**
 * Paint open ground and cracks, and choose a tile for every cell outdoors: {name, i, j, and heights or z as in fitting()}[].
 * zone(i, j): one of the zones above. room: for each cell the number of its room, 0 outdoors. roads: {x, y}, each [from, to][].
 */
export function layGround(world, zone, room, roads, seed) {
  const { w, h } = world, outside = (i, j) => !room[world.cell(i, j)], open = noise(seed * 7 + 1, 7), cracks = noise(seed * 7 + 4, 6);
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    const around = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].filter(c => world.inside(...c)).map(c => zone(...c)), most = Math.max(...around), least = Math.min(...around);
    const kind = least === YARD_ZONE && most > YARD_ZONE ? EDGE_ZONE : most === ROAD_ZONE ? least : most, a = world.at(i, j);
    world.dirt[a] = kind === YARD_ZONE || open(i, j) < SHOWS[kind] ? 1 : 0;
    world.cracked[a] = cracks(i, j) < CRACKS ? 1 : 0;
  }
  settle(world, outside);
  return chooseTiles(world, outside, roads, rng(seed * 13 + 5));
}

/** A tile for every cell that is outside. */
export function chooseTiles(world, outside, roads, R) {
  const { w, h } = world, tiles = [], picked = new Array(w * h);
  const curbed = (i, j, side) => world.inside(i, j) && !world.road[world.cell(i, j)] && !world.corners(world.dirt, i, j).some(Boolean) && (world.curb(i, j) ?? "").split(" ")[0].includes(side);   // a whole curb, with the road on that side
  const crossing = (list, a) => list.some(([from, to]) => a >= from && a < to), middle = (list, a) => list.some(([from, to]) => to - from === 7 && a === from + 3);
  const asphalt = (i, j) => {
    const sides = [["N", 0, 1, "S"], ["S", 0, -1, "N"], ["E", 1, 0, "W"], ["W", -1, 0, "E"]].filter(([, a, b, side]) => curbed(i + a, j + b, side)).map(([s]) => s);
    if (sides.length === 1) return GUTTERS[sides[0]];
    if (sides.length) return ASPHALT;
    if (curbed(i + 1, j + 1, "S") && world.curb(i + 1, j + 1) === "SW") return GUTTERS.corner;   // the corner of a block
    if (middle(roads.y, j) && !crossing(roads.x, i)) return LINES.x;
    if (middle(roads.x, i) && !crossing(roads.y, j)) return LINES.y;
    return R.chance(PLAIN_ROAD) ? ASPHALT : R.pick(WORN);
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!outside(i, j)) continue;
    const { set, names, key, heights, z } = fitting(world, i, j), plain = set === "curb" && PLAIN[key];
    if (!names) throw new Error(`No ground tile for cell ${i}, ${j}: ${set} ${key}`);
    let name;
    if (set === "road" && key === "0000") name = asphalt(i, j);
    else if (plain) {
      const beside = [[-1, 0], [-1, -1], [0, -1], [1, -1]].some(([a, b]) => world.inside(i + a, j + b) && DAMAGED.has(picked[world.cell(i + a, j + b)]));
      name = (key === "0000" && beside) || R.chance(key === "0000" ? PLAIN_PAVING : PLAIN_CURB) ? plain : R.pick(names.filter(n => n !== plain));
    } else name = R.pick(names);
    picked[world.cell(i, j)] = name;
    tiles.push(heights ? { name, i, j, heights } : { name, i, j, z });
  }
  return tiles;
}
