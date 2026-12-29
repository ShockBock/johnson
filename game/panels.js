import { PLACES, chanceColor, SKILL } from "./rules.js";
import { ITEMS, CATEGORIES } from "./items.js";
import { Batch } from "../engine/renderer.js";
import { Camera } from "../engine/camera.js";
import { drawBody } from "./rig.js";
import { atEase } from "./stance.js";
import { joints } from "./poses.js";
import { clockText, hourOf, atHour, onDay, dayOf, weekday } from "./sun.js";
import { BUFFS, applyBuff } from "./buffs.js";
import { clamp } from "../engine/math.js";
import { el } from "./dom.js";
import { volumes } from "./title.js";
import { mapList } from "./maplist.js";

/** A small window with a heading. key(code) handles keys while it is open. */
export function panel(title, close, keys, ...inner) {
  return {
    root: el(".screen.dim", { onclick: e => { if (e.target === e.currentTarget) close(); } }, el(".panel.metal", {}, el("h2", {}, title), ...inner)),
    key(code) { if (code === "Escape") close(); else keys[code]?.(); }
  };
}

/* ---- aimed shots ---- */

// The classic layout: four places down each side of the figure, facing us. Next to each, the joints it is tied to the middle of.
const SIDES = [
  [["Head", ["head", "head"], 0.08], ["Eyes", ["head", "head"], 0], ["Right Arm", ["elbowR", "shoulderR"], 0], ["Right Leg", ["kneeR", "hipR"], 0]],
  [["Torso", ["waist", "shoulders"], 0.05], ["Groin", ["pelvis", "pelvis"], -0.03], ["Left Arm", ["elbowL", "shoulderL"], 0], ["Left Leg", ["kneeL", "hipL"], 0]]
];
const FIGURE = { width: 190, height: 270, turn: 0.3 };

/** Pick where to hit: a green wire figure with every place and its chance. */
export function calledShot(game, body, close, pick) {
  const { width, height, turn } = FIGURE, sharp = Math.ceil((window.devicePixelRatio || 1) * 1.6);
  const camera = Object.assign(new Camera(), { fwd: [-1, 0, 0], right: [0, 1, 0], up: [0, 0, 1], focus: [0, 0, 0.88], zoom: 142, width, height });
  const batch = new Batch(), canvas = el("canvas", { width: width * sharp, height: height * sharp });
  const pose = atEase(body.sheet.sex);
  drawBody(batch, pose, { pos: [0, 0, 0], yaw: turn, colors: body.colors });
  const big = Object.assign(new Camera(), camera, { zoom: camera.zoom * sharp, width: canvas.width, height: canvas.height });
  canvas.getContext("2d").putImageData(game.renderer.wire(batch, big, [0, 0.9, 0]), 0, 0);

  const at = joints(pose);
  const NS = "http://www.w3.org/2000/svg", lines = document.createElementNS(NS, "svg");
  lines.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const columns = SIDES.map((places, right) => el(".column" + (right ? ".right" : ""), {}, ...places.map(([place, [a, b], up], row) => {
    const { chance } = game.combat.judge(game.player, { body }, { place, aimed: true });
    const [x, y, z] = [0, 1, 2].map(i => (at[a][i] + at[b][i]) / 2 + (i === 2 ? up : 0));
    const [px, py] = camera.project([x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn), z]);
    const line = document.createElementNS(NS, "polyline"), from = right ? width : 0, high = height * (row + 0.5) / 4;
    line.setAttribute("points", `${from},${high} ${from + (right ? -22 : 22)},${high} ${px},${py}`);
    lines.append(line);
    const lit = on => () => line.classList.toggle("on", on);
    return el("button", { onclick: () => pick(place), onmouseenter: lit(true), onmouseleave: lit(false), onfocus: lit(true), onblur: lit(false) }, el("span", {}, place), el("span.chance", { style: { color: chanceColor(chance) } }, chance + "%"));
  })));
  return panel(body.name, close, {}, el(".target.glass", {}, columns[0], el(".figure", {}, canvas, lines), columns[1]), el("button.word", { onclick: close }, "CANCEL"));
}

