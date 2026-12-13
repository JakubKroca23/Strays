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
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.append(HERE)

import rig_cat as R  # noqa: E402

OUT_BLEND = os.path.join(ROOT, "art", "blender", "cat.blend")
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
    sway = math.sin(TAU * t + 0.7)
    p["loc:hips"] = (0.0, 0.0, 0.0018 * breath)
    add(p, "hips", rz=0.9 * sway)
    add(p, "spine_01", rx=0.7 * breath, rz=-0.6 * sway)
    add(p, "spine_02", rx=0.9 * breath, rz=-0.5 * sway)
    add(p, "chest", rx=0.6 * breath, rz=0.9 * sway)
    add(p, "neck", rx=-0.8 * breath, rz=2.0 * math.sin(TAU * t + 1.2))
    add(p, "head", rx=0.6 * breath, rz=3.5 * math.sin(TAU * t + 0.5))
    add(p, "ear_L", rx=2.5 * math.sin(TAU * t * 2.0 + 1.0))
    add(p, "ear_R", rx=2.5 * math.sin(TAU * t * 2.0 + 2.4))
    flick = R.pulse(t, 0.33, 0.028)
    add(p, "ear_L", rx=-12.0 * flick, rz=5.0 * flick)
    flick_r = R.pulse(t, 0.71, 0.03)
    add(p, "ear_R", rx=-11.0 * flick_r, rz=-4.0 * flick_r)
    # runtime ocas: R.tail_wave(p, t, amp_yaw=5.0, amp_pitch=3.0, cycles=1.0, lag=0.18)
    return p, ik


def clip_walk(t):
    p, ik = {}, {}
    duty = 0.62
    phases = {"HL": 0.0, "FL": 0.25, "HR": 0.5, "FR": 0.75}
    p["loc:hips"] = (0.0, 0.0, -0.002 + 0.0025 * math.sin(TAU * 2 * t))
    for leg, ph in phases.items():
        s = (t + ph) % 1.0
        off, lift = R.gait_cycle(s, duty)
        front = leg[0] == "F"
        amp = 0.082 if front else 0.070
        ik[leg + "_upper"] = ankle(leg, dy=off * amp, dz=lift * 0.024)
    add(p, "hips", rx=1.4 * math.sin(TAU * 2 * t), rz=-2.2 * math.sin(TAU * t))
    add(p, "spine_01", rx=-1.2 * math.sin(TAU * 2 * t + 0.5), rz=-1.6 * math.sin(TAU * t))
    add(p, "spine_02", rx=-0.8 * math.sin(TAU * 2 * t + 0.8), rz=-1.2 * math.sin(TAU * t))
    add(p, "chest", rz=3.0 * math.sin(TAU * t + 0.55))
    add(p, "neck", rx=1.4 * math.sin(TAU * 2 * t + 0.9), rz=-0.8 * math.sin(TAU * t + 0.2))
    add(p, "head", rx=-1.8 * math.sin(TAU * 2 * t + 1.2), rz=-1.2 * math.sin(TAU * t + 0.3))
    # runtime ocas: R.tail_wave(p, t, amp_yaw=10.0, amp_pitch=4.0, cycles=1.0, lag=0.14)
    return p, ik


def clip_trot(t):
    p, ik = {}, {}
    duty = 0.45
    phases = {"FL": 0.0, "HR": 0.0, "FR": 0.5, "HL": 0.5}
    p["loc:hips"] = (0.0, 0.0, -0.004 + 0.007 * math.cos(TAU * 2 * (t - 0.475)))
    for leg, ph in phases.items():
        s = (t + ph) % 1.0
        off, lift = R.gait_cycle(s, duty)
        front = leg[0] == "F"
        amp = 0.100 if front else 0.088
        ik[leg + "_upper"] = ankle(leg, dy=off * amp, dz=lift * 0.038)
    add(p, "hips", rx=2.4 * math.sin(TAU * 2 * t + 0.2), rz=-1.2 * math.sin(TAU * t))
    add(p, "spine_01", rx=-1.8 * math.sin(TAU * 2 * t + 0.5), rz=-1.0 * math.sin(TAU * t))
    add(p, "spine_02", rx=1.2 * math.sin(TAU * 2 * t + 0.8))
    add(p, "chest", rx=-1.0 * math.sin(TAU * 2 * t + 1.0))
    add(p, "neck", rx=1.6 * math.sin(TAU * 2 * t + 1.2))
    add(p, "head", rx=-2.4 * math.sin(TAU * 2 * t + 1.4), rz=1.2 * math.sin(TAU * t + 0.4))
    # runtime ocas: R.tail_wave(p, t, amp_yaw=8.0, amp_pitch=7.0, cycles=1.0, lag=0.15)
    return p, ik


