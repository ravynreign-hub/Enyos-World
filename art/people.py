# The figures of Crow and Enyo-Rhian. Run with Blender, which needs no window for it:
#   blender --background --factory-startup --python art/people.py            (both; add  -- crow  for one of them)
# Writes public/models/<name>.glb, public/models/brush.png and art/<name>.blend. What they look like in words is in looks.json:
# keep the two in step. Everything here is in the world's own directions: y is up, a figure looks along -z, its right hand is at +x.
# Soft forms (faces, cloth, hands) are described by how far every point of space is from their surface, and melt into each other.
import bpy, math, json, struct, os, sys
import numpy as np
import openvdb
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'models')
os.makedirs(OUT, exist_ok=True)
A = lambda *v: np.array(v, float)
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
mix = lambda a, b, t: a + (b - a) * t
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
bell = lambda x, m, w: np.exp(-((x - m) / w) ** 2)
def color(h): c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def spline(keys, n):
    k = np.array(keys, float); out = []
    for t in np.linspace(0, 1, n):
        x = t * (len(k) - 1); i = min(int(x), len(k) - 2); f = x - i; p = [k[max(i - 1, 0)], k[i], k[i + 1], k[min(i + 2, len(k) - 1)]]
        out.append(.5 * (2 * p[1] + (p[2] - p[0]) * f + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * f * f + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * f ** 3))
    return np.array(out)

# ---- distances. P is (..., 3)
def ell(P, c, r, turn=None):
    q = P - A(*c); r = A(*r)
    if turn is not None: q = q @ turn
    a = np.sqrt(((q / r) ** 2).sum(-1)); b = np.sqrt(((q / r ** 2) ** 2).sum(-1)); return a * (a - 1) / (b + 1e-9)
def cone(P, a, b, r1, r2):
    a, b = A(*a), A(*b); d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(P - a - t[..., None] * d, axis=-1) - mix(r1, r2, t)
def su(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k / 4
def ss(a, b, k): return -su(-a, b, k)
def fold(x): return (1 - np.abs(np.sin(x))) ** 2   # a soft valley with a sharp crease between
def both(P): Q = P.copy(); Q[..., 0] = np.abs(Q[..., 0]); return Q

def slope(f, V, e=.0012):
    return unit(np.stack([f(V + d) - f(V - d) for d in np.eye(3) * e], -1))
def sculpt(f, lo, hi, h, keep=1.0):
    lo, hi = A(*lo), A(*hi); n = np.ceil((hi - lo) / h).astype(int) + 1
    G = np.stack(np.meshgrid(*[lo[i] + h * np.arange(n[i]) for i in range(3)], indexing='ij'), -1)
    d = np.clip(f(G), -4 * h, 4 * h).astype(np.float32); g = openvdb.FloatGrid(float(4 * h)); g.copyFromArray(d)
    V, T, Q = g.convertToPolygons(0.0, 0.0)
    T = np.concatenate([np.asarray(T).reshape(-1, 3), np.asarray(Q).reshape(-1, 4)[:, [0, 1, 2]], np.asarray(Q).reshape(-1, 4)[:, [0, 2, 3]]]); V = np.asarray(V, float) * h + lo
    keep *= .7
    if keep < 1:
        me = bpy.data.meshes.new('t'); me.from_pydata(V.tolist(), [], T.tolist()); ob = bpy.data.objects.new('t', me); bpy.context.collection.objects.link(ob)
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = keep; m.use_collapse_triangulate = True
        e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
        V = np.array([tuple(v.co) for v in e.vertices]); T = np.array([tuple(t.vertices) for t in e.loop_triangles]); bpy.data.objects.remove(ob)
    N = slope(f, V); c = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    if ((c * N[T[:, 0]]).sum(-1)).sum() < 0: T = T[:, ::-1]
    return V, T, N
def drape(f, V, off=0.0):  # lays points onto a surface
    for _ in range(12): V = V - f(V)[:, None] * slope(f, V) * .9
    return V + slope(f, V) * off, slope(f, V)

# ---- the parts of a figure: each turns around one joint
HAIR, CLOTH, SKIN, PLAIN = 0, 1, 2, 3   # the brush a surface is painted with
class Part:
    def __init__(self): self.b = []
    def add(self, V, T, N, rgb, brush=PLAIN, much=.5, gloss=0., glow=0., ink=1., uv=None):
        n = len(V); rgb = np.broadcast_to(np.asarray(rgb, float), (n, 3)); f = lambda v: np.broadcast_to(np.asarray(v, float), (n,))
        self.b.append((np.asarray(V, float), np.asarray(T, int), np.asarray(N, float), rgb, np.stack([f(brush / 3), f(much), f(gloss), f(glow)], 1), f(ink), np.zeros((n, 2)) if uv is None else np.asarray(uv, float)))
    def done(self):
        k, out = 0, [[] for _ in range(7)]
        for q in self.b:
            for i, v in enumerate(q): out[i].append(v + k if i == 1 else v)
            k += len(q[0])
        return [np.concatenate(v) for v in out]
def flip(V, T, N): m = A(-1, 1, 1); return V * m, T[:, ::-1], N * m
def normals(V, T):
    N = np.zeros_like(V); c = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    for i in range(3): np.add.at(N, T[:, i], c)
    return unit(N)
def strip(m, n, closed=True):  # triangles between n rings of m points
    T = []
    for i in range(n - 1):
        for k in range(m if closed else m - 1):
            a, b = i * m + k, i * m + (k + 1) % m; T += [(a, b, b + m), (a, b + m, a + m)]
    return np.array(T)
def outward(V, T, N, mid): return (T, N) if ((V - mid) * N).sum() > 0 else (T[:, ::-1], -N)

def lock(points, width, deep=.45, middle=(0, .03, .0), n=13, root=.25, sharp=.5, ridge=1.0):  # a cut lock of hair, as a long leaf
    C = spline(points, n); t = np.linspace(0, 1, n); D = unit(np.gradient(C, axis=0)); m = np.stack([0 * t + middle[0], np.minimum(C[:, 1], middle[1]), 0 * t + middle[2]], 1)
    O = C - m; O = unit(O - D * (O * D).sum(-1, keepdims=True)); W = np.cross(D, O); w = (width * np.minimum(1, root + t * 2.4) * (1 - t) ** sharp + .0004)[:, None]
    V = np.stack([C - W * w - O * w * .25 * deep, C + O * w * deep * ridge, C + W * w - O * w * .25 * deep, C - O * w * deep * .7], 1).reshape(-1, 3)
    T = strip(4, n); N = normals(V, T); c = np.repeat(C, 4, 0); T, N = (T, N) if ((V - c) * N).sum() > 0 else (T[:, ::-1], -N)
    N = unit(N + np.repeat(O, 4, 0) * .8); L = np.linalg.norm(np.diff(C, axis=0), axis=1).sum()
    u0 = (abs(points[0][0]) * 37 + points[-1][1] * 11 + points[-1][0] * 53) % 1
    uv = np.stack([np.tile([0, .5, 1, .5], n) * width * 11 + u0, np.repeat(t, 4) * L * 2.2], 1)
    return V, T, N, uv
def tube(points, r, sides=8, n=24, closed=False, flat=1.0, up=(0, 0, 1)):
    C = spline(points, n) if not closed else np.array(points, float); n = len(C); r = np.broadcast_to(np.asarray(r, float), (n,)) if np.ndim(r) == 0 else np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(r)), r)
    D = unit(np.roll(C, -1, 0) - np.roll(C, 1, 0)) if closed else unit(np.gradient(C, axis=0)); U = np.broadcast_to(A(*up), C.shape); a = unit(np.cross(D, U)); b = np.cross(D, a); th = np.arange(sides) * 2 * math.pi / sides
    V = (C[:, None] + a[:, None] * (np.cos(th) * 1)[None, :, None] * r[:, None, None] + b[:, None] * np.sin(th)[None, :, None] * r[:, None, None] * flat)
    N = unit(V - C[:, None]); V, N = V.reshape(-1, 3), N.reshape(-1, 3); T = strip(sides, n)
    if closed: T = np.concatenate([T, strip(sides, 2) % (2 * sides) + 0]) if False else np.concatenate([T, np.array([q for k in range(sides) for q in (((n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides, (k + 1) % sides), ((n - 1) * sides + k, (k + 1) % sides, k))])])
    c = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); return (V, T, N) if (c * N[T[:, 0]]).sum() > 0 else (V, T[:, ::-1], N)
