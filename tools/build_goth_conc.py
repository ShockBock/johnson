"""Builds the gothic concrete tiles: a ruined pre-war city, after the "nec" walls of the classic games. Its red brick walls are a set of their own, which
build_red_brick.py makes with what is in here.

    blender -b --factory-startup --python tools/build_goth_conc.py

Writes assets/goth_conc/ and assets/source/goth_conc.blend (not in git). Both are overwritten.

A wall stands as the others do: x 0.3 to 0.5 in its cell, 2 m high, origin on the floor in the middle. Its +x side is the outside, in concrete
or brick; the other is the plaster inside. goth_faces.py paints the walls, goth_sculpts.py makes the ornaments. Walls are cut from the coarse
shape of their painted faces. An ornament is sculpted finely, reduced to a plain mesh, and the fine one baked onto it.
"""
import math, os, sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import get_context
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import goth_faces as faces, goth_sculpts as sculpts
from goth_faces import ALCOVE, BRICK_WINDOW, BRICKS, CURVE, BASE, FLAT, INSIDE, NICHE, PANEL, PANELS, PPM, CUT, ROWS, SET, SLIT, SLIT_IN, TIMBER, UPPER, UPPER_WINDOW, UPSTAIRS, relief
from tiles import ROOT, SIZE, Nodes, assemble, done, export, finish_blend, game_material, link, manifest, only, say, write_maps

OUT = os.environ.get("GOTH_OUT", os.path.join(ROOT, "assets", SET))
BLEND = os.environ.get("GOTH_BLEND", os.path.join(ROOT, "assets", "source", SET + ".blend"))
STEP = float(os.environ.get("GOTH_STEP", 0.0055))         # how fine the ornaments are sculpted
OVER = int(os.environ.get("GOTH_OVER", 2))                    # baked this many times too large, then reduced
SAMPLES = int(os.environ.get("GOTH_SAMPLES", 16))
X0, X1, H, DOOR = 0.3, 0.5, 2.0, 1.85
WINDOW = (-0.3, 0.3, 1.0, 1.75)                           # as WindowTop, Sill and Jamb in engine/world.js
DOORWAY = (-0.4, 0.4, 0.0, DOOR)
PAD = 4
THIN = int(0.2 * PPM)                                     # pixels across the end of a wall

# ---------------------------------------------------------------- where everything is on the maps

SPOT = {}                                                 # face: its left, bottom, width in pixels, and the width it stands for


LOW = {}                                                  # the same for what is below CUT on upper storeys, by the face it goes with


def lay_out():
    """Rows of faces at the bottom, with the ends of walls beside them. Above, two squares for the ornaments and a column of odd ones, or the feet of upper storeys."""
    x = y = 0
    for name in faces.FACES:
        if name.startswith(("end", "bend", "upper_")) or name == "top": continue
        w = int(faces.WIDE.get(name, 1) * PPM) + 2 * PAD
        if x + w > SIZE - THIN - 2 * PAD: x, y = 0, y + 2 * PPM + 2 * PAD
        SPOT[name] = (x + PAD, y + PAD, w - 2 * PAD); x += w
    top = y + 2 * PPM + 2 * PAD; assert top < SIZE - THIN
    for k, name in enumerate(n for n in faces.FACES if n.startswith("end")): SPOT[name] = (SIZE - THIN - PAD, k * (2 * PPM + 2 * PAD) + PAD, THIN)
    if "bend" not in faces.FACES:
        SPOT["top"] = (PAD, top + PAD, PPM); x, y = 0, top + THIN + 2 * PAD; assert y + round(CUT * PPM) + 2 * PAD <= SIZE
        for name in UPSTAIRS: w = SPOT[name][2]; LOW[name] = (x + PAD, y + PAD, w); x += w + 2 * PAD
        assert x <= SIZE; return top, 0
    bend = int(1.5 * PPM); square = min(SIZE - top, (SIZE - bend - 2 * PAD) // 2) // 2 * 2; right = 2 * square + PAD
    for k, name in enumerate(("bend", "bend_in")): SPOT[name] = (right, top + k * (2 * PPM + 2 * PAD) + PAD, bend)
    SPOT["top"] = (right, top + 2 * (2 * PPM + 2 * PAD) + PAD, PPM); return top, square


TOP, SQUARE = lay_out()                                   # SQUARE: the side of each square for ornaments, at (0, TOP) and (SQUARE, TOP)


def on_map(face, u, v, width=1.0):
    """u from the middle of a face width meters wide, v from its foot."""
    x, y, w = SPOT[face]; return (x + (u / width + 0.5) * w) / SIZE, (y + min(max(v, 0), 2) * PPM) / SIZE


def on_end(kind, n, v): x, y, w = SPOT["end_" + kind]; return (x + 1 + min(max(n, 0), 0.2) / 0.2 * (w - 2)) / SIZE, (y + min(max(v, 0), 2) * PPM) / SIZE
def on_top(along, n): x, y, w = SPOT["top"]; return (x + min(max(along, 0), 1) * w) / SIZE, (y + min(max(n, 0), 0.2) * PPM) / SIZE
def on_core(u, v): return on_map("core", -0.49 + u % 0.70, v % 2)
def on_iron(u, v): return on_map("core", 0.27 + u % 0.21, v % 2)


def fill_picture(maps, fine):
    out = {k: np.zeros((SIZE, SIZE, n)) for k, n in (("albedo", 3), ("normal", 3), ("roughness", 1), ("metallic", 1))}; out["albedo"] += 0.2; out["normal"] += (0.5, 0.5, 1); out["roughness"] += 0.85
    for name, m in maps.items():
        low = name.startswith("upper_"); x, y, w = LOW[name[6:]] if low else SPOT[name]
        for k, a in m.items():
            if k == "normal": a = a * 0.5 + 0.5
            if name.endswith("end_brick") or name.startswith("end"): c = a.shape[1] // 2; a = a[:, c - w // 2:c - w // 2 + w]
            if name == "top": a = a[:THIN]
            a = np.pad(a, ((PAD, PAD), (PAD, PAD), (0, 0)), "wrap" if name == "top" else "edge"); a = a[:round(CUT * PPM) + 2 * PAD] if low else a; out[k][y - PAD:y - PAD + a.shape[0], x - PAD:x - PAD + a.shape[1]] = a
    for n, m in enumerate(fine):
        for k, a in m.items(): out[k][TOP:TOP + SQUARE, n * SQUARE:(n + 1) * SQUARE] = a
    return {k: a[::-1] for k, a in out.items()}


# ---------------------------------------------------------------- walls

class Wall:
    """Built lying flat, so to speak: (u, n, z), with u along the wall, n through it from 0 (inside) to 0.2 (outside)."""

    def __init__(self, out, inn, ends="concrete", u0=-0.5, u1=0.5, hole=None, width=1.0, bends=0, spans=(1.0, 1.0), shift=0.0):
        self.bm = bmesh.new(); self.uv = self.bm.loops.layers.uv.new("UVMap"); self.u0, self.u1, self.hole, self.width, self.ends = u0, u1, hole, width, ends
        self.side(out, 1, bends, spans[0], shift); self.side(inn, -1, bends, spans[1], 0.0)
        # Joins what is flat, then drops the points left over in the middle of straight edges
        self.bm.normal_update()
        if not bends: bmesh.ops.dissolve_limit(self.bm, angle_limit=0.004, use_dissolve_boundaries=False, verts=self.bm.verts, edges=self.bm.edges)
        straight_ = lambda v: len(v.link_edges) == 2 and (v.co - v.link_edges[0].other_vert(v).co).normalized().dot((v.link_edges[1].other_vert(v).co - v.co).normalized()) > 0.99999
        for v in [] if bends else [v for v in self.bm.verts if straight_(v)]:
            if v.is_valid and straight_(v): bmesh.utils.vert_dissolve(v)
        t = lambda u: (u - u0) / (u1 - u0) if width != 1 else u + 0.5
        for u, way in ((u0, -1), (u1, 1)): self.cap(lambda c: abs(c.x - u) < 1e-5, 2, (way, 0, 0), lambda c: on_end(ends, c.y if way < 0 else 0.2 - c.y, c.z))
        self.cap(lambda c: abs(c.z - H) < 1e-5, 0, (0, 0, 1), lambda c: on_top(t(c.x), 0.2 - c.y)); self.cap(lambda c: abs(c.z) < 1e-5, 0, (0, 0, -1), lambda c: on_top(t(c.x), c.y), hole if hole and hole[2] == 0 else None)
        if hole:
            a, b, lo, hi = hole; inside = lambda c: a - 1e-5 <= c.x <= b + 1e-5 and lo - 1e-5 <= c.z <= hi + 1e-5
            for u, way in ((a, 1), (b, -1)): self.cap(lambda c: abs(c.x - u) < 1e-5 and inside(c), 2, (way, 0, 0), lambda c: on_end(ends, c.y if way > 0 else 0.2 - c.y, c.z))
            self.cap(lambda c: abs(c.z - hi) < 1e-5 and inside(c), 0, (0, 0, -1), lambda c: on_top(t(c.x), c.y))
            if lo: self.cap(lambda c: abs(c.z - lo) < 1e-5 and inside(c), 0, (0, 0, 1), lambda c: on_top(t(c.x), c.y))
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)

    def side(self, face, way, bends, span, shift):
        name, shape = face; a, b = self.u0, self.u1; look = lambda u: (u if way > 0 else -u) + shift          # as seen from its own side
        us, vs = {a, b}, {0.0, H}
        for u0, u1, v0, v1, _, s in shape:
            us |= {look(u) for u in (u0, u0 + s, u1 - s, u1)} if not shift else {u - shift for u in (u0, u0 + s, u1 - s, u1)}; vs |= {v0, v0 + s, v1 - s, v1}
        us |= {a + (b - a) * k / bends for k in range(1, bends)} if bends else set()
        if self.hole: us |= set(self.hole[:2]); vs |= set(self.hole[2:])
        def tidy(q, l, h):
            out = []
            for x in sorted(x for x in q if l - 1e-9 <= x <= h + 1e-9):
                if not out or x - out[-1] > 1e-6: out.append(x)
            return out
        us, vs = tidy(us, a, b), tidy(vs, 0, H); d = relief(shape, np.array([look(u) for u in us])[None], np.array(vs)[:, None])
        grid = [[self.bm.verts.new((u, 0.2 + d[j][i] if way > 0 else -d[j][i], v)) for i, u in enumerate(us)] for j, v in enumerate(vs)]; w = self.width * span
        for j in range(len(vs) - 1):
            for i in range(len(us) - 1):
                u, v = (us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2
                if self.hole and self.hole[0] < u < self.hole[1] and self.hole[2] < v < self.hole[3]: continue
                q = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]; z = [d[p] for p in q]
                bent = abs(z[0] + z[2] - z[1] - z[3]) > 1e-7; sets = [q]
                if bent: odd = min(range(4), key=lambda k: sum(abs(z[m] - z[k]) < 1e-7 for m in range(4))); sets = [[q[odd], q[(odd + 1) % 4], q[(odd + 2) % 4]], [q[odd], q[(odd + 2) % 4], q[(odd + 3) % 4]]]
                for s in sets:
                    s = s[::-1] if way > 0 else s; f = self.bm.faces.new([grid[m][k] for m, k in s])
                    # Outward: +n on the outside
                    for l in f.loops: l[self.uv].uv = on_map(name, look(l.vert.co.x), l.vert.co.z, w)
        bmesh.ops.delete(self.bm, geom=[v for r in grid for v in r if not v.link_faces], context="VERTS")

    def cap(self, on, order, normal, uv, gap=None):
        """Closes the wall between its two sides, along a plane."""
        vs = [v for v in self.bm.verts if on(v.co) and any(e.is_boundary for e in v.link_edges)]
        for part in ([lambda c: c.x <= gap[0] + 1e-5, lambda c: c.x >= gap[1] - 1e-5] if gap else [lambda c: True]):
            chain = lambda out: sorted({tuple(round(x, 6) for x in v.co): v for v in vs if part(v.co) and (v.co.y > 0.1) == out}.values(), key=lambda v: v.co[order])
            p = chain(True) + chain(False)[::-1]
            if len(p) < 3: continue
            p = [self.bm.verts.new(v.co) for v in p]; f = self.bm.faces.new(p); f.normal_update()
            if f.normal.dot(Vector(normal)) < 0: f.normal_flip()
            for l in f.loops: l[self.uv].uv = uv(l.vert.co)

    def finish(self, bend=None):
        """Turns it upright into its cell, or around the corner of one, and leaves out its underside."""
        bm = self.bm
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(abs(v.co.z) < 1e-5 for v in f.verts)], context="FACES_ONLY")
        for v in bm.verts:
            u, n, z = v.co
            if bend: a, r = (u - self.u0) / (self.u1 - self.u0) * math.pi / 2, 0.8 + n; v.co = (-0.5 + r * math.cos(a), -0.5 + r * math.sin(a), z)
            else: v.co = (X0 + n, u, z)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)                       # swapping two axes mirrors it
        return bm


