# V5 : vol encodé en vidéo AV1 (SVT-AV1), découpé en paquets de 16 images commençant chacun par une image clé.
# usage : python3 enc5.py <o> <kind> <tier>   (o = p|l, kind = i|s, tier = v|vl)
import os, sys, struct, json, subprocess
o, kind, tier = sys.argv[1:4]
SRC = {'i': ('/home/user/render/frames6', 'i%03d.jpg', 72), 's': ('/home/user/render/frames6', 's%03d.jpg', 575)}[kind]
DST, G = '/home/user/site5', 16
short, crf, preset, sharpen = {'v': ((1080 if o == 'p' else 1440), (34 if o == 'p' else 36), 6, ',unsharp=5:5:0.35'), 'vl': (720, 40, 7, '')}[tier]
w, h = (short, short * 16 // 9) if o == 'p' else (short * 16 // 9, short)
os.makedirs('/tmp/enc5', exist_ok=True)
ivf = f'/tmp/enc5/{o}_{tier}_{kind}.ivf'
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '30', '-i', f'{SRC[0]}/{o}/{SRC[1]}', '-frames:v', str(SRC[2]),
                '-vf', f"scale={w}:{h}:flags=lanczos,eq=saturation=1.12:contrast=1.04{sharpen}", '-c:v', 'libsvtav1', '-preset', str(preset), '-crf', str(crf), '-g', str(G),
                '-pix_fmt', 'yuv420p', '-svtav1-params', 'scd=0:enable-overlays=0', '-f', 'ivf', ivf], check=True)
b = open(ivf, 'rb').read(); off = struct.unpack_from('<H', b, 6)[0]; tus = []
while off < len(b):
    n = struct.unpack_from('<I', b, off)[0]; tus.append(b[off + 12: off + 12 + n]); off += 12 + n
assert len(tus) == SRC[2], (len(tus), SRC[2])
def is_key(d):  # unité temporelle commençant (après le délimiteur) par un en-tête de séquence = image clé
    p = 0; types = []
    while p < len(d):
        hd = d[p]; t = (hd >> 3) & 15; ext = (hd >> 2) & 1; p += 1 + ext; sz = sh = 0
        while True:
            c = d[p]; p += 1; sz |= (c & 127) << sh; sh += 7
            if c < 128: break
        types.append(t); p += sz
    return 1 in types
def glb(data):
    js = json.dumps({"asset": {"version": "2.0", "generator": "strassgo-pack"}, "buffers": [{"byteLength": len(data)}]}).encode()
    js += b' ' * ((4 - len(js) % 4) % 4); pad = data + b'\0' * ((4 - len(data) % 4) % 4)
    return struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(pad)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(pad), 0x004E4942) + pad
os.makedirs(f'{DST}/pk/{o}/{tier}', exist_ok=True); os.makedirs(f'{DST}/pkg', exist_ok=True)
tot = 0
for g in range(0, len(tus), G):
    part = tus[g:g + G]; assert is_key(part[0]), f'paquet {g} sans image clé'
    data = b'SGPK' + struct.pack('<I', len(part)) + b''.join(struct.pack('<I', len(x)) for x in part) + b''.join(part)
    open(f'{DST}/pk/{o}/{tier}/{kind}{g // G:02d}.bin', 'wb').write(data)
    open(f'{DST}/pkg/{o}_{tier}_{kind}{g // G:02d}.glb', 'wb').write(glb(data)); tot += len(data)
print(o, kind, tier, len(tus), 'images', round(tot / 1e6, 1), 'Mo')
