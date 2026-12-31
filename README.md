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

`?seed=7` in the address picks a town, `?vault=7` a vault, `?police=7` a police station. Exit game also stops the server.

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
| Click the weapon in use in the bar | Aim, in or out of combat; or reload, when set to that |
| N, or right click on the weapon | Attack mode: each attack, aimed shots at a body part, reload |
| B, or click the other weapon | Swap to the weapon in the other hand |
| R * | Reload |
| Left click on a dead or unconscious body, or a dropped weapon | Walk up and go through it |
| 1 to 6, a tab in the bar, or click a character | Control that one of the squad. Twice in a row shows where they are |
| A, 0 or ALL | Select the whole squad |
| Shift with any of those | Add to the selection, or take out of it |
| I, C, S, P, Esc or O | Inventory, character, skilldex, Pip Boy, options |
| F, Space, Enter | Start combat, end turn, end combat |
| T | Turn-based or real time *. In real time Space pauses, and orders can be given while paused |
| Q, E, or the figures in the bar | Crouch, prone * |
| Z | Rest |
| Arrows, screen edges, middle-drag *; Home | Scroll; back to whoever you control |
| Wheel *, G * | Zoom; grid (off at first) |

Walls in front of you open in a soft round window. Storeys above you fade away, as do those of buildings that stand between you and the camera.

Click on stairs, or on the gap above them, to go to their other end; or on any floor in view, and you walk there by way of the stairs.

In a turn, clicking farther than your action points reach walks as far as they last. The number at the cursor is what the walk
costs; when it is yellow, everything you have left, and a yellow ring shows where you will stop. X means there is no way there.
The chance to hit shows with the aiming cursor only.

**Dev override** (Options) follows `DEV_OVERRIDE.md`: set the date and time, or become one of five ready-made characters with the Chadificator (`game/buffs.js`), from
Chad to Giga chad. A new one replaces the skill points of the last; what you carry stays, and what is missing is added. You can also
add any amount of any item, go to a new location, and turn the grid and the frame rate in the bottom left corner on or off.

## Squad

After your own character is made, six others are on offer (`game/recruits.js`). Three skills of each are tagged by chance; stats, traits and skill points are then chosen to suit those, by the same rules as yours. Whoever has no combat skill
gets some points in Small Guns. Names come from `data/names/`, with a forename to match the sex. As in Fallout 2, half your Charisma, rounded down, is how many may come along: five at most, none with a Charisma of 1. Everybody starts with what `STARTING_GEAR.md` lists.

- One character is controlled: the bar shows theirs. All that are selected follow orders to walk, run and change stance, and in real time to attack. They spread out where they arrive. Aimed shots, rockets and grenades are only for the one controlled.
- In real time they don't move as one: each sets off half a second after the one before, and attacks and changes stance 0.15 seconds after. Their steps differ a little in length.
- In turn-based combat everyone has a turn of their own, in order of Sequence. You can look at the others meanwhile.
- Outside combat, and in real time, companions do nothing unasked.
- Bullets are real, but the squad shoot past each other within 3 m, and farther off are a quarter as likely to be hit as others in the way. Blasts spare nobody.
- First Aid and Doctor ask whom to treat if others are within 2.5 m. GIVE in the inventory hands things over at the same distance.
- Hostiles notice whoever of you they see. The dead stay where they fell. The game ends when your own character dies.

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

- Everything has its weight from Fallout 2 (`game/weights.js`): ammo by the pack, guns with what is in them. Whoever carries more than their Carry Weight, 25 + 25 x Strength, is bent over, staggers along at two thirds
  of the pace and can't run. Nothing stops you from picking up more. The inventory shows the weight, and in red when it is too much.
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

Options, Dev override, New location: **Urban** is a town, **Vault** a vault, and **Police station** a derelict one on a road through the desert. All are made anew each time from a seed.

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

`game/police.js` makes the police station, one storey of the tiles in `assets/police_station/`: lobby, squad room and interview room in front, cells, armory and the chief's office at the back, and a corridor in between. The order and size of the rooms change. A few people shelter there, and nobody is hostile.

