import { add, sub, mul, mad, dot, norm, len, lerp, clamp, qrot, qmul, qinv } from "../engine/math.js";
import { MOVES, DATA, FRAME, UNIT } from "./moves.js";

// A pose is a flat list of numbers: where the hips are, which way each part is turned from standing straight, and which way
// each limb points. No lengths, so any body can take it. Local space: x forward, y left, z up, origin on the ground.
/** Where each turn (4 numbers) and direction (3) is in a pose. The hips' place is at 0. weapon: x along it, z its top; all 0 for none. */
export const TURN = { pelvis: 3, chest: 7, head: 11, footL: 15, footR: 19, handL: 23, handR: 27, weapon: 55 };
export const LIMB = { upperL: 31, foreL: 34, thighL: 37, shinL: 40, upperR: 43, foreR: 46, thighR: 49, shinR: 52 };
const FEET = 59;   // in a stored frame, how high each ankle is

// The dummy's own measures, 1.76 m in all
export const THIGH = 0.44, SHIN = 0.43, UPPER = 0.29, FORE = 0.27, ANKLE = 0.09;
const HIP = [0, 0.095, -0.03], WAIST = 0.14, SHOULDER = 0.2, CHEST = 0.32, NECK = 0.38;

export const turnOf = (p, part) => { const i = TURN[part]; return [p[i], p[i + 1], p[i + 2], p[i + 3]]; };
export const limbOf = (p, limb) => { const i = LIMB[limb]; return [p[i], p[i + 1], p[i + 2]]; };
export const put = (p, at, values) => { for (let i = 0; i < values.length; i++) p[at + i] = values[i]; };
export const armed = p => p[55] || p[56] || p[57] || p[58];

/** Where the joints of a body in this pose are. */
export function joints(p) {
  const pelvis = [p[0], p[1], p[2]], qp = turnOf(p, "pelvis"), qc = turnOf(p, "chest"), out = { pelvis };
  out.waist = p.split ?? add(pelvis, qrot(qp, [0, 0, WAIST]));
  out.shoulders = add(out.waist, qrot(qc, [0, 0, CHEST]));
  out.neck = add(out.waist, qrot(qc, [0, 0, NECK]));
  out.head = add(add(out.neck, qrot(qc, [0, 0, 0.04])), qrot(turnOf(p, "head"), [0.01, 0, 0.16]));
  for (const [s, side] of [["L", 1], ["R", -1]]) {
    out["hip" + s] = add(pelvis, qrot(qp, [HIP[0], side * HIP[1], HIP[2]]));
    out["knee" + s] = mad(out["hip" + s], limbOf(p, "thigh" + s), THIGH);
    out["ankle" + s] = mad(out["knee" + s], limbOf(p, "shin" + s), SHIN);
    out["shoulder" + s] = add(out.shoulders, qrot(qc, [0, side * SHOULDER, 0]));
    out["elbow" + s] = mad(out["shoulder" + s], limbOf(p, "upper" + s), UPPER);
    out["wrist" + s] = mad(out["elbow" + s], limbOf(p, "fore" + s), FORE);
  }
  return out;
}

const THICK = { pelvis: 0.13, waist: 0.12, shoulders: 0.12, head: 0.12, kneeL: 0.06, kneeR: 0.06, ankleL: 0.05, ankleR: 0.05, elbowL: 0.05, elbowR: 0.05, wristL: 0.05, wristR: 0.05 };

// Stand a stored frame on our own legs: by the feet while they carry the body, by the hips once it is down, and nothing in the ground
function ground(p) {
  let j = joints(p);
  const byFeet = Math.min(...["L", "R"].map((s, i) => ANKLE + p[FEET + i] - j["ankle" + s][2])), up = clamp((p[2] - 0.22) / 0.26, 0, 1);
  p[2] += byFeet * up;
  j = joints(p);
  const lift = (names) => Math.max(0, ...names.map(n => THICK[n] - j[n][2])), all = Object.keys(THICK);
  if (p.split) {
    const top = ["waist", "shoulders", "head", "elbowL", "elbowR", "wristL", "wristR"];
    p.split[2] += lift(top);
    p[2] += lift(all.filter(n => !top.includes(n)));
  } else p[2] += lift(all);
}

