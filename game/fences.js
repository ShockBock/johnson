import { WALL } from "../engine/world.js";
import { rng } from "../engine/math.js";
import { boxesOf, edgesOf, kindOf, madeBy } from "./maps.js";

const SET = "low_walls_fence_", STRAIGHT = SET + "1", BROKEN = 0.08, WHITE = [1, 1, 1];   // BROKEN: how many straight pieces have a snapped rail

/**
 * What goes round a rectangle of cells [x0, y0, x1, y1], on the cells around it, as the outer walls of a building do. One for each way r a fence can be turned: {r, from, to: along it,
 * cell(k): the one it stands on, inner(k): the one it is next to, left: the way to the next piece on the left, as seen from outside}.
 */
const sidesOf = ([x0, y0, x1, y1]) => [
  { r: 0, from: y0, to: y1, cell: k => [x0 - 1, k], inner: k => [x0, k], left: 1 }, { r: 1, from: x0, to: x1, cell: k => [k, y0 - 1], inner: k => [k, y0], left: -1 },
  { r: 2, from: y0, to: y1, cell: k => [x1, k], inner: k => [x1 - 1, k], left: -1 }, { r: 3, from: x0, to: x1, cell: k => [k, y1], inner: k => [k, y1 - 1], left: 1 }];
const piece = (t, [i, j], r) => ({ t, x: i + 0.5, y: j + 0.5, z: 0, r: r & 3 });

/**
 * A wooden fence round some cells, as objects of a map: posts at the corners with braced pieces beside them, and the same on both sides of a gate. There the braced piece is 0.8 m long
 * and shares its cell with the post, so that the gate is 1 m wide. open(r, k): is there a gate at k on that side? straight: the piece in between.
 */
export function fencePieces(area, open = () => false, straight = STRAIGHT) {
  const [x0, y0, x1, y1] = area, out = [[x0 - 1, y0 - 1], [x1, y0 - 1], [x1, y1], [x0 - 1, y1]].map((at, r) => piece(SET + "post", at, r));
  for (const { r, from, to, cell, left } of sidesOf(area)) for (let k = from; k < to; k++) {
    if (open(r, k)) continue;
    const ends = d => k + d < from || k + d >= to, gate = d => !ends(d) && open(r, k + d), at = cell(k);
    if (gate(left)) out.push(piece(SET + "short_left", at, r), piece(SET + "post", at, r));
    else if (gate(-left)) out.push(piece(SET + "short_right", at, r), piece(SET + "post", at, r + 3));
    else out.push(piece(ends(left) ? SET + "brace_left" : ends(-left) ? SET + "brace_right" : straight, at, r));
  }
  return out;
}

/** Put a low wall round a lot, with gates that keep off the corners. One of 1 m is a wooden fence. Returns {pieces: those of a wooden one, gates: the cells on both sides of each gate}. */
export function fenceLot(world, R, lot, height) {
  const sides = sidesOf(lot), wood = height === WALL.waist, wide = wood ? 1 : 2, spots = [], gone = new Set(), key = (r, k) => r * 1000 + k, open = (r, k) => gone.has(key(r, k));
  for (const { r, from, to } of sides) for (let k = from + 2; k + wide <= to - 2; k++) spots.push([r, k]);
  for (let n = R.int(2, 4); n > 0; n--) { const [r, k] = R.pick(spots); for (let a = 0; a < wide; a++) gone.add(key(r, k + a)); }
  for (const { r, from, to } of sides) for (let k = from + 1; k < to - 1; k++) if (open(r, k - 1) && open(r, k + 1)) gone.add(key(r, k));   // nothing is left standing alone between two gates
  const pieces = wood ? fencePieces(lot, open) : [], gates = [];
  for (const o of pieces) for (const e of edgesOf(o) ?? []) world.setEdge(e.dir, e.i, e.j, e.wall);
  for (const o of pieces) if (o.t === SET + "post" && !madeBy(o, world)) for (const b of boxesOf(o)) world.props.push({ ...b, storey: 0 });   // beside gates
  for (const { r, from, to, cell, inner } of sides) for (let k = from; k < to; k++) {
    if (open(r, k)) { gates.push(cell(k), inner(k)); continue; }
    const [i, j] = cell(k);
    if (!wood) world.setEdge(r & 1 ? "h" : "v", i + (r === 0), j + (r === 1), { height, side: r < 2 ? -1 : 1 });
  }
  return { pieces, gates };
}

/** The tiles of the wooden fences. Call it when crates are in place, as a broken rail lies in the cell. */
export function layFences(world, pieces, seed) {
  const R = rng(seed * 13 + 5), free = o => !world.crate[world.cell(Math.floor(o.x), Math.floor(o.y))];
  return pieces.map(o => ({ name: o.t !== STRAIGHT ? o.t : SET + (R.chance(BROKEN) && free(o) ? "broken" : R.pick(["1", "2", "3"])), x: o.x, y: o.y, turns: o.r, kind: kindOf(o, world, 0), tint: WHITE }));
}
