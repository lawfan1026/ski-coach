"""Joins the skier's parts, weights them to the bones, bakes soft shadowing and writes web/public/data/skier.json
Run: python assets/pack.py <folder with body/jacket/pants/gear .npz> <output>"""
import base64, json, sys
import numpy as np, trimesh
from scipy.sparse import coo_matrix, diags
from scipy.spatial import cKDTree
R, out = sys.argv[1], sys.argv[2]
d = np.load(f'{R}/body.npz'); V, F, W, P, B = d['V'], d['F'], d['W'], d['P'], d['B']; BN = list(d['bones']); I = {b: i for i, b in enumerate(BN)}
def tris(F): F = np.asarray(F); T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]) if F.shape[1] == 4 else F; return T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
def graph(T, n):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1
    return diags(1 / np.maximum(A.sum(1).A1 if hasattr(A.sum(1), 'A1') else np.asarray(A.sum(1)).ravel(), 1)) @ A
def rim(T):
    e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); u, c = np.unique(e, axis=0, return_counts=True); return u[c == 1]
tree = cKDTree(V)
parts = []
for name in ('jacket', 'pants'):
    g = np.load(f'{R}/{name}.npz'); v, T = g['V'].copy(), tris(g['F'])
    if name == 'pants':                                   # nothing shows above the jacket's edge
        T = T[((v - P[I['Pelvis']]) @ [0, .06, .998])[T].min(1) < -.06]; used = np.unique(T); m = np.zeros(len(v), int); m[used] = np.arange(len(used)); v, T = v[used], m[T]
    E = rim(T); n = len(v); A = coo_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (n, n)).tocsr(); deg = np.asarray(A.sum(1)).ravel(); on = deg > 0
    for _ in range(25): v[on] += .5 * ((A @ v)[on] / deg[on, None] - v[on])            # even out the cut edges
    G = graph(T, n)
    for _ in range(2): v = np.where(on[:, None], v, v + .35 * (G @ v - v))
    dist, i = tree.query(v, k=10); w = (W[i] * np.exp(-(dist / .03) ** 2)[..., None]).sum(1) + 1e-9 * W[i[:, 0]]; w /= w.sum(1, keepdims=True)
    def move(a, b, f): w[:, I[b]] += f * w[:, I[a]]; w[:, I[a]] *= 1 - f
    for s in 'LR':
        if name == 'jacket': move('Hand' + s, 'Forearm' + s, 1); move('Thigh' + s, 'Pelvis', .55)
        else: move('Boot' + s, 'Shin' + s, 1)
    if name == 'jacket': move('Head', 'Chest', .65)
    else: move('Spine', 'Pelvis', 1); move('Chest', 'Pelvis', 1)
    for _ in range(14): w = .5 * w + .5 * (G @ w)
    parts.append((name, v, T, w))
g = np.load(f'{R}/gear.npz')
for k in sorted(g.files):
    if k.endswith('.v'):
        n = k[:-2]; b = I[str(g[n + '.b'])]; v, T = g[k], g[n + '.f']; w = np.zeros((len(v), len(BN))); w[:, b] = 1
        if n[:4] == 'cuff':                                 # the shell gives a little as the shin presses forward
            low = np.clip((-.246 * float(d['H']) + .10 - v[:, 2]) / .12, 0, 1) * .8 + .1; w[:] = 0; w[:, b] = 1 - low; w[:, I['Boot' + n[-1]]] = low
        if n == 'gaiter': z = np.clip((.09 - v[:, 2]) / .09, 0, 1); w[:, b] = 1 - .6 * z; w[:, I['Chest']] = .6 * z
        parts.append((n, v @ B[b].T + P[b], T, w))
# Soft shadowing from the skier's own shape, one value per vertex.
allV = np.concatenate([p[1] for p in parts]); off = np.cumsum([0] + [len(p[1]) for p in parts]); allT = np.concatenate([p[2] + o for p, o in zip(parts, off)])
scene = trimesh.Trimesh(allV, allT, process=False); N = np.array(scene.vertex_normals)
rng = np.random.default_rng(1); hit = np.zeros(len(allV)); n_rays = 72
for k in range(n_rays):
    r = rng.normal(size=N.shape); r /= np.linalg.norm(r, axis=1, keepdims=True); r = r + N * 1.02; r /= np.linalg.norm(r, axis=1, keepdims=True)
    o = allV + N * .004; loc, ri, _ = scene.ray.intersects_location(o, r, multiple_hits=False); dd = np.linalg.norm(loc - o[ri], axis=1); hit[ri] += np.exp(-dd / .22)
ao = 1 - hit / n_rays
G = graph(allT, len(allV))
for _ in range(2): ao = .5 * ao + .5 * (G @ ao)
def b64(a): return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
idx = np.argsort(-np.concatenate([p[3] for p in parts]), 1)[:, :4]; ww = np.take_along_axis(np.concatenate([p[3] for p in parts]), idx, 1); ww /= ww.sum(1, keepdims=True); ww = np.round(ww * 255).astype(int); ww[:, 0] += 255 - ww.sum(1)
nn = np.concatenate([np.round(N * 127), np.zeros((len(N), 1))], 1).astype(np.int8)
meta = dict(height=float(d['H']), scale=1.2, count=len(allV), parts=[dict(name=p[0], start=int(3 * sum(len(q[2]) for q in parts[:i])), count=int(3 * len(p[2])), first=int(off[i]), verts=len(p[1])) for i, p in enumerate(parts)],
            bones=[dict(name=b, p=P[I[b]].round(5).tolist(), x=B[I[b]][:, 0].round(6).tolist(), y=B[I[b]][:, 1].round(6).tolist(), z=B[I[b]][:, 2].round(6).tolist()) for b in BN],
            position=b64(np.round(np.c_[allV - [0, 0, .8], np.zeros(len(allV))] / 1.2 * 32767).astype('<i2')), normal=b64(nn), joints=b64(idx.astype(np.uint8)), weights=b64(ww.astype(np.uint8)), ao=b64(np.round(ao * 255).clip(0, 255).astype(np.uint8)), index=b64(allT.astype('<u4')))
json.dump(meta, open(out, 'w'), separators=(',', ':'))
np.savez(f'{R}/packed.npz', V=allV, T=allT, ao=ao); print('verts', len(allV), 'tris', len(allT), 'ao', ao.min().round(2), ao.mean().round(2))
