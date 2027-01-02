# The raven and the crow on the beam over the bell. Run with Blender, which needs no window for it:
#   blender --background --factory-startup --python art/birds.py
# Writes public/models/birds.glb (shapes) and public/models/birds.webp (painted feathers), and art/birds.blend to look at.
# Every shape and every brush stroke is made by the lines below. Sizes are in meters; a bird looks along -Y, and up is Z.
import bpy, math, json, struct, os, random
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'models')
os.makedirs(OUT, exist_ok=True)
V = lambda *a: np.array(a, float)
unit = lambda v: v / (np.linalg.norm(v) + 1e-12)
mix = lambda a, b, t: a + (b - a) * t
def spline(keys, t):  # smooth through the keys, t from 0 to 1
    k = np.array(keys, float); n = len(k) - 1; x = min(max(t, 0), 1) * n; i = min(int(x), n - 1); f = x - i
    p = [k[max(i - 1, 0)], k[i], k[i + 1], k[min(i + 2, n)]]
    return 0.5 * (2 * p[1] + (p[2] - p[0]) * f + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * f * f + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * f ** 3)

# ---- the picture: four tiles. Red: how light the paint is. Green: where the sheen lies. Blue: how much ink.
CELL = 256
def paint():
    rng = np.random.default_rng(7)
    img = np.zeros((CELL * 2, CELL * 2, 3))
    y, x = np.mgrid[0:CELL, 0:CELL] / (CELL - 1.0)   # y runs along the feather from its root, x across
    def strokes(slant, count, along, thick):         # brush strokes that leave the shaft at a slant
        s = np.zeros((CELL, CELL))
        for _ in range(count):
            side = rng.choice([-1, 1]); y0 = rng.uniform(-0.15, 0.95); w = rng.uniform(0.4, 1) * thick; much = rng.uniform(0.3, 1)
            a, b = sorted(rng.uniform(0.02, 0.5, 2)); d = (x - 0.5) * side
            line = y0 + d * slant + 0.25 * d * d
            edge = np.clip((d - a) * 30, 0, 1) * np.clip((b + 0.12 - d) * 14, 0, 1)
            s = np.maximum(s, much * edge * np.clip(1.5 - np.abs(y - line) / w * 1.5, 0, 1) * np.clip((y - along) * 4 + 1, 0, 1))
        return s
    def tile(i, slant, count, thick, shaft):
        d = np.abs(x - 0.5) * 2
        base = 0.34 + 0.3 * y + 0.16 * (x < 0.5)     # two planes, one lighter, as if cut with a knife
        s, sheen = strokes(slant, count, 0.1, thick), strokes(slant, count // 2, 0.35, thick * 1.7)
        val = base + 0.32 * s - 0.2 * strokes(slant, count // 2, 0, thick * 0.7)
        val += shaft * np.clip(1 - np.abs(x - 0.5) / 0.018, 0, 1) * (1 - y * 0.6)
        ink = np.clip((d - 0.86) * 9, 0, 1) * 0.8 + np.clip((0.16 - y) * 5, 0, 1) * 0.75
        for _ in range(3):                           # splits in the vane
            side, y0 = rng.choice([-1, 1]), rng.uniform(0.45, 0.85); q = (x - 0.5) * side
            ink = np.maximum(ink, np.clip(1.4 - np.abs(y - y0 - q * slant) / 0.012, 0, 1) * np.clip((q - 0.3) * 9, 0, 1))
        r, c = divmod(i, 2)
        img[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = np.stack([val, sheen * (0.35 + 0.65 * y), np.clip(ink, 0, 1)], -1)
    tile(0, 0.9, 46, 0.030, 0.10)   # small feathers
    tile(1, 0.35, 90, 0.014, 0.30)  # flight feathers
    horn = np.zeros((CELL, CELL))                   # beak: long strokes from root to tip
    for _ in range(60):
        x0, w, a = rng.uniform(0, 1), rng.uniform(0.005, 0.03), rng.uniform(-0.3, 0.9)
        horn = np.maximum(horn, rng.uniform(0.2, 1) * np.clip(1.4 - np.abs(x - x0 - 0.06 * np.sin(y * 3 + x0 * 9)) / w, 0, 1) * np.clip((y - a) * 6, 0, 1) * np.clip((a + 0.55 - y) * 6, 0, 1))
    img[CELL:, :CELL] = np.stack([0.42 + 0.35 * horn, 0.25 * horn, 0 * horn], -1)
    skin = 0.5 + 0.12 * np.sin(y * 60) * (np.abs(x - 0.5) < 0.4)
    img[CELL:, CELL:] = np.stack([skin, 0 * skin, np.clip(np.sin(y * 60) * 2 - 1.6, 0, 1)], -1)
    full = np.ones((CELL * 2, CELL * 2, 4), np.float32); full[..., :3] = np.clip(img, 0, 1)
    pic = bpy.data.images.new('birds', CELL * 2, CELL * 2); pic.colorspace_settings.name = 'Non-Color'
    pic.pixels.foreach_set(full.ravel())             # the first row is the lowest: v = 0
    pic.filepath_raw = os.path.join(OUT, 'birds.webp'); pic.file_format = 'WEBP'
    bpy.context.scene.render.image_settings.quality = 88
    pic.save()
    pic.pack()
    return pic

class Piece:  # one thing that moves by itself
    def __init__(self, pivot): self.p, self.uv, self.kind, self.f, self.face, self.pivot = [], [], [], [], [], V(*pivot)
    def add(self, pts, uvs, faces, tile, kind, face=(0, 0, 0)):
        k = len(self.p); r, c = divmod(tile, 2); m = 0.012
        self.p += [np.asarray(q, float) for q in pts]; self.kind += [kind] * len(pts); self.face += [face] * len(pts)
        self.uv += [(c * 0.5 + m + min(max(u, 0), 1) * (0.5 - 2 * m), r * 0.5 + m + min(max(v, 0), 1) * (0.5 - 2 * m)) for u, v in uvs]
        self.f += [tuple(i + k for i in q) for q in faces]

# What a corner is made of: 0 feather, 1 feather with much sheen, 2 horn, 3 leg, 4 iris, 5 pupil, 6 glint in the eye,
# 7 the iris of its left eye, 8 the feathers of another color
def feather(piece, root, along, up, length, width, droop=0.15, tile=0, kind=0, tip=0.72, thick=0.1, n=5, side=0.0):
    along = unit(along); up = unit(up - along * np.dot(up, along)); across = np.cross(along, up)
    pts, uvs, faces = [], [], []
    for i in range(n + 1):
        s = i / n
        w = width * 0.5 * (min(1, 0.55 + s * 1.6) if s < tip else max(0.0, 1 - ((s - tip) / (1 - tip)) ** 1.5))
        c = root + along * length * s - up * droop * length * s * s + across * side * length * s * s
        h = width * thick * (1 - 0.6 * s)
        pts += [c - across * w - up * h * 0.5, c + up * h, c + across * w - up * h * 0.5, c - up * h * 0.9]
        uvs += [(0.02, s), (0.5, s), (0.98, s), (0.5, s)]
    for i in range(n):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            faces.append((a, b, b + 4, a + 4))
    piece.add(pts, uvs, faces, tile, kind, tuple(up))   # the way the plumage faces here: it shades as one mass, not as single feathers

def tube(piece, rings, tile, kind, seg=14, cap=True):  # rings: center, half across (a vector), half up (a vector), how square
    pts, uvs, faces = [], [], []
    for i, (c, a, b, sq) in enumerate(rings):
        for k in range(seg):
            t = 2 * math.pi * k / seg; co, si = math.cos(t), math.sin(t); q = 2 / sq
            pts.append(c + a * math.copysign(abs(co) ** q, co) + b * math.copysign(abs(si) ** q, si)); uvs.append((abs(k / seg * 2 - 1), i / (len(rings) - 1)))
    for i in range(len(rings) - 1):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    if cap: faces += [tuple(reversed(range(seg))), tuple((len(rings) - 1) * seg + k for k in range(seg))]
    piece.add(pts, uvs, faces, tile, kind)

def ball(piece, c, r, kind, axis, seg=14, rows=8, part=1.0):
    axis = unit(axis); a = unit(np.cross(axis, V(0, 0, 1))); b = np.cross(a, axis)
    rings = [(c + axis * r * math.cos(math.pi * part * (1 - i / rows)), a * max(r * math.sin(math.pi * part * (1 - i / rows)), 1e-5), b * max(r * math.sin(math.pi * part * (1 - i / rows)), 1e-5), 2) for i in range(rows + 1)]
    tube(piece, rings, 3, kind, seg)

def bird(raven, seed):
    rnd = random.Random(seed); j = lambda a: rnd.uniform(-a, a)
    body, head = Piece((0, 0, 0)), Piece((0, -0.092, 0.475))
    g = 1.0 if raven else 0.94                         # how stout
    line = [(.215, .118), (.15, .16), (.07, .212), (-.015, .285), (-.07, .365), (-.092, .435), (-.1, .49), (-.103, .535)]
    across = [.03, .082, .122, .137, .128, .1, .078, .066]; deep = [.028, .07, .11, .128, .12, .096, .08, .07]
    def spine(t):
        y, z = spline(line, t); y2, z2 = spline(line, min(t + .01, 1)); y1, z1 = spline(line, max(t - .01, 0))
        tan = unit(V(0, y2 - y1, z2 - z1)); return V(0, y, z), tan, unit(np.cross(V(1, 0, 0), tan)) * -1
    def skin(t, a):                                    # a: 0 the right side, 90 degrees the back, -90 the breast
        c, tan, back = spine(t); w, d = spline([[q] for q in across], t)[0] * g, spline([[q] for q in deep], t)[0] * g
        co, si = math.cos(a), math.sin(a)
        return c + V(1, 0, 0) * co * w + back * si * d, unit(V(1, 0, 0) * co / w + back * si / d), tan
    def core(piece, t0, t1, n):
        rings = []
        for i in range(n + 1):
            t = mix(t0, t1, i / n); c, tan, back = spine(t); w, d = spline([[q] for q in across], t)[0] * g, spline([[q] for q in deep], t)[0] * g
            rings.append((c, V(1, 0, 0) * w * .9, back * d * .9, 2))
        tube(piece, rings, 0, 0, 20)
    core(body, 0, .84, 12); core(head, .76, 1, 4)

    # small feathers, in rows like tiles on a roof
    rows = 15
    for r in range(rows):
        t = mix(.06, .86, r / (rows - 1)); w = spline([[q] for q in across], t)[0]; n = max(7, int(round(w * 118)))
        for k in range(n):
            a = 2 * math.pi * (k + (r % 2) * .5) / n + j(.05); p, out, tan = skin(t, a)
            front = max(0, -math.sin(a)); size = mix(.085, .062, t) * (1 + .18 * front) * (1 + j(.12))
            feather(body, p - out * .006, -tan + out * (.16 + .08 * front + j(.05)), out, size * 1.25, size * .78, .22, kind=1 if a % (2 * math.pi) < math.pi else 0, side=j(.08))
    for r in range(4):                                 # neck, which turns with the head
        t = mix(.8, .98, r / 3); n = 11
        for k in range(n):
            a = 2 * math.pi * (k + (r % 2) * .5) / n; p, out, tan = skin(t, a)
            throat = max(0, -math.sin(a)) ** 1.5; shag = throat * (1 if raven else .25)
            feather(head, p - out * .006, -tan + out * (.14 + .28 * shag + j(.06)), out, .066 * (1 + .85 * shag) * (1 + j(.12)), .047 * (1 - .32 * shag), .12 + .1 * shag, kind=8 if not raven and throat > .55 else 1, tip=mix(.7, .35, shag), side=j(.1))

    if raven:                                          # one streak of another color, in front, on its right
        for t, a, ln in ((.97, 3.95, .125), (.90, 3.85, .15), (.83, 4.0, .13)):
            p, out, tan = skin(t, a); feather(head, p + out * .012, -tan + out * .2, out, ln, .026, .2, kind=8, tip=.3, n=6)

    # thighs and legs
    for s in (-1, 1):
        hip, knee, foot = V(s * .062, .03, .2), V(s * .06, .016, .085), V(s * .06, -.005, .012)
        tube(body, [(mix(hip, knee, i / 4), V(1, 0, 0) * mix(.046, .016, i / 4), V(0, 1, 0) * mix(.056, .018, i / 4), 2) for i in range(5)], 0, 0, 10)
        for r in range(4):
            c = mix(hip, knee, .25 + r * .22); w = mix(.046, .019, .25 + r * .22)
            for k in range(7):
                a = 2 * math.pi * (k + (r % 2) * .5) / 7; out = V(math.cos(a), math.sin(a), 0)
                feather(body, c + out * w * .9, V(0, -.08, -1) + out * .12, out, .062 * (1 + j(.15)), .036, .1, tip=.5)
        tube(body, [(mix(knee, foot, i / 3), V(1, 0, 0) * (.0095 - .002 * math.sin(i)), V(0, 1, 0) * (.011 - .002 * math.sin(i)), 2) for i in range(4)], 3, 3, 8)
        for spread, ln in ((-.5, .056), (0, .068), (.5, .056), (math.pi, .05)):
            d = V(math.sin(spread) * (1 if spread != math.pi else 0), -math.cos(spread), 0); pts = [(0, .011), (.35, .013), (.7, .010), (1, .007)]
            tube(body, [(foot + d * ln * u + V(0, 0, h - .012), np.cross(d, V(0, 0, 1)) * (.0092 - .002 * u), V(0, 0, 1) * (.0085 - .002 * u), 2) for u, h in pts], 3, 3, 7)
            end = foot + d * ln + V(0, 0, -.004)
            tube(body, [(end + d * .024 * math.sin(u * 1.3) + V(0, 0, .002 - .018 * (1 - math.cos(u * 1.5))), np.cross(d, V(0, 0, 1)) * mix(.0062, .0006, u), V(0, 0, 1) * mix(.0068, .0006, u), 2) for u in (0, .35, .7, 1)], 2, 2, 6)

    # folded wings: every feather points to where the tips meet, over the tail
    for s in (-1, 1):
        tipat = V(s * .03, .335, .045) if raven else V(s * .034, .31, .06)
        def on(t, a, off):
            p, out, tan = skin(t, a if s > 0 else math.pi - a); return p + out * off, out
        sets = [  # from the front edge: t from, to; a from, to; how many; length as a part of the way to the tip, or meters; width; tile; off the body
            (.50, .30, 1.12, -.42, 9, ('w', .80, 1.0), .040, 1, .012),   # primaries
            (.60, .36, 1.05, -.40, 10, ('w', .60, .74), .044, 1, .022),  # secondaries
            (.68, .46, 1.12, -.42, 9, ('m', .125, .11), .047, 1, .032),  # great coverts
            (.74, .55, 1.05, -.42, 8, ('m', .088, .078), .048, 0, .038),
            (.80, .63, 1.10, -.36, 7, ('m', .068, .062), .048, 0, .040),
            (.85, .71, 1.02, -.24, 6, ('m', .056, .052), .046, 0, .036)]
        for row, (t0, t1, a0, a1, n, ln, wd, tile, off) in enumerate(sets):
            for i in range(n):
                u = (i + .5 * (row % 2) * .6) / (n - 1); a = mix(a0, a1, u); t = mix(t0, t1, .5 + .5 * math.sin((u - .5) * math.pi)) if row > 1 else mix(t0, t1, u)
                p, out = on(t, a, off - .0025 * i * (row < 2)); goal = tipat + V(s * .022 * (1 - u), .0, .035 * (.5 - u)); way = goal - p
                length = np.linalg.norm(way) * mix(ln[1], ln[2], 1 - abs(u - .35)) if ln[0] == 'w' else mix(ln[1], ln[2], u)
                lift = .05 if row < 2 else .10
                feather(body, p, unit(way) + out * (lift + j(.02)), out, length * (1 + j(.04)), wd * (1 + j(.06)), .10 if row < 2 else .2, tile, 1, tip=.78 if row < 2 else .66, n=7 if row < 2 else 5, thick=.07 if row < 2 else .1)

    # tail: a wedge for the raven, cut straight for the crow
    for i in range(9):
        u = (i - 4) / 4; ln = (.245 - .085 * abs(u) ** 1.2) if raven else (.2 - .012 * abs(u))
        feather(body, V(u * .026, .185, .125 - abs(u) * .006), V(u * .34, .62, -.60), V(0, .62, .6), ln, .05, .05, 1, 1, tip=.84 if not raven else .74, n=6, thick=.06)
    for i in range(7):
        u = (i - 3) / 3; feather(body, V(u * .034, .165, .15 - abs(u) * .012), V(u * .3, .66, -.5), V(0, .62, .6), .1, .048, .1, 0, 1)

    # head
    hc = V(0, -.13, .578); hr = V(.064, .088, .068) * (1.0 if raven else .96)
    if not raven: hc = hc + V(0, .004, -.002)
    look = unit(V(0, -1, -.10)); crown = unit(np.cross(V(1, 0, 0), look)) * -1
    if crown[2] < 0: crown = -crown
    at = lambda f, a: (lambda q: (hc + V(q[0] * hr[0], 0, 0) + look * q[1] * hr[1] + crown * q[2] * hr[2], unit(V(q[0] / hr[0], 0, 0) + look * q[1] / hr[1] + crown * q[2] / hr[2])))((math.cos(a) * math.sin(f), math.cos(f), math.sin(a) * math.sin(f)))
    tube(head, [(hc + look * hr[1] * .97 * math.cos(math.pi * (1 - i / 10)), V(1, 0, 0) * hr[0] * .97 * max(.02, math.sin(math.pi * (1 - i / 10))), crown * hr[2] * .97 * max(.02, math.sin(math.pi * (1 - i / 10))), 2) for i in range(11)], 0, 0, 18)
    eyes = [at(.92, .30 if s > 0 else math.pi - .30) for s in (-1, 1)]
    for r in range(8):
        f = mix(.42, 2.35, r / 7); n = max(6, int(round(15 * math.sin(f) + 1)))
        for k in range(n):
            a = 2 * math.pi * (k + (r % 2) * .5) / n; p, out = at(f, a)
            if min(np.linalg.norm(p - e[0]) for e in eyes) < .0235: continue
            back = unit(-look - out * np.dot(-look, out)); size = mix(.032, .05, r / 7)
            brow = .18 if math.sin(a) > .45 and r < 3 else 0
            feather(head, p - out * .004, back + out * (.15 + brow + j(.04)) - V(0, 0, .12), out, size * 1.3 * (1 + j(.1)), size * .8, .3, kind=1 if math.sin(a) > -.2 else 0, tip=.62, n=4)
    for s, (p, out) in zip((-1, 1), eyes):             # a hard brow over each eye gives the look its character
        for i in range(4):
            q, o = at(.58 + .2 * i, (.60 + .02 * i) if s > 0 else math.pi - .60 - .02 * i)
            feather(head, q + o * .003, -look + o * .30 + V(0, 0, -.16), o + V(0, 0, .6), .046, .026, .25, kind=1, tip=.5, n=4)
    # beak: two halves, cut with flat sides
    L = .135 if raven else .102; H = .031 if raven else .0235; W = .0235 if raven else .0195
    base = hc + look * hr[1] * .80 - crown * .004
    def half(upper):
        rings = []
        for i in range(9):
            u = i / 8; hook = (.030 if raven else .016) * max(0, u - .45) ** 1.7 * 2.2
            arch = (.010 if raven else .005) * math.sin(min(1, u * 1.25) * math.pi)
            shrink = (1 - u ** 2.4) * .97 + .03 if raven else (1 - u ** 1.9) * .97 + .03
            if upper: c, h, l = base + look * L * u + crown * (H * .36 * shrink + arch * .5 - hook), H * .62 * shrink, 1
            else: c, h, l = base + look * L * .9 * u - crown * (H * .40 * shrink + hook * .55 + .001), H * .36 * shrink, 1
            rings.append((c, V(1, 0, 0) * W * shrink, crown * h, 2.0 if u < .1 else 1.55))
        tube(head, rings, 2, 2, 10)
    half(True); half(False)
    for i in range(14):                                # bristles over the nostrils
        a = mix(-.15, math.pi + .15, i / 13); o = V(math.cos(a), 0, 0) * .9 + crown * math.sin(a)
        feather(head, base + o * W * .95 - look * .012, look + o * .16, o, (.056 if raven else .038) * (1 + j(.18)), .013, .12, kind=0, tip=.3, n=3)
    lids = Piece(eyes[0][0] * V(0, 1, 1))              # eyes, which close by getting flat
    for s, (p, out) in zip((-1, 1), eyes):
        d = unit(out + look * .22 - crown * .10); c = p - out * .0085
        ball(lids, c, .0168, 5, d, part=1)
        ball(lids, c, .0174, 4 if s < 0 else 7, d, part=.40)
        ball(lids, c, .0179, 5, d, part=.165)
        ball(lids, c + d * .0150 + crown * .0068 + look * .0045, .0030, 6, d, 8, 4)
    big = 1.08 if raven else 1.2                       # heads a little larger than life: it is the face one looks for
    for q in (head, lids): q.p = [head.pivot + (p - head.pivot) * big for p in q.p]
    return {'body': body, 'head': head, 'eyes': lids}

# ---- finish a piece: normals, and how hidden every corner is from the light around it
def finish(pieces, scale):
    allp, allf = [], []
    for q in pieces.values():
        k = len(allp); allp += [Vector(p) for p in q.p]; allf += [tuple(i + k for i in f) for f in q.f]
    tree = BVHTree.FromPolygons(allp, allf)
    rng = np.random.default_rng(3); rays = rng.normal(size=(20, 3)); rays /= np.linalg.norm(rays, axis=1)[:, None]
    out = {}
    for name, q in pieces.items():
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(p * scale) for p in q.p], [], q.f); me.update()
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        vol = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(vol)
        uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', [c for l in me.loops for c in q.uv[l.vertex_index]])
        nor = np.array([tuple(v.normal) for v in me.vertices]); pos = np.array(q.p); dark = np.ones(len(pos))
        lit = nor + np.array(q.face) * 1.5; lit /= np.linalg.norm(lit, axis=1)[:, None]
        if name != 'eyes':
            for i, (p, n) in enumerate(zip(pos, nor)):
                hit = m = 0
                for d in rays:
                    if np.dot(d, n) < .15: continue
                    m += 1; h = tree.ray_cast(Vector(p + n * .004), Vector(d), .07)
                    if h[0] is not None: hit += 1 - .6 * h[3] / .07
                dark[i] = 1 - .85 * hit / max(m, 1)
        me.calc_loop_triangles(); tri = np.array([tuple(t.vertices) for t in me.loop_triangles])
        col = me.color_attributes.new('shade', 'FLOAT_COLOR', 'POINT'); col.data.foreach_set('color', np.stack([dark, dark, dark, np.ones(len(dark))], 1).ravel().astype(np.float32))
        out[name] = dict(pos=pos * scale, nor=lit, uv=np.array(q.uv), kind=np.array(q.kind), dark=dark, tri=tri, pivot=q.pivot * scale, ob=vol)
    return out

# ---- a small .glb: numbers kept in two bytes instead of four
def write(birds, path, under={'eyes': 'head'}):  # under: which pieces hang on another one, and move with it
    blob, views, acc, meshes, nodes, top = bytearray(), [], [], [], [], []
    turn = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)   # Blender's up is Z, the world's is Y
    def put(a, ctype, kind, target, norm=False, **more):
        while len(blob) % 4: blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target, **({'byteStride': a.strides[0]} if target == 34962 else {}))); blob.extend(a.tobytes())
        acc.append(dict(bufferView=len(views) - 1, componentType=ctype, count=len(a), type=kind, **({'normalized': True} if norm else {}), **more)); return len(acc) - 1
    for bname, parts in birds.items():
        idx = {}
        for name, q in parts.items():
            p = turn(q['pos'] - q['pivot']); big = np.abs(p).max(); ip = np.zeros((len(p), 4), np.int16); ip[:, :3] = np.round(p / big * 32767)
            n = np.zeros((len(p), 4), np.int8); n[:, :3] = np.round(turn(q['nor']) * 127)
            uv = np.round(np.stack([q['uv'][:, 0], q['uv'][:, 1]], 1) * 65535).astype(np.uint16)
            c = np.zeros((len(p), 4), np.uint8); c[:, 0] = np.round(q['dark'] * 255); c[:, 1] = q['kind'] * 30; c[:, 3] = 255
            at = dict(POSITION=put(ip, 5122, 'VEC3', 34962, True, min=[int(v) for v in ip[:, :3].min(0)], max=[int(v) for v in ip[:, :3].max(0)]), NORMAL=put(n, 5120, 'VEC3', 34962, True), TEXCOORD_0=put(uv, 5123, 'VEC2', 34962, True), COLOR_0=put(c, 5121, 'VEC4', 34962, True))
            meshes.append(dict(name=f'{bname}-{name}', primitives=[dict(attributes=at, indices=put(q['tri'].ravel().astype(np.uint16 if len(p) < 65536 else np.uint32), 5123 if len(p) < 65536 else 5125, 'SCALAR', 34963))]))
            t = turn((q['pivot'] - (parts[under[name]]['pivot'] if name in under else 0 * q['pivot']))[None])[0]
            shape = dict(name=f'{bname}-{name}-shape', mesh=len(meshes) - 1, scale=[float(big)] * 3); nodes.append(shape)
            nodes.append(dict(name=f'{bname}-{name}', translation=[float(v) for v in t], children=[len(nodes) - 1])); idx[name] = len(nodes) - 1
        for a, b in under.items(): nodes[idx[b]]['children'].append(idx[a])
        nodes.append(dict(name=bname, children=[i for n, i in idx.items() if n not in under])); top.append(len(nodes) - 1)
    while len(blob) % 4: blob.append(0)
    doc = json.dumps(dict(asset=dict(version='2.0', generator='art/birds.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=top)], nodes=nodes, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))]), separators=(',', ':')).encode()
    doc += b' ' * (-len(doc) % 4)
    with open(path, 'wb') as f: f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(doc) + len(blob)) + struct.pack('<I4s', len(doc), b'JSON') + doc + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    return os.path.getsize(path)

if __name__ == '__main__':   # art/magpie.py uses what is above
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    pic = paint()
    birds = {'raven': finish(bird(True, 11), 1.0), 'crow': finish(bird(False, 29), .8)}
    size = write(birds, os.path.join(OUT, 'birds.glb'))
    for i, (name, parts) in enumerate(birds.items()):
        mat = bpy.data.materials.new(name); mat.use_nodes = True; tree = mat.node_tree; im = tree.nodes.new('ShaderNodeTexImage'); im.image = pic
        tree.links.new(im.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])
        for q in parts.values(): q['ob'].location.x = i * .5; q['ob'].data.materials.append(mat)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'birds.blend'), compress=True)
    print('BIRDS', {n: sum(len(q['tri']) for q in p.values()) for n, p in birds.items()}, 'glb', size, 'picture', os.path.getsize(os.path.join(OUT, 'birds.webp')))
