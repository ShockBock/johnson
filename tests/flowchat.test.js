import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { STARTERS, parse, writtenContext } from "../mod_tools/flowchat/context.js";
import { SKILLS, SPECIAL, TRAITS, chance, checkText, moodLimits, requirements } from "../mod_tools/flowchat/fallout.js";
import { blankChoice, blankNode, npcLine, playsDumb, read, seenBy, targets, write } from "../mod_tools/flowchat/script.js";
import { floatProblems, problems } from "../mod_tools/flowchat/check.js";
import { baseOf, findDialogue, folderOf, inFolder } from "../mod_tools/flowchat/files.js";
import { Doc, snap, splitStart } from "../mod_tools/flowchat/model.js";
import { clean, letter } from "../mod_tools/flowchat/naming.js";

const file = name => fs.readFileSync(new URL("../mod_tools/flowchat/" + name, import.meta.url), "utf8"), HAROLD = file("dialogues/harold.txt"), OLD = file("tests/old_harold.txt");   // OLD is from before START was a node of its own
const same = doc => assert.deepEqual(read(write(doc.d)), { dialogue: doc.d, warnings: [] });
const texts = doc => problems(doc.d).map(p => p[2]);
/** make({ a: "b END", b: "-" }): a leads to b or ends, b has one unlinked response. The first is START. */
function make(links) {
  const doc = new Doc();
  doc.d.nodes = Object.entries(links).map(([id, to]) => ({ ...blankNode(id), npc: "x", choices: to.split(" ").filter(Boolean).map(t => ({ ...blankChoice(), text: "x", end: t === "END", target: t === "END" || t === "-" ? "" : t })) }));
  doc.d.start = Object.keys(links)[0];
  return doc;
}

test("flowchat: files come out as they went in, to the byte", () => {
  for (const [text, count] of [[HAROLD, 5], [OLD, 4]]) {
    const { dialogue, warnings } = read(text);
    assert.deepEqual([warnings, dialogue.nodes.length], [[], count]);
    assert.equal(write(dialogue), text);
  }
  for (const s of ['"quoted" \\ back', "line\nbreak\ttab", "node x:", "# no", "endnode", "goto: END", "é ☢ 日本\u2028 \x0b", "  spaces  ", ""]) {
    const doc = new Doc();
    doc.d.title = doc.d.nodes[0].npc = doc.d.nodes[0].choices[0].text = s;
    same(doc);
  }
});

test("flowchat: damage is reported, and other files are refused", () => {
  const { dialogue: d, warnings } = read('start: gone\nnode a:\n  what: 1\n  choice: "x"\n  goto: b\nnode a:\nendnode');
  assert.deepEqual([warnings.length, d.start, d.nodes[0].choices[0].target], [4, "a", ""]);
  assert.equal(read('start: a\nnode a:\nchoice: "x"\nmin_skill: Speech\ngender: robot\nendnode').warnings.length, 2);
  for (const text of ["", "Dear diary\nToday: nothing"]) assert.throws(() => read(text));
});

test("flowchat: linking, ending, deleting and undo", () => {
  const doc = new Doc(), b = doc.addNode([400, 0], ["start", 0]);
  assert.deepEqual(doc.links(), [[["start", 0], "node_1"]]);
  doc.link(["node_1", 0], "start");
  assert.equal(doc.links().length, 1, "nothing leads back to START");
  doc.addNode([800, 0], ["node_1", 0]);
  doc.setEnd(["node_1", 0], true);
  assert.equal(doc.links().length, 1);
  doc.undo(); doc.undo();
  doc.delete(["start", b.id]);
  assert.deepEqual([doc.d.nodes.map(n => n.id), doc.d.nodes[0].choices[0].target], [["start"], ""]);
  while (doc.undo());
  assert.equal(doc.dirty, false);
  for (const s of ["a", "ab", "abc"]) { doc.checkpoint("npc"); doc.d.nodes[0].npc = s; }
  doc.undo(); assert.equal(doc.d.nodes[0].npc, "", "quick typing is one step");
  doc.redo(); assert.equal(doc.d.nodes[0].npc, "abc");
  assert.equal(doc.dirty, true);
  doc.wrote("a", doc.text());
  assert.equal(doc.dirty, false);
});

