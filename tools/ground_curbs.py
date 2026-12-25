"""The curb tiles: sidewalk paving, the curbstone along it, and what is left of both where they are broken. What lies where is worked out once, and both the
maps and the meshes follow it. In here x runs east and y south from the north-west corner of the tile, as in ground_faces.py, and heights are in meters
from the ground. A curb has a gutter at the level of the road along its outer side, then a stone 0.2 m wide. Across a curb, d is how far in from the side
of the tile a point is, and along it t runs east or south.
"""
import functools, math
import numpy as np
from ground_faces import *

ROAD_LEVEL, PAN, STONE, THICK = -0.1, 0.08, 0.28, 0.06                                 # d where the gutter ends and the stone ends; how thick paving is
PROFILE = [(PAN, ROAD_LEVEL), (0.084, -0.016), (0.092, -0.005), (0.106, 0.0)]         # the front of the stone: d, height
ROUND, ARC = 0.32, 8                                                                   # outer radius of a corner, and how many pieces it is made of
SLOT = (0.22, 0.78, 0.25, -0.22)                                                       # a drain: from t to t, how far in, how deep
FACE, FACE_RED, FACE_STAINED, BROKEN, DARK, RUSTY = range(6)                           # rows of the strip with everything that stands upright

# Each classic tile: where the paving is gone (corners NW NE SW SE), which side the curb is on (two letters: around a corner; small letters: a corner of the road
# reaches in), and what else there is to it
CURB = {"curb01": ("0000", "SW"), "curb02": ("0000", "S"), "curb03": ("0000", "S", "red"), "curb04": ("0000", "S", "red", "split"), "curb05": ("0000", "S", "shot"), "curb06": ("0000", "S", "rusty"), "curb07": ("0000", "S", "cracked"),
        "curb08": ("0000", "W"), "curb09": ("0000", "W", "drain"), "curb10": ("0000", "SE"), "curb11": ("0000", "E"), "curb12": ("0000", "E", "drain"), "curb13": ("0000", "N"), "curb14": ("0000", "NE"), "curb15": ("0000", "NW"),
        "curb16": ("0000", ""), "curb17": ("0000", "", "canted"), "curb18": ("0000", "", "hole"), "curb19": ("0000", "", "sunk"),
        **{"curb%02d" % k: (c, "") for k, c in zip(range(20, 36), "0001 0010 1000 0100 0101 0101 1010 1010 1100 1100 0011 0011 1011 1110 0111 1101".split())},
        "curb36": ("0101", "S"), "curb37": ("1100", "W", "slab"), "curb38": ("1010", "S"), "curb39": ("0011", "W"), "curb40": ("0011", "E"), "curb41": ("1100", "E"), "curb42": ("0101", "N"), "curb43": ("1010", "N", "slab"),
        "curb44": ("0000", "W", "worn"), "curb45": ("0000", "W", "red"), "curb46": ("0000", "W", "red", "line"), "curb47": ("0000", "N", "red"), "curb48": ("0000", "N", "splash"), "curb49": ("0000", "E", "red"), "curb50": ("0000", "E", "red", "line"),
        "curb51": ("0000", "N", "red", "planks"), "curb52": ("0000", "sw"), "curb53": ("0000", "nw"), "curb54": ("0000", "ne"), "curb55": ("0000", "se")}
OPEN = 0.4                                                                             # how cracked the open ground is: it meets both kinds of desert


def about(name): c = CURB[name][1]; return {"curb": c.upper() + (" inner" if c.islower() else "")} if c else {}


def frame(side):
    """From (t, d) along and across a straight curb to x, y; and back."""
    return {"N": lambda t, d: (t, d), "S": lambda t, d: (t, 1 - d), "W": lambda t, d: (d, t), "E": lambda t, d: (1 - d, t)}[side], \
           {"N": lambda x, y: (x, y), "S": lambda x, y: (x, 1 - y), "W": lambda x, y: (y, x), "E": lambda x, y: (y, 1 - x)}[side]


def turned(side, x, y):
    """The two distances from the sides of the tile that meet in a corner."""
    s = side.upper(); return (x if "W" in s else 1 - x), (y if "N" in s else 1 - y)


def inward(side, x, y):
    if not side: return np.full(np.shape(x), 9.0)
    if len(side) == 1: return frame(side)[1](x, y)[1]
    a, b = turned(side, x, y)
    if side.islower(): return np.maximum(a, b)
    return np.where((a < ROUND) & (b < ROUND), ROUND - np.hypot(ROUND - a, ROUND - b), np.minimum(a, b))


def rim(side, d):
    """The line at d in from the outer side, from one side of the tile to the next."""
    if len(side) == 1: f = frame(side)[0]; return [f(0, d), f(1, d)]
    back = lambda a, b: turned(side, a, b)                 # the same both ways
    if side.islower(): return [back(0, d), back(d, d), back(d, 0)]
    r = ROUND - d; out = [back(d, 1)] + [back(ROUND - r * math.cos(k / ARC * math.pi / 2), ROUND - r * math.sin(k / ARC * math.pi / 2)) for k in range(ARC + 1)] + [back(1, d)]; return out


def border(side):
    """The outer side of a rounded corner tile, point for point with rim()."""
    back = lambda a, b: turned(side, a, b); half = ARC // 2; return [back(0, 1)] + [back(0, ROUND * (1 - k / half)) for k in range(half + 1)] + [back(ROUND * k / half, 0) for k in range(1, half + 1)] + [back(1, 0)]


def inside(poly, x, y):
    x, y = np.asarray(x, float), np.asarray(y, float); hit = np.zeros(x.shape, bool)
    for (ax, ay), (bx, by) in zip(poly, poly[1:] + poly[:1]): hit ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay + 1e-12) + ax)
    return hit


