"""The floors of rooms seen from straight above, painted out of formulas: wooden boards and cement tiles. See ground_faces.py.

Boards run north to south, five to a tile, and lie the same way in all tiles. Two of the five end where the tile does, so they look as they like. The other
three go on in the next tile: near its north and south side each of them is the same in all tiles, whatever it is like between. So any two tiles fit.
Cement tiles have a joint all around, so they always fit.
"""
import functools
import numpy as np
from ground_faces import Tile, rgb, smooth, spread

SIDES = (0.0, 0.197, 0.404, 0.598, 0.803, 1.0)             # of the boards, from west to east
ENDING = (0, 3)                                            # the boards that end with the tile
GAP, HOLE = (13, 11, 10), (9, 8, 8)
# The kinds of wood: the classic tile, colors of boards, that of a board where it goes on in the next tile, how far boards differ in brightness,
# how worn they are, and which of the eight have a board with its end broken off: few, since they catch the eye
WOODS = {
    "brown": ("crbm004", [(66, 50, 43), (66, 45, 39), (67, 59, 50), (55, 43, 37), (75, 61, 50)], (64, 51, 44), 0.12, 0.45, ()),
    "gray": ("crbm007", [(60, 55, 50), (66, 61, 55), (57, 47, 43), (63, 52, 46), (56, 53, 50)], (61, 54, 49), 0.11, 0.40, ()),
    "pale": ("crbm013", [(142, 114, 102), (148, 124, 112), (131, 97, 83), (116, 77, 62), (128, 112, 102)], (134, 107, 95), 0.12, 1.0, (7, 8))}
WOOD = {f"{color}_{k}": (color, k) for color in WOODS for k in range(1, 9)}


