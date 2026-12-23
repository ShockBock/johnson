"""Makes game/moves.js from the hand-made moves in M.U.C.K.'s critter kit (GoatBoy's NCR Ranger, see ATTRIBUTIONS.md).

    python3 -I tools/bake_moves.py ncr_ranger.npz

ncr_ranger.npz is critter_kit/build/hog_rig/hand_f/ncr_ranger.npz in https://github.com/HogLord69/MUCK. It says where each bone
is in every frame, facing +x with z up, as here. Only directions are kept, so the moves fit a body of any proportions.
Each frame is N numbers; game/poses.js lists them."""
import base64
import os
import sys

import numpy as np

z = np.load(sys.argv[1], allow_pickle=False)
AT = {str(b): i for i, b in enumerate(z["bones"])}
WEAPONS = [str(w) for w in z["weapons"]]
SCALE = 0.95 / float(z["rest"][AT["root.x"]][2, 3])      # her hips to the dummy's
UNIT = 20000                                             # numbers are kept as 16-bit integers
N = 61
# move: (its frames, the frame it strikes or lets go at). The counts are those of the kit's own table.
MOVES = dict(
    idle=(18, 0), walk=(8, 0), run=(11, 0), pickup=(9, 3), use=(12, 6), dodge=(8, 1), hurt_front=(5, 0), hurt_back=(6, 0),
    punch=(9, 3), kick=(16, 6), throw=(12, 4), fall_back=(10, 0), fall_front=(7, 0), stand_front=(10, 0), stand_back=(16, 0),
    knife_idle=(11, 0), knife_walk=(8, 0), knife_put_out=(4, 0), knife_dodge=(8, 4), knife_thrust=(10, 4), knife_swing=(11, 5), knife_throw=(11, 4),
    melee_idle=(18, 0), melee_walk=(8, 0), melee_put_out=(7, 0), melee_dodge=(7, 2), melee_thrust=(8, 4), melee_swing=(11, 7),
    hammer_idle=(18, 0), hammer_walk=(8, 0), hammer_put_out=(10, 0), hammer_dodge=(7, 1), hammer_thrust=(9, 3), hammer_swing=(14, 6),
    spear_idle=(16, 0), spear_walk=(8, 0), spear_put_out=(9, 0), spear_dodge=(10, 2), spear_thrust=(9, 3), spear_throw=(14, 8),
    gun_idle=(15, 0), gun_walk=(8, 0), gun_put_out=(5, 0), gun_dodge=(8, 1), gun_aim=(4, 0), gun_shoot=(4, 1),
    smg_idle=(10, 0), smg_shoot=(4, 1), smg_burst=(7, 0),
    rifle_idle=(14, 0), rifle_walk=(8, 0), rifle_put_out=(9, 0), rifle_dodge=(7, 2), rifle_aim=(5, 0), rifle_shoot=(4, 0), rifle_burst=(7, 0),
    heavy_idle=(11, 0), heavy_walk=(8, 0), heavy_put_out=(11, 0), heavy_dodge=(8, 2), heavy_aim=(5, 0), heavy_shoot=(5, 0), heavy_burst=(8, 0), heavy_flame=(8, 0),
    minigun_idle=(9, 0), minigun_walk=(8, 0), minigun_put_out=(5, 0), minigun_dodge=(6, 1), minigun_aim=(4, 0), minigun_burst=(12, 0),
    rocket_idle=(10, 0), rocket_walk=(8, 0), rocket_put_out=(10, 0), rocket_dodge=(8, 1), rocket_aim=(5, 0), rocket_shoot=(8, 3),
    crit_big_hole=(22, 0), crit_rip=(24, 6), crit_burst=(17, 0), crit_cut_half=(11, 0))
# set: (the weapon she holds in it, a move and frame that show it pointed ahead)
HELD = dict(knife=("Knife", "knife_thrust", 5), melee=("Baton", "melee_swing", 8), hammer=("Hammer", "hammer_idle", 1), spear=("Spear", "spear_thrust", 4),
            gun=("Gun", "gun_aim", 4), smg=("SMG", "smg_shoot", 1), rifle=("Rifle", "rifle_aim", 5), heavy=("Flamer", "heavy_aim", 5),
            minigun=("Minigun", "minigun_aim", 4), rocket=("Rocket", "rocket_aim", 5))


def unit(v):
    return v / max(np.linalg.norm(v), 1e-9)


def turn(m):
    """The rotation of a matrix, without its stretch"""
    u, _, vt = np.linalg.svd(m[:3, :3].astype(float))
    return u @ np.diag([1, 1, np.linalg.det(u @ vt)]) @ vt


