import test from "node:test";
import assert from "node:assert/strict";
import { newCampaign, add, change, remove, duplicate, reorder, usesOf, linksOf, nameOf, cardOf, search, read, write, ranked, History, GAME } from "../mod_tools/campaign_designer/campaign.js";
import { warnings } from "../mod_tools/campaign_designer/checks.js";
import { passes } from "../mod_tools/campaign_designer/questpage.js";
import { fieldsOf, TYPES, QUEST_SKILLS, AREA_PAGES, CAMPAIGN_PAGES, INFO, ATTRIBUTES, pageFields } from "../mod_tools/campaign_designer/schema.js";
import { attributes, rosterXp, readingTime, minutes } from "../mod_tools/campaign_designer/areapages.js";
import { middle, moved, resized, toCrop, fromCrop } from "../mod_tools/campaign_designer/portrait.js";
import { SKILLS } from "../game/rules.js";
import { readFileSync } from "node:fs";

/** A small campaign: a town with an innkeeper, a tavern, a flag and a quest that ties them together. */
function sample() {
  let s = newCampaign("Test"), town, inn, joe, flag, quest;
  [s, town] = add(s, "area", { name: "Town" });
  [s, inn] = add(s, "location", { name: "Inn", area: town });
  [s, joe] = add(s, "character", { name: "Joe", area: town, day: inn });
  [s, flag] = add(s, "flag", { name: "Rats gone" });
  [s, quest] = add(s, "quest", { name: "Rats", area: town, initiator: joe, location: inn, xp: 100, ways: [{ name: "Shoot", skills: ["Combat"], flags: [{ flag, stage: 2 }], items: [{ item: GAME + "Stimpak", count: 2 }] }] });
  return { s, town, inn, joe, flag, quest };
}
const again = s => read(JSON.parse(write(s)));

test("campaign: a file holds all of it", () => {
  const { s } = sample(), { state, lost } = again(s);
  assert.equal(lost, 0);
  assert.deepEqual(state, s);
});

test("campaign: damaged files lose only what is damaged", () => {
  const { s, quest, town } = sample(), data = JSON.parse(write(s));
  data.cards.push(null, { id: town, type: "area" }, { id: "x", type: "area" }, { id: "c90", type: "constructor" }, { id: "c91", type: "quest", area: "c99" });
  Object.assign(data.cards.find(c => c.id === quest), { ways: "none", xp: "many", initiator: "c77", flags: [3, { flag: 5, stage: 1 }] });
  const { state, lost } = read(data), q = cardOf(state, quest);
  assert.equal(lost, 5);
  assert.ok(!("ways" in q) && !("xp" in q) && !("initiator" in q));
  assert.deepEqual(q.flags, [{ stage: 1 }]);
  assert.equal(q.area, town);
  warnings(state);
  for (const bad of [null, {}, [], { format: "johnson-map", cards: [] }, { format: "johnson-campaign" }, { format: "johnson-campaign", version: 99, cards: [] }]) assert.throws(() => read(bad));
});

test("campaign: links are found wherever they are", () => {
  const { s, joe, inn, flag, quest } = sample();
  assert.deepEqual(usesOf(s, inn).map(u => u.from.name).sort(), ["Joe", "Rats"]);
  assert.deepEqual(usesOf(s, joe).map(u => [u.from.id, u.role]), [[quest, "starts"]]);
  assert.deepEqual(usesOf(s, flag).map(u => u.role), ["sets"]);
  assert.equal(nameOf(s, GAME + "Stimpak"), "Stimpak");
  assert.equal(nameOf(s, GAME + "No such thing"), null);
});

test("campaign: a new name shows everywhere, and what is deleted leaves no links", () => {
  const { s, joe, inn, town, quest } = sample();
  assert.equal(nameOf(change(s, joe, ["name"], "Jo"), cardOf(s, quest).initiator), "Jo");
  const t = remove(s, inn);
  assert.ok(!("location" in cardOf(t, quest)) && !("day" in cardOf(t, joe)));
  assert.equal(cardOf(s, quest).location, inn, "the campaign before it is as it was");
  assert.deepEqual(remove(s, town).cards.map(c => c.type), ["flag"], "an area takes all that is in it along");
});

