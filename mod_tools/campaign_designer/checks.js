import { cardOf, linksOf, usesOf, nameOf } from "./campaign.js";
import { conditionMet } from "./schema.js";

const found = new WeakMap();
/** What is amiss with each card: id -> [words]. Made once for every state of a campaign. */
export function warnings(state) {
  if (!found.has(state)) found.set(state, check(state));
  return found.get(state);
}

const pays = r => !!(r.xp || r.caps || r.karma || ["items", "reputation", "questItems"].some(k => r[k]?.length));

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
    if ([...(c.before ?? []), ...(c.join ?? [])].some(r => !conditionMet(r))) say(c, "A condition isn't filled in.");
    const rows = [...(c.before ?? []).filter(r => r.what === "Flag"), ...(c.join ?? []).filter(r => r.what === "Flag"), ...(c.flags ?? []), ...(c.ways ?? []).flatMap(w => w.flags ?? [])];
    for (const r of rows) if (r.flag && !cardOf(state, r.flag)?.stages?.some(s => s.n === r.stage)) say(c, `No stage picked for ${nameOf(state, r.flag)}.`);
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
