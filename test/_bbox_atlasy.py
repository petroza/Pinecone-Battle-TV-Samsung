# Předpočítá viditelné okraje (bbox) všech políček atlasů postav do public/spr/spr.json → "bb".
# TV pak nemusí volat getImageData (na Tizenu ~240 ms při každé nové póze = cuknutí při dopadu).
import json, re, sys
from pathlib import Path
from PIL import Image
D = Path(sys.argv[1]); J = D / 'spr.json'
j = json.loads(J.read_text(encoding='utf-8'))
p = j.get('postava') or j.get('veverka'); fw, fh, cols = p['fw'], p['fh'], p.get('cols', 4)
ZV = {z['id'] for z in j.get('zvirata', [])} | {'veverka'}
bb = {}
for f in sorted(D.glob('*.png')):
    if not re.fullmatch(r'[a-z]+_[0-7]', f.stem) or f.stem.split('_')[0] not in ZV: continue
    im = Image.open(f).convert('RGBA'); a = im.split()[3].point(lambda v: 255 if v > 24 else 0)
    rows = im.height // fh; out = []
    for i in range(cols * rows):
        c, r = i % cols, i // cols
        b = a.crop((c * fw, r * fh, c * fw + fw, r * fh + fh)).getbbox()
        out.append(list(b) if b else [0, 0, fw, fh])
    bb[f.stem] = out
j['bb'] = bb
J.write_text(json.dumps(j, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(len(bb), 'atlasů', sum(len(v) for v in bb.values()), 'políček')
