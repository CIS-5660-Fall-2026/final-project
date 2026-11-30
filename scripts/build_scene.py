"""Rebuild a self-contained B-612 scene using Houdini's hython."""
import math
from pathlib import Path
import sys
import hou

SOURCE = Path(__file__).resolve().parent
ROOT = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else SOURCE.parent
PARTS = (SOURCE/'parts.py').read_text()
hou.hipFile.clear(suppress_save_prompt=True)
obj=hou.node('/obj')
mat=hou.node('/mat')
out=hou.node('/out')

def shader(name,roughness,reflect):
    n=mat.createNode('principledshader::2.0',name)
    n.parmTuple('basecolor').set((1,1,1))
    n.parm('basecolor_usePointColor').set(1)
    n.parm('rough').set(roughness)
    n.parm('reflect').set(reflect)
    return n

shader('paint',.80,0)
hair_material=mat.createNode('hairshader::2.0','soft_hair')
hair_material.parm('usePointColor').set(1)
hair_material.parmTuple('rootDiffuseColor').set((.68,.40,.09))
hair_material.parmTuple('tipDiffuseColor').set((.95,.67,.24))
hair_material.parm('Kd').set(.8)
hair_material.parm('spec_int').set(.08)
hair_material.parm('r_size').set(.45)
hair_material.parmTuple('rootSpecColor').set((.95,.67,.25))
hair_material.parm('tipSpecSeparate').set(1)
hair_material.parmTuple('tipSpecColor').set((1,.82,.45))
hair_material.parm('trt_size').set(.18)
hair_material.parm('tt_size').set(.18)
hair_material.parm('tt_int').set(.25)
hair_material.parm('useWhiteHairs').set(0)
hair_material.parm('useGuardHairs').set(0)

glass=shader('glass',.025,.055)
glass.parm('basecolor_usePointColor').set(0)
glass.parmTuple('basecolor').set((1,1,1))
glass.parm('transparency').set(1)
glass.parm('fakecausticsenabled').set(1)
glass.parm('ior').set(1.3)
glass.parm('opac').set(1)
glass.parm('opacpointalpha').set(0)
glass.parm('displayOpacity').set(.045)
skyshader=shader('starlight',1,0)
skyshader.parm('albedomult').set(0)
skyshader.parm('emitint').set(.65)
skyshader.parmTuple('emitcolor').set((1,1,1))
skyshader.parm('emitcolor_usePointColor').set(1)

def model(parent,name,part):
    n=parent.createNode('python',name)
    n.parm('python').set(PARTS+'\nbuild_part('+repr(part)+')\n')
    return n

def look(n,pos,target):
    dx,dy,dz=[a-b for a,b in zip(pos,target)]
    n.parmTuple('t').set(pos)
    n.parmTuple('r').set((-math.degrees(math.atan2(dy,math.hypot(dx,dz))), math.degrees(math.atan2(dx,dz)),0))

planet=obj.createNode('geo','B612_PLANET')
group=planet.parmTemplateGroup()
controls=hou.FolderParmTemplate('planet_controls','Planet Controls',(
    hou.IntParmTemplate('seed','Seed',1,default_value=(12,),min=0,max=255),
    hou.FloatParmTemplate('relief','Terrain Relief',1,default_value=(.08,),min=0,max=.48,min_is_strict=True,max_is_strict=True),
    hou.FloatParmTemplate('density','Plant Density',1,default_value=(.95,),min=0,max=1.35,min_is_strict=True,max_is_strict=True)))
group.insertBefore(group.entries()[0],controls)
planet.setParmTemplateGroup(group)
planet.parm('shop_materialpath').set('/mat/paint')
sphere=planet.createNode('sphere','planet_mesh')
sphere.parm('type').set('poly')
sphere.parm('freq').set(48)
terrain=planet.createNode('attribwrangle','shape_and_paint_terrain')
terrain.setInput(0,sphere)
terrain.parm('snippet').set((SOURCE/'terrain.vfl').read_text())
normals=planet.createNode('normal','surface_normals')
normals.setInput(0,terrain)
normals.parm('type').set('typepoint')
surface=planet.createNode('attribwrangle','plantable_slopes')
surface.setInput(0,normals)
surface.parm('snippet').set("""
float alignment = clamp(dot(normalize(v@N),normalize(@P)),0,1);
f@slope = degrees(acos(alignment));
f@meadow *= smooth(.45,.85,alignment);
""")


def planting(kind):
    proto=model(planet,kind+'_model',kind)
    pts=planet.createNode('attribwrangle',kind+'_positions')
    pts.setInput(1,surface)
    pts.parm('class').set('detail')
    pts.addSpareParmTuple(hou.ToggleParmTemplate('flower','Flower sites',default_value=kind=='flower'))
    pts.parm('snippet').set((SOURCE/'planting.vfl').read_text())
    copies=planet.createNode('copytopoints',kind+'_patches')
    copies.setInput(0,proto)
    copies.setInput(1,pts)
    copies.parm('pack').set(0)
    return copies

pieces=[surface,model(planet,'red_rose_and_brass_base','rose'),model(planet,'clear_bell_jar','dome'),
        model(planet,'volcano','volcano'),model(planet,'little_prince','prince'),
        planting('grass'),planting('flower')]
