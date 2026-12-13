"""rig_cat.py — postaví armaturu, naváže skin a vygeneruje animace pro kočku.

Spouštění (flatpak sandbox nevidí /tmp, cesty musí být pod /home/jakub):

    flatpak run org.blender.Blender --background \
        --python /home/jakub/github/Strays/tools/blender/rig_cat.py

Výstup:
    /home/jakub/github/Strays/art/blender/cat.blend

Skript je idempotentní: vždy začíná načtením zdrojového modelu
/home/jakub/blender-cat/cat_model.blend, takže ho lze pustit opakovaně.

Struktura:
  1. příprava scény (křivky → mesh, subsurf, úklid studia)
  2. armature (rig contract, viz docs/PROJECT.md § Rig)
  3. skin: hlavní mesh analyticky (vzdálenost ke kostem + vyhlazení),
     detaily rigidně na jednu kost
  4. vertex colors (srst) + materiály pro glTF
  5. animace: parametrické klipy, 30 fps
"""

import math
import os

import bpy
import mathutils
import numpy as np

# ---------------------------------------------------------------------------
# konstanty
# ---------------------------------------------------------------------------

SRC_BLEND = "/home/jakub/blender-cat/cat_model.blend"
OUT_BLEND = "/home/jakub/github/Strays/art/blender/cat.blend"

FPS = 30
SUBSURF_LEVEL = 1          # 15120 kvadů -> ~60k, drží se to rozumně velké
WEIGHT_SMOOTH_ITERS = 8
MAX_INFLUENCES = 4
COLOR_ATTR = "Col"

# mezera mezi tlapkou (tail kosti) a zemí v rest póze – stejná jako v modelu
GROUND_TOE_Z = 0.015

# ---------------------------------------------------------------------------
# rig contract — jména a pozice kostí (metry, Y = podélná osa, hlava k -Y)
# ---------------------------------------------------------------------------
# (name, head, tail, parent, connect, weight_radius)
BONES = [
    ("root",      (0.000,  0.000, 0.000), (0.000, -0.060, 0.000), None,       False, 0.0),
    ("hips",      (0.000,  0.105, 0.170), (0.000,  0.045, 0.172), "root",     False, 0.115),
    ("spine_01",  (0.000,  0.045, 0.172), (0.000, -0.015, 0.176), "hips",     True,  0.100),
    ("spine_02",  (0.000, -0.015, 0.176), (0.000, -0.075, 0.180), "spine_01", True,  0.100),
    ("chest",     (0.000, -0.075, 0.180), (0.000, -0.135, 0.190), "spine_02", True,  0.110),
    ("neck",      (0.000, -0.135, 0.190), (0.000, -0.190, 0.235), "chest",    True,  0.072),
    ("head",      (0.000, -0.190, 0.235), (0.000, -0.265, 0.252), "neck",     True,  0.120),
    ("jaw",       (0.000, -0.212, 0.224), (0.000, -0.292, 0.218), "head",     False, 0.030),
    ("ear_L",     (0.033, -0.200, 0.298), (0.048, -0.182, 0.385), "head",     False, 0.048),
    ("ear_R",     (-0.033, -0.200, 0.298), (-0.048, -0.182, 0.385), "head",   False, 0.048),

    ("FL_upper",  (0.046, -0.106, 0.158), (0.050, -0.116, 0.092), "chest",    False, 0.062),
    ("FL_lower",  (0.050, -0.116, 0.092), (0.050, -0.121, 0.034), "FL_upper", True,  0.045),
    ("FL_foot",   (0.050, -0.121, 0.034), (0.050, -0.152, 0.016), "FL_lower", True,  0.042),
    ("FR_upper",  (-0.046, -0.106, 0.158), (-0.050, -0.116, 0.092), "chest",  False, 0.062),
    ("FR_lower",  (-0.050, -0.116, 0.092), (-0.050, -0.121, 0.034), "FR_upper", True, 0.045),
    ("FR_foot",   (-0.050, -0.121, 0.034), (-0.050, -0.152, 0.016), "FR_lower", True, 0.042),

    ("HL_upper",  (0.050, 0.128, 0.150), (0.063, 0.106, 0.078), "hips",      False, 0.070),
    ("HL_lower",  (0.063, 0.106, 0.078), (0.075, 0.036, 0.030), "HL_upper",  True,  0.050),
    ("HL_foot",   (0.075, 0.036, 0.030), (0.077, -0.010, 0.015), "HL_lower", True,  0.042),
    ("HR_upper",  (-0.050, 0.128, 0.150), (-0.063, 0.106, 0.078), "hips",    False, 0.070),
    ("HR_lower",  (-0.063, 0.106, 0.078), (-0.075, 0.036, 0.030), "HR_upper", True, 0.050),
    ("HR_foot",   (-0.075, 0.036, 0.030), (-0.077, -0.010, 0.015), "HR_lower", True, 0.042),

    ("tail_01",   (0.021, 0.222, 0.136), (0.040, 0.277, 0.169), "hips",      False, 0.042),
    ("tail_02",   (0.040, 0.277, 0.169), (0.105, 0.319, 0.235), "tail_01",   True,  0.038),
    ("tail_03",   (0.105, 0.319, 0.235), (0.141, 0.259, 0.313), "tail_02",   True,  0.038),
    ("tail_04",   (0.141, 0.259, 0.313), (0.116, 0.164, 0.342), "tail_03",   True,  0.038),
    ("tail_05",   (0.116, 0.164, 0.342), (0.059, 0.126, 0.311), "tail_04",   True,  0.038),
]

BONE_NAMES = [b[0] for b in BONES]
DEFORM_BONES = [n for n in BONE_NAMES if n != "root"]

