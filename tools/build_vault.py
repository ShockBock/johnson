"""Builds the vault tiles: models, one set of baked 2K maps, a .blend to look at them in, and one .glb per asset.

    blender -b --factory-startup --python tools/build_vault.py        (after build_caves.py, whose rock it uses)

Writes assets/vault/ (what the game needs) and assets/source/vault.blend (not in git). Both are overwritten.

Units are meters, z up. Every mesh has its origin on the floor in the middle of its own 1 m cell. A wall stands along the +x side of the
cell, x 0.3 to 0.5, as in johnson_prompt_demo.blend, and the side with the detail faces +x. "Left" and "right" are as seen from there, so
right is +y. Each part is a flat outline pushed out along an axis. It is made twice: detailed, to bake from, and plain, for the game.
"""
import math, os, sys
import bpy, bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_caves as caves
from tiles import ROOT, SIZE, Nodes, assemble, done, export, finish_blend, game_material, link, load_maps, manifest, only, say, write_maps

OUT = os.environ.get("VAULT_OUT", os.path.join(ROOT, "assets", "vault"))
BLEND = os.environ.get("VAULT_BLEND", os.path.join(ROOT, "assets", "source", "vault.blend"))
BAKE = int(os.environ.get("VAULT_BAKE", 4096))        # baked larger, then reduced
SAMPLES = int(os.environ.get("VAULT_SAMPLES", 12))

X0, X1, H = 0.3, 0.5, 2.0                 # a wall's back, front and height
DOOR, SILL, HEAD = 1.85, 1.0, 1.75        # clear heights, as LINTEL, SILL and WINDOW_TOP in engine/world.js
GAP = 0.006                               # half the joint between two slabs

HI = False


# ---------------------------------------------------------------- outlines

def rect(u0, u1, v0, v1): return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def arc(cu, cv, r, a0, a1, lo=4, hi=14):
    n = hi if HI else lo
    return [(cu + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), cv + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]


def circle(cu, cv, r, lo=16, hi=64): return arc(cu, cv, r, 0, 360, lo, hi)[:-1]


def rrect(u0, u1, v0, v1, r, lo=2, hi=8):
    return (arc(u0 + r, v0 + r, r, 180, 270, lo, hi) + arc(u1 - r, v0 + r, r, 270, 360, lo, hi)
            + arc(u1 - r, v1 - r, r, 0, 90, lo, hi) + arc(u0 + r, v1 - r, r, 90, 180, lo, hi))


def area(p): return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) / 2


def ccw(p): return p if area(p) > 0 else p[::-1]


def inset(p, d):
    if not d: return list(p)
    out, n = [], len(p)
    for i in range(n):
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        l1, l2 = math.dist(a, b), math.dist(b, c)
        n1, n2 = (-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1), (-(c[1] - b[1]) / l2, (c[0] - b[0]) / l2)
        k = d / max(0.3, 1 + n1[0] * n2[0] + n1[1] * n2[1])
        out.append((b[0] + (n1[0] + n2[0]) * k, b[1] + (n1[1] + n2[1]) * k))
    return out


def flip(p): return [(-u, v) for u, v in p][::-1]


# ---------------------------------------------------------------- parts

MATS = ["paint", "floor", "steel", "dark", "joint", "hazard", "red", "glass", "door"]


class Piece:
    """One mesh of the game, and the detailed mesh it is baked from."""

    def __init__(self, name, group):
        self.name, self.group = name, group
        self.hi = []                                   # finished detailed parts: (mesh, material)
        self.verts, self.faces = [], []                # plain: positions; (vertex indices, chart, local 2D per corner, glass?)
        self.count = 0

    def part(self, poly, a0, a1, axis="x", mat="paint", bevel=0.006, taper=(), cuts=(), hi=True, lo=True,
             front=None, back="drop", runs=None, density=1.0):
        """An outline pushed from a0 to a1. taper: more (position, inset) rings after a0, in place of a1.
        front, back, runs(p, q): the name of a chart to share between parts, "drop" to leave faces out, None for one of its own."""
        rings = [(a0, 0.0)] + (list(taper) or [(a1, 0.0)])
        if axis == "y": poly = [(v, u) for u, v in poly]        # so that the axes stay right-handed
        poly = ccw(list(poly))
        self.count += 1
        if HI:
            if hi: self.hi.append((detailed(poly, rings, axis, bevel, cuts), mat))
            return
        if lo: self.plain(poly, rings, axis, mat, front, back, runs, density)

    def plain(self, poly, rings, axis, mat, front, back, runs, density):
        n, base, own = len(poly), len(self.verts), "%s/%d/" % (self.name, self.count)
        levels = [inset(poly, d) for _, d in rings]
        for (a, _), level in zip(rings, levels): self.verts += [place(p, a, axis) for p in level]
        if axis == "x":                                # slopes don't pull the ends in where a part runs on into the next cell
            levels = [[(p[0] if abs(p[0]) == 0.5 else q[0], q[1]) for p, q in zip(poly, level)] for level in levels]
            self.verts[base:] = [place(p, a, axis) for (a, _), level in zip(rings, levels) for p in level]
        backwards = rings[-1][0] < rings[0][0]
        named = front if front != "drop" else None
        glass = mat == "glass"

        def face(idx, chart, local):
            if chart == "drop": return
            if backwards: idx, local = idx[::-1], local[::-1]
            self.faces.append(([base + i for i in idx], chart, local, glass, density))

        # Sides, split into charts at corners
        ends = []
        for i in range(n):
            a, b, c = poly[i - 1], poly[i], poly[(i + 1) % n]
            t = abs(math.degrees(math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))))
            if t > 40: ends.append(i)
        first = ends[0] if ends else 0
        order = [(first + k) % n for k in range(n)]
        run, along, chart_of = -1, 0.0, {}
        for k, i in enumerate(order):
            if i in ends or k == 0: run += 1; along = 0.0
            j, length = (i + 1) % n, math.dist(poly[i], poly[(i + 1) % n])
            chart_of[i] = (run, along, along + length); along += length
        single = {}
        for r, *_ in chart_of.values(): single[r] = single.get(r, 0) + 1
        for i, (r, s0, s1) in chart_of.items():
            j, p, q = (i + 1) % n, poly[i], poly[(i + 1) % n]
            key = runs(p, q) if runs else None
            if key and single[r] == 1:      # shared: measured in the cell, not along the edge
                w = 0 if abs(q[0] - p[0]) > abs(q[1] - p[1]) else 1
                s0, s1 = (p[w], q[w])
            for k in range(len(rings) - 1):
                idx = [k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i]
                if rings[k + 1][1] != rings[k][1]:
                    if front == "drop": continue
                    face(idx, front or own + "front", [levels[k][i], levels[k][j], levels[k + 1][j], levels[k + 1][i]])
                else:
                    z0, z1 = rings[k][0], rings[k + 1][0]
                    if not key and named: z0, z1 = abs(z0 - rings[0][0]), abs(z1 - rings[0][0])     # both faces of the wall can use it
                    face(idx, key or (named + " side%d.%d" % (r, k) if named else own + "side%d.%d" % (r, k)), [(s0, z0), (s1, z0), (s1, z1), (s0, z1)])
        last = (len(rings) - 1) * n
        face([last + i for i in range(n)], front or own + "front", list(levels[-1]))
        face(list(range(n))[::-1], back or own + "back", list(levels[0])[::-1])


def place(p, a, axis): return {"x": (a, p[0], p[1]), "y": (p[1], a, p[0]), "z": (p[0], p[1], a)}[axis]


def solid(poly, rings, axis):
    bm, n, loops = bmesh.new(), len(poly), []
    for a, d in rings: loops.append([bm.verts.new(place(p, a, axis)) for p in inset(poly, d)])
    for r, s in zip(loops, loops[1:]):
        for i in range(n): bm.faces.new((r[i], r[(i + 1) % n], s[(i + 1) % n], s[i]))
    bm.faces.new(loops[0][::-1]); bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("part"); bm.to_mesh(me); bm.free()
    return me


def detailed(poly, rings, axis, bevel, cuts):
    ob = bpy.data.objects.new("part", solid(poly, rings, axis)); bpy.context.scene.collection.objects.link(ob)
    junk = []
    for cut, c0, c1 in cuts:
        cu = bpy.data.objects.new("cut", solid(ccw(list(cut)), [(c0, 0), (c1, 0)], axis)); bpy.context.scene.collection.objects.link(cu)
        m = ob.modifiers.new("cut", "BOOLEAN"); m.object, m.operation, m.solver = cu, "DIFFERENCE", "EXACT"
        junk.append(cu)
    if bevel:
        m = ob.modifiers.new("bevel", "BEVEL"); m.width, m.segments, m.limit_method, m.angle_limit = bevel, 3, "ANGLE", math.radians(35)
        m.use_clamp_overlap = True
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    for o in junk + [ob]:
        d = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(d)
    return me


