"""Grades the renders, trims them and packs atlases for the game: python pack.py"""
import glob, json, os
from PIL import Image, ImageEnhance, ImageFilter
import numpy as np
from multiprocessing import Pool

SRC = os.environ.get('ART_OUT', '/tmp/art')
ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, '../app/src/main/assets/www/art/')
os.makedirs(OUT, exist_ok=True)
CAST = json.load(open(ROOT + '/cast.json'))


def grade(im, cut=26, sat=1.16):
    """Undo tone-mapping haze with a mild S-curve; drop the faint square left by the shadow catcher."""
    a = np.asarray(im.convert('RGBA')).astype(np.float32) / 255
    c, al = a[..., :3], a[..., 3:]
    c = np.clip((c - 0.035) / 0.9, 0, 1)
    c = c * 0.45 + (c * c * (3 - 2 * c)) * 0.55
    g = c @ np.array([0.3, 0.59, 0.11], np.float32)
    c = np.clip(g[..., None] + (c - g[..., None]) * sat, 0, 1)
    if cut:
        k = cut / 255
        al = np.where(al < 0.97, np.clip((al - k) / (0.97 - k), 0, 1), 1)
    return Image.fromarray((np.concatenate([c, al], -1) * 255 + 0.5).astype(np.uint8), 'RGBA')


def atlas(items, width, name, quality=80):
    """items: (key, image, origin x, origin y). Shelf packing, tallest first."""
    out, cut = {}, []
    for k, im, ox, oy in items:
        b = im.getchannel('A').point(lambda v: 255 * (v > 3)).getbbox()
        cut.append((k, im.crop(b), ox - b[0], oy - b[1]))
    x = y = row = 0
    place = []
    for k, im, ox, oy in sorted(cut, key=lambda t: -t[1].height):
        if x + im.width + 2 > width: x, y, row = 0, y + row + 2, 0
        place.append((im, x, y)); out[k] = [x, y, im.width, im.height, round(ox, 1), round(oy, 1)]
        x += im.width + 2; row = max(row, im.height)
    sheet = Image.new('RGBA', (width, y + row))
    for im, a, b in place: sheet.paste(im, (a, b))
    sheet.save(OUT + name, quality=quality, method=int(os.environ.get('ART_METHOD', 6)))
    return out


art = {'people': {}, 'props': {}, 'cast': {}}
ids = {}
for k, v in CAST.items():
    art['cast'][k] = {s: [p.split('/')[-1] for p in v[s]] for s in 'fm'}
    for p in v['f'] + v['m']: ids[p.split('/')[-1]] = 1
short = {n: ''.join(w[0].lower() for w in n.split('_')[:2]) + n[-2:] for n in ids}
art['cast'] = {k: {s: [short[n] for n in l] for s, l in v.items()} for k, v in art['cast'].items()}
# extra outfits: model -> hue turn applied to clothes only
RECOLOR = {'Female_Adult_01': 0.62, 'Female_Adult_03': 0.7, 'Male_Adult_06': 0.6, 'Male_Adult_16': 0.45, 'Male_Adult_17': 0.38}


