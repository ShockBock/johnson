"""What the tile-sets have in common: writing maps, game materials, laying out, and exporting. Used by the build_*.py scripts."""
import json, math, os, re, struct, time
import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE = 2048               # of each map
BUDGET = 1000             # vertices a mesh
KINDS = ("albedo", "normal", "roughness", "metallic")
T0 = time.time()


def say(*a): print("[tiles %5.1fs]" % (time.time() - T0), *a, flush=True)


class Nodes:
    """Short names for the nodes the materials are made of."""

    def __init__(self, mat):
        mat.use_nodes = True; self.t = mat.node_tree; self.t.nodes.clear()

    def new(self, kind, **k):
        n = self.t.nodes.new(kind)
        for a, b in k.items(): setattr(n, a, b)
        return n

    def put(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, sock)
        elif v is not None: sock.default_value = v

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.new("ShaderNodeMath", operation=op, use_clamp=clamp)
        for s, v in zip(n.inputs, (a, b, c)): self.put(s, v)
        return n.outputs[0]

    def ramp(self, v, a, b, c=0.0, d=1.0):
        n = self.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        for s, x in zip(n.inputs, (v, a, b, c, d)): self.put(s, x)
        return n.outputs[0]

    def mix(self, f, a, b, mode="MIX"):
        n = self.new("ShaderNodeMix", data_type="RGBA", blend_type=mode)
        self.put(n.inputs[0], f); self.put(n.inputs[6], a); self.put(n.inputs[7], b)
        return n.outputs[2]

    def noise(self, at, scale, detail=6, rough=0.6, shift=0.0, stretch=None):
        vec, w = at if stretch is None else stretch
        if shift:
            m = self.new("ShaderNodeVectorMath", operation="ADD"); self.put(m.inputs[0], vec); m.inputs[1].default_value = (shift, shift * 1.7, 0); vec = m.outputs[0]
        n = self.new("ShaderNodeTexNoise", noise_dimensions="4D")
        for name, v in (("Vector", vec), ("W", w), ("Scale", scale), ("Detail", detail), ("Roughness", rough)): self.put(n.inputs[name], v)
        return n.outputs[0]


def link(ob, col=None): (col or bpy.context.scene.collection).objects.link(ob); return ob


def only(ob, *others):
    bpy.ops.object.select_all(action="DESELECT")
    for o in (*others, ob): o.select_set(True)
    bpy.context.view_layer.objects.active = ob


