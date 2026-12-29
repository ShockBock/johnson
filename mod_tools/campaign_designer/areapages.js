import { el } from "../../game/dom.js";
import { areasOf, cardOf } from "./campaign.js";
import { link } from "./form.js";
import { plain } from "./rich.js";
import { ATTRIBUTES } from "./schema.js";

/* What the pages of an area work out by themselves, shown above what is filled in. */

const FIRST = ["Small Guns", "Big Guns", "Energy Weapons", "Unarmed", "Melee Weapons", "Throwing"], short = skill => FIRST.includes(skill) ? "Combat" : skill;   // as in quests
const within = (state, area, type) => state.cards.filter(c => c.type === type && c.area === area.id);

/** Experience for all that is in the Monster Roster: [least, most]. */
export function rosterXp(state, area) {
  return (area.roster ?? []).reduce(([a, b], r) => { const xp = r.xp ?? cardOf(state, r.creature)?.xp ?? 0, from = r.from ?? r.to ?? 1, to = r.to ?? from; return [a + xp * Math.min(from, to), b + xp * Math.max(from, to)]; }, [0, 0]);
}

/** Which stats, skills and kinds of character have something to do in an area: name -> ids of the cards that say so. The area's own is there if its checklist does. */
export function attributes(state, area) {
  const out = new Map(), say = (what, id) => { if (what) (out.get(what) ?? out.set(what, new Set()).get(what)).add(id); }, needs = (rows, id) => { for (const r of rows ?? []) say(r.what === "Stat" ? r.stat : r.what === "Skill" ? short(r.skill ?? "") : null, id); };
  for (const q of within(state, area, "quest")) { for (const w of q.ways ?? []) for (const s of w.skills ?? []) say(s, q.id); needs(q.before, q.id); }
  for (const s of area.scripts ?? []) { needs(s.if, area.id); if (s.when === "Uses a skill") say(short(s.skill ?? ""), area.id); }
  for (const r of area.checklist ?? []) say(r.what, area.id);
  return out;
}

/** How long narration takes to read aloud, in seconds. */
export const readingTime = value => Math.round(plain(value).split(/\s+/).filter(Boolean).length / 2.3);
export const minutes = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const fact = (label, ...what) => el(".uses", {}, el("span.label", {}, label), ...(what.length ? what : [el("span.note", {}, "None yet")]));
const chip = (d, id, ...more) => el("span.chip", {}, link(d, id), ...more);
/** Draw it now, and again as somebody types. */
const live = (d, area, draw) => { const box = el(".facts", {}); d.live(() => box.replaceChildren(...draw(cardOf(d.state, area.id)))); return box; };

export const FACTS = {
  monsters: (d, area) => live(d, area, a => { const [from, to] = rosterXp(d.state, a); return [fact("Experience in all", el("b", {}, from === to ? String(from) : `${from} to ${to}`))]; }),
  checklist: (d, area) => live(d, area, a => {
    const here = attributes(d.state, a), others = areasOf(d.state).filter(o => o.id !== a.id && !o.archived).map(o => attributes(d.state, o)), own = a.checklist ?? [], endings = within(d.state, a, "ending");
    const row = what => {
      const from = [...here.get(what) ?? []], n = others.filter(o => o.has(what)).length, mine = own.filter(r => r.what === what);
      return el("tr" + (from.length ? "" : ".idle"), {}, el("td", {}, what), el("td", {}, ...from.filter(id => id !== a.id).map(id => chip(d, id)), ...mine.map(r => el("span.note", {}, [r.challenge, r.reward].filter(Boolean).join(" \u2192 ") || "Listed below")), ...(from.includes(a.id) && !mine.length ? [el("span.note", {}, "Scripting")] : [])), el("td", {}, String(n || "")));
    };
    return [el("table.coverage", {}, ...ATTRIBUTES.flatMap(([title, all]) => [el("tr", {}, el("th", {}, title), el("th", {}, "Used here by"), el("th", {}, "Other areas")), ...all.map(row)])), fact("Endings", ...endings.map(e => chip(d, e.id)))];
  })
};
