import { Batch } from "../../engine/renderer.js";
import { Camera } from "../../engine/camera.js";
import { DROP } from "../../engine/world.js";
import { el } from "../../game/dom.js";
import { ASSETS, CATALOG } from "../../game/assets.js";
import { cellsOf } from "../../game/maps.js";
import { drawObject } from "./mapdraw.js";
import { sunAt } from "../../game/sun.js";

const THUMB = 66, RECENT = 9, KEY = "johnson-editor", LOOK = { egg: null, grid: false, flashes: [], shocks: [], time: 0, shown: null };
const idOf = make => make.prefab ? "prefab " + make.prefab : make.door ? make.t + " " + make.door : make.t;

/** The editor's list of assets, with pictures, a search box, favorites and those used last. grab(item, event): the button went down on one. */
export class AssetList {
  #pictures = new Map(); #items = new Map(); #saved = { favorites: [], recent: [] }; #open = new Set(["Favorites", "Recent", "Prefabs", CATALOG[0].title]); #prefabs = [];

  constructor(game, grab) {
    Object.assign(this, { game, grab });
    try { const s = JSON.parse(localStorage.getItem(KEY)); for (const k of ["favorites", "recent"]) if (Array.isArray(s?.[k])) this.#saved[k] = s[k].filter(v => typeof v === "string"); } catch { /* none, or not ours */ }
    this.search = el("input.glass", { type: "search", placeholder: "Search", spellcheck: false, "aria-label": "Search", oninput: () => this.#fill() });
    this.search.onkeydown = e => { if (e.key === "Escape") { this.search.value = ""; this.#fill(); this.search.blur(); } if (e.key === "Enter") this.search.blur(); };
    this.list = el(".list", {});
    this.root = el(".assets.metal", {}, this.search, this.list);
    const items = CATALOG.flatMap(c => c.parts.flatMap(p => p.items));
    for (const i of items) this.#items.set(idOf(i.make), i);
    this.#photograph(items);
    this.#fill();
  }

  /** prefabs: {name, map}[]. Their pictures need the renderer, so the map has to be handed to it again afterwards. */
  setPrefabs(prefabs) {
    for (const { make } of this.#prefabs) this.#items.delete(idOf(make));
    this.#prefabs = prefabs.map(({ name, map }) => ({ label: name, make: { prefab: name, map } }));
    for (const i of this.#prefabs) this.#items.set(idOf(i.make), i);
    this.#photograph(this.#prefabs);
    this.#fill();
  }

  /** Remember one that has been used. */
  used(make) {
    const id = idOf(make), { recent } = this.#saved;
    if (recent[0] === id) return;
    this.#saved.recent = [id, ...recent.filter(k => k !== id)].slice(0, RECENT);
    this.#keep();
  }
  #favor(id) {
    const { favorites } = this.#saved;
    this.#saved.favorites = favorites.includes(id) ? favorites.filter(k => k !== id) : [...favorites, id];
    this.#keep();
  }
  #keep() { try { localStorage.setItem(KEY, JSON.stringify(this.#saved)); } catch { /* for this time only, then */ } this.#fill(); }

  /** Mark the one that is being painted with. */
  mark(make) { this.marked = make ? idOf(make) : null; for (const b of this.list.querySelectorAll(".tile")) b.classList.toggle("on", b.dataset.id === this.marked); }

  #fill() {
    const words = this.search.value.toLowerCase().split(/\s+/).filter(Boolean), some = ids => ids.map(id => this.#items.get(id)).filter(Boolean), { scrollTop } = this.list;
    const sections = [["Favorites", [["", some(this.#saved.favorites)]]], ["Recent", [["", some(this.#saved.recent)]]], ["Prefabs", [["", this.#prefabs]]], ...CATALOG.map(c => [c.title, c.parts.map(p => [p.title, p.items])])];
    this.list.replaceChildren(...sections.flatMap(([title, parts], k) => {
      if (words.length && k < 2) return [];   // they are found further down
      const found = parts.map(([name, items]) => [name, items.filter(i => { const text = `${title} ${name} ${i.label} ${idOf(i.make)}`.toLowerCase(); return words.every(w => text.includes(w)); })]).filter(([, items]) => items.length);
      if (!found.length) return [];
      const open = words.length > 0 || this.#open.has(title);
      const body = open ? [el(".parts", {}, ...found.flatMap(([name, items]) => [...(name ? [el("h4", {}, name)] : []), el(".tiles", {}, ...items.map(i => this.#tile(i)))]))] : [];
      return [el("section", {}, el("button.word", { "aria-expanded": open, onclick: () => { if (this.#open.has(title)) this.#open.delete(title); else this.#open.add(title); this.#fill(); } }, title), ...body)];
    }));
    if (!this.list.children.length) this.list.append(el("p", {}, "Nothing found."));
    this.list.scrollTop = scrollTop;
  }

  #tile(item) {
    const id = idOf(item.make), from = this.#pictures.get(id), canvas = el("canvas", { width: from?.width ?? 1, height: from?.height ?? 1 }), liked = this.#saved.favorites.includes(id);
    if (from) canvas.getContext("2d").drawImage(from, 0, 0);
    const b = el("button.tile" + (id === this.marked ? ".on" : ""), { title: item.label, onpointerdown: e => { if (!e.target.closest(".star")) this.grab(item, e); } }, canvas, el("span", {}, item.label),
      el("i.star" + (liked ? ".on" : ""), { title: liked ? "Not a favorite" : "Favorite", onclick: e => { e.stopPropagation(); this.#favor(id); } }, "\u2605"));
    b.dataset.id = id;
    return b;
  }

  // Pictures of them, taken from the air in a few goes
  #photograph(items) {
    if (!items.length) return;
    const { renderer: r, tiles: { all: tiles } } = this.game, camera = new Camera(), groups = new Map();
    r.resize();
    camera.width = r.canvas.clientWidth; camera.height = r.canvas.clientHeight;
    r.setWorld(new Batch(), { shade: new Uint8Array(1), road: new Uint8Array(1), w: 1, h: 1, storeys: [0] }, DROP, true, tiles.maps);
    const across = Math.max(1, Math.floor(camera.width / THUMB)), page = across * Math.max(1, Math.floor(camera.height / THUMB)), px = r.canvas.width / camera.width, size = Math.round(THUMB * px);
    for (const item of items) {
      const zoom = zoomFor(item.make), n = item.make.prefab ? "p" + groups.size : zoom;   // each prefab has one of its own
      if (!groups.has(n)) groups.set(n, { zoom, list: [] });
      groups.get(n).list.push(item);
    }
    for (const { zoom, list } of groups.values()) for (let from = 0; from < list.length; from += page) {
      camera.zoom = zoom;
      for (const b of [r.dynamic, r.decals, r.marked, r.blood, r.sprites]) b.clear();
      const some = list.slice(from, from + page), middle = k => [(k % across + 0.5) * THUMB, (Math.floor(k / across) + 0.5) * THUMB];
      some.forEach(({ make }, k) => {
        const [x, y] = middle(k);
        r.dynamic.next();
        if (make.prefab) {
          const { map } = make, p = camera.ground(x, y + 0.9 * zoom);
          for (const o of map.objects) drawObject(r.dynamic, tiles, { ...o, x: o.x + p[0] - map.size[0] / 2, y: o.y + p[1] - map.size[1] / 2 });
          return;
        }
        const a = ASSETS[make.t], r0 = a.role === "thing" ? 1 : ["floor", "stairs", "person", "start", "crate"].includes(a.role) ? 0 : ["corner", "post"].includes(a.role) ? 2 : a.role === "fence" ? 1 : 3, o = { ...make, z: 0, r: r0 };
        const high = a.role === "floor" ? 0 : a.role === "crate" || a.tall < 1.5 ? 0.5 : 0.95, span = cellsOf({ ...o, x: 0.5, y: 0.5 }), mid = n => (Math.min(...span.map(c => c[n])) + Math.max(...span.map(c => c[n]))) / 2, p = camera.ground(x, y + high * 0.9 * zoom);
        drawObject(r.dynamic, tiles, { ...o, x: p[0] - mid(0), y: p[1] - mid(1) });
      });
      r.render(camera, { ...LOOK, sun: { ...sunAt(12), strength: 0 } });
      some.forEach(({ make }, k) => {
        const [x, y] = middle(k), canvas = el("canvas", { width: size, height: size });
        canvas.getContext("2d").drawImage(r.canvas, Math.round((x - THUMB / 2) * px), Math.round((y - THUMB / 2) * px), size, size, 0, 0, size, size);
        this.#pictures.set(idOf(make), canvas);
      });
    }
    r.dynamic.clear();
  }
}

// Pixels to a meter, so that it fills its picture
function zoomFor(make) {
  if (make.prefab) return Math.max(0.5, Math.min(25, 58 / (0.87 * (make.map.size[0] + make.map.size[1]))));
  const a = ASSETS[make.t];
  return a.role === "floor" ? 44 : a.role === "car" || a.name === "elevator_car_roof" || (a.role !== "thing" && a.cells?.length > 2) ? 11 : a.role === "thing" ? 18 : 25;
}
