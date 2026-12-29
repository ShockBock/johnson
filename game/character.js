import { angleTo, approach, clamp, lerp, dist2d } from "../engine/math.js";
import { rayBox } from "../engine/world.js";
import { findPath } from "../engine/nav.js";
import { drawBody, between, MUZZLE_Z, BODY_BOX } from "./rig.js";
import { Animator, moveWith, RISE } from "./animate.js";
import { Sheet } from "./rules.js";
import { UNARMED } from "./weapons.js";
import { Bag } from "./bag.js";

export const STAND = 0, CROUCH = 1, PRONE = 2;
const SPEED = [1.8, 1.15, 0.6], RUN = 4.9;    // m/s for each stance, and running
const STRIDE = [0.72, 0.5, 0.34], RUN_STRIDE = 1.6;
const LYING = [[-1.3, 0.65, 0.35, 0.36], [-0.65, 1.3, 0.35, 0.36]];   // hit boxes on the back and on the face
const STEP = 1.2;                             // m/s up or down a curb
const LADEN = 0.62, LURCH = 0.3;               // how fast someone with too much to carry walks, and how unevenly
const DOWN_TIME = 3;                          // seconds on the floor

export class Character {
  stance = 0; stanceGoal = 0;
  path = []; running = false; speed = 0;
  lag = 0;               // seconds until they set off or change stance, so that a group doesn't move as one
  load = 0;              // 0 to 1: bent under what they carry
  gait = 0; moving = 0; runBlend = 0; moveDir = 0; stride = 0.7;
  aim = 0; aimTime = 0; aimPoint = null; aimPitch = 0;
  modeIndex = 0; aimed = false;
  reloading = false;     // the player has the weapon set to reload
  shotAge = 9; burstAge = 0; throwing = null; empty = false; strike = null; strikeKind = "punch";
  fall = 0; fallBack = true; spin = 0; down = 0; push = [0, 0];
  anim = new Animator();
  death = null;          // how they are dying, if it is out of the ordinary (see Death)
  muzzle = [0, 0, 1.4]; hand = [0, 0, 1];
  action = null;         // the attack being made (see Combat)
  lean = [0, 0];         // how much the ground under a body that lies rises, to the east and to the north
  sneaking = false;
  manner = Math.random();   // no two stand quite alike
  hurts = new Set();     // "eyes", "arm", "leg"
  dead = false;
  // What the player has told them to do, for their own people:
  order = null;          // an attack waiting to be made: {target, place, weapon}
  looting = null;        // on the way to go through this body or pile
  stooping = null;       // bent down to it: {what, left}
  swapNext = false;      // to the other hand once this attack is over
  uses = {};             // healing skills used since the last rest

  /** side: "player", "friendly", "neutral" or "hostile". bag: what they carry, see Bag. */
  constructor(x, y, yaw, colors, { stance = 0, sheet = new Sheet(), side = "hostile", bag = new Bag() } = {}) {
    this.pos = [x, y, 0];
    this.yaw = yaw;
    this.colors = colors;
    this.stance = this.stanceGoal = stance;
    this.side = side;
    this.bag = bag;
    this.setSheet(sheet);
  }

  setSheet(sheet) { this.sheet = sheet; this.hp = sheet.maxHp; this.ap = sheet.maxAp; }

  /** The weapon in the hand in use. */
  get weapon() { return this.bag.held?.item ?? UNARMED; }
  get name() { return this.sheet.forename ?? this.sheet.name; }
  get mode() { return this.weapon.modes[Math.min(this.modeIndex, this.weapon.modes.length - 1)]; }
  get up() { return this.down <= 0 && !this.dead; }
  get settled() { return this.up && this.fall < 0.05 && Math.abs(this.stance - this.stanceGoal) < 0.15; }
  get busy() { return !!this.action || this.path.length > 0 || (this.up && (this.fall > 0.05 || Math.abs(this.stance - this.stanceGoal) > 0.15)); }
  get eye() { return [this.pos[0], this.pos[1], this.pos[2] + between(MUZZLE_Z, this.stance)]; }
  /** Standing about with nothing to do? */
  get idle() { return this.up && !this.busy && this.moving < 0.02 && this.aim < 0.02 && !this.stance && !this.fall && !this.anim.gesture; }
  /** Armour class now: action points left over from the last turn count. */
  get ac() { return this.sheet.ac + (this.bag.worn?.item.ac ?? 0) + (this.spareAp ?? 0); }
  /** What stops a kind of damage: {dt, dr}, from the armor worn and the body itself. */
  guard(type) {
    const worn = this.bag.worn?.item, { dt, dr } = this.sheet;
    return { dt: dt + (worn?.dt[type] ?? 0), dr: dr + (worn?.dr[type] ?? 0) };
  }
  /** Do they carry more than they can? */
  get laden() { return this.bag.weight > this.sheet.carry; }
  get canRun() { return !this.hurts.has("leg") && !this.laden; }
  /** Action points to walk a metre. */
  get stepCost() { return this.hurts.has("leg") ? 2 : 1; }

