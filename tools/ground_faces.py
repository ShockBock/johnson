"""The ground tiles seen from straight above, painted out of formulas: desert, road and curb.

A tile is 1 m square: x runs east and y south, both from 0 to 1. What lies on it follows from its four corners, in the order NW NE SW SE, as in the
tiles of the classic games: a corner is smooth sand (0) or cracked ground (1); asphalt or paving (0) or open ground (1). Within SHARE of a side only
the two corners on that side count, and everything else there (grains, clods, chunks) is the same for all tiles of all sets. So two tiles whose
corners agree fit together, in either direction.
"""
import functools, math
import numpy as np

TAU, SHARE, WAVES = math.tau, 0.18, 170                    # WAVES: the finest there are, to a meter
FINE = 2                                                   # how much finer the maps are worked out than saved

# Colors close to those of the classic games, and how much brighter the maps have to be for level ground to look like that in the game, over a day from 9 AM to 3 PM
LIGHT = np.array((1.64, 1.62, 1.61))
SAND, CLAY, CREVICE, CREST = (104, 84, 69), (115, 92, 78), (42, 32, 25), (150, 126, 106)
ASPHALT, STONE_CHIP, TAR, GRIME, YELLOW = (23, 24, 23), (46, 47, 45), (10, 11, 10), (48, 39, 29), (112, 88, 24)
PAVING, PAVING_PALE, PAVING_DEEP, CURBSTONE, GUTTER = (60, 61, 61), (82, 85, 85), (36, 37, 37), (52, 53, 53), (80, 83, 82)
RED, RUST, SOOT = (118, 42, 30), (76, 38, 22), (14, 14, 13)


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def rgb(c): return np.array(c, float) / 255


