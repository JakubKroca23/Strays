"""
Parametrická kočka pro Strays.

Na rozdíl od rigování cizího meshe se tady geometrie generuje rovnou s váhami:
každý prstenec ví, ke které kosti patří, takže skin nemá co zkazit.
Armatura má ohnuté nohy (klidová póza ~80 % extenze), takže funguje IK.

Používá `Poser` a `bake_clip` z `rig_cat.py`, ale vlastní kosti i klipy.

Spuštění:
  flatpak run org.blender.Blender --background \
    --python /home/jakub/github/Strays/tools/blender/build_cat.py
"""

from __future__ import annotations

import math
import os
import sys

import bpy
import mathutils

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(HERE)

import rig_cat as R  # noqa: E402

OUT_BLEND = "/home/jakub/github/Strays/art/blender/cat.blend"
TAU = math.pi * 2.0


# ---------------------------------------------------------------------------
# kosti: ohnuté nohy, stejné názvy jako rig contract
# ---------------------------------------------------------------------------

def mir(x: float, y: float, z: float) -> tuple[float, float, float]:
    return (-x, y, z)


BONES_P = [
    ("root", (0.0, 0.0, 0.0), (0.0, -0.060, 0.0), None, False, 0.0),
    ("hips", (0.0, 0.105, 0.170), (0.0, 0.045, 0.172), "root", False, 0.115),
    ("spine_01", (0.0, 0.045, 0.172), (0.0, -0.015, 0.176), "hips", True, 0.100),
    ("spine_02", (0.0, -0.015, 0.176), (0.0, -0.075, 0.180), "spine_01", True, 0.100),
    ("chest", (0.0, -0.075, 0.180), (0.0, -0.135, 0.190), "spine_02", True, 0.110),
    ("neck", (0.0, -0.135, 0.190), (0.0, -0.190, 0.235), "chest", True, 0.072),
    ("head", (0.0, -0.190, 0.235), (0.0, -0.262, 0.250), "neck", True, 0.120),
    ("jaw", (0.0, -0.215, 0.228), (0.0, -0.292, 0.220), "head", False, 0.030),
    ("ear_L", (0.034, -0.200, 0.292), (0.050, -0.184, 0.372), "head", False, 0.048),
    ("ear_R", (-0.034, -0.200, 0.292), (-0.050, -0.184, 0.372), "head", False, 0.048),

    # přední noha: rameno → loket (vzad) → zápěstí (vpřed) → tlapa
    ("FL_upper", (0.048, -0.105, 0.165), (0.052, -0.062, 0.105), "chest", False, 0.062),
    ("FL_lower", (0.052, -0.062, 0.105), (0.050, -0.120, 0.045), "FL_upper", True, 0.045),
    ("FL_foot", (0.050, -0.120, 0.045), (0.050, -0.152, 0.014), "FL_lower", True, 0.042),
    ("FR_upper", (-0.048, -0.105, 0.165), (-0.052, -0.062, 0.105), "chest", False, 0.062),
    ("FR_lower", (-0.052, -0.062, 0.105), (-0.050, -0.120, 0.045), "FR_upper", True, 0.045),
    ("FR_foot", (-0.050, -0.120, 0.045), (-0.050, -0.152, 0.014), "FR_lower", True, 0.042),

    # zadní noha: kyčel → koleno (vpřed) → hlezno (vzad) → tlapa (vpřed)
    ("HL_upper", (0.050, 0.130, 0.155), (0.060, 0.070, 0.100), "hips", False, 0.070),
    ("HL_lower", (0.060, 0.070, 0.100), (0.072, 0.100, 0.030), "HL_upper", True, 0.050),
    ("HL_foot", (0.072, 0.100, 0.030), (0.074, 0.020, 0.012), "HL_lower", True, 0.042),
    ("HR_upper", (-0.050, 0.130, 0.155), (-0.060, 0.070, 0.100), "hips", False, 0.070),
    ("HR_lower", (-0.060, 0.070, 0.100), (-0.072, 0.100, 0.030), "HR_upper", True, 0.050),
    ("HR_foot", (-0.072, 0.100, 0.030), (-0.074, 0.020, 0.012), "HR_lower", True, 0.042),

    ("tail_01", (0.021, 0.222, 0.136), (0.040, 0.277, 0.169), "hips", False, 0.042),
    ("tail_02", (0.040, 0.277, 0.169), (0.105, 0.319, 0.235), "tail_01", True, 0.038),
    ("tail_03", (0.105, 0.319, 0.235), (0.141, 0.259, 0.313), "tail_02", True, 0.038),
    ("tail_04", (0.141, 0.259, 0.313), (0.116, 0.164, 0.342), "tail_03", True, 0.038),
    ("tail_05", (0.116, 0.164, 0.342), (0.059, 0.126, 0.311), "tail_04", True, 0.038),
]

