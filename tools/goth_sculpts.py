"""The ornaments of the gothic concrete tiles, sculpted out of formulas. build_goth_conc.py turns them into meshes.

An ornament is a set of simple shapes, each a function giving the distance to its surface, melted together or cut from each other.
f is outward, s sideways and z up. For a corner, f points away from the building between its two walls, and 0 is where their faces meet;
wall(...) shapes are measured along the walls instead: t from the corner, n out from the wall. Most are the same left and right, so only
the half with s > 0 is made, and mirrored later.
"""
import math
import numpy as np

STONE, DARK, RUST, AMBER, BONE, COPPER, BLACK, RED = range(8)
#                 color as painted (sRGB), metal, roughness
PAINT = {STONE: ((104, 103, 96), 0.0, 0.86), DARK: ((66, 66, 62), 0.0, 0.88), RUST: ((134, 74, 38), 0.45, 0.68), AMBER: ((206, 160, 92), 0.0, 0.42),
         BONE: ((172, 160, 142), 0.0, 0.62), COPPER: ((190, 118, 72), 0.70, 0.46), BLACK: ((26, 25, 23), 0.0, 0.9), RED: ((150, 66, 48), 0.0, 0.5)}
Q = math.sqrt(0.5)


def mixed(a, b, t): return a + (b - a) * t


class Sculpt:
    def __init__(self, lo, hi, step, half=True):
        self.lo, self.step, self.half = np.array(lo, float), step, half
        if half: self.lo[1] = -3 * step
        n = [int(math.ceil((h - l) / step)) + 1 for l, h in zip(self.lo, hi)]
        self.axes = [self.lo[i] + np.arange(n[i]) * step for i in range(3)]
        self.d = np.full(n, 1.0, np.float32); self.mat = np.zeros(n, np.uint8)

    def region(self, box):
        """The part of the grid a shape can reach, as slices and coordinates."""
        cut = []
        for a, (l, h) in zip(self.axes, box): cut.append(slice(int(np.searchsorted(a, l - 0.05)), int(np.searchsorted(a, h + 0.05)) + 1))
        f, s, z = np.meshgrid(*[a[c].astype(np.float32) for a, c in zip(self.axes, cut)], indexing="ij", sparse=True)
        return tuple(cut), (f, np.abs(s) if self.half else s, z)

    def add(self, shape, mat=STONE, k=0.0):
        fn, box = shape; at, p = self.region(box); new = np.broadcast_to(fn(*p), self.d[at].shape); old = self.d[at]
        self.mat[at] = np.where(new < old, mat, self.mat[at]).astype(np.uint8)
        if k: h = np.clip(0.5 + 0.5 * (old - new) / k, 0, 1); new = mixed(old, new, h) - k * h * (1 - h)
        else: new = np.minimum(old, new)
        self.d[at] = new; return self

    def cut(self, shape, mat=None, k=0.0):
        fn, box = shape; at, p = self.region(box); new = -np.broadcast_to(fn(*p), self.d[at].shape); old = self.d[at]
        if mat is not None: self.mat[at] = np.where(new > old - 0.004, mat, self.mat[at]).astype(np.uint8)
        if k: h = np.clip(0.5 - 0.5 * (old - new) / k, 0, 1); new = mixed(old, new, h) + k * h * (1 - h)
        else: new = np.maximum(old, new)
        self.d[at] = new; return self

    def tint(self, shape, mat):
        """Another material wherever the surface runs through a shape."""
        fn, box = shape; at, p = self.region(box); self.mat[at] = np.where(np.broadcast_to(fn(*p), self.d[at].shape) < 0, mat, self.mat[at]).astype(np.uint8); return self


# ---------------------------------------------------------------- shapes: (distance function, bounds)

def norm(*a): return np.sqrt(sum(x * x for x in a))


def turned(a, b, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg)); return a * c + b * s, b * c - a * s


def ball(c, r, pitch=0, roll=0, yaw=0):
    """An ellipsoid. pitch tips it forward, roll sideways, yaw turns it."""
    r = (r,) * 3 if isinstance(r, (int, float)) else r; m = max(r)
    def fn(f, s, z):
        x, y, w = f - c[0], s - c[1], z - c[2]
        if yaw: x, y = turned(x, y, yaw)
        if pitch: x, w = turned(x, w, pitch)
        if roll: y, w = turned(y, w, roll)
        a = norm(x / r[0], y / r[1], w / r[2]); b = norm(x / r[0] ** 2, y / r[1] ** 2, w / r[2] ** 2); return a * (a - 1) / np.maximum(b, 1e-6)
    return fn, [(v - m, v + m) for v in c]


def limb(a, b, ra, rb=None):
    """A tapering capsule from a to b."""
    a, b = np.array(a, float), np.array(b, float); rb = ra if rb is None else rb; e = b - a; ee = float(e @ e); m = max(ra, rb)
    def fn(f, s, z):
        x, y, w = f - a[0], s - a[1], z - a[2]; t = np.clip((x * e[0] + y * e[1] + w * e[2]) / ee, 0, 1)
        return norm(x - t * e[0], y - t * e[1], w - t * e[2]) - (ra + (rb - ra) * t)
    return fn, [(min(p, q) - m, max(p, q) + m) for p, q in zip(a, b)]


def block(c, half, r=0.004, pitch=0, roll=0, yaw=0):
    m = math.sqrt(sum(h * h for h in half))
    def fn(f, s, z):
        x, y, w = f - c[0], s - c[1], z - c[2]
        if yaw: x, y = turned(x, y, yaw)
        if pitch: x, w = turned(x, w, pitch)
        if roll: y, w = turned(y, w, roll)
        q = [np.abs(v) - h + r for v, h in zip((x, y, w), half)]
        return norm(*[np.maximum(v, 0) for v in q]) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
    return fn, [(v - m, v + m) for v in c]


def wall(t0, t1, n0, n1, z0, z1, r=0.004):
    """A block lying along the walls, on both sides of the corner."""
    def fn(f, s, z):
        n, t = (f + s) * Q, (s - f) * Q
        q = [np.abs(v - (a + b) / 2) - (b - a) / 2 + r for v, a, b in ((t, t0, t1), (n, n0, n1), (z, z0, z1))]
        return norm(*[np.maximum(v, 0) for v in q]) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
    c = [((n - t) * Q, (n + t) * Q) for n in (n0, n1) for t in (t0, t1)]
    return fn, [(min(p[0] for p in c), max(p[0] for p in c)), (min(p[1] for p in c), max(p[1] for p in c)), (z0, z1)]


