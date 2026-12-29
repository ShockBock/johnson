"""Builds the police station walls: damp concrete above, a rail, and grimy green tiles below, the same on both sides. After "police_station" in johnson_prompt_demo.blend.

    blender -b --factory-startup --python-exit-code 1 -P tools/build_police_station.py

Writes assets/police_station/ and assets/source/police_station.blend (not in git). Both are overwritten. POLICE_OUT and POLICE_BLEND build elsewhere.
Needs the maps of assets/caves (build_caves.py). Units are meters, z up. A wall stands on one cell, in the 0.2 m along its +x side, with the origin in the middle of the cell, on the ground.

Any two pieces fit. The wall tiles are 10 cm wide, so that pieces of 0.2, 0.8 and 1 m all end on a joint, and what is wrong with a tile stays inside it. All else
(concrete, stains, grime) is the same at both ends of every piece, and as it likes in between.
"""
import math, os, sys
import bpy, bmesh
import numpy as np

sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_caves as caves
from ground_faces import noise, smooth
from ground_floors import grain
from tiles import ROOT, SIZE, assemble, done, export, finish_blend, game_material, load_maps, manifest, say, write_maps

SET = "police_station"; OUT, BLEND = os.environ.get("POLICE_OUT", os.path.join(ROOT, "assets", SET)), os.environ.get("POLICE_BLEND", os.path.join(ROOT, "assets", "source", SET + ".blend"))
FULL, TALL = 1.9, 2.0                                      # a storey is 2 m with its floor; underground, walls are as high as the rock
TILED, RAIL = 0.8, 0.9                                     # the tiles end, and the concrete begins
SILL, HEAD, REVEAL = 1.0, 1.8, 0.2                         # of windows, as in engine/walls.js. Doorways are as high
X0, X1 = 0.3, 0.5
PPM, PAD, FINE = 470, 8, 2                                 # pixels to a meter, the rim around each part of the maps, and how much finer they are worked out
IN = 0.003                                                 # how far the ends of walls are set back, from the joint and from both sides: where they touch those, the game shows a pale line
PROFILE = [(0.0, 0.80), (0.03, 0.812), (0.03, 0.888), (0.0, 0.90)]     # the rail cut through: how far out, how high
UNROLLED = [0, *np.cumsum([math.dist(a, b) for a, b in zip(PROFILE, PROFILE[1:])])]
LIGHT = 1.3                                                # how much brighter the maps are than the paint below, for the light in the game

# ---------------------------------------------------------------- where everything is on the maps

SPOTS = {}                                                 # name: (x, y, width, height): the top left corner in pixels, and the size in meters
def row(y, x, names, h):
    for n, w in names: SPOTS[n] = (x + PAD, y + PAD, w, h); x += round(w * PPM) + 2 * PAD; assert x <= SIZE, n
    assert y + round(h * PPM) + 2 * PAD <= SIZE, names; return y + round(h * PPM) + 2 * PAD


FACES = [("1", 1.0), ("2", 1.0), ("3", 1.0), ("4", 1.0)], [("window", 1.0), ("short_a", 0.8), ("short_b", 0.8), ("post_a", 0.2), ("post_b", 0.2), ("post_c", 0.2), ("post_d", 0.2)]
_y = 0
for _names in FACES: _y = row(_y, 0, [("upper_" + n, w) for n, w in _names], TALL - RAIL)
for _names in FACES: _y = row(_y, 0, [("lower_" + n, w) for n, w in _names], TILED)
_y = row(_y, 0, [("top_a", 1.0), ("top_b", 1.0), ("top_short", 0.8), ("top_post", 0.2), ("steel", 0.8)], 0.2)
row(_y, 0, [("rail_a", 1.0), ("rail_b", 1.0), ("rail_c", 1.0), ("rail_short", 0.8), ("rail_post", 0.2)], UNROLLED[-1])
_x, _y = 1710, round((TALL - RAIL) * PPM) + 2 * PAD
for _k, _n in enumerate(("sill", "head")): row(_y + _k * 120, _x, [(_n, 0.6)], 0.2)
row(2 * _y + round(TILED * PPM) + 2 * PAD, _x, [("jamb_a", 0.2), ("jamb_b", 0.2)], HEAD - SILL)


def uv(spot, s, up): x, y, w, h = SPOTS[spot]; return (x + s * PPM) / SIZE, 1 - (y + (h - up) * PPM) / SIZE


# ---------------------------------------------------------------- what is on them

def hexed(c): return np.asarray(c, float) / 255


