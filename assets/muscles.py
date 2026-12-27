"""Draws the skier's muscles on the bare body, for the muscle chart.

Every muscle is one or more bands that follow its real course over the body, from where it
starts to where it pulls. Each point of the skin belongs to the band that covers it best.
Two maps are made: the muscles just under the skin, and the deep ones below them.
Run: python assets/muscles.py <body.npz> <web/public/data>
"""
import base64, json, sys
import numpy as np, trimesh
from PIL import Image
from scipy.ndimage import distance_transform_edt

SIZE = 1024
src, out = sys.argv[1], sys.argv[2]
d = np.load(src); R, V, F, FT, UV, W = d['rest'], d['V'], d['F'], d['FT'], d['UV'], d['W']
P, B, BN = d['P'], d['B'], list(d['bones'])
tri = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]); tuv = np.concatenate([FT[:, [0, 1, 2]], FT[:, [0, 2, 3]]])
ok = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2]); tri, tuv = tri[ok], tuv[ok]
skin = trimesh.Trimesh(R, tri, process=False); N = np.array(skin.vertex_normals)
J = {k[2:]: d[k] for k in d.files if k.startswith('j_')}

# ---- Where things are ------------------------------------------------------
# Points are given on the skier's right side: along a limb (0 at the upper joint, 1 at the
# lower) and round it in degrees (0 front, 90 outside, 180 back, -90 inside), or on the
# trunk by distance from the middle and height, seen from the front or the back.
LIMB = dict(thigh=('r-upper-leg', 'r-knee'), shin=('r-knee', 'r-ankle'), arm=('r-shoulder', 'r-elbow'), fore=('r-elbow', 'r-hand'))
FWD = dict(thigh=[0, 1, 0], shin=[0, 1, 0], arm=[.25, .97, 0], fore=[.55, .1, .83])
def at(where, a, b):
    if where in LIMB:
        A, C = (J[k] for k in LIMB[where]); axis = C - A; o = A + axis * a; ax = axis / np.linalg.norm(axis)
        f = np.array(FWD[where], float); f -= ax * (f @ ax); f /= np.linalg.norm(f); side = np.cross(f, -ax); t = np.radians(b)
        v = f * np.cos(t) + side * np.sin(t)
        # The nearest skin going out from the bone, so that a ray never lands on another limb.
        p, _, k = skin.ray.intersects_location([o], [v], multiple_hits=True); s = (p - o) @ v; i = np.argmin(np.where(s > .004, s, 9))
        return p[i], N[tri[k[i]]].mean(0)
    if where == 'foot': return skin.vertices[(i := np.argmin(np.linalg.norm(R - np.array([.20 + a, b, -.80]), axis=1)))], N[i]
    if where == 'sole': return skin.vertices[(i := np.argmin(np.linalg.norm(R - np.array([.20 + a, b, -.84]), axis=1)))], N[i]
    y = 1. if where == 'front' else -1.
    while True:                          # a point drawn just past the body's outline slides in to it
        p, _, k = skin.ray.intersects_location([[a, y, b]], [[0, -y, 0]], multiple_hits=True)
        if len(p): break
        a -= .003
    i = np.argmax(p[:, 1] * y)
    return p[i], N[tri[k[i]]].mean(0)

