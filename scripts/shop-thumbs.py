#!/usr/bin/env python3
"""Thumbnails of every counter, shelf, sign and small-cabinet design for the 3D shop's pickers (public/shop3d/<id>.jpg).
Run after `npm run build` with the local server up (/tmp/up.sh or wrangler dev), whenever a design in src/shop3d/models.ts changes:
    BASE=http://127.0.0.1:8787/ python3 scripts/shop-thumbs.py
Needs opencv-python and Playwright; Chromium draws with software WebGL (SwiftShader)."""
import os, re, cv2, numpy as np
from playwright.sync_api import sync_playwright
BASE = os.environ.get('BASE', 'http://127.0.0.1:8787/'); OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'shop3d')
src = open(os.path.join(os.path.dirname(__file__), '..', 'src', 'shop3d', 'models.ts')).read()
counters = re.search(r"export type CounterStyle = ([^;]+);", src).group(1).replace("'", '').replace(' ', '').split('|')
shelves = re.search(r"export type ShelfStyle = ([^;]+);", src).group(1).replace("'", '').replace(' ', '').split('|')
STYLE = "{counter:'%s',shelf:'%s',layout:'back',wood:'light',wall:'wood',accent:'theme',light:'day'}"
CAM = "(()=>{const s=window.__shop3d;s.cam.position.set(%s);s.controls.target.set(%s);s.controls.update();s.invalidate();})()"
with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = br.new_context(viewport={'width': 1000, 'height': 1000}).new_page()
    pg.goto(BASE + 'shop?gl=force'); pg.wait_for_function('window.__shop3d && window.__shop3d.ready', timeout=90000); pg.wait_for_timeout(2500)
    pg.add_style_tag(content='.sgl-playbox,.s3-zoom,.sgl-prog,.sgl-back{display:none!important}')
    def shot(name):
        pg.wait_for_timeout(900); pg.locator('.sgl-canvas').screenshot(path='/tmp/_thumb.png'); im = cv2.imread('/tmp/_thumb.png'); h, w = im.shape[:2]
        cw = min(w, int(h * 4 / 3)); ch = int(cw * 3 / 4); im = im[(h - ch) // 2:(h - ch) // 2 + ch, (w - cw) // 2:(w - cw) // 2 + cw]
        cv2.imwrite(os.path.join(OUT, name + '.jpg'), cv2.resize(im, (240, 180), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 74]); print(name, flush=True)
    for c in counters:  # the counter at the back-left, seen from the customer's side
        pg.evaluate("window.__shop3d.setStyle(%s)" % (STYLE % (c, 's1'))); pg.evaluate(CAM % ('2.75,1.45,-1.35', '1.32,0.62,-3.5')); shot(c)
    pg.evaluate("window.__shop3d.setStyle(%s)" % (STYLE % ('k1', 's1')).replace("layout:'back'", "layout:'window'"))
    pg.evaluate("(()=>{const s=window.__shop3d; if (s.person) s.person.visible=false;})()")  # she stands between the camera and shelves B in this layout
    for sh in shelves:  # shelves B on the back wall, nothing in front of them in the window layout
        pg.evaluate("window.__shop3d.setStyle(%s)" % (STYLE % ('k1', sh)).replace("layout:'back'", "layout:'window'")); pg.evaluate(CAM % ('2.2,1.3,-2.15', '1.38,1.12,-4.6')); shot(sh)
    # the street signs, seen from the pavement (sign-<shape>.jpg)
    signs = re.search(r"export type SignShape = ([^;]+);", open(os.path.join(os.path.dirname(__file__), '..', 'src', 'shop3d', 'signs.ts')).read()).group(1).replace("'", '').replace(' ', '').split('|')
    for sg in signs:
        pg.evaluate("window.__shop3d.setStyle(%s)" % (STYLE % ('k1', 's1')).replace("layout:'back'", "layout:'window'").replace("light:'day'", "light:'day',sign:'%s',signColor:'accent',signMark:'dove'" % sg)); pg.evaluate(CAM % ('2.65,3.4,4.3', '2.65,3.5,0')); shot('sign-' + sg)
    # the small display cabinet beside the back-room door (nook-<id>.jpg; 'std' = without it)
    for nk in ['std', 'n7', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6']:
        pg.evaluate("window.__shop3d.setStyle(%s)" % (STYLE % ('k11', 's11')).replace("layout:'back'", "layout:'window'").replace("wall:'wood'", "wall:'white'").replace("light:'day'", "light:'cove',nook:'%s'" % nk)); pg.evaluate(CAM % ('3.3,1.45,-2.9', '1.9,1.15,-4.8')); shot('nook-' + nk)
    br.close()
