"""Připraví Vuena kočku (CC0) pro hru: jen LOD0, přejmenované klipy.

  flatpak run org.blender.Blender --background --python prepare_vuena.py -- \
    art/vendor/vuena/animal_cat.glb public/models/cat_vuena.glb
"""

import os
import sys

import bpy

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = args[0], args[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
scn = bpy.context.scene
scn.render.fps = 24

# jen hlavní LOD
for name in ("cat_LOD1", "Icosphere", "IcoKoule"):
    o = bpy.data.objects.get(name)
    if o:
        bpy.data.objects.remove(o, do_unlink=True)

# přejmenování klipů na jména, která čeká animátor
RENAME = {
    "call": "meow",
    "attack": "scratch",
}
for old, new in RENAME.items():
    a = bpy.data.actions.get(old)
    if a:
        a.name = new


def crop_bake(rig, scn, src, name, f0, f1):
    """Vypeče podmnožinu klipu do nové akce (0..f1-f0)."""
    new = bpy.data.actions.new(name)
    new.use_fake_user = True
    try:
        if hasattr(new, "slots") and len(new.slots) == 0:
            new.slots.new(id_type='OBJECT', name=rig.name)
    except Exception:
        pass
    for f in range(f0, f1 + 1):
        rig.animation_data.action = src
        try:
            if hasattr(src, "slots") and len(src.slots):
                rig.animation_data.action_slot = src.slots[0]
        except Exception:
            pass
        scn.frame_set(f)
        bpy.context.view_layer.update()
        bases = {pb.name: pb.matrix_basis.copy() for pb in rig.pose.bones}
        rig.animation_data.action = new
        try:
            if hasattr(new, "slots") and len(new.slots):
                rig.animation_data.action_slot = new.slots[0]
        except Exception:
            pass
        scn.frame_set(f - f0)
        for pb in rig.pose.bones:
            pb.matrix_basis = bases[pb.name]
        for pb in rig.pose.bones:
            pb.keyframe_insert("rotation_quaternion", frame=f - f0, group=pb.name)
            pb.keyframe_insert("location", frame=f - f0, group=pb.name)
    new.frame_start = 0
    new.frame_end = f1 - f0
    return new


# skok rozdělit na přípravu, let a dopad
jump = bpy.data.actions.get("jump")
if jump:
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    crop_bake(rig, scn, jump, "jump_start", 0, 6)
    crop_bake(rig, scn, jump, "jump_air", 7, 22)
    crop_bake(rig, scn, jump, "jump_land", 22, 32)
    bpy.data.actions.remove(jump)

# nepotřebné klipy pryč
KEEP = {"idle", "walk", "trot", "run", "jump_start", "jump_air", "jump_land", "meow", "sit", "scratch"}
for a in list(bpy.data.actions):
    if a.name not in KEEP:
        bpy.data.actions.remove(a)

# trot = walk (animátor míchá walk/trot/run; chůze ve vyšší frekvenci)
walk = bpy.data.actions.get("walk")
if walk:
    trot = walk.copy()
    trot.name = "trot"
    trot.use_fake_user = True

for a in bpy.data.actions:
    a.use_fake_user = True

rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
rig.animation_data.action = None

bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
mesh.select_set(True)
bpy.context.view_layer.objects.active = rig

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format='GLB',
    use_selection=True,
    export_yup=True,
    export_apply=False,
    export_animations=True,
    export_animation_mode='ACTIONS',
    export_anim_single_armature=True,
    export_force_sampling=True,
    export_frame_step=1,
    export_bake_animation=True,
    export_optimize_animation_size=True,
    export_skins=True,
    export_materials='EXPORT',
    export_texcoords=True,
    export_normals=True,
    export_cameras=False,
    export_lights=False,
)
print("[prepare] hotovo", OUT, os.path.getsize(OUT))
print("[prepare] akce:", [a.name for a in bpy.data.actions])
