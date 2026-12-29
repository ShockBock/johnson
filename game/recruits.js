import { Sheet, SKILLS, SKILL, STATS, MAX_TAGS, MAX_TRAITS } from "./rules.js";
import { fullName } from "./names.js";

export const LETTERS = ["A", "B", "C", "D", "E", "F"];

const [ST, PE, EN, CH, IN, AG, LK] = STATS.map((_, i) => i);
const TOTAL = 40, LEAST = 3;                                   // stats add up to what a player gets, and none is lower than this
const PLAIN = [0.8, 1.0, 1.1, 0.35, 0.8, 1.1, 0.5];             // what each stat is worth to anyone
const ALSO = {                                                 // stats that help with a skill besides those it is worked out from
  "Small Guns": [PE], "Big Guns": [ST, ST, EN], "Energy Weapons": [PE, PE], Unarmed: [EN], "Melee Weapons": [ST, EN], Throwing: [ST, PE], Outdoorsman: [PE]
};
const COMBAT = ["Small Guns", "Big Guns", "Energy Weapons", "Unarmed", "Melee Weapons", "Throwing"], KIND = ["First Aid", "Doctor", "Speech", "Barter"];
// Which skills a trait suits, and which spoil it. The other traits only ever harm, or suit nobody in particular
const SUITS = {
  "One Hander": [["Small Guns"], ["Big Guns"]],
  Finesse: [["Small Guns", "Energy Weapons", "Throwing", "Gambling"], []],
  "Fast Shot": [["Small Guns", "Big Guns", "Energy Weapons"], []],
  Bruiser: [["Unarmed", "Melee Weapons", "Big Guns"], ["Sneak", "Steal"]],
  "Heavy Handed": [["Unarmed", "Melee Weapons"], ["Small Guns", "Energy Weapons"]],
  "Small Frame": [["Sneak", "Steal", "Lockpick", "Traps", "Small Guns"], ["Big Guns"]],
  "Good Natured": [KIND, COMBAT],
  Skilled: [["Science", "Repair", "Traps", "Lockpick", "Doctor"], []],
  "Fast Metabolism": [["Outdoorsman", "Unarmed", "Melee Weapons"], []],
  "Sex Appeal": [["Speech", "Barter"], []]
};
const CLASH = [["Finesse", "Fast Shot"], ["Bruiser", "Small Frame"], ["Finesse", "Heavy Handed"]];

/** A ready-made character: tag skills by chance, and stats, traits and skill points that go with them. */
export function recruit(R, taken = []) {
  const tags = []; while (tags.length < MAX_TAGS) { const i = R.int(0, SKILLS.length - 1); if (!tags.includes(i)) tags.push(i); }
  const names = tags.map(i => SKILLS[i].name), sex = R.pick(["Female", "Male"]), [forename, surname] = fullName(R, sex, taken);

  const traits = [], wanted = Object.entries(SUITS).filter(([, [good, bad]]) => names.some(n => good.includes(n)) && !names.some(n => bad.includes(n))).map(([t]) => t);
  for (let n = R.int(1, MAX_TRAITS); n > 0; n--) {
    const left = wanted.filter(t => !traits.includes(t) && !CLASH.some(c => c.includes(t) && c.some(o => traits.includes(o))));
    if (left.length) traits.push(R.pick(left));
  }

  // Points go one by one to the stat that is worth most for how high it is already
  const worth = [...PLAIN];
  for (const i of tags) {
    const { name, mult, stats } = SKILLS[i];
    for (const s of stats) worth[s] += 0.4 + mult * 0.35 / stats.length;
    for (const s of ALSO[name] ?? []) worth[s] += 0.4;
  }
  const sheet = new Sheet({ name: forename + " " + surname, forename, sex, age: R.int(18, 35), base: STATS.map(() => LEAST), points: TOTAL - LEAST * STATS.length, tags, traits });
  const value = i => worth[i] / sheet.stat(i) ** 1.4;
  while (sheet.points > 0) sheet.raise(STATS.map((_, i) => i).filter(i => sheet.canRaise(i)).reduce((a, b) => value(b) > value(a) ? b : a));

  // As many skill points as a level brings. A point counts double on a tagged skill. Everyone gets a pistol, so whoever has no way to fight learns to shoot a little
  let points = 5 + 2 * sheet.stat(IN) + (sheet.has("Skilled") ? 5 : 0);
  const give = (i, n) => { sheet.extra[i] = (sheet.extra[i] ?? 0) + n * (sheet.tags.has(i) ? 2 : 1); points -= n; };
  if (!names.some(n => COMBAT.includes(n))) give(SKILL["Small Guns"], Math.floor(points / 3));
  while (points > 0) give(tags.reduce((a, b) => sheet.skill(b) < sheet.skill(a) ? b : a), 1);
  return sheet;
}

/** Six of them, no two with a name in common. */
export function recruits(R) {
  const taken = [], out = [];
  for (const letter of LETTERS) { const sheet = recruit(R, taken); taken.push(...sheet.name.split(" ")); out.push({ letter, sheet }); }
  return out;
}