def depth(poly, x, y, skip=()):
    """How far inside a polygon each point is; outside negative. skip: sides that do not count."""
    best = np.full(np.shape(x), 9.0)
    for k, ((ax, ay), (bx, by)) in enumerate(zip(poly, poly[1:] + poly[:1])):
        if k in skip: continue
        ux, uy = bx - ax, by - ay; q = np.clip(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy + 1e-12), 0, 1); best = np.minimum(best, np.hypot(x - ax - q * ux, y - ay - q * uy))
    return np.where(inside(poly, x, y), best, -best)


def quad(cx, cy, w, h, turn, rng=None, uneven=0.0):
    c, s = math.cos(turn), math.sin(turn); out = []
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        a, b = a * w / 2, b * h / 2
        if rng is not None: a, b = a + rng.uniform(-uneven, uneven), b + rng.uniform(-uneven, uneven)
        out.append((cx + a * c - b * s, cy + a * s + b * c))
    return out


def jagged(a, b, rng, wide=0.055, bend=(0, 0), n=10):
    """A broken edge from a to b, bowed out by bend."""
    ux, uy = b[0] - a[0], b[1] - a[1]; l = math.hypot(ux, uy); nx, ny = -uy / l, ux / l; out, last = [a], 0
    at = np.cumsum(rng.uniform(0.35, 1.65, n)); at = at / at[-1]; off = 0.0
    for q in at[:-1]:                                      # wanders, with a notch or a tooth now and then
        off = 0.35 * off + wide * (rng.uniform(-0.8, 0.8) if rng.uniform() < 0.7 else rng.choice((-1.5, 1.5))); fall = min(1, 5 * min(q, 1 - q)); bow = math.sin(math.pi * q)
        out.append((a[0] + ux * q + nx * off * fall + bend[0] * bow, a[1] + uy * q + ny * off * fall + bend[1] * bow))
    return out + [b]


class Layout: pass


@functools.lru_cache(None)
def layout(name):
    """What lies on a tile. slabs: (outline, which of its edges are broken, how it lies: height in the middle, slope east, slope south; None is level). holes: outlines cut out of the level paving."""
    c, side, *more = CURB[name]; L = Layout(); L.c, L.side, L.more = c, side, more; L.seed = 1 + list(CURB).index(name); rng = np.random.default_rng(L.seed + 500)
    L.slabs, L.loose, L.holes, L.rocks, L.stones, L.chunks, L.open = [], [], [], [], [], [], "1" in c; P = [k == "0" for k in c]; NW, NE, SW, SE = (0, 0), (1, 0), (0, 1), (1, 1)
    mid = {"N": (0.5, 0), "S": (0.5, 1), "W": (0, 0.5), "E": (1, 0.5)}
    if L.open and not side:
        around = [(NW, P[0]), (NE, P[1]), (SE, P[3]), (SW, P[2])]; between = "NESW"; walk = []                 # clockwise from the north west
        for k, (at, on) in enumerate(around):
            if on: walk.append(("corner", at))
            if on != around[(k + 1) % 4][1]: walk.append(("cut", mid[between[k]], on))
        first = next(k for k, w in enumerate(walk) if w[0] == "cut" and not w[2]); walk = walk[first:] + walk[:first]      # from where the paving begins to where it ends
        poly = [w[1] for w in walk]; one = sum(P); lone = around[[on for _, on in around].index(one == 1)][0] if one != 2 else None
        bend = (0, 0) if lone is None else tuple((0.5 - v) * 0.36 for v in lone)
        line = jagged(poly[-1], poly[0], rng, 0.045 if one == 1 else 0.06, bend); n = len(poly) - 1; poly = poly + line[1:-1]; L.slabs.append((poly, set(range(n, len(poly))), None)); L.line = line
    elif L.open:
        f, _ = frame(side); at = {"N": (0, 1), "S": (0, 1), "W": (0, 2), "E": (0, 2)}[side]; low = P[at[0]]                 # whether the paving is at the low end of t
        end = 0.63 if low else 0.37; s = 1 if low else -1; L.stones.append((0.0, end) if low else (end, 1.0)); far = 0.0 if low else 1.0
        line = jagged(f(0.5, 1), f(end - 0.15 * s, STONE), rng, 0.05, (0, 0), 8); poly = [f(far, STONE), f(far, 1)] + line; L.slabs.append((poly, set(range(2, len(poly) - 1)), None)); L.line = line
        L.chunks.append((*f(end + 0.17 * s, 0.17), 0.15, (0 if side in "NS" else math.pi / 2) + s * rng.uniform(0.35, 0.6), rng.uniform(-0.12, 0.12), -0.055))
        if "slab" in more: cx, cy = {"curb37": (0.66, 0.33), "curb43": (0.40, 0.66)}[name]; L.loose.append((quad(cx, cy, 0.46, 0.34, {"curb37": -0.22, "curb43": -0.9}[name], rng, 0.03), (0.008, 0.12, 0.10)))
    else:
        if side and side != "": L.stones.append((0.0, 1.0))
        if "canted" in more: L.loose.append(([(0.025, 0.03), (0.972, 0.022), (0.978, 0.972), (0.03, 0.975)], (-0.014, 0.052, 0.046))); L.well = [NW, NE, SE, SW]
        elif "sunk" in more: cut = jagged((0.60, 0), (0, 0.66), rng, 0.035, (0, 0), 7); L.slabs.append((cut + [SW, SE, NE], set(range(len(cut) - 1)), None)); L.loose.append(([(0.02, 0.02), (0.55, 0.02)] + [(x - 0.03, y - 0.03) for x, y in cut[1:-1]] + [(0.02, 0.60)], (-0.045, 0.075, 0.085))); L.well = [(0, 0.66), NW, (0.60, 0)]
        elif "hole" in more: L.holes.append([(0.62 + (0.20 + 0.035 * rng.uniform(-1, 1)) * math.cos(k / 11 * TAU), 0.62 + (0.20 + 0.035 * rng.uniform(-1, 1)) * math.sin(k / 11 * TAU)) for k in range(11)])
        elif "planks" in more:
            L.holes.append([(0.20, 0.36), (0.36, 0.33), (0.52, 0.35), (0.70, 0.33), (0.66, 0.52), (0.60, 0.70), (0.54, 0.93), (0.38, 0.95), (0.18, 0.92), (0.16, 0.66)])
            L.loose += [([(0.22, 0.38), (0.35, 0.36), (0.32, 0.90), (0.20, 0.89)], (-0.020, -0.16, 0.03)), ([(0.38, 0.36), (0.51, 0.38), (0.46, 0.92), (0.345, 0.91)], (-0.012, 0.18, -0.03)), ([(0.55, 0.38), (0.67, 0.36), (0.57, 0.68), (0.51, 0.88), (0.485, 0.88)], (-0.026, -0.10, 0.05))]
    # Rubble, mostly along the broken edge
    want = (rng.integers(6, 10) if L.open else 7 if L.holes and "hole" in more else 0); tries = 0
    while len(L.rocks) < want and tries < 400:
        tries += 1; big = len(L.rocks) < 3; r = rng.uniform(0.038, 0.062) if big else rng.uniform(0.016, 0.032)
        if L.holes: a, q = rng.uniform(0, TAU), rng.uniform(0, 0.12); x, y = 0.62 + q * math.cos(a), 0.62 + q * math.sin(a); r *= 0.9
        else:
            p = L.line[rng.integers(1, len(L.line) - 1)]; a, q = rng.uniform(0, TAU), rng.uniform(0.03, 0.30); x, y = p[0] + q * math.cos(a), p[1] + q * math.sin(a)
            if min(x, y, 1 - x, 1 - y) < r + 0.02 or any(depth(s[0], x, y) > -r * 0.8 for s in L.slabs + L.loose) or (side and inward(side, x, y) < 0.10 + r) or any(math.hypot(x - k[0], y - k[1]) < 0.12 + r for k in L.chunks): continue
            if side and any(t0 - r < frame(side)[1](x, y)[0] < t1 + r for t0, t1 in L.stones) and inward(side, x, y) < STONE + r: continue
        if any(math.hypot(x - k[0], y - k[1]) < 0.95 * (r + k[2]) for k in L.rocks): continue
        turn, slim, sides = rng.uniform(0, TAU), rng.uniform(0.6, 0.9), int(rng.integers(5, 8)); foot = []
        for k in range(sides): a = (k + rng.uniform(-0.25, 0.25)) / sides * TAU; u, v = r * math.cos(a), r * slim * math.sin(a); foot.append((x + u * math.cos(turn) - v * math.sin(turn), y + u * math.sin(turn) + v * math.cos(turn)))
        L.rocks.append((x, y, r, foot, rng.uniform(0.5, 0.85), rng.uniform(-0.25, 0.25, 2)))
    return L