def redye(im, turn, blue, face):
    a = np.asarray(im); h = np.asarray(im.convert('RGB').convert('HSV')).astype(np.int16)
    hue, sat, val = h[..., 0] / 255 * 360, h[..., 1], h[..., 2]
    jeans = (hue > 170) & (hue < 240) & (sat < (120 if blue else 256))
    cloth = ((hue > 48) & (hue < 352) | (sat > 185) & ((hue < 8) | (hue > 340))) & (sat > 45) & (val > 30) & ~jeans
    if face: cloth[:int(len(a) * 0.68)] = False      # leave lips and eyes alone
    new = h.copy(); new[..., 0] = (h[..., 0] + int(turn * 255)) % 256; new[..., 1] = (h[..., 1] * 0.75).astype(np.int16)
    rgb = np.asarray(Image.fromarray(new.astype(np.uint8), 'HSV').convert('RGB'))
    m = np.asarray(Image.fromarray((cloth * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32)[..., None] / 255
    out = a.copy(); out[..., :3] = (a[..., :3] * (1 - m) + rgb * m).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def person(job):
    n, s, turn = job
    look = (lambda im, *k: redye(grade(im, *k), turn, n in ('Male_Adult_16', 'Male_Adult_17'), bool(k))) if turn else grade
    fr = sorted(glob.glob(f'{SRC}/people/{n}/*[0-9].png'))
    if not os.path.exists(f'{SRC}/people/{n}/face.png'): return s, None
    m = atlas([(os.path.basename(f)[:-4], look(Image.open(f)), 46 * 3, 50 * 3) for f in fr], 1024, f'{s}.webp')
    sets = {}
    for k in sorted(m): sets.setdefault(k[:-2], []).append(m[k])
    f = look(Image.open(f'{SRC}/people/{n}/face.png'), 0)
    ramp = Image.linear_gradient('L').resize(f.size)
    bg = Image.composite(Image.new('RGB', f.size, '#7fa3a6'), Image.new('RGB', f.size, '#dbe8e6'), ramp).convert('RGBA')
    bg.alpha_composite(f); bg.convert('RGB').save(f'{OUT}{s}-face.webp', quality=84)
    return s, sets


jobs = [(n, s, 0) for n, s in short.items()] + [(n, short[n] + 'x', t) for n, t in RECOLOR.items()]
for n in RECOLOR: art['cast']['agent']['f' if 'Female' in n else 'm'].append(short[n] + 'x')
with Pool(4) as pool:
    for s, sets in pool.map(person, jobs, 1):
        if sets: art['people'][s] = sets
        else: print('not rendered', s)

small, big = [], []
for f in sorted(glob.glob(SRC + '/props/*.png')):
    k, im = os.path.basename(f)[:-4], grade(Image.open(f))
    if k.startswith(('car', 'bus', 'palm')) or k == 'meet': big.append((k, im, 130 * 2.4, 160 * 2.4))
    else: small.append((k, im, 65 * 3, 95 * 3))
art['props'] = {**{k: [0, 3, *v] for k, v in atlas(small, 2048, 'props.webp', 84).items()}, **{k: [1, 2.4, *v] for k, v in atlas(big, 2048, 'big.webp', 84).items()}}

for k in ('ops', 'support', 'raw'):
    p = f'{SRC}/places/{k}.png'
    if os.path.exists(p): grade(Image.open(p), 0).save(f'{OUT}{k}.webp', quality=86, method=int(os.environ.get('ART_METHOD', 6)))
for k, haze in (('city_day', (196, 216, 230)), ('city_night', (24, 36, 64))):
    p = f'{SRC}/places/{k}.png'
    if not os.path.exists(p): continue
    im = np.asarray(grade(Image.open(p), 0, 1.05)).astype(np.float32)
    h, w = im.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); yy /= h; xx = np.abs(xx / w - 0.5) * 2
    far = np.clip((0.72 - yy) / 0.62, 0, 1)[..., None]
    im[..., :3] = im[..., :3] * (1 - far * 0.72) + np.array(haze, np.float32) * far * 0.72
    im[..., 3] *= np.clip(yy / 0.3, 0, 1) * np.clip((1 - xx) / 0.12, 0, 1) * np.clip((1 - yy) / 0.06, 0, 1)
    Image.fromarray(im.astype(np.uint8), 'RGBA').save(f'{OUT}{k}.webp', quality=76, method=int(os.environ.get('ART_METHOD', 6)))
json_s = json.dumps(art, separators=(',', ':'))
open(OUT + 'art.js', 'w').write('/* Generated by art/pack.py. Sprite rectangles: x, y, width, height, origin x, origin y. */\nconst ART = ' + json_s + ';\n')
print({k: len(v) for k, v in art.items()}, sum(os.path.getsize(f) for f in glob.glob(OUT + '*')) // 1024, 'KB')
for k, top, low in (('day', (1, 1, 1), (1.02, 1.0, .97)), ('dusk', (.5, .5, .78), (1.08, .74, .56)), ('night', (.32, .5, 1.0), (.5, .62, 1.05))):
    im = np.asarray(Image.open(f'{SRC}/places/sky_{k}.png').convert('RGB')).astype(np.float32)
    t = np.linspace(0, 1, len(im), dtype=np.float32)[:, None, None]
    im = im * (np.array(top, np.float32) * (1 - t) + np.array(low, np.float32) * t)
    Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(f'{OUT}sky_{k}.webp', quality=86, method=int(os.environ.get('ART_METHOD', 6)))
