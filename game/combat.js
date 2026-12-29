import { add, sub, mul, mad, norm, len, cross, lerp, clamp, dist2d, apart, angleTo } from "../engine/math.js";
import { KIND, wallKind, mark } from "../engine/renderer.js";
import { bloodCode } from "../engine/effects.js";
import { explosive, drawWeapon } from "./weapons.js";
import { STRIKE_AT, THROW_AT, attackTime } from "./animate.js";
import { Death, DEATH_SOUND, deathFor } from "./deaths.js";
import { blast, ring, flame, smoke, spark, fireOf } from "./blasts.js";
import { isMelee, reach, canAim, apCost, toHit, rollAttack, rollCritical, rollDamage } from "./rules.js";

const MIST = 0.0095;       // metres of blood mist for each hit point
const MATES = 3;           // metres within which the player's people never shoot each other. Farther off they seldom do
const G = 9.81, GRENADE_R = 0.06;
const grey = v => [v, v, v];
const rand = (a, b) => a + Math.random() * (b - a);
const ball = () => { for (;;) { const v = [rand(-1, 1), rand(-1, 1), rand(-1, 1)]; if (len(v) < 1) return v; } };
const BLOOD = [0.5, 0.02, 0.02];
const DRIES = 3600e3;      // milliseconds of the game's clock until blood is dry
const SOOT = [0, 0, 0];
const BEAM = { normal: [1, 0.99, 0.9], laser: [1, 0.25, 0.2], plasma: [0.35, 1, 0.45], electrical: [0.55, 0.8, 1], fire: [1, 0.6, 0.2] };

/** Attacks and what they do: chances, bullets, blows, rockets, grenades and blasts. */
export class Combat {
  rockets = []; grenades = []; thrown = []; tracers = []; flashes = []; scorches = []; stains = [];
  spatter = []; splashes = [];   // small drops on the ground, and blood on walls
  shocks = [];                   // rings of blasts going out
  shake = 0;
  #clock = null;
  random = Math.random;

  constructor(game) { this.game = game; }

  /** Is anything still in the air, or anyone busy dying? */
  get flying() { return this.rockets.length + this.grenades.length + this.thrown.length > 0 || this.game.everyone.some(c => c.death?.busy); }

  /** Nearest thing on a ray from o along d (t in units of d): {t, point, body?, box?, axis?} or null. skip: bodies to pass through. */
  trace(o, d, tMax, skip = []) {
    const wall = this.game.world.meet(o, d, tMax);
    let best = wall && { t: wall.t, box: wall.box, axis: wall.axis, point: mad(o, d, wall.t) };
    for (const b of this.game.everyone) {
      if (skip.includes(b)) continue;
      const hit = b.raycast(o, d, best ? best.t : tMax);
      if (hit) best = { ...hit, body: b };
    }
    return best;
  }

