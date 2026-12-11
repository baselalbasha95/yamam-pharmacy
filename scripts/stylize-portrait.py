#!/usr/bin/env python3
"""Turn a person's photo into the soft "illustrated" portrait used on the customer page (public/owner.jpg).

  python3 scripts/stylize-portrait.py IN.jpg OUT.jpg [--level 1|2|3] [--bg green|rose|blue|violet|amber] [--face X,Y,W,H]

--face: the face box in pixels of the original photo (look at the photo and estimate it). Without it the script tries
OpenCV's face detector if its data file exists, otherwise it assumes the face is in the upper middle.

level 1 = light painting (features very close to the photo), 2 = flat illustration (default, the current look),
3 = stronger cartoon (fewer colours, thicker lines). Crops head and shoulders around the detected face,
removes the background (GrabCut), fixes green/colour casts using the headscarf/white areas, and puts the person
on a soft brand-coloured background with a white rim. Needs: pip install opencv-python-headless numpy
"""
import argparse, cv2, numpy as np

BG = {'green': ([200, 240, 201], [87, 95, 29]), 'rose': ([222, 214, 252], [90, 40, 110]), 'blue': ([250, 226, 200], [110, 60, 20]),
      'violet': ([250, 214, 226], [110, 40, 80]), 'amber': ([200, 236, 252], [20, 70, 120])}

def km(img, k):
    z = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(np.float32)
    _, l, c = cv2.kmeans(z, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, .5), 3, cv2.KMEANS_PP_CENTERS)
    return cv2.cvtColor(c.astype(np.uint8)[l.flatten()].reshape(img.shape), cv2.COLOR_LAB2BGR)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out')
    ap.add_argument('--level', type=int, default=2, choices=[1, 2, 3]); ap.add_argument('--bg', default='green', choices=list(BG)); ap.add_argument('--face', default='')
    a = ap.parse_args()
    im = cv2.imread(a.src); assert im is not None, 'cannot read image'
    H0, W0 = im.shape[:2]
    faces = []
    if a.face: faces = [tuple(int(v) for v in a.face.split(','))]
    else:
        import os
        path = os.path.join(getattr(getattr(cv2, 'data', None), 'haarcascades', ''), 'haarcascade_frontalface_default.xml')
        if os.path.exists(path):
            faces = list(cv2.CascadeClassifier(path).detectMultiScale(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), 1.1, 6, minSize=(max(40, W0 // 30),) * 2))
    if len(faces):
        x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
        cx, cy, side = x + w // 2, y + int(h * 1.05), int(max(w, h) * 3.1)     # head + shoulders
    else:
        cx, cy, side = W0 // 2, H0 // 3, min(W0, H0); w = h = side // 4
    x0, y0 = max(0, cx - side // 2), max(0, cy - side // 2)
    c = im[y0:y0 + side, x0:x0 + side]; c = cv2.resize(c, (740, 740), interpolation=cv2.INTER_AREA); H, W = c.shape[:2]
    k = 740 / side
    fx, fy = (x + w / 2 - x0) * k if len(faces) else W / 2, (y + h / 2 - y0) * k if len(faces) else H * .32
    fr = (w * k * .62, h * k * .8)
    # background removal
    m = np.zeros((H, W), np.uint8); bgd = np.zeros((1, 65)); fgd = np.zeros((1, 65))
    cv2.grabCut(c, m, (int(W * .12), int(H * .05), int(W * .76), int(H * .94)), bgd, fgd, 6, cv2.GC_INIT_WITH_RECT)
    m = np.where((m == 1) | (m == 3), 255, 0).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m); m = np.where(lab == 1 + np.argmax(st[1:, 4]), 255, 0).astype(np.uint8) if n > 1 else m
    m = cv2.GaussianBlur(cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))), (5, 5), 0)
    # colour cast: brightest part of the person ≈ white
    f = c.astype(np.float32); sel = (m > 200) & (cv2.cvtColor(c, cv2.COLOR_BGR2GRAY) > np.percentile(cv2.cvtColor(c, cv2.COLOR_BGR2GRAY)[m > 200], 92))
    ref = f[sel].mean(0) if sel.sum() > 200 else np.array([235, 235, 235]); f = np.clip(f * (240 / np.maximum(ref, 1)), 0, 255)
    f[..., 2] = np.clip(f[..., 2] * 1.03 + 5, 0, 255); c = f.astype(np.uint8)
    sm = c.copy()
    for _ in range(3 + a.level): sm = cv2.bilateralFilter(sm, 9, 26 + 6 * a.level, 7)
    fm = np.zeros((H, W), np.float32); cv2.ellipse(fm, (int(fx), int(fy)), (int(fr[0]), int(fr[1])), 0, 0, 360, 1, -1); fmb = cv2.GaussianBlur(fm, (0, 0), 12)[..., None]
    # quantise the face on its own box, so its colours come from skin, eyes and lips only
    bx0, by0 = max(0, int(fx - fr[0] * 1.3)), max(0, int(fy - fr[1] * 1.3)); bx1, by1 = min(W, int(fx + fr[0] * 1.3)), min(H, int(fy + fr[1] * 1.3))
    face = sm.copy(); face[by0:by1, bx0:bx1] = km(sm[by0:by1, bx0:bx1], {1: 16, 2: 11, 3: 8}[a.level]); face = cv2.addWeighted(face, {1: .45, 2: .75, 3: .9}[a.level], sm, {1: .55, 2: .25, 3: .1}[a.level], 0)
    rest = km(cv2.bilateralFilter(sm, 9, 50, 12), {1: 12, 2: 8, 3: 6}[a.level])
    cel = cv2.medianBlur((face * fmb + rest * (1 - fmb)).astype(np.uint8), 3)
    e = cv2.GaussianBlur(cv2.Canny(cv2.cvtColor(cv2.GaussianBlur(sm, (5, 5), 0), cv2.COLOR_BGR2GRAY), 45, 120), (3, 3), 0).astype(np.float32) / 255
    if a.level == 3: e = cv2.dilate(e, np.ones((2, 2), np.uint8))
    wgt = e * ({1: .2, 2: .35, 3: .5}[a.level] * fmb[..., 0] + {1: .45, 2: .7, 3: .85}[a.level] * (1 - fmb[..., 0]))
    cel = (cel * (1 - wgt[..., None]) + np.array([50, 52, 70], np.float32) * wgt[..., None]).astype(np.uint8)
    hsv = cv2.cvtColor(cel, cv2.COLOR_BGR2HSV).astype(np.float32); person = (m / 255.) * (1 - fmb[..., 0])
    hsv[..., 1] *= (1 - person * .85); hsv[..., 2] = np.clip(hsv[..., 2] * 1.03 + 4, 0, 255)
    cel = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
    yy, xx = np.mgrid[0:H, 0:W]; d = np.clip(np.sqrt((xx - W * .5) ** 2 + (yy - H * .32) ** 2) / (W * .78), 0, 1)[..., None]
    c1, c2 = (np.array(v, np.float32) for v in BG[a.bg]); bg = c1 * (1 - d) + c2 * d
    rim = cv2.GaussianBlur(cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))), (9, 9), 0).astype(np.float32) / 255
    bg = bg * (1 - rim[..., None]) + 255 * rim[..., None]; al = (m.astype(np.float32) / 255)[..., None]
    out = (cel * al + bg * (1 - al)).astype(np.uint8)
    cv2.imwrite(a.out, cv2.resize(out, (560, 560), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 86])

if __name__ == '__main__':
    main()