class Patch:
    """A piece of wall from the front. s: from the left, up: from its lower side. Whatever is picked is the same at both ends of all patches, also of shorter ones."""

    def __init__(self, spot):
        _, _, self.w, self.h_ = SPOTS[spot]; self.seed = sorted(SPOTS).index(spot) + 1; n = self.n = PPM * FINE
        self.i, self.j = np.arange(-PAD * FINE, (round(self.w * PPM) + PAD) * FINE), np.arange(-PAD * FINE, (round(self.h_ * PPM) + PAD) * FINE)
        self.s, down = np.meshgrid((self.i + 0.5) / n, (self.j + 0.5) / n); self.up = self.h_ - down; near = np.minimum(self.s, self.w - self.s)
        self.own = smooth(0.02, 0.2, near) if self.w > 0.5 else np.zeros_like(near); z = np.zeros_like(near)
        self.h, self.rough, self.metal, self.shade, self.col = z.copy(), z + 0.9, z.copy(), z + 1, np.zeros((*z.shape, 3)); self.r = np.random.default_rng((self.seed, 19))

    def pick(self, a):
        n = self.n; part = lambda di, dj: a[np.ix_((self.j + dj) % n, (self.i + di) % n)]; o = self.own; both = part(0, 0)
        if self.w % 1: t = smooth(0.15, 0.85, self.s / self.w); both = (both * (1 - t) + part(-round(self.w * n), 0) * t) / np.sqrt((1 - t) ** 2 + t ** 2)
        return (both * (1 - o) + part(self.seed * 397, self.seed * 211) * o) / np.sqrt((1 - o) ** 2 + o ** 2)

    def noise(self, k, *a): return self.pick(noise(self.n, 300 + k, *a))
    def runs(self, k, *a): return self.pick(grain(self.n, 300 + k, *a))        # streaks from top to bottom
    def paint(self, c, m, rough=None):
        m = np.clip(m, 0, 1); self.col += (hexed(c) - self.col) * m[..., None]
        if rough is not None: self.rough += (rough - self.rough) * m

    def maps(self):
        gy, gx = np.gradient(self.h, 1 / self.n); normal = np.dstack([-gx, gy, np.ones_like(gx)])
        def down(a): return a.reshape(a.shape[0] // FINE, FINE, a.shape[1] // FINE, FINE, -1).mean((1, 3))
        normal = down(normal / np.linalg.norm(normal, axis=2, keepdims=True)); normal /= np.linalg.norm(normal, axis=2, keepdims=True)
        return {"albedo": np.clip(down(self.col * self.shade[..., None]) * LIGHT, 0, 1), "normal": normal * 0.5 + 0.5, "roughness": np.clip(down(self.rough), 0.05, 1), "metallic": down(self.metal)}


WHERE = (-0.052, 0.036)                                    # runs of water beside every joint, from it: the same for all pieces


def streaks(f, top, many, long, k):
    """Water that ran down from a ledge: a few runs of all widths and lengths, soft at the sides, with clean wall between them. top: how far each point is below the ledge.
    Gives how wet each point is, and where dirt was left along the sides of the wide ones."""
    r = np.random.default_rng((f.seed, k)); same = np.random.default_rng((77, k)); runs = []; wet, rim = np.zeros_like(f.s), np.zeros_like(f.s)
    for at in WHERE: w, l, m = same.uniform(0.006, 0.013), same.uniform(0.4, 0.9) * long, same.uniform(0.16, 0.30); runs += [(at, w, l, m), (f.w + at, w, l, m)]
    if f.w > 0.5:
        for c in r.uniform(0.16, f.w - 0.16, many): runs.append((c, 0.007 * 9 ** r.uniform(), long * r.uniform(0.25, 1.0), r.uniform(0.40, 1.0) ** 1.3))
    sway, torn, thin = f.noise(51, 2, 7, 1.4), f.noise(52, 12, 70, 0.7), f.runs(53, 30, 150, 3, 0.3)
    for c, w, l, m in runs:
        d = np.abs(f.s - c + 0.004 * sway * np.clip(top / 0.3, 0, 1)) / (w * (1 - 0.45 * np.clip(top / l, 0, 1))); down = np.clip(1.08 - top / l + 0.07 * torn, 0, 1) ** 1.2
        body = 1 - smooth(0.35, 1.25, d + 0.10 * torn + 0.10 * thin); wet = np.maximum(wet, body * down * m); rim = np.maximum(rim, np.exp(-((d - 0.95) / 0.22) ** 2) * down * m * (w > 0.018))
    return wet, rim


def flat(f, color, grain=1.0):
    """The ground of all surfaces, as in the classic art: one muted color with a fine grain, a little warmer here and cooler there."""
    fine, warm, wash = f.noise(3, 34, 120, 0.15), f.noise(54, 30, 100, 0.2), f.noise(1, 2, 7, 1.2); smear = f.runs(55, 6, 60, 5, 0.6)
    f.col[:] = hexed(color) * (1 + grain * (0.050 * fine + 0.030 * smear + 0.030 * wash))[..., None] * (1 + grain * 0.022 * warm[..., None] * np.array((1, 0.1, -1))); f.h += 0.00016 * fine + 0.00012 * smear
    return fine, wash


def concrete(f, damp=None, cracks=1.0, base=(112, 111, 104)):
    """damp: how far each point is below the top, where the water comes in; None for concrete without stains."""
    fine, wash = flat(f, base); line = np.abs(f.noise(6, 2, 9, 2.0)); split = (1 - smooth(0.004, 0.022, line)) * smooth(1.3, 1.7, f.noise(7, 2, 5, 0.7)) * f.own * cracks * 0.6
    f.h -= 0.002 * split; f.paint((44, 42, 38), split * 0.7)
    if damp is None: return
    f.paint((52, 52, 45), (1 - smooth(-0.05, 0.42, damp + 0.05 * wash + 0.02 * f.runs(57, 5, 40, 1, 0.5))) * 0.85, 0.55)                                              # damp all along the top
    wet, rim = streaks(f, damp, 7, 1.05, 61); f.paint((48, 47, 40), wet * 0.88, 0.45); f.paint((38, 37, 31), rim * 0.50)
    f.paint((138, 135, 124), smooth(0.35, 0.9, wet) * smooth(0.2, 1.4, f.runs(56, 20, 70, 2, 0.4)) * smooth(0.12, 0.4, damp) * 0.30)   # washed clean within the widest
    f.paint((62, 58, 49), smooth(0.20, 0.0, damp.max() - PAD / PPM - damp + 0.02 * wash) * 0.50)                                 # dust and splashes above the rail


def spall(f, s, up, r, bar=False):
    """The face of the concrete has come off in one large flake, or down to a rusty rod."""
    x, y = f.s - s + 0.10 * r * f.noise(12, 5, 20, 1.0), f.up - up + 0.10 * r * f.noise(13, 5, 20, 1.0); q = np.random.default_rng((f.seed, 5)); d = np.max([(x * math.cos(a) / 1.35 + y * math.sin(a)) / q.uniform(0.8, 1.15) for a in np.arange(7) * math.tau / 7 + q.uniform(-0.25, 0.25, 7)], axis=0)
    m = 1 - smooth(r - 0.0025, r + 0.0025, d); f.h -= m * (0.007 + 0.0010 * f.noise(14, 14, 90, 0.7)); f.paint((92, 86, 74), m * 0.95, 0.95); f.paint((66, 61, 52), m * smooth(-0.6, 1.4, f.noise(14, 14, 90, 0.7)) * 0.55)
    f.paint((50, 47, 41), m * np.exp(-np.clip(r - d, 0, 1) / 0.008) * (y > 0) * 0.65); f.paint((146, 143, 132), np.exp(-((d - r - 0.002) / 0.0025) ** 2) * (y < 0) * 0.55)                                  # dark under its upper edge, light on the lower
    if not bar: return
    q = (f.up - up - 0.003 * np.sin(f.s * 24)) / 0.007; rod = (np.abs(q) < 1) * m; f.h += rod * 0.009 * np.sqrt(np.clip(1 - q * q, 0, 1)); f.paint((84, 52, 34), rod * 0.95, 0.9)
    f.paint((98, 70, 50), smooth(0.45, 1.2, f.runs(15, 9, 40, 2, 0.5)) * (np.abs(f.s - s) < r) * smooth(up + 0.01, up - 0.02, f.up) * smooth(up - 0.30, up - 0.05, f.up) * 0.55)


WHOLE, CRACKED, SHATTERED, GONE = range(4)
BED = (98, 91, 77)                                         # the mortar the tiles were stuck to
# What has become of the tiles of each patch, by column from the left and row from the floor
BROKEN = {
    "1": ([(3, 5), (7, 1), (8, 6)], [(5, 2)], [(6, 2)]),
    "2": ([(1, 3), (6, 6)], [(2, 4), (4, 6), (5, 3), (7, 0)], [(3, 4), (3, 5), (4, 4), (4, 5), (2, 5), (8, 0)]),
    "3": ([(8, 2), (0, 6)], [(1, 5), (2, 3), (6, 4), (7, 4), (5, 1), (3, 0)], [(6, 5), (2, 0), (1, 0)]),
    "4": ([(1, 6), (9, 3), (2, 2)], [(4, 2), (7, 3), (8, 1), (3, 1), (6, 3)], [(4, 0), (5, 0), (6, 0), (7, 0), (5, 1), (6, 1), (7, 1), (4, 1), (5, 2), (6, 2), (7, 2), (3, 0), (1, 7)]),
    "window": ([(2, 6), (7, 3)], [(6, 7), (1, 1)], [(5, 7), (4, 7)]), "short_a": ([(2, 5)], [(5, 1), (1, 3)], [(6, 1), (5, 0), (6, 0)]), "short_b": ([(5, 6), (1, 1)], [(3, 4)], [(2, 4)]),
    "post_a": ([(0, 2)], [], []), "post_b": ([], [(1, 5)], []), "post_c": ([(1, 1)], [], [(0, 6)]), "post_d": ([], [(0, 0)], [(1, 0)])}


def tiles(f, name):
    side = 0.1; cols, rows = round(f.w / side), round(TILED / side); s, z = np.clip(f.s, 1e-6, f.w - 1e-6), np.clip(f.up, 1e-6, TILED - 1e-6); ci, cj = (s / side).astype(int), (z / side).astype(int); x, y = s - ci * side, z - cj * side
    state = np.zeros((cols + 2, rows + 2), int)
    for kind, at in zip((CRACKED, SHATTERED, GONE), BROKEN[name]):
        for i, j in at: state[i + 1, j + 1] = kind
    what = state[ci + 1, cj + 1]; own = lambda size=None: f.r.uniform(size=(cols, rows) if size is None else (cols, rows, size)); at = lambda a: a[ci, cj]
    mid, fine, broad = f.noise(21, 10, 50, 0.8), f.noise(3, 34, 120, 0.15), f.noise(1, 2, 7, 1.2); warm = f.noise(54, 30, 100, 0.2)[..., None] * np.array((1, 0.1, -1)); wob = 0.0007 * f.noise(24, 14, 70, 0.6)
    # The bed, with the marks of the trowel, and the joints
    ridges = np.cos((z + 0.0010 * mid) * math.tau / 0.0125); f.col[:] = hexed(BED) * (1 + 0.04 * mid + 0.06 * fine + 0.07 * ridges)[..., None]; f.h += -0.009 + 0.0016 * ridges + 0.0007 * mid; f.rough[:] = 0.95
    f.paint((68, 63, 52), smooth(-0.6, 1.8, broad) * 0.6)
    gap = np.minimum.reduce([np.where(state[ci + 1 + a, cj + 1 + b] == GONE, 9.0, d) for a, b, d in ((-1, 0, x), (1, 0, side - x), (0, -1, y), (0, 1, side - y))]); gone = what == GONE
    joint = np.where(gone, gap < 0.0035, True); edge = np.minimum.reduce([x, side - x, y, side - y]) + wob
    f.h = np.where(joint, -0.0022 + 0.0004 * mid, f.h); f.paint((40, 39, 32), joint * 0.92, 0.9)
    # The tiles: from the darker to the lighter green of the demo, each a little askew
    t = np.where(own() < 0.10, -0.35, own()); dark, light = hexed((98, 116, 105)), hexed((118, 138, 125)); col = dark + (light - dark) * at(t)[..., None]; col = col * (1 + 0.025 * broad + 0.018 * fine)[..., None] * (1 + 0.018 * warm)
    tilt = own(2) - 0.5; face = smooth(0.0016, 0.0048, edge) * 0.0016 + smooth(0.0016, 0.0150, edge) * 0.0009 + (at(tilt[..., 0]) * (x - side / 2) + at(tilt[..., 1]) * (y - side / 2)) * 0.13 - 0.0022 + 0.00003 * broad; there = (edge > 0.0020) & ~gone
    # Broken ones: pieces around the spot that was hit, some of them gone
    line, off = np.zeros_like(x), np.zeros(x.shape, bool); raw = np.zeros_like(x)
    for i, j in zip(*np.nonzero((state[1:-1, 1:-1] == CRACKED) | (state[1:-1, 1:-1] == SHATTERED))):
        m = (ci == i) & (cj == j); bad = state[i + 1, j + 1] == SHATTERED; hx, hy = f.r.uniform(0.025, 0.075, 2); n = f.r.integers(6, 9) if bad else f.r.integers(2, 5)
        px, py = x[m] + 4 * wob[m] - hx, y[m] + 3 * wob[m] - hy; a = np.sort(f.r.uniform(0, math.tau, n) * 0.35 + (np.arange(n) + f.r.uniform()) / n * math.tau * 0.65); turn, far = np.arctan2(py, px) % math.tau, np.hypot(px, py)
        a = np.sort(a % math.tau); piece = np.searchsorted(a, turn) % n; away = np.min([np.where(np.abs((turn - b + math.pi) % math.tau - math.pi) < 1.2, far * np.abs(np.sin(turn - b)), far) for b in a], axis=0)
        if bad:
            ring = f.r.uniform(0.018, 0.034, n)[piece] * (1 + 0.15 * np.sin(turn * 7)); outer = far > ring; lost = np.zeros((n, 2), bool); lost[:, 0] = f.r.uniform(size=n) < 0.72; lost[:, 1] = f.r.uniform(size=n) < 0.42; lost[f.r.integers(n)] = True
            away = np.minimum(away, np.abs(far - ring)); drop = lost[piece, outer.astype(int)]; off[m] = drop
            lean = f.r.normal(size=(n, 2, 2))[piece, outer.astype(int)] * 0.05; face[m] += (lean[:, 0] * px + lean[:, 1] * py) - 0.0006
        line[m] = 1 - smooth(0.0004, 0.0015, away); raw[m] = (1 - smooth(0.0012, 0.0034, away)) * bad
    hole = off & there; there = there & ~off
    f.h = np.where(there, face - 0.0016 * line, f.h); f.col = np.where(there[..., None], col, f.col); f.rough = np.where(there, 0.08 + 0.02 * np.clip(broad, -1, 2), f.rough)
    if hole.any(): f.h = np.where(hole, -0.009 + 0.0016 * ridges, f.h); f.col = np.where(hole[..., None], hexed(BED) * (0.84 + 0.04 * mid + 0.07 * ridges)[..., None], f.col); f.rough = np.where(hole, 0.95, f.rough)
    f.paint((176, 166, 146), raw * there * 0.75, 0.85); f.paint((30, 31, 26), line * there * 0.95, 0.9)                          # the clay shows where the glaze chipped
    craze = (1 - smooth(0.02, 0.10, np.abs(f.noise(26, 16, 50, 0.9)))) * (at(own()) < 0.3) * there; f.paint((70, 78, 68), craze * 0.3)
    # Decades of dirt: around every tile, down from the rail, up from the floor
    down = TILED - f.up; ring = np.exp(-np.clip(edge - 0.002, 0, 1) / 0.006); f.paint((56, 57, 47), ring * (0.50 + 0.10 * np.clip(broad, -1, 1)), 0.6)
    f.paint((78, 82, 69), np.clip(0.20 + 0.06 * broad + 0.22 * (at(own()) - 0.5), 0, 0.5), 0.22)                                  # a film of dirt, thicker on some
    wet, rim = streaks(f, down, 4, 0.60, 62); f.paint((62, 62, 50), wet * 0.50, 0.32); f.paint((52, 51, 41), rim * 0.30, 0.5)
    f.paint((60, 58, 47), (1 - smooth(0.0, 0.12, down + 0.015 * broad)) * 0.55, 0.45); f.paint((58, 53, 42), (1 - smooth(0.02, 0.36, f.up - 0.05 * broad - 0.012 * fine)) * 0.72, 0.6)
    f.paint((36, 34, 28), smooth(0.035, 0.0, f.up - 0.005 * mid) * 0.7, 0.85); f.paint((40, 39, 32), smooth(0.014, 0.0, down) * 0.7, 0.8)


def paint(spot):
    f = Patch(spot); kind, _, name = spot.partition("_")
    if kind == "upper":
        concrete(f, f.h_ - f.up); [spall(f, *a) for a in {"2": [(0.64, 0.30, 0.070)], "4": [(0.45, 0.48, 0.105, True)]}.get(name, [])]
        if name == "window":                               # water runs down from the sill
            edge = np.maximum(np.abs(f.s - 0.5) - 0.3, 0); under = SILL - RAIL - f.up; f.paint((66, 64, 55), np.exp(-(edge / 0.03) ** 2) * (under > 0) * 0.45)
            for side in (0.2, 0.8): f.paint((60, 58, 50), np.exp(-((f.s - side) / 0.022) ** 2) * (f.up < SILL - RAIL + 0.03) * 0.5, 0.6)       # and from its corners
    elif kind == "lower": tiles(f, name)
    elif kind == "rail":
        concrete(f, None, 0.0, (118, 116, 107)); a, b = UNROLLED[1], UNROLLED[2]; f.paint((78, 74, 63), smooth(b - 0.004, b + 0.006, f.up) * 0.65, 0.95); f.paint((56, 54, 46), smooth(a + 0.008, a - 0.006, f.up) * 0.7)
        wet, _ = streaks(f, UNROLLED[-1] - f.up, 6, 0.30, 63); f.paint((66, 64, 54), wet * 0.6, 0.6); f.paint((146, 143, 132), np.exp(-((f.up - b) / 0.004) ** 2) * 0.15)      # its upper edge catches the light
    elif kind == "steel":
        m, g = f.noise(40, 8, 50, 0.8), f.noise(41, 50, 180, 0.3); f.col[:] = hexed((70, 80, 70)) * (1 + 0.06 * g)[..., None]; f.rough[:] = 0.55; rust = smooth(-0.5, 0.5, m); f.paint((84, 60, 44), rust * 0.75, 0.92); f.paint((58, 42, 33), smooth(0.6, 1.8, m + 0.3 * g) * 0.6); f.h += 0.0006 * rust * g
    else:
        concrete(f, None, 0.5, (82, 80, 73)); f.paint((60, 58, 50), smooth(-1.0, 2.0, f.noise(1, 2, 7, 1.2)) * 0.6, 0.9)
        if kind == "sill": f.paint((62, 61, 50), 0.45, 0.7)
    return f.maps()


# ---------------------------------------------------------------- shapes

class Shape:
    """Flat faces, each on a place of its own on the maps."""

    def __init__(self): self.points, self.faces, self.uvs = [], [], []
    def quad(self, points, uvs): n = len(self.points); self.points += [tuple(map(float, p)) for p in points]; self.faces.append([n, n + 1, n + 2, n + 3]); self.uvs.append(uvs); return self
    def add(self, other, turn=False):
        for f, u in zip(other.faces, other.uvs): self.quad([(-other.points[i][1], other.points[i][0], other.points[i][2]) if turn else other.points[i] for i in f], u)
        return self

    def mesh(self, name, materials, rock=None):
        me = bpy.data.meshes.new(name); me.from_pydata(self.points, [], self.faces); layer = me.uv_layers.new(name="UVMap")
        for p, us in zip(me.polygons, self.uvs):
            for i, u in zip(p.loop_indices, us): layer.data[i].uv = u
        bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me)
        if rock: caves.add_rock(bm, *rock, 1)
        return done(bm, name, materials, 20)


