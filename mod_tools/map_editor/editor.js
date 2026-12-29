import { DROP, STEP, rayBox } from "../../engine/world.js";
import { Batch, KIND } from "../../engine/renderer.js";
import { clamp, mad } from "../../engine/math.js";
import { el } from "../../game/dom.js";
import { panel } from "../../game/panels.js";
import { mapList } from "../../game/maplist.js";
import { AssetList } from "./assetlist.js";
import { ASSETS } from "../../game/assets.js";
import { newMap, toMap, cellsOf, SMALLEST, LARGEST, LOWEST, HIGHEST, LEVEL } from "../../game/maps.js";
import { change, build, pave, move, erase, breakApart, pack, unpack, wallLine, wallRoom, area, line, isWall, isPaint, nextId, placeOf, meters, canLift } from "./mapedit.js";
import { NARROWEST, WIDEST, HIGHEST_BUILDING } from "../../game/building.js";
import { LOCAL, ARTERIAL, SIDEWALK, asphalt, joinEnds } from "../../game/roads.js";
import { checkMap } from "./mapcheck.js";
import { drawMap, drawObject, frame, handles, zoneOf, groupOf } from "./mapdraw.js";
import { savedMaps, loadMap, saveMap, autosave, dropAutosave, lostMap } from "../../game/mapfiles.js";
import { makeTown } from "../../game/town.js";
import { makeVault } from "../../game/vault.js";
import { sunAt, LAMPS } from "../../game/sun.js";

const GENERATORS = [["Urban", "urban", makeTown], ["Vault", "vault", makeVault]];
const SIZE = 40, START_DRAG = 4, YELLOW = [1, 0.85, 0.2], RED = [1, 0.2, 0.15], NAME = /^[A-Za-z0-9]([A-Za-z0-9 _-]{0,58}[A-Za-z0-9_-])?$/;
const LOOK = { egg: null, grid: false, flashes: [], shocks: [], time: 0 }, MAC = /^Mac/.test(navigator.platform ?? ""), CTRL = MAC ? "\u2318" : "Ctrl+";
const BACK = 200, MANY = 1500, AUTOSAVE = 30000;   // steps one can go back, objects drawn one by one while they are moved or selected, and time between copies in ms
const TOOLS = [["select", "Select", "V"], ["paint", "Paint", "B"], ["fill", "Rectangle", "U"], ["road", "Road", "T"], ["building", "Building", "H"], ["pick", "Pick", "I"]];
const GROUND_ONLY = "Ground lies at 0 or -0.1 m.";
const ONE_WAY = ["car"];   // can't be turned
let style = null;
const roleOf = o => ASSETS[o.t].role;

/** The map editor: a screen of its own. leave() is called to go back. The map is only ever changed by #commit, with what mapedit.js makes of it. */
export class Editor {
  /** Load the style sheet, once. Resolves when it can be opened. */
  static ready() { return style ??= new Promise((done, fail) => document.head.append(el("link", { rel: "stylesheet", href: new URL("editor.css", import.meta.url).href, onload: done, onerror: () => { style = null; fail(new Error("Can't load the editor.")); } }))); }

  z = 0;                   // the height things are put at, in steps of 0.1 m
  grid = true;
  tool = "select";
  brush = null;            // what the list has been clicked for: {make, r}
  chosen = new Set();      // selected objects
  held = null;             // what is being moved: {items, plans, d: how far by now [x, y, z], from: the cell it was taken by, box: the cells it covers, moved, fresh: not in the map yet, sticky: until the next click}
  stroke = null;           // a line, a rectangle or a selection being drawn: {tool, from, to: cells, ...}
  bend = null;             // a road or building being pulled by a handle: {plan: as it will be, was, side}
  box = null;              // an open window over the editor
  back = []; ahead = [];   // {objects, plans} before each change, and after those undone
  clip = null;             // what was copied, see pack()
  building = { storeys: 1, style: "concrete", ruined: false }; road = { w: LOCAL, worn: false };   // for the next one
  #handles = new WeakMap(); #copied = null; #lost = false;

