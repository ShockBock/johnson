import { Sheet, SKILL } from "./rules.js";
import { weapon } from "./weapons.js";
import { Bag } from "./bag.js";
import { item } from "./items.js";

const TARGET = { skin: [0.66, 0.7, 0.74], joint: [0.24, 0.25, 0.27], pad: [0.93, 0.93, 0.92] };
const JUMPSUIT = { ...TARGET, skin: [0.16, 0.3, 0.6], pad: [0.93, 0.76, 0.2] }, SECURITY = { ...JUMPSUIT, pad: [0.2, 0.22, 0.26] };   // blue and yellow
// Companions are told apart by their color
const COMPANIONS = { A: [0.68, 0.3, 0.24], B: [0.3, 0.47, 0.7], C: [0.36, 0.56, 0.32], D: [0.56, 0.38, 0.62], E: [0.28, 0.6, 0.6], F: [0.8, 0.48, 0.2] };
export const companionColors = letter => ({ ...PLAYER_COLORS, skin: COMPANIONS[letter] });
export const PLAYER_COLORS = { skin: [0.86, 0.66, 0.25], joint: [0.17, 0.17, 0.18], pad: [0.93, 0.91, 0.86] };

// Townsfolk, vault dwellers and trouble: stats, combat skill points on top, armor and weapons to pick from ("" for none), clips of spare ammo (from, to),
// and other things they may have: [name, chance, from, to]
const KINDS = {
  townsperson: { name: "Townsperson", side: "neutral", base: [5, 5, 5, 5, 5, 5, 5], extra: 0, wear: [""], weapons: ["", "", "Knife"], clips: [0, 0],
    extras: [["Money", 0.8, 2, 40], ["Fruit", 0.3, 1, 3], ["Cookie", 0.2, 1, 2], ["Lighter", 0.2, 1, 1], ["Deck of Cards", 0.1, 1, 1]] },
  guard: { name: "Town Guard", side: "friendly", base: [6, 6, 6, 5, 5, 6, 5], extra: 35, hp: 20, wear: ["Leather Armor"], weapons: ["Hunting Rifle", "10mm Pistol", "Shotgun"], clips: [2, 3],
    extras: [["Club", 0.6, 1, 1], ["Combat Knife", 0.5, 1, 1], ["Stimpak", 0.5, 1, 2], ["Money", 0.6, 5, 60]] },
  dweller: { name: "Vault Dweller", side: "neutral", colors: JUMPSUIT, base: [5, 5, 5, 5, 6, 5, 5], extra: 0, wear: [""], weapons: [""], clips: [0, 0],
    extras: [["Cookie", 0.3, 1, 2], ["Fruit", 0.3, 1, 2], ["Stimpak", 0.1, 1, 1], ["Deck of Cards", 0.15, 1, 1], ["Lighter", 0.1, 1, 1]] },
  security: { name: "Vault Security", side: "friendly", colors: SECURITY, base: [6, 6, 6, 5, 5, 6, 5], extra: 30, hp: 15, wear: ["Leather Armor"], weapons: ["10mm Pistol", "10mm Pistol", "Club"], clips: [2, 3],
    extras: [["Club", 0.5, 1, 1], ["Stimpak", 0.5, 1, 1]] },
  thug: { name: "Thug", side: "hostile", base: [6, 5, 5, 3, 3, 6, 4], extra: 10, hp: 2, wear: ["", "", "Leather Jacket"], weapons: ["Knife", "Club", "Spear", "Crowbar", "Sledgehammer", ""], clips: [0, 0],
    extras: [["Rock", 0.2, 1, 3], ["Shiv", 0.3, 1, 1], ["Beer", 0.3, 1, 2], ["Money", 0.5, 1, 25]] },
  raider: { name: "Raider", side: "hostile", base: [5, 5, 5, 3, 4, 5, 5], extra: 15, hp: 6, wear: ["Leather Jacket", "Leather Jacket", "Leather Armor"], weapons: ["10mm Pistol", "Pipe Rifle", "Hunting Rifle", "Zip Gun", "Shotgun"], clips: [1, 3],
    extras: [["Knife", 0.4, 1, 1], ["Switchblade", 0.3, 1, 1], ["Crowbar", 0.2, 1, 1], ["Zip Gun", 0.2, 1, 1], ["Stimpak", 0.2, 1, 1], ["Money", 0.6, 3, 50]] },
  gunner: { name: "Raider Gunner", side: "hostile", base: [6, 6, 6, 3, 4, 6, 5], extra: 20, hp: 14, wear: ["Leather Armor"], weapons: ["10mm SMG", "Assault Rifle", "Tommy Gun"], clips: [1, 2],
    extras: [["Combat Knife", 0.7, 1, 1], ["10mm Pistol", 0.3, 1, 1], ["Grenade (Frag)", 0.15, 1, 1], ["Stimpak", 0.4, 1, 2], ["Money", 0.7, 10, 80]] }
};

/** Each kind of person: {name, side, colors}. */
export const PEOPLE = Object.fromEntries(Object.entries(KINDS).map(([kind, { name, side, colors = TARGET }]) => [kind, { name, side, colors }]));

/** What a person of some kind is made of: options for a new Character. */
export function person(kind, random = Math.random) {
  const k = KINDS[kind], extra = {}, bag = new Bag();
  const pick = list => list[Math.floor(random() * list.length)], int = (a, b) => a + Math.floor(random() * (b - a + 1));
  for (const s of ["Small Guns", "Unarmed", "Melee Weapons", "Throwing"]) extra[SKILL[s]] = k.extra;
  const name = pick(k.weapons), wear = pick(k.wear);
  if (name) {
    const w = weapon(name);
    bag.hold(bag.add(w));
    if (w.ammo) { const n = Math.max(w.capacity, 6) * int(...k.clips); if (n) bag.add(item(w.ammo), n); }
  }
  if (wear) bag.worn = bag.add(item(wear));
  for (const [what, chance, from, to] of k.extras) if (random() < chance) bag.add(item(what), int(from, to));
  return { colors: k.colors ?? TARGET, side: k.side, bag, sheet: new Sheet({ name: k.name, sex: random() < 0.5 ? "Male" : "Female", base: k.base, points: 0, extra, hpBonus: k.hp ?? 0 }) };
}

/** What the player and their companions start with, from STARTING_GEAR.md. */
export function startingBag() {
  const bag = new Bag(), rounds = bag.add(item("10mm JHP"), 20), pistol = bag.add(weapon("10mm Pistol"), 1, { loaded: 0, ammo: null });
  bag.add(item("Stimpak"), 5);
  bag.load(pistol, rounds);
  bag.hold(pistol);
  return bag;
}
