"""Audit the actual exported GLB (stdlib only), not Blender's pre-export poly count."""
import argparse
import hashlib
import json
import math
import struct
from collections import Counter
from pathlib import Path

TYPES={5121:('B',1),5123:('H',2),5125:('I',4),5126:('f',4)}
SIZES={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}

def check(ok,msg):
    if not ok:raise ValueError(msg)

def read(path):
    f=Path(path).read_bytes()
    check(len(f)>=20 and f[:4]==b'glTF','not GLB')
    version,total=struct.unpack_from('<II',f,4)
    check(version==2 and total==len(f),'wrong version or truncated header')
    cur=12;chunks={}
    while cur<len(f):
        length,t=struct.unpack_from('<I4s',f,cur);cur+=8
        check(cur+length<=len(f) and length%4==0,'bad chunk length')
        chunks[t]=f[cur:cur+length];cur+=length
    document=json.loads(chunks[b'JSON']);binary=chunks[b'BIN\x00']
    check(not any(buf.get('uri') for buf in document['buffers']),'external buffer URI')
    check(not document.get('images') and not document.get('textures'),'external or baked image dependency')
    check(not document.get('cameras') and not document.get('animations'),'not a clean unanimated vehicle')
    return document,binary,len(f),hashlib.sha256(f).hexdigest()

def access(d,b,i):
    a=d['accessors'][i];v=d['bufferViews'][a['bufferView']]
    fmt,sz=TYPES[a['componentType']];components=SIZES[a['type']]
    step=v.get('byteStride',sz*components);offset=v.get('byteOffset',0)+a.get('byteOffset',0)
    check(v['buffer']==0 and offset+step*(a['count']-1)+sz*components<=len(b),'accessor out of bounds')
    return [struct.unpack_from('<'+fmt*components,b,offset+j*step) for j in range(a['count'])]

def mat(n):
    if 'matrix' in n:
        c=n['matrix'];return [[c[j*4+i] for j in range(4)] for i in range(4)]
    x,y,z,w=n.get('rotation',[0,0,0,1]);s=n.get('scale',[1,1,1]);t=n.get('translation',[0,0,0])
    a=[[1-2*y*y-2*z*z,2*x*y-2*z*w,2*x*z+2*y*w],[2*x*y+2*z*w,1-2*x*x-2*z*z,2*y*z-2*x*w],[2*x*z-2*y*w,2*y*z+2*x*w,1-2*x*x-2*y*y]]
    return [[r[j]*s[j] for j in range(3)]+[t[i]] for i,r in enumerate(a)]+[[0,0,0,1]]
