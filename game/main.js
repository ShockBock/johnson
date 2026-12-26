import { Renderer, Batch, KIND, GROUND, wallKind, mark } from "../engine/renderer.js";
import { Camera } from "../engine/camera.js";
import { Input } from "../engine/input.js";
import { DROP, STOREY, FLIGHT } from "../engine/world.js";
import { Particles } from "../engine/particles.js";
import { mad, lerp, dist2d, apart, clamp, smooth } from "../engine/math.js";
import { Character, STAND, CROUCH, PRONE, pathLength, cutPath } from "./character.js";
import { Combat } from "./combat.js";
import { Battle, RELOAD_AP } from "./battle.js";
import { explosive, drawWeapon, UNARMED } from "./weapons.js";
import { Bag } from "./bag.js";
import { apCost, canAim, chanceColor, isMelee, Sheet, SKILL } from "./rules.js";
import { person, startingBag, PLAYER_COLORS } from "./people.js";
import { makeTown } from "./town.js";
import { makeVault } from "./vault.js";
import { Cutaway } from "./cutaway.js";
import { drawStoreys } from "./storeys.js";
import { slideDoors } from "./doors.js";
import { loadTiles } from "../engine/tiles.js";
import { Hud } from "./hud.js";
import { sunAt, LAMPS, START, HOUR, hourOf } from "./sun.js";
import { titleScreen, settingsScreen, changesScreen, folderScreen, exitGame } from "./title.js";
import { fallout2Status } from "./fallout2.js";
import { Sounds } from "./sounds.js";
import { CharacterScreen } from "./creation.js";
import { Inventory, Loot } from "./inventory.js";
import { calledShot, skilldex, optionsMenu } from "./panels.js";

const OUTLINE = { player: [0, 0.88, 0], friendly: [0, 0.88, 0], neutral: [0.94, 0.94, 0], hostile: [0.94, 0, 0] };
const STANCE_AP = 2, INVENTORY_AP = 4, LOOT_AP = 3, LOOT_REACH = 1.5, STOOP = 0.32, SKILL_USES = 3, EDGE = 6;
const RED = "#ff0000", YELLOW = "#fcfc00", WHITE = "#ffffff";
const SETS = { urban: ["goth_conc/goth_conc.json", "red_brick/red_brick.json", "desert/desert.json", "road/road.json", "curb/curb.json", "wood_floor/wood_floor.json", "cement_floor/cement_floor.json"], vault: ["caves/caves.json", "vault/vault.json", "elevator/elevator.json"] };   // of tiles
const WHY = { ap: "Not enough action points.", range: "Target out of range.", blocked: "Your aim is blocked.", ammo: "Out of ammo." };

class Game {
  state = "title";         // "title", "create" or "play"
  grid = false;
  showFps = true;
  cursor = "move";         // "move", "look" or "aim"
  paused = false;          // by the player, in real time
  offset = [0, 0, 0];      // camera panned away from the player
  marker = null;
  target = null;           // what the cursor is on: {point, body?}
  order = null;            // an attack waiting to be made: {target, place, weapon}
  looting = null;          // on the way to go through this body or pile
  drops = [];              // things on the ground: {name, pos, bag}
  screen = null;           // the open screen: {root, key(code)}
  uses = {};               // healing skills used since the last rest
  time = 0;                // seconds the page has run
  clock = START;           // date and time in the game, in milliseconds (see sun.js)
  fallout2 = { linked: false, path: null, problem: null };
  tiles = {};              // for each kind of place, see #loadTiles
  #loading = {};
  #plan = null;            // the walk under the cursor
  #seen = new Set(); #look = 0; #fidget = 2;