@functools.lru_cache(300)
def noise(n, seed, low, high, slope=1.0):
    """Clouds with waves of low to high a meter, n points to a meter, going round every meter. The same picture for any n."""
    k = WAVES; f = np.arange(-k, k + 1); r = np.hypot(f[:, None], np.arange(k + 1)[None]); rng = np.random.default_rng((seed, 7))
    a = (rng.normal(size=r.shape) + 1j * rng.normal(size=r.shape)) * np.where((r >= low) & (r <= high), np.maximum(r, 1e-9) ** -slope, 0)
    k = min(k, n // 2 - 1); full = np.zeros((n, n // 2 + 1), complex); full[np.arange(-k, k + 1), :k + 1] = a[WAVES - k:WAVES + k + 1, :k + 1]
    out = np.fft.irfft2(full, (n, n)); return (out / out.std()).astype(np.float32)


def corners(c, x, y):
    """From the values at the four corners to one at every point. Level across the last SHARE at each side."""
    s, t = smooth(SHARE, 1 - SHARE, x), smooth(SHARE, 1 - SHARE, y); nw, ne, sw, se = (float(v) for v in c)
    return (nw * (1 - s) + ne * s) * (1 - t) + (sw * (1 - s) + se * s) * t


class Tile:
    """The maps of one tile, with a rim of pad pixels around it that goes on as its neighbors do."""

    def __init__(self, ppm, pad, seed):
        self.n, self.seed = ppm * FINE, seed; i = np.arange(-pad * FINE, (ppm + pad) * FINE); self.i = i % self.n
        self.x, self.y = np.meshgrid((i + 0.5) / self.n, (i + 0.5) / self.n)
        self.edge = np.minimum(np.minimum(self.x, 1 - self.x), np.minimum(self.y, 1 - self.y)); self.mid = smooth(0.02, 0.15, self.edge)
        s = self.x.shape; self.h, self.rough, self.metal, self.shade = np.zeros(s), np.full(s, 0.95), np.zeros(s), np.ones(s); self.col = np.zeros((*s, 3)); self.fill(SAND)

    def noise(self, k, low, high, slope=1.0):
        """The common one at the sides, without its coarse waves, and this tile's own in the middle."""
        wrap = lambda a: a[self.i][:, self.i]; m = self.mid; b = wrap(noise(self.n, k + 100 * self.seed, low, high, slope))
        a = wrap(noise(self.n, k, max(low, 5), high, slope)) if high > 5 else 0
        return (a * (1 - m) + b * m) / np.sqrt((1 - m) ** 2 + m ** 2)

    def fill(self, c): self.col[:] = rgb(c)

    def paint(self, c, m, rough=None, metal=None):
        m = np.clip(m, 0, 1); self.col += (rgb(c) - self.col) * m[..., None]
        if rough is not None: self.rough += (rough - self.rough) * m
        if metal is not None: self.metal += (metal - self.metal) * m

    def cells(self, n, k, warp=0.0, x=None, y=None):
        """The ground broken up into pieces, about n to a meter. Gives how far each point is from the edge of its piece (0 to about 1), a random number for each piece,
        and where the middle of the piece lies. The pieces at the sides are the same on all tiles."""
        x, y = self.x if x is None else x, self.y if y is None else y
        if warp: x, y = x + warp * self.noise(k + 1, 5, 13, 1.0), y + warp * self.noise(k + 2, 5, 13, 1.0)
        ring = max(1, math.ceil(0.13 * n)); own, all_ = (np.random.default_rng((s, k, n)).uniform(size=(3, n, n)) for s in (self.seed + 1, 0))
        at = np.arange(n); inner = (at >= ring) & (at < n - ring); inner = inner[:, None] & inner[None]; r = np.where(inner, own, all_)
        ci, cj = np.floor(y * n).astype(int), np.floor(x * n).astype(int); best = np.full(x.shape, 9.0); second = best.copy(); who = np.zeros(x.shape); px, py = np.zeros(x.shape), np.zeros(x.shape)
        for di in range(-2, 3):
            for dj in range(-2, 3):
                i, j = ci + di, cj + dj; a, b, w = r[:, i % n, j % n]; qx, qy = (j + 0.08 + 0.84 * a) / n, (i + 0.08 + 0.84 * b) / n; d = np.hypot(x - qx, y - qy) * n
                new = d < best; second = np.where(new, best, np.minimum(second, d)); best = np.where(new, d, best); who = np.where(new, w, who); px = np.where(new, qx, px); py = np.where(new, qy, py)
        return second - best, who, px, py

    def line(self, points, wobble=0.012, k=60):
        """How far every point is from a line, in meters, and on which side."""
        x, y = self.x + wobble * self.noise(k, 3, 30, 1.0) * self.mid, self.y + wobble * self.noise(k + 1, 3, 30, 1.0) * self.mid; best, side = np.full(x.shape, 9.0), np.zeros(x.shape)
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            ux, uy = bx - ax, by - ay; t = np.clip(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy), 0, 1); d = np.hypot(x - ax - t * ux, y - ay - t * uy)
            new = d < best; best = np.where(new, d, best); side = np.where(new, np.sign(ux * (y - ay) - uy * (x - ax)), side)
        return best, side

    # ---------------------------------------------------------------- what the ground is made of

    def sand(self, rough, cracks=()):
        """Open ground: smooth where rough is 0, cracked into clods where it is 1."""
        big = self.noise(1, 5, 16, 0.8); r = smooth(0.22, 0.80, rough + 0.17 * big); tone, fine = self.noise(2, 1, 9, 0.9), self.noise(3, 45, 165, 0.1); swell = self.noise(4, 4, 34, 1.5)
        self.fill(SAND); self.paint(CLAY, r); h = swell * 0.0042 + fine * 0.00030
        lines = 1 - np.abs(self.noise(5, 3, 18, 1.2)); lines = smooth(0.84, 1.0, lines) * smooth(-0.7, 0.9, self.noise(6, 2, 8, 0.8)) * (1 - r)      # cracks in the crust
        plates, wp, *_ = self.cells(5, 40, 0.035); rims = (1 - smooth(0.0, 0.10, plates)) * smooth(-0.5, 0.9, self.noise(9, 4, 12, 0.7)) * (1 - r)      # and where its plates meet
        h += (1 - r) * 0.0035 * wp * smooth(0, 0.12, plates) - lines * 0.0045 - rims * 0.0050
        a, wa, *_ = self.cells(8, 10, 0.030); b, wb, *_ = self.cells(18, 20, 0.014); c, wc, *_ = self.cells(40, 30, 0.005)
        split = smooth(-1.1, 0.5, self.noise(7, 4, 12, 0.7)); crumbs = smooth(-0.6, 0.8, self.noise(8, 5, 16, 0.7))      # some of the cracks are filled in with sand again, and there are not chips everywhere
        top = smooth(0.0, 0.34, a) * (0.45 + 0.55 * wa); chips = smooth(0.0, 0.42, b) * (0.2 + 0.8 * wb); grit = smooth(0, 0.5, c) * wc
        h += r * (0.026 * top * (0.35 + 0.65 * split) + 0.017 * chips * (0.25 + 0.75 * crumbs) + 0.0035 * grit - 0.022)
        gap = np.clip((1 - smooth(0.02, 0.24, a)) * (0.45 + 0.8 * (1 - wa)) * split + 0.75 * (1 - smooth(0.02, 0.32, b)) * (1.15 - wb) * crumbs, 0, 1)
        self.paint(CREST, r * smooth(0.30, 0.85, top * 0.55 + chips * 0.55) * 0.72); self.paint(CREVICE, r * gap * 0.88); self.paint(CREVICE, np.maximum(lines * 0.42, rims * 0.40)); self.paint(CREST, (1 - r) * smooth(0.10, 0.17, plates) * (1 - smooth(0.17, 0.32, plates)) * (wp > 0.5) * 0.22)
        self.paint((120, 86, 58), smooth(0.2, 2.0, tone) * 0.34); self.paint((92, 80, 74), smooth(0.2, 2.0, -tone) * 0.38)
        self.paint(CREST, smooth(0.9, 2.6, fine) * 0.22); self.paint(CREVICE, smooth(1.0, 2.8, -fine) * 0.22); self.rough = 0.93 + 0.03 * (1 - r)
        for points, depth in cracks:                       # where a crust has slid over the next
            d, side = self.line(points); on = smooth(0, 0.05, self.edge); h += on * depth * np.where(side > 0, 1, 0) * np.exp(-d / 0.05); self.paint(CREVICE, on * (1 - smooth(0.002, 0.011, d)) * 0.55)
            self.paint(CREST, on * (side > 0) * smooth(0.003, 0.010, d) * (1 - smooth(0.010, 0.030, d)) * 0.35)
        self.h = h; return self

    def asphalt(self):
        fine, tone, mids = self.noise(11, 50, 165, 0.0), self.noise(12, 1, 9, 0.9), self.noise(13, 12, 60, 0.7); a, w, *_ = self.cells(58, 40, 0.0)
        self.fill(ASPHALT); self.paint((31, 32, 31), smooth(0.2, 2.2, tone) * 0.5); self.paint((18, 19, 18), smooth(0.2, 2.2, -tone) * 0.5)
        chip = smooth(0.12, 0.45, a) * smooth(0.72, 0.95, w); self.paint(STONE_CHIP, chip * 0.55); self.paint(TAR, smooth(0.8, 2.4, -fine) * 0.5); self.paint(TAR, smooth(1.2, 2.6, -mids) * 0.3)
        self.h = fine * 0.0005 + mids * 0.0006 + chip * 0.0011; self.rough = 0.86 - 0.08 * chip + 0.04 * smooth(0, 2, tone); return self

    def concrete(self, c=PAVING, stains=1.0):
        fine, tone, mids, flake = self.noise(21, 50, 165, 0.1), self.noise(22, 1, 9, 0.9), self.noise(23, 10, 60, 0.8), self.noise(24, 5, 90, 1.2)
        self.fill(c); self.paint(PAVING_PALE, smooth(0.0, 2.0, flake) * 0.42 * stains); self.paint(PAVING_DEEP, smooth(0.1, 2.1, -tone) * 0.40 * stains); self.paint(PAVING_PALE, smooth(0.3, 2.2, tone) * 0.25 * stains)
        self.paint(PAVING_DEEP, smooth(0.9, 2.4, -fine) * 0.35); self.paint(PAVING_PALE, smooth(0.9, 2.4, fine) * 0.25); pits = smooth(1.9, 2.7, -mids); self.paint(SOOT, pits * 0.45)
        self.h = fine * 0.0004 + flake * 0.0007 - pits * 0.003; self.rough = 0.88 - 0.05 * smooth(0, 2, flake); return self

    def over(self, other, m):
        """Lays another tile's ground over this one, where m is 1."""
        m = np.clip(m, 0, 1)
        for k in ("h", "rough", "metal", "shade"): setattr(self, k, getattr(self, k) * (1 - m) + getattr(other, k) * m)
        self.col = self.col * (1 - m[..., None]) + other.col * m[..., None]; return self

    def like(self): t = object.__new__(Tile); t.__dict__.update(self.__dict__); t.h, t.rough, t.metal, t.shade, t.col = np.zeros_like(self.h), np.full_like(self.h, 0.95), np.zeros_like(self.h), np.ones_like(self.h), self.col.copy(); return t

    def crack(self, points, width=0.006, depth=0.008, color=SOOT, wobble=0.010, chip=0.0):
        d, _ = self.line(points, wobble); w = width * (0.6 + 0.4 * smooth(-1, 1, self.noise(62, 5, 30, 0.8))); m = 1 - smooth(w * 0.45, w, d); self.h -= depth * m; self.paint(color, m * 0.85)
        if chip: self.paint(PAVING_PALE, (1 - smooth(w, w + chip, d)) * (1 - m) * smooth(-0.5, 1.2, self.noise(63, 8, 40, 0.6)) * 0.5)

    def maps(self):
        """What is saved: color, normal, roughness and metal, each a picture with the north side on top."""
        gy, gx = np.gradient(self.h, 1 / self.n); normal = np.dstack([-gx, gy, np.ones_like(gx)])
        def down(a): s = a.shape[0] // FINE; return a.reshape(s, FINE, s, FINE, -1).mean((1, 3))
        normal = down(normal / np.linalg.norm(normal, axis=2, keepdims=True)); normal /= np.linalg.norm(normal, axis=2, keepdims=True)
        # A little of the shade the relief throws on itself, which the game's light does not work out
        return {"albedo": np.clip(down(self.col * self.shade[..., None]) * LIGHT, 0, 1), "normal": normal * 0.5 + 0.5, "roughness": np.clip(down(self.rough), 0, 1), "metallic": np.clip(down(self.metal), 0, 1)}


