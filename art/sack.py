# The sack of seeds in the belfry, and the seeds somebody scatters. Run with Blender, which needs no window for it:
#   blender --background --factory-startup --python art/sack.py
# Writes public/models/sack.glb and art/sack.blend. y is up, in meters, the middle of its foot at 0.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from people import *
rng = np.random.default_rng(4)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
JUTE, FOLD, LIT, CORD, WOOD = color(0x9a7444), color(0x4a3018), color(0xc79c62), color(0xc2a473), color(0x6b4526)
P = {k: Part() for k in ('sack', 'strewn', 'husks')}

# ---- the sack: a slumped belly, a neck drawn in by a cord that hangs loose now, and a mouth rolled outward
line = np.array([(.0, .0), (.150, .0), (.232, .010), (.272, .060), (.286, .140), (.276, .230), (.250, .315), (.222, .385), (.213, .425), (.232, .450), (.262, .452), (.286, .458), (.296, .478), (.288, .502), (.264, .514), (.238, .506), (.220, .480), (.208, .440), (.200, .370)])
M_, K_ = 132, 112; L = np.array([spline(line, K_)])[0]; th = np.arange(M_) * 2 * math.pi / M_
def skin(r, y, a, k):  # k: 0 at the foot, 1 inside the mouth
    neck = np.exp(-((y - .43) / .11) ** 2); roll = step(.47, .51, y); low = np.exp(-((y - .05) / .06) ** 2)
    folds = .030 * neck * (np.abs(np.sin(a * 6.5 + .6 * np.sin(a * 2))) ** .7 - .6) + .012 * neck * np.sin(a * 17 + 1) + .012 * low * np.sin(a * 9 + 2 * np.sin(a * 3)) + .010 * np.sin(a * 3 + y * 14) * step(.02, .1, y)
    R_ = r * (1 + .035 * np.sin(a * 2 + .7)) + folds * step(.0, .1, r) + .008 * roll * np.sin(a * 7 + 2); up = y * (1 + .045 * np.sin(a + .9) * step(.1, .5, y)) + .012 * roll * np.sin(a * 5 + 1) - .006 * neck * np.sin(a * 13)
    return np.stack([R_ * np.cos(a) + .022 * step(.1, .5, y), np.maximum(up, 0), R_ * np.sin(a)], -1), folds
rows = [skin(np.full(M_, r), np.full(M_, y), th, i / K_) for i, (r, y) in enumerate(np.maximum(L, [[0, -1]]))]
V = np.concatenate([r[0] for r in rows]); F = np.concatenate([r[1] for r in rows]); T = strip(M_, K_); N = normals(V, T)
mid = V.copy(); mid[:, 0] = .022; mid[:, 2] = 0; out = V - mid
if (N[M_ * 30:M_ * 50] * out[M_ * 30:M_ * 50]).sum() < 0: T, N = T[:, ::-1], -N
a = np.tile(th, K_); y = V[:, 1]; weave = .5 + .25 * np.sin(a * 130) + .25 * np.sin(y * 520); c = mix(JUTE, LIT, np.clip(F / .016, 0, 1)[:, None] * .7); c = mix(c, FOLD, np.clip(-F / .013, 0, 1)[:, None] * .85); c = c * (.80 + .40 * weave)[:, None]; c = mix(c, FOLD, (step(.05, .0, y) * .45)[:, None])
mark = np.hypot((a - 3.9) * .27, y - .205)  # a faded mark of its miller: a ring with an ear of grain in it
u, w = (a - 3.9) * .27, y - .205; grain = np.zeros(len(V))
for k in range(4):
    for s in (-1, 1): q = np.stack([u - s * .016, w - (-.02 + .020 * k)], 1); e = np.hypot(q[:, 0] * .8 - s * q[:, 1] * .6, 0) / .005; grain = np.maximum(grain, step(1, .7, np.sqrt(e ** 2 + ((q[:, 0] * s * .6 + q[:, 1] * .8) / .014) ** 2)))
