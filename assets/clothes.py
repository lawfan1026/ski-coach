"""Grows a ski jacket and pants from the posed body, lets the cloth settle into folds,
and models the helmet, goggles, gloves and boots as solid shapes.
Run: python assets/clothes.py <body.npz> <output .npz> <part>   part = jacket | pants | gear
"""
import sys
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from skimage.measure import marching_cubes

d = np.load(sys.argv[1]); out = sys.argv[2]; part = sys.argv[3]
V, F, W, P, B = d['V'], d['F'], d['W'], d['P'], d['B']
BN = list(d['bones']); I = {b: i for i, b in enumerate(BN)}
rng = np.random.default_rng(4)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def local(b, X): return (X - P[I[b]]) @ B[I[b]]        # into a bone's own axes

def hem(X): return (X - P[I['Pelvis']]) @ np.array([0, .06, .998]) + .150    # height above the jacket's edge
def grid(lo, hi, h):
    ax = [np.arange(a, b + h, h) for a, b in zip(lo, hi)]
    return ax, np.stack(np.meshgrid(*ax, indexing='ij'), -1)
def surface(f, ax, h):
    v, t, _, _ = marching_cubes(f, 0.0); return v * h + np.array([a[0] for a in ax]), t

# Signed distance to the skin, from a dense set of points on it.
def skin():
    T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]); T = T[(T[:, 0] != T[:, 2]) & (T[:, 1] != T[:, 2])]
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    n = np.cross(b - a, c - a); area = np.linalg.norm(n, axis=1); ok = area > 1e-12; T, a, b, c, n, area = T[ok], a[ok], b[ok], c[ok], n[ok], area[ok]
    k = rng.choice(len(T), 260000, p=area / area.sum()); r = rng.random((len(k), 2)); r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
    q = a[k] + r[:, :1] * (b[k] - a[k]) + r[:, 1:] * (c[k] - a[k])
    vn = np.zeros_like(V); [np.add.at(vn, T[:, i], n) for i in range(3)]; vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)
    w0 = 1 - r.sum(1); qn = vn[T[k, 0]] * w0[:, None] + vn[T[k, 1]] * r[:, :1] + vn[T[k, 2]] * r[:, 1:]
    w = W[T[k, 0]] * w0[:, None] + W[T[k, 1]] * r[:, :1] + W[T[k, 2]] * r[:, 1:]
    return q, qn, w
def distance(q, qn, X, k=4):
    dist, i = cKDTree(q).query(X.reshape(-1, 3), k=k, workers=-1)
    v = X.reshape(-1, 1, 3) - q[i]; s = np.sign((v * qn[i]).sum(-1).mean(1))
    return (dist[:, 0] * s).reshape(X.shape[:-1]), i[:, 0].reshape(X.shape[:-1])