## Map editor

Settings > Mod tools > Map editor. Assets are on the left, sorted by what they are for; drag them onto the map, or click one to paint with it.

| | |
|---|---|
| Select (V) | drag assets about. Shift+click adds one, Shift+drag all in a box that stand in the 2 m zone of the edit height |
| Paint (B) | drag to lay floors, boxes and rock. A wall becomes a straight line |
| Rectangle (U) | drag to fill an area. A wall goes all round it, with its corners |
| Road (T) | drag a road 4 or 7 m wide, with sidewalks. Crossings and junctions come by themselves |
| Building (H) | drag a building of 6 to 60 m a side: concrete or brick, one to six storeys, whole or ruined |
| Pick (I) | paint with the asset under the cursor, at its height |
| Page Up, Page Down | edit height 0.1 m up or down, also while dragging. With Shift: to the next 2 m |
| Height bar | click or drag to set the edit height. Only what is at or below its 2 m zone shows |
| R | turn the selected asset, or the one to be painted. A building swaps its length and width |
| Delete | remove what is selected |
| Ctrl+Z, Ctrl+Y | undo, redo: up to 200 steps |
| Ctrl+X, C, V, D, A | cut, copy, paste, duplicate, select all |
| Ctrl+S | save. With Shift: save as |
| P | play from the cursor. Play in the menu bar starts at the start; Menu > Back to editor, or dying, brings you back |
| C | check the map: blocked start, stairs that lead nowhere, places nobody can get to. Click a line to go there |
| / | search the assets |
| Right or middle button, arrow keys | move the view |
| Wheel, G | zoom, grid |
| Escape | let go, back to Select, or leave |

On a Mac it is Cmd in place of Ctrl.

The star on an asset makes it a favorite. Favorites and the last nine used are at the top of the list. Edit > Generate makes a town or a vault with the game's own generators, to go on from. To play a saved map: Menu > Dev override > New location > Load map, or add `?map=name` to the address.

**Roads, buildings and prefabs** stay in one piece. Select one to change its settings, or pull at its handles. A building is built anew then: what you put inside stays, but changes to its own walls and floors are lost. Break apart makes single assets of it, for good. An end of a road that comes within 3 m of another road joins it. Roads replace the ground, never floors indoors. A new building clears the ground it stands on, but for people.

**Prefabs:** select anything, then Save as prefab. It shows up in the list, to be dragged in whole. Roads and buildings in it can't be resized any more.

Every 30 seconds unsaved work is copied, and the editor offers it when it opens after a crash.

Good to know:

- An asset takes the place of one of its kind in the same spot: a floor replaces a floor, a wall a wall.
- Floors can be walked on at the ground and at 2, 4, 6 m and so on. At other heights they are solid things to hide behind or walk under. Nothing below the ground can be reached.
- Stairs climb 2 m, north or east, and need a floor at the top. They cut their own gap in it.
- In a vault map, all that has no floor is rock.
- A wall stands on the cell it is painted on, along the side it is turned to (R), and outside of the floor it encloses. A rectangle puts walls round the outside of the area you drag. So does a wooden fence, with posts and braces at its corners. For a gate, delete one piece, then put a short piece and a post on the cell at each side.
  Police station walls do the same, with columns at their corners. For a doorway, paint a lintel over one piece. For a frame, put a short wall and a column on the cell at each side. In a vault map use those listed as underground and in rock.
  Those of vaults keep to the old rule: along the south and west sides of the cells.
- Caps, trims, posts and the frames of doorways come by themselves, wherever a wall has no floor on top and is not between two rooms.
- The ground lies at 0 or 0.1 m lower, nowhere else. Lower a tile, and all eight cells around it bend down to it, with or without tiles. Curbs and the floors of buildings stay level. The Road tool lowers its roads for you.
- Page Up and Page Down move what is selected by 0.1 m, with Shift by a storey.
- Doors slide on the ground floor only.

### Files