def ring(c, r, thick, axis=(0, 1, 0), sides=8, n=28, squash=1.0, flat=1.0):
    ax = unit(A(*axis)); a = unit(np.cross(ax, A(0, 0, 1) if abs(ax[2]) < .9 else A(1, 0, 0))); b = np.cross(ax, a); t = np.arange(n) * 2 * math.pi / n
    return tube(A(*c) + np.outer(np.cos(t), a) * r + np.outer(np.sin(t), b) * r * squash, thick, sides, closed=True, flat=flat, up=ax)
def ball(c, r, n=12):
    V = np.array([(math.sin(i * math.pi / n) * math.cos(k * math.pi / n), math.cos(i * math.pi / n), math.sin(i * math.pi / n) * math.sin(k * math.pi / n)) for i in range(n + 1) for k in range(2 * n)]); T = strip(2 * n, n + 1); T, N = outward(V, T, V, A(0, 0, 0)); N = unit(V)
    c_ = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); T = T if (c_ * N[T[:, 0]]).sum() > 0 else T[:, ::-1]; r = np.broadcast_to(np.asarray(r, float), (3,)); return V * r + A(*c), T, unit(N / r)
def brick(c, half, round_=.0): f = lambda P: np.linalg.norm(np.maximum(np.abs(P - A(*c)) - A(*half), 0), axis=-1) - round_; return sculpt(f, A(*c) - A(*half) - .004 - round_, A(*c) + A(*half) + .004 + round_, .0016, .3)

# ---- the brush: three kinds of strokes, each in one color of a picture that repeats
def brush():
    n = 256; rng = np.random.default_rng(5); y, x = np.mgrid[0:n, 0:n] / n; far = lambda d: np.abs((d + .5) % 1 - .5); img = np.zeros((n, n, 4), np.float32); img[..., 3] = 1
    h = .42 + 0 * x
    for _ in range(150): x0, w, a, l, m = rng.random(), rng.uniform(.003, .016), rng.random(), rng.uniform(.2, .48), rng.uniform(-.34, .5); h += m * np.clip(1.5 - far(x - x0 - .012 * np.sin(2 * math.pi * y + x0 * 9)) / w, 0, 1) * step(l, l * .5, far(y - a))
    def dabs(count, wide, long, tilt, much):
        s = .5 + 0 * x
        for _ in range(count):
            a = tilt + rng.normal(0, .35); cx, cy = rng.random(2); dx, dy = (x - cx + .5) % 1 - .5, (y - cy + .5) % 1 - .5; u, v = dx * math.cos(a) + dy * math.sin(a), -dx * math.sin(a) + dy * math.cos(a); k = rng.uniform(.5, 1.3)
            s = mix(s, .5 + rng.uniform(-much, much), .75 * step(1, .82, np.abs(v) / (wide * k) + .12 * np.sin(u * 90 + cx * 50)) * step(1, .6, np.abs(u) / (long * k)))
        return s
    img[..., 0] = np.clip(h, 0, 1); img[..., 1] = np.clip(dabs(420, .016, .10, .9, .30), 0, 1); img[..., 2] = np.clip(dabs(260, .04, .09, 2.2, .3), 0, 1)
    pic = bpy.data.images.new('brush', n, n); pic.colorspace_settings.name = 'Non-Color'; pic.pixels.foreach_set(img.ravel()); pic.filepath_raw = os.path.join(OUT, 'brush.png'); pic.file_format = 'PNG'; pic.save()

# ---- what both have: a head, hands, and ink on a forearm
def face(q):
    E, R = A(q['eye'][0], q['eye'][1], q['eye'][2]), q['eyeball']; w, up, lo, tilt = q['lid']
    def f(P0, lids=True):
        P = both(P0); x, y, z = P[..., 0], P[..., 1], P[..., 2]; j = q['jaw']
        d = ell(P, (0, .038, .018), (.0775 * q['wide'], .086, .097)); d = su(d, ell(P, (0, -.012, -.022), (.064 * q['wide'], .094, .071)), .03)
        d = su(d, cone(P, (.050 * j, -.046, .004), (.015 * j, q['chin'] + .004, -.060), .021 * j, q.get('chinr', .0165)), .03); d = su(d, ell(P, (0, q['chin'], -.066 - q.get('chinout', 0)), (.0205 * j, .0165, .0165)), .022)
        d = su(d, ell(P, (.045 * q['wide'], -.017, -.050), (.021, .016, .024)), .026)
        d = su(d, cone(P, (0, .025, -.084), (.049, .027, -.062), q['brow'], q['brow'] * .8), .02)
        d = ss(d, ell(P, (E[0] + .0005, E[1], -.108), (.0215, .0135, .021)), .016)
        if not q['hollow']: d = su(d, ell(P, (.0300, -.044, -.0500), (.0290, .036, .0285)), .035)
        if q['hollow']: d = ss(d, ell(P, (.046, -.050, -.082), (.015, .020, .014)), .03)
        n = q['nose']; d = su(d, cone(P, (0, .020, -.083), (0, -.027, -.1085 - n[1]), .0062 * n[0], .0088 * n[0]), .014); d = su(d, ell(P, (0, -.031, -.1085 - n[1]), (.0098 * n[0], .0088, .0105)), .008)
        d = su(d, ell(P, (.0108 * n[0], -.0345, -.0985), (.0072 * n[0], .0068, .0098)), .006); d = ss(d, ell(P, (.0062 * n[0], -.0405, -.1035), (.0036, .0032, .0052)), .003)
        d = su(d, ell(P, (0, -.063, -.078), (.030, .021, .0175)), .018); d = ss(d, cone(P, (0, -.043, -.1015), (0, -.052, -.0985), .0022, .003), .006)
        ear = ell(P, (.0815 * q['wide'], -.002, .016), (.0085, .030, .019), turned_ear); ear = ss(ear, ell(P, (.0905 * q['wide'], .002, .012), (.0065, .019, .0105), turned_ear), .005); d = su(d, ear, .008) if q.get('ears', True) else d
        if not lids: return d
        d = su(d, np.linalg.norm(P - E, axis=-1) - R * 1.16, .0065)
        u = (x - E[0]) / w; c = tilt * u; top = up * (1 - np.abs(u) ** 2.3) + c; low = -lo * (1 - np.abs(u) ** 2.0) + c; gap = np.maximum(np.maximum((y - E[1]) - top, low - (y - E[1])) * .85, (np.abs(u) - 1) * w)
        return np.maximum(d, -np.maximum(gap, z - E[2] + .002))
    return f
ca, sa = math.cos(.32), math.sin(.32); turned_ear = A([ca, 0, sa], [0, 1, 0], [-sa, 0, ca]) if False else np.array([[ca, 0, -sa], [0, 1, 0], [sa, 0, ca]])

