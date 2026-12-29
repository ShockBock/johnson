import { World, STOREY, LINTEL, SILL, WINDOW_TOP } from "../engine/world.js";
import { KIND, wallKind } from "../engine/renderer.js";
import { rng } from "../engine/math.js";

const HIGH = STOREY, TILED = { height: HIGH, tiled: true };   // the walls of vaults are tiles, as high as the rock they are cut from: nothing is built on top
const NARROWEST = 6;    // the least a room or corridor may measure, in cells
const ROCK = 24;        // cells of rock round the vault
const DOORS = {          // the wall around each kind of door, and what moves in it
  lifting: ["vault_wall_door_sluice", "vault_door_lifting"], armored: ["vault_wall_door_sluice", "vault_door_leaf_armored"], elevator: ["elevator_doorway", "elevator_door_left", "elevator_door_right"]
};
const SHAFT = [4, 3];    // cells an elevator takes up, as in Vault 13: behind its doorway the car on 2 by 2, and machinery on the far walls
const MACHINES = { h: ["duct", "conduits", "hood", "plain"], v: ["angle_meter", "control", "junction"] };   // from west to east, and from south to north
// What stands in a shaft, as boxes [x from, to, y from, to, z from, to] from its near corner: the lip around the doorway, the car with its roof, and the ducts on the far wall
export const LIP = [[1.2, 1.3, -0.17, 0, 0, 1.95], [2.7, 2.8, -0.17, 0, 0, 1.95], [1.3, 2.7, -0.17, 0, 1.85, 1.95]];
export const CAR = [[1.14, 2.86, 1.815, 1.86, 0, 1.92], [1.14, 1.185, 0.205, 1.815, 0, 1.92], [2.815, 2.86, 0.205, 1.815, 0, 1.92], [1.185, 1.3, 0.205, 0.25, 0, 1.92], [2.7, 2.815, 0.205, 0.25, 0, 1.92], [1.3, 2.7, 0.205, 0.25, 1.85, 1.92],
  [1.14, 2.86, 0.205, 1.86, 1.92, 2.1], [1.34, 2.66, 0.405, 1.66, 2.1, 2.24]];
export const DUCTS = [[0.34, 0.72, 2.8, 3, 0.86, 1.86], [2.34, 2.82, 2.61, 2.87, 0, 1.44], [2.34, 2.82, 2.61, 3, 1.44, 1.84]];
const WINDOWS = [5, 3, 2];
const BROWN = [1.25, 1, 0.8], WHITE = [1, 1, 1];

// Plain walls most of all, and some of what suits each kind of room
const WALLS = {
  corridor: ["standard", "standard", "standard", "double", "ventilation", "junction_box"], entrance: ["double", "double", "standard", "ventilation"], airlock: ["double", "technical_panel"],
  quarters: ["standard", "standard", "double", "ventilation"], command: ["standard", "technical_panel", "junction_box", "double"], lab: ["standard", "technical_panel", "ventilation"],
  reactor: ["technical_panel", "junction_box", "ventilation", "double"], storage: ["double", "standard", "junction_box"], any: ["standard", "standard", "double", "ventilation"]
};
const GRIDS = ["quarters", "hall", "reactor", "lounge"], COLUMNS = ["corridor", "hall", "reactor"];

/* ---- the plan ---- */

/**
 * Rooms and corridors as rectangles, and what joins them. The rules are those the vaults of Fallout 2 share:
 * - one compact plan cut out of solid rock, that hangs together by its corridors;
 * - in from the cave through a long narrow corridor behind the vault door, watched from a guard room with a window, the clinic across from it;
 * - quarters in a block of two parallel corridors, equal apartments along both outer sides, and between them the elevator, washrooms and
 *   stores, with gaps that link the corridors;
 * - a wide main corridor with columns, workrooms of all sizes along it, behind windows, and the largest for meals;
 * - it ends in a lounge, and off that, out of line, lies the reactor.
 */
