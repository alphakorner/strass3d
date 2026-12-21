# v4 : images rendues en 1,5x -> AVIF HD 1080 / 720 / 400 (réduction Lanczos + léger renforcement), puis paquets de 8
import os, sys, glob, io, json, struct
from PIL import Image, ImageFilter
SRC, DST, G = '/home/user/render/frames4', '/home/user/site4', 8
TIERS = (('hd', 1080, 50), ('md', 720, 42), ('lo', 540, 36))
N = {'i': 72, 's': 288}
def enc(o, name):
    out = {}
    im0 = Image.open(f'{SRC}/{o}/{name}.jpg').convert('RGB')
    for t, short, q in TIERS:
        p = f'{DST}/f/{o}/{t}/{name}.avif'
        if not os.path.exists(p):
            s = short / min(im0.size)
            im = im0.resize((round(im0.width * s), round(im0.height * s)), Image.LANCZOS)
            im = im.filter(ImageFilter.UnsharpMask(radius=1.1, percent=55 if t == 'hd' else 40, threshold=2))
            os.makedirs(os.path.dirname(p), exist_ok=True); im.save(p, quality=q, speed=6)
            if name == 'i000' and t == 'md': im.save(f'{DST}/f/{o}/first.avif', quality=50, speed=6)
def glb(data):
    js = json.dumps({"asset": {"version": "2.0", "generator": "strassgo-pack"}, "buffers": [{"byteLength": len(data)}]}).encode()
    js += b' ' * ((4 - len(js) % 4) % 4); pad = data + b'\0' * ((4 - len(data) % 4) % 4)
    return struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(pad)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(pad), 0x004E4942) + pad
def pack(o):
    for t, _, _ in TIERS:
        for kind, n in N.items():
            if t == 'md' and kind == 'i': continue
            for g in range(0, n, G):
                bl = [open(f'{DST}/f/{o}/{t}/{kind}{i:03d}.avif', 'rb').read() for i in range(g, min(n, g + G))]
                data = b'SGPK' + struct.pack('<I', len(bl)) + b''.join(struct.pack('<I', len(x)) for x in bl) + b''.join(bl)
                os.makedirs(f'{DST}/pk/{o}/{t}', exist_ok=True); os.makedirs(f'{DST}/pkg', exist_ok=True)
                open(f'{DST}/pk/{o}/{t}/{kind}{g // G:02d}.bin', 'wb').write(data)
                open(f'{DST}/pkg/{o}_{t}_{kind}{g // G:02d}.glb', 'wb').write(glb(data))
if __name__ == '__main__':
    if sys.argv[1] == 'enc':
        o = sys.argv[2]
        for f in sorted(glob.glob(f'{SRC}/{o}/*.jpg')): enc(o, os.path.basename(f)[:-4])
    else:
        for o in 'pl': pack(o)
