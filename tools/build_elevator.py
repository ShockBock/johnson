"""Builds the elevator of a vault: the walls of its shaft with the machinery, the doorway, the doors, and the car.

    blender -b --factory-startup --python tools/build_elevator.py        (after build_caves.py, whose rock it uses)

Writes assets/elevator/ (what the game needs) and assets/source/elevator.blend (not in git). Both are overwritten. Works as build_vault.py does.

After velev01, velev03, velev05, velvdr01 and velvdr02.frm of Fallout 2, which only draw what shows over the wall in front and through the door.
The rest is made up here. A shaft is 4 cells wide and 3 deep, the car 2 by 2, right behind the doorway in the middle of the near wall.
"""
import math, os, sys
import bmesh, bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_caves as caves
import build_vault as V
from build_vault import BEHIND, DOOR, DOORWAY, GAP, H, JAMB_Y, ROCK, SHORT, WHOLE, X0, X1, across, arc, bolt, both, ccw, circle, doorway, edges, ground, lin, mirrored, rect, rrect, slab, with_rock
from tiles import ROOT, assemble, export, finish_blend, game_material, load_maps, manifest

OUT = os.environ.get("ELEVATOR_OUT", os.path.join(ROOT, "assets", "elevator"))
BLEND = os.environ.get("ELEVATOR_BLEND", os.path.join(ROOT, "assets", "source", "elevator.blend"))
V.MATS += ["shaft", "panel", "black", "light", "shaft_floor"]


def surfaces():
    return {**V.surfaces(),
            "shaft": V.surface("shaft", lin(108, 116, 112), lin(131, 140, 134), lin(82, 90, 87), 0.0, 0.66, 0.9, 1.0, chip=lin(140, 148, 142)),
            "panel": V.surface("panel", lin(146, 150, 147), lin(168, 172, 167), lin(120, 125, 123), 0.35, 0.44, 0.5, 0.6, chip=lin(196, 198, 192)),
            "black": V.surface("black", lin(30, 32, 33), lin(42, 44, 44), lin(20, 21, 22), 0.3, 0.5, 0.6, 0.4, chip=lin(74, 78, 78)),
            "light": V.surface("light", lin(168, 174, 170), lin(188, 192, 186), lin(142, 148, 145), 0.2, 0.45, 0.7, 0.7, chip=lin(206, 208, 202)),
            "shaft_floor": V.surface("shaft_floor", lin(66, 72, 71), lin(84, 90, 87), lin(44, 49, 49), 0.0, 0.80, 0.6, 1.0, torus=True)}


# ---------------------------------------------------------------- the walls of the shaft

def wall(P, u0=-0.5, u1=0.5, cuts=(), runs=edges, front=None, back="shaft back"):
    """As slab() in build_vault.py, in the darker paint of the shaft."""
    poly = rect(u0, u1, 0, H)
    if not V.HI: P.part(poly, X0, X1, front=front, back=back, runs=runs); return
    P.part(rect(u0 + (0 if u0 == -0.5 else 0.014), u1 - (0 if u1 == 0.5 else 0.014), 0, H - 0.014), X0 + 0.014, X1 - 0.014, mat="joint", bevel=0)
    pull = lambda u: u - math.copysign(GAP, u) if abs(u) == 0.5 else u
    P.part(rect(pull(u0), pull(u1), 0, H), X0, X1, mat="shaft", bevel=0.012, cuts=list(cuts))


def pole(P, x, u, r, z0, z1, mat="steel", lo=8, **k): P.part(circle(x, u, r, lo=lo, hi=32), z0, z1, axis="z", mat=mat, bevel=0.0, runs=lambda p, q: None, **k)


def pipes(P, us, z0, z1, r, mat="light", straps=(), x=X1):
    """A row of thin pipes on the wall: one flat box in the game."""
    a, b = us[0] - r - 0.008, us[-1] + r + 0.008
    P.part(rect(a, b, z0, z1), x, x + 2 * r + 0.006, hi=False, runs=lambda p, q: "drop" if p[1] == q[1] == 0 else None)
    for u in us: P.part(circle(x + r + 0.002, u, r, hi=20), z0, z1, axis="z", mat=mat, bevel=0, lo=False)
    for v in straps: P.part(rect(a, b, v, v + 0.035), x, x + 2 * r + 0.008, mat="dark", bevel=0.004, lo=False)


