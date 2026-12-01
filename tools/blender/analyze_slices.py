"""ASCII mapy řezů XZ pro orientaci v geometrii (ocas vs nohy)."""
import bpy
import mathutils

obj = bpy.data.objects["Cat"]
mw = obj.matrix_world
V = [mw @ v.co for v in obj.data.vertices]

RES = 0.01


def ascii_slice(y0, y1):
    s = [v for v in V if y0 <= v[1] < y1]
    print("=== Y %.3f..%.3f  n=%d" % (y0, y1, len(s)))
    if not s:
        return
    xs = [v[0] for v in s]
    zs = [v[2] for v in s]
    x0, x1 = -0.18, 0.18
    z0, z1 = 0.0, 0.42
    nx = int((x1 - x0) / RES)
    nz = int((z1 - z0) / RES)
    grid = [[' '] * nx for _ in range(nz)]
    for v in s:
        ix = int((v[0] - x0) / RES)
        iz = int((v[2] - z0) / RES)
        if 0 <= ix < nx and 0 <= iz < nz:
            grid[iz][ix] = '#'
    for iz in range(nz - 1, -1, -1):
        z = z0 + iz * RES
        if iz % 2 == 0:
            print("z=%.2f |%s|" % (z, "".join(grid[iz])))
    print("        " + "".join("|" if (int((x - x0) / RES) % 10 == 0) else " "
                              for x in [x0 + i * RES for i in range(nx)]))
    print("        x=-0.18" + " " * 26 + "x=0" + " " * 27 + "x=+0.18")


for yy in (0.02, 0.08, 0.12, 0.15, 0.18, 0.21, 0.24, 0.27, 0.30, 0.32):
    ascii_slice(yy, yy + 0.02)
