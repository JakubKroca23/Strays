"""preview.py — náhledy póz a kontrola rigu (Workbench, rychlé).

    flatpak run org.blender.Blender --background \
        /home/jakub/github/Strays/art/blender/cat.blend \
        --python /home/jakub/github/Strays/tools/blender/preview.py -- [režim]

režim:
    all     (default) rig kontrola + pózy všech klipů
    bones   jen kontrola umístění kostí (rentgen + kostěné tyče)
    poses   jen pózy klipů

Výstup: <repo>/playshots/*.png
        + kontaktní listy contact_*.png
"""

import math
import os
import sys

import bpy
import mathutils
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT_DIR = os.path.join(ROOT, "playshots")
RES_X, RES_Y = 720, 520

# (jméno, klip, frame)
SHOTS = [
    ("idle", "idle", 20),
    ("walk_stance", "walk", 8),
    ("walk_swing", "walk", 22),
    ("trot", "trot", 5),
    ("run", "run", 3),
    ("jump_start", "jump_start", 4),
    ("jump_air", "jump_air", 6),
    ("jump_land", "jump_land", 2),
    ("meow", "meow", 12),
    ("sit", "sit", 44),
    ("scratch", "scratch", 10),
]


# ---------------------------------------------------------------------------
# scéna
# ---------------------------------------------------------------------------

def setup_render():
    scn = bpy.context.scene
    scn.render.engine = 'BLENDER_WORKBENCH'
    scn.render.resolution_x = RES_X
    scn.render.resolution_y = RES_Y
    scn.render.resolution_percentage = 100
    scn.render.image_settings.file_format = 'PNG'
    scn.render.image_settings.color_mode = 'RGBA'
    scn.render.film_transparent = False
    scn.world.color = (0.055, 0.055, 0.065)
    sh = scn.display.shading
    sh.light = 'STUDIO'
    sh.studio_light = 'Default'
    sh.color_type = 'VERTEX'
    sh.show_shadows = True
    sh.shadow_intensity = 0.35
    sh.show_cavity = True
    sh.cavity_type = 'BOTH'
    sh.curvature_ridge_factor = 1.0
    sh.curvature_valley_factor = 1.0
    sh.show_object_outline = True
    sh.object_outline_color = (0.05, 0.05, 0.06)
    sh.background_type = 'VIEWPORT'
    sh.background_color = (0.055, 0.055, 0.065)
    scn.display.render_aa = '8'

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.type = 'ORTHO'
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scn.collection.objects.link(cam)
    scn.camera = cam
    return cam, cam_data


def aim(cam, cam_data, target, direction, scale):
    d = mathutils.Vector(direction).normalized()
    cam_data.ortho_scale = scale
    cam.location = mathutils.Vector(target) + d * 3.0
    cam.rotation_euler = (mathutils.Vector(target) - cam.location).to_track_quat(
        '-Z', 'Y').to_euler()


def render_to(path):
    scn = bpy.context.scene
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("[preview] %s" % path)
    return path


# ---------------------------------------------------------------------------
# kontrola kostí: tyče podél kostí + rentgen
# ---------------------------------------------------------------------------

