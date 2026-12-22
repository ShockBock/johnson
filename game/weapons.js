import { KIND } from "../engine/renderer.js";
import { SKILLS, weaponSkill } from "./rules.js";

// Every weapon a character can carry in Fallout 2:
// name, model, damage from, to, type, Strength needed, two-handed, big gun, rounds in a burst,
// first attack: kind, range, action points; second attack: the same (or ""); special quality
const TABLE = [
  ["Knife", "knife", 1, 6, "normal", 2, 0, 0, 0, "swing", 1, 3, "thrust", 1, 3, ""],
  ["Club", "club", 1, 6, "normal", 3, 0, 0, 0, "swing", 1, 3, "", 0, 0, ""],
  ["Sledgehammer", "hammer", 4, 9, "normal", 6, 1, 0, 0, "swing", 2, 4, "thrust", 2, 5, "knockback"],
  ["Spear", "spear", 3, 10, "normal", 4, 0, 0, 0, "thrust", 2, 4, "throw", 8, 6, ""],
  ["10mm Pistol", "pistol", 5, 12, "normal", 3, 0, 0, 1, "single", 25, 5, "", 0, 0, ""],
  ["10mm SMG", "smg", 5, 12, "normal", 4, 0, 0, 10, "single", 25, 5, "burst", 20, 6, ""],
  ["Hunting Rifle", "rifle", 8, 20, "normal", 5, 1, 0, 0, "single", 40, 5, "", 0, 0, "long range"],
  ["Flamer", "heavy", 45, 90, "fire", 6, 1, 1, 1, "flame", 5, 6, "", 0, 0, ""],
  ["Minigun", "minigun", 7, 11, "normal", 7, 1, 1, 40, "burst", 35, 6, "", 0, 0, "long range"],
  ["Rocket Launcher", "launcher", 35, 100, "explosion", 6, 1, 1, 0, "single", 40, 6, "", 0, 0, "long range"],
  ["Plasma Rifle", "heavy", 30, 65, "plasma", 6, 1, 0, 0, "single", 25, 5, "", 0, 0, "long range"],
  ["Laser Pistol", "pistol", 10, 22, "laser", 3, 0, 0, 0, "single", 35, 5, "", 0, 0, ""],
  ["Desert Eagle .44", "pistol", 10, 16, "normal", 4, 0, 0, 0, "single", 25, 5, "", 0, 0, ""],
  ["Rock", "rock", 1, 4, "normal", 1, 0, 0, 0, "throw", 15, 4, "punch", 1, 3, ""],
  ["Crowbar", "club", 3, 10, "normal", 5, 0, 0, 0, "swing", 1, 4, "", 0, 0, ""],
  ["Brass Knuckles", "fist", 2, 5, "normal", 1, 0, 0, 0, "punch", 1, 3, "", 0, 0, ""],
  ["14mm Pistol", "smg", 12, 22, "normal", 4, 0, 0, 0, "single", 24, 5, "", 0, 0, "accurate"],
  ["Assault Rifle", "rifle", 8, 16, "normal", 5, 1, 0, 8, "single", 45, 5, "burst", 38, 6, "long range"],
  ["Plasma Pistol", "pistol", 15, 35, "plasma", 4, 0, 0, 0, "single", 20, 5, "", 0, 0, ""],
  ["Grenade (Frag)", "grenade", 20, 35, "explosion", 3, 0, 0, 0, "throw", 15, 4, "", 0, 0, ""],
  ["Grenade (Plasma)", "grenade", 40, 90, "plasma", 4, 0, 0, 0, "throw", 15, 4, "", 0, 0, ""],
  ["Grenade (Pulse)", "grenade", 100, 150, "emp", 4, 0, 0, 0, "throw", 15, 4, "", 0, 0, ""],
  ["Gatling Laser", "minigun", 20, 40, "laser", 6, 1, 0, 10, "burst", 40, 6, "", 0, 0, "long range"],
  ["Throwing Knife", "knife", 3, 6, "normal", 3, 0, 0, 0, "throw", 16, 5, "swing", 1, 4, ""],
  ["Flare", "rock", 1, 1, "normal", 0, 0, 0, 0, "throw", 15, 0, "", 0, 0, "accurate"],
  ["Shotgun", "rifle", 12, 22, "normal", 4, 1, 0, 2, "single", 14, 5, "", 12, 6, "accurate"],
  ["Super Sledge", "hammer", 18, 36, "normal", 5, 1, 0, 0, "swing", 2, 3, "thrust", 2, 4, "knockback"],
  ["Ripper", "knife", 15, 32, "normal", 4, 0, 0, 0, "swing", 1, 4, "thrust", 1, 4, "penetrate"],
  ["Laser Rifle", "heavy", 25, 50, "laser", 6, 1, 0, 2, "single", 45, 5, "", 20, 6, "long range"],
  ["Alien Blaster", "pistol", 30, 90, "electrical", 2, 0, 0, 0, "single", 10, 4, "", 0, 0, "accurate"],
  ["9mm Mauser", "pistol", 5, 10, "normal", 3, 0, 0, 0, "single", 22, 4, "", 0, 0, "accurate"],
  ["Sniper Rifle", "rifle", 14, 34, "normal", 5, 1, 0, 0, "single", 50, 6, "", 0, 0, "long range"],
  ["Molotov Cocktail", "grenade", 8, 20, "explosion", 3, 0, 0, 0, "throw", 12, 5, "", 0, 0, ""],
  ["Cattle Prod", "club", 12, 20, "electrical", 4, 0, 0, 0, "swing", 1, 4, "thrust", 1, 4, "accurate"],
  ["Red Ryder BB Gun", "rifle", 1, 3, "normal", 3, 1, 0, 0, "single", 22, 5, "", 0, 0, ""],
  ["Red Ryder LE BB Gun", "rifle", 25, 25, "normal", 3, 1, 0, 0, "single", 32, 4, "", 0, 0, "long range"],
  ["Turbo Plasma Rifle", "heavy", 35, 70, "plasma", 6, 1, 0, 1, "single", 35, 5, "", 0, 0, "long range"],
  ["Spiked Knuckles", "fist", 4, 10, "normal", 1, 0, 0, 0, "punch", 1, 3, "", 0, 0, ""],
  ["Power Fist", "fist", 12, 24, "normal", 1, 0, 0, 0, "punch", 1, 3, "", 0, 0, "penetrate"],
  ["Combat Knife", "knife", 3, 10, "normal", 2, 0, 0, 0, "swing", 1, 3, "thrust", 1, 3, ""],
  [".223 Pistol", "smg", 20, 30, "normal", 5, 0, 0, 1, "single", 30, 5, "", 0, 0, "penetrate"],
  ["Combat Shotgun", "rifle", 15, 25, "normal", 5, 1, 0, 3, "single", 22, 5, "burst", 18, 6, "accurate"],
  ["Jonny's BB Gun", "rifle", 1, 3, "normal", 3, 1, 0, 0, "single", 22, 5, "", 0, 0, ""],
  ["H&K CAWS", "rifle", 15, 25, "normal", 6, 1, 0, 5, "single", 30, 5, "burst", 20, 6, "accurate"],
  ["Sharpened Spear", "spear", 4, 12, "normal", 4, 0, 0, 0, "thrust", 2, 4, "throw", 8, 6, ""],
  ["Tommy Gun", "rifle", 3, 20, "normal", 6, 1, 0, 10, "single", 32, 5, "burst", 16, 6, ""],
  ["Scoped Hunting Rifle", "rifle", 8, 20, "normal", 5, 1, 0, 0, "single", 40, 5, "", 0, 0, "scope range"],
  ["Boxing Gloves", "fist", 1, 1, "normal", 1, 0, 0, 0, "punch", 1, 3, "", 0, 0, "knockback"],
  ["Plated Boxing Gloves", "fist", 2, 5, "normal", 1, 0, 0, 0, "punch", 1, 3, "", 0, 0, "knockback"],
  ["HK P90c", "smg", 12, 16, "normal", 4, 0, 0, 12, "single", 30, 4, "burst", 25, 5, ""],
  ["Pipe Rifle", "rifle", 5, 12, "normal", 5, 1, 0, 0, "single", 20, 5, "", 0, 0, ""],
  ["Zip Gun", "pistol", 5, 12, "normal", 4, 0, 0, 0, "single", 15, 4, "", 0, 0, ""],
  [".44 Magnum Revolver", "pistol", 12, 18, "normal", 5, 0, 0, 0, "single", 15, 4, "", 0, 0, ""],
  ["Switchblade", "knife", 2, 5, "normal", 1, 0, 0, 0, "swing", 1, 3, "thrust", 1, 3, ""],
  ["Sharpened Pole", "spear", 2, 4, "normal", 4, 0, 0, 0, "thrust", 2, 4, "throw", 8, 6, ""],
  ["M3A1 \"Grease Gun\" SMG", "smg", 10, 20, "normal", 4, 0, 0, 8, "single", 20, 4, "burst", 15, 5, ""],
  ["Bozar", "heavy", 25, 35, "normal", 6, 1, 1, 15, "burst", 35, 6, "", 0, 0, ""],
  ["FN FAL", "rifle", 9, 18, "normal", 5, 1, 0, 10, "single", 35, 5, "burst", 30, 6, ""],
  ["H&K G11", "smg", 10, 20, "normal", 5, 1, 0, 5, "single", 35, 5, "burst", 30, 6, ""],
  ["XL70E3", "rifle", 12, 19, "normal", 5, 1, 0, 8, "single", 35, 5, "burst", 30, 6, ""],
  ["Pancor Jackhammer", "rifle", 18, 29, "normal", 5, 1, 0, 5, "single", 35, 5, "burst", 25, 6, "accurate"],
  ["Light Support Weapon", "heavy", 20, 30, "normal", 6, 1, 1, 10, "burst", 40, 6, "", 0, 0, ""],
  ["Shiv", "knife", 1, 4, "normal", 1, 0, 0, 0, "swing", 1, 3, "thrust", 1, 3, ""],
  ["Wrench", "club", 3, 6, "normal", 3, 0, 0, 0, "swing", 1, 3, "", 1, 3, ""],
  ["Sawed-Off Shotgun", "rifle", 12, 24, "normal", 4, 0, 0, 0, "single", 7, 5, "", 0, 0, "accurate"],
  ["Louisville Slugger", "bat", 12, 30, "normal", 4, 1, 0, 0, "swing", 1, 3, "", 0, 0, "knockback"],
  ["M60", "heavy", 18, 26, "normal", 7, 1, 1, 10, "burst", 35, 6, "", 0, 0, ""],
  ["Needler Pistol", "pistol", 12, 24, "normal", 3, 0, 0, 0, "single", 24, 5, "", 0, 0, "penetrate"],
  ["Avenger Minigun", "minigun", 10, 14, "normal", 7, 1, 1, 40, "burst", 40, 6, "", 0, 0, ""],
  ["Solar Scorcher", "pistol", 20, 60, "laser", 3, 0, 0, 0, "single", 20, 4, "", 0, 0, "accurate"],
  ["H&K G11E", "smg", 13, 23, "normal", 6, 1, 0, 7, "single", 40, 5, "burst", 35, 6, ""],
  ["M72 Gauss Rifle", "rifle", 32, 43, "normal", 6, 1, 0, 1, "single", 50, 5, "", 0, 0, "accurate"],
  ["Phazer", "pistol", 20, 30, "laser", 3, 0, 0, 0, "single", 25, 4, "", 0, 0, "accurate"],
  ["PPK12 Gauss Pistol", "pistol", 22, 32, "normal", 4, 0, 0, 0, "single", 50, 4, "", 0, 0, "accurate"],
  ["Vindicator Minigun", "minigun", 14, 19, "normal", 7, 1, 1, 25, "burst", 30, 6, "", 0, 0, ""],
  ["YK32 Pulse Pistol", "pistol", 32, 46, "electrical", 3, 0, 0, 0, "single", 15, 4, "", 0, 0, "penetrate"],
  ["YK42B Pulse Rifle", "heavy", 54, 78, "electrical", 6, 1, 0, 1, "single", 30, 5, "", 0, 0, "penetrate"],
  [".44 Magnum (Speed Load)", "pistol", 12, 18, "normal", 5, 0, 0, 0, "single", 20, 4, "", 0, 0, "fast reload"],
  ["Super Cattle Prod", "club", 20, 32, "electrical", 4, 0, 0, 0, "swing", 1, 4, "thrust", 1, 4, "accurate"],
  ["Improved Flamer", "heavy", 45, 90, "fire", 6, 1, 1, 1, "flame", 5, 6, "", 0, 0, "flameboy"],
  ["Laser Rifle (Ext. Cap.)", "heavy", 25, 50, "laser", 6, 1, 0, 2, "single", 45, 5, "", 20, 6, "long range"],
  ["Magneto-Laser Pistol", "pistol", 10, 22, "laser", 3, 0, 0, 0, "single", 35, 5, "", 0, 0, "penetrate"],
  ["FN FAL (Night Sight)", "rifle", 9, 18, "normal", 5, 1, 0, 10, "single", 35, 5, "burst", 30, 6, "night sight"],
  ["Desert Eagle (Exp. Mag.)", "pistol", 10, 16, "normal", 4, 0, 0, 0, "single", 25, 5, "", 0, 0, ""],
  ["Assault Rifle (Exp. Mag.)", "rifle", 8, 16, "normal", 5, 1, 0, 8, "single", 45, 5, "burst", 38, 6, "long range"],
  ["Plasma Pistol (Ext. Cap.)", "pistol", 15, 35, "plasma", 4, 0, 0, 0, "single", 20, 5, "", 0, 0, ""],
  ["Mega Power Fist", "fist", 20, 40, "normal", 1, 0, 0, 0, "punch", 1, 3, "", 0, 0, "penetrate"],
  ["Holy Hand Grenade", "grenade", 300, 500, "explosion", 2, 0, 0, 0, "throw", 20, 4, "", 0, 0, "penetrate"],
  ["FN FAL HPFA", "rifle", 11, 22, "normal", 5, 1, 0, 20, "single", 35, 5, "burst", 30, 6, ""],
  ["\"Little Jesus\"", "knife", 5, 14, "normal", 2, 0, 0, 0, "swing", 1, 3, "thrust", 1, 3, "penetrate"],
  ["Wakizashi Blade", "knife", 4, 12, "normal", 2, 0, 0, 0, "swing", 1, 3, "thrust", 1, 3, "penetrate"]
];

