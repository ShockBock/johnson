# Johnson

Grey-box prototype with its own small engine: plain JavaScript and WebGL2, no libraries, no build step.

Run `./play.sh`. It serves the folder on localhost and opens the default browser. Needs Python 3 and a browser with WebGL2.
`?seed=7` in the address picks a town.

## Controls

| Input | Action |
|---|---|
| Left click / double-click | Walk / run there (running stands up first) |
| Right button | Fire. Hold for the machine gun. Grenade: hold to aim, release to throw |
| Wheel | Zoom |
| C, Z | Crouch, prone (again to stand) |
| 1-5 | Pistol, rifle, machine gun, rocket launcher, grenade |
| Middle-drag, WASD, arrows; Space | Pan; back to the player |
| V | Walls: see-through near player and cursor / low / solid |
| G, H, N | Grid, dummies shoot back, new town |

Shots aimed at the ground fly level, so they pass over low walls. Shots aimed at a body go to the point under the cursor.
A dark line ending in a cube means a wall stops the shot.

## World rules

- Units are metres, z up, as in Blender. One cell is 1 m.
- **Camera:** orthographic, 25.66 degrees down, turned 30 degrees (`engine/camera.js`), the Fallout 1/2 trimetric view.
- **Walls** follow `johnson_wall_demo.blend`: 1 m segments, 0.2 m thick, inner face on the grid line, thickness outwards,
  0.2 x 0.2 post in each outer corner. A test compares the result with the demo's coordinates.
- **Movement** isn't tied to the grid: paths are found over cells, then pulled into straight lines at any angle.

| Wall height | Hides | Can be shot over from |
|---|---|---|
| 0.5 | prone | crouch, stand |
| 1.0 | crouch, prone | stand |
| 1.5 | everyone (heads show) | grenades only |
| 2.0 | everyone | grenades only |

Window sills are at 1.0, so a window works like a waist-high wall.

## Code

- `engine/`: renderer, camera, input, grid world and collision, pathfinding, particles.
- `game/`: `town.js` generator, `rig.js` dummy and poses, `character.js`, `weapons.js`, `combat.js`, `hud.js`, `main.js`.
- `npm test` (Node 18+): walls, camera, towns, paths, cover, weapons.

## Not there yet

Door leaves, climbing over low walls, ammo and reloading, player death, enemy movement, sound, saving.
A prone body can poke through a wall it lies against, because movement only keeps the character's middle clear.

## License

[MIT](LICENSE), © 2026 ShockBock: use it for anything, but keep the copyright notice and license text with it.
