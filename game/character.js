import { angleTo, approach, clamp, lerp, dist2d } from "../engine/math.js";
import { rayBox } from "../engine/world.js";
import { findPath } from "../engine/nav.js";
import { drawDummy, between, MUZZLE_Z, BODY_BOX } from "./rig.js";
import { Sheet } from "./rules.js";
import { UNARMED } from "./weapons.js";

export const STAND = 0, CROUCH = 1, PRONE = 2;
const SPEED = [1.8, 1.15, 0.6], RUN = 4.9;    // m/s for each stance, and running
const STRIDE = [0.72, 0.5, 0.34], RUN_STRIDE = 1.5;
const DOWN_TIME = 3;                          // seconds on the floor

export class Character {
  z = 0;
  stance = 0; stanceGoal = 0;
  path = []; running = false; speed = 0;
  gait = 0; moving = 0; runBlend = 0; moveDir = 0; stride = 0.7;
  aim = 0; aimTime = 0; aimPoint = null; aimPitch = 0;
  weapon = UNARMED; modeIndex = 0; aimed = false;
  kick = 0; throwing = null; empty = false; strike = null; strikeKind = "punch";
  fall = 0; fallDir = 0; down = 0; push = [0, 0];
  twitch = 0;
  muzzle = [0, 0, 1.4]; hand = [0, 0, 1];
  action = null;         // the attack being made (see Combat)
  sneaking = false;
  hurts = new Set();     // "eyes", "arm", "leg"
  dead = false;

  /** side: "player", "friendly", "neutral" or "hostile". */
  constructor(x, y, yaw, colors, { stance = 0, sheet = new Sheet(), side = "hostile", weapon = UNARMED } = {}) {
    this.pos = [x, y, 0];
    this.yaw = yaw;
    this.colors = colors;
    this.stance = this.stanceGoal = stance;
    this.side = side;
    this.weapon = weapon;
    this.setSheet(sheet);
  }

  setSheet(sheet) { this.sheet = sheet; this.hp = sheet.maxHp; this.ap = sheet.maxAp; }

  get name() { return this.sheet.name; }
  get mode() { return this.weapon.modes[Math.min(this.modeIndex, this.weapon.modes.length - 1)]; }
  get up() { return this.down <= 0 && !this.dead; }
  get settled() { return this.up && this.fall < 0.05 && Math.abs(this.stance - this.stanceGoal) < 0.15; }
  get busy() { return !!this.action || this.path.length > 0 || (this.up && (this.fall > 0.05 || Math.abs(this.stance - this.stanceGoal) > 0.15)); }
  get eye() { return [this.pos[0], this.pos[1], between(MUZZLE_Z, this.stance)]; }
  /** Armour class now: action points left over from the last turn count. */
  get ac() { return this.sheet.ac + (this.spareAp ?? 0); }
  /** Action points to walk a metre. */
  get stepCost() { return this.hurts.has("leg") ? 2 : 1; }

  equip(weapon) { this.weapon = weapon; this.modeIndex = 0; this.aimed = false; this.aim = Math.min(this.aim, 0.2); this.aimTime = 0; }

  setStance(s) {
    this.stanceGoal = s;
    if (s) this.running = false;
  }

  route(world, point, bodies) { return findPath(world, this.pos, point, bodies); }

  /** Walk a route (its first point is where we stand). */
  follow(points, run) {
    if (!this.up || this.action) return;
    if (run && !this.hurts.has("leg")) { this.stanceGoal = STAND; this.running = true; } else this.running = false;
    this.path = points.slice(1);
  }

  stop() { this.path = []; this.running = false; }

  aimAt(point, seconds = 0.9) { this.aimPoint = point; this.aimTime = seconds; }

  /** Facing the aim point, stance settled and weapon up? */
  get onTarget() {
    if (!this.aimPoint || !this.settled || this.aim < 0.85) return false;
    return Math.abs(angleTo(this.yaw, Math.atan2(this.aimPoint[1] - this.pos[1], this.aimPoint[0] - this.pos[0]))) < 0.09;
  }

  /** turns: in turn-based combat, where getting up waits for the character's turn and walking uses action points. */
  update(dt, world, turns = false) {
    this.kick = approach(this.kick, 0, dt * 0.55);
    this.twitch = approach(this.twitch, 0, dt * 3.5);
    this.aimTime -= dt;

    if (this.push[0] || this.push[1]) {   // sliding after a blast
      this.pos[0] += this.push[0] * dt; this.pos[1] += this.push[1] * dt;
      world.resolve(this.pos);
      const f = Math.exp(-5 * dt);
      this.push = Math.hypot(...this.push) < 0.1 ? [0, 0] : [this.push[0] * f, this.push[1] * f];
    }
    const lying = this.dead || this.down > 0;
    if (this.down > 0 && !turns) this.down -= dt;
    this.fall = approach(this.fall, lying ? 1 : 0, dt * (lying ? 3.2 : 1.6));
    const rate = this.stance > 1 || this.stanceGoal > 1 ? 2.1 : 3.6;
    this.stance = approach(this.stance, this.stanceGoal, dt * rate);

    const aiming = this.aimTime > 0 && this.aimPoint && this.up;
    this.aim = approach(this.aim, aiming ? 1 : 0, dt * (aiming ? 7 : 3));
    if (aiming) this.running = false;

    this.#walk(dt, aiming, turns);

    if (aiming) {
      const dx = this.aimPoint[0] - this.pos[0], dy = this.aimPoint[1] - this.pos[1], d = Math.hypot(dx, dy);
      if (d > 0.05) {
        this.#turn(Math.atan2(dy, dx), dt);
        this.aimPitch = clamp(Math.atan2(this.aimPoint[2] - this.eye[2], Math.max(d, 0.4)), -0.7, 0.7);
      }
    }
  }

