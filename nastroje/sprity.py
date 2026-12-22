# Z listů fází (purpurové pozadí, modrá čepice a šála) udělá atlasy postav v 8 barvách.
# Spuštění: python nastroje/sprity.py   (ve složce hra)
import json, os, sys
import numpy as np
from PIL import Image

SRC = "O:/vanocnihra/podklady/pohlednice"
OUT = "O:/vanocnihra/hra/public/spr"
FW, FH = 320, 360
KOTVA = (0.5, 0.95)
STOJ = 250            # výška stojící postavy ve snímku (px)
ANIM = ["klid", "mir", "vystrel", "zasah", "radost", "zasypana", "beh"]
ZVIRATA = [("veverka", "Veverka", "v"), ("liska", "Liška", "liska"), ("zajic", "Zajíc", "zajic"),
           ("jezek", "Ježek", "jezek"), ("medved", "Medvídek", "medved"), ("sova", "Sova", "sova"),
           ("jelen", "Jelínek", "jelen"), ("jezevec", "Jezevec", "jezevec"), ("vlk", "Vlček", "vlk"),
           ("divocak", "Divočák", "divocak")]
MERITKO = {"zajic": 1.22}   # zvířátka, kterým výšku natahují uši
BARVY = ["#d8342c", "#2f6fd6", "#2f9e4a", "#f0c020", "#f08a1c", "#8a4fd0", "#f078a8", "#f2efe6"]


def klic(im):
    """Purpurové pozadí -> průhlednost, s odstraněním purpurového lemu."""
    if im.mode == "RGBA":
        raw = np.asarray(im)
        if (raw[..., 3] < 20).mean() > 0.05:      # už má průhledné pozadí (ChatGPT)
            return raw.copy()
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = np.minimum(r, b) - g                      # jak moc je bod purpurový
    alfa = np.clip((150 - m) / 70.0, 0, 1)        # m>150 pozadí, m<80 plně kryje
    # lem: stáhnout červenou a modrou k zelené tam, kde je bod částečně purpurový
    spill = np.clip(m / 150.0, 0, 1) * (alfa < 1)
    r2 = r - (r - g) * spill * 0.8
    b2 = b - (b - g) * spill * 0.8
    out = np.dstack([r2, g, b2, alfa * 255]).astype(np.uint8)
    return out


def rozdel(rgba, n=4):
    """Rozdělí list na n postav: souvislé oblasti se přiřadí k n největším podle vodorovné blízkosti.
    Vrátí seznam masek (bool pole přes celý list), zleva doprava."""
    from scipy import ndimage
    al = rgba[..., 3] > 40
    lab, k = ndimage.label(al)
    if k < n:
        return None
    plochy = ndimage.sum(al, lab, range(1, k + 1))
    obj = ndimage.find_objects(lab)
    poradi = np.argsort(-plochy)
    hlavni = sorted(poradi[:n], key=lambda i: obj[i][1].start)
    if plochy[hlavni].min() < plochy[hlavni].max() * 0.12:
        return None                                # postavy srostlé dohromady
    stredy = [(obj[i][1].start + obj[i][1].stop) / 2 for i in hlavni]
    masky = [lab == (i + 1) for i in hlavni]
    for i in poradi[n:]:
        if plochy[i] < 12: continue
        cx = (obj[i][1].start + obj[i][1].stop) / 2
        j = int(np.argmin([abs(cx - s) for s in stredy]))
        masky[j] |= lab == (i + 1)
    return masky


def modra(rgba):
    a = rgba[..., :3].astype(np.float32) / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a.max(-1), a.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    return (b == mx) & (b - r > 0.18) & (b - g > 0.08) & (sat > 0.4) & (mx > 0.42) & (rgba[..., 3] > 100)