assembled=planet.createNode('merge','assemble_planet')
for i,node in enumerate(pieces): assembled.setInput(i,node)
smooth=planet.createNode('normal','shading_normals')
smooth.setInput(0,assembled)
final=planet.createNode('null','OUT_PLANET')
final.setInput(0,smooth)
final.setDisplayFlag(True)
final.setRenderFlag(True)
planet.parm('ry').setExpression('($F-1)*360/192',hou.exprLanguage.Hscript)
hair_object=obj.createNode('geo','PRINCE_HAIR')
hair_object.setInput(0,planet)
hair_strands=model(hair_object,'curly_fibres','hair')
hair_strands.setDisplayFlag(True)
hair_strands.setRenderFlag(True)
hair_object.parm('shop_materialpath').set('/mat/soft_hair')

sky=obj.createNode('geo','NIGHT_SKY')
skymesh=model(sky,'stars_and_night_sky','sky')
skymesh.setDisplayFlag(True)
skymesh.setRenderFlag(True)
camera=obj.createNode('cam','storybook_camera')
look(camera,(0,2.4,11),(0,.27,0))
camera.parm('projection').set('ortho')
camera.parm('orthowidth').set(7.55)
camera.parmTuple('res').set((960,720))
detail=obj.createNode('cam','rose_detail_camera')
look(detail,(-1.0,3.2,7.5),(.02,2.13,.94))
detail.parm('projection').set('ortho')
detail.parm('orthowidth').set(3.8)
detail.parmTuple('res').set((960,720))
face_camera=obj.createNode('cam','prince_face_camera')
look(face_camera,(-1.4,2.75,4.6),(.22,2.37,1.62))
face_camera.parm('projection').set('ortho')
face_camera.parm('orthowidth').set(.70)
face_camera.parmTuple('res').set((960,720))
# Align the portrait frame with the prince's local vertical on the small planet.
portrait_center=hou.Vector3((.22,2.37,1.62))
portrait_up=hou.Vector3((.10,.82,.57)).normalized()
portrait_inverse=face_camera.worldTransform().inverted()
screen_up=(portrait_center+portrait_up)*portrait_inverse-portrait_center*portrait_inverse
portrait_roll=-math.degrees(math.atan2(screen_up[0],screen_up[1]))
face_camera.setWorldTransform(hou.hmath.buildRotate((0,0,portrait_roll))*face_camera.worldTransform())
face_camera.setWorldTransform(face_camera.worldTransform()*hou.hmath.buildTranslate(portrait_up*.03))


key=obj.createNode('hlight','warm_key')
key.parm('light_type').set(2)
key.parmTuple('areasize').set((4,4))
look(key,(-5,6,2),(0,0,0))
key.parm('light_intensity').set(60)
key.parmTuple('light_color').set((1,.91,.80))
fill=obj.createNode('envlight','soft_sky')
fill.parm('light_intensity').set(.18)
fill.parmTuple('light_color').set((.79,.86,1))
front=obj.createNode('hlight','gentle_front_fill')
front.parm('light_type').set(7)
look(front,(0,.2,7),(0,0,0))
front.parm('light_intensity').set(.42)
front.parmTuple('light_color').set((.83,.89,1))
rim=obj.createNode('hlight','golden_rim')
rim.parm('light_type').set(7)
look(rim,(4,4,-4),(0,0,0))
rim.parm('light_intensity').set(.85)
rim.parmTuple('light_color').set((1,.77,.54))
beauty=out.createNode('ifd','STORYBOOK_RENDER')
beauty.parm('camera').set(camera.path())
beauty.parm('vm_picture').set('$HIP/render/planet.$F4.png')
beauty.parm('vm_renderengine').set('pbrraytrace')
beauty.parmTuple('vm_samples').set((4,4))
for k,v in {'vm_maxraysamples':8,'vm_minraysamples':2,'vm_diffuselimit':0,'vm_reflectlimit':4,'vm_refractlimit':8}.items():
    beauty.parm(k).set(v)

for n in (planet,sky,hair_object,mat,obj,out):
    n.layoutChildren()
for node,comment in (
    (terrain,"Seeded radial displacement with protected landmark footprints."),
    (surface,"Surface normals and slope mask drive the planting."),
    (final,"Complete planet. Use Planet Controls on the parent object.")):
    node.setComment(comment)
    node.setGenericFlag(hou.nodeFlag.DisplayComment,True)

planet.setColor(hou.Color((.36,.52,.29)))
planet.setSelected(True,clear_all_selected=True)
hou.setFps(24)
hou.playbar.setFrameRange(1,192)
hou.playbar.setPlaybackRange(1,192)
hou.setFrame(1)
for n in pieces+[final,skymesh,hair_strands]:
    geo=n.geometry()
    if n.errors() or n.warnings():
        print(n.path(),n.errors(),n.warnings(),flush=True)
    if n.errors() or geo is None or (n!=pieces[-1] and not geo.intrinsicValue('primitivecount')):
        raise RuntimeError('Could not cook '+n.path())
    print(n.name(), geo.intrinsicValue('primitivecount'),flush=True)
ROOT.mkdir(parents=True,exist_ok=True)
hou.hipFile.save(str(ROOT/'B612.hipnc'))
print('SAVED',hou.hipFile.path(),flush=True)
