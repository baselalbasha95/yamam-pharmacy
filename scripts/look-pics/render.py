#!/usr/bin/env python3
"""The 3D medicine packs of the extra looks: public/looks/<form>-<colour>.webp and src/lookPacks.json (where the name goes on each form).
   npx vite scripts/look-pics --port 8931 &   python3 scripts/look-pics/render.py [form ...]"""
import base64, fcntl, io, json, os, sys
import numpy as np
from PIL import Image, ImageEnhance
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); OUT = os.path.join(ROOT, 'public', 'looks'); os.makedirs(OUT, exist_ok=True)
META = os.path.join(ROOT, 'src', 'lookPacks.json'); meta = {}
N = 280  # picture size
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']); g = b.new_page(viewport={'width': 500, 'height': 500})
    g.on('pageerror', lambda e: print('E', e)); g.goto('http://127.0.0.1:8931/index.html'); g.wait_for_function('window.READY')
    for f in sys.argv[1:] or g.evaluate('FORMS'):
        for c in g.evaluate('COLORS'):
            r = g.evaluate('([f, c]) => shoot(f, c)', [f, c]); im = Image.open(io.BytesIO(base64.b64decode(r['png'].split(',')[1]))).convert('RGBA')
            a = np.asarray(im)[..., 3]; ys, xs = np.where(a > 225); x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
            s = min(N * .78 / (x1 - x0), N * .84 / (y1 - y0)); dx, dy = int(N * .47 - (x0 + x1) / 2 * s), int(N * .925 - y1 * s)
            im2 = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS); out = Image.new('RGBA', (N, N)); out.paste(im2, (dx, dy))
            q = np.asarray(out).copy(); q[..., 3] = (q[..., 3] * np.clip((N - np.arange(N)) / 24, 0, 1)[None, :]).astype('uint8'); out = Image.fromarray(q)
            rgb = ImageEnhance.Color(out.convert('RGB')).enhance(1.2); Image.merge('RGBA', (*rgb.split(), out.getchannel('A'))).save(os.path.join(OUT, f'{f}-{c}.webp'), quality=82, method=6)
            if r['at']: meta[f] = [round(v, 4) for x, y in r['at'] for v in ((x * im.width * s + dx) / N, (y * im.height * s + dy) / N)]
with open(META, 'a+') as fh:  # several runs may work side by side, each on its own forms
    fcntl.flock(fh, fcntl.LOCK_EX); fh.seek(0); old = fh.read(); meta = {**(json.loads(old) if old else {}), **meta}; fh.seek(0); fh.truncate(); json.dump(meta, fh, separators=(',', ':'), sort_keys=True)
print(len(os.listdir(OUT)), 'pictures', sum(os.path.getsize(os.path.join(OUT, x)) for x in os.listdir(OUT)) // 1024, 'KB')