test("flowchat: group node rename follows CLAUDE.md", () => {
  const names = links => {
    const doc = make({ s0: Object.keys(links)[0], ...links });
    doc.makeGroup(Object.keys(links)).title = "Greeting";
    return Object.fromEntries([...doc.namesFromGroups([1])].map(([k, v]) => [k, v.replace("Greeting_", "")]));
  };
  assert.deepEqual(names({ p: "q", q: "END" }), { p: "1", q: "2" });
  assert.deepEqual(names({ p: "q r", q: "END", r: "END" }), { p: "1", q: "2a", r: "2b" });
  assert.deepEqual(names({ p: "q", q: "r s", r: "END", s: "t u", t: "v", u: "END", v: "w", w: "END" }), { p: "1", q: "2", r: "3a", s: "3b", t: "3b_4a", u: "3b_4b", v: "3b_4a_1", w: "3b_4a_2" });
  assert.deepEqual(names({ p: "q r", q: "p r", r: "END p", z: "END" }), { p: "1", q: "2a", r: "2b", z: "3" });
  assert.deepEqual(names({ p: "END q -", q: "END" }), { p: "1", q: "2" });
  assert.equal(letter(25) + letter(26), "zaa");
  assert.equal(clean(" Harold's  intro: part 2 "), "Harolds_intro_part_2");
  const doc = make({ p: "q p", q: "p" });
  doc.makeGroup(["q"]);
  assert.equal(doc.renameProblem(new Map([["p", "q"], ["q", "p"]])), null);
  assert.match(doc.renameProblem(new Map([["p", "q"]])), /already/);
  assert.ok(doc.renameProblem(new Map([["p", "END"]])));
  doc.rename(new Map([["p", "Hi"]]));
  assert.deepEqual([doc.d.start, doc.links().map(l => l[1]).sort(), doc.d.groups[0].nodes], ["Hi", ["Hi", "Hi", "q"], ["q"]]);
});

test("flowchat: groups", () => {
  const doc = make({ s: "a", a: "b", b: "c", c: "END" });
  doc.makeGroup(["s", "a", "b"]);
  assert.deepEqual(doc.group(1).nodes, ["a", "b"], "START stays out");
  doc.setGroup(1, { title: 'A "b"', collapsed: true, color: "#12ab9f", notes: "Act 1" });
  same(doc);
  assert.deepEqual([...doc.hidden()], ["a", "b"]);
  assert.equal(read(write(doc.d).replace("#12ab9f", "red")).warnings.length, 1);
  assert.deepEqual(read(write(doc.d).replace("member: b", "member: gone")).dialogue.groups[0].nodes, ["a"]);
  const { id } = doc.makeGroup(["c"]);
  doc.putInGroup("c", 1);
  assert.deepEqual([doc.group(1).nodes, doc.group(id)], [["a", "b", "c"], null], "empty groups disappear");
  doc.delete(["a"], [1]);
  assert.deepEqual([doc.d.groups, doc.d.nodes.length], [[], 3]);
  doc.undo();
  assert.deepEqual([doc.group(1).nodes.length, doc.d.nodes.length], [3, 4]);
});

test("flowchat: arranged nodes sit on the grid, never overlap, and groups stay apart", () => {
  assert.deepEqual(snap(-291, 9.9), [-300, 0]);
  const doc = make({ a: "b x", b: "c", c: "END", x: "y", y: "c", z: "END" });
  doc.makeGroup(["b", "c"]);
  doc.arrange(() => [260, 200]);
  const at = id => doc.node(id).pos, inside = ["b", "c"].map(at), [x0, y0] = [0, 1].map(k => Math.min(...inside.map(p => p[k])) - 20 - 30 * k), [x1, y1] = [0, 1].map(k => Math.max(...inside.map(p => p[k])) + [280, 220][k]);
  for (const id of "axyz") { const [x, y] = at(id); assert.ok(x + 260 <= x0 || x >= x1 || y + 200 <= y0 || y >= y1, id); }
  const all = doc.d.nodes.map(n => n.pos);
  all.forEach((a, i) => { assert.ok(a.every(v => v % 20 === 0)); for (const b of all.slice(i + 1)) assert.ok(Math.abs(a[0] - b[0]) >= 260 || Math.abs(a[1] - b[1]) >= 200); });
});

test("flowchat: DUMB is passed on to new nodes, and kept apart from the rest", () => {
  const doc = make({ s: "END -" });
  doc.setDumb(["s", 1], true);
  const n = doc.addNode([0, 0], ["s", 1]);
  doc.addChoice(n.id);
  assert.deepEqual(n.choices.map(c => c.dumb), [true, true]);
  same(doc);
  const shared = make({ s: "b -", b: "-" });
  shared.setDumb(["s", 1], true); shared.link(["s", 1], "b"); shared.addChoice("b");
  assert.ok(!shared.node("b").choices.some(c => c.dumb));
  const scan = make({ s: "a b", a: "END", b: "END" });
  scan.setDumb(["s", 1], true);
  assert.deepEqual(problems(scan.d), [["b", null, "No DUMB response, on a dumb route"]]);
  scan.setDumb(["b", 0], true);
  assert.deepEqual(problems(scan.d), []);
  const plain = make({ s: "a", a: "END END" });
  assert.equal(playsDumb(plain.d), false);
  plain.node("a").choices[1].dumb = true;
  assert.ok(playsDumb(plain.d));
  assert.deepEqual(["s", "a"].map(id => seenBy(plain.d, plain.node(id), true).length), [1, 1]);
});