def tidy(bm):
    bm.normal_update()
    area = sum(f.calc_area() for f in bm.faces); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); assert abs(area - sum(f.calc_area() for f in bm.faces)) < 0.01, "a face is not flat"
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS"); bm.normal_update(); return bm


def brick_box(bm, box, uv, skip=""):
    """A plain block, in the cell. uv(axis, x, y, z) finds its place on the maps. skip: sides to leave out, as in "-x+z"."""
    x0, y0, z0, x1, y1, z1 = box; layer = bm.loops.layers.uv.verify(); p = lambda *q: [bm.verts.new(c) for c in q]
    for side, q in (("-x", [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)]), ("+x", [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)]), ("-y", [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]),
                    ("+y", [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)]), ("-z", [(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)]), ("+z", [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])):
        if side in skip: continue
        f = bm.faces.new(p(*q))
        for l in f.loops: l[layer].uv = uv(side, *l.vert.co)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); return bm


def of_end(kind, along=0.0):
    """Trim: long sides from the end of a wall, laid along whichever way the block is longest."""
    def uv(side, x, y, z):
        if side[1] == "z": return on_top(y + 0.5, (x - X0) % 0.2001)
        return on_end(kind, ((y if side[1] == "x" else x) + 0.5) % 0.2, z)
    return uv


def of_beam(side, x, y, z): return on_top(y + 0.5, (z if side[1] == "x" else x) % 0.19)


def as_iron(side, x, y, z): return on_iron(y * 0.4 if side[1] != "y" else x, z if side[1] != "z" else x + y)


# ---- what there is

O = {n: (n, s) for n, s in (("panels", PANELS), ("panels_2", PANELS), ("stained", PANEL), ("timber", TIMBER), ("amber", PANEL), ("frost", PANEL), ("red", PANEL), ("grille", PANEL), ("slit", SLIT), ("alcove", ALCOVE), ("plain", BASE), ("plain_2", BASE), ("cracked", BASE), ("blocks", FLAT),
     ("brick", BRICKS), ("brick_2", BRICKS), ("brick_blind", BRICK_WINDOW), ("round", BRICKS), ("plaster", INSIDE), ("plaster_2", INSIDE), ("papered", INSIDE), *(("papered_%d" % k, INSIDE) for k in (2, 3, 4, 5)), ("lath_1", INSIDE), ("lath_2", INSIDE), ("lath_3", INSIDE), ("lath_4", INSIDE), ("niche", NICHE), ("slit_in", SLIT_IN),
     ("window_in", INSIDE), ("lath_window", INSIDE), ("bend", CURVE), ("bend_in", BASE))}


O.update({"upper_" + n: (n, UPPER_WINDOW if n == "brick_blind" else UPPER) for n in UPSTAIRS})      # on upper storeys


def straight(out, inn, ends="concrete", **k): return lambda: Wall(O[out], O[inn], ends, **k).finish()


def bars(bm, broken=(), lo=2, x=(0.405, 0.440)):
    """The frame of a window with its panes gone."""
    kind = of_end("concrete")
    brick_box(bm, (x[0], -0.020, WINDOW[2], x[1], 0.020, WINDOW[3]), kind, "-z+z")
    for k in range(4, 7):
        for a, b in ((-0.3, -0.020), (0.020, 0.3)):
            if (k, a < 0) in broken: a, b = (a, a + 0.11) if a < 0 else (b - 0.10, b)
            brick_box(bm, (x[0] + 0.004, a, ROWS[k - 0] - 0.016, x[1] - 0.004, b, ROWS[k - 0] + 0.016), kind, ("-y" if a == -0.3 else "+y" if b == 0.3 else ""))
    return bm


def window(out, inn, ends, broken):
    def make(): bm = Wall(O[out], O[inn], ends, hole=WINDOW).finish(); return bars(bm, broken)
    return make


def hatch(inn, back):
    def make():
        bm = Wall(O[inn], O[back], "plaster", hole=WINDOW).finish(); return brick_box(bm, (0.285, -0.33, 0.965, 0.515, 0.33, 1.0), of_beam)
    return make


def doorway(out, inn, ends, trim):
    def make():
        bm = Wall(O[out], O[inn], ends, hole=DOORWAY).finish(); a, b, _, t = DOORWAY
        if trim == "bare":                                                  # the ragged edge of the bare slats, moved to the sides of the opening
            uv = bm.loops.layers.uv.verify()
            bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, 0, t - 0.01), plane_no=(0, 0, 1), dist=1e-5)
            for f in bm.faces:
                f.normal_update(); c = f.calc_center_median()
                if abs(f.normal.x) > 0.9 and c.z < t - 0.01:
                    for l in f.loops: l[uv].uv.x += -math.copysign(0.33, c.y) * math.copysign(1, f.normal.x) * PPM / SIZE
        if trim == "stone":
            brick_box(bm, (0.44, a - 0.09, t, 0.545, b + 0.09, 1.905), of_beam, "-x"); brick_box(bm, (0.44, a - 0.07, 1.905, 0.525, b + 0.07, 1.955), of_beam, "-x-z")
            for u0, u1, s in ((a - 0.075, a, "-y"), (b, b + 0.075, "+y")): brick_box(bm, (0.44, u0, 0, 0.515, u1, t), of_end("concrete"), "-x-z+z")
            brick_box(bm, (0.29, a, 0, 0.515, b, 0.018), of_beam, "-z-y+y")
        if trim == "metal":
            for u0, u1 in ((a - 0.045, a), (b, b + 0.045)): brick_box(bm, (0.45, u0, 0, 0.512, u1, t + 0.045), of_end("concrete"), "-x-z")
            brick_box(bm, (0.45, a, t, 0.512, b, t + 0.045), of_beam, "-x-y+y"); brick_box(bm, (0.29, a, 0, 0.512, b, 0.014), of_beam, "-z-y+y")
        return bm
    return make