function plan(R) {
  const areas = [], links = [];
  const add = (kind, x0, y0, x1, y1) => { const a = { id: areas.length + 1, kind, rects: [[x0, y0, x1, y1]] }; areas.push(a); return a; };
  const link = (a, b, ...how) => { for (const h of how) links.push({ a: a.id, b: b.id, how: h }); };
  const wide = NARROWEST, unit = R.int(6, 7), length = unit * R.int(4, 5), deep = R.int(6, 7), middle = R.int(6, 7);

  // Quarters
  const lane = [deep, deep + wide + middle];
  const halls = add("corridor", 0, lane[0], length, lane[0] + wide);
  halls.rects.push([0, lane[1], length, lane[1] + wide]);
  for (const y of [0, lane[1] + wide]) for (let x = 0; x < length; x += unit) link(halls, add("quarters", x, y, x + unit, y + deep), "lifting");
  const m0 = lane[0] + wide, m1 = lane[1], spare = length - 3 * wide, first = spare >= 2 * wide ? R.int(wide, spare - wide) : spare;
  const gap = x => halls.rects.push([x, m0, x + wide, m1]);
  link(halls, add("washroom", 0, m0, first, m1), "lifting");
  gap(first);
  const elevator = add("elevator", first + wide, m0, first + 2 * wide, m1);
  link(halls, elevator, "elevator");
  gap(first + 2 * wide);
  if (spare > first) link(halls, add("storage", first + 3 * wide, m0, length, m1), "lifting");

  // The way in
  const y = R.pick(lane), long = R.int(11, 15), entrance = add("entrance", -long, y, 0, y + wide), airlock = add("airlock", -long - wide, y, -long, y + wide);
  link(halls, entrance, "lifting");
  link(entrance, airlock, "armored");
  const sides = R.chance(0.5) ? ["guards", "clinic"] : ["clinic", "guards"];
  link(entrance, add(sides[0], -R.int(7, 10), y - R.int(6, 7), 0, y), "lifting", "window");
  link(entrance, add(sides[1], -R.int(7, 10), y + wide, 0, y + wide + R.int(6, 7)), "lifting", "window");

  // Work
  const x1 = length + R.int(24, 32), top = lane[0], low = top + wide, rooms = [];
  halls.rects.push([length, top, x1, low]);
  for (const side of [0, 1]) {
    const depth = R.int(7, 11);
    for (let x = length; x < x1;) {
      const left = x1 - x, w = left < 14 ? left : Math.min(R.int(7, 13), left - 7);
      rooms.push(add("office", x, side ? low : top - depth, x + w, side ? low + depth : top));
      x += w;
    }
  }
  const size = a => { const [x0, y0, x2, y2] = a.rects[0]; return (x2 - x0) * (y2 - y0); };
  rooms.sort((a, b) => size(b) - size(a));
  ["hall", "command", "lab", "armory", "storage"].forEach((kind, i) => { if (rooms[i]) rooms[i].kind = kind; });
  for (const a of rooms) link(halls, a, "lifting", ...(["armory", "storage"].includes(a.kind) ? [] : a.kind === "hall" ? ["lifting", "window"] : ["window"]));
  const up = R.int(0, 3), down = R.int(up ? 0 : 1, 3), x2 = x1 + R.int(8, 10), lounge = add("lounge", x1, top - up, x2, low + down);
  link(halls, lounge, "open");
  const big = R.int(10, 12), from = R.int(top - up - big + 7, low + down - 7), reactor = add("reactor", x2, from, x2 + big, from + big), control = add("control", x2, from + big, x2 + R.int(7, big), from + big + R.int(6, 7));
  link(lounge, reactor, "armored");
  link(reactor, control, "lifting", "window");
  return { areas, links, airlock };
}

