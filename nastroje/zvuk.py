# WAV z podklady/zvuky -> public/zvuk/*.mp3 (mono 44,1 kHz, 96 kbps), oříznutá ticha (-45 dB, 20 ms rezerva), fade-out 30 ms, špička -1 dBFS.
# Spuštění: python nastroje/zvuk.py   (ve složce hra; vyžaduje ffmpeg v PATH)
import glob, os, subprocess
import numpy as np

SRC = "O:/vanocnihra/podklady/zvuky"
OUT = "O:/vanocnihra/hra/public/zvuk"
SR = 44100


def dekoduj(p, ac, sr):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-ac", str(ac), "-ar", str(sr), "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32)


def main():
    os.makedirs(OUT, exist_ok=True)
    celk = 0
    for p in sorted(glob.glob(f"{SRC}/*.wav")):
        jm = os.path.splitext(os.path.basename(p))[0]
        orig = dekoduj(p, 2, 48000)
        pk0 = float(np.abs(orig).max()) if len(orig) else 0
        klip = int((np.abs(orig) >= 0.999).sum())
        x = dekoduj(p, 1, SR)
        env = np.abs(x); prah = 10 ** (-45 / 20)
        idx = np.where(env > prah)[0]
        if len(idx) == 0:
            print(f"{jm}: TICHÝ (špička {20*np.log10(max(pk0,1e-9)):.1f} dBFS) - přeskočeno"); continue
        pre = int(0.02 * SR)
        a, b = max(0, idx[0] - pre), min(len(x), idx[-1] + 1 + pre)
        y = x[a:b].copy()
        nf = int(0.03 * SR); y[-nf:] *= np.linspace(1, 0, nf)
        pk = float(np.abs(y).max()); y *= 10 ** (-1 / 20) / pk
        out = f"{OUT}/{jm}.mp3"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "96k", out],
                       input=y.astype(np.float32).tobytes(), check=True)
        sz = os.path.getsize(out); celk += sz
        print(f"{jm}.mp3  {len(y)/SR:.2f}s (původně {len(x)/SR:.2f}s)  {sz} B  špička zdroje {20*np.log10(pk0):.1f} dBFS" + (f"  KLIPUJE ({klip} vzorků)" if klip > 3 else ""))
    print("celkem", celk, "B")


if __name__ == "__main__":
    main()
