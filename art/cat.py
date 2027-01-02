# The cat of the gallery. Run with Blender, which needs no window for it:
#   blender --background --factory-startup --python art/cat.py
# Writes public/models/cat.glb, public/cat-bones.js and art/cat.blend. It stands on all fours and looks along -z, its right side is
# at +x, y is up, in meters. How it sits, walks, washes and jumps is in public/cat-body.js, what it looks like in words in senses.js.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from people import *
rng = np.random.default_rng(11)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)

SMOKE, DARK, PALE, WHITE = color(0x73839f), color(0x1c1e2e), color(0x9aa6bc), color(0xe4e8f2)   # cooler than it should look: the light in the gallery is red
PINK, EARS = color(0xa8606a), color(0x7c5a5c)

# ---- joints: name, what it hangs on, where it is, where it ends, how far it reaches
# The forelegs hang on shoulder blades that glide over the ribs: a cat has no collarbone to hold them. After the blade come the upper
# arm, the forearm, the palm (from the wrist to the knuckles) and the toes; behind: thigh, shin, the long foot (from the heel), the toes.
BONES = [('hips', None, (0, .245, .130), (0, .245, .075), .070), ('loin', 'hips', (0, .245, .075), (0, .245, .010), .066), ('spine', 'loin', (0, .245, .010), (0, .243, -.055), .066), ('chest', 'spine', (0, .240, -.055), (0, .235, -.135), .070),
         ('neck', 'chest', (0, .258, -.145), (0, .292, -.185), .050), ('nape', 'neck', (0, .292, -.185), (0, .318, -.215), .046), ('head', 'nape', (0, .318, -.215), (0, .335, -.255), .030)]
for s, n in ((1, 'R'), (-1, 'L')):
    BONES += [('blade' + n, 'chest', (s * .032, .280, -.080), (s * .040, .205, -.142), .030), ('arm' + n, 'blade' + n, (s * .040, .205, -.142), (s * .045, .142, -.082), .030), ('fore' + n, 'arm' + n, (s * .045, .142, -.082), (s * .043, .045, -.112), .019), ('paw' + n, 'fore' + n, (s * .043, .045, -.112), (s * .043, .016, -.122), .015), ('toe' + n, 'paw' + n, (s * .043, .016, -.122), (s * .043, .010, -.150), .015),
              ('thigh' + n, 'hips', (s * .040, .222, .118), (s * .048, .138, .062), .046), ('shin' + n, 'thigh' + n, (s * .048, .138, .062), (s * .048, .078, .172), .024), ('hock' + n, 'shin' + n, (s * .048, .078, .172), (s * .046, .018, .150), .015), ('foot' + n, 'hock' + n, (s * .046, .018, .150), (s * .046, .010, .112), .016)]
TAIL = [(0, .262, .175 + .055 * i) for i in range(7)]
BONES += [(f'tail{i}', f'tail{i - 1}' if i else 'hips', TAIL[i], TAIL[i + 1], .024) for i in range(6)]
H = A(0, .340, -.255); EYE = A(.0225, .0035, -.0345); R = .0138
BONES += [(k + n, 'head', tuple(H + A(s, 1, 1) * at), tuple(H + A(s, 1, 1) * to), .01) for s, n in ((1, 'R'), (-1, 'L')) for k, at, to in (('lid', EYE, EYE), ('ear', A(.030, .030, .004), A(.046, .084, .004)))]
BONES += [('tongue', 'head', tuple(H + A(0, -.0245, -.045)), tuple(H + A(0, -.026, -.062)), .01)]
NAMES = [b[0] for b in BONES]
SKIN_V, SKIN_W = None, None
def weigh(V, T):  # how much each joint carries of each corner of the body, smoothed over the skin so that it folds softly
    global SKIN_V, SKIN_W
    W = np.zeros((len(V), len(BONES))); x, y, z = V.T
    for i, (n, _, a, b, r) in enumerate(BONES):
        if n[:3] in ('lid', 'ear', 'hea', 'ton'): continue
        d = np.maximum(cone(V, a, b, 0, 0), 1e-4) / r; w = np.exp(-d * d * 1.1)
        if n[-1] in 'RL': w = w * step(-.004, .014, x * (1 if n[-1] == 'R' else -1))
        k = n.rstrip('RL')
        if k == 'thigh': w = w * step(.285, .225, y) * step(.02, .05, z) * 1.6
        if k == 'blade': w = w * step(.010, .030, np.abs(x)) * step(.165, .20, y) * 1.1
        if k == 'arm': w = w * step(.245, .190, y) * step(.0, -.045, z) * 1.5
        if k in ('fore', 'paw', 'toe'): w = w * step(.02, -.03, z) * step(.175, .145, y)
        if k in ('shin', 'hock', 'foot'): w = w * step(.02, .05, z) * step(.19, .15, y)
        if k == 'tail' or n[:4] == 'tail': w = w * step(.155, .190, z)
        if n in ('hips', 'loin', 'spine', 'chest', 'neck', 'nape'): w = w * step(.100, .155, y) * step(.220, .185, z)
        W[:, i] = w
    W[:, NAMES.index('hips')] += 1e-9; W /= W.sum(1, keepdims=True)
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); count = np.maximum(np.bincount(E[:, 0], minlength=len(V)), 1)[:, None]
    keep = step(.075, .13, y)[:, None]                                          # the slim parts of the legs stay crisp
    for _ in range(26):
        S = np.stack([np.bincount(E[:, 0], W[E[:, 1], i], minlength=len(V)) for i in range(W.shape[1])], 1) / count
        W = W + (S - W) * (.25 + .45 * keep)
    SKIN_V, SKIN_W = V, W / W.sum(1, keepdims=True)