let stored = null;
const clips = new Map();
function clip(name) {
  if (clips.has(name)) return clips.get(name);
  stored ??= new Int16Array(Uint8Array.from(atob(DATA), c => c.charCodeAt(0)).buffer);
  const [n, , first] = MOVES[name], frames = [];
  for (let k = 0; k < n; k++) {
    const p = Array.from(stored.subarray((first + k) * FRAME, (first + k + 1) * FRAME), v => v / UNIT);
    if (name === "crit_cut_half") { p.split = p.slice(55, 58); put(p, 55, [0, 0, 0, 0]); }
    ground(p);
    frames.push(p);
  }
  clips.set(name, frames);
  return frames;
}

export const has = name => name in MOVES;
export const frames = name => MOVES[name][0];
export const strikesAt = name => MOVES[name][1];

/** A move at a frame, part way between two of them if need be. */
export function sample(name, frame, loop = false) {
  const f = clip(name), n = f.length;
  frame = loop ? ((frame % n) + n) % n : clamp(frame, 0, n - 1);
  const i = Math.floor(frame), t = frame - i;
  return t < 1e-3 ? copy(f[i]) : blend(f[i], f[loop ? (i + 1) % n : Math.min(n - 1, i + 1)], t);
}

export function copy(p) { const out = p.slice(); if (p.split) out.split = [...p.split]; return out; }

/** From one pose to another. */
export function blend(a, b, t) {
  if (t <= 0) return copy(a);
  if (t >= 1) return copy(b);
  const out = new Array(a.length);
  for (let i = 0; i < 3; i++) out[i] = lerp(a[i], b[i], t);
  for (const i of Object.values(TURN)) {
    const near = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3] < 0 ? -1 : 1;
    let l = 0;
    for (let k = i; k < i + 4; k++) { out[k] = a[k] * (1 - t) + b[k] * t * near; l += out[k] ** 2; }
    l = Math.sqrt(l);
    if (l > 1e-6) for (let k = i; k < i + 4; k++) out[k] /= l;
  }
  for (const i of Object.values(LIMB)) {
    let v = [0, 1, 2].map(k => a[i + k] * (1 - t) + b[i + k] * t);
    if (len(v) < 0.05) v = [a[i], a[i + 1], a[i + 2]];
    put(out, i, norm(v));
  }
  if (b.split) out.split = a.split ? [0, 1, 2].map(k => lerp(a.split[k], b.split[k], t)) : [...b.split];
  return out;
}

const ARMS = ["upperL", "foreL", "upperR", "foreR"], LEGS = ["thighL", "shinL", "thighR", "shinR"];

/** Give a pose the arms, and what they hold, of another, turned with its own chest. */
export function takeArms(p, from) {
  const q = qmul(turnOf(p, "chest"), qinv(turnOf(from, "chest")));
  for (const a of ARMS) put(p, LIMB[a], qrot(q, limbOf(from, a)));
  for (const h of ["handL", "handR"]) put(p, TURN[h], qmul(q, turnOf(from, h)));
  put(p, TURN.weapon, armed(from) ? qmul(q, turnOf(from, "weapon")) : [0, 0, 0, 0]);
}

/** Give a pose the hips and legs of another. The chest and arms stay as they are. */
export function takeLegs(p, from) {
  put(p, 0, from.slice(0, 3));
  put(p, TURN.pelvis, turnOf(from, "pelvis"));
  for (const l of LEGS) put(p, LIMB[l], limbOf(from, l));
  for (const f of ["footL", "footR"]) put(p, TURN[f], turnOf(from, f));
}

/** Turn some of a pose by q: "legs" (with the hips) or "top" (chest, head and arms). */
export function turnPart(p, part, q) {
  const [turns, limbs] = part === "legs" ? [["pelvis", "footL", "footR"], LEGS] : [["chest", "head", "handL", "handR", ...(armed(p) ? ["weapon"] : [])], ARMS];
  for (const t of turns) put(p, TURN[t], qmul(q, turnOf(p, t)));
  for (const l of limbs) put(p, LIMB[l], qrot(q, limbOf(p, l)));
}

/** Bend a limb of two parts from a towards target: [direction of the first, of the second]. pole: the side the middle joint goes to. */
export function reachFor(a, target, l1, l2, pole) {
  let d = sub(target, a), l = len(d);
  d = l > 1e-6 ? mul(d, 1 / l) : [0, 0, -1];
  l = clamp(l, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.999);
  const x = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), side = norm(mad(pole, d, -dot(pole, d)));
  const mid = add(mul(d, x), mul(side, h));
  return [norm(mid), norm(sub(mul(d, l), mid))];
}