| | |
|---|---|
| `mod_tools/map_editor/maps/official/` | maps that come with the game |
| `mod_tools/map_editor/maps/user/` | yours. Git leaves these out |
| `mod_tools/map_editor/maps/autosave/` | the copy of unsaved work. Git leaves it out |
| `mod_tools/map_editor/prefabs/` | the same for prefabs |

The editor only writes to `user`. To make a map official, move its file. If both have a map by one name, yours is used. Each is one `.json`: a plain list of assets with a place, height and turn (`game/maps.js`), and the plans of roads and buildings. Everything else, such as cover and paths, is worked out when the map is loaded. The tests turn generated towns and vaults into maps and back, and check that nothing is lost.

## World rules

- Units are meters, z up, as in Blender. One cell is 1 m.
- **Camera:** orthographic, 25.66 degrees down, turned 30 degrees (`engine/camera.js`), the Fallout 1/2 trimetric view.
- **Buildings** follow `johnson_prompt_demo.blend` (`engine/walls.js`), and a test compares the result with the demo's coordinates, box for box. They are grey boxes until there are tiles for them:
  - A storey is 2 m: 1.9 m of wall and 0.1 m of floor. The same 1.9 m wall serves inside and out.
  - Walls are 1 m segments, 0.2 m thick, each on one cell. Outer walls stand outside of the floor they enclose, on all four sides, so every floor tile is a whole one. A building therefore takes 0.2 m of the cells around it.
  - An outer wall has a cap 0.2 m wide, from 1.9 to 2 m, that fills the gap beside the floor above. An upper storey's walls stand on it. A wall between two rooms has none: the floor above runs over it.
  - A set of tiles may have a trim, 0.1 m out from the cap, that hides the joint outside. Here concrete has it and brick doesn't.
  - Where walls meet at an angle there is a post, 0.2 x 0.2 m, and next to it a wall may be 0.8 m long. The same goes for the frames of a doorway, which is 1 m wide and 1.8 m high (1.7 m in the demo, but people are 1.76 m tall).
  - A wall inside stands on the cell to its south or west, or in line with the outer wall it carries on (`World.standWalls()`).
  - Windows are not in the demo: they go from 1 to 1.8 m.
- **Vaults** are as they were: textured walls 2 m high, on the south and west sides of the cells, and no storeys.
- **Floors** all follow one rule, on the ground and above it: a top with 0.1 m of thickness under it. `World.slabs` lists them, one or more for each cell. The top takes the tile,
  and on the ground it may lean. The sides are drawn only where no other floor adjoins, such as around a hole or the gap over stairs, and the undersides never, as the camera looks down.
  Ground that bends has no sides, since its cells share their corners. A curb is twice as thick, down to the foot of the road, and shows its face. Shots stop at every floor (`World.meet`). Sight stops at upper floors and walls, not at the small steps in the ground.
  Nothing gets through the ground, so basements would need more work. Tiles are flat and need no thickness of their own.
- **Storeys** are 2 m apart, any number of them. An upper floor lies level with the caps around it, on top of the walls inside. The walls below stay whole, for when the storey above is hidden.
- **Stairs** take 1 by 3 cells, with a free cell at both ends: ten steps of 0.2 m, up to the north or the east, where the camera sees them best. The floor above has a gap
  over them with a railing round it, which stops people but not shots. Going up or down costs no more action points than the cells do.
- **Roads** follow `johnson_prompt_demo.blend`: 0.1 m below the sidewalk. A curb is a level block, 0.2 m thick, whose face stands on the line between the cells. All other ground bends down to the road (`World.tops()`). Arterial roads are 7 cells wide, local ones 4, and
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
| 1.9 | everyone | grenades only |

Window sills are at 1.0, so a window works like a waist-high wall.

## Animation

The moves are GoatBoy's, animated by hand for the critter kit of [M.U.C.K.](https://github.com/HogLord69/MUCK), a Fallout 2 map editor, and used under
the Apache License 2.0. `tools/bake_moves.py` turns the kit's `ncr_ranger.npz` into `game/moves.js`, keeping only which way each bone points, so
the dummy keeps its own proportions. Crouching, crawling and lying prone, which the classic games don't have, are made from the standing moves.

