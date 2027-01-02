# The red kite that hangs on the wind over the great roof. Run with Blender, which needs no window for it:
#   blender --background --factory-startup --python art/kite.py
# Writes public/models/kite.glb, and art/kite.blend to look at. Its feathers are painted with the strokes in birds.webp.
# It was made from the magpie (art/magpie.py): the same way of building, another bird. Long wings with fingers at the ends, and a forked tail.
# Every shape is made by the lines below and the tools in art/birds.py. It looks along -Y, and up is Z.
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
from birds import *

# What a corner is made of: 0 rust-red feather, 1 dark brown feather, 2 horn, 3 leg and the yellow root of its bill, 4 iris, 5 pupil, 6 glint, 7 pale feather, 8 tail feather, a lighter rust
RUST, DARK, PALE, TAIL = 0, 1, 7, 8
SIZE = .95     # from the sizes below to meters. Like the two on the beam it is a little larger than life
rnd = random.Random(5); j = lambda a: rnd.uniform(-a, a)
X = V(1, 0, 0)
body, head, tail, legs, folded = Piece((0, 0, 0)), Piece((0, -.082, .390)), Piece((0, .165, .178)), Piece((0, .01, .17)), Piece((0, 0, 0))

line = [(.205, .160), (.150, .182), (.080, .215), (.005, .262), (-.052, .322), (-.080, .374), (-.094, .416), (-.102, .450)]
across = [.030, .076, .110, .124, .116, .090, .070, .060]; deep = [.028, .066, .102, .120, .114, .088, .070, .060]
def spine(t):
    y, z = spline(line, t); y2, z2 = spline(line, min(t + .01, 1)); y1, z1 = spline(line, max(t - .01, 0))
    tan = unit(V(0, y2 - y1, z2 - z1)); return V(0, y, z), tan, unit(np.cross(X, tan)) * -1
wide = lambda t: (spline([[q] for q in across], t)[0], spline([[q] for q in deep], t)[0])
def skin(t, a):                                        # a: 0 the right side, 90 degrees the back, -90 the breast
    c, tan, back = spine(t); w, d = wide(t); co, si = math.cos(a), math.sin(a)
    return c + X * co * w + back * si * d, unit(X * co / w + back * si / d), tan
def core(piece, t0, t1, n):
    rings = []
    for i in range(n + 1):
        t = mix(t0, t1, i / n); c, tan, back = spine(t); w, d = wide(t); rings.append((c, X * w * .9, back * d * .9, 2))
    tube(piece, rings, 0, RUST, 20)
core(body, 0, .84, 12); RUST, was = PALE, RUST; core(head, .76, 1, 4); RUST = was

# small feathers: black, but white on the belly and the flanks, with the edge of it uneven
for r in range(16):
    t = mix(.05, .87, r / 15); w = wide(t)[0]; n = max(8, int(round(w * 135)))
    for k in range(n):
        a = 2 * math.pi * (k + (r % 2) * .5) / n + j(.05); p, out, tan = skin(t, a); low = -math.sin(a)
        white = low > -.30 + j(.10) and .20 + .05 * low < t < .60 + .05 * (1 - low) + j(.02)
        size = mix(.078, .058, t) * (1 + .16 * max(0, low)) * (1 + j(.12))
        feather(body, p - out * .006, -tan + out * (.13 + .05 * max(0, low) + j(.04)), out, size * 1.3, size * .84, .22, kind=DARK if rnd.random() < (.13 if low > -.2 else .42) else RUST, side=j(.08))
for r in range(4):                                     # neck, which turns with the head
    t = mix(.8, .98, r / 3); grey = .45 + .16 * r
    for k in range(11):
        a = 2 * math.pi * (k + (r % 2) * .5) / 11; p, out, tan = skin(t, a)
        feather(head, p - out * .006, -tan + out * (.13 + j(.05)), out, .062 * (1 + j(.12)), .046, .14, kind=PALE if rnd.random() < grey else (RUST if rnd.random() < .7 else DARK), tip=.56, side=j(.1))