BONE = {b[0]: b for b in BONES_P}


# ---------------------------------------------------------------------------
# klipy
# ---------------------------------------------------------------------------

ANK = {
    "FL": (0.050, -0.120, 0.045),
    "FR": (-0.050, -0.120, 0.045),
    "HL": (0.072, 0.100, 0.030),
    "HR": (-0.072, 0.100, 0.030),
}


def ankle(leg: str, dy: float = 0.0, dz: float = 0.0) -> tuple[float, float, float]:
    x, y, z = ANK[leg]
    return (x, y + dy, z + dz)


def add(p, name, rx=0.0, ry=0.0, rz=0.0):
    cur = p.get(name, (0.0, 0.0, 0.0))
    p[name] = (cur[0] + rx, cur[1] + ry, cur[2] + rz)


def all_ik(dy: float = 0.0, dz: float = 0.0) -> dict:
    return {leg + "_upper": ankle(leg, dy, dz) for leg in ("FL", "FR", "HL", "HR")}


def clip_idle(t):
    p, ik = {}, all_ik()
    breath = math.sin(TAU * t)
    p["loc:hips"] = (0.0, 0.0, 0.0015 * breath)
    add(p, "spine_01", rx=0.6 * breath)
    add(p, "chest", rx=0.8 * breath)
    add(p, "neck", rx=-0.7 * breath, rz=1.2 * math.sin(TAU * t + 0.8))
    add(p, "head", rx=0.5 * breath, rz=2.5 * math.sin(TAU * t * 0.5))
    add(p, "ear_L", rx=3.0 * math.sin(TAU * t * 2.0 + 1.0))
    add(p, "ear_R", rx=3.0 * math.sin(TAU * t * 2.0 + 2.4))
    R.tail_wave(p, t, amp_yaw=5.0, amp_pitch=3.0, cycles=0.5, lag=0.15)
    return p, ik


def clip_walk(t):
    p, ik = {}, {}
    duty = 0.62
    phases = {"HL": 0.0, "FL": 0.25, "HR": 0.5, "FR": 0.75}
    p["loc:hips"] = (0.0, 0.0, -0.003 + 0.003 * math.sin(TAU * 2 * t))
    for leg, ph in phases.items():
        s = (t + ph) % 1.0
        off, lift = R.gait_cycle(s, duty)
        front = leg[0] == "F"
        amp = 0.046 if front else 0.042
        ik[leg + "_upper"] = ankle(leg, dy=off * amp, dz=lift * 0.020)
    add(p, "hips", rx=1.2 * math.sin(TAU * 2 * t))
    add(p, "spine_01", rx=-1.0 * math.sin(TAU * 2 * t + 0.5), rz=-1.4 * math.sin(TAU * t))
    add(p, "spine_02", rz=-1.2 * math.sin(TAU * t))
    add(p, "chest", rz=1.8 * math.sin(TAU * t + 0.6))
    add(p, "neck", rx=1.0 * math.sin(TAU * 2 * t + 0.9))
    add(p, "head", rx=-1.2 * math.sin(TAU * 2 * t + 1.2), rz=2.5 * math.sin(TAU * t + 0.4))
    R.tail_wave(p, t, amp_yaw=8.0, amp_pitch=4.0, cycles=1.0, lag=0.13)
    return p, ik