def ground(L, x, y):
    """How high the open ground lies. Along the sides it depends on the corners there and the curb only, so it goes on in the next tile."""
    x, y = np.asarray(x, float), np.asarray(y, float); edge = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)); c = corners(L.c, x, y); z = -0.05 * (1 - smooth(0.5, 0.80, c)) - smooth(0, 0.22, edge) * (0.014 + 0.007 * np.sin(x * 13 + L.seed) * np.sin(y * 11 + 2 * L.seed))
    if L.side: d = inward(L.side, x, y); z = z * smooth(PAN, 0.45, d) + ROAD_LEVEL * (1 - np.clip(d, 0, 1))      # an even slope down to the road
    return z


def lies(how, poly, x, y):
    """The height of the top of a loose slab."""
    cx, cy = np.mean(poly, axis=0); return how[0] + how[1] * (x - cx) + how[2] * (y - cy)


# ---------------------------------------------------------------- maps

def paint(name, ppm, pad):
    L = layout(name); c, side, more = L.c, L.side, L.more; t = Tile(ppm, pad, L.seed + 200).concrete(); x, y = t.x, t.y; d = inward(side, x, y) if side else np.full_like(x, 9.0)
    straight = len(side) == 1; along = frame(side)[1](x, y)[0] if straight else None; outer = [s for s in "NESW" if s in side] if side.isupper() else []
    gap = np.min([a for s, a in (("N", y), ("S", 1 - y), ("W", x), ("E", 1 - x)) if s not in outer], axis=0)
    # Each slab is a tile wide; its edges are worn round and dirty
    t.paint(PAVING_DEEP, (1 - smooth(0.0, 0.10, gap + 0.018 * t.noise(70, 5, 20, 0.7))) * 0.55); t.paint(PAVING_PALE, np.exp(-((gap - 0.022) / 0.007) ** 2) * smooth(-0.8, 1.2, t.noise(71, 10, 60, 0.5)) * 0.5)
    joint = 1 - smooth(0.0035, 0.0105, gap + 0.0012 * t.noise(72, 20, 80, 0.4)); t.h -= joint * 0.007; t.paint(SOOT, joint * 0.8)
    if "rusty" in more or "shot" in more:
        w = t.noise(73, 4, 40, 0.9)
        if "rusty" in more: near = np.minimum(np.minimum(x, 1 - x), np.minimum(y, np.abs(d - STONE))); m = smooth(0.13, 0.0, near + 0.035 * w) * (d > PAN); t.paint(RUST, m * 0.8); t.paint((112, 58, 26), m * smooth(0.3, 1.6, t.noise(74, 20, 120, 0.4)) * 0.6)
        else:
            m = smooth(0.14, 0.02, np.abs(x - 0.32) * (1 + 0.8 * y) + 0.03 * w) * smooth(0.78, 0.30, y + 0.06 * w); t.paint((58, 22, 14), m * 0.75)
            for bx, by, r in ((0.60, 0.20, 0.017), (0.70, 0.13, 0.013), (0.77, 0.24, 0.018), (0.66, 0.34, 0.014), (0.83, 0.14, 0.011), (0.74, 0.40, 0.012)): q = np.hypot(x - bx, y - by) / r; t.paint(PAVING_PALE, (1 - smooth(1.0, 2.1, q)) * 0.7); t.h -= (1 - smooth(0.4, 1.2, q)) * 0.008; t.paint(SOOT, (1 - smooth(0.5, 1.0, q)) * 0.85)
    if "splash" in more: q = np.abs(x - 0.36) * (1.2 + 3.4 * np.clip(y - 0.28, 0, 1)) + 0.02 * t.noise(75, 5, 30, 0.8); m = smooth(0.24, 0.03, q) * smooth(0.80, 0.30, y + 0.11 * np.sin(x * 47)) * (d > STONE); t.paint((104, 107, 106), m * 0.8)
    if "worn" in more: m = smooth(0.5, 1.4, t.noise(76, 5, 40, 0.9)) * smooth(0.75, 0.3, y); t.h -= m * 0.004; t.paint(PAVING_PALE, m * 0.6)
    if "cracked" in more: t.crack([(0.52, 0), (0.42, 0.22), (0.30, 0.40), (0.13, 0.71)], 0.008, 0.010, chip=0.02); t.crack([(0.40, 0.26), (0.52, 0.34)], 0.005, 0.006); t.crack([(0.64, 0.40), (0.66, 0.60), (0.56, 0.71)], 0.007, 0.009, chip=0.02); t.crack([(0.66, 0.60), (0.80, 0.71)], 0.006, 0.008)
    if "split" in more:
        for k, w in ((0.0, 0.012), (0.09, 0.009), (0.17, 0.012)): t.crack([(1, 0.20 + k * 1.3), (0.86, 0.38 + k), (0.72 + k * 0.4, 0.66 + k * 0.3)], w, 0.012, chip=0.02)
        t.crack([(0.10, 0.70), (0.24, 0.64), (0.40, 0.69)], 0.010, 0.008, chip=0.02)
    if "line" in more:
        for line in ([[(0.30, 0.30), (0.40, 0.14), (0.56, 0.0)], [(0.29, 0.78), (0.60, 0.76), (1, 0.80)]] if side == "W" else [[(0.22, 1.0), (0.40, 0.74), (0.62, 0.58), (0.71, 0.46)], [(0.40, 0.50), (0.56, 0.36), (0.71, 0.12)]]): t.crack(line, 0.007, 0.009, chip=0.018)
    if side: stonework(t, L, d, along, x, y, side, more)
    if L.open or L.holes or hasattr(L, "well"):
        deep = np.max([depth(s[0], x, y, skip=set(range(len(s[0]))) - s[1]) if s[1] else np.where(inside(s[0], x, y), 9.0, -9.0) for s in L.slabs] or [np.full_like(x, 9.0)], axis=0) if L.slabs else np.full_like(x, 9.0)
        rag = 0.004 * t.noise(77, 10, 60, 0.6) * smooth(0, 0.05, t.edge)
        for hole in L.holes: deep = np.minimum(deep, -depth(hole, x, y))
        if hasattr(L, "well") and not L.slabs: deep = np.full_like(x, -9.0)
        if side:                                                 # the stone is still there where it has not broken off
            f = np.max([np.minimum(along - t0 if t0 else 9.0, t1 - along if t1 < 1 else 9.0) for t0, t1 in L.stones], axis=0); deep = np.where(d < STONE, np.where(d < PAN, 9.0, f), deep)
        t.paint(PAVING_PALE, (deep > 0) * (1 - smooth(0.0, 0.022, deep + rag)) * 0.65); t.paint(PAVING_DEEP, (deep > 0.015) * (1 - smooth(0.015, 0.06, deep + 2 * rag)) * 0.35)
        under = t.like(); under = under.sand(np.full_like(x, OPEN)) if L.open else under.concrete(PAVING_DEEP)
        if not L.open: under.paint(CREVICE, np.full_like(x, 0.55)); under.h += 0.006 * t.noise(78, 6, 40, 0.8)
        under.paint(CREVICE, np.exp(np.clip(deep, -9, 0) / 0.030) * 0.72); under.paint(PAVING_DEEP, smooth(0.8, 2.0, t.noise(79, 14, 70, 0.4)) * np.exp(np.clip(deep, -9, 0) / 0.10) * 0.8); t.over(under, deep <= 0)
        if L.open and side: t.paint(CLAY, (d < PAN + 0.01) * smooth(-0.05, 0.12, -np.max([np.minimum(along - t0 if t0 else 9.0, t1 - along if t1 < 1 else 9.0) for t0, t1 in L.stones], axis=0) + 0.03 * t.noise(80, 5, 30, 0.8)) * 0.85)
    pieces = [(p, 0.024, True) for p, _ in L.loose] + [(quad(k[0], k[1], k[2], STONE - PAN, k[3]), 0.016, True) for k in L.chunks] + [(r[3], 0.013, False) for r in L.rocks]
    for k, (poly, _, slab) in enumerate(pieces):
        q = depth(poly, x, y); t.paint(SOOT, (q <= 0) * np.exp(np.clip(q, -9, 0) / 0.016) * 0.62 * smooth(0, 0.03, t.edge))
        top = t.like().concrete(PAVING if slab else CURBSTONE, 1.3); top.paint(PAVING_PALE, (1 - smooth(0.0, 0.016, q)) * 0.55); top.paint(PAVING_DEEP, (1 - smooth(0.02, 0.07, q)) * 0.3 * slab); t.over(top, smooth(-0.004, 0.0, q))
    if "canted" in more: t.paint(PAVING_PALE, smooth(0.55, 1.1, (x + y) / 1.6) * 0.45); t.paint(PAVING_DEEP, smooth(0.55, 0.05, (x + y) / 1.6) * 0.55)
    return t.maps()