# ---------------------------------------------------------------- pieces of vault

def edges(p, q):
    """Charts every slab shares: its top, its ends, and nothing underneath."""
    if p[1] == q[1] == 0: return "drop"
    if p[1] == q[1] == H: return "top"
    if p[0] == q[0] == 0.5: return "right end"
    if p[0] == q[0] == -0.5: return "left end"


def around(p, q): return edges(p, q) or "drop"         # the frame hides the edge of the opening


def slab(P, poly=None, front=None, back="plain back", x1=X1, cuts=(), splits=(), wide=None, runs=edges):
    """A stretch of wall: painted slabs with a dark joint around them."""
    poly = ccw(list((HI and wide) or poly or rect(-0.5, 0.5, 0, H)))      # wide: the detailed outline, kept clear of the frame
    if HI:
        def core(p):
            u, v = p
            return (math.copysign(0.5, u) if abs(u) > 0.47 else u, 0 if v < 0.03 else v)
        P.part([core(p) for p in inset(poly, 0.014)], X0 + 0.014, x1 - 0.014, mat="joint", bevel=0)
        pull = lambda u: u - math.copysign(GAP, u) if abs(u) == 0.5 else u
        rows = [0, *splits, H]
        if splits: shapes = [rect(-0.5 + GAP, 0.5 - GAP, a + (GAP if a else 0), b - (GAP if b < H else 0)) for a, b in zip(rows, rows[1:])]
        else: shapes = [[(pull(u), v) for u, v in poly]]
        for s in shapes:
            lo_v, hi_v = min(v for _, v in s), max(v for _, v in s)
            P.part(s, X0, x1, bevel=0.012, cuts=[c for c in cuts if lo_v <= c[0][0][1] <= hi_v])
        return
    P.part(poly, X0, x1, front=front, back=back, runs=runs)


def bolt(P, u, v, x=X1, r=0.012, mat="steel"): P.part(circle(u, v, r, hi=20), x - 0.002, x, taper=[(x + 0.004, 0), (x + 0.008, r * 0.45)], mat=mat, bevel=0, lo=False)


def cover(P, u, v, x=X1, r=0.062):
    """The round slotted cover in the corner of so many vault walls."""
    a = math.radians(35); c, s = math.cos(a), math.sin(a)
    P.part(circle(u, v, r, lo=14), x, 0, taper=[(x + 0.010, 0), (x + 0.016, 0.008)], bevel=0.002)
    slot = [(u + c * i - s * j, v + s * i + c * j) for i, j in rect(-r * 0.62, r * 0.62, -0.008, 0.008)]
    P.part(circle(u, v, r * 0.72), x, x + 0.020, mat="steel", bevel=0.003, cuts=[(slot, x + 0.008, x + 0.05)], lo=False)


def louvers(P, u0, u1, v0, v1, n, x=X1):
    """Cuts for a slotted grille, to give to slab()."""
    step = (v1 - v0) / n
    return [(rrect(u0, u1, v0 + k * step + step * 0.2, v0 + (k + 1) * step - step * 0.12, step * 0.2), x - 0.035, x + 0.05) for k in range(n)]


def grille_frame(P, u0, u1, v0, v1, x=X1, w=0.022):
    for r in (rect(u0 - w, u1 + w, v1, v1 + w), rect(u0 - w, u1 + w, v0 - w, v0), rect(u0 - w, u0, v0, v1), rect(u1, u1 + w, v0, v1)):
        P.part(r, x - 0.004, x + 0.009, bevel=0.004, lo=False)


def floor(P):
    P.part(rect(-0.5, 0.5, -0.5, 0.5), -0.06, -0.016, axis="z", mat="joint", bevel=0, lo=False)
    P.part(rect(-0.491, 0.491, -0.491, 0.491), -0.05, 0, axis="z", mat="floor", bevel=0.008, lo=False)
    P.part(rect(-0.5, 0.5, -0.5, 0.5), -0.05, 0, axis="z", hi=False, runs=lambda p, q: "drop")


def standard(P):
    slab(P, front="plain front", back="plain back")
    for s in (-1, 1): P.part(rect(X0 + 0.004, X1 - 0.004, 0, H - 0.004), s * 0.4995, s * 0.5005, axis="y", bevel=0, lo=False)   # ends in paint, for where a wall stops


def short(P):
    """0.8 m, to stand beside a post, as wall.short in the demo."""
    slab(P, rect(-0.5, 0.3, 0, H), front="plain front", back="plain back")


def short_left(P): slab(P, rect(-0.3, 0.5, 0, H), front="plain front", back="plain back")      # for a post on its left


LINE = 0.70                               # the seam across a wall, which the skirts of the grid walls run on from


def double(P): slab(P, splits=(LINE,))


def grid(P, side):
    m = (lambda p: p) if side > 0 else flip
    u0, u1, v0, v1 = 0.06, 0.40, 1.52, 1.72
    # Upper: a plate with two round caps and bars, as in Vault 13. Lower: a skirt that slopes to the floor, with slots
    slab(P, cuts=[(m(rrect(u0, u1, v0, v1, 0.03)), X1 - 0.012, X1 + 0.05)])
    for u in (u0 + 0.065, u1 - 0.065):
        P.part(m(circle(u, 1.62, 0.046)), X1 - 0.03, 0, taper=[(X1 - 0.004, 0), (X1 + 0.004, 0.012)], bevel=0.002, mat="steel", lo=False)
    for k in range(3): P.part(m(rrect(u0 + 0.137 + k * 0.026, u0 + 0.151 + k * 0.026, v0 + 0.03, v1 - 0.03, 0.006)), X1 - 0.03, X1 - 0.002, bevel=0.003, mat="dark", lo=False)
    skirt = [(-0.5 + GAP * 2, 0), (0.5 - GAP, 0), (0.5 - GAP, LINE), (0.06, LINE), (-0.5 + GAP * 2, 0.10)]
    P.part(m(skirt), X1 - 0.01, X1 + 0.022, bevel=0.008, cuts=[(m(c), a, b) for c, a, b in louvers(P, 0.12, 0.40, 0.22, 0.46, 4, X1 + 0.022)],
           runs=lambda p, q: "drop" if p[1] == q[1] == 0 else None)
    for u, v in ((-0.36, 0.06), (0.44, 0.06), (0.44, 0.62), (0.07, 0.62)): bolt(P, u * side, v, X1 + 0.022)


def junction(P):
    slab(P)
    cover(P, -0.36, 1.80, r=0.075)
    # A small box of cable joints, with conduit down to the floor
    P.part(rrect(0.12, 0.40, 1.02, 1.38, 0.025), X1, 0, taper=[(X1 + 0.038, 0), (X1 + 0.05, 0.014)], bevel=0.004, mat="dark")
    P.part(rrect(0.155, 0.365, 1.06, 1.34, 0.015), X1 + 0.03, X1 + 0.054, bevel=0.003, mat="steel", lo=False)
    for u in (0.17, 0.35):
        for v in (1.08, 1.32): bolt(P, u, v, X1 + 0.054, 0.009)
    for u in (0.21, 0.31):
        P.part(rect(u - 0.014, u + 0.014, 0, 1.02), X1, X1 + 0.026, bevel=0.010, mat="steel", runs=lambda p, q: "drop" if p[1] == q[1] else None)
    for v in (0.2, 0.62): P.part(rect(0.16, 0.36, v, v + 0.035), X1, X1 + 0.034, bevel=0.004, mat="dark")


