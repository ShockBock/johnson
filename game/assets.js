import { readSet, CURB } from "./ground.js";
import { THINGS } from "./vault.js";
import { PEOPLE } from "./people.js";
import { WALL, HEAD, SILL, STOREY, LOOKS } from "../engine/walls.js";

/** The sets of tiles. Buildings and curbs are plain for now: the walls in goth_conc and red_brick, and the tiles in curb, are made to an older johnson_prompt_demo.blend. Those of towns come first, so that their maps have the same numbers with or without the rest. */
export const URBAN_SETS = ["desert", "road", "wood_floor", "cement_floor", "low_walls"], VAULT_SETS = ["caves", "vault", "elevator"];
/** All of them. The police station comes with the rest only, as its walls underground have the rock of the caves behind them: a set can't be loaded twice with other numbers. */
export const ALL_SETS = [...URBAN_SETS, ...VAULT_SETS, "police_station"];
const SETS = ALL_SETS, GROUND = new Set(["desert", "road"]), FLOORS = new Set([...GROUND, "wood_floor", "cement_floor"]);

/**
 * All that can stand in a map, by name: {name, label, role, collision and cells, as in the .json of a set, and what else is in there}. The role says what it does in the game:
 * floor (indoor: of a building; ground: it lies at 0 or a step lower, nowhere else; bends: its corners go down with lower ground beside it), rock, wall (span: for a vault's window), entry (a doorway 2 m wide that
 * doors can slide in), corner (both walls of a cell), post, column, button, car, solid (whatever its collision boxes are),
 * fence (a low wall. Its posts have the role above, and both have fence: true),
 * outer: it stands along the +x side of its cell, as the walls of buildings do, `tall` meters high. A corner has the +y side as well, a post the corner between them. opening: "door" or "window",
 * and without textures: block (a wall `tall` meters high, with a look, see LOOKS, and an opening, "door" or "window", if it is a full one; its caps, frames and posts come by themselves), crate, thing (furniture), stairs, person, start.
 */
export const ASSETS = {};

const role = (set, name, a) => {
  if (a.door) return null;   // leaves belong to their doorway
  if (FLOORS.has(set) || /_floor$/.test(name)) return { role: "floor", indoor: set === "wood_floor" || set === "cement_floor", ground: GROUND.has(set), bends: GROUND.has(set) };
  if (set === "low_walls") return { role: /_post/.test(name) ? "post" : "fence", fence: true, tall: WALL.waist };
  if (set === "police_station") return { role: /_column/.test(name) ? "post" : /_corner/.test(name) ? "corner" : "wall", outer: true, tall: /_(tall|rock)$/.test(name) ? STOREY : WALL.full, opening: /_lintel/.test(name) ? "door" : /_window/.test(name) ? "window" : null };
  if (set === "caves") return { role: "rock" };
  if (name === "vault_button") return { role: "button" };
  if (name === "elevator_car") return { role: "car" };
  if (/car_roof|curve|gate/.test(name)) return { role: "solid" };
  if (/_column/.test(name)) return { role: "column" };
  if (/_post|angle_external/.test(name)) return { role: "post" };
  if (/_corner|angle_internal|angle_meter/.test(name)) return { role: "corner" };
  if (/door_sluice|door_lifting|elevator_doorway/.test(name)) return { role: "entry" };
  if (/^vault_window/.test(name)) return { role: "wall", span: a.cells.length };
  return { role: "wall" };
};

const words = (name, set) => { const s = name.replace(set + "_", "").replace(/_/g, " ").replace(/^fence (?=[a-z])/, ""); return s[0].toUpperCase() + s.slice(1); };
(await Promise.all(SETS.map(readSet))).forEach(({ assets }, k) => {
  for (const [name, a] of Object.entries(assets)) {
    const r = role(SETS[k], name, a);
    if (r) ASSETS[name] = { name, set: SETS[k], label: words(name, SETS[k]), rock: name.endsWith("_rock"), ...a, ...r };
  }
});

