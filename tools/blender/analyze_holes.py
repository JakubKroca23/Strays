"""Najde otevřené hrany (díry) v meshi Cat."""
import bpy
import bmesh
import mathutils

obj = bpy.data.objects["Cat"]
me = obj.data
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
bm.edges.ensure_lookup_table()

boundary = [e for e in bm.edges if len(e.link_faces) == 1]
print("otevřené hrany:", len(boundary))

# cluster do smyček
seen = set()
loops = []
edge_set = set(boundary)
for e in boundary:
    if e in seen:
        continue
    stack = [e]
    comp = []
    while stack:
        ee = stack.pop()
        if ee in seen:
            continue
        seen.add(ee)
        comp.append(ee)
        for v in ee.verts:
            for e2 in v.link_edges:
                if e2 in edge_set and e2 not in seen:
                    stack.append(e2)
    loops.append(comp)

for i, comp in enumerate(loops):
    vs = set()
    for e in comp:
        vs.update(e.verts)
    c = mathutils.Vector((0, 0, 0))
    for v in vs:
        c += v.co
    c /= len(vs)
    zs = [v.co.z for v in vs]
    ys = [v.co.y for v in vs]
    print("smyčka %d: %d hran, %d vertů, střed (%.3f, %.3f, %.3f), y[%.3f..%.3f] z[%.3f..%.3f]" % (
        i, len(comp), len(vs), c.x, c.y, c.z, min(ys), max(ys), min(zs), max(zs)))
bm.free()
