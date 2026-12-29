"""Builds the low walls: a wooden post-and-rail fence 1 m high, after the "fen" walls of the classic games.

    blender -b --factory-startup --python-exit-code 1 -P tools/build_low_walls.py

Writes assets/low_walls/ and assets/source/low_walls.blend (not in git). Both are overwritten. LOW_OUT and LOW_BLEND build elsewhere.
Units are meters, z up. A fence stands on one cell, in the 0.2 m along its +x side, like the outer walls of buildings: what it surrounds is beyond that side,
and its rails are on the other one, outside. The origin is in the middle of the cell, on the ground. Tiles 1 m long have rails from end to end, which are the same at both ends of all of them, so any two fit.
At corners and beside gates stands a thick post of its own, 0.2 m wide, with a braced piece next to it: 1 m long, or 0.8 m where both share a cell. Few vertices: a rail is an open strip
of three faces, without the underside that nobody sees, and its edges are smooth, so that corners are shared. What else there is to see is painted, by formulas.
"""
import math, os, sys
import bpy
import numpy as np

sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ground_faces import noise, rgb, smooth
from ground_floors import grain
from tiles import ROOT, SIZE, assemble, export, finish_blend, game_material, manifest, say, write_maps

SET = "low_walls"; OUT, BLEND = os.environ.get("LOW_OUT", os.path.join(ROOT, "assets", SET)), os.environ.get("LOW_BLEND", os.path.join(ROOT, "assets", "source", SET + ".blend"))
TALL, POST, MID = 1.0, 0.13, 0.38                          # of a post: height, thickness, and how far its middle is from the middle of the cell, before outward()
THICK, WIDE, LEVELS = 0.035, 0.09, (0.33, 0.66)            # of a rail, and the heights of their middles
OUTER = MID + POST / 2 + 0.025                             # the outer face of the rails
PPM, PAD, FINE = 900, 8, 2                                 # pixels to a meter, the rim around each part of the maps, and how much finer they are worked out
BIG, CHAMFER = 0.2, 0.03                                   # the thick post, and how much of its edges is cut off: rails still meet a flat side
BIG_SIDES = [BIG - 2 * CHAMFER, CHAMFER * 2 ** 0.5] * 4
POLE = [(-0.049, -0.049), (-0.049, 0.021), (-0.021, 0.049), (0.021, 0.049), (0.049, 0.021), (0.049, -0.049)]   # a brace, cut through
POLE_AT = [0, *np.cumsum([math.dist(a, b) for a, b in zip(POLE, POLE[1:])])]
HOLD, FOOT = 0.70, 0.37                                    # how high it holds the post, and how far its foot is from the middle of the cell
ROUND = WIDE * 2 + THICK                                   # a rail unrolled: back, top, front
# How bright the maps are for the fence to look like the classic one in the game, from 9 AM to 3 PM
LIGHT = np.array((1.55, 1.55, 1.55))

RAILS, POSTS, POLES = 8, 2, 2                              # different ones. Rails 6 and 7 have no nails, the others in the middle
ROW_R, ROW_P, ROW_B = (round(v * PPM) + 2 * PAD for v in (ROUND, 4 * POST, POLE_AT[-1]))


def rail_at(k): return PAD + k % 2 * (PPM + 2 * PAD), PAD + k // 2 * ROW_R      # the top left corner on the maps, in pixels
def post_at(k): return PAD + k % 2 * (PPM + 2 * PAD), PAD + 4 * ROW_R + k // 2 * ROW_P
def pole_at(k): return PAD + PPM + 2 * PAD, PAD + 4 * ROW_R + ROW_P + k * ROW_B
def end_at(k): return 2 * (PPM + 2 * PAD) + PAD, PAD + k * 150                  # four tops of posts, four ends of rails, and the top of the thick post


BIG_AT = (PAD, PAD + 4 * ROW_R + ROW_P)


def uv(corner, along, across): return (corner[0] + along * PPM) / SIZE, 1 - (corner[1] + across * PPM) / SIZE


