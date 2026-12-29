import { cardOf, linksOf, usesOf, nameOf } from "./campaign.js";
import { conditionMet } from "./schema.js";

const found = new WeakMap();
/** What is amiss with each card: id -> [words]. Made once for every state of a campaign. */
export function warnings(state) {
  if (!found.has(state)) found.set(state, check(state));
  return found.get(state);
}

const pays = r => !!(r.xp || r.caps || r.karma || ["items", "reputation", "questItems"].some(k => r[k]?.length));

const endsOn = c => c.type === "ending" && !c.otherwise ? c.when ?? [] : [];

function check(state) {
  const out = new Map(), say = (card, text) => (out.get(card.id) ?? out.set(card.id, []).get(card.id)).push(text);
  const quests = state.cards.filter(c => c.type === "quest");
  for (const q of quests) {
    if (q.kind !== "main") continue;   // the others are only described
    if (!q.initiator) say(q, "Nobody starts it.");
    if (!q.ways?.length) say(q, "No resolution.");
    if (!pays(q) && !(q.ways ?? []).some(pays)) say(q, "No reward.");
    if (q.importance === "Critical" && q.ways?.length === 1) say(q, "Critical, with only one way through.");
  }
  for (const c of state.cards) {
    const stageless = r => r.flag && !cardOf(state, r.flag)?.stages?.some(s => s.n === r.stage);
    if (c.type === "area") {
      const scripts = c.scripts ?? [];   // warnings about a page of an area begin with its title
      if (scripts.some(s => (s.if ?? []).some(r => !conditionMet(r)))) say(c, "Scripting: a condition isn't filled in.");
      if (scripts.some(s => s.when && !s.then?.length && !s.other)) say(c, "Scripting: a script does nothing.");
      for (const r of scripts.flatMap(s => [...(s.if ?? []).filter(r => r.what === "Flag"), ...(s.then ?? []).filter(r => r.what === "Set flag")])) if (stageless(r)) say(c, `Scripting: no stage picked for ${nameOf(state, r.flag)}.`);
      const pinned = new Set(state.cards.filter(m => m.type === "map" && m.area === c.id).flatMap(m => (m.pins ?? []).map(p => p.location)));
      if (pinned.size) for (const l of state.cards) if (l.type === "location" && l.area === c.id && !l.inside && !pinned.has(l.id)) say(l, "No pin on the area's map.");
      let whole = null;
      const endings = state.cards.filter(e => e.type === "ending" && e.area === c.id);
      for (const e of endings) {
        if (whole) say(e, `Never shown: ${whole.name || "one above it"} always fits first.`); else if (e.otherwise) whole = e; else if (!e.when?.length) say(e, "No condition.");
      }
      if (endings.length && !whole) say(endings.at(-1), "No ending for when nothing else fits.");
    }
    if (c.type === "map" && (c.pins ?? []).some(p => !p.location)) say(c, "A pin has no location.");
    if ([...(c.before ?? []), ...(c.join ?? []), ...endsOn(c)].some(r => !conditionMet(r))) say(c, "A condition isn't filled in.");
    const rows = [...(c.before ?? []).filter(r => r.what === "Flag"), ...(c.join ?? []).filter(r => r.what === "Flag"), ...endsOn(c).filter(r => r.what === "Flag"), ...(c.flags ?? []), ...(c.ways ?? []).flatMap(w => w.flags ?? [])];
    for (const r of rows) if (stageless(r)) say(c, `No stage picked for ${nameOf(state, r.flag)}.`);
    if (c.type === "flag") {
      const uses = usesOf(state, c.id), sets = uses.some(u => u.role === "sets"), checks = uses.some(u => u.role === "checks");
      if (sets && !checks) say(c, "Set, but never checked.");
      if (checks && !sets) say(c, "Checked, but never set.");
      const n = (c.stages ?? []).map(s => s.n);
      if (new Set(n).size < n.length) say(c, "Two stages have the same number.");
    }
    if (c.type === "location" && c.inside && [...above(state, c)].includes(c.id)) say(c, "It is inside of itself.");
  }
  for (const [q, ring] of rings(state, quests)) say(q, `Goes in a circle: ${ring.map(c => c.name).join(", ")}.`);
  return out;
}

function* above(state, card) {
  const seen = new Set();
  for (let c = cardOf(state, card.inside); c && !seen.has(c); c = cardOf(state, c.inside)) { seen.add(c); yield c.id; }
}

/** Quests that have to be done before themselves, each with the ring it is in. */
function rings(state, quests) {
  const next = new Map(quests.map(q => [q.id, linksOf(q).filter(l => l.role === "before").map(l => l.to)])), out = [];
  for (const q of quests) {
    const from = new Map(), queue = [q.id];   // the shortest way back to where it began
    search: while (queue.length) {
      const at = queue.shift();
      for (const n of next.get(at) ?? []) {
        if (n === q.id) { const ring = [at]; while (ring[0] !== q.id) ring.unshift(from.get(ring[0])); out.push([q, ring.map(id => cardOf(state, id))]); break search; }
        if (!from.has(n)) { from.set(n, at); queue.push(n); }
      }
    }
  }
  return out;
}
