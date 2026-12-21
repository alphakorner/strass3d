import os, sys, cv2, time
sys.path.insert(0, '/home/user/sky'); from sky import process, src
names = [f'i{i:03d}' for i in range(72)] + [f's{j:03d}' for j in range(575)]
if len(sys.argv) > 1: names = names[::-1]
while True:
    left = 0
    for o in ('p', 'l'):
        os.makedirs(f'/home/user/render/frames6/{o}', exist_ok=True)
        for n in names:
            dst = f'/home/user/render/frames6/{o}/{n}.jpg'
            if os.path.exists(dst): continue
            s = src(o, n)
            if not os.path.exists(s): left += 1; continue
            im = cv2.imread(s)
            if im is None: left += 1; continue
            res = process(cv2.cvtColor(im, cv2.COLOR_BGR2RGB), n)
            cv2.imwrite(dst + '.tmp.jpg', cv2.cvtColor(res, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 95]); os.replace(dst + '.tmp.jpg', dst)
    if left == 0: print('FINI'); break
    time.sleep(60)
