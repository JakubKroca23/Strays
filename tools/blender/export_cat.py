"""export_cat.py — export rigované kočky do glTF (GLB) pro Three.js.

    flatpak run org.blender.Blender --background \
        --python /home/jakub/github/Strays/tools/blender/export_cat.py

Vstup:  <repo>/art/blender/cat.blend
Výstup: <repo>/public/models/cat_procedural.glb (procedurální varianta)
"""

import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
BLEND = os.path.join(ROOT, "art", "blender", "cat.blend")
OUT_GLB = os.path.join(ROOT, "public", "models", "cat_procedural.glb")

DESIRED = dict(
    filepath=OUT_GLB,
    export_format='GLB',
    export_yup=True,                  # Y-up pro Three.js
    export_apply=False,               # armature modifikátor musí zůstat
    use_selection=True,
    export_animations=True,
    export_animation_mode='ACTIONS',   # každá akce = samostatný klip
    export_anim_single_armature=True,  # exportuj všechny akce této armatury
    export_force_sampling=True,        # peče každý frame -> přesné klipy
    export_frame_step=1,
    export_bake_animation=True,
    export_reset_pose_bones=True,
    export_optimize_animation_size=True,   # zahodí konstantní kanály
    export_optimize_animation_keep_anim_armature=True,
    export_skins=True,
    export_def_bones=False,           # chceme i root (kontrolní kost)
    export_all_influences=False,      # max 4 vlivy (Three.js)
    export_materials='EXPORT',
    export_vertex_color='MATERIAL',
    export_attributes=False,
    export_normals=True,
    export_texcoords=True,
    export_tangents=False,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
    export_gn_mesh=False,
)


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    scn = bpy.context.scene
    scn.render.fps = 30
    scn.render.fps_base = 1.0

    rig = bpy.data.objects.get("CatRig")
    cat = bpy.data.objects.get("Cat")
    if rig is None or cat is None:
        raise RuntimeError("cat.blend neobsahuje CatRig/Cat")

    # akce musí mít fake user, aby se exportovaly i nepřiřazené
    for a in bpy.data.actions:
        a.use_fake_user = True
    rig.animation_data.action = None

    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    cat.select_set(True)
    bpy.context.view_layer.objects.active = rig

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    props = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    kwargs = {k: v for k, v in DESIRED.items() if k in props or k == "filepath"}
    skipped = sorted(set(DESIRED) - set(kwargs))
    if skipped:
        print("[export] nepodporované volby (ignorováno): %s" % ", ".join(skipped))
    bpy.ops.export_scene.gltf(**kwargs)

    size = os.path.getsize(OUT_GLB)
    print("[export] %s  (%.2f MB)" % (OUT_GLB, size / 1024.0 / 1024.0))
    print("[export] akce: %s" % ", ".join(sorted(a.name for a in bpy.data.actions)))


if __name__ == "__main__":
    main()
