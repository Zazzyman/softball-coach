# The rendered player as one small file per move, and the infield behind it.
from PIL import Image; import json, struct, sys, os, io, numpy as np
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'out',''); OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','art','')
def lift(a, g=1.10): return np.clip(a*g, 0, 255)
b=Image.fromarray(lift(np.asarray(Image.open(D+'park-g.png').convert('RGB'),float),1.12).astype('uint8')); b.save(OUT+'park.webp',quality=80,method=6); print('park',b.size,os.path.getsize(OUT+'park.webp'))
for move,name in (('hitting','swing'),('pitching','pitch')):
    F=json.load(open(f'{D}{move}.json'))['frames']; items=[]; blobs=[]; at=0
    src='fig-'+move; small=not os.path.exists(f'{D}{src}/000.png')
    for n,f in enumerate(F):
        p=f'{D}{src}/{n:03d}.png'
        if not os.path.exists(p): continue
        im=Image.open(p).convert('RGBA'); a=np.asarray(im,float); a[...,:3]=lift(a[...,:3]); im=Image.fromarray(a.astype('uint8')); m=im.getchannel('A').point(lambda v: 255 if v>4 else 0).getbbox(); x0,y0,x1,y1=m; x0&=~1; y0&=~1
        o=io.BytesIO(); im.crop((x0,y0,x1,y1)).save(o,'WEBP',quality=80,alpha_quality=70,method=6); d=o.getvalue(); items.append([f['i'],x0,y0,x1-x0,y1-y0,at,len(d)]); blobs.append(d); at+=len(d)
    if not items: print('nothing yet for',move); continue
    head=json.dumps({'fps':45,'width':1152,'height':640,'frames':items},separators=(',',':')).encode()
    with open(f'{OUT}{name}.bin','wb') as w: w.write(struct.pack('<I',len(head))+head+b''.join(blobs))
    print(name,len(items),'of',len(F),os.path.getsize(f'{OUT}{name}.bin')//1024,'KB')
