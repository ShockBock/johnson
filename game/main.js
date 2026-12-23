import { Renderer, Batch, KIND } from "../engine/renderer.js";
import { Camera } from "../engine/camera.js";
import { Input } from "../engine/input.js";
import { Particles } from "../engine/particles.js";
import { mad, lerp, dist2d, clamp } from "../engine/math.js";
import { Character, STAND, CROUCH, PRONE, pathLength } from "./character.js";
import { Combat } from "./combat.js";
import { Battle } from "./battle.js";
import { weapon, explosive, UNARMED } from "./weapons.js";
import { apCost, canAim, chanceColor, isMelee, Sheet, SKILL } from "./rules.js";
import { person, PLAYER_COLORS } from "./people.js";
import { makeTown } from "./town.js";
import { Hud } from "./hud.js";
import { titleScreen, settingsScreen, folderScreen, exitGame } from "./title.js";
import { fallout2Status } from "./fallout2.js";
import { Sounds } from "./sounds.js";
import { CharacterScreen } from "./creation.js";
import { Inventory } from "./inventory.js";
import { calledShot, skilldex, optionsMenu } from "./panels.js";

const WALL_VIEWS = ["fade", "cut", "solid"];
const OUTLINE = { player: [0, 0.88, 0], friendly: [0, 0.88, 0], neutral: [0.94, 0.94, 0], hostile: [0.94, 0, 0] };
const SLOTS = ["10mm Pistol", "Hunting Rifle", "Assault Rifle", "Combat Shotgun", "Minigun", "Rocket Launcher", "Grenade (Frag)", "Plasma Rifle", "Sledgehammer", "Knife"];
const STANCE_AP = 2, INVENTORY_AP = 4, SKILL_USES = 3, EDGE = 6;
const RED = "#ff0000", WHITE = "#ffffff";
const WHY = { ap: "Not enough action points.", range: "Target out of range.", blocked: "Your aim is blocked." };

class Game {
  state = "title";         // "title", "create" or "play"
  wallView = "fade"; grid = true;
  cursor = "move";         // "move", "look" or "aim"
  paused = false;          // by the player, in real time
  offset = [0, 0, 0];      // camera panned away from the player
  marker = null;
  target = null;           // what the cursor is on: {point, body?}
  order = null;            // an attack waiting to be made: {target, place}
  screen = null;           // the open screen: {root, key(code)}
  uses = {};               // healing skills used since the last rest
  time = 0;
  fallout2 = { linked: false, path: null, problem: null };
  slots = SLOTS.map(weapon);
  #plan = null;            // the walk under the cursor
  #seen = new Set(); #look = 0;