  #turn(to, dt) {
    const rate = this.stance > 1.3 ? 4.5 : 12, a = angleTo(this.yaw, to);
    this.yaw += clamp(a, -rate * dt, rate * dt);
  }

  #walk(dt, aiming, turns) {
    if (!this.up) this.path = [];
    const able = this.up && this.fall < 0.1 && Math.abs(this.stance - this.stanceGoal) < 0.6 && !this.action;
    const top = this.path.length && able ? (this.running ? RUN : between(SPEED, this.stance)) * (this.hurts.has("leg") ? 0.5 : 1) : 0;
    this.speed = top ? approach(this.speed, top, dt * 14) : 0;
    let step = this.speed * dt, dir = null;
    if (turns && step) this.ap = Math.max(0, this.ap - Math.min(step, this.left()) * this.stepCost);
    while (step > 0 && this.path.length) {
      const to = this.path[0], d = dist2d(this.pos, to);
      if (d > 1e-4) dir = Math.atan2(to[1] - this.pos[1], to[0] - this.pos[0]);
      if (d <= step) { this.pos[0] = to[0]; this.pos[1] = to[1]; this.path.shift(); step -= d; continue; }
      this.pos[0] += (to[0] - this.pos[0]) * step / d;
      this.pos[1] += (to[1] - this.pos[1]) * step / d;
      step = 0;
    }
    if (!this.path.length) this.running = false;
    if (dir != null) {
      if (!aiming) this.#turn(dir, dt);
      this.moveDir = angleTo(this.yaw, dir);
      this.stride = lerp(between(STRIDE, this.stance), RUN_STRIDE, this.runBlend);
      this.gait += this.speed * dt / (2 * this.stride);
    }
    this.moving = approach(this.moving, dir != null ? 1 : 0, dt * 6);
    this.runBlend = approach(this.runBlend, this.running && top ? 1 : 0, dt * 5);
  }

  /** Metres still to walk. */
  left() { return pathLength([this.pos, ...this.path]); }

  /** Take damage from a direction. force shoves the character back, down knocks them over. Returns true if it killed them. */
  hurt(damage, from, { force = 0, down = false } = {}) {
    if (this.dead) { if (force) this.#shove(from, force); return false; }
    this.hp -= damage;
    this.twitch = Math.min(1, this.twitch + 0.3 + damage / 40);
    this.dead = this.hp <= 0;
    if (force) this.#shove(from, force);
    if (this.dead || (down && this.up)) {
      if (this.dead) this.hp = 0;
      this.down = Math.max(this.down, DOWN_TIME);
      this.path = []; this.throwing = this.strike = null; this.aimTime = 0; this.action = null;
      this.fallDir = Math.atan2(this.pos[1] - from[1], this.pos[0] - from[0]) - this.yaw;
      if (!force) this.#shove(from, 1.5);
    }
    return this.dead;
  }

  #shove(from, force) {
    const a = Math.atan2(this.pos[1] - from[1], this.pos[0] - from[0]);
    this.push = [Math.cos(a) * force, Math.sin(a) * force];
  }

  // The hit box: its turn, and {x0, x1, y, z} in that direction
  #box() {
    const lying = this.fall > 0.5, flat = lying && this.stance < 1.5;
    const [x0, x1, y, z] = lying ? (flat ? [-1.75, 0.15, 0.28, 0.36] : BODY_BOX[2]) : between(BODY_BOX, this.stance);
    return { a: this.yaw + (flat ? this.fallDir + Math.PI : 0), x0, x1, y, z };
  }

  /** Nearest hit of a ray on this body: {t, point} or null. */
  raycast(o, d, tMax = 1) {
    const { a, x0, x1, y, z } = this.#box(), c = Math.cos(a), s = Math.sin(a);
    const dx = o[0] - this.pos[0], dy = o[1] - this.pos[1];
    const hit = rayBox([dx * c + dy * s, -dx * s + dy * c, o[2]], [d[0] * c + d[1] * s, -d[0] * s + d[1] * c, d[2]], { x0, x1, y0: -y, y1: y, z0: 0, z1: z }, tMax);
    return hit && { t: hit.t, point: [o[0] + d[0] * hit.t, o[1] + d[1] * hit.t, o[2] + d[2] * hit.t] };
  }

  /** Points spread over the body, for judging how much of it shows. */
  get spots() {
    const { a, x0, x1, y, z } = this.#box(), c = Math.cos(a), s = Math.sin(a), out = [];
    const xs = x1 - x0 > 1.2 ? [0.1, 0.35, 0.6, 0.85] : [0.5];
    for (const fz of x1 - x0 > 1.2 ? [0.6] : [0.12, 0.37, 0.62, 0.86]) for (const fx of xs) for (const fy of [-0.6, 0, 0.6]) {
      const px = lerp(x0, x1, fx), py = y * fy;
      out.push([this.pos[0] + px * c - py * s, this.pos[1] + px * s + py * c, z * fz]);
    }
    return out;
  }

  draw(batch) { Object.assign(this, drawDummy(batch, this)); }
}

export const pathLength = points => points.reduce((sum, p, i) => i ? sum + dist2d(points[i - 1], p) : 0, 0);

/** The first `metres` of a route. */
export function cutPath(points, metres) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const d = dist2d(points[i - 1], points[i]);
    if (d > metres) { if (metres > 0.02) out.push([lerp(points[i - 1][0], points[i][0], metres / d), lerp(points[i - 1][1], points[i][1], metres / d)]); break; }
    out.push(points[i]);
    metres -= d;
  }
  return out;
}
