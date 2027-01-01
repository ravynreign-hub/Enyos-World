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
from mathutils.interpolate import poly_3d_calc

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
BENT = {}   # how hollow or ridged a sculpted surface is at every corner, for the paint
bent_key = lambda V: (len(V), round(abs(float(V[0, 0])), 6), round(float(V[0, 1]), 6))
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
    e = .011; BENT[bent_key(V)] = sum(f(V + d) + f(V - d) for d in np.eye(3) * e) / (6 * e)
    return V, T, N
def drape(f, V, off=0.0):  # lays points onto a surface
    for _ in range(12): V = V - f(V)[:, None] * slope(f, V) * .9
    return V + slope(f, V) * off, slope(f, V)

# ---- the parts of a figure: each turns around one joint
HAIR, CLOTH, SKIN, PLAIN = 0, 1, 2, 3   # the brush a surface is painted with
class Part:
    def __init__(self): self.b = []
    def add(self, V, T, N, rgb, brush=PLAIN, much=.5, gloss=0., glow=0., ink=1., uv=None):
        n = len(V); rgb = np.broadcast_to(np.asarray(rgb, float), (n, 3)); b = BENT.get(bent_key(np.asarray(V))) if brush == CLOTH else None
        if b is not None: rgb = rgb * (1 - .62 * step(-.010, -.045, b) + .95 * step(.085, .125, b))[:, None] + A(.012, .013, .019) * step(.095, .140, b)[:, None]
        f = lambda v: np.broadcast_to(np.asarray(v, float), (n,))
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

# ---- a head: sculpted by Dan Ulrich (Blender Studio's Human Base Meshes, CC0), kept in art/heads.npz and reshaped here into a likeness
HEADS = np.load(os.path.join(HERE, 'heads.npz'))
def near(V, c, r, mirror=True):  # how close each point is to a spot, 1 to 0; on both sides of the face
    P = both(V) if mirror else V; return np.exp(-(((P - A(*c)) / A(*np.broadcast_to(r, 3))) ** 2).sum(-1))
def push(V, c, r, d, mirror=True):
    s = np.where(V[:, :1] < 0, -1, 1) if mirror else 1; return V + near(V, c, r, mirror)[:, None] * A(*d) * np.concatenate([np.ones((len(V), 1)) * s, np.ones((len(V), 2))], 1)
def swell(V, c, r, k):           # larger or smaller around a spot
    s = np.where(V[:, :1] < 0, -1, 1); C = np.broadcast_to(A(*c), V.shape) * np.concatenate([s, np.ones((len(V), 2))], 1); return V + (near(V, c, r) * (step(.003, .013, np.abs(V[:, 0])) if c[0] > .01 else 1))[:, None] * (V - C) * (A(*np.broadcast_to(k, 3)) - 1)
def lids(V, E, R, down, up):     # closes the eye a little, sliding the lids over the eyeball
    s = np.where(V[:, 0] < 0, -1, 1); P = both(V) - A(*E); r = np.linalg.norm(P, axis=1); a = np.arctan2(P[:, 1], -P[:, 2]); rho = np.hypot(P[:, 1], P[:, 2])
    k = step(1.75 * R, 1.15 * R, r) * (P[:, 2] < R * .3); b = a - down * k * step(.02, .30, a) * step(1.35, .55, a) + up * k * step(-.02, -.28, a) * step(-1.25, -.5, a)
    Q = P.copy(); Q[:, 1] = np.sin(b) * rho; Q[:, 2] = -np.cos(b) * rho; Q += A(*E); Q[:, 0] *= s; return np.where((k > 0)[:, None], Q, V)
def remold(V, moves, still, soft=.016):  # takes landmarks of a face to new places; everything between follows smoothly. Written for the figure's right side, done on both
    C, D = [], []
    for c, d in [*moves, *[(c, (0, 0, 0)) for c in still]]:
        for s in ((1, -1) if abs(c[0]) > .001 else (1,)): C.append(A(*c) * A(s, 1, 1)); D.append(A(*d) * A(s, 1, 1))
    C, D = np.array(C), np.array(D); phi = lambda r: np.exp(-(r / .046) ** 2) * .6 + np.exp(-(r / .024) ** 2) * .4
    W = np.linalg.solve(phi(np.linalg.norm(C[:, None] - C[None], axis=-1)) + np.eye(len(C)) * soft, D); return V + phi(np.linalg.norm(V[:, None] - C[None], axis=-1)) @ W
def below(V, jaw, wide=.010):  # 1 on the neck, 0 on the face: what lies under the edge of the jaw, given as (z, y) from the chin back to the ear
    z, y = np.array(jaw, float).T; return step(wide * .5, -wide * .5, V[:, 1] - np.interp(V[:, 2], z, y))
class Skin:                      # a surface that things can be laid onto
    def __init__(self, V, F):
        self.V, self.F, self.T = V, F, np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]); self.N = normals(V, self.T)
        if (self.N * (V - A(0, .02, 0))).sum() < 0: self.T = self.T[:, ::-1]; self.N = -self.N
        self.tree = BVHTree.FromPolygons(V.tolist(), self.T.tolist())
    def smooth(self, times):     # normals of a calmer surface, for hair
        N = self.N.copy(); e = np.concatenate([self.F[:, [i, (i + 1) % 4]] for i in range(4)])
        for _ in range(times): M = N.copy(); np.add.at(M, e[:, 0], N[e[:, 1]]); np.add.at(M, e[:, 1], N[e[:, 0]]); N = unit(M)
        return N
    def at(self, h, N): t = self.T[h[2]]; w = np.array(poly_3d_calc([Vector(v) for v in self.V[t]], h[0])); return unit((N[t] * w[:, None]).sum(0))   # a direction between three corners
    def lay(self, P, off=0.):
        P = np.atleast_2d(np.asarray(P, float)); off = np.broadcast_to(off, (len(P),)); out, nn = [], []
        for p, o in zip(P, off):
            h = self.tree.find_nearest(Vector(p)); n = self.at(h, self.N); out.append(A(*h[0]) + n * o); nn.append(n)
        return np.array(out), np.array(nn)
    def ahead(self, P, off=0.): P = np.array(P, float); P[:, 2] = [self.front(p[0], p[1]) for p in P]; return self.lay(P, off)   # straight back from in front, as one draws on a face
    def front(self, x, y): h = self.tree.ray_cast(Vector((x, y, -.4)), Vector((0, 0, 1)), 1); return h[0][2] if h[0] else 9.
def ease_mesh(S, keep, guard):   # fewer triangles away from the face
    me = bpy.data.meshes.new('t'); me.from_pydata(S.V.tolist(), [], S.T.tolist()); ob = bpy.data.objects.new('t', me); bpy.context.collection.objects.link(ob); g = ob.vertex_groups.new(name='g')
    for i, w in enumerate(guard): g.add([i], float(w), 'REPLACE')
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = keep; m.vertex_group = 'g'; m.invert_vertex_group = True; m.vertex_group_factor = 3; e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
    V = np.array([tuple(v.co) for v in e.vertices]); T = np.array([tuple(t.vertices) for t in e.loop_triangles]); bpy.data.objects.remove(ob); return V, T
def clump(points, width, thick=.45, n=18, sides=10, grooves=2, root=.35, peak=.35, tip=.8, out=None, middle=(0, .03, .01), seed=0, calm=.55, wave=0., turns=2.5):
    """A heavy lock of hair: a flattened bundle with furrows along it, that swells and then runs to a point."""
    C = spline(points, n); t = np.linspace(0, 1, n); D = unit(np.gradient(C, axis=0)); m = np.stack([0 * t + middle[0], np.minimum(C[:, 1], middle[1]), 0 * t + middle[2]], 1)
    if wave: O = unit(C - m); k = (wave * step(.22, .6, t))[:, None]; f = (t * turns * 2 * math.pi + seed * 1.3)[:, None]; C = C + np.cross(D, O) * k * np.sin(f) + O * k * .45 * (1 + np.cos(f * 1.0 + .8)); D = unit(np.gradient(C, axis=0))
    O = C - m if out is None else np.broadcast_to(A(*out), C.shape); O = unit(O - D * (O * D).sum(-1, keepdims=True)); W = np.cross(D, O); w = width * np.where(t < peak, mix(root, 1, step(0, peak, t)), np.maximum(0, 1 - np.maximum(0, (t - peak) / (1 - peak)) ** 1.7) ** tip) + .0002
    th = np.arange(sides) * 2 * math.pi / sides + .3; ridge = 1 + .30 * np.cos(th * (grooves * 2 + 1) + seed * 1.7) * (np.sin(th) > -.2); a = seed * .9 + t[:, None] * .8
    X = np.cos(th)[None] * w[:, None]; Y = (np.sin(th) * ridge)[None] * w[:, None] * thick * (1 + .18 * np.sin(th * 2 + a)); V = (C[:, None] + W[:, None] * X[..., None] + O[:, None] * Y[..., None]).reshape(-1, 3)
    T = strip(sides, n); N = normals(V, T); c = np.repeat(C, sides, 0); T, N = (T, N) if ((V - c) * N).sum() > 0 else (T[:, ::-1], -N); N = unit(N + np.repeat(O, sides, 0) * calm); L = np.linalg.norm(np.diff(C, axis=0), axis=1).sum()
    uv = np.stack([np.tile(np.cos(th) * .5, n) * width * 13 + seed * .37 % 1, np.repeat(t, sides) * L * 2.0 + seed * .21 % 1], 1); return V, T, N, uv, np.repeat(t, sides)
def soft(S, calm, P, k):         # the directions a face is lit by: a little smoother than it is, so that light falls on it in clean shapes
    N = S.lay(P)[1]; C = np.array([S.at(S.tree.find_nearest(Vector(p)), calm) for p in P]); return unit(N * (1 - k) + C * k)
