"""Starší retarget rotací. Klipy ve hře už peče tools/ginger_ik.mjs.

Rotace nechaly paw3/feet na IK ovladačích a nohy se k tlapkám nenapojily.
Necháváme skript jako postup, když je po ruce ginger .blend; do GLB se
z něj samo nic nezapíše.

Retarget procedurálních klipů na realistickou BlenderKit kočku.

Cíl: Ginger Cat (rigged with IK), zdroj: náš procedurální cat_procedural.glb.
Kopíruje světové rotace na deform kosti, tlapky drží na zemi ground lockem.

  flatpak run org.blender.Blender --background --python retarget_ginger.py -- \
    <ginger.blend> <cat_procedural.glb> <out.blend> walk idle run
"""

import math
import os
import sys

import bpy
import mathutils

args = sys.argv[sys.argv.index('--') + 1:]
TARGET_BLEND, SOURCE_GLB, OUT_BLEND = args[0], args[1], args[2]
CLIPS = args[3:]

FPS = 30
MAP = {
    "root": "CONTROLLER",
    "hips": "pelvis",
    "spine_01": "Bone.001",
    "spine_02": "Bone.002",
    "chest": "Bone.004",
    "FL_upper": "paw1_R",
    "FL_lower": "paw2_R",
    "FR_upper": "paw1_L",
    "FR_lower": "paw2_L",
    "HL_upper": "leg1_R",
    "HL_lower": "leg2_R",
    "HL_foot": "leg3_R",
    "HR_upper": "leg1_L",
    "HR_lower": "leg2_L",
    "HR_foot": "leg3_L",
    "tail_01": "tail1",
    "tail_02": "tail2",
    "tail_03": "tail3",
    "tail_04": "tail4",
    "tail_05": "tail5",
}
FOOT = {
    "paw2_R": "paw2_R",
    "paw2_L": "paw2_L",
    "leg3_R": "leg3_R",
    "leg3_L": "leg3_L",
}
PAW_OFFSET = 0.0
NO_GROUND = {"jump_start", "jump_air", "jump_land"}

bpy.ops.wm.open_mainfile(filepath=TARGET_BLEND)
tgt = bpy.data.objects["Armature"]
tgt_mesh = bpy.data.objects["cat.001"]
tgt.hide_set(False)
tgt.hide_viewport = False
tgt_mesh.hide_set(False)
bpy.context.view_layer.objects.active = tgt
scn = bpy.context.scene

# vyčistit pózu a akce
for pb in tgt.pose.bones:
    pb.matrix_basis = mathutils.Matrix.Identity(4)
    pb.rotation_mode = 'QUATERNION'
if tgt.animation_data:
    tgt.animation_data.action = None
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)

# zdroj
before = set(bpy.data.actions)
bpy.ops.import_scene.gltf(filepath=SOURCE_GLB)
for a in list(bpy.data.actions):
    if a not in before:
        a.name = "src_" + a.name
src = next(o for o in bpy.data.objects if o.type == 'ARMATURE' and o is not tgt)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o is not tgt_mesh:
        bpy.data.objects.remove(o, do_unlink=True)
src.hide_set(True)

src_fps = float(scn.render.fps)
src_rest = {b.name: src.matrix_world @ b.matrix_local.copy() for b in src.data.bones}
tgt_rest = {b.name: tgt.matrix_world @ b.matrix_local.copy() for b in tgt.data.bones}
tgt_inv = tgt.matrix_world.inverted()

order = []
def walk_tree(b):
    order.append(b.name)
    for c in b.children:
        walk_tree(c)
for b in tgt.data.bones:
    if b.parent is None:
        walk_tree(b)

tgt.animation_data_create()
src.animation_data_create()


def sample_source(action, t):
    src.animation_data.action = action
    try:
        if hasattr(action, "slots") and len(action.slots):
            src.animation_data.action_slot = action.slots[0]
    except Exception as exc:
        print("[dbg] slot err", exc)
    f0, f1 = action.frame_range
    frame = f0 + (f1 - f0) * t
    scn.frame_set(int(math.floor(frame)), subframe=frame - math.floor(frame))
    bpy.context.view_layer.update()


def desired_world(action, t):
    sample_source(action, t)
    out = {}
    for s_name, t_name in MAP.items():
        sb = src.pose.bones.get(s_name)
        if sb is None:
            continue
        delta = (src.matrix_world @ sb.matrix) @ src_rest[s_name].inverted()
        out[t_name] = delta @ tgt_rest[t_name]
    return out


