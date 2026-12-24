# The app's example player. player.py <hitting|pitching> <height px> <spp> [frame,frame,..]   1 unit = 1 m
from kit import *
import json, os, sys, time
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', '')
V3 = lambda p: np.array([p[0], p[2], p[1]], float)      # model x, y up, z away -> x, y away, z up
nrm = lambda v: v/(np.linalg.norm(v)+1e-9)
SEG = 40
def rings(path, ru, rv, U, sq=2.0):
    """Skin over a path: ru along U, rv across it; the ends close round."""
    path = np.asarray(path, float); n = len(path); out = []
    T = np.gradient(path, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]+1e-9
    a = np.linspace(0, 2*math.pi, SEG, endpoint=False); c, s = np.cos(a), np.sin(a)
    k = (np.abs(c)**sq+np.abs(s)**sq)**(-1/sq)
    for i in range(n):
        u = np.asarray(U if np.ndim(U) == 1 else U[i], float); u = nrm(u-T[i]*np.dot(u, T[i])); v = np.cross(T[i], u)
        out.append(path[i]+(u[None]*(c*k)[:, None]*ru[i]+v[None]*(s*k)[:, None]*rv[i]))
    return np.array(out), T
def loft(name, path, ru, rv=None, U=(0, 1, 0), mat=None, cap=(1, 1), sq=2.0, fine=4):
    rv = ru if rv is None else rv; path = np.asarray(path, float)
    # smooth in between the given rings
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]; t = t/t[-1]; tt = np.unique(np.concatenate([np.linspace(t[i], t[i+1], fine+1) for i in range(len(t)-1)]))
    def sm(v):
        v = np.asarray(v, float); m = np.gradient(v, t, axis=0); o = []
        for x in tt:
            i = min(max(np.searchsorted(t, x)-1, 0), len(t)-2); h = t[i+1]-t[i]; u = (x-t[i])/h
            o.append((2*u**3-3*u**2+1)*v[i]+(u**3-2*u**2+u)*h*m[i]+(-2*u**3+3*u**2)*v[i+1]+(u**3-u**2)*h*m[i+1])
        return np.array(o)
    P, a, b = sm(path), np.maximum(sm(ru), .001), np.maximum(sm(rv), .001); Um = sm(U) if np.ndim(U) == 2 else np.asarray(U, float)
    # round ends
    k = 6; pre, post = [], []
    d0, d1 = nrm(P[0]-P[1]), nrm(P[-1]-P[-2])
    for j in range(k, 0, -1):
        q = j/k*math.pi/2*.985
        if cap[0]: pre.append((P[0]+d0*math.sin(q)*min(a[0], b[0])*cap[0], a[0]*math.cos(q), b[0]*math.cos(q), 0))
        if cap[1]: post.insert(0, (P[-1]+d1*math.sin(q)*min(a[-1], b[-1])*cap[1], a[-1]*math.cos(q), b[-1]*math.cos(q), -1))
    PP = np.array([p[0] for p in pre]+list(P)+[p[0] for p in post]); A = np.array([p[1] for p in pre]+list(a)+[p[1] for p in post]); B = np.array([p[2] for p in pre]+list(b)+[p[2] for p in post])
    if np.ndim(Um) == 2: Um = np.vstack([np.repeat(Um[:1], len(pre), 0), Um, np.repeat(Um[-1:], len(post), 0)])
    Q, _ = rings(PP, A, B, Um, sq); n = len(PP)
    F = [[i*SEG+j, i*SEG+(j+1) % SEG, (i+1)*SEG+(j+1) % SEG, (i+1)*SEG+j] for i in range(n-1) for j in range(SEG)]
    return mesh(name, Q.reshape(-1, 3), F, mat)
