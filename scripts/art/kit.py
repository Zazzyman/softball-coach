# Shared 3D kit. 1 unit = 1 dm. x right, y away, z up. Ball radius .485
import bpy, math, numpy as np
from mathutils import Vector, Matrix, Quaternion, kdtree
R = 0.485
rng = np.random.default_rng(7)
def lin(hexa):
    c = [int(hexa[i:i+2], 16)/255 for i in (1, 3, 5)]
    return tuple((v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4) for v in c) + (1,)
def reset(w=720, h=1560, spp=48):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'
    s.cycles.samples = spp; s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .03
    s.cycles.max_bounces = 5; s.cycles.diffuse_bounces = 2; s.cycles.glossy_bounces = 3; s.cycles.transparent_max_bounces = 6
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.render.resolution_x, s.render.resolution_y = w, h; s.render.resolution_percentage = 100
    s.render.use_persistent_data = True
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    s.render.fps = 30
    return s
def link(o): bpy.context.scene.collection.objects.link(o); return o
def mesh(name, v, f, mat=None, smooth=True):
    m = bpy.data.meshes.new(name); v = np.asarray(v, np.float32); f = np.asarray(f, np.int32)
    m.vertices.add(len(v)); m.vertices.foreach_set('co', v.ravel())
    n = f.shape[1]; m.loops.add(f.size); m.loops.foreach_set('vertex_index', f.ravel())
    m.polygons.add(len(f)); m.polygons.foreach_set('loop_start', np.arange(0, f.size, n, dtype=np.int32))
    if smooth: m.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    m.update(calc_edges=True); o = link(bpy.data.objects.new(name, m))
    if mat: m.materials.append(mat)
    return o
def attr(o, name, values):
    a = o.data.attributes.new(name, 'FLOAT', 'POINT'); a.data.foreach_set('value', np.asarray(values, np.float32))
class Mat:
    def __init__(s, name, **k):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.b = next(n for n in s.t.nodes if n.type == 'BSDF_PRINCIPLED')
        for key, v in k.items(): s.set(key.replace('_', ' '), v)
    def set(s, key, v):
        i = s.b.inputs[key]
        if hasattr(v, 'node'): s.t.links.new(v, i)
        else: i.default_value = v
    def node(s, kind, props={}, **ins):
        n = s.t.nodes.new(kind)
        for k, v in props.items(): setattr(n, k, v)
        for k, v in ins.items():
            i = n.inputs[k.replace('_', ' ')] if not k.startswith('i') or not k[1:].isdigit() else n.inputs[int(k[1:])]
            if hasattr(v, 'node'): s.t.links.new(v, i)
            else: i.default_value = v
        return n
    def coord(s): return s.node('ShaderNodeTexCoord').outputs['Object']
    def noise(s, scale, detail=4, rough=.55, vec=None, **k):
        n = s.node('ShaderNodeTexNoise', Scale=scale, Detail=detail, Roughness=rough, **k); s.t.links.new(vec or s.coord(), n.inputs['Vector']); return n.outputs['Fac']
    def ramp(s, fac, stops):
        n = s.node('ShaderNodeValToRGB', Fac=fac); e = n.color_ramp.elements
        while len(e) < len(stops): e.new(.5)
        for x, (p, c) in zip(e, stops): x.position = p; x.color = c if len(c) == 4 else (*c, 1)
        return n.outputs['Color']
    def mix(s, fac, a, b):
        n = s.node('ShaderNodeMix', {'data_type': 'RGBA'})
        for i, v in ((0, fac), (6, a), (7, b)):
            if hasattr(v, 'node'): s.t.links.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v
        return n.outputs[2]
    def attr(s, name): return s.node('ShaderNodeAttribute', {'attribute_name': name}).outputs['Fac']
    def math(s, op, a, b=0.):
        return s.node('ShaderNodeMath', {'operation': op}, i0=a, i1=b).outputs[0]
    def bump(s, h, strength=.3, dist=.02, under=None):
        n = s.node('ShaderNodeBump', Strength=strength, Distance=dist, Height=h)
        if under: s.t.links.new(under, n.inputs['Normal'])
        return n.outputs['Normal']
