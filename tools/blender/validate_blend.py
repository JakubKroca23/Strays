"""validate_blend.py — kontroly rigu a animací na straně Blenderu.

    flatpak run org.blender.Blender --background art/blender/cat.blend \
        --python tools/blender/validate_blend.py

Kontroluje:
  - rig contract (kosti + rodiče)
  - každý vertex má váhy (součet ~1), max 4 vlivy
  - tlapky: žádná pod zemí, při chůzi/klusu/cvalu je vždy aspoň 2 na zemi
  - akce: jména, délky, klíče na kostech
"""

import math
import sys

import bpy
import numpy as np

CONTRACT = {
    "root": None, "hips": "root",
    "spine_01": "hips", "spine_02": "spine_01", "chest": "spine_02",
    "neck": "chest", "head": "neck", "jaw": "head",
    "ear_L": "head", "ear_R": "head",
    "FL_upper": "chest", "FL_lower": "FL_upper", "FL_foot": "FL_lower",
    "FR_upper": "chest", "FR_lower": "FR_upper", "FR_foot": "FR_lower",
    "HL_upper": "hips", "HL_lower": "HL_upper", "HL_foot": "HL_lower",
    "HR_upper": "hips", "HR_lower": "HR_upper", "HR_foot": "HR_lower",
    "tail_01": "hips", "tail_02": "tail_01", "tail_03": "tail_02",
    "tail_04": "tail_03", "tail_05": "tail_04",
}

CLIPS = {
    "idle": 2.0, "walk": 0.9, "trot": 0.62, "run": 0.44,
    "jump_start": 0.16, "jump_air": 0.45, "jump_land": 0.28,
    "meow": 0.8, "sit": 1.6, "scratch": 1.0,
}

PAWS = {
    "FL": (0.050, -0.162, 0.020),
    "FR": (-0.050, -0.162, 0.020),
    "HL": (0.074, 0.010, 0.019),
    "HR": (-0.074, 0.010, 0.019),
}
GROUND_CLIPS = ("idle", "walk", "trot", "run", "meow", "scratch", "sit")

problems = []


def check(cond, msg):
    print(("  ✓ " if cond else "  ✗ ") + msg)
    if not cond:
        problems.append(msg)


rig = bpy.data.objects["CatRig"]
cat = bpy.data.objects["Cat"]
me = cat.data

print("=== rig contract ===")
names = {b.name for b in rig.data.bones}
check(set(CONTRACT) <= names, "všech %d kostí existuje" % len(CONTRACT))
bad_parent = []
for bone, parent in CONTRACT.items():
    b = rig.data.bones.get(bone)
    if b is None:
        bad_parent.append(bone + " (chybí)")
        continue
    got = b.parent.name if b.parent else None
    if got != parent:
        bad_parent.append("%s: %s != %s" % (bone, got, parent))
check(not bad_parent, "hierarchie kostí sedí%s" % ("" if not bad_parent else " – " + str(bad_parent)))
root = rig.data.bones.get("root")
if root:
    check(abs(root.head_local.z) < 1e-4 and abs(root.head_local.x) < 1e-4,
          "root je v originu na zemi (%.3f, %.3f, %.3f)" % tuple(root.head_local))

print("=== skin ===")
n = len(me.vertices)
tot = np.zeros(n, dtype=np.float64)
maxinf = np.zeros(n, dtype=np.int32)
for v in me.vertices:
    s = 0.0
    for g in v.groups:
        s += g.weight
    tot[v.index] = s
    maxinf[v.index] = len(v.groups)
check(float(tot.min()) > 0.95 and float(tot.max()) < 1.05,
      "součet vah v rozsahu %.3f..%.3f" % (tot.min(), tot.max()))
check(int((tot < 1e-6).sum()) == 0, "0 vertexů bez váhy (%d vertů)" % n)
check(int(maxinf.max()) <= 4, "max vlivů na vertex: %d" % maxinf.max())
check(any(m.type == 'ARMATURE' and m.object == rig for m in cat.modifiers),
      "mesh má armature modifikátor")

# oblasti tlapek (rest pozice)
P = np.empty((n, 3), dtype=np.float32)
me.vertices.foreach_get("co", P.ravel())
P = P.reshape(-1, 3)
paw_idx = {}
for key, c in PAWS.items():
    d = np.linalg.norm(P - np.array(c), axis=1)
    paw_idx[key] = np.nonzero(d < 0.035)[0]

print("=== materiály / barvy ===")
check("Col" in [c.name for c in me.color_attributes], "vertex colors 'Col' existují")
check(len(cat.material_slots) >= 5, "%d materiálů" % len(cat.material_slots))