def capsule(X, a, b, ra, rb):
    ab = b - a; t = np.clip(((X - a) @ ab) / (ab @ ab), 0, 1); return np.linalg.norm(X - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
def sunion(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)

def garment(name):
    q, qn, w = skin(); h = .009
    arms = [I[b] for b in BN if 'arm' in b.lower()]; hands = [I['HandL'], I['HandR']]; legs = [I[b] for b in BN if b[:4] in ('Thig', 'Shin')]
    if name == 'jacket':
        keep = (w[:, [I['Pelvis'], I['Spine'], I['Chest']] + arms].sum(1) + w[:, [I['ThighL'], I['ThighR']]].sum(1) > .5)
        X0, X1 = [-.55, -.42, .60], [.55, .60, 1.56]
    else:
        keep = (w[:, [I['Pelvis'], I['Spine']] + legs].sum(1) > .5) | (w[:, [I['BootL'], I['BootR']]].sum(1) > .5)
        X0, X1 = [-.36, -.42, -.02], [.36, .30, 1.10]
    ax, X = grid(X0, X1, h)
    f, near = distance(q[keep], qn[keep], X); wn = w[keep][near]
    if name == 'jacket':
        trunk = local('Pelvis', X)[..., 2]
        off = .024 + .012 * wn[..., arms].sum(-1) + .030 * smooth(.14, .00, trunk)
        # Mid layers fill the hollow of the back and the waist.
        body = f - off
        z = B[I['Spine']][:, 2]; body = sunion(body, capsule(X, P[I['Pelvis']] + [0, .015, -.06], P[I['Chest']] + [0, .03, .06], .150, .158), .06)
        for s, n in ((-1, 'L'), (1, 'R')):
            wr = P[I['Forearm' + n]] - B[I['Forearm' + n]][:, 2] * (d['wrist'] - .005)
            body = sunion(body, capsule(X, P[I['Forearm' + n]], wr, .062, .054), .03)
        # Collar up to the chin, and a folded hood behind it.
        c = P[I['Head']]; u = B[I['Head']]
        body = sunion(body, capsule(X, c - u[:, 2] * .05 + u[:, 1] * .012, c + u[:, 2] * .065 + u[:, 1] * .030, .098, .083), .04)
        hood = np.min([capsule(X, c + u @ np.array([-.085, -.045, .000]), c + u @ np.array([0, -.105, -.035]), .038, .050),
                       capsule(X, c + u @ np.array([.085, -.045, .000]), c + u @ np.array([0, -.105, -.035]), .038, .050)], 0)
        body = sunion(body, hood, .035)
        body = gaussian_filter(body, 1.6)
        for n in 'LR':                                    # open at the wrists
            q2 = local('Forearm' + n, X)[..., 2]; body = np.maximum(body, np.where(wn[..., [I['Forearm' + n], I['Hand' + n]]].sum(-1) > .3, -(q2 + d['wrist'] + .008), -9))
        body = np.maximum(body, -hem(X))
        body = np.maximum(body, local('Head', X)[..., 2] - .075)
    else:
        shin = np.maximum(wn[..., I['ShinL']], wn[..., I['ShinR']])
        off = .020 + .012 * shin
        body = f - off
        for n in 'LR':
            k, a = P[I['Shin' + n]], P[I['Boot' + n]]; u = (a - k) / np.linalg.norm(a - k)
            body = sunion(body, capsule(X, P[I['Thigh' + n]] + [0, 0, -.06], k, .104, .080), .03)
            body = sunion(body, capsule(X, k, k + u * .24, .078, .088), .03)
            body = sunion(body, capsule(X, k + u * .24, k + u * .47, .088, .112) , .03)      # wide over the boot
        body = gaussian_filter(body, 1.4)
        for n in 'LR':
            zz = local('Shin' + n, X)[..., 2]; side = (X[..., 0] * (1 if n == 'R' else -1)) > 0
            body = np.maximum(body, np.where(side & (X[..., 2] < .4), -(zz + .435), -9))
        body = np.maximum(body, local('Pelvis', X)[..., 2] - .10)
    v, t = surface(body, ax, h)
    return v, t

def biggest(v, t):
    import trimesh
    m = trimesh.Trimesh(v, t, process=True); parts = m.split(only_watertight=False); m = max(parts, key=lambda p: len(p.faces)); return np.array(m.vertices), np.array(m.faces)

def gear():
    """Helmet, goggles, neck tube, gloves and boots, each in its bone's own axes."""
    parts = {}
    def solid(name, bone, fn, lo, hi, h, faces, blur=.8):
        import trimesh
        ax, X = grid(lo, hi, h); f = gaussian_filter(np.clip(fn(X), -.03, .03), blur); f[[0, -1]] = .03; f[:, [0, -1]] = .03; f[:, :, [0, -1]] = .03
        v, t = surface(f, ax, h); m = trimesh.Trimesh(v, t, process=True)
        if len(m.faces) > faces: m = m.simplify_quadric_decimation(face_count=faces)
        m.fix_normals(); parts[name] = (bone, np.array(m.vertices), np.array(m.faces)); print(name, len(m.vertices), flush=True)
    ell = lambda X, c, r: (lambda k: (k - 1) * np.min(r) * 1.0)(np.linalg.norm((X - c) / r, axis=-1))
    def box(X, c, r, rd): q = np.abs(X - c) - (np.asarray(r) - rd); return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - rd
    # Head: find the skull in the head's own axes.
    hv = local('Head', V[W[:, I['Head']] > .9]); top = hv[:, 2].max(); mid = hv[hv[:, 2] > top - .16]
    cx = np.array([0, (mid[:, 1].min() + mid[:, 1].max()) / 2 - .004, top - .098]); rx = np.array([.092, .114, .112])
    print('head', top.round(3), cx.round(3), hv.min(0).round(3), hv.max(0).round(3))
    eye = cx + [0, .092, -.022]
    def shell(X):
        o = ell(X, cx + [0, -.004, .006], rx + .024); Y, Z = X[..., 1] - cx[1], X[..., 2] - cx[2]
        ear = ell(X, cx + [0, -.018, -.055], np.array([.112, .072, .078])); o = sunion(o, ear, .03)
        o = sunion(o, ell(X, cx + [0, -.105, -.045], np.array([.070, .036, .040])), .03)      # fit dial
        brim = ell(X, cx + [0, .088, .052], np.array([.086, .036, .013])); o = sunion(o, brim, .020)
        # Face opening, and a level edge round the back of the neck.
        face = np.maximum(-(Y - .030 + .20 * (Z + .02)), Z - .045); o = np.maximum(o, -face)
        o = np.maximum(o, -(Z + .115 + .25 * np.minimum(0, Y + .02)))
        for sx in (-1, 1):                                                                    # vents
            for a, b in (((.034, .070, .121), (.040, .010, .137)), ((.040, -.030, .137), (.040, -.075, .118)), ((.078, .035, .096), (.082, -.020, .104))):
                o = np.maximum(o, -capsule(X, cx + np.array(a) * [sx, 1, 1], cx + np.array(b) * [sx, 1, 1], .0065, .0065))
        inner = ell(X, cx, rx + .008); return np.maximum(o, -inner)
    solid('helmet', 'Head', shell, cx - .16, cx + .17, .0033, 9000)
    lens_c, lens_r = cx + [0, -.010, -.020], np.array([.112, .134, .120])
    def rim(X, grow):                                      # rounded rectangle seen from the front, with room for the nose
        x, z = X[..., 0], X[..., 2] - eye[2] - .002
        nose = .020 * np.exp(-(x / .020) ** 2) * (z < 0)
        q = np.stack([np.abs(x) - (.083 + grow - .030), np.abs(z - nose * .5) + nose * .5 - (.044 + grow - .030)], -1)
        return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - .030
    front = lambda X: -(X[..., 1] - cx[1] - .010)
    solid('lens', 'Head', lambda X: np.maximum.reduce([np.abs(ell(X, lens_c, lens_r)) - .0016, rim(X, 0), front(X)]), cx - .15, cx + .16, .0030, 2600, .5)
    solid('frame', 'Head', lambda X: np.maximum.reduce([ell(X, lens_c, lens_r + .003), -ell(X, lens_c, lens_r - .030), rim(X, .008), -rim(X, -.004), front(X)]), cx - .15, cx + .16, .0030, 4200, .5)
    def strap(X):
        Z = X[..., 2] - eye[2] - .10 * (cx[1] - X[..., 1]) * .3; o = ell(X, cx + [0, -.004, .006], rx + .0275); s_ = np.abs(o) - .0022
        ear = ell(X, cx + [0, -.018, -.055], np.array([.1155, .0755, .0815])); s_ = np.abs(sunion(o, ear, .03)) - .0022
        return np.maximum.reduce([s_, np.abs(Z) - .019, (X[..., 1] - cx[1] - .055)])
    solid('strap', 'Head', strap, cx - .17, cx + .17, .0030, 3200, .4)
    q, qn, w = skin(); k = w[:, I['Head']] > .4; ql, nl = local('Head', q[k]), qn[k] @ B[I['Head']]
    def tube(X):
        f, _ = distance(ql, nl, X); f = gaussian_filter(f - .011, 2.5)
        fold = .0022 * np.sin(X[..., 2] * 260 + 2.2 * np.sin(X[..., 0] * 30) + X[..., 1] * 26)
        return np.maximum.reduce([f - fold, X[..., 2] - eye[2] + .012 + .3 * np.maximum(0, cx[1] + .05 - X[..., 1]), -(X[..., 2] + .030), np.where(X[..., 2] < .06, np.hypot(X[..., 0], X[..., 1] - .025) - .082, -9)])
    solid('gaiter', 'Head', tube, [-.12, -.13, -.05], [.12, .16, eye[2] + .02], .0036, 5000)
    # Glove for the right hand. The pole runs along Y through the origin; the forearm arrives from +Z.
    def glove(X):
        P_ = np.array
        o = capsule(X, P_([.030, .030, .012]), P_([.030, -.034, .008]), .021, .020)
        o = sunion(o, capsule(X, P_([.026, .002, .020]), P_([.004, .000, .072]), .030, .031), .022)                     # palm to wrist
        for i, (y, rr, ln) in enumerate(((.036, .0125, 1), (.013, .0130, 1.04), (-.010, .0125, 1), (-.032, .0112, .92))):
            a, b, c, e = P_([.034, y, -.012]), P_([.024, y * .98, -.040 * ln]), P_([-.012, y * .95, -.038 * ln]), P_([-.026, y * .93, -.010])
            g = np.minimum.reduce([capsule(X, a, b, rr * 1.18, rr * 1.12), capsule(X, b, c, rr * 1.12, rr), capsule(X, c, e, rr, rr * .92)]); o = sunion(o, g, .006 if i else .010)
        t1, t2, t3 = P_([.018, .026, .030]), P_([-.010, .048, .010]), P_([-.022, .050, -.022])
        o = sunion(o, np.minimum(capsule(X, t1, t2, .0165, .0145), capsule(X, t2, t3, .0145, .0125)), .010)
        cuff = capsule(X, P_([.002, 0, .066]), P_([0, 0, .128]), .034, .039); cuff = np.maximum(cuff, X[..., 2] - .135)
        cuff = np.maximum(cuff, -np.maximum(capsule(X, P_([.002, 0, .085]), P_([0, 0, .16]), .028, .036), -(X[..., 2] - .085)))
        o = sunion(o, cuff, .008); strapw = np.maximum(np.abs(capsule(X, P_([.004, 0, .060]), P_([.002, 0, .085]), .038, .039)) - .002, np.abs(X[..., 2] - .073) - .010)
        return np.minimum(o, strapw)
    solid('gloveR', 'HandR', glove, [-.075, -.075, -.075], [.075, .085, .145], .0030, 7000, .9)
    # Boot, right foot: toe along +Y, ankle at the origin, sole at -0.105.
    zs = -.105; tilt_ = np.array([0, np.sin(np.radians(15)), np.cos(np.radians(15))])
    def shell_(X):
        x, y, z = X[..., 0], X[..., 1], X[..., 2] - zs
        wide = np.interp(y, [-.09, -.05, .03, .11, .17, .215], [.024, .035, .037, .048, .044, .022]); topz = np.interp(y, [-.09, -.02, .05, .10, .16, .215], [.13, .135, .112, .088, .064, .046])
        q = np.stack([np.abs(x + .003 * (y > .1)) - (wide - .022), np.abs(z - topz / 2 - .008) - (topz / 2 - .022), np.abs(y - .0625) - (.150 - .022)], -1)
        o = np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - .022
        return o
    solid('shellR', 'BootR', shell_, [-.075, -.115, -.12], [.075, .235, .07], .0036, 5200)
    def cuff_(X):
        u = X @ tilt_; c = X - u[..., None] * tilt_; ov = np.sqrt((c[..., 0] / .92) ** 2 + ((c[..., 1] - .006 - .01 * (u > .1)) / 1.10) ** 2); rr = np.interp(u, [-.05, .02, .10, .20, .26], [.050, .054, .058, .067, .070])
        o = np.maximum.reduce([ov - rr, u - .235 + .16 * np.maximum(0, X[..., 1] * -1), -(u + .045 + .3 * c[..., 1])])
        o = np.maximum(o, -np.maximum(ov - rr + .011, -(u - .16)))
        seam = np.maximum(np.abs(ov - rr) - .003, np.abs(c[..., 0] - .012 - .02 * u) - .0016); return np.maximum(o, -seam)
    solid('cuffR', 'ShinR', cuff_, [-.095, -.10, -.08], [.095, .12, .27], .0036, 5200)
    def sole(X):
        z = X[..., 2] - zs; y = X[..., 1]; o = box(X, [0, .0625, zs + .009], [.0345, .152, .010], .006); lugs = np.maximum(z - .006, np.abs(np.mod(y, .018) - .009) - .0035); mid_ = np.maximum(np.abs(y - .055) - .045, z - .011)
        return np.maximum(np.maximum(o, -lugs), -mid_)
    solid('soleR', 'BootR', sole, [-.05, -.11, -.12], [.05, .235, -.075], .0028, 3000, .5)
    def buckles(X):
        o = np.full(X.shape[:-1], 9.)
        for y, z, a, w_ in ((.135, -.028, .75, .046), (.085, .000, .72, .046)):
            c = np.array([.030, y, z]); d_ = np.array([.70, 0, .71 * a * 0 + .71]); rot = np.stack([[.80, .10, -.59], [0, 1, .1], [.59, 0, .80]], 1); L_ = (X - c) @ rot
            o = np.minimum(o, box(L_, [0, 0, .004], [.030, .009, .0045], .002)); o = np.minimum(o, box(L_, [-.045, 0, .006], [.030, .0035, .002], .001))
        return o
    solid('bucklesR', 'BootR', buckles, [-.05, .05, -.09], [.09, .17, .06], .0025, 2400, .4)
    def hood(X):                                            # folded down behind the neck, on the chest's axes
        pts = [np.array(a) for a in ((.098, .040, .232), (.088, -.052, .214), (.050, -.104, .182), (0, -.122, .160))]; o = np.full(X.shape[:-1], 9.)
        for sx in (-1, 1):
            for a, b, ra, rb in zip(pts, pts[1:], (.026, .036, .044), (.036, .044, .048)): o = sunion(o, capsule(X, a * [sx, 1, 1], b * [sx, 1, 1], ra, rb), .012)
        o = o + .0045 * np.sin(X[..., 0] * 62 + 3 * np.sin(X[..., 2] * 34)) * np.sin(X[..., 2] * 75 + X[..., 1] * 48)
        return np.maximum(o, .5 * (X[..., 1] * .3 + X[..., 2] - .268))
    solid('hood', 'Chest', hood, [-.17, -.21, .08], [.17, .10, .30], .0050, 5200, 1.1)
    # The cuff is drawn from the ankle, while the shin's axes start at the knee.
    for n in ('cuffR',):
        b, v, t = parts[n]; v = v @ frame_shift().T + [0, 0, -.246 * float(d['H'])]; parts[n] = (b, v, t)
    for n in [k for k in parts if k.endswith('R')]:       # and the left side is its mirror
        b, v, t = parts[n]; parts[n[:-1] + 'L'] = (b[:-1] + 'L', v * [-1, 1, 1], t[:, ::-1])
    o = {}
    for n, (b, v, t) in parts.items(): o[n + '.v'], o[n + '.f'], o[n + '.b'] = v, t, b
    np.savez(out, **o)
def frame_shift():
    # In the engine the boot's cuff leans 15 degrees when the shin's own axis does, so undo that lean.
    a = np.radians(15); return np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])