def carried(name, V):
    if name in NAMES: J = np.zeros((len(V), 4), int); J[:, 0] = NAMES.index(name); K = np.zeros((len(V), 4)); K[:, 0] = 1; return J, K
    from mathutils.kdtree import KDTree
    tree = KDTree(len(SKIN_V)); [tree.insert(p, i) for i, p in enumerate(SKIN_V)]; tree.balance()   # a lock of fur goes where the skin under it goes
    W = SKIN_W[[tree.find(p)[1] for p in V]]
    J = np.argsort(-W, 1)[:, :4]; K = np.take_along_axis(W, J, 1); K /= K.sum(1, keepdims=True)
    k = np.round(K * 255); k[:, 0] += 255 - k.sum(1); return J, k / 255

# ---- the body
def legs(P):
    Q = both(P)
    f = su(cone(Q, (.039, .205, -.138), (.044, .145, -.088), .031, .0235), cone(Q, (.045, .146, -.085), (.0435, .095, -.098), .0215, .0165), .016)      # upper arm, elbow
    f = su(f, cone(Q, (.0435, .100, -.097), (.043, .047, -.112), .0165, .0118), .012); f = su(f, cone(Q, (.043, .047, -.112), (.043, .018, -.121), .0122, .0128), .008)  # forearm, wrist
    f = su(f, ell(Q, (.0445, .139, -.074), (.013, .014, .013)), .014)                                                                                   # the point of the elbow
    f = su(f, ell(Q, (.043, .0140, -.132), (.0172, .0140, .0215)), .008)
    for d in (-.0112, -.0038, .0038, .0112): f = su(f, ell(Q, (.043 + d, .0098, -.1490 + abs(d) * .42), (.0050, .0084, .0088)), .0022)
    b = su(ell(Q, (.040, .196, .112), (.031, .060, .058)), cone(Q, (.044, .178, .090), (.048, .140, .068), .040, .026), .03); b = su(b, ell(Q, (.043, .172, .128), (.026, .042, .034)), .03)
    b = su(b, cone(Q, (.048, .137, .066), (.048, .112, .112), .0245, .0205), .016); b = su(b, cone(Q, (.048, .114, .108), (.048, .080, .168), .0200, .0105), .014)
    b = su(b, cone(Q, (.048, .078, .171), (.046, .020, .150), .0112, .0118), .009)
    b = su(b, ell(Q, (.046, .0135, .136), (.0165, .0135, .0280)), .008)
    for d in (-.0105, -.0035, .0035, .0105): b = su(b, ell(Q, (.046 + d, .0095, .1080 + abs(d) * .42), (.0048, .0082, .0090)), .0022)
    return np.minimum(f, b)
def torso(P):
    Q = both(P)
    f = su(ell(P, (0, .226, -.098), (.053, .078, .086)), ell(P, (0, .228, .015), (.051, .060, .115)), .05); f = su(f, ell(P, (0, .233, .108), (.052, .066, .078)), .05)
    f = su(f, ell(Q, (.030, .238, -.108), (.026, .054, .044)), .03); f = su(f, cone(P, (0, .252, -.140), (0, .318, -.216), .052, .043), .045)
    return f
