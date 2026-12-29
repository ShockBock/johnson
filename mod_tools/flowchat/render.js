// Closed nodes, groups and wires: how they are laid out, and drawn on a 2D canvas. All in the units of the dialogue, which are pixels at 100%.
import { checkText, fadeText, moodLimits, requirements, signed } from "./fallout.js";
import { prefs } from "./preferences.js";

export const WIDTH = 260, HEAD = 30, GROUP_PAD = 20, GROUP_HEAD = 52, GROUP_EDGE = 46, CORNER = 14, SMALLEST = 160;   // GROUP_EDGE: room kept each side of a group's title. CORNER: the part of a node that resizes it
const PAD = 10, ROW = 25, MOST_LINES = 4, SWATCH = 22, GROUP_TITLE = 32, NOTES_W = 76, NOTES_H = 24;
export const BACK = "#1d1d1d", DOT = "#363636", BLUE = "#3a5f8f", GREEN = "#3d7a45";
const BODY = "#303030", EDGE = "#161616", TEXT = "#e6e6e6", DIM = "rgb(255 255 255 / 0.45)", FADE = "#a9c7e8", GOOD_MOOD = "#c0ecc0", BAD_MOOD = "#f4c0c0", RED = "#e06060", YELLOW = "#d9c25a", ORANGE = "#ffa033", JOIN = "#63c763";
export const SYMBOLS = { "": "⚤", male: "♂", female: "♀" };

/** Black or white, whichever reads better on this color. */
export function ink(color) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000000" : "#ffffff";
}

/* ---- text ---- */

const ruler = document.createElement("canvas").getContext("2d"), metrics = new Map(), layouts = new Map(), MOST_KEPT = 4000;
const fontOf = size => `${size}px sans-serif`;
function measure(size) {
  ruler.font = fontOf(size);
  if (!metrics.has(size)) { const m = ruler.measureText("Ag"); metrics.set(size, { up: m.fontBoundingBoxAscent, line: m.fontBoundingBoxAscent + m.fontBoundingBoxDescent }); }
  return s => ruler.measureText(s).width;
}
/** The most characters, by whole ones, for which fits() still holds. */
function most(chars, fits) {
  let low = 0, high = chars.length;
  while (low < high) { const mid = Math.ceil((low + high) / 2); if (fits(mid)) low = mid; else high = mid - 1; }
  return low;
}
/** Break one paragraph into lines, between words or, if one is too long, inside it. */
function wrap(text, width, of) {
  const out = [];
  let line = "";
  for (const word of text.split(/(?<=[ \t-])(?![ \t])/)) {
    if (of((line + word).trimEnd()) <= width) { line += word; continue; }
    if (line) out.push(line);
    line = word;
    while (of(line.trimEnd()) > width) {
      const chars = [...line], n = Math.max(1, most(chars, i => of(chars.slice(0, i).join("")) <= width));
      if (n === chars.length) break;
      out.push(chars.slice(0, n).join(""));
      line = chars.slice(n).join("");
    }
  }
  return [...out, line];
}
function cutShort(text, width, of, middle) {
  const chars = [...text.trimEnd()];
  if (!middle) return chars.slice(0, most(chars, n => of(chars.slice(0, n).join("") + "…") <= width)).join("").trimEnd() + "…";
  const made = n => chars.slice(0, Math.ceil(n / 2)).join("") + "…" + chars.slice(chars.length - Math.floor(n / 2)).join("");
  return made(most(chars, n => of(made(n)) <= width));
}
/** Text ready to be drawn: {lines, w, h, size, line, up}. With a width it is broken into lines, as many as fit in height (one if there is none), and cut short with an ellipsis. */
export function layout(text, size = 14, { width = null, height = 0, middle = false } = {}) {
  const key = [size, width, height, middle, text].join("|"), kept = layouts.get(key);
  if (kept) return kept;
  const of = measure(size), { up, line } = metrics.get(size), room = Math.max(1, Math.floor(height / line + 0.01));
  let lines = text.split("\n");
  if (width != null) {
    const whole = lines, all = [];
    whole.forEach(p => { let at = 0; for (const l of wrap(p, Math.max(width, 1), of)) { all.push({ l, rest: p.slice(at) }); at += l.length; } });
    lines = all.slice(0, room).map(x => x.l);
    if (all.length > room) { const { l, rest } = all[room - 1]; lines[room - 1] = l.length < rest.length ? cutShort(rest, width, of, middle) : of(l.trimEnd() + "…") <= width ? l.trimEnd() + "…" : cutShort(l, width, of, middle); }
  }
  lines = lines.map(l => l.trimEnd());
  const made = { lines, w: Math.max(...lines.map(of)), h: lines.length * line, size, line, up };
  if (layouts.size > MOST_KEPT) layouts.clear();
  layouts.set(key, made);
  return made;
}
function put(c, x, y, lay, color) {
  c.fillStyle = color;
  c.font = fontOf(lay.size);
  lay.lines.forEach((l, i) => c.fillText(l, x, y + lay.up + i * lay.line));
}
const LINE = () => layout("Ag").h;