def make_bone_debug(rig):
    import bmesh
    me = bpy.data.meshes.new("BoneDebugMesh")
    bm = bmesh.new()
    for b in rig.data.bones:
        head = b.head_local.copy()
        tail = b.tail_local.copy()
        vec = tail - head
        L = vec.length
        if L < 1e-5:
            continue
        mid = (head + tail) * 0.5
        rot = vec.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        mat = mathutils.Matrix.Translation(mid) @ rot
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6,
                              radius1=0.0045, radius2=0.0022, depth=L,
                              matrix=mat)
        # kloubní kulička
        bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=0.006,
                                  matrix=mathutils.Matrix.Translation(head))
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("BoneDebug", me)
    bpy.context.scene.collection.objects.link(obj)
    mat = bpy.data.materials.new("BoneDebugMat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (1.0, 0.15, 0.05, 1.0)
    me.materials.append(mat)
    # vertex colors, aby to fungovalo i v režimu VERTEX
    ca = me.color_attributes.new(name="Col", type='FLOAT_COLOR', domain='POINT')
    ca.data.foreach_set("color", np.tile(
        np.array([1.0, 0.12, 0.03, 1.0], dtype=np.float32), (len(me.vertices), 1)).ravel())
    return obj


def render_bone_check(cam, cam_data):
    rig = bpy.data.objects["CatRig"]
    cat = bpy.data.objects["Cat"]
    dbg = make_bone_debug(rig)
    scn = bpy.context.scene
    scn.display.shading.show_xray = True
    scn.display.shading.xray_alpha = 0.28
    scn.display.shading.show_object_outline = False
    out = []
    for name, target, direction, scale in (
        ("rig_side", (0.02, 0.02, 0.20), (1, 0, 0.02), 0.75),
        ("rig_persp", (0.03, 0.02, 0.18), (1, -0.8, 0.4), 0.80),
        ("rig_top", (0.02, 0.03, 0.19), (0.0, 0.0, 1), 0.80),
        ("rig_front", (0.0, -0.05, 0.18), (0.15, -1, 0.12), 0.60),
    ):
        aim(cam, cam_data, target, direction, scale)
        out.append(render_to(os.path.join(OUT_DIR, name + ".png")))
    scn.display.shading.show_xray = False
    scn.display.shading.show_object_outline = True
    bpy.data.objects.remove(dbg, do_unlink=True)
    return out


# ---------------------------------------------------------------------------
# pózy
# ---------------------------------------------------------------------------

def set_action(rig, name):
    act = bpy.data.actions.get(name)
    if act is None:
        print("[preview] chybí akce %s" % name)
        return False
    if rig.animation_data is None:
        rig.animation_data_create()
    rig.animation_data.action = act
    try:
        if hasattr(act, "slots") and len(act.slots):
            rig.animation_data.action_slot = act.slots[0]
    except Exception as exc:
        print("[preview] slot: %s" % exc)
    return True


def render_zoom(cam, cam_data):
    """Detailní kontroly: rameno, kyčel, krk, tlapa (hledání trhlin v kůži)."""
    scn = bpy.context.scene
    rig = bpy.data.objects["CatRig"]
    out = []
    shots = [
        ("zoom_shoulder_sit", "sit", 44, (0.06, -0.09, 0.16), (1, -0.7, 0.35), 0.30),
        ("zoom_hip_run", "run", 3, (0.07, 0.10, 0.13), (1, -0.5, 0.25), 0.32),
        ("zoom_neck_meow", "meow", 12, (0.0, -0.16, 0.23), (1, -0.6, 0.25), 0.28),
        ("zoom_paw_walk", "walk", 8, (0.05, -0.13, 0.03), (1, -0.5, 0.45), 0.14),
        ("zoom_tailbase", "idle", 20, (0.05, 0.20, 0.19), (1, -0.7, 0.3), 0.26),
        ("zoom_body_arch", "run", 8, (0.0, 0.0, 0.18), (1, 0, 0.02), 0.60),
    ]
    for label, clip, frame, target, direction, scale in shots:
        if not set_action(rig, clip):
            continue
        scn.frame_set(frame)
        bpy.context.view_layer.update()
        aim(cam, cam_data, target, direction, scale)
        out.append(render_to(os.path.join(OUT_DIR, "%s.png" % label)))
    return out


def render_poses(cam, cam_data):
    scn = bpy.context.scene
    rig = bpy.data.objects["CatRig"]
    out = []
    os.makedirs(OUT_DIR, exist_ok=True)
    # rest
    rig.animation_data.action = None
    scn.frame_set(0)
    for name, target, direction, scale in (
        ("rest_side", (0.02, 0.02, 0.20), (1, 0, 0.02), 0.75),
        ("rest_persp", (0.03, 0.02, 0.18), (1, -0.8, 0.4), 0.80),
    ):
        aim(cam, cam_data, target, direction, scale)
        out.append(render_to(os.path.join(OUT_DIR, name + ".png")))

    for label, clip, frame in SHOTS:
        if not set_action(rig, clip):
            continue
        scn.frame_set(frame)
        bpy.context.view_layer.update()
        aim(cam, cam_data, (0.03, 0.02, 0.18), (1, -0.8, 0.4), 0.80)
        out.append(render_to(os.path.join(OUT_DIR, "pose_%s.png" % label)))
    return out


# ---------------------------------------------------------------------------
# kontaktní list
# ---------------------------------------------------------------------------

def contact_sheet(paths, out, cols=3):
    imgs = []
    for p in paths:
        img = bpy.data.images.load(p)
        w, h = img.size
        px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
        imgs.append(px)
        bpy.data.images.remove(img)
    if not imgs:
        return
    h, w = imgs[0].shape[:2]
    rows = (len(imgs) + cols - 1) // cols
    sheet = np.zeros((rows * h, cols * w, 4), dtype=np.float32)
    sheet[..., 3] = 1.0
    sheet[..., :3] = 0.02
    for i, px in enumerate(imgs):
        r = rows - 1 - (i // cols)      # bottom-up
        c = i % cols
        sheet[r * h:(r + 1) * h, c * w:(c + 1) * w, :] = px
    out_img = bpy.data.images.new("sheet", width=cols * w, height=rows * h, alpha=True)
    out_img.pixels = sheet.ravel().tolist()
    out_img.filepath_raw = out
    out_img.file_format = 'PNG'
    out_img.save()
    bpy.data.images.remove(out_img)
    print("[preview] sheet %s" % out)


# ---------------------------------------------------------------------------

def render_strips(cam, cam_data):
    """Pásy framů z boku – kontrola chůze, klusu, cvalu a skoků."""
    scn = bpy.context.scene
    rig = bpy.data.objects["CatRig"]
    strips = [
        ("walk", 8, (0.02, 0.03, 0.19), (1, 0, 0.02), 0.78),
        ("trot", 7, (0.02, 0.03, 0.19), (1, 0, 0.02), 0.78),
        ("run", 6, (0.02, 0.03, 0.19), (1, 0, 0.02), 0.78),
        ("idle", 5, (0.02, 0.03, 0.19), (1, 0, 0.02), 0.78),
        ("jump", 0, (0.02, 0.03, 0.19), (1, 0, 0.02), 0.80),
        ("sit", 6, (0.02, 0.03, 0.19), (1, 0, 0.02), 0.78),
        ("meow", 4, (0.02, 0.03, 0.19), (1, -0.35, 0.12), 0.60),
        ("scratch", 6, (0.02, 0.03, 0.19), (1, -0.3, 0.1), 0.70),
    ]
    out = []
    aim(cam, cam_data, (0.02, 0.03, 0.19), (1, 0, 0.02), 0.78)
    for entry in strips:
        clip = entry[0]
        if clip == "jump":
            frames = [(f"{n}", i) for i, (n, fr) in enumerate(
                [("jump_start", 0), ("jump_start", 3), ("jump_start", 5),
                 ("jump_air", 0), ("jump_air", 6), ("jump_air", 11),
                 ("jump_land", 0), ("jump_land", 3), ("jump_land", 7)])]
            seq = [("jump_start", 0), ("jump_start", 3), ("jump_start", 5),
                   ("jump_air", 0), ("jump_air", 6), ("jump_air", 11),
                   ("jump_land", 0), ("jump_land", 3), ("jump_land", 7)]
        else:
            n = entry[1]
            act = bpy.data.actions.get(clip)
            if act is None:
                continue
            total = int(act.frame_range[1])
            seq = [(clip, int(round(i * total / float(n)))) for i in range(n)]
            target, direction, scale = entry[2], entry[3], entry[4]
            aim(cam, cam_data, target, direction, scale)
        if clip == "jump":
            aim(cam, cam_data, entry[2], entry[3], entry[4])
        paths = []
        for i, (c, f) in enumerate(seq):
            if not set_action(rig, c):
                continue
            scn.frame_set(f)
            bpy.context.view_layer.update()
            paths.append(render_to(os.path.join(
                OUT_DIR, "strip_%s_%02d.png" % (clip, i))))
        if paths:
            cols = 5 if len(paths) > 6 else len(paths)
            contact_sheet(paths, os.path.join(OUT_DIR, "strip_%s.png" % clip), cols=cols)
            out += paths
    return out


def setup_eevee():
    """Pěkné světlo pro finální náhledy (EEVEE)."""
    scn = bpy.context.scene
    try:
        scn.render.engine = 'BLENDER_EEVEE'
    except TypeError:
        scn.render.engine = 'BLENDER_EEVEE_NEXT'
    scn.render.resolution_x = 900
    scn.render.resolution_y = 640
    scn.render.film_transparent = False
    scn.world.use_nodes = True
    bg = scn.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.055, 0.058, 0.065, 1.0)
        bg.inputs[1].default_value = 0.35

    # podlaha se stínem
    if "PreviewFloor" not in bpy.data.objects:
        import bmesh
        me = bpy.data.meshes.new("PreviewFloorMesh")
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1.2)
        bm.to_mesh(me)
        bm.free()
        floor = bpy.data.objects.new("PreviewFloor", me)
        scn.collection.objects.link(floor)
        mat = bpy.data.materials.new("PreviewFloorMat")
        mat.use_nodes = True
        b = mat.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (0.10, 0.10, 0.115, 1.0)
        b.inputs["Roughness"].default_value = 0.75
        me.materials.append(mat)

    def add_light(name, kind, energy, loc, size=1.0, rot=None):
        ld = bpy.data.lights.new(name, kind)
        ld.energy = energy
        if kind == 'AREA':
            ld.size = size
        ob = bpy.data.objects.new(name, ld)
        ob.location = loc
        scn.collection.objects.link(ob)
        ob.rotation_euler = (mathutils.Vector((0.02, 0.02, 0.15)) - mathutils.Vector(loc)
                             ).to_track_quat('-Z', 'Y').to_euler()
        return ob

    for n in ("KeyLight", "FillLight", "RimLight"):
        o = bpy.data.objects.get(n)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)
    add_light("KeyLight", 'AREA', 16.0, (-0.55, -0.75, 0.85), size=1.0)
    add_light("FillLight", 'AREA', 5.0, (0.75, -0.45, 0.40), size=1.4)
    add_light("RimLight", 'AREA', 9.0, (0.35, 0.85, 0.65), size=0.8)
    return scn


