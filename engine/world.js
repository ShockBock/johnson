import { clamp, dist2d } from "./math.js";
import { THICK, WALL, SLAB, STOREY, HEAD, postAt, wallParts, postParts, postLook, roomIn } from "./walls.js";

export { THICK, WALL, SLAB, STOREY };

export const SILL = 1.0, WINDOW_TOP = 1.75, LINTEL = 1.85;   // of the tiles of vaults
export const DROP = 0.1;                                   // how far roads lie below the sidewalk, as in johnson_prompt_demo.blend
export const STEP = 0.1;                                   // heights of the ground are whole numbers of these
const BENDS = 127;                                         // see World.flat
const GAP = 0.1;                                           // between a crate and the sides of its cell
export const HEADROOM = HEAD - 0.01;                       // boxes starting above this don't block walking, such as what is over a doorway
export const BODY = 0.24;                                  // half-width kept clear around a character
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
   * kind: "wall", "window" or "door". Pass null to clear. side: 1 if it stands on the cell to the north or east of the edge, -1 if on the one to the south or west. look: see LOOKS in walls.js.
   * An opening wider than a cell has for each part `boxes`, what there is of wall as [from, to, z from, z to], and if it is a doorway `mid`, the point to walk through.
   * tiled: it is drawn with tiles, as in vaults. ghost: it only bars the way, for something that isn't a wall.
   */
  setEdge(dir, i, j, wall) { (dir === "v" ? this.v : this.hz)[this.at(i, j)] = wall && { height: WALL.full, kind: "wall", side: 1, ...wall }; }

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

  /** The post at a vertex, see postAt() in walls.js. */
  post(i, j) { return postAt((...at) => this.edge(...at), i, j); }
}

/**
 * A grid of 1 m cells with walls on the cell edges, as in johnson_prompt_demo.blend; walls.js has the shapes.
 *
 * Edge "v" (i, j) runs north from vertex (i, j); edge "h" (i, j) runs east from it. A wall stands on one of the two cells beside it, and
 * unless it says otherwise that is cell (i, j), so those on the far sides of the map (i = w or j = h) would have no ground under them.
 */
export class World extends Storey {
  storeys = [this];
  flights = [];    // stairs: {storey they lead up from, i, j: the cell at their foot, dir: "n" or "e", the way they go up}
  boxes = [];      // walls, crates, things and stairs. Set by build(), as are:
  slabs = [];      // the floors of all storeys, see #lay
  props = [];      // boxes {x0..z1} of things that stand about on `taken` cells. Those with a color are drawn as they are
  doors = [];      // doors that slide: {dir, i, j, open: 0 to 1, ...}, across the two cells from (i, j) on

  constructor(w, h) {
    super(w, h, 0);
    this.shade = new Uint8Array(w * h).fill(150);  // ground grey
    this.road = new Uint8Array(w * h);             // 1 for cells that lie a step lower than the rest, as roads do
    this.flat = new Int8Array(w * h).fill(BENDS);  // the height of cells that stay level whatever lies beside them, in STEPs: curbs, and floors indoors. The others bend, see tops()
    this.room = new Uint8Array(w * h);             // 1 for cells of the ground that are indoors
    // The ground, at the corners of the cells: corner (i, j) is the south-west one of cell (i, j)
    this.height = new Int8Array((w + 1) * (h + 1));   // in STEPs: 0, or -1 where a cell that is lower touches it, see sink()
    this.dirt = new Uint8Array((w + 1) * (h + 1));    // 1 for open ground, 0 for paving, or asphalt on a road
    this.cracked = new Uint8Array((w + 1) * (h + 1)); // 1 for cracked desert, 0 for smooth, where all corners of a cell are open ground
  }

  /** Put one more storey on top, with no floor yet. */
  addStorey() { const s = new Storey(this.w, this.h, this.storeys.length); this.storeys.push(s); return s; }

  /** Is a cell of a storey inside a building? */
  indoors(k, i, j) {
    if (!this.inside(i, j)) return false;
    const c = this.cell(i, j);
    return k ? !!(this.storeys[k].floored[c] || this.storeys[k - 1].stair[c]) : !!this.room[c];
  }
  /** What is around the walls of a storey, for walls.js. */
  around(k) {
    const s = this.storeys[k], up = this.storeys[k + 1];
    return { edge: (...at) => s.edge(...at), indoors: (i, j) => this.indoors(k, i, j), covered: (i, j) => !!up && up.inside(i, j) && !!up.floored[up.cell(i, j)], above: (...at) => up?.edge(...at) ?? null };
  }