def clip_trot(t):
    p, ik = {}, {}
    duty = 0.50
    phases = {"FL": 0.0, "HR": 0.0, "FR": 0.5, "HL": 0.5}
    p["loc:hips"] = (0.0, 0.0, -0.006 + 0.006 * math.sin(TAU * 2 * t))
    for leg, ph in phases.items():
        s = (t + ph) % 1.0
        off, lift = R.gait_cycle(s, duty)
        front = leg[0] == "F"
        amp = 0.056 if front else 0.050
        ik[leg + "_upper"] = ankle(leg, dy=off * amp, dz=lift * 0.030)
    add(p, "hips", rx=2.0 * math.sin(TAU * 2 * t + 0.2))
    add(p, "spine_01", rx=-1.6 * math.sin(TAU * 2 * t + 0.5))
    add(p, "spine_02", rx=1.4 * math.sin(TAU * 2 * t + 0.8))
    add(p, "chest", rx=-1.0 * math.sin(TAU * 2 * t + 1.0))
    add(p, "neck", rx=1.0 * math.sin(TAU * 2 * t + 1.2))
    add(p, "head", rx=-2.0 * math.sin(TAU * 2 * t + 1.4))
    R.tail_wave(p, t, amp_yaw=7.0, amp_pitch=6.0, cycles=1.0, lag=0.14)
    return p, ik


def clip_run(t):
    p, ik = {}, {}
    duty = 0.36
    phases = {"HL": 0.00, "HR": 0.12, "FL": 0.45, "FR": 0.57}
    p["loc:hips"] = (0.0, 0.0, -0.012 + 0.008 * math.sin(TAU * 1 * t - 0.6))
    for leg, ph in phases.items():
        s = (t + ph) % 1.0
        off, lift = R.gait_cycle(s, duty)
        front = leg[0] == "F"
        amp = 0.075 if front else 0.068
        ik[leg + "_upper"] = ankle(leg, dy=off * amp, dz=lift * 0.045)
    # flexe hřbetu
    add(p, "hips", rx=4.0 * math.sin(TAU * t))
    add(p, "spine_01", rx=-5.0 * math.sin(TAU * t + 0.12))
    add(p, "spine_02", rx=-3.5 * math.sin(TAU * t + 0.24))
    add(p, "chest", rx=3.5 * math.sin(TAU * t + 0.36))
    add(p, "neck", rx=-3.0 * math.sin(TAU * t + 0.48))
    add(p, "head", rx=2.0 * math.sin(TAU * t + 0.6))
    R.tail_wave(p, t, amp_yaw=5.0, amp_pitch=10.0, cycles=1.0, lag=0.16)
    add(p, "tail_01", rx=-10.0)
    return p, ik


def clip_jump_start(t):
    p, ik = {}, all_ik()
    u = R.smoothstep(0.0, 1.0, t)
    p["loc:hips"] = (0.0, 0.0, R.lerp(-0.052, 0.008, u))
    add(p, "hips", rx=R.lerp(-4.0, 6.0, u))
    add(p, "spine_01", rx=R.lerp(-6.0, 4.0, u))
    add(p, "spine_02", rx=R.lerp(-3.0, 2.0, u))
    add(p, "chest", rx=R.lerp(-2.0, 2.0, u))
    add(p, "neck", rx=R.lerp(8.0, -8.0, u))
    add(p, "head", rx=R.lerp(4.0, -6.0, u))
    add(p, "tail_01", rx=R.lerp(-12.0, -30.0, u))
    return p, ik


def clip_jump_air(t):
    p = {}
    R.leg_pose(p, "L", True, -42.0, 0.0, knee=18.0)
    R.leg_pose(p, "R", True, -42.0, 0.0, knee=18.0)
    R.leg_pose(p, "L", False, 38.0, 0.0, knee=-16.0)
    R.leg_pose(p, "R", False, 38.0, 0.0, knee=-16.0)
    add(p, "hips", rx=5.0)
    add(p, "spine_01", rx=-6.0)
    add(p, "spine_02", rx=-4.0)
    add(p, "neck", rx=-10.0)
    add(p, "head", rx=-6.0)
    add(p, "tail_01", rx=-36.0)
    add(p, "tail_02", rx=-16.0)
    add(p, "tail_03", rx=-6.0)
    return p


