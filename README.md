# Project Johnson

Grey-box prototype with its own small engine: plain JavaScript and WebGL2, no libraries, no build step.

**You need your own copy of Fallout 2.** Its sound effects and music are played from your install; none are included here.

Needs Python 3.7 or later and a current browser with WebGL2. Nothing has to be built or installed besides those.

| System | Start it with |
|---|---|
| Linux | `./play.sh` |
| Windows | double-click `play.bat` |
| Mac | double-click `play.command`, or run `./play.sh` in Terminal |

That serves the folder on localhost and opens the default browser. Keep its window open while you play.

- **Windows:** if it says Python 3 is needed, install it from [python.org](https://www.python.org/downloads/).
- **Mac:** the first time, macOS may offer to install the command line developer tools, which include Python 3: accept, then start again. If it won't open
  `play.command` because it was downloaded, allow it under System Settings > Privacy & Security.
- Tested on Linux with Firefox. Windows, Mac and other browsers should work but haven't been tried yet.

`?seed=7` in the address picks a town, `?vault=7` a vault. Exit game also stops the server.

The first time, choose Link to Fallout 2 folder and find the folder with `master.dat` in it. It can be changed under Settings.
If your Fallout 2 is a Mac app, that folder is somewhere inside the app, under `Contents`; the folder list opens apps like any folder.
The folder is only read, never written to, and is remembered in `~/.config/project-johnson/settings.json`
(`%APPDATA%` on Windows). The check is that the files are Fallout 2's; it can't tell how you came by them.

## Controls

As in the classic Fallout games, except where marked *.

| Input | Action |
|---|---|
| Right click, or Ctrl+click on a Mac; M | Change cursor: walk, look, and in combat aim |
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
| Wheel *, G * | Zoom; grid (off at first) |

Walls in front of you open in a soft round window. Storeys above you fade away, as do those of buildings that stand between you and the camera.

Click on stairs, or on the gap above them, to go to their other end; or on any floor in view, and you walk there by way of the stairs.

In a turn, clicking farther than your action points reach walks as far as they last. The number at the cursor is what the walk
costs; when it is yellow, everything you have left, and a yellow ring shows where you will stop. X means there is no way there.
The chance to hit shows with the aiming cursor only.

**Dev override** (Options) follows `DEV_OVERRIDE.md`: set the date and time, or become one of five ready-made characters with the Chadificator (`game/buffs.js`), from
Chad to Giga chad. A new one replaces the skill points of the last; what you carry stays, and what is missing is added. You can also
add any amount of any item, go to a new location, and turn the grid and the frame rate in the bottom left corner on or off.

## Music

Mark Morgan's soundtrack, from `sound/music` or `data/sound/music` in the Fallout 2 folder (`game/music.js`). Browsers hold it back until the first click or key press.

| Where | Track | File |
| --- | --- | --- |
| Title page and character creation | Desert Wind | `07desert.acm` |
| Towns | City of Lost Angels | `10labone.acm` |
| Vaults | The Vault of the Future | `06vault.acm` |

The last is from the first Fallout and doesn't come with Fallout 2. Vaults are silent unless that file is added to the folder.

The jukebox in the Dev override plays any track there is, everywhere, until Location music is picked or you quit to the title page. Sound effects and music have their own volumes, under Settings on the title page and Options, Audio.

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
The lines are antialiased and their bands of light keep to the world, not the screen, so they don't flicker when you zoom.
Attacking a bystander or a guard turns them hostile.

## Locations

Options, Dev override, New location: **Urban** is a town, **Vault** a vault. Both are made anew each time from a seed.

Buildings in towns have one to three storeys (`game/storeys.js`). An upper storey stands on whole walls only, so a building in ruins has one just where enough of it is left, and
its rooms follow the walls below, some of them made into one. Stairs run along a wall in each. The top storey has no roof, and may be in ruins itself. Some have people in them; hostile ones only well away from the start.
For taller buildings give `makeTown` a higher `tallest`: the tests go up to six storeys.

`game/vault.js` makes vaults of one level by the rules Fallout 2's own vaults share, as seen in M.U.C.K. (Vault 13, Vault 15 and Vault City's):

- One compact plan cut out of solid rock, held together by its corridors.
- The way in is a long corridor behind an armored door, watched from a guard room with a window, with the clinic across from it.
- Quarters are a block of two parallel corridors with equal apartments along both outer sides. Between them stand the elevator, a washroom and at times a
  store, and gaps link the corridors.