def crease(S, hi, lo): ys = np.linspace(hi, lo, 80); z = np.array([S.front(.002, y) for y in ys]); y = ys[np.argmax(z - np.interp(ys, [lo, hi], [z[-1], z[0]]))]; print('MOUTH', y.round(4), z[::8].round(4)); return y
def eyes(H, S, q):
    E0, R = A(*q['eye']), q['eyeball']
    for s in (1, -1):            # s = 1 is the figure's own right
        c = E0 * A(s, 1, 1); iris = q['iris'][0 if s > 0 else 1]; xs = np.linspace(-1.35 * R, 1.35 * R, 41); span = []
        for dx in xs:            # where the lids end, seen from in front
            ok = [y for y in np.arange(-.9 * R, .95 * R, .00035) if dx * dx + y * y < R * R and S.front(c[0] + dx, c[1] + y) > c[2] - math.sqrt(R * R - dx * dx - y * y) + .00005]
            span.append((c[0] + dx, max(ok), min(ok)) if len(ok) > 2 else None)
        span = np.array([p for p in span if p]); span = span if s > 0 else span[::-1]   # from the nose outward
        k = np.ones(5) / 5; sm = lambda v: np.convolve(np.pad(v, 2, 'edge'), k, 'valid'); X, UP, LO = span[:, 0], sm(span[:, 1]), sm(span[:, 2]); print('EYE', s, 'x', X[[0, -1]].round(4), 'up', UP.max().round(4), 'low', LO.min().round(4))
        aim = unit(A(-.03 * s, -.03, -1)); a = unit(np.cross(aim, A(0, 1, 0))); b = np.cross(a, aim); order = np.argsort(X)
        def cap(r, t0, t1, col, glow, rows=6, off=(0, 0)):
            t = np.linspace(t0, t1, rows); th = np.arange(28) * 2 * math.pi / 28; ax = unit(aim + a * off[0] + b * off[1]); a2 = unit(np.cross(ax, A(0, 1, 0))); b2 = np.cross(a2, ax)
            V = (ax * np.cos(t)[:, None, None] + (a2 * np.cos(th)[None, :, None] + b2 * np.sin(th)[None, :, None]) * np.sin(t)[:, None, None]).reshape(-1, 3); T = strip(28, rows); g = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); T = T if (g * V[T[:, 0]]).sum() > 0 else T[:, ::-1]; P = V * r + c
            rgb = np.broadcast_to(col(V) if callable(col) else col, V.shape); roof = np.interp(P[:, 0], X[order], UP[order]) + c[1]; shade = mix(.34, 1, step(-.0002, .0042, roof - P[:, 1]))[:, None]; H.add(P, T, V, rgb * shade if glow < .9 else rgb, PLAIN, 0, 0, glow, 0)
        I = q['irissize']; cap(R, I, 1.35, q['white'], .22, 9); cap(R * 1.003, I * .86, I * 1.06, iris * .08, .3, 3)
        cap(R * 1.002, q['pupil'], I * .9, lambda V: iris * (.5 + 1.1 * step(.6, -.7, (V @ b) / math.sin(I)))[:, None], q['irisglow'], 6); cap(R * 1.004, .001, q['pupil'] + .01, A(.003, .002, .003), .2, 3)
        cap(R * 1.03, .001, .125, A(1, 1, 1), 1, 3, (.20 if a[0] < 0 else -.20, .20)); cap(R * 1.03, .001, .05, A(1, 1, 1), .8, 3, (-.20 if a[0] < 0 else .20, -.20))
        line = lambda Y, lift, fwd: np.array([(x, c[1] + y + lift, min(S.front(x, c[1] + y + lift), c[2] - math.sqrt(max(0, R * R - (x - c[0]) ** 2 - y * y))) - fwd) for x, y in zip(X, Y)])
        top = line(UP, .0003, .0004); wing = top[-1] + A(s * q['wing'], q['wing'] * .62, .0012); V, T, N = tube([*top[::3], top[-1], wing], q['lash'], 6, 30, flat=.9); H.add(V, T, N, q['lashcolor'], ink=0)
        for i in range(q['lashes']):   # single lashes at the outer half
            k = int(mix(.5, .98, i / max(1, q['lashes'] - 1)) * (len(top) - 1)); V, T, N, _, _ = clump([top[k], top[k] + A(s * .0022, .0016, -.0022), top[k] + A(s * (.0045 + .002 * i / 4), .0048, -.0022)], .0006, .6, 5, 4, 0, .9, .1); H.add(V, T, N, q['lashcolor'], ink=0)
        V, T, N = tube(line(LO, -.0003, .0003)[::3], [.0001, .0004, .0006, .0007], 5, 20); H.add(V, T, N, q['lowline'], ink=0)
def brow(H, S, q):
    for s in (1, -1):
        C = spline([(x * s, y, -.11) for x, y in q['brow']], 26); t = np.linspace(0, 1, 26); wide = np.interp(t, np.linspace(0, 1, len(q['browwide'])), q['browwide'])
        for off in (.0007,):
            rows = [S.ahead(C + np.outer(wide * k, A(0, 1, 0)), off + .0009 * (1 - k * k)) for k in (-1, -.4, .4, 1)]; V = np.stack([r[0] for r in rows], 1).reshape(-1, 3); N = np.stack([r[1] for r in rows], 1).reshape(-1, 3); T = strip(4, 26, False); g = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); T = T if (g * N[T[:, 0]]).sum() > 0 else T[:, ::-1]
            H.add(V, T, N, q['browcolor'], HAIR, .5, .1, ink=0, uv=np.stack([np.tile([0, .1, .2, .3], 26) + t.repeat(4) * 2, t.repeat(4) * .8], 1))
        for i in range(q['browhairs']):
            u = i / (q['browhairs'] - 1); j = min(25, int(u * 25)); d = unit(C[min(25, j + 1)] - C[max(0, j - 1)]); k = rnd(i, 2); p = C[j] + A(0, wide[j] * k * .9, 0); tilt = mix(.9, -.25, u) * (1 if k > -.3 else .2); e = p + (d * math.cos(tilt) + A(0, 1, 0) * math.sin(tilt)) * q['browlen']
            V, T, N, uv, _ = clump(S.ahead([p, mix(p, e, .5), e], .0013)[0], .0010, .6, 6, 4, 0, .6, .3); H.add(V, T, N, q['browcolor'] * (1 + .5 * rnd(i, 5)), HAIR, .5, .1, ink=0, uv=uv)
def lipmask(V, q):  # above 0 inside the lips: upper, lower
    x, y = np.abs(V[:, 0]), V[:, 1]; w, h1, h2, m, up = q['lips']; u = np.clip(x / w, 0, 1.3); mid = m + up * u ** 2; s = np.sqrt(np.maximum(0, 1 - u ** 2)); hi = mid + h1 * s * (1 + .22 * bell(u, .24, .16) - .16 * bell(u, 0, .1)); lo = mid - h2 * s ** 1.0
    e = q.get('lipedge', .0006); k = (x < w) * (V[:, 2] < -.055); return k * step(-e, e, hi - y) * (y > mid), k * step(-e, e, y - lo) * (y <= mid), mid
def finer(V, T, where):  # halves the triangles' edges inside a region, so that paint there can have a clean edge
    V = list(V); inside = where(np.array(V)); mids = {}; out = []
    def mid(a, b):
        if not (inside[a] and inside[b]): return None
        k = (min(a, b), max(a, b))
        if k not in mids: mids[k] = len(V); V.append((V[a] + V[b]) / 2)
        return mids[k]
    for a, b, c in T.tolist():
        m = [mid(a, b), mid(b, c), mid(c, a)]; n = sum(q is not None for q in m)
        while n in (1, 2) and not (m[0] is not None and (n == 1 or m[1] is not None)): a, b, c = b, c, a; m = m[1:] + m[:1]
        out += [(a, b, c)] if n == 0 else [(a, m[0], c), (m[0], b, c)] if n == 1 else [(m[0], b, m[1]), (a, m[0], m[1]), (a, m[1], c)] if n == 2 else [(a, m[0], m[2]), (m[0], b, m[1]), (m[2], m[1], c), (m[0], m[1], m[2])]
    return np.array(V), np.array(out)
def smile(V, F, hi, lo, w, up):  # bends the line between the lips into a smile; gives back the points and the height of its middle
    S = Skin(V, F); us = np.linspace(0, .82, 10); found = []
    for u in us: ys = np.linspace(hi, lo, 70); z = np.array([S.front(u * w, y) for y in ys]); found.append(ys[np.argmax(z - np.interp(ys, [lo, hi], [z[-1], z[0]]))])
    b, a = np.polyfit(us ** 2, found, 1); print('SMILE middle', round(a, 4), 'bend', round(b, 4), np.round(found, 4)); u = np.clip(np.abs(V[:, 0]) / w, 0, 1.15); k = near(V, (0, a, -.1), (1, .0125, 1)) * step(1.75, .95, np.abs(V[:, 0]) / w) * (V[:, 2] < -.05); V = V.copy(); V[:, 1] += k * (up - b) * u ** 2; return V, a
def lay_strand(H, hair, warm, points, w, k, thick=.5, tint=0., ink=.9, gloss=.85, start=.3, halo=0., **kw):  # a lock that turns to another color on its way down
    points = np.array(points, float); points[:, 1] += .021 * step(-.05, -.19, points[:, 1])   # below the chin, hair lies where the shoulders are
    V, T, N, uv, t = clump(points, w, thick, seed=k, **{**dict(n=30, sides=10), **kw}); H.add(V, T, N, mix(hair * (1.1 + .5 * rnd(k, 7)) * (1 + halo * (bell(t, .13 + .012 * rnd(k, 13), .035) + .5 * bell(t, .20 + .02 * rnd(k, 14), .012)))[:, None] , warm, (tint * step(start, start + .6, t))[:, None]), HAIR, .9, gloss, uv=uv, ink=ink)
def shell(S, mask, thick, N, grow=0):  # a layer grown over part of a surface; `mask` 1 to 0
    k = (mask[S.T] > .01).all(1); T = S.T[k]; u, inv = np.unique(T, return_inverse=True); return S.V[u] + N[u] * (thick[u] * mask[u] ** .6)[:, None], inv.reshape(-1, 3), u

