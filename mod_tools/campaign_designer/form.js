import { el } from "../../game/dom.js";
import { ITEMS, CATEGORIES } from "../../game/items.js";
import { STATS } from "../../game/rules.js";
import { weekday } from "../../game/sun.js";
import { GAME, areasOf, cardOf, nameOf } from "./campaign.js";
import { baseOf, findDialogue, folderOf } from "../flowchat/files.js";
import { imageField } from "./picture.js";
import { richBox } from "./richbox.js";
import { TYPES } from "./schema.js";

/**
 * The fields of a card as something to fill in. d is the Designer: d.edit(id, path, value, typing) changes the campaign.
 * Whatever can be typed in or clicked has a data-at, by which it gets the focus back after the page has been drawn anew.
 */
const known = (e, at) => { e.dataset.at = at; return e; };
const filled = v => v === true || typeof v === "number" || (typeof v === "string" && v !== "") || (Array.isArray(v) ? v.length > 0 : !!v && typeof v === "object" && Object.values(v).some(filled));
const words = options => options.map(o => Array.isArray(o) ? o : [o, String(o)]);

/** A button that can also be dragged. Firefox doesn't let real ones be. */
export const grabbable = (what, props, ...children) => el(what, { tabIndex: 0, role: "button", ...props, onkeydown: e => { if ((e.key === "Enter" || e.key === " ") && props.onclick) { e.preventDefault(); props.onclick(e); } else props.onkeydown?.(e); } }, ...children);

/** Elements for a list of fields. row: what holds their values, at a path in the card with that id (null: the campaign itself). tight: in one line, without labels. */
export function form(d, id, path, row, fields, tight = false) {
  return fields.filter(f => f.head || !f.show || f.show(row)).map(f => f.head ? section(d, id, path, row, f) : field(d, id, [...path, f.key], row, f, tight));
}

function section(d, id, path, row, { head, shut, fields }) {
  const key = [id, ...path, head].join("|"), open = d.folds.get(key) ?? (!shut || fields.some(f => filled(row[f.key])));
  const bar = known(el("button.fold", { "aria-expanded": String(open), onclick: () => { d.folds.set(key, !open); d.render(); } }, head), key);
  return el("section.part", {}, bar, ...(open ? [el(".fields", {}, ...form(d, id, path, row, fields))] : []));
}

