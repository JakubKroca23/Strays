"""XZ mapy ocasní oblasti po 2 cm v Y."""
import bpy
import mathutils

obj = bpy.data.objects["Cat"]
mw = obj.matrix_world
V = [mw @ v.co for v in obj.data.vertices]
V = [v for v in V if v[0] > 0.005 and v[2] > 0.14 and v[1] > 0.09]

RES = 0.005
X0, X1 = 0.0, 0.18
Z0, Z1 = 0.14, 0.40
NX = int((X1 - X0) / RES)
NZ = int((Z1 - Z0) / RES)
print("cols: x 0.00 -> 0.18 ; rows z 0.14 -> 0.40")
for i in range(0, 13):
    yy = 0.09 + i * 0.02
    s = [v for v in V if yy <= v[1] < yy + 0.02]
    grid = [[' '] * NX for _ in range(NZ)]
    for v in s:
        ix = int((v[0] - X0) / RES)
        iz = int((v[2] - Z0) / RES)
        if 0 <= ix < NX and 0 <= iz < NZ:
            grid[iz][ix] = '#'
    print("y=%.2f..%.2f" % (yy, yy + 0.02))
    for iz in range(NZ - 1, -1, -1):
        row = "".join(grid[iz])
        if row.strip():
            print("  z=%.2f %s" % (Z0 + iz * RES, row))