test("campaign: a copy of an area has its own cards, linked to each other", () => {
  const { s, town, flag } = sample(), [t, copy] = duplicate(s, town), q = t.cards.find(c => c.area === copy && c.type === "quest");
  assert.equal(t.cards.length, s.cards.length + 4);
  assert.equal(new Set(t.cards.map(c => c.id)).size, t.cards.length);
  assert.equal(cardOf(t, q.initiator).area, copy);
  assert.equal(q.ways[0].flags[0].flag, flag, "what belongs to no area is shared");
  q.ways[0].skills.push("Speech");
  assert.deepEqual(cardOf(t, s.cards.find(c => c.type === "quest").id).ways[0].skills, ["Combat"]);
  assert.equal(again(t).lost, 0);
});

test("campaign: order and search", () => {
  const { s, joe, inn, quest } = sample();
  assert.deepEqual(reorder(s, quest, inn).cards.map(c => c.name), ["Town", "Rats", "Inn", "Joe", "Rats gone"]);
  assert.deepEqual(reorder(s, inn).cards.at(-1).id, inn);
  assert.equal(reorder(s, inn, inn), s);
  assert.deepEqual(search(s, "rat").map(c => c.name), ["Rats gone", "Rats"]);
  assert.deepEqual(search(change(s, joe, ["about"], "Hates rats."), "RAT").map(c => c.name), ["Rats gone", "Rats", "Joe"]);
});

test("campaign: undo and redo, with typing as one step", () => {
  const { s, joe } = sample(), h = new History(s), type = (text, now) => h.set(change(h.state, joe, ["name"], text), "name", now);
  type("A", 0); type("Ab", 100); type("Abc", 200);
  assert.equal(h.back.length, 1);
  type("Abcd", 5000);
  assert.ok(h.undo()); assert.equal(cardOf(h.state, joe).name, "Abc");
  assert.ok(h.undo()); assert.equal(h.state, s);
  assert.ok(!h.undo());
  assert.ok(h.redo()); assert.equal(cardOf(h.state, joe).name, "Abc");
  type("X", 5100);
  assert.ok(!h.redo());
});

test("campaign: warnings", () => {
  let { s, joe, inn, town, flag, quest } = sample();
  const of = id => warnings(s).get(id) ?? [];
  assert.deepEqual(of(quest), []);
  assert.deepEqual(of(flag), ["Set, but never checked."]);
  let second; [s, second] = add(s, "quest", { area: town, importance: "Critical", ways: [{}], before: [{ what: "Quest", quest, ends: "Done" }, { what: "Flag", flag, stage: 9 }, { what: "Karma" }] });
  assert.deepEqual(of(flag), []);
  assert.deepEqual(of(second), ["Nobody starts it.", "No reward.", "Critical, with only one way through.", "A condition isn't filled in.", "No stage picked for Rats gone."]);
  s = change(s, quest, ["before"], [{ what: "Quest", quest: second }]);
  assert.ok(of(quest).some(w => w.includes("circle")) && of(second).some(w => w.includes("circle")));
  s = change(s, inn, ["inside"], inn);
  assert.deepEqual(of(inn), ["It is inside of itself."]);
});

test("campaign: a condition that was changed to something else no longer counts as a link", () => {
  let { s, quest, town } = sample(), id;
  [s, id] = add(s, "quest", { area: town, before: [{ what: "Level", quest, amount: 3 }] });
  assert.deepEqual(linksOf(cardOf(s, id)), []);
});

test("campaign: merchant and floating quests are only described, and get no warnings", () => {
  let { s, town } = sample();
  for (const kind of ["merchant", "floating"]) { let id; [s, id] = add(s, "quest", { area: town, kind }); assert.deepEqual(fieldsOf(cardOf(s, id)).map(f => f.key), ["about"]); assert.ok(!warnings(s).has(id)); }
});

test("campaign: the status that cards once had is dropped, and the search only finds what can be seen", () => {
  const { s, joe } = sample(), old = JSON.parse(write(s));
  for (const c of old.cards) Object.assign(c, { status: "Idea", journal: { done: { any: "zebra" } } });
  const { state } = read(old);
  assert.ok(state.cards.every(c => !("status" in c)) && !("status" in cardOf(s, joe)));
  assert.deepEqual([search(state, "zebra"), search(state, "idea")], [[], []]);
  assert.deepEqual(search(state, "stimpak").map(c => c.name), ["Rats"]);
});