def upper(make):
    """The same wall for an upper storey: what is below CUT gets its place on the maps from LOW."""
    def lifted():
        bm = make(); uv = bm.loops.layers.uv[0]
        def face_of(f):
            u, v = (sum(l[uv].uv[k] for l in f.loops) / len(f.loops) * SIZE for k in (0, 1))
            return next((n for n in LOW for x, y, w in [SPOT[n]] if x <= u <= x + w and y <= v <= y + 2 * PPM), None)
        cut = [f for f in bm.faces if face_of(f) and min(v.co.z for v in f.verts) < CUT - 1e-4 and max(v.co.z for v in f.verts) > CUT + 1e-4]
        bmesh.ops.bisect_plane(bm, geom=[*{v for f in cut for v in f.verts}, *{e for f in cut for e in f.edges}, *cut], plane_co=(0, 0, CUT), plane_no=(0, 0, 1), dist=1e-5)
        for f in bm.faces:
            name = face_of(f)
            if name and max(v.co.z for v in f.verts) < CUT + 1e-4 and max(l[uv].uv.y for l in f.loops) * SIZE < SPOT[name][1] + CUT * PPM + 1:      # not the knocked out bricks, which look the same on both
                for l in f.loops: l[uv].uv += Vector((LOW[name][0] - SPOT[name][0], LOW[name][1] - SPOT[name][1])) / SIZE
        return bm
    return lifted


def crisp(bm):
    """Marks the sharp edges of a wall, before an ornament with its own ones joins it."""
    bm.normal_update()
    for e in bm.edges: e.smooth = len(e.link_faces) == 2 and e.calc_face_angle() < math.radians(40)
    return bm


def rot(bm, m): bmesh.ops.transform(bm, matrix=m, verts=bm.verts); return bm


def join(bm, other):
    me = bpy.data.meshes.new("t"); other.to_mesh(me); other.free(); bm.from_mesh(me); bpy.data.meshes.remove(me); return bm


SWAP = Matrix(((0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))


def unmirror(bm):
    """Turns the picture on each face around, left to right. The ends and tops of walls stay as they are."""
    uv = bm.loops.layers.uv[0]
    for f in bm.faces:
        u, v = (sum(l[uv].uv[k] for l in f.loops) / len(f.loops) * SIZE for k in (0, 1))
        for name, (x, y, w) in SPOT.items():
            if not name.startswith(("end", "top")) and x <= u <= x + w and y <= v <= y + 2 * PPM:
                for l in f.loops: l[uv].uv.x = (2 * x + w) / SIZE - l[uv].uv.x


def corner(out, inn, ends):
    """Two walls meeting at the outside corner of a building, cut to fit each other, the second a mirror image of the first, but with its picture the right way around, so that bricks go on around the corner and into the next tile."""
    def make():
        bm = Wall(O[out], O[inn], ends).finish(); bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(X1, X1, 0), plane_no=Vector((-1, 1, 0)).normalized(), clear_outer=True, dist=1e-6)
        two = bm.copy(); rot(two, SWAP); bmesh.ops.reverse_faces(two, faces=two.faces); unmirror(two); join(bm, two); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); return bm
    return make


def post(outer, inner):
    def make():
        bm = bmesh.new(); uv = lambda side, x, y, z: on_top((y - X0) * 2, x - X0) if side == "+z" else on_end(outer if side[0] == "+" else inner, (y if side[1] == "x" else x) - X0, z)
        return brick_box(bm, (X0, X0, 0, X1, X1, H), uv, "-z")
    return make


def curve(out, inn, spans):
    def make(): return Wall(out, inn, width=1.5, bends=8, u0=-0.75, u1=0.75, spans=spans).finish(bend=True)
    return make


def scaled(face, k): return face[0], [(u0 * k if abs(u0) < 5 else u0, u1 * k if abs(u1) < 5 else u1, v0, v1, h, s) for u0, u1, v0, v1, h, s in face[1]]


def round_window(side, out="round"):
    """Half of the round window. Its rim and frame stand on the wall, before a shallow dark cone."""
    def make():
        bm = Wall(O[out], O["plaster" if side < 0 else "plaster_2"], "brick", spans=(2.0, 1.0), shift=side * 0.5).finish(); uv = bm.loops.layers.uv.verify(); n = 14
        def quad(q, face="round", way=1):
            f = bm.faces.new(q); f.normal_update()
            if f.normal.x * way < 0: f.normal_flip()
            for l in f.loops: y, z = l.vert.co.y + side * 0.5, l.vert.co.z; l[uv].uv = on_map("round", y, z, 2.0) if face == "round" else on_map("dark", y, z - faces.ROUND + 1)
        at = lambda u, v, d: bm.verts.new((X1 + d, u - side * 0.5, faces.ROUND + v))
        for profile, face, way in ((faces.RIM, "round", 1), (faces.FRAME, "round", 1), (faces.CONE, "dark", 1), (faces.HUB, "round", 1), (faces.PANE, "round", 1), ((faces.HUB[0], (0.0, faces.HUB[0][1])), "dark", -1)):
            rows = [[at(side * r * math.cos(a), r * math.sin(a), d) for a in (math.pi * (i / n - 0.5) for i in range(n + 1))] if r else [at(0, 0, d)] * (n + 1) for r, d in profile]
            for p, q in zip(rows, rows[1:]):
                for i in range(n): quad([p[i], q[i], *([q[i + 1]] if q[i] is not q[i + 1] else []), p[i + 1]], face, way)
        back, front, thick = faces.SPOKE
        for r0, o0, h0, r1, o1, h1, turn, way in faces.SPOKES:
            c, s = (round(k(turn * math.pi / 2)) for k in (math.cos, math.sin)); ends = []
            for r, o, h in ((r0, o0, h0), (r1, o1, h1)): ends.append([(r * c - (o + w) * way * s, r * s + (o + w) * way * c, d) for w, d in ((-back, h - thick), (-front, h), (front, h), (back, h - thick))])
            if side * (ends[0][1][0] + ends[1][1][0]) < 0: continue                   # it is on the other half
            a, b = ([at(*p) for p in e] for e in ends)
            for i in range(3): quad([a[i], b[i], b[i + 1], a[i + 1]])
            quad([a[3], b[3], b[0], a[0]], way=-1)
        return bm
    return make


def boolean(bm, cut, how):
    """Two closed meshes into one."""
    obs = []
    for m in (bm, cut): me = bpy.data.meshes.new("cut"); m.to_mesh(me); m.free(); obs.append(link(bpy.data.objects.new("cut", me)))
    mod = obs[0].modifiers.new("cut", "BOOLEAN"); mod.object, mod.operation, mod.solver = obs[1], how, "EXACT"
    me = bpy.data.meshes.new_from_object(obs[0].evaluated_get(bpy.context.evaluated_depsgraph_get())); bm = bmesh.new(); bm.from_mesh(me)
    for o in obs: d = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(d)
    bpy.data.meshes.remove(me); return bm


def closed(bm): bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm


def alcove():
    """A wall with a round hole in it, open at the back, where the ornament closes it."""
    bm = closed(Wall(O["alcove"], O["plaster"], "concrete").finish()); (z0, r), n = faces.HOLE, 28; back = X1 - 0.150; cut = bmesh.new(); layer = cut.loops.layers.uv.new("UVMap"); bm.loops.layers.uv.verify()
    ring = [[cut.verts.new((x, r * math.cos(a), z0 + r * math.sin(a))) for a in (math.tau * (k + 0.5) / n for k in range(n))] for x in (back, X1 + 0.1)]
    for k in range(n): cut.faces.new([ring[0][k], ring[0][(k + 1) % n], ring[1][(k + 1) % n], ring[1][k]])
    cut.faces.new(ring[0]); cut.faces.new(ring[1]); bmesh.ops.recalc_face_normals(cut, faces=cut.faces)
    for f in cut.faces:
        for l in f.loops: k = 1 - 0.25 * (l.vert.co.x < X1); l[layer].uv = on_map("alcove", l.vert.co.y * k, z0 + (l.vert.co.z - z0) * k)
    bm = boolean(bm, cut, "DIFFERENCE"); bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(abs(v.co.z) < 1e-4 for v in f.verts) or all(abs(v.co.x - back) < 1e-4 for v in f.verts)], context="FACES"); return bm


