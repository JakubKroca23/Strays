"""Materiály, UV, topologie."""
import bpy

print("=== MATERIALS detail ===")
for m in bpy.data.materials:
    print("---", m.name, "use_nodes", m.use_nodes, "blend", getattr(m, "blend_method", None))
    if not m.use_nodes:
        continue
    for n in m.node_tree.nodes:
        extra = ""
        if n.type == 'BSDF_PRINCIPLED':
            bc = n.inputs['Base Color']
            extra = "base=%s linked=%s" % (tuple(round(x, 3) for x in bc.default_value), bc.is_linked)
        if n.type == 'TEX_IMAGE':
            extra = "image=%s size=%s" % (n.image.name if n.image else None,
                                          tuple(n.image.size) if n.image else None)
        if n.type in ('TEX_NOISE', 'TEX_VORONOI', 'TEX_MUSGRAVE', 'TEX_GRADIENT', 'TEX_WAVE'):
            extra = "proc"
        print("   node", n.type, n.name, extra)

print("=== UV / attrs on Cat ===")
me = bpy.data.objects["Cat"].data
print("uv layers", [u.name for u in me.uv_layers])
print("color attrs", [c.name for c in me.color_attributes])
print("polys", len(me.polygons), "verts", len(me.vertices))
print("has shape keys", me.shape_keys)

print("=== object list (all, with parent/modifiers) ===")
for o in bpy.data.objects:
    print("%-22s %-8s parent=%s mods=%s hide_r=%s" % (
        o.name, o.type, o.parent.name if o.parent else None,
        [m.type for m in o.modifiers], o.hide_render))
