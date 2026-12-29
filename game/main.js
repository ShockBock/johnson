import { Renderer, Batch, KIND, wallKind, mark } from "../engine/renderer.js";
import { Camera } from "../engine/camera.js";
import { Input } from "../engine/input.js";
import { DROP, STOREY, FLIGHT } from "../engine/world.js";
import { Particles } from "../engine/particles.js";
import { mad, lerp, dist2d, apart, clamp, rng } from "../engine/math.js";
import { Character, STAND, CROUCH, PRONE, pathLength, cutPath } from "./character.js";
import { Combat } from "./combat.js";
import { Battle, RELOAD_AP } from "./battle.js";
import { explosive, drawWeapon, UNARMED } from "./weapons.js";
import { Bag } from "./bag.js";
import { canAim, chanceColor, isMelee, Sheet, SKILL } from "./rules.js";
import { person, startingBag, companionColors, PLAYER_COLORS } from "./people.js";
import { formation } from "./squad.js";
import { CURB } from "./ground.js";
import { recruits } from "./recruits.js";
import { RecruitScreen } from "./recruiting.js";
import { makeTown } from "./town.js";
import { makeVault } from "./vault.js";
import { makePolice } from "./police.js";
import { Cutaway } from "./cutaway.js";
import { drawFloors, drawStairs, partColor } from "./storeys.js";
import { slideDoors, drawLeaves } from "./doors.js";
import { loadTiles } from "../engine/tiles.js";
import { URBAN_SETS, VAULT_SETS, ALL_SETS } from "./assets.js";
import { toPlace, tilesOf, roomFor } from "./maps.js";
import { loadMap } from "./mapfiles.js";
import { Hud } from "./hud.js";
import { sunAt, LAMPS, START, HOUR, hourOf } from "./sun.js";
import { titleScreen, settingsScreen, toolsScreen, changesScreen, folderScreen, exitGame } from "./title.js";
import { fallout2Status } from "./fallout2.js";
import { Sounds } from "./sounds.js";
import { CharacterScreen } from "./creation.js";
import { Inventory, Loot } from "./inventory.js";
import { calledShot, skilldex, optionsMenu, pipBoy, patientMenu } from "./panels.js";

const OUTLINE = { player: [0, 0.88, 0], friendly: [0, 0.88, 0], neutral: [0.94, 0.94, 0], hostile: [0.94, 0, 0] };
const CRATE = [0.75, 0.75, 0.75];
const STANCE_AP = 2, INVENTORY_AP = 4, LOOT_AP = 3, LOOT_REACH = 1.5, HEAL_REACH = 2.5, STOOP = 0.32, SKILL_USES = 3, EDGE = 6;
const RED = "#ff0000", YELLOW = "#fcfc00", WHITE = "#ffffff";
const SETS = { urban: URBAN_SETS, vault: VAULT_SETS, all: ALL_SETS };   // of tiles, for each kind of place. Maps may need all
const PLACES = {   // where one can go: how it is made, which tiles it needs, and what is said on the way
  urban: { make: makeTown, tiles: "urban", there: "You reach another town." }, vault: { make: makeVault, tiles: "vault", seek: "You look for a vault.", there: "The vault door closes behind you." },
  police: { make: makePolice, tiles: "all", seek: "You look for a police station.", there: "You reach an old police station." }
};
const LATER = 0.5, BEAT = 0.15;   // seconds between one of a group and the next: setting off, and attacks and stances
const HEAVY = "Carrying too much to run.";
const WHY = { ap: "Not enough action points.", range: "Target out of range.", blocked: "Aim blocked.", ammo: "Out of ammo." };

class Game {
  state = "title";         // "title", "create", "play" or "edit", in the map editor
  grid = false;
  showFps = true;
  cursor = "move";         // "move", "look" or "aim"
  paused = false;          // by the player, in real time
  offset = [0, 0, 0];      // camera panned away from the player
  squad = [];              // the player's main character and their companions
  selected = new Set();    // those of them who follow orders together; `player` is the one being controlled
  marker = null;
  target = null;           // what the cursor is on: {point, body?}
  drops = [];              // things on the ground: {name, pos, bag}
  screen = null;           // the open screen: {root, key(code)}
  time = 0;                // seconds the page has run
  clock = START;           // date and time in the game, in milliseconds (see sun.js)
  fallout2 = { linked: false, path: null, problem: null };
  tiles = {};              // for each kind of place, see #loadTiles
  need = "urban";          // which of them this place needs
  #loading = {};
  #plan = null;            // the walk under the cursor
  #seen = new Set(); #look = 0; #fidget = 2;

  constructor(canvas) {
    this.renderer = new Renderer(canvas);
    this.camera = new Camera();
    this.input = new Input(canvas);
    this.battle = new Battle(this);
    this.sounds = new Sounds(this);
    this.#lead([new Character(0, 0, -Math.PI / 3, PLAYER_COLORS, { side: "player" })]);
    const query = new URLSearchParams(location.search), seed = k => Number(query.get(k)) || undefined;
    this.settle("urban", seed("seed"));
    this.#loadTiles("urban").then(() => { if (this.need === "urban" && this.state !== "edit") this.#draw(); }, e => console.error(e));   // until then walls are plain
    for (const kind of ["vault", "police"]) if (query.has(kind)) this.#loadTiles(PLACES[kind].tiles).then(() => { this.settle(kind, seed(kind)); if (this.state === "play") this.arrive(); }, e => console.error(e));
    if (query.get("map")) this.#bring(query.get("map")).then(map => { this.settle(map.kind, 0, map); if (this.state === "play") this.arrive(); }, e => console.error(e));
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
      if (!this.screen?.opaque) this.step(dt);   // nothing of the game shows behind some screens
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  #fit() {
    const w = window.innerWidth, h = window.innerHeight, s = document.documentElement.style;
    s.setProperty("--page", Math.min(w / 640, h / 480));
    const bar = clamp(Math.min(w / 780, h / 520), 0.5, 1.6);
    s.setProperty("--bar", bar);
    s.setProperty("--clear", (w - 760 * bar) / 2 < 110 ? 106 * bar + "px" : "0px");   // the frame rate goes above the interface bar where there is no room beside it
  }

