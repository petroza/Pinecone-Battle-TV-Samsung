# Z listů rekvizit (purpurové pozadí) udělá spritey do public/spr. Chybějící zdroje přeskočí.
# Spuštění: python nastroje/rekvizity.py   (ve složce hra)
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sprity import prebarvi, BARVY, SRC, OUT

SHOTS = "O:/vanocnihra/hra/test/shots"


def klic(im):
    """Purpurové pozadí (odstín se liší list od listu): práh podle barvy okraje listu."""
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = np.minimum(r, b) - g
    hr = np.concatenate([m[:8].ravel(), m[-8:].ravel(), m[:, :8].ravel(), m[:, -8:].ravel()])
    mb = float(np.median(hr))
    alfa = np.clip((0.82 * mb - m) / (0.30 * mb), 0, 1)
    spill = np.clip(m / mb, 0, 1) * (alfa < 1)
    r2 = r - (r - g) * spill * 0.8
    b2 = b - (b - g) * spill * 0.8
    return np.dstack([r2, g, b2, alfa * 255]).astype(np.uint8)


def nacti(jm):
    p = f"{SRC}/{jm}"
    return klic(Image.open(p)) if os.path.exists(p) else None


def skupiny(rgba, n, dil=25):
    """n největších shluků (po dilataci), zleva doprava. Vrací seznam masek (původní alfa v shluku)."""
    al = rgba[..., 3] > 40
    lab, k = ndimage.label(ndimage.binary_dilation(al, iterations=dil))
    if k < n:
        print("  POZOR: nalezeno jen", k, "shluků z", n); return None
    pl = ndimage.sum(al, lab, range(1, k + 1))
    obj = ndimage.find_objects(lab)
    hl = sorted(np.argsort(-pl)[:n], key=lambda i: obj[i][1].start)
    return [(lab == i + 1) & al for i in hl]


def sloupce(rgba, n, mezera=12):
    """Rozdělení podle prázdných svislých pruhů (fáze, jejichž částice se vodorovně nepřekrývají)."""
    al = rgba[..., 3] > 40
    lab, k = ndimage.label(ndimage.binary_dilation(al.any(0), iterations=mezera))
    if k < n:
        print("  POZOR: sloupců jen", k); return None
    pl = ndimage.sum(al.any(0), lab, range(1, k + 1))
    hl = sorted(np.argsort(-pl)[:n])
    ms = []
    for i in hl:
        m = np.zeros_like(al); m[:, lab == i + 1] = True; ms.append(m & al)
    return ms


def vyrez(rgba, maska):
    ys, xs = np.where(maska)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    sub = rgba[y0:y1, x0:x1].copy()
    ok = ndimage.binary_dilation(maska[y0:y1, x0:x1], iterations=3)
    sub[..., 3] = np.where(ok, sub[..., 3], 0)
    # odstranit zbytky cizích objektů uvnitř bboxu (mimo shluk)
    return Image.fromarray(sub)


def fit(im, mx):
    k = mx / max(im.size)
    if k < 1: im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    return im


def uloz(im, jm, mx=512):
    fit(im, mx).save(f"{OUT}/{jm}.png", optimize=True)
    vyst.append(jm + ".png")


