# The empty infield behind the example player: park.py <height px> <samples>
import sys
from film import *
def back(px, spp):
    s = reset(round(px*1.8), px, spp); park([(-118, 78), (34, 90), (166, 74)], power=.8); ground(None, x=(-16, 16), y=(-9, 34), rough=.03, n=(700, 900)); lit(200)
    d = bpy.data.lights.new('moon', 'SUN'); d.energy = 1.2; d.color = lin('#ffe9cf')[:3]; d.angle = .1; o = link(bpy.data.objects.new('moon', d)); o.rotation_euler = (math.radians(58), 0, math.radians(-25))
    area((0, -10, 26), (0, 6, 0), 16, 5200, '#ffeed6')
    camera((0, -34, 7.2), (0, 2, 6.25), 22, focus=33, fstop=.10); shoot(D+'park.png'); grade(D+'park.png', D+'park-g.png', grain=.004, bloom=.8)
back(int(sys.argv[1]), int(sys.argv[2]))
