"""Renders office floors and the city: python places.py ops support raw city_day city_night"""
import glob
import random
from rig import *
import props
from props import PH, GEN

T = TILE
WALLH = 64 * U / math.cos(math.radians(30))     # 64 game pixels tall, as in view.js


def nodes(name, build):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    build(nt, next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'))
    return m


def carpet(color):
    """Carpet tiles: fine pile noise, slight tone change from tile to tile."""
    def build(nt, b):
        N = nt.nodes.new
        co = N('ShaderNodeTexCoord'); pile = N('ShaderNodeTexNoise'); pile.inputs['Scale'].default_value = 60; pile.inputs['Detail'].default_value = 4
        chk = N('ShaderNodeTexChecker'); chk.inputs['Scale'].default_value = 1 / (T / 2)
        base = [v * 0.42 for v in hexc(color)]
        chk.inputs[1].default_value = (*[c * 0.93 for c in base], 1); chk.inputs[2].default_value = (*[min(1, c * 1.06) for c in base], 1)
        mix = N('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'OVERLAY'; mix.inputs[0].default_value = 0.55
        bump = N('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.35; bump.inputs['Distance'].default_value = 0.01
        L = nt.links.new
        L(co.outputs['Object'], pile.inputs['Vector']); L(co.outputs['Object'], chk.inputs['Vector'])
        L(chk.outputs[0], mix.inputs[6]); L(pile.outputs[0], mix.inputs[7]); L(mix.outputs[2], b.inputs['Base Color'])
        L(pile.outputs[0], bump.inputs['Height']); L(bump.outputs[0], b.inputs['Normal'])
        b.inputs['Roughness'].default_value = 0.95
    return nodes('carpet' + color, build)


def photo(tex, scale, tint=None, rough=None):
    def build(nt, b):
        N, L = nt.nodes.new, nt.links.new
        co, mp = N('ShaderNodeTexCoord'), N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale,) * 3
        L(co.outputs['Object'], mp.inputs['Vector'])
        def img(k, raw=True):
            i = N('ShaderNodeTexImage'); i.image = bpy.data.images.load(next(p for p in glob.glob(f'{PH}{tex}/textures/*') if k in p), check_existing=True); L(mp.outputs[0], i.inputs[0])
            if raw: i.image.colorspace_settings.name = 'Non-Color'
            return i
        d = img('_diff', False)
        if tint:
            m = N('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = 'MULTIPLY'; m.inputs[0].default_value = 1; m.inputs[7].default_value = (*tint, 1)
            L(d.outputs[0], m.inputs[6]); L(m.outputs[2], b.inputs['Base Color'])
        else: L(d.outputs[0], b.inputs['Base Color'])
        if rough is None: L(img('_rough' if glob.glob(f'{PH}{tex}/textures/*_rough*') else '_arm').outputs[0], b.inputs['Roughness'])
        else: b.inputs['Roughness'].default_value = rough
        nm = N('ShaderNodeNormalMap'); nm.inputs[0].default_value = 0.6; L(img('nor_gl').outputs[0], nm.inputs[1]); L(nm.outputs[0], b.inputs['Normal'])
    return nodes(f'{tex}{scale}{tint}', build)


def patch(x, y, w, d, m, z=0.0):
    """Floor finish covering whole tiles."""
    me = bpy.data.meshes.new('patch')
    me.from_pydata([(a * T, -b * T, 0) for a, b in ((x, y), (x, y + d), (x + w, y + d), (x + w, y))], [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new('patch', me); o.location.z = z
    bpy.context.scene.collection.objects.link(o)
    finish(o, m, smooth=False)
    return o


def tbox(x, y, w, d, z, h, m, bevel=0.0):
    return box((x + w / 2) * T, (y + d / 2) * T, z, w * T, d * T, h, m, bevel)


WOOD, TILES = (lambda: photo('laminate_floor_02', 0.5, (0.62, 0.55, 0.48), 0.35)), (lambda: photo('floor_tiles_06', 0.55, (0.72, 0.7, 0.68), 0.3))
ROOMS = {'dir': (0, 0, 4, 4, None), 'hr': (5, 0, 3, 4, '#a9828f'), 'fin': (8, 0, 3, 4, '#76838f'), 'cs': (11, 0, 3, 4, '#ab8468'),
         'qa': (0, 5, 4, 3, '#847c9d'), 'wfm': (5, 5, 3, 3, '#6b9297'), 'it': (8, 5, 3, 3, '#7389a3'), 'fac': (11, 5, 3, 3, '#84977f'),
         'sec': (0, 9, 4, 4, None), 'rec': (5, 9, 3, 4, '#b0867c'), 'trn': (8, 9, 6, 4, '#b39a68')}


def shell(raw=False):
    side = mat('fascia', '#3a4349' if not raw else '#8d877d', 0.5, 0.2)
    tbox(0, 0, 14, 13, -0.5, 0.49, side)
    if raw: return
    wall, alu, dark = mat('wall', '#ece8df', 0.8), mat('alu', '#c4c9cc', 0.35, 0.8), mat('skirt', '#4c5358', 0.6)
    glass = mat('glass', '#bfe0ea', 0.03, alpha=0.13)
    t = 0.1
    for run, n in (('x', 14), ('y', 13)):
        put = lambda a, L, z, h, m, th=t: tbox(a, -th, L, th, z, h, m) if run == 'x' else tbox(-th, a, th, L, z, h, m)
        put(0, n, 0, 0.62, wall); put(0, n, 2.25, WALLH - 2.25, wall); put(0, n, 0, 0.1, dark, t * 1.02)
        put(0, n, 0.62, 0.035, alu, t * 1.35); put(0, n, 2.22, 0.035, alu, t * 1.1)
        for a in range(n + 1):
            put(a - 0.03, 0.06, 0.62, 1.63, alu, t * 1.1)
            if a < n and not (run == 'x' and a == 4): put(a, 1, 0.65, 1.6, glass, 0.02)
        put(0, n, WALLH - 0.02, 0.03, alu, t * 1.1)
    tbox(4, -t, 1, t, 0.6, 1.7, wall)
    steel = mat('steel', '#a9afb4', 0.28, 0.95)
    tbox(4.06, -0.02, 0.88, 0.06, 0, 2.12, mat('frame', '#565d63', 0.35, 0.8)); tbox(4.12, 0.035, 0.37, 0.02, 0.01, 2.04, steel); tbox(4.51, 0.035, 0.37, 0.02, 0.01, 2.04, steel)
    tbox(4.97, 0, 0.06, 0.02, 1.0, 0.16, mat('call', '#22272b', 0.3))
    tbox(-t, -t, t, t, 0, WALLH, wall)


def ops():
    shell()
    patch(4, 0, 10, 13, carpet('#8b9396')); patch(0, 0, 4, 4, WOOD()); patch(0, 4, 4, 4, carpet('#5f7f86')); patch(0, 8, 4, 5, TILES())
    tbox(5.94, 0, 5.62, 0.05, 0.72, 1.45, mat('tv', '#0c0e10', 0.25))
    for x in (12.2, 13.0): art(x, '#c96f4a' if x < 13 else '#2b6e78')
    ph = props.ph; ph('wall_clock', 12.6 * T, 0.03 * T, 2.28, h=0.3)


def art(x, c):
    tbox(x, 0, 0.62, 0.03, 1.1, 0.85, mat('frame', '#2a2d30', 0.4), 0.004); tbox(x + 0.04, 0.03, 0.54, 0.004, 1.15, 0.75, mat('art' + c, c, 0.7)); tbox(x + 0.14, 0.034, 0.3, 0.003, 1.28, 0.3, mat('art2', '#efe3cb', 0.7))


def support():
    shell()
    patch(0, 0, 14, 13, carpet('#a3a5a2'))
    for k, (x, y, w, d, c) in ROOMS.items():
        patch(x, y, w, d, carpet(c) if c else WOOD() if k == 'dir' else TILES(), 0.004)
    art(1.7, '#2b6e78'); art(6.2, '#c96f4a'); art(12.1, '#7b8f5c')


def raw():
    shell(True)
    patch(0, 0, 14, 13, photo('concrete_floor_02', 0.25, (0.85, 0.83, 0.8)), 0.002)
    con, rail = mat('col', '#a29d94', 0.9), mat('rail', '#d8a21d', 0.4, 0.3)
    for x, y in ((0, 0), (6.8, 0), (13.6, 0), (0, 6.3), (0, 12.6)): tbox(x, y, 0.4, 0.4, 0, WALLH - 0.1, con, 0.01)
    for z in (0.55, 1.1):
        tube([(0.1, -0.1, z), (14 * T, -0.1, z)], 0.025, rail); tube([(0.1, -0.1, z), (0.1, -13 * T, z)], 0.025, rail)
    for k in range(1, 7): cyl(k * 2 * T, 0.1, 0, 0.025, 1.15, rail); cyl(0.1, k * 2 * T, 0, 0.025, 1.15, rail)


# ---------- city ----------
def facade(n, night):
    return mat(f'fac{n}', rough=0.35, tex=GEN + f'wall{n}.png') if not night else lit(n)


def lit(n):
    m = mat(f'facn{n}', rough=0.35, tex=GEN + f'wall{n}.png')
    nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(GEN + f'lit{n}.png', check_existing=True)
    nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.7
    return m


def building(x, y, w, d, h, n, night, r):
    o = tbox(x, y, w, d, -0.5, h, facade(n, night))
    uv = o.data.uv_layers.active or o.data.uv_layers.new()
    for p in o.data.polygons:
        side = abs(p.normal.z) < 0.5
        for li in p.loop_indices:
            v = o.data.vertices[o.data.loops[li].vertex_index].co
            a = v.y if abs(p.normal.x) > 0.5 else v.x
            uv.data[li].uv = ((a + 50) / 26, (v.z + 50) / 26) if side else (0.001, 0.001)
    roof = mat('roof', '#8f8d88', 0.9)
    tbox(x - 0.1, y - 0.1, w + 0.2, d + 0.2, h - 0.5, 0.35, roof); tbox(x + 0.3, y + 0.3, w - 0.6, d - 0.6, h - 0.2, 0.2, mat('roof2', '#6f6e6b', 0.95))
    for _ in range(4):
        a, b = r.uniform(x + 0.8, x + w - 2.4), r.uniform(y + 0.8, y + d - 2.4)
        tbox(a, b, r.uniform(0.9, 2), r.uniform(0.9, 1.6), h, r.uniform(0.9, 2.2), mat('ac', '#b7bab9', 0.5, 0.3), 0.03)


def city(night):
    r = random.Random(11)
    s = bpy.context.scene
    ground = -0.5
    grass, road, pave, line = photo('leafy_grass', 0.25, (0.8, 0.95, 0.7)), photo('clean_asphalt', 0.2), photo('concrete_pavers_02', 0.25, (0.8, 0.86, 0.92)), mat('line', '#e8e4d6', 0.7)
    patch(-90, -90, 200, 200, pave, ground)
    xs, ys = (-62, -24, 22, 66), (-60, -24, 20, 62)
    for y in ys:
        patch(-90, y, 200, 6, road, ground + 0.01)
        for k in range(-45, 55): patch(k * 2.2, y + 2.95, 1.1, 0.1, line, ground + 0.02)
    for x in xs:
        patch(x, -90, 6, 200, road, ground + 0.012)
        for k in range(-45, 55): patch(x + 2.95, k * 2.2, 0.1, 1.1, line, ground + 0.022)
    bpy.ops.object.select_all(action='DESELECT')
    tree = props.ph('tree_small_02', h=6.5)
    leaves = [o for o in tree.children_recursive if o.type == 'MESH']
    bpy.context.view_layer.update()
    base = [(o.data, o.matrix_world.copy()) for o in leaves]
    for o in leaves + [tree]: bpy.data.objects.remove(o)

    def plant(x, y):
        k = r.uniform(0.75, 1.2)
        m = Matrix.Translation((x * T, -y * T, ground)) @ Matrix.Rotation(r.uniform(0, 6), 4, 'Z') @ Matrix.Scale(k, 4)
        for me, w in base:
            o = bpy.data.objects.new('tree', me); o.matrix_world = m @ w; s.collection.objects.link(o)
    edges_x, edges_y = [-90, *xs, 110], [-90, *ys, 110]
    for i in range(5):
        for j in range(5):
            x0, x1 = edges_x[i] + (6 if i else 0) + 1.6, edges_x[i + 1] - 1.6
            y0, y1 = edges_y[j] + (6 if j else 0) + 1.6, edges_y[j + 1] - 1.6
            home = i == 2 and j == 2
            x = x0
            while x < x1 - 7:
                w = min(r.uniform(9, 15), x1 - x); y = y0
                while y < y1 - 7:
                    d = min(r.uniform(9, 15), y1 - y); cx, cy = x + w / 2, y + d / 2
                    front = cx + cy > 26 and abs(cx - cy) < 34
                    near = home and cx > -9 and cy > -9
                    if front or near or (home and r.random() < 0.3):
                        if not (home and -4 < cx < 20 and -4 < cy < 18): patch(x + 0.4, y + 0.4, w - 0.8, d - 0.8, grass, ground + 0.03); [plant(r.uniform(x + 2, x + w - 2), r.uniform(y + 2, y + d - 2)) for _ in range(3)]
                    else:
                        far = -(cx + cy)
                        h = r.choice([10, 14, 18, 26, 34]) * (1 if home or cx + cy > 20 else r.uniform(1, 1.9))
                        building(x + 0.5, y + 0.5, w - 1, d - 1, min(h, 16) if home else h, r.randrange(6), night, r)
                    y += d
                x += w
    lampm, glow = mat('pole', '#3b4146', 0.4, 0.7), mat('lamp', emit='#ffd9a0', strength=30 if night else 0.6)
    for y in ys:
        for k in range(-30, 40, 7):
            for yy in (y - 0.7, y + 6.7):
                if not (y == 20 and yy > y): plant(k + 3.5, yy)   # keep moving traffic unobstructed
                if yy < y: cyl(k * T, yy * T, ground, 0.07, 6, lampm, n=8); box(k * T, yy * T + 0.5, ground + 6, 0.3, 1.2, 0.1, glow)
                if night and yy < y and -40 < k < 40 and abs(y) < 30:
                    l = bpy.data.lights.new('l', 'POINT'); l.energy, l.color, l.shadow_soft_size = 260, (1, 0.78, 0.5), 0.3
                    o = bpy.data.objects.new('l', l); o.location = (k * T, -(yy * T + 0.8), ground + 5.7); s.collection.objects.link(o)
    for k in range(60):
        along = r.random() < 0.5; q = r.choice(ys if along else xs)
        if along and q == 20: continue
        p = r.uniform(-60, 70); lane = q + r.choice((1.5, 4.5)); c = r.choice(['#d9d9d6', '#25282c', '#8d1f1b', '#3f5870', '#a7a9aa', '#b38a2d'])
        a, b = (p, lane) if along else (lane, p)
        w, d = (3.5, 1.45) if along else (1.45, 3.5)
        tbox(a, b - .7, w, d, ground + 0.25, 0.62, mat('p' + c, c, 0.25, 0.3, coat=1), 0.2); tbox(a + w * .2, b - .7 + d * .1, w * .6, d * .8, ground + 0.8, 0.5, mat('cg', '#10171b', 0.05, coat=1), 0.16)


if __name__ == '__main__':
    for k in sys.argv[1:]:
        if k.startswith('city'):
            night = k.endswith('night')
            s = reset(40, sun=0.12 if night else 3.0, sky=0.05 if night else 0.7, catcher=False)
            if night: s.world.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.5, 1, 1); s.view_settings.exposure = 1.1
            city(night); frame(3200, 3000, 1600, 2100, 0.6)
        else:
            reset(96, sun=2.4, sky=0.8, catcher=False)
            globals()[k](); frame(27 * 24 + 24, 27 * 12 + 64 + 13 + 22, 13 * 24 + 12, 72, 2.5)
        render(f'{OUT}/places/{k}.png'); print('done', k, flush=True)