test("campaign: significant characters and companions have the hero's journey, and generic ones don't", () => {
  const parts = kind => fieldsOf({ type: "character", kind }).find(f => f.head === "Hero's journey")?.fields.length;
  assert.deepEqual(["major", "companion", "generic"].map(parts), [8, 8, undefined]);
});

test("campaign: significant characters are listed by how much they matter, then the rest, each in their own order", () => {
  let { s, town } = sample(); const who = [["a", "generic"], ["b", "major", "Minor"], ["c", "major", "Moderate"], ["d", "major"], ["e", "major", "Minor"], ["f", "major", "Major"], ["g", "companion"]];
  s = { ...s, cards: s.cards.filter(c => c.type !== "character") };
  for (const [name, kind, significance] of who) [s] = add(s, "character", { name, kind, area: town, ...(significance ? { significance } : {}) });
  const all = again(s).state.cards.filter(c => c.type === "character");
  assert.deepEqual(ranked(all).map(([, group]) => group.map(c => c.name).join("")), ["df", "c", "be", "ag"]);
  assert.deepEqual(ranked([]), []);
});

test("campaign: what was taken out of the designer is dropped, but not what was written for a sound", () => {
  let { s, town, inn } = sample();
  s = change(change(change(s, town, ["gear"], [{}]), town, ["crafts"], [{}]), inn, ["mood"], ["Eerie"]); s = change(s, inn, ["purpose"], ["Shop"]);
  const n = s.cards.length; let empty, crowd, friend;
  [s, empty] = add(s, "sound", { area: town, kind: "walla" }); [s, crowd] = add(s, "sound", { area: town, kind: "walla", about: "Low murmur" }); [s, friend] = add(s, "character", { area: town, kind: "companion", gear: [{ count: 1 }] });
  const { state, lost } = read(JSON.parse(write(s)));
  assert.deepEqual([lost, state.cards.length, cardOf(state, empty), cardOf(state, crowd).kind, cardOf(state, crowd).about], [0, n + 2, undefined, "sfx", "Low murmur"]);
  assert.ok(["gear", "crafts"].every(k => !(k in cardOf(state, town))) && ["mood", "purpose"].every(k => !(k in cardOf(state, inn))));
  assert.deepEqual(cardOf(state, friend).gear, [{ count: 1 }]);
});

test("campaign: a front has a goal and three grim portents, and there are no acts", () => {
  const f = fieldsOf({ type: "front" });
  assert.deepEqual([f.some(x => x.key === "goal"), f.find(x => x.head === "Grim portents").fields.length], [true, 3]);
  assert.equal(CAMPAIGN_PAGES[1].type, "front");
  assert.ok(![...INFO, ...fieldsOf({ type: "area" })].some(x => x.key === "act" || x.key === "acts"));
  let s = newCampaign("x"), a, b; [s, a] = add(s, "front", { name: "First", portent3: "Sirens" }); [s, b] = add(s, "front", { name: "Second" });
  assert.deepEqual(again(reorder(s, b, a)).state.cards.map(c => c.name), ["Second", "First"]);
  assert.deepEqual(search(s, "siren").map(c => c.id), [a]);
});

test("campaign: areas on the world map keep their place, and nothing but a place and a picture's name gets through", () => {
  const { s, town } = sample(), map = "0123456789abcdef".repeat(2) + ".png", put = (at, m = map) => read(JSON.parse(write(change(change(s, town, ["at"], at), null, ["map"], m)))).state;
  assert.deepEqual([cardOf(put({ x: 0.25, y: 1 }), town).at, put(null).info.map], [{ x: 0.25, y: 1 }, map]);
  const size = size => cardOf(put({ x: 0, y: 0, size }), town).at.size;
  assert.deepEqual(["small", "medium", "large", "huge", 5].map(size), ["small", "medium", undefined, undefined, undefined]);
  for (const bad of [{ x: 2, y: 0 }, { x: "0", y: 0 }, { x: 0 }, [0, 0], "x", null]) assert.ok(!("at" in cardOf(put(bad), town)), JSON.stringify(bad));
  for (const bad of ["../x.png", "http://example.com/x.png", "x.svg", 5]) assert.ok(!("map" in put(null, bad).info), String(bad));
  const placed = put({ x: 0.5, y: 0.5 }), [t, copy] = duplicate(placed, town);
  assert.ok(cardOf(t, town).at && !("at" in cardOf(t, copy)), "a copy isn't put on top of it");
});

