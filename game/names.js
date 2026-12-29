// Colonial American names, one to a line in data/names/ (see ATTRIBUTIONS.md)
const read = async file => {
  const url = new URL(`../data/names/${file}.txt`, import.meta.url);
  if (url.protocol === "file:") return lines((await import("node:fs")).readFileSync(url, "utf8"));   // the tests
  const r = await fetch(url);
  if (!r.ok) throw new Error("Can't load " + url);
  return lines(await r.text());
};
const lines = text => text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
const [Female, Male, surnames] = await Promise.all(["female_forenames", "male_forenames", "surnames"].map(read));
export const FORENAMES = { Female, Male }, SURNAMES = surnames;

/** A full name for someone of a sex. taken: forenames and surnames that are in use. */
export function fullName(R, sex, taken = []) {
  const pick = list => { let n; do n = R.pick(list); while (taken.includes(n)); return n; };
  return [pick(FORENAMES[sex]), pick(SURNAMES)];
}