  /** Give a weapon, loaded, and put it in the hand in use. */
  arm(weapon) { this.wield(weapon === UNARMED ? null : this.bag.add(weapon)); }

  /** Hold something from the bag, or null for nothing, and use that hand. */
  wield(entry, hand = this.bag.active) {
    this.bag.hold(entry, hand);
    this.bag.active = hand;
    this.modeIndex = 0; this.aimed = this.reloading = false;
    this.aim = Math.min(this.aim, 0.2); this.aimTime = 0;
    this.anim.play(moveWith(this.weapon, "put_out"), { fps: 14 });
  }

  /** lag: seconds until they begin. */
  setStance(s, lag = 0) {
    this.lag = lag;
    this.stanceGoal = s;
    if (s) this.running = false;
  }

  route(world, point, bodies) { return findPath(world, this.pos, point, bodies); }

  /** Walk a route (its first point is where we stand). lag: seconds until they set off, unless they are walking already. */
  follow(points, run, lag = 0) {
    if (!this.up || this.action) return;
    if (this.path.length) lag = Math.min(lag, this.lag);
    this.lag = this.speed ? 0 : lag;
    if (run && this.canRun) { this.stanceGoal = STAND; this.running = true; } else this.running = false;
    this.path = points.slice(1);
  }

  stop() { this.path = []; this.running = false; this.lag = 0; }

  aimAt(point, seconds = 0.9) { this.aimPoint = point; this.aimTime = seconds; }

  /** Facing the aim point, stance settled and weapon up? */
  get onTarget() {
    if (!this.aimPoint || !this.settled || this.aim < 0.85) return false;
    return Math.abs(angleTo(this.yaw, Math.atan2(this.aimPoint[1] - this.pos[1], this.aimPoint[0] - this.pos[0]))) < 0.09;
  }

  /** turns: in turn-based combat, where getting up waits for the character's turn and walking uses action points. */
  update(dt, world, turns = false) {
    this.shotAge += dt; this.burstAge += dt;
    this.aimTime -= dt;
    this.lag = turns ? 0 : Math.max(0, this.lag - dt);
    const { laden } = this;
    if (laden) this.running = false;
    this.load = approach(this.load, laden ? 1 : 0, dt * 2);
    if (this.death?.frozen) return;

    if (this.push[0] || this.push[1]) {   // sliding after a blast
      this.pos[0] += this.push[0] * dt; this.pos[1] += this.push[1] * dt;
      world.resolve(this.pos);
      const f = Math.exp(-5 * dt);
      this.push = Math.hypot(...this.push) < 0.1 ? [0, 0] : [this.push[0] * f, this.push[1] * f];
    }
    const lying = this.dead || this.down > 0;
    if (this.down > 0 && !turns) this.down -= dt;
    this.fall = approach(this.fall, lying ? 1 : 0, dt * (lying ? 1.7 : RISE));
    if (this.spin) { const a = clamp(this.spin, -9 * dt, 9 * dt); this.yaw += a; this.spin -= a; }   // to fall along the push
    const rate = this.stance > 1 || this.stanceGoal > 1 ? 2.1 : 3.6;
    if (!this.lag) this.stance = approach(this.stance, this.stanceGoal, dt * rate);

    const aiming = this.aimTime > 0 && this.aimPoint && this.up;
    this.aim = approach(this.aim, aiming ? 1 : 0, dt * (aiming ? 7 : 3));
    if (aiming) this.running = false;

    this.#walk(dt, aiming, turns, laden);
    this.#settle(dt, world);

    if (aiming) {
      const dx = this.aimPoint[0] - this.pos[0], dy = this.aimPoint[1] - this.pos[1], d = Math.hypot(dx, dy);
      if (d > 0.05) {
        this.#turn(Math.atan2(dy, dx), dt);
        this.aimPitch = clamp(Math.atan2(this.aimPoint[2] - this.eye[2], Math.max(d, 0.4)), -0.7, 0.7);
      }
    }
    this.anim.update(this, dt);
  }

