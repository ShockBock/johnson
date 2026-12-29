// The shapes of plain walls, as in johnson_prompt_demo.blend. Everything here is worked out from the walls and rooms around, so nothing but the walls themselves has to be put down.
//
// A wall is 1 m long, 0.2 m thick and 1.9 m high. It stands on the cell on one side of its edge, right along it: an outer wall on the cell outside, so that the floors of a building
// are whole; an inner wall on one of the two rooms. The floor above lies on the inner walls, 0.1 m thick, which makes 2 m to a storey. Outer walls have no floor on them: a cap as thick fills
// up the height, and may have a trim that hides the join. Where walls meet at an angle, a post stands in the line of the outer one. A doorway is 1 m wide, and its frame takes 0.2 m of the walls beside it.

export const THICK = 0.2;                                  // wall thickness
export const WALL = { low: 0.5, waist: 1.0, full: 1.9 };
export const SLAB = 0.1, STOREY = WALL.full + SLAB;        // how thick a floor is, and from one to the next
export const HEAD = 1.8, SILL = 1.0;                       // the top of doorways and windows, over people's heads (1.76 m), and the foot of windows
export const TRIM = 0.1;                                   // how far the trim of a cap sticks out
const REVEAL = 0.2;                                        // wall on either side of a window

/** What full walls can look like: their color, and whether their caps have a trim. */
export const LOOKS = { concrete: { color: [0.9, 0.9, 0.9], trim: true }, brick: { color: [0.76, 0.76, 0.76], trim: false }, inner: { color: [0.97, 0.97, 0.97], trim: false } };
/** The colors of the parts that aren't wall. */
export const PARTS = { cap: [0.66, 0.66, 0.66], trim: [0.55, 0.55, 0.55], frame: [0.6, 0.6, 0.6] };

/** From where to where a wall reaches across its line. side: 1 if it stands on the cell to the north or east, -1 for south or west. */
const across = e => e.side < 0 ? [-THICK, 0] : [0, THICK];
const real = e => e && !e.ghost ? e : null;
/** The cells on both sides of an edge, that to the south or west first. */
export const beside = (dir, i, j) => dir === "v" ? [[i - 1, j], [i, j]] : [[i, j - 1], [i, j]];
/** The cell a wall stands on. */
export const standsOn = (e, dir, i, j) => beside(dir, i, j)[e.side < 0 ? 0 : 1];

/**
 * The post at a vertex where walls meet at an angle, or null: {x0, y0, x1, y1: from the vertex, height: that of the tallest of them, run, tiled: they all have tiles, walls}.
 * run is the line it belongs to: "x" or "y" when a wall carries straight on through it, "cross" for both, "corner" for neither. edge(dir, i, j): the wall there, if any.
 */
export function postAt(edge, i, j) {
  const all = [["v", i, j], ["v", i, j - 1], ["h", i, j], ["h", i - 1, j]].map(at => real(edge(...at))), [n, s, e, w] = all, walls = all.filter(Boolean);
  const span = (a, b) => { const list = [a, b].filter(Boolean).map(across); return [Math.min(...list.map(v => v[0])), Math.max(...list.map(v => v[1]))]; };
  const out = (x, y, run) => ({ x0: x[0], x1: x[1], y0: y[0], y1: y[1], run, height: Math.max(...walls.map(o => o.height)), tiled: walls.every(o => o.tiled), walls });
  if ((n || s) && (e || w)) return out(span(n, s), span(e, w), n && s && e && w ? "cross" : n && s ? "y" : e && w ? "x" : "corner");
  // Two walls in a line that stand on different sides of it
  if (n && s && (n.side < 0) !== (s.side < 0)) return out([-THICK, THICK], [0, THICK], "y");
  if (e && w && (e.side < 0) !== (w.side < 0)) return out([0, THICK], [-THICK, THICK], "x");
  return null;
}

/**
 * Is a wall in need of a cap? Not under a floor, nor between two rooms, unless another wall stands on it.
 * at: what is around, {edge(dir, i, j), indoors(i, j), covered(i, j): is there a floor right above?, above(dir, i, j): the wall on the next storey}.
 */
export function capped(at, dir, i, j) {
  const e = real(at.edge(dir, i, j));
  if (!e || e.tiled || e.height !== WALL.full || at.covered(...standsOn(e, dir, i, j))) return false;
  const [a, b] = beside(dir, i, j);
  return !(at.indoors(...a) && at.indoors(...b)) || !!real(at.above(dir, i, j));
}

