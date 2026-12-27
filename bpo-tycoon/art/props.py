"""Renders furniture and props: python props.py [name...]"""
import re
from rig import *
import rig

PH, GEN = SRC + '/ph/', SRC + '/gen/'
DATA = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../app/src/main/assets/www/data.js')).read()
TINTS = dict(re.findall(r"^  (\w+): \{ name: '[^']+', rate:.*?color: '(#\w+)'", DATA, re.M))
TINTS['none'] = '#9aa5a8'


def ph(name, x=0, y=0, z=0, h=None, turn=0.0):
    """Poly Haven model (CC0), scaled to height h."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{PH}{name}/{name}.gltf')
    new = [o for o in bpy.data.objects if o not in before]
    e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in new if o.type == 'MESH' for c in o.bound_box]
    lo, hi = [Vector(f(p[i] for p in pts) for i in range(3)) for f in (min, max)]
    k = h / (hi.z - lo.z) if h else 1
    for o in new:
        if not o.parent: o.parent = e
    e.scale = (k, k, k); e.rotation_euler.z = turn
    c = Matrix.Rotation(turn, 3, 'Z') @ Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, 0))
    e.location = (x - c.x * k, -y - c.y * k, z - lo.z * k)
    return e


def screen(o, tex, strength=1.3, axis='y-'):
    """Put an emissive picture on one face of a box."""
    m = mat('scr' + tex, '#000000', 0.25, emit='#ffffff', strength=strength, tex=GEN + tex)
    o.data.materials.append(m)
    i = len(o.data.materials) - 1
    want = {'y-': Vector((0, -1, 0)), 'y+': Vector((0, 1, 0))}[axis]
    uv = o.data.uv_layers.active or o.data.uv_layers.new()
    for p in o.data.polygons:
        if p.normal.dot(want) > 0.9:
            p.material_index = i
            xs = [o.data.vertices[v].co for v in p.vertices]
            x0, x1, z0, z1 = min(v.x for v in xs), max(v.x for v in xs), min(v.z for v in xs), max(v.z for v in xs)
            for li in p.loop_indices:
                v = o.data.vertices[o.data.loops[li].vertex_index].co
                u = (v.x - x0) / (x1 - x0)
                uv.data[li].uv = (u if axis == 'y-' else 1 - u, (v.z - z0) / (z1 - z0))


def monitor(x, y, face, ui=None, z=0.74):
    """face +1: the screen looks toward +y (at the viewer)."""
    b = mat('mon', '#111316', 0.35)
    cyl(x, y - face * 0.06, z, 0.1, 0.012, b)
    box(x, y - face * 0.06, z, 0.045, 0.03, 0.26, b)
    box(x, y, z + 0.13, 0.56, 0.032, 0.335, b, 0.008)
    if ui is not None:
        s = box(x, y + face * 0.018, z + 0.142, 0.535, 0.004, 0.31, None, 0)
        screen(s, f'ui{ui}.png', axis='y-' if face > 0 else 'y+')


def desk_kit(x, y, face, z=0.74, seed=0):
    """keyboard, mouse, and some life"""
    dark, white = mat('kb', '#1c1f24', 0.5), mat('cup', '#f3f1ec', 0.25, coat=0.5)
    box(x - 0.02, y + face * 0.27, z, 0.42, 0.13, 0.018, dark, 0.005)
    keys = mat('keys', '#30353d', 0.6)
    for r in range(4):
        for c in range(13): box(x - 0.21 + c * 0.031, y + face * 0.27 - 0.045 + r * 0.03, z + 0.018, 0.026, 0.024, 0.006, keys, 0)
    box(x + 0.29, y + face * 0.27, z, 0.06, 0.1, 0.028, dark, 0.012)
    if seed % 3 == 0:
        cyl(x + 0.44, y + face * 0.12, z, 0.036, 0.09, mat('mug' + str(seed), ['#c8402f', '#e8e4da', '#2b6e78'][seed // 3 % 3], 0.25, coat=0.6))
    if seed % 3 == 1:
        box(x - 0.43, y + face * 0.2, z, 0.15, 0.21, 0.012, mat('pad', '#f2d865', 0.8), 0, 0.15)
    if seed % 3 == 2:
        cyl(x + 0.45, y + face * 0.1, z, 0.03, 0.2, mat('bottle', '#7db7d8', 0.1, trans=0.6))


def desk2(tint, on, seed):
    top, leg = mat('top', '#e9e4d9', 0.45), mat('leg', '#c9ced2', 0.35, 0.7)
    fab = mat('fab' + tint, TINTS[tint], 0.9)
    box(0, 0, 0.71, TILE - 0.012, 1.36, 0.03, top, 0.006)
    box(0, 0, 0.6, 0.05, 1.1, 0.1, leg)
    for x in (-0.55, 0.55):
        for y in (-0.6, 0.6): box(x, y, 0, 0.045, 0.045, 0.71, leg)
    box(0, 0, 0.74, TILE - 0.02, 0.035, 0.33, fab, 0.01); box(0, 0, 1.07, TILE - 0.02, 0.045, 0.018, leg, 0.004)
    monitor(0, -0.26, -1); monitor(0, 0.26, 1, seed % 3 if on else None)
    desk_kit(0, -0.24, -1, seed=seed + 1); desk_kit(0, 0.24, 1, seed=seed)


def desk1(wood='#a9794e', tidy=False):
    m = mat('w' + wood, wood, 0.35, coat=0.3)
    leg = mat('leg', '#3b4047', 0.4, 0.6)
    box(0, 0.05, 0.71, 1.2, 0.75, 0.035, m, 0.008)
    for x in (-0.56, 0.56): box(x, 0.05, 0, 0.035, 0.68, 0.71, leg)
    box(0, 0.36, 0.25, 1.09, 0.02, 0.46, m, 0.004)
    monitor(0.02, 0.2, -1); desk_kit(0.02, 0.13, -1, seed=0)
    box(-0.44, 0.1, 0.745, 0.2, 0.28, 0.03, mat('paper', '#f7f5ee', 0.9), 0.002, 0.12)


def cabinet(color='#b9c0c6'):
    m, h = mat('cab' + color, color, 0.4, 0.2, coat=0.2), mat('hnd', '#6d747b', 0.3, 0.9)
    box(0, 0, 0, 1.05, 0.5, 1.15, m, 0.008)
    for x in (-0.262, 0.262):
        for k in range(3):
            box(x, 0.252, 0.05 + k * 0.365, 0.5, 0.02, 0.345, m, 0.006); box(x, 0.27, 0.24 + k * 0.365, 0.14, 0.014, 0.018, h, 0.004)
    ph('book_encyclopedia_set_01', -0.2, 0, 1.15, h=0.24)


def vending(k):
    body = mat(f'v{k}', ['#8f1e18', '#0a4954'][k], 0.3, coat=0.5)
    b = box(0, 0, 0.04, 0.95, 0.82, 1.83, body, 0.02)
    f = box(0, 0.412, 0.06, 0.92, 0.01, 1.79, None, 0); screen(f, f'vend{k}.png', 0.95)


def counter(side):
    m, top = mat('ctr', '#f2efe8', 0.35), mat('ctop', '#3a3d42', 0.25, coat=0.4)
    box(0, 0, 0, TILE, 0.65, 0.86, m, 0.004); box(0, 0.01, 0.86, TILE, 0.7, 0.04, top, 0.004)
    for x in (-0.31, 0.31): box(x, 0.33, 0.06, 0.6, 0.015, 0.76, mat('door', '#7d9a8c', 0.45), 0.006)
    steel, black = mat('steel', '#b9bfc4', 0.25, 0.95), mat('blk', '#17191c', 0.35)
    if side == 0:
        box(-0.2, -0.05, 0.9, 0.36, 0.4, 0.42, black, 0.02); box(-0.2, 0.16, 0.95, 0.24, 0.03, 0.03, steel); cyl(-0.2, 0.1, 0.92, 0.05, 0.1, mat('cup', '#f3f1ec', 0.25))
        for k in range(4): cyl(0.2 + k % 2 * 0.12, -0.05 + k // 2 * 0.13, 0.9, 0.04, 0.1, mat('cup', '#f3f1ec', 0.25))
    else:
        box(-0.1, -0.05, 0.9, 0.52, 0.38, 0.3, steel, 0.012); box(-0.15, 0.145, 0.93, 0.36, 0.01, 0.23, black)
        cyl(0.38, 0, 0.9, 0.09, 0.05, mat('bowl', '#d8a24a', 0.4), r2=0.15)
        for a, c in ((0, '#d6452f'), (2, '#e9a530'), (4, '#6fa33c')): cyl(0.38 + math.cos(a) * 0.06, math.sin(a) * 0.06, 0.95, 0.045, 0.07, mat('fr' + c, c, 0.35), 0.03)


def table():
    cyl(0, 0, 0, 0.27, 0.03, mat('leg', '#3b4047', 0.4, 0.6)); cyl(0, 0, 0.03, 0.035, 0.69, mat('leg', '#3b4047', 0.4))
    cyl(0, 0, 0.72, 0.42, 0.03, mat('ttop', '#d9b98c', 0.4, coat=0.3), 0.008, n=64)
    for x, y, c in ((-0.15, 0.1, '#f3f1ec'), (0.15, -0.08, '#c8402f')): cyl(x, y, 0.75, 0.036, 0.09, mat('m' + c, c, 0.25, coat=0.5))
    for a in (0.5, 2.6, 4.7):
        x, y = math.cos(a) * 0.62, math.sin(a) * 0.62
        cyl(x, y, 0.43, 0.17, 0.035, mat('stool', '#2f6f6a', 0.5), 0.012)
        for b in range(4): q = b * math.pi / 2; tube([(x + math.cos(q) * 0.11, -y + math.sin(q) * 0.11, 0.43), (x + math.cos(q) * 0.17, -y + math.sin(q) * 0.17, 0)], 0.011, mat('leg', '#3b4047', 0.4))


def meet():
    w = mat('mt', '#8a5f3c', 0.3, coat=0.4)
    box(0, 0, 0.71, 2.3, 1.15, 0.04, w, 0.012)
    for x in (-0.75, 0.75): box(x, 0, 0, 0.09, 0.7, 0.71, mat('leg', '#3b4047', 0.4, 0.6))
    box(-0.5, 0.1, 0.75, 0.32, 0.23, 0.018, mat('lap', '#a9afb5', 0.3, 0.8)); l = box(-0.5, -0.02, 0.76, 0.32, 0.012, 0.21, mat('lap', '#a9afb5', 0.3, 0.8)); l.rotation_euler.x = 0.3
    for x, y in ((0.2, 0.2), (0.6, -0.2)): box(x, y, 0.75, 0.21, 0.29, 0.006, mat('paper', '#f7f5ee', 0.9), 0, 0.3 * x)
    cyl(0.05, -0.15, 0.75, 0.036, 0.09, mat('cup', '#f3f1ec', 0.25))
    for x in (-0.7, 0, 0.7): chair(x, -0.85, 0, '#5a4636'); chair(x, 0.85, math.pi, '#5a4636')


def rack():
    b = mat('rk', '#15181c', 0.4)
    box(0, 0, 0, 0.8, 0.85, 1.95, b, 0.01)
    r = __import__('random').Random(2)
    for k in range(15):
        box(-0.02, 0.43, 0.12 + k * 0.118, 0.68, 0.02, 0.1, mat('ru%d' % (k % 3), ['#2a3037', '#39414a', '#20252b'][k % 3], 0.35, 0.6), 0.003)
        for c in range(7):
            if r.random() < 0.65: box(-0.28 + c * 0.05, 0.442, 0.16 + k * 0.118, 0.018, 0.006, 0.018, mat('led%d' % (c % 3), emit=['#45ffa0', '#45c8ff', '#ffb545'][c % 3], strength=5), 0)


def board():
    a = mat('alu', '#b4bac0', 0.3, 0.9)
    for x in (-0.7, 0.7): box(x, 0, 0, 0.04, 0.04, 1.75, a); box(x, 0, 0, 0.05, 0.5, 0.04, a)
    box(0, 0, 0.75, 1.55, 0.04, 1.0, a, 0.006)
    f = box(0, 0.022, 0.78, 1.49, 0.005, 0.94, None, 0); screen(f, 'board.png', 0.75)


def reception():
    w, s = mat('rw', '#a9794e', 0.35, coat=0.3), mat('rs', '#f1eee6', 0.2, coat=0.5)
    box(0, 0.1, 0, 2.3, 0.5, 1.05, w, 0.01); box(0, 0.12, 1.05, 2.4, 0.42, 0.05, s, 0.01)
    for k in range(11): box(-1.05 + k * 0.21, 0.355, 0.08, 0.05, 0.02, 0.9, mat('slat', '#7c5435', 0.4), 0.004)
    box(0, 0.36, 0.0, 2.3, 0.02, 0.06, mat('glow', emit='#ffd9a0', strength=3), 0)
    monitor(-0.3, -0.1, -1, z=0.95); cyl(0.8, 0.12, 1.1, 0.06, 0.13, mat('vase', '#2b6e78', 0.2))
    ph('potted_plant_04', 0.8, 0.12, 1.12, h=0.3)


def cone():
    o = mat('cn', '#e8641b', 0.45)
    box(0, 0, 0, 0.42, 0.42, 0.035, o, 0.01); cyl(0, 0, 0.035, 0.15, 0.62, o, r2=0.03); cyl(0, 0, 0.27, 0.105, 0.14, mat('cw', '#f5f5f2', 0.4), r2=0.078)


def scaffold():
    p, w = mat('pipe', '#c9a227', 0.4, 0.5), mat('plank', '#b08a58', 0.7)
    for x in (-1.1, 1.1):
        for y in (-0.4, 0.4): cyl(x, y, 0, 0.028, 2.3, p)
    for z in (0.4, 1.2, 2.0):
        for y in (-0.4, 0.4): tube([(-1.1, y, z), (1.1, y, z)], 0.02, p)
        for x in (-1.1, 1.1): tube([(x, -0.4, z), (x, 0.4, z)], 0.02, p)
    for y in (-0.2, 0.08): box(0, y, 1.22, 2.3, 0.25, 0.04, w)
    tube([(-1.1, -0.4, 0.4), (1.1, -0.4, 1.2)], 0.016, p)


def car(color, kind='car', turn=0):
    """Runs along x (screen down-right)."""
    paint, glass, black = mat('p' + color, tuple(v * 0.55 for v in hexc(color)), 0.3, 0.45, coat=0.8), mat('cg', '#0d1418', 0.05, coat=1), mat('tyre', '#111214', 0.8)
    rim = mat('rim', '#aeb4ba', 0.25, 0.95)
    L, WD = (4.4, 1.8) if kind == 'car' else (7.2, 2.2)
    def hull(sections, m, sub=2):
        v, f, n = [], [], 8
        for x, hw, z0, z1, r in sections:
            v += [(x, -hw, z0), (x, -hw, (z0 + z1) / 2), (x, -hw * r, z1), (x, -hw * r * 0.4, z1), (x, hw * r * 0.4, z1), (x, hw * r, z1), (x, hw, (z0 + z1) / 2), (x, hw, z0)]
        for i in range(len(sections) - 1):
            for j in range(n): a, b = i * n + j, i * n + (j + 1) % n; f.append((a, b, b + n, a + n))
        f += [tuple(range(n))[::-1], tuple(range((len(sections) - 1) * n, len(sections) * n))]
        me = bpy.data.meshes.new('h'); me.from_pydata(v, [], f); me.update()
        o = bpy.data.objects.new('h', me); bpy.context.scene.collection.objects.link(o); finish(o, m)
        s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = sub
        bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(); bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(False)
        return o
    if kind == 'car':
        hull([(-2.25, .78, .3, .84, .92), (-2.2, .86, .22, .92, .92), (-1.2, .92, .16, .97, .93), (0, .92, .16, .97, .94), (1.0, .92, .16, .93, .93), (1.95, .88, .2, .82, .92), (2.2, .8, .28, .7, .92)], paint)
        hull([(-1.75, .7, .85, .9, .9), (-1.1, .8, .85, 1.36, .82), (-.2, .8, .85, 1.45, .82), (.5, .8, .85, 1.36, .82), (1.25, .7, .82, .88, .9)], glass)
        hull([(-1.2, .68, 1.28, 1.36, .95), (-.3, .72, 1.34, 1.475, .95), (.5, .68, 1.28, 1.37, .95)], paint)
        for x in (-0.25,): box(x, 0, 0.93, 0.09, 1.56, 0.45, paint, 0.03)
    else:
        box(0, 0, 0.45, L, WD, 2.1, paint, 0.16); box(0, 0, 1.45, L + 0.02, WD + 0.02, 0.72, glass, 0.12); box(0, 0, 0.75, L + 0.03, WD + 0.03, 0.12, mat('stripe', '#f1ede2', 0.4), 0.05)
        for k in range(6): box(-L / 2 + 0.7 + k * 1.15, 0, 1.44, 0.07, WD + 0.05, 0.75, paint, 0.01)
        box(-0.8, 0, 2.55, 2.4, 1.2, 0.16, mat('ac', '#d9dcdc', 0.5), 0.05)
    for x in (-L * 0.31, L * 0.31):
        for y in (-WD / 2 + 0.1, WD / 2 - 0.1):
            cyl(x, y, 0.21, 0.32, 0.2, black, 0.03, rot=(math.pi / 2, 0, 0)); cyl(x, y + (0.015 if y > 0 else -0.015), 0.21, 0.21, 0.2, rim, 0.02, rot=(math.pi / 2, 0, 0))
    for y in (-0.6, 0.6):
        box(L / 2 - 0.11, y, 0.56, 0.08, 0.32, 0.1, mat('hl', emit='#fff4d6', strength=3), 0.03); box(-L / 2 + 0.04, y, 0.66, 0.08, 0.3, 0.12, mat('tl', emit='#ff2a1a', strength=2), 0.03)
    if turn:
        bpy.context.view_layer.update()
        for o in bpy.data.objects:
            if o.type == 'MESH' and o.name != 'catcher': o.matrix_world = Matrix.Rotation(turn, 4, 'Z') @ o.matrix_world


def palm():
    r = __import__('random').Random(5)
    trunk, leaf = mat('trunk', '#7d6a55', 0.9), mat('leaf', '#2f5a20', 0.5)
    tube([(0, 0, 0), (0.1, 0.05, 2), (0.35, 0.1, 4.6)], 0.13, trunk)
    v, f = [], []
    for k in range(26):
        a, L, up = k * 2.4, 2.3 + r.random() * 0.6, 0.95 - k * 0.065
        c, n = math.cos(a), math.sin(a)
        spine = lambda t: Vector((0.35 + c * L * t, 0.1 + n * L * t, 4.65 + up * L * t - 0.3 * (L * t) ** 2))
        tube([spine(t) for t in (0, 0.35, 0.7, 1)], 0.014, leaf)
        for i in range(3, 46):
            t = i / 46; p = spine(t); q = 0.62 * math.sin(math.pi * min(1, t * 0.85 + 0.12))
            for s in (-1, 1):
                tip = p + Vector((c * q * 0.55 - n * q * s, n * q * 0.55 + c * q * s, -q * (0.45 + r.random() * 0.3)))
                w = Vector((c, n, 0)) * 0.026; b = len(v)
                v += [p - w, p + w, p.lerp(tip, 0.55) + w * 1.1 + Vector((0, 0, 0.03)), tip, p.lerp(tip, 0.55) - w * 1.1 + Vector((0, 0, 0.03))]
                f.append((b, b + 1, b + 2, b + 3, b + 4))
    me = bpy.data.meshes.new('leaves'); me.from_pydata(v, [], f)
    o = bpy.data.objects.new('leaves', me); bpy.context.scene.collection.objects.link(o); finish(o, leaf, smooth=False)


ITEMS = {
    'chairF': lambda: chair(0, 0.3 * 1), 'chairB': lambda: chair(0, -0.3, math.pi),
    'desk1': desk1, 'desk1d': lambda: desk1('#5d3a22'), 'desk1s': lambda: desk1('#d8b88e'),
    'plant': lambda: ph('potted_plant_02', h=1.35), 'plant2': lambda: ph('potted_plant_01', h=1.2),
    'cab': cabinet, 'cabw': lambda: cabinet('#7a5236'), 'cabp': lambda: cabinet('#a9718d'),
    'vend0': lambda: vending(0), 'vend1': lambda: vending(1), 'counter0': lambda: counter(0), 'counter1': lambda: counter(1),
    'table': table, 'meet': meet, 'rack': rack, 'board': board, 'recep': reception,
    'crate': lambda: ph('cardboard_box_01', h=0.55), 'cone': cone, 'scaffold': scaffold,
    'car0': lambda: car('#a3201b'), 'car1': lambda: car('#e7e6e1'), 'car2': lambda: car('#1b5c66'), 'car3': lambda: car('#23262b'), 'bus': lambda: car('#c8742a', 'bus'),
    'car0r': lambda: car('#a3201b', turn=math.pi), 'car1r': lambda: car('#e7e6e1', turn=math.pi), 'car2r': lambda: car('#1b5c66', turn=math.pi), 'busr': lambda: car('#c8742a', 'bus', math.pi),
    'palm': palm,
}
for t in TINTS:
    for v in range(4):
        ITEMS[f'desk2_{t}_{v}'] = lambda t=t, v=v: desk2(t, v > 0, v * 2 + (v == 0))

if __name__ == '__main__':
    n, of, names = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:]
    for k in [k for k in ITEMS if not names or any(k.startswith(x) for x in names)][n::of]:
        p = f'{OUT}/props/{k}.png'
        if os.path.exists(p): continue
        rig._mats.clear(); reset(48)
        ITEMS[k]()
        big = k in ('meet', 'bus', 'busr', 'palm') or k.startswith('car')
        frame(260 if big else 130, 220 if big else 130, 130 if big else 65, 160 if big else 95, 3 if not big else 2.4)
        render(p); print('done', k, flush=True)
