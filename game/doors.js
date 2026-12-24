// Doors that slide by themselves. For each kind: the letter of its sound in Fallout 2, seconds to open, and from how far along their way it opens for people.
const DOORS = {
  sluice: { sound: "a", time: 0.6, reach: 2.2 },     // the vaults' own doors
  lifting: { sound: "k", time: 0.7, reach: 2.2 },    // elevators
  armored: { sound: "o", time: 1.2, reach: 4 }       // Vault 13's outer door
};
export const DOOR_SOUNDS = Object.values(DOORS).flatMap(d => ["o", "c"].map(way => `s${way}doors${d.sound}`));   // opening and closing

const middle = d => d.dir === "v" ? [d.i + 0.1, d.j + 1] : [d.i + 1, d.j + 0.1];

/** Does the way ahead of someone lead through a door, no farther off than its reach? */
function headed(d, { pos, path }) {
  const v = d.dir === "v", line = v ? d.i + 0.1 : d.j + 0.1, from = v ? d.j : d.i, [n, along] = v ? [0, 1] : [1, 0];
  let a = pos, left = DOORS[d.name].reach;
  for (const b of path) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if ((a[n] - line) * (b[n] - line) < 0) {
      const t = (line - a[n]) / (b[n] - a[n]), at = a[along] + (b[along] - a[along]) * t;
      if (at > from && at < from + 2 && t * length <= left) return true;
    }
    if ((left -= length) <= 0) return false;
    a = b;
  }
  return false;
}

/** Move the doors along. They open for whoever goes through, and stay so while anyone stands or lies in them. heard(name, pos) for each that starts to move. */
export function slideDoors(doors, bodies, dt, heard) {
  for (const d of doors) {
    const [x, y] = middle(d), near = d.opening ? 1.1 : 0.9;   // so that it can't waver
    const open = bodies.some(c => Math.hypot(c.pos[0] - x, c.pos[1] - y) < near || (c.up && headed(d, c)));
    if (open !== !!d.opening) { d.opening = open; heard(`s${open ? "o" : "c"}doors${DOORS[d.name].sound}`, [x, y]); }
    d.open = Math.min(1, Math.max(0, d.open + (open ? dt : -dt) / DOORS[d.name].time));
  }
}
