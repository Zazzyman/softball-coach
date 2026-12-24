# The medals for milestones: a coin in gold, silver and bronze, its face in
# green enamel with a softball's seams, and room in the middle for a number.
import math, os, sys, numpy as np, bpy
from kit import Mat, area, camera, lin, link, mesh, reset, shoot
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'out', ''); ART = os.path.join(HERE, '..', '..', 'art', '')
METAL = {'gold': ('#f0b840', '#ffe39a'), 'silver': ('#cdd4d8', '#f6f9fa'), 'bronze': ('#c0703a', '#eeaa74')}

def lathe(profile, mat, n=720, ridges=0, deep=0.):
    a = np.linspace(0, 2*math.pi, n, endpoint=False); V = []
    for r, z, k in profile:
        rr = r - k*deep*(.5+.5*np.cos(a*ridges)); V.append(np.stack([rr*np.cos(a), rr*np.sin(a), 0*a+z], -1))
    V = np.concatenate(V); m = len(profile); i = np.arange(m*n).reshape(m, n); j = np.roll(i, -1, 1)
    return mesh('ring', V, np.stack([i[1:], i[:-1], j[:-1], j[1:]], -1).reshape(-1, 4), mat)

def medal(kind, px=420, spp=96):
    s = reset(px, px, spp); s.render.film_transparent = True; s.view_settings.exposure = .25; dark, light = METAL[kind]
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; t = w.node_tree; bg = next(n for n in t.nodes if n.type == 'BACKGROUND')
    tc = t.nodes.new('ShaderNodeTexCoord'); sep = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(tc.outputs['Generated'], sep.inputs[0]); r = t.nodes.new('ShaderNodeValToRGB'); t.links.new(sep.outputs['Y'], r.inputs[0])
    e = r.color_ramp.elements; e[0].position = .42; e[0].color = lin('#0c2a22'); e[1].position = .75; e[1].color = lin('#fff3d8'); t.links.new(r.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.25
    m = Mat('metal', Metallic=1., Roughness=.2); m.set('Base Color', m.mix(m.noise(2.5, 3), lin(dark), lin(light))); m.set('Normal', m.bump(m.noise(60, 4), .05, .01))
    brushed = Mat('brushed', Metallic=1., Roughness=.34); brushed.set('Base Color', lin(dark)); brushed.set('Normal', brushed.bump(brushed.noise(90, 5), .12, .01))
    lathe([(.785, .02, 0), (.80, .075, 0), (.825, .095, 0), (.85, .075, 0), (.862, .06, 0)], m.m)
    lathe([(.862, .06, 0), (.915, .06, 0), (.925, .075, 0)], brushed.m)
    lathe([(.925, .075, 0), (.945, .115, 0), (.965, .118, .3), (.99, .09, 1), (1., .03, 1), (1., -.08, 1)], m.m, ridges=132, deep=.013)
    face = Mat('enamel', Roughness=.16, Specular_IOR_Level=.6, Coat_Weight=1., Coat_Roughness=.04)
    g = face.node('ShaderNodeTexGradient', {'gradient_type': 'SPHERICAL'}); face.t.links.new(face.coord(), g.inputs['Vector']); face.set('Base Color', face.ramp(g.outputs['Fac'], [(.15, lin('#020d09')), (.95, lin('#0b3d2c'))]))
    a = np.linspace(0, 2*math.pi, 200, endpoint=False); rr = np.linspace(0, .79, 24); V = np.stack([np.outer(rr, np.cos(a)), np.outer(rr, np.sin(a)), np.repeat((.034-.03*(rr/.79)**2)[:, None], 200, 1)], -1).reshape(-1, 3)
    i = np.arange(24*200).reshape(24, 200); j = np.roll(i, -1, 1); mesh('face', V, np.stack([i[:-1], i[1:], j[1:], j[:-1]], -1).reshape(-1, 4), face.m)
    # the seams, with their stitches, as on a ball seen from the front
    cu = bpy.data.curves.new('seams', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .0085; cu.bevel_resolution = 3; cu.use_fill_caps = True; cu.materials.append(m.m)
    def stroke(p):
        sp = cu.splines.new('POLY'); sp.points.add(len(p)-1)
        for b, q in zip(sp.points, p): b.co = (*q, 1)
    R, X = .80, 1.33; z = .034
    for side in (-1, 1):
        at = lambda u, k=0: (side*(X-(R+k)*math.cos(u)), (R+k)*math.sin(u), z)
        us = [u for u in np.linspace(-1.2, 1.2, 400) if math.hypot(*at(u)[:2]) < .765]; stroke([at(u) for u in us])
        for u in np.linspace(us[0]+.07, us[-1]-.07, 13): stroke([at(u+.045, .055), at(u, 0), at(u+.045, -.055)])
    link(bpy.data.objects.new('seams', cu))
    area((-2.6, 3.2, 4.2), (0, 0, 0), 2.4, 620, '#fff4dc'); area((3.2, -1.5, 2.6), (0, 0, 0), 1.6, 220, '#dff0ff'); area((0, 4.5, 1.2), (0, 0, 0), 2.8, 420, '#ffffff')
    camera((0, -.35, 7.5), (0, 0, 0), 2.06); shoot(f'{OUT}medal-{kind}.png')
    Image.open(f'{OUT}medal-{kind}.png').save(f'{ART}medal-{kind}.webp', quality=88, method=6)

if __name__ == '__main__':
    for kind in METAL: medal(kind)
