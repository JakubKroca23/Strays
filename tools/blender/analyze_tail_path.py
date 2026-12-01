"""Extrakce střednice ocasu: Dijkstra po povrchu od špičky."""
import bpy
import mathutils
import heapq

obj = bpy.data.objects["Cat"]
mw = obj.matrix_world
me = obj.data
V = [mw @ v.co for v in me.vertices]

# seed = nejvyšší vrchol v ocasní oblasti (špička)
cand = [i for i, v in enumerate(V) if v[1] > 0.10 and v[2] > 0.30]
seed = max(cand, key=lambda i: V[i][2] - 0.0 * 1)
print("seed", seed, V[seed])

adj = [[] for _ in V]
for e in me.edges:
    a, b = e.vertices
    w = (V[a] - V[b]).length
    adj[a].append((b, w))
    adj[b].append((a, w))

INF = 1e9
dist = [INF] * len(V)
dist[seed] = 0.0
pq = [(0.0, seed)]
while pq:
    d, i = heapq.heappop(pq)
    if d > dist[i]:
        continue
    for j, w in adj[i]:
        nd = d + w
        if nd < dist[j]:
            dist[j] = nd
            heapq.heappush(pq, (nd, j))

touched = [(dist[i], i) for i in range(len(V)) if dist[i] < 0.6]
print("touched", len(touched))
BIN = 0.02
bins = {}
for d, i in touched:
    k = int(d / BIN)
    bins.setdefault(k, []).append(i)
for k in sorted(bins):
    idx = bins[k]
    c = mathutils.Vector((0, 0, 0))
    for i in idx:
        c += V[i]
    c /= len(idx)
    print("d=%.3f n=%3d centroid=(%6.3f,%6.3f,%6.3f)" % (
        k * BIN, len(idx), c.x, c.y, c.z))
