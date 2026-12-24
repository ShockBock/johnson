"""Builds the cave tiles: solid rock, its set of 2K maps, a .blend to look at them in, and one .glb per asset.

    blender -b --factory-startup --python tools/build_caves.py

Writes assets/caves/ and assets/source/caves.blend (not in git). Both are overwritten. build_vault.py uses the same rock behind its walls.

The rock is a landscape of broken chips, worked out as a height for every point, from which its normals, shadows and colors follow.
Along the edges of a tile all tops have one and the same pattern, which also looks the same after a quarter turn. So any tile fits
against any other, however each is turned, and no two need to look alike in the middle. Sides fit against each other in the same way.
"""
import math, os, sys
import bpy, bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tiles import ROOT, SIZE, assemble, done, export, finish_blend, game_material, manifest, say, write_maps

OUT = os.environ.get("CAVES_OUT", os.path.join(ROOT, "assets", "caves"))
BLEND = os.environ.get("CAVES_BLEND", os.path.join(ROOT, "assets", "source", "caves.blend"))
H = 2.0                                   # as high as a wall
LOOKS = 4                                 # different tops, and different sides
PPM, FINE, PAD = 256, 4, 8                # pixels a meter on the maps; how much finer it is worked out; margin around each patch
STEP = PPM + 2 * PAD
# The rest of the maps is free for the cave tiles still to come

# ---------------------------------------------------------------- where the rock is on the maps

def top_uv(look, x, y): return ((look % LOOKS * STEP + PAD + (x + 0.5) * PPM) / SIZE, (PAD + (y + 0.5) * PPM) / SIZE)
def side_uv(look, u, z): return ((look % LOOKS * STEP + PAD + u * PPM) / SIZE, (STEP + PAD + z * PPM) / SIZE)


def add_rock(bm, tops, sides, look, material, bottom=False):
    """Adds rock to a mesh. tops: (x0, y0, x1, y1) in the cell. sides: (which side, from, to)."""
    uv = bm.loops.layers.uv.verify()
    edge = {("-x"): min(t[0] for t in tops), "+x": max(t[2] for t in tops), "-y": min(t[1] for t in tops), "+y": max(t[3] for t in tops)}
    def quad(corners, uvs):
        f = bm.faces.new([bm.verts.new(c) for c in corners]); f.material_index = material; f.smooth = True
        for l, c in zip(f.loops, uvs): l[uv].uv = c
    for x0, y0, x1, y1 in tops:
        c = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        quad([(*p, H) for p in c], [top_uv(look, *p) for p in c])
        if bottom: quad([(*p, 0) for p in c[::-1]], [top_uv(look, *p) for p in c[::-1]])
    for which, a, b in sides:
        # Where a side lies in its cell: rock that ends before the edge of the cell passes the place itself. u runs to the right, as seen from outside
        axis, out = which[1], which[0] == "+"
        at = next((t[2] if axis == "x" else t[3]) if out else (t[0] if axis == "x" else t[1]) for t in sorted(tops, key=lambda t: (-1 if out else 1) * (t[2 if axis == "x" else 3] if out else t[0 if axis == "x" else 1]))
                  if (t[1] - 1e-6 <= a and b <= t[3] + 1e-6 if axis == "x" else t[0] - 1e-6 <= a and b <= t[2] + 1e-6))
        rising = (axis == "x") == out                       # does u grow with the coordinate?
        l, r = (a, b) if rising else (b, a)
        u = lambda t: 0.5 + t if rising else 0.5 - t
        spot = (lambda t, z: (at, t, z)) if axis == "x" else (lambda t, z: (t, at, z))
        quad([spot(l, 0), spot(r, 0), spot(r, H), spot(l, H)], [side_uv(look + "+x -x +y -y".split().index(which), u(t), z) for t, z in ((l, 0), (r, 0), (r, H), (l, H))])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)


# ---------------------------------------------------------------- the rock itself