# ---- ball ------------------------------------------------------------------
A, B = .735, .265
def seam(t): return np.stack([A*np.cos(t)+B*np.cos(3*t), A*np.sin(t)-B*np.sin(3*t), 2*math.sqrt(A*B)*np.sin(2*t)], -1)
def ball(name='ball', detail=7, dirt=0.):
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    v = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); v /= np.linalg.norm(v, axis=1)[:, None]
    T = np.linspace(0, 2*math.pi, 6000, endpoint=False); S = seam(T); S /= np.linalg.norm(S, axis=1)[:, None]
    kd = kdtree.KDTree(len(S)); [kd.insert(p, i) for i, p in enumerate(S)]; kd.balance()
    d = np.array([kd.find(p)[2] for p in v])
    h = -.016*np.exp(-(d/.011)**2) + .007*np.exp(-((d-.05)/.04)**2) - .004*np.exp(-((d-.088)/.010)**2)
    me.vertices.foreach_set('co', (v*(1+h)[:, None]*R).astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    o = link(bpy.data.objects.new(name, me)); attr(o, 'seam', d)
    m = Mat('leather', Roughness=.46, Specular_IOR_Level=.42, Subsurface_Weight=.12, Subsurface_Radius=(.05, .05, .01), Coat_Weight=.12, Coat_Roughness=.35)
    big = m.noise(2.2, 5); fine = m.noise(16, 6, .6)
    base = m.mix(m.ramp(big, [(.35, lin('#d9ea1c')), (.7, lin('#e9f531'))]), (1, 1, 1, 1), (1, 1, 1, 1)) if False else m.ramp(big, [(.3, lin('#cfe312')), (.72, lin('#e8f62a'))])
    crease = m.ramp(m.attr('seam'), [(.004, (.30, .30, .0, 1)), (.018, (1, 1, 1, 1))])
    mul = m.node('ShaderNodeMix', {'data_type': 'RGBA', 'blend_type': 'MULTIPLY'}); mul.inputs[0].default_value = .85; m.t.links.new(base, mul.inputs[6]); m.t.links.new(crease, mul.inputs[7]); col = mul.outputs[2]
    if dirt:
        spots = m.ramp(m.math('MULTIPLY', m.noise(3.1, 9, .72), m.noise(11, 4, .6)), [(.27, (0, 0, 0, 1)), (.42, (dirt, dirt, dirt, 1))]); col = m.mix(spots, col, lin('#8d4a2c'))
    m.set('Base Color', col); m.set('Emission Color', col); m.set('Emission Strength', .05)
    vor = m.node('ShaderNodeTexVoronoi', Scale=95); m.t.links.new(m.coord(), vor.inputs['Vector'])
    m.set('Normal', m.bump(vor.outputs['Distance'], .16, .006, m.bump(fine, .10, .02)))
    me.materials.append(m.m)
    # stitches: two threads that meet in the seam, like a row of Vs
    N = 92; arc = np.linalg.norm(np.diff(np.vstack([S, S[:1]]), axis=0), axis=1); cum = np.concatenate([[0], np.cumsum(arc)]); L = cum[-1]
    at = lambda s: seam(np.interp(np.mod(s, L), cum, np.append(T, 2*math.pi)))
    cu = bpy.data.curves.new(name+'-thread', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .0098*R*2; cu.bevel_resolution = 3; cu.resolution_u = 5; cu.use_fill_caps = True
    step = L/N
    for i in range(N):
        s = i*step; c = at(s); c /= np.linalg.norm(c); f = at(s+.004)-at(s-.004); f /= np.linalg.norm(f); n = np.cross(c, f)
        for side in (-1, 1):
            p = lambda out, on, up: (lambda q: q/np.linalg.norm(q)*(1+up)*R)(c + n*side*out + f*on)
            pts = [p(.094, step*.62, -.016), p(.080, step*.52, .012), p(.045, step*.26, .019), p(.012, step*.02, .008), p(.000, -step*.06, -.010)]
            sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts)-1)
            for b, q in zip(sp.bezier_points, pts): b.co = q; b.handle_left_type = b.handle_right_type = 'AUTO'
    th = link(bpy.data.objects.new(name+'-thread', cu)); th.parent = o
    tm = Mat('thread', Roughness=.55, Sheen_Weight=.3); tm.set('Base Color', tm.ramp(tm.noise(60, 3), [(.3, lin('#a80d22')), (.7, lin('#d9182f'))]))
    w = tm.node('ShaderNodeTexWave', {'bands_direction': 'DIAGONAL'}, Scale=60); tm.t.links.new(tm.coord(), w.inputs['Vector']); tm.set('Normal', tm.bump(w.outputs['Fac'], .25, .004))
    cu.materials.append(tm.m)
    return o
