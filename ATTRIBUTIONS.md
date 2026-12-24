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

## Level Design

Black Isle Studios (1998) 'vault13.map', 'vault15.map' and 'vctyvlt.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the rules by which `game/vault.js` lays out vaults. No map or part of one was copied.

## 3D Models

All models and textures in `assets/vault/` and `assets/caves/` are made from scratch by the scripts in `tools/`. These were looked at; nothing was copied from them.

Black Isle Studios (1998) 'depolvb.map', 'gecktunl.map' and 'klatoxcv.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the rock of the cave tiles.

Black Isle Studios (1998) 'vault13.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the colors, slabs and fittings of the vault tiles.

Project 2241 (2026) *Fallout 2 Remastered in HD — Klamath Walkthrough* [Video]. 23 December. Available at: https://youtu.be/duXBtuVJlhg?t=395 (Accessed: 24 December 2026).
Reference for the painting style and weathering of the vault tiles, and the broken rock of the cave tiles.

Abdurakhman (no date) *Restyling Van Buren* [3D models]. Available at: https://abdurakhman.itch.io/restyling-van-buren (Accessed: 24 December 2026).
Used as reference only, for which vault tiles to make. Its page states no license, so none of its models or textures are included or adapted here.

## Game Data

Black Isle Studios (1998) *Fallout 2* [Video game]. Interplay Productions.
Source of the weapon, ammo and armor statistics and item names in `game/weapons.js` and `game/items.js`. The game's own files are not included: players link their own copy.

## Images

Blender Foundation (2026) *basic_bright* [Matcap image]. In: *Blender* (Version 5.2) [Computer program]. Available at: https://www.blender.org (Accessed: 23 December 2026).
Converted to `engine/matcap.png`. CC0 or public domain.

## Sound Effects

Black Isle Studios (1998) *Fallout 2* [Video game]. Interplay Productions.
All sound effects are played from the player's own copy. None are included.

## Fonts

Bitstream Inc. (1993) *Gothic 821 Condensed BT* [Font]. File: `fonts/gothic_condensed.TTF`.

Caisse, S. (2002) *Fallouty* [Font]. File: `fonts/r_fallouty.ttf`.

Hatagaya, J. (2002) *JH_Fallout* [Font]. File: `fonts/JH_FALLOUT.TTF`. Not used yet.

The Michroma Project Authors (2011) *Michroma* [Font]. Available at: https://github.com/googlefonts/Michroma-font (Accessed: 23 December 2026). File: `fonts/Michroma-Regular.ttf`. SIL Open Font License 1.1. Not used yet.