  /** A shot leaves the weapon. */
  fired() { if (this.shotAge > 0.3) this.burstAge = 0; this.shotAge = 0; }

  /** Jump aside from something that missed. */
  dodge() { if (this.up && !this.busy && this.stance < 0.5 && this.throwing == null) this.anim.play(moveWith(this.weapon, "dodge"), { hurt: true }); }

  // Stand on the ground, or lie along it
  #settle(dt, world) {
    const [x, y] = this.pos, c = Math.cos(this.yaw), s = Math.sin(this.yaw), here = this.pos[2] + 0.25;   // stairs take them up faster than they follow
    const at = (a, b) => { const v = world.floor(x + a * c - b * s, y + a * s + b * c, here); return Math.abs(v - this.pos[2]) < 0.8 ? v : z; };   // not over the edge of a floor
    let z = world.floor(x, y, here), lean = [0, 0];
    if (this.dead || this.fall > 0.3 || this.stance > 1.5) {
      const head = at(0.6, 0), feet = at(-0.6, 0), along = (head - feet) / 1.2, across = (at(0, 0.25) - at(0, -0.25)) / 0.5;
      if (along || across) { lean = [along * c - across * s, along * s + across * c]; z = Math.max(z, (head + feet) / 2); }
    }
    this.pos[2] = approach(this.pos[2], z, dt * (world.flightAt(x, y, this.pos[2]) || Math.abs(this.pos[2] - z) > 0.25 ? Math.max(STEP, 4) : STEP));
    this.lean = this.lean.map((v, i) => approach(v, lean[i], dt));
  }

  #turn(to, dt) {
    const rate = this.stance > 1.3 ? 4.5 : 12, a = angleTo(this.yaw, to);
    this.yaw += clamp(a, -rate * dt, rate * dt);
  }

  #walk(dt, aiming, turns, laden) {
    if (!this.up) this.path = [];
    const able = this.up && this.fall < 0.1 && Math.abs(this.stance - this.stanceGoal) < 0.6 && !this.action && !this.lag;
    const top = this.path.length && able ? (this.running ? RUN : between(SPEED, this.stance)) * (this.hurts.has("leg") ? 0.5 : 1) * (laden ? LADEN * (1 + LURCH * Math.sin(this.gait * 4 * Math.PI)) : 1) : 0;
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
      this.stride = lerp(between(STRIDE, this.stance), RUN_STRIDE, this.runBlend) * lerp(1, 0.75, this.load) * lerp(0.95, 1.05, this.manner);   // no two keep step for long
      this.gait += this.speed * dt / (2 * this.stride);
    }
    this.moving = approach(this.moving, dir != null ? 1 : 0, dt * 6);
    this.runBlend = approach(this.runBlend, this.running && top ? 1 : 0, dt * 5);
  }

  /** Metres still to walk. */
  left() { return pathLength([this.pos, ...this.path]); }

  /** Take damage from a direction. force shoves the character back, down knocks them over. Returns true if it killed them. */
  hurt(damage, from, { force = 0, down = false } = {}) {
    if (this.dead) { if (force && !this.death?.frozen) this.#shove(from, force); return false; }
    this.hp -= damage;
    this.dead = this.hp <= 0;
    if (force) this.#shove(from, force);
    if (this.dead || (down && this.up)) {
      if (this.dead) this.hp = 0;
      this.down = Math.max(this.down, DOWN_TIME);
      this.path = []; this.throwing = this.strike = null; this.aimTime = 0; this.action = null;
      if (this.fall < 0.1) {   // forwards or backwards, whichever is nearer to the way they were pushed
        const push = this.#pushedTo(from);
        this.fallBack = Math.abs(push) > Math.PI / 2;
        this.spin = angleTo(this.fallBack ? Math.PI : 0, push);
      }
      if (!force) this.#shove(from, 1.5);
    } else if (this.up && damage > 0 && !this.action) this.anim.play(Math.abs(this.#pushedTo(from)) > Math.PI / 2 ? "hurt_front" : "hurt_back", { hurt: true });
    return this.dead;
  }

  // Which way something from there pushes, from the way they face
  #pushedTo(from) { return angleTo(this.yaw, Math.atan2(this.pos[1] - from[1], this.pos[0] - from[0])); }

  #shove(from, force) {
    const a = Math.atan2(this.pos[1] - from[1], this.pos[0] - from[0]);
    this.push = [Math.cos(a) * force, Math.sin(a) * force];
  }

  // The hit box: its turn, and {x0, x1, y, z} in that direction
  #box() {
    const lying = this.fall > 0.5, [x0, x1, y, z] = this.death?.gone ? [-0.45, 0.45, 0.45, 0.3] : lying ? (this.fallBack ? LYING[0] : LYING[1]) : between(BODY_BOX, this.stance);
    return { a: this.yaw, x0, x1, y, z };
  }

  /** Nearest hit of a ray on this body: {t, point} or null. */
  raycast(o, d, tMax = 1) {
    const { a, x0, x1, y, z } = this.#box(), c = Math.cos(a), s = Math.sin(a);
    const dx = o[0] - this.pos[0], dy = o[1] - this.pos[1];
    const hit = rayBox([dx * c + dy * s, -dx * s + dy * c, o[2] - this.pos[2]], [d[0] * c + d[1] * s, -d[0] * s + d[1] * c, d[2]], { x0, x1, y0: -y, y1: y, z0: 0, z1: z }, tMax);
    return hit && { t: hit.t, point: [o[0] + d[0] * hit.t, o[1] + d[1] * hit.t, o[2] + d[2] * hit.t] };
  }

  /** Points spread over the body, for judging how much of it shows. */
  get spots() {
    const { a, x0, x1, y, z } = this.#box(), c = Math.cos(a), s = Math.sin(a), out = [];
    const xs = x1 - x0 > 1.2 ? [0.1, 0.35, 0.6, 0.85] : [0.5];
    for (const fz of x1 - x0 > 1.2 ? [0.6] : [0.12, 0.37, 0.62, 0.86]) for (const fx of xs) for (const fy of [-0.6, 0, 0.6]) {
      const px = lerp(x0, x1, fx), py = y * fy;
      out.push([this.pos[0] + px * c - py * s, this.pos[1] + px * s + py * c, this.pos[2] + z * fz]);
    }
    return out;
  }

  draw(batch) {
    if (!this.anim.pose) this.anim.update(this, 0);
    const [a, b] = this.lean, rise = v => a * v[0] + b * v[1], tilt = v => [v[0], v[1], v[2] + rise(v)], put = p => [p[0], p[1], p[2] + rise([p[0] - this.pos[0], p[1] - this.pos[1]])];
    const to = a || b ? { add: (mesh, x, y, z, o, ...rest) => batch.add(mesh, tilt(x), tilt(y), tilt(z), put(o), ...rest), next: () => batch.next?.() } : batch;
    const { muzzle, hand } = drawBody(to, this.anim.pose, this, this.death?.look);
    this.muzzle = put(muzzle); this.hand = put(hand);
    this.death?.draw(batch);
  }
}

export const pathLength = points => points.reduce((sum, p, i) => i ? sum + dist2d(points[i - 1], p) : 0, 0);

/** The first `metres` of a route. */
export function cutPath(points, metres) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const d = dist2d(points[i - 1], points[i]);
    if (d > metres) { if (metres > 0.02) out.push([lerp(points[i - 1][0], points[i][0], metres / d), lerp(points[i - 1][1], points[i][1], metres / d), lerp(points[i - 1][2] ?? 0, points[i][2] ?? 0, metres / d)]); break; }
    out.push(points[i]);
    metres -= d;
  }
  return out;
}
