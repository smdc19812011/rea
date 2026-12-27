"""Draws the textures props need: agent desktops, vending front, whiteboard, building facades."""
import os, random
from PIL import Image, ImageDraw, ImageFilter
D = os.environ.get('ART_SRC', '/tmp/art-src') + '/gen/'
os.makedirs(D, exist_ok=True)
R = random.Random(4)


def new(w, h, c):
    i = Image.new('RGB', (w, h), c)
    return i, ImageDraw.Draw(i)


for n, (bar, acc) in enumerate([('#0f5c66', '#2bb3a3'), ('#26375e', '#5b8def'), ('#5a2740', '#e8875a')]):
    i, d = new(540, 320, '#eef2f4')
    d.rectangle((0, 0, 540, 26), bar); d.rectangle((0, 26, 92, 320), '#d8e0e4')
    for k in range(9): d.rectangle((10, 40 + k * 30, 78, 50 + k * 30), '#9fb0b8' if k != 2 else acc)
    d.rectangle((104, 38, 330, 130), '#ffffff'); d.ellipse((114, 48, 160, 94), acc)
    for k in range(4): d.rectangle((172, 52 + k * 18, 172 + R.randint(70, 140), 60 + k * 18), '#6d7f88')
    d.rectangle((344, 38, 528, 180), '#ffffff')
    for k in range(7): h = R.randint(20, 110); d.rectangle((358 + k * 23, 168 - h, 374 + k * 23, 168), acc if k % 3 else bar)
    d.rectangle((104, 142, 330, 308), '#ffffff')
    for k in range(8): d.rectangle((114, 154 + k * 18, 114 + R.randint(90, 205), 161 + k * 18), '#8b9aa2' if k % 2 else '#b9c5ca')
    d.rectangle((344, 192, 528, 308), '#ffffff'); d.rectangle((356, 204, 440, 232), '#38a169'); d.rectangle((450, 204, 516, 232), '#e05252')
    for k in range(3): d.rectangle((356, 246 + k * 20, 356 + R.randint(80, 150), 254 + k * 20), '#a8b6bd')
    i.save(f'{D}ui{n}.png')

for n, bg in enumerate(['#b3261e', '#0d5f6b']):
    i, d = new(400, 800, bg)
    d.rectangle((26, 40, 292, 640), '#fdf6df')
    for r in range(6):
        d.rectangle((26, 128 + r * 100, 292, 138 + r * 100), '#8f9499')
        for c in range(5):
            col = R.choice(['#d0342c', '#f2a71b', '#1f7a4d', '#2563a8', '#f0f0f0', '#6b3fa0', '#e86a33'])
            x = 36 + c * 51; d.rounded_rectangle((x, 62 + r * 100, x + 38, 128 + r * 100), 8, col); d.rectangle((x + 6, 84 + r * 100, x + 32, 104 + r * 100), '#ffffff')
    d.rectangle((316, 120, 380, 180), '#7fe0c0')
    for k in range(12): d.rectangle((318 + k % 3 * 21, 200 + k // 3 * 24, 334 + k % 3 * 21, 218 + k // 3 * 24), '#d8dde0')
    d.rectangle((40, 680, 280, 750), '#15171a')
    i.save(f'{D}vend{n}.png')

i, d = new(640, 400, '#f7f9fa')
d.line([(60, 300), (170, 220), (270, 250), (380, 150), (560, 90)], '#0f7c86', 8)
for x in (60, 170, 270, 380, 560): d.line([(x, 330), (x, 320)], '#444', 4)
d.line([(50, 330), (590, 330)], '#444', 5)
for k in range(3): d.line([(60, 50 + k * 24), (60 + R.randint(140, 240), 50 + k * 24)], '#c0392b' if k == 0 else '#34495e', 6)
i.save(D + 'board.png')

# facades: colour + night windows, 8 x 8 bays each
for n, (wall, glass, fx, fy) in enumerate([('#b9b4a8', '#3f5666', .16, .28), ('#74868f', '#40596a', .05, .1), ('#cfc7b8', '#4a5b66', .24, .34), ('#8b6f5e', '#3b4c58', .22, .3), ('#e4e2dc', '#41606f', .1, .42), ('#55666f', '#33495a', .03, .06)]):
    s = 64
    i, d = new(s * 8, s * 8, wall); j, e = new(s * 8, s * 8, '#000000')
    for a in range(8):
        for b in range(8):
            box = (a * s + s * fx, b * s + s * fy * .6, a * s + s * (1 - fx), b * s + s * (1 - fy * .4))
            t = R.uniform(-16, 34)      # one shift for all channels keeps the glass neutral
            g = tuple(max(0, min(255, int(int(glass[q:q + 2], 16) + t))) for q in (1, 3, 5))
            d.rectangle(box, g); d.line([(box[0], box[1]), (box[2], box[1])], '#22303a', 3)
            d.line([((box[0] + box[2]) / 2, box[1]), ((box[0] + box[2]) / 2, box[3])], wall, 3)
            if R.random() < .42: e.rectangle(box, R.choice(['#ffd48a', '#ffe7bd', '#ffc56b', '#cfe6ff']))
    i.save(f'{D}wall{n}.png'); j.save(f'{D}lit{n}.png')
