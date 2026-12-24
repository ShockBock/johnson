# 3D asset paradigms

## Geometry
1. Walls and floors: refer to johnson_prompt_demo.blend for heights, widths, placings relative to other tile assets, origin location and so on.
2. Clean, game ready geometry. Vertex budget per tile = 1000 max.
3. Larger assets can be broken up into smaller chunks which conform to the 1m square floor tile paradigm.

## Materials and texture baking
1. Art style: refer to https://youtu.be/duXBtuVJlhg?t=395 to give you an idea of artistic style. Look at the (albeit weathered and poorly lit) vault wall sections, ignoring characters and green goo, etc. Attempt to capture that art style in your texture baking.
1. PBR maps: albedo, roughness, metallic, normal. Alpha may be necessary, but not always.
2. Bake all maps into one 2K .webp image per texture type as above.
    a. One set of 2k baked textures per asset category (e.g. vault, red brick, brownstone, wood_shack).

## Urban / pre-war locations
1. Roads.
    a. Arterial roads are 7 tiles wide.
    b. Local / subsidiary roads are 4 tiles wide.
    c. Sidewalks are 3 tiles wide.
    d. Roads are inset/recessed down on the vertical axis by 0.1m, relative to surrounding ground-level tiles.