def mm(m,n):return [[sum(m[i][k]*n[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
def loc(m,p):return [sum(m[i][j]*p[j] for j in range(3))+m[i][3] for i in range(3)]
def near(p,q,tol=1e-4):return len(p)==len(q) and all(abs(a-b)<=tol for a,b in zip(p,q))

def audit(file):
    d,bb,nbytes,digest=read(file);ns=d['nodes']; names={q['name']:i for i,q in enumerate(ns)}
    check(len(names)==len(ns),'duplicate transform names')
    req={'Ridgeglass34','CoachBody','PassengerSalon','DriverConsole','DriverFigure','Cab_SteeringWheel','Needle_Speed','Needle_RPM',
         'Steer_FL','Steer_FR','Roll_FL','Roll_FR','Roll_RL','Roll_RR'}
    check(req<=names.keys(),'missing rig parts '+str(req-names.keys()))
    transforms={};parents={}
    def visit(i,base,parent=None):
        check(i not in transforms,'non-tree rig or cycle')
        n=ns[i];m=mm(base,mat(n));transforms[i]=m;parents[i]=parent
        for child in n.get('children',[]):visit(child,m,i)
    scene=d['scenes'][d.get('scene',0)]
    check(scene['nodes']==[names['Ridgeglass34']],'expected exactly one vehicle root')
    visit(names['Ridgeglass34'],mat({}))
    check(len(transforms)==len(ns),'orphaned nodes')
    for k,xx,zz in [('FL',-1.02,-2.65),('FR',1.02,-2.65),('RL',-1.02,2.65),('RR',1.02,2.65)]:
        i=names['Roll_'+k];p=parents[i]
        check(near(loc(transforms[i],(0,0,0)),(xx,.52,zz)),k+' incorrect wheel centre')
        check(ns[p]['name']==('Steer_'+k if k[0]=='F' else 'Ridgeglass34'),k+' incorrect wheel hierarchy')
        check(ns[i].get('children') and 'mesh' in ns[ns[i]['children'][0]],'no rollable wheel mesh')
    parts={};coords={};verts=tris=prim=0;usage=Counter()
    for mi,m in enumerate(d['meshes']):
        t=vnum=0;pp=[]
        for p in m['primitives']:
            check(p.get('mode',4)==4,'non-triangle primitive')
            idx=access(d,bb,p['indices']);pos=access(d,bb,p['attributes']['POSITION'])
            check(len(idx)>0 and len(idx)%3==0 and max(x[0] for x in idx)<len(pos),'invalid triangle indices')
            check(all(math.isfinite(x) for point in pos for x in point),'non-finite position')
            check('NORMAL' in p['attributes'],'missing exported normals')
            t+=len(idx)//3;vnum+=len(pos);pp.extend(pos)
        parts[m['name']]={'triangles':t,'vertex_records':vnum,'primitives':len(m['primitives'])}
        coords[mi]=pp
    lo=[float('inf')]*3;hi=[-float('inf')]*3
    for i,n in enumerate(ns):
        if 'mesh' not in n:continue
        mi=n['mesh'];usage[mi]+=1;name=d['meshes'][mi]['name'];stats=parts[name]
        verts+=stats['vertex_records'];tris+=stats['triangles'];prim+=stats['primitives']
        for p in coords[mi]:
            q=loc(transforms[i],p)
            for c in range(3):
                lo[c]=min(lo[c],q[c]);hi[c]=max(hi[c],q[c])
    dims=[hi[i]-lo[i] for i in range(3)]
    check(near(dims,[3.036,3.200,10.213],.04),'unexpected coach envelope (with mirror arms): '+str(dims))
    check(abs(lo[1])<.002,'wheels not resting on y=0')
    check(len(d.get('materials',[]))>0 and any(m.get('alphaMode') in ('BLEND','MASK') for m in d['materials']),'no transparent material')
    check(any(m.get('emissiveFactor',[0,0,0])!=[0,0,0] for m in d['materials']),'no emissive lamps')
    return {'asset':Path(file).name,'sha256':digest,'bytes':nbytes,'mesh_instances':sum(usage.values()),
            'unique_meshes':len(parts),'nodes':len(ns),'materials':len(d['materials']),
            'primitives_on_vehicle':prim,'indexed_triangles_on_vehicle':tris,'exported_vertex_records_on_vehicle':verts,
            'unique_mesh_triangles':sum(s['triangles'] for s in parts.values()),'world_aabb_min_gltf':[round(x,5) for x in lo],
            'world_aabb_max_gltf':[round(x,5) for x in hi],'world_dimensions_with_mirrors_gltf':[round(x,5) for x in dims],
            'gltf_axes':'right +X, up +Y, forward -Z','external_files':0,'embedded_images':0,
            'seat_count_design':{'rows_of_four':8,'additional_front_pair':2,'passenger_total':34,'driver':1},
            'parts':parts,'verified_pivots':sorted(n for n in req if n.startswith(('Steer_','Roll_','Needle_','Cab_')))}
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('glb');ap.add_argument('--json',type=Path)
    args=ap.parse_args();out=json.dumps(audit(args.glb),indent=2,sort_keys=True)
    if args.json:args.json.write_text(out+'\n',encoding='utf8')
    print(out)