# ---- what both have: hands, and ink on a forearm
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
        g = cone(Q, (x2, .046 * slim_k, z2 + .016), (x2 + (.018 if slim else .032), .030 * slim_k, z2 - .125), .041 * slim_k, .0335 * slim_k); d = su(d, g, .05); y = Q[..., 1]
        d = d + .0028 * fold(y * 46 + Q[..., 0] * 18 + 2.2 * np.sin(Q[..., 2] * 30)) * bell(y, .12, .045) + .0018 * fold(y * 30 - Q[..., 0] * 30) * bell(y, .24, .06)
        return np.maximum(np.maximum(d, y - top), .012 - y)
    slim_k = .86 if slim else 1.0
    V, T, N = sculpt(f, (x1 - .1, 0, -.19), (x1 + .11, top + .02, .11), .0052, .28); pair(P, 'shin', (V, T, N), col, CLOTH, .5, .5)
    low = lambda Q: np.maximum(np.maximum(f(np.stack([Q[..., 0], np.maximum(Q[..., 1], .030), Q[..., 2]], -1)) - .0035, Q[..., 1] - (.020 if not slim else .014)), np.maximum(-Q[..., 1], np.where((Q[..., 2] > z2 - .045) & (Q[..., 2] < z2 - .012) if not slim else False, .010 - Q[..., 1], -1)))
    pair(P, 'shin', sculpt(low, (x1 - .09, -.005, -.2), (x1 + .1, .035, .1), .004, .35), sole, PLAIN, .2, .1)
    for y in (.150,) if slim else (.215, .150):   # straps, each with a buckle on the outside
        k = (y1 - y) / (y1 - .085); c = A(mix(x1, x2, k), y, mix(z1, z2, k) + (.004 if slim else .006)); R_ = mix(r[0], r[1], k) * (1.10 if slim else 1.13); pair(P, 'shin', ring(c, R_, .0042 if slim else .0055, (0, 1, .16), n=30, flat=2.0), col * .55, CLOTH, .3, .6)
        pair(P, 'shin', brick(c + A(R_ * .70, R_ * .05, -R_ * .70), (.0065, .0085, .0035), .001), A(.17, .17, .20), gloss=.8, ink=.6)
    pair(P, 'shin', ring((x1, top - .004, z1 + (z2 - z1) * .0), r[0] * 1.07, .006 if slim else .009, n=30, flat=1.6), col * .8, CLOTH, .4, .5)

def column(V, jaw, R, mid, start):  # draws the neck, all the way round, into a column that fits the collar; the jaw stays as it is
    k = below(V, jaw, .030) * step(start, start - .050, V[:, 1]); q = V[:, [0, 2]] - A(0, mid); d = np.linalg.norm(q / A(*R), axis=1); to = np.where(d > .6, .6 + .4 * np.tanh((d - .6) / .4), d)
    V = V.copy(); V[:, [0, 2]] = A(0, mid) + q * ((1 + k * (to / (d + 1e-9) - 1)) * (1 - .22 * step(-.158, -.176, V[:, 1])))[:, None]; return V   # and narrower again inside the collar, so that it never shows through the cloth
CROW_JAW = [(-.110, -.1290), (-.080, -.1245), (-.050, -.1080), (-.020, -.0850), (.004, -.0620), (.030, -.0500)]
def crow_head():
    V = HEADS['crowV'].astype(float); V = (V - A(0, .308, -.041)) * A(.895, .93, .93); E, R = A(.0321, .0019, -.0693), .0124
    k = (below(V, CROW_JAW, .030) * step(-.050, -.105, V[:, 1]))[:, None]; V = mix(V, A(0, 0, .010) + (V - A(0, 0, .010)) * A(1.13, 1, 1.06), k); V = column(V, CROW_JAW, (.0625, .0620), .0060, -.050)
    still = [(0, .11, 0), (.074, .05, .02), (0, .05, .10), (.083, -.005, .026), (.083, -.045, .020), (0, .055, -.088), (.050, -.170, .02), (0, -.175, -.015), (0, -.15, .07), tuple(E), (.045, .004, -.064), (.020, .002, -.074)]
    V = remold(V, [((0, -.107, -.090), (0, -.0015, -.0062)), ((0, -.121, -.078), (0, -.0030, -.0040)), ((.026, -.110, -.072), (.0035, -.0015, -.0045)), ((.046, -.092, -.046), (.0030, -.0010, -.0010)), ((.057, -.066, -.010), (.0040, -.0030, 0)), ((.050, -.046, -.058), (-.0030, 0, .0015)), ((.056, -.019, -.050), (.0016, .0020, -.0022)),
        ((.030, .019, -.085), (0, -.0024, -.0036)), ((0, .012, -.090), (0, -.0010, -.0018)), ((0, -.070, -.103), (0, .0010, .0022)), ((.0165, -.037, -.092), (-.0016, .0005, 0))], still)
    V = push(V, (0, -.034, -.112), (.011, .010, .02), (0, -.0008, -.0025)); V = push(V, (.027, -.066, -.090), (.010, .010, .03), (.0015, .0030, .0010)); V = swell(V, E, (.019, .015, .03), (1.16, 1.14, 1.08)); R *= 1.13; E = E + A(0, 0, .0010); V = lids(V, E, R, .07, .15); V, _ = smile(V, HEADS['crowF'].astype(int), -.060, -.080, .0262, .0062); return V, E, R
ENYO_JAW = [(-.110, -.1260), (-.085, -.1230), (-.050, -.1060), (-.020, -.0820), (.004, -.0600), (.030, -.0480)]
def enyo_head():
    V = HEADS['enyoV'].astype(float) - A(0, 1.536, -.052); E, R = A(.0329, -.0016, -.0694), .0120
    V = mix(V, A(0, 0, .010) + (V - A(0, 0, .010)) * A(.78, 1, .78), (below(V, ENYO_JAW, .030) * step(-.060, -.100, V[:, 1]))[:, None]); V[:, 2] -= .012 * step(-.105, -.165, V[:, 1]) * below(V, ENYO_JAW, .030); V = column(V, ENYO_JAW, (.0475, .0475), .0050, -.085)   # a slender neck; the jaw stays as it is
    still = [(0, .10, 0), (.072, .05, .02), (0, .03, .10), (.086, -.005, .022), (.083, -.045, .016), (0, .05, -.087), (.042, -.165, .02), (0, -.170, -.012), (0, -.15, .07), tuple(E), (.046, -.001, -.064), (.021, -.002, -.076)]
    V = remold(V, [((0, -.104, -.0925), (0, .0030, -.0062)), ((0, -.118, -.078), (0, .0040, -.0060)), ((.020, -.108, -.080), (-.0036, .0044, -.0030)), ((.040, -.095, -.052), (-.0070, .0056, -.0020)), ((.058, -.068, -.012), (-.0054, .0034, 0)), ((.050, -.050, -.058), (-.0050, .0010, 0)), ((.058, -.020, -.050), (-.0026, .0026, -.0010)), ((.070, -.010, -.010), (-.0040, 0, 0)),
        ((0, -.063, -.1054), (0, .0030, .0030)), ((0, -.079, -.1030), (0, .0044, .0016)), ((.024, -.070, -.090), (-.0046, .0036, .0004)), ((0, -.089, -.0955), (0, .0044, .0016)), ((0, -.034, -.115), (0, .0028, .0026)), ((.016, -.038, -.094), (-.0018, .0020, 0)), ((0, .008, -.090), (0, 0, .0014)), ((.030, .020, -.083), (0, .0010, .0006))], still)
    V = swell(V, (0, -.030, -.108), (.016, .012, .022), (.92, .94, .97)); V = swell(V, (0, -.066, -.098), (.024, .013, .014), (1.06, 1.18, 1.05)); V = swell(V, E, (.021, .018, .03), (1.50, 1.60, 1.20)); R *= 1.45; E = E + A(0, 0, .0034)
    V = push(V, (.046, .000, -.066), (.007, .007, .02), (.0006, .0028, 0)); V = lids(V, E, R, .27, .07); V, m = smile(V, HEADS['enyoF'].astype(int), -.056, -.078, .0186, .0028); return V, E, R, m

