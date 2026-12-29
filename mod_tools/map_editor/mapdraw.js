import { World, STEP, SLAB, FLIGHT } from "../../engine/world.js";
import { wallParts, postParts, postLook, roomIn } from "../../engine/walls.js";
import { Batch, KIND, GROUND } from "../../engine/renderer.js";
import { ASSETS } from "../../game/assets.js";
import { boxesOf, cellsOf, layOf, edgesOf, LEVEL, LEAVES } from "../../game/maps.js";
import { drawStairs, drawBent, drawBlock, partColor } from "../../game/storeys.js";
import { CURB, PAVING } from "../../game/ground.js";
import { drawLeaves } from "../../game/doors.js";
import { drawBody } from "../../game/rig.js";
import { atEase } from "../../game/stance.js";
import { PLAYER_COLORS } from "../../game/people.js";

const FLOOR = [0.784, 0.784, 0.784], PAVED = Array(3).fill(PAVING / 255), BARE = Array(3).fill(150 / 255), BOX = [0.75, 0.75, 0.75], GREEN = [0.1, 0.9, 0.1];
const GAP = 0.1;     // between a box and the sides of its cell, as in World.build()

/** The height zone something is in, 2 m each from the ground up. Roads, a step below the ground, count as the ground; what is lower is in zone -1. */
export const zoneOf = z => z < -1 ? -1 : Math.floor(Math.max(0, z) / LEVEL);
/** The group that a zone is drawn in, see Batch.group. */
export const groupOf = zone => zone + 2;

// The parts of a flight, for each way it can go, as calls to a Batch: worked out once
const flights = [0, 1].map(() => null);
function flight(r) {
  if (flights[r]) return flights[r];
  const world = new World(FLIGHT + 2, FLIGHT + 2), calls = [];
  world.addStorey(); world.addFlight(0, 0, 0, r ? "n" : "e"); world.build();
  drawStairs({ next() { calls.push(null); }, add: (...a) => calls.push(a), box: Batch.prototype.box }, world);
  return flights[r] = calls;
}

/** What stands where, for the pieces that give way to each other: floors by [height, i, j], and at(z), what is around the walls that stand at a height, for walls.js. */
function survey(map, objects) {
  const walls = new Map(), gaps = new Set(), floors = new Set(), rooms = new Set(), level = new Map();
  for (const o of objects) {
    const { role, indoor } = ASSETS[o.t], cell = [o.z, Math.floor(o.x), Math.floor(o.y)].join();
    if (role === "floor") { floors.add(cell); if (indoor || o.z > 1) rooms.add(cell); }
    else if (role === "stairs") for (let k = 0; k < FLIGHT; k++) gaps.add([o.z + LEVEL, Math.floor(o.x) + (o.r & 1 ? 0 : k), Math.floor(o.y) + (o.r & 1 ? k : 0)].join());
    else for (const { dir, i, j, wall } of edgesOf(o) ?? []) walls.set([o.z, dir, i, j].join(), { height: 0, kind: "wall", side: 1, ...wall });
  }
  const at = z => {
    if (!level.has(z)) {
      const up = z + LEVEL, edge = (z, ...at) => walls.get([z, ...at].join()) ?? null;
      level.set(z, { edge: (...at) => edge(z, ...at), above: (...at) => edge(up, ...at), covered: (i, j) => floors.has([up, i, j].join()) && !gaps.has([up, i, j].join()), indoors: (i, j) => { const c = [z, i, j].join(); return rooms.has(c) || gaps.has(c); } });
    }
    return level.get(z);
  };
  return { gaps, floors, at, lay: layOf({ ...map, objects }) };
}
// Walls on the ground reach down to where they stand, as in World.build()
const restOn = (around, b, z) => STEP * (around && (z === 0 || z === -1) ? Math.min(z, ...around.lay.tops(Math.floor((b.x0 + b.x1) / 2), Math.floor((b.y0 + b.y1) / 2))) : z);
const nothing = { above: () => null, covered: () => false };