test("flowchat: context, skill checks, mood and fades are saved", () => {
  const doc = make({ s: "a", a: "END END", b: "END" }), a = doc.node("a"), bare = write(doc.d);
  for (const word of ["has_item", "notes:", "open_size", "mood", "fade", "npc_female"]) assert.ok(!bare.includes(word), word);
  Object.assign(a, { size: [300, 200], open_size: [500, 640], notes: 'Set flag 3.\nThen "wait"', mood: 3 });
  Object.assign(a.choices[0], { gender: "female", item: 'Rope, "long"', quantity: 2, skill: "Small Guns", skill_min: 75, special: "Luck", special_min: 7, trait: "Good Natured", tagged: "Speech", condition: "night", dumb: true, mood_min: 0, fade: 90 });
  Object.assign(a.choices[1], { mood_below: -2, fade: 0, end: false, target: "b", check: "Speech", check_mod: -10, fail_target: "b" });
  doc.d.start_mood = -5;
  same(doc);
  assert.match(write(doc.d), /fade_and_back: 1:30\n[^]*skill_check: "Speech", -10\n {8}fade_and_back: 0:00\n/);
  assert.equal(read(write(doc.d).replace("1:30", "1:75")).dialogue.nodes[1].choices[0].fade, null);
  assert.deepEqual([requirements(a.choices[0]), moodLimits(a.choices[1]), checkText(a.choices[1])], [['Rope, "long" ×2', "Small Guns 75+", "Luck 7+", "Good Natured", "Tagged Speech", "night"], ["Mood < -2"], "Speech check -10"]);
  assert.deepEqual([SKILLS.length, TRAITS.length, SPECIAL.length], [18, 16, 7]);
  assert.deepEqual([[40, 0], [40, 10], [40, -10], [5, 20], [150, 10]].map(x => chance(...x)), [40, 30, 50, 0, 100]);
  assert.deepEqual(doc.links().slice(1), [[["a", 1], "b"], [["a", 1, "fail"], "b"]]);
  doc.delete(["b"]);
  assert.equal(doc.looseEnds(), 2);
  assert.ok(texts(doc).includes("Response 2 failure is not linked"));
});

test("flowchat: lines for men and women", () => {
  const doc = make({ s: "a", a: "END" }), a = doc.node("a");
  a.npc = "Sir";
  doc.splitByGender("a", true);
  assert.equal(a.npc_female, "Sir", "something to start from");
  a.npc_female = "Madam";
  assert.deepEqual(["male", "female"].map(g => npcLine(a, g)), ["Sir", "Madam"]);
  same(doc);
  doc.splitByGender("a", false);
  assert.ok(npcLine(a, "female") === "Sir" && !write(doc.d).includes("Madam"));
  doc.splitByGender("a", true);
  assert.equal(a.npc_female, "Madam", "put aside, not lost");
});

test("flowchat: copies are wired to each other", () => {
  const doc = make({ s: "a", a: "b END c", b: "a", c: "END" });
  doc.makeGroup(["a", "b"]);
  Object.assign(doc.node("a").choices[0], { check: "Speech", fail_target: "c" });
  assert.deepEqual(doc.duplicate(["s", "a", "b"]), { nodes: ["node_1", "node_2"], groups: [] });
  assert.deepEqual(doc.node("node_1").choices.map(c => [c.target, c.fail_target]), [["node_2", "c"], ["", ""], ["c", ""]]);
  assert.deepEqual([targets(doc.node("node_2")), doc.d.groups[0].nodes], [["node_1"], ["a", "b", "node_1", "node_2"]]);
  doc.undo();
  const { nodes, groups } = doc.duplicate([], [1]);
  assert.deepEqual([doc.d.groups.map(g => g.nodes), groups], [[["a", "b"], nodes], [2]]);
  same(doc);
  doc.moveChoice(["a", 2], 0);
  assert.deepEqual(doc.links()[1], [["a", 0], "c"], "wires move with their response");
});

test("flowchat: older dialogues get a START", () => {
  const old = read(OLD).dialogue, doc = Doc.load("old", OLD);
  assert.ok(doc.converted && doc.dirty);
  assert.deepEqual([doc.d.nodes.slice(1), doc.d.start, targets(doc.node("start")), problems(doc.d)], [old.nodes, "start", ["node_1"], []]);
  assert.equal(splitStart(read(write(doc.d)).dialogue), false);
  const taken = make({ start: "END" });
  assert.ok(splitStart(taken.d) && taken.d.start === "start_2");
  const empty = read("start: NONE").dialogue;
  assert.ok(splitStart(empty) && empty.start === "start");
});