def clip_jump_land(t):
    p, ik = {}, all_ik()
    u = R.smoothstep(0.0, 1.0, t)
    dip = math.sin(math.pi * min(1.0, t * 1.4)) * 0.038
    p["loc:hips"] = (0.0, 0.0, -dip + 0.004 * u)
    add(p, "hips", rx=-2.0 * (dip / 0.038))
    add(p, "spine_01", rx=-3.0 * (dip / 0.038))
    add(p, "neck", rx=4.0 * (dip / 0.038))
    add(p, "head", rx=3.0 * (dip / 0.038))
    R.tail_wave(p, t, amp_yaw=4.0, amp_pitch=5.0, cycles=1.0)
    return p, ik


def clip_meow(t):
    p, ik = {}, all_ik()
    u = math.sin(math.pi * min(1.0, t * 1.1))
    add(p, "neck", rx=-10.0 * u)
    add(p, "head", rx=-12.0 * u)
    add(p, "jaw", rx=26.0 * u)
    add(p, "ear_L", rx=-6.0 * u)
    add(p, "ear_R", rx=-6.0 * u)
    add(p, "tail_01", rx=-14.0 * u)
    R.tail_wave(p, t, amp_yaw=8.0 * u, amp_pitch=4.0, cycles=1.0)
    return p, ik


def clip_sit(t):
    p = {}
    u = R.smoothstep(0.0, 1.0, min(1.0, t * 1.6))
    p["loc:hips"] = (0.0, 0.0, R.lerp(0.0, -0.055, u))
    add(p, "hips", rx=R.lerp(0.0, -14.0, u))
    add(p, "spine_01", rx=R.lerp(0.0, 8.0, u))
    add(p, "spine_02", rx=R.lerp(0.0, 6.0, u))
    add(p, "neck", rx=R.lerp(0.0, 4.0, u))
    # zadní nohy složené, přední stojí
    R.leg_pose(p, "L", False, R.lerp(0.0, -34.0, u), 0.0, knee=R.lerp(0.0, 62.0, u), base_pitch=R.lerp(0.0, -14.0, u))
    R.leg_pose(p, "R", False, R.lerp(0.0, -34.0, u), 0.0, knee=R.lerp(0.0, 62.0, u), base_pitch=R.lerp(0.0, -14.0, u))
    add(p, "tail_01", rx=R.lerp(0.0, 16.0, u))
    add(p, "tail_02", rx=R.lerp(0.0, 10.0, u))
    return p, {"FL_upper": ankle("FL"), "FR_upper": ankle("FR")}


def clip_scratch(t):
    p, ik = {}, all_ik()
    hit = math.sin(math.pi * min(1.0, t * 1.2))
    # pravá přední tlapa škrábe
    p.pop("FR_upper", None)
    R.leg_pose(p, "R", True, -55.0 - 25.0 * hit, 0.0, knee=-30.0 * hit)
    add(p, "neck", rx=-4.0 * hit)
    add(p, "head", rx=6.0 * hit)
    add(p, "jaw", rx=6.0 * hit)
    add(p, "tail_01", rx=-8.0 * hit)
    return p


CLIPS_P = [
    ("idle", clip_idle, 2.0),
    ("walk", clip_walk, 1.0),
    ("trot", clip_trot, 0.7),
    ("run", clip_run, 0.5),
    ("jump_start", clip_jump_start, 0.15),
    ("jump_air", clip_jump_air, 0.4),
    ("jump_land", clip_jump_land, 0.25),
    ("meow", clip_meow, 0.8),
    ("sit", clip_sit, 1.5),
    ("scratch", clip_scratch, 1.0),
]


# ---------------------------------------------------------------------------
# stavitel meshe
# ---------------------------------------------------------------------------