def on_wall(t, n): return (n - t) * Q, (n + t) * Q


def square(at, half, z0, z1, r=0.004): return block((at, 0, (z0 + z1) / 2), (half, half, (z1 - z0) / 2), r, yaw=45)       # its sides along the walls


def drum(c, r, z0, z1, flutes=0, deep=0.0, round_=0.006, r1=None):
    """A standing cylinder, fluted if wanted. r1: its radius at the top."""
    r1 = r if r1 is None else r1; m = max(r, r1) + abs(deep)
    def fn(f, s, z):
        x, y = f - c[0], s - c[1]; rr = r + (r1 - r) * np.clip((z - z0) / (z1 - z0), 0, 1)
        if flutes: rr = rr - deep * np.abs(np.sin(np.arctan2(y, x) * flutes / 2)) ** 1.5
        a, b = norm(x, y) - rr + round_, np.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2 + round_
        return norm(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - round_
    return fn, [(c[0] - m, c[0] + m), (c[1] - m, c[1] + m), (z0, z1)]


def lathe(c, profile):
    """Turned on a lathe: profile gives (radius, z) from the bottom up."""
    r, z_ = np.array(profile, float).T; m = r.max()
    def fn(f, s, z):
        a = norm(f - c[0], s - c[1]) - np.interp(z, z_, r); b = np.maximum(z_[0] - z, z - z_[-1]); return np.maximum(a * 0.8, b)
    return fn, [(c[0] - m, c[0] + m), (c[1] - m, c[1] + m), (z_[0], z_[-1])]


def ring(c, r, thick, axis="z", arc=None):
    """A torus around an axis. arc: only where this function of its angle, in degrees, is true."""
    m = r + thick
    def fn(f, s, z):
        x, y, w = f - c[0], s - c[1], z - c[2]
        a, b, h = {"z": (x, y, w), "f": (y, w, x), "s": (x, w, y)}[axis]; d = norm(norm(a, b) - r, h) - thick
        return d if arc is None else np.where(arc(np.degrees(np.arctan2(b, a))), d, np.maximum(d, 0) + 0.03)
    return fn, [(v - m, v + m) for v in c]


def tube(c, r, half, axis="f", round_=0.005):
    """A lying cylinder."""
    m = max(r, half)
    def fn(f, s, z):
        x, y, w = f - c[0], s - c[1], z - c[2]; a, b, h = (y, w, x) if axis == "f" else (x, w, y)
        p, q = norm(a, b) - r + round_, np.abs(h) - half + round_; return norm(np.maximum(p, 0), np.maximum(q, 0)) + np.minimum(np.maximum(p, q), 0) - round_
    return fn, [(v - m, v + m) for v in c]


def bar(a, b, ra, rb=None, flat=1.0):
    """A limb with flat sides and sharp edges. flat: how thin it is across."""
    a, b = np.array(a, float), np.array(b, float); rb = ra if rb is None else rb; e = b - a; l = float(np.linalg.norm(e)); e /= l; m = max(ra, rb) * 1.5
    p = np.cross(e, (0, 0, 1.0)); p /= np.linalg.norm(p); q = np.cross(p, e)
    def fn(f, s, z):
        x, y, w = f - a[0], s - a[1], z - a[2]; t, u, v = x * e[0] + y * e[1] + w * e[2], np.abs(x * p[0] + y * p[1] + w * p[2]) / flat, np.abs(x * q[0] + y * q[1] + w * q[2])
        return np.maximum((np.maximum(np.maximum(u, v), (u + v) * 0.74) - ra - (rb - ra) * np.clip(t / l, 0, 1)) * min(flat, 1) * 0.95, np.maximum(-t, t - l))
    return fn, [(min(i, j) - m, max(i, j) + m) for i, j in zip(a, b)]


def gem(c, r, around=12):
    """An ellipsoid cut in flat facets."""
    ways = [(math.cos(h) * math.cos(a), math.cos(h) * math.sin(a), math.sin(h)) for h, o in ((0, 0.5), (0.52, 0.5), (1.02, 0.5)) for a in (math.tau * (k + o) / around for k in range(around))] + [(0, 0, 1.0)]
    def fn(f, s, z):
        x, y, w = (f - c[0]) / r[0], (s - c[1]) / r[1], (z - c[2]) / r[2]; d = -1.0
        for i, j, k in ways: d = np.maximum(d, i * x + j * y + k * np.abs(w))
        return (d - 1) * min(r)
    return fn, [(v - m * 1.1, v + m * 1.1) for v, m in zip(c, r)]


def without(a, b):
    return (lambda f, s, z: np.maximum(a[0](f, s, z), -b[0](f, s, z))), a[1]


def both(a, b):
    return (lambda f, s, z: np.maximum(a[0](f, s, z), b[0](f, s, z))), [(max(p[0], q[0]), min(p[1], q[1])) for p, q in zip(a[1], b[1])]


# ---------------------------------------------------------------- shared bits

def foot(S, r=0.23, at=-0.04, h=0.20):
    """The round base most columns stand on."""
    S.add(lathe((at, 0), [(r, 0), (r, h * 0.55), (r - 0.012, h * 0.7), (r - 0.05, h * 0.95), (r - 0.07, h)]))
    return S.cut(ring((at, 0, h * 0.62), r + 0.002, 0.007))


def head(S, c, k=1.0, skin=STONE, jaw=0.0, lips=1.0):
    """A face looking along f, cut from flat planes as the stone heads on skyscrapers are. c: between the eyes. jaw: how much wider the chin is. lips: how full they are."""
    def cut(fn, lo, hi): return (lambda f, s, z: k * fn((f - c[0]) / k, np.abs(s - c[1]) / k, (z - c[2]) / k)), [(c[0] + lo[0] * k, c[0] + hi[0] * k), (c[1] - hi[1] * k, c[1] + hi[1] * k), (c[2] + lo[2] * k, c[2] + hi[2] * k)]
    def most(*q):
        out = q[0]
        for v in q[1:]: out = np.maximum(out, v)
        return out
    e = 0.003 * k                                         # hardly any rounding
    S.add(cut(lambda a, b, d: most(a - 0.020, 0.58 * a + 0.81 * b - 0.074, b - 0.106, 0.89 * b - 0.45 * d - 0.133 - jaw, -d - 0.232 + 0.4 * jaw, d - 0.085, -a - 0.24, 0.80 * a - 0.60 * d - 0.147), (-0.24, 0, -0.24), (0.03, 0.12, 0.20)), skin)      # the block it is cut from
    S.cut(cut(lambda a, b, d: most(-(0.62 * a + 0.72 * b + 0.32 * d - 0.036 - 0.6 * jaw), d + 0.078, -d - 0.190, 0.040 - b), (-0.05, 0, -0.20), (0.06, 0.12, -0.07)), None, e)                        # hollow cheeks
    S.cut(cut(lambda a, b, d: most(-0.012 - a, d - 0.016 - 0.10 * b, -d - 0.036 + 0.10 * b, 0.016 - b, b - 0.092), (-0.015, 0, -0.04), (0.08, 0.10, 0.03)), None, e)                      # eye sockets
    S.add(cut(lambda a, b, d: most(a - 0.052 + 0.42 * b, d - 0.052 - 0.16 * b, 0.014 + 0.12 * b - d - 0.25 * (a - 0.03), b - 0.104, -a - 0.05), (-0.05, 0, 0.0), (0.06, 0.11, 0.075)), skin, e)      # brows, meeting in a frown
    S.add(cut(lambda a, b, d: most(a - 0.012 + 0.30 * np.abs(b - 0.050), np.abs(d + 0.008) + 0.36 * np.abs(b - 0.050) - 0.016, np.abs(b - 0.050) - 0.034), (-0.02, 0, -0.03), (0.02, 0.09, 0.02)), skin)         # eyes, as lozenges
    S.add(cut(lambda a, b, d: most(np.abs(d + 0.030 - 0.05 * b) - 0.0045, np.abs(b - 0.052) - 0.034, a - 0.024 + 0.25 * b, -a - 0.02), (-0.02, 0, -0.04), (0.03, 0.09, -0.015)), skin)                           # lower lids
    S.add(cut(lambda a, b, d: most(0.60 * (a - np.interp(d, [-0.080, 0.030], [0.092, 0.040]) + 1.55 * b), b - np.interp(d, [-0.080, 0.030], [0.030, 0.013]), d - 0.034, -0.082 - d + 0.35 * (a - 0.05), -a), (0, 0, -0.10), (0.10, 0.04, 0.04)), skin)      # nose, a wedge
    S.add(cut(lambda a, b, d: most(0.75 * (a - 0.030 - 0.014 * lips + 0.55 * b + 1.1 * np.abs(d + 0.130 - 0.013 * lips)), b - 0.043, np.abs(d + 0.130 - 0.013 * lips) - 0.013 * lips, -a), (0, 0, -0.14), (0.05, 0.05, -0.09)), skin)          # lips, two ridges with a hard line between
    S.add(cut(lambda a, b, d: most(0.75 * (a - 0.030 - 0.012 * lips + 0.55 * b + 0.9 * np.abs(d + 0.131 + 0.012 * lips)), b - 0.035, np.abs(d + 0.131 + 0.012 * lips) - 0.012 * lips, -a), (0, 0, -0.17), (0.05, 0.04, -0.12)), skin)
    S.cut(cut(lambda a, b, d: most(np.abs(d + 0.1305 + 0.10 * b) - 0.0045, b - 0.050, 0.012 - a), (0.01, 0, -0.14), (0.06, 0.06, -0.12)), None)
    S.add(cut(lambda a, b, d: most(a - 0.040 + 0.30 * b * (jaw == 0), b - 0.040 - jaw * 0.8, 0.8 * (d + 0.168) + 0.45 * (a - 0.030), -d - 0.232 + 0.4 * jaw, -a - 0.05), (-0.05, 0, -0.235), (0.045, 0.09, -0.155)), skin, e)                          # square chin
    S.add(cut(lambda a, b, d: most(np.abs(a + 0.105) - 0.026 + 0.15 * d, b - 0.126, 0.09 - b, np.abs(d + 0.030) - 0.045), (-0.14, 0, -0.08), (-0.07, 0.13, 0.02)), skin)                  # ears
    return S


# ---------------------------------------------------------------- the classic corners

def scarab(S):
    foot(S, 0.24, -0.03, 0.26); S.tint(ring((-0.03, 0, 0.20), 0.2, 0.05), RUST)
    S.add(drum((-0.03, 0), 0.165, 0.2, 1.98)).add(lathe((-0.03, 0), [(0.17, 1.80), (0.205, 1.83), (0.205, 1.92), (0.17, 1.97), (0.12, 2.02)]))
    for z in (1.60, 1.70): S.add(ring((-0.03, 0, z), 0.168, 0.030), STONE, 0.01)
    S.add(ring((-0.03, 0, 1.65), 0.172, 0.012), RUST); S.add(ball((-0.02, 0, 2.02), (0.075, 0.045, 0.035)), COPPER)
    c = 0.115
    S.add(ball((c, 0, 0.98), (0.105, 0.125, 0.30)), BONE, 0.01)                                              # wing cases
    S.cut(block((c + 0.12, 0, 0.94), (0.05, 0.004, 0.24)), None, 0.006)
    S.cut(ring((c + 0.02, 0, 1.115), 0.115, 0.007), None, 0.004)
    S.add(ball((c + 0.005, 0, 1.235), (0.085, 0.098, 0.075)), BONE, 0.012).add(ball((c + 0.015, 0, 1.335), (0.052, 0.055, 0.045)), STONE, 0.012)
    S.add(limb((c + 0.05, 0.02, 1.36), (c + 0.05, 0.075, 1.43), 0.012, 0.007), RUST)
    for z, up in ((1.19, 0.10), (1.00, 0.02), (0.84, -0.09)):                                                # legs
        S.add(limb((c + 0.02, 0.10, z), (c - 0.02, 0.185, z + up * 0.6), 0.016, 0.012), RUST); S.add(limb((c - 0.02, 0.185, z + up * 0.6), (c - 0.09, 0.205, z + up * 1.5), 0.012, 0.008), RUST)
    S.add(ring((c + 0.012, 0, 1.30), 0.150, 0.030, "f", lambda a: a > 0), STONE, 0.004).add(ring((c + 0.03, 0, 1.30), 0.150, 0.012, "f", lambda a: a > 0), RUST)                       # arch above
    S.add(ring((c + 0.018, 0, 0.74), 0.150, 0.032, "f", lambda a: a < 0), BONE, 0.004)                       # crescent below
    S.add(ball((c + 0.055, 0, 0.60), 0.042), COPPER, 0.006)


def projector(S):
    S.add(square(-0.12, 0.155, 0, 2.0)).add(square(-0.12, 0.185, 0, 0.46)).cut(square(-0.12, 0.4, 0.452, 0.462)).add(square(-0.12, 0.18, 1.86, 2.0)).add(square(-0.12, 0.172, 1.80, 1.87))
    for t in (0.085, 0.155): S.cut(wall(t - 0.007, t + 0.007, 0.055, 0.1, 0.52, 1.78))
    S.add(wall(-0.06, 0.12, 0.02, 0.098, 1.45, 1.79), RUST, 0.01)                                            # bracket
    S.add(limb((0.06, 0.09, 1.74), (0.17, 0.155, 1.82), 0.040, 0.012), RUST, 0.02).add(limb((0.06, 0.07, 1.50), (0.16, 0.11, 1.42), 0.036, 0.012), RUST, 0.02)
    S.add(tube((0.14, 0, 1.62), 0.115, 0.11), RUST, 0.012).cut(tube((0.27, 0, 1.62), 0.086, 0.06), BLACK)
    S.add(ring((0.245, 0, 1.62), 0.100, 0.017, "f"), COPPER).add(ball((0.195, 0, 1.62), (0.045, 0.082, 0.082)), BONE)
    f, s = on_wall(0.035, 0.068); S.add(lathe((f, s), [(0.054, 0.44), (0.058, 0.56), (0.048, 0.70), (0.028, 0.83), (0.004, 0.92)]), BONE)
    f, s = on_wall(0.03, 0.095); S.add(ball((f, s, 0.24), 0.068), BONE)


def skyline(S):
    S.add(square(-0.13, 0.165, 0, 2.0)).add(square(-0.13, 0.215, 0, 0.09)).add(square(-0.13, 0.195, 0.05, 0.42))
    S.add(block((0.03, 0, 0.23), (0.10, 0.115, 0.185))).add(tube((0.13, 0, 0.23), 0.088, 0.022), DARK).add(ball((0.135, 0, 0.23), (0.045, 0.070, 0.070)), COPPER)
    for t, w, z in ((0.10, 0.052, 0.66), (0.115, 0.038, 0.84), (0.125, 0.023, 0.98)): S.add(wall(t - w - 0.06, t + w - 0.06, -0.05, 0.080 + w * 0.6, 0.3, z))          # little towers
    S.cut(wall(-0.055, 0.16, 0.055, 0.2, 1.04, 1.26), DARK)
    for k in range(3):                                                                                        # three lit tiers
        z = 1.40 + k * 0.205; S.add(square(-0.13, 0.195, z, z + 0.155, 0.02), AMBER)
        for t in (-0.04, 0.03, 0.10, 0.17, 0.24): S.add(wall(t - 0.005, t + 0.005, -0.03, 0.110, z, z + 0.155, 0.002), STONE)
        S.add(square(-0.13, 0.225, z + 0.148, z + 0.182, 0.008)); S.add(limb((0.12, 0, z + 0.165), (0.205, 0, z + 0.205), 0.018, 0.010), STONE, 0.01)
    S.add(square(-0.13, 0.215, 1.345, 1.40, 0.008)).add(square(-0.13, 0.19, 1.30, 1.35, 0.008))


def boiler(S):
    c = (0.09, 0); S.add(square(-0.15, 0.14, 0, 2.0)).add(drum(c, 0.150, 0.05, 1.62), DARK).add(drum(c, 0.160, 1.10, 1.60, 14, 0.010), BONE)
    S.add(drum(c, 0.155, 0.60, 0.85), BONE).add(drum(c, 0.222, 1.55, 1.64, round_=0.012)).add(drum(c, 0.19, 1.63, 1.67, round_=0.012))
    def band(z0, z1, r): S.add(both(drum(c, r * 1.05, z0, z1, round_=0.012), square(c[0], r * 0.88, z0, z1, 0.01)))
    band(0.95, 1.13, 0.235); band(0.38, 0.60, 0.250); band(0.0, 0.25, 0.250)
    for z0, z1 in ((0.25, 0.38), (0.60, 0.95), (1.08, 1.20)):
        for a in (0, 52): S.add(block((c[0] + 0.172 * math.cos(math.radians(a)), 0.172 * math.sin(math.radians(a)), (z0 + z1) / 2), (0.018, 0.036, (z1 - z0) / 2 + 0.02), 0.008, yaw=a), COPPER)
    S.add(tube((-0.02, 0, 1.86), 0.125, 0.19, round_=0.02)).cut(tube((0.2, 0, 1.86), 0.098, 0.07), BLACK)          # the pipe on top
    for z in (-0.06, -0.03, 0, 0.03, 0.06): S.add(block((0.14, 0, 1.86 + z), (0.012, math.sqrt(0.0098 - z * z), 0.009), 0.003), RUST)


def ringed(S):
    c = (-0.045, 0); S.add(drum(c, 0.165, 0, 1.94, 16, 0.030)).add(drum(c, 0.150, 1.90, 2.0)).add(square(-0.14, 0.13, 0, 2.0))
    for z in (0.045, 0.49, 0.94, 1.39, 1.86): S.add(ring((*c, z), 0.168, 0.021), COPPER).add(ring((*c, z + 0.030), 0.160, 0.012), RUST)


def clustered(S):
    S.add(square(-0.13, 0.110, 0, 2.0)); S.add(drum((0.02, 0), 0.052, 0, 1.985)); S.add(square(-0.10, 0.130, 0, 0.09)).add(square(-0.10, 0.130, 1.90, 2.0))
    for t, n in ((0.040, 0.034), (0.092, 0.018)): S.add(drum(on_wall(t, n), 0.030, 0, 1.97))
    S.add(wall(0.135, 0.265, -0.03, 0.024, 0.06, 1.90)); S.cut(wall(0.155, 0.247, 0.002, 0.06, 0.12, 1.84), None)
    S.add(wall(0.155, 0.247, -0.02, 0.012, 0.12, 1.84, 0.001), AMBER)
    for k in range(5): z = 0.12 + k * 0.43; S.add(wall(0.145, 0.257, -0.02, 0.030, z - 0.022, z + 0.022), STONE)


def pier(S):
    S.add(square(-0.16, 0.150, 0, 2.0))
    for t, w, n in ((0.05, 0.050, 0.060), (0.155, 0.040, 0.050), (0.25, 0.040, 0.040), (0.345, 0.035, 0.028)): S.add(wall(t - w, t + w, -0.05, n, 0, 1.985 - t * 0.1, 0.006))
    for t in (0.105, 0.205, 0.30): S.cut(wall(t - 0.010, t + 0.010, 0.0, 0.1, 0.3, 2.1), None)
    S.add(square(-0.10, 0.165, 0, 0.30, 0.012)).cut(both(square(-0.10, 0.2, 0.27, 0.34), wall(-0.2, 0.0, 0, 0.0001, 0.27, 0.34)), None)
    for t in (0.17, 0.335): S.add(wall(t - 0.058, t + 0.058, -0.05, 0.095, 0, 0.36, 0.016)); S.add(wall(t - 0.075, t + 0.075, -0.05, 0.105, 0, 0.16, 0.012))
    for t in (0.17, 0.335):                                                                                    # needles
        a = ((0.062 - t) * Q, (0.062 + t) * Q); S.add(limb((*a, 0.3), (*a, 1.12), 0.024, 0.007), BONE)


# ---------------------------------------------------------------- new corners, in the same spirit

def feathers(S, t0, t1, z0, z1, rows, mat=STONE, n0=0.0, tip=0.12):
    """A wing lying back along the walls: long feathers side by side, the outer ones longer, under rows of short ones."""
    n = 7
    for i in range(n):
        q = i / (n - 1); t = mixed(t0, t1, q); low = mixed(z0 + tip, z0, q ** 0.8); w = (t1 - t0) / n * 0.62; out = n0 + 0.050 - 0.016 * q + 0.006 * (i % 2)
        S.add(wall(t - w, t + w, -0.04, out, low, mixed(z1 - 0.10, z1, math.sin(q * math.pi * 0.62)), min(w * 0.9, 0.02)), mat)
        S.cut(wall(t - 0.0025, t + 0.0025, out - 0.004, out + 0.03, low + 0.05, z1), None)
    for r in range(rows):
        for i in range(n - 1):
            t = mixed(t0, t1, (i + 0.5 * (r % 2) + 0.25) / (n - 1)); z = z1 - 0.10 - r * 0.115
            S.add(ball(((n0 + 0.050 + 0.008 * r - t) * Q, (n0 + 0.050 + 0.008 * r + t) * Q, z), (0.030, 0.034, 0.085), yaw=45), mat, 0.004)


def eagle(S):
    S.add(square(-0.14, 0.150, 0, 2.0)); S.add(square(-0.03, 0.215, 0, 0.12)).add(square(-0.03, 0.197, 0.1, 0.30)).add(square(-0.03, 0.180, 0.28, 0.46))
    for t in (0.03, 0.08, 0.13): S.cut(wall(t - 0.006, t + 0.006, 0.02, 0.25, 0.32, 0.44), None)
    feathers(S, 0.03, 0.36, 0.46, 1.95, 4, n0=0.045)
    # The body from the side, as a bird's: a deep chest in two halves, and under it the belly, drawn in toward the column
    zs = [0.78, 0.90, 0.99, 1.08, 1.16, 1.22, 1.29, 1.40, 1.52, 1.64]; at = lambda z, q: np.interp(z, zs, q)
    mid, deep, wide = [0.0, 0.0, -0.005, 0.0, 0.006, 0.036, 0.070, 0.074, 0.070, 0.085], [0.108, 0.104, 0.094, 0.096, 0.104, 0.136, 0.172, 0.170, 0.125, 0.090], [0.112, 0.110, 0.100, 0.102, 0.112, 0.150, 0.200, 0.208, 0.150, 0.088]
    def body(f, s, z):
        x, y = (f - at(z, mid)) / at(z, deep), s / at(z, wide); cut = 0.16 * np.clip(1 - np.abs(y) * 5, 0, 1) * (x > 0) * np.interp(z, [1.18, 1.25, 1.42, 1.52], [0, 1, 1, 0]); return np.maximum((norm(x, y) - 1 + cut) * 0.075, np.maximum(0.78 - z, z - 1.64))
    S.add((body, [(-0.2, 0.28), (-0.25, 0.25), (0.78, 1.64)]), STONE, 0.02)
    for r in range(6):                                                                                       # feathers on the two halves of the chest, none on the belly
        for i in range(5):
            a = math.radians(14 + (i + 0.5 * (r % 2)) * 20); z = 1.53 - r * 0.052; S.add(ball((at(z, mid) + 0.985 * at(z, deep) * math.cos(a), 0.985 * at(z, wide) * math.sin(a), z), (0.016, 0.029, 0.040), yaw=math.degrees(a)), STONE, 0.003)
    S.add(limb((0.09, 0, 1.40), (0.135, 0, 1.66), 0.100, 0.082), STONE, 0.05).add(ball((0.150, 0, 1.72), (0.105, 0.083, 0.088)), STONE, 0.03)              # neck and head
    for a, b, ra, rb in (((0.215, 0, 1.730), (0.290, 0, 1.732), 0.044, 0.037), ((0.290, 0, 1.732), (0.342, 0, 1.706), 0.037, 0.027), ((0.342, 0, 1.706), (0.358, 0, 1.664), 0.027, 0.016), ((0.358, 0, 1.664), (0.349, 0, 1.632), 0.016, 0.003)): S.add(limb(a, b, ra, rb), STONE, 0.004)      # a hooked beak
    S.add(limb((0.215, 0, 1.690), (0.300, 0, 1.682), 0.030, 0.014), STONE, 0.003)
    S.cut(both(limb((0.335, 0.0, 1.690), (0.200, 0.0, 1.700), 0.0035), block((0.27, 0.05, 1.69), (0.09, 0.042, 0.03))), BLACK, 0.003)
    S.cut(ball((0.215, 0.076, 1.735), (0.028, 0.022, 0.016)), BLACK, 0.006).add(ball((0.207, 0.064, 1.733), 0.013), STONE).add(limb((0.255, 0.030, 1.762), (0.165, 0.083, 1.765), 0.015, 0.010), STONE, 0.004)
    S.add(drum((0.005, 0), 0.128, 0.44, 0.97, 14, 0.016, r1=0.112), STONE, 0.030).add(drum((0.005, 0), 0.146, 0.44, 0.505, round_=0.012), STONE)       # the column it grows out of


def herald(S):
    S.add(square(-0.14, 0.145, 0, 2.0)); foot(S, 0.225, -0.03, 0.20); S.add(drum((-0.03, 0), 0.155, 0.15, 1.10, 12, 0.022))
    for k in range(4): S.add(square(-0.10, 0.140 + k * 0.028, 1.07 + k * 0.054, 1.127 + k * 0.054, 0.006))   # stepped capital, up to the chin
    S.add(limb((0.0, 0, 1.22), (0.05, 0, 1.40), 0.115, 0.080), STONE, 0.03)
    head(S, (0.180, 0, 1.52), 1.12, lips=0.45)
    S.add(both(gem((0.045, 0, 1.60), (0.225, 0.178, 0.235)), block((0.05, 0, 1.745), (0.4, 0.4, 0.170), 0.004, pitch=8)), STONE, 0.004)          # helmet
    S.add(both(gem((0.045, 0, 1.60), (0.242, 0.194, 0.250)), block((0.05, 0, 1.592), (0.4, 0.4, 0.020), 0.004, pitch=8)), STONE)
    S.add(both(ball((0.045, 0, 1.60), (0.260, 0.5, 0.300)), block((0.05, 0, 1.80), (0.4, 0.020, 0.20), 0.006)), STONE)                            # its ridge
    S.add(gem((0.262, 0, 1.655), (0.022, 0.030, 0.045), 6), STONE)
    for i, (z, l) in enumerate(((1.66, 0.22), (1.725, 0.29), (1.79, 0.36), (1.855, 0.40))):                    # wings of the helmet
        a = 0.075; S.add(bar(((a - 0.075) * Q, (a + 0.135) * Q, z - 0.045), ((0.055 - l) * Q, (0.055 + l) * Q, z + 0.055), 0.036, 0.010, 0.8), STONE)


def sentinel(S):
    S.add(square(-0.14, 0.150, 0, 2.0)); S.add(square(-0.09, 0.215, 0, 0.13)).add(square(-0.09, 0.190, 0.11, 0.25)).add(square(-0.09, 0.165, 0.23, 0.36))
    robe = lambda z: np.interp(z, [0.34, 0.62, 1.06, 1.33, 1.52], [0.170, 0.152, 0.138, 0.150, 0.162]); front = lambda z: 0.01 + robe(z) / 1.08
    def pleats(f, s, z):
        a = np.arctan2(s, f - 0.01); return norm((f - 0.01) * 1.08, s) - robe(z) + 0.016 * np.abs(2 * ((a * 9 / math.pi) % 1) - 1) * np.clip((1.26 - z) * 6, 0.45, 1)
    S.add(((lambda f, s, z: np.maximum(pleats(f, s, z) * 0.85, np.maximum(0.34 - z, z - 1.56))), [(-0.2, 0.2), (-0.2, 0.2), (0.34, 1.56)]), STONE)
    S.add(gem((0.0, 0, 1.515), (0.120, 0.214, 0.092), 10), STONE, 0.012)                                         # shoulders
    S.add(bar((0.015, 0.178, 1.530), (0.050, 0.182, 1.150), 0.056, 0.052, 1.1), STONE, 0.010).add(bar((0.030, 0.205, 1.215), (0.165, 0.038, 1.092), 0.047, 0.034), STONE, 0.006)
    S.add(gem((0.172, 0.022, 1.095), (0.030, 0.034, 0.042), 8), STONE, 0.004)                                  # hands on a sword that stands before the robe
    S.add(limb((0.166, 0, 1.10), (0.156, 0, 1.225), 0.013, 0.011), RUST).add(ball((0.153, 0, 1.240), (0.019, 0.019, 0.024)), COPPER)
    S.add(block((0.152, 0, 1.030), (0.017, 0.088, 0.013), 0.004), COPPER)
    def blade(f, s, z): return np.maximum(np.maximum(np.abs(f - front(z) - 0.008) - 0.017 + 0.28 * np.abs(s), np.abs(s) - np.interp(z, [0.355, 0.43, 1.03], [0.004, 0.026, 0.031])), np.maximum(0.355 - z, z - 1.035)) * 0.9
    S.add((blade, [(0.1, 0.22), (-0.04, 0.04), (0.355, 1.035)]), RUST)
    # The head, a seventh of its height. The hood falls in bands to the shoulders
    c, k = np.array((0.085, 0, 1.775)), 0.52; at = lambda f, s, z: tuple(c + k * np.array((f, s, z))); by = lambda *q: tuple(k * v for v in q)
    S.add(limb((0.0, 0, 1.54), (0.030, 0, 1.70), 0.056, 0.050), STONE, 0.02); head(S, tuple(c), k * 1.04, jaw=0.034)
    S.add(both(gem(at(-0.137, 0, 0.049), by(0.183, 0.183, 0.232)), block(at(-0.228, 0, 0.098), by(0.165, 0.49, 0.232), 0.006, pitch=-10)), STONE, 0.004)
    S.add(both(gem(at(-0.137, 0, 0.073), by(0.201, 0.165, 0.226)), block(at(-0.076, 0, 0.226), by(0.244, 0.244, 0.104), 0.006, pitch=-12)), STONE, 0.004)
    for i in range(6): S.add(block(at(-0.094 - i * 0.007, 0.146 + i * 0.009, -0.012 - i * 0.055), by(0.061, 0.037, 0.023), 0.004, roll=-8), STONE)
    S.add(block(at(0.040, 0, 0.177), by(0.015, 0.024, 0.061), 0.004, pitch=-14), STONE)


def winged(S):
    S.add(square(-0.14, 0.145, 0, 2.0)); foot(S, 0.225, -0.03, 0.22); S.add(drum((-0.03, 0), 0.160, 0.18, 1.22, 14, 0.026, r1=0.135))
    S.add(ring((-0.03, 0, 1.20), 0.140, 0.022), COPPER).add(ring((-0.03, 0, 0.26), 0.165, 0.018), COPPER)
    S.add(ball((0.0, 0, 1.36), (0.150, 0.145, 0.120)), STONE, 0.01)
    for a in range(-90, 91, 20):                                                                              # a sun between them
        y, z = math.cos(math.radians(a)), math.sin(math.radians(a)); S.add(limb((0.135, 0.07 * y, 1.40 + 0.07 * z), (0.135, 0.150 * y, 1.40 + 0.150 * z), 0.016, 0.006), COPPER)
    S.add(tube((0.13, 0, 1.40), 0.092, 0.035, round_=0.012), RUST).add(ring((0.165, 0, 1.40), 0.080, 0.013, "f"), COPPER).add(ball((0.150, 0, 1.40), (0.040, 0.066, 0.066)), AMBER)
    for i in range(6):                                                                                        # half-moon wings
        t0, t1 = 0.12, 0.40 - 0.006 * i * i; z = 1.50 - i * 0.036; S.add(wall(t0, t1, -0.04, 0.090 - 0.008 * i, z - 0.021, z + 0.021, 0.010), BONE if i % 2 else STONE)
    S.add(wall(0.06, 0.42, -0.04, 0.100, 1.515, 1.555, 0.010), COPPER)
    for i in range(5):                                                                                        # lotus
        a = math.radians(i * 36); f, s = math.cos(a), math.sin(a); S.add(limb((0.0 + 0.075 * f, 0.075 * s, 1.44), (0.0 + 0.158 * f, 0.158 * s, 1.72), 0.030, 0.022), BONE, 0.006)
        S.add(limb((0.0 + 0.160 * f, 0.160 * s, 1.71), (0.0 + 0.195 * f, 0.195 * s, 1.76), 0.023, 0.009), BONE, 0.006)
    S.add(lathe((0.0, 0), [(0.07, 1.42), (0.09, 1.55), (0.14, 1.76), (0.15, 1.78)]), RUST)
    S.add(square(-0.05, 0.150, 1.77, 1.83)).add(square(-0.05, 0.175, 1.82, 1.90)).add(square(-0.05, 0.155, 1.89, 2.0)).add(lathe((0.0, 0), [(0.09, 1.98), (0.085, 2.03), (0.04, 2.075), (0.0, 2.09)]), COPPER)


# ---------------------------------------------------------------- not on corners: here f is out from the wall

def speaker(S):
    """Shaped like a loudspeaker, whatever it is: a copper funnel that looks straight out of its niche, with a cap in the middle. Below, where the channel ends, a grooved pedestal with a button."""
    z0, back = 1.48, 0.062                                # its rim lies this deep, flush with the round hole it sits in
    S.add(tube((-0.080 - back / 2, 0, z0), 0.322, 0.080 - back / 2, round_=0.001), COPPER)
    def funnel(f, s, z):
        r, a = norm(s, z - z0), np.arctan2(z - z0, s); return np.maximum((r - np.interp(f + back, [-0.078, -0.064, -0.030, -0.006, 0.02], [0.166, 0.186, 0.250, 0.300, 0.312]) - 0.004 * np.cos(a * 24)) * 0.6, -0.078 - back - f)
    S.cut((funnel, [(-0.078 - back, 0.03), (-0.33, 0.33), (z0 - 0.33, z0 + 0.33)]), COPPER); S.tint(tube((-0.078 - back, 0, z0), 0.176, 0.014), BLACK)
    S.add(ball((-0.080 - back, 0, z0), (0.056, 0.128, 0.128)), RUST)
    # The pedestal
    S.add(block((0.0, 0, 0.335), (0.082, 0.200, 0.165), 0.008), STONE).add(block((-0.02, 0, 0.500), (0.072, 0.175, 0.035), 0.008), STONE).add(block((0.0, 0, 0.180), (0.094, 0.212, 0.014), 0.005), STONE)
    for y in (0.035, 0.090, 0.145): S.cut(block((0.085, y, 0.46), (0.030, 0.014, 0.10 if y < 0.12 else 0.255), 0.003), BLACK)
    for y in (0.0, 0.0625, 0.1175, 0.175): S.add(both(block((0.066, y, 0.43), (0.026, 0.011, 0.075 if y < 0.12 else 0.235), 0.004), block((0, 0, 0.36), (0.3, 0.3, 0.150), 0.004)), BONE)
    S.cut(tube((0.095, 0, 0.275), 0.066, 0.020), DARK, 0.004).add(ball((0.078, 0, 0.275), (0.036, 0.050, 0.050)), AMBER).add(ring((0.080, 0, 0.275), 0.058, 0.008, "f"), COPPER)
    # and its base on the ground
    S.add(block((-0.01, 0, 0.13), (0.070, 0.165, 0.06), 0.008), STONE).add(block((0.02, 0, 0.045), (0.078, 0.262, 0.050), 0.036), STONE)


def cable(S):
    """A coiled cable between two insulators, for a corner that turns inward. f: out of that corner."""
    S.add(limb((0.030, 0, 0.62), (0.030, 0, 1.72), 0.014), DARK)
    for k in range(26): S.add(ring((0.030, 0, 0.66 + k * 0.040), 0.024, 0.011), RUST if k % 5 else COPPER)
    for z in (0.58, 1.74): S.add(lathe((0.030, 0), [(0.03, z - 0.07), (0.058, z - 0.04), (0.066, z), (0.058, z + 0.04), (0.03, z + 0.07)]), BONE)
    for z in (0.50, 1.82): S.add(drum((0.02, 0), 0.040, z - 0.025, z + 0.025), COPPER)


def gate_pier(S):
    """Stands across the wall's line, s along it. The left one; the right one is its mirror image."""
    c = (0, 0); body = lambda k, z0, z1, r=0.012: both(block((0, 0, (z0 + z1) / 2), (0.21 * k, 0.32 * k, (z1 - z0) / 2), r), drum(c, 0.345 * k, z0, z1, round_=r))
    S.add(body(1.0, 0, 1.80), STONE)
    for y in (0.045, 0.135, 0.225):
        for f in (0.225,): S.cut(limb((f, y, 0.0), (f, y, 1.9), 0.026), None, 0.006).cut(limb((-f, y, 0.0), (-f, y, 1.9), 0.026), None, 0.006)
    for z in (0.30, 0.98, 1.60):
        for d in ((-0.045, 0, 0.045) if z != 0.98 else (0,)): S.add(body(1.055, z + d - 0.014, z + d + 0.014, 0.008), DARK)
    S.add(body(1.10, 0, 0.12))


def gate_span(S):
    """Half of the beam over the gate, 2 m from its middle at s = 0 to past the pier at s = 1.5, with ribs over the pier and a comb in the middle."""
    S.add(block((0, 0.92, 1.925), (0.15, 0.92, 0.075), 0.010)).add(block((0, 0.92, 1.985), (0.19, 0.92, 0.030), 0.008)).add(block((0, 0.92, 1.86), (0.12, 0.92, 0.040), 0.008))
    for k in range(5): y = 1.18 + k * 0.145; S.add(block((0, y, 2.035), (0.215, 0.038, 0.055), 0.010)).add(block((0, y, 2.075), (0.17, 0.022, 0.030), 0.008), DARK)
    S.add(block((0, 0, 1.955), (0.235, 0.27, 0.105), 0.012)).add(block((0, 0, 1.90), (0.225, 0.19, 0.10), 0.012))
    for k in range(5): S.add(block((0, k * 0.055, 2.065), (0.215, 0.014, 0.026), 0.005), DARK)
    for k in range(4): S.cut(block((0.24, 0.027 + k * 0.052, 1.88), (0.035, 0.010, 0.14), 0.004), None).cut(block((-0.24, 0.027 + k * 0.052, 1.88), (0.035, 0.010, 0.14), 0.004), None)


SOFT = {"eagle": 0.011, "herald": 0.004, "sentinel": 0.006, "scarab": 0.010, "ringed": 0.020, "winged": 0.016, "speaker": 0.0, "boiler": 0.008, "gate_pier": 0.020, "cable": 0.010}
FINER = {"sentinel": 0.5, "herald": 0.65, "speaker": 0.7, "eagle": 0.8}                                 # sculpted with smaller steps than the rest
HARD = {"herald": 50, "sentinel": 50}                     # edges steeper than this, in degrees, are not smoothed over
CLOSER = {"sentinel": (1.64, 1.9), "herald": (1.24, 1.35), "eagle": (1.62, 1.5)}                     # above this height there is a face, that gets so many times the room on the maps
C = ((-0.32, 0, 0), (0.56, 0.46, 2.20))                   # room for a corner
#            maker, space, same left and right?, turned by 45 degrees onto a corner?
SCULPTS = {
    "scarab": (scarab, C, True, True), "projector": (projector, C, True, True), "skyline": (skyline, C, True, True), "boiler": (boiler, C, True, True),
    "ringed": (ringed, C, True, True), "clustered": (clustered, C, True, True), "pier": (pier, C, True, True),
    "eagle": (eagle, C, True, True), "herald": (herald, C, True, True), "sentinel": (sentinel, C, True, True), "winged": (winged, C, True, True),
    "speaker": (speaker, ((-0.170, 0, 0), (0.13, 0.36, 1.85)), True, False), "cable": (cable, ((-0.03, 0, 0.4), (0.13, 0.1, 1.9)), True, False),
    "gate_pier": (gate_pier, ((-0.27, 0, 0), (0.27, 0.40, 1.84)), True, False), "gate_span": (gate_span, ((-0.27, 0, 1.70), (0.27, 1.90, 2.14)), True, False),
}


def surface(d, lo, step):
    """Surface nets: one point in every cube the surface runs through, one square over every edge it crosses."""
    inside = d < 0; count = np.zeros(tuple(n - 1 for n in d.shape), np.int8); cuts = [slice(None, -1), slice(1, None)]
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): count += inside[cuts[a], cuts[b], cuts[c]]
    cell = np.argwhere((count > 0) & (count < 8)); number = np.full(count.shape, -1, np.int64); number[tuple(cell.T)] = np.arange(len(cell))
    total, hits = np.zeros((len(cell), 3)), np.zeros(len(cell)); i, j, k = cell.T
    corners = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    for p in corners:
        for ax in range(3):
            if p[ax]: continue
            q = list(p); q[ax] = 1; u, v = d[i + p[0], j + p[1], k + p[2]], d[i + q[0], j + q[1], k + q[2]]; m = (u < 0) != (v < 0)
            t = np.where(m, u / np.where(m, u - v, 1), 0); at = np.tile(np.array(p, float), (len(cell), 1)); at[:, ax] = t; total[m] += at[m]; hits[m] += 1
    points = lo + (cell + total / hits[:, None]) * step; quads = []
    for ax in range(3):
        o1, o2 = (ax + 1) % 3, (ax + 2) % 3; a = np.moveaxis(inside, ax, 0); m = np.moveaxis(a[:-1] != a[1:], 0, ax)
        e = np.argwhere(m); e = e[(e[:, o1] > 0) & (e[:, o2] > 0) & (e[:, o1] < d.shape[o1] - 1) & (e[:, o2] < d.shape[o2] - 1)]
        def at(p, q): c = e.copy(); c[:, o1] -= p; c[:, o2] -= q; return number[tuple(c.T)]
        quad = np.stack([at(1, 1), at(0, 1), at(0, 0), at(1, 0)], 1); out = ~inside[tuple(e.T)]; quad[out] = quad[out][:, ::-1]; quads.append(quad)
    return points, np.concatenate(quads), cell


def sculpt(name, step=0.006, soft=0.0):
    """Points, squares and the material of every point. soft: evens out everything smaller than that, for the plain mesh."""
    make, (lo, hi), half, *_ = SCULPTS[name]; S = Sculpt(lo, hi, step, half); make(S)
    for ax, both_ in ((0, (0, -1)), (1, (0, -1)), (2, (0, -1))):                # close it at the edge of its space
        for e in both_:
            if ax == 1 and half and e == 0: continue
            i = [slice(None)] * 3; i[ax] = e; S.d[tuple(i)] = np.maximum(S.d[tuple(i)], step * 0.5)
    if soft:
        n = max(1, round(soft / step)); k = np.convolve(np.ones(2 * n + 1), np.ones(2 * n + 1)); k /= k.sum(); S.d = np.clip(S.d, -0.05, 0.05)
        for ax in range(3): p = np.pad(S.d, [(2 * n, 2 * n) if i == ax else (0, 0) for i in range(3)], "edge"); S.d = sum(w * np.take(p, range(i, i + S.d.shape[ax]), axis=ax) for i, w in enumerate(k)).astype(np.float32)
    p, q, cell = surface(S.d, S.lo, step); return p, q, S.mat[tuple(cell.T)]