/* ---- amounts ---- */

/** Ask how many: a box over the screen that is open. ok(number) or cancel(). */
export function amountBox(name, max, start, label, ok, cancel) {
  const input = el("input.glass", { type: "number", min: 1, max, value: start, "aria-label": "Amount" }), value = () => clamp(Math.round(Number(input.value)) || 1, 1, max);
  const step = d => () => { input.value = clamp(value() + d, 1, max); };
  const done = () => ok(value());
  input.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") done(); if (e.key === "Escape") cancel(); };
  return {
    root: el(".screen.dim", {}, el(".panel.metal", {}, el("h2", {}, name),
      el(".amount", {}, el("button.word", { onclick: step(-1), "aria-label": "Fewer" }, "-"), input, el("button.word", { onclick: step(1), "aria-label": "More" }, "+"), el("button.word", { onclick: () => { input.value = max; } }, "MAX")),
      el(".ends", {}, el("button.word", { onclick: done }, label), el("button.word", { onclick: cancel }, "CANCEL")))),
    focus() { input.focus(); input.select(); },
    key(code) { if (code === "Escape") cancel(); else if (code === "Enter") done(); }
  };
}

/* ---- the squad ---- */

const vitals = c => `${c.hp}/${c.sheet.maxHp}`;

/** Pick one of the squad close by. */
function memberMenu(title, list, close, pick) {
  return panel(title, close, Object.fromEntries(list.map((c, i) => ["Digit" + (i + 1), () => pick(c)])),
    el(".places.one.glass", {}, ...list.map((c, i) => el("button", { onclick: () => pick(c) }, el("span", {}, `${i + 1}  ${c.sheet.short}`), el("span", {}, vitals(c))))),
    el("button.word", { onclick: close }, "CANCEL"));
}
export const patientMenu = (game, skill, close, pick) => memberMenu(skill.toUpperCase(), game.close, close, pick);
export const giveMenu = (game, close, pick) => memberMenu("GIVE TO", game.close.filter(c => c !== game.player), close, pick);

/** Date, time and how everyone is. */
export function pipBoy(game, close) {
  const { clock, squad } = game;
  return panel("PIP BOY", close, { KeyP: close, KeyZ: () => { close(); game.rest(); } },
    el(".keys.glass", {}, el("b", {}, weekday(clock)), el("span", {}, dayOf(clock)), el("b", {}, "Time"), el("span", {}, clockText(hourOf(clock)))),
    el(".keys.glass", {}, ...squad.flatMap(c => [el("b", {}, c.sheet.short), el("span", {}, c.dead ? "Dead" : [vitals(c), ...c.hurts, ...(c.laden ? ["overloaded"] : [])].join(", "))])),
    el(".ends", {}, el("button.word", { onclick: () => { close(); game.rest(); } }, "REST"), el("button.word", { onclick: close }, "DONE")));
}

/* ---- skilldex and options ---- */

export function skilldex(game, close) {
  const p = game.player, use = name => () => { close(); game.useSkill(name); };
  const names = ["Sneak", "First Aid", "Doctor"];
  return panel("SKILLDEX", close, { KeyS: close, Digit1: use(names[0]), Digit2: use(names[1]), Digit3: use(names[2]) },
    el(".places.one.glass", {}, ...names.map((n, i) => el("button", { onclick: use(n) }, el("span", {}, `${i + 1}  ${n}${n === "Sneak" && p.sneaking ? " (on)" : ""}`), el("span", {}, p.sheet.skill(SKILL[n]) + "%")))),
    el("button.word", { onclick: close }, "CANCEL"));
}

const KEYS = [
  ["Left click", "act: walk, look, loot or attack"], ["Double-click", "run"], ["1 to 6", "select; twice: show"], ["A, 0", "select all"], ["Shift", "add to selection"], ["Right click", "change cursor"], ["Wheel", "zoom"],
  ["B", "other hand"], ["N", "attack mode"], ["R", "reload"], ["I", "inventory"], ["C", "character"], ["S", "skilldex"], ["P", "Pip Boy"],
  ["Q, E", "crouch, prone"], ["Z", "rest"], ["F", "start combat"], ["Space", "end turn / pause"], ["Enter", "end combat"], ["T", "turns / real time"],
  ["Arrows, edges", "scroll"], ["Home", "back to the squad"], ["G", "grid"]
];

