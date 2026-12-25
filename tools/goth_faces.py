"""The wall faces of the gothic concrete and red brick tiles, painted out of formulas: a height for every point, and from that its normals, shadows, dirt and wear.

A face is 1 m wide (a few are wider) and 2 m high, seen from the front: u runs to the right from -0.5, v up from the floor. Heights are in
meters from the front plane of the wall, inward negative. RELIEF is the coarse shape, which the meshes have too; the rest only shows in the maps.
Every face has the same noise along its left and right edges, and that repeats every meter, so any two fit side by side.
"""
import functools, math, os
import numpy as np

SET = os.environ.get("GOTH_SET", "goth_conc")                          # which of the two tile-sets to make: this or red_brick
PPM, FINE = {"goth_conc": 192, "red_brick": 384}[SET], 2                # pixels a meter on its maps, and how much finer they are worked out
N = PPM * FINE
TAU = math.tau

CONCRETE, PALE, DEEP = (101, 100, 93), (138, 135, 124), (69, 68, 64)
PLASTER, PLASTER_PALE, PLASTER_DEEP = (88, 88, 86), (117, 117, 113), (59, 59, 57)
# How bright each material is, from the floor up to the coping. Fitted so that in the game, over a day from 9 AM to 3 PM and on both sides in view,
# the walls are as bright and of the same color as the "nec" walls of the classic games at that height
HEIGHTS = 0.13 + 0.195 * np.arange(9)
LIGHT = {"outside": [(0.76, 0.77, 0.83), (0.75, 0.77, 0.82), (0.80, 0.81, 0.87), (0.83, 0.83, 0.90), (0.80, 0.81, 0.87), (0.78, 0.79, 0.85), (0.77, 0.78, 0.83), (0.80, 0.80, 0.85), (0.87, 0.87, 0.91)],
         "brick": [(2.42, 2.17, 2.23), (1.37, 1.24, 1.29), (0.98, 0.78, 0.71), (0.90, 1.08, 1.25), (1.34, 1.27, 1.20), (1.35, 1.16, 1.06), (1.71, 1.45, 1.29), (1.98, 1.73, 1.62), (0.96, 1.07, 1.15)],
         "inside": [(2.69, 2.81, 3.11), (2.01, 2.05, 2.18), (1.64, 1.66, 1.73), (1.49, 1.50, 1.56), (1.41, 1.42, 1.47), (1.31, 1.32, 1.38), (1.33, 1.34, 1.40), (1.26, 1.27, 1.33), (1.08, 1.10, 1.14)]}
LIGHT["upper"] = [(1.30, 1.21, 1.15)] * 4 + LIGHT["brick"][4:]           # brick all the way down. From CUT up the same, as those parts share their maps
COPING = (0.88, 0.89, 0.94)              # the same on all walls. Also for the ornaments, and what has no height
RUST, RUST_DARK, SOOT, IRON = (184, 88, 34), (98, 50, 27), (28, 26, 23), (78, 78, 74)

# ---------------------------------------------------------------- coarse shapes: (u0, u1, v0, v1, height, width of its slope), one over the other

FAR = 9
BASE = [(-FAR, FAR, -FAR, FAR, -0.025, 0), (-FAR, FAR, -FAR, 0.38, -0.010, 0.015), (-FAR, FAR, -FAR, 0.20, 0.0, 0.012), (-FAR, FAR, 1.86, FAR, 0.0, 0.014)]
PANELS = BASE + [(-0.43, -0.06, 0.44, 1.78, -0.055, 0.020), (0.06, 0.43, 0.44, 1.78, -0.055, 0.020)]
PANEL = BASE + [(-0.30, 0.30, 0.4375, 1.75, -0.065, 0.024)]
SLIT = BASE + [(-0.40, -0.23, 0.46, 1.78, -0.050, 0.016), (0.23, 0.40, 0.46, 1.78, -0.050, 0.016), (-0.17, 0.17, 0.28, 1.82, -0.006, 0.012), (-0.055, 0.055, 0.42, 1.74, -0.065, 0.022)]
# A channel running down from a round hole, and a flat bar in the channel. The hole itself is cut out of the mesh: its middle, its radius
ALCOVE = BASE + [(-0.17, 0.17, 0.40, 1.30, -0.072, 0.014), (-0.062, 0.062, 0.40, 1.30, -0.040, 0.012)]
HOLE = (1.48, 0.318)
# A deep recess, and what is left of the timber in it, seen from the front: a whole plank, and one that is broken through
TIMBER = BASE + [(-0.30, 0.30, 0.4375, 1.75, -0.125, 0.012)]
PLANKS = [[(-0.288, 0.445), (-0.022, 0.445), (-0.030, 0.62), (-0.012, 0.79), (-0.040, 0.93), (-0.026, 1.08), (-0.056, 1.27), (-0.036, 1.44), (-0.048, 1.665), (-0.288, 1.665)],
          [(-0.012, 1.665), (-0.022, 1.50), (0.004, 1.32), (0.018, 1.17), (0.046, 1.00), (0.062, 1.18), (0.082, 1.29), (0.100, 1.16), (0.122, 1.24), (0.148, 1.10), (0.176, 0.93), (0.192, 1.09), (0.214, 1.20), (0.238, 1.06), (0.252, 1.16), (0.288, 1.10), (0.288, 1.665)],
          [(0.012, 0.445), (0.288, 0.445), (0.288, 0.70), (0.268, 0.83), (0.248, 0.69), (0.226, 0.63), (0.204, 0.76), (0.186, 0.66), (0.160, 0.60), (0.136, 0.71), (0.116, 0.64), (0.084, 0.76), (0.058, 0.91), (0.038, 0.74), (0.018, 0.62)]]
PLANK = (-0.046, 0.034)                                    # how deep its front lies, and how thick it is
FLAT = [(-FAR, FAR, -FAR, FAR, -0.020, 0), (-FAR, FAR, -FAR, 0.20, 0.0, 0.012), (-FAR, FAR, 1.86, FAR, 0.0, 0.014)]
BRICKS = [(-FAR, FAR, -FAR, FAR, -0.030, 0), (-FAR, FAR, -FAR, 0.55, -0.018, 0.012), (-FAR, FAR, -FAR, 0.30, 0.0, 0.014), (-FAR, FAR, 0.545, 0.625, 0.0, 0.016), (-FAR, FAR, 1.86, FAR, 0.0, 0.014)]
FRAMED = [(-0.37, 0.37, 0.27, 1.82, -0.004, 0.012), (-0.30, 0.30, 0.625, 1.75, -0.065, 0.024)]
BRICK_WINDOW = BRICKS + FRAMED
# Upper storeys: no plinth, only the rail that ran along the top of it. Above CUT, in the mortar between two rows of bricks, they are the same as the ground floor
RAIL = (0.545, 0.625)
UPPER = [(-FAR, FAR, -FAR, FAR, -0.030, 0), (-FAR, FAR, *RAIL, 0.0, 0.016), (-FAR, FAR, 1.86, FAR, 0.0, 0.014)]
UPPER_WINDOW = UPPER + FRAMED
CUT = 375 / 384
INSIDE = [(-FAR, FAR, -FAR, FAR, -0.012, 0), (-FAR, FAR, 1.86, FAR, 0.0, 0.012)]
NICHE = INSIDE + [(-0.30, 0.30, 0.4375, 1.75, -0.070, 0.075)]
SLIT_IN = INSIDE + [(-0.17, 0.17, 0.20, 1.80, 0.0, 0.012), (-0.055, 0.055, 0.34, 1.70, -0.060, 0.022)]
CURVE = BASE + [(-0.20, 0.20, 0.36, 1.86, -0.006, 0.016), (-0.09, 0.09, 0.46, 1.76, -0.075, 0.030)]
ROWS = [0.4375 + 0.1875 * k for k in range(8)]             # of window panes; a broken window is open from the third row up

