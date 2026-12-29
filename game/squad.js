import { BODY } from "../engine/world.js";
import { apart, dist2d } from "../engine/math.js";

const SPACE = 0.95;                                            // metres between people who stand together
const RINGS = [1.1, 2.1, 3.1].flatMap((r, n) => Array.from({ length: 8 * (n + 1) }, (_, k) => { const a = (k + n / 2) / (8 * (n + 1)) * 2 * Math.PI; return [r * Math.cos(a), r * Math.sin(a)]; }));

/** Up to `count` places round a point to stand, nearest first and none behind a wall. bodies: positions of those in the way. */
export function places(world, point, count, bodies = []) {
  const [x, y, z = 0] = point, k = world.storeyAt(x, y, z), out = [];
  for (const [dx, dy] of RINGS) {
    if (out.length >= count) break;
    const p = [x + dx, y + dy, z], i = Math.floor(p[0]), j = Math.floor(p[1]);
    if (!world.inside(i, j) || !world.storeys[k].empty(i, j) || !world.free(p[0], p[1], BODY, z) || !world.clear([x, y, z], p)) continue;
    if ([...out, ...bodies].some(b => apart(b, p) < SPACE)) continue;
    out.push(p);
  }
  return out;
}

/** Who goes where when a group is sent to a point: the first one there, everyone else to the free place next to it that is nearest to them. */
export function formation(world, point, group, bodies = []) {
  const [first, ...rest] = group, left = places(world, point, rest.length, bodies), to = new Map([[first, point]]);
  for (const c of rest) {
    left.sort((a, b) => dist2d(a, c.pos) - dist2d(b, c.pos));
    to.set(c, left.shift() ?? point);
  }
  return to;
}