/* ---- closed nodes ---- */

const cache = new Map();
/** Forget the layout of nodes: something it depends on has changed. */
export const forget = () => cache.clear();
export const outKey = ref => ref[2] ? ref[1] + ref[2] : String(ref[1]);

/** Size, sockets and texts of a closed node. outs: a Map of outKey() to [x, y], or null for END. */
export function closed(n, start = false) {
  const size = n.size ?? [WIDTH, 0], lines = n.by_gender ? [["male", n.npc], ["female", n.npc_female]] : [["", n.npc]], notes = Boolean(n.notes.trim());
  const key = JSON.stringify([start, lines, notes, n.mood, size, n.choices]), hit = cache.get(n.id);
  if (hit?.key === key) return hit.g;
  const [W] = size, line = LINE(), npcY = HEAD + 24, x0 = PAD + (n.by_gender ? 20 : 0), says = [];
  // A node dragged taller has more room for the NPC's line
  const room = n.size ? size[1] - npcY - 42 - ROW * n.choices.reduce((sum, c) => sum + 1 + Boolean(c.check), 0) : MOST_LINES * line;
  let y = npcY;
  for (const [gender, text] of lines) {
    const said = text.trim(), lay = layout(said || "(empty)", 14, { width: W - x0 - PAD, height: Math.max(room / lines.length, line) + 1 });
    says.push({ y, gender, x: x0, lay, empty: !said });
    y += lay.h + 4;
  }
  const ruleY = start ? HEAD - 1 : y + 4;                        // START has no NPC line
  y = ruleY + 26;
  const rows = [], outs = new Map(), row = (id, end, fill) => {
    const parts = [];
    let x = PAD;
    fill((lay, color) => { parts.push({ x, lay, color }); x += lay.w + 6; }, () => W - PAD - x);
    rows.push({ y, parts });
    outs.set(id, end ? null : [W, y + ROW / 2]);
    y += ROW;
  };
  n.choices.forEach((c, i) => {
    row(String(i), c.end, (add, left) => {
      if (c.dumb) add(layout("DUMB", 12), prefs.colors.dumb);
      if (c.end) add(layout("END", 12), RED);
      if (c.gender) add(layout(c.gender.toUpperCase(), 12), prefs.colors[c.gender]);
      const needs = [...requirements(c), ...moodLimits(c)].join(", ");
      if (needs) add(layout(`[${needs}]`, 12, { width: W * 0.42 }), YELLOW);
      if (c.fade != null) add(layout(fadeText(c), 12), FADE);
      const text = c.text.split(/\s+/).filter(Boolean).join(" ");
      add(layout(text || "(empty)", 14, { width: left() }), text ? TEXT : DIM);
    });
    if (c.check) row(i + "fail", c.fail_end, (add, left) => {
      if (c.fail_end) add(layout("END", 12), RED);
      add(layout("Fail: " + checkText(c), 12, { width: left() }), prefs.colors.failure);
    });
  });
  const g = { w: W, h: Math.max(y + 8, size[1]), notes, mood: n.mood, into: start ? null : [0, HEAD + 13], outs, says, ruleY, rows };
  cache.set(n.id, { key, g });
  return g;
}

