"""Örnek çalışma alanı için telifsiz, yerel demo görselleri ve ambient sesini üretir."""
import math
import struct
import wave
import zlib
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def png(path, variant):
    w, h = 720, 1280
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        ny = y / h
        for x in range(w):
            nx = x / w
            if variant == 0:
                top, bottom = (21, 43, 45), (14, 23, 25)
                gx, gy = .52, .29
            else:
                top, bottom = (39, 58, 51), (17, 29, 27)
                gx, gy = .78, .24
            glow = math.exp(-(((nx-gx)/.56)**2 + ((ny-gy)/.32)**2)*2.0)
            ray1 = math.exp(-((nx-(.12 + ny*.22 if variant == 0 else .36-ny*.18))/.11)**2)
            ray2 = math.exp(-((nx-(.65 + ny*.12 if variant == 0 else .79-ny*.06))/.09)**2)
            horizon = .035*math.sin(nx*7.5 + variant) if ny > .65 else 0
            shade = max(0, min(1, ny + horizon))
            for c in range(3):
                val = top[c]*(1-shade) + bottom[c]*shade
                val += (35, 28, 18)[c] * glow + (20, 18, 12)[c] * (ray1*.16 + ray2*.11)
                # Yumuşak kenar karartması.
                vign = max(0, ((nx-.5)/.78)**2 + ((ny-.5)/.84)**2 - .16)
                val *= max(.48, 1 - vign*.22)
                raw.append(max(0, min(255, int(val))))
    def chunk(kind, data):
        return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind+data) & 0xffffffff)
    payload = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(bytes(raw), 6)) + chunk(b'IEND', b'')
    path.write_bytes(payload)

def ambient(path, seconds=32, rate=24000):
    # Sentetik, sözsüz ambient örneği; üçüncü taraf kayıt/müzik içermez.
    random.seed(7241)
    with wave.open(str(path), 'wb') as out:
        out.setnchannels(2); out.setsampwidth(2); out.setframerate(rate)
        frames = bytearray()
        for i in range(seconds*rate):
            t = i/rate
            fade = min(1, t/2, (seconds-t)/3)
            bed = .045*math.sin(2*math.pi*110*t) + .027*math.sin(2*math.pi*164.81*t) + .014*math.sin(2*math.pi*220*t)
            pad = .025*math.sin(2*math.pi*329.63*t + .16*math.sin(2*math.pi*.11*t))
            pulse = .72 + .28*math.sin(2*math.pi*.07*t)
            sample = int(max(-1, min(1, (bed + pad*pulse + (random.random()-.5)*.0012)*fade))*32767)
            frames.extend(struct.pack('<hh', sample, int(sample*.97)))
        out.writeframes(frames)

if __name__ == '__main__':
    wallpaper = ROOT/'assets'/'wallpapers'; music = ROOT/'assets'/'music'
    wallpaper.mkdir(parents=True, exist_ok=True); music.mkdir(parents=True, exist_ok=True)
    png(wallpaper/'quiet-dawn.png', 0); png(wallpaper/'olive-evening.png', 1)
    ambient(music/'generated-ambient.wav')
    print('Demo görselleri ve sentetik ambient WAV oluşturuldu.')