def technical(P):
    f, w = X1 - 0.035, 0.075
    slab(P, x1=f)
    for r in (rect(-0.5, -0.5 + w, 0, H), rect(0.5 - w, 0.5, 0, H)):       # posts
        s = [(u + (GAP if u == -0.5 else -GAP if u == 0.5 else 0), v) for u, v in r]
        P.part(s, f - 0.02, X1, bevel=0.009, lo=False); P.part(r, f, X1, hi=False, runs=edges)
    for v0, v1 in ((0, 0.10), (0.975, 1.045), (H - 0.09, H)): P.part(rect(-0.5 + w, 0.5 - w, v0, v1), f - 0.02 if HI else f, X1 - 0.002, bevel=0.009, runs=edges)
    if HI: P.part(rect(-0.5 + w, 0.5 - w, H - 0.05, H), X0 + 0.02, X1 - 0.004, bevel=0.009)
    # Two pressed panels: a cross of ridges with a hub
    for v0, v1 in ((0.12, 0.955), (1.065, H - 0.11)):
        c, u0, u1 = (v0 + v1) / 2, -0.5 + w + 0.02, 0.5 - w - 0.02
        P.part(rect(u0, u1, v0, v1), f, 0, taper=[(f + 0.008, 0), (f + 0.008, 0.028)], bevel=0.003, lo=False)
        for s in (1, -1):
            d, l = (u1 - u0, (v1 - v0) * s), math.hypot(u1 - u0, v1 - v0)
            n = (-d[1] / l * 0.026, d[0] / l * 0.026); a, b = (u0 + d[0] * 0.05, c - d[1] * 0.45), (u1 - d[0] * 0.05, c + d[1] * 0.45)
            P.part([(a[0] + n[0], a[1] + n[1]), (a[0] - n[0], a[1] - n[1]), (b[0] - n[0], b[1] - n[1]), (b[0] + n[0], b[1] + n[1])], f, 0, taper=[(f + 0.024, 0.014)], bevel=0.003)
        P.part(rect(-0.075, 0.075, c - 0.075, c + 0.075), f, 0, taper=[(f + 0.024, 0), (f + 0.033, 0.018)], bevel=0.004)
        for u in (u0 + 0.02, u1 - 0.02):
            for v in (v0 + 0.02, v1 - 0.02): bolt(P, u, v, f + 0.004, 0.009)


def ventilation(P):
    u, v, r = 0.0, 1.28, 0.27
    slab(P)
    P.part(circle(u, v, r + 0.012, lo=20), X1, X1 + 0.012, mat="dark", bevel=0.003)
    for k in range(12):
        a = math.radians(k * 30 + 15); c, s = math.cos(a), math.sin(a)
        P.part([(u + c * i - s * j, v + s * i + c * j) for i, j in rect(r - 0.03, r + 0.045, -0.024, 0.024)], X1, 0, taper=[(X1 + 0.022, 0), (X1 + 0.03, 0.008)], mat="steel", bevel=0.003)
    ring = r - 0.012
    if HI:
        P.part(circle(u, v, ring), X1, 0, taper=[(X1 + 0.036, 0), (X1 + 0.05, 0.02)], mat="steel", bevel=0.004, cuts=[(circle(u, v, ring - 0.055), X1 + 0.004, X1 + 0.2)])
        for k in range(5):
            z = v + (k - 2) * 0.082; half = math.sqrt(max(0.0, (ring - 0.05) ** 2 - (z - v) ** 2))
            P.part(rrect(u - half, u + half, z - 0.024, z + 0.024, 0.012), X1, 0, taper=[(X1 + 0.024, 0), (X1 + 0.04, 0.014)], mat="steel", bevel=0.004)
    else: P.part(circle(u, v, ring, lo=20), X1, 0, taper=[(X1 + 0.036, 0), (X1 + 0.05, 0.02)], mat="steel")
    cover(P, -0.38, 1.82, r=0.055)


def external(P):
    """The post where two walls meet, as wall.corner in the demo."""
    if HI:
        P.part(rect(X0 + 0.003, X1 - 0.003, X0 + 0.003, X1 - 0.003), 0, H, axis="z", bevel=0.014)
        return
    P.part(rect(X0, X1, X0, X1), 0, H, axis="z")


def buttress(P):
    """The column's foot, shaft and hood. Stands on the cell in front of the wall."""
    w = -0.5                                     # face of the wall
    def side(d):                                 # outline seen from the side, d further out
        foot = arc(w + 0.50, 0.66, 0.36 - d, 180, 243, lo=6)
        return [(w, 0), (w + 0.44 + d, 0), (w + 0.44 + d, 0.07)] + [p for p in foot[::-1] if p[0] < w + 0.43 + d] + [(w + 0.14 + d, 1.72), (w, 1.72)]
    ground = lambda p, q: "drop" if (p[0] == q[0] == 0) or (p[1] == q[1] == w) else None      # (z, x) here
    for s in (-1, 1): P.part(side(0.028), *sorted((s * 0.25, s * 0.185)), axis="y", bevel=0.007, runs=ground, back=None)
    P.part(side(0), -0.187, 0.187, axis="y", bevel=0.004, runs=ground, front="drop")
    face = w + 0.14
    for v0, v1 in ((0.86, 1.08), (1.13, 1.35), (1.40, 1.62)):                 # panels up the shaft
        P.part(rrect(-0.15, 0.15, v0, v1, 0.012), face - 0.01, face + 0.012, mat="dark", bevel=0.003, lo=False, cuts=[(rrect(-0.13, 0.13, v0 + 0.02, v1 - 0.02, 0.008), face + 0.003, face + 0.05)])
        for k in range(3): P.part(rrect(-0.115, 0.115, v0 + 0.045 + k * 0.05, v0 + 0.072 + k * 0.05, 0.008), face - 0.01, face + 0.014, mat="steel", bevel=0.005, lo=False)
    hood = [(w, 1.66), (w + 0.20, 1.66), (w + 0.36, 1.74), (w + 0.37, 1.80)] + arc(w + 0.13, 1.76, 0.24, 12, 78, lo=5) + [(w + 0.10, H), (w, H)]
    P.part(hood, -0.34, 0.34, axis="y", bevel=0.010, back=None, runs=lambda p, q: "drop" if p[1] == q[1] == w else None)


def opening(y0, z0, z1, r, grow=0.0):
    """The rounded end of a window that runs on to the right of the cell."""
    return ([(0.5, z0 - grow)] + arc(y0 + r, z0 + r, r + grow, 270, 180, lo=5) + arc(y0 + r, z1 - r, r + grow, 180, 90, lo=5) + [(0.5, z1 + grow)])


def on(poly):
    """Lets a detailed frame run on past the edge of the cell, so that no notch is baked where two tiles meet."""
    return [(u + math.copysign(0.03, u) if HI and abs(u) == 0.5 else u, v) for u, v in poly]


def framed(P, m, inner, outer, key):
    """A frame through the wall that stands out a little on both sides."""
    band = on(m(ccw(outer + inner[::-1])))
    cut = lambda p, q: "drop" if p[0] == q[0] and abs(p[0]) == 0.5 else None
    P.part(band, 0.4, 0, taper=[(X1 + 0.022, 0), (X1 + 0.034, 0.012)], mat="steel", bevel=0.007, front=key + " frame", runs=cut)
    P.part(band, 0.4, 0, taper=[(X0 - 0.022, 0), (X0 - 0.034, 0.012)], mat="steel", bevel=0.007, front=key + " frame", runs=cut)


def pane(P, poly, key):
    P.part(poly, 0.397, 0.403, mat="glass", bevel=0, front=key + " glass", back=key + " glass", runs=lambda p, q: "drop")


def window_end(P, side):
    m = (lambda p: p) if side < 0 else flip         # drawn as the left end
    y0, r, key = 0.2, 0.17, P.name
    cuts = [] if side < 0 else louvers(P, 0.14, 0.38, 0.26, 0.46, 3)
    shape = lambda grow: m(ccw([(-0.5, 0), (0.5, 0)] + opening(y0, SILL, HEAD, r, grow) + [(0.5, H), (-0.5, H)]))
    slab(P, shape(0), wide=shape(0.02), runs=around, front=key + " face", back=key + " face", cuts=cuts)
    if side < 0: cover(P, -0.38, 1.84, r=0.055)
    else: grille_frame(P, 0.14, 0.38, 0.26, 0.46)
    framed(P, m, opening(y0, SILL, HEAD, r), opening(y0, SILL, HEAD, r, 0.065), key)
    for k, (v, tip) in enumerate(((1.505, -0.24), (1.375, -0.38), (1.245, -0.24))):          # speed lines
        fin = m([(tip + 0.05, v - 0.024), (0.145, v - 0.024), (0.145, v + 0.024), (tip + 0.05, v + 0.024), (tip, v)])
        for x, d in ((X1, 1), (X0, -1)): P.part(fin, x, 0, taper=[(x + d * 0.014, 0), (x + d * 0.026, 0.010)], mat="steel", bevel=0.004, front=key + " fin%d" % k)
    pane(P, m(ccw(opening(y0, SILL, HEAD, r))), key)


def window_middle(P):
    key = P.name
    if HI:
        slab(P, rect(-0.5, 0.5, 0, SILL - 0.02)); slab(P, rect(-0.5, 0.5, HEAD + 0.02, H))
    else:
        for i, (a, b) in enumerate(((0, SILL), (HEAD, H))): P.part(rect(-0.5, 0.5, a, b), X0, X1, front=key + " face%d" % i, back=key + " face%d" % i, runs=around)
    for i, (a, b) in enumerate(((SILL - 0.065, SILL), (HEAD, HEAD + 0.065))):
        framed(P, lambda p: p, [(-0.5, b), (0.5, b)], [(-0.5, a), (0.5, a)], key + str(i))
    pane(P, rect(-0.5, 0.5, SILL, HEAD), key)