def clip_run(t):
    p, ik = {}, {}
    duty = 0.34
    phases = {"HL": 0.00, "HR": 0.10, "FL": 0.42, "FR": 0.52}
    p["loc:hips"] = (0.0, 0.0, -0.010 + 0.013 * math.cos(TAU * 2 * (t - 0.06)))
    for leg, ph in phases.items():
        s = (t + ph) % 1.0
        off, lift = R.gait_cycle(s, duty)
        front = leg[0] == "F"
        amp = 0.112 if front else 0.099
        ik[leg + "_upper"] = ankle(leg, dy=off * amp, dz=lift * 0.058)
    # flexe a extenze hřbetu — dva doubky na cyklus
    add(p, "hips", rx=5.0 * math.sin(TAU * t), rz=-3.0 * math.sin(TAU * t + 0.3))
    add(p, "spine_01", rx=-7.0 * math.sin(TAU * t + 0.10), rz=-2.0 * math.sin(TAU * t + 0.3))
    add(p, "spine_02", rx=-4.5 * math.sin(TAU * t + 0.22))
    add(p, "chest", rx=4.5 * math.sin(TAU * t + 0.34))
    add(p, "neck", rx=-3.0 * math.sin(TAU * t + 0.46))
    add(p, "head", rx=2.5 * math.sin(TAU * t + 0.58), rz=1.5 * math.sin(TAU * t * 0.5))
    add(p, "ear_L", rx=-8.0)
    add(p, "ear_R", rx=-8.0)
    # runtime ocas: R.tail_wave(p, t, amp_yaw=6.0, amp_pitch=12.0, cycles=1.0, lag=0.18)
    add(p, "tail_01", rx=-22.0)
    add(p, "tail_02", rx=-10.0)
    return p, ik


def clip_jump_start(t):
    p, ik = {}, all_ik()
    # hráč zmáčkl skok: nejdřív se sbalit, na konci vystřelit
    crouch = math.sin(math.pi * min(1.0, t * 0.92))
    u = R.smoothstep(0.55, 1.0, t)
    p["loc:hips"] = (0.0, 0.0, -0.050 * crouch + 0.012 * u)
    add(p, "hips", rx=-6.0 * crouch + 8.0 * u)
    add(p, "spine_01", rx=-9.0 * crouch + 5.0 * u)
    add(p, "spine_02", rx=-5.0 * crouch + 3.0 * u)
    add(p, "chest", rx=-3.0 * crouch)
    add(p, "neck", rx=7.0 * crouch - 9.0 * u)
    add(p, "head", rx=5.0 * crouch - 7.0 * u)
    add(p, "ear_L", rx=5.0 * crouch)
    add(p, "ear_R", rx=5.0 * crouch)
    add(p, "tail_01", rx=8.0 * crouch - 26.0 * u)
    add(p, "tail_02", rx=4.0 * crouch - 12.0 * u)
    return p, ik


def clip_jump_air(t):
    p = {}
    reach = R.smoothstep(0.30, 0.85, t)
    # přední nohy nejdřív schované, ke konci se natahují na dopad
    R.leg_pose(p, "L", True, -52.0 + 40.0 * reach, 0.0, knee=38.0 - 30.0 * reach)
    R.leg_pose(p, "R", True, -52.0 + 40.0 * reach, 0.0, knee=38.0 - 30.0 * reach)
    R.leg_pose(p, "L", False, 34.0 - 20.0 * reach, 0.0, knee=-18.0 + 12.0 * reach)
    R.leg_pose(p, "R", False, 34.0 - 20.0 * reach, 0.0, knee=-18.0 + 12.0 * reach)
    add(p, "hips", rx=6.0 - 4.0 * reach)
    add(p, "spine_01", rx=-8.0 + 5.0 * reach)
    add(p, "spine_02", rx=-5.0 + 3.0 * reach)
    add(p, "neck", rx=-12.0 + 6.0 * reach)
    add(p, "head", rx=-7.0 + 5.0 * reach)
    add(p, "tail_01", rx=-38.0 + 16.0 * reach)
    add(p, "tail_02", rx=-18.0 + 8.0 * reach)
    add(p, "tail_03", rx=-8.0 + 4.0 * reach)
    return p