/** Do the caps of a wall carry on over the post at a vertex, where an inner wall meets it? dir: which way that wall runs. */
function carriesOn(at, dir, i, j, p) {
  if (p?.run !== (dir === "v" ? "y" : "x")) return false;
  const [a, b] = dir === "v" ? [["v", i, j - 1], ["v", i, j]] : [["h", i - 1, j], ["h", i, j]];
  const others = dir === "v" ? [["h", i - 1, j], ["h", i, j]] : [["v", i, j - 1], ["v", i, j]];
  return capped(at, ...a) && capped(at, ...b) && at.edge(...a).side === at.edge(...b).side && !others.some(o => capped(at, ...o));
}

/** The boxes of a wall, {part: "wall", "frame", "cap" or "trim", x0, y0, z0, x1, y1, z1}[], with z from its foot. */
export function wallParts(at, dir, i, j) {
  const e = real(at.edge(dir, i, j)), out = [];
  if (!e) return out;
  const v = dir === "v", [n0, n1] = across(e), line = v ? i : j, along = v ? j : i, step = k => v ? [dir, i, j + k] : [dir, i + k, j];
  const put = (part, a, b, z0, z1, c = n0, d = n1) => { if (b - a > 1e-6 && z1 - z0 > 1e-6) out.push({ part, ...(v ? { x0: line + c, x1: line + d, y0: along + a, y1: along + b } : { x0: along + a, x1: along + b, y0: line + c, y1: line + d }), z0, z1 }); };
  // It leaves room for the posts at both ends, and for the frames of doorways beside it
  const p = postAt(at.edge, i, j), [, i1, j1] = step(1), q = postAt(at.edge, i1, j1), near = p ? (v ? [p.y0, p.y1] : [p.x0, p.x1]) : null, far = q ? (v ? [q.y0, q.y1] : [q.x0, q.x1]) : null;
  const c0 = near ? Math.max(0, near[1]) : 0, c1 = 1 + (far ? Math.min(0, far[0]) : 0), door = e => real(e)?.kind === "door" && !e.boxes, before = at.edge(...step(-1)), after = at.edge(...step(1));
  const t0 = !near && door(before) && !door(e) ? THICK : c0, t1 = !far && door(after) && !door(e) ? 1 - THICK : c1;
  let k0 = carriesOn(at, dir, i, j, p) ? 0 : c0, k1 = carriesOn(at, dir, i1, j1, q) ? 1 : c1;   // of the cap
  if (e.boxes) for (const [a, b, z0, z1] of e.boxes) put("wall", Math.max(a, t0), Math.min(b, t1), z0, z1);
  else if (e.kind === "window") {
    put("wall", t0, t1, 0, SILL);
    put("wall", t0, REVEAL, SILL, HEAD);
    put("wall", 1 - REVEAL, t1, SILL, HEAD);
    put("wall", t0, t1, HEAD, e.height);
  } else if (e.kind === "door") {
    put("frame", c0, c1, HEAD, e.height);
    if (!near) { if (door(before)) put("frame", -THICK / 2, THICK / 2, 0, HEAD); else { put("frame", -THICK, 0, 0, e.height); if (!capped(at, ...step(-1))) k0 = -THICK; } }   // a post is the frame, where there is one
    if (!far && !door(after)) { put("frame", 1, 1 + THICK, 0, e.height); if (!capped(at, ...step(1))) k1 = 1 + THICK; }
  } else put("wall", t0, t1, 0, e.height);
  if (!capped(at, dir, i, j)) return out;
  put("cap", k0, k1, WALL.full, STOREY);
  if (LOOKS[e.look]?.trim) {
    const [a, b] = beside(dir, i, j);
    // In an inside corner the trim of the wall along y runs into the corner, and that of the wall along x stops at it
    const bent = (k, side) => !v && LOOKS[real(at.edge("v", i + k, side < 0 ? j - 1 : j))?.look]?.trim && capped(at, "v", i + k, side < 0 ? j - 1 : j) ? TRIM : 0;
    if (!at.indoors(...a)) put("trim", k0 + bent(0, -1), k1 - bent(1, -1), WALL.full, STOREY, n0 - TRIM, n0);
    if (!at.indoors(...b)) put("trim", k0 + bent(0, 1), k1 - bent(1, 1), WALL.full, STOREY, n1, n1 + TRIM);
  }
  return out;
}