# thighs, and the thin black legs, which it draws up when it flies
for s in (-1, 1):
    hip, knee, foot = V(s * .052, .040, .185), V(s * .050, .026, .100), V(s * .050, .000, .012)
    tube(body, [(mix(hip, knee, i / 4), X * mix(.040, .013, i / 4), V(0, 1, 0) * mix(.048, .015, i / 4), 2) for i in range(5)], 0, RUST, 10)
    for r in range(4):
        u = .2 + r * .22; c = mix(hip, knee, u); w = mix(.040, .015, u)
        for k in range(7):
            a = 2 * math.pi * (k + (r % 2) * .5) / 7; out = V(math.cos(a), math.sin(a), 0)
            feather(body, c + out * w * .9, V(0, -.08, -1) + out * .12, out, .052 * (1 + j(.15)), .032, .1, kind=RUST, tip=.5)
    tube(legs, [(mix(knee, foot, i / 3), X * (.0085 - .0016 * math.sin(i)), V(0, 1, 0) * (.0095 - .0016 * math.sin(i)), 2) for i in range(4)], 3, 3, 8)
    for spread, ln in ((-.5, .046), (0, .058), (.5, .046), (math.pi, .042)):
        d = V(math.sin(spread) if spread != math.pi else 0, -math.cos(spread), 0)
        tube(legs, [(foot + d * ln * u + V(0, 0, h - .012), np.cross(d, V(0, 0, 1)) * (.0080 - .002 * u), V(0, 0, 1) * (.0075 - .002 * u), 2) for u, h in ((0, .010), (.35, .012), (.7, .009), (1, .006))], 3, 3, 7)
        end = foot + d * ln + V(0, 0, -.005)
        tube(legs, [(end + d * .020 * math.sin(u * 1.3) + V(0, 0, .002 - .012 * (1 - math.cos(u * 1.5))), np.cross(d, V(0, 0, 1)) * mix(.0054, .0006, u), V(0, 0, 1) * mix(.0060, .0006, u), 2) for u in (0, .35, .7, 1)], 2, 2, 6)

# the long tail, in steps: the middle pair longest, each pair outside it shorter. A second layer below it, for whoever stands under it
root, down = V(0, .165, .178), unit(V(0, .80, -.48)); over = unit(np.cross(X, down)); over = over if over[2] > 0 else -over
for under in (0, 1):
    for i in (0, 10, 1, 9, 2, 8, 3, 7, 4, 6, 5):       # from the outside in, so that the middle lies on top
        u = (i - 5) / 5; h = .010 * (1 - abs(u)); ln = .27 + .17 * abs(u) ** 1.3; up = over * (-1 if under else 1)
        feather(tail, root + X * u * .030 + over * (h - .006 * under), down + X * u * .36, up, ln * (1 + j(.01)), .060, -.03 if under else .03, 1, TAIL, tip=.86, n=9, thick=.05)
for i in range(7):                                     # its root, black again
    u = (i - 3) / 3; feather(tail, root - down * .03 + X * u * .030 + over * (.022 - .010 * abs(u)), down + X * u * .25, over, .105, .046, .12, 0, RUST)
    feather(tail, root - down * .02 + X * u * .028 - over * .016, down + X * u * .2, -over, .11, .046, .05, 0, RUST)

# folded wings: every feather points to where the tips lie, at the root of the tail
for s in (-1, 1):
    tipat = V(s * .026, .400, .110)
    on = lambda t, a, off: (lambda q: (q[0] + q[1] * off, q[1]))(skin(t, a if s > 0 else math.pi - a))
    sets = [(.50, .30, 1.12, -.30, 8, ('w', .78, 1.0), .038, 1, .012, DARK),    # primaries
            (.60, .38, 1.05, -.30, 9, ('w', .62, .76), .044, 1, .022, DARK),    # secondaries
            (.69, .48, 1.10, -.34, 8, ('m', .115, .10), .046, 1, .031, RUST),   # great coverts
            (.76, .58, 1.05, -.36, 7, ('m', .080, .072), .046, 0, .036, RUST),
            (.83, .67, 1.02, -.30, 7, ('m', .060, .056), .045, 0, .037, RUST)]
    for row, (t0, t1, a0, a1, n, ln, wd, tile, off, kind) in enumerate(sets):
        for i in range(n):
            u = (i + .3 * (row % 2)) / (n - 1); a = mix(a0, a1, u); t = mix(t0, t1, .5 + .5 * math.sin((u - .5) * math.pi)) if row > 1 else mix(t0, t1, u)
            p, out = on(t, a, off - .0025 * i * (row < 2)); way = tipat + V(s * .020 * (1 - u), 0, .030 * (.5 - u)) - p
            length = np.linalg.norm(way) * mix(ln[1], ln[2], 1 - abs(u - .35)) if ln[0] == 'w' else mix(ln[1], ln[2], u)
            feather(folded, p, unit(way) + out * ((.05 if row < 2 else .09) + j(.02)), out, length * (1 + j(.04)), wd * (1 + j(.06)), .10 if row < 2 else .2, tile, kind, tip=.78 if row < 2 else .66, n=7 if row < 2 else 5, thick=.07 if row < 2 else .1)