JAMB_Y = -0.2                                          # a doorway is 1.4 m wide, over two cells


def doorway(P, r):
    """The left half of a wall with a door in it. The right half is its mirror image."""
    key = P.name
    shape = lambda g: ccw([(-0.5, 0), (JAMB_Y - g, 0)] + arc(JAMB_Y + r, DOOR - r, r + g, 180, 90, lo=5) + [(0.5, DOOR + g), (0.5, H), (-0.5, H)])
    slab(P, shape(0), wide=shape(0.02), runs=around, front=key + " face", back=key + " face")


def both(P, poly, taper, runs=None, **k):
    """The same relief on both faces of a wall. taper: (height, inset) rings."""
    key = k.pop("key")
    for x, d in ((X1, 1), (X0, -1)): P.part(on(poly), 0.4, 0, taper=[(x + d * h, i) for h, i in taper], front=key, runs=runs, **k)


def ground(p, q): return "drop" if (p[1] == q[1] == 0) or (p[0] == q[0] == 0.5) else None


def sluice(P):
    r, key = 0.22, P.name
    doorway(P, r)
    inner = [(JAMB_Y, 0)] + arc(JAMB_Y + r, DOOR - r, r, 180, 90, lo=5) + [(0.5, DOOR)]
    outer = [(JAMB_Y - 0.17, 0)] + arc(JAMB_Y + r, DOOR - r, r + 0.075, 172, 90, lo=5) + [(0.5, DOOR + 0.075)]
    both(P, ccw(outer + inner[::-1]), [(0.028, 0), (0.044, 0.016)], runs=ground, mat="steel", bevel=0.008, key=key + " frame")
    # Bumper at the foot, and a pipe up the side
    both(P, [(-0.47, 0), (JAMB_Y - 0.02, 0), (JAMB_Y - 0.05, 0.27), (-0.40, 0.27), (-0.40, 0.13), (-0.47, 0.13)], [(0.042, 0), (0.05, 0.010)], runs=ground, mat="dark", bevel=0.006, key=key + " foot")
    both(P, [(-0.45, 0.13), (-0.425, 0.13), (-0.425, 0.83), (-0.33, 0.83), (-0.33, 0.855), (-0.45, 0.855)], [(0.02, 0), (0.028, 0.006)], mat="steel", bevel=0.005, key=key + " pipe")
    for v in (0.35, 0.62): P.part(rect(-0.465, -0.41, v, v + 0.03), X1, X1 + 0.032, mat="dark", bevel=0.004, lo=False)


def lifting(P):
    r, key = 0.16, P.name
    doorway(P, r)
    path = lambda g: [(JAMB_Y - g, 0)] + arc(JAMB_Y + r, DOOR - r, r + g, 180, 90, lo=5) + [(0.5, DOOR + g)]
    both(P, ccw(path(0.10) + path(0.035)[::-1]), [(0.014, 0), (0.018, 0.004)], runs=ground, mat="hazard", bevel=0.004, key=key + " stripes")
    both(P, ccw(path(0.035) + path(0)[::-1]), [(0.034, 0), (0.042, 0.008)], runs=ground, mat="steel", bevel=0.006, key=key + " lip")
    both(P, [(JAMB_Y - 0.15, 0), (JAMB_Y + 0.005, 0), (JAMB_Y - 0.005, 0.24), (JAMB_Y - 0.11, 0.24)], [(0.040, 0), (0.05, 0.010)], runs=ground, mat="dark", bevel=0.006, key=key + " foot")


TEETH = ((0.42, 0.18), (1.30, 0.18))                   # middle and half height of the teeth that lock the leaves together


def leaf(P, side):
    """A sliding leaf of the outer pair. The left one has the teeth and the right one the notches."""
    x0, x1, d = 0.440, 0.468, 0.075
    e, u0 = (0.5, JAMB_Y - 0.02) if side < 0 else (-0.5, -JAMB_Y + 0.02)
    edge = [(e, 0.004)]
    for c, h in TEETH: edge += [(e, c - h), (e + d, c - h + 0.06), (e + d, c + h - 0.06), (e, c + h)]
    edge += [(e, DOOR + 0.02)]
    poly = ccw([(u0, 0.004)] + edge + [(u0, DOOR + 0.02)])
    P.part(poly, x0, x1, mat="door", bevel=0.004, back=None)
    m = 0.06
    a, b = (JAMB_Y + m, 0.5 - m) if side < 0 else (-0.5 + d + 0.035, -JAMB_Y - m)
    for v0, v1 in ((0.08, 0.60), (0.68, 1.06), (1.14, 1.64)):                                  # pressed panels
        P.part(rrect(a, b, v0, v1, 0.03), x1, 0, taper=[(x1 + 0.007, 0), (x1 + 0.012, 0.010)], mat="door", bevel=0.003)
    for k in range(3): P.part(rrect(a + 0.09, b - 0.09, 0.77 + k * 0.08, 0.80 + k * 0.08, 0.012), x1, x1 + 0.016, mat="dark", bevel=0.004, lo=False)
    P.part(rect(min(a, b), max(a, b), 1.70, 1.80), x1 - 0.004, x1 + 0.010, mat="steel", bevel=0.003, lo=False)
    for u in (a + 0.04, (a + b) / 2, b - 0.04): bolt(P, u, 1.75, x1 + 0.010, 0.010)
    if side < 0: P.part([(e - 0.045, 0.02), (e - 0.004, 0.02), (e - 0.004, DOOR), (e - 0.045, DOOR)], x1 - 0.004, x1 + 0.004, mat="hazard", bevel=0.001, lo=False)


def armored(P):
    """The heavy leaf between the two pairs, drawn on the left cell and reaching over the right one. Slides left."""
    a, b, x0, x1 = JAMB_Y - 0.02, 1 - JAMB_Y + 0.02, 0.386, 0.414
    P.part(rect(a, b, 0.004, DOOR + 0.02), x0, x1, mat="door", bevel=0.005, front=P.name + " face", back=P.name + " face")
    for x, d in ((x1, 1), (x0, -1)):
        lo_only = d > 0                               # the back shows the front's bake
        def relief(name, poly, h, i, mat): P.part(poly, x, 0, taper=[(x + d * h * 0.6, 0), (x + d * h, i)], mat=mat, bevel=0.003, front=P.name + name, hi=lo_only)
        relief(" plate", rrect(a + 0.08, b - 0.08, 0.10, DOOR - 0.10, 0.10), 0.009, 0.010, "door")
        for k, v in enumerate((0.38, 0.92, 1.46)): relief(" bar%d" % k, rrect(a + 0.05, b - 0.05, v - 0.07, v + 0.07, 0.03), 0.016, 0.012, "steel")
        if lo_only and HI:
            for v in (0.38, 0.92, 1.46):
                for u in np.linspace(a + 0.11, b - 0.11, 7): bolt(P, float(u), v, x1 + 0.014, 0.014, "dark")
            for v in (0.63, 1.17):
                P.part(rrect(a + 0.16, b - 0.16, v - 0.05, v + 0.05, 0.02), x1, x1 + 0.013, mat="hazard", bevel=0.002)
    for k in range(5):                                # locking bolts
        v = 0.2 + k * 0.36
        P.part(circle(0.4, v, 0.026, lo=8), a, 0, axis="y", taper=[(a - 0.06, 0), (a - 0.07, 0.008)], mat="steel", bevel=0.002)


def lift_leaf(P):
    """One plate over both cells, drawn on the left one, after v13doors.frm but without the number. Goes straight up."""
    a, b, x0, x1 = JAMB_Y - 0.02, 1 - JAMB_Y + 0.02, 0.372, 0.428
    P.part(rect(a, b, 0.0, DOOR + 0.02), x0, x1, mat="dark", bevel=0.005, front=P.name + " face", back=P.name + " face")
    # The plate narrows towards the floor, between the feet of the frame, with a rim around that part
    left = [(a + 0.02, 0.56), (a + 0.09, 0.47), (a + 0.17, 0.07), (a + 0.21, 0.025)]
    mirror = lambda p: [(1 - u, v) for u, v in p][::-1]
    body, w = left + mirror(left), 0.045
    rim = [(a + 0.02 + w, 0.575), (a + 0.09 + w, 0.485), (a + 0.17 + w, 0.10), (a + 0.21 + w * 0.7, 0.025 + w)]
    for x, d in ((x1, 1), (x0, -1)):
        def relief(name, poly, h, i, mat, **k): P.part(poly, x, 0, taper=[(x + d * h * 0.6, 0), (x + d * h, i)], mat=mat, bevel=0.003, front=P.name + name, hi=d > 0, **k)
        relief(" body", [(a + 0.02, DOOR + 0.01)] + body + [(b - 0.02, DOOR + 0.01)], 0.008, 0.005, "door")
        relief(" rim", body + (rim + mirror(rim))[::-1], 0.018, 0.006, "steel")
        if d > 0 and HI:
            for k in range(7): bolt(P, 0.02 + k * 0.16, 0.16, x1 + 0.007, 0.009, "steel")
            for u in (a + 0.075, b - 0.075):
                for v in (0.72, 1.2, 1.68): bolt(P, u, v, x1 + 0.007, 0.010, "steel")