- A main corridor with columns has workrooms of all sizes on both sides, most with a window onto it. The largest is the dining hall.
- It ends in a lounge, and off that, out of line, lies the reactor with its control room.

The plan is then mirrored and turned at random. Corridors count as rooms, so they are 6 cells wide too. Vault dwellers and vault security live there, and nobody is hostile.
Doors (`game/doors.js`) open for whoever goes through: those of rooms go up, the elevator's slide apart and the armored ones slide aside, with Fallout 2's sounds for its vault doors, elevators and Vault 13's outer door. While shut they stop shots and sight. The elevator goes nowhere yet. It takes up 4 by 3 cells, as in Vault 13, with its door always to the south. Shots pass through window glass.
Lamps light a vault the same at any hour. Its tiles are lit by a cool light all around and one from the west (`LAMPS` in `game/sun.js`), not by the matcap, which would color walls by the way they face. Furniture is grey-box until there are tiles for it.

## World rules

- Units are meters, z up, as in Blender. One cell is 1 m.
- **Camera:** orthographic, 25.66 degrees down, turned 30 degrees (`engine/camera.js`), the Fallout 1/2 trimetric view.
- **Walls** follow `johnson_prompt_demo.blend`: 1 m segments, 0.2 m thick, each standing on one cell only, along the side of it nearest
  the camera (south or west), with a 0.2 x 0.2 post in the corner of the cell wherever walls meet at an angle. A test compares the result with the demo's coordinates.
- **Storeys** are 2 m apart, as high as a full-height wall, any number of them. A floor is 0.1 m thick and level with the tops of the walls below, as in
  `johnson_prompt_demo.blend`: a cell with an outer wall on it gets a tile that is 0.2 m shorter on that side, so that the floor doesn't show from outside.
  A test compares them with the demo's coordinates. Over walls inside a building the tiles are whole. The floor is drawn as if it were 5 mm nearer to the camera, in depth only, so it hides the tops of
  those walls as if they were cut off below it, and nothing flickers. The walls themselves stay whole, for when the storey above is hidden.
- **Stairs** take 1 by 3 cells, with a free cell at both ends: ten steps of 0.2 m, up to the north or the east, where the camera sees them best. The floor above has a gap
  over them with a railing round it, which stops people but not shots. Going up or down costs no more action points than the cells do.
- **Roads** follow `johnson_prompt_demo.blend`: 0.1 m below the sidewalk, with a 0.2 m curb, or a slope where the sidewalk is gone. Arterial roads are 7 cells wide, local ones 4, and
  sidewalks 3. Each town has one arterial and two local roads each way. Going up or down a curb costs nothing.
- **Rooms** are at least 6 cells wide. An elevator is not a room.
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

Those moves were made for one woman. `game/stance.js` fits them to men and women: at rest and when aiming both feet are flat on the ground and the
legs follow from there. Men stand with their feet farther apart and their hips level. Women stand narrower, with more weight on one leg. Which leg
that is, and how wide the stance, differs a little from one person to the next. A man's hips swing less when he walks. Half of the people met are
women. Those hurt or killed are heard in a woman's voice where Fallout 2 has that sound, and in the man's otherwise.

A killing blow that is critical or hard enough, and any by someone with Bloody Mess, ends in one of these. Others just fall over.

Every hit gives off a thin blood mist, bigger the more hit points it cost, that drifts off on gentle air currents as it fades, and drops that mark what they land on. Those deaths, and any by a critical hit, also spray the ground and the walls nearby.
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

## Blood, fire and smoke

All of it is worked out in shaders (`engine/effects.js`), without pictures.

- **Blood** is shiny when fresh and dull when dry: its roughness goes from 0.14 to 1 in one hour of the game's clock, from the thin edges inward, while its color goes from red to brown. Rest, or move the clock on in the
  Dev override, and it dries. The clock can't make it wet again.
- Wet blood mirrors the sun or the lamps, where they reach it, and the sky, and lights up with blasts and muzzle flashes near it. The camera looks away from the sun, so sunlight glints on rounded edges and
  ripples, not on flat pools. On walls blood trickles down. Drops that come in flat leave long marks.
