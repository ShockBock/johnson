import { clamp } from "../engine/math.js";

// The classic games' character and combat rules, written for a world without hexes. One hex is taken as one metre:
// distances are measured straight and unrounded, and a metre walked costs what a hex did (1 action point).

export const STATS = ["Strength", "Perception", "Endurance", "Charisma", "Intelligence", "Agility", "Luck"];
export const STAT_SHORT = ["ST", "PE", "EN", "CH", "IN", "AG", "LK"];
export const STAT_WORDS = ["", "V. Bad", "Bad", "Poor", "Fair", "Average", "Good", "V. Good", "Great", "Excellent", "Heroic"];
const [ST, PE, EN, CH, IN, AG, LK] = [0, 1, 2, 3, 4, 5, 6];

// name, starting value, multiplier, the stats it is multiplied by
export const SKILLS = [
  ["Small Guns", 5, 4, [AG]], ["Big Guns", 0, 2, [AG]], ["Energy Weapons", 0, 2, [AG]], ["Unarmed", 30, 2, [AG, ST]],
  ["Melee Weapons", 20, 2, [AG, ST]], ["Throwing", 0, 4, [AG]], ["First Aid", 0, 2, [PE, IN]], ["Doctor", 5, 1, [PE, IN]],
  ["Sneak", 5, 3, [AG]], ["Lockpick", 10, 1, [PE, AG]], ["Steal", 0, 3, [AG]], ["Traps", 10, 1, [PE, AG]],
  ["Science", 0, 4, [IN]], ["Repair", 0, 3, [IN]], ["Speech", 0, 5, [CH]], ["Barter", 0, 4, [CH]],
  ["Gambling", 0, 5, [LK]], ["Outdoorsman", 0, 2, [EN, IN]]
].map(([name, base, mult, stats]) => ({ name, base, mult, stats }));
export const SKILL = Object.fromEntries(SKILLS.map((s, i) => [s.name, i]));
const COMBAT_SKILLS = new Set([0, 1, 2, 3, 4, 5]), KIND_SKILLS = new Set([6, 7, 14, 15]);

export const TRAITS = ["Fast Metabolism", "Bruiser", "Small Frame", "One Hander", "Finesse", "Kamikaze", "Heavy Handed", "Fast Shot",
  "Bloody Mess", "Jinxed", "Good Natured", "Chem Reliant", "Chem Resistant", "Sex Appeal", "Skilled", "Gifted"];

export const START_POINTS = 5, MAX_TAGS = 3, MAX_TRAITS = 2;

/** A character sheet: seven stats, traits and tag skills, and everything worked out from them. */
export class Sheet {
  name = "None"; forename = null; age = 25; sex = "Male";
  base = [5, 5, 5, 5, 5, 5, 5];
  points = START_POINTS;
  tags = new Set();      // skill numbers
  traits = new Set();    // trait names
  extra = {};            // skill number -> points on top (used for townsfolk)
  dt = 0; dr = 0; armor = 0; hpBonus = 0;
  level = 1;
  bonus = 0;             // points on every skill (Dev override)

  constructor(from = {}) {
    Object.assign(this, from);
    this.base = [...this.base];
    this.tags = new Set(this.tags);
    this.traits = new Set(this.traits);
    this.extra = { ...this.extra };
  }

  /** What to call them for short. */
  get short() { return this.forename ?? (this.name === "None" ? "You" : this.name); }

  has(trait) { return this.traits.has(trait); }

  stat(i) {
    let v = this.base[i] + (this.has("Gifted") ? 1 : 0);
    if (i === ST && this.has("Bruiser")) v += 2;
    if (i === AG && this.has("Small Frame")) v += 1;
    return v;
  }

  skill(i) {
    const s = SKILLS[i];
    let v = s.base + s.mult * s.stats.reduce((sum, k) => sum + clamp(this.stat(k), 1, 10), 0) + (this.extra[i] ?? 0) + this.bonus;
    if (this.tags.has(i)) v += 20;
    if (this.has("Gifted")) v -= 10;
    if (this.has("Good Natured")) v += COMBAT_SKILLS.has(i) ? -10 : KIND_SKILLS.has(i) ? 15 : 0;
    return Math.min(300, v);
  }