/** Turn the plan some way round, and move it so that it has rock on all sides. */
function turn(R, areas) {
  const flipX = R.chance(0.5), flipY = R.chance(0.5), swap = R.chance(0.5);
  const rects = areas.flatMap(a => a.rects);
  for (const r of rects) {
    let [x0, y0, x1, y1] = r;
    if (flipX) [x0, x1] = [-x1, -x0];
    if (flipY) [y0, y1] = [-y1, -y0];
    r.splice(0, 4, ...(swap ? [y0, x0, y1, x1] : [x0, y0, x1, y1]));
  }
  const at = [0, 1].map(k => Math.min(...rects.map(r => r[k])) - ROCK);
  for (const r of rects) for (let k = 0; k < 4; k++) r[k] -= at[k & 1];
  return [2, 3].map(k => Math.max(...rects.map(r => r[k])) + ROCK);
}

/** The shaft in the block set aside for it, with corridors all round: its door is always to the south, where the camera sees it. The rest is rock. */
function dig(elevator) {
  const [r] = elevator.rects, x = r[0] + Math.floor((r[2] - r[0] - SHAFT[0]) / 2);
  r.splice(0, 4, x, r[1], x + SHAFT[0], r[1] + SHAFT[1]);
}

/* ---- things in the rooms ---- */