def blob(name, at, r, X, Z, mat, keep=None):
    """An ellipsoid with its own axes; keep(local xyz) -> bool cuts a part away."""
    X = nrm(np.asarray(X, float)); Z = np.asarray(Z, float); Z = nrm(Z-X*np.dot(X, Z)); Y = np.cross(Z, X)
    n, m = 56, 40; th = np.linspace(0, 2*math.pi, n, endpoint=False); ph = np.linspace(.001, math.pi-.001, m)
    L = np.stack([np.sin(ph)[:, None]*np.cos(th)[None], np.sin(ph)[:, None]*np.sin(th)[None], np.cos(ph)[:, None]*np.ones(n)[None]], -1).reshape(-1, 3)*np.asarray(r)
    F = np.array([[i*n+j, (i+1)*n+j, (i+1)*n+(j+1) % n, i*n+(j+1) % n] for i in range(m-1) for j in range(n)])
    if keep is not None: ok = keep(L[:, 0], L[:, 1], L[:, 2]); F = F[ok[F].all(1)]
    return mesh(name, np.asarray(at)+L[:, :1]*X+L[:, 1:2]*Y+L[:, 2:]*Z, F, mat)
def fuse(name, parts, mat, voxel=.0105, soft=7):
    """Several closed parts as one skin."""
    V, F, n = [], [], 0
    for o in parts:
        me = o.data; v = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', v); f = np.empty(len(me.polygons)*4, np.int32); me.loops.foreach_get('vertex_index', f); V.append(v.reshape(-1, 3)); F.append(f.reshape(-1, 4)+n); n += len(me.vertices); bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    o = mesh(name, np.concatenate(V), np.concatenate(F), mat); m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel; m.use_smooth_shade = True; k = o.modifiers.new('s', 'SMOOTH'); k.factor = .5; k.iterations = soft; return o
def mats():
    def cloth(n, c, d, rough=.82, folds=.35):
        m = Mat(n, Roughness=rough, Specular_IOR_Level=.25, Sheen_Weight=.25, Sheen_Roughness=.5); m.set('Base Color', m.mix(m.noise(3.2, 4), lin(c), lin(d))); m.set('Normal', m.bump(m.noise(5.5, 3, .5), folds, .035, m.bump(m.noise(240, 2), .05, .002))); return m.m
    M = dict(jersey=cloth('jersey', '#136146', '#1a7a58'), pants=cloth('pants', '#dfe5dd', '#f1f4ee'), sock=cloth('sock', '#12573f', '#187052', folds=.15))
    M['skin'] = Mat('skin', Base_Color=lin('#b57f5e'), Roughness=.48, Specular_IOR_Level=.4, Subsurface_Weight=.18, Subsurface_Radius=(.02, .008, .004)).m
    M['shell'] = Mat('shell', Base_Color=lin('#0f5a41'), Roughness=.18, Coat_Weight=.6, Coat_Roughness=.08).m
    M['trim'] = Mat('trim', Base_Color=lin('#dcee24'), Roughness=.4).m
    M['belt'] = Mat('belt', Base_Color=lin('#0a1512'), Roughness=.45).m
    M['shoe'] = Mat('shoe', Base_Color=lin('#0d1f1a'), Roughness=.35).m; M['sole'] = Mat('sole', Base_Color=lin('#eef2ea'), Roughness=.6).m
    M['hair'] = Mat('hair', Base_Color=lin('#3a2417'), Roughness=.5, Specular_IOR_Level=.5).m
    M['glove'] = Mat('glove', Base_Color=lin('#101c19'), Roughness=.55).m; M['mitt'] = Mat('mitt', Base_Color=lin('#7a4526'), Roughness=.5).m
    M['bat'] = Mat('bat', Base_Color=lin('#0a1d18'), Roughness=.16, Coat_Weight=.8, Coat_Roughness=.06).m; M['steel'] = Mat('steel', Base_Color=lin('#d3d9d4'), Metallic=.9, Roughness=.22).m; M['grip'] = Mat('grip', Base_Color=lin('#c8102e'), Roughness=.7).m
    b = Mat('ball', Roughness=.45, Emission_Strength=.35); b.set('Base Color', lin('#dcee24')); b.set('Emission Color', lin('#dcee24')); M['ball'] = b.m
    return M