  get maxHp() { return 15 + this.stat(ST) + 2 * this.stat(EN) + this.hpBonus + (this.level - 1) * (2 + Math.floor(this.stat(EN) / 2)); }
  get maxAp() { return 5 + Math.floor(this.stat(AG) / 2) - (this.has("Bruiser") ? 2 : 0); }
  get ac() { return (this.has("Kamikaze") ? 0 : this.stat(AG)) + this.armor; }
  get carry() { return 25 + (this.has("Small Frame") ? 15 : 25) * this.stat(ST); }
  get melee() { return Math.max(1, this.stat(ST) - 5) + (this.has("Heavy Handed") ? 4 : 0); }
  get sequence() { return 2 * this.stat(PE) + (this.has("Kamikaze") ? 5 : 0); }
  get healing() { return Math.max(1, Math.floor(this.stat(EN) / 3)) + (this.has("Fast Metabolism") ? 2 : 0); }
  get crit() { return this.stat(LK) + (this.has("Finesse") ? 10 : 0); }
  get betterCrit() { return this.has("Heavy Handed") ? -30 : 0; }
  /** How many may come along: half the Charisma, rounded down, as in Fallout 2. */
  get maxCompanions() { return Math.floor(clamp(this.stat(CH), 0, 10) / 2); }
  get poison() { return this.has("Fast Metabolism") ? 0 : 5 * this.stat(EN); }
  get radiation() { return this.has("Fast Metabolism") ? 0 : 2 * this.stat(EN); }

  /* ---- creation ---- */

  canRaise(i) { return this.points > 0 && this.stat(i) < 10; }
  canLower(i) { return this.base[i] > 1 && this.stat(i) > 1; }
  raise(i) { if (!this.canRaise(i)) return false; this.base[i]++; this.points--; return true; }
  lower(i) { if (!this.canLower(i)) return false; this.base[i]--; this.points++; return true; }
  toggleTag(i) { return toggle(this.tags, i, MAX_TAGS); }
  toggleTrait(t) { return toggle(this.traits, t, MAX_TRAITS); }

  /** What still stops this character from starting the game, or null. */
  get problem() {
    if (this.points > 0) return "You must use all character points before starting the game!";
    if (this.base.some((_, i) => this.stat(i) < 1 || this.stat(i) > 10)) return "All stats must be between 1 and 10 before starting the game!";
    if (this.tags.size < MAX_TAGS) return "You must select all tag skills before starting the game!";
    return null;
  }
}

function toggle(set, item, max) {
  if (set.delete(item)) return true;
  if (set.size >= max) return false;
  set.add(item);
  return true;
}

/* ---- attacks ---- */

// Called shots: to-hit penalty (halved for melee), as in the originals
export const PLACES = [["Head", -40], ["Eyes", -60], ["Right Arm", -30], ["Left Arm", -30], ["Torso", 0], ["Groin", -30], ["Right Leg", -20], ["Left Leg", -20]];
export const placePenalty = place => PLACES.find(p => p[0] === place)?.[1] ?? 0;

export const MELEE = new Set(["punch", "kick", "swing", "thrust"]);
export const isMelee = mode => MELEE.has(mode.kind);

/** The skill used for a weapon in one of its modes. */
export function weaponSkill(weapon, mode) {
  if (mode.kind === "punch" || mode.kind === "kick") return SKILL.Unarmed;
  if (mode.kind === "swing" || mode.kind === "thrust") return SKILL["Melee Weapons"];
  if (mode.kind === "throw") return SKILL.Throwing;
  if (["laser", "plasma", "electrical"].includes(weapon.type)) return SKILL["Energy Weapons"];
  return weapon.big ? SKILL["Big Guns"] : SKILL["Small Guns"];
}

/** Farthest an attack reaches, in metres. */
export function reach(sheet, mode) {
  if (isMelee(mode)) return mode.range + 0.35;
  return (mode.kind === "throw" ? Math.min(mode.range, 3 * clamp(sheet.stat(ST), 1, 10)) : mode.range) + 0.5;
}

export const canAim = (sheet, mode) => mode.kind !== "burst" && mode.kind !== "flame" && !sheet.has("Fast Shot");

export function apCost(sheet, mode, aimed = false) {
  return Math.max(1, mode.ap - (sheet.has("Fast Shot") && mode.range > 2 ? 1 : 0) + (aimed ? 1 : 0));
}

