# Pozadí (večer/noc), bílé rekvizity, UI prvky (stuhy, štítky, razítka), hlavy do medailonů, přehledový list.
# Spuštění: python nastroje/ui.py   (ve složce hra).  Zvuky: nastroje/zvuk.py
import json, os, shutil, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sprity import SRC, OUT
from rekvizity import skupiny, fit

SHOTS = "O:/vanocnihra/hra/test/shots"
M = 8  # průhledný okraj


def klic2(im):
    """Purpurové pozadí včetně stínu: poměr q=(min(r,b)-g)/max(r,b); okraje se dobarví nejbližší plnou barvou (žádný růžový lem)."""
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    q = (np.minimum(r, b) - g) / np.maximum(np.maximum(r, b), 1)
    hr = np.concatenate([q[:6].ravel(), q[-6:].ravel(), q[:, :6].ravel(), q[:, -6:].ravel()])
    qb = float(np.median(hr))
    al = np.clip((0.86 * qb - q) / (0.30 * qb), 0, 1)
    al = np.clip((al - 0.12) / 0.88, 0, 1)
    plna = al >= 0.98
    idx = ndimage.distance_transform_edt(~plna, return_distances=False, return_indices=True)
    rgb = a.copy()
    kraj = ~plna
    rgb[kraj] = a[idx[0][kraj], idx[1][kraj]]
    return np.dstack([rgb, al * 255]).clip(0, 255).astype(np.uint8)


def vyrez(rgba, maska, dil=2):
    ys, xs = np.where(maska)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    sub = rgba[y0:y1, x0:x1].copy()
    ok = ndimage.binary_dilation(maska[y0:y1, x0:x1], iterations=dil)
    sub[..., 3] = np.where(ok, sub[..., 3], 0)
    return Image.fromarray(sub)


def bbox(m):
    ys, xs = np.where(m)
    return xs.min(), ys.min(), xs.max(), ys.max()


def okraj(im):
    c = Image.new("RGBA", (im.width + 2 * M, im.height + 2 * M), (0, 0, 0, 0))
    c.alpha_composite(im, (M, M)); return c


def zmensi(im, w=None, mx=None):
    if w: k = (w - 2 * M) / im.width
    else: k = min(1, (mx - 2 * M) / max(im.size))
    if k != 1: im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    return okraj(im)


def max_obdelnik(mask):
    """Největší obdélník samých True: (x, y, w, h)."""
    H, W = mask.shape
    h = np.zeros(W, int); best = (0, 0, 0, 0, 0)
    for y in range(H):
        h = np.where(mask[y], h + 1, 0)
        st = []
        for x in range(W + 1):
            cur = h[x] if x < W else 0
            s = x
            while st and st[-1][1] >= cur:
                s, hh = st.pop()
                ar = hh * (x - s)
                if ar > best[0]: best = (ar, s, y - hh + 1, x - s, hh)
            st.append((s, cur))
    return best[1:]


def textova_plocha(im, tol=38, zav=4, rez=6):
    """Největší vnitřní obdélník zhruba jednotné barvy (barva ze středu předmětu)."""
    a = np.asarray(im).astype(np.float32)
    al = a[..., 3] > 250
    H, W = al.shape
    cy, cx = H // 2, W // 2
    sem = a[cy - 6:cy + 7, cx - 6:cx + 7, :3].reshape(-1, 3)
    bar = np.median(sem, 0)
    mask = al & (np.sqrt(((a[..., :3] - bar) ** 2).sum(-1)) < tol)
    mask = ndimage.binary_closing(mask, iterations=zav)
    mask = ndimage.binary_opening(mask, iterations=3)
    x, y, w, h = max_obdelnik(mask)
    return [int(x + rez), int(y + rez), int(w - 2 * rez), int(h - 2 * rez)]


def vnitrni_kruh(im, sem_fn, tol=26, rez=3):
    a = np.asarray(im).astype(np.float32)
    al = a[..., 3] > 250
    cmask = sem_fn(a) & al
    lab, k = ndimage.label(cmask)
    pl = ndimage.sum(cmask, lab, range(1, k + 1))
    m = lab == (int(np.argmax(pl)) + 1)
    d = ndimage.distance_transform_edt(m)
    cy, cx = np.unravel_index(np.argmax(d), d.shape)
    return [int(cx), int(cy), int(d[cy, cx] - rez)]


def bila(a): return (a[..., :3] > 236).all(-1)
def krem(a): return (a[..., 0] > 215) & (a[..., 1] > 190) & (a[..., 0] - a[..., 2] > 22)


