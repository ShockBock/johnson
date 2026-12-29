import test from "node:test";
import assert from "node:assert/strict";
import { toBlocks, toValue, plain, look, mark, shape, clear, insert, setLink, linkAt, safeLink } from "../mod_tools/campaign_designer/rich.js";
import { newCampaign, add, search, read, write } from "../mod_tools/campaign_designer/campaign.js";

const at = (b, at) => ({ b, at }), text = "One two\n\nThree", all = [at(0, 0), at(2, 5)];

test("rich text: plain text stays a plain string", () => {
  assert.equal(toValue(toBlocks(text)), text);
  assert.equal(toValue(toBlocks("\n")), undefined);
  assert.equal(toValue(mark(mark(toBlocks(text), ...all, "b"), ...all, "b")), text);
});

test("rich text: marks cover just what is chosen, and turn off when all of it has them", () => {
  const b = mark(toBlocks(text), at(0, 4), at(2, 2), "b");
  assert.deepEqual(toValue(b), [{ runs: [{ t: "One " }, { t: "two", b: true }] }, { runs: [] }, { runs: [{ t: "Th", b: true }, { t: "ree" }] }]);
  assert.equal(plain(toValue(b)), text);
  assert.equal(look(b, at(0, 4), at(0, 7)).b, true); assert.equal(look(b, at(0, 3), at(0, 7)).b, false);
  assert.equal(look(b, at(0, 5), at(0, 5)).b, true); assert.equal(look(b, at(0, 4), at(0, 4)).b, false);
  assert.deepEqual(mark(b, ...all, "b")[0].runs, [{ t: "One two", b: true }]);
});

test("rich text: headers, lists and clearing", () => {
  const h = shape(toBlocks(text), at(0, 1), at(0, 1), "h1"), l = shape(h, ...all, "ul");
  assert.deepEqual(h.map(b => b.as), ["h1", undefined, undefined]); assert.deepEqual(l.map(b => b.as), ["ul", "ul", "ul"]);
  assert.deepEqual(shape(l, ...all, "ul").map(b => b.as), [undefined, undefined, undefined]);
  assert.equal(toValue(clear(setLink(mark(l, ...all, "i"), ...all, "https://a.b"), ...all)), text);
  assert.equal(toValue(clear(mark(h, at(0, 0), at(0, 3), "u"), at(0, 6), at(0, 6))), text, "with nothing chosen, the whole paragraph");
});

test("rich text: links lead to the web or to mail, nowhere else", () => {
  assert.deepEqual(["example.com/a?b=1", "http://x.org", "me@x.org", "localhost:8080/a", " https://a.b/c "].map(safeLink), ["https://example.com/a?b=1", "http://x.org", "mailto:me@x.org", "https://localhost:8080/a", "https://a.b/c"]);
  for (const bad of ["javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "file:///etc/passwd", "a b", "", null, "java\nscript:x"]) assert.equal(safeLink(bad), null, String(bad));
  assert.deepEqual(toBlocks([{ runs: [{ t: "x", to: "javascript:alert(1)", onclick: "y", b: 1 }] }, { as: "script", runs: [null, { t: 5 }] }, 7]), [{ runs: [{ t: "x" }] }, { runs: [] }]);
  const l = setLink(mark(toBlocks("see this page"), at(0, 6), at(0, 8), "b"), at(0, 4), at(0, 8), "https://a.b");
  assert.deepEqual(linkAt(l, at(0, 5)), [at(0, 4), at(0, 8)]); assert.equal(linkAt(l, at(0, 1)), null);
});

test("rich text: pasting", () => {
  const [one, go] = insert(toBlocks("ab"), at(0, 1), at(0, 1), [{ runs: [{ t: "X", b: true }] }]);
  assert.deepEqual([plain(one), go], ["aXb", at(0, 2)]);
  const [two, end] = insert(toBlocks(text), at(0, 3), at(2, 3), toBlocks("1\n2\n34"));
  assert.deepEqual([plain(two), end], ["One1\n2\n34ee", at(2, 2)]);
});

test("rich text: a campaign keeps it, and the search looks through the words", () => {
  let s = newCampaign("x"), id; [s, id] = add(s, "front", { goal: toValue(mark(toBlocks("Water for all"), at(0, 2), at(0, 7), "b")) });
  const { state, lost } = read(JSON.parse(write(s)));
  assert.equal(lost, 0); assert.deepEqual(state, s);
  assert.deepEqual(search(s, "water for").map(c => c.id), [id]); assert.deepEqual(search(s, "true"), []);
});
