import { item } from "./items.js";

// The ready-made player characters of the Dev override, from DEV_OVERRIDE.md:
// name, level, points on every skill, weapon in the left hand, in the right hand, armor, ammo and how much
export const BUFFS = [
  ["Chad", 5, 25, "10mm SMG", "Desert Eagle .44", "Leather Jacket", [["10mm JHP", 100], [".44 Magnum JHP", 100]]],
  ["Chad's dad", 10, 50, "Assault Rifle", ".223 Pistol", "Leather Armor", [["5mm JHP", 100], [".223 FMJ", 100]]],
  ["Super chad", 15, 75, "Pancor Jackhammer", "Sniper Rifle", "Leather Armor Mark II", [["12 ga. Shotgun Shells", 100], [".223 FMJ", 100]]],
  ["Mega chad", 20, 100, "Minigun", "Plasma Rifle", "Combat Armor", [["5mm JHP", 1000], ["Micro Fusion Cell", 100]]],
  ["Giga chad", 30, 150, "Rocket Launcher", "Turbo Plasma Rifle", "Combat Armor Mark II", [["Explosive Rocket", 100], ["Micro Fusion Cell", 100]]]
].map(([name, level, skills, left, right, armor, ammo]) => ({ name, level, skills, left: item(left), right: item(right), armor: item(armor), ammo: ammo.map(([n, count]) => [item(n), count]) }));

/**
 * Make someone one of BUFFS. Its skill points replace those of the one before. What they carry stays; only what is missing is added,
 * so choosing the same one again fills the guns and the ammo up.
 */
export function applyBuff(who, buff) {
  const { bag, sheet } = who, find = what => bag.entries.find(e => e.item === what) ?? bag.add(what);
  sheet.level = buff.level;
  who.hp = sheet.maxHp;
  sheet.bonus = buff.skills;
  const guns = [buff.left, buff.right].map(find);
  for (const e of guns) {
    const ammo = item(e.item.ammo);
    if (e.ammo !== ammo) bag.unload(e);   // another kind goes back in the bag
    e.ammo = ammo; e.loaded = e.item.capacity;
  }
  bag.worn = find(buff.armor);
  who.wield(guns[1], 1);
  who.wield(guns[0], 0);
  for (const [what, count] of buff.ammo) { const lack = count - bag.count(what); if (lack > 0) bag.add(what, lack); }
}