stamp = np.maximum(np.maximum(step(.007, .004, np.abs(mark - .082)), grain), step(.003, .0015, np.abs(u)) * step(.062, .058, np.abs(w))); c = mix(c, color(0x3c1c18), (stamp * .72 * (.75 + .25 * np.sin(a * 60 + y * 300)))[:, None])
P['sack'].add(V, T, N, c, SKIN, .62, .0, ink=.9)
# a patch, sewn on with big stitches
def on(a0, y0, off=.0):  # a point on its outside
    r = np.interp(y0, line[2:9, 1], line[2:9, 0]); p, _ = skin(np.array([r]), np.array([y0]), np.array([a0]), 0); return p[0] + unit(A(math.cos(a0), 0, math.sin(a0))) * off
g = np.linspace(-1, 1, 10); Q = np.array([on(5.05 + .24 * x + .03 * z_, .150 + .055 * z_ + .006 * x, .0055) for z_ in g for x in g]); F_ = strip(10, 10, False); F_, n_ = outward(Q, F_, normals(Q, F_), A(0, .15, 0)); wv = .5 + .5 * np.sin(np.tile(g, 10) * 40) * np.sin(np.repeat(g, 10) * 40)
P['sack'].add(Q, F_, n_, color(0x7c5a52) * (.85 + .3 * wv)[:, None], CLOTH, .35, 0, ink=.5)
for k in range(28):
    t = k / 28 * 4; e, f = int(t), (t % 1) * 2 - 1; x, z_ = [(f, 1), (1, -f), (-f, -1), (-1, f)][e]; o = 1.16; i = .84
    P['sack'].add(*tube([on(5.05 + .24 * x * (o if abs(x) == 1 else 1) + .03 * z_, .150 + .055 * z_ * (o if abs(z_) == 1 else 1), .007), on(5.05 + .24 * x + .03 * z_, .150 + .055 * z_, .011), on(5.05 + .24 * x * (i if abs(x) == 1 else 1) + .03 * z_, .150 + .055 * z_ * (i if abs(z_) == 1 else 1), .008)], .0019, 5, 4), CORD, PLAIN, 0, .1, ink=0)
# the cord: it lies slack around the neck, and its ends hang down
def twist(points, r, n):
    C = spline(points, n); D = unit(np.gradient(C, axis=0)); a1 = unit(np.cross(D, A(.1, 1, .2))); b1 = np.cross(D, a1); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))] * 190
    for o in (0, math.pi): P['sack'].add(*tube(C + a1 * (np.cos(l + o) * r * .55)[:, None] + b1 * (np.sin(l + o) * r * .55)[:, None], r * .62, 6, n), CORD * (1 if o else .86), CLOTH, .2, .05, ink=.4)
loop = [on(2.2 + x * 2 * math.pi, .392 + .012 * math.sin(x * 9), .010) for x in np.linspace(0, 1, 15)]; twist(loop, .0078, 190)
e0 = on(2.2, .392, .012); d = unit(A(math.cos(2.2), 0, math.sin(2.2))); s_ = A(-d[2], 0, d[0])
twist([e0, e0 + d * .030 + A(0, -.03, 0) + s_ * .02, e0 + d * .062 + A(0, -.12, 0) + s_ * .035, e0 + d * .070 + A(0, -.20, 0) + s_ * .030], .0072, 70); twist([e0, e0 + d * .028 + A(0, -.02, 0) - s_ * .03, e0 + d * .058 + A(0, -.09, 0) - s_ * .055, e0 + d * .068 + A(0, -.145, 0) - s_ * .075], .0072, 56)
P['sack'].add(*ball(e0 + d * .010, .0150, 7), CORD * .9, CLOTH, .3, .05, ink=.6)

# ---- seeds: wheat, a few sunflower seeds, some millet
def seed(kind):
    l, w, f = {0: (.0078, .0036, .9), 1: (.0108, .0056, .55), 2: (.0036, .0034, 1)}[kind]; n, m = (4, 6) if kind < 2 else (4, 5); t = np.linspace(0, math.pi, n + 1); q = np.array([(w * math.sin(b) * math.cos(a_ * 2 * math.pi / m) * (.72 + .28 * math.cos(b)), w * f * math.sin(b) * math.sin(a_ * 2 * math.pi / m), l * math.cos(b)) for b in t for a_ in range(m)]); F = strip(m, n + 1); F, N = outward(q, F, normals(q, F), A(0, 0, 0))
    if kind == 1: c = np.where((np.arange(len(q)) % 2 == 0)[:, None], color(0x1c181c), color(0xcfc4b4))
    else: c = np.broadcast_to([color(0xd29a48), 0, color(0xe3bd6a)][kind], q.shape) * rng.uniform(.72, 1.2)
    return q, F, N, c