class Side:
    """One side of a wall. at: its lower left corner as seen from the front, right: the way to its right, out: the way it faces, u: where its left end is on the maps."""

    def __init__(self, shape, at, right, wide): self.g, self.at, self.right, self.out, self.wide = shape, np.array(at, float), np.array(right, float), np.array((right[1], -right[0]), float), wide

    def spot(self, s, z, out=0.0): x, y = self.at + self.right * s + self.out * out; return x, y, z

    def flat(self, spot, z0, s0, s1, a, b):
        """From s0 to s1 and a to b. z0: how high the lower side of its picture is."""
        if b - a > 1e-6: self.g.quad([self.spot(s0, a), self.spot(s1, a), self.spot(s1, b), self.spot(s0, b)], [uv(spot, s, z - z0) for s, z in ((s0, a), (s1, a), (s1, b), (s0, b))])

    def wall(self, upper, lower, top, rail=None, hole=None):
        w = self.wide; self.flat("lower_" + lower, 0, 0, w, 0, TILED); up = "upper_" + upper
        # All have corners at the same heights, those of windows, whether they have one or not: or else light shows through the joints
        for a, b in zip((RAIL, SILL, HEAD), (SILL, HEAD, top)):
            stops = (0, *hole, w) if hole else (0, w); [self.flat(up, RAIL, c, d, a, b) for k, (c, d) in enumerate(zip(stops, stops[1:])) if not (hole and k == 1 and a == SILL)]
        if not rail: return
        for (o0, z0), (o1, z1), t0, t1 in zip(PROFILE, PROFILE[1:], UNROLLED, UNROLLED[1:]):
            self.g.quad([self.spot(0, z0, o0), self.spot(w, z0, o0), self.spot(w, z1, o1), self.spot(0, z1, o1)], [uv(rail, s, t) for s, t in ((0, t0), (w, t0), (w, t1), (0, t1))])
        for s, flip in ((0, 1), (w, -1)):                  # its ends
            p = [self.spot(s + IN * flip, z, o - IN) for o, z in PROFILE][::flip]; self.g.quad(p, [uv(rail, min(max(s, 0.01), w - 0.01) + o * flip * 0.9, 0.034 + (z - 0.8) * 0.7) for o, z in PROFILE][::flip])