# ---------------------------------------------------------------- desert

# Each classic tile: its corners, how cracked the ground is over its middle (four rows of four, 0 to 9), and the edges of the crust: lines, and how high one side stands
DESERT = {
    "edg1000": ("1110", "9999 9569 7774 9552"), "edg1001": ("1100", "9889 6236 1121 1121"), "edg1002": ("1010", "9320 7522 7321 9511"), "edg1003": ("1010", "9512 7610 8211 9111"),
    "edg2000": ("0101", "3388 2828 1898 1299"), "edg2001": ("0011", "1222 5542 6826 9979"), "edg2002": ("0011", "2121 1225 9578 8696"), "edg2003": ("1111", "2697 8389 9997 9989"),
    "edg3000": ("1111", "6761 4994 9698 9988"), "edg3001": ("0011", "0120 0211 9716 9976"),
    "edg4000": ("1111", "7888 9999 9789 6999"), "edg4001": ("1111", "7589 9898 4895 8686"), "edg4002": ("1111", "7698 6686 7446 6989"), "edg4003": ("1111", "8499 7588 9488 9989"), "edg4004": ("1111", "9895 5379 9578 9788"),
    "edg4005": ("1111", "5959 7598 8973 9786"), "edg4006": ("1111", "7999 7897 7897 8968"), "edg4007": ("1111", "7859 6768 9998 7978"), "edg4008": ("1111", "9664 5769 8999 8765"),
    "edg5000": ("0000", ""), "edg5001": ("0000", "", ([(0.06, 0.50), (0.20, 0.72), (0.38, 0.86), (0.60, 0.95)], 0.007)), "edg5002": ("0000", "", ([(0.58, 0.22), (0.76, 0.17), (0.95, 0.24)], 0.008), ([(0.08, 0.66), (0.30, 0.58)], 0.004)),
    "edg5003": ("0000", "", ([(0.28, 0.40), (0.52, 0.47), (0.60, 0.64)], 0.004)), "edg5004": ("0000", "", ([(0.36, 0.05), (0.42, 0.15), (0.58, 0.13), (0.62, 0.05)], 0.008)), "edg5005": ("0000", "0111 1121 0002 1001", ([(0.14, 0.44), (0.40, 0.35), (0.62, 0.42), (0.84, 0.34)], 0.005)),
    "edg5006": ("0000", "", ([(0.10, 0.30), (0.34, 0.26), (0.55, 0.36), (0.90, 0.28)], 0.005), ([(0.55, 0.72), (0.86, 0.66)], 0.004)), "edg5007": ("0000", "", ([(0.52, 0.95), (0.66, 0.78), (0.80, 0.74), (0.94, 0.84)], 0.008), ([(0.12, 0.24), (0.36, 0.18)], 0.004)),
    "edg5008": ("0000", "1300 1121 1321 0100", ([(0.05, 0.27), (0.24, 0.24), (0.40, 0.10), (0.52, 0.04)], 0.010), ([(0.05, 0.78), (0.34, 0.68), (0.62, 0.70), (0.92, 0.62)], 0.008)),
    "edg6000": ("0001", "0120 1232 0016 0203", ([(0.30, 0.30), (0.46, 0.24)], 0.005)), "edg6001": ("0001", "0014 2323 2214 1463"), "edg6002": ("0011", "0045 4252 5631 6745"), "edg6003": ("0010", "0410 2511 6641 9830"),
    "edg6004": ("0101", "1435 0337 0465 1673"), "edg6005": ("1010", "8754 7862 9740 4552"), "edg6006": ("1010", "3620 3810 6433 8762"), "edg6007": ("0101", "2786 2556 1675 5645"),
    "edg6008": ("1100", "4578 1157 2134 2332", ([(0.06, 0.62), (0.26, 0.70), (0.44, 0.80), (0.62, 0.72)], 0.009)), "edg6009": ("1100", "6477 6476 3446 4423"), "edg6010": ("1100", "8658 6526 1438 2346"), "edg6011": ("1000", "7750 3260 5231 1211"),
    "edg7000": ("0100", "3534 0565 2455 0433"), "edg7001": ("1010", "6341 8211 7442 7951"), "edg7002": ("0100", "0116 2163 1331 0122", ([(0.06, 0.28), (0.34, 0.24), (0.52, 0.34)], 0.006)), "edg7003": ("1011", "6772 8950 9996 9997"),
    "edgs000": ("1100", "7997 9898 6661 2233"), "edgs001": ("1100", "8868 7569 6546 2222"), "edgs002": ("1101", "8997 8989 4677 3299"), "edgs003": ("0101", "4886 2649 1559 2659"), "edgs004": ("0101", "2256 1114 3287 2548")}