# name: bands; a band is (where, along or across, round or up, half width in metres), ...
SURFACE = {
  'shinFront': [[('shin', .06, 32, .012), ('shin', .22, 26, .021), ('shin', .45, 22, .019), ('shin', .68, 12, .010), ('shin', .92, -14, .006)]],
  'toeLift': [[('shin', .10, 56, .009), ('shin', .35, 52, .013), ('shin', .62, 44, .012), ('shin', .93, 14, .008), ('foot', 0, .13, .010)]],
  'peroneals': [[('shin', .08, 84, .010), ('shin', .30, 84, .015), ('shin', .60, 92, .013), ('shin', .92, 118, .007)]],
  'calfDeep': [[('shin', .30, 116, .013), ('shin', .55, 128, .020), ('shin', .72, 150, .018), ('shin', .86, 176, .008)], [('shin', .30, -72, .012), ('shin', .55, -92, .020), ('shin', .72, -130, .018), ('shin', .86, -178, .008)]],
  'calfOuter': [[('shin', .00, 150, .014), ('shin', .16, 146, .028), ('shin', .34, 146, .031), ('shin', .47, 156, .016)], [('shin', .00, -150, .014), ('shin', .16, -138, .029), ('shin', .36, -134, .034), ('shin', .52, -150, .018)]],
  'rectusFemoris': [[('front', .098, .115, .012), ('thigh', .22, 10, .026), ('thigh', .45, 4, .036), ('thigh', .66, 0, .030), ('thigh', .86, 0, .013)]],
  'quadOuter': [[('thigh', .10, 72, .022), ('thigh', .30, 58, .040), ('thigh', .55, 48, .040), ('thigh', .76, 42, .030), ('thigh', .92, 34, .014)]],
  'quadInner': [[('thigh', .38, -38, .014), ('thigh', .58, -42, .028), ('thigh', .76, -46, .034), ('thigh', .90, -44, .026), ('thigh', .99, -34, .010)]],
  'hipSide': [[('front', .150, .195, .016), ('thigh', .02, 62, .020), ('thigh', .18, 70, .014), ('thigh', .32, 82, .007)], [('front', .140, .190, .008), ('thigh', .12, 4, .010), ('thigh', .32, -38, .011), ('thigh', .58, -74, .011), ('thigh', .84, -98, .010), ('shin', .03, -72, .008)]],
  'adductors': [[('front', .045, .045, .014), ('thigh', .22, -58, .030), ('thigh', .42, -66, .026), ('thigh', .62, -80, .010)], [('front', .030, .030, .012), ('thigh', .24, -96, .030), ('thigh', .48, -100, .020), ('thigh', .74, -102, .009)]],
  'hamOuter': [[('thigh', .22, 162, .016), ('thigh', .42, 156, .030), ('thigh', .66, 146, .028), ('thigh', .88, 128, .014), ('shin', .02, 104, .007)]],
  'hamInner': [[('thigh', .22, -168, .018), ('thigh', .44, -160, .032), ('thigh', .68, -148, .028), ('thigh', .90, -128, .015), ('shin', .04, -96, .008)]],
  'gluteMax': [[('back', .035, .180, .020), ('back', .085, .125, .040), ('back', .135, .070, .034), ('thigh', .20, 118, .016)], [('back', .030, .115, .026), ('back', .080, .060, .040), ('back', .128, .020, .030)], [('back', .040, .050, .022), ('back', .090, .020, .028)]],
  'gluteMed': [[('back', .085, .222, .018), ('back', .128, .195, .030), ('thigh', -.02, 100, .026), ('thigh', .08, 96, .012)]],
  'abs': [[('front', .034, .060, .018), ('front', .038, .150, .032), ('front', .042, .260, .037), ('front', .044, .360, .038), ('front', .048, .425, .030)]],
  'obliqueOuter': [[('front', .100, .195, .024), ('front', .118, .260, .036), ('front', .132, .330, .036), ('front', .140, .395, .024)], [('back', .125, .215, .020), ('back', .142, .275, .028), ('back', .150, .340, .018)]],
  'pecs': [[('front', .030, .590, .022), ('front', .085, .590, .030), ('front', .150, .572, .024), ('front', .190, .560, .012)], [('front', .026, .535, .028), ('front', .080, .525, .040), ('front', .140, .540, .030)], [('front', .030, .480, .020), ('front', .085, .472, .024), ('front', .135, .500, .020)]],
  'serratus': [[('front', .128, .395, .012), ('front', .152, .440, .020), ('front', .160, .490, .014)]],
  'deltFront': [[('front', .125, .640, .014), ('arm', .05, 8, .024), ('arm', .24, 22, .022), ('arm', .44, 62, .009)]],
  'deltSide': [[('front', .190, .655, .012), ('arm', .02, 80, .026), ('arm', .22, 78, .026), ('arm', .46, 78, .009)]],
  'deltBack': [[('back', .125, .610, .014), ('arm', .04, 160, .024), ('arm', .22, 138, .022), ('arm', .44, 98, .009)]],
  'biceps': [[('arm', .22, 8, .011), ('arm', .44, 2, .021), ('arm', .66, 0, .024), ('arm', .88, 0, .013), ('fore', .05, -10, .007)]],
  'triceps': [[('arm', .22, 170, .016), ('arm', .42, 152, .025), ('arm', .62, 160, .024), ('arm', .86, 176, .014)], [('arm', .30, -128, .014), ('arm', .52, -132, .022), ('arm', .74, -150, .016)]],
  'grip': [[('arm', .94, -82, .010), ('fore', .16, -60, .021), ('fore', .36, -52, .021), ('fore', .62, -44, .013), ('fore', .92, -36, .009)], [('fore', .14, -110, .018), ('fore', .40, -106, .018), ('fore', .70, -96, .011), ('fore', .94, -80, .008)]],
  'wristBack': [[('arm', .84, 74, .009), ('fore', .08, 52, .018), ('fore', .28, 62, .021), ('fore', .55, 92, .015), ('fore', .92, 122, .009)], [('fore', .10, 128, .012), ('fore', .34, 138, .017), ('fore', .66, 146, .012), ('fore', .92, 152, .008)]],
  'traps': [[('back', .018, .770, .014), ('back', .035, .715, .022), ('back', .080, .665, .024), ('back', .150, .640, .014)], [('front', .070, .672, .010), ('front', .110, .655, .012)]],
  'midBack': [[('back', .022, .630, .026), ('back', .070, .615, .028), ('back', .115, .612, .014)], [('back', .020, .560, .024), ('back', .058, .575, .026), ('back', .095, .592, .012)], [('back', .012, .420, .010), ('back', .024, .490, .020), ('back', .060, .555, .018)]],
  'rotatorCuff': [[('back', .100, .545, .020), ('back', .140, .565, .020), ('back', .178, .585, .010)], [('back', .118, .500, .018), ('back', .158, .535, .016)]],
  'lats': [[('back', .030, .330, .016), ('back', .075, .370, .032), ('back', .125, .440, .034), ('back', .165, .510, .018)], [('back', .050, .255, .012), ('back', .095, .300, .024), ('back', .140, .380, .028), ('back', .168, .470, .018)], [('back', .030, .440, .016), ('back', .075, .465, .028), ('back', .125, .490, .020)]],
  'backExtensors': [[('back', .026, .165, .016), ('back', .034, .230, .024), ('back', .038, .300, .022), ('back', .036, .360, .012)]],
  'neckFront': [[('front', .018, .640, .009), ('front', .040, .700, .013), ('front', .062, .765, .012)]],
  'neckBack': [[('back', .020, .820, .012), ('back', .030, .770, .018), ('back', .048, .725, .016)]],
  'footArch': [[('sole', -.010, -.02, .020), ('sole', -.015, .06, .026), ('sole', -.010, .14, .030)]],
}
DEEP = {
  'shinDeep': [[('shin', .10, 170, .018), ('shin', .35, -176, .026), ('shin', .65, -150, .018), ('shin', .93, -104, .008)]],
  'quadDeep': [[('thigh', .16, 24, .020), ('thigh', .40, 14, .040), ('thigh', .66, 8, .040), ('thigh', .90, 0, .018)]],
  'hipFlexors': [[('front', .020, .400, .014), ('front', .038, .310, .022), ('front', .066, .215, .028), ('front', .088, .125, .024), ('thigh', .16, -34, .012)], [('front', .118, .215, .026), ('front', .100, .150, .022), ('thigh', .12, -28, .010)]],
  'hipRotators': [[('back', .030, .140, .016), ('back', .085, .115, .020), ('back', .140, .092, .010)], [('back', .055, .070, .012), ('back', .095, .072, .016), ('back', .140, .070, .010)]],
  'pelvicFloor': [[('front', .000, .020, .020), ('front', .035, .022, .018)], [('back', .000, .020, .018), ('back', .036, .030, .016)]],
  'deepCore': [[('front', .020, .110, .030), ('front', .030, .200, .044), ('front', .030, .290, .044), ('front', .028, .350, .026)], [('back', .150, .200, .016), ('back', .152, .270, .026), ('back', .148, .330, .018)]],
  'obliqueInner': [[('front', .125, .195, .020), ('front', .110, .260, .038), ('front', .100, .330, .034), ('front', .096, .375, .020)]],
  'diaphragm': [[('front', .010, .440, .024), ('front', .060, .432, .026), ('front', .110, .400, .022), ('front', .145, .370, .014)], [('back', .030, .400, .020), ('back', .085, .392, .022), ('back', .135, .372, .016)]],
  'deepBack': [[('back', .014, .130, .014), ('back', .020, .230, .020), ('back', .018, .350, .016), ('back', .016, .480, .013), ('back', .016, .640, .012)]],
  'sideBack': [[('back', .080, .212, .016), ('back', .068, .275, .024), ('back', .055, .345, .016)]],
  'footArch': SURFACE['footArch'], 'serratus': [[('back', .085, .455, .016), ('back', .105, .510, .024), ('back', .100, .580, .018)]],
  'rotatorCuff': [[('back', .150, .620, .012), ('back', .120, .600, .020), ('back', .130, .545, .022)]],
  'neckFront': [[('front', .014, .640, .010), ('front', .014, .682, .010)]], 'neckBack': [[('back', .016, .690, .012), ('back', .018, .760, .015), ('back', .020, .815, .012)]],
}