- **Explosions** (`game/blasts.js`) are a flash, a fireball that cools to soot, tongues of fire, smoke that rises and drifts, dust along the ground, sparks, embers and rubble, and a ring that bends the light. They
  leave a scorch that glows for a few seconds. Plasma burns green, and a pulse blue. Flamers, rockets, muzzles and burning people use the same fire.
- Fire and smoke are flat pictures that face the camera, up to 5000 of them, each thinned out where it meets something solid. They pass through walls.

## Wall tiles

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

`assets/elevator/` is a vault's elevator, after the one in Vault 13. The classic art only draws what shows over the wall in front; here every piece is whole. It goes with the vault set and follows its rules.

- The shaft is 4 cells wide and 3 deep, with the door in the south wall. Along the far wall, from west to east: `elevator_wall_duct`, `_conduits`, `_hood` and `_plain`. Along the east wall, from north to south: `_junction`,
  `_control` and `_angle_meter`, a corner whose other side is an ordinary vault wall. `_duct` is 0.8 m, for beside a post on its left; `_meter` is the last one without its corner.
- `elevator_doorway` stands on the two middle cells of the near wall. Its surround stands out 0.17 m into the cells in front. `elevator_door_left` and `elevator_door_right` slide apart in it.
- `elevator_car` is scenery of 2 by 2 cells. Put it on the same cell as the doorway, turned the same way: it stands right behind it. `elevator_car_roof` goes in the same place and is apart, so that the game can open it up.

`assets/goth_conc/` and `assets/red_brick/` are a ruined pre-war city: 58 pieces in gothic concrete and plaster, and 20 in red brick with plaster behind, half of them for upper storeys. Together they stand in for every wall of the "nec" set in *Fallout 2*, and they fit each other. `game/facades.js`
puts them on the full-height walls of towns; lower walls are still plain boxes. They follow the rules above, in the same kinds of file, with these differences:

- The +x side of a wall is the outside, in concrete (`wall_`) or brick (`red_brick_`); the other is the plaster inside. `inner_` walls are plaster on both sides, some with
  wallpaper, some down to the slats. All `inner_paper` pieces have the same edges, so they go next to each other in any order.
- Every `red_brick_` piece has a `red_brick_upper_` one for the storeys above, for example `red_brick_upper_wall`: brick down to the floor, without the pale and burgundy plinth but with the gray rail. It has the same shape, cells
  and collision boxes, and goes 2 m higher, on top of the one below. Towns use these on every storey but the ground floor, all but the doorway: no door up there leads outdoors.
- `goth_conc.json` and `red_brick.json` say under `nec` which classic walls an asset stands for.
- Their colors are fitted to the classic walls as the game draws them, on average between 9 AM and 3 PM: `LIGHT` in `tools/goth_faces.py`. Change that, not the tint in the game.
- `corner_`, `red_brick_corner` and `inner_corner` are outside corners, both walls in one cell. Those with a name have an ornament. Eagle, herald, sentinel and winged are new,
  and herald and sentinel stand in for two of the classic ones; the others are after the originals. In the game's view turn one by 180 degrees for the near corner of a building.
  In towns each concrete building has one ornament, at every corner that points outward and on every storey; ruined walls stand up again next to it. Where the walls don't stand on the corner's
  own cell, `cutCorner()` in `engine/tiles.js` cuts the ornament and its post out of the tile. On the north and east sides people brush past what sticks out more than 6 cm, or cells there would be shut off.
- Where a building bends inward, a `post_` fills the corner. Where one wall meets the back of another, it is an `inner_short`, or `inner_short_left`.
- `_broken_left` and `_broken_right` are where a wall has come down, seen from outside. Those of red brick have lost whole bricks, so they step along the mortar, and have no iron in them. `gate` is four cells wide, `red_brick_round_window` two, and its middle stands 0.2 m out from the wall. `wall_speaker` is recessed: shaped like a loudspeaker, in a round hole over a channel and a pedestal; `wall_timber` has shattered planks before a black recess; `wall_curve` goes around a whole cell.

In a town each building is concrete or brick, with one kind of glass, and each room has wallpaper, bare slats or plain plaster. The camera only ever sees the south and west
sides of walls, so a wall gets the tile for what is on that side: the street or a room. If the camera ever turns, that has to change. Where a post stands at the end of a wall,
`engine/tiles.js` cuts 0.2 m off the wall's tile, so the `inner_short` pieces are not needed. `gate`, `corner`, `wall_curve`, `wall_curve_in` and `inner_corner` are not used yet either.
Until the tiles have loaded, walls are plain boxes.