def spread(digits, x, y):
    """Sixteen numbers, evened out over the tile."""
    a = np.array([[int(c) for c in row] for row in digits.split()], float) / 9; near = [np.exp(-0.5 * ((p[..., None] - (np.arange(4) + 0.5) / 4) / 0.13) ** 2) for p in (y, x)]
    near = [n / n.sum(-1, keepdims=True) for n in near]; return np.einsum("hwi,hwj,ij->hw", *near, a)


def desert(name, ppm, pad):
    c, digits, *cracks = DESERT[name]; t = Tile(ppm, pad, 1 + list(DESERT).index(name)); r = corners(c, t.x, t.y)
    if digits: m = smooth(SHARE - 0.03, 0.34, t.edge); r = r * (1 - m) + spread(digits, t.x, t.y) * m
    return t.sand(r, cracks).maps()


# ---------------------------------------------------------------- road

GUTTER_WIDE, STRIPE = 0.08, 0.062
# Each classic tile: where the open ground is (corners), and what else there is on it
ROAD = {"road01": ("0000", "gutter N"), "road02": ("0000", ""), "road03": ("0000", "gutter E"), "road04": ("0000", "gutter NE"), "road05": ("0000", "gutter S"), "road06": ("0000", "stripe across"), "road07": ("0000", "stripe along"),
        "road08": ("0000", "grime"), "road09": ("0000", "gutter W"), **{"road%02d" % k: (c, "broken") for k, c in zip(range(10, 22), "0001 0011 0011 0010 1010 1010 1000 1100 1100 0100 0101 0101".split())},
        **{"road%02d" % k: (c, "worn") for k, c in zip(range(22, 34), "1110 1100 1100 1101 0101 0101 0111 0011 0011 1011 1010 1010".split())},
        "road34": ("0000", "hole"), "road35": ("0000", "ring"), "road36": ("0000", "pit"), "road37": ("0000", "two"), "road38": ("0000", "scrape"), "road39": ("0000", "crumbled")}
