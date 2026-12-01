"""Střednice nohou (geodetické biny od tlapky)."""
import bpy
import mathutils
import heapq
import sys

obj = bpy.data.objects["Cat"]
mw = obj.matrix_world
me = obj.data
V = [mw @ v.co for v in me.vertices]

adj = [[] for _ in V]
for e in me.edges:
    a, b = e.vertices
    w = (V[a] - V[b]).length
    adj[a].append((b, w))
    adj[b].append((a, w))


def dijkstra(seed):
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
    return dist


def report(label, hint, limit, binw=0.015):
    seed = min(range(len(V)), key=lambda i: (V[i] - mathutils.Vector(hint)).length)
    dist = dijkstra(seed)
    bins = {}
    for i, d in enumerate(dist):
        if d < limit:
            bins.setdefault(int(d / binw), []).append(i)
    print("=== %s seed %s %s" % (label, seed, tuple(round(x, 3) for x in V[seed])))
    for k in sorted(bins):
        idx = bins[k]
        c = mathutils.Vector((0, 0, 0))
        for i in idx:
            c += V[i]
        c /= len(idx)
        print("  d=%.3f n=%3d  (%.3f, %.3f, %.3f)" % (k * binw, len(idx), c.x, c.y, c.z))


report("LEFT HIND", (0.078, -0.008, 0.012), 0.30)
report("LEFT FRONT", (0.050, -0.148, 0.014), 0.30)