def level(g, spot, x0, y0, x1, y1, z, up=True, turned=False):
    """A face that looks up or down. Its picture lies along y."""
    p = [(x1, y0), (x1, y1), (x0, y1), (x0, y0)]; u = [uv(spot, y - y0, x1 - x) for x, y in p]
    if not up: p, u = p[::-1], u[::-1]
    g.quad([(*q, z) for q in p], u)


def wall(front, back, top, y0=-0.5, y1=0.5, rails=("rail_a", "rail_b"), cap="top_a", rock=False, hole=None):
    """front, back: the pictures (above, below) for the sides toward +x and -x."""
    g = Shape(); w = y1 - y0
    for at, right, look, rail in (((X1, y0), (0, 1), front, rails[0]), ((X0, y1), (0, -1), back, rails[1]))[:1 if rock else 2]: Side(g, at, right, w).wall(*look, top, rail, hole)
    for at, right, look in (((X0, y0 + IN), (1, 0), "post_a"), ((X1, y1 - IN), (-1, 0), "post_c")):
        s = Side(g, at, right, 0.2)
        for spot, z0, *q in (("lower_" + look, 0, 0, TILED), ("rail_post", TILED - 0.02, TILED, RAIL), ("upper_" + look, RAIL, RAIL, top - IN)): s.flat(spot, z0, IN, 0.2 - IN, *q)   # the ends: seen where nothing stands beside them
    level(g, cap, X0, y0, X1, y1, top); return g