test("flowchat: Debug finds each kind of problem", () => {
  assert.deepEqual(problems(Doc.load("harold", HAROLD).d), []);
  const has = (links, ...found) => { const all = problems(make(links).d).map(p => JSON.stringify([p[0], p[2]])); for (const f of found) assert.ok(all.includes(JSON.stringify(f)), JSON.stringify(f)); };
  has({ a: "END -" }, ["a", "Situation 2 is not linked"]);
  has({ a: "END", z: "END" }, ["z", "Cannot be reached from START"]);
  has({ a: "END b", b: "c", c: "b" }, ["b", "No route to an ending"], ["c", "No route to an ending"]);
  has({ a: "a" }, [null, "Nothing ends this dialogue"]);
  has({ a: "b", b: "" }, ["b", "No responses, so the dialogue stops here"]);
  const mood = make({ s: "END END" }), [a, b] = mood.node("s").choices;
  a.mood_min = b.mood_below = 10;
  assert.deepEqual(problems(mood.d), [], "one or the other is always there");
  b.mood_below = 9;
  assert.deepEqual(texts(mood), ["Every situation depends on context"]);
  const gender = make({ s: "a b", a: "END", b: "END" }), [m, f] = gender.node("s").choices;
  m.gender = gender.node("a").choices[0].gender = "male"; f.gender = "female";
  assert.deepEqual(problems(gender.d), []);
  gender.node("a").choices[0].gender = "female";
  assert.deepEqual(texts(gender), ["No response for a male player"]);
});

test("flowchat: float speech", () => {
  const doc = make({ a: "END" });
  for (const [title, strings, conditions] of [["A", ["Hi.", "x".repeat(81), "hi. "], ["Idle", "Hit"]], ["B", [" "], []], ["C", ["ok"], ["hit", "idle"]]]) Object.assign(doc.addFloat(), { title, strings, conditions });
  assert.deepEqual(floatProblems(doc.d).map(p => [p[0], p[3]]), [[1, "String 2 is long: 81 characters"], [1, "String 3 repeats string 1"], [2, "No float strings"], [2, "No context"], [3, "Same context as A"]]);
  assert.deepEqual(read(write(doc.d)).dialogue.floats[1].strings, [], "empty lines are not saved");
  const titles = () => doc.d.floats.map(f => f.title).join("");
  doc.sortFloats(["Hit", "hit"]); assert.equal(titles(), "CAB");
  doc.moveFloat(3, 2); assert.equal(titles(), "ABC");
  doc.moveFloatLine(1, 0, 2); doc.replaceFloatLine(1, 0, ["p", "q"]);
  assert.deepEqual(doc.floatSet(1).strings, ["p", "q", "hi. ", "Hi."]);
  doc.deleteFloat(1); doc.undo(); doc.undo(); doc.undo(); doc.undo();
  assert.equal(titles(), "CAB");
});

test("flowchat: universal context", () => {
  assert.deepEqual(parse("# Notes\n\n- Idle\n* Hit\r\nPlayer near\n-\n- Idle\n-5 karma\n"), ["Idle", "Hit", "Player near", "-5 karma"]);
  assert.deepEqual([parse(STARTERS.floats).length, parse(STARTERS.dialogue)], [6, []]);
  const doc = make({ s: "a a", a: "END END END" }), on = [...doc.node("s").choices, ...doc.node("a").choices];
  ["Night", "", " Has met Joe ", "Night", "Has met Joe"].forEach((t, i) => { on[i].condition = t; });
  assert.deepEqual(writtenContext(doc.d), ["Night", "Has met Joe"]);
});

test("flowchat: links to dialogues hold when folders are made", () => {
  assert.deepEqual([folderOf("a/b/c"), baseOf("a/b/c"), folderOf("c"), baseOf("c"), inFolder("", "c"), inFolder("a/b", "c")], ["a/b", "c", "", "c", "c", "a/b/c"]);
  const all = ["harold", "Vault 30/hopkins", "Vault 30/guard", "Hub/Old Town/guard"];
  for (const [link, found] of [["harold", all[0]], ["Vault 30/hopkins", all[1]], ["hopkins", all[1]], ["Hopkins.txt", all[1]], ["Upper/hopkins", all[1]], ["mod_tools/flowchat/dialogues/vault 30/hopkins.txt", all[1]], ["C:\\\\johnson\\\\dialogues\\\\Hub\\\\Old Town\\\\guard.txt", all[3]], ["Vault 30/guard", all[2]], ["guard", null], ["Junktown/guard", null], ["gone", null], ["", null]]) assert.equal(findDialogue(link.replaceAll("\\\\", "\\"), all), found, link);
});
