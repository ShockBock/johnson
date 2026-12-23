import { add, sub, mul, mad, norm, len, cross, lerp, clamp, dist2d } from "../engine/math.js";
import { KIND } from "../engine/renderer.js";
import { MODELS, explosive, drawWeapon } from "./weapons.js";
import { STRIKE_AT, strikeFor } from "./rig.js";
import { isMelee, reach, canAim, apCost, toHit, rollAttack, rollCritical, rollDamage } from "./rules.js";

const G = 9.81, GRENADE_R = 0.06;
const grey = v => [v, v, v];
const rand = (a, b) => a + Math.random() * (b - a);
const ball = () => { for (;;) { const v = [rand(-1, 1), rand(-1, 1), rand(-1, 1)]; if (len(v) < 1) return v; } };
const BEAM = { normal: [1, 0.99, 0.9], laser: [1, 0.25, 0.2], plasma: [0.35, 1, 0.45], electrical: [0.55, 0.8, 1], fire: [1, 0.6, 0.2] };

/** Attacks and what they do: chances, bullets, blows, rockets, grenades and blasts. */
export class Combat {
  rockets = []; grenades = []; thrown = []; tracers = []; flashes = []; scorches = [];
  shake = 0;
  random = Math.random;

  constructor(game) { this.game = game; }

  /** Is anything still in the air? */
  get flying() { return this.rockets.length + this.grenades.length + this.thrown.length > 0; }

  /** Nearest thing on a ray from o along d (t in units of d): {t, point, body?, box?, axis?} or null. skip: bodies to pass through. */
  trace(o, d, tMax, skip = []) {
    const wall = this.game.world.raycast(o, d, tMax);
    let best = wall && { t: wall.t, box: wall.box, axis: wall.axis, point: mad(o, d, wall.t) };
    for (const b of this.game.everyone) {
      if (skip.includes(b)) continue;
      const hit = b.raycast(o, d, best ? best.t : tMax);
      if (hit) best = { ...hit, body: b };
    }
    if (d[2] < 0) { const t = -o[2] / d[2]; if (t < (best ? best.t : tMax)) best = { t, point: mad(o, d, t), axis: 2 }; }
    return best;
  }

