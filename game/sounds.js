import { Audio } from "../engine/audio.js";
import { decodeAcm } from "../engine/acm.js";
import { soundNames, soundFile } from "./fallout2.js";
import { clamp } from "../engine/math.js";
import { DOOR_SOUNDS } from "./doors.js";
import { Music } from "./music.js";

// Interface sounds, by what they are for in Fallout 2. Buttons have one for the press and one for the release.
const BUTTONS = { menu: ["nmselec0", "nmselec1"], small: ["ib1p1xx1", "ib1lu1x1"], medium: ["ib2p1xx1", "ib2lu1x1"], large: ["ib3p1xx1", "ib3lu1x1"] };
const EVENTS = { refuse: "iisxxxx1", calledShot: "icsxxxx1", fight: "iciboxx1", peace: "icibcxx1", yourTurn: "icombat2", turnOver: "icombat1", message: "monitor", pickUp: "ipickup1", putDown: "iputdown" };
// Bare hands use the sounds of the character making the blow
const BLOWS = { punch: ["hmxxxxaq", "hmxxxxzq"], kick: ["hmxxxxar", "hmxxxxzr"] };
const HEARD = 34, NEAR = 24;   // metres at which a sound has faded out, and the small noises people make
// The letter in a critter's idle sound for what it holds, by the weapon's model, as Fallout 2 names them
const HOLDING = { knife: "d", club: "e", hammer: "f", bat: "f", spear: "g", pistol: "h", smg: "i", rifle: "j", heavy: "k", minigun: "l", launcher: "m" };

/** The game's sound effects and music, all from the linked Fallout 2. Without it everything is silent. */
export class Sounds {
  names = new Set();
  #beep = 0;

  constructor(game) {
    this.game = game;
    this.audio = new Audio(async name => { const { samples, rate } = decodeAcm(await soundFile(name)); return { samples, rate }; });
    this.music = new Music(this.audio);
    this.volume = Number(localStorage.getItem("volume") ?? 0.7);
    const unlock = () => this.audio.unlock();
    for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, unlock, true);
  }

  get volume() { return this.audio.volume; }
  set volume(v) { this.audio.volume = clamp(v, 0, 1) || 0; localStorage.setItem("volume", this.audio.volume); }

  /** Read the list of sounds after the folder is linked. */
  async refresh() {
    this.audio.forget();
    this.music.refresh();
    this.names = new Set(await soundNames());
    for (const n of [...Object.values(BUTTONS).flat(), ...Object.values(EVENTS), ...Object.values(BLOWS).flat(), ...["a", ...Object.values(HOLDING)].map(c => `hmxxxx${c}a`), "hfxxxxaa"]) if (this.names.has(n)) this.audio.prepare(n);
  }

  #play(name, options) { if (this.names.has(name)) this.audio.play(name, options); }

  ui(event) {
    if (event === "message") { const now = performance.now(); if (now - this.#beep < 500) return; this.#beep = now; }
    this.#play(EVENTS[event]);
  }

  /** Give every button inside an element its press and release sounds. */
  buttons(root) {
    const sound = e => {
      const b = e.target.closest?.("button");
      if (!b || b.disabled) return null;
      return BUTTONS[b.closest(".title, .dead") ? "menu" : b.closest(".hud") ? "medium" : b.matches(".tab") ? "large" : "small"];
    };
    let down = null;
    root.addEventListener("pointerdown", e => { down = e.button === 0 ? sound(e) : null; if (down) this.#play(down[0]); });
    window.addEventListener("pointerup", () => { if (down) this.#play(down[1]); down = null; });
    root.addEventListener("click", e => { if (!e.detail) { const s = sound(e); if (s) this.#play(s[0]); } }, true);   // by keyboard
  }

  /* Weapon sounds are named W, what happens, the weapon's own letter, attack 1 or 2, what is hit, XX, and the take */

  #names(what, weapon, second, material) {
    const takes = n => [1, 2, 3].map(t => `w${what}${weapon.sound.toLowerCase()}${n}${material}xx${t}`).filter(n => this.names.has(n));
    const own = second ? takes(2) : [];
    return own.length ? own : takes(1);
  }
  #weapon(what, weapon, mode, pos, material = "x") {
    const all = this.#names(what, weapon, weapon.modes.indexOf(mode) > 0, material);
    if (all.length) this.#play(all[Math.floor(Math.random() * all.length)], this.#place(pos));
  }

  /** Fetch what a weapon will need. */
  prepare(weapon) {
    if (!weapon.sound) return;
    for (const m of weapon.modes) for (const [what, on] of [["a", "x"], ["h", "f"], ["h", "s"], ["h", "x"], ["f", "x"], ["r", "x"], ["o", "x"]])
      for (const n of this.#names(what, weapon, weapon.modes.indexOf(m) > 0, on)) this.audio.prepare(n);
  }

  prepareDoors() { for (const n of DOOR_SOUNDS) if (this.names.has(n)) this.audio.prepare(n); }
  /** A door that starts to open or close. */
  door(name, pos) { this.#play(name, this.#place(pos)); }

  ready(weapon, pos) { this.prepare(weapon); if (weapon.sound) this.#weapon("r", weapon, weapon.modes[0], pos); }
  empty(weapon, pos) { if (weapon.sound) this.#weapon("o", weapon, weapon.modes[0], pos); }
  attack(weapon, mode, pos) { if (weapon.sound) this.#weapon("a", weapon, mode, pos); else this.#play(BLOWS[mode.kind][0], this.#place(pos)); }
  fly(weapon, mode, pos) { if (weapon.sound) this.#weapon("f", weapon, mode, pos); }
  /** Someone hit or dying. code: the last two letters of a critter's sound. Women have their own voice where there is one: only the man's has every sound. */
  voice(code, { pos, sheet }) {
    const own = "hfxxxx" + code;
    this.#play(sheet.sex === "Female" && this.names.has(own) ? own : "hmxxxx" + code, this.#place(pos));
  }
  /** Someone at ease shifting about. Louder the nearer they are to the middle of the view. */
  idle(c) {
    const own = (c.sheet.sex === "Female" ? "hfxxxx" : "hmxxxx") + (HOLDING[c.weapon.model] ?? "a") + "a";
    this.#play(this.names.has(own) ? own : own.slice(0, 6) + "aa", this.#place(c.pos, this.game.camera.focus, NEAR));
  }
  /** material: "f" flesh, "s" stone, "w" wood, "m" metal. Blasts sound the same on everything. */
  hit(weapon, mode, pos, material = "f") {
    if (!weapon.sound) return this.#play(BLOWS[mode.kind][1], this.#place(pos));
    this.#weapon("h", weapon, mode, pos, ["explosion", "plasma", "emp"].includes(weapon.type) ? "x" : material);
  }

  // Fainter with distance from the player, or some other point, and to the side it is on
  #place(pos, from = this.game.player.pos, heard = HEARD) {
    const { camera } = this.game, d = Math.hypot(pos[0] - from[0], pos[1] - from[1]);
    const [x] = camera.project([pos[0], pos[1], 1]);
    return { volume: clamp(1 - d / heard, 0, 1) ** 1.5, pan: clamp((x / camera.width - 0.5) * 1.4, -0.7, 0.7) };
  }
}