# The round window: its middle, and what it is made of from the outside in, each a list of (radius, height). The cone behind the frame is no hole
ROUND = 1.08
RIM = ((0.655, -0.031), (0.650, 0.044), (0.622, 0.074), (0.585, 0.078), (0.556, 0.056), (0.548, 0.026))
FRAME = ((0.548, 0.026), (0.538, 0.052), (0.488, 0.052), (0.478, 0.018))
CONE = ((0.484, 0.018), (0.330, 0.008), (0.150, 0.003))
HUB = ((0.208, 0.158), (0.198, 0.200), (0.160, 0.200), (0.150, 0.172))          # held out from the wall by the spokes
PANE = ((0.153, 0.172), (0.0, 0.178))
SPOKES = [(0.195, 0.036, 0.190, 0.490, 0.072, 0.050, a, s) for a in range(4) for s in (-1, 1)]       # from radius, off the axis by, height; to radius, off by, height; quarter turns, side
SPOKE = (0.017, 0.010, 0.036)                              # half its width at the back and in front, and how thick it is


def relief(shape, u, v):
    d = np.zeros(np.broadcast(u, v).shape)
    for u0, u1, v0, v1, h, slope in shape:
        t = np.minimum(np.minimum(u - u0, u1 - u), np.minimum(v - v0, v1 - v))
        t = np.clip(t / slope, 0, 1) if slope else (t >= 0) * 1.0
        d = d + (h - d) * t
    return d


# ---------------------------------------------------------------- noise

def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


@functools.lru_cache(None)
def freqs(): return np.fft.fftfreq(2 * N, 1 / N)[:, None], np.fft.rfftfreq(N, 1 / N)[None]


MOST = 384                               # the finest waves there are, to a meter


@functools.lru_cache(60)
def waves(seed):
    """The same random waves for any number of pixels, so that the plaster of both tile-sets is one and the same. The coarse ones and the fine ones are drawn apart."""
    n, m = 316, MOST; fine = np.random.default_rng((seed, 1)); s = n / math.sqrt(2); out = fine.normal(0, s, (4 * m + 1, m + 1)) + 1j * fine.normal(0, s, (4 * m + 1, m + 1))      # rows: from -m to m, two to a wave a meter
    a = np.fft.fftshift(np.fft.rfft2(np.random.default_rng(seed).standard_normal((2 * n, n))), axes=0); h = n // 2; out[2 * m - n + 1:2 * m + n, :h] = a[1:, :h]; return out.astype(np.complex64)


