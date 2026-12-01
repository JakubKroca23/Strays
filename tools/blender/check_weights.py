"""check_weights.py — diagnóza skinování: váhy detailů a polohy po deformaci.

    flatpak run org.blender.Blender --background art/blender/cat.blend \
        --python tools/blender/check_weights.py -- [klip] [frame]
"""
import sys

import bpy
import numpy as np

argv = sys.argv
clip, frame = "walk", 8
if "--" in argv:
    rest = argv[argv.index("--") + 1:]
    if len(rest) >= 1:
        clip = rest[0]
    if len(rest) >= 2:
        frame = int(rest[1])

obj = bpy.data.objects["Cat"]
me = obj.data
n = len(me.vertices)
print("verts", n, "polys", len(me.polygons))

# materiálové sloty -> indexy polygonů
slot_name = [s.material.name if s.material else "<none>" for s in obj.material_slots]
print("slots", slot_name)
mat_of_vert = np.full(n, -1, dtype=np.int32)
for p in me.polygons:
    mat = p.material_index
    for vi in p.vertices:
        mat_of_vert[vi] = mat

grp = {g.index: g.name for g in obj.vertex_groups}
P = np.empty((n, 3), dtype=np.float32)
me.vertices.foreach_get("co", P.ravel())
P = P.reshape(-1, 3)

# 1) kontrola: každý vertex má aspoň jednu váhu
tot = np.zeros(n)
maxinf = np.zeros(n, dtype=np.int32)
for v in me.vertices:
    s = 0.0
    for g in v.groups:
        s += g.weight
    tot[v.index] = s
    maxinf[v.index] = len(v.groups)
print("verts bez váhy: %d" % int((tot < 1e-6).sum()))
print("suma vah min/max: %.4f %.4f" % (tot.min(), tot.max()))

# 2) jaké kosti drží pad / toe / claw
for target in ("Cat_Pad", "Cat_Claw", "Cat_Fur", "Cat_Iris"):
    mi = [i for i, s in enumerate(slot_name) if s == target]
    if not mi:
        continue
    sel = np.isin(mat_of_vert, mi)
    counts = {}
    for vi in np.nonzero(sel)[0][:4000]:
        for g in me.vertices[vi].groups:
            if g.weight > 0.2:
                counts[grp[g.group]] = counts.get(grp[g.group], 0) + 1
    print("%-10s %6d vertů -> kosti: %s" % (
        target, int(sel.sum()),
        sorted(counts.items(), key=lambda kv: -kv[1])[:4]))

# 3) deformovaná poloha (evaluovaný mesh) pro daný klip
rig = bpy.data.objects["CatRig"]
act = bpy.data.actions.get(clip)
if act:
    if rig.animation_data is None:
        rig.animation_data_create()
    rig.animation_data.action = act
    if hasattr(act, "slots") and len(act.slots):
        rig.animation_data.action_slot = act.slots[0]
bpy.context.scene.frame_set(frame)
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
ev = obj.evaluated_get(dg)
me2 = ev.to_mesh()
P2 = np.empty((len(me2.vertices), 3), dtype=np.float32)
me2.vertices.foreach_get("co", P2.ravel())
P2 = P2.reshape(-1, 3)
print("--- klip %s frame %d: bbox z %.4f..%.4f" % (clip, frame, P2[:, 2].min(), P2[:, 2].max()))
for target in ("Cat_Fur", "Cat_Pad", "Cat_Claw", "Cat_Whisk"):
    mi = [i for i, s in enumerate(slot_name) if s == target]
    if not mi:
        continue
    sel = np.isin(mat_of_vert, mi)
    if sel.sum():
        q = P2[sel]
        print("  %-10s z[%.4f..%.4f]  y[%.3f..%.3f]" % (
            target, q[:, 2].min(), q[:, 2].max(), q[:, 1].min(), q[:, 1].max()))
ev.to_mesh_clear()