def quat(r):
    w, v = np.linalg.eigh(np.array([
        [r[0, 0] - r[1, 1] - r[2, 2], r[0, 1] + r[1, 0], r[0, 2] + r[2, 0], r[2, 1] - r[1, 2]],
        [r[0, 1] + r[1, 0], r[1, 1] - r[0, 0] - r[2, 2], r[1, 2] + r[2, 1], r[0, 2] - r[2, 0]],
        [r[0, 2] + r[2, 0], r[1, 2] + r[2, 1], r[2, 2] - r[0, 0] - r[1, 1], r[1, 0] - r[0, 1]],
        [r[2, 1] - r[1, 2], r[0, 2] - r[2, 0], r[1, 0] - r[0, 1], r[0, 0] + r[1, 1] + r[2, 2]]]))
    q = v[:, -1]
    return q if q[3] >= 0 else -q


def pointer(kind):
    """The weapon's own axes, turned so that x runs along it and z is its top"""
    name, move, frame = HELD[kind]
    k, w = list(z["f_ncr_" + move]).index(frame), WEAPONS.index(name)
    r = turn(z["w_ncr_" + move][k][w])
    raw = z["w_ncr_" + move][k][w][:3, :3].astype(float)
    long, ahead = np.linalg.eigh(raw @ z["cov_" + name] @ raw.T)[1][:, -1], np.array([1.0, 0, 0])
    if kind == "hammer":                                 # its shaft runs from the left fist through the right
        ahead = z["m_ncr_" + move][k][AT["hand.r"]][:3, 3] - z["m_ncr_" + move][k][AT["hand.l"]][:3, 3]
    x = unit(long if long @ ahead > 0 else -long)
    y = unit(np.cross([0, 0, 1.0], x))
    return r.T @ np.array([x, y, np.cross(x, y)]).T, w


REST = z["rest"].astype(float)
POINTER = {k: pointer(k) for k in HELD}


def frame(move, k):
    bones = z["m_ncr_" + move][k].astype(float)
    upper = bones
    if move == "crit_cut_half":                          # the upper half flies off on its own, giving as it lands
        first, top = z["m_ncr_" + move][0].astype(float), z["top_ncr_" + move][k].astype(float)
        upper = np.array([top @ z["bend_" + b][k].astype(float) @ first[i] if "bend_" + b in z.files else top @ first[i] for b, i in AT.items()])
    def place(b, m=bones): return m[AT[b]][:3, 3]
    def turned(b, m=bones): return quat(turn(m[AT[b]]) @ turn(REST[AT[b]]).T)
    out = list((place("root.x") - REST[AT["root.x"]][:3, 3] * [1, 1, 0]) * SCALE)
    out += [*turned("root.x"), *turned("spine_03.x", upper), *turned("head.x", upper), *turned("foot.l"), *turned("foot.r"),
            *turned("hand.l", upper), *turned("hand.r", upper)]
    for s in "lr":
        for a, b, m in ((f"c_arm_twist_offset.{s}", f"forearm_stretch.{s}", upper), (f"forearm_stretch.{s}", f"hand.{s}", upper),
                        (f"thigh_twist.{s}", f"leg_stretch.{s}", bones), (f"leg_stretch.{s}", f"foot.{s}", bones)):
            out += list(unit(place(b, m) - place(a, m)))
    kind = move.split("_")[0]
    if kind in HELD:
        axes, w = POINTER[kind]
        out += list(quat(turn(z["w_ncr_" + move][k][w]) @ axes))
    else:
        out += [0, 0, 0, 0]
    out += [(place(f"foot.{s}")[2] - REST[AT[f"foot.{s}"]][2, 3]) * SCALE for s in "lr"]
    if move == "crit_cut_half":                          # and where its waist is, in place of the weapon's turn
        out[55:58] = (place("spine_02.x", upper) - REST[AT["root.x"]][:3, 3] * [1, 1, 0]) * SCALE
    assert len(out) == N
    return out


data, table, at = [], {}, 0
for move, (n, action) in MOVES.items():
    table[move] = [n, action, at]
    data += [frame(move, k) for k in range(n)]
    at += n
packed = np.round(np.array(data) * UNIT)
assert np.abs(packed).max() < 32768
text = base64.b64encode(packed.astype("<i2").tobytes()).decode()
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "game", "moves.js")
with open(out, "w", encoding="utf-8") as f:
    f.write("// Made by tools/bake_moves.py from the moves GoatBoy animated by hand for M.U.C.K.'s critter kit (Apache License 2.0, see\n"
            "// ATTRIBUTIONS.md and licenses/Apache-2.0.txt). Changed: only the directions of the bones are kept, as integers. Don't edit.\n")
    f.write(f"export const FRAME = {N}, UNIT = {UNIT};\n/** move: [frames, the frame it strikes at, its first frame in DATA] */\nexport const MOVES = {{\n")
    f.write("".join(f"  {m}: {v},\n" for m, v in table.items()))
    f.write(f"}};\nexport const DATA = \"{text}\";\n")
print(len(MOVES), "moves,", at, "frames,", os.path.getsize(out) // 1024, "KB")