export function optionsMenu(game, close) {
  const act = f => () => { f(); game.open(() => optionsMenu(game, game.closePanel)); };
  return panel("OPTIONS", close, { KeyO: close, KeyT: act(() => game.toggleTurns()) },
    el(".columns", {},
      el(".buttons", {},
        el("button.word", { onclick: close }, "CONTINUE"),
        el("button.word", { onclick: act(() => game.toggleTurns()) }, "Combat: " + (game.battle.turns ? "turns" : "real time")),
        el("button.word", { onclick: () => game.open(() => audioMenu(game, close)) }, "Audio"),
        el("button.word", { onclick: () => game.open(() => devMenu(game, close)) }, "Dev override"),
        el("button.word", { onclick: () => game.toTitle() }, game.testing ? "Back to editor" : "Quit to title")),
      el(".keys.glass", {}, ...KEYS.flatMap(([k, v]) => [el("b", {}, k), el("span", {}, v)]))));
}

export function audioMenu(game, close) {
  const back = () => game.open(() => optionsMenu(game, close));
  return panel("AUDIO", back, {}, ...volumes(game.sounds), el("button.word", { onclick: back }, "BACK"));
}

/** Where to go next. */
export function locationMenu(game, close) {
  const back = () => game.open(() => devMenu(game, close));
  const go = kind => () => { close(); game.travel(kind); };
  const load = () => game.open(() => mapList("LOAD MAP", () => game.open(() => locationMenu(game, close)), name => game.visit(name, close)));
  return panel("NEW LOCATION", back, { Digit1: go("urban"), Digit2: go("vault"), Digit3: go("police"), Digit4: load },
    el(".places.one.glass", {}, el("button", { onclick: go("urban") }, el("span", {}, "1  Urban")), el("button", { onclick: go("vault") }, el("span", {}, "2  Vault")), el("button", { onclick: go("police") }, el("span", {}, "3  Police station")), el("button", { onclick: load }, el("span", {}, "4  Load map"))),
    el("button.word", { onclick: back }, "CANCEL"));
}

/* ---- dev override ---- */

const MOST = 9999;

export function devMenu(game, close) {
  const p = game.player, back = () => game.open(() => optionsMenu(game, close)), again = () => game.open(() => devMenu(game, close));
  const said = el("p.said", { role: "status" }), say = text => { said.textContent = text; };
  const typing = done => e => { e.stopPropagation(); if (e.key === "Enter") done(); if (e.key === "Escape") back(); };

  const date = el("input.glass", { type: "date", min: "1970-01-01", max: "9999-12-31", required: true, value: dayOf(game.clock), "aria-label": "Date" }), day = el("span.day", {}, weekday(game.clock));
  date.onchange = () => { if (date.validity.valid) game.clock = onDay(game.clock, date.value); date.value = dayOf(game.clock); day.textContent = weekday(game.clock); };
  date.onkeydown = typing(() => date.onchange());
  const time = el("input", { type: "range", min: 0, max: 23.75, step: 0.25, value: hourOf(game.clock), "aria-label": "Time of day" }), shown = el("span.clock", {}, clockText(hourOf(game.clock)));
  time.oninput = () => { game.clock = atHour(game.clock, Number(time.value)); shown.textContent = clockText(hourOf(game.clock)); };
  time.onkeydown = e => { if (e.key !== "Escape") e.stopPropagation(); };

  const become = buff => () => {
    if (p.dead || p.action) return say("Not now.");
    applyBuff(p, buff);
    p.order = null; p.swapNext = false;
    game.sounds.ready(p.weapon, p.pos);
    say(p === game.leader ? `You are ${buff.name}.` : `${p.name} is ${buff.name}.`);
  };

  const act = f => () => { f(); again(); }, on = v => v ? "on" : "off";
  return panel("DEV OVERRIDE", back, { KeyG: act(() => game.toggleGrid()) },
    el(".columns", {},
      el(".buttons", {},
        el("button.word", { onclick: () => game.open(() => locationMenu(game, close)) }, "New location"),
        el("button.word", { onclick: act(() => game.toggleGrid()) }, "Grid: " + on(game.grid)),
        el("button.word", { onclick: act(() => { game.showFps = !game.showFps; }) }, "Frame rate: " + on(game.showFps)),
        el("button.word", { onclick: () => game.open(() => itemKinds(game, again)) }, "Add item"),
        el("button.word", { onclick: () => game.open(() => jukebox(game, again)) }, "Jukebox")),
      el(".part", {},
        el("h3", {}, "Date and time"),
        el(".amount", {}, date, day),
        el(".amount", {}, time, shown))),
    el("h3", {}, "Chadificator"),
    el(".places.one.glass", {}, ...BUFFS.map(b => el("button", { onclick: become(b) }, el("span", {}, b.name), el("span", {}, `level ${b.level}, skills +${b.skills}%`)))),
    said, el("button.word", { onclick: back }, "BACK"));
}

