// What the information card says, in our own words. [title, small print, text]

export const STAT_TEXT = [
  "Raw muscle. Adds to hit points, carrying weight and the damage of blows. Every weapon asks for a minimum, and each point short costs 20% to hit.",
  "Sharp senses. Makes up for distance when shooting, and decides who acts first in combat.",
  "Toughness. Adds to hit points, healing rate and resistance to poison and radiation.",
  "Looks and charm. Decides the Speech and Barter skills.",
  "Wits. Decides the skills learned from books: Science, Repair, First Aid and Doctor.",
  "Quickness. Gives action points and armor class, and feeds every combat skill.",
  "Fate. Raises the chance of a critical hit, and the Gambling skill."
];

export const SKILL_TEXT = [
  "Pistols, rifles, shotguns and submachine guns.",
  "Machine guns, miniguns, flamers and rocket launchers.",
  "Lasers, plasma and pulse weapons.",
  "Fists, feet and whatever is strapped to them.",
  "Knives, clubs, hammers and spears.",
  "Grenades, throwing knives, spears and rocks.",
  "Patching up small wounds. Used from the Skilldex.",
  "Mending crippled limbs and eyes, and deeper wounds. Used from the Skilldex.",
  "Moving unseen. Hostiles notice you from much closer while you sneak. Used from the Skilldex.",
  "Opening locks. Not in use yet.", "Taking things unnoticed. Not in use yet.", "Finding and setting traps. Not in use yet.",
  "Computers and learning. Not in use yet.", "Fixing machines. Not in use yet.", "Talking people round. Not in use yet.",
  "Buying low and selling high. Not in use yet.", "Games of chance. Not in use yet.", "Living off the land. Not in use yet."
];

export const TRAIT_TEXT = {
  "Fast Metabolism": "Healing rate +2, but no natural resistance to poison or radiation.",
  "Bruiser": "Strength +2, but 2 fewer action points.",
  "Small Frame": "Agility +1, but you carry much less.",
  "One Hander": "+20% to hit with one-handed weapons, -40% with two-handed ones.",
  "Finesse": "Critical chance +10%, but targets resist 30% more of your damage.",
  "Kamikaze": "Sequence +5, but no natural armor class.",
  "Heavy Handed": "Blows do 4 more damage, but your critical hits are weaker.",
  "Fast Shot": "Shots and throws cost 1 action point less, but can't be aimed at a body part.",
  "Bloody Mess": "People fall apart around you. No effect yet.",
  "Jinxed": "Half of your misses turn into critical failures.",
  "Good Natured": "First Aid, Doctor, Speech and Barter +15%, combat skills -10%.",
  "Chem Reliant": "Twice as easily addicted, but over it in half the time. No effect yet.",
  "Chem Resistant": "Chems last half as long and addict half as often. No effect yet.",
  "Sex Appeal": "One sex warms to you, the other doesn't. No effect yet.",
  "Skilled": "More skill points with each level, but fewer perks. No effect yet.",
  "Gifted": "All seven stats +1, but all skills -10%."
};

export const DERIVED_TEXT = {
  "Hit Points": "How much damage you can take.",
  "Armor Class": "Comes off every attacker's chance to hit you. Unspent action points add to it.",
  "Action Points": "What you can do in one turn. A meter walked costs 1. In real time they flow back, a full set every three seconds.",
  "Carry Weight": "Pounds you can carry. With more than that you stagger along, and can't run.",
  "Melee Damage": "Added to the most a blow can do.",
  "Damage Res.": "Share of each hit that armor soaks up.",
  "Poison Res.": "Not in use yet.",
  "Radiation Res.": "Not in use yet.",
  "Sequence": "The highest acts first in turn-based combat.",
  "Healing Rate": "Hit points won back for every three hours of rest.",
  "Critical Chance": "Chance that a hit does something special. Accurate shots add to it."
};

export const CONDITION_TEXT = {
  "Poisoned": "Not in use yet.", "Radiated": "Not in use yet.",
  "Eye Damage": "Blinded: far worse at shooting.",
  "Crippled Arm": "20% worse to hit.",
  "Crippled Leg": "Walks at half speed for double the action points. No running."
};

export const TOPIC_TEXT = {
  "Level": "Each level adds hit points. There is no experience to earn yet.",
  "Character Points": "Points left to raise your stats with. All must be spent.",
  "Optional Traits": "Up to two, or none. Each helps in one way and hurts in another.",
  "Skills": "What you know how to do, as a percentage.",
  "Tag Skills": "Pick three skills to be good at. Each starts 20% higher.",
  "Name": "What people call you.", "Age": "From 16 to 35.", "Sex": "Male or female."
};