def short(top, left=False, **more): return wall(("short_a", "short_a"), ("short_b", "short_b"), top, *((-0.3, 0.5) if left else (-0.5, 0.3)), rails=("rail_short", "rail_short"), cap="top_short", **more)


def column(top, sides=("+x", "+y", "-x", "-y")):
    """The post for corners, junctions and beside doorways. Its rail goes all the way round and laps over those of the walls beside it."""
    g = Shape(); lap = 0.004
    for which, at, right, look in (("+x", (X1, X0), (0, 1), "post_a"), ("+y", (X1, X1), (-1, 0), "post_b"), ("-x", (X0, X1), (0, -1), "post_c"), ("-y", (X0, X0), (1, 0), "post_d")):
        if which not in sides: continue
        s = Side(g, at, right, 0.2); s.wall(look, look, top); q = [(o + lap if o else 0, z + (lap if z > 0.85 else -lap) * 0.6) for o, z in PROFILE]
        for (o0, z0), (o1, z1), t0, t1 in zip(q, q[1:], UNROLLED, UNROLLED[1:]): g.quad([s.spot(-o0, z0, o0), s.spot(0.2 + o0, z0, o0), s.spot(0.2 + o1, z1, o1), s.spot(-o1, z1, o1)], [uv("rail_post", k, t) for k, t in ((0, t0), (0.2, t0), (0.2, t1), (0, t1))])
    level(g, "top_post", X0, X0, X1, X1, top); return g