def drop(p, q): return "drop" if p[1] == q[1] == 0 else None


def hatch(P, u0, u1, z0, z1, deep=0.022): return (rect(u0, u1, z0, z1), X1 - deep, X1 + 0.05)


def duct(P):
    """An air duct that bends out of the wall, with a grille in front, and a pipe down to the floor. Beside a post on its left."""
    wall(P, u0=-0.3, front="duct wall", cuts=[hatch(P, 0.36, 0.44, 0.04, 1.93)])
    side = [(X1 - 0.004, 0.78), (X1 + 0.20, 0.90)] + arc(X1 + 0.06, 1.74, 0.14, 0, 90, lo=4) + [(X1 - 0.004, 1.88)]
    P.part(side, -0.16, 0.22, axis="y", mat="dark", bevel=0.010, back=None, runs=lambda p, q: "drop" if p[0] == q[0] == X1 - 0.004 else None)
    P.part(rect(-0.20, 0.26, 0.74, 1.93), X1, X1 + 0.012, mat="steel", bevel=0.004, lo=False)                      # flange
    x = X1 + 0.20
    P.part(rrect(-0.12, 0.18, 0.98, 1.34, 0.02), x - 0.002, x + 0.045, mat="dark", bevel=0.006,
           cuts=[(rrect(-0.095, 0.155, 1.005 + k * 0.066, 1.05 + k * 0.066, 0.012), x + 0.012, x + 0.09) for k in range(5)])
    for v in (0.99, 1.33): 
        for u in (-0.108, 0.168): bolt(P, u, v, x + 0.045, 0.006)
    pole(P, X1 + 0.08, 0.03, 0.05, 0.0, 0.84)
    for v in (0.0, 0.42): P.part(circle(X1 + 0.08, 0.03, 0.068, hi=32), v, v + 0.05, axis="z", mat="dark", bevel=0.005, lo=False)


def conduits(P):
    """Two sunk channels, and a bundle of pipes from the top to the floor."""
    wall(P, front="conduits wall", cuts=[hatch(P, -0.40, -0.22, 0.05, 1.93), hatch(P, 0.24, 0.42, 0.05, 1.93)])
    for a, b in ((-0.42, -0.20), (0.22, 0.44)):
        for v in (0.30, 1.02, 1.70): P.part(rect(a, b, v, v + 0.05), X1 - 0.02, X1 + 0.012, mat="dark", bevel=0.004, lo=False)
        P.part(rect((a + b) / 2 - 0.02, (a + b) / 2 + 0.02, 0.05, 1.93), X1 - 0.03, X1 - 0.008, mat="dark", bevel=0.004, lo=False)
    pipes(P, [-0.075, -0.025, 0.025, 0.075], 0.0, 1.80, 0.02, straps=(0.22, 0.95, 1.62))
    P.part(rect(-0.13, 0.13, 1.76, 1.90), X1, X1 + 0.07, mat="dark", bevel=0.008)                                       # where they come out


def ball(P, x, u, z, r, mat):
    for d in (1, -1):
        P.part(circle(x, u, r, lo=8, hi=32), z, 0, axis="z", mat=mat, bevel=0, taper=[(z + d * r * 0.5, r * 0.13), (z + d * r * 0.86, r * 0.5), (z + d * r * 0.98, r * 0.8)])


def hood(P):
    """The great duct behind the car: out of a plate high on the wall, around a bend and down to the floor, and a pipe beside it."""
    wall(P, front="hood wall")
    P.part(rect(-0.24, 0.40, 1.38, 1.93), X1, X1 + 0.03, mat="dark", bevel=0.006)
    for u in (-0.20, 0.36):
        for v in (1.42, 1.65, 1.89): bolt(P, u, v, X1 + 0.03, 0.013)
    x = X1 + 0.03
    side = [(x - 0.004, 1.44), (x + 0.10, 1.36), (x + 0.10, 0.0), (x + 0.36, 0.0)] + arc(x + 0.08, 1.58, 0.28, 0, 90, lo=6) + [(x - 0.004, 1.86)]
    P.part(side, -0.16, 0.32, axis="y", mat="dark", bevel=0.012, back=None, runs=lambda p, q: "drop" if p[0] == q[0] == x - 0.004 or p[1] == q[1] == 0 else None)
    # Seams with rivets around the duct, where its lengths join
    for v in (0.42, 0.98): P.part(rect(x + 0.09, x + 0.368, v, v + 0.04), -0.168, 0.328, axis="y", mat="steel", bevel=0.004, lo=False)
    cx, u = X1 + 0.10, -0.33
    pole(P, cx, u, 0.055, 0.0, 1.28)
    for k in range(5): P.part(circle(cx, u, 0.069, hi=32), 0.02 + k * 0.27, 0.06 + k * 0.27, axis="z", mat="dark", bevel=0.005, lo=False)
    ball(P, cx, u, 1.32, 0.092, "light")
    P.part(circle(cx, 1.34, 0.05, lo=8, hi=24), u, -0.158, axis="y", mat="steel", bevel=0, front="drop")