function field(d, id, path, row, f, tight) {
  const at = [id, ...path].join("|"), value = row[f.key], set = (v, typing) => d.edit(id, path, v, typing), name = f.label;
  const make = {
    line: () => {
      const input = known(el("input.glass", { type: "text", value: value ?? "", placeholder: tight ? name : f.prompt ?? "", maxLength: 200, spellcheck: true, "aria-label": name, oninput: () => set(input.value || undefined, true) }), at);
      if (!f.suggest) return input;
      const list = "suggest-" + f.key;
      input.setAttribute("list", list);
      return el("span.suggest", {}, input, el("datalist", { id: list }, ...f.suggest.map(s => el("option", { value: s }))));
    },
    text: () => el(".write.glass", {}, known(richBox(d, { value, prompt: f.prompt, label: name, set: v => set(v, true) }), at)),
    number: () => { const input = known(el("input.glass.number", { type: "number", step: "any", value: value ?? "", placeholder: tight ? name : "", title: name, "aria-label": name, oninput: () => set(Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : undefined, true) }), at); return input; },
    date: () => { const day = el("span.day", {}), show = v => { const t = Date.parse(v + "T00:00:00Z"); day.textContent = Number.isNaN(t) ? "" : weekday(t); }, input = known(el("input.glass", { type: "date", value: value ?? "", "aria-label": name, oninput: () => { set(input.value || undefined, true); show(input.value); } }), at); show(value); return el("span.date", {}, input, day); },
    check: () => known(el("button.box" + (value ? ".on" : ""), { role: "checkbox", "aria-checked": String(!!value), "aria-label": name, onclick: () => set(value ? undefined : true) }, value ? "Yes" : "No"), at),
    choose: () => {
      const options = words(typeof f.options === "function" ? f.options(row, d.look) : f.options);
      if (value != null && !options.some(([v]) => v === value)) options.push([value, value + " (gone)"]);
      const select = known(el("select.glass", { "aria-label": name, title: name, onchange: () => set(select.value === "" ? undefined : f.number ? Number(select.value) : select.value) }, ...(f.must ? [] : [el("option", { value: "" }, tight ? name + "..." : "-")]), ...options.map(([v, text]) => el("option", { value: v, selected: v === value }, text))), at);
      if (value == null && !f.must) select.classList.add("empty");
      return select;
    },
    tags: () => {
      const on = value ?? [], options = words(f.options), full = f.most && on.length >= f.most;
      return el(".tags", { role: "group", "aria-label": name }, ...options.map(([v, text]) => known(el("button.tag" + (on.includes(v) ? ".on" : ""), { "aria-pressed": String(on.includes(v)), disabled: !!full && !on.includes(v), onclick: () => { const next = options.map(o => o[0]).filter(o => o === v ? !on.includes(v) : on.includes(o)); set(next.length ? next : undefined); } }, text), at + "|" + v)));
    },
    pick: () => {
      const all = f.many ? value ?? [] : value ? [value] : [], drop = v => { const left = all.filter(x => x !== v); set(left.length ? left : undefined); };
      const choose = known(el("button.add", { title: name, onclick: e => pickCard(d, e.currentTarget, f, id, all, v => set(f.many ? [...all, v] : v)) }, tight && !all.length ? name + "..." : f.many ? "+" : all.length ? "..." : "Pick"), at);
      return el(".picks", {}, ...all.map(v => el("span.chip", {}, link(d, v), known(el("button.no", { title: "Take out", "aria-label": "Take out", onclick: () => drop(v) }, "\u00d7"), at + "|" + v))), choose);
    },
    dialogue: () => {
      const all = d.look.dialogues, now = value && all ? findDialogue(value, all) : value, shown = now ?? value;
      const chip = value ? [el("span.chip" + (now ? "" : ".gone"), { title: shown }, trail(shown) + (now ? "" : " (gone)"), known(el("button.no", { title: "Take out", "aria-label": "Take out", onclick: () => set(undefined) }, "\u00d7"), at + "|no"))] : [];
      return el(".picks", {}, ...chip, known(el("button.add", { title: name, onclick: e => pickDialogue(d, e.currentTarget, id, now, set) }, value ? "..." : "Pick"), at));
    },
    image: () => imageField(d, id, path, row, f),
    list: () => rows(d, id, path, value ?? [], f, at),
    stats: () => {
      const all = value ?? {}, total = el("b", {}), sum = o => { total.textContent = STATS.reduce((n, s) => n + (o[s] ?? 5), 0); };
      sum(all);
      return el(".stats", {}, ...STATS.map(s => el("label", {}, el("span", {}, s), known(el("input.glass.number", { type: "number", min: 1, max: 10, value: all[s] ?? 5, oninput: e => { const v = Math.round(e.target.valueAsNumber); if (!(v >= 1 && v <= 10)) return; d.edit(id, [...path, s], v, true); sum({ ...(d.valueAt(id, path) ?? {}) }); } }), at + "|" + s))), el("label", {}, el("span", {}, "Total"), total));
    }
  }[f.kind]();
  if (tight) return make;
  const wide = ["text", "list", "tags", "stats", "image"].includes(f.kind) || f.many;
  return el(".field" + (wide ? ".wide" : "") + ".is-" + f.kind, {}, el("span.label", {}, name), make);
}

/** Rows that can be added, moved and taken out. */
function rows(d, id, path, all, f, at) {
  const set = v => d.edit(id, path, v.length ? v : undefined), move = (from, to) => { if (to < 0 || to >= all.length || to === from) return; const next = [...all]; next.splice(to, 0, ...next.splice(from, 1)); set(next); };
  const row = (r, i) => {
    const grip = known(grabbable("span.grip", { title: "Drag, or press Up or Down", "aria-label": "Move", onkeydown: e => { const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (by) { e.preventDefault(); d.focusNext = `${at}|${i + by}|grip`; move(i, i + by); } } }, "\u2261"), `${at}|${i}|grip`);
    const no = known(el("button.no", { title: "Remove", "aria-label": "Remove", onclick: () => set(all.filter((_, k) => k !== i)) }, "\u00d7"), `${at}|${i}|no`);
    const again = f.inline ? [] : [known(el("button.add", { onclick: () => set([...all.slice(0, i + 1), structuredClone(r), ...all.slice(i + 1)]) }, "Duplicate"), `${at}|${i}|again`)];
    const inner = form(d, id, [...path, i], r, f.fields, f.inline);
    const box = f.inline ? el(".row", {}, grip, ...(f.numbered ? [el("b.nr", {}, String(i + 1))] : []), ...inner, no) : el(".block", {}, el(".top", {}, grip, el("b", {}, `${f.add} ${i + 1}`), ...again, no), el(".fields", {}, ...inner));
    return d.drag(grip, box, at, i, (from, after) => move(from, i + (after ? 1 : 0) - (from < i + (after ? 1 : 0) ? 1 : 0)));
  };
  const add = known(el("button.add", { onclick: () => { const fresh = f.fresh?.(all) ?? {}; d.focusNext = `${at}|${all.length}|${f.fields.find(x => x.key)?.key}`; set([...all, fresh]); } }, "+ " + f.add), at + "|add");
  return el(".rows" + (f.inline ? ".inline" : ""), {}, ...all.map(row), add);
}

