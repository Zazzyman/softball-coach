# encode.py [draft] : grades the frames like the stills and makes the films
import sys, os, glob, subprocess, shutil
from export import lift; from PIL import Image
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'out','')
draft='draft' in sys.argv; S='-p' if draft else ''; N=dict(macro=36,contact=31,rest=52); OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','art','')
tmp=D+'enc/'; shutil.rmtree(tmp,ignore_errors=True); os.makedirs(tmp)
W,H=(576,1248)
def frames(shot):
    have=sorted(int(os.path.basename(f)[:3]) for f in glob.glob(f'{D}{shot}{S}/[0-9][0-9][0-9].png')); out=[]
    for i in range(N[shot]):
        n=min(have,key=lambda k:abs(k-i)); 
        if not draft: assert n==i,(shot,i)
        p=f'{tmp}{shot}-{n:03d}.png'
        if not os.path.exists(p): lift(Image.open(f'{D}{shot}{S}/{n:03d}.png')).resize((W,H),Image.LANCZOS).save(p)
        out.append(p)
    return out
def film(name,list_,crf264,crf9):
    d=f'{tmp}{name}/'; os.makedirs(d); [os.symlink(os.path.abspath(p),f'{d}{i:04d}.png') for i,p in enumerate(list_)]
    base=['ffmpeg','-y','-v','error','-framerate','24','-i',d+'%04d.png']; col=['-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-an']
    subprocess.run(base+col+['-c:v','libx264','-profile:v','high','-level','4.0','-preset','veryslow','-crf',str(crf264),'-movflags','+faststart',OUT+name+'.mp4'],check=True)
    subprocess.run(base+col+['-c:v','libvpx-vp9','-b:v','0','-crf',str(crf9),'-row-mt','1','-deadline','good','-cpu-used','1',OUT+name+'.webm'],check=True)
    print(name,len(list_)/24,'s',[os.path.getsize(OUT+name+e)//1024 for e in ('.mp4','.webm')],'KB')
m,c,r=frames('macro'),frames('contact'),frames('rest')
film('opening',m+c+r,22,33); film('rest',r,22,33); film('hit',c,22,33)
