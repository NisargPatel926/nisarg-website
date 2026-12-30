"""
Models the floating island and writes public/island.bin.gz for the site.

    pip install bpy numpy && python blender/island.py

Everything is generated: a round island split into four seasons by rivers that leave a central pond and
spill over the edge. Blender bakes the soft shadowing (ambient occlusion) into the vertices; the site
colours it live, picking each pixel from the hand-made ramps in src/components/island/ramps.ts.

Axes here are Blender's (z up, the camera stands at -y). The writer swaps them to three.js (y up).
"""
import gzip, json, math, os, random
import numpy as np

random.seed(5)
rs = np.random.RandomState(5)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "island.bin.gz")

# ---- ramps: the order matters, ramps.ts has the colours -------------------------------------------------
RAMPS = ["springGrass", "summerGrass", "autumnGround", "snow", "path", "rock", "moss", "bark", "birch", "wood",
         "roof", "blossom", "oak", "gold", "orange", "red", "pine", "snowPine", "glow", "stone", "flower", "iron",
         "canvas", "letter", "deepGreen"]
R = {n: i for i, n in enumerate(RAMPS)}
SPRING, SUMMER, AUTUMN, WINTER = 0, 1, 2, 3  # same order as HEROES: about, experience, creative, contact

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
_w = [(rs.uniform(-1, 1), rs.uniform(-1, 1), rs.uniform(0, 6.28)) for _ in range(40)]
def wob(x, y, f, o=0, n=7):
    return sum(np.sin((x * a + y * b) * f * (1 + 0.35 * i) + p) for i, (a, b, p) in enumerate(_w[o:o + n])) / n

# ---- the island's plan -----------------------------------------------------------------------------------
C = np.array([0.0, 4.5])                       # the pond
RIVERS = [(196, 0.4), (274, 2.0), (-13, 4.1), (94, 5.0)]   # angle in degrees, meander phase
def edge_r(t):
    return 30 * (1 + 0.055 * np.sin(2 * t + 0.5) + 0.045 * np.sin(3 * t + 2) + 0.032 * np.sin(5 * t + 1) + 0.018 * np.sin(9 * t))
def meander(s, ph):
    return 1.7 * np.sin(s * 0.33 + ph) * ss(3, 9, s) + 0.5 * np.sin(s * 0.8 + ph * 2) * ss(3, 9, s)
def river(x, y, i):
    a, ph = RIVERS[i]; a = math.radians(a); dx, dy = x - C[0], y - C[1]
    s = dx * math.cos(a) + dy * math.sin(a); n = -dx * math.sin(a) + dy * math.cos(a) - meander(s, ph)
    return s, n
def water_d(x, y):
    """Distance to the nearest bank: positive on land, negative in the water."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    d = np.hypot((x - C[0]) * 0.86, y - C[1]) - 5.4 - 0.5 * np.sin(3 * np.arctan2(y - C[1], x - C[0]) + 1)
    for i in range(4):
        s, n = river(x, y, i)
        d = np.minimum(d, np.where(s > 0, np.abs(n) - (1.35 + 0.028 * np.clip(s, 0, 40)), 99))
    return d
def region(x, y):
    """Which season a point belongs to, following the rivers' own bends."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    side = []
    for i in range(4):
        s, n = river(x, y, i); r = np.hypot(x - C[0], y - C[1]); a = np.arctan2(y - C[1], x - C[0])
        side.append(np.mod(a - math.radians(RIVERS[i][0]) - np.arctan2(meander(r, RIVERS[i][1]), np.maximum(r, 1)), 2 * math.pi))
    k = np.argmin(np.stack(side), 0)            # last river passed going counter-clockwise
    return np.array([AUTUMN, SUMMER, SPRING, WINTER])[k]
def rim(x, y):
    return edge_r(np.arctan2(y, x)) - np.hypot(x, y)
def height(x, y):
    d = water_d(x, y); g = region(x, y)
    up = 0.95 + 0.5 * wob(x, y, 0.3) + 0.12 * wob(x, y, 1.3, 12) + np.where(g == WINTER, 0.55, 0) * ss(0, 5, d)
    return -1.1 + ss(-1.1, 1.0, d) * (up + 1.1)
g1 = lambda f, x, y: float(f(np.array([float(x)]), np.array([float(y)]))[0])

# ---- mesh building ----------------------------------------------------------------------------------------
class Mesh:
    """Triangles with a ramp, a shade offset (128 = none), a season and how much the wind moves them."""
    def __init__(self): self.p, self.n, self.d, self.t, self.k = [], [], [], [], 0
    def add(self, P, Q, ramp, shade=128, reg=4, sway=0, N=None, flat=False):
        P = np.asarray(P, float); Q = np.asarray(Q, int)
        T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]) if Q.shape[1] == 4 else Q
        col = [np.broadcast_to(np.asarray(v), (len(P),)) for v in (ramp, shade, reg, sway)]
        if flat:
            i = T.ravel(); P = P[i]; col = [c[i] for c in col]; T = np.arange(len(i)).reshape(-1, 3); N = None if N is None else N[i]
        if N is None:
            fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P)
            for j in range(3): np.add.at(N, T[:, j], fn)
        N = N / np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
        self.p.append(P); self.n.append(N); self.d.append(np.stack(col, 1).astype(float)); self.t.append(T + self.k); self.k += len(P)
        return self
    def done(self): return [np.concatenate(v) for v in (self.p, self.n, self.d, self.t)]
def tube(P, Rd, seg, flare=0.0):
    P = np.asarray(P, float); n = len(P); D = np.gradient(P, axis=0); D /= np.linalg.norm(D, axis=1)[:, None]
    U = np.cross(D, [0.02, 1, 0.03]); U /= np.linalg.norm(U, axis=1)[:, None]; W = np.cross(D, U); t = np.arange(seg) * 2 * np.pi / seg
    r = np.asarray(Rd, float)[:, None] * np.ones(seg)
    if flare: r = r * (1 + flare * np.exp(-np.maximum(P[:, 2:3], 0) * 2.2) * (0.6 + 0.4 * np.sin(4 * t)))
    V = P[:, None] + U[:, None] * (np.cos(t) * r)[..., None] + W[:, None] * (np.sin(t) * r)[..., None]
    i = np.arange(n - 1)[:, None] * seg; k = np.arange(seg); k2 = (k + 1) % seg
    return V.reshape(-1, 3), np.stack([i + k, i + k2, i + seg + k2, i + seg + k], -1).reshape(-1, 4)