def timber():
    """Broken planks before a black recess."""
    bm = Wall(O["timber"], O["plaster_2"], "concrete").finish(); uv = bm.loops.layers.uv.verify(); bm.normal_update(); front, thick = faces.PLANK
    for f in bm.faces:
        if f.normal.x > 0.9 and abs(f.calc_center_median().x - (X1 - 0.125)) < 0.002:
            for l in f.loops: l[uv].uv = on_map("alcove", l.vert.co.y * 0.5, faces.HOLE[0] + 0.1 * (l.vert.co.z - 1.1))      # as black as the hole behind the speaker
    for points in faces.PLANKS:
        n = len(points); turn = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1])); points = points if turn > 0 else points[::-1]
        f = bm.faces.new([bm.verts.new((X1 + front, *p)) for p in points])
        for l in f.loops: l[uv].uv = on_map("timber", l.vert.co.y, l.vert.co.z)
        for k in range(n):
            p, q = points[k], points[(k + 1) % n]; e = Vector((q[0] - p[0], q[1] - p[1])).normalized(); out = Vector((e.y, -e.x)) * -0.012       # its sides look like the wood just inside
            f = bm.faces.new([bm.verts.new((x, *c)) for x, c in ((X1 + front - thick, p), (X1 + front - thick, q), (X1 + front, q), (X1 + front, p))])
            for l, c, m in zip(f.loops, (p, q, q, p), (1, 1, 0, 0)): l[uv].uv = on_map("timber", c[0] + out.x * m, c[1] + out.y * m)
    return bm


# ---- broken ends

EDGE = ((0.10, 2.2), (0.10, 1.93), (0.03, 1.78), (0.15, 1.60), (0.09, 1.42), (0.21, 1.24), (0.17, 1.02), (0.30, 0.84), (0.24, 0.62), (0.36, 0.42), (0.33, 0.24), (0.44, 0.10), (0.43, -0.2))


def broken(out, inn, ends, way, seed):
    """A wall that has come down, with way (1: right, -1: left) the side it is missing from."""
    def make():
        rng = np.random.default_rng(seed); bm = Wall(O[out], O[inn], ends).finish(); layer = bm.loops.layers.uv.verify()
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        line = [(way * (u + rng.uniform(-0.02, 0.02)), z) for u, z in EDGE]; far = -way * 0.7; cut = bmesh.new(); rows = []
        for x, off in ((0.1, 0.05), (0.36, -0.03), (0.44, 0.045), (0.7, -0.02)): rows.append([cut.verts.new((x, u + way * off * (1 if 0 < i < len(line) - 1 else 0) * rng.uniform(0.3, 1.2), z)) for i, (u, z) in enumerate(line)])
        ends_ = [[cut.verts.new((x, far, z)) for x in (0.1, 0.36, 0.44, 0.7)] for z in (2.2, -0.2)]
        for a, b in zip(rows, rows[1:]):
            for i in range(len(line) - 1): cut.faces.new([a[i], a[i + 1], b[i + 1]]); cut.faces.new([a[i], b[i + 1], b[i]])
        for k in range(3): cut.faces.new([rows[k][0], rows[k + 1][0], ends_[0][k + 1], ends_[0][k]]); cut.faces.new([rows[k][-1], ends_[1][k], ends_[1][k + 1], rows[k + 1][-1]])
        cut.faces.new([*rows[0], ends_[1][0], ends_[0][0]][::-1]); cut.faces.new([*rows[3], ends_[1][3], ends_[0][3]]); cut.faces.new([*ends_[0], *ends_[1][::-1]])
        bmesh.ops.recalc_face_normals(cut, faces=cut.faces); cl = cut.loops.layers.uv.new("UVMap")
        for f in cut.faces:
            for l in f.loops: l[cl].uv = on_core((l.vert.co.x - 0.1) * 1.0, min(max(l.vert.co.z, 0.0), 1.99))
        bm = boolean(bm, cut, "INTERSECT"); bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(abs(v.co.z) < 1e-4 for v in f.verts)], context="FACES"); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        layer = bm.loops.layers.uv.verify(); assert len(bm.faces) > 12
        for k in range(11):                                                                # lumps at its foot
            size = rng.uniform(0.028, 0.085); spread = rng.uniform(0, 1); c = Vector((0.40 + rng.normal(0, 0.10), min(max(way * (0.20 + 0.28 * spread), -0.44), 0.44), size * 0.42)); p = rng.normal(size=(9, 3)); p /= np.linalg.norm(p, axis=1)[:, None]
            vs = [bm.verts.new(c + Vector((q * (1, 1, 0.75) * size).tolist())) for q in p]; hull = bmesh.ops.convex_hull(bm, input=vs)
            loose = [g for g in hull["geom_interior"] if isinstance(g, bmesh.types.BMVert)]; bmesh.ops.delete(bm, geom=loose, context="VERTS"); shift = rng.uniform(0, 1.6)
            for f in {f for v in vs if v.is_valid for f in v.link_faces}:
                f.normal_update(); ax = max(range(3), key=lambda i: abs(f.normal[i])); i, j = [n for n in range(3) if n != ax]
                for l in f.loops: l[layer].uv = on_core(0.35 + (l.vert.co[i] - c[i]), 0.2 + shift + (l.vert.co[j] - c[j]))
        for k in range(8):                                                                 # iron sticking out of it
            z = 0.25 + k * 0.215 + rng.uniform(-0.05, 0.05); u = np.interp(z, [e[1] for e in EDGE[::-1]], [e[0] for e in EDGE[::-1]]); x = rng.uniform(0.35, 0.46); p = Vector((x, way * (u - 0.06), z)); d = Vector((rng.uniform(-0.2, 0.2), way, rng.uniform(-0.35, 0.2))); rings = []
            for s in range(4):
                side = d.cross(Vector((0, 0, 1))).normalized(); up = side.cross(d).normalized(); rings.append([bm.verts.new(p + (side * math.cos(a) + up * math.sin(a)) * 0.0075 * (0.6 if s == 3 else 1)) for a in (0.5, 0.5 + math.tau / 3, 0.5 + 2 * math.tau / 3)])
                p = p + d.normalized() * (0.05 + rng.uniform(0.01, 0.05)); d = d.normalized() + Vector((rng.uniform(-0.3, 0.3), 0, rng.uniform(-0.75, 0.25)))
            tops = [bm.faces.new(rings[-1])]
            for s, (a, b) in enumerate(zip(rings, rings[1:])):
                for i in range(3): f = bm.faces.new([a[i], a[(i + 1) % 3], b[(i + 1) % 3], b[i]]); tops.append(f); [l.__getitem__(layer).__setattr__("uv", on_iron(0.05 * k + 0.012 * (i + (m in (1, 2))), 0.1 * s + 0.1 * (m > 1))) for m, l in enumerate(f.loops)]
            for l in tops[0].loops: l[layer].uv = on_iron(0.05, 0.05)
            bmesh.ops.recalc_face_normals(bm, faces=tops)
        for v in bm.verts: v.co.z = max(v.co.z, 0)
        return bm
    return make


def joints(row):
    """Where the mortar stands between the bricks of a row, along the wall, as rows_of() in goth_faces.py lays them."""
    off = 0.5 * (row % 2) + 0.12 * math.sin(row * 2.3); return [u for u in ((i - off) / 3 - 0.5 for i in range(-1, 6)) if -0.45 < u < 0.45]


def on_brick(a, b): return on_map("brick", (1 - 0.5 - 0.12 * math.sin(3 * 2.3)) / 3 - 0.5 + 0.020 + 0.293 * min(max(a, 0), 1), 0.625 + 3 * 1.235 / 7 + 0.018 + 0.140 * min(max(b, 0), 1))      # a and b from 0 to 1: all on one brick, without its mortar


