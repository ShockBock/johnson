import { add, sub, mad, mix, dot, norm, qaxis, qmul, qrot } from "../engine/math.js";
import { TURN, LIMB, THIGH, SHIN, ANKLE, joints, sample, put, copy, turnOf, turnPart, reachFor } from "./poses.js";

// How men and women stand and walk. The moves were all made for one woman, who rests with a hip out, a heel up and her back arched.
// Here the feet are put down flat, and the hips, back and legs follow.
const DEG = Math.PI / 180, UP = [0, 0, 1], LEFT = [0, 1, 0], FORWARD = [1, 0, 0];

/**
 * At rest. wide: from the middle to an ankle; toes: how far they point out, on the leg that carries the weight and on the other;
 * ahead: how far the other foot is in front; shift, drop: the hips over the leg that carries, and lower on the other side;
 * turn: how much is left of the chest's turn to the side; back: how far the chest leans back; straight: how much of their length the legs reach.
 */
const REST = {
  Male: { wide: 0.175, toes: [13, 17], ahead: 0.05, shift: 0.008, drop: 0, turn: 0.25, back: 1, straight: 0.993 },
  Female: { wide: 0.098, toes: [7, 16], ahead: 0.075, shift: 0.028, drop: 4.5, turn: 0.45, back: 5, straight: 0.997 }
};
// What a weapon changes: more to carry takes a firmer stand, and a knife is held ready to fight
const HOLD = { knife: { straight: 0.955, ahead: 0.16, more: 0.02, drop: 0 }, hammer: { more: 0.035, drop: 0 }, heavy: { more: 0.025, drop: 1 }, minigun: { more: 0.04, drop: 0, straight: 0.98 }, rocket: { more: 0.03, drop: 1 }, rifle: { more: 0.012 } };
const AIM = { Male: 0.34, Female: 0.22 };         // least distance between the feet when aiming, across the hips
const WALK = { wide: 0.035, sway: 0.4, back: 7 };  // a man's walk: ankles farther out, how much is left of the swing of the hips, and less of a lean back

const angles = q => { const x = qrot(q, FORWARD), z = qrot(q, UP), y = qrot(q, LEFT); return { yaw: Math.atan2(x[1], x[0]), back: Math.asin(x[2]), roll: Math.atan2(y[2], z[2]) }; };
const turned = (yaw, back, roll) => qmul(qaxis(UP, yaw), qmul(qaxis(LEFT, -back), qaxis(FORWARD, roll)));

/** Bend the legs so that the ankles are at feet: {L, R}. poles: which way each knee points. Hips that are too high come down. */
function legs(p, feet, poles, straight) {
  const reach = (THIGH + SHIN) * straight;
  let j = joints(p), down = 0;
  for (const s of ["L", "R"]) { const h = j["hip" + s], f = feet[s], flat = Math.hypot(h[0] - f[0], h[1] - f[1]); down = Math.max(down, h[2] - f[2] - Math.sqrt(Math.max(0, reach * reach - flat * flat))); }
  p[2] -= down;
  j = joints(p);
  for (const s of ["L", "R"]) {
    const [thigh, shin] = reachFor(j["hip" + s], feet[s], THIGH, SHIN, poles[s]);
    put(p, LIMB["thigh" + s], thigh);
    put(p, LIMB["shin" + s], shin);
  }
}