# ---- ground ----------------------------------------------------------------
def fractal(x, y, seed, octaves=((.7, 1), (1.9, .5), (5, .22), (13, .10))):
    g = np.random.default_rng(seed); out = 0
    for f, a in octaves:
        for _ in range(5):
            th = g.uniform(0, 6.28); ph = g.uniform(0, 6.28); k = f*g.uniform(.7, 1.4)
            out = out + a*np.sin((x*math.cos(th)+y*math.sin(th))*k*2 + ph + .8*np.sin(y*k*.7+ph))/5
    return out
def clay_mat():
    m = Mat('clay', Roughness=.93, Specular_IOR_Level=.18); n1 = m.noise(1.1, 8, .62); n2 = m.noise(22, 5, .7); n3 = m.noise(140, 2, .6)
    c = m.mix(n1, lin('#4d2a1e'), lin('#7d4836')); c = m.mix(m.ramp(n2, [(.42, (0, 0, 0, 1)), (.62, (.6, .6, .6, 1))]), c, lin('#94604a'))
    ch = m.attr('chalk'); grit = m.math('ADD', ch, m.math('MULTIPLY', m.math('SUBTRACT', n2, .5), .9)); k = m.ramp(grit, [(.40, (0, 0, 0, 1)), (.60, (1, 1, 1, 1))])
    c = m.mix(k, c, m.mix(n2, lin('#cfcac0'), lin('#fbfaf5'))); m.set('Base Color', c); m.set('Normal', m.bump(n3, .5, .012, m.bump(n2, .55, .03)))
    return m.m