def stonework(t, L, d, along, x, y, side, more):
    """The curbstone and the gutter in front of it."""
    stone = t.like().concrete(CURBSTONE); m = 1 - smooth(STONE - 0.002, STONE + 0.002, d); stone.paint(PAVING_PALE, np.exp(-((d - 0.103) / 0.010) ** 2) * smooth(-1.0, 1.0, t.noise(81, 8, 70, 0.5)) * 0.75)
    if "red" in more:
        coat = smooth(-1.05, -0.35, t.noise(82, 6, 110, 0.75)) * smooth(0.0, 0.010, 0.262 - d) * smooth(0.005, 0.020, np.minimum(along, 1 - along) + 0.006 * t.noise(83, 6, 40, 0.6)); stone.paint(RED, coat * 0.9, 0.7); stone.paint((150, 60, 38), coat * smooth(0.4, 1.8, t.noise(84, 20, 110, 0.4)) * 0.5)
    if along is not None: ends = np.minimum(along, 1 - along)
    else: a, b = turned(side, x, y); ends = np.where(a > b, 1 - a, 1 - b) if side.isupper() else np.minimum(a, b)
    j = 1 - smooth(0.0035, 0.0095, np.abs(ends)); stone.h -= j * 0.006; stone.paint(SOOT, j * 0.8)
    if side.islower(): a, b = turned(side, x, y); k = (1 - smooth(0.003, 0.008, np.abs(a - b) / 1.4)); stone.h -= k * 0.005; stone.paint(SOOT, k * 0.7)
    if "rusty" in more: stone.paint(RUST, smooth(0.0, 1.3, t.noise(85, 5, 50, 0.9)) * 0.75)
    if "shot" in more: q = np.abs((along - 0.55) + (d - 0.18) * 0.7) + 0.012 * t.noise(86, 6, 40, 0.8); stone.h -= smooth(0.055, 0.03, q) * 0.010; stone.paint(PAVING_PALE, smooth(0.075, 0.05, q) * 0.7); stone.paint(SOOT, smooth(0.030, 0.012, q) * 0.8)
    if "split" in more: q = np.abs((along - 0.48) + (d - 0.18) * 0.9) + 0.010 * t.noise(86, 6, 40, 0.8); stone.h -= smooth(0.045, 0.02, q) * 0.009; stone.paint(PAVING_PALE, smooth(0.06, 0.035, q) * 0.7); stone.paint(SOOT, smooth(0.022, 0.008, q) * 0.8)
    t.over(stone, m); seam = np.exp(-((d - STONE) / 0.0045) ** 2); t.h -= seam * 0.006; t.paint(SOOT, seam * 0.75)
    pan = t.like().concrete(GUTTER, 0.8); pan.paint(PAVING_DEEP, smooth(0.035, PAN, d) * 0.7); pan.paint(GRIME, smooth(0.03, PAN, d + 0.012 * t.noise(87, 8, 50, 0.6)) * 0.45); pan.h -= j * 0.004; pan.paint(SOOT, j * 0.7); t.over(pan, d < PAN)