// Boxes [along the wall from, to, out from it from, to, z from, to, color, glows?] on `size` cells [along, out]. Loose ones stand clear of the walls
const STEEL = [0.5, 0.54, 0.56], DARK = [0.28, 0.3, 0.32], PALE = [0.86, 0.87, 0.84], CLOTH = [0.5, 0.42, 0.3], SCREEN = [0.35, 0.95, 0.5];
export const THINGS = {
  bed: { size: [2, 1], boxes: [[0.05, 1.95, 0, 0.7, 0, 0.3, STEEL], [0.1, 1.9, 0.04, 0.66, 0.3, 0.45, CLOTH], [0.14, 0.5, 0.1, 0.6, 0.45, 0.54, PALE]] },
  cot: { size: [2, 1], boxes: [[0.05, 1.95, 0, 0.7, 0, 0.55, STEEL], [0.1, 1.9, 0.04, 0.66, 0.55, 0.68, PALE]] },
  locker: { size: [1, 1], boxes: [[0.05, 0.49, 0, 0.5, 0, 1.75, STEEL], [0.51, 0.95, 0, 0.5, 0, 1.75, STEEL]] },
  console: { size: [2, 1], boxes: [[0.05, 1.95, 0, 0.65, 0, 0.8, DARK], [0.05, 1.95, 0, 0.3, 0.8, 1.3, STEEL], [0.2, 0.85, 0.3, 0.32, 0.88, 1.22, SCREEN, true], [1.15, 1.8, 0.3, 0.32, 0.88, 1.22, SCREEN, true]] },
  mainframe: { size: [1, 1], boxes: [[0.05, 0.95, 0, 0.65, 0, 1.8, DARK], [0.2, 0.8, 0.65, 0.67, 1.3, 1.4, [0.95, 0.3, 0.2], true]] },
  sink: { size: [1, 1], boxes: [[0.35, 0.65, 0, 0.3, 0, 0.7, PALE], [0.2, 0.8, 0, 0.5, 0.7, 0.86, PALE]] },
  boxes: { size: [1, 1], boxes: [[0.1, 0.9, 0, 0.7, 0, 0.7, CLOTH], [0.2, 0.75, 0.05, 0.6, 0.7, 1.15, CLOTH]] },
  shelf: { size: [2, 1], boxes: [[0.05, 1.95, 0, 0.55, 0, 0.1, STEEL], [0.05, 1.95, 0, 0.55, 0.75, 0.8, STEEL], [0.05, 1.95, 0, 0.55, 1.5, 1.55, STEEL], [0.05, 0.1, 0, 0.55, 0, 1.55, STEEL], [1.9, 1.95, 0, 0.55, 0, 1.55, STEEL],
    [0.2, 0.8, 0.05, 0.5, 0.1, 0.55, CLOTH], [1, 1.7, 0.05, 0.5, 0.8, 1.2, CLOTH]] },
  desk: { loose: true, size: [2, 1], boxes: [[0.1, 1.9, 0.15, 0.85, 0.7, 0.76, CLOTH], [0.15, 0.6, 0.2, 0.8, 0, 0.7, STEEL], [1.75, 1.85, 0.2, 0.8, 0, 0.7, STEEL], [0.7, 1.2, 0.5, 0.75, 0.76, 1.15, STEEL]] },
  table: { loose: true, size: [2, 3], boxes: [[0.05, 1.95, 1.05, 1.95, 0.7, 0.76, STEEL], [0.8, 1.2, 1.3, 1.7, 0, 0.7, DARK], [0.1, 1.9, 0.45, 0.8, 0.38, 0.45, CLOTH], [0.3, 1.7, 0.55, 0.7, 0, 0.38, DARK],
    [0.1, 1.9, 2.2, 2.55, 0.38, 0.45, CLOTH], [0.3, 1.7, 2.3, 2.45, 0, 0.38, DARK]] },
  reactor: { loose: true, size: [4, 3], boxes: [[0.1, 3.9, 0.3, 2.7, 0, 0.3, DARK], [0.5, 3.5, 0.7, 2.3, 0.3, 1.5, STEEL], [0.8, 3.2, 0.95, 2.05, 1.5, 1.75, STEEL], [1.1, 1.3, 0.66, 2.34, 0.5, 1.3, [1, 0.62, 0.2], true], [1.9, 2.1, 0.66, 2.34, 0.5, 1.3, [1, 0.62, 0.2], true],
    [2.7, 2.9, 0.66, 2.34, 0.5, 1.3, [1, 0.62, 0.2], true]] }
};
/** Furniture on the cells from i, j on, with its back to a side, s, n, w or e. Loose things have none, but are turned the same way: {cells: [i, j][], boxes: as World.props}. */
export function furniture(name, side, i, j) {
  const { size: [n, out], boxes, loose } = THINGS[name], flat = side === "s" || side === "n", [sx, sy] = flat ? [n, out] : [out, n], back = loose ? 0 : side === "s" || side === "w" ? 0.24 : 0.05;
  return {
    cells: Array.from({ length: sx * sy }, (_, k) => [i + k % sx, j + Math.floor(k / sx)]),
    boxes: boxes.map(([a0, a1, o0, o1, z0, z1, color, glow]) => {
      const lo = o0 + back, hi = o1 + back;
      return { z0, z1, color, glow: !!glow, ...(side === "s" ? { x0: i + a0, x1: i + a1, y0: j + lo, y1: j + hi } : side === "n" ? { x0: i + a0, x1: i + a1, y0: j + 1 - hi, y1: j + 1 - lo }
        : side === "w" ? { x0: i + lo, x1: i + hi, y0: j + a0, y1: j + a1 } : { x0: i + 1 - hi, x1: i + 1 - lo, y0: j + a0, y1: j + a1 }) };
    })
  };
}
/** What a column before a wall takes up: [out from the wall, from the middle to either side, z from, to]. */
export const COLUMN = [[0.42, 0.25, 0, 0.22], [0.26, 0.25, 0.22, 0.5], [0.17, 0.25, 0.5, 1.66], [0.37, 0.34, 1.66, HIGH]];
export const columnBoxes = (dir, i, j) => COLUMN.map(([out, half, z0, z1]) => ({ z0, z1, ...(dir === "v" ? { x0: i - out, x1: i, y0: j + 0.5 - half, y1: j + 0.5 + half } : { x0: i + 0.5 - half, x1: i + 0.5 + half, y0: j - out, y1: j }) }));

