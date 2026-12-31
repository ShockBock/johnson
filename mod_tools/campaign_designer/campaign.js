import { fieldsOf, TYPES, FRESH, INFO, CIRCLES, SIGNIFICANCE } from "./schema.js";
import { plain, toBlocks, toValue } from "./rich.js";
import { ITEMS } from "../../game/items.js";

/**
 * A campaign is {info, cards}, and is never changed in place: every change gives a new one that shares all that stayed the same, so undo only has to keep the old ones.
 * A card is {id, type, name, area: the id of the area it belongs to, if any, and what schema.js says}. Areas and cards are in the order they are shown in.
 * An area on the world map has a place there, at: {x, y, size}, x and y from 0 to 1, size one of CIRCLES or nothing for the first. The picture of the map is info.map, the name of a file.
 * A link to a card is its id. A link to one of the game's own items is "item:" and its name.
 */
export const FORMAT = "johnson-campaign", VERSION = 1, GAME = "item:";
export const NAME = /^[A-Za-z0-9]([A-Za-z0-9 _-]{0,58}[A-Za-z0-9_-])?$/;   // of a file, as in mapfiles.py
const LONGEST = 200, IMAGE = /^[0-9a-f]{32}\.(png|jpg|gif|webp|avif|bmp)$/;   // as in mapfiles.py

export const newCampaign = title => ({ info: { title, start: "2132-06-28" }, cards: [] });
export const cardOf = (state, id) => index(state).byId.get(id);
export const areasOf = state => state.cards.filter(c => c.type === "area");

/** An id no card has yet. By chance, as cards may also be made on another device meanwhile. */
const newId = taken => { for (;;) { const id = "c" + (1e8 + Math.floor(Math.random() * 9e8)); if (!taken.has(id)) return id; } };
/** Add a card. Gives [campaign, id]. */
export function add(state, type, more = {}) {
  const id = newId(index(state).byId), card = { name: "New " + (TYPES[type].kinds?.find(k => k[0] === (more.kind ?? FRESH[type]?.kind))?.[1] ?? TYPES[type].name).replace(/^[A-Z](?=[a-z])/, l => l.toLowerCase()), ...structuredClone(FRESH[type] ?? {}), ...more, id, type };
  return [{ ...state, cards: [...state.cards, card] }, id];
}

const put = (into, [key, ...rest], value) => {
  const out = Array.isArray(into) ? [...into] : { ...into };
  if (!rest.length && value === undefined) delete out[key]; else out[key] = rest.length ? put(into?.[key] ?? {}, rest, value) : value;
  return out;
};
/** Change what is at a path, such as ["ways", 0, "name"], in a card, or in the info if id is null. */
export const change = (state, id, path, value) => id == null ? { ...state, info: put(state.info, path, value) } : { ...state, cards: state.cards.map(c => c.id === id ? put(c, path, value) : c) };

/** Put a card before another one, or last. */
export function reorder(state, id, before = null) {
  const card = cardOf(state, id), rest = state.cards.filter(c => c !== card), k = before == null ? -1 : rest.findIndex(c => c.id === before);
  return id === before ? state : { ...state, cards: k < 0 ? [...rest, card] : [...rest.slice(0, k), card, ...rest.slice(k)] };
}

/** Cards in the groups they are listed in: significant NPCs by how much they matter, then the rest. Each group keeps its order. */
export function ranked(cards) {
  const rank = c => c.type !== "character" ? 0 : c.kind === "major" ? Math.max(0, SIGNIFICANCE.indexOf(c.significance)) : SIGNIFICANCE.length;
  return [...SIGNIFICANCE.keys(), SIGNIFICANCE.length].map(n => [n, cards.filter(c => rank(c) === n)]).filter(([, group]) => group.length);
}

/* ---- links ---- */

/** A field to choose from a few words can also have cards among them. Is this one? */
const isLink = (v, f) => !!f.link && /^c\d+$/.test(v);
/** Run over all links of a card, and give the card with each replaced by what to() makes of it. undefined takes it away. */
function relink(card, to) {
  const row = (r, fields, card) => {
    let out = r;
    const set = (key, v) => { if (v !== out[key]) { if (out === r) out = { ...r }; if (v === undefined) delete out[key]; else out[key] = v; } };
    for (const f of fields) {
      if (f.head) { out = row(out, f.fields, card); continue; }
      const v = r[f.key];
      if (v == null || (f.show && !f.show(r))) continue;
      if (f.kind === "list") { const rows = v.map(x => row(x, f.fields, card)); if (rows.some((x, i) => x !== v[i])) set(f.key, rows); }
      else if (f.kind === "pick" && f.many) { const all = v.map(x => to(x, f)).filter(x => x !== undefined); if (all.length !== v.length || all.some((x, i) => x !== v[i])) set(f.key, all); }
      else if (f.kind === "pick" || isLink(v, f)) set(f.key, to(v, f));
    }
    return out;
  };
  return row(card, fieldsOf(card), card);
}
/** All links of a card: {to, role, label}. */
export function linksOf(card) { const out = []; relink(card, (to, f) => { out.push({ to, role: f.role ?? null, label: f.label }); return to; }); return out; }