# Where a yellow line wears off: road06_fade_e_1 is painted like road06 at its west side and bare like road02 at its east side. Two of each, which wear off in different places
FADES = {f"road{k}_fade_{side.lower()}_{n}": (k, side, n) for k, sides in (("06", "EW"), ("07", "NS")) for side in sides for n in (1, 2)}
ROAD.update({name: ("0000", "stripe across" if k == "06" else "stripe along") for name, (k, _, _) in FADES.items()})
# How cracked the open ground is on them, where it is not all cracked: north of a road it is mostly smooth
GROUND = {"road16": "5555", "road17": "0000", "road18": "0000", "road19": "5555", **{k: "0099" for k in ("road22", "road23", "road24", "road25")}}
BLOBS = {"hole": [(0.50, 0.50, 0.25)], "two": [(0.60, 0.29, 0.16), (0.46, 0.77, 0.17), (0.28, 0.80, 0.12)], "scrape": [(0.32, 0.42, 0.13), (0.42, 0.60, 0.17), (0.28, 0.76, 0.12), (0.60, 0.72, 0.11)], "pit": [(0.55, 0.55, 0.20), (0.40, 0.46, 0.12)], "crumbled": [(0.50, 0.42, 0.26), (0.54, 0.66, 0.30)]}


def grimy(t, m): t.paint(GRIME, m * smooth(-0.9, 1.3, t.noise(15, 30, 150, 0.2)) * 0.80); t.paint(RUST, m * smooth(0.9, 2.2, t.noise(16, 25, 120, 0.3)) * 0.35)


