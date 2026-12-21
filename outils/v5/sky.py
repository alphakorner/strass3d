# Ciel bleu profond + cumulus en volume (perspective réelle de la caméra) + suppression du voile, appliqués aux images rendues
import json, math, os, sys, numpy as np, cv2
sys.path.insert(0, '/home/user/sky')
from dehaze import dehaze
CAMS = json.load(open('/home/user/sky/cams.json'))
TX = np.load('/home/user/sky/clouds.npy')
N = TX.shape[0]; TILE = 26000.0
SUN = np.array([0.6, 0.0, -0.8])
def sample(x, z):
    u = (x / TILE * N) % N; v = (z / TILE * N) % N
    return cv2.remap(TX, u.astype(np.float32), v.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def process(img, name):
    H, W = img.shape[:2]; c = CAMS[name]; m = np.array(c['m']).reshape(4, 4)
    R, U, B = m[0, :3], m[1, :3], m[2, :3]; pos = np.array(c['pos'])
    fov = math.radians(62 if H > W else 48); ty = math.tan(fov / 2); tx = ty * W / H
    h, w = H // 4, W // 4
    xs = (np.arange(w) + .5) / w * 2 - 1; ys = 1 - (np.arange(h) + .5) / h * 2
    X, Y = np.meshgrid(xs * tx, ys * ty)
    D = -B[None, None] + X[..., None] * R + Y[..., None] * U
    D /= np.linalg.norm(D, axis=2, keepdims=True); el = D[..., 1]
    f = img.astype(np.int16); r, b = f[..., 0], f[..., 2]
    sky = ((b - r > 22) & (b > 140) & (r < 215)) | ((b - r > 6) & (b > 205))
    gm = cv2.Laplacian(cv2.cvtColor(img, cv2.COLOR_RGB2GRAY), cv2.CV_16S, ksize=3)
    sky &= np.abs(gm) < 18
    sky = cv2.morphologyEx(sky.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    mask = cv2.GaussianBlur(np.cumprod(sky, axis=0).astype(np.float32), (0, 0), 1.2)
    img = dehaze(img, skymask=np.clip(mask * 1.5, 0, 1))
    elF = cv2.resize(el.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
    out = img.astype(np.float32)
    if mask.max() >= 0.5:
        t = ss(-0.01, 0.5, elF)[..., None]
        hor = np.array([176, 206, 236], np.float32); zen = np.array([38, 104, 206], np.float32)
        wsky = (mask * (0.55 + 0.45 * ss(-0.01, 0.12, elF)))[..., None]
        out = out * (1 - wsky) + (hor + (zen - hor) * t) * wsky
        up = el > 0.002; elc = np.maximum(el, 1e-3)
        acc_a = np.zeros(el.shape, np.float32); acc_c = np.zeros(el.shape + (3,), np.float32)
        lit = np.array([255, 255, 255], np.float32); base = np.array([150, 162, 184], np.float32)
        for hn in np.linspace(0, 1, 7):
            tt = (1700 + hn * 1000 - pos[1]) / elc
            cx = pos[0] + D[..., 0] * tt; cz = pos[2] + D[..., 2] * tt
            d = sample(cx, cz)
            dl = np.clip((d - 0.04 - hn * hn * 0.55) * 4.0, 0, 1) * np.exp(-tt / 150000) * up
            sh = sample(cx + SUN[0] * 500, cz + SUN[2] * 500)
            light = np.clip(0.35 + 0.65 * hn + (d - sh) * 1.2, 0, 1)[..., None]
            a_i = (dl * 0.55)[..., None]
            acc_c += (1 - acc_a)[..., None] * a_i * (base + (lit - base) * light)
            acc_a += (1 - acc_a) * a_i[..., 0]
        a = acc_a * ss(0.004, 0.05, el)
        col = acc_c / np.maximum(acc_a, 1e-4)[..., None]
        a = np.clip(cv2.resize(a.astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC), 0, 1)[..., None] * mask[..., None]
        col = cv2.resize(col.astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
        out = out * (1 - a) + col * a
    # bande de brume blanche à l'horizon -> bleutée (perspective atmosphérique)
    lum = out.mean(axis=2); sat = out.max(axis=2) - out.min(axis=2)
    hw = (ss(205, 235, lum) * (1 - ss(18, 40, sat)) * (1 - ss(0.02, 0.06, np.abs(elF))) * 0.6)[..., None]
    out = out * (1 - hw) + np.array([184, 208, 234], np.float32) * hw
    return np.clip(out, 0, 255).astype(np.uint8)
def src(o, n): return f'/home/user/render/frames5/{o}/{n}.jpg' if n.startswith('s') else f'/home/user/render/frames4/{o}/{n}.jpg'
if __name__ == '__main__':
    for o, n in [a.split('/') for a in sys.argv[1:]]:
        im = cv2.cvtColor(cv2.imread(src(o, n)), cv2.COLOR_BGR2RGB)
        cv2.imwrite(f'/tmp/grade/sky_{o}_{n}.jpg', cv2.cvtColor(process(im, n), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])