def button(P):
    """Door control on a stand, facing +x, in the middle of its cell."""
    P.part(circle(0, 0, 0.11, lo=12), 0, 0, axis="z", taper=[(0.02, 0), (0.045, 0.045)], mat="dark", bevel=0.004)
    P.part(circle(0, 0, 0.026, lo=8), 0.03, 0.92, axis="z", mat="steel", bevel=0, front="drop")
    box = [(-0.055, 0.88), (0.045, 0.88), (0.085, 0.93), (0.035, 1.16), (-0.055, 1.16)]
    P.part(box, -0.10, 0.10, axis="y", mat="paint", bevel=0.010, back=None)
    # On the sloping face: the button in its ring, and two small stripes
    if not HI:
        P.part(circle(0, 1.05, 0.038, lo=12), 0.05, 0, taper=[(0.082, 0), (0.092, 0.012)], mat="red")
        return
    P.part(circle(0, 1.05, 0.054), 0.03, 0.070, mat="dark", bevel=0.004)
    P.part(circle(0, 1.05, 0.038), 0.05, 0, taper=[(0.082, 0), (0.092, 0.012)], mat="red", bevel=0.002)
    for u in (-0.05, 0.05): P.part(rect(u - 0.018, u + 0.018, 0.955, 0.975), 0.05, 0.084, mat="hazard", bevel=0.002)


# Name, builder, group. Meshes of one group meet edge to edge, so they share their surface noise
PIECES = [
    ("wall_standard", standard, 0), ("floor", floor, 0), ("wall_short", short, 0), ("wall_short_left", short_left, 0), ("wall_double", double, 1), ("wall_grid_left", lambda P: grid(P, -1), 2),
    ("wall_grid_right", lambda P: grid(P, 1), 3), ("wall_junction_box", junction, 4), ("wall_technical_panel", technical, 5), ("wall_ventilation", ventilation, 6),
    ("wall_angle_external", external, 7), ("column_front", buttress, 8), ("window_left", lambda P: window_end(P, -1), 9), ("window_middle", window_middle, 9),
    ("window_right", lambda P: window_end(P, 1), 9), ("sluice_left", sluice, 10), ("lifting_left", lifting, 11), ("door_leaf_1_1", lambda P: leaf(P, -1), 12),
    ("door_leaf_2_1", lambda P: leaf(P, 1), 13), ("door_leaf_armored", armored, 14), ("door_lifting", lift_leaf, 15), ("button", button, 16),
]

# What the game gets: one asset for each item in RoomDesigns, as [(mesh, cells along the wall, cells out from it)]. wall_short is extra
ASSETS = {
    "vault_floor": ("FloorAndCeiling", [("floor", 0, 0)]),
    "vault_wall_standard": ("Wall_Standard", [("wall_standard", 0, 0)]),
    "vault_wall_short": (None, [("wall_short", 0, 0)]),
    "vault_wall_short_left": (None, [("wall_short_left", 0, 0)]),
    "vault_wall_double": ("Wall_Double", [("wall_double", 0, 0)]),
    "vault_wall_grid_left": ("Wall_GridLeft", [("wall_grid_left", 0, 0)]),
    "vault_wall_grid_right": ("Wall_GridRight", [("wall_grid_right", 0, 0)]),
    "vault_wall_junction_box": ("Wall_JunctionBox", [("wall_junction_box", 0, 0)]),
    "vault_wall_technical_panel": ("Wall_TechnicalPanel", [("wall_technical_panel", 0, 0)]),
    "vault_wall_ventilation": ("Wall_Ventilation", [("wall_ventilation", 0, 0)]),
    "vault_wall_column": ("Wall_Column", [("wall_standard", 0, 0), ("column_front", 0, 1)]),
    "vault_wall_angle_external": ("Wall_AngleExternal", [("wall_angle_external", 0, 0)]),
    "vault_wall_angle_internal": ("Wall_AngleInternal", [("wall_angle_internal", 0, 0)]),
    "vault_window_2": ("Window_2sections", [("window_left", 0, 0), ("window_right", 1, 0)]),
    "vault_window_3": ("Window_3sections", [("window_left", 0, 0), ("window_middle", 1, 0), ("window_right", 2, 0)]),
    "vault_window_5": ("Window_5sections", [("window_left", 0, 0), ("window_middle", 1, 0), ("window_middle", 2, 0), ("window_middle", 3, 0), ("window_right", 4, 0)]),
    "vault_wall_door_sluice": ("Wall_DoorSluice", [("sluice_left", 0, 0), ("sluice_right", 1, 0)]),
    "vault_wall_door_lifting": ("Wall_DoorLifting", [("lifting_left", 0, 0), ("lifting_right", 1, 0)]),
    "vault_door_leaf_1_1": ("DoorLeaf_1_1", [("door_leaf_1_1", 0, 0)]),
    "vault_door_leaf_1_2": ("DoorLeaf_1_2", [("door_leaf_1_2", 0, 0)]),
    "vault_door_leaf_2_1": ("DoorLeaf_2_1", [("door_leaf_2_1", 0, 0)]),
    "vault_door_leaf_2_2": ("DoorLeaf_2_2", [("door_leaf_2_2", 0, 0)]),
    "vault_door_leaf_armored": ("DoorLeaf_Armored", [("door_leaf_armored", 0, 0)]),
    "vault_door_lifting": ("DoorLifting", [("door_lifting", 0, 0)]),
    "vault_button": ("Button", [("button", 0, 0)]),
}
# Walls with solid rock behind them, as underground.solid_with_wall in the demo. Where the rock is, seen from above, as (x0, y0, x1, y1), and its
# open sides, as (side, from, to). Windows and doorways have none: they need a room on both sides
BEHIND = [(-0.5, -0.5, X0, 0.5)], [("-x", -0.5, 0.5), ("-y", -0.5, X0), ("+y", -0.5, X0)]
ROCK = {n: BEHIND for n in ("wall_standard", "wall_short", "wall_short_left", "wall_double", "wall_grid_left", "wall_grid_right", "wall_junction_box", "wall_technical_panel", "wall_ventilation")}
ROCK["wall_angle_external"] = [(-0.5, -0.5, X0, X0), (X0, -0.5, X1, X0), (-0.5, X0, X0, X1)], [("-x", -0.5, X0), ("-x", X0, X1), ("-y", -0.5, X0), ("-y", X0, X1), ("+x", -0.5, X0), ("+y", -0.5, X0)]
ROCK["wall_angle_internal"] = [(-0.5, -0.5, X0, X0)], [("-x", -0.5, X0), ("-y", -0.5, X0)]
for _name, (_source, _chunks) in list(ASSETS.items()):
    if _chunks[0][0] in ROCK: ASSETS[_name + "_rock"] = ("underground.solid_with_wall", [(_chunks[0][0] + "_rock", *_chunks[0][1:]), *_chunks[1:]])

# How the leaves open: which doorway, the cell of it they stand on, and the way they go, in meters
MOTION = {
    "vault_door_leaf_1_1": ("vault_wall_door_sluice", 0, [0, -0.72, 0]), "vault_door_leaf_1_2": ("vault_wall_door_sluice", 0, [0, -0.72, 0]),
    "vault_door_leaf_2_1": ("vault_wall_door_sluice", 1, [0, 0.72, 0]), "vault_door_leaf_2_2": ("vault_wall_door_sluice", 1, [0, 0.72, 0]),
    "vault_door_leaf_armored": ("vault_wall_door_sluice", 0, [0, -1.42, 0]), "vault_door_lifting": ("vault_wall_door_sluice", 0, [0, 0, 1.85]),
}


# What people and shots run into: plain boxes, (x0, y0, z0, x1, y1, z1) in the cell. Reliefs up to 6 cm are left out, as are the round corners
# of openings. "glass" is apart, so that the game can let it be shot out.
def across(boxes): return [(a, -e, c, d, -b, f) for a, b, c, d, e, f in boxes]
def over(boxes): return [(X0 + X1 - d, b, c, X0 + X1 - a, e, f) for a, b, c, d, e, f in boxes]


