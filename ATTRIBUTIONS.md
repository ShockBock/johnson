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

All models and textures in `assets/vault/`, `assets/elevator/`, `assets/caves/`, `assets/goth_conc/`, `assets/red_brick/`, `assets/desert/`, `assets/road/`, `assets/curb/`, `assets/wood_floor/`, `assets/cement_floor/`, `assets/low_walls/` and `assets/police_station/` are made from scratch by the scripts in `tools/`. These were looked at; nothing was copied from them.

Black Isle Studios (1998) 'depolvb.map', 'gecktunl.map' and 'klatoxcv.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the rock of the cave tiles.

Black Isle Studios (1998) 'denbus1.map', 'denbus2.map', 'klamall.map', 'ncrent.map', 'newr1.map' and 'reddown.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the walls and ornaments of the gothic concrete and red brick tiles.

Black Isle Studios (1998) 'denbus1.map', 'desert2.map', 'newr1.map' and 'redment.map', and the floor tiles 'edg', 'road' and 'curb', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the desert, road and curb tiles: which tile goes where, and their colors.

Black Isle Studios (1998) the floor tiles 'crbm004', 'crbm007', 'crbm013' and 'cmt1000' to 'cmt8000', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the wood and cement floor tiles: their pattern, wear and colors.

Black Isle Studios (1998) 'modinn.map' and the wall art 'fen1000' to 'fen9019', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the fence of the low walls: its pieces, proportions and colors.

Black Isle Studios (1998) the wall art 'va', 'vt', 'mmb', 'ncrdor', 'dv', 'sad' and 'vwl', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the style of the police station tiles: flat colors, fine grain and lit edges.

Black Isle Studios (1998) 'vault13.map', in *Fallout 2* [Video game]. Interplay Productions.
Reference for the colors, slabs, fittings and rising doors of the vault tiles, and for the elevator.

Designing Buildings (no date) *Types of stain on buildings*. Available at: https://www.designingbuildings.co.uk/wiki/Types_of_stain_on_buildings (Accessed: 28 December 2026).
Reference for the water stains of the police station tiles.

Project 2241 (2026) *Fallout 2 Remastered in HD — Klamath Walkthrough* [Video]. 23 December. Available at: https://youtu.be/duXBtuVJlhg?t=395 (Accessed: 24 December 2026).
Reference for the painting style and weathering of the vault tiles, and the broken rock of the cave tiles.

Abdurakhman (no date) *Restyling Van Buren* [3D models]. Available at: https://abdurakhman.itch.io/restyling-van-buren (Accessed: 24 December 2026).
Used as reference only, for which vault tiles to make. Its page states no license, so none of its models or textures are included or adapted here.

INGSOC1984 (2026) *Mega Architectural Ornaments & Emblems Bundle* [3D models]. 15 January. Available at: https://sketchfab.com/3d-models/mega-architectural-ornaments-emblems-bundle-402eceb8465e45f3adf9ba4556f746f0 (Accessed: 24 December 2026).
Inspiration only, for the eagle, herald, sentinel and winged corners of the gothic concrete tiles. None of its models or textures are included or adapted. CC BY 4.0.

## Game Data

Black Isle Studios (1998) *Fallout 2* [Video game]. Interplay Productions.
Source of the weapon, ammo and armor statistics, weights and item names in `game/weapons.js`, `game/items.js` and `game/weights.js`. The game's own files are not included: players link their own copy.

GameBanshee (no date) *Fallout 2: Charisma*. Available at: https://gamebanshee.com/fallout2/primarystatistics/charisma.php (Accessed: 26 December 2026).
Source of the rule for how many companions may come along, in `game/rules.js`.

## User Interface

Avellone, C. (no date) *Tibbets Prison design document* [Design document for *Van Buren*]. Black Isle Studios. Available at: https://fallout.fandom.com/wiki/Tibbets_Prison_design_document (Accessed: 28 December 2026).
Reference for the pages of the campaign designer in `mod_tools/campaign_designer/`. Some of the writing prompts follow its wording. The wiki's text is under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

Micro Forté (2001) *Fallout Tactics: Brotherhood of Steel* [Video game]. 14 Degrees East.
Reference for the layout of the interface bar in `game/hud.js` and for controlling a squad. No code or pictures were copied.

Shea, M. E. (2018) *Return of the Lazy Dungeon Master*. Independently published, pp. 48-49. Available at: https://slyflourish.com/return_of_the_lazy_dm.html (Accessed: 29 December 2026).
Source of the fronts and grim portents in the campaign designer, `mod_tools/campaign_designer/schema.js`. The author writes as Sly Flourish. The prompts are paraphrased.