tailed = lambda P: su(cone(P, (0, .256, .160), TAIL[2], .0240, .0215), su(cone(P, TAIL[2], TAIL[5], .0215, .0200), cone(P, TAIL[5], TAIL[6], .0200, .0110), .01), .01)
shape = lambda P: su(su(torso(P), legs(P), .024), tailed(P), .022)

def coat(V, N, loose=0.):  # smoke grey with dark stripes, a white bib and white socks
    x, y, z = V.T; w = np.sin(y * 61 + np.abs(x) * 40) * .9 + np.sin(z * 23 + 1) * .7 + loose
    c = np.broadcast_to(SMOKE, V.shape).copy(); up = step(.165, .215, y); c = mix(c, PALE, (step(.205, .165, y) * step(.07, .13, y) * .55)[:, None])
    side = np.sin(z * 128 + w) + .28 * np.sin(y * 90); s = step(.30, .55, side) * up * step(.215, .17, z) * step(-.17, -.13, z)
    s = np.maximum(s, step(.017, .010, np.abs(x)) * step(.265, .285, y) * step(-.20, -.15, z) * step(.24, .19, z))            # the line down its back
    limb = step(.185, .150, y) * step(.045, .060, y) * step(.17, .14, np.where(z < 0, -z + .03, z - .03)); s = np.maximum(s, limb * step(.25, .55, np.sin(y * 215 + w * .6)) * .9)
    t = step(.19, .21, z); s = np.maximum(s * (1 - t), t * np.maximum(step(.0, .35, np.sin((z - .19) * 118 + loose * .4)), step(.455, .475, z))); nape = step(.25, .29, y) * step(-.15, -.18, z); s = np.maximum(s, nape * step(.3, .6, np.sin(np.abs(x) * 190 + 1)) * step(.0, .4, N[:, 1] * .5 + .3))
    c = mix(c, DARK, (np.clip(s, 0, 1) * .93)[:, None])
    bib = step(-.05, -.45, N[:, 2] + .25 * N[:, 1] + loose * .06) * step(.052, .036, np.abs(x) + loose * .004) * step(.12, .16, y) * step(.345, .325, y) * step(-.10, -.13, z)
    belly = step(-.55, -.85, N[:, 1]) * step(.14, .16, y) * step(.17, .14, z); sock = np.where(z < 0, step(.056, .048, y + loose * .004), step(.046, .038, y + loose * .004)) * step(.20, .18, z)
    return mix(c, WHITE, np.maximum(np.maximum(bib, belly * .85), sock)[:, None])

def tuft(root, d, out, long, wide, lift=.25, n=5):  # a flat pointed lock that lies close to the body
    d, out = unit(A(*d)), unit(A(*out)); side = unit(np.cross(d, out)); t = np.linspace(0, 1, n); C = root + np.outer(t * long, d) + np.outer((lift * t - .55 * lift * t * t) * long, out) - out * .0012
    w = (wide * np.array([.60, 1, .74, .38, .02])[:n] if n == 5 else wide * (1 - t))[:, None]; V = np.stack([C - side * w, C + out * w * .34, C + side * w, C - out * w * .25], 1).reshape(-1, 3); T = strip(4, n); N = normals(V, T)
    if ((V - np.repeat(C, 4, 0)) * N).sum() < 0: T, N = T[:, ::-1], -N
    return V, T, unit(N * .45 + out)
P = {k: Part() for k in ('body', 'head', 'tongue', 'lidR', 'lidL', 'earR', 'earL')}
V, T, N = sculpt(shape, (-.085, -.004, -.285), (.085, .340, .515), .0038, .50); weigh(V, T)
P['body'].add(V, T, N, coat(V, N), CLOTH, .34, .10, ink=1.)
def area(V, T): return np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1)
def strew(f, V, T, N, count, far, want=None):  # spread over a surface, none too near another
    a = area(V, T); pick = rng.choice(len(T), count * 9, p=a / a.sum()); w = rng.dirichlet((1, 1, 1), len(pick)); S = (V[T[pick]] * w[..., None]).sum(1); M = unit((N[T[pick]] * w[..., None]).sum(1)); keep = []
    for i in range(len(S)):
        if want is not None and not want(S[i], M[i]): continue
        if all(((S[i] - S[k]) ** 2).sum() > far * far for k in keep): keep.append(i)
        if len(keep) >= count: break
    return S[keep], M[keep]
