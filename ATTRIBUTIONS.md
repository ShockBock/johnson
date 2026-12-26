# Attributions

Sources used by Project Johnson, by category, in the [King's College London Harvard style](https://libguides.kcl.ac.uk/referencing/harvard?googsrc=ai-uk).

## Animations

GoatBoy (2026) *M.U.C.K. critter kit: hand-animated moves* [Animation data]. In: HogLord69 *M.U.C.K.* [Computer program]. Available at: https://github.com/HogLord69/MUCK (Accessed: 23 December 2026).
Source of all character moves. Changed: `critter_kit/build/hog_rig/hand_f/ncr_ranger.npz` was reduced to bone directions and stored in `game/moves.js`. [Apache License 2.0](licenses/Apache-2.0.txt).

## Coding

Batalov, A. (2022) *fallout2-ce: Fallout 2 for modern operating systems*. Available at: https://github.com/alexbatalov/fallout2-ce (Accessed: 22 December 2026).
Reference for the rules, controls, screen layouts, see-through walls, ammo, looting, when people fidget, and how sound files are named and used. No code was copied.

Blender Foundation (2026) *Blender* (Version 5.2) [Computer program]. Available at: https://www.blender.org (Accessed: 23 December 2026).
Reference for the Matcap shading, Cavity and object outline in `engine/renderer.js`. No code was copied.

Fallout Mods Wiki (no date) *Generating images in 3ds Max*. Available at: https://falloutmods.fandom.com/wiki/Generating_images_in_3ds_Max (Accessed: 22 December 2026).
Source of the camera angles in `engine/camera.js`.

Kreen, M. (2004) *libacm: decoder for InterPlay ACM audio format*. Available at: https://github.com/markokr/libacm (Accessed: 23 December 2026).
Reference for the sound format read by `engine/acm.js`. ISC licence, copyright (c) 2004-2010 Marko Kreen.

HogLord69 (2026) *M.U.C.K.* [Computer program]. Available at: https://github.com/HogLord69/MUCK (Accessed: 24 December 2026).
Used to view the maps listed under Level Design and 3D Models.

Schlick, C. (1994) 'An inexpensive BRDF model for physically-based rendering', *Computer Graphics Forum*, 13(3), pp. 233–246. Available at: https://doi.org/10.1111/1467-8659.1330233.
Source of the approximations used for the shine of wet blood in `engine/effects.js`.

Walter, B., Marschner, S.R., Li, H. and Torrance, K.E. (2007) 'Microfacet models for refraction through rough surfaces', *Rendering Techniques 2007: Eurographics Symposium on Rendering*. Grenoble, France, 25–27 June, pp. 195–206. Available at: https://doi.org/10.2312/EGWR/EGSR07/195-206.
Source of the model of how light is reflected by blood as it dries, in `engine/effects.js`.

## Level Design

Black Isle Studios (1998) 'vault13.map', 'vault15.map' and 'vctyvlt.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the rules by which `game/vault.js` lays out vaults. No map or part of one was copied.

## 3D Models

All models and textures in `assets/vault/`, `assets/elevator/`, `assets/caves/`, `assets/goth_conc/`, `assets/red_brick/`, `assets/desert/`, `assets/road/`, `assets/curb/`, `assets/wood_floor/` and `assets/cement_floor/` are made from scratch by the scripts in `tools/`. These were looked at; nothing was copied from them.

Black Isle Studios (1998) 'depolvb.map', 'gecktunl.map' and 'klatoxcv.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the rock of the cave tiles.

Black Isle Studios (1998) 'denbus1.map', 'denbus2.map', 'klamall.map', 'ncrent.map', 'newr1.map' and 'reddown.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the walls and ornaments of the gothic concrete and red brick tiles.

Black Isle Studios (1998) 'denbus1.map', 'desert2.map', 'newr1.map' and 'redment.map', and the floor tiles 'edg', 'road' and 'curb', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the desert, road and curb tiles: which tile goes where, and their colors.

Black Isle Studios (1998) the floor tiles 'crbm004', 'crbm007', 'crbm013' and 'cmt1000' to 'cmt8000', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the wood and cement floor tiles: their pattern, wear and colors.

Black Isle Studios (1998) 'vault13.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the colors, slabs, fittings and rising doors of the vault tiles, and for the elevator.

Project 2241 (2026) *Fallout 2 Remastered in HD — Klamath Walkthrough* [Video]. 23 December. Available at: https://youtu.be/duXBtuVJlhg?t=395 (Accessed: 24 December 2026).
Reference for the painting style and weathering of the vault tiles, and the broken rock of the cave tiles.

Abdurakhman (no date) *Restyling Van Buren* [3D models]. Available at: https://abdurakhman.itch.io/restyling-van-buren (Accessed: 24 December 2026).
Used as reference only, for which vault tiles to make. Its page states no license, so none of its models or textures are included or adapted here.

INGSOC1984 (2026) *Mega Architectural Ornaments & Emblems Bundle* [3D models]. 15 January. Available at: https://sketchfab.com/3d-models/mega-architectural-ornaments-emblems-bundle-402eceb8465e45f3adf9ba4556f746f0 (Accessed: 24 December 2026).
Inspiration only, for the eagle, herald, sentinel and winged corners of the gothic concrete tiles. None of its models or textures are included or adapted. CC BY 4.0.

## Game Data

Black Isle Studios (1998) *Fallout 2* [Video game]. Interplay Productions.
Source of the weapon, ammo and armor statistics and item names in `game/weapons.js` and `game/items.js`. The game's own files are not included: players link their own copy.

## Images

Blender Foundation (2026) *basic_bright* [Matcap image]. In: *Blender* (Version 5.2) [Computer program]. Available at: https://www.blender.org (Accessed: 23 December 2026).
Converted to `engine/matcap.png`. CC0 or public domain.

## Music

Armstrong, L. (1951) 'A Kiss to Build a Dream On' [Song]. In: *Fallout 2* (1998) [Video game]. Interplay Productions.
Played from the player's own copy, from the jukebox only. Not included.

Fallout Wiki (no date) *Fallout 2 soundtrack*. Available at: https://fallout.fandom.com/wiki/Fallout_2_soundtrack (Accessed: 25 December 2026).
Source of the track titles in `game/music.js`, together with its page on each track.

Morgan, M. (1998) *Fallout 2* [Soundtrack]. In: *Fallout 2* [Video game]. Interplay Productions.
Played from the player's own copy. None of it is included.

## Sound Effects

Black Isle Studios (1998) *Fallout 2* [Video game]. Interplay Productions.
All sound effects are played from the player's own copy. None are included.

## Fonts

Bitstream Inc. (1993) *Gothic 821 Condensed BT* [Font]. File: `fonts/gothic_condensed.TTF`.

Caisse, S. (2002) *Fallouty* [Font]. File: `fonts/r_fallouty.ttf`.

Hatagaya, J. (2002) *JH_Fallout* [Font]. File: `fonts/JH_FALLOUT.TTF`. Not used yet.

The Michroma Project Authors (2011) *Michroma* [Font]. Available at: https://github.com/googlefonts/Michroma-font (Accessed: 23 December 2026). File: `fonts/Michroma-Regular.ttf`. SIL Open Font License 1.1. Not used yet.