Those moves were made for one woman. `game/stance.js` fits them to men and women: at rest and when aiming both feet are flat on the ground and the
legs follow from there. Men stand with their feet farther apart and their hips level. Women stand narrower, with more weight on one leg. Which leg
that is, and how wide the stance, differs a little from one person to the next. A man's hips swing less when he walks. From a Strength of 6 up people swagger, more with each point (`swagger()`), and those who carry too much stagger (`stagger()`). Half of the people met are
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

`assets/goth_conc/` and `assets/red_brick/` are a ruined pre-war city: 58 pieces in gothic concrete and plaster, and 20 in red brick with plaster behind, half of them for upper storeys. Together they stand in for every wall of the "nec" set in *Fallout 2*, and they fit each other.
**The game doesn't use them at the moment**: they are 2 m high and made for the near sides of cells, from before buildings had 1.9 m walls with caps. They follow the rules above, in the same kinds of file, with these differences:

- The +x side of a wall is the outside, in concrete (`wall_`) or brick (`red_brick_`); the other is the plaster inside. `inner_` walls are plaster on both sides, some with
  wallpaper, some down to the slats. All `inner_paper` pieces have the same edges, so they go next to each other in any order.
- Every `red_brick_` piece has a `red_brick_upper_` one for the storeys above, for example `red_brick_upper_wall`: brick down to the floor, without the pale and burgundy plinth but with the gray rail. It has the same shape, cells
  and collision boxes, and goes 2 m higher, on top of the one below.
- `goth_conc.json` and `red_brick.json` say under `nec` which classic walls an asset stands for.
- Their colors are fitted to the classic walls as the game draws them, on average between 9 AM and 3 PM: `LIGHT` in `tools/goth_faces.py`. Change that, not the tint in the game.
- `corner_`, `red_brick_corner` and `inner_corner` are outside corners, both walls in one cell. Those with a name have an ornament. Eagle, herald, sentinel and winged are new,
  and herald and sentinel stand in for two of the classic ones; the others are after the originals. In the game's view turn one by 180 degrees for the near corner of a building.
- Where a building bends inward, a `post_` fills the corner. Where one wall meets the back of another, it is an `inner_short`, or `inner_short_left`.
- `_broken_left` and `_broken_right` are where a wall has come down, seen from outside. Those of red brick have lost whole bricks, so they step along the mortar, and have no iron in them. `gate` is four cells wide, `red_brick_round_window` two, and its middle stands 0.2 m out from the wall. `wall_speaker` is recessed: shaped like a loudspeaker, in a round hole over a channel and a pedestal; `wall_timber` has shattered planks before a black recess; `wall_curve` goes around a whole cell.

`assets/desert/`, `assets/road/` and `assets/curb/` are the ground: one tile for each of the 49 "edg", 39 "road" and 55 "curb" floor tiles of *Fallout 2*, under the same number
(`desert_1000` is edg1000, `curb_01` is curb01; `classic` in the .json files). Unturned, they lie as the classic ones do, with north at +y.

- **The game doesn't use `curb` at the moment**: its tiles have a gutter and slopes of their own, from before curbs were solid blocks. A plain gray block stands in for all of them.
- Desert and road tiles are flat, with four vertices each; the rest is in their maps. Curbs have a stone 0.2 m wide with a gutter before it, and slabs that are broken, sunk or tilted.
- A road tile has its own level at z = 0, so put it at `level`, -0.1. Desert goes there too where it is part of a road, and at 0 elsewhere.
- `corners` says what is at the north-west, north-east, south-west and south-east corner. Desert: 0 smooth, 1 cracked. Road: 0 asphalt, 1 open ground. Curb: 0 paving, 1 open ground.
  Two tiles of a set fit side by side if the corners they share are the same. `curb` is the side the road is on; `inner` means that only a corner of the road reaches in.