  /* ---- screens ---- */

  #show(screen) { this.screen = screen; this.ui.replaceChildren(...[this.state === "play" && this.hud.root, this.state === "play" && this.hud.tip, this.state === "play" && this.showFps && this.hud.fps, screen?.root].filter(Boolean)); }

  toTitle(first = false) {
    if (this.testing) return this.#backToEditor();
    if (!first && this.state === "play") { this.#lead([this.leader]); this.settle("urban"); }
    this.state = "title";
    this.beyondTitle = false;
    this.sounds.music.at("title");
    const show = () => this.#show(titleScreen({ status: this.fallout2, newGame: () => this.create(), link: () => this.linkFolder(() => this.toTitle()), settings: () => this.settings(), changes: () => this.changes(), exit: () => { this.sounds.music.at(null); exitGame(); } }));
    show();
    if (!first) this.checkFallout2().then(changed => { if (changed && this.state === "title" && !this.beyondTitle) show(); });
  }

  settings() {
    this.beyondTitle = true;
    this.#show(settingsScreen({ status: this.fallout2, sounds: this.sounds, link: () => this.linkFolder(() => this.settings()), tools: () => this.modTools(), back: () => this.toTitle() }));
  }

  modTools() {
    this.beyondTitle = true;
    const screen = toolsScreen({ dialogues: () => this.writeDialogue(screen), maps: () => this.editMaps(screen), campaigns: () => this.designCampaign(screen), back: () => this.settings() });
    this.#show(screen);
  }

  /** Open Flowchat, the dialogue editor, which is loaded only then. */
  async writeDialogue(from) {
    from.say("Loading...");
    let flowchat;
    try { flowchat = await (await import("../mod_tools/flowchat/flowchat.js")).openFlowchat(() => { flowchat.dispose(); this.modTools(); }); } catch (e) { console.error(e); return from.say("Can't open the dialogue editor."); }
    if (this.screen === from) this.#show(flowchat); else flowchat.dispose();
  }

  /** Open the campaign designer, which is loaded only then. */
  async designCampaign(from) {
    from.say("Loading...");
    let designer;
    try { designer = await (await import("../mod_tools/campaign_designer/designer.js")).openDesigner(() => { designer.dispose(); this.modTools(); }); } catch (e) { console.error(e); return from.say("Can't open the designer."); }
    if (this.screen === from) this.#show(designer); else designer.dispose();
  }

  /** Open the map editor, which is loaded only then, along with all tiles. */
  async editMaps(from) {
    from.say("Loading...");
    try { await this.#loadTiles("all"); } catch (e) { console.error(e); return from.say("Can't load the tiles."); }
    let Editor;
    try { ({ Editor } = await import("../mod_tools/map_editor/editor.js")); await Editor.ready(); } catch (e) { console.error(e); return from.say("Can't open the map editor."); }
    if (this.screen !== from || this.state === "edit") return;   // went elsewhere meanwhile
    const { zoomGoal } = this.camera;
    this.state = "edit";
    const editor = new Editor(this, () => {
      editor.dispose();
      this.state = "title";
      this.camera.zoomGoal = zoomGoal;
      this.renderer.canvas.style.cursor = "";
      this.settle("urban");
      this.modTools();
    });
    this.#show(editor);
  }

  /** Play a map as it is in the editor, with a plain character. at: from that point, or from the start of the map. Throws with the reason if it can't be played. */
  tryMap(map, at, editor) {
    const there = toPlace(map), { world } = there, k = at ? Math.max(0, Math.round(at[2] / STOREY)) : 0, above = k > 0 && world.storeys[k]?.empty(Math.floor(at[0]), Math.floor(at[1]));
    if (at) there.spawn = roomFor(world, at.slice(0, 2));
    editor.pause();
    this.testing = editor;
    this.renderer.canvas.style.cursor = "";
    this.settle(map.kind, 0, map, there);
    this.begin(new Sheet());
    if (above) { this.leader.pos = [at[0], at[1], k * STOREY]; this.camera.focus = [...this.leader.pos]; }
  }
  #backToEditor() {
    const editor = this.testing;
    this.testing = null;
    this.#lead([this.leader]);
    this.settle("urban");
    this.state = "edit";
    this.sounds.music.at("title");
    this.#show(editor);
    editor.resume();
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

  create(sheet) {
    if (!this.fallout2.linked) return;
    this.state = "create";
    if (!sheet) this.recruits = null;
    this.#show(new CharacterScreen({ sheet, done: sheet => this.recruit(sheet), cancel: () => this.toTitle(), refuse: () => this.sounds.ui("refuse") }));
  }

  /** Choose who comes along. Going back to the character and on again finds the same six. */
  recruit(sheet) {
    this.recruits ??= recruits(rng(1 + Math.floor(Math.random() * 1e9)));
    this.#show(new RecruitScreen({ sheet, recruits: this.recruits, done: companions => this.begin(sheet, companions), back: () => this.create(sheet), refuse: () => this.sounds.ui("refuse") }));
  }

  /** Start playing with a character and their companions, a list of {letter, sheet}. */
  begin(sheet, companions = []) {
    const join = (sheet, colors, letter = "") => Object.assign(new Character(...this.place.spawn, -Math.PI / 3, colors, { side: "player", sheet, bag: startingBag() }), { letter });
    this.#lead([join(sheet, PLAYER_COLORS), ...companions.map(c => join(c.sheet, companionColors(c.letter), c.letter))]);
    const p = this.player;
    this.sounds.prepare(p.weapon);
    this.state = "play";
    this.clock = START;
    this.paused = false; this.cursor = "move";
    this.arrive();
    this.#show(null);
    this.hud.lines.replaceChildren();
    this.log(p.name === "None" ? "Welcome to Project Johnson." : "Welcome to Project Johnson, " + p.name + ".");
  }

  /** On to another place with the same character: one of PLACES. */
  async travel(kind) {
    if (this.battle.active) return this.log("You can't leave during combat.");
    if (PLACES[kind].seek && !this.tiles[PLACES[kind].tiles]) {
      this.log(PLACES[kind].seek);
      const { place, leader } = this;
      try { await this.#loadTiles(PLACES[kind].tiles); } catch (e) { console.error(e); return this.log("You can't find one."); }
      if (this.place !== place || this.leader !== leader || this.state !== "play" || leader.dead || this.battle.active) return;   // things have moved on
    }
    this.#lead(this.squad.filter(c => !c.dead), this.player);   // the dead stay behind
    this.settle(kind);
    this.arrive();
    this.log(PLACES[kind].there);
  }

  /** On to a map from the editor. Throws with the reason if there is no going there; otherwise done() is called first. */
  async visit(name, done) {
    if (this.battle.active) throw new Error("You can't leave during combat.");
    const { place, leader, screen } = this, map = await this.#bring(name);
    if (this.place !== place || this.leader !== leader || this.state !== "play" || this.screen !== screen || leader.dead || this.battle.active) return;   // things have moved on
    const there = toPlace(map);
    done();
    this.#lead(this.squad.filter(c => !c.dead), this.player);
    this.settle(map.kind, 0, map, there);
    this.arrive();
    this.log(`You reach ${name}.`);
  }

  // A saved map, with the tiles it needs
  async #bring(name) { const { map } = await loadMap(name); await this.#loadTiles(tilesOf(map)); return map; }

  /** The textured tiles of a kind of place, loaded when first needed. */
  #loadTiles(kind) {
    if (this.tiles[kind]) return Promise.resolve();
    return this.#loading[kind] ??= Promise.allSettled(kind === "all" ? Object.values(this.#loading) : []).then(() => loadTiles(this.renderer, SETS[kind].map(s => new URL(`../assets/${s}/${s}.json`, import.meta.url).href)))
      .then(tiles => {
        if (kind !== "all") { this.tiles[kind] ??= tiles; return; }
        // They stand in for the others, which can go
        const old = Object.values(this.tiles);
        this.tiles = { urban: tiles, vault: tiles, all: tiles };
        this.#draw();
        for (const t of old) this.renderer.dropTileMaps(t.maps);
      }).catch(e => { this.#loading[kind] = null; throw e; });
  }

  arrive() {
    this.sounds.music.at(this.underground ? "vault" : "urban");
    this.everyone = [...this.squad, ...this.everyone.filter(c => c.side !== "player")];
    const { spawn } = this.place, at = formation(this.world, [...spawn, this.world.floor(...spawn)], this.squad);
    for (const [c, [x, y]] of at) {
      Object.assign(c, { pos: [x, y, this.world.floor(x, y)], path: [], push: [0, 0], action: null, throwing: null, strike: null, sneaking: false });
      this.#forget(c);
      c.anim.gesture = null;
    }
    this.camera.focus = [...this.place.spawn, 0];
    this.offset = [0, 0, 0];
    this.marker = null;
  }

  /* ---- the squad ---- */

  /** The player's main character: the game is over when they die. */
  get leader() { return this.squad[0]; }
  /** Those who follow the next order: all that are selected, or in turns the one whose turn it is. The one controlled comes first. */
  get group() {
    const { player, selected, battle } = this;
    return battle.current ? [player] : [player, ...this.squad.filter(c => c !== player && selected.has(c) && c.up)];
  }

  #lead(squad, player = squad[0]) {
    this.squad = squad;
    this.player = squad.includes(player) ? player : squad[0];
    this.selected = new Set(squad);
  }

  #forget(c) { c.order = c.looting = c.stooping = null; c.swapNext = false; }

  // The view stays where it is, unless they are out of it
  #control(c) {
    if (c === this.player) return;
    this.offset = [0, 1, 2].map(i => i < 2 ? this.offset[i] + this.player.pos[i] - c.pos[i] : 0);
    this.player = c;
    this.marker = null;
    const { camera } = this, [x, y] = camera.project(c.pos);
    if (x < 0 || y < 0 || x > camera.width || y > camera.height * 0.85) this.center();
  }

  /** Control one of the squad, and nobody else. more: add them to those selected, or take them out. */
  select(c, more = false) {
    if (!c || c.dead) return;
    if (this.battle.current) return this.#control(c);   // the others are still selected after the fight
    const { selected } = this;
    if (!more) this.selected = new Set([c]);
    else if (!selected.has(c)) selected.add(c);
    else if (selected.size > 1) { selected.delete(c); if (c === this.player) c = [...selected][0]; else return; }
    this.#control(c);
  }

  selectAll() { if (!this.battle.current) this.selected = new Set(this.squad.filter(c => !c.dead)); }

  /** Back to whoever is controlled. */
  center() { this.offset = [0, 0, 0]; }

  /** Say something about one of the squad: with their name, unless it is the main character. */
  tell(c, text) { this.log(c === this.leader ? text : c.name + ": " + text); }
  #says(c, you, they) { this.log((c === this.leader ? "You " + you : c.name + " " + they) + "."); }

  open(make) { this.#show(make()); }
  closePanel = () => this.#show(null);

  toggle(what) {
    if (this.state !== "play" || this.leader.dead) return;
    if (what === "inventory" && this.battle.current) {
      if (!this.battle.playerMay) return;
      if (this.player.ap < INVENTORY_AP) return this.tell(this.player, WHY.ap);
      this.player.ap -= INVENTORY_AP;
    }
    const close = this.closePanel;
    this.open(() => ({
      inventory: () => new Inventory(this, close),
      character: () => new CharacterScreen({ sheet: this.player.sheet, character: this.player, done: close }),
      pipboy: () => pipBoy(this, close),
      skilldex: () => skilldex(this, close),
      options: () => optionsMenu(this, close)
    })[what]());
  }

  log(text) { this.hud?.log(text); if (this.state === "play") this.sounds.ui("message"); }

  /* ---- the world ---- */

  /** Make a place, one of PLACES, or go to a map from the editor, and put the people in it. A vault or a map needs the tiles to be loaded. */
  settle(kind, seed = 1 + Math.floor(Math.random() * 99999), map = null, there = map && toPlace(map)) {
    this.seed = seed;
    const vault = kind === "vault", place = this.place = there ?? PLACES[kind].make(seed);
    this.need = map ? tilesOf(map) : PLACES[kind].tiles;
    this.world = place.world;
    this.underground = vault;
    if (place.world.doors.length) this.sounds.prepareDoors();
    this.#draw();
    this.particles = new Particles();
    this.particles.floor = (x, y, z) => this.world.floor(x, y, z);
    this.particles.hides = p => this.hides(p);
    this.particles.strike = (p, step) => this.combat.strike(p, step);
    this.particles.splat = p => this.combat.drop(p);
    this.drops = [];
    this.combat = new Combat(this);
    this.battle.active = false; this.battle.order = [];
    this.everyone = [...this.squad, ...place.people.map(d => { const { colors, ...rest } = person(d.kind); const c = new Character(d.x, d.y, d.yaw, colors, rest); c.pos[2] = d.z ?? 0; return c; })];
    for (const c of this.everyone) c.pos[2] = this.world.floor(...c.pos);
    this.camera.focus = [...place.spawn, 0];
    this.cutaway = new Cutaway(this.world, place.buildings ?? []);
    this.marker = this.target = null;
    if (!this.testing && this.state !== "edit") history.replaceState(null, "", map ? "?map=" + encodeURIComponent(map.name) : `?${kind === "urban" ? "seed" : kind}=${seed}`);
  }

  /** Hand all that doesn't move to the renderer. */
  #draw() {
    const { world, place, underground: vault } = this, batch = new Batch(), tiles = this.tiles[this.need];
    const block = ({ storey: k = 0, x, y, x0 = x, y0 = y }) => k ? world.storeys[k].block[world.cell(clamp(Math.floor(x0 + 1e-6), 0, world.w - 1), clamp(Math.floor(y0 + 1e-6), 0, world.h - 1))] : 0;   // what is shown or hidden together
    if (tiles) for (const t of place.tiles) { batch.group = block(t); tiles.add(batch, t.name, t.x, t.y, t.z ?? 0, t.turns, t.kind, t.tint); }
    batch.group = 0;
    drawStairs(batch, world);
    for (const b of world.props) if (b.color) { batch.group = block(b); batch.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, b.color, b.glow ? KIND.glow : KIND.solid); }
    batch.group = 0;
    for (const b of world.boxes) {
      if (b.prop || b.step || b.rail || b.rock || b.door || (tiles && b.tiled)) continue;
      batch.group = block(b);
      batch.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, b.crate ? CRATE : partColor(b), wallKind(b));
    }
    batch.group = 0;
    // Vaults have their floor among the tiles above, on the ground
    const names = new Map(tiles && place.ground ? [...place.ground.filter(g => g.name !== CURB).map(g => ({ storey: 0, z: g.heights[0], ...g })), ...place.floors].map(f => [f.storey * world.w * world.h + world.cell(f.i, f.j), f]) : []);
    const { ground, covered } = drawFloors(batch, world, tiles, names);
    if (names.size) return this.renderer.setWorld(batch, world, DROP, vault, tiles.maps, ground, covered);
    this.renderer.setWorld(batch, world, DROP, vault, tiles?.maps, ground, covered);
  }