/** What a post looks like: as the full walls that meet there, the outer ones first. */
export const postLook = walls => { const list = walls.filter(o => o.look && o.height === WALL.full); return (list.find(o => o.look !== "inner") ?? list[0])?.look; };

/** The boxes of the post at a vertex, like wallParts(). */
export function postParts(at, i, j) {
  const p = postAt(at.edge, i, j);
  if (!p) return [];
  const x0 = i + p.x0, x1 = i + p.x1, y0 = j + p.y0, y1 = j + p.y1, out = [{ part: "wall", x0, x1, y0, y1, z0: 0, z1: p.height }];
  const sides = [["v", i, j], ["v", i, j - 1], ["h", i, j], ["h", i - 1, j]], caps = sides.map(s => capped(at, ...s)), mid = [(x0 + x1) / 2, (y0 + y1) / 2], cell = (x, y) => [Math.floor(x), Math.floor(y)];
  const top = { z0: WALL.full, z1: STOREY };
  // It may stand on several cells, some of them under a floor
  let bare = false;
  if (caps.some(Boolean) && !carriesOn(at, p.run === "y" ? "v" : "h", i, j, p)) for (const [a, b] of [[x0, Math.min(x1, i)], [Math.max(x0, i), x1]]) for (const [c, d] of [[y0, Math.min(y1, j)], [Math.max(y0, j), y1]])
    if (b - a > 1e-6 && d - c > 1e-6 && !at.covered(...cell((a + b) / 2, (c + d) / 2))) { out.push({ part: "cap", x0: a, x1: b, y0: c, y1: d, ...top }); bare = true; }
  if (!bare || !sides.some((s, k) => caps[k] && LOOKS[at.edge(...s).look]?.trim)) return out;
  const [n, s, e, w] = sides.map(s => !real(at.edge(...s))), open = (x, y) => !at.indoors(...cell(x, y));
  const north = n && open(mid[0], y1 + 0.05), south = s && open(mid[0], y0 - 0.05), east = e && open(x1 + 0.05, mid[1]), west = w && open(x0 - 0.05, mid[1]);
  const from = y0 - (south ? TRIM : 0), to = y1 + (north ? TRIM : 0);
  if (west) out.push({ part: "trim", x0: x0 - TRIM, x1: x0, y0: from, y1: to, ...top });
  if (east) out.push({ part: "trim", x0: x1, x1: x1 + TRIM, y0: from, y1: to, ...top });
  if (south) out.push({ part: "trim", x0, x1, y0: y0 - TRIM, y1: y0, ...top });
  if (north) out.push({ part: "trim", x0, x1, y0: y1, y1: y1 + TRIM, ...top });
  return out;
}

/** Where in a cell there is room for a box between the walls: [x0, y0, x1, y1] within it. gap: how far it stays from the sides without one. */
export function roomIn(edge, i, j, gap) {
  const out = [gap, gap, 1 - gap, 1 - gap], low = k => { out[k] = Math.max(out[k], THICK); }, high = k => { out[k + 2] = Math.min(out[k + 2], 1 - THICK); };
  const on = (dir, a, b, side) => [0, -1, 1].some(k => {   // a wall, or the frame of a doorway beside it
    const e = real(edge(dir, dir === "h" ? a + k : a, dir === "v" ? b + k : b));
    return e && (e.side < 0) === (side < 0) && (!k || e.kind === "door");
  });
  if (on("v", i, j, 1)) low(0);
  if (on("h", i, j, 1)) low(1);
  if (on("v", i + 1, j, -1)) high(0);
  if (on("h", i, j + 1, -1)) high(1);
  for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const p = postAt(edge, i + a, j + b);
    if (!p || (a ? p.x0 >= 0 : p.x1 <= 0) || (b ? p.y0 >= 0 : p.y1 <= 0)) continue;   // it stands on other cells
    if (a) high(0); else low(0);
    if (b) high(1); else low(1);
  }
  // Up against a wall on one side it keeps its size
  for (const k of [0, 1]) if (out[k] > gap && out[k + 2] === 1 - gap) out[k + 2] = Math.min(1, out[k] + 1 - 2 * gap); else if (out[k] === gap && out[k + 2] < 1 - gap) out[k] = Math.max(0, out[k + 2] - 1 + 2 * gap);
  return out;
}
