import { add, sub, mul, mad, dot, cross, norm, len, mix, lerp, clamp, smooth } from "../engine/math.js";
import { KIND } from "../engine/renderer.js";
import { drawWeapon, MODELS } from "./weapons.js";

// A crash-test dummy posed entirely in code: feet and hands are placed, and two-bone IK bends the limbs to reach.
// Local space: x forward, y left, z up, origin on the ground. Height 1.76 m.
const THIGH = 0.44, SHIN = 0.43, UPPER = 0.29, FORE = 0.27;

// Stances by number: 0 standing, 1 crouched, 2 prone. Poses in between are blended.
const POSE = {
  pelvis: [[0, 0, 0.95], [-0.12, 0, 0.32], [-0.45, 0, 0.15]],
  spine: [0.04, 0.85, 1.5],        // forward lean in radians
  head: [0.0, 0.25, 1.15],
  footL: [[0.1, 0.11, 0.09], [0.2, 0.14, 0.09], [-1.27, 0.17, 0.08]],
  footR: [[-0.09, -0.11, 0.09], [-0.42, -0.13, 0.12], [-1.27, -0.17, 0.08]],
  toe: [0, 0, 1.5]                 // how far the feet point down and back
};
export const MUZZLE_Z = [1.42, 0.74, 0.24];
export const BODY_BOX = [   // hit box: back, front, half-width, height
  [-0.17, 0.17, 0.25, 1.76], [-0.42, 0.42, 0.27, 0.98], [-1.3, 0.42, 0.28, 0.38]];

export const between = (list, s) => {
  const i = Math.min(1, Math.floor(s)), t = s - i, a = list[i], b = list[i + 1];
  return Array.isArray(a) ? a.map((v, k) => lerp(v, b[k], t)) : lerp(a, b, t);
};

function ik(a, target, l1, l2, pole) {
  let d = sub(target, a), l = len(d);
  const max = (l1 + l2) * 0.999, min = Math.abs(l1 - l2) + 0.02;
  d = l > 1e-6 ? mul(d, 1 / l) : [0, 0, -1];
  l = clamp(l, min, max);
  const x = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = norm(mad(pole, d, -dot(pole, d)));
  return [mad(mad(a, d, x), side, h), mad(a, d, l)];
}

// Melee attacks as key poses: [time, hand, weapon direction, shoulder twist, lean, step forward]. Hands are measured from the
// right shoulder (from between the shoulders for two-handed swings). The blow lands at STRIKE_AT.
export const STRIKE_AT = 0.55;
const STRIKES = {
  slash: [[0.34, [-0.14, -0.26, 0.24], [-0.5, -0.3, 0.8], -0.7, -0.05, 0], [0.55, [0.47, 0.1, -0.02], [0.92, 0.38, -0.05], 0.5, 0.16, 1], [0.72, [0.24, 0.42, -0.22], [0.25, 0.95, -0.25], 0.85, 0.2, 1]],
  heave: [[0.38, [-0.06, -0.2, 0.36], [-0.75, -0.25, 0.6], -0.6, -0.14, 0], [0.55, [0.47, 0.02, -0.08], [0.97, 0.1, -0.1], 0.35, 0.3, 1], [0.72, [0.4, 0.16, -0.42], [0.75, 0.25, -0.62], 0.5, 0.4, 1]],
  thrust: [[0.34, [-0.2, -0.1, -0.24], [1, 0.04, 0.12], -0.6, 0, 0], [0.55, [0.5, 0.08, -0.08], [1, 0.02, 0], 0.6, 0.2, 1], [0.68, [0.48, 0.08, -0.1], [1, 0.02, 0], 0.6, 0.2, 1]],
  punch: [[0.32, [-0.08, -0.08, -0.16], [1, 0, 0.1], -0.6, 0, 0], [0.55, [0.54, 0.16, 0.0], [1, 0, 0], 0.8, 0.16, 1], [0.66, [0.52, 0.16, 0], [1, 0, 0], 0.8, 0.16, 1]],
  kick: [[0.32, [0.2, -0.02, -0.1], [1, 0, 0.1], -0.2, 0.05, 0], [0.55, [0.08, -0.14, -0.14], [1, 0, 0.1], 0.3, -0.32, 0], [0.68, [0.08, -0.14, -0.14], [1, 0, 0.1], 0.3, -0.32, 0]]
};
// Resting guards: hand, direction. up is ready to fight, low is at ease.
const GUARDS = {
  one: { up: [[0.27, -0.05, -0.16], [0.5, 0.05, 0.86]], low: [[0.08, -0.08, -0.47], [0.92, 0, -0.38]] },
  two: { up: [[0.26, -0.08, -0.22], [0.05, 0.2, 0.97]], low: [[0.2, -0.12, -0.42], [0.55, 0.75, 0.35]] },
  spear: { up: [[0.02, -0.08, -0.32], [1, 0.12, 0.08]], low: [[0.16, -0.06, -0.36], [0.35, 0.2, 0.9]] },
  fist: { up: [[0.25, 0.07, -0.08], [0.7, 0.1, 0.7]], low: [[0.07, -0.05, -0.5], [0.4, 0, -0.9]] }
};

