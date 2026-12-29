// The open dialogue: all that can be done to it, and undo. Like script.js, it needs no page.
import * as script from "./script.js";
import { clean, groupNames } from "./naming.js";

export const SNAP = 20;   // the dotted grid, which the top left corners of nodes sit on
const MOST_UNDO = 300, PAUSE = 1500;
export const snap = (x, y) => [x, y].map(v => Math.round(v / SNAP) * SNAP + 0);
const blankChoice = script.blankChoice, BLANK = JSON.stringify(blankChoice()), highest = list => Math.max(0, ...list.map(x => x.id));

/** START only lists situations. If the first node of an older dialogue is an NPC node, put a START in front of it. Returns whether that was needed. */
export function splitStart(d) {
  const old = d.nodes.find(n => n.id === d.start);
  if (old && !old.npc.trim() && !old.by_gender && !old.mood && !old.choices.some(c => c.end || c.fail_end) && !d.nodes.some(n => script.targets(n).includes(old.id))) return false;
  const taken = new Set(d.nodes.map(n => n.id));
  let id = "start";
  for (let i = 2; taken.has(id); i++) id = "start_" + i;
  const [x, y] = old ? old.pos : [440, 80], made = script.blankNode(id, snap(x - 360, y));
  made.choices.push({ ...blankChoice(), text: old ? "Default" : "", target: old ? old.id : "" });
  d.nodes.unshift(made);
  d.start = id;
  return true;
}

/** A response is pointed at by a ref: [id of its node, index], or [id, index, "fail"] for the failure side of a skill check. */
export class Doc {
  name = null;            // of the file. Without one, it was never saved
  warnings = [];
  past = []; future = [];
  converted = false;      // an older file that was given a new START
  #typing = [null, 0];