  constructor(game, leave) {
    Object.assign(this, { game, leave, tiles: game.tiles.all });
    const menus = [
      this.#menu("File", [["New", () => this.#clean(() => this.#new())], ["Load", () => this.#clean(() => this.#load())], ["Save", () => this.#save(), CTRL + "S"], ["Save as...", () => this.#saveAs()]]),
      this.#menu("Edit", [["Undo", () => this.undo(), CTRL + "Z"], ["Redo", () => this.redo(), CTRL + "Y"], null, ["Cut", () => this.cut(), CTRL + "X"], ["Copy", () => this.copy(), CTRL + "C"], ["Paste", () => this.paste(), CTRL + "V"], ["Duplicate", () => this.duplicate(), CTRL + "D"],
        ["Delete", () => this.remove(), "Del"], ["Select all", () => this.#choose(this.map.objects.filter(o => this.#visible(o))), CTRL + "A"], null, ["Break apart", () => this.#breakApart()], ["Save as prefab...", () => this.#savePrefab()], null, ["Check map", () => this.#check(), "C"],
        ["Generate", GENERATORS.map(([title, kind, make]) => [title, () => this.#clean(() => this.#generate(title, kind, make))])]])
    ];
    const word = (text, onclick, title = "") => el("button.word", { onclick, title }, text);
    this.title = el("span.name", {}); this.said = el("span.said", { role: "status" }); this.where = el("span.where", {});
    const bar = el(".toolbar.metal", {}, ...menus, word("Play", () => this.play(), "From the start. P: from the cursor"), this.title, this.said, this.where, word("EXIT", () => this.#clean(this.leave)));
    this.level = el(".level", {}, el("b", {}));
    const steps = HIGHEST - LOWEST, share = z => (z - LOWEST) / steps * 100 + "%";
    this.scale = el(".scale.glass", { title: "Page Up, Page Down: 0.1 m. With Shift: 2 m", onpointerdown: e => { this.scale.setPointerCapture(e.pointerId); this.#slide(e); }, onpointermove: e => { if (e.buttons & 1) this.#slide(e); } },
      el(".ticks", { style: { backgroundSize: `100% ${100 / steps}%` } }), ...Array.from({ length: steps / LEVEL + 1 }, (_, k) => el(".zone", { style: { bottom: share(LOWEST + k * LEVEL) } }, el("span", {}, meters(LOWEST + k * LEVEL).replace(".0", "")))), this.level);
    this.list = new AssetList(game, (item, e) => this.#grab(item, e));
    this.tools = el(".tools.metal", {}, ...TOOLS.map(([id, title, key]) => { const b = el("button.word", { title: "Key: " + key, onclick: () => this.setTool(id) }, title); b.dataset.tool = id; return b; }));
    this.props = el(".props.metal", { hidden: true });
    this.knobs = el(".knobs", {});
    this.root = el(".screen.editor", {}, this.knobs, bar, this.list.root, el(".height.metal", {}, el("h3", {}, "Height"), this.scale), this.tools, this.props);
    this.#open(newMap("urban", SIZE, SIZE));
    this.#listen();
    this.setHeight(0);
    this.setTool("select");
    this.#begin();
  }

  async #begin() {
    try {
      await savedMaps();
      const lost = await lostMap();
      if (lost && !this.dirty && !this.box) {
        this.#lost = true;
        const drop = () => { this.#close(); this.#forget(); }, keep = () => { this.#close(); this.#open(lost); this.saved = null; this.#names(); };
        this.#show(panel("UNSAVED MAP", () => {}, {}, el("p", {}, `${lost.name ?? "Untitled"} was never saved.`), el(".ends", {}, el("button.word", { onclick: keep }, "RECOVER"), el("button.word", { onclick: drop }, "DISCARD"))));
      }
      await this.#loadPrefabs();
    } catch (e) { this.say("Maps can't be saved. " + e.message); }   // better now than after an hour's work
  }

  /* ---- menus and windows ---- */

  // A button with a list under it. entries: [title, what it does, or entries of its own, key], or null for a line
  #menu(title, entries, inner = false) {
    const list = el(".entries.metal", {}, ...entries.map(entry => {
      if (!entry) return el("hr", {});
      const [name, act, key = ""] = entry;
      return Array.isArray(act) ? this.#menu(name, act, true) : el("button.word", { onclick: () => { this.#closeMenus(); act(); } }, el("span", {}, name), el("kbd", {}, key));
    }));
    const root = el(".menu" + (inner ? ".inner" : ""), {}), open = on => { root.classList.toggle("open", on); button.setAttribute("aria-expanded", on); };
    const button = el("button.word", { "aria-haspopup": "true", "aria-expanded": "false", onclick: () => { const was = root.classList.contains("open"); if (inner) return open(true); this.#closeMenus(); open(!was); } }, title + (inner ? " \u25b8" : ""));
    if (inner) { root.onmouseenter = () => open(true); root.onmouseleave = () => open(false); }
    else root.onmouseenter = () => { if (this.root?.querySelector(".toolbar > .menu.open") && !root.classList.contains("open")) { this.#closeMenus(); open(true); } };
    root.append(button, list);
    return root;
  }
  #closeMenus() { for (const m of this.root.querySelectorAll(".menu.open")) { m.classList.remove("open"); m.firstChild.setAttribute("aria-expanded", "false"); } }

  #show(box) { this.box?.root.remove(); this.box = box; if (box) { this.root.append(box.root); box.root.querySelector("input, button")?.focus(); } }
  #close = () => this.#show(null);
  say(text) { this.said.textContent = text; }

  get dirty() { return this.saved?.objects !== this.map.objects || this.saved?.plans !== this.map.plans; }

  // Go on, but not before asking if there is something to lose
  #clean(go) {
    this.#cancel();
    if (!this.dirty) return go();
    const yes = () => { this.#close(); this.#forget(); go(); };
    this.#show(panel("UNSAVED CHANGES", this.#close, {}, el("p", {}, "They will be lost."), el(".ends", {}, el("button.word", { onclick: this.#close }, "CANCEL"), el("button.word", { onclick: yes }, "DISCARD"))));
  }

  #new() {
    let kind = "urban";
    const field = name => { const i = el("input.glass", { type: "number", min: SMALLEST, max: LARGEST, value: SIZE, "aria-label": name }); i.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") done(); if (e.key === "Escape") this.#close(); }; return i; };
    const w = field("Width"), h = field("Length"), size = i => clamp(Math.round(Number(i.value)) || SIZE, SMALLEST, LARGEST);
    const kinds = GENERATORS.map(([title, k]) => el("button" + (k === kind ? ".on" : ""), { onclick: e => { kind = k; for (const b of kinds) b.classList.toggle("on", b === e.currentTarget); } }, title));
    const done = () => { this.#close(); this.#open(newMap(kind, size(w), size(h))); };
    this.#show(panel("NEW MAP", this.#close, { Enter: done }, el(".places.glass", {}, ...kinds), el(".amount", {}, w, el("span", {}, "x"), h, el("span", {}, "m")), el(".ends", {}, el("button.word", { onclick: done }, "CREATE"), el("button.word", { onclick: this.#close }, "CANCEL"))));
  }

  #load() { this.#show(mapList("LOAD MAP", this.#close, async name => { const { map, lost } = await loadMap(name); this.#close(); this.#open(map); if (lost) this.say(`${lost} objects left out: unknown or damaged.`); })); }

  // Save under a name, after asking if there is another one by it. then(): once that is done
  async #store(kind, name, map, replace, then) {
    try {
      if (!await saveMap(name, map, replace, kind)) {
        const yes = () => { this.#close(); this.#store(kind, name, map, true, then); };
        return this.#show(panel("REPLACE", this.#close, {}, el("p", {}, `There is one called ${name}.`), el(".ends", {}, el("button.word", { onclick: this.#close }, "CANCEL"), el("button.word", { onclick: yes }, "REPLACE"))));
      }
    } catch (e) { return this.say(e.message); }
    then();
  }

  #save(name = this.map.name, replace = name === this.map.name) {
    this.#cancel();
    if (!name) return this.#saveAs();
    const { map } = this, now = { objects: map.objects, plans: map.plans };
    return this.#store("maps", name, { ...map }, replace, () => {
      if (this.map !== map) return;
      map.name = name;
      this.saved = now;
      if (!this.dirty) this.#forget();
      this.say("Saved.");
      this.#names();
    });
  }

  #ask(title, value, done) {
    const input = el("input.glass.long", { type: "text", maxLength: 60, spellcheck: false, value, "aria-label": "Name" }), note = el("p.said", { role: "alert" });
    const go = () => { const name = input.value.trim(); if (!NAME.test(name)) { note.textContent = "Letters, digits, spaces, - and _ only."; return; } this.#close(); done(name); };
    input.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") go(); if (e.key === "Escape") this.#close(); };
    this.#show(panel(title, this.#close, {}, input, note, el(".ends", {}, el("button.word", { onclick: go }, "SAVE"), el("button.word", { onclick: this.#close }, "CANCEL"))));
    input.select();
  }
  #saveAs() { this.#ask("SAVE MAP AS", this.map.name ?? "", name => this.#save(name)); }

  #generate(title, kind, make) { this.#open(toMap(make(1 + Math.floor(Math.random() * 99999)), kind)); this.saved = null; this.#names(); this.say(title + " map generated."); }

  #check() {
    const found = checkMap(this.map), go = ({ at }) => { this.#close(); if (!at) return; this.#look(at); this.setHeight(Math.max(this.z, at[2])); if (zoneOf(this.z) !== zoneOf(at[2])) this.setHeight(at[2]); this.spot = { at, until: this.game.time + 6 }; };
    this.#show(panel("CHECK MAP", this.#close, {}, el(".finds.glass", {}, ...(found.length ? found.map(f => el("button.map", { onclick: () => go(f) }, el("span", {}, f.text), el("span", {}, f.at ? `${Math.floor(f.at[0])}, ${Math.floor(f.at[1])}` : ""))) : [el("p", {}, "All is well.")])), el("button.word", { onclick: this.#close }, "CLOSE")));
  }

  /* ---- a copy in case of accidents ---- */

  #forget() { this.#copied = null; if (this.#lost) { this.#lost = false; dropAutosave().catch(() => {}); } }
  #autosave() {
    const { objects, plans } = this.map;
    if (!this.dirty || this.held?.moved || (this.#copied?.objects === objects && this.#copied.plans === plans)) return;
    this.#copied = { objects, plans };
    this.#lost = true;
    autosave(this.map).catch(() => { this.#copied = null; });
  }

  /* ---- trying it out ---- */

  /** Play the map as it is now. at: from there, [x, y, z in steps]. */
  play(at = null) {
    this.#cancel();
    this.#autosave();
    try { this.game.tryMap(this.map, at && [at[0], at[1], at[2] * STEP], this); } catch (e) { this.say(e.message); }
  }
  pause() { const { camera } = this.game; this.view = { focus: [...camera.focus], zoom: camera.zoomGoal }; this.dispose(); }
  resume() {
    const { camera, renderer } = this.game;
    Object.assign(camera, { focus: this.view.focus, zoom: this.view.zoom, zoomGoal: this.view.zoom });
    renderer.canvas.style.cursor = "";
    this.#listen();
    this.redraw();
  }

  /* ---- the map ---- */

  #open(map) {
    this.map = map;
    this.chosen = new Set(); this.held = this.stroke = this.bend = null;
    this.back = []; this.ahead = [];
    this.saved = { objects: map.objects, plans: map.plans };
    const start = map.objects.find(o => o.t === "start"), { camera } = this.game;
    camera.focus = [start?.x ?? map.width / 2, start?.y ?? map.height / 2, 0];
    this.say("");
    this.#names();
    this.redraw();
    this.#options();
  }

  #names() { this.title.textContent = `${this.map.name ?? "Untitled"}${this.dirty ? "*" : ""}  ${this.map.width} x ${this.map.height}`; }

  /** The only way the map changes. chosen: what is selected then. */
  #commit({ objects, plans }, chosen = []) {
    this.back.push({ objects: this.map.objects, plans: this.map.plans });
    if (this.back.length > BACK) this.back.shift();
    this.ahead = [];
    this.#become({ objects, plans }, chosen);
  }
  #become({ objects, plans }, chosen = []) { Object.assign(this.map, { objects, plans }); this.say(""); this.#names(); this.redraw(); this.#choose(chosen); }
  #step(from, to) {
    this.#cancel();
    const was = from.pop();
    if (!was) return;
    to.push({ objects: this.map.objects, plans: this.map.plans });
    this.#become(was);
  }
  undo() { this.#step(this.back, this.ahead); }
  redo() { this.#step(this.ahead, this.back); }

  /** Hand the map to the renderer. What is being moved is drawn apart, every frame. */
  redraw() {
    const { map, tiles, held, game: { renderer } } = this, { width: w, height: h } = map, batch = new Batch();
    const { ground, covered } = drawMap(batch, tiles, map, new Set(held?.moved && !held.fresh ? held.items : []));
    renderer.setWorld(batch, { shade: new Uint8Array(w * h).fill(150), road: new Uint8Array(w * h), w, h, storeys: [0] }, DROP, map.kind === "vault", tiles.maps, ground, covered);
    this.#bare();
  }
  #bare() { this.game.renderer.bare = this.map.kind === "vault" || zoneOf(this.z) < 0; }   // the ground is not in the way of what lies under it

  setHeight(z) {
    this.z = clamp(z, LOWEST, HIGHEST);
    this.level.style.bottom = (this.z - LOWEST) / (HIGHEST - LOWEST) * 100 + "%";
    this.level.firstChild.textContent = meters(this.z);
    if ([...this.chosen].some(o => !o.g && !this.#visible(o))) this.#choose([...this.chosen].filter(o => o.g || this.#visible(o)));
    this.#bare();
  }
  #slide(e) { const r = this.scale.getBoundingClientRect(); this.setHeight(Math.round(LOWEST + (r.bottom - e.clientY) / r.height * (HIGHEST - LOWEST))); }

  /** Shown are the zone of the height that is set, and all below it. */
  #visible(o) { const zone = zoneOf(o.z), now = zoneOf(this.z); return now < 0 ? zone < 0 : zone <= now; }

  // The object under a point of the screen
  #pick(x, y) {
    const { o, d } = this.game.camera.ray(x, y);
    let best = null, t = 1000;
    for (const it of this.map.objects) {
      if (!this.#visible(it)) continue;
      let boxes = this.#handles.get(it);
      if (!boxes) this.#handles.set(it, boxes = handles(it));
      for (const b of boxes) { const hit = rayBox(o, d, b, t); if (hit && hit.t < t) { best = it; t = hit.t; } }
    }
    return best;
  }

  /* ---- what is selected ---- */

  #choose(list) { this.chosen = new Set(list); this.#options(); }
  // All that belongs together with an object
  #whole(o) { return o.g ? this.map.objects.filter(p => p.g === o.g) : [o]; }
  /** The road, building or group that is selected, if it is just one. */
  get plan() {
    const [first] = this.chosen, g = first?.g;
    if (!g) return null;
    for (const o of this.chosen) if (o.g !== g) return null;
    return this.map.plans.find(p => p.id === g) ?? null;
  }

  remove() { if (!this.chosen.size || this.held?.moved) return; this.held = null; this.#commit(erase(this.map, [...this.chosen])); }
  copy() { if ([...this.chosen].some(o => o.t !== "start")) { this.clip = pack([...this.chosen], this.map.plans); this.say("Copied."); return true; } }
  cut() { if (this.copy()) this.remove(); }
  paste() { if (this.clip) this.#carry(this.clip, true); }
  duplicate() { if ([...this.chosen].some(o => o.t !== "start")) this.#carry(pack([...this.chosen], this.map.plans), true); }
  #breakApart() { if ([...this.chosen].some(o => o.g)) { const at = new Set(this.chosen); this.#commit(breakApart(this.map, [...at])); this.say("Single assets now."); } }

  #savePrefab() {
    const items = [...this.chosen].filter(o => o.t !== "start");
    if (!items.length) return this.say("Select something first.");
    const map = pack(breakApart({ objects: items, plans: [] }, items).objects);
    this.#ask("SAVE AS PREFAB", "", name => this.#store("prefabs", name, map, false, async () => { await this.#loadPrefabs(); this.say("Saved as a prefab."); }));
  }
  async #loadPrefabs() {
    const list = [];
    for (const { name } of await savedMaps("prefabs")) try { const { map } = await loadMap(name, "prefabs"); if (map.objects.length) list.push({ name, map: pack(map.objects) }); } catch (e) { this.say(`${name}: ${e.message}`); }
    if (this.game.screen !== this) return;
    this.list.setPrefabs(list);
    this.redraw();
  }

  // Settings of the tool, or of what is selected
  #options() {
    const { plan, chosen, tool } = this, word = (text, onclick) => el("button.word", { onclick }, text), rows = [];
    const pick = (label, options, now, set) => rows.push(el(".row", {}, el("span", {}, label), ...options.map(([text, v]) => el("button.word" + (v === now ? ".on" : ""), { onclick: () => set(v) }, text))));
    const type = plan?.type ?? (tool === "road" || tool === "building" ? tool : null);
    if (type === "building") {
      const b = plan ?? this.building, set = more => { Object.assign(this.building, more); if (plan) this.#build({ ...plan, ...more }); else this.#options(); };
      pick("Walls", [["Concrete", "concrete"], ["Brick", "brick"]], b.style, style => set({ style }));
      pick("Storeys", Array.from({ length: HIGHEST_BUILDING }, (_, k) => [String(k + 1), k + 1]), b.storeys, storeys => set({ storeys }));
      pick("Ruined", [["No", false], ["Yes", true]], b.ruined, ruined => set({ ruined }));
      if (plan) rows.push(word("OTHER ROOMS", () => this.#build({ ...plan, seed: 1 + Math.floor(Math.random() * 99999) })));
    } else if (type === "road") {
      const r = plan ?? this.road, across = r.dir === "x" ? "y" : "x", set = more => { Object.assign(this.road, more); if (plan) this.#pave({ ...plan, ...more, [across]: plan[across] + Math.floor(plan.w / 2) - Math.floor((more.w ?? plan.w) / 2) }); else this.#options(); };
      pick("Width", [[LOCAL + " m", LOCAL], [ARTERIAL + " m", ARTERIAL]], r.w, w => set({ w }));
      pick("Worn", [["No", false], ["Yes", true]], r.worn, worn => set({ worn }));
    }
    if (chosen.size) {
      const [o] = chosen;
      rows.unshift(el("h3", {}, plan ? { building: "Building", road: "Road", group: plan.name }[plan.type] : chosen.size === 1 ? ASSETS[o.t].label : chosen.size + " selected"));
      if ([...chosen].some(o => o.g)) rows.push(word("BREAK APART", () => this.#breakApart()));
      if (chosen.size > 1) rows.push(word("SAVE AS PREFAB", () => this.#savePrefab()));
    } else if (rows.length) rows.unshift(el("h3", {}, type === "road" ? "New road" : "New building"));
    this.props.replaceChildren(...rows);
    this.props.hidden = !rows.length;
    // Handles to pull at
    const sides = !plan ? [] : plan.type === "building" ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] : plan.type === "road" ? (plan.dir === "x" ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]]) : [];
    this.knobs.replaceChildren(...sides.map(side => Object.assign(el("button", { "aria-label": "Resize", onpointerdown: e => { if (e.button) return; e.preventDefault(); this.bend = { plan, was: plan, side }; } }), { side })));
  }

  setTool(tool) {
    this.#cancel();
    this.tool = tool;
    for (const b of this.tools.children) b.classList.toggle("on", b.dataset.tool === tool);
    this.list.mark(tool === "paint" || tool === "fill" ? this.brush?.make : null);
    if (tool !== "select") this.#choose([]); else this.#options();
    if ((tool === "paint" || tool === "fill") && !this.brush) this.say("Pick an asset from the list.");
  }

  /* ---- roads and buildings ---- */

  #build(plan) {
    const { map } = this, { x, y, z, w, h } = plan;
    if (Math.min(w, h) < NARROWEST || Math.max(w, h) > WIDEST) return this.say(`${NARROWEST} to ${WIDEST} m a side.`);
    if (x < 1 || y < 1 || x + w >= map.width || y + h >= map.height) return this.say("It doesn't fit there.");
    const storeys = Math.min(plan.storeys, Math.floor((HIGHEST - z) / LEVEL)), out = build(map, { ...plan, storeys });
    this.#commit(out, out.objects.filter(o => o.g === plan.id));
    if (out.storeys < plan.storeys) this.say(`There is room for ${out.storeys} ${out.storeys === 1 ? "storey" : "storeys"} only.`);
    if (zoneOf(this.z) < zoneOf(z)) this.setHeight(z);
  }
  #pave(road) {
    const { map } = this, along = road.dir === "x" ? "x" : "y", size = road.dir === "x" ? map.width : map.height, from = clamp(road[along], 0, size - road.w), to = clamp(road[along] + road.len, from + road.w, size);
    road = joinEnds({ ...road, [along]: from, len: to - from }, map);
    const out = pave(map, road);
    this.#commit(out, out.objects.filter(o => o.g === road.id));
  }
  // The road or building that is being drawn
  #drawn() {
    const { from: [i0, j0], to: [i1, j1], tool } = this.stroke, id = nextId(this.map);
    if (tool === "building") return { id, type: "building", x: Math.min(i0, i1), y: Math.min(j0, j1), z: Math.max(0, Math.round(this.z / LEVEL) * LEVEL), w: Math.abs(i1 - i0) + 1, h: Math.abs(j1 - j0) + 1, seed: 1 + (i0 * 131 + j0 * 17 + this.back.length) % 99991, ...this.building };
    const { w } = this.road, x = Math.abs(i1 - i0) >= Math.abs(j1 - j0), side = Math.floor(w / 2), len = Math.max(w, Math.abs(x ? i1 - i0 : j1 - j0) + 1);
    return { id, type: "road", dir: x ? "x" : "y", x: x ? Math.min(i0, i1) : i0 - side, y: x ? j0 - side : Math.min(j0, j1), len, ...this.road };
  }
  #pull([i, j]) {
    const { was, side: [a, b] } = this.bend;
    if (was.type === "road") {
      const k = was.dir === "x" ? "x" : "y", at = was.dir === "x" ? i : j, end = was[k] + was.len;
      this.bend.plan = (a || b) < 0 ? { ...was, [k]: Math.min(at, end - was.w), len: end - Math.min(at, end - was.w) } : { ...was, len: Math.max(was.w, at + 1 - was[k]) };
      return;
    }
    const pull = (s, from, size, at) => s < 0 ? [Math.min(at, from + size - NARROWEST), from + size - Math.min(at, from + size - NARROWEST)] : s > 0 ? [from, Math.max(NARROWEST, at + 1 - from)] : [from, size];
    const [x, w] = pull(a, was.x, was.w, i), [y, h] = pull(b, was.y, was.h, j);
    this.bend.plan = { ...was, x, y, w, h };
  }

  /* ---- the mouse ---- */

  #cell(x, y, z = this.z) { const p = this.game.camera.ground(x, y, z * STEP); return [Math.floor(p[0]), Math.floor(p[1])]; }

  #listen() {
    const { input, camera, renderer: { canvas } } = this.game;
    let last = null;
    const move = e => {
      if (last && (input.buttons.has(1) || input.buttons.has(2))) { const by = camera.pan(e.clientX - last[0], e.clientY - last[1]); this.#look(mad(camera.focus, by, -1)); }   // the ground stays under the cursor
      last = [e.clientX, e.clientY];
      const { held, stroke, bend } = this, down = e.buttons & 1;
      if (!held && !stroke && !bend) return;
      if (!down && !held?.sticky) return this.#cancel();   // let go of outside the window
      if (held) {
        held.over = document.elementFromPoint(e.clientX, e.clientY) === canvas;
        if (!held.moved && (held.sticky || Math.hypot(e.clientX - held.start[0], e.clientY - held.start[1]) >= START_DRAG)) { held.moved = true; if (!held.fresh) this.redraw(); }
      }
      this.#onward(e.clientX, e.clientY);
    };
    const up = e => { if (e.button !== 0) return; if (this.held && !this.held.sticky) this.#drop(); else if (this.bend) this.#bent(); else if (this.stroke) this.#drawnOut(); };
    const down = e => { if (!e.target.closest?.(".menu")) this.#closeMenus(); if (!e.target.closest?.("input")) { this.list.search.blur(); setTimeout(() => { if (!this.box) document.activeElement?.blur?.(); }); } };
    const stay = e => { if (this.dirty) e.preventDefault(); };
    const all = [["pointermove", move], ["pointerup", up], ["pointerdown", down], ["beforeunload", stay], ["keydown", e => this.#shortcut(e)]];
    for (const [name, f] of all) window.addEventListener(name, f, true);
    const timer = setInterval(() => this.#autosave(), AUTOSAVE);
    this.dispose = () => { clearInterval(timer); for (const [name, f] of all) window.removeEventListener(name, f, true); };
  }

  // The cursor is over another spot
  #onward(x, y) { if (this.held) this.#drag(x, y); else if (this.bend) this.#pull(this.#cell(x, y, this.bend.was.z ?? 0)); else if (this.stroke) this.#draw(x, y); }

  #look([x, y]) { this.game.camera.focus = [clamp(x, -5, this.map.width + 5), clamp(y, -5, this.map.height + 5), 0]; }

  /** The left button went down on the map. */
  click(x, y) {
    if (this.box) return;
    if (this.held?.sticky) { this.held.over = true; this.held.moved = true; this.#drag(x, y); return this.#drop(); }
    const { tool } = this, more = this.game.input.held.has("ShiftLeft") || this.game.input.held.has("ShiftRight"), cell = this.#cell(x, y);
    if (tool === "pick") return this.#eyedrop(x, y);
    if (tool === "road" || tool === "building") { this.#choose([]); this.stroke = { tool, from: cell, to: cell }; return; }
    if (tool === "paint" || tool === "fill") {
      if (!this.brush) return this.say("Pick an asset from the list.");
      this.stroke = { tool, from: cell, to: cell, last: cell, start: [x, y], put: new Map() };
      return this.#draw(x, y);
    }
    const o = this.#pick(x, y);
    if (!o || more) { this.stroke = { tool: "select", from: cell, start: [x, y], at: [x, y], more, o }; return; }
    if (!this.chosen.has(o)) this.#choose(this.#whole(o)); else if (this.chosen.size > 1) this.single = o;   // it may be the start of moving them all
    this.#hold([...this.chosen], o, x, y);
  }

  // Take hold of things in the map by one of them
  #hold(items, o, x, y) {
    this.held = { items, by: o, d: [0, 0, 0], from: this.#cell(x, y, o.z), ...reachOf(items), start: [x, y], at: [x, y], moved: false, over: true };
  }
  // Have something new at the cursor: what pack() has made. sticky: until the next click, or as long as the button is down
  #carry(what, sticky, start = null, item = null) {
    this.#cancel();
    const { input } = this.game, items = what.objects, reach = reachOf(items);
    const at = start ?? [input.x, input.y];
    this.held = { items, plans: what.plans, what, item, d: [0, 0, 0], from: [(reach.x0 + reach.x1) >> 1, (reach.y0 + reach.y1) >> 1], ...reach, start: at, at, moved: sticky, over: sticky && input.inside, fresh: true, sticky };
    this.#drag();
  }

  // The button went down in the list: drag it off, or click to paint with it
  #grab(item, e) {
    if (e.button !== 0 || this.box) return;
    e.preventDefault();
    this.#cancel();
    const { make } = item;
    if (make.prefab) return this.#carry({ ...make.map, objects: make.map.objects.map(o => ({ ...o, g: 1 })), plans: [{ id: 1, type: "group", name: make.prefab }] }, false, [e.clientX, e.clientY], item);
    this.#carry({ objects: [{ ...make, x: 0.5, y: 0.5, z: 0, r: facing(make) }], plans: [] }, false, [e.clientX, e.clientY], item);
  }

  #drag(x = this.held.at[0], y = this.held.at[1]) {
    const { held, map } = this, z = held.fresh ? this.z : held.by.z + held.d[2], [i, j] = this.#cell(x, y, z);
    held.at = [x, y];
    held.d = [i - held.from[0], j - held.from[1], held.fresh ? this.z : held.d[2]];
    held.fits = held.x0 + held.d[0] >= 0 && held.y0 + held.d[1] >= 0 && held.x1 + held.d[0] < map.width && held.y1 + held.d[1] < map.height && canLift(held.items, held.d[2]) && held.z0 + held.d[2] >= LOWEST && held.z1 + held.d[2] <= HIGHEST;
  }

  #drop() {
    const { held, map, single } = this, { items, d, moved, over, fits, fresh, item, sticky } = held;
    this.held = this.single = null;
    if (!moved) {
      if (item?.make.prefab) this.#carry(held.what, true);   // a click on a prefab has it follow the cursor
      else if (item) { this.brush = { make: item.make, r: facing(item.make) }; this.setTool(this.tool === "fill" ? "fill" : "paint"); this.say(""); }
      else if (single) this.#choose(this.#whole(single));
      return;
    }
    if (over && fits && (fresh || d.some(Boolean))) {
      const out = fresh ? unpack(map, held.what, d) : move(map, items, d);
      if (item) this.list.used(item.make);
      return this.#commit(out, out.chosen);
    }
    const why = canLift(items, d[2]) ? "It doesn't fit there." : GROUND_ONLY;
    if (sticky && over) { this.held = held; return this.say(why); }
    if (!fresh) this.redraw();
    if (over && !fits) this.say(why);
  }

  #cancel() {
    const { held } = this;
    this.held = this.stroke = this.bend = this.single = null;
    if (held?.moved && !held.fresh) this.redraw();
  }

  #bent() { const { plan, was } = this.bend; this.bend = null; if (JSON.stringify(plan) !== JSON.stringify(was)) if (plan.type === "road") this.#pave(plan); else this.#build(plan); }

  // Go on with a line, a rectangle or a selection
  #draw(x, y) {
    const { stroke: s, brush, map } = this, cell = s.to = this.#cell(x, y);
    if (s.tool === "select") { s.at = [x, y]; return; }
    if (s.tool === "road" || s.tool === "building") return;
    const { make, r } = brush, inside = o => cellsOf(o).every(([i, j]) => i >= 0 && j >= 0 && i < map.width && j < map.height);
    const same = s.from[0] === cell[0] && s.from[1] === cell[1];
    let list;
    if (isWall(make)) list = s.tool === "fill" && !same ? wallRoom(make, s.from, cell, this.z) : wallLine(make, s.from, cell, this.z, r);
    else if (!isPaint(make)) list = area(make, cell, cell, this.z, r);   // one at a time
    else if (s.tool === "fill") list = area(make, s.from, cell, this.z, r);
    else { for (const c of line(s.last, cell)) s.put.set(c.join(), area(make, c, c, this.z, r)[0]); s.last = cell; list = [...s.put.values()]; }
    s.list = canLift(list, 0) ? list.filter(inside) : [];
    if (list.length && !s.list.length && list.some(inside)) this.say(GROUND_ONLY);
  }

  #drawnOut() {
    const s = this.stroke, plan = s.tool === "road" || s.tool === "building" ? this.#drawn() : null;
    this.stroke = null;
    if (plan?.type === "road") return this.#pave(plan);
    if (plan) return this.#build(plan);
    if (s.tool !== "select") { if (s.list?.length) { this.#commit(change(this.map, { add: s.list })); this.list.used(this.brush.make); } return; }
    // What stands in the frame, in the zone of the edit height
    const [x0, x1] = [s.start[0], s.at[0]].sort((a, b) => a - b), [y0, y1] = [s.start[1], s.at[1]].sort((a, b) => a - b), old = s.more ? [...this.chosen] : [];
    if (x1 - x0 < START_DRAG && y1 - y0 < START_DRAG) {
      if (!s.o) return this.#choose(old);
      const whole = this.#whole(s.o), had = this.chosen.has(s.o);
      return this.#choose(had ? old.filter(o => !whole.includes(o)) : [...old, ...whole]);
    }
    const { camera } = this.game, zone = zoneOf(this.z), found = this.map.objects.filter(o => { if (zoneOf(o.z) !== zone) return false; const [x, y] = camera.project([o.x, o.y, o.z * STEP]); return x >= x0 && x <= x1 && y >= y0 && y <= y1; });
    const groups = new Set(found.map(o => o.g).filter(Boolean));
    this.#choose([...old, ...found, ...(groups.size ? this.map.objects.filter(o => groups.has(o.g)) : [])]);
  }

  #eyedrop(x, y) {
    const o = this.#pick(x, y);
    if (!o) return;
    if (o.t === "start") return this.setTool("select");
    const make = { t: o.t };
    for (const k of ["door", "c"]) if (o[k]) make[k] = o[k];
    this.brush = { make, r: o.r };
    this.setHeight(o.z);
    this.setTool("paint");
    this.say(ASSETS[o.t].label);
  }

  /* ---- keys ---- */

  // Those with Ctrl, which the game itself has no use for
  #shortcut(e) {
    if (!(MAC ? e.metaKey : e.ctrlKey) || e.altKey) return;
    const key = e.key.toLowerCase(), typing = e.target.closest?.("input"), act = { z: () => e.shiftKey ? this.redo() : this.undo(), y: () => this.redo(), x: () => this.cut(), c: () => this.copy(), v: () => this.paste(), d: () => this.duplicate(), a: () => { this.setTool("select"); this.#choose(this.map.objects.filter(o => this.#visible(o))); } }[key];
    if (key === "s") { e.preventDefault(); if (!this.box) if (e.shiftKey) this.#saveAs(); else this.#save(); return; }
    if (!act || typing || this.box) return;
    e.preventDefault();
    if (!e.repeat || key === "z" || key === "y") act();
  }

  key(code, e) {
    if (this.box) return this.box.key(code);
    const tool = TOOLS.find(([, , k]) => code === "Key" + k)?.[0], { input } = this.game;
    if (code === "Escape") {
      if (this.held || this.stroke || this.bend) this.#cancel(); else if (this.root.querySelector(".menu.open")) this.#closeMenus(); else if (this.tool !== "select") this.setTool("select"); else if (this.chosen.size) this.#choose([]); else this.#clean(this.leave);
    } else if (tool === "pick") { if (input.inside) this.#eyedrop(input.x, input.y); else this.setTool("pick"); }
    else if (tool) this.setTool(tool);
    else if (code === "KeyR") this.#turn();
    else if (code === "Delete" || code === "Backspace") this.remove();
    else if (code === "KeyG") this.grid = !this.grid;
    else if (code === "KeyC") this.#check();
    else if (code === "KeyP") { const at = input.inside && this.#cell(input.x, input.y); this.play(at && at[0] >= 0 && at[1] >= 0 && at[0] < this.map.width && at[1] < this.map.height ? [at[0] + 0.5, at[1] + 0.5, this.z] : null); }
    else if (code === "Slash") { e.preventDefault(); this.list.search.focus(); }
    else this.repeat(code, e);
  }

  /** Keys that go on when held down. */
  repeat(code, e) {
    if (this.box || !["PageUp", "PageDown"].includes(code)) return;
    e.preventDefault();
    const up = code === "PageUp", { held } = this, own = held && !held.fresh, z = own ? held.by.z + held.d[2] : this.z;
    if (!held && !this.stroke && this.tool === "select" && this.chosen.size) return this.#lift(up ? 1 : -1, e.shiftKey);
    const to = clamp(!e.shiftKey ? z + (up ? 1 : -1) : up ? (Math.floor(z / LEVEL) + 1) * LEVEL : (Math.ceil(z / LEVEL) - 1) * LEVEL, LOWEST, HIGHEST);
    const inHand = held?.items ?? (this.brush && ["paint", "fill"].includes(this.tool) ? [{ ...this.brush.make, z: 0 }] : []), by = own ? held.by.z : 0;
    if (!e.shiftKey && canLift(inHand, z - by) && !canLift(inHand, to - by)) return this.say(GROUND_ONLY);
    if (own) held.d[2] = to - held.by.z;   // what is held goes along
    this.setHeight(to);
    if (held) this.#drag();
    if (this.stroke?.list) this.#draw(this.game.input.x, this.game.input.y);
  }

  // What is selected goes up or down, by a step or a storey
  #lift(way, far) {
    const items = [...this.chosen], dz = far ? way * LEVEL : way, z = items.map(o => o.z);
    if (this.plan?.type === "road" || !canLift(items, dz)) return this.say(this.plan?.type === "road" ? "Roads stay at -0.1 m." : GROUND_ONLY);
    if (Math.min(...z) + dz < LOWEST || Math.max(...z) + dz > HIGHEST) return;
    const out = move(this.map, items, [0, 0, dz]);
    this.#commit(out, out.chosen);
    this.setHeight(Math.min(...z) + dz);
  }

  // A quarter turn to the left. Some can't face every way: the ground has a tile for each, stairs go up north or east, and doors slide where the camera sees them
  #turn() {
    const { held, plan, chosen } = this, no = () => this.say("This can't be turned.");
    const turned = o => {
      const role = roleOf(o), { k, s, ...n } = o;
      if (role === "floor" || role === "start" || o.p || o.b || ONE_WAY.includes(role) || o.t === "elevator_car_roof") return null;
      if (role === "person") n.a = Math.round(((o.a ?? 0) + Math.PI / 4) % (2 * Math.PI) * 1e4) / 1e4;
      else if (role === "stairs") n.r = o.r ^ 1;
      else if (o.door) n.r = o.r === 3 ? 2 : 3;
      else n.r = (o.r + 1) % 4;
      return n;
    };
    if (this.tool === "paint" || this.tool === "fill") { const n = this.brush && turned({ ...this.brush.make, r: this.brush.r }); if (!n) return no(); this.brush.r = n.r; if (n.a) this.brush.make = { ...this.brush.make, a: n.a }; return; }
    if (held?.moved) {
      if (held.items.length !== 1) return no();
      const n = turned(held.items[0]);
      if (!n) return no();
      if (held.fresh) { held.items = [n]; held.what = { ...held.what, objects: [n] }; Object.assign(held, reachOf([n])); return this.#drag(); }
      return this.say("Put it down first.");
    }
    if (plan?.type === "building") return this.#build({ ...plan, w: plan.h, h: plan.w });
    if (chosen.size !== 1) return chosen.size ? no() : undefined;
    const [o] = chosen, n = o.g ? null : turned(o);
    if (!n) return no();
    if (cellsOf(n).some(([i, j]) => i < 0 || j < 0 || i >= this.map.width || j >= this.map.height)) return this.say("It doesn't fit there.");
    const out = change(this.map, { remove: new Set([o]), add: [n] }), key = placeOf(n)[0];
    this.#commit(out, out.objects.filter(p => p.t === n.t && placeOf(p)[0] === key).slice(0, 1));
  }

  /* ---- every frame ---- */

  step(dt) {
    const { game, held, chosen, map, tiles, stroke, bend, plan } = this, { renderer: r, camera, input } = game, batch = r.dynamic, down = c => input.held.has(c) && !this.box ? 1 : 0;
    const px = down("ArrowRight") - down("ArrowLeft"), py = down("ArrowUp") - down("ArrowDown"), k = 676 * dt / camera.zoom;
    if (px || py) this.#look([camera.focus[0] + (camera.right[0] * px + 0.5 * py) * k, camera.focus[1] + (camera.right[1] * px + 0.866 * py) * k]);
    if ((px || py) && input.inside) this.#onward(input.x, input.y);   // so long roads can go beyond the screen
    camera.update(dt);
    r.resize();
    camera.width = r.canvas.clientWidth; camera.height = r.canvas.clientHeight;
    for (const b of [batch, r.decals, r.marked, r.blood, r.sprites]) b.clear();
    const mark = color => ({ object: 0, next() {}, box: Batch.prototype.box, add: (mesh, x, y, z, o, _, kind) => r.marked.add(mesh, x, y, z, o, color, kind) }), vault = map.kind === "vault";
    const each = (list, color, solid = true) => { for (const o of list) { if (solid) { batch.next(); drawObject(batch, tiles, o, vault); } drawObject(mark(color), tiles, o, vault); } };
    const inMap = c => c[0] >= 0 && c[1] >= 0 && c[0] < map.width && c[1] < map.height, free = input.inside && !this.box, cell = free ? this.#cell(input.x, input.y) : null;
    let spot = cell && inMap(cell) ? [...cell, this.z] : null, size = "";
    if (held?.moved) {
      spot = null;
      if (held.over) {
        const [a, b, c] = held.d, color = held.fits ? YELLOW : RED;
        if (held.items.length <= MANY) each(held.items.map(o => ({ ...o, x: o.x + a, y: o.y + b, z: o.z + c })), color);
        this.#floor(batch, held.x0 + a, held.y0 + b, held.x1 + a + 1, held.y1 + b + 1, Math.max(held.z0, held.items.length > 1 ? 0 : held.z0) + c, color);
        spot = [held.x0 + a, held.y0 + b, held.z0 + c];
      }
    } else if (stroke?.list) { if (stroke.list.length <= MANY) each(stroke.list, YELLOW); this.#cells(batch, stroke.from, stroke.tool === "fill" ? stroke.to : stroke.from); size = this.#size(stroke.from, stroke.to); }
    else if (stroke?.tool === "road" || stroke?.tool === "building" || bend) {
      const p = bend?.plan ?? this.#drawn(), [x0, y0, x1, y1] = p.type === "road" ? asphalt(p) : [p.x, p.y, p.x + p.w, p.y + p.h], z = p.z ?? 0, ok = p.type === "road" || (Math.min(p.w, p.h) >= NARROWEST && Math.max(p.w, p.h) <= WIDEST && x0 >= 1 && y0 >= 1 && x1 < map.width && y1 < map.height);
      this.#floor(batch, x0, y0, x1, y1, z, ok ? YELLOW : RED);
      if (p.type === "road") frame(batch, x0 - SIDEWALK, y0 - SIDEWALK, x1 + SIDEWALK, y1 + SIDEWALK, 0.015, [0.5, 0.42, 0.1], Math.max(0.03, 1.5 / camera.zoom));
      size = `${x1 - x0} x ${y1 - y0} m  `;
    } else {
      if (chosen.size && chosen.size <= MANY && !(plan && plan.type !== "group")) each(chosen, YELLOW, false);
      if (spot && !stroke) {
        const { brush, tool } = this, single = (tool === "paint" || tool === "fill") && brush && area(brush.make, cell, cell, this.z, brush.r)[0];
        if (single && cellsOf(single).every(inMap)) each([single], YELLOW);
        this.#cells(batch, cell, cell);
      }
    }
    // The outline of all that is selected
    if (chosen.size > 1 && !held?.moved && !bend) {
      if (this.framed?.of !== chosen) this.framed = { of: chosen, ...reachOf(chosen) };
      const f = this.framed, [x0, y0, x1, y1] = plan?.type === "road" ? asphalt(plan) : plan?.type === "building" ? [plan.x, plan.y, plan.x + plan.w, plan.y + plan.h] : [f.x0, f.y0, f.x1 + 1, f.y1 + 1];
      this.#floor(batch, x0, y0, x1, y1, plan?.type === "building" ? plan.z : Math.max(0, f.z0), YELLOW);
    }
    for (const b of this.knobs.children) {
      const p = bend?.plan ?? plan;
      if (!p || p.type === "group" || held?.moved) { b.style.display = "none"; continue; }
      const [x0, y0, x1, y1] = p.type === "road" ? asphalt(p) : [p.x, p.y, p.x + p.w, p.y + p.h], at = (s, a, b) => s < 0 ? a : s > 0 ? b : (a + b) / 2, [x, y] = camera.project([at(b.side[0], x0, x1), at(b.side[1], y0, y1), (p.z ?? 0) * STEP]);
      Object.assign(b.style, { display: "", left: x + "px", top: y + "px" });
    }
    const words = size + (spot ? `${spot[0]}, ${spot[1]}  ${meters(spot[2])} m` : "");
    if (this.where.textContent !== words) this.where.textContent = words;
    const css = held?.moved ? "grabbing" : this.tool === "select" ? "default" : "crosshair";
    if (r.canvas.style.cursor !== css) r.canvas.style.cursor = css;
    const box = stroke?.tool === "select" && Math.hypot(stroke.at[0] - stroke.start[0], stroke.at[1] - stroke.start[1]) >= START_DRAG ? stroke : null;
    this.lasso ??= el(".lasso", {});
    if (box) { const [a, b] = [box.start, box.at]; Object.assign(this.lasso.style, { left: Math.min(a[0], b[0]) + "px", top: Math.min(a[1], b[1]) + "px", width: Math.abs(a[0] - b[0]) + "px", height: Math.abs(a[1] - b[1]) + "px" }); if (!this.lasso.isConnected) this.knobs.after(this.lasso); } else if (this.lasso.isConnected) this.lasso.remove();
    if (this.spot && game.time < this.spot.until) { const [x, y, z] = this.spot.at; if (game.time % 0.6 < 0.4) this.#floor(batch, Math.floor(x), Math.floor(y), Math.floor(x) + 1, Math.floor(y) + 1, z, RED); } else this.spot = null;
    frame(batch, 0, 0, map.width, map.height, 0.02, [0.45, 0.4, 0.15], Math.max(0.04, 1.5 / camera.zoom));
    if (this.z < -1 && this.grid) {   // below the ground there is none to see
      const w = Math.max(0.02, 0.8 / camera.zoom), z = this.z * STEP, color = i => i % 10 ? [0.07, 0.07, 0.07] : [0.16, 0.16, 0.16];
      for (let i = 0; i <= map.width; i++) batch.box(i, 0, z, i + w, map.height, z + 0.005, color(i), KIND.glow);
      for (let j = 0; j <= map.height; j++) batch.box(0, j, z, map.width, j + w, z + 0.005, color(j), KIND.glow);
    }
    const shown = Uint8Array.from({ length: groupOf(zoneOf(HIGHEST)) + 1 }, (_, g) => g === 0 || (zoneOf(this.z) < 0 ? g === groupOf(-1) : g <= groupOf(zoneOf(this.z))) ? 255 : 0);
    r.render(camera, { ...LOOK, grid: this.grid, time: game.time, shown, sun: { ...(vault ? LAMPS : sunAt(12)), strength: 0 } });
  }

  #size([i0, j0], [i1, j1]) { return i0 === i1 && j0 === j1 ? "" : `${Math.abs(i1 - i0) + 1} x ${Math.abs(j1 - j0) + 1}  `; }
  #cells(batch, a, b) { this.#floor(batch, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1, this.z); }

  // Outline of some cells at a height, with a line down to the ground
  #floor(batch, x0, y0, x1, y1, z, color = YELLOW) {
    const w = Math.max(0.03, 1.5 / this.game.camera.zoom), top = z * STEP;
    frame(batch, x0, y0, x1, y1, top + 0.015, color, w);
    if (Math.abs(z) > 1) batch.box(x0, y0, Math.min(0, top), x0 + w, y0 + w, Math.max(0, top), color, KIND.glow);
  }
}

// How a new one stands: walls where the camera sees them
function facing(make) { const { role } = ASSETS[make.t]; return ["corner", "post"].includes(role) ? 2 : ["wall", "round", "entry", "column", "block"].includes(role) ? 3 : role === "fence" ? 1 : 0; }   // a fence shows its rails

// The first and last cells of some objects, and their lowest and highest
function reachOf(items) {
  const out = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (const o of items) {
    for (const [i, j] of cellsOf(o)) { if (i < out.x0) out.x0 = i; if (i > out.x1) out.x1 = i; if (j < out.y0) out.y0 = j; if (j > out.y1) out.y1 = j; }
    if (o.z < out.z0) out.z0 = o.z; if (o.z > out.z1) out.z1 = o.z;
  }
  return out;
}
