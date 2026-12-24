import { BODY } from "./world.js";
import { dist2d, clamp } from "./math.js";

const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];

/**
 * Path for a character from one free point to another: A* over the cells, then pulled tight into straight lines at
 * any angle, so movement isn't tied to the grid. bodies are [x, y] of characters to walk around.
 * If the goal can't be reached, the path leads to the reachable cell closest to it. Returns a list of points.
 */
export function findPath(world, from, to, bodies = []) {
  const { w, h } = world, goal = [clamp(to[0], BODY, w - BODY), clamp(to[1], BODY, h - BODY)];
  const si = Math.floor(from[0]), sj = Math.floor(from[1]), gi = Math.floor(goal[0]), gj = Math.floor(goal[1]);
  const start = world.cell(si, sj), target = world.cell(gi, gj);
  const r = BODY * 2;
  bodies = bodies.filter(b => dist2d(b, from) > r);   // never boxed in by someone we already touch
  const taken = (x, y) => bodies.some(b => Math.abs(b[0] - x) < r && Math.abs(b[1] - y) < r);
  const blocked = new Set();
  for (const b of bodies) for (let j = Math.floor(b[1] - r); j <= b[1] + r; j++) for (let i = Math.floor(b[0] - r); i <= b[0] + r; i++)
    if (world.inside(i, j) && taken(i + 0.5, j + 0.5)) blocked.add(world.cell(i, j));

  const cost = new Float32Array(w * h).fill(Infinity), came = new Int32Array(w * h).fill(-1), closed = new Uint8Array(w * h);
  const guess = (i, j) => { const a = Math.abs(i - gi), b = Math.abs(j - gj); return Math.max(a, b) + 0.4142 * Math.min(a, b); };
  const heap = new Heap();
  cost[start] = 0;
  heap.push(start, guess(si, sj));
  let end = start, endGap = guess(si, sj);
  while (heap.size) {
    const c = heap.pop();
    if (closed[c]) continue;
    closed[c] = 1;
    const i = c % w, j = (c - i) / w, gap = guess(i, j);
    if (gap < endGap) { end = c; endGap = gap; }
    if (c === target) break;
    for (const [di, dj] of STEPS) {
      if (di && dj) {   // cut a corner only when all four cells around it are open to each other
        if (!world.openDiagonal(i, j, di, dj)) continue;
        if (blocked.has(world.cell(i + di, j)) || blocked.has(world.cell(i, j + dj))) continue;
      } else if (!world.open(i, j, di, dj)) continue;
      const n = world.cell(i + di, j + dj), g = cost[c] + (di && dj ? 1.4142 : 1);
      if (closed[n] || g >= cost[n] || blocked.has(n)) continue;
      cost[n] = g; came[n] = c;
      heap.push(n, g + guess(i + di, j + dj));
    }
  }

  const points = [];
  for (let c = end; c !== start; c = came[c]) {
    const i = c % w, j = Math.floor(c / w), a = came[c] % w, b = Math.floor(came[c] / w), way = i !== a && j !== b ? null : world.between(a, b, i - a, j - b)?.mid;
    points.push([i + 0.5, j + 0.5]);
    if (way) for (const k of [0.4, -0.4]) points.push([way[0] + (i - a) * k, way[1] + (j - b) * k]);   // straight through the middle of a wide doorway
  }
  points.push([si + 0.5, sj + 0.5], [from[0], from[1]]);
  points.reverse();
  if (end === target) {   // from the last cell's middle, go as near to the clicked point as walls and bodies allow
    const mid = [gi + 0.5, gj + 0.5];
    for (let t = 0; t <= 1.001; t += 0.05) {
      const p = [goal[0] + (mid[0] - goal[0]) * t, goal[1] + (mid[1] - goal[1]) * t];
      if (world.free(...p) && !taken(...p)) { points.push(p); break; }
    }
  }

  const clear = (a, b) => world.clear(a, b) && !bodies.some(p => passes(a, b, p, r));
  const path = [points[0]];
  for (let i = 0; i < points.length - 1;) {
    let k = Math.min(points.length - 1, i + 60);
    while (k > i + 1 && !clear(points[i], points[k])) k--;
    path.push(points[k]);
    i = k;
  }
  return path;
}

function passes(a, b, p, r) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l, 0, 1) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) < r;
}

class Heap {
  keys = []; items = [];
  get size() { return this.items.length; }
  push(item, key) {
    const { keys, items } = this;
    let i = items.length;
    while (i > 0) {
      const p = i - 1 >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p]; items[i] = items[p]; i = p;
    }
    keys[i] = key; items[i] = item;
  }
  pop() {
    const { keys, items } = this, top = items[0], key = keys.pop(), item = items.pop(), n = items.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        keys[i] = keys[c]; items[i] = items[c]; i = c;
      }
      keys[i] = key; items[i] = item;
    }
    return top;
  }
}
