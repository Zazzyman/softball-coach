import sys, os, time
from kit import *
from mathutils import Euler
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', '')
FPS = 24
FINAL = Euler((1.76, 3.05, 6.16)).to_quaternion()
LIGHTS = [(-66, 62), (62, 74)]
CAM = dict(at=(0.25, -7.2, 1.15), to=(0.02, 0, .42), width=2.15, focus=6.85, fstop=.46)
def chalk(x, y):
    c = -.78+.035*y; d = np.abs(x-c)+.05*fractal(x*2, y*2, 21); return np.clip((.5-d)/.10, 0, 1)
ez = lambda u: (lambda v: v*v*(3-2*v))(min(1, max(0, u)))
def key(o, f, **k):
    for n, v in k.items(): setattr(o, n, v); o.keyframe_insert(n, frame=f)
def linear():
    for a in bpy.data.actions:
        for layer in a.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for c in bag.fcurves:
                        for p in c.keyframe_points: p.interpolation = 'LINEAR'
def lit(fill=330):
    return (area((-7, 9, 9), (0, 0, .4), 3, 2600, '#fff0d2', 'rim'), area((8, 5, 7), (0, 0, .4), 3, 1100, '#ffe2b8', 'rim2'), area((-4, -7, 6), (0, 0, .3), 6, fill, '#cfe6e2', 'fill'))