def clip_jump_land(t):
    p, ik = {}, all_ik()
    u = R.smoothstep(0.0, 1.0, t)
    dip = math.sin(math.pi * min(1.0, t * 1.25)) * 0.045
    p["loc:hips"] = (0.0, 0.0, -dip + 0.005 * u)
    k = dip / 0.045 if dip > 0.0 else 0.0
    add(p, "hips", rx=-5.0 * k)
    add(p, "spine_01", rx=-7.0 * k)
    add(p, "spine_02", rx=-4.0 * k)
    add(p, "neck", rx=8.0 * k)
    add(p, "head", rx=5.0 * k)
    add(p, "ear_L", rx=5.0 * k)
    add(p, "ear_R", rx=5.0 * k)
    # runtime ocas: R.tail_wave(p, t, amp_yaw=4.0, amp_pitch=6.0, cycles=1.0)
    return p, ik


def clip_meow(t):
    p, ik = {}, all_ik()
    u = math.sin(math.pi * min(1.0, t * 1.1))
    add(p, "neck", rx=-11.0 * u, rz=1.6 * u)
    add(p, "head", rx=-13.0 * u, rz=-1.5 * u)
    add(p, "jaw", rx=28.0 * u)
    add(p, "ear_L", rx=-7.0 * u, rz=-3.0 * u)
    add(p, "ear_R", rx=-7.0 * u, rz=3.0 * u)
    add(p, "tail_01", rx=-16.0 * u)
    add(p, "tail_05", rz=8.0 * u)
    # runtime ocas: R.tail_wave(p, t, amp_yaw=7.0 * u, amp_pitch=4.0, cycles=1.0)
    return p, ik


def clip_sit(t):
    p = {}
    u = R.smoothstep(0.0, 1.0, min(1.0, t * 1.6))
    look = 4.0 * math.sin(TAU * (t - 0.55) * 0.8) * R.smoothstep(0.45, 0.8, t)
    p["loc:hips"] = (0.0, 0.0, R.lerp(0.0, -0.055, u))
    add(p, "hips", rx=R.lerp(0.0, -16.0, u))
    add(p, "spine_01", rx=R.lerp(0.0, 10.0, u))
    add(p, "spine_02", rx=R.lerp(0.0, 7.0, u))
    add(p, "chest", rx=R.lerp(0.0, 2.0, u))
    add(p, "neck", rx=R.lerp(0.0, 4.0, u), rz=look * 0.3)
    add(p, "head", rz=look)
    # zadní nohy složené vedle předních, přední stojí
    R.leg_pose(p, "L", False, R.lerp(0.0, -42.0, u), 0.0,
               knee=R.lerp(0.0, 74.0, u), base_pitch=R.lerp(0.0, -16.0, u))
    R.leg_pose(p, "R", False, R.lerp(0.0, -42.0, u), 0.0,
               knee=R.lerp(0.0, 74.0, u), base_pitch=R.lerp(0.0, -16.0, u))
    add(p, "tail_01", rx=R.lerp(0.0, 20.0, u))
    add(p, "tail_02", rx=R.lerp(0.0, 14.0, u))
    add(p, "tail_05", rz=R.lerp(0.0, 8.0, u) * math.sin(TAU * t * 1.5))
    # runtime ocas: R.tail_wave(p, t, amp_yaw=3.0 * u, amp_pitch=2.0, cycles=0.5, lag=0.2)
    return p, {"FL_upper": ankle("FL"), "FR_upper": ankle("FR")}


def clip_scratch(t):
    p, ik = {}, all_ik()
    hit = math.sin(math.pi * min(1.0, t * 1.2))
    # pravá přední tlapa škrábe, tělo se naklání do tahu
    p.pop("FR_upper", None)
    R.leg_pose(p, "R", True, -55.0 - 26.0 * hit, 0.0, knee=-32.0 * hit)
    add(p, "chest", rz=-4.0 * hit)
    add(p, "spine_02", rz=-2.0 * hit)
    add(p, "neck", rx=-5.0 * hit, rz=2.0 * hit)
    add(p, "head", rx=7.0 * hit, rz=3.0 * hit)
    add(p, "jaw", rx=7.0 * hit)
    add(p, "ear_L", rx=-4.0 * hit)
    add(p, "tail_01", rx=-9.0 * hit)
    return p


