# Project Johnson

Grey-box prototype with its own small engine: plain JavaScript and WebGL2, no libraries, no build step.

**You need your own copy of Fallout 2.** Its sound effects are played from your install; none are included here.

Run `./play.sh`. It serves the folder on localhost and opens the default browser. Needs Python 3 and a browser with WebGL2.
`?seed=7` in the address picks a town. Exit game also stops the server.

The first time, choose Link to Fallout 2 folder and find the folder with `master.dat` in it. It can be changed under Settings.
The folder is only read, never written to, and is remembered in `~/.config/project-johnson/settings.json`
(`%APPDATA%` on Windows). The check is that the files are Fallout 2's; it can't tell how you came by them.

## Controls

As in the classic Fallout games, except where marked *.

| Input | Action |
|---|---|
| Right click, M | Change cursor: walk, look, and in combat aim |
| Left click | Do what the cursor says. Double-click runs * |
| Click the weapon in the bar | Aim, in or out of combat |
| N | Attack mode, including aimed shots at a body part |
| 1-9, 0 | Hold the weapon on that key * |
| B | Back to the last weapon |
| I, C, S, Esc or O | Inventory, character, skilldex, options |
| A, Space, Enter | Start combat, end turn, end combat |
| T | Turn-based or real time *. In real time Space pauses, and orders can be given while paused |
| Q, E | Crouch, prone * |
| Z | Rest |
| Arrows, screen edges, middle-drag *; Home | Scroll; back to the player |
| Wheel *, V *, G * | Zoom; walls see-through (a soft round window around you), low or solid; grid |

In the inventory, point at a weapon and press a number to put it on that key. Click it to hold it.

## Rules

`game/rules.js` follows Fallout 2: the seven stats, 18 skills, 16 traits, action points, armor class, called shots,
criticals, and damage threshold and resistance. `game/weapons.js` has 91 weapons with Fallout 2's numbers, plus bare hands.

What had to change without hexes, or is new:

- One hex is one metre, measured straight and unrounded. Walking costs 1 action point a metre, in fractions.
- Partial cover: up to 40% off for the share of the body that is hidden. No line of sight at all is an X.
- Shooting crouched is +10%, prone +20%. A crouched target is 5% harder to hit and a prone one 15%, beyond 4 m.
  Changing stance costs 2 action points.
- Shots are real: a miss flies on, and can hit whoever or whatever is behind.
- In real time a full set of action points flows back in 3 seconds. An attack order repeats until the target drops.
- The to-hit number runs from red through orange and yellow to green. (The originals drew it white.)

In combat, outlines are green for you and friends, yellow for neutral, red for hostile, and dim for people heard but not seen.
Attacking a bystander or a guard turns them hostile.

## World rules

- Units are metres, z up, as in Blender. One cell is 1 m.
- **Camera:** orthographic, 25.66 degrees down, turned 30 degrees (`engine/camera.js`), the Fallout 1/2 trimetric view.
- **Walls** follow `johnson_wall_demo.blend`: 1 m segments, 0.2 m thick, centred on the grid line, with a 0.2 x 0.2 post
  wherever walls meet at an angle. A test compares the result with the demo's coordinates.
- **Movement** isn't tied to the grid: paths are found over cells, then pulled into straight lines at any angle.

| Wall height | Hides | Can be shot over from |
|---|---|---|
| 0.5 | prone | crouch, stand |
| 1.0 | crouch, prone | stand |
| 1.5 | everyone (heads show) | grenades only |
| 2.0 | everyone | grenades only |

Window sills are at 1.0, so a window works like a waist-high wall.

## Code

- `engine/`: renderer (with the outline pass), camera, input, grid world and collision, pathfinding, particles, audio, and `acm.js` for
  Fallout 2's sound format.
- `serve.py`, `fallout2.py`: local server, folder browser, and reader for Fallout 2's archives. They answer only the game's own page.
- `game/`: `rules.js` character sheet, to-hit and damage; `weapons.js` table and models; `combat.js` attacks, projectiles and blasts;
  `battle.js` turns, real time and enemy decisions; `people.js` townsfolk and raiders; `town.js` generator; `rig.js` dummy, poses and
  melee moves; `character.js`; `sounds.js` which sound goes with what; screens in `title.js`, `creation.js`, `inventory.js`, `panels.js`, `hud.js`, with texts in `texts.js`;
  `main.js` ties it together.
- `npm test` (Node 18+): walls, towns, paths, cover, rules, every weapon in every mode, whole battles,
  the folder link and sound decoding.

## Not there yet

Experience and levels, armor to wear, looting, talking, ammo, door leaves, climbing over low walls, footsteps, voices and music, saving.
Combat skills, Sneak, First Aid and Doctor do something; the other skills, and five traits, are only on the sheet, which says so.
A prone body can poke through a wall it lies against, because movement only keeps the character's middle clear.

## Sources

See [ATTRIBUTIONS.md](ATTRIBUTIONS.md).

## License

[MIT](LICENSE), © 2026 ShockBock: use it for anything, but keep the copyright notice and license text with it.

The files in `fonts/` are not covered by it: they belong to their own makers, under their own terms.
