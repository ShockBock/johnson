import { clamp, dist2d } from "./math.js";

export const THICK = 0.2;                                  // wall thickness
export const WALL = { low: 0.5, waist: 1.0, chest: 1.5, full: 2.0 };
export const SILL = 1.0, WINDOW_TOP = 1.75, LINTEL = 1.85, JAMB = 0.1;
export const DROP = 0.1, CURB = 0.2;                       // how far roads lie below the sidewalk, and how wide its edge is, as in johnson_prompt_demo.blend
const HALF = THICK / 2;
const HEADROOM = 1.8;                                      // boxes starting above this don't block walking
export const BODY = 0.24;                                  // half-width kept clear around a character

/**
 * A grid of 1 m cells with walls on the cell edges, as in johnson_wall_demo.blend: a wall is a 1 m segment 0.2 m
 * thick, centred on the grid line. Where walls meet at an angle a 0.2 x 0.2 post fills the crossing, and they stop at it.
 *
 * Edge "v" (i, j) runs north from vertex (i, j); edge "h" (i, j) runs east from it.
 */
export class World {
  boxes = [];

  constructor(w, h) {
    this.w = w; this.h = h;
    this.v = new Array((w + 1) * (h + 1)).fill(null);
    this.hz = new Array((w + 1) * (h + 1)).fill(null);
    this.crate = new Float32Array(w * h);          // height of the box filling a cell, 0 for none
    this.shade = new Uint8Array(w * h).fill(150);  // ground grey
    this.road = new Uint8Array(w * h);             // 1 for cells that lie DROP lower
  }

  at(i, j) { return j * (this.w + 1) + i; }
  cell(i, j) { return j * this.w + i; }
  inside(i, j) { return i >= 0 && j >= 0 && i < this.w && j < this.h; }
  /** Height of the ground at a point. */
  floor(x, y) { const i = Math.floor(x), j = Math.floor(y); return this.inside(i, j) && this.road[this.cell(i, j)] ? -DROP : 0; }
  /** The heights the ground has within r of a point. */
  floors(x, y, r) { return [...new Set([[-r, -r], [r, -r], [-r, r], [r, r]].map(([a, b]) => this.floor(x + a, y + b)))]; }
  /** Where a ray comes down on the ground, in units of d, or Infinity. */
  land(o, d) {
    if (d[2] >= 0) return Infinity;
    const t = -o[2] / d[2], low = (-DROP - o[2]) / d[2];
    if (t >= 0 && !this.floor(o[0] + d[0] * t, o[1] + d[1] * t)) return t;
    return low >= 0 ? low : Infinity;
  }
  edge(dir, i, j) { return i < 0 || j < 0 || i > this.w || j > this.h ? null : (dir === "v" ? this.v : this.hz)[this.at(i, j)]; }
  /** kind: "wall", "window" or "door". Pass null to clear. */
  setEdge(dir, i, j, wall) { (dir === "v" ? this.v : this.hz)[this.at(i, j)] = wall && { height: WALL.full, kind: "wall", ...wall }; }

  /** The wall between two neighbouring cells, if any. */
  between(i, j, di, dj) {
    return di ? this.edge("v", di > 0 ? i + 1 : i, j) : this.edge("h", i, dj > 0 ? j + 1 : j);
  }
  /** Can a character step from a cell to the next one in one of the four directions? */
  open(i, j, di, dj) {
    if (!this.inside(i + di, j + dj) || this.crate[this.cell(i + di, j + dj)]) return false;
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
    for (let j = 0; j <= this.h; j++) for (let i = 0; i <= this.w; i++) {
      for (const dir of ["v", "h"]) {
        const e = this.edge(dir, i, j);
        if (!e) continue;
        const base = this.#base(...(dir === "v" ? [[i - 1, j], [i, j]] : [[i, j - 1], [i, j]]));
        // Stop short of a post at either end
        const t0 = this.#crossing(i, j) ? HALF : 0, t1 = (dir === "v" ? this.#crossing(i, j + 1) : this.#crossing(i + 1, j)) ? 1 - HALF : 1;
        const along = dir === "v" ? j : i, line = dir === "v" ? i : j;
        const n0 = line - HALF, n1 = line + HALF;
        const put = (a, b, z0, z1) => out.push(dir === "v"
          ? { x0: n0, x1: n1, y0: along + a, y1: along + b, z0: z0 + base, z1: z1 + base, wall: true, run: "y" }
          : { x0: along + a, x1: along + b, y0: n0, y1: n1, z0: z0 + base, z1: z1 + base, wall: true, run: "x" });
        if (e.kind === "window") {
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
      const post = this.#crossing(i, j);
      const under = post && this.#base([i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]);
      if (post) out.push({ x0: i - HALF, x1: i + HALF, y0: j - HALF, y1: j + HALF, z0: under, z1: under + post.height, wall: true, post: true, run: post.run });
    }
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const height = this.crate[this.cell(i, j)], z0 = this.#base([i, j]);
      if (height) out.push({ x0: i + HALF, y0: j + HALF, z0, x1: i + 1 - HALF, y1: j + 1 - HALF, z1: z0 + height, wall: true, crate: true });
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

  // The lowest ground among some cells, for what stands on them
  #base(...cells) { return cells.some(([i, j]) => this.inside(i, j) && this.road[this.cell(i, j)]) ? -DROP : 0; }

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
      if (this.inside(i, j)) for (const b of this.lookup[this.cell(i, j)]) if (b.z0 < HEADROOM) yield b;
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