# ---- Skin points for every pixel of the map ----------------------------------
uv = UV[tuv] * [SIZE, SIZE]; uv[..., 1] = SIZE - uv[..., 1]
pos, nor, has = np.zeros((SIZE, SIZE, 3), np.float32), np.zeros((SIZE, SIZE, 3), np.float32), np.zeros((SIZE, SIZE), bool)
for t, q in zip(tri, uv):
    x0, y0 = np.floor(q.min(0) - .5).astype(int).clip(0); x1, y1 = np.ceil(q.max(0) + .5).astype(int).clip(None, SIZE)
    gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
    a, b, c = q; D = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(D) < 1e-9: continue
    u = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / D; v = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / D; w = 1 - u - v
    m = (u > -.02) & (v > -.02) & (w > -.02)
    if not m.any(): continue
    k = np.stack([u[m], v[m], w[m]], 1); yy, xx = np.nonzero(m); pos[yy + y0, xx + x0] = k @ R[t]; nor[yy + y0, xx + x0] = k @ N[t]; has[yy + y0, xx + x0] = True
nor /= np.maximum(np.linalg.norm(nor, axis=2, keepdims=True), 1e-9)
S, n = pos[has], nor[has]; right = S[:, 0] >= 0; S = S * np.where(right[:, None], 1, [-1, 1, 1]); n = n * np.where(right[:, None], 1, [-1, 1, 1])

