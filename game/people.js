import { Sheet, SKILL } from "./rules.js";
import { weapon } from "./weapons.js";

const TARGET = { skin: [0.66, 0.7, 0.74], joint: [0.24, 0.25, 0.27], pad: [0.93, 0.93, 0.92] };
export const PLAYER_COLORS = { skin: [0.86, 0.66, 0.25], joint: [0.17, 0.17, 0.18], pad: [0.93, 0.91, 0.86] };

// Townsfolk and trouble: stats, combat skill points on top, armour (class, damage threshold and resistance) and weapons to pick from
const KINDS = {
  townsperson: { name: "Townsperson", side: "neutral", base: [5, 5, 5, 5, 5, 5, 5], extra: 0, armor: 0, dt: 0, dr: 0, weapons: ["Unarmed", "Unarmed", "Knife"] },
  guard: { name: "Town Guard", side: "friendly", base: [6, 6, 6, 5, 5, 6, 5], extra: 35, armor: 10, dt: 2, dr: 20, hp: 20, weapons: ["Hunting Rifle", "10mm Pistol", "Shotgun"] },
  thug: { name: "Thug", side: "hostile", base: [6, 5, 5, 3, 3, 6, 4], extra: 10, armor: 3, dt: 0, dr: 5, hp: 2, weapons: ["Knife", "Club", "Spear", "Crowbar", "Sledgehammer", "Unarmed"] },
  raider: { name: "Raider", side: "hostile", base: [5, 5, 5, 3, 4, 5, 5], extra: 15, armor: 6, dt: 1, dr: 15, hp: 6, weapons: ["10mm Pistol", "Pipe Rifle", "Hunting Rifle", "Zip Gun", "Shotgun"] },
  gunner: { name: "Raider Gunner", side: "hostile", base: [6, 6, 6, 3, 4, 6, 5], extra: 20, armor: 10, dt: 2, dr: 20, hp: 14, weapons: ["10mm SMG", "Assault Rifle", "Tommy Gun"] }
};

/** What a person of some kind is made of: options for a new Character. */
export function person(kind, random = Math.random) {
  const k = KINDS[kind], extra = {};
  for (const s of ["Small Guns", "Unarmed", "Melee Weapons", "Throwing"]) extra[SKILL[s]] = k.extra;
  return {
    colors: TARGET, side: k.side, weapon: weapon(k.weapons[Math.floor(random() * k.weapons.length)]),
    sheet: new Sheet({ name: k.name, base: k.base, points: 0, extra, armor: k.armor, dt: k.dt, dr: k.dr, hpBonus: k.hp ?? 0 })
  };
}
