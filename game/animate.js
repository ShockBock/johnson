import { add, mad, norm, mix, lerp, clamp, smooth, qrot, qmul, qinv, qaxis, qbetween } from "../engine/math.js";
import { TURN, LIMB, THIGH, SHIN, UPPER, FORE, joints, sample, blend, frames, strikesAt, has, takeArms, takeLegs, turnPart, turnOf, limbOf, put, armed, reachFor } from "./poses.js";
import { MODELS } from "./weapons.js";
import { stand, brace, stride, swagger, stagger } from "./stance.js";

const FPS = 10;                 // Fallout's own for most of its critters
const FADE = 0.11;              // seconds to go from one move to another
const FORWARD = [1, 0, 0], LEFT = [0, 1, 0];
export const STRIKE_AT = 0.55, THROW_AT = 0.72;   // how far through an attack the blow lands and the hand lets go
export const RISE = 0.85;       // times a second

/** The name of a move with a weapon: its own, or the one for bare hands. */
export const moveWith = (weapon, move) => {
  const set = MODELS[weapon?.model ?? "bare"].set, own = set && `${set}_${move}`;
  return own && has(own) ? own : set === "smg" && has("gun_" + move) ? "gun_" + move : has(move) ? move : null;
};

/** The move for an attack. */
export function attackMove(weapon, kind) {
  if (kind === "punch" || kind === "kick") return kind;
  if (kind === "throw") return moveWith(weapon, "throw");
  if (kind === "burst" || kind === "flame") return moveWith(weapon, kind) ?? moveWith(weapon, "burst") ?? moveWith(weapon, "shoot");
  return moveWith(weapon, kind) ?? moveWith(weapon, "burst") ?? "punch";
}
/** Seconds an attack by hand takes. */
export const attackTime = (weapon, kind) => clamp(frames(attackMove(weapon, kind)) / 13, 0.65, 1.05);

// Crouching and lying are not in the originals. Numbers for crouched and prone, blended in between.
const LOW = {
  pelvis: [[-0.12, 0, 0.32], [-0.45, 0, 0.15]], spine: [0.72, 1.5], head: [0.12, 0.02],
  footL: [[0.2, 0.14, 0.09], [-1.27, 0.17, 0.08]], footR: [[-0.42, -0.13, 0.12], [-1.27, -0.17, 0.08]], toe: [0, 1.5]
};
const pair = ([a, b], t) => Array.isArray(a) ? mix(a, b, t) : lerp(a, b, t);

/** Works out the pose of a character from what they are doing. */
export class Animator {
  pose = null;
  gesture = null;              // a short move played once: {move, t, hurt}
  #key = ""; #from = null; #fade = 1; #fidget = -1; #refs = new Map(); #time = 0;

  /** Play a move once: being hit, dodging, reaching for something. */
  play(move, { fps = FPS, hurt = false } = {}) { if (move && has(move)) this.gesture = { move, t: 0, fps, hurt }; }

