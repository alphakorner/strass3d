# Encode les images rendues (JPEG) en AVIF HD + basse définition, puis les regroupe par paquets de 8 (pk/*.bin).
import os, glob, struct
from PIL import Image
SRC, G = 'frames', 8
for o in 'pl':
    for t, short, q in (('hd', None, 50), ('lo', 400, 40)):
        os.makedirs(f'pk/{o}/{t}', exist_ok=True)
        for kind, n in (('i', 48), ('s', 144)):
            for g in range(0, n, G):
                blobs = []
                for i in range(g, min(n, g + G)):
                    im = Image.open(f'{SRC}/{o}/{kind}{i:03d}.jpg').convert('RGB')
                    if short: s = short / min(im.size); im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
                    import io; b = io.BytesIO(); im.save(b, 'avif', quality=q, speed=6); blobs.append(b.getvalue())
                with open(f'pk/{o}/{t}/{kind}{g // G:02d}.bin', 'wb') as f:
                    f.write(b'SGPK' + struct.pack('<I', len(blobs)) + b''.join(struct.pack('<I', len(x)) for x in blobs) + b''.join(blobs))