  constructor(canvas) {
    this.renderer = new Renderer(canvas);
    this.camera = new Camera();
    this.input = new Input(canvas);
    this.battle = new Battle(this);
    this.sounds = new Sounds(this);
    this.player = new Character(0, 0, -Math.PI / 3, PLAYER_COLORS, { side: "player" });
    this.newTown(Number(new URLSearchParams(location.search).get("seed")) || undefined);
    this.hud = new Hud(this);
    this.ui = document.getElementById("ui");
    this.#controls();
    this.#fit();
    window.addEventListener("resize", () => this.#fit());
    this.sounds.buttons(this.ui);
    this.state = "title";
    this.checkFallout2().then(() => this.toTitle(true));
    let last = performance.now();
    const frame = now => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.step(dt);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  #fit() {
    const w = window.innerWidth, h = window.innerHeight, s = document.documentElement.style;
    s.setProperty("--page", Math.min(w / 640, h / 480));
    s.setProperty("--bar", clamp(Math.min(w / 660, h / 520), 0.5, 1.6));
  }

  /* ---- screens ---- */

  #show(screen) { this.screen = screen; this.ui.replaceChildren(...[this.state === "play" && this.hud.root, this.state === "play" && this.hud.tip, screen?.root].filter(Boolean)); }

  toTitle(first = false) {
    if (!first && this.state === "play") this.newTown();
    this.state = "title";
    this.beyondTitle = false;
    const show = () => this.#show(titleScreen({ status: this.fallout2, newGame: () => this.create(), link: () => this.linkFolder(() => this.toTitle()), settings: () => this.settings(), exit: exitGame }));
    show();
    if (!first) this.checkFallout2().then(changed => { if (changed && this.state === "title" && !this.beyondTitle) show(); });
  }

  settings() {
    this.beyondTitle = true;
    this.#show(settingsScreen({ status: this.fallout2, sounds: this.sounds, link: () => this.linkFolder(() => this.settings()), back: () => this.toTitle() }));
  }

  /** Look for the Fallout 2 folder, then go on to back(). */
  linkFolder(back) {
    this.beyondTitle = true;
    this.#show(folderScreen({ start: this.fallout2.path, cancel: back, done: async status => { this.fallout2 = status; await this.sounds.refresh(); back(); } }));
  }

  /** Is the linked folder still there? Resolves to whether that has changed. */
  async checkFallout2() {
    const was = this.fallout2;
    this.fallout2 = await fallout2Status();
    if (this.fallout2.linked && !this.sounds.names.size) await this.sounds.refresh();
    return was.linked !== this.fallout2.linked || was.problem !== this.fallout2.problem;
  }

  create() {
    if (!this.fallout2.linked) return;
    this.state = "create";
    this.#show(new CharacterScreen({ done: sheet => this.begin(sheet), cancel: () => this.toTitle(), refuse: () => this.sounds.ui("refuse") }));
  }

  /** Start playing with a character. */
  begin(sheet) {
    for (const w of this.slots) if (w) this.sounds.prepare(w);
    const p = this.player = new Character(...this.town.spawn, -Math.PI / 3, PLAYER_COLORS, { side: "player", sheet, weapon: this.slots[0] ?? UNARMED });
    this.state = "play";
    this.uses = {};
    this.paused = false; this.cursor = "move"; this.lastWeapon = UNARMED;
    this.arrive();
    this.#show(null);
    this.hud.lines.replaceChildren();
    this.log(p.name === "None" ? "Welcome." : "Welcome, " + p.name + ".");
  }

  /** On to another town with the same character. */
  travel() {
    if (this.battle.active) return this.log("You can't leave during combat.");
    this.newTown();
    this.arrive();
    this.log("You reach another town.");
  }

  arrive() {
    this.everyone[0] = this.player;
    Object.assign(this.player, { pos: [...this.town.spawn, 0], path: [], push: [0, 0], action: null, throwing: null, strike: null, sneaking: false });
    this.camera.focus = [...this.player.pos];
    this.offset = [0, 0, 0];
    this.order = this.marker = this.nextWeapon = null;
  }

  open(make) { this.#show(make()); }
  closePanel = () => this.#show(null);

  toggle(what) {
    if (this.state !== "play" || this.player.dead) return;
    if (what === "inventory" && this.battle.current) {
      if (!this.battle.playerMay) return;
      if (this.player.ap < INVENTORY_AP) return this.log(WHY.ap);
      this.player.ap -= INVENTORY_AP;
    }
    const close = this.closePanel;
    this.open(() => ({
      inventory: () => new Inventory(this, close),
      character: () => new CharacterScreen({ sheet: this.player.sheet, character: this.player, done: close }),
      skilldex: () => skilldex(this, close),
      options: () => optionsMenu(this, close)
    })[what]());
  }

  log(text) { this.hud?.log(text); if (this.state === "play") this.sounds.ui("message"); }

  /* ---- the world ---- */

  newTown(seed = 1 + Math.floor(Math.random() * 99999)) {
    this.seed = seed;
    const town = this.town = makeTown(seed);
    this.world = town.world;
    const batch = new Batch();
    for (const b of this.world.boxes) {
      const v = b.crate ? 0.6 : 0.66 + 0.05 * (b.z1 >= 2);
      batch.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, [v, v, v * 1.01], { x: KIND.wallX, y: KIND.wallY, corner: KIND.post, cross: KIND.cross }[b.run] ?? KIND.wall);
    }
    this.renderer.setWorld(batch, this.world.shade, this.world.w, this.world.h);
    this.particles = new Particles();
    this.combat = new Combat(this);
    this.battle.active = false; this.battle.order = [];
    this.everyone = [this.player, ...town.people.map(d => { const { colors, ...rest } = person(d.kind); return new Character(d.x, d.y, d.yaw, colors, rest); })];
    this.camera.focus = [...town.spawn, 0];
    this.order = this.marker = this.target = null;
    history.replaceState(null, "", "?seed=" + seed);
  }

  /** Combat began or ended: bystanders duck or get up. */
  fightChanged() {
    const { battle, player } = this;
    for (const c of this.everyone) if (c.side === "neutral" && !c.dead) c.setStance(battle.active && dist2d(c.pos, player.pos) < 20 ? CROUCH : STAND);
    if (!battle.active) { this.order = null; this.paused = false; if (this.cursor === "aim") this.cursor = "move"; }
    this.#look = 0;
  }

  /* ---- what the player can do ---- */

  equip(w) {
    const p = this.player;
    if (!w || p.dead) return;
    if (p.action) { this.nextWeapon = w; this.order = null; return; }   // finish this blow or burst first
    this.nextWeapon = null;
    if (w === p.weapon) return;
    this.lastWeapon = p.weapon;
    p.equip(w);
    this.sounds.ready(w, p.pos);
    this.order = null;
  }
  useSlot(i) { if (this.battle.playerMay) this.equip(this.slots[i]); }
  /** Put a weapon on a number key; it leaves the key it was on. */
  assign(i, w) {
    const old = this.slots.indexOf(w);
    this.sounds.ui(old === i ? "pickUp" : "putDown");
    if (old >= 0) this.slots[old] = null;
    if (old !== i) this.slots[i] = w;
  }

  apFor(aimed) { const p = this.player; return apCost(p.sheet, p.mode, aimed && canAim(p.sheet, p.mode)); }

  /** Next attack mode: first, first aimed, second, second aimed. */
  cycleMode() {
    const p = this.player;
    if (!p.aimed && canAim(p.sheet, p.mode) && !explosive(p.weapon, p.mode)) p.aimed = true;
    else { p.aimed = false; p.modeIndex = (p.modeIndex + 1) % p.weapon.modes.length; }
    this.order = null;
  }

  setStance(s) {
    const p = this.player, goal = p.stanceGoal === s ? STAND : s;
    if (!p.up || p.action) return;
    if (this.battle.current) {
      if (!this.battle.playerMay) return;
      if (p.ap < STANCE_AP) return this.log(WHY.ap);
      p.ap -= STANCE_AP;
    }
    p.setStance(goal);
  }

  aimCursor() { this.cursor = this.cursor === "aim" ? "move" : "aim"; }
  cycleCursor() { this.cursor = this.cursor === "move" ? "look" : this.cursor === "look" && this.battle.active ? "aim" : "move"; }
  cycleWalls() { this.wallView = WALL_VIEWS[(WALL_VIEWS.indexOf(this.wallView) + 1) % 3]; }
  toggleGrid() { this.grid = !this.grid; }

  toggleTurns() {
    if (this.battle.current && !this.battle.playerMay) return;
    this.battle.setTurns(!this.battle.turns);
    this.paused = false; this.order = null;
    this.log(this.battle.turns ? "Turn-based combat." : "Real-time combat. Space pauses.");
  }

  space() {
    if (this.battle.current) this.battle.endPlayerTurn();
    else this.paused = !this.paused;
  }

  useSkill(name) {
    const p = this.player, { battle } = this;
    if (battle.current && !battle.playerMay) return;
    if (name === "Sneak") { p.sneaking = !p.sneaking; return this.log(p.sneaking ? "You begin sneaking." : "You stop sneaking."); }
    if (battle.active) return this.log("You can't do that in combat.");
    if (p.hp >= p.sheet.maxHp && !(name === "Doctor" && p.hurts.size)) return this.log("You look healthy already.");
    if ((this.uses[name] ?? 0) >= SKILL_USES) return this.log("You've done all you can. Get some rest.");
    this.uses[name] = (this.uses[name] ?? 0) + 1;
    if (1 + Math.floor(Math.random() * 100) > Math.min(95, p.sheet.skill(SKILL[name]))) return this.log("You fail to do any healing.");
    if (name === "Doctor" && p.hurts.size) { p.hurts.clear(); this.log("You mend what was crippled."); }
    const n = Math.min(p.sheet.maxHp - p.hp, name === "Doctor" ? 4 + Math.floor(Math.random() * 7) : 1 + Math.floor(Math.random() * 5));
    p.hp += n;
    if (n) this.log(`You heal ${n} hit point${n === 1 ? "" : "s"}.`);
  }

  rest() {
    const p = this.player;
    if (this.battle.active) return this.log("You can't rest in combat.");
    if (this.everyone.some(c => c.side === "hostile" && !c.dead && dist2d(c.pos, p.pos) < 30 && this.world.sees(c.eye, [p.pos[0], p.pos[1], 1]))) return this.log("You can't rest with hostiles in sight.");
    const hours = Math.max(1, Math.ceil((p.sheet.maxHp - p.hp) / p.sheet.healing) * 3);
    p.hp = p.sheet.maxHp;
    this.uses = {};
    this.log(`You rest for ${hours} hour${hours === 1 ? "" : "s"}.`);
  }

  /* ---- orders by mouse ---- */

  #controls() {
    const { input } = this, playing = () => this.state === "play" && !this.screen && !this.player.dead;
    input.on.click = (x, y, double) => {
      if (!playing()) return;
      this.target = this.#pick();
      if (this.cursor === "aim") this.#aimClick();
      else if (this.cursor === "look") this.#describe();
      else this.#walkClick(double);
    };
    input.on.right = () => { if (playing()) this.cycleCursor(); };
    input.on.wheel = d => { if (this.state === "play") this.camera.wheel(d); };
    input.on.drag = (dx, dy) => { if (playing()) this.offset = mad(this.offset, this.camera.pan(dx, dy), 1); };
    const keys = {
      KeyI: () => this.toggle("inventory"), KeyC: () => this.toggle("character"), KeyS: () => this.toggle("skilldex"),
      Escape: () => this.toggle("options"), KeyO: () => this.toggle("options"),
      KeyN: () => this.cycleMode(), KeyM: () => this.cycleCursor(), KeyB: () => { if (this.battle.playerMay) this.equip(this.lastWeapon); },
      KeyA: () => { if (!this.battle.active) this.battle.start(this.player, true); },
      Space: () => this.space(), Enter: () => this.battle.tryEnd(), KeyT: () => this.toggleTurns(),
      KeyQ: () => this.setStance(CROUCH), KeyE: () => this.setStance(PRONE), KeyZ: () => this.rest(),
      KeyV: () => this.cycleWalls(), KeyG: () => this.toggleGrid(), Home: () => { this.offset = [0, 0, 0]; }
    };
    input.on.key = (code, e) => {
      if (this.screen) {
        if (code === "Space" && e.target.closest?.("button")) e.target.click();   // the page swallows Space
        else this.screen.key?.(code);
        return;
      }
      if (!playing()) return;
      const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
      if (digit) this.useSlot((Number(digit[1]) + 9) % 10);
      else if (keys[code]) { if (code === "Enter") e.preventDefault(); keys[code](); }
    };
  }