- In the `curb` tiles the open ground slopes down to the road where the curb is broken.
- `road_06` and `road_07` have a yellow line, along x and along y (`line`). `road_06_fade_e_1` is the same line worn off toward the east: painted at its west side, bare at its east side. `fades` says which side is bare.
  There are two for each end. For a stretch without paint, going east: `road_06`, `road_06_fade_e_…`, any number of `road_02`, `road_06_fade_w_…`, `road_06`.
- Do not turn them: the fine detail along their sides would no longer meet. There is a tile for every direction.
- Their colors are fitted to the classic ones as the game draws them, on average between 9 AM and 3 PM: `LIGHT` in `tools/ground_faces.py`.

`assets/wood_floor/` and `assets/cement_floor/` are floors for rooms: flat 1 m tiles as well, four vertices each, with their top at z = 0.

- `wood_floor_brown_1` to `_8`, `wood_floor_gray_…` and `wood_floor_pale_…` stand for crbm004, crbm007 and crbm013. Boards run north to south. Any two tiles of a color fit side by side, so pick at random.
  Do not turn them. `broken` marks the two where the end of a board is gone: use those less often, they catch the eye.
- `cement_floor_1` to `_8` stand for cmt1000 to cmt8000 (76 to 83 in M.U.C.K.). Each has a joint all around, so they fit in any order. The classic maps use 5 to 8, the dirty ones, about a third as often as 1 to 4,
  and hardly ever put the same tile twice in a row.

The map editor has them. Buildings that the game makes have plain gray floors for now.

How towns use the ground (`game/ground.js`):

- `World` keeps three lists by corner, (w + 1) x (h + 1), so cells that touch share them: `height` in steps of 0.1 m, `dirt` (1 for open ground, 0 for paving or asphalt) and `cracked`.
  A corner is a step lower if any cell that touches it is (`road`), and 0 otherwise. Cells in `flat` stay level whatever lies beside them: curbs, and floors indoors.
- Noise from the town's seed paints open ground and cracks. Then `settle()` takes back what no road tile has. A cell with open ground at all four corners gets a desert tile, a road its road tile, and any other a curb.
  Next to a curb the road is plain: the tiles with a gutter (`road_01`, `03`, `04`, `05`, `09`) are only in the map editor. `road_08` is not used: it is brown all over and shows as a square.
- Yellow lines run down the middle of arterial roads, planned as whole stretches (`centerLines()`). They fade out next to broken asphalt and at patches where noise says the paint has worn off.
  At a crossing half of them end cleanly and half are worn. Bits shorter than three cells are left out.
- Walls reach down to the ground they stand on, on either side of a curb.
- Desert and road tiles lean to the heights of their corners, in the shader. Each is two triangles that meet from south-west to north-east, and `World.floor()` splits them the same way.
- Blood, soot and rings are painted over the finished picture wherever its depth says there is ground, so they follow slopes and curbs.
- Until the tiles have loaded, the ground and floors are plain.

`assets/low_walls/` is a wooden post-and-rail fence 1 m high, for the "fen" walls of *Fallout 2* (`fen` in the .json lists which). In towns every 1 m fence round a lot is made of it (`game/fences.js`); those of 0.5 m are plain walls. In the map editor it is under Cover.

- It stands on one cell, in the 0.2 m along its +x side, as outer walls do: what it surrounds is beyond that side, and the rails are on the other. Tiles 1 m long have rails from end to end, alike at both ends, so any two fit.
- `fence_1` to `_3` are the same but for their wood. `fence_broken` has a snapped rail.
- `fence_post` is a thick post, 0.2 m square, for corners and beside gates. It stands in the +x, +y corner of its cell: at a corner of the fence, that is the cell between the two sides.
- `fence_brace_left` and `_right` go beside a corner post, on their left or right as seen from outside, with a brace that holds it up. `fence_short_left` and `_right` are the same but 0.8 m long: they share their cell with a post, so that a gate of one cell is a full 1 m wide. An inward corner takes two of them and a post on one cell.
- 28 to 75 vertices a tile. Rails have no underside, as the camera never sees it. The collision boxes are solid, like those of other low walls. In *Fallout 2* these fences could be shot through.