N = PPM * FINE


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def chips(rng, tall, spacing, height, tilt):
    """Broken pieces piled over each other: the height of the uppermost at every point, and a shade of its own for each. Goes round in both directions."""
    rows, cols = tall * N, N
    h, shade = np.full((rows, cols), -9.0), np.zeros((rows, cols)); n = max(2, round(1 / spacing)); m = n * tall
    for j in range(m):
        for i in range(n):
            u, v = (i + rng.uniform(0, 1)) / n, (j + rng.uniform(0, 1)) / n
            r = spacing * rng.uniform(0.45, 0.85); w = int(r * 2.6 * N) + 2; cu, cv = int(u * N), int(v * N)
            iu, iv = np.arange(cu - w, cu + w + 1), np.arange(cv - w, cv + w + 1)
            x, y = np.meshgrid((iu + 0.5) / N - u, (iv + 0.5) / N - v)
            sides, turn = rng.integers(4, 7), rng.uniform(0, math.tau)
            far = np.max([(x * math.cos(a) + y * math.sin(a)) / rng.uniform(0.75, 1.25) for a in turn + (np.arange(sides) + rng.uniform(-0.25, 0.25, sides)) * math.tau / sides], axis=0)
            z = rng.uniform(0, height) + x * rng.uniform(-tilt, tilt) + y * rng.uniform(-tilt, tilt) - np.maximum(0, far - r) * rng.uniform(0.8, 1.8)
            at = np.ix_(iv % rows, iu % cols); old = h[at]; up = z > old
            h[at] = np.where(up, z, old); s = shade[at]; s[up] = rng.uniform(0, 1); shade[at] = s
    return h, shade


def grain(rng, tall, low, high, slope):
    """Cloudy noise between two scales, in waves a meter."""
    f = np.hypot(np.fft.fftfreq(tall * N, 1 / N)[:, None], np.fft.fftfreq(N, 1 / N)[None])
    keep = np.where((f >= low) & (f <= high), np.maximum(f, 1e-9) ** -slope, 0)
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((tall * N, N))) * keep).real
    return a / a.std()


def blur(a, meters):
    fy, fx = np.fft.fftfreq(a.shape[0], 1 / N)[:, None], np.fft.fftfreq(N, 1 / N)[None]
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (math.pi * meters) ** 2 * (fx * fx + fy * fy))).real


def rubble(rng, tall=1, turned=False, fine=False):
    """Height in meters, shade and grain. turned: the same after a quarter turn, for the border, and only of small pieces, so that nobody sees it repeat."""
    sizes = ((0.26, 0.026, 0.13, 0.42), (0.125, 0.018, 0.20, 0.36), (0.055, 0.008, 0.22, 0.22))
    if turned or fine: sizes = ((0.105, 0.017, 0.16, 0.42), (0.085, 0.015, 0.20, 0.36), (0.050, 0.008, 0.22, 0.22))
    h = np.zeros((tall * N, N)); tone = np.zeros_like(h)
    for spacing, height, tilt, weight in sizes:
        a, s = chips(rng, tall, spacing * (1.5 if turned else 1), height, tilt)
        if turned:
            hs, ss = np.stack([np.rot90(a, k) for k in range(4)]), np.stack([np.rot90(s, k) for k in range(4)])
            best = hs.argmax(0)[None]; a, s = np.take_along_axis(hs, best, 0)[0], np.take_along_axis(ss, best, 0)[0]
        h += a - a.mean(); tone += s * weight
    g = grain(rng, tall, 12, 400, 1.1)
    if turned: g = sum(np.rot90(g, k) for k in range(4)) / 2
    return h + g * 0.0012, tone, g


def mix(edge, own, w): return [e * w + o * (1 - w) for e, o in zip(edge, own)]


