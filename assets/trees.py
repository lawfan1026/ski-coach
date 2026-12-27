"""Draws a snow-laden conifer branch in Blender, then builds trees from it.
python assets/trees.py branch <out folder>   renders branch.png (colour + cut-out) and branch_n.png (normals)
python assets/trees.py trees  <out folder>   builds the tree meshes and renders the far-away pictures
"""
import json, math, sys
import numpy as np
import bpy
from mathutils import Vector
what, out = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(11)

def material(name, color, rough=.8, emit=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; return m
def scene(w, h, spp, engine='CYCLES'):
    s = bpy.context.scene; s.render.engine = engine; s.cycles.samples = spp; s.cycles.use_denoising = True; s.cycles.max_bounces = 3
    s.render.resolution_x, s.render.resolution_y = w, h; s.render.film_transparent = True; s.render.image_settings.color_mode = 'RGBA'
    s.view_settings.view_transform = 'Standard'
    wd = bpy.data.worlds.new('w'); s.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); s.camera = o; return s, o, c
def add(name, V, F, mat):
    m = bpy.data.meshes.new(name); m.from_pydata(V.tolist() if hasattr(V, 'tolist') else V, [], F.tolist() if hasattr(F, 'tolist') else F); m.materials.append(mat); m.update(); m.shade_smooth()
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o

def twigs():
    """A flat spray of twigs along +X from 0 to 1: list of polylines with a radius at each end."""
    L = [(np.array([[0, 0, 0], [.35, .005, .012], [.7, -.004, .006], [1.0, 0, -.02]]), .011, .003)]
    for i in range(26):
        t = .06 + .92 * (i / 26) ** .92; side = 1 if i % 2 else -1; ln = .27 * (1 - t) ** .7 + .055; a = math.radians(rng.uniform(46, 60)) * side
        b = np.array([t, 0, .008]); d = np.array([math.cos(a), math.sin(a), rng.uniform(-.12, .06)]); m = b + d * ln * .5 + [.02 * ln, 0, .01]; e = b + d * ln + [.10 * ln, 0, -.04 * ln]
        L.append((np.array([b, m, e]), .0045, .0016))
        for k in range(int(3 + ln * 14)):
            u = .18 + .78 * k / (3 + ln * 14); p = b + (e - b) * u; s2 = 1 if k % 2 else -1; a2 = a + s2 * math.radians(rng.uniform(38, 52)); l2 = ln * .36 * (1 - u) ** .7 + .025
            L.append((np.array([p, p + np.array([math.cos(a2), math.sin(a2), rng.uniform(-.15, .05)]) * l2]), .0022, .0012))
    return L
def along(P, n):
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; u = np.linspace(0, s[-1], n); return np.stack([np.interp(u, s, P[:, k]) for k in range(3)], 1), s[-1]

