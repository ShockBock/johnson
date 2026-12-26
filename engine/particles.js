import { KIND } from "./renderer.js";
import { clamp } from "./math.js";

/** Particles: fire, smoke, sparks and drops, and tumbling bits that grow, shrink, rise, fall and bounce off the floor. */
export class Particles {
  list = [];
  floor = () => 0;         // height of the ground at a point, given how high it is
  hides = null;            // asked whether a point is out of sight
  splat = null;            // called with a particle marked `splat` when it first comes down
  strike = null;           // asked whether a particle marked `splat` hits a wall on its next step, and ends there
  #time = 0;
  constructor(max = 5000) { this.max = max; }

  /** p: {pos, vel, size, life, grow, gravity, drag, bounce, color, fade: colour at the end, glow, delay, shape: [x, y, z] in place of a cube's,
   *  look: a sprite (see LOOKS in effects.js) in place of a cube, `size` being half its width, with thick: 0 to 1, fire, heat: how hot it starts, and cool: for how much
   *  of its life it stays hot, drift: how readily air currents carry it, 0 if not at all, splat, trail: {every: seconds, for: seconds, make(p): a particle to leave behind}} */
  add(p) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ age: -(p.delay ?? 0), grow: 0, gravity: 0, drag: 0, bounce: 0, spin: (Math.random() - 0.5) * 9, axis: Math.random() * 6.28, seed: Math.random() * 1000, base: p.pos[2], ...p });
  }

  /** Gentle air currents at a point: a light breeze that slowly turns, with eddies a metre or two across. */
  breeze([x, y, z]) {
    const t = this.#time, way = 0.7 + Math.sin(t * 0.11) * 1.1, force = 0.2 + 0.07 * Math.sin(t * 0.37);
    return [Math.cos(way) * force + 0.16 * Math.sin(y * 2.3 + z * 1.7 + t * 0.9), Math.sin(way) * force + 0.16 * Math.sin(x * 2.1 - z * 1.9 - t * 0.8), 0.05 + 0.09 * Math.sin(x * 1.8 + y * 1.6 + t * 1.1)];
  }

  update(dt) {
    let n = 0;
    const left = [];
    this.#time += dt;
    for (const p of this.list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      this.list[n++] = p;
      if (p.age < 0) continue;
      if (p.trail && p.age < (p.trail.for ?? Infinity) && (p.next = (p.next ?? 0) - dt) < 0) { p.next = p.trail.every; left.push(p.trail.make(p)); }
      const f = Math.exp(-p.drag * dt);
      p.vel[0] *= f; p.vel[1] *= f; p.vel[2] = p.vel[2] * f - p.gravity * dt;
      if (p.drift) { const air = this.breeze(p.pos); for (let a = 0; a < 3; a++) p.vel[a] += air[a] * p.drift * (1 - f); }   // slowing down, it goes with the air
      if (p.splat && this.strike?.(p, p.vel.map(v => v * dt))) { n--; continue; }
      const from = p.pos[2];
      for (let a = 0; a < 3; a++) p.pos[a] += p.vel[a] * dt;
      const ground = this.floor(p.pos[0], p.pos[1], from) + (p.look === "puff" ? p.size * 0.3 : p.look ? 0.01 : p.size / 2);
      if (p.pos[2] < ground) {
        p.pos[2] = ground;
        if (p.splat) { p.splat = false; this.splat?.(p); }
        if (p.look === "drop" || p.look === "gout") { n--; continue; }   // it is a mark now
        if (p.vel[2] < 0) { p.vel[2] *= -p.bounce; p.vel[0] *= 0.6; p.vel[1] *= 0.6; p.spin *= 0.5; }
      }
    }
    this.list.length = n;
    for (const p of left) this.add(p);
  }

  /** sprites: where those with a look go. */
  draw(batch, sprites) {
    for (const p of this.list) {
      if (p.age < 0 || this.hides?.([p.pos[0], p.pos[1], Math.min(p.pos[2], p.base)])) continue;   // smoke that rises past a ceiling still belongs to the floor it came from
      const t = p.age / p.life;
      if (p.look) {
        const long = { drop: 0.03, gout: 0.045, spark: 0.035 }[p.look], fast = Math.hypot(...p.vel), l = long && Math.min(long, 0.6 / (fast + 0.01));
        sprites.add({
          ...p, size: p.size * (1 + p.grow * t), t, turn: p.axis + p.spin * 0.04 * p.age, stretch: long ? p.vel.map(v => v * l) : null,
          thick: (p.thick ?? 1) * (p.look === "puff" ? (1 - t) ** 1.2 * Math.min(1, p.age * 25) : p.look === "drop" || p.look === "gout" ? 1 : 1 - t * t),
          heat: (p.heat ?? 0) * clamp(1 - t / (p.cool ?? 1), 0, 1) ** 0.8
        });
        continue;
      }
      const s = p.size * (1 + p.grow * t) * clamp((1 - t) * 3, 0, 1) * clamp(p.age * 30, 0.2, 1);
      const a = p.axis + p.spin * p.age, c = Math.cos(a) * s, n = Math.sin(a) * s, k = 0.6, q = 0.8, [w, d, h] = p.shape ?? [1, 1, 1];
      const color = p.fade ? p.color.map((v, i) => v + (p.fade[i] - v) * Math.min(1, t * 1.6)) : p.color;
      // turned about z by a, then leaned over by a fixed amount
      batch.next();
      batch.add("cube", [c * w, n * q * w, n * k * w], [-n * d, c * q * d, c * k * d], [0, -k * s * h, q * s * h], [p.pos[0], p.pos[1] + k * s * h / 2, p.pos[2] - q * s * h / 2], color, p.glow && t < p.glow ? KIND.glow : KIND.solid);
    }
  }
}