def crow():
    P = {n: Part() for n in NAMES}; skin, shirt, seam, trousers, leather, hair, beard, steel = [color(c) for c in (0xcf9f88, 0x26272f, 0x0d0d13, 0x38322f, 0x5e3a20, 0x1b1412, 0x2a1e18, 0xb9bdc6)]
    sh, el, wr = A(.205, 1.34, 0), A(.281, 1.105, .038), A(.262, .890, -.085)
    # ---- legs
    def thigh(Q): y = Q[..., 1]; d = su(cone(Q, (.090, .85, 0), (.108, .5, -.004), .082, .066), ell(Q, (.10, .72, -.022), (.07, .17, .068)), .04); return d - .011 * fold(y * 23 + Q[..., 0] * 22 + np.sin(Q[..., 2] * 24)) * (bell(y, .84, .06) + bell(y, .53, .05)) + .007 * fold(y * 11 - Q[..., 0] * 34)
    pair(P, 'thigh', sculpt(thigh, (-.02, .41, -.12), (.22, 1.02, .12), .0068, .26), trousers, CLOTH, .6, .05)
    def shin(Q): y = Q[..., 1]; d = su(cone(Q, (.108, .5, -.004), (.128, .24, .010), .067, .058), ell(Q, (.118, .40, .022), (.060, .10, .058)), .03); return np.maximum(d - .012 * fold(y * 27 + 2 * np.sin(Q[..., 2] * 22 + Q[..., 0] * 9)) * (bell(y, .46, .05) + bell(y, .345, .03)), .26 - y)
    pair(P, 'shin', sculpt(shin, (.01, .24, -.1), (.21, .6, .11), .0062, .26), trousers, CLOTH, .6, .05)
    boots(P, [(.124, .33, .008), (.138, .08, .012)], .318, (.066, .050), leather, color(0x120c09), False)
    hips = lambda Q: su(ell(Q, (0, .88, .004), (.142, .09, .098)), cone(both(Q), (.080, .86, 0), (.098, .8, 0), .072, .078), .05); V, T, N = sculpt(hips, (-.22, .72, -.14), (.22, 1.02, .14), .0075, .35); P['body'].add(V, T, N, trousers, CLOTH, .6, .05)
    # ---- a black shirt with short sleeves, over broad shoulders
    def chest(Q0):
        Q = both(Q0); d = ell(Q, (0, 1.245, .006), (.178, .170, .116)); d = su(d, ell(Q, (.078, 1.285, -.060), (.084, .058, .050)), .05); d = su(d, ell(Q, (0, 1.03, -.004), (.134, .18, .102)), .09); d = su(d, ell(Q, (0, .88, .004), (.180, .115, .126)), .06); d = su(d, cone(Q, (0, 1.36, .012), (0, 1.50, -.002), .075, .0745), .035)
        d = su(d, cone(Q, (.030, 1.435, .018), (.165, 1.375, .010), .034, .046), .05); return su(d, ell(Q, (.196, 1.338, .002), (.058, .060, .060)), .05)
    def torso(Q):
        x, y, z = Q[..., 0], Q[..., 1], Q[..., 2]; w = .6 * np.sin(z * 21 + x * 8); d = chest(Q)
        d = d - .013 * fold(y * 20 + np.abs(x) * 14 + w) * bell(y, .96, .09) - .010 * fold(y * 17 - np.abs(x) * 26 + w * 1.5) * bell(y, 1.16, .09) * step(.03, .12, np.abs(x)) - .009 * fold(np.abs(x) * 24 + y * 18) * bell(y, 1.33, .05) * bell(np.abs(x), .15, .04)
        d = d + .003 * bell(np.abs(x), .0, .010) * step(1.30, 1.34, y) * step(0, -.03, z); d = np.maximum(d, .838 + .006 * np.sin(x * 20 + z * 13) - y); d = ss(d, cone(Q, (0, 1.36, .020), (0, 1.6, -.014), .0560, .0740), .004); return np.maximum(d, y - 1.462 - .22 * z)
    V, T, N = sculpt(torso, (-.29, .82, -.16), (.29, 1.49, .16), .0062, .28); P['body'].add(V, T, N, shirt, CLOTH, .45, .08)
    neck = lambda Q: su(su(cone(Q, (0, 1.33, .014), (0, 1.415, .020), .058, .046), cone(both(Q), (.012, 1.415, -.040), (.030, 1.42, -.020), .008, .008), .02), cone(both(Q), (.01, 1.43, .03), (.11, 1.38, .02), .034, .03), .04); V, T, N = sculpt(neck, (-.14, 1.32, -.1), (.14, 1.62, .1), .0055, .26); P['body'].add(V, T, N, skin * .92, SKIN, .25, .05)
    a = np.arange(40) * 2 * math.pi / 40; rim = np.stack([np.sin(a) * .0705, 0 * a, np.cos(a) * .0705 + .001], 1); rim[:, 1] = 1.4605 + .22 * rim[:, 2]; P['body'].add(*tube(rim, .0062, 8, closed=True, flat=1.5), seam, CLOTH, .3)
    line = drape(chest, np.array([(0, y, -.14) for y in np.linspace(1.445, 1.318, 9)]), .0015)[0]
    for dx in (-.0125, .0125): P['body'].add(*tube(line + A(dx, 0, 0), .0017, 6, 24), seam, ink=.3)
    P['body'].add(*tube(drape(chest, np.array([(x, 1.317, -.14) for x in np.linspace(-.0125, .0125, 5)]), .0015)[0], .0017, 6, 8, up=(0, 1, 0)), seam, ink=.3)
    for y in (1.412, 1.362): p = drape(chest, np.array([(0, y, -.14)]), .0035)[0][0]; P['body'].add(*ball(p, (.0062, .0062, .003), 7), steel, gloss=.9)
    hem = np.stack([np.sin(a), 0 * a, np.cos(a)], 1); hem = drape(torso, hem * A(.17, 0, .12) + np.stack([0 * a, .858 + .006 * np.sin(np.sin(a) * 3.4 + np.cos(a) * 1.5), 0 * a], 1), .0002)[0]; P['body'].add(*tube(hem, .0016, 5, closed=True), seam, ink=0)
    cuff = mix(sh, el, .74); D = unit(el - sh)
    def sleeve(Q): t = (Q - sh) @ D; d = su(np.linalg.norm(Q - sh, axis=-1) - .0665, cone(Q, sh, cuff, .067, .0655), .02); d = d - .009 * fold(t * 34 + 1.6 * np.sin(Q[..., 2] * 30 + Q[..., 0] * 12)) * step(.02, .08, t); d = np.maximum(d, t - .182); return np.maximum(d, -np.maximum(cone(Q, sh, cuff + D * .06, .055, .0575), .12 - t))
    pair(P, 'arm', sculpt(sleeve, (.11, 1.1, -.1), (.35, 1.43, .1), .0052, .28), shirt, CLOTH, .45, .08); pair(P, 'arm', ring(sh + D * .180, .0615, .0042, D, n=30, flat=1.5), seam, CLOTH, .3)
    def arm(Q):
        d = cone(Q, sh, el, .052, .046); d = su(d, ell(Q, mix(sh, el, .55) + A(0, 0, -.018), (.038, .085, .036)), .03); d = su(d, cone(Q, el, wr, .0445, .0285), .02); k = unit(wr - el); d = su(d, cone(Q, el + k * .01 + A(.006, 0, -.016), el + k * .13 + A(0, 0, -.006), .034, .022), .03); d = su(d, cone(Q, el + k * .02 + A(-.008, 0, .012), el + k * .12, .032, .022), .03)
        return hand_sdf(Q, wr, k + A(-.02, 0, .10), 1.06, d)
    pair(P, 'arm', sculpt(arm, (.16, .66, -.17), (.345, 1.24, .1), .0040, .34), skin, SKIN, .3, .12)
    left = lambda Q: arm(Q * A(-1, 1, 1)); triskele(P['armL'], left, el * A(-1, 1, 1), wr * A(-1, 1, 1), math.pi * .84, .042, 1.18, .0095, .0021)
    # ---- the head, shaved at the sides
    H = P['head']; V, E, R = crow_head()
    S = Skin(V, HEADS['crowF'].astype(int)); x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; near_face = near(V, (0, -.02, -.09), (.06, .09, .06)); fv, ft = ease_mesh(S, .62, np.clip(near_face * 1.4 + near(V, (.080, -.006, .010), (.016, .05, .035)) * 1.5 + .5 * step(-.05, -.08, V[:, 1]), 0, 1)); hid = fv[:, 1] > -.205; ft = ft[hid[ft].all(1)]
    q = dict(eye=E, eyeball=R, iris=[color(0x58807c)] * 2, irisglow=.30, irissize=.50, pupil=.19, white=color(0xd9cdc2), wing=.0012, lash=[.0003, .0009, .0013, .0013, .0003], lashes=0, lashcolor=color(0x170d09), lowline=skin * .30, lips=(.0255, .0050, .0084, -.0718, .0062),
        brow=[(.0115, .0172), (.022, .0190), (.035, .0212), (.047, .0196), (.056, .0150)], browwide=[.0024, .0034, .0032, .0022, .0006], browhairs=36, browlen=.0046, browcolor=color(0x2c1b12))
    def scalp(V):  # where the long hair grows: over the top, between the shaved sides
        x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; return step(.064, .054, x - .10 * np.maximum(0, z)) * step(.072, .086, y + .5 * np.maximum(0, z + .02) + 4.2 * x * x - .002 * np.sin(x * 190))
    def edge(V): x, z = np.abs(V[:, 0]), V[:, 2]; c = -.040 - .62 * np.maximum(0, .052 - x) + .55 * np.maximum(0, x - .058); return mix(c, .016, step(-.046, -.021, z))   # the beard's upper edge: low on the cheek, up in front of the ear to its top
    def bearded(V):
        x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; k = step(.003, -.004, y - edge(V)) * mix(step(.018, .004, z), step(.006, -.001, z), step(-.050, -.040, y)) * (1 - below(V, CROW_JAW, .006))
        mouth = ((x / .0270) ** 2 + ((y + .0733) / .0078) ** 2); k = k * step(.9, 1.15, mouth); return np.maximum(k, step(.0305, .027, x) * step(-.0685, -.0655, y) * step(-.0475, -.0515, y) * (z < -.07))
    def paint(V):
        x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; c = np.repeat(skin[None], len(V), 0)
        for k, to in ((near(V, (.044, -.024, -.075), (.017, .013, .03)) * .34, 0xb5604c), (near(V, (0, -.036, -.113), (.014, .010, .02)) * .55, 0xb5604c), (near(V, (.0335, .009, -.075), (.019, .0055, .03)) * .75, 0x6a3a2e), (near(V, (.013, .004, -.075), (.005, .010, .02)) * .6, 0x6a3a2e), (near(V, (.033, -.014, -.072), (.016, .004, .02)) * .45, 0x8a4c3e), (near(V, (.052, -.040, -.058), (.012, .016, .03)) * .5, 0x7d4636), (near(V, (0, .05, -.095), (.03, .02, .03)) * .30, 0xf0bf9c), (near(V, (0, -.008, -.105), (.004, .024, .02)) * .5, 0xf3c6a4), (near(V, (.040, -.012, -.083), (.010, .005, .02)) * .4, 0xf0bf9c)): c = c + k[:, None] * (color(to) - c)
        a, b, _ = lipmask(V, q); c = c + a[:, None] * (color(0x74423a) - c); c = c + b[:, None] * (color(0x99604f) - c)
        c = c + (.8 * step(.35, .55, near(V, (0, -.0300, -.118), (.0032, .0030, .03))))[:, None] * (color(0xffe6d0) - c)
        c = c * (1 - .42 * below(V, CROW_JAW, .006) * step(.03, -.02, z))[:, None]
        shaved = step(.020, .034, y + .9 * np.maximum(0, z + .030)) * step(.040, .050, x) * step(-.060, -.040, z); shaved = np.maximum(shaved, step(-.02, .02, z - .03) * step(-.085, -.055, y)); ear = step(.0735, .0765, x) * step(.045, .034, y) * step(-.05, -.04, y); shaved = shaved * (1 - ear)
        c = c + shaved[:, None] * .80 * (color(0x4a3c35) - c); c = c + (np.maximum(scalp(V), .75 * step(.056, .076, y + .5 * np.maximum(0, z + .02) + 3. * x * x) * step(.070, .055, x)) * .95)[:, None] * (hair - c); return c + (np.clip(bearded(V) + .55 * step(.014, -.004, y - edge(V)) * mix(step(.022, .008, z), step(.008, .000, z), step(-.050, -.040, y)) * (1 - below(V, CROW_JAW, .010)) * step(1.0, 1.25, (x / .0270) ** 2 + ((y + .0733) / .0078) ** 2), 0, 1) * .92)[:, None] * (beard * .8 - c)
    calm = S.smooth(5); fn = soft(S, calm, fv, .35); H.add(fv, ft, fn, paint(fv), SKIN, .22, .12, ink=.7 * (1 - .85 * np.clip(1.2 * near(fv, (.012, -.038, -.104), (.014, .014, .03)), 0, 1))); eyes(H, S, q); brow(H, S, q)
    V_, T_, N_ = tube(S.ahead([(u * .0262, -.0718 + .0062 * u * u, -.12) for u in np.linspace(-1, 1, 15)], .0002)[0], [.0003, .0008, .0006, .0008, .0003], 5, 30); H.add(V_, T_, N_, color(0x2c130f), ink=0)
    # steel: a ring under the nose, a small one through the left nostril; an open hole in each earlobe, a black stud above the left
    tip = S.lay([(0, -.0455, -.112)])[0][0]; V_, T_, N_ = ring(tip + A(0, -.0046, -.0022), .0062, .00105, (0, -.42, 1), n=32); H.add(V_, T_, N_, steel, gloss=1., ink=.35); ala = S.lay([(-.0165, -.0385, -.100)])[0][0]; V_, T_, N_ = ring(ala + A(-.0002, -.0015, .0005), .0046, .0008, (.55, .0, -.9), n=22); H.add(V_, T_, N_, steel, gloss=1., ink=.35)
    low = both(S.V)[(np.abs(S.V[:, 0]) > .0765) & (S.V[:, 1] > -.06) & (S.V[:, 1] < .03) & (S.V[:, 2] > -.03) & (S.V[:, 2] < .04)]; lobe = low[low[:, 1] < low[:, 1].min() + .010].mean(0); print('LOBE', lobe, low.min(0), low.max(0))
    for s in (1, -1):
        c_ = A(abs(lobe[0]) * s, lobe[1] - .0005, lobe[2] - .001); ax_ = unit(A(1, 0, -.45 * s)); H.add(*ring(c_, .0062, .0023, ax_, n=24), skin * .9, SKIN, .2, .1, ink=.5)
        V_, T_, N_ = ball((0, 0, 0), (.0030, .0058, .0058), 12); b_ = unit(np.cross(ax_, A(0, 1, 0))); M_ = np.stack([ax_, A(0, 1, 0), b_]); M_ = M_ if np.linalg.det(M_) > 0 else M_ * A(1, 1, -1)[:, None]; H.add(V_ @ M_ + c_, T_, N_ @ M_, A(.022, .015, .012), gloss=.6, ink=0)
    H.add(*ball(S.lay([(-.085, lobe[1] + .0175, lobe[2] + .004)], .0008)[0][0], .0027, 7), A(.006, .006, .008), gloss=.9, ink=.4)
    # the beard: full and close to the jaw, grown over the face itself, then tufts
    calm = S.smooth(6); clear = lambda P: step(.013, .018, np.linalg.norm(np.atleast_2d(P) * A(1, 1, 1) * np.where(np.atleast_2d(P)[:, :1] < 0, -1, 1) ** np.array([1, 0, 0]) - A(abs(lobe[0]), lobe[1], lobe[2]), axis=1)); m_ = bearded(S.V) * clear(S.V); px, py, pz = np.abs(S.V[:, 0]), S.V[:, 1], S.V[:, 2]; th_ = .0035 - .0022 * step(-.045, .010, py) + .0125 * step(-.070, -.108, py) * step(.01, -.05, pz) + .004 * step(.05, .03, px) * step(-.06, -.09, py); V_, T_, u_ = shell(S, step(.3, 1, m_), th_, calm); N_ = normals(V_, T_); H.add(V_, T_, N_, beard * 1.05, HAIR, .7, .05, uv=np.stack([V_[:, 0] * 16 + V_[:, 2] * 9, V_[:, 1] * 6], 1), ink=.8)
    B = Skin.__new__(Skin); B.V, B.T, B.N = V_, T_, N_; B.tree = BVHTree.FromPolygons(V_.tolist(), T_.tolist())
    light = color(0x4c3a2d)
    jz, jy = np.array(CROW_JAW).T; jawy = lambda z: float(np.interp(z, jz, jy))
    def floor_(x, z, k): return mix(-.174 + 14. * x * x, jawy(z) - .010, float(step(-.072, -.028, z))) + .006 * rnd(k, 31)   # how far down the beard reaches: long at the chin, short towards the ear
    for row in range(10):        # long locks that run down and forward along the jaw, then hang free from the chin
        n = (18, 19, 20, 20, 19, 18, 17, 15, 13, 11)[row]
        for i in range(n):
            k = i + row * 31; a = (i - (n - 1) / 2) / ((n - 1) / 2) * 1.62 + rnd(i, row) * .05; co = max(0, math.cos(a)); y0 = -.036 - .0098 * row - .006 * co * (row < 6) + .002 * rnd(k, 3); p, o = B.lay([(math.sin(a) * .085, y0, -.012 - co * .105)], -.0015); p, o = p[0], o[0]
            if bearded(p[None] - o * .006)[0] < .35 or clear(p)[0] < .9 or (abs(p[0]) < .034 and p[1] > -.0835): continue
            path, q, end = [p], p, floor_(p[0], p[2], k); ln = min(mix(.034, .060, co), max(.012, (p[1] - end) / (.55 if co < .4 else 1))); 
            for st in range(1, 6):
                free = q[1] < jawy(q[2]) + .004 or (row > 5 and co > .5); d_ = unit(A(-q[0] * (5.5 if free else 2.5), -1, -.9 * (1 - co) if not free else .10 * co)); q = q + d_ * ln / 5
                if not free: q = B.lay([q], .0022 + .0010 * math.sin(st * .6))[0][0]
                q = A(q[0], max(q[1], end), q[2]); path.append(q)
            if np.linalg.norm(path[-1] - path[-2]) < 1e-4: path = path[:-1]
            c_ = mix(beard, light, np.clip(.42 + .40 * rnd(i, row + 9), 0, 1)) * (.9 + .2 * rnd(i, row + 2)); V2, T2, N2, uv2, t2 = clump(path, .0062 + .0014 * rnd(i, 4) + .0012 * co, .5, 11, 7, 2, .25, .35, .8, seed=k, middle=(0, 9, -.03), wave=.0022, turns=1.1); H.add(V2, T2, N2, c_ * (.62 + .55 * t2)[:, None], HAIR, .8, .22, uv=uv2, ink=.25 if co > .5 else .1)
    for s in (1, -1):            # in front of the ears: short, close, lying downward
        for row in range(7):
            for i in range(6):
                y0 = .0115 - .0090 * row + .003 * rnd(i, row + 40); z0 = -.030 + .0060 * i + .002 * rnd(i, row + 50) - .0010 * row; p = np.array([(.075 * s, y0, z0), (.075 * s, y0 - .008, z0 - .0012), (.075 * s, y0 - .0165, z0 - .0035)])
                if bearded(S.lay(p[:1])[0])[0] < .4 or z0 > .001 or clear(p).min() < .9: continue
                t_ = .0008 + .0005 * min(row, 4); V2, T2, N2, uv2, t2 = clump(S.lay(p, [-.0004, t_ + .0006, t_])[0], .0028, .5, 7, 6, 1, .3, .4, .9, seed=i + row * 7 + 300, middle=(0, 9, -.03)); H.add(V2, T2, N2, mix(beard, light, np.clip(.45 + .45 * rnd(i, row + 60), 0, 1)) * (.8 + .3 * t2)[:, None], HAIR, .8, .12, uv=uv2, ink=0)
    for s in (1, -1):            # the moustache: swept outward above the lip, past the corners of the mouth
        for row in range(2):
            for i in range(8):
                u = i / 7; p = S.lay([(mix(.0025, .020, u) * s, -.0545 - .0015 * u - .004 * row, -.12), (mix(.007, .026, u) * s, -.0560 - .0035 * u - .004 * row, -.115), (mix(.015, .032, u) * s, -.0620 - .0065 * u - .002 * row, -.108), (mix(.0235, .0375, u) * s, -.0665 - .0150 * u - .001 * row, -.10)], [.0005, .0042, .0045, .0020])[0]; V2, T2, N2, uv2, t2 = clump(p, .0034, .6, 9, 6, 1, .35, .4, .9, seed=i + row * 9, middle=(0, 9, -.03)); H.add(V2, T2, N2, mix(beard, light, .5 + .45 * rnd(i, s + row)) * (.75 + .45 * t2)[:, None], HAIR, .8, .12, uv=uv2, ink=.25)
    # hair: combed back from the forehead with height, one side falling past the face, the rest behind the ear, in loose waves to the back
    hm = np.minimum(scalp(S.V), scalp(S.V * A(1.14, 1, 1))) * step(-.090, -.066, S.V[:, 2]); hm = step(.45, 1, hm); V_, T_, u_ = shell(S, hm, .0015 + .012 * step(-.07, -.02, S.V[:, 2]), calm); H.add(V_, T_, calm[u_], hair * .7, HAIR, .5, .15, uv=np.stack([V_[:, 0] * 14, V_[:, 2] * 5 - V_[:, 1] * 4], 1), ink=0)
    warm = color(0x4a2a1a); strand = lambda points, w_, k, thick=.5, tint=0., **kw: lay_strand(H, hair, warm, points, w_, k, thick, tint, **{**dict(wave=.022, turns=2.6 + .5 * rnd(k, 11), n=36, sides=14, grooves=3), **kw}); top = lambda P, off: S.lay(P, off)[0]
    for i in range(34):          # the hairline itself: many thin locks combed back, that rise out of the skin little by little
        u = (i - 16.5) / 16.5; w = [rnd(i, 200 + j) for j in range(3)]; x = u * .055; strand(top([(x, .0770 - .0120 * u * u + .0045 * w[0], -.11 + .040 * u * u), (x * 1.01 + .002 * w[1], .0900 - .006 * u * u, -.097 + .036 * u * u), (x * 1.03 + .003, .106, -.072), (x * 1.06 + .004, .128, -.034)], [-.0022, .0006, .0046, .0085]), .0046 + .0010 * w[2], i + 300, .45, n=11, sides=6, grooves=1, wave=0, root=.25, peak=.55, ink=.15)
    for layer, n in ((0, 6), (1, 5)):
        for i in range(n):
            u = (i - (n - 1) / 2) / ((n - 1) / 2); w = [rnd(i, 10 * layer + k) for k in range(6)]; x = u * (.050 - .010 * layer); lf = .006 * layer; d = .006 * w[0]
            p = top([(x * .96, .0875 - .012 * u * u + .010 * layer, -.095 + .030 * u * u + .018 * layer), (x + .003, .104 - .004 * u * u, -.074 + .016 * u * u + .01 * layer), (x * 1.06 + .004, .14, -.030), (x * 1.16 + .003, .15, .030), (x * 1.3, .10, .10)], [-.011, .0020 + lf, .0095 + lf, .0105 + lf, .0100 + lf]); sp = u * .100 + .008 * w[1]
            strand([*p, (u * .078, .020, .104 + lf), (u * .088 + .010 * w[2], -.080, .100 + lf), (sp + .016 * w[3], -.175, .116 + d), (sp * 1.1 - .016 * w[3], -.265, .132 + d), (sp * 1.05 + .014 * w[4], -.35, .124), (sp * .95 - .006 * w[5], -.43 - .03 * w[0], .128)], .0300 + .004 * w[1], i + layer * 20, tint=.30, root=.16, peak=.22, halo=.2)
    for i in range(7): u = (i - 3) / 3; strand([*top([(u * .035, .13, .03), (u * .060, .08, .10), (u * .070, .01, .11)], [.006, .010, .010]), (u * .078, -.07, .088), (u * .088, -.15, .094), (u * .098, -.24, .116), (u * .088, -.34, .120), (u * .080, -.40, .118)], .0260, i + 400, .35, tint=.2, wave=.006, root=.2)
    for i in range(4):           # over the right temple and down in front of that shoulder
        k = i / 3; w = [rnd(i, 60 + j) for j in range(5)]; p = top([(.040 + .010 * k, .074 + .004 * k, -.10 + .05 * k), (.050 + .010 * k, .104, -.060 + .05 * k), (.10, .075, -.030 + .055 * k)], [.001, .014, .011])
        strand([*p, (.0905 + .003 * w[0], .020, -.018 + .055 * k), (.094 + .004 * w[1], -.045, -.022 + .060 * k), (.106 + .010 * w[2], -.110, -.030 + .060 * k), (.104 - .012 * w[2] + .016 * k, -.170, -.046 + .055 * k), (.122 + .012 * w[3], -.235, -.085 + .050 * k), (.108 - .012 * w[3] + .02 * k, -.300 + .02 * w[4], -.128 + .035 * k), (.116 + .010 * w[1], -.355 - .03 * w[0], -.130 + .03 * k)], .0235 + .003 * w[2], i + 50, tint=.6, root=.12, halo=.2)
    def left(k, w): return [(-.078, .050, .050 + .030 * k), (-.084, -.015, .054 + .032 * k), (-.088, -.085, .052 + .032 * k), (-.098 - .006 * k, -.150, .036 + .036 * k), (-.112 - .018 * k, -.212, .000 + .040 * k), (-.120 - .026 * k, -.272, -.056 + .040 * k), (-.112 - .032 * k + .005 * w[0], -.334, -.106 + .034 * k), (-.108 - .036 * k + .008 * w[1], -.392 - .030 * w[2], -.124 + .030 * k)]
    def over(points, gap):       # the same path, but resting on the shirt wherever it would sink into it
        C = spline(points, 16); up = lambda C: A(0, 1.606, -.008) + np.stack([np.abs(C[:, 0]), C[:, 1] + .021 * step(-.05, -.19, C[:, 1]), C[:, 2]], 1); cloth = lambda C: np.minimum(chest(up(C)), sleeve(up(C)))
        for _ in range(8): d = cloth(C); g = unit(np.stack([(cloth(C + e) - cloth(C - e)) for e in np.eye(3) * .003], 1)); C = C + g * np.maximum(0, gap - d)[:, None]
        C[1:-1] = (C[:-2] + C[1:-1] * 2 + C[2:]) / 4; return C
    for i in range(6):           # behind the left ear and over that shoulder, side by side
        k = i / 5; w = [rnd(i, 80 + j) for j in range(5)]; p = top([(-.046, .112, -.014 + .05 * k), (-.060, .10, .032 + .03 * k)], [.010, .012]); strand(over([*p, *left(k, w)], .017), .0200 + .003 * w[1], i + 70, tint=.35, root=.12, wave=.0095, turns=1.9 + .15 * w[3])
    for i in range(7):           # fine loose strands
        w = [rnd(i, 120 + j) for j in range(5)]
        if i % 2: strand([top([(.048, .108, -.05 + .012 * i)], .016)[0], (.094 + .004 * w[0], .03, -.01 + .010 * i), (.108 + .012 * w[1], -.07, .0 + .008 * i), (.100 - .01 * w[1], -.16, -.02 + .010 * i), (.140 + .01 * w[2], -.25, -.05 + .012 * i), (.126 + .012 * w[3], -.34, -.09 + .016 * i)], .0040, i + 90, .6, tint=.8, sides=6, grooves=0)
        elif i != 2: k = i / 6; strand(over([top([(-.052, .108, .02 + .03 * k)], .015)[0], *[A(*q_) + A(-.008 - .004 * k, 0, -.004) for q_ in left(k, w)]], .026), .0036, i + 90, .6, tint=.5, sides=6, grooves=0, wave=.007, turns=1.9)
        s = 1 if i % 2 else -1; w = [rnd(i, 120 + j) for j in range(5)]; strand([top([(s * .048, .108, -.05 + .012 * i)], .016)[0], (s * (.094 + .004 * w[0]), .03, -.01 + .010 * i), (s * (.108 + .012 * w[1]), -.07, .0 + .008 * i), (s * (.100 - .01 * w[1]), -.16, -.02 + .010 * i), (s * (.140 + .01 * w[2]), -.25, -.05 + .012 * i), (s * (.126 + .012 * w[3]), -.34, -.09 + .016 * i)] if s > 0 else [top([(-.05, .11, .02 + .006 * i)], .015)[0], (-.088, .02, .060), (-.104 - .01 * w[0], -.08, .040), (-.100 + .01 * w[1], -.17, .020), (-.140 - .01 * w[2], -.25, -.085), (-.126, -.35, -.135 + .003 * i)], .0040, i + 90, .6, tint=.8, sides=6, grooves=0)
    return P, dict(head=(0, 1.606, -.008), hip=(.095, .9), knee=(.108, .5), shoulder=(.205, 1.34), swing=.5)