# detailní objekty -> kost, na kterou se vážou rigidně
RIGID_MAP = {
    "Cat_Cornea_L": "head", "Cat_Cornea_R": "head",
    "Cat_Eye_L": "head", "Cat_Eye_R": "head",
    "Cat_Iris_L": "head", "Cat_Iris_R": "head",
    "Cat_Pupil_L": "head", "Cat_Pupil_R": "head",
    "Cat_Hi_L": "head", "Cat_Hi_R": "head",
    "Cat_Nose": "head", "Cat_Nostril_L": "head", "Cat_Nostril_R": "head",
    "Cat_EarInner_L": "ear_L", "Cat_EarInner_R": "ear_R",
    "Cat_Mouth": "jaw",
}
for _s, _side in ((1, "L"), (-1, "R")):
    RIGID_MAP["Cat_FPad_%s" % _side] = "F%s_foot" % _side
    RIGID_MAP["Cat_HPad_%s" % _side] = "H%s_foot" % _side
    for _i in range(4):
        RIGID_MAP["Cat_FToe_%s_%d" % (_side, _i)] = "F%s_foot" % _side
        RIGID_MAP["Cat_FBean_%s_%d" % (_side, _i)] = "F%s_foot" % _side
        RIGID_MAP["Cat_FClaw_%s_%d" % (_side, _i)] = "F%s_foot" % _side
        RIGID_MAP["Cat_HToe_%s_%d" % (_side, _i)] = "H%s_foot" % _side
    for _i in range(8):
        RIGID_MAP["Cat_Whisker_%d" % _i] = "head"
RIGID_MAP["Cat_Whisker_0"] = "head"

# srst: paleta v sRGB (do linearu se převádí při malování)
FUR_BASE = (0.84, 0.78, 0.67)
FUR_STRIPE = (0.60, 0.52, 0.42)
FUR_BELLY = (0.95, 0.92, 0.86)


def srgb_to_linear(c):
    out = []
    for v in c[:3]:
        v = float(v)
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return out


# ---------------------------------------------------------------------------
# 1. příprava scény
# ---------------------------------------------------------------------------

def log(msg):
    print("[rig] %s" % msg)


def load_source():
    bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)
    scn = bpy.context.scene
    scn.render.fps = FPS
    scn.render.fps_base = 1.0
    log("načteno %s" % SRC_BLEND)


def purge_studio():
    """Smaže kameru, světla, studio podlahu a prázdné kolekce."""
    for o in list(bpy.data.objects):
        if o.type in {'CAMERA', 'LIGHT'} or o.name.startswith("Studio_"):
            bpy.data.objects.remove(o, do_unlink=True)
    for c in list(bpy.data.collections):
        if not c.objects and not c.children:
            bpy.data.collections.remove(c)
    log("studio uklizeno")


def curves_to_mesh():
    bpy.ops.object.select_all(action='DESELECT')
    curves = [o for o in bpy.data.objects if o.type == 'CURVE']
    for o in curves:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
    if curves:
        bpy.ops.object.convert(target='MESH')
    log("křivky převedeny na mesh: %d" % len(curves))


def apply_subsurf(obj, level):
    """Aplikuje subsurf (a rozřeže tak mesh na finální hustotu)."""
    mods = [m for m in obj.modifiers if m.type == 'SUBSURF']
    if not mods:
        return
    for m in mods:
        m.levels = level
        m.render_levels = level
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for m in mods:
        bpy.ops.object.modifier_apply(modifier=m.name)
    obj.select_set(False)


def prepare_meshes():
    cat = bpy.data.objects["Cat"]
    fill_holes(cat)
    apply_subsurf(cat, SUBSURF_LEVEL)
    for name in ("Cat_EarInner_L", "Cat_EarInner_R"):
        o = bpy.data.objects.get(name)
        if o:
            apply_subsurf(o, 1)
    # vyčistit rodičovství (matice jsou identity, ale pro jistotu)
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.parent is not None:
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
    log("Cat po subsurf: %d vertů, %d poly" % (len(cat.data.vertices), len(cat.data.polygons)))


def fill_holes(obj):
    """Zacelí otevřené smyčky (zdroj má díru v kořeni ocasu a na hrudi).

    Díra v kořeni ocasu se navíc vytáhne do těla ("ponožka"), aby se po
    natočení ocasu neukázala jako utnutý konec trubky.
    """
    import bmesh
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    boundary = [e for e in bm.edges if len(e.link_faces) == 1]
    if not boundary:
        bm.free()
        return
    bset = set(boundary)
    seen = set()
    loops = []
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
                    if e2 in bset and e2 not in seen:
                        stack.append(e2)
        loops.append(comp)

    for comp in loops:
        vs = set()
        for e in comp:
            vs.update(e.verts)
        centroid = mathutils.Vector((0.0, 0.0, 0.0))
        for v in vs:
            centroid += v.co
        centroid /= len(vs)
        bmesh.ops.holes_fill(bm, edges=comp, sides=0)
        log("zacelena díra na (%.3f, %.3f, %.3f) - %d vertů" % (
            centroid.x, centroid.y, centroid.z, len(vs)))
    bm.to_mesh(me)
    bm.free()
    me.update()


# ---------------------------------------------------------------------------
# 2. armature
# ---------------------------------------------------------------------------

def build_armature():
    arm = bpy.data.armatures.new("CatArmature")
    rig = bpy.data.objects.new("CatRig", arm)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    arm.display_type = 'OCTAHEDRAL'

    bpy.ops.object.mode_set(mode='EDIT')
    ebs = {}
    for name, head, tail, parent, connect, _r in BONES:
        eb = arm.edit_bones.new(name)
        eb.head = mathutils.Vector(head)
        eb.tail = mathutils.Vector(tail)
        eb.roll = 0.0
        ebs[name] = eb
    for name, _h, _t, parent, connect, _r in BONES:
        if parent:
            ebs[name].parent = ebs[parent]
            ebs[name].use_connect = bool(connect)
    bpy.ops.object.mode_set(mode='OBJECT')

    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    rig.show_in_front = True
    log("armatura: %d kostí" % len(rig.data.bones))
    return rig


# ---------------------------------------------------------------------------
# 3. skin
# ---------------------------------------------------------------------------

def bone_segments(rig):
    """(jméno, head, tail, radius) v armature space."""
    out = []
    for name, head, tail, _p, _c, radius in BONES:
        if radius <= 0.0:
            continue
        b = rig.data.bones[name]
        out.append((name, np.array(b.head_local, dtype=np.float64),
                    np.array(b.tail_local, dtype=np.float64), radius))
    return out


def segment_distance(P, a, b):
    """Vzdálenost bodů P (N,3) k úsečce a-b."""
    ab = b - a
    denom = float(ab @ ab)
    if denom < 1e-12:
        return np.linalg.norm(P - a, axis=1)
    t = np.clip(((P - a) @ ab) / denom, 0.0, 1.0)
    proj = a[None, :] + t[:, None] * ab[None, :]
    return np.linalg.norm(P - proj, axis=1)