def make_head(H, q, paint):
    f = face(q); V, T, N = sculpt(f, (-.105, -.15, -.14), (.105, .14, .13), .0023, .36); N = unit(N * (1 - q['soft']) + q['soft'] * slope(lambda P: f(P, False), V, q['softly'])); H.add(V, T, N, paint(V), SKIN, .22, .10)
    # lips, cut sharply from the face
    l = q['lips']; m = q['mouth']
    def lip(P0, upper):
        P = both(P0); x = P[..., 0]; c = m[1] + q['smile'] * (x / l[0]) ** 2; s = np.sqrt(np.maximum(1 - (x / l[0]) ** 2, 0)); base = f(P0, False) - l[3] * s
        y = P[..., 1]; top = c + l[1] * s * (1 - .30 * bell(x, 0, .0045) + .10 * bell(x, .008, .006)); low = c - l[2] * s
        return np.maximum(np.maximum(base, np.maximum(y - top, c + .0005 - y) if upper else np.maximum(low - y, y - c + .0005)), P[..., 2] + .07)
    for upper in (True, False):
        V, T, N = sculpt(lambda P: lip(P, upper), (-.034, m[1] - .016, -.115), (.034, m[1] + .014, -.066), .0014, .5); N = unit(N + slope(lambda P: f(P, False), V, .003)); H.add(V, T, N, q['lipcolor'] * (.8 if upper else 1.08), SKIN, .1, .35, ink=0)
    V, T, N = tube(drape(lambda P: f(P, False), np.array([(x, m[1] + q['smile'] * (x / l[0]) ** 2, -.11) for x in np.linspace(-l[0], l[0], 15) * 1.0]), .0)[0] + np.outer(l[3] * np.sqrt(np.maximum(0, 1 - np.linspace(-1, 1, 15) ** 2)) * .9 + .0003, A(0, 0, -1)), [.0003, .0010, .0010, .0010, .0003], 6, 24); H.add(V, T, N, q['lipcolor'] * .16, ink=0)
    E, R = A(*q['eye']), q['eyeball']; w, up, lo, tilt = q['lid']
    for s in (1, -1):                                   # s = 1 is the figure's own right
        c = E * A(s, 1, 1); aim = unit(A(-.02 * s, -.02, -1)); a = unit(np.cross(aim, A(0, 1, 0))); b = np.cross(a, aim); iris = q['iris'][0 if s > 0 else 1]
        def cap(r, t0, t1, col, glow=.5, rows=6, off=(0, 0)):
            t = np.linspace(t0, t1, rows); k = np.arange(28) * 2 * math.pi / 28; ax = unit(aim + a * off[0] + b * off[1]); a2 = unit(np.cross(ax, A(0, 1, 0))); b2 = np.cross(a2, ax)
            V = (ax * np.cos(t)[:, None, None] + (a2 * np.cos(k)[None, :, None] + b2 * np.sin(k)[None, :, None]) * np.sin(t)[:, None, None]).reshape(-1, 3); T = strip(28, rows); g = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); T = T if (g * V[T[:, 0]]).sum() > 0 else T[:, ::-1]
            rgb = np.broadcast_to(col(V) if callable(col) else col, V.shape); shade = mix(.42, 1, step(up * 1.05, up * .25, (V[:, 1] * r - tilt * (V[:, 0] * s * r) / w)))[:, None]   # the lid's shadow
            H.add(V * r + c, T, V, rgb * shade if glow < .9 else rgb, PLAIN, 0, 0, glow, 0)
        cap(R, .40, 1.04, q['white'], .25, 8); cap(R * 1.002, .385, .47, iris * .10, .4, 3); k = q.get('pupil', .17)
        cap(R * 1.001, k, .42, lambda V: iris * (.55 + .9 * step(.35, -.35, (V @ b) / .42))[:, None], .75, 5); cap(R * 1.003, .001, k + .01, A(.004, .003, .004), .3, 3); cap(R * 1.03, .001, .085, A(1, 1, 1), 1, 3, (.17 * s * (1 if a[0] * s > 0 else -1) * -1, .20)); cap(R * 1.03, .001, .04, A(.8, .85, 1), 1, 3, (-.14, -.18))
        # the edge of the upper lid, darker and longer at the outer corner; a fine line below
        g = lambda P: np.linalg.norm(P - c, axis=-1) - R * 1.165; us = np.linspace(-1.02, q['wing'], 15); pts = np.array([(c[0] + s * u * w, c[1] + up * max(0, 1 - abs(u) ** 2.3) + tilt * u + (.0005 if u < 1 else .0016 + .03 * (u - 1) * w / .016), c[2] - R) for u in us])
        V, T, N = tube(drape(g, pts, .0002)[0], q['lash'], 6, 22, flat=.8); H.add(V, T, N, q['lashcolor'], ink=0, gloss=0)
        pts = np.array([(c[0] + s * u * w, c[1] - lo * max(0, 1 - u * u) + tilt * u - .0004, c[2] - R) for u in np.linspace(-.7, 1, 11)]); V, T, N = tube(drape(g, pts, -.0002)[0], [.0002, .0005, .0006, .0004], 5, 16); H.add(V, T, N, q['lashcolor'] * 1.5 + A(.02, .005, .005), ink=0)
        pts = np.array([(c[0] + s * u * w * 1.02, c[1] + up * 1.0 * max(0, 1 - abs(u) ** 2.2) + tilt * u + .0036, c[2] - R * .9) for u in np.linspace(-.75, 1.05, 11)]); V, T, N = tube(drape(lambda P: f(P), pts, .0001)[0], [.0001, .00055, .0006, .0002], 5, 16); H.add(V, T, N, q['skinline'], ink=0)
        for row, n in enumerate(q['browrows']):         # brows, of many short strokes
            for i in range(n):
                u = i / (n - 1); x = mix(.0115, .0535, u); y = q['browat'] + (q['arch'] * math.sin(min(1, u * 1.25) * math.pi * .62) - .0035 * u - q['frown'] * (1 - u) ** 2 if q['hollow'] else q['arch'] * (-.25 + 1.25 * u / .72 if u < .72 else 1 - ((u - .72) / .28) ** 2 * .30)) + (row - .5 * len(q['browrows'])) * q['browstep'] * (1 - .5 * u); ln = q['browlen'] * (1 - .25 * u)
                p0 = A(x * s, y, -.1); p1 = p0 + A(ln * math.cos(.75 - .95 * u) * s, ln * math.sin(.75 - .95 * u), 0); P3 = drape(f, np.array([p0, mix(p0, p1, .5), p1]), .0012)[0]
                V, T, N, uv = lock(P3, q['browwide'], .5, n=5, sharp=.6); H.add(V, T, N, q['browcolor'], HAIR, .4, .1, ink=0, uv=uv)
    return f

def hand_sdf(P, wrist, down, size, d):
    D = unit(A(*down)); F = A(0, 0, -1); F = unit(F - D * (F @ D)); I = unit(np.cross(D, F)); I = I if I[0] < 0 else -I; M = np.stack([I, D, F], 1); at = lambda i, k, f: A(*wrist) + (I * i + D * k + F * f) * size
    d = su(d, ell(P, at(.002, .046, .002), A(.0155, .046, .037) * size, M), .025 * size)
    for k, (f, l) in enumerate([(.029, .94), (.0105, 1.04), (-.0085, .98), (-.0265, .80)]):
        p = at(.0, .078 - .003 * abs(k - 1.2), f); a = .10 + .05 * k; e = None
        for i, ln in enumerate((.037, .027, .021)):
            n = p + (D * math.cos(a) + I * math.sin(a) + F * (.05 - .035 * k)) * ln * l * size; g = cone(P, p, n, (.0098 - .0008 * i) * size, (.0092 - .0010 * i) * size); e = g if e is None else su(e, g, .003 * size); p = n; a += .30 + .05 * k
        d = su(d, e, .0055 * size)
    t = [at(.004, .018, .026), at(.008, .050, .047), at(.014, .078, .054), at(.021, .098, .052)]
    e = su(cone(P, t[0], t[1], .0135 * size, .0112 * size), su(cone(P, t[1], t[2], .0108 * size, .0096 * size), cone(P, t[2], t[3], .0096 * size, .0074 * size), .004), .004); return su(d, e, .014 * size)

def triskele(part, f, elbow, wrist, turn, r, size, disc, wide):  # three black spirals, drawn onto the skin of the left forearm
    down = unit(wrist - elbow); mid = mix(elbow, wrist, .44); X = unit(np.cross(down, A(0, 0, 1))); Z = np.cross(X, down); Z = Z if Z[2] > 0 else -Z; X = X if X[0] > 0 else -X
    def lay(uv, off): a = turn + uv[:, 0] / r; return drape(f, mid - np.outer(uv[:, 1], down) + (np.outer(np.sin(a), X) + np.outer(np.cos(a), Z)) * r * 1.15, off)
    for k in range(3):
        t = np.linspace(0, 1, 64); a = math.pi / 2 + t * math.pi * 4.6; rr = .0185 * size * (1 - t * .94); p = np.concatenate([[[0, 0]], np.stack([np.cos(a) * rr, .0225 * size - np.sin(a) * rr], 1)]); b = k * 2 * math.pi / 3; p = p @ np.array([[math.cos(b), math.sin(b)], [-math.sin(b), math.cos(b)]])
        d = unit(np.gradient(p, axis=0)); s = np.stack([-d[:, 1], d[:, 0]], 1) * wide * np.linspace(1, .6, len(p))[:, None]; L, N1 = lay(p - s, .0007); R_, N2 = lay(p + s, .0007); V = np.stack([L, R_], 1).reshape(-1, 3); N = np.stack([N1, N2], 1).reshape(-1, 3); T = strip(2, len(p), False)
        g = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); T = T if (g * N[T[:, 0]]).sum() > 0 else T[:, ::-1]; part.add(V, T, N, A(.005, .004, .006), ink=0)
    if disc:
        a = np.arange(20) * 2 * math.pi / 20; V, N = lay(np.concatenate([[[0, 0]], np.stack([np.cos(a), np.sin(a)], 1) * disc]), .0009); T = np.array([(0, 1 + i, 1 + (i + 1) % 20) for i in range(20)]); g = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); part.add(V, T if (g * N[T[:, 0]]).sum() > 0 else T[:, ::-1], N, A(.005, .004, .006), ink=0)

