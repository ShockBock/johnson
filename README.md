# Project Johnson

Grey-box prototype with its own small engine: plain JavaScript and WebGL2, no libraries, no build step.

**You need your own copy of Fallout 2.** Its sound effects are played from your install; none are included here.

Run `./play.sh`. It serves the folder on localhost and opens the default browser. Needs Python 3 and a browser with WebGL2.
`?seed=7` in the address picks a town, `?vault=7` a vault. Exit game also stops the server.

The first time, choose Link to Fallout 2 folder and find the folder with `master.dat` in it. It can be changed under Settings.
The folder is only read, never written to, and is remembered in `~/.config/project-johnson/settings.json`
(`%APPDATA%` on Windows). The check is that the files are Fallout 2's; it can't tell how you came by them.

## Controls

As in the classic Fallout games, except where marked *.

| Input | Action |
|---|---|
| Right click, M | Change cursor: walk, look, and in combat aim |
| Left click | Do what the cursor says. Double-click runs * |
| Click the weapon in the bar | Aim, in or out of combat; or reload, when set to that |
| N, or right click on the weapon | Attack mode: each attack, aimed shots at a body part, reload |
| B, or the number beside the weapon | Swap to the weapon in the other hand |
| R * | Reload |
| Left click on a dead or unconscious body, or a dropped weapon | Walk up and go through it |
| I, C, S, Esc or O | Inventory, character, skilldex, options |
| A, Space, Enter | Start combat, end turn, end combat |
| T | Turn-based or real time *. In real time Space pauses, and orders can be given while paused |
| Q, E | Crouch, prone * |
| Z | Rest |
| Arrows, screen edges, middle-drag *; Home | Scroll; back to the player |
| Wheel *, G * | Zoom; grid |

Walls in front of you open in a soft round window.

In a turn, clicking farther than your action points reach walks as far as they last. The number at the cursor is what the walk
costs; when it is yellow, everything you have left, and a yellow ring shows where you will stop. X means there is no way there.
The chance to hit shows with the aiming cursor only.

**Dev override** (Options) follows `DEV_OVERRIDE.md`: set the date and time, or become one of five ready-made characters with the Chadificator (`game/buffs.js`), from
Chad to Giga chad. A new one replaces the skill points of the last; what you carry stays, and what is missing is added. You can also
add any amount of any item.

## Rules

`game/rules.js` follows Fallout 2: the seven stats, 18 skills, 16 traits, action points, armor class, called shots,
criticals, and damage threshold and resistance. `game/weapons.js` has 91 weapons with Fallout 2's numbers, plus bare
hands, and `game/items.js` the ammo, armor and everything else.

What had to change without hexes, or is new:

- Ammo is counted for everyone. Its kind changes damage and the target's armor class and resistance. Reloading costs 2 action
  points, looting 3, opening the inventory 4. Swapping hands is free. Melee weapons that run on cells use a charge a blow.
- People reload, then switch to another gun or something to throw, and with no ammo left to their best melee weapon or fists.
  What they carry and wear can be looted. A thrown knife or spear lies where it landed.
- Armor protects by its Fallout 2 numbers for each kind of damage. Healing items heal, without after-effects; other
  consumables do nothing yet. A level adds hit points only.
- One hex is one meter, measured straight and unrounded. Walking costs 1 action point a meter, in fractions.
- Partial cover: up to 40% off for the share of the body that is hidden. No line of sight at all is an X.
- Shooting crouched is +10%, prone +20%. A crouched target is 5% harder to hit and a prone one 15%, beyond 4 m.
  Changing stance costs 2 action points.
- Shots are real: a miss flies on, and can hit whoever or whatever is behind.
- In real time a full set of action points flows back in 3 seconds. An attack order repeats until the target drops.
- The clock starts at 9 AM on Saturday, June 28, 2132 and runs in real time, and resting moves it on. It has no effect on the rules yet.
- The to-hit number runs from red through orange and yellow to green. (The originals drew it white.)

In combat, outlines are green for you and friends, yellow for neutral, red for hostile, and dim for people heard but not seen.
Attacking a bystander or a guard turns them hostile.

## Locations

Options, New location: **Urban** is a town, **Vault** a vault. Both are made anew each time from a seed.

`game/vault.js` makes vaults of one level by the rules Fallout 2's own vaults share, as seen in M.U.C.K. (Vault 13, Vault 15 and Vault City's):

