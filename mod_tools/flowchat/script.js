// The plain text format of dialogues, "DIALOGUE SCRIPT v1". Nothing here needs a page, so that tests and other tools can use it.
//
// read() returns, and write() takes, a dialogue. Its keys are those of the file:
//   {title, npc_name, start, start_mood,
//    nodes: [{id, pos: [x, y], size and open_size: [w, h] or null, npc, notes, mood,
//             by_gender: if so npc is said to male players, and npc_female to female ones,
//             choices: [{text, end, target: id of a node or "", dumb, gender: "male", "female" or "",
//                        item, quantity, skill, skill_min, special, special_min, trait, tagged: "" if not needed,
//                        condition: any other requirement, mood_min and mood_below: a number or null,
//                        check: the skill rolled against or "", check_mod, fail_target, fail_end: where a failed check leads,
//                        fade: minutes that pass in a fade-and-back, or null}]}],
//    groups: [{id, title, color: "#rrggbb" or "", notes, collapsed, nodes: [ids]}],
//    floats: [{id, title, collapsed, strings, conditions}]}
// The ids of groups and floats are only for the editor. They are not saved.

const q = s => s.replaceAll("~", "`");   // the notes below have ~ for `
const HEADER = q(String.raw`# DIALOGUE SCRIPT v1
#
# Format notes (for humans, agents and parsers):
#   - Lines starting with '#' are comments. Blank lines are ignored.
#   - Indentation is cosmetic only. Every other line is ~key: value~.
#   - All text values are JSON string literals: double-quoted, with JSON
#     escapes (\" \\ \n \t \uXXXX). Decode them with any JSON parser.
#   - ~start:~ names the node the conversation opens with.
#   - ~node <id>:~ opens a node block and ~endnode~ closes it.
#   - Inside a node block:
#       pos:        editor layout only (x, y); safe to ignore
#       npc:        the line the NPC speaks when this node is reached
#       choice:     a player response, in display order. The lines that
#                   follow it, up to the next choice/endnode, belong to it:
#         condition:  optional; free-text requirement for showing the choice
#         goto:       <node id>  -> jump to that node
#                     END        -> choosing this ends the dialogue
#                     NONE       -> not connected yet (unfinished branch)
#   - A node with no choices also ends the dialogue after the NPC speaks.
`);
// Only added to files that use them
const START = q(String.raw`#   - The start node has no npc line. Its choices are situations, not something
#     anybody says: use the first one whose requirements are met.
`);
const DUMB = q(String.raw`#   - ~dumb: yes~ under a choice: only characters with low intelligence get it.
#     They get no other choices. Everyone else gets only the choices without it.
#     In a start node where no choice has it, the choices are for everyone.
`);
const CONTEXT = q(String.raw`#   - These lines under a choice are further requirements; all must be met:
#       gender:        male or female. Without it, both get the choice.
#       has_item:      item name, how many
#       min_skill:     Fallout 2 skill, lowest value that will do
#       min_special:   SPECIAL attribute, lowest value that will do
#       trait:         the player has this trait
#       tagged_skill:  the player has tagged this skill
`);
const MOOD = q(String.raw`#   - Mood is a whole number: the NPC's opinion of the player.
#       start_mood:  what it is when the dialogue starts; 0 if not given
#       mood:        in a node: added to it each time the node is reached
#       mood_min:    under a choice: mood must be this or higher
#       mood_below:  under a choice: mood must be lower than this
`);
const CHECK = q(String.raw`#   - ~skill_check: <skill>, <modifier>~ under a choice: when it is chosen, roll
#     d100 and add the modifier. The skill's value or less is a success.
#       goto:       where success leads
#       fail_goto:  where failure leads; same values as goto
`);
const FADE = q(String.raw`#   - ~fade_and_back: <hours>:<minutes>~ under a choice: when it is chosen, fade
#     the screen out and back in, and advance the game clock by that much.
`);
const GENDER = q(String.raw`#   - ~npc_female:~ in a node: said instead of ~npc:~ when the player is female.
`);
const NOTES = q(String.raw`#   - ~notes:~ in a node or group is the writer's note to whoever scripts it. Not spoken.
`);
const SIZE = q(String.raw`#   - ~size:~ and ~open_size:~ are editor layout only; safe to ignore.
`);
const GROUP = q(String.raw`#   - ~group:~ ... ~endgroup~ blocks are editor layout only; safe to ignore.
`);
const FLOAT = q(String.raw`#   - ~float:~ ... ~endfloat~ blocks are float speech (barks): lines the NPC
#     says over their head, outside the dialogue. Not linked to any node.
#       title:      name of the set
#       string:     one line of float text; any one may be shown
#       condition:  free-text circumstance for using the set; all must be met
#       collapsed:  editor layout only; safe to ignore
`);