def pair(P, name, make, *more, **kw):  # a piece for the right side, and its mirror image for the left
    V, T, N = make; P[name + 'R'].add(V, T, N, *more, **kw); P[name + 'L'].add(*flip(V, T, N), *more, **kw)
NAMES = ['body', 'lap', 'head', 'armR', 'armL', 'thighR', 'thighL', 'shinR', 'shinL']
rnd = lambda i, k=0: math.sin(i * 12.9898 + k * 78.233)   # uneven, but always the same

def boots(P, at, top, r, col, sole, slim):
    (x1, y1, z1), (x2, _, z2) = at
    def f(Q):
        d = cone(Q, (x1, y1, z1), (x2, .085, z2), r[0], r[1]); d = su(d, ell(Q, (mix(x1, x2, .3), .30 if slim else .27, .018), (r[0] * .95, .11, r[0] * .98)), .04)
        g = cone(Q, (x2, .046 * slim_k, z2 + .016), (x2 + .004, .030 * slim_k, z2 - .125), .041 * slim_k, .0335 * slim_k); d = su(d, g, .05); y = Q[..., 1]
        d = d + .0028 * fold(y * 46 + Q[..., 0] * 18 + 2.2 * np.sin(Q[..., 2] * 30)) * bell(y, .12, .045) + .0018 * fold(y * 30 - Q[..., 0] * 30) * bell(y, .24, .06)
        return np.maximum(np.maximum(d, y - top), .012 - y)
    slim_k = .86 if slim else 1.0
    V, T, N = sculpt(f, (x1 - .1, 0, -.19), (x1 + .11, top + .02, .11), .0052, .28); pair(P, 'shin', (V, T, N), col, CLOTH, .5, .5)
    low = lambda Q: np.maximum(np.maximum(f(np.stack([Q[..., 0], np.maximum(Q[..., 1], .030), Q[..., 2]], -1)) - .0035, Q[..., 1] - (.020 if not slim else .014)), np.maximum(-Q[..., 1], np.where((Q[..., 2] > z2 - .045) & (Q[..., 2] < z2 - .012) if not slim else False, .010 - Q[..., 1], -1)))
    pair(P, 'shin', sculpt(low, (x1 - .09, -.005, -.2), (x1 + .1, .035, .1), .004, .35), sole, PLAIN, .2, .1)
    pair(P, 'shin', ring((x1, top - .004, z1 + (z2 - z1) * .0), r[0] * 1.07, .006 if slim else .009, n=30, flat=1.6), col * .8, CLOTH, .4, .5)