// What each kind of room gets, as far as there is room, and who is in it: [kind of person, from, to]
const ROOMS = {
  quarters: { things: ["bed", "locker", "desk"], people: [["dweller", 0, 1]] },
  washroom: { things: ["sink", "sink", "sink", "locker"], people: [["dweller", 0, 1]] },
  storage: { things: ["shelf", "shelf", "boxes", "boxes", "boxes"], people: [["dweller", 0, 1]] },
  guards: { things: ["console", "locker", "locker"], people: [["security", 1, 2]] },
  clinic: { things: ["cot", "cot", "sink", "locker"], people: [["dweller", 1, 2]] },
  hall: { things: ["table", "table", "table", "table", "shelf"], people: [["dweller", 3, 5]] },
  command: { things: ["console", "console", "console", "desk", "mainframe"], people: [["dweller", 1, 2], ["security", 1, 1]] },
  lab: { things: ["mainframe", "mainframe", "console", "console", "desk"], people: [["dweller", 1, 2]] },
  armory: { things: ["locker", "locker", "locker", "shelf", "boxes"], people: [["security", 1, 1]] },
  office: { things: ["desk", "desk", "console", "locker"], people: [["dweller", 1, 2]] },
  lounge: { things: ["table", "console"], people: [["dweller", 1, 3]] },
  control: { things: ["console", "console", "mainframe"], people: [["dweller", 1, 1]] },
  reactor: { things: ["reactor", "mainframe", "mainframe", "mainframe"], people: [["dweller", 1, 1]] },
  corridor: { things: [], people: [["dweller", 3, 5], ["security", 1, 1]] }
};

/* ---- building it ---- */

const cellsOf = a => a.rects.flatMap(([x0, y0, x1, y1]) => Array.from({ length: (x1 - x0) * (y1 - y0) }, (_, k) => [x0 + k % (x1 - x0), y0 + Math.floor(k / (x1 - x0))]));

/**
 * A vault of one level. Returns {world, spawn, people, areas: {id, kind, rects}[], area: the area of each cell, 0 for rock,
 * tiles: {name, x, y, turns, kind, tint}[] to draw, things: {name, side, i, j}[], the furniture}. The world's doors have {name, leaves} for theirs.
 */