def sides(maps, at, cell, ppm):
    """The strip for all that stands upright: eight rows, going round every meter, each 0.1 m high."""
    pad = (cell - ppm) // 2; t = Tile(ppm, pad, 0); t.mid = np.zeros_like(t.mid); t.concrete(); t.paint(PAVING_PALE, np.full_like(t.x, 0.18)); row = np.floor((t.y * ppm + pad) / 32).astype(int).clip(0, 7); v = np.clip(((t.y * ppm + pad) % 32 - 4) / 24, 0, 1)       # v: 0 on top
    broken = np.isin(row, (BROKEN, 6, 7)); a, w, *_ = t.cells(34, 90, 0.004)
    t.paint(PAVING_PALE, np.isin(row, (0, 1, 2)) * (1 - smooth(0.05, 0.25, v)) * 0.6); t.paint(PAVING_DEEP, np.isin(row, (0, 1, 2)) * smooth(0.35, 1.0, v) * 0.8); t.paint(GRIME, np.isin(row, (0, 1, 2)) * smooth(0.6, 1.0, v) * 0.4)
    t.paint(RED, (row == FACE_RED) * smooth(0.95, 0.45, v + 0.16 * t.noise(91, 8, 60, 0.7)) * smooth(-1.3, -0.5, t.noise(92, 10, 110, 0.6)) * 0.85); t.paint(RUST, (row == FACE_STAINED) * smooth(-0.4, 1.0, t.noise(93, 5, 50, 0.8)) * 0.8)
    t.paint(PAVING_DEEP, broken * 0.55); t.paint(PAVING_PALE, broken * smooth(0.1, 0.4, a) * (w > 0.6) * 0.55); t.paint(SOOT, broken * smooth(0.25, 1.0, v) * 0.55); t.h += broken * (smooth(0, 0.4, a) * 0.006 * w)
    t.paint((7, 7, 7), row == DARK, 1.0); t.paint((70, 40, 24), row == RUSTY, 0.8, 0.35); t.paint((118, 66, 34), (row == RUSTY) * smooth(0, 1.6, t.noise(94, 20, 120, 0.4)) * 0.8, 0.9, 0.0)
    i, j = at
    for kind, m in t.maps().items(): maps[kind][j:j + cell, i:i + cell] = m.reshape(cell, cell, -1)


