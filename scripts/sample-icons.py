# Draws a small flat icon for each sample medicine: the package by dosage form, coloured and marked by what it is for.
import re, json, sys
src = open('/home/claude/yamam-pharmacy/src/seed.ts', encoding='utf-8').read()
rows = json.loads(re.search(r'const SAMPLE: Row\[\] = (\[.*?\]);\n', src, re.S).group(1))

# purpose → (colour, symbol); first keyword match wins (Latin name + Arabic description)
P = [
 (r'قمل|جرب|ROLIS|SCAP|MESRIN', ('#7a5c3e', 'bug')),
 (r'سعال|بلغم|HUSTA|CHICUM|SPAN|ROYTUS|MOCU', ('#2f7fc1', 'lungs')),
 (r'شمس|SUN', ('#e8962e', 'sun')),
 (r'تفتيح|تبييض|بشرة|نضارة|تقشير|حب الشباب|SERUM|WHITE', ('#d0638f', 'spark')),
 (r'شعر|SHAMPOO|ROXDIL|ROXIDIL|DR PAN|قشرة', ('#8a5a2b', 'hair')),
 (r'غسول نسائي|SILVALACT', ('#b05aa8', 'female')),
 (r'مفاصل|عظام|BONA|FLEX|JOINTA|كالسيوم', ('#5f7d95', 'bone')),
 (r'قلب|CARDIO|أوميغا|OMEGA|زيت السمك|كارنيتين|CARNI', ('#d64545', 'heart')),
 (r'دماغ|ذكاء|ذاكرة|GINKO|SMART', ('#7b5cc4', 'brain')),
 (r'نظر|OPTI', ('#2a9d8f', 'eye')),
 (r'منوم|MELA', ('#3d4f9e', 'moon')),
 (r'حصيات|الرمل|الكلى|المسالك|KALI|RENA|NEFRO', ('#c9732b', 'kidney')),
 (r'مغص|غازات|هضمي|ملين|بروبيوتيك|BOLDO|SENA|CASTROY|ENTRA|ZINCOROY|METIKON', ('#3c9a5f', 'stomach')),
 (r'ألم|DICLO|ROYFIX', ('#e0533b', 'bolt')),
 (r'سكر|DIABO|SWEET', ('#1f8fb3', 'drop')),
 (r'حديد|FEROY|فوليك|FOLI', ('#b53a4c', 'drop')),
 (r'أمومة|PREGNA|نساء|WOMAN', ('#d05c8c', 'female')),
 (r'رجال|ROYMAN|بروستات|PROSTA|أرجنين|ARGIN', ('#2f6db5', 'male')),
 (r'تنحيف|FIT', ('#2bb3a0', 'scale')),
 (r'أطفال|MULTROY|ROZINC', ('#f0a02a', 'star')),
 (r'فيتامين|VITAMIN|D3|ROY E|MULTI|BION|ب كومبلكس|زنك', ('#43a047', 'star')),
]
def purpose(r):
    t = r[1] + ' ' + r[2] + ' ' + r[0]
    for k, v in P:
        if re.search(k, t, re.I): return v
    return ('#0f6b4f', 'leaf')