def plain(P): wall(P, front="shaft front")


def junction(P):
    """A box of cables high up, with two pipes down to the floor."""
    wall(P, front="junction wall")
    P.part(rrect(-0.38, -0.10, 1.50, 1.86, 0.02), X1, 0, taper=[(X1 + 0.13, 0), (X1 + 0.15, 0.018)], mat="light", bevel=0.006)
    P.part(rrect(-0.345, -0.135, 1.54, 1.82, 0.015), X1 + 0.14, X1 + 0.156, mat="panel", bevel=0.003, lo=False)
    for v in (1.56, 1.80): bolt(P, -0.15, v, X1 + 0.156, 0.008, "dark")
    pipes(P, [-0.29, -0.19], 0.0, 1.50, 0.028, straps=(0.30, 1.00))


def control(P):
    """A control box with its red lamp, a deep slot beside it, and the cable down."""
    wall(P, front="control wall", cuts=[hatch(P, 0.20, 0.32, 0.55, 1.80, 0.03)])
    P.part(rect(0.20, 0.32, 0.55, 1.80), X1 - 0.04, X1 - 0.028, mat="black", bevel=0, lo=False)
    P.part(rrect(-0.34, 0.04, 0.98, 1.52, 0.02), X1, 0, taper=[(X1 + 0.075, 0), (X1 + 0.092, 0.016)], mat="dark", bevel=0.006)
    P.part(rrect(-0.30, -0.06, 1.05, 1.45, 0.015), X1 + 0.085, X1 + 0.100, mat="steel", bevel=0.004, lo=False)
    for k in range(3): P.part(rect(-0.27, -0.09, 1.10 + k * 0.05, 1.125 + k * 0.05), X1 + 0.09, X1 + 0.104, mat="black", bevel=0.002, lo=False)
    P.part(circle(-0.01, 1.42, 0.022, lo=8, hi=24), X1 + 0.09, 0, taper=[(X1 + 0.108, 0), (X1 + 0.116, 0.008)], mat="red", bevel=0.002)
    for v in (1.12, 1.24): P.part(circle(-0.01, v, 0.018, hi=20), X1 + 0.09, X1 + 0.104, mat="light", bevel=0.002, lo=False)
    pipes(P, [-0.20, -0.10], 0.0, 0.98, 0.022, mat="dark", straps=(0.30,))


def box(P):
    P.part(rrect(-0.20, 0.06, 1.18, 1.50, 0.02), X1, 0, taper=[(X1 + 0.085, 0), (X1 + 0.105, 0.018)], mat="dark", bevel=0.006)
    P.part(circle(-0.07, 1.36, 0.075, hi=40), X1 + 0.10, 0, taper=[(X1 + 0.112, 0), (X1 + 0.118, 0.008)], mat="light", bevel=0.002, lo=False)
    P.part(rect(-0.078, -0.062, 1.36, 1.42), X1 + 0.11, X1 + 0.121, mat="black", bevel=0, lo=False)
    pipes(P, [-0.07], 0.0, 1.18, 0.024, straps=(0.30, 0.80))


def meter(P):
    """A small box with a dial. Beside a post on its right."""
    wall(P, u1=0.3, front="meter wall"); box(P)


