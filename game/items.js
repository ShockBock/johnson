import { WEAPONS, UNARMED } from "./weapons.js";

// Everything that can be carried, with Fallout 2's numbers. Weapons are in weapons.js.

// name, caliber, change to the target's armor class, change to its damage resistance, damage multiplier, damage divisor
const AMMO = [
  ["Explosive Rocket", "rocket", 0, -25, 1, 1],
  ["10mm JHP", "10mm", 0, 25, 2, 1],
  ["10mm AP", "10mm", 0, -25, 1, 2],
  [".44 Magnum JHP", ".44", 0, 50, 2, 1],
  ["Flamethrower Fuel", "fuel", -20, 25, 1, 1],
  ["14mm AP", "14mm", 0, -50, 1, 2],
  [".223 FMJ", ".223", -20, -20, 1, 1],
  ["5mm JHP", "5mm", 0, 35, 2, 1],
  ["5mm AP", "5mm", 0, -35, 1, 2],
  ["Rocket AP", "rocket", -15, -50, 1, 1],
  ["Small Energy Cell", "small cell", 0, 0, 1, 1],
  ["Micro Fusion Cell", "fusion cell", 0, 0, 1, 1],
  ["12 ga. Shotgun Shells", "12 gauge", -10, 0, 1, 1],
  [".44 magnum FMJ", ".44", 0, -20, 1, 1],
  ["9mm ball", "9mm", 0, 0, 1, 1],
  ["BB's", "BB", 0, 0, 1, 1],
  [".45 Caliber", ".45", 0, 0, 1, 1],
  ["2mm EC", "2mm", -30, -20, 3, 2],
  ["4.7mm Caseless", "4.7mm", -5, -10, 3, 2],
  ["9mm", "9mm", 0, 10, 1, 2],
  ["HN Needler Cartridge", "needler", -10, 0, 1, 1],
  ["HN AP Needler Cartridge", "needler", -10, 0, 2, 1],
  ["7.62mm", "7.62mm", -5, -10, 1, 1],
  ["Flamethrower Fuel MKII", "fuel", -20, 0, 1, 1]
];

// name, armor class, damage resistance and damage threshold for each kind of damage in DAMAGE
const DAMAGE = ["normal", "laser", "fire", "plasma", "electrical", "emp", "explosion"];
const APPAREL = [
  ["Leather Armor", 15, [25, 20, 20, 10, 30, 500, 20], [2, 0, 0, 0, 0, 0, 0]],
  ["Metal Armor", 10, [30, 75, 10, 20, 0, 500, 25], [4, 6, 4, 4, 0, 0, 4]],
  ["Power Armor", 25, [40, 80, 60, 40, 40, 500, 50], [12, 18, 12, 10, 12, 15, 20]],
  ["Combat Armor", 20, [40, 60, 30, 50, 50, 500, 40], [5, 8, 4, 4, 2, 0, 6]],
  ["Leather Jacket", 8, [20, 20, 10, 10, 30, 500, 20], [0, 0, 0, 0, 0, 0, 0]],
  ["Robes", 5, [20, 25, 10, 10, 40, 500, 20], [0, 0, 0, 0, 0, 0, 0]],
  ["Hardened Power Armor", 25, [50, 90, 70, 50, 50, 505, 60], [13, 19, 14, 13, 13, 0, 20]],
  ["Brotherhood Armor", 20, [40, 70, 50, 60, 60, 500, 40], [8, 8, 7, 7, 6, 0, 8]],
  ["Tesla Armor", 15, [20, 90, 10, 80, 80, 500, 20], [4, 19, 4, 10, 12, 0, 4]],
  ["Combat Leather Jacket", 18, [30, 20, 25, 10, 30, 500, 20], [2, 0, 2, 0, 0, 0, 0]],
  ["Advanced Power Armor", 30, [55, 90, 70, 60, 60, 500, 65], [15, 19, 16, 15, 15, 0, 20]],
  ["Adv. Power Armor MKII", 35, [60, 90, 70, 60, 65, 500, 70], [18, 19, 16, 18, 15, 0, 20]],
  ["Leather Armor Mark II", 20, [25, 20, 25, 10, 40, 500, 25], [3, 1, 1, 1, 1, 0, 1]],
  ["Metal Armor Mark II", 15, [35, 80, 15, 25, 10, 500, 30], [4, 7, 4, 4, 1, 0, 4]],
  ["Combat Armor Mark II", 25, [40, 65, 35, 50, 55, 500, 45], [6, 9, 5, 5, 3, 0, 9]],
  ["Bridgekeeper's Robes", 20, [40, 60, 30, 50, 50, 500, 40], [5, 8, 4, 4, 2, 0, 6]]
];

