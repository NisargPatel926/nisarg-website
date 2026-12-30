"""
Bakes the sea of clouds under the island to public/clouds.bin.gz.

    python blender/clouds.py      (needs numpy)

Three small volumes, in this order, each stored x fastest, then z, then y:
  shape   N x N x H   how far inside a cloud each point is, in world units (128 is the surface)
  light   N/2 x N/2 x H/2   how much sun and sky gets there through the rest of the cloud
  noise   M x M x M   repeating billows, used to give the shapes their fine edges
The first 32 bytes are the sizes and the box the clouds sit in.
"""
import gzip, pathlib, struct
import numpy as np

N, H, M = 192, 28, 32
HALF, Y0, Y1 = 215.0, -66.0, -24.0
SUN = np.array([-0.62, 0.62, 0.45]); SUN /= np.linalg.norm(SUN)
rng = np.random.default_rng(7)

cell = 2 * HALF / N
rise = (Y1 - Y0) / H
gx = -HALF + (np.arange(N) + 0.5) * cell
gy = Y0 + (np.arange(H) + 0.5) * rise
d = np.full((H, N, N), -9.0, np.float32)  # y, z, x


def ball(x, y, z, r):
    """Union with a sphere, slightly flattened underneath."""
    pad = r + 8
    i0, i1 = np.searchsorted(gx, [x - pad, x + pad]); k0, k1 = np.searchsorted(gx, [z - pad, z + pad]); j0, j1 = np.searchsorted(gy, [y - pad, y + pad])
    if i0 >= i1 or k0 >= k1 or j0 >= j1: return
    Y, Z, X = np.meshgrid(gy[j0:j1] - y, gx[k0:k1] - z, gx[i0:i1] - x, indexing="ij")
    Y = np.where(Y < 0, Y * 1.5, Y)
    new = r - np.sqrt(X * X + Y * Y + Z * Z)
    old = d[j0:j1, k0:k1, i0:i1]
    h = np.maximum(1.6 - np.abs(new - old), 0) / 1.6
    d[j0:j1, k0:k1, i0:i1] = np.maximum(new, old) + h * h * 0.4


def heap(x, z, base, size):
    """A cumulus: a few big billows on a level base, with smaller ones budding from their tops."""
    way = rng.uniform(0, np.pi)
    for _ in range(int(rng.integers(5, 10))):
        u, v = rng.normal(0, 0.72), rng.normal(0, 0.4)
        r = size * rng.uniform(0.42, 0.72) * np.exp(-0.35 * (u * u + v * v))
        cx, cz = x + (u * np.cos(way) - v * np.sin(way)) * size, z + (u * np.sin(way) + v * np.cos(way)) * size
        cy = base + r * rng.uniform(0.3, 0.75)
        ball(cx, cy, cz, r)
        for _ in range(7):
            a, e = rng.uniform(0, 2 * np.pi), rng.uniform(0.1, 1.5)
            q = r * rng.uniform(0.3, 0.55)
            ball(cx + np.cos(a) * np.cos(e) * r * 0.85, cy + np.sin(e) * r * 0.85, cz + np.sin(a) * np.cos(e) * r * 0.85, q)


COUNT = 150
for i in range(COUNT):
    a = i * 2.39996 + rng.uniform(0, 0.7)
    r = 200 * np.sqrt((i + rng.uniform()) / COUNT)
    size = 10 + 17 * rng.uniform() ** 1.6
    heap(np.sin(a) * r, np.cos(a) * r, rng.uniform(-60, -54), size)

# keep clear of the edges of the box, and of the foot of the island
Y, Z, X = np.meshgrid(gy, gx, gx, indexing="ij")
R = np.hypot(X, Z)
d -= np.clip((R - 185) / 4, 0, 9)
d = np.minimum(d, (np.where(R < 45, -40, -27) - Y) * 0.8 + 1)
d = np.minimum(d, (Y - Y0) * 0.8 - 1)


def sample(v, y, z, x):
    """Linear lookup in cells, clear sky outside."""
    out = np.zeros_like(y)
    y0, z0, x0 = np.floor(y).astype(int), np.floor(z).astype(int), np.floor(x).astype(int)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                j, k, i = y0 + a, z0 + b, x0 + c
                ok = (j >= 0) & (j < v.shape[0]) & (k >= 0) & (k < v.shape[1]) & (i >= 0) & (i < v.shape[2])
                w = np.abs(1 - a - (y - y0)) * np.abs(1 - b - (z - z0)) * np.abs(1 - c - (x - x0))
                out += np.where(ok, v[np.clip(j, 0, v.shape[0] - 1), np.clip(k, 0, v.shape[1] - 1), np.clip(i, 0, v.shape[2] - 1)], 0) * w
    return out


thick = np.clip(d / 3 + 0.15, 0, 1).astype(np.float32)
J, K, I = np.meshgrid(np.arange(0.5, H, 2), np.arange(0.5, N, 2), np.arange(0.5, N, 2), indexing="ij")


def through(way):
    total, t = np.zeros_like(J), 0.0
    for step in (1.5, 2, 2.5, 3, 4, 5, 6, 8):
        t += step
        total += step * sample(thick, J + way[1] * t / rise, K + way[2] * t / cell, I + way[0] * t / cell)
    return total


sun, sky = through(SUN), through(np.array([0.0, 1.0, 0.0]))
# light that has bounced around inside a cloud reaches much further than light straight through it
light = 0.5 * np.exp(-0.30 * sun) + 0.27 * np.exp(-0.07 * sun) + 0.23 * np.exp(-0.10 * sky)


def cells(n):
    """Repeating billows: 1 in the middle of each bump, 0 in the creases between them."""
    pts = rng.uniform(0, 1, (n, n, n, 3))
    g = (np.arange(M) + 0.5) / M * n
    P = np.stack(np.meshgrid(g, g, g, indexing="ij"), -1)
    c = np.floor(P).astype(int)
    best = np.full((M, M, M), 9.0)
    for o in np.ndindex(3, 3, 3):
        q = c + np.array(o) - 1
        w = q % n
        best = np.minimum(best, np.linalg.norm(q + pts[w[..., 0], w[..., 1], w[..., 2]] - P, axis=-1))
    return 1 - np.clip(best, 0, 1)


noise = 0.58 * cells(3) + 0.28 * cells(6) + 0.14 * cells(11)
noise = (noise - noise.min()) / (noise.max() - noise.min())

u8 = lambda v: np.clip(np.round(v), 0, 255).astype(np.uint8)
raw = struct.pack("<4I4f", N, H, M, 0, HALF, Y0, Y1, 0) + u8(np.round(d * 5) * 4 + 128).tobytes() + u8(np.round(light * 84) * 3).tobytes() + u8(noise * 255).tobytes()
out = pathlib.Path(__file__).parent.parent / "public" / "clouds.bin.gz"
out.write_bytes(gzip.compress(raw, 9, mtime=0))
print(len(raw), out.stat().st_size, "covered from above: %.2f" % (d[:, R[0] < 170] > 0).any(0).mean(), "light %.2f-%.2f" % (light.min(), light.max()))