def bake(name, action):
    tgt.hide_set(False)
    tgt.hide_viewport = False
    tgt_mesh.hide_set(False)
    bpy.context.view_layer.objects.active = tgt
    tgt.select_set(True)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    tgt.animation_data.action = act
    print("[dbg] new act", act.name, "active", bpy.context.view_layer.objects.active.name, "slots", [str(s) for s in act.slots])
    try:
        slot = act.slots.new(id_type='OBJECT', name=tgt.name)
        tgt.animation_data.action_slot = slot
        print("[dbg] created slot", str(slot), "active slot", str(tgt.animation_data.action_slot))
    except Exception as exc:
        print("[dbg] slot err", exc)
    f0, f1 = action.frame_range
    duration = (f1 - f0) / src_fps
    n = max(1, int(round(duration * FPS)))
    for f in range(n + 1):
        t = f / float(n)
        mats = desired_world(action, t)
        # doplnit kosti bez zdroje
        for bname in order:
            if bname in mats:
                continue
            bone = tgt.data.bones[bname]
            parent = bone.parent.name if bone.parent else None
            if parent is None:
                mats[bname] = tgt_rest[bname]
                continue
            mats[bname] = mats[parent] @ tgt_rest[parent].inverted() @ tgt_rest[bname]
        # connected kosti: hlava na konci rodiče
        for bname in order:
            bone = tgt.data.bones[bname]
            if bone.use_connect and bone.parent:
                parent = bone.parent.name
                head = mats[parent] @ mathutils.Vector((0.0, tgt.data.bones[parent].length, 0.0))
                mats[bname] = mathutils.Matrix.Translation(head) @ mats[bname].to_3x3().to_4x4()
        # ground lock (mimo skok)
        if name not in NO_GROUND:
            tips = [mats[FOOT[l]] @ mathutils.Vector((0.0, tgt.data.bones[FOOT[l]].length, 0.0)) for l in FOOT]
            dz = min(p.z for p in tips) - PAW_OFFSET
            shift = mathutils.Matrix.Translation((0.0, 0.0, -dz))
            for k in list(mats.keys()):
                mats[k] = shift @ mats[k]
        # zapsat basis
        scn.frame_set(f)
        for bname in order:
            bone = tgt.data.bones[bname]
            parent = bone.parent.name if bone.parent else None
            parent_world = mats[parent] if parent else mathutils.Matrix.Identity(4)
            rest_parent = tgt_rest[parent] if parent else mathutils.Matrix.Identity(4)
            pre = parent_world @ rest_parent.inverted() @ tgt_rest[bname]
            basis = pre.inverted() @ mats[bname]
            pb = tgt.pose.bones[bname]
            pb.matrix_basis = basis
            pb.rotation_quaternion = basis.to_quaternion()
            pb.location = basis.translation
            pb.scale = (1.0, 1.0, 1.0)
        ok_any = False
        for pb in tgt.pose.bones:
            ok = pb.keyframe_insert("rotation_quaternion", frame=f, group=pb.name)
            ok2 = pb.keyframe_insert("location", frame=f, group=pb.name)
            ok_any = ok_any or bool(ok) or bool(ok2)
        if f == 0:
            print("[dbg] %s frame0 keys=%s layers=%d slots=%d hide=%s active=%s action_slot=%s" % (
                name, ok_any, len(act.layers), len(act.slots), tgt.hide_get(),
                bpy.context.view_layer.objects.active.name if bpy.context.view_layer.objects.active else None,
                tgt.animation_data.action_slot))
    act.use_frame_range = True
    act.frame_start = 0
    act.frame_end = n
    print("[ginger] %-10s %.2fs %d framů" % (name, duration, n))
    return act


for clip in CLIPS:
    action = bpy.data.actions.get("src_" + clip)
    if action is None:
        print("[ginger] chybí", clip)
        continue
    bake(clip, action)

# zdrojové akce pryč
src.animation_data.action = None
for a in list(bpy.data.actions):
    if a.name.startswith("src_"):
        bpy.data.actions.remove(a)
tgt.animation_data.action = None
scn.frame_set(0)
os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
print("[ginger] uloženo", OUT_BLEND)