class Builder:
    def __init__(self) -> None:
        self.verts: list[tuple[float, float, float]] = []
        self.weights: list[dict[str, float]] = []
        self.faces: list[tuple[int, ...]] = []
        self.mats: list[int] = []

    def vert(self, co, w: dict[str, float]) -> int:
        self.verts.append((co.x, co.y, co.z))
        total = sum(w.values()) or 1.0
        self.weights.append({k: v / total for k, v in w.items() if v > 1e-4})
        return len(self.verts) - 1

    def face(self, idx, mat: int) -> None:
        self.faces.append(tuple(idx))
        self.mats.append(mat)

    def ring(self, center, right, up, rx: float, ry: float, n: int, w) -> list[int]:
        out = []
        for i in range(n):
            a = TAU * i / n
            p = center + right * (math.cos(a) * rx) + up * (math.sin(a) * ry)
            out.append(self.vert(p, w))
        return out

    def bridge(self, a: list[int], b: list[int], mat: int) -> None:
        n = len(a)
        for i in range(n):
            j = (i + 1) % n
            self.face((a[i], a[j], b[j], b[i]), mat)

    def cap(self, ring: list[int], center, w, mat: int, flip: bool = False) -> None:
        c = self.vert(center, w)
        n = len(ring)
        for i in range(n):
            j = (i + 1) % n
            self.face((c, ring[j], ring[i]) if flip else (c, ring[i], ring[j]), mat)

    def tube(self, path: list[dict], n: int, mat: int, cap_start=True, cap_end=True) -> None:
        rings = [self.ring(s["center"], s["right"], s["up"], s["rx"], s["ry"], n, s["w"]) for s in path]
        for a, b in zip(rings, rings[1:]):
            self.bridge(a, b, mat)
        if cap_start:
            self.cap(rings[0], path[0]["center"], path[0]["w"], mat, flip=True)
        if cap_end:
            self.cap(rings[-1], path[-1]["center"], path[-1]["w"], mat)
        return rings