  /** Combat began or ended: bystanders duck or get up. */
  fightChanged() {
    const { battle, squad } = this;
    for (const c of this.everyone) if (c.side === "neutral" && !c.dead) c.setStance(battle.active && squad.some(p => dist2d(c.pos, p.pos) < 20) ? CROUCH : STAND);
    if (!battle.active || battle.turns) for (const c of squad) c.order = c.looting = null;
    if (!battle.active) {
      const left = [...this.selected].filter(c => !c.dead);
      if (left.length && !left.includes(this.player)) this.#control(left[0]);
      this.paused = false; if (this.cursor === "aim") this.cursor = "move";
    }
    this.#look = 0;
  }

  /* ---- what the player can do ---- */

  /** Put something from the bag in a hand, or null for nothing. */
  hold(entry, hand) {
    const p = this.player, { active } = p.bag;
    p.wield(entry, hand);
    p.bag.active = active;
    p.order = null;
    if (entry) this.sounds.ready(entry.item, p.pos);
  }

  swapHands(p = this.player) {
    if (p.dead || !this.battle.playerMay && !p.action) return;
    p.order = null;
    if (p.action) { p.swapNext = !p.swapNext; return; }   // finish this blow or burst first
    p.swapNext = false;
    const hand = 1 - p.bag.active;
    p.wield(p.bag.hands[hand], hand);
    this.sounds.ready(p.weapon, p.pos);
  }