def crow():
    P = {n: Part() for n in NAMES}; skin, shirt, seam, trousers, leather, hair, beard, steel = [color(c) for c in (0xd39c80, 0x25252f, 0x0b0b10, 0x2e2925, 0x4a2c19, 0x1f1612, 0x452a19, 0xb9bdc6)]
    sh, el, wr = A(.205, 1.34, 0), A(.272, 1.1, .02), A(.268, .875, -.055)
    # ---- legs
    def thigh(Q): y = Q[..., 1]; d = su(cone(Q, (.092, .90, 0), (.108, .5, -.004), .086, .066), ell(Q, (.10, .72, -.022), (.07, .17, .068)), .04); return d - .006 * fold(y * 34 + Q[..., 0] * 26 + np.sin(Q[..., 2] * 24)) * (bell(y, .84, .06) + bell(y, .53, .05)) + .004 * fold(y * 15 - Q[..., 0] * 40)
    pair(P, 'thigh', sculpt(thigh, (-.02, .41, -.12), (.22, 1.02, .12), .0068, .26), trousers, CLOTH, .6, .05)
    def shin(Q): y = Q[..., 1]; d = su(cone(Q, (.108, .5, -.004), (.114, .24, .010), .067, .058), ell(Q, (.111, .40, .022), (.060, .10, .058)), .03); return np.maximum(d - .007 * fold(y * 42 + 2 * np.sin(Q[..., 2] * 22 + Q[..., 0] * 9)) * (bell(y, .46, .05) + bell(y, .345, .03)), .26 - y)
    pair(P, 'shin', sculpt(shin, (.01, .24, -.1), (.21, .6, .11), .0062, .26), trousers, CLOTH, .6, .05)
    boots(P, [(.113, .33, .008), (.117, .08, .012)], .318, (.066, .050), leather, color(0x120c09), False)
    hips = lambda Q: su(ell(Q, (0, .90, .004), (.160, .10, .106)), cone(both(Q), (.085, .9, 0), (.1, .8, 0), .088, .08), .05); V, T, N = sculpt(hips, (-.22, .72, -.14), (.22, 1.02, .14), .0075, .35); P['body'].add(V, T, N, trousers, CLOTH, .6, .05)
    # ---- a black shirt with short sleeves, over broad shoulders
    def chest(Q0):
        Q = both(Q0); d = ell(Q, (0, 1.235, .006), (.170, .175, .112)); d = su(d, ell(Q, (.078, 1.285, -.060), (.084, .058, .050)), .05); d = su(d, ell(Q, (0, 1.03, -.004), (.160, .18, .112)), .09); d = su(d, ell(Q, (0, .88, .004), (.192, .11, .132)), .06); d = su(d, cone(Q, (0, 1.36, .012), (0, 1.50, -.002), .075, .0745), .035)
        d = su(d, cone(Q, (.030, 1.435, .018), (.165, 1.375, .010), .034, .046), .05); return su(d, ell(Q, (.196, 1.338, .002), (.058, .060, .060)), .05)
    def torso(Q):
        x, y, z = Q[..., 0], Q[..., 1], Q[..., 2]; w = .6 * np.sin(z * 21 + x * 8); d = chest(Q)
        d = d - .0075 * fold(y * 30 + np.abs(x) * 17 + w) * bell(y, .96, .09) - .005 * fold(y * 24 - np.abs(x) * 34 + w * 1.5) * bell(y, 1.16, .07) * step(.03, .12, np.abs(x)) - .005 * fold(np.abs(x) * 30 + y * 22) * bell(y, 1.33, .05) * bell(np.abs(x), .15, .04)
        d = d + .003 * bell(np.abs(x), .0, .010) * step(1.30, 1.34, y) * step(0, -.03, z); d = np.maximum(d, .838 + .006 * np.sin(x * 20 + z * 13) - y); d = ss(d, cone(Q, (0, 1.36, .012), (0, 1.6, -.008), .0635, .068), .004); return np.maximum(d, y - 1.462 - .22 * z)
    V, T, N = sculpt(torso, (-.29, .82, -.16), (.29, 1.49, .16), .0062, .28); P['body'].add(V, T, N, shirt, CLOTH, .45, .08)
    neck = lambda Q: su(su(cone(Q, (0, 1.33, .014), (0, 1.60, .004), .060, .0565), cone(both(Q), (.012, 1.425, -.050), (.052, 1.57, .012), .010, .014), .02), cone(both(Q), (.01, 1.43, .03), (.11, 1.38, .02), .034, .03), .04); V, T, N = sculpt(neck, (-.14, 1.32, -.1), (.14, 1.62, .1), .0055, .26); P['body'].add(V, T, N, skin * .92, SKIN, .25, .05)
    a = np.arange(40) * 2 * math.pi / 40; rim = np.stack([np.sin(a) * .0705, 0 * a, np.cos(a) * .0705 + .001], 1); rim[:, 1] = 1.4605 + .22 * rim[:, 2]; P['body'].add(*tube(rim, .0062, 8, closed=True, flat=1.5), seam, CLOTH, .3)
    line = drape(chest, np.array([(0, y, -.14) for y in np.linspace(1.445, 1.318, 9)]), .0015)[0]
    for dx in (-.0125, .0125): P['body'].add(*tube(line + A(dx, 0, 0), .0017, 6, 24), seam, ink=.3)
    P['body'].add(*tube(drape(chest, np.array([(x, 1.317, -.14) for x in np.linspace(-.0125, .0125, 5)]), .0015)[0], .0017, 6, 8, up=(0, 1, 0)), seam, ink=.3)
    for y in (1.412, 1.362): p = drape(chest, np.array([(0, y, -.14)]), .0035)[0][0]; P['body'].add(*ball(p, (.0062, .0062, .003), 7), steel, gloss=.9)
    hem = np.stack([np.sin(a), 0 * a, np.cos(a)], 1); hem = drape(torso, hem * A(.17, 0, .12) + np.stack([0 * a, .858 + .006 * np.sin(np.sin(a) * 3.4 + np.cos(a) * 1.5), 0 * a], 1), .0002)[0]; P['body'].add(*tube(hem, .0016, 5, closed=True), seam, ink=0)
    cuff = mix(sh, el, .74); D = unit(el - sh)
    def sleeve(Q): t = (Q - sh) @ D; d = su(np.linalg.norm(Q - sh, axis=-1) - .0665, cone(Q, sh, cuff, .067, .0655), .02); d = d - .0055 * fold(t * 52 + 1.6 * np.sin(Q[..., 2] * 30 + Q[..., 0] * 12)) * step(.02, .08, t); d = np.maximum(d, t - .182); return np.maximum(d, -np.maximum(cone(Q, sh, cuff + D * .06, .055, .0575), .12 - t))
    pair(P, 'arm', sculpt(sleeve, (.11, 1.1, -.1), (.35, 1.43, .1), .0052, .28), shirt, CLOTH, .45, .08); pair(P, 'arm', ring(sh + D * .180, .0615, .0042, D, n=30, flat=1.5), seam, CLOTH, .3)
    def arm(Q):
        d = cone(Q, sh, el, .052, .046); d = su(d, ell(Q, mix(sh, el, .55) + A(0, 0, -.018), (.038, .085, .036)), .03); d = su(d, cone(Q, el, wr, .0445, .0285), .02); k = unit(wr - el); d = su(d, cone(Q, el + k * .01 + A(.006, 0, -.016), el + k * .13 + A(0, 0, -.006), .034, .022), .03); d = su(d, cone(Q, el + k * .02 + A(-.008, 0, .012), el + k * .12, .032, .022), .03)
        return hand_sdf(Q, wr, k + A(-.02, 0, .10), 1.06, d)
    pair(P, 'arm', sculpt(arm, (.16, .66, -.17), (.345, 1.24, .1), .0040, .34), skin, SKIN, .3, .12)
    left = lambda Q: arm(Q * A(-1, 1, 1)); triskele(P['armL'], left, el * A(-1, 1, 1), wr * A(-1, 1, 1), math.pi * .84, .042, 1.18, .0095, .0021)
    # ---- the head, shaved at the sides
    H = P['head']; fuzz = color(0x54453d)
    q = dict(eye=(.0335, .0015, -.0745), eyeball=.0165, lid=(.0141, .0053, .0046, .0003), soft=.6, softly=.004, hollow=True, frown=.0045, wide=1.04, jaw=1.14, chin=-.110, brow=.0135, nose=(1.22, .003), lips=(.0235, .0062, .0085, .0022), mouth=(0, -.0655), smile=.0022, lipcolor=color(0xa8604f), iris=[color(0x3d8789)] * 2, white=color(0xe9ded4), wing=1.04, lash=[.0005, .0014, .0017, .0008], lashcolor=color(0x1c110c), skinline=skin * .42,
        browrows=[11, 12, 11, 9], browat=.0265, arch=.0045, browstep=.0032, browlen=.0115, browwide=.0026, browcolor=color(0x2a1810))
    def paint(V):
        x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; c = np.repeat(skin[None], len(V), 0); m = lambda k, to, c=c: k[:, None] * (to - c)
        c = c + (bell(x, .045, .018) * bell(y, -.022, .016) * step(-.04, -.06, z) * .5)[:, None] * (color(0xc2705a) - c); c = c + (bell(x, 0, .013) * bell(y, -.03, .012) * step(-.08, -.1, z) * .5)[:, None] * (color(0xc2705a) - c); c = c + (bell(x, .0335, .017) * bell(y, .001, .012) * step(-.05, -.07, z) * .45)[:, None] * (color(0x8a5344) - c)
        k = step(.040, .050, y + .22 * np.maximum(0, z + .05) + .012 * step(-.06, -.075, z)) * step(-.082, -.066, z + .35 * np.maximum(0, .07 - x) * 0) ; k = np.maximum(k, step(-.012, .006, z - .02) * step(-.075, -.05, y)) * (x < .2); ear = step(.0795, .083, x) * step(.046, .036, y) * step(-.045, -.036, y); k = k * (1 - ear) * step(-.062, -.030, z)
        return c + k[:, None] * .86 * (fuzz - c)
    f = make_head(H, q, paint)
    for s in (1, -1):                                   # lines beside the eyes, from smiling; the rings in the ears
        for (y0, y1) in ((.004, .010), (-.002, -.002), (-.008, -.014)): V, T, N = tube(drape(f, np.array([(s * x, mix(y0, y1, k), -.07) for k, x in zip((0, .5, 1), (.0545, .060, .066))]), .0001)[0], [.0002, .0006, .0001], 5, 8); H.add(V, T, N, skin * .45, ink=0)
        c = A(.0845 * s, -.0375, .012); H.add(*ring(c, .0092, .0032, (1, 0, -.3 * s), n=20), skin * .95, SKIN, .2, .1); H.add(*ring(c, .0068, .0016, (1, 0, -.3 * s), n=20), A(.01, .01, .012), gloss=.8, ink=0)
    H.add(*ball((-.0905, -.019, .0065), .0042, 8), A(.006, .006, .008), gloss=.9, ink=.5); V, T, N = ring((0, -.0475, -.1125), .0090, .0016, (0, .25, 1), n=26); H.add(V, T, N, steel, gloss=1., ink=.6)
    # beard: a dark mass first, then locks over it, longer toward the middle
    def mass(Q0): Q = both(Q0); d = f(Q0, False) - .010; k = cone(Q, (.060, -.040, -.018), (.020, -.120, -.072), .020, .026); d = np.maximum(d, su(k, cone(Q, (0, -.110, -.070), (0, -.185, -.068), .036, .020), .03) - .006); d = su(d, cone(Q, (0, -.105, -.066), (0, -.19, -.066), .036, .018), .03); return np.maximum(d, -ell(Q, (0, -.064, -.115), (.0255, .0115, .03)))
    V, T, N = sculpt(mass, (-.11, -.25, -.13), (.11, .0, .05), .0042, .26); H.add(V, T, N, beard * .55, HAIR, .3, .0, uv=np.stack([V[:, 0] * 14, V[:, 1] * 5], 1))
    for row in range(5):
        n = [17, 17, 15, 13, 9][row]
        for i in range(n):
            a = (i - (n - 1) / 2) / ((n - 1) / 2) * (1.50 - .17 * row); a += rnd(i, row) * .05; co = math.cos(a); y = -.030 - .021 * row - .024 * co * (row < 2) ; r = (.082, .099)
            if row == 0 and abs(a) < .55: continue
            p = drape(mass, np.array([(math.sin(a) * .10, y, -math.cos(a) * .115)]), .001)[0][0]; ln = (.040 + .083 * max(0, co) ** 1.5) * (1 + .16 * rnd(i, row + 5)) * (1.10 if row > 2 else 1); o = unit(p - A(0, p[1], -.02)); c = beard * (1 + .28 * rnd(i, row + 9)) * (1.12 if row < 2 else 1)
            V, T, N, uv = lock([p, p + o * .010 + A(0, -ln * .36, 0), p + o * .007 + A(-p[0] * .10, -ln * .72, 0), p - o * .004 + A(-p[0] * .24 + .006 * rnd(i, 2), -ln, 0)], .0118 + .002 * rnd(i, 4), .55, (0, 9, -.02), 10); H.add(V, T, N, c, HAIR, .75, .22, uv=uv)
    for a, y, ln in ((-1.32, -.045, .06), (-1.18, -.070, .07), (-.95, -.088, .075), (1.28, -.048, .06), (1.1, -.075, .07), (.9, -.092, .075), (-.35, -.13, .09), (.3, -.135, .085)):  # a few stray silver threads
        p = drape(mass, np.array([(math.sin(a) * .10, y, -math.cos(a) * .115)]), .010)[0][0]; o = unit(p - A(0, p[1], -.02)); V, T, N, uv = lock([p, p + o * .007 + A(0, -ln * .4, 0), p + o * .004 + A(-p[0] * .12, -ln * .75, 0), p + A(-p[0] * .25, -ln, 0)], .0022, .8, (0, 9, -.02), 8); H.add(V, T, N, color(0x9a928c), HAIR, .4, .3, ink=.3, uv=uv)
    for s in (1, -1):
        for i in range(6):
            x = .0035 + .0062 * i; p = drape(f, np.array([(x * s, -.0478 - .0006 * i, -.12), ((x + .011) * s, -.0565 - .0022 * i, -.115), ((x + .0195) * s, -.072 - .0052 * i, -.11), ((x + .020) * s, -.088 - .006 * i, -.105)]), .0055)[0]; p[-1] += A(0, 0, -.004); V, T, N, uv = lock(p, .0072, .6, (0, 9, -.02), 9); H.add(V, T, N, beard * (1.1 + .2 * rnd(i, s)), HAIR, .75, .25, uv=uv)
    for i in range(3): p = drape(f, np.array([(.005 * (i - 1), -.0755, -.12)]), .003)[0][0]; V, T, N, uv = lock([p, p + A(0, -.012, -.004), p + A(0, -.030, -.003)], .0055, .6, (0, 9, -.02), 7); H.add(V, T, N, beard, HAIR, .7, .2, uv=uv)
    # hair: long, swept back from the forehead over the top, and down the back in waves
    def cap(Q0): Q = both(Q0); return np.maximum(f(Q0, False) - .007, np.maximum(.090 - Q[..., 1] - .5 * np.maximum(0, Q[..., 2] - .03), Q[..., 0] - .058 - .2 * np.maximum(0, Q[..., 2])))
    V, T, N = sculpt(cap, (-.11, -.06, -.12), (.11, .15, .14), .0045, .26); H.add(V, T, N, hair * .6, HAIR, .4, .1, uv=np.stack([V[:, 0] * 12, V[:, 2] * 5], 1))
    for layer, n in ((0, 15), (1, 14), (2, 11)):
        for i in range(n):
            u = (i - (n - 1) / 2) / ((n - 1) / 2); x = u * (.058 - .006 * layer) + .004 * rnd(i, layer); w = [rnd(i, 10 * layer + k) for k in range(6)]; out = (.082 + .050 * abs(u)) ; end = .47 - .05 * layer + .05 * w[0]; lift = .0035 * layer; f0 = -.083 + .030 * u * u + .022 * layer
            top = drape(lambda Q: f(Q, False), np.array([(x * .95, .0745 + .004 * w[4] - .008 * u * u, -.11), (x * 1.03 + .002 * w[1], .112, -.060), (x * 1.10, .15, -.010), (x * 1.18, .13, .070)] if layer == 0 else [(x * 1.02, .098 + .018 * layer + .006 * w[4], -.085 + .030 * layer), (x * 1.06, .13, -.030 + .02 * layer), (x * 1.12, .15, .020), (x * 1.18, .13, .075)]), .0)[0]; top = top + np.array([-.001 if layer == 0 else .007, .012, .014, .013])[:, None] * unit(top - A(0, .0, .01)) + A(0, lift, 0) * (np.arange(4) > 0)[:, None]
            V, T, N, uv = lock([*top, (x * 1.32, .045, .122 + lift), (u * out * .95, -.060, .121 + .006 * w[2] + lift), (u * (out + .012) + .016 * w[3], -end * .40, .112 + .012 * w[4] + lift), (u * (out + .02) - .018 * w[3], -end * .70, .130 + .010 * w[5] + lift), (u * (out + .015) + .016 * w[3], -end, .116)], .0168 + .003 * w[1], .42, (0, .03, .01), 18, root=.12); H.add(V, T, N, hair * (1.15 + .35 * w[2]), HAIR, .8, .55, uv=uv)
    for s in (1, -1):                                   # on both sides behind the ear and over the shoulder
        for i in range(5):
            k = i / 4; w = [rnd(i, s * 3 + j) for j in range(4)]; z = .070 + .030 * k
            V, T, N, uv = lock([(.050 * s, .112, .015 + .03 * k), (.082 * s, .066, z * .82), (.095 * s, -.010, z + .006), (.106 * s, -.110, z + .004), ((.128 + .016 * w[0]) * s, -.20, z - .004), ((.138 - .016 * w[1]) * s, -.30, z + .016), ((.126 + .014 * w[2]) * s, -.42 - .03 * w[3], z + .016)], .0155, .45, (0, .03, .01), 15); H.add(V, T, N, hair * (1.15 + .3 * w[1]), HAIR, .8, .55, uv=uv)
    return P, dict(head=(0, 1.63, -.008), hip=(.095, .9), knee=(.108, .5), shoulder=(.205, 1.34), swing=.5)

