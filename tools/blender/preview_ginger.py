import bpy, math, os, sys, mathutils
args = sys.argv[sys.argv.index('--') + 1:]
path, out = args[0], args[1]
bpy.ops.wm.open_mainfile(filepath=path)
scn = bpy.context.scene
scn.render.engine = 'BLENDER_EEVEE'
scn.render.resolution_x = 720
scn.render.resolution_y = 560
scn.render.film_transparent = False
if scn.world is None:
    scn.world = bpy.data.worlds.new("World")
scn.world.use_nodes = True
nodes = scn.world.node_tree.nodes
bg = nodes.get("Background")
if bg is None:
    bg = nodes.new("ShaderNodeBackground")
    out_node = nodes.get("World Output") or nodes.new("ShaderNodeOutputWorld")
    scn.world.node_tree.links.new(bg.outputs[0], out_node.inputs[0])
bg.inputs[0].default_value = (0.05, 0.055, 0.07, 1)
bg.inputs[1].default_value = 0.4

mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.update()
corners = [mesh.matrix_world @ mathutils.Vector(c) for c in mesh.bound_box]
mn = mathutils.Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
mx = mathutils.Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
center = (mn + mx) * 0.5
size = max((mx - mn).x, (mx - mn).y, (mx - mn).z)
print("[ginger] bbox", tuple(round(v,3) for v in mn), tuple(round(v,3) for v in mx), "size", round(size,3))

bpy.ops.mesh.primitive_plane_add(size=size * 8, location=(center.x, center.y, mn.z))
floor = bpy.context.object
fm = bpy.data.materials.new("Floor")
fm.use_nodes = True
fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.12, 0.14, 1)
floor.data.materials.append(fm)

def light(name, energy, loc, sz):
    ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.size = sz
    ob = bpy.data.objects.new(name, ld); ob.location = loc
    scn.collection.objects.link(ob)
    ob.rotation_euler = (center - mathutils.Vector(loc)).to_track_quat('-Z','Y').to_euler()
light("Key", 120.0, (center.x - size*1.4, center.y - size*1.6, center.z + size*1.8), size*1.5)
light("Fill", 45.0, (center.x + size*1.6, center.y - size*0.8, center.z + size*1.0), size*2)
light("Rim", 80.0, (center.x + size*0.4, center.y + size*1.8, center.z + size*1.4), size*1.2)

cam_data = bpy.data.cameras.new("Cam"); cam_data.lens = 60
cam = bpy.data.objects.new("Cam", cam_data); scn.collection.objects.link(cam); scn.camera = cam
os.makedirs(out, exist_ok=True)
for name, d in (("side", (1.0, -0.02, 0.1)), ("persp", (1.0, -0.8, 0.35)), ("front", (0.1, -1.0, 0.12))):
    dv = mathutils.Vector(d).normalized()
    cam.location = center + dv * size * 2.4 + mathutils.Vector((0,0,size*0.25))
    cam.rotation_euler = (center + mathutils.Vector((0,0,size*0.02)) - cam.location).to_track_quat('-Z','Y').to_euler()
    scn.render.filepath = os.path.join(out, "ginger_%s.png" % name)
    bpy.ops.render.render(write_still=True)
    print("[ginger] render", scn.render.filepath)