WHOLE, POST = [(X0, -0.5, 0, X1, 0.5, H)], [(X0, X0, 0, X1, X1, H)]
SHORT = [(X0, -0.5, 0, X1, X0, H)]
WINDOW = [(X0, -0.5, 0, X1, 0.2, H), (X0, 0.2, 0, X1, 0.5, SILL), (X0, 0.2, HEAD, X1, 0.5, H)]
DOORWAY = [(X0, -0.5, 0, X1, JAMB_Y, H), (X0, JAMB_Y, DOOR, X1, 0.5, H)]
LEAF = [(0.440, JAMB_Y - 0.02, 0, 0.480, 0.5, DOOR + 0.02)]
COLLISION = {
    **{n: WHOLE for n in ("wall_standard", "wall_double", "wall_grid_left", "wall_grid_right", "wall_junction_box", "wall_technical_panel", "wall_ventilation")},
    "floor": [(-0.5, -0.5, -0.1, 0.5, 0.5, 0)], "wall_short": SHORT, "wall_short_left": across(SHORT), "wall_angle_external": POST,
    "wall_angle_internal": [(X0, -0.5, 0, X1, 0.5, H), (-0.5, X0, 0, X0, X1, H)],
    "column_front": [(-0.5, -0.25, 0, -0.08, 0.25, 0.22), (-0.5, -0.25, 0.22, -0.24, 0.25, 0.5), (-0.5, -0.25, 0.5, -0.33, 0.25, 1.66), (-0.5, -0.34, 1.66, -0.13, 0.34, H)],
    "window_left": WINDOW, "window_right": across(WINDOW), "window_middle": [(X0, -0.5, 0, X1, 0.5, SILL), (X0, -0.5, HEAD, X1, 0.5, H)],
    "sluice_left": DOORWAY, "sluice_right": across(DOORWAY), "lifting_left": DOORWAY, "lifting_right": across(DOORWAY),
    "door_leaf_1_1": LEAF, "door_leaf_1_2": over(LEAF), "door_leaf_2_1": across(LEAF), "door_leaf_2_2": over(across(LEAF)),
    "door_leaf_armored": [(0.37, JAMB_Y - 0.02, 0, 0.43, 1 - JAMB_Y + 0.02, DOOR + 0.02)], "door_lifting": [(0.354, JAMB_Y - 0.02, 0, 0.446, 1 - JAMB_Y + 0.02, DOOR + 0.02)],
    "button": [(-0.03, -0.03, 0, 0.03, 0.03, 0.88), (-0.055, -0.1, 0.88, 0.085, 0.1, 1.16)],
}
FULL = [(-0.5, -0.5, 0, 0.5, 0.5, H)]
COLLISION.update({n + "_rock": FULL for n in ROCK})
COLLISION["wall_short_rock"] = [(-0.5, -0.5, 0, X0, 0.5, H), *SHORT]; COLLISION["wall_short_left_rock"] = [(-0.5, -0.5, 0, X0, 0.5, H), *across(SHORT)]
GLASS = {"window_left": [(0.39, 0.2, SILL, 0.41, 0.5, HEAD)], "window_right": [(0.39, -0.5, SILL, 0.41, -0.2, HEAD)], "window_middle": [(0.39, -0.5, SILL, 0.41, 0.5, HEAD)]}


# ---------------------------------------------------------------- surfaces

def lin(r, g, b): return tuple((c / 255 / 12.92 if c / 255 <= 0.04045 else ((c / 255 + 0.055) / 1.055) ** 2.4) for c in (r, g, b)) + (1,)


def surface(name, base, light, dark, metal, rough, wear, dirt, torus=False, chip=None, kind=None):
    """Painted or bare metal with blotches, runs, grime in the corners and worn edges. The noise repeats every meter along the wall
    (and across it on the floor), by going round a circle in four dimensions, so any tile fits against any other."""
    mat = bpy.data.materials.new("src_" + name); N = Nodes(mat)
    geo = N.new("ShaderNodeNewGeometry"); sep = N.new("ShaderNodeSeparateXYZ"); N.put(sep.inputs[0], geo.outputs["Position"]); x, y, z = sep.outputs
    R = 1 / math.tau
    ring = lambda v: (N.math("MULTIPLY", N.math("COSINE", N.math("MULTIPLY", v, math.tau)), R), N.math("MULTIPLY", N.math("SINE", N.math("MULTIPLY", v, math.tau)), R))
    cy, sy = ring(y)
    def at(zs=1.0):
        c = N.new("ShaderNodeCombineXYZ")
        if torus: cx, sx = ring(x); N.put(c.inputs[0], cx); N.put(c.inputs[1], sx)
        else: N.put(c.inputs[0], x); N.put(c.inputs[1], N.math("MULTIPLY", z, zs))
        N.put(c.inputs[2], cy)
        return c.outputs[0], sy
    p = at(); down = at(0.07)

    blotch = N.ramp(N.noise(p, 6.5, 7, 0.62), 0.25, 0.75)
    flake = N.ramp(N.noise(p, 15, 9, 0.70, 3.1), 0.50, 0.66)
    fine = N.noise(p, 90, 4, 0.7, 5.0)
    col = N.mix(blotch, dark, base)
    col = N.mix(N.math("MULTIPLY", flake, 0.26 if torus else 0.46), col, light)
    if not torus:                                          # brushed up and down, as if by years of cleaning
        col = N.mix(N.math("MULTIPLY", N.ramp(N.noise(None, 26, 6, 0.65, 2.3, stretch=down), 0.42, 0.70), 0.32), col, light)
        col = N.mix(N.math("MULTIPLY", N.ramp(N.noise(None, 9, 5, 0.6, 5.1, stretch=down), 0.50, 0.72), 0.45), col, dark)
    col = N.mix(N.math("MULTIPLY", N.ramp(fine, 0.35, 0.7), 0.22), col, light)

    ao = N.new("ShaderNodeAmbientOcclusion", samples=12); ao.inputs["Distance"].default_value = 0.07
    wide = N.new("ShaderNodeAmbientOcclusion", samples=12); wide.inputs["Distance"].default_value = 0.22
    hole = N.math("SUBTRACT", 1, N.ramp(ao.outputs["AO"], 0.35, 0.98))
    grime = N.math("MULTIPLY", hole, N.ramp(N.noise(p, 11, 6, 0.6, 9.0), 0.2, 0.6, 0.55, 1.0))
    # Runs down the wall, more of them in some places than others
    if not torus:
        runs = N.math("MULTIPLY", N.ramp(N.noise(None, 15, 5, 0.6, 1.3, stretch=down), 0.52, 0.74), N.ramp(N.noise(p, 2.4, 3, 0.5, 7.0), 0.42, 0.66))
        foot = N.math("MULTIPLY", N.ramp(z, 0.0, 0.34, 1.0, 0.0), N.ramp(N.noise(p, 6, 6, 0.65, 4.0), 0.25, 0.7, 0.25, 1.0))
        soil = N.math("MAXIMUM", N.math("MULTIPLY", runs, 0.75), N.math("MULTIPLY", foot, 0.70))
    else:
        soil = N.math("MULTIPLY", N.ramp(N.noise(p, 4.5, 8, 0.66, 2.0), 0.48, 0.72), 0.55)
    soil = N.math("MULTIPLY", N.math("MAXIMUM", soil, grime), dirt, clamp=True)
    col = N.mix(soil, col, lin(58, 49, 39))

    # Worn edges: where the rounded normal parts from the true one, on the outside of corners
    bev = N.new("ShaderNodeBevel", samples=8); bev.inputs["Radius"].default_value = 0.012
    dot = N.new("ShaderNodeVectorMath", operation="DOT_PRODUCT"); N.put(dot.inputs[0], bev.outputs[0]); N.put(dot.inputs[1], geo.outputs["Normal"])
    edge = N.math("MULTIPLY", N.ramp(dot.outputs["Value"], 0.985, 0.86), N.ramp(ao.outputs["AO"], 0.55, 0.85))
    edge = N.math("MULTIPLY", N.math("MULTIPLY", edge, N.ramp(N.noise(p, 16, 7, 0.7, 6.0), 0.30, 0.54)), wear, clamp=True)
    if kind == "hazard":                                   # stripes before wear: eight to the meter
        s = N.math("FRACT", N.math("MULTIPLY", N.math("ADD", y, z), 8.0))
        stripe = N.math("MULTIPLY", N.ramp(s, 0.0, 0.03), N.ramp(s, 0.53, 0.50))
        col = N.mix(stripe, lin(38, 36, 33), col)
    col = N.mix(edge, col, chip or light)
    # The painted shadows that give the classic tiles their depth
    shade = N.math("MULTIPLY", N.ramp(ao.outputs["AO"], 0.0, 1.0, 0.34, 1.0), N.ramp(wide.outputs["AO"], 0.0, 1.0, 0.72, 1.0))
    grey = N.new("ShaderNodeCombineColor"); [N.put(s, shade) for s in grey.inputs]
    col = N.mix(1.0, col, grey.outputs[0], "MULTIPLY")

    metallic = N.math("MULTIPLY", N.math("MAXIMUM", N.math("MULTIPLY", edge, 1.0 if chip else 0.0), metal), N.math("SUBTRACT", 1, N.math("MULTIPLY", soil, 0.85)), clamp=True)
    r = N.math("ADD", rough, N.math("ADD", N.math("MULTIPLY", soil, 0.25), N.math("MULTIPLY", N.math("SUBTRACT", N.noise(p, 22, 6, 0.6, 8.0), 0.5), 0.30)))
    r = N.math("SUBTRACT", r, N.math("MULTIPLY", edge, 0.18), clamp=True)

    bsdf = N.new("ShaderNodeBsdfPrincipled"); bump = N.new("ShaderNodeBump")
    height = N.math("ADD", N.math("MULTIPLY", N.noise(p, 60, 5, 0.65, 2.0), 0.6), N.math("MULTIPLY", flake, -0.25))
    bump.inputs["Strength"].default_value = 0.35; bump.inputs["Distance"].default_value = 0.004; N.put(bump.inputs["Height"], height); N.put(bsdf.inputs["Normal"], bump.outputs[0])
    return finish(N, mat, bsdf, col, r, metallic, 1.0)


