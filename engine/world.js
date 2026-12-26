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
export const STOREY = WALL.full, SLAB = 0.1;               // from one floor to the next, and how thick a floor is: its top is level with the walls it lies between, as in johnson_prompt_demo.blend
export const FLIGHT = 3, RISERS = 10;                      // cells a flight of stairs takes, and its steps
const RAIL = 0.06, GUARD = 0.9;                            // how thick and how high a railing is
const UNDER = 0.12;                                        // what is this far below a floor, or nearer, is on it

/**
 * One storey: walls on the edges of its cells, and what stands on them. Storey 0 is the World itself, which has the ground under it.
 * The others have a floor on some cells only.
 */
export class Storey {
  constructor(w, h, level) {
    this.w = w; this.h = h;
    this.storey = level; this.z = level * STOREY;  // which one it is, and how high its floor is
    this.v = new Array((w + 1) * (h + 1)).fill(null);
    this.hz = new Array((w + 1) * (h + 1)).fill(null);
    this.crate = new Float32Array(w * h);          // height of the box filling a cell, 0 for none
    this.solid = new Uint8Array(w * h);            // 1 for rock, as high as a wall. Walls on such a cell are part of it
    this.taken = new Uint8Array(w * h);            // 1 where a prop leaves no room to walk
    this.floored = new Uint8Array(w * h).fill(level ? 0 : 1);   // 1 where there is a floor
    this.stair = new Uint16Array(w * h);           // for cells with stairs up from here, the number of the flight in World.flights, from 1
    this.block = new Uint16Array(w * h);           // a number for what is shown or hidden together, 0 for what is always there
  }

  at(i, j) { return j * (this.w + 1) + i; }
  cell(i, j) { return j * this.w + i; }
  inside(i, j) { return i >= 0 && j >= 0 && i < this.w && j < this.h; }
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
  /** Is there nothing on a cell that fills it, and a floor to stand on? */
  empty(i, j) { const c = this.cell(i, j); return !this.crate[c] && !this.solid[c] && !this.taken[c] && !this.stair[c] && !!this.floored[c]; }
  /** Can a character step from a cell to the next one in one of the four directions, on this storey? */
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

  /**
   * The post at a vertex where walls meet at an angle, or null: as tall as the tallest of them.
   * run is the line it belongs to: "x" or "y" when a wall carries straight on through it, "cross" for both, "corner" for neither.
   */
  post(i, j) {
    const n = this.edge("v", i, j), s = this.edge("v", i, j - 1), e = this.edge("h", i, j), w = this.edge("h", i - 1, j);
    if (!(n || s) || !(e || w)) return null;
    const run = n && s && e && w ? "cross" : n && s ? "y" : e && w ? "x" : "corner";
    return { run, height: Math.max(...[n, s, e, w].map(o => o?.height ?? 0)) };
  }
}

/**
 * A grid of 1 m cells with walls on the cell edges, as in johnson_prompt_demo.blend: a wall is a 1 m segment 0.2 m
 * thick that stands on one cell only, along the side of it nearest the camera, which looks north-east. So it reaches from its
 * grid line 0.2 m to the north or east. Where walls meet at an angle a 0.2 x 0.2 post fills that corner of the cell.
 *
 * Edge "v" (i, j) runs north from vertex (i, j); edge "h" (i, j) runs east from it. Both stand on cell (i, j), so those on
 * the far sides of the map (i = w or j = h) would have no ground under them.
 */
export class World extends Storey {
  storeys = [this];
  flights = [];    // stairs: {storey they lead up from, i, j: the cell at their foot, dir: "n" or "e", the way they go up}
  boxes = [];
  props = [];      // boxes {x0..z1} of things that stand about on `taken` cells. Those with a color are drawn as they are
  doors = [];      // doors that slide: {dir, i, j, open: 0 to 1, ...}, across the two cells from (i, j) on

  constructor(w, h) {
    super(w, h, 0);
    this.shade = new Uint8Array(w * h).fill(150);  // ground grey
    this.road = new Uint8Array(w * h);             // 1 for cells that are road
    // The ground, at the corners of the cells: corner (i, j) is the south-west one of cell (i, j)
    this.height = new Int8Array((w + 1) * (h + 1));   // in STEPs. Those of a cell differ by one at most
    this.dirt = new Uint8Array((w + 1) * (h + 1));    // 1 for open ground, 0 for paving, or asphalt on a road
    this.cracked = new Uint8Array((w + 1) * (h + 1)); // 1 for cracked desert, 0 for smooth, where all corners of a cell are open ground
  }