@functools.lru_cache(400)
def noise(seed, low, high, slope=1.2, tall=1.0):
    """Clouds with waves of low to high a meter. tall: below 1, drawn out up and down by that much."""
    fy, fx = freqs(); f = np.hypot(fx, fy / tall)
    keep = np.where((f >= low) & (f <= high), np.maximum(f, 1e-9) ** -slope, 0)
    k = min(N // 2 - 1, MOST); w = waves(seed)[2 * (MOST - k):2 * (MOST + k) + 1, :k + 1]; all_ = np.zeros((2 * N, N // 2 + 1), np.complex64); all_[np.arange(-2 * k, 2 * k + 1), :k + 1] = w
    a = np.fft.irfft2(all_ * keep, (2 * N, N)); return (a / a.std()).astype(np.float32)


def blur(a, m):
    """Blurs within one face, taking its edges to go on as they are."""
    n = max(1, int(m * N)); k = np.exp(-0.5 * (np.arange(-3 * n, 3 * n + 1) / (m * N)) ** 2); k /= k.sum()
    for ax in (0, 1):
        p = np.pad(a, [(3 * n, 3 * n) if i == ax else (0, 0) for i in (0, 1)], "edge" if ax == 0 else "wrap"); size = p.shape[ax]
        full = 1 << int(math.ceil(math.log2(size + len(k)))); shape = [1, 1]; shape[ax] = -1
        out = np.fft.irfft(np.fft.rfft(p, full, axis=ax) * np.fft.rfft(k, full).reshape(shape), full, axis=ax)
        a = np.take(out, range(6 * n, 6 * n + a.shape[ax]), axis=ax)
    return a


def rgb(c): return np.array(c, float) / 255


class Face:
    def __init__(self, shape, seed, width=1.0, inside=False):
        self.w, self.seed, n = width, seed, int(round(width * N))
        self.u = ((np.arange(n) + 0.5) / N - width / 2)[None]; self.v = ((np.arange(2 * N) + 0.5) / N)[:, None]
        self.lo = relief(shape, self.u, self.v); self.h = self.lo.copy(); self.inside, self.bricks, self.flat, self.upper = inside, 0.0, False, False      # bricks: where the wall is of brick
        self.mid = smooth(0.03, 0.16, width / 2 - np.abs(self.u))                                # 0 at the edges, where all faces are the same
        self.tone = self.n(1, 2.2, 14, 1.3); self.grain = self.n(2, 40, 190, 0.4); self.streak = self.n(3, 5, 80, 0.9, 0.10); self.flake = self.n(4, 7, 120, 1.15)
        a, b, c = (PLASTER, PLASTER_PALE, PLASTER_DEEP) if inside else (CONCRETE, PALE, DEEP)
        self.col = np.empty((2 * N, n, 3)); self.col[:] = rgb(a); self.rough = np.full((2 * N, n), 0.88); self.metal = np.zeros((2 * N, n)); self.pale, self.deep = b, c
        self.paint(c, smooth(-0.1, 2.2, self.tone) * 0.75); self.paint(b, smooth(0.2, 2.0, self.flake) * 0.42)
        self.paint(b, smooth(0.5, 2.2, self.streak) * 0.40); self.paint(c, smooth(0.5, 2.2, -self.streak) * 0.45)
        self.h += (self.grain * 0.0005 + self.flake * 0.0007) * (0.45 if inside else 1)
        pits = smooth(2.2, 3.0, self.n(5, 14, 60, 0.5)); self.h -= pits * 0.004; self.paint(SOOT, pits * (0.35 if inside else 0.6))

    def n(self, k, *how):
        """The common noise at the edges, and this face's own in the middle."""
        a, b = noise(k, *how), noise(k + 97 * self.seed, *how); n = self.u.size
        if self.w != 1:
            i = (np.arange(n) * N // n); a = a[:, i]; b = b[:, np.arange(n) % N] if self.w == 2 else b[:, i]
        m = self.mid; return (a * (1 - m) + b * m) / np.sqrt((1 - m) ** 2 + m ** 2)

    def paint(self, color, m, rough=None, metal=None):
        m = np.clip(m, 0, 1); self.col += (rgb(color) - self.col) * m[..., None]
        if rough is not None: self.rough += (rough - self.rough) * m
        if metal is not None: self.metal += (metal - self.metal) * m
        return self

    def box(self, u0, u1, v0, v1): return np.minimum(np.minimum(self.u - u0, u1 - self.u), np.minimum(self.v - v0, v1 - self.v))      # how deep inside, in meters

    def raise_(self, d, height, slope=0.004): self.h += height * smooth(0, slope, d); return self

    def groove(self, d, deep=0.006, wide=0.006): self.h -= deep * np.exp(-(d / wide) ** 2); return self       # d: distance from its middle

    def run(self, source, reach=0.5, seed=50):
        """What washes down from a source, in streaks of different lengths."""
        down = noise(seed + self.seed, 6, 90, 0.7, 0.02)[0][np.arange(self.u.size) * N // self.u.size if self.w != 2 else np.arange(self.u.size) % N]
        keep = np.exp(-1 / (np.clip(reach * (0.35 + 0.5 * down), 0.02, 9) * N)); out = np.empty_like(source); s = np.zeros(self.u.size)
        for i in range(2 * N - 1, -1, -1): s = np.maximum(source[i], s * keep); out[i] = s
        return out

    def rust(self, source, reach=0.5, strong=1.0):
        r = self.run(source, reach) * np.clip(0.75 + 0.35 * self.n(6, 6, 90, 0.9), 0, 1.2) * strong
        return self.paint(RUST_DARK, r * 0.85, 0.9).paint(RUST, r * smooth(-0.6, 1.4, self.n(7, 12, 120, 0.8)) * 0.85)

    def cracks(self, much=1.0, seed=9):
        a = self.n(seed, 0.9, 16, 1.9); g = np.hypot(*np.gradient(a)) * N; d = np.abs(a) / np.maximum(g, 1e-3)
        m = np.exp(-(d / 0.0022) ** 2) * smooth(0.7, 1.1, self.n(seed + 1, 0.9, 2.5, 1.0) * much + 0.1) * self.mid
        self.h -= m * 0.006; return self.paint(SOOT, m * 0.85)

    def light(self):
        if self.flat: return np.array(COPING)
        at = lambda kind: np.dstack([np.interp(self.v, HEIGHTS, k) for k in np.array(LIGHT[kind]).T]); m = np.asarray(self.bricks)[..., None]
        wall = at("brick")
        if self.upper: rail = (smooth(RAIL[0] - 0.004, RAIL[0] + 0.004, self.v) * smooth(RAIL[1] + 0.004, RAIL[1] - 0.004, self.v))[..., None]; wall = wall * rail + at("upper") * (1 - rail)
        k = at("inside") if self.inside else at("outside") * (1 - m) + wall * m; top = smooth(1.850, 1.862, self.v)[..., None]; return k * (1 - top) + np.array(COPING) * top

    def finish(self):
        """Wear, dirt and painted shadows, and the maps themselves."""
        deep = sum(np.maximum(0, blur(self.h, s) - self.h) / s * k for s, k in ((0.004, 0.5), (0.012, 1.0), (0.035, 1.3)))
        edge = np.maximum(0, self.h - blur(self.h, 0.007)) / 0.007; ao = np.exp(-1.5 * deep)
        wear = smooth(0.09, 0.34, edge) * smooth(-0.8, 0.9, self.n(8, 9, 120, 0.8))
        self.h -= wear * 0.0015; self.paint(self.pale, wear * 0.75 * (1 - self.metal))
        dirt = np.clip(smooth(0.10, 0.75, deep) * 0.75 + smooth(0.32, 0.0, self.v) * smooth(-1.2, 1.4, self.n(12, 5, 60, 1.0)) * (0.1 if self.inside or self.upper else 0.5), 0, 1)
        self.paint((46, 41, 34), dirt * 0.8, 0.93)
        if self.inside: self.paint(PLASTER_PALE, smooth(0.55, 0.0, self.v) * smooth(-0.2, 1.8, self.streak) * 0.25)          # rubbed pale toward the floor
        if not self.inside: self.col *= (1 - 0.34 * smooth(-0.2, 2.0, self.streak + 0.5 * self.tone) * smooth(0.2, 1.7, self.v))[..., None]
        self.col *= self.light()
        gy, gx = np.gradient(self.h, 1 / N); ly, lx = np.gradient(self.lo, 1 / N)
        n = np.dstack([-gx, -gy, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=-1, keepdims=True)
        # As seen from the mesh, which already has the coarse shape
        m = np.dstack([-lx, -ly, np.ones_like(lx)]); m /= np.linalg.norm(m, axis=-1, keepdims=True)
        t = np.dstack([np.ones_like(lx), np.zeros_like(lx), lx]); t /= np.linalg.norm(t, axis=-1, keepdims=True); b = np.cross(m, t)
        normal = np.dstack([(n * a).sum(-1) for a in (t, b, m)])
        ao = np.clip(ao, 0.16, 1) * (0.86 + 0.14 * smooth(0, 1.2, self.v))
        return {"albedo": np.clip(self.col, 0, 1) * ao[..., None] ** 0.8, "normal": normal, "roughness": np.clip(self.rough + self.grain * 0.02 + self.flake * 0.03 - wear * 0.08, 0.05, 1)[..., None], "metallic": np.clip(self.metal, 0, 1)[..., None]}


# ---------------------------------------------------------------- what the faces are made of

def coping(F, rusty=False):
    F.groove(F.v - 1.856, 0.010, 0.005); F.paint(SOOT, np.exp(-((F.v - 1.853) / 0.010) ** 2) * 0.8)
    if rusty: F.rust(smooth(1.852, 1.846, F.v) * smooth(1.80, 1.83, F.v) * smooth(-1.4, 0.2, F.n(20, 3, 40, 0.9)) * (0.4 + 0.6 * F.mid), 0.30, 1.35)
    return F


def concrete(shape, seed, rusty=False, width=1.0): return coping(Face(shape, seed, width), rusty)


def frame(F, u0, u1, v0, v1):
    """A rim around a sunk panel, and a little step at its foot."""
    d = F.box(u0, u1, v0, v1); F.groove(d + 0.016, 0.007, 0.004); F.groove(d - 0.002, 0.005, 0.004); return F


def panels(seed):
    F = concrete(PANELS, seed)
    for a, b in ((-0.43, -0.06), (0.06, 0.43)):
        frame(F, a, b, 0.44, 1.78); m = smooth(0.0, 0.05, F.box(a, b, 0.44, 1.78))
        F.paint(PALE, m * smooth(0.0, 2.0, F.n(21, 2.5, 30, 1.1, 0.35)) * 0.55); F.paint(DEEP, m * smooth(1.35, 1.78, F.v) * 0.6)
    F.groove(F.u, 0.006, 0.005) if seed % 2 else None
    return F.cracks(0.4)


def panel(seed):
    F = concrete(PANEL, seed); frame(F, -0.30, 0.30, 0.4375, 1.75)
    for s in (-1, 1): F.groove(F.u - s * 0.405, 0.008, 0.006)
    F.groove(F.v - 0.40, 0.006, 0.005); return F


def knob(F, seed=0, v=0.29):
    d = np.hypot(F.u, F.v - v); F.h += 0.030 * np.sqrt(np.clip(1 - (d / 0.042) ** 2, 0, 1)); F.groove(d - 0.050, 0.006, 0.005); F.paint((186, 122, 74), smooth(0.044, 0.038, d), 0.5, 0.6)
    return F.rust(smooth(0.05, 0.03, d) * 0.6, 0.12, 0.7)


def panes(F, color, rows=ROWS, metal=0.0, rough=0.4, dim=0.35):
    """Two columns of small panes in a sunk window."""
    rng = np.random.default_rng(F.seed + 5)
    F.paint(IRON, smooth(-0.004, 0.004, F.box(-0.27, 0.27, rows[0], rows[-1])), 0.75, 0.3)
    for i, (v0, v1) in enumerate(zip(rows, rows[1:])):
        for u0, u1 in ((-0.262, -0.022), (0.022, 0.262)):
            d = F.box(u0, u1, v0 + 0.022, v1 - 0.022); m = smooth(0, 0.004, d); F.h -= m * 0.016
            shine = 0.62 + 0.38 * smooth(v0, v1, F.v) + 0.10 * F.n(22, 8, 60, 0.9) - rng.uniform(0, dim)
            F.paint(np.array(color) * rng.uniform(0.85, 1.05), m, rough, metal); F.col *= (1 - m * (1 - np.clip(shine, 0.2, 1.15)))[..., None]
            F.paint((52, 46, 38), m * smooth(0.035, 0.0, d) * 0.7)
    return F


def amber(seed=4): return knob(panes(panel(seed), (255, 192, 104)))
def frost(seed=5): return knob(panes(panel(seed), (212, 214, 210), dim=0.45)).cracks(0.3)


def spout(F):
    d = F.box(-0.075, 0.075, 0.10, 0.415); F.raise_(d, 0.028, 0.012); F.groove(np.abs(F.u) - 0.025, 0.006 * (d > 0), 0.006); F.groove(F.box(-0.16, 0.16, 0.36, 0.42), 0.006, 0.006)
    return F.rust(smooth(0.0, 0.01, d) * smooth(0.30, 0.41, F.v) * 0.9, 0.2)


def red(seed=6): return spout(panes(coping(panel(seed), True), (255, 112, 76)))


def grille(seed=7):
    F = coping(panel(seed), True); d = F.box(-0.27, 0.27, 0.46, 1.73); F.paint((188, 88, 38), smooth(0, 0.01, d) * 0.85, 0.8, 0.2); inner = F.box(-0.115, 0.115, 0.62, 1.66)
    F.raise_(d - 0.03, 0.014); F.h -= 0.030 * smooth(0, 0.012, inner)
    for k in range(9): F.raise_(F.box(-0.105, 0.105, 0.635 + k * 0.113, 0.705 + k * 0.113), 0.022, 0.014)
    F.paint((236, 112, 44), smooth(0, 0.01, inner) * 0.7); F.raise_(F.box(-0.26, 0.26, 0.485, 0.56), 0.018, 0.012); return spout(F).rust(smooth(0, 0.01, d) * 0.45, 0.3)


def outline(F, points):
    """How deep inside a polygon every point is, in meters."""
    x, y = np.broadcast_arrays(F.u, F.v); best = np.full(x.shape, 9.0); inside = np.zeros(x.shape, bool)
    for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1]):
        ex, ey = x1 - x0, y1 - y0; t = np.clip(((x - x0) * ex + (y - y0) * ey) / (ex * ex + ey * ey), 0, 1); best = np.minimum(best, np.hypot(x - x0 - t * ex, y - y0 - t * ey))
        if ey: inside ^= ((y0 > y) != (y1 > y)) & (x < (y - y0) / ey * ex + x0)
    return np.where(inside, best, -best)


def timber(seed=8):
    """The front of the planks. The recess behind them is black, and not in here."""
    F = concrete(TIMBER, seed); frame(F, -0.30, 0.30, 0.4375, 1.75); m = smooth(-0.002, 0.004, F.box(-0.30, 0.30, 0.4375, 1.75)); F.lo = F.lo * (1 - m) + PLANK[0] * m
    grain, fine = F.n(23, 7, 60, 0.9, 0.045), F.n(24, 25, 150, 0.6, 0.06); split = np.exp(-(F.n(25, 3, 22, 1.4, 0.05) / 0.07) ** 2); F.h = F.h * (1 - m) + (PLANK[0] + 0.0022 * grain + 0.0012 * fine - 0.007 * split) * m
    F.paint((206, 96, 30), m, 0.80, 0.0); F.paint((250, 150, 56), m * smooth(0.1, 1.7, grain) * 0.85); F.paint((94, 44, 22), m * smooth(0.2, 1.6, -grain) * 0.8); F.paint((60, 30, 18), m * smooth(0.6, 2.0, fine) * 0.4); F.paint((22, 13, 9), m * split * 0.9)
    d = np.max([outline(F, p) for p in PLANKS], 0); broken = smooth(0.034, 0.004, d + 0.007 * fine) * smooth(0.50, 0.56, F.v) * smooth(1.62, 1.56, F.v) * smooth(-0.262, -0.235, F.u) * smooth(0.275, 0.262, F.u)      # fresh wood where it tore
    F.paint((236, 168, 96), m * broken * 0.75); F.paint((70, 34, 18), m * smooth(0.006, 0.0, d) * 0.6); F.paint(SOOT, m * smooth(1.50, 1.70, F.v + 0.02 * grain) * 0.55); return knob(F)


def stained(seed=9):
    F = panel(seed); w = 0.035 + 0.03 * np.sin(F.v * 7.0) + 0.012 * F.n(27, 3, 20, 1.2); line = smooth(1.0, 0.2, np.abs(F.u + 0.03 * np.sin(F.v * 4.2 + 1)) / np.maximum(w, 0.012)) * smooth(1.72, 1.62, F.v)
    top = smooth(1.60, 1.70, F.v) * smooth(0, 0.02, F.box(-0.24, 0.24, 0.45, 1.75)); F.rust(np.clip(line * smooth(0.45, 0.6, F.v) + top, 0, 1), 0.35); pool = smooth(0.17, 0.0, np.hypot(F.u, (F.v - 0.52) * 1.3)); return F.rust(pool, 0.4)


def slit(seed=10):
    F = coping(Face(SLIT, seed)); return teeth(F, 0.46, 1.70)


def teeth(F, v0, v1):
    n = 9; m = smooth(0, 0.006, F.box(-0.033, 0.033, v0, v1)); t = (F.v - v0) / (v1 - v0) * n % 1; F.h += m * 0.030 * (1 - t); F.paint(PALE, m * smooth(0.5, 0.0, t) * 0.7); F.paint(SOOT, m * smooth(0.45, 0.75, t) * 0.9)
    F.groove(F.box(-0.055, 0.055, v0 - 0.04, v1 + 0.04), 0.005, 0.004); return F


def alcove(seed=15):
    F = concrete(ALCOVE, seed); niche, way = HOLE[1] - np.hypot(F.u, F.v - HOLE[0]), F.box(-0.17, 0.17, 0.40, 1.30); F.groove(np.where((np.abs(F.u) > 0.17) | (F.v > 1.4), niche + 0.014, 1), 0.006, 0.004); F.groove(np.where(niche < -0.02, way + 0.012, 1), 0.005, 0.004)
    F.paint(SOOT, smooth(-0.004, 0.05, niche) * 0.9); inside = smooth(0.012, 0.018, way); F.paint(SOOT, inside * smooth(0.058, 0.066, np.abs(F.u)) * 0.85)
    for s in (-1, 1): d = F.box(min(s * 0.095, s * 0.125), max(s * 0.095, s * 0.125), 0.40, 1.30); F.raise_(d, 0.014, 0.005); F.paint((150, 104, 82), smooth(0, 0.004, d) * 0.9, 0.7, 0.3); F.paint(RUST_DARK, smooth(0, 0.004, d) * smooth(0.2, 1.8, F.flake) * 0.6)
    return F.cracks(0.4)


def plain(seed, rusty=True, broken=False):
    F = concrete(BASE, seed, rusty)
    if broken:                                                          # a leaning crack from the top down to the plinth, one side sunk a little
        d = (F.u + 0.30) - (1.86 - F.v) * 0.16 - 0.006 * F.n(28, 5, 40, 1.0); m = smooth(0.38, 0.42, F.v) * smooth(1.855, 1.84, F.v)
        F.h -= m * (0.012 * np.exp(-(d / 0.006) ** 2) + 0.007 * smooth(0, 0.02, d) * F.mid * smooth(0.45, 0.0, d)); F.paint(SOOT, m * np.exp(-(d / 0.005) ** 2) * 0.9)
    return F.cracks(1.4 if seed % 2 else 0.6)


def rows_of(F, v0, v1, rows, per, gap, first=0):
    """Bricks or blocks: how deep inside its own, and a number for each. They go on into the next tile. first: the number of the lowest row."""
    y = (F.v - v0) / (v1 - v0) * rows + first; j = np.floor(y); x = (F.u + 0.5) * per + 0.5 * (j % 2) + 0.12 * np.sin(j * 2.3); i = np.floor(x)
    fx, fy = x - i, y - j; d = np.minimum(np.minimum(fx, 1 - fx) / per, np.minimum(fy, 1 - fy) * (v1 - v0) / rows) - gap
    d = d + 0.0030 * F.n(30, 9, 90, 0.9); rng = np.random.default_rng(7); table = rng.uniform(0, 1, (64, 64)); own = np.random.default_rng(7 + F.seed).uniform(0, 1, (64, 64))
    jj, ii = (np.clip(j - first, 0, 63).astype(int) + first) % 64, (i.astype(int) % per); whole = (i + 1 - 0.5 * (j % 2) - 0.12 * np.sin(j * 2.3)) / per; left = whole - 1 / per
    inner = (left > 0.001) & (whole < 0.999); key = np.where(inner, own[jj % 64, ii], table[jj % 64, ii]); key2 = np.where(inner, own[(jj + 31) % 64, ii], table[(jj + 31) % 64, ii])
    return d, key, key2, inner


def blocks(seed=13):
    F = concrete(FLAT, seed); d, key, key2, _ = rows_of(F, 0.20, 1.86, 9, 3, 0.008); on = smooth(0.195, 0.205, F.v) * smooth(1.862, 1.852, F.v); m = smooth(0, 0.016, d) * on
    F.h += m * (0.010 + 0.014 * key) - on * 0.010 + m * (key2 - 0.5) * (F.u * 0.02); F.col *= (1 + (key - 0.5) * 0.28 * on)[..., None]; F.paint(SOOT, on * smooth(0.004, -0.004, d) * 0.8); return F.cracks(0.6)


def brickwork(F, gone=0.0, v0=0.625, v1=1.86, rows=7, first=0):
    d, key, key2, inner = rows_of(F, v0, v1, rows, 3, 0.006, first); on = smooth(v0 - 0.007, v0 + 0.003, F.v) * smooth(v1 + 0.002, v1 - 0.008, F.v); m = smooth(0, 0.010, d) * on; lost = (key2 < gone) & inner
    F.h += m * np.where(lost, -0.022, 0.008 + 0.012 * key) - on * 0.012 + m * F.flake * 0.0012
    tone = (rgb((112, 62, 44)) + (rgb((168, 104, 80)) - rgb((112, 62, 44))) * key[..., None]) * (0.9 + 0.2 * key2[..., None]); wash = smooth(-0.4, 1.8, F.n(31, 4, 90, 0.9))
    F.col += (np.where(lost[..., None], rgb((60, 44, 36)), tone) - F.col) * (m * 0.96)[..., None]; F.paint((166, 142, 128), m * wash * 0.55 * ~lost); F.paint((58, 38, 32), m * smooth(0.4, 2.0, F.streak) * 0.6)
    F.paint((15, 16, 11), on * smooth(0.004, -0.003, d) * 0.96)
    # Up close: burnt grit and pores in the bricks, sand in the mortar, corners knocked off
    grit = F.n(38, 70, 380, 0.3); pores = smooth(2.3, 3.2, F.n(39, 30, 160, 0.6)) * m; chips = smooth(0.016, 0.004, d) * m * smooth(1.0, 1.7, F.n(57, 12, 90, 0.9))
    F.h += on * grit * 0.0002 - pores * 0.0022 - chips * 0.005; F.paint((40, 24, 20), pores * 0.7); F.paint((190, 124, 98), chips * 0.6); F.col *= (1 + 0.035 * grit * on)[..., None]; return F


def rail(F): F.groove(F.v - 0.548, 0.008, 0.006); F.paint((118, 114, 106), smooth(0.543, 0.552, F.v) * smooth(0.632, 0.622, F.v) * 0.8); return F


def brick(seed, shape=BRICKS, width=1.0, gone=0.0, upper=False):
    F = Face(shape, seed, width); F.bricks = np.ones_like(F.h); F.upper = upper; coping(F); brickwork(F, gone)
    if upper: return rail(brickwork(F, gone, 0.0, RAIL[0], 3, -3))
    band = smooth(0.295, 0.305, F.v) * smooth(0.552, 0.540, F.v); F.paint((122, 88, 78), band * 0.8); F.paint((92, 62, 56), band * smooth(0.42, 0.54, F.v) * 0.7)
    low = smooth(0.305, 0.29, F.v); F.paint((146, 122, 112), low * 0.75); F.h += low * F.n(32, 8, 70, 0.9) * 0.0022; F.groove(F.v - 0.300, 0.004, 0.005)
    ragged = low * smooth(0.05, 0.0, F.v - 0.055 - 0.030 * F.n(33, 5, 60, 0.8)); F.h -= ragged * 0.012; F.paint((160, 148, 134), ragged * smooth(-0.3, 1.2, F.n(34, 12, 90, 0.9)) * 0.6); F.paint(SOOT, ragged * smooth(0.0, -1.6, F.n(34, 12, 90, 0.9)) * 0.7)
    return rail(F)


def brick_blind(seed=22, upper=False):
    F = brick(seed, UPPER_WINDOW if upper else BRICK_WINDOW, upper=upper); m = smooth(0, 0.004, F.box(-0.37, 0.37, 0.27, 1.82)); F.h = F.h * (1 - m) + F.lo * m; F.bricks = 1 - m; F.paint((92, 91, 85), m, 0.85); F.paint((124, 121, 111), m * smooth(0.2, 2.0, F.flake) * 0.5)
    F.groove(F.box(-0.345, 0.345, 0.29, 1.80), 0.006, 0.004); low = F.box(-0.29, 0.29, 0.32, 0.52); F.h -= 0.016 * smooth(0, 0.010, low); F.groove(F.box(-0.24, 0.24, 0.36, 0.48), 0.008, 0.008)
    F.raise_(F.box(-0.40, 0.40, 0.548, 0.615), 0.010, 0.008); return panes(F, (200, 204, 198), ROWS[1:], dim=0.45).cracks(0.3)


def round_window(seed=23, upper=False):
    """A great round window, 1.3 m across, over two tiles: a stone rim, and in it an iron frame that holds a small pane in the middle. What is behind it is hard to tell."""
    F = brick(seed, UPPER if upper else BRICKS, 2.0, upper=upper); x, y = F.u, F.v - ROUND; r, a = np.hypot(x, y), np.arctan2(y, x); at = lambda rows: np.interp(r, [q[0] for q in rows[::-1]], [q[1] for q in rows[::-1]]); within = lambda rows, soft=0.004: smooth(rows[0][0] + soft, rows[0][0] - soft, r) * smooth(rows[-1][0] - soft, rows[-1][0] + soft, r)
    on = smooth(0.659, 0.655, r); F.bricks = 1 - on; inner = r < RIM[-1][0]; F.lo = np.where(r < RIM[0][0], at(RIM), F.lo); F.lo = np.where(inner, at(CONE), F.lo)
    for rows in (FRAME, HUB, PANE): F.lo = np.where((r <= rows[0][0]) & (r >= rows[-1][0]), np.maximum(F.lo, at(rows)), F.lo)
    bars = np.zeros_like(F.lo)
    for r0, o0, h0, r1, o1, h1, turn, side in SPOKES:
        q = turn * TAU / 4; along, off = x * math.cos(q) + y * math.sin(q), (-x * math.sin(q) + y * math.cos(q)) * side; d = np.abs(off - np.interp(along, [r0, r1], [o0, o1])); back, front, thick = SPOKE
        m = (along > r0) & (along < r1) & (d < back + 0.003); F.lo = np.where(m, np.maximum(F.lo, np.interp(along, [r0, r1], [h0, h1]) - thick * np.clip((d - front) / (back - front), 0, 1)), F.lo); bars = np.maximum(bars, smooth(back + 0.006, back + 0.003, d) * (along > r0 - 0.01) * (along < r1 + 0.01))
    F.h = F.h * (1 - on) + (F.lo + F.flake * 0.0008) * on; rim, frame_, hub, pane, cone = within(RIM), within(FRAME), within(HUB), smooth(0.156, 0.150, r), smooth(0.482, 0.476, r)
    F.paint((108, 106, 99), rim, 0.8); F.paint(PALE, rim * smooth(0.2, 1.8, F.flake) * 0.4); F.paint(SOOT, rim * smooth(0.4, 2.0, F.tone) * 0.5); F.paint(SOOT, np.exp(-((r - 0.552) / 0.007) ** 2) * 0.9)
    F.paint((15, 14, 13), cone, 0.95, 0.0)
    iron = np.clip(np.maximum(np.maximum(frame_, hub), bars * (r < 0.485) * (r > 0.155)), 0, 1); F.paint((112, 64, 50), iron, 0.72, 0.35); F.paint((160, 104, 84), iron * smooth(0.3, 1.8, F.n(36, 5, 70, 0.9)) * 0.6); F.paint(RUST_DARK, iron * smooth(0.3, 1.8, -F.flake) * 0.7)
    F.paint((92, 92, 86), pane, 0.55, 0.0); s_ = x * 0.94 + y * 0.34; F.paint((24, 23, 21), pane * smooth(0.2, 0.9, np.sin(s_ * 96 + 1.4 * F.n(37, 3, 16, 1.2))) * smooth(0.15, 0.08, r) * 0.85); F.paint(SOOT, smooth(0.128, 0.150, r) * pane * 0.8)
    F.rust(smooth(0.662, 0.655, r) * smooth(0.60, 0.64, r) * smooth(-0.25, -0.5, y) * 0.8, 0.30); return F


def dark(seed=24):
    """What is behind the frame of the round window, a meter up: dim rings in the dark, coming and going."""
    F = Face([(-FAR, FAR, -FAR, FAR, 0, 0)], seed); x, y = F.u, F.v - 1; r, a = np.hypot(x, y), np.arctan2(y, x); F.h *= 0.4; F.paint((22, 21, 19), np.ones_like(r), 0.95); wave = 0.5 + 0.5 * np.cos((r - 0.415) * TAU / 0.082)
    dim = smooth(0.45, 0.95, wave) * smooth(0.06, 0.40, r) * smooth(-0.9, 1.3, F.n(35, 1.2, 9, 1.3) + 0.7 * np.sin(a * 2 + 0.6)); F.paint((98, 95, 88), dim * 0.8, 0.9); F.h += 0.005 * (wave - 0.5); return F.paint(SOOT, smooth(0.42, 0.48, r) * 0.8)


# ---------------------------------------------------------------- inside

def tide(F, d, wide=0.030, strong=1.0):
    """Water that has dried: a stain where d is above 0, darkest along its rim. d in about meters."""
    ragged = d + 0.028 * F.n(52, 2.5, 18, 1.5); body = smooth(-0.004, 0.02, ragged); rim = np.exp(-(ragged / 0.007) ** 2) + 0.5 * np.exp(-((ragged - wide) / 0.010) ** 2)
    F.paint((58, 46, 31), body * 0.42 * strong * (0.75 + 0.25 * smooth(-1, 1, F.flake))); return F.paint((40, 29, 18), rim * 0.38 * strong)


def plaster(seed, shape=INSIDE):
    F = Face(shape, seed, inside=True); band = smooth(1.850, 1.862, F.v); F.paint(CONCRETE, band * 0.95); F.paint(DEEP, band * smooth(0, 2, F.tone) * 0.5); F.paint((84, 74, 62), smooth(1.60, 1.86, F.v) * smooth(-0.6, 1.8, F.n(40, 3, 40, 1.0, 0.3)) * 0.6 * (1 - band))
    F.h += F.n(41, 3, 22, 1.1, 0.5) * 0.0016 * (1 - band)
    F.paint(PLASTER_PALE, smooth(0.2, 2.2, F.n(47, 3, 24, 1.3, 0.45)) * 0.5 * (1 - band)); F.paint((92, 86, 74), smooth(0.8, 2.4, F.n(48, 2, 20, 1.3, 0.35)) * 0.45 * (1 - band)); coping(F)
    F.paint((44, 37, 27), smooth(0.7, 2.2, F.n(49, 2.5, 60, 1.0, 0.06)) * smooth(0.5, 1.7, F.v) * 0.75 * (1 - band)); tide(F, 0.05 * F.n(53, 1.0, 5, 1.5, 0.6) - 0.055 + 0.05 * smooth(1.3, 1.85, F.v), strong=0.9 * (1 - band))
    F.paint((52, 47, 34), smooth(0.42, 0.0, F.v + 0.06 * F.n(54, 2, 30, 1.1)) * 0.55); return F.cracks(0.6)


def slats(F, bare, edge=True):
    """Knocks the plaster off down to the slats, wherever bare is above 0. The plaster around is sodden: not at the edges of a tile, where whole plaster may be next."""
    wet = F.mid * smooth(1.852, 1.80, F.v); tide(F, (bare + 0.075) * 1.0 - 0.2 * (1 - F.mid), 0.035, wet); F.paint((36, 29, 20), smooth(-0.075, 0.0, bare + 0.012 * F.n(55, 3, 20, 1.4)) * wet * 0.72)
    F.paint((40, 32, 22), F.run(smooth(-0.02, 0.0, bare) * smooth(0.25, 0.5, F.v), 0.30) * wet * 0.55)
    m = smooth(0.0, 0.012, bare) * smooth(1.852, 1.840, F.v); n = 22; x = (F.u + 0.5) * n; i = np.floor(x).astype(int) % n; t = x - np.floor(x); key = np.random.default_rng(11).uniform(0, 1, n)[i]
    slat = smooth(0.0, 0.14, t) * smooth(0.80, 0.66, t); wood = F.n(42, 8, 90, 0.8, 0.05)
    F.h = F.h * (1 - m) + (F.lo - 0.022 + 0.014 * slat * (0.6 + 0.6 * key)) * m; F.paint((38, 28, 22), m, 0.95)
    F.paint(np.array((104, 68, 46)), m * slat, 0.85); F.paint((142, 116, 92), m * slat * smooth(0.35, 0.95, key + 0.22 * wood) * 0.85); F.paint((66, 36, 24), m * slat * smooth(0.1, 1.4, -wood) * 0.8)
    if edge: rim = np.exp(-((bare + 0.004) / 0.005) ** 2) * smooth(1.852, 1.840, F.v); F.h += rim * 0.004; F.paint((142, 134, 114), rim * 0.28)
    return F


def foot(F, high): return (high * (0.45 + 0.55 * F.mid) - F.v + 0.055 * F.n(43, 2, 26, 1.45)) * 0.5            # bare along the floor. All damaged faces agree at the edges


def lath(seed, how):
    F = plaster(seed); low = foot(F, 0.16); wob = 0.035 * F.n(44, 2, 26, 1.45)
    if how == 1: low = np.maximum(low, (0.05 - np.hypot(F.u + 0.06, (F.v - 1.10) * 0.8) + wob * 0.4)); F.rust(smooth(0.035, 0.0, np.hypot(F.u + 0.06, (F.v - 1.62) * 0.25)) * 0.35, 0.5, 0.6)
    if how == 2:
        d = np.hypot(F.u - 0.05, F.v - 0.62); low = np.maximum(low, (0.27 - d + wob) * 0.6); low = np.maximum(low, (0.12 - np.hypot((F.u + 0.38) * 1.2, (F.v - 0.75) * 0.5) + wob * 0.6)); F.rust(smooth(0.05, 0.0, np.abs(F.u + 0.36)) * smooth(0.05, 0.0, np.abs(F.v - 1.12)), 0.6)
    if how == 3: low = np.maximum(low, np.minimum(0.055 - np.abs(F.v - 1.40 - 0.03 * np.sin(F.u * 9)), 0.27 - np.abs(F.u)) + wob * 0.5)
    if how == 4: low = np.maximum(low, (0.24 + 0.10 * np.sin(F.v * 5.2 + 0.6) - np.abs(F.u - 0.06 * np.sin(F.v * 3)) + wob) * 0.6)
    slats(F, low)
    if how == 3: F.rust(np.exp(-((np.abs(F.u) - 0.14) / 0.022) ** 2) * smooth(0.05, 0.0, np.abs(F.v - 1.37)), 0.9, 1.1).rust(np.exp(-(F.u / 0.2) ** 2) * smooth(0.02, 0.0, np.abs(F.v - 1.35)) * 0.6, 0.2)
    return F


def papered(seed=30, how=1):
    """Wallpaper with a faded fan pattern, coming off in strips. The edges are the same however it has fared, so that all of these go together."""
    F = plaster(seed); n = 3; w = 1 / n; j = np.floor((F.v - 0.04) / w); x = ((F.u + 0.5) / w + 0.5 * (j % 2)) % 1 - 0.5; y = (F.v - 0.04) / w - j; r = np.hypot(x, y * 0.95 + 0.02); a = np.arctan2(y, x)
    fans = smooth(0.0, 0.05, np.abs((r * 6.6) % 1 - 0.5) - 0.20) * (r < 0.61) * (r > 0.30) + (np.abs(np.sin(a * 5)) > 0.88) * (r < 0.31) * (r > 0.06); loose = 0.50 * F.n(45, 1.6, 9, 1.1, 0.35) + 0.07 * F.n(46, 6, 26, 1.4, 0.4) + 0.42 - 0.30 * smooth(0.75, 0.0, F.v) - 0.25 * smooth(1.4, 1.85, F.v)
    wob = 0.05 * F.n(44, 2, 26, 1.45); bare = None
    if how == 2: loose = 0.55 + 0.30 * loose                                                 # nearly whole
    if how == 3: loose = np.minimum(0.5 + 0.2 * loose, (F.u + 0.20 + 0.62 * (1.55 - F.v) * (F.v < 1.55) + 0.10 * np.sin(F.v * 5) + wob) * -1.6 + 0.62)        # a sheet of it has come down
    if how == 4: bare = 0.17 - np.hypot(F.u + 0.05, (F.v - 1.12) * 0.62) + 0.45 * wob; loose = np.minimum(0.5 + 0.35 * loose, -(bare + 0.055 + 0.15 * wob) * 5)      # and the plaster under it
    if how == 5: loose = np.minimum(0.45 + 0.4 * loose, (F.v - 0.86 - 0.16 * np.sin(F.u * 9 + 1) + 2.2 * wob) * 2.2)                      # gone up to the waist
    loose = loose * F.mid + (0.35 + 0.10 * F.n(46, 6, 26, 1.4, 0.4) - 0.5 * smooth(0.55, 0.15, F.v)) * (1 - F.mid); on = smooth(0.0, 0.03, loose) * smooth(1.852, 1.845, F.v)
    F.paint((88, 92, 74), on * 0.95, 0.8); F.paint((166, 146, 98), on * np.clip(fans, 0, 1) * 0.80); F.paint((70, 60, 44), on * smooth(0.2, 2.0, F.streak) * 0.7); F.paint((120, 112, 92), on * smooth(0.5, 2.0, F.tone) * 0.4)
    seam = np.abs((F.u + 0.5) * 2 % 1 - 0.5); F.groove(np.minimum(np.abs(F.u), 0.5 - np.abs(F.u)) + 1e-4, 0.002, 0.003); F.h += on * 0.0022
    curl = np.exp(-((loose - 0.02) / 0.022) ** 2) * smooth(1.852, 1.845, F.v); F.h += curl * 0.006; F.paint((196, 186, 160), curl * (0.6 if how == 1 else 0.4))
    if how == 2:                                                                             # a picture hung here
        d = F.box(-0.17, 0.17, 1.02, 1.50); m = smooth(0, 0.004, d) * on; F.col += (F.col * 1.14 + 0.01 - F.col) * m[..., None]; F.paint((46, 38, 26), np.exp(-(d / 0.007) ** 2) * on * 0.55); nail = smooth(0.009, 0.005, np.hypot(F.u, F.v - 1.44)); F.h += nail * 0.006; F.paint(SOOT, nail); F.rust(nail * 0.8, 0.12, 0.8)
    if how > 1: tide(F, (0.045 * F.n(56, 1.0, 5, 1.5, 0.5) - 0.045 + 0.06 * smooth(1.0, 1.8, F.v)) - 0.1 * (1 - F.mid), strong=0.9 * on)
    low = foot(F, 0.10) * 0.8; return slats(F, low if bare is None else np.maximum(low, bare * 0.6))


def niche(seed=31):
    F = plaster(seed, NICHE); d = F.box(-0.30, 0.30, 0.4375, 1.75); F.groove(d + 0.004, 0.006, 0.005); m = smooth(0.074, 0.080, d); F.paint((96, 95, 89), smooth(-0.002, 0.004, d) * 0.6); F.h -= m * 0.004
    for v0, v1 in zip(ROWS, ROWS[1:]):
        for u0, u1 in ((-0.215, -0.018), (0.018, 0.215)): q = smooth(0, 0.005, np.minimum(F.box(u0, u1, v0 + 0.018, v1 - 0.018), d - 0.080)); F.h -= q * 0.008; F.paint((124, 126, 120), q * 0.8, 0.45); F.paint(SOOT, q * smooth(v0, v1, F.v) * 0.55)
    return F.paint(SOOT, smooth(1.60, 1.76, F.v) * smooth(0, 0.01, d) * 0.7)


def slit_in(seed=32): return teeth(plaster(seed, SLIT_IN), 0.38, 1.66)


def hatch(F, broken):
    """A square opening, with a rough rim and a ledge under it."""
    d = F.box(-0.30, 0.30, 1.0, 1.75); rim = np.exp(-((d + 0.022) / 0.016) ** 2); F.h += rim * 0.006; F.paint(PLASTER_PALE, rim * smooth(-0.8, 1.0, F.flake) * 0.8); F.groove(d + 0.048, 0.004, 0.005); F.paint(SOOT, smooth(-0.012, 0.004, d) * 0.7)
    F.paint(PLASTER_PALE, F.run(smooth(0.015, 0.0, np.abs(F.v - 0.985)) * smooth(0.32, 0.29, np.abs(F.u)), 0.35) * 0.5); return F


def inside_window(seed=33): return hatch(plaster(seed), False)


def lath_window(seed=34):
    F = plaster(seed); d = F.box(-0.30, 0.30, 1.0, 1.75); slats(F, np.maximum(foot(F, 0.22), 0.045 + d + 0.035 * F.n(44, 2, 26, 1.45) * F.mid - 0.05 * smooth(0.6, 1.8, F.v + F.u))); return hatch(F, True)


def bend(seed=40):
    F = coping(Face(CURVE, seed, 1.5), True); F.groove(np.abs(F.u) - 0.21, 0.007 * (F.v > 0.38), 0.006); d = F.box(-0.06, 0.06, 0.50, 1.72); F.paint(SOOT, smooth(0, 0.01, d) * 0.92); F.h -= smooth(0, 0.01, d) * 0.02
    F.rust(smooth(0.02, 0.0, np.abs(F.v - 0.52)) * smooth(0.06, 0.04, np.abs(F.u)), 0.3); return F.cracks(0.6)


def bend_in(seed=41):
    """Two ladders of square holes, rusting below."""
    F = coping(Face(BASE, seed, 1.5)); drip = 0
    for c in (-0.38, 0.0, 0.38):
        for k in range(7):
            d = F.box(c - 0.055, c + 0.055, 0.50 + k * 0.17, 0.60 + k * 0.17); m = smooth(0, 0.006, d); F.h -= m * 0.05; F.paint(SOOT, m * 0.95); drip = drip + smooth(0.012, 0.0, np.abs(F.v - 0.505 - k * 0.17)) * (np.abs(F.u - c) < 0.05) * (1.0 if k < 3 else 0.35)
    return F.rust(np.clip(drip, 0, 1), 0.16)


def end(kind, seed):
    """The end of a wall, 0.2 m wide, in the middle of a face."""
    return {"concrete": lambda: concrete(FLAT[:1], seed), "brick": lambda: brick(seed, [(-FAR, FAR, -FAR, FAR, 0, 0)]), "plaster": lambda: plaster(seed, [(-FAR, FAR, -FAR, FAR, 0, 0)])}[kind]()


def core(seed=50):
    """The inside of a broken wall: lumps of concrete. On the right, rusty iron."""
    F = Face([(-FAR, FAR, -FAR, FAR, 0, 0)], seed); F.mid = np.ones_like(F.mid); rng = np.random.default_rng(3); best = np.full(F.h.shape, 9.0); second = best.copy(); key = np.zeros_like(best)
    for k in range(230):
        cu, cv, s = rng.uniform(-0.5, 0.5), rng.uniform(0, 2), rng.uniform(0.8, 1.3); d = 9.0
        for du in (-1, 0, 1): d = np.minimum(d, np.hypot(F.u - cu - du, np.minimum(np.abs(F.v - cv), 2 - np.abs(F.v - cv))) * s)
        near = d < best; second = np.where(near, best, np.minimum(second, d)); key = np.where(near, rng.uniform(0, 1), key); best = np.minimum(best, d)
    gap = second - best; F.h += 0.022 * smooth(0, 0.03, gap) + 0.012 * key + F.n(51, 6, 90, 1.0) * 0.004; F.paint((124, 119, 106), smooth(0.3, 0.9, key) * 0.6); F.paint((70, 64, 56), smooth(0.5, 0.0, key) * 0.6); F.paint(SOOT, smooth(0.012, 0.0, gap) * 0.85)
    iron = smooth(0.245, 0.250, F.u); F.h = F.h * (1 - iron) + iron * (F.flake * 0.0015); F.paint((92, 58, 40), iron, 0.75, 0.55); return F.paint((134, 80, 46), iron * smooth(0, 1.6, F.flake) * 0.8)


FACES = {
    "panels": lambda: panels(1), "panels_2": lambda: panels(2), "stained": stained, "timber": timber, "amber": amber, "frost": frost, "red": red, "grille": grille, "slit": slit, "alcove": alcove, "plain": lambda: plain(11),
    "plain_2": lambda: plain(12, False), "cracked": lambda: plain(14, True, True), "blocks": blocks, "brick": lambda: brick(20), "brick_2": lambda: brick(21, gone=0.22), "brick_blind": brick_blind, "round": round_window, "dark": dark, "plaster": lambda: plaster(24),
    "plaster_2": lambda: plaster(25), "papered": papered, **{"papered_%d" % k: functools.partial(papered, 62 + k, k) for k in (2, 3, 4, 5)}, "lath_1": lambda: lath(26, 1), "lath_2": lambda: lath(27, 2), "lath_3": lambda: lath(28, 3), "lath_4": lambda: lath(29, 4), "niche": niche, "slit_in": slit_in, "window_in": inside_window, "lath_window": lath_window,
    "core": core, "bend": bend, "bend_in": bend_in, "end_concrete": lambda: end("concrete", 60), "end_brick": lambda: end("brick", 61), "end_plaster": lambda: end("plaster", 62), "top": lambda: Face([(-FAR, FAR, -FAR, FAR, 0, 0)], 63),
}
UPSTAIRS = {"brick": lambda: brick(20, UPPER, upper=True), "brick_2": lambda: brick(21, UPPER, gone=0.22, upper=True), "round": lambda: round_window(upper=True), "brick_blind": lambda: brick_blind(upper=True), "end_brick": lambda: brick(61, [(-FAR, FAR, -FAR, FAR, 0, 0)], upper=True)}
FACES.update({"upper_" + n: make for n, make in UPSTAIRS.items()})        # only what is below CUT gets on the maps
PARTS = {"red_brick": (*("upper_" + n for n in UPSTAIRS), "brick", "brick_2", "round", "dark", "brick_blind", "plaster", "plaster_2", "niche", "core", "end_concrete", "end_brick", "top")}
PARTS["goth_conc"] = [n for n in FACES if n not in PARTS["red_brick"] or n in ("plaster", "plaster_2", "niche", "core", "end_concrete", "top")]
FACES = {n: FACES[n] for n in PARTS[SET]}                                 # only what this tile-set needs
WIDE = {"round": 2.0, "bend": 1.5, "bend_in": 1.5}


def shrink(a): return a.reshape(a.shape[0] // FINE, FINE, a.shape[1] // FINE, FINE, -1).mean((1, 3))


def paint(name):
    F = FACES[name](); F.flat = name in ("core", "dark", "top"); m = {k: shrink(a) for k, a in F.finish().items()}; m["normal"] /= np.linalg.norm(m["normal"], axis=-1, keepdims=True); return m
