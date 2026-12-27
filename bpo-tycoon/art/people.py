"""Renders the cast: python people.py CHARACTER...   Models and motion: Microsoft Rocketbox (MIT)."""
import json
from rig import *

RB = SRC + '/rocketbox/Assets/'
CAST = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cast.json')))
Q, W, H, OX, OY = 3, 76, 64, 46, 50       # sprite cell in game pixels, tile centre at (OX, OY)
CLIP = RB + 'Animations/all_animations_max_motextr_'


def load(folder):
    d = RB + 'Avatars/' + folder
    name = folder.split('/')[-1]
    bpy.ops.import_scene.fbx(filepath=f'{d}/Export/{name}.fbx')
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm]
    files = {f.lower(): f'{d}/Textures/{f}' for f in os.listdir(d + '/Textures')}
    for m in {m for o in body for m in o.data.materials}:
        nt = m.node_tree
        b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        key = m.name.split('.')[0].lower()
        pick = lambda kind: files.get(f'{key}_{kind}.tga')
        for n in [n for n in nt.nodes if n.type in ('TEX_IMAGE', 'NORMAL_MAP')]:
            nt.nodes.remove(n)
        color = pick('color') or pick('opacity_color')
        if not color:
            print('MISSING', name, key, list(files)); continue
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(color)
        nt.links.new(t.outputs[0], b.inputs['Base Color'])
        if 'opacity' in color:
            nt.links.new(t.outputs[1], b.inputs['Alpha'])
        else:
            for l in list(b.inputs['Alpha'].links): nt.links.remove(l)
            b.inputs['Alpha'].default_value = 1
        if pick('normal'):
            n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(pick('normal')); n.image.colorspace_settings.name = 'Non-Color'
            nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n.outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs['Normal'])
        for l in list(b.inputs['Roughness'].links): nt.links.remove(l)
        for k in ('Specular IOR Level', 'Metallic', 'Specular Tint'):
            for l in list(b.inputs[k].links): nt.links.remove(l)
        b.inputs['Metallic'].default_value = 0
        b.inputs['Roughness'].default_value = 0.5 if 'head' in key else 0.72
        b.inputs['Specular IOR Level'].default_value = 0.3
        b.inputs['Emission Strength'].default_value = 0
    root = bpy.data.objects.new('root', None)
    bpy.context.scene.collection.objects.link(root)
    arm.parent = root
    return arm, body, root


def headset(arm, body):
    """Fit a call-centre headset to this head and hang it from the head bone."""
    arm.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    pts = []
    for o in body:
        g = o.vertex_groups.get('Bip01 Head')
        if g:
            pts += [o.matrix_world @ v.co for v in o.data.vertices if any(x.group == g.index and x.weight > 0.6 for x in v.groups)]
    top = max(p.z for p in pts); bone = arm.matrix_world @ arm.data.bones['Bip01 Head'].head_local
    ear = bone.z + (top - bone.z) * 0.42
    band = [p for p in pts if abs(p.z - ear) < 0.02]
    x0, x1 = min(p.x for p in band), max(p.x for p in band); cx = (x0 + x1) / 2; r = (x1 - x0) / 2 + 0.004
    cy = sum(p.y for p in band) / len(band); face = min(p.y for p in band)
    black, pad = mat('hs', '#15171b', 0.35), mat('hs_pad', '#2c3037', 0.8)
    parts = [tube([(cx + math.cos(a) * r, cy, ear + math.sin(a) * (top - ear + 0.012)) for a in [math.pi * k / 8 for k in range(9)]], 0.008, black)]
    for s in (-1, 1):
        parts.append(cyl(cx + s * r, -cy, ear - 0.012, 0.034, 0.024, pad, rot=(0, math.pi / 2, 0), n=24))
    parts.append(tube([(cx + r + 0.012, cy, ear), (cx + r * 0.95, face + 0.03, ear - 0.055), (cx + 0.03, face - 0.012, ear - 0.075)], 0.005, black))
    parts.append(cyl(cx + 0.03, -(face - 0.012), ear - 0.085, 0.011, 0.02, black, n=12))
    for p in parts:
        bpy.context.view_layer.update()
        mw = p.matrix_world.copy()
        p.parent, p.parent_type, p.parent_bone = arm, 'BONE', 'Bip01 Head'
        bpy.context.view_layer.update()
        p.matrix_world = mw
    arm.data.pose_position = 'POSE'
    return parts


