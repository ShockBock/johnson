import { BODY, STOREY } from "./world.js";
import { dist2d, clamp } from "./math.js";

const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];

/**
 * Path for a character from one free point to another: A* over the cells, then pulled tight into straight lines at
 * any angle, so movement isn't tied to the grid. bodies are [x, y] of characters to walk around.
 * If the goal can't be reached, the path leads to the reachable cell closest to it. Points may have a height, which says what storey
 * they are on; without one it is the ground. Returns a list of points with heights.
 */
export function findPath(world, from, to, bodies = []) {
  const { w, h } = world, size = w * h, goal = [clamp(to[0], BODY, w - BODY), clamp(to[1], BODY, h - BODY)];
  const si = Math.floor(from[0]), sj = Math.floor(from[1]), gi = Math.floor(goal[0]), gj = Math.floor(goal[1]);
  const sk = world.storeyAt(...from), gk = world.storeyAt(goal[0], goal[1], to[2]), start = sk * size + world.cell(si, sj), target = gk * size + world.cell(gi, gj);
  const height = (x, y, k) => world.floor(x, y, k * STOREY), stairs = (i, j, k) => world.storeys[k].stair[world.cell(i, j)] > 0;
  const r = BODY * 2;
  const level = (a, b) => Math.abs((a ?? 0) - (b ?? 0)) < STOREY / 2;
  bodies = bodies.filter(b => dist2d(b, from) > r || !level(b[2], from[2]));   // never boxed in by someone we already touch
  const taken = (x, y, z) => bodies.some(b => Math.abs(b[0] - x) < r && Math.abs(b[1] - y) < r && level(b[2], z));
  const blocked = new Set();
  for (const b of bodies) for (let k = world.storeyAt(...b), j = Math.floor(b[1] - r); j <= b[1] + r; j++) for (let i = Math.floor(b[0] - r); i <= b[0] + r; i++)
    if (world.inside(i, j) && taken(i + 0.5, j + 0.5, b[2])) blocked.add(k * size + world.cell(i, j));

  const cost = new Float32Array(size * world.storeys.length).fill(Infinity), came = new Int32Array(cost.length).fill(-1), closed = new Uint8Array(cost.length);
  const split = n => { const c = n % size, i = c % w; return [i, (c - i) / w, (n - c) / size]; };
  const guess = (i, j) => { const a = Math.abs(i - gi), b = Math.abs(j - gj); return Math.max(a, b) + 0.4142 * Math.min(a, b); };
  const heap = new Heap();
  cost[start] = 0;
  heap.push(start, guess(si, sj));
  let end = start, endGap = guess(si, sj) + 8 * Math.abs(sk - gk);
  while (heap.size) {
    const c = heap.pop();
    if (closed[c]) continue;
    closed[c] = 1;
    const [i, j, k] = split(c), gap = guess(i, j) + 8 * Math.abs(k - gk);
    if (gap < endGap) { end = c; endGap = gap; }
    if (c === target) break;
    for (const [di, dj] of STEPS) {
      const n = world.next(k, i, j, di, dj);   // corners are cut only when all four cells around them are open to each other
      if (n < 0 || (di && dj && (blocked.has(c + di) || blocked.has(c + dj * w)))) continue;
      const g = cost[c] + (di && dj ? 1.4142 : 1);
      if (closed[n] || g >= cost[n] || blocked.has(n)) continue;
      cost[n] = g; came[n] = c;
      heap.push(n, g + guess(i + di, j + dj));
    }
  }

  const points = [], onStairs = new Set(), add = (x, y, k) => { const p = [x, y, height(x, y, stairs(Math.floor(x), Math.floor(y), k) ? k + 0.5 : k)]; points.push(p); if (stairs(Math.floor(x), Math.floor(y), k)) onStairs.add(p); return p; };
  for (let c = end; c !== start; c = came[c]) {
    const [i, j, k] = split(c), [a, b, from] = split(came[c]), way = k !== from || (i !== a && j !== b) ? null : world.storeys[k].between(a, b, i - a, j - b)?.mid;
    add(i + 0.5, j + 0.5, k);
    if (way) for (const n of [0.4, -0.4]) add(way[0] + (i - a) * n, way[1] + (j - b) * n, k);   // straight through the middle of a wide doorway
  }
  if (!stairs(si, sj, sk)) add(si + 0.5, sj + 0.5, sk);
  points.push([from[0], from[1], from[2] ?? height(from[0], from[1], sk)]);
  points.reverse();
  if (end === target && !stairs(gi, gj, gk)) {   // from the last cell's middle, go as near to the clicked point as walls and bodies allow
    const mid = [gi + 0.5, gj + 0.5];
    for (let t = 0; t <= 1.001; t += 0.05) {
      const p = [goal[0] + (mid[0] - goal[0]) * t, goal[1] + (mid[1] - goal[1]) * t];
      if (world.free(...p, BODY, gk * STOREY) && !taken(...p, gk * STOREY)) { add(...p, gk); break; }
    }
  }

  const clear = (a, b) => world.clear(a, b) && !bodies.some(p => level(p[2], a[2]) && passes(a, b, p, r));
  const path = [points[0]];
  for (let i = 0; i < points.length - 1;) {
    let k = Math.min(points.length - 1, i + 60);
    for (let n = i; n <= k; n++) if (onStairs.has(points[n]) || (n === i && stairs(Math.floor(points[n][0]), Math.floor(points[n][1]), world.storeyAt(...points[n])))) { k = Math.max(i + 1, n - 1); break; }   // straight up and down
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