// Pose of a melee hold at a moment of a strike: {hand, dir, twist, lean, step}
function strikePose(hold, kind, t, ready) {
  const g = GUARDS[hold], rest = [0, mix(g.up[0], g.low[0], ready), mix(g.up[1], g.low[1], ready), 0, 0, 0];
  if (t == null) return rest;
  const keys = [rest, ...STRIKES[kind], [1, ...rest.slice(1)]];
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] < t) i++;
  const [a, b] = [keys[i], keys[i + 1]], q = (t - a[0]) / (b[0] - a[0]), f = b[0] === STRIKE_AT ? q * q : smooth(q);   // the blow itself speeds up
  return [t, mix(a[1], b[1], f), mix(a[2], b[2], f), lerp(a[3], b[3], f), lerp(a[4], b[4], f), lerp(a[5], b[5], f)];
}

/** Which strike a weapon model makes in an attack mode. */
export const strikeFor = (hold, kind) => kind === "punch" || kind === "kick" || kind === "thrust" ? kind : hold === "two" ? "heave" : "slash";

/**
 * Pose and draw a character. c: {pos, yaw, stance (0-2), gait (cycles), stride (m), moving (0-1), running (0-1), moveDir (local radians),
 * aim (0-1), aimPitch, weapon, kick, throwing (0-1 or null), strike (0-1 or null), strikeKind, fall (0-1), fallDir (local radians), twitch, colors}.
 * Returns {muzzle, hand}: world positions.
 */
