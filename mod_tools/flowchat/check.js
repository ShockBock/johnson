// Finds mistakes in a dialogue
import { GENDERS, capital, moodFits, requirements } from "./fallout.js";
import { exits, npcLine, playsDumb, readingOrder, seenBy, targets } from "./script.js";

function reach(start, after) {
  const seen = new Set(), todo = [...start];
  while (todo.length) {
    const id = todo.pop();
    if (!seen.has(id)) { seen.add(id); todo.push(...after.get(id) ?? []); }
  }
  return seen;
}
/** Is some response on offer whatever the context? Mood limits may cover for each other. */
function alwaysOne(choices) {
  const free = choices.filter(c => !requirements(c).length), limits = free.flatMap(c => [c.mood_min, c.mood_below]).filter(v => v != null);
  return (limits.length ? limits : [0]).every(v => [v - 1, v].every(m => free.some(c => moodFits(c, m))));
}

/** [[id of a node, index of a response or null, text]] in reading order. */
export function problems(d) {
  if (!d.nodes.length) return [[null, null, "No nodes"]];
  const after = new Map(d.nodes.map(n => [n.id, targets(n)])), before = new Map(), out = [];
  for (const [id, to] of after) for (const t of to) before.set(t, [...before.get(t) ?? [], id]);
  const reachable = reach([d.start], after);
  // A character is dumb or not for the whole dialogue, and sees only their own responses. The same goes for male and female players, except that untagged responses are for both
  const route = (dumb, gender) => reach([d.start], new Map(d.nodes.map(n => [n.id, seenBy(d, n, dumb).filter(c => !c.gender || c.gender === gender).flatMap(c => targets({ choices: [c] }))])));
  const both = dumb => new Map(GENDERS.map(g => [g, route(dumb, g)])), startDumb = playsDumb(d), normal = both(false), dumb = startDumb ? both(true) : new Map(GENDERS.map(g => [g, new Set()]));
  const on = (routes, id) => GENDERS.some(g => routes.get(g).has(id));
  const ways = new Map(d.nodes.map(n => [n.id, n.choices.flatMap(exits)]));
  const ends = d.nodes.filter(n => !n.choices.length && n.id !== d.start || ways.get(n.id).some(([, , end]) => end)).map(n => n.id);
  const unlinked = d.nodes.filter(n => ways.get(n.id).some(([, target, end]) => !target && !end)).map(n => n.id);
  const finishes = reach([...ends, ...unlinked], before);   // branches still being written are reported once, as unlinked, not as endless too
  if (!ends.length) out.push([null, null, "Nothing ends this dialogue"]);
  for (const n of readingOrder(d)) {
    const { id, choices } = n, isStart = id === d.start, word = isStart ? "situation" : "response", say = (text, i = null) => out.push([id, i, text]);
    if (!reachable.has(id)) say("Cannot be reached from START"); else if (!on(normal, id) && !on(dumb, id)) say("Only reached by mixing responses for different players");
    for (const g of GENDERS) if ((normal.get(g).has(id) || dumb.get(g).has(id)) && choices.length && !choices.some(c => !c.gender || c.gender === g)) say(`No ${word} for a ${g} player`);
    if (choices.length && on(normal, id) && choices.every(c => c.dumb)) say(`Only DUMB ${word}s, on a normal route`);
    if (choices.length && !isStart && on(dumb, id) && !choices.some(c => c.dumb)) say("No DUMB response, on a dumb route");
    if (!finishes.has(id)) say("No route to an ending");
    if (!isStart) for (const g of n.by_gender ? GENDERS : [""]) if (!npcLine(n, g).trim()) say(`NPC line${g && ` for a ${g} player`} is empty`);
    if (!choices.length) say(isStart ? "No situations" : "No responses, so the dialogue stops here"); else if (!alwaysOne(choices)) say(`Every ${word} depends on context`);
    choices.forEach((c, i) => {
      const name = `${capital(word)} ${i + 1}`;
      for (const [side, target, end] of exits(c)) if (!end && !target) say(`${name}${c.check ? side ? " failure" : " success" : ""} is not linked`, i);
      if (c.mood_min != null && c.mood_below != null && c.mood_min >= c.mood_below) say(name + ": no mood fits", i);
      if (!c.text.trim()) say(name + " is empty", i);
    });
  }
  return out;
}

const LONG = 80;   // characters: about two lines of text over an NPC's head
/** [[id of a float set, "strings" or "conditions", index, text]] */
export function floatProblems(d) {
  const out = [], contexts = new Map(), same = s => s.toLowerCase().split(/\s+/).filter(Boolean).join(" ");
  for (const f of d.floats) {
    const seen = new Map();
    f.strings.forEach((s, i) => {
      if (!s.trim()) return;
      const long = [...s.trim()].length;
      if (seen.has(same(s))) out.push([f.id, "strings", i, `String ${i + 1} repeats string ${seen.get(same(s)) + 1}`]); else seen.set(same(s), i);
      if (long > LONG) out.push([f.id, "strings", i, `String ${i + 1} is long: ${long} characters`]);
    });
    if (!seen.size) out.push([f.id, "strings", 0, "No float strings"]);
    const context = JSON.stringify([...new Set(f.conditions.filter(c => c.trim()).map(same))].sort());
    if (context === "[]") out.push([f.id, "conditions", 0, "No context"]);
    else if (contexts.has(context)) out.push([f.id, "conditions", 0, "Same context as " + contexts.get(context)]);
    else contexts.set(context, f.title || "(untitled)");
  }
  return out;
}