def knocked(out, inn, way, seed, loose=()):
    """A red brick wall that has lost whole bricks, so that its end steps along the mortar. way: as in broken(). loose: bricks that lie by it, each (x, y, turn)."""
    def make():
        rng = np.random.default_rng(seed); bm = Wall(O[out], O[inn], "brick").finish(); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        low, high, rail = 0.545 / 3, 1.235 / 7, (0.545, 0.627); rows = [(k, (k + 3) * low, (k + 4) * low) for k in (-3, -2, -1)] + [(k, 0.625 + k * high, 0.625 + (k + 1) * high) for k in range(7)]; steps, below = [], 9.0
        for row, z0, z1 in rows:                                                       # each ends at the joint nearest to the slope, and hangs over the one below by half a brick at most
            want = np.interp((z0 + z1) / 2, [e[1] for e in EDGE[::-1]], [e[0] for e in EDGE[::-1]]) + rng.uniform(-0.09, 0.09); ends = [way * u for u in joints(row)]
            u = min([e for e in ends if e < below + 0.19] or ends, key=lambda e: abs(e - want)); below = u; steps.append([z0, z1, u - 0.010])      # the brick itself is whole
            if row == -1: steps[-1][1] = rail[0]; steps.append([*rail, u - 0.010])
            if row == 0: steps[-1][0] = rail[1]
        steps[0][0], steps[-1][1] = -0.2, 2.2; line = [(way * u, z) for z0, z1, u in steps for z in (z0, z1)]; line = [(way * -0.7, -0.2), *line, (way * -0.7, 2.2)]
        cut = bmesh.new(); layer = cut.loops.layers.uv.new("UVMap"); a, b = ([cut.verts.new((x, u, z)) for u, z in line] for x in (X0 - 0.01, X1 + 0.01)); n = len(line)
        for k in range(n):
            if (Vector(line[k]) - Vector(line[(k + 1) % n])).length > 1e-6: cut.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
        cut.faces.new(a); cut.faces.new(b[::-1]); bmesh.ops.remove_doubles(cut, verts=cut.verts, dist=1e-6); bmesh.ops.recalc_face_normals(cut, faces=cut.faces)
        for f in cut.faces:
            c = f.calc_center_median(); y0 = min(v.co.y for v in f.verts)
            for l in f.loops:
                x, y, z = l.vert.co
                if abs(f.normal.y) > 0.5:                                                 # bricks right down to the floor, whatever the front has there
                    u, v = on_end("brick", (x - X0 + 0.01) / 1.1, z); up = LOW["end_brick"] if c.z < CUT + 0.02 else SPOT["end_brick"]; l[layer].uv = u + (up[0] - SPOT["end_brick"][0]) / SIZE, v + (up[1] - SPOT["end_brick"][1]) / SIZE
                else: l[layer].uv = on_brick((y - y0) / 0.34, (x - X0 + 0.01) / 0.22)
        bm = boolean(bm, cut, "INTERSECT"); bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(abs(v.co.z) < 1e-4 for v in f.verts)], context="FACES"); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        for x, y, turn in loose:
            one = bmesh.new(); one.loops.layers.uv.new("UVMap"); brick_box(one, (-0.075, -0.155, 0, 0.075, 0.155, 0.150), lambda side, x, y, z: on_brick((y + 0.155) / 0.31 if side[1] != "y" else (x + 0.075) / 0.31, z / 0.15 if side[1] != "z" else (x + 0.075) / 0.15), "-z")
            join(bm, rot(one, Matrix.Translation((x, way * y, 0)) @ Matrix.Rotation(math.radians(way * turn), 4, "Z")))
        return bm
    return make


# ---------------------------------------------------------------- ornaments

def fine_mesh(name, raw):
    """The sculpted mesh, colored, without the parts nobody can see behind the walls."""
    p, q, mat = raw; me = bpy.data.meshes.new(name + "_fine"); me.from_pydata(p, [], q.tolist()); half, on_corner = sculpts.SCULPTS[name][2], sculpts.SCULPTS[name][3]
    table = [sculpts.PAINT[k] for k in range(len(sculpts.PAINT))]; c = me.color_attributes.new("paint", "FLOAT_COLOR", "POINT"); lin = lambda v: (np.array(v) / 255) ** 2.2
    c.data.foreach_set("color", np.array([(*lin(a), 1) for a, *_ in table])[mat].astype(np.float32).ravel()); c = me.color_attributes.new("kind", "FLOAT_COLOR", "POINT"); c.data.foreach_set("color", np.array([(m, r, 0, 1) for _, m, r in table])[mat].astype(np.float32).ravel())
    bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me); bm.verts.index_update(); seen = set()
    for v in bm.verts:                                                  # crumbs
        if v.index in seen: continue
        island, todo = [v], [v]; seen.add(v.index)
        while todo:
            for e in todo.pop().link_edges:
                for o in e.verts:
                    if o.index not in seen: seen.add(o.index); island.append(o); todo.append(o)
        if len(island) < 60: [setattr(o, "tag", True) for o in island]
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.tag], context="VERTS")
    if half: bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, 0, 0), plane_no=(0, -1, 0), clear_outer=True, dist=1e-5)
    def hidden(c):
        if c.z < 0.004: return True
        if on_corner and c.z >= 1.992: return c.x < -0.17                 # its top would come out at the inside of the corner
        if on_corner: return (c.x + abs(c.y)) * sculpts.Q < -0.034 and (half or c.x < 0)
        return name == "speaker" and (c.x < -0.150 or math.hypot(c.y, c.z - faces.HOLE[0]) > 0.317 if c.z > 1 else c.x < -0.055)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if hidden(f.calc_center_median())], context="FACES"); me = bpy.data.meshes.new(name + "_fine"); bm.to_mesh(me); bm.free(); return me


def unfold(me, limit=66, closer=None):
    """closer: (height, times), to give what is above that height so much more room on the maps. Cuts a mesh into charts of faces that look roughly the same way, and lays each flat along that way. Few, compact charts split few vertices."""
    n, faces_ = len(me.polygons), me.polygons; normal = np.array([p.normal for p in faces_]); area = np.array([p.area for p in faces_]); of = {}; near = [[] for _ in range(n)]
    for p in faces_:
        for e in p.edge_keys: of.setdefault(e, []).append(p.index)
    for fs in of.values():
        for a in fs: near[a] += [b for b in fs if b != a]
    chart, ways, least = np.full(n, -1), [], math.cos(math.radians(limit))
    def grow(seed, c):
        way = normal[seed] * area[seed]; chart[seed] = c; edge = {b for b in near[seed] if chart[b] < 0}
        while edge:
            w = way / np.linalg.norm(way); best = max(edge, key=lambda f: normal[f] @ w); edge.discard(best)
            if normal[best] @ w < least: break
            chart[best] = c; way = way + normal[best] * area[best]; edge |= {b for b in near[best] if chart[b] < 0}
        return way / np.linalg.norm(way)
    for seed in np.argsort(-area):
        if chart[seed] < 0: ways.append(grow(seed, len(ways)))
    for _ in range(3):                                                   # crumbs join a neighbor
        size = np.bincount(chart, minlength=len(ways))
        for f in range(n):
            if size[chart[f]] > 3: continue
            fit = [(normal[f] @ ways[chart[b]], chart[b]) for b in near[f] if size[chart[b]] > 3]
            if fit and max(fit)[0] > 0.12: chart[f] = max(fit)[1]
    high = np.bincount(chart, [p.center.z * p.area for p in faces_], len(ways)) / np.maximum(np.bincount(chart, area, len(ways)), 1e-9); size = [closer[1] if closer and h > closer[0] else 1 for h in high]
    uv = me.uv_layers.new(name="UVMap").data if not me.uv_layers else me.uv_layers[0].data
    for p in faces_:
        w = ways[chart[p.index]]; side = np.cross((0, 0, 1) if abs(w[2]) < 0.9 else (1, 0, 0), w); side /= np.linalg.norm(side); up = np.cross(w, side)
        for l in p.loop_indices: v = np.array(me.vertices[me.loops[l].vertex_index].co); k = size[chart[p.index]]; uv[l].uv = (v @ side * k + 4 * (chart[p.index] % 30), v @ up * k + 4 * (chart[p.index] // 30))
    return len(set(chart))


def plain_mesh(name, coarse):
    """The same with few enough vertices for the game, and unfolded. Still only a half where both are alike."""
    half = sculpts.SCULPTS[name][2]; goal = ROOM[name if name in ROOM else CORNERS[name][0] if name in CORNERS else None] / (2 if half else 1); low, high, best = 0.0, 1.0, None; ratio = goal * 0.62 / len(coarse.vertices); src = link(bpy.data.objects.new(name, coarse))
    for _ in range(9):
        m = src.modifiers.new("less", "DECIMATE"); m.ratio = ratio; m.use_collapse_triangulate = True; me = bpy.data.meshes.new_from_object(src.evaluated_get(bpy.context.evaluated_depsgraph_get())); src.modifiers.remove(m)
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        bm = bmesh.new(); bm.from_mesh(me)
        for v in bm.verts:                                               # stands flat on the floor, wherever the reduction left its edge
            if v.is_boundary and v.co.z < 0.07: v.co.z = 0
        if half:
            for v in bm.verts:
                if v.is_boundary and abs(v.co.y) < 0.014 or v.co.y < 0: v.co.y = 0
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0015); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-4)
        if half: bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.co.y == 0 for v in f.verts)], context="FACES")
        bm.to_mesh(me); bm.free(); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(sculpts.HARD.get(name, 80))); unfold(me, closer=sculpts.CLOSER.get(name)); n = corners(me)
        if n <= goal * 1.02 and (not best or n > best[1]): best = me, n
        if n <= goal * 1.02: low = max(low, ratio)
        else: high = min(high, ratio)
        if best and best[1] > goal * 0.93: break
        ratio = (low + high) / 2 if low and high < 1 else min(1, ratio * min(2.0, max(0.4, goal * 0.96 / n)))
    bpy.data.objects.remove(src); return link(bpy.data.objects.new(name, best[0])), best[1]


def corners(me):
    """Vertices as the graphics card counts them."""
    uv = me.uv_layers[0].data; me.update(); norm = me.corner_normals; return len({(l.vertex_index, *(round(x, 4) for x in uv[l.index].uv), *(round(x, 2) for x in norm[l.index].vector)) for l in me.loops})