/** Stand at ease. p: a frame of a move, first: the one it starts from, set: that of the weapon, manner: from 0 to 1, how this one differs from the next. */
export function stand(p, first, sex, set = "", manner = 0.5) {
  const out = copy(p), r = { ...REST[sex], more: 0, ...HOLD[set] }, side = manner < 0.5 ? 1 : -1, vary = (manner * 2 % 1) * 2 - 1;   // side: 1 if the right leg carries
  const was = angles(turnOf(first, "chest")), wide = (r.wide + r.more) * (1 + vary * 0.08), twist = was.yaw * (r.turn - 1);
  turnPart(out, "top", qaxis(UP, twist));
  put(out, TURN.head, turnOf(p, "head"));
  const chest = angles(turnOf(out, "chest"));
  put(out, TURN.chest, turned(chest.yaw, chest.back - was.back + r.back * DEG, chest.roll));
  // What the hips do in a fidget stays, on top of how they rest
  const now = angles(turnOf(p, "pelvis")), then = angles(turnOf(first, "pelvis"));
  put(out, TURN.pelvis, turned((now.yaw - then.yaw) * 0.6 + was.yaw * r.turn * 0.4, (now.back - then.back) * 0.6 - 2 * DEG, -side * r.drop * DEG + (now.roll - then.roll) * 0.6));
  put(out, 0, [(p[0] - first[0]) * 0.7, (p[1] - first[1]) * 0.7 - side * r.shift, 1.2 + Math.min(0, p[2] - first[2])]);
  const feet = {}, poles = {};
  for (const [s, o] of [["L", 1], ["R", -1]]) {
    const carries = o === -side, toe = o * (r.toes[carries ? 0 : 1] + vary * 3) * DEG;
    feet[s] = [(carries ? -0.4 : 0.6) * r.ahead - 0.03, o * wide, ANKLE];
    poles[s] = [Math.cos(toe), Math.sin(toe), 0.1];
    put(out, TURN["foot" + s], qaxis(UP, toe));
  }
  legs(out, feet, poles, r.straight);
  return out;
}

/** Aiming or shooting: both feet flat, far enough apart, and under the body. */
export function brace(p, sex) {
  const out = copy(p), j = joints(p), { yaw } = angles(turnOf(p, "pelvis")), across = [-Math.sin(yaw), Math.cos(yaw), 0], gap = dot(sub(j.ankleL, j.ankleR), across);
  const off = [0, 1].map(a => p[a] - (j.ankleL[a] + j.ankleR[a]) / 2), far = Math.hypot(...off), under = far > 0.07 ? 1 - 0.07 / far : 0;
  const more = Math.max(0, AIM[sex] - gap) / 2, feet = {}, poles = {};
  for (const [s, o] of [["L", 1], ["R", -1]]) {
    const toe = angles(turnOf(p, "foot" + s)).yaw + o * 6 * DEG, at = mad(j["ankle" + s], across, o * more);
    feet[s] = [at[0] + off[0] * under, at[1] + off[1] * under, ANKLE];
    poles[s] = [Math.cos(toe), Math.sin(toe), 0.1];
    put(out, TURN["foot" + s], qaxis(UP, toe));
  }
  const low = out[2];
  out[2] = 1.2;
  legs(out, feet, poles, 0.985);          // the most the legs allow; then a little less than that
  out[2] = Math.min(out[2], low + (out[2] - low) * 0.7);
  legs(out, feet, poles, 0.985);
  return out;
}

/** Walking or running: as the moves were made for a woman; a man's hips swing less, and his feet are farther apart. */
export function stride(p, sex, run = false) {
  if (sex !== "Male") return p;
  const out = copy(p), j = joints(p), hips = angles(turnOf(p, "pelvis")), chest = angles(turnOf(p, "chest")), feet = {}, poles = {};
  put(out, TURN.pelvis, turned(hips.yaw * WALK.sway, hips.back * 0.6, hips.roll * WALK.sway));
  if (!run) put(out, TURN.chest, turned(chest.yaw, chest.back - WALK.back * DEG, chest.roll));
  for (const [s, o] of [["L", 1], ["R", -1]]) {
    feet[s] = add(j["ankle" + s], [0, o * WALK.wide, 0]);
    const bend = sub(j["knee" + s], mix(j["hip" + s], j["ankle" + s], 0.5));
    poles[s] = norm(add(bend, [0.02, 0, 0]));
    put(out, TURN["foot" + s], qmul(qaxis(UP, o * 5 * DEG), turnOf(p, "foot" + s)));
  }
  legs(out, feet, poles, 0.999);
  return out;
}

const standing = {};
/** Standing at ease with empty hands. */
export const atEase = sex => standing[sex] ??= stand(sample("idle", 0), sample("idle", 0), sex);
