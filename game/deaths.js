import { add, sub, mul, mad, norm, mix, smooth, clamp, qmul, qrot, qaxis, qbetween, qnorm } from "../engine/math.js";
import { KIND } from "../engine/renderer.js";
import { LIMB, TURN, sample, frames, put, limbOf, turnOf } from "./poses.js";
import { atEase } from "./stance.js";
import { drawBody, PARTS } from "./rig.js";
import { flame, smoke, spark } from "./blasts.js";

// The originals' gorier deaths. Four play the moves made for them; the rest are worked out here.
const FPS = 11;
const PLAYED = { hole: "crit_big_hole", rip: "crit_rip", riddled: "crit_burst", half: "crit_cut_half" };
/** Fallout 2's sound for each death: the last two letters of a critter's sound. */
export const DEATH_SOUND = { hole: "bd", rip: "bf", riddled: "bg", half: "bi", burn: "bn", shock: "bh", melt: "bm", blast: "bl", back: "ba", front: "bb" };
const BLOOD = [0.5, 0.02, 0.02], GOO = [0.32, 0.72, 0.16], CHAR = [0.07, 0.065, 0.06], ASH = [0.42, 0.41, 0.4];
const HEAVY = 45, MIDDLING = 15;   // damage in the killing blow that makes a mess, and that may
const rand = (a, b) => a + Math.random() * (b - a);
const some = () => { for (;;) { const v = [rand(-1, 1), rand(-1, 1), rand(-1, 1)]; if (Math.hypot(...v) < 1) return v; } };

/**
 * How someone dies of a killing blow, or null for just falling down. how: {type: of damage, model: of the weapon, kind: of the attack,
 * amount: damage done in all, critical, bloody: the killer is a Bloody Mess, blast: caught in an explosion}.
 */
export function deathFor({ type, model, kind, amount, critical = false, bloody = false, blast = false }, random = Math.random) {
  const level = bloody || critical || amount >= HEAVY ? 2 : amount >= MIDDLING ? 1 : 0;
  if (!level) return null;
  if (type === "fire") return "burn";
  if (type === "plasma") return "melt";
  if (type === "electrical") return "shock";
  if (type === "explosion" || blast) return level > 1 || random() < 0.5 ? "blast" : "rip";
  if (type === "laser") return level > 1 ? "half" : "hole";
  if (kind === "burst") return "riddled";
  if (level < 2) return null;
  if (kind === "swing") return model === "knife" ? "half" : "rip";
  if (kind === "punch" || kind === "kick") return "rip";
  return kind === "thrust" || random() < 0.6 ? "hole" : "rip";
}

/** Keeps what is drawn, to be thrown about as one piece. */
class Piece {
  constructor(who, pose, group, look = {}) {
    this.items = [];
    drawBody({ add: (...item) => this.items.push(item) }, pose, who, { ...look, only: group, drop: true });
    const mids = this.items.map(([mesh, , , z, o]) => mesh === "sphere" ? o : mad(o, z, 0.5));
    this.center = mids.reduce((s, m) => add(s, mul(m, 1 / mids.length)), [0, 0, 0]);
    let far = 0;   // the way it is longest
    for (const m of mids) { const d = sub(m, this.center), l = Math.hypot(...d); if (l > far) { far = l; this.long = norm(d); } }
    if (far < 0.12) this.long = null;
    Object.assign(this, { group, pos: [...this.center], turn: [0, 0, 0, 1], vel: [0, 0, 0], spin: [0, 0, 1], rate: 0, r: { head: 0.11, chest: 0.13, pelvis: 0.11, boots: 0.05 }[group] ?? 0.065, still: false, drip: 0 });
  }

  throw(vel, rate = rand(5, 12)) { this.vel = vel; this.spin = norm(some()); this.rate = rate; return this; }

