# 같은 겉면과 같은 조명을 Blender Cycles 로 그린다.  blender -b -P tools/cycles.py -- 폴더 half 출력.png [크기] [표본]
import bpy, sys, math, numpy as np
a = sys.argv[sys.argv.index('--') + 1:]; d, half, out = a[0], float(a[1]), a[2]; size = int(a[3]) if len(a) > 3 else 900; spp = int(a[4]) if len(a) > 4 else 160
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
v = np.fromfile(d + '/v.f32', np.float32) / half; f = np.fromfile(d + '/f.i32', np.int32); n = len(f) // 4
me = bpy.data.meshes.new('ice'); me.vertices.add(len(v) // 3); me.vertices.foreach_set('co', v); me.loops.add(len(f)); me.loops.foreach_set('vertex_index', f); me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(n, dtype=np.int32) * 4); me.polygons.foreach_set('loop_total', np.full(n, 4, np.int32)); me.update(calc_edges=True); me.validate(); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
ob = bpy.data.objects.new('ice', me); sc.collection.objects.link(ob); r = math.radians
ob.rotation_mode = 'XYZ'; import mathutils
R = mathutils.Matrix.Rotation(r(-9), 3, 'X') @ mathutils.Matrix.Rotation(r(7), 3, 'Y') @ mathutils.Matrix.Rotation(r(4), 3, 'Z'); ob.matrix_world = R.to_4x4()
m = bpy.data.materials.new('ice'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); g = nt.nodes.new('ShaderNodeBsdfGlass'); g.inputs['IOR'].default_value = 1.31; g.inputs['Roughness'].default_value = 0; o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(g.outputs[0], o.inputs[0]); me.materials.append(m)
im = bpy.data.images.new('env', 2048, 1024, float_buffer=True); e = np.fromfile(d + '/env.f32', np.float32).reshape(1024, 2048, 3)[::-1]; px = np.ones((1024, 2048, 4), np.float32); px[..., :3] = e; im.pixels.foreach_set(px.ravel()); im.update(); im.filepath_raw = d + '/env.exr'; im.file_format = 'OPEN_EXR'; im.save(); im = bpy.data.images.load(d + '/env.exr')
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; t = w.node_tree; et = t.nodes.new('ShaderNodeTexEnvironment'); et.image = im; et.interpolation = 'Linear'; bg = next(x for x in t.nodes if x.type == 'BACKGROUND'); t.links.new(et.outputs[0], bg.inputs[0])
c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); sc.collection.objects.link(co); co.location = (0, 0, 5); c.sensor_width = 36; c.lens = 36 / (2 / 5 / .94); sc.camera = co
sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.samples = spp; cy.use_denoising = False; cy.max_bounces = 16; cy.transmission_bounces = 16; cy.glossy_bounces = 16; cy.caustics_refractive = cy.caustics_reflective = True; cy.sample_clamp_indirect = 0
try:
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); [setattr(x, 'use', x.type == 'METAL') for x in p.devices]; cy.device = 'GPU'
except Exception as x: print('CPU', x)
sc.render.resolution_x = sc.render.resolution_y = size; sc.view_settings.view_transform = 'Standard'; sc.view_settings.exposure = .1; sc.render.filepath = out; sc.render.image_settings.file_format = 'PNG'; bpy.ops.render.render(write_still=True)