def corner(top, rock=False):
    """Walls on two sides of one cell, with the column between them."""
    return short(top, rock=rock).add(short(top, True, rock=rock), True).add(column(top, ("+x", "+y") if rock else ("+x", "+y", "-x", "-y")))


def window(top):
    a, b = REVEAL, 1 - REVEAL; g = wall(("window", "window"), ("window", "window"), top, rails=("rail_c", "rail_a"), cap="top_b", hole=(a, b)); y0, y1 = a - 0.5, b - 0.5
    level(g, "sill", X0, y0, X1, y1, SILL); level(g, "head", X0, y0, X1, y1, HEAD, False)
    for y, spot, way in ((y0, "jamb_a", 1), (y1, "jamb_b", -1)):
        p = [(X1, SILL), (X0, SILL), (X0, HEAD), (X1, HEAD)][::way]; g.quad([(x, y, z) for x, z in p], [uv(spot, X1 - x, z - SILL) for x, z in p])
    # What is left of it: a rusty steel frame
    m, d, t = (X0 + X1) / 2, 0.018, 0.028; c = [(y0, SILL), (y1, SILL), (y1, HEAD), (y0, HEAD)]; e = [(y0 + t, SILL + t), (y1 - t, SILL + t), (y1 - t, HEAD - t), (y0 + t, HEAD - t)]
    for k in range(4):
        n = (k + 1) % 4; long = math.dist(c[k], c[n]); u = lambda s, v: uv("steel", s, v)
        g.quad([(m + d, *c[k]), (m + d, *c[n]), (m + d, *e[n]), (m + d, *e[k])], [u(0, 0), u(long, 0), u(long - t, t), u(t, t)])
        g.quad([(m - d, *c[n]), (m - d, *c[k]), (m - d, *e[k]), (m - d, *e[n])], [u(0, 0.05), u(long, 0.05), u(long - t, 0.05 + t), u(t, 0.05 + t)])
        g.quad([(m + d, *e[k]), (m + d, *e[n]), (m - d, *e[n]), (m - d, *e[k])], [u(t, 0.1), u(long - t, 0.1), u(long - t, 0.1 + 2 * d), u(t, 0.1 + 2 * d)])
    return g