  constructor(canvas) {
    this.renderer = new Renderer(canvas);
    this.camera = new Camera();
    this.input = new Input(canvas);
    this.battle = new Battle(this);
    this.sounds = new Sounds(this);
    this.player = new Character(0, 0, -Math.PI / 3, PLAYER_COLORS, { side: "player" });
    const query = new URLSearchParams(location.search), seed = k => Number(query.get(k)) || undefined;
    this.settle("urban", seed("seed"));
    this.#loadTiles("urban").then(() => { if (!this.underground) this.#draw(); }, e => console.error(e));   // until then walls are plain
    if (query.has("vault")) this.#loadTiles("vault").then(() => { this.settle("vault", seed("vault")); if (this.state === "play") this.arrive(); }, e => console.error(e));
    this.hud = new Hud(this);
    this.ui = document.getElementById("ui");
    this.#controls();
    this.#fit();
    window.addEventListener("resize", () => this.#fit());
    this.sounds.buttons(this.ui);
    this.state = "title";
    this.checkFallout2().then(() => this.toTitle(true));
    let last = performance.now(), since = last, frames = 0;
    const frame = now => {
      frames++;
      if (now - since >= 500) { this.hud.rate(Math.round(frames * 1000 / (now - since))); since = now; frames = 0; }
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
    const bar = clamp(Math.min(w / 660, h / 520), 0.5, 1.6);
    s.setProperty("--bar", bar);
    s.setProperty("--clear", (w - 650 * bar) / 2 < 110 ? 84 * bar + "px" : "0px");   // the frame rate goes above the interface bar where there is no room beside it
  }

  /* ---- screens ---- */

  #show(screen) { this.screen = screen; this.ui.replaceChildren(...[this.state === "play" && this.hud.root, this.state === "play" && this.hud.tip, this.state === "play" && this.showFps && this.hud.fps, screen?.root].filter(Boolean)); }

  toTitle(first = false) {
    if (!first && this.state === "play") this.settle("urban");
    this.state = "title";
    this.beyondTitle = false;
    this.sounds.music.at("title");
    const show = () => this.#show(titleScreen({ status: this.fallout2, newGame: () => this.create(), link: () => this.linkFolder(() => this.toTitle()), settings: () => this.settings(), changes: () => this.changes(), exit: () => { this.sounds.music.at(null); exitGame(); } }));
    show();
    if (!first) this.checkFallout2().then(changed => { if (changed && this.state === "title" && !this.beyondTitle) show(); });
  }

  settings() {
    this.beyondTitle = true;
    this.#show(settingsScreen({ status: this.fallout2, sounds: this.sounds, link: () => this.linkFolder(() => this.settings()), back: () => this.toTitle() }));
  }

  changes() {
    this.beyondTitle = true;
    this.#show(changesScreen({ back: () => this.toTitle() }));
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
    const p = this.player = new Character(...this.place.spawn, -Math.PI / 3, PLAYER_COLORS, { side: "player", sheet, bag: startingBag() });
    this.sounds.prepare(p.weapon);
    this.state = "play";
    this.uses = {};
    this.clock = START;
    this.paused = false; this.cursor = "move";
    this.arrive();
    this.#show(null);
    this.hud.lines.replaceChildren();
    this.log(p.name === "None" ? "Welcome to Project Johnson." : "Welcome to Project Johnson, " + p.name + ".");
  }

  /** On to another place with the same character: "urban" or "vault". */
  async travel(kind) {
    if (this.battle.active) return this.log("You can't leave during combat.");
    if (kind === "vault" && !this.tiles.vault) {
      this.log("You look for a vault.");
      const { place, player } = this;
      try { await this.#loadTiles("vault"); } catch (e) { console.error(e); return this.log("You can't find one."); }
      if (this.place !== place || this.player !== player || this.state !== "play" || this.player.dead || this.battle.active) return;   // things have moved on
    }
    this.settle(kind);
    this.arrive();
    this.log(kind === "vault" ? "The vault door closes behind you." : "You reach another town.");
  }

  /** The textured tiles of a kind of place, loaded when first needed. */
  #loadTiles(kind) {
    return this.#loading[kind] ??= loadTiles(this.renderer, SETS[kind].map(f => new URL("../assets/" + f, import.meta.url).href))
      .then(tiles => { this.tiles[kind] = tiles; }, e => { this.#loading[kind] = null; throw e; });
  }

  arrive() {
    this.sounds.music.at(this.underground ? "vault" : "urban");
    this.everyone[0] = this.player;
    Object.assign(this.player, { pos: [...this.place.spawn, this.world.floor(...this.place.spawn)], path: [], push: [0, 0], action: null, throwing: null, strike: null, sneaking: false });
    this.camera.focus = [...this.place.spawn, 0];
    this.offset = [0, 0, 0];
    this.order = this.marker = this.looting = this.stooping = null;
    this.player.anim.gesture = null;
    this.swapNext = false;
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

  /** Make a place, "urban" or "vault", and put the people in it. A vault needs the tiles to be loaded. */
  settle(kind, seed = 1 + Math.floor(Math.random() * 99999)) {
    this.seed = seed;
    const vault = kind === "vault", place = this.place = vault ? makeVault(seed) : makeTown(seed);
    this.world = place.world;
    this.underground = vault;
    if (vault) this.sounds.prepareDoors();
    this.#draw();
    this.particles = new Particles();
    this.particles.floor = (x, y, z) => this.world.floor(x, y, z);
    this.particles.hides = p => this.hides(p);
    this.particles.strike = (p, step) => this.combat.strike(p, step);
    this.particles.splat = p => this.combat.drop(p);
    this.drops = [];
    this.combat = new Combat(this);
    this.battle.active = false; this.battle.order = [];
    this.everyone = [this.player, ...place.people.map(d => { const { colors, ...rest } = person(d.kind); const c = new Character(d.x, d.y, d.yaw, colors, rest); c.pos[2] = d.z ?? 0; return c; })];
    for (const c of this.everyone) c.pos[2] = this.world.floor(...c.pos);
    this.camera.focus = [...place.spawn, 0];
    this.cutaway = new Cutaway(this.world, place.buildings ?? []);
    this.order = this.marker = this.target = null;
    history.replaceState(null, "", (vault ? "?vault=" : "?seed=") + seed);
  }

  /** Hand all that doesn't move to the renderer. */
  #draw() {
    const { world, place, underground: vault } = this, batch = new Batch(), tiles = this.tiles[vault ? "vault" : "urban"];
    const block = ({ storey: k, x, y, x0 = x, y0 = y }) => k ? world.storeys[k].block[world.cell(Math.floor(x0 + 1e-6), Math.floor(y0 + 1e-6))] : 0;   // what is shown or hidden together
    if (tiles) for (const t of place.tiles) { batch.group = block(t); tiles.add(batch, t.name, t.x, t.y, t.z ?? 0, t.turns, t.kind, t.tint, 1, t.short, t.pillar); }
    batch.group = 0;
    drawStoreys(batch, world);
    for (const b of world.props) if (b.color) batch.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, b.color, b.glow ? KIND.glow : KIND.solid);
    if (!vault) for (const b of world.boxes) {
      if (b.prop || b.slab || b.step || b.rail || (tiles && b.tall)) continue;
      batch.group = block(b);
      const v = b.crate ? 0.75 : 0.9;
      batch.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, [v, v, v], wallKind(b));
    }
    batch.group = 0;
    if (tiles && place.ground) {
      const { object } = batch, ground = [], covered = new Uint8Array(world.w * world.h);
      batch.object = GROUND;
      for (const g of place.ground) {
        covered[world.cell(g.i, g.j)] = 1;
        if (tiles.isSquare(g.name)) tiles.square(ground, g.name, g.i, g.j, g.heights ?? [g.z, g.z, g.z, g.z]);
        else tiles.add(batch, g.name, g.i + 0.5, g.j + 0.5, g.z ?? g.heights[0], 0, KIND.solid);
      }
      batch.object = object;
      // Indoors: on the ground whole tiles, above it on top of the slabs, as large as those are
      const floors = new Map(place.floors.map(f => [f.storey * world.w * world.h + world.cell(f.i, f.j), f.name]));
      for (const f of place.floors) if (!f.storey) { covered[world.cell(f.i, f.j)] = 1; tiles.square(ground, f.name, f.i, f.j, [0, 0, 0, 0]); }
      for (const b of world.boxes) if (b.slab) {
        const i = Math.floor(b.x0 + 1e-6), j = Math.floor(b.y0 + 1e-6), name = floors.get(b.storey * world.w * world.h + world.cell(i, j));
        if (name) tiles.square(ground, name, i, j, [b.z1, b.z1, b.z1, b.z1], block(b), [b.x0 - i, b.y0 - j, b.x1 - i, b.y1 - j]);
      }
      return this.renderer.setWorld(batch, world, DROP, false, tiles.maps, ground, covered);
    }
    for (const c of world.curbs()) batch.box(c.x0, c.y0, -DROP, c.x1, c.y1, 0.003, [0.8, 0.8, 0.8]);
    this.renderer.setWorld(batch, world, DROP, vault, tiles?.maps);
  }

  /** Combat began or ended: bystanders duck or get up. */
  fightChanged() {
    const { battle, player } = this;
    for (const c of this.everyone) if (c.side === "neutral" && !c.dead) c.setStance(battle.active && dist2d(c.pos, player.pos) < 20 ? CROUCH : STAND);
    if (!battle.active) { this.order = null; this.paused = false; if (this.cursor === "aim") this.cursor = "move"; }
    this.#look = 0;
  }

  /* ---- what the player can do ---- */

  /** Put something from the bag in a hand, or null for nothing. */
  hold(entry, hand) {
    const p = this.player, { active } = p.bag;
    p.wield(entry, hand);
    p.bag.active = active;
    this.order = null;
    if (entry) this.sounds.ready(entry.item, p.pos);
  }

  swapHands() {
    const p = this.player;
    if (p.dead || !this.battle.playerMay && !p.action) return;
    this.order = null;
    if (p.action) { this.swapNext = !this.swapNext; return; }   // finish this blow or burst first
    this.swapNext = false;
    const hand = 1 - p.bag.active;
    p.wield(p.bag.hands[hand], hand);
    this.sounds.ready(p.weapon, p.pos);
  }

  /** The button with the weapon on it: aim, or reload when it is set to that. */
  useWeapon() { if (this.player.reloading) this.reload(); else this.aimCursor(); }

  reload() {
    const p = this.player, { bag } = p, held = bag.held;
    if (!held?.item.capacity || p.action || !this.battle.playerMay) return;
    if (held.loaded >= held.item.capacity) return this.log("It's already loaded.");
    if (!bag.canLoad(held)) return this.log(held.loaded ? "You have no more of this ammo." : "You have no ammo for it.");
    if (this.battle.active) {
      if (p.ap < RELOAD_AP) return this.log(WHY.ap);
      p.ap -= RELOAD_AP;
    }
    bag.load(held);
    p.reloading = false;
    this.sounds.ready(p.weapon, p.pos);
  }

  /** Use up one of something that heals. */
  useItem(entry) {
    const p = this.player, [min, max] = entry.item.heal, n = Math.min(p.sheet.maxHp - p.hp, min + Math.floor(Math.random() * (max - min + 1)));
    if (n <= 0) return this.log("You look healthy already.");
    p.bag.remove(entry, 1);
    p.hp += n;
    p.anim.play("use");
    this.log(`You gain ${n} hit point${n === 1 ? "" : "s"}.`);
  }

  /** Leave a thrown weapon on the ground. */
  drop(what, pos) {
    const near = this.drops.find(d => apart(d.pos, pos, 1.5) < 0.5), d = near ?? { name: "Ground", pos: [...pos], bag: new Bag() };
    if (!near) { d.pos[2] = this.world.floor(...d.pos); this.world.resolve(d.pos); this.drops.push(d); }
    d.bag.add(what);
  }

  apFor(aimed) { const p = this.player; return apCost(p.sheet, p.mode, aimed && canAim(p.sheet, p.mode)); }

  /** Next attack mode: first, first aimed, second, second aimed, reload. */
  cycleMode() {
    const p = this.player, held = p.bag.held, all = [];
    p.weapon.modes.forEach((m, i) => { all.push([i, false, false]); if (canAim(p.sheet, m) && !explosive(p.weapon, m)) all.push([i, true, false]); });
    if (held && p.bag.canLoad(held)) all.push([0, false, true]);
    const at = all.findIndex(([i, aimed, reload]) => reload === p.reloading && (reload || (i === p.modeIndex && aimed === p.aimed)));
    [p.modeIndex, p.aimed, p.reloading] = all[(at + 1) % all.length];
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
    if (this.everyone.some(c => c.side === "hostile" && !c.dead && dist2d(c.pos, p.pos) < 30 && this.world.sees(c.eye, [p.pos[0], p.pos[1], p.pos[2] + 1]))) return this.log("You can't rest with hostiles in sight.");
    const hours = Math.max(1, Math.ceil((p.sheet.maxHp - p.hp) / p.sheet.healing) * 3);
    p.hp = p.sheet.maxHp;
    this.uses = {};
    this.clock += hours * HOUR;
    this.log(`You rest for ${hours} hour${hours === 1 ? "" : "s"}.`);
  }

  /* ---- orders by mouse ---- */

  #controls() {
    const { input } = this, playing = () => this.state === "play" && !this.screen && !this.player.dead;
    input.on.click = (x, y, double) => {
      if (!playing()) return;
      this.target = this.#pick();
      if (this.cursor === "aim") this.#aimClick();
      else if (this.target?.loot) this.#lootClick(double);
      else if (this.cursor === "look") this.#describe();
      else this.#walkClick(double);
    };
    input.on.right = () => { if (playing()) this.cycleCursor(); };
    input.on.wheel = d => { if (this.state === "play") this.camera.wheel(d); };
    input.on.drag = (dx, dy) => { if (playing()) this.offset = mad(this.offset, this.camera.pan(dx, dy), 1); };
    const keys = {
      KeyI: () => this.toggle("inventory"), KeyC: () => this.toggle("character"), KeyS: () => this.toggle("skilldex"),
      Escape: () => this.toggle("options"), KeyO: () => this.toggle("options"),
      KeyN: () => this.cycleMode(), KeyM: () => this.cycleCursor(), KeyB: () => this.swapHands(), KeyR: () => this.reload(),
      KeyA: () => { if (!this.battle.active) this.battle.start(this.player, true); },
      Space: () => this.space(), Enter: () => this.battle.tryEnd(), KeyT: () => this.toggleTurns(),
      KeyQ: () => this.setStance(CROUCH), KeyE: () => this.setStance(PRONE), KeyZ: () => this.rest(),
      KeyG: () => this.toggleGrid(), Home: () => { this.offset = [0, 0, 0]; }
    };
    input.on.key = (code, e) => {
      if (this.screen) {
        if (code === "Space" && e.target.closest?.("button")) e.target.click();   // the page swallows Space
        else this.screen.key?.(code);
        return;
      }
      if (!playing()) return;
      if (keys[code]) { if (code === "Enter") e.preventDefault(); keys[code](); }
    };
  }

  #bodies(except) { return this.everyone.filter(b => b !== except && b.up).map(b => b.pos); }

  /** Is a point on a storey that is not shown? */
  hides(p) { return !this.cutaway.shows(this.world.blockAt(...p)); }

  // The floor, stairs or ground under the cursor, as {t, point, flight}
  #ground() { const { o, d } = this.camera.ray(this.input.x, this.input.y); return this.world.look(o, d, b => this.cutaway.shows(b)); }

  // Where to walk for a click there. Stairs lead to their other end
  #goal({ point, flight }) {
    if (!flight) return point;
    const { world } = this, [x, y, z] = this.player.pos, on = world.storeyAt(x, y, z) > flight.storey ? -1 : FLIGHT, [[i, j]] = world.steps(flight, on, on);
    return [i + 0.5, j + 0.5, (flight.storey + (on > 0 ? 1 : 0)) * STOREY];
  }

