"""Export animované BlenderKit kočky do GLB pro hru."""

import os
import sys

import bpy

args = sys.argv[sys.argv.index('--') + 1:]
BLEND, OUT = args[0], args[1]

bpy.ops.wm.open_mainfile(filepath=BLEND)
scn = bpy.context.scene
scn.render.fps = 30

rig = bpy.data.objects["Armature"]
mesh = bpy.data.objects["cat.001"]
rig.hide_set(False)
rig.hide_viewport = False
rig.hide_render = False
mesh.hide_set(False)
mesh.hide_viewport = False
mesh.hide_render = False

# hair particle systémy se do GLB neexportují (66 MB) — vypnout je
for mod in list(mesh.modifiers):
    if mod.type == 'PARTICLE_SYSTEM':
        mesh.modifiers.remove(mod)

# jemnější mesh: aplikovat subdivision level 1
bpy.context.view_layer.objects.active = mesh
for mod in list(mesh.modifiers):
    if mod.type == 'SUBSURF':
        mod.levels = 1
        mod.render_levels = 1
        bpy.ops.object.modifier_apply(modifier=mod.name)

for a in bpy.data.actions:
    a.use_fake_user = True
    a.use_frame_range = True

# textury pro web: max 2K (8K v .blend dělá 66MB GLB)
for img in bpy.data.images:
    try:
        w, h = img.size
        if w > 1024 or h > 1024:
            k = 1024.0 / max(w, h)
            img.scale(max(1, int(w * k)), max(1, int(h * k)))
            print("[gexport] zmenšena textura", img.name, "->", img.size[:])
    except Exception as exc:
        print("[gexport] textura", img.name, exc)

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
print("[gexport] hotovo", OUT, os.path.getsize(OUT))
print("[gexport] akce:", [a.name for a in bpy.data.actions])