export function drawDummy(batch, c) {
  const s = c.stance, m = c.moving, down = smooth(c.fall), limp = down;
  const crouch = 1 - Math.abs(s - 1), prone = clamp(s - 1, 0, 1), up = clamp(1 - s, 0, 1);

  // Root transform: fall over about the ground, turn, and move to the world position
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), tilt = -Math.PI / 2 * down * (1 - prone), ct = Math.cos(tilt), stl = Math.sin(tilt);
  const fx = Math.cos(c.fallDir + Math.PI), fy = Math.sin(c.fallDir + Math.PI);   // axis the body tips away from
  const turnV = v => {
    if (tilt) { const f = v[0] * fx + v[1] * fy, g = -v[0] * fy + v[1] * fx, f2 = f * ct + v[2] * stl, z = -f * stl + v[2] * ct; v = [f2 * fx - g * fy, f2 * fy + g * fx, z]; }
    return [v[0] * cy - v[1] * sy, v[0] * sy + v[1] * cy, v[2]];
  };
  const at = p => { const v = turnV([p[0], p[1], p[2] - 0.13]); return [v[0] + c.pos[0], v[1] + c.pos[1], v[2] + 0.13]; };

  // Walk cycle
  const cyc = c.gait * Math.PI * 2, mdx = Math.cos(c.moveDir), mdy = Math.sin(c.moveDir);
  const model = MODELS[c.weapon?.model ?? "bare"], armed = c.weapon ? c.weapon.model : null, hold = model.hold;
  const gunLike = hold === "pistol" || hold === "long" || hold === "shoulder", handToHand = !gunLike && hold !== "throw";
  const ready = (1 - c.aim) * (1 - prone);
  const blow = handToHand ? strikePose(hold, c.strikeKind, c.strike, 1 - c.aim) : null, twist = blow ? blow[3] : 0, lunge = blow ? blow[5] : 0;
  const kicking = c.strike != null && c.strikeKind === "kick" ? smooth(1 - Math.abs(c.strike - 0.6) / 0.38) : 0;
  const pelvis = between(POSE.pelvis, s);
  pelvis[0] += lunge * 0.12; pelvis[2] -= lunge * 0.05;
  pelvis[2] += m * (up * (-0.045 - 0.05 * c.running + Math.abs(Math.cos(cyc)) * lerp(0.025, 0.07, c.running)) + crouch * 0.05);
  const spine = between(POSE.spine, s) + m * up * lerp(0.05, 0.3, c.running) * mdx + m * crouch * 0.12 - c.twitch * 0.35 + (blow ? blow[4] : 0);
  const u = [Math.sin(spine), Math.sin(cyc) * 0.03 * m, Math.cos(spine)];
  const sway = Math.sin(cyc) * 0.12 * m * (1 - c.aim) * (1 - prone * 0.5);   // shoulders turn against the hips
  const left = norm([-sway - Math.sin(twist), Math.cos(twist), 0]), fwd = norm(cross(left, u));

  const foot = (base, phase) => {
    const t = ((c.gait + phase) % 1 + 1) % 1, half = c.stride / 2;
    let along, lift = 0;
    if (t < 0.5) along = lerp(half, -half, t * 2);
    else { const q = (t - 0.5) * 2; along = lerp(-half, half, smooth(q)); lift = Math.sin(q * Math.PI) * lerp(0.09, 0.24, c.running) * (1 - prone * 0.8); }
    const rest = [base[0] * (clamp(s, 0, 1) * 0.6 + prone * 0.4), base[1] * (1 - 0.25 * up), base[2]];
    const step = add(rest, [along * mdx + prone * lift * 2, along * mdy, lift]);
    return { p: mix(base, step, m), lift: lift * m };
  };
  const feet = [foot(between(POSE.footL, s), 0), foot(between(POSE.footR, s), 0.5)];
  feet[0].p[0] += lunge * 0.24; feet[1].p[0] -= lunge * 0.12;
  if (kicking) feet[1].p = mix(feet[1].p, [0.78, -0.03, 0.88], kicking);

  // Torso and head
  const chest = mad(pelvis, u, 0.17), shoulders = mad(pelvis, u, 0.46), neck = mad(pelvis, u, 0.52);
  const nod = between(POSE.head, s) - c.twitch * 0.5, hu = [Math.sin(nod), 0, Math.cos(nod)], hf = [Math.cos(nod), 0, -Math.sin(nod)];
  const headZ = mad(neck, hu, 0.07);
  // When prone the face looks along the ground, not down the spine
  const face = norm(mix(hf, [1, 0, 0.05], prone)), crown = norm(cross(face, [0, 1, 0]));

  // Weapon placement
  const long = hold === "long" || hold === "shoulder", shoulder = hold === "shoulder";
  const gunZ = between(MUZZLE_Z, s), bob = Math.sin(cyc * 2) * 0.012 * m;
  const pitch = lerp(c.aimPitch * c.aim, shoulder ? 0.5 : lerp(-0.75, -0.3, crouch), ready) + c.kick * 1.6;
  let gx = [Math.cos(pitch), 0, Math.sin(pitch)], gy = [0, 1, 0], gz = [-Math.sin(pitch), 0, Math.cos(pitch)];
  let grip = [shoulders[0] + (long ? 0.2 : 0.46), long ? -0.13 : -0.03, gunZ - (model.muzzle?.[2] ?? 0)];
  if (shoulder) grip = [shoulders[0] + 0.14, -0.2, gunZ - 0.11];
  const low = shoulder ? [shoulders[0] + 0.12, -0.2, gunZ - 0.12] : [shoulders[0] + (long ? 0.14 : 0.3), -0.12, shoulders[2] - (long ? 0.24 : 0.3)];
  grip = mix(grip, low, ready);
  grip = add(grip, [-c.kick + prone * m * Math.sin(cyc) * 0.07, 0, bob]);

  const shoulderR = add(shoulders, mul(left, -0.2)), shoulderL = add(shoulders, mul(left, 0.2));
  const swing = Math.sin(cyc) * lerp(0.16, 0.3, c.running) * m;
  const hang = (sh, sign) => prone > 0.5 ? [sh[0] + 0.32 + sign * Math.sin(cyc) * 0.14 * m, sh[1] * 1.15, 0.07]
    : [sh[0] + 0.06 + crouch * 0.2 - sign * swing, sh[1] * 1.12, Math.max(0.1, sh[2] - lerp(0.52, 0.42, c.running * m) + Math.abs(swing) * 0.3)];
  let handR = armed && gunLike ? grip : hang(shoulderR, -1), handL = hang(shoulderL, 1);
  if (armed && gunLike) handL = add(grip, add(add(mul(gx, model.fore[0]), mul(gy, model.fore[1])), mul(gz, model.fore[2])));
  if (handToHand && c.throwing == null && (armed !== "bare" || c.aim > 0.02 || c.strike != null)) {
    const base = hold === "two" ? mix(shoulders, add(shoulders, [0, -0.2, 0]), 0.3) : add(shoulders, [0, -0.2, 0]);
    const swingBack = c.strike == null ? [ready * -swing * 0.8, 0, 0] : [0, 0, 0];
    handR = add(add(base, blow[1]), swingBack);
    handR[2] = Math.max(0.1, handR[2]);
    gx = norm(blow[2]);
    if (prone > 0.3) gx = norm(mix(gx, [1, 0, 0.05], prone));
    gy = norm(mad([0, 1, 0], gx, -gx[1])); gz = cross(gx, gy);
    if (model.fore) handL = add(handR, mul(gx, model.fore));
    else if (hold === "fist" || c.strike != null || c.aim > 0.02) handL = mix(handL, add(shoulderL, [0.27, -0.1, -0.1]), Math.max(c.aim, c.strike != null ? 1 : 0) * (hold === "fist" ? 1 : 0.6));
  }
  if (hold === "throw" || c.throwing != null) {
    const carry = mix(hang(shoulderR, -1), add(shoulderR, [0.24, -0.05, 0.02]), Math.max(c.aim * 0.9, 0.35) * (1 - prone));
    const back = add(shoulderR, [-0.3, -0.12, 0.26 - prone * 0.05]), front = add(shoulderR, [0.42, 0.06, 0.24]);
    handR = c.throwing == null ? carry : c.throwing < 0.5 ? mix(carry, back, smooth(c.throwing * 2)) : mix(back, front, smooth(c.throwing * 2 - 1));
    if (c.throwing != null || c.aim > 0.5) handL = mix(handL, add(shoulderL, [0.45, 0.02, 0.12]), c.throwing == null ? c.aim * 0.6 : 1);
  }
  const slack = (sh, sign) => [sh[0] - 0.02, sh[1] + sign * 0.34, sh[2] - 0.3];
  handR = mix(handR, slack(shoulderR, -1), limp); handL = mix(handL, slack(shoulderL, 1), limp);

  // Drawing helpers: everything above is local, everything below goes through the root transform
  const { skin, joint, pad } = c.colors;
  const part = (mesh, a, b, wx, wy, hint, color) => {   // a solid stretched from a to b; wx across along hint, wy the other way
    const A = at(a), d = sub(at(b), A), z = norm(d), h = turnV(hint), x = norm(mad(h, z, -dot(h, z))), y = cross(z, x);
    batch.add(mesh, mul(x, wx), mul(y, wy), d, A, color, KIND.solid);
  };
  const ball = (p, size, color) => batch.add("sphere", [size, 0, 0], [0, size, 0], [0, 0, size], at(p), color, KIND.solid);
  const mark = (p, out, size) => {   // target disc facing `out`
    part("tube", p, mad(p, out, 0.008), size, size, Math.abs(out[2]) > 0.8 ? fwd : u, pad);
    part("quarters", p, mad(p, out, 0.012), size * 0.94, size * 0.94, Math.abs(out[2]) > 0.8 ? fwd : u, joint);
  };

  // Legs
  feet.forEach(({ p, lift }, k) => {
    const sign = k ? -1 : 1, hip = add(pelvis, add([0, sign * 0.095, 0], mul(u, -0.03)));
    const straight = add(hip, [0.02, sign * 0.06, -0.82]);
    const pole = prone > 0 ? norm(mix([1, sign * 0.12, 0.2], [0.35, sign, -0.05], prone)) : [1, sign * (0.12 + crouch * 0.15), 0.4 * crouch];
    const [knee, ankle] = ik(hip, mix(p, straight, limp * (1 - prone)), THIGH, SHIN, pole);
    ball(hip, 0.15, joint);
    part("limb", hip, knee, 0.155, 0.145, [1, 0, 0.01], skin);
    ball(knee, 0.115, joint);
    part("limb", knee, ankle, 0.115, 0.11, [1, 0, 0.01], skin);
    ball(ankle, 0.08, joint);
    const drop = between(POSE.toe, s) + lift * 3 + (k && crouch > 0 ? crouch * 0.75 * (1 - m) : 0), toe = [Math.cos(drop), sign * 0.12, -Math.sin(drop)], sole = [-Math.sin(drop), 0, -Math.cos(drop)];
    const heel = mad(mad(ankle, toe, -0.07), sole, 0.03);
    part("limb", heel, mad(heel, toe, 0.26), 0.075, 0.1, sole, joint);
  });

  // Trunk: pelvis block, waist, ribcage
  part("tube", mad(pelvis, u, -0.08), mad(pelvis, u, 0.09), 0.21, 0.31, fwd, skin);
  part("tube", mad(pelvis, u, 0.08), mad(pelvis, u, 0.2), 0.17, 0.22, fwd, joint);
  part("limb", mad(pelvis, u, 0.47), chest, 0.25, 0.4, fwd, skin);
  part("tube", mad(pelvis, u, 0.46), mad(pelvis, u, 0.5), 0.17, 0.26, fwd, joint);
  part("tube", mad(pelvis, u, 0.5), headZ, 0.09, 0.09, fwd, joint);
  mark(add(mad(pelvis, u, 0.37), mul(fwd, 0.106)), fwd, 0.13);
  mark(add(mad(pelvis, u, 0.37), mul(fwd, -0.106)), mul(fwd, -1), 0.13);

  // Head: skull, jaw and brow, so it is plain which way it looks
  const head = mad(headZ, crown, 0.13);
  const H = at(head), hx = turnV(face), hy = turnV([0, 1, 0]), hz = turnV(crown);
  batch.add("sphere", mul(hx, 0.225), mul(hy, 0.18), mul(hz, 0.27), H, skin, KIND.solid);
  part("limb", add(head, add(mul(crown, -0.03), mul(face, 0.045))), add(head, add(mul(crown, -0.145), mul(face, 0.05))), 0.12, 0.13, face, skin);
  part("cube", add(head, add(mul(face, 0.085), mul(crown, 0.0))), add(head, add(mul(face, 0.085), mul(crown, 0.035))), 0.05, 0.135, face, joint);
  for (const sign of [1, -1]) mark(add(head, [0, sign * 0.084, 0]), [0, sign, 0], 0.115);

  // Arms
  for (const [sh, hand, sign] of [[shoulderL, handL, 1], [shoulderR, handR, -1]]) {
    const pole = [-0.35 + prone * 0.3, sign * (0.45 + prone), -1 + prone * 0.75];
    const [elbow, wrist] = ik(sh, hand, UPPER, FORE, pole);
    ball(sh, 0.135, joint);
    part("limb", sh, elbow, 0.11, 0.105, [1, 0.01, 0], skin);
    ball(elbow, 0.09, joint);
    part("limb", elbow, wrist, 0.09, 0.085, [1, 0.01, 0], skin);
    ball(wrist, 0.095, joint);
    if (sign < 0) handR = wrist; else handL = wrist;
  }

  let muzzle = at(handR);
  if (armed && !c.empty) {
    const X = turnV(gx), Y = turnV(gy), Z = turnV(gz), o = at(handR);
    drawWeapon(batch, armed, o, X, Y, Z);
    if (model.muzzle) muzzle = [0, 1, 2].map(a => o[a] + X[a] * model.muzzle[0] + Z[a] * model.muzzle[2]);
  }
  return { muzzle, hand: at(handR) };
}