  update(dt, world) {
    if (this.still) return;
    this.vel[2] -= 9.81 * dt;
    const step = mul(this.vel, dt), hit = world.raycast(this.pos, step, 1);
    const under = step[2] < 0 && world.raycast(this.pos, [0, 0, -1], this.r - step[2]);   // the top of something?
    const ground = under && under.axis === 2 ? under.box.z1 : world.floor(...this.pos);
    if (hit && hit.axis !== 2) { this.vel[hit.axis] *= -0.4; this.pos = mad(this.pos, step, Math.max(0, hit.t - 0.05)); } else this.pos = add(this.pos, step);
    this.turn = qnorm(qmul(qaxis(this.spin, this.rate * dt), this.turn));
    if (this.pos[2] > ground + this.r) return;
    this.pos[2] = ground + this.r;
    this.vel = this.vel[2] < -1.2 ? [this.vel[0] * 0.65, this.vel[1] * 0.65, this.vel[2] * -0.36] : [this.vel[0] * Math.exp(-10 * dt), this.vel[1] * Math.exp(-10 * dt), 0];
    this.rate *= Math.exp(-12 * dt);
    if (this.long) {   // come to lie along the ground
      const d = qrot(this.turn, this.long), [x, y] = this.pos, l = Math.hypot(d[0], d[1]) + 1e-4, a = d[0] / l * 0.25, b = d[1] / l * 0.25;
      const flat = norm([d[0] + 1e-4, d[1], l * clamp(world.floor(x + a, y + b, this.pos[2]) - world.floor(x - a, y - b, this.pos[2]), -0.4, 0.4) / 0.5]);   // not over the edge of a floor
      this.turn = qnorm(qmul(qbetween(d, norm(mix(d, flat, 1 - Math.exp(-14 * dt)))), this.turn));
      this.still = Math.abs(d[2] - flat[2]) < 0.02 && Math.hypot(...this.vel) < 0.05;
    } else this.still = Math.hypot(...this.vel) < 0.05;
  }

  /** Does any of it stick into a wall, a crate or the ground? */
  clips(world) {
    const IN = 0.03, DEEP = 0.05;   // how far in is let pass
    return this.items.some(([mesh, x, y, z, o]) => {
      const [X, Y, Z] = [x, y, z].map(v => qrot(this.turn, v)), from = add(this.pos, qrot(this.turn, sub(o, this.center)));
      for (const k of mesh === "sphere" ? [-0.4, 0, 0.4] : [0, 0.25, 0.5, 0.75, 1]) for (const [a, b] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) {
        const p = add(from, add(mul(Z, k), add(mul(X, a), mul(Y, b)))), i = Math.floor(p[0]), j = Math.floor(p[1]);
        if (p[2] < world.floor(...p) - DEEP || !world.inside(i, j)) return true;
        if (world.lookup[world.cell(i, j)].some(w => !w.rail && p[0] > w.x0 + IN && p[0] < w.x1 - IN && p[1] > w.y0 + IN && p[1] < w.y1 - IN && p[2] > w.z0 && p[2] < w.z1 - DEEP)) return true;
      }
      return false;
    });
  }

  draw(batch) {
    for (const [mesh, x, y, z, o, color, kind] of this.items) batch.add(mesh, qrot(this.turn, x), qrot(this.turn, y), qrot(this.turn, z), add(this.pos, qrot(this.turn, sub(o, this.center))), color, kind);
  }
}

/** Someone dying badly. from: where it came from. */
export class Death {
  t = 0; pieces = []; look = { hide: new Set(), spots: [], drop: true }; phase = ""; busy = true; ash = 0;
  frozen = false;        // it is over, and nothing of it moves again
  #calm = 0; #next = 0; #did = new Set(); #colors;

  constructor(who, kind, from) {
    Object.assign(this, { who, kind, from: [...from] });
    this.#colors = who.colors;
    this.away = norm([who.pos[0] - from[0], who.pos[1] - from[1], 0]);
    if (!this.away[0] && !this.away[1]) this.away = [1, 0, 0];
    this.heading = Math.atan2(this.away[1], this.away[0]);
    this.phase = kind;
  }

  /** Nothing of the body is left standing or lying to be hit. */
  get gone() { return ["blast", "shock", "melt"].includes(this.kind); }

