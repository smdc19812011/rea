"""Crops sky backdrops out of Poly Haven panoramas (CC0)."""
from rig import *
for k, f, ex, yaw in (('day', 'kloofendal_48d_partly_cloudy_puresky', -0.4, 200), ('dusk', 'qwantani_sunset_puresky', -0.3, 180), ('night', 'qwantani_night_puresky', -2.6, 90)):
    s = reset(1, sun=0, catcher=False)
    s.render.film_transparent = False; s.cycles.use_denoising = False; s.view_settings.exposure = ex
    nt = s.world.node_tree
    e = nt.nodes.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(f'{SRC}/ph/{f}.hdr')
    m, c = nt.nodes.new('ShaderNodeMapping'), nt.nodes.new('ShaderNodeTexCoord'); m.inputs['Rotation'].default_value[2] = math.radians(yaw)
    nt.links.new(c.outputs['Generated'], m.inputs['Vector']); nt.links.new(m.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], nt.nodes['Background'].inputs[0])
    nt.nodes['Background'].inputs[1].default_value = 1
    s.camera.data.type = 'PERSP'; s.camera.data.lens = 24; s.camera.rotation_euler = (math.radians(118), 0, 0)
    s.render.resolution_x, s.render.resolution_y = 1000, 1000
    s.render.image_settings.color_mode = 'RGB'
    render(f'{OUT}/places/sky_{k}.png')