const indexes = new WeakMap();
/** {byId, uses: id -> [{from: card, role, label}]}, made once for every state. */
function index(state) {
  let it = indexes.get(state);
  if (!it) {
    it = { byId: new Map(state.cards.map(c => [c.id, c])), uses: new Map() };
    indexes.set(state, it);
    for (const from of state.cards) for (const l of linksOf(from)) (it.uses.get(l.to) ?? it.uses.set(l.to, []).get(l.to)).push({ from, role: l.role, label: l.label });
  }
  return it;
}
/** Where a card is used, once for each card and role. */
export const usesOf = (state, id) => { const seen = new Set(); return (index(state).uses.get(id) ?? []).filter(u => { const k = u.from.id + u.role + u.label; return !seen.has(k) && seen.add(k); }); };

const itemNames = new Set(ITEMS.map(i => i.name));
/** The name of what a link leads to, or null if it is gone. */
export const nameOf = (state, id) => id?.startsWith(GAME) ? (itemNames.has(id.slice(GAME.length)) ? id.slice(GAME.length) : null) : cardOf(state, id)?.name ?? null;

/** All that goes when a card does: itself, and for an area whatever belongs to it. */
export const goesWith = (state, id) => state.cards.filter(c => c.id === id || c.area === id);
/** Take a card away, with all links to it. */
export function remove(state, id) {
  const gone = new Set(goesWith(state, id).map(c => c.id));
  return { ...state, cards: state.cards.filter(c => !gone.has(c.id)).map(c => relink(c, to => gone.has(to) ? undefined : to)) };
}

/** Copy a card, right behind it. With an area comes all that belongs to it, and links between those lead to the copies. Gives [campaign, id]. */
export function duplicate(state, id) {
  const from = goesWith(state, id), ids = new Map(from.map(c => [c.id, newId(index(state).byId)]));
  const copies = from.map(c => ({ ...relink(structuredClone(c), to => ids.get(to) ?? to), id: ids.get(c.id), ...(ids.has(c.area) ? { area: ids.get(c.area) } : {}), ...(c.id === id ? { name: `${c.name} copy`, at: undefined } : {}) })).map(({ at, ...c }) => at ? { ...c, at } : c);   // no two circles in one place
  const cards = state.cards.flatMap(c => c.id === id ? [c, copies.find(k => k.id === ids.get(id))] : [c]);
  return [{ ...state, cards: [...cards, ...copies.filter(k => k.id !== ids.get(id))] }, ids.get(id)];
}

/** Cards with a word in them, those with it in their name first. */
export function search(state, words) {
  const want = words.trim().toLowerCase();
  if (!want) return [];
  const has = v => v.toLowerCase().includes(want);
  const within = (row, fields) => holds(row, fields, want), named = state.cards.filter(c => has(c.name)), rest = state.cards.filter(c => !has(c.name) && within(c, fieldsOf(c)));
  return [...named, ...rest];
}
/** Is there such a word, in lower case, in some fields of a card? */
export function holds(row, fields, want) {
  const has = v => typeof v === "string" ? v.toLowerCase().includes(want) : Array.isArray(v) && v.some(has), link = v => [].concat(v ?? []).some(x => x.startsWith(GAME) && has(x.slice(GAME.length)));
  const within = (row, fields) => fields.some(f => f.head ? within(row, f.fields) : f.show && !f.show(row) ? false : f.kind === "list" ? (row[f.key] ?? []).some(r => within(r, f.fields)) : f.kind === "pick" ? link(row[f.key]) : f.kind === "text" ? has(plain(row[f.key])) : f.kind === "image" || isLink(row[f.key], f) ? false : has(row[f.key]));   // only what can be seen
  return within(row, fields);
}

/* ---- undo ---- */