def render_eevee(cam, cam_data):
    scn = setup_eevee()
    scn.display.shading.show_xray = False
    rig = bpy.data.objects["CatRig"]
    shots = [
        ("hero_idle_persp", "idle", 20, (1, -0.85, 0.42), 0.70),
        ("hero_walk_side", "walk", 8, (1, -0.03, 0.02), 0.72),
        ("hero_walk_persp", "walk", 18, (1, -0.85, 0.42), 0.72),
        ("hero_trot_persp", "trot", 5, (1, -0.85, 0.42), 0.72),
        ("hero_run_side", "run", 3, (1, -0.05, 0.02), 0.72),
        ("hero_sit_persp", "sit", 44, (1, -0.85, 0.42), 0.72),
        ("hero_meow_persp", "meow", 10, (1, -0.8, 0.35), 0.62),
        ("hero_jump_persp", "jump_air", 6, (1, -0.85, 0.42), 0.78),
        ("hero_front", "idle", 0, (0.1, -1, 0.12), 0.55),
    ]
    out = []
    for label, clip, frame, direction, scale in shots:
        if not set_action(rig, clip):
            continue
        scn.frame_set(frame)
        bpy.context.view_layer.update()
        aim(cam, cam_data, (0.02, 0.02, 0.17), direction, scale)
        out.append(render_to(os.path.join(OUT_DIR, "%s.png" % label)))
    contact_sheet(out, os.path.join(OUT_DIR, "contact_hero.png"), cols=3)
    return out


def main():
    argv = sys.argv
    mode = "all"
    if "--" in argv:
        rest = argv[argv.index("--") + 1:]
        if rest:
            mode = rest[0]
    os.makedirs(OUT_DIR, exist_ok=True)
    cam, cam_data = setup_render()
    paths = []
    if mode in ("all", "bones"):
        paths += render_bone_check(cam, cam_data)
        contact_sheet(paths, os.path.join(OUT_DIR, "contact_rig.png"), cols=2)
    if mode in ("all", "poses"):
        pose_paths = render_poses(cam, cam_data)
        contact_sheet(pose_paths, os.path.join(OUT_DIR, "contact_poses.png"), cols=3)
        contact_sheet([p for p in pose_paths if p.endswith("persp.png")],
                      os.path.join(OUT_DIR, "contact_rest.png"), cols=2)
    if mode in ("all", "zoom"):
        zoom_paths = render_zoom(cam, cam_data)
        contact_sheet(zoom_paths, os.path.join(OUT_DIR, "contact_zoom.png"), cols=3)
    if mode in ("all", "strips"):
        render_strips(cam, cam_data)
    if mode in ("all", "eevee"):
        render_eevee(cam, cam_data)


if __name__ == "__main__":
    main()
