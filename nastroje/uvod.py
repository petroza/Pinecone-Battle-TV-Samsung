import sys,os,glob
from PIL import Image
src=r'O:\vanocnihra\podklady\pohlednice'; dst=r'O:\vanocnihra\hra\public\spr'
for p in sorted(glob.glob(src+r'\uvod_*.png')):
    n=os.path.basename(p)[:-4]
    out=os.path.join(dst,n+'.jpg')
    if os.path.exists(out) and os.path.getmtime(out)>=os.path.getmtime(p): continue
    im=Image.open(p).convert('RGB'); w,h=im.size
    th=int(w*9/16)
    if th<=h: y=(h-th)//2; im=im.crop((0,y,w,y+th))
    else:
        tw=int(h*16/9); x=(w-tw)//2; im=im.crop((x,0,x+tw,h))
    im=im.resize((1920,1080),Image.LANCZOS)
    for q in (82,76,70,64):
        im.save(out,'JPEG',quality=q,optimize=True,progressive=True)
        if os.path.getsize(out)<400*1024: break
    print(n,im.size,os.path.getsize(out)//1024,'KB q',q)