def finish(N, mat, bsdf, col, rough, metal, alpha):
    out, em = N.new("ShaderNodeOutputMaterial"), N.new("ShaderNodeEmission")
    mat["n"] = 1
    return {"mat": mat, "N": N, "out": out.inputs[0], "bsdf": bsdf.outputs[0], "em": em, "albedo": col, "roughness": rough, "metallic": metal, "alpha": alpha}


def flat(name, col, rough, metal, alpha):
    mat = bpy.data.materials.new("src_" + name); N = Nodes(mat); return finish(N, mat, N.new("ShaderNodeBsdfPrincipled"), col, rough, metal, alpha)


def surfaces():
    bare = lin(150, 150, 142)
    return {
        "paint": surface("paint", lin(131, 152, 142), lin(160, 178, 166), lin(104, 125, 117), 0.0, 0.62, 0.9, 0.85, chip=lin(176, 188, 177)),
        "floor": surface("floor", lin(86, 104, 101), lin(108, 124, 118), lin(66, 82, 81), 0.0, 0.70, 0.7, 0.95, torus=True, chip=lin(124, 134, 126)),
        "steel": surface("steel", lin(118, 122, 118), lin(146, 149, 143), lin(88, 92, 90), 0.75, 0.46, 0.9, 0.9, chip=lin(186, 188, 180)),
        "dark": surface("dark", lin(70, 74, 74), lin(90, 93, 91), lin(50, 54, 55), 0.55, 0.55, 0.9, 0.7, chip=bare),
        "joint": flat("joint", lin(26, 28, 27), 0.9, 0.0, 1.0),
        "hazard": surface("hazard", lin(186, 146, 48), lin(204, 168, 74), lin(150, 114, 38), 0.0, 0.58, 1.0, 0.9, chip=lin(120, 118, 110), kind="hazard"),
        "red": surface("red", lin(158, 34, 26), lin(186, 58, 44), lin(118, 22, 18), 0.0, 0.32, 0.3, 0.4),
        "glass": flat("glass", lin(62, 92, 128), 0.08, 0.0, 0.42),
        "door": surface("door", lin(112, 118, 118), lin(138, 143, 140), lin(86, 92, 93), 0.35, 0.54, 0.9, 0.95, chip=lin(172, 174, 167)),
    }


# ---------------------------------------------------------------- building, unwrapping, baking

def make_pieces(pieces):
    global HI
    out = []
    for name, fn, group in pieces:
        P = Piece(name, group)
        for HI in (True, False): P.count = 0; fn(P)
        HI = False
        out.append(P)
    return out