test("campaign: skills fit the game's", () => {
  assert.equal(QUEST_SKILLS.length, SKILLS.length - 5);
  const { s, quest } = sample();
  assert.ok(passes(cardOf(s, quest), { skill: "Combat" }) && !passes(cardOf(s, quest), { skill: "Speech" }) && passes(cardOf(s, quest), {}));
  for (const type of Object.keys(TYPES)) assert.ok(fieldsOf({ type }).length);
});

test("campaign: every page is made, and no two pages of an area share a field", () => {
  for (const p of [...AREA_PAGES, ...CAMPAIGN_PAGES]) assert.ok(p.form || TYPES[p.type], p.title);
  const keys = fields => fields.flatMap(f => f.head ? keys(f.fields) : [f.key]), all = AREA_PAGES.filter(p => p.form === "area").flatMap(p => keys(pageFields(p.key, { type: "area" })));
  assert.equal(new Set(all).size, all.length); assert.deepEqual(new Set(all), new Set(keys(fieldsOf({ type: "area" }))));
  for (const k of ["id", "type", "name", "area", "kind", "at", "color", "archived"]) assert.ok(!all.includes(k), k);
});

test("campaign: warnings about scripts, endings and pins", () => {
  let { s, town, flag, inn } = sample(), first, second, map; const of = id => warnings(s).get(id) ?? [];
  s = change(s, town, ["scripts"], [{ when: "Enters", if: [{ what: "Quest" }], then: [{ what: "Set flag", flag, stage: 99 }] }, { when: "Dies" }]);
  assert.equal(of(town).filter(w => w.startsWith("Scripting: ")).length, 3);
  assert.ok(usesOf(s, flag).some(u => u.from.id === town && u.role === "sets"));
  [s, first] = add(s, "ending", { area: town }); [s, second] = add(s, "ending", { area: town, when: [{ what: "Karma", than: "At least", amount: 5 }] });
  assert.deepEqual([of(first), of(second)], [["No condition."], ["No ending for when nothing else fits."]]);
  s = change(s, first, ["otherwise"], true); assert.deepEqual(of(first), []); assert.match(of(second)[0], /^Never shown/);
  assert.ok(!of(inn).some(w => /pin/.test(w)));
  [s, map] = add(s, "map", { area: town, pins: [{ x: 0.1, y: 0.2 }] }); assert.deepEqual(of(map), ["A pin has no location."]);
  let other; [s, other] = add(s, "location", { area: town, name: "Well" }); s = change(s, map, ["pins"], [{ x: 0.1, y: 0.2, location: other }]);
  assert.ok(of(inn).some(w => /pin/.test(w)) && !of(other).some(w => /pin/.test(w)));
  s = remove(s, other); assert.deepEqual(cardOf(s, map).pins, [{ x: 0.1, y: 0.2 }], "the pin stays, without its location");
});

test("campaign: what the pages of an area work out", () => {
  let { s, town, quest } = sample(), rat; [s, rat] = add(s, "creature", { xp: 25 });
  s = change(s, town, ["roster"], [{ creature: rat, from: 2, to: 4 }, { creature: rat, from: 3, xp: 10 }, { creature: rat }]);
  assert.deepEqual(rosterXp(s, cardOf(s, town)), [105, 155]);
  s = change(s, town, ["checklist"], [{ what: "Ghoul" }]); s = change(s, town, ["scripts"], [{ if: [{ what: "Skill", skill: "Big Guns" }, { what: "Stat", stat: "Luck" }] }]);
  const found = attributes(s, cardOf(s, town)), names = ATTRIBUTES.flatMap(([, all]) => all);
  assert.ok(["Ghoul", "Luck", "Combat"].every(a => found.has(a)) && [...found.keys()].every(a => names.includes(a)));
  assert.ok([...found.values()].some(ids => ids.has(quest)));
  assert.deepEqual([minutes(readingTime("word ".repeat(161))), readingTime(undefined)], ["1:10", 0]);
  const bad = change(change(s, town, ["pipboyImage"], "../x.png"), town, ["roster"], "x"), back = cardOf(read(JSON.parse(write(bad))).state, town);
  assert.ok(!("pipboyImage" in back) && !("roster" in back));
});