/** Pick any track there is, or go back to the music of the place. */
function jukebox(game, back) {
  const { music } = game.sounds, rows = [[null, "Location music"], ...music.tracks], list = el(".finds.glass", { tabIndex: -1 });
  const mark = () => buttons.forEach((b, i) => { const on = music.picked === rows[i][0]; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  const buttons = rows.map(([name, title]) => el("button", { onclick: () => { music.pick(name); mark(); } }, title));
  list.append(...buttons, ...(music.tracks.length ? [] : [el("p", {}, music.old ? "Exit game on the title page, then start it again." : "No music in the Fallout 2 folder.")]));
  mark();
  setTimeout(() => list.querySelector(".on")?.scrollIntoView({ block: "nearest" }));
  return panel("JUKEBOX", back, {}, list, el("button.word", { onclick: back }, "BACK"));
}

function itemKinds(game, back) {
  return panel("ADD ITEM", back, {},
    el(".buttons", {}, ...CATEGORIES.map(([title, kind]) => el("button.word", { onclick: () => game.open(() => itemPicker(game, title, kind, () => game.open(() => itemKinds(game, back)))) }, title))),
    el("button.word", { onclick: back }, "BACK"));
}

function itemPicker(game, title, kind, back) {
  const all = ITEMS.filter(i => i.kind === kind).sort((a, b) => a.name.localeCompare(b.name)), list = el(".finds.glass", { tabIndex: -1 }), said = el("p.said", { role: "status" });
  const search = el("input.glass", { type: "search", placeholder: "Search", "aria-label": "Search", spellcheck: false });
  let box = null;
  const ask = b => { box?.root.remove(); box = b; if (b) { screen.root.append(b.root); b.focus(); } else search.focus(); };
  const pick = i => ask(amountBox(i.name, i.capacity ? 99 : MOST, 1, "ADD", n => {
    ask(null);
    game.player.bag.add(i, n);
    game.sounds.ui("pickUp");
    said.textContent = `Added ${n} x ${i.name}.`;
  }, () => ask(null)));
  const draw = () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean), found = all.filter(i => words.every(w => i.name.toLowerCase().includes(w)));
    list.replaceChildren(...found.map(i => el("button", { onclick: () => pick(i) }, i.name)), ...(found.length ? [] : [el("p", {}, "Nothing by that name.")]));
    list.scrollTop = 0;
  };
  search.oninput = draw;
  search.onkeydown = e => { e.stopPropagation(); if (e.key === "Escape") back(); if (e.key === "Enter") list.querySelector("button")?.click(); };
  draw();
  const screen = panel("ADD ITEM: " + title.toUpperCase(), back, {}, search, list, said, el("button.word", { onclick: back }, "BACK")), { key } = screen;
  screen.key = code => box ? box.key(code) : key(code);
  setTimeout(() => search.focus());
  return screen;
}