`assets/desert/`, `assets/road/` and `assets/curb/` are the ground: one tile for each of the 49 "edg", 39 "road" and 55 "curb" floor tiles of *Fallout 2*, under the same number
(`desert_1000` is edg1000, `curb_01` is curb01; `classic` in the .json files). Unturned, they lie as the classic ones do, with north at +y.

- Desert and road tiles are flat, with four vertices each; the rest is in their maps. Curbs have a stone 0.2 m wide with a gutter before it, and slabs that are broken, sunk or tilted.
- A road tile has its own level at z = 0, so put it at `level`, -0.1. Desert goes there too where it is part of a road, and at 0 elsewhere.
- `corners` says what is at the north-west, north-east, south-west and south-east corner. Desert: 0 smooth, 1 cracked. Road: 0 asphalt, 1 open ground. Curb: 0 paving, 1 open ground.
  Two tiles of a set fit side by side if the corners they share are the same. `curb` is the side the road is on; `inner` means that only a corner of the road reaches in.
- Where a curb is broken, the open ground slopes down to the road. A desert tile beside it has to lean the same way: 0.1 m over its 1 m.
- `road_06` and `road_07` have a yellow line, along x and along y (`line`). `road_06_fade_e_1` is the same line worn off toward the east: painted at its west side, bare at its east side. `fades` says which side is bare.
  There are two for each end. For a stretch without paint, going east: `road_06`, `road_06_fade_e_…`, any number of `road_02`, `road_06_fade_w_…`, `road_06`.
- Do not turn them: the fine detail along their sides would no longer meet. There is a tile for every direction.
- Their colors are fitted to the classic ones as the game draws them, on average between 9 AM and 3 PM: `LIGHT` in `tools/ground_faces.py`.

`assets/wood_floor/` and `assets/cement_floor/` are floors for rooms: flat 1 m tiles as well, four vertices each, with their top at z = 0.

- `wood_floor_brown_1` to `_8`, `wood_floor_gray_…` and `wood_floor_pale_…` stand for crbm004, crbm007 and crbm013. Boards run north to south. Any two tiles of a color fit side by side, so pick at random.
  Do not turn them. `broken` marks the two where the end of a board is gone: use those less often, they catch the eye.
- `cement_floor_1` to `_8` stand for cmt1000 to cmt8000 (76 to 83 in M.U.C.K.). Each has a joint all around, so they fit in any order. The classic maps use 5 to 8, the dirty ones, about a third as often as 1 to 4,
  and hardly ever put the same tile twice in a row.

In towns (`game/floors.js`) each storey of a building has one color of wood, or cement, which is more common on the ground. The odd room of a wooden storey is of cement. The same tile never lies twice
side by side, nor do two with broken boards. They are drawn with the ground. Upstairs each lies 3 mm nearer to the camera than its slab, in depth only, and is cut off where the slab is, not squeezed.

How towns use the ground (`game/ground.js`):

- `World` keeps three lists by corner, (w + 1) x (h + 1), so cells that touch share them: `height` in steps of 0.1 m, `dirt` (1 for open ground, 0 for paving or asphalt) and `cracked`.
  Unless they are given, heights come from the roads: a corner that touches one is a step lower. Whether a cell is road belongs to the cell.
- Noise from the town's seed paints open ground and cracks. Then `settle()` takes back what no tile has, until every cell outdoors has a tile whose `corners` and `curb` match.
  Which are the plain tiles and the gutters is not in the .json files, so `ground.js` names those. `road_08` is not used: it is brown all over and shows as a square.
- Yellow lines run down the middle of arterial roads, planned as whole stretches (`centerLines()`). They fade out next to broken asphalt and at patches where noise says the paint has worn off.
  At a crossing half of them end cleanly and half are worn. Bits shorter than three cells are left out.
- Corners of a cell may differ by one step at most, and two opposite ones may not be low together: no tile has that. Under and around walls the ground is level, but for the
  low wall along the edge of the map, which has to cross the curbs. There it stands on the lower ground.
- Desert tiles lean to the heights of their corners, in the shader. Each is two triangles that meet from south-west to north-east, and `World.floor()` splits them the same way.
  On curbs `floor()` follows the gutter and the slope, but not rubble, holes or loose slabs: on those, feet can be a few centimeters off, and up to 10 at a crack.
