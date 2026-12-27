"""Shapes and poses a human body for the skier's clothes to hang on.

The base mesh, body shapes and weights come from MakeHuman's bundled assets (CC0).
Run: python assets/body.py <folder with the MakeHuman files> <output .npz>
Axes match the engine: X right, Y forward, Z up, metres.
"""
import json, sys
import numpy as np

src, out = sys.argv[1], sys.argv[2]
H = 1.78
L = dict(thigh=.245*H, shin=.246*H, hipHalf=.052*H, pelvisUp=.060*H, spine=.105*H, chest=.135*H,
         shoulderHalf=.112*H, shoulderUp=.108*H, upperArm=.172*H, forearm=.185*H, neck=.145*H)
WRIST = L['forearm'] - .072          # the engine's hand point is the middle of the grip

# ---- Mesh -------------------------------------------------------------------
V, faces, groups, g, UV, face_uv = [], [], {}, None, [], []
for line in open(f'{src}/base.obj'):
    p = line.split()
    if not p: continue
    if p[0] == 'v': V.append([float(x) for x in p[1:4]])
    elif p[0] == 'vt': UV.append([float(x) for x in p[1:3]])
    elif p[0] == 'g': g = p[1]
    elif p[0] == 'f':
        f = [int(x.split('/')[0]) - 1 for x in p[1:]]
        groups.setdefault(g, set()).update(f)
        if g == 'body':
            t = [int(x.split('/')[1]) - 1 for x in p[1:]]
            faces.append(f if len(f) == 4 else f + [f[-1]]); face_uv.append(t if len(t) == 4 else t + [t[-1]])
V = np.array(V); faces = np.array(faces)
def target(name, w):
    for line in open(f'{src}/{name}.target'):
        p = line.split()
        if len(p) == 4 and p[0] != '#': V[int(p[0])] += w * np.array([float(x) for x in p[1:]])
target('caucasian-male-young', 1.0)
target('universal-male-young-averagemuscle-averageweight', .55)
target('universal-male-young-maxmuscle-averageweight', .45)
target('male-young-averagemuscle-averageweight-idealproportions', .6)
V = np.stack([-V[:, 0], V[:, 2], V[:, 1]], 1) * .1      # to the engine's axes, metres
joint = lambda n: V[sorted(groups['joint-' + n])].mean(0)
n_body = faces.max() + 1

# ---- Weights, merged onto the engine's bones ----------------------------------
BONES = ['Pelvis', 'Spine', 'Chest', 'Head', 'UpperArmL', 'ForearmL', 'HandL', 'UpperArmR', 'ForearmR', 'HandR',
         'ThighL', 'ShinL', 'BootL', 'ThighR', 'ShinR', 'BootR']
def owner(b):
    s = b[-1] if b[-2:] in ('.L', '.R') else ''
    n = b.split('.')[0]
    if n.startswith('upperarm'): return 'UpperArm' + s
    if n.startswith('lowerarm'): return 'Forearm' + s
    if n.startswith(('wrist', 'finger', 'metacarpal')): return 'Hand' + s
    if n.startswith('upperleg'): return 'Thigh' + s
    if n.startswith('lowerleg'): return 'Shin' + s
    if n.startswith(('foot', 'toe')): return 'Boot' + s
    if n in ('root', 'pelvis', 'spine05'): return 'Pelvis'
    if n in ('spine04', 'spine03'): return 'Spine'
    if n in ('spine02', 'spine01', 'clavicle', 'shoulder01', 'breast'): return 'Chest'
    return 'Head'
W = np.zeros((len(V), len(BONES)))
for b, vw in json.load(open(f'{src}/w.json'))['weights'].items():
    for i, w in vw: W[int(i), BONES.index(owner(b))] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

# ---- Bind pose: knees, hips and elbows part bent, like a skier waiting to turn ---
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
def frame(z, y):                      # same construction as the engine's basisZY
    z = unit(z); x = unit(np.cross(y, z)); return np.stack([x, np.cross(z, x), z], 1)
