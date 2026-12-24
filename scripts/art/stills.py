import sys
from film import *
import film
def box(name, at, size, mat, bevel=.04):
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x*size[0], v.co.y*size[1], v.co.z*size[2]))) for v in bm.verts]; bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=4, affect='EDGES', profile=.6); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); o = link(bpy.data.objects.new(name, me)); o.location = at; return o
def rubber_mat(name='rubber', scuff=.75):
    m = Mat(name, Roughness=.6, Specular_IOR_Level=.3); n = m.math('MULTIPLY', m.noise(1.3, 9, .7), m.noise(9, 5, .65)); m.set('Base Color', m.mix(m.ramp(n, [(.20, (0, 0, 0, 1)), (.44, (scuff,)*3+(1,))]), lin('#e9e7df'), lin('#8a5642'))); m.set('Normal', m.bump(m.noise(30, 4), .25, .01)); return m.m
def plate_mesh(at, turn, mat, k=1.):
    import bmesh
    w = 2.16*k; P = [(-w, 1.08*k+1.08*k), (w, 2.16*k), (w, 0), (0, -2.16*k), (-w, 0)]
    bm = bmesh.new(); vs = [bm.verts.new((x, y, 0)) for x, y in P]; f = bm.faces.new(vs); r = bmesh.ops.extrude_face_region(bm, geom=[f]); [setattr(v, 'co', v.co+Vector((0, 0, .16))) for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.bevel(bm, geom=list(bm.edges), offset=.045, segments=4, affect='EDGES'); me = bpy.data.meshes.new('plate'); bm.to_mesh(me); bm.free(); me.materials.append(mat); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); o = link(bpy.data.objects.new('plate', me)); o.location = at; o.rotation_euler = (0, 0, turn); return o
def size(w, h, spp): return reset(w, h, spp)
def hit(k=1.25, spp=56):
    size(int(720*k), int(1560*k), spp); park(LIGHTS); ground(chalk); b = ball(dirt=.55); b.rotation_mode = 'QUATERNION'; lit(); camera(**CAM); b.location = (0, 0, R+ground.at(0, 0)-.012); b.rotation_quaternion = FINAL; return 'hero-hit'
def pitch(k=1.25, spp=56):
    size(int(720*k), int(1560*k), spp); park([(-50, 70), (72, 60)])
    ground(lambda x, y: np.clip((.42-np.abs(np.hypot(x-.8, y+3)-14.5)-.05*fractal(x, y, 5))/.1, 0, 1)*.9, height=lambda x, y: .05*np.exp(-((y-.62)/.5)**2)*(np.abs(x) < 3.4)); lit()
    b = ball(dirt=.55); b.rotation_mode = 'QUATERNION'; b.location = (0, 0, R+ground.at(0, 0)-.012); b.rotation_quaternion = Euler((3.24, .73, 3.92)).to_quaternion()
    o = box('slab', (.55, 1.28, .10), (6.1, 1.5, .5), rubber_mat()); o.rotation_euler = (0, .012, -.10); camera(**CAM); return 'hero-pitch'
def kit(k=1., spp=56):
    size(int(1200*k), int(900*k), spp); park([(-95, 66), (40, 78), (140, 62)]); ground(lambda x, y: np.clip((.5-np.abs(x+3.9+.06*y)-.05*fractal(x*2, y*2, 2))/.1, 0, 1), x=(-9, 9)); lit(260)
    plate_mesh((1.0, 3.6, -.05), .35, rubber_mat('plate', .8)); b = ball(dirt=.6); b.location = (1.55, .15, R-.01); b.rotation_euler = (.39, 4.03, 5.35)
    B = film.bat(); d = Vector((-.93, .36, .018)).normalized(); B.rotation_mode = 'QUATERNION'; B.rotation_quaternion = d.to_track_quat('Z', 'Y'); B.location = Vector((5.3, -.95, .26)); camera((.2, -7.6, 1.5), (.35, .5, .72), 4.9, focus=7.3, fstop=.5); return 'kit'