const make = ([name, model, min, max, type, st, twoHanded, big, rounds, k1, r1, a1, k2, r2, a2, perk]) => ({
  name, model, min, max, type, st, twoHanded: !!twoHanded, big: !!big, rounds, perk,
  modes: [{ kind: k1, range: r1, ap: a1 }, ...(k2 ? [{ kind: k2, range: r2, ap: a2 }] : [])]
});

export const UNARMED = make(["Unarmed", "bare", 1, 2, "normal", 1, 0, 0, 0, "punch", 1, 3, "kick", 1, 3, ""]);
export const WEAPONS = [UNARMED, ...TABLE.map(make)];
export const weapon = name => { const w = WEAPONS.find(w => w.name === name); if (!w) throw new Error("No weapon " + name); return w; };

/** The weapons in inventory order: by the skill they use, then by damage. */
export const BY_SKILL = SKILLS.map((s, i) => [s.name, WEAPONS.filter(w => weaponSkill(w, w.modes[0]) === i).sort((a, b) => a.min + a.max - b.min - b.max)]).filter(g => g[1].length);

/** Explosives go off where they land and can be aimed at the ground. */
export const explosive = (w, mode) => (mode.kind === "throw" && w.model === "grenade") || w.model === "launcher";

const DARK = [0.2, 0.2, 0.21], MID = [0.32, 0.32, 0.33], PALE = [0.5, 0.5, 0.5], LIGHT = [0.68, 0.68, 0.7];
/**
 * How each kind of weapon is held and drawn. Grey-box parts are [x0, y0, z0, x1, y1, z1, colour] in the weapon's own space:
 * grip at the origin, x along the weapon, z up. fore is where the other hand goes and muzzle the tip.
 */