/* ---- links to cards ---- */

/** The name of a card as a way to it. */
export function link(d, id) {
  const name = nameOf(d.state, id);
  if (id.startsWith(GAME)) return el("span.fixed", { title: "From the game" }, name ?? id.slice(GAME.length) + " (gone)");
  return el("button.link", { onclick: () => d.open(id) }, name || "Unnamed");
}
const areaName = (d, card) => card.area ? nameOf(d.state, card.area) || "Unnamed" : "";

/** Pick a card, or make one on the spot. f: {types}, from: the card it is for, taken: ids that are in there already. */
function pickCard(d, anchor, { types, label }, from, taken, done) {
  const here = from == null ? null : cardOf(d.state, from), area = here?.type === "area" ? here.id : here?.area ?? null;
  const cards = d.state.cards.filter(c => types.includes(c.type) && c.id !== from && !taken.includes(c.id) && !(c.type === "area" && c.archived)).sort((a, b) => (b.area === area) - (a.area === area));
  const rows = cards.map(c => ({ name: c.name || "Unnamed", note: [types.length > 1 ? TYPES[c.type].name : "", c.area !== area ? areaName(d, c) : ""].filter(Boolean).join(", "), act: () => done(c.id) }));
  if (types.includes("item")) rows.push(...ITEMS.filter(i => !taken.includes(GAME + i.name)).map(i => ({ name: i.name, note: CATEGORIES.find(([, kind]) => kind === i.kind)?.[0] ?? "Weapons", act: () => done(GAME + i.name) })));
  const make = types.filter(t => !TYPES[t].local || area).map(t => ({
    name: text => `+ New ${TYPES[t].name.toLowerCase()}${text ? `: ${text}` : ""}`,
    act: text => { const id = d.make(t, { ...(text ? { name: text } : {}), ...(TYPES[t].local ? { area } : {}) }); done(id); d.say(`${nameOf(d.state, id)} made.`); }
  }));
  d.choose(anchor, label, words => rows.filter(r => r.name.toLowerCase().includes(words)), make);
}

const trail = path => path.split("/").join(" \u203a ");
/** Pick one of Flowchat's dialogues, from all its folders. Those in a folder called after the card's area come first. */
async function pickDialogue(d, anchor, from, now, done) {
  const paths = await d.readDialogues(), here = cardOf(d.state, from), plain = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ""), area = plain((here?.area && nameOf(d.state, here.area)) || ""), near = p => !!area && folderOf(p).split("/").some(f => plain(f) === area);
  const rows = paths.filter(p => p !== now).sort((a, b) => near(b) - near(a) || folderOf(a).localeCompare(folderOf(b), "en", { numeric: true }) || baseOf(a).localeCompare(baseOf(b), "en", { numeric: true }));
  d.choose(anchor.isConnected ? anchor : d.root.querySelector(`[data-at="${CSS.escape(anchor.dataset.at)}"]`) ?? d.main, "Dialogue or folder", words => rows.filter(p => p.toLowerCase().includes(words) || trail(p).toLowerCase().includes(words)).map(p => ({ name: baseOf(p), note: trail(folderOf(p)), act: () => done(p) })));
}

/** Cards of a type to look through everywhere, for the search. */
export const placeOf = (d, card) => [TYPES[card.type].name, areaName(d, card)].filter(Boolean).join(", ");
export const openAreas = state => areasOf(state).filter(a => !a.archived);