if part == 'gear': gear()
if part in ('jacket', 'pants'):
    import bpy
    v, t = biggest(*garment(part)); print(part, len(v), v.min(0).round(2), v.max(0).round(2), flush=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    def obj(name, v, t):
        m = bpy.data.meshes.new(name); m.from_pydata([tuple(x) for x in v], [], [tuple(dict.fromkeys(int(i) for i in f)) for f in t]); m.update(); m.shade_smooth()
        o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o
    g = obj('g', v, t); bpy.context.view_layer.objects.active = g; g.select_set(True)
    # Open the caps so it is cloth, not a balloon.
    import bmesh
    rm = g.modifiers.new('r', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = .0105 if part == 'jacket' else .0115; bpy.ops.object.modifier_apply(modifier='r'); print('remeshed', len(g.data.vertices))
    bm = bmesh.new(); bm.from_mesh(g.data); bm.faces.ensure_lookup_table()
    C = np.array([f.calc_center_median()[:] for f in bm.faces]); N = np.array([f.normal[:] for f in bm.faces])
    cut = np.zeros(len(C), bool)
    if part == 'jacket':
        for n in 'LR': cut |= (np.linalg.norm(C - P[I['Hand' + n]], axis=1) < .16) & (local('Forearm' + n, C)[:, 2] < -(d['wrist'] - .0)) & ((N @ B[I['Forearm' + n]][:, 2]) < -.8)
        cut |= (hem(C) < .012) & (N[:, 2] < -.8)
        cut |= (local('Head', C)[:, 2] > .066) & ((N @ B[I['Head']][:, 2]) > .8)
    else:
        for n in 'LR': cut |= (C[:, 0] * (1 if n == 'R' else -1) > 0) & (local('Shin' + n, C)[:, 2] < -.425) & ((N @ B[I['Shin' + n]][:, 2]) < -.8)
        cut |= (local('Pelvis', C)[:, 2] > .09) & ((N @ B[I['Pelvis']][:, 2]) > .8)
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(cut)[0]], context='FACES'); bm.to_mesh(g.data); bm.free()
    v = np.array([p.co[:] for p in g.data.vertices]); print('cloth', len(v), flush=True)
    # What stays put: collar, cuffs, hem and waistband.
    if part == 'jacket':
        pin = smooth(.02, .06, local('Head', v)[:, 2])
        for n in 'LR': pin = np.maximum(pin, smooth(-(d['wrist'] - .045), -(d['wrist'] - .010), local('Forearm' + n, v)[:, 2]) * (np.linalg.norm(v - P[I['Hand' + n]], axis=1) < .2))
        pin = np.maximum(pin, smooth(.055, .010, hem(v)) * .9)
    else:
        pin = smooth(.04, .08, local('Pelvis', v)[:, 2])
        for n in 'LR': pin = np.maximum(pin, ((v[:, 0] * (1 if n == 'R' else -1) > 0) & (local('Shin' + n, v)[:, 2] < -.30)) * smooth(-.37, -.425, local('Shin' + n, v)[:, 2]))
    vg = g.vertex_groups.new(name='pin')
    for i, w in enumerate(pin):
        if w > .001: vg.add([i], float(w), 'REPLACE')
    solids = [obj('body', V, F)]
    if part == 'jacket':                                  # worn over the pants
        p = np.load(sys.argv[5]); solids.append(obj('pants', p['V'], p['F']))
    for c in solids: c.modifiers.new('c', 'COLLISION'); c.collision.thickness_outer = .010; c.collision.cloth_friction = 12
    m = g.modifiers.new('cloth', 'CLOTH'); s = m.settings; s.quality = 7; s.mass = .35; s.vertex_group_mass = 'pin'; s.pin_stiffness = 2
    s.tension_stiffness = s.compression_stiffness = 24; s.shear_stiffness = 10; s.bending_stiffness = 1.1 if part == 'jacket' else .9; s.bending_damping = 2; s.air_damping = 4
    # Extra cloth everywhere except at the cuffs, hem and collar: that is what folds.
    loose = g.vertex_groups.new(name='loose')
    for i, w in enumerate(pin): loose.add([i], float(1 - min(1, w * 1.3)), 'REPLACE')
    s.vertex_group_shrink = 'loose'; s.shrink_min = 0; s.shrink_max = -.085 if part == 'jacket' else -.075
    s.use_pressure = True; s.uniform_pressure_force = .9
    m.collision_settings.collision_quality = 3; m.collision_settings.distance_min = .005; m.collision_settings.use_self_collision = False
    end = int(sys.argv[4]) if len(sys.argv) > 4 else 42; m.point_cache.frame_end = end + 1; sc = bpy.context.scene
    for k in range(1, end + 1): sc.frame_set(k)
    dg = bpy.context.evaluated_depsgraph_get(); e = g.evaluated_get(dg).to_mesh()
    v2 = np.array([p.co[:] for p in e.vertices]); f2 = [tuple(p.vertices) for p in e.polygons]
    print('moved mean %.3f max %.3f' % (np.linalg.norm(v2 - v, axis=1).mean(), np.linalg.norm(v2 - v, axis=1).max()))
    quads = np.array([f if len(f) == 4 else f + (f[-1],) for f in f2]); np.savez(out, V=v2, F=quads)