def along(p):  # which way the fur lies
    x, y, z = p
    if z > .18: return A(0, 0, 1)
    if y < .15: return A(0, -1, .25)
    if z < -.14 and y > .24: return A(0, -.85, .55)
    return A(0, -.38, 1)
S, M = strew(shape, V, T, N, 1050, .0108, lambda p, m: p[1] > .050)
for p, m in zip(S, M):
    d = along(p); d = unit(d - m * (d @ m) + rng.normal(0, .10, 3)); bib = p[2] < -.12 and m[2] < -.35 and .15 < p[1] < .33; tl = p[2] > .19
    long = (.034 if bib else .032 if tl else .019 if p[1] < .15 else .027) * rng.uniform(.8, 1.25); c = coat(p[None], m[None], rng.normal(0, .35))[0] * rng.uniform(.90, 1.12)
    a = tuft(p, d, m, long, long * (.20 if bib else .17), .30 if bib or tl else .15); P['body'].add(*a, c, CLOTH, .22, .12, ink=.5 if rng.random() < (.30 if bib or tl else .07) else 0)

# ---- the head, sculpted around H
def almond(Q, grow=0.):  # the opening between the lids, slanting up to the outer corner
    q = Q - EYE; u = q[..., 0] * .93 + q[..., 2] * .36; v = q[..., 1]; a = -.20; u, v = u * math.cos(a) - v * math.sin(a), u * math.sin(a) + v * math.cos(a); u = u / (.0138 + grow); return (np.abs(v + .0006) - (.0098 + grow) * np.clip(1 - np.abs(u) ** 2.1, -1, 1)) * .75
def skull(P, holes=True):
    Q = both(P); f = su(ell(P, (0, .004, .004), (.0480, .0430, .0480)), ell(Q, (.0250, -.0150, -.0080), (.0270, .0235, .0310)), .022)
    f = su(f, cone(P, (0, .010, -.034), (0, -.0070, -.0560), .0150, .0092), .014); f = su(f, ell(Q, (.0100, -.0185, -.0500), (.0140, .0112, .0135)), .007); f = su(f, ell(P, (0, -.0300, -.0430), (.0120, .0085, .0125)), .009)
    f = su(f, ell(Q, EYE, (R + .0030,) * 3), .007); f = su(f, cone(P, (0, -.020, .012), (0, -.040, .034), .040, .046), .03)
    f = ss(f, cone(P, (0, -.0165, -.0680), (0, -.0270, -.0600), .0011, .0013), .0022)
    return ss(f, np.maximum(almond(Q), Q[..., 2] + .020), .0016) if holes else f
def face(V, N, loose=0.):
    x, y, z = V.T; X = np.abs(x); c = np.broadcast_to(SMOKE, V.shape).copy(); w = loose * .002
    s = step(.0035, .0015, np.abs(X - .0055 - np.maximum(y - .020, 0) * .18 + w)) * step(.014, .019, y) * step(.030, .010, z)                             # the M on its brow, running back
    s = np.maximum(s, step(.0036, .0016, np.abs(X - .0180 - np.maximum(y - .020, 0) * .30 + w)) * step(.019, .023, y) * step(.030, .010, z)); s = np.maximum(s, step(.0030, .0012, np.abs(y - .0205 - (X - .005) * .35)) * step(.004, .006, X) * step(.018, .016, X) * step(-.02, -.03, z))
    for k, (h, sl) in enumerate(((-.0005, .22), (-.0135, .05), (-.0250, -.12))): s = np.maximum(s, step(.0032, .0012, np.abs(y - h - (X - .035) * sl + w)) * step(.0335, .0375, X) * step(.034, .020, z))
    c = mix(c, DARK, (s * .92)[:, None]); pale = step(.0055, -.0015, almond(both(V), .0038)) ; c = mix(c, PALE * 1.15, (pale * .8)[:, None]); rim = step(.0012, -.0004, almond(both(V), .0019)) * np.maximum(step(.0052, .0008, y - EYE[1]), .25); c = mix(c, DARK * .7, rim[:, None])
    m = np.maximum(step(1.10, .96, np.sqrt(((V - A(0, -.0240, -.0520)) / A(.0265, .0150, .0270)) ** 2 @ np.ones(3))), step(.0068, .0048, X + np.maximum(y - .004, 0) * .25) * step(-.030, -.036, z) * step(.018, .012, y)); m = np.maximum(m, step(-.030, -.036, y) * step(.02, .0, z)); c = mix(c, WHITE, m[:, None])
    lip = step(.0016, .0006, np.abs(y + .0262 + .0022 * np.cos(np.minimum(X / .0095, 1.15) * 6.0) * .5)) * step(.0150, .0125, X) * step(-.044, -.049, z); cleft = step(.0013, .0005, X) * step(-.0265, -.0255, y) * step(-.0125, -.0140, y) * step(-.055, -.058, z); c = mix(c, color(0x3a2026), np.maximum(lip, cleft)[:, None] * .9)
    dots = np.zeros(len(V))
    for (a, b) in ((.0115, -.0160), (.0150, -.0175), (.0130, -.0205), (.0170, -.0212)): dots = np.maximum(dots, step(.0011, .0006, np.hypot(X - a, y - b)) * step(-.045, -.05, z))
    return mix(c, color(0x55464a), dots[:, None])