ICO = None
class Bits:
    """Grains thrown up from a point. Rebuilt for every frame, stretched along their way."""
    def __init__(s, at, n, speed, spread, mat, size=.012, up=(0, 0, 1), drag=2.2, g=6., seed=1, floor=None):
        global ICO
        import bmesh
        if ICO is None:
            bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1); ICO = (np.array([v.co for v in bm.verts]), np.array([[v.index for v in p.verts] for p in bm.faces])); bm.free()
        r = np.random.default_rng(seed); d = r.normal(0, 1, (n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; d = d*spread+np.array(up); s.v = d*speed*np.exp(r.normal(-.35, .6, n))[:, None]
        s.p0 = np.array(at)+r.normal(0, .06, (n, 3)); s.r = np.minimum(np.exp(r.normal(math.log(size), .55, n)), size*4); s.drag, s.g, s.floor = drag, g, floor
        s.base = ICO[0][None]*r.uniform(.6, 1.3, (n, len(ICO[0]), 1)); s.o = mesh('bits', np.zeros((n*len(ICO[0]), 3)), (ICO[1][None]+np.arange(n)[:, None, None]*len(ICO[0])).reshape(-1, 3), mat); s.n = n
    def at(s, t):
        k = s.drag; e = (1-math.exp(-k*max(t, 0)))/k; p = s.p0+s.v*e+np.array([0, 0, -.5*s.g*max(t, 0)**2]); vel = s.v*math.exp(-k*max(t, 0))+np.array([0, 0, -s.g*max(t, 0)])
        if s.floor is not None:
            low = p[:, 2] < s.floor; p[low, 2] = s.floor; vel[low] = 0
            if low.any(): # where it came down is where it stays
                tl = np.linspace(0, max(t, 1e-3), 40); zz = s.p0[low, 2][:, None]+s.v[low, 2][:, None]*(1-np.exp(-k*tl))/k-.5*s.g*tl**2; hit = tl[np.argmax((zz < s.floor) & (tl > .02), axis=1)]; ee = (1-np.exp(-k*hit))/k; p[low, :2] = s.p0[low, :2]+s.v[low, :2]*ee[:, None]
        return p, vel
    def set(s, t, shutter):
        p, vel = s.at(t); r = s.r*(1 if t > 0 else 0); n = np.linalg.norm(vel, axis=1); u = vel/np.maximum(n, 1e-6)[:, None]; stretch = np.minimum(n*shutter*.5, .5)
        b = s.base*r[:, None, None]; along = (b*u[:, None]).sum(-1, keepdims=True); P = b+u[:, None]*np.sign(along)*stretch[:, None, None]*(r > 0)[:, None, None]+p[:, None]
        s.o.data.vertices.foreach_set('co', P.astype(np.float32).ravel()); s.o.data.update()
def project(cam, P):
    s = bpy.context.scene; W, H = s.render.resolution_x, s.render.resolution_y; M = np.array(cam.matrix_world.inverted()); q = np.c_[P, np.ones(len(P))]@M.T; f = .5*W/math.tan(cam.data.angle/2); z = -q[:, 2]
    return np.stack([W/2+f*q[:, 0]/z, H/2-f*q[:, 1]/z], -1), f/z, z
def haze(path, cam, puffs, colour):
    """Soft dust, added to the picture: puffs = [(position, radius, strength)]."""
    from PIL import Image
    if not puffs: return
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)/255; H, W = im.shape[:2]; k = 4; h, w = H//k, W//k; acc = np.zeros((h, w), np.float32); y, x = np.mgrid[0:h, 0:w]
    P = np.array([p for p, *_ in puffs]); xy, sc, z = project(cam, P)
    for (px, py), s, d, (_, r, a) in zip(xy/k, sc/k, z, puffs):
        rr = r*s
        if d < .3 or a <= 0 or px < -3*rr or px > w+3*rr or py < -3*rr or py > h+3*rr: continue
        x0, x1, y0, y1 = max(0, int(px-3*rr)), min(w, int(px+3*rr)+1), max(0, int(py-3*rr)), min(h, int(py+3*rr)+1)
        if x1 <= x0 or y1 <= y0: continue
        acc[y0:y1, x0:x1] += a*np.exp(-((x[y0:y1, x0:x1]-px)**2+(y[y0:y1, x0:x1]-py)**2)/(2*rr*rr))
    g = np.random.default_rng(77); n = np.zeros((h, w), np.float32)
    for sz, wt in ((9, .5), (20, .3), (44, .2)): n += wt*np.asarray(Image.fromarray(g.uniform(0, 1, (max(2, sz*h//w), sz)).astype(np.float32)).resize((w, h), Image.BICUBIC))
    al = 1-np.exp(-acc*np.clip((n-.22)*2.6, 0, 2.4)); al = np.asarray(Image.fromarray(al).resize((W, H), Image.BICUBIC))[..., None]; c = np.array(lin(colour)[:3])**(1/2.2); im = im*(1-al)+c*al
    Image.fromarray((np.clip(im, 0, 1)*255).astype(np.uint8)).save(path)
def puffs(b, t, n, r0, grow, a0, fade):
    if t <= 0: return []
    p, _ = b.at(t); r = np.random.default_rng(9); m = r.uniform(.35, .8, n)[:, None]; q = b.p0[:n]+(p[:n]-b.p0[:n])*m; q[:, 2] = q[:, 2] if b.floor is None else np.maximum(q[:, 2], b.floor+.05)
    return [(q[i], (r0+grow*(1-math.exp(-3*t)))*r.uniform(.5, 1.5), a0*math.exp(-t*fade)*min(1, t*14)) for i in range(n)]
def flicker(f, on):  # a bank of lights coming on: a blink, then full
    t = (f-on)/FPS
    return 0 if t < 0 else .7 if t < .045 else .12 if t < .09 else min(1.12, .55+t*3.2) if t < .2 else 1+.12*math.exp(-(t-.2)*8)

def macro(s):
    N = 36; park(LIGHTS, glow=.12); b = ball(dirt=.0); b.rotation_mode = 'QUATERNION'; b.location = (0, 0, 60)
    a = area((-3.2, 2.6, 62.6), (0, 0, 60), .9, 1, '#fff0d2'); c = area((3.6, 1.6, 61), (0, 0, 60), .9, 1, '#ffe2b8'); d = area((-1.5, -4, 61.5), (0, 0, 60), 2.5, 1, '#cfe6e2')
    cam = camera((0, -3, 60), (0, 0, 60), 1, fstop=.5); lamp = next(n for n in bpy.data.materials['lamp'].node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength']; bg = next(n for n in s.world.node_tree.nodes if n.type == 'BACKGROUND').inputs[1]
    leather = next(n for n in bpy.data.materials['leather'].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    ax = Vector((.35, .1, 1)).normalized(); q0 = Euler((.39, 4.03, 5.35)).to_quaternion()
    def set(f):
        u = f/N; L, Rr = flicker(f, 2), flicker(f, 7); full = flicker(f, 12); key(b, f, rotation_quaternion=Quaternion(ax, -.95+1.5*u) @ q0)
        glowk = leather.inputs['Emission Strength']; glowk.default_value = .05*full; glowk.keyframe_insert('default_value', frame=f)
        for lt, e in ((a, 300*L), (c, 210*Rr), (d, 62*full)): lt.data.energy = e; lt.data.keyframe_insert('energy', frame=f)
        lamp.default_value = 30*(L*.5+Rr*.5); lamp.keyframe_insert('default_value', frame=f); bg.default_value = .16*full; bg.keyframe_insert('default_value', frame=f)
        z = ez(u); aim(cam, (-.62+.42*z, -3.1+.35*z, 59.66+.08*z), (-.16+.02*z, 0, 60.10-.03*z), .86-.18*z, 2.62-.30*z, .62); [cam.keyframe_insert(n, frame=f) for n in ('location', 'rotation_quaternion')]; cam.data.keyframe_insert('dof.focus_distance', frame=f)
    return N, set, None, cam

def bat():
    zz = [0, .0, .10, .20, .28, .42, 1.2, 3.3, 4.4, 5.4, 6.2, 7.0, 8.15, 8.32, 8.40, 8.40]; rr = [0, .22, .25, .24, .19, .128, .124, .130, .158, .222, .268, .285, .285, .262, .18, 0]
    k = 96; Z = np.interp(np.linspace(0, 1, 260), np.linspace(0, 1, len(zz)), zz); Rr = np.interp(np.linspace(0, 1, 260), np.linspace(0, 1, len(rr)), rr); th = np.linspace(0, 2*math.pi, k, endpoint=False)
    for _ in range(4): Rr[3:-3] = (Rr[2:-4]+Rr[3:-3]*2+Rr[4:-2])/4
    V = np.stack([Rr[:, None]*np.cos(th), Rr[:, None]*np.sin(th), np.repeat(Z[:, None], k, 1)], -1).reshape(-1, 3); i = np.arange(260*k).reshape(260, k); j = np.roll(i, -1, 1); F = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)
    m = Mat('bat', Roughness=.22, Coat_Weight=.9, Coat_Roughness=.06, Metallic=.25); o = mesh('bat', V, F, m.m); attr(o, 'z', V[:, 2]); z = m.math('DIVIDE', m.attr('z'), 8.4)
    ink, pearl, red, ylw = lin('#0c2f26'), lin('#f1f2ec'), lin('#c8102e'), lin('#dff02a')
    n = m.node('ShaderNodeValToRGB', Fac=z); n.color_ramp.interpolation = 'CONSTANT'; e = n.color_ramp.elements
    stops = [(0, ink), (.045, lin('#17181a')), (.40, red), (.407, pearl), (.70, ink), (.705, pearl), (.715, ylw), (.735, pearl), (.745, ink), (.965, lin('#1a1c1b'))]
    while len(e) < len(stops): e.new(.5)
    for x, (p, c) in zip(e, stops): x.position = p; x.color = c
    m.set('Base Color', n.outputs['Color']); g = m.node('ShaderNodeTexWave', {'bands_direction': 'Z'}, Scale=2.6, Distortion=0.); m.t.links.new(m.coord(), g.inputs['Vector']); grip = m.math('MULTIPLY', m.math('LESS_THAN', z, .40), 1.); m.set('Roughness', m.math('ADD', .2, m.math('MULTIPLY', grip, .5))); m.set('Normal', m.bump(m.math('MULTIPLY', g.outputs['Fac'], grip), .5, .03))
    return o
def contact(s):
    N = 31; park(LIGHTS, glow=.8); b = ball(dirt=.2); b.rotation_mode = 'QUATERNION'; B = bat(); B.rotation_mode = 'QUATERNION'; H = 14.; C = Vector((-.28, 0, H)); pivot = Vector((2.9, 1.0, H-6.6))
    rest = (C+Vector((R+.24, .12, 0))-pivot); a0 = math.atan2(-rest.x, rest.z); lt = area((-5, 5, H+6), (0, 0, H), 3, 1500, '#fff0d2'), area((6, 4, H+3), (0, 0, H), 2.5, 900, '#ffe2b8'), area((-3, -7, H+3), (0, 0, H), 5, 420, '#cfe6e2'); cam = camera((-1, -8, H), (0, 0, H), 4, fstop=.8)
    dust = Bits(C+Vector((.42, -.05, 0)), 1500, 9.5, 1., Mat('dust', Base_Color=lin('#f0ece0'), Roughness=.95).m, size=.011, up=(-.5, -.25, .25), drag=4.2, g=2.); chips = Bits(C+Vector((.42, 0, 0)), 260, 7, 1., Mat('chips', Base_Color=lin('#8a5642'), Roughness=.95).m, size=.02, up=(-.3, 0, .3), drag=3, g=5, seed=4)
    hit = 12
    def clock(f):  # seconds of the hit itself: fast, then nearly still at contact, then fast again
        x = f-hit
        if x < 0: return x*.0105 if x > -4 else -.042+(x+4)*.021
        return .0022*x if x < 9 else .0198+.0045*(x-9)+.0011*(x-9)**2
    EYE = Vector((-1.15, -7.9, H-2.1)); END = EYE+Vector((.16, .66, .16))
    def set(f):
        t = clock(f); ang = a0 - (-1)*0 + ( -t*9.5 if t < 0 else -t*5.5 ); key(B, f, location=pivot, rotation_quaternion=(Quaternion((0, -1, 0), a0 - t*(-9.5 if t < 0 else -5.5)) @ Quaternion((1, 0, 0), .15)))
        if t < 0: p = C+Vector((-1, -.18, .10))*(-t*46); sq = 1
        else:
            u = max(0, f-hit)/(N-1-hit); u = .10*u+.90*u**3.2; p = C+(END-C)*u; sq = 1-.17*math.exp(-t/.008)
        d = Quaternion(Vector((.2, 1, .15)).normalized(), 2.0-t*26); key(b, f, location=p, rotation_quaternion=d @ Euler((3.21, 5.97, .91)).to_quaternion()); key(b, f, scale=(1, 1, 1)) if t < 0 else None
        w = 1+.10*(1-sq)/.17; key(b, f, scale=(1-(1-sq)*.55, w, w))
        tr = max(0, f-hit)/FPS; sh = .5/FPS*.6; dust.set(tr*.55, sh); chips.set(tr*.55, sh); shake = .05*math.exp(-tr*7) if f >= hit else 0
        aim(cam, (EYE.x-.2+.2*f/N, EYE.y-.4+.4*f/N, EYE.z), (-.10+shake*math.sin(f*2.3), 0, H+.02+shake*math.cos(f*3.1)), 3.3-.35*ez(f/N), max(.5, (p-cam.location).length-.4), .75, .04); [cam.keyframe_insert(n, frame=f) for n in ('location', 'rotation_quaternion')]; cam.data.keyframe_insert('lens', frame=f); cam.data.keyframe_insert('dof.focus_distance', frame=f)
    def after(f, path):
        tr = max(0, f-hit)/FPS; haze(path, cam, puffs(dust, tr*.55, 90, .10, .75, .055, 2.6), '#d9d2c2')
    return N, set, after, cam

def path(t):
    T = .35; V = 5.8; y = 4.2+V*(T-t) if t < T else 4.2*(1-min(1, (t-T)/1.45))**2
    z = 2.4*(1-(t/T)**2) if t < T else .50*(1-((t-.56)/.21)**2) if t < .77 else .10*(1-((t-.875)/.105)**2) if t < .98 else 0
    return Vector((.22*y, y, R+max(0, z)))
def rest(s):
    N = 52; park(LIGHTS); ground(chalk); b = ball(dirt=.55); b.rotation_mode = 'QUATERNION'; lit(); cam = camera(**CAM); g0 = ground.at(0, 0)-.012
    d = Vector((-.22, -1, 0)).normalized(); axis = Vector((0, 0, 1)).cross(d); at1 = path(.35); at2 = path(.77)
    m = Mat('spray', Base_Color=lin('#8a5642'), Roughness=.95).m; one = Bits((at1.x, at1.y, .05), 1500, 4.2, .75, m, size=.017, up=(-.1, -.35, .75), drag=1.6, g=9, floor=.02); two = Bits((at2.x, at2.y, .05), 500, 2.2, .7, m, size=.014, up=(-.1, -.3, .7), drag=1.6, g=9, floor=.02, seed=2)
    def set(f):
        t = f/FPS; p = path(t); left = math.hypot(p.x, p.y); gz = ground.at(p.x, p.y)-.012 if t >= .98 else g0*0
        key(b, f, location=(p.x, p.y, p.z+gz), rotation_quaternion=Quaternion(axis, -left/R) @ FINAL); one.set(t-.35, .02); two.set(t-.77, .02)
        u = 1-(1-min(1, t/1.9))**3; aim(cam, (.25+.25*(1-u), -7.2-.7*(1-u), 1.15+.55*(1-u)), (.02+.1*(1-u), 0, .42+.35*(1-u)), 2.15+.55*(1-u), 6.85+(1-u)*.7+p.y*.75, .46); [cam.keyframe_insert(n, frame=f) for n in ('location', 'rotation_quaternion')]; cam.data.keyframe_insert('lens', frame=f); cam.data.keyframe_insert('dof.focus_distance', frame=f)
    def after(f, path_):
        t = f/FPS; haze(path_, cam, puffs(one, t-.35, 70, .10, .55, .06, 2.1)+puffs(two, t-.77, 40, .08, .35, .04, 2.4), '#9a6a52')
    return N, set, after, cam
SHOTS = dict(macro=macro, contact=contact, rest=rest)
if __name__ == '__main__':
    name, scale, every, spp = sys.argv[1], float(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]); only = [int(x) for x in sys.argv[5].split(',')] if len(sys.argv) > 5 else None
    s = reset(int(720*scale)//2*2, int(1560*scale)//2*2, spp); s.render.fps = FPS; s.render.use_motion_blur = True; s.render.motion_blur_shutter = .5
    N, set_, after, cam = SHOTS[name](s); out = f'{D}{name}{"" if scale > .7 else "-p"}/'; os.makedirs(out, exist_ok=True)
    for f in range(-1, N+1): set_(f)
    linear(); t = time.time(); frames = only or list(range(0, N, every))
    for f in frames:
        p = f'{out}{f:03d}.png'
        if not only and scale > .7 and os.path.exists(p.replace('.png', '.done')): continue
        s.frame_set(f); set_(f); shoot(p, f)
        if after: after(f, p)
        grade(p, p, seed=f, grain=.007, bloom=.7); open(p.replace('.png', '.done'), 'w').close() if scale > .7 else None
    print(name, 'frames', len(frames), 'sec each', round((time.time()-t)/len(frames), 1))