def painted(name="painted"):
    """Stone, brass and glass with the colors of the sculpture, weathered like the walls."""
    mat = bpy.data.materials.new(name); N = Nodes(mat); geo = N.new("ShaderNodeNewGeometry"); sep = N.new("ShaderNodeSeparateXYZ"); N.put(sep.inputs[0], geo.outputs["Position"]); p = (geo.outputs["Position"], 0.0)
    paint, kind = N.new("ShaderNodeVertexColor", layer_name="paint").outputs[0], N.new("ShaderNodeSeparateColor"); N.put(kind.inputs[0], N.new("ShaderNodeVertexColor", layer_name="kind").outputs[0]); metal, rough = kind.outputs[0], kind.outputs[1]
    down = N.new("ShaderNodeVectorMath", operation="MULTIPLY"); N.put(down.inputs[0], geo.outputs["Position"]); down.inputs[1].default_value = (1, 1, 0.09); down = (down.outputs[0], 0.0)
    ao = N.new("ShaderNodeAmbientOcclusion", samples=12); ao.inputs["Distance"].default_value = 0.05; wide = N.new("ShaderNodeAmbientOcclusion", samples=12); wide.inputs["Distance"].default_value = 0.22
    bev = N.new("ShaderNodeBevel", samples=8); bev.inputs["Radius"].default_value = 0.010; dot = N.new("ShaderNodeVectorMath", operation="DOT_PRODUCT"); N.put(dot.inputs[0], bev.outputs[0]); N.put(dot.inputs[1], geo.outputs["Normal"])
    lin = lambda r, g, b: tuple((c / 255) ** 2.2 for c in (r, g, b)) + (1,); times = lambda a, k: N.mix(1.0, a, (k, k, k, 1), "MULTIPLY")
    col = N.mix(N.ramp(N.noise(p, 9, 7, 0.65), 0.35, 0.68), times(paint, 0.62), paint); col = N.mix(N.math("MULTIPLY", N.ramp(N.noise(None, 24, 6, 0.65, 2.3, stretch=down), 0.50, 0.74), 0.45), col, times(paint, 1.7)); col = N.mix(N.math("MULTIPLY", N.ramp(N.noise(None, 17, 5, 0.6, 5.1, stretch=down), 0.50, 0.72), 0.50), col, times(paint, 0.42))
    edge = N.math("MULTIPLY", N.ramp(dot.outputs["Value"], 0.992, 0.88), N.ramp(N.noise(p, 26, 7, 0.7, 6.0), 0.34, 0.58)); edge = N.math("MULTIPLY", edge, N.ramp(ao.outputs["AO"], 0.5, 0.85), clamp=True); col = N.mix(N.math("MULTIPLY", edge, 0.55), col, times(paint, 2.1))
    hole = N.math("SUBTRACT", 1, N.ramp(ao.outputs["AO"], 0.30, 0.96)); foot = N.math("MULTIPLY", N.ramp(sep.outputs[2], 0.0, 0.30, 0.6, 0.0), N.ramp(N.noise(p, 8, 6, 0.65, 4.0), 0.25, 0.7)); soil = N.math("MULTIPLY", N.math("MAXIMUM", hole, foot), 0.85, clamp=True)
    col = N.mix(soil, col, lin(44, 38, 31)); stain = N.math("MULTIPLY", N.ramp(N.noise(None, 13, 6, 0.62, 8.8, stretch=down), 0.60, 0.76), N.ramp(sep.outputs[2], 0.3, 1.9, 0.05, 0.25)); col = N.mix(stain, col, lin(124, 66, 34))
    shade = N.math("MULTIPLY", N.ramp(ao.outputs["AO"], 0.0, 1.0, 0.36, 1.0), N.ramp(wide.outputs["AO"], 0.0, 1.0, 0.62, 1.0)); grey = N.new("ShaderNodeCombineColor"); [N.put(s, shade) for s in grey.inputs]; col = N.mix(1.0, col, grey.outputs[0], "MULTIPLY"); col = N.mix(1.0, col, tuple(k ** 2.2 for k in faces.COPING) + (1,), "MULTIPLY")
    met = N.math("MULTIPLY", metal, N.math("SUBTRACT", 1, N.math("MULTIPLY", N.math("MAXIMUM", soil, stain), 0.8)), clamp=True); r = N.math("ADD", rough, N.math("MULTIPLY", N.math("SUBTRACT", N.noise(p, 30, 6, 0.6, 8.0), 0.5), 0.25)); r = N.math("ADD", r, N.math("MULTIPLY", soil, 0.2), clamp=True)
    bsdf, bump = N.new("ShaderNodeBsdfPrincipled"), N.new("ShaderNodeBump"); bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.45, 0.004; N.put(bump.inputs["Height"], N.math("SUBTRACT", N.noise(p, 55, 7, 0.68, 2.0), N.math("MULTIPLY", N.ramp(N.noise(p, 34, 3, 0.5, 3.0), 0.66, 0.74), 0.9))); N.put(bsdf.inputs["Normal"], bump.outputs[0])
    # A ray that starts inside a neighbouring part sees it from within, where hardly any light comes. The third channel tells filled() what was seen from outside
    seen = N.math("GREATER_THAN", N.math("ADD", N.math("MULTIPLY", ao.outputs["AO"], 0.5), wide.outputs["AO"]), 0.50)
    both = N.new("ShaderNodeCombineColor"); N.put(both.inputs[0], r); N.put(both.inputs[1], met); N.put(both.inputs[2], seen)
    return {"mat": mat, "N": N, "out": N.new("ShaderNodeOutputMaterial").inputs[0], "bsdf": bsdf.outputs[0], "em": N.new("ShaderNodeEmission"), "albedo": col, "surface": both.outputs[0]}


def filled(a, found):
    """Where the bake found nothing, or the inside of something, the spots get the color of what is around them."""
    w = found.astype(np.float32); steps = [(a * w, w)]
    while steps[-1][0].shape[0] % 2 == 0: steps.append(tuple(x.reshape(x.shape[0] // 2, 2, x.shape[1] // 2, 2, -1).sum((1, 3)) for x in steps[-1]))
    c, k = steps[-1]; out = np.where(k > 0, c / np.maximum(k, 1e-6), c.sum((0, 1)) / k.sum())
    for c, k in steps[-2::-1]: out = np.where(k > 0, c / np.maximum(k, 1e-6), out.repeat(2, 0).repeat(2, 1))
    return out


def ornaments():
    """Makes, unfolds and bakes all of them. Gives back their plain meshes, and the maps of the two squares."""
    names = list(sculpts.SCULPTS)
    with ThreadPoolExecutor(8) as pool: raw = dict(zip(names, pool.map(lambda n: sculpts.sculpt(n, STEP * sculpts.FINER.get(n, 1)), names))); rough = dict(zip(names, pool.map(lambda n: sculpts.sculpt(n, 0.010 * sculpts.FINER.get(n, 1), sculpts.SOFT.get(n, 0)), names)))
    say("sculpted"); fine = {n: fine_mesh(n, raw[n]) for n in names}; plain = {}
    for n in names: plain[n], count = plain_mesh(n, fine_mesh(n, rough[n])); say("%-10s %6d -> %3d vertices" % (n, len(fine[n].vertices), count))
    size = lambda n: sum(p.area for p in plain[n].data.polygons); groups = [[], []]
    for n in sorted(names, key=size, reverse=True): min(groups, key=lambda g: sum(map(size, g))).append(n)
    look = painted(); s = bpy.context.scene; s.render.engine = "CYCLES"
    try:
        pref = bpy.context.preferences.addons["cycles"].preferences; pref.compute_device_type = "OPTIX"; pref.get_devices()
        for d in pref.devices: d.use = d.type != "CPU"
        s.cycles.device = "GPU"
    except Exception as e: say("no GPU:", e)
    s.cycles.samples, s.cycles.use_denoising = SAMPLES, False; b = s.render.bake; b.use_selected_to_active, b.cage_extrusion, b.max_ray_distance, b.margin, b.margin_type = True, 0.030, 0.085, 6, "EXTEND"; out = []
    for g, group in enumerate(groups):
        obs = [plain[n] for n in group]; only(*obs); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=0.0035, shape_method="CONCAVE"); bpy.ops.object.mode_set(mode="OBJECT")
        high, low = [], []
        for k, n in enumerate(group):
            at = (0, 9 + k * 3 + g * 90, 0); ob = link(bpy.data.objects.new(n + "_hi", fine[n])); ob.location = at; fine[n].materials.append(look["mat"]); fine[n].polygons.foreach_set("use_smooth", [True] * len(fine[n].polygons)); high.append(ob)
            if sculpts.SCULPTS[n][2]: ob.modifiers.new("m", "MIRROR").use_axis = (False, True, False)
            ob = link(bpy.data.objects.new(n + "_lo", plain[n].data.copy())); ob.location = at; low.append(ob)
        only(*low); bpy.ops.object.join(); low = bpy.context.view_layer.objects.active; m = bpy.data.materials.new("bake"); N = Nodes(m); tex = N.new("ShaderNodeTexImage"); low.data.materials.clear(); low.data.materials.append(m); N.t.nodes.active = tex; only(low, *high); maps = {}; big = SQUARE * OVER
        area = sum(poly_area([low.data.uv_layers[0].data[l].uv for l in p.loop_indices]) for p in low.data.polygons); say("square %d: %s, %.0f%% used, %.0f pixels a meter" % (g + 1, " ".join(group), area * 100, math.sqrt(area / sum(p.area for p in low.data.polygons)) * SQUARE))
        for kind in ("surface", "albedo", "normal"):
            im = bpy.data.images.new(kind, big, big, float_buffer=True, alpha=False); im.colorspace_settings.name = "Non-Color"; tex.image = im; t = look["N"].t
            if kind == "normal": t.links.new(look["bsdf"], look["out"])
            else: t.links.new(look[kind], look["em"].inputs[0]); t.links.new(look["em"].outputs[0], look["out"])
            bpy.ops.object.bake(type="NORMAL" if kind == "normal" else "EMIT"); a = np.empty(big * big * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
            a = a.reshape(big, big, 4)[..., :3]
            if kind == "surface": found = a[..., 2:] > 0.5
            a = filled(a, found).reshape(SQUARE, OVER, SQUARE, OVER, 3).mean((1, 3))
            if kind == "albedo": a = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-8) ** (1 / 2.4) - 0.055)
            if kind == "normal": a = a * 2 - 1; a[np.abs(a).sum(-1) > 2.9] = (0, 0, 1); a /= np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-6); a = a * 0.5 + 0.5
            if kind == "surface": maps["roughness"], maps["metallic"] = a[..., :1], a[..., 1:2]
            else: maps[kind] = a
        out.append(maps); say("baked square", g + 1)
        for o in (low, *high): bpy.data.objects.remove(o)
        for n in group:
            for l in plain[n].data.uv_layers[0].data: l.uv = ((g + l.uv[0]) * SQUARE / SIZE, (TOP + l.uv[1] * SQUARE) / SIZE)
    whole = {}
    for n in names:
        bm = bmesh.new(); bm.from_mesh(plain[n].data)
        if sculpts.SCULPTS[n][2]:
            two = bm.copy(); rot(two, Matrix.Scale(-1, 4, (0, 1, 0))); bmesh.ops.reverse_faces(two, faces=two.faces); join(bm, two); near = [v for v in bm.verts if abs(v.co.y) < 1e-5]; bmesh.ops.remove_doubles(bm, verts=near, dist=1e-5)
        whole[n] = bm; bpy.data.objects.remove(plain[n])
    return whole, out