  /**
   * Say for every wall of the rooms on which cell it stands. An outer wall stands outside. An inner one stands to the south or west, as in the demo, unless it carries on an outer wall
   * or has one above it: then on the same side as that. If nothing else tells, it keeps clear of stairs. Walls that are neither are left alone.
   */
  standWalls() {
    const own = new Map(), key = (k, dir, i, j) => [k, dir, i, j].join(), list = [];
    for (const s of this.storeys) for (let j = 0; j <= this.h; j++) for (let i = 0; i <= this.w; i++) for (const dir of ["v", "h"]) {
      const e = s.edge(dir, i, j), k = s.storey, [a, b] = dir === "v" ? [this.indoors(k, i - 1, j), this.indoors(k, i, j)] : [this.indoors(k, i, j - 1), this.indoors(k, i, j)];
      if (!e || !(a || b)) continue;
      if (a !== b) e.side = a ? 1 : -1;
      const n = { e, k, dir, i, j, inner: a && b };
      own.set(key(k, dir, i, j), n); list.push(n);
    }
    const next = ({ k, dir, i, j }) => [[k, dir, i, j, 1], [k, dir, i, j, -1]].map(([k, dir, i, j, d]) => own.get(dir === "v" ? key(k, dir, i, j + d) : key(k, dir, i + d, j))).concat(own.get(key(k + 1, dir, i, j)), own.get(key(k - 1, dir, i, j))).filter(Boolean);
    const stairs = (k, i, j) => this.inside(i, j) && !!(this.storeys[k].stair[this.cell(i, j)] || (k && this.storeys[k - 1].stair[this.cell(i, j)]));
    for (const first of list) {
      if (!first.inner || first.done) continue;
      const all = [first];
      let sum = 0, steps = 0;
      first.done = true;
      for (const n of all) {
        const { k, dir, i, j } = n;
        steps += stairs(k, ...(dir === "v" ? [i - 1, j] : [i, j - 1])) - stairs(k, i, j);
        for (const o of next(n)) if (!o.inner) sum += o.e.side * (o.k === k ? 1 : 100); else if (!o.done) { o.done = true; all.push(o); }   // what stands on it matters most
      }
      const side = Math.sign(sum) || Math.sign(steps) || -1;
      for (const n of all) n.e.side = side;
    }
  }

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
  /** How high the top of a cell is at its corners, in STEPs, in the order of corners(). As in johnson_prompt_demo.blend a cell that lies lower takes its corners down with it, and all around it bend to them, but for curbs. */
  tops(i, j) { const f = this.flat[this.cell(i, j)]; return f === BENDS ? this.corners(this.height, i, j) : [f, f, f, f]; }
  /** Are all corners of a cell as high? */
  level(i, j) { const [a, b, c, d] = this.tops(i, j); return a === b && a === c && a === d; }
  /** The lowest corner of a cell, in metres: walls and crates stand on that. */
  base(i, j) { return this.inside(i, j) ? Math.min(...this.tops(i, j)) * STEP : 0; }
  /** How high the foot of a wall is: on the ground that of the higher of the two cells beside it, so that a building beside a curb stands level. */
  foot(k, dir, i, j) { return k ? k * STOREY : this.inside(i, j) || this.inside(i - (dir === "v"), j - (dir === "h")) ? Math.max(...[[i, j], [i - (dir === "v"), j - (dir === "h")]].filter(c => this.inside(...c)).map(c => this.base(...c))) : 0; }
  /** Put every corner that touches a cell of `road` a step lower than the rest. */
  sink() {
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) if (this.road[this.cell(i, j)]) { const a = this.at(i, j), b = a + this.w + 1; this.height[a] = this.height[a + 1] = this.height[b] = this.height[b + 1] = -1; }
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
    const [nw, ne, sw, se] = this.tops(i, j), u = x - i, v = y - j;
    return STEP * (u >= v ? sw + (se - sw) * u + (ne - se) * v : sw + (nw - sw) * v + (ne - nw) * u);   // two triangles, that meet along the line from south-west to north-east
  }
  /** The heights the ground has within r of a point. */
  floors(x, y, r) { return [...new Set([[-r, -r], [r, -r], [-r, r], [r, r]].map(([a, b]) => this.ground(x + a, y + b)))]; }
  /** Where a ray comes down on the top of the floor of a storey, in units of d, or Infinity. The ground goes on beyond the map, and nothing gets through it. */
  land(o, d, storey = 0) {
    if (d[2] >= 0) return Infinity;
    if (storey) {
      const s = this.storeys[storey], t = (s.z - o[2]) / d[2], i = Math.floor(o[0] + d[0] * t), j = Math.floor(o[1] + d[1] * t);
      return t >= 0 && this.inside(i, j) && s.floored[this.cell(i, j)] ? t : Infinity;
    }
    // Only between the highest and the lowest ground can it come down, so go through the cells it passes over there
    const end = (this.lowest - o[2]) / d[2], x = t => o[0] + d[0] * t, y = t => o[1] + d[1] * t;
    if (end < 0) return Infinity;
    const under = t => o[2] + d[2] * t <= this.ground(x(t), y(t)) + 1e-9, next = (p, v) => v > 0 ? (Math.floor(p) + 1 - p) / v : v < 0 ? (Math.ceil(p) - 1 - p) / v : Infinity;
    for (let t = Math.max(0, (this.highest - o[2]) / d[2]); t < end;) {
      const to = Math.min(end, t + Math.max(1e-6, Math.min(next(x(t), d[0]), next(y(t), d[1])))), mid = (t + to) / 2, i = Math.floor(x(mid)), j = Math.floor(y(mid));
      if (under(t)) return t;
      if (!this.inside(i, j) || this.level(i, j)) {
        const at = ((this.inside(i, j) ? this.tops(i, j)[0] * STEP : 0) - o[2]) / d[2];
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
    let best = Infinity, flight = null;
    for (const s of this.storeys.slice().reverse()) {   // from the top down
      const t = this.land(o, d, s.storey), p = at(t < Infinity ? t : (s.z - o[2]) / d[2]), i = Math.floor(p[0]), j = Math.floor(p[1]);
      const down = s.storey && this.inside(i, j) && (s.z - o[2]) / d[2] >= 0 ? this.flights[this.storeys[s.storey - 1].stair[this.cell(i, j)] - 1] : null;   // the gap above stairs counts as the stairs
      if (t === Infinity && !down) continue;
      if (s.storey && !visible(s, i, j)) continue;
      best = t < Infinity ? t : (s.z - o[2]) / d[2]; flight = down ?? null;
      break;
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
  /** Turn edges and crates into boxes, and floors into slabs, used for both drawing and collision. */
  build() {
    const out = [];
    if (this.height.every(z => !z)) this.sink();   // nobody has shaped the ground
    this.lowest = Math.min(0, this.height.reduce((a, b) => Math.min(a, b))) * STEP;
    this.highest = this.flat.reduce((a, b) => b === BENDS ? a : Math.max(a, b), 0) * STEP;   // the ground around the map is at 0
    for (const s of this.storeys) {
      const at = this.around(s.storey), edge = at.edge, rest = (b, foot) => s.storey ? foot : Math.min(foot, this.base(Math.floor((b.x0 + b.x1) / 2), Math.floor((b.y0 + b.y1) / 2)));   // walls reach down to the ground they stand on
      for (let j = 0; j <= this.h; j++) for (let i = 0; i <= this.w; i++) {
        if (this.#rock(i, j)) continue;
        for (const dir of ["v", "h"]) {
          const e = s.edge(dir, i, j);
          if (!e || e.ghost) continue;
          const foot = this.foot(s.storey, dir, i, j), more = { wall: true, storey: s.storey, tall: e.height >= WALL.full, run: dir === "v" ? "y" : "x", tiled: !!e.tiled, look: e.look };   // tall: part of a full-height wall
          for (const b of wallParts(at, dir, i, j)) out.push({ ...b, ...more, z0: b.z0 ? b.z0 + foot : rest(b, foot), z1: b.z1 + foot });
        }
        const post = s.post(i, j);
        if (!post) continue;
        const foot = Math.max(...[["v", i, j], ["v", i, j - 1], ["h", i, j], ["h", i - 1, j]].filter(at => edge(...at)).map(at => this.foot(s.storey, ...at)));
        const more = { wall: true, storey: s.storey, tall: post.height >= WALL.full, post: true, run: post.run, tiled: post.tiled, look: postLook(post.walls) };
        for (const b of postParts(at, i, j)) out.push({ ...b, ...more, z0: b.z0 ? b.z0 + foot : rest(b, foot), z1: b.z1 + foot });
      }
      for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
        const height = s.crate[this.cell(i, j)], z0 = s.storey ? s.z : this.base(i, j);
        if (!height) continue;
        const [x0, y0, x1, y1] = roomIn(edge, i, j, GAP);
        out.push({ x0: i + x0, y0: j + y0, z0, x1: i + x1, y1: j + y1, z1: z0 + height, wall: true, storey: s.storey, crate: true });
      }
    }
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {   // rock, where there is a way to reach it
      if (this.#rock(i, j) && [-1, 0, 1].some(a => [-1, 0, 1].some(b => this.inside(i + a, j + b) && !this.#rock(i + a, j + b))))
        out.push({ x0: i, y0: j, z0: 0, x1: i + 1, y1: j + 1, z1: STOREY, wall: true, rock: true });
    }
    for (const p of this.props) out.push({ wall: true, prop: true, storey: 0, ...p });
    this.#lay(out);
    for (const d of this.doors) {   // shut in the middle of the wall
      const [x, y, along] = [d.i, d.j, [0.3, 1.7]], [a, b] = [0.06, 0.14];
      out.push({ ...(d.dir === "v" ? { x0: x + a, x1: x + b, y0: y + along[0], y1: y + along[1], run: "y" } : { x0: x + along[0], x1: x + along[1], y0: y + a, y1: y + b, run: "x" }), z0: 0, z1: LINTEL, wall: true, storey: 0, door: d });
    }
    this.boxes = out.filter(b => !b.slab);
    this.slabs = [...this.#earth(), ...out.filter(b => b.slab)];
    this.#edges();
    this.lookup = Array.from({ length: this.w * this.h }, () => []);   // what stops shots and sight. For the ground there is land()
    for (const b of out) {
      b.stamp = 0;
      for (let j = Math.floor(b.y0 - 1e-6); j <= Math.floor(b.y1 + 1e-6); j++)
        for (let i = Math.floor(b.x0 - 1e-6); i <= Math.floor(b.x1 + 1e-6); i++)
          if (this.inside(i, j)) this.lookup[this.cell(i, j)].push(b);
    }
    this.stamp = 0;
    return this;
  }

  // Every floor, on the ground as well as above it, is made of slabs: a top, which on the ground may lean, and SLAB of thickness under it. A curb goes down to the foot of the road beside it, so it is twice as thick.
  // {storey, i, j: its cell, corners: the heights of its top [north-west, north-east, south-west, south-east], x0..z1: the box it fits in, sides: see #edges}
  #earth() {
    const out = [];
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      if (this.#rock(i, j) || !this.floored[this.cell(i, j)]) continue;
      const corners = this.tops(i, j).map(v => v * STEP), low = Math.min(corners[0], ...this.corners(this.height, i, j).map(v => v * STEP));
      out.push({ x0: i, y0: j, z0: (this.flat[this.cell(i, j)] === BENDS ? Math.min(...corners) : low) - SLAB, x1: i + 1, y1: j + 1, z1: Math.max(...corners), slab: true, storey: 0, i, j, corners });
    }
    return out;
  }

  // The sides of slabs where no other slab adjoins, as {x0, y0, x1, y1, out: the way it faces}: only there does their thickness show.
  // The ground goes on beyond the map and into rock. Its cells share their corners, and those that don't bend are as deep as what lies beside them, so it has sides at holes only.
  #edges() {
    const n = this.w * this.h, at = new Map(), E = 1e-6;
    for (const s of this.slabs) { const c = s.storey * n + this.cell(s.i, s.j), list = at.get(c); if (list) list.push(s); else at.set(c, [s]); }
    for (const s of this.slabs) {
      s.sides = [];
      for (const [di, dj] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
        const i = s.i + di, j = s.j + dj, inside = this.inside(i, j);
        if (!s.storey && (!inside || this.#rock(i, j))) continue;
        const [lo, hi, from, to] = di ? ["y0", "y1", di > 0 ? "x1" : "x0", di > 0 ? "x0" : "x1"] : ["x0", "x1", dj > 0 ? "y1" : "y0", dj > 0 ? "y0" : "y1"];
        let open = [[s[lo], s[hi]]];
        for (const c of [s.storey * n + this.cell(s.i, s.j), ...(inside ? [s.storey * n + this.cell(i, j)] : [])]) for (const o of at.get(c) ?? []) {
          if (o === s || Math.abs(o[to] - s[from]) > E) continue;
          open = open.flatMap(([a, b]) => o[hi] <= a + E || o[lo] >= b - E ? [[a, b]] : [[a, o[lo]], [o[hi], b]].filter(([a, b]) => b - a > E));
        }
        for (const [a, b] of open) s.sides.push(di ? { x0: s[from], x1: s[from], y0: a, y1: b, out: [di, 0, 0] } : { x0: a, x1: b, y0: s[from], y1: s[from], out: [0, dj, 0] });
      }
    }
  }

  // Upper floors, a whole slab for each cell, and stairs with their railings
  #lay(out) {
    for (const s of this.storeys.slice(1)) for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++)
      if (s.floored[this.cell(i, j)]) out.push({ x0: i, y0: j, z0: s.z - SLAB, x1: i + 1, y1: j + 1, z1: s.z, slab: true, storey: s.storey, i, j, corners: [s.z, s.z, s.z, s.z] });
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

  /** The first thing a shot hits: like raycast(), but the ground stops it too, with axis 2 and no box. */
  meet(o, d, tMax = 1) {
    const hit = this.raycast(o, d, tMax), t = this.land(o, d);
    return t < (hit ? hit.t : tMax) ? { t, axis: 2 } : hit;
  }

  /** Is the straight line between two points clear of walls and upper floors? The small steps in the ground don't count. */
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
