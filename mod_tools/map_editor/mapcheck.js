import { ASSETS } from "../../game/assets.js";
import { toPlace, LEVEL } from "../../game/maps.js";

const LEAST = 4, SHOWN = 100;   // cells: smaller gaps that can't be reached are left alone

/** What may be wrong with a map: {text, at: [x, y, z in steps], or null}[], the worst first. */
export function checkMap(map) {
  let place;
  try { place = toPlace(map); } catch (e) { return [{ text: e.message, at: null }]; }
  const { world, spawn } = place, { w, h, storeys } = world, size = w * h, out = [], say = (text, x, y, z = 0) => out.push({ text, at: [x, y, z] });
  const start = map.objects.find(o => o.t === "start");
  if (!start) out.push({ text: "There is no start. The middle of the map is used.", at: null });
  else if (Math.hypot(spawn[0] - start.x, spawn[1] - start.y) > 1e-3) say("The start is blocked.", start.x, start.y);

  const seen = world.flood(Math.floor(spawn[0]), Math.floor(spawn[1])), role = o => ASSETS[o.t].role;
  for (const o of map.objects) {
    const r = role(o), i = Math.floor(o.x), j = Math.floor(o.y), k = o.z / LEVEL;
    if (r === "stairs") {
      const f = Number.isInteger(k) || o.z === -1 ? world.flights.find(f => f.i === i && f.j === j && f.storey === Math.max(0, k | 0)) : null;
      if (!f) { say("Stairs that aren't on a floor lead nowhere.", o.x, o.y, o.z); continue; }
      const [p, q] = world.steps(f, 3, 3)[0], [a, b] = world.steps(f, -1, -1)[0];
      if (!world.inside(p, q) || !storeys[f.storey + 1].empty(p, q)) say("Stairs with no floor at the top.", o.x, o.y, o.z);
      else if (!world.inside(a, b) || !storeys[f.storey].empty(a, b)) say("Stairs blocked at the foot.", o.x, o.y, o.z);
    } else if (r === "person") {
      const s = Math.max(0, Math.floor(o.z / LEVEL));
      if (!storeys[s]?.empty(i, j)) say(`${ASSETS[o.t].label} has nowhere to stand.`, o.x, o.y, o.z);
    } else if (o.door && o.z > 0) say("Doors slide on the ground floor only.", o.x, o.y, o.z);
  }
  // Places nobody can get to: cells that hang together, but not with the start
  const done = Uint8Array.from(seen);
  for (let n = 0; n < size * storeys.length; n++) {
    const k = Math.floor(n / size), c = n % size;
    if (done[n] || !storeys[k].empty(c % w, Math.floor(c / w))) continue;
    const list = [n];
    done[n] = 1;
    for (let q = 0; q < list.length; q++) {
      const l = Math.floor(list[q] / size), x = list[q] % size % w, y = Math.floor(list[q] % size / w);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const to = world.next(l, x, y, a, b); if (to >= 0 && !done[to]) { done[to] = 1; list.push(to); } }
    }
    const edge = n => { const x = n % size % w, y = Math.floor(n % size / w); return !x || !y || x === w - 1 || y === h - 1; };
    if (list.length < LEAST || list.every(edge)) continue;   // the game's own maps end in a wall, with a strip of ground beyond
    const at = list[list.length >> 1] % size;
    say(`Can't be reached: ${list.length} cells.`, at % w + 0.5, Math.floor(at / w) + 0.5, k * LEVEL);
  }
  return out.slice(0, SHOWN);
}
