import { rng } from "../engine/math.js";
import { readSet } from "./ground.js";

const [wood, cement] = await Promise.all(["wood_floor", "cement_floor"].map(readSet));
/** The tiles of each kind of floor: {usual, rare}, names. Rare are broken boards and dirty cement. */
export const FLOORS = { cement: { usual: [], rare: [] } };
for (const [name, a] of Object.entries(wood.assets)) (FLOORS[a.color] ??= { usual: [], rare: [] })[a.broken ? "rare" : "usual"].push(name);
for (const [name, a] of Object.entries(cement.assets)) FLOORS.cement[+a.classic[3] > 4 ? "rare" : "usual"].push(name);   // cmt5000 to cmt8000 are the dirty ones

const WOODS = Object.keys(FLOORS).filter(k => k !== "cement");
const CEMENT = [0.35, 0.12], ODD = 0.18;   // chances: a storey is of cement, on the ground and above; a room is, where the rest is of wood
const RARE = { cement: 0.25, wood: 0.05 };

/**
 * A tile for every cell with a floor indoors: {name, i, j, storey}[]. Each storey of a building has one kind of floor, but for the odd room.
 * They lie as they are, never turned, and never two of the same side by side. rooms, buildings: as in facades.js.
 */
export function layFloors(world, rooms, buildings, seed) {
  const R = rng(seed * 37 + 11), kinds = [], tiles = [];
  for (const { first, last, upper = [] } of buildings) {
    const boards = R.pick(WOODS);
    for (const [k, [a, b]] of [[first, last], ...upper].entries()) {
      const main = R.chance(CEMENT[Math.min(k, 1)]) ? "cement" : boards;
      for (let n = a; n <= b; n++) kinds[n] = R.chance(ODD) ? "cement" : main;
    }
  }
  for (const s of world.storeys) {
    const room = rooms[s.storey], picked = new Array(world.w * world.h);
    for (let j = 0; j < world.h; j++) for (let i = 0; i < world.w; i++) {
      const c = world.cell(i, j), kind = kinds[room?.[c]];
      if (!kind || !s.floored[c]) continue;
      const { usual, rare } = FLOORS[kind], beside = [[-1, 0], [0, -1]].map(([a, b]) => world.inside(i + a, j + b) && picked[world.cell(i + a, j + b)]);
      const odd = rare.length && R.chance(RARE[kind] ?? RARE.wood) && !(kind !== "cement" && beside.some(n => rare.includes(n)));   // broken boards never lie side by side
      const name = picked[c] = R.pick((odd ? rare : usual).filter(n => !beside.includes(n)));
      tiles.push({ name, i, j, storey: s.storey });
    }
  }
  return tiles;
}
