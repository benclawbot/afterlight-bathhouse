"""Offline Cycles cover only. No precomputed imagery is used in the 3D walkthrough.
node tools/export-hero.mjs
blender -b --factory-startup -P tools/hero.py -- 1600 24 dist/hero.jpg
"""
import bpy, json, sys, os, math
from mathutils import Vector
from math import sin, cos, pi
args=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.samples=int(args[1])
s.cycles.use_denoising=False
s.cycles.max_bounces=5
s.cycles.volume_bounces=0
s.cycles.sample_clamp_indirect=1.42
s.render.resolution_x=int(args[0]); s.render.resolution_y=round(int(args[0])*9/16)
s.render.resolution_percentage=100
s.render.image_settings.file_format='JPEG';s.render.image_settings.quality=93
s.render.filepath=os.path.abspath(args[2])
s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast'
s.view_settings.exposure=.6
def mtl(name):
 m=bpy.data.materials.new(name);m.use_nodes=True
 return m,m.node_tree.nodes,m.node_tree.links.new,m.node_tree.nodes.get('Principled BSDF')
def tex(n,path,nc=False):
 t=n.new('ShaderNodeTexImage');t.image=bpy.data.images.load(os.path.abspath(path),check_existing=True)
 if nc:t.image.colorspace_settings.name='Non-Color'
 return t
def obj(name,data):
 o=bpy.data.objects.new(name,data);s.collection.objects.link(o);return o
def tri(a):return [(x,-z,y) for x,y,z in zip(a[::3],a[1::3],a[2::3])]
for b in json.load(open('.hero-cache/scene.json')):
 name=b['name']; g=bpy.data.meshes.new(name);ids=b['i']
 g.from_pydata(tri(b['p']),[],list(zip(ids[::3],ids[1::3],ids[2::3])));g.update()
 o=obj(name,g)
 if b['u']:
  u=g.uv_layers.new();u.data.foreach_set('uv',[v for i in ids for v in b['u'][i*2:i*2+2]])
 m,n,L,p=mtl(name);g.materials.append(m)
 p.inputs['Base Color'].default_value=(*b['tint'],1)
 p.inputs['Roughness'].default_value=b['roughness'];p.inputs['Metallic'].default_value=b['metallic']
 c=n.new('ShaderNodeMixRGB');c.blend_type='MULTIPLY';c.inputs[0].default_value=1
 c.inputs[1].default_value=(*b['tint'],1);c.inputs[2].default_value=(1,1,1,1)
 L(c.outputs[0],p.inputs['Base Color'])
 if b['c']:
  a=g.color_attributes.new(name='Wear',type='FLOAT_COLOR',domain='POINT')
  a.data.foreach_set('color',[v for i in range(0,len(b['c']),3) for v in (*b['c'][i:i+3],1)])
  k=n.new('ShaderNodeVertexColor');k.layer_name='Wear';L(k.outputs[0],c.inputs[1])
 if b['diffuse']:
  t=tex(n,b['diffuse']);L(t.outputs[0],c.inputs[2])
  if b['alpha']:L(t.outputs['Alpha'],p.inputs['Alpha']);o.visible_shadow=False
 if b['rough']:
  r=tex(n,b['rough'],True);channel=n.new('ShaderNodeSeparateXYZ');L(r.outputs[0],channel.inputs[0]);L(channel.outputs[1],p.inputs['Roughness'])
 if b['normal']:
  t=tex(n,b['normal'],True);normal=n.new('ShaderNodeNormalMap')
  normal.inputs['Strength'].default_value=b['power']*.79
  L(t.outputs[0],normal.inputs['Color']);L(normal.outputs[0],p.inputs['Normal'])
 if name=='Hall · glass':p.inputs['Alpha'].default_value=.19;o.visible_shadow=False
 if name=='Hall · floor':ground=m
# Water film over the cracked tile plane.
verts=[]
for j in range(180):
 a=j*2*pi/180;r=.8+.06*sin(9*a)+.05*sin(23*a)+.02*sin(53*a)
 verts.append((.1+3.1*r*cos(a),-1.58+2.5*r*sin(a),.017))
g=bpy.data.meshes.new('Rainwater');g.from_pydata(verts,[],[list(range(180))]);o=obj('Rainwater',g)
m,n,L,p=mtl('Water');g.materials.append(m)
p.inputs['Base Color'].default_value=(.033,.030,.026,1);p.inputs['Roughness'].default_value=.095
p.inputs['Alpha'].default_value=.77;p.inputs['IOR'].default_value=1.47
o.visible_shadow=False
bpy.ops.mesh.primitive_plane_add(size=47,location=(0,0,-.37))
yard=bpy.context.object;yard.data.materials.append(ground)
for point in yard.data.uv_layers.active.data:point.uv*=14
# Real HDR environment and a low, warm sun with a small penumbra.
w=s.world=bpy.data.worlds.new('Late summer')
w.use_nodes=True;n=w.node_tree.nodes;L=w.node_tree.links.new
t=n.new('ShaderNodeTexEnvironment');t.image=bpy.data.images.load(os.path.abspath('dist/env/reinforced-concrete-02.hdr'))
coord=n.new('ShaderNodeTexCoord');rot=n.new('ShaderNodeMapping');rot.inputs['Rotation'].default_value[2]=1.58
L(coord.outputs['Generated'],rot.inputs[0]);L(rot.outputs[0],t.inputs[0])
L(t.outputs[0],n['Background'].inputs['Color']);n['Background'].inputs['Strength'].default_value=1.08
sun=bpy.data.lights.new('5 PM','SUN');sun.energy=10;sun.color=(1,.56,.29);sun.angle=.015
o=obj('5 PM',sun);o.rotation_euler=Vector((-9,14,-7)).to_track_quat('-Z','Y').to_euler()
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,2.75));o=bpy.context.object;o.scale=(13.97,18.04,5.48)
m,n,L,p=mtl('Plaster dust');o.data.materials.append(m);n.remove(p);v=n.new('ShaderNodeVolumeScatter')
v.inputs['Density'].default_value=.004;v.inputs['Anisotropy'].default_value=.42
L(v.outputs[0],n['Material Output'].inputs['Volume'])
cam=bpy.data.cameras.new('Body camera');cam.lens=19
o=s.camera=obj('Body camera',cam)
o.location=(-2.1,1.4,1.615)
o.rotation_euler=(Vector((-3.5,-4.8,1.58))-o.location).to_track_quat('-Z','Y').to_euler()

fill=bpy.data.lights.new('Sky return','AREA');fill.energy=265;fill.color=(.55,.75,1);fill.shape='DISK';fill.size=7
o=obj('Sky return',fill);o.location=(2.9,.1,4.85);o.rotation_euler=Vector((-3,-1,-3)).to_track_quat('-Z','Y').to_euler()
s.cycles.sample_clamp_direct=3.75
s.use_nodes=True
n=s.node_tree.nodes; n.clear();L=s.node_tree.links.new
rl=n.new('CompositorNodeRLayers');out=n.new('CompositorNodeComposite')
blur=n.new('CompositorNodeBilateralblur');blur.iterations=1;blur.sigma_color=.34;blur.sigma_space=1.55
L(rl.outputs['Image'],blur.inputs[0]);L(rl.outputs['Image'],blur.inputs[1])
L(blur.outputs[0],out.inputs[0])
bpy.ops.render.render(write_still=True)

