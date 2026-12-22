import { KIND } from "../engine/renderer.js";

/**
 * Weapon table. Guns: damage per hit, cooldown in seconds, spread in radians (halved by crouching, less again prone).
 * grip and fore are where the hands go and muzzle the tip, along the weapon's own axis (x forward, z up).
 */
export const WEAPONS = [
  { id: "pistol", name: "Pistol", mode: "gun", damage: 34, cooldown: 0.28, spread: 0.014, kick: 0.05, fore: [-0.01, 0.03, -0.03], muzzle: [0.17, 0, 0.05] },
  { id: "rifle", name: "Rifle", mode: "gun", damage: 100, cooldown: 0.95, spread: 0.003, kick: 0.09, fore: [0.36, 0, 0.01], muzzle: [0.8, 0, 0.05] },
  { id: "mg", name: "Machine Gun", mode: "gun", auto: true, damage: 20, cooldown: 0.085, spread: 0.034, kick: 0.035, fore: [0.32, 0.02, -0.02], muzzle: [0.72, 0, 0.04] },
  { id: "launcher", name: "Rocket Launcher", mode: "rocket", cooldown: 1.6, spread: 0.004, kick: 0.14, fore: [0.2, 0.02, 0], muzzle: [0.62, 0, 0.11] },
  { id: "grenade", name: "Grenade", mode: "throw", cooldown: 0.9, range: 22 }
];

const DARK = [0.2, 0.2, 0.21], MID = [0.32, 0.32, 0.33], PALE = [0.5, 0.5, 0.5];
// Grey-box parts: [x0, y0, z0, x1, y1, z1, colour] in the weapon's own space, grip at the origin
const PARTS = {
  pistol: [[-0.03, -0.015, -0.09, 0.02, 0.015, 0.02, DARK], [-0.04, -0.018, 0.02, 0.17, 0.018, 0.075, MID]],
  rifle: [[-0.03, -0.018, -0.09, 0.02, 0.018, 0, DARK], [-0.3, -0.022, -0.07, -0.06, 0.022, 0.05, PALE], [-0.06, -0.024, 0, 0.42, 0.024, 0.065, PALE],
    [0.42, -0.011, 0.035, 0.8, 0.011, 0.058, DARK], [0.02, -0.015, 0.085, 0.2, 0.015, 0.115, DARK]],
  mg: [[-0.03, -0.02, -0.1, 0.02, 0.02, 0, DARK], [-0.28, -0.025, -0.06, -0.08, 0.025, 0.05, MID], [-0.08, -0.04, -0.01, 0.36, 0.04, 0.09, MID],
    [0.36, -0.018, 0.02, 0.72, 0.018, 0.06, DARK], [0.07, -0.05, -0.17, 0.21, 0.06, -0.01, PALE], [0.56, -0.07, -0.1, 0.58, -0.04, 0.03, DARK], [0.56, 0.04, -0.1, 0.58, 0.07, 0.03, DARK]],
  launcher: [[-0.03, -0.02, -0.09, 0.02, 0.02, 0.05, DARK], [-0.55, -0.055, 0.05, 0.6, 0.055, 0.16, MID], [-0.62, -0.075, 0.03, -0.5, 0.075, 0.18, DARK],
    [0.5, -0.07, 0.035, 0.62, 0.07, 0.175, DARK], [0.05, 0.055, 0.12, 0.15, 0.09, 0.2, PALE]],
  grenade: [[-0.04, -0.04, -0.03, 0.04, 0.04, 0.07, DARK], [-0.015, -0.015, 0.07, 0.03, 0.015, 0.1, PALE]]
};

/** Draw a weapon given its grip position and axes (forward, left, up). */
export function drawWeapon(batch, id, o, x, y, z) {
  for (const [x0, y0, z0, x1, y1, z1, color] of PARTS[id]) {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    batch.add("cube", x.map(v => v * (x1 - x0)), y.map(v => v * (y1 - y0)), z.map(v => v * (z1 - z0)),
      [0, 1, 2].map(a => o[a] + x[a] * mx + y[a] * my + z[a] * z0), color, KIND.solid);
  }
}