function shape(c, x, y, w, h, r = 6) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function box(c, fill, edge, wide) { c.fillStyle = fill; c.fill(); if (edge) { c.strokeStyle = edge; c.lineWidth = wide; c.stroke(); } }
export const shownName = (id, start) => start ? "START" + (id === "start" ? "" : "  ·  " + id) : id;

export function drawNode(c, n, start, selected, color) {
  const g = closed(n, start);
  c.save();
  c.translate(...n.pos);
  shape(c, 0, 0, g.w, g.h);
  box(c, BODY);
  c.save(); c.clip(); c.fillStyle = color; c.fillRect(0, 0, g.w, HEAD); c.restore();
  c.strokeStyle = selected ? ORANGE : EDGE; c.lineWidth = selected ? 2 : 1; c.stroke();
  put(c, PAD, (HEAD - LINE()) / 2, layout(shownName(n.id, start), 14, { width: g.w - 2 * PAD, middle: true }), ink(color));   // the letters of forks are at the end
  if (!start) {
    let x = PAD;
    for (const [text, tint] of [["NPC says" + (g.mood ? "  ·  mood " : ""), DIM], [g.mood ? signed(g.mood) : "", g.mood > 0 ? JOIN : RED], [g.notes ? "  ·  notes" : "", DIM]]) { put(c, x, HEAD + 5, layout(text, 12), tint); x += ruled(text); }
    for (const s of g.says) {
      if (s.gender) put(c, PAD, s.y, layout(SYMBOLS[s.gender]), prefs.colors[s.gender]);
      put(c, s.x, s.y, s.lay, s.empty ? DIM : g.mood > 0 ? GOOD_MOOD : g.mood < 0 ? BAD_MOOD : TEXT);
    }
    c.fillStyle = "rgb(255 255 255 / 0.25)";
    c.fillRect(PAD, g.ruleY, g.w - 2 * PAD, 1);
  }
  if (g.rows.length || start) put(c, PAD, g.ruleY + 6, layout(start ? "Situation" + (g.notes ? "  ·  notes" : "") : "Player responses", 12), DIM);
  c.save(); c.beginPath(); c.rect(0, 0, g.w - 6, g.h); c.clip();         // much context leaves no room for the text
  for (const { y, parts } of g.rows) for (const p of parts) put(c, p.x, y + (ROW - p.lay.h) / 2, p.lay, p.color);
  c.restore();
  drawGrip(c, g.w, g.h);
  c.restore();
}
/** How wide a text of 12 is, spaces at its end too. */
const ruled = text => measure(12)(text);

/** Marks the corner that resizes a node. */
export function drawGrip(c, x, y) {
  c.beginPath();
  for (const i of [4, 8]) { c.moveTo(x - 3 - i, y - 3); c.lineTo(x - 3, y - 3 - i); }
  c.strokeStyle = "rgb(255 255 255 / 0.35)"; c.lineWidth = 1;
  c.stroke();
}

/* ---- groups ---- */

/** How wide a group must be to show its title, within reason. */
export const titleWidth = title => Math.min(layout(title || "(untitled)", GROUP_TITLE).w + 2 * GROUP_EDGE + 2, 600);
/** The color button at the right of a group's title. */
export const swatch = ([x, y, w]) => [x + w - 12 - SWATCH, y + (GROUP_HEAD - SWATCH) / 2, SWATCH, SWATCH];
const notesOf = (g, w) => layout(g.notes.trim(), 14, { width: w - 2 * GROUP_PAD, height: 40 * LINE() });
/** Height added under a group's nodes for its notes and the Notes button. */
export const groupFoot = (g, w) => NOTES_H + 4 + (g.notes.trim() ? notesOf(g, w).h + 10 : 0);
export const notesButton = ([x, y, w, h]) => [x + (w - NOTES_W) / 2, y + h - NOTES_H - 12, NOTES_W, NOTES_H];

