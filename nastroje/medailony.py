# Portréty <zvire>_medailon.png (ChatGPT) -> public/spr/<zvire>_hlava.png a <zvire>_hlava_<0-7>.png (čepice a šála v barvě hráče)
import os, glob, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from sprity import BARVY, prebarvi
SRC = 'O:/vanocnihra/podklady/pohlednice'
DST = 'O:/vanocnihra/hra/public/spr'
for p in sorted(glob.glob(SRC + '/*_medailon.png')):
    z = os.path.basename(p).split('_')[0]
    im = Image.open(p).convert('RGBA')
    bb = im.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()
    c = im.crop(bb); w, h = c.size
    s = 0.84 * 256 / max(w, h)
    c = c.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    out = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
    out.alpha_composite(c, ((256 - c.width) // 2, 256 - c.height - 6))
    out.save(DST + '/' + z + '_hlava.png')
    raw = np.asarray(out)
    for i, hb in enumerate(BARVY):
        Image.fromarray(prebarvi(raw, hb)).save(DST + '/%s_hlava_%d.png' % (z, i))
    print('ok', z)
