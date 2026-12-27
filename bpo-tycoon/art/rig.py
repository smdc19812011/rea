"""Shared Blender rig. Renders match the game's 2:1 isometric grid exactly.

Game tile (x, y) maps to Blender (x, -y) * TILE metres. One game pixel is U metres on screen.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

TILE = 1.25                          # one floor tile, metres
U = TILE * math.cos(math.pi / 4) / 24  # metres per game pixel
VIEW = Vector((math.cos(math.radians(30)) / math.sqrt(2), -math.cos(math.radians(30)) / math.sqrt(2), 0.5))
OUT = os.environ.get('ART_OUT', '/tmp/art')
SRC = os.environ.get('ART_SRC', '/tmp/art-src')


def reset(samples=48, sun=2.2, sky=0.75, catcher=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    c = s.cycles
    c.samples, c.use_denoising, c.max_bounces, c.caustics_reflective, c.caustics_refractive = samples, True, 5, False, False
    s.render.use_persistent_data = True
    s.render.film_transparent = True
    s.render.threads_mode, s.render.threads = 'FIXED', int(os.environ.get('ART_THREADS', 1))
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    s.view_settings.exposure = 0.55
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    w = s.world = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.86, 0.93, 1, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = sky
    l = bpy.data.lights.new('key', 'SUN')
    l.energy, l.angle, l.color = sun, math.radians(22), (1, 0.95, 0.87)
    k = bpy.data.objects.new('key', l)
    k.rotation_euler = Vector((0.25, 0.75, 1.5)).to_track_quat('Z', 'Y').to_euler()
    s.collection.objects.link(k)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.clip_end = 900
    cam.rotation_euler = VIEW.to_track_quat('Z', 'Y').to_euler()
    s.collection.objects.link(cam)
    s.camera = cam
    if catcher:
        bpy.ops.mesh.primitive_plane_add(size=60)
        bpy.context.object.is_shadow_catcher = True
        bpy.context.object.name = 'catcher'
    return s


def frame(w, h, ox, oy, q):
    """Image of w x h game pixels at q device pixels each, world origin at (ox, oy) from the top left."""
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = round(w * q), round(h * q)
    cam = s.camera
    cam.data.ortho_scale = max(w, h) * U
    m = cam.rotation_euler.to_matrix()
    cam.location = m @ Vector(((w / 2 - ox) * U, (oy - h / 2) * U, 0)) + VIEW * 300


def render(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


_mats = {}


def mat(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, coat=0.0, emit=None, strength=1.0, tex=None, alpha=1.0, trans=0.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    if isinstance(color, str):
        color = hexc(color)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Transmission Weight'].default_value = trans
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(tex, check_existing=True)
        nt.links.new(t.outputs[0], b.inputs['Emission Color' if emit else 'Base Color'])
    elif emit:
        b.inputs['Emission Color'].default_value = (*(hexc(emit) if isinstance(emit, str) else emit), 1)
    b.inputs['Emission Strength'].default_value = strength if emit else 0
    return m


def hexc(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def finish(o, m, bevel=0.0, smooth=True):
    if m:
        o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method = bevel, 3, 'ANGLE'
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
        if bevel:
            o.modifiers.new('n', 'WEIGHTED_NORMAL')
    return o


def add(bm, name, loc, m, bevel, parent):
    """Mesh objects are made without operators, which slow down as the scene grows."""
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me)
    o.location = loc
    bpy.context.scene.collection.objects.link(o)
    finish(o, m, bevel)
    o.parent = parent
    return o


def box(x, y, z, w, d, h, m, bevel=0.006, rot=0, parent=None):
    """Box centred at x, y (game directions, metres) standing on z."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, calc_uvs=True)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    o = add(bm, 'box', (x, -y, z + h / 2), m, bevel, parent)
    o.rotation_euler.z = rot
    return o


def cyl(x, y, z, r, h, m, bevel=0.004, r2=None, rot=None, parent=None, n=40):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=h)
    o = add(bm, 'cyl', (x, -y, z + h / 2), m, bevel, parent)
    if rot:
        o.rotation_euler = rot
    return o


def tube(pts, r, m, parent=None):
    c = bpy.data.curves.new('t', 'CURVE')
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = '3D', r, 3, True
    sp = c.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    for b, p in zip(sp.bezier_points, pts):
        b.co = p
        b.handle_left_type = b.handle_right_type = 'AUTO'
    c.materials.append(m)
    o = bpy.data.objects.new('t', c)
    bpy.context.scene.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def chair(x=0, y=0, turn=0.0, color='#2b3038'):
    """Task chair; it faces +y (game) when turn is 0."""
    e = bpy.data.objects.new('chair', None)
    bpy.context.scene.collection.objects.link(e)
    black, mesh, chrome = mat('ch_black', '#17191d', 0.45), mat('ch_fab' + color, color, 0.85), mat('ch_metal', '#8d949c', 0.3, 0.9)
    for i in range(5):
        a = i * math.tau / 5 + 0.3
        tube([(0, 0, 0.1), (math.cos(a) * 0.15, math.sin(a) * 0.15, 0.1), (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.07)], 0.018, black, e)
        cyl(math.cos(a) * 0.3, -math.sin(a) * 0.3, 0, 0.03, 0.055, black, parent=e, n=16)
    cyl(0, 0, 0.1, 0.025, 0.3, chrome, parent=e)
    box(0, 0, 0.4, 0.49, 0.47, 0.075, mesh, 0.03, parent=e)
    b = box(0, -0.25, 0.55, 0.44, 0.05, 0.5, mesh, 0.024, parent=e)
    b.rotation_euler.x = 0.12
    tube([(0, 0.05, 0.4), (0, 0.29, 0.42), (0, 0.3, 0.7)], 0.02, black, e)
    for s in (-1, 1):
        tube([(s * 0.23, 0.08, 0.42), (s * 0.29, 0.06, 0.5), (s * 0.28, 0.03, 0.63)], 0.014, black, e)
        box(s * 0.28, 0.0, 0.63, 0.06, 0.24, 0.03, black, 0.012, parent=e)
    e.location, e.rotation_euler.z = (x, -y, 0), turn
    return e