Vogler, C. (1998) *The Writer's Journey: Mythic Structure for Writers*. 2nd edn. Studio City, CA: Michael Wiese Productions.
The stages of the hero's journey worksheet in the campaign designer, `mod_tools/campaign_designer/schema.js`, are a shortened form of the ones made known by this book, which builds on Joseph Campbell's *The Hero with a Thousand Faces*.
**Source to be found:** the worksheet's questions are quoted from elsewhere. Where they come from is not known yet.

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

## Names

The forenames and surnames in `data/names/` are historical and made-up ones mixed. The historical ones were chosen by hand and kept only if they appear as a person's name in at least one of these books, which also cover England and some later history. Years are those of the Project Gutenberg editions.

Ames, A. (2003) *The Mayflower and Her Log; July 15, 1620–May 6, 1621*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/4107 (Accessed: 26 December 2026).

Bardsley, C.W.E. (2012) *Curiosities of Puritan Nomenclature*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/39284 (Accessed: 26 December 2026).

Bradford, W. (2008) *Bradford's History of 'Plimoth Plantation'*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/24950 (Accessed: 26 December 2026).

Cogswell, W. (ed.) (2015) *The New England Historical & Genealogical Register, Vol. 1, No. 1, January 1847*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/49151 (Accessed: 26 December 2026).

Cogswell, W. (ed.) (2014) *The New England Historical & Genealogical Register, Vol. 1, No. 2, April 1847*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/45763 (Accessed: 26 December 2026).

Cogswell, W. (ed.) (2015) *The New England Historical & Genealogical Register, Vol. 1, No. 3, July 1847*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/50758 (Accessed: 26 December 2026).

Drake, S.G. (ed.) (2016) *The Witchcraft Delusion in New England: Its Rise, Progress, and Termination (Vol. 3 of 3)*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/53412 (Accessed: 26 December 2026).

Earle, A.M. (2013) *Child Life in Colonial Days*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/43863 (Accessed: 26 December 2026).

Earle, A.M. (2023) *Colonial Dames and Good Wives*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/71532 (Accessed: 26 December 2026).

Holliday, C. (2005) *Woman's Life in Colonial Days*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/15488 (Accessed: 26 December 2026).

Horton, G.F. (2016) *Horton Genealogy or Chronicles of the Descendants of Barnabas Horton, of Southold, L. I., 1640*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/53259 (Accessed: 26 December 2026).

Hutchinson, T. (2024) *The Witchcraft Delusion of 1692*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/72626 (Accessed: 26 December 2026).

Marble, A.R. (2005) *The Women Who Came in the Mayflower*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/7252 (Accessed: 26 December 2026).

Noyes, E.J.R.C. (2023) *The Women of the Mayflower and Women of Plymouth Colony*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/70031 (Accessed: 26 December 2026).

Perley, M.V.B. (2017) *A Short History of the Salem Village Witchcraft Trials*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/54042 (Accessed: 26 December 2026).

Taylor, J.M. (2004) *The Witchcraft Delusion in Colonial Connecticut (1647-1697)*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/12288 (Accessed: 26 December 2026).

Upham, C.W. (2006) *Salem Witchcraft, Volumes I and II*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/17845 (Accessed: 26 December 2026).

Various (2007) *Colonial Records of Virginia*. Project Gutenberg. Available at: https://www.gutenberg.org/ebooks/22594 (Accessed: 26 December 2026).

donjon (no date) *Random name generator* [Computer program]. Available at: https://donjon.bin.sh/code/name/ (Accessed: 26 December 2026).
Made the other names out of the historical ones, which were then picked by hand. Public domain. The program itself is not included.

## Sound Effects

Black Isle Studios (1998) *Fallout 2* [Video game]. Interplay Productions.
All sound effects are played from the player's own copy. None are included.

## Fonts

Bitstream Inc. (1993) *Gothic 821 Condensed BT* [Font]. File: `fonts/gothic_condensed.TTF`.

Caisse, S. (2002) *Fallouty* [Font]. File: `fonts/r_fallouty.ttf`.

Hatagaya, J. (2002) *JH_Fallout* [Font]. File: `fonts/JH_FALLOUT.TTF`. Not used yet.

The Michroma Project Authors (2011) *Michroma* [Font]. Available at: https://github.com/googlefonts/Michroma-font (Accessed: 23 December 2026). File: `fonts/Michroma-Regular.ttf`. SIL Open Font License 1.1. Not used yet.
