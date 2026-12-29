// Names on a Fallout 2 character sheet, and what the context of a response asks of the player
import { clock } from "./script.js";

export const SPECIAL = ["Strength", "Perception", "Endurance", "Charisma", "Intelligence", "Agility", "Luck"];
export const SKILLS = ["Small Guns", "Big Guns", "Energy Weapons", "Unarmed", "Melee Weapons", "Throwing", "First Aid", "Doctor", "Sneak", "Lockpick", "Steal", "Traps", "Science", "Repair", "Speech", "Barter", "Gambling", "Outdoorsman"];
export const TRAITS = ["Fast Metabolism", "Bruiser", "Small Frame", "One Hander", "Finesse", "Kamikaze", "Heavy Handed", "Fast Shot", "Bloody Mess", "Jinxed", "Good Natured", "Chem Reliant", "Chem Resistant", "Sex Appeal", "Skilled", "Gifted"];
export const GENDERS = ["male", "female"];

export const capital = s => s && s[0].toUpperCase() + s.slice(1);
/** Short texts for all a response needs, apart from DUMB, gender and mood. */
export function requirements(c) {
  const item = c.item.trim();
  return [item && (c.quantity === 1 ? item : `${item} ×${c.quantity}`), c.skill && `${c.skill} ${c.skill_min}+`, c.special && `${c.special} ${c.special_min}+`, c.trait, c.tagged && "Tagged " + c.tagged, c.condition.trim()].filter(Boolean);
}
export const moodFits = (c, mood) => (c.mood_min == null || mood >= c.mood_min) && (c.mood_below == null || mood < c.mood_below);
export const moodLimits = c => [c.mood_below != null && "Mood < " + c.mood_below, c.mood_min != null && "Mood >= " + c.mood_min].filter(Boolean);
export const signed = n => n > 0 ? "+" + n : String(n);
/** Such as "Speech check +10". The number is added to the roll. */
export const checkText = c => c.check + " check" + (c.check_mod ? " " + signed(c.check_mod) : "");
/** Such as "Fade 1:30", or "" without a fade-and-back. */
export const fadeText = c => c.fade == null ? "" : "Fade " + clock(c.fade);
/** Percent chance that d100 + modifier comes to the skill or less. */
export const chance = (skill, modifier) => Math.min(Math.max(skill - modifier, 0), 100);
