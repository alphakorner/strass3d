import json, numpy as np, random, struct, sys
import mapbox_earcut as earcut
from pyproj import Transformer
from PIL import Image, ImageDraw
T = Transformer.from_crs(4326, 3948, always_xy=True)
OX, OY = 2035000 + 15261.21, 7255000 + 20481.8   # flèche -> origine de la scène
def proj(geom):
    lon = np.array([p['lon'] for p in geom]); lat = np.array([p['lat'] for p in geom])
    X, Y = T.transform(lon, lat)
    return np.c_[np.asarray(X) - OX, -(np.asarray(Y) - OY)]   # (x, z) scène
# couverture du photomaillage en coordonnées scène
CX0, CX1 = 14805 - 15261.21, 15782 - 15261.21
CZ0, CZ1 = -(21032 - 20481.8), -(19902 - 20481.8)
import os
# couverture réelle : boîtes englobantes de toutes les dalles de photomaillage (centre + anneau)
BB = np.array(list(json.load(open('/home/user/tiles_bbox.json')).values())) if os.path.exists('/home/user/tiles_bbox.json') else None
def inside(c, m=0):
    if BB is None: return CX0 + m < c[0] < CX1 - m and CZ0 + m < c[1] < CZ1 - m
    X, Y = c[0] + 15261.21, -c[1] + 20481.8
    return bool(np.any((BB[:, 0] + 4 < X) & (X < BB[:, 2] - 4) & (BB[:, 1] + 4 < Y) & (Y < BB[:, 3] - 4)))

# ---------- sol : texture 4096 sur 14 km ----------
R = 7000; N = 4096; S = N / (2 * R)
img = Image.new('RGB', (N, N), (150, 146, 136)); dr = ImageDraw.Draw(img)
px = lambda xz: [((x + R) * S, (z + R) * S) for x, z in xz]
LAND = {'farmland': (176, 172, 122), 'meadow': (140, 160, 100), 'grass': (128, 152, 92), 'grassland': (136, 156, 96),
        'forest': (72, 98, 58), 'wood': (72, 98, 58), 'scrub': (104, 124, 76), 'orchard': (118, 140, 82), 'vineyard': (130, 140, 88),
        'park': (112, 146, 82), 'garden': (118, 148, 86), 'pitch': (110, 150, 80), 'golf_course': (120, 156, 90), 'dog_park': (128, 150, 90),
        'allotments': (128, 140, 90), 'cemetery': (110, 134, 86), 'recreation_ground': (124, 150, 88),
        'industrial': (142, 140, 136), 'railway': (128, 118, 106), 'water': (70, 98, 106), 'basin': (70, 98, 106), 'wetland': (98, 120, 96), 'sand': (200, 190, 160)}
ORDER = ['farmland', 'meadow', 'grassland', 'orchard', 'vineyard', 'industrial', 'railway', 'forest', 'wood', 'scrub', 'allotments', 'cemetery',
         'recreation_ground', 'park', 'garden', 'golf_course', 'grass', 'pitch', 'dog_park', 'wetland', 'sand', 'water', 'basin']
d2 = json.load(open('/home/user/hz/osm2.json'))['elements']
polys = {k: [] for k in ORDER}; lines = []
for e in d2:
    t = e.get('tags', {})
    k = next((t[k] for k in ('natural', 'landuse', 'leisure') if k in t), None)
    if k in polys:
        if e['type'] == 'way' and e.get('geometry'): polys[k].append(proj(e['geometry']))
        elif e['type'] == 'relation':
            for m in e.get('members', []):
                if m.get('role') == 'outer' and m.get('geometry'): polys[k].append(proj(m['geometry']))
    elif 'highway' in t or 'railway' in t or 'waterway' in t:
        if e.get('geometry'): lines.append((t, proj(e['geometry'])))
for k in ORDER:
    for p in polys[k]:
        if len(p) > 2: dr.polygon(px(p), fill=LAND[k])
W = {'motorway': 22, 'trunk': 18, 'primary': 13, 'secondary': 11, 'tertiary': 9, 'unclassified': 7, 'residential': 7, 'living_street': 6,
     'pedestrian': 7, 'service': 4, 'trunk_link': 9, 'primary_link': 8, 'secondary_link': 7, 'tertiary_link': 6}
for t, p in lines:
    if 'waterway' in t:
        dr.line(px(p), fill=LAND['water'], width=max(1, int((34 if t['waterway'] == 'river' else 26) * S)))
for t, p in sorted(lines, key=lambda l: W.get(l[0].get('highway'), 0)):
    if 'highway' in t and t['highway'] in W:
        c = (112, 110, 108) if W[t['highway']] >= 11 else (124, 121, 116)
        dr.line(px(p), fill=c, width=max(1, round(W[t['highway']] * S)))
    elif t.get('railway') == 'rail':
        dr.line(px(p), fill=(96, 88, 80), width=max(1, round(3 * S)))

