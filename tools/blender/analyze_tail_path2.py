"""Střednice ocasu: Dijkstra od špičky, zpětná cesta, posun po normále."""
import bpy
import mathutils
import heapq

obj = bpy.data.objects["Cat"]
mw = obj.matrix_world
nrm = obj.matrix_world.to_3x3().inverted().transposed()
me = obj.data
V = [mw @ v.co for v in me.vertices]
N = [(nrm @ v.normal).normalized() for v in me.vertices]

adj = [[] for _ in V]
for e in me.edges:
    a, b = e.vertices
    w = (V[a] - V[b]).length
    adj[a].append((b, w))
    adj[b].append((a, w))


def dijkstra(seed):
    INF = 1e9
    dist = [INF] * len(V)
    par = [-1] * len(V)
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
                par[j] = i
                heapq.heappush(pq, (nd, j))
    return dist, par


# špička ocasu: nejblíž k (0.082, 0.100, 0.315)
hint = mathutils.Vector((0.082, 0.100, 0.315))
tip = min(range(len(V)), key=lambda i: (V[i] - hint).length)
print("tip", tip, V[tip])
dist, par = dijkstra(tip)
# konec ocasu = nejbližší vrchol u báze ocasu (0.02, 0.14, 0.19) —— cestu bereme z tipu
base_hint = mathutils.Vector((0.015, 0.145, 0.185))
bi = min(range(len(V)), key=lambda i: (V[i] - base_hint).length)
print("base vertex", bi, V[bi], "dist=", dist[bi])

chain = []
i = bi
while i != -1:
    chain.append(i)
    i = par[i]
chain.reverse()
print("chain len", len(chain), "arc", dist[bi])
pts = []
acc = 0.0
prev = None
for i in chain:
    if prev is not None:
        acc += (V[i] - V[prev]).length
    prev = i
    pts.append((acc, i))

STEP = 0.03
samples = []
target = 0.0
k = 0
while target <= acc + 1e-6:
    while k < len(pts) - 1 and pts[k][0] < target:
        k += 1
    _, i = pts[min(k, len(pts) - 1)]
    c = V[i] - N[i] * 0.018
    samples.append((target, c))
    target += STEP
print("=== CENTERLINE (posunuto po normále o 18 mm) ===")
for s, c in samples:
    print("s=%.3f  (%.3f, %.3f, %.3f)" % (s, c.x, c.y, c.z))