if what == 'branch':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    L = twigs(); V, F, Vw, Fw = [], [], [], []
    for P, r0, r1 in L:
        ln = np.linalg.norm(np.diff(P, axis=0), axis=1).sum(); q, _ = along(P, 6); base = len(Vw)
        for i, p in enumerate(q):
            r = r0 + (r1 - r0) * i / 5; Vw += [[p[0], p[1] + r * math.cos(a), p[2] + r * math.sin(a)] for a in (0, 2.1, 4.2)]
        for i in range(5): Fw += [[base + 3 * i + j, base + 3 * i + (j + 1) % 3, base + 3 * i + 3 + (j + 1) % 3, base + 3 * i + 3 + j] for j in range(3)]
        n = int(ln * 1150); c, _ = along(P, n + 2)
        for i in range(n):
            d = c[i + 1] - c[i]; d /= np.linalg.norm(d) + 1e-9; az = rng.uniform(0, 2 * math.pi); u = np.cross(d, [0, 0, 1]); u /= np.linalg.norm(u) + 1e-9; w = np.cross(u, d)
            o = u * math.cos(az) + w * math.sin(az) * .7; tip = c[i] + (o * .82 + d * .62) * rng.uniform(.022, .034); wd = np.cross(o, d) * .0019; b = len(V)
            V += [c[i] - wd, c[i] + wd, tip]; F += [[b, b + 1, b + 2]]
    g = np.array(V)
    green = material('needle', (.020, .050, .022), .6); nt = green.node_tree; geo = nt.nodes.new('ShaderNodeNewGeometry'); ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (.010, .030, .016, 1); ramp.color_ramp.elements[1].color = (.040, .085, .030, 1)
    nt.links.new(geo.outputs['Random Per Island'], ramp.inputs[0]); nt.links.new(ramp.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
    needles = add('needles', g, np.array(F), green); wood = add('wood', np.array(Vw), np.array(Fw), material('wood', (.07, .045, .03)))
    # Snow settles in lumps along the twigs, thickest near the stem.
    mb = bpy.data.metaballs.new('snow'); mb.resolution = .006; mb.render_resolution = .006; mb.threshold = .35
    for P, r0, r1 in L:
        q, ln = along(P, max(3, int(np.linalg.norm(np.diff(P, axis=0), axis=1).sum() / .011)))
        for p in q:
            if math.sin(p[0] * 23 + p[1] * 31) + math.sin(p[0] * 9 - p[1] * 17) + rng.uniform(-1.3, 1.3) > .10:
                e = mb.elements.new(); e.co = (p[0] + rng.normal() * .005, p[1] + rng.normal() * .005, p[2] + .012); e.radius = rng.uniform(.007, .019)
    so = bpy.data.objects.new('snow', mb); bpy.context.collection.objects.link(so); mb.materials.append(material('snow', (.93, .95, .98), .7))
    s, cam, c = scene(1024, 512, 32); c.ortho_scale = 1.08; cam.location = (.50, 0, 2)
    s.render.filepath = f'{out}/branch.png'; bpy.ops.render.render(write_still=True)
    # The same view again, coloured by which way each surface faces.
    m = bpy.data.materials.new('n'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); gn = t.nodes.new('ShaderNodeNewGeometry'); ma = t.nodes.new('ShaderNodeVectorMath'); ma.operation = 'MULTIPLY_ADD'; ma.inputs[1].default_value = (.5, .5, .5); ma.inputs[2].default_value = (.5, .5, .5)
    em = t.nodes.new('ShaderNodeEmission'); o = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(gn.outputs['Normal'], ma.inputs[0]); t.links.new(ma.outputs[0], em.inputs[0]); t.links.new(em.outputs[0], o.inputs[0])
    for ob in (needles, wood): ob.data.materials[0] = m
    mb.materials[0] = m; s.view_settings.view_transform = 'Raw'; s.cycles.samples = 8; s.cycles.use_denoising = False
    s.render.filepath = f'{out}/branch_n.png'; bpy.ops.render.render(write_still=True)

def tree(kind, detail):
    """One tree of height 1: trunk, then folded branch cards in whorls. Returns position, normal, uv and triangles."""
    r = np.random.default_rng(100 + kind * 7); P, N, U, F = [], [], [], []
    wide = (.125, .160, .105, .145)[kind]; low = (.05, .10, .07, .03)[kind]
    def quad(a, b, c, d): F.extend([[a, b, c], [a, c, d]])
    sides = 7 if detail == 0 else 4; rings = 9 if detail == 0 else 4; lean = r.normal(size=2) * .012
    mid = lambda t: np.array([lean[0] * math.sin(t * 2.6), lean[1] * math.sin(t * 3.1), t])
    for i in range(rings):
        t = i / (rings - 1); rad_ = .0125 * (1 - t) ** .85 + .0012 + .008 * max(0, .06 - t) / .06
        for j in range(sides + 1):
            a = 2 * math.pi * j / sides; n = np.array([math.cos(a), math.sin(a), .05]); P.append(mid(t) + n * [rad_, rad_, 0]); N.append(n); U.append([-1 - j / sides, t * 6])
    for i in range(rings - 1):
        for j in range(sides): a = i * (sides + 1) + j; quad(a, a + 1, a + sides + 2, a + sides + 1)
    whorls = 40 if detail == 0 else 17; t = low
    for i in range(whorls):
        t = low + (1 - low) * (max(0, i + r.uniform(-.25, .25)) / whorls) ** .93; t = min(max(t, low), .985); grow = (1 - t) ** .64
        if t < .16: grow *= .62 + 2.4 * t
        n = (7 if t < .8 else 5) if detail == 0 else 5; spin = r.uniform(0, 6.28)
        for k in range(n):
            a = spin + 2 * math.pi * k / n + r.normal() * .16; ln = wide * (grow * r.uniform(.70, 1.16) + .045) * (1 if detail == 0 else 1.12); up = .55 - 1.05 * (1 - t) ** .6 + r.normal() * .10; w = ln * (.31 if detail == 0 else .42)
            out_ = np.array([math.cos(a), math.sin(a), 0]); sd = np.array([-math.sin(a), math.cos(a), 0]); base = mid(t); segs = 3 if detail == 0 else 2; b0 = len(P); fold = r.uniform(.30, .60)
            for q in range(segs + 1):
                u = q / segs; c = base + out_ * ln * u * .97 + np.array([0, 0, ln * (up * u - (.34 + .25 * (1 - t)) * u * u)])
                sl = up - 2 * (.34 + .25 * (1 - t)) * u; nrm = np.array([0, 0, 1.]) - out_ * sl; nrm /= np.linalg.norm(nrm)
                for s_, v in ((-1, 0), (0, .5), (1, 1)):
                    P.append(c + sd * s_ * w - np.array([0, 0, abs(s_) * w * fold])); m = nrm + sd * s_ * .55 + out_ * .35; N.append(m / np.linalg.norm(m)); U.append([u * .985 + .01, v])
            for q in range(segs):
                a0 = b0 + 3 * q; quad(a0, a0 + 3, a0 + 4, a0 + 1); quad(a0 + 1, a0 + 4, a0 + 5, a0 + 2)
    return np.array(P), np.array(N), np.array(U), np.array(F)

if what == 'trees':
    import base64
    b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode(); data = dict(kinds=[])
    for kind in range(4):
        lods = []
        for detail in (0, 1):
            P, N, U, F = tree(kind, detail)
            lods.append(dict(count=len(P), position=b64(np.c_[P, np.zeros(len(P))].astype('<f4')[:, :3]), normal=b64(np.c_[np.round(N * 127), np.zeros(len(N))].astype(np.int8)), uv=b64(U.astype('<f4')), index=b64(F.astype('<u2') if len(P) < 65536 else F)))
            if detail == 0: keep = (P, N, U, F)
        data['kinds'].append(dict(lods=lods)); print(kind, [l['count'] for l in lods], len(F))
        # A picture of it from the side, and the same view coloured by facing, for the far forest.
        P, N, U, F = keep; bpy.ops.wm.read_factory_settings(use_empty=True)
        m = bpy.data.meshes.new('t'); m.from_pydata(P.tolist(), [], F.tolist()); uv = m.uv_layers.new(); li = np.array([l.vertex_index for l in m.loops]); uv.data.foreach_set('uv', (U[li] * [1, 1]).ravel()); m.shade_smooth(); m.update(); m.normals_split_custom_set_from_vertices(N.tolist())
        o = bpy.data.objects.new('t', m); bpy.context.collection.objects.link(o)
        img = bpy.data.images.load(f'{out}/branch.png')
        for shot in ('color', 'normal'):
            mt = bpy.data.materials.new(shot); mt.use_nodes = True; t = mt.node_tree; t.nodes.clear(); L = t.links.new; o_ = t.nodes.new('ShaderNodeOutputMaterial'); tx = t.nodes.new('ShaderNodeTexImage'); tx.image = img; tx.extension = 'CLIP'
            em = t.nodes.new('ShaderNodeEmission'); geo = t.nodes.new('ShaderNodeNewGeometry'); uvn = t.nodes.new('ShaderNodeUVMap'); sx = t.nodes.new('ShaderNodeSeparateXYZ'); L(uvn.outputs[0], tx.inputs[0]); L(uvn.outputs[0], sx.inputs[0]); tr = t.nodes.new('ShaderNodeMath'); tr.operation = 'LESS_THAN'; tr.inputs[1].default_value = -.5; L(sx.outputs[0], tr.inputs[0])
            al = t.nodes.new('ShaderNodeMath'); al.operation = 'MAXIMUM'; th = t.nodes.new('ShaderNodeMath'); th.operation = 'GREATER_THAN'; th.inputs[1].default_value = .4; L(tx.outputs[1], th.inputs[0]); L(th.outputs[0], al.inputs[0]); L(tr.outputs[0], al.inputs[1])
            clear = t.nodes.new('ShaderNodeBsdfTransparent'); mix = t.nodes.new('ShaderNodeMixShader'); L(al.outputs[0], mix.inputs[0]); L(clear.outputs[0], mix.inputs[1])
            if shot == 'color':
                cm = t.nodes.new('ShaderNodeMix'); cm.data_type = 'RGBA'; L(tr.outputs[0], cm.inputs[0]); L(tx.outputs[0], cm.inputs[6]); cm.inputs[7].default_value = (.06, .045, .035, 1); ao = t.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .10; mu = t.nodes.new('ShaderNodeMix'); mu.data_type = 'RGBA'; mu.blend_type = 'MULTIPLY'; mu.inputs[0].default_value = .85; L(cm.outputs[2], mu.inputs[6]); L(ao.outputs[0], mu.inputs[7]); L(mu.outputs[2], em.inputs[0])
            else:
                ma = t.nodes.new('ShaderNodeVectorMath'); ma.operation = 'MULTIPLY_ADD'; ma.inputs[1].default_value = (.5, .5, .5); ma.inputs[2].default_value = (.5, .5, .5); vt = t.nodes.new('ShaderNodeVectorTransform'); vt.vector_type = 'NORMAL'; vt.convert_from = 'WORLD'; vt.convert_to = 'CAMERA'; L(geo.outputs['Normal'], vt.inputs[0]); L(vt.outputs[0], ma.inputs[0]); L(ma.outputs[0], em.inputs[0])
            L(em.outputs[0], mix.inputs[2]); L(mix.outputs[0], o_.inputs[0]); m.materials.clear(); m.materials.append(mt)
            s, cam, c = scene(256, 512, 24 if shot == 'color' else 8); s.cycles.use_denoising = False; s.cycles.transparent_max_bounces = 24; c.ortho_scale = 1.02; cam.location = (0, -3, .5); cam.rotation_euler = (math.pi / 2, 0, 0)
            if shot == 'normal': s.view_settings.view_transform = 'Raw'
            s.render.filepath = f'{out}/far{kind}_{shot}.png'; bpy.ops.render.render(write_still=True)
    json.dump(data, open(f'{out}/trees.json', 'w'), separators=(',', ':'))