/**
 * Draw one object. ground: a list for flat tiles, see Tiles.square(), or null to draw them as they are. around: from survey(), or null for an object that is on its own.
 * Returns false if it doesn't show.
 */
export function drawObject(batch, tiles, o, vault = false, ground = null, around = null) {
  const a = ASSETS[o.t], { role } = a, z = o.z * STEP, i = Math.floor(o.x), j = Math.floor(o.y);
  if (role === "floor") {
    if (around?.gaps.has([o.z, i, j].join())) return false;
    const { object } = batch, lay = Math.abs(o.z) <= 1 ? around?.lay : null;
    if (lay && lay.top.get(j * lay.width + i) !== o) return false;   // there is another on top of it
    const tops = lay?.tops(i, j) ?? [o.z, o.z, o.z, o.z], foot = lay ? lay.foot(i, j) : o.t === CURB ? o.z - 1 : o.z;   // on its own a curb shows how deep it is
    batch.object = GROUND;
    if (!a.bends && foot < o.z) drawBlock(batch, i, j, foot * STEP - SLAB, a.set ? z - 0.002 : z, o.t === CURB ? PAVED : FLOOR);
    if (!a.set) batch.add("quad", [1, 0, 0], [0, 1, 0], [0, 0, 1], [o.x, o.y, z], o.t === CURB ? PAVED : FLOOR);
    else if (ground && tiles.isSquare(o.t) && !(vault && !a.bends && (o.r || o.c))) tiles.square(ground, o.t, i, j, tops.map(v => v * STEP), batch.group);
    else tiles.add(batch, o.t, o.x, o.y, z, o.r, KIND.solid, o.c);
    if (o.z > 1) {   // it has sides that can be seen
      const x0 = o.x - 0.5, y0 = o.y - 0.5, x1 = o.x + 0.5, y1 = o.y + 0.5;
      batch.add("quad", [x1 - x0, 0, 0], [0, 0, SLAB], [0, -1, 0], [(x0 + x1) / 2, y0, z - SLAB / 2], FLOOR);
      batch.add("quad", [0, y0 - y1, 0], [0, 0, SLAB], [-1, 0, 0], [x0, (y0 + y1) / 2, z - SLAB / 2], FLOOR);
    }
    batch.object = object;
  } else if (role === "block") {
    const [{ dir, i, j, wall }] = edgesOf(o) ?? [{}], own = around ? around.at(o.z) : { ...nothing, edge: (...at) => String(at) === String([dir, i, j]) ? wall : null, indoors: () => a.look === "inner" };
    if (wall) for (const b of wallParts(own, dir, i, j)) batch.box(b.x0, b.y0, b.z0 ? b.z0 + z : restOn(around, b, o.z), b.x1, b.y1, b.z1 + z, partColor({ part: b.part, look: a.look }));
    else for (const b of boxesOf(o)) batch.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, partColor(a));
  } else if (role === "crate") {
    const [x0, y0, x1, y1] = around ? roomIn(around.at(o.z).edge, i, j, GAP) : [GAP, GAP, 1 - GAP, 1 - GAP];
    batch.box(i + x0, j + y0, z, i + x1, j + y1, z + a.tall, BOX);
  } else if (role === "thing") for (const b of boxesOf(o)) batch.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, b.color, b.glow ? KIND.glow : KIND.solid);
  else if (role === "stairs") {
    for (const call of flight(o.r & 1)) if (!call) batch.next(); else { const [mesh, x, y, up, at, ...rest] = call; batch.add(mesh, x, y, up, [at[0] + o.x - 0.5, at[1] + o.y - 0.5, at[2] + z], ...rest); }
  } else if (role === "person" || role === "start") {
    batch.next();
    drawBody(batch, atEase("Male"), { pos: [o.x, o.y, z], yaw: role === "start" ? -Math.PI / 3 : o.a ?? o.r * Math.PI / 2, colors: a.colors ?? PLAYER_COLORS });
    if (role === "start") frame(batch, o.x - 0.5, o.y - 0.5, o.x + 0.5, o.y + 0.5, z + 0.02, GREEN);
  } else {
    tiles.add(batch, o.t, o.x, o.y, z, o.r, KIND.solid, o.c);
    const e = o.door && edgesOf(o)?.[0];
    if (e) drawLeaves(batch, tiles, { dir: e.dir, i: e.i, j: e.j, open: 0, leaves: LEAVES[o.door] }, z);
  }
  return true;
}

