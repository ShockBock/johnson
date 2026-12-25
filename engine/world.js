import { clamp, dist2d } from "./math.js";

export const THICK = 0.2;                                  // wall thickness
export const WALL = { low: 0.5, waist: 1.0, chest: 1.5, full: 2.0 };
export const SILL = 1.0, WINDOW_TOP = 1.75, LINTEL = 1.85, JAMB = 0.1;
export const DROP = 0.1, CURB = 0.2;                       // how far roads lie below the sidewalk, and how wide its edge is, as in johnson_prompt_demo.blend
export const STEP = 0.1;                                   // heights of the ground are whole numbers of these
const GUTTER = 0.08, ROUND = 0.32;                         // width of the gutter, and radius of the corner of a block, as in the curb tiles
/** Which side of a cell the road is on, as the curb tiles call it, by which of its corners lie a step lower: north-west, north-east, south-west, south-east. */
export const CURBS = {
  "0011": "S", "1100": "N", "1010": "W", "0101": "E", "1011": "SW", "0111": "SE", "1110": "NW", "1101": "NE",
  "0010": "SW inner", "0001": "SE inner", "1000": "NW inner", "0100": "NE inner"
};
const GAP = 0.1;                                           // between a crate and the sides of its cell
const HEADROOM = 1.8;                                      // boxes starting above this don't block walking
export const BODY = 0.24;                                  // half-width kept clear around a character

/**
 * A grid of 1 m cells with walls on the cell edges, as in johnson_prompt_demo.blend: a wall is a 1 m segment 0.2 m
 * thick that stands on one cell only, along the side of it nearest the camera, which looks north-east. So it reaches from its
 * grid line 0.2 m to the north or east. Where walls meet at an angle a 0.2 x 0.2 post fills that corner of the cell.
 *
 * Edge "v" (i, j) runs north from vertex (i, j); edge "h" (i, j) runs east from it. Both stand on cell (i, j), so those on
 * the far sides of the map (i = w or j = h) would have no ground under them.
 */
export class World {
  boxes = [];
  props = [];      // boxes {x0..z1} of things that stand about on `taken` cells. Those with a color are drawn as they are
  doors = [];      // doors that slide: {dir, i, j, open: 0 to 1, ...}, across the two cells from (i, j) on

  constructor(w, h) {
    this.w = w; this.h = h;
    this.v = new Array((w + 1) * (h + 1)).fill(null);
    this.hz = new Array((w + 1) * (h + 1)).fill(null);
    this.crate = new Float32Array(w * h);          // height of the box filling a cell, 0 for none
    this.shade = new Uint8Array(w * h).fill(150);  // ground grey
    this.road = new Uint8Array(w * h);             // 1 for cells that are road
    // The ground, at the corners of the cells: corner (i, j) is the south-west one of cell (i, j)
    this.height = new Int8Array((w + 1) * (h + 1));   // in STEPs. Those of a cell differ by one at most
    this.dirt = new Uint8Array((w + 1) * (h + 1));    // 1 for open ground, 0 for paving, or asphalt on a road
    this.cracked = new Uint8Array((w + 1) * (h + 1)); // 1 for cracked desert, 0 for smooth, where all corners of a cell are open ground
    this.solid = new Uint8Array(w * h);            // 1 for rock, as high as a wall. Walls on such a cell are part of it
    this.taken = new Uint8Array(w * h);            // 1 where a prop leaves no room to walk
  }