  #bodies(except) { return this.everyone.filter(b => b !== except && b.up).map(b => [b.pos[0], b.pos[1]]); }

  // What is under the cursor: a body if there is one, else the ground
  #pick() {
    const { input, camera } = this;
    if (!input.inside) return null;
    const { o, d } = camera.ray(input.x, input.y);
    let best = null, t = 1000;
    for (const b of this.everyone) {
      if (b === this.player || (b.dead && this.cursor === "aim")) continue;
      const hit = b.raycast(o, d, t);
      if (hit) { best = { point: hit.point, body: b }; t = hit.t; }
    }
    return best ?? { point: camera.ground(input.x, input.y) };
  }

  #walkClick(double) {
    const p = this.player, { battle } = this;
    this.order = null;
    if (double && p.path.length) { this.#run(); return; }   // the first click already set off
    if (!battle.playerMay || !p.up) return;
    const ground = this.camera.ground(this.input.x, this.input.y), route = p.route(this.world, ground, this.#bodies(p));
    if (route.length < 2) return;
    if (battle.current && pathLength(route) * p.stepCost > p.ap + 0.01) return this.log(WHY.ap);
    p.follow(route, double);
    const end = p.path.at(-1);
    this.marker = end ? { pos: end, age: 0 } : null;
  }

  #run() {
    const p = this.player;
    if (p.hurts.has("leg") || (this.battle.current && p.stanceGoal)) return;
    p.running = true;
    p.stanceGoal = STAND;
    if (p.sneaking) this.useSkill("Sneak");
  }

  #aimClick() {
    const p = this.player, t = this.target, { battle, combat } = this;
    if (!t || !battle.playerMay || !p.up) return;
    const target = t.body ? { body: t.body } : { point: [t.point[0], t.point[1], 0] }, info = combat.judge(p, target);
    if (info.reason === "target") return;
    if (info.reason && (battle.turns || !battle.active || info.reason === "blocked" || !t.body)) {
      if (!(info.reason === "range" && isMelee(p.mode) && !battle.current)) return this.log(WHY[info.reason]);
    }
    if (t.body && p.aimed && canAim(p.sheet, p.mode)) {
      this.open(() => calledShot(this, t.body, this.closePanel, place => { this.sounds.ui("calledShot"); this.closePanel(); this.order = { target, place }; this.#carryOut(); }));
      return;
    }
    this.order = { target, place: null };
    this.#carryOut();
  }

  // Try to make the ordered attack. In real time it waits for action points, walks up for melee, and is repeated until the target drops
  #carryOut() {
    const o = this.order, p = this.player, { battle } = this;
    if (!o || p.action || this.paused || !battle.playerMay) return;
    if (!p.up) return;
    const body = o.target.body, info = this.combat.judge(p, o.target, { place: o.place });
    if (info.ok) {
      const repeat = !battle.turns && body && body.side === "hostile" && !explosive(p.weapon, p.mode);
      this.combat.attack(p, o.target, info);
      if (!repeat || battle.current) this.order = null;
      return;
    }
    if (battle.current || info.reason === "target" || !body) {
      if (info.reason !== "target") this.log(WHY[info.reason]);
      this.order = null;
    } else if (info.reason === "ap") p.aimAt([body.pos[0], body.pos[1], 1.1], 0.3);
    else if (isMelee(p.mode)) {
      if (!p.path.length || dist2d(o.goal ?? [1e9, 0], body.pos) > 0.5) {
        o.goal = [...body.pos];
        const route = p.route(this.world, body.pos, this.everyone.filter(b => b !== p && b !== body && b.up).map(b => b.pos.slice(0, 2)));
        if (route.length < 2) { this.order = null; return this.log("You can't get there."); }
        p.follow(route, !p.sneaking);
      }
    } else { this.log(WHY[info.reason]); this.order = null; }
  }

  #describe() {
    const c = this.target?.body;
    if (!c) return;
    const share = c.hp / c.sheet.maxHp, health = c.dead ? "dead" : share >= 1 ? "unhurt" : share > 0.6 ? "wounded" : share > 0.25 ? "badly wounded" : "almost dead";
    this.log(`You see: ${c.name}, ${health}${c.dead || c.weapon === UNARMED ? "" : ", " + c.weapon.name}.`);
  }

  /* ---- every frame ---- */

  step(dt) {
    this.time += dt;
    const { player, camera, combat, battle } = this, playing = this.state === "play";
    if (!playing) this.#drift(dt);
    else {
      const frozen = this.paused || (this.screen && !player.dead), sim = frozen ? 0 : dt;
      this.target = this.screen ? null : this.#pick();
      if (sim) {
        if (player.running && player.sneaking) this.useSkill("Sneak");
        if (this.nextWeapon && !player.action) this.equip(this.nextWeapon);
        this.#carryOut();
        battle.update(sim);
        for (const c of this.everyone) c.update(sim, this.world, !!battle.current);
        this.#keepApart();
        combat.update(sim);
        this.particles.update(sim);
      }
      this.#death(dt);
      this.#outlineSight(dt);
      this.#scroll(dt);
      this.hud.update();
    }
    camera.update(dt);
    this.draw();
    if (playing) this.#cursorTip();
  }

  // Behind the title the camera wanders over the town
  #drift(dt) {
    const t = this.time * 0.05, [x, y] = this.town.spawn, ease = 1 - Math.exp(-dt);
    this.camera.focus = [lerp(this.camera.focus[0], x + Math.sin(t) * 14, ease), lerp(this.camera.focus[1], y + Math.sin(t * 1.6) * 9, ease), 0];
    for (const c of this.everyone) if (c !== this.player) c.update(dt, this.world);
  }

  #death(dt) {
    if (!this.player.dead) { this.deadFor = 0; return; }
    const was = this.deadFor;
    this.deadFor += dt;
    if (was < 2.5 && this.deadFor >= 2.5) {
      const root = document.createElement("button");
      root.className = "screen dead";
      root.textContent = "You are dead";
      root.onclick = () => this.toTitle();
      this.#show({ root, key: () => this.toTitle() });
    }
  }

  // During combat, who gets an outline: anyone in view, and dimly anyone close enough to be heard
  #outlineSight(dt) {
    if ((this.#look -= dt) > 0) return;
    this.#look = 0.12;
    this.#seen.clear();
    const p = this.player, r = this.camera.reach() + 2;
    if (this.battle.active) for (const c of this.everyone) {
      if (c.dead || dist2d(c.pos, this.camera.focus) > r) continue;
      c.visible = c === p || c.spots.some(s => this.world.sees(p.eye, s));
      if (c.visible || dist2d(c.pos, p.pos) < 2 + p.sheet.stat(1)) this.#seen.add(c);
    }
  }

  #scroll(dt) {
    const { input, camera, player } = this, k = 13 * dt / camera.zoom * 52, held = c => input.held.has(c) && !this.screen ? 1 : 0;
    const edge = input.inside && !this.screen && !input.buttons.size, w = window.innerWidth, h = window.innerHeight;
    const px = clamp(held("ArrowRight") - held("ArrowLeft") + (edge ? (input.x >= w - EDGE) - (input.x < EDGE) : 0), -1, 1);
    const py = clamp(held("ArrowUp") - held("ArrowDown") + (edge ? (input.y < EDGE) - (input.y >= h - EDGE) : 0), -1, 1);
    if (px || py) this.offset = [this.offset[0] + (camera.right[0] * px + Math.sin(Math.PI / 6) * py) * k, this.offset[1] + (camera.right[1] * px + Math.cos(Math.PI / 6) * py) * k, 0];
    const ease = 1 - Math.exp(-(input.buttons.has(1) ? 40 : 7) * dt);
    for (const a of [0, 1]) {
      this.offset[a] = clamp(this.offset[a], -5 - player.pos[a], (a ? this.world.h : this.world.w) + 5 - player.pos[a]);
      camera.focus[a] = lerp(camera.focus[a], player.pos[a] + this.offset[a], ease);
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
    const { renderer: r, camera, player, combat } = this, batch = r.dynamic, playing = this.state === "play";
    r.resize();
    camera.width = r.canvas.clientWidth; camera.height = r.canvas.clientHeight;
    batch.clear();
    r.marked.clear();
    for (const c of this.everyone) {
      if (c === player && !playing) continue;
      c.draw(batch);
      if (playing && this.#seen.has(c) && !c.dead) {
        const color = OUTLINE[c.side].map(v => v * (c.visible ? 1 : 0.4));
        c.draw({ add: (mesh, x, y, z, o, _, kind) => r.marked.add(mesh, x, y, z, o, color, kind) });
      }
    }
    combat.draw(batch);
    this.particles.draw(batch);
    if (playing) this.#overlays(batch);

    // Shake moves the camera for this frame only
    const focus = camera.focus, s = combat.shake ** 2 * 0.22;
    camera.focus = [focus[0] + Math.sin(this.time * 71) * s, focus[1] + Math.sin(this.time * 93) * s, 0];
    r.render(camera, {
      egg: this.wallView === "fade" && playing ? [player.pos[0], player.pos[1], 0, 1.75] : null, grid: this.grid && playing, cutHeight: this.wallView === "cut" ? 0.5 : 99, time: this.time,
      flashes: combat.flashes.map(f => [...f.pos, f.power * (1 - f.age / f.life)])
    });
    camera.focus = focus;
  }

  // The walk the cursor points at, worked out again when the cursor or the player has moved
  #walkPlan() {
    const p = this.player, g = this.target.point, old = this.#plan;
    if (old && dist2d(old.to, g) < 0.05 && dist2d(old.from, p.pos) < 0.05 && this.time - old.time < 1) return old;
    const route = p.route(this.world, g, this.#bodies(p));
    return this.#plan = { to: [...g], from: [...p.pos], time: this.time, route, cost: pathLength(route) * p.stepCost };
  }

  // The number or X beside the cursor, and the cursor itself
  #cursorTip() {
    const { battle, combat, player: p, target: t, input, renderer } = this;
    let tip = null, css = this.cursor === "look" ? "help" : this.cursor === "aim" ? "crosshair" : "pointer";
    if (t && !p.dead && !this.screen) {
      if (t.body && !t.body.dead && (this.cursor === "aim" || (t.body.side === "hostile" && this.cursor === "move"))) {
        const info = combat.judge(p, { body: t.body });
        tip = info.ok || (info.reason === "ap" && !battle.turns) ? { text: info.chance + "%", color: chanceColor(info.chance) } : { text: "X", color: RED };
      } else if (this.cursor === "aim") {
        if (!t.body && explosive(p.weapon, p.mode) && !combat.judge(p, t).ok) tip = { text: "X", color: RED };
      } else if (this.cursor === "move" && battle.current === p && battle.playerMay) {
        const { route, cost } = this.#walkPlan();
        tip = route.length > 1 && cost <= p.ap + 0.01 ? { text: String(Math.ceil(cost - 0.01)), color: WHITE } : { text: "X", color: RED };
      }
    }
    if (renderer.canvas.style.cursor !== css) renderer.canvas.style.cursor = css;
    this.hud.point(tip, input.x, input.y);
  }

  #overlays(batch) {
    const { player: p, target, combat, camera, battle } = this;
    const ring = (pos, size, color, z = 0.02) => batch.add("ring", [size, 0, 0], [0, size, 0], [0, 0, 1], [pos[0], pos[1], z], color, KIND.glow);
    if (this.marker) {
      const m = this.marker;
      m.age += 1 / 60;
      if (!p.path.length || this.order) this.marker = null;
      else {
        const color = p.running ? [1, 0.78, 0.3] : [0.95, 0.95, 0.95];
        ring(m.pos, 0.42 + 0.06 * Math.sin(m.age * 7), color);
        if (p.running) ring(m.pos, 0.7, color);
      }
    }
    if (this.order?.target.body) ring(this.order.target.body.pos, 0.95, [0.94, 0, 0]);
    if (!target || !p.up) return;
    if (target.body) ring(target.body.pos, 0.85, [1, 1, 1]);
    else if (this.cursor === "move" && battle.playerMay) ring(target.point, 0.6, [0.75, 0.2, 0.12]);
    if (this.cursor !== "aim" || p.action || !battle.playerMay || !explosive(p.weapon, p.mode)) return;
    const at = target.body ? target.body.pos : target.point, info = combat.judge(p, target.body ? { body: target.body } : { point: at });
    if (info.reason && info.reason !== "ap") return;
    let end = at;
    if (p.mode.kind === "throw") {
      const throwPlan = combat.preview(p, at), w = Math.max(0.05, 2.5 / camera.zoom);
      for (const d of throwPlan.dots) batch.box(d[0] - w / 2, d[1] - w / 2, d[2] - w / 2, d[0] + w / 2, d[1] + w / 2, d[2] + w / 2, [1, 1, 1], KIND.glow);
      end = throwPlan.end;
    }
    const r = p.mode.kind === "throw" ? 5 : 7;
    batch.add("hoop", [r, 0, 0], [0, r, 0], [0, 0, 1], [end[0], end[1], 0.02], [0.9, 0.9, 0.9], KIND.glow);
  }
}

try {
  window.game = new Game(document.getElementById("view"));
} catch (e) {
  document.getElementById("error").textContent = e.message;
  throw e;
}