def main():
    global vyst
    vyst = []
    os.makedirs(OUT, exist_ok=True)

    # šišky
    r = nacti("sisky_6druhu.png")
    if r is not None:
        ms = skupiny(r, 6, 20)
        if ms:
            strip = Image.new("RGBA", (128 * 6, 160), (0, 0, 0, 0))
            for i, m in enumerate(ms):
                im = vyrez(r, m)
                k = min(144 / im.height, 120 / im.width)
                im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
                strip.alpha_composite(im, (i * 128 + (128 - im.width) // 2, (160 - im.height) // 2))
            strip.save(f"{OUT}/sisky.png", optimize=True); vyst.append("sisky.png")

    # čák
    r = nacti("cak_snih.png")
    if r is not None:
        ms = sloupce(r, 4)
        if ms:
            ims = [vyrez(r, m) for m in ms]
            k = min(246 / max(i.width for i in ims), 150 / max(i.height for i in ims))
            strip = Image.new("RGBA", (256 * 4, 256), (0, 0, 0, 0))
            for i, im in enumerate(ims):
                im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
                strip.alpha_composite(im, (i * 256 + (256 - im.width) // 2, round(256 * 0.62) - im.height))
            strip.save(f"{OUT}/cak.png", optimize=True); vyst.append("cak.png")

    # po jednom objektu: soubor, počet, mapování pořadí -> jméno
    davky = [("darek_sane.png", 3, ["darek", "sanky", "sane"], 30),   # dárek, saně malé (sáňky), létající saně
             ("rekvizity.png", 4, ["chalupa", "stromek", "snehulak", "krmelec"], 30),
             ("stromy.png", 4, ["smrk1", "smrk2", "strom_holy", None], 30)]
    for soubor, n, jmena, dil in davky:
        r = nacti(soubor)
        if r is None: continue
        ms = skupiny(r, n, dil)
        if not ms: continue
        for m, jm in zip(ms, jmena):
            if jm: uloz(vyrez(r, m), jm)

    # čepice
    r = nacti("cepice_modra.png")
    if r is not None:
        ms = skupiny(r, 1, 20)
        if ms:
            im = vyrez(r, ms[0])
            im = im.resize((160, max(1, round(im.height * 160 / im.width))), Image.LANCZOS) if im.width > 160 else im
            a = np.asarray(im)
            for i, hb in enumerate(BARVY):
                Image.fromarray(prebarvi(a, hb)).save(f"{OUT}/cepice_{i}.png", optimize=True); vyst.append(f"cepice_{i}.png")

    # pozadí
    p = f"{SRC}/pozadi_krajina.png"
    if os.path.exists(p):
        im = Image.open(p).convert("RGB")
        a = np.asarray(im)[: int(im.height * 0.2)].reshape(-1, 3).mean(0)
        if a[2] > a[0] + 25:
            # jen horních 70 % (nebe a hory); sněhové popředí by prosvítalo za hřištěm
            h = int(im.height * 0.70); w = int(h * 16 / 9); x = (im.width - w) // 2
            im.crop((x, 0, x + w, h)).resize((3840, 2160), Image.LANCZOS).save(f"{OUT}/pozadi.jpg", quality=88); vyst.append("pozadi.jpg")
        else:
            print("pozadí nemá modrou oblohu (horních 20 % RGB =", a.round(), ") -> pozadi.jpg nezapsáno")
    else:
        print("chybí pozadi_krajina.png")

    # spr.json
    cesta = f"{OUT}/spr.json"
    d = json.load(open(cesta, encoding="utf-8")) if os.path.exists(cesta) else {}
    if "cak.png" in vyst: d["cak"] = {"fw": 256, "fh": 256, "n": 4, "kotvaY": 0.62}
    if "sisky.png" in vyst: d["sisky"] = {"fw": 128, "fh": 160, "poradi": "sbozrm"}
    json.dump(d, open(cesta, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # přehled
    os.makedirs(SHOTS, exist_ok=True)
    W = 1800
    sheet = Image.new("RGB", (W, 1500), (70, 130, 200))
    x = y = 10; rh = 0
    for f in vyst:
        if f.endswith(".jpg"): continue
        im = Image.open(f"{OUT}/{f}").convert("RGBA")
        if f == "cak.png" or f == "sisky.png": pass
        if im.height > 330: im = im.resize((round(im.width * 330 / im.height), 330), Image.LANCZOS)
        if x + im.width > W: x, y, rh = 10, y + rh + 10, 0
        sheet.paste(im, (x, y), im); x += im.width + 10; rh = max(rh, im.height)
    sheet.crop((0, 0, W, y + rh + 10)).save(f"{SHOTS}/spr_prehled.jpg", quality=88)
    for f in vyst:
        print(f, os.path.getsize(f"{OUT}/{f}"), Image.open(f"{OUT}/{f}").size)


if __name__ == "__main__":
    main()