def lintel(top):
    """Over a doorway 1 m wide, from column to column."""
    g = Shape()
    for at, right, look in (((X1, -0.5), (0, 1), "upper_1"), ((X0, 0.5), (0, -1), "upper_3")): Side(g, at, right, 1.0).flat(look, RAIL, 0, 1, HEAD, top)
    level(g, "top_b", X0, -0.5, X1, 0.5, HEAD, False); level(g, "top_a", X0, -0.5, X1, 0.5, top); return g


BEHIND = [(-0.5, -0.5, X0, 0.5)], [("-x", -0.5, 0.5), ("-y", -0.5, X0), ("+y", -0.5, X0)]
ROUND = [(-0.5, -0.5, X0, X0), (X0, -0.5, X1, X0), (-0.5, X0, X0, X1)], [("-x", -0.5, X0), ("-x", X0, X1), ("-y", -0.5, X0), ("-y", X0, X1), ("+x", -0.5, X0), ("+y", -0.5, X0)]
WITHIN = [(-0.5, -0.5, X0, X0)], [("-x", -0.5, X0), ("-y", -0.5, X0)]
LOOKS = [(("1", "1"), ("2", "3")), (("2", "2"), ("4", "1")), (("3", "3"), ("1", "4")), (("4", "4"), ("3", "2"))]
strip = lambda a, b, c, d: [X0, a, c, X1, b, d]