def figure(M, J, move, bat=None, balls=()):
    j = {k: V3(v) for k, v in J.items()}; up = np.array([0, 0, 1.]); hit = move == 'hitting'
    hipC, shC = (j['hipL']+j['hipR'])/2, (j['shoulderL']+j['shoulderR'])/2; hu, su = nrm(j['hipL']-j['hipR']), nrm(j['shoulderL']-j['shoulderR']); spine = shC-hipC; L = np.linalg.norm(spine); sp = spine/L
    # torso: hips to neck, turning with both
    at = lambda s: hipC+sp*s*L; U = lambda s: nrm(hu*(1-s)+su*s)
    s1 = [-.16, -.06, .06, .19]; pants = [loft('pelvis', [at(s) for s in s1], [.120, .162, .162, .140], [.088, .116, .114, .098], np.array([U(max(0, s)) for s in s1]), None, (.5, .2), 2.2)]
    s2 = [.15, .20]; loft('belt', [at(s) for s in s2], [.150, .148], [.107, .106], np.array([U(s) for s in s2]), M['belt'], (0, 0), 2.3)
    s3 = [.20, .27, .42, .62, .80, .93, 1.03, 1.13]; top = [loft('jersey', [at(s) for s in s3], [.147, .146, .138, .150, .162, .158, .112, .058], [.106, .104, .100, .112, .114, .098, .076, .054], np.array([U(min(1, s)) for s in s3]), None, (.2, .2), 2.2)]
    head = j['earL']+up*.005; face = nrm(np.array([.92, -.38, -.06]) if hit else np.array([.97, -.24, -.05]))
    loft('neck', [shC+sp*.03, shC*.45+head*.55, head-up*.045-face*.014], [.058, .052, .054], None, su, M['skin'])
    # head, a hint of a face, hair
    fuse('head', [blob('head', head, (.100, .081, .116), face, up, None), blob('jaw', head+face*.034-up*.066, (.062, .056, .050), face, up, None), blob('nose', head+face*.100-up*.018, (.018, .012, .024), face, up, None)], M['skin'], .006, 5)
    side = nrm(np.cross(up, face)); hc = head+up*.012-face*.006
    if hit:
        blob('shell', hc, (.126, .107, .128), face, up, M['shell'], lambda x, y, z: z > .012-.075*np.clip((.05-x)/.12, 0, 1)-.02*(x < .02))
        for s in (-1, 1): blob('ear', hc+side*s*.090-up*.032-face*.004, (.040, .017, .052), face, up, M['shell'])
        blob('brim', hc+face*.132+up*.020, (.062, .080, .007), face-up*.10, up, M['shell'])
        blob('stripe', hc, (.1285, .1095, .1305), face, up, M['trim'], lambda x, y, z: (np.abs(y) < .010) & (z > .03))
    else:
        blob('hair', head-face*.018+up*.016, (.100, .0905, .113), face, up, M['hair']); blob('band', head-face*.010+up*.058, (.1035, .0915, .011), face-up*.10, up, M['trim'])
    b0 = head-face*(.112 if hit else .098)+up*(-.050 if hit else .030); loft('tail', [b0, b0-face*.055+up*.004, b0-face*.085-up*.075, b0-face*.070-up*.165, b0-face*.045-up*.235], [.017, .030, .032, .024, .006], [.014, .022, .024, .018, .005], side, M['hair']); blob('tie', b0-face*.008, (.016, .022, .022), face, up, M['trim'])
    # arms
    for s in 'LR':
        a, e, w = j['shoulder'+s], j['elbow'+s], j['wrist'+s]; ref = nrm(np.cross(e-a, w-a)+1e-6); fore = nrm(w-e)
        inn = a+nrm(shC-a)*.060+sp*.004; top.append(loft('sleeve'+s, [inn, a+nrm(shC-a)*.012, a+(e-a)*.30, a+(e-a)*.60], [.062, .063, .061, .060], None, ref, None, (.5, .12))); loft('cuff'+s, [a+(e-a)*.575, a+(e-a)*.625], [.0615, .0615], None, ref, M['trim'], (.1, .1))
        loft('arm'+s, [a+(e-a)*.45, a+(e-a)*.80, e], [.046, .041, .037], None, ref, M['skin']); loft('fore'+s, [e, e+(w-e)*.28, e+(w-e)*.70, w], [.037, .042, .033, .026], None, ref, M['skin'])
        glove = M['glove'] if hit else M['skin']
        if not hit: (loft('hand'+s, [w-fore*.01, w+fore*.045, w+fore*.105], [.028, .038, .026], [.023, .025, .018], ref, glove) if s == 'R' else blob('mitt', w+fore*.075, (.115, .062, .098), fore, np.array([0, -1, .2]), M['mitt']))
    fuse('top', top, M['jersey'])
    # legs
    for s in 'LR':
        h, k, a = j['hip'+s], j['knee'+s], j['ankle'+s]; ref = np.array([1., 0, 0]); o = nrm(h-hipC); toe = V3(J['toe'+s])-a; toe[2] = 0
        d = nrm(toe) if hit else nrm(np.array([.80, -.60, 0]))
        pants.append(loft('thigh'+s, [h-o*.036+up*.02, h-o*.016+(k-h)*.22, h+(k-h)*.62, k, k+(a-k)*.20, k+(a-k)*.46], [.080, .090, .076, .063, .065, .059], [.086, .096, .079, .064, .066, .059], ref, None, (.6, .1))); loft('sock'+s, [k+(a-k)*.36, k+(a-k)*.52, k+(a-k)*.80, a], [.053, .052, .038, .036], None, ref, M['sock'])
        g = a[2]-.08; lat = np.cross(up, d); c = a.copy(); c[2] = g
        loft('shoe'+s, [c-d*.050+up*.050, c-d*.005+up*.054, c+d*.070+up*.046, c+d*.140+up*.036, c+d*.180+up*.030], [.034, .040, .043, .046, .034], [.048, .054, .042, .030, .022], lat, M['shoe'], (.7, .8), 2.5)
        loft('sole'+s, [c-d*.056+up*.012, c+up*.012, c+d*.070+up*.012, c+d*.140+up*.012, c+d*.186+up*.012], [.035, .041, .044, .048, .036], [.012]*5, lat, M['sole'], (2.6, 2.6), 3.)
    fuse('pants', pants, M['pants'])
    # bat and hands on it
    if bat is not None:
        hands = (j['wristL']+j['wristR'])/2; tip = V3([bat[0], bat[1], 0]); flat = tip-hands; r = .84; gone = math.sqrt(max(0, r*r-flat[0]**2-flat[2]**2)); d = nrm(np.array([flat[0], gone*(-1 if bat[2] else 1), flat[2]]))
        P = lambda x: hands+d*x
        loft('grip', [P(-.085), P(.17)], [.0145, .0150], None, up+.1, M['grip'], (0, 0)); loft('knob', [P(-.100), P(-.088)], [.024, .024], None, up+.1, M['bat'], (.4, .4))
        loft('taper', [P(.17), P(.34), P(.46)], [.0150, .0205, .0275], None, up+.1, M['steel'], (0, 0)); loft('ring', [P(.455), P(.485)], [.0290, .0295], None, up+.1, M['trim'], (0, 0)); loft('barrel', [P(.48), P(.60), P(.765)], [.0290, .0300, .0295], None, up+.1, M['bat'], (0, .5))
        for s, x in (('R', .045), ('L', -.035)):
            w = j['wrist'+s]; e = j['elbow'+s]; n = nrm(e-w); q = P(x); blob('fist'+s, q+n*.010, (.046, .040, .036), d, n, M['glove']); loft('wrist'+s, [w+n*.055, w+n*.02, q+n*.02], [.031, .031, .030], None, d, M['glove'])
    for p in balls: blob('ball', p, (.0485,)*3, (1, 0, 0), up, M['ball'])
