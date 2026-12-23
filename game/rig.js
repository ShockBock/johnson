import { add, sub, mul, mad, dot, cross, norm, mix, lerp, qrot } from "../engine/math.js";
import { KIND } from "../engine/renderer.js";
import { UPPER, FORE, joints, turnOf, armed, reachFor, sample } from "./poses.js";
import { secondHand } from "./animate.js";
import { drawWeapon, MODELS } from "./weapons.js";

// The crash-test dummy: grey-box parts hung on the joints of a pose
export const MUZZLE_Z = [1.42, 0.74, 0.24];   // eye and gun height for each stance: standing, crouched, prone
export const BODY_BOX = [   // hit box: back, front, half-width, height
  [-0.17, 0.17, 0.25, 1.76], [-0.42, 0.42, 0.27, 0.98], [-1.3, 0.42, 0.28, 0.38]];
export const between = (list, s) => {
  const i = Math.min(1, Math.floor(s)), t = s - i, a = list[i], b = list[i + 1];
  return Array.isArray(a) ? a.map((v, k) => lerp(v, b[k], t)) : lerp(a, b, t);
};

const BLOOD = [0.5, 0.02, 0.02], GAP = [0.16, 0.01, 0.01];
export const STANDING = sample("idle", 0);
/** The parts a body can come apart into. */
export const PARTS = ["head", "chest", "pelvis", "armL", "armR", "legL", "legR", "boots"];

/**
 * Draw a body. c: {pos, yaw, colors, weapon, empty}. look, for those who die badly: {hide: Set of parts, only: a part, hole, spots: [x, y, z][]
 * on the chest, thin: width of the parts, skull: size of the skull if not that, glow, map: moves a local point, drop: weapon not drawn}.
 * Returns {muzzle, hand, at: world position of a local point, joints}.
 */