def side_uv(at, ppm, size, row, u, v):
    """u: meters along; v: 0 on top to 1 at the bottom of the row."""
    return (at[0] + 8 + u * ppm) / size, 1 - (at[1] + row * 32 + 4 + v * 24) / size


# ---------------------------------------------------------------- meshes

class Mesh:
    def __init__(self, uv, side): self.uv, self.side_uv, self.at, self.verts, self.faces, self.uvs, self.soft = uv, side, {}, [], [], [], []

    def add(self, points, uvs, toward, soft=0):
        """A face that looks toward somewhere. soft: neighbors with the same number are shaded as one."""
        p = [(x - 0.5, 0.5 - y, z) for x, y, z in points]; keep = [k for k in range(len(p)) if math.dist(p[k], p[k - 1]) > 1e-6]
        if len(keep) < 3: return
        p, uvs = [p[k] for k in keep], [uvs[k] for k in keep]; n = np.zeros(3)
        for a, b in zip(p, p[1:] + p[:1]): n += np.cross(a, b)
        if n @ np.array((toward[0], -toward[1], toward[2])) < 0: p, uvs = p[::-1], uvs[::-1]
        f = []
        for q in p:
            key = tuple(round(v, 5) for v in q)
            if key not in self.at: self.at[key] = len(self.verts); self.verts.append(q)
            f.append(self.at[key])
        if len(set(f)) == len(f): self.faces.append(f); self.uvs.append(uvs); self.soft.append(soft)

    def top(self, points, toward=(0, 0, 1), soft=0): self.add(points, [self.uv(p[0] - 0.5, 0.5 - p[1]) for p in points], toward, soft)

    def wall(self, a, b, top, bottom, toward, row=BROKEN, soft=0):
        """An upright face under the line from a to b. top and bottom: heights at a and at b."""
        l = math.hypot(b[0] - a[0], b[1] - a[1]); u = round((a[0] * 3.7 + a[1] * 5.3) % max(1e-6, 1 - min(l, 1)), 4) if row not in (FACE, FACE_RED, FACE_STAINED) else 0.0; l = min(l, 1); high = lambda t, b: min(1.0, (t - b) / 0.1)
        self.add([(*a, top[0]), (*b, top[1]), (*b, bottom[1]), (*a, bottom[0])], [self.side_uv(row, u, 0), self.side_uv(row, u + l, 0), self.side_uv(row, u + l, high(top[1], bottom[1])), self.side_uv(row, u, high(top[0], bottom[0]))], (*toward, 0), soft)

    def slab(self, poly, height, thick, broken=None, bottom=None):
        """A piece of paving with its broken sides. height: of its top at a point."""
        self.top([(x, y, height(x, y)) for x, y in poly]); area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1]))
        for k, (a, b) in enumerate(zip(poly, poly[1:] + poly[:1])):
            if broken is not None and k not in broken: continue
            out = np.array((b[1] - a[1], a[0] - b[0])) * (1 if area > 0 else -1); za, zb = height(*a), height(*b); self.wall(a, b, (za, zb), (za - thick, zb - thick) if bottom is None else (bottom, bottom), out)

    def pierced(self, outer, holes):
        from mathutils.geometry import tessellate_polygon
        flat = [p for ring in (outer, *holes) for p in ring]
        for tri in tessellate_polygon([[(x, y, 0) for x, y in ring] for ring in (outer, *holes)]): self.top([(*flat[k], 0) for k in tri])

    def box(self, a, b, half, row):
        """A square bar from a to b."""
        a, b = np.array(a, float), np.array(b, float); u = (b - a) / np.linalg.norm(b - a); s = np.cross(u, (0, 0, 1.0)); s = s / np.linalg.norm(s) if np.linalg.norm(s) > 1e-3 else np.array((1.0, 0, 0)); w = np.cross(s, u); ring = [s * half * i + w * half * j for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; l = np.linalg.norm(b - a)
        for k in range(4): p, q = ring[k], ring[(k + 1) % 4]; self.add([a + p, a + q, b + q, b + p], [self.side_uv(row, 0.1 + k * 0.2, 0.1), self.side_uv(row, 0.1 + k * 0.2, 0.9), self.side_uv(row, 0.1 + k * 0.2 + l, 0.9), self.side_uv(row, 0.1 + k * 0.2 + l, 0.1)], p + q)


def build(name, called, material, uv, side_uv_):
    import bpy
    L = layout(name); M = Mesh(uv, side_uv_); side, more = L.side, L.more; level = lambda x, y: 0.0; row = FACE_RED if "red" in more else FACE_STAINED if "rusty" in more else FACE; border_poly = [(0, 0), (1, 0), (1, 1), (0, 1)]
    if side and not L.open:
        outer = border(side) if len(side) == 2 and side.isupper() else rim(side, 0.0); pan = rim(side, PAN)
        if side.islower(): M.top([(*p, ROAD_LEVEL) for p in (outer[1], *pan)])
        else:
            for k in range(len(pan) - 1): M.top([(*p, ROAD_LEVEL) for p in (outer[k], outer[k + 1], pan[k + 1], pan[k])])
        cut = "drain" in more; runs = [(0.0, SLOT[0]), (SLOT[1], 1.0)] if cut else [None]
        for run in runs:
            rings = [rim(side, d) for d, _ in PROFILE] if run is None else [[frame(side)[0](t, d) for t in run] for d, _ in PROFILE]
            for (d0, z0), (d1, z1), lo, hi in zip(PROFILE, PROFILE[1:], rings, rings[1:]):
                for k in range(len(lo) - 1):
                    out = -(np.array(hi[k]) + hi[k + 1] - lo[k] - lo[k + 1]); mid = np.array(lo[k]) + lo[k + 1] - 1.0
                    if d0 != PAN: M.top([(*lo[k], z0), (*lo[k + 1], z0), (*hi[k + 1], z1), (*hi[k], z1)], (out[0] * 30, out[1] * 30, 1), 1); continue
                    f = (lambda p: p[0] if side in "NS" else p[1]) if len(side) == 1 else (lambda p, a=turned(side, *lo[k]), b=turned(side, *lo[k + 1]): (p[0] if (a[0] + b[0] > a[1] + b[1]) == side.isupper() else p[1]))
                    M.add([(*lo[k], z0), (*lo[k + 1], z0), (*hi[k + 1], z1), (*hi[k], z1)], [side_uv_(row, f(lo[k]), 1), side_uv_(row, f(lo[k + 1]), 1), side_uv_(row, f(hi[k + 1]), 0.12), side_uv_(row, f(hi[k]), 0.12)], (out[0], out[1], 0.0), 1)
        line = rim(side, PROFILE[-1][0])
        if cut: f = frame(side)[0]; a, b, deep, low = SLOT; line = [line[0], f(a, PROFILE[-1][0]), f(a, deep), f(b, deep), f(b, PROFILE[-1][0]), line[-1]]
        keep = [p for p in border_poly if inward(side, *map(float, p)) > PAN]
        # Put the corners of the tile that are left in order behind the line
        around = lambda p: math.atan2(p[1] - 0.5, p[0] - 0.5); a0, a1 = around(line[-1]), around(line[0]); turn = lambda a: (a - a0) % TAU; keep.sort(key=lambda p: turn(around(p)))
        if keep and turn(around(keep[-1])) > turn(a1) + 1e-6: keep.sort(key=lambda p: -turn(around(p)))
        paving = line + keep
        if L.holes: M.pierced(paving, L.holes)
        else: M.top([(*p, 0.0) for p in paving])
        if cut:
            f = frame(side)[0]; a, b, deep, low = SLOT; inn = np.array(f(0, 1)) - f(0, 0); t_ = np.array(f(1, 0)) - f(0, 0)
            M.wall(f(a, deep), f(b, deep), (0, 0), (low, low), -inn, DARK); M.wall(f(a, PAN), f(b, PAN), (ROAD_LEVEL,) * 2, (low, low), inn, DARK)
            for t, s in ((a, 1), (b, -1)): M.add([(*f(t, d), z) for d, z in [(PAN, low), *PROFILE, (deep, 0), (deep, low)]], [side_uv_(DARK, 0.1 + d, min(1.0, -z / 0.22)) for d, z in [(PAN, low), *PROFILE, (deep, 0), (deep, low)]], (*(t_ * s), 0))
            M.add([(*p, low) for p in (f(a, PAN), f(b, PAN), f(b, deep), f(a, deep))], [side_uv_(DARK, u, v) for u, v in ((0.1, 0.1), (0.6, 0.1), (0.6, 0.9), (0.1, 0.9))], (0, 0, 1))
            for k in range(5): t = a + 0.07 + k * (b - a - 0.14) / 4; M.box((*f(t, deep + 0.004), -0.014), (*f(t + 0.012, 0.100), -0.014), 0.010, RUSTY); M.box((*f(t + 0.012, 0.100), -0.008), (*f(t + 0.012, 0.0865), ROAD_LEVEL), 0.010, RUSTY)
    elif not L.open and not L.slabs and not L.loose and not L.holes: M.top([(*p, 0.0) for p in border_poly])
    elif not side and L.holes: M.pierced(border_poly, L.holes)
    for hole in L.holes:
        low = -THICK; area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(hole, hole[1:] + hole[:1])); M.top([(*p, low) for p in hole])
        for a, b in zip(hole, hole[1:] + hole[:1]): M.wall(a, b, (0, 0), (low, low), np.array((a[1] - b[1], b[0] - a[0])) * (1 if area > 0 else -1))
    if hasattr(L, "well"):                                       # the sides of the slabs next to it, and the ground beneath
        w = L.well; ring = w + w[:1] if len(w) == 4 else w; low = -0.1
        for a, b in zip(ring, ring[1:]): M.wall(a, b, (0, 0), (low, low), (0.5 - (a[0] + b[0]) / 2, 0.5 - (a[1] + b[1]) / 2))
        M.add([(*p, low) for p in (w if len(w) == 4 else [(0, 0), (0.7, 0), (0.7, 0.75), (0, 0.75)])], [side_uv_(DARK, u, v) for u, v in ((0.1, 0.1), (0.9, 0.1), (0.9, 0.9), (0.1, 0.9))], (0, 0, 1))
    for poly, broken, _ in L.slabs: M.slab(poly, level, 0.12 if side and L.open else THICK, broken, -0.1 if hasattr(L, "well") else None)
    under = (lambda x, y: float(ground(L, x, y))) if L.open else (lambda x, y: -THICK)
    if L.open:
        n = 9; f = frame(side)[0] if side else (lambda t, d: (t, d)); d0 = PAN if side else 0.0; at = [[f(i / n, d0 + (1 - d0) * j / n) for i in range(n + 1)] for j in range(n + 1)]; solid = [s[0] for s in L.slabs] + [[f(a, PAN), f(b, PAN), f(b, STONE), f(a, STONE)] for a, b in (L.stones if side else ())]
        covered = [[any(float(depth(s, *p)) > -1e-9 or inside(s, p[0] * 0.998 + 0.001, p[1] * 0.998 + 0.001) for s in solid) for p in r] for r in at]
        for j in range(n):
            for i in range(n):
                if covered[j][i] and covered[j][i + 1] and covered[j + 1][i] and covered[j + 1][i + 1]: continue
                q = [at[j][i], at[j][i + 1], at[j + 1][i + 1], at[j + 1][i]]; z = [under(*p) for p in q]
                for tri in ((0, 1, 2), (0, 2, 3)) if (i + j) % 2 else ((0, 1, 3), (1, 2, 3)): M.top([(*q[k], z[k]) for k in tri], soft=2)
        if side:
            M.top([(*p, ROAD_LEVEL) for p in (f(0, 0), f(1, 0), f(1, PAN), f(0, PAN))]); inn = np.array(f(0, 1)) - f(0, 0); t_ = np.array(f(1, 0)) - f(0, 0)
            for a, b in L.stones:
                slant = lambda t, d: t + (0 if t in (0.0, 1.0) else (0.05 if t == b else -0.05) * math.sin(d * 37 + L.seed))
                for (d0_, z0), (d1, z1) in zip(PROFILE, PROFILE[1:]):
                    q = [(*f(slant(a, d0_), d0_), z0), (*f(slant(b, d0_), d0_), z0), (*f(slant(b, d1), d1), z1), (*f(slant(a, d1), d1), z1)]
                    if d0_ == PAN: M.add(q, [side_uv_(row, a, 1), side_uv_(row, b, 1), side_uv_(row, b, 0.12), side_uv_(row, a, 0.12)], (*-inn, 0), 1)
                    else: M.top(q, (*(-inn * 0.5), 1), 1)
                e = PROFILE[-1][0]; m = (e + STONE) / 2; M.top([(*f(slant(t, d), d), 0) for t, d in ((a, e), (b, e), (b, m), (b, STONE), (a, STONE), (a, m))]); M.wall(f(slant(a, STONE), STONE), f(slant(b, STONE), STONE), (0, 0), (-0.1, -0.1), inn)
                for t, s in ((a, -1), (b, 1)):
                    if t not in (0.0, 1.0): q = [*PROFILE, (m, 0.0), (STONE, 0.0), (STONE, -0.1)]; M.add([(*f(slant(t, d), d), z) for d, z in q], [side_uv_(BROKEN, 0.2 + d, -z / 0.1) for d, z in q], (*(t_ * s), 0))
    for poly, how in L.loose: M.slab(poly, lambda x, y: float(lies(how, poly, x, y)), 0.05)
    for cx, cy, l, turn, tilt, z in L.chunks:
        poly = quad(cx, cy, l, STONE - PAN, turn); M.slab(poly, lambda x, y: z + 0.045 + tilt * (x - cx) + tilt * 0.8 * (y - cy), 0.08)
    for x, y, r, foot, tall, lean in L.rocks:
        z = under(x, y); top = [(x + (a - x) * 0.62 + lean[0] * r * 0.4, y + (b - y) * 0.62 + lean[1] * r * 0.4) for a, b in foot]; n = len(foot); high = lambda a, b: z + r * tall + lean[0] * (a - x) + lean[1] * (b - y)
        M.top([(*p, high(*p)) for p in top])
        for k in range(n): a, b, c, d = foot[k], foot[(k + 1) % n], top[(k + 1) % n], top[k]; M.top([(*a, z - 0.012), (*b, z - 0.012), (*c, high(*c)), (*d, high(*d))], ((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y, 0.0))
    me = bpy.data.meshes.new(called); me.from_pydata(M.verts, [], M.faces); layer = me.uv_layers.new(name="UVMap"); assert len(me.polygons) == len(M.faces)
    for p, uvs in zip(me.polygons, M.uvs):
        for l, q in zip(p.loop_indices, uvs): layer.data[l].uv = q
    users = {}
    for f, soft in zip(M.faces, M.soft):
        for a, b in zip(f, f[1:] + f[:1]): users.setdefault((min(a, b), max(a, b)), []).append(soft)
    for e in me.edges: k = users[tuple(sorted(e.vertices))]; e.use_edge_sharp = not (len(k) == 2 and k[0] == k[1] and k[0])
    me.materials.append(material); assert not me.validate(verbose=True), name; import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(me); bm.free(); return me


def boxes(name):
    """What to bump into: the ground, and the gutter 0.1 m below it."""
    side = CURB[name][1]; low = -0.2; box = lambda x0, y0, x1, y1, z: (round(x0 - 0.5, 4), round(0.5 - y1, 4), low, round(x1 - 0.5, 4), round(0.5 - y0, 4), z)
    if not side: return [box(0, 0, 1, 1, 0)]
    s = side.upper(); x0, x1, y0, y1 = PAN if "W" in s else 0, 1 - PAN if "E" in s else 1, PAN if "N" in s else 0, 1 - PAN if "S" in s else 1
    if side.islower(): inner = (0 if x0 else x1, 0 if y0 else y1, x0 or 1, y0 or 1); return [box(x0, 0, x1, 1, 0), box(inner[0], y0 if y0 else 0, inner[2], y1 if not y0 else 1, 0), box(*inner, ROAD_LEVEL)]
    out = [box(x0, y0, x1, y1, 0)]
    if x0 or x1 < 1: out.append(box(0 if x0 else x1, 0, x0 or 1, 1, ROAD_LEVEL))
    if y0 or y1 < 1: out.append(box(x0, 0 if y0 else y1, x1, y0 or 1, ROAD_LEVEL))
    return out