def ground(chalk=None, height=lambda x, y: 0*x, x=(-7, 7), y=(-7, 16), n=(620, 820), rough=.045, seed=3):
    """chalk(x, y) -> 0..1 how much chalk lies there; height(x, y) adds shape."""
    mat = clay_mat(); u = np.linspace(-1, 1, n[0]); gx = np.sign(u)*(abs(u)**1.5)*(x[1]-x[0])/2+(x[0]+x[1])/2; v = np.linspace(0, 1, n[1]); gy = y[0]+(y[1]-y[0])*v**1.25
    X, Y = np.meshgrid(gx, gy); C = chalk(X, Y) if chalk else X*0
    Z = fractal(X, Y, seed)*rough + rng.normal(0, rough*.09, X.shape) + height(X, Y) + C*.022*(1+.5*fractal(X*3, Y*3, 9))
    flat = np.clip((np.abs(X)-x[1]*.8)/(x[1]*.2), 0, 1); Z = Z*(1-flat)
    V = np.stack([X, Y, Z], -1).reshape(-1, 3); i = np.arange(n[0]*n[1]).reshape(n[1], n[0]); F = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    o = mesh('ground', V, F, mat); attr(o, 'chalk', C.ravel())
    far = mesh('far', [[-400, -60, -.12], [400, -60, -.12], [400, 90, -.12], [-400, 90, -.12]], [[0, 1, 2, 3]], mat); attr(far, 'chalk', [0]*4)
    def at(px, py): return float(fractal(np.array([px]), np.array([py]), seed)[0]*rough + height(np.array([px]), np.array([py]))[0])
    o['at'] = 0; ground.at = at
    # loose bits of clay, and chalk where the line is
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1); base = np.array([w.co for w in bm.verts]); tri = np.array([[w.index for w in p.verts] for p in bm.faces]); bm.free()
    def scatter(name, px, py, r, mat):
        k = len(px); P = base[None]*(r[:, None, None]*rng.uniform(.55, 1.25, (k, len(base), 1))); P = P*rng.uniform(.6, 1.2, (k, 1, 3))
        z = fractal(px, py, seed)*rough+height(px, py); P = P + np.stack([px, py, z+r*.25], -1)[:, None]
        mesh(name, P.reshape(-1, 3), (tri[None]+np.arange(k)[:, None, None]*len(base)).reshape(-1, 3), mat)
    k = 26000; px = rng.normal(0, 2.2, k); py = rng.uniform(y[0], 8, k); r = np.exp(rng.normal(-4.4, .55, k)); r = np.minimum(r, .055)
    m = Mat('bits', Roughness=.95, Specular_IOR_Level=.15); m.set('Base Color', m.mix(m.noise(3, 2), lin('#472418'), lin('#8a5642'))); keep = np.hypot(px, py) > .3; scatter('bits', px[keep], py[keep], r[keep], m.m)
    if chalk:
        k = 60000; px = rng.uniform(-6, 6, k); py = rng.uniform(y[0], 9, k); c = chalk(px, py); keep = rng.uniform(0, 1, k) < np.clip(c, 0, 1)*.8+.004; px, py = px[keep], py[keep]; r = np.minimum(np.exp(rng.normal(-4.7, .5, len(px))), .04)
        scatter('chalk-bits', px, py, r, Mat('chalk', Base_Color=lin('#f4f2ea'), Roughness=.95).m)
    return o
# ---- the ballpark behind ---------------------------------------------------
def emit(name, color, k):
    m = Mat(name, Base_Color=(0, 0, 0, 1)); m.set('Emission Color', color); m.set('Emission Strength', k); return m.m
def park(lights=True, wall_y=640, glow=1., power=1.):
    s = bpy.context.scene; w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True; t = w.node_tree; bg = next(n for n in t.nodes if n.type == 'BACKGROUND')
    tc = t.nodes.new('ShaderNodeTexCoord'); sep = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(tc.outputs['Generated'], sep.inputs[0]); r = t.nodes.new('ShaderNodeValToRGB'); t.links.new(sep.outputs['Z'], r.inputs[0])
    e = r.color_ramp.elements
    for p, c in [(.0, '#e0a071'), (.035, '#b98a72'), (.10, '#54706f'), (.24, '#123f42'), (.6, '#06201f')]:
        x = e.new(p); x.color = lin(c)
    e.remove(e[0]); e.remove(e[-1]) if e[-1].position == 1 else None
    t.links.new(r.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = .55*glow
    grass = Mat('grass', Roughness=.9); grass.set('Emission Color', lin('#12472f')); grass.set('Emission Strength', .10); grass.set('Base Color', grass.mix(grass.noise(.12, 3), lin('#12472f'), lin('#1f6a44'))); mesh('grass', [[-900, 90, -.1], [900, 90, -.1], [900, 700, -.1], [-900, 700, -.1]], [[0, 1, 2, 3]], grass.m)
    wall = Mat('wall', Base_Color=lin('#0f4a35'), Roughness=.6); wall.set('Emission Color', lin('#0f4a35')); wall.set('Emission Strength', .16); mesh('wall', [[-900, wall_y, 0], [900, wall_y, 0], [900, wall_y, 26], [-900, wall_y, 26]], [[0, 1, 2, 3]], wall.m)
    mesh('cap', [[-900, wall_y-.5, 26], [900, wall_y-.5, 26], [900, wall_y-.5, 27.6], [-900, wall_y-.5, 27.6]], [[0, 1, 2, 3]], emit('cap', lin('#c9da3a'), .20))
    g = np.random.default_rng(5); tr = Mat('trees', Base_Color=lin('#0a2a20'), Roughness=1).m
    tx = np.linspace(-900, 900, 150); tz = 30+9*np.abs(np.sin(tx*.021))+g.uniform(0, 8, 150)
    V = np.concatenate([np.stack([tx, 0*tx+wall_y+60, 0*tx], -1), np.stack([tx, 0*tx+wall_y+60, tz], -1)]); F = [[i, i+1, 151+i, 150+i] for i in range(149)]; mesh('trees', V, F, tr, False)
    if lights:
        lamp = emit('lamp', lin('#ffe3b0'), 42*power)
        import bmesh
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=2.2); base = np.array([v.co for v in bm.verts]); tri = np.array([[v.index for v in p.verts] for p in bm.faces]); bm.free()
        P = []
        for cx, cz in lights:
            for i in range(3):
                for j in range(2): P.append((cx+(i-1)*20+(j-.5)*6, wall_y+40, cz+(j-.5)*20+(i-1)*1.5))
        P = np.array(P); mesh('lamps', (base[None]+P[:, None]).reshape(-1, 3), (tri[None]+np.arange(len(P))[:, None, None]*len(base)).reshape(-1, 3), lamp)