def noise(q, k):
    r = np.random.default_rng(k); g = r.random((40, 40, 40)); f = np.floor(q).astype(int); t = q - f; t = t * t * (3 - 2 * t); o = 0
    for i in range(8):
        b = np.array([i & 1, i >> 1 & 1, i >> 2]); c = (f + b) % 40; o = o + g[c[:, 0], c[:, 1], c[:, 2]] * np.prod(np.where(b, t, 1 - t), 1)
    return o
def paint(which, full):
    best, second, who, across = np.full(len(S), 9.), np.full(len(S), 9.), np.full(len(S), -1), np.zeros(len(S))
    for name, bands in which.items():
        mine, cross = np.full(len(S), 9.), np.zeros(len(S))
        for band in bands:
            pts = [at(*q[:3]) for q in band]; p = np.array([q[0] for q in pts]); m = np.array([q[1] for q in pts]); w = np.array([q[3] for q in band]) * full
            # A smooth course through the points.
            k = np.linspace(0, len(p) - 1, 12 * (len(p) - 1) + 1); i = np.minimum(k.astype(int), len(p) - 2); t = (k - i)[:, None]
            g = lambda j: p[np.clip(j, 0, len(p) - 1)]
            c = g(i) + .5 * t * (g(i + 1) - g(i - 1) + t * (2 * g(i - 1) - 5 * g(i) + 4 * g(i + 1) - g(i + 2) + t * (3 * (g(i) - g(i + 1)) + g(i + 2) - g(i - 1))))
            cw = np.interp(k, np.arange(len(w)), w); cm = m[i] * (1 - t) + m[i + 1] * t; tan = np.gradient(c, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True)
            near = np.nonzero(np.linalg.norm(S - p.mean(0), axis=1) < np.linalg.norm(p - p.mean(0), axis=1).max() + .08)[0]
            for s0 in range(0, len(near), 20000):
                b = near[s0:s0 + 20000]; r = S[b][:, None] - c[None]; off = (r * n[b][:, None]).sum(2)
                D = np.sqrt(np.maximum((r ** 2).sum(2) - .75 * off ** 2, 0)) / cw + 4 * np.maximum(0, .15 - n[b] @ cm.T)
                j = D.argmin(1); v = D[np.arange(len(b)), j]; sd = (np.cross(tan[j], n[b]) * r[np.arange(len(b)), j]).sum(1)
                q = v < mine[b]; mine[b[q]] = v[q]; cross[b[q]] = sd[q]
        q = mine < best; second = np.where(q, best, np.minimum(second, mine)); across = np.where(q, cross, across); who = np.where(q, IDS.index(name), who); best = np.where(q, mine, best)
    edge = 1.14 + .10 * (noise(S * 60, 5) - .5); on = best < edge
    seam = np.minimum((second - best) / .22, (edge - best) / .16).clip(0, 1); bulge = np.sqrt(np.maximum(0, 1 - (best / 1.2) ** 2))
    fibre = .5 + .5 * np.cos(across / .0021 + 5 * noise(S * 45, 9)); fibre = .65 * fibre + .35 * noise(S * 260, 11)
    return np.where(on, who, -1), np.where(on, seam * (.55 + .45 * bulge), .0), fibre