  at(i, j) { return j * (this.w + 1) + i; }
  cell(i, j) { return j * this.w + i; }
  inside(i, j) { return i >= 0 && j >= 0 && i < this.w && j < this.h; }
  /** What one of the lists by corner holds for a cell: [north-west, north-east, south-west, south-east]. */
  corners(list, i, j) { const a = this.at(i, j), b = a + this.w + 1; return [list[b], list[b + 1], list[a], list[a + 1]]; }
  /** Are all corners of a cell as high? */
  level(i, j) { const a = this.at(i, j), b = a + this.w + 1, z = this.height[a]; return this.height[a + 1] === z && this.height[b] === z && this.height[b + 1] === z; }
  /** The lowest corner of a cell, in metres: walls and crates stand on that. */
  base(i, j) { return this.inside(i, j) ? Math.min(...this.corners(this.height, i, j)) * STEP : 0; }
  /** Put every corner that touches a road a step lower than the rest. */
  sink() {
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) if (this.road[this.cell(i, j)]) { const a = this.at(i, j), b = a + this.w + 1; this.height[a] = this.height[a + 1] = this.height[b] = this.height[b + 1] = -1; }
  }
  /** Which side of a cell its curb is on (see CURBS), or null if it has none: it is level, a road, or open ground, which slopes. */
  curb(i, j) {
    if (this.level(i, j) || this.road[this.cell(i, j)] || this.corners(this.dirt, i, j).every(Boolean)) return null;
    const z = this.corners(this.height, i, j), top = Math.max(...z);
    return CURBS[z.map(v => top - v).join("")] ?? null;
  }
  /** Height of the ground at a point: that of the tiles that are drawn there, but for rubble and dents. */
  floor(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    if (!this.inside(i, j)) return 0;
    if (this.level(i, j)) return this.height[this.at(i, j)] * STEP;
    const z = this.corners(this.height, i, j), [nw, ne, sw, se] = z, u = x - i, v = y - j, side = this.curb(i, j);
    if (!side) return STEP * (u >= v ? sw + (se - sw) * u + (ne - se) * v : sw + (nw - sw) * v + (ne - nw) * u);   // two triangles, that meet along the line from south-west to north-east
    const top = Math.max(...z) * STEP, from = { W: u, E: 1 - u, S: v, N: 1 - v };   // how far in from each side
    if (side.length === 1) {
      const d = from[side];
      if (d < GUTTER) return top - STEP;
      const [a, b, c, e] = this.corners(this.dirt, i, j), broken = side === "S" || side === "N" ? (u < 0.5 ? a && c : b && e) : v < 0.5 ? c && e : a && b;
      return broken ? top - STEP * (1 - d) : top;   // where the curb is broken off the ground slopes
    }
    const a = from[side[0]], b = from[side[1]], inner = side.length > 2;
    const d = inner ? Math.max(a, b) : a < ROUND && b < ROUND ? ROUND - Math.hypot(ROUND - a, ROUND - b) : Math.min(a, b);
    return d < GUTTER ? top - STEP : top;
  }
  /** The heights the ground has within r of a point. */
  floors(x, y, r) { return [...new Set([[-r, -r], [r, -r], [-r, r], [r, r]].map(([a, b]) => this.floor(x + a, y + b)))]; }
  /** Where a ray comes down on the ground, in units of d, or Infinity. */
  land(o, d) {
    if (d[2] >= 0) return Infinity;
    // Only between the highest and the lowest ground can it come down, so go through the cells it passes over there
    const end = (this.lowest - o[2]) / d[2], x = t => o[0] + d[0] * t, y = t => o[1] + d[1] * t;
    if (end < 0) return Infinity;
    const under = t => o[2] + d[2] * t <= this.floor(x(t), y(t)) + 1e-9, next = (p, v) => v > 0 ? (Math.floor(p) + 1 - p) / v : v < 0 ? (Math.ceil(p) - 1 - p) / v : Infinity;
    for (let t = Math.max(0, (this.highest - o[2]) / d[2]); t < end;) {
      const to = Math.min(end, t + Math.max(1e-6, Math.min(next(x(t), d[0]), next(y(t), d[1])))), mid = (t + to) / 2, i = Math.floor(x(mid)), j = Math.floor(y(mid));
      if (under(t)) return t;
      if (!this.inside(i, j) || this.level(i, j)) {
        const at = ((this.inside(i, j) ? this.height[this.at(i, j)] * STEP : 0) - o[2]) / d[2];
        if (at <= to) return Math.max(t, at);
      } else for (let k = 1, a = t; k <= 24; k++) {
        let b = t + (to - t) * k / 24;
        if (under(b)) { for (let n = 0; n < 20; n++) { const c = (a + b) / 2; if (under(c)) b = c; else a = c; } return b; }
        a = b;
      }
      t = to;
    }
    return end;
  }
  edge(dir, i, j) { return i < 0 || j < 0 || i > this.w || j > this.h ? null : (dir === "v" ? this.v : this.hz)[this.at(i, j)]; }
  /**
   * kind: "wall", "window" or "door". Pass null to clear. An opening wider than a cell has for each part `boxes`, what there is of wall
   * as [from, to, z from, z to], and if it is a doorway `mid`, the point to walk through.
   */
  setEdge(dir, i, j, wall) { (dir === "v" ? this.v : this.hz)[this.at(i, j)] = wall && { height: WALL.full, kind: "wall", ...wall }; }

  /** The wall between two neighbouring cells, if any. */
  between(i, j, di, dj) {
    return di ? this.edge("v", di > 0 ? i + 1 : i, j) : this.edge("h", i, dj > 0 ? j + 1 : j);
  }
  /** Is there nothing on a cell that fills it? */
  empty(i, j) { const c = this.cell(i, j); return !this.crate[c] && !this.solid[c] && !this.taken[c]; }
  /** Can a character step from a cell to the next one in one of the four directions? */
  open(i, j, di, dj) {
    if (!this.inside(i + di, j + dj) || !this.empty(i + di, j + dj)) return false;
    const e = this.between(i, j, di, dj);
    return !e || e.kind === "door";
  }

  /** Can a character step diagonally? Only when nothing at all touches the vertex between the four cells. */
  openDiagonal(i, j, di, dj) {
    return this.open(i, j, di, 0) && this.open(i, j, 0, dj) && this.open(i + di, j, 0, dj) && !this.between(i, j, di, 0)
      && !this.between(i, j, 0, dj) && !this.between(i + di, j, 0, dj) && !this.between(i, j + dj, di, 0);
  }

  /** Turn edges and crates into boxes, used for both drawing and collision. */
  build() {
    const out = this.boxes = [];
    if (this.height.every(z => !z)) this.sink();   // nobody has shaped the ground
    this.lowest = Math.min(0, this.height.reduce((a, b) => Math.min(a, b))) * STEP;
    this.highest = Math.max(0, this.height.reduce((a, b) => Math.max(a, b))) * STEP;   // the ground around the map is at 0
    for (let j = 0; j <= this.h; j++) for (let i = 0; i <= this.w; i++) {
      for (const dir of ["v", "h"]) {
        const e = this.edge(dir, i, j);
        if (!e || this.#rock(i, j)) continue;
        const base = this.base(i, j);
        // Start past a post. One at the other end stands on the next cell
        const t0 = this.#crossing(i, j) ? THICK : 0, t1 = 1;
        const along = dir === "v" ? j : i, line = dir === "v" ? i : j;
        const n0 = line, n1 = line + THICK, tall = e.height === WALL.full;   // tall: part of a full-height wall
        const put = (a, b, z0, z1) => out.push(dir === "v"
          ? { x0: n0, x1: n1, y0: along + a, y1: along + b, z0: z0 + base, z1: z1 + base, wall: true, tall, run: "y" }
          : { x0: along + a, x1: along + b, y0: n0, y1: n1, z0: z0 + base, z1: z1 + base, wall: true, tall, run: "x" });
        if (e.boxes) for (const [a, b, z0, z1] of e.boxes) put(Math.max(a, t0), b, z0, z1);
        else if (e.kind === "window") {
          put(t0, t1, 0, SILL);
          put(t0, 0.2, SILL, WINDOW_TOP);
          put(0.8, t1, SILL, WINDOW_TOP);
          put(t0, t1, WINDOW_TOP, e.height);
        } else if (e.kind === "door") {
          put(t0, JAMB, 0, LINTEL);   // a post makes the jamb by itself
          put(1 - JAMB, t1, 0, LINTEL);
          put(t0, t1, LINTEL, e.height);
        } else put(t0, t1, 0, e.height);
      }
      const post = !this.#rock(i, j) && this.#crossing(i, j);
      const under = this.base(i, j);
      if (post) out.push({ x0: i, x1: i + THICK, y0: j, y1: j + THICK, z0: under, z1: under + post.height, wall: true, tall: post.height === WALL.full, post: true, run: post.run });
    }
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const height = this.crate[this.cell(i, j)], z0 = this.base(i, j);
      if (!height) continue;
      const corner = this.#crossing(i, j), x0 = i + (corner || this.edge("v", i, j) ? THICK : GAP), y0 = j + (corner || this.edge("h", i, j) ? THICK : GAP);   // up against a wall
      out.push({ x0, y0, z0, x1: x0 + 1 - 2 * GAP, y1: y0 + 1 - 2 * GAP, z1: z0 + height, wall: true, crate: true });
    }
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {   // rock, where there is a way to reach it
      if (this.#rock(i, j) && [-1, 0, 1].some(a => [-1, 0, 1].some(b => this.inside(i + a, j + b) && !this.#rock(i + a, j + b))))
        out.push({ x0: i, y0: j, z0: 0, x1: i + 1, y1: j + 1, z1: WALL.full, wall: true, rock: true });
    }
    for (const p of this.props) out.push({ wall: true, prop: true, ...p });
    for (const d of this.doors) {   // shut in the middle of the wall
      const [x, y, along] = [d.i, d.j, [0.3, 1.7]], [a, b] = [0.06, 0.14];
      out.push({ ...(d.dir === "v" ? { x0: x + a, x1: x + b, y0: y + along[0], y1: y + along[1], run: "y" } : { x0: x + along[0], x1: x + along[1], y0: y + a, y1: y + b, run: "x" }), z0: 0, z1: LINTEL, wall: true, door: d });
    }
    for (let k = out.length - 1; k >= 0; k--) {   // a doorway by a post has no jamb of its own
      const b = out[k];
      if (b.x1 - b.x0 < 1e-6 || b.y1 - b.y0 < 1e-6 || b.z1 - b.z0 < 1e-6) out.splice(k, 1);
    }
    this.lookup = Array.from({ length: this.w * this.h }, () => []);
    for (const b of out) {
      b.stamp = 0;
      for (let j = Math.floor(b.y0 - 1e-6); j <= Math.floor(b.y1 + 1e-6); j++)
        for (let i = Math.floor(b.x0 - 1e-6); i <= Math.floor(b.x1 + 1e-6); i++)
          if (this.inside(i, j)) this.lookup[this.cell(i, j)].push(b);
    }
    this.stamp = 0;
    return this;
  }

  #rock(i, j) { return this.inside(i, j) && !!this.solid[this.cell(i, j)]; }

  /** The edges of the sidewalks along the roads, as boxes {x0, y0, x1, y1}. Only to be drawn: people step over them. */
  curbs() {
    const out = [], low = (i, j) => this.inside(i, j) && !!this.road[this.cell(i, j)], high = (i, j) => this.inside(i, j) && !this.road[this.cell(i, j)];
    for (const side of [0, 1]) {   // 0: the sidewalk is north or east of the line, 1: south or west
      for (let j = 1; j < this.h; j++) for (let i = 0; i < this.w; i++) {
        const is = i => high(i, j - side) && low(i, j - 1 + side), from = i;
        if (!is(i)) continue;
        while (is(i + 1)) i++;
        out.push({ x0: from, x1: i + 1, y0: j - side * CURB, y1: j + (1 - side) * CURB });
      }
      for (let i = 1; i < this.w; i++) for (let j = 0; j < this.h; j++) {
        const is = j => high(i - side, j) && low(i - 1 + side, j), from = j;
        if (!is(j)) continue;
        while (is(j + 1)) j++;
        // At a corner the one running east has the whole of it
        out.push({ x0: i - side * CURB, x1: i + (1 - side) * CURB, y0: from + (low(i - side, from - 1) ? CURB : 0), y1: j + 1 - (low(i - side, j + 1) ? CURB : 0) });
      }
    }
    return out;
  }

  /**
   * The post at a vertex where walls meet at an angle, or null: as tall as the tallest of them.
   * run is the line it belongs to: "x" or "y" when a wall carries straight on through it, "cross" for both, "corner" for neither.
   */
  post(i, j) { return this.#crossing(i, j); }
  #crossing(i, j) {
    const n = this.edge("v", i, j), s = this.edge("v", i, j - 1), e = this.edge("h", i, j), w = this.edge("h", i - 1, j);
    if (!(n || s) || !(e || w)) return null;
    const run = n && s && e && w ? "cross" : n && s ? "y" : e && w ? "x" : "corner";
    return { run, height: Math.max(...[n, s, e, w].map(o => o?.height ?? 0)) };
  }

  /** First box hit by a ray. d need not be a unit vector: t is in units of d. Returns {t, box, axis} or null. */
  raycast(o, d, tMax = 1) {
    let i = Math.floor(o[0]), j = Math.floor(o[1]), best = null, bestT = tMax;
    const si = Math.sign(d[0]), sj = Math.sign(d[1]);
    const dx = si ? Math.abs(1 / d[0]) : Infinity, dy = sj ? Math.abs(1 / d[1]) : Infinity;
    let tx = si ? (si > 0 ? i + 1 - o[0] : o[0] - i) * dx : Infinity;
    let ty = sj ? (sj > 0 ? j + 1 - o[1] : o[1] - j) * dy : Infinity;
    for (let t = 0, guard = 0; t <= bestT && guard < 1000; guard++) {
      if (this.inside(i, j)) for (const b of this.lookup[this.cell(i, j)]) {
        if (b.door?.open > 0.5) continue;
        const hit = rayBox(o, d, b, bestT);
        if (hit) { best = { ...hit, box: b }; bestT = hit.t; }
      }
      if (tx < ty) { t = tx; tx += dx; i += si; } else { t = ty; ty += dy; j += sj; }
    }
    return best;
  }

  /** Is the straight line between two points clear of walls? */
  sees(a, b) { return !this.raycast(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]); }

  *#near(x0, y0, x1, y1) {
    for (let j = Math.floor(y0); j <= Math.floor(y1); j++) for (let i = Math.floor(x0); i <= Math.floor(x1); i++)
      if (this.inside(i, j)) for (const b of this.lookup[this.cell(i, j)]) if (b.z0 < HEADROOM && !b.door) yield b;   // doors make way
  }

  /** Is there room for a character here? */
  free(x, y, r = BODY) {
    if (x < r || y < r || x > this.w - r || y > this.h - r) return false;
    for (const b of this.#near(x - r, y - r, x + r, y + r))
      if (x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r) return false;
    return true;
  }

  /** Can a character walk the straight line from a to b? */
  clear(a, b, r = BODY) {
    const n = Math.ceil(dist2d(a, b) / 0.8) || 1, dx = b[0] - a[0], dy = b[1] - a[1], stamp = ++this.stamp;
    for (let k = 0; k <= n; k++) {
      const x = a[0] + dx * k / n, y = a[1] + dy * k / n;
      for (const box of this.#near(x - 0.7, y - 0.7, x + 0.7, y + 0.7)) {
        if (box.stamp === stamp) continue;
        box.stamp = stamp;
        let t0 = 0, t1 = 1;
        for (const [o, d, lo, hi] of [[a[0], dx, box.x0 - r, box.x1 + r], [a[1], dy, box.y0 - r, box.y1 + r]]) {
          if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) t0 = 2; continue; }
          const p = (lo - o) / d, q = (hi - o) / d;
          t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
        }
        if (t0 < t1 - 1e-9) return false;
      }
    }
    return true;
  }

  /** Push a point out of any wall it is too close to. */
  resolve(p, r = BODY) {
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const b of this.#near(p[0] - r, p[1] - r, p[0] + r, p[1] + r)) {
        const l = p[0] - b.x0 + r, e = b.x1 + r - p[0], s = p[1] - b.y0 + r, n = b.y1 + r - p[1], m = Math.min(l, e, s, n);
        if (m <= 1e-6) continue;
        if (m === l) p[0] -= m; else if (m === e) p[0] += m; else if (m === s) p[1] -= m; else p[1] += m;
        moved = true;
      }
      if (!moved) break;
    }
    p[0] = clamp(p[0], r, this.w - r); p[1] = clamp(p[1], r, this.h - r);
    return p;
  }

  /** Mark every cell that can be walked to from (i, j). */
  flood(i, j) {
    const seen = new Uint8Array(this.w * this.h), queue = [[i, j]];
    seen[this.cell(i, j)] = 1;
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!this.open(x, y, dx, dy) || seen[this.cell(x + dx, y + dy)]) continue;
        seen[this.cell(x + dx, y + dy)] = 1;
        queue.push([x + dx, y + dy]);
      }
    }
    return seen;
  }
}

/** Slab test against an axis-aligned box {x0..z1}. Returns {t, axis} or null; a ray starting inside hits at t = 0. */
export function rayBox(o, d, b, tMax = 1) {
  let t0 = 0, t1 = tMax, axis = 2;
  for (let a = 0; a < 3; a++) {
    const lo = a === 0 ? b.x0 : a === 1 ? b.y0 : b.z0, hi = a === 0 ? b.x1 : a === 1 ? b.y1 : b.z1;
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) return null; continue; }
    const p = (lo - o[a]) / d[a], q = (hi - o[a]) / d[a], near = Math.min(p, q);
    if (near > t0) { t0 = near; axis = a; }
    t1 = Math.min(t1, Math.max(p, q));
    if (t0 > t1) return null;
  }
  return { t: t0, axis };
}