export const blankChoice = () => ({ text: "", condition: "", dumb: false, gender: "", item: "", quantity: 1, skill: "", skill_min: 50, special: "", special_min: 5, trait: "", tagged: "", mood_min: null, mood_below: null, check: "", check_mod: 0, fade: null, end: false, target: "", fail_end: false, fail_target: "" });
export const blankNode = (id, pos = [0, 0]) => ({ id, pos: [...pos], size: null, open_size: null, npc: "", by_gender: false, npc_female: "", notes: "", mood: 0, choices: [] });

export const npcLine = (n, gender) => n.by_gender && gender === "female" ? n.npc_female : n.npc;

/** [[side, target, end]] for each way out of a choice. A skill check has two: "" and "fail". */
export const exits = c => [["", c.target, c.end], ...(c.check ? [["fail", c.fail_target, c.fail_end]] : [])];
/** The nodes a node's choices lead to, in order. */
export const targets = n => n.choices.flatMap(c => exits(c).filter(([, target, end]) => target && !end).map(e => e[1]));

const quote = s => JSON.stringify(s);
const CONTROL = /[\u0000-\u001f]/g;   // JSON has these escaped, but be kind to files written by hand
function unquote(s) {
  if (s.startsWith('"')) try { const v = JSON.parse(s.replace(CONTROL, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"))); if (typeof v === "string") return v; } catch { /* as it is, then */ }
  return s;
}
/** A whole number such as 5, +5 or -5, else null. */
export const whole = s => /^[+-]?[0-9]{1,6}$/.test(s.trim()) ? Number(s) + 0 : null;

export function idNumber(id) { const tail = id.slice(id.lastIndexOf("_") + 1); return /^\d+$/.test(tail) ? Number(tail) : 0; }

/** Puts node_2 before node_10. */
function natural(a, b) {
  const [x, y] = [a, b].map(s => s.split(/(\d+)/));
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const [m, n] = [x[i], y[i]].map(p => /^\d+$/.test(p) ? Number(p) : -1);
    if (m !== n) return m - n;
    if (m === -1 && x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}

/** Nodes breadth-first from the start node, then any that nothing leads to. */
export function readingOrder(d) {
  const byId = new Map(d.nodes.map(n => [n.id, n])), out = new Map();
  for (const root of [d.start, ...[...byId.keys()].sort(natural)]) {
    const queue = [root];
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      if (out.has(id) || !byId.has(id)) continue;
      out.set(id, byId.get(id));
      queue.push(...targets(byId.get(id)));
    }
  }
  return [...out.values()];
}

/** The choices a dumb, or any other, character gets. DUMB is for good: see its notes above. */
export const seenBy = (d, n, dumb) => n.id === d.start && !n.choices.some(c => c.dumb) ? n.choices : n.choices.filter(c => c.dumb === dumb);
/** Has START, or a node it leads to, something for dumb characters? */
export function playsDumb(d) {
  const start = d.nodes.find(n => n.id === d.start), opening = start ? [d.start, ...targets(start)] : [];
  return d.nodes.some(n => opening.includes(n.id) && n.choices.some(c => c.dumb));
}

const contextLines = c => [
  c.gender && "gender: " + c.gender,
  c.item.trim() && `has_item: ${quote(c.item.trim())}, ${c.quantity}`,
  c.skill && `min_skill: ${quote(c.skill)}, ${c.skill_min}`,
  c.special && `min_special: ${quote(c.special)}, ${c.special_min}`,
  c.trait && "trait: " + quote(c.trait),
  c.tagged && "tagged_skill: " + quote(c.tagged)].filter(Boolean);
const moodLines = c => ["mood_min", "mood_below"].filter(k => c[k] != null).map(k => `${k}: ${c[k]}`);
const LF = "\n", pair = v => v.map(x => Math.round(x)).join(", ");

export function write(d) {
  const choices = d.nodes.flatMap(n => n.choices), leads = (target, end) => end ? "END" : target || "NONE";
  const silent = n => n.id === d.start && !n.npc.trim() && !n.by_gender;
  const out = [HEADER + (d.nodes.some(silent) ? START : "")
    + (choices.some(c => c.dumb) ? DUMB : "")
    + (choices.some(c => contextLines(c).length) ? CONTEXT : "")
    + (d.start_mood || d.nodes.some(n => n.mood) || choices.some(c => moodLines(c).length) ? MOOD : "")
    + (choices.some(c => c.check) ? CHECK : "")
    + (choices.some(c => c.fade != null) ? FADE : "")
    + (d.nodes.some(n => n.by_gender) ? GENDER : "")
    + ([...d.nodes, ...d.groups].some(x => x.notes.trim()) ? NOTES : "")
    + (d.nodes.some(n => n.size || n.open_size) ? SIZE : "")
    + (d.groups.length ? GROUP : "")
    + (d.floats.length ? FLOAT : ""), "dialogue: " + quote(d.title), "npc_name: " + quote(d.npc_name), "start: " + (d.start || "NONE")];
  if (d.start_mood) out.push("start_mood: " + d.start_mood);
  out.push("");
  for (const n of readingOrder(d)) {
    out.push(`node ${n.id}:`, "    pos: " + pair(n.pos));
    for (const k of ["size", "open_size"]) if (n[k]) out.push(`    ${k}: ` + pair(n[k]));
    if (!silent(n)) out.push("    npc: " + quote(n.npc));
    if (n.by_gender) out.push("    npc_female: " + quote(n.npc_female));
    if (n.mood) out.push("    mood: " + n.mood);
    if (n.notes.trim()) out.push("    notes: " + quote(n.notes.trim()));
    for (const c of n.choices) {
      out.push("    choice: " + quote(c.text));
      if (c.condition.trim()) out.push("        condition: " + quote(c.condition.trim()));
      if (c.dumb) out.push("        dumb: yes");
      out.push(...[...contextLines(c), ...moodLines(c)].map(l => "        " + l));
      if (c.check) out.push(`        skill_check: ${quote(c.check)}, ${c.check_mod}`);
      if (c.fade != null) out.push("        fade_and_back: " + clock(c.fade));
      out.push("        goto: " + leads(c.target, c.end));
      if (c.check) out.push("        fail_goto: " + leads(c.fail_target, c.fail_end));
    }
    out.push("endnode", "");
  }
  for (const g of d.groups) {
    out.push("group:", "    title: " + quote(g.title));
    if (g.color) out.push("    color: " + g.color);
    if (g.notes.trim()) out.push("    notes: " + quote(g.notes.trim()));
    if (g.collapsed) out.push("    collapsed: yes");
    out.push(...g.nodes.map(id => "    member: " + id), "endgroup", "");
  }
  for (const f of d.floats) {                    // lines left empty are not saved
    out.push("float:", "    title: " + quote(f.title));
    if (f.collapsed) out.push("    collapsed: yes");
    out.push(...f.strings.filter(s => s.trim()).map(s => "    string: " + quote(s)), ...f.conditions.filter(c => c.trim()).map(c => "    condition: " + quote(c.trim())), "endfloat", "");
  }
  return out.join(LF);
}
/** 90 minutes are 1:30. */
export const clock = minutes => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

const IN_FLOAT = ["title", "collapsed", "condition", "string"], IN_GROUP = ["title", "color", "notes", "collapsed", "member"], ON_TOP = ["dialogue", "npc_name", "start", "start_mood"];
const LEAST = { has_item: ["item", "quantity"], min_skill: ["skill", "skill_min"], min_special: ["special", "special_min"] };
/** What comes before and after the last comma. */
const lastComma = s => { const i = s.lastIndexOf(","); return i < 0 ? ["", s] : [s.slice(0, i), s.slice(i + 1)]; };

/** Read a file. Returns {dialogue, warnings}. Throws if it isn't a dialogue script. */
export function read(text) {
  const d = { title: "", npc_name: "", start: "", start_mood: 0, nodes: [], groups: [], floats: [] }, warnings = [], seen = new Set();
  let node = null, choice = null, group = null, float = null, understood = false, line = 0;
  const bad = key => { warnings.push(`line ${line}: bad ${key}`); };
  const number = (value, key, otherwise = 0) => whole(value) ?? (bad(key), otherwise);
  for (const raw of text.replace(/^\ufeff/, "").replaceAll("\r\n", LF).split(LF)) {
    line++;
    const s = raw.trim();
    if (!s || s.startsWith("#")) continue;
    if (s === "endnode" || s === "endgroup" || s === "endfloat") { node = choice = group = float = null; continue; }
    if (s === "float:") { node = choice = group = null; d.floats.push(float = { id: d.floats.length + 1, title: "", collapsed: false, strings: [], conditions: [] }); continue; }
    if (s === "group:") { node = choice = float = null; d.groups.push(group = { id: d.groups.length + 1, title: "", color: "", notes: "", collapsed: false, nodes: [] }); continue; }
    if (s.startsWith("node ") && s.endsWith(":")) {
      const id = s.slice(5, -1).trim();
      node = blankNode(id); choice = group = float = null; understood = true;
      if (seen.has(id)) warnings.push(`line ${line}: second ${id} ignored`); else { seen.add(id); d.nodes.push(node); }
      continue;
    }
    const i = s.indexOf(":"), key = (i < 0 ? s : s.slice(0, i)).trim(), value = i < 0 ? "" : s.slice(i + 1).trim(), pairs = i >= 0;
    if (float && pairs && IN_FLOAT.includes(key)) {
      if (key === "title") float.title = unquote(value); else if (key === "collapsed") float.collapsed = value === "yes"; else float[key + "s"].push(unquote(value));
    } else if (group && pairs && IN_GROUP.includes(key)) {
      if (key === "title" || key === "notes") group[key] = unquote(value);
      else if (key === "color") { if (/^#[0-9a-fA-F]{6}$/.test(value)) group.color = value.toLowerCase(); else bad(key); }
      else if (key === "collapsed") group.collapsed = value === "yes"; else group.nodes.push(value);
    } else if (!node && !group && !float && pairs && ON_TOP.includes(key)) {
      understood = true;
      if (key === "start") d.start = value === "NONE" ? "" : value; else if (key === "start_mood") d.start_mood = number(value, key); else d[key === "dialogue" ? "title" : key] = unquote(value);
    } else if (node && ["pos", "size", "open_size"].includes(key)) {
      const v = value.split(",").map(x => x.trim() ? Math.round(Number(x)) + 0 : NaN);
      if (v.length === 2 && v.every(Number.isFinite)) node[key] = v; else bad(key);
    } else if (node && !choice && key === "mood") node.mood = number(value, key);
    else if (node && ["npc", "npc_female", "notes"].includes(key)) { node[key] = unquote(value); if (key === "npc_female") node.by_gender = true; }
    else if (node && key === "choice") node.choices.push(choice = { ...blankChoice(), text: unquote(value) });
    else if (choice && key === "condition") choice.condition = unquote(value);
    else if (choice && key === "dumb") choice.dumb = value === "yes";
    else if (choice && key === "gender" && (value === "male" || value === "female")) choice.gender = value;
    else if (choice && (key === "trait" || key === "tagged_skill")) choice[key.split("_")[0]] = unquote(value);
    else if (choice && (key === "mood_min" || key === "mood_below")) choice[key] = number(value, key, null);
    else if (choice && key === "fade_and_back") {
      const time = /^([0-9]{1,4}):([0-5][0-9])$/.exec(value);
      if (time) choice.fade = time[1] * 60 + Number(time[2]); else bad(key);
    } else if (choice && key === "skill_check") {
      const [name, mod] = lastComma(value);
      choice.check = unquote((name || mod).trim()); choice.check_mod = name ? number(mod, key) : 0;
    } else if (choice && LEAST[key]) {
      const [name, least] = lastComma(value), [what, amount] = LEAST[key];
      if (name && /^\d+$/.test(least.trim())) { choice[what] = unquote(name.trim()); choice[amount] = Number(least); } else bad(key);
    } else if (choice && (key === "goto" || key === "fail_goto")) {
      const [to, end] = key === "goto" ? ["target", "end"] : ["fail_target", "fail_end"];
      choice[end] = value === "END"; choice[to] = value === "END" || value === "NONE" ? "" : value;
    } else warnings.push(`line ${line} not understood`);
  }
  if (!understood) throw new Error("That is not a dialogue script.");
  for (const n of d.nodes) for (const c of n.choices) for (const key of ["target", "fail_target"]) if (c[key] && !seen.has(c[key])) { warnings.push(`${n.id}: goto ${c[key]} does not exist`); c[key] = ""; }
  const taken = new Set();
  for (const g of d.groups) g.nodes = g.nodes.filter(id => {
    const ok = seen.has(id) && !taken.has(id);
    if (!ok) warnings.push(`group ${g.title}: ${id} ignored`);
    taken.add(id);
    return ok;
  });
  if (d.nodes.length && !seen.has(d.start)) { d.start = d.nodes[0].id; warnings.push("start node missing, using " + d.start); }
  for (const g of d.groups) if (g.nodes.includes(d.start)) { warnings.push("START taken out of group " + g.title); g.nodes = g.nodes.filter(id => id !== d.start); }
  d.groups = d.groups.filter(g => g.nodes.length);
  return { dialogue: d, warnings };
}