# open wings, for flying: an arm and a hand on each side. Each feather is there twice, with its face up and with its face down
F = unit(V(0, -.84, .54)); U = unit(np.cross(X, F)); U = U if U[2] > 0 else -U
wings = {}
for s, side in ((1, 'R'), (-1, 'L')):
    o = spine(.70)[0] + X * s * .070 + U * .045; at = lambda u, f, h=0.: o + X * s * u + F * f + U * h
    way = lambda a: X * s * math.sin(a) - F * math.cos(a)   # 0 straight back, 90 degrees straight out
    arm, hand = Piece(at(0, 0)), Piece(at(.400, .075))
    def plume(piece, p, d, length, width, tile, kind, h, **kw):
        for up in (U, -U): feather(piece, p + up * h, d, up, length, width, .04, tile, kind, **{**dict(tip=.80, n=6, thick=.05), **kw})
    for i in range(15):                                # secondaries, dark
        u = i / 14; plume(arm, at(mix(-.02, .385, u), mix(-.01, .055, u)), way(mix(-.10, .06, u)), mix(.215, .225, u), .054, 1, DARK, .002 + .0005 * i)
    for i in range(10):                                # primaries: the inner ones pale, the window in its wing; the outer ones long dark fingers
        u = i / 9; p = at(mix(.400, .575, u), mix(.055, .070, u)); d = way(mix(.10, 1.22, u ** 1.1)); ln = .235 + .185 * math.sin(math.pi * min(1, .10 + u * .72))
        plume(hand, p, d, ln, .050 if u < .5 else .043, 1, DARK, .002 + .0006 * i, tip=.72, n=7)
        plume(hand, p + d * ln * .10, d, ln * mix(.66, .50, u), .048, 1, PALE, .0086 + .0006 * i, tip=.70)
    for row, (ln, h, kind, back) in enumerate(((.125, .010, DARK, .030), (.088, .015, RUST, .036), (.060, .019, RUST, .046), (.040, .022, RUST, .056))):   # coverts
        for i in range(14):
            u = (i + .5 * (row % 2)) / 13.5; plume(arm, at(mix(-.03, .395, u), mix(0, .075, u) + back - .035), way(mix(-.1, .1, u)), ln * (1 + j(.06)), .046, 1 if row == 0 else 0, kind if row == 0 or rnd.random() < .78 else DARK, h, tip=.66, n=4, thick=.09)
        for i in range(8):
            u = i / 7; plume(hand, at(mix(.395, .575, u), mix(.075, .060, u) + back - .035), way(mix(.1, 1.15, u)), ln * mix(.95, .6, u) * (1 + j(.06)), .040, 0, RUST if row > 1 else DARK, h, tip=.66, n=4, thick=.09)
    for piece, a, b, w in ((arm, (-.03, .020), (.400, .075), .020), (hand, (.395, .075), (.590, .062), .015)):   # the bone along the front edge
        tube(piece, [(at(mix(a[0], b[0], i / 4), mix(a[1], b[1], i / 4)), F * w * mix(1, .7, i / 4), U * w * .85 * mix(1, .6, i / 4), 2) for i in range(5)], 0, RUST, 10)
    wings[f'wing{side}'], wings[f'hand{side}'] = arm, hand

# head
hc = V(0, -.126, .480); hr = V(.061, .080, .062); look = unit(V(0, -1, -.08)); crown = V(0, look[2], -look[1]); crown = crown if crown[2] > 0 else -crown
def on_head(f, a):
    q = (math.cos(a) * math.sin(f), math.cos(f), math.sin(a) * math.sin(f))
    return hc + X * q[0] * hr[0] + look * q[1] * hr[1] + crown * q[2] * hr[2], unit(X * q[0] / hr[0] + look * q[1] / hr[1] + crown * q[2] / hr[2])