CUBE = np.array([(x, y, z) for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)])
CQ = np.array([(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
def rot(P, rx=0, ry=0, rz=0):
    P = np.asarray(P, float)
    for a, (i, j) in ((rx, (1, 2)), (ry, (2, 0)), (rz, (0, 1))):
        c, s = math.cos(a), math.sin(a); Q = P.copy(); Q[:, i] = P[:, i] * c - P[:, j] * s; Q[:, j] = P[:, i] * s + P[:, j] * c; P = Q
    return P

# ---- trees: a trunk, limbs, and lobes of leaves whose normals follow the lobe, so each clump shades as one ---
def leaves(M, c, r, n, size, ramp, squash=0.8, droop=0.0, bias=0.0):
    d = rs.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; q = rs.uniform(0.62, 1.05, n)
    p = c + d * (r * q)[:, None] * [1, 1, squash]; p[:, 2] -= rs.exponential(droop, n) if droop else 0
    f = d + rs.normal(size=(n, 3)) * 0.5; f /= np.linalg.norm(f, axis=1)[:, None]
    a = np.cross(f, rs.normal(size=(n, 3))); a /= np.linalg.norm(a, axis=1)[:, None]; b = np.cross(f, a); s = (size * rs.uniform(0.75, 1.3, n))[:, None]
    P = np.stack([p - a * s, p + b * s * 0.62 - a * s * .1, p + a * s, p - b * s * 0.62 - a * s * .1], 1).reshape(-1, 3)
    N = np.repeat(d * [1, 1, 1.15] + [0, 0, 0.12], 4, 0)
    sh = 128 + bias + (q - 0.85) * 120 + rs.uniform(-16, 16, n)
    M.add(P, np.arange(4 * n).reshape(-1, 4), ramp, np.repeat(np.clip(sh, 0, 255), 4), 4, 200, N)
def broadleaf(kind, sd):
    k = dict(oak=(6.4, .34, 2.25, 1.85, 4.5, 13, 1.25, .30, 'bark', 'oak'), maple=(6.2, .30, 2.1, 1.9, 4.3, 12, 1.2, .30, 'bark', 'gold'), cherry=(4.8, .27, 2.35, 1.1, 3.75, 13, 1.05, .20, 'bark', 'blossom'))[kind]
    H, r0, cr, ch, cz, nl, lr, lf, bk, lv = k; M = Mesh(); t = np.linspace(0, 1, 9); lx, ly = rs.uniform(-.5, .5, 2)
    P = np.stack([lx * t + .2 * np.sin(4 * t + sd) * t, ly * t + .15 * np.sin(3 * t + sd) * t, -.4 + H * .78 * t], 1)
    V, Q = tube(P, r0 * (1 - .72 * t), 7, 1.1); M.add(V, Q, R[bk], 128, 4, 0)
    for i in range(nl):
        a = i * 2.399 + sd; u = (i + .5) / nl; z = 1 - 1.9 * u; rr = math.sqrt(max(0, 1 - z * z)); q = rs.uniform(.62, 1)
        c = np.array([lx * .7 + math.cos(a) * rr * cr * q, ly * .7 + math.sin(a) * rr * cr * q, cz + z * ch * q])
        b0 = P[4] if c[2] < cz else P[6]; m = (b0 + c) / 2 + [0, 0, .2]; V, Q = tube([b0, m, c], [r0 * .4, r0 * .28, r0 * .1], 4); M.add(V, Q, R[bk], 118, 4, 20)
        leaves(M, c, lr * rs.uniform(.85, 1.15), 112 if kind != 'cherry' else 130, lf * .72, R[lv], .82, 0, z * 14)
    return M.done()
def conifer(sd, snowy):
    M = Mesh(); H = rs.uniform(5.6, 7.4); V, Q = tube([(0, 0, -.4), (0, 0, 1.7)], [.2, .16], 6); M.add(V, Q, R['bark']); V, Q = tube([(0, 0, 1.6), (0, 0, H * .97)], [.17, .03], 5); M.add(V, Q, R['snowPine' if snowy else 'pine'], 84); T = 9
    for i in range(T):
        u = i / (T - 1); z = .9 + (H - 1.2) * u; L = (1.75 * (1 - u) ** .9 + .22); nb = 11 - i // 2; ph = i * .9 + sd
        for b in range(nb):
            a = b * 2 * math.pi / nb + ph + rs.uniform(-.1, .1); d = np.array([math.cos(a), math.sin(a), 0]); s = np.array([-d[1], d[0], 0]); w = math.pi * L / nb * 1.25
            p0 = np.array([0, 0, z + .62]); p1 = p0 + d * L * .62 + [0, 0, -.52 * L - .1]; tip = p0 + d * L * rs.uniform(.95, 1.1) + [0, 0, -.62 * L - .22]
            nm = d * .8 + [0, 0, .75]
            M.add([p0, p1 - s * w * .55, tip, p1 + s * w * .55], [(0, 1, 2, 3)], R['snowPine' if snowy else 'pine'], np.array([150, 120, 92 if not snowy else 70, 120]) + rs.uniform(-10, 10), 4, 70, np.tile(nm, (4, 1)))
    return M.done()
def bush(ramp):
    M = Mesh()
    for c, r in (((0, 0, .35), .62), ((.45, .15, .28), .45), ((-.4, -.1, .28), .48)): leaves(M, np.array(c), r, 46, .19, R[ramp], .8)
    return M.done()
def tuft(ramp, n=5, h=.42):
    M = Mesh()
    for i in range(n):
        a = i * 2.4; d = np.array([math.cos(a), math.sin(a), 0]); s = np.array([-d[1], d[0], 0]); M.add([-s * .06, d * h * .5 + [0, 0, h * rs.uniform(.8, 1.2)], s * .06], [(0, 1, 2)], R[ramp], [110, 160, 110], 4, 160, np.tile([0, 0, 1.], (3, 1)))
    return M.done()
def flower():
    M = Mesh()
    for i in range(4):
        x, y = rs.uniform(-.35, .35, 2); h = rs.uniform(.22, .4); M.add([(x - .02, y, 0), (x + .02, y, 0), (x, y, h)], [(0, 1, 2)], R['springGrass'], 100, 4, 120, np.tile([0, 0, 1.], (3, 1)))
        M.add(np.array([(-.11, 0, 0), (0, -.11, 0), (.11, 0, 0), (0, .11, 0)]) + [x, y, h], [(0, 1, 2, 3)], R['flower'], 128 + rs.uniform(-50, 60), 4, 120, np.tile([0, 0, 1.], (4, 1)))
    return M.done()
def chunk():
    """A loose rock floating beside the island."""
    M = Mesh(); n = 6; P = []
    for z, r in ((.5, .62), (.32, 1), (-.45, .86), (-1.15, .5)):
        for j in range(n): a = j * math.pi / 3; q = r * rs.uniform(.8, 1.15); P.append((math.cos(a) * q, math.sin(a) * q, z + rs.uniform(-.08, .08)))
    P += [(0, 0, .55), (.1, 0, -1.9)]; Q = [((b + 1) * n + j, (b + 1) * n + (j + 1) % n, b * n + (j + 1) % n, b * n + j) for b in range(3) for j in range(n)]
    M.add(P, Q, R['rock'], 122, 5, 0, flat=True); M.add(P, [(j, (j + 1) % n, 24) for j in range(n)], R['summerGrass'], 128, 5, 0, flat=True); M.add(P, [(18 + (j + 1) % n, 18 + j, 25) for j in range(n)], R['rock'], 96, 5, 0, flat=True); return M.done()
VAR = [('oak', [broadleaf('oak', i) for i in range(2)]), ('maple', [broadleaf('maple', i + .5) for i in range(2)]), ('cherry', [broadleaf('cherry', i + .2) for i in range(2)]),
       ('pine', [conifer(i, False) for i in range(2)]), ('snowPine', [conifer(i, True) for i in range(2)]), ('bush', [bush('oak')]), ('tuft', [tuft('summerGrass')]), ('flower', [flower() for _ in range(2)]), ('chunk', [chunk() for _ in range(2)])]

# ---- landmarks and where the camera lands --------------------------------------------------------------------
LAND = {SPRING: (13.2, 13.2), SUMMER: (13.0, -9.2), AUTUMN: (-11.2, -9.4), WINTER: (-14.0, 12.4)}
def keep_clear(x, y):
    """Leave the landmark, and the camera's view of it, open."""
    for lx, ly in LAND.values():
        if math.hypot(x - lx, y - ly) < 3.3: return True
        if -9.5 < y - ly < 0 and abs(x - lx) < 3.2 + (ly - y) * .1: return True
    return False
I = []  # instances: variant, x, y, z, rotation, scale, ramp override (255 = none), season
def plant(var, x, y, s, ramp=255, z=None): I.append((var, x, y, g1(height, x, y) - .05 if z is None else z, random.uniform(0, 6.28), s, ramp, g1(region, x, y)))
def scatter(g, n, gap, pick, edge=1.7, bank=1.35, clear=True):
    pts = []
    for _ in range(9000):
        if len(pts) >= n: break
        a, r = random.uniform(0, 6.283), 30 * math.sqrt(random.random()); x, y = r * math.cos(a), r * math.sin(a)
        if g1(rim, x, y) < edge or g1(region, x, y) != g or g1(water_d, x, y) < bank or (clear and keep_clear(x, y)): continue
        if any((x - p) ** 2 + (y - q) ** 2 < gap * gap for p, q in pts) or any((x - i[1]) ** 2 + (y - i[2]) ** 2 < 1.4 for i in I if i[0] < 14): continue
        if g == WINTER and in_peaks(x, y): continue
        pts.append((x, y)); pick(x, y)
PEAKS = [(-23.5, 9.5, 4.0, 5.2), (-20.0, 16.6, 5.0, 8.4), (-13.8, 21.8, 5.2, 9.4), (-6.6, 25.0, 4.2, 6.6)]
in_peaks = lambda x, y: any(math.hypot(x - a, y - b) < r * .86 for a, b, r, _ in PEAKS)
idx = {}; flat = []
for name, vs in VAR: idx[name] = [len(flat) + i for i in range(len(vs))]; flat += vs
pk = lambda n: random.choice(idx[n])
scatter(AUTUMN, 36, 2.5, lambda x, y: plant(pk('maple'), x, y, random.uniform(.72, 1.02), R[random.choice(['gold', 'gold', 'orange', 'orange', 'red', 'red'])]))
scatter(SUMMER, 30, 2.35, lambda x, y: plant(pk('oak'), x, y, random.uniform(.70, 1.02), R[random.choice(['oak', 'oak', 'deepGreen'])]) if random.random() < .8 else plant(pk('pine'), x, y, random.uniform(.7, 1)))
scatter(SPRING, 20, 3.1, lambda x, y: plant(pk('cherry'), x, y, random.uniform(.78, 1.12)) if random.random() < .82 else plant(pk('oak'), x, y, random.uniform(.6, .8), R['springGrass']))
scatter(WINTER, 30, 2.1, lambda x, y: plant(pk('snowPine'), x, y, random.uniform(.55, 1.02)))
for g, n, rp in ((AUTUMN, 16, ['red', 'orange', 'gold']), (SUMMER, 14, ['oak', 'deepGreen']), (SPRING, 12, ['springGrass', 'blossom', 'oak']), (WINTER, 9, ['snow'])):
    scatter(g, n, 1.6, lambda x, y: plant(pk('bush'), x, y, random.uniform(.6, 1.1), R[random.choice(rp)]), .8, .5)
scatter(SPRING, 70, .8, lambda x, y: plant(pk('flower'), x, y, random.uniform(.9, 1.4)), .6, .3, False)
scatter(SUMMER, 30, .9, lambda x, y: plant(pk('flower'), x, y, random.uniform(.8, 1.2)), .6, .3, False)
for g, rp in ((SPRING, 'springGrass'), (SUMMER, 'summerGrass'), (AUTUMN, 'gold')): scatter(g, 120, .6, lambda x, y: plant(pk('tuft'), x, y, random.uniform(.8, 1.5), R[rp]), .5, .15, False)

# the open-air gallery beside the cabin: where it stands, which way it faces, and the lawn in front of it
GAL, GAL_H = (-19.4, -13.4), .05
def in_gallery(x, y):
    dx, dy = x - GAL[0], y - GAL[1]; return dx * math.cos(GAL_H) + dy * math.sin(GAL_H), -dx * math.sin(GAL_H) + dy * math.cos(GAL_H)
def cleared(v, x, y):
    lx, ly = in_gallery(x, y); low = v in idx['tuft'] + idx['flower']
    return (abs(lx) < (6.4 if low else 7.4) and (-4.0 if low else -4.4) < ly < (.5 if low else 2.3)) or (not low and abs(lx) < 6.3 and -14 < ly < 0)
I = [i for i in I if i[0] in idx['chunk'] or not cleared(i[0], i[1], i[2])]

for x, y, z, k in ((-34.5, -6, -5, 1.9), (-31, -13, -12, 1.0), (33.5, 3, -4, 1.7), (30, -13, -13, 2.3), (34.5, -7, -9, .9), (-22, -23, -16, 1.4), (11, -29, -17, 1.0), (24, -23, -19, 1.2), (-36.5, 3, -11, .8)): I.append((random.choice(idx['chunk']), x, y, z, random.uniform(0, 6.28), k, 255, 5))

# ---- the ground -----------------------------------------------------------------------------------------------
W = Mesh(); NR, NA = 78, 380; th = np.arange(NA) * 2 * np.pi / NA; q = (np.arange(NR + 1) / NR) ** .8
RR = q[:, None] * edge_r(th)[None]; X, Y = RR * np.cos(th), RR * np.sin(th); Z = height(X, Y); D = water_d(X, Y); G = region(X, Y)
Z -= np.where(D > .4, ss(1.0, 0, rim(X, Y)) * .35, 0)
gr = np.array([R['springGrass'], R['summerGrass'], R['autumnGround'], R['snow']])[G]
BR = []  # bridges: place, heading and length
for i, s in ((1, 11.5), (2, 13.5), (3, 11.0), (0, 13.0)):
    a, ph = RIVERS[i]; a = math.radians(a); n = float(meander(np.array(s), ph)); BR.append((C[0] + s * math.cos(a) - n * math.sin(a), C[1] + s * math.sin(a) + n * math.cos(a), a + math.pi / 2, i))
def seg_d(x, y, a, b):
    a, b = np.array(a), np.array(b); v = b - a; t = np.clip(((x - a[0]) * v[0] + (y - a[1]) * v[1]) / (v @ v), 0, 1); return np.hypot(x - a[0] - t * v[0], y - a[1] - t * v[1])
pd = np.full(X.shape, 99.0)
for bx, by, _, i in BR:
    for g in {0: (AUTUMN, WINTER), 1: (AUTUMN, SUMMER), 2: (SUMMER, SPRING), 3: (SPRING, WINTER)}[i]: pd = np.minimum(pd, seg_d(X, Y, (bx, by), (LAND[g][0], LAND[g][1] - 1.6)))
pd = np.minimum(pd, seg_d(X, Y, (LAND[AUTUMN][0] - .6, LAND[AUTUMN][1] - 2.6), (GAL[0] + 4.2, GAL[1] - 4.6))); pd = np.minimum(pd, seg_d(X, Y, (GAL[0] + 4.2, GAL[1] - 4.6), (GAL[0], GAL[1] - 4.7)))
path = (pd + .35 * wob(X, Y, 1.1, 20) < .62) & (D > .25)
gr = np.where(path & (G != WINTER), R['path'], gr); gr = np.where((D < .18) & (G != WINTER), R['path'], gr); gr = np.where(D < -.35, R['stone'], gr)
sh = 128 + 22 * wob(X, Y, .9, 6) + 12 * wob(X, Y, 3.1, 14) - np.where(path & (G == WINTER), 34, 0)
i = np.arange(NR)[:, None] * NA; k = np.arange(NA); k2 = (k + 1) % NA; Q = np.stack([i + k, i + NA + k, i + NA + k2, i + k2], -1).reshape(-1, 4)
W.add(np.stack([X, Y, Z], -1).reshape(-1, 3), Q, gr.ravel(), np.clip(sh, 0, 255).ravel(), G.ravel())
# turf hanging over the rim, with a ragged lower edge
rx, ry, rz = X[-1], Y[-1], Z[-1]; dn = (.75 + .55 * np.abs(np.sin(th * 41)) + .5 * np.abs(np.sin(th * 97 + 1))) * np.where(D[-1] < .1, .25, 1)
lip = np.concatenate([np.stack([rx, ry, rz], 1), np.stack([rx * 1.012, ry * 1.012, rz - dn * .5], 1), np.stack([rx * .985, ry * .985, rz - dn], 1)])
Q = np.concatenate([np.stack([k + o, k + o + NA, k2 + o + NA, k2 + o], 1) for o in (0, NA)]); W.add(lip, Q, np.tile(gr[-1], 3), np.repeat([128, 108, 80], NA), np.tile(G[-1], 3))

# ---- the rock underneath: tapering columns packed together, longest in the middle ------------------------------
def column(x, y, top, L, r, sides=6):
    a0 = rs.uniform(0, 6.28); lv = [0, .28, .62, .86]; sc = [1, 1.04, .72, .36]; P = []
    for l, s in zip(lv, sc):
        for j in range(sides): a = a0 + j * 2 * math.pi / sides; q = r * s * rs.uniform(.84, 1.12); P.append((x * (1 - l * .22) + math.cos(a) * q, y * (1 - l * .22) + math.sin(a) * q, top - L * l + rs.uniform(-.3, .3) * (l > 0)))
    P.append((x * .74, y * .74, top - L)); Q = [(b * sides + j, (b + 1) * sides + j, (b + 1) * sides + (j + 1) % sides, b * sides + (j + 1) % sides) for b in range(3) for j in range(sides)]
    T = [(3 * sides + j, 4 * sides, 3 * sides + (j + 1) % sides) for j in range(sides)]; P = np.array(P); sh = 168 + rs.uniform(-24, 24) - 40 * np.clip((top - P[:, 2]) / 18, 0, 1)
    rp = np.where((P[:, 2] > top - 1.6) & (rs.uniform(size=len(P)) < .35), R['moss'], R['rock']); W.add(P, Q, rp, sh, 4, 0, flat=True); W.add(P, T, R['rock'], sh, 4, 0, flat=True)
for j in range(76):
    a = j * 2 * math.pi / 76 + rs.uniform(-.02, .02); r = float(edge_r(a)); w = rs.uniform(1.25, 1.75); x, y = (r - w * .95) * math.cos(a), (r - w * .95) * math.sin(a)
    column(x, y, g1(height, x, y) - 1.0 if g1(water_d, x, y) < 1 else -.1, rs.uniform(7, 12) + 2.5 * math.sin(a * 5), w)
for j in range(150):
    a, q = rs.uniform(0, 6.28), math.sqrt(rs.uniform(0, 1)) * .9; r = float(edge_r(a)) * q; column(r * math.cos(a), r * math.sin(a), -1.3, (8 + 20 * (1 - q ** 1.9)) * rs.uniform(.7, 1.12), rs.uniform(1.7, 2.9))
for j in range(46):   # vines and roots
    a = rs.uniform(math.pi * .95, math.pi * 2.05); r = float(edge_r(a)) * 1.005; x, y = r * math.cos(a), r * math.sin(a)
    if g1(water_d, x * .97, y * .97) < 1: continue
    L = rs.uniform(2, 6.5); t = np.linspace(0, 1, 7); vine = j % 3; V, Q = tube(np.stack([x + .35 * np.sin(t * 5 + j) - .10 * x * t * (vine == 0), y + .3 * np.cos(t * 4 + j) - .1 * y * t * (vine == 0), .1 - L * t], 1), (.11 if vine else .16) * (1 - .8 * t), 4); W.add(V, Q, R['moss' if vine else 'bark'], 140, 4, 0)
    if vine: leaves(W, np.array([x, y, -L * .45]), .28, int(L * 7), .13, R['moss'], L * 1.7, 0)

# ---- snowy peaks along the back of winter ---------------------------------------------------------------------
for px, py, r, h in PEAKS:
    n, lv = 18, 7; P = []; base = g1(height, px, py) - .4; ph = rs.uniform(0, 6)
    for l in range(lv):
        u = l / lv
        for j in range(n): a = j * 2 * math.pi / n; ridge = 1 + .26 * math.cos(a * 5 + ph) * (1 - u) + rs.uniform(-.07, .07); q = r * (1 - u) ** 1.12 * ridge; P.append((px + math.cos(a) * q, py + math.sin(a) * q, base + h * u + rs.uniform(-.2, .2) * (l > 0)))
    P.append((px, py, base + h)); P = np.array(P); Q = [(b * n + j, b * n + (j + 1) % n, (b + 1) * n + (j + 1) % n, (b + 1) * n + j) for b in range(lv - 1) for j in range(n)]; T = [((lv - 1) * n + j, (lv - 1) * n + (j + 1) % n, lv * n) for j in range(n)]
    tri = np.concatenate([np.array(Q)[:, [0, 1, 2]], np.array(Q)[:, [0, 2, 3]], np.array(T)]); fn = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]); st = fn[:, 2] / np.linalg.norm(fn, axis=1); zc = (P[tri].mean(1)[:, 2] - base) / h
    rocky = (st < .52) & (zc < .72) & (rs.uniform(size=len(tri)) < .62)
    W.add(P, tri[~rocky], R['snow'], 122, WINTER, 0, flat=True); W.add(P, tri[rocky], R['stone'], 120, WINTER, 0, flat=True)

# ---- things people made ---------------------------------------------------------------------------------------
def box(p, s, ramp, reg, sh=128, o=(0, 0, 0), h=0.0, rx=0, ry=0): W.add(rot(rot(CUBE * np.array(s), rx, ry) + np.array(p), 0, 0, h) + np.array(o), CQ, R[ramp], sh, reg, 0, flat=True)
for bx, by, ang, i in BR:
    ln, n = 5.6, 15; reg = 4
    for j in range(n):
        u = (j / (n - 1) - .5) * 2; z = .95 * (1 - u * u); tl = math.atan(1.9 * u / (ln / 2)); o = (bx, by, .62); box((u * ln / 2, 0, z), (.34, 1.5, .1), 'wood', reg, 128 + (j % 2) * 18, o, ang, 0, tl)
        for s in (-.72, .72):
            if j % 3 == 1 or j in (0, n - 1): box((u * ln / 2, s, z + .42), (.11, .11, .84), 'wood', reg, 104, o, ang)
            if j < n - 1: box((u * ln / 2 + .2, s, z + .82), (.44, .1, .1), 'wood', reg, 150, o, ang, 0, tl)
def rocks(x, y, n, spread, ramp='stone', reg=4, s=(.18, .5)):
    for _ in range(n):
        a = rs.normal(size=(8, 3)); P = np.array([(math.cos(t) * c, math.sin(t) * c, z) for z, c in ((0, 1), (.45, .85), (.75, .4)) for t in np.arange(6) * math.pi / 3 + rs.uniform(0, 1)]); q = rs.uniform(*s); X_, Y_ = x + rs.uniform(-spread, spread), y + rs.uniform(-spread, spread)
        P = P * q * rs.uniform(.85, 1.15, P.shape) + [X_, Y_, g1(height, X_, Y_) - .05]; W.add(P, [(b * 6 + j, b * 6 + (j + 1) % 6, b * 6 + 6 + (j + 1) % 6, b * 6 + 6 + j) for b in range(2) for j in range(6)], R[ramp], 128, reg, 0, flat=True); W.add(P, [(12, 13, 14), (12, 14, 15), (12, 15, 16), (12, 16, 17)], R[ramp], 140, reg, 0, flat=True)
for _ in range(420):   # stones along the banks
    a, r = rs.uniform(0, 6.28), 30 * math.sqrt(rs.uniform()); x, y = r * math.cos(a), r * math.sin(a); d = g1(water_d, x, y)
    if -.9 < d < .35 and g1(rim, x, y) > .5 and min(math.hypot(x - b[0], y - b[1]) for b in BR) > 1.6: rocks(x, y, 1, .05, 'snow' if g1(region, x, y) == WINTER and rs.uniform() < .5 else 'stone')

def cabin(cx, cy, h=.42):
    o = (cx, cy, g1(height, cx, cy) - .1); g = AUTUMN; b = lambda p, s, r, sh=128, rx=0, ry=0: box(p, s, r, g, sh, o, h, rx, ry)
    b((0, 0, .2), (3.7, 2.9, .5), 'stone', 118)
    for j in range(7): b((0, 0, .55 + j * .24), (3.4 + .1 * (j % 2), 2.6 + .1 * (j % 2), .235), 'wood', 112 + 16 * (j % 2))
    for sx in (-1.68, 1.68): W.add(rot(np.array([(sx, -1.3, 2.2), (sx, 1.3, 2.2), (sx, 0, 3.75)]), 0, 0, h) + o, [(0, 1, 2) if sx < 0 else (0, 2, 1)], R['wood'], 122, g, 0, flat=True)
    a = math.atan2(1.75, 1.7)
    for s in (-1, 1):
        for j in range(5): u = (j + .5) / 5; b((0, s * 1.72 * (1 - u), 2.02 + 1.86 * u), (4.1, .56, .13), 'roof', 112 + 22 * (j % 2), s * -a); w = rs.uniform(.5, 1.5); b((rs.uniform(-1.6 + w / 2, 1.6 - w / 2) * (1 if j % 2 else -1), s * (1.72 * (1 - u) + .05), 2.08 + 1.86 * u), (w, .42, .12), 'moss' if j % 3 != 1 else 'roof', 128, s * -a)
    b((0, 0, 3.95), (4.15, .26, .2), 'wood', 140); b((1.05, .55, 3.9), (.62, .62, 1.9), 'stone', 124); b((1.05, .55, 4.9), (.78, .78, .2), 'stone', 145)
    b((-.75, -1.36, 1.05), (.72, .1, 1.35), 'bark', 120); b((-.75, -1.42, 1.0), (.56, .08, 1.18), 'wood', 90); b((-.53, -1.48, 1.0), (.08, .05, .08), 'glow', 200); b((-.75, -1.75, .35), (1.1, .5, .16), 'stone', 140); b((-.75, -2.1, .2), (1.3, .5, .16), 'stone', 140)
    for wx in (.65,): b((wx, -1.36, 1.35), (.95, .08, .8), 'bark', 110); b((wx, -1.41, 1.35), (.76, .06, .62), 'glow', 190); b((wx, -1.45, 1.35), (.06, .05, .64), 'bark', 110); b((wx, -1.45, 1.35), (.78, .05, .06), 'bark', 110)
    for wy in (-.1,): b((1.74, wy, 1.35), (.08, .9, .8), 'bark', 110); b((1.78, wy, 1.35), (.06, .7, .62), 'glow', 190); b((1.82, wy, 1.35), (.05, .06, .64), 'bark', 110)
    b((-1.74, 0, 1.35), (.08, .9, .8), 'bark', 110); b((-1.78, 0, 1.35), (.06, .7, .62), 'glow', 190);
    return rot(np.array([[1.05, .55, 5.05]]), 0, 0, h)[0] + o
SMOKE = cabin(*LAND[AUTUMN])
def easel(x, y):   # Creative: something half painted outside the cabin
    o = (x, y, g1(height, x, y)); b = lambda p, s, r, sh=128, rx=0, ry=0: box(p, s, r, AUTUMN, sh, o, -.35, rx, ry)
    b((-.35, 0, .7), (.07, .07, 1.5), 'wood', 150, 0, .14); b((.35, 0, .7), (.07, .07, 1.5), 'wood', 150, 0, -.14); b((0, .3, .65), (.07, .07, 1.5), 'wood', 130, .38); b((0, -.08, .72), (1.0, .14, .08), 'wood', 150)
    b((0, -.06, 1.2), (1.1, .07, .84), 'canvas', 170, -.1); b((-.2, -.13, 1.1), (.4, .03, .3), 'blossom', 130, -.1); b((.22, -.13, 1.05), (.36, .03, .22), 'oak', 130, -.1); b((.2, -.13, 1.4), (.2, .03, .2), 'glow', 150, -.1)
easel(LAND[AUTUMN][0] + 1.9, LAND[AUTUMN][1] - 3.1)
def camp(x, y):   # Experience: a base camp under the oaks
    z = g1(height, x, y); o = (x, y, z); g = SUMMER; h = -.35
    P = np.array([(-1.5, -1.3, 0), (1.5, -1.3, 0), (0, -1.3, 2.1), (-1.5, 1.4, 0), (1.5, 1.4, 0), (0, 1.4, 2.1)]); P = rot(P, 0, 0, h) + o; W.add(P, [(0, 2, 5, 3), (1, 4, 5, 2)], R['canvas'], 128, g, 0, flat=True); W.add(P, [(3, 5, 4)], R['canvas'], 96, g, 0, flat=True)
    F = rot(np.array([(-1.5, -1.28, 0), (-.28, -1.28, 0), (0, -1.28, 2.1), (.28, -1.28, 0), (1.5, -1.28, 0), (-.3, -1.0, 0), (.3, -1.0, 0), (0, -1.0, 2.0)]), 0, 0, h) + o; W.add(F, [(0, 1, 2), (3, 4, 2)], R['canvas'], 150, g, 0, flat=True); W.add(F, [(5, 6, 7)], R['bark'], 70, g, 0, flat=True)
    box((0, 0, 2.12), (.08, 3.1, .08), 'wood', g, 140, o, h)
    fx, fy = x - 1.3, y - 2.7; fz = g1(height, fx, fy)
    for j in range(8): a = j * math.pi / 4; rocks(fx + .62 * math.cos(a), fy + .62 * math.sin(a), 1, .02, 'stone', g, (.15, .2))
    for j in range(4): box((0, 0, .16), (.95, .14, .14), 'bark', g, 120, (fx, fy, fz), j * .8, 0, .15)
    for hh, w, sh_ in ((.95, .34, 150), (.65, .5, 210)):
        for a in (0, 1.05, 2.1): d = np.array([math.cos(a), math.sin(a), 0]) * w * .6; W.add(np.array([-d, d, [0, 0, hh]]) + [fx, fy, fz + .12], [(0, 1, 2)], R['glow'], sh_, g, 255, np.tile([0, 0, 1.], (3, 1)))
    for a, d in ((2.6, 1.7), (.2, 1.75)): V, Q = tube(rot(np.array([(-.75, 0, .24), (0, 0, .24), (.75, 0, .24)]), 0, 0, a + 1.57) + [fx + d * math.cos(a), fy + d * math.sin(a), fz], [.22, .23, .22], 7); W.add(V, Q, R['bark'], 140, g, 0)
    return np.array([fx, fy, fz + .5])
FIRE = camp(*LAND[SUMMER])
def bench(x, y):   # About: a bench under the blossoms
    o = (x, y, g1(height, x, y)); b = lambda p, s, r, sh=128, rx=0: box(p, s, r, SPRING, sh, o, .2, rx)
    for j in range(3): b((0, -.22 + j * .2, .62), (2.3, .16, .08), 'wood', 140 + j * 8)
    for j in range(3): b((0, .38 + j * .05, .86 + j * .22), (2.3, .07, .17), 'wood', 128 + j * 10, -.2)
    for sx in (-.95, .95): b((sx, -.18, .3), (.12, .12, .62), 'iron', 120); b((sx, .32, .55), (.12, .12, 1.3), 'iron', 120, -.12); b((sx, .02, .82), (.12, .7, .08), 'iron', 130)
    b((.55, -.02, .72), (.34, .24, .1), 'red', 130); b((.55, -.02, .79), (.3, .22, .05), 'letter', 160)
bench(*LAND[SPRING]); plant(pk('cherry'), LAND[SPRING][0] - 2.3, LAND[SPRING][1] + 1.7, 1.25); plant(pk('cherry'), LAND[SPRING][0] + 2.9, LAND[SPRING][1] + 1.2, 1.0)
def post(x, y):   # Contact: a letterbox and a lamp in the snow
    o = (x, y, g1(height, x, y)); g = WINTER; b = lambda p, s, r, sh=128, rx=0, ry=0: box(p, s, r, g, sh, o, .18, rx, ry)
    b((0, 0, .6), (.2, .2, 1.4), 'wood', 120); b((0, -.05, 1.52), (.86, 1.25, .5), 'red', 118); b((0, -.05, 1.86), (.74, 1.27, .26), 'red', 150); b((0, -.05, 2.03), (.82, 1.3, .14), 'snow', 150); b((0, -.7, 1.55), (.62, .05, .5), 'red', 88); b((0, -.74, 1.6), (.44, .05, .28), 'letter', 170); b((.5, -.1, 1.85), (.06, .1, .56), 'gold', 150); b((.5, -.3, 2.05), (.06, .4, .2), 'gold', 160)
    l = np.array((x - 1.9, y + .5, g1(height, x - 1.9, y + .5))); c = lambda p, s, r, sh=128: box(p, s, r, g, sh, l, .18); c((0, 0, 1.4), (.13, .13, 2.9), 'iron', 110); c((0, 0, .1), (.44, .44, .3), 'iron', 110); c((0, 0, 3.05), (.42, .42, .55), 'glow', 200); c((0, 0, 3.4), (.62, .62, .14), 'iron', 120); c((0, 0, 3.5), (.5, .5, .12), 'snow', 150)
    for sx in (-.2, .2):
        for sy in (-.2, .2): c((sx, sy, 3.05), (.06, .06, .58), 'iron', 100)
    return l + [0, 0, 3.05]
LAMP = post(*LAND[WINTER])
def fence(x, y, a, n):
    for j in range(n):
        px, py = x + math.cos(a) * j * 1.05, y + math.sin(a) * j * 1.05
        if g1(water_d, px, py) < .5 or g1(rim, px, py) < .5: continue
        o = (px, py, g1(height, px, py)); box((0, 0, .4), (.14, .14, .95), 'wood', AUTUMN, 110, o, a)
        if j < n - 1:
            for z in (.35, .65): box((.52, 0, z), (1.05, .07, .1), 'wood', AUTUMN, 140, o, a)
fence(LAND[AUTUMN][0] + 3.2, LAND[AUTUMN][1] + 1.6, .5, 4)

def gallery():
    """Creative: three timber walls under a shingled roof, on a deck, strung with lights. The page hangs the pictures."""
    g = AUTUMN; hs = [g1(height, GAL[0] + a, GAL[1] + b) for a in (-5, 0, 5) for b in (-3.4, 0)]; o = np.array([*GAL, max(hs) + .14])
    def b(p, s, r, sh=128, rx=0, ry=0, at=(0, 0), t=0.0): W.add(rot(rot(rot(CUBE * np.array(s), rx, ry) + np.array(p), 0, 0, t) + [*at, 0], 0, 0, GAL_H) + o, CQ, R[r], sh, g, 0, flat=True)
    for j in range(13): b((0, .35 - j * .3, -.06), (12.2 - .12 * (j % 2), .28, .12), 'wood', 134 + 14 * (j % 2))
    for x in (-5.8, -2.9, 0, 2.9, 5.8):
        for y in (-3.1, .2): b((x, y, -.7), (.3, .3, 1.2), 'bark', 120)
    b((0, -3.3, -.24), (12.1, .1, .26), 'bark', 112)
    for j in range(2): b((0, -3.62 - j * .34, -.2 - j * .16), (3.4, .36, .12), 'wood', 122 + 16 * j)
    A, wc, wl = math.radians(24), 3.9, 4.2; hx = wc / 2; ca, sa = math.cos(A), math.sin(A); slots = []
    walls = [((0, 0), 0.0, wc), ((-hx - ca * wl / 2, -sa * wl / 2), A, wl), ((hx + ca * wl / 2, -sa * wl / 2), -A, wl)]
    for at, t, w in walls:
        f = lambda p, s, r, sh=128, rx=0, ry=0: b(p, s, r, sh, rx, ry, at, t)
        for j in range(8): f((0, 0, .53 + j * .35), (w, .12, .345), 'letter', 92 + 8 * (j % 2))
        f((0, 0, .18), (w + .04, .2, .36), 'wood', 118); f((0, 0, 3.24), (w + .04, .2, .2), 'wood', 130)
        for x in (-w / 2, 0, w / 2): f((x, .12, 1.7), (.16, .14, 3.3), 'wood', 104)
        for j in range(3): f((0, -.42 + j * .36, 3.44 + j * .13), (w + .34, .42, .1), 'roof', 116 + 18 * (j % 2), .35)
        for x, j, k in ((-w * .3, 0, .42), (w * .22, 2, .6), (w * .36, 1, .3)): f((x, -.42 + j * .36, 3.475 + j * .13), (k, .3, .07), 'moss', 128, .35)
    for x in (-hx, hx): b((x, -.06, 1.75), (.22, .22, 3.5), 'wood', 138)
    for s in (-1, 1): b((s * (hx + ca * wl), -sa * wl - .02, 1.75), (.22, .22, 3.5), 'wood', 138)
    # lights strung from poles at the front of the deck
    P = [(-5.9, -3.15, 4.35), (-hx, -.5, 3.95), (hx, -.5, 3.95), (5.9, -3.15, 4.35)]
    for s in (0, 3): b((P[s][0], P[s][1], 2.1), (.14, .14, 4.4), 'wood', 112)
    for p, q, dip, n in ((P[0], P[1], .5, 7), (P[1], P[2], .38, 6), (P[2], P[3], .5, 7), (P[0], P[3], .9, 14)):
        p, q = np.array(p), np.array(q); u = np.linspace(0, 1, 13)[:, None]; L = p + (q - p) * u - np.array([0, 0, dip]) * 4 * u * (1 - u); V, Q = tube(rot(L, 0, 0, GAL_H) + o, np.full(13, .018), 3); W.add(V, Q, R['iron'], 128, g, 0)
        for j in range(1, n): v = j / n; c = p + (q - p) * v - np.array([0, 0, dip]) * 4 * v * (1 - v); b(c - [0, 0, .06], (.05, .05, .08), 'iron', 120); b(c - [0, 0, .16], (.13, .13, .16), 'glow', 178)
    # a bench to look from, pots by the corners, paints left out
    b((0, -2.55, .44), (2.1, .46, .1), 'wood', 150)
    for x in (-.85, .85): b((x, -2.55, .2), (.12, .38, .4), 'wood', 108)
    for x, y, z in ((-5.55, -2.5, .0), (5.55, -2.5, .0)):
        b((x, y, .22), (.52, .52, .44), 'roof', 140); b((x, y, .46), (.62, .62, .1), 'roof', 160); q = rot(np.array([[x, y, 0]]), 0, 0, GAL_H)[0] + o; I.append((pk('bush'), q[0], q[1], q[2] + .42, 1.0, .62, R['red' if x < 0 else 'gold'], g))
    for x, y, r, k in ((3.9, -2.9, 'red', .2), (4.2, -2.75, 'gold', .17), (4.0, -2.6, 'water' if 'water' in R else 'pine', .15)): b((x, y, k * .6), (k, k, k * 1.2), 'iron', 150); b((x, y, k * 1.22), (k * .8, k * .8, .03), r, 170)
    # where pictures can hang: the big screen, then left to right.  x, y, z of the middle, which way it faces, most width and height
    for i, x, z, w, h in ((0, 0, 1.78, 2.95, 2.1), (1, -1.24, 1.78, 1.3, 1.62), (1, .22, 2.42, .84, .98), (1, .22, 1.1, .84, .98), (1, 1.42, 2.42, .84, .98), (1, 1.42, 1.1, .84, .98),
                               (2, -1.24, 2.38, 1.24, .92), (2, -1.24, 1.14, 1.24, .92), (2, .14, 1.78, .98, 1.32), (2, 1.4, 1.78, .98, 1.32)):
        at, t, _ = walls[i]; q = rot(rot(np.array([[x, -.06, z]]), 0, 0, t) + [*at, 0], 0, 0, GAL_H)[0] + o; slots.append([round(float(v), 3) for v in (q[0], q[2], -q[1], t + GAL_H, w, h)])
    return dict(at=[round(float(v), 3) for v in (o[0], o[2], -o[1])], turn=GAL_H, slots=slots)
GALLERY = gallery()

# ---- water: the pond and rivers, then the falls -------------------------------------------------------------------
WM = dict(p=[], a=[], t=[]); st = .55; gx = np.arange(-34, 34, st); GX, GY = np.meshgrid(gx, gx); ok = (water_d(GX, GY) < .75) & (rim(GX, GY) > -.7); cell = ok[:-1, :-1] & ok[1:, :-1] & ok[:-1, 1:] & ok[1:, 1:]; used = np.zeros(GX.shape, bool)
for a, b in ((0, 0), (0, 1), (1, 0), (1, 1)): used[a:GX.shape[0] - 1 + a, b:GX.shape[1] - 1 + b] |= cell
num = np.cumsum(used.ravel()).reshape(used.shape) - 1; wx, wy = GX[used], GY[used]; ang = np.zeros(len(wx)); best = np.full(len(wx), 99.)
for i in range(4): s, n = river(wx, wy, i); m = (s > 2) & (np.abs(n) < best); best[m] = np.abs(n)[m]; ds = (meander(s + .1, RIVERS[i][1]) - meander(s - .1, RIVERS[i][1])) / .2; ang[m] = (math.radians(RIVERS[i][0]) + np.arctan(ds))[m]
fl = ss(3.5, 7.5, np.hypot(wx - C[0], wy - C[1]))
WP = np.stack([wx, wy, 0 * wx], 1); WA = np.stack([np.clip(-water_d(wx, wy) / 3, 0, 1), fl * np.cos(ang), fl * np.sin(ang), 0 * wx], 1)   # depth, flow x, flow y, kind
j, i = np.nonzero(cell); WT = np.concatenate([np.stack([num[j, i], num[j, i + 1], num[j + 1, i + 1]], 1), np.stack([num[j, i], num[j + 1, i + 1], num[j + 1, i]], 1)])
FALLS = []
for r_i in range(4):
    a, ph = RIVERS[r_i]; a = math.radians(a); s = 20.0
    while True:
        n = float(meander(np.array(s), ph)); p = C + [s * math.cos(a) - n * math.sin(a), s * math.sin(a) + n * math.cos(a)]
        if g1(rim, *p) < .15: break
        s += .1
    hw = 1.35 + .028 * s + .15; tn = np.array([-math.sin(a), math.cos(a)]); out = np.array([math.cos(a), math.sin(a)]); nv, nu = 22, 9; base = len(WP); P = []; A = []
    for v in range(nv):
        t = v / (nv - 1); d = 34 * t ** 1.35
        for u in range(nu): c = (u / (nu - 1) - .5) * 2; q = p + tn * c * hw * (1 + .10 * t) + out * (-.5 + 1.55 * math.sqrt(min(1, d / 3)) + .02 * d - .25 * c * c); P.append((*q, .02 - d)); A.append((abs(c), c * hw, d, 1))
    WP = np.concatenate([WP, P]); WA = np.concatenate([WA, A]); q = [(base + v * nu + u, base + (v + 1) * nu + u, base + (v + 1) * nu + u + 1, base + v * nu + u + 1) for v in range(nv - 1) for u in range(nu - 1)]; q = np.array(q); WT = np.concatenate([WT, q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); FALLS.append([*p, hw])

# ---- bake: Blender works out how much sky each static vertex sees ----------------------------------------------------
sp, sn, sd, stt = W.done()
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def bmesh_(name, P, T):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in P], [], [tuple(int(v) for v in t) for t in T]); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
ob = bmesh_('static', sp, stt); trees = [bpy.data.meshes.new('v') for _ in flat]
for me, (P, N, D_, T) in zip(trees, flat): me.from_pydata([tuple(p) for p in P], [], [tuple(int(v) for v in t) for t in T])
for v, x, y, z, a, s, rp, g in I:
    if v in idx['tuft'] + idx['flower'] + idx['chunk']: continue
    o = bpy.data.objects.new('i', trees[v]); o.location = (x, y, z); o.rotation_euler = (0, 0, a); o.scale = (s,) * 3; sc.collection.objects.link(o)