def write_maps(out, prefix, data):
    """Writes one picture for each kind of map, from arrays with the top row first, and gives them back as Blender images.
    Blender's own Python has no Pillow, so they go through Blender."""
    os.makedirs(out, exist_ok=True)
    for name, a in data.items():
        path = os.path.join(out, "%s_%s.webp" % (prefix, name))
        rgba = np.ones((SIZE, SIZE, 4), np.float32); rgba[..., :a.shape[2]] = np.clip(a, 0, 1)
        im = bpy.data.images.new("out", SIZE, SIZE, alpha=True); im.alpha_mode = "CHANNEL_PACKED"; im.colorspace_settings.name = "Non-Color"      # as it is, no conversion
        im.pixels.foreach_set(rgba[::-1].ravel()); im.file_format = "WEBP"; im.filepath_raw = path
        im.save(filepath=path, quality=100 if name == "normal" else 95); bpy.data.images.remove(im)
        say("wrote", os.path.basename(path), os.path.getsize(path) // 1024, "KB")
    return load_maps(out, prefix)


def load_maps(out, prefix):
    images = {}
    for name in KINDS:
        im = images[name] = bpy.data.images.load(os.path.join(out, "%s_%s.webp" % (prefix, name)))
        im.name = "%s_%s" % (prefix, name); im.colorspace_settings.name = "sRGB" if name == "albedo" else "Non-Color"; im.alpha_mode = "CHANNEL_PACKED"
    return images


def game_material(name, images, glass=False):
    mat = bpy.data.materials.new(name); N = Nodes(mat); b, o = N.new("ShaderNodeBsdfPrincipled"), N.new("ShaderNodeOutputMaterial"); N.put(o.inputs[0], b.outputs[0])
    tex = {}
    for k, im in images.items(): tex[k] = N.new("ShaderNodeTexImage"); tex[k].image = im
    N.put(b.inputs["Base Color"], tex["albedo"].outputs[0]); N.put(b.inputs["Roughness"], tex["roughness"].outputs[0]); N.put(b.inputs["Metallic"], tex["metallic"].outputs[0])
    nm = N.new("ShaderNodeNormalMap"); N.put(nm.inputs["Color"], tex["normal"].outputs[0]); N.put(b.inputs["Normal"], nm.outputs[0])
    if glass: N.put(b.inputs["Alpha"], tex["albedo"].outputs[1]); mat.surface_render_method = "BLENDED"
    mat.use_backface_culling = True
    return mat


def box_mesh(name, boxes):
    me, verts, faces = bpy.data.meshes.new(name), [], []
    for x0, y0, z0, x1, y1, z1 in boxes:
        n = len(verts); verts += [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        faces += [[n + i for i in f] for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    me.from_pydata(verts, [], faces)
    return me


def done(bm, name, materials, sharp=40):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if not any(p.material_index for p in me.polygons): materials = materials[:1]
    for m in materials: me.materials.append(m)
    if sharp: me.set_sharp_from_angle(angle=math.radians(sharp))
    return me


def assemble(prefix, assets, meshes, collision, glass):
    """One collection per asset, laid out in rows."""
    shelf, x, y, shared = {}, 0, 0, {}
    top = bpy.data.collections.new(prefix); bpy.context.scene.collection.children.link(top)
    for name, (source, chunks) in assets.items():
        col = bpy.data.collections.new(name); top.children.link(col); obs = []
        if source: col["reference"] = source
        wide = max(c[1] for c in chunks) + 1
        if y + wide > 12: y, x = 0, x - 3
        for i, (mesh, along, out) in enumerate(chunks):
            ob = link(bpy.data.objects.new(name if len(chunks) == 1 else "%s.%s" % (name, "abcde"[i]), meshes[mesh]), col)
            ob.location = (x + out, y + along, 0); obs.append(ob)
            for end, table in ((".collision", collision), (".collision_glass", glass)):
                if mesh not in table: continue
                if mesh + end not in shared: shared[mesh + end] = box_mesh(mesh + end, table[mesh])
                hit = link(bpy.data.objects.new(ob.name + end, shared[mesh + end]), col); hit.location = ob.location
                hit.display_type, hit.hide_render = "WIRE", True; obs.append(hit)
        shelf[name] = (obs, (x, y)); y += wide + 1
    return shelf


def export(out, shelf):
    """One .glb per asset with its first cell at the origin. The maps stay outside, so all of them share one set."""
    used = {ob.data for obs, _ in shelf.values() for ob in obs}
    real, bare = {me: list(me.materials) for me in used}, {}
    for m in {m for ms in real.values() for m in ms}:        # same names, without pictures
        n = m.name; m.name = n + "_real"; bare[m] = bpy.data.materials.new(n); bare[m].use_backface_culling = True
    for me, ms in real.items():
        for i, m in enumerate(ms): me.materials[i] = bare[m]
    for name, (obs, (x, y)) in shelf.items():
        for o in obs: o.location.x -= x; o.location.y -= y
        only(*obs)
        bpy.ops.export_scene.gltf(filepath=os.path.join(out, name + ".glb"), export_format="GLB", use_selection=True, export_tangents=True, export_yup=False,
                                  export_materials="EXPORT", export_image_format="NONE", export_animations=False, export_apply=False)
        for o in obs: o.location.x += x; o.location.y += y
    for me, ms in real.items():
        for i, m in enumerate(ms): me.materials[i] = m
    for m, b in bare.items(): n = b.name; bpy.data.materials.remove(b); m.name = n


def manifest(out, prefix, materials, assets, collision, glass={}, motion={}, extra={}):
    info = {"units": "meters, z up", "textures": {k: "%s_%s.webp" % (prefix, k) for k in KINDS}, "materials": materials, "assets": {}}
    for name, (source, chunks) in assets.items():
        with open(os.path.join(out, name + ".glb"), "rb") as f: f.read(12); n, _ = struct.unpack("<II", f.read(8)); g = json.loads(f.read(n))
        count = {}                                  # as the graphics card counts them: split at seams and hard edges
        for node in g["nodes"]:
            if ".collision" not in node["name"]: count[node["name"]] = sum(g["accessors"][p["attributes"]["POSITION"]]["count"] for p in g["meshes"][node["mesh"]]["primitives"])
        assert max(count.values()) <= BUDGET, (name, count)
        a = {"file": name + ".glb", "cells": [[off, along] for _, along, off in chunks], "vertices": list(count.values()),
             "collision": [[[round(v, 3) for v in b] for b in collision[m]] for m, *_ in chunks]}
        if any(m in glass for m, *_ in chunks): a["glass"] = [[[round(v, 3) for v in b] for b in glass.get(m, [])] for m, *_ in chunks]
        if name in motion: a["door"] = dict(zip(("in", "cell", "opens"), motion[name]))
        info["assets"][name] = {**a, **extra.get(name, {})}
    with open(os.path.join(out, prefix + ".json"), "w") as f: f.write(re.sub(r"\[[^\[\]{}]*\]", lambda m: " ".join(m[0].split()).replace("[ ", "[").replace(" ]", "]"), json.dumps(info, indent=1)) + "\n")   # short lists on one line
    say("vertices:", {k: v["vertices"] for k, v in info["assets"].items()})


def finish_blend(path):
    for block in (bpy.data.materials, bpy.data.meshes):
        for d in list(block):
            if not d.users: block.remove(d)
    os.makedirs(os.path.dirname(path), exist_ok=True); bpy.ops.wm.save_as_mainfile(filepath=path, relative_remap=True); say("saved", path)
