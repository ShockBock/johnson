import { Renderer, Batch, KIND } from "../engine/renderer.js";
import { Camera } from "../engine/camera.js";
import { Input } from "../engine/input.js";
import { Particles } from "../engine/particles.js";
import { mad, lerp, dist2d, clamp } from "../engine/math.js";
import { Character, STAND, CROUCH, PRONE } from "./character.js";
import { Combat, stick } from "./combat.js";
import { WEAPONS } from "./weapons.js";
import { makeTown } from "./town.js";
import { Hud } from "./hud.js";

const PLAYER = { skin: [0.86, 0.66, 0.25], joint: [0.17, 0.17, 0.18], pad: [0.93, 0.91, 0.86] };
const TARGET = { skin: [0.66, 0.7, 0.74], joint: [0.24, 0.25, 0.27], pad: [0.93, 0.93, 0.92] };
const WALL_VIEWS = ["fade", "cut", "solid"];

class Game {
  wallView = "fade"; grid = true; hostile = false;
  offset = [0, 0, 0];      // camera panned away from the player
  marker = null;
  target = null;           // what the cursor is on: {point, body?}
  time = 0;

  constructor(canvas) {
    this.renderer = new Renderer(canvas);
    this.camera = new Camera();
    this.input = new Input(canvas);
    this.player = new Character(0, 0, -Math.PI / 3, PLAYER);
    this.player.weapon = WEAPONS[0];
    this.newTown(Number(new URLSearchParams(location.search).get("seed")) || undefined);
    this.hud = new Hud(this);
    this.#controls();
    let last = performance.now();
    const frame = now => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!this.paused) this.step(dt);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  newTown(seed = 1 + Math.floor(Math.random() * 99999)) {
    this.seed = seed;
    const town = this.town = makeTown(seed);
    this.world = town.world;
    const batch = new Batch();
    for (const b of this.world.boxes) {
      const v = b.crate ? 0.6 : 0.66 + 0.05 * (b.z1 >= 2);
      batch.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, [v, v, v * 1.01], KIND.wall);
    }
    this.renderer.setWorld(batch, this.world.shade, this.world.w, this.world.h);
    this.particles = new Particles();
    this.combat = new Combat(this);
    this.dummies = town.dummies.map(d => {
      const c = new Character(d.x, d.y, d.yaw, TARGET, d.stance);
      c.home = d.stance;
      return c;
    });
    this.everyone = [this.player, ...this.dummies];
    Object.assign(this.player, { pos: [...town.spawn, 0], path: [], push: [0, 0], down: 0, fall: 0, throwing: null });
    this.camera.focus = [...this.player.pos];
    this.offset = [0, 0, 0];
    this.marker = null;
    history.replaceState(null, "", "?seed=" + seed);
    this.hud?.update();
  }

  setStance(s) { this.player.setStance(s); this.hud.update(); }
  setWeapon(i) {
    const p = this.player;
    if (p.throwing != null || p.weapon === WEAPONS[i]) return;
    p.weapon = WEAPONS[i];
    p.cooldown = Math.max(p.cooldown, 0.25);
    p.aim = Math.min(p.aim, 0.2); p.aimTime = 0;
    this.priming = false; this.wantShot = false;
    this.hud.update();
  }
  cycleWalls() { this.wallView = WALL_VIEWS[(WALL_VIEWS.indexOf(this.wallView) + 1) % 3]; this.hud.update(); }
  toggleGrid() { this.grid = !this.grid; this.hud.update(); }
  toggleHostile() {
    this.hostile = !this.hostile;
    if (!this.hostile) for (const d of this.dummies) d.weapon = null;
    this.hud.update();
  }

  #controls() {
    const { input, player } = this;
    input.on.click = (x, y, double) => {
      const to = this.camera.ground(x, y);
      player.moveTo(this.world, to, double, this.#bodies(player));
      const end = player.path.at(-1);
      this.marker = end && player.up ? { pos: end, run: double, age: 0 } : null;
      this.hud.update();
    };
    input.on.fire = () => { this.wantShot = true; this.priming = player.weapon.mode === "throw"; };
    input.on.release = () => {
      if (this.priming && this.target && player.up && player.throwing == null && player.cooldown <= 0) {
        player.throwing = 0;
        player.thrown = false;
        player.throwAt = [...this.target.point];
      }
      this.priming = false;
    };
    input.on.cancel = () => { this.priming = false; this.wantShot = false; };
    input.on.wheel = d => this.camera.wheel(d);
    input.on.drag = (dx, dy) => { this.offset = mad(this.offset, this.camera.pan(dx, dy), 1); };
    input.on.key = code => {
      if (/^Digit[1-5]$/.test(code)) this.setWeapon(Number(code[5]) - 1);
      else if (code === "KeyC") this.setStance(player.stanceGoal === CROUCH ? STAND : CROUCH);
      else if (code === "KeyZ") this.setStance(player.stanceGoal === PRONE ? STAND : PRONE);
      else if (code === "KeyV") this.cycleWalls();
      else if (code === "KeyG") this.toggleGrid();
      else if (code === "KeyH") this.toggleHostile();
      else if (code === "KeyN") this.newTown();
      else if (code === "Space") this.offset = [0, 0, 0];
    };
  }

  #bodies(except) { return this.everyone.filter(b => b !== except && b.up).map(b => [b.pos[0], b.pos[1]]); }

  // What is under the cursor: a body if there is one, else the ground
  #pick() {
    const { input, camera } = this;
    if (!input.inside) return null;
    const { o, d } = camera.ray(input.x, input.y);
    let best = null, t = 1000;
    for (const b of this.dummies) { const hit = b.raycast(o, d, t); if (hit) { best = { point: hit.point, body: b }; t = hit.t; } }
    return best ?? { point: camera.ground(input.x, input.y) };
  }

  step(dt) {
    this.time += dt;
    const { player, input, camera, combat } = this;
    this.target = this.#pick();
    this.#playerWeapon(dt);
    if (this.hostile) this.#shootBack(dt);
    for (const c of this.everyone) {
      const wasDown = c.down > 0;
      c.update(dt, this.world);
      if (wasDown && c.up && c !== player) c.stanceGoal = c.home;
    }
    this.#keepApart();
    combat.update(dt);
    this.particles.update(dt);

    // Camera: follow the player, plus any panning
    const k = 13 * dt / camera.zoom * 52, held = c => input.held.has(c) ? 1 : 0;
    const px = held("ArrowRight") + held("KeyD") - held("ArrowLeft") - held("KeyA"), py = held("ArrowUp") + held("KeyW") - held("ArrowDown") - held("KeyS");
    if (px || py) this.offset = [this.offset[0] + (camera.right[0] * px + Math.sin(Math.PI / 6) * py) * k, this.offset[1] + (camera.right[1] * px + Math.cos(Math.PI / 6) * py) * k, 0];
    const ease = 1 - Math.exp(-(input.buttons.has(1) ? 40 : 7) * dt);
    for (const a of [0, 1]) camera.focus[a] = clamp(lerp(camera.focus[a], player.pos[a] + this.offset[a], ease), -5, this.world.w + 5);
    camera.update(dt);
    this.draw();
  }

  #playerWeapon(dt) {
    const { player: p, input, combat, target } = this, w = p.weapon, firing = input.buttons.has(2);
    if (!p.up) { this.wantShot = this.priming = false; p.throwing = null; return; }
    if (p.throwing != null) {
      p.aimAt([p.throwAt[0], p.throwAt[1], 1], 0.3);
      if (p.settled) p.throwing += dt * 1.9;
      if (p.throwing > 0.72 && !p.thrown) { p.thrown = p.empty = true; combat.throwGrenade(p, p.throwAt); }
      if (p.throwing >= 1) { p.throwing = null; p.cooldown = w.cooldown; }
      return;
    }
    if (p.cooldown <= 0) p.empty = false;
    if (!target || !(firing || this.wantShot)) return;
    if (w.mode === "throw") { this.wantShot = false; if (this.priming) p.aimAt([target.point[0], target.point[1], 1], 0.3); return; }
    const d = combat.line(p, target), eye = p.eye, far = Math.max(1, dist2d(eye, target.point));
    p.aimAt(target.body ? target.point : [eye[0] + d[0] * far, eye[1] + d[1] * far, eye[2]]);
    if (p.onTarget && p.cooldown <= 0 && (this.wantShot || w.auto)) { combat.fire(p, target); this.wantShot = false; }
  }

  // Dummies that can see the player take shots at them, so cover can be tried out
  #shootBack(dt) {
    const p = this.player, goal = p.spots[1];
    for (const d of this.dummies) {
      if (!d.up) { d.weapon = null; continue; }
      d.weapon = WEAPONS[0];
      if (dist2d(d.pos, p.pos) > 18 || !p.up || !p.spots.some(s => this.world.sees(d.eye, s))) { d.wait = 0.8 + Math.random(); continue; }
      d.aimAt(goal, 0.4);
      d.wait = (d.wait ?? 1) - dt;
      if (d.onTarget && d.wait <= 0) { this.combat.fire(d, { point: goal.map((v, a) => v + (Math.random() - 0.5) * (a < 2 ? 0.5 : 0.25)), body: p }); d.wait = 0.7 + Math.random() * 1.3; }
    }
  }

  // Characters who end up overlapping, after a blast say, ease apart
  #keepApart() {
    const list = this.everyone;
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
      const a = list[i], b = list[k], d = dist2d(a.pos, b.pos);
      if (d >= 0.46 || !a.up || !b.up) continue;
      const nx = d ? (b.pos[0] - a.pos[0]) / d : 1, ny = d ? (b.pos[1] - a.pos[1]) / d : 0, m = Math.min(0.03, 0.46 - d);
      b.pos[0] += nx * m; b.pos[1] += ny * m;
      this.world.resolve(b.pos);
    }
  }

  draw() {
    const { renderer: r, camera, player, combat, input, target } = this, batch = r.dynamic;
    r.resize();
    camera.width = r.canvas.clientWidth; camera.height = r.canvas.clientHeight;
    batch.clear();
    for (const c of this.everyone) c.draw(batch);
    combat.draw(batch);
    this.particles.draw(batch);
    this.#overlays(batch);

    // Shake moves the camera for this frame only
    const focus = camera.focus, s = combat.shake ** 2 * 0.22;
    camera.focus = [focus[0] + Math.sin(this.time * 71) * s, focus[1] + Math.sin(this.time * 93) * s, 0];
    const holes = [];
    if (this.wallView === "fade") {
      holes.push([player.pos[0], player.pos[1], 0.1, 2.3]);
      if (target) holes.push([target.point[0], target.point[1], target.body ? 0.1 : 0, 1.5]);
    }
    r.render(camera, {
      holes, grid: this.grid, cutHeight: this.wallView === "cut" ? 0.5 : 99,
      flashes: combat.flashes.map(f => [...f.pos, f.power * (1 - f.age / f.life)])
    });
    camera.focus = focus;
  }

  #overlays(batch) {
    const { player: p, target, combat, camera, input } = this, px = 1 / camera.zoom;
    const ring = (pos, size, color, z = 0.02) => batch.add("ring", [size, 0, 0], [0, size, 0], [0, 0, 1], [pos[0], pos[1], z], color, KIND.glow);
    if (this.marker) {
      const m = this.marker;
      m.age += 1 / 60;
      if (!p.path.length) this.marker = null;
      else {
        ring(m.pos, 0.42 + 0.06 * Math.sin(m.age * 7), m.run ? [1, 0.78, 0.3] : [0.95, 0.95, 0.95]);
        if (m.run) ring(m.pos, 0.7, [1, 0.78, 0.3]);
      }
    }
    const aiming = input.buttons.has(2) || (target?.body && target.body.up);
    if (target?.body) ring(target.body.pos, 0.85, [1, 1, 1]);
    if (!target || !p.up || p.throwing != null) return;
    if (this.priming) {
      const { dots, end } = combat.preview(p, target.point), w = Math.max(0.05, 2.5 * px);
      for (const d of dots) batch.box(d[0] - w / 2, d[1] - w / 2, d[2] - w / 2, d[0] + w / 2, d[1] + w / 2, d[2] + w / 2, [1, 1, 1], KIND.glow);
      ring(end, 0.5, [1, 1, 1]);
      batch.add("hoop", [6.4, 0, 0], [0, 6.4, 0], [0, 0, 1], [end[0], end[1], 0.02], [0.9, 0.9, 0.9], KIND.glow);
    } else if (aiming && p.weapon.mode !== "throw") {
      // Line of fire: bright as far as the shot gets, with a cube where a wall stops it short
      const eye = p.eye, d = combat.line(p, target), hit = combat.trace(eye, d, 90, p);
      const goal = target.body ? 90 : dist2d(eye, target.point), t = Math.min(hit?.t ?? 90, goal), end = mad(eye, d, t);
      const stopped = hit && !hit.body && hit.t < (target.body ? 90 : goal), w = Math.max(0.012, 1.2 * px), k = Math.max(0.09, 6 * px);
      const color = stopped ? [0.12, 0.12, 0.12] : [1, 1, 1];
      if (t > 0.9) for (let a = 0.9; a < t; a += 0.5) stick(batch, mad(eye, d, a), mad(eye, d, Math.min(t, a + 0.25)), w, color);
      if (stopped) batch.box(end[0] - k / 2, end[1] - k / 2, end[2] - k / 2, end[0] + k / 2, end[1] + k / 2, end[2] + k / 2, color, KIND.glow);
    }
  }
}

try {
  window.game = new Game(document.getElementById("view"));
} catch (e) {
  document.getElementById("error").textContent = e.message;
  throw e;
}