# ---------- bâtiments extrudés ----------
random.seed(7)
ROOF = [(150, 84, 62), (160, 94, 70), (136, 78, 60), (120, 74, 62), (96, 92, 92), (84, 84, 88), (150, 148, 142), (170, 166, 158)]
WALL = [(214, 200, 178), (204, 190, 168), (222, 212, 194), (196, 182, 160), (188, 180, 170), (226, 218, 204)]
SUN = np.array([-0.5, 0.45, -0.74]); SUN /= np.linalg.norm(SUN)
pos, col, idx = [], [], []; nv = 0; nb = 0
d3 = json.load(open('/home/user/hz/osm3.json'))['elements']
def hgt(t, area):
    try:
        if 'height' in t: return float(t['height'].replace('m', '').strip())
    except: pass
    try:
        if 'building:levels' in t: return float(t['building:levels']) * 3.2 + 2.5
    except: pass
    b = t.get('building', 'yes')
    if b in ('house', 'detached', 'garage', 'garages', 'shed', 'hut', 'roof', 'carport'): return 4 if b in ('garage', 'garages', 'shed', 'hut', 'carport', 'roof') else 8.5
    if b in ('industrial', 'warehouse', 'retail', 'commercial'): return 10
    if b in ('church', 'cathedral'): return 22
    return 9 + min(9, area / 120)
for e in d3:
    g = e.get('geometry')
    if not g or len(g) < 4: continue
    p = proj(g)
    if np.allclose(p[0], p[-1]): p = p[:-1]
    if len(p) < 3: continue
    c = p.mean(0)
    if inside(c, 6): continue
    if abs(c[0]) > R or abs(c[1]) > R: continue
    a = 0.5 * np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])
    if a < 0: p = p[::-1]
    area = abs(a)
    if area < 12: continue
    t = e.get('tags', {}); h = hgt(t, area); y0 = -3.0; y1 = y0 + 3 + h
    roof = np.array(random.choice(ROOF[:6] if area < 900 else ROOF[4:])); wall = np.array(random.choice(WALL))
    # toit plat (couleur toit) + murs avec ombrage soleil cuit
    tri = earcut.triangulate_float64(p.astype(np.float64), np.array([len(p)], dtype=np.uint32))
    if len(tri) == 0: continue
    n = len(p)
    if area < 700 and len(p) <= 12:
        # toit en pavillon : chaque pan ombré selon le soleil
        ap = np.array([c[0], y1 + min(4.5, 0.9 + np.sqrt(area) * 0.22), c[1]])
        for i in range(len(p)):
            a_, b_ = np.array([p[i][0], y1, p[i][1]]), np.array([p[(i + 1) % len(p)][0], y1, p[(i + 1) % len(p)][1]])
            nn = np.cross(b_ - a_, ap - a_); ln = np.linalg.norm(nn)
            if ln < 1e-6: continue
            nn /= ln
            if nn[1] < 0: nn = -nn
            cr = tuple((roof * (0.7 + 0.45 * max(0.0, nn @ SUN))).clip(0, 255))
            pos += [tuple(a_), tuple(b_), tuple(ap)]; col += [cr, cr, cr]; idx += [nv, nv + 1, nv + 2]; nv += 3
    else:
        for x, z in p: pos.append((x, y1, z)); col.append(tuple((roof * 1.0).clip(0, 255)))
        idx.extend((tri + nv).tolist()); nv += n
    for i in range(n):
        a_, b_ = p[i], p[(i + 1) % n]; dx, dz = b_ - a_; L = np.hypot(dx, dz)
        if L < 0.3: continue
        nrm = np.array([dz, 0, -dx]) / L
        sh = 0.62 + 0.42 * max(0.0, nrm @ SUN) 
        cw = tuple((wall * sh).clip(0, 255)); cb = tuple((wall * sh * 0.78).clip(0, 255))
        pos += [(a_[0], y0, a_[1]), (b_[0], y0, b_[1]), (b_[0], y1, b_[1]), (a_[0], y1, a_[1])]
        col += [cb, cb, cw, cw]
        idx += [nv, nv + 2, nv + 1, nv, nv + 3, nv + 2]; nv += 4
    nb += 1
    dr.polygon(px(p), fill=tuple(int(v) for v in roof * 0.95))
pos = np.array(pos, np.float32); col = np.array(col, np.uint8); idx = np.array(idx, np.uint32)
print('bâtiments', nb, 'sommets', len(pos), 'triangles', len(idx) // 3)
with open('/home/user/site/hz/bld.bin', 'wb') as f:
    f.write(struct.pack('<II', len(pos), len(idx))); f.write(pos.tobytes()); f.write(col.tobytes()); f.write(idx.tobytes())
img.save('/home/user/site/hz/ground.jpg', quality=90)
img.resize((1024, 1024), Image.LANCZOS).save('/home/user/hz/ground_prev.jpg', quality=85)