def enyo():
    P = {n: Part() for n in NAMES}; skin, coat, seam, trousers, leather, hair, ember, pewter = [color(c) for c in (0xd2bfd3, 0x1c1a23, 0x07070b, 0x15131a, 0x100e14, 0x16131d, 0x661208, 0x8c8e96)]; lining = color(0x35121a)
    sh, el, wr = A(.172, 1.365, 0), A(.208, 1.115, .018), A(.212, .885, -.035)
    # ---- slim trousers and tall boots
    def thigh(Q): y = Q[..., 1]; return su(cone(Q, (.070, .93, 0), (.078, .5, -.004), .079, .050), ell(Q, (.075, .75, -.016), (.056, .17, .056)), .04) - .003 * fold(y * 44 + Q[..., 0] * 30 + np.sin(Q[..., 2] * 30)) * (bell(y, .87, .05) + bell(y, .53, .04))
    pair(P, 'thigh', sculpt(thigh, (-.02, .43, -.1), (.18, 1.03, .1), .0062, .26), trousers, CLOTH, .5, .1)
    boots(P, [(.078, .50, -.002), (.084, .08, .012)], .468, (.0545, .034), leather, color(0x08070a), True)
    pair(P, 'shin', sculpt(lambda Q: np.maximum(cone(Q, (.078, .5, -.004), (.079, .42, 0), .0505, .046), .43 - Q[..., 1]), (.01, .42, -.07), (.15, .57, .07), .006, .26), trousers, CLOTH, .5, .1)
    V, T, N = sculpt(lambda Q: su(ell(Q, (0, .95, .003), (.118, .10, .088)), cone(both(Q), (.066, .93, 0), (.07, .85, 0), .076, .07), .04), (-.17, .76, -.12), (.17, 1.07, .12), .0075, .35); P['body'].add(V, T, N, trousers, CLOTH, .5, .1)
    # ---- the coat: fitted, sharp at the shoulders, close at the waist, buttoned to a high collar
    def chest(Q0):
        Q = both(Q0); d = ell(Q, (0, 1.255, .004), (.122, .145, .086)); d = su(d, ell(Q, (.050, 1.268, -.050), (.058, .052, .044)), .05); d = su(d, ell(Q, (0, 1.085, .002), (.099, .13, .074)), .075); d = su(d, ell(Q, (0, .98, .004), (.122, .08, .090)), .05)
        d = su(d, cone(Q, (.030, 1.425, .010), (.150, 1.390, .004), .028, .031), .04); d = su(d, cone(Q, (0, 1.38, .008), (0, 1.48, .004), .057, .0535), .03); return su(d, ell(Q, (.166, 1.384, .002), (.047, .026, .046)), .016)
    def torso(Q):
        x, y, z = Q[..., 0], Q[..., 1], Q[..., 2]; d = chest(Q) - .0035 * fold(y * 40 + np.abs(x) * 26 + np.sin(z * 24)) * bell(y, 1.10, .045) - .003 * fold(np.abs(x) * 44 + y * 30) * bell(y, 1.345, .035) * bell(np.abs(x), .115, .03)
        d = d - .0035 * step(-.050, -.046, x) * step(.016, .012, x) * step(.0, -.02, z); d = np.maximum(d, 1.02 - y); return np.maximum(d, y - 1.458)
    V, T, N = sculpt(torso, (-.24, 1.0, -.14), (.24, 1.47, .13), .0052, .30); P['body'].add(V, T, N, coat, CLOTH, .6, .22)
    n, m = 9, 44; a = np.linspace(.045, 2 * math.pi - .045, m)                                # the collar, open a finger's width in front
    def collar(off): V = []; [V.extend([(math.sin(t) * (mix(.0565, .0515, k) + off) * 1.02, 1.432 + .066 * k + .006 * math.cos(t) * k, -math.cos(t) * (mix(.0565, .0515, k) + off) * .98 + .004) for t in a]) for k in np.linspace(0, 1, n)]; return np.array(V)
    for off, c in ((.0045, coat), (.0005, lining * .5)): V = collar(off); T = strip(m, n, False); N = normals(V, T); k = 1 if off > .002 else -1; good = (N * (V - A(0, 1.46, .004))).sum() * k > 0; P['body'].add(V, T if good else T[:, ::-1], N if good else -N, c, CLOTH, .5, .2, ink=1 if k > 0 else 0)
    P['body'].add(*tube([collar(.0025)[(n - 1) * m + i] for i in range(0, m)], .0032, 7, 60), seam, gloss=.3)
    edge = drape(torso, np.array([(.0145, y, -.13) for y in np.linspace(1.447, 1.075, 16)]), .0006)[0]; P['body'].add(*tube(edge, .0019, 6, 44), seam, ink=.4)
    for s in (1, -1): P['body'].add(*tube(drape(torso, np.array([(s * mix(.108, .066, step(0, 1, k)) * (1 if k < .7 else 1 - .1 * (k - .7)), y, -.11) for k, y in zip(np.linspace(0, 1, 12), np.linspace(1.345, 1.08, 12))]), .0002)[0], .0012, 5, 36), seam, ink=0)
    for y in (1.43, 1.385, 1.337, 1.289, 1.241, 1.193, 1.145, 1.10): p = drape(torso, np.array([(-.002, y, -.13)]), .0022)[0][0]; P['body'].add(*ball(p, (.0062, .0062, .0036), 7), pewter, gloss=.9)
    neck = lambda Q: su(cone(Q, (0, 1.38, .008), (0, 1.60, 0), .0425, .040), cone(both(Q), (.008, 1.44, -.034), (.038, 1.57, .010), .006, .009), .014); V, T, N = sculpt(neck, (-.07, 1.37, -.07), (.07, 1.62, .07), .005, .26); P['body'].add(V, T, N, skin * .86, SKIN, .2, .05)
    # belt and buckle
    band = lambda Q: np.maximum(np.abs(chest(Q) - .0055) - .003, np.abs(Q[..., 1] - 1.062) - .0145); V, T, N = sculpt(band, (-.15, 1.035, -.12), (.15, 1.09, .12), .0036, .26); P['body'].add(V, T, N, leather, CLOTH, .3, .6)
    z = drape(chest, np.array([(0, 1.062, -.12)]), .0125)[0][0][2]
    for x, y, w, h in ((0, .0155, .021, .0028), (0, -.0155, .021, .0028), (-.019, 0, .0028, .017), (.019, 0, .0028, .017), (.004, 0, .014, .0018)): P['body'].add(*brick((x, 1.062 + y, z), (w, h, .0022), .001), pewter, gloss=.9, ink=.5)
    # the skirts of the coat, open in front, to the knee
    rows, m = 20, 64; a = np.linspace(.13, 2 * math.pi - .13, m); prof = spline([(.108, 1.072), (.134, .99), (.160, .88), (.188, .72), (.222, .485)], rows)
    def skirt(off):
        V = []
        for i, (r, y) in enumerate(prof):
            t = i / (rows - 1); g = (fold(a * 5.0 + .5 * np.sin(a * 2)) - .35) * .085 * t + .02 * t * np.sin(a * 3 + 1); rr = r * (1 + g) + off; lift = 1 + .18 * t * (bell(a, .13, .25) + bell(a, 2 * math.pi - .13, .25)); V.append(np.stack([np.sin(a) * rr * 1.03, 0 * a + y + .010 * t * np.sin(a * 4), -np.cos(a) * rr * .84 * lift + .004], 1))
        return np.concatenate(V)
    V1, V2 = skirt(.0018), skirt(-.0022); T = strip(m, rows, False); N = normals(V1, T); good = (N * (V1 - A(0, 0, 0)) * A(1, 0, 1)).sum() > 0; T, N = (T, N) if good else (T[:, ::-1], -N); P['lap'].add(V1, T, N, coat, CLOTH, .6, .22); P['lap'].add(V2, T[:, ::-1], -N, lining, CLOTH, .5, .1, ink=0)
    mid = (V1 + V2) / 2; P['lap'].add(*tube(mid[-m:], .0036, 7, 130, flat=1.5), seam, CLOTH, .3, .2)
    for k in (0, m - 1): P['lap'].add(*tube(mid[k::m], .0030, 7, 40), seam, CLOTH, .3, .2, ink=.5)
    # sleeves to the elbow
    D = unit(el - sh); L = np.linalg.norm(el - sh)
    def sleeve(Q): t = (Q - sh) @ D; d = su(ell(Q, sh + A(-.002, .004, 0), (.043, .034, .044)), cone(Q, sh, sh + D * L * .9, .0425, .0410), .02); d = d - .0035 * fold(t * 62 + 1.4 * np.sin(Q[..., 2] * 40)) * step(.05, .13, t); d = np.maximum(d, t - L * .87); return np.maximum(d, -np.maximum(cone(Q, sh, el, .036, .0365), .15 - t))
    pair(P, 'arm', sculpt(sleeve, (.10, 1.11, -.07), (.27, 1.43, .08), .0044, .30), coat, CLOTH, .6, .22); pair(P, 'arm', ring(sh + D * L * .855, .0405, .0038, D, n=28, flat=2.0), seam, CLOTH, .3, .3)
    for off in (.0485,): pair(P, 'arm', ring(sh + A(-.016, .002, 0), .0425, .0021, (1, -.22, 0), n=28), seam, ink=.3)
    def arm(Q):
        k = unit(wr - el); d = cone(Q, mix(sh, el, .26), el, .033, .0300); d = su(d, cone(Q, el, wr, .0300, .0192), .015); d = su(d, cone(Q, el + k * .015 + A(.003, 0, -.009), el + k * .11, .0235, .016), .025); return hand_sdf(Q, wr, k + A(-.03, 0, .06), .86, d)
    pair(P, 'arm', sculpt(arm, (.13, .69, -.13), (.27, 1.20, .09), .0034, .34), skin, SKIN, .2, .15)
    left = lambda Q: arm(Q * A(-1, 1, 1)); triskele(P['armL'], left, el * A(-1, 1, 1), wr * A(-1, 1, 1), math.pi * 1.14, .0285, .86, 0, .0018)
    # ---- the head
    H = P['head']
    q = dict(eye=(.0350, -.0040, -.0665), eyeball=.0225, lid=(.0202, .0094, .0068, .0030), chinr=.0125, soft=.92, softly=.013, hollow=False, ears=False, frown=.0025, wide=.985, jaw=.60, chin=-.0950, brow=.0075, nose=(.60, -.0055), lips=(.0172, .0054, .0070, .0026), mouth=(0, -.0600), smile=.0026, lipcolor=color(0x8f4454), iris=[color(0xd0201a), color(0x93a0b2)], white=color(0xefe8f0), wing=1.22, lash=[.0005, .0017, .0024, .0019, .0004], lashcolor=color(0x0a070b), skinline=skin * .42,
        browrows=[13, 12], browat=.0200, arch=.0058, browstep=.0022, browlen=.0098, browwide=.0019, browcolor=color(0x120e14), pupil=.16)
    def paint(V):
        x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; c = np.repeat(skin[None], len(V), 0)
        c = c + (bell(x, .0335, .019) * bell(y, .003, .013) * step(-.05, -.07, z) * .30)[:, None] * (color(0x8c6a8e) - c); c = c + (bell(x, .047, .016) * bell(y, -.024, .014) * step(-.03, -.05, z) * .28)[:, None] * (color(0xb57a92) - c); return c + (bell(x, 0, .01) * bell(y, -.031, .01) * step(-.08, -.1, z) * .25)[:, None] * (color(0xb57a92) - c)
    f = make_head(H, q, paint)
    # hair: parted in the middle, straight, falling past the waist
    def cap(Q0): Q = both(Q0); x, y, z = Q[..., 0], Q[..., 1], Q[..., 2]; d = f(Q0, False) - .0085 + .006 * bell(x, 0, .004) * step(.0, .05, y); return np.maximum(d, np.where(z < .0, .083 - .62 * x - .9 * np.maximum(0, z + .055) - y, -.07 - y - z * 0))
    V, T, N = sculpt(cap, (-.11, -.10, -.12), (.11, .15, .14), .0045, .26); H.add(V, T, N, hair * .7, HAIR, .4, .3, uv=np.stack([V[:, 2] * 12 + V[:, 0] * 6, V[:, 1] * 5], 1))
    for s in (1, -1):
        for layer, n in ((0, 10), (1, 9)):
            for i in range(n):                          # from the parting, past the temple, back over the shoulder
                k = (i + .5 * layer) / (n - .5); w = [rnd(i, s * 5 + 7 * layer + j) for j in range(4)]; lift = .004 * layer
                V, T, N, uv = lock([(.002 * s, .1245 - .004 * k + lift, -.066 + .150 * k), ((.040 + .004 * layer) * s, .108 + lift - .016 * k, -.072 + .150 * k), ((.0735 + .004 * layer) * s, .050, -.056 + .118 * k), ((.0845 + .004 * layer) * s, -.035, -.020 + .095 * k), ((.088 + .006 * layer) * s, -.130, .030 + .068 * k), ((.106 - .050 * k) * s, -.27, .098 + .022 * k + lift), ((.112 - .058 * k + .006 * w[0]) * s, -.52, .116 + .014 * k + lift), ((.100 - .055 * k + .010 * w[1]) * s, -.755 + .03 * w[2], .116 + .006 * w[3])], .0165, .36, (0, .03, .005), 17, sharp=.38); H.add(V, T, N, hair * (1.2 + .4 * w[1]), HAIR, .8, .8, uv=uv)
    for layer, n in ((0, 11), (1, 10)):                 # the curtain down her back
        for i in range(n):
            u = (i - (n - 1) / 2) / ((n - 1) / 2); w = [rnd(i, 40 + 9 * layer + j) for j in range(4)]
            V, T, N, uv = lock([(u * .030, .122 - .01 * abs(u), .020 + .02 * layer), (u * .060, .085, .090), (u * .078, .0, .112), (u * .088, -.13, .112 + .006 * layer), (u * .096, -.30, .122 + .005 * layer), (u * .100 + .004 * w[0], -.55, .130 + .004 * layer), (u * .088 + .010 * w[1], -.80 + .03 * w[2], .122)], .0195, .30, (0, .03, .005), 15, sharp=.35); H.add(V, T, N, hair * (1.2 + .4 * w[1]), HAIR, .8, .8, uv=uv)
    for i in range(3):                                  # one ember-red streak from the parting, on her right, falling in front
        V, T, N, uv = lock([(.006, .1275, -.060), (.042 + .003 * i, .113, -.069 + .004 * i), (.0735 + .002 * i, .050, -.064 + .006 * i), (.0865 + .002 * i, -.030, -.050 + .006 * i), (.090 + .004 * i, -.13, -.046 + .004 * i), (.088 + .007 * i, -.23, -.072 - .004 * i), (.086 + .008 * i, -.335, -.112), (.080 + .009 * i, -.47 - .035 * i, -.104)], .0078 + .0012 * (i == 1), .6, (0, .03, .005), 18, sharp=.42); H.add(V, T, N, ember * (1 + .25 * rnd(i, 3)), HAIR, .8, .5, .0, uv=uv)
    return P, dict(head=(0, 1.628, -.006), hip=(.072, .93), knee=(.078, .5), shoulder=(.172, 1.365), swing=.36)

