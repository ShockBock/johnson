import { World } from "../engine/world.js";
import { rng } from "../engine/math.js";
import { paintGround, settle, chooseTiles, WALK_ZONE, ROAD_ZONE } from "./ground.js";
import { ASSETS } from "./assets.js";

export const LOCAL = 4, ARTERIAL = 7, SIDEWALK = 3;   // widths of roads, and of the sidewalk around them, in cells
const SEED = 5;
const cell = (o, w) => Math.floor(o.y) * w + Math.floor(o.x), isGround = o => ASSETS[o.t].role === "floor" && Math.abs(o.z) <= 1;

/** The cells of the asphalt of a road, [x0, y0, x1, y1]. */
export const asphalt = ({ dir, x, y, len, w }) => dir === "x" ? [x, y, x + len, y + w] : [x, y, x + w, y + len];

/** The ends of a road carried on to meet another one, if there is no more than a sidewalk between them. */
export function joinEnds(road, map) {
  const others = map.plans.filter(p => p.type === "road" && p.id !== road.id).map(asphalt), loose = new Set(map.objects.filter(o => !o.g && ASSETS[o.t].set === "road").map(o => cell(o, map.width)));
  const size = road.dir === "x" ? map.width : map.height, middle = (road.dir === "x" ? road.y : road.x) + Math.floor(road.w / 2);
  const paved = k => { const [i, j] = road.dir === "x" ? [k, middle] : [middle, k]; return loose.has(j * map.width + i) || others.some(([a, b, c, d]) => i >= a && i < c && j >= b && j < d); };
  let from = road.dir === "x" ? road.x : road.y, to = from + road.len;
  for (const back of [true, false]) for (let k = 1; k <= SIDEWALK + 1; k++) {
    const at = back ? from - k : to - 1 + k;
    if (at < 0 || at >= size || k === SIDEWALK + 1 || !paved(at)) { if (at < 0 || at >= size) { if (back) from = 0; else to = size; break; } continue; }   // or the edge of the map
    if (back) from = at + 1; else to = at;
    break;
  }
  return { ...road, ...(road.dir === "x" ? { x: from } : { y: from }), len: to - from };
}

/**
 * Lay the ground of all roads of a map anew, crossings and all: the list of its objects, with other tiles for them. Every road has a sidewalk around it, but where it goes on as
 * another road or over the edge of the map. Asphalt that belongs to no road stays and counts as one; floors indoors stay as well. gone: roads that were there before.
 */
export function layRoads({ width: w, height: h, objects, plans }, gone = new Set()) {
  const roads = plans.filter(p => p.type === "road"), ids = new Set([...roads.map(r => r.id), ...gone]), rest = objects.filter(o => !(o.g && ids.has(o.g)));
  if (!roads.length) return rest;
  const world = new World(w, h), owner = new Int32Array(w * h), room = new Uint8Array(w * h), kept = new Uint8Array(w * h), there = new Map();
  for (const o of rest) if (isGround(o) && !(there.get(cell(o, w))?.z >= o.z)) there.set(cell(o, w), o);
  for (const [c, o] of there) {
    const a = ASSETS[o.t];
    if (a.set === "road") world.road[c] = kept[c] = 1; else if (!a.ground) room[c] = 1;
  }
  const each = ([x0, y0, x1, y1], f) => { for (let j = Math.max(0, y0); j < Math.min(h, y1); j++) for (let i = Math.max(0, x0); i < Math.min(w, x1); i++) f(j * w + i); };
  for (const r of roads) each(asphalt(r), c => { if (!room[c]) { world.road[c] = 1; owner[c] ||= r.id; } });
  for (const r of roads) { const [a, b, c, d] = asphalt(r); each([a - SIDEWALK, b - SIDEWALK, c + SIDEWALK, d + SIDEWALK], c => { if (!room[c]) owner[c] ||= r.id; }); }
  const outside = (i, j) => { const c = j * w + i; return !!owner[c] && !kept[c]; };
  world.sink();
  paintGround(world, (i, j) => world.road[j * w + i] ? ROAD_ZONE : WALK_ZONE, SEED);
  const whole = new Set(roads.filter(r => !r.worn).map(r => r.id));   // no holes in these
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (whole.has(owner[j * w + i])) { const a = world.at(i, j), b = a + w + 1; world.dirt[a] = world.dirt[a + 1] = world.dirt[b] = world.dirt[b + 1] = 0; }
  // Where tiles beside them end, the ground goes on as it is there
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    let touch = false, other = false, dirt = 0, cracked = 0;
    for (const [a, b, k] of [[0, 0, 2], [-1, 0, 3], [0, -1, 0], [-1, -1, 1]]) {   // k: which corner of that cell this is
      const p = i + a, q = j + b;
      if (!world.inside(p, q)) continue;
      if (outside(p, q)) { touch = true; continue; }
      other = true;
      const t = ASSETS[there.get(q * w + p)?.t];
      if (t?.set === "desert") { dirt = 1; cracked ||= +t.corners[k]; } else if (+(t?.corners?.[k] ?? 0)) dirt = 1;
    }
    if (touch && other) { world.dirt[world.at(i, j)] = dirt; if (dirt) world.cracked[world.at(i, j)] = cracked; }
  }
  settle(world, outside);
  const lists = { x: roads.filter(r => r.dir === "y").map(r => [r.x, r.x + r.w, r.y, r.y + r.len]), y: roads.filter(r => r.dir === "x").map(r => [r.y, r.y + r.w, r.x, r.x + r.len]) };
  const laid = chooseTiles(world, outside, lists, steady(1), { bare: () => false, R: steady(2) }).map(g => {
    const c = g.j * w + g.i;
    return { t: g.name, x: g.i + 0.5, y: g.j + 0.5, z: world.road[c] ? -1 : 0, r: 0, g: owner[c] };
  });
  return [...rest.filter(o => !(isGround(o) && outside(Math.floor(o.x), Math.floor(o.y)))), ...laid];
}

// Chances that depend on the place only, so that a change in one spot leaves the others as they are
function steady(seed) {
  let R = rng(seed);
  const S = () => R();
  return Object.assign(S, { at: (i, j) => { R = rng(seed + i * 7919 + j * 104729); }, chance: p => R.chance(p), pick: list => R.pick(list), int: (a, b) => R.int(a, b) });
}