  /**
   * What an attack on a target ({body} or {point}) would be like. opts: {mode, aimed, place}, by default the character's own.
   * Returns {ok, reason: "ap" | "range" | "blocked" | "target", chance, ap, distance, seen: points of the target in view}.
   */
  judge(who, target, opts = {}) {
    const weapon = who.weapon, mode = opts.mode ?? who.mode, aimed = opts.aimed ?? who.aimed, sheet = who.sheet;
    const body = target.body, at = body ? body.pos : target.point, distance = dist2d(who.pos, at), close = isMelee(mode);
    const info = { ok: false, reason: null, chance: 0, ap: apCost(sheet, mode, aimed && canAim(sheet, mode)), distance, seen: [], mode, place: opts.place };
    if (body ? body.dead || body === who : !explosive(weapon, mode)) return { ...info, reason: "target" };
    const eye = who.stance > 1.5 && close ? [who.pos[0], who.pos[1], 1.2] : who.eye;
    if (body) {
      const spots = body.spots;
      info.seen = spots.filter(p => this.game.world.sees(eye, p));
      if (!info.seen.length) return { ...info, reason: "blocked" };
      const crowd = close ? 0 : this.game.everyone.filter(b => b !== who && b !== body && !b.dead && this.#between(who.pos, at, b.pos)).length;
      info.chance = toHit({
        sheet, weapon, mode, distance, crowd, ac: body.ac, place: opts.place, exposed: info.seen.length / spots.length,
        stance: who.stance, targetStance: body.stance, targetDown: !body.up, blind: who.hurts.has("eyes"), armHurt: who.hurts.has("arm")
      });
    }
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
    const { mode } = info, weapon = who.weapon;
    if (target.body) this.game.battle.provoke(who, target.body);
    if (this.game.battle.active) who.ap -= info.ap;
    who.stop();
    const type = isMelee(mode) ? "melee" : mode.kind === "throw" ? "throw" : "shoot";
    if (type === "melee" && who.stanceGoal > 1) who.setStance(0);
    who.action = { type, target, info, weapon, mode, t: 0, wait: 0, shots: mode.kind === "burst" ? Math.max(1, weapon.rounds) : 1, fired: 0, next: 0, tally: new Map() };
  }

  #act(who, dt) {
    const a = who.action, body = a.target.body, at = body ? body.pos : a.target.point;
    if (!who.up) { who.action = null; return; }
    if (!a.begun) {   // turn to face it and raise the weapon
      const z = body ? (a.info.seen[0]?.[2] ?? 1) : who.eye[2];
      who.aimAt([at[0], at[1], a.type === "shoot" ? z : 1.1], 0.6);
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
      who.throwing = Math.min(1, a.t * 1.9);
      if (!a.heard) { a.heard = true; this.game.sounds?.attack(a.weapon, a.mode, who.pos); }
      if (who.throwing > 0.72 && !a.fired) { a.fired = 1; this.game.sounds?.fly(a.weapon, a.mode, who.pos); who.empty = true; this.#hurl(who, a); }
      if (who.throwing >= 1) { who.throwing = null; who.empty = false; this.#finish(who, a); }
    } else {
      who.strikeKind = strikeFor(MODELS[a.weapon.model].hold, a.mode.kind);
      who.strike = Math.min(1, a.t / (who.strikeKind === "heave" ? 0.85 : 0.65));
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
    const { weapon, mode, target, info } = a, eye = who.eye, body = target.body;
    who.kick = MODELS[weapon.model].kick ?? 0.05;
    if (weapon.model === "launcher") return this.#launch(who, a);
    const goal = info.seen[Math.floor(this.random() * info.seen.length)];
    let d = norm(sub(goal, eye)), result = null;
    const side = norm(cross(d, [0, 0, 1]));
    if (a.shots === 1) {
      result = rollAttack(this.random, info.chance, who.sheet, info.place);
      if (result === "miss" || result === "fumble") d = norm(mad(d, side, (this.random() < 0.5 ? -1 : 1) * rand(0.5, 1) / Math.max(1.2, info.distance)));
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
        const chance = hit.body === body ? info.chance : this.judge(who, { body: hit.body }, { mode, aimed: false }).chance;
        if (!hit.body.dead && 1 + Math.floor(this.random() * 100) <= chance) break;
      }
      passed.push(hit.body);
    }
    const end = hit ? hit.point : mad(eye, d, far);
    this.#shotEffects(who, weapon, mode, d, side, end, hit);
    if (hit) this.#heard(a, end, hit.body ? "f" : hit.box?.crate ? "w" : "s");
    if (hit?.body) {
      const crit = hit.body === body && result === "critical" ? rollCritical(this.random, who.sheet) : null;
      this.#wound(who, hit.body, weapon, mode, crit, hit.body === body ? info.place : null, a);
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
      for (let i = 0; i < 46; i++) P.add({ delay: i * 0.008, pos: [...who.muzzle], vel: add(mul(d, rand(7, 11)), mul(ball(), 1.3)), size: rand(0.07, 0.14), grow: 2.4, drag: 1.4, life: rand(0.35, 0.65), color: [1, 0.75, 0.3], fade: grey(0.35), glow: 0.6 });
      this.flashes.push({ pos: [...end], power: 1.2, age: 0, life: 0.5 });
      return;
    }
    const beam = weapon.type !== "normal";
    if (!hit || hit.t > 0.75) this.tracers.push({ a: [...who.muzzle], b: end, age: 0, color, width: beam ? 0.045 : 0.018, life: beam ? 0.18 : 0.09 });
    this.flashes.push({ pos: [...who.muzzle], power: 0.7, age: 0, life: 0.05 });
    P.add({ pos: [...who.muzzle], vel: mul(d, 1.5), size: 0.11, life: 0.05, color, glow: 1 });
    if (!beam) P.add({ pos: add(who.hand, [0, 0, 0.05]), vel: add(mul(side, rand(1.2, 2)), [0, 0, rand(1.5, 2.4)]), size: 0.028, gravity: 9.8, bounce: 0.35, life: 1.6, color: grey(0.78) });
    if (hit) this.#chips(hit.point, mul(d, -1), hit.body ? 7 : 5, hit.body ? hit.body.colors.skin : grey(0.62));
  }

  #launch(who, a) {
    const { target, info } = a, eye = who.eye, body = target.body;
    let goal = body ? info.seen[Math.floor(info.seen.length / 2)] : [target.point[0], target.point[1], 0.05], fuse = 90;
    if (body) {
      const result = rollAttack(this.random, info.chance, who.sheet);
      if (result === "fumble") this.#fumble(who);
      if (result === "miss" || result === "fumble") { this.game.log(this.#says(who, "miss", "misses", body)); goal = add(goal, [rand(-1.5, 1.5), rand(-1.5, 1.5), 0.4]); }
    } else if (this.game.world.raycast(eye, sub(goal, eye), 0.98)) goal[2] = eye[2];   // level, over low walls, to burst above the point
    this.game.sounds?.fly(a.weapon, a.mode, who.pos);
    const d = norm(sub(goal, eye));
    if (!body) fuse = len(sub(goal, eye));
    this.rockets.push({ pos: eye, dir: d, left: fuse, speed: 9, who, weapon: a.weapon, mode: a.mode, trail: 0 });
    for (let i = 0; i < 16; i++) this.game.particles.add({ pos: mad(who.muzzle, d, -1.2), vel: add(mul(d, -rand(2, 7)), mul(ball(), 1.2)), size: rand(0.08, 0.2), grow: 1.5, drag: 4, life: rand(0.4, 0.9), color: grey(0.75), fade: grey(0.45) });
  }

  /* ---- throwing and hitting ---- */

  #hurl(who, a) {
    const { target, info, weapon, mode } = a, body = target.body;
    const result = body ? rollAttack(this.random, info.chance, who.sheet, info.place) : "hit";
    let goal = body ? [...body.pos] : [...target.point];
    const missed = result === "miss" || result === "fumble";
    if (missed) { const r = rand(1, 2.5), t = rand(0, 6.28); goal = [goal[0] + Math.cos(t) * r, goal[1] + Math.sin(t) * r, 0]; }
    if (result === "fumble") this.#fumble(who);
    if (explosive(weapon, mode)) {
      if (missed) this.game.log(this.#says(who, "miss", "misses", body));
      this.grenades.push({ ...this.lob(who, goal), who, weapon, mode, spin: rand(0, 6) });
    } else this.thrown.push({ a: [...who.hand], b: missed ? goal : (info.seen[0] ?? goal), age: 0, life: 0.12 + info.distance / 15, who, action: a, result, model: weapon.model });
  }

  #blow(who, a) {
    const body = a.target.body, { info, weapon, mode } = a;
    const gone = !body || dist2d(who.pos, body.pos) > reach(who.sheet, mode) + 0.5;
    const result = gone ? "miss" : rollAttack(this.random, info.chance, who.sheet, info.place);
    if (result === "hit" || result === "critical") {
      const from = who.eye, p = info.seen[0] ?? [...body.pos.slice(0, 2), 1];
      this.#chips(p, norm(sub(from, p)), 9, body.colors.skin);
      this.#heard(a, p, "f");
      this.shake = Math.min(1, this.shake + 0.12);
      this.#wound(who, body, weapon, mode, result === "critical" ? rollCritical(this.random, who.sheet) : null, info.place, a);
    } else if (result === "fumble") this.#fumble(who);
    this.#tell(who, a);
  }

  // One hit on a body: roll the damage and what a critical breaks
  #wound(who, body, weapon, mode, crit, place, a) {
    const amount = rollDamage(this.random, who.sheet, weapon, mode, body.sheet, crit), close = isMelee(mode);
    let down = false;
    if (crit?.effect) {
      if (place === "Eyes") body.hurts.add("eyes");
      else if (place?.endsWith("Arm")) body.hurts.add("arm");
      else if (place?.endsWith("Leg")) { body.hurts.add("leg"); down = true; } else down = true;
    }
    const force = close ? (weapon.perk === "knockback" ? 5 : amount > 10 ? 2 : 0) : 0;
    const killed = body.hurt(amount, who.pos, { force, down });
    const t = a.tally.get(body) ?? { damage: 0, rounds: 0, crit: false, killed: false, down: false };
    a.tally.set(body, { damage: t.damage + amount, rounds: t.rounds + 1, crit: t.crit || !!crit, killed: t.killed || killed, down: t.down || down });
    this.game.battle.wounded(who, body);
  }

  #fumble(who) {
    this.game.log(who === this.game.player ? "You slip up and lose your remaining action points." : who.name + " slips up.");
    who.ap = 0;
  }