  /** The button with a hand's weapon on it: change to that hand, or aim, or reload when it is set to that. */
  useWeapon(hand = this.player.bag.active) { if (hand !== this.player.bag.active) this.swapHands(); else if (this.player.reloading) this.reload(); else this.aimCursor(); }

  reload() {
    const p = this.player, { bag } = p, held = bag.held;
    if (!held?.item.capacity || p.action || !this.battle.playerMay) return;
    if (held.loaded >= held.item.capacity) return this.tell(p, "It's already loaded.");
    if (!bag.canLoad(held)) return this.tell(p, held.loaded ? "No more of this ammo." : "No ammo for it.");
    if (this.battle.active) {
      if (p.ap < RELOAD_AP) return this.tell(p, WHY.ap);
      p.ap -= RELOAD_AP;
    }
    bag.load(held);
    p.reloading = false;
    this.sounds.ready(p.weapon, p.pos);
  }

  /** Use up one of something that heals. */
  useItem(entry) {
    const p = this.player, [min, max] = entry.item.heal, n = Math.min(p.sheet.maxHp - p.hp, min + Math.floor(Math.random() * (max - min + 1)));
    if (n <= 0) return this.#says(p, "look healthy already", "looks healthy already");
    p.bag.remove(entry, 1);
    p.hp += n;
    p.anim.play("use");
    this.#says(p, `gain ${n} hit point${n === 1 ? "" : "s"}`, `gains ${n} hit point${n === 1 ? "" : "s"}`);
  }