- Blood, soot and rings are painted over the finished picture wherever its depth says there is ground, so they follow slopes and curbs.
- Roads here never bend, so the four `inner` curbs are only used in the tests. Until the tiles have loaded, the ground and floors are plain and flat.

Rebuild with `blender -b --factory-startup --python tools/build_caves.py`, then the same with `tools/build_vault.py`, which needs the rock (Blender 5.2, half a minute
and a minute). `tools/build_elevator.py` takes a minute as well, and needs the rock too.
They overwrite `assets/caves/`, `assets/vault/`, `assets/elevator/`, and `caves.blend`, `vault.blend` and `elevator.blend` in `assets/source/`. `tools/build_goth_conc.py` and `tools/build_red_brick.py` do the same for
`assets/goth_conc/` in two minutes and `assets/red_brick/` in one. For the ground it is `--python tools/build_ground.py -- desert`, or `road`, `curb`, `wood_floor` or `cement_floor`: about a minute each.

## Code

- `engine/`: renderer (matcap, cavity, outlines, wire figures), camera, input, textured tiles, grid world and collision, pathfinding, particles, `effects.js` how blood, fire and smoke look, audio, and `acm.js` for
  Fallout 2's sound format.
- `serve.py`, `fallout2.py`: local server, folder browser, and reader for Fallout 2's archives. They answer only the game's own page.
- `game/`: `rules.js` character sheet, to-hit and damage; `weapons.js` table and models;
  `items.js`, `bag.js` what can be carried, and carrying, loading and handing it over; `combat.js` attacks, projectiles and blood; `blasts.js` explosions and fire;
  `battle.js` turns, real time and enemy decisions; `people.js` townsfolk, dwellers and raiders; `town.js`, `vault.js` generators, `storeys.js` upper floors and stairs, `cutaway.js` which of them are hidden, `facades.js` the textured walls of towns, `ground.js` their ground, `floors.js` their floors indoors; `doors.js`; `character.js`; `rig.js` draws the dummy;
  `poses.js` poses and mixing them, `stance.js` how men and women stand and walk, `animate.js` which move plays when, `moves.js` the moves themselves, `deaths.js` the messy ends; `sun.js`; `changes.js` the change log; `buffs.js` the Dev override's characters; `sounds.js` which sound goes with what; `music.js` tracks and where they play; screens in `title.js`, `creation.js`, `inventory.js`, `panels.js`, `hud.js`, with texts in `texts.js`;
  `main.js` ties it together.
- `tools/bake_moves.py` (needs NumPy): makes `game/moves.js`.
- `tools/build_caves.py`, `tools/build_vault.py`, `tools/build_elevator.py`, `tools/build_goth_conc.py`, `tools/build_red_brick.py` (need Blender): make the tiles. `tools/tiles.py` is what they share. `goth_faces.py` paints the
  city's walls, `goth_sculpts.py` shapes its ornaments.
- `tools/build_ground.py` (needs Blender): makes the ground. `ground_faces.py` paints it, `ground_curbs.py` lays out and shapes the curbs.
- `npm test` (Node 18+): vault, cave, city and ground tiles, vaults, walls, towns, their upper storeys and their ground, paths, cover, rules, every weapon in every mode, whole battles, moves, deaths, blood and blasts, the sun,
  the folder link and sound decoding.

The change log on the title page is `game/changes.js`. Add to its first entry with every commit. A commit can't contain its own number, so
that entry has none until the next commit fills it in and starts a new one.

## Not there yet

Textures for stairs, roofs. Blood and soot leave no mark on stairs.
Experience, stat-changing drugs, carry weight, talking, door leaves in towns, climbing over low walls, footsteps, voices, saving.
Combat skills, Sneak, First Aid and Doctor do something; the other skills, and five traits, are only on the sheet, which says so.
A prone body can poke through a wall it lies against, because movement only keeps the character's middle clear.

## Sources

See [ATTRIBUTIONS.md](ATTRIBUTIONS.md).

## License

[MIT](LICENSE), © 2026 ShockBock: use it for anything, but keep the copyright notice and license text with it.

`game/moves.js` is made from GoatBoy's work and is under the [Apache License 2.0](licenses/Apache-2.0.txt).

The files in `fonts/` are not covered by it: they belong to their own makers, under their own terms.