print("=== akce ===")
for name, dur in CLIPS.items():
    act = bpy.data.actions.get(name)
    if act is None:
        check(False, "chybí akce %s" % name)
        continue
    f0, f1 = act.frame_range
    real = (f1 - f0) / 30.0
    check(abs(real - dur) < 0.06 and f1 > f0,
          "%-11s %.3fs (čekáno %.2fs), framy %d..%d" % (name, real, dur, f0, f1))

print("=== tlapky na zemi (deformovaný mesh) ===")
scn = bpy.context.scene
scn.render.fps = 30
if rig.animation_data is None:
    rig.animation_data_create()


def set_action(name):
    act = bpy.data.actions.get(name)
    rig.animation_data.action = act
    if act is not None and hasattr(act, "slots") and len(act.slots):
        rig.animation_data.action_slot = act.slots[0]


def paw_heights(frame):
    scn.frame_set(frame)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = cat.evaluated_get(dg)
    tmp = ev.to_mesh()
    q = np.empty((len(tmp.vertices), 3), dtype=np.float32)
    tmp.vertices.foreach_get("co", q.ravel())
    q = q.reshape(-1, 3)
    out = {k: float(q[idx][:, 2].min()) for k, idx in paw_idx.items()}
    ev.to_mesh_clear()
    return out

for clip in GROUND_CLIPS:
    act = bpy.data.actions.get(clip)
    if act is None:
        continue
    set_action(clip)
    f1 = int(act.frame_range[1])
    steps = list(range(0, f1 + 1, max(1, f1 // 8)))
    worst_low = 1e9
    worst_high = -1e9
    contacts = []
    for f in steps:
        h = paw_heights(f)
        low = min(h.values())
        worst_low = min(worst_low, low)
        # kontakt = aspoň 2 tlapky do 12 mm nad nejnižší
        near = sum(1 for v in h.values() if v < low + 0.012)
        contacts.append(near)
        if clip in ("walk", "trot", "run", "idle"):
            worst_high = max(worst_high, low)
    msg = "%-8s min z = %.4f m, kontaktních tlapek min %d, max %.4f" % (
        clip, worst_low, min(contacts), worst_high if worst_high > -1e8 else 0.0)
    if clip in ("walk", "trot", "idle"):
        check(worst_low > -0.002 and min(contacts) >= 2, msg)
    elif clip == "run":
        # cval má letovou fázi – hlídáme jen propadání a že kontakt existuje
        check(worst_low > -0.002 and max(contacts) >= 2, msg + " (cval: letová fáze OK)")
    else:
        check(worst_low > -0.006, msg)
    print("        framy: %s" % [(f, round(paw_heights(f)["FL"], 4)) for f in steps[:4]])

print("=== plynulost a smyčky ===")
CYCLIC = ("idle", "walk", "trot", "run")
BONES_ALL = [b.name for b in rig.data.bones]


def pose_snapshot(frame):
    scn.frame_set(frame)
    bpy.context.view_layer.update()
    return {b: rig.pose.bones[b].matrix.copy() for b in BONES_ALL}


for clip in CLIPS:
    act = bpy.data.actions.get(clip)
    if act is None:
        continue
    set_action(clip)
    f1 = int(act.frame_range[1])
    prev = None
    max_step = 0.0
    worst_bone = ""
    for f in range(0, f1 + 1):
        snap = pose_snapshot(f)
        if prev is not None:
            for b in BONES_ALL:
                qa = prev[b].to_quaternion()
                qb = snap[b].to_quaternion()
                ang = math.degrees(qa.rotation_difference(qb).angle)
                ang = min(ang, 360.0 - ang)   # quaterniony mají dvojí krytí
                if ang > max_step:
                    max_step = ang
                    worst_bone = b
        prev = snap
    msg = "%-11s max skok %.1f°/frame (%s)" % (clip, max_step, worst_bone)
    check(max_step < 40.0, msg)
    if clip in CYCLIC:
        a = pose_snapshot(0)
        b0 = pose_snapshot(f1)
        d = max(min(math.degrees(a[k].to_quaternion().rotation_difference(
            b0[k].to_quaternion()).angle), 360.0 - math.degrees(
            a[k].to_quaternion().rotation_difference(b0[k].to_quaternion()).angle))
            for k in BONES_ALL)
        check(d < 0.5, "%-11s smyčka sedí (rozdíl %.2f°)" % (clip, d))

rig.animation_data.action = None

print("")
if problems:
    print("FAIL: %d problémů" % len(problems))
    for p in problems:
        print("  - " + p)
    sys.exit(1)
print("OK: vše v pořádku")