// name, hit points healed from, to. The rest have no use yet.
const CONSUMABLES = [
  ["Stimpak", 10, 20],
  ["RadAway"],
  ["Antidote"],
  ["Mentats"],
  ["Fruit", 1, 4],
  ["Iguana-on-a-stick"],
  ["Buffout"],
  ["Nuka-Cola"],
  ["Rad-X"],
  ["Psycho"],
  ["Beer"],
  ["Booze"],
  ["Super Stimpak", 75, 75],
  ["Jet"],
  ["Jet Antidote"],
  ["Healing Powder", 8, 18],
  ["Gamma Gulp Beer"],
  ["Roentgen Rum"],
  ["Poison"],
  ["Cookie"],
  ["Monument Chunk"],
  ["Rot Gut"],
  ["Mutated Toe"],
  ["Hypo", 75, 100]
];

const MISC = [
  "\"The Lavender Flower\"", "Abnormal Brain", "Access Card", "Account Book", "Alpha Experiment Disk", "Angel-Eyes' Dog Tags", "Anna's Bones",
  "Anna's Gold Locket", "Ball Gag", "Big Book of Science", "Bio Med Gel", "Bishop's Holodisk", "Blondie's Dog Tags", "Blue Memory Module",
  "Blue Pass Key", "Bottle Caps", "Box Of Noodles", "Briefcase", "Broadcast Holodisk", "Broc Flower", "Brotherhood History",
  "Brotherhood Honor Code", "Brotherhood Tape", "Bug", "Car Fuel Cell", "Cat's Paw Issue #5", "Cat's Paw Magazine", "Cell Door Key", "Cheezy Poofs",
  "Chemistry Journals", "Chimpanzee Brain", "Clifton's Eye", "Clipboard", "COC Badge", "Computer Voice Module", "Condom (Blue Package)",
  "Condom (Green package)", "Condom (Red Package)", "Cornelius' Gold Watch", "Cosmetics Case", "Cybernetic Brain", "Daisies", "Damaged Rubber Doll",
  "Day Pass", "Deans Electronics", "Deck of \"Tragic\" Cards", "Deck of Cards", "Delta Experiment Disk", "Dice", "Dixon's Eye", "Doctor's Bag",
  "Doctor's Papers", "Dog Tags", "Dynamite", "Easter Egg", "Electronic Lockpick", "Electronic Lockpick MKII", "Empty Hypodermic",
  "Empty Jet Canister", "Enlightened One's Letter", "Evacuation Holodisk", "Excavator Chip", "Expanded Lockpick Set", "Experiment Holodisk",
  "Explosive Switch", "Fallout 2 Hintbook", "False Citizenship Papers", "FEV Disk", "Field Medic First Aid Kit", "Firewood", "First Aid Book",
  "First Aid Kit", "Flint", "Flower", "Fuel Cell Controller", "Fuel Cell Regulator", "Fuzzy Painting", "G.E.C.K.", "Gecko Holodisk", "Gecko Pelt",
  "Geiger Counter", "Gold Locket", "Gold Nugget", "Gold Tooth", "Golden Gecko Pelt", "Green Memory Module", "Guns and Bullets", "Heart Pills",
  "Howitzer Shell", "Hubologist Field Report", "Hubologist Holodisk", "Human Brain", "Hydroelectric Part", "Junk", "K-9 Motivator", "Key",
  "Kokoweef Mine Scrip", "Lighter", "Loaded Dice", "Lockpicks", "Lynette Holodisk", "M.B. Holodisk 1", "M.B. Holodisk 2", "M.B. Holodisk 3",
  "M.B. Holodisk 4", "M.B. Holodisk 5", "Magic 8-Ball", "Masticator's Ear", "Maxson's History", "Maxson's Journal", "Meat Jerky", "Medical Holodisk",
  "Medical Supplies", "Metal Pole", "Military Base Security Code", "Mine Parts", "Mirrored Shades", "Money", "Moore's Briefcase",
  "Morningstar Mine Scrip", "Motion Sensor", "Motor", "Mr. Nixon Doll", "Mutagenic Serum", "Mutant Transmissions", "NavCom Parts",
  "NCR History Holodisk", "NCR Spy Holodisk", "Necklace", "Neural Interface", "Note from Francis", "Oil Can", "Oxygen Tank", "Pack of Marked Cards",
  "Paramedics Bag", "Part Requisition Form", "Password Paper", "Pip Boy Lingual Enhancer", "Pip Boy Medical Enhancer", "Plasma Transformer",
  "Plastic Explosives", "Player's Ear", "Pocket Lint", "Poison Tank", "Presidential Access Key", "Presidential Pass", "Psychic Nullifier", "Radio",
  "Radscorpion Limbs", "Raiders Map", "Ramirez Box, Closed", "Ramirez Box, Open", "Ranger Pin", "Ranger's Map", "Reactor Holodisk",
  "Red Memory Module", "Red Pass Key", "Red Reactor Keycard", "Refined Uranium Ore", "Regulator Transmission", "Robot Motivator", "Rope",
  "Rubber Boots", "Rubber Doll", "Scorpion Tail", "Scout Handbook", "Security Card", "Security Disk", "Sheriff's Badge", "Shovel",
  "Sierra Mission Holodisk", "Slag Message", "Small Dusty Box Of Some Sort", "Small Piece Of Machinery", "Small Statuette", "Smith's Cool Item",
  "Smitty's Meal", "Spectacles", "Stables ID Badge", "Stealth Boy", "Super Tool Kit", "Survey Map", "Talisman", "Tangler's Hand", "Tanker Fob",
  "Tape", "Tape Recorder", "Teachings Holodisk", "Technical Manual", "Temple Key", "Tool", "Torn Paper 1", "Torn Paper 2", "Torn Paper 3",
  "Trapper Town Key", "Trophy of Recognition", "Tuco's Dog Tags", "Uranium Ore", "Urn", "Vault 13 Holodisk", "Vault 15 Computer Parts",
  "Vault 15 Keycard", "Vault 15 Shack Key", "Vault Records", "Vertibird Plans", "Vic's Radio", "Vic's Water Flask", "Vree's Experiment Disk",
  "Watch", "Water Chip", "Water Flask", "Westin Holodisk", "Xander Root", "Yellow Memory Module", "Yellow Pass Key", "Yellow Reactor Keycard"
];

