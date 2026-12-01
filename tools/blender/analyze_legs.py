"""Detailní rozbor pro umístění kostí: profily nohou, ocas, hlava."""
import bpy
import mathutils

obj = bpy.data.objects["Cat"]
mw = obj.matrix_world
V = [mw @ v.co for v in obj.data.vertices]


def band_report(title, sel, axis, lo, hi, step):
    print("===", title)
    b = lo
    while b < hi:
        s = [v for v in sel if b <= v[axis] < b + step]
        if s:
            print("  %6.3f..%6.3f n=%4d  x[%6.3f..%6.3f] y[%6.3f..%6.3f] z[%6.3f..%6.3f]" % (
                b, b + step, len(s),
                min(v[0] for v in s), max(v[0] for v in s),
                min(v[1] for v in s), max(v[1] for v in s),
                min(v[2] for v in s), max(v[2] for v in s)))
        b += step


# leva zadni noha: x>0.03, y v rozsahu, z<0.17
LH = [v for v in V if v[0] > 0.03 and -0.02 < v[1] < 0.26 and v[2] < 0.17]
band_report("LEFT HIND leg by Z", LH, 2, 0.0, 0.17, 0.01)
band_report("LEFT HIND leg by Y", LH, 1, -0.02, 0.26, 0.01)

# leva predni noha
LF = [v for v in V if v[0] > 0.03 and -0.16 < v[1] < -0.10 and v[2] < 0.17]
band_report("LEFT FRONT leg by Z", LF, 2, 0.0, 0.17, 0.01)

# ocas: x>0.015, y>0.115
T = [v for v in V if v[1] > 0.115 and v[0] > 0.0]
band_report("TAIL by Y", T, 1, 0.11, 0.34, 0.01)

# torzo bez nohou
B = [v for v in V if v[2] > 0.12 and -0.18 < v[1] < 0.12]
band_report("TORSO by Y", B, 1, -0.18, 0.12, 0.02)

# hlava
H = [v for v in V if v[1] < -0.16]
band_report("HEAD by Y", H, 1, -0.28, -0.16, 0.01)

print("=== PELVIS / HIP joints guess: highest z at x clusters near y 0.06..0.12")
for xlo in (0.0, 0.03, 0.05):
    s = [v for v in V if v[0] > xlo and 0.04 < v[1] < 0.13 and 0.1 < v[2] < 0.2]
    if s:
        print(" x>%.2f n=%d, xmean=%.3f ymean=%.3f zmean=%.3f" % (
            xlo, len(s), sum(v[0] for v in s) / len(s), sum(v[1] for v in s) / len(s),
            sum(v[2] for v in s) / len(s)))