  /** Leave a thrown weapon on the ground. */
  drop(what, pos) {
    const near = this.drops.find(d => apart(d.pos, pos, 1.5) < 0.5), d = near ?? { name: "Ground", pos: [...pos], bag: new Bag() };
    if (!near) { d.pos[2] = this.world.floor(...d.pos); this.world.resolve(d.pos); this.drops.push(d); }
    d.bag.add(what);
  }

  /** Next attack mode: first, first aimed, second, second aimed, reload. */
  cycleMode() {
    const p = this.player, held = p.bag.held, all = [];
    p.weapon.modes.forEach((m, i) => { all.push([i, false, false]); if (canAim(p.sheet, m) && !explosive(p.weapon, m)) all.push([i, true, false]); });
    if (held && p.bag.canLoad(held)) all.push([0, false, true]);
    const at = all.findIndex(([i, aimed, reload]) => reload === p.reloading && (reload || (i === p.modeIndex && aimed === p.aimed)));
    [p.modeIndex, p.aimed, p.reloading] = all[(at + 1) % all.length];
    p.order = null;
  }

  /** Everyone selected stands, crouches or lies down. toggle: stand up if they already do that. */
  setStance(s, toggle = false) {
    const p = this.player, goal = toggle && p.stanceGoal === s ? STAND : s;
    if (this.battle.current) {
      if (!this.battle.playerMay || p.stanceGoal === goal) return;
      if (p.ap < STANCE_AP) return this.tell(p, WHY.ap);
      p.ap -= STANCE_AP;
    }
    this.group.forEach((c, n) => { if (c.up && !c.action) c.setStance(goal, n * BEAT); });
  }

  aimCursor() { this.cursor = this.cursor === "aim" ? "move" : "aim"; }
  cycleCursor() { this.cursor = this.cursor === "move" ? "look" : this.cursor === "look" && this.battle.active ? "aim" : "move"; }
  toggleGrid() { this.grid = !this.grid; }

  toggleTurns() {
    if (this.battle.current && !this.battle.mayEnd) return;
    this.battle.setTurns(!this.battle.turns);
    this.paused = false;
    for (const c of this.squad) c.order = null;
    this.log(this.battle.turns ? "Turn-based combat." : "Real-time combat. Space pauses.");
  }

  space() {
    if (this.battle.current) this.battle.endPlayerTurn();
    else this.paused = !this.paused;
  }