# ---------------------------------------------------------------- what is on the maps

class Strip:
    """Wood with its grain from left to right, 1 m long and going round every meter. own: 1 where it is as it likes, 0 where it is as in all others."""

    def __init__(self, wide, seed, own=None):
        self.n = PPM * FINE; self.seed = seed; i, j = np.arange(-PAD * FINE, (PPM + PAD) * FINE), np.arange(-PAD * FINE, (round(wide * PPM) + PAD) * FINE)
        self.i, self.j = i % self.n, j % self.n; self.s, self.t = np.meshgrid((i + 0.5) / self.n, (j + 0.5) / self.n); self.own = np.ones_like(self.s) if own is None else own(self.s)
        self.h, self.rough, self.metal, self.shade = np.zeros_like(self.s), np.full_like(self.s, 0.86), np.zeros_like(self.s), np.ones_like(self.s); self.col = np.zeros((*self.s.shape, 3))

    def pick(self, a, turned):
        """From a picture that goes round: another part of it for each strip, and one part that all have in common."""
        def part(di, dj): x, y = (self.i + di) % self.n, (self.j + dj) % self.n; return a[np.ix_(x, y)].T if turned else a[np.ix_(y, x)]
        o = self.own; return (part(0, 0) * (1 - o) + part(self.seed * 397, self.seed * 613 + 211) * o) / np.sqrt((1 - o) ** 2 + o ** 2)

    def grain(self, k, *a): return self.pick(grain(self.n, 200 + k, *a), True)
    def noise(self, k, *a): return self.pick(noise(self.n, 200 + k, *a), False)
    def paint(self, c, m): self.col += (np.asarray(c, float) / 255 - self.col) * np.clip(m, 0, 1)[..., None]

    def wood(self, base, dark, pale):
        """base: a color, or one for each point."""
        wide, mid, thin, patch = self.grain(1, 12, 55, 3), self.grain(2, 50, 150, 3, 0.4), self.grain(3, 140, 380, 6, 0.1), self.grain(4, 1, 16, 5, 0.4)
        self.col[:] = np.asarray(base, float) / 255 if np.ndim(base) == 1 else base; self.col *= (1 + 0.12 * wide + 0.09 * mid + 0.06 * thin)[..., None]
        self.paint(dark, smooth(0.4, 2.2, patch) * 0.55); self.paint(pale, smooth(0.5, 2.2, -patch) * smooth(-1, 1, mid) * 0.55); self.paint((92, 62, 44), smooth(0.8, 2.3, self.noise(5, 3, 14, 0.8)) * 0.35)
        split = (1 - smooth(0.02, 0.13, np.abs(wide + 0.12 * thin))) * smooth(0.1, 1.1, self.grain(6, 2, 24, 4, 0.5)) * smooth(9, 24, np.abs(np.gradient(wide, axis=0)) * self.n / 6.28); self.paint((22, 16, 13), split * 0.85)
        self.h += 0.0009 * wide + 0.0007 * mid + 0.0003 * thin - 0.0032 * split; self.rough += 0.05 * np.clip(mid, -1, 1); self.split, self.mid = split, mid

    def knot(self, s, t, r):
        d = np.hypot((self.s - s) / (1.7 * r), (self.t - t) / r) * (1 + 0.05 * self.mid); m = 1 - smooth(0.9, 1.4, d); self.paint((38, 25, 18), m * (0.55 + 0.25 * np.cos(d * 11))); self.h -= 0.0012 * m * smooth(0, 0.7, d)

    def nail(self, s, t):
        d = np.hypot(self.s - s, self.t - t); self.paint((66, 34, 22), np.exp(-(d / 0.011) ** 2) * 0.6); m = 1 - smooth(0.0040, 0.0056, d); self.paint((44, 40, 38), m); self.h += 0.0012 * m; self.metal = np.maximum(self.metal, m * 0.6)

    def maps(self):
        gy, gx = np.gradient(self.h, 1 / self.n); normal = np.dstack([-gx, gy, np.ones_like(gx)])
        def down(a): return a.reshape(a.shape[0] // FINE, FINE, a.shape[1] // FINE, FINE, -1).mean((1, 3))
        normal = down(normal / np.linalg.norm(normal, axis=2, keepdims=True)); normal /= np.linalg.norm(normal, axis=2, keepdims=True)
        return {"albedo": np.clip(down(self.col * self.shade[..., None]) * LIGHT, 0, 1), "normal": normal * 0.5 + 0.5, "roughness": np.clip(down(self.rough), 0, 1), "metallic": down(self.metal)}


def rail(k):
    f = Strip(ROUND, k + 1, lambda s: smooth(0.02, 0.22, s % 1) * smooth(0.02, 0.22, 1 - s % 1)); r = np.random.default_rng((k, 31)); t, o = f.t, f.own[..., None]
    tone = np.array([(98, 76, 63), (92, 73, 62), (104, 80, 65), (90, 68, 56), (100, 79, 67), (95, 72, 58), (98, 76, 63), (92, 71, 59), (99, 77, 63), (93, 72, 60)][k]) / 255; usual = np.array((96, 75, 62)) / 255
    f.wood(usual * (1 - o) + tone * o, (54, 40, 33), (134, 110, 94)); f.knot(r.uniform(0.25, 0.42), WIDE + THICK + r.uniform(0.02, 0.07), r.uniform(0.006, 0.010)); f.knot(r.uniform(0.6, 0.75), r.uniform(0.02, 0.07), r.uniform(0.006, 0.010))
    edge = np.minimum(np.abs(t - WIDE), np.abs(t - WIDE - THICK)); f.paint((146, 122, 106), np.exp(-(edge / 0.0045) ** 2) * smooth(-0.9, 0.9, f.noise(8, 5, 40, 0.6)) * 0.55)                      # worn along the edges
    low = np.minimum(t, ROUND - t); f.shade = 0.62 + 0.38 * smooth(-0.004, 0.050, low); top = (t > WIDE) & (t < WIDE + THICK); f.paint((122, 101, 88), top * smooth(-1.2, 1.2, f.noise(9, 3, 20, 0.8)) * 0.35)
    for a in (-0.017, 0.017) if k < 6 else (): f.nail(0.5 + a, WIDE + THICK + 0.030 + (0.028 if a > 0 else 0))
    return f.maps()


def post(k, thick=False):
    """From the ground on the left to the top on the right; its sides one under the other: +x, +y, -x, -y. thick: that for corners, with its edges cut off."""
    around = sum(BIG_SIDES) if thick else 4 * POST; f = Strip(around, k + 21); r = np.random.default_rng((k, 57)); s, t = f.s, f.t; big = f.noise(11, 2, 9, 0.8)
    z = np.clip(s + 0.035 * big, 0, 1); base = np.dstack([np.interp(z, (0, 0.05, 0.18, 0.33, 0.50, 0.72, 0.92, 1), c) for c in zip((104, 80, 67), (92, 61, 48), (92, 56, 42), (98, 63, 46), (112, 80, 60), (102, 82, 68), (112, 97, 87), (118, 105, 96))]) / 255
    f.wood(base, (44, 31, 26), (128, 110, 97)); q = (t % POST) / POST
    for _ in range(3): f.knot(r.uniform(0.15, 0.85), around / 4 * (r.integers(4) + r.uniform(0.25, 0.75)), r.uniform(0.008, 0.013))
    if not thick: f.paint((138, 118, 105), np.exp(-(np.minimum(q, 1 - q) * POST / 0.006) ** 2) * smooth(-0.6, 1.0, f.noise(12, 5, 40, 0.6)) * smooth(0.15, 0.5, s) * 0.5)
    f.paint((98, 80, 66), smooth(0.075, 0.0, s + 0.02 * f.noise(13, 8, 50, 0.6)) * 0.6); f.shade = 0.80 + 0.20 * smooth(0, 0.10, s)                                                         # dust from the ground
    if thick: return f.maps()
    behind = np.where(t % (2 * POST) < POST, sum(np.exp(-((s - v + 0.012) / 0.058) ** 2) for v in LEVELS), 0); f.shade = f.shade * (1 - 0.45 * np.clip(behind, 0, 1)); return f.maps()


def pole(k):
    """A brace, from the ground on the left to the post on the right."""
    f = Strip(POLE_AT[-1], k + 41); r = np.random.default_rng((k, 73)); s, t = f.s, f.t; z = np.clip(s + 0.04 * f.noise(14, 2, 9, 0.8), 0, 1); wide = POLE_AT[-1]
    f.wood(np.dstack([np.interp(z, (0, 0.08, 0.3, 0.6, 1), c) for c in zip((102, 78, 65), (94, 62, 48), (100, 70, 54), (106, 83, 69), (102, 80, 67))]) / 255, (48, 35, 29), (134, 112, 97))
    for _ in range(3): f.knot(r.uniform(0.15, 0.85), r.uniform(0.02, wide - 0.02), r.uniform(0.007, 0.012))
    f.nail(0.955, wide / 2 - 0.01); f.nail(0.93, wide / 2 + 0.012); low = np.minimum(t, wide - t); f.shade = (0.66 + 0.34 * smooth(-0.004, 0.045, low)) * (0.8 + 0.2 * smooth(0, 0.08, s)); return f.maps()


def cut(k):
    """The top of a post (0 to 3, and 8 for the thick one) or the end of a rail (4 to 7): rings, and cracks across them."""
    top = k < 4 or k == 8; w = BIG if k == 8 else POST if top else WIDE; n = round(w * PPM) + 2 * PAD; y, x = (np.mgrid[0:n * FINE, 0:n * FINE] + 0.5) / FINE / PPM - PAD / PPM; r = np.random.default_rng((k, 91)); cx, cy = r.uniform(0.3, 0.7, 2) * w
    m = noise(PPM * FINE, 230 + k, 4, 40, 1.0)[:n * FINE, :n * FINE]; fine = noise(PPM * FINE, 240 + k, 60, 165, 0.2)[:n * FINE, :n * FINE]; d, a = np.hypot(x - cx, y - cy) + 0.004 * m, np.arctan2(y - cy, x - cx); ring = np.cos(d * 6.283 / 0.0085)
    col = np.broadcast_to(rgb((118, 104, 94) if top else (104, 80, 64)), (*x.shape, 3)) * (1 + 0.10 * ring + 0.09 * m + 0.05 * fine)[..., None]; crack = np.zeros_like(x)
    for q in r.uniform(-math.pi, math.pi, 4): off = np.abs((a - q + math.pi) % math.tau - math.pi) * np.maximum(d, 0.002); crack = np.maximum(crack, (1 - smooth(0.0008, 0.0026, off)) * smooth(r.uniform(0.0, 0.02), 0.03, d))
    col += (rgb((24, 18, 15)) - col) * (crack * 0.85)[..., None]; h = 0.0005 * ring - 0.003 * crack + 0.0004 * m; gy, gx = np.gradient(h, 1 / PPM / FINE); nr = np.dstack([-gx, gy, np.ones_like(gx)]); nr /= np.linalg.norm(nr, axis=2, keepdims=True)
    def down(a): return a.reshape(n, FINE, n, FINE, -1).mean((1, 3))
    return {"albedo": np.clip(down(col) * LIGHT, 0, 1), "normal": down(nr) * 0.5 + 0.5, "roughness": np.full((n, n, 1), 0.92), "metallic": np.zeros((n, n, 1))}


# ---------------------------------------------------------------- shapes

class Shape:
    def __init__(self): self.points, self.faces, self.uvs = [], [], []

    def grid(self, rows, uvs):
        """A sheet of points, row by row, whose neighbors share their corners."""
        n, w = len(self.points), len(rows[0]); self.points += [p for r in rows for p in r]; uvs = [p for r in uvs for p in r]
        for a in range(len(rows) - 1):
            for b in range(w - 1): f = [a * w + b, a * w + b + 1, (a + 1) * w + b + 1, (a + 1) * w + b]; self.faces.append([n + i for i in f]); self.uvs.append([uvs[i] for i in f])

    def quad(self, points, uvs): n = len(self.points); self.points += points; self.faces.append([n, n + 1, n + 2, n + 3]); self.uvs.append(uvs)

    def post(self, k, y=0.0, x=MID, lean=(0.0, 0.0), top=(0, 0, 0, 0), spin=0):
        """top: how much lower each corner of it is; spin: 2 to show its other sides."""
        c, h = post_at(k), POST / 2; ring = [(1, -1), (1, 1), (-1, 1), (-1, -1)]; rows, uvs = [], []
        for z, r in ((-0.03, h), (TALL - 0.028, h), (TALL, h - 0.022)):
            row = [(x + a * r + lean[0] * z, y + b * r + lean[1] * z, z - (top[i] if z > 0.5 else 0)) for i, (a, b) in enumerate(ring)]; rows.append(row); uvs.append([uv(c, max(z, 0) if z < TALL else TALL - 0.001, i * POST) for i in range(5)])
        n = len(self.points); self.points += [p for r in rows for p in r]; e = end_at(k)
        for a in range(2):
            for b in range(4): d = (b + 1) % 4; self.faces.append([n + a * 4 + b, n + a * 4 + d, n + a * 4 + 4 + d, n + a * 4 + 4 + b]); f = (b + spin) % 4; self.uvs.append([uvs[a][f], uvs[a][f + 1], uvs[a + 1][f + 1], uvs[a + 1][f]])
        self.quad(list(rows[2]), [uv(e, 0.022 + (b + 1) / 2 * (POST - 0.044), 0.022 + (a + 1) / 2 * (POST - 0.044)) for a, b in ring])

    def rail(self, k, level, y0, y1, bend=(0.0, 0.0), ends="", place=lambda p: p, sag=0.0, torn=0.0, whole=False, plain=False):
        """Along y on the outside of a post. bend: how far x and z are off at the post in the middle; sag: of the end that ends; torn: how far that end is splintered; whole: with the underside; plain: there is no post in the middle."""
        c = rail_at(k); stops = [y0, *([0.0] if y0 < -0.1 and y1 > 0.1 and not plain else []), y1]; z = LEVELS[level]; rows, uvs = [], []
        for y in stops:
            dx, dz = bend if y == 0 else (0, 0); free = (y == y0 and "a" in ends) or (y == y1 and "b" in ends); dz -= sag if free else 0; w = WIDE / 2; way = -1 if y == y0 else 1
            t = [0.1, 1.0, 0.75, 0] if torn and free else [0] * 4
            rows.append([place((x + dx, y + way * torn * q, z + dz + s)) for (x, s), q in zip(((OUTER - THICK, -w), (OUTER - THICK, w), (OUTER, w), (OUTER, -w)), t)]); s = min(max(y + 0.5, 0), 1)
            uvs.append([uv(c, min(max(s + way * torn * q, 0), 1), v) for v, q in zip((0, WIDE, WIDE + THICK, ROUND), t)])
        self.grid(rows, uvs); e = end_at(4 + k % 4)
        if whole: self.quad([rows[0][3], rows[0][0], rows[-1][0], rows[-1][3]], [uv(c, u, v) for u, v in ((0.2, WIDE), (0.2, WIDE + THICK), (0.8, WIDE + THICK), (0.8, WIDE))])
        for end, row in (("a", rows[0]), ("b", rows[-1])):
            if end in ends: q = [uv(e, 0, WIDE), uv(e, 0, 0), uv(e, THICK, 0), uv(e, THICK, WIDE)]; self.quad(list(row) if end == "b" else list(row)[::-1], q if end == "b" else q[::-1])

    def brace(self, k, d, reach):
        """A pole from the ground up to the side of a thick post at y = d * reach, cut off flat there."""
        up = np.array((d * (reach + FOOT), HOLD)); up /= np.linalg.norm(up); n = np.array((-up[1], up[0])) * d; low, high = [], []
        for x, b in POLE: p = np.array((-d * FOOT, 0)) + n * b; a, e = p + up * (-0.03 - p[1]) / up[1], p + up * (d * reach - p[0]) / up[0]; low.append((MID + x, *a)); high.append((MID + x, *e))
        rows = [(low, 0.0), (high, 1.0)][::d]; self.grid([r for r, _ in rows], [[uv(pole_at(k), s, v) for v in POLE_AT] for _, s in rows])

    def mesh(self, name, material):
        me = bpy.data.meshes.new(name); me.from_pydata(self.points, [], self.faces); layer = me.uv_layers.new(name="UVMap")
        for p, us in zip(me.polygons, self.uvs):
            for i, u in zip(p.loop_indices, us): layer.data[i].uv = u
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.materials.append(material); me.validate(); me.update(); return me


def fence(k, rails, lean, top, bend, spin=0):
    s = Shape(); s.post(k, 0, lean=lean, top=top, spin=spin); [s.rail(r, i, -0.5, 0.5, b) for i, (r, b) in enumerate(zip(rails, bend))]; return s


def broken():
    """The upper rail has snapped beside the post. What came off lies before it."""
    s = Shape(); s.post(1, 0, lean=(0.016, 0.018), top=(0.03, 0.012, 0, 0.01), spin=2); s.rail(5, 0, -0.5, 0.5, (0.003, -0.012)); s.rail(2, 1, -0.5, -0.30, ends="b", sag=0.022, torn=0.11); s.rail(2, 1, -0.04, 0.5, ends="a", torn=0.08)
    a = 0.5; c, d = math.cos(a), math.sin(a)
    def lies(p): x, y, z = p[0] - OUTER + THICK / 2, p[1], p[2] - LEVELS[1]; return 0.74 + z * c - y * d, 0.02 + z * d + y * c, 0.020 - x
    s.rail(4, 1, -0.24, 0.09, ends="ab", torn=0.09, place=lies, whole=True); return s


def braced(left, reach):
    """Beside a thick post, which stands `reach` from the middle of the cell: no post of its own, but a brace that holds up the thick one. left: as seen from outside."""
    s = Shape(); d = -1 if left else 1; k = 0 if left else 1; y0, y1 = sorted((-d * 0.5, d * reach))
    for i in (0, 1): s.rail(6 + (i + k) % 2, i, y0, y1, plain=True)
    s.brace(k, d, reach); return s


def thick():
    """The post for corners and beside gates. It fills the corner of its cell, 0.2 m each way, so rails and braces of its neighbors end flat against it, whichever way they come."""
    s = Shape(); h, q = BIG / 2, BIG / 2 - CHAMFER; ring = [(h, -q), (h, q), (q, h), (-q, h), (-h, q), (-h, -q), (-q, -h), (q, -h)]; at = np.cumsum([0] + BIG_SIDES); rows, uvs = [], []
    for z, r in ((-0.03, 1), (TALL - 0.014, 1), (TALL, 0.88)): rows.append([(0.4 + x * r, 0.4 + y * r, z) for x, y in ring]); uvs.append([uv(BIG_AT, min(max(z, 0), TALL - 0.001), v) for v in at])
    s.points = [p for r in rows for p in r]
    for a in range(2):
        for b in range(8): d = (b + 1) % 8; s.faces.append([a * 8 + b, a * 8 + d, a * 8 + 8 + d, a * 8 + 8 + b]); s.uvs.append([uvs[a][b], uvs[a][b + 1], uvs[a + 1][b + 1], uvs[a + 1][b]])
    s.points += rows[2]; cap = [uv(end_at(8), h + y * 0.88, h + x * 0.88) for x, y in ring]
    for f in ((0, 1, 2, 3), (0, 3, 4, 7), (4, 5, 6, 7)): s.faces.append([24 + i for i in f]); s.uvs.append([cap[i] for i in f])   # quads, as tangents need them
    return s


def outward(s):
    """What is above is built with its rails toward +x. Half a turn on the spot puts them on the other side, away from what the fence surrounds."""
    s.points = [(0.8 - x, -y, z) for x, y, z in s.points]; return s


ALONG = [[0.3, -0.5, 0, 0.5, 0.5, TALL]]
# Name: its shape, collision boxes, and the classic walls it stands for
TILES = {
    "fence_1": (lambda: outward(fence(0, (0, 1), (0.010, -0.006), (0, 0.008, 0.012, 0), ((0, 0.006), (0.002, -0.008)))), ALONG, ["fen3000", "fen3001"]),
    "fence_2": (lambda: outward(fence(1, (2, 3), (-0.014, 0.012), (0.014, 0, 0, 0.010), ((0.002, -0.010), (0, 0.007)))), ALONG, ["fen2000", "fen2001", "fen5000", "fen5001"]),
    "fence_3": (lambda: outward(fence(0, (4, 5), (0.004, 0.018), (0, 0, 0.016, 0.008), ((0, 0.010), (0.003, 0.003)), 2)), ALONG, ["fen7000", "fen7001", "fen9009"]),
    "fence_broken": (lambda: outward(broken()), ALONG, []),
    "fence_brace_left": (lambda: outward(braced(True, 0.5)), ALONG, []),
    "fence_brace_right": (lambda: outward(braced(False, 0.5)), ALONG, []),
    "fence_short_left": (lambda: outward(braced(True, 0.3)), [[0.3, -0.5, 0, 0.5, 0.3, TALL]], ["fen9010", "fen9011", "fen9012", "fen9013"]),
    "fence_short_right": (lambda: outward(braced(False, 0.3)), [[0.3, -0.3, 0, 0.5, 0.5, TALL]], ["fen9000", "fen9001", "fen9006", "fen9007", "fen9008"]),
    "fence_post": (thick, [[0.3, 0.3, 0, 0.5, 0.5, TALL]], ["fen1000", "fen4000", "fen6000", "fen8000"] + ["fen90%02d" % n for n in (2, 3, 4, 5, 14, 15, 16, 17, 18, 19)])}


def main():
    maps = {"albedo": np.zeros((SIZE, SIZE, 3), np.float32), "normal": np.full((SIZE, SIZE, 3), (0.5, 0.5, 1), np.float32), "roughness": np.ones((SIZE, SIZE, 1), np.float32), "metallic": np.zeros((SIZE, SIZE, 1), np.float32)}
    for at, paint, count in ((rail_at, rail, RAILS), (post_at, post, POSTS), (end_at, cut, 9), (pole_at, pole, POLES), (lambda k: BIG_AT, lambda k: post(5, True), 1)):
        for k in range(count):
            x, y = (v - PAD for v in at(k))
            for kind, a in paint(k).items(): h, w = a.shape[:2]; assert x + w <= SIZE and y + h <= SIZE, (paint, k); maps[kind][y:y + h, x:x + w] = a
        say("painted", count)
    material = game_material(SET, write_maps(OUT, SET, maps)); names = {SET + "_" + n: t for n, t in TILES.items()}
    meshes = {n: make().mesh(n, material) for n, (make, _, _) in names.items()}; hit = {n: boxes for n, (_, boxes, _) in names.items()}
    assets = {n: (", ".join(fen), [(n, 0, 0)]) for n, (_, _, fen) in names.items()}
    for old in os.listdir(OUT):
        if old.endswith(".glb"): os.remove(os.path.join(OUT, old))
    shelf = assemble(SET, assets, meshes, hit, {}); export(OUT, shelf); manifest(OUT, SET, [SET], assets, hit, extra={n: {"fen": fen} for n, (_, _, fen) in names.items()}); finish_blend(BLEND)


if __name__ == "__main__": main()
