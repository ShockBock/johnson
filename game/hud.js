import { WEAPONS } from "./weapons.js";

const STANCES = [["Stand", ""], ["Crouch", "C"], ["Prone", "Z"]];
const WALLS = { fade: "See-through", cut: "Low", solid: "Solid" };

/** Buttons and readouts over the canvas. */
export class Hud {
  constructor(game) {
    this.game = game;
    const $ = id => document.getElementById(id);
    const button = (parent, label, key, act) => {
      const b = document.createElement("button");
      b.innerHTML = key ? `<kbd>${key}</kbd>` : "";
      b.append(label);
      b.onclick = () => { act(); b.blur(); };
      parent.append(b);
      return b;
    };
    this.stances = STANCES.map(([name, key], i) => button($("stances"), name, key, () => game.setStance(i)));
    this.weapons = WEAPONS.map((w, i) => button($("weapons"), w.name, i + 1, () => game.setWeapon(i)));
    this.walls = button($("options"), "", "V", () => game.cycleWalls());
    this.grid = button($("options"), "Grid", "G", () => game.toggleGrid());
    this.hostile = button($("options"), "Dummies shoot", "H", () => game.toggleHostile());
    this.town = button($("options"), "", "N", () => game.newTown());
    this.update();
  }

  update() {
    const g = this.game, on = (b, v) => { b.classList.toggle("on", v); b.setAttribute("aria-pressed", v); };
    this.stances.forEach((b, i) => on(b, g.player.stanceGoal === i));
    this.weapons.forEach((b, i) => on(b, g.player.weapon === WEAPONS[i]));
    this.walls.lastChild.textContent = "Walls: " + WALLS[g.wallView];
    on(this.grid, g.grid);
    on(this.hostile, g.hostile);
    this.town.lastChild.textContent = "New town (" + g.seed + ")";
  }
}