def clip(path):
    """Import a motion clip and keep its skeleton, hidden, as the retarget source."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=CLIP + path + '.max.fbx')
    src = next(o for o in set(bpy.data.objects) - before if o.type == 'ARMATURE')
    src.hide_render = True
    return src


def pose(arm, root, src, f, x=0, y=0, turn=0.0, lead=0.0, hands=None):
    """Copy clip frame f bone by bone (clips have their own rest pose), then stand the person at (x, y).
    hands = (left, right) wrist targets as (sideways, forward, up) metres from the pelvis line, or None.

    turn 0 faces +y in game terms. lead moves the person forward from there.
    """
    bpy.context.scene.frame_set(int(f), subframe=f % 1)
    place = Matrix.Translation((0, 0, src.location.z)) @ src.rotation_euler.to_matrix().to_4x4() @ Matrix.Scale(0.01, 4)
    done, bend = {}, {}
    for b in arm.data.bones:           # parents come before children
        rel = b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local
        base = done[b.parent.name] @ rel if b.parent else rel
        sb = src.pose.bones.get(b.name)
        want = base.copy()
        if sb and not any(k in b.name for k in FACE):
            want = Matrix.Translation(base.translation) @ sb.matrix.to_3x3().normalized().to_4x4()
        for side, t in zip('LR', hands or ()):
            if b.name == f'Bip01 {side} UpperArm':
                bend.update(reach(arm, src, want, side, place.inverted() @ Vector((-t[0], -t[1], t[2]))))
        if b.name in bend:
            want = Matrix.Translation(base.translation) @ (bend[b.name] @ want.to_3x3()).to_4x4()
        done[b.name] = want
        pb = arm.pose.bones[b.name]
        pb.rotation_mode = 'QUATERNION'
        pb.matrix_basis = base.inverted() @ want
    arm.rotation_mode = src.rotation_mode
    arm.rotation_euler = src.rotation_euler
    arm.location = (0, 0, src.location.z)
    root.rotation_euler.z = turn
    c, s = math.cos(turn), math.sin(turn)
    fx, fy = s, c                      # facing direction in game axes
    root.location = (x + fx * lead, -(y + fy * lead), 0)


def reach(arm, src, upper, side, target):
    """Two-bone reach: rotations for the upper arm, the forearm, and a level hand."""
    n = [f'Bip01 {side} {k}' for k in ('UpperArm', 'Forearm', 'Hand')]
    rest = [arm.data.bones[k].matrix_local for k in n]
    a, b = (rest[1].translation - rest[0].translation).length, (rest[2].translation - rest[1].translation).length
    S, up = upper.translation, src.rotation_euler.to_matrix().inverted() @ Vector((0, 0, 1))
    d = target - S
    L = min(d.length, (a + b) * 0.995)
    d.normalize()
    k = (a * a - b * b + L * L) / (2 * L)
    pole = (-up - d * (-up).dot(d)).normalized()
    E = S + d * k + pole * math.sqrt(max(a * a - k * k, 0))
    T = S + d * L
    old_u = upper.to_3x3() @ (rest[0].inverted() @ rest[1]).translation
    qu = old_u.rotation_difference(E - S).to_matrix()
    fore = src.pose.bones[n[1]].matrix.to_3x3().normalized()
    old_f = fore @ (rest[1].inverted() @ rest[2]).translation
    qf = old_f.rotation_difference(T - E).to_matrix()
    out = {n[0]: qu, n[1]: qf}
    for bone in arm.data.bones:
        if bone.name == n[2] or bone.name.startswith(f'Bip01 {side} Finger'):
            out[bone.name] = qf
    return out


FACE = ('Eye', 'Jaw', 'Lip', 'Mouth', 'Masseter', 'Caninus', 'Cheek', 'brow', 'Nose', 'Tongue')


def pingpong(n, a, b):
    """n frames that go from a to b and back, so the loop has no seam."""
    return [a + (b - a) * (0.5 - 0.5 * math.cos(math.tau * i / n)) for i in range(n)]


def shoot(folder, kinds):
    reset(28)
    arm, body, root = load(folder)
    g = 'f' if 'Female' in folder else 'm'
    name = folder.split('/')[-1]
    gear = headset(arm, body) if 'agent' in kinds or 'sme' in kinds else []
    show = lambda on: [setattr(o, 'hide_render', not on) for o in gear]
    out = f'{OUT}/people/{name}/'
    frame(W, H, OX, OY, Q)
    show(False)
    walk = clip(f'xy/{g}_walk_neutral_01')
    a, b = walk.animation_data.action.frame_range
    for d, turn in (('F', 0), ('B', math.pi)):
        for i in range(12):
            pose(arm, root, walk, a + (b - a) * i / 12, turn=turn); render(f'{out}walk{d}{i:02}.png')
    talk = clip(f'static/{g}_gestic_talk_neutral_01')
    for i, f in enumerate(pingpong(10, 20, 75)):
        pose(arm, root, talk, f); render(f'{out}idle{i:02}.png')
    if kinds & {'agent', 'sme', 'sup', 'staff', 'am', 'mgr', 'you', 'fac'}:
        show(True)
        sit = clip(f'static/{g}_sit_chair_idle_neutral_01')
        seat = chair()
        for d, turn in (('F', 0), ('B', math.pi)):
            if d == 'B' and 'agent' not in kinds:
                continue
            seat.rotation_euler.z = turn
            seat.location = (0, -0.47 * math.cos(turn), 0.045)
            for i, f in enumerate(pingpong(10, 30, 70)):
                t = math.tau * i / 10
                hands = [(-0.13 + 0.012 * math.sin(t * 2), 0.36, 0.795 + 0.012 * math.sin(t * 3)), (0.13 + 0.03 * math.cos(t), 0.37, 0.795 + 0.012 * math.cos(t * 3))]
                pose(arm, root, sit, f, turn=turn, lead=0.4, hands=hands); render(f'{out}sit{d}{i:02}.png')
        for o in [*seat.children, seat]:
            bpy.data.objects.remove(o)
    portrait(arm, root, talk, out)


def portrait(arm, root, src, out):
    s = bpy.context.scene
    bpy.data.objects['catcher'].hide_render = True
    pose(arm, root, src, 20, turn=0.25)
    bpy.context.view_layer.update()
    head = (arm.matrix_world @ arm.pose.bones['Bip01 Head'].matrix).translation
    look = Vector((0, -math.cos(0.1), math.sin(0.1)))
    s.camera.rotation_euler = look.to_track_quat('Z', 'Y').to_euler()
    s.camera.data.ortho_scale = 0.46
    s.camera.location = head + Vector((0, 0, 0.035)) + look * 20
    s.render.resolution_x = s.render.resolution_y = 168
    s.cycles.samples = 64
    render(out + 'face.png')


if __name__ == '__main__':
    use = {}
    for k, v in CAST.items():
        for x in v['f'] + v['m']:
            use.setdefault(x, set()).add(k)
    n, of = int(sys.argv[1]), int(sys.argv[2])
    for x in sorted(use)[n::of]:
        if not os.path.exists(f"{OUT}/people/{x.split('/')[-1]}/face.png"):
            shoot(x, use[x]); print('done', x, flush=True)