me = ob.data; me.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color_index = 0
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = 4.5
mt = bpy.data.materials.new('m'); me.materials.append(mt); bpy.context.view_layer.objects.active = ob; ob.select_set(True); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
ao = np.empty(len(sp) * 4, np.float32); me.color_attributes['ao'].data.foreach_get('color', ao); ao = ao.reshape(-1, 4)[:, 0]
sd[:, 1] = np.clip(sd[:, 1] + (np.clip(ao, 0, 1) ** .8 - .82) * 120, 0, 255)

# ---- write -------------------------------------------------------------------------------------------------------------
buf = bytearray(); head = dict(scale=64 / 32767, ramps=RAMPS, meshes=[], instances=[], land=[], bridges=[])
def put(a, t):
    while len(buf) % 4: buf.append(0)
    a = np.ascontiguousarray(a, t); off = len(buf); buf.extend(a.tobytes()); return [off, int(a.size)]
yup = lambda P: np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)
def putmesh(P, N, D_, T, name):
    ty = 'u2' if len(P) < 65536 else 'u4'
    head['meshes'].append(dict(name=name, pos=put(np.rint(yup(P) / 64 * 32767), 'i2'), nrm=put(np.rint(yup(N) * 127), 'i1'), dat=put(np.clip(D_, 0, 255), 'u1'), idx=put(T.ravel(), ty), wide=ty == 'u4', verts=len(P)))