def meter_angle(P):
    """The same at the near corner of the shaft: the post, and the short wall toward the corridor, which is an ordinary vault wall outside."""
    wall(P, front="corner wall", back="drop", runs=lambda p, q: None if p[0] == q[0] == 0.5 else edges(p, q)); box(P)
    if V.HI: P.part(rect(X0 + 0.002, X1 - 0.002, 0, H - 0.002), 0.45, 0.5, axis="y", bevel=0.010, lo=False)
    if V.HI:
        P.part(rect(-0.5, X0, 0, H - 0.014), X0 + 0.014, X1 - 0.014, axis="y", mat="joint", bevel=0)
        P.part(rect(-0.5 + GAP, X0 - GAP, 0, H), X0, X1, axis="y", bevel=0.012)
    else: P.part(rect(-0.5, X0, 0, H), X0, X1, axis="y", runs=lambda p, q: "drop" if p[1] == q[1] == 0 or p[0] == q[0] == X0 else None)


def floor(P):
    P.part(rect(-0.5, 0.5, -0.5, 0.5), -0.05, -0.012, axis="z", mat="joint", bevel=0, lo=False)
    P.part(rect(-0.494, 0.494, -0.494, 0.494), -0.05, 0, axis="z", mat="shaft_floor", bevel=0.006, lo=False)
    P.part(rect(-0.5, 0.5, -0.5, 0.5), -0.05, 0, axis="z", hi=False, runs=lambda p, q: "drop")


# ---------------------------------------------------------------- the doorway and its doors

BEND, LIP, FLARE = 0.16, 0.17, 0.115               # radius of the opening's corners; how far the surround stands out from the wall, and how wide it is there
# Its section, from the wall to the rim: (outward from the opening, out from the wall)
CURVE = [(FLARE, 0), (0.108, 0.045), (0.088, 0.095), (0.056, 0.138), (0.022, 0.163), (0, LIP)]


def along(g, s):
    """A point at s along the edge of the opening, g outside it. s: 0-1 up the side, 1-2 around the corner, 2-3 to the middle."""
    if s <= 1: return (JAMB_Y - g, (DOOR - BEND) * s)
    if s <= 2: a = math.radians(90 * (s - 1)); return (JAMB_Y + BEND - (BEND + g) * math.cos(a), DOOR - BEND + (BEND + g) * math.sin(a))
    return (JAMB_Y + BEND + (0.5 - JAMB_Y - BEND) * (s - 2), DOOR + g)


def steps(a, b, bend):
    """Where to put sections between a and b: only the corner needs more than its ends."""
    return sorted({a, b, *(1 + k / bend for k in range(bend + 1) if a < 1 + k / bend < b)})