  /** Shift about for a moment, if they are only standing there. */
  fidget() { this.#fidget = 0; }

  update(c, dt) {
    this.#time += dt;
    const g = this.gesture;
    if (g && (g.t += dt * g.fps) > frames(g.move) - 1) this.gesture = null;
    if (this.#fidget >= 0) this.#fidget += dt;
    const [key, target] = this.#choose(c);
    if (key !== this.#key) { this.#from = this.pose; this.#fade = this.#from ? 0 : 1; this.#key = key; }
    this.#fade = Math.min(1, this.#fade + dt / FADE);
    let pose = this.#fade < 1 && this.#from ? blend(this.#from, target, smooth(this.#fade)) : target;
    if (!armed(pose)) this.#carry(c, pose);
    // Down on one knee or flat on the belly
    const low = Math.min(1, c.stance) * (1 - Math.min(1, c.fall * 2));
    if (low > 0 && !c.death) pose = blend(pose, this.#low(c, pose), low);
    this.pose = pose;
  }

  // [name of what is going on, pose]
  #choose(c) {
    const [key, pose] = this.#act(c), load = (["go", "idle"].includes(key) || key.endsWith("put_out")) ? c.load * (1 - Math.min(1, c.stance)) : 0;
    return [key, load ? stagger(pose, load, c.moving, c.gait, this.#time, c.manner) : pose];
  }
  #act(c) {
    const w = c.weapon, at = (move, f, loop) => sample(move, f, loop), idle = moveWith(w, "idle"), { sex } = c.sheet;
    const rest = pose => stand(pose, sample(idle, 0), sex, MODELS[w?.model ?? "bare"].set, c.manner);
    if (c.death) return ["death " + c.death.phase, c.death.pose(c)];
    if (c.fall > 0) {
      const back = c.fallBack ? "back" : "front";
      return c.dead || c.down > 0 ? ["fall", at("fall_" + back, c.fall * (frames("fall_" + back) - 1))] : ["rise", at("stand_" + back, (1 - c.fall) * (frames("stand_" + back) - 1))];
    }
    const through = (move, t, hit) => { const n = frames(move) - 1, k = strikesAt(move); return at(move, t < hit ? t / hit * k : lerp(k, n, (t - hit) / (1 - hit))); };
    if (c.strike != null) return ["strike", through(attackMove(w, c.strikeKind), c.strike, STRIKE_AT)];
    if (c.throwing != null) return ["throw", through(attackMove(w, "throw"), c.throwing, THROW_AT)];
    const g = this.gesture;
    if (g?.hurt && !c.action) return ["hurt " + g.move, at(g.move, g.t)];

    const walk = c.moving > 0.02 ? this.#walk(c) : null;
    if (c.aim > 0.02) {
      const aim = moveWith(w, "aim") ?? idle, shooting = c.shotAge < 0.35 && moveWith(w, "aim");
      let pose, key = "aim";
      if (shooting) {
        const burst = c.mode.kind === "burst" || c.mode.kind === "flame", move = attackMove(w, c.mode.kind);
        pose = burst ? at(move, c.burstAge * FPS * 1.5, true) : at(move, strikesAt(move) + c.shotAge * FPS);
        key = "shoot";
      } else pose = at(aim, aim === idle ? 0 : c.aim * (frames(aim) - 1));
      pose = aim === idle ? rest(pose) : blend(rest(pose), brace(pose, sex), shooting ? 1 : smooth(c.aim));
      if (walk) { const legs = blend(pose, walk, c.moving); takeLegs(pose, legs); }
      this.#point(c, pose, !!moveWith(w, "aim"));
      return [key, pose];
    }
    if (g) return ["do " + g.move, g.move.endsWith("put_out") ? rest(at(g.move, g.t)) : at(g.move, g.t)];
    if (walk) return ["go", blend(rest(at(idle, 0)), walk, c.moving)];
    // At ease people stand still, but for a fidget now and then
    const t = this.#fidget * FPS * 0.8;
    if (t >= frames(idle)) this.#fidget = -1;
    return ["idle", rest(at(idle, this.#fidget > 0 ? t : 0, true))];
  }

  // Legs go the way the body moves, backwards when that is behind it
  #walk(c) {
    let a = c.moveDir, phase = c.gait;
    if (Math.abs(a) > Math.PI / 2 + 0.1) { a -= Math.sign(a) * Math.PI; phase = -phase; }
    const move = moveWith(c.weapon, "walk"), { sex } = c.sheet, pose = stride(sample(move, phase * frames(move), true), sex);
    let out = pose;
    if (c.runBlend > 0.01) {
      const run = stride(sample("run", phase * frames("run"), true), sex, true);
      if (move !== "walk") takeArms(run, pose);          // a weapon is carried as when walking
      out = blend(pose, run, c.runBlend);
    }
    const strong = clamp((c.sheet.stat(0) - 5) / 5, 0, 1) * (1 - c.load) * lerp(1, 0.35, c.runBlend);
    if (strong) out = swagger(out, strong);
    if (Math.abs(a) > 0.05) turnPart(out, "legs", qaxis([0, 0, 1], a));
    return out;
  }

  // Bring the weapon onto the target: the last bit of the turn, and up or down
  #point(c, pose, gun) {
    if (!gun || !armed(pose)) return;
    const goal = [Math.cos(c.aimPitch), 0, Math.sin(c.aimPitch)];
    turnPart(pose, "top", qaxis(LEFT, -c.aimPitch * c.aim * 0.8));
    const q = turnOf(pose, "weapon"), x = qrot(q, FORWARD);
    put(pose, TURN.weapon, qmul(qbetween(x, norm(mix(x, goal, smooth(c.aim)))), q));
  }

  // In moves made for empty hands a weapon stays in the fist as it is held at ease
  #carry(c, pose) {
    const { set, main = "R" } = MODELS[c.weapon?.model ?? "bare"];
    if (!set) return;
    if (!this.#refs.has(set)) {
      const rest = sample(moveWith(c.weapon, "idle"), 0);
      this.#refs.set(set, qmul(qinv(turnOf(rest, "hand" + main)), turnOf(rest, "weapon")));
    }
    put(pose, TURN.weapon, qmul(turnOf(pose, "hand" + main), this.#refs.get(set)));
  }

  #low(c, up) {
    const prone = clamp(c.stance - 1, 0, 1), m = c.moving, cyc = c.gait * Math.PI * 2, dir = [Math.cos(c.moveDir), Math.sin(c.moveDir)];
    const p = up.slice(), pelvis = pair(LOW.pelvis, prone), spine = pair(LOW.spine, prone) + m * (1 - prone) * 0.12;
    pelvis[2] += m * (1 - prone) * (0.04 + Math.abs(Math.cos(cyc)) * 0.03);
    put(p, 0, pelvis);
    const lean = qaxis(LEFT, spine), sway = qaxis([0, 0, 1], Math.sin(cyc) * 0.12 * m);
    put(p, TURN.pelvis, qmul(sway, qaxis(LEFT, spine * lerp(0.75, 1, prone))));
    put(p, TURN.chest, qmul(sway, lean));
    put(p, TURN.head, qaxis(LEFT, pair(LOW.head, prone)));
    if (prone < 1) takeArms(p, up);                      // the arms do what they would standing, less the lean
    const back = qaxis(LEFT, -spine * 0.9);
    for (const l of ["upperL", "foreL", "upperR", "foreR"]) put(p, LIMB[l], qrot(back, limbOf(p, l)));
    for (const t of ["handL", "handR", "weapon"]) put(p, TURN[t], qmul(back, turnOf(p, t)));

    // Legs: the feet are placed, and the knees bend to reach
    for (const [s, side, phase] of [["L", 1, 0], ["R", -1, 0.5]]) {
      const base = pair(s === "L" ? LOW.footL : LOW.footR, prone), t = ((c.gait + phase) % 1 + 1) % 1, half = c.stride / 2, q = (t - 0.5) * 2;
      const along = t < 0.5 ? lerp(half, -half, t * 2) : lerp(-half, half, smooth(q)), lift = t < 0.5 ? 0 : Math.sin(q * Math.PI) * 0.09 * (1 - prone * 0.8);
      const step = add([base[0] * lerp(0.6, 1, prone), base[1], base[2]], [along * dir[0] + prone * lift * 2, along * dir[1], lift]), foot = mix(base, step, m);
      const j = joints(p), [thigh, shin] = reachFor(j["hip" + s], foot, THIGH, SHIN, mix([1, side * 0.27, 0.4], [0.35, side, -0.05], prone));
      put(p, LIMB["thigh" + s], thigh);
      put(p, LIMB["shin" + s], shin);
      put(p, TURN["foot" + s], qaxis(LEFT, pair(LOW.toe, prone) + lift * m * 3 + (side < 0 ? (1 - prone) * 0.75 * (1 - m) : 0)));
    }
    if (prone > 0 && c.throwing == null) {               // up on the elbows, the weapon ahead
      const flat = p.slice(), j = joints(p), model = MODELS[c.weapon?.model ?? "bare"], gun = !!moveWith(c.weapon, "aim");
      for (const [s, side] of [["L", 1], ["R", -1]]) {
        const crawl = side * Math.sin(cyc) * 0.14 * m;
        const hand = gun && s === "R" ? [j.shoulders[0] + 0.3 + crawl * 0.5, -0.08, 0.2] : [j["shoulder" + s][0] + 0.3 + crawl, side * 0.2, 0.07];
        const [upper, fore] = reachFor(j["shoulder" + s], hand, UPPER, FORE, [-0.05, side * 0.8, -0.5]);
        put(flat, LIMB["upper" + s], upper);
        put(flat, LIMB["fore" + s], fore);
        put(flat, TURN["hand" + s], qbetween(FORWARD, fore));
      }
      if (model.set) put(flat, TURN.weapon, qaxis(LEFT, gun ? -c.aimPitch * c.aim : 0));
      return blend(p, flat, prone);
    }
    if (c.aim > 0 && moveWith(c.weapon, "aim")) {        // keep the gun on the target
      const q = turnOf(p, "weapon"), x = qrot(q, FORWARD), goal = [Math.cos(c.aimPitch), 0, Math.sin(c.aimPitch)];
      put(p, TURN.weapon, qmul(qbetween(x, norm(mix(x, goal, c.aim))), q));
    }
    return p;
  }
}

/** Where a second hand belongs on a weapon held at grip, or null when the hand is busy elsewhere. from: where the move has it. */
export function secondHand(model, grip, q, from) {
  if (!model.fore) return null;
  const x = qrot(q, FORWARD);
  let at;
  if (Array.isArray(model.fore)) at = add(grip, qrot(q, model.fore));
  else {
    const t = (from[0] - grip[0]) * x[0] + (from[1] - grip[1]) * x[1] + (from[2] - grip[2]) * x[2];
    at = mad(grip, x, clamp(t, ...model.reach));
  }
  const away = Math.hypot(at[0] - from[0], at[1] - from[1], at[2] - from[2]), hold = 1 - smooth((away - 0.2) / 0.16);
  return hold > 0 ? mix(from, at, hold) : null;
}
