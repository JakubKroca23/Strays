"""Analýza geometrie kočky pro umístění kostí.

Spouštění:
  flatpak run org.blender.Blender --background /home/jakub/blender-cat/cat_model.blend \
      --python /home/jakub/github/Strays/tools/blender/analyze_cat.py
"""
import bpy
import mathutils
from collections import defaultdict

obj = bpy.data.objects["Cat"]
mw = obj.matrix_world
verts = [mw @ v.co for v in obj.data.vertices]

print("=== CAT BBOX ===")
mn = [min(v[i] for v in verts) for i in range(3)]
mx = [max(v[i] for v in verts) for i in range(3)]
print("min", ["%.4f" % x for x in mn], "max", ["%.4f" % x for x in mx])

print("=== Y SLICES (0.02 m) ===")
print(" y_lo   y_hi  n   xmin   xmax   xctr   zmin   zmax   zctr")
y = mn[1]
while y < mx[1]:
    s = [v for v in verts if y <= v[1] < y + 0.02]
    if s:
        xs = [v[0] for v in s]
        zs = [v[2] for v in s]
        print("%6.3f %6.3f %4d %6.3f %6.3f %6.3f %6.3f %6.3f %6.3f" % (
            y, y + 0.02, len(s), min(xs), max(xs), (min(xs) + max(xs)) / 2,
            min(zs), max(zs), (min(zs) + max(zs)) / 2))
    y += 0.02

print("=== LOW Z (legs) Z<0.12 : cluster by x sign and y ===")
for label, sel in (
    ("FRONT y<-0.05", [v for v in verts if v[2] < 0.12 and v[1] < -0.05]),
    ("BACK  y> 0.05", [v for v in verts if v[2] < 0.12 and v[1] > 0.05]),
):
    for side, sgn in (("L", 1), ("R", -1)):
        s = [v for v in sel if v[0] * sgn > 0]
        if s:
            xs = [v[0] for v in s]
            ys = [v[1] for v in s]
            zs = [v[2] for v in s]
            print("%s %s n=%d x[%.3f..%.3f] y[%.3f..%.3f] z[%.3f..%.3f]" % (
                label, side, len(s), min(xs), max(xs), min(ys), max(ys),
                min(zs), max(zs)))

print("=== ALL MESH OBJECTS: name -> x,y,z center + size ===")
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    if o.name == "Studio_Floor":
        continue
    bb = [o.matrix_world @ mathutils.Vector(c) for c in o.bound_box]
    c = [sum(v[i] for v in bb) / 8 for i in range(3)]
    print("%-22s c=(%7.4f,%7.4f,%7.4f)" % (o.name, c[0], c[1], c[2]))

print("=== MATERIALS ===")
for m in bpy.data.materials:
    print(m.name, "nodes:", len(m.node_tree.nodes) if m.use_nodes else 0)