def enyo():
    P = {n: Part() for n in NAMES}; skin, coat, seam, trousers, leather, hair, ember, pewter = [color(c) for c in (0xcbb6cb, 0x1f2231, 0x0a0a10, 0x1f1f2c, 0x191822, 0x0f0f1a, 0x9c1c0c, 0xa2a4ae)]; lining = color(0x6e1420); trim = color(0x5c5b70)
    sh, el, wr = A(.172, 1.365, 0), A(.214, 1.120, .034), A(.204, .896, -.066)
    # ---- slim trousers and tall boots
    def thigh(Q): y = Q[..., 1]; return su(cone(Q, (.070, .93, 0), (.078, .5, -.004), .079, .050), ell(Q, (.075, .75, -.016), (.056, .17, .056)), .04) - .006 * fold(y * 29 + Q[..., 0] * 26 + np.sin(Q[..., 2] * 30)) * (bell(y, .87, .05) + bell(y, .53, .04))
    pair(P, 'thigh', sculpt(thigh, (-.02, .43, -.1), (.18, 1.03, .1), .0062, .26), trousers, CLOTH, .5, .1)
    boots(P, [(.078, .50, -.002), (.084, .08, .012)], .468, (.0545, .034), leather, color(0x08070a), True)
    pair(P, 'shin', sculpt(lambda Q: np.maximum(cone(Q, (.078, .5, -.004), (.079, .42, 0), .0505, .046), .43 - Q[..., 1]), (.01, .42, -.07), (.15, .57, .07), .006, .26), trousers, CLOTH, .5, .1)
    V, T, N = sculpt(lambda Q: su(ell(Q, (0, .95, .003), (.118, .10, .088)), cone(both(Q), (.066, .93, 0), (.07, .85, 0), .076, .07), .04), (-.17, .76, -.12), (.17, 1.07, .12), .0075, .35); P['body'].add(V, T, N, trousers, CLOTH, .5, .1)
    # ---- the coat: fitted, sharp at the shoulders, close at the waist, buttoned to a high collar
    def chest(Q0):
        Q = both(Q0); d = ell(Q, (0, 1.255, .004), (.118, .145, .086)); d = su(d, cone(Q, (.084, 1.338, .008), (.062, 1.185, .004), .046, .030), .05); d = su(d, ell(Q, (.053, 1.300, -.048), (.058, .049, .046)), .038); d = su(d, ell(Q, (0, 1.085, .002), (.099, .13, .074)), .075); d = su(d, ell(Q, (0, .98, .004), (.122, .08, .090)), .05)
        d = su(d, cone(Q, (.030, 1.430, .010), (.150, 1.390, .004), .030, .031), .045); d = su(d, cone(Q, (0, 1.38, .008), (0, 1.48, .004), .057, .0535), .03); return su(d, ell(Q, (.150, 1.354, .003), (.053, .048, .048)), .045)
    def torso(Q):
        x, y, z = Q[..., 0], Q[..., 1], Q[..., 2]; d = chest(Q) - .0065 * fold(y * 27 + np.abs(x) * 22 + np.sin(z * 24)) * bell(y, 1.10, .045) - .006 * fold(np.abs(x) * 32 + y * 24) * bell(y, 1.345, .035) * bell(np.abs(x), .115, .03)
        d = d - .0035 * step(-.050, -.046, x) * step(.016, .012, x) * step(.0, -.02, z); d = np.maximum(d, 1.02 - y); return np.maximum(d, y - 1.458)
    V, T, N = sculpt(torso, (-.24, 1.0, -.14), (.24, 1.47, .13), .0052, .30); P['body'].add(V, T, N, coat, CLOTH, .6, .06)
    n, m = 9, 44; a = np.linspace(.045, 2 * math.pi - .045, m)                                # the collar, open a finger's width in front
    def collar(off): V = []; [V.extend([(math.sin(t) * (mix(.0565, .0515, k) + off) * 1.02, 1.428 + .040 * k + .006 * math.cos(t) * k, -math.cos(t) * (mix(.0565, .0515, k) + off) * .98 + .004) for t in a]) for k in np.linspace(0, 1, n)]; return np.array(V)
    for off, c in ((.0045, coat), (.0005, lining * .5)): V = collar(off); T = strip(m, n, False); N = normals(V, T); k = 1 if off > .002 else -1; good = (N * (V - A(0, 1.46, .004))).sum() * k > 0; P['body'].add(V, T if good else T[:, ::-1], N if good else -N, c, CLOTH, .5, .2, ink=1 if k > 0 else 0)
    P['body'].add(*tube([collar(.0025)[(n - 1) * m + i] for i in range(0, m)], .0034, 7, 60), trim, gloss=.9)
    edge = drape(torso, np.array([(.0145, y, -.13) for y in np.linspace(1.447, 1.075, 16)]), .0006)[0]; P['body'].add(*tube(edge, .0023, 6, 44), trim, gloss=.9, ink=.5)
    for s in (1, -1): P['body'].add(*tube(drape(torso, np.array([(s * mix(.108, .066, step(0, 1, k)) * (1 if k < .7 else 1 - .1 * (k - .7)), y, -.11) for k, y in zip(np.linspace(0, 1, 12), np.linspace(1.345, 1.08, 12))]), .0002)[0], .0012, 5, 36), seam, ink=0)
    for y in (1.43, 1.385, 1.337, 1.289, 1.241, 1.193, 1.145, 1.10): p = drape(torso, np.array([(-.002, y, -.13)]), .0022)[0][0]; P['body'].add(*ball(p, (.0062, .0062, .0036), 7), pewter, gloss=.9)
    neck = lambda Q: su(cone(Q, (0, 1.38, .008), (0, 1.42, .012), .0425, .032), cone(both(Q), (.008, 1.40, -.020), (.030, 1.42, .010), .006, .006), .014); V, T, N = sculpt(neck, (-.07, 1.37, -.07), (.07, 1.62, .07), .005, .26); P['body'].add(V, T, N, skin * .86, SKIN, .2, .05)
    # belt and buckle
    band = lambda Q: np.maximum(np.abs(chest(Q) - .0055) - .003, np.abs(Q[..., 1] - 1.062) - .0145); V, T, N = sculpt(band, (-.15, 1.035, -.12), (.15, 1.09, .12), .0036, .26); P['body'].add(V, T, N, leather, CLOTH, .3, .6)
    z = drape(chest, np.array([(0, 1.062, -.12)]), .0125)[0][0][2]
    for x, y, w, h in ((0, .0155, .021, .0028), (0, -.0155, .021, .0028), (-.019, 0, .0028, .017), (.019, 0, .0028, .017), (.004, 0, .014, .0018)): P['body'].add(*brick((x, 1.062 + y, z), (w, h, .0022), .001), pewter, gloss=.9, ink=.5)
    # the skirts of the coat, open in front, to the knee
    rows, m = 20, 64; a = np.linspace(.13, 2 * math.pi - .13, m); prof = spline([(.108, 1.072), (.134, .99), (.160, .88), (.188, .72), (.222, .485)], rows)
    deep = []   # how far in each point of the skirt lies, for the paint
    def skirt(off):
        V = []; deep.clear()
        for i, (r, y) in enumerate(prof):
            t = i / (rows - 1); v_ = fold(a * 5.0 + .5 * np.sin(a * 2)); g = (.35 - v_) * .17 * t + .02 * t * np.sin(a * 3 + 1); deep.append(np.stack([v_ * t ** .6, 0 * a + t], 1)); rr = r * (1 + g) + off; lift = 1 + .18 * t * (bell(a, .13, .25) + bell(a, 2 * math.pi - .13, .25)); V.append(np.stack([np.sin(a) * rr * 1.03, 0 * a + y + .010 * t * np.sin(a * 4), -np.cos(a) * rr * .84 * lift + .004], 1))
        return np.concatenate(V)
    V1, V2 = skirt(.0018), skirt(-.0022); T = strip(m, rows, False); N = normals(V1, T); good = (N * (V1 - A(0, 0, 0)) * A(1, 0, 1)).sum() > 0; T, N = (T, N) if good else (T[:, ::-1], -N); v_, t_ = np.concatenate(deep).T; P['lap'].add(V1, T, N, coat * (1 - .75 * step(.30, .62, v_) + .9 * step(.05, .015, v_) * step(.25, .5, t_))[:, None], CLOTH, .6, .35); P['lap'].add(V2, T[:, ::-1], -N, lining, CLOTH, .5, .1, ink=0)
    mid = (V1 + V2) / 2; P['lap'].add(*tube(mid[-m:], .0036, 7, 130, flat=1.5), seam, CLOTH, .3, .2)
    for k in (0, m - 1): P['lap'].add(*tube(mid[k::m], .0034, 7, 40), trim, CLOTH, .3, .9, ink=.5)
    # sleeves to the elbow
    D = unit(el - sh); L = np.linalg.norm(el - sh)
    def sleeve(Q): t = (Q - sh) @ D; d = su(ell(Q, sh + A(-.002, .004, 0), (.043, .034, .044)), cone(Q, sh, sh + D * L * .9, .0425, .0410), .02); d = d - .0065 * fold(t * 40 + 1.4 * np.sin(Q[..., 2] * 40)) * step(.05, .13, t); d = np.maximum(d, t - L * .87); return np.maximum(d, -np.maximum(cone(Q, sh, el, .036, .0365), .15 - t))
    pair(P, 'arm', sculpt(sleeve, (.10, 1.11, -.07), (.27, 1.43, .08), .0044, .30), coat, CLOTH, .6, .22); pair(P, 'arm', ring(sh + D * L * .855, .0405, .0038, D, n=28, flat=2.0), trim, CLOTH, .3, .9)
    for off in (.0485,): pair(P, 'arm', ring(sh + A(-.016, .002, 0), .0425, .0021, (1, -.22, 0), n=28), seam, ink=.3)
    def arm(Q):
        k = unit(wr - el); d = cone(Q, mix(sh, el, .26), el, .033, .0300); d = su(d, cone(Q, el, wr, .0300, .0192), .015); d = su(d, cone(Q, el + k * .015 + A(.003, 0, -.009), el + k * .11, .0235, .016), .025); return hand_sdf(Q, wr, k + A(-.03, 0, .06), .86, d)
    pair(P, 'arm', sculpt(arm, (.13, .69, -.13), (.27, 1.20, .09), .0034, .34), skin, SKIN, .2, .15)
    left = lambda Q: arm(Q * A(-1, 1, 1)); triskele(P['armL'], left, el * A(-1, 1, 1), wr * A(-1, 1, 1), math.pi * 1.14, .0285, .86, 0, .0018)
    # ---- the head
    H = P['head']; V, E, R, MOUTH = enyo_head(); S = Skin(V, HEADS['enyoF'].astype(int))
    guard = near(V, (0, -.03, -.07), (.085, .085, .07)) * 1.8 + near(V, (0, -.062, -.10), (.030, .016, .03)) * 2 + near(V, (.076, -.01, .008), (.016, .045, .035)) * 1.2 + .5 * step(-.05, -.08, V[:, 1]); fv, ft = ease_mesh(S, .60, np.clip(guard, 0, 1)); hid = fv[:, 1] > -.190; ft = ft[hid[ft].all(1)]
    q = dict(eye=E, eyeball=R, iris=[color(0xb8140f), color(0x76838f)], irisglow=.55, irissize=.52, pupil=.18, white=color(0xd8cdd8), wing=.0052, lash=[.0005, .0014, .0021, .0026, .0020, .0001], lashes=0, lashcolor=color(0x08050a), lowline=color(0x3a1c28), lipedge=.0006, lips=(.0186, .0062, .0084, MOUTH, .0028),
        brow=[(.0105, .0138), (.021, .0160), (.033, .0188), (.043, .0200), (.0515, .0176)], browwide=[.0014, .0024, .0023, .0014, .0002], browhairs=24, browlen=.0042, browcolor=color(0x0b080c))
    def paint(V):
        x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; c = np.repeat(skin[None], len(V), 0)
        for k, to in ((near(V, (.045, -.026, -.070), (.017, .012, .03)) * .42, 0xc07a86), (near(V, (.047, -.046, -.060), (.012, .014, .03)) * .15, 0x9a7392), (near(V, (.032, .0095, -.080), (.021, .0065, .03)) * .95, 0x3a2030), (near(V, (.048, .0065, -.066), (.009, .0065, .02)) * .75, 0x3d2233), (near(V, (.033, -.0165, -.078), (.018, .0035, .03)) * .22, 0x7a4b62), (near(V, (.0115, .003, -.080), (.005, .010, .02)) * .45, 0x8a6480), (near(V, (0, -.004, -.108), (.0036, .022, .02)) * .6, 0xf3e6ee), (near(V, (.040, -.018, -.083), (.010, .005, .02)) * .5, 0xf0dfe8), (near(V, (0, -.041, -.108), (.010, .0035, .02)) * .45, 0x94687e), (near(V, (0, -.0775, -.095), (.010, .004, .02)) * .45, 0x94687e), (near(V, (0, -.030, -.117), (.006, .006, .01)) * .35, 0xc98a94)): c = c + k[:, None] * (color(to) - c)
        a, b, _ = lipmask(V, q); c = c + a[:, None] * (color(0x7c4452) - c); c = c + b[:, None] * (color(0xa0626c) - c); c = c + (.10 * step(.002, -.0008, y + .027 + .42 * (.062 - x)) * step(-.024, -.002, y + .027 + .42 * (.062 - x)) * step(.022, .040, x) * (z < .0))[:, None] * (color(0x9a7a9c) - c)   # the hollow under the cheekbone, one clean edge
        c = c * (1 - .45 * below(V, ENYO_JAW, .006))[:, None]
        for k in (near(V + A(-.003, 0, 0), (0, MOUTH - .0042, -.105), (.0036, .0011, .03), False) * .8, near(V, (0, -.0285, -.117), (.0026, .0026, .02))): c = c + (.75 * step(.35, .55, k))[:, None] * (color(0xfff0f0) - c)
        return c + (step(.052, .068, y + .35 * x + .9 * np.maximum(0, z + .060)) * .95)[:, None] * (hair - c)
    fv, ft = finer(fv, ft, lambda P: (np.abs(P[:, 0]) < .023) & (np.abs(P[:, 1] - MOUTH) < .0105) & (P[:, 2] < -.07))
    fv, ft = finer(fv, ft, lambda P: (np.abs(P[:, 0]) < .0195) & (np.abs(P[:, 1] - MOUTH) < .0085) & (P[:, 2] < -.07))
    fn = soft(S, S.smooth(9), fv, .55); H.add(fv, ft, fn, paint(fv), SKIN, .12, .12, ink=.55 * (1 - .85 * np.clip(1.3 * near(fv, (.010, -.036, -.100), (.014, .014, .03)), 0, 1))); eyes(H, S, q); brow(H, S, q)
    V_, T_, N_ = tube(S.ahead([(u * .0190, MOUTH + .0028 * u * u, -.12) for u in np.linspace(-1, 1, 21)], .0003)[0], [.0002, .0005, .0004, .0005, .0002], 5, 34); H.add(V_, T_, N_, color(0x220b12), ink=0)
    for s in (1, -1): V_, T_, N_ = tube(S.lay([(E[0] * s + s * u * .0155, E[1] + .0104 - .0040 * u * u + .0008 * u, -.09) for u in np.linspace(-.9, 1.05, 9)], .0001)[0], [.0001, .0004, .0005, .0001], 5, 18); H.add(V_, T_, N_, color(0x24101c), ink=0)
    # hair: parted in the middle, long, straight and sleek; loose strands at the face; ember red on her right
    calm = S.smooth(8); x, y, z = np.abs(S.V[:, 0]), S.V[:, 1], S.V[:, 2]; hm = step(.078, .094, y + .40 * x + .95 * np.maximum(0, z + .062)) * step(-.10, -.07, y); V_, T_, u_ = shell(S, hm, .003 + .010 * step(-.085, -.045, z), calm); H.add(V_, T_, calm[u_], hair * .8, HAIR, .5, .2, uv=np.stack([V_[:, 2] * 14 + V_[:, 0] * 5, V_[:, 1] * 5], 1), ink=0)
    top = lambda P, off: S.lay(P, off)[0]; go = lambda points, w_, k, tint=0., **kw: lay_strand(H, hair, kw.pop('to', ember), points, w_, k, kw.pop('thick', .34), tint, **{**dict(n=30, sides=14, wave=.0085, turns=1.25, grooves=3, root=.30, peak=.30, gloss=1., calm=.55, halo=.3), **kw})
    for s in (1, -1):
        for layer, n in ((0, 5), (1, 4)):
            for i in range(n):   # from the parting over the side of the head, behind the ear and down her back
                k = (i + .5 * layer) / (n - .5); w = [rnd(i, s * 5 + 7 * layer + j) for j in range(5)]; lf = .0035 * layer
                p = top([(.0015 * s, .080 + .045 * min(1, k * 2.2), -.085 + .165 * k), (.032 * s, .090 + .025 * min(1, k * 2), -.074 + .155 * k), (.070 * s, .050, -.046 + .135 * k)], [.0005, .0080 + lf, .0090 + lf])
                go([*p, ((.0830 + .003 * layer) * s, .008, -.012 + .098 * k), ((.0845 + .004 * layer - .016 * k) * s, -.060, .030 + .062 * k), ((.088 - .030 * k) * s, -.150, .066 + .036 * k + lf), ((.108 - .060 * k) * s, -.270, .102 + .020 * k + lf), ((.116 - .066 * k + .006 * w[0]) * s, -.500, .122 + .012 * k + lf), ((.106 - .062 * k + .010 * w[1]) * s, -.745 + .060 * w[2], .140 + .012 * w[3])], .0310 + .004 * w[4], i + 20 * layer + (40 if s > 0 else 0))
        for i in range(9):       # the hairline, in short locks combed away from the face
            u = i / 8; w = [rnd(i, 230 + j) for j in range(3)]; a_ = A(.004 + .066 * u ** .9, .0735 - .010 * u - .052 * u ** 2.6, -.095 + .072 * u ** 1.5); go(top([a_ * A(s, 1, 1), (a_ + A(.014, .004 + .008 * u, .012)) * A(s, 1, 1), (a_ + A(.028 * (1 - u) + .006, -.004 + .006 * u, .034)) * A(s, 1, 1)], [-.0006, .0045, .0090]), .0088, i + 300, n=10, sides=8, grooves=1, wave=0, root=.06, peak=.5, halo=.0)
    for layer, n in ((0, 5), (1, 4)):
        for i in range(n):       # the curtain down her back
            u = (i - (n - 1) / 2) / ((n - 1) / 2); w = [rnd(i, 40 + 9 * layer + j) for j in range(4)]; p = top([(u * .020, .12, .030 + .02 * layer), (u * .055, .085, .10), (u * .070, .02, .12)], [.004, .012, .014]); go([*p, (u * .080, -.120, .112 + .006 * layer), (u * .092, -.300, .126 + .005 * layer), (u * .098 + .004 * w[0], -.550, .134 + .004 * layer), (u * .086 + .012 * w[1], -.800 + .070 * w[2], .150)], .0350, i + 90 + 20 * layer)
    for i in range(7):           # in front of her right shoulder, ember among black
        k = i / 6; w = [rnd(i, 150 + j) for j in range(4)]; red = i in (0, 1, 3, 4); p = top([(.002, .076 + .006 * k, -.088 + .010 * k), (.034, .080 + .008 * k, -.078 + .022 * k), (.064, .046, -.056 + .030 * k)], [.0005, .0120, .0125])
        go([*p, (.0770 + .002 * k, .004, -.046 + .034 * k), (.0800 + .004 * k, -.055, -.044 + .032 * k), (.0820 + .008 * k, -.125, -.046 + .026 * k), (.0800 + .016 * k, -.205, -.072 + .018 * k), (.0820 + .018 * k + .004 * w[0], -.300, -.116 + .012 * k), (.0760 + .022 * k + .006 * w[1], -.420 - .05 * w[2] * .6, -.110 + .012 * k)], (.0062 if red else .0105) + .001 * w[3], i + 160, 1. if red else 0., start=-.05 if i == 1 else .05, root=.12)
    for i in range(3): go([top([(-.002, .078, -.088)], .001)[0], (-.022 - .004 * i, .064, -.0885), (-.044 - .003 * i, .030, -.0835 + .002 * i), (-.060 - .002 * i, -.020, -.0720 + .004 * i), (-.064 - .004 * i, -.070, -.060 + .006 * i), (-.066 - .006 * i, -.120 - .01 * i, -.062 + .006 * i)], .0016 + .0005 * (i == 0), i + 180, thick=.7, sides=5, grooves=0, wave=.002, root=.5, ink=.3)
    for i in range(3): go([top([(.002, .077, -.088)], .001)[0], (.020 + .004 * i, .064, -.0885), (.042 + .004 * i, .034, -.0835), (.0615 + .002 * i, -.015, -.066 + .003 * i), (.0665 + .002 * i, -.070, -.058), (.072 + .003 * i, -.150, -.060)], .0015, i + 190, 1. if i == 1 else 0., thick=.7, sides=5, grooves=0, wave=.002, root=.5, ink=.3)
    for i in range(6): s = 1 if i % 2 else -1; go([top([(s * .060, .07, -.02 + .02 * i)], .015)[0], (s * .088, .0, .01 + .012 * i), (s * .094, -.12, .04 + .01 * i), (s * (.118 + .01 * rnd(i, 1)), -.28, .085), (s * (.124 + .012 * rnd(i, 2)), -.50, .110), (s * .112, -.70, .112)], .0022, i + 200, thick=.7, sides=5, grooves=0, wave=.007, ink=.3)
    return P, dict(head=(0, 1.608, -.006), hip=(.072, .93), knee=(.078, .5), shoulder=(.172, 1.365), swing=.36)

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
        for _ in range(6 if n == 'head' else 2): s_ = dark.copy(); c_ = np.ones(len(V)); [(np.add.at(s_, T[:, a], dark[T[:, b]]), np.add.at(c_, T[:, a], 1)) for a, b in ((0, 1), (1, 2), (2, 0))]; dark = s_ / c_
        if n == 'head': dark = np.where(np.abs(shade[:, 0] - SKIN / 3) < .01, .45 + .55 * dark, dark)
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