def poly_area(p): return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, list(p[1:]) + [p[0]]))) / 2


ON_CORNER = Matrix.Translation((X1, X1, 0)) @ Matrix.Rotation(math.radians(45), 4, "Z")
ON_WALL = Matrix.Translation((X1 - 0.022, 0, 0))


# ---------------------------------------------------------------- the list

def meshes_of(orn):
    """Every mesh, as a function that makes it."""
    m = {
        "panel": straight("panels", "plaster"), "panel_2": straight("panels_2", "plaster_2"), "stained": straight("stained", "plaster"), "timber": timber, "amber": straight("amber", "niche"), "frost": straight("frost", "niche"), "red": straight("red", "niche"),
        "grille": straight("grille", "plaster"), "slit": straight("slit", "slit_in"), "window": window("frost", "niche", "concrete", {(5, True), (6, False)}), "plain": straight("plain", "plaster_2"), "plain_2": straight("plain_2", "plaster"), "cracked": straight("cracked", "lath_1"), "blocks": straight("blocks", "plaster"),
        "curve": curve(O["bend"], scaled(O["plaster_2"], 1.5), (1.0, 1.0)), "curve_in": curve(scaled(O["plaster"], 1.5), O["bend_in"], (1.0, 1.0)), "doorway": doorway("plain_2", "plaster", "concrete", "stone"),
        "inner": straight("plaster", "plaster_2", "plaster"), "inner_2": straight("plaster_2", "plaster", "plaster"), "inner_paper": straight("papered", "papered", "plaster"), **{"inner_paper_%d" % k: straight("papered_%d" % k, "papered_%d" % b, "plaster") for k, b in ((2, 3), (3, 2), (4, 5), (5, 4))}, "inner_paper_window": hatch("papered_2", "papered_5"), "inner_paper_doorway": doorway("papered_2", "papered_3", "plaster", None), "inner_lath_1": straight("lath_1", "plaster_2", "plaster"), "inner_lath_2": straight("lath_2", "lath_1", "plaster"), "inner_lath_3": straight("lath_3", "plaster", "plaster"),
        "inner_lath_4": straight("lath_4", "lath_3", "plaster"), "inner_window": hatch("window_in", "window_in"), "inner_window_lath": hatch("lath_window", "lath_window"), "inner_doorway": doorway("plaster", "plaster_2", "plaster", None), "inner_doorway_lath": doorway("lath_4", "lath_4", "plaster", "bare"),
        "inner_short": straight("plaster", "plaster_2", "plaster", u1=0.3), "inner_short_left": straight("plaster", "plaster_2", "plaster", u0=-0.3), "corner": corner("plain_2", "plaster", "concrete"), "corner_panel": corner("panels", "plaster", "concrete"), "corner_blocks": corner("blocks", "plaster", "concrete"),
        "inner_corner": corner("plaster", "plaster_2", "plaster"), "post": post("concrete", "plaster"), "post_plaster": post("plaster", "plaster"),
    }
    for kind, (o, i, e) in {"broken": ("panels", "plaster", "concrete"), "inner_broken": ("plaster", "plaster_2", "plaster")}.items():
        for k, (side, way) in enumerate((("left", -1), ("right", 1))): m["%s_%s" % (kind, side)] = broken(o, i, e, way, 5 + k + len(kind))
    brick = lambda u: {
        "brick": straight(u + "brick", "plaster", "brick"), "brick_2": straight(u + "brick_2", "plaster_2", "brick"), "brick_blind": straight(u + "brick_blind", "niche", "brick"), "brick_window": window(u + "brick_blind", "niche", "brick", {(6, True)}), "brick_doorway": doorway(u + "brick", "plaster", "brick", "metal"),
        "round_left": round_window(-1, u + "round"), "round_right": round_window(1, u + "round"), "brick_corner": corner(u + "brick", "plaster", "brick"), "post_brick": post("brick", "brick"),
        **{"brick_broken_" + side: knocked(u + "brick", "plaster", way, 17 + k, () if u else ((0.65, 0.32, 24), (0.11, 0.30, -58))) for k, (side, way) in enumerate((("left", -1), ("right", 1)))}}
    m.update(brick("")); m.update({"upper_" + n: upper(make) for n, make in brick("upper_").items()})
    place = lambda base, name, at: lambda: join(crisp(m[base]()), rot(orn[name].copy(), at))
    for name in CORNERS: m["corner_" + name] = place(CORNERS[name][0], name, ON_CORNER)
    m["alcove"] = alcove; m["speaker"] = place("alcove", "speaker", ON_WALL); m["post_cable"] = place("post", "cable", ON_CORNER)
    middle = lambda y: Matrix.Translation((0.4, y, 0)); half = lambda name, side: rot(orn[name].copy(), Matrix.Identity(4))
    def beam(k):
        """The k-th of the four cells the gate is wide, from the left."""
        def make():
            bm = orn["gate_span"].copy(); rot(bm, Matrix.Translation((0.4, 1.5 - k, 0)))
            for y, way in ((-0.5, -1), (0.5, 1)):
                bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, y, 0), plane_no=(0, way, 0), clear_outer=True, dist=1e-5) if (way < 0 and k > 0) or (way > 0 and k < 3) else None
            return join(bm, rot(orn["gate_pier"].copy(), middle(0))) if k in (0, 3) else bm
        return make
    for k in range(4): m["gate_%d" % k] = beam(k)
    return m


#           wall it stands on, how far the box around it reaches from the corner, what it is after
CORNERS = {"scarab": ("corner_blocks", 0.13), "projector": ("corner_panel", 0.14), "skyline": ("corner_panel", 0.14), "boiler": ("corner_blocks", 0.22), "ringed": ("corner_panel", 0.11), "clustered": ("corner_panel", 0.06), "pier": ("corner", 0.09),
           "eagle": ("corner", 0.16), "herald": ("corner", 0.15), "sentinel": ("corner", 0.16), "winged": ("corner_panel", 0.14)}
ROOM = {"corner": 860, "corner_panel": 740, "corner_blocks": 880, "speaker": 660, None: 700}      # vertices the wall leaves for an ornament

