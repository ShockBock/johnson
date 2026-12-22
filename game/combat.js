import { add, sub, mul, mad, norm, len, cross, lerp, clamp, dist2d } from "../engine/math.js";
import { KIND } from "../engine/renderer.js";

const G = 9.81, GRENADE_R = 0.06;
const grey = v => [v, v, v];
const rand = (a, b) => a + Math.random() * (b - a);
const ball = () => { for (;;) { const v = [rand(-1, 1), rand(-1, 1), rand(-1, 1)]; if (len(v) < 1) return v; } };

/** Bullets, rockets, grenades and what they do to things. */
export class Combat {
  rockets = []; grenades = []; tracers = []; flashes = []; scorches = [];
  shake = 0;

  constructor(game) { this.game = game; }

  /** Nearest thing on a ray from o along d (t in units of d): {t, point, body?, box?, axis?} or null. */
  trace(o, d, tMax, ignore) {
    const wall = this.game.world.raycast(o, d, tMax);
    let best = wall && { t: wall.t, box: wall.box, axis: wall.axis, point: mad(o, d, wall.t) };
    for (const b of this.game.everyone) {
      if (b === ignore) continue;
      const hit = b.raycast(o, d, best ? best.t : tMax);
      if (hit) best = { ...hit, body: b };
    }
    if (d[2] < 0) { const t = -o[2] / d[2]; if (t < (best ? best.t : tMax)) best = { t, point: mad(o, d, t), axis: 2 }; }
    return best;
  }

  /** Direction from a character's eye line to the point aimed at. Aiming at the ground shoots level, over low walls. */
  line(who, target) {
    const eye = who.eye;
    return norm([target.point[0] - eye[0], target.point[1] - eye[1], target.body ? target.point[2] - eye[2] : 0]);
  }

  fire(who, target) {
    const w = who.weapon, eye = who.eye, steady = lerp(1, who.stance > 1 ? 0.35 : 0.6, Math.min(1, who.stance));
    let d = this.line(who, target);
    who.cooldown = w.cooldown;
    who.kick = w.kick;
    if (w.mode === "rocket") {
      // Straight at the ground if nothing is in the way, otherwise level, bursting over the point
      const ground = [target.point[0], target.point[1], target.body ? target.point[2] : 0.05];
      const reach = dist2d(eye, ground), low = sub(ground, eye);
      let fuse = target.body ? 90 : reach;
      if (!target.body && !this.game.world.raycast(eye, low, 0.98)) { d = norm(low); fuse = len(low) + 0.5; }
      const side = norm(cross(d, [0, 0, 1]));
      d = norm(mad(d, side, rand(-1, 1) * w.spread * steady));
      this.rockets.push({ pos: eye, dir: d, left: fuse, speed: 9, who, trail: 0, drawn: [...who.muzzle] });
      for (let i = 0; i < 16; i++) this.game.particles.add({ pos: mad(who.muzzle, d, -1.2), vel: add(mul(d, -rand(2, 7)), mul(ball(), 1.2)), size: rand(0.08, 0.2), grow: 1.5, drag: 4, life: rand(0.4, 0.9), color: grey(0.75), fade: grey(0.45) });
      return;
    }
    const side = norm(cross(d, [0, 0, 1])), up = cross(side, d), a = rand(0, 6.28), r = Math.sqrt(Math.random()) * w.spread * steady;
    d = norm(mad(mad(d, side, Math.cos(a) * r), up, Math.sin(a) * r));
    const hit = this.trace(eye, d, 90, who), end = hit ? hit.point : mad(eye, d, 90);
    if (!hit || hit.t > 0.75) this.tracers.push({ a: [...who.muzzle], b: end, age: 0 });
    this.flashes.push({ pos: [...who.muzzle], power: 0.7, age: 0, life: 0.05 });
    this.game.particles.add({ pos: [...who.muzzle], vel: mul(d, 1.5), size: 0.11, life: 0.05, color: [1, 0.98, 0.9], glow: 1 });
    this.game.particles.add({ pos: add(who.hand, [0, 0, 0.05]), vel: add(mul(side, rand(1.2, 2)), [0, 0, rand(1.5, 2.4)]), size: 0.028, gravity: 9.8, bounce: 0.35, life: 1.6, color: grey(0.78) });
    if (!hit) return;
    this.#chips(hit.point, mul(d, -1), hit.body ? 7 : 5, hit.body ? hit.body.colors.skin : grey(0.62));
    if (hit.body) hit.body.hurt(w.damage, eye);
  }

  #chips(p, back, n, color) {
    for (let i = 0; i < n; i++) this.game.particles.add({ pos: [...p], vel: add(mul(back, rand(0.5, 2.5)), add(mul(ball(), 1.4), [0, 0, 1])), size: rand(0.025, 0.06), gravity: 9.8, bounce: 0.3, life: rand(0.4, 0.9), color });
  }

  /* ---- grenades ---- */

  /** Launch state for a throw landing on a ground point. */
  lob(who, point) {
    const from = [who.pos[0], who.pos[1], lerp(1.75, 0.5, clamp(who.stance / 2, 0, 1))];
    const range = who.weapon?.range ?? 22, full = dist2d(from, point), reach = Math.min(full, range), k = full > 1e-6 ? reach / full : 0;
    const flat = 0.75 + reach * 0.043, dx = (point[0] - from[0]) * k, dy = (point[1] - from[1]) * k;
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

  throwGrenade(who, point) { this.grenades.push({ ...this.lob(who, point), who, spin: rand(0, 6) }); }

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

  explode(p, radius, power = 1) {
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
    // Anyone the blast can see is thrown back; walls shield whatever they cover
    for (const b of this.game.everyone) {
      const d = dist2d(p, b.pos);
      if (d > radius) continue;
      const open = b.spots.filter(s => this.game.world.sees([p[0], p[1], p[2] + 0.1], s)).length / 3;
      if (open) b.hurt(120 * open * (1 - d / radius) + 20, p, open > 0.4 || d < radius / 2 ? lerp(9, 3, d / radius) * open : 0);
    }
  }

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const age = list => list.filter(o => (o.age += dt) < (o.life ?? 0.09));
    this.tracers = age(this.tracers);
    this.flashes = age(this.flashes);
    this.rockets = this.rockets.filter(r => {
      r.speed = Math.min(30, r.speed + 45 * dt);
      const step = Math.min(r.speed * dt, r.left), hit = this.trace(r.pos, r.dir, step, r.who);
      r.pos = mad(r.pos, r.dir, hit ? Math.max(0, hit.t - 0.08) : step);
      r.left -= step;
      r.drawn = r.pos;
      for (r.trail += step; r.trail > 0.22; r.trail -= 0.22) this.game.particles.add({ pos: mad(r.pos, r.dir, -r.trail - 0.35), vel: mul(ball(), 0.5), size: rand(0.08, 0.15), grow: 1.8, drag: 2, life: rand(0.5, 1), color: grey(0.8), fade: grey(0.5) });
      if (!hit && r.left > 1e-3) return true;
      this.explode(r.pos, 3.8, 1.15);
      return false;
    });
    this.grenades = this.grenades.filter(g => {
      for (let t = dt; t > 1e-6; t -= 1 / 120) this.#fly(g, Math.min(t, 1 / 120));
      g.spin += len(g.vel) * dt * 3;
      if (g.fuse > 0) return true;
      this.explode(g.pos, 3.2, 0.95);
      return false;
    });
  }

  draw(batch) {
    for (const t of this.tracers) stick(batch, t.a, t.b, 0.018 * (1 - t.age / 0.09) + 0.004, [1, 0.99, 0.9]);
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