/** Draw a rectangle of glowing lines. */
export function frame(batch, x0, y0, x1, y1, z, color, w = 0.035) {
  for (const [a, b, c, d] of [[x0, y0, x1, y0 + w], [x0, y1 - w, x1, y1], [x0, y0, x0 + w, y1], [x1 - w, y0, x1, y1]]) batch.box(a, b, z, c, d, z + 0.01, color, KIND.glow);
}

/** Draw a map as it looks in the game, but for the light. Those in `skip` are left out. Returns {ground, covered} for Renderer.setWorld. */
export function drawMap(batch, tiles, map, skip = new Set()) {
  const objects = skip.size ? map.objects.filter(o => !skip.has(o)) : map.objects, around = survey(map, objects), vault = map.kind === "vault", ground = [], covered = new Uint8Array(map.width * map.height), posts = new Set();
  for (const o of objects) {
    const { role } = ASSETS[o.t];
    batch.group = groupOf(zoneOf(o.z));
    drawObject(batch, tiles, o, vault, ground, around);
    if (role === "floor" && Math.abs(o.z) <= 1) covered[Math.floor(o.y) * map.width + Math.floor(o.x)] = 1;
    if (role === "block") for (const { dir, i, j } of edgesOf(o) ?? []) { posts.add([o.z, i, j].join()); posts.add([o.z, i + (dir === "h" ? 1 : 0), j + (dir === "v" ? 1 : 0)].join()); }
  }
  // Bare ground bends as well
  if (!vault) for (let j = 0; j < map.height; j++) for (let i = 0; i < map.width; i++) if (!covered[j * map.width + i] && around.lay.foot(i, j) < 0) {
    batch.group = groupOf(0); batch.object = GROUND;
    drawBent(batch, i, j, around.lay.tops(i, j).map(v => v * STEP), BARE);
    batch.next(); covered[j * map.width + i] = 1;
  }
  for (const key of posts) {   // where plain walls meet at an angle
    const [z, i, j] = key.split(",").map(Number), at = around.at(z), list = postParts(at, i, j), walls = [["v", i, j], ["v", i, j - 1], ["h", i, j], ["h", i - 1, j]].map(e => at.edge(...e)).filter(Boolean);
    if (!list.length || walls.every(w => w.tiled)) continue;
    batch.group = groupOf(zoneOf(z));
    const look = postLook(walls);
    for (const b of list) batch.box(b.x0, b.y0, b.z0 ? b.z0 + z * STEP : restOn(around, b, z), b.x1, b.y1, b.z1 + z * STEP, partColor({ part: b.part, look }));
  }
  batch.group = 0;
  return { ground, covered };
}

/** What the cursor can catch hold of an object by: boxes. */
export function handles(o) {
  const { role } = ASSETS[o.t], z = o.z * STEP;
  if (role === "floor") return cellsOf(o).map(([i, j]) => ({ x0: i, y0: j, z0: z - SLAB, x1: i + 1, y1: j + 1, z1: z }));
  if (role === "person" || role === "start") return [{ x0: o.x - 0.25, y0: o.y - 0.25, z0: z, x1: o.x + 0.25, y1: o.y + 0.25, z1: z + 1.8 }];
  return boxesOf(o);
}