IDS = ['footArch', 'shinFront', 'toeLift', 'calfOuter', 'calfDeep', 'peroneals', 'shinDeep', 'rectusFemoris', 'quadOuter', 'quadInner', 'quadDeep', 'hamOuter', 'hamInner', 'adductors', 'hipSide',
       'gluteMax', 'gluteMed', 'hipFlexors', 'hipRotators', 'pelvicFloor', 'abs', 'obliqueOuter', 'obliqueInner', 'deepCore', 'diaphragm', 'backExtensors', 'deepBack', 'sideBack',
       'lats', 'pecs', 'serratus', 'midBack', 'traps', 'deltFront', 'deltSide', 'deltBack', 'rotatorCuff', 'biceps', 'triceps', 'grip', 'wristBack', 'neckFront', 'neckBack']   # same order as the engine
top, deep = paint(SURFACE, 1.32), paint(DEEP, 1.12)
# The six-pack's bands and the pale line down the middle.
isabs = top[0] == IDS.index('abs'); z = S[:, 2]; cut = np.min([np.abs(z - q + .10 * np.abs(S[:, 0] - .035)) for q in (.215, .285, .352)], 0); top[1][isabs] *= np.clip(np.minimum(cut[isabs] / .006, (S[isabs, 0] - .001) / .005), .12, 1)
ids = np.full((SIZE, SIZE, 3), 255, np.uint8); det = np.zeros((SIZE, SIZE, 3), np.uint8)
for ch, (who, shade, fib) in enumerate((top, deep)):
    ids[..., ch][has] = np.where(who >= 0, who * 2 + right, 255)
det[..., 0][has] = top[1] * 255; det[..., 1][has] = deep[1] * 255; det[..., 2][has] = np.where(deep[0] >= 0, deep[2], top[2]) * 0 + top[2] * 255
gap = distance_transform_edt(~has, return_distances=False, return_indices=True); ids, det = ids[gap[0], gap[1]], det[gap[0], gap[1]]
Image.fromarray(ids).save(f'{out}/muscle_id.png', optimize=False); Image.fromarray(det).save(f'{out}/muscle.webp', quality=82)

# ---- The bare body, split where the map is cut -----------------------------------
key = tri.reshape(-1).astype(np.int64) * len(UV) + tuv.reshape(-1); u, inv = np.unique(key, return_inverse=True); vi, ti = u // len(UV), u % len(UV)
BV = np.array(trimesh.Trimesh(V, tri, process=False).vertex_normals)
idx = np.argsort(-W[vi], 1)[:, :4]; ww = np.take_along_axis(W[vi], idx, 1); ww /= ww.sum(1, keepdims=True); ww = np.round(ww * 255).astype(int); ww[:, 0] += 255 - ww.sum(1)
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
json.dump(dict(height=float(d['H']), scale=1.2, count=len(vi), position=b64(np.round(np.c_[V[vi] - [0, 0, .8], np.zeros(len(vi))] / 1.2 * 32767).astype('<i2')), normal=b64(np.c_[np.round(BV[vi] * 127), np.zeros(len(vi))].astype(np.int8)),
               joints=b64(idx.astype(np.uint8)), weights=b64(ww.astype(np.uint8)), uv=b64(np.round(UV[ti] * 65535).astype('<u2')), index=b64(inv.astype('<u2' if len(vi) < 65536 else '<u4')),
               bones=[dict(name=b, p=P[i].round(5).tolist(), x=B[i][:, 0].round(6).tolist(), y=B[i][:, 1].round(6).tolist(), z=B[i][:, 2].round(6).tolist()) for i, b in enumerate(BN)]), open(f'{out}/body.json', 'w'), separators=(',', ':'))
print('muscles', len(set(top[0]) - {-1}), 'on top,', len(set(deep[0]) - {-1}), 'deep; verts', len(vi), 'tris', len(tri), 'covered %.2f' % (top[0] >= 0).mean())
