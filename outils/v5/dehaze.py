import numpy as np, cv2
A = np.array([207, 219, 230], np.float32)   # couleur du brouillard (#cfdbe6)
def dehaze(img, w=0.72, tmin=0.5, skymask=None):
    H, W = img.shape[:2]; f = img.astype(np.float32)
    small = cv2.resize(f, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    dark = (small / A).min(axis=2)
    dark = cv2.erode(dark, np.ones((9, 9), np.uint8))
    dark = cv2.GaussianBlur(dark, (0, 0), 6)
    t = np.clip(1 - w * dark, tmin, 1)
    t = cv2.resize(t, (W, H), interpolation=cv2.INTER_CUBIC)
    if skymask is not None: t = t * (1 - skymask) + skymask   # pas de dehaze sur le ciel
    J = (f - A) / t[..., None] + A
    return np.clip(J, 0, 255).astype(np.uint8)