  // What is under the cursor: a body if there is one, else the ground
  #pick() {
    const { input, camera } = this;
    if (!input.inside) return null;
    const { o, d } = camera.ray(input.x, input.y);
    const ground = this.#ground(), under = ground.t + 0.6;   // those under a floor that is shown can't be picked, unless they are in plain sight of the player
    let best = null, t = 1000;
    for (const b of this.everyone) {
      if (b === this.player || (b.dead && this.cursor === "aim")) continue;
      if (this.hides(b.pos)) continue;
      const hit = b.raycast(o, d, b.visible && this.#seen.has(b) ? t : Math.min(t, under));
      if (hit) { best = { point: hit.point, body: b }; t = hit.t; }
    }
    if (best && this.cursor !== "aim" && !best.body.up) best.loot = best.body;
    if (best) return best;
    return { ...ground, loot: this.cursor === "aim" ? null : this.drops.find(d => apart(d.pos, ground.point) < 0.45) };
  }

  // Go through the body or pile under the cursor, walking up to it first
  #lootClick(double) {
    const p = this.player, { battle } = this, what = this.target.loot;
    if (this.cursor === "look" && this.target.body) this.#describe();
    if (double && p.path.length && this.looting === what) { this.#run(); return; }   // the first click already set off
    if (!battle.playerMay || !p.up) return;
    this.order = this.marker = null;
    p.stop();
    this.looting = what;
    if (this.#lootReach(what)) return;
    const all = p.route(this.world, what.pos, this.#bodies(p)), route = cutPath(all, Math.max(0, pathLength(all) - LOOT_REACH * 0.6));
    if (battle.current && pathLength(route) * p.stepCost + LOOT_AP > p.ap + 0.01) this.looting = null;   // too far for now: go as near as can be
    if (!this.#walk(route, double)) return;
    if (!p.path.length) { this.looting = null; this.log("You can't get there."); }
  }
  #lootReach(what) { const { pos } = this.player; return apart(pos, what.pos) < LOOT_REACH && this.world.sees([pos[0], pos[1], pos[2] + 1.2], [what.pos[0], what.pos[1], what.pos[2] + 0.3]); }

  #lootNow() {
    const what = this.looting, p = this.player, { battle } = this;
    if (!what || p.path.length || p.action || !p.up) return;
    this.looting = null;
    if (what.up) return this.log(what.name + " is back on their feet.");
    if (!this.#lootReach(what)) return this.log("You can't reach that.");
    if (battle.active) {
      if (!battle.playerMay) return;
      if (p.ap < LOOT_AP - 0.01) return this.log(WHY.ap);
      p.ap = Math.max(0, p.ap - LOOT_AP);
    }
    p.yaw = Math.atan2(what.pos[1] - p.pos[1], what.pos[0] - p.pos[0]);
    p.anim.play("pickup");
    this.stooping = { what, left: STOOP };
  }

  // Bent down to a body: once there, see what it has
  #stoop(dt) {
    const s = this.stooping;
    if (!s || (s.left -= dt) > 0) return;
    this.stooping = null;
    const { what } = s;
    if (this.player.up && !what.up) this.open(() => new Loot(this, what, () => { this.drops = this.drops.filter(d => d.bag.entries.length); this.closePanel(); }));
  }

  #walkClick(double) {
    const p = this.player, { battle } = this;
    this.order = this.looting = null;
    if (double && p.path.length) { this.#run(); return; }   // the first click already set off
    if (!battle.playerMay || !p.up) return;
    const route = p.route(this.world, this.#goal(this.#ground()), this.#bodies(p));
    if (route.length < 2) return;
    if (!this.#walk(route, double)) return;
    const end = p.path.at(-1);
    this.marker = end ? { pos: end, age: 0 } : null;
  }

  /** Set off along a route, in a turn as far as action points last. Returns false if they don't go anywhere. */
  #walk(route, run) {
    const p = this.player, far = this.battle.current ? p.ap / p.stepCost : Infinity;
    if (far < 0.5) { this.looting = null; this.log(WHY.ap); return false; }
    p.follow(cutPath(route, far), run);
    return true;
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
    const target = t.body ? { body: t.body } : { point: t.point }, info = combat.judge(p, target);
    if (info.reason === "target") return;
    this.looting = null;
    if (info.reason === "ammo") return this.#outOfAmmo();
    if (info.reason && (battle.turns || !battle.active || info.reason === "blocked" || !t.body)) {
      if (!(info.reason === "range" && isMelee(p.mode) && !battle.current)) return this.log(WHY[info.reason]);
    }
    if (t.body && p.aimed && canAim(p.sheet, p.mode)) {
      this.open(() => calledShot(this, t.body, this.closePanel, place => { this.sounds.ui("calledShot"); this.closePanel(); this.order = { target, place, weapon: p.weapon }; this.#carryOut(); }));
      return;
    }
    this.order = { target, place: null, weapon: p.weapon };
    this.#carryOut();
  }

  #outOfAmmo() { this.order = null; this.sounds.empty(this.player.weapon, this.player.pos); this.log(WHY.ammo); }

  // Try to make the ordered attack. In real time it waits for action points, walks up for melee, and is repeated until the target drops
  #carryOut() {
    const o = this.order, p = this.player, { battle } = this;
    if (!o || p.action || this.paused || !battle.playerMay) return;
    if (!p.up) return;
    if (o.weapon !== p.weapon) { this.order = null; return; }   // that was the last one to throw
    const body = o.target.body, info = this.combat.judge(p, o.target, { place: o.place });
    if (info.ok) {
      const repeat = !battle.turns && body && body.side === "hostile" && !explosive(p.weapon, p.mode);
      this.combat.attack(p, o.target, info);
      if (!repeat || battle.current) this.order = null;
      return;
    }
    if (info.reason === "ammo") return this.#outOfAmmo();
    if (battle.current || info.reason === "target" || !body) {
      if (info.reason !== "target") this.log(WHY[info.reason]);
      this.order = null;
    } else if (info.reason === "ap") p.aimAt([body.pos[0], body.pos[1], body.pos[2] + 1.1], 0.3);
    else if (isMelee(p.mode)) {
      if (!p.path.length || dist2d(o.goal ?? [1e9, 0], body.pos) > 0.5) {
        o.goal = [...body.pos];
        const route = p.route(this.world, body.pos, this.everyone.filter(b => b !== p && b !== body && b.up).map(b => b.pos));
        if (route.length < 2) { this.order = null; return this.log("You can't get there."); }
        p.follow(route, !p.sneaking);
      }
    } else { this.log(WHY[info.reason]); this.order = null; }
  }

  #describe() {
    const c = this.target?.body;
    if (!c) return;
    const share = c.hp / c.sheet.maxHp, health = c.dead ? "dead" : !c.up ? "unconscious" : share >= 1 ? "unhurt" : share > 0.6 ? "wounded" : share > 0.25 ? "badly wounded" : "almost dead";
    this.log(`You see: \u00a0${c.name}, ${health}${c.dead || c.weapon === UNARMED ? "" : ", " + c.weapon.name}.`);
  }

  /* ---- every frame ---- */

  step(dt) {
    this.time += dt;
    const { player, camera, combat, battle } = this, playing = this.state === "play";
    this.#fidgets(this.paused || this.screen && playing ? 0 : dt);
    if (!playing) this.#drift(dt);
    else {
      const frozen = this.paused || (this.screen && !player.dead), sim = frozen ? 0 : dt;
      this.target = this.screen ? null : this.#pick();
      if (sim) {
        if (player.running && player.sneaking) this.useSkill("Sneak");
        if (this.swapNext && !player.action) this.swapHands();
        this.#carryOut();
        battle.update(sim);
        for (const c of this.everyone) c.update(sim, this.world, !!battle.current);
        this.#keepApart();
        slideDoors(this.world.doors, this.everyone, sim, (name, pos) => this.sounds.door(name, pos));
        combat.update(sim);
        this.#lootNow();
        this.#stoop(sim);
        this.clock += sim * 1000;
        this.particles.update(sim);
      }
      this.#death(dt);
      this.#outlineSight(dt);
      this.#scroll(dt);
      this.hud.update();
    }
    this.cutaway.update(dt, playing ? player.pos : null, camera.fwd);
    camera.update(dt);
    this.draw();
    if (playing) this.#cursorTip();
  }

  // As in Fallout, one of those in view and at ease shifts about every few seconds, and is heard doing it. Not in combat
  #fidgets(dt) {
    if (this.battle.active || (this.#fidget -= dt) > 0) return;
    const { camera } = this, playing = this.state === "play";
    const list = this.everyone.filter(c => {
      if (!c.idle || (c === this.player && !playing) || this.hides(c.pos)) return false;
      const [x, y] = camera.project(c.pos);
      return x > 0 && y > 0 && x < camera.width && y < camera.height + 1.7 * camera.zoom;
    }), n = list.length, c = list[Math.floor(Math.random() * n)];
    this.#fidget = Math.random() * 3 + clamp(n ? 20 / n : 7, 1, 7);
    c?.anim.fidget();
    if (c && playing) this.sounds.idle(c);
  }

  // Behind the title the camera wanders over the town
  #drift(dt) {
    const t = this.time * 0.05, [x, y] = this.place.spawn, ease = 1 - Math.exp(-dt);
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
    const p = this.player;
    if (this.battle.active) for (const c of this.everyone) {
      if (c.dead) continue;   // those off the screen count too, or their outlines would pop up late when the view zooms out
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
    camera.focus[2] = lerp(camera.focus[2], player.pos[2], 1 - Math.exp(-5 * dt));
  }

  #drawDoors(batch) {
    for (const d of this.world.doors) {
      const x = d.i + 0.5, y = d.j + (d.dir === "v" ? 1.5 : 0.5), open = smooth(d.open);
      batch.next();
      for (const name of d.leaves) {
        const { cell, opens: [, along, up] } = this.tiles.vault.assets[name].door, k = cell + along * open;
        this.tiles.vault.add(batch, name, d.dir === "v" ? x : x + k, d.dir === "v" ? y - k : y, up * open, d.dir === "v" ? 2 : 3, d.dir === "v" ? KIND.wallY : KIND.wallX, undefined, up ? 1 - 0.98 * open : 1);
      }
    }
  }

  // Characters who end up overlapping, after a blast say, ease apart
  #keepApart() {
    const list = this.everyone;
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
      const a = list[i], b = list[k], d = dist2d(a.pos, b.pos);
      if (d >= 0.46 || !a.up || !b.up || Math.abs(a.pos[2] - b.pos[2]) > 1) continue;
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
    r.decals.clear();
    r.marked.clear();
    r.blood.clear();
    r.sprites.clear();
    for (const c of this.everyone) {
      if ((c === player && !playing) || (c !== player && this.hides(c.pos) && !(playing && this.#seen.has(c) && c.visible))) continue;
      batch.next();
      c.draw(batch);
      if (playing && this.#seen.has(c) && !c.dead) {
        const color = OUTLINE[c.side].map(v => v * (c.visible ? 1 : 0.4));
        c.draw({ add: (mesh, x, y, z, o, _, kind) => r.marked.add(mesh, x, y, z, o, color, kind) });
      }
    }
    for (const d of this.drops) {
      if (this.hides(d.pos)) continue;
      const w = d.bag.entries.find(e => e.item.kind === "weapon")?.item;
      batch.next();
      if (w) drawWeapon(batch, w.model, [d.pos[0], d.pos[1], d.pos[2] + 0.05], [0.8, 0.6, 0], [0, 0, 1], [0.6, -0.8, 0]);
      else batch.box(d.pos[0] - 0.1, d.pos[1] - 0.1, d.pos[2], d.pos[0] + 0.1, d.pos[1] + 0.1, d.pos[2] + 0.12, [0.5, 0.45, 0.35]);
    }
    if (this.world.doors.length) this.#drawDoors(batch);
    combat.dry(this.clock);
    combat.draw(batch, r.decals, r.blood, r.sprites);
    this.particles.draw(batch, r.sprites);
    if (playing) this.#overlays(batch);

    // Shake moves the camera for this frame only
    const focus = camera.focus, s = combat.shake ** 2 * 0.22;
    camera.focus = [focus[0] + Math.sin(this.time * 71) * s, focus[1] + Math.sin(this.time * 93) * s, focus[2]];
    r.render(camera, {
      egg: playing ? [...player.pos, 1.75] : null, foot: this.cutaway.level * STOREY - 0.15, shown: this.cutaway.list, grid: this.grid && playing, time: this.time, sun: this.underground ? LAMPS : sunAt(hourOf(this.clock)),
      flashes: combat.flashes.map(f => [...f.pos, f.power * (1 - f.age / f.life)]), shocks: combat.rings
    });
    camera.focus = focus;
  }

  // The walk the cursor points at, worked out again when the cursor or the player has moved
  #walkPlan() {
    const p = this.player, g = this.#goal(this.target), old = this.#plan;
    if (old && apart(old.to, g, 0.05) < 0.05 && apart(old.from, p.pos, 0.05) < 0.05 && this.time - old.time < 1) return old;
    const route = p.route(this.world, g, this.#bodies(p));
    return this.#plan = { to: [...g], from: [...p.pos], time: this.time, route, cost: pathLength(route) * p.stepCost };
  }

  // The number or X beside the cursor, and the cursor itself
  #cursorTip() {
    const { battle, combat, player: p, target: t, input, renderer } = this;
    let tip = null, css = t?.loot ? "grab" : this.cursor === "look" ? "help" : this.cursor === "aim" ? "crosshair" : "pointer";
    if (t && !p.dead && !this.screen) {
      if (t.body && !t.body.dead && this.cursor === "aim") {
        const info = combat.judge(p, { body: t.body });
        tip = info.ok || (info.reason === "ap" && !battle.turns) ? { text: info.chance + "%", color: chanceColor(info.chance) } : { text: "X", color: RED };
      } else if (this.cursor === "aim") {
        if (!t.body && explosive(p.weapon, p.mode) && !combat.judge(p, t).ok) tip = { text: "X", color: RED };
      } else if (this.cursor === "move" && !t.body && battle.current === p && battle.playerMay) {
        const { route, cost } = this.#walkPlan();   // beyond what can be walked, all that is left goes, and the number is yellow
        tip = route.length < 2 || p.ap / p.stepCost < 0.5 ? { text: "X", color: RED } : cost <= p.ap + 0.01 ? { text: String(Math.ceil(cost - 0.01)), color: WHITE } : { text: String(Math.floor(p.ap + 0.01)), color: YELLOW };
      }
    }
    if (renderer.canvas.style.cursor !== css) renderer.canvas.style.cursor = css;
    this.hud.point(tip, input.x, input.y);
  }

  #overlays(batch) {
    const { player: p, target, combat, camera, battle } = this;
    const ring = (pos, size, color, inner = 0.8) => mark(this.renderer.decals, pos[0], pos[1], this.world.floor(pos[0], pos[1], (pos[2] ?? 0) + 0.1), [size / 2, 0], [0, size / 2], color, inner);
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
    if (target.loot) ring(target.loot.pos, 0.85, [0.95, 0.75, 0.2]);
    else if (target.body) ring(target.body.pos, 0.85, [1, 1, 1]);
    else if (this.cursor === "move" && battle.playerMay) {
      ring(target.point, 0.6, [0.75, 0.2, 0.12]);
      const plan = battle.current === p && !p.path.length && p.ap / p.stepCost >= 0.5 && this.#walkPlan();
      if (plan && plan.cost > p.ap + 0.01) ring(cutPath(plan.route, p.ap / p.stepCost).at(-1), 0.45, [0.95, 0.95, 0]);   // as far as they get
    }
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
    ring(end, r, [0.9, 0.9, 0.9], 0.976);
  }
}

try {
  window.game = new Game(document.getElementById("view"));
} catch (e) {
  document.getElementById("error").textContent = e.message;
  throw e;
}
