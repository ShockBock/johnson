# 3D asset paradigms

## Geometry
1. Walls and floors: refer to johnson_prompt_demo.blend for heights, widths, placings relative to other tile assets, origin location and so on.
2. Clean, game ready geometry. Vertex budget per tile = 1000 max.
3. Larger assets can be broken up into smaller chunks which conform to the 1m square floor tile paradigm.
4. Floor / ground tiles are 0.1m thick.

### Cover
Assets are created to provide cover to human-sized characters at different heights.
1. 0.5m: prone characters can hide; crouching characters can shoot over the top.
2. 1m: crouching characters can hide; standing characters can shoot.
3. 1.9m: maximum wall height, allowing for a 0.1m thickness of floor above onto which upper storeys can be placed. Total = 2m per storey.
 

## Materials and texture baking
1. Art style: refer to https://youtu.be/duXBtuVJlhg?t=395 to give you an idea of artistic style. Look at the (albeit weathered and poorly lit) vault wall sections, ignoring characters and green goo, etc. Attempt to capture that art style in your texture baking.
2. As a tie-breaker, the art style of Fallout 1 and 2 is a good resource.
3. Avoid art styles that are noticeably AI-like.
4. PBR maps: albedo, roughness, metallic, normal. Alpha may be necessary, but not always.
5. Bake all maps into one 2K .webp image per texture type as above.
    a. One set of 2k baked textures per asset category (e.g. vault, red brick, brownstone, wood_shack).

## Urban / pre-war locations
1. Roads.
    a. Arterial roads are 7 tiles wide.
    b. Local / subsidiary roads are 4 tiles wide.
    c. Sidewalks are 3 tiles wide.
    d. Roads are inset/recessed down on the vertical axis by 0.1m, relative to surrounding ground-level tiles.
