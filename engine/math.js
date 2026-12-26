// Vectors are plain [x, y, z] arrays. World space matches Blender: x east, y north, z up, 1 unit = 1 m.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const dist2d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How far apart two points are, where the first `slack` metres of height don't count. */
export const apart = (a, b, slack = 0.5) => Math.hypot(a[0] - b[0], a[1] - b[1], Math.max(0, Math.abs(a[2] - b[2]) - slack));
export const approach = (v, to, step) => v < to ? Math.min(to, v + step) : Math.max(to, v - step);
/** Shortest signed turn from angle a to angle b. */
export const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Seeded random numbers (mulberry32) with a few helpers. */
export function rng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = s + 0x6D2B79F5 >>> 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  next.pick = list => list[Math.floor(next() * list.length)];
  next.chance = p => next() < p;
  return next;
}

// Turns are quaternions, [x, y, z, w]
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = q => [-q[0], -q[1], -q[2], q[3]];
export const qrot = (q, v) => { const t = mul(cross(q, v), 2); return add(mad(v, t, q[3]), cross(q, t)); };
export const qaxis = (axis, a) => { const s = Math.sin(a / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]; };
export const qnorm = q => { const l = Math.hypot(...q) || 1; return q.map(v => v / l); };
/** The smallest turn that brings direction a to direction b. */
export const qbetween = (a, b) => { const w = 1 + dot(a, b); return w < 1e-5 ? [0, 0, 1, 0] : qnorm([...cross(a, b), w]); };