def prebarvi(rgba, hexb):
    cil = np.array([int(hexb[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    m = modra(rgba)
    if not m.any(): return rgba
    out = rgba.copy().astype(np.float32)
    v = rgba[..., :3].max(-1).astype(np.float32)
    ref = np.median(v[m])
    k = np.clip(v / ref, 0.55, 1.25)[..., None]
    out[..., :3][m] = np.clip(cil * k, 0, 255)[m]
    return out.astype(np.uint8)


def vyrez(rgba, maska):
    ys, xs = np.where(maska)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    sub = rgba[y0:y1, x0:x1].copy()
    sub[..., 3] = np.where(maska[y0:y1, x0:x1], sub[..., 3], 0)
    # měkký okraj ponechat: přidat i poloprůhledné body sousedící s maskou
    from scipy import ndimage
    okoli = ndimage.binary_dilation(maska[y0:y1, x0:x1], iterations=2)
    sub[..., 3] = np.where(okoli, rgba[y0:y1, x0:x1, 3], 0)
    return sub, y1


def vybel_snih(sub):
    """Hromádka sněhu u zasypaného zvířátka: krémovou plochu v dolní polovině přebarví na čistě bílou."""
    h = sub.shape[0]; d = sub[h // 2:]
    r, g, b = d[..., 0].astype(int), d[..., 1].astype(int), d[..., 2].astype(int)
    m = (r > 205) & (g > 195) & (b > 175) & (abs(r - g) < 28) & (r - b < 60) & (d[..., 3] > 100)
    d[m, 0] = 255; d[m, 1] = 255; d[m, 2] = 255


def zvire(prefix):
    radky, chybi = [], []
    for an in ANIM:
        p = f"{SRC}/{prefix}_{an}.png"
        if not os.path.exists(p):
            chybi.append(an); continue
        rgba = klic(Image.open(p))
        masky = rozdel(rgba)
        if not masky:
            print("  POZOR", p, "nejde rozdělit na 4 postavy"); chybi.append(an); continue
        casti = [vyrez(rgba, m) for m in masky]
        if an == "zasypana":
            for sub, _ in casti: vybel_snih(sub)
        zem = max(y1 for _, y1 in casti)
        mmax = max(modra(sub).sum() for sub, _ in casti)
        radky.append((an, casti, zem, mmax))
    if not radky: return None
    klid = next((r for r in radky if r[0] == "klid"), radky[0])
    zakl = STOJ / klid[1][0][0].shape[0] * MERITKO.get(prefix, 1.0)
    mk = klid[3]
    snimky = {}
    for an, casti, zem, mmax in radky:
        s = zakl * (np.sqrt(mk / mmax) if mmax > 50 and mk > 50 else 1.0)
        fr = []
        for sub, y1 in casti:
            im = Image.fromarray(sub)
            w, h = max(1, round(im.width * s)), max(1, round(im.height * s))
            fr.append((im.resize((w, h), Image.LANCZOS), round((zem - y1) * s)))
        k = min(1.0, min((FW - 6) / f.width for f, _ in fr), min((FH * KOTVA[1] - 4) / (f.height + n) for f, n in fr))
        if k < 1: fr = [(f.resize((max(1, int(f.width * k)), max(1, int(f.height * k))), Image.LANCZOS), int(n * k)) for f, n in fr]
        snimky[an] = fr
    return snimky, chybi


def atlas(snimky, hexb):
    poradi = [a for a in ANIM if a in snimky]
    at = Image.new("RGBA", (FW * 4, FH * len(poradi)), (0, 0, 0, 0))
    for ri, an in enumerate(poradi):
        for ci, (f, nad) in enumerate(snimky[an]):
            arr = prebarvi(np.asarray(f), hexb)
            im = Image.fromarray(arr)
            al = arr[..., 3] > 40
            tz = (np.where(al.any(axis=0))[0].mean()) if al.any() else f.width / 2
            x = ci * FW + round(FW * KOTVA[0] - tz)
            x = min(max(x, ci * FW + 2), (ci + 1) * FW - f.width - 2)
            y = ri * FH + round(FH * KOTVA[1]) - f.height - nad
            at.alpha_composite(im, (x, max(ri * FH, y)))
    return at, poradi


def main():
    os.makedirs(OUT, exist_ok=True)
    seznam, anim_spol = [], None
    for zid, jmeno, prefix in ZVIRATA:
        v = zvire(prefix)
        if not v: continue
        snimky, chybi = v
        if "klid" not in snimky: print("  ", zid, "nemá klid, vynechávám"); continue
        print(zid, "fáze:", list(snimky), "chybí:", chybi)
        # pevné rozložení řádků pro všechna zvířátka: chybějící akce nahradit (běh = radost, jinak klid)
        for an in ANIM:
            if an not in snimky:
                snimky[an] = snimky["radost"] if (an == "beh" and "radost" in snimky) else snimky["klid"]
        for bi, hb in enumerate(BARVY):
            at, poradi = atlas(snimky, hb)
            at.save(f"{OUT}/{zid}_{bi}.png", optimize=True)
        an = {a: [poradi.index(a) * 4 + i for i in range(4)] for a in poradi}
        seznam.append({"id": zid, "jmeno": jmeno, "anim": an})
        # portrét pro mobil: první klidový snímek v modré
        at0, _ = atlas({"klid": snimky["klid"]}, BARVY[1])
        at0.crop((0, 0, FW, FH)).save(f"{OUT}/{zid}_portret.png", optimize=True)
    cesta = f"{OUT}/spr.json"
    d = json.load(open(cesta, encoding="utf-8")) if os.path.exists(cesta) else {}
    d["postava"] = {"fw": FW, "fh": FH, "cols": 4, "kotva": list(KOTVA), "vyska": round(STOJ / FH, 3),
                    "anim": seznam[0]["anim"] if seznam else {}}
    d["zvirata"] = seznam
    json.dump(d, open(cesta, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("hotovo:", [z["id"] for z in seznam])


if __name__ == "__main__":
    main()