def turn(n):  # lying on its side, any way around, on a slope with this normal
    n = unit(n + rng.normal(0, .22, 3)); a_ = unit(np.cross(n, unit(rng.normal(size=3)))); return np.stack([np.cross(n, a_), n, a_])
def lay(part, p, n, kind, ink=.3): q, F, N, c = seed(kind); R_ = turn(n); P[part].add(q @ R_ + p, F, N @ R_, c, PLAIN, 0, .35, ink=ink)
heap = lambda x, z: .432 + .030 * np.exp(-((x - .05) ** 2 + (z + .02) ** 2) / .012) - .22 * (x * x + z * z) + .006 * math.sin(x * 40) * math.sin(z * 33)
g = np.linspace(-.225, .225, 26); X, Z_ = np.meshgrid(g, g); H_ = np.array([heap(x, z) for x, z in zip(X.ravel(), Z_.ravel())]) - .006; D_ = np.stack([X.ravel() + .022, H_, Z_.ravel()], 1); F_ = strip(26, 26, False); F_, n_ = outward(D_, F_, normals(D_, F_), A(0, 0, 0)); ins = (np.hypot(X, Z_).ravel()[F_] < .218).all(1)
P['sack'].add(D_, F_[ins], n_, color(0x5c3f1e), SKIN, .9, .1, ink=0)
n = 0
while n < 760:
    x, z = rng.uniform(-.21, .21, 2)
    if x * x + z * z > .208 ** 2: continue
    e = 1e-3; nn = unit(A(-(heap(x + e, z) - heap(x - e, z)) / (2 * e), 1, -(heap(x, z + e) - heap(x, z - e)) / (2 * e))); lay('sack', A(x + .022, heap(x, z), z), nn, rng.choice(3, p=(.52, .20, .28)), ink=.22 if n % 4 == 0 else 0); n += 1
# a wooden scoop, stuck into them
base, top = A(.060, .425, .020), A(.175, .640, -.085); ax = unit(top - base); P['sack'].add(*tube([base, mix(base, top, .35), mix(base, top, .8), top], [.0105, .0100, .0115, .0135], 10, 12), WOOD, SKIN, .6, .25, ink=.7); P['sack'].add(*ball(top, .0150, 8), WOOD * 1.1, SKIN, .6, .3, ink=.7)
f = lambda Q_: ss(cone(Q_, base - ax * .055, base + ax * .012, .036, .030), cone(Q_ + A(.008, -.014, .0), base - ax * .06, base + ax * .012, .030, .025), .004); a_ = sculpt(f, base - .11, base + .07, .0032, .5); P['sack'].add(*a_, WOOD * 1.05, SKIN, .6, .2, ink=.7)
for k in range(26):  # what has fallen beside it
    b = rng.uniform(1.7, 4.6); r = .31 + abs(rng.normal(0, .07)); lay('sack', A(math.cos(b) * r, .0035, math.sin(b) * r), A(0, 1, 0), rng.choice(3, p=(.5, .3, .2)))

# ---- a handful, scattered along a ledge (x), the last ones to be eaten first; and the empty husks that lie there always
for k in range(72): p = A(np.clip(rng.normal(0, .15), -.36, .36), .0032, np.clip(rng.normal(0, .055), -.11, .11)); lay('strewn', p, A(0, 1, 0), rng.choice(3, p=(.5, .28, .22)), ink=.35)
for k in range(11):
    q, F, N, c = seed(1); q = q * A(1.05, .35, 1.1); R_ = turn(A(0, 1, 0)); P['husks'].add(q @ R_ + A(rng.normal(0, .10), .002, rng.normal(0, .035)), F, N @ R_, mix(c, color(0xb9a68a), .45), PLAIN, 0, .1, ink=.25)
write('sack', P, {'head': (0, 0, 0)})