`assets/police_station/` is a derelict police station, after `police_station` in `johnson_prompt_demo.blend`: damp concrete above, a rail, and green tiles below, on both sides. It is in the map editor, and Dev override > New location > Police station is built of it.

- It follows the plan of buildings: walls 0.2 m thick along the +x side of their cell, 1.9 m high, windows and doorways as in `engine/walls.js`. The rail stands out 3 cm.
- `wall_1` to `_4`, `wall_short` and `wall_short_left` (0.8 m, for beside a column on the same cell, at its +y or -y end), `column` (0.2 m, for corners, junctions and beside doorways), `corner` (two short walls and a column on one cell), `window`, and `lintel`, which goes over a doorway of 1 m between two columns.
- Underground, where rock is 2 m high, use those ending in `_tall`, and `_rock` for walls with rock behind, as in the vault set. `column_rock` is for the corner of a room, `corner_rock` for rock that juts into one. They go with `caves_solid`.
- Any two pieces fit. The tiles are 10 cm square, so every piece ends on a joint. Put a column where a wall ends.

Rebuild with `blender -b --factory-startup --python tools/build_caves.py`, then the same with `tools/build_vault.py`, which needs the rock (Blender 5.2, half a minute
and a minute). `tools/build_elevator.py` takes a minute as well, and needs the rock too.
They overwrite `assets/caves/`, `assets/vault/`, `assets/elevator/`, and `caves.blend`, `vault.blend` and `elevator.blend` in `assets/source/`. `tools/build_goth_conc.py` and `tools/build_red_brick.py` do the same for
`assets/goth_conc/` in two minutes and `assets/red_brick/` in one. `tools/build_low_walls.py` and `tools/build_police_station.py`, which needs the rock, take ten seconds each. For the ground it is `--python tools/build_ground.py -- desert`, or `road`, `curb`, `wood_floor` or `cement_floor`: about a minute each.

## Dialogue editor

Settings > Mod tools > Dialogue editor. This is Flowchat, a node editor for conversations with NPCs and what they say in passing. It runs in the browser. [Its README](mod_tools/flowchat/README.md) explains how to use it. The game doesn't use its dialogues yet.

