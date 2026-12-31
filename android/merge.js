// Merging two versions of a file. The same rules as in ../sync.py, and tests/android.test.js holds both to them.

const isRow = v => !!v && typeof v === "object" && !Array.isArray(v);
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isRow(a) || !isRow(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && same(a[k], b[k]));
}

/** Two versions of a card, field by field. Where both changed a field, ours stays and its name goes into clashes. */
function mergeRows(base, ours, theirs, clashes) {
  const out = {}, get = (row, k) => Object.hasOwn(row, k) ? row[k] : undefined;   // JSON has no undefined, so that is a field that isn't there
  for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    const b = get(base, key), o = get(ours, key), t = get(theirs, key);
    let keep;
    if (!same(o, t) && !same(o, b) && !same(t, b)) { clashes.push(key); keep = o === undefined ? t : o; } else keep = same(o, b) ? t : o;
    if (keep !== undefined) out[key] = keep;
  }
  return out;
}

/** {merged, clashes}. A card deleted on one side and changed on the other stays. */
function mergeCampaigns(base, ours, theirs) {
  const clashes = [], cards = c => new Map((c.cards ?? []).map(card => [card.id, card])), b = cards(base), o = cards(ours), t = cards(theirs), kept = new Map();
  for (const id of new Set([...o.keys(), ...t.keys()])) {
    if (o.has(id) && t.has(id)) kept.set(id, mergeRows(b.get(id) ?? {}, o.get(id), t.get(id), clashes));
    else { const card = o.get(id) ?? t.get(id); if (!same(card, b.get(id))) kept.set(id, card); }   // new, or changed since the other side deleted it
  }
  for (const { area } of [...kept.values()]) if (typeof area === "string" && !kept.has(area) && (o.has(area) || t.has(area))) kept.set(area, o.get(area) ?? t.get(area));   // an area stays as long as something in it does
  const common = [...b.keys()].filter(i => o.has(i) && t.has(i)), known = new Set(common);
  const [first, second] = same([...o.keys()].filter(i => known.has(i)), common) ? [t, o] : [o, t];   // the order of whichever side moved cards
  const order = [...first.keys()].filter(i => kept.has(i));
  let before = null;
  for (const id of second.keys()) {   // what only the other side has goes behind what it follows there
    if (kept.has(id) && !order.includes(id)) order.splice(order.indexOf(before) + 1, 0, id);
    if (order.includes(id)) before = id;
  }
  const top = ({ info, cards, ...rest }) => rest;
  const merged = { ...mergeRows(top(base), top(ours), top(theirs), clashes), info: mergeRows(base.info ?? {}, ours.info ?? {}, theirs.info ?? {}, clashes), cards: order.map(i => kept.get(i)) };
  return { merged, clashes };
}

const text = data => new TextDecoder("utf-8", { ignoreBOM: true }).decode(data), bytes = s => new TextEncoder().encode(s);
function campaign(data) {
  try {
    const c = JSON.parse(text(data));
    return c.format === "johnson-campaign" && isRow(c.info) && Array.isArray(c.cards) && c.cards.every(k => isRow(k) && typeof k.id === "string") && new Set(c.cards.map(k => k.id)).size === c.cards.length ? c : null;
  } catch { return null; }
}
const lines = data => { const all = data ? text(data).split(/\r\n|\r|\n/) : []; if (all.at(-1) === "") all.pop(); return all; };
const equal = (a, b) => a === b || !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

/** Two versions of a file, as bytes: [what to keep, whether theirs should also be kept as a copy]. null is no file. */
export function merge(path, base, ours, theirs) {
  if (equal(ours, theirs) || equal(theirs, base)) return [ours, false];
  if (equal(ours, base)) return [theirs, false];
  if (!ours || !theirs) return [ours ?? theirs, false];   // changed on one side, deleted on the other
  if (path.endsWith(".json")) {
    const o = campaign(ours), t = campaign(theirs);
    if (o && t && o.version === t.version) {
      const { merged, clashes } = mergeCampaigns((base && campaign(base)) || {}, o, t);
      return [bytes(JSON.stringify(merged, null, 1)), clashes.length > 0];
    }
  }
  if (path.endsWith(".md")) {   // lists of one entry to a line
    const b = lines(base), o = lines(ours), t = lines(theirs);
    return [bytes([...o.filter(l => !l.trim() || t.includes(l) || !b.includes(l)), ...t.filter(l => l.trim() && !o.includes(l) && !b.includes(l))].join("\n") + "\n"), false];
  }
  return [ours, true];
}