tube(head, [(hc + look * hr[1] * .97 * math.cos(math.pi * (1 - i / 10)), X * hr[0] * .97 * max(.02, math.sin(math.pi * (1 - i / 10))), crown * hr[2] * .97 * max(.02, math.sin(math.pi * (1 - i / 10))), 2) for i in range(11)], 0, PALE, 18)
eyes = [on_head(.95, .26 if s > 0 else math.pi - .26) for s in (-1, 1)]
for r in range(8):
    f = mix(.42, 2.35, r / 7); n = max(6, int(round(15 * math.sin(f) + 1)))
    for k in range(n):
        a = 2 * math.pi * (k + (r % 2) * .5) / n; p, out = on_head(f, a)
        if min(np.linalg.norm(p - e[0]) for e in eyes) < .0225: continue
        size = mix(.030, .040, r / 7)
        feather(head, p - out * .004, unit(-look - out * np.dot(-look, out)) + out * (.09 + j(.03)) - V(0, 0, .12), out, size * 1.3 * (1 + j(.1)), size * .74, .3, kind=PALE if rnd.random() < .93 else DARK, tip=.52, n=4)
for s, (p, out) in zip((-1, 1), eyes):                 # a heavy brow, as hawks have
    for i in range(4):
        q, o = on_head(.60 + .2 * i, .66 if s > 0 else math.pi - .66); feather(head, q + o * .002, -look + o * .24 + V(0, 0, -.06), o + V(0, 0, .6), .046, .024, .25, kind=PALE, tip=.5, n=4)
base = hc + look * hr[1] * .80 - crown * .004; L, H, W = .070, .0235, .0165   # a short hooked bill
for upper in (1, 0):
    rings = []
    for i in range(9):
        u = i / 8; hook = .036 * max(0, u - .35) ** 1.6 * 2.2; shrink = (1 - u ** 2.0) * .97 + .03
        c, h = (base + look * L * u + crown * (H * .36 * shrink + .003 * math.sin(min(1, u * 1.25) * math.pi) - hook), H * .62 * shrink) if upper else (base + look * L * .9 * u - crown * (H * .40 * shrink + hook * .55 + .001), H * .36 * shrink)
        rings.append((c, X * W * shrink, crown * h, 2.0 if u < .1 else 1.55))
    tube(head, rings, 2, 2, 10)
tube(head, [(base + look * .030 * i / 4 + crown * .0035, X * W * (1.12 - .05 * i / 4), crown * H * .66 * (1.10 - .06 * i / 4), 1.6) for i in range(5)], 3, 3, 10)   # the yellow root of it
lids = Piece(eyes[0][0] * V(0, 1, 1))
for s, (p, out) in zip((-1, 1), eyes):
    d = unit(out + look * .22 - crown * .08); c = p - out * .0085
    ball(lids, c, .0168, 5, d); ball(lids, c, .0174, 4, d, part=.40); ball(lids, c, .0179, 5, d, part=.20)
    ball(lids, c + d * .0150 + crown * .0068 + look * .0045, .0034, 6, d, 8, 4)
for q in (head, lids): q.p = [head.pivot + (p - head.pivot) * 1.17 for p in q.p]

for o in list(bpy.data.objects): bpy.data.objects.remove(o)
still = {'body': body, 'head': head, 'eyes': lids, 'tail': tail, 'legs': legs}
parts = finish(still, SIZE)                            # what hides what from the light: once without wings,
rest = finish({**still, 'folded': folded}, SIZE)       # once sitting,
parts['folded'] = rest.pop('folded'); parts.update(finish(wings, SIZE))
for n, low in (('tail', .6), ('handR', .6), ('handL', .6), ('wingR', .45), ('wingL', .45)): parts[n]['dark'] = low + (1 - low) * parts[n]['dark']   # feathers lie close there, but they are open to the sky
for q in rest.values(): bpy.data.objects.remove(q['ob'])
size = write({'kite': parts}, os.path.join(OUT, 'kite.glb'), {'eyes': 'head', 'handR': 'wingR', 'handL': 'wingL'})
mat = bpy.data.materials.new('kite')
for q in parts.values(): q['ob'].data.materials.append(mat)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'kite.blend'), compress=True)
print('KITE', sum(len(q['tri']) for q in parts.values()), 'glb', size)