Dialogues are saved in `mod_tools/flowchat/dialogues/`, in folders if you like, for example one for each area. Git leaves yours out. See also [Private files](#private-files).

## Campaign designer

Settings > Mod tools > Campaign designer. A place to write a campaign's design document. The game does nothing with it yet.

**Areas** (settlements, dungeons and so on) are the tabs across the top, after the Campaign tab. The open tab's pages are on the left. The layout of an area is in `mod_tools/campaign_designer/CLAUDE.md`.

**Cards:** each area, location, character, faction, creature, item, quest and flag is a card. Write it once, and pick it wherever it is needed. In a picker, type to search, or to name a new card and make it on the spot. The game's own items are in there too. "Used in" at the bottom of a card shows what links to it. Deleting a card that is in use asks first.

**Fronts and Grim Portents** hold the grander arcs: who is against the player, what they are after, and three signs that they are getting there. They are numbered in order of time. Drag to reorder.

**World map:** add an image (.png, .jpg, .gif, .webp, .avif or .bmp) on the Campaign tab, or drop one on the page. Click the map to place an area there: type a name for a new one, or pick one that isn't on the map yet. Each has a green circle. Click a circle to open its area, or drag it to move it. Under the map, choose whether it is large, medium or small, or press × to take it off. An area doesn't need a circle, and keeps its tab without one.

**Portraits:** a character can have a square image, to the left of the name. Click the empty square to add one, or drop an image on it, then drag the frame to what you want to show, and its corners to resize it. Click a portrait to crop it anew, change it or remove it. The whole image is kept.

**Formatting:** click into a text box, and a bar opens at its top. It has headers, bold, italic, underline, strikethrough, lists, URL and Clear formatting. Pasted text keeps its headers, lists, links and the like; pictures and colors are left out. One-line boxes, such as names, have no formatting.

**What the pages work out by themselves:** Monster Roster adds up the experience. Location Checklist shows which stats, skills and kinds of character have something to do here, and in how many other areas. End Movies gives the time it takes to read the narration aloud. All of it comes from what you enter elsewhere.

**Map and Map Key:** add an image of the area, then click it to place its locations as numbered pins. Drag a row of the key to number them anew.

**Quests** and characters are made under the heading they belong to, such as Main Quests or Companions. Merchant and floating quests have a description only, for now. Significant NPCs are major, moderate or minor, and are listed in that order. Drag to reorder those of the same significance.

| | |
|---|---|
| Handle (≡) | drag to put cards and rows in order, or click it and press Up or Down |
| Tabs | drag to move them |
| !2 | warnings, shown on the card. They never stop you from saving |
| Number beside a page | how many cards are on it |
| Ctrl+Z, Ctrl+Y | undo, redo: up to 200 steps |
| Ctrl+B, I, U, K | bold, italic, underline, link |
| Ctrl+click | open a link |
| Arrow keys, Delete | on the world map: move the chosen circle, take it off |
| Ctrl+F | search all areas |
| Zoom | makes everything 80% to 200% of its size. It is remembered. Click the number for 100% |
| Ctrl+S | save now. It is saved by itself a second after each change |

Every area has the same pages. Leave empty what you don't need. An archived area is out of the way, at the end of the tabs.

Campaigns are in `mod_tools/campaign_designer/campaigns/user/`, one `.json` each. Images are in `images/` in there, and stay when they are no longer used, so that undo and backups still work. As a campaign is opened, a copy goes into `campaigns/backup/`, in place of the last one. Git leaves both out. Don't open one campaign in two windows: the last to save wins.

### Private files

Campaigns and dialogues can be kept in a git repository of their own, to work on them from more than one device. Clone it, and add its folder to
`~/.config/project-johnson/settings.json` (`%APPDATA%\project-johnson\settings.json` on Windows) as `"mod_files": "/path/to/it"`. It has `campaigns/` and `dialogues/`; put `backup/` in its `.gitignore`. The branch is `main`.

- The game commits, fetches, merges and pushes when it starts, before a list of files is shown, 20 seconds after the last save, and when it ends. Sync in the toolbar does it at once.
- Campaigns are merged card by card, and field by field within a card. If the same field was changed in two places, this device's stays and the other version is kept whole as "... conflict (date)". So is a dialogue that was changed in two places.
- "Changed elsewhere: reopen" means a newer version of the open file came in. Saving is still safe: it is merged, too.
- Git doesn't keep empty folders.

### Android

`android/` is a web app with the campaign designer and the dialogue editor, for a phone or tablet. It works without a connection and without the game's server: the files are kept on the device and synced with the private repository on GitHub, by the same rules as above.

1. Open the app's page in Chrome, then menu > Add to Home screen.
2. Make a fine-grained token on GitHub for the private repository alone, with Contents: Read and write.
3. Enter the repository (owner/name) and the token. The token stays on that device. If the device is lost, delete the token on GitHub.

What is open is saved when the app goes out of sight. A dialogue without a name is then kept as "unsaved (date)". Sign out removes all files and the token from the device.

`node tools/build_android.js <folder>` puts the website together, and `.github/workflows/android.yml` publishes it on GitHub Pages. It holds the tools only, no campaigns or dialogues.

## Code

- `engine/`: renderer (matcap, cavity, outlines, wire figures), camera, input, textured tiles, grid world and collision, `walls.js` what walls are made of, pathfinding, particles, `effects.js` how blood, fire and smoke look, audio, and `acm.js` for
  Fallout 2's sound format.
- `android/`: `app.js` its pages, `sw.js` the service worker, `device.js` the files on the device in place of `serve.py`, `github.js` GitHub's API, `merge.js` the same merging as in `sync.py`; change both together, a test compares them.
- `sync.py`: keeps campaigns and dialogues in step with a private repository; `mod_tools/sync.js` is its button.
- `serve.py`, `fallout2.py`, `mapfiles.py`: local server, folder browser, reader for Fallout 2's archives, and saved maps and campaigns. They answer only the game's own page.
- `game/`: `rules.js` character sheet, to-hit and damage; `weapons.js` table and models;
  `items.js`, `bag.js` what can be carried, and carrying, loading and handing it over; `combat.js` attacks, projectiles and blood; `blasts.js` explosions and fire;
  `battle.js` turns, real time and enemy decisions; `people.js` townsfolk, dwellers and raiders; `town.js`, `vault.js`, `police.js` generators, `storeys.js` upper floors and stairs, `cutaway.js` which of them are hidden, `ground.js` the ground of towns, `fences.js` their fences; `maps.js` what a map is, `assets.js` what can be in one, `building.js`, `roads.js` buildings and roads for the map editor, `mapfiles.js`, `maplist.js` loading and saving; `doors.js`; `character.js`; `rig.js` draws the dummy;
  `poses.js` poses and mixing them, `stance.js` how men and women stand and walk, `animate.js` which move plays when, `moves.js` the moves themselves, `deaths.js` the messy ends; `sun.js`; `changes.js` the change log; `buffs.js` the Dev override's characters; `sounds.js` which sound goes with what; `music.js` tracks and where they play; screens in `title.js`, `creation.js`, `inventory.js`, `panels.js`, `hud.js`, with texts in `texts.js`;
  `main.js` ties it together.
- `mod_tools/`: a folder for each mod tool, with what is made with it.
  `mod_tools/map_editor/`: `editor.js` the screen, `assetlist.js` its assets, `mapedit.js` what it does to a map, `mapcheck.js` warnings, `mapdraw.js` how it draws a map, `editor.css`. What the game needs of maps is in `game/`.
  `mod_tools/flowchat/`: the dialogue editor, loaded when opened. Its README lists the files.
  `mod_tools/campaign_designer/`: `schema.js` what each kind of card holds and which pages there are, `campaign.js` cards, links, undo and files, `checks.js` warnings, `files.js` saving; `designer.js` the screen, `form.js` its fields and pickers, `rich.js` formatted text, `richbox.js` its boxes and bar, `questpage.js`, `worldpage.js`, `areapages.js` what the pages of an area work out, `portrait.js` portraits and cropping, `picture.js` images with circles and pins, `designer.css`.
- `tools/bake_moves.py` (needs NumPy): makes `game/moves.js`.
- `tools/build_caves.py`, `tools/build_vault.py`, `tools/build_elevator.py`, `tools/build_goth_conc.py`, `tools/build_red_brick.py` (need Blender): make the tiles. `tools/tiles.py` is what they share. `goth_faces.py` paints the
  city's walls, `goth_sculpts.py` shapes its ornaments.
- `tools/build_ground.py` (needs Blender): makes the ground. `ground_faces.py` paints it, `ground_curbs.py` lays out and shapes the curbs.
- `npm test` (Node 18+): maps, campaigns, dialogues, vault, cave, city and ground tiles, vaults, walls, towns, their upper storeys and their ground, paths, cover, rules, every weapon in every mode, whole battles, moves, deaths, blood and blasts, the sun,
  the folder link and sound decoding.

The change log on the title page is `game/changes.js`. Add to its first entry with every commit. A commit can't contain its own number, so
that entry has none until the next commit fills it in and starts a new one.

## Not there yet

Textures for stairs, roofs. Blood and soot leave no mark on stairs.
Experience, stat-changing drugs, talking, door leaves in towns, climbing over low walls, footsteps, voices, saving.
Combat skills, Sneak, First Aid and Doctor do something; the other skills, and five traits, are only on the sheet, which says so.
A prone body can poke through a wall it lies against, because movement only keeps the character's middle clear.

## Sources

See [ATTRIBUTIONS.md](ATTRIBUTIONS.md).

## License

[MIT](LICENSE), © 2026 ShockBock: use it for anything, but keep the copyright notice and license text with it.

`game/moves.js` is made from GoatBoy's work and is under the [Apache License 2.0](licenses/Apache-2.0.txt).

The files in `fonts/` are not covered by it: they belong to their own makers, under their own terms.