- One compact plan cut out of solid rock, held together by its corridors.
- The way in is a long corridor behind an armored door, watched from a guard room with a window, with the clinic across from it.
- Quarters are a block of two parallel corridors with equal apartments along both outer sides. Between them stand the elevator, a washroom and at times a
  store, and gaps link the corridors.
- A main corridor with columns has workrooms of all sizes on both sides, most with a window onto it. The largest is the dining hall.
- It ends in a lounge, and off that, out of line, lies the reactor with its control room.

The plan is then mirrored and turned at random. Corridors count as rooms, so they are 6 cells wide too. Vault dwellers and vault security live there, and nobody is hostile.
Doors (`game/doors.js`) slide open for whoever goes through, with Fallout 2's sounds for its vault doors, elevators and Vault 13's outer door. While shut they stop shots and sight. The elevator has a door and a car but goes nowhere yet. Shots pass through window glass.
Lamps light a vault the same at any hour. Furniture is grey-box until there are tiles for it.

## World rules

- Units are meters, z up, as in Blender. One cell is 1 m.
- **Camera:** orthographic, 25.66 degrees down, turned 30 degrees (`engine/camera.js`), the Fallout 1/2 trimetric view.
- **Walls** follow `johnson_prompt_demo.blend`: 1 m segments, 0.2 m thick, each standing on one cell only, along the side of it nearest
  the camera (south or west), with a 0.2 x 0.2 post in the corner of the cell wherever walls meet at an angle. A test compares the result with the demo's coordinates.
- **Roads** follow `johnson_prompt_demo.blend`: 0.1 m below the sidewalk, with a 0.2 m curb. Arterial roads are 7 cells wide, local ones 4, and
  sidewalks 3. Each town has one arterial and two local roads each way. Stepping over a curb costs nothing.
- **Rooms** are at least 6 cells wide.
- **Look:** Blender's Matcap viewport shading with its default matcap, Cavity and object outline. Explosions light things up.
- **Sun** (`game/sun.js`): shadows follow the time of day. It rises in the east at 6, stands in the south at noon and sets at 18,
  as at an equinox in southern California. Low sun is warm; the night is dim and blue, without shadows.
- **Movement** isn't tied to the grid: paths are found over cells, then pulled into straight lines at any angle.

| Wall height | Hides | Can be shot over from |
|---|---|---|
| 0.5 | prone | crouch, stand |
| 1.0 | crouch, prone | stand |
| 1.5 | everyone (heads show) | grenades only |
| 2.0 | everyone | grenades only |

Window sills are at 1.0, so a window works like a waist-high wall.

## Animation

The moves are GoatBoy's, animated by hand for the critter kit of [M.U.C.K.](https://github.com/HogLord69/MUCK), a Fallout 2 map editor, and used under
the Apache License 2.0. `tools/bake_moves.py` turns the kit's `ncr_ranger.npz` into `game/moves.js`, keeping only which way each bone points, so
the dummy keeps its own proportions. Crouching, crawling and lying prone, which the classic games don't have, are made from the standing moves.

A killing blow that is critical or hard enough, and any by someone with Bloody Mess, ends in one of these. Others just fall over.

Every hit gives off blood mist as big as the hit points it cost. Those deaths, and any by a critical hit, also spray the ground and the walls nearby.
Once a body that came apart has come to rest, parts of it that stick into a wall, a crate or a curb are removed. After that nothing of it moves again, whatever hits it.

Outside combat, one of the people in view fidgets every few seconds, as in Fallout 2, with that game's sound for the weapon they hold. It is
louder the nearer they are to the middle of the view.

| Death | From |
|---|---|
| Hole through the chest | bullets, thrusts, lighter laser hits |
| Torn apart | blows, bullets, lighter blasts |
| Dancing in a hail of bullets | bursts |
| Cut in half | lasers, knife swings |
| Running about on fire | fire |
| Skeleton flash, then a pile of ash | electricity |
| Melting into a puddle | plasma |
| Blown to pieces, boots left smoking | explosions |

## Vault and cave tiles

`assets/vault/` has 37 textured pieces of vault: floor, walls, corners, windows, doorways, door leaves, a door button, and walls with rock behind them.
`assets/caves/` has the solid rock around it. The game loads them (`engine/tiles.js`) the first time you go to a vault.

- `vault.json` lists every asset: its file, the cells its meshes stand on as [out from the wall, along it], vertices, and for a door leaf the doorway it belongs in and
  how far it moves to open.
- Each `.glb` is z up and holds shape only. Each set shares four 2K maps, here `vault_albedo.webp` (glass in its alpha), `vault_normal.webp` (OpenGL, y up),
  `vault_roughness.webp` and `vault_metallic.webp`. The material `vault_glass` is see-through.
