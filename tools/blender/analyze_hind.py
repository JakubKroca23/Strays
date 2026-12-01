"""Kompaktní XZ mapy zadní levé nohy (x 0..0.12) po 5 mm."""
import bpy
import mathutils

obj = bpy.data.objects["Cat"]
mw = obj.matrix_world
V = [mw @ v.co for v in obj.data.vertices]
V = [v for v in V if v[0] >= 0.0]

RES = 0.005
X0, X1 = 0.0, 0.12
Z0, Z1 = 0.0, 0.22
NX = int((X1 - X0) / RES)
NZ = int((Z1 - Z0) / RES)

print("x axis: 0.00 ... 0.12 (24 cols), z axis 0.00..0.22 (44 rows)")
for yy in [i * 0.01 for i in range(-1, 25)]:
    s = [v for v in V if yy <= v[1] < yy + 0.01]
    grid = [[' '] * NX for _ in range(NZ)]
    for v in s:
        ix = int((v[0] - X0) / RES)
        iz = int((v[2] - Z0) / RES)
        if 0 <= ix < NX and 0 <= iz < NZ:
            grid[iz][ix] = '#'
    print("y=%.2f" % yy)
    for iz in range(NZ - 1, -1, -1):
        row = "".join(grid[iz])
        if row.strip():
            print("  z=%.2f %s" % (Z0 + iz * RES, row))