def wide(k=1., spp=48, bat=True):
    size(int(1920*k), int(1080*k), spp); park([(-150, 74), (-20, 88), (112, 72), (236, 84)]); ground(lambda x, y: np.clip((.5-np.abs(x+3.2+.06*y)-.05*fractal(x*2, y*2, 2))/.1, 0, 1), x=(-10, 10)); lit(260)
    b = ball(dirt=.6); b.location = (1.75, .15, R-.01); b.rotation_euler = (.39, 4.03, 5.35)
    if bat:
        plate_mesh((1.2, 3.6, -.05), .35, rubber_mat('plate', .8)); B = film.bat(); d = Vector((-.93, .36, .018)).normalized(); B.rotation_mode = 'QUATERNION'; B.rotation_quaternion = d.to_track_quat('Z', 'Y'); B.location = Vector((5.5, -.95, .26))
    else: o = box('slab', (1.7, 1.28, .10), (6.1, 1.5, .5), rubber_mat()); o.rotation_euler = (0, .012, -.10)
    camera((.2, -7.6, 1.5), (.25, .5, .95), 6.5, focus=7.3, fstop=.5); return 'wide-hit' if bat else 'wide-pitch'
def widep(k=1., spp=48): return wide(k, spp, False)
def icon(k=1., spp=64):
    s = size(int(1024*k), int(1024*k), spp); w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = lin('#0e3b30'); b = ball(); b.rotation_euler = (3.72, 1.63, 5.27)
    m = Mat('bg', Roughness=1); m.set('Base Color', (0, 0, 0, 1)); g = m.node('ShaderNodeTexGradient', {'gradient_type': 'SPHERICAL'}); mp = m.node('ShaderNodeMapping'); m.t.links.new(m.coord(), mp.inputs['Vector']); mp.inputs['Scale'].default_value = (.62, .62, .62); m.t.links.new(mp.outputs[0], g.inputs['Vector']); m.set('Emission Color', m.ramp(g.outputs['Fac'], [(0, lin('#06241d')), (.9, lin('#1d6a53'))])); m.set('Emission Strength', 1.)
    o = mesh('back', [[-9, -9, 0], [9, -9, 0], [9, 9, 0], [-9, 9, 0]], [[0, 1, 2, 3]], m.m); o.location = (0, 3, 0); o.rotation_euler = (math.pi/2, 0, 0); area((-3, -2.6, 3.6), (0, 0, 0), 1.6, 420, '#fff6e2'); area((3, 1, -.6), (0, 0, 0), 1.4, 200, '#ffe2b8'); area((0, -5, -1), (0, 0, 0), 5, 90, '#cfe6e2'); camera((0, -7, 0), (0, 0, 0), 1.36, fstop=0); return 'icon'
def spin(n=24, px=144):
    s = size(px, px, 40); s.render.film_transparent = True; b = ball(detail=6); b.rotation_mode = 'QUATERNION'; area((-3, -2.6, 3.6), (0, 0, 0), 1.6, 420, '#fff6e2'); area((3, 1, -.6), (0, 0, 0), 1.4, 200, '#ffe2b8'); area((0, -5, -1), (0, 0, 0), 5, 110, '#dff0ec'); camera((0, -7, 0), (0, 0, 0), 1.07, fstop=0); s.render.image_settings.color_mode = 'RGBA'; os.makedirs(D+'spin', exist_ok=True); q = Euler((3.72, 1.63, 5.27)).to_quaternion(); ax = Vector((.25, .3, 1)).normalized()
    for i in range(n): b.rotation_quaternion = Quaternion(ax, -2*math.pi*i/n) @ q; shoot(f'{D}spin/{i:02d}.png')
if __name__ == '__main__':
    for a in sys.argv[1:]:
        name, _, k = a.partition(':'); t = time.time()
        if name == 'spin': spin()
        else:
            n = globals()[name](float(k)) if k else globals()[name](); sfx = '' if not k or float(k) >= 1 else '-p'; shoot(f'{D}{n}{sfx}.png')
            if name != 'icon': grade(f'{D}{n}{sfx}.png', f'{D}{n}{sfx}-g.png', grain=.006, bloom=.8)
        print(name, 'sec', round(time.time()-t))