- A wall stands along the +x side of its cell with its detail facing +x, as in `johnson_prompt_demo.blend`. The game's camera looks from the other side, so there a wall
  on the south is turned by -90 degrees and one on the west by 180.
- Next to a post (`vault_wall_angle_external`) goes a wall of 0.8 m: `vault_wall_short` with the post at its right end, as on a west wall in the game, or
  `vault_wall_short_left` with it at the left, as on a south wall. `vault_wall_angle_internal` is a post with both short walls.
- Frames, vents and pipes stand out up to 6 cm from the wall. The foot of the column takes up most of the cell in front of it.
- Each mesh has a collision mesh of plain boxes, not to be drawn: the node of the same name with `.collision` at the end. The same boxes are in `vault.json` as
  [x0, y0, z0, x1, y1, z1] for each cell. Panes of glass are apart, as `.collision_glass` and `glass`. Reliefs on the walls are left out.
- Any floor tile fits against any other, turned any way.
- `caves_solid` is a block of rock one cell wide and as high as a wall, as `underground.solid` in the demo. It and the numbered ones differ only on the
  surface: mix them, turned any way, and the rock runs on without seams.
- A name ending in `_rock` is the same wall with the rest of its cell filled with rock, as `underground.solid_with_wall`. Its rock has the material `caves` and
  uses the maps of that set. Use these where the cell behind the wall is underground: the far walls of a room. The near walls stand on the room's own cells, so there
  plain walls go against `caves_solid`. Where rock juts into a room, its corner is `vault_wall_angle_internal_rock`; in the corner of a room it is
  `vault_wall_angle_external_rock`. Windows and doorways have no such version, as they need a room on both sides.

Rebuild with `blender -b --factory-startup --python tools/build_caves.py`, then the same with `tools/build_vault.py`, which needs the rock (Blender 5.2, half a minute
and a minute). They overwrite `assets/caves/`, `assets/vault/`, and `caves.blend` and `vault.blend` in `assets/source/`.

## Code

- `engine/`: renderer (matcap, cavity, outlines, wire figures), camera, input, textured tiles, grid world and collision, pathfinding, particles, audio, and `acm.js` for
  Fallout 2's sound format.
- `serve.py`, `fallout2.py`: local server, folder browser, and reader for Fallout 2's archives. They answer only the game's own page.
- `game/`: `rules.js` character sheet, to-hit and damage; `weapons.js` table and models;
  `items.js`, `bag.js` what can be carried, and carrying, loading and handing it over; `combat.js` attacks, projectiles and blasts;
  `battle.js` turns, real time and enemy decisions; `people.js` townsfolk, dwellers and raiders; `town.js`, `vault.js` generators; `doors.js`; `character.js`; `rig.js` draws the dummy;
  `poses.js` poses and mixing them, `animate.js` which move plays when, `moves.js` the moves themselves, `deaths.js` the messy ends; `sun.js`; `changes.js` the change log; `buffs.js` the Dev override's characters; `sounds.js` which sound goes with what; screens in `title.js`, `creation.js`, `inventory.js`, `panels.js`, `hud.js`, with texts in `texts.js`;
  `main.js` ties it together.
- `tools/bake_moves.py` (needs NumPy): makes `game/moves.js`.
- `tools/build_caves.py`, `tools/build_vault.py` (need Blender): make the cave and vault tiles. `tools/tiles.py` is what they share.
- `npm test` (Node 18+): vault and cave tiles, vaults, walls, towns, paths, cover, rules, every weapon in every mode, whole battles, moves, deaths, the sun,
  the folder link and sound decoding.

The change log on the title page is `game/changes.js`. Add to its first entry with every commit. A commit can't contain its own number, so
that entry has none until the next commit fills it in and starts a new one.

## Not there yet

Experience, stat-changing drugs, carry weight, talking, door leaves in towns, climbing over low walls, footsteps, voices and music, saving.
Combat skills, Sneak, First Aid and Doctor do something; the other skills, and five traits, are only on the sheet, which says so.
A prone body can poke through a wall it lies against, because movement only keeps the character's middle clear.

## Sources

See [ATTRIBUTIONS.md](ATTRIBUTIONS.md).

## License

[MIT](LICENSE), © 2026 ShockBock: use it for anything, but keep the copyright notice and license text with it.

`game/moves.js` is made from GoatBoy's work and is under the [Apache License 2.0](licenses/Apache-2.0.txt).

The files in `fonts/` are not covered by it: they belong to their own makers, under their own terms.
