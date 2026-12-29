import test from "node:test";
import assert from "node:assert/strict";
import { newCampaign, add, change, remove, duplicate, reorder, usesOf, linksOf, nameOf, cardOf, search, read, write, History, GAME } from "../mod_tools/campaign_designer/campaign.js";
import { warnings } from "../mod_tools/campaign_designer/checks.js";
import { passes } from "../mod_tools/campaign_designer/questpage.js";
import { fieldsOf, TYPES, QUEST_SKILLS, AREA_PAGES, CAMPAIGN_PAGES, INFO } from "../mod_tools/campaign_designer/schema.js";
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
  data.cards.push(null, { id: "c1", type: "area" }, { id: "x", type: "area" }, { id: "c90", type: "constructor" }, { id: "c91", type: "quest", area: "c99" });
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

test("campaign: major characters and companions have the hero's journey, and minor ones don't", () => {
  const parts = kind => fieldsOf({ type: "character", kind }).find(f => f.head === "Hero's journey")?.fields.length;
  assert.deepEqual(["major", "companion", "generic"].map(parts), [8, 8, undefined]);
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

test("campaign: skills fit the game's", () => {
  assert.equal(QUEST_SKILLS.length, SKILLS.length - 5);
  const { s, quest } = sample();
  assert.ok(passes(cardOf(s, quest), { skill: "Combat" }) && !passes(cardOf(s, quest), { skill: "Speech" }) && passes(cardOf(s, quest), {}));
  for (const type of Object.keys(TYPES)) assert.ok(fieldsOf({ type }).length);
});

test("campaign: an area has the pages of CLAUDE.md", () => {
  const pages = readFileSync(new URL("../mod_tools/campaign_designer/CLAUDE.md", import.meta.url), "utf8").split("\n").filter(l => l.startsWith("# ")).map(l => l.slice(2).trim());
  assert.deepEqual(AREA_PAGES.map(p => p.title), pages);
});