def sweep(P, section, a, b, mat, bevel=0.0):
    """Detail: a closed section run along the opening."""
    bm = bmesh.new(); rows = [[bm.verts.new((X1 + h, *along(g, s))) for g, h in section] for s in steps(a, b, 20)]
    n = len(section)
    for p, q in zip(rows, rows[1:]):
        for k in range(n): bm.faces.new((p[k], p[(k + 1) % n], q[(k + 1) % n], q[k]))
    bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel:
        ends = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(50)]
        bmesh.ops.bevel(bm, geom=ends, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new("sweep"); bm.to_mesh(me); bm.free(); P.hi.append((me, mat))


def strip(P, section, chart):
    """The game's mesh: an open section, listed so that its good side is to the left, run along the opening."""
    base, rows, n = len(P.verts), steps(0, 3, 10), len(section)
    mid = [along(FLARE / 2, s) for s in rows]; run, wide = [0], [0]
    for p, q in zip(mid, mid[1:]): run.append(run[-1] + math.dist(p, q))
    for p, q in zip(section, section[1:]): wide.append(wide[-1] + math.dist(p, q))
    for s in rows: P.verts += [(X1 + h, *along(g, s)) for g, h in section]
    for r in range(len(rows) - 1):
        for k in range(n - 1):
            P.faces.append(([base + a * n + c for a, c in ((r, k), (r, k + 1), (r + 1, k + 1), (r + 1, k))], "%s/%s" % (P.name, chart),
                            [(wide[c], run[a]) for a, c in ((r, k), (r, k + 1), (r + 1, k + 1), (r + 1, k))], False, 1.0))


def frame(P):
    """The left half of the doorway. Around the opening a lip of light and dark blocks curves out from the wall, and on the inside of it is a rack up each side."""
    doorway(P, BEND)
    back = X0 - X1 - 0.003
    if not V.HI:
        strip(P, CURVE, "lip"); strip(P, [(0, LIP), (0, back), (0.03, back)], "inside")
        return
    under = lambda d: [(max(g - d, 0.004), max(h - d, -0.01)) for g, h in CURVE]
    sweep(P, [(FLARE + 0.026, -0.01), (FLARE + 0.026, 0.004), (FLARE - 0.004, 0.004), *under(0.007)[1:], (0, LIP - 0.008), (0, back), (0.03, back), (0.03, -0.01)], 0, 3.1, "black")
    # Five blocks up the side, a dark one around the corner, and a light one before the dark one in the middle
    ends = [0, 0.2, 0.4, 0.6, 0.8, 1, 2, 2.5, 3.1]             # on past the middle, so that no end shows there
    for k, (a, b) in enumerate(zip(ends, ends[1:])):
        gap = lambda s: 0.006 / (DOOR - BEND if s < 1 else 0.54)
        sweep(P, CURVE + [(0.004, LIP - 0.014)] + under(0.014)[::-1][1:], a + (gap(a) if k else 0), b - (gap(b) if b < 3 else 0), "panel" if k in (0, 2, 4, 6) else "dark", 0.004 if b < 3 else 0)
    # The rack: rungs between two rails, from the doors to the rim
    x0, x1 = 0.425, X1 + LIP - 0.004
    for k in range(17): P.part(rect(x0, x1, 0.05 + k * 0.095, 0.095 + k * 0.095), JAMB_Y - 0.004, JAMB_Y + 0.010, axis="y", mat="light", bevel=0.003)
    for x in (x0 - 0.008, x1 - 0.012): P.part(rect(x, x + 0.016, 0.01, 1.66), JAMB_Y - 0.004, JAMB_Y + 0.013, axis="y", mat="steel", bevel=0.003)


def leaf(P, side):
    """One of two plain steel doors that slide apart."""
    a, b = (JAMB_Y - 0.02, 0.5) if side < 0 else (-0.5, -JAMB_Y + 0.02)
    x0, x1, e = 0.388, 0.412, 0.5 if side < 0 else -0.5
    P.part(rect(a, b, 0.004, DOOR + 0.02), x0, x1, mat="door", bevel=0.004, front=P.name + " face", back=P.name + " face")
    if V.HI:
        s = -side
        P.part(rect(*sorted((e - s * 0.024, e)), 0.01, DOOR + 0.02), x1 - 0.004, x1 + 0.004, mat="dark", bevel=0.002)      # rubber along the edge
        P.part(rect(a + 0.006, b - 0.006, 0.01, 0.20) if side > 0 else rect(a + 0.006, b - 0.03, 0.01, 0.20), x1 - 0.004, x1 + 0.004, mat="steel", bevel=0.003)
        for v in (0.04, 0.17):
            for k in range(3): bolt(P, a + 0.10 + k * (b - a - 0.2) / 2, v, x1 + 0.004, 0.007)


# ---------------------------------------------------------------- the car

# On cells 0 and 1 along the wall and 0 and -1 out from it. It stands behind the doorway in cell 0: from there its front looks along +x
FRONT, BACK, LEFT, RIGHT, THIN, TOP = 0.295, -1.36, -0.36, 1.36, 0.045, 1.92


ROUND = 0.40                                       # radius of its corners, seen from above, the same from the floor to the roof


def outline(t, front=False):
    """Its outline, t in from the outside: from one side of the opening around the back to the other, or the part across the front."""
    r, k, f, a, b = ROUND - t, BACK + ROUND, FRONT - ROUND, LEFT + ROUND, RIGHT - ROUND
    cut = math.degrees(math.asin((a - JAMB_Y) / r))                      # where the opening cuts through the corners
    if front: return arc(f, a, r, -cut, 0, lo=2) + arc(f, b, r, 0, cut, lo=2)
    return arc(f, a, r, -cut, -90, lo=3) + arc(k, a, r, -90, -180, lo=4) + arc(k, b, r, 180, 90, lo=4) + arc(f, b, r, 90, cut, lo=3)


def ring(a, b, front=False): return outline(a, front) + outline(b, front)[::-1]


STRAPS = (0.14, 0.86)


def car(P):
    """The car without its roof: a grating to stand on, walls of light panels and a handrail along each side."""
    P.part(ring(0, THIN), 0, TOP, axis="z", hi=False)
    P.part(ring(0, THIN, True), DOOR, TOP, axis="z", hi=False)
    x0, x1, y0, y1, m = BACK + THIN, FRONT, LEFT + THIN, RIGHT - THIN, (FRONT + BACK) / 2
    if V.HI:
        for front, z in ((False, 0), (True, DOOR)):
            P.part(ring(0, 0.020, front), z, TOP, axis="z", mat="dark", bevel=0.004)
            P.part(ring(0.020, 0.032, front), z, TOP - 0.002, axis="z", mat="joint", bevel=0)
        # Panels inside, with a seam between each two of them
        seam = [rect(x0 - 0.02, x0 + 0.010, y - 0.004, y + 0.004) for y in (0.04, 0.5, 0.96)] + [rect(x - 0.004, x + 0.004, *sorted((y, y + s * 0.03))) for x in (m, FRONT - ROUND) for y, s in ((y0 + 0.010, -1), (y1 - 0.010, 1))]
        P.part(ring(0.030, THIN), 0.02, TOP - 0.004, axis="z", mat="panel", bevel=0.003, cuts=[(q, -0.1, TOP + 0.1) for q in seam])
        P.part(ring(0.030, THIN, True), DOOR, TOP - 0.004, axis="z", mat="panel", bevel=0.003)
        # Outside: the straps of the roof run on down the back and to the opening in front, a rail goes up each side, and a band around the foot
        for y in STRAPS:
            P.part(rect(y - 0.07, y + 0.07, 0.0, TOP), BACK - 0.012, BACK + 0.01, mat="panel", bevel=0.004)
            P.part(rect(y - 0.07, y + 0.07, DOOR, TOP), FRONT - 0.01, FRONT + 0.008, mat="panel", bevel=0.003)
        for y, s in ((LEFT, -1), (RIGHT, 1)):
            P.part(rect(m - 0.07, m + 0.07, 0.0, TOP), *sorted((y - s * 0.01, y + s * 0.012)), axis="y", mat="panel", bevel=0.004)
            P.part(rect(m - 0.022, m + 0.022, 0.0, TOP), *sorted((y, y + s * 0.018)), axis="y", mat="black", bevel=0.003)
        P.part(ring(-0.010, 0.01), 0.0, 0.10, axis="z", mat="black", bevel=0.004)
    # A straight collar from the curved front to the doorway
    for a, b in ((JAMB_Y - 0.03, JAMB_Y), (1 - JAMB_Y, 1 - JAMB_Y + 0.03)): P.part(rect(FRONT - 0.13, FRONT, a, b), 0, DOOR, axis="z", mat="steel", bevel=0.004, front="drop")
    P.part(rect(FRONT - 0.11, FRONT, JAMB_Y - 0.03, 1 - JAMB_Y + 0.03), DOOR, DOOR + 0.03, axis="z", mat="steel", bevel=0.004)
    # The floor: a light edge around a grating
    plan = outline(THIN) + [(FRONT, 1 - JAMB_Y), (FRONT, JAMB_Y)]
    P.part(plan, 0, 0.012, axis="z", hi=False, runs=lambda p, q: None if p[0] == q[0] == FRONT else "drop")
    if V.HI:
        P.part(plan, -0.03, -0.012, axis="z", mat="black", bevel=0)
        P.part(ring(THIN - 0.002, THIN + 0.035), -0.03, 0.012, axis="z", mat="light", bevel=0.004)
        P.part(rect(FRONT - 0.045, FRONT, JAMB_Y, 1 - JAMB_Y), -0.03, 0.012, axis="z", mat="light", bevel=0.004)
        n, r = 33, ROUND - THIN
        for k in range(n):
            x = x0 + 0.05 + (x1 - 0.11 - x0) * k / (n - 1); d = max(0, BACK + ROUND - x, x - FRONT + ROUND); e = r - math.sqrt(max(0, r * r - d * d)) + 0.02
            P.part(rect(x - 0.009, x + 0.009, min(y0 + e, JAMB_Y + 0.01), max(y1 - e, 1 - JAMB_Y - 0.01)), -0.03, 0.008, axis="z", mat="dark", bevel=0.002)
        for k in range(5): y = y0 + 0.25 + (y1 - y0 - 0.5) * k / 4; P.part(rect(x0 + 0.06, x1 - 0.04, y - 0.014, y + 0.014), -0.03, 0.009, axis="z", mat="dark", bevel=0.002)
    # Handrails
    for y, s in ((y0, 1), (y1, -1)):
        P.part(rect(BACK + 0.32, FRONT - 0.34, 0.86, 0.93), *sorted((y + s * 0.035, y + s * 0.065)), axis="y", mat="light", bevel=0.010, back=None)
        for x in (BACK + 0.44, FRONT - 0.46): P.part(rect(x - 0.02, x + 0.02, 0.875, 0.915), *sorted((y, y + s * 0.036)), axis="y", mat="steel", bevel=0.004, front="drop")
    # Buttons beside the door
    P.part(rrect(-0.28, -0.16, 1.05, 1.42, 0.012), *sorted((y0, y0 + 0.014)), axis="y", mat="dark", bevel=0.003, lo=False)
    for k in range(4): P.part(circle(-0.22, 1.12 + k * 0.075, 0.018, hi=20), y0 + 0.01, y0 + 0.020, axis="y", mat="red" if k == 3 else "light", bevel=0.002, lo=False)


DOME = ((0.10, 0.0), (0.18, 0.035), (0.25, 0.11), (0.30, 0.22), (0.32, 0.34))       # height over the walls, and how far in


def roof(P):
    """The roof on its own, so that the game can take it off: a dome with two straps over it, and the gear it hangs by."""
    plan = rrect(BACK, FRONT, LEFT, RIGHT, ROUND, lo=4, hi=14)
    P.part(plan, TOP, 0, axis="z", mat="dark", bevel=0, back=None, taper=[(TOP + z, d) for z, d in DOME])
    top, cx = TOP + DOME[-1][0], (FRONT + BACK) / 2
    if V.HI:
        P.part(V.inset(plan, 0.19), TOP + 0.24, 0, axis="z", mat="black", bevel=0, taper=[(TOP + 0.295, 0), (TOP + 0.31, 0.03), (top + 0.008, 0.16)])
        over = 0.014
        for y in STRAPS:
            line = [(FRONT + 0.008, TOP)] + [(FRONT - d + over * (1 - k / 5), TOP + z + over * k / 4) for k, (z, d) in enumerate(DOME)]
            P.part(ccw(line + [(2 * cx - x, z) for x, z in line[::-1]]), y - 0.07, y + 0.07, axis="y", mat="panel", bevel=0.004)
    # The gear: a plate, two beams across, and the wheel between them
    P.part(rect(cx - 0.26, cx + 0.26, 0.22, 0.78), top - 0.004, top + 0.035, axis="z", mat="dark", bevel=0.006)
    for x in (cx - 0.15, cx + 0.15): P.part(rect(x - 0.035, x + 0.035, 0.08, 0.92), top + 0.03, top + 0.085, axis="z", mat="black", bevel=0.006)
    P.part(circle(cx, top + 0.085, 0.10, lo=12, hi=40), 0.46, 0.54, axis="y", mat="steel", bevel=0.006, back=None)
    for y in (0.30, 0.66): P.part(rect(cx - 0.10, cx + 0.10, y, y + 0.06), top + 0.03, top + 0.075, axis="z", mat="light", bevel=0.006)


# ---------------------------------------------------------------- the set

PIECES = [("floor", floor, 0), ("wall_plain", plain, 0), ("wall_duct", duct, 0), ("wall_conduits", conduits, 0), ("wall_hood", hood, 0), ("wall_junction", junction, 0), ("wall_control", control, 0),
          ("wall_meter", meter, 0), ("wall_angle_meter", meter_angle, 0), ("doorway_left", frame, 1), ("door_left", lambda P: leaf(P, -1), 2), ("door_right", lambda P: leaf(P, 1), 2), ("car", car, 3), ("car_roof", roof, 4)]

ASSETS = {
    "elevator_floor": (None, [("floor", 0, 0)]),
    **{"elevator_" + n: (None, [(n, 0, 0)]) for n in ("wall_plain", "wall_duct", "wall_conduits", "wall_hood", "wall_junction", "wall_control", "wall_meter", "wall_angle_meter")},
    "elevator_doorway": (None, [("doorway_left", 0, 0), ("doorway_right", 1, 0)]),
    "elevator_door_left": (None, [("door_left", 0, 0)]), "elevator_door_right": (None, [("door_right", 0, 0)]),
    "elevator_car": (None, [("car", 0, 0)]), "elevator_car_roof": (None, [("car_roof", 0, 0)]),
}
ROCKY = {n: BEHIND for n in ("wall_plain", "wall_duct", "wall_conduits", "wall_hood", "wall_junction", "wall_control", "wall_meter")}
ROCKY["wall_angle_meter"] = ROCK["wall_angle_internal"]
for _n in ROCKY: ASSETS["elevator_%s_rock" % _n] = (None, [(_n + "_rock", 0, 0)])
MOTION = {"elevator_door_left": ("elevator_doorway", 0, [0, -0.72, 0]), "elevator_door_right": ("elevator_doorway", 1, [0, 0.72, 0])}
SIZES = {n: {"size": [2, 2]} for n in ("elevator_car", "elevator_car_roof")}                 # cells along the wall and back from it

LEFT_SHORT = across(SHORT)
DUCT, HOOD = [(X1, -0.16, 0.86, 0.7, 0.22, 1.86)], [(X1 + 0.13, -0.16, 0, X1 + 0.39, 0.32, 1.44), (X1, -0.16, 1.44, X1 + 0.39, 0.32, 1.84)]
FULL = [(-0.5, -0.5, 0, 0.5, 0.5, H)]
RIM = [(X1, JAMB_Y - 0.1, 0, X1 + LIP, JAMB_Y, DOOR + 0.1), (X1, JAMB_Y, DOOR, X1 + LIP, 0.5, DOOR + 0.1)]
COLLISION = {
    "floor": [(-0.5, -0.5, -0.1, 0.5, 0.5, 0)], **{n: WHOLE for n in ("wall_plain", "wall_conduits", "wall_junction", "wall_control")},
    "wall_duct": LEFT_SHORT + DUCT, "wall_hood": WHOLE + HOOD, "wall_meter": SHORT, "wall_angle_meter": [(X0, -0.5, 0, X1, 0.5, H), (-0.5, X0, 0, X0, X1, H)],
    "doorway_left": DOORWAY + RIM, "doorway_right": across(DOORWAY + RIM),
    "door_left": [(0.388, JAMB_Y - 0.02, 0, 0.412, 0.5, DOOR + 0.02)], "door_right": [(0.388, -0.5, 0, 0.412, -JAMB_Y + 0.02, DOOR + 0.02)],
    "car": [(BACK, LEFT, 0, BACK + THIN, RIGHT, TOP), (BACK + THIN, LEFT, 0, FRONT, LEFT + THIN, TOP), (BACK + THIN, RIGHT - THIN, 0, FRONT, RIGHT, TOP),
            (FRONT - THIN, LEFT + THIN, 0, FRONT, JAMB_Y, TOP), (FRONT - THIN, 1 - JAMB_Y, 0, FRONT, RIGHT - THIN, TOP), (FRONT - THIN, JAMB_Y, DOOR, FRONT, 1 - JAMB_Y, TOP)],
    "car_roof": [(BACK, LEFT, TOP, FRONT, RIGHT, TOP + 0.18), (BACK + 0.2, LEFT + 0.2, TOP + 0.18, FRONT - 0.2, RIGHT - 0.2, TOP + 0.32)],
}
COLLISION.update({n + "_rock": FULL for n in ROCKY})
COLLISION["wall_duct_rock"] = [(-0.5, -0.5, 0, X0, 0.5, H), *LEFT_SHORT, *DUCT]; COLLISION["wall_meter_rock"] = [(-0.5, -0.5, 0, X0, 0.5, H), *SHORT]
COLLISION["wall_hood_rock"] = FULL + HOOD


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    game, meshes = V.make_set(OUT, "elevator", PIECES, surfaces())
    meshes["doorway_right"] = mirrored(meshes["doorway_left"], "doorway_right", [(1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)])
    rock = game_material("caves", load_maps(caves.OUT, "caves")); V.ROCK.update(ROCKY)
    for look, name in enumerate(ROCKY): meshes[name + "_rock"] = with_rock(meshes[name], name, look, [game[0], rock])
    shelf = assemble("elevator", ASSETS, meshes, COLLISION, {}); export(OUT, shelf)
    manifest(OUT, "elevator", {"elevator": {"alpha": "opaque"}, "caves": {"set": "../caves/caves.json"}}, ASSETS, COLLISION, {}, MOTION, SIZES)
    finish_blend(BLEND)


if __name__ == "__main__": main()
