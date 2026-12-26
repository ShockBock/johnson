"""Builds the ground and floor tiles that stand for those of the classic games, each set with its own maps:
    blender -b --factory-startup --python-exit-code 1 -P tools/build_ground.py -- desert        (or road, curb, wood_floor, cement_floor)
A tile is named after the classic one it stands for: desert_1000 for edg1000.frm, road_01 for road01.frm, curb_01 for curb01.frm.
The floors of rooms, from ground_floors.py, are flat as well: wood_floor_brown_1 to 8 are eight versions of one classic tile, and so on for each color; cement_floor_1 is cmt1000.frm.
Desert and road are flat, four vertices each: what is on them is in their maps, from ground_faces.py. Curbs have a shape, from ground_curbs.py.
Units are meters, z up, north is +y, the origin is in the middle of the tile on its own level. Roads lie 0.1 m below the ground around them, so place them at z = -0.1."""
import multiprocessing, os, sys
import bpy
import numpy as np

sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ground_faces as G
import ground_floors as F
from tiles import ROOT, SIZE, assemble, done, export, finish_blend, game_material, manifest, say, write_maps

SET = sys.argv[-1]; OUT, BLEND = os.path.join(ROOT, "assets", SET), os.path.join(ROOT, "assets", "source", SET + ".blend")
# The tiles, how each is painted, pixels to a meter, the rim around each tile, tiles to a row; and how far below the ground the set lies
KIND = {"desert": (G.DESERT, G.desert, 256, 18, 7, 0.0), "road": (G.ROAD, G.road, 256, 18, 7, -0.1),
        "wood_floor": (F.WOOD, F.wood, 384, 12, 5, 0.0), "cement_floor": (F.CEMENT, F.cement, 640, 20, 3, 0.0)}
if SET == "curb": import ground_curbs as C; KIND["curb"] = (C.CURB, C.paint, 240, 8, 8, 0.0)
TILES, PAINT, PPM, PAD, WIDE, LEVEL = KIND[SET]; CELL = PPM + 2 * PAD; NAMES = list(TILES)


def painted(name): return PAINT(name, PPM, PAD)
def corner(k): return k % WIDE * CELL, k // WIDE * CELL                      # of a tile on the maps, from the top left
def called(name): return SET + "_" + name.replace({"desert": "edg"}.get(SET, SET), "")


def uv(k, x, y):
    """Where a point of a tile lies on the maps: x east and y north from the middle of the tile."""
    i, j = corner(k); return (i + PAD + (x + 0.5) * PPM) / SIZE, 1 - (j + PAD + (0.5 - y) * PPM) / SIZE


def flat(k, material):
    me = bpy.data.meshes.new(called(NAMES[k])); at = [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)]; me.from_pydata([(*p, 0) for p in at], [], [(0, 1, 2, 3)])
    layer = me.uv_layers.new(name="UVMap"); [setattr(layer.data[i], "uv", uv(k, *p)) for i, p in enumerate(at)]; me.materials.append(material); return me


def main():
    with multiprocessing.get_context("fork").Pool(min(6, os.cpu_count())) as pool: faces = pool.map(painted, NAMES, 1)
    say("painted", len(faces)); maps = {"albedo": np.zeros((SIZE, SIZE, 3), np.float32), "normal": np.full((SIZE, SIZE, 3), (0.5, 0.5, 1), np.float32), "roughness": np.ones((SIZE, SIZE, 1), np.float32), "metallic": np.zeros((SIZE, SIZE, 1), np.float32)}
    for k, face in enumerate(faces):
        i, j = corner(k)
        for kind, a in face.items(): maps[kind][j:j + CELL, i:i + CELL] = a.reshape(CELL, CELL, -1)
    if SET == "curb": C.sides(maps, corner(len(NAMES)), CELL, PPM)
    material = game_material(SET, write_maps(OUT, SET, maps)); meshes, hit, extra = {}, {}, {}
    for k, name in enumerate(NAMES):
        n = called(name); meshes[n] = flat(k, material) if SET != "curb" else C.build(name, n, material, lambda x, y, k=k: uv(k, x, y), lambda row, u, v: C.side_uv(corner(len(NAMES)), PPM, SIZE, row, u, v))
        hit[n] = [(-0.5, -0.5, -0.1, 0.5, 0.5, 0)] if SET != "curb" else C.boxes(name)
        if SET == "wood_floor": extra[n] = {"classic": F.WOODS[TILES[name][0]][0] + ".frm", "color": TILES[name][0], **({"broken": True} if TILES[name][1] in F.WOODS[TILES[name][0]][5] else {})}
        elif SET == "cement_floor": extra[n] = {"classic": TILES[name][0] + ".frm"}
        else: extra[n] = {"classic": name + ".frm", "corners": TILES[name][0], **({"level": LEVEL} if LEVEL else {})}
        if SET == "curb": extra[n].update(C.about(name))
        if SET == "road" and TILES[name][1].startswith("stripe"): extra[n].update({"line": "x" if TILES[name][1].endswith("across") else "y"})
        if name in G.FADES: extra[n].update({"classic": name[:6] + ".frm", "fades": G.FADES[name][1]})
    assets = {n: (extra[n]["classic"], [(n, 0, 0)]) for n in meshes}
    for old in os.listdir(OUT):
        if old.endswith(".glb"): os.remove(os.path.join(OUT, old))
    shelf = assemble(SET, assets, meshes, hit, {}); export(OUT, shelf); manifest(OUT, SET, [SET], assets, hit, extra=extra); finish_blend(BLEND)


main()
