import { KIND } from "./renderer.js";
import { clamp } from "./math.js";

/** Grey-box particles: tumbling cubes that grow, shrink, rise, fall and bounce off the floor. */
export class Particles {
  list = [];
  floor = () => 0;         // height of the ground at a point
  splat = null;            // called with a particle marked `splat` when it first comes down
  strike = null;           // asked whether a particle marked `splat` hits a wall on its next step, and ends there
  #time = 0;
  constructor(max = 4000) { this.max = max; }

  /** p: {pos, vel, size, life, grow, gravity, drag, bounce, color, fade: colour at the end, glow, delay,
   *  mist: how thick (0 to 1), for a soft ball in place of a cube, drift: how readily air currents carry it, 0 if not at all, splat} */
  add(p) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ age: -(p.delay ?? 0), grow: 0, gravity: 0, drag: 0, bounce: 0, spin: (Math.random() - 0.5) * 9, axis: Math.random() * 6.28, ...p });
  }

  /** Gentle air currents at a point: a light breeze that slowly turns, with eddies a metre or two across. */
  breeze([x, y, z]) {
    const t = this.#time, way = 0.7 + Math.sin(t * 0.11) * 1.1, force = 0.2 + 0.07 * Math.sin(t * 0.37);
    return [Math.cos(way) * force + 0.16 * Math.sin(y * 2.3 + z * 1.7 + t * 0.9), Math.sin(way) * force + 0.16 * Math.sin(x * 2.1 - z * 1.9 - t * 0.8), 0.05 + 0.09 * Math.sin(x * 1.8 + y * 1.6 + t * 1.1)];
  }

  update(dt) {
    let n = 0;
    this.#time += dt;
    for (const p of this.list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      this.list[n++] = p;
      if (p.age < 0) continue;
      const f = Math.exp(-p.drag * dt);
      p.vel[0] *= f; p.vel[1] *= f; p.vel[2] = p.vel[2] * f - p.gravity * dt;
      if (p.drift) { const air = this.breeze(p.pos); for (let a = 0; a < 3; a++) p.vel[a] += air[a] * p.drift * (1 - f); }   // slowing down, it goes with the air
      if (p.splat && this.strike?.(p, p.vel.map(v => v * dt))) { n--; continue; }
      for (let a = 0; a < 3; a++) p.pos[a] += p.vel[a] * dt;
      const ground = this.floor(p.pos[0], p.pos[1]) + (p.mist ? 0.02 : p.size / 2);
      if (p.pos[2] < ground) {
        p.pos[2] = ground;
        if (p.splat) { p.splat = false; this.splat?.(p); }
        if (p.vel[2] < 0) { p.vel[2] *= -p.bounce; p.vel[0] *= 0.6; p.vel[1] *= 0.6; p.spin *= 0.5; }
      }
    }
    this.list.length = n;
  }

  /** mist: a batch for the soft ones. */
  draw(batch, mist) {
    for (const p of this.list) {
      if (p.age < 0) continue;
      if (p.mist) {
        const t = p.age / p.life, s = p.size * (1 + p.grow * t) * 2;
        mist.add("sphere", [s, 0, 0], [0, s, 0], [0, 0, s], p.pos, p.color, p.mist * (1 - t) ** 1.4 * Math.min(1, p.age * 25));
        continue;
      }
      const t = p.age / p.life, s = p.size * (1 + p.grow * t) * clamp((1 - t) * 3, 0, 1) * clamp(p.age * 30, 0.2, 1);
      const a = p.axis + p.spin * p.age, c = Math.cos(a) * s, n = Math.sin(a) * s, k = 0.6, q = 0.8;
      const color = p.fade ? p.color.map((v, i) => v + (p.fade[i] - v) * Math.min(1, t * 1.6)) : p.color;
      // turned about z by a, then leaned over by a fixed amount
      batch.next();
      batch.add("cube", [c, n * q, n * k], [-n, c * q, c * k], [0, -k * s, q * s], [p.pos[0], p.pos[1] + k * s / 2, p.pos[2] - q * s / 2], color, p.glow && t < p.glow ? KIND.glow : KIND.solid);
    }
  }
}