/**
 * Chance to hit in percent, 0 to 95.
 * s: {sheet, weapon, mode, distance (m), ac, place, exposed (0-1: share of the target not behind cover), crowd (bodies in the way),
 *     stance and targetStance (0-2), targetDown, blind, armHurt}
 */
export function toHit(s) {
  const { sheet, weapon, mode } = s, close = isMelee(mode), pe = sheet.stat(PE);
  let v = sheet.skill(weaponSkill(weapon, mode));
  if (!close) {
    // Distance costs 4% a metre beyond what Perception makes up for; being close is worth as much again
    const scoped = weapon.perk === "scope range", near = scoped ? 8 : 0;
    const sight = (weapon.perk === "long range" ? 4 : scoped ? 5 : 2) * (pe - 2);
    let d = s.distance >= near ? s.distance - sight : s.distance + near;
    d = Math.max(d, -2 * pe);
    v += (d > 0 && s.blind ? -12 : -4) * d;
    v -= 10 * (s.crowd ?? 0);
    // Not in the originals, which have neither stances nor partial cover
    v += [0, 10, 20][Math.round(s.stance ?? 0)];
    if (s.distance > 4) v -= [0, 5, 15][Math.round(s.targetStance ?? 0)];
    v -= 40 * (1 - (s.exposed ?? 1));
  }
  if (weapon.name !== "Unarmed") {
    if (sheet.has("One Hander")) v += weapon.twoHanded ? -40 : 20;
    v -= 20 * Math.max(0, weapon.st - sheet.stat(ST));
    if (weapon.perk === "accurate") v += 20;
  }
  v -= Math.max(0, s.ac ?? 0);
  v += placePenalty(s.place) / (close ? 2 : 1);
  if (s.targetDown) v += 40;
  if (s.blind) v -= 25;
  if (s.armHurt) v -= 20;
  return clamp(Math.round(v), 0, 95);
}

const d100 = random => 1 + Math.floor(random() * 100);

/** Roll an attack: "critical", "hit", "miss" or "fumble". */
export function rollAttack(random, chance, sheet, place) {
  const margin = chance - d100(random);
  if (margin >= 0) return d100(random) <= margin / 10 + sheet.crit - placePenalty(place) ? "critical" : "hit";
  if (d100(random) <= -margin / 10) return "fumble";
  return sheet.has("Jinxed") && random() < 0.5 ? "fumble" : "miss";
}

/** How bad a critical hit is: {multiplier in halves, bypass: armour ignored, effect: something breaks}. */
export function rollCritical(random, sheet) {
  const r = d100(random) + sheet.betterCrit, k = r <= 20 ? 0 : r <= 45 ? 1 : r <= 70 ? 2 : r <= 90 ? 3 : r <= 100 ? 4 : 5;
  return { multiplier: [3, 3, 4, 4, 5, 6][k], bypass: k >= 2, effect: k >= 3 };
}

/** Damage done by one hit on a target's {dt, dr}. critical is what rollCritical returned, or null; ammo is the ammo item, or null. */
export function rollDamage(random, sheet, weapon, mode, target, critical = null, ammo = null) {
  if (weapon.type === "emp") return 0;    // only bothers robots
  const top = weapon.max + (isMelee(mode) ? sheet.melee : 0);
  let v = weapon.min + Math.floor(random() * (top - weapon.min + 1));
  let { dt, dr } = target;
  if (critical?.bypass) { dt *= 0.2; dr *= 0.2; }
  else {
    if (weapon.perk === "penetrate") dt *= 0.2;
    if (sheet.has("Finesse")) dr += 30;
  }
  dr += ammo?.dr ?? 0;
  v = Math.floor(v * (critical?.multiplier ?? 2) * (ammo?.mult ?? 1) / (ammo?.div ?? 1) / 2) - Math.floor(dt);
  return v > 0 ? Math.max(0, Math.round(v * (1 - clamp(dr, 0, 100) / 100))) : 0;
}

/** To-hit colours, from hopeless red to near-certain green, in the old palette's hues. */
export function chanceColor(chance) {
  return chance < 20 ? "#ff0000" : chance < 40 ? "#ff6c00" : chance < 60 ? "#fcfc00" : chance < 80 ? "#a4e000" : "#00fc00";
}
