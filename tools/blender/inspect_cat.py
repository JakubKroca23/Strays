import bpy, mathutils

print("=== OBJECTS ===")
for o in bpy.data.objects:
    if o.type == 'MESH':
        d = o.dimensions
        bb = [o.matrix_world @ mathutils.Vector(c) for c in o.bound_box]
        mn = [min(v[i] for v in bb) for i in range(3)]
        mx = [max(v[i] for v in bb) for i in range(3)]
        print(f"MESH {o.name:24s} verts={len(o.data.vertices):5d} "
              f"dim=({d.x:.3f},{d.y:.3f},{d.z:.3f}) "
              f"min=({mn[0]:.3f},{mn[1]:.3f},{mn[2]:.3f}) "
              f"max=({mx[0]:.3f},{mx[1]:.3f},{mx[2]:.3f})")
    else:
        print(f"{o.type} {o.name}")

print("=== COLLECTIONS ===")
for c in bpy.data.collections:
    print(c.name, len(c.objects))

print("=== ARMATURES ===")
for a in bpy.data.armatures:
    print(a.name, len(a.bones))

print("=== ACTIONS ===")
for a in bpy.data.actions:
    print(a.name, a.frame_range)

print("=== SCENE ===")
print("unit scale", bpy.context.scene.unit_settings.scale_length)
print("fps", bpy.context.scene.render.fps)