W = '#ffffff'
def sym(kind, c, cx, cy, s):
    """a symbol centred at cx,cy, about s px across, in colour c"""
    k = s / 20  # symbols drawn on a 20 grid around 0,0
    g = lambda body: f'<g transform="translate({cx} {cy}) scale({k:.3f})" fill="{c}" stroke="{c}">{body}</g>'
    return {
     'heart': g('<path stroke="none" d="M0 8C-9 2-10-4-7-7c2.5-2.5 5.5-1.5 7 1 1.5-2.5 4.5-3.5 7-1 3 3 2 9-7 15z"/>'),
     'bone': g('<path stroke="none" d="M-6-4a3 3 0 1 1-2.5-4.2A3 3 0 1 1-4.2-8.5L4.2-.1a3 3 0 1 1 4.3 4.3A3 3 0 1 1 4 8.5a3 3 0 1 1-4.2-2.5L-6-4z" transform="rotate(-8)"/>'),
     'brain': g('<path stroke="none" d="M-1-8c-3-2-7 0-7 3-3 1-3 5-1 6-1 3 2 6 5 5 1 2 4 2 4-1V-8zM1-8c3-2 7 0 7 3 3 1 3 5 1 6 1 3-2 6-5 5-1 2-4 2-4-1V-8z"/>'),
     'eye': g(f'<path fill="none" stroke-width="2.2" d="M-9 0c4-6 14-6 18 0-4 6-14 6-18 0z"/><circle r="3.2" stroke="none"/>'),
     'moon': g('<path stroke="none" d="M3-9A9 9 0 1 0 9 5 7 7 0 0 1 3-9z"/><circle cx="6" cy="-6" r="1.3" stroke="none"/>'),
     'drop': g('<path stroke="none" d="M0-10C4-4 7 0 7 3a7 7 0 0 1-14 0c0-3 3-7 7-13z"/>'),
     'leaf': g('<path stroke="none" d="M-8 8C-9-4-1-9 9-9 9 1 4 9-8 8z"/><path fill="none" stroke="#fff" stroke-width="1.4" d="M-7 7 4-4"/>'),
     'star': g('<path stroke="none" d="M0-10 2.9-3.1 10-3 4.5 1.7 6.2 9 0 5 -6.2 9-4.5 1.7-10-3-2.9-3.1z"/>'),
     'lungs': g('<path stroke="none" d="M-1.5-9h3v6l3 2c1-2 3-4 4.5-4 1.5 1 2 7 1 11-1 3-4 3-7 1-1-1-1.5-3-1.5-5L0-1l-1.5 2c0 2-.5 4-1.5 5-3 2-6 2-7-1-1-4-.5-10 1-11 1.5 0 3.5 2 4.5 4l3-2z"/>'),
     'stomach': g('<path fill="none" stroke-width="3.2" stroke-linecap="round" d="M-3-9v4c0 3 7 1 8 6s-3 8-8 8c-4 0-6-3-6-6"/>'),
     'kidney': g('<path stroke="none" d="M2-9c6 0 8 5 7 10s-5 8-9 7c-2-1-1-4-3-5s-4 1-5-2c-1-4 3-10 10-10z"/>'),
     'bolt': g('<path stroke="none" d="M2-10-7 2h6l-2 8 9-12H0z"/>'),
     'sun': g('<circle r="4.5" stroke="none"/>' + ''.join(f'<path stroke-width="2.2" stroke-linecap="round" d="M0-7.5V-10" transform="rotate({a})"/>' for a in range(0, 360, 45))),
     'spark': g('<path stroke="none" d="M0-10 2 -2 10 0 2 2 0 10-2 2-10 0-2-2z"/><path stroke="none" d="M6-9l.8 2.2L9-6l-2.2.8L6-3l-.8-2.2L3-6l2.2-.8z"/>'),
     'hair': g('<path fill="none" stroke-width="2.4" stroke-linecap="round" d="M-7 9C-9 1-5-6 0-9M0 9C-2 1 1-5 5-8M7 9C5 3 6-2 9-5"/>'),
     'bug': g('<ellipse rx="4.5" ry="6" cy="1.5" stroke="none"/><circle cy="-6" r="2.8" stroke="none"/><path fill="none" stroke-width="1.6" stroke-linecap="round" d="M-4-1l-5-2M-4 3h-5M-4 6l-4 3M4-1l5-2M4 3h5M4 6l4 3"/>'),
     'female': g('<circle cy="-3" r="5" fill="none" stroke-width="2.6"/><path stroke-width="2.6" stroke-linecap="round" d="M0 2v8M-3.5 6.5h7"/>'),
     'male': g('<circle cx="-2" cy="2" r="5" fill="none" stroke-width="2.6"/><path fill="none" stroke-width="2.6" stroke-linecap="round" d="M2-2l6-6M3-8h5v5"/>'),
     'scale': g('<rect x="-9" y="-8" width="18" height="17" rx="4" fill="none" stroke-width="2.4"/><path stroke-width="2.2" stroke-linecap="round" d="M0-1l3-3"/><circle r="1.6" stroke="none"/>'),
    }[kind]