def worn(t, name):
    """How far the paint has worn off: 0 at the side where the line goes on, and so much at the other that nothing is left."""
    if name not in FADES: return 0
    _, side, n = FADES[name]; s = {"E": t.x, "W": 1 - t.x, "S": t.y, "N": 1 - t.y}[side]; half = 0.44 if n == 1 else 0.58
    s = s + (0.10 * t.noise(35, 3, 9, 0.7) + 0.05 * t.noise(36, 9, 30, 0.6)) * smooth(0.04, 0.2, t.edge)
    return 2.5 * smooth(half - 0.42, half + 0.36, s) + 9 * smooth(half + 0.20, 0.97, s)


def road(name, ppm, pad):
    c, kind = ROAD[name]; t = Tile(ppm, pad, 1 + list(ROAD).index(name) + 60).asphalt(); x, y = t.x, t.y; open_ = corners(c, x, y); far = np.zeros_like(x) - 9.0
    for bx, by, r in BLOBS.get(kind, ()): far = np.maximum(far, 1 - np.hypot(x - bx, y - by) / r)
    if kind == "ring": d = np.hypot((x - 0.50) / 1.05, y - 0.55); far = 1 - np.abs(d - 0.32 - 0.05 * (x < 0.4)) / (0.05 + 0.07 * smooth(0.75, 0.2, x))
    if kind in BLOBS or kind == "ring": far = np.maximum(far, -1) + smooth(0.05, 0.16, t.edge) * (0.22 * t.noise(31, 2, 7, 0.8) + 0.10 * t.noise(32, 8, 24, 0.8)); open_ = np.where(t.edge > 0.04, 0.5 + 0.5 * np.clip(far, -1, 1), 0)
    if kind in ("pit", "crumbled"):
        m = smooth(0.42, 0.62, open_ + 0.09 * t.noise(17, 4, 20, 0.8)); a, w, *_ = t.cells(15, 50, 0.018); b, wb, *_ = t.cells(34, 53, 0.008); crack = 1 - smooth(0.03, 0.16, a); loose = m * (w > 0.55)
        t.h += m * (0.007 * (w - 0.6) + 0.006 * smooth(0, 0.4, a)) - m * crack * 0.010 + loose * (smooth(0, 0.4, b) * 0.007 * wb - 0.005); t.paint(TAR, m * crack * 0.9); t.paint(TAR, m * (0.30 + 0.35 * (w > 0.55)), 0.75); t.paint(STONE_CHIP, loose * smooth(0.25, 0.6, b) * (wb > 0.55) * 0.55)
        if kind == "pit": k = smooth(0.62, 0.85, open_ + 0.10 * t.noise(18, 4, 18, 0.8)); t.h -= k * 0.022; t.paint(SOOT, k * 0.85); t.crack([(0.12, 0.30), (0.34, 0.40), (0.58, 0.52), (0.86, 0.46)], 0.016, 0.014, SOOT); t.crack([(0.52, 0.55), (0.46, 0.76), (0.20, 0.88)], 0.012, 0.010, SOOT); t.crack([(0.56, 0.50), (0.62, 0.24), (0.58, 0.10)], 0.010, 0.010, SOOT)
    elif max(c) > "0" or kind in BLOBS or kind == "ring":
        if max(c) > "0": open_ = np.clip(open_ + (0.11 * t.noise(31, 2, 8, 0.8) + 0.05 * t.noise(32, 8, 20, 0.8)) * smooth(0, 0.3, open_) * smooth(1, 0.7, open_), 0, 1)      # so that the edge does not run straight
        ground = t.like().sand(corners([int(k) / 9 for k in GROUND.get(name, "9999")], x, y)); soft = kind in ("worn", "two", "scrape", "ring"); patch = kind in BLOBS or kind == "ring"
        big = 0.13 * t.noise(17, 5, 16, 0.8) * (0.35 if patch else 1)
        a, w, px, py = t.cells(11, 50, 0.020); at = np.clip(corners(c, px, py), 0, 1) * 0.4 + open_ * 0.6 if not patch else open_; chunk = at + (w - 0.5) * 0.10 * (not patch) + big * 0.4
        gone = smooth(0.485, 0.515, chunk)                                         # the edge runs around whole chunks
        b, wb, bx, by = t.cells(27, 53, 0.010); fray = open_ + big * 0.6 + (wb - 0.5) * (0.42 if soft else 0.20); bits = smooth(0.49, 0.51, fray)
        sand = np.maximum(gone, bits) if not soft else bits
        near = np.exp(-((open_ - 0.5) / (0.19 if soft else 0.13)) ** 2)                # how close to the edge
        rubble = sand * near * (wb < (0.50 if soft else 0.40)) * smooth(0.06, 0.24, b); chunks = gone * (1 - 0) * near * (w < 0.34) * smooth(0.05, 0.16, a) * (not soft); loose = np.maximum(rubble, chunks)
        dark = t.like(); dark.__dict__.update({k: getattr(t, k).copy() for k in ("h", "rough", "metal", "shade", "col")})
        ground.shade = 1 - 0.55 * near * (1 - smooth(0.50, 0.66, open_)); t.h += 0.012; ground.h += 0.002
        t.over(ground, sand); t.paint(TAR, (1 - sand) * near * (0.55 if not soft else 0.35)); t.paint(CLAY, (1 - sand) * smooth(0.25, 0.5, open_) * smooth(0.0, 1.4, t.noise(19, 20, 120, 0.4)) * (0.45 if soft else 0.18))
        dark.h += 0.010 + 0.010 * np.where(chunks > rubble, w, wb); dark.paint(STONE_CHIP, np.full_like(x, 0.45)); t.over(dark, loose * 0.92)
        t.paint(SOOT, (1 - smooth(0.0, 0.10, np.where(sand > 0.5, b, 1))) * near * sand * 0.55)
        if kind == "hole": ring = smooth(0.22, 0.32, open_) * (1 - smooth(0.42, 0.50, open_)); t.paint(TAR, ring * 0.7); t.h -= ring * 0.005
    if kind == "grime": grimy(t, np.ones_like(x))
    if kind.startswith("stripe"):
        d = np.abs((y if kind.endswith("across") else x) - 0.5); m = (1 - smooth(STRIPE - 0.004, STRIPE + 0.004, d + 0.0025 * t.noise(25, 8, 60, 0.6))) * smooth(-1.75, -0.95, t.noise(26, 12, 150, 0.45) - 0.35 * smooth(0, 2, t.noise(27, 5, 20, 0.6)) - worn(t, name)); t.paint(YELLOW, m * (0.93 - 0.16 * np.minimum(worn(t, name), 2.5)), 0.70); t.h += m * 0.0006
    if kind.startswith("gutter"):
        side = kind.split()[1]; far = {"N": y, "S": 1 - y, "E": 1 - x, "W": x, "NE": np.maximum(y, 1 - x)}[side]; along = x if side in "NS" else y
        grimy(t, 1 - smooth(GUTTER_WIDE, 0.42, far + 0.05 * t.noise(28, 5, 12, 0.6))); pan = t.like().concrete(GUTTER, 0.7); m = 1 - smooth(GUTTER_WIDE - 0.003, GUTTER_WIDE + 0.003, far)
        pan.paint(PAVING_DEEP, smooth(0.045, GUTTER_WIDE, far + 0.008 * t.noise(29, 10, 60, 0.6)) * 0.45); joint = 1 - smooth(0.003, 0.008, np.minimum(along % 1, 1 - along % 1)); pan.h -= joint * 0.004; pan.paint(SOOT, joint * 0.7); pan.h += 0.004
        t.over(pan, m); t.paint(SOOT, np.exp(-((far - GUTTER_WIDE - 0.004) / 0.006) ** 2) * 0.55)
    return t.maps()