def mesh_edges_np(me):
    E = np.empty((len(me.edges), 2), dtype=np.int32)
    me.edges.foreach_get("vertices", E.ravel())
    return E


def smooth_weights(W, E, deg, iters, alpha=0.55):
    """Laplaceovské vyhlazení vah po povrchu meshe (drží spojitost kůže)."""
    n = W.shape[0]
    for _ in range(iters):
        acc = np.zeros_like(W)
        for k in range(W.shape[1]):
            acc[:, k] += np.bincount(E[:, 0], weights=W[E[:, 1], k], minlength=n)
            acc[:, k] += np.bincount(E[:, 1], weights=W[E[:, 0], k], minlength=n)
        acc /= np.maximum(deg, 1.0)[:, None]
        W = (1.0 - alpha) * W + alpha * acc
    return W


def jaw_mask(P):
    """Měkká maska spodní čelisti (čumák pod linií tlamy)."""
    y = P[:, 1]
    z = P[:, 2]
    f_y = np.clip((-0.208 - y) / 0.030, 0.0, 1.0)     # y < -0.238 -> 1
    f_z = np.clip((0.243 - z) / 0.022, 0.0, 1.0)      # z < 0.221 -> 1
    return (f_y * f_z) ** 1.5


def compute_skin_weights(obj, rig):
    """Analytické váhy: vzdálenost k segmentům kostí + vyhlazení."""
    me = obj.data
    n = len(me.vertices)
    P = np.empty((n, 3), dtype=np.float32)
    me.vertices.foreach_get("co", P.ravel())
    P = P.astype(np.float64) + np.array(obj.matrix_world.translation)

    segs = bone_segments(rig)
    W = np.zeros((n, len(segs)), dtype=np.float64)
    for k, (_name, a, b, radius) in enumerate(segs):
        d = segment_distance(P, a, b)
        f = np.clip(1.0 - d / radius, 0.0, 1.0) ** 1.6
        W[:, k] = f / (d + 0.010) ** 2

    # každý vertex dostane aspoň nejbližší kost
    dead = W.sum(axis=1) <= 0.0
    if dead.any():
        best = np.zeros(dead.sum(), dtype=np.int64)
        cur = np.full(dead.sum(), 1e9)
        for k, (_name, a, b, _r) in enumerate(segs):
            d = segment_distance(P[dead], a, b)
            m = d < cur
            cur[m] = d[m]
            best[m] = k
        rows = np.nonzero(dead)[0]
        W[rows, best] = 1.0
        log("vertexů bez váhy (dopočteno): %d" % int(dead.sum()))

    W /= W.sum(axis=1, keepdims=True)

    E = mesh_edges_np(me)
    deg = np.bincount(E.ravel(), minlength=n).astype(np.float64)
    W = smooth_weights(W, E, deg, WEIGHT_SMOOTH_ITERS)

    # čelist: maska, zbytek se rozdělí proporcionálně
    jk = [i for i, s in enumerate(segs) if s[0] == "jaw"]
    if jk:
        j = jk[0]
        m = jaw_mask(P)
        rest = W.copy()
        rest[:, j] = 0.0
        rest /= np.maximum(rest.sum(axis=1, keepdims=True), 1e-9)
        W = (1.0 - m)[:, None] * rest
        W[:, j] = m

    # max 4 vlivy na vertex (glTF limit) + normalizace
    if W.shape[1] > MAX_INFLUENCES:
        idx = np.argpartition(-W, MAX_INFLUENCES - 1, axis=1)[:, MAX_INFLUENCES:]
        np.put_along_axis(W, idx, 0.0, axis=1)
    W /= np.maximum(W.sum(axis=1, keepdims=True), 1e-9)
    W[W < 1e-4] = 0.0
    W /= np.maximum(W.sum(axis=1, keepdims=True), 1e-9)

    stats = (W > 0).sum(axis=1)
    log("skin: %d vertů, průměrně %.2f vlivů, max %d" % (
        n, float(stats.mean()), int(stats.max())))
    return W, [s[0] for s in segs]


def write_vertex_groups(obj, W, names, quant=256):
    for name in names:
        if name in obj.vertex_groups:
            obj.vertex_groups.remove(obj.vertex_groups[name])
    vgs = [obj.vertex_groups.new(name=name) for name in names]
    for k, vg in enumerate(vgs):
        col = W[:, k]
        nz = np.nonzero(col > 0.0)[0]
        if nz.size == 0:
            continue
        q = np.clip(np.round(col[nz] * quant).astype(np.int64), 0, quant)
        for lvl in np.unique(q):
            if lvl == 0:
                continue
            idx = nz[q == lvl]
            vg.add(idx.tolist(), float(lvl) / quant, 'REPLACE')


def rigid_skin(obj, rig, bone):
    """100 % váhy na jednu kost + vertex colors podle materiálů."""
    for g in list(obj.vertex_groups):
        obj.vertex_groups.remove(g)
    vg = obj.vertex_groups.new(name=bone)
    vg.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
    paint_material_colors(obj)
    mod = obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = rig
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()


# ---------------------------------------------------------------------------
# 4. barvy
# ---------------------------------------------------------------------------

def noise3(p, freq, seed_off=0.0):
    """Hladký 3D šum v rozsahu cca -1..1 (deterministický)."""
    v = mathutils.noise.noise(mathutils.Vector((p[0] * freq + seed_off,
                                               p[1] * freq + seed_off * 1.7,
                                               p[2] * freq + seed_off * 2.3)))
    return v


def fur_color(x, y, z):
    """Jednoduchý tabby vzor: krémová srst, tmavší pruhy na hřbetě, světlé břicho."""
    base = np.array(srgb_to_linear(FUR_BASE))
    stripe_col = np.array(srgb_to_linear(FUR_STRIPE))
    belly_col = np.array(srgb_to_linear(FUR_BELLY))

    # pruhy kolmo na osu těla, zvlněné šumem
    wob = noise3((x, y, z), 26.0, 3.1) * 1.6
    stripe = math.sin((y * 82.0) + wob * 2.2) * 0.5 + 0.5
    stripe = stripe ** 2.5

    # hřbet tmavší, břicho světlé
    top = min(max((z - 0.135) / 0.085, 0.0), 1.0)
    belly = min(max((0.150 - z) / 0.045, 0.0), 1.0)
    stripe_amt = stripe * top

    col = base * (1.0 - stripe_amt) + stripe_col * stripe_amt
    col = col * (1.0 - belly * 0.7) + belly_col * (belly * 0.7)

    # jemný šum na srsti
    col = col * (1.0 + noise3((x, y, z), 150.0, 11.3) * 0.10)

    # tmavší špička ocasu a boltce
    if y > 0.28 and z > 0.24:
        col = col * 0.72
    if z > 0.315 and y < -0.16:
        col = col * 0.90
    return col