def bake_meshes(pieces, mats):
    """All the detailed parts as one mesh, and one low mesh with every face that has a place of its own on the maps."""
    bm = bmesh.new(); order = list(MATS)
    for k, P in enumerate(pieces):
        P.at = (P.group * 7, k * 4, 0)             # whole meters, so the noise still lines up
        for me, mat in P.hi:
            n = len(bm.verts); f = len(bm.faces); bm.from_mesh(me)
            bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
            bmesh.ops.translate(bm, verts=bm.verts[n:], vec=P.at)
            for face in bm.faces[f:]: face.material_index = order.index(mat); face.smooth = True
    me = bpy.data.meshes.new("detailed"); bm.to_mesh(me); bm.free()
    for m in order: me.materials.append(mats[m]["mat"])
    me.set_sharp_from_angle(angle=math.radians(50))
    hi = link(bpy.data.objects.new("detailed", me))
    m = hi.modifiers.new("flat", "WEIGHTED_NORMAL"); m.keep_sharp, m.weight = True, 100          # big faces stay flat up to their rounded edges

    seen, charts = {}, {}
    verts, faces, uvs = [], [], []
    for k, P in enumerate(pieces):
        base = len(verts); verts += [tuple(a + b for a, b in zip(v, P.at)) for v in P.verts]
        for i, (idx, chart, local, glass, density) in enumerate(P.faces):
            part = (k, idx_part(P, idx, chart))
            if seen.setdefault(chart, part) != part: continue
            c = charts.setdefault(chart, len(charts))
            faces.append([base + v for v in idx])
            d = density * (0.35 if chart.endswith(" end") else 0.6 if chart == "plain back" else 1.0)
            uvs.append((k, i, [((u * d) + (c % 40) * 12, (v * d) + (c // 40) * 12) for u, v in local]))
    me = bpy.data.meshes.new("target"); me.from_pydata(verts, [], faces); uv = me.uv_layers.new(name="UVMap")
    for poly, (_, _, co) in zip(me.polygons, uvs):
        for l, c in zip(poly.loop_indices, co): uv.data[l].uv = c
    target = link(bpy.data.objects.new("target", me))
    only(target); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="CARDINAL", scale=True, margin_method="FRACTION", margin=0.0016, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    me = target.data; uv = me.uv_layers[0]
    fit = {}                                       # chart -> how its own coordinates lie on the maps
    for poly, (k, i, _) in zip(me.polygons, uvs):
        _, chart, local, _, _ = pieces[k].faces[i]
        fit.setdefault(chart, []).extend((u, v, *uv.data[l].uv) for l, (u, v) in zip(poly.loop_indices, local))
    worst = 0
    for c, rows in fit.items():
        a = np.array(rows); m, *_ = np.linalg.lstsq(np.c_[a[:, :2], np.ones(len(a))], a[:, 2:], rcond=None)
        off = np.abs(np.c_[a[:, :2], np.ones(len(a))] @ m - a[:, 2:]).max(); worst = max(worst, off); fit[c] = m
        if off > 1e-3: say("chart torn apart:", c, off, a.round(3).tolist())
    assert worst < 1e-3, worst
    check_charts(pieces, me, uv, uvs, fit)
    scale = max(np.linalg.norm(m[0]) for m in fit.values()) * SIZE
    used = sum(poly_area([uv.data[l].uv for l in p.loop_indices]) for p in me.polygons)
    say("%d charts, %.0f pixels a meter, %.0f%% of the map used, detailed mesh %d faces" % (len(fit), scale, used * 100, len(hi.data.polygons)))
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(40))
    return hi, target, fit


def check_charts(pieces, me, uv, uvs, fit):
    """No two charts may lie on one spot, and nothing may use a part of the maps that wasn't baked for it."""
    owner, box, names = np.full((SIZE, SIZE), -1), {}, list(fit)
    number = {c: n for n, c in enumerate(names)}
    me.calc_loop_triangles(); bad = {}
    for t in me.loop_triangles:
        k, i, _ = uvs[t.polygon_index]; n = number[pieces[k].faces[i][1]]
        a, b, c = q = np.array([uv.data[l].uv for l in t.loops]) * SIZE - 0.5
        lo, hi = np.floor(q.min(0)).astype(int), np.ceil(q.max(0)).astype(int)
        assert lo.min() >= -1 and hi.max() <= SIZE, ("off the map", names[n])
        old = box.get(n, (lo, hi)); box[n] = (np.minimum(lo, old[0]), np.maximum(hi, old[1]))
        d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-9: continue
        x, y = np.meshgrid(np.arange(max(lo[0], 0), min(hi[0], SIZE - 1) + 1), np.arange(max(lo[1], 0), min(hi[1], SIZE - 1) + 1))
        u, v = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / d, ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / d
        m = (u > 1e-3) & (v > 1e-3) & (1 - u - v > 1e-3); was = owner[y[m], x[m]]
        for o in np.unique(was[(was >= 0) & (was != n)]): bad[names[o], names[n]] = int((was == o).sum())
        owner[y[m], x[m]] = n
    assert not bad, ("charts overlap", bad)
    for P in pieces:
        for _, chart, local, _, _ in P.faces:
            q = np.c_[np.array(local), np.ones(len(local))] @ fit[chart] * SIZE; lo, hi = box[number[chart]]
            assert (q >= lo - 1).all() and (q <= hi + 2).all(), ("outside its chart", P.name, chart)


def idx_part(P, idx, chart):
    """Which part of a piece a face came from, so that the second user of a chart isn't baked over the first."""
    if not hasattr(P, "roots"):
        P.roots = list(range(len(P.verts)))
        def root(a):
            while P.roots[a] != a: a = P.roots[a]
            return a
        P.root = root
        for f in P.faces:
            for v in f[0][1:]: P.roots[root(v)] = root(f[0][0])
    if "/" in chart: return P.root(idx[0]), False              # nobody else uses it
    # Front and back of one part may share a chart as well, so tell them apart by the way they face
    v = [np.array(P.verts[i]) for i in idx]; n = sum((np.cross(v[i], v[(i + 1) % len(v)]) for i in range(len(v))), np.zeros(3))
    return P.root(idx[0]), bool(n[0] < -1e-9)


def poly_area(p): return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, list(p[1:]) + [p[0]]))) / 2


def bake(hi, target, mats):
    s = bpy.context.scene; s.render.engine = "CYCLES"
    try:
        pref = bpy.context.preferences.addons["cycles"].preferences; pref.compute_device_type = "OPTIX"; pref.get_devices()
        for d in pref.devices: d.use = d.type != "CPU"
        s.cycles.device = "GPU"
    except Exception as e: say("no GPU:", e)
    s.cycles.samples, s.cycles.use_denoising = SAMPLES, False
    b = s.render.bake; b.use_selected_to_active, b.cage_extrusion, b.max_ray_distance = True, 0.022, 0.075
    b.margin, b.margin_type = max(2, BAKE // 512), "EXTEND"
    m = bpy.data.materials.new("bake"); N = Nodes(m); tex = N.new("ShaderNodeTexImage"); target.data.materials.append(m); N.t.nodes.active = tex
    only(target, hi); out = {}
    for name in ("normal", "albedo", "roughness", "metallic", "alpha"):
        im = bpy.data.images.new(name, BAKE, BAKE, float_buffer=True, alpha=False); im.colorspace_settings.name = "Non-Color"; tex.image = im
        for d in mats.values():
            t = d["N"].t
            if name == "normal": t.links.new(d["bsdf"], d["out"]); continue
            v, em = d[name], d["em"]
            for l in list(em.inputs[0].links): t.links.remove(l)
            if isinstance(v, bpy.types.NodeSocket): t.links.new(v, em.inputs[0])
            else: em.inputs[0].default_value = v if isinstance(v, tuple) else (v, v, v, 1)
            t.links.new(em.outputs[0], d["out"])
        bpy.ops.object.bake(type="NORMAL" if name == "normal" else "EMIT")
        a = np.empty(BAKE * BAKE * 4, np.float32); im.pixels.foreach_get(a)
        out[name] = a.reshape(BAKE, BAKE, 4)[::-1, :, :3].copy(); bpy.data.images.remove(im); say("baked", name)
    return out


def reduce(a):
    k = BAKE // SIZE
    return a.reshape(SIZE, k, SIZE, k, -1).mean((1, 3))


def save_maps(maps, out=OUT, prefix="vault"):
    """Writes the maps next to the assets. Blender's own Python has no Pillow, so the pictures go through Blender."""
    srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-8) ** (1 / 2.4) - 0.055)
    n = reduce(maps["normal"]) * 2 - 1; empty = (np.abs(n).sum(-1) > 2.9)     # never reached by the bake
    n[empty] = (0, 0, 1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    data = {"albedo": np.dstack([srgb(np.clip(reduce(maps["albedo"]), 0, 1)), reduce(maps["alpha"])[..., :1]]), "normal": n * 0.5 + 0.5,
            "roughness": reduce(maps["roughness"]), "metallic": reduce(maps["metallic"])}
    data["albedo"][..., 3][data["albedo"][..., 3] < 0.05] = 1
    return write_maps(out, prefix, data)


def game_mesh(P, fit, materials):
    bm = bmesh.new(); layer = bm.loops.layers.uv.new("UVMap"); vs = [bm.verts.new(v) for v in P.verts]
    for idx, chart, local, glass, _ in P.faces:
        f = bm.faces.new([vs[i] for i in idx]); f.material_index = int(glass); f.smooth = True
        for l, (u, v) in zip(f.loops, local): l[layer].uv = tuple(np.array([u, v, 1.0]) @ fit[chart])
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.join_triangles(bm, faces=[f for f in bm.faces if len(f.verts) == 3], cmp_uvs=False, cmp_materials=True, angle_face_threshold=0.01, angle_shape_threshold=math.radians(60))
    return done(bm, P.name, materials)


def with_rock(me, name, look, materials):
    """A wall with rock from its back to the far side of the cell, without the faces where they touch."""
    tops, sides = ROCK[name]; bm = bmesh.new(); bm.from_mesh(me)
    inside = lambda f, c: f.normal[c] < -0.9 and all(abs(v.co[c] - X0) < 1e-5 for v in f.verts)
    corner = name.startswith("wall_angle")
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if inside(f, 0) or (corner and inside(f, 1))], context="FACES")
    caves.add_rock(bm, tops, sides, look, 1)
    return done(bm, name + "_rock", materials)


def mirrored(me, name, matrix, more=(), drop=None):
    """A mirror image that uses the same part of the maps. more: other meshes to add as they are."""
    from mathutils import Matrix
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.transform(bm, matrix=Matrix(matrix), verts=bm.verts); bmesh.ops.reverse_faces(bm, faces=bm.faces)
    for o in more: bm.from_mesh(o)
    if drop: bmesh.ops.delete(bm, geom=[f for f in bm.faces if drop(f)], context="FACES")
    return done(bm, name, list(me.materials))


def make_set(out, prefix, pieces, mats):
    """Builds and bakes the pieces of a set: its two materials, and its meshes by name."""
    bpy.context.scene.unit_settings.system = "METRIC"; os.makedirs(out, exist_ok=True)
    pieces = make_pieces(pieces); say("built", len(pieces), "meshes")
    hi, target, fit = bake_meshes(pieces, mats)
    images = save_maps(bake(hi, target, mats), out, prefix)
    for o in (hi, target): bpy.data.objects.remove(o)
    game = [game_material(prefix, images, False), game_material(prefix + "_glass", images, True)]
    return game, {P.name: game_mesh(P, fit, game) for P in pieces}


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    game, meshes = make_set(OUT, "vault", PIECES, surfaces())
    turn_y, turn_x = [(1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)], [(-1, 0, 0, X0 + X1), (0, 1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)]
    meshes["sluice_right"] = mirrored(meshes["sluice_left"], "sluice_right", turn_y)
    meshes["lifting_right"] = mirrored(meshes["lifting_left"], "lifting_right", turn_y)
    meshes["door_leaf_1_2"] = mirrored(meshes["door_leaf_1_1"], "door_leaf_1_2", turn_x)
    meshes["door_leaf_2_2"] = mirrored(meshes["door_leaf_2_1"], "door_leaf_2_2", turn_x)
    # Two short walls and the post between them, without the faces where they touch
    touch = lambda f: (abs(f.normal.y) > 0.9 and all(abs(v.co.y - X0) < 1e-5 and v.co.x > X0 - 1e-5 for v in f.verts)) or (abs(f.normal.x) > 0.9 and all(abs(v.co.x - X0) < 1e-5 and v.co.y > X0 - 1e-5 for v in f.verts))
    meshes["wall_angle_internal"] = mirrored(meshes["wall_short"], "wall_angle_internal", [(0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)],
                                             (meshes["wall_short"], meshes["wall_angle_external"]), touch)
    rock = game_material("caves", load_maps(caves.OUT, "caves"))
    for look, name in enumerate(ROCK): meshes[name + "_rock"] = with_rock(meshes[name], name, look, [game[0], rock])
    shelf = assemble("vault", ASSETS, meshes, COLLISION, GLASS); export(OUT, shelf)
    manifest(OUT, "vault", {"vault": {"alpha": "opaque"}, "vault_glass": {"alpha": "blend"}, "caves": {"set": "../caves/caves.json"}}, ASSETS, COLLISION, GLASS, MOTION)
    finish_blend(BLEND)


if __name__ == "__main__": main()