  constructor() {
    this.d = { title: "Untitled dialogue", npc_name: "NPC", start: "", start_mood: 0, nodes: [], groups: [], floats: [] };
    splitStart(this.d);
    this.saved = script.write(this.d);
  }
  static load(name, text) {
    const doc = new Doc(), { dialogue, warnings } = script.read(text);
    Object.assign(doc, { d: dialogue, warnings, name, saved: script.write(dialogue) });
    doc.converted = splitStart(dialogue);
    return doc;
  }
  /** What to put in the file. Call wrote() with it when that is done. */
  text() { return script.write(this.d); }
  wrote(name, text) { this.name = name; this.saved = text; this.#typing = [null, 0]; }
  get dirty() { return this.text() !== this.saved; }

  /* ---- undo ---- */

  /** Call before every change. Quick typing in one field makes a single step. */
  checkpoint(typing = null) {
    const now = performance.now(), key = typing && JSON.stringify(typing), [last, when] = this.#typing;
    this.#typing = [key, now];
    if (key == null || key !== last || now - when > PAUSE) { this.past.push(structuredClone(this.d)); this.past.splice(0, this.past.length - MOST_UNDO); }
    this.future.length = 0;
  }
  #step(from, to) {
    if (!from.length) return false;
    to.push(this.d);
    this.d = from.pop();
    this.#typing = [null, 0];
    return true;
  }
  undo() { return this.#step(this.past, this.future); }
  redo() { return this.#step(this.future, this.past); }

  /* ---- nodes ---- */

  node(id) { return this.d.nodes.find(n => n.id === id) ?? null; }
  #nextNumber() { return 1 + Math.max(0, ...this.d.nodes.filter(n => n.id.startsWith("node_")).map(n => script.idNumber(n.id))); }

  /** from: the ref of the response that leads here. */
  addNode(pos, from = null, group = null) {
    this.checkpoint();
    const n = script.blankNode("node_" + this.#nextNumber(), snap(...pos));
    n.choices.push(blankChoice());
    this.d.nodes.push(n);
    if (from) { this.#lead(from, n.id); this.#passOnDumb(n.id); }
    if (group != null) this.group(group).nodes.push(n.id);
    return n;
  }
  /** One NPC line for all players, or one for each gender. The female line is only put aside when they are joined, so it is still there if split once more. */
  splitByGender(id, split) {
    this.checkpoint();
    const n = this.node(id);
    n.by_gender = split;
    if (split) n.npc_female ||= n.npc; else if (!n.npc.trim()) n.npc = n.npc_female;
  }
  /** Copy nodes, but never START, and whole groups. Wires between them join the copies; those to other nodes still lead there. A node copied on its own stays in its group. Returns {nodes, groups}: the new ids. */
  duplicate(ids, groups = [], by = [40, 40]) {
    this.checkpoint();
    const some = new Set([...ids, ...[...groups].flatMap(g => this.group(g).nodes)]), whole = new Set(groups);
    some.delete(this.d.start);
    const first = this.#nextNumber(), old = this.d.nodes.filter(n => some.has(n.id)), names = new Map(old.map((n, i) => [n.id, "node_" + (first + i)]));
    for (const n of old) {
      const made = Object.assign(structuredClone(n), { id: names.get(n.id), pos: snap(n.pos[0] + by[0], n.pos[1] + by[1]) });
      for (const c of made.choices) for (const key of ["target", "fail_target"]) c[key] = names.get(c[key]) ?? c[key];
      this.d.nodes.push(made);
      const g = this.groupOf(n.id);
      if (g && !whole.has(g.id)) g.nodes.push(made.id);
    }
    const made = [];
    for (const g of this.d.groups.filter(g => whole.has(g.id))) {
      made.push(1 + highest(this.d.groups));
      this.d.groups.push({ ...g, id: made.at(-1), nodes: g.nodes.map(id => names.get(id)) });
    }
    return { nodes: [...names.values()], groups: made };
  }
  /** Delete nodes, but never START. Deleting a group only takes the group away, not what is in it. */
  delete(ids, groups = []) {
    this.checkpoint();
    const some = new Set(ids), gone = new Set(groups);
    some.delete(this.d.start);
    this.d.groups = this.d.groups.filter(g => !gone.has(g.id));
    for (const id of some) this.putInGroup(id, null);
    this.d.nodes = this.d.nodes.filter(n => !some.has(n.id));
    for (const n of this.d.nodes) for (const c of n.choices) for (const key of ["target", "fail_target"]) if (some.has(c[key])) c[key] = "";
  }
  /** names: a Map of old id to new. Returns what is wrong with it, or null. */
  renameProblem(names) {
    const seen = new Set();
    for (const { id } of this.d.nodes) {
      const name = names.get(id) ?? id;
      if (!name || name === "END" || name === "NONE") return "Not a usable name";
      if (seen.has(name)) return "Name already used: " + name;
      seen.add(name);
    }
    return null;
  }
  rename(names) {
    this.checkpoint();
    const to = id => names.get(id) ?? id;
    this.d.start = to(this.d.start);
    for (const n of this.d.nodes) { n.id = to(n.id); for (const c of n.choices) { c.target = to(c.target); c.fail_target = to(c.fail_target); } }
    for (const g of this.d.groups) g.nodes = g.nodes.map(to);
  }

  /* ---- groups ---- */

  group(id) { return this.d.groups.find(g => g.id === id) ?? null; }
  groupOf(node) { return this.d.groups.find(g => g.nodes.includes(node)) ?? null; }
  /** Move a node into a group, or out of any with null. Empty groups disappear. START never joins one. The caller makes the undo step. */
  putInGroup(node, id) {
    if (id != null && node === this.d.start) return;
    const old = this.groupOf(node);
    if (old && old.id !== id) {
      old.nodes = old.nodes.filter(n => n !== node);
      if (!old.nodes.length) this.d.groups = this.d.groups.filter(g => g !== old);
    }
    if (id != null && !this.group(id).nodes.includes(node)) this.group(id).nodes.push(node);
  }
  makeGroup(ids) {
    this.checkpoint();
    const some = new Set(ids), g = { id: 1 + highest(this.d.groups), title: "Group", color: "", notes: "", collapsed: false, nodes: [] };
    this.d.groups.push(g);
    for (const n of this.d.nodes) if (some.has(n.id)) this.putInGroup(n.id, g.id);
    return g;
  }
  setGroup(id, values) { this.checkpoint(); Object.assign(this.group(id), values); }
  /** Ids of the nodes inside collapsed groups. */
  hidden() { return new Set(this.d.groups.filter(g => g.collapsed).flatMap(g => g.nodes)); }
  /** A Map of old id to new for every node in these groups, following CLAUDE.md. */
  namesFromGroups(ids) {
    const order = script.readingOrder(this.d);
    return new Map(ids.flatMap(id => { const g = this.group(id); return [...groupNames(clean(g.title), order.filter(n => g.nodes.includes(n.id)))]; }));
  }

  /* ---- float speech ---- */

  floatSet(id) { return this.d.floats.find(f => f.id === id) ?? null; }
  addFloat() {
    this.checkpoint();
    const f = { id: 1 + highest(this.d.floats), title: "", collapsed: false, strings: [""], conditions: [] };
    this.d.floats.push(f);
    return f;
  }
  deleteFloat(id) { this.checkpoint(); this.d.floats = this.d.floats.filter(f => f.id !== id); }
  moveFloat(id, place) { this.checkpoint(); const f = this.floatSet(id), rest = this.d.floats.filter(x => x !== f); rest.splice(place, 0, f); this.d.floats = rest; }
  collapseFloats(ids, collapsed) { this.checkpoint(); for (const id of ids) this.floatSet(id).collapsed = collapsed; }
  /** By first context: universal ones in their own order, then the rest A to Z, then sets with none. */
  sortFloats(universal = []) {
    const key = f => {
      const first = f.conditions.map(c => c.trim()).find(Boolean);
      return first == null ? [2, 0, ""] : universal.includes(first) ? [0, universal.indexOf(first), ""] : [1, 0, first.toLowerCase()];
    };
    this.checkpoint();
    this.d.floats = this.d.floats.map(f => [key(f), f]).sort(([a], [b]) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)).map(x => x[1]);
  }
  moveFloatLine(id, i, place) { this.checkpoint(); const { strings } = this.floatSet(id); strings.splice(place, 0, ...strings.splice(i, 1)); }
  replaceFloatLine(id, i, lines) { this.checkpoint(); this.floatSet(id).strings.splice(i, 1, ...lines); }
  /** kind: "strings" or "conditions". */
  addFloatLine(id, kind, text = "") { this.checkpoint(); this.floatSet(id)[kind].push(text); }
  removeFloatLine(id, kind, i) { this.checkpoint(); this.floatSet(id)[kind].splice(i, 1); }

  /* ---- responses ---- */

  choice([id, i]) { return this.node(id).choices[i]; }
  #lead(ref, target, end = false) { const fail = ref[2] ? "fail_" : ""; Object.assign(this.choice(ref), { [fail + "target"]: target, [fail + "end"]: end }); }
  /** No target unlinks. Nothing leads back to START. */
  link(ref, target) {
    if (target === this.d.start || this.choice(ref)[ref[2] ? "fail_target" : "target"] === target) return;
    this.checkpoint();
    this.#lead(ref, target);
    this.#passOnDumb(target);
  }
  setEnd(ref, end) { this.checkpoint(); this.#lead(ref, "", end); }
  addChoice(id) { this.checkpoint(); this.node(id).choices.push({ ...blankChoice(), dumb: this.#onDumbRoute(id) }); }
  setDumb(ref, dumb) {
    this.checkpoint();
    this.choice(ref).dumb = dumb;
    for (const [, target] of script.exits(this.choice(ref))) this.#passOnDumb(target);
  }
  /** What sets this exit apart: its side of a skill check, DUMB, gender. */
  kinds(ref) { const c = this.choice(ref); return [c.check && (ref[2] ? "failure" : "success"), c.dumb && "dumb", c.gender].filter(Boolean); }
  /** Do only DUMB responses lead to this node? */
  #onDumbRoute(id) {
    const leading = this.links().filter(([, target]) => target === id).map(([ref]) => this.choice(ref).dumb);
    return id !== this.d.start && leading.length > 0 && leading.every(Boolean);
  }
  /** Responses nobody has filled in yet take DUMB from the response leading here. */
  #passOnDumb(id) { if (id && this.#onDumbRoute(id)) for (const c of this.node(id).choices) if (JSON.stringify(c) === BLANK) c.dumb = true; }
  moveChoice([id, i], place) { this.checkpoint(); const { choices } = this.node(id); choices.splice(place, 0, ...choices.splice(i, 1)); }
  removeChoice([id, i]) { this.checkpoint(); this.node(id).choices.splice(i, 1); }
  /** [[ref, id of the target]] for every wire. */
  links() { return this.d.nodes.flatMap(n => n.choices.flatMap((c, i) => script.exits(c).filter(([, target, end]) => target && !end).map(([side, target]) => [side ? [n.id, i, side] : [n.id, i], target]))); }
  looseEnds() { return this.d.nodes.flatMap(n => n.choices.flatMap(script.exits)).filter(([, target, end]) => !end && !target).length; }

  /* ---- layout ---- */

  /** Columns by distance from the start node. Branches it doesn't lead to go underneath. A group is laid out on its own, then placed as one block. */
  arrange(sizeOf, groupWidth = () => 0, groupFoot = () => 0, { across = 100, gap = 40, pad = 20, head = 30 } = {}) {
    this.checkpoint();
    const blocks = new Map(), blockOf = new Map();   // key of a block: {size, spots: a Map of node to offset}
    const order = script.readingOrder(this.d).map(n => n.id), after = id => script.targets(this.node(id));
    for (const id of order) {
      const g = this.groupOf(id);
      if (!g) { blocks.set(id, { size: sizeOf(this.node(id)), spots: new Map([[id, [0, 0]]]) }); blockOf.set(id, id); } else if (!blocks.has(g.id)) {
        const members = order.filter(i => g.nodes.includes(i)), { spots, width, height } = columns(members, after, i => sizeOf(this.node(i)), across, gap), w = Math.max(width + 2 * pad, groupWidth(g));
        blocks.set(g.id, { size: [w, height + 2 * pad + head + groupFoot(g, w)], spots: new Map([...spots].map(([i, [x, y]]) => [i, [x + pad, y + pad + head]])) });
        for (const i of members) blockOf.set(i, g.id);
      }
    }
    const { spots } = columns([...blocks.keys()], b => [...blocks.get(b).spots.keys()].flatMap(i => after(i).map(t => blockOf.get(t))), b => blocks.get(b).size, across, gap);
    for (const [b, [bx, by]] of spots) for (const [id, [x, y]] of blocks.get(b).spots) this.node(id).pos = snap(80 + bx + x, 80 + by + y);
  }
}

/** Breadth-first columns: {spots: a Map of item to [x, y], width, height}. */
function columns(items, after, sizeOf, across, gap) {
  const spots = new Map(), all = new Set(items);
  let top = 0, right = 0;
  for (const root of items) {
    let level = [root], x = 0, bottom = top;
    while (level.length) {
      level = [...new Set(level)].filter(i => all.has(i) && !spots.has(i));
      let y = top;
      for (const i of level) { spots.set(i, [x, y]); y += sizeOf(i)[1] + gap; }
      bottom = Math.max(bottom, y);
      if (level.length) { const widest = Math.max(...level.map(i => sizeOf(i)[0])); right = Math.max(right, x + widest); x += widest + across; }
      level = level.flatMap(after);
    }
    top = bottom;
  }
  return { spots, width: right, height: top - gap };
}
