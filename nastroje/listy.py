# darky_sheet.png (4x2) -> public/spr/darky.png, prasatko_sheet.png (3x1) -> public/spr/prasatko.png
from PIL import Image
src=r'O:\vanocnihra\podklady\pohlednice'; dst=r'O:\vanocnihra\hra\public\spr'
for n,o in (('darky_sheet.png','darky.png'),('prasatko_sheet.png','prasatko.png')):
    im=Image.open(src+'\\'+n).convert('RGBA'); print(n,im.size, im.getchannel('A').getbbox())
    if o=='darky.png': im=im.resize((768,512),Image.LANCZOS)
    im.save(dst+'\\'+o,optimize=True)