# ---- finish: how hidden every corner is, and a small .glb
def write(name, P, rig):
    parts = {k: p.done() for k, p in P.items() if p.b}; H = A(*rig['head']); allV, allT, k = [], [], 0
    for n, q in parts.items():
        V = q[0] + (H if n == 'head' else 0); allV.append(V); allT.append(q[1] + k); k += len(V)
    allV, allT = np.concatenate(allV), np.concatenate(allT); tree = BVHTree.FromPolygons(allV.tolist(), allT.tolist()); rng = np.random.default_rng(3); rays = unit(rng.normal(size=(14, 3)))
    blob, views, acc, meshes, nodes = bytearray(), [], [], [], []
    def put(a, ctype, kind, target, norm=False, **more):
        a = np.ascontiguousarray(a)
        while len(blob) % 4: blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target, **({'byteStride': a.strides[0]} if target == 34962 else {}))); blob.extend(a.tobytes()); acc.append(dict(bufferView=len(views) - 1, componentType=ctype, count=len(a), type=kind, **({'normalized': True} if norm else {}), **more)); return len(acc) - 1
    tris = 0
    for n, (V, T, N, rgb, shade, ink, uv) in parts.items():
        W = V + (H if n == 'head' else 0); dark = np.ones(len(V)); R = [Vector(r) for r in rays]; D = N @ rays.T
        for i in range(len(V)):
            if ink[i] == 0 and shade[i, 3] > 0: continue
            hit = m = 0; o = Vector(W[i] + N[i] * .004)
            for j in range(len(R)):
                if D[i, j] < .15: continue
                m += 1; h = tree.ray_cast(o, R[j], .11)
                if h[0] is not None: hit += 1 - .7 * h[3] / .11
            dark[i] = 1 - .85 * hit / max(m, 1)
        big = np.abs(V).max(); ip = np.zeros((len(V), 4), np.int16); ip[:, :3] = np.round(V / big * 32767); nn = np.zeros((len(V), 4), np.int8); nn[:, :3] = np.round(N * 127); c = np.round(np.concatenate([np.sqrt(np.clip(rgb, 0, 1)), dark[:, None]], 1) * 255).astype(np.uint8); sh = np.round(np.clip(shade, 0, 1) * 255).astype(np.uint8); ex = np.zeros((len(V), 4), np.uint8); ex[:, 0] = np.round(np.clip(ink, 0, 1) * 255)
        at = dict(POSITION=put(ip, 5122, 'VEC3', 34962, True, min=[int(v) for v in ip[:, :3].min(0)], max=[int(v) for v in ip[:, :3].max(0)]), NORMAL=put(nn, 5120, 'VEC3', 34962, True), COLOR_0=put(c, 5121, 'VEC4', 34962, True), _SHADE=put(sh, 5121, 'VEC4', 34962, True), _INK=put(ex, 5121, 'VEC4', 34962, True), TEXCOORD_0=put(np.round(np.clip(uv / 24 + .5, 0, 1) * 65535).astype(np.uint16), 5123, 'VEC2', 34962, True)); small = len(V) < 65536
        meshes.append(dict(name=n, primitives=[dict(attributes=at, indices=put(T.ravel().astype(np.uint16 if small else np.uint32), 5123 if small else 5125, 'SCALAR', 34963))])); nodes.append(dict(name=n, mesh=len(meshes) - 1, scale=[float(big)] * 3)); tris += len(T)
        me = bpy.data.meshes.new(n); me.from_pydata((W * A(1, 1, -1))[:, [0, 2, 1]].tolist(), [], T.tolist()); ca_ = me.color_attributes.new('paint', 'FLOAT_COLOR', 'POINT'); ca_.data.foreach_set('color', np.concatenate([rgb, np.ones((len(V), 1))], 1).astype(np.float32).ravel()); bpy.context.collection.objects.link(bpy.data.objects.new(n, me))
    while len(blob) % 4: blob.append(0)
    doc = json.dumps(dict(asset=dict(version='2.0', generator='art/people.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))]), separators=(',', ':')).encode(); doc += b' ' * (-len(doc) % 4); path = os.path.join(OUT, f'{name}.glb')
    with open(path, 'wb') as fh: fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(doc) + len(blob)) + struct.pack('<I4s', len(doc), b'JSON') + doc + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    bpy.context.preferences.filepaths.save_version = 0; bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, f'{name}.blend'), compress=True); print('FIGURE', name, 'triangles', tris, 'bytes', os.path.getsize(path), {k: len(v[1]) for k, v in parts.items()})

want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['crow', 'enyo']
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
if 'crow' in want: brush()
for name in want:
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    write(name, *{'crow': crow, 'enyo': enyo}[name]())
