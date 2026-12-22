import { angleTo, approach, clamp, lerp, dist2d } from "../engine/math.js";
import { rayBox } from "../engine/world.js";
import { findPath } from "../engine/nav.js";
import { drawDummy, between, MUZZLE_Z, BODY_BOX } from "./rig.js";

export const STAND = 0, CROUCH = 1, PRONE = 2;
const SPEED = [1.8, 1.15, 0.6], RUN = 4.9;    // m/s for each stance, and running
const STRIDE = [0.72, 0.5, 0.34], RUN_STRIDE = 1.5;
const DOWN_TIME = 4;                          // seconds on the floor

export class Character {
  z = 0;
  stance = 0; stanceGoal = 0;
  path = []; running = false; speed = 0;
  gait = 0; moving = 0; runBlend = 0; moveDir = 0;
  aim = 0; aimTime = 0; aimPoint = null; aimPitch = 0;
  weapon = null; cooldown = 0; kick = 0;
  throwing = null; empty = false;
  fall = 0; fallDir = 0; down = 0; push = [0, 0];
  health = 100; twitch = 0; hits = 0;
  muzzle = [0, 0, 1.4]; hand = [0, 0, 1];

  constructor(x, y, yaw, colors, stance = 0) {
    this.pos = [x, y, 0];
    this.yaw = yaw;
    this.colors = colors;
    this.stance = this.stanceGoal = stance;
  }

  get up() { return this.down <= 0; }
  get settled() { return this.up && this.fall < 0.05 && Math.abs(this.stance - this.stanceGoal) < 0.15; }
  get eye() { return [this.pos[0], this.pos[1], between(MUZZLE_Z, this.stance)]; }

  setStance(s) {
    this.stanceGoal = s;
    if (s) this.running = false;
  }

  moveTo(world, point, run, bodies) {
    if (!this.up) return;
    if (run) this.stanceGoal = STAND;    // running means getting up first
    this.running = run;
    this.path = findPath(world, this.pos, point, bodies).slice(1);
  }

  aimAt(point, seconds = 0.9) { this.aimPoint = point; this.aimTime = seconds; }

  /** Facing the aim point, stance settled and weapon up? */
  get onTarget() {
    if (!this.aimPoint || !this.settled || this.aim < 0.85) return false;
    return Math.abs(angleTo(this.yaw, Math.atan2(this.aimPoint[1] - this.pos[1], this.aimPoint[0] - this.pos[0]))) < 0.09;
  }

  update(dt, world) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.kick = approach(this.kick, 0, dt * 0.55);
    this.twitch = approach(this.twitch, 0, dt * 3.5);
    this.aimTime -= dt;

    if (this.push[0] || this.push[1]) {   // sliding after a blast
      this.pos[0] += this.push[0] * dt; this.pos[1] += this.push[1] * dt;
      world.resolve(this.pos);
      const f = Math.exp(-5 * dt);
      this.push = Math.hypot(...this.push) < 0.1 ? [0, 0] : [this.push[0] * f, this.push[1] * f];
    }
    if (this.down > 0) {
      this.down -= dt;
      if (this.down <= 0) this.health = 100;
    }
    this.fall = approach(this.fall, this.down > 0 ? 1 : 0, dt * (this.down > 0 ? 3.2 : 1.6));
    const rate = this.stance > 1 || this.stanceGoal > 1 ? 2.1 : 3.6;
    this.stance = approach(this.stance, this.stanceGoal, dt * rate);

    const aiming = this.aimTime > 0 && this.aimPoint && this.up;
    this.aim = approach(this.aim, aiming ? 1 : 0, dt * (aiming ? 7 : 3));
    if (aiming) this.running = false;

    this.#walk(dt, aiming);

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

  #walk(dt, aiming) {
    const able = this.up && this.fall < 0.1 && Math.abs(this.stance - this.stanceGoal) < 0.6 && this.throwing == null;
    const top = this.path.length && able ? (this.running ? RUN : between(SPEED, this.stance)) : 0;
    this.speed = top ? approach(this.speed, top, dt * 14) : 0;
    let step = this.speed * dt, dir = null;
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

  /** Take a hit. from is where it came from; force above 0 knocks the character off their feet. */
  hurt(damage, from, force = 0) {
    this.hits++;
    this.health -= damage;
    this.twitch = Math.min(1, this.twitch + 0.2 + damage / 100);
    if ((this.health > 0 && !force) || !this.up) { if (force) this.#shove(from, force); return; }
    this.down = DOWN_TIME;
    this.path = []; this.throwing = null; this.aimTime = 0;
    this.fallDir = Math.atan2(this.pos[1] - from[1], this.pos[0] - from[0]) - this.yaw;
    this.#shove(from, force || 1.5);
  }

  #shove(from, force) {
    const a = Math.atan2(this.pos[1] - from[1], this.pos[0] - from[0]);
    this.push = [Math.cos(a) * force, Math.sin(a) * force];
  }

  /** Nearest hit of a ray on this body: {t, point} or null. */
  raycast(o, d, tMax = 1) {
    const a = this.yaw + (this.fall > 0.5 && this.stance < 1.5 ? this.fallDir + Math.PI : 0), c = Math.cos(a), s = Math.sin(a);
    const [x0, x1, y, z] = this.fall > 0.5 ? (this.stance < 1.5 ? [-1.75, 0.15, 0.28, 0.36] : BODY_BOX[2]) : between(BODY_BOX, this.stance);
    const dx = o[0] - this.pos[0], dy = o[1] - this.pos[1];
    const hit = rayBox([dx * c + dy * s, -dx * s + dy * c, o[2]], [d[0] * c + d[1] * s, -d[0] * s + d[1] * c, d[2]], { x0, x1, y0: -y, y1: y, z0: 0, z1: z }, tMax);
    return hit && { t: hit.t, point: [o[0] + d[0] * hit.t, o[1] + d[1] * hit.t, o[2] + d[2] * hit.t] };
  }

  /** Points on the body that a blast can reach. */
  get spots() {
    const h = this.fall > 0.5 ? 0.3 : between(BODY_BOX, this.stance)[3];
    return [0.2, 0.55, 0.92].map(f => [this.pos[0], this.pos[1], h * f]);
  }

  draw(batch) { Object.assign(this, drawDummy(batch, this)); }
}
Character.prototype.stride = 0.7;