def look_of(h, tone, g):
    """The four maps of a patch of rock."""
    gy, gx = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 2, (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * N / 2
    n = np.dstack([-gx, -gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    deep = sum(np.maximum(0, blur(h, s) - h) / s * k for s, k in ((0.006, 0.9), (0.014, 1.2), (0.028, 1.6)))
    light = np.exp(-1.5 * deep); ridge = smooth(0.0006, 0.0035, h - blur(h, 0.010))
    # Near-black brown, warmer on some chips, with pale flecks where edges broke off
    c = lambda *v: np.array(v) / 255
    pick = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[..., None]
    col = pick(c(44, 42, 39), c(76, 66, 53), smooth(0.25, 0.8, tone))
    col = pick(col, c(128, 111, 86), ridge * smooth(-0.3, 1.4, g) * 0.75)
    col = pick(col, c(33, 34, 34), smooth(0.4, 2.0, -g) * 0.5) * (1 + 0.07 * np.clip(g, -2, 2))[..., None]
    col = pick(c(11, 11, 10), col, light * 1.05)
    rough = np.clip(0.88 + 0.05 * g * 0.5 - 0.10 * ridge + 0.06 * (1 - light), 0, 1)
    return {"albedo": col, "normal": n, "roughness": rough[..., None], "metallic": np.zeros_like(rough)[..., None]}


def shrink(a): return a.reshape(a.shape[0] // FINE, FINE, a.shape[1] // FINE, FINE, -1).mean((1, 3))


def make_maps():
    maps = {"albedo": np.full((SIZE, SIZE, 3), 0.15), "normal": np.full((SIZE, SIZE, 3), 0.5), "roughness": np.full((SIZE, SIZE, 1), 0.9), "metallic": np.zeros((SIZE, SIZE, 1))}
    maps["normal"][..., 2] = 1
    t = (np.arange(N) + 0.5) / N; near = np.minimum(t, 1 - t)
    border = rubble(np.random.default_rng(30), turned=True); w = 1 - smooth(0.045, 0.15, np.minimum(near[None], near[:, None]))
    upright = rubble(np.random.default_rng(31), 2, fine=True); ws = np.broadcast_to(1 - smooth(0.045, 0.15, near)[None], (2 * N, N))
    rims = []
    for k in range(LOOKS):
        for patch, tall in ((mix(border, rubble(np.random.default_rng(100 + k)), w), 1), (mix(upright, rubble(np.random.default_rng(200 + k), 2), ws), 2)):
            for name, a in look_of(*patch).items():
                a = shrink(a)
                if name == "normal": a = a / np.linalg.norm(a, axis=-1, keepdims=True)
                if tall == 1 and name == "albedo": rims += [np.rot90(a, q)[0] for q in range(4)]
                if name == "normal": a = a * 0.5 + 0.5
                a = np.pad(a, ((PAD, PAD), (PAD, PAD), (0, 0)), "wrap"); row = 0 if tall == 1 else STEP
                maps[name][row:row + a.shape[0], k * STEP:k * STEP + STEP] = a
        say("rock", k + 1, "of", LOOKS)
    off = max(np.abs(r - rims[0]).max() for r in rims); assert off < 0.04, ("tops don't fit together", off)
    return {k: a[::-1] for k, a in maps.items()}


CELL = (-0.5, -0.5, 0.5, 0.5)
ASSETS = {"caves_solid" + ("_%d" % (k + 1) if k else ""): ("underground.solid", [("solid_%d" % (k + 1), 0, 0)]) for k in range(LOOKS)}
COLLISION = {"solid_%d" % (k + 1): [(-0.5, -0.5, 0, 0.5, 0.5, H)] for k in range(LOOKS)}


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.unit_settings.system = "METRIC"
    mat = game_material("caves", write_maps(OUT, "caves", make_maps())); meshes = {}
    for k in range(LOOKS):
        bm = bmesh.new(); add_rock(bm, [CELL], [(s, -0.5, 0.5) for s in ("+x", "-x", "+y", "-y")], k, 0, bottom=True)
        assert len(bm.verts) == 8
        meshes["solid_%d" % (k + 1)] = done(bm, "solid_%d" % (k + 1), [mat])
    export(OUT, assemble("caves", ASSETS, meshes, COLLISION, {})); manifest(OUT, "caves", {"caves": {"alpha": "opaque"}}, ASSETS, COLLISION); finish_blend(BLEND)


if __name__ == "__main__": main()