def smoothstep(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return x * x * (3.0 - 2.0 * x)


def y_weights(y: float, table, blend: float = 0.038) -> dict[str, float]:
    for i, (name, lo, hi) in enumerate(table):
        if lo <= y <= hi:
            if i > 0 and y > hi - blend:
                u = smoothstep((hi - y) / blend)
                return {name: u, table[i - 1][0]: 1.0 - u}
            if i < len(table) - 1 and y < lo + blend:
                u = smoothstep((y - lo) / blend)
                return {name: u, table[i + 1][0]: 1.0 - u}
            return {name: 1.0}
    return {table[-1][0]: 1.0} if y < table[-1][1] else {table[0][0]: 1.0}


def chain_weights(t: float, names, joints, blend: float) -> dict[str, float]:
    t = max(0.0, min(1.0, t))
    for i, name in enumerate(names):
        a, b = joints[i], joints[i + 1]
        if a <= t <= b:
            if i > 0 and t < a + blend:
                u = smoothstep((t - a) / blend)
                return {name: u, names[i - 1]: 1.0 - u}
            if i < len(names) - 1 and t > b - blend:
                u = smoothstep((b - t) / blend)
                return {name: u, names[i + 1]: 1.0 - u}
            return {name: 1.0}
    return {names[-1]: 1.0}


def bone_pt(name: str, end: int = 0) -> mathutils.Vector:
    b = BONE[name]
    return mathutils.Vector(b[1] if end == 0 else b[2])


# ---------------------------------------------------------------------------
# tělo
# ---------------------------------------------------------------------------

def build_body(b: Builder, mat: int) -> None:
    table = [
        ("hips", 0.045, 0.215),
        ("spine_01", -0.015, 0.045),
        ("spine_02", -0.075, -0.015),
        ("chest", -0.135, -0.075),
        ("neck", -0.205, -0.135),
    ]
    ctrl = [
        (0.230, 0.144, 0.018, 0.020),
        (0.208, 0.158, 0.046, 0.048),
        (0.170, 0.169, 0.062, 0.061),
        (0.105, 0.171, 0.068, 0.066),
        (0.045, 0.173, 0.062, 0.063),
        (-0.015, 0.177, 0.058, 0.061),
        (-0.070, 0.181, 0.064, 0.067),
        (-0.110, 0.186, 0.074, 0.078),
        (-0.148, 0.196, 0.060, 0.064),
        (-0.180, 0.214, 0.050, 0.052),
        (-0.202, 0.228, 0.046, 0.047),
    ]
    n = 26
    path = []
    for i in range(n + 1):
        f = (i / n) * (len(ctrl) - 1)
        i0 = min(int(f), len(ctrl) - 2)
        k = f - i0
        a, c = ctrl[i0], ctrl[i0 + 1]
        y = a[0] + (c[0] - a[0]) * k
        z = a[1] + (c[1] - a[1]) * k
        rx = a[2] + (c[2] - a[2]) * k
        ry = a[3] + (c[3] - a[3]) * k
        path.append({
            "center": mathutils.Vector((0.0, y, z)),
            "right": mathutils.Vector((1.0, 0.0, 0.0)),
            "up": mathutils.Vector((0.0, 0.0, 1.0)),
            "rx": rx,
            "ry": ry,
            "w": y_weights(y, table),
        })
    b.tube(path, 12, mat)


def build_leg(b: Builder, side: str, front: bool, mat: int, pad_mat: int) -> None:
    p = "F" if front else "H"
    names = [f"{p}{side}_upper", f"{p}{side}_lower", f"{p}{side}_foot"]
    pts = [bone_pt(names[0], 0), bone_pt(names[1], 0), bone_pt(names[2], 0), bone_pt(names[2], 1)]
    radii = [0.036, 0.026, 0.018, 0.013] if front else [0.042, 0.028, 0.017, 0.013]
    joints = [0.0, 0.36, 0.72, 1.0]
    n = 10
    path = []
    for seg in range(3):
        a, c = pts[seg], pts[seg + 1]
        d = c - a
        length = d.length
        d.normalize()
        right = d.cross(mathutils.Vector((0.0, 1.0, 0.0)))
        if right.length < 1e-4:
            right = d.cross(mathutils.Vector((1.0, 0.0, 0.0)))
        right.normalize()
        up = right.cross(d).normalized()
        steps = 3 if seg < 2 else 2
        for s in range(steps):
            u = s / steps
            t = (seg + u) / 3
            r = radii[seg] + (radii[seg + 1] - radii[seg]) * u
            path.append({
                "center": a + d * (length * u),
                "right": right,
                "up": up,
                "rx": r,
                "ry": r,
                "w": chain_weights(t, names, joints, 0.10),
            })
    path.append({
        "center": pts[-1],
        "right": mathutils.Vector((1.0, 0.0, 0.0)),
        "up": mathutils.Vector((0.0, 0.0, 1.0)),
        "rx": radii[-1],
        "ry": radii[-1],
        "w": {names[-1]: 1.0},
    })
    b.tube(path, n, mat)

    # polštářek tlapky (plochý, na zemi)
    foot = pts[-1]
    ring = b.ring(foot + mathutils.Vector((0, 0, 0.004)),
                  mathutils.Vector((1, 0, 0)), mathutils.Vector((0, 1, 0)),
                  0.017, 0.020, 10, {names[-1]: 1.0})
    b.cap(ring, foot + mathutils.Vector((0, 0, -0.001)), {names[-1]: 1.0}, pad_mat, flip=True)


def build_tail(b: Builder, mat: int) -> None:
    names = ["tail_%02d" % i for i in range(1, 6)]
    pts = [bone_pt(names[0], 0)] + [bone_pt(nm, 1) for nm in names]
    joints = [0.0, 0.20, 0.41, 0.62, 0.83, 1.0]
    radii = [0.026, 0.022, 0.019, 0.016, 0.013, 0.010]
    n = 8
    path = []
    for seg in range(5):
        a, c = pts[seg], pts[seg + 1]
        d = c - a
        length = d.length
        d.normalize()
        right = d.cross(mathutils.Vector((0.0, 0.0, 1.0)))
        if right.length < 1e-4:
            right = d.cross(mathutils.Vector((0.0, 1.0, 0.0)))
        right.normalize()
        up = right.cross(d).normalized()
        for s in range(2):
            u = s / 2
            t = (seg + u) / 5
            r = radii[seg] + (radii[seg + 1] - radii[seg]) * u
            path.append({
                "center": a + d * (length * u),
                "right": right, "up": up, "rx": r, "ry": r,
                "w": chain_weights(t, names, joints, 0.07),
            })
    path.append({"center": pts[-1], "right": mathutils.Vector((1, 0, 0)),
                 "up": mathutils.Vector((0, 0, 1)), "rx": 0.008, "ry": 0.008,
                 "w": {names[-1]: 1.0}})
    b.tube(path, n, mat)


def build_head(b: Builder, mat: int, ear_mat: int) -> None:
    head_w = {"head": 1.0}
    neck_w = {"head": 0.5, "neck": 0.5}
    center = mathutils.Vector((0.0, -0.230, 0.250))
    right = mathutils.Vector((1.0, 0.0, 0.0))
    up = mathutils.Vector((0.0, 0.0, 1.0))
    # +dy = dozadu k tělu, -dy = dopředu k čumáku
    profile = [
        (0.074, 0.048, 0.046, neck_w),
        (0.044, 0.072, 0.064, head_w),
        (0.000, 0.082, 0.070, head_w),
        (-0.036, 0.074, 0.063, head_w),
        (-0.060, 0.050, 0.045, head_w),
    ]
    rings = [b.ring(center + mathutils.Vector((0, dy, 0)), right, up, rx, ry, 12, w)
             for (dy, rx, ry, w) in profile]
    for a, c in zip(rings, rings[1:]):
        b.bridge(a, c, mat)
    b.cap(rings[0], center + mathutils.Vector((0, 0.080, 0)), neck_w, mat, flip=True)
    b.cap(rings[-1], center + mathutils.Vector((0, -0.066, 0)), head_w, mat)

    # čumák
    muzzle = []
    for dy, rx, ry in [(-0.048, 0.038, 0.031), (-0.070, 0.032, 0.026), (-0.088, 0.022, 0.019)]:
        muzzle.append(b.ring(center + mathutils.Vector((0, dy, -0.020)), right, up, rx, ry, 10, head_w))
    for a, c in zip(muzzle, muzzle[1:]):
        b.bridge(a, c, mat)
    b.cap(muzzle[-1], center + mathutils.Vector((0, -0.096, -0.022)), head_w, mat)

    # uši
    for side, sx in (("L", 1.0), ("R", -1.0)):
        base = mathutils.Vector((sx * 0.034, -0.202, 0.288))
        tip = mathutils.Vector((sx * 0.050, -0.184, 0.372))
        w = {f"ear_{side}": 0.85, "head": 0.15}
        d = (tip - base).normalized()
        right_e = d.cross(mathutils.Vector((1.0, 0.0, 0.0))).normalized()
        up_e = right_e.cross(d).normalized()
        ring = b.ring(base, right_e, up_e, 0.030, 0.016, 8, w)
        b.cap(ring, tip, w, ear_mat)


def build_details(b: Builder, fur_mat: int, eye_mat: int, nose_mat: int, pad_mat: int) -> None:
    head_w = {"head": 1.0}
    for sx in (1.0, -1.0):
        c = mathutils.Vector((sx * 0.041, -0.266, 0.267))
        rings = [b.ring(c + mathutils.Vector((0, 0, dz)), mathutils.Vector((1, 0, 0)),
                        mathutils.Vector((0, 1, 0)), r, r, 8, head_w)
                 for dz, r in [(-0.012, 0.006), (-0.006, 0.011), (0.0, 0.013), (0.006, 0.010), (0.012, 0.005)]]
        for a, cc in zip(rings, rings[1:]):
            b.bridge(a, cc, eye_mat)
        b.cap(rings[0], c + mathutils.Vector((0, 0, -0.013)), head_w, eye_mat, flip=True)
        b.cap(rings[-1], c + mathutils.Vector((0, 0, 0.013)), head_w, eye_mat)

    c = mathutils.Vector((0.0, -0.316, 0.238))
    rings = [b.ring(c + mathutils.Vector((0, 0, dz)), mathutils.Vector((1, 0, 0)),
                    mathutils.Vector((0, 1, 0)), r * 1.3, r, 8, head_w)
             for dz, r in [(-0.006, 0.0035), (0.0, 0.009), (0.006, 0.0045)]]
    for a, cc in zip(rings, rings[1:]):
        b.bridge(a, cc, nose_mat)
    b.cap(rings[0], c + mathutils.Vector((0, 0, -0.007)), head_w, nose_mat, flip=True)
    b.cap(rings[-1], c + mathutils.Vector((0, 0, 0.007)), head_w, nose_mat)

    # fousy
    for sx in (1.0, -1.0):
        for k, (dy, dz, spread) in enumerate([(-0.002, 0.010, 0.070), (0.002, 0.000, 0.080), (0.006, -0.010, 0.065)]):
            base = mathutils.Vector((sx * 0.026, -0.292 + dy, 0.238 + dz))
            tip = base + mathutils.Vector((sx * spread, -0.018, 0.012 * (k - 1)))
            d = (tip - base).normalized()
            right = d.cross(mathutils.Vector((0, 0, 1))).normalized()
            up = right.cross(d).normalized()
            ring = b.ring(base, right, up, 0.0020, 0.0020, 4, head_w)
            b.cap(ring, tip, head_w, fur_mat)


# ---------------------------------------------------------------------------
# materiály
# ---------------------------------------------------------------------------

def make_mat(name, color, rough=0.62, emission=None, strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    return m


def build_materials():
    return [
        make_mat("Cat_Fur", (0.30, 0.27, 0.24), rough=0.88),
        make_mat("Cat_EarInner", (0.52, 0.33, 0.34), rough=0.9),
        make_mat("Cat_Eye", (0.55, 0.95, 0.78), rough=0.15, emission=(0.45, 0.95, 0.75), strength=1.8),
        make_mat("Cat_Nose", (0.55, 0.30, 0.33), rough=0.55),
        make_mat("Cat_Pad", (0.40, 0.25, 0.27), rough=0.8),
    ]


def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.actions):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def main():
    clear_scene()

    # přepiš rig i klipy v modulu rig_cat
    R.BONES = BONES_P
    R.BONE_NAMES = [b[0] for b in BONES_P]
    R.DEFORM_BONES = [n for n in R.BONE_NAMES if n != "root"]
    R.NO_GROUND_LOCK = {c[0] for c in CLIPS_P}
    R.AIRBORNE = {"jump_start", "jump_air", "jump_land"}

    mats = build_materials()
    M_FUR, M_EAR, M_EYE, M_NOSE, M_PAD = range(5)

    b = Builder()
    build_body(b, M_FUR)
    build_head(b, M_FUR, M_EAR)
    for side in ("L", "R"):
        build_leg(b, side, True, M_FUR, M_PAD)
        build_leg(b, side, False, M_FUR, M_PAD)
    build_tail(b, M_FUR)
    build_details(b, M_FUR, M_EYE, M_NOSE, M_PAD)

    me = bpy.data.meshes.new("CatMesh")
    me.from_pydata(b.verts, [], b.faces)
    me.validate(verbose=False)
    for m in mats:
        me.materials.append(m)
    for poly, mi in zip(me.polygons, b.mats):
        poly.material_index = mi
    me.update()

    obj = bpy.data.objects.new("Cat", me)
    bpy.context.scene.collection.objects.link(obj)

    for idx, w in enumerate(b.weights):
        for bone, weight in w.items():
            vg = obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)
            vg.add([idx], weight, 'REPLACE')

    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth()

    rig = R.build_armature()
    obj.parent = rig
    mod = obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = rig

    bpy.context.scene.render.fps = R.FPS
    poser = R.Poser(rig)
    for name, fn, dur in CLIPS_P:
        R.bake_clip(rig, poser, name, fn, dur, True)
    rig.animation_data.action = None
    scn = bpy.context.scene
    scn.frame_start = 0
    scn.frame_end = int(round(CLIPS_P[0][2] * R.FPS))
    scn.frame_set(0)

    unweighted = sum(1 for w in b.weights if not w)
    R.log("mesh: %d vertů, %d faces, nevážených: %d" % (len(me.vertices), len(me.polygons), unweighted))
    R.log("kosti: %d, skupiny: %d" % (len(rig.data.bones), len(obj.vertex_groups)))

    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    R.log("uloženo %s" % OUT_BLEND)


if __name__ == "__main__":
    main()