rad = np.radians
def tilt(a): return np.array([0, np.sin(rad(a)), np.cos(rad(a))])     # up, leaning forward by a
P, B = {}, {}
pel = np.array([0, -.10, .86])
P['Pelvis'], B['Pelvis'] = pel, frame(tilt(14), [0, 1, 0])
P['Spine'] = pel + B['Pelvis'][:, 2] * L['pelvisUp']; B['Spine'] = frame(tilt(19), [0, 1, 0])
P['Chest'] = P['Spine'] + B['Spine'][:, 2] * L['spine']; B['Chest'] = frame(tilt(24), [0, 1, 0])
P['Head'] = P['Chest'] + B['Chest'][:, 2] * L['chest']; B['Head'] = frame(tilt(6), [0, 1, 0])
for s, n in ((-1, 'L'), (1, 'R')):
    hip = pel + B['Pelvis'][:, 0] * s * L['hipHalf']
    knee = hip + unit([s * .07, np.sin(rad(33)), -np.cos(rad(33))]) * L['thigh']
    ank = knee + unit([s * .045, -np.sin(rad(13)), -np.cos(rad(13))]) * L['shin']
    P['Thigh' + n], B['Thigh' + n] = hip, frame(hip - knee, [0, 1, 0])
    P['Shin' + n], B['Shin' + n] = knee, frame(knee - ank, [0, 1, 0])
    P['Boot' + n], B['Boot' + n] = ank, np.eye(3)
    sh = P['Chest'] + B['Chest'][:, 0] * s * L['shoulderHalf'] + B['Chest'][:, 2] * L['shoulderUp']
    el = sh + unit([s * .50, .20, -.85]) * L['upperArm']
    hd = el + unit([s * .16, .86, -.42]) * L['forearm']
    P['UpperArm' + n], B['UpperArm' + n] = sh, frame(sh - el, [0, 1, 0])
    P['Forearm' + n], B['Forearm' + n] = el, frame(el - hd, [0, .3, 1])
    P['Hand' + n], B['Hand' + n] = hd, frame(el - hd, [0, .3, 1])
P['HeadTop'] = P['Head'] + B['Head'][:, 2] * .26

# ---- Carry each part of the body from where MakeHuman has it to the bind pose ---
def seg(a, b, fwd):  return a, frame(a - b, fwd), np.linalg.norm(a - b)
def carry(src_, dst_, wide=1.0):
    (a, F, l), (a2, F2, l2) = src_, dst_
    S = np.diag([wide, wide, l2 / l])
    M = F2 @ S @ F.T
    return M, a2 - M @ a
sc = H / (V[:n_body, 2].max() - V[:n_body, 2].min())
T = {}
hipM = (joint('l-upper-leg') + joint('r-upper-leg')) / 2
sp = [joint('spine-%d' % i) for i in (1, 2, 3, 4)]; neckJ = joint('neck'); headJ = joint('head')
neck_src = (joint('l-shoulder') + joint('r-shoulder')) / 2
up_seg = lambda a, b, a2, b2: carry(seg(b, a, [0, 1, 0]), seg(b2, a2, [0, 1, 0]), sc)
waist = hipM + (neck_src - hipM) * .22; ribs = hipM + (neck_src - hipM) * .60
T['Pelvis'] = up_seg(hipM, waist, pel, P['Spine'])
T['Spine'] = up_seg(waist, ribs, P['Spine'], P['Chest'])
T['Chest'] = up_seg(ribs, neck_src, P['Chest'], P['Chest'] + B['Chest'][:, 2] * L['shoulderUp'])
top = V[:n_body, 2].max()
neckb = neckJ
T['Head'] = up_seg(neckb, np.array([neckb[0], neckb[1] + .01, top]), P['Head'], P['HeadTop'] + np.array([0, .01, .0]))
for s, n, m in ((-1, 'L', 'l'), (1, 'R', 'r')):
    J = lambda k: joint(f'{m}-{k}')
    f = [0, 1, 0]
    ends = dict(UpperArm=(J('shoulder'), J('elbow'), P['UpperArm' + n], P['Forearm' + n]),
                Thigh=(J('upper-leg'), J('knee'), P['Thigh' + n], P['Shin' + n]),
                Shin=(J('knee'), J('ankle'), P['Shin' + n], P['Boot' + n]))
    wr = P['Forearm' + n] - B['Forearm' + n][:, 2] * WRIST
    ends['Forearm'] = (J('elbow'), J('hand'), P['Forearm' + n], wr)
    for k, (a, b, a2, b2) in ends.items():
        T[k + n] = carry(seg(a, b, f), seg(a2, b2, f if k != 'Forearm' else [0, .3, 1]), sc)
    T['Hand' + n] = carry(seg(J('hand'), J('hand-3'), f), seg(wr, P['Hand' + n] - B['Hand' + n][:, 2] * .03, [0, .3, 1]), sc)
    a = J('ankle'); T['Boot' + n] = (np.eye(3) * sc, P['Boot' + n] - a * sc)
X = np.zeros_like(V)
for j, b in enumerate(BONES):
    M, t = T[b]; X += W[:, j:j + 1] * (V @ M.T + t)
np.savez(out, V=X[:n_body], F=faces, W=W[:n_body], bones=BONES,
         P=np.array([P[b] for b in BONES]), B=np.array([B[b] for b in BONES]), wrist=WRIST, H=H,
         rest=V[:n_body] * sc, UV=np.array(UV), FT=np.array(face_uv), **{'j_' + k[6:]: V[sorted(v)].mean(0) * sc for k, v in groups.items() if k.startswith('joint-')})
print('body', X[:n_body].min(0).round(2), X[:n_body].max(0).round(2), 'scale %.3f' % sc)
