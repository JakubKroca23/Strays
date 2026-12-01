"""Rychlý náhled zdrojového modelu (bez rigu) – side / front / top / 3-4.

  flatpak run org.blender.Blender --background /home/jakub/blender-cat/cat_model.blend \
      --python /home/jakub/github/Strays/tools/blender/raw_preview.py
"""
import bpy
import math
import mathutils

OUT = "/home/jakub/github/Strays/playshots"
bpy.context.scene.render.engine = 'BLENDER_WORKBENCH'
scn = bpy.context.scene
scn.render.resolution_x = 900
scn.render.resolution_y = 600
scn.render.film_transparent = False
scn.world.color = (0.05, 0.05, 0.06)
shading = scn.display.shading
shading.light = 'STUDIO'
shading.color_type = 'MATERIAL'
shading.show_shadows = True
shading.show_cavity = True

cam_data = bpy.data.cameras.new("PreviewCam")
cam_data.type = 'ORTHO'
cam = bpy.data.objects.new("PreviewCam", cam_data)
scn.collection.objects.link(cam)
scn.camera = cam

# skrýt studio
for name in ("Studio_Floor",):
    o = bpy.data.objects.get(name)
    if o:
        o.hide_render = True

target = mathutils.Vector((0.02, 0.03, 0.2))


def shot(name, direction, scale=0.72):
    d = mathutils.Vector(direction).normalized()
    cam_data.ortho_scale = scale
    cam.location = target + d * 2.0
    # aim
    direction_to = target - cam.location
    cam.rotation_euler = direction_to.to_track_quat('-Z', 'Y').to_euler()
    scn.render.filepath = f"{OUT}/raw_{name}.png"
    bpy.ops.render.render(write_still=True)
    print("wrote", scn.render.filepath)


shot("side", (1, 0, 0.05))
shot("persp", (1, -0.9, 0.45), 0.8)
shot("front", (0.02, -1, 0.1))
shot("top", (0.02, 0.0, 1))