const add = (name, label, more) => { ASSETS[name] = { name, set: null, label, cells: [[0, 0]], ...more }; };
const F = WALL.full, strip = (a, b, c, d) => [0.3, a, c, 0.5, b, d];
const KINDS = { wall: ["Wall", null, [strip(-0.5, 0.5, 0, F)]], window: ["Window", "window", [strip(-0.5, 0.5, 0, SILL), strip(-0.5, -0.3, SILL, HEAD), strip(0.3, 0.5, SILL, HEAD), strip(-0.5, 0.5, HEAD, F)]], doorway: ["Doorway", "door", [strip(-0.7, -0.5, 0, F), strip(0.5, 0.7, 0, F), strip(-0.5, 0.5, HEAD, F)]] };
for (const look of Object.keys(LOOKS)) for (const [kind, [label, opening, boxes]] of Object.entries(KINDS)) add(`${look}_${kind}`, label, { role: "block", tall: F, look, opening, collision: [boxes] });
add("floor", "Floor", { role: "floor", indoor: true });
add(CURB, "Curb", { role: "floor", ground: true });
for (const [id, tall] of [["05", WALL.low], ["10", WALL.waist]]) add("block_wall_" + id, `Wall ${tall} m`, { role: "block", tall, collision: [[[0.3, -0.5, 0, 0.5, 0.5, tall]]] });
for (const [id, tall] of [["05", WALL.low], ["10", WALL.waist]]) add("block_crate_" + id, `Box ${tall} m`, { role: "crate", tall, collision: [[[-0.4, -0.4, 0, 0.4, 0.4, tall]]] });
add("stairs", "Stairs", { role: "stairs", cells: [[0, 0], [1, 0], [2, 0]] });
for (const [name, t] of Object.entries(THINGS)) add("thing_" + name, words(name, ""), { role: "thing", thing: name, cells: Array.from({ length: t.size[0] * t.size[1] }, (_, k) => [k % t.size[0], Math.floor(k / t.size[0])]) });
for (const [kind, p] of Object.entries(PEOPLE)) add("person_" + kind, p.name, { role: "person", kind, colors: p.colors });
add("start", "Start", { role: "start" });

/** What the editor lists: {title, parts: {title, items: {label, make: what to put in the map}[]}[]}[]. By what things are for, whatever set of textures they are in. */
export const CATALOG = (() => {
  const all = Object.values(ASSETS), items = test => all.filter(test).map(a => ({ label: a.label, make: { t: a.name } })), is = (set, ...roles) => a => a.set === set && roles.includes(a.role) && !a.rock;
  const glass = a => /window/.test(a.name), police = (test, ...roles) => a => a.set === "police_station" && roles.includes(a.role) && test(a), above = a => a.tall === WALL.full, below = a => a.tall === STOREY && !a.rock, solidWall = a => !a.opening, plain = a => !glass(a), solid = set => a => is(set, "wall", "solid", "column")(a), both = (...tests) => a => tests.every(t => t(a)), look = (look, ...kinds) => a => a.look === look && kinds.some(k => a.name === look + "_" + k);
  const looks = (...kinds) => [["Concrete, trimmed", look("concrete", ...kinds)], ["Brick", look("brick", ...kinds)], ["Inside", look("inner", ...kinds)]];
  return [
    ["Floors", [["Plain", a => a.name === "floor"], ["Desert", is("desert", "floor")], ["Road", is("road", "floor")], ["Curb", a => a.name === CURB], ["Wood", is("wood_floor", "floor")], ["Cement", is("cement_floor", "floor")], ["Vault", is("vault", "floor")], ["Elevator", is("elevator", "floor")]]],
    ["Walls", [...looks("wall"), ["Vault", both(solid("vault"), plain)], ["Vault, in rock", a => a.set === "vault" && a.rock && ["wall", "column"].includes(a.role)], ["Elevator", a => is("elevator", "wall")(a)], ["Elevator, in rock", a => a.set === "elevator" && a.rock && a.role === "wall"],
      ["Police station", police(a => above(a) && solidWall(a), "wall")], ["Police station, underground", police(a => below(a) && solidWall(a), "wall")], ["Police station, in rock", police(a => a.rock, "wall")]]],
    ["Corners and posts", [["Vault", a => a.set === "vault" && ["corner", "post"].includes(a.role)], ["Elevator", a => a.set === "elevator" && a.role === "corner"],
      ["Police station", police(above, "corner", "post")], ["Police station, underground", police(below, "corner", "post")], ["Police station, in rock", police(a => a.rock, "corner", "post")]]],
    ["Windows", [...looks("window"), ["Vault", both(solid("vault"), glass)], ["Police station", police(a => a.opening === "window", "wall")]]],
    ["Doors", [...looks("doorway"),
      ["Vault", [{ label: "Lifting door", make: { t: "vault_wall_door_sluice", door: "lifting" } }, { label: "Armored door", make: { t: "vault_wall_door_sluice", door: "armored" } }, { label: "Doorway", make: { t: "vault_wall_door_lifting" } }]],
      ["Elevator", [{ label: "Elevator door", make: { t: "elevator_doorway", door: "elevator" } }]],
      ["Police station", police(a => a.opening === "door", "wall")]]],
    ["Rock", [["Cave", is("caves", "rock")]]],
    ["Cover", [["Fence", a => a.fence], ["Walls", a => a.role === "block" && !a.look], ["Boxes", a => a.role === "crate"]]],
    ["Stairs and elevator", [["Stairs", a => a.role === "stairs"], ["Elevator", a => ["car", "button"].includes(a.role) || a.name === "elevator_car_roof"]]],
    ["Furniture", [["Vault", a => a.role === "thing"]]],
    ["People", [["Start", a => a.role === "start"], ["People", a => a.role === "person"]]]
  ].map(([title, parts]) => ({ title, parts: parts.map(([title, of]) => ({ title, items: Array.isArray(of) ? of : items(of) })) }));
})();