export function drawBody(batch, pose, c, look = {}) {
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), { skin, joint, pad } = c.colors, thin = look.thin ?? 1, skull = look.skull ?? thin, kind = look.glow ? KIND.glow : KIND.solid;
  const turned = v => [v[0] * cy - v[1] * sy, v[0] * sy + v[1] * cy, v[2]];
  const at = p => add(turned(look.map ? look.map(p) : p), c.pos);
  const j = joints(pose);
  let group = "";
  const shown = () => look.only ? look.only === group : !look.hide?.has(group);
  const part = (mesh, a, b, wx, wy, hint, color) => {   // a solid stretched from a to b; wx across along hint, wy the other way
    if (!shown()) return;
    const A = at(a), d = sub(at(b), A), z = norm(d), h = turned(hint), x = norm(mad(h, z, -dot(h, z))), y = cross(z, x);
    batch.add(mesh, mul(x, wx * thin), mul(y, wy * thin), d, A, color, kind);
  };
  const ball = (p, size, color) => { if (shown()) batch.add("sphere", [size * thin, 0, 0], [0, size * thin, 0], [0, 0, size * thin], at(p), color, kind); };
  const mark = (p, out, up, size) => {   // target disc facing `out`
    if (look.glow) return;
    part("tube", p, mad(p, out, 0.008), size, size, up, pad);
    part("quarters", p, mad(p, out, 0.012), size * 0.94, size * 0.94, up, joint);
  };
  const axes = name => { const q = turnOf(pose, name); return [qrot(q, [1, 0, 0]), qrot(q, [0, 1, 0]), qrot(q, [0, 0, 1])]; };
  const [pf, , pu] = axes("pelvis"), [cf, cl, cu] = axes("chest"), [face, side, crown] = axes("head");

  for (const s of ["L", "R"]) {
    group = "leg" + s;
    const hip = j["hip" + s], knee = j["knee" + s], ankle = j["ankle" + s], [toe, , up] = axes("foot" + s);
    ball(hip, 0.15, joint);
    part("limb", hip, knee, 0.155, 0.145, pf, skin);
    ball(knee, 0.115, joint);
    part("limb", knee, ankle, 0.115, 0.11, pf, skin);
    ball(ankle, 0.08, joint);
    if (look.only === "boots" || look.hide?.has("boots")) group = "boots";   // else they go with the legs
    const heel = mad(mad(ankle, toe, -0.07), up, -0.03);
    part("limb", heel, mad(heel, toe, 0.26), 0.075, 0.1, up, joint);
  }

  group = "pelvis";
  part("tube", mad(j.pelvis, pu, -0.08), mad(j.pelvis, pu, 0.09), 0.21, 0.31, pf, skin);
  if (pose.split) part("tube", mad(j.pelvis, pu, 0.09), mad(j.pelvis, pu, 0.13), 0.17, 0.24, pf, BLOOD);
  group = "chest";
  if (pose.split) part("tube", mad(j.waist, cu, -0.05), j.waist, 0.17, 0.24, cf, BLOOD);
  else part("tube", mad(j.pelvis, pu, 0.08), mad(j.waist, cu, 0.05), 0.17, 0.22, mix(pf, cf, 0.5), joint);
  const up = z => mad(j.waist, cu, z);
  if (look.hole) {   // daylight through the ribs
    const box = (y0, z0, y1, z1, color, d = 0.2) => part("cube", add(up(z0), mul(cl, (y0 + y1) / 2)), add(up(z1), mul(cl, (y0 + y1) / 2)), d, y1 - y0, cf, color);
    box(-0.13, 0.02, 0.13, 0.09, skin); box(-0.18, 0.24, 0.18, 0.33, skin); box(0.09, 0.09, 0.17, 0.24, skin); box(-0.17, 0.09, -0.09, 0.24, skin);
    box(-0.09, 0.085, 0.09, 0.1, BLOOD, 0.206); box(-0.09, 0.23, 0.09, 0.245, BLOOD, 0.206); box(0.077, 0.09, 0.092, 0.24, GAP, 0.206); box(-0.092, 0.09, -0.077, 0.24, GAP, 0.206);
  } else {
    part("limb", up(0.33), up(0.03), 0.25, 0.4, cf, skin);
    mark(add(up(0.23), mul(cf, 0.106)), cf, cu, 0.13);
    mark(add(up(0.23), mul(cf, -0.106)), mul(cf, -1), cu, 0.13);
  }
  part("tube", up(0.32), up(0.36), 0.17, 0.26, cf, joint);
  for (const [x, y, z] of look.spots ?? []) part("cube", add(add(up(z), mul(cf, x)), mul(cl, y)), add(add(up(z + 0.035), mul(cf, x)), mul(cl, y)), 0.03, 0.035, cf, BLOOD);
  group = "head";
  part("tube", up(0.36), mad(j.head, crown, -0.1), 0.09, 0.09, cf, joint);
  if (shown()) {   // skull, jaw and brow, so it is plain which way it looks
    const H = at(j.head);
    batch.add("sphere", mul(turned(face), 0.225 * skull), mul(turned(side), 0.18 * skull), mul(turned(crown), 0.27 * skull), H, skin, kind);
    const on = (f, u) => add(j.head, add(mul(crown, u), mul(face, f)));
    part("limb", on(0.045, -0.03), on(0.05, -0.145), 0.12, 0.13, face, skin);
    part("cube", on(0.085, 0), on(0.085, 0.035), 0.05, 0.135, face, joint);
    for (const k of [1, -1]) mark(add(j.head, mul(side, k * 0.084)), mul(side, k), crown, 0.115);
  }

  // The weapon is in the fist of one hand, and the other hand comes to it where the move has it near
  const model = MODELS[c.weapon?.model ?? "bare"], main = model.main ?? "R", other = main === "R" ? "L" : "R";
  const holding = c.weapon && model.set !== undefined && model.parts.length && !c.empty && !look.drop, q = armed(pose) ? turnOf(pose, "weapon") : turnOf(pose, "hand" + main);
  if (holding && model.set && !c.dead && !(c.down > 0)) {
    const to = secondHand(model, j["wrist" + main], q, j["wrist" + other]);
    if (to) {
      const sh = j["shoulder" + other], [a, b] = reachFor(sh, to, UPPER, FORE, sub(j["elbow" + other], mix(sh, j["wrist" + other], 0.5)));
      j["elbow" + other] = mad(sh, a, UPPER);
      j["wrist" + other] = mad(j["elbow" + other], b, FORE);
    }
  }
  for (const s of ["L", "R"]) {
    group = "arm" + s;
    const sh = j["shoulder" + s], elbow = j["elbow" + s], wrist = j["wrist" + s];
    ball(sh, 0.135, joint);
    part("limb", sh, elbow, 0.11, 0.105, cf, skin);
    ball(elbow, 0.09, joint);
    part("limb", elbow, wrist, 0.09, 0.085, cf, skin);
    ball(wrist, 0.095, joint);
  }

  const hand = at(j["wrist" + main]);
  let muzzle = hand;
  if (holding) {
    const [X, Y, Z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(v => turned(qrot(q, v)));
    group = "weapon";
    if (shown()) drawWeapon(batch, c.weapon.model, hand, X, Y, Z);
    if (model.muzzle) muzzle = [0, 1, 2].map(a => hand[a] + X[a] * model.muzzle[0] + Z[a] * model.muzzle[2]);
  }
  return { muzzle, hand, at, joints: j };
}