export function drawGroup(c, rect, g, { selected, joining, color, editing }) {
  const [x, y, w, h] = rect, { title, collapsed } = g, mx = x + 22, my = y + GROUP_HEAD / 2;
  shape(c, x, y, w, h);
  box(c, collapsed ? "#4a4a4a" : "rgb(128 128 128 / 0.22)", selected ? ORANGE : joining ? JOIN : EDGE, selected || joining ? 2 : 1);
  c.beginPath();                                                 // the triangle that collapses it
  for (const [px, py] of collapsed ? [[-4, -8], [8, 0], [-4, 8]] : [[-8, -4], [8, -4], [0, 8]]) c.lineTo(mx + px, my + py);
  box(c, TEXT);
  shape(c, ...swatch(rect), 4);
  box(c, color, TEXT, 1);
  const name = layout(title || "(untitled)", GROUP_TITLE, { width: w - 2 * GROUP_EDGE });
  put(c, x + (w - name.w) / 2, y + (GROUP_HEAD - name.h) / 2, name, title ? TEXT : DIM);
  if (collapsed) {
    const n = g.nodes.length, lay = layout(`${n} node${n === 1 ? "" : "s"}` + (g.notes.trim() ? "  ·  notes" : ""), 12);
    return put(c, x + (w - lay.w) / 2, y + GROUP_HEAD, lay, DIM);
  }
  if (g.notes.trim() && !editing) put(c, x + GROUP_PAD, y + h - GROUP_PAD - groupFoot(g, w) + 4, notesOf(g, w), TEXT);
  const [bx, by, bw, bh] = notesButton(rect), lay = layout("Notes", 13);
  shape(c, bx, by, bw, bh, 4);
  box(c, "#545454");
  put(c, bx + (bw - lay.w) / 2, by + (bh - lay.h) / 2, lay, TEXT);
}

/* ---- sockets and wires ---- */

export function drawSocket(c, x, y, color = prefs.colors.default, hot = false) {
  c.beginPath();
  c.arc(x, y, hot ? 7 : 5.5, 0, 2 * Math.PI);
  box(c, color, hot ? TEXT : EDGE, 1.5);
}
function bezier(a, b) {
  const reach = Math.max(40, Math.min(Math.abs(b[0] - a[0]) * 0.5, 220));
  return [a, [a[0] + reach, a[1]], [b[0] - reach, b[1]], b];
}
/** Several colors take turns along the wire. */
export function drawWire(c, from, to, colors) {
  const [a, p, q, b] = bezier(from, to), many = colors.length, { dash } = prefs;
  c.beginPath();
  c.moveTo(...a);
  c.bezierCurveTo(...p, ...q, ...b);
  c.lineCap = "butt";
  c.strokeStyle = EDGE; c.lineWidth = 5; c.stroke();
  c.lineWidth = 2.5;
  colors.forEach((color, i) => {
    if (many > 1) { c.setLineDash([dash, dash * (many - 1)]); c.lineDashOffset = dash * (many - i); }
    c.strokeStyle = color;
    c.stroke();
  });
  c.setLineDash([]);
}
/** Roughly how far (x, y) is from a wire. */
export function wireDistance(from, to, x, y) {
  const [a, p, q, b] = bezier(from, to);
  let best = Infinity, last = a;
  for (let i = 1; i <= 32; i++) {
    const t = i / 32, u = 1 - t, at = [0, 1].map(k => u ** 3 * a[k] + 3 * u * u * t * p[k] + 3 * u * t * t * q[k] + t ** 3 * b[k]);
    const dx = at[0] - last[0], dy = at[1] - last[1], s = Math.min(Math.max(((x - last[0]) * dx + (y - last[1]) * dy) / (dx * dx + dy * dy || 1), 0), 1);
    best = Math.min(best, Math.hypot(last[0] + s * dx - x, last[1] + s * dy - y));
    last = at;
  }
  return best;
}