  /**
   * What an attack on a target ({body} or {point}) would be like. opts: {mode, aimed, place}, by default the character's own.
   * Returns {ok, reason: "ap" | "ammo" | "range" | "blocked" | "target", chance, ap, distance, seen: points of the target in view}.
   */
  judge(who, target, opts = {}) {
    const held = who.bag.held, weapon = who.weapon, mode = opts.mode ?? who.mode, aimed = opts.aimed ?? who.aimed, sheet = who.sheet;
    const body = target.body, at = body ? body.pos : target.point, distance = apart(who.pos, at), close = isMelee(mode);
    const info = { ok: false, reason: null, chance: 0, ap: apCost(sheet, mode, aimed && canAim(sheet, mode)), distance, seen: [], mode, place: opts.place };
    if (body ? body.dead || body === who : !explosive(weapon, mode)) return { ...info, reason: "target" };
    const eye = who.stance > 1.5 && close ? [who.pos[0], who.pos[1], who.pos[2] + 1.2] : who.eye;
    if (body) {
      const spots = body.spots;
      info.seen = spots.filter(p => this.game.world.sees(eye, p));
      if (!info.seen.length) return { ...info, reason: "blocked" };
      const crowd = close ? 0 : this.game.everyone.filter(b => b !== who && b !== body && !b.dead && Math.abs(b.pos[2] - lerp(who.pos[2], at[2], 0.5)) < 1.5 && this.#between(who.pos, at, b.pos)).length;
      info.chance = toHit({
        sheet, weapon, mode, distance, crowd, ac: body.ac + (held?.ammo?.ac ?? 0), place: opts.place, exposed: info.seen.length / spots.length,
        stance: who.stance, targetStance: body.stance, targetDown: !body.up, blind: who.hurts.has("eyes"), armHurt: who.hurts.has("arm")
      });
    }
    if (held && !who.bag.ready(held)) return { ...info, reason: "ammo" };
    if (distance > reach(sheet, mode)) return { ...info, reason: "range" };
    if (who.ap < info.ap && this.game.battle.active) return { ...info, reason: "ap" };
    return { ...info, ok: true };
  }

  #between(a, b, p) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l;
    return t > 0 && t < 1 && Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) < 0.35;
  }

  /** Begin an attack that judge() found possible. */
  attack(who, target, info) {
    const { mode } = info, weapon = who.weapon, entry = who.bag.held;
    if (target.body) this.game.battle.provoke(who, target.body);
    if (this.game.battle.active) who.ap -= info.ap;
    who.stop();
    const type = isMelee(mode) ? "melee" : mode.kind === "throw" ? "throw" : "shoot";
    if (type === "melee" && who.stanceGoal > 1) who.setStance(0);
    who.action = { type, target, info, weapon, mode, entry, ammo: entry?.ammo ?? null, t: 0, wait: 0, shots: mode.kind === "burst" ? Math.min(Math.max(1, weapon.rounds), weapon.capacity ? entry.loaded : 999) : 1, fired: 0, next: 0, tally: new Map() };
  }

  #act(who, dt) {
    const a = who.action, body = a.target.body, at = body ? body.pos : a.target.point;
    if (!who.up) { who.action = null; return; }
    if (!a.begun) {   // turn to face it and raise the weapon
      const z = body ? (a.info.seen[0]?.[2] ?? at[2] + 1) : who.eye[2];
      who.aimAt([at[0], at[1], a.type === "shoot" ? z : who.pos[2] + 1.1], 0.6);
      a.wait += dt;
      if (!who.onTarget && a.wait < 2.5) return;
      a.begun = true;
    }
    who.aimTime = 0.6;
    a.t += dt;
    if (a.type === "shoot") {
      const every = Math.min(0.085, 1.6 / a.shots);
      if (!a.fired) this.game.sounds?.attack(a.weapon, a.mode, who.pos);
      while (a.fired < a.shots && a.t >= a.next) { this.#shoot(who, a); a.fired++; a.next += every; }
      if (a.fired >= a.shots && a.t > a.next + 0.25) this.#finish(who, a);
    } else if (a.type === "throw") {
      who.throwing = Math.min(1, a.t / attackTime(a.weapon, "throw"));
      if (!a.heard) { a.heard = true; this.game.sounds?.attack(a.weapon, a.mode, who.pos); }
      if (who.throwing > THROW_AT && !a.fired) { a.fired = 1; this.game.sounds?.fly(a.weapon, a.mode, who.pos); this.#hurl(who, a); who.empty = true; }
      if (who.throwing >= 1) { who.throwing = null; who.empty = false; this.#finish(who, a); }
    } else {
      who.strikeKind = a.mode.kind;
      who.strike = Math.min(1, a.t / attackTime(a.weapon, a.mode.kind));
      if (!a.heard && who.strike > 0.3) { a.heard = true; this.game.sounds?.attack(a.weapon, a.mode, who.pos); }
      if (who.strike >= STRIKE_AT && !a.fired) { a.fired = 1; this.#blow(who, a); }
      if (who.strike >= 1) { who.strike = null; this.#finish(who, a); }
    }
  }

  #finish(who, a) {
    who.action = null;
    if (a.type === "shoot" && a.weapon.model !== "launcher") this.#tell(who, a);
  }

  /* ---- shooting ---- */

  #shoot(who, a) {
    if (a.weapon.capacity) a.entry.loaded--;
    const { weapon, mode, target, info } = a, eye = who.eye, body = target.body;
    who.fired();
    if (weapon.model === "launcher") return this.#launch(who, a);
    const goal = info.seen[Math.floor(this.random() * info.seen.length)];
    let d = norm(sub(goal, eye)), result = null;
    const side = norm(cross(d, [0, 0, 1]));
    if (a.shots === 1) {
      result = rollAttack(this.random, info.chance, who.sheet, info.place);
      if (result === "miss" || result === "fumble") d = norm(mad(d, side, (this.random() < 0.5 ? -1 : 1) * rand(0.5, 1) / Math.max(1.2, info.distance)));
      if (result === "miss") body.dodge();
    } else {
      // A third of a burst goes at the target and the rest fans out to either side, a metre off at the target's distance
      const lane = a.fired % 3 - 1;
      d = norm(mad(d, side, (lane * rand(0.5, 1) + rand(-0.12, 0.12)) * 0.75 / Math.max(3, info.distance)));
    }
    const far = reach(who.sheet, mode) + 12, passed = [who];
    let hit;
    for (;;) {   // each body in the line of fire is hit or missed in its turn
      hit = this.trace(eye, d, far, passed);
      if (!hit?.body) break;
      if (hit.body === body && result) { if (result === "hit" || result === "critical") break; }
      else {
        const mate = who.side === "player" && hit.body.side === "player" ? (apart(who.pos, hit.body.pos) < MATES ? 0 : 0.25) : 1;
        const chance = hit.body === body ? info.chance : this.judge(who, { body: hit.body }, { mode, aimed: false }).chance * mate;
        if (!hit.body.dead && 1 + Math.floor(this.random() * 100) <= chance) break;
      }
      passed.push(hit.body);
    }
    const end = hit ? hit.point : mad(eye, d, far);
    this.#shotEffects(who, weapon, mode, d, side, end, hit);
    if (hit) this.#heard(a, end, hit.body ? "f" : hit.box?.crate ? "w" : "s");
    if (hit?.body) {
      const crit = hit.body === body && result === "critical" ? rollCritical(this.random, who.sheet) : null;
      this.#wound(who, hit.body, weapon, mode, crit, hit.body === body ? info.place : null, a, hit.point, d);
    }
    if (result === "fumble") this.#fumble(who);
  }

  // A burst is heard hitting each kind of thing once
  #heard(a, pos, material) {
    if ((a.struck ??= new Set()).has(material)) return;
    a.struck.add(material);
    this.game.sounds?.hit(a.weapon, a.mode, pos, material);
  }

  #shotEffects(who, weapon, mode, d, side, end, hit) {
    const P = this.game.particles, color = BEAM[weapon.type] ?? BEAM.normal;
    if (mode.kind === "flame") {
      for (let i = 0; i < 60; i++) P.add(flame([...who.muzzle], add(mul(d, rand(8, 12)), mul(ball(), 1.1)), rand(0.06, 0.12), { delay: i * 0.007, grow: 4, drag: 1.4, gravity: -1, life: rand(0.4, 0.8) }));
      for (let i = 0; i < 14; i++) P.add(spark([...who.muzzle], add(mul(d, rand(7, 12)), mul(ball(), 2)), { delay: rand(0, 0.4), gravity: 3 }));
      this.flashes.push({ pos: [...end], power: 1.2, age: 0, life: 0.5 });
      return;
    }
    const beam = weapon.type !== "normal";
    if (!hit || hit.t > 0.75) this.tracers.push({ a: [...who.muzzle], b: end, age: 0, color, width: beam ? 0.045 : 0.018, life: beam ? 0.18 : 0.09 });
    this.flashes.push({ pos: [...who.muzzle], power: 0.7, age: 0, life: 0.05 });
    P.add({ look: "glow", pos: [...who.muzzle], vel: mul(d, 1.5), size: 0.42, life: 0.07, color });
    if (!beam) { P.add(flame(mad(who.muzzle, d, 0.05), mul(d, 5), 0.05, { life: 0.09, grow: 1.5, heat: 1.3, cool: 1.5 })); P.add(smoke([...who.muzzle], mul(d, 1.2), 0.04, { life: rand(0.5, 0.9), thick: 0.2 })); }
    if (!beam) P.add({ pos: add(who.hand, [0, 0, 0.05]), vel: add(mul(side, rand(1.2, 2)), [0, 0, rand(1.5, 2.4)]), size: 0.028, gravity: 9.8, bounce: 0.35, life: 1.6, color: grey(0.78) });
    if (hit && !hit.body) {
      for (let i = 0; i < 5; i++) P.add(spark([...hit.point], add(mul(d, -rand(1, 4)), mul(ball(), 2)), { fire: fireOf(weapon.type), life: rand(0.1, 0.35) }));
      P.add(smoke([...hit.point], mul(d, -0.8), 0.07, { life: rand(0.5, 1), color: grey(0.6), thick: 0.3 }));
    }
    if (hit) this.#chips(hit.point, mul(d, -1), hit.body ? 7 : 5, hit.body ? hit.body.colors.skin : grey(0.62));
  }

  #launch(who, a) {
    const { target, info } = a, eye = who.eye, body = target.body;
    let goal = body ? info.seen[Math.floor(info.seen.length / 2)] : [target.point[0], target.point[1], target.point[2] + 0.05], fuse = 90;
    if (body) {
      const result = rollAttack(this.random, info.chance, who.sheet);
      if (result === "fumble") this.#fumble(who);
      if (result === "miss" || result === "fumble") { this.game.log(this.#says(who, "miss", "misses", body)); goal = add(goal, [rand(-1.5, 1.5), rand(-1.5, 1.5), 0.4]); body.dodge(); }
    } else if (this.game.world.raycast(eye, sub(goal, eye), 0.98)) goal[2] = eye[2];   // level, over low walls, to burst above the point
    this.game.sounds?.fly(a.weapon, a.mode, who.pos);
    const d = norm(sub(goal, eye));
    if (!body) fuse = len(sub(goal, eye));
    this.rockets.push({ pos: eye, dir: d, left: fuse, speed: 9, who, weapon: a.weapon, mode: a.mode, ammo: a.ammo, trail: 0 });
    for (let i = 0; i < 16; i++) this.game.particles.add(smoke(mad(who.muzzle, d, -1.2), add(mul(d, -rand(2, 7)), mul(ball(), 1.2)), rand(0.1, 0.2), { drag: 4, life: rand(0.7, 1.5), color: grey(0.6), heat: i < 6 ? 0.9 : 0, cool: 0.25 }));
  }

  /* ---- throwing and hitting ---- */

  #hurl(who, a) {
    const { target, info, weapon, mode } = a, body = target.body;
    const result = body ? rollAttack(this.random, info.chance, who.sheet, info.place) : "hit";
    let goal = body ? [...body.pos] : [...target.point];
    const missed = result === "miss" || result === "fumble";
    if (missed) { const r = rand(1, 2.5), t = rand(0, 6.28); goal = [goal[0] + Math.cos(t) * r, goal[1] + Math.sin(t) * r, goal[2]]; goal[2] = this.game.world.floor(...goal); }
    if (result === "fumble") this.#fumble(who);
    if (missed) body?.dodge();
    if (explosive(weapon, mode)) {
      if (missed) this.game.log(this.#says(who, "miss", "misses", body));
      this.grenades.push({ ...this.lob(who, goal), who, weapon, mode, spin: rand(0, 6) });
    } else this.thrown.push({ a: [...who.hand], b: missed ? goal : (info.seen[0] ?? goal), age: 0, life: 0.12 + info.distance / 15, who, action: a, result, model: weapon.model });
    who.bag.remove(a.entry, 1);   // last, as the throw was worked out for what is in the hand
    if (!who.bag.held) who.modeIndex = 0;
  }

  #blow(who, a) {
    if (a.weapon.capacity) a.entry.loaded--;
    const body = a.target.body, { info, weapon, mode } = a;
    const gone = !body || apart(who.pos, body.pos) > reach(who.sheet, mode) + 0.5;
    const result = gone ? "miss" : rollAttack(this.random, info.chance, who.sheet, info.place);
    if (result === "hit" || result === "critical") {
      const from = who.eye, p = info.seen[0] ?? add(body.pos, [0, 0, 1]);
      this.#chips(p, norm(sub(from, p)), 9, body.colors.skin);
      this.#heard(a, p, "f");
      this.shake = Math.min(1, this.shake + 0.12);
      this.#wound(who, body, weapon, mode, result === "critical" ? rollCritical(this.random, who.sheet) : null, info.place, a, p, norm(sub(p, from)));
    } else {
      if (!gone) body.dodge();
      if (result === "fumble") this.#fumble(who);
    }
    this.#tell(who, a);
  }

  // One hit on a body, at a point and going some way: roll the damage and what a critical breaks
  #wound(who, body, weapon, mode, crit, place, a, at, way) {
    const amount = rollDamage(this.random, who.sheet, weapon, mode, body.guard(weapon.type), crit, a.ammo), close = isMelee(mode);
    let down = false;
    if (crit?.effect) {
      if (place === "Eyes") body.hurts.add("eyes");
      else if (place?.endsWith("Arm")) body.hurts.add("arm");
      else if (place?.endsWith("Leg")) { body.hurts.add("leg"); down = true; } else down = true;
    }
    const force = close ? (weapon.perk === "knockback" ? 5 : amount > 10 ? 2 : 0) : 0;
    const standing = body.fall < 0.3, killed = body.hurt(amount, who.pos, { force, down });
    this.#mist(at, way, amount);
    this.#spurt(at, way, amount);
    this.#cry(who, body, killed, standing, who.pos, { type: weapon.type, model: weapon.model, kind: mode.kind, amount: amount + (a.tally.get(body)?.damage ?? 0), critical: !!crit });
    const t = a.tally.get(body) ?? { damage: 0, rounds: 0, crit: false, killed: false, down: false };
    a.tally.set(body, { damage: t.damage + amount, rounds: t.rounds + 1, crit: t.crit || !!crit, killed: t.killed || killed, down: t.down || down });
    this.game.battle.wounded(who, body);
  }

  // What is heard of someone hit, and how they go if it kills them
  #cry(who, body, killed, standing, from, how) {
    if (killed) {
      if (how.critical) this.#ketchup(body, from, how.amount);
      const kind = standing || ["explosion", "plasma", "electrical"].includes(how.type) ? deathFor({ ...how, bloody: who.sheet.has("Bloody Mess") }, this.random) : null;
      if (kind && !how.critical) this.#ketchup(body, from, how.amount);
      if (kind) { body.death = new Death(body, kind, from); body.push = kind === "blast" ? [0, 0] : body.push.map(v => v * 0.3); body.spin = kind === "burn" ? 0 : angleTo(body.yaw, Math.atan2(from[1] - body.pos[1], from[0] - body.pos[0])); }
      this.game.sounds?.voice(DEATH_SOUND[kind ?? (body.fallBack ? "back" : "front")], body);
    } else if (how.amount > 0 && body.up) this.game.sounds?.voice("ao", body);
  }

  /* ---- blood ---- */

  // A puff of blood where a blow lands, as big as the hit points it cost
  #mist(p, way, amount) {
    if (amount <= 0) return;
    const r = clamp(amount * MIST, 0.11, 0.75), n = Math.round(clamp(8 + amount * 0.3, 8, 36));
    for (let i = 0; i < n; i++) {
      const v = ball();
      this.game.particles.add({ look: "puff", thick: Math.min(0.34, rand(2, 4) / n), drift: rand(0.6, 1.3), pos: mad(p, v, r * 0.3), vel: add(mul(way, r * rand(0.5, 4)), mul(v, r * 2)), size: r * rand(0.35, 0.75), grow: 1.7, drag: 3.2, gravity: 0.04, life: rand(1.3, 2.6) + r * 0.6, color: mul(BLOOD, rand(0.55, 0.9)) });
    }
  }

  // Drops torn out by it, that go on the way it went and mark what they come down on
  #spurt(p, way, amount) {
    if (amount <= 0) return;
    const n = Math.round(clamp(amount * 0.7, 4, 34));
    for (let i = 0; i < n; i++) this.game.particles.add(gore(mad(p, ball(), 0.05), add(mul(way, rand(0.5, 2.5 + amount * 0.09)), mad([0, 0, rand(0, 1.8)], ball(), 1.1)), { splat: i % 2 === 0 }));
    if (amount > 9) for (let i = 0; i < Math.min(6, amount / 9); i++) this.#splash(p, norm(add(way, mul(ball(), 0.45))), 2.2, 0.55);
  }

  // A messy end: a cloud, a fountain that falls as drops, and the walls behind painted
  #ketchup(body, from, amount) {
    const mid = add(body.pos, [0, 0, body.fall > 0.5 ? 0.25 : 1.15]), away = norm([mid[0] - from[0], mid[1] - from[1] + 1e-6, 0.12]);
    this.#mist(mid, away, Math.max(65, amount * 1.6));
    this.#mist(add(mid, [0, 0, 0.3]), [0, 0, 1], 40);
    this.shake = Math.min(1, this.shake + 0.25);
    for (let i = 0; i < 26; i++) {   // sheets of it, that tear apart in the air
      const v = ball(), up = i % 3 === 0;
      this.game.particles.add({ look: "gout", delay: up ? Math.floor(rand(0, 5)) * 0.13 : rand(0, 0.12), pos: mad(mid, v, 0.1), vel: up ? [v[0], v[1], rand(3, 6)] : add(mul(away, rand(1, 6.5)), [v[0] * 2, v[1] * 2, rand(0.3, 3)]), size: rand(0.06, 0.15), grow: 0.9, gravity: 9.8, drag: 0.4, life: rand(0.5, 0.95), color: mul(BLOOD, rand(0.75, 1.05)), splat: true });
    }
    for (let i = 0; i < 230; i++) {
      const v = ball(), up = i % 3 === 0;   // most of it goes on the way the blow went, the rest straight up in spurts
      this.game.particles.add(gore(mad(mid, v, 0.12), up ? [v[0] * 1.3, v[1] * 1.3, rand(4, 7.5)] : add(mul(away, rand(1, 8)), [v[0] * 2.6, v[1] * 2.6, v[2] * 2 + rand(0.5, 3.5)]), { delay: up ? Math.floor(rand(0, 5)) * 0.13 : rand(0, 0.14), size: rand(0.005, 0.02), life: rand(1.2, 2.2), splat: true }));
    }
    for (let i = 0; i < 9; i++) this.stain([mid[0] + away[0] * i * 0.33 + rand(-0.3, 0.3) * i * 0.5, mid[1] + away[1] * i * 0.33 + rand(-0.3, 0.3) * i * 0.5, body.pos[2]], rand(0.16, 0.5), BLOOD, rand(0.05, 0.25), { shape: i % 3 ? "splat" : "pool", way: away });
    for (let i = 0; i < 34; i++) this.#splash(mid, norm(add(mul(away, i % 4 ? 1 : 0), ball())));
  }

  // Blood flying from a point one way, onto the first wall within reach
  #splash(o, way, reach = 4.5, size = 1) {
    const hit = this.game.world.raycast(o, way, reach);
    if (hit?.t) this.#paint(o, way, hit, rand(0.06, 0.32) * size * (1.25 - hit.t / reach), hit.t / 9);
  }

  /** Does a drop hit a wall on its next step? Then it leaves a mark there. */
  strike(p, step) {
    const hit = this.game.world.raycast(p.pos, step, 1);
    if (hit?.t && Math.random() < 0.5) this.#paint(p.pos, step, hit, p.size * rand(1.6, 3.6), 0);
    return !!hit;
  }

  // A mark of some size on the wall a ray hit. wait: seconds until it shows
  #paint(o, way, hit, size, wait) {
    const { world } = this.game;
    if (hit.axis === 2) return;
    const { axis, box } = hit, out = [0, 0, 0], p = mad(o, way, hit.t);
    out[axis] = -Math.sign(way[axis]);
    const along = [-out[1], out[0], 0], flat = q => { const h = world.raycast(mad(q, out, 0.05), mul(out, -0.1), 1); return h && h.axis === axis && Math.abs(h.t - 0.5) < 0.02; };
    for (let r = size; r > 0.014; r *= 0.7) {   // no bigger than the wall it is on
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => flat(add(mad(p, along, a * r * 1.1), [0, 0, b * r * 1.1])))) continue;
      this.splashes.push({ pos: p, out, along, r, seed: rand(0, 999), dry: 0, age: 0, wait, run: clamp(r > 0.05 ? r * rand(2, 7) : 0, 0, Math.max(0, p[2] - box.z0 - r * 1.3)), kind: wallKind(box), color: mul(BLOOD, rand(0.85, 1.15)) });
      if (this.splashes.length > 500) this.splashes.shift();
      return;
    }
  }

  /** A drop that has come down. */
  drop(p) {   // the flatter it came in, the longer the mark
    const [x, y, z] = p.vel, fast = Math.hypot(x, y), long = clamp(0.8 + 0.5 * fast / (Math.abs(z) + 0.5), 1, 3), r = p.size * (p.look === "gout" ? rand(0.9, 1.8) : rand(2, 5)), k = fast > 0.01 ? r / fast : 0;
    this.spatter.push({ pos: [...p.pos], a: k ? [x * k * long, y * k * long] : [r, 0], b: k ? [-y * k, x * k] : [0, r], color: p.color, shape: r > 0.075 ? "splat" : "drop", seed: rand(0, 999), dry: 0 });
    if (this.spatter.length > 1400) this.spatter.shift();
  }

  /** Something spilled on the ground that spreads for `time` seconds. way: which way it was thrown, if any, dry: 0 to 1. */
  stain(pos, r, color, time, { shape = "pool", way = null, dry = 0 } = {}) {
    this.stains.push({ pos: [pos[0], pos[1], this.game.world.floor(...pos)], r, color, time, age: 0, turn: way ? Math.atan2(way[1], way[0]) + rand(-0.4, 0.4) : rand(0, 6), long: way ? rand(1, 1.7) : 1, life: Infinity, shape, seed: rand(0, 999), dry });
    if (this.stains.length > 160) this.stains.shift();
  }

  /** Blood dries within an hour of the game's clock, however it passes: by itself, by resting or by the Dev override. Setting the clock back changes nothing. */
  dry(clock) {
    const passed = Math.max(0, clock - (this.#clock ?? clock)) / DRIES;
    this.#clock = clock;
    if (passed) for (const list of [this.stains, this.spatter, this.splashes]) for (const s of list) s.dry = Math.min(1, s.dry + passed);
  }

  #fumble(who) {
    this.game.log(who === this.#me ? "You slip up and lose your remaining action points." : who.name + " slips up.");
    who.ap = 0;
  }

  /* ---- messages ---- */

  // Who is "you": the player's main character, whoever is being controlled
  get #me() { return this.game.leader ?? this.game.player; }

  #says(who, you, they, body) {
    const me = this.#me;
    return (who === me ? "You " + you : who.name + " " + they) + (body ? " " + (body === me ? "you" : body.name) : "") + ".";
  }

  #tell(who, a) {
    const me = this.#me;
    if (!a.tally.size) this.game.log(this.#says(who, "miss", "misses", a.target.body));
    for (const [body, t] of a.tally) this.#report(who, body, t);
    if (a.tally.size && a.target.body && !a.tally.has(a.target.body) && who === me) this.game.log("That was meant for " + a.target.body.name + ".");
  }

  #report(who, body, t) {
    const me = this.#me, name = body === me ? "you" : body.name;
    let s = (who === me ? "You" : who.name) + (t.crit ? (who === me ? " critically hit " : " critically hits ") : who === me ? " hit " : " hits ") + name;
    if (t.rounds > 1) s += ` ${t.rounds} times`;
    s += ` for ${t.damage} hit point${t.damage === 1 ? "" : "s"}`;
    if (t.killed) s += body === me ? ". You are dead" : ", and " + name + " is killed";
    else if (t.down) s += body === me ? " and you go down" : " and " + name + " goes down";
    this.game.log(s + ".");
  }

  #chips(p, back, n, color) {
    for (let i = 0; i < n; i++) this.game.particles.add({ pos: [...p], vel: add(mul(back, rand(0.5, 2.5)), add(mul(ball(), 1.4), [0, 0, 1])), size: rand(0.025, 0.06), gravity: 9.8, bounce: 0.3, life: rand(0.4, 0.9), color });
  }

  /* ---- grenades ---- */

  /** Launch state for a throw landing on a ground point. */
  lob(who, point) {
    const from = add(who.pos, [0, 0, lerp(1.75, 0.5, clamp(who.stance / 2, 0, 1))]), to = this.game.world.floor(...point) + GRENADE_R;
    const range = reach(who.sheet, who.mode), full = dist2d(from, point), far = Math.min(full, range), k = full > 1e-6 ? far / full : 0;
    const flat = 0.75 + far * 0.043, dx = (point[0] - from[0]) * k, dy = (point[1] - from[1]) * k;
    const launch = time => ({ pos: from, vel: [dx / time, dy / time, (to - from[2] + G * time * time / 2) / time], fuse: Math.max(1.9, time + 0.5) });
    // Throw higher when a wall is in the way of the flat throw; if nothing clears it, throw flat and let it bounce
    for (let time = flat; time < flat + 1.1; time += 0.1) if (this.#clears(launch(time), time)) return launch(time);
    return launch(flat);
  }

  #clears({ pos, vel }, time) {
    const at = t => [pos[0] + vel[0] * t, pos[1] + vel[1] * t, pos[2] + vel[2] * t - G * t * t / 2 - 0.04], n = 24;
    for (let i = 0; i < n; i++) if (!this.game.world.sees(at(time * i / n), at(time * (i + 1) / n))) return false;
    return true;
  }

  /** Where a throw would go, bounces and all. */
  preview(who, point) {
    const g = this.lob(who, point), dots = [];
    for (let i = 0; g.fuse > 0 && i < 600; i++) { if (i % 6 === 0) dots.push([...g.pos]); this.#fly(g, 1 / 120); }
    return { dots, end: g.pos };
  }

  #fly(g, dt) {
    g.fuse -= dt;
    g.vel[2] -= G * dt;
    const step = mul(g.vel, dt), hit = this.game.world.raycast(g.pos, step, 1);
    if (hit) {
      g.pos = mad(g.pos, step, Math.max(0, hit.t - 0.02));
      g.vel[hit.axis] *= -0.38;
      g.vel = mul(g.vel, 0.8);
    } else g.pos = add(g.pos, step);
    const low = this.game.world.floor(...g.pos) + GRENADE_R;
    if (g.pos[2] < low) {
      g.pos[2] = low;
      g.vel[2] = Math.abs(g.vel[2]) > 0.9 ? -g.vel[2] * 0.25 : 0;
      const f = g.vel[2] ? 0.3 : Math.exp(-6 * dt);
      g.vel[0] *= f; g.vel[1] *= f;
    }
  }

  /* ---- explosions ---- */

  /** A blast: {who, weapon, mode, ammo} say whose it is and how much it hurts. */
  explode(p, radius, power, { who, weapon, mode, ammo = null }) {
    this.game.sounds?.hit(weapon, mode, p);
    const ground = this.game.world.floor(...p);
    p = [p[0], p[1], Math.max(p[2], ground + 0.15)];
    const low = p[2] < ground + 1, fire = fireOf(weapon.type);
    this.flashes.push({ pos: [p[0], p[1], p[2] + 0.6], power: 3.2 * power, age: 0, life: 0.55 });
    this.shocks.push({ pos: [...p], power, age: 0, life: 0.4 });
    this.shake = Math.min(1, this.shake + 0.6 * power);
    if (low && fire !== "electrical") this.scorches.push({ pos: [p[0], p[1], ground], r: radius * 0.62, turn: rand(0, 6), seed: rand(0, 999), age: 0 });
    if (this.scorches.length > 40) this.scorches.shift();
    blast(this.game.particles, p, ground, power, weapon.type, low);
    // Anyone the blast can see is hurt and thrown back; walls shield whatever they cover
    const tally = new Map();
    for (const b of this.game.everyone) {
      const d = apart(p, b.pos, 1.2);
      if (d > radius) continue;
      const spots = b.spots, open = spots.filter(s => this.game.world.sees([p[0], p[1], p[2] + 0.1], s)).length / spots.length;
      if (!open) continue;
      const wasDead = b.dead, amount = Math.round(rollDamage(this.random, who.sheet, weapon, mode, b.guard(weapon.type), null, ammo) * lerp(0.4, 1, open));
      const down = weapon.type === "explosion" && open > 0.4 && amount > 0;
      const standing = b.fall < 0.3, killed = b.hurt(amount, p, { force: weapon.type === "emp" ? 0 : lerp(8, 3, d / radius) * open, down });
      if (weapon.type !== "emp") this.#mist(add(b.pos, [0, 0, b.fall > 0.5 ? 0.2 : 1.1]), norm([b.pos[0] - p[0], b.pos[1] - p[1] + 1e-6, 0.3]), wasDead ? amount / 3 : amount);
      if (!wasDead) this.#cry(who, b, killed, standing, p, { type: weapon.type, model: weapon.model, kind: mode.kind, amount, blast: weapon.type === "explosion" });
      if (!wasDead) { tally.set(b, { damage: amount, rounds: 1, killed, down: down && !killed }); this.game.battle.wounded(who, b); }
    }
    for (const [b, t] of tally) this.#report(who, b, t);
  }

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 1.8);
    for (const c of this.game.everyone) { if (c.action) this.#act(c, dt); c.death?.update(dt, this.game); }
    for (const s of this.stains) s.age += dt;
    for (const s of this.splashes) s.age += dt;
    for (const s of this.scorches) s.age += dt;
    const age = list => list.filter(o => (o.age += dt) < (o.life ?? 0.09));
    this.tracers = age(this.tracers);
    this.flashes = age(this.flashes);
    this.shocks = age(this.shocks);
    this.rockets = this.rockets.filter(r => {
      r.speed = Math.min(30, r.speed + 45 * dt);
      const step = Math.min(r.speed * dt, r.left), hit = this.trace(r.pos, r.dir, step, [r.who]);
      r.pos = mad(r.pos, r.dir, hit ? Math.max(0, hit.t - 0.08) : step);
      r.left -= step;
      for (r.trail += step; r.trail > 0.22; r.trail -= 0.22) this.game.particles.add(smoke(mad(r.pos, r.dir, -r.trail - 0.35), mul(ball(), 0.4), rand(0.09, 0.15), { life: rand(0.8, 1.8), color: grey(0.6), heat: 1.1, cool: 0.15, thick: 0.5 }));
      if (!hit && r.left > 1e-3) return true;
      this.explode(r.pos, 3.5, 1.15, r);
      return false;
    });
    this.grenades = this.grenades.filter(g => {
      for (let t = dt; t > 1e-6; t -= 1 / 120) this.#fly(g, Math.min(t, 1 / 120));
      g.spin += len(g.vel) * dt * 3;
      if (g.fuse > 0) return true;
      this.explode(g.pos, 2.5, 0.95, g);
      return false;
    });
    this.thrown = this.thrown.filter(t => {
      if ((t.age += dt) < t.life) return true;
      const { action: a, result, who } = t, body = a.target.body;
      if (result === "hit" || result === "critical") {
        this.#chips(t.b, norm(sub(t.a, t.b)), 7, body.colors.skin);
        this.#heard(a, t.b, "f");
        this.#wound(who, body, a.weapon, a.mode, result === "critical" ? rollCritical(this.random, who.sheet) : null, a.info.place, a, t.b, norm(sub(t.b, t.a)));
      }
      this.game.drop?.(a.weapon, t.b);
      this.#tell(who, a);
      return false;
    });
  }

  /** The rings of blasts, for the renderer. */
  get rings() { return this.shocks.filter(s => !this.game.hides?.(s.pos)).map(ring); }

  /** decals: the batch for marks on the ground, blood: that for blood on walls, sprites: that for lights. */
  draw(batch, decals, blood, sprites) {
    for (const t of this.tracers) stick(batch, t.a, t.b, t.width * (1 - t.age / t.life) + 0.004, t.color);
    for (const t of this.thrown) {
      const k = t.age / t.life, s = t.age * 14, p = [0, 1, 2].map(i => lerp(t.a[i], t.b[i], k)), f = norm([t.b[0] - t.a[0], t.b[1] - t.a[1], 0]), side = cross([0, 0, 1], f);
      p[2] += Math.sin(k * Math.PI) * t.life * 0.8;
      const straight = t.model === "spear", x = straight ? f : [f[0] * Math.cos(s), f[1] * Math.cos(s), Math.sin(s)];
      drawWeapon(batch, t.model, p, x, side, cross(x, side));
    }
    for (const r of this.rockets) {
      const f = r.dir, s = norm(cross(f, [0, 0, 1])), u = cross(s, f);
      batch.add("limb", mul(s, 0.11), mul(u, 0.11), mul(f, 0.42), mad(r.pos, f, -0.42), grey(0.35));
      batch.add("cube", mul(s, 0.26), mul(u, 0.02), mul(f, 0.1), mad(r.pos, f, -0.42), grey(0.6));
      batch.add("cube", mul(s, 0.02), mul(u, 0.26), mul(f, 0.1), mad(r.pos, f, -0.42), grey(0.6));
      batch.add("sphere", [0.14, 0, 0], [0, 0.14, 0], [0, 0, 0.14], mad(r.pos, f, -0.5), [1, 0.97, 0.85], KIND.glow);
      sprites.add({ look: "glow", pos: mad(r.pos, f, -0.55), size: rand(0.5, 0.65), color: [1, 0.6, 0.25] });
    }
    for (const g of this.grenades) {
      const c = Math.cos(g.spin) * 0.1, n = Math.sin(g.spin) * 0.1;
      batch.add("cube", [c, 0, n], [0, 0.1, 0], [-n, 0, c], [g.pos[0] + n / 2, g.pos[1], g.pos[2] - c / 2], g.fuse < 0.5 && g.fuse * 12 % 1 > 0.5 ? [1, 1, 1] : grey(0.22), KIND.solid);
    }
    const hidden = s => this.game.hides?.(s.pos);
    for (const s of this.scorches) if (!hidden(s)) {
      const c = Math.cos(s.turn) * s.r, n = Math.sin(s.turn) * s.r;
      decals.object = s.seed; decals.group = Math.max(0, 1 - s.age / 7) ** 1.5;   // it glows for a while
      mark(decals, s.pos[0], s.pos[1], s.pos[2], [c, n], [-n, c], SOOT, -0.88);
    }
    decals.group = 0;
    const spilled = (s, a, b) => { decals.object = bloodCode(s.shape, s.seed, s.dry); mark(decals, s.pos[0], s.pos[1], s.pos[2], a, b, s.color); };
    for (const s of this.stains) if (!hidden(s)) {
      const r = s.r * 1.3 * (0.25 + 0.75 * Math.min(1, s.age / s.time) ** 0.6), c = Math.cos(s.turn) * r, n = Math.sin(s.turn) * r;
      spilled(s, [c * s.long, n * s.long], [-n, c]);
    }
    for (const s of this.spatter) if (!hidden(s)) spilled(s, s.a, s.b);
    for (const s of this.splashes) {
      const t = s.age - s.wait;
      if (t < 0 || hidden(s)) continue;
      const wide = s.r * 2.6 * Math.min(1, 0.4 + t * 8), high = wide + s.run * (1 - Math.exp(-t * 0.35));   // it trickles down, slower and slower
      blood.object = bloodCode("wall", s.seed, s.dry);
      blood.add("quad", mul(s.along, wide), [0, 0, high], mul(s.out, 0.01), mad([s.pos[0], s.pos[1], s.pos[2] + (wide - high) / 2], s.out, 0.006), s.color, s.kind);
    }
  }
}

/** A drop of blood in the air. */
export const gore = (pos, vel, more = {}) => ({ look: "drop", pos, vel, size: rand(0.005, 0.016), gravity: 9.8, drag: 0.2, life: rand(0.8, 1.6), color: mul(BLOOD, rand(0.75, 1.15)), ...more });

/** A thin glowing bar from a to b. */
export function stick(batch, a, b, width, color, kind = KIND.glow) {
  const d = sub(b, a), f = norm(d), s = norm(cross(f, Math.abs(f[2]) > 0.99 ? [1, 0, 0] : [0, 0, 1])), u = cross(s, f);
  batch.add("cube", mul(s, width), mul(u, width), d, a, color, kind);
}