CLIPS_P = [
    ("idle", clip_idle, 2.0),
    ("walk", clip_walk, 0.9),
    ("trot", clip_trot, 0.62),
    ("run", clip_run, 0.44),
    ("jump_start", clip_jump_start, 0.16),
    ("jump_air", clip_jump_air, 0.45),
    ("jump_land", clip_jump_land, 0.28),
    ("meow", clip_meow, 0.8),
    ("sit", clip_sit, 1.6),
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
        self.colors: list[tuple[float, float, float, float]] = []
        self.color_fn = None

    def vert(self, co, w: dict[str, float], color=None) -> int:
        self.verts.append((co.x, co.y, co.z))
        total = sum(w.values()) or 1.0
        self.weights.append({k: v / total for k, v in w.items() if v > 1e-4})
        if color is not None:
            self.colors.append((color[0], color[1], color[2], 1.0))
        else:
            shade = self.color_fn(co) if self.color_fn else (1.0, 1.0, 1.0)
            self.colors.append((shade[0], shade[1], shade[2], 1.0))
        return len(self.verts) - 1

    def face(self, idx, mat: int) -> None:
        self.faces.append(tuple(idx))
        self.mats.append(mat)

    def ring(self, center, right, up, rx: float, ry: float, n: int, w, exponent: float = 2.0) -> list[int]:
        out = []
        for i in range(n):
            a = TAU * i / n
            ca, sa = math.cos(a), math.sin(a)
            if exponent != 2.0:
                ca = math.copysign(abs(ca) ** (2.0 / exponent), ca)
                sa = math.copysign(abs(sa) ** (2.0 / exponent), sa)
            p = center + right * (ca * rx) + up * (sa * ry)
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


# ---------------------------------------------------------------------------
# barvy srsti — tabby pattern se peče do vertex colors
# ---------------------------------------------------------------------------

def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def smooth01(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return x * x * (3.0 - 2.0 * x)


BELLY = (0.55, 0.47, 0.36)
FLANK = (0.34, 0.27, 0.20)
BACK = (0.12, 0.09, 0.065)
PAW = (0.08, 0.06, 0.05)


def stripe(y: float, period: float, phase: float = 0.0) -> float:
    """0..1, ostré tmavé pruhy podél osy Y."""
    s = math.sin(y * TAU / period + phase)
    return smooth01((s - 0.05) / 0.65)


def fur_body_color(co) -> tuple[float, float, float]:
    # 0 = břicho, 1 = hřbet
    t = smooth01((co.z - 0.115) / 0.115)
    base = mix(BELLY, FLANK, smooth01(t * 1.25))
    base = mix(base, BACK, smooth01((t - 0.32) / 0.68) * 0.85)
    band = stripe(co.y, 0.076, 0.4) * smooth01((t - 0.05) / 0.55)
    base = mix(base, BACK, band * 0.78)
    # jemné prosvětlení hrudi
    chest = smooth01((-co.y - 0.09) / 0.06) * smooth01((0.21 - co.z) / 0.07)
    return mix(base, BELLY, chest * 0.55)


def fur_head_color(co) -> tuple[float, float, float]:
    base = mix(FLANK, BACK, smooth01((co.z - 0.24) / 0.07) * 0.9)
    # světlý čumák, brada a tváře
    muzzle = smooth01((-co.y - 0.275) / 0.05)
    base = mix(base, BELLY, muzzle * 0.9)
    # tmavé pruhy na čele
    band = stripe(co.y, 0.05, 1.2) * smooth01((co.z - 0.255) / 0.05)
    base = mix(base, BACK, band * 0.5)
    return base


def fur_leg_color(co) -> tuple[float, float, float]:
    base = mix(FLANK, BACK, smooth01((co.z - 0.08) / 0.13) * 0.6)
    # tmavé tlapky a pruhy na nohou
    base = mix(base, PAW, smooth01((0.05 - co.z) / 0.035) * 0.95)
    band = stripe(co.z, 0.045, 0.3) * smooth01((0.13 - co.z) / 0.06)
    return mix(base, BACK, band * 0.5)


def fur_tail_color(co) -> tuple[float, float, float]:
    base = mix(FLANK, BACK, 0.5)
    band = stripe(co.y * 0.62 + co.z * 0.78, 0.05, 0.9)
    base = mix(base, BACK, band * 0.75)
    # tmavá špička
    tip = smooth01((co.y - 0.18) / 0.06) if co.y > 0.10 else 0.0
    return mix(base, PAW, tip * 0.8)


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


def catmull(p0, p1, p2, p3, t: float):
    t2 = t * t
    t3 = t2 * t
    out = []
    for i in range(len(p1)):
        out.append(0.5 * (
            2.0 * p1[i]
            + (-p0[i] + p2[i]) * t
            + (2.0 * p0[i] - 5.0 * p1[i] + 4.0 * p2[i] - p3[i]) * t2
            + (-p0[i] + 3.0 * p1[i] - 3.0 * p2[i] + p3[i]) * t3
        ))
    return tuple(out)


def sample_catmull(ctrl: list[tuple], steps: int) -> list[tuple]:
    ext = [ctrl[0]] + ctrl + [ctrl[-1]]
    out = []
    for i in range(len(ctrl) - 1):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        for s in range(steps):
            out.append(catmull(p0, p1, p2, p3, s / steps))
    out.append(ctrl[-1])
    return out


def uv_sphere(b: Builder, center, rx: float, ry: float, rz: float, n: int, w, mat: int, lat: int = 7) -> None:
    rings = []
    for k in range(1, lat):
        phi = -math.pi / 2 + math.pi * k / lat
        r = math.cos(phi)
        z = math.sin(phi) * rz
        rings.append(b.ring(center + mathutils.Vector((0.0, 0.0, z)),
                            mathutils.Vector((1, 0, 0)), mathutils.Vector((0, 1, 0)),
                            rx * r, ry * r, n, w))
    for a, c in zip(rings, rings[1:]):
        b.bridge(a, c, mat)
    b.cap(rings[0], center + mathutils.Vector((0, 0, -rz)), w, mat, flip=True)
    b.cap(rings[-1], center + mathutils.Vector((0, 0, rz)), w, mat)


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
    # (y, střed z, poloměr x, poloměr z)
    ctrl = [
        (0.214, 0.166, 0.014, 0.014),
        (0.196, 0.171, 0.050, 0.048),
        (0.162, 0.174, 0.064, 0.058),
        (0.118, 0.175, 0.066, 0.059),
        (0.062, 0.176, 0.060, 0.056),
        (0.005, 0.176, 0.056, 0.055),
        (-0.052, 0.179, 0.059, 0.061),
        (-0.098, 0.185, 0.068, 0.072),
        (-0.136, 0.193, 0.065, 0.069),
        (-0.170, 0.203, 0.055, 0.058),
        (-0.198, 0.218, 0.043, 0.045),
    ]
    samples = sample_catmull(ctrl, 8)
    b.color_fn = fur_body_color
    path = []
    for (y, zc, rx, rz) in samples:
        path.append({
            "center": mathutils.Vector((0.0, y, zc)),
            "right": mathutils.Vector((1.0, 0.0, 0.0)),
            "up": mathutils.Vector((0.0, 0.0, 1.0)),
            "rx": rx,
            "ry": rz,
            "w": y_weights(y, table),
        })
    rings = []
    for i, s in enumerate(path):
        rings.append(b.ring(s["center"], s["right"], s["up"], s["rx"], s["ry"], 26, s["w"], 2.25))
    for a, c in zip(rings, rings[1:]):
        b.bridge(a, c, mat)
    b.cap(rings[0], path[0]["center"] + mathutils.Vector((0, 0.004, 0)), path[0]["w"], mat, flip=True)
    b.cap(rings[-1], path[-1]["center"] + mathutils.Vector((0, -0.004, 0)), path[-1]["w"], mat)

    # krk — vyplní přechod mezi trupem a hlavou
    uv_sphere(b, mathutils.Vector((0.0, -0.196, 0.237)), 0.044, 0.050, 0.050, 12,
              {"neck": 0.6, "head": 0.4}, mat, lat=7)
    b.color_fn = None


def build_leg(b: Builder, side: str, front: bool, mat: int, pad_mat: int) -> None:
    p = "F" if front else "H"
    names = [f"{p}{side}_upper", f"{p}{side}_lower", f"{p}{side}_foot"]
    pts = [bone_pt(names[0], 0), bone_pt(names[1], 0), bone_pt(names[2], 0), bone_pt(names[2], 1)]
    radii = [0.044, 0.033, 0.021, 0.010] if front else [0.052, 0.036, 0.021, 0.009]
    joints = [0.0, 0.36, 0.72, 1.0]

    # vyhlazená střednice nohy + plynulé poloměry
    ctrl = [(pts[i].x, pts[i].y, pts[i].z, radii[i]) for i in range(4)]
    samples = sample_catmull(ctrl, 6)
    b.color_fn = fur_leg_color
    path = []
    for i, (x, y, z, r) in enumerate(samples):
        t = i / (len(samples) - 1)
        center = mathutils.Vector((x, y, z))
        # orientace prstence kolmo na tečnu
        if i < len(samples) - 1:
            nxt = samples[i + 1]
            tangent = mathutils.Vector((nxt[0] - x, nxt[1] - y, nxt[2] - z))
        else:
            prev = samples[i - 1]
            tangent = mathutils.Vector((x - prev[0], y - prev[1], z - prev[2]))
        tangent.normalize()
        right = tangent.cross(mathutils.Vector((0.0, 1.0, 0.0)))
        if right.length < 1e-4:
            right = tangent.cross(mathutils.Vector((1.0, 0.0, 0.0)))
        right.normalize()
        up = right.cross(tangent).normalized()
        path.append({
            "center": center,
            "right": right,
            "up": up,
            "rx": r,
            "ry": r * 1.06,
            "w": chain_weights(t, names, joints, 0.14),
        })
    rings = [b.ring(s["center"], s["right"], s["up"], s["rx"], s["ry"], 14, s["w"]) for s in path]
    for a, c in zip(rings, rings[1:]):
        b.bridge(a, c, mat)
    b.cap(rings[0], path[0]["center"], path[0]["w"], mat, flip=True)
    b.cap(rings[-1], path[-1]["center"], path[-1]["w"], mat, flip=True)

    # tlapa: oválný polštář s prsty
    foot = pts[-1]
    w_foot = {names[-1]: 1.0}
    paw_center = foot + mathutils.Vector((0.0, -0.010, 0.008))
    uv_sphere(b, paw_center, 0.021, 0.030, 0.016, 14, w_foot, mat, lat=7)
    for k in (-1, 0, 1):
        uv_sphere(b, paw_center + mathutils.Vector((k * 0.011, -0.021, -0.005)),
                  0.008, 0.009, 0.008, 10, w_foot, mat, lat=6)
    # růžový polštářek zespodu (bílá barva = čistý materiál)
    b.color_fn = None
    pad = b.ring(paw_center + mathutils.Vector((0.0, -0.004, -0.013)),
                 mathutils.Vector((1, 0, 0)), mathutils.Vector((0, 1, 0)),
                 0.014, 0.020, 12, w_foot)
    b.cap(pad, paw_center + mathutils.Vector((0.0, -0.004, -0.017)), w_foot, pad_mat, flip=True)
    b.color_fn = None


def build_tail(b: Builder, mat: int) -> None:
    names = ["tail_%02d" % i for i in range(1, 6)]
    pts = [bone_pt(names[0], 0)] + [bone_pt(nm, 1) for nm in names]
    radii = [0.024, 0.021, 0.018, 0.015, 0.011, 0.006]
    joints = [0.0, 0.20, 0.41, 0.62, 0.83, 1.0]
    ctrl = [(pts[i].x, pts[i].y, pts[i].z, radii[i]) for i in range(6)]
    samples = sample_catmull(ctrl, 8)
    b.color_fn = fur_tail_color

    path = []
    for i, (x, y, z, r) in enumerate(samples):
        t = i / (len(samples) - 1)
        center = mathutils.Vector((x, y, z))
        if i < len(samples) - 1:
            nxt = samples[i + 1]
            tangent = mathutils.Vector((nxt[0] - x, nxt[1] - y, nxt[2] - z))
        else:
            prev = samples[i - 1]
            tangent = mathutils.Vector((x - prev[0], y - prev[1], z - prev[2]))
        tangent.normalize()
        right = tangent.cross(mathutils.Vector((0.0, 0.0, 1.0)))
        if right.length < 1e-4:
            right = tangent.cross(mathutils.Vector((0.0, 1.0, 0.0)))
        right.normalize()
        up = right.cross(tangent).normalized()
        path.append({
            "center": center, "right": right, "up": up,
            "rx": r, "ry": r * 1.03,
            "w": chain_weights(t, names, joints, 0.09),
        })
    rings = [b.ring(s["center"], s["right"], s["up"], s["rx"], s["ry"], 12, s["w"]) for s in path]
    for a, c in zip(rings, rings[1:]):
        b.bridge(a, c, mat)
    b.cap(rings[0], pts[0] + mathutils.Vector((0, -0.006, 0)), path[0]["w"], mat, flip=True)
    b.cap(rings[-1], pts[-1], path[-1]["w"], mat)
    b.color_fn = None


def build_head(b: Builder, mat: int, ear_mat: int) -> None:
    head_w = {"head": 1.0}
    neck_w = {"head": 0.35, "neck": 0.65}
    center = mathutils.Vector((0.0, -0.235, 0.253))
    right = mathutils.Vector((1.0, 0.0, 0.0))
    up = mathutils.Vector((0.0, 0.0, 1.0))
    # (dy, rx, rz, z_offset, weights)
    profile = [
        (0.052, 0.040, 0.040, 0.000, neck_w),
        (0.041, 0.050, 0.047, 0.001, {"head": 0.55, "neck": 0.45}),
        (0.030, 0.058, 0.054, 0.002, {"head": 0.75, "neck": 0.25}),
        (0.018, 0.066, 0.061, 0.002, head_w),
        (0.006, 0.073, 0.067, 0.002, head_w),
        (-0.006, 0.076, 0.069, 0.001, head_w),
        (-0.018, 0.077, 0.069, 0.000, head_w),
        (-0.029, 0.075, 0.067, -0.001, head_w),
        (-0.038, 0.071, 0.063, -0.002, head_w),
        (-0.047, 0.065, 0.058, -0.003, head_w),
        (-0.054, 0.058, 0.052, -0.005, head_w),
        (-0.061, 0.050, 0.045, -0.006, head_w),
        (-0.066, 0.042, 0.038, -0.007, head_w),
    ]
    b.color_fn = fur_head_color
    rings = [b.ring(center + mathutils.Vector((0, dy, dz)), right, up, rx, rz, 22, w, 2.15)
             for (dy, rx, rz, dz, w) in profile]
    for a, c in zip(rings, rings[1:]):
        b.bridge(a, c, mat)
    b.cap(rings[0], center + mathutils.Vector((0, 0.056, 0)), neck_w, mat, flip=True)
    b.cap(rings[-1], center + mathutils.Vector((0, -0.071, -0.007)), head_w, mat)

    # lícní polštářky (vousky) a brada
    for sx in (1.0, -1.0):
        uv_sphere(b, mathutils.Vector((sx * 0.018, -0.303, 0.237)),
                  0.016, 0.009, 0.009, 10, head_w, mat, lat=5)
    uv_sphere(b, mathutils.Vector((0.0, -0.301, 0.216)), 0.016, 0.009, 0.009, 10, head_w, mat, lat=5)
    # hřbet nosu — spojuje čumák s čelem
    uv_sphere(b, mathutils.Vector((0.0, -0.292, 0.258)), 0.012, 0.020, 0.010, 10, head_w, mat, lat=5)

    # uši — ploché trojúhelníky s vnitřní růžovou plochou
    for side, sx in (("L", 1.0), ("R", -1.0)):
        base = mathutils.Vector((sx * 0.040, -0.212, 0.288))
        tip = mathutils.Vector((sx * 0.070, -0.242, 0.378))
        w = {f"ear_{side}": 0.9, "head": 0.1}
        d = (tip - base).normalized()
        right_e = d.cross(mathutils.Vector((0.0, 1.0, 0.0))).normalized()
        front = mathutils.Vector((0.0, -1.0, 0.0))
        up_e = right_e.cross(d).normalized()
        if up_e.dot(front) < 0:
            up_e = -up_e
        rings_e = []
        for u, rw, rt in ((0.0, 0.048, 0.018), (0.55, 0.034, 0.012), (1.0, 0.004, 0.004)):
            c = base + d * ((tip - base).length * u)
            rings_e.append(b.ring(c, right_e, up_e, rw, rt, 10, w))
        for a, c in zip(rings_e, rings_e[1:]):
            b.bridge(a, c, mat)
        b.cap(rings_e[0], base, w, mat, flip=True)
        b.cap(rings_e[-1], tip, w, mat)
        # vnitřní ucho — plochý klín na přední straně (bílá = bez vlivu barvy srsti)
        inner_base_l = base + right_e * 0.027 + up_e * 0.006 - front * 0.002
        inner_base_r = base - right_e * 0.027 + up_e * 0.006 - front * 0.002
        inner_tip = base + d * ((tip - base).length * 0.80) + up_e * 0.004 - front * 0.004
        white = (1.0, 1.0, 1.0)
        vi = [b.vert(inner_base_l, w, white), b.vert(inner_base_r, w, white), b.vert(inner_tip, w, white)]
        b.face((vi[0], vi[1], vi[2]), ear_mat)
        b.face((vi[2], vi[1], vi[0]), ear_mat)
    b.color_fn = None


def build_details(b: Builder, fur_mat: int, eye_mat: int, pupil_mat: int,
                  nose_mat: int, pad_mat: int) -> None:
    head_w = {"head": 1.0}
    # oči — mandlové, dopředu, se svislou zornicí
    for sx in (1.0, -1.0):
        c = mathutils.Vector((sx * 0.034, -0.289, 0.266))
        uv_sphere(b, c, 0.018, 0.012, 0.016, 14, head_w, eye_mat, lat=7)
        uv_sphere(b, c + mathutils.Vector((sx * 0.002, -0.0115, 0.0)),
                  0.0034, 0.0026, 0.0125, 10, head_w, pupil_mat, lat=6)

    # nos
    uv_sphere(b, mathutils.Vector((0.0, -0.323, 0.244)), 0.008, 0.004, 0.0055,
              10, head_w, nose_mat, lat=6)

    # fousy
    for sx in (1.0, -1.0):
        for k, (dy, dz, spread) in enumerate([(-0.002, 0.011, 0.075), (0.002, 0.001, 0.085), (0.006, -0.009, 0.070)]):
            base = mathutils.Vector((sx * 0.027, -0.310 + dy, 0.240 + dz))
            tip = base + mathutils.Vector((sx * spread, -0.020, 0.014 * (k - 1)))
            d = (tip - base).normalized()
            right = d.cross(mathutils.Vector((0, 0, 1))).normalized()
            up = right.cross(d).normalized()
            ring = b.ring(base, right, up, 0.0016, 0.0016, 4, head_w)
            b.cap(ring, tip, head_w, fur_mat)
            b.cap(ring, base, head_w, fur_mat, flip=True)



# ---------------------------------------------------------------------------
# materiály
# ---------------------------------------------------------------------------

def make_mat(name, color, rough=0.62, emission=None, strength=0.0, vertex_color=False):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    if vertex_color:
        bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        attr = m.node_tree.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        attr.location = (-320, 240)
        m.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def build_materials():
    return [
        make_mat("Cat_Fur", (1.0, 1.0, 1.0), rough=0.88, vertex_color=True),
        make_mat("Cat_EarInner", (0.38, 0.16, 0.17), rough=0.9),
        make_mat("Cat_Eye", (0.16, 0.55, 0.34), rough=0.12, emission=(0.35, 0.95, 0.55), strength=0.9),
        make_mat("Cat_Pupil", (0.01, 0.015, 0.012), rough=0.25),
        make_mat("Cat_Nose", (0.36, 0.17, 0.19), rough=0.5),
        make_mat("Cat_Pad", (0.32, 0.16, 0.18), rough=0.75),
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
    M_FUR, M_EAR, M_EYE, M_PUPIL, M_NOSE, M_PAD = range(6)

    b = Builder()
    build_body(b, M_FUR)
    build_head(b, M_FUR, M_EAR)
    for side in ("L", "R"):
        build_leg(b, side, True, M_FUR, M_PAD)
        build_leg(b, side, False, M_FUR, M_PAD)
    build_tail(b, M_FUR)
    build_details(b, M_FUR, M_EYE, M_PUPIL, M_NOSE, M_PAD)

    me = bpy.data.meshes.new("CatMesh")
    me.from_pydata(b.verts, [], b.faces)
    for m in mats:
        me.materials.append(m)
    for poly, mi in zip(me.polygons, b.mats):
        poly.material_index = mi
    before = len(me.polygons)
    me.validate(verbose=False)
    if len(me.polygons) != before:
        R.log("validate odstranil %d polygonů" % (before - len(me.polygons)))
    me.update()

    # tabby pattern z vertex colors (glTF COLOR_0); CORNER funguje ve Workbench i EEVEE
    ca = me.color_attributes.new(name="Col", type='FLOAT_COLOR', domain='CORNER')
    flat = []
    for loop in me.loops:
        flat.extend(b.colors[loop.vertex_index])
    ca.data.foreach_set("color", flat)
    me.color_attributes.active_color = ca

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
