import { add, mul, mad, norm, len, smooth } from "../engine/math.js";

// What fire and explosions look like.
const rand = (a, b) => a + Math.random() * (b - a);
const ball = () => { for (;;) { const v = [rand(-1, 1), rand(-1, 1), rand(-1, 1)]; if (len(v) < 1) return v; } };
const grey = (v, warm = 0) => [v * (1 + warm), v, v * (1 - warm)];

/** What burns in a blast or a flame of a type of damage: see FIRES in engine/effects.js. */
export const fireOf = type => ({ plasma: "plasma", electrical: "electrical", emp: "electrical" })[type] ?? "fire";
const FLASH = { fire: [1, 0.72, 0.4], plasma: [0.4, 1, 0.5], electrical: [0.5, 0.75, 1] };

/** A lick of flame that turns to smoke. */
export const flame = (pos, vel, size, more = {}) => ({ look: "puff", pos, vel, size, grow: 1.1, drag: 1.6, life: rand(0.45, 0.8), heat: rand(0.85, 1.15), cool: 0.75, color: grey(0.2), thick: 0.75, ...more });
/** A breath of smoke. */
export const smoke = (pos, vel, size, more = {}) => ({ look: "puff", pos, vel, size, grow: 1.8, drag: 1.4, drift: 0.8, gravity: -0.25, life: rand(1, 2), color: grey(rand(0.35, 0.5)), thick: 0.4, ...more });
export const spark = (pos, vel, more = {}) => ({ look: "spark", pos, vel, size: rand(0.012, 0.024), gravity: 9.8, bounce: 0.35, drag: 0.5, life: rand(0.3, 1), heat: 1.25, cool: 1.1, color: [1, 1, 1], ...more });

/**
 * Something goes off at p, `ground` being how high the floor is there. power: about 1 for a grenade. type: of the damage. low: near enough to the floor to
 * throw up dust and leave smoke hanging over it.
 */
export function blast(particles, p, ground, power, type, low) {
  const P = particles, fire = fireOf(type), clean = fire !== "fire", up = [0, 0, 1];
  const rise = v => [v[0], v[1], low ? Math.abs(v[2]) : v[2]];
  // A flash of light
  P.add({ look: "glow", pos: add(p, [0, 0, 0.4]), vel: [0, 0, 0], size: 4.6 * power, grow: 0.25, life: 0.16, color: FLASH[fire], thick: 1 });
  P.add({ look: "glow", pos: add(p, [0, 0, 0.5]), vel: [0, 0, 0.8], size: 2.6 * power, grow: 0.3, life: 0.75, color: mul(FLASH[fire], 0.55), thick: 0.8 });
  // The fireball: hot gas thrown out hard, that is soon held back by the air and turns to soot
  for (let i = 0; i < 34 * power; i++) {
    const v = rise(ball()), l = len(v);
    P.add({ look: "puff", fire, pos: mad(p, v, 0.3 * power), vel: add(mul(v, 9 * power), [0, 0, 1.3 + (1 - l) * 2]), size: rand(0.32, 0.62) * power, grow: 1.1, drag: 5.5, gravity: -0.7, life: rand(0.7, 1.35), heat: rand(1.05, 1.4) - l * 0.2, cool: rand(0.5, 0.8), color: grey(clean ? 0.5 : 0.16, 0.05), thick: 0.95 });
  }
  // Tongues of fire that shoot out of it
  for (let i = 0; i < 9 * power; i++) {
    const v = norm(add(rise(ball()), [0, 0, 0.25]));
    P.add({ look: "puff", fire, pos: [...p], vel: mul(v, rand(9, 15) * power), size: rand(0.12, 0.2) * power, grow: 1.6, drag: 3.6, gravity: 3, life: rand(0.4, 0.7), heat: 1.2, cool: 0.8, color: grey(0.25), thick: 0.9, trail: { every: 0.03, make: q => flame([...q.pos], mul(q.vel, 0.15), q.size * 0.8, { fire, life: rand(0.25, 0.5), thick: 0.7 }) } });
  }
  // Smoke that climbs out of it, rolls over at the top and goes with the wind
  if (!clean) for (let i = 0; i < 26 * power; i++) {
    const v = ball(), k = i / 26 / power;
    P.add({ look: "puff", delay: rand(0.1, 0.3) + k * 0.35, pos: add(mad(p, v, 0.45 * power), [0, 0, 0.35]), vel: [v[0] * 1.3, v[1] * 1.3, rand(1.2, 3.4) * power], size: rand(0.4, 0.7) * power, grow: 1.5, drag: 1.3, drift: 1, gravity: -0.35, life: rand(2, 4.6), heat: rand(0.1, 0.5) * (1 - k), cool: 0.2, color: grey(rand(0.12, 0.3), 0.04), thick: rand(0.6, 0.9) });
  }
  if (low) {   // Dust driven out along the ground, and smoke that hangs about
    for (let i = 0; i < 44; i++) {
      const a = (i + rand(0, 0.8)) / 44 * Math.PI * 2, v = rand(5, 11) * power;
      P.add({ look: "puff", pos: [p[0] + Math.cos(a) * 0.3, p[1] + Math.sin(a) * 0.3, ground + 0.12], vel: [Math.cos(a) * v, Math.sin(a) * v, rand(0.1, 0.8)], size: rand(0.2, 0.36), grow: 2.2, drag: 4.2, drift: 0.7, gravity: -0.05, life: rand(0.9, 2), color: [0.62, 0.55, 0.46], thick: 0.5 });
    }
    if (!clean) for (let i = 0; i < 12; i++) P.add(smoke([p[0] + rand(-0.4, 0.4) * power, p[1] + rand(-0.4, 0.4) * power, ground + 0.1], [0, 0, rand(0.3, 0.7)], rand(0.1, 0.18), { delay: 0.8 + i * 0.45, grow: 3, life: rand(1.5, 2.8), thick: 0.26 }));
  }
  // Sparks, and embers that float down
  for (let i = 0; i < 95 * power; i++) { const v = norm(add(rise(ball()), [0, 0, 0.2])); P.add(spark(mad(p, v, 0.2), mul(v, rand(4, 17)), { fire, life: rand(0.25, 1.3) })); }
  if (!clean) for (let i = 0; i < 26 * power; i++) { const v = ball(); P.add(spark(mad(p, v, 0.5), add(mul(v, 3.5), mul(up, 3)), { size: rand(0.014, 0.022), gravity: 1.1, drag: 1.8, drift: 2, life: rand(1.4, 3), heat: 0.95, cool: 1 })); }
  // Rubble, some of it trailing smoke
  if (!clean) for (let i = 0; i < 36 * power; i++) {
    const v = ball(), g = rand(0.16, 0.5);
    P.add({ pos: [...p], vel: [v[0] * 8, v[1] * 8, Math.abs(v[2]) * 9 + 2], size: rand(0.03, 0.13), shape: [rand(0.5, 1), rand(0.4, 1), rand(0.3, 0.8)], gravity: 9.8, bounce: 0.35, life: rand(1.6, 3.4), color: grey(g, 0.08), trail: i % 5 ? null : { every: 0.045, for: 0.8, make: q => smoke([...q.pos], [0, 0, 0.2], 0.07, { life: rand(0.5, 1), thick: 0.32 }) } });
  }
}

/** The ring of a blast going out, for the renderer: how wide it is and by how much it bends the light, in metres. */
export const ring = ({ pos, power, age, life }) => { const t = age / life; return [...pos, 0.3 + 6.5 * power * (1 - (1 - t) ** 2.2), 0.34 * power * (1 - smooth(t))]; };