export function makeVault(seed) {
  const R = rng(seed), { areas, links, airlock } = plan(R), [w, h] = turn(R, areas), elevator = areas.find(a => a.kind === "elevator"), world = new World(w, h), area = new Uint8Array(w * h);
  const areaAt = (i, j) => world.inside(i, j) ? area[world.cell(i, j)] : 0, shuffle = list => { for (let i = list.length - 1; i > 0; i--) { const k = R.int(0, i); [list[i], list[k]] = [list[k], list[i]]; } return list; };
  dig(elevator);
  for (const a of areas) for (const [x0, y0, x1, y1] of a.rects) for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) area[world.cell(i, j)] = a.id;
  for (let c = 0; c < w * h; c++) world.solid[c] = area[c] ? 0 : 1;

  // A wall wherever two areas meet, unless they are open to each other
  const pair = (a, b) => Math.min(a, b) + ":" + Math.max(a, b), open = new Set(links.filter(l => l.how === "open").map(l => pair(l.a, l.b))), borders = new Map();
  for (let j = 1; j < h; j++) for (let i = 1; i < w; i++) for (const [dir, i1, j1] of [["v", i - 1, j], ["h", i, j - 1]]) {
    const a = areaAt(i, j), b = areaAt(i1, j1), key = pair(a, b);
    if (a === b || open.has(key)) continue;
    world.setEdge(dir, i, j, TILED);
    if (!borders.has(key)) borders.set(key, []);
    borders.get(key).push([dir, i, j]);
  }

  const taken = (i, j) => world.taken[world.cell(i, j)];
  const used = new Set(), pockets = new Set(), keep = new Uint8Array(w * h), tiles = [];   // edges with something in them, those that doors slide into, and cells to keep clear
  const things = [];
  const step = ([dir, i, j], k) => dir === "v" ? [dir, i, j + k] : [dir, i + k, j];
  /** The stretches of n edges in a border with nothing in them yet nor a post in their way, and `more` of wall at both ends. */
  const stretches = (border, n, more) => {
    const has = new Set(border.map(String));
    return border.filter(e => {
      for (let k = -more; k < n + more; k++) { const at = step(e, k); if (!has.has(String(at)) || used.has(String(at)) || pockets.has(String(at)) || (k >= 0 && k < n && world.post(at[1], at[2]))) return false; }
      return true;
    });
  };
  const TURNS = { h: 3, v: 2 };   // a south wall and a west wall
  const put = (name, [dir, i, j], n = 1, kind = dir === "h" ? KIND.wallX : KIND.wallY) =>   // a tile's first cell is at the left, seen from the front
    tiles.push({ name, x: i + 0.5, y: j + (dir === "v" ? n - 0.5 : 0.5), turns: TURNS[dir], kind, tint: WHITE });
  const cut = (e, n, more, kind, boxes, mid) => {
    for (let k = 0; k < n; k++) world.setEdge(...step(e, k), { ...TILED, kind, boxes: boxes(k), mid });
    for (let k = -more; k < n + more; k++) (k >= 0 && k < n ? used : pockets).add(String(step(e, k)));
  };

  for (const { a, b, how } of links.filter(l => l.how !== "open" && l.how !== "window")) {
    const more = how === "armored" ? 2 : 1, [ex, ey] = elevator.rects[0], spots = how === "elevator" ? [["h", ex + 1, ey]] : stretches(borders.get(pair(a, b)), 2, more);
    if (!spots.length) continue;   // no room for a second door
    const [dir, i, j] = R.pick(spots), e = [dir, i, j];
    cut(e, 2, more, "door", k => [k ? [0.7, 1, 0, LINTEL] : [0, 0.3, 0, LINTEL], [0, 1, LINTEL, HIGH]], dir === "v" ? [i + 0.1, j + 1] : [i + 1, j + 0.1]);
    put(DOORS[how][0], e, 2);
    for (let k = 0; k < 2; k++) for (const back of [0, 1]) { const [, x, y] = step(e, k); keep[world.cell(x - (dir === "v" ? back : 0), y - (dir === "h" ? back : 0))] = 1; }
    world.doors.push({ dir, i, j, open: 0, name: how, leaves: DOORS[how].slice(1) });
  }
  for (const { a, b } of links.filter(l => l.how === "window")) {
    for (const n of WINDOWS) {
      const spots = stretches(borders.get(pair(a, b)), n, 0);
      if (!spots.length) continue;
      const e = R.pick(spots), above = [[0, 1, 0, SILL], [0, 1, WINDOW_TOP, HIGH]];
      cut(e, n, 0, "window", k => k === 0 ? [[0, 0.7, 0, HIGH], [0.7, 1, 0, SILL], [0.7, 1, WINDOW_TOP, HIGH]] : k === n - 1 ? [[0.3, 1, 0, HIGH], [0, 0.3, 0, SILL], [0, 0.3, WINDOW_TOP, HIGH]] : above);
      put("vault_window_" + n, e, n);
      break;
    }
  }

  // The elevator: its car, of which only the roof opens up around the player, no room to walk beside it, and a button in the corridor
  {
    const [x0, y0, x1, y1] = elevator.rects[0], x = x0 + 3.5, y = y0 - 0.15;
    put("elevator_car", ["h", x0 + 1, y0], 2, KIND.solid); put("elevator_car_roof", ["h", x0 + 1, y0], 2, KIND.wall);
    for (const [a, b, c, d, z0, z1] of [...LIP, ...CAR, ...DUCTS]) world.props.push({ x0: x0 + a, x1: x0 + b, y0: y0 + c, y1: y0 + d, z0, z1 });
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) if (i === x0 || i === x1 - 1 || j === y1 - 1) world.taken[world.cell(i, j)] = 1;
    tiles.push({ name: "vault_button", x, y, turns: TURNS.h, kind: KIND.solid, tint: WHITE });
    world.props.push({ x0: x - 0.1, x1: x + 0.1, y0: y - 0.1, y1: y + 0.1, z0: 0, z1: 1.16 });
    claim(areas[areaAt(x0 + 3, y0 - 1) - 1], [[x0 + 3, y0 - 1]]);
  }

  // The walls that are left. Their good side is that toward the camera, so the room in front says what they look like
  const kindAt = (i, j) => areas[areaAt(i, j) - 1]?.kind;
  const front = ([dir, i, j]) => dir === "v" ? [i - 1, j] : [i, j - 1], plain = e => world.edge(...e) && !used.has(String(e)) && !world.post(e[1], e[2]);
  const machine = e => kindAt(...front(e)) === "elevator" && `elevator_wall_${MACHINES[e[0]][e[0] === "h" ? e[1] - elevator.rects[0][0] : e[2] - elevator.rects[0][1]]}`;   // the wall that belongs there, if it is a far wall of the shaft
  const rock = e => world.solid[world.cell(e[1], e[2])] ? "_rock" : "", wallKindOf = e => rock(e) ? KIND.wall : undefined;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = world.cell(i, j), solid = world.solid[c], V = world.edge("v", i, j), H = world.edge("h", i, j), post = world.post(i, j);
    if (!solid) tiles.push({ name: kindAt(i, j) === "elevator" ? "elevator_floor" : "vault_floor", x: i + 0.5, y: j + 0.5, turns: R.int(0, 3), kind: KIND.solid, tint: kindAt(i, j) === "quarters" ? BROWN : WHITE });
    const more = solid ? "_rock" : "", kind = solid ? KIND.wall : undefined;
    if (V && H) { put((machine(["v", i, j]) || "vault_wall_angle_internal") + more, ["v", i, j], 1, solid ? KIND.wall : wallKind({ run: post.run })); continue; }
    if (post) put("vault_wall_angle_external" + (V || H ? "" : more), ["v", i, j], 1, solid ? KIND.wall : wallKind({ run: post.run }));
    if (post && V) put("vault_wall_short" + more, ["v", i, j], 1, kind);
    if (post && H) put((machine(["h", i, j]) || "vault_wall_short_left") + more, ["h", i, j], 1, kind);
    if (solid && !V && !H && !post) tiles.push({ name: "caves_solid" + R.pick(["", "_2", "_3", "_4"]), x: i + 0.5, y: j + 0.5, turns: R.int(0, 3), kind: KIND.wall, tint: WHITE });
    for (const e of [V && ["v", i, j], H && ["h", i, j]]) {
      if (!e || !plain(e)) continue;
      if (machine(e)) { put(machine(e) + more, e, 1, kind); continue; }
      const [fi, fj] = front(e), before = kindAt(fi, fj), cell = world.cell(fi, fj);
      if (COLUMNS.includes(before) && (e[0] === "v" ? j : i) % 5 === 2 && !keep[cell] && !taken(fi, fj) && !world.edge("v", fi, fj) && !world.edge("h", fi, fj) && !world.post(fi, fj) && claim(areas[areaAt(fi, fj) - 1], [[fi, fj]])) {
        put("vault_wall_column" + more, e, 1, kind);
        world.props.push(...columnBoxes(...e));
        used.add(String(e));
        continue;
      }
      const next = step(e, 1);
      if (GRIDS.includes(before) && R.chance(0.3) && plain(next) && rock(next) === rock(e) && areaAt(...front(next)) === areaAt(fi, fj)) {   // a pair, left and right as seen from the front
        const [left, right] = e[0] === "h" ? [e, next] : [next, e];
        put("vault_wall_grid_left" + more, left, 1, wallKindOf(e)); put("vault_wall_grid_right" + more, right, 1, wallKindOf(e));
        used.add(String(e)); used.add(String(next));
        continue;
      }
      put("vault_wall_" + (before ? R.pick(WALLS[before] ?? WALLS.any) : "standard") + more, e, 1, kind);
    }
  }

  for (const a of areas) for (const name of ROOMS[a.kind]?.things ?? []) furnish(a, name);
  world.build();

  const people = [];
  for (const a of areas) for (const [kind, from, to] of ROOMS[a.kind]?.people ?? []) {
    let n = R.int(from, to);
    for (const [i, j] of shuffle(cellsOf(a))) {
      if (!n) break;
      const x = i + 0.5, y = j + 0.5;
      if (keep[world.cell(i, j)] || !world.empty(i, j) || !world.free(x, y, 0.35) || people.some(p => Math.hypot(p.x - x, p.y - y) < 1.5)) continue;
      people.push({ x, y, kind, yaw: R() * Math.PI * 2 });
      n--;
    }
  }
  const [x0, y0, x1, y1] = airlock.rects[0];
  return { world, spawn: [(x0 + x1) / 2 + 0.1, (y0 + y1) / 2 + 0.1], people, areas, area, tiles, things };

  // Stand something along a wall, or loose with a cell free all round, where it leaves every free cell of the room within reach
  function furnish(a, name) {
    const { size: [n, out], loose } = THINGS[name];
    const [x0, y0, x1, y1] = a.rects[0], spots = [];
    for (const side of loose ? ["s", "w"] : ["s", "w", "n", "e"]) {
      const flat = side === "s" || side === "n", [sx, sy] = flat ? [n, out] : [out, n], edge = loose ? 1 : 0;
      for (let j = y0 + edge; j <= y1 - sy - edge; j++) for (let i = x0 + edge; i <= x1 - sx - edge; i++) {
        if (!loose && (side === "s" ? j !== y0 : side === "n" ? j !== y1 - sy : side === "w" ? i !== x0 : i !== x1 - sx)) continue;
        const cells = Array.from({ length: sx * sy }, (_, k) => [i + k % sx, j + Math.floor(k / sx)]);
        if (cells.some(([x, y]) => keep[world.cell(x, y)] || taken(x, y))) continue;
        // Neither in front of a window nor over the post in a near corner
        if (!loose && cells.some(([x, y]) => (flat ? world.edge("v", x, y) : world.edge("h", x, y)) || world.edge(...(side === "s" ? ["h", x, y] : side === "n" ? ["h", x, y + 1] : side === "w" ? ["v", x, y] : ["v", x + 1, y]))?.kind !== "wall")) continue;
        spots.push({ side, i, j, cells });
      }
    }
    const far = R.chance(0.75) ? ({ side }) => side === "n" || side === "e" ? 0 : 1 : () => 0;   // mostly where the camera sees it, not behind a near wall
    for (const { side, i, j, cells } of shuffle(spots).sort((a, b) => far(a) - far(b)).slice(0, 6)) {
      if (!claim(a, cells)) continue;
      world.props.push(...furniture(name, side, i, j).boxes);
      things.push({ name, side, i, j });
      return;
    }
  }

  // Take cells of an area for something, unless that cuts off others
  function claim(a, cells) {
    for (const [x, y] of cells) world.taken[world.cell(x, y)] = 1;
    if (joined(a)) return true;
    for (const [x, y] of cells) world.taken[world.cell(x, y)] = 0;
    return false;
  }
  function joined(a) {
    const free = new Set(cellsOf(a).filter(([i, j]) => !taken(i, j)).map(([i, j]) => world.cell(i, j))), queue = [free.values().next().value];
    free.delete(queue[0]);
    while (queue.length) { const c = queue.pop(); for (const n of [c - 1, c + 1, c - w, c + w]) if (free.delete(n)) queue.push(n); }
    return !free.size;
  }
}