  /* ---- messages ---- */

  #says(who, you, they, body) {
    const me = this.game.player;
    return (who === me ? "You " + you : who.name + " " + they) + (body ? " " + (body === me ? "you" : body.name) : "") + ".";
  }

  #tell(who, a) {
    const me = this.game.player;
    if (!a.tally.size) this.game.log(this.#says(who, "miss", "misses", a.target.body));
    for (const [body, t] of a.tally) this.#report(who, body, t);
    if (a.tally.size && a.target.body && !a.tally.has(a.target.body) && who === me) this.game.log("That was meant for " + a.target.body.name + ".");
  }

  #report(who, body, t) {
    const me = this.game.player, name = body === me ? "you" : body.name;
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
    const from = [who.pos[0], who.pos[1], lerp(1.75, 0.5, clamp(who.stance / 2, 0, 1))];
    const range = reach(who.sheet, who.mode), full = dist2d(from, point), far = Math.min(full, range), k = full > 1e-6 ? far / full : 0;
    const flat = 0.75 + far * 0.043, dx = (point[0] - from[0]) * k, dy = (point[1] - from[1]) * k;
    const launch = time => ({ pos: from, vel: [dx / time, dy / time, (GRENADE_R - from[2] + G * time * time / 2) / time], fuse: Math.max(1.9, time + 0.5) });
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
    if (g.pos[2] < GRENADE_R) {
      g.pos[2] = GRENADE_R;
      g.vel[2] = Math.abs(g.vel[2]) > 0.9 ? -g.vel[2] * 0.25 : 0;
      const f = g.vel[2] ? 0.3 : Math.exp(-6 * dt);
      g.vel[0] *= f; g.vel[1] *= f;
    }
  }

  /* ---- explosions ---- */

  /** A blast: {who, weapon, mode} say whose it is and how much it hurts. */
  explode(p, radius, power, { who, weapon, mode }) {
    this.game.sounds?.hit(weapon, mode, p);
    const P = this.game.particles;
    p = [p[0], p[1], Math.max(p[2], 0.15)];
    this.flashes.push({ pos: [p[0], p[1], p[2] + 0.6], power: 2.6 * power, age: 0, life: 0.35 });
    this.shake = Math.min(1, this.shake + 0.6 * power);
    if (p[2] < 1) this.scorches.push({ pos: p, r: radius * 0.42, turn: rand(0, 6) });
    if (this.scorches.length > 40) this.scorches.shift();
    // fireball: bright cubes that cool to grey
    for (let i = 0; i < 46 * power; i++) { const v = ball(); P.add({ pos: mad(p, v, 0.25), vel: add(mul(v, 7 * power), [0, 0, 1.6]), size: rand(0.18, 0.5) * power, grow: 0.7, drag: 6, life: rand(0.3, 0.65), color: [1, 0.98, 0.92], fade: grey(0.35), glow: 0.35 }); }
    // smoke: slow, growing, rising
    for (let i = 0; i < 34 * power; i++) { const v = ball(); P.add({ delay: rand(0.04, 0.2), pos: add(mad(p, v, 0.7), [0, 0, 0.3]), vel: add(mul(v, 1.9), [0, 0, rand(0.5, 1.9)]), size: rand(0.22, 0.45), grow: 1.7, drag: 1.5, gravity: -0.35, life: rand(1.2, 2.6), color: grey(rand(0.3, 0.42)), fade: grey(0.58) }); }
    // dust ring along the ground
    for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283, v = rand(7, 10); P.add({ pos: [p[0], p[1], 0.12], vel: [Math.cos(a) * v, Math.sin(a) * v, rand(0, 0.5)], size: rand(0.12, 0.24), grow: 1.2, drag: 4.5, life: rand(0.5, 0.9), color: grey(0.72), fade: grey(0.55) }); }
    // debris
    for (let i = 0; i < 38 * power; i++) { const v = ball(); P.add({ pos: [...p], vel: [v[0] * 8, v[1] * 8, Math.abs(v[2]) * 9 + 2], size: rand(0.05, 0.15), gravity: 9.8, bounce: 0.4, life: rand(1.4, 3), color: grey(rand(0.4, 0.7)) }); }
    // Anyone the blast can see is hurt and thrown back; walls shield whatever they cover
    const tally = new Map();
    for (const b of this.game.everyone) {
      const d = dist2d(p, b.pos);
      if (d > radius) continue;
      const spots = b.spots, open = spots.filter(s => this.game.world.sees([p[0], p[1], p[2] + 0.1], s)).length / spots.length;
      if (!open) continue;
      const wasDead = b.dead, amount = Math.round(rollDamage(this.random, who.sheet, weapon, mode, b.sheet) * lerp(0.4, 1, open));
      const down = weapon.type === "explosion" && open > 0.4 && amount > 0;
      const killed = b.hurt(amount, p, { force: weapon.type === "emp" ? 0 : lerp(8, 3, d / radius) * open, down });
      if (!wasDead) { tally.set(b, { damage: amount, rounds: 1, killed, down: down && !killed }); this.game.battle.wounded(who, b); }
    }
    for (const [b, t] of tally) this.#report(who, b, t);
  }

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 1.8);
    for (const c of this.game.everyone) if (c.action) this.#act(c, dt);
    const age = list => list.filter(o => (o.age += dt) < (o.life ?? 0.09));
    this.tracers = age(this.tracers);
    this.flashes = age(this.flashes);
    this.rockets = this.rockets.filter(r => {
      r.speed = Math.min(30, r.speed + 45 * dt);
      const step = Math.min(r.speed * dt, r.left), hit = this.trace(r.pos, r.dir, step, [r.who]);
      r.pos = mad(r.pos, r.dir, hit ? Math.max(0, hit.t - 0.08) : step);
      r.left -= step;
      for (r.trail += step; r.trail > 0.22; r.trail -= 0.22) this.game.particles.add({ pos: mad(r.pos, r.dir, -r.trail - 0.35), vel: mul(ball(), 0.5), size: rand(0.08, 0.15), grow: 1.8, drag: 2, life: rand(0.5, 1), color: grey(0.8), fade: grey(0.5) });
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
        this.#wound(who, body, a.weapon, a.mode, result === "critical" ? rollCritical(this.random, who.sheet) : null, a.info.place, a);
      }
      this.#tell(who, a);
      return false;
    });
  }

  draw(batch) {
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
    }
    for (const g of this.grenades) {
      const c = Math.cos(g.spin) * 0.1, n = Math.sin(g.spin) * 0.1;
      batch.add("cube", [c, 0, n], [0, 0.1, 0], [-n, 0, c], [g.pos[0] + n / 2, g.pos[1], g.pos[2] - c / 2], g.fuse < 0.5 && g.fuse * 12 % 1 > 0.5 ? [1, 1, 1] : grey(0.22), KIND.solid);
    }
    for (const s of this.scorches) for (const [k, z, v] of [[1, 0.006, 0.4], [0.62, 0.01, 0.3]]) {
      const r = s.r * 2 * k, c = Math.cos(s.turn) * r, n = Math.sin(s.turn) * r;
      batch.add("tube", [c, n, 0], [-n, c, 0], [0, 0, z], [s.pos[0], s.pos[1], 0], grey(v));
    }
  }
}

/** A thin glowing bar from a to b. */
export function stick(batch, a, b, width, color, kind = KIND.glow) {
  const d = sub(b, a), f = norm(d), s = norm(cross(f, Math.abs(f[2]) > 0.99 ? [1, 0, 0] : [0, 0, 1])), u = cross(s, f);
  batch.add("cube", mul(s, width), mul(u, width), d, a, color, kind);
}