const byDamage = list => Object.fromEntries(DAMAGE.map((d, i) => [d, list[i]]));
export const ITEMS = [
  ...WEAPONS.filter(w => w !== UNARMED),
  ...AMMO.map(([name, caliber, ac, dr, mult, div]) => ({ kind: "ammo", name, caliber, ac, dr, mult, div })),
  ...APPAREL.map(([name, ac, dr, dt]) => ({ kind: "apparel", name, ac, dr: byDamage(dr), dt: byDamage(dt) })),
  ...CONSUMABLES.map(([name, min, max]) => ({ kind: "consumable", name, heal: min ? [min, max] : null })),
  ...MISC.map(name => ({ kind: "misc", name }))
];

/** The inventory's headings and the kind of item under each. */
export const CATEGORIES = [["Weapons", "weapon"], ["Ammo", "ammo"], ["Apparel", "apparel"], ["Consumables", "consumable"], ["Misc", "misc"]];

const byName = new Map(ITEMS.map(i => [i.name, i]));
export const item = name => { const i = byName.get(name); if (!i) throw new Error("No item " + name); return i; };

/** Does this ammo go in this weapon? */
export const fits = (ammo, weapon) => ammo.kind === "ammo" && !!weapon.ammo && ammo.caliber === item(weapon.ammo).caliber;