def paint_fur(obj):
    me = obj.data
    n = len(me.vertices)
    P = np.empty((n, 3), dtype=np.float64)
    me.vertices.foreach_get("co", P.ravel())
    C = np.empty((n, 4), dtype=np.float32)
    for i in range(n):
        c = fur_color(float(P[i, 0]), float(P[i, 1]), float(P[i, 2]))
        C[i, 0] = max(c[0], 0.0)
        C[i, 1] = max(c[1], 0.0)
        C[i, 2] = max(c[2], 0.0)
        C[i, 3] = 1.0
    ca = me.color_attributes.get(COLOR_ATTR)
    if ca is None:
        ca = me.color_attributes.new(name=COLOR_ATTR, type='BYTE_COLOR', domain='POINT')
    ca.data.foreach_set("color", C.ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.find(COLOR_ATTR)


def paint_material_colors(obj):
    """Každý vertex dostane barvu materiálu, kterým je pokrytý."""
    me = obj.data
    n = len(me.vertices)
    slot_cols = [material_base_color(s.material) if s.material else (0.8, 0.8, 0.8)
                 for s in obj.material_slots]
    if not slot_cols:
        slot_cols = [(0.8, 0.8, 0.8)]
    vin = np.full(n, -1, dtype=np.int32)
    for p in me.polygons:
        mi = int(p.material_index)
        for vi in p.vertices:
            if vin[vi] < 0:
                vin[vi] = mi
    C = np.ones((n, 4), dtype=np.float32)
    for i in range(n):
        mi = vin[i] if vin[i] >= 0 else 0
        c = slot_cols[mi] if mi < len(slot_cols) else slot_cols[0]
        C[i, 0] = c[0]
        C[i, 1] = c[1]
        C[i, 2] = c[2]
    ca = me.color_attributes.get(COLOR_ATTR)
    if ca is None:
        ca = me.color_attributes.new(name=COLOR_ATTR, type='BYTE_COLOR', domain='POINT')
    ca.data.foreach_set("color", C.ravel())


def material_base_color(mat):
    """Barva Principled BSDF (i když jeBase Color linkovaná -> default)."""
    if not mat.use_nodes:
        return (0.8, 0.8, 0.8)
    for n in mat.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            v = n.inputs['Base Color'].default_value
            return (v[0], v[1], v[2])
    return (0.8, 0.8, 0.8)


def unify_materials():
    """Base color -> bílá + Color Attribute uzel, aby glTF exportoval COLOR_0."""
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = None
        for n in nt.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                bsdf = n
                break
        if bsdf is None:
            continue
        # odpojit procedurální sítě od Base Color
        for link in list(nt.links):
            if link.to_node == bsdf and link.to_socket.name == 'Base Color':
                nt.links.remove(link)
        attr = None
        for n in nt.nodes:
            if n.type == 'VERTEX_COLOR' or n.bl_idname == 'ShaderNodeVertexColor':
                attr = n
                break
        if attr is None:
            attr = nt.nodes.new('ShaderNodeVertexColor')
            attr.location = (bsdf.location.x - 300, bsdf.location.y - 200)
        attr.layer_name = COLOR_ATTR
        nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Base Color'].default_value = (1.0, 1.0, 1.0, 1.0)
        # hrubost srst
        if 'Roughness' in bsdf.inputs and not bsdf.inputs['Roughness'].is_linked:
            bsdf.inputs['Roughness'].default_value = 0.85 if mat.name == "Cat_Fur" else 0.55
    log("materiály: base color -> vertex color (%d)" % len(bpy.data.materials))


# ---------------------------------------------------------------------------
# 5. animace — FK engine + klipy
# ---------------------------------------------------------------------------

class Poser:
    """Počítá basis a world matice kostí (FK + 2-kostní IK nohou)."""

    def __init__(self, rig):
        self.rig = rig
        self.order = [b[0] for b in BONES]
        self.parent = {b[0]: b[3] for b in BONES}
        self.rest = {b.name: b.bone.matrix_local.copy() for b in rig.pose.bones}
        self.length = {b.name: b.bone.length for b in rig.pose.bones}
        self.rest_dir = {}
        for b in rig.pose.bones:
            d = (b.bone.tail_local - b.bone.head_local)
            self.rest_dir[b.name] = d.normalized()
        self.prev_quat = {}
        self.basis_q = {}
        self.loc = {}

    def basis_from_world_rot(self, name, rx, ry, rz):
        """Rotace o (rx,ry,rz) stupňů kolem os světa, převedená do lokálu kosti."""
        B = self.rest[name].to_3x3()
        R = mathutils.Euler((math.radians(rx), math.radians(ry), math.radians(rz)),
                            'XYZ').to_matrix()
        return B.inverted() @ R @ B

    # -- kost orientovaná světovým směrem (pro IK) --------------------------
    def _set_world_dir(self, mats, name, head, dir_y):
        parent = self.parent[name]
        if parent:
            pre = mats[parent] @ (self.rest[parent].inverted() @ self.rest[name])
        else:
            pre = self.rest[name].copy()
        cur_y = (pre.to_3x3() @ mathutils.Vector((0.0, 1.0, 0.0))).normalized()
        q = cur_y.rotation_difference(mathutils.Vector(dir_y).normalized())
        R = (q.to_matrix() @ pre.to_3x3()).to_4x4()
        M = mathutils.Matrix.Translation(head) @ R
        mats[name] = M
        basis = pre.inverted() @ M
        self.basis_q[name] = basis.to_quaternion()
        self.loc[name] = mathutils.Vector((0.0, 0.0, 0.0))
        return M

    def solve_leg(self, mats, upper, ankle):
        """2-kostní IK: upper+lower na zadaný kotník, tlapka zůstane vodorovná."""
        side = upper[1]
        front = upper[0] == 'F'
        lower = "F%s_lower" % side if front else "H%s_lower" % side
        foot = "F%s_foot" % side if front else "H%s_foot" % side
        # přední loket se láme dozadu (+Y), zadní koleno dopředu (−Y)
        p = mathutils.Vector((0.0, 1.0, 0.0) if front else (0.0, -1.0, 0.0))
        parent = self.parent[upper]
        pre_u = mats[parent] @ (self.rest[parent].inverted() @ self.rest[upper])
        H = pre_u.translation.copy()
        A = mathutils.Vector(ankle)
        L1 = self.length[upper]
        L2 = self.length[lower]
        v = A - H
        d = v.length
        if d < 1e-6:
            v = mathutils.Vector((0.0, 0.0, -1.0))
            d = 0.001
        d_cl = min(max(d, abs(L1 - L2) + 0.002), (L1 + L2) * 0.998)
        vdir = v.normalized()
        cos_a = (L1 * L1 + d_cl * d_cl - L2 * L2) / (2.0 * L1 * d_cl)
        a = math.acos(min(max(cos_a, -1.0), 1.0))
        axis = vdir.cross(p)
        if axis.length < 1e-5:
            axis = mathutils.Vector((1.0, 0.0, 0.0))
        axis.normalize()
        kdir = vdir.copy()
        kdir.rotate(mathutils.Quaternion(axis, a))
        K = H + kdir * L1
        self._set_world_dir(mats, upper, H, K - H)
        self._set_world_dir(mats, lower, K, A - K)
        # tlapka: světová orientace = rest (leží vodorovně, míří vpřed)
        pre_f = mats[lower] @ (self.rest[lower].inverted() @ self.rest[foot])
        self._set_world_dir(mats, foot, pre_f.translation.copy(), self.rest_dir[foot])

    def evaluate(self, pose, ik=None):
        """Spočítá basis i world matice. ik = {upper_kost: (x, y, z) kotníku}."""
        ik = ik or {}
        mats = {}
        self.basis_q = {}
        self.loc = {}
        for name in self.order:
            if name in mats:
                continue
            if name in ik:
                self.solve_leg(mats, name, ik[name])
                continue
            R = pose.get(name, (0.0, 0.0, 0.0))
            basis = self.basis_from_world_rot(name, *R).to_4x4()
            loc = pose.get("loc:" + name)
            if loc:
                B = self.rest[name].to_3x3()
                basis.translation = B.inverted() @ mathutils.Vector(loc)
                self.loc[name] = basis.translation.copy()
            else:
                self.loc[name] = mathutils.Vector((0.0, 0.0, 0.0))
            self.basis_q[name] = basis.to_quaternion()
            parent = self.parent[name]
            if parent:
                mats[name] = (mats[parent]
                              @ (self.rest[parent].inverted() @ self.rest[name])
                              @ basis)
            else:
                mats[name] = self.rest[name] @ basis
        return mats

    def toe(self, mats, foot):
        m = mats[foot]
        return m @ mathutils.Vector((0.0, self.length[foot], 0.0))

    def toes(self, mats):
        return {f: self.toe(mats, f) for f in
                ("FL_foot", "FR_foot", "HL_foot", "HR_foot")}

    def apply(self):
        for name in self.order:
            pb = self.rig.pose.bones[name]
            q = self.basis_q[name].copy()
            prev = self.prev_quat.get(name)
            if prev is not None and q.dot(prev) < 0.0:
                q.negate()
            self.prev_quat[name] = q.copy()
            pb.rotation_quaternion = q
            pb.location = self.loc[name]


# ---- pomocné funkce pro klipy ---------------------------------------------

def wave(t, cycles=1.0, phase=0.0):
    return math.sin(2.0 * math.pi * (cycles * t + phase))


def frac(x):
    return x - math.floor(x)


def smoothstep(a, b, x):
    if a == b:
        return 0.0 if x < a else 1.0
    u = (x - a) / (b - a)
    u = min(max(u, 0.0), 1.0)
    return u * u * (3.0 - 2.0 * u)


def pulse(t, center, width):
    return math.exp(-((t - center) / width) ** 2)


def lerp(a, b, u):
    return a + (b - a) * u


def blend_pose(a, b, u):
    out = {}
    keys = set(a) | set(b)
    for k in keys:
        va = a.get(k, (0.0, 0.0, 0.0))
        vb = b.get(k, (0.0, 0.0, 0.0))
        out[k] = tuple(lerp(va[i], vb[i], u) for i in range(3))
    return out


def add(pose, name, rx=0.0, ry=0.0, rz=0.0):
    cur = pose.get(name, (0.0, 0.0, 0.0))
    pose[name] = (cur[0] + rx, cur[1] + ry, cur[2] + rz)


def tail_wave(pose, t, amp_yaw=6.0, amp_pitch=4.0, cycles=1.0, phase=0.0, lag=0.12):
    """Plynulá vlna ocasem (5 kostí, zpoždění -> žádné skoky)."""
    for i in range(5):
        name = "tail_0%d" % (i + 1)
        ph = phase - i * lag
        add(pose, name,
            rx=amp_pitch * wave(t, cycles, ph + 0.25),
            rz=amp_yaw * wave(t, cycles, ph))


def leg_pose(pose, side, front, swing, lift, knee=0.0, foot_extra=0.0,
             base_pitch=0.0):
    """FK varianta nohy (pro vzduch, sed, škrábání).

    swing: +- stupně kolem X (záporné = krok vpřed), knee: flexe.
    base_pitch: o kolik je natočená pánev (u sedu), aby tlapka zůstala vodorovná.
    """
    upper = "F%s_upper" % side if front else "H%s_upper" % side
    lower = "F%s_lower" % side if front else "H%s_lower" % side
    foot = "F%s_foot" % side if front else "H%s_foot" % side
    add(pose, upper, rx=swing)
    add(pose, lower, rx=knee)
    # tlapka zůstává vodorovná (kompenzace celého řetězce)
    add(pose, foot, rx=-(base_pitch + swing + knee) + foot_extra)


# pozice kotníků v rest póze (world): x, y, z
ANKLE = {
    "FL": (0.050, -0.121, 0.034),
    "FR": (-0.050, -0.121, 0.034),
    "HL": (0.075, 0.036, 0.030),
    "HR": (-0.075, 0.036, 0.030),
}


def ankle_target(leg, y=None, z=None, x=None):
    ax, ay, az = ANKLE[leg]
    return (ax if x is None else x,
            ay if y is None else y,
            az if z is None else z)


def gait_cycle(s, duty):
    """s (0..1) -> (fáze -0.5..0.5 v rámci kroku, zvednutí 0..1)."""
    if s < duty:
        u = s / duty
        return (u - 0.5, 0.0)
    v = (s - duty) / (1.0 - duty)
    e = smoothstep(0.0, 1.0, v)
    return (0.5 - e, math.sin(math.pi * v))


# ---- klipy ----------------------------------------------------------------

def clip_walk(t):
    p = {}
    ik = {}
    duty = 0.62
    phases = {"HL": 0.0, "FL": 0.25, "HR": 0.5, "FR": 0.75}
    bob = -0.005 + 0.004 * wave(t, 2.0, 0.05)
    p["loc:hips"] = (0.0, 0.0, bob)
    for leg, ph in phases.items():
        s = frac(t + ph)
        off, lift = gait_cycle(s, duty)
        front = leg[0] == 'F'
        yc = -0.118 if front else 0.042
        amp = 0.062 if front else 0.052
        z = (0.034 if front else 0.030) + 0.016 * lift
        ik["%s_upper" % leg] = ankle_target(leg, y=yc + off * amp, z=z)
    add(p, "hips", rx=1.2 * wave(t, 2.0))
    add(p, "spine_01", rx=-1.0 * wave(t, 2.0, 0.08), rz=-1.5 * wave(t, 1.0))
    add(p, "spine_02", rz=-1.5 * wave(t, 1.0))
    add(p, "chest", rz=2.0 * wave(t, 1.0, 0.1))
    add(p, "neck", rx=1.2 * wave(t, 2.0, 0.15))
    add(p, "head", rx=-1.5 * wave(t, 2.0, 0.2), rz=3.0 * wave(t, 1.0))
    tail_wave(p, t, amp_yaw=9.0, amp_pitch=4.0, cycles=1.0, lag=0.13)
    return p, ik


def clip_trot(t):
    p = {}
    ik = {}
    duty = 0.50
    # diagonální páry: LF+HR, RF+HL
    phases = {"FL": 0.0, "HR": 0.0, "FR": 0.5, "HL": 0.5}
    bob = -0.011 + 0.006 * wave(t, 2.0, 0.0)
    p["loc:hips"] = (0.0, 0.0, bob)
    for leg, ph in phases.items():
        s = frac(t + ph)
        off, lift = gait_cycle(s, duty)
        front = leg[0] == 'F'
        yc = -0.118 if front else 0.044
        amp = 0.075 if front else 0.058
        z = (0.034 if front else 0.030) + 0.024 * lift
        ik["%s_upper" % leg] = ankle_target(leg, y=yc + off * amp, z=z)
    add(p, "hips", rx=2.0 * wave(t, 2.0, 0.05))
    add(p, "spine_01", rx=-1.5 * wave(t, 2.0, 0.1))
    add(p, "spine_02", rx=1.5 * wave(t, 2.0, 0.15))
    add(p, "chest", rx=-1.0 * wave(t, 2.0, 0.2))
    add(p, "neck", rx=1.0 * wave(t, 2.0, 0.25))
    add(p, "head", rx=-2.5 * wave(t, 2.0, 0.3))
    tail_wave(p, t, amp_yaw=8.0, amp_pitch=6.0, cycles=1.0, lag=0.14)
    return p, ik


def clip_run(t):
    p = {}
    ik = {}
    duty = 0.38
    # cval: zadní nohy spolu, pak přední
    phases = {"HL": 0.00, "HR": 0.10, "FL": 0.46, "FR": 0.56}
    bob = -0.020 + 0.006 * math.sin(2.0 * math.pi * (t - 0.11))
    p["loc:hips"] = (0.0, 0.0, bob)
    for leg, ph in phases.items():
        s = frac(t + ph)
        off, lift = gait_cycle(s, duty)
        front = leg[0] == 'F'
        yc = -0.118 if front else 0.045
        amp = 0.090 if front else 0.070
        z = (0.034 if front else 0.030) + 0.034 * lift
        ik["%s_upper" % leg] = ankle_target(leg, y=yc + off * amp, z=z)
    # flexe hřbetu (buck)
    add(p, "hips", rx=3.0 * wave(t, 1.0, 0.0))
    add(p, "spine_01", rx=-4.0 * wave(t, 1.0, 0.06))
    add(p, "spine_02", rx=-3.0 * wave(t, 1.0, 0.12))
    add(p, "chest", rx=3.0 * wave(t, 1.0, 0.18))
    add(p, "neck", rx=-3.0 * wave(t, 1.0, 0.24))
    add(p, "head", rx=2.0 * wave(t, 1.0, 0.3))
    tail_wave(p, t, amp_yaw=5.0, amp_pitch=10.0, cycles=1.0, lag=0.16)
    add(p, "tail_01", rx=-10.0)
    return p, ik


def clip_jump_start(t):
    """Crouch -> extenze (0,15 s). Tlapky drží na zemi přes IK."""
    p = {}
    ik = {}
    u = smoothstep(0.0, 1.0, t)
    p["loc:hips"] = (0.0, 0.0, lerp(-0.048, 0.010, u))
    for leg in ("FL", "FR", "HL", "HR"):
        ik["%s_upper" % leg] = ankle_target(leg)
    add(p, "hips", rx=lerp(-5.0, 5.0, u))
    add(p, "spine_01", rx=lerp(-6.0, 5.0, u))
    add(p, "spine_02", rx=lerp(-3.0, 3.0, u))
    add(p, "chest", rx=lerp(-3.0, 3.0, u))
    add(p, "neck", rx=lerp(7.0, -9.0, u))
    add(p, "head", rx=lerp(5.0, -7.0, u))
    add(p, "tail_01", rx=lerp(-14.0, -28.0, u))
    add(p, "tail_02", rx=lerp(-4.0, -10.0, u))
    return p, ik


def clip_jump_air(t):
    """Natažené tělo ve vzduchu, ocas vzhůru (0,4 s)."""
    p = {}
    # přední nohy vpřed, zadní dozadu – natažené tělo
    leg_pose(p, "L", True, -46.0, 0.0, knee=12.0)
    leg_pose(p, "R", True, -46.0, 0.0, knee=12.0)
    leg_pose(p, "L", False, 42.0, 0.0, knee=14.0)
    leg_pose(p, "R", False, 42.0, 0.0, knee=14.0)
    # mírná rotace těla v oblouku
    arc = 6.0 * (t - 0.5)
    add(p, "hips", rx=4.0 + arc)
    add(p, "spine_01", rx=-7.0)
    add(p, "spine_02", rx=-5.0)
    add(p, "chest", rx=-3.0)
    add(p, "neck", rx=-12.0 - 2.0 * wave(t, 1.0))
    add(p, "head", rx=-7.0)
    add(p, "tail_01", rx=-38.0)
    add(p, "tail_02", rx=-18.0)
    add(p, "tail_03", rx=-8.0)
    add(p, "tail_04", rx=4.0 * wave(t, 1.0, 0.1))
    add(p, "tail_05", rx=6.0 * wave(t, 1.0, 0.2))
    add(p, "ear_L", rx=-6.0)
    add(p, "ear_R", rx=-6.0)
    return p, {}


def clip_jump_land(t):
    """Absorpce doskoku (0,25 s): kontakt -> nejhlubší crouch -> stoj."""
    p = {}
    ik = {}
    if t < 0.35:
        u = smoothstep(0.0, 0.35, t)
        z = lerp(0.004, -0.052, u)
        rxu = lerp(3.0, -7.0, u)
    else:
        u = smoothstep(0.35, 1.0, t)
        z = lerp(-0.052, -0.006, u)
        rxu = lerp(-7.0, 0.0, u)
    p["loc:hips"] = (0.0, 0.0, z)
    for leg in ("FL", "FR", "HL", "HR"):
        ik["%s_upper" % leg] = ankle_target(leg)
    add(p, "hips", rx=rxu)
    add(p, "spine_01", rx=rxu)
    add(p, "spine_02", rx=rxu * 0.6)
    add(p, "chest", rx=rxu * 0.5)
    add(p, "neck", rx=-rxu * 1.2)
    add(p, "head", rx=-rxu * 0.9)
    add(p, "tail_01", rx=-24.0 + 18.0 * smoothstep(0.35, 1.0, t))
    add(p, "tail_02", rx=-10.0 + 6.0 * smoothstep(0.35, 1.0, t))
    return p, ik


def clip_idle(t):
    p = {}
    breath = wave(t, 1.0)
    add(p, "hips", rx=0.8 * breath)
    add(p, "spine_01", rx=-1.0 * breath)
    add(p, "spine_02", rx=1.4 * breath)
    add(p, "chest", rx=-1.0 * breath)
    add(p, "neck", rx=1.2 * breath, rz=3.0 * wave(t, 1.0, 0.1))
    # občasné přikývnutí
    nod = pulse(t, 0.62, 0.06)
    add(p, "head", rx=-7.0 * nod + 1.5 * breath, rz=6.0 * wave(t, 1.0, 0.25))
    # uši sem tam cuknou
    tw = pulse(frac(t), 0.35, 0.03) + 0.6 * pulse(frac(t), 0.78, 0.025)
    add(p, "ear_L", rx=-6.0 * tw, rz=4.0 * tw)
    add(p, "ear_R", rx=-5.0 * tw, rz=-4.0 * tw)
    tail_wave(p, t, amp_yaw=7.0, amp_pitch=4.0, cycles=1.0, phase=0.1, lag=0.10)
    return p, {}


def clip_meow(t):
    """Hlava nahoru, otevřená tlama (0,8 s)."""
    p = {}
    up = smoothstep(0.0, 0.22, t) * (1.0 - smoothstep(0.72, 1.0, t))
    add(p, "hips", rx=-1.0)
    add(p, "spine_01", rx=-2.0 * up)
    add(p, "chest", rx=-3.0 * up)
    add(p, "neck", rx=-16.0 * up)
    add(p, "head", rx=-12.0 * up)
    jaw = 26.0 * up * (0.8 + 0.2 * math.sin(2 * math.pi * t * 2.0))
    add(p, "jaw", rx=jaw)
    add(p, "ear_L", rz=-6.0 * up, rx=4.0 * up)
    add(p, "ear_R", rz=6.0 * up, rx=4.0 * up)
    tail_wave(p, t, amp_yaw=10.0, amp_pitch=6.0, cycles=1.0, lag=0.12)
    add(p, "tail_01", rx=-10.0 * up)
    return p, {}


def clip_sit(t):
    """Přesednutí do sedu (1,5 s) — končí v sedu."""
    sit = {}
    hips_rx = -34.0
    # pánev dolů a předek vzhůru
    add(sit, "hips", rx=hips_rx)
    add(sit, "spine_01", rx=8.0)
    add(sit, "spine_02", rx=6.0)
    add(sit, "chest", rx=6.0)
    add(sit, "neck", rx=-4.0)
    add(sit, "head", rx=-4.0)
    # zadní nohy složené pod tělem, tlapky leží před hleznem
    leg_pose(sit, "L", False, -46.0, 0.0, knee=64.0, base_pitch=hips_rx)
    leg_pose(sit, "R", False, -46.0, 0.0, knee=64.0, base_pitch=hips_rx)
    # přední nohy svisle (kompenzace rotace pánve)
    leg_pose(sit, "L", True, 34.0, 0.0, knee=4.0, base_pitch=hips_rx)
    leg_pose(sit, "R", True, 34.0, 0.0, knee=4.0, base_pitch=hips_rx)
    add(sit, "tail_01", rx=6.0, rz=14.0)
    add(sit, "tail_02", rz=10.0)
    add(sit, "tail_03", rz=6.0)

    u = smoothstep(0.0, 0.55, t)
    p = blend_pose({}, sit, u)
    # v sedu hlavou lehce otáčí
    add(p, "head", rz=4.0 * wave(t, 1.0, 0.2) * u)
    add(p, "loc:root", 0.0, 0.0, 0.0)
    return p, {}


def clip_scratch(t):
    """Přední tlapou škrábe (1 s)."""
    p = {}
    add(p, "hips", rx=2.0)
    add(p, "spine_01", rx=3.0, rz=-3.0)
    add(p, "spine_02", rx=2.0, rz=3.0)
    add(p, "chest", rx=2.0, rz=4.0)
    add(p, "neck", rx=8.0)
    add(p, "head", rx=10.0, rz=-6.0)
    # pravá přední tlapa škrábe (3 tahy za sekundu): natažená -> složená -> natažená
    sc = math.sin(2.0 * math.pi * t * 3.0)
    u = sc * 0.5 + 0.5                       # 0..1
    leg_pose(p, "R", True, -32.0 + 24.0 * u, 0.0,
             knee=20.0 + 62.0 * u, foot_extra=24.0 * sc)
    # levá přední drží váhu
    leg_pose(p, "L", True, -4.0, 0.0, knee=10.0)
    leg_pose(p, "L", False, 4.0, 0.0, knee=12.0)
    leg_pose(p, "R", False, -2.0, 0.0, knee=14.0)
    tail_wave(p, t, amp_yaw=8.0, amp_pitch=5.0, cycles=1.0, lag=0.1)
    add(p, "tail_01", rx=-8.0)
    return p, {}


CLIPS = [
    # (název, funkce, délka v sekundách, cyklický)
    ("idle", clip_idle, 2.0, True),
    ("walk", clip_walk, 1.0, True),
    ("trot", clip_trot, 0.7, True),
    ("run", clip_run, 0.5, True),
    ("jump_start", clip_jump_start, 0.15, False),
    ("jump_air", clip_jump_air, 0.4, False),
    ("jump_land", clip_jump_land, 0.25, False),
    ("meow", clip_meow, 0.8, False),
    ("sit", clip_sit, 1.5, False),
    ("scratch", clip_scratch, 1.0, False),
]

# klipy, u kterých nohy nesmí být přilepené na zem (ve vzduchu)
AIRBORNE = {"jump_start", "jump_air"}
# klipy, kde výšku těla řídí klip sám (např. sed na zadních)
NO_GROUND_LOCK = set()


def ground_lock(poser, pose, target_z=GROUND_TOE_Z):
    """Posune pánev tak, aby nejnižší tlapka byla přesně na zemi."""
    mats = poser.evaluate(pose)
    toes = poser.toes(mats)
    min_z = min(t.z for t in toes.values())
    dz = target_z - min_z
    loc = list(pose.get("loc:hips", (0.0, 0.0, 0.0)))
    loc[2] += dz
    pose["loc:hips"] = tuple(loc)
    return pose


def bake_clip(rig, poser, name, fn, duration, cyclic):
    nframes = max(1, int(duration * FPS + 0.5))
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    if rig.animation_data is None:
        rig.animation_data_create()
    rig.animation_data.action = action
    # Blender 4.4+/5.x: slot pro armature
    try:
        if hasattr(action, "slots") and len(action.slots) == 0:
            slot = action.slots.new(id_type='OBJECT', name=rig.name)
            rig.animation_data.action_slot = slot
    except Exception as exc:  # pragma: no cover
        log("slot: %s" % exc)

    scn = bpy.context.scene
    for f in range(nframes + 1):
        t = f / float(nframes)
        res = fn(t)
        pose, ik = res if isinstance(res, tuple) else (res, {})
        if not ik and name not in AIRBORNE and name not in NO_GROUND_LOCK:
            pose = ground_lock(poser, pose)
        scn.frame_set(f)
        poser.evaluate(pose, ik)
        poser.apply()
        for bname in BONE_NAMES:
            pb = rig.pose.bones[bname]
            pb.keyframe_insert("rotation_quaternion", frame=f, group=bname)
        rig.pose.bones["hips"].keyframe_insert("location", frame=f, group="hips")
        rig.pose.bones["root"].keyframe_insert("location", frame=f, group="root")

    action.frame_start = 0
    action.frame_end = nframes
    log("klip %-11s %3d framů (%.2fs) akce=%s" % (name, nframes, nframes / FPS, action.name))
    return action


def build_animations(rig):
    poser = Poser(rig)
    bpy.context.scene.render.fps = FPS
    for name, fn, dur, cyclic in CLIPS:
        bake_clip(rig, poser, name, fn, dur, cyclic)
    rig.animation_data.action = None
    scn = bpy.context.scene
    scn.frame_start = 0
    scn.frame_end = int(round(CLIPS[0][2] * FPS))
    scn.frame_set(0)
    log("animace: %d klipů" % len(CLIPS))


# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------

def main():
    load_source()
    purge_studio()
    curves_to_mesh()
    prepare_meshes()

    rig = build_armature()

    cat = bpy.data.objects["Cat"]
    cat.parent = rig
    cat.matrix_parent_inverse = rig.matrix_world.inverted()

    # srst na hlavním meshi (musí být před joinem, atributy se sloučí podle jména)
    paint_fur(cat)

    # skin hlavního meshe – analyticky
    W, names = compute_skin_weights(cat, rig)
    write_vertex_groups(cat, W, names)

    # detaily: rigidní skin + jejich barva
    for obj in list(bpy.data.objects):
        if obj.type != 'MESH' or obj.name == "Cat":
            continue
        bone = RIGID_MAP.get(obj.name)
        if bone is None:
            log("! neznámý objekt, mažu: %s" % obj.name)
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        mat = obj.data.materials[0] if obj.data.materials else None
        if mat is None:
            if "Cat_Whisk" in bpy.data.materials:
                obj.data.materials.append(bpy.data.materials["Cat_Whisk"])
        rigid_skin(obj, rig, bone)

    # sloučení do jednoho meshe (jeden skinned mesh = málo draw callů)
    bpy.ops.object.select_all(action='DESELECT')
    details = [o for o in bpy.data.objects
               if o.type == 'MESH' and o.name != "Cat" and o.parent == rig]
    for o in details:
        o.select_set(True)
    cat.select_set(True)
    bpy.context.view_layer.objects.active = cat
    if details:
        bpy.ops.object.join()
    log("detaily sloučeny: %d objektů -> Cat (%d vertů)" % (
        len(details), len(cat.data.vertices)))

    mod = cat.modifiers.new("Armature", 'ARMATURE')
    mod.object = rig
    cat.parent = rig

    # UV mapy jsou z konverze křivek a k ničemu – bez nich je GLB o ~1,2 MB menší
    while cat.data.uv_layers:
        cat.data.uv_layers.remove(cat.data.uv_layers[0])

    unify_materials()
    build_animations(rig)

    # úklid + uložení
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = rig
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    log("uloženo %s" % OUT_BLEND)


if __name__ == "__main__":
    main()