def area(at, to, size, power, color='#ffffff', name='light'):
    d = bpy.data.lights.new(name, 'AREA'); d.shape = 'DISK'; d.size = size; d.energy = power; d.color = lin(color)[:3]; o = link(bpy.data.objects.new(name, d)); o.location = at
    o.rotation_euler = (Vector(to)-Vector(at)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; return o
def camera(at, to, width, focus=None, fstop=.2, roll=0):
    """width: how much is seen across at the point looked at."""
    c = bpy.data.cameras.new('cam'); o = link(bpy.data.objects.new('cam', c)); bpy.context.scene.camera = o; c.sensor_fit = 'HORIZONTAL'; c.clip_end = 3000; c.clip_start = .01
    aim(o, at, to, width, focus, fstop, roll); return o
def aim(o, at, to, width, focus=None, fstop=None, roll=0):
    o.location = at; d = Vector(to)-Vector(at); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('-Z', 'Y') @ Quaternion((0, 0, 1), roll); o.data.angle = 2*math.atan(width/2/d.length)
    if fstop: o.data.dof.use_dof = True; o.data.dof.aperture_fstop = fstop
    o.data.dof.focus_distance = focus if focus else d.length
def shoot(path, frame=None):
    s = bpy.context.scene; s.render.image_settings.file_format = 'PNG'; s.render.filepath = path
    if frame is not None: s.frame_set(frame)
    bpy.ops.render.render(write_still=True)

def grade(src, dst, w=None, bloom=.55, vig=.35, grain=.012, lift=(.004,.016,.014), quality=None, seed=0):
    """Bloom around the lights, a cool lift in the shadows, darker corners, fine grain."""
    from PIL import Image, ImageFilter
    im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(np.float32)/255; H, W = a.shape[:2]
    hi = np.clip(a-.78, 0, 1)*2.2; hi[..., 2] *= .9; b = Image.fromarray((np.clip(hi, 0, 1)*255).astype(np.uint8)); glow = 0
    for r, k in ((W/90, .5), (W/28, .35), (W/9, .3)): glow = glow + np.asarray(b.filter(ImageFilter.GaussianBlur(r))).astype(np.float32)/255*k
    a = 1-(1-a)*(1-np.clip(glow*bloom, 0, 1)); a = a + np.array(lift)*(1-a)**4
    y, x = np.mgrid[0:H, 0:W]; d = np.hypot((x/W-.5)*1.15, (y/H-.5)*1.0); a *= (1-vig*np.clip(d-.25, 0, 1)*1.6)[..., None]
    a += np.random.default_rng(seed).normal(0, grain, (H, W, 1))
    im = Image.fromarray((np.clip(a, 0, 1)*255+.5).astype(np.uint8)); im.save(dst, **({'quality': quality} if quality else {})); return im