  pose() {
    const { t, kind } = this, move = PLAYED[kind];
    if (move) return sample(move, t * FPS);
    if (kind === "burn") {
      if (this.phase === "charred") return sample("fall_front", (t - this.fell) * FPS);
      const p = sample("run", t * 15, true);         // round and round with both arms in the air
      for (const [s, side] of [["L", 1], ["R", -1]]) {
        const w = Math.sin(t * 17 + side), up = norm([0.25 + 0.3 * w, side * 0.45, 0.85]), fore = norm([0.35 * Math.cos(t * 21 + side), side * (0.1 + 0.3 * w), 1]);
        put(p, LIMB["upper" + s], up); put(p, LIMB["fore" + s], fore); put(p, TURN["hand" + s], qbetween([1, 0, 0], fore));
      }
      put(p, TURN.head, qmul(qaxis([0, 0, 1], Math.sin(t * 11) * 0.5), turnOf(p, "head")));
      return p;
    }
    if (kind === "shock") {                          // stiff as a board, all a-tremble
      const p = [...atEase(this.who.sheet.sex)], j = () => rand(-0.16, 0.16);
      for (const [s, side] of [["L", 1], ["R", -1]]) {
        put(p, LIMB["upper" + s], norm([j(), side, 0.15 + j()])); put(p, LIMB["fore" + s], norm([j(), side * 0.45, 0.9 + j()]));
        put(p, LIMB["thigh" + s], norm([j() * 0.5, side * 0.32, -1])); put(p, LIMB["shin" + s], norm([j() * 0.5, side * 0.2, -1]));
      }
      p[2] += 0.04 + Math.abs(j()) * 0.4;
      put(p, TURN.head, qnorm([j(), j(), j(), 1]));
      return p;
    }
    if (kind === "melt") {
      const p = blendArms([...atEase(this.who.sheet.sex)], smooth(t / 0.5));
      put(p, TURN.chest, qmul(qaxis([1, 0, 0], Math.sin(t * 5) * 0.12 * this.#sway()), turnOf(p, "chest")));
      return p;
    }
    return [...atEase(this.who.sheet.sex)];
  }

  #sway() { return 1 - smooth((this.t - 1.8) / 1); }   // what melts comes to rest
  #once(name) { if (this.#did.has(name)) return false; this.#did.add(name); return true; }
  #body(p) { return drawBody({ add() {} }, p, this.who, { ...this.look, map: null }); }
  #detach(group, pose, vel, rate) { const p = new Piece(this.who, pose, group, { ...this.look, hide: this.look.hide.has("boots") ? new Set(["boots"]) : null }).throw(vel, rate); this.look.hide.add(group); this.pieces.push(p); return p; }
  #spray(game, pos, dir, n, speed = 3.5, color = BLOOD) {
    for (let i = 0; i < n; i++) game.particles.add({ look: i % 8 ? "drop" : "gout", pos: mad(pos, some(), 0.06), vel: add(mul(dir, speed * rand(0.4, 1.2)), mul(some(), speed * 0.35)), size: i % 8 ? rand(0.006, 0.022) : rand(0.05, 0.12), gravity: 9.8, life: rand(0.7, 1.6), color: mul(color, rand(0.8, 1.3)), splat: i % 3 === 0 });
  }

  update(dt, game) {
    this.t += dt;
    const { who, kind, t, away } = this, pose = who.anim.pose ?? this.pose(), frame = t * FPS;
    this.#next -= dt;
    const tick = every => this.#next <= 0 && (this.#next = every, true);
    if (PLAYED[kind]) {
      const over = frame >= frames(PLAYED[kind]) - 1, { at, joints: j } = this.#body(pose), chest = at(j.shoulders), waist = at(j.waist);
      if (kind === "hole") {
        this.look.hole = true;
        if (this.#once("shot")) { this.#spray(game, chest, away, 46, 6); this.#spray(game, chest, mul(away, -1), 12, 2.5); }
        if (!over && tick(0.07)) this.#spray(game, chest, [0, 0, -0.3], 3, 1);
      } else if (kind === "riddled") {
        if (frame < 10 && tick(0.065)) {
          this.look.spots.push([Math.random() < 0.5 ? 0.12 : -0.12, rand(-0.13, 0.13), rand(0.05, 0.28)]);
          this.#spray(game, mad(chest, some(), 0.12), add(mul(away, Math.random() < 0.6 ? 1 : -1), [0, 0, 0.3]), 9, 4);
        }
      } else if (kind === "half") {
        if (this.#once("cut")) { this.#spray(game, waist, [0, 0, 1], 40, 4.5); game.combat.shake = Math.min(1, game.combat.shake + 0.2); }
        if (!over && tick(0.05)) { this.#spray(game, waist, [0, 0, 1], 3, 2.5); this.#spray(game, at(j.pelvis), [0, 0, 1], 4, 3); }
      } else {
        const neck = at(j.neck), arm = at(j.shoulderR);
        if (frame >= 6 && this.#once("apart")) {
          const side = [Math.sin(who.yaw), -Math.cos(who.yaw), 0];
          this.#detach("head", pose, add(mul(away, 1.3), [0, 0, 5.6]), 13);
          this.#detach("armR", pose, add(add(mul(away, 1.5), mul(side, 2.6)), [0, 0, 3.6]));
          this.#spray(game, neck, [0, 0, 1], 24, 4); this.#spray(game, arm, side, 24, 4);
        } else if (frame > 6 && !over && tick(0.04)) { this.#spray(game, neck, [0, 0, 1], 3, 3 + Math.sin(t * 16) * 1.5); this.#spray(game, arm, [0, 0, 0.4], 1, 2); }
      }
      if (over && this.#once("pool")) {
        for (const p of kind === "half" ? [j.pelvis, j.waist] : [j.waist]) { const w = at(p); game.combat.stain(w, rand(0.55, 0.7), BLOOD, 2.5); }
      }
      this.busy = !over || this.pieces.some(p => !p.still && p.pos[2] > 0.3);
    } else if (kind === "burn") this.#burn(dt, game, tick);
    else if (kind === "shock") {
      const flash = Math.floor(t * 13) % 2 === 0;
      if (t < 1.4) {   // the bones show, and then only the outline
        Object.assign(this.look, flash ? { thin: 0.42, glow: true } : { thin: 1, glow: false });
        who.colors = flash ? { skin: [1, 1, 0.8], joint: [0.75, 0.9, 1], pad: [1, 1, 1] } : { skin: [0.04, 0.05, 0.09], joint: [0.02, 0.02, 0.04], pad: [0.05, 0.05, 0.08] };
        if (tick(0.08)) game.combat.flashes.push({ pos: add(who.pos, [0, 0, 1.2]), power: 0.8, age: 0, life: 0.07 });
      } else {
        if (this.#once("ash")) {
          for (const p of PARTS) this.look.hide.add(p);
          for (let i = 0; i < 110; i++) game.particles.add({ delay: rand(0, 0.25), pos: add(who.pos, [rand(-0.2, 0.2), rand(-0.2, 0.2), rand(0.1, 1.7)]), vel: mul(some(), 0.5), size: rand(0.04, 0.09), gravity: 5, life: rand(0.6, 1.3), color: mul(ASH, rand(0.6, 1.2)) });
        }
        this.ash = smooth((t - 1.5) / 0.6);
      }
      this.busy = t < 2.1;
    } else if (kind === "melt") {
      const k = smooth((t - 0.25) / 2.1);
      this.k = k;
      who.colors = { skin: mix(this.#colors.skin, GOO, smooth(t / 0.9)), joint: mix(this.#colors.joint, mul(GOO, 0.45), smooth(t / 0.9)), pad: mix(this.#colors.pad, GOO, smooth(t / 0.9)) };
      // Everything sags and spreads; the head rides down on top of it
      const drop = 1 - k * 0.965, wide = 1 + k * 0.9, top = 1.45;
      this.look.map = p => p[2] > top ? [p[0], p[1], p[2] - top + Math.max(0.03, top * drop)] : [p[0] * wide, p[1] * wide, Math.max(0.015, p[2] * drop + (k > 0 ? Math.sin(p[1] * 9 + t * 4) * 0.02 * k * this.#sway() : 0))];
      Object.assign(this.look, { thin: 1 - 0.62 * k, skull: 1 - 0.12 * k });
      if (this.#once("puddle")) game.combat.stain(who.pos, 0.85, GOO, 2.6);
      if (t < 2.9 && tick(0.07)) game.particles.add({ pos: [who.pos[0] + rand(-0.45, 0.45), who.pos[1] + rand(-0.45, 0.45), who.pos[2] + 0.05], vel: [0, 0, rand(0.3, 1.2)], look: "drop", size: rand(0.015, 0.045), grow: 0.8, gravity: 2, life: rand(0.4, 0.8), color: mul(GOO, rand(0.8, 1.3)) });
      this.busy = t < 2.9;
    } else this.#blast(game, tick);
    this.#tidy(game.world);
    if (!this.frozen) {
      if (t > 6) for (const p of this.pieces) p.still = true;   // long enough
      const moving = this.busy || Math.hypot(...who.push) || who.spin || this.pieces.some(p => !p.still);
      this.#calm = moving ? 0 : this.#calm + dt;
      this.frozen = this.#calm > 0.2;
    }
    for (const p of this.pieces) {
      p.update(dt, game.world);
      if (!p.still && (p.drip -= dt) < 0) { p.drip = 0.05; game.particles.add({ look: "drop", pos: [...p.pos], vel: mul(p.vel, 0.3), size: rand(0.008, 0.02), gravity: 9.8, life: 0.8, color: BLOOD, splat: Math.random() < 0.4 }); }
      if (p.still && !p.pooled) { p.pooled = true; game.combat.stain(p.pos, rand(0.12, 0.24), BLOOD, 1.2); }
    }
  }

  // Once those who came apart have come to rest, whatever of them sticks into something is taken away
  #tidy(world) {
    if (!["rip", "half", "blast"].includes(this.kind)) return;
    this.pieces = this.pieces.filter(p => !p.still || p.checked || (p.checked = true, !p.clips(world)));
    const { who } = this;
    if (this.kind === "blast" || this.busy || Math.hypot(...who.push) || who.spin || !this.#once("tidied")) return;
    const pose = who.anim.pose ?? this.pose(), hide = new Set(this.look.hide);
    for (const g of PARTS) if (g !== "boots" && !hide.has(g) && new Piece(who, pose, g).clips(world)) this.look.hide.add(g);
  }

  #burn(dt, game, tick) {
    const { who, t } = this, dance = 2.5;
    const flames = n => { for (let i = 0; i < n; i++) game.particles.add(flame(add(who.pos, [rand(-0.2, 0.2), rand(-0.2, 0.2), rand(0.2, 1.7)]), [rand(-0.3, 0.3), rand(-0.3, 0.3), rand(1, 2.4)], rand(0.1, 0.2))); if (Math.random() < 0.5) game.particles.add(spark(add(who.pos, [0, 0, 1.4]), [rand(-1, 1), rand(-1, 1), rand(1, 3)], { gravity: -0.5, drift: 2, drag: 1.5 })); };
    const black = smooth(t / dance);
    who.colors = { skin: mix(this.#colors.skin, CHAR, black), joint: mix(this.#colors.joint, mul(CHAR, 0.6), black), pad: mix(this.#colors.pad, CHAR, black) };
    if (t < dance) {
      this.heading += dt * (3 + 2.5 * Math.sin(t * 5));
      who.pos[0] += Math.cos(this.heading) * 3.4 * dt; who.pos[1] += Math.sin(this.heading) * 3.4 * dt;
      game.world.resolve(who.pos);
      who.yaw = this.heading;
      if (tick(0.03)) flames(4);
      if (this.#once("light")) game.combat.flashes.push({ body: who, pos: [...who.pos], power: 1.4, age: 0, life: dance + 1 });
      for (const f of game.combat.flashes) if (f.body === who) f.pos = add(who.pos, [0, 0, 1.3]);
      return;
    }
    if (this.#once("fall")) { this.fell = t; this.phase = "charred"; game.combat.stain(who.pos, 0.6, [0.2, 0.19, 0.18], 0.4, { dry: 1 }); }
    const since = t - this.fell;
    this.busy = since < 0.8;
    if (since < 9 && tick(0.12)) game.particles.add(smoke(add(who.pos, [rand(-0.4, 0.5), rand(-0.3, 0.3), 0.2]), [0, 0, rand(0.3, 0.7)], rand(0.09, 0.16), { heat: since < 3 ? 0.6 : 0, cool: 0.3 }));
  }

  #blast(game, tick) {
    const { who, t, away } = this;
    if (this.#once("bang")) {
      const pose = who.anim.pose ?? this.pose(), standing = who.stance < 0.5 && who.fall < 0.3;
      if (standing) {   // the boots stay where they were
        this.look.hide.add("boots");
        const apart = [...atEase(this.who.sheet.sex)];
        for (const [s, side] of [["L", 1], ["R", -1]]) { put(apart, LIMB["thigh" + s], norm([side * 0.06, side * 0.16, -1])); put(apart, LIMB["shin" + s], [0, 0, -1]); put(apart, TURN["foot" + s], qaxis([0, 0, 1], side * 0.35)); }
        put(apart, TURN.pelvis, [0, 0, 0, 1]);
        apart[2] = 0.984;   // both soles on the ground
        this.boots = new Piece(who, apart, "boots");
        this.boots.still = true;
      }
      const power = { head: 7.5, chest: 4, pelvis: 3.4 };
      for (const g of PARTS) if (g !== "boots") {
        const v = some();
        this.#detach(g, pose, add(add(mul(away, rand(1, 3.4)), [v[0] * 3, v[1] * 3, 0]), [0, 0, (power[g] ?? 5) * rand(0.8, 1.15)]));
      }
      this.look.hide.add("boots");
      const mid = add(who.pos, [0, 0, 1]);
      this.#spray(game, mid, [0, 0, 0.8], 120, 5);
      game.combat.stain(who.pos, 1.1, BLOOD, 0.3, { shape: "splat" });
      for (let i = 0; i < 7; i++) game.combat.stain([who.pos[0] + rand(-1.7, 1.7) + away[0], who.pos[1] + rand(-1.7, 1.7) + away[1], who.pos[2]], rand(0.15, 0.45), BLOOD, 0.2, { shape: "splat", way: away });
    }
    if (this.boots && t < 7 && tick(0.1)) for (const [, , , , o] of this.boots.items.filter(i => i[0] === "limb")) game.particles.add(smoke([o[0], o[1], o[2] + 0.1], [0, 0, rand(0.3, 0.7)], rand(0.04, 0.08), { thick: 0.3 }));
    this.busy = t < 2.5 && this.pieces.some(p => !p.still);
  }

  draw(batch) {
    this.boots?.draw(batch);
    for (const p of this.pieces) { batch.next?.(); p.draw(batch); }
    if (this.ash) {
      const { pos } = this.who;
      for (const [x, y, r, h, v] of [[0, 0, 0.62, 0.17, 1], [0.2, 0.1, 0.36, 0.1, 0.8], [-0.17, 0.14, 0.32, 0.09, 1.15], [0.02, -0.22, 0.3, 0.08, 0.9]])
        batch.add("limb", [r * this.ash, 0, 0], [0, r * this.ash, 0], [0, 0, h * this.ash], [pos[0] + x, pos[1] + y, pos[2]], mul(ASH, v), KIND.solid);
    }
  }
}

function blendArms(p, k) {   // arms held out in dismay
  for (const [s, side] of [["L", 1], ["R", -1]]) {
    put(p, LIMB["upper" + s], norm(mix(limbOf(p, "upper" + s), [0.35, side * 0.9, -0.15], k)));
    put(p, LIMB["fore" + s], norm(mix(limbOf(p, "fore" + s), [0.55, side * 0.3, 0.75], k)));
  }
  return p;
}