def clear():
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and not o.get('stay')]: me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
def stage(px, spp):
    s = reset(round(px*1.8), px, spp); s.render.film_transparent = True; s.render.image_settings.color_mode = 'RGBA'; s.view_settings.look = 'AgX - Medium High Contrast'; s.render.use_persistent_data = False
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; b = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); b.inputs[0].default_value = lin('#5d8f86'); b.inputs[1].default_value = .32
    k = math.tan(math.radians(11)); g = mesh('floor', [[-9, -4, -4*k], [9, -4, -4*k], [9, 6, 6*k], [-9, 6, 6*k]], [[0, 1, 2, 3]]); g.is_shadow_catcher = True; g['stay'] = 1
    area((-2.6, -4.2, 4.6), (.1, 0, .9), 1.3, 330, '#fff3dc'); area((3.4, 2.6, 3.4), (0, 0, 1.1), .8, 330, '#ffe3b8'); area((-3.0, 2.8, 3.0), (0, 0, 1.1), .8, 260, '#d6efe6'); area((1.5, -5, 1.0), (0, 0, .9), 3, 60, '#d9ece6')
    c = bpy.data.cameras.new('c'); o = link(bpy.data.objects.new('c', c)); s.camera = o; c.type = 'ORTHO'; H = 1/.42; c.ortho_scale = 1.8*H; c.clip_end = 100; o.location = (0, -20, H*(.95-.5)); o.rotation_euler = (math.pi/2, 0, 0)