def main():
    os.makedirs(OUT, exist_ok=True); os.makedirs(SHOTS, exist_ok=True)
    stare = f"{OUT}/_stare"; os.makedirs(stare, exist_ok=True)
    vyst = []  # (jméno souboru, kind)
    ui = {}

    # --- pozadí večer/noc
    for jm in ("vecer", "noc"):
        im = Image.open(f"{SRC}/pozadi_{jm}.png").convert("RGB")
        h = int(im.height * 0.70); w = int(h * 16 / 9); x = (im.width - w) // 2
        im.crop((x, 0, x + w, h)).resize((3840, 2160), Image.LANCZOS).save(f"{OUT}/pozadi_{jm}.jpg", quality=85)
        vyst.append(f"pozadi_{jm}.jpg")

    # --- bílé rekvizity
    def zaloha(jm):
        p = f"{OUT}/{jm}.png"
        if os.path.exists(p) and not os.path.exists(f"{stare}/{jm}.png"): shutil.copy(p, f"{stare}/{jm}.png")

    def davka(soubor, n, jmena, dil=30):
        r = klic2(Image.open(f"{SRC}/{soubor}"))
        ms = skupiny(r, n, dil)
        for m, jm in zip(ms, jmena):
            if jm == "chalupa":  # odstranit kouř nad komínem (oddělená složka celá nad hlavním tělem)
                lab, k = ndimage.label(ndimage.binary_dilation(m, iterations=2))
                pl = ndimage.sum(m, lab, range(1, k + 1)); hl = int(np.argmax(pl)) + 1
                top = bbox(lab == hl)[1]
                for i in range(1, k + 1):
                    if i != hl and bbox(lab == i)[3] <= top + 25: m = m & ~(lab == i)
            zaloha(jm)
            fit(vyrez(r, m), 512).save(f"{OUT}/{jm}.png", optimize=True)
            vyst.append(f"{jm}.png")
    davka("rekvizity_bile.png", 4, ["chalupa", "stromek", "snehulak", "krmelec"])
    davka("stromy_bile.png", 3, ["smrk1", "smrk2", "strom_holy"])

    # --- stuhy
    r = klic2(Image.open(f"{SRC}/ui_stuhy.png"))
    ms = sorted(skupiny(r, 3, 8), key=lambda m: bbox(m)[1])
    for m, jm in zip(ms, ["cervena", "zlata", "modra"]):
        im = zmensi(vyrez(r, m), w=1600); im.save(f"{OUT}/ui_stuha_{jm}.png", optimize=True)
        n = f"ui_stuha_{jm}"; ui[n] = {"w": im.width, "h": im.height, "text": textova_plocha(im, 40)}; vyst.append(n + ".png")

    # --- štítky
    r = klic2(Image.open(f"{SRC}/ui_stitky.png"))
    ms = skupiny(r, 6, 15)
    info = []
    for m in ms:
        x0, y0, x1, y1 = bbox(m); info.append(((x1 - x0) * (y1 - y0), (x0 + x1) / 2, (y0 + y1) / 2, m))
    cedule = max(info, key=lambda t: t[0])
    zbyle = [t for t in info if t is not cedule]
    kruhy = sorted([t for t in zbyle if t[2] > 1536 * 0.55 and t[1] > 2752 * 0.5], key=lambda t: t[1])  # venec, hodiny
    stitky = sorted([t for t in zbyle if t not in kruhy], key=lambda t: -t[0])
    objs = [("ui_cedule", cedule[3]), ("ui_stitek1", stitky[0][3]), ("ui_stitek2", stitky[1][3]), ("ui_stitek3", stitky[2][3]),
            ("ui_venec", kruhy[0][3]), ("ui_hodiny", kruhy[1][3])]
    for n, m in objs:
        im = zmensi(vyrez(r, m), mx=1024); im.save(f"{OUT}/{n}.png", optimize=True)
        d = {"w": im.width, "h": im.height}
        if n == "ui_cedule":
            d["text"] = textova_plocha(im, 48, 6)
            d["kruh"] = vnitrni_kruh(im, krem)
        elif n in ("ui_venec", "ui_hodiny"): d["kruh"] = vnitrni_kruh(im, bila)
        else: d["text"] = textova_plocha(im, 30)
        ui[n] = d; vyst.append(n + ".png")

    # --- razítka (mřížka 4x3)
    r = klic2(Image.open(f"{SRC}/ui_razitka.png"))
    ms = skupiny(r, 12, 15)
    ms.sort(key=lambda m: bbox(m)[1] + bbox(m)[3])
    rady = [sorted(ms[i * 4:(i + 1) * 4], key=lambda m: bbox(m)[0]) for i in range(3)]
    volba = {"ui_masle": rady[0][0], "ui_vetvicka": rady[0][1], "ui_hvezda": rady[0][2], "ui_rolnicka": rady[0][3],
             "ui_vlocka": rady[1][0], "ui_hul": rady[1][1], "ui_znamka": rady[2][2], "ui_cedulka": rady[1][3]}
    for n, m in volba.items():
        im = zmensi(vyrez(r, m), mx=512); im.save(f"{OUT}/{n}.png", optimize=True)
        d = {"w": im.width, "h": im.height}
        if n in ("ui_znamka", "ui_cedulka"):
            a = np.asarray(im).astype(np.float32)
            mk = bila(a) & (a[..., 3] > 250)
            lab, k = ndimage.label(ndimage.binary_opening(mk, iterations=3))
            pl = ndimage.sum(mk, lab, range(1, k + 1)); mk = lab == (int(np.argmax(pl)) + 1)
            x, y, w, h = max_obdelnik(mk); d["text"] = [int(x + 4), int(y + 4), int(w - 8), int(h - 8)]
        ui[n] = d; vyst.append(n + ".png")

    # --- hlavy do medailonů
    hlavy = []
    for jm in ["divocak", "jelen", "jezek", "jezevec", "liska", "medved", "sova", "veverka", "vlk", "zajic"]:
        im = Image.open(f"{OUT}/{jm}_portret.png").convert("RGBA")
        al = np.asarray(im)[..., 3] > 40
        x0, y0, x1, y1 = bbox(al)
        hl = al.copy(); hl[y0 + int((y1 - y0) * (0.64 if jm == "zajic" else 0.47)):] = False
        hx0, hy0, hx1, hy1 = bbox(hl)
        s = int(max(hx1 - hx0, hy1 - hy0) * 1.06) + 1
        cx, cy = (hx0 + hx1) / 2, (hy0 + hy1) / 2
        L, T = int(round(cx - s / 2)), int(round(cy - s / 2))
        pl = Image.new("RGBA", (s, s), (0, 0, 0, 0)); pl.paste(im, (-L, -T))
        pl.resize((256, 256), Image.LANCZOS).save(f"{OUT}/{jm}_hlava.png", optimize=True)
        vyst.append(f"{jm}_hlava.png"); hlavy.append(f"{jm}_hlava.png")

    # --- spr.json
    cesta = f"{OUT}/spr.json"
    d = json.load(open(cesta, encoding="utf-8"))
    d["ui"] = ui
    json.dump(d, open(cesta, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    prehled(vyst, ui)
    for f in vyst: print(f, os.path.getsize(f"{OUT}/{f}"), Image.open(f"{OUT}/{f}").size)
    print(json.dumps(ui, ensure_ascii=False))


def prehled(vyst, ui):
    W = 1600
    try: font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 14)
    except Exception: font = ImageFont.load_default()
    sheet = Image.new("RGB", (W, 6000), (0x6f, 0xa8, 0xe6)); dr = ImageDraw.Draw(sheet)
    x = y = 8; rh = 0
    for f in vyst:
        n = f[:-4]
        im = Image.open(f"{OUT}/{f}")
        if f.endswith(".jpg"): im = im.convert("RGB").resize((300, 169), Image.LANCZOS); k = 300 / 3840
        else:
            im = im.convert("RGBA")
            if n.startswith("ui_stuha") or n == "ui_cedule": tw, th = 780, 330
            elif n.startswith("ui_stitek") or n in ("ui_venec", "ui_hodiny"): tw, th = 300, 230
            elif n.endswith("_hlava"): tw, th = 128, 128
            else: tw, th = 200, 200
            k = min(tw / im.width, th / im.height)
            im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
        if x + im.width > W - 8: x, y, rh = 8, y + rh + 22, 0
        if f.endswith(".jpg"): sheet.paste(im, (x, y + 16))
        else: sheet.paste(im, (x, y + 16), im)
        dr.text((x, y), f, fill=(255, 255, 255), font=font)
        u = ui.get(n)
        if u:
            if "text" in u:
                tx, ty, tw_, th_ = u["text"]
                dr.rectangle([x + tx * k, y + 16 + ty * k, x + (tx + tw_) * k, y + 16 + (ty + th_) * k], outline=(255, 0, 0), width=2)
            if "kruh" in u:
                cx, cy, rr = u["kruh"]
                dr.ellipse([x + (cx - rr) * k, y + 16 + (cy - rr) * k, x + (cx + rr) * k, y + 16 + (cy + rr) * k], outline=(255, 0, 0), width=2)
        x += im.width + 10; rh = max(rh, im.height + 16)
    sheet.crop((0, 0, W, y + rh + 10)).save(f"{SHOTS}/podklady_ui.jpg", quality=88)


if __name__ == "__main__":
    main()
