import { PLACES, chanceColor, SKILL } from "./rules.js";
import { el } from "./dom.js";

/** A small window with a heading. key(code) handles keys while it is open. */
function panel(title, close, keys, ...inner) {
  return {
    root: el(".screen.dim", { onclick: e => { if (e.target === e.currentTarget) close(); } }, el(".panel.metal", {}, el("h2", {}, title), ...inner)),
    key(code) { if (code === "Escape") close(); else keys[code]?.(); }
  };
}

/** Pick where to hit: every place with its chance. */
export function calledShot(game, body, close, pick) {
  const button = ([place]) => {
    const info = game.combat.judge(game.player, { body }, { place, aimed: true }), chance = info.chance;
    return el("button", { onclick: () => pick(place, info) }, el("span", {}, place), el("span", { style: { color: chanceColor(chance) } }, chance + "%"));
  };
  return panel(body.name, close, {}, el(".places.glass", {}, ...PLACES.map(button)), el("button.word", { onclick: close }, "CANCEL"));
}

export function skilldex(game, close) {
  const p = game.player, use = name => () => { close(); game.useSkill(name); };
  const names = ["Sneak", "First Aid", "Doctor"];
  return panel("SKILLDEX", close, { KeyS: close, Digit1: use(names[0]), Digit2: use(names[1]), Digit3: use(names[2]) },
    el(".places.one.glass", {}, ...names.map((n, i) => el("button", { onclick: use(n) }, el("span", {}, `${i + 1}  ${n}${n === "Sneak" && p.sneaking ? " (on)" : ""}`), el("span", {}, p.sheet.skill(SKILL[n]) + "%")))),
    el("button.word", { onclick: close }, "CANCEL"));
}

const KEYS = [
  ["Left click", "act: walk, look or attack"], ["Double-click", "run"], ["Right click", "change cursor"], ["Wheel", "zoom"],
  ["1-9, 0", "weapons"], ["B", "last weapon"], ["N", "attack mode"], ["I", "inventory"], ["C", "character"], ["S", "skilldex"],
  ["Q, E", "crouch, prone"], ["Z", "rest"], ["A", "start combat"], ["Space", "end turn / pause"], ["Enter", "end combat"], ["T", "turns / real time"],
  ["Arrows, edges", "scroll"], ["Home", "back to you"], ["V, G", "walls, grid"]
];

export function optionsMenu(game, close) {
  const act = f => () => { f(); game.open(() => optionsMenu(game, game.closePanel)); };
  const WALLS = { fade: "see-through", cut: "low", solid: "solid" };
  return panel("OPTIONS", close, { KeyO: close, KeyV: act(() => game.cycleWalls()), KeyG: act(() => game.toggleGrid()), KeyT: act(() => game.toggleTurns()) },
    el(".columns", {},
      el(".buttons", {},
        el("button.word", { onclick: close }, "CONTINUE"),
        el("button.word", { onclick: act(() => game.toggleTurns()) }, "Combat: " + (game.battle.turns ? "turns" : "real time")),
        el("button.word", { onclick: act(() => game.cycleWalls()) }, "Walls: " + WALLS[game.wallView]),
        el("button.word", { onclick: act(() => game.toggleGrid()) }, "Grid: " + (game.grid ? "on" : "off")),
        el("button.word", { onclick: () => { close(); game.travel(); } }, "New town"),
        el("button.word", { onclick: () => game.toTitle() }, "Quit to title")),
      el(".keys.glass", {}, ...KEYS.flatMap(([k, v]) => [el("b", {}, k), el("span", {}, v)]))));
}
