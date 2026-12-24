# Finished renders into the small files the app serves.
from PIL import Image, ImageDraw
import numpy as np, os, sys
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'out','')
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','')
def lift(im, gain=1.16, gamma=.94):
    a=np.asarray(im.convert('RGB'),float)/255
    a=np.clip(a*gain,0,None); a=a/(1+np.maximum(a-.82,0)*.9)  # soft shoulder
    return Image.fromarray((np.clip(a,0,1)**gamma*255+.5).astype('uint8'))
def web(src,dst,size,q=80):
    im=lift(Image.open(D+src)); im=im.resize(size,Image.LANCZOS) if size else im; im.save(OUT+dst,quality=q,method=6); print(dst,im.size,os.path.getsize(OUT+dst)//1024,'KB')
if __name__=='__main__':
    web('hero-hit-g.png','art/hit.webp',(900,1950),80)
    web('hero-pitch-g.png','art/pitch.webp',(900,1950),80)
    web('kit-g.png','art/kit.webp',(1080,810),78)
    web('wide-hit-g.png','art/hit-wide.webp',None,78)
    web('wide-pitch-g.png','art/pitch-wide.webp',None,78)
    ic=Image.open(D+'icon.png').convert('RGB')
    for s in (180,192,512): ic.resize((s,s),Image.LANCZOS).quantize(256,Image.Quantize.MEDIANCUT,dither=Image.Dither.FLOYDSTEINBERG).save(f'{OUT}icons/icon-{s}.png',optimize=True)
    # The ball alone, for the bar and the loader.
    n=24; px=144; strip=Image.new('RGBA',(px*n,px))
    for i in range(n): strip.paste(Image.open(f'{D}spin/{i:02d}.png').convert('RGBA'),(i*px,0))
    strip.save(OUT+'art/spin.webp',quality=82,method=6); print('spin',os.path.getsize(OUT+'art/spin.webp')//1024,'KB')
    ic.resize((228,228),Image.LANCZOS).save(OUT+'art/ball.webp',quality=86,method=6); print('ball',os.path.getsize(OUT+'art/ball.webp')//1024)
    print([ (s,os.path.getsize(f'{OUT}icons/icon-{s}.png')//1024) for s in (180,192,512)])