/** The campaign as it is now and as it was. Changes with the same key that follow closely, such as typing, are one step. */
export class History {
  back = []; ahead = []; #key = null; #at = 0;
  constructor(state, most = 200) { this.state = state; this.most = most; }
  set(state, key = null, now = Date.now()) {
    if (state === this.state) return;
    if (!key || key !== this.#key || now - this.#at > 1500) { this.back.push(this.state); if (this.back.length > this.most) this.back.shift(); }
    this.#key = key; this.#at = now;
    this.ahead = [];
    this.state = state;
  }
  /** What comes next is a step of its own. */
  cut() { this.#key = null; }
  undo() { return this.#go(this.back, this.ahead); }
  redo() { return this.#go(this.ahead, this.back); }
  #go(from, to) { if (!from.length) return false; to.push(this.state); this.state = from.pop(); this.#key = null; return true; }
}

/* ---- files ---- */

export const write = ({ info, cards }) => JSON.stringify({ format: FORMAT, version: VERSION, info, cards }, null, 1);

/** What was once in a card and has no place any more: type -> fields. */
const DROPPED = { area: ["gear", "crafts", "group"], location: ["purpose", "mood"], character: ["join"] };
const isRow = v => !!v && typeof v === "object" && !Array.isArray(v);
/** A portrait is {image: a file, and the square to show of it: x, y, w, h, in parts of its width and height}. */
const isPortrait = v => isRow(v) && typeof v.image === "string" && IMAGE.test(v.image) && [v.x, v.y, v.w, v.h].every(n => Number.isFinite(n) && n >= 0 && n <= 1) && v.w > 0 && v.h > 0;
/** What is in a file, made fit to use: {state, lost: cards that made no sense}. Throws with the reason if it is no campaign. */
export function read(data) {
  if (!isRow(data) || data.format !== FORMAT || !Array.isArray(data.cards)) throw new Error("That is not a campaign.");
  if (data.version > VERSION) throw new Error("It was made with a newer version of the game.");
  // Each field has to be of the kind it should be. What isn't is left out
  const row = (r, fields) => {
    const out = { ...r };
    for (const f of fields) {
      if (f.head) { Object.assign(out, row(out, f.fields)); for (const g of f.fields) if (g.key && !(g.key in row(r, f.fields))) delete out[g.key]; continue; }
      const v = r[f.key], many = f.kind === "tags" || f.many;
      if (v == null) { delete out[f.key]; continue; }
      const good = f.kind === "list" ? Array.isArray(v) : many ? Array.isArray(v) && v.every(x => typeof x === "string") : f.kind === "number" || f.number ? Number.isFinite(v) : f.kind === "check" ? typeof v === "boolean" : f.kind === "stats" ? isRow(v) : f.kind === "text" ? typeof v === "string" || Array.isArray(v) : f.kind === "image" ? IMAGE.test(v) && typeof v === "string" : f.kind === "portrait" ? isPortrait(v) : typeof v === "string";
      if (!good) delete out[f.key]; else if (f.kind === "text") { out[f.key] = toValue(toBlocks(v)); if (out[f.key] === undefined) delete out[f.key]; } else if (f.kind === "list") out[f.key] = v.filter(isRow).map(x => row(x, f.fields));
    }
    return out;
  };
  const seen = new Set(), cards = [];
  const old = data.cards.map(c => isRow(c) && c.type === "sound" && c.kind === "walla" ? { ...c, kind: c.about || c.notes ? "sfx" : null } : c), all = old.filter(c => c?.kind !== null);   // a kind of sound there was. Empty ones go
  for (const c of all) {
    if (!isRow(c) || !Object.hasOwn(TYPES, c.type) || !/^c[1-9]\d{0,8}$/.test(c.id) || seen.has(c.id)) continue;
    seen.add(c.id);
    const { status, at, ...card } = row(c, fieldsOf(c));   // cards had a status once
    for (const key of DROPPED[c.type] ?? []) delete card[key];
    cards.push({ ...card, ...(c.type === "area" && [at?.x, at?.y].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ? { at: { x: at.x, y: at.y, ...(CIRCLES.indexOf(at.size) > 0 ? { size: at.size } : {}) } } : {}), name: typeof c.name === "string" ? c.name.slice(0, LONGEST) : TYPES[c.type].name });
  }
  const areas = new Set(cards.filter(c => c.type === "area").map(c => c.id)), kept = cards.filter(c => !TYPES[c.type].local || areas.has(c.area));
  const known = new Set(kept.map(c => c.id));
  const { map, ...info } = row(isRow(data.info) ? data.info : {}, INFO);
  return { state: { info: { ...info, ...(typeof map === "string" && IMAGE.test(map) ? { map } : {}) }, cards: kept.map(c => relink(c, to => to.startsWith(GAME) || known.has(to) ? to : undefined)) }, lost: all.length - kept.length };
}