V, T, N = sculpt(skull, (-.066, -.066, -.074), (.066, .058, .066), .0016, .42); P['head'].add(V + H, T, N, face(V, N), CLOTH, .20, .10, ink=.9)
S, M = strew(skull, V, T, N, 330, .0075, lambda p, m: p[2] > -.030 and (abs(p[0]) > .030 or p[1] > .020 or p[1] < -.030) and np.hypot(abs(p[0]) - EYE[0], p[1] - EYE[1]) > .021)
for p, m in zip(S, M):
    d = A(np.sign(p[0]) * .45, -.55 if p[1] < .02 else .05, .8); ruff = abs(p[0]) > .036 and p[1] < .004; d = unit(d - m * (d @ m) + rng.normal(0, .09, 3)); long = (.027 if ruff else .0125) * rng.uniform(.8, 1.25)
    P['head'].add(*[q + H if i == 0 else q for i, q in enumerate(tuft(p, d, m, long, long * (.23 if ruff else .26), .42 if ruff else .16))], face(p[None], m[None], rng.normal(0, .5))[0] * rng.uniform(.88, 1.14), CLOTH, .2, .12, ink=.5 if ruff and rng.random() < .4 else 0)
f = lambda P: su(ell(both(P), (.0036, -.0088, -.0640), (.0044, .0034, .0036)), ell(P, (0, -.0118, -.0640), (.0026, .0036, .0034)), .0024)
a = sculpt(f, (-.012, -.020, -.072), (.012, -.002, -.056), .0007, .5); P['head'].add(a[0] + H, a[1], a[2], PINK, SKIN, .2, .8, ink=.5)
for s in (1, -1):
    flat = A(s, 1, 1); g = unit(A(s * .30, .02, -1)); u = unit(np.cross(A(0, 1, 0), g)) * 1.; v = np.cross(g, u)
    a = ball((0, 0, 0), 1., 22); U = a[0]; X, Y, Z = U @ u, U @ v, U @ g; r = np.hypot(X, Y)
    iris = mix(color(0xd9d23e), color(0x4f9a3c), step(.25, .75, r)[:, None]); iris = mix(iris, color(0xf2e27a), (step(.0, .7, -Y) * step(.9, .5, r) * .5)[:, None]); iris = mix(iris, color(0x16220f), step(.74, .86, r)[:, None]); pupil = step(1.10, .94, np.sqrt((X / .34) ** 2 + (Y / .66) ** 2)); c = mix(iris, color(0x060508), pupil[:, None])
    c[Z < 0] = color(0x0a0808); P['head'].add(U * R + H + EYE * flat, a[1], U, c, PLAIN, 0, .9, glow=.16, ink=0)
    for o, k in ((u * -.30 * s + v * .42, .0027), (u * .30 * s - v * .36, .0013)): q = unit(g + o) * (R + .0001); b = ball(H + EYE * flat + q, k * .62, 6); P['head'].add(*b, color(0xfff8ec), PLAIN, 0, 0, glow=.9, ink=0)
    # the lid, closed: public/cat-body.js turns it up, into the head
    th = np.linspace(-.62, 1.15, 12); ph = np.linspace(-1.02, 1.02, 15); L = np.array([(math.sin(b_) * math.cos(t_ * (1 - .25 * abs(b_) / 1.02)), math.sin(t_ - .10 * abs(b_)), -math.cos(b_) * math.cos(t_)) for t_ in th for b_ in ph]); L = unit(L); e = np.repeat(th, len(ph)); F = strip(len(ph), len(th), False); F, n_ = outward(L, F, normals(L, F), A(0, 0, 0))
    P['lid' + 'RL'[s < 0]].add(L * (R + .0010) + H + EYE * flat, F, L, mix(mix(SMOKE, PALE * 1.1, .55), DARK * .5, step(-.27, -.36, e)[:, None]), CLOTH, .5, .0, ink=0)
    # the ears: a folded leaf, hollow in front
    B, E = A(.0300, .026, .004), A(.0470, .0860, .002)
    def ear(Q):
        q = Q.copy(); q[..., 2] = (q[..., 2] - .004) * 1.75 + .004; o = cone(q, B, E, .0235, .0022); k = Q.copy(); k[..., 2] = (k[..., 2] + .0150) * 1.15; i = cone(k, B + A(-.001, .004, 0), E - A(.0012, .008, 0), .0195, .0020); return ss(o, i, .003)
    a = sculpt(ear, (.0, .005, -.030), (.064, .094, .030), .0017, .4); inside = step(.3, -.35, a[2][:, 2]) * step(.0015, .0045, -cone(np.concatenate([a[0][:, :2], a[0][:, 2:] * 0 + .004], 1), B, E, .0190, .0010)); c = mix(SMOKE * .85, EARS, inside[:, None]); c = mix(c, DARK, (step(.072, .080, a[0][:, 1]) * .8)[:, None])
    a = a if s > 0 else flip(*a); n = 'ear' + 'RL'[s < 0]; P[n].add(a[0] + H, a[1], a[2], c, CLOTH, .2, .06, ink=.9)
    for k in range(9): r0 = A(.0190 + .0024 * k, .030 + .0016 * k, -.0075 + .0006 * k); b = tuft(r0 * flat + H, A(s * (.05 + .055 * k), 1, -.18), A(0, 0, -1), rng.uniform(.016, .036), .0030, .2); P[n].add(*b, PALE * rng.uniform(.8, 1.2), CLOTH, .1, .1, ink=.3 if k in (0, 5) else 0)
    for k in range(3): b = tuft((E - A(.001 * k, .004, 0)) * flat + H, A(s * (.25 + .15 * k), 1, .1), A(0, 0, -1), .013, .0018, .1); P[n].add(*b, DARK, CLOTH, .1, .1, ink=.3)
    for k in range(6): # whiskers, and two long hairs over each eye
        up = (k - 2.2) * .17; r0 = A(.0135 + .0008 * (k % 3), -.0165 - .0012 * k, -.0560); w = tube([(r0 + A(t_ * .060, up * t_ * .040 - .016 * t_ * t_, .020 * t_ + .012 * t_ * t_)) * flat + H for t_ in np.linspace(0, 1, 5)], [.00042, .00036, .00022, .00008], 4, 8); P['head'].add(*w, WHITE, PLAIN, 0, .4, glow=.12, ink=0)
    for k in range(2): w = tube([(A(.0190 + .004 * k, .0185, -.0400) + A(.016 + .008 * k, .034, .006) * t_ + A(.010, -.008, .010) * t_ * t_) * flat + H for t_ in np.linspace(0, 1, 5)], [.00036, .0003, .0002, .00008], 4, 7); P['head'].add(*w, WHITE, PLAIN, 0, .4, glow=.12, ink=0)

f = lambda P: np.maximum(ell(P, (0, -.0255, -.0540), (.0062, .0022, .0150)), -cone(P, (0, -.0225, -.070), (0, -.0225, -.045), .0012, .0012))
a = sculpt(f, (-.009, -.030, -.072), (.009, -.020, -.036), .0008, .6); P['tongue'].add(a[0] + H, a[1], a[2], color(0xc8606c), SKIN, .2, .7, ink=.3)
write('cat', P, {'head': (0, 0, 0)}, lambda n, V: carried('head' if n == 'head' else n, V))
with open(os.path.join(HERE, '..', 'public', 'cat-bones.js'), 'w', encoding='utf-8', newline='\n') as fh:
    fh.write('// Written by art/cat.py: the joints of the cat, in the order its model counts them: [name, the joint it hangs on, where it is]\nexport default ' + json.dumps([[n, p, [round(float(v), 4) for v in a]] for n, p, a, *_ in BONES]) + ';\n')