def pieces():
    """Name: (shape, rock, collision boxes). Without an ending 1.9 m high, _tall 2 m, _rock 2 m with rock behind."""
    out, solid = {}, lambda t: [[-0.5, -0.5, 0, 0.5, 0.5, t]]; post = lambda t: [[X0, X0, 0, X1, X1, t]]
    for end, top in (("", FULL), ("_tall", TALL)):
        a, b = strip(-0.5, X0, 0, top), strip(-X0, 0.5, 0, top)
        for k, (front, back) in enumerate(LOOKS): out[f"wall_{k + 1}{end}"] = wall(front, back, top, rails=(("rail_a", "rail_b"), ("rail_b", "rail_c"), ("rail_c", "rail_a"), ("rail_a", "rail_c"))[k], cap="top_" + "ab"[k % 2]), None, [strip(-0.5, 0.5, 0, top)]
        out["wall_short" + end], out["wall_short_left" + end] = (short(top), None, [a]), (short(top, True), None, [b])
        out["column" + end] = column(top), None, post(top); out["corner" + end] = corner(top), None, [strip(-0.5, 0.5, 0, top), [-0.5, X0, 0, X0, X1, top]]
        out["window" + end] = window(top), None, [strip(-0.5, 0.5, 0, SILL), strip(-0.5, -0.3, SILL, HEAD), strip(0.3, 0.5, SILL, HEAD), strip(-0.5, 0.5, HEAD, top)]
        out["lintel" + end] = lintel(top), None, [strip(-0.5, 0.5, HEAD, top)]
    top = TALL; back = [-0.5, -0.5, 0, X0, 0.5, top]
    for k, (front, _) in enumerate(LOOKS): out[f"wall_{k + 1}_rock"] = wall(front, None, top, rails=(("rail_a", "rail_b", "rail_c", "rail_a")[k], None), cap="top_" + "ab"[k % 2], rock=True), (*BEHIND, k), solid(top)
    out["wall_short_rock"] = short(top, rock=True), (*BEHIND, 0), [back, strip(-0.5, X0, 0, top)]; out["wall_short_left_rock"] = short(top, True, rock=True), (*BEHIND, 1), [back, strip(-X0, 0.5, 0, top)]
    out["column_rock"] = column(top, ("+x", "+y")), (*ROUND, 2), solid(top); out["corner_rock"] = corner(top, True), (*WITHIN, 3), solid(top)
    return {f"{SET}_{n}": v for n, v in out.items()}


def main():
    maps = {"albedo": np.zeros((SIZE, SIZE, 3), np.float32), "normal": np.full((SIZE, SIZE, 3), (0.5, 0.5, 1), np.float32), "roughness": np.ones((SIZE, SIZE, 1), np.float32), "metallic": np.zeros((SIZE, SIZE, 1), np.float32)}
    taken = np.zeros((SIZE, SIZE), bool)
    for spot, (x, y, *_) in SPOTS.items():
        for kind, a in paint(spot).items(): h, w = a.shape[:2]; at = slice(y - PAD, y - PAD + h), slice(x - PAD, x - PAD + w); maps[kind][at] = a
        assert not taken[at].any(), spot; taken[at] = True
    say("painted", len(SPOTS)); images = write_maps(OUT, SET, maps); real = game_material(SET, images); rock = game_material("caves", load_maps(caves.OUT, "caves")); made = pieces()
    for old in os.listdir(OUT):
        if old.endswith(".glb"): os.remove(os.path.join(OUT, old))
    meshes = {n: g.mesh(n, [real, rock], r) for n, (g, r, _) in made.items()}; hit = {n: boxes for n, (*_, boxes) in made.items()}
    assets = {n: ("underground.solid_with_wall" if r else "police_station", [(n, 0, 0)]) for n, (_, r, _) in made.items()}
    shelf = assemble(SET, assets, meshes, hit, {}); export(OUT, shelf); manifest(OUT, SET, {SET: {"alpha": "opaque"}, "caves": {"set": "../caves/caves.json"}}, assets, hit); finish_blend(BLEND)


if __name__ == "__main__": main()
