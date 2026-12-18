"""Blender round-trip: import the delivered GLB in an empty scene; exercise steer/roll transforms."""
import json
import math
import sys
from pathlib import Path
import bpy
from mathutils import Matrix,Vector

try:
    argv=sys.argv[sys.argv.index('--')+1:]
except ValueError:
    argv=[]
if len(argv)!=1:
    raise SystemExit('usage: blender -b --python-exit-code 1 -P smoke_coach_rig.py -- <ridgeglass-34.glb>')
file=Path(argv[0]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
result=bpy.ops.import_scene.gltf(filepath=str(file))
assert 'FINISHED' in result
ob=bpy.data.objects
required=['Steer_FL','Steer_FR','Roll_FL','Roll_FR','Roll_RL','Roll_RR','Cab_SteeringWheel','Needle_Speed','Needle_RPM']
assert all(n in ob for n in required),list(ob.keys())
def measure(n):
    bpy.context.view_layer.update()
    m=ob[n].matrix_world
    return m.translation.copy(),(m.to_3x3()@Vector((1,0,0))).normalized()
def near(a,b,tol=1e-4):return (Vector(a)-Vector(b)).length<=tol
initial={n:measure(n) for n in required}
for tag in ['FL','FR','RL','RR']:
    name='Roll_'+tag
    center=initial[name][0]
    expect=((1 if tag[-1]=='R' else -1)*1.02,2.65 if tag[0]=='F' else -2.65,.52)
    assert near(center,expect),(name,list(center),expect)
for tag in ['FL','FR']:
    s=ob['Steer_'+tag];s.rotation_mode='XYZ';s.rotation_euler.z=math.radians(24 if tag=='FL' else 20)
for tag in ['FL','FR','RL','RR']:
    r=ob['Roll_'+tag];r.rotation_mode='XYZ';r.rotation_euler.x=-math.pi/2
for tag in ['FL','FR','RL','RR']:
    n='Roll_'+tag;c,ax=measure(n)
    assert near(c,initial[n][0]),f'{n}: hub centre moved during steer/spin'
    if tag[0]=='F':
        assert ax.angle(initial[n][1])>.32,f'{n}: wheel axle did not inherit steering'
    else:
        assert near(ax,initial[n][1]),f'{n}: rear axle steered'
    mesh=next(x for x in ob[n].children_recursive if x.type=='MESH')
    # A marked tire point must spin, not merely report a different Euler field.
    p=max((v.co.copy() for v in mesh.data.vertices),key=lambda v:v.z)
    after=mesh.matrix_world@p
    ob[n].rotation_euler.x=0;bpy.context.view_layer.update()
    before=mesh.matrix_world@p
    assert (after-before).length>.67,f'{n}: no visible wheel motion'
# Tilted cockpit needle and steering-wheel pivots must carry the geometry without orbiting.
for n in ['Cab_SteeringWheel','Needle_Speed','Needle_RPM']:
    x=ob[n];c0=x.matrix_world.translation.copy()
    x.matrix_basis=x.matrix_basis@Matrix.Rotation(.60,4,'Y')
    bpy.context.view_layer.update();assert near(c0,x.matrix_world.translation)
print('COACH_ROUNDTRIP_PASS',json.dumps({'import':file.name,'wheels_spun':4,'front_steer_angles_deg':[24,20],
    'rear_axle_steer':False,'steering_wheel_and_needles_pivot_in_place':True},sort_keys=True),flush=True)