test("campaign: an area has the pages of CLAUDE.md", () => {
  const pages = readFileSync(new URL("../mod_tools/campaign_designer/CLAUDE.md", import.meta.url), "utf8").split("\n").filter(l => l.startsWith("# ")).map(l => l.slice(2).trim());
  assert.deepEqual(AREA_PAGES.map(p => p.title), pages);
});

test("campaign: a species is human, or a creature that can be an NPC", () => {
  let { s, town } = sample(), ghoul, rat, joe; [s, ghoul] = add(s, "creature", { name: "Ghoul", npc: true }); [s, rat] = add(s, "creature", { name: "Rat" }); [s, joe] = add(s, "character", { kind: "generic", area: town, species: ghoul });
  const field = fieldsOf(cardOf(s, joe)).find(f => f.key === "species"), offered = () => field.options(cardOf(s, joe), { creatures: () => s.cards.filter(c => c.type === "creature") });
  assert.deepEqual(offered(), ["Human", [ghoul, "Ghoul"]]);
  assert.deepEqual(usesOf(s, ghoul).map(u => [u.from.id, u.label]), [[joe, "Species"]]);
  assert.equal(cardOf(read(JSON.parse(write(s))).state, joe).species, ghoul);
  assert.equal(cardOf(change(s, joe, ["species"], "Human"), joe).species, "Human");
  assert.equal(cardOf(remove(s, ghoul), joe).species, undefined, "it goes with the creature");
  s = change(s, ghoul, ["npc"], undefined);
  assert.deepEqual(offered(), ["Human", [ghoul, "Ghoul (can't be NPC)"]]);
  s = change(s, joe, ["species"], "Human");
  assert.deepEqual([offered(), linksOf(cardOf(s, joe)).length], [["Human"], 0]);
  assert.ok(rat);
});

test("campaign: portraits are square, and stay on their image", () => {
  const [W, H] = [400, 200], start = middle(W, H);
  assert.deepEqual([start, toCrop(start, W, H)], [{ x: 100, y: 0, side: 200 }, { x: 0.25, y: 0, w: 0.5, h: 1 }]);
  assert.deepEqual(moved({ side: 100 }, 350, -20, W, H), { x: 300, y: 0, side: 100 });
  const s = { x: 100, y: 50, side: 100 };
  assert.deepEqual([resized(s, true, true, 230, 120, W, H), resized(s, true, true, 900, 900, W, H), resized(s, false, false, 80, 90, W, H), resized(s, false, false, -900, 0, W, H), resized(s, true, false, 100, 150, W, H)],
    [{ x: 100, y: 50, side: 130 }, { x: 100, y: 50, side: 150 }, { x: 80, y: 30, side: 120 }, { x: 50, y: 0, side: 150 }, { x: 100, y: 140, side: 10 }]);
  for (const w of [[400, 200], [333, 777], [3, 5]]) { const a = resized(middle(...w), true, true, w[0] / 2, w[1] / 2, ...w), b = fromCrop(toCrop(a, ...w), ...w); for (const k in a) assert.ok(Math.abs(a[k] - b[k]) < 0.02, k); }
  let { s: c, town } = sample(), joe; const portrait = { image: "0123456789abcdef0123456789abcdef.png", x: 0.1, y: 0, w: 0.5, h: 1 }; [c, joe] = add(c, "character", { kind: "major", area: town, portrait });
  const back = v => cardOf(read(JSON.parse(write(change(c, joe, ["portrait"], v)))).state, joe).portrait;
  assert.deepEqual(back(portrait), portrait);
  for (const bad of ["x", { ...portrait, image: "../x.png" }, { ...portrait, w: 0 }, { ...portrait, x: 2 }, { ...portrait, h: null }]) assert.equal(back(bad), undefined);
});

test("campaign: companions have no conditions for joining any more", () => {
  let { s, town } = sample(), id; [s, id] = add(s, "character", { kind: "companion", area: town, join: [{ what: "Level", amount: 3 }] });
  assert.ok(!("join" in cardOf(read(JSON.parse(write(s))).state, id)));
});