putmesh(sp, sn, sd, stt, 'static')
for n, (P, N, D_, T) in enumerate(flat): putmesh(P, N, D_, T, next(k for k, v in idx.items() if n in v))
for v in range(len(flat)):
    a = np.array([[x, z, -y, r, s, rp, g, random.random()] for vv, x, y, z, r, s, rp, g in I if vv == v]).reshape(-1, 8); head['instances'].append(dict(mesh=v + 1, data=put(a, 'f4'), count=len(a)))
head['water'] = dict(pos=put(np.rint(yup(WP) / 64 * 32767), 'i2'), att=put(np.stack([WA[:, 0], WA[:, 1], np.where(WA[:, 3] > 0, WA[:, 2], -WA[:, 2]), WA[:, 3]], 1), 'f4'), idx=put(WT.ravel(), 'u2'), verts=len(WP))
v3 = lambda p: [round(float(p[0]), 3), round(float(p[2]), 3), round(-float(p[1]), 3)]
head['land'] = [v3((*LAND[g], g1(height, *LAND[g]))) for g in range(4)]; head['smoke'], head['fire'], head['lamp'] = v3(SMOKE), v3(FIRE), v3(LAMP)
head['gallery'] = GALLERY
head['falls'] = [[round(f[0], 2), round(-f[1], 2), round(f[2], 2)] for f in FALLS]; head['pond'] = [float(C[0]), -float(C[1])]; head['rivers'] = [[math.radians(a), p] for a, p in RIVERS]
j = json.dumps(head).encode(); j += b' ' * (-len(j) % 4); raw = len(j).to_bytes(4, 'little') + j + bytes(buf)
with open(OUT, 'wb') as f: f.write(gzip.compress(raw, 9, mtime=0))
tri = len(stt) + sum(len(flat[v[0]][3]) for v in I) + len(WT); print('static verts', len(sp), 'instances', len(I), 'triangles drawn', tri, 'raw KB', len(raw) // 1024, 'gz KB', os.path.getsize(OUT) // 1024)