export const MODELS = {
  bare: { hold: "fist", parts: [] },
  fist: { hold: "fist", parts: [[-0.05, -0.055, -0.05, 0.085, 0.055, 0.055, MID], [0.085, -0.05, -0.03, 0.11, 0.05, 0.03, LIGHT]] },
  knife: { hold: "one", parts: [[-0.06, -0.016, -0.02, 0.06, 0.016, 0.02, DARK], [0.06, -0.006, -0.02, 0.27, 0.006, 0.02, LIGHT]] },
  club: { hold: "one", parts: [[-0.08, -0.02, -0.02, 0.25, 0.02, 0.02, DARK], [0.25, -0.032, -0.032, 0.6, 0.032, 0.032, PALE]] },
  hammer: { hold: "two", fore: 0.24, parts: [[-0.16, -0.02, -0.02, 0.72, 0.02, 0.02, PALE], [0.7, -0.06, -0.15, 0.84, 0.06, 0.15, MID]] },
  bat: { hold: "two", fore: 0.12, parts: [[-0.08, -0.019, -0.019, 0.3, 0.019, 0.019, DARK], [0.3, -0.034, -0.034, 0.82, 0.034, 0.034, PALE]] },
  spear: { hold: "spear", fore: 0.48, parts: [[-0.75, -0.016, -0.016, 0.95, 0.016, 0.016, PALE], [0.95, -0.008, -0.035, 1.18, 0.008, 0.035, LIGHT]] },
  pistol: { hold: "pistol", fore: [-0.01, 0.03, -0.03], muzzle: [0.17, 0, 0.05], kick: 0.05,
    parts: [[-0.03, -0.015, -0.09, 0.02, 0.015, 0.02, DARK], [-0.04, -0.018, 0.02, 0.17, 0.018, 0.075, MID]] },
  smg: { hold: "long", fore: [0.2, 0, -0.04], muzzle: [0.38, 0, 0.04], kick: 0.03,
    parts: [[-0.03, -0.018, -0.09, 0.02, 0.018, 0, DARK], [-0.16, -0.022, 0, 0.26, 0.022, 0.08, MID], [0.26, -0.012, 0.025, 0.38, 0.012, 0.055, DARK], [0.08, -0.014, -0.17, 0.13, 0.014, 0, DARK]] },
  rifle: { hold: "long", fore: [0.36, 0, 0.01], muzzle: [0.8, 0, 0.05], kick: 0.08,
    parts: [[-0.03, -0.018, -0.09, 0.02, 0.018, 0, DARK], [-0.3, -0.022, -0.07, -0.06, 0.022, 0.05, PALE], [-0.06, -0.024, 0, 0.42, 0.024, 0.065, PALE],
      [0.42, -0.011, 0.035, 0.8, 0.011, 0.058, DARK], [0.02, -0.015, 0.085, 0.2, 0.015, 0.115, DARK]] },
  heavy: { hold: "long", fore: [0.32, 0.02, -0.02], muzzle: [0.72, 0, 0.04], kick: 0.035,
    parts: [[-0.03, -0.02, -0.1, 0.02, 0.02, 0, DARK], [-0.28, -0.025, -0.06, -0.08, 0.025, 0.05, MID], [-0.08, -0.04, -0.01, 0.36, 0.04, 0.09, MID],
      [0.36, -0.018, 0.02, 0.72, 0.018, 0.06, DARK], [0.07, -0.05, -0.17, 0.21, 0.06, -0.01, PALE]] },
  minigun: { hold: "long", fore: [0.26, 0.02, 0.09], muzzle: [0.8, 0, 0.02], kick: 0.02,
    parts: [[-0.3, -0.07, -0.08, 0.24, 0.07, 0.09, MID], [0.24, -0.05, -0.04, 0.8, -0.015, -0.005, DARK], [0.24, 0.015, -0.04, 0.8, 0.05, -0.005, DARK],
      [0.24, -0.018, 0.03, 0.8, 0.018, 0.065, DARK], [0.6, -0.06, -0.05, 0.64, 0.06, 0.075, PALE], [-0.2, 0.07, -0.16, 0.06, 0.2, 0.02, PALE]] },
  launcher: { hold: "shoulder", fore: [0.2, 0.02, 0], muzzle: [0.62, 0, 0.11], kick: 0.14,
    parts: [[-0.03, -0.02, -0.09, 0.02, 0.02, 0.05, DARK], [-0.55, -0.055, 0.05, 0.6, 0.055, 0.16, MID], [-0.62, -0.075, 0.03, -0.5, 0.075, 0.18, DARK],
      [0.5, -0.07, 0.035, 0.62, 0.07, 0.175, DARK], [0.05, 0.055, 0.12, 0.15, 0.09, 0.2, PALE]] },
  grenade: { hold: "throw", parts: [[-0.04, -0.04, -0.03, 0.04, 0.04, 0.07, DARK], [-0.015, -0.015, 0.07, 0.03, 0.015, 0.1, PALE]] },
  rock: { hold: "throw", parts: [[-0.05, -0.045, -0.035, 0.05, 0.045, 0.05, PALE]] }
};

/** Draw a weapon given its grip position and axes (forward, left, up). */
export function drawWeapon(batch, model, o, x, y, z) {
  for (const [x0, y0, z0, x1, y1, z1, color] of MODELS[model].parts) {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    batch.add("cube", x.map(v => v * (x1 - x0)), y.map(v => v * (y1 - y0)), z.map(v => v * (z1 - z0)),
      [0, 1, 2].map(a => o[a] + x[a] * mx + y[a] * my + z[a] * z0), color, KIND.solid);
  }
}