def shade(c, f):
    r, g_, b = int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)
    m = (lambda v: max(0, min(255, int(v * f)))) if f < 1 else (lambda v: int(v + (255 - v) * (f - 1)))
    return '#%02x%02x%02x' % (m(r), m(g_), m(b))

def badge(kind, c, cx, cy, r=10):
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#fff"/>' + sym(kind, c, cx, cy, r * 1.25)

def pkg(form, c, kind, var):
    d, l = shade(c, .72), shade(c, 1.75)
    if form in ('مضغوطات', 'كبسولات', 'سوفت جل'):  # carton + a strip of pills in front
        pill = {'مضغوطات': '<circle cx="{x}" cy="54" r="3.6" fill="#fff" stroke="{d}" stroke-width="1"/>',
                'كبسولات': '<rect x="{x0}" y="50.5" width="9" height="7" rx="3.5" fill="{c}"/><rect x="{x}" y="50.5" width="4.5" height="7" rx="0" fill="#fff"/>',
                'سوفت جل': '<ellipse cx="{x}" cy="54" rx="4.2" ry="3.2" fill="#f2c14e" stroke="#c99a24" stroke-width=".8"/>'}[form]
        p = ''.join(pill.format(x=x, x0=x - 4.5, c=c, d=d) for x in (22, 32, 42))
        return (f'<rect x="13" y="8" width="38" height="40" rx="4" fill="{l}"/><rect x="13" y="8" width="38" height="13" rx="4" fill="{c}"/><rect x="13" y="16" width="38" height="5" fill="{c}"/>'
                + badge(kind, c, 32, 33, 9.5) + f'<rect x="14" y="48" width="36" height="12" rx="3" fill="#e9eef1" stroke="#c7d0d6"/>' + p)
    if form == 'فوار':  # tube of effervescent tablets with bubbles
        return (f'<rect x="21" y="12" width="22" height="46" rx="5" fill="{l}"/><rect x="20" y="6" width="24" height="9" rx="3" fill="{d}"/>'
                f'<rect x="21" y="40" width="22" height="18" rx="5" fill="{c}"/>' + badge(kind, c, 32, 28, 8.5)
                + f'<circle cx="49" cy="20" r="2.4" fill="none" stroke="{c}" stroke-width="1.4"/><circle cx="52" cy="30" r="1.6" fill="none" stroke="{c}" stroke-width="1.2"/><circle cx="14" cy="26" r="2" fill="none" stroke="{c}" stroke-width="1.3"/>')
    if form == 'ظروف':  # sachet with a zigzag top
        zz = ' '.join(f'L{14 + i * 4} {9 if i % 2 else 6}' for i in range(10))
        return (f'<path d="M14 6 {zz} L50 9 L50 56 Q50 58 48 58 L16 58 Q14 58 14 56 Z" fill="{l}"/><path d="M14 44h36v12q0 2-2 2H16q-2 0-2-2z" fill="{c}"/>'
                f'<path d="M14 14h36" stroke="{d}" stroke-width="1" stroke-dasharray="2 2"/>' + badge(kind, c, 32, 29, 9.5))
    if form == 'شراب':  # bottle, amber glass, cap in colour
        return (f'<rect x="26" y="4" width="12" height="8" rx="2" fill="{c}"/><path d="M26 12h12v5c6 2 9 6 9 11v26q0 6-6 6H23q-6 0-6-6V28c0-5 3-9 9-11z" fill="#a35d1c"/>'
                f'<path d="M20 22c2-2 4-3 6-3" stroke="#d9a066" stroke-width="2" fill="none" stroke-linecap="round"/><rect x="17" y="30" width="30" height="22" fill="#fff"/><rect x="17" y="30" width="30" height="4" fill="{c}"/>' + badge(kind, c, 32, 43, 7.5))
    if form == 'نقط':  # dropper bottle
        return (f'<path d="M29 3q3-2 6 0v9h-6z" fill="{d}"/><rect x="26" y="11" width="12" height="7" rx="2" fill="{c}"/><path d="M25 18h14v3c5 1 7 4 7 8v24q0 5-5 5H23q-5 0-5-5V29c0-4 2-7 7-8z" fill="{l}"/>'
                f'<rect x="18" y="33" width="28" height="18" fill="#fff"/>' + badge(kind, c, 32, 42, 7.5) + f'<path d="M52 10c2 3 3 4 3 6a3 3 0 0 1-6 0c0-2 1-3 3-6z" fill="{c}"/>')
    if form == 'بخاخ':  # spray bottle with trigger head
        return (f'<path d="M24 8h14l6 4v4h-6l-2 4h-10z" fill="{d}"/><path d="M44 12l5-1v3l-5 0z" fill="{d}"/><path d="M23 20h16v4c3 1 5 3 5 7v24q0 4-4 4H22q-4 0-4-4V31c0-4 2-6 5-7z" fill="{l}"/>'
                f'<rect x="18" y="33" width="26" height="18" fill="{c}"/>' + badge(kind, c, 31, 42, 7.5) + f'<path d="M52 9l5-3M52 12h6M52 15l5 3" stroke="{c}" stroke-width="1.6" stroke-linecap="round"/>')
    if form in ('شامبو', 'غسول'):  # tall flip-top bottle
        return (f'<rect x="25" y="3" width="14" height="9" rx="3" fill="{d}"/><path d="M22 12h20q4 0 5 5l3 36q0 6-6 6H20q-6 0-6-6l3-36q1-5 5-5z" fill="{l}"/>'
                f'<path d="M17 24h30l2 22H15z" fill="{c}"/>' + badge(kind, c, 32, 35, 8.5))
    if form == 'سيروم':  # glass dropper with rubber bulb
        return (f'<path d="M27 3q5-3 10 0v8H27z" fill="{d}"/><rect x="25" y="10" width="14" height="6" rx="1.5" fill="#c9a96e"/><rect x="18" y="16" width="28" height="42" rx="7" fill="{l}" stroke="{c}" stroke-width="1.5"/>'
                f'<rect x="20" y="40" width="24" height="16" rx="5" fill="{c}" opacity=".35"/><path d="M31 16v22" stroke="#fff" stroke-width="2"/>' + badge(kind, c, 32, 31, 7.5))
    if form == 'كريم':  # tube
        return (f'<path d="M16 8h32l-4 38H20z" fill="{l}"/><rect x="15" y="5" width="34" height="5" rx="1.5" fill="{d}"/><path d="M20 46h24v5q0 2-2 2H22q-2 0-2-2z" fill="{d}"/><rect x="27" y="53" width="10" height="7" rx="2" fill="{c}"/>'
                f'<path d="M18 16h28l-1.6 18H19.6z" fill="{c}"/>' + badge(kind, c, 32, 25, 7.5))
    raise SystemExit('form? ' + form)

out = {}
for i, r in enumerate(rows):
    c, kind = purpose(r)
    body = pkg(r[3], c, kind, i)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" data-yp="1">{body}</svg>'
    out[r[8] or r[1] + '|' + r[4]] = svg
json.dump(out, open('/tmp/icons/icons.json', 'w'), ensure_ascii=False)  # then: copy into src/sampleIcons.ts (SAMPLE_ICONS)
html = '<html><body style="margin:0;background:#f5f7f6;display:grid;grid-template-columns:repeat(10,110px);gap:6px;padding:8px;font:10px sans-serif">' + ''.join(
    f'<div style="background:#fff;border-radius:10px;padding:6px;text-align:center">{s.replace("width=\"64\" height=\"64\"", "width=\"84\" height=\"84\"")}<br>{r[1][:16]}</div>' for s, r in zip(out.values(), rows)) + '</body></html>'
open('/tmp/icons/grid.html', 'w').write(html)
print(len(out), sum(len(s) for s in out.values()))