@functools.lru_cache(40)
def grain(n, seed, low, high, long, slope=0.6):
    """Streaks along y, with waves of low to high a meter across them and up to long a meter along them, going round every meter."""
    rng = np.random.default_rng((seed, 11)); f, g = np.fft.fftfreq(n, 1 / n)[:, None], np.arange(n // 2 + 1)[None]; on = (g >= low) & (g <= high) & (np.abs(f) <= long)
    full = np.zeros((n, n // 2 + 1), complex); i, j = np.nonzero(np.broadcast_to(on, full.shape)); w = rng.normal(size=(2, len(i)))
    full[i, j] = (w[0] + 1j * w[1]) * j ** -slope * np.exp(-(f[i, 0] / long) ** 2 * 1.5); out = np.fft.irfft2(full, (n, n)); return (out / out.std()).astype(np.float32)


def wood(name, ppm, pad):
    color, number = WOOD[name]; _, colors, usual, vary, wear, broken = WOODS[color]; t = Tile(ppm, pad, 1); n = t.n; kind = list(WOODS).index(color)
    rng = np.random.default_rng((kind, number, 5)); same = np.random.default_rng((kind, 77))
    x, y = np.clip(t.x, 0, 1 - 1e-6) if pad == 0 else t.x % 1, t.y % 1; row = t.i[:, None]
    board = np.searchsorted(SIDES, x, side="right") - 1; col = np.zeros((*x.shape, 3)); h, end = np.zeros_like(x), np.full_like(x, 9.0); hole, light = np.zeros_like(x), np.ones_like(x)
    shift, own, bow = np.zeros_like(x), np.ones_like(x), np.zeros_like(x); spots, knots, u = [], [], x.copy(); fray = grain(n, 5, 6, 45, 2)
    joints = {b: [float(rng.choice((0.26, 0.5, 0.74)) + rng.uniform(-0.035, 0.035))] if rng.random() < (0.3 if b in ENDING else 0.8) else [] for b in range(5)}
    last = None; bag = []; torn_off = {7: 4, 8: 2}[number] if number in broken else None
    if torn_off: joints[torn_off] = joints[torn_off] or [0.5]
    for b in range(5):
        here = board == b; a, z = SIDES[b], SIDES[b + 1]; common = (rgb(usual) * (1 + 0.35 * vary * same.uniform(-1, 1)), same.uniform()); cuts = [0.0, *joints[b], 1.0]
        for k, (y0, y1) in enumerate(zip(cuts, cuts[1:])):
            if not bag: bag = list(rng.permutation(len(colors)))
            pick = bag.pop() if bag[-1] != last or len(bag) == 1 else bag.pop(0); last = pick; tone = rgb(colors[pick]) * (1 + vary * rng.uniform(-1, 1))
            m = here & (y >= y0) & (y < y1); w = np.ones_like(x)          # 1 where it is as this board likes, 0 where it is as in all tiles
            if b not in ENDING:
                if y0 == 0: w = w * smooth(0.015, 0.24, y)
                if y1 == 1: w = w * smooth(0.015, 0.24, 1 - y)
            col[m] = (common[0] + (tone - common[0]) * w[..., None])[m]; own[m] = w[m]; shift[m] = rng.uniform() if b in ENDING or len(cuts) > 2 else 0.37 * b + 0.11 * number
            h[m] += (w * (rng.uniform(-0.0012, 0.0012) + rng.uniform(-0.010, 0.010) * (x - (a + z) / 2)))[m]
            for at, way in ((y0, 1), (y1, -1)):
                if at in (0.0, 1.0) and b not in ENDING: continue
                d = (y - at) * way + 0.0011 * fray[row, (t.i[None] + 37 * k) % n]; torn = 0.0
                if b == torn_off and at not in (0.0, 1.0) and way == -1:                                    # the end has rotted or been kicked off, along the grain
                    long, from_, wide = rng.uniform(0.07, 0.14), rng.uniform(0.05, 0.4), rng.uniform(0.5, 0.8); s = (x - a) / (z - a)
                    torn = long * smooth(from_ - 0.12, from_ + 0.02, s) * (1 - smooth(from_ + wide - 0.02, from_ + wide + 0.14, s)) * (0.35 + 0.65 * (s if number % 2 else 1 - s) + 0.11 * grain(n, 6 + number, 5, 34, 1)[row, t.i[None]] + 0.05 * fray[row, t.i[None]])
                    hole = np.where(m, np.maximum(hole, 1 - smooth(torn - 0.003, torn + 0.003, d)), hole)
                end = np.where(m, np.minimum(end, d - torn), end)
                if not np.any(torn): spots += [(a + (z - a) * s + rng.uniform(-0.008, 0.008), at + way * rng.uniform(0.030, 0.042), m) for s in (0.24, 0.76)]
            if len(cuts) == 2: spots += [(a + (z - a) * s, 0.5 + rng.uniform(-0.01, 0.01), m) for s in (0.24, 0.76)]
            if y1 - y0 > 0.4 and rng.random() < 0.6: knots.append((rng.uniform(a + 0.05, z - 0.05), rng.uniform(max(y0 + 0.1, 0.25), min(y1 - 0.1, 0.75)), rng.uniform(0.008, 0.015), m))
    for kx, ky, r, m in knots:                                                                              # the grain runs around them
        dx, dy = x - kx, y - ky; u = np.where(m, u - dx * 0.75 * np.exp(-(dx / (3.2 * r)) ** 2 - (dy / (6 * r)) ** 2), u)

    def streaks(seed, *a):
        """Those of all tiles where a board goes on in the next, and its own elsewhere."""
        def at(g, s): f = (u + s) % 1 * n - 0.5; i = np.floor(f).astype(int); f = f - i; return g[row, i % n] * (1 - f) + g[row, (i + 1) % n] * f
        g = grain(n, seed + 20 * kind, *a); return (at(g, 0.0) * (1 - own) + at(g, shift) * own) / np.sqrt((1 - own) ** 2 + own ** 2)

    wide, mid, thin, patch = streaks(1, 6, 26, 3), streaks(2, 24, 80, 3, 0.4), streaks(3, 70, 170, 5, 0.1), streaks(4, 1, 7, 5, 0.4)
    t.col = col; t.col *= (1 + 0.085 * wide + 0.065 * mid + 0.04 * thin)[..., None]; dust, spread_ = t.noise(31, 1, 8, 0.8), t.noise(32, 12, 60, 0.7)
    dark, bright = rgb(colors[3]) * 0.55, rgb(colors[-1]) * 1.28
    def tint(c, m): t.col += (c - t.col) * np.clip(m, 0, 1)[..., None]
    tint(dark, smooth(0.5, 2.3, patch) * 0.45 * (0.6 + 0.4 * wear)); tint(bright, smooth(0.7, 2.4, -patch) * (0.18 + 0.22 * wear) * smooth(-1.2, 1.0, mid)); tint(rgb((92, 78, 64)) if color != "pale" else rgb((150, 124, 100)), smooth(0.6, 2.4, dust) * 0.28)
    if color == "pale": tint(rgb((126, 66, 40)), smooth(0.7, 2.2, -dust) * smooth(-0.6, 1.2, wide) * 0.55); tint(rgb((176, 152, 140)), smooth(0.9, 2.2, spread_ * 0.5 + mid) * 0.35)
    split = (1 - smooth(0.02, 0.10, np.abs(wide + 0.15 * thin))) * smooth(0.35, 1.3, streaks(7, 1, 12, 4, 0.5)) * own * smooth(6, 12, np.abs(np.gradient(wide, axis=1)) * n / 6.28); tint(rgb(GAP), split * 0.72)                                      # cracks along the grain
    h += 0.0007 * wide + 0.0007 * mid + 0.0003 * thin - 0.0030 * split; t.rough = 0.80 + 0.05 * np.clip(mid, -1, 1) + 0.05 * split
    for kx, ky, r, m in knots:
        d = np.hypot((x - kx) / r, (y - ky) / (1.5 * r)) * (1 + 0.05 * mid); m = m * (1 - smooth(0.9, 1.35, d)); tint(dark * 0.8, m * (0.62 + 0.25 * np.cos(d * 11))); h -= 0.0010 * m * smooth(0, 0.7, d)
    side = np.minimum(x - np.take(SIDES, board), np.take(SIDES, board + 1) - x); side = side - 0.0045 - 0.0013 * t.noise(33, 2, 14, 0.8); end = end - 0.0035
    near = np.minimum(side, end); gap = np.maximum(1 - smooth(-0.0010, 0.0014, near), 0)
    tint(bright, smooth(0.001, 0.004, near) * (1 - smooth(0.006, 0.014, near)) * (0.16 + 0.12 * wear) * smooth(-0.8, 1.0, spread_)); tint(dark * 0.8, (1 - smooth(0.0, 0.026, side)) * 0.42 + (1 - smooth(0, 0.035, end)) * 0.38)
    h += -0.0035 * (1 - smooth(0, 0.007, near)) - 0.010 * gap
    for sx, sy, m in spots:
        d = np.hypot(x - sx, y - sy); m = m * (1 - hole); rust = m * np.exp(-((x - sx) / 0.007) ** 2 - ((y - sy) / 0.024) ** 2); tint(rgb((44, 27, 20)), rust * 0.55)
        head = m * (1 - smooth(0.0032, 0.0048, d)); tint(rgb((30, 26, 24)), head * 0.9); h -= 0.0012 * m * (1 - smooth(0.004, 0.0075, d)); t.metal = np.maximum(t.metal, head * 0.5); t.rough = t.rough * (1 - head) + 0.6 * head
    tint(rgb(GAP), gap); tint(rgb(HOLE) * (1 + 0.5 * smooth(0, 1.5, spread_))[..., None], hole); h -= 0.013 * hole * (1 - gap); t.shade = (0.72 + 0.28 * smooth(0, 0.018, near)) * (1 - 0.25 * hole)
    t.rough = np.maximum(t.rough, 0.95 * np.maximum(gap, hole)); t.h = h; return t.maps()


# ---------------------------------------------------------------- cement

ROSE, TAN, BROWN, WORN, PEBBLE, PEBBLE_PALE, SOIL, SEAM = (146, 119, 108), (139, 107, 89), (104, 78, 57), (121, 118, 111), (142, 141, 134), (184, 183, 175), (66, 49, 37), (31, 25, 21)
# Each classic tile: color of the skin, where that has worn off (four rows of four, 0 to 9), where it is brown with dirt, how deep it has worn, and cracks
CEMENT = {
    "1": ("cmt1000", ROSE, "4331 5220 6210 6420", "0001 0000 0011 0002", 0.7), "2": ("cmt2000", TAN, "0001 0032 0013 0310", "1100 0010 0001 1000", 0.8),
    "3": ("cmt3000", ROSE, "4358 5786 5875 6654", "1000 0000 0000 0001", 1.0), "4": ("cmt4000", TAN, "0053 0021 8520 6416", "1000 1100 0001 0010", 1.0, [(0.99, 0.30), (0.90, 0.31), (0.83, 0.37), (0.74, 0.35), (0.66, 0.39), (0.60, 0.38), (0.53, 0.46), (0.51, 0.53), (0.45, 0.60)]),
    "5": ("cmt5000", TAN, "6137 5626 2136 3643", "3743 5953 6863 4336", 0.45), "6": ("cmt6000", TAN, "1365 1762 0342 0136", "4311 5224 6863 8963", 0.45, [(0.01, 0.62), (0.10, 0.66), (0.17, 0.65), (0.27, 0.60), (0.36, 0.64), (0.43, 0.63), (0.51, 0.71), (0.53, 0.79), (0.59, 0.87), (0.56, 0.99)]),
    "7": ("cmt7000", TAN, "7851 8732 7863 5520", "2147 1475 1254 3245", 1.0), "8": ("cmt8000", ROSE, "6432 2244 1521 7621", "1212 5743 4866 2257", 0.5)}


def cement(name, ppm, pad):
    _, skin, off, dirt, deep, *cracks = CEMENT[name]; t = Tile(ppm, pad, 40 + int(name)); t.mid = np.ones_like(t.x)      # nothing goes on in the next tile
    x, y = t.x % 1, t.y % 1; edge = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)); e = edge - 0.0045 - 0.0015 * t.noise(43, 6, 40, 0.8)
    big, tone, mids, fine = t.noise(41, 3, 14, 0.9), t.noise(42, 1, 6, 0.8), t.noise(44, 14, 60, 0.7), t.noise(45, 60, 165, 0.1); wear, soil = spread(off, x, y), spread(dirt, x, y)
    t.fill(skin); t.paint(TAN if skin == ROSE else ROSE, smooth(0, 2.0, tone) * 0.6); t.paint((160, 134, 121), smooth(0.4, 2.3, big) * 0.35); t.paint((104, 83, 71), smooth(0.6, 2.4, -mids) * 0.32); t.paint((160, 136, 124), smooth(0.9, 2.4, fine) * 0.25)
    t.paint(BROWN, smooth(0.25, 0.62, soil + 0.13 * big + 0.05 * mids) * 0.85); t.paint(SOIL, smooth(0.52, 0.95, soil + 0.12 * tone + 0.07 * mids) * 0.45); h = 0.0011 * big + 0.0004 * mids + 0.0002 * fine
    a, wa, *_ = t.cells(13, 60, 0.020); b, wb, *_ = t.cells(30, 70, 0.010); c, wc, *_ = t.cells(62, 80, 0.004)
    bare = wear + 0.17 * big + 0.10 * mids + 0.10 * (wa - 0.5); m = smooth(0.50, 0.56, bare); film = smooth(0.30, 0.60, bare) * (1 - m)                                        # where the skin is off, and where it is thin
    t.paint(WORN, film * 0.60); t.paint(WORN, m * 0.88); t.paint((84, 79, 72), m * smooth(0.1, 1.8, -mids) * 0.6)
    stone = smooth(0.05, 0.30, b) * smooth(0.40, 0.62, wb); grit = smooth(0.05, 0.4, c) * smooth(0.5, 0.9, wc); t.paint(PEBBLE, m * np.maximum(stone * 0.8, grit * 0.5)); t.paint(PEBBLE_PALE, m * stone * smooth(0.80, 0.97, wb) * 0.8)
    t.paint(SEAM, m * (1 - smooth(0.0, 0.10, b)) * smooth(0.35, 0.8, wb) * 0.45); rim = smooth(0.42, 0.50, bare) * (1 - smooth(0.50, 0.56, bare)); t.paint((172, 150, 138), rim * 0.40 * deep); t.paint(SEAM, smooth(0.50, 0.54, bare) * (1 - smooth(0.54, 0.62, bare)) * 0.45 * deep)
    h += -0.0052 * deep * m + m * (0.0036 * stone * wb + 0.0014 * grit) * (0.5 + 0.5 * deep) - film * 0.0005; pits = smooth(2.7, 3.3, t.noise(46, 25, 90, 0.4)) * (1 - m); t.paint(SEAM, pits * 0.6); h -= 0.002 * pits
    if name == "8": d = np.hypot((x - 0.86) / 0.13, (y - 0.80) / 0.11) + 0.16 * big; t.paint((122, 58, 34), (1 - smooth(0.35, 1.15, d)) * 0.62)                                    # rust, as in the classic one
    t.h = h; t.rough = 0.80 + 0.12 * m + 0.05 * smooth(0, 1, soil)
    for points in cracks: t.crack(points, 0.0042, 0.005, SEAM, 0.0055)
    grime = 0.5 + 0.18 * t.noise(47, 3, 16, 0.8); t.paint(SOIL, (1 - smooth(0.0, 0.075, e)) * np.clip(grime + 0.12, 0, 1)); t.paint(SEAM, (1 - smooth(0, 0.022, e)) * np.clip(grime, 0, 1))
    seam = 1 - smooth(-0.0012, 0.0016, e); t.paint(SEAM, seam, 0.95); t.h = t.h * (1 - seam) - 0.0040 * (1 - smooth(0, 0.012, e)) - 0.005 * seam; t.shade = 0.8 + 0.2 * smooth(0, 0.02, e); return t.maps()