nec = lambda s: ["nec" + w for part in s.split() for w in (["%03d" % k for k in range(int(part[:3]), int(part[4:]) + 1)] if "-" in part and part[0] != "r" else [part])]
# Asset: the walls of the classic set it stands for, and its meshes with the cells they are in
LISTS = {"goth_conc": {
    "wall_panel": ("003 008 011 013 015", "panel"), "wall_panel_2": ("009 014 017 018 041", "panel_2"), "wall_panel_rust": ("042 046", "stained"), "wall_timber": ("010", "timber"), "wall_speaker": ("006 019", "speaker"), "wall_window_amber": ("004 016", "amber"), "wall_window_frosted": ("028 037 125 126", "frost"), "wall_window_red": ("027 038", "red"),
    "wall_grille": ("026 034", "grille"), "wall_slit": ("029 127 128", "slit"), "wall_window_broken": ("144 145 146 147 148 149 150 151", "window"), "wall_plain": ("021 025 030 031 032 035 036", "plain"), "wall_plain_2": ("115 116", "plain_2"), "wall_cracked": ("024", "cracked"), "wall_blocks": ("002 rn02 rn10", "blocks"),
    "wall_curve": ("033 039 141 142 143", "curve"), "wall_curve_in": ("022 023", "curve_in"), "wall_doorway": ("168 169 170 171", "doorway"), "wall_broken_left": ("129 132", "broken_left"), "wall_broken_right": ("130 131", "broken_right"), "gate": ("164 165", [("gate_%d" % k, k, 0) for k in range(4)]),
    "inner_wall": ("094 096 098 100 102 106", "inner"), "inner_wall_2": ("095 097 099 103 109", "inner_2"), "inner_paper": ("117 119 120 122", "inner_paper"), **{"inner_paper_" + n: ("", "inner_paper_" + n) for n in ("2", "3", "4", "5", "window", "doorway")}, "inner_lath": ("074 076 079 083 086", "inner_lath_1"), "inner_lath_2": ("077 078 089", "inner_lath_2"), "inner_lath_3": ("075", "inner_lath_3"), "inner_lath_4": ("080 081 082", "inner_lath_4"),
    "inner_window": ("092 093 104 105", "inner_window"), "inner_window_lath": ("072 073 084 085", "inner_window_lath"), "inner_doorway": ("090 091 107 108", "inner_doorway"), "inner_doorway_lath": ("070 071 087 088", "inner_doorway_lath"), "inner_short": ("121 123", "inner_short"), "inner_short_left": ("124", "inner_short_left"),
    "inner_corner": ("101 118", "inner_corner"), "inner_broken_left": ("137 140", "inner_broken_left"), "inner_broken_right": ("138 139", "inner_broken_right"),
    "post": ("110 112 113 114", "post"), "post_cable": ("111", "post_cable"), "post_plaster": ("202 203 204 205", "post_plaster"), "corner": ("", "corner"),
    **{"corner_" + n: (s, "corner_" + n) for n, s in (("scarab", "001 012 020"), ("projector", "040 043 044"), ("skyline", "rn05 rn06 rn07 rn08"), ("boiler", "rn09 rn11 rn12"), ("ringed", "rn13 rn14 rn15 rn16"), ("clustered", "rn17 rn18 rn19 rn20"), ("pier", "166 167"), ("herald", "045 047 048"), ("sentinel", "rn01 rn03 rn04"), ("eagle", ""), ("winged", ""))},
}, "red_brick": {
    "wall": ("051 052 053 058 059 060 061 062 154 155 156", "brick"), "wall_2": ("", "brick_2"), "window_frosted": ("054 066", "brick_blind"), "window_broken": ("162 163", "brick_window"), "round_window": ("055 056 057 063 064 065", [("round_left", 0, 0), ("round_right", 1, 0)]),
    "doorway": ("158 159 160 161", "brick_doorway"), "corner": ("050 067 068 152 153 157", "brick_corner"), "broken_left": ("133 136", "brick_broken_left"), "broken_right": ("134 135", "brick_broken_right"), "post": ("200 201", "post_brick"),
}}
LISTS["red_brick"].update({"upper_" + n: ("", "upper_" + k if isinstance(k, str) else [("upper_" + m, *at) for m, *at in k]) for n, (_, k) in LISTS["red_brick"].items()})      # each once more, for upper storeys
ASSETS = {SET + "_" + n: (s, [(k, 0, 0)] if isinstance(k, str) else k) for n, (s, k) in LISTS[SET].items()}

SOLID = [(X0, -0.5, 0, X1, 0.5, H)]
OPEN = [(X0, -0.5, 0, X1, 0.5, WINDOW[2]), (X0, -0.5, WINDOW[2], X1, -0.3, WINDOW[3]), (X0, 0.3, WINDOW[2], X1, 0.5, WINDOW[3]), (X0, -0.5, WINDOW[3], X1, 0.5, H)]
DOORS = [(X0, -0.5, 0, X1, -0.4, DOOR), (X0, 0.4, 0, X1, 0.5, DOOR), (X0, -0.5, DOOR, X1, 0.5, H)]
ELL = [(X0, -0.5, 0, X1, 0.5, H), (-0.5, X0, 0, X0, X1, H)]


def bulky(a, b):
    """Two walls that meet in a square block from a to b."""
    return [(X0, -0.5, 0, X1, a, H), (-0.5, X0, 0, a, X1, H), (a, a, 0, b, b, H)]


def boxes():
    c = {n: SOLID for _, chunks in ASSETS.values() for n, *_ in chunks}; c.update({n: OPEN for n in ("window", "brick_window", "inner_window", "inner_window_lath", "inner_paper_window")}); c.update({n: DOORS for n in ("doorway", "brick_doorway", "inner_doorway", "inner_doorway_lath", "inner_paper_doorway")})
    c.update({n: ELL for n in ("corner", "brick_corner", "inner_corner")}); c.update({"corner_" + n: bulky(0.12 if n == "pier" else X0, X1 + r) for n, (_, r) in CORNERS.items()})
    c.update({n: [(X0, X0, 0, X1, X1, H)] for n in ("post", "post_cable", "post_brick", "post_plaster")}); c["inner_short"], c["inner_short_left"] = [(X0, -0.5, 0, X1, 0.3, H)], [(X0, -0.3, 0, X1, 0.5, H)]; c["round_left"], c["round_right"] = [SOLID + [(X1, *q, X1 + 0.2, *p)] for q, p in (((0.29, 0.87), (0.5, 1.29)), ((-0.5, 0.87), (-0.29, 1.29)))]
    for n in ("broken", "brick_broken", "inner_broken"): c[n + "_right"] = [(X0, -0.5, 0, X1, 0.12, H), (X0, 0.12, 0, X1, 0.30, 0.9)]; c[n + "_left"] = [(X0, -0.12, 0, X1, 0.5, H), (X0, -0.30, 0, X1, -0.12, 0.9)]
    ring = [(-0.5 + 0.8 * math.cos(a), -0.5 + 0.8 * math.sin(a), -0.5 + math.cos(a), -0.5 + math.sin(a)) for a in (math.pi / 2 * k / 6 for k in range(7))]
    c["curve"] = c["curve_in"] = [(min(p[0], q[0]), min(p[1], q[1]), 0, max(p[2], q[2]), max(p[3], q[3]), H) for p, q in zip(ring, ring[1:])]
    c = {n: c[n.removeprefix("upper_")] if n.startswith("upper_") else b for n, b in c.items()}
    beam = [(0.21, -0.5, 1.80, 0.59, 0.5, H)]; c.update({"gate_1": beam, "gate_2": beam, "gate_0": [(0.19, -0.33, 0, 0.61, 0.33, 1.80), (0.21, -0.35, 1.80, 0.59, 0.5, 2.08)], "gate_3": [(0.19, -0.33, 0, 0.61, 0.33, 1.80), (0.21, -0.5, 1.80, 0.59, 0.35, 2.08)]}); return {n: [tuple(round(v, 3) for v in b) for b in q] for n, q in c.items()}


COLLISION = boxes()


def main():
    with get_context("fork").Pool(min(12, os.cpu_count())) as pool: maps = dict(zip(faces.FACES, pool.map(faces.paint, faces.FACES)))      # before anything of Blender's is running
    say("painted", len(maps), "faces"); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.unit_settings.system = "METRIC"
    orn, fine = ornaments() if SQUARE else ({}, []); mat = game_material(SET, write_maps(OUT, SET, fill_picture(maps, fine))); make = meshes_of(orn); meshes = {}; ornate = {"speaker", "post_cable", *("gate_%d" % k for k in range(4)), *("corner_" + n for n in CORNERS)}
    for name in dict.fromkeys(n for _, chunks in ASSETS.values() for n, *_ in chunks):
        bm = tidy(make[name]()); [setattr(f, "smooth", True) for f in bm.faces]; meshes[name] = done(bm, name, [mat], None if name in ornate else 40)
        if meshes[name].validate(): say(name, "had faulty faces, now gone")
        while len(meshes[name].uv_layers) > 1: meshes[name].uv_layers.remove(meshes[name].uv_layers[-1])
    shelf = assemble(SET, {n: ("nec: " + s if s else "", c) for n, (s, c) in ASSETS.items()}, meshes, COLLISION, {}); export(OUT, shelf)
    manifest(OUT, SET, {SET: {"alpha": "opaque"}}, ASSETS, COLLISION, extra={n: {"nec": nec(s)} for n, (s, _) in ASSETS.items()}); finish_blend(BLEND)


if __name__ == "__main__": main()