def balls(move, f, T, frames):
    j = {k: V3(v) for k, v in f['j'].items()}; t = f['t']
    if move == 'pitching':
        r = min(frames, key=lambda q: abs(q['t']-T['release'])); hold = lambda q: V3(q['j']['wristR'])+nrm(V3(q['j']['wristR'])-V3(q['j']['elbowR']))*.105
        if t <= r['t']+1e-6: return [hold(f)]
        dt = t-r['t']; return [hold(r)+np.array([10.5*dt, 0, .25*dt-3*dt*dt])]
    c = min(frames, key=lambda q: abs(q['t']-T['contact'])); hands = (V3(c['j']['wristL'])+V3(c['j']['wristR']))/2; tip = V3([c['bat'][0], c['bat'][1], 0]); fl = tip-hands; d = nrm(np.array([fl[0], -math.sqrt(max(0, .84**2-fl[0]**2-fl[2]**2)), fl[2]])); hit = hands+d*.64+np.array([.075, 0, .01]); dt = t-c['t']
    return [hit+(np.array([-12.*dt, 0, -.35*dt]) if dt < 0 else np.array([17*dt, 0, 5.5*dt]))]
if __name__ == '__main__':
    move, px, spp = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); data = json.load(open(f'{D}{move}.json')); F = data['frames']; pick = [int(x) for x in sys.argv[4].split(',')] if len(sys.argv) > 4 else range(len(F)); full = px >= 640; out = f'{D}fig-{move}{"" if full else "-p"}/'; os.makedirs(out, exist_ok=True); stage(px, spp); M = mats(); t0 = time.time()
    for n in pick:
        p = f'{out}{n:03d}.png'
        if full and os.path.exists(p): continue
        clear(); figure(M, F[n]['j'], move, F[n]['bat'], [b for b in balls(move, F[n], data['times'], F) if abs(b[0]) < 2.4]); shoot(p+'.tmp.png'); os.replace(p+'.tmp.png', p)
    print(move, len(list(pick)), 'frames', round(time.time()-t0), 'sec')