  /** Start or stop sneaking. */
  sneak(p = this.player) { p.sneaking = !p.sneaking; if (p.sneaking) this.#says(p, "begin sneaking", "begins sneaking"); else this.#says(p, "stop sneaking", "stops sneaking"); }

  /** Those of the squad near enough to the one controlled to be handed something or treated. */
  get close() { const p = this.player; return this.squad.filter(c => !c.dead && (c === p || apart(c.pos, p.pos) < HEAL_REACH)); }

  /** Use a skill of the one controlled. Healing asks on whom, if anyone else is near. */
  useSkill(name, on = null) {
    const h = this.player, { battle } = this;
    if (battle.current && !battle.playerMay) return;
    if (name === "Sneak") return this.sneak();
    if (battle.active) return this.log("You can't do that in combat.");
    if (!on && this.close.length > 1) return this.open(() => patientMenu(this, name, this.closePanel, c => { this.closePanel(); this.useSkill(name, c); }));
    const p = on ?? h;
    if (p.hp >= p.sheet.maxHp && !(name === "Doctor" && p.hurts.size)) return this.#says(p, "look healthy already", "looks healthy already");
    if ((h.uses[name] ?? 0) >= SKILL_USES) return this.tell(h, "I've done all I can. Get some rest.");
    h.uses[name] = (h.uses[name] ?? 0) + 1;
    if (p !== h) h.yaw = Math.atan2(p.pos[1] - h.pos[1], p.pos[0] - h.pos[0]);
    h.anim.play("use");
    if (1 + Math.floor(Math.random() * 100) > Math.min(95, h.sheet.skill(SKILL[name]))) return this.#says(h, "fail to do any healing", "fails to do any healing");
    if (name === "Doctor" && p.hurts.size) { p.hurts.clear(); this.#says(p, "are no longer crippled", "is no longer crippled"); }
    const n = Math.min(p.sheet.maxHp - p.hp, name === "Doctor" ? 4 + Math.floor(Math.random() * 7) : 1 + Math.floor(Math.random() * 5));
    p.hp += n;
    if (n) this.#says(p, `gain ${n} hit point${n === 1 ? "" : "s"}`, `gains ${n} hit point${n === 1 ? "" : "s"}`);
  }

  /** Until everyone is healed. */
  rest() {
    const squad = this.squad.filter(c => !c.dead);
    if (this.battle.active) return this.log("You can't rest in combat.");
    if (this.everyone.some(c => c.side === "hostile" && !c.dead && squad.some(p => dist2d(c.pos, p.pos) < 30 && this.world.sees(c.eye, [p.pos[0], p.pos[1], p.pos[2] + 1])))) return this.log("You can't rest with hostiles in sight.");
    const hours = Math.max(1, ...squad.map(p => Math.ceil((p.sheet.maxHp - p.hp) / p.sheet.healing) * 3));
    for (const p of squad) { p.hp = p.sheet.maxHp; p.uses = {}; }
    this.clock += hours * HOUR;
    this.log(`You rest for ${hours} hour${hours === 1 ? "" : "s"}.`);
  }

  /* ---- orders by mouse ---- */

  #controls() {
    const { input } = this, playing = () => this.state === "play" && !this.screen && !this.leader.dead;
    input.on.click = (x, y, double) => {
      if (this.state === "edit") return this.screen.click(x, y);
      if (!playing()) return;
      this.target = this.#pick();
      const { battle } = this, mate = this.cursor === "move" && !this.target?.loot && this.target?.body?.side === "player" ? this.target.body : null;
      if (mate) return double ? this.center() : this.select(mate, this.#shift);
      if (battle.mayEnd && battle.current !== this.player) return this.select(battle.current);   // back to the one whose turn it is
      if (this.cursor === "aim") this.#aimClick();
      else if (this.target?.loot) this.#lootClick(double);
      else if (this.cursor === "look") this.#describe();
      else this.#walkClick(double);
    };
    input.on.right = () => { if (playing()) this.cycleCursor(); };
    input.on.wheel = d => { if (this.state === "play" || this.state === "edit") this.camera.wheel(d); };
    input.on.drag = (dx, dy) => { if (playing()) this.offset = mad(this.offset, this.camera.pan(dx, dy), 1); };
    input.on.repeat = (code, e) => this.screen?.repeat?.(code, e);
    const keys = {
      KeyI: () => this.toggle("inventory"), KeyC: () => this.toggle("character"), KeyS: () => this.toggle("skilldex"),
      Escape: () => this.toggle("options"), KeyO: () => this.toggle("options"),
      KeyN: () => this.cycleMode(), KeyM: () => this.cycleCursor(), KeyB: () => this.swapHands(), KeyR: () => this.reload(),
      KeyP: () => this.toggle("pipboy"), Backquote: () => this.selectAll(), Digit0: () => this.selectAll(),
      ...Object.fromEntries([0, 1, 2, 3, 4, 5].map(i => ["Digit" + (i + 1), () => this.pickTab(i)])),
      KeyA: () => this.selectAll(), KeyF: () => { if (!this.battle.active) this.battle.start(this.player, true); },
      Space: () => this.space(), Enter: () => this.battle.tryEnd(), KeyT: () => this.toggleTurns(),
      KeyQ: () => this.setStance(CROUCH, true), KeyE: () => this.setStance(PRONE, true), KeyZ: () => this.rest(),
      KeyG: () => this.toggleGrid(), Home: () => this.center()
    };
    input.on.key = (code, e) => {
      if (this.screen) {
        if (code === "Space" && e.target.closest?.("button")) e.target.click();   // the page swallows Space
        else this.screen.key?.(code, e);
        return;
      }
      if (!playing()) return;
      if (keys[code]) { if (code === "Enter") e.preventDefault(); keys[code](); }
    };
  }

  get #shift() { return this.input.held.has("ShiftLeft") || this.input.held.has("ShiftRight"); }

  /** One of the squad by number, as on the tabs. A second time in a row goes to where they are. */
  pickTab(i) {
    const c = this.squad[i], again = this.time - (this.tabbed?.time ?? -9) < 0.4 && this.tabbed.c === c;
    this.tabbed = { c, time: this.time };
    if (again && c === this.player) this.center(); else this.select(c, this.#shift);
  }

  // Whom to walk around. Out of turns the squad make way for each other, see #keepApart
  #bodies(except) { return this.everyone.filter(b => b !== except && b.up && (b.side !== "player" || this.battle.current)).map(b => b.pos); }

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
      if (this.cursor === "aim" ? b.dead || b.side === "player" : b === this.player && (this.battle.current || this.selected.size < 2)) continue;
      if (this.hides(b.pos)) continue;
      const hit = b.raycast(o, d, b.visible && this.#seen.has(b) ? t : Math.min(t, under));
      if (hit) { best = { point: hit.point, body: b }; t = hit.t; }
    }
    if (best && this.cursor !== "aim" && (best.body.side === "player" ? best.body.dead : !best.body.up)) best.loot = best.body;
    if (best) return best;
    return { ...ground, loot: this.cursor === "aim" ? null : this.drops.find(d => apart(d.pos, ground.point) < 0.45) };
  }

  // Go through the body or pile under the cursor, walking up to it first
  #lootClick(double) {
    const p = this.player, { battle } = this, what = this.target.loot;
    if (this.cursor === "look" && this.target.body) this.#describe();
    if (double && p.path.length && p.looting === what) { this.#run(p); return; }   // the first click already set off
    if (!battle.playerMay || !p.up) return;
    p.order = this.marker = null;
    p.stop();
    p.looting = what;
    if (this.#lootReach(what)) return;
    const all = p.route(this.world, what.pos, this.#bodies(p)), route = cutPath(all, Math.max(0, pathLength(all) - LOOT_REACH * 0.6));
    if (battle.current && pathLength(route) * p.stepCost + LOOT_AP > p.ap + 0.01) p.looting = null;   // too far for now: go as near as can be
    if (!this.#walk(p, route, double)) return;
    if (!p.path.length) { p.looting = null; this.tell(p, "Can't get there."); }
  }
  #lootReach(what, { pos } = this.player) { return apart(pos, what.pos) < LOOT_REACH && this.world.sees([pos[0], pos[1], pos[2] + 1.2], [what.pos[0], what.pos[1], what.pos[2] + 0.3]); }

  #lootNow(p) {
    const what = p.looting, { battle } = this;
    if (!what || p.path.length || p.action || !p.up) return;
    p.looting = null;
    if (what.up) return this.log(what.name + " is back on their feet.");
    if (!this.#lootReach(what, p)) return this.tell(p, "Can't reach that.");
    if (battle.active) {
      if (battle.current && !battle.playerMay) return;
      if (p.ap < LOOT_AP - 0.01) return this.tell(p, WHY.ap);
      p.ap = Math.max(0, p.ap - LOOT_AP);
    }
    p.yaw = Math.atan2(what.pos[1] - p.pos[1], what.pos[0] - p.pos[0]);
    p.anim.play("pickup");
    p.stooping = { what, left: STOOP };
  }

  // Bent down to a body: once there, see what it has
  #stoop(p, dt) {
    const s = p.stooping;
    if (!s || (s.left -= dt) > 0) return;
    p.stooping = null;
    const { what } = s;
    if (!p.up || what.up || this.screen) return;
    if (p !== this.player) this.select(p);
    this.open(() => new Loot(this, what, () => { this.drops = this.drops.filter(d => d.bag.entries.length); this.closePanel(); }));
  }

  #walkClick(double) {
    const p = this.player, { battle } = this;
    const { group } = this, late = c => battle.current ? 0 : group.indexOf(c) * LATER;
    for (const c of group) c.order = c.looting = null;
    if (double && group.some(c => c.path.length)) { for (const c of group) if (c.path.length) this.#run(c); return; }   // the first click already set off
    if (!battle.playerMay || !p.up) return;
    const goal = this.#goal(this.#ground()), standing = this.everyone.filter(c => c.up && !group.includes(c)).map(c => c.pos);
    if (group.length > 1) for (const [c, to] of formation(this.world, goal, group, standing)) if (c !== p) { const way = c.route(this.world, to, this.#bodies(c)); if (way.length > 1) this.#walk(c, way, double, late(c)); }
    const route = p.route(this.world, goal, this.#bodies(p));
    if (route.length < 2) return;
    if (!this.#walk(p, route, double)) return;
    const end = p.path.at(-1);
    this.marker = end ? { pos: end, age: 0 } : null;
  }

  /** Set off along a route after `lag` seconds, in a turn as far as action points last. Returns false if they don't go anywhere. */
  #walk(p, route, run, lag = 0) {
    const far = this.battle.current ? p.ap / p.stepCost : Infinity;
    if (far < 0.5) { p.looting = null; this.tell(p, WHY.ap); return false; }
    p.follow(cutPath(route, far), run, lag);
    if (run && p.laden) this.tell(p, HEAVY);
    return true;
  }

  #run(p) {
    if (p.laden) return this.tell(p, HEAVY);
    if (!p.canRun || (this.battle.current && p.stanceGoal)) return;
    p.running = true;
    p.stanceGoal = STAND;
    if (p.sneaking) this.sneak(p);
  }

  #aimClick() {
    const p = this.player, t = this.target, { battle, combat } = this;
    if (!t || !battle.playerMay || !p.up) return;
    const target = t.body ? { body: t.body } : { point: t.point }, info = combat.judge(p, target);
    if (info.reason === "target") return;
    for (const c of this.group) c.looting = null;
    if (info.reason === "ammo") return this.#outOfAmmo(p);
    if (info.reason && (battle.turns || !battle.active || info.reason === "blocked" || !t.body)) {
      if (!(info.reason === "range" && isMelee(p.mode) && !battle.current)) return this.tell(p, WHY[info.reason]);
    }
    if (t.body && p.aimed && canAim(p.sheet, p.mode)) {
      this.open(() => calledShot(this, t.body, this.closePanel, place => { this.sounds.ui("calledShot"); this.closePanel(); this.#attack(target, place); }));
      return;
    }
    this.#attack(target, null);
  }

  // Everyone selected attacks, but outside of real time only the one controlled. Rockets and grenades are never thrown in on the side
  #attack(target, place) {
    const p = this.player;
    let n = 0;
    for (const c of this.battle.turns ? [p] : this.group) {
      if (c !== p && (!target.body || explosive(c.weapon, c.mode))) continue;
      c.order = { target, place: c === p ? place : null, weapon: c.weapon, after: n++ * BEAT };
      this.#carryOut(c);
    }
  }

  #outOfAmmo(p) { p.order = null; this.sounds.empty(p.weapon, p.pos); this.tell(p, WHY.ammo); }

  // Try to make the ordered attack. In real time it waits for action points, walks up for melee, and is repeated until the target drops
  #carryOut(p) {
    const o = p.order, { battle } = this;
    if (!o || o.after > 0 || p.action || this.paused || (battle.current && !(battle.playerMay && p === this.player))) return;
    if (!p.up) return;
    if (o.weapon !== p.weapon) { p.order = null; return; }   // that was the last one to throw
    const body = o.target.body, info = this.combat.judge(p, o.target, { place: o.place });
    if (info.ok) {
      const repeat = !battle.turns && body && body.side === "hostile" && !explosive(p.weapon, p.mode);
      this.combat.attack(p, o.target, info);
      if (!repeat || battle.current) p.order = null;
      return;
    }
    if (info.reason === "ammo") return this.#outOfAmmo(p);
    if (battle.current || info.reason === "target" || !body) {
      if (info.reason !== "target") this.tell(p, WHY[info.reason]);
      p.order = null;
    } else if (info.reason === "ap") p.aimAt([body.pos[0], body.pos[1], body.pos[2] + 1.1], 0.3);
    else if (isMelee(p.mode)) {
      if (!p.path.length || dist2d(o.goal ?? [1e9, 0], body.pos) > 0.5) {
        o.goal = [...body.pos];
        const route = p.route(this.world, body.pos, this.everyone.filter(b => b !== p && b !== body && b.up).map(b => b.pos));
        if (route.length < 2) { p.order = null; return this.tell(p, "Can't get there."); }
        p.follow(route, !p.sneaking);
      }
    } else { this.tell(p, WHY[info.reason]); p.order = null; }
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
    if (this.state === "edit") return this.screen.step(dt);
    const { leader, squad, camera, combat, battle } = this, playing = this.state === "play";
    this.#fidgets(this.paused || this.screen && playing ? 0 : dt);
    if (!playing) this.#drift(dt);
    else {
      const frozen = this.paused || (this.screen && !leader.dead), sim = frozen ? 0 : dt;
      this.target = this.screen ? null : this.#pick();
      if (sim) {
        for (const c of squad) {
          if (c.dead) continue;
          if (c.running && c.sneaking) this.sneak(c);
          if (c.swapNext && !c.action) this.swapHands(c);
          if (c.order) c.order.after -= sim;
          this.#carryOut(c);
        }
        battle.update(sim);
        for (const c of this.everyone) c.update(sim, this.world, !!battle.current);
        this.#keepApart();
        slideDoors(this.world.doors, this.everyone, sim, (name, pos) => this.sounds.door(name, pos));
        combat.update(sim);
        for (const c of squad) { this.#lootNow(c); this.#stoop(c, sim); }
        for (const c of this.selected) if (c.dead) this.selected.delete(c);
        if (this.player.dead && !leader.dead) this.select(leader);
        this.clock += sim * 1000;
        this.particles.update(sim);
      }
      this.#death(dt);
      this.#outlineSight(dt);
      this.#scroll(dt);
      this.hud.update();
    }
    this.cutaway.update(dt, playing ? this.player.pos : null, camera.fwd);
    camera.update(dt);
    this.draw();
    if (playing) this.#cursorTip();
  }

  // As in Fallout, one of those in view and at ease shifts about every few seconds, and is heard doing it. Not in combat
  #fidgets(dt) {
    if (this.battle.active || (this.#fidget -= dt) > 0) return;
    const { camera } = this, playing = this.state === "play";
    const list = this.everyone.filter(c => {
      if (!c.idle || (c.side === "player" && !playing) || this.hides(c.pos)) return false;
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
    for (const c of this.everyone) if (c.side !== "player") c.update(dt, this.world);
  }

  #death(dt) {
    if (!this.leader.dead) { this.deadFor = 0; return; }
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
    const squad = this.squad.filter(p => !p.dead);
    if (this.battle.active) for (const c of this.everyone) {
      if (c.dead) continue;   // those off the screen count too, or their outlines would pop up late when the view zooms out
      c.visible = c.side === "player" || squad.some(p => c.spots.some(s => this.world.sees(p.eye, s)));
      if (c.visible || squad.some(p => dist2d(c.pos, p.pos) < 2 + p.sheet.stat(1))) this.#seen.add(c);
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
    for (const d of this.world.doors) drawLeaves(batch, this.tiles[this.need], d);
  }

  // Characters who end up overlapping, after a blast say, ease apart
  #keepApart() {
    const list = this.everyone;
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
      let a = list[i], b = list[k];
      const d = dist2d(a.pos, b.pos);
      if (d >= 0.46 || !a.up || !b.up || Math.abs(a.pos[2] - b.pos[2]) > 1) continue;
      if (b.path.length && !a.path.length && a.side === "player") [a, b] = [b, a];   // whoever stands makes way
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
      if ((c.side === "player" && !playing) || (c !== player && this.hides(c.pos) && !(playing && this.#seen.has(c) && c.visible))) continue;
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
      if (!p.path.length || p.order) this.marker = null;
      else {
        const color = p.running ? [1, 0.78, 0.3] : [0.95, 0.95, 0.95];
        ring(m.pos, 0.42 + 0.06 * Math.sin(m.age * 7), color);
        if (p.running) ring(m.pos, 0.7, color);
      }
    }
    for (const b of new Set(this.squad.map(c => c.order?.target.body))) if (b) ring(b.pos, 0.95, [0.94, 0, 0]);
    if (this.squad.length > 1) for (const c of battle.current ? [p] : this.selected) if (!c.dead && !this.hides(c.pos)) ring(c.pos, c === p ? 0.8 : 0.7, c === p ? [0.1, 0.9, 0.1] : [0.05, 0.45, 0.05], 0.86);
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
