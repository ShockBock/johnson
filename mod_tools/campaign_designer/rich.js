/**
 * Formatted text. Without any formatting it is a plain string, a line for each paragraph. With it, a list of blocks:
 * {as: "h1", "h2", "h3", "ul" or "ol", or nothing for a paragraph, runs: [{t: text, b, i, u, s: bold, italic, underlined, struck through, to: where a link leads}]}.
 * A place in it is {b: which block, at: how many letters in}. Nothing here changes what it is given, and nothing needs a page.
 */
export const HEADERS = ["h1", "h2", "h3"], LISTS = ["ul", "ol"], MARKS = ["b", "i", "u", "s"];
const KEYS = [...MARKS, "to"];

/** An address made fit to use as a link, or null. Only the web and mail: anything else could run something. */
export function safeLink(text) {
  const to = String(text ?? "").trim();
  if (!to || /[\s<>"]/.test(to)) return null;
  const whole = /^(https?:\/\/|mailto:)/i.test(to) ? to : /^[^/@:]+@[^/@:]+\.\w+$/.test(to) ? "mailto:" + to : /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(to) ? null : "https://" + to;
  try { return whole && ["http:", "https:", "mailto:"].includes(new URL(whole).protocol) ? whole : null; } catch { return null; }
}

const same = (a, b) => KEYS.every(k => a[k] === b[k]);
const tidy = block => {
  const runs = [];
  for (const r of block.runs) { if (!r.t) continue; const last = runs.at(-1); if (last && same(last, r)) runs[runs.length - 1] = { ...last, t: last.t + r.t }; else runs.push(r); }
  return { ...block, runs };
};
const length = block => block.runs.reduce((n, r) => n + r.t.length, 0);

/** The blocks of a value, whatever is in it. What makes no sense is left out. */
export function toBlocks(value) {
  if (typeof value === "string") return value.split("\n").map(t => ({ runs: t ? [{ t }] : [] }));
  const out = (Array.isArray(value) ? value : []).filter(b => b && Array.isArray(b.runs)).map(b => tidy({
    ...([...HEADERS, ...LISTS].includes(b.as) ? { as: b.as } : {}),
    runs: b.runs.filter(r => r && typeof r.t === "string").map(r => { const to = r.to && safeLink(r.to); return { t: r.t.replace(/\n/g, " "), ...Object.fromEntries(MARKS.filter(k => r[k] === true).map(k => [k, true])), ...(to ? { to } : {}) }; })
  }));
  return out.length ? out : [{ runs: [] }];
}
/** The value of some blocks: undefined if there is no text in them. */
export function toValue(blocks) {
  const all = blocks.map(tidy);
  if (!all.some(length)) return undefined;
  return all.every(b => !b.as && b.runs.every(r => KEYS.every(k => !r[k]))) ? plain(all) : all;
}
/** Only the words. */
export const plain = value => typeof value === "string" ? value : (value ?? []).map(b => b.runs.map(r => r.t).join("")).join("\n");

/** Change the runs between two places. */
function within(blocks, from, to, act) {
  return blocks.map((block, k) => {
    if (k < from.b || k > to.b) return block;
    const a = k === from.b ? from.at : 0, z = k === to.b ? to.at : Infinity, runs = [];
    let at = 0;
    for (const r of block.runs) {
      const x = Math.max(0, Math.min(r.t.length, a - at)), y = Math.max(x, Math.min(r.t.length, z - at));
      runs.push({ ...r, t: r.t.slice(0, x) }, ...(y > x ? [act({ ...r, t: r.t.slice(x, y) })] : []), { ...r, t: r.t.slice(y) });
      at += r.t.length;
    }
    return tidy({ ...block, runs });
  });
}
const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** What there is between two places: {as, b, i, u, s: whether all of it is so, to}. With nothing between them, what is just before. */
export function look(blocks, from, to) {
  const found = [], none = from.b === to.b && from.at === to.at;
  if (none) { let at = 0; for (const r of blocks[from.b]?.runs ?? []) { if (from.at > at && from.at <= at + r.t.length || (from.at === 0 && at === 0)) { found.push(r); break; } at += r.t.length; } }
  else within(blocks, from, to, r => { found.push(r); return r; });
  const all = k => found.length > 0 && found.every(r => r[k]), kinds = new Set(blocks.slice(from.b, to.b + 1).map(b => b.as ?? ""));
  return { as: kinds.size === 1 ? [...kinds][0] : null, ...Object.fromEntries(MARKS.map(k => [k, all(k)])), to: found.find(r => r.to)?.to ?? null };
}
/** Bold and so on: on, or off if all of it is on already. */
export function mark(blocks, from, to, key) { const on = look(blocks, from, to)[key]; return within(blocks, from, to, r => on ? without(r, key) : { ...r, [key]: true }); }
/** Make a link of it, or none if there is no address. */
export const setLink = (blocks, from, to, address) => within(blocks, from, to, r => address ? { ...r, to: address } : without(r, "to"));
/** The ends of the link at a place. */
export function linkAt(blocks, { b, at }) {
  const { runs } = blocks[b]; let x = 0, k = 0;
  while (k < runs.length && !(runs[k].to && at >= x && at <= x + runs[k].t.length)) x += runs[k++].t.length;
  if (k === runs.length) return null;
  const { to } = runs[k]; let y = x;
  while (runs[k]?.to === to) y += runs[k++].t.length;
  return [{ b, at: x }, { b, at: y }];
}
/** Make headers, lists or paragraphs of all blocks between two places. A list that is asked for again ends. */
export function shape(blocks, from, to, as) {
  const off = LISTS.includes(as) && look(blocks, from, to).as === as;
  return blocks.map((b, k) => k < from.b || k > to.b ? b : { ...without(b, "as"), ...(as && !off ? { as } : {}) });
}
/** Take all formatting away. With nothing chosen, from the whole paragraph. */
export function clear(blocks, from, to) {
  const none = from.b === to.b && from.at === to.at, [a, z] = none ? [{ b: from.b, at: 0 }, { b: from.b, at: Infinity }] : [from, to];
  return shape(within(blocks, a, z, r => ({ t: r.t })), a, z, "");
}
/** Put other blocks in place of what is between two places. Gives [blocks, the place behind them]. */
export function insert(blocks, from, to, more) {
  const part = (b, a, z) => { const out = []; let at = 0; for (const r of b.runs) { out.push({ ...r, t: r.t.slice(Math.max(0, a - at), Math.max(0, z - at)) }); at += r.t.length; } return out; };
  const first = blocks[from.b], last = blocks[to.b], before = part(first, 0, from.at), after = part(last, to.at, Infinity), put = more.map(b => ({ ...b, runs: [...b.runs] })), end = more.length - 1, at = length(more[end]) + (end ? 0 : length({ runs: before }));
  if (length({ runs: before }) || !put[0].as) { delete put[0].as; if (first.as) put[0].as = first.as; }   // it goes on in the line it is put in
  put[0].runs = [...before, ...put[0].runs];
  put[end].runs = [...put[end].runs, ...after];
  return [[...blocks.slice(0, from.b), ...put.map(tidy), ...blocks.slice(to.b + 1)], { b: from.b + end, at }];
}