  /** Put one more storey on top, with no floor yet. */
  addStorey() { const s = new Storey(this.w, this.h, this.storeys.length); this.storeys.push(s); return s; }

  /** Put stairs up from a storey. They take away the floor above them. */
  addFlight(storey, i, j, dir) {
    const f = { storey, i, j, dir };
    this.flights.push(f);
    for (const [a, b] of this.steps(f)) { this.storeys[storey].stair[this.cell(a, b)] = this.flights.length; this.storeys[storey + 1].floored[this.cell(a, b)] = 0; }
    return f;
  }
  /** The cells of a flight, from its foot up. from, to: which of them. -1 is where one gets on and FLIGHT where one gets off, a storey higher. */
  steps({ i, j, dir }, from = 0, to = FLIGHT - 1) { return Array.from({ length: to - from + 1 }, (_, k) => dir === "e" ? [i + from + k, j] : [i, j + from + k]); }
  /** How high one stands on a flight, at a distance from its foot. */
  climb(f, along) { return f.storey * STOREY + clamp(along / FLIGHT * STOREY + STOREY / RISERS / 2, 0, STOREY); }

  /** The storey something at a point is on, given how high it is. On stairs it is the one they lead up from. */
  storeyAt(x, y, z = 0) {
    const i = Math.floor(x), j = Math.floor(y);
    if (!this.inside(i, j)) return 0;
    let k = clamp(Math.floor((z + UNDER) / STOREY), 0, this.storeys.length - 1);
    for (const c = this.cell(i, j); k > 0 && !this.storeys[k].floored[c]; k--) if (this.storeys[k].stair[c]) break;
    return k;
  }
  /** The flight at a point, or null. */
  flightAt(x, y, z = 0) { const i = Math.floor(x), j = Math.floor(y); return this.inside(i, j) ? this.flights[this.storeys[this.storeyAt(x, y, z)].stair[this.cell(i, j)] - 1] ?? null : null; }
  /** The number of the block a point belongs to, see Storey.block. */
  blockAt(x, y, z) { const k = this.storeyAt(x, y, z), i = Math.floor(x), j = Math.floor(y); return k && this.inside(i, j) ? this.storeys[k].block[this.cell(i, j)] : 0; }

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
  /** Height of what one stands on at a point, given how high one is: the ground, a floor or stairs. */
  floor(x, y, z = 0) {
    if (this.storeys.length > 1) {
      const f = this.flightAt(x, y, z);
      if (f) return this.climb(f, f.dir === "e" ? x - f.i : y - f.j);
      const k = this.storeyAt(x, y, z);
      if (k) return k * STOREY;
    }
    return this.ground(x, y);
  }
  /** Height of the ground at a point: that of the tiles that are drawn there, but for rubble and dents. */
  ground(x, y) {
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
  floors(x, y, r) { return [...new Set([[-r, -r], [r, -r], [-r, r], [r, r]].map(([a, b]) => this.ground(x + a, y + b)))]; }
  /** Where a ray comes down on the ground, in units of d, or Infinity. */
  land(o, d) {
    if (d[2] >= 0) return Infinity;
    // Only between the highest and the lowest ground can it come down, so go through the cells it passes over there
    const end = (this.lowest - o[2]) / d[2], x = t => o[0] + d[0] * t, y = t => o[1] + d[1] * t;
    if (end < 0) return Infinity;
    const under = t => o[2] + d[2] * t <= this.ground(x(t), y(t)) + 1e-9, next = (p, v) => v > 0 ? (Math.floor(p) + 1 - p) / v : v < 0 ? (Math.ceil(p) - 1 - p) / v : Infinity;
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
  /** What is seen along a ray that goes down, walls apart: {t, point, flight} on the first floor, stairs or ground. shown(block): is that block to be seen? */
  look(o, d, shown = () => true) {
    const at = t => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], visible = (s, i, j) => { const b = s.block[this.cell(i, j)]; return !s.storey || !b || shown(b); };
    let best = this.land(o, d), flight = null;
    for (const s of this.storeys.slice(1).reverse()) {
      const t = (s.z - o[2]) / d[2], p = at(t), i = Math.floor(p[0]), j = Math.floor(p[1]);
      if (!(t >= 0 && t < best) || !this.inside(i, j) || !visible(s, i, j)) continue;
      const down = this.flights[this.storeys[s.storey - 1].stair[this.cell(i, j)] - 1];
      if (s.floored[this.cell(i, j)] || down) { best = t; flight = down ?? null; break; }   // the gap above stairs counts as the stairs
    }
    const slope = STOREY / FLIGHT;
    for (const f of this.flights) {
      const a = f.dir === "e" ? 0 : 1, from = a ? f.j : f.i, side = a ? f.i : f.j;
      const t = (this.climb(f, 0) + slope * (o[a] - from) - o[2]) / (d[2] - slope * d[a]), p = at(t);
      if (t >= 0 && t < best && p[a] >= from && p[a] < from + FLIGHT && p[1 - a] >= side && p[1 - a] < side + 1 && visible(this.storeys[f.storey], f.i, f.j)) { best = t; flight = f; }
    }
    return { t: best, point: at(best), flight };
  }

  /** The cell and storey one gets to from another by a step in any of the eight directions, as a node: storey * w * h + cell. -1 if there is no way. */
  next(k, i, j, di, dj) {
    const s = this.storeys[k], n = this.w * this.h, x = i + di, y = j + dj;
    if (!this.inside(x, y)) return -1;
    const here = this.cell(i, j), there = this.cell(x, y);
    if (!s.stair[here]) {
      if (di && dj) return s.openDiagonal(i, j, di, dj) ? k * n + there : -1;
      if (s.open(i, j, di, dj)) return k * n + there;
      if (this.storeys.length < 2) return -1;
    }
    const way = f => di * (f.dir === "e") + dj * (f.dir === "n");
    const f = this.flights[s.stair[here] - 1];
    if (f) {   // along the stairs only
      const at = f.dir === "e" ? i - f.i : j - f.j, up = di && dj ? 0 : way(f), to = this.storeys[k + (up > 0 && at === FLIGHT - 1 ? 1 : 0)];
      if (!up) return -1;
      if (at + up >= 0 && at + up < FLIGHT) return k * n + there;
      return to.empty(x, y) && !to.between(i, j, di, dj) ? to.storey * n + there : -1;
    }
    if (s.between(i, j, di, dj)) return -1;
    const up = this.flights[s.stair[there] - 1], down = k ? this.flights[this.storeys[k - 1].stair[there] - 1] : null;
    if (up && way(up) > 0 && up.i === x && up.j === y) return k * n + there;
    if (!s.floored[there] && down && way(down) < 0 && there === this.cell(...this.steps(down).at(-1))) return (k - 1) * n + there;
    return -1;
  }
  /** Turn edges and crates into boxes, used for both drawing and collision. */
  build() {
    const out = this.boxes = [];
    if (this.height.every(z => !z)) this.sink();   // nobody has shaped the ground
    this.lowest = Math.min(0, this.height.reduce((a, b) => Math.min(a, b))) * STEP;
    this.highest = Math.max(0, this.height.reduce((a, b) => Math.max(a, b))) * STEP;   // the ground around the map is at 0
    const base = (s, i, j) => s.storey ? s.z : this.base(i, j);
    for (const s of this.storeys) {
      for (let j = 0; j <= this.h; j++) for (let i = 0; i <= this.w; i++) {
        for (const dir of ["v", "h"]) {
          const e = s.edge(dir, i, j);
          if (!e || this.#rock(i, j)) continue;
          const foot = base(s, i, j);
          // Start past a post. One at the other end stands on the next cell
          const t0 = s.post(i, j) ? THICK : 0, t1 = 1;
          const along = dir === "v" ? j : i, line = dir === "v" ? i : j;
          const n0 = line, n1 = line + THICK, tall = e.height === WALL.full;   // tall: part of a full-height wall
          const put = (a, b, z0, z1) => out.push(dir === "v"
            ? { x0: n0, x1: n1, y0: along + a, y1: along + b, z0: z0 + foot, z1: z1 + foot, wall: true, storey: s.storey, tall, run: "y" }
            : { x0: along + a, x1: along + b, y0: n0, y1: n1, z0: z0 + foot, z1: z1 + foot, wall: true, storey: s.storey, tall, run: "x" });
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
        const post = !this.#rock(i, j) && s.post(i, j);
        const under = base(s, i, j);
        if (post) out.push({ x0: i, x1: i + THICK, y0: j, y1: j + THICK, z0: under, z1: under + post.height, wall: true, storey: s.storey, tall: post.height === WALL.full, post: true, run: post.run });
      }
      for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
        const height = s.crate[this.cell(i, j)], z0 = base(s, i, j);
        if (!height) continue;
        const corner = s.post(i, j), x0 = i + (corner || s.edge("v", i, j) ? THICK : GAP), y0 = j + (corner || s.edge("h", i, j) ? THICK : GAP);   // up against a wall
        out.push({ x0, y0, z0, x1: x0 + 1 - 2 * GAP, y1: y0 + 1 - 2 * GAP, z1: z0 + height, wall: true, storey: s.storey, crate: true });
      }
    }
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {   // rock, where there is a way to reach it
      if (this.#rock(i, j) && [-1, 0, 1].some(a => [-1, 0, 1].some(b => this.inside(i + a, j + b) && !this.#rock(i + a, j + b))))
        out.push({ x0: i, y0: j, z0: 0, x1: i + 1, y1: j + 1, z1: WALL.full, wall: true, rock: true });
    }
    for (const p of this.props) out.push({ wall: true, prop: true, storey: 0, ...p });
    this.#lay(out);
    for (const d of this.doors) {   // shut in the middle of the wall
      const [x, y, along] = [d.i, d.j, [0.3, 1.7]], [a, b] = [0.06, 0.14];
      out.push({ ...(d.dir === "v" ? { x0: x + a, x1: x + b, y0: y + along[0], y1: y + along[1], run: "y" } : { x0: x + along[0], x1: x + along[1], y0: y + a, y1: y + b, run: "x" }), z0: 0, z1: LINTEL, wall: true, storey: 0, door: d });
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

  // Floors, a box for each cell, and stairs with their railings. A floor lies right over the walls inside a building (the renderer sees to it that their
  // tops don't show), but leaves out the part where an outer wall, or an ornament on it, reaches up to it: that would show from outside.
  #lay(out) {
    const up = this.storeys.map(() => new Map());   // for each storey and cell, what reaches up to the next floor
    for (const b of out) {
      if (b.z1 < (b.storey + 1) * STOREY - 1e-6 || !this.storeys[b.storey + 1]) continue;
      for (let j = Math.floor(b.y0 + 1e-6); j <= Math.floor(b.y1 - 1e-6); j++) for (let i = Math.floor(b.x0 + 1e-6); i <= Math.floor(b.x1 - 1e-6); i++) {
        const c = this.cell(i, j), list = up[b.storey].get(c);
        if (list) list.push(b); else up[b.storey].set(c, [b]);
      }
    }
    for (const s of this.storeys.slice(1)) for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const c = this.cell(i, j);
      if (!s.floored[c]) continue;
      const under = this.storeys[s.storey - 1], indoors = (i, j) => this.inside(i, j) && !!(s.floored[this.cell(i, j)] || under.stair[this.cell(i, j)]);
      const west = !indoors(i - 1, j), south = !indoors(i, j - 1), outer = b => b.prop || (west && b.x1 < i + THICK + 1e-6) || (south && b.y1 < j + THICK + 1e-6);
      let parts = [[i, j, i + 1, j + 1]];
      for (const b of up[s.storey - 1].get(c) ?? []) if (outer(b)) parts = parts.flatMap(p => without(p, b));
      for (const [x0, y0, x1, y1] of parts) out.push({ x0, y0, z0: s.z - SLAB, x1, y1, z1: s.z, slab: true, storey: s.storey });
    }
    for (const f of this.flights) {
      const z = f.storey * STOREY, east = f.dir === "e", tread = FLIGHT / RISERS;
      const put = (a0, a1, b0, b1, z0, z1, what) => out.push({ ...(east ? { x0: f.i + a0, x1: f.i + a1, y0: f.j + b0, y1: f.j + b1 } : { x0: f.i + b0, x1: f.i + b1, y0: f.j + a0, y1: f.j + a1 }), z0: z + z0, z1: z + z1, storey: f.storey, ...what });
      for (let k = 0; k < RISERS; k++) put(k * tread, (k + 1) * tread, 0, 1, 0, (k + 1) * STOREY / RISERS, { step: true });
      for (const b of [0, 1 - RAIL]) put(0, FLIGHT, b, b + RAIL, 0, STOREY + GUARD, { rail: true });
      put(FLIGHT - RAIL, FLIGHT, 0, 1, 0, STOREY - 0.3, { rail: true });      // nobody walks in under the top step,
      put(0, RAIL, 0, 1, STOREY + 0.3, STOREY + GUARD, { rail: true });       // or steps off the floor above at the low end
    }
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

  /** First box hit by a ray. d need not be a unit vector: t is in units of d. Returns {t, box, axis} or null. */
  raycast(o, d, tMax = 1) {
    let i = Math.floor(o[0]), j = Math.floor(o[1]), best = null, bestT = tMax;
    const si = Math.sign(d[0]), sj = Math.sign(d[1]);
    const dx = si ? Math.abs(1 / d[0]) : Infinity, dy = sj ? Math.abs(1 / d[1]) : Infinity;
    let tx = si ? (si > 0 ? i + 1 - o[0] : o[0] - i) * dx : Infinity;
    let ty = sj ? (sj > 0 ? j + 1 - o[1] : o[1] - j) * dy : Infinity;
    for (let t = 0, guard = 0; t <= bestT && guard < 1000; guard++) {
      if (this.inside(i, j)) for (const b of this.lookup[this.cell(i, j)]) {
        if (b.door?.open > 0.5 || b.rail) continue;
        const hit = rayBox(o, d, b, bestT);
        if (hit) { best = { ...hit, box: b }; bestT = hit.t; }
      }
      if (tx < ty) { t = tx; tx += dx; i += si; } else { t = ty; ty += dy; j += sj; }
    }
    return best;
  }

  /** Is the straight line between two points clear of walls? */
  sees(a, b) { return !this.raycast(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]); }

  // What stops someone at a height from walking. Doors make way, and floors and stairs are walked on
  *#near(x0, y0, x1, y1, z = 0) {
    const up = z >= 1.5, low = up ? z + 0.15 : -Infinity, high = up ? z + HEADROOM : HEADROOM;   // from high on the stairs on, the walls below are out of the way
    for (let j = Math.floor(y0); j <= Math.floor(y1); j++) for (let i = Math.floor(x0); i <= Math.floor(x1); i++)
      if (this.inside(i, j)) for (const b of this.lookup[this.cell(i, j)]) if (b.z0 < high && b.z1 > low && !b.door && !b.slab && !b.step) yield b;
  }

  /** Is there room for a character here? */
  free(x, y, r = BODY, z = 0) {
    if (x < r || y < r || x > this.w - r || y > this.h - r) return false;
    for (const b of this.#near(x - r, y - r, x + r, y + r, z))
      if (x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r) return false;
    return true;
  }

  /** Can a character walk the straight line from a to b, on the storey a is on? */
  clear(a, b, r = BODY) {
    const n = Math.ceil(dist2d(a, b) / 0.8) || 1, dx = b[0] - a[0], dy = b[1] - a[1], stamp = ++this.stamp;
    for (let k = 0; k <= n; k++) {
      const x = a[0] + dx * k / n, y = a[1] + dy * k / n;
      for (const box of this.#near(x - 0.7, y - 0.7, x + 0.7, y + 0.7, a[2])) {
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
      for (const b of this.#near(p[0] - r, p[1] - r, p[0] + r, p[1] + r, p[2])) {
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

  /** Mark every node that can be walked to from cell (i, j) of a storey: the cells of the ground first, then those of the storeys above. */
  flood(i, j, storey = 0) {
    const n = this.w * this.h, seen = new Uint8Array(n * this.storeys.length), queue = [storey * n + this.cell(i, j)];
    seen[queue[0]] = 1;
    while (queue.length) {
      const at = queue.pop(), c = at % n, x = c % this.w, y = (c - x) / this.w, k = (at - c) / n;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const to = this.next(k, x, y, dx, dy);
        if (to < 0 || seen[to]) continue;
        seen[to] = 1;
        queue.push(to);
      }
    }
    return seen;
  }
}

/** What is left of a rectangle [x0, y0, x1, y1] outside of a box, as rectangles. */
function without([x0, y0, x1, y1], b) {
  if (b.x0 >= x1 - 1e-6 || b.x1 <= x0 + 1e-6 || b.y0 >= y1 - 1e-6 || b.y1 <= y0 + 1e-6) return [[x0, y0, x1, y1]];
  const low = Math.max(y0, b.y0), high = Math.min(y1, b.y1);
  return [[x0, y0, x1, low], [x0, high, x1, y1], [x0, low, b.x0, high], [b.x1, low, x1, high]].filter(([a, c, d, e]) => d - a > 1e-6 && e - c > 1e-6);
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
